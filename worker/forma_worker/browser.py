"""Headless Firefox for pages that ordinary requests cannot read but the shop does not refuse."""
import contextlib
import os
import signal
import subprocess
import sys
import threading
import time

from requests.structures import CaseInsensitiveDict

from . import limits, stores
from .dial import Route
from .fetch import judge_status, judge_text, log_problem, read_robots
from .guard import Guard
from .robots import allowed
from .safety import Problem, check_url

SKIP = {"image", "media", "font"}
CONTEXT = {"locale": "en-US", "service_workers": "block", "accept_downloads": False}
SETTLE_MS = 2500
HARD_SECONDS = 240  # Firefox is ended after this, whatever it is doing.
# Nothing may go around the guard: no names looked up by Firefox, no exception for this computer, no direct media connections.
PREFERENCES = {
    "network.proxy.allow_hijacking_localhost": True, "network.trr.mode": 5, "network.dns.disablePrefetch": True, "network.http.speculative-parallel-limit": 0, "network.prefetch-next": False,
    "media.peerconnection.enabled": False, "network.captive-portal-service.enabled": False, "network.connectivity-service.enabled": False,
}


def _end_driver(pid):
    """Ends Playwright's helper and the Firefox it started."""
    if sys.platform == "win32":
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(pid)], capture_output=True, check=False)
    else:
        with contextlib.suppress(OSError):
            os.kill(pid, signal.SIGTERM)  # The helper then ends Firefox itself.
            time.sleep(5)


@contextlib.contextmanager
def _ended_after(seconds, pid, url, on_hang):
    """A page can hang Firefox so that no call into it ever returns. Then the whole process has to end."""
    def end():
        p = Problem("timeout", "The shop took too long to answer.")
        with contextlib.suppress(Problem):
            log_problem(url, "browser", p)
        _end_driver(pid)
        limits.give_back_all()
        if on_hang:
            on_hang(p)
        os._exit(3)
    timer = threading.Timer(seconds, end)
    timer.daemon = True
    timer.start()
    try:
        yield
    finally:
        timer.cancel()


def _open(p, guard):
    return p.firefox.launch(headless=True, proxy={"server": f"http://127.0.0.1:{guard.port}"}, firefox_user_prefs=PREFERENCES)


def _visit(page, url, steps, guard, seconds):
    """Returns the status of the page and [{url, text, kind}]."""
    from playwright.sync_api import Error, TimeoutError as Slow

    host, trail, until = check_url(url).hostname, [url], time.time() + 2 * seconds

    def follow(request):
        with contextlib.suppress(Error):
            if request.is_navigation_request() and request.frame == page.main_frame:
                trail.append(request.url)

    def gate(route):
        request = route.request
        try:
            if not request.url.startswith(("data:", "blob:")):
                name = check_url(request.url).hostname
                if request.is_navigation_request() and request.frame == page.main_frame:
                    stores.require_known(name)
                guard.expected.add(name)
            if request.resource_type in SKIP or request.method not in ("GET", "HEAD", "POST", "OPTIONS"):
                return route.abort()
            return route.continue_()
        except (Problem, Error):
            return route.abort()

    page.on("request", follow)
    page.route("**/*", gate)
    page.set_default_timeout(seconds * 1000 / 3)
    try:
        answer = page.goto(url, wait_until="domcontentloaded")
    except Error as error:
        # Say why when it was the guard that stopped the page itself, rather than something the page asked for.
        with contextlib.suppress(ValueError):
            if trail[-1].startswith("http:") and not guard.plain:
                raise Problem("bad_redirect", "The page tried to move to an insecure address.") from None
            last = check_url(trail[-1]).hostname
            if last in guard.refused:
                raise guard.refused[last] from None
        if isinstance(error, Slow):
            raise Problem("timeout", "The shop took too long to answer.") from None
        raise Problem("network", "The page could not be opened in Firefox.") from None
    status = answer.status if answer else None
    try:
        if answer:
            judge_status(host, status, CaseInsensitiveDict(answer.headers))
        stores.require_known(check_url(page.url).hostname)
        if steps and steps.get("ready"):
            with contextlib.suppress(Slow):
                page.wait_for_selector(steps["ready"], state="attached")
        else:
            page.wait_for_timeout(SETTLE_MS)
        out = [{"url": page.url, "text": judge_text(host, page.content()), "kind": "page"}]
        if steps and steps.get("openPanel"):
            with contextlib.suppress(Error):  # The product is still useful without its size guide.
                page.locator(steps["openPanel"]).first.click()
                page.wait_for_selector(steps["panel"])
                if steps.get("centimetres") and page.locator(steps["centimetres"]).count():
                    page.locator(steps["centimetres"]).first.click()
                    page.wait_for_timeout(400)
                buttons = page.locator(steps["sizeButtons"]) if steps.get("sizeButtons") else None
                for i in range(min(buttons.count(), 14) if buttons else 1):
                    if time.time() > until:
                        break
                    if buttons:
                        buttons.nth(i).click()
                        page.wait_for_timeout(300)
                    out.append({"url": page.url, "text": page.content(), "kind": "panel"})
        return status, out
    except Problem as p:
        log_problem(url, "browser", p, status)
        raise


def read(url, steps=None, seconds=45, route=None, on_hang=None, retry=True):
    """Opens the page in a fresh context, opens the size guide, and returns [{url, text, kind}]."""
    try:
        parts = check_url(url)
        stores.require_known(parts.hostname)
        limits.refuse_if_paused(parts.hostname)
        route = route or Route()

        def fits(address):
            return allowed(address, lambda u: read_robots(u, route, retry))
        if not fits(url):
            raise Problem("robots", "The shop asks automated tools not to read this page.")
        from playwright.sync_api import Error, TimeoutError as Slow, sync_playwright
        with limits.turn(parts.hostname, browser=True), Guard(route, plain=parts.scheme == "http") as guard, sync_playwright() as p:
            with _ended_after(HARD_SECONDS, p._impl_obj._connection._transport._proc.pid, url, on_hang):
                try:
                    browser = _open(p, guard)
                    try:
                        status, out = _visit(browser.new_context(**CONTEXT).new_page(), url, steps, guard, seconds)
                    finally:
                        with contextlib.suppress(Error):
                            browser.close()
                except Slow:
                    raise Problem("timeout", "The shop took too long to answer.") from None
                except Error:
                    raise Problem("network", "The page could not be opened in Firefox.") from None
        # The page may have moved to an address with other rules.
        if check_url(out[0]["url"])[:4] != parts[:4] and not fits(out[0]["url"]):
            raise Problem("robots", "The shop asks automated tools not to read this page.")
        limits.record(url, "browser", True, status, "ok", "Read.")
        return out
    except Problem as p:
        log_problem(url, "browser", p)
        raise

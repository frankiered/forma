"""Headless Firefox for pages that ordinary requests cannot read but the shop does not refuse."""
from urllib.parse import urlsplit

from . import limits
from .fetch import get, looks_like_challenge
from .robots import allowed
from .safety import Problem, check_url, public_addresses

SKIP = {"image", "media", "font"}


def read(url, steps=None, seconds=45):
    """Opens the page in a fresh context, opens the size guide, and returns [{url, text, kind}]."""
    from playwright.sync_api import Error, TimeoutError as Slow, sync_playwright

    host = check_url(url).hostname
    if not allowed(url, lambda u: get(u, max_bytes=600_000, check_robots=False)):
        raise Problem("robots", "The shop asks automated tools not to read this page.")
    known = {}

    def gate(route):
        target = urlsplit(route.request.url)
        try:
            if target.scheme not in ("data", "blob"):
                check_url(route.request.url)
                if target.hostname not in known:
                    known[target.hostname] = public_addresses(target.hostname)
            if route.request.resource_type in SKIP or route.request.method not in ("GET", "HEAD", "POST", "OPTIONS"):
                return route.abort()
            return route.continue_()
        except Problem:
            return route.abort()

    with limits.turn(host, browser=True), sync_playwright() as p:
        browser = p.firefox.launch(headless=True)
        try:
            page = browser.new_context(locale="en-US", service_workers="block", accept_downloads=False).new_page()
            page.route("**/*", gate)
            page.set_default_timeout(seconds * 1000 / 3)
            answer = page.goto(url, wait_until="domcontentloaded")
            if answer and answer.status in (401, 403, 429, 451):
                limits.pause(host, 6 * 3600, "blocked", "The shop refuses automated reading.")
                raise Problem("blocked", f"The shop refuses automated reading ({answer.status}).")
            if answer and answer.status in (404, 410):
                raise Problem("not_found", "That page no longer exists.")
            check_url(page.url)
            if steps and steps.get("ready"):
                try:
                    page.wait_for_selector(steps["ready"], state="attached")
                except Slow:
                    pass
            else:
                page.wait_for_timeout(2500)
            html = page.content()
            if looks_like_challenge(html):
                limits.pause(host, 6 * 3600, "blocked", "The shop showed a bot check.")
                raise Problem("blocked", "The shop showed a bot check instead of the page.")
            out = [{"url": page.url, "text": html, "kind": "page"}]
            if steps and steps.get("openPanel"):
                try:
                    page.locator(steps["openPanel"]).first.click()
                    page.wait_for_selector(steps["panel"])
                    if steps.get("centimetres") and page.locator(steps["centimetres"]).count():
                        page.locator(steps["centimetres"]).first.click()
                        page.wait_for_timeout(400)
                    buttons = page.locator(steps["sizeButtons"]) if steps.get("sizeButtons") else None
                    for i in range(min(buttons.count(), 14) if buttons else 1):
                        if buttons:
                            buttons.nth(i).click()
                            page.wait_for_timeout(300)
                        out.append({"url": page.url, "text": page.content(), "kind": "panel"})
                except (Slow, Error):
                    pass  # The product is still useful without its size guide.
            return out
        except Slow:
            raise Problem("timeout", "The shop took too long to answer.")
        except Error:
            raise Problem("network", "The page could not be opened in Firefox.")
        finally:
            browser.close()

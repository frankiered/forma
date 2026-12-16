"""Ordinary requests with requests.Session. The connection goes to the address that was checked."""
import codecs
import random
import re
import time
import zlib
from datetime import timezone
from email.message import Message
from email.utils import parsedate_to_datetime
from urllib.parse import urljoin

import requests
import urllib3
from requests.adapters import HTTPAdapter

from . import limits, stores
from .dial import Cutoff, Route
from .robots import allowed
from .safety import PORTS, Problem, check_url, public_addresses

AGENT = "PersonalGarmentFitTool/1.0 (personal shopping aid)"
READABLE = re.compile(r"^(text/|application/(json|ld\+json|xhtml\+xml|xml|javascript))", re.I)
# The same markers as src/server/net/check.ts.
CHALLENGE = re.compile(r"bm-verify|_Incapsula_|cf-challenge|challenge-platform|captcha-delivery|px-captcha|<title>\s*(Access Denied|Just a moment)|window\[['\"]istlWasHere|isBotPage\s*=\s*(true|!0)|Pardon Our Interruption|verify (that )?you are (a )?human", re.I)
HIDDEN = re.compile(r"<(script|style|noscript)\b", re.I)
DAY = 24 * 3600


def words_in(html):
    """The text outside scripts and tags. Plain searching in one pass, so no page can make it slow."""
    kept, at, small = [], 0, html.lower()
    while found := HIDDEN.search(html, at):
        close = f"</{found[1].lower()}>"
        end = small.find(close, found.end())
        if end < 0:
            break
        kept.append(html[at:found.start()])
        at = end + len(close)
    html, out, at = "".join(kept) + html[at:], [], 0
    while (start := html.find("<", at)) >= 0 and (end := html.find(">", start)) >= 0:
        out.append(html[at:start])
        at = end + 1
    return "".join([*out, html[at:]]).strip()


def looks_like_challenge(text):
    """A page that only checks for robots. A long page counts only when it has almost nothing to read."""
    if "application/ld+json" in text.lower() or not CHALLENGE.search(text):
        return False
    return len(text) <= 60_000 or len(words_in(text)) <= 600


class _Pinned(HTTPAdapter):
    """Connects to one checked address. The pool still carries the real host name, so SNI and the certificate are checked against that."""

    def __init__(self, connect):
        self.connect = connect
        super().__init__(max_retries=0)

    def get_connection(self, url, proxies=None):
        pool = self.poolmanager.connection_from_url(url)
        connect = self.connect

        class Connection(pool.ConnectionCls):
            def _new_conn(self):
                return connect()

        pool.ConnectionCls = Connection
        return pool

    def get_connection_with_tls_context(self, request, verify, proxies=None, cert=None):
        return self.get_connection(request.url)


class _Session(requests.Session):
    def get_redirect_target(self, resp):
        """Redirects are judged in `get`. Without this, requests would read the whole body of a redirect first."""


def _unpacked(chunks, encoding, max_bytes):
    """Undoes gzip or deflate a little at a time, so a small file cannot fill the memory."""
    packed = encoding in ("gzip", "deflate")
    if not packed and encoding not in ("", "identity"):
        raise Problem("bad_type", "That link is not a page this tool can read.")
    body, unpack, fresh = bytearray(), None, True
    for chunk in chunks:
        while chunk:
            if not packed:
                piece, chunk = chunk, b""
            else:
                if unpack is None:
                    raw = encoding == "deflate" and (chunk[0] & 0x0F) != 8
                    unpack, fresh = zlib.decompressobj(-zlib.MAX_WBITS if raw else 32 + zlib.MAX_WBITS), False
                piece = unpack.decompress(chunk, max_bytes + 1 - len(body))
                chunk = unpack.unconsumed_tail or unpack.unused_data
                if unpack.eof:
                    unpack = None
                    if not chunk.strip(b"\0"):
                        chunk = b""
            body += piece
            if len(body) > max_bytes:
                raise Problem("too_large", "The page is too large to read safely.")
    if packed and unpack is not None and not fresh:
        raise Problem("network", "The connection broke while reading the page.", transient=True)
    return bytes(body)


def _once(parts, accept, max_bytes, seconds, route):
    """One request. Returns the status, the headers, and the body of a good answer."""
    late = Problem("timeout", "The shop took too long to answer.", transient=True)
    address = public_addresses(parts.hostname)[0]
    with _Session() as session, Cutoff(seconds) as cutoff:
        session.trust_env = False
        session.mount(f"{parts.scheme}://", _Pinned(lambda: cutoff.watch(route.connect(address, PORTS[parts.scheme], min(8, seconds)))))
        try:
            with session.get(parts.geturl(), headers={"User-Agent": AGENT, "Accept": accept, "Accept-Language": "en-US,en;q=0.8", "Accept-Encoding": "gzip, deflate"}, timeout=(min(8, seconds), min(15, seconds)), allow_redirects=False, stream=True) as r:
                route.answered = True
                body = b""
                if r.status_code == 200:
                    size = r.headers.get("Content-Length", "")
                    if size.isascii() and size.isdigit() and int(size) > max_bytes:
                        raise Problem("too_large", "The page is too large to read safely.")
                    body = _unpacked(r.raw.stream(65536, decode_content=False), r.headers.get("Content-Encoding", "").strip().lower(), max_bytes)
                if cutoff.over:
                    raise late
                return r.status_code, r.headers, body
        except Problem as p:
            raise late if cutoff.over and p.transient else p
        except (requests.RequestException, urllib3.exceptions.HTTPError, OSError, zlib.error) as error:
            if cutoff.over or isinstance(error, (requests.Timeout, urllib3.exceptions.TimeoutError, TimeoutError)):
                raise late from None
            if "CERTIFICATE_VERIFY_FAILED" in str(error):
                raise Problem("certificate", "The shop's certificate could not be verified.") from None
            raise Problem("network", "The shop could not be reached.", transient=True) from None


def _seconds_off(headers):
    """Retry-After is a number of seconds or a date. Without a usable one, a quarter of an hour."""
    value = headers.get("Retry-After", "").strip()
    if value.isascii() and value.isdigit():
        return min(int(value), DAY)
    try:
        at = parsedate_to_datetime(value)
        return int(min(max((at if at.tzinfo else at.replace(tzinfo=timezone.utc)).timestamp() - time.time(), 60), DAY))
    except (TypeError, ValueError, OverflowError):
        return 900


def _text(body, kind):
    message = Message()
    message["content-type"] = kind
    name = str(message.get_param("charset", "utf-8")).strip().lower()
    try:
        # What calls itself Latin-1 on the web is really windows-1252.
        name = "cp1252" if codecs.lookup(name).name in ("iso8859-1", "ascii") else name
        return body.decode(name, "replace")
    except (LookupError, ValueError):
        return body.decode("utf8", "replace")


def judge_status(host, status, headers, last=True):
    """Turns a bad answer into a Problem. A refusal or a request to slow down holds the host back for everyone."""
    if status == 429 or status == 503:
        if status == 503 and not headers.get("Retry-After") and not last:
            raise Problem("rate_limited", "This shop is too busy to answer.", transient=True)
        off = _seconds_off(headers)
        limits.pause(host, off, "rate_limited", "This shop asked for fewer requests.")
        raise Problem("rate_limited", "This shop asked for fewer requests.", off)
    if status in (401, 403, 451):
        limits.pause(host, 6 * 3600, "blocked", "The shop refuses automated reading.")
        raise Problem("blocked", f"The shop refuses automated reading ({status}).")
    if status in (404, 410):
        raise Problem("not_found", "That page no longer exists.")
    if status != 200:
        raise Problem("bad_status", f"The shop answered with an error ({status}).", transient=status >= 500)


def judge_text(host, text):
    if looks_like_challenge(text):
        limits.pause(host, 6 * 3600, "blocked", "The shop showed a bot check.")
        raise Problem("blocked", "The shop showed a bot check instead of the page.")
    return text


def log_problem(url, method, p, status=None):
    """One line for each answer, also when the same Problem passes through several hands."""
    if not getattr(p, "logged", False):
        limits.record(url, method, False, status, p.code, p.message, p.held)
        p.logged = True


def _jitter():
    return random.uniform(1, 3)


_wait = time.sleep


def _ask(url, parts, accept, max_bytes, seconds, route, any_type, last):
    """One request in its turn, and its line in the log. Returns (next address, None) or (None, answer)."""
    status = None
    try:
        with limits.turn(parts.hostname):
            status, headers, body = _once(parts, accept, max_bytes, seconds, route)
            if 300 <= status < 400 and headers.get("Location"):
                limits.record(url, "get", True, status, "ok", "Moved.")
                return headers["Location"], None
            judge_status(parts.hostname, status, headers, last)
            kind = headers.get("Content-Type", "")
            if not any_type and not READABLE.match(kind):
                raise Problem("bad_type", "That link is not a page this tool can read.")
            text = judge_text(parts.hostname, _text(body, kind))
        limits.record(url, "get", True, status, "ok", "Read.")
        return None, {"url": url, "status": status, "contentType": kind, "text": text}
    except Problem as p:
        log_problem(url, "get", p, status)
        raise


def get(url, accept="text/html,application/json,*/*;q=0.5", max_bytes=8_000_000, seconds=30, check_robots=True, route=None, any_type=False, retry=True):
    """Returns {url, status, contentType, text}. Raises Problem with a plain reason. A passing failure gets one more try, unless `retry` is off."""
    try:
        route = route or Route()
        for _hop in range(5):
            parts = check_url(url)
            stores.require_known(parts.hostname)
            limits.refuse_if_paused(parts.hostname)
            if check_robots and not allowed(url, lambda u: read_robots(u, route, retry)):
                raise Problem("robots", "The shop asks automated tools not to read this page.")
            for attempt in (0, 1):
                try:
                    moved, answer = _ask(url, parts, accept, max_bytes, seconds, route, any_type, last=attempt == 1 or not retry)
                    break
                except Problem as p:
                    if attempt or not retry or not p.transient:
                        raise
                    _wait(_jitter())
            if answer:
                return answer
            try:
                following = urljoin(parts.geturl(), moved)
                scheme = requests.compat.urlsplit(following).scheme
            except ValueError:
                raise Problem("unsafe_url", "The page tried to move to an address that cannot be read.")
            if scheme not in PORTS or parts.scheme == "https" and scheme != "https":
                raise Problem("bad_redirect", "The page tried to move to an insecure address.")
            url = following
        raise Problem("bad_redirect", "The page kept redirecting.")
    except Problem as p:
        log_problem(url, "get", p)
        raise


def read_robots(url, route=None, retry=True):
    """The robots file counts whatever type the shop gives it."""
    return get(url, accept="text/plain,*/*;q=0.5", max_bytes=600_000, check_robots=False, route=route, any_type=True, retry=retry)

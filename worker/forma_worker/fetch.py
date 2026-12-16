"""Ordinary requests with requests.Session. The connection goes to the address that was checked."""
import random
import re
import time
from urllib.parse import urljoin, urlsplit

import requests
from requests.adapters import HTTPAdapter

from . import limits
from .robots import allowed
from .safety import Problem, check_url, public_addresses

AGENT = "PersonalGarmentFitTool/1.0 (personal shopping aid)"
READABLE = re.compile(r"^(text/|application/(json|ld\+json|xhtml\+xml|xml|javascript))", re.I)
CHALLENGE = re.compile(r"bm-verify|_Incapsula_|cf-challenge|challenge-platform|captcha-delivery|px-captcha|<title>\s*(Access Denied|Just a moment)|Pardon Our Interruption|verify (that )?you are (a )?human", re.I)


def looks_like_challenge(text):
    """A short page that only checks for robots. A real product page is never short and bare like that."""
    return len(text) < 60_000 and "application/ld+json" not in text and bool(CHALLENGE.search(text))


class _Pinned(HTTPAdapter):
    """Connects to one checked address while the certificate is still verified against the real host name."""

    def __init__(self, host, address):
        self.host, self.address = host, address
        super().__init__(max_retries=0)

    def get_connection_with_tls_context(self, request, verify, proxies=None, cert=None):
        return self._pool(request)

    def get_connection(self, url, proxies=None):
        return self._pool(None)

    def _pool(self, _request):
        return self.poolmanager.connection_from_host(self.address, port=443 if self.scheme == "https" else 80, scheme=self.scheme, pool_kwargs={"assert_hostname": self.host, "server_hostname": self.host} if self.scheme == "https" else {})

    def send(self, request, **kw):
        self.scheme = urlsplit(request.url).scheme
        request.headers["Host"] = self.host
        return super().send(request, **kw)


def _once(url, accept, max_bytes, deadline):
    parts = check_url(url)
    address = public_addresses(parts.hostname)[0]
    with requests.Session() as session:
        session.trust_env = False
        session.mount(f"{parts.scheme}://", _Pinned(parts.hostname, address))
        left = max(1.0, deadline - time.time())
        with session.get(url, headers={"User-Agent": AGENT, "Accept": accept, "Accept-Language": "en-US,en;q=0.8"}, timeout=(min(8, left), min(15, left)), allow_redirects=False, stream=True) as r:
            body = bytearray()
            if not r.is_redirect:
                for chunk in r.iter_content(65536):
                    body += chunk
                    if len(body) > max_bytes:
                        raise Problem("too_large", "The page is too large to read safely.")
                    if time.time() > deadline:
                        raise Problem("timeout", "The shop took too long to answer.")
            return r.status_code, r.headers, bytes(body), r.encoding


def get(url, accept="text/html,application/json,*/*;q=0.5", max_bytes=8_000_000, seconds=30, check_robots=True):
    """Returns {url, status, contentType, text}. Raises Problem with a plain reason."""
    for _hop in range(5):
        host = check_url(url).hostname
        if check_robots and not allowed(url, lambda u: get(u, max_bytes=600_000, check_robots=False)):
            raise Problem("robots", "The shop asks automated tools not to read this page.")
        answer = None
        for attempt in (0, 1):
            deadline = time.time() + seconds
            try:
                with limits.turn(host):
                    answer = _once(url, accept, max_bytes, deadline)
                if answer[0] < 500 or answer[0] == 503 and answer[1].get("Retry-After"):
                    break
            except requests.exceptions.SSLError:
                raise Problem("certificate", "The shop's certificate could not be verified.")
            except requests.RequestException:
                if attempt:
                    raise Problem("network", "The shop could not be reached.")
            if attempt == 0:
                time.sleep(random.uniform(1, 3))
        if answer is None:
            raise Problem("network", "The shop could not be reached.")
        status, headers, body, encoding = answer
        if 300 <= status < 400 and headers.get("Location"):
            following = urljoin(url, headers["Location"])
            if url.startswith("https:") and not following.startswith("https:"):
                raise Problem("bad_redirect", "The page tried to move to an insecure address.")
            check_url(following)
            url = following
            continue
        if status == 429 or status == 503:
            wait = headers.get("Retry-After", "")
            seconds_off = min(int(wait), 3600) if wait.isdigit() else 900
            limits.pause(host, seconds_off, "rate_limited", "This shop asked for fewer requests.")
            raise Problem("rate_limited", "This shop asked for fewer requests.", seconds_off)
        if status in (401, 403, 451):
            limits.pause(host, 6 * 3600, "blocked", "The shop refuses automated reading.")
            raise Problem("blocked", f"The shop refuses automated reading ({status}).")
        if status in (404, 410):
            raise Problem("not_found", "That page no longer exists.")
        if status != 200:
            raise Problem("bad_status", f"The shop answered with an error ({status}).")
        kind = headers.get("Content-Type", "")
        if not READABLE.match(kind):
            raise Problem("bad_type", "That link is not a page this tool can read.")
        text = body.decode(encoding if encoding and encoding.lower() != "iso-8859-1" else "utf8", "replace")
        if looks_like_challenge(text):
            limits.pause(host, 6 * 3600, "blocked", "The shop showed a bot check.")
            raise Problem("blocked", "The shop showed a bot check instead of the page.")
        return {"url": url, "status": status, "contentType": kind, "text": text}
    raise Problem("bad_redirect", "The page kept redirecting.")

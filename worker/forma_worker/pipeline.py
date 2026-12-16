"""The whole way to one page: an ordinary request, then Firefox when there was nothing to read, then a public file the page names."""
import re
from html import unescape
from urllib.parse import urljoin

from . import browser, stores
from .dial import Route
from .fetch import get, log_problem, words_in
from .safety import Problem, check_url

PRODUCT = re.compile(r"application/ld\+json|product:price:amount", re.I)
TAG = re.compile(r"<link\b[^<>]{0,2000}>", re.I)


def is_shell(html):
    """A page that has next to nothing to read before its scripts have run."""
    return "<script" in html.lower() and not PRODUCT.search(html) and len(words_in(html)) < 400


def public_files(html, url, known=stores.known, most=2):
    """Data files that the page itself offers with <link rel="alternate" type="application/json">, at known stores only."""
    found = []
    for tag in TAG.findall(html):
        named = {m[1].lower(): unescape(m[2] or m[3] or m[4] or "") for m in re.finditer(r"""([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))""", tag)}
        if named.get("rel", "").lower() == "alternate" and named.get("type", "").lower() in ("application/json", "application/ld+json") and named.get("href"):
            try:
                address = urljoin(url, named["href"])
                if check_url(address).scheme == "https" and known(check_url(address).hostname) and address not in found:
                    found.append(address)
            except (Problem, ValueError):
                continue
    return found[:most]


def read(url, steps=None, retry=True, on_hang=None):
    """Returns [{url, text, kind}]. The store's record says which ways are open. A refusal on one way closes the others."""
    try:
        host = check_url(url).hostname
        stores.require_known(host)
        how = stores.ways(host)
        route = Route()
        if "http" in how:
            page = get(url, route=route, retry=retry)
            if not is_shell(page["text"]):
                return [{"url": page["url"], "text": page["text"], "kind": "page"}]
        if "browser" not in how:
            raise Problem("needs_page", "This shop only shows the product in a real browser. Open the page yourself and share it.")
        out = browser.read(url, steps, route=route, on_hang=on_hang, retry=retry)
        for address in public_files(out[0]["text"], out[0]["url"]):
            try:
                out.append({"url": address, "text": get(address, route=route, retry=retry)["text"], "kind": "data"})
            except Problem:
                break  # The page itself is still useful.
        return out
    except Problem as p:
        log_problem(url, "read", p)
        raise

"""Keeps every request on the public web. Nothing here trusts a page, a redirect or a DNS answer."""
import ipaddress
import re
import socket
from urllib.parse import parse_qsl, urlencode, urlsplit


class Problem(Exception):
    """A plain reason that a page could not be read. `code` is stable, `message` is for people."""

    def __init__(self, code, message, retry_after=None, *, held=False, transient=False):
        super().__init__(message)
        self.code = code
        self.message = message
        self.retry_after = retry_after
        self.held = held  # Nothing was sent, because of an earlier answer.
        self.transient = transient  # Worth one more try.


PRIVATE_NAMES = re.compile(r"(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|test|invalid|onion)$")
# The last part of a real name starts with a letter, which also rules out every spelling of a bare address.
HOST = re.compile(r"(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]")
PORTS = {"http": 80, "https": 443}

OPEN_V6 = ipaddress.ip_network("2000::/3")
CLOSED = [ipaddress.ip_network(n) for n in (
    "192.0.0.0/24", "192.88.99.0/24",  # reserved, and the old 6to4 relays
    "2001::/23", "2001:db8::/32", "2002::/16", "3fff::/20",  # Teredo and friends, examples, 6to4, examples
)]


def check_url(raw):
    """Returns the split address with a clean ASCII host name, or refuses it."""
    try:
        parts = urlsplit(raw)
        port = parts.port
        host = (parts.hostname or "").removesuffix(".").encode("idna").decode("ascii").lower()
    except ValueError:  # UnicodeError is one of these
        raise Problem("unsafe_url", "That is not a full web address.")
    plain = parts.scheme in PORTS and parts.username is None and parts.password is None and port in (None, PORTS.get(parts.scheme))
    if not plain or not HOST.fullmatch(host) or PRIVATE_NAMES.search(host):
        raise Problem("unsafe_url", "That address is not a public shop page, so it was not opened.")
    return parts._replace(netloc=host)


def is_public(address):
    """True only for addresses on the open internet. IPv4 wrapped in IPv6 has no honest use here."""
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    if ip.version == 6 and (ip.scope_id or ip not in OPEN_V6):
        return False
    return ip.is_global and not ip.is_multicast and not any(ip in n for n in CLOSED if n.version == ip.version)


def public_addresses(host, resolve=None):
    """Every address must be public. One private answer is enough to refuse the host."""
    try:
        found = {a[4][0] for a in (resolve or socket.getaddrinfo)(host, 443, type=socket.SOCK_STREAM)}
    except (OSError, UnicodeError):
        found = set()
    if not found:
        raise Problem("network", "The address could not be found.", transient=True)
    if not all(is_public(a) for a in found):
        raise Problem("unsafe_url", "That address leads to a private network, so it was not opened.")
    return sorted(found, key=lambda a: (":" in a, a))


SECRET_NAME = r"[\w-]*(?:secret|token|password|passwd|signature|api[_-]?key|access[_-]?key)"
HIDE = [
    (re.compile(r"(https?://)[^/\s@]+@", re.I), r"\1[hidden]@"),
    (re.compile(r"\b[\w.-]+:\d{2,5}:[^\s:]+:\S+"), "[hidden proxy]"),
    (re.compile(r"(?<![\w/@.-])(?:[\w-]+\.)+[\w-]+:\d{2,5}\b"), "[hidden endpoint]"),
    (re.compile(r"\b((?:proxy-)?authorization|(?:set-)?cookie)\b\s*[:=][^\r\n]*", re.I), r"\1: [hidden]"),
    (re.compile(rf"\b((?:{SECRET_NAME}|x-[\w-]*key)\s*[:=]\s*)[^\s,;&]+", re.I), r"\1[hidden]"),
    (re.compile(r"\b(?:sb_secret_|sb_publishable_|sbp_)[\w-]+|\beyJ[\w-]{10,}(?:\.[\w-]*){1,2}"), "[hidden]"),
]


def redact(text):
    """Removes credentials and proxy endpoints from anything that may be printed or stored."""
    text = str(text)
    for pattern, instead in HIDE:
        text = pattern.sub(instead, text)
    return text


def loggable(url):
    """The address without sign-in details, fragment, or the value of anything in the query that looks secret."""
    try:
        parts = urlsplit(str(url))
        secret = re.compile(rf"{SECRET_NAME}|key|sig|auth|session|sid|code|email", re.I)
        query = [(k, "[hidden]" if secret.fullmatch(k) else v) for k, v in parse_qsl(parts.query, keep_blank_values=True)]
        hidden = any(v == "[hidden]" for _, v in query)
        return redact(parts._replace(netloc=parts.netloc.rpartition("@")[2], fragment="", query=urlencode(query, safe="[]") if hidden else parts.query).geturl())[:2000]
    except ValueError:
        return "[unreadable address]"

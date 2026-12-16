"""Keeps every request on the public web. Nothing here trusts a page, a redirect or a DNS answer."""
import ipaddress
import re
import socket
from urllib.parse import urlsplit


class Problem(Exception):
    """A plain reason that a page could not be read. `code` is stable, `message` is for people."""

    def __init__(self, code, message, retry_after=None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.retry_after = retry_after


PRIVATE_NAMES = re.compile(r"(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|test|invalid|onion)$")


def check_url(raw):
    try:
        parts = urlsplit(raw)
        port = parts.port
    except ValueError:
        raise Problem("unsafe_url", "That is not a full web address.")
    host = (parts.hostname or "").rstrip(".").lower()
    numeric = re.fullmatch(r"[\d.]+|0x[0-9a-f]+", host) or ":" in host
    if parts.scheme not in ("http", "https") or parts.username or parts.password or port or not host or "." not in host or numeric or PRIVATE_NAMES.search(host):
        raise Problem("unsafe_url", "That address is not a public shop page, so it was not opened.")
    return parts


def public_addresses(host, resolve=socket.getaddrinfo):
    """Every address must be public. One private answer is enough to refuse the host."""
    try:
        found = {a[4][0] for a in resolve(host, 443, type=socket.SOCK_STREAM)}
    except OSError:
        raise Problem("network", "The address could not be found.")
    if not found:
        raise Problem("network", "The address could not be found.")
    for address in found:
        ip = ipaddress.ip_address(address.split("%")[0])
        mapped = getattr(ip, "ipv4_mapped", None) or getattr(ip, "sixtofour", None)
        if not ip.is_global or ip.is_multicast or mapped:
            raise Problem("unsafe_url", "That address leads to a private network, so it was not opened.")
    return sorted(found, key=lambda a: ":" in a)


def redact(text):
    """Removes credentials and proxy endpoints from anything that may be printed or stored."""
    text = re.sub(r"(https?://)[^/\s@]+@", r"\1[hidden]@", str(text))
    text = re.sub(r"\b[\w.-]+:\d{2,5}:[^\s:]+:[^\s:]+", "[hidden proxy]", text)
    return re.sub(r"(?i)\b(authorization|cookie|set-cookie|proxy-authorization|x-[\w-]*(?:key|token))\b\s*[:=]\s*[^\s,;]+(?:\s+[A-Za-z0-9._~+/=-]{8,})?", r"\1: [hidden]", text)

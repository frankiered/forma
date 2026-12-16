"""Optional proxies, off unless someone asks for them. Nothing in here is ever printed or logged."""
import os
import re
from base64 import b64encode
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import unquote, urlsplit

from .safety import Problem

LINE = re.compile(r"(\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9._-]+):(\d{1,5})(?::([^:\s]+):(\S+))?")


@dataclass(frozen=True, repr=False)
class Proxy:
    host: str
    port: int
    user: str = ""
    password: str = ""
    tls: bool = False

    def __repr__(self):
        return "<proxy>"

    @property
    def sign_in(self):
        return f"Proxy-Authorization: Basic {b64encode(f'{self.user}:{self.password}'.encode()).decode()}\r\n" if self.user else ""


def parse(line):
    """One line of the file, or None when it is not valid."""
    try:
        if re.match(r"https?://", line, re.I):
            u = urlsplit(line)
            if u.path not in ("", "/") or u.query or u.fragment or not u.port or not u.hostname:
                return None
            proxy = Proxy(u.hostname, u.port, unquote(u.username or ""), unquote(u.password or ""), u.scheme == "https")
        else:
            m = LINE.fullmatch(line)
            if not m:
                return None
            proxy = Proxy(m[1].strip("[]"), int(m[2]), m[3] or "", m[4] or "")
    except ValueError:
        return None
    fine = 0 < proxy.port < 65536 and re.fullmatch(r"[A-Za-z0-9._:-]+", proxy.host) and ":" not in proxy.user and not re.search(r"[\x00-\x1f\x7f]", proxy.user + proxy.password)
    return proxy if fine and (proxy.user or not proxy.password) else None


def load():
    """The proxies to use. An empty list means a direct connection: proxies are off, or there is no file."""
    if os.environ.get("FORMA_USE_PROXIES") != "1":
        return []
    name = os.environ.get("FORMA_PROXIES_FILE", "")
    if not name or not Path(name).exists():
        return []
    try:
        lines = Path(name).read_text("utf-8-sig").splitlines()
    except (OSError, ValueError):
        raise Problem("proxy", "Nothing was sent. The proxy file could not be read.")
    entries = [(n, line.strip()) for n, line in enumerate(lines, 1) if line.strip() and not line.strip().startswith("#")]
    found = [(n, parse(line)) for n, line in entries]
    wrong = [str(n) for n, proxy in found if proxy is None]
    if wrong:
        raise Problem("proxy", f"Nothing was sent. The proxy file has a mistake on line {', '.join(wrong[:10])}.")
    if not found:
        raise Problem("proxy", "Nothing was sent. The proxy file holds no proxy.")
    return list(dict.fromkeys(proxy for _, proxy in found))

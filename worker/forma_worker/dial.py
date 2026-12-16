"""Opens connections to addresses that were already checked, straight or through one proxy. It never looks up a shop's name."""
import random
import select
import socket
import ssl
import threading
import time

import requests.adapters

from . import proxies
from .safety import Problem

TRIES = 5


def open_socket(address, port, seconds):
    return socket.create_connection((address, port), seconds)


def join(a, b, seconds=60, seen=None):
    """Passes bytes both ways until one side stops. `seen(from_b, count)` hears about each piece."""
    try:
        for s in (a, b):
            s.settimeout(seconds)
        while True:
            ready = [s for s in (a, b) if isinstance(s, ssl.SSLSocket) and s.pending()] or select.select([a, b], [], [], seconds)[0]
            if not ready:
                return
            for s in ready:
                data = s.recv(65536)
                if not data or seen and seen(s is b, len(data)) is False:
                    return
                (a if s is b else b).sendall(data)
    except (OSError, ValueError):
        pass
    finally:
        for s in (a, b):
            s.close()


class _ProxyFailed(Exception):
    """The proxy itself did not work. It says nothing about the shop."""


def _tunnel(proxy, address, port, seconds):
    """Asks the proxy for a tunnel to the checked address, never to a name, so the proxy cannot look up another one."""
    until = time.time() + seconds
    link = None
    try:
        link = open_socket(proxy.host, proxy.port, seconds)
        link.settimeout(seconds)
        if proxy.tls:
            link = ssl.create_default_context(cafile=requests.adapters.DEFAULT_CA_BUNDLE_PATH).wrap_socket(link, server_hostname=proxy.host)
        target = f"[{address}]:{port}" if ":" in address else f"{address}:{port}"
        link.sendall(f"CONNECT {target} HTTP/1.1\r\nHost: {target}\r\n{proxy.sign_in}\r\n".encode())
        head = b""
        while not head.endswith(b"\r\n\r\n"):
            byte = link.recv(1)  # One at a time, so nothing the shop sends is swallowed.
            if not byte or len(head) > 8192 or time.time() > until:
                raise _ProxyFailed
            head += byte
        if head.split(b" ", 2)[1][:1] != b"2":
            raise _ProxyFailed
    except (_ProxyFailed, OSError, ValueError, IndexError):
        if link:
            link.close()
        raise _ProxyFailed from None
    if not proxy.tls:
        return link
    near, far = socket.socketpair()
    threading.Thread(target=join, args=(far, link), daemon=True).start()
    return near


class Route:
    """The way out for one job. It changes proxy only while no shop has answered yet, and never falls back to a direct connection."""

    def __init__(self, choices=None):
        self._left = list(proxies.load() if choices is None else choices)
        self._direct = not self._left
        random.shuffle(self._left)
        self._left = self._left[:TRIES]
        self._lock = threading.Lock()
        self.answered = False

    def connect(self, address, port, seconds):
        if self._direct:
            return open_socket(address, port, seconds)
        while self._left:
            proxy = self._left[0]
            try:
                return _tunnel(proxy, address, port, seconds)
            except _ProxyFailed:
                with self._lock:
                    if self.answered:
                        break
                    if self._left and self._left[0] is proxy:
                        self._left.pop(0)
        raise Problem("proxy", "The proxy could not be used." if self.answered else "No proxy could be used, so the shop was not asked.")


class Cutoff:
    """Ends a connection when its time is up, whatever it is waiting for."""

    def __init__(self, seconds):
        self.over = False
        self._copies = []
        self._timer = threading.Timer(seconds, self._cut)
        self._timer.daemon = True

    def watch(self, sock):
        self._copies.append(sock.dup())  # Stays valid when TLS takes the original over.
        return sock

    def _cut(self):
        self.over = True
        for s in self._copies:
            try:
                s.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass

    def __enter__(self):
        self._timer.start()
        return self

    def __exit__(self, *_error):
        self._timer.cancel()
        for s in self._copies:
            s.close()

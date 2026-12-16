"""A small proxy on this computer that Firefox must use. It looks up and checks every name itself, so no page, redirect or
WebSocket can send Firefox to a private address, to a shop nobody asked for, or to an address that changed after the check."""
import re
import socket
import threading
import time
from urllib.parse import urlsplit

from . import stores
from .dial import join
from .safety import Problem, check_url, public_addresses


class Guard:
    def __init__(self, route, plain=False, max_bytes=80_000_000):
        self.route, self.plain, self.left = route, plain, max_bytes
        self.expected = set()  # Hosts the page was allowed to ask for, besides the stores.
        self.refused = {}
        self._addresses = {}
        self._lock = threading.Lock()
        self._open = set()
        self._server = socket.create_server(("127.0.0.1", 0))
        self.port = self._server.getsockname()[1]

    def __enter__(self):
        threading.Thread(target=self._listen, daemon=True).start()
        return self

    def __exit__(self, *_error):
        for s in [self._server, *self._open]:
            try:
                s.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            s.close()

    def _listen(self):
        while True:
            try:
                client, _ = self._server.accept()
            except OSError:
                return
            threading.Thread(target=self._serve, args=(client,), daemon=True).start()

    def _address(self, host):
        with self._lock:
            if host not in self._addresses:
                self._addresses[host] = public_addresses(host)[0]
            return self._addresses[host]

    def _far(self, host, port):
        if host not in self.expected:
            stores.require_known(host)
        return self.route.connect(self._address(host), port, 8)

    def _seen(self, from_far, count):
        if from_far:
            self.route.answered = True
            self.left -= count
        return self.left > 0

    def _serve(self, client):
        self._open.add(client)
        tunnel, name = False, ""
        try:
            client.settimeout(15)
            head, until = b"", time.time() + 15
            while b"\r\n\r\n" not in head:
                more = client.recv(8192)
                if not more or len(head) > 64_000 or time.time() > until:
                    return
                head += more
            head, _, rest = head.partition(b"\r\n\r\n")
            first, *lines = head.decode("latin-1").split("\r\n")
            method, target, _version = first.split(" ")
            tunnel = method == "CONNECT"
            if tunnel:
                name, _, port = target.rpartition(":")
                if port != "443":
                    raise Problem("unsafe_url", "That address is not a public shop page, so it was not opened.")
                name = check_url(f"https://{name}/").hostname
                far = self._far(name, 443)
                client.sendall(b"HTTP/1.1 200 Connected\r\n\r\n")
            else:
                name = urlsplit(target).hostname or ""
                if not self.plain:
                    raise Problem("bad_redirect", "The page tried to move to an insecure address.")
                parts = check_url(target)
                name = parts.hostname
                far = self._far(name, 80)
                kept = [line for line in lines if not re.match(r"(host|connection|proxy-[\w-]+|keep-alive):", line, re.I)]
                path = parts._replace(scheme="", netloc="", fragment="").geturl() or "/"
                far.sendall("\r\n".join([f"{method} {path} HTTP/1.1", f"Host: {name}", "Connection: close", *kept, "", ""]).encode("latin-1"))
            self._open.add(far)
            if rest:
                far.sendall(rest)
            join(client, far, seen=self._seen)
            self._open.discard(far)
        except Problem as p:
            self.refused.setdefault(name, p)
            self._decline(client, tunnel)
        except (OSError, ValueError):
            self._decline(client, tunnel)
        finally:
            self._open.discard(client)
            client.close()

    @staticmethod
    def _decline(client, tunnel):
        """A plain request gets no answer at all, because any answer would look like the shop's own."""
        if tunnel:
            try:
                client.sendall(b"HTTP/1.1 403 Refused\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
            except OSError:
                pass

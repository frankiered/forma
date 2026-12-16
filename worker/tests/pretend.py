"""A small pretend internet on this computer: names, addresses, certificates, shops and proxies. All invented."""
import datetime
import ipaddress
import socket
import socketserver
import ssl
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID

REAL_LOOKUP = socket.getaddrinfo


class Authority:
    """Signs certificates that only these tests trust."""

    def __init__(self, folder):
        self.folder = folder
        self.key = ec.generate_private_key(ec.SECP256R1())
        self.name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Pretend authority")])
        self.file = folder / "authority.pem"
        self.file.write_bytes(self._sign(self.name, self.key, None).public_bytes(serialization.Encoding.PEM))

    def _sign(self, subject, key, names):
        now = datetime.datetime.utcnow()
        b = x509.CertificateBuilder().subject_name(subject).issuer_name(self.name).public_key(key.public_key()).serial_number(x509.random_serial_number())
        b = b.not_valid_before(now - datetime.timedelta(days=1)).not_valid_after(now + datetime.timedelta(days=2)).add_extension(x509.BasicConstraints(ca=names is None, path_length=None), critical=True)
        if names:
            b = b.add_extension(x509.SubjectAlternativeName([x509.DNSName(n) for n in names]), critical=False)
        return b.sign(self.key, hashes.SHA256())

    def context(self, *names):
        key = ec.generate_private_key(ec.SECP256R1())
        cert = self._sign(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, names[0])]), key, names)
        file = self.folder / f"{names[0]}-{x509.random_serial_number()}.pem"
        file.write_bytes(cert.public_bytes(serialization.Encoding.PEM) + key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(file)
        return context


class Shop:
    """One web server. `pages` maps a path to (status, headers, body) or to a function that writes its own answer."""

    def __init__(self, context=None, family=socket.AF_INET):
        self.pages, self.hits, self.names, self.headers = {}, [], [], []
        shop = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def do_GET(self):
                shop.hits.append(self.path)
                shop.headers.append(dict(self.headers))
                page = shop.pages.get(urlsplit(self.path).path, (404, {}, b"none"))
                page = page.pop(0) if isinstance(page, list) else page
                if callable(page):
                    self.close_connection = True
                    return page(self)
                status, headers, body = page
                body = body.encode() if isinstance(body, str) else body
                self.send_response(status)
                for k, v in {"Content-Type": "text/html", "Content-Length": str(len(body)), **headers}.items():
                    if v is not None:
                        self.send_header(k, v)
                self.end_headers()
                self.wfile.write(body)

            do_POST = do_GET

            def log_message(self, *_args):
                pass

        class Server(ThreadingHTTPServer):
            address_family = family
            daemon_threads = True

            def server_bind(self):
                socketserver.TCPServer.server_bind(self)
                self.server_name, self.server_port = self.server_address[:2]

            def handle_error(self, *_args):
                pass  # Clients that give up are part of these tests.

        self.server = Server(("127.0.0.1" if family == socket.AF_INET else "::1", 0), Handler)
        self.port = self.server.server_address[1]
        self.where = self.server.server_address[:2]
        if context:
            def heard(_sock, name, _context):
                shop.names.append(name)
            context.sni_callback = heard
            self.server.socket = context.wrap_socket(self.server.socket, server_side=True, do_handshake_on_connect=False)
        threading.Thread(target=self.server.serve_forever, args=(0.02,), daemon=True).start()

    def close(self):
        self.server.shutdown()
        self.server.server_close()


class Internet:
    """Names lead to public-looking addresses, and those addresses lead to servers on this computer."""

    def __init__(self):
        self.names, self.places, self.dialled, self.lookups = {}, {}, [], []

    def look_up(self, host, port, *args, **kw):
        try:
            ipaddress.ip_address(host)
            return REAL_LOOKUP(host, port, *args, **kw)
        except ValueError:
            pass
        self.lookups.append(host)
        found = self.names.get(host)
        if found is None:
            raise AssertionError(f"A test tried to look up {host}.")
        found = found.pop(0) if found and isinstance(found[0], list) else found
        return [(socket.AF_INET6 if ":" in a else socket.AF_INET, socket.SOCK_STREAM, 6, "", (a, port)) for a in found]

    def dial(self, address, port, seconds):
        self.dialled.append((address, port))
        place = self.places.get((address, port))
        if place is None:
            raise ConnectionRefusedError("nobody there")
        return socket.create_connection(place, seconds)


class PretendProxy:
    """Understands CONNECT only. `answer` is the status line it gives, or None to hang up."""

    def __init__(self, internet, answer="200 OK", context=None):
        self.asked, self.heads = [], []
        self.answer = answer
        proxy = self

        class Handler(socketserver.BaseRequestHandler):
            def handle(self):
                client = self.request
                if context:
                    client = context.wrap_socket(client, server_side=True)
                head = b""
                while b"\r\n\r\n" not in head:
                    more = client.recv(4096)
                    if not more:
                        return
                    head += more
                proxy.heads.append(head.decode("latin-1"))
                target = head.split()[1].decode()
                proxy.asked.append(target)
                if proxy.answer is None:
                    return
                client.sendall(f"HTTP/1.1 {proxy.answer}\r\n\r\n".encode())
                if not proxy.answer.startswith("200"):
                    return
                address, _, port = target.rpartition(":")
                far = socket.create_connection(internet.places[(address.strip("[]"), int(port))], 5)
                threading.Thread(target=pour, args=(client, far), daemon=True).start()
                pour(far, client)

        class Server(socketserver.ThreadingTCPServer):
            daemon_threads = True

            def handle_error(self, *_args):
                pass

        self.server = Server(("127.0.0.1", 0), Handler)
        self.where = self.server.server_address
        threading.Thread(target=self.server.serve_forever, args=(0.02,), daemon=True).start()

    def close(self):
        self.server.shutdown()
        self.server.server_close()


def pour(source, target):
    try:
        while data := source.recv(65536):
            target.sendall(data)
    except (OSError, ValueError):
        pass
    for s in (source, target):
        try:
            s.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass

"""The small proxy that Firefox must use. These tests speak to it directly, without a browser."""
import socket
import ssl

import pytest

from conftest import SHOP
from forma_worker.dial import Route
from forma_worker.guard import Guard
from pretend import Shop


def say(guard, text, tls_name=None, authority=None, then=b""):
    """Sends one request to the guard and returns everything that comes back."""
    s = socket.create_connection(("127.0.0.1", guard.port), 5)
    s.sendall(text.encode())
    out = b""
    try:
        if tls_name:
            head = s.recv(4096)
            if b" 200 " not in head:
                return head
            s = ssl.create_default_context(cafile=str(authority.file)).wrap_socket(s, server_hostname=tls_name)
            s.sendall(then)
        while data := s.recv(65536):
            out += data
    except ConnectionError:
        pass
    finally:
        s.close()
    return out


def connect(host, port=443):
    return f"CONNECT {host}:{port} HTTP/1.1\r\nHost: {host}:{port}\r\n\r\n"


@pytest.fixture
def guard(shop):
    with Guard(Route([])) as g:
        yield g


def test_passes_a_known_store_through_to_the_checked_address(guard, shop, internet, authority):
    shop.pages["/tee"] = (200, {}, "<p>hello</p>")
    out = say(guard, connect("www.shop.com"), "www.shop.com", authority, b"GET /tee HTTP/1.1\r\nHost: www.shop.com\r\nConnection: close\r\n\r\n")
    assert out.endswith(b"<p>hello</p>")
    assert internet.dialled == [(SHOP, 443)]


@pytest.mark.parametrize("host,code", [
    ("www.evil.com", "not_allowed"), ("127.0.0.1", "unsafe_url"), ("localhost", "unsafe_url"), ("169.254.169.254", "unsafe_url"), ("router.internal", "unsafe_url"), ("[::1]", "unsafe_url"), ("2130706433", "unsafe_url"),
])
def test_refuses_other_places_before_any_lookup(guard, internet, host, code):
    assert b" 403 " in say(guard, connect(host))
    assert (internet.lookups, internet.dialled) == ([], [])
    assert {p.code for p in guard.refused.values()} == {code}


@pytest.mark.parametrize("port", [80, 22, 8443, "x", ""])
def test_refuses_other_ports(guard, internet, port):
    assert b" 403 " in say(guard, connect("www.shop.com", port))
    assert internet.dialled == []


def test_a_host_the_page_was_allowed_to_ask_for(guard, internet):
    guard.expected.add("cdn.example-scripts.com")
    internet.names["cdn.example-scripts.com"] = ["10.0.0.1"]
    assert b" 403 " in say(guard, connect("cdn.example-scripts.com"))
    assert internet.lookups == ["cdn.example-scripts.com"] and internet.dialled == []
    assert guard.refused["cdn.example-scripts.com"].code == "unsafe_url"


def test_the_first_answer_is_kept_so_a_name_cannot_change_its_address(guard, internet):
    internet.names["www.shop.com"] = [[SHOP], ["10.0.0.1"]]
    for _ in range(2):
        with socket.create_connection(("127.0.0.1", guard.port), 5) as s:
            s.sendall(connect("www.shop.com").encode())
            assert b" 200 " in s.recv(100)
    assert internet.lookups == ["www.shop.com"]
    assert internet.dialled == [(SHOP, 443)] * 2


def test_plain_requests_are_dropped_without_an_answer(guard, shop, internet):
    """An answer would look like the shop's own."""
    assert say(guard, "GET http://www.shop.com/ HTTP/1.1\r\nHost: www.shop.com\r\n\r\n") == b""
    assert internet.dialled == []
    assert guard.refused["www.shop.com"].code == "bad_redirect"


def test_plain_requests_work_when_the_page_itself_is_plain(shop, online):
    plain = Shop()
    online.places[(SHOP, 80)] = plain.where
    plain.pages["/a"] = (200, {}, "plain")
    with Guard(Route([]), plain=True) as g:
        out = say(g, "GET http://www.shop.com/a?b=c HTTP/1.1\r\nHost: evil.com\r\nProxy-Connection: keep-alive\r\nX-Other: 1\r\n\r\n")
    assert out.endswith(b"plain")
    assert plain.hits == ["/a?b=c"]
    assert plain.headers[0]["Host"] == "www.shop.com" and plain.headers[0]["Connection"] == "close" and "Proxy-Connection" not in plain.headers[0]
    plain.close()


def test_stops_after_too_much_data(shop, authority):
    shop.pages["/big"] = (200, {}, b"x" * 3_000_000)
    with Guard(Route([]), max_bytes=500_000) as g:
        try:
            out = say(g, connect("www.shop.com"), "www.shop.com", authority, b"GET /big HTTP/1.1\r\nHost: www.shop.com\r\n\r\n")
        except OSError:
            out = b""
    assert len(out) < 1_000_000


def test_nothing_is_left_listening(shop):
    with Guard(Route([])) as g:
        port = g.port
    with pytest.raises(OSError):
        socket.create_connection(("127.0.0.1", port), 1)

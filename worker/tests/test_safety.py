"""Addresses, DNS answers and redaction. Every name and address here is invented or reserved."""
import socket

import pytest

from forma_worker.safety import Problem, check_url, public_addresses, redact


def code(call, *args, **kw):
    try:
        call(*args, **kw)
    except Problem as p:
        return p.code
    return "ok"


def answers(*addresses):
    """A stand-in for the system resolver."""
    def resolve(host, port, **_kw):
        return [(socket.AF_INET6 if ":" in a else socket.AF_INET, socket.SOCK_STREAM, 6, "", (a, port)) for a in addresses]
    return resolve


@pytest.mark.parametrize("url", [
    "http://localhost/x", "https://127.0.0.1/", "https://[::1]/", "https://10.0.0.5/a", "https://printer.local/", "https://router.internal/", "https://intranet/",
    "ftp://example.com/", "file:///c:/x", "javascript:alert(1)", "https://user:pass@example.com/", "https://example.com:8443/", "https://example.com:0/", "https://2130706433/", "https://0x7f.1/", "nonsense", "",
    # Other spellings of 127.0.0.1 and of a public address. A shop never uses one.
    "https://0x7f000001/", "https://0177.0.0.1/", "https://127.1/", "https://0x7f.0x0.0x0.0x1/", "https://0x5d.0xb8.0xd8.0x22/", "https://shop.0x1/", "https://93.184.216.34/", "https://127.0.0.1./",
    "https://[::ffff:7f00:1]/", "https://[2002:7f00:1::]/", "https://[64:ff9b::7f00:1]/", "https://[fe80::1%25eth0]/", "https://[oops/",
    # Characters that another reader of the same address may treat as a dot, a slash or the end of the name.
    "https://printer\u3002local/", "https://\uff11\uff12\uff17.0.0.1/", "https://shop.example.com\\.evil.example/", "https://shop example.com/", "https://shop..com/", "https://../x", "https://a%2eb.com/",
])
def test_refuses_what_is_not_a_public_shop_address(url):
    assert code(check_url, url) == "unsafe_url"


@pytest.mark.parametrize("url,host", [
    ("https://www.shop.com/tee?x=1", "www.shop.com"), ("http://shop.com", "shop.com"), ("HTTPS://WWW.Shop.com/a", "www.shop.com"), ("https://www.shop.com./a", "www.shop.com"),
    ("https://www.shop.com:443/a", "www.shop.com"), ("http://shop.com:80/a", "shop.com"), ("https://b\u00fccher.com/", "xn--bcher-kva.com"), ("https://1-2-3.shop.com/", "1-2-3.shop.com"), ("https://127.0.0.1.shop.com/", "127.0.0.1.shop.com"),
])
def test_accepts_ordinary_addresses_and_cleans_the_name(url, host):
    assert check_url(url).hostname == host


def test_keeps_the_path_and_query():
    parts = check_url("https://Shop.com/a%20b/c?d=e&f=g")
    assert (parts.scheme, parts.path, parts.query, parts.geturl()) == ("https", "/a%20b/c", "d=e&f=g", "https://shop.com/a%20b/c?d=e&f=g")


@pytest.mark.parametrize("address", [
    "127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "239.1.1.1", "255.255.255.255", "192.0.0.1", "192.0.0.200", "192.0.2.1", "192.88.99.1", "198.18.0.1", "198.51.100.1", "203.0.113.1", "240.0.0.1",
    "::1", "::", "fe80::1", "fe80::1%eth0", "fec0::1", "fd00::1", "ff02::1", "::ffff:10.0.0.1", "::ffff:7f00:1", "::ffff:1.1.1.1", "::7f00:1", "64:ff9b::7f00:1", "64:ff9b::a00:1", "64:ff9b:1::1", "2002:7f00:1::", "2002:0a00:0001::1", "2002:101:101::1",
    "2001::1", "2001:db8::1", "100::1", "3fff::1", "5f00::1",
])
def test_addresses_that_are_not_on_the_open_internet(address):
    assert code(public_addresses, "shop.com", answers(address)) == "unsafe_url"


@pytest.mark.parametrize("address", ["1.1.1.1", "151.101.1.1", "2606:4700::1111", "2a00:1450:4009::200e"])
def test_addresses_on_the_open_internet(address):
    assert public_addresses("shop.com", answers(address)) == [address]


def test_one_private_answer_refuses_the_whole_name():
    assert code(public_addresses, "shop.com", answers("93.184.216.34", "192.168.0.10")) == "unsafe_url"
    assert code(public_addresses, "shop.com", answers("93.184.216.34", "::1")) == "unsafe_url"


def test_ipv4_comes_first_and_repeats_are_dropped():
    assert public_addresses("shop.com", answers("2606:4700::1111", "1.1.1.1", "1.1.1.1")) == ["1.1.1.1", "2606:4700::1111"]


def test_a_name_without_an_answer_is_a_network_problem():
    def none(*_a, **_k):
        raise socket.gaierror("not found")
    assert code(public_addresses, "shop.com", none) == "network"
    assert code(public_addresses, "shop.com", answers()) == "network"
    assert code(public_addresses, "shop.com", answers("not an address")) == "unsafe_url"


# Put together here, so no file holds anything that looks like a real key.
KEY = "sb_" + "secret_" + "0123456789abcdef"
TOKEN = ".".join("eyJ" + part for part in ("hbGciOiJub25lIn0", "yb2xlIjoieCJ9")) + ".c2lnbmF0dXJl"


@pytest.mark.parametrize("text,secret", [
    ("GET https://alice:s3cret@shop.com/ failed", "s3cret"),
    ("http://alice:s3cr%40et@198.51.100.7:8080 refused", "s3cr%40et"),
    ("proxy 198.51.100.7:8080:alice:s3cret failed", "s3cret"), ("proxy 198.51.100.7:8080:alice:s3cret failed", "198.51.100.7"),
    ("proxy gate.proxy.example:8080 failed", "gate.proxy.example"),
    ("Cookie: session=abc123; token=def456", "def456"), ("Set-Cookie: id=abc123; Path=/", "abc123"),
    ("Authorization: Bearer abc.def.ghi", "abc.def.ghi"), ("authorization: Basic YWI6Y2Q=", "YWI6Y2Q="), ("Proxy-Authorization: Basic YTpi", "YTpi"),
    ("x-forma-secret: hunter2hunter2", "hunter2"), (f"apikey={KEY}", "0123456789"), (f"key {KEY} was refused", "0123456789"),
    (f"token {TOKEN} was refused", "c2lnbmF0dXJl"),
])
def test_redacts_secrets(text, secret):
    cleaned = redact(text)
    assert secret not in cleaned
    assert "hidden" in cleaned


def test_redaction_leaves_ordinary_words_alone():
    line = "The shop refuses automated reading (403). See https://www.shop.com/a/b?c=d at 10:30:15."
    assert redact(line) == line

"""Optional proxies. Every proxy here is invented and runs on this computer."""
import base64

import pytest

from conftest import SHOP, SHOP6
from forma_worker import fetch, proxies
from forma_worker.dial import Route
from forma_worker.fetch import get
from forma_worker.proxies import Proxy, load, parse
from forma_worker.safety import Problem
from pretend import PretendProxy

TEE = "https://www.shop.com/tee"


# The file -------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("line,expected", [
    ("198.51.100.7:8080", Proxy("198.51.100.7", 8080)), ("gate.proxy.example:3128", Proxy("gate.proxy.example", 3128)), ("[2001:db8::7]:8080", Proxy("2001:db8::7", 8080)),
    ("198.51.100.7:8080:alice:pa:ss", Proxy("198.51.100.7", 8080, "alice", "pa:ss")), ("http://198.51.100.7:8080", Proxy("198.51.100.7", 8080)),
    ("http://alice:p%40ss%3Aword@gate.proxy.example:8080/", Proxy("gate.proxy.example", 8080, "alice", "p@ss:word")), ("HTTPS://alice:secret@gate.proxy.example:443", Proxy("gate.proxy.example", 443, "alice", "secret", True)),
])
def test_reads_each_form(line, expected):
    assert parse(line) == expected


@pytest.mark.parametrize("line", [
    "198.51.100.7", "198.51.100.7:0", "198.51.100.7:70000", "198.51.100.7:8080:alice", "198.51.100.7:port", "http://198.51.100.7", "http://gate.proxy.example:8080/path", "socks5://198.51.100.7:1080", "http://:secret@gate.proxy.example:8080",
    "http://alice:a%0d%0ab@gate.proxy.example:8080", "http://al%3Aice:x@gate.proxy.example:8080", "two words:80", "http://[oops:80",
])
def test_refuses_what_it_cannot_use(line):
    assert parse(line) is None


@pytest.fixture
def listed(tmp_path, monkeypatch):
    """Writes a pretend proxy file and turns proxies on."""
    def write(text):
        file = tmp_path / "pretend-proxies.txt"
        file.write_text(text, "utf8")
        monkeypatch.setenv("FORMA_USE_PROXIES", "1")
        monkeypatch.setenv("FORMA_PROXIES_FILE", str(file))
    return write


def test_blank_lines_and_comments_are_skipped_and_repeats_are_dropped(listed):
    listed("\ufeff# mine\n\n198.51.100.7:8080\n  198.51.100.8:8080:alice:secret  \n198.51.100.7:8080\n")
    assert [p.port for p in load()] == [8080, 8080]


def test_off_unless_asked_for(listed, monkeypatch):
    listed("198.51.100.7:8080")
    monkeypatch.delenv("FORMA_USE_PROXIES")
    assert load() == []


def test_a_missing_file_means_direct(monkeypatch, tmp_path):
    monkeypatch.setenv("FORMA_USE_PROXIES", "1")
    assert load() == []
    monkeypatch.setenv("FORMA_PROXIES_FILE", str(tmp_path / "nowhere.txt"))
    assert load() == []


@pytest.mark.parametrize("text,words", [("198.51.100.7:8080\nalice:secret@oops\n", "line 2"), ("# nothing yet\n", "holds no proxy")])
def test_a_file_with_a_mistake_sends_nothing(listed, shop, internet, text, words):
    listed(text)
    with pytest.raises(Problem) as p:
        get(TEE)
    assert p.value.code == "proxy" and words in p.value.message
    assert "secret" not in p.value.message
    assert internet.dialled == [] and shop.hits == []


def test_a_proxy_never_shows_itself():
    p = Proxy("gate.proxy.example", 8080, "alice", "secret")
    assert "gate" not in f"{p} {p!r} {[p]}" and "secret" not in f"{p} {p!r}"


# The route ------------------------------------------------------------------------------------------------------------
@pytest.fixture
def gate(internet, monkeypatch):
    """Starts pretend proxies at public-looking addresses, tried in the order given."""
    monkeypatch.setattr("forma_worker.dial.random.shuffle", lambda _list: None)
    started = []

    def start(*answers, context=None):
        out = []
        for n, answer in enumerate(answers):
            proxy = PretendProxy(internet, answer, context)
            internet.places[(f"198.51.100.{n + 1}", 8080)] = proxy.where
            started.append(proxy)
            out.append(proxy)
        return out
    yield start
    for p in started:
        p.close()


def use(count, **kw):
    return Route([Proxy(f"198.51.100.{n + 1}", 8080, **kw) for n in range(count)])


@pytest.fixture(autouse=True)
def no_waits(monkeypatch):
    monkeypatch.setattr(fetch, "_wait", lambda _s: None)


def test_the_proxy_gets_the_checked_address_and_the_shop_gets_no_password(shop, internet, gate):
    [proxy] = gate("200 OK")
    shop.pages["/tee"] = (200, {}, "<p>hello</p>")
    assert get(TEE, route=use(1, user="alice", password="secret"))["text"] == "<p>hello</p>"
    assert set(proxy.asked) == {f"{SHOP}:443"}
    assert all(f"Basic {base64.b64encode(b'alice:secret').decode()}" in h and "shop.com" not in h for h in proxy.heads)
    assert {a for a, _ in internet.dialled} == {"198.51.100.1"}
    assert set(shop.names) == {"www.shop.com"} and "Proxy-Authorization" not in str(shop.headers)


def test_ipv6_through_a_proxy(shop, internet, gate):
    [proxy] = gate("200 OK")
    internet.names["www.shop.com"] = [SHOP6]
    internet.places[(SHOP6, 443)] = shop.where
    shop.pages["/tee"] = (200, {}, "ok")
    get(TEE, route=use(1))
    assert set(proxy.asked) == {f"[{SHOP6}]:443"}


def test_the_certificate_is_still_checked_through_a_proxy(shop, gate, monkeypatch):
    import certifi
    import requests.adapters
    gate("200 OK", "200 OK")
    monkeypatch.setattr(requests.adapters, "DEFAULT_CA_BUNDLE_PATH", certifi.where())
    with pytest.raises(Problem) as p:
        get(TEE, route=use(2))
    assert p.value.code == "certificate" and shop.hits == []


def test_a_proxy_that_is_reached_over_tls(shop, gate, authority):
    [proxy] = gate("200 OK", context=authority.context("gate.proxy.example"))
    shop.pages["/tee"] = (200, {}, "x" * 300_000)
    import forma_worker.dial as dial
    inner = dial.open_socket
    route = Route([Proxy("gate.proxy.example", 8080, "alice", "secret", True)])
    dial.open_socket = lambda host, port, seconds: inner("198.51.100.1" if host == "gate.proxy.example" else host, port, seconds)
    try:
        assert len(get(TEE, route=route)["text"]) == 300_000
    finally:
        dial.open_socket = inner
    assert set(proxy.asked) == {f"{SHOP}:443"}


@pytest.mark.parametrize("url", ["https://10.0.0.1/", "https://router.internal/", "https://www.evil.com/"])
def test_destination_checks_hold_through_a_proxy(shop, gate, url):
    [proxy] = gate("200 OK")
    with pytest.raises(Problem):
        get(url, route=use(1))
    assert proxy.asked == []


def test_a_private_answer_is_refused_before_the_proxy_hears_of_it(shop, internet, gate):
    [proxy] = gate("200 OK")
    internet.names["www.shop.com"] = ["192.168.0.1"]
    with pytest.raises(Problem) as p:
        get(TEE, route=use(1))
    assert p.value.code == "unsafe_url" and proxy.asked == []


@pytest.mark.parametrize("failure", ["407 Proxy Authentication Required", "502 Bad Gateway", "403 Forbidden", None])
def test_moves_on_when_the_proxy_itself_fails(shop, gate, failure):
    broken, working = gate(failure, "200 OK")
    shop.pages["/tee"] = (200, {}, "ok")
    assert get(TEE, route=use(2))["text"] == "ok"
    assert len(broken.asked) == 1 and working.asked


def test_moves_on_when_nobody_answers_at_the_proxy(shop, gate, internet):
    gate("200 OK", "200 OK")
    del internet.places[("198.51.100.1", 8080)]
    shop.pages["/tee"] = (200, {}, "ok")
    assert get(TEE, route=use(2))["text"] == "ok"


@pytest.mark.parametrize("answer", [(403, {}, "no"), (429, {}, "slow"), (200, {}, "<title>Just a moment</title>"), (500, {}, "oops")])
def test_never_moves_on_after_the_shop_has_answered(shop, gate, answer):
    first, second = gate("200 OK", "200 OK")
    shop.pages["/tee"] = answer
    with pytest.raises(Problem):
        get(TEE, route=use(2))
    assert first.asked and second.asked == []


def test_stays_with_its_proxy_once_the_shop_has_answered(shop, gate):
    first, second = gate("200 OK", "200 OK")
    shop.pages["/tee"] = (200, {}, "ok")
    route = use(2)
    get("https://www.shop.com/robots.txt", route=route)
    first.answer = "502 Bad Gateway"
    with pytest.raises(Problem) as p:
        get(TEE, route=route)
    assert p.value.code == "proxy" and second.asked == []


def test_when_no_proxy_works_nothing_goes_out_directly(shop, gate, internet, log, capsys):
    gate("407 No", None)
    with pytest.raises(Problem) as p:
        get(TEE, route=use(2, user="alice", password="secret"))
    assert p.value.code == "proxy"
    assert (SHOP, 443) not in internet.dialled and shop.hits == []
    said = str(log()) + p.value.message + str(capsys.readouterr())
    assert not any(secret in said for secret in ("198.51.100", "8080", "alice", "secret"))


def test_one_route_for_the_whole_job(shop, gate, listed):
    """The robots file, the redirect and the page all leave the same way."""
    listed("198.51.100.1:8080\n198.51.100.2:8080\n")
    first, second = gate("200 OK", "200 OK")
    shop.pages |= {"/old": (302, {"Location": "/tee"}, ""), "/tee": (200, {}, "ok")}
    get("https://www.shop.com/old")
    assert len(first.asked) == 3 and second.asked == []

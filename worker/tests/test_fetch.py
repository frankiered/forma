"""Ordinary requests, against pretend shops on this computer."""
import email.utils
import gzip
import socket
import threading
import time
import zlib

import pytest

from conftest import SHOP, SHOP6
from forma_worker import fetch, limits
from forma_worker.fetch import get
from forma_worker.safety import Problem
from pretend import Shop

TEE = "https://www.shop.com/tee"
PAGE = (200, {}, "<p>hello</p>")


@pytest.fixture(autouse=True)
def short_waits(monkeypatch):
    """Keeps the length of each wait before a second try, without waiting."""
    waits = []
    monkeypatch.setattr(fetch, "_wait", waits.append)
    return waits


def problem(url=TEE, **kw):
    with pytest.raises(Problem) as caught:
        get(url, **kw)
    return caught.value


# The connection -------------------------------------------------------------------------------------------------------
def test_reads_a_page_at_the_checked_address_under_its_real_name(shop, internet):
    shop.pages["/tee"] = PAGE
    r = get(f"{TEE}?a=1#top")
    assert (r["status"], r["text"], r["contentType"]) == (200, "<p>hello</p>", "text/html")
    assert shop.hits == ["/robots.txt", "/tee?a=1"]
    assert set(shop.names) == {"www.shop.com"}
    assert shop.headers[-1]["Host"] == "www.shop.com"
    assert shop.headers[-1]["User-Agent"].startswith("PersonalGarmentFitTool/")
    assert set(internet.dialled) == {(SHOP, 443)}


def test_works_over_ipv6(online, authority):
    s = Shop(authority.context("www.shop.com"), family=socket.AF_INET6)
    online.names["www.shop.com"] = [SHOP6]
    online.places[(SHOP6, 443)] = s.where
    s.pages["/tee"] = PAGE
    assert get(TEE)["text"] == "<p>hello</p>"
    assert s.names[-1] == "www.shop.com"
    s.close()


def test_a_certificate_for_another_name_is_refused(shop, online, authority):
    other = Shop(authority.context("www.other.com"))
    online.places[(SHOP, 443)] = other.where
    assert problem().code == "certificate"
    assert other.hits == []
    other.close()


def test_a_certificate_for_the_bare_address_is_not_enough(shop, online, authority):
    other = Shop(authority.context(SHOP))
    online.places[(SHOP, 443)] = other.where
    assert problem().code == "certificate"
    other.close()


def test_a_certificate_from_an_unknown_authority_is_refused(shop, monkeypatch):
    import certifi
    import requests.adapters
    monkeypatch.setattr(requests.adapters, "DEFAULT_CA_BUNDLE_PATH", certifi.where())
    assert problem().code == "certificate"
    assert shop.hits == []


def test_the_name_is_looked_up_once_for_each_request(shop, internet):
    """A second lookup could give a different, private answer."""
    shop.pages["/tee"] = PAGE
    internet.names["www.shop.com"] = [[SHOP], [SHOP]]
    get(TEE)
    assert internet.lookups == ["www.shop.com"] * 2
    assert set(internet.dialled) == {(SHOP, 443)}


def test_a_name_that_leads_somewhere_private_is_never_dialled(shop, internet):
    internet.names["www.shop.com"] = [SHOP, "10.0.0.1"]
    assert problem().code == "unsafe_url"
    assert internet.dialled == []


@pytest.mark.parametrize("url", ["https://www.shop-com.com/tee", "https://notshop.com/", "https://shop.com.evil.com/", "https://93.184.216.34.nip.io/"])
def test_a_host_that_is_no_known_store_is_refused_before_any_lookup(shop, internet, log, url):
    p = problem(url)
    assert (p.code, p.held) == ("not_allowed", False)
    assert (internet.lookups, internet.dialled) == ([], [])
    assert [(line["code"], line["status"], line["ok"]) for line in log()] == [("not_allowed", None, False)]


def test_data_hosts_and_test_hosts_are_allowed(shop, online, monkeypatch, authority):
    monkeypatch.setenv("FORMA_TEST_HOSTS", "extra.com")
    data = Shop(authority.context("data.example-cdn.com", "a.extra.com"))
    online.places[("151.101.1.1", 443)] = data.where
    online.names |= {"data.example-cdn.com": ["151.101.1.1"], "a.extra.com": ["151.101.1.1"]}
    data.pages["/x.json"] = (200, {"Content-Type": "application/json"}, "{}")
    assert get("https://data.example-cdn.com/x.json")["text"] == "{}"
    assert get("https://a.extra.com/x.json")["text"] == "{}"
    data.close()


# Redirects ------------------------------------------------------------------------------------------------------------
def moved(to, status=302):
    return (status, {"Location": to}, "")


def test_follows_a_redirect_and_says_where_it_ended(shop):
    shop.pages |= {"/old": moved("/tee"), "/tee": PAGE}
    assert get("https://www.shop.com/old")["url"] == TEE


@pytest.mark.parametrize("to,code", [
    ("https://127.0.0.1/x", "unsafe_url"), ("https://169.254.169.254/latest", "unsafe_url"), ("https://router.internal/", "unsafe_url"), ("https://[::1]/", "unsafe_url"), ("https://[oops/", "unsafe_url"), ("file:///etc/passwd", "bad_redirect"),
    ("http://www.shop.com/tee", "bad_redirect"), ("HTTP://www.shop.com/tee", "bad_redirect"), ("https://user:pass@www.shop.com/", "unsafe_url"), ("https://www.evil.com/", "not_allowed"), ("/old", "bad_redirect"),
])
def test_redirects_that_are_not_followed(shop, internet, to, code):
    shop.pages["/old"] = moved(to)
    assert problem("HTTPS://www.shop.com/old").code == code
    assert set(internet.dialled) == {(SHOP, 443)}


def test_a_redirect_to_a_name_with_a_private_address(shop, internet):
    internet.names["inside.shop.com"] = ["192.168.1.1"]
    shop.pages["/old"] = moved("https://inside.shop.com/")
    assert problem("https://www.shop.com/old").code == "unsafe_url"
    assert set(internet.dialled) == {(SHOP, 443)}


def test_the_robots_rules_hold_for_the_page_a_redirect_leads_to(shop):
    shop.pages["/old"] = moved("/private/tee")
    assert problem("https://www.shop.com/old").code == "robots"
    assert "/private/tee" not in shop.hits


# Limits ---------------------------------------------------------------------------------------------------------------
def test_a_page_that_is_too_large(shop):
    shop.pages["/tee"] = (200, {}, b"x" * 60_000)
    assert problem(max_bytes=50_000).code == "too_large"


def test_a_page_that_says_it_is_too_large_is_not_read(shop):
    def claims(h):
        h.wfile.write(b"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 99999999\r\n\r\n<p>")
        time.sleep(1)
    shop.pages["/tee"] = claims
    started = time.time()
    assert problem().code == "too_large"
    assert time.time() - started < 0.9


@pytest.mark.parametrize("pack,name", [(gzip.compress, "gzip"), (zlib.compress, "deflate"), (lambda b: zlib.compress(b)[2:-4], "deflate"), (lambda b: gzip.compress(b[:3]) + gzip.compress(b[3:]), "gzip"), (lambda b: b, "identity")])
def test_reads_compressed_pages(shop, pack, name):
    shop.pages["/tee"] = (200, {"Content-Encoding": name}, pack(b"<p>hello</p>"))
    assert get(TEE)["text"] == "<p>hello</p>"


def test_a_small_file_that_unpacks_to_a_huge_one(shop):
    shop.pages["/tee"] = (200, {"Content-Encoding": "gzip"}, gzip.compress(b"a" * 60_000_000))
    started = time.time()
    assert problem().code == "too_large"
    assert time.time() - started < 2


@pytest.mark.parametrize("name", ["gzip, gzip", "br", "zstd", "compress"])
def test_packing_that_was_not_asked_for_is_not_unpacked(shop, name):
    shop.pages["/tee"] = (200, {"Content-Encoding": name}, gzip.compress(gzip.compress(b"a" * 1000)))
    assert problem().code == "bad_type"
    assert "br" not in shop.headers[-1]["Accept-Encoding"]


def test_a_broken_archive_is_a_broken_connection(shop):
    shop.pages["/tee"] = (200, {"Content-Encoding": "gzip"}, gzip.compress(b"hello" * 1000)[:30])
    assert problem().code == "network"


def test_the_body_of_a_redirect_is_never_read(shop):
    shop.pages |= {"/old": (302, {"Location": "/tee", "Content-Encoding": "gzip", "Content-Length": "99999999"}, b"x"), "/tee": PAGE}
    started = time.time()
    assert get("https://www.shop.com/old")["url"] == TEE
    assert time.time() - started < 2


def drip(head, piece, every=0.1):
    """Sends a little at a time, so no single wait is ever long."""
    def page(h):
        h.wfile.write(head)
        for _ in range(100):
            h.wfile.write(piece)
            time.sleep(every)
    return page


@pytest.mark.parametrize("page", [
    lambda h: time.sleep(4), drip(b"HTTP/1.1 200 OK\r\n", b"X-A: b\r\n"), drip(b"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 5000\r\n\r\n", b"x"),
    drip(b"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nConnection: close\r\n\r\n", b"x"),
])
def test_the_time_limit_covers_the_whole_answer(shop, page):
    shop.pages["/robots.txt"] = (404, {}, "")
    shop.pages["/tee"] = page
    started = time.time()
    assert problem(seconds=1).code == "timeout"
    assert time.time() - started < 3.5
    assert shop.hits.count("/tee") == 2


def test_waiting_for_a_turn_does_not_use_up_the_time_for_the_answer(shop):
    shop.pages["/tee"] = PAGE
    get("https://www.shop.com/robots.txt")
    release = threading.Event()

    def hold():
        with limits.turn("www.shop.com"):
            release.wait(1.6)
    t = threading.Thread(target=hold)
    t.start()
    time.sleep(0.2)
    assert get(TEE, seconds=1)["text"] == "<p>hello</p>"
    t.join()


# Trying again ---------------------------------------------------------------------------------------------------------
def test_one_more_try_after_a_passing_error(shop, short_waits):
    shop.pages["/tee"] = [(500, {}, "oops"), PAGE]
    assert get(TEE)["text"] == "<p>hello</p>"
    assert len(short_waits) == 1 and 1 <= short_waits[0] <= 3


def test_the_wait_before_the_second_try_varies():
    assert len({fetch._jitter() for _ in range(20)}) > 10


def test_one_more_try_after_a_broken_connection(shop):
    def hang_up(h):
        h.connection.shutdown(socket.SHUT_RDWR)
    shop.pages["/tee"] = [hang_up, PAGE]
    assert get(TEE)["text"] == "<p>hello</p>"


def test_never_more_than_two_tries(shop):
    shop.pages["/tee"] = (502, {}, "oops")
    assert problem().code == "bad_status"
    assert shop.hits.count("/tee") == 2


@pytest.mark.parametrize("status,code", [(502, "bad_status"), (503, "rate_limited")])
def test_a_job_from_the_queue_gets_one_try_because_the_queue_tries_again(shop, status, code):
    shop.pages["/tee"] = (status, {}, "oops")
    assert problem(retry=False).code == code
    assert shop.hits.count("/tee") == 1


@pytest.mark.parametrize("status,headers,code", [
    (401, {}, "blocked"), (403, {}, "blocked"), (451, {}, "blocked"), (404, {}, "not_found"), (410, {}, "not_found"), (429, {}, "rate_limited"), (503, {"Retry-After": "60"}, "rate_limited"), (400, {}, "bad_status"), (200, {"Content-Type": "application/zip"}, "bad_type"),
])
def test_an_answer_is_never_asked_for_twice(shop, short_waits, status, headers, code):
    shop.pages["/tee"] = (status, headers, "no")
    assert problem().code == code
    assert shop.hits.count("/tee") == 1
    assert short_waits == []


def test_a_refusal_holds_back_the_next_request(shop, log):
    shop.pages |= {"/tee": (403, {}, "no"), "/other": PAGE}
    first, second = problem(), problem("https://www.shop.com/other")
    assert (first.code, first.held, first.message) == ("blocked", False, "The shop refuses automated reading (403).")
    assert (second.code, second.held) == ("blocked", True)
    assert second.message.startswith("Not sent. This shop refused an earlier request at ")
    assert "/other" not in shop.hits
    assert [(line["url"], line["ok"], line["status"], line["code"], line["held"]) for line in log()] == [
        ("https://www.shop.com/robots.txt", True, 200, "ok", False), (TEE, False, 403, "blocked", False), ("https://www.shop.com/other", False, None, "blocked", True),
    ]


@pytest.mark.parametrize("value,low,high", [
    ("120", 115, 120), (email.utils.formatdate(time.time() + 300, usegmt=True), 200, 300), ("\u00b2", 890, 900), ("soon", 890, 900), ("", 890, 900), ("-5", 890, 900), ("999999999", 86_000, 86_400), ("Wed, 01 Jan 2020 00:00:00 GMT", 0, 60),
])
def test_retry_after(shop, value, low, high):
    shop.pages["/tee"] = (429, {"Retry-After": value}, "slow down")
    assert low <= problem().retry_after <= high + 1


def test_a_busy_shop_without_a_time_gets_one_more_try_and_then_a_pause(shop):
    shop.pages["/tee"] = (503, {}, "busy")
    p = problem()
    assert (p.code, p.retry_after, shop.hits.count("/tee")) == ("rate_limited", 900, 2)


# Robots and challenges -------------------------------------------------------------------------------------------------
def test_a_page_the_robots_file_forbids_is_never_requested(shop, log):
    assert problem("https://www.shop.com/private/y").code == "robots"
    assert shop.hits == ["/robots.txt"]
    assert log()[-1]["code"] == "robots" and log()[-1]["status"] is None


@pytest.mark.parametrize("headers", [{"Content-Type": "application/octet-stream"}, {"Content-Type": None}])
def test_the_robots_file_counts_whatever_type_it_claims(shop, headers):
    shop.pages["/robots.txt"] = (200, headers, "User-agent: *\nDisallow: /")
    assert problem().code == "robots"


def test_a_shop_that_cannot_show_its_robots_file_is_not_read(shop):
    shop.pages |= {"/robots.txt": (500, {}, "oops"), "/tee": PAGE}
    assert problem().code == "bad_status"
    assert "/tee" not in shop.hits


def test_a_shop_without_a_robots_file_is_read(shop):
    shop.pages |= {"/robots.txt": (404, {}, "none"), "/tee": PAGE}
    assert get(TEE)["status"] == 200


CHALLENGE = "<html><head><title>Just a moment...</title></head><body><div id='cf-challenge'></div></body></html>"


BARE = "<html><head>{}</head><body><script>var i = 1;</script></body></html>"
WORDS = "<p>" + "A soft tee with a straight hem. " * 40 + "</p>"


@pytest.mark.parametrize("page,expected", [
    (BARE.format("<meta http-equiv='refresh' content=\"5; URL='/us/?bm-verify=AAQ'\">"), True), (BARE.format("<title>Access Denied</title>"), True), (BARE.format("<title> Just a moment...</title>"), True),
    (BARE.format("<script>window['istlWasHere'] = 1</script>"), True), (BARE.format("<script>var isBotPage = !0</script>"), True), (BARE.format("<script>isBotPage=true</script>"), True), (BARE.format("<script>isBotPage = false</script>"), False),
    (BARE.format("<script src='https://geo.captcha-delivery.com/c.js'></script>"), True), ("Please verify you are a human", True), (BARE.format("<title>Tee</title>"), False),
    (BARE.format("<script>" + "x" * 90_000 + "</script><script>window['istlWasHere']=1</script>"), True), (BARE.format("<script>" + "x" * 90_000 + " bm-verify</script>") + WORDS, False),
    (BARE.format('<script type="application/ld+json">{}</script><script>/* bm-verify */</script>'), False), ("<script " * 200_000 + "bm-verify", False),
], ids=range(14))
def test_what_counts_as_a_security_check(page, expected):
    started = time.time()
    assert fetch.looks_like_challenge(page) is expected
    assert time.time() - started < 1


def test_a_security_check_with_status_200_is_a_refusal(shop):
    shop.pages["/tee"] = (200, {}, CHALLENGE)
    p = problem()
    assert (p.code, shop.hits.count("/tee")) == ("blocked", 1)
    assert problem().held


# Text -----------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("kind,body,text", [
    ("text/html", "\u00a320".encode(), "\u00a320"), ("text/html; charset=ISO-8859-1", b"\xa320", "\u00a320"), ("text/html; charset=windows-1252", b"\x8020", "\u20ac20"),
    ('text/html; charset="utf-8"', "\u00a320".encode(), "\u00a320"), ("text/html; charset=no-such-thing", "\u00a320".encode(), "\u00a320"), ("text/html; charset=hex", b"a320", "a320"), ("application/json", b'"\xff"', '"\ufffd"'),
])
def test_text_is_read_in_the_encoding_the_shop_names(shop, kind, body, text):
    shop.pages["/tee"] = (200, {"Content-Type": kind}, body)
    assert get(TEE)["text"] == text


def test_every_answer_is_one_line_in_the_log(shop, log):
    shop.pages["/tee"] = [(500, {}, "oops"), (200, {}, "<p>hello</p>")]
    get(f"{TEE}?access_token=abc")
    assert [(line["url"], line["method"], line["ok"], line["status"], line["code"]) for line in log()] == [
        ("https://www.shop.com/robots.txt", "get", True, 200, "ok"), (f"{TEE}?access_token=[hidden]", "get", False, 500, "bad_status"), (f"{TEE}?access_token=[hidden]", "get", True, 200, "ok"),
    ]

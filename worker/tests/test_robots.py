"""The same cases as tests/unit/network.test.ts, and the ways a robots file can be misread."""
import time

import pytest

from forma_worker import robots
from forma_worker.robots import allowed, permits
from forma_worker.safety import Problem

RULES = "User-agent: *\nAllow: /*?variant=\nDisallow: /*?\nDisallow: /cart\nDisallow: /*/size-guide$\n\nUser-agent: other\nDisallow: /"


@pytest.fixture(autouse=True)
def forget():
    robots._cache.clear()


@pytest.mark.parametrize("path,expected", [
    ("/products/tee", True), ("/products/tee?variant=2", True), ("/products/tee?x=1", False), ("/cart/a", False), ("/us/size-guide", False), ("/us/size-guide/more", True),
])
def test_same_cases_as_the_website(path, expected):
    assert permits(RULES, path) is expected


def test_an_empty_file_allows_everything():
    assert permits("", "/a")


def test_our_own_name_beats_the_star():
    text = "User-agent: *\nDisallow: /\n\nUser-agent: PersonalGarmentFitTool\nDisallow: /private"
    assert permits(text, "/tee")
    assert not permits(text, "/private/x")


def test_allow_wins_a_tie():
    assert permits("User-agent: *\nDisallow: /tee\nAllow: /tee", "/tee")


def test_a_byte_order_mark_does_not_hide_the_first_group():
    assert not permits("﻿User-agent: *\nDisallow: /", "/tee")


def test_a_hostile_file_does_not_take_forever():
    started = time.time()
    permits("User-agent: *\nDisallow: /" + "*a" * 40 + "$", "/" + "a" * 1900)
    permits("User-agent: *\nDisallow: /" + " " * 500_000 + "x", "/tee")
    assert time.time() - started < 1


def reader(text, seen=None):
    def fetch(url):
        if seen is not None:
            seen.append(url)
        return {"text": text}
    return fetch


@pytest.mark.parametrize("url,expected", [
    ("https://shop.com", False), ("https://shop.com/", False),
])
def test_the_home_page_counts_as_a_path(url, expected):
    assert allowed(url, reader("User-agent: *\nDisallow: /$")) is expected


@pytest.mark.parametrize("path", ["/a/../private/x", "/./private/x", "/private/x"])
def test_the_path_that_is_really_sent_is_the_one_that_is_checked(path):
    assert not allowed(f"https://shop.com{path}", reader("User-agent: *\nDisallow: /private/"))


def test_the_file_is_read_once_per_origin_and_read_again_after_an_hour(monkeypatch):
    seen = []
    for path in ("/a", "/b"):
        allowed(f"https://shop.com{path}", reader("", seen))
    assert seen == ["https://shop.com/robots.txt"]
    now = time.time()
    monkeypatch.setattr(robots.time, "time", lambda: now + 3700)
    allowed("https://shop.com/c", reader("", seen))
    assert len(seen) == 2


def test_a_missing_file_allows_and_a_failing_one_does_not():
    def gone(_url):
        raise Problem("not_found", "gone")

    def broken(_url):
        raise Problem("bad_status", "500")
    assert allowed("https://a.com/x", gone)
    with pytest.raises(Problem):
        allowed("https://b.com/x", broken)

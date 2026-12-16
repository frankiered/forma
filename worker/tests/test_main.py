"""The commands and lines that the store agents and the live checker depend on."""
import json
from pathlib import Path

import pytest

from forma_worker import __main__ as cli

TEE = "https://www.shop.com/tee"


@pytest.fixture(autouse=True)
def own_cache(tmp_path, monkeypatch):
    monkeypatch.setattr(cli, "OUT", tmp_path / "cache")
    return tmp_path / "cache"


def lines(capsys):
    return [json.loads(line) for line in capsys.readouterr().out.splitlines()]


def test_get_prints_where_the_answer_is(shop, capsys, own_cache):
    shop.pages["/tee"] = (200, {}, "<p>\u00a320</p>")
    assert cli.main(["get", TEE]) == 0
    [line] = lines(capsys)
    assert set(line) == {"url", "ok", "characters", "saved"}
    assert (line["url"], line["ok"], line["characters"]) == (TEE, True, 10)
    path = Path(line["saved"])
    assert path.parent == own_cache / "www.shop.com" and path.name == "e0cace3a93cc252a.json"
    saved = json.loads(path.read_text("utf8"))
    assert set(saved) == {"url", "method", "fetchedAt", "sources"}
    assert saved["method"] == "get" and saved["sources"] == [{"url": TEE, "text": "<p>\u00a320</p>", "kind": "page"}]


def test_a_second_get_uses_the_saved_copy_and_fresh_does_not(shop, capsys):
    shop.pages["/tee"] = (200, {}, "one")
    for args in (["get", TEE], ["get", TEE], ["get", TEE, "--fresh"]):
        cli.main(args)
    assert shop.hits.count("/tee") == 2
    assert all(line["ok"] for line in lines(capsys))


def test_failures_go_on_to_the_next_address(shop, capsys):
    shop.pages |= {"/gone": (404, {}, "x"), "/tee": (200, {}, "ok")}
    assert cli.main(["get", "https://www.shop.com/gone", TEE, "https://www.shop-com.com/"]) == 1
    gone, tee, lookalike = lines(capsys)
    assert gone == {"url": "https://www.shop.com/gone", "ok": False, "code": "not_found", "message": "That page no longer exists.", "retryAfter": None, "held": False}
    assert tee["ok"] and lookalike["code"] == "not_allowed"


def test_a_held_answer_is_marked(shop, capsys):
    shop.pages["/tee"] = (403, {}, "no")
    cli.main(["get", TEE, "https://www.shop.com/other"])
    first, second = lines(capsys)
    assert (first["code"], first["held"]) == ("blocked", False)
    assert (second["code"], second["held"]) == ("blocked", True)
    assert second["message"].startswith("Not sent. ") and second["retryAfter"] > 21_000


def test_a_saved_copy_of_an_unknown_host_is_not_used(shop, capsys):
    url = "https://www.shop-com.com/tee"
    cli.save(url, "get", [{"url": url, "text": "x", "kind": "page"}])
    assert cli.main(["get", url]) == 1
    assert lines(capsys)[0]["code"] == "not_allowed"


def test_once_means_one_try(shop, capsys):
    shop.pages["/tee"] = (500, {}, "oops")
    cli.main(["get", TEE, "--once"])
    assert shop.hits.count("/tee") == 1


def test_read_goes_through_the_pipeline(shop, capsys):
    shop.pages["/tee"] = (200, {}, "<h1>Tee</h1><p>" + "Plain words. " * 60)
    assert cli.main(["read", TEE, "https://www.other.com/tee"]) == 1
    tee, other = lines(capsys)
    assert tee["ok"] and json.loads(Path(tee["saved"]).read_text("utf8"))["method"] == "read"
    assert other["code"] == "needs_page"


def test_a_mistake_in_the_worker_costs_one_line_only(shop, capsys, monkeypatch):
    shop.pages["/tee"] = (200, {}, "ok")
    real = cli.fetch

    def fetch(command, url, steps, retry):
        if url.endswith("/odd"):
            raise RuntimeError("secret page text")
        return real(command, url, steps, retry)
    monkeypatch.setattr(cli, "fetch", fetch)
    assert cli.main(["get", "https://www.shop.com/odd", TEE]) == 1
    odd, tee = lines(capsys)
    assert (odd["code"], odd["message"]) == ("failed", "Something went wrong in the worker (RuntimeError).") and tee["ok"]

"""Real headless Firefox against pretend shops on this computer."""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

import pytest

from conftest import SHOP
from forma_worker import browser, limits, pipeline
from forma_worker.safety import Problem
from pretend import Shop

pytestmark = pytest.mark.firefox
TEE = "https://www.shop.com/tee"
SHELL = "<html><head><title>Shop</title></head><body><div id='root'></div><script>{}</script></body></html>"
DRAW = "document.getElementById('root').innerHTML = '<h1>Drawn tee</h1><p>One hundred percent cotton</p>'"


@pytest.fixture(autouse=True)
def pretend_certificates(monkeypatch):
    """Firefox does not know the pretend authority. The worker's own requests still check it."""
    monkeypatch.setattr(browser, "CONTEXT", {**browser.CONTEXT, "ignore_https_errors": True})
    monkeypatch.setattr(browser, "SETTLE_MS", 300)


def firefoxes(mark):
    """Process ids of the Firefoxes whose command line holds `mark`."""
    if sys.platform == "win32":
        out = subprocess.run(["powershell", "-NoProfile", "-Command", "Get-CimInstance Win32_Process -Filter \"Name='firefox.exe'\" | ForEach-Object { \"$($_.ProcessId) $($_.CommandLine)\" }"], capture_output=True, text=True).stdout
        return [line.split()[0] for line in out.splitlines() if mark.lower() in line.lower()]
    return [p.name for p in Path("/proc").iterdir() if p.name.isdigit() and mark.encode() in _command(p)]


def _command(p):
    try:
        return (p / "cmdline").read_bytes()
    except OSError:
        return b""


@pytest.fixture
def own_temp(tmp_path, monkeypatch):
    """Firefox keeps its profile in the temp folder, which tells our Firefox from anybody else's."""
    folder = tmp_path / "tmp-of-this-test"
    folder.mkdir()
    for name in ("TEMP", "TMP", "TMPDIR"):
        monkeypatch.setenv(name, str(folder))
    return folder


def problem(url=TEE, steps=None, **kw):
    with pytest.raises(Problem) as caught:
        browser.read(url, steps, **kw)
    return caught.value


def test_reads_what_only_a_browser_can_draw(shop, own_temp, log):
    shop.pages["/tee"] = (200, {}, SHELL.format(DRAW))
    [page] = browser.read(TEE)
    assert "Drawn tee" in page["text"] and page["kind"] == "page" and page["url"] == TEE
    assert shop.hits[0] == "/robots.txt"
    assert [(line["method"], line["ok"], line["status"], line["code"]) for line in log()] == [("get", True, 200, "ok"), ("browser", True, 200, "ok")]
    assert firefoxes(own_temp.name) == []


def test_opens_the_size_guide_and_each_size(shop):
    shop.pages["/tee"] = (200, {}, """<html><body><h1>Tee</h1><button id=open onclick="document.getElementById('p').hidden=false">Size guide</button>
      <div id=p class=panel hidden><button class=s onclick="show('S 50')">S</button><button class=s onclick="show('M 52')">M</button><p id=v></p></div>
      <script>function show(t){document.getElementById('v').textContent=t}</script></body></html>""")
    page, small, medium = browser.read(TEE, {"ready": "h1", "openPanel": "#open", "panel": ".panel:visible", "sizeButtons": ".s"})
    assert (page["kind"], small["kind"]) == ("page", "panel")
    assert "S 50" in small["text"] and "M 52" in medium["text"]


@pytest.mark.parametrize("status,code", [(403, "blocked"), (429, "rate_limited"), (404, "not_found"), (500, "bad_status")])
def test_a_refusal_is_final(shop, own_temp, status, code):
    shop.pages["/tee"] = (status, {"Retry-After": "120"}, "<p>no</p>")
    p = problem()
    assert (p.code, p.held, shop.hits.count("/tee")) == (code, False, 1)
    if code == "rate_limited":
        assert p.retry_after == 120
    if code in ("blocked", "rate_limited"):
        assert problem().held
        assert shop.hits.count("/tee") == 1
    assert firefoxes(own_temp.name) == []


def test_a_security_check_with_status_200(shop):
    shop.pages["/tee"] = (200, {}, "<title>Just a moment...</title>")
    assert problem().code == "blocked"


def test_unknown_hosts_and_forbidden_pages_never_start_firefox(shop, internet, monkeypatch, log):
    monkeypatch.setattr(browser, "_open", lambda *_a, **_k: pytest.fail("Firefox was started"))
    assert problem("https://www.shop-com.com/").code == "not_allowed"
    assert internet.lookups == []
    assert problem("https://www.shop.com/private/x").code == "robots"
    assert [line["method"] for line in log()] == ["browser", "get", "browser"]


@pytest.fixture
def inside():
    """A server on this computer that no page may reach."""
    s = Shop()
    s.pages["/secret"] = (200, {"Access-Control-Allow-Origin": "*"}, "inside")
    yield s
    s.close()


@pytest.mark.parametrize("to,code", [("http://127.0.0.1:{port}/secret", "bad_redirect"), ("https://www.evil.com/", "not_allowed"), ("http://www.shop.com/plain", "bad_redirect"), ("https://169.254.169.254/latest", "unsafe_url")])
def test_a_redirect_cannot_leave_the_shop(shop, inside, internet, to, code):
    shop.pages["/tee"] = (302, {"Location": to.format(port=inside.port)}, "")
    assert problem().code == code
    assert inside.hits == []
    assert "www.evil.com" not in internet.lookups


def test_a_page_cannot_reach_this_computer(shop, inside, internet):
    """Through a script, a frame, a WebSocket, or a redirect of something the page was allowed to load."""
    here = f"127.0.0.1:{inside.port}"
    shop.pages["/away"] = (302, {"Location": f"http://{here}/secret", "Access-Control-Allow-Origin": "*"}, "")
    shop.pages["/tee"] = (200, {}, SHELL.format(f"""
      for (const u of ['http://{here}/secret', 'http://localhost:{inside.port}/secret', '/away']) fetch(u).then(r => r.text()).then(t => document.title = 'REACHED ' + t).catch(() => 0);
      try {{ new WebSocket('ws://{here}/secret') }} catch (e) {{}}
      const f = document.createElement('iframe'); f.src = 'http://{here}/secret'; document.body.append(f); {DRAW}"""))
    [page] = browser.read(TEE)
    assert "Drawn tee" in page["text"] and "<title>REACHED" not in page["text"]
    assert inside.hits == []
    assert {a for a, _ in internet.dialled} == {SHOP}


def test_firefox_goes_to_the_address_that_was_checked(shop, internet):
    """The second lookup would give a private address. It never happens."""
    shop.pages["/tee"] = (200, {}, SHELL.format(DRAW))
    internet.names["www.shop.com"] = [[SHOP], [SHOP], ["10.0.0.1"]]
    browser.read(TEE)
    assert internet.lookups == ["www.shop.com"] * 2


def test_a_shop_that_never_answers(shop, own_temp):
    shop.pages["/tee"] = lambda _h: time.sleep(20)
    started = time.time()
    assert problem(seconds=9).code == "timeout"
    assert time.time() - started < 15
    assert firefoxes(own_temp.name) == []


def test_a_page_that_hangs_firefox_is_ended(own_queue, own_temp, tmp_path):
    """In a process of its own, because that process has to end too. It leaves no Firefox and no lock behind."""
    script = tmp_path / "hang.py"
    script.write_text(f"""
import sys; sys.path[:0] = [{str(Path(__file__).resolve().parents[1])!r}, {str(Path(__file__).resolve().parent)!r}]
from forma_worker import browser
browser.HARD_SECONDS = 6
from forma_worker.dial import Route
def stuck(page, *_a):
    page.evaluate("() => {{ while (true) {{}} }}")
browser._visit = stuck
browser.allowed = lambda *_a: True
browser.stores.require_known = lambda _h: None
browser.read("https://www.shop.com/tee", on_hang=lambda p: print("ENDED", p.code, flush=True))
""", "utf8")
    started = time.time()
    r = subprocess.run([sys.executable, str(script)], capture_output=True, text=True, timeout=60, env={**os.environ, "FORMA_QUEUE_DIR": str(own_queue)})
    assert "ENDED timeout" in r.stdout, r.stderr
    assert r.returncode == 3 and time.time() - started < 40
    assert firefoxes(own_temp.name) == []
    assert list(own_queue.glob("*.lock")) == []
    assert json.loads((own_queue / "requests.jsonl").read_text("utf8").splitlines()[-1])["code"] == "timeout"


# The whole way --------------------------------------------------------------------------------------------------------
PRODUCT = '<script type="application/ld+json">{"@type":"Product","name":"Tee"}</script><h1>Tee</h1>'


def test_a_page_that_ordinary_requests_can_read_starts_no_browser(shop, monkeypatch):
    monkeypatch.setattr(browser, "read", lambda *_a, **_k: pytest.fail("Firefox was started"))
    shop.pages["/tee"] = (200, {}, PRODUCT)
    [page] = pipeline.read(TEE)
    assert "Product" in page["text"]


def test_an_empty_page_then_firefox_then_a_public_file(shop):
    data = '<link rel="alternate" type="application/json" href="/tee.json">'
    shop.pages |= {"/tee": (200, {}, SHELL.format(f"document.head.insertAdjacentHTML('beforeend', '{data}');{DRAW}")), "/tee.json": (200, {"Content-Type": "application/json"}, '{"chest":52}')}
    page, extra = pipeline.read(TEE)
    assert "Drawn tee" in page["text"] and page["kind"] == "page"
    assert extra == {"url": "https://www.shop.com/tee.json", "text": '{"chest":52}', "kind": "data"}
    assert shop.hits.count("/tee") == 2 and "Firefox" not in shop.headers[-1]["User-Agent"]
    assert limits.ROOT.joinpath("requests.jsonl").read_text("utf8").count("\n") == 4


@pytest.mark.parametrize("answer", [(403, {}, "no"), (200, {}, "<title>Just a moment</title>")])
def test_a_refusal_of_an_ordinary_request_is_not_tried_in_firefox(shop, monkeypatch, answer):
    monkeypatch.setattr(browser, "read", lambda *_a, **_k: pytest.fail("Firefox was started"))
    shop.pages["/tee"] = answer
    with pytest.raises(Problem) as p:
        pipeline.read(TEE)
    assert p.value.code == "blocked" and shop.hits.count("/tee") == 1


@pytest.mark.parametrize("how,expected", [(["page"], "needs_page"), (["http"], "needs_page"), (["http", "page"], "needs_page")])
def test_the_store_record_decides_what_may_be_tried(shop, stores, monkeypatch, how, expected):
    (stores / "shop" / "manifest.json").write_text(json.dumps({"hosts": ["shop.com"], "retrieval": how}))
    monkeypatch.setattr(browser, "read", lambda *_a, **_k: pytest.fail("Firefox was started"))
    shop.pages["/tee"] = (200, {}, SHELL.format(DRAW))
    with pytest.raises(Problem) as p:
        pipeline.read(TEE)
    assert p.value.code == expected
    assert shop.hits.count("/tee") == (1 if "http" in how else 0)


def test_public_files_named_in_a_page():
    html = """<link rel=alternate type="application/json" href="/a.json"><link rel="alternate" type="application/json" href="https://www.evil.com/b.json">
      <link type='application/json' rel='alternate' href='https://data.example-cdn.com/c.json?x=1&amp;y=2'><link rel="alternate" hreflang="de" href="/de"><link rel="alternate" type="application/json" href="/d.json"><link rel="alternate" type="application/rss+xml" href="/feed">"""
    assert pipeline.public_files(html, TEE, lambda h: h != "www.evil.com") == ["https://www.shop.com/a.json", "https://data.example-cdn.com/c.json?x=1&y=2"]

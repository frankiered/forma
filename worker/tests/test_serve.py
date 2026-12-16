"""The queue link, against a pretend database on this computer and with real child processes."""
import json
import os
import sys
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from forma_worker import __main__ as cli
from forma_worker import serve
from forma_worker.jobs import Jobs, KeyRefused, QueueDown, from_environment

KEY = "invented-worker-key"
TEE = "https://www.shop.com/tee"

READER = """
import json, os, subprocess, sys, time
from pathlib import Path
url, home = sys.argv[-1], Path(os.environ["FORMA_CACHE_DIR"])
assert "--once" in sys.argv and json.loads(Path(sys.argv[sys.argv.index("--steps") + 1]).read_text()) == {"ready": "h1"}
seen = Path(os.environ["SEEN"])
seen.write_text(json.dumps({"key": os.environ.get("FORMA_WORKER_KEY"), "pid": os.getpid()}))
what = url.rsplit("/", 1)[1]
if what == "slow":
    child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
    queue = Path(os.environ["FORMA_QUEUE_DIR"]); queue.mkdir(exist_ok=True)
    (queue / "www.shop.com.0.lock").write_text(f"{os.getpid()}-token"); (queue / "other.com.0.lock").write_text("1-token")
    seen.write_text(json.dumps({"pid": os.getpid(), "child": child.pid}))
    time.sleep(60)
elif what == "broken":
    print("Traceback"); sys.exit(1)
elif what == "tee":
    (home / "page.json").write_text(json.dumps({"sources": [{"url": url, "text": "<h1>T\\u00e9e</h1>" + "x" * 3_000_000, "kind": "page"}]}))
    print(json.dumps({"url": url, "ok": True, "characters": 1, "saved": str(home / "page.json")}))
else:
    print(json.dumps({"url": url, "ok": False, "code": what, "message": f"Reason {what}.", "retryAfter": 1200, "held": False})); sys.exit(1)
"""
PARSER = """
import json, sys
r = json.loads(sys.stdin.buffer.read().decode())
if r["op"] == "plan":
    print(json.dumps({"ok": True, "url": r["url"], "steps": {"ready": "h1"}}))
else:
    print(json.dumps({"ok": True, "result": {"product": {"title": r["sources"][0]["text"][4:7]}, "chosen": r["sharedUrl"]}}))
"""


class PretendQueue:
    """Keeps the same promises as the SQL: a lease for each claim, and false or null once it is lost."""

    def __init__(self):
        self.waiting, self.job, self.calls, self.down, self.beats = [], None, [], 0, True
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                args = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                name = self.path.rsplit("/", 1)[1]
                if self.headers["apikey"] != KEY:
                    return self.reply(401, {})
                outer.calls.append((name, args))
                if outer.down:
                    outer.down -= 1
                    return self.reply(503, {})
                return self.reply(200, getattr(outer, name)(args))

            def reply(self, status, body):
                data = json.dumps(body).encode()
                self.send_response(status)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def log_message(self, *args):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.base = f"http://127.0.0.1:{self.server.server_port}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def add(self, url, **payload):
        self.waiting.append({"id": str(uuid.uuid4()), "kind": "import", "url": url, "store": "shop", "payload": payload, "attempt": 2})

    def claim_browser_job(self, args):
        if not self.waiting:
            return None
        self.job = {**self.waiting.pop(0), "lease": str(uuid.uuid4())}
        return self.job

    def _ours(self, args):
        return self.job and args["p_lease"] == self.job["lease"] and args["p_job"] == self.job["id"]

    def heartbeat_job(self, args):
        return bool(self._ours(args) and self.beats)

    def complete_job(self, args):
        ours, self.job = self._ours(args), None
        return bool(ours)

    def fail_job(self, args):
        ours, self.job = self._ours(args), None
        return "failed" if ours else None

    def named(self, name):
        return [args for n, args in self.calls if n == name]


@pytest.fixture
def queue():
    q = PretendQueue()
    yield q
    q.server.shutdown()
    q.server.server_close()


@pytest.fixture
def helpers(tmp_path, monkeypatch):
    """Stand-ins for the page reader and the parser, as real processes."""
    (tmp_path / "reader.py").write_text(READER)
    (tmp_path / "parser.py").write_text(PARSER)
    monkeypatch.setattr(serve, "READ", [sys.executable, str(tmp_path / "reader.py")])
    monkeypatch.setattr(serve, "parser", lambda: [sys.executable, str(tmp_path / "parser.py")])
    monkeypatch.setattr(serve, "IDLE_SECONDS", (0.05, 0.1))
    monkeypatch.setattr(serve, "DOWN_SECONDS", (0.05, 0.1))
    monkeypatch.setenv("SEEN", str(tmp_path / "seen.json"))
    return lambda: json.loads((tmp_path / "seen.json").read_text())


def go(queue, until, key=KEY, seconds=25):
    """Runs the loop until something is true, then stops it. Returns the lines it printed."""
    said, stop = [], threading.Event()
    loop = threading.Thread(target=lambda: serve.serve(Jobs(queue.base, key), stop, lambda line, flush: said.append(json.loads(line))))
    loop.start()
    end = time.time() + seconds
    while not until(said) and time.time() < end:
        time.sleep(0.02)
    stop.set()
    loop.join(20)
    assert not loop.is_alive()
    return said


def gone(pid):
    """Whether a process has ended."""
    if sys.platform == "win32":
        import subprocess
        return str(pid) not in subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/NH"], capture_output=True, text=True, check=False).stdout
    try:
        os.kill(pid, 0)
        return False
    except OSError:
        return True


def test_a_page_goes_from_the_queue_to_the_parser_and_back(queue, helpers):
    queue.add(TEE, sharedUrl=f"{TEE}?size=M")
    said = go(queue, lambda said: said)
    [done] = queue.named("complete_job")
    assert done["p_result"] == {"product": {"title": "T\u00e9e"}, "chosen": f"{TEE}?size=M"}
    assert said == [{"job": said[0]["job"], "end": "done"}] and len(said[0]["job"]) == 8
    assert serve.healthy()


@pytest.mark.parametrize("code,sent", [
    ("needs_page", "needs_page"), ("blocked", "blocked"), ("robots", "robots"), ("not_found", "not_found"), ("rate_limited", "rate_limited"), ("network", "network"), ("timeout", "network"), ("bad_status", "network"), ("proxy", "network"),
    ("busy", "network"), ("not_allowed", "failed"), ("unsafe_url", "failed"), ("too_large", "failed"), ("certificate", "failed"), ("broken", "failed"),
])
def test_every_failure_has_a_code_that_the_queue_knows(queue, helpers, code, sent):
    queue.add(f"https://www.shop.com/{code}")
    go(queue, lambda said: said)
    [args] = queue.named("fail_job")
    assert args["p_code"] == sent
    assert args["p_message"] == (f"Reason {code}." if code != "broken" else "Something went wrong while reading the page. You can open the page yourself and share it.")
    assert args["p_retry_after_seconds"] == (1200 if code == "rate_limited" else None)


def test_a_cancelled_job_ends_its_processes_and_frees_its_places(queue, helpers, monkeypatch, own_queue):
    monkeypatch.setattr(serve, "BEAT_SECONDS", 1.5)
    queue.beats = False
    queue.add("https://www.shop.com/slow")
    said = go(queue, lambda said: said)
    assert said[0]["end"] == "stopped"
    assert queue.named("heartbeat_job") and not queue.named("fail_job") and not queue.named("complete_job")
    assert gone(helpers()["pid"]) and gone(helpers()["child"])
    assert [p.name for p in own_queue.glob("*.lock")] == ["other.com.0.lock"]


def test_stopping_the_worker_opens_the_job_for_the_next_one(queue, helpers, tmp_path):
    queue.add("https://www.shop.com/slow")
    go(queue, lambda said: (tmp_path / "seen.json").exists() and "child" in (tmp_path / "seen.json").read_text())
    [args] = queue.named("fail_job")
    assert args["p_code"] == "needs_page"
    assert gone(helpers()["pid"])


def test_a_page_that_takes_too_long(queue, helpers, monkeypatch):
    monkeypatch.setattr(serve, "LONGEST_SECONDS", 2)
    queue.add("https://www.shop.com/slow")
    go(queue, lambda said: said)
    assert queue.named("fail_job")[0]["p_code"] == "network"


def test_a_heartbeat_that_cannot_be_sent_does_not_end_the_work(queue, helpers, monkeypatch):
    monkeypatch.setattr(serve, "BEAT_SECONDS", 0.0)
    queue.add(TEE)
    beat = queue.heartbeat_job
    queue.heartbeat_job = lambda args: setattr(queue, "down", 1) or beat(args)
    assert go(queue, lambda said: said)[0]["end"] == "done"


def test_a_finished_page_survives_a_short_break(queue, helpers):
    queue.add(TEE)
    complete = queue.complete_job
    queue.complete_job = lambda args: complete(args)
    claim = queue.claim_browser_job

    def claimed(args):
        job = claim(args)
        if job:
            queue.down = 2
        return job
    queue.claim_browser_job = claimed
    said = go(queue, lambda said: said)
    assert said[-1]["end"] == "done" and len(queue.named("complete_job")) == 3


def test_a_queue_that_is_down_is_asked_again_and_the_worker_goes_on(queue, helpers):
    queue.down = 3
    queue.add(TEE)
    said = go(queue, lambda said: said and "end" in said[-1])
    assert said[:3] == [{"queue": "The job queue answered with 503."}] * 3 and said[-1]["end"] == "done"


def test_pauses_grow_and_stay_within_bounds(monkeypatch):
    waits = []
    for tries in (0, 1, 2, 9, 5000):
        serve.pause(type("Stop", (), {"wait": lambda self, s: waits.append(s)})(), tries, (5, 300))
    assert 3.5 <= waits[0] <= 5 and 7 <= waits[1] <= 10 and 14 <= waits[2] <= 20 and all(210 <= w <= 300 for w in waits[3:])
    assert serve.HEALTHY_SECONDS > serve.DOWN_SECONDS[1]


def test_a_refused_key_ends_the_worker(queue):
    with pytest.raises(KeyRefused, match="did not accept"):
        serve.serve(Jobs(queue.base, "wrong"), threading.Event())


def test_errors_never_show_the_address_or_the_key():
    with pytest.raises(QueueDown) as e:
        Jobs("http://127.0.0.1:9/hidden-place", KEY).claim()
    assert str(e.value) == "The job queue could not be reached." and e.value.__cause__ is None


@pytest.mark.parametrize("base,ok", [("https://p.supabase.example", True), ("http://127.0.0.1:1", True), ("http://localhost:1", True), ("http://p.supabase.example", False), ("https://me:word@p.supabase.example", False), ("ftp://x", False), ("", False)])
def test_where_the_key_may_go(monkeypatch, base, ok):
    monkeypatch.setenv("FORMA_WORKER_KEY", KEY)
    monkeypatch.setenv("FORMA_SUPABASE_URL", base)
    if ok:
        from_environment()
    else:
        with pytest.raises(KeyRefused) as e:
            from_environment()
        assert "word" not in str(e.value).replace("password", "")
    assert "FORMA_WORKER_KEY" not in os.environ


def test_health(own_queue, capsys):
    assert cli.main(["healthy"]) == 1
    serve.alive()
    assert cli.main(["healthy"]) == 0
    os.utime(own_queue / "alive", (time.time() - 500,) * 2)
    assert cli.main(["healthy"]) == 1


@pytest.mark.skipif(not (serve.FORMA / "node_modules/tsx").exists(), reason="needs npm ci")
def test_with_the_real_reader_and_the_real_parser(queue, monkeypatch):
    """The whole way with nothing replaced. The reader refuses an unknown shop before anything is sent."""
    monkeypatch.setattr(serve, "IDLE_SECONDS", (0.05, 0.1))
    queue.add("https://tees.example.com/tee")
    queue.add("http://localhost/tee")
    go(queue, lambda said: len(said) == 2, seconds=60)
    first, second = queue.named("fail_job")
    assert (first["p_code"], first["p_message"]) == ("failed", "Not sent. tees.example.com does not belong to a store Forma knows.")
    assert second["p_code"] == "not_a_product"


@pytest.mark.skipif(not (serve.FORMA / "node_modules/tsx").exists(), reason="needs npm ci")
def test_the_real_parser_reads_what_the_worker_hands_it(queue, tmp_path):
    work = serve.Work(Jobs(queue.base, KEY), {"id": "x", "lease": "y"}, threading.Event())
    html = '<script type="application/ld+json">' + json.dumps({"@type": "Product", "name": "H\u00e9llo Tee", "offers": {"price": "20", "priceCurrency": "USD"}}) + "</script><h1>T</h1>"
    r = work.parse(tmp_path, op="parse", url="https://tees.example.com/tee", sharedUrl=None, sources=[{"url": "https://tees.example.com/tee", "text": html, "kind": "page"}])
    assert r["ok"] and r["result"]["product"]["title"] == "H\u00e9llo Tee"

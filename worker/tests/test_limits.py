"""The queue that every process on this computer shares, checked with real second processes."""
import json
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

import pytest

from forma_worker import limits
from forma_worker.safety import Problem

WORKER = Path(__file__).resolve().parents[1]


def run(root, code, *args):
    """Starts a real Python process on the same queue folder."""
    return subprocess.Popen([sys.executable, "-c", f"import sys, time, os, json\nfrom forma_worker import limits\nlimits.GAP_SECONDS = 0\n{code}", *map(str, args)], cwd=WORKER,
                            env={**os.environ, "FORMA_QUEUE_DIR": str(root)}, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)


def finish(processes):
    out = []
    for p in processes:
        stdout, stderr = p.communicate(timeout=60)
        assert p.returncode == 0, stderr
        out.append(stdout.split())
    return out


HOLD = """
with limits.turn(sys.argv[1], browser=sys.argv[2] == "browser"):
    start = time.time()
    time.sleep(0.5)
    print(start, time.time())
"""


def most_at_once(spans):
    edges = sorted([(float(a), 1) for a, _ in spans] + [(float(b), -1) for _, b in spans], key=lambda e: (e[0], e[1]))
    now = most = 0
    for _, change in edges:
        now += change
        most = max(most, now)
    return most


def test_one_per_host_across_processes(own_queue):
    assert most_at_once(finish([run(own_queue, HOLD, "shop.com", "http") for _ in range(3)])) == 1


def test_four_in_all_across_processes(own_queue):
    spans = finish([run(own_queue, HOLD, f"shop{i}.com", "http") for i in range(7)])
    assert 2 <= most_at_once(spans) <= 4


def test_two_browsers_across_processes(own_queue):
    spans = finish([run(own_queue, HOLD, f"shop{i}.com", "browser") for i in range(4)])
    assert most_at_once(spans) <= 2


def test_waiting_for_a_browser_does_not_hold_back_ordinary_requests(own_queue):
    with limits.turn("a.com", browser=True), limits.turn("b.com", browser=True):
        waiting = [run(own_queue, HOLD, f"c{i}.com", "browser") for i in range(2)]
        time.sleep(1.5)
        started = time.time()
        with limits.turn("d.com", wait=5), limits.turn("e.com", wait=5):
            assert time.time() - started < 2
    finish(waiting)


def test_a_lock_from_a_crashed_process_is_taken_over(own_queue):
    p = run(own_queue, "c = limits.turn('shop.com'); c.__enter__(); print('held', flush=True); os._exit(9)")
    p.communicate(timeout=30)
    lock = own_queue / "host-shop.com.0.lock"
    assert lock.exists()
    with pytest.raises(Problem) as busy, limits.turn("shop.com", wait=0.5):
        pass
    assert busy.value.code == "busy"
    for left in own_queue.glob("*.lock"):
        os.utime(left, (time.time() - 1000,) * 2)
    with limits.turn("shop.com", wait=5):
        assert lock.exists()
    assert not list(own_queue.glob("*.lock"))


def test_a_long_job_keeps_its_lock(own_queue, monkeypatch):
    monkeypatch.setattr(limits, "STALE_SECONDS", 1.0)
    monkeypatch.setattr(limits, "BEAT_SECONDS", 0.2)
    with limits.turn("shop.com"):
        time.sleep(1.6)
        with pytest.raises(Problem), limits.turn("shop.com", wait=0.6):
            pass


def test_an_owner_that_lost_its_lock_does_not_remove_the_next_one(own_queue):
    lock = own_queue / "host-shop.com.0.lock"
    with limits.turn("shop.com"):
        lock.write_text("someone else")
    assert lock.read_text() == "someone else"


def test_many_waiters_never_take_over_the_same_stale_lock(own_queue, monkeypatch):
    own_queue.mkdir()
    inside, most, errors = [0], [0], []

    def work():
        try:
            with limits.turn("shop.com", wait=20):
                inside[0] += 1
                most[0] = max(most[0], inside[0])
                time.sleep(0.02)
                inside[0] -= 1
        except Exception as error:  # noqa: BLE001 - reported by the assertion below
            errors.append(error)
    for _ in range(4):
        old = own_queue / "host-shop.com.0.lock"
        old.write_text("crashed")
        os.utime(old, (time.time() - 1000,) * 2)
        threads = [threading.Thread(target=work) for _ in range(4)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
    assert (most[0], errors) == (1, [])


def test_the_pause_between_visits(own_queue, monkeypatch):
    monkeypatch.setattr(limits, "GAP_SECONDS", 0.6)
    with limits.turn("shop.com"):
        pass
    started = time.time()
    with limits.turn("shop.com"):
        assert time.time() - started >= 0.5
    with limits.turn("other.com"):
        assert time.time() - started < 1.1


def test_a_held_request_says_that_nothing_was_sent():
    limits.pause("shop.com", 3600, "blocked", "The shop refuses automated reading.")
    with pytest.raises(Problem) as held, limits.turn("shop.com"):
        pass
    p = held.value
    assert (p.code, p.held) == ("blocked", True)
    assert 3500 < p.retry_after <= 3600
    assert p.message == f"Not sent. This shop refused an earlier request at {time.strftime('%Y-%m-%d %H:%M', time.gmtime())} UTC."


def test_a_held_request_after_a_rate_limit():
    limits.pause("shop.com", 60, "rate_limited", "This shop asked for fewer requests.")
    with pytest.raises(Problem) as held:
        limits.refuse_if_paused("shop.com")
    assert held.value.code == "rate_limited"
    assert held.value.message.startswith("Not sent. This shop asked for fewer requests at ")


def test_a_pause_written_by_the_earlier_version_still_holds(own_queue):
    own_queue.mkdir()
    (own_queue / "host-shop.com.json").write_text(json.dumps({"last": 1, "paused_until": time.time() + 6 * 3600 - 600, "code": "blocked", "why": "The shop refuses automated reading."}))
    with pytest.raises(Problem) as held:
        limits.refuse_if_paused("shop.com")
    assert held.value.held
    assert time.strftime("%H:%M", time.gmtime(time.time() - 600)) in held.value.message


def test_a_pause_is_never_lost_when_others_write_at_the_same_time(own_queue):
    writers = [run(own_queue, "for i in range(60): limits.note('shop.com', last=time.time())") for _ in range(3)]
    time.sleep(0.4)
    limits.pause("shop.com", 3600, "blocked", "no")
    finish(writers)
    with pytest.raises(Problem):
        limits.refuse_if_paused("shop.com")


def test_a_pause_that_cannot_be_read_holds_the_request(own_queue, monkeypatch):
    limits.pause("shop.com", 3600, "blocked", "no")

    def denied(*_a, **_k):
        raise PermissionError("in use")
    monkeypatch.setattr(Path, "read_text", denied)
    with pytest.raises(Problem) as held:
        limits.refuse_if_paused("shop.com")
    assert (held.value.code, held.value.held) == ("busy", True)


def test_the_log_keeps_one_whole_line_per_answer_from_every_process(own_queue):
    finish([run(own_queue, "for i in range(40): limits.record(f'https://shop{sys.argv[1]}.com/{i}?q=' + 'x' * 300, 'get', True, 200, 'ok', 'Read.')", n) for n in range(4)])
    lines = [json.loads(line) for line in (own_queue / "requests.jsonl").read_text("utf8").splitlines()]
    assert len(lines) == 160
    assert len({line["url"] for line in lines}) == 160


def test_a_log_line(own_queue):
    limits.record("https://u:p@shop.com/tee?variant=2&token=abc&q=a%20b#top", "browser", False, 403, "blocked", "No.", held=False)
    line = json.loads((own_queue / "requests.jsonl").read_text("utf8"))
    assert line.pop("at").endswith("Z")
    assert line == {"url": "https://shop.com/tee?variant=2&token=[hidden]&q=a+b", "method": "browser", "ok": False, "status": 403, "code": "blocked", "message": "No.", "held": False}

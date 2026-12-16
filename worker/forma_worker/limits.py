"""One queue for every process on this computer: one job per host, four in all, two browsers, with a pause between visits."""
import contextlib
import json
import os
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

from .safety import Problem, loggable, redact

ROOT = Path(os.environ.get("FORMA_QUEUE_DIR") or Path(__file__).resolve().parents[1] / ".queue")
GAP_SECONDS = 3.0
STALE_SECONDS = 180
BEAT_SECONDS = 30
LONGEST_SECONDS = 2700  # A process that hangs gives its place up after this.

_held = {}  # path: (token, since)
_wake = threading.Event()
_heart = threading.Thread(target=lambda: _beat(), daemon=True)


def _patiently(action, seconds=2.0):
    """Windows refuses to replace or remove a file while another process has it open, so try again for a moment."""
    until = time.time() + seconds
    while True:
        try:
            return action()
        except PermissionError:
            if time.time() > until:
                raise
            time.sleep(0.02)


def _beat():
    """Shows that the owner is alive, so a long job is not mistaken for a crashed one."""
    while True:
        _wake.wait(BEAT_SECONDS)
        _wake.clear()
        for path, (_token, since) in list(_held.items()):
            if time.time() - since < LONGEST_SECONDS:
                with contextlib.suppress(OSError):
                    os.utime(path)


def _take(path):
    token = f"{os.getpid()}-{uuid.uuid4().hex}"
    try:
        fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    except (FileExistsError, PermissionError):
        return False
    os.write(fd, token.encode())
    os.close(fd)
    _held[path] = (token, time.time())
    with contextlib.suppress(RuntimeError):  # already started
        _heart.start()
    _wake.set()
    return True


def _give_back(path):
    token, _since = _held.pop(path, (None, 0))
    with contextlib.suppress(OSError):
        if path.read_text() == token:
            _patiently(path.unlink)


def give_back_all():
    """For a process that is about to stop the hard way."""
    for path in list(_held):
        _give_back(path)


def _age(path):
    return time.time() - path.stat().st_mtime


def _clear_if_stale(path):
    """Removes the lock of a crashed process. Only one waiter at a time may judge it, so a new lock is never removed."""
    with contextlib.suppress(OSError):
        if _age(path) <= STALE_SECONDS:
            return
        judge = path.with_suffix(".judge")
        try:
            os.close(os.open(judge, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
        except (FileExistsError, PermissionError):
            if _age(judge) > STALE_SECONDS:
                judge.unlink()
            return
        try:
            if _age(path) > STALE_SECONDS:
                path.unlink()
        finally:
            _patiently(judge.unlink)


@contextlib.contextmanager
def _slot(name, count, wait):
    """Holds one of `count` numbered lock files."""
    ROOT.mkdir(parents=True, exist_ok=True)
    until = time.time() + wait
    while True:
        for i in range(count):
            path = ROOT / f"{name}.{i}.lock"
            if _take(path):
                try:
                    yield
                finally:
                    _give_back(path)
                return
            _clear_if_stale(path)
        if time.time() > until:
            raise Problem("busy", "The queue is full. Try again in a few minutes.", held=True)
        time.sleep(min(0.25, wait / 20 + 0.01))


def _safe(host):
    return "".join(c if c.isalnum() or c in ".-" else "_" for c in host)


def _state(host):
    return ROOT / f"host-{_safe(host)}.json"


def _read(host):
    try:
        return json.loads(_patiently(lambda: _state(host).read_text("utf8")))
    except (FileNotFoundError, ValueError):
        return {}
    except OSError:
        # It may hold a pause, so it is not safe to go on without it.
        raise Problem("busy", "Not sent. The queue could not be read. Try again in a few minutes.", held=True)


def note(host, **changes):
    with _slot(f"state-{_safe(host)}", 1, 20):
        temp = ROOT / f"host-{_safe(host)}.{os.getpid()}-{threading.get_ident()}.tmp"
        temp.write_text(json.dumps({**_read(host), **changes}), "utf8")
        _patiently(lambda: os.replace(temp, _state(host)))


def refuse_if_paused(host):
    """Holds the request back after a refusal. The words say that nothing was sent, so nobody takes it for a new answer."""
    state = _read(host)
    until = state.get("paused_until", 0)
    if until <= time.time():
        return
    code = state.get("code", "rate_limited")
    at = state.get("paused_at") or (until - 6 * 3600 if code == "blocked" else None)
    when = f" at {datetime.fromtimestamp(at, timezone.utc):%Y-%m-%d %H:%M} UTC" if at else ""
    what = "This shop refused an earlier request" if code == "blocked" else "This shop asked for fewer requests"
    raise Problem(code, f"Not sent. {what}{when}.", int(until - time.time()) + 1, held=True)


def pause(host, seconds, code, why):
    now = time.time()
    note(host, paused_until=now + seconds, paused_at=now, code=code, why=why)


@contextlib.contextmanager
def turn(host, browser=False, wait=900):
    refuse_if_paused(host)
    # A browser is asked for before a general place, so waiting for one never uses up a place an ordinary request could have.
    with _slot(f"host-{_safe(host)}", 1, wait), (_slot("browser", 2, wait) if browser else contextlib.nullcontext()), _slot("all", 4, wait):
        refuse_if_paused(host)
        gap = _read(host).get("last", 0) + GAP_SECONDS - time.time()
        if gap > 0:
            time.sleep(min(gap, GAP_SECONDS))
        try:
            yield
        finally:
            note(host, last=time.time())


def record(url, method, ok, status, code, message, held=False):
    """Adds one line to requests.jsonl. This is the evidence of what each shop answered, and when."""
    line = json.dumps({"at": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"), "url": loggable(url), "method": method, "ok": ok, "status": status, "code": code, "message": redact(message), "held": held})
    with _slot("log", 1, 20), open(ROOT / "requests.jsonl", "ab") as log:
        log.write(line.encode() + b"\n")

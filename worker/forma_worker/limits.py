"""One queue for every process on this computer: one job per host, four in all, two browsers, with a pause between visits."""
import contextlib
import json
import os
import time
from pathlib import Path

from .safety import Problem

ROOT = Path(os.environ.get("FORMA_QUEUE_DIR") or Path(__file__).resolve().parents[1] / ".queue")
GAP_SECONDS = 3.0
STALE_SECONDS = 180


@contextlib.contextmanager
def _slot(name, count, wait):
    """Holds one of `count` numbered lock files. A lock left by a crashed process is taken over."""
    ROOT.mkdir(parents=True, exist_ok=True)
    until = time.time() + wait
    while True:
        for i in range(count):
            path = ROOT / f"{name}.{i}.lock"
            try:
                fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            except (FileExistsError, PermissionError):
                with contextlib.suppress(OSError):
                    if time.time() - path.stat().st_mtime > STALE_SECONDS:
                        path.unlink()
                continue
            os.write(fd, str(os.getpid()).encode())
            os.close(fd)
            try:
                yield
            finally:
                with contextlib.suppress(OSError):
                    path.unlink()
            return
        if time.time() > until:
            raise Problem("busy", "The queue is full. Try again in a few minutes.")
        time.sleep(0.25)


def _safe(host):
    return "".join(c if c.isalnum() or c in ".-" else "_" for c in host)


def _state(host):
    return ROOT / f"host-{_safe(host)}.json"


def _read(host):
    try:
        return json.loads(_state(host).read_text("utf8"))
    except (OSError, ValueError):
        return {}


def note(host, **changes):
    ROOT.mkdir(parents=True, exist_ok=True)
    state = {**_read(host), **changes}
    temp = _state(host).with_suffix(f".{os.getpid()}.tmp")
    temp.write_text(json.dumps(state), "utf8")
    os.replace(temp, _state(host))


def refuse_if_paused(host):
    state = _read(host)
    left = state.get("paused_until", 0) - time.time()
    if left > 0:
        raise Problem(state.get("code", "rate_limited"), state.get("why") or "This shop asked for fewer requests.", int(left))


def pause(host, seconds, code, why):
    note(host, paused_until=time.time() + seconds, code=code, why=why)


@contextlib.contextmanager
def turn(host, browser=False, wait=900):
    refuse_if_paused(host)
    with _slot(f"host-{_safe(host)}", 1, wait), _slot("all", 4, wait), (_slot("browser", 2, wait) if browser else contextlib.nullcontext()):
        refuse_if_paused(host)
        gap = _read(host).get("last", 0) + GAP_SECONDS - time.time()
        if gap > 0:
            time.sleep(min(gap, GAP_SECONDS))
        try:
            yield
        finally:
            note(host, last=time.time())

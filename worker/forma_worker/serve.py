"""python -m forma_worker serve: takes the pages that need a real browser from the job queue, one at a time, until it is told to stop."""
import contextlib
import json
import os
import random
import shlex
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

from . import limits
from .jobs import KeyRefused, QueueDown, from_environment

WORKER = Path(__file__).resolve().parents[1]
FORMA = WORKER.parent
READ = [sys.executable, "-m", "forma_worker", "read"]
BEAT_SECONDS = 20
LONGEST_SECONDS = 600
IDLE_SECONDS = (5, 30)
DOWN_SECONDS = (5, 300)
HEALTHY_SECONDS = 420  # Longer than the longest pause.
# The codes that the queue knows. Everything else either may pass by itself or will not.
SAME = {"needs_page", "blocked", "robots", "not_a_product", "not_found", "rate_limited", "network"}
PASSING = {"timeout", "bad_status", "proxy", "busy"}


class Stopped(Exception):
    """Nobody waits for this job any more."""


def alive():
    limits.ROOT.mkdir(parents=True, exist_ok=True)
    (limits.ROOT / "alive").touch()


def healthy():
    """For the health check: whether `serve` is still going round."""
    try:
        return time.time() - (limits.ROOT / "alive").stat().st_mtime < HEALTHY_SECONDS
    except OSError:
        return False


def parser():
    """The TypeScript reader, so a page means the same here as everywhere else."""
    if os.environ.get("FORMA_PARSE_COMMAND"):
        return shlex.split(os.environ["FORMA_PARSE_COMMAND"])
    return [shutil.which("npx") or "npx", "--no-install", "tsx", "scripts/edge/parse-cli.ts"]


def end(process):
    """Ends a reader with everything it started, and frees the places it held in the queue on this computer."""
    if sys.platform == "win32":
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(process.pid)], capture_output=True, check=False)
    else:
        for how in (signal.SIGTERM, signal.SIGKILL):
            with contextlib.suppress(OSError):
                os.killpg(process.pid, how)
            with contextlib.suppress(subprocess.TimeoutExpired):
                process.wait(5)
    process.wait(10)
    for lock in limits.ROOT.glob("*.lock"):
        with contextlib.suppress(OSError):
            if lock.read_text().startswith(f"{process.pid}-"):
                limits._patiently(lock.unlink)


class Work:
    """One job from the queue."""

    def __init__(self, jobs, job, stop):
        self.jobs, self.job, self.stop = jobs, job, stop
        self.until = time.monotonic() + LONGEST_SECONDS
        self.next_beat = time.monotonic() + BEAT_SECONDS

    def _still_wanted(self):
        if self.stop.is_set():
            raise Stopped
        if time.monotonic() > self.next_beat:
            self.next_beat = time.monotonic() + BEAT_SECONDS
            # A heartbeat that cannot be sent says nothing. Only a clear no ends the work.
            with contextlib.suppress(QueueDown):
                if self.jobs.beat(self.job) is False:
                    raise Stopped

    def run(self, command, where, folder, given="", **env):
        """Runs a helper and returns what it printed. Files instead of pipes, because pages are large."""
        (folder / "in").write_text(given, "utf8")
        with open(folder / "in", "rb") as put, open(folder / "out", "wb") as out:
            process = subprocess.Popen(command, cwd=where, stdin=put, stdout=out, stderr=subprocess.DEVNULL,
                                       env={**os.environ, **env}, start_new_session=sys.platform != "win32")
            try:
                while True:
                    with contextlib.suppress(subprocess.TimeoutExpired):
                        process.wait(0.5)
                        break
                    alive()
                    self._still_wanted()
                    if time.monotonic() > self.until:
                        raise TimeoutError
            finally:
                if process.poll() is None:
                    end(process)
        return (folder / "out").read_text("utf8")

    def parse(self, folder, **request):
        return json.loads(self.run(parser(), FORMA, folder, json.dumps(request)))

    def outcome(self):
        """{ok, result} or {ok, code, message, retryAfter}."""
        url = self.job["url"]
        with tempfile.TemporaryDirectory(prefix="forma-", ignore_cleanup_errors=True) as name:
            folder = Path(name)
            plan = self.parse(folder, op="plan", url=url)
            if not plan["ok"]:
                return plan
            (folder / "steps.json").write_text(json.dumps(plan["steps"]), "utf8")
            # The queue makes the second try, so the reader makes none.
            printed = self.run([*READ, "--once", "--steps", str(folder / "steps.json"), "--", plan["url"]], WORKER, folder, FORMA_CACHE_DIR=str(folder))
            page = json.loads(printed.splitlines()[-1])
            if not page["ok"]:
                return page
            sources = json.loads(Path(page["saved"]).read_text("utf8"))["sources"]
            return self.parse(folder, op="parse", url=url, sharedUrl=(self.job.get("payload") or {}).get("sharedUrl"), sources=sources)

    def finish(self, send):
        """The lease makes a repeated answer harmless, and a page that was read is worth a few tries."""
        for wait in (1, 4, 15, None):
            try:
                return send()
            except QueueDown:
                if wait is None:
                    raise
                self.stop.wait(wait)

    def do(self):
        try:
            r = self.outcome()
        except Stopped:
            if self.stop.is_set():
                # Open for the next computer at once, instead of after the lease.
                with contextlib.suppress(QueueDown):
                    self.jobs.fail(self.job, "needs_page", "The computer that reads this page was turned off. Open the page yourself and share it.")
            return "stopped"
        except TimeoutError:
            r = {"ok": False, "code": "network", "message": "Reading the page took too long, so it was stopped."}
        except (OSError, ValueError, LookupError, TypeError):
            r = {"ok": False, "code": "failed", "message": "Something went wrong while reading the page. You can open the page yourself and share it."}
        if r["ok"]:
            return "done" if self.finish(lambda: self.jobs.complete(self.job, r["result"])) else "stopped"
        code = r["code"] if r["code"] in SAME else "network" if r["code"] in PASSING else "failed"
        self.finish(lambda: self.jobs.fail(self.job, code, r["message"], r.get("retryAfter") if code == "rate_limited" else None))
        return code


def pause(stop, tries, between):
    """Longer each time, and never the same for two workers."""
    stop.wait(min(between[1], between[0] * 2 ** min(tries, 10)) * random.uniform(0.7, 1.0))


def serve(jobs, stop, say=print):
    idle = down = 0
    while not stop.is_set():
        alive()
        try:
            job = jobs.claim()
            if job:
                say(json.dumps({"job": job["id"][:8], "end": Work(jobs, job, stop).do()}), flush=True)
            down = 0
            idle = 0 if job else idle + 1
        except QueueDown as error:
            say(json.dumps({"queue": str(error)}), flush=True)
            pause(stop, down, DOWN_SECONDS)
            down += 1
            continue
        if not job:
            pause(stop, idle - 1, IDLE_SECONDS)


def main():
    stop = threading.Event()
    for name in (signal.SIGINT, signal.SIGTERM):
        signal.signal(name, lambda *_: stop.set())
    try:
        serve(from_environment(), stop)
    except KeyRefused as error:
        print(json.dumps({"queue": str(error)}), flush=True)
        return 2
    return 0

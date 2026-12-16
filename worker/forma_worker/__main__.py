"""python -m forma_worker get URL... | browser URL [--steps FILE] | read URL [--steps FILE] | doctor | serve | healthy.

`read` tries an ordinary request first and Firefox only when the store's record allows it. Prints where each answer was saved, never its headers."""
import argparse
import hashlib
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

from . import limits, stores
from .safety import Problem, redact

OUT = Path(os.environ.get("FORMA_CACHE_DIR") or Path(__file__).resolve().parents[1] / ".cache")


def place(url, method):
    return OUT / (urlsplit(url).hostname or "unknown") / f"{hashlib.sha256(f'{method} {url}'.encode()).hexdigest()[:16]}.json"


def save(url, method, sources):
    path = place(url, method)
    path.parent.mkdir(parents=True, exist_ok=True)
    # Others may be reading the older copy, so the new one takes its place in one step.
    temp = path.with_suffix(f".{os.getpid()}.tmp")
    temp.write_text(json.dumps({"url": url, "method": method, "fetchedAt": datetime.now(timezone.utc).isoformat(), "sources": sources}, ensure_ascii=False), "utf8")
    limits._patiently(lambda: os.replace(temp, path))
    return path


def cached(url, method, minutes):
    path = place(url, method)
    return path if path.exists() and time.time() - path.stat().st_mtime < minutes * 60 else None


def doctor():
    import requests
    print("requests", requests.__version__)
    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            browser = p.firefox.launch(headless=True)
            print("firefox", browser.version)
            browser.close()
    except Exception as error:  # noqa: BLE001 - the check reports whatever is wrong
        print("firefox is not ready. Run: python -m playwright install firefox.", redact(error)[:200])
        return 1
    return 0


def failure(url, p):
    return json.dumps({"url": url, "ok": False, "code": p.code, "message": redact(p.message), "retryAfter": p.retry_after, "held": p.held})


def fetch(command, url, steps, retry):
    if command == "get":
        from .fetch import get
        r = get(url, retry=retry)
        return [{"url": r["url"], "text": r["text"], "kind": "page"}]
    # Nothing can be caught when Firefox hangs, so the line is printed just before the process ends.
    from . import browser, pipeline
    return (browser if command == "browser" else pipeline).read(url, steps, retry=retry, on_hang=lambda p: print(failure(url, p), flush=True))


def main(argv=None):
    parser = argparse.ArgumentParser(prog="forma_worker")
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("get", "browser", "read"):
        c = sub.add_parser(name)
        c.add_argument("urls", nargs="+")
        c.add_argument("--fresh", action="store_true")
        c.add_argument("--steps", help="JSON file with the adapter's browser steps")
        c.add_argument("--once", action="store_true", help="no second try after a passing failure")
        c.add_argument("--use-proxies", action="store_true", help="leave through a proxy from the file that FORMA_PROXIES_FILE names")
    for name in ("doctor", "serve", "healthy"):
        sub.add_parser(name)
    args = parser.parse_args(argv)
    if args.command == "doctor":
        return doctor()
    if args.command in ("serve", "healthy"):
        from . import serve
        return serve.main() if args.command == "serve" else int(not serve.healthy())
    if args.use_proxies:
        os.environ["FORMA_USE_PROXIES"] = "1"
    steps = json.loads(Path(args.steps).read_text("utf8")) if args.steps else None
    failed = 0
    for url in args.urls:
        try:
            # A copy of a page from a host that is no longer known does not count.
            path = None if args.fresh or not stores.known(urlsplit(url).hostname or "") else cached(url, args.command, 360)
            if path is None:
                path = save(url, args.command, fetch(args.command, url, steps, not args.once))
            size = sum(len(s["text"]) for s in json.loads(path.read_text("utf8"))["sources"])
            print(json.dumps({"url": url, "ok": True, "characters": size, "saved": str(path)}))
        except Problem as p:
            failed += 1
            print(failure(url, p))
        except Exception as error:  # noqa: BLE001 - one broken page must not cost the others their answer
            failed += 1
            print(failure(url, Problem("failed", f"Something went wrong in the worker ({type(error).__name__}).")))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

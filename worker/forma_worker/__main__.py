"""python -m forma_worker get URL... | browser URL [--steps FILE] | doctor. Prints where each answer was saved, never its headers."""
import argparse
import hashlib
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

from .safety import Problem, redact

OUT = Path(__file__).resolve().parents[1] / ".cache"


def save(url, method, sources):
    folder = OUT / (urlsplit(url).hostname or "unknown")
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{hashlib.sha256(f'{method} {url}'.encode()).hexdigest()[:16]}.json"
    path.write_text(json.dumps({"url": url, "method": method, "fetchedAt": datetime.now(timezone.utc).isoformat(), "sources": sources}, ensure_ascii=False), "utf8")
    return path


def cached(url, method, minutes):
    path = OUT / (urlsplit(url).hostname or "unknown") / f"{hashlib.sha256(f'{method} {url}'.encode()).hexdigest()[:16]}.json"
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


def main(argv=None):
    parser = argparse.ArgumentParser(prog="forma_worker")
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("get", "browser"):
        c = sub.add_parser(name)
        c.add_argument("urls", nargs="+")
        c.add_argument("--fresh", action="store_true")
        c.add_argument("--steps", help="JSON file with the adapter's browser steps")
    sub.add_parser("doctor")
    args = parser.parse_args(argv)
    if args.command == "doctor":
        return doctor()
    failed = 0
    for url in args.urls:
        try:
            path = None if args.fresh else cached(url, args.command, 360)
            if path is None:
                if args.command == "get":
                    from .fetch import get
                    r = get(url)
                    path = save(url, "get", [{"url": r["url"], "text": r["text"], "kind": "page"}])
                else:
                    from .browser import read
                    path = save(url, "browser", read(url, json.loads(Path(args.steps).read_text("utf8")) if args.steps else None))
            size = sum(len(s["text"]) for s in json.loads(path.read_text("utf8"))["sources"])
            print(json.dumps({"url": url, "ok": True, "characters": size, "saved": str(path)}))
        except Problem as p:
            failed += 1
            print(json.dumps({"url": url, "ok": False, "code": p.code, "message": redact(p.message), "retryAfter": p.retry_after}))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

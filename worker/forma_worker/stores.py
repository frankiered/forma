"""The hosts that belong to a store Forma knows. Everything else is refused before its name is even looked up."""
import json
import os
from pathlib import Path

from .safety import Problem

FOLDER = Path(__file__).resolve().parents[2] / "src" / "retailers" / "stores"


def _records():
    for file in FOLDER.glob("*/manifest.json"):
        try:
            store = json.loads(file.read_text("utf8"))
            yield [*store["hosts"], *store.get("dataHosts", [])], store.get("retrieval", [])
        except (OSError, ValueError, KeyError, TypeError):
            continue  # Someone is writing it right now. Its hosts are refused until it can be read.
    extra = [h.strip().lower() for h in os.environ.get("FORMA_TEST_HOSTS", "").split(",") if h.strip()]  # For tests only.
    yield extra, ["http", "browser"]


def ways(host):
    """How the store that owns this host may be read, or None when no store does. Subdomains count. Lookalikes do not."""
    return next((how for hosts, how in _records() if any(host == h or host.endswith(f".{h}") for h in hosts)), None)


def known(host):
    return ways(host) is not None


def require_known(host):
    if not known(host):
        raise Problem("not_allowed", f"Not sent. {host} does not belong to a store Forma knows.")

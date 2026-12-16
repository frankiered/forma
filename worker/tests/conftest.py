"""Every test gets its own queue and cache, so nothing here can touch the shared ones or a real shop."""
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from forma_worker import limits, robots, safety  # noqa: E402
from pretend import Authority, Internet, Shop  # noqa: E402

SHOP = "93.184.216.34"
SHOP6 = "2606:2800:220:1::1"


@pytest.fixture
def internet():
    return Internet()


@pytest.fixture(autouse=True)
def own_queue(tmp_path, monkeypatch, internet):
    root = tmp_path / "queue"
    monkeypatch.setattr(limits, "ROOT", root)
    monkeypatch.setattr(limits, "GAP_SECONDS", 0.0)
    monkeypatch.setenv("FORMA_QUEUE_DIR", str(root))
    for name in ("FORMA_USE_PROXIES", "FORMA_PROXIES_FILE", "FORMA_TEST_HOSTS"):
        monkeypatch.delenv(name, raising=False)
    robots._cache.clear()
    monkeypatch.setattr(safety.socket, "getaddrinfo", internet.look_up)
    return root


@pytest.fixture(scope="session")
def authority(tmp_path_factory):
    return Authority(tmp_path_factory.mktemp("authority"))


@pytest.fixture
def stores(tmp_path, monkeypatch):
    """Two invented stores. shop.com is a full one, data.example-cdn.com only holds data for it."""
    from forma_worker import stores as module
    folder = tmp_path / "stores"
    for store in ({"id": "shop", "hosts": ["shop.com"], "dataHosts": ["data.example-cdn.com"], "retrieval": ["http", "browser"]}, {"id": "other", "hosts": ["other.com"], "retrieval": ["page"]}):
        (folder / store["id"]).mkdir(parents=True)
        (folder / store["id"] / "manifest.json").write_text(json.dumps(store))
    monkeypatch.setattr(module, "FOLDER", folder)
    return folder


@pytest.fixture
def online(internet, stores, authority, monkeypatch):
    """Sends what the worker dials to the pretend internet, and trusts only the pretend authority."""
    import requests.adapters

    from forma_worker import dial
    monkeypatch.setattr(dial, "open_socket", internet.dial)
    monkeypatch.setattr(requests.adapters, "DEFAULT_CA_BUNDLE_PATH", str(authority.file))
    return internet


@pytest.fixture
def shop(online, authority):
    """https://www.shop.com on a pretend public address, with an empty robots file."""
    s = Shop(authority.context("www.shop.com", "shop.com"))
    online.names |= {"www.shop.com": [SHOP], "shop.com": [SHOP]}
    online.places[(SHOP, 443)] = s.where
    s.pages["/robots.txt"] = (200, {"Content-Type": "text/plain"}, "User-agent: *\nDisallow: /private/\n")
    yield s
    s.close()


@pytest.fixture
def log(own_queue):
    """The lines of requests.jsonl."""
    def read():
        file = own_queue / "requests.jsonl"
        return [json.loads(line) for line in file.read_text("utf8").splitlines()] if file.exists() else []
    return read

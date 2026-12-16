"""The job queue in the database. Only the functions in supabase/migrations/20261216000300_jobs.sql that a computer with a browser needs."""
import os
from urllib.parse import urlsplit

import requests

LEASE_SECONDS = 120


class QueueDown(Exception):
    """It may work again later."""


class KeyRefused(Exception):
    """It will not work again by itself."""


class Jobs:
    def __init__(self, base, key):
        self._base = base.rstrip("/")
        self._session = requests.Session()
        # Straight to the database: no proxy from the surroundings, and no key from a .netrc file.
        self._session.trust_env = False
        self._session.headers.update({"apikey": key, **({"Authorization": f"Bearer {key}"} if key.startswith("eyJ") else {})})

    def _call(self, name, **args):
        try:
            r = self._session.post(f"{self._base}/rest/v1/rpc/{name}", json=args, timeout=(10, 30), allow_redirects=False)
            if r.status_code in (401, 403):
                raise KeyRefused("The job queue did not accept the key in FORMA_WORKER_KEY.")
            if r.status_code != 200:
                raise QueueDown(f"The job queue answered with {r.status_code}.")
            return r.json()
        except (requests.RequestException, ValueError):
            # The reason can hold the address, so it is not repeated.
            raise QueueDown("The job queue could not be reached.") from None

    def claim(self):
        return self._call("claim_browser_job", p_worker="browser", p_lease_seconds=LEASE_SECONDS)

    def beat(self, job, message=None):
        """False when the work should stop: the person cancelled, or someone else has the job now."""
        return self._call("heartbeat_job", p_job=job["id"], p_lease=job["lease"], p_message=message, p_lease_seconds=LEASE_SECONDS)

    def complete(self, job, result):
        return self._call("complete_job", p_job=job["id"], p_lease=job["lease"], p_result=result)

    def fail(self, job, code, message, retry_after=None):
        return self._call("fail_job", p_job=job["id"], p_lease=job["lease"], p_code=code, p_message=message, p_retry_after_seconds=retry_after)


def from_environment():
    """The key leaves the environment here, so no page reader and no browser that is started later can see it."""
    key = os.environ.pop("FORMA_WORKER_KEY", "").strip()
    base = os.environ.get("FORMA_SUPABASE_URL", "").strip()
    if not key or not base:
        raise KeyRefused("Set FORMA_SUPABASE_URL and FORMA_WORKER_KEY first.")
    parts = urlsplit(base)
    if not (parts.scheme == "https" or (parts.scheme == "http" and parts.hostname in ("127.0.0.1", "localhost"))) or parts.username:
        raise KeyRefused("FORMA_SUPABASE_URL has to be an https address without a name or password in it.")
    return Jobs(base, key)

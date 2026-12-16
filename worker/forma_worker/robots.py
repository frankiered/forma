"""The same robots rules as the website: longest match wins, and Allow wins a tie."""
import time

import requests

from .safety import Problem, check_url

NAME = "personalgarmentfittool"
KEEP_SECONDS = 3600
_cache = {}


def rules_for(text, agent=NAME):
    groups, open_group = [], False
    for raw in text.lstrip("\ufeff").splitlines():
        key, colon, value = (x.strip() for x in raw.split("#")[0].partition(":"))
        if not colon:
            continue
        key = key.lower()
        if key == "user-agent":
            if not open_group:
                groups.append(([], []))
            groups[-1][0].append(value.lower())
            open_group = True
        elif key in ("allow", "disallow"):
            open_group = False
            if value and groups:
                groups[-1][1].append((key == "allow", value))
    named = [g for g in groups if any(a != "*" and a in agent for a in g[0])]
    return [rule for g in (named or [g for g in groups if "*" in g[0]]) for rule in g[1]]


def _covers(pattern, path):
    """`*` is any run of characters and a final `$` is the end. Plain searching, so no pattern can take long."""
    anchored = pattern.endswith("$")
    first, *rest = (pattern[:-1] if anchored else pattern).split("*")
    if not path.startswith(first):
        return False
    at = len(first)
    if not rest:
        return not anchored or at == len(path)
    for part in rest[:-1] if anchored else rest:
        found = path.find(part, at)
        if found < 0:
            return False
        at = found + len(part)
    return not anchored or path.endswith(rest[-1]) and len(path) - len(rest[-1]) >= at


def permits(text, path):
    hits = [(len(pattern), allow) for allow, pattern in rules_for(text) if _covers(pattern, path)]
    return max(hits)[1] if hits else True


def sent_path(url):
    """The path exactly as it will be sent, so `/a/../private` is checked as `/private`."""
    try:
        return requests.Request("GET", url).prepare().path_url
    except requests.RequestException:
        raise Problem("unsafe_url", "That is not a full web address.")


def allowed(url, fetch):
    parts = check_url(url)
    origin = f"{parts.scheme}://{parts.hostname}"
    known = _cache.get(origin)
    if not known or time.time() - known[0] > KEEP_SECONDS:
        try:
            text = fetch(f"{origin}/robots.txt")["text"]
        except Problem as p:
            if p.code != "not_found":
                raise
            text = ""
        known = _cache[origin] = (time.time(), text)
    return permits(known[1], sent_path(parts.geturl()))

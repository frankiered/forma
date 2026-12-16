"""The same robots rules as the website: longest match wins, and Allow wins a tie."""
import re
from urllib.parse import urlsplit

from .safety import Problem

NAME = "personalgarmentfittool"
_cache = {}


def rules_for(text, agent=NAME):
    groups, open_group = [], False
    for raw in text.splitlines():
        m = re.match(r"^\s*([a-z-]+)\s*:\s*(.*?)\s*(?:#.*)?$", raw, re.I)
        if not m:
            continue
        key, value = m[1].lower(), m[2]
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


def permits(text, path):
    best = None
    for allow, pattern in rules_for(text):
        anchored = pattern.endswith("$")
        source = ".*".join(re.escape(p) for p in (pattern[:-1] if anchored else pattern).split("*"))
        if re.match(f"{source}{'$' if anchored else ''}", path) and (best is None or (len(pattern), allow) > best):
            best = (len(pattern), allow)
    return best is None or best[1]


def allowed(url, fetch):
    parts = urlsplit(url)
    origin = f"{parts.scheme}://{parts.netloc}"
    if origin not in _cache:
        try:
            _cache[origin] = fetch(f"{origin}/robots.txt")["text"]
        except Problem as p:
            if p.code not in ("not_found", "bad_type"):
                raise
            _cache[origin] = ""
    return permits(_cache[origin], parts.path + (f"?{parts.query}" if parts.query else ""))

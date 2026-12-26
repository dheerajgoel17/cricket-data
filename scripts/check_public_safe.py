#!/usr/bin/env python3
"""Fail if the tree contains things that should never be in a public repo.

Generic checks only (private keys, cloud/API tokens, absolute home paths, .env files,
.wrangler/ caches), plus data-source hosts: those live in
environment variables, never in the tree. Hosts are compared by hash so this file does not list them.
Run locally or in CI:  python scripts/check_public_safe.py
"""
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

PATTERNS = {
    "private key": re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    "AWS access key": re.compile(r"AKIA[0-9A-Z]{16}"),
    "GitHub token": re.compile(r"gh[pousr]_[A-Za-z0-9]{30,}"),
    "generic secret assignment": re.compile(r"(?i)(api[_-]?key|secret|passwd|password|token)\s*[:=]\s*['\"][A-Za-z0-9_\-/+=]{16,}['\"]"),
    "absolute home path": re.compile(r"(/Users/[A-Za-z0-9._-]+|/home/[A-Za-z0-9._-]+|C:\\Users\\[A-Za-z0-9._-]+)"),
    "cloud account id / worker url": re.compile(r"[a-z0-9-]+\.workers\.dev|\.supabase\.co|\.vercel\.app"),
}
# sha256 of host names (and their parent domains) that must not appear in tracked text; see docs/OPERATIONS.md. One list, also read by site/scripts/forbidden-hosts.mjs
FORBIDDEN_HOSTS = set(json.loads(Path(__file__).with_name("forbidden_hosts.json").read_text(encoding="utf-8")))
HOST = re.compile(r"(?<![A-Za-z0-9@_-])((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})")


def forbidden_host(text: str) -> str | None:
    for m in HOST.finditer(text):
        labels = m.group(1).lower().split(".")
        for i in range(len(labels) - 1):
            h = hashlib.sha256(".".join(labels[i:]).encode()).hexdigest()
            if h in FORBIDDEN_HOSTS:
                return h[:10]
    return None


SKIP_DIRS = {".git", "__pycache__", ".pytest_cache", ".ruff_cache", "matches", "players", "node_modules", "dist", ".vercel"}
SKIP_FILES = {"check_public_safe.py", "package-lock.json"}


def candidates():
    """Tracked files plus untracked ones that are not git-ignored (a git-ignored local env file is fine); every file when not in a git tree."""
    try:
        out = subprocess.run(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], capture_output=True, check=True).stdout
        return [Path(x) for x in out.decode().split("\0") if x]
    except (OSError, subprocess.CalledProcessError):
        return list(Path(".").rglob("*"))


def main() -> int:
    bad = []
    for p in candidates():
        if ".wrangler" in p.parts[:-1]:
            bad.append(f"{p}: local Wrangler cache must not be committed")
            continue
        if not p.is_file() or SKIP_DIRS & set(p.parts) or p.name in SKIP_FILES:
            continue
        if p.name == ".env" or p.name.startswith(".env."):
            bad.append(f"{p}: env file must not be committed")
            continue
        try:
            text = p.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        for label, rx in PATTERNS.items():
            m = rx.search(text)
            if m:
                bad.append(f"{p}: {label}: {m.group(0)[:40]}")
        h = forbidden_host(text)
        if h:
            bad.append(f"{p}: data-source host in the tree (sha256 {h}...); move it to an environment variable")
    for line in bad:
        print(line, file=sys.stderr)
    print("public-safety check:", "FAILED" if bad else "ok")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())

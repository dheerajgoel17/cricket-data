#!/usr/bin/env python3
"""Read and write encrypted database backups in the private Supabase Storage bucket.

Only object names and sizes are printed. SUPABASE_URL and SUPABASE_SERVICE_KEY come from the
environment; neither they nor the Authorization header ever appear in the output.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.request

BUCKET = "db-backups"
PREFIX = "nightly"
NAME = re.compile(r"^db-\d{8}T\d{6}Z\.dump\.enc$")
TIMEOUT = 300


def settings():
    base = os.environ.get("SUPABASE_URL", "").rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_KEY", "")
    absent = [n for n, v in (("SUPABASE_URL", base), ("SUPABASE_SERVICE_KEY", key)) if not v]
    if absent:
        raise SystemExit("backup_store: missing " + ", ".join(absent))
    return base, key


def api(base, key, method, path, body=None, content_type=None):
    headers = {"Authorization": f"Bearer {key}", "apikey": key}
    if content_type:
        headers["Content-Type"] = content_type
    req = urllib.request.Request(f"{base}/storage/v1/{path}", data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as res:
            return res.status, res.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()
    except urllib.error.URLError as e:
        raise SystemExit(f"backup_store: {method} /storage/v1/{path.split('?')[0]}: {e.reason}") from None


def error_text(body):
    """A short message from a Storage error body; never a URL, header or key."""
    try:
        obj = json.loads(body.decode("utf-8", "replace"))
        text = str(obj.get("message") or obj.get("error") or "")
    except (ValueError, AttributeError):
        text = ""
    return " ".join(text.split())[:240]


def fail(method, path, status, body):
    detail = error_text(body)
    suffix = f": {detail}" if detail else ""
    raise SystemExit(f"backup_store: {method} /storage/v1/{path.split('?')[0]} HTTP {status}{suffix}")


def list_names(base, key):
    out = []
    for offset in range(0, 10000, 100):
        body = json.dumps(
            {"prefix": PREFIX, "limit": 100, "offset": offset, "sortBy": {"column": "name", "order": "asc"}}
        ).encode()
        status, data = api(base, key, "POST", f"object/list/{BUCKET}", body, "application/json")
        if status != 200:
            fail("POST", f"object/list/{BUCKET}", status, data)
        page = json.loads(data)
        if not isinstance(page, list):
            raise SystemExit(f"backup_store: object/list/{BUCKET} returned no list")
        out += [item["name"] for item in page if NAME.match(str(item.get("name", "")))]
        if len(page) < 100:
            break
    return sorted(set(out))


def remote_path(name):
    if not NAME.match(name):
        raise SystemExit(f"backup_store: {name!r} is not a backup name (db-YYYYMMDDTHHMMSSZ.dump.enc)")
    return f"{PREFIX}/{name}"


def check(base, key):
    path = f"bucket/{BUCKET}"
    status, data = api(base, key, "GET", path)
    if status == 404:
        raise SystemExit(
            f"backup_store: the private bucket {BUCKET} is missing; apply "
            "supabase/migrations/20261217_db_backup_bucket.sql in the Supabase SQL editor "
            "(after a manual backup). Nothing was uploaded."
        )
    if status in (401, 403):
        raise SystemExit(
            f"backup_store: SUPABASE_SERVICE_KEY cannot read the {BUCKET} bucket (HTTP {status}); "
            "nothing was uploaded."
        )
    if status != 200:
        fail("GET", path, status, data)
    try:
        public = json.loads(data).get("public")
    except (ValueError, AttributeError):
        public = None
    if public is not False:
        raise SystemExit(f"backup_store: bucket {BUCKET} is not private (public={public!r}); refusing to use it")
    print(f"backup_store: private bucket {BUCKET} is present")


def upload(base, key, filename, name):
    remote = remote_path(name)
    try:
        with open(filename, "rb") as f:
            body = f.read()
    except OSError as e:
        raise SystemExit(f"backup_store: cannot read {filename}: {e.strerror}") from None
    if not body:
        raise SystemExit(f"backup_store: {filename} is empty; refusing to upload it")
    status, data = api(base, key, "POST", f"object/{BUCKET}/{remote}", body, "application/octet-stream")
    if status not in (200, 201):
        fail("POST", f"object/{BUCKET}/{remote}", status, data)
    digest = hashlib.sha256(body).hexdigest()
    print(f"backup_store: uploaded {remote} ({len(body)} bytes, sha256 {digest})")


def download(base, key, name, filename):
    remote = remote_path(name)
    status, data = api(base, key, "GET", f"object/authenticated/{BUCKET}/{remote}")
    if status != 200:
        fail("GET", f"object/authenticated/{BUCKET}/{remote}", status, data)
    with open(filename, "wb") as f:
        f.write(data)
    print(f"backup_store: downloaded {remote} ({len(data)} bytes)")


def latest(base, key):
    names = list_names(base, key)
    if not names:
        raise SystemExit(f"backup_store: no backup under {PREFIX}/ in bucket {BUCKET}")
    print(names[-1])


def prune(base, key, keep):
    if keep < 2:
        raise SystemExit("backup_store: --keep must be at least 2 (the newest backup is never deleted)")
    names = list_names(base, key)
    old = names[:-keep] if len(names) > keep else []
    if not old:
        print(f"backup_store: kept all {len(names)} backup(s) (keep={keep}); nothing removed")
        return
    body = json.dumps({"prefixes": [f"{PREFIX}/{n}" for n in old]}).encode()
    status, data = api(base, key, "DELETE", f"object/{BUCKET}", body, "application/json")
    if status not in (200, 204):
        fail("DELETE", f"object/{BUCKET}", status, data)
    print(f"backup_store: removed {len(old)} old backup(s); kept the newest {len(names) - len(old)} (keep={keep})")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("check", help="the private bucket exists and is private")
    p = sub.add_parser("upload")
    p.add_argument("file")
    p.add_argument("--name", help="remote name (default: the file's basename)")
    p = sub.add_parser("download")
    p.add_argument("name")
    p.add_argument("file")
    sub.add_parser("latest", help="print the newest backup name")
    p = sub.add_parser("prune")
    p.add_argument("--keep", type=int, default=14)
    args = parser.parse_args(argv)

    base, key = settings()
    if args.command == "check":
        check(base, key)
    elif args.command == "upload":
        upload(base, key, args.file, args.name or os.path.basename(args.file))
    elif args.command == "download":
        download(base, key, args.name, args.file)
    elif args.command == "latest":
        latest(base, key)
    elif args.command == "prune":
        prune(base, key, args.keep)
    return 0


if __name__ == "__main__":
    sys.exit(main())

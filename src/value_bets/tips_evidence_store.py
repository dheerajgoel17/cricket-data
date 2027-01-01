"""Private evidence copies in Cloudflare R2: every version of a tipster post as it was read, each image once, and what still needs a look.

Off until R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY are all set. The bucket must be private: no public address.
Every write is create-only (``If-None-Match: *``) under a name built from its content, so nothing is replaced, and nothing here deletes.
An object's own date says when it was read.

    media/<sha256>.jpg                                one image, however many posts carry it
    posts/tg/<channel>/<message>/<kind>-<hash>.json   a version of a post: first (as first read), edit, delete
    review/open/tg/<channel>/<message>-<why>.json     not settled by what was read: image-only, edited, deleted
    review/done/...                                   the same name once someone has dealt with it

Run on your own machine, never in a workflow (names carry channel handles), and fetch into a folder outside the repository:
    python -m value_bets.tips_evidence_store --review
    python -m value_bets.tips_evidence_store --fetch tg/<channel>/<message> --out DIR
    python -m value_bets.tips_evidence_store --done tg/<channel>/<message>-image-only
"""
from __future__ import annotations

import argparse
import hashlib
import hmac
import http.client
import json
import os
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ENV = ("R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY")
VERSION = ("id", "source", "tipster_key", "channel", "message_id", "posted_at", "text", "edited_at", "edited_text", "deleted_seen_at", "rule")
FAILURES = (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError, ValueError, KeyError)


def configured() -> bool:
    return all(os.environ.get(k, "").strip() for k in ENV)


def authorization(method: str, path: str, query: str, headers: dict[str, str], key_id: str, secret: str, region: str = "auto") -> str:
    """AWS Signature Version 4 for S3. Every header given is signed, among them ``x-amz-date`` and ``x-amz-content-sha256``;
    ``path`` and ``query`` are already encoded."""
    lower = {k.lower(): " ".join(str(v).split()) for k, v in headers.items()}
    names_ = ";".join(sorted(lower))
    request = "\n".join([method, path, query, "".join(f"{k}:{lower[k]}\n" for k in sorted(lower)), names_, lower["x-amz-content-sha256"]])
    when = lower["x-amz-date"]
    scope = f"{when[:8]}/{region}/s3/aws4_request"
    signing = f"AWS4{secret}".encode()
    for part in scope.split("/"):
        signing = hmac.new(signing, part.encode(), hashlib.sha256).digest()
    to_sign = "\n".join(["AWS4-HMAC-SHA256", when, scope, hashlib.sha256(request.encode()).hexdigest()])
    signature = hmac.new(signing, to_sign.encode(), hashlib.sha256).hexdigest()
    return f"AWS4-HMAC-SHA256 Credential={key_id}/{scope},SignedHeaders={names_},Signature={signature}"


def _call(method: str, key: str = "", *, query: dict[str, str] | None = None, body: bytes = b"", headers: dict[str, str] | None = None) -> bytes:
    endpoint, bucket, key_id, secret = (os.environ[k].strip() for k in ENV)
    path = "/" + urllib.parse.quote(f"{bucket}/{key}" if key else bucket, safe="/-_.~")
    qs = "&".join(f"{urllib.parse.quote(k, safe='-_.~')}={urllib.parse.quote(v, safe='-_.~')}" for k, v in sorted((query or {}).items()))
    sent = {**(headers or {}), "host": urllib.parse.urlsplit(endpoint).netloc, "x-amz-content-sha256": hashlib.sha256(body).hexdigest(),
            "x-amz-date": datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")}
    sent["Authorization"] = authorization(method, path, qs, sent, key_id, secret)
    req = urllib.request.Request(endpoint.rstrip("/") + path + (f"?{qs}" if qs else ""), data=body or None, method=method, headers=sent)
    with urllib.request.urlopen(req, timeout=15) as r:  # noqa: S310 — the bucket's own address, from the environment
        return r.read()


def put(key: str, body: bytes, content_type: str) -> bool:
    """Create the object; False when it is already there."""
    try:
        _call("PUT", key, body=body, headers={"content-type": content_type, "if-none-match": "*"})
    except urllib.error.HTTPError as exc:
        if exc.code == 412:
            return False
        raise
    return True


def get(key: str) -> bytes:
    return _call("GET", key)


def names(prefix: str) -> list[str]:
    found, token = [], ""
    while True:
        query = {"list-type": "2", "prefix": prefix, **({"continuation-token": token} if token else {})}
        values = [(el.tag.rsplit("}", 1)[-1], el.text or "") for el in ET.fromstring(_call("GET", query=query)).iter()]
        found += [text for tag, text in values if tag == "Key"]
        token = next((text for tag, text in values if tag == "NextContinuationToken"), "")
        if not token:
            return found


def objects(row: dict[str, Any], image: bytes = b"", context: dict[str, Any] | None = None) -> list[tuple[str, bytes, str]]:
    """What one post archive row becomes, as (name, body, content type). Nothing for a row that only says the post was seen again."""
    new = bool(row.get("_new"))
    kind = "delete" if row.get("deleted_seen_at") else "first" if new else "edit" if row.get("edited_text") is not None else ""
    if not kind:
        return []
    where = f"tg/{row['channel']}/{row['message_id']}"
    record: dict[str, Any] = {k: row[k] for k in VERSION if row.get(k) is not None}
    context = {k: v for k, v in (context or {}).items() if v}
    if context:
        record["context"] = context
    out = []
    if image:
        record["media"] = f"media/{hashlib.sha256(image).hexdigest()}.jpg"
        out.append((record["media"], image, "image/jpeg"))
    body = json.dumps(record, sort_keys=True, ensure_ascii=False, default=str).encode("utf-8")
    out.append((f"posts/{where}/{kind}-{hashlib.sha256(body).hexdigest()[:16]}.json", body, "application/json"))
    pictured = new and bool(image or context.get("has_photo"))
    why = ""
    if row.get("rule") == "review":
        why = "deleted" if kind == "delete" else "edited"
    elif pictured and not str(row.get("text") or "").strip() and not context.get("ocr"):
        why = "image-only"
    if why:
        mark = json.dumps({"id": row["id"], "why": why, "tipster_key": row.get("tipster_key", "")}, sort_keys=True).encode("utf-8")
        out.append((f"review/open/{where}-{why}.json", mark, "application/json"))
    return out


def keep(items: list[tuple[dict[str, Any], bytes, dict[str, Any] | None]]) -> dict[str, int]:
    """Copy one poll's rows (row, image, context). A failure stops the copying for this run and is never raised: polling does not wait on the bucket."""
    out = {"objects": 0, "failed": 0}
    try:
        for row, image, context in items:
            for name, body, content_type in objects(row, image, context):
                out["objects"] += put(name, body, content_type)
    except FAILURES as exc:
        out["failed"] += 1
        print(f"::warning::evidence copy to R2 failed ({type(exc).__name__}); nothing more is copied this run")
    return out


def open_items() -> list[str]:
    """Review marks nobody has closed."""
    done = {n.removeprefix("review/done/") for n in names("review/done/")}
    return sorted(n.removeprefix("review/open/").removesuffix(".json") for n in names("review/open/") if n.removeprefix("review/open/") not in done)


def fetch(where: str, out: Path) -> int:
    """Download every version of one post (``tg/<channel>/<message>``) and its images into ``out``; returns the number of files."""
    out.mkdir(parents=True, exist_ok=True)
    count = 0
    for name in names(f"posts/{where}/"):
        body = get(name)
        (out / name.rsplit("/", 1)[-1]).write_bytes(body)
        count += 1
        if media := json.loads(body).get("media"):
            (out / media.rsplit("/", 1)[-1]).write_bytes(get(media))
            count += 1
    return count


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    what = ap.add_mutually_exclusive_group(required=True)
    what.add_argument("--review", action="store_true", help="list what is still open")
    what.add_argument("--fetch", metavar="tg/CHANNEL/MESSAGE", help="download one post's versions and images")
    what.add_argument("--done", metavar="ITEM", help="close a review item, named as --review prints it")
    ap.add_argument("--out", type=Path, help="folder for --fetch")
    args = ap.parse_args(argv)
    if args.fetch and not args.out:
        ap.error("--fetch needs --out")
    if not configured():
        print("set " + ", ".join(ENV))
        return 1
    if args.review:
        print("\n".join(open_items()) or "nothing open")
    elif args.fetch:
        print(f"{fetch(args.fetch.strip('/'), args.out)} files in {args.out}")
    else:
        print("closed" if put(f"review/done/{args.done}.json", b"{}", "application/json") else "was already closed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

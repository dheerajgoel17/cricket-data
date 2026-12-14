"""Encrypted evidence bundle for private-channel audits.

The repository is public, so a workflow must never print or upload readable private posts. Posts, OCR text and the
original screenshots are packed into one archive, encrypted with a random AES key, and that key is wrapped with the
RSA public key in ``config/tips_evidence_pub.pem``. Only the holder of the private key can open it.
"""
from __future__ import annotations

import json
import subprocess
import tarfile
import tempfile
from pathlib import Path
from typing import Any

import os

PUBLIC_KEY = Path(__file__).resolve().parents[2] / "config" / os.getenv("TIPS_EVIDENCE_KEY_FILE", "tips_evidence_pub.pem")


def write_bundle(rows: list[dict[str, Any]], out_dir: Path, public_key: Path = PUBLIC_KEY) -> dict[str, Any]:
    """Write ``bundle.tar.enc`` + ``bundle.key.enc`` to ``out_dir``; return counts only."""
    out_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        images = 0
        meta = []
        for row in rows:
            row = dict(row)
            image = row.pop("image", b"")
            if image:
                name = f"img/{row['id'].replace(':', '_')}.jpg"
                (root / "img").mkdir(exist_ok=True)
                (root / name).write_bytes(image)
                row["image_file"] = name
                images += 1
            meta.append(row)
        (root / "posts.jsonl").write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in meta), encoding="utf-8")
        tar = root / "bundle.tar"
        with tarfile.open(tar, "w") as tf:
            tf.add(root / "posts.jsonl", "posts.jsonl")
            if images:
                tf.add(root / "img", "img")
        key = root / "aes.key"
        # hex text on one line: `-pass file:` reads the first line only, so raw random bytes were cut at their first newline or NUL
        subprocess.run(["openssl", "rand", "-hex", "-out", str(key), "32"], check=True)
        subprocess.run(["openssl", "enc", "-aes-256-cbc", "-pbkdf2", "-pass", f"file:{key}", "-in", str(tar),
                        "-out", str(out_dir / "bundle.tar.enc")], check=True)
        subprocess.run(["openssl", "pkeyutl", "-encrypt", "-pubin", "-inkey", str(public_key), "-pkeyopt",
                        "rsa_padding_mode:oaep", "-in", str(key), "-out", str(out_dir / "bundle.key.enc")], check=True)
    return {"posts": len(rows), "images": images, "encrypted": True}

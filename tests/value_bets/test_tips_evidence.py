import json
import re
import subprocess
import tarfile

from value_bets import tips_evidence


def test_bundle_round_trip(tmp_path):
    key = tmp_path / "k.pem"
    pub = tmp_path / "pub.pem"
    subprocess.run(["openssl", "genpkey", "-algorithm", "RSA", "-pkeyopt", "rsa_keygen_bits:2048", "-out", str(key)], check=True, capture_output=True)
    subprocess.run(["openssl", "pkey", "-in", str(key), "-pubout", "-out", str(pub)], check=True)
    rows = [{"id": "tg:-1:5", "caption": "secret text", "image": b"\xff\xd8img"}, {"id": "tg:-1:6", "caption": "x", "image": b""}]
    out = tmp_path / "out"
    assert tips_evidence.write_bundle(rows, out, pub) == {"posts": 2, "images": 1, "encrypted": True}
    assert b"secret" not in (out / "bundle.tar.enc").read_bytes()
    aes = tmp_path / "aes"
    subprocess.run(["openssl", "pkeyutl", "-decrypt", "-inkey", str(key), "-pkeyopt", "rsa_padding_mode:oaep",
                    "-in", str(out / "bundle.key.enc"), "-out", str(aes)], check=True)
    assert re.fullmatch(rb"[0-9a-f]{64}\n?", aes.read_bytes())  # the whole key is the password: nothing for `-pass file:` to stop at
    tar = tmp_path / "b.tar"
    subprocess.run(["openssl", "enc", "-d", "-aes-256-cbc", "-pbkdf2", "-pass", f"file:{aes}", "-in", str(out / "bundle.tar.enc"), "-out", str(tar)], check=True)
    with tarfile.open(tar) as tf:
        names = tf.getnames()
        posts = [json.loads(line) for line in tf.extractfile("posts.jsonl").read().decode().splitlines()]
    assert "img/tg_-1_5.jpg" in names and posts[0]["image_file"] == "img/tg_-1_5.jpg" and "image" not in posts[0]

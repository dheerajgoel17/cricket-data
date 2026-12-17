"""scripts/backup_store.py against a local stand-in for Supabase Storage: names, privacy, auth and retention."""
import json
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "backup_store.py"
SERVICE_KEY = "stand-in-service-key"
NAME1 = "db-20261215T021700Z.dump.enc"
NAME2 = "db-20261216T021700Z.dump.enc"
NAME3 = "db-20261217T021700Z.dump.enc"


@pytest.fixture
def storage():
    state = {"objects": {}, "present": True, "public": False, "calls": [], "auth": []}
    bucket = "db-backups"

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def respond(self, code, payload=b""):
            data = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def body(self):
            return self.rfile.read(int(self.headers.get("Content-Length", "0")))

        def allowed(self):
            state["auth"].append((self.headers.get("Authorization"), self.headers.get("apikey")))
            return self.headers.get("Authorization") == f"Bearer {SERVICE_KEY}" and self.headers.get("apikey") == SERVICE_KEY

        def do_GET(self):
            state["calls"].append(("GET", self.path))
            if not self.allowed():
                return self.respond(401, {"message": "Unauthorized"})
            if self.path == f"/storage/v1/bucket/{bucket}":
                if not state["present"]:
                    return self.respond(404, {"message": "Bucket not found"})
                return self.respond(200, {"id": bucket, "name": bucket, "public": state["public"]})
            lead = f"/storage/v1/object/authenticated/{bucket}/"
            if self.path.startswith(lead):
                name = self.path[len(lead):]
                if name not in state["objects"]:
                    return self.respond(404, {"message": "Object not found"})
                return self.respond(200, state["objects"][name])
            return self.respond(404, {"message": "no route"})

        def do_POST(self):
            state["calls"].append(("POST", self.path))
            data = self.body()
            if not self.allowed():
                return self.respond(401, {"message": "Unauthorized"})
            if self.path == f"/storage/v1/object/list/{bucket}":
                query = json.loads(data)
                prefix = query.get("prefix", "").rstrip("/")
                lead = prefix + "/" if prefix else ""
                names = sorted(p[len(lead):] for p in state["objects"] if p.startswith(lead) and "/" not in p[len(lead):])
                offset, limit = query.get("offset", 0), query.get("limit", 100)
                return self.respond(200, [{"name": n} for n in names[offset:offset + limit]])
            lead = f"/storage/v1/object/{bucket}/"
            if self.path.startswith(lead):
                state["objects"][self.path[len(lead):]] = data
                return self.respond(200, {"Key": self.path[len(lead):]})
            return self.respond(404, {"message": "no route"})

        def do_DELETE(self):
            state["calls"].append(("DELETE", self.path))
            data = self.body()
            if not self.allowed():
                return self.respond(401, {"message": "Unauthorized"})
            if self.path == f"/storage/v1/object/{bucket}":
                for name in json.loads(data)["prefixes"]:
                    state["objects"].pop(name, None)
                return self.respond(200, [])
            return self.respond(404, {"message": "no route"})

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    state["url"] = f"http://127.0.0.1:{httpd.server_address[1]}"
    yield state
    httpd.shutdown()
    httpd.server_close()
    thread.join(timeout=5)


def run(storage, *args, **env):
    full = {"PATH": os.environ["PATH"], "SUPABASE_URL": storage["url"], "SUPABASE_SERVICE_KEY": SERVICE_KEY, **env}
    return subprocess.run([sys.executable, str(SCRIPT), *args], env=full, capture_output=True, text=True)


def test_upload_latest_download_round_trip_keeps_the_key_out_of_output(tmp_path, storage):
    file = tmp_path / "local.dump.enc"
    file.write_bytes(b"encrypted stand-in")
    done = run(storage, "upload", str(file), "--name", NAME1)
    assert done.returncode == 0, done.stderr
    assert "uploaded nightly/" + NAME1 in done.stdout and "sha256" in done.stdout
    assert stderr_secret_free(done, storage)
    assert storage["objects"][f"nightly/{NAME1}"] == b"encrypted stand-in"

    done = run(storage, "latest")
    assert done.returncode == 0 and done.stdout.strip() == NAME1
    out = tmp_path / "back.dump.enc"
    done = run(storage, "download", NAME1, str(out))
    assert done.returncode == 0, done.stderr
    assert out.read_bytes() == b"encrypted stand-in"
    assert stderr_secret_free(done, storage)


def stderr_secret_free(done, storage):
    text = done.stdout + done.stderr
    return SERVICE_KEY not in text and "Bearer" not in text and storage["url"] not in text


def test_only_dated_backup_names_can_be_uploaded_or_downloaded(tmp_path, storage):
    file = tmp_path / "x"
    file.write_bytes(b"x")
    assert run(storage, "upload", str(file), "--name", "latest.dump.enc").returncode != 0
    assert run(storage, "upload", str(file), "--name", "../nightly/x").returncode != 0
    assert run(storage, "download", "../bucket/x", str(tmp_path / "out")).returncode != 0
    assert storage["objects"] == {}


def test_an_empty_file_is_never_uploaded(tmp_path, storage):
    file = tmp_path / "empty.dump.enc"
    file.write_bytes(b"")
    done = run(storage, "upload", str(file), "--name", NAME1)
    assert done.returncode != 0 and "empty" in done.stderr
    assert storage["objects"] == {}


def test_check_requires_an_existing_private_bucket(storage):
    assert run(storage, "check").returncode == 0
    storage["public"] = True
    done = run(storage, "check")
    assert done.returncode != 0 and "not private" in done.stderr
    storage["public"], storage["present"] = False, False
    done = run(storage, "check")
    assert done.returncode != 0 and "20261217_db_backup_bucket.sql" in done.stderr


def test_non_empty_bucket_is_refused_when_public_is_missing(storage):
    storage["public"] = None
    done = run(storage, "check")
    assert done.returncode != 0 and "not private" in done.stderr


def test_prune_keeps_the_newest_nightlies_and_never_the_latest(storage):
    for name in (NAME1, NAME2, NAME3):
        storage["objects"][f"nightly/{name}"] = b"x"
    storage["objects"]["nightly/other.txt"] = b"x"
    done = run(storage, "prune", "--keep", "2")
    assert done.returncode == 0, done.stderr
    assert "removed 1 old backup(s)" in done.stdout
    assert set(storage["objects"]) == {"nightly/other.txt", f"nightly/{NAME2}", f"nightly/{NAME3}"}
    assert run(storage, "prune", "--keep", "1").returncode != 0
    assert f"nightly/{NAME3}" in storage["objects"]


def test_settings_are_required_and_named_without_values(tmp_path):
    env = {"PATH": os.environ["PATH"]}
    done = subprocess.run([sys.executable, str(SCRIPT), "latest"], env=env, capture_output=True, text=True)
    assert done.returncode != 0 and "SUPABASE_URL" in done.stderr and "SUPABASE_SERVICE_KEY" in done.stderr
    assert SERVICE_KEY not in done.stderr

"""The tipster avatar uploader must not rewrite identical objects every five minutes."""
import hashlib

from value_bets import tips_avatar


class Response:
    def __init__(self, *, headers=None, status=200):
        self.headers = headers or {}
        self.status = status

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


def test_an_identical_public_avatar_skips_the_upload(monkeypatch):
    body = b"unchanged avatar bytes"
    seen = []

    def urlopen(req, timeout=0):
        seen.append((req.get_method(), req.full_url))
        return Response(headers={"ETag": f'"{hashlib.md5(body).hexdigest()}"'})

    monkeypatch.setenv("SUPABASE_URL", "https://example.test")
    monkeypatch.setenv("SUPABASE_SERVICE_KEY", "service-key")
    monkeypatch.setattr(tips_avatar.urllib.request, "urlopen", urlopen)

    assert tips_avatar.upload_tipster_avatar("example", body) == "https://example.test/storage/v1/object/public/avatars/tipsters/example.jpg"
    assert seen == [("HEAD", "https://example.test/storage/v1/object/public/avatars/tipsters/example.jpg")]


def test_a_changed_avatar_is_still_upserted(monkeypatch):
    body = b"new avatar bytes"
    seen = []

    def urlopen(req, timeout=0):
        seen.append((req.get_method(), req.full_url, req.data, req.headers.get("X-upsert")))
        if req.get_method() == "HEAD":
            return Response(headers={"ETag": '"old-etag"'})
        return Response(status=201)

    monkeypatch.setenv("SUPABASE_URL", "https://example.test")
    monkeypatch.setenv("SUPABASE_SERVICE_KEY", "service-key")
    monkeypatch.setattr(tips_avatar.urllib.request, "urlopen", urlopen)

    assert tips_avatar.upload_tipster_avatar("example", body) == "https://example.test/storage/v1/object/public/avatars/tipsters/example.jpg"
    assert [s[0] for s in seen] == ["HEAD", "POST"]
    assert seen[1][2] == body and seen[1][3] == "true"


def test_missing_storage_settings_do_not_make_a_request(monkeypatch):
    seen = []
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_KEY", raising=False)
    monkeypatch.setattr(tips_avatar.urllib.request, "urlopen", lambda *a, **kw: seen.append(1))
    assert tips_avatar.upload_tipster_avatar("example", b"bytes") == ""
    assert seen == []

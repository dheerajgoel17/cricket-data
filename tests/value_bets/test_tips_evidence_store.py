"""The R2 evidence copy: create-only, named by content, never in the way of the post archive."""
import io
import json
import urllib.error

from value_bets import tips_evidence_store as store
from value_bets import tips_posts

# The public example in AWS's documentation for signing S3 requests; not a credential.
AWS_DOC_EXAMPLE = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"
EMPTY = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"

POST = {"_new": True, "id": "tg:chan:7", "source": "telegram", "tipster_key": "a", "channel": "chan", "message_id": 7,
        "posted_at": "2026-12-30T10:00:00+00:00", "first_seen_at": "2026-12-30T10:00:20+00:00", "last_seen_at": "2026-12-30T10:00:20+00:00", "text": ""}


def env(monkeypatch):
    for name, value in zip(store.ENV, ("https://acct.storage.example.test", "evidence", "key-id", "not-a-real-one"), strict=True):
        monkeypatch.setenv(name, value)


class Bucket:
    """Answers the store's requests the way R2 does: a create-only write of a name that exists is refused with 412."""

    def __init__(self, monkeypatch, fail=False):
        env(monkeypatch)
        self.objects, self.requests, self.fail = {}, [], fail
        monkeypatch.setattr(store.urllib.request, "urlopen", self.urlopen)

    def urlopen(self, req, timeout=0):
        self.requests.append(req)
        if self.fail:
            raise urllib.error.URLError("down")
        url = req.full_url.split("/evidence", 1)[1]
        if req.get_method() == "PUT":
            name = url.lstrip("/")
            assert req.get_header("If-none-match") == "*" and req.get_header("Authorization").startswith("AWS4-HMAC-SHA256 Credential=key-id/")
            if name in self.objects:
                raise urllib.error.HTTPError(req.full_url, 412, "Precondition Failed", {}, io.BytesIO())
            self.objects[name] = req.data
            return io.BytesIO()
        if "list-type=2" in url:
            prefix = url.split("prefix=", 1)[1].replace("%2F", "/")
            keys = "".join(f"<Contents><Key>{n}</Key></Contents>" for n in sorted(self.objects) if n.startswith(prefix))
            return io.BytesIO(f"<ListBucketResult>{keys}</ListBucketResult>".encode())
        return io.BytesIO(self.objects[url.lstrip("/")])


def test_the_signature_matches_awss_published_example():
    headers = {"host": "examplebucket.s3.amazonaws.com", "range": "bytes=0-9", "x-amz-content-sha256": EMPTY, "x-amz-date": "20130524T000000Z"}
    signed = store.authorization("GET", "/test.txt", "", headers, "key-id", AWS_DOC_EXAMPLE, "us-east-1")
    assert signed == ("AWS4-HMAC-SHA256 Credential=key-id/20130524/us-east-1/s3/aws4_request,SignedHeaders=host;range;x-amz-content-sha256;x-amz-date,"
                      "Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41")


def test_a_picture_without_words_is_kept_once_and_marked_for_review():
    made = store.objects(POST, b"jpeg", {"has_photo": True, "reply_to": 5})
    names = [n for n, _, _ in made]
    assert names[0].startswith("media/") and names[1].startswith("posts/tg/chan/7/first-") and names[2] == "review/open/tg/chan/7-image-only.json"
    record = json.loads(made[1][1])
    assert (record["media"], record["context"]) == (names[0], {"has_photo": True, "reply_to": 5})
    assert store.objects({**POST, "message_id": 8, "id": "tg:chan:8"}, b"jpeg")[0][0] == names[0]  # the same image is one object
    later = {**POST, "first_seen_at": "2026-12-30T11:00:00+00:00", "last_seen_at": "2026-12-30T11:00:00+00:00"}
    assert [n for n, _, _ in store.objects(later, b"jpeg", {"has_photo": True, "reply_to": 5})] == names  # read again, same version
    assert len(store.objects(POST, b"jpeg", {"ocr": "Team over 40 runs"})) == 2  # readable: nothing to review
    assert len(store.objects({**POST, "text": "Team over 40 runs"})) == 1


def test_edits_and_deletions_are_versions_of_their_own():
    seen = {"id": "tg:chan:7", "channel": "chan", "message_id": 7, "tipster_key": "a", "last_seen_at": "x"}
    assert store.objects(seen) == []
    assert store.objects({**seen, "deleted_seen_at": None, "rule": None}) == []  # it came back
    [(name, _, _)] = store.objects({**seen, "edited_at": "y", "edited_text": "new words", "rule": "use_edit"})
    assert name.startswith("posts/tg/chan/7/edit-")
    names = [n for n, _, _ in store.objects({**seen, "deleted_seen_at": "y", "rule": "review"})]
    assert names[0].startswith("posts/tg/chan/7/delete-") and names[1] == "review/open/tg/chan/7-deleted.json"


def test_review_list_fetch_and_close(monkeypatch, tmp_path):
    bucket = Bucket(monkeypatch)
    assert store.keep([(POST, b"jpeg", None)]) == {"objects": 3, "failed": 0}
    assert store.keep([(POST, b"jpeg", None)]) == {"objects": 0, "failed": 0}  # nothing is written over
    assert store.open_items() == ["tg/chan/7-image-only"]
    assert store.fetch("tg/chan/7", tmp_path) == 2 and len(list(tmp_path.iterdir())) == 2
    assert store.main(["--done", "tg/chan/7-image-only"]) == 0
    assert store.open_items() == [] and "review/open/tg/chan/7-image-only.json" in bucket.objects


def test_a_bucket_that_is_down_never_stops_the_poll(monkeypatch, capsys):
    bucket = Bucket(monkeypatch, fail=True)
    assert store.keep([(POST, b"jpeg", None), ({**POST, "message_id": 8}, b"", None)]) == {"objects": 0, "failed": 1}
    assert len(bucket.requests) == 1 and "evidence copy to R2 failed" in capsys.readouterr().out


def test_the_post_archive_writes_its_table_and_then_the_copy(monkeypatch):
    sent, copied = [], []
    monkeypatch.setenv("SUPABASE_URL", "https://db.example.test")
    monkeypatch.setenv("SUPABASE_SERVICE_KEY", "service")
    monkeypatch.setattr(tips_posts.urllib.request, "urlopen", lambda req, timeout=0: sent.append(json.loads(req.data)) or io.BytesIO())
    monkeypatch.setattr(store, "keep", lambda items: copied.extend(items) or {"objects": 1, "failed": 0})
    rows, _ = tips_posts.observe({}, [{"id": 7, "channel": "chan", "tipster_key": "a", "text": "hi", "reply_to": 5, "link": "https://example.test/x"}])
    for name in store.ENV:
        monkeypatch.delenv(name, raising=False)
    assert "evidence" not in tips_posts.write(rows) and copied == []  # off until the bucket is configured
    env(monkeypatch)
    assert tips_posts.write(rows)["evidence"] == {"objects": 1, "failed": 0}
    assert all("_context" not in row for batch in sent for row in batch)
    [(row, image, context)] = copied
    assert row["_new"] and image == b"" and context == {"reply_to": 5, "link": "https://example.test/x"}

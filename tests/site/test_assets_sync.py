import io
import json
import os

from cricket_site import assets_sync as s

BASE = "https://proj.example"


class FakeDB:
    """Stands in for the Supabase REST + Storage HTTP calls."""

    def __init__(self, have=()):
        self.assets = [{"kind": k, "ref": r} for k, r in have]
        self.objects, self.tables = {}, {}

    def __call__(self, method, url, key, data=None, headers=None, timeout=60):
        assert key == "service-key"
        if method == "GET" and "/rest/v1/assets" in url:
            return 200, "application/json", json.dumps(self.assets).encode()
        if method == "GET" and "/rest/v1/crex_" in url:
            table, off = url.split("/rest/v1/")[1].split("?")[0], int(url.split("offset=")[1])
            return 200, "application/json", json.dumps(self.tables.get(table, [])[off:off + 1000]).encode()
        if method == "POST" and "/storage/v1/object/avatars/" in url:
            self.objects[url.split("/avatars/")[1]] = (data, headers["Content-Type"])
            return 200, "", b"{}"
        if method == "POST" and "/rest/v1/" in url:
            self.tables.setdefault(url.rsplit("/", 1)[1], []).extend(json.loads(data))
            return 201, "", b""
        raise AssertionError(url)


class Resp(io.BytesIO):
    def __init__(self, body, ct):
        super().__init__(body)
        self.headers = {"Content-Type": ct}

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def fake_fetch(images):
    def f(req, timeout=30):
        url = req.full_url
        body = images.get(url)
        return Resp(body, "image/webp") if body else Resp(b"<html>404</html>", "text/html")
    return f


def write_photos(tmp_path):
    p = tmp_path / "photos.json"
    p.write_text(json.dumps({"p": {"1": "c:AAA", "2": "c:BBB", "3": "w:Some.jpg"}, "t": {"india": "O"}}))
    return str(p)


def test_sync_copies_only_missing_images_and_annotates_photos_json(tmp_path):
    photos = write_photos(tmp_path)
    db = FakeDB(have=[("player", "AAA")])  # AAA already stored
    img = b"x" * 500
    cdn = os.environ["IMG_CDN_BASE"]
    fetch = fake_fetch({f"{cdn}/players/org/BBB.png": img, f"{cdn}/Teams/O.png": img})
    stats = s.sync(photos, None, BASE, "service-key", limit=10, pause=0, http=db, fetch=fetch)
    assert stats["downloaded"] == 2 and stats["already"] == 1 and stats["missing_at_crex"] == 4  # the four shirts (India and the placeholder, two kits each) are not served in this fake
    assert set(db.objects) == {"players/BBB.png", "teams/O.png"}
    assert {r["ref"] for r in db.tables["assets"]} == {"BBB", "O"} and db.tables["assets"][0]["sha256"]
    out = json.load(open(photos))
    assert out["base"] == f"{BASE}/storage/v1/object/public/avatars" and out["s"] == {"p": ["AAA", "BBB"], "t": ["O"], "j": []}


def test_sync_skips_images_crex_does_not_serve_and_respects_the_limit(tmp_path):
    photos = write_photos(tmp_path)
    db = FakeDB()
    stats = s.sync(photos, None, BASE, "service-key", limit=1, pause=0, http=db, fetch=fake_fetch({}))
    assert stats["downloaded"] == 0 and stats["missing_at_crex"] == 1 and stats["pending"] == 6  # logos first, then the four shirts, then the two players
    assert json.load(open(photos))["s"] == {"p": [], "t": [], "j": []}


def test_sync_stores_the_id_maps(tmp_path):
    photos = write_photos(tmp_path)
    idx = tmp_path / "idx.json"
    idx.write_text(json.dumps({"players": [["AAA", "harry brook", "4ae1755b"], ["BBB", "someone", None]], "teams": [["O", "india", "india"]]}))
    db = FakeDB()
    s.sync(photos, str(idx), BASE, "service-key", limit=0, pause=0, http=db, fetch=fake_fetch({}))
    assert db.tables["crex_players"][0] == {"crex_id": "AAA", "name": "harry brook", "cricsheet_id": "4ae1755b"}
    assert db.tables["crex_teams"][0]["folded_name"] == "india"


def test_main_without_credentials_is_a_noop(tmp_path, monkeypatch, capsys):
    monkeypatch.delenv("SUPABASE_SERVICE_KEY", raising=False)
    assert s.main(["--photos", write_photos(tmp_path), "--url", BASE]) == 0
    assert "skipping" in capsys.readouterr().out


def test_request_headers_fit_both_key_styles(monkeypatch):
    seen = {}

    class R:
        status, headers = 200, {"Content-Type": "application/json"}

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def read(self):
            return b"[]"

    def fake_open(req, timeout=60):
        seen.update({k.lower(): v for k, v in req.header_items()})
        return R()

    monkeypatch.setattr(s.urllib.request, "urlopen", fake_open)
    s._req("GET", BASE + "/rest/v1/assets", "sb_secret_abc")
    assert seen["apikey"] == "sb_secret_abc" and "authorization" not in seen
    assert "mozilla" not in seen["user-agent"].lower()  # Supabase refuses secret keys from browser-like clients
    s._req("GET", BASE + "/rest/v1/assets", "eyJlegacy.jwt.key")
    assert seen["authorization"] == "Bearer eyJlegacy.jwt.key"


def test_describe_key_never_reveals_the_key():
    import base64
    payload = base64.urlsafe_b64encode(json.dumps({"role": "anon", "ref": "abc"}).encode()).decode().rstrip("=")
    assert "role='anon'" in s.describe_key(f"eyJhbGciOiJIUzI1NiJ9.{payload}.sig")
    assert "PUBLISHABLE" in s.describe_key("sb_publishable_xyz")
    assert "sb_secret_secretvalue" not in s.describe_key("sb_secret_secretvalue")
    assert "unrecognised" in s.describe_key("short")


def test_sync_also_copies_each_teams_two_shirts_and_the_placeholder_shirt(tmp_path):
    p = tmp_path / "photos.json"
    p.write_text(json.dumps({"p": {}, "t": {"india": "O"}}))
    db, img, cdn = FakeDB(), b"x" * 500, os.environ["IMG_CDN_BASE"]
    shirts = {f"{cdn}/jersey/{k}/org/{t}.png": img for t in ("O", "AD") for k in ("limited", "test")}
    stats = s.sync(str(p), None, BASE, "service-key", limit=50, pause=0, http=db, fetch=fake_fetch({f"{cdn}/Teams/O.png": img, **shirts}))
    out = json.load(open(p))
    assert set(out["s"]["j"]) == {"O:limited", "O:test", "AD:limited", "AD:test"}
    assert out["s"]["t"] == ["O"]  # a shirt is not mistaken for a logo
    assert stats["downloaded"] == 5
    assert {"jerseys/limited/O.png", "jerseys/test/O.png", "jerseys/limited/AD.png", "teams/O.png"} <= set(db.objects)


def _paged(rows_by_table):
    def http(method, url, key, data=None, headers=None, timeout=60):
        assert method == "GET" and key == "anon-key"
        table = url.split("/rest/v1/")[1].split("?")[0]
        off = int(url.split("offset=")[1])
        return 200, "application/json", json.dumps(rows_by_table[table][off:off + 1000]).encode()
    return http


def test_remembered_players_pages_through_the_table_and_keeps_names_and_ids_only():
    rows = [{"crex_id": f"I{i}", "name": f"player {i}", "cricsheet_id": "x"} for i in range(2300)] + [{"crex_id": "", "name": "no id"}, {"crex_id": "Z", "name": ""}]
    got = s.remembered_players(BASE, "anon-key", _paged({"crex_players": rows}))
    assert len(got) == 2300 and got[0] == ("player 0", "I0") and got[-1] == ("player 2299", "I2299")


def test_a_picture_stored_for_many_players_is_the_sources_stock_avatar():
    stock = "a" * 64
    rows = [{"ref": f"S{i}", "sha256": stock} for i in range(s.PLACEHOLDER_COPIES)] + [{"ref": f"R{i}", "sha256": f"{i:064d}"} for i in range(30)]
    rows += [{"ref": "few1", "sha256": "b" * 64}, {"ref": "few2", "sha256": "b" * 64}, {"ref": "nohash", "sha256": None}]
    ids = s.placeholder_ids(BASE, "anon-key", _paged({"assets": rows}))
    assert ids == {f"S{i}" for i in range(s.PLACEHOLDER_COPIES)}, "two copies are a namesake photo, not the stock avatar; a real photo is stored once"
    assert s.placeholder_ids(BASE, "anon-key", _paged({"assets": []})) == set()


def test_refresh_stock_replaces_only_checked_copies_that_now_have_a_photo(monkeypatch):
    monkeypatch.setenv("IMG_CDN_BASE", "https://images.example")
    placeholder = b"stock" * 100
    portrait = b"portrait" * 100
    db = FakeDB()
    db.assets = [
        {"ref": f"S{i}", "sha256": s.hashlib.sha256(placeholder).hexdigest()}
        for i in range(s.PLACEHOLDER_COPIES)
    ]
    fetch = fake_fetch({
        "https://images.example/players/org/S0.png": portrait,
        "https://images.example/players/org/S1.png": placeholder,
        "https://images.example/players/org/R1.png": portrait,
    })

    assert s.refresh_stock(BASE, "service-key", ["S0", "S0", "S1", "S2", "R1"], http=db, fetch=fetch) == 1
    assert db.objects == {"players/S0.png": (portrait, "image/webp")}
    assert [row["ref"] for row in db.tables["assets"]] == ["S0"]


def test_sync_keeps_identity_but_omits_newly_copied_stock_avatar(tmp_path, monkeypatch):
    monkeypatch.setenv("IMG_CDN_BASE", "https://images.example")
    photos = write_photos(tmp_path)
    db = FakeDB()
    placeholder = b"stock" * 100
    db.assets = [
        {"kind": "player", "ref": f"S{i}", "sha256": s.hashlib.sha256(placeholder).hexdigest()}
        for i in range(s.PLACEHOLDER_COPIES)
    ]
    fetch = fake_fetch({"https://images.example/players/org/AAA.png": placeholder})
    index = tmp_path / "index.json"
    index.write_text(json.dumps({"players": [["AAA", "checked player", "1"]]}))

    s.sync(photos, str(index), BASE, "service-key", pause=0, http=db, fetch=fetch)

    assert json.loads(open(photos).read())["p"] == {"2": "c:BBB", "3": "w:Some.jpg"}
    assert db.tables["crex_players"] == [{"crex_id": "AAA", "name": "checked player", "cricsheet_id": "1"}]


def _maps(tmp_path, players, teams=(("O", "india", "india"),)):
    idx = tmp_path / "maps.json"
    idx.write_text(json.dumps({"players": players, "teams": [list(t) for t in teams]}))
    return str(idx)


class Upserting(FakeDB):
    """The id maps as tables: a posted row replaces the one with its id, and every posted row is counted."""

    written = 0

    def __call__(self, method, url, key, data=None, headers=None, timeout=60):
        if method == "POST" and "/rest/v1/crex_" in url:
            table, rows = url.rsplit("/", 1)[1], json.loads(data)
            held = {r["crex_id"]: r for r in self.tables.get(table, [])}
            held.update({r["crex_id"]: r for r in rows})
            self.tables[table] = [held[k] for k in sorted(held)]
            self.written += len(rows)
            return 201, "", b""
        return super().__call__(method, url, key, data, headers, timeout)


def test_an_unchanged_id_map_is_not_written_again(tmp_path):
    photos, db = write_photos(tmp_path), Upserting()
    players = [[f"I{i:05d}", f"player {i}", None] for i in range(2300)]  # more than two pages

    def run():
        return s.sync(photos, _maps(tmp_path, players), BASE, "service-key", limit=0, pause=0, http=db, fetch=fake_fetch({}))

    assert run()["crex_players_written"] == 2300
    db.written = 0
    stats = run()
    assert (stats["crex_players_written"], stats["crex_teams_written"], db.written) == (0, 0, 0)
    players[1500][1] = "renamed"
    players[2000][2] = "4ae1755b"  # now matched to our data
    players.append(["NEW", "someone new", None])
    assert run()["crex_players_written"] == 3 and db.written == 3
    assert {r["crex_id"]: r for r in db.tables["crex_players"]}["I02000"]["cricsheet_id"] == "4ae1755b"


def test_an_unreadable_id_map_is_written_whole():
    rows = [{"crex_id": "A", "name": "a", "cricsheet_id": None}]

    def down(method, url, key, data=None, headers=None, timeout=60):
        raise s.urllib.error.URLError("unreachable")

    assert s.changed_rows(BASE, "service-key", "crex_players", rows, down) == rows


def test_a_compressed_answer_is_read(monkeypatch):
    class R:
        status, headers = 200, {"Content-Type": "application/json", "Content-Encoding": "gzip"}

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def read(self):
            return s.gzip.compress(b'[{"crex_id": "A"}]')

    seen = {}
    monkeypatch.setattr(s.urllib.request, "urlopen", lambda req, timeout=60: seen.update(dict(req.header_items())) or R())
    assert s._req("GET", BASE + "/rest/v1/crex_players", "sb_secret_abc")[2] == b'[{"crex_id": "A"}]'
    assert seen["Accept-encoding"] == "gzip"

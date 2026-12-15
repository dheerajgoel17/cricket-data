import asyncio

from value_bets.tips_tg_private import _channel_entity, _channel_peer


def test_private_channel_uses_entity_cached_by_dialog():
    class Client:
        async def get_entity(self, peer):
            raise AssertionError(f"unexpected lookup for {peer}")

    entity = object()
    dialogs = {-10012345: entity}
    assert _channel_peer("-10012345") == _channel_peer("12345") == -10012345
    assert asyncio.run(_channel_entity(Client(), "-10012345", dialogs)) is entity
    assert asyncio.run(_channel_entity(Client(), "12345", dialogs)) is entity


def test_private_channel_falls_back_to_direct_lookup():
    class Client:
        async def get_entity(self, peer):
            return peer

    assert asyncio.run(_channel_entity(Client(), "12345", {})) == -10012345


def test_protected_channel_reads_only_after_export_and_emits_public_key(monkeypatch):
    import sys
    from types import SimpleNamespace

    from value_bets import tips_tg_private as tg

    requests = []

    class Client:
        def __init__(self, *args):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def iter_dialogs(self):
            for dialog in ():
                yield dialog

        async def get_entity(self, peer):
            assert peer == -10012345
            return object()

        async def get_messages(self, entity, **kwargs):
            requests.append(kwargs)
            return [
                SimpleNamespace(id=16, message="Close", date=None, reply_to_msg_id=13),
                SimpleNamespace(id=15, message="Close", date=None, reply_to_msg_id=12),
                SimpleNamespace(id=14, message="Unlabelled pick", date=None),
                SimpleNamespace(id=13, message="🎾 Example win", date=None),
                SimpleNamespace(id=12, message="🏏 Example win", date=None),
                SimpleNamespace(id=11, message="🏏 Older cricket pick", date=None),
                SimpleNamespace(id=10, message="🏏 Export cutoff", date=None),
            ]

    monkeypatch.setitem(sys.modules, "telethon", SimpleNamespace(TelegramClient=Client, utils=None))
    monkeypatch.setitem(sys.modules, "telethon.sessions", SimpleNamespace(StringSession=str))
    for k in ("TIPS_TG_API_ID", "TIPS_TG_API_HASH", "TIPS_TG_SESSION"):
        monkeypatch.setenv(k, "1")
    key = "match_adda_plays"
    config = [{"tipster_key": key, "tg_channel": key, "name": "Match Adda | Plays"}]
    monkeypatch.delenv("TIPS_MATCH_ADDA_BINDING", raising=False)
    assert tg.fetch_private_channels(config, avatars=False) == []
    monkeypatch.setenv("TIPS_MATCH_ADDA_BINDING", "-10012345:10")
    assert tg.fetch_private_channels(config, audit=True, avatars=False) == []
    seen = []
    posts = tg.fetch_private_channels(config, {key: 11}, avatars=False, observed=seen)
    assert requests == [{"limit": 100, "min_id": 10}]
    assert [(p["channel"], p["id"], p["url"]) for p in posts] == [(key, 15, ""), (key, 12, "")]
    assert [(p["channel"], p["id"]) for p in seen] == [(key, 15), (key, 12), (key, 11)]


def test_private_reader_ocrs_when_caption_pick_still_needs_board_fields(monkeypatch):
    import sys
    from types import SimpleNamespace

    from value_bets import tips_tg_private as tg

    class Photo:
        pass

    class Client:
        def __init__(self, *args):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def iter_dialogs(self):
            for dialog in ():
                yield dialog

        async def get_entity(self, peer):
            return object()

        async def get_messages(self, entity, **kwargs):
            return [
                SimpleNamespace(
                    id=95, message="England vs Australia 🏏1U - Over 8.5 Sixes", date=None,
                    reply_to_msg_id=None, photo=Photo(), edit_date=None,
                ),
                SimpleNamespace(id=11, message="🏏 floor", date=None, reply_to_msg_id=None, photo=None, edit_date=None),
            ]

        async def download_media(self, msg, file=None):
            if file is not None and hasattr(file, "write"):
                file.write(b"img")
            return True

    async def fake_ocr(client, msg, *, psm=3, sink=None, preserve_lines=False):
        if sink is not None:
            sink.append(b"img")
        return "Ist innings - Australia total sixes Over 8.5 Under 8.5"

    monkeypatch.setitem(sys.modules, "telethon", SimpleNamespace(TelegramClient=Client, utils=None))
    monkeypatch.setitem(sys.modules, "telethon.sessions", SimpleNamespace(StringSession=str))
    for k in ("TIPS_TG_API_ID", "TIPS_TG_API_HASH", "TIPS_TG_SESSION"):
        monkeypatch.setenv(k, "1")
    monkeypatch.setenv("TIPS_MATCH_ADDA_BINDING", "-10012345:10")
    monkeypatch.setattr("value_bets.tips_ocr.ocr_telethon_message", fake_ocr)
    monkeypatch.setattr("value_bets.tips_ocr.board_odds_from_bytes", lambda data, line=None: {"over": 1.90, "under": 1.80})
    key = "match_adda_plays"
    config = [{"tipster_key": key, "tg_channel": key, "name": "Match Adda | Plays"}]
    [post] = tg.fetch_private_channels(config, {key: 11}, avatars=False)
    assert post["id"] == 95
    assert "Australia total sixes" in post["text"]
    assert "@ 1.9" in post["text"]


def test_private_reader_skips_ocr_when_caption_already_has_explicit_odds(monkeypatch):
    import sys
    from types import SimpleNamespace

    from value_bets import tips_tg_private as tg

    calls = []

    class Client:
        def __init__(self, *args):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def iter_dialogs(self):
            for dialog in ():
                yield dialog

        async def get_entity(self, peer):
            return object()

        async def get_messages(self, entity, **kwargs):
            return [
                SimpleNamespace(
                    id=22, message="WBBL 🏏1u - Sydney Sixers win - 1.86", date=None,
                    reply_to_msg_id=None, photo=object(), edit_date=None,
                ),
                SimpleNamespace(id=11, message="🏏 floor", date=None, reply_to_msg_id=None, photo=None, edit_date=None),
            ]

    async def fake_ocr(*args, **kwargs):
        calls.append(1)
        return "should not run"

    monkeypatch.setitem(sys.modules, "telethon", SimpleNamespace(TelegramClient=Client, utils=None))
    monkeypatch.setitem(sys.modules, "telethon.sessions", SimpleNamespace(StringSession=str))
    for k in ("TIPS_TG_API_ID", "TIPS_TG_API_HASH", "TIPS_TG_SESSION"):
        monkeypatch.setenv(k, "1")
    monkeypatch.setenv("TIPS_MATCH_ADDA_BINDING", "-10012345:10")
    monkeypatch.setattr("value_bets.tips_ocr.ocr_telethon_message", fake_ocr)
    key = "match_adda_plays"
    # "Sydney Sixers win - 1.86" may not parse as a tip; use a caption that does with explicit odds
    config = [{"tipster_key": key, "tg_channel": key, "name": "Match Adda | Plays"}]

    class Client2(Client):
        async def get_messages(self, entity, **kwargs):
            return [
                SimpleNamespace(
                    id=24, message="England vs Australia 🏏1u - Total Match Fours 46 Not @ 1.95", date=None,
                    reply_to_msg_id=None, photo=object(), edit_date=None,
                ),
                SimpleNamespace(id=11, message="🏏 floor", date=None, reply_to_msg_id=None, photo=None, edit_date=None),
            ]

    monkeypatch.setitem(sys.modules, "telethon", SimpleNamespace(TelegramClient=Client2, utils=None))
    [post] = tg.fetch_private_channels(config, {key: 11}, avatars=False)
    assert calls == []
    assert post["text"] == "England vs Australia 🏏1u - Total Match Fours 46 Not @ 1.95"

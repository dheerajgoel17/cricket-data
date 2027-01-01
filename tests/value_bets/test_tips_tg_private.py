import asyncio
from pathlib import Path

from value_bets.tips_tg_private import _channel_entity, _channel_peer


def test_a_pull_request_run_is_apart_from_the_live_poll_and_has_no_telegram_session():
    text = (Path(__file__).resolve().parents[2] / ".github/workflows/tips-poll.yml").read_text()
    group = next(line for line in text.splitlines() if line.startswith("  group: tips-poll"))
    assert "github.event_name == 'pull_request' && format('-pr-{0}', github.event.pull_request.number) ||" in group
    for name in ("TIPS_TG_API_ID", "TIPS_TG_API_HASH", "TIPS_TG_SESSION"):
        assert f"{name}: ${{{{ github.event_name != 'pull_request' && secrets.{name} || '' }}}}" in text
        assert text.count(f"secrets.{name}") == 1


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


def test_a_media_enabled_normal_poll_still_reads_the_forward_bound_channel(monkeypatch):
    """The normal poll calls media=True for reader images; that must not count as an audit/backfill skip."""

    import sys
    from types import SimpleNamespace

    from value_bets import tips_tg_private as tg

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
            assert kwargs == {"limit": 100, "min_id": 10}
            return [SimpleNamespace(id=12, message="🏏 Close", date=None),
                    SimpleNamespace(id=11, message="🏏 Old", date=None)]

    monkeypatch.setitem(sys.modules, "telethon", SimpleNamespace(TelegramClient=Client, utils=None))
    monkeypatch.setitem(sys.modules, "telethon.sessions", SimpleNamespace(StringSession=str))
    for k in ("TIPS_TG_API_ID", "TIPS_TG_API_HASH", "TIPS_TG_SESSION"):
        monkeypatch.setenv(k, "1")
    monkeypatch.setenv("TIPS_MATCH_ADDA_BINDING", "-10012345:10")
    key = "match_adda_plays"
    config = [{"tipster_key": key, "tg_channel": key, "name": "Match Adda | Plays"}]
    posts = tg.fetch_private_channels(config, {key: 11}, avatars=False, media=True)
    assert [(p["channel"], p["id"]) for p in posts] == [(key, 12)]
    assert tg.fetch_private_channels(config, {key: 11}, avatars=False, media=True, audit=True) == []

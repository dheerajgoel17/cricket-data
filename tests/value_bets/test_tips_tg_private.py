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

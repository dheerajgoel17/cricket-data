from value_bets.tips_poll import load_state, save_state


def test_the_committed_poll_state_never_holds_a_picture_link(tmp_path):
    path = tmp_path / "state.json"
    held = [{"id": "1", "kwargs": {"avatar": "https://example.test/a.jpg", "posted_at": "x"}}]
    save_state(path, {"held": held, "held_dropped": held})
    state = load_state(path)
    assert state["held"] == state["held_dropped"] == [{"id": "1", "kwargs": {"posted_at": "x"}}]

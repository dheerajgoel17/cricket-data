from value_bets.tips_repair import repair_patch

BASE = {"status": "push", "kind": "fancy", "side": "over", "line": 200.0, "result_value": 200, "parent_id": None,
        "text": "HH 20 Over Runs\n\n200 Yes ✅\n\nAvailable at the book"}


def test_whole_number_yes_line_is_reopened_at_the_half_point():
    assert repair_patch(BASE) == {"line": 199.5, "status": "open", "result_value": None, "pnl_u": None, "settled_at": None}
    no = {**BASE, "side": "under", "text": "HH 20 Over Runs 200 No", "status": "lost"}
    assert repair_patch(no)["line"] == 199.5


def test_only_the_half_point_shift_is_touched():
    assert repair_patch({**BASE, "line": 199.5}) is None                       # already right
    assert repair_patch({**BASE, "text": "HH 20 Over Runs Over 200"}) is None   # explicit Over keeps its line
    assert repair_patch({**BASE, "line": 213.0}) is None                       # differs by more than the half point
    assert repair_patch({**BASE, "status": "won", "result_value": None}) is None   # closed by a cash-out
    assert repair_patch({**BASE, "parent_id": "tg:x:1"}) is None
    assert repair_patch({**BASE, "side": "under"}) is None                    # side disagrees with the text

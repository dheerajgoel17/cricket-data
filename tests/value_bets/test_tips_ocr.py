

def test_board_prices_need_over_before_under_and_exactly_two_prices():
    from value_bets.tips_ocr import board_prices

    assert board_prices("Total Sixes Table All Over Under VEO 1.90 175 1.75") == {"over": 1.90, "under": 1.75}
    assert board_prices("Over Under 17.5 1.90 17.5 1.75") == {"over": 1.90, "under": 1.75}
    assert board_prices("Under Over 1.75 1.90") == {}  # order not as expected: do not guess
    assert board_prices("Over Under 1.90 1.75 2.10") == {}  # more than one market on the board
    assert board_prices("Over Under 175 175") == {}
    assert board_prices("") == {}


def test_a_screenshot_of_someone_elses_post_is_not_the_tipsters_bet():
    from value_bets.tips_ocr import quoted_post

    shot = ("be Arun Kumar 4 PRA @ArunKumarO9_ Backing Hyderabad 50 overs - 289 YES Trusting Tilak Varma. Let's see "
            "Available on FairWin247.pro | @FairWin_247 11:26 - 14 Dec 26 - 214 Views")
    assert quoted_post(shot, "")
    assert not quoted_post("@FairWin_247 Over Under 17.5 1.90 17.5 1.75", "")  # a board with the book's watermark
    assert not quoted_post("TC Edge @tc_edge Hyderabad 287 yes 11:26 - 14 Dec 26 - 214 Views", "", ("tc_edge",))  # his own post


def test_board_prices_are_placed_by_column_so_the_tipped_side_never_takes_the_other_sides_price():
    from value_bets.tips_ocr import located_prices

    def w(text, left, top):
        return {"text": text, "left": left, "top": top, "width": 40}

    # Kuwait fours: Over 1.87 sits under the Over column, Under 1.77 under the Under column, though OCR read the Under price first
    board = [w("Kuwait", 10, 5), w("Under", 300, 20), w("Over", 150, 20), w("19.5", 30, 60), w("1.77", 300, 62), w("1.87", 150, 61)]
    assert located_prices(board) == {"over": 1.87, "under": 1.77}
    assert located_prices([w("No", 150, 20), w("Yes", 300, 20), w("1.72", 150, 60), w("2.05", 300, 60)]) == {"over": 2.05, "under": 1.72}
    assert located_prices([w("Over", 150, 20), w("1.87", 150, 60), w("1.77", 300, 60)]) == {}  # one header: unsure
    assert located_prices([w("Over", 150, 20), w("Under", 300, 20), w("1.87", 150, 60), w("1.90", 150, 90), w("1.77", 300, 60)]) == {}  # two rows
    assert located_prices([w("Over", 150, 20), w("Under", 300, 20), w("1.20", 150, 60), w("1.30", 300, 60)]) == {}  # not one market's pair


def test_a_vision_reading_counts_only_for_the_tips_own_line_and_a_fair_pair():
    from value_bets.tips_ocr import checked_vision

    assert checked_vision({"line": 34.5, "over": 2.05, "under": 1.72}, 34.5) == {"over": 2.05, "under": 1.72}
    assert checked_vision({"line": 36.5, "over": 2.05, "under": 1.72}, 34.5) == {}
    assert checked_vision({"line": 34.5, "over": None, "under": 1.72}, 34.5) == {}
    assert checked_vision({"line": 34.5, "over": 1.30, "under": 1.30}, 34.5) == {}
    assert checked_vision("1.72", 34.5) == {}


def test_without_a_key_or_a_board_the_reader_keeps_the_default(monkeypatch):
    from value_bets import tips_ocr

    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(tips_ocr, "_public_photo", lambda url: b"img")
    monkeypatch.setattr(tips_ocr, "ocr_words", lambda data, **kw: [])
    assert tips_ocr.board_odds("https://example.invalid/b.jpg", 34.5) == {}
    monkeypatch.setenv("GEMINI_API_KEY", "k")
    monkeypatch.setattr(tips_ocr, "vision_prices", lambda data, line, **kw: {"over": 2.05, "under": 1.72})
    assert tips_ocr.board_odds("https://example.invalid/b.jpg", 34.5) == {"over": 2.05, "under": 1.72}

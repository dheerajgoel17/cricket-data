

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


def test_caption_needs_photo_when_odds_or_innings_are_missing():
    from value_bets import tips_ocr, tips_parse

    sixes = tips_parse.parse_tip_text("England vs Australia 1U - Over 8.5 Sixes")
    assert tips_ocr.caption_needs_photo_read(sixes, "England vs Australia 1U - Over 8.5 Sixes")
    priced = tips_parse.parse_tip_text("Total fours under 46.5 @ 1.91")
    assert not tips_ocr.caption_needs_photo_read(priced, "Total fours under 46.5 @ 1.91")
    runline = tips_parse.parse_tip_text("Lambi 323 Not 1.5 units\nINDvsUAE")
    assert runline and runline.get("market") == "runline"
    assert tips_ocr.caption_needs_photo_read(runline, "Lambi 323 Not 1.5 units\nINDvsUAE")


def test_fours_caption_vs_boundaries_board_is_a_conflict_not_a_merge():
    from value_bets import tips_ocr, tips_parse

    caption = "New Zealand vs India 1u - Total Match Fours 63 YES"
    ocr = "Total Match Boundaries Adv 60 63"
    assert tips_ocr.caption_image_market_conflict(caption, ocr)
    pick = tips_parse.parse_tip_text(caption)
    assert tips_ocr.enrich_caption_from_photo(caption, pick, ocr) == caption


def test_screenshot_fills_first_innings_sixes_and_board_odds(monkeypatch):
    from value_bets import tips_ocr, tips_parse

    caption = "England vs Australia 1U - Over 8.5 Sixes"
    ocr = "Ist innings - Australia total sixes Over 8.5 Under 8.5"
    pick = tips_parse.parse_tip_text(caption)
    monkeypatch.setattr(tips_ocr, "board_odds_from_bytes", lambda data, line=None: {"over": 1.90, "under": 1.80})
    text = tips_ocr.enrich_caption_from_photo(caption, pick, ocr, image_bytes=b"img")
    after = tips_parse.parse_tip_text(text)
    assert (after.get("market"), after.get("team"), after.get("inn"), after.get("side"), after.get("line"), after.get("odds")) == (
        "team_total_sixes", "Australia", 1, "over", 8.5, 1.9,
    )


def test_enrichment_never_takes_back_column_for_a_lay(monkeypatch):
    from value_bets import tips_ocr, tips_parse

    caption = "Laying Dubai 1.75 with 5 points"
    pick = tips_parse.parse_tip_text(caption)
    monkeypatch.setattr(tips_ocr, "board_odds_from_bytes", lambda data, line=None: {"over": 2.25, "under": 1.65})
    assert "2.25" not in tips_ocr.enrich_caption_from_photo(caption, pick, "Over Under 2.25 1.65", image_bytes=b"img")


def test_match_adda_pipe_and_win_dash_odds_are_explicit():
    from value_bets.tips_parse import _extract_odds, parse_tip_text

    assert _extract_odds("Srilanka W over 207 | 2.00") == 2.0
    assert _extract_odds("Sydney Sixers win - 1.86") == 1.86
    pick = parse_tip_text("Australia W vs Srilanka W 1u – Srilanka W over 207 | 2.00")
    assert pick and pick.get("odds") == 2.0

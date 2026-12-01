

def test_board_prices_need_over_before_under_and_exactly_two_prices():
    from value_bets.tips_ocr import board_prices

    assert board_prices("Total Sixes Table All Over Under VEO 1.90 175 1.75") == {"over": 1.90, "under": 1.75}
    assert board_prices("Over Under 17.5 1.90 17.5 1.75") == {"over": 1.90, "under": 1.75}
    assert board_prices("Under Over 1.75 1.90") == {}  # order not as expected: do not guess
    assert board_prices("Over Under 1.90 1.75 2.10") == {}  # more than one market on the board
    assert board_prices("Over Under 175 175") == {}
    assert board_prices("") == {}

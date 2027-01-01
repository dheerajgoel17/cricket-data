from value_bets.tips_parse import (
    classify_tip_intent,
    parse_odds_words,
    parse_tip_text,
    tip_id_telegram,
    tip_id_twitter,
)
from value_bets.tips_settle import tip_pnl_u


def test_a_team_over_runs_line_is_a_team_total_not_an_empty_prop():
    pick = parse_tip_text("Eng over 438 Runs | 2.00")
    assert pick and pick["intent"] == "tip"
    assert (pick["kind"], pick["market"], pick["team"], pick["side"], pick["line"]) == ("fancy", "team_total_runs", "Eng", "over", 438.0)


def test_team_dismissals_is_a_team_market_and_a_season_is_not_a_stake():
    text = "Adelaide strickers dismissals over 5.5 \n\nBbl bet 2026 \n\nAdelaide vs thunder match \n\nAvailable on stakeline.games sportsbook\n\nLive bet"
    pick = parse_tip_text(text)
    assert (pick["kind"], pick["market"], pick["side"], pick["line"], pick["units"]) == ("fancy", "team_dismissals", "over", 5.5, 1.0)


def test_plural_unders_is_a_team_total_line_and_split_units_are_half_each():
    text = ("SL W v AUS W 2nd ODI\n\n#PreMatch\n\nAUS W Total Fours\n\n36 Yes ✅️\n\nAUS W 50 Over Runs\n\n336 Not 🔻\n\n"
            "5 Units evenly for both. We are atleast winning one if not two\n\nBoth picks valid only if AUS W Bats First")
    pick = parse_tip_text(text)
    assert (pick["kind"], pick["market"], pick["team"], pick["side"], pick["line"]) == ("fancy", "team_total_fours_bf", "AUS W", "over", 35.5)
    assert pick["units"] == 2.5 and pick["odds"] == 2.0  # the "5 Units" after the blank "Available at" is not odds
    aus = parse_tip_text("AUS women 340.5 UNDERS @ 1.87 Take it in sportsbook. Can't see them getting near this total #AUSWvsSLW")
    assert (aus["kind"], aus["market"], aus["team"], aus["side"], aus["line"]) == ("fancy", "team_total_runs", "AUS women", "under", 340.5)


def test_prop_and_ids():
    p = parse_tip_text("Virat Kohli Over 24.5 runs @ 1.85")
    assert p["kind"] == "prop"
    assert p["units"] == 1
    assert p["action"] == "back"
    assert p["intent"] == "tip"
    assert tip_id_telegram("c", 1) == "tg:c:1"
    assert tip_id_twitter(9) == "x:9"
    assert parse_tip_text("Kohli u 30.5")["odds"] == 1.85


def test_lay_units_liability():
    p = parse_tip_text("Lay 5 units Kohli Over 24.5 runs at one point fifty")
    assert p["action"] == "lay"
    assert p["units"] == 5
    assert p["liability_u"] == 5
    assert p["odds"] == 1.5
    assert parse_odds_words("one point fifty") == 1.5


def test_commentary_not_tip():
    p = parse_tip_text("Won personally today lads")
    assert p["intent"] == "commentary"
    assert classify_tip_intent("Won personally", None) == "commentary"
    assert parse_tip_text("good luck") is None


def test_tip_pnl_back_lay():
    assert tip_pnl_u("won", 1.9) == 0.9
    assert tip_pnl_u("lost", 1.9) == -1.0
    assert tip_pnl_u("won", 1.5, action="lay", units=5) == 10.0
    assert tip_pnl_u("lost", 1.5, action="lay", units=5) == -5.0


def test_priced_cashout_and_recaps():
    from value_bets.tips_parse import cashout_odds

    assert cashout_odds("Green out at 1.34") == 1.34
    assert cashout_odds("Green out at one point thirty four") == 1.34
    assert cashout_odds("Square off at 1.34") == 1.34
    assert cashout_odds("Book loss at 1.34") == 1.34
    assert cashout_odds("Don't green out at 1.34") is None
    assert cashout_odds("Green out at 1.34 or 1.35") is None
    assert cashout_odds("Green out at 1.34 for 50%") is None
    assert cashout_odds("Cash-out now @ 1.34") == 1.34
    assert cashout_odds("Book profit both sides at 1.34") == 1.34
    assert cashout_odds("If the odds get there, green out at 1.34") is None
    assert cashout_odds("Green out half at 1.34") is None
    assert parse_tip_text("Another win: North Stars over 175.5")["intent"] == "result_update"
    assert parse_tip_text("Laid North Stars over 175.5 with 5u at 1.30")["action"] == "lay"



def test_partial_position_changes_are_not_full_closes():
    from value_bets.tips_parse import cashout_odds, is_position_update

    for text in ("Book half at 1.34", "Reduce the liability", "Add 2u at 1.50"):
        assert is_position_update(text)
        assert cashout_odds(text) is None


def test_labelled_fancy_markets_keep_team_and_scope():
    total = parse_tip_text("North Stars Total Fours: Over 10.5")
    assert (total["team"], total["market"], total["line"]) == ("North Stars", "team_total_fours", 10.5)
    session = parse_tip_text("North Stars 6 overs runs – Under 42.5")
    assert (session["team"], session["market"], session["side"]) == ("North Stars", "overs_6", "under")


def test_telegram_exchange_side_follows_labelled_line():
    yes = parse_tip_text("ADKR 20 Over Runs\n\n213 Yes ✅\n\nAvailable at the exchange\n#ADKRvSW")
    assert (yes["intent"], yes["team"], yes["market"], yes["side"], yes["line"]) == (
        "tip", "ADKR", "overs_20", "over", 212.5,
    )
    no = parse_tip_text("PAK A total fours 20 Not")
    assert (no["team"], no["market"], no["side"], no["line"]) == ("PAK A", "team_total_fours", "under", 19.5)
    # Yes at N wins on N or more (over N-0.5); No at N wins on N-1 or fewer (under N-0.5). Over/Under keep their line.
    for wording, side, line in (("Yes 213", "over", 212.5), ("No 213", "under", 212.5), ("213 Yes", "over", 212.5),
                                ("213 Not", "under", 212.5), ("213 Over", "over", 213), ("213 Under", "under", 213),
                                ("Over 212.5", "over", 212.5)):
        pick = parse_tip_text(f"ADKR 20 Over Runs {wording}")
        assert (pick["side"], pick["line"]) == (side, line), wording


def test_real_channel_shapes_innings_totals_and_to_score():
    got = parse_tip_text("SA 1st Inns Runs\n\nUnder 442.5 🔻\n\nAvailable at the book\n\n#SAvBAN")
    assert (got["team"], got["market"], got["inn"], got["side"], got["line"]) == ("SA", "team_total_runs", 1, "under", 442.5)
    got = parse_tip_text("IND 1st Inns Runs\n\n579 Yes ✅\n\nAvailable at the book\n\n#NZvIND")
    assert (got["team"], got["market"], got["inn"], got["side"], got["line"]) == ("IND", "team_total_runs", 1, "over", 578.5)
    got = parse_tip_text("Backed NZ to Score 309 Yes in 50 Overs ✅")
    assert (got["team"], got["market"], got["side"], got["line"], got["intent"]) == ("NZ", "overs_50", "over", 308.5, "tip")


def test_total_match_boundaries_parse_and_clean_match_names():
    got = parse_tip_text("NZ v IND 5th ODI\n\n#PreMatch\n\nTotal Match Boundaries\n\n63 Yes ✅\n\nAvailable at the book\n\nThreats: Siraj")
    assert (got["kind"], got["market"], got["side"], got["line"], got["team"]) == ("fancy", "match_total_boundaries", "over", 62.5, "")
    assert (got["match_a"], got["match_b"]) == ("NZ", "IND")
    got = parse_tip_text("SS W v MS W #PreMatch Total Match Fours Under 30.5")
    assert (got["market"], got["side"], got["line"]) == ("match_total_fours", "under", 30.5)


def test_impact_overs_market():
    got = parse_tip_text("SS W v MS W\n\n#PreMatch\n\nTotal Match Impact Overs\n\n13 Yes ✅\n\nAvailable at the book")
    assert (got["market"], got["side"], got["line"], got["match_a"], got["match_b"]) == ("match_total_impact_overs", "over", 12.5, "SS W", "MS W")


def test_match_winner_and_draw_back_lay():
    got = parse_tip_text("AUS Backed @ 2.1\n\nAvailable at the book")
    assert (got["kind"], got["market"], got["team"], got["side"], got["line"], got["action"], got["odds"]) == (
        "fancy", "match_winner", "AUS", "over", 0.5, "back", 2.1)
    got = parse_tip_text("Draw Laid @ 2.4\n\n#NZvIND")
    assert (got["market"], got["team"], got["side"], got["action"], got["odds"]) == ("match_draw", "", "under", "lay", 2.4)
    got = parse_tip_text("Netherlands W backed @ Evens #NEDvSCO")
    assert (got["team"], got["odds"], got["action"]) == ("Netherlands W", 2.0, "back")
    assert parse_tip_text("Draw backed again @ 8.6")["odds"] == 8.6
    assert parse_tip_text("Backed NZ to Score 309 Yes in 50 Overs ✅")["market"] == "overs_50"  # still a fancy line


def test_exchange_yes_no_are_half_point_lines_so_equal_never_pushes():
    yes = parse_tip_text("HH 20 Over Runs\n\n200 Yes ✅")
    no = parse_tip_text("HH 20 Over Runs\n\n200 No")
    assert (yes["side"], yes["line"]) == ("over", 199.5)    # 200 or more wins
    assert (no["side"], no["line"]) == ("under", 199.5)     # 199 or fewer wins


def test_not_over_is_not_a_betting_side():
    assert parse_tip_text("ADKR 20 Over Runs Not over 213") is None


def test_valuebets_post_shapes_and_amount_units():
    got = parse_tip_text("ILT20 | ADKR vs GG | 8 PM  ✴️Total Fours: Under 25 | 1 Unit / ₹10,000  • Dubai is a good ground")
    assert (got["market"], got["side"], got["line"], got["units"], got["match_a"], got["match_b"]) == (
        "match_total_fours", "under", 25.0, 1.0, "ADKR", "GG")
    got = parse_tip_text("🌟 Total match fours 24 Not 1.25 unit / 12,500\n\nDubai Capitals 🆚 Gulf Giants")
    assert (got["side"], got["line"], got["units"], got["match_a"], got["match_b"]) == ("under", 23.5, 1.25, "Dubai Capitals", "Gulf Giants")
    got = parse_tip_text("✴️ PAK A total fours 20 Not 1.25 units")
    assert (got["team"], got["market"], got["side"], got["line"], got["units"]) == ("PAK A", "team_total_fours", "under", 19.5, 1.25)
    # 1 unit is 10,000: an amount alone sets the stake
    assert parse_tip_text("✴️ AUS 6 over runs 48 Yes ₹12,500")["units"] == 1.25
    assert parse_tip_text("AUS 6 over runs 48 Yes stake 25000")["units"] == 2.5
    assert parse_tip_text("AUS 6 over runs 48 Yes 15,000/-")["units"] == 1.5
    assert parse_tip_text("AUS 6 over runs 48 Yes")["units"] == 1.0
    got = parse_tip_text("T20I | AUS vs ENG | 1:45 PM ✴️ Highest Pship balls 47 Not | 1.5 units / 15,000")
    assert (got["market"], got["side"], got["line"], got["units"]) == ("match_total_pship_balls", "under", 46.5, 1.5)
    assert (parse_tip_text("Won ✅🏆 Show some love via reactions") or {}).get("intent") != "tip"


def test_personal_receipt_is_not_a_second_announced_pick():
    from value_bets.tips_poll import _payload

    def payload(text):
        return _payload({"tipster_key": "edge"}, source="telegram", ext_id="tg:test:1", text=text,
                        posted_at="2026-11-07T16:04:37Z", parent_id="tg:test:0")

    original = payload("WP Total Fours\nOver 11.5 ✅\n#CSAT20")
    assert original["pick"]["line"] == 11.5
    slip = "Western Province v Lions Ist Innings - Western Province Total Fours Over 11.5 Over 11.5 20 Over Run Wp Stakes 18655 1943"
    assert payload(slip) is None
    assert payload("Green out at 1.34")["parent_id"] == "tg:test:0"


def test_highest_over_and_bowler_runs_headers():
    pick = parse_tip_text("Total in the highest scoring over 19 Not 1.5 unit/15,000\n\n• Bet Available at: http://zircon7.com\n\nNZ🆚IND")
    assert (pick["market"], pick["side"], pick["line"], pick["units"], pick["match_a"], pick["match_b"]) == ("match_total_highest_over", "under", 18.5, 1.5, "NZ", "IND")
    bowler = parse_tip_text("AUS v ENG 1st T20I\n\n#PreMatch\n\nMost Runs Given By A Bowler\n\n48 Not 🔻\n\nAvailable at Tnbook777.com")
    assert (bowler["market"], bowler["side"], bowler["line"], bowler["match_a"]) == ("match_total_bowler_runs", "under", 47.5, "AUS")


def test_hashtag_and_urls_cannot_supply_decimal_odds():
    from value_bets.tips_parse import _extract_odds

    for post in ("WP Total Fours\nOver 11.5 ✅\n#CSAT20", "Eastern Storm Total Fours Over 10.5 #CSAT20"):
        assert parse_tip_text(post)["odds"] == 1.85
        assert _extract_odds(post) is None
    assert _extract_odds("North Stars Over 10.5 #Odds20 https://example.invalid/@99 Odds:1.90") == 1.9
    assert _extract_odds("North Stars Over 10.5 at 2") == 2


def test_combined_post_keeps_existing_fours_id_and_bat_first_team_lines():
    from value_bets.tips_poll import _announced_rows

    text = ("PREMATCH BETS FOR SIXERSvsHOBART\n● SIXERS 156.5 YES\n● HOBART 158 YES\n"
            "● TOTAL MATCH RUNS 305.5 YES\n● TOTAL FOURS 33.5 YES\nAll with HALF STAKES")
    rows = _announced_rows({"tipster_key": "e"}, ext_id="tg:e:1", text=text, source="telegram",
                           posted_at="2026-11-01T05:24:00Z")
    assert [(row["id"], row["pick"]["market"], row["units"]) for row in rows] == [
        ("tg:e:1", "match_total_fours", 0.5), ("tg:e:1#2", "team_total_runs_bf", 0.5),
        ("tg:e:1#3", "team_total_runs_bf", 0.5), ("tg:e:1#4", "match_total_runs", 0.5),
    ]
    assert parse_tip_text("Hobart Team Runs 158 Yes")["market"] == "team_total_runs"


def test_lambi_runline_and_first_innings_market():
    named = parse_tip_text("India Lambi 471 Not | 1.5 Units\nNZvIND Test")
    assert (named["team"], named["market"], named["line"]) == ("India", "team_total_runs", 470.5)
    assert parse_tip_text("Lambi 323 Not\nINDvsUAE")["market"] == "runline"
    first = parse_tip_text("First Innings Total 305 | Not 1.5 Units\nNZvsIND")
    assert (first["market"], first["line"], first["match_a"], first["match_b"]) == ("first_innings_runs", 304.5, "NZ", "IND")


def test_explicit_multiline_announcements_and_value_bets_variants():
    pp = parse_tip_text("PREMATCH BETA FOR PERTHvsTHUNDERS:-\n\n● Chloe Ainsworth PP 20.5 YES\nHALF STAKE")
    assert (pp["stat"], pp["player_name"], pp["line"], pp["units"], pp["match_a"]) == ("points", "Chloe Ainsworth", 20.5, 0.5, "PERTH")
    over = parse_tip_text("PREMATCH BET FOR SIXERSvsSTARS:-\n\n● HIGHEST RUN IN AN OVER 18 NOT\n\nWon in 7 out of last 9 games.")
    assert (over["intent"], over["market"], over["side"], over["line"]) == ("tip", "match_total_highest_over", "under", 17.5)
    youth = parse_tip_text("IND U19 Lambi 297 Not 1.5 units\nINDvsUAE U19 Live")
    assert (youth["market"], youth["team"], youth["line"]) == ("team_total_runs", "IND U19", 296.5)
    session = parse_tip_text("India 10 over total 46 Not 1 unit/10,000\nNZvsIND Live")
    assert (session["market"], session["team"], session["line"]) == ("overs_10", "India", 45.5)
    assert parse_tip_text("Total match fours 48 Not 1.7 units\nBatting won't be easy.")["intent"] == "tip"
    assert parse_tip_text("Total match fours 48 Not 1.7 units\nLost by one.")["intent"] == "result_update"


def test_stakes_before_commentary_number_does_not_read_like_receipt():
    tip = parse_tip_text("Haryana laid at 1.55\n1.5 stakes\n\n6 over 71 is a joke here.")
    assert (tip["intent"], tip["odds"], tip["units"]) == ("tip", 1.55, 1.5)


def test_redding_out_is_a_quoted_exit():
    from value_bets.tips_parse import cashout_odds

    assert cashout_odds("Redding out at 1.10 Lions") == 1.10


def test_most_dot_balls_market_from_value_bets():
    pick = parse_tip_text("✴️ Most dot balls by a bowler 12 Not 1.5 unit/15,000\n\nNZvIND")
    assert (pick["market"], pick["line"], pick["side"], pick["units"]) == ("match_total_bowler_dots", 11.5, "under", 1.5)
    assert (pick["match_a"], pick["match_b"]) == ("NZ", "IND")


def test_conditional_entries_do_not_produce_tips():
    from value_bets.tips_parse import classify_tip_intent

    text = "Will lay again at 315 - 320"
    assert parse_tip_text(text) is None
    assert classify_tip_intent(text, {"kind": "fancy", "side": "under", "line": 0.5}) == "commentary"
    assert parse_tip_text("Adelaide laid again @ 1.30")["intent"] == "tip"


def test_verb_first_match_lays_and_hedge_captions():
    from value_bets.tips_parse import cashout_odds, is_position_update

    first = parse_tip_text("Laying Renegades 1.46 with 5 points")
    again = parse_tip_text("Laid Renegades again at 1.38 with 2 points")
    assert (first["market"], first["team"], first["action"], first["odds"], first["units"]) == (
        "match_winner", "Renegades", "lay", 1.46, 5,
    )
    assert (again["action"], again["odds"], again["units"]) == ("lay", 1.38, 2)
    assert is_position_update("Green out Stars 1.28")
    # The side is named before its price: the exit is priced, and closes the trade only when that side is the trade's opponent.
    assert cashout_odds("Green out Stars 1.28") == 1.28
    assert cashout_odds("Green out Stars 1.28 or 1.25") is None
    assert not is_position_update("Will look to green @ 1.35")
    assert cashout_odds("Will look to green @ 1.35") is None
    assert is_position_update("All liability off at 1.28")
    assert cashout_odds("All liability off at 1.28") is None


def test_total_match_overs_market():
    got = parse_tip_text("SA v BAN 1st Test\n\n#PreMatch\n\nTotal Match Overs\n\n315 Not 🔻\n\nAvailable at the book")
    assert (got["intent"], got["market"], got["side"], got["line"], got["match_a"], got["match_b"]) == ("tip", "match_total_overs", "under", 314.5, "SA", "BAN")
    assert parse_tip_text("Total Match Overs 315 Yes")["side"] == "over"


def test_draw_in_a_test_is_the_draw_market():
    got = parse_tip_text("Backing Draw in Bangladesh test at 5 with 5 points")
    assert (got["market"], got["side"], got["odds"], got["units"], got["team"]) == ("match_draw", "over", 5.0, 5.0, "")


def test_prematch_header_team_market_bat_first_and_six_hitters():
    got = parse_tip_text("PAK v SL\n\n#PreMatch\n\nSL 1st Inns 10 Over Runs\n\nOver 28.5 ✅️ \n\nAvailable at the book")
    assert (got["team"], got["market"], got["inn"], got["side"], got["line"], got["match_a"], got["match_b"]) == ("SL", "overs_10", 1, "over", 28.5, "PAK", "SL")
    got = parse_tip_text("PS W v ST W\n\n#PreMatch\n\nPS W 20 Over Runs\n\n158 Not 🔻 (Valid only if PS W Bats First)\n\nAvailable at the book")
    assert (got["market"], got["side"], got["line"]) == ("overs_20_bf", "under", 157.5)
    got = parse_tip_text("SS W v HH W #Pick2\n\n#PreMatch\n\nTotal Match Six Hitters\n\n4 Yes ✅️\n\nAvailable at the book")
    assert (got["market"], got["side"], got["line"]) == ("match_total_six_hitters", "over", 3.5)
    assert parse_tip_text("Bangladesh U19 over 241 backed with 5 points")["team"] == "Bangladesh U19"


def test_fall_of_wicket_runs_market():
    got = parse_tip_text("ENG Fall of 4 wicket Runs\n\n115 Not 🔻\n\nAvailable at the book\n\n#AUSvENG")
    assert (got["team"], got["market"], got["side"], got["line"]) == ("ENG", "fow_4", "under", 114.5)


def test_team_stat_lines_first_innings_side_first_and_dismissals():
    got = parse_tip_text("West Indies a fours under 22.5 Live bet England lion vs wi a Don’t go high with this one")
    assert (got["market"], got["team"], got["side"], got["line"], got["match_a"], got["match_b"]) == ("team_total_fours", "West Indies a", "under", 22.5, "England lion", "wi a")
    assert parse_tip_text("Pakistan sixes over 6.5")["market"] == "team_total_sixes"
    assert parse_tip_text("Sam Curran fours over 1.5")["kind"] == "prop"  # a line no team reaches stays a player prop
    got = parse_tip_text("Same bet Total fours under 54.5 Australia vs England 54.5 line very high")
    assert (got["market"], got["line"]) == ("match_total_fours", 54.5)
    got = parse_tip_text("First innings total under 293.5 Australia vs England Tough pitch")
    assert (got["market"], got["side"], got["line"], got["match_a"], got["match_b"]) == ("first_innings_runs", "under", 293.5, "Australia", "England")
    assert parse_tip_text("Total dismissals OVER 13.5 England vs Australia Play within your limit")["market"] == "match_total_dismissals"


def test_a_line_followed_by_the_word_stake_is_not_the_stake_size():
    got = parse_tip_text("Dubai capitals forus under 11.5 Stake less Taking risk here Live ilt20 match")
    assert (got["market"], got["line"], got["units"]) == ("team_total_fours", 11.5, 0.5)  # "stake less" is half a unit; 11.5 stays the line


def test_fall_of_first_n_wickets_with_a_stated_price():
    got = parse_tip_text("Adelaide Fall Of 1st 4 Wickets Over 119.5 @ 1.90 🏏\n\nPredict On")
    assert (got["team"], got["market"], got["side"], got["line"], got["odds"]) == ("Adelaide", "fow_4", "over", 119.5, 1.9)


def test_default_odds_whole_yes_no_line_is_even_money():
    from value_bets.tips_parse import parse_tip_text
    assert parse_tip_text("ABU DHABI 143 YES\nHALF STAKE")["odds"] == 2.0
    assert parse_tip_text("ENG 20 Over Runs 166 Not 🔻")["odds"] == 2.0
    assert parse_tip_text("Total fours under 25.5")["odds"] == 1.85
    assert parse_tip_text("Total match fours 48 Not 1.7 units / 17,000")["odds"] == 2.0
    assert parse_tip_text("ABU DHABI 143 YES @ 1.95") is None or parse_tip_text("ABU DHABI 143 YES @ 1.95")["odds"] == 1.95


def test_exit_price_survives_hedging_chatter_below_it():
    from value_bets import tips_parse

    assert tips_parse.cashout_odds("EXITED AT 1.37 SA A\n\nWill see later.\n\nOne wkt here could fuck us up") == 1.37
    assert tips_parse.cashout_odds("Green out at 1.34 if it gets there") is None
    assert tips_parse.parse_tip_text("AFRICA A LAID AT 1.43\n2 STAKEA")["units"] == 2


def test_profit_shift_is_its_own_post_kind():
    from value_bets import tips_parse

    assert tips_parse.is_profit_shift("Shifted all profits on ENG A at 2.4\n\nZero liability")
    assert not tips_parse.is_profit_shift("Shifted all profits")
    assert not tips_parse.is_position_update("Shifted all profits on ENG A at 2.4")


def test_one_tweet_with_two_plays_becomes_two_plays_with_their_own_words_and_prices():
    from value_bets.tips_parse import announced_bundle

    text = "Bangladesh Over 233.5 @ Evens 🏏\n\nAlso Hridoy To Score Over 27.5 @ 1.90\n\n#SAvAUS"
    picks = announced_bundle(text)
    assert len(picks) == 2
    team, player = picks
    assert (team["side"], team["line"], team["odds"], team["line_text"]) == ("over", 233.5, 2.0, "Bangladesh Over 233.5 @ Evens 🏏")
    assert (player["kind"], player["stat"], player["line"], player["odds"]) == ("prop", "runs", 27.5, 1.9) and player["player_name"].startswith("Hridoy")
    assert player["line_text"] == "Hridoy To Score Over 27.5 @ 1.90"
    assert announced_bundle("Bangladesh Over 233.5 @ Evens 🏏\n\n#SAvAUS") == []                      # one play stays one play
    assert announced_bundle("Bangladesh Over 233.5 @ Evens\n\nAlso very good conditions here") == []    # the second line is not a play


def test_a_reaction_with_a_result_mark_that_repeats_a_pick_is_not_a_new_play():
    from value_bets.tips_parse import classify_tip_intent, is_recap_post, parse_tip_text

    for text in ("Winner From Adelaide 😍✅🏆\n\n#WBBL\n\nAdelaide Fall Of 1st 4 Wickets Over 119.5 @ 1.90 🏏 Predict On",
                 "Horrible ❌\n\nTim David Over 23.5 @ 1.90 🏏 #AUSvENG"):
        assert is_recap_post(text)
        assert classify_tip_intent(text, parse_tip_text(text.split("\n")[-1])) == "result_update"
    assert not is_recap_post("Tim David Over 23.5 @ 1.90 🏏 #AUSvENG")
    assert not is_recap_post("Team A Over 150.5 yes ✅\n\nGood conditions")  # the mark is on a play line (it has a number)


def test_celebration_wording_without_a_result_mark_still_reads_as_a_recap():
    from value_bets.tips_parse import classify_tip_intent, is_recap_post, parse_tip_text

    for text in ("You Beauty 🦋💚\n\nTC Fam absolutely Feasted 💯\n\nDelhi 20 Over Runs 218 Yes ✅️ Available at https://FairWin247.pro #SMAT",
                 "Streak Broken\n\nThought this will cruise too. Disappointed\n\nGG 20 Over Runs 181 Yes ✅️ Available at https://FairWin247.pro #ILT20"):
        assert not is_recap_post(text)  # no tick/cross/trophy on the lead line
        assert classify_tip_intent(text, parse_tip_text(text)) == "result_update"


def test_performance_line_below_fixture_is_a_points_pick_and_quoted_recap_is_not_a_new_pick():
    from value_bets.tips_parse import parse_tip_text

    text = "TODAY MATCH\n\nAUS VS ENG\n\nSAM CURRAN PERFORMANCE OVER 36.5\n\n#AUSvENG"
    pick = parse_tip_text(text)
    assert (pick["player_name"], pick["stat"], pick["line"], pick["intent"]) == ("SAM CURRAN", "points", 36.5, "tip")
    assert parse_tip_text("N H SHANTO PLAYER PERFORMANCE OVER 25.5")["stat"] == "points"
    assert parse_tip_text(f"DONE & DUSTED 🎯\n\n{text}")["intent"] == "result_update"


def test_fixture_header_line_is_read_alone_and_a_session_line_can_lead():
    got = parse_tip_text("TOMMOROW MATCH\nAUS VS ENG\n\nSAM CURRUN PERFORMANCE OVER 36.5\n\nTake Your Bet on\nZircon7.com")
    assert (got["match_a"], got["match_b"], got["player_name"], got["line"]) == ("AUS", "ENG", "SAM CURRUN", 36.5)
    got = parse_tip_text("AUS VS ENG\n\n6 OVER AUS 60 RUNS YES KARO\n\nTake Your Bet on\nZircon7.com")
    assert (got["team"], got["market"], got["side"], got["line"], got["match_a"], got["match_b"]) == ("AUS", "overs_6", "over", 59.5, "AUS", "ENG")
    assert parse_tip_text("6 Over 44 YES\n\nHALF STAKE\n\nhttp://zircon7.com") is None  # no team named: nothing to grade it on
    assert parse_tip_text("6 over runs 45 yes") is None  # "runs" is not a team


def test_chatter_above_the_pick_is_not_part_of_the_side():
    """A line of chatter over the pick ("Loss", "Things gone Mayhem") used to become the team, so the play never linked to its match."""
    got = parse_tip_text("Loss\n\nBAN 10 Over Runs 66 Yes ✅️\n\nAvailable at https://example.com")
    assert (got["team"], got["market"], got["line"]) == ("BAN", "overs_10", 65.5)
    got = parse_tip_text("Things gone Mayhem\n\nApologies\n\nENG Fall of 4 wicket Runs 115 Not")
    assert (got["team"], got["market"]) == ("ENG", "fow_4")
    got = parse_tip_text("This is still very much on\n\nSS W v MS W #PreMatch Total Match Impact Overs 13 Yes")
    assert (got["match_a"], got["match_b"]) == ("SS W", "MS W")


def test_plain_run_line_is_a_team_total():
    got = parse_tip_text("South Africa To Score Over 299.5 @ Evens")
    assert (got["team"], got["market"], got["side"], got["line"]) == ("South Africa", "team_total_runs", "over", 299.5)
    got = parse_tip_text("Bangladesh over 193.5\n\nCover this bet and exit it")
    assert (got["team"], got["market"]) == ("Bangladesh", "team_total_runs")


def test_forus_is_fours():
    pick = parse_tip_text("Total forus under 25.5\n\nILT20 2026\n\nGulf giants vs mi emirates")
    assert (pick["market"], pick["side"], pick["line"]) == ("match_total_fours", "under", 25.5)


def test_stake_words_set_the_units_and_a_number_wins():
    base = "ENG 10 Over Runs under 59.5"
    units = lambda t: parse_tip_text(t)["units"]  # noqa: E731
    assert units(base) == 1.0  # nothing said: one unit
    assert units(base + "\n\nSmall stake") == 0.5
    assert units(base + "\n\nvery small bet") == 0.2
    assert units(base + "\n\nBig stake") == 2.0
    assert units(base + "\n\nDouble limit") == 2.0
    assert units(base + "\n\nBIG") == 2.0
    assert units(base + "\n\nBig stake 3 units") == 3.0  # an amount in the post wins over the word
    assert units(base + "\n\nBig Bash hype") == 1.0  # not a stake word


def test_performance_line_with_the_number_before_the_side_is_a_points_pick():
    pick = parse_tip_text("Holder player performance 30 yes")
    assert (pick["kind"], pick["stat"], pick["player_name"], pick["side"], pick["line"]) == ("prop", "points", "Holder", "over", 29.5)

def test_receipt_names_the_team_instead_of_total_match_sixes():
    from value_bets.tips_parse import parse_tip_text

    pick = parse_tip_text("Australia vs England\nReceipt: T20 Internationals Australia vs England linnings - Australia total sixes Over 8.5 @ 1.95")
    assert (pick["team"], pick["market"], pick["side"], pick["line"]) == ("Australia", "team_total_sixes", "over", 8.5)
    assert (pick["match_a"], pick["match_b"]) == ("Australia", "England")
    assert parse_tip_text("Australia vs England\nMatch total sixes Over 8.5 @ 1.95")["market"] == "match_total_sixes"

def test_youth_team_session_retains_age_group_and_fixture_sides():
    pick = parse_tip_text("NZ U19 8 Over Runs\n43 Yes ✅\n#NZU19vAUSU19")
    assert pick is not None
    assert tuple(pick[k] for k in ("kind", "team", "market", "line", "match_a", "match_b")) == (
        "fancy", "NZ U19", "overs_8", 42.5, "NZU19", "AUSU19"
    )


def test_low_only_sizes_an_actual_stake_instruction():
    base = "ADKR total fours under 11.5"
    for note in (" low", " low stake", "\nTake 11.5 low", "\nTaking low here also", "\nLow stake"):
        pick = parse_tip_text(base + note)
        assert (pick["units"], pick["market"], pick["line"]) == (0.5, "team_total_fours", 11.5)
    for note in ("\nLow score", "\nLow-scoring pitch", "\nThe game has low stakes", "\nTheir scoring is low"):
        assert parse_tip_text(base + note)["units"] == 1.0
    assert parse_tip_text(base + " 1.5 units\nLow stake")["units"] == 1.5
    assert parse_tip_text(base + " 1.5u @ 1.96\nLow stake")["units"] == 1.5
    assert parse_tip_text(base + " Two units\nTake 11.5 low")["units"] == 2.0
    for advice in ("Take 11.5 low", "Taking low here also", "Low stake"):
        assert parse_tip_text(advice) is None


def test_a_match_wickets_line_and_a_players_to_score_line_are_read():
    wk = parse_tip_text("Total Match Wkt 13.5 YES at 2.16")
    assert (wk["market"], wk["side"], wk["line"], wk["odds"]) == ("match_total_dismissals", "over", 13.5, 2.16)
    bat = parse_tip_text("Wolvaardt To Score Over 53.5 @ 1.90")
    assert (bat["kind"], bat["player_name"], bat["stat"], bat["line"]) == ("prop", "Wolvaardt", "runs", 53.5)
    side = parse_tip_text("South Africa To Score Over 299.5")
    assert (side["kind"], side["team"], side["market"]) == ("fancy", "South Africa", "team_total_runs")
    assert parse_tip_text("India Women To Score Over 75.5")["team"] == "India Women"


def test_a_post_that_opens_on_a_result_repeats_the_pick_and_is_not_a_new_one():
    assert parse_tip_text("Done in 18 overs✅️ Thank You Boys🧡\nMUMBAI 200 YES HALF STAKE\n#SMAT")["intent"] == "result_update"
    assert parse_tip_text("SA 10 Over Runs 61 Yes ✅️ Available at https://FairWin247.pro")["intent"] == "tip"


def test_exit_selection_reads_the_side_either_side_of_the_price():
    from value_bets.tips_parse import exit_selection

    assert exit_selection("GREENING UP AT 1.28 ANDHRA✅️✅️\n\nThank You Boys!!") == "ANDHRA"
    assert exit_selection("Green out Stars 1.12") == "Stars"
    assert exit_selection("Exited at 1.37 SA A") == "SA A"
    assert exit_selection("Green out at 1.5") is None
    assert exit_selection("Laying Renegades 1.46 with 5 points") is None


def test_a_players_to_face_balls_line_is_the_balls_she_faces():
    for text, name, line in (("Amy Brook To Face Over 19.5 Balls @ 1.90 🏏 #AAvBB", "Amy Brook", 19.5), ("Sam Cole To Face Under 24.5 Balls", "Sam Cole", 24.5),
                             ("Sam Cole To Face Over 31.5 @ 1.90", "Sam Cole", 31.5)):
        pick = parse_tip_text(text)
        assert (pick["kind"], pick["player_name"], pick["stat"], pick["line"]) == ("prop", name, "balls", line)
    assert parse_tip_text("Sam Cole Over 30.5 Balls @ 1.9")["stat"] == "balls"
    assert parse_tip_text("Sam Cole To Score Over 30.5 @ 1.9")["stat"] == "runs"


def test_a_short_3_wkt_runs_line_is_the_fall_of_wicket_score_not_a_team_total():
    pick = parse_tip_text("Melbourne Stars 3 Wkt Runs\n\n80 Not 🔻")
    assert pick is not None and pick["intent"] == "tip"
    assert (pick["kind"], pick["market"], pick["team"], pick["side"], pick["line"], pick["odds"]) == (
        "fancy", "fow_3", "Melbourne Stars", "under", 79.5, 2
    )


def test_a_second_innings_session_after_the_line_is_a_team_session_not_a_player_prop():
    text = ("Australia over 48.5 in 15 overs - 2nd Innings of the current test \n\n2U \n\nDepends 70% on Travis Head who will go for the win. "
            "If that doesn't work out, AUS will shut shop. \n\n3s RR for 12 overs is worth the go here")
    pick = parse_tip_text(text)
    assert pick is not None and pick["intent"] == "tip"
    assert (pick["kind"], pick["market"], pick["team"], pick["side"], pick["line"], pick["inn"], pick["units"]) == (
        "fancy", "overs_15", "Australia", "over", 48.5, 2, 2.0
    )
    assert parse_tip_text("Australia over 48.5 in 15 overs")["market"] == "overs_15"


def test_fall_of_wicket_after_chatter_and_result_leads():
    for text, market, line in (
        ("They Are So Bad That Couldn\u2019t Perform At There Home \U0001F3CF Australia Fall Of 5 Wickets Over 179.5 @ 1.90 \U0001F3CF #AUSvENG", "fow_5", 179.5),
        ("Soft Dismissal For Kartik Sharma \u274c Rajasthan Fall Of 4th Wicket Over 93.5 @ 1.90 \U0001F3CF #SMAT", "fow_4", 93.5),
    ):
        pick = parse_tip_text(text)
        assert (pick["market"], pick["line"], pick["intent"]) == (market, line, "tip")
    for text in ("Loss BAN 10 Over Runs 66 Yes \u2705\ufe0f Available at x.invalid", "Done \u2705\ufe0f SA 10 Over Runs 61 Yes", "Easily Done \u2705\ufe0f HH 20 Over Runs 200 Yes"):
        assert parse_tip_text(text)["intent"] == "result_update"


def test_team_10_over_line_with_pick_suffix_and_quote_on_next_line():
    got = parse_tip_text("SA W 10 Over Runs #Pick1\n\n58 Yes ✅️\n\nAvailable at https://FairWin247.pro\n\n#SAWvINDW")
    assert (got["kind"], got["team"], got["market"], got["side"], got["line"], got["odds"], got["units"]) == ("fancy", "SA W", "overs_10", "over", 57.5, 2.0, 1.0)

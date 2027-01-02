import assert from "node:assert/strict";
import test from "node:test";
import { cashoutOdds, classifyTipIntent, exitSelection, isPositionUpdate, isRecapPost, parseOddsWords, parseTipText, profitShift, tipIdTelegram, tipIdTwitter } from "@cricket/engine/tips-parse.js";

test("prop over with stat and odds", () => {
  const p = parseTipText("Virat Kohli Over 24.5 runs @ 1.85");
  assert.equal(p.kind, "prop");
  assert.equal(p.side, "over");
  assert.equal(p.line, 24.5);
  assert.equal(p.player_name, "Virat Kohli");
  assert.equal(p.stat, "runs");
  assert.equal(p.odds, 1.85);
  assert.equal(p.action, "back");
  assert.equal(p.units, 1);
  assert.equal(p.intent, "tip");
});

test("prop under short form", () => {
  const p = parseTipText("Kohli u 30.5");
  assert.equal(p.kind, "prop");
  assert.equal(p.side, "under");
  assert.equal(p.line, 30.5);
  assert.equal(p.stat, "runs");
  assert.equal(p.units, 1);
  assert.equal(p.odds, 1.85); // default when odds omitted
});

test("fancy team total", () => {
  const p = parseTipText("India under 165.5 @ 1.90");
  assert.equal(p.kind, "fancy");
  assert.equal(p.side, "under");
  assert.equal(p.line, 165.5);
  assert.equal(p.team, "India");
  assert.equal(p.odds, 1.9);
});

test("lay five units at one point fifty", () => {
  const p = parseTipText("Lay 5 units Kohli Over 24.5 runs at one point fifty");
  assert.equal(p.action, "lay");
  assert.equal(p.units, 5);
  assert.equal(p.liability_u, 5);
  assert.equal(p.odds, 1.5);
  assert.equal(p.kind, "prop");
  assert.equal(p.intent, "tip");
});

test("odds words", () => {
  assert.equal(parseOddsWords("one point fifty"), 1.5);
  assert.equal(parseOddsWords("2 point 5"), 2.5);
});

test("personal win without tip is commentary", () => {
  const p = parseTipText("Won personally today lads booked 3u");
  assert.equal(p.intent, "commentary");
  assert.equal(p.kind, undefined);
  assert.equal(classifyTipIntent("Won personally", null), "commentary");
});

test("match sides extracted", () => {
  const p = parseTipText("IND vs AUS — Rohit Over 22.5 runs");
  assert.equal(p.match_a, "IND");
  assert.equal(p.match_b, "AUS");
  assert.equal(p.player_name, "Rohit");
});

test("unparseable text", () => {
  assert.equal(parseTipText("good luck today lads"), null);
  assert.equal(parseTipText(""), null);
});

test("tip ids", () => {
  assert.equal(tipIdTelegram("chan", 12), "tg:chan:12");
  assert.equal(tipIdTwitter("99"), "x:99");
});

test("recaps quoting a line do not become new tips", () => {
  assert.equal(parseTipText("Another win: North Stars over 175.5").intent, "result_update");
  assert.equal(parseTipText("Select Match: All Show Details North Stars over 175.5").intent, "result_update");
  const caption = parseTipText("Laid North Stars over 175.5 with 5u at 1.30 ✅\nAvailable at the book\nCASHOUT");
  assert.equal(caption.intent, "tip");
  assert.equal(caption.action, "lay");
});

test("cash-out language requires one quoted exit and a full close", () => {
  for (const phrase of ["Green out at 1.34", "Green @ 1.34", "Exit at one point thirty four",
    "Cash-out now @ 1.34", "Square off at 1.34", "Book profit both sides at 1.34", "Book loss at 1.34"]) {
    assert.equal(cashoutOdds(phrase), 1.34, phrase);
  }
  for (const phrase of ["Green out at 1.34 for 50%", "Don't green out at 1.34", "Green out at 1.34 or 1.35",
    "Green out when it gets to 1.34", "Book profit both sides"]) {
    assert.equal(cashoutOdds(phrase), null, phrase);
  }
});

test("partial and stake changes remain position updates", () => {
  for (const message of ["Book half at 1.34", "Reduce the liability", "Add 2u at 1.50"]) {
    assert.equal(isPositionUpdate(message), true);
    assert.equal(cashoutOdds(message), null);
  }
});

test("labelled fancy markets retain the team and scope", () => {
  const total = parseTipText("North Stars Total Fours: Over 10.5");
  assert.deepEqual([total.team, total.market, total.line], ["North Stars", "team_total_fours", 10.5]);
  const session = parseTipText("North Stars 6 overs runs – Under 42.5");
  assert.deepEqual([session.team, session.market, session.side], ["North Stars", "overs_6", "under"]);
});

test("Telegram exchange Yes and Not follow a labelled fancy line", () => {
  const yes = parseTipText("ADKR 20 Over Runs\n\n213 Yes ✅\n\nAvailable at the exchange\n#ADKRvSW");
  assert.deepEqual([yes.intent, yes.team, yes.market, yes.side, yes.line], ["tip", "ADKR", "overs_20", "over", 212.5]);
  const no = parseTipText("PAK A total fours 20 Not");
  assert.deepEqual([no.team, no.market, no.side, no.line], ["PAK A", "team_total_fours", "under", 19.5]);
  for (const [wording, side, line] of [["Yes 213", "over", 212.5], ["No 213", "under", 212.5], ["213 Yes", "over", 212.5],
    ["213 Not", "under", 212.5], ["213 Over", "over", 213], ["213 Under", "under", 213], ["Over 212.5", "over", 212.5]]) {
    const pick = parseTipText(`ADKR 20 Over Runs ${wording}`);
    assert.deepEqual([pick.side, pick.line], [side, line], wording);
  }
});

test("real channel shapes: innings totals and to-score lines", () => {
  const a = parseTipText("SA 1st Inns Runs\n\nUnder 442.5 🔻\n\nAvailable at the book\n\n#SAvBAN");
  assert.deepEqual([a.team, a.market, a.inn, a.side, a.line], ["SA", "team_total_runs", 1, "under", 442.5]);
  const b = parseTipText("IND 1st Inns Runs\n\n579 Yes ✅\n\nAvailable at the book\n\n#NZvIND");
  assert.deepEqual([b.team, b.market, b.inn, b.side, b.line], ["IND", "team_total_runs", 1, "over", 578.5]);
  const c = parseTipText("Backed NZ to Score 309 Yes in 50 Overs ✅");
  assert.deepEqual([c.team, c.market, c.side, c.line, c.intent], ["NZ", "overs_50", "over", 308.5, "tip"]);
});

test("total match boundaries parse with cleaned match names", () => {
  const got = parseTipText("NZ v IND 5th ODI\n\n#PreMatch\n\nTotal Match Boundaries\n\n63 Yes ✅\n\nAvailable at the book\n\nThreats: Siraj");
  assert.deepEqual([got.kind, got.market, got.side, got.line, got.team, got.match_a, got.match_b],
    ["fancy", "match_total_boundaries", "over", 62.5, "", "NZ", "IND"]);
});

test("impact overs parse as a match total", () => {
  const got = parseTipText("SS W v MS W\n\n#PreMatch\n\nTotal Match Impact Overs\n\n13 Yes ✅\n\nAvailable at the book");
  assert.deepEqual([got.market, got.side, got.line], ["match_total_impact_overs", "over", 12.5]);
});

test("match winner and draw picks parse as back or lay on a 0.5 line", () => {
  const a = parseTipText("AUS Backed @ 2.1\n\nAvailable at the book");
  assert.deepEqual([a.market, a.team, a.side, a.line, a.action, a.odds], ["match_winner", "AUS", "over", 0.5, "back", 2.1]);
  const b = parseTipText("Draw Laid @ 2.4\n\n#NZvIND");
  assert.deepEqual([b.market, b.team, b.side, b.action, b.odds], ["match_draw", "", "under", "lay", 2.4]);
  assert.equal(parseTipText("Netherlands W backed @ Evens #NEDvSCO").odds, 2);
});

test("exchange Yes and No are half-point lines, so an equal score never pushes", () => {
  const yes = parseTipText("HH 20 Over Runs\n\n200 Yes ✅");
  const no = parseTipText("HH 20 Over Runs\n\n200 No");
  assert.deepEqual([yes.side, yes.line], ["over", 199.5]);
  assert.deepEqual([no.side, no.line], ["under", 199.5]);
});

test("'Not over' is not a betting side", () => {
  assert.equal(parseTipText("ADKR 20 Over Runs Not over 213"), null);
});

test("value-bets post shapes and amount-based units (1 unit is 10,000)", () => {
  const a = parseTipText("ILT20 | ADKR vs GG | 8 PM  ✴️Total Fours: Under 25 | 1 Unit / ₹10,000  • Dubai is a good ground");
  assert.deepEqual([a.market, a.side, a.line, a.units, a.match_a, a.match_b], ["match_total_fours", "under", 25, 1, "ADKR", "GG"]);
  const b = parseTipText("🌟 Total match fours 24 Not 1.25 unit / 12,500\n\nDubai Capitals 🆚 Gulf Giants");
  assert.deepEqual([b.side, b.line, b.units, b.match_a, b.match_b], ["under", 23.5, 1.25, "Dubai Capitals", "Gulf Giants"]);
  const c = parseTipText("✴️ PAK A total fours 20 Not 1.25 units");
  assert.deepEqual([c.team, c.market, c.side, c.line, c.units], ["PAK A", "team_total_fours", "under", 19.5, 1.25]);
  assert.equal(parseTipText("✴️ AUS 6 over runs 48 Yes ₹12,500").units, 1.25);
  assert.equal(parseTipText("AUS 6 over runs 48 Yes stake 25000").units, 2.5);
  assert.equal(parseTipText("AUS 6 over runs 48 Yes").units, 1);
});

test("hashtags and URLs do not supply decimal odds", () => {
  for (const post of ["WP Total Fours\nOver 11.5 ✅\n#CSAT20", "Eastern Storm Total Fours Over 10.5 #CSAT20"]) {
    assert.equal(parseTipText(post).odds, 1.85);
  }
  assert.equal(parseTipText("North Stars Total Fours Over 10.5 #Odds20 https://example.invalid/@99 Odds:1.90").odds, 1.9);
  assert.equal(parseTipText("North Stars Total Fours Over 10.5 at 2").odds, 2);
});

test("a multi-digit stake on a receipt is evidence of a recap", () => {
  const pick = { kind: "fancy", side: "over", line: 11.5 };
  assert.equal(classifyTipIntent("WP Total Fours\nOver 11.5 ✅", pick), "tip");
  assert.equal(classifyTipIntent("Western Province Total Fours Over 11.5 Over 11.5 Stakes 18655 1943", pick), "result_update");
});

test("reads Lambi as runs and first innings totals with compact fixture tags", () => {
  const named = parseTipText("India Lambi 471 Not | 1.5 Units\nNZvIND Test");
  assert.deepEqual([named.team, named.market, named.line], ["India", "team_total_runs", 470.5]);
  const first = parseTipText("First Innings Total 305 | Not 1.5 Units\nNZvsIND");
  assert.deepEqual([first.market, first.line, first.match_a, first.match_b], ["first_innings_runs", 304.5, "NZ", "IND"]);
});

test("uses verified image heading for a teamless Lambi caption", () => {
  const p = parseTipText("Lambi 323 Not 1.5 units\nINDvsUAE\nImage market: first innings - India total");
  assert.deepEqual([p.team, p.inn, p.line, p.side], ["India", 1, 322.5, "under"]);
});

test("explicit line and stake phrasing matches the poller", () => {
  const lay = parseTipText("Adelaide Girls LAID AT 1.44\n2 STAKES");
  assert.deepEqual([lay.market, lay.action, lay.odds, lay.units], ["match_winner", "lay", 1.44, 2]);
  const runs = parseTipText("Hobart 137 UNDERS\nHALF STAKE");
  assert.deepEqual([runs.market, runs.side, runs.line, runs.units], ["team_total_runs", "under", 137, 0.5]);
  const pp = parseTipText("PREMATCH BET FOR AAvBB\n● Nicola Carey PP 40.5 YES\nHALF STAKE");
  assert.deepEqual([pp.player_name, pp.stat, pp.line, pp.units], ["Nicola Carey", "points", 40.5, 0.5]);
  const over = parseTipText("PREMATCH BET FOR SIXERSvsSTARS\n● Highest run in an over 18 Not\nWon in 7 out of 9 games.");
  assert.deepEqual([over.market, over.side, over.line, over.intent], ["match_total_highest_over", "under", 17.5, "tip"]);
  assert.equal(parseTipText("Total match fours 48 Not 1.7 units\nBatting won't be easy.").intent, "tip");
});

test("stakes on a separate line from a session comment are not a receipt", () => {
  const tip = parseTipText("Haryana laid at 1.55\n1.5 stakes\n\n6 over 71 is a joke here.");
  assert.deepEqual([tip.intent, tip.odds, tip.units], ["tip", 1.55, 1.5]);
});

test("a quoted pick under an unpriced exit is not the exit price", () => {
  assert.equal(cashoutOdds("Exited the position\nNZ Backed @ 2.15"), null);
  assert.equal(cashoutOdds("Exited the position @ 1.37\nNZ Backed @ 2.15"), 1.37);
  assert.equal(cashoutOdds("Green out Stars 1.12"), 1.12);
});

test("redding out is a quoted exit", () => {
  assert.equal(cashoutOdds("Redding out at 1.10 Lions"), 1.1);
});

test("most dot balls applies the exchange yes/no threshold", () => {
  const pick = parseTipText("✴️ Most dot balls by a bowler 12 Not 1.5 unit/15,000\n\nNZvIND");
  assert.deepEqual([pick.market, pick.line, pick.side, pick.units, pick.match_a, pick.match_b],
    ["match_total_bowler_dots", 11.5, "under", 1.5, "NZ", "IND"]);
});

test("a conditional price note stays out of the tips feed", () => {
  const text = "Will lay again at 315 - 320";
  assert.equal(parseTipText(text), null);
  assert.equal(classifyTipIntent(text, { kind: "fancy", side: "under", line: 0.5 }), "commentary");
  assert.equal(parseTipText("Adelaide laid again @ 1.30").intent, "tip");
});

test("default odds: a whole-number Yes / Not line is even money, a x.5 line is 1.85", () => {
  assert.equal(parseTipText("ABU DHABI 143 YES\nHALF STAKE").odds, 2.0);
  assert.equal(parseTipText("ENG 20 Over Runs 166 Not 🔻").odds, 2.0);
  assert.equal(parseTipText("Total fours under 25.5").odds, 1.85);
  assert.equal(parseTipText("Total match fours 48 Not 1.7 units / 17,000").odds, 2.0);
});

test("an exit line keeps its price when the chatter under it hedges; a stake typo still sizes", () => {
  assert.equal(cashoutOdds("EXITED AT 1.37 SA A\n\nWill see later.\n\nOne wkt here could fuck us up"), 1.37);
  assert.equal(cashoutOdds("Green out at 1.34 if it gets there"), null);
  assert.equal(parseTipText("AFRICA A LAID AT 1.43\n2 STAKEA").units, 2);
});

test("a profit shift is read as a new back, not chatter", () => {
  assert.deepEqual(profitShift("Shifted all profits on ENG A at 2.4\n\nZero liability"), { team: "ENG A", odds: 2.4 });
  assert.equal(profitShift("Shifted all profits"), null);
  assert.equal(isPositionUpdate("Shifted all profits on ENG A at 2.4"), false);
});

test("saying he is not closing is chatter, not a green-up", () => {
  assert.equal(isPositionUpdate("No point greening up here.\n\n12 is huge here.\n\nJust pray!!"), false);
  assert.equal(isPositionUpdate("GREENING UP AT 1.23\n\nGOD MODE"), true);
});

test("a reaction with a result mark that repeats an earlier pick is a recap, not a play", async () => {
  const { isRecapPost } = await import("../packages/engine/tips-parse.js");
  assert.equal(isRecapPost("Winner From Adelaide 😍✅🏆\n\n#WBBL\n\nAdelaide Fall Of 1st 4 Wickets Over 119.5 @ 1.90 🏏"), true);
  assert.equal(isRecapPost("Horrible ❌\n\nTim David Over 23.5 @ 1.90 🏏 #AUSvENG"), true);
  assert.equal(isRecapPost("Tim David Over 23.5 @ 1.90 🏏 #AUSvENG"), false);
  const text = "Horrible ❌\n\nTim David Over 23.5 @ 1.90 🏏 #AUSvENG";
  assert.equal(classifyTipIntent(text, parseTipText(text.split("\n").pop())), "result_update");
});

test("celebration wording without a result mark still reads as a recap", () => {
  for (const text of ["You Beauty 🦋💚\n\nTC Fam absolutely Feasted 💯\n\nDelhi 20 Over Runs 218 Yes ✅️ Available at https://FairWin247.pro #SMAT",
    "Streak Broken\n\nThought this will cruise too. Disappointed\n\nGG 20 Over Runs 181 Yes ✅️ Available at https://FairWin247.pro #ILT20"]) {
    assert.equal(isRecapPost(text), false);  // no tick/cross/trophy on the lead line
    assert.equal(classifyTipIntent(text, parseTipText(text)), "result_update");
  }
});

test("performance lines read as points beneath a fixture header and a done-and-dusted quote stays a recap", () => {
  const text = "TODAY MATCH\n\nAUS VS ENG\n\nSAM CURRAN PERFORMANCE OVER 36.5\n\n#AUSvENG";
  const pick = parseTipText(text);
  assert.deepEqual([pick.player_name, pick.stat, pick.line, pick.intent], ["SAM CURRAN", "points", 36.5, "tip"]);
  assert.equal(parseTipText("N H SHANTO PLAYER PERFORMANCE OVER 25.5").stat, "points");
  assert.equal(parseTipText(`DONE & DUSTED 🎯\n\n${text}`).intent, "result_update");
});

test("a Test day total is read from the market line and the quote under it", () => {
  const pick = parseTipText("AUS v NZ 1st Test #PreMatch\n\nTotal 1st Day Runs\n\n295 Runs Not 🔻");
  assert.deepEqual([pick.market, pick.side, pick.line, pick.odds, pick.match_a, pick.match_b], ["day_1_runs", "under", 294.5, 2, "AUS", "NZ"]);
});

test("a performance line with the number before the side is a points pick", () => {
  const pick = parseTipText("Holder player performance 30 yes");
  assert.equal(pick.stat, "points");
  assert.equal(pick.player_name, "Holder");
  assert.equal(pick.side, "over");
  assert.equal(pick.line, 29.5);
});

test("boundary-free overs stay separate from boundary hits or total overs", () => {
  const pick = parseTipText("PS vs MR\nTotal no-boundary overs Not 12");
  assert.deepEqual([pick.market, pick.side, pick.line], ["match_total_boundary_free_overs", "under", 11.5]);
  assert.equal(parseTipText("Total boundaries under 42.5").market, "match_total_boundaries");
});

test("team and match sixes are distinct with a fixture header", () => {
  for (const [line, market, team] of [
    ["MI Emirates Total Sixes Over 7.5", "team_total_sixes", "MI Emirates"],
    ["Match Sixes Over 15.5", "match_total_sixes", ""],
    ["Total Sixes Over 15.5", "match_total_sixes", ""],
  ]) {
    const pick = parseTipText("SW v MIE\n" + line);
    assert.deepEqual([pick.market, pick.team], [market, team]);
  }
});

test("an outcome caption is not a new tip; Holder PP Yes is player performance", () => {
  assert.notEqual(parseTipText("Void\nBAN W 20 Over Runs 148 Yes")?.intent, "tip");
  assert.notEqual(parseTipText("Straight loss\nBAN W 20 Over Runs 148 Yes")?.intent, "tip");
  assert.notEqual(parseTipText("Loss BAN 10 Over Runs 66 Yes ✅️ Available at x.invalid")?.intent, "tip");
  assert.notEqual(parseTipText("Done ✅️ SA 10 Over Runs 61 Yes ✅️ Available at x.invalid")?.intent, "tip");
  const pick = parseTipText("WI v NZ\nJason Holder PP Yes 52");
  assert.deepEqual([pick.kind, pick.player_name, pick.stat, pick.line], ["prop", "Jason Holder", "points", 51.5]);
});

test("youth team sessions retain the age group and both fixture sides", () => {
  const p = parseTipText("NZ U19 8 Over Runs\n43 Yes ✅\n#NZU19vAUSU19");
  assert.deepEqual([p.kind, p.team, p.market, p.line, p.match_a, p.match_b],
    ["fancy", "NZ U19", "overs_8", 42.5, "NZU19", "AUSU19"]);
});

test("both opening overs are one explicit market, separate from innings and match total", async () => {
  const { tipTitle } = await import("@cricket/engine/tip-label.js");
  const post = "Will Cover The Match 1 In Play Today 🏏\nI Also Have Taken A Pre Match Pick For This Match\n~ 1st Over Runs In Both The Innings Over 14.5 @ Evens (All The 4 Openers Are Aggressive So Worth A Try)\n#BBL16";
  const p = parseTipText(post);
  assert.deepEqual([p.kind, p.market, p.side, p.line, p.odds, p.inn, p.team, p.intent],
    ["fancy", "match_total_first_over_runs", "over", 14.5, 2, 0, "", "tip"]);
  assert.equal(tipTitle(p), "First-over runs (both innings) over 14.5");
  assert.equal(parseTipText("First over runs in both innings under 15.5 @ 1.90").side, "under");
  assert.notEqual(parseTipText("1st over runs under 9.5 @ 1.90")?.market, p.market);
});

test("low only sizes an actual stake instruction", () => {
  const base = "ADKR total fours under 11.5";
  for (const note of [" low", " low stake", "\nTake 11.5 low", "\nTaking low here also", "\nLow stake"]) {
    const p = parseTipText(base + note);
    assert.deepEqual([p.units, p.market, p.line], [0.5, "team_total_fours", 11.5]);
  }
  for (const note of ["\nLow score", "\nLow-scoring pitch", "\nThe game has low stakes", "\nTheir scoring is low"]) {
    assert.equal(parseTipText(base + note).units, 1);
  }
  assert.equal(parseTipText(base + " 1.5 units\nLow stake").units, 1.5);
  assert.equal(parseTipText(base + " 1.5u @ 1.96\nLow stake").units, 1.5);
  assert.equal(parseTipText(base + " Two units\nTake 11.5 low").units, 2);
  for (const advice of ["Take 11.5 low", "Taking low here also", "Low stake"]) assert.equal(parseTipText(advice), null);
});

test("loss-removal reply is not a normal cashout", async () => {
  const { lossRemoval } = await import("@cricket/engine/tips-parse.js");
  const text = "Loss removed Harbor Hawks 1.65";
  assert.deepEqual(lossRemoval(text), { team: "Harbor Hawks", odds: 1.65 });
  assert.equal(isPositionUpdate(text), true);
  assert.equal(cashoutOdds(text), null);
  assert.equal(lossRemoval("Loss removed if Harbor Hawks 1.65"), null);
  assert.equal(lossRemoval("Loss removed Harbor Hawks 1.65 or 1.70"), null);
});

test("an exit names its side before or after the price", () => {
  assert.equal(cashoutOdds("Green out Stars 1.12"), 1.12);
  assert.equal(cashoutOdds("Green out Stars 1.12 or 1.10"), null);
  assert.equal(exitSelection("Green out Stars 1.12"), "Stars");
  assert.equal(exitSelection("GREENING UP AT 1.28 ANDHRA✅️✅️"), "ANDHRA");
  assert.equal(exitSelection("Exited at 1.37 SA A"), "SA A");
  assert.equal(exitSelection("Green out at 1.5"), null);
});

test("a player's to-face line is the balls faced, without 'to face' in the name", () => {
  const pick = parseTipText("Amy Brook To Face Over 19.5 Balls @ 1.90 🏏 #AAvBB");
  assert.deepEqual([pick.kind, pick.player_name, pick.stat, pick.line], ["prop", "Amy Brook", "balls", 19.5]);
  assert.equal(parseTipText("Sam Cole Over 30.5 Balls @ 1.9").stat, "balls");
  assert.equal(parseTipText("Sam Cole Over 30.5 Runs @ 1.9").stat, "runs");
});

test("a number too long for a float is not a line or a price", () => {
  const huge = "9".repeat(400);
  assert.equal(parseTipText(`India over ${huge}`), null);
  assert.equal(parseTipText(`IND to score 10 overs Yes ${huge}`), null);
  assert.equal(parseTipText(`ADKR 20 Over Runs ${huge} Yes`), null);
  assert.equal(parseTipText(`Virat Kohli Over 24.5 runs @ ${huge}`).odds, 1.85);
  assert.equal(parseOddsWords(`${huge} point five`), null);
});

test("a rate in paisa is the profit on one unit", () => {
  assert.equal(parseTipText("Backing Alpha at 75 paisa ✅").odds, 1.75); // 0.75 won per unit, never 74
  assert.equal(parseTipText("Backing Beta plus at 40 paisa").odds, 1.4);
});

test("a backing verb is not part of the team's name", () => {
  assert.equal(parseTipText("Backing Sydney Sixers To Score Over 171.5 @ Evens").team, "Sydney Sixers");
});

test("thanking the followers is not a new tip", () => {
  const text = "Hobart 2 Overs 9 Runs Against Marnus 🏏\n\nGood On Ya Lads 👍🏻\n\n#BBL16";
  // The poller sends its own reading of the post; the website must still call it a result, not a tip.
  assert.equal(classifyTipIntent(text, { kind: "fancy", side: "over", line: 2 }), "result_update");
});

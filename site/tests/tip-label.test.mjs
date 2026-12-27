import assert from "node:assert/strict";
import test from "node:test";
import { tipExitNote, tipPosted, tipResult, tipStake, tipTitle, tipType, tipMatch, tipPayoffs, tipSteps } from "../packages/engine/tip-label.js";

test("a team's fours line says what it counts and which innings", () => {
  assert.equal(tipTitle({ kind: "fancy", market: "team_total_fours", team: "PAK A", side: "under", line: 19.5 }), "PAK A fours under 19.5");
  assert.equal(tipTitle({ kind: "fancy", market: "team_most_fours", team: "Sydney Thunder", side: "over", line: 0.5 }), "Sydney Thunder most fours");
  assert.equal(tipTitle({ kind: "fancy", market: "team_total_fours", team: "Eastern Storm", inn: 1, side: "over", line: 11.5 }), "Eastern Storm 1st inns fours over 11.5");
  assert.equal(tipTitle({ kind: "fancy", market: "overs_25", team: "Bangladesh", inn: 2, side: "over", line: 77.5 }), "Bangladesh 2nd inns 25 over runs over 77.5");
  assert.equal(tipTitle({ kind: "fancy", market: "overs_20_bf", team: "WAR", side: "over", line: 213.5 }), "WAR 20 over runs over 213.5");
  assert.equal(tipTitle({ kind: "fancy", market: "team_total_runs_bf", team: "India", side: "over", line: 218.5 }), "India runs over 218.5");
});

test("match markets, winner, draw and props read plainly", () => {
  assert.equal(tipTitle({ kind: "fancy", market: "match_winner", team: "AUS", side: "over", line: 0.5 }), "AUS to win");
  assert.equal(tipTitle({ kind: "fancy", market: "match_draw", side: "under", line: 0.5 }), "Draw");
  assert.equal(tipTitle({ kind: "fancy", market: "match_total_highest_over", side: "under", line: 18.5 }), "Highest over in the match under 18.5");
  assert.equal(tipTitle({ kind: "prop", player_name: "Babar Azam", stat: "runs_conceded", side: "over", line: 30 }), "Babar Azam over 30 runs conceded");
  assert.equal(tipTitle({ kind: "prop", side: "over" }), null);
});

test("the tipster's own words are kept, trimmed, and never a slip's screen text", () => {
  const t = { kind: "fancy", market: "overs_20", team: "WAR", side: "over", line: 213.5, text: "WAR 20 Over Runs\n\n214 Yes ✅️\n\nAvailable at FairWin247.pro" };
  assert.equal(tipPosted(t), "WAR 20 Over Runs 214 Yes");
  assert.equal(tipPosted({ ...t, text: "1St Innings - Eastern Storm Stakes Total Fours Over 11.5 Select Match: All" }), "");
  assert.equal(tipPosted({ ...t, text: "x".repeat(200) }).length, 90);
  assert.equal(tipPosted({ kind: "fancy", market: "match_draw", side: "under", line: 0.5, text: "Draw" }), "");
});

test("units are the stake of a back and the liability of a lay", () => {
  assert.equal(tipStake({ units: 2, action: "lay" }), "Lay 2u");
  assert.equal(tipStake({ units: 0.5 }), "Back 0.5u");
  assert.equal(tipStake({}), "Back 1u");
});

test("dot-ball market cards name the bowler measure", () => {
  assert.equal(tipTitle({ kind: "fancy", market: "match_total_bowler_dots", side: "under", line: 11.5 }),
    "Most dot balls by one bowler under 11.5");
});

test("historical parlays retain the original description without structured legs", () => {
  const historical = { kind: "parlay", legs: null, text: "Parlay: Gujarat win + Andhra win + Tamil Nadu win" };
  assert.equal(tipTitle(historical), "Parlay");
  assert.equal(tipPosted(historical), historical.text);
});

test("a lay reads as what it bets on, and an exit names the pick it closed", () => {
  const lay = { kind: "fancy", market: "match_winner", team: "SA A", side: "under", line: 0.5, action: "lay" };
  assert.equal(tipTitle(lay), "SA A to lose");
  assert.equal(tipType(lay), "Lay");
  assert.equal(tipTitle({ ...lay, exit_of: "x:1", exit_how: "exit" }), "Exit · SA A to lose");
  assert.equal(tipTitle({ ...lay, exit_of: "x:1", exit_how: "green" }), "Green-up · SA A to lose");
  assert.equal(tipType({ ...lay, exit_of: "x:1" }), "Exit");
  assert.equal(tipExitNote({ exit_odds: 1.37, exit_how: "exit" }), "exited at 1.37");
  assert.equal(tipExitNote({ exit_odds: 1.43, exit_how: "green" }), "greened up at 1.43");
  assert.equal(tipExitNote({ loss_removed_team: "Sixers", loss_removed_odds: 1.34 }), "loss removed: Sixers at 1.34");
  assert.equal(tipExitNote({}), "");
});

test("IPL auction bids display a season and rupees, never cricket runs", () => {
  const tip = { kind: "fancy", market: "ipl_auction_2027_winning_bid", player_name: "Rachin Ravindra",
    side: "under", line: 55_000_000, result_value: 12_000_000 };
  assert.equal(tipTitle(tip), "Rachin Ravindra · IPL 2027 winning bid under ₹5.5 crore");
  assert.equal(tipResult(tip), "₹1.2 crore");
  assert.equal(tipResult({ ...tip, result_value: null }), "–");
  assert.equal(tipResult({ kind: "prop", result_value: 50 }), "50");
});

test("a tip's match names South Africa in full and leaves other sides alone", () => {
  const match = (match_key) => tipMatch({ match_key });
  assert.equal(match("Ban vs Africa"), "Ban vs South Africa");
  assert.equal(match("Africa v Bangladesh"), "South Africa v Bangladesh");
  assert.equal(match("IND vs S Africa"), "IND vs South Africa");
  for (const same of ["Bangladesh vs South Africa", "West Africa vs Kenya", "Africa A vs India A", "Ban vs East Africa"]) assert.equal(match(same), same);
  assert.equal(tipMatch({}), "");
});


test("most-expensive-player auction picks and match top-score parlays label cleanly", () => {
  const top = { kind: "fancy", market: "ipl_auction_2027_most_expensive", player_name: "Ben Stokes", side: "over", line: 0.5, result_value: 28_00_00_000 };
  assert.equal(tipTitle(top), "Ben Stokes · IPL 2027 most expensive player");
  assert.equal(tipResult(top), "₹28 crore");
  assert.equal(tipTitle({ kind: "fancy", market: "match_top_score", side: "over", line: 99.5 }), "Highest batter score in the match over 99.5");
});

test("a market with no name of its own never shows its raw key", () => {
  assert.equal(tipTitle({ kind: "fancy", market: "match_total_runs", side: "over", line: 332.5 }), "Match total runs over 332.5");
  assert.equal(tipTitle({ kind: "fancy", market: "some_new_market", side: "over", line: 2 }), "Some new market over 2");
});

test("open tip payoffs and history, with and without a loss removal", () => {
  const round = (rows) => rows.map(([k, v]) => [k, Math.round(v * 100) / 100]);
  // Lay with 5 liability at 1.9 wins 5 / 0.9 = 5.56; laying the other side at 1.34 costs 5 * 0.34 = 1.70.
  const lay = { status: "open", kind: "fancy", action: "lay", odds: 1.9, units: 5, liability_u: 5, team: "Heat" };
  assert.deepEqual(round(tipPayoffs(lay)), [["If it wins", 5.56], ["If it loses", -5]]);
  const removed = { ...lay, loss_removed_team: "Sixers", loss_removed_odds: 1.34 };
  assert.deepEqual(round(tipPayoffs(removed)), [["If Sixers win", 3.86], ["If Heat win", 0]]);
  // Back 5 at 2.5 wins 7.5; backing the other side at 2.0 takes 5 / 1.0 = 5.
  const backed = { ...removed, action: "back", odds: 2.5, loss_removed_odds: 2 };
  assert.deepEqual(round(tipPayoffs(backed)), [["If Heat win", 2.5], ["If Sixers win", 0]]);
  assert.deepEqual(tipPayoffs({ ...lay, status: "won" }), []);
  assert.deepEqual(tipPayoffs({ ...lay, kind: "parlay" }), []);
  assert.deepEqual(tipSteps(removed, "14:11"), [{ name: "Loss removed", detail: "Sixers at 1.34" }, { name: "Entry", detail: "14:11 · Lay at 1.90 · 5u" }]);
  assert.deepEqual(tipSteps({ ...lay, status: "lost", pnl_u: -5, exit_odds: 1.4, exit_how: "green" }, "").map((s) => s.name), ["Result", "Green-up", "Entry"]);
});

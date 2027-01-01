import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { addOnPositions, dedupeTips, gradeTip, normalizeIngestTip, tipPnlU, tipSideOutcome, tipsterAggregates } from "@cricket/engine/tips.js";
import { parseTipText, tipMarketText } from "@cricket/engine/tips-parse.js";

test("side outcome and pnl (hand-computed)", () => {
  assert.equal(tipSideOutcome("over", "cleared"), "won");
  assert.equal(tipSideOutcome("over", "missed"), "lost");
  assert.equal(tipSideOutcome("under", "cleared"), "lost");
  assert.equal(tipSideOutcome("under", "missed"), "won");
  assert.equal(tipSideOutcome("over", "push"), "push");
  assert.equal(tipPnlU("won", 1.9), 0.9);
  assert.equal(tipPnlU("lost", 1.9), -1);
  assert.equal(tipPnlU("push", 1.9), 0);
  // Lay 5u liability @ 1.5 → stake held 10; win +10, lose -5
  assert.equal(tipPnlU("won", 1.5, { action: "lay", units: 5 }), 10);
  assert.equal(tipPnlU("lost", 1.5, { action: "lay", units: 5 }), -5);
  assert.equal(tipPnlU("won", 2, { action: "back", units: 3 }), 3);
});

test("gradeTip over cleared", () => {
  const g = gradeTip({ kind: "prop", side: "over", line: 24.5, odds: 1.85 }, 30);
  assert.equal(g.status, "won");
  assert.equal(g.result_value, 30);
  assert.equal(g.pnl_u, 0.85);
});

test("gradeTip under missed line (value below = under won)", () => {
  const g = gradeTip({ kind: "prop", side: "under", line: 24.5, odds: 2 }, 10);
  assert.equal(g.status, "won");
});

test("normalize ingest with parse", () => {
  const text = "Kohli Over 24.5 runs @ 1.85";
  const { tip, error } = normalizeIngestTip({
    id: "tg:c:1",
    source: "telegram",
    tipster_key: "alpha",
    tipster_name: "Alpha",
    posted_at: "2026-11-29T10:00:00Z",
    text,
  }, parseTipText(text));
  assert.equal(error, undefined);
  assert.equal(tip.status, "open");
  assert.equal(tip.kind, "prop");
  assert.equal(tip.line, 24.5);
  assert.equal(tip.action, "back");
  assert.equal(tip.units, 1);
});

test("normalize ingest accepts sheet source", () => {
  const { tip, error } = normalizeIngestTip({
    id: "sheet:edgegod:20261101:abc123def456",
    source: "sheet",
    tipster_key: "edgegod",
    tipster_name: "EdgeGod",
    posted_at: "2026-11-01T12:00:00Z",
    text: "SYT vs ADS\nSydney Thunder to win @ 2.1 · 1.5u",
    match_a: "SYT",
    match_b: "ADS",
  }, {
    kind: "fancy", intent: "tip", market: "match_winner", team: "Sydney Thunder",
    side: "over", line: 0.5, odds: 2.1, units: 1.5, action: "back", inn: 0,
  });
  assert.equal(error, undefined);
  assert.equal(tip.source, "sheet");
  assert.equal(tip.market, "match_winner");
  assert.equal(tip.status, "open");
});

test("normalize ingest keeps reviewed trade-leg metadata and the parent link", () => {
  const { tip, error } = normalizeIngestTip({
    id: "tg:match_adda_plays:11:leg-1",
    source: "telegram",
    tipster_key: "match_adda_plays",
    posted_at: "2026-12-01T05:20:00Z",
    text: "",
    parent_id: "tg:match_adda_plays:11",
    trade_leg: { type: "loss_cut", evidence: ["caption", "screenshot", "caption"] },
  }, { kind: "fancy", intent: "tip", market: "match_winner", team: "Example B", side: "over", line: 0.5, odds: 1.85, units: 0.5 });
  assert.equal(error, undefined);
  assert.equal(tip.parent_id, "tg:match_adda_plays:11");
  assert.deepEqual(tip.trade_leg, { type: "loss_cut", evidence: ["caption", "screenshot"] });
  assert.equal(tip.status, "open");
});

test("normalize unparseable", () => {
  const { tip } = normalizeIngestTip({
    id: "tg:c:2",
    source: "telegram",
    tipster_key: "alpha",
    posted_at: "2026-11-29T10:00:00Z",
    text: "watch this space",
  }, null);
  assert.equal(tip.status, "unparseable");
});

test("normalize skips commentary intent", () => {
  const text = "Won personally today";
  const out = normalizeIngestTip({
    id: "tg:c:3",
    source: "telegram",
    tipster_key: "alpha",
    posted_at: "2026-11-29T10:00:00Z",
    text,
  }, parseTipText(text));
  assert.equal(out.skip, true);
  assert.equal(out.intent, "commentary");
});

test("tipster aggregates", () => {
  const rows = tipsterAggregates([
    { tipster_key: "a", tipster_name: "A", status: "won", pnl_u: 0.9 },
    { tipster_key: "a", status: "lost", pnl_u: -1 },
    { tipster_key: "a", status: "open", pnl_u: 0 },
    { tipster_key: "b", tipster_name: "B", status: "push", pnl_u: 0 },
  ]);
  assert.equal(rows.length, 2);
  const a = rows.find((r) => r.tipster_key === "a");
  assert.equal(a.won, 1);
  assert.equal(a.lost, 1);
  assert.equal(a.settled, 2);
  assert.equal(a.pnl_u, -0.1);
});

test("normalizes a parlay as one open tip and validates all legs", () => {
  const body = { id: "tg:test:1", source: "telegram", tipster_key: "test", posted_at: "2026-12-01T00:00:00Z" };
  const first = { kind: "fancy", market: "match_winner", side: "over", line: 0.5, odds: 1.5, team: "Team A" };
  const second = { ...first, team: "Team B", odds: 2 };
  const pick = { kind: "parlay", intent: "tip", units: 2, legs: [first, second] };
  const { tip } = normalizeIngestTip(body, pick);
  assert.equal(tip.kind, "parlay");
  assert.equal(tip.status, "open");
  assert.equal(tip.units, 2);
  assert.equal(tip.odds, 3);
  assert.equal(tip.line, null);
  assert.equal(tip.legs.length, 2);
  const legs = [{ ...first, odds: 1.16 }, { ...second, odds: 1.27 }, { ...second, team: "Team C", odds: 1.22 }];
  assert.equal(normalizeIngestTip(body, { ...pick, legs }).tip.odds, 1.797304);
  assert.equal(normalizeIngestTip(body, { ...pick, legs, odds: 1.82 }).tip.odds, 1.82);
  assert.ok(normalizeIngestTip(body, { ...pick, legs: [first, { ...second, action: "lay" }] }).error);
  assert.ok(normalizeIngestTip(body, { ...pick, legs: [first, { ...second, odds: null }] }).error);  // no price anywhere for that leg
  const priced = normalizeIngestTip(body, { ...pick, odds: 1.7, legs: [first, { ...second, odds: undefined }] }).tip;
  assert.equal(priced.odds, 1.7);
  assert.deepEqual(priced.legs.map((leg) => leg.odds), [1.5, null]);  // never the 1.85 default on a leg the slip did not price
  assert.ok(normalizeIngestTip(body, { ...pick, odds: 1.7, legs: [first, { ...second, odds: 1 }] }).error);
});

test("dedupeTips: one bet posted on two channels is one tip, keeping the copy with its own price", async () => {
  const { dedupeTips } = await import("../packages/engine/tips.js");
  const base = { tipster_key: "r", kind: "fancy", market: "match_total_sixes", side: "under", line: 17.5, text: "Total sixes under 17.5\n\nEngland vs Australia", match_key: "" };
  const tg = { ...base, id: "tg:r:1", posted_at: "2026-12-01T18:11:28Z", odds: 1.85 };
  const x = { ...base, id: "x:1", posted_at: "2026-12-01T18:19:12Z", odds: 1.85, text: "Total sixes under 17.5\n\nEngland vs Australia https://t.co/abc" };
  assert.deepEqual(dedupeTips([x, tg]).map((t) => t.id), ["tg:r:1"]);
  assert.deepEqual(dedupeTips([{ ...tg, odds: 1.75 }, x]).map((t) => t.id), ["tg:r:1"]);
  assert.deepEqual(dedupeTips([tg, { ...x, odds: 1.75 }]).map((t) => t.id), ["x:1"]);
  const later = { ...x, posted_at: "2026-12-02T08:19:12Z" };
  assert.equal(dedupeTips([tg, later]).length, 2);                       // a day later is a new bet
  assert.equal(dedupeTips([tg, { ...x, line: 18.5 }]).length, 2);        // another line is another bet
  assert.equal(dedupeTips([tg, { ...x, tipster_key: "o" }]).length, 2);  // another tipster is another bet
});

test("dedupeTips: once both copies of Melbourne Stars 3 Wkt Runs read fow_3, they count once", async () => {
  const { dedupeTips } = await import("../packages/engine/tips.js");
  const base = { tipster_key: "tc_edge", kind: "fancy", market: "fow_3", team: "Melbourne Stars", side: "under", line: 79.5,
    action: "back", odds: 2, status: "lost", text: "Melbourne Stars 3 Wkt Runs\n\n80 Not 🔻" };
  const tg = { ...base, id: "tg:-1004459104170:697", posted_at: "2026-12-18T09:46:12Z" };
  const x = { ...base, id: "x:2133861335138291964", posted_at: "2026-12-18T09:46:02Z" };
  assert.equal(dedupeTips([tg, x]).length, 1);
  assert.equal(dedupeTips([x, tg]).length, 1);
});

test("dedupeTips: the X copy with hashtags and a link is the same post as the Telegram one", async () => {
  const { dedupeTips } = await import("../packages/engine/tips.js");
  const words = "Total sixes under 17.5 \n\nEngland vs Australia \n\n18 high line there ..line will down for sure \n\nSo take fastt guyss \n\nStarts tomorrow 1 pm";
  const base = { tipster_key: "r", kind: "fancy", market: "match_total_sixes", team: "", side: "under", line: 17.5, inn: 0, action: "back" };
  const tg = { ...base, id: "tg:r:2749", posted_at: "2026-12-01T18:11:28Z", odds: 1.75, text: words };
  const x = { ...base, id: "x:2127829884525563995", posted_at: "2026-12-01T18:19:12Z", odds: 1.85,
    text: `${words}\n\n#ausvseng #australiacricket #EnglandCricket #mitchellmarsh #CricketTwitter #BettingTips https://t.co/FswRCBPHFm` };
  assert.deepEqual(dedupeTips([x, tg]).map((t) => t.id), ["tg:r:2749"]);
  assert.deepEqual(dedupeTips([tg, { ...x, text: `${words} Join our channel for more` }]).map((t) => t.id), ["tg:r:2749"]);
  assert.equal(dedupeTips([tg, { ...x, text: "Total sixes under 17.5 England vs Australia" }]).length, 1);  // a copy cut short is still the same post
  assert.equal(dedupeTips([tg, { ...x, text: "Total sixes under 17.5 Australia vs England second innings only please" }]).length, 2);  // other words: another bet
  assert.equal(dedupeTips([tg, { ...x, line: 16.5 }]).length, 2);
});

test("dedupeTips: a short numeric pick matches its cross-channel continuation note", async () => {
  const { dedupeTips } = await import("../packages/engine/tips.js");
  const base = { tipster_key: "tc_edge", kind: "fancy", market: "match_total_runs", side: "under", line: 411.5,
    action: "back", match_key: "South Africa Women vs India Women", status: "lost", odds: 2, units: 1 };
  const x = { ...base, id: "x:1", source: "twitter", posted_at: "2026-12-14T10:00:00Z", text: "412 Not 🔻" };
  const tg = { ...base, id: "tg:1", source: "telegram", posted_at: "2026-12-14T10:00:33Z", text: "412 Not 🔻 / One more line" };
  assert.equal(dedupeTips([x, tg]).length, 1);
  assert.equal(dedupeTips([x, { ...tg, text: "412 Not 🔻 add one more unit" }]).length, 2);
});

test("dedupeTips: a bookmaker footer is not part of the bet, and a graded copy beats a void or open one", async () => {
  const { dedupeTips } = await import("../packages/engine/tips.js");
  const base = { tipster_key: "t", kind: "fancy", market: "match_winner", team: "Australia", side: "over", line: 0.5, odds: 2.1 };
  const x = { ...base, id: "x:1", posted_at: "2026-11-29T10:49:13Z", text: "AUS Backed @ 2.1", status: "void" };
  const tg = { ...base, id: "tg:r:1", posted_at: "2026-11-29T10:49:27Z", text: "AUS Backed @ 2.1 Available at Example Book", status: "lost" };
  assert.deepEqual(dedupeTips([x, tg]).map((t) => t.id), ["tg:r:1"]);
  assert.deepEqual(dedupeTips([{ ...x, status: "open" }, { ...tg, status: "void" }]).map((t) => t.id), ["tg:r:1"]);
});

test("one Not cross-post survives source-specific Back and Lay labels at even odds", async () => {
  const { dedupeTips } = await import("../packages/engine/tips.js");
  const tg = { id: "tg:test:1", tipster_key: "tc_edge", kind: "fancy", market: "team_total_runs",
    match_key: "SAW vs INDW", team: "IND W", side: "under", line: 370.5, inn: 1, units: 1, odds: 2,
    source: "telegram", action: "lay", status: "open", posted_at: "2026-12-10T08:22:05Z",
    text: "IND W 1st Inns Runs 371 Not" };
  const x = { ...tg, id: "x:1", source: "twitter", action: "back", posted_at: "2026-12-10T08:22:02Z" };
  assert.deepEqual(dedupeTips([x, tg]).map((t) => t.id), [tg.id]);
  const xFull = { ...x, match_key: "South Africa Women vs India Women", start_utc: "2026-12-09T06:00:00Z" };
  const tgShort = { ...tg, start_utc: "2026-12-09T06:00:00Z" };
  const add = { ...tgShort, id: "tg:test:add", line: 411.5, text: "IND W 1st Inns Runs 412 Not" };
  assert.deepEqual(dedupeTips([xFull, tgShort, add]).map((t) => t.id), [tg.id, add.id]);
  assert.equal(dedupeTips([tgShort, { ...xFull, start_utc: "2026-12-12T06:00:00Z" }]).length, 2);
  assert.equal(dedupeTips([tgShort, { ...xFull, match_key: "South Africa vs India" }]).length, 2);

  assert.deepEqual(dedupeTips([{ ...x, status: "won" }, tg]).map((t) => t.id), [x.id]);
  for (const distinct of [
    { line: 411.5, text: "IND W 1st Inns Runs 412 Not" }, { odds: 1.95 }, { units: 2 },
    { match_key: "different fixture" }, { source: "telegram" }, { parent_id: "prior" },
    { posted_at: "2026-12-10T08:27:00Z" }, { text: tg.text + " 1 unit more" },
  ]) assert.equal(dedupeTips([tg, { ...x, ...distinct }]).length, 2);
});

test("dedupeTips: before 20 December an EdgeGod sheet row and its Telegram copy stay separate picks", async () => {
  const { dedupeTips } = await import("../packages/engine/tips.js");
  const sheet = { id: "sheet:edgegod:20261204:aa", source: "sheet", tipster_key: "edgegod", kind: "fancy", market: "team_total_runs",
    team: "England A", side: "over", line: 281.5, action: "back", posted_at: "2026-12-04T07:30:00Z",
    text: "SA vs ENG A\nEngland 282 Yes @ 2 · 1.5u", odds: 2, units: 1.5 };
  const tg = { ...sheet, id: "tg:-1003486087344:1226", source: "telegram", posted_at: "2026-12-04T07:31:00Z",
    text: "England 282 Yes", odds: 1.85 };
  assert.equal(dedupeTips([sheet, tg]).length, 2);
  assert.equal(dedupeTips([sheet, { ...tg, line: 282.5 }]).length, 2);
  assert.equal(dedupeTips([sheet, { ...tg, posted_at: "2026-12-05T07:31:00Z" }]).length, 2);
});


test("dedupeTips: a corrected EdgeGod sheet row replaces the superseded copy", async () => {
  const { dedupeTips } = await import("../packages/engine/tips.js");
  const base = { tipster_key: "edgegod", source: "sheet", tipster_name: "EdgeGod", kind: "fancy", market: "match_total_runs",
    match_key: "Gulf Giants vs Abu Dhabi Knight Riders", start_utc: "2026-12-16T13:00:00Z", team: "", player_name: "", stat: "",
    side: "over", line: 328.5, inn: 0, action: "back", status: "won", units: 1.5, result_value: 402 };
  const old = { ...base, id: "sheet:edgegod:20261216:c6a02f3b8aa7", posted_at: "2026-12-16T12:00:00Z", odds: 1.85, pnl_u: 1.275,
    created_at: "2026-12-16T10:43:51.028845+00:00", text: "Gulf Giants vs Abu Dhabi Knight Riders\nTotal Runs 328.5 @ 1.85 · 1.5u" };
  const cur = { ...base, id: "sheet:edgegod:20261216:157b3ce96756", posted_at: "2026-12-16T14:00:00Z", odds: 1.82, pnl_u: 1.23,
    created_at: "2026-12-16T16:20:04.060206+00:00", text: "Gulf Giants vs Abu Dhabi Knight Riders\nTotal Runs 328.5 @ 1.82 · 1.5u" };
  assert.deepEqual(dedupeTips([old, cur]).map((t) => t.id), [cur.id]);
  // Same teams and pick on the next day is the next meeting, not a correction.
  const next = { ...cur, id: "sheet:edgegod:20261217:111111111111", start_utc: "2026-12-17T13:00:00Z", posted_at: "2026-12-17T14:00:00Z",
    created_at: "2026-12-17T16:20:04Z" };
  assert.equal(dedupeTips([old, next]).length, 2);
  // The sheet day is part of the key even when there is no start time.
  const noStart = (day) => ({ ...cur, start_utc: "", posted_at: `${day}T14:00:00Z`, id: `sheet:x:${day}` });
  assert.equal(dedupeTips([noStart("2026-12-16"), noStart("2026-12-17")]).length, 2);
});

test("IPL auction accepts only an explicit structured bid, without a match", () => {
  const body = { id: "tg:test:2795", source: "telegram", posted_at: "2026-12-12T06:12Z",
    tipster_key: "rocking_bets", match_key: "IPL 2027 Player Auction",
    text: "Bet Type: Player Auction Winning Bid - UNDER ₹5.5 Crore\nEvent: IPL 2027 Player Auction\nPlayer: Rachin Ravindra\nOdds: 1.90" };
  const pick = { intent: "tip", kind: "fancy", market: "ipl_auction_2027_winning_bid",
    side: "under", line: 55_000_000, player_name: "Rachin Ravindra", odds: 1.9 };
  assert.equal(parseTipText(body.text), null);
  assert.equal(normalizeIngestTip(body, null).skip, true);
  assert.ok(normalizeIngestTip({ ...body, match_key: "IPL 2026 Player Auction" }, pick).error);
  assert.ok(normalizeIngestTip(body, { ...pick, odds: null }).error);
  const { tip } = normalizeIngestTip(body, pick);
  assert.deepEqual([tip.status, tip.match_key, tip.match_a, tip.match_b, tip.start_utc, tip.market, tip.odds],
    ["open", "IPL 2027 Player Auction", "", "", null, pick.market, 1.9]);
});

test("dedupeTips: a lead-in, a result line, a short footer and a changed line on the cross-post are each the same bet", async () => {
  const { dedupeTips } = await import("../packages/engine/tips.js");
  const base = { tipster_key: "tc", kind: "fancy", market: "overs_50", team: "Hyderabad", side: "over", line: 286.5, inn: 0, action: "back", status: "lost" };
  const first = { ...base, id: "x:1", source: "twitter", posted_at: "2026-12-14T05:46:28Z", text: "Hyderabad 50 Over Runs 287 Yes ✅️ Available at https://FairWin247.pro #VijayHazare" };
  const leadIn = { ...base, id: "x:2", source: "twitter", posted_at: "2026-12-14T05:48:30Z", text: "They are in the zone to accelerate Hyderabad 50 Over Runs 287 Yes ✅️ Available at https://FairWin247.pro #VijayHazare" };
  assert.deepEqual(dedupeTips([first, leadIn]).map((t) => t.id), ["x:1"]);
  const added = { ...leadIn, text: "Add more Hyderabad 50 Over Runs 287 Yes" };
  assert.equal(dedupeTips([first, added]).length, 2);  // more stake is another bet

  const mumbai = { tipster_key: "en", kind: "fancy", market: "team_total_runs", team: "Mumbai", side: "over", line: 199.5, inn: 0, action: "back", status: "won" };
  const tip = { ...mumbai, id: "x:3", source: "twitter", posted_at: "2026-12-04T11:30:34Z", text: "MUMBAI 200 YES" };
  const done = { ...mumbai, id: "x:4", source: "twitter", posted_at: "2026-12-04T12:32:32Z", text: "Done in 18 overs✅️ Thank You Boys🧡 MUMBAI 200 YES HALF STAKE #SMAT" };
  assert.deepEqual(dedupeTips([tip, done]).map((t) => t.id), ["x:3"]);

  const nz = { tipster_key: "tc", kind: "fancy", market: "match_winner", team: "NZ", side: "over", line: 0.5, inn: 0, action: "back", odds: 4.3, status: "won" };
  const nzX = { ...nz, id: "x:5", source: "twitter", posted_at: "2026-12-09T02:05:13Z", text: "NZ Backed @ 4.3" };
  const nzTg = { ...nz, id: "tg:c:570", source: "telegram", posted_at: "2026-12-09T02:05:36Z", text: "NZ Backed @ 4.3 Take your predictions at FairWin247.pro #AUSvNZ" };
  assert.equal(dedupeTips([nzX, nzTg]).length, 1);

  const sa = { tipster_key: "tc", kind: "fancy", market: "overs_10", team: "South Africa", side: "over", inn: 0, action: "back", status: "won" };
  const saX = { ...sa, id: "x:6", source: "twitter", line: 60.5, posted_at: "2026-12-04T11:51:15Z", text: "SA 10 Over Runs 61 Yes ✅️ Available at https://FairWin247.pro" };
  const saTg = { ...sa, id: "tg:c:556", source: "telegram", line: 61.5, posted_at: "2026-12-04T11:51:33Z", text: "SA 10 Over Runs 62 Yes ✅️ Available at FairWin247.pro" };
  assert.deepEqual(dedupeTips([saX, saTg]).map((t) => t.id), ["tg:c:556"]);
  assert.equal(dedupeTips([saX, { ...saTg, posted_at: "2026-12-04T12:30:00Z" }]).length, 2);  // half an hour later is a new bet
  assert.equal(dedupeTips([saX, { ...saTg, source: "twitter" }]).length, 2);                  // two posts on one channel are two bets
});

test("dedupeTips: of two copies, the one an exit replies to is kept, since it carries the whole position", async () => {
  const { dedupeTips } = await import("../packages/engine/tips.js");
  const draw = { tipster_key: "tc", kind: "fancy", market: "match_draw", team: "", side: "under", line: 0.5, inn: 0, action: "lay", odds: 2.32, status: "lost" };
  const x = { ...draw, id: "x:7", source: "twitter", posted_at: "2026-12-09T08:47:30Z", text: "Draw Laid @ 2.32 #SAWvINDW", pnl_u: -1 };
  const tg = { ...draw, id: "tg:c:574", source: "telegram", posted_at: "2026-12-09T08:47:39Z", text: "Draw Laid @ 2.32 #SAWvINDW", pnl_u: -0.0637 };
  const exit = { id: "repair:exit", tipster_key: "tc", parent_id: "tg:c:574", posted_at: "2026-12-09T09:58:42Z", text: "Exited", status: "unsettled" };
  assert.deepEqual(dedupeTips([x, tg, exit]).map((t) => t.id), ["tg:c:574", "repair:exit"]);
});


test("Boss run-line shorthand keeps its fancy price for any team, not only Melbourne", () => {
  for (const [text, key, team, line, odds, market] of [
    ["Melbourne over 147", "the_boss", "Melbourne", 146.5, 2, "team_total_runs"],
    ["Melbourne Renegades over 147 @ 1.91", "the_boss", "Melbourne Renegades", 146.5, 1.91, "team_total_runs"],
    ["Heat over 194 backed with 2 points", "the_boss", "Heat", 193.5, 2, "team_total_runs"],
    ["Sydney over 177 backed with 5 points", "the_boss", "Sydney", 176.5, 2, "team_total_runs"],
    ["Srilanka women over 190 backed with 2 points", "the_boss", "Srilanka women", 189.5, 2, "team_total_runs"],
    ["Melbourne over 147.5", "the_boss", "Melbourne", 147.5, 1.85, null], // decimal: no Boss rewrite
    ["Melbourne over 147", "another", "Melbourne", 147, 1.85, null], // other tipsters unchanged
    ["Heat over 194 backed with 2 points", "another", "Heat", 194, 1.85, null],
  ]) {
    const pick = parseTipText(tipMarketText(text, key));
    if (market) assert.equal(pick.market, market);
    assert.equal(pick.team, team);
    assert.equal(pick.line, line);
    assert.equal(pick.odds, odds);
  }
});

test("Boss run-line rewrite reads team lines only, the same cases as the Python reader", () => {
  const { cases } = JSON.parse(readFileSync(new URL("../../tests/fixtures/boss_runline_cases.json", import.meta.url), "utf8"));
  for (const c of cases) {
    const out = tipMarketText(c.text, c.tipster);
    assert.equal(out, c.out, c.text);
    if (!c.pick) continue;
    const pick = parseTipText(out);
    assert.deepEqual(Object.fromEntries(Object.keys(c.pick).map((k) => [k, pick[k]])), c.pick, c.text);
  }
  for (const text of ["Total runs over 160", "Match total over 320", "First innings over 165", "Kohli over 100"]) assert.equal(tipMarketText(text, "the_boss"), text);
});

test("a batter's runs line with no stat word is a prop, a side's stays a team total (tips_parse._names_side)", () => {
  for (const [text, name] of [["Warner under 58", "Warner"], ["David Warner Under 57.5 @ 1.90", "David Warner"], ["Virat Kohli over 50.5", "Virat Kohli"]]) {
    const pick = parseTipText(text);
    assert.equal(pick.kind, "prop", text);
    assert.equal(pick.player_name, name, text);
  }
  for (const text of ["Karnataka over 65.5", "Perth over 60.5", "India over 406"]) assert.equal(parseTipText(text).kind, "fancy", text);
});


test("dedupeTips: a newer corrected sheet row wins even when the stale row already has a non-default price", async () => {
  const { dedupeTips } = await import("../packages/engine/tips.js");
  const base = { tipster_key: "edgegod", source: "sheet", tipster_name: "EdgeGod", kind: "prop", market: "", team: "",
    match_key: "Sydney Thunder vs Adelaide Strikers", start_utc: "2026-12-16T08:15:00Z", player_name: "Mark Chapman", stat: "points",
    side: "over", line: 25.5, inn: 0, action: "back", status: "won", units: 1, result_value: 59 };
  const stale = { ...base, id: "sheet:edgegod:20261216:83cd61d0d79b", posted_at: "2026-12-16T12:00:00Z", odds: 2, pnl_u: 1,
    created_at: "2026-12-16T05:00:20.444081+00:00", text: "SYT vs ADS\nMark Chapman 26 yes @ 2 · 1u" };
  const corrected = { ...base, id: "sheet:edgegod:20261216:9084b1fcaad3", posted_at: "2026-12-16T12:00:00Z", odds: 1.83, pnl_u: 0.83,
    created_at: "2026-12-16T09:57:21.413025+00:00", text: "SYT vs ADS\nMark Chapman 26 yes @ 1.83 · 1u" };
  assert.deepEqual(dedupeTips([stale, corrected]).map((t) => t.id), [corrected.id]);
  assert.deepEqual(dedupeTips([corrected, stale]).map((t) => t.id), [corrected.id]);
});


test("dedupeTips: a corrected sheet row replaces its stale row but leaves the Telegram pick separate", async () => {
  const { dedupeTips } = await import("../packages/engine/tips.js");
  const base = { tipster_key: "edgegod", kind: "prop", market: "", team: "", player_name: "Rovman Powell", stat: "points",
    match_key: "MI Emirates vs Dubai Capitals", start_utc: "2026-12-17T14:30:00Z", side: "over", line: 19.5, inn: 0,
    action: "back", status: "lost", result_value: 17 };
  const stale = { ...base, id: "sheet:edgegod:20261217:3ad497103031", source: "sheet", posted_at: "2026-12-17T14:00:00Z",
    odds: 2, units: 1, pnl_u: -1, created_at: "2026-12-17T11:49:38.815267+00:00", text: "MIE vs DC\nRovman Powell 20 Yes @ 2 · 1u" };
  const corrected = { ...stale, id: "sheet:edgegod:20261217:d63676fcd4f5", units: 2, pnl_u: -2,
    created_at: "2026-12-17T18:31:59.827004+00:00", text: "MIE vs DC\nRovman Powell 20 Yes n MI to win @ 2 · 2u" };
  const tg = { ...base, id: "tg:-1003486087344:1223", source: "telegram", posted_at: "2026-12-17T16:45:00Z",
    odds: 2, units: 1, pnl_u: -1, text: "Rovman Powell 20 Yes PPP OVERS @2.00 1U" };
  assert.deepEqual(dedupeTips([stale, tg, corrected]).map((t) => t.id), [tg.id, corrected.id]);
  assert.deepEqual(dedupeTips([corrected, stale, tg]).map((t) => t.id), [corrected.id, tg.id]);
});

test("dedupeTips: from 20 December a sheet row and its channel post are one tip", async () => {
  const { dedupeTips } = await import("../packages/engine/tips.js");
  const sheet = { id: "sheet:s:20261228:aa", source: "sheet", tipster_key: "s", kind: "fancy", market: "overs_20", team: "Adelaide Strikers",
    match_key: "Brisbane Heat vs Adelaide Strikers", start_utc: "2026-12-28T08:15:00+00:00", side: "over", line: 167.5, action: "back",
    status: "won", odds: 1.9, units: 2, pnl_u: 1.8, posted_at: "2026-12-28T08:45:00Z", text: "BH vs AS\nAdelaide 20 Over Runs 168 Yes" };
  const post = { ...sheet, id: "tg:c:1", source: "telegram", market: "team_total_runs", start_utc: "2026-12-28T08:15:00Z",
    posted_at: "2026-12-28T05:19:00Z", text: "Adelaide 168 yes 2U" };
  const ids = (rows) => dedupeTips(rows).map((t) => t.id);
  assert.deepEqual(ids([sheet, post]), [post.id]);                                      // same price: the post is the record
  assert.deepEqual(ids([post, { ...sheet, odds: 1.85 }]), [sheet.id]);                  // two prices: the lower one
  assert.deepEqual(ids([sheet, { ...post, status: "open", pnl_u: null }]), [sheet.id]); // the graded copy counts until the post is graded
  const exit = { id: "repair:x", tipster_key: "s", parent_id: sheet.id, source: "telegram", posted_at: "2026-12-28T09:00:00Z" };
  assert.deepEqual(ids([sheet, post, exit]), [sheet.id, exit.id]);                      // the copy with the exit carries the position
  for (const other of [{ line: 168.5 }, { team: "Brisbane Heat" }, { side: "under" }, { market: "overs_15" }, { tipster_key: "t" },
    { start_utc: "2026-12-29T08:15:00Z" }, { match_key: "Hobart vs Perth" }, { start_utc: null }, { match_key: "" }]) {
    assert.equal(dedupeTips([sheet, { ...post, ...other }]).length, 2, JSON.stringify(other));
  }
  // A post from before the day keeps the count it had, even beside a sheet row dated after it.
  assert.equal(dedupeTips([sheet, { ...post, posted_at: "2026-12-19T18:29:00Z" }]).length, 2);
});

test("dedupeTips: a sheet row that sums an entry and its add-on leaves the two posts", async () => {
  const { dedupeTips } = await import("../packages/engine/tips.js");
  const pick = { tipster_key: "s", kind: "fancy", market: "match_winner", team: "Melbourne Stars", side: "over", line: 0.5, action: "back",
    match_key: "Adelaide Strikers vs Melbourne Stars", start_utc: "2026-12-31T08:15:00Z", status: "lost" };
  const entry = { ...pick, id: "tg:c:8", source: "telegram", odds: 1.91, units: 2, pnl_u: -2, posted_at: "2026-12-31T10:07:00Z", text: "Stars to win 2U" };
  const more = { ...pick, id: "tg:c:10", source: "telegram", odds: 2.78, units: 0.5, pnl_u: -0.5, posted_at: "2026-12-31T10:24:00Z", text: "0.5 more" };
  const sheet = { ...pick, id: "sheet:s:20261231:bb", source: "sheet", odds: 2.5, units: 2.5, pnl_u: -2.5, posted_at: "2026-12-31T08:45:00Z", text: "AS vs MS\nStars" };
  assert.deepEqual(dedupeTips([sheet, entry, more]).map((t) => t.id), [entry.id, more.id]);
});

test("copies at different prices count once, at the lower one", () => {
  const post = (id, odds, source) => ({ id, source, tipster_key: "sample", posted_at: `2026-12-26T10:0${id}:00Z`, kind: "fancy", market: "match_winner", team: "Stars", side: "over",
    line: 0.5, odds, units: 1, status: "won", pnl_u: odds - 1, match_key: "Stars vs Heat", text: "Stars to win" });
  assert.deepEqual(dedupeTips([post("1", 1.9, "telegram"), post("2", 1.7, "twitter")]).map((t) => t.id), ["2"]);
  const before = (row) => ({ ...row, posted_at: row.posted_at.replace("12-26", "12-18") });  // before 20 December the count stays as it was
  assert.deepEqual(dedupeTips([before(post("1", 1.9, "telegram")), before(post("2", 1.7, "twitter"))]).map((t) => t.id), ["1"]);
  assert.deepEqual(dedupeTips([post("1", 1.85, "telegram"), post("2", 2.1, "twitter")]).map((t) => t.id), ["2"]); // 1.85 is the price filled in for a post that names none
});

test("an add-on joins its position instead of counting again", () => {
  const entry = { id: "a", tipster_key: "sample", posted_at: "2026-12-26T10:00:00Z", kind: "fancy", market: "overs_6", team: "Stars", side: "over", line: 44.5,
    action: "back", odds: 2, units: 1, status: "won", pnl_u: 1, match_key: "Stars vs Heat", text: "Stars 6 over 45 yes" };
  const more = { ...entry, id: "b", posted_at: "2026-12-26T10:05:00Z", units: 0.5, pnl_u: 0.5, text: "0.5 More" };
  assert.deepEqual([...addOnPositions([entry, { ...more, parent_id: "a" }])], [["a", { units: 1.5, pnl_u: 1.5 }], ["b", { status: "position_entry", pnl_u: null }]]);
  assert.deepEqual([...addOnPositions([entry, { ...more, text: "Stars 6 over 45 yes, add more" }])].map(([id]) => id), ["a", "b"]);
  // another pick, another day, a reply that adds nothing, or an open entry: left as they are
  for (const other of [{ ...more, line: 50.5 }, { ...more, posted_at: "2026-12-28T10:05:00Z" }, { ...more, parent_id: "a", text: "still on" }])
    assert.equal(addOnPositions([entry, other]).size, 0);
  assert.equal(addOnPositions([{ ...entry, status: "open", pnl_u: null }, { ...more, parent_id: "a" }]).size, 0);
  assert.equal(addOnPositions([entry, more].map((row) => ({ ...row, posted_at: row.posted_at.replace("12-26", "12-18") }))).size, 0);
});

test("a 'More on' post that quotes its pick is added to it, not dropped as a repeat", () => {
  const entry = { id: "a", source: "twitter", tipster_key: "sample", posted_at: "2026-12-26T10:00:00Z", kind: "fancy", market: "match_winner", team: "Stars", side: "over",
    line: 0.5, action: "back", odds: 1.8, units: 1, status: "lost", pnl_u: -1, match_key: "Stars vs Heat", text: "Stars to win @ 1.8" };
  const more = { ...entry, id: "b", posted_at: "2026-12-26T10:40:00Z", odds: 2.4, text: "More on Stars @ 2.40\n\nStars to win @ 1.8" };
  const kept = dedupeTips([entry, more]);
  assert.deepEqual(kept.map((t) => t.id), ["a", "b"]);
  assert.deepEqual([...addOnPositions(kept)], [["a", { units: 2, pnl_u: -2 }], ["b", { status: "position_entry", pnl_u: null }]]);
  assert.equal(dedupeTips([entry, more, { ...more, id: "c", source: "telegram", posted_at: "2026-12-26T10:40:30Z" }]).length, 2);  // the add-on posted twice counts once
  const before = (row) => ({ ...row, posted_at: row.posted_at.replace("12-26", "12-18") });
  assert.equal(dedupeTips([before(entry), before(more)]).length, 1);
});

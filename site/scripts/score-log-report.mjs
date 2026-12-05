// What the score log says: per match and overall, when each reader first showed each score, against the polled record.
//   SUPABASE_URL=… SUPABASE_SERVICE_KEY=… node scripts/score-log-report.mjs [--days 7]
//   node scripts/score-log-report.mjs --file log.jsonl
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { summarise } from "../packages/engine/score-feed.js";
import { scoreLog } from "./score-log-storage.mjs";

const { values: opt } = parseArgs({ options: { days: { type: "string", default: "7" }, file: { type: "string" } } });
let rows = [];
if (opt.file) rows = readFileSync(opt.file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
else {
  const log = scoreLog({ base: String(process.env.SUPABASE_URL || "").replace(/\/+$/, ""), key: process.env.SUPABASE_SERVICE_KEY || "" });
  for (let i = Number(opt.days) - 1; i >= 0; i--) rows = rows.concat(await log.read(new Date(Date.now() - i * 864e5).toISOString().slice(0, 10)));
}
for (const row of summarise(rows)) console.log(JSON.stringify(row));

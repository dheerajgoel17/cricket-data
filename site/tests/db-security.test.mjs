// The database security-advisor migration. These assertions read the SQL, so no database or credentials are needed:
// the functions anon must keep calling stay callable, every other client role loses EXECUTE, every function the
// migrations create has a fixed empty search_path, and the RLS policy predicates are the old ones with a one-per-
// statement wrapper only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const migrationDir = "../../supabase/migrations/";
const migration = read(migrationDir + "20261217_database_security_hardening.sql");
const flat = migration.replace(/\s+/g, " ");
const withoutComments = migration.replace(/--[^\n]*/g, "");
const verifySql = read("../../scripts/verify_db_security.sql");
const operations = read("../../docs/OPERATIONS.md");

const FUNCTIONS = [
  { sig: "public.apply_match_state(text, jsonb, jsonb)", revoke: ["public", "authenticated"], grant: ["anon"] },
  { sig: "public.claim_alerts(text, jsonb, boolean)", revoke: ["public", "authenticated"], grant: ["anon"] },
  { sig: "public.release_alerts(text, jsonb)", revoke: ["public", "authenticated"], grant: ["anon"] },
  { sig: "public.is_ad_admin()", revoke: ["public"], grant: ["anon", "authenticated"] },
  { sig: "public.handle_new_user()", revoke: ["public", "anon", "authenticated"], grant: [] },
  { sig: "public.ad_placements_touch()", revoke: ["public", "anon", "authenticated"], grant: [] },
  { sig: "public.inplay_log_append_only()", revoke: ["public", "anon", "authenticated"], grant: [] },
  { sig: "public.market_log_append_only()", revoke: ["public", "anon", "authenticated"], grant: [] },
  { sig: "public.inplay_log_latest(text[], timestamptz)", revoke: ["public", "anon", "authenticated"], grant: ["service_role"] },
];

test("each known public function gets exactly the intended client grants and an empty search_path", () => {
  const commands = [...migration.matchAll(/\$sql\$([\s\S]*?)\$sql\$/g)].map((m) => m[1].replace(/\s+/g, " ").trim());
  for (const f of FUNCTIONS) {
    assert.ok(commands.includes(`alter function ${f.sig} set search_path = ''`), `${f.sig} search_path`);
    const grants = commands.filter((c) => c.startsWith(`grant execute on function ${f.sig} to `)).map((c) => c.split(" to ")[1]);
    assert.deepEqual(grants, f.grant.length ? [f.grant.join(", ")] : [], `${f.sig} grants`);
    const revokes = commands.filter((c) => c.startsWith(`revoke all on function ${f.sig} from `)).map((c) => c.split(" from ")[1]);
    assert.deepEqual(revokes, [f.revoke.join(", ")], `${f.sig} revokes`);
  }
});

test("the public-key callers still have the role they use", () => {
  // The Worker and alert code deliberately hold only the public anon key + the write token (no service key).
  assert.match(read("../../state/worker.js"), /SUPABASE_ANON_KEY/);
  assert.match(read("../packages/engine/state-sync.js"), /\/rest\/v1\/rpc\/apply_match_state/);
  assert.match(read("../packages/engine/alert-claims.js"), /rpc\("claim_alerts"/);
  assert.match(read("../packages/engine/alert-claims.js"), /rpc\("release_alerts"/);
  // The in-play read-back is the one service-key RPC.
  assert.match(read("../scripts/inplay-log.mjs"), /\/rest\/v1\/rpc\/inplay_log_latest/);
  // is_ad_admin() is referenced by RLS policies for anon and authenticated, so it keeps both grants.
  assert.match(read(migrationDir + "20261112_manual_ads.sql"), /is_ad_admin\(\)/);
  assert.ok(FUNCTIONS.find((f) => f.sig === "public.is_ad_admin()").grant.includes("anon"));
  assert.ok(FUNCTIONS.find((f) => f.sig === "public.is_ad_admin()").grant.includes("authenticated"));
});

test("every function the migrations create is covered and every SECURITY DEFINER one is known", () => {
  const files = readdirSync(new URL(migrationDir, import.meta.url)).filter((f) => f.endsWith(".sql")).sort();
  const all = files.map((f) => read(migrationDir + f)).join("\n");
  const decls = [...all.matchAll(/create\s+(?:or\s+replace\s+)?function\s+([\w.]+)\s*\(([^)]*)\)([\s\S]*?)as\s+\$/gi)]
    .map((m) => ({ name: m[1], header: m[3], args: m[2].replace(/\s+/g, " ").trim() }));
  const definer = [...new Set(decls.filter((d) => /security\s+definer/i.test(d.header)).map((d) => d.name))].sort();
  assert.deepEqual(definer, [
    "public.apply_match_state", "public.claim_alerts", "public.handle_new_user", "public.is_ad_admin", "public.release_alerts",
  ]);
  for (const d of decls) {
    const escaped = d.name.replace(".", "\\.") + "\\s*\\(";
    assert.match(migration, new RegExp(`alter function ${escaped}`), `${d.name} has no search_path fix`);
  }
});

test("the policy rewrite keeps every auth.uid() / is_ad_admin() predicate, wrapped once", () => {
  const files = readdirSync(new URL(migrationDir, import.meta.url)).filter((f) => f.endsWith(".sql") && f < "20261217").sort();
  const found = [];
  for (const f of files) {
    for (const m of read(migrationDir + f).matchAll(/create policy\s+(?:"([^"]+)"|([a-z_][\w]*))\s+on\s+([\w.]+)([\s\S]*?);/gi)) {
      const statement = m[0];
      if (!/auth\.uid\(\)|is_ad_admin\(\)/.test(statement)) continue;
      const name = m[1] || m[2];
      const clause = statement.match(/\b(using|with check)\s*\(([\s\S]*)\)\s*;?\s*$/i);
      assert.ok(clause, `${name}: no using/with check`);
      const original = clause[2].trim();
      const wrapped = original
        .replace(/\bauth\.uid\(\)/g, "(select auth.uid())")
        .replace(/\bpublic\.is_ad_admin\(\)/g, "(select public.is_ad_admin())");
      found.push({ name, wrapped });
    }
  }
  assert.equal(found.length, 20, "the baseline has 20 such policies (10 own-row + 10 ad-admin)");
  for (const p of found) {
    assert.ok(migration.includes(`'${p.wrapped.replace(/'/g, "''")}'`), `${p.name} would change its predicate`);
  }
});

test("the migration only narrows privileges: no table/auth change and no widening statement", () => {
  assert.doesNotMatch(migration, /\b(drop policy|drop table|disable row level security|truncate|delete from)\b/i);
  assert.doesNotMatch(withoutComments, /\bgrant\b[^;]*\bto\s+(public|authenticated)\b[^;]*;/i);
  assert.doesNotMatch(withoutComments, /\bgrant execute on function public\.(apply_match_state|claim_alerts|release_alerts)\b[^;]*\bto\s+authenticated\b/i);
  assert.match(verifySql, /apply_match_state/);
  assert.match(operations, /Database security hardening/);
  assert.match(operations, /Leaked password protection/);
  assert.match(operations, /\*\*Rollback\*\*/);
});

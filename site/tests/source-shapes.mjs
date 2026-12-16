// The source's page state as it is keyed now, from the stored captures in tests/fixtures/source_state (shared with the Python tests). A test that builds a page from
// these keys breaks when the reader no longer reads the shape the source writes, as the wrong revert of 15 Dec 2026 did. Refresh the captures with
// site/scripts/page-shapes.mjs (docs/OPERATIONS.md, "Live scores: page shapes").
import { readFileSync } from "node:fs";

const dir = new URL("../../tests/fixtures/source_state/", import.meta.url);

/** One stored page's state object: home, schedule, match or scorecard. */
export const sourceState = (name) => JSON.parse(readFileSync(new URL(`${name}.json`, dir), "utf8"));

/** That state written into a page the way the source serves it (`app-root-state`, quotes as `&q;`). */
export const sourcePage = (name, state = sourceState(name)) => `<script id="app-root-state" type="application/json">${JSON.stringify(state).replace(/"/g, "&q;")}</script>`;

/** The real key a stored page uses for an endpoint (the first one with that path), host included. */
export function sourceKey(name, path) {
  const k = Object.keys(sourceState(name)).find((x) => x.split("?", 1)[0].split("|", 1)[0].endsWith(path));
  if (!k) throw new Error(`no ${path} key in the ${name} capture`);
  return k;
}

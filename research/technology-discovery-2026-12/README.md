# Reproducible benchmark harness — Fancy.cash technology discovery

Companion to the internal **17 December 2026 technology discovery and R&D report**
(`docs/audit/TECHNOLOGY_DISCOVERY_2026-12-17.md` in the working copy; preserved
unchanged, SHA-256 `6e1c428a527aadf686777f325e971868fb59bbedb39071d9e224fbdec28f772f`).

This folder is a research artefact. It is **not** production code, is not imported by the
site or tests, and must not be added to runtime dependencies or CI. It reads local files
only: no network, credentials, production infrastructure or state are touched. Derived
Parquet files and results are written to `--out`.

## What can be reproduced

- Generated-data footprint: file counts, raw bytes and gzip-6 bytes for the top-level
  JSON, player shards, progression shards and (when present) competition files.
- Existing JavaScript engine: index parse, resolver construction/search, a
  representative player report, all-player-shard load and a cross-player ground scan.
- DuckDB over real Parquet extracts: first and warm median query times for a ground
  leaderboard, a player line, opposition form, cross-match in-play history and one
  match's in-play time series.
- Existing Python JSON scan of the full `value_bets/inplay` archive for comparison.
- Four consistency checks: JS and DuckDB agree on the player line, all player shards
  loaded, the leaderboard top player agrees, and the in-play record count agrees.

It deliberately does **not** reproduce the live-feed sample or GitHub Actions statistics
from the report: those describe a point-in-time external service and are not deterministic
offline measurements. Use the ordinary read-only probes for those.

## Requirements

- Python 3.10+ with the two pinned packages in `requirements.txt` (tested on 3.12.5).
- Node 20+ (tested on 22.24.0) to run the existing engine modules.
- About 2 GB free disk/memory headroom for the full extract stage.
- For the optional mobile page profile: Playwright 1.66, Chromium installed (`npx playwright install chromium`).

Use a throwaway virtual environment; do not install these into the site/runtime project.

```bash
python3 -m venv /tmp/fancy-rd-env
/tmp/fancy-rd-env/bin/python -m pip install -r research/technology-discovery-2026-12/requirements.txt
```

## Inputs

- `--data-dir`: a generated site-data directory (`site/public/data` by default) containing
  `meta.json`, `index.json`, `matches.json`, `p/` and normally `pp/`. Obtain it from a
  normal local site build (`python -m cricket_site.build ...`) or a previous local
  deployment copy. Generated data is intentionally not committed.
- `--archive-dir`: the local `value_bets/inplay` archive (default).
- `--manifest`: optional `data-manifest.json` (defaults to the sibling of `--data-dir`).
  It is used only to record the manifest hash and the number of `ev/` entries.

The exact baseline numbers in the report used the generated build with
`meta.built_at = 2026-12-16T21:06Z` and the in-play archive at commit `5b711afc4`.
A later tree will naturally have more archive lines and a later build; counts and timings
will change by design. The reference result records the input hashes so a rerun can be
identified.

To recover the baseline archive from Git without changing this checkout:

```bash
rm -rf /tmp/fancy-baseline-inplay
mkdir -p /tmp/fancy-baseline-inplay
git archive 5b711afc4 value_bets/inplay | tar -x -C /tmp/fancy-baseline-inplay
```

## Run

```bash
/tmp/fancy-rd-env/bin/python research/technology-discovery-2026-12/benchmark.py \
  --data-dir /path/to/generated/site-data \
  --archive-dir /path/to/value_bets/inplay \
  --out /tmp/fancy-rd-results
```

Useful options:

- `--iterations 30`: repeats after the first query for DuckDB medians (the report used 30).
- `--search-iterations 200`: repeats per resolver query (the report used 200).
- `--manifest /path/to/data-manifest.json`: explicit manifest path.

Exit code is `0` when the four consistency checks pass and `2` otherwise. This is a
verification harness, not a latency gate: timings are informative only.

Example for the baseline archive:

```bash
/tmp/fancy-rd-env/bin/python research/technology-discovery-2026-12/benchmark.py \
  --data-dir /path/to/the/2026-12-16T21:06Z/build \
  --archive-dir /tmp/fancy-baseline-inplay/value_bets/inplay \
  --out /tmp/fancy-rd-baseline
```

## Output

`--out` receives:

- `batting.parquet`, `bowling.parquet`, `inplay_lines.parquet` — flattened, Zstd-compressed
  extracts built from the inputs. They are analysis derivatives, never sources of truth.
- `results.json` — environment, source hashes, data footprint, prepared row counts and
  file sizes, DuckDB timings/answers, JS timings, in-play JSON scan, and checks.

The checked-in [`reference-results-2026-12-17.json`](reference-results-2026-12-17.json) is
one run against the exact baseline inputs on an Apple M1 / 8 GB machine. Absolute timings
vary with machine, OS load and filesystem cache; the checks and input hashes are the
useful reproducibility anchors. Parquet byte counts can vary slightly with Arrow schema
inference/writer versions, so treat them as approximate.

## Method notes

- All timings are single-process, single-run, warm local filesystem cache and no
  concurrency. They are not phone timings, load tests or production SLAs.
- The DuckDB first-query time includes the first query after opening a connection in the
  process, not Python import or data download.
- The ground leaderboard uses T20 at `Wankhede Stadium, Mumbai` since 2024-01-01 with at
  least five innings. The player line is `V Kohli`, T20, runs over 29.5. The in-play
  cross-match example is `Cameron Bancroft`, player-runs lines; the match-series example
  is `2026-12-09-australia-v-new-zealand`. If a later build lacks one of those names, the
  query is still executed and recorded — the harness does not silently substitute data.
- The `.mjs` file imports the existing engine modules from `../../site/packages/engine`
  so the JS side is the real implementation, not a reimplementation.
- No secrets or provider hostnames are required or written.

## Mobile page profile (optional)

`mobile_profile.mjs` loads `/`, `/player/11813` and `/props` in a fresh iPhone 13 Chromium context and records Resource Timing transfer/decoded sizes, FCP/LCP, long tasks and JS heap. It is read-only and uses a passed base URL; no credentials.

```bash
node research/technology-discovery-2026-12/mobile_profile.mjs "$SITE_URL" /tmp/fancy-mobile.json
```

The same viewport, device, script and cache conditions must be used before and after a payload change. It is a lab profile, not field data or a load test.

## Files

| File | Purpose |
|---|---|
| `benchmark.py` | Data flattening, DuckDB comparisons, JS call, result writing |
| `bench_js.mjs` | Existing-engine measurements |
| `mobile_profile.mjs` | Optional Playwright mobile page measurement |
| `requirements.txt` | Pinned research-only Python packages |
| `reference-results-2026-12-17.json` | One checked baseline run, with input hashes |

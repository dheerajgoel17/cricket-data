# Where advanced analytics should live

An evaluation made on 30 December 2026. **Decision: keep the static data files.** Add a database only when a feature needs filters that cannot be precomputed.

## How it works today

`site.yml` builds sharded JSON and deploys it with the app to one Cloudflare Worker (`site/cloudflare/`). The stats engine runs in the browser and in the app. `/data/*`, `/api/*`, `/player/*`, `/fixture/*` and `/venue/*` run the Worker first (scraper blocking, the gate cookie, cache headers), so each such request is billed; other static files are free and unlimited.

## Measured

| What | Value | How |
|---|---|---|
| Worker requests, first load of a player page | 21 (13 data files, 7 API calls, the page) | live site, one load |
| Worker requests while the page stays open | about 10 a minute | live site, one minute |
| Player page download | about 4.5 MB on the wire, of which `matches.json` about 2 MB | live site, one load |
| Data build | 70 s, 200 MB, peak memory 1.35 GB | local, before the per-player pair and phase files |
| Data build with those files | 84 s, 245 MB, peak memory 1.55 GB | local, one run, with the files from the open pull requests |
| Site job build step in CI | 223 s, peak memory 1.8 GB | one CI run |
| Deploy job | 487 s on average, 617 s at most, limit 1500 s | recent runs |

Platform limits that bind first: 100,000 asset files and 25 MiB a file. Today there are about 2,600 files and the largest, `matches.json`, is about 7 MB.

## The options

| Option | What it is | Build work | Query speed | Downloaded per view | Storage and compute | Main risks | Web and app |
|---|---|---|---|---|---|---|---|
| Static shards (today) | Precomputed files, read by the engine on the device | None for what exists; a new view is a new file family | One or two cached files | A player's shard: up to about 100 KB compressed for each pair file, 12 KB for phases | Build time and size grow with the data; no runtime compute | Cannot answer arbitrary filters; every new dimension multiplies size | Works unchanged |
| Worker computes on request | A route reads files and returns one answer | Low to medium: a route around the shared engine, plus caching | One round trip plus parsing (not measured) | Small | CPU per request; 128 MB memory per isolate, so no full ball-by-ball history | Cold starts; a second place the same figures are made | Both call the route |
| R2 for history | Large immutable files in object storage | Medium: upload, versioning, invalidation | Like a static file | Same as static | 10 GB free | Two deploys that can disagree | Same URLs behind the Worker |
| D1 indexed queries | A ball or innings table queried by SQL | High: schema, incremental loads, indexes, a check that it agrees with the files | One round trip to the database region plus the query (not measured) | Smallest | About 11 million balls, roughly 2 to 3 GB (estimate); 5 GB included | A query without an index scans the table and is billed by rows read; migrations; a second source of truth | Both call a route |
| Hybrid | Static for what pages show; D1 or R2 only for drill-downs | Only what the drill-down needs | Static where it matters | Mostly unchanged | Small | Keeping the two in step | Both |

## Cost

Prices used (check before relying on them): Workers Paid, already paid at $5 a month, includes 10 million requests and 30 million CPU ms, then $0.30 a million requests and $0.02 a million CPU ms. R2: 10 GB and 10 million reads free, then $0.36 a million reads. D1: 25 billion rows read, 50 million written and 5 GB included, then $0.001 a million rows read.

**All figures below are estimates.** Actual traffic and CPU time are on the Cloudflare dashboard.

### Today's running cost, without new analytics

Assumed for each visitor a day: one first load (21 requests), three more page views at 3 requests each, and *M* minutes with a page open while matches are live (10 requests a minute). CPU is taken as 2 ms a request.

| Minutes open | 10,000 visitors a day | 50,000 | 100,000 |
|---|---|---|---|
| M = 2 | $2 | $22 | $47 |
| M = 10 | $10 | $63 | $129 |
| M = 30 | $30 | $165 | $333 |

Dollars a month on top of the $5. Polling is the bulk of it. Durable Object requests add at most a few dollars, because the edge cache answers most polls whatever the number of visitors; for the same reason database egress follows the number of data centres, not visitors.

### What each option adds for analytics views

Assumed: two analytics views a visitor a day.

| Option | 10,000 | 50,000 | 100,000 |
|---|---|---|---|
| Static shards (3 files a view) | $0.50 | $3 | $5 |
| Worker computes (20 ms CPU a view) | $0.40 | $2 | $4 |
| R2 behind the Worker | $0.50 | $3 | $8 |
| D1 with indexes (about 1,000 rows a view) | $0.20 | $1 | $2 |
| D1 where each view scans 11 million rows | about $6,600 | about $33,000 | about $66,000 |

The indexed options cost about the same as each other. The difference is engineering and risk, not the bill.

## What to do, in order

1. **Keep static shards** for player and match pages. Head-to-head and phase records fit them.
2. **Cut the first download.** The innings detail columns are most of `matches.json`. Moving the ones a page does not need into their own column file could save about 0.9 MB compressed. Installed app versions read the current shape, so the old column has to stay until they have moved on.
3. **Cut polling requests** before traffic grows: one combined response for the live, in-play and state polls would remove more than half of them. Each feed has its own cache time today, so this needs care.
4. **Add D1 only for a feature that needs free filtering** (for example batter against bowler by season and ground). Load it incrementally, index every query shape, cap rows per request and compare its totals with the static files on every build.
5. **Use R2 when** ball-by-ball history goes online or the asset limits come near.

Serving `/data/*` without the Worker would make those requests free, but it removes the scraper block and the gate cookie. It is not recommended on cost grounds alone.

## Not measured

Worker CPU time per request, real traffic, D1 latency, and page speed on phones.

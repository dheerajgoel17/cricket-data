# Free API Keys Setup

This document lists all free cricket APIs that require signup (no credit card needed).

## Required Free API Keys

### 1. Source D (formerly CricAPI)
**Tier:** Free - 100 requests/day  
**Signup:** https://cricketdata.org/  
**Cost:** Free forever, no credit card required  
**Setup:**
1. Go to https://cricketdata.org/
2. Click "Sign Up" or "Get API Key"
3. Create free account
4. Copy your API key
5. Add to GitHub Actions secrets:
   - Secret name: `CRICKETDATA_API_KEY`
   - Value: Your API key

**GitHub Actions:**
```bash
gh secret set CRICKETDATA_API_KEY
# Paste your key when prompted
```

### 2. Source E Cricket (Optional)
**Tier:** Free tier available (limits vary by provider)  
**Signup:** the provider's site/hub  
**Search for:** "cricket" APIs with free tiers  
**Setup:**
1. Go to the provider's site/
2. Create free account
3. Search for "cricket" in API marketplace
4. Find API with free tier (e.g., "Cricket Live Data")
5. Subscribe to free plan
6. Copy your Source E key
7. Add to GitHub Actions secrets:
   - Secret name: `RAPIDAPI_CRICKET_KEY`
   - Value: Your Source E key

**Note:** Source E has many cricket APIs - choose one with a genuine free tier.

## Local Development

Set environment variables:

```bash
# On Linux/Mac
export CRICKETDATA_API_KEY="your-key-here"
export RAPIDAPI_CRICKET_KEY="your-key-here"

# On Windows
set CRICKETDATA_API_KEY=your-key-here
set RAPIDAPI_CRICKET_KEY=your-key-here

# Then run
cricket-data update --enable-scraper
```

## Match Preview news (optional keys)

Tournament squad lists and availability prose are **not** on Source A match pages. Preview uses free news/search:

| Env | Key needed? | Notes |
|---|---|---|
| `NEWS_RSS_SEARCH_URL` | No | RSS search template with `{q}` (e.g. Google News RSS). Preferred for Preview. |
| `NEWS_SEARCH_URL` | No | DOC artlist JSON search base (host in env only). Backup; rate-limited ~1/5 s. |
| `NEWS_RSS_URL` | No | One or more static cricket RSS URLs (comma-separated). |
| `SEARCH_API_KEY` + `SEARCH_CX` + `SEARCH_API_URL` | Yes (free tier) | Optional programmable search (~100/day typical). Not required. |

Do not use NewsAPI.org free tier in production (their terms disallow it). Paid search APIs are out of scope. Soft tags on headlines are not verified availability.

## Without API Keys

The scraper will work without keys but with limitations:
- **Source A**: Works (uses Playwright headless browser)
- **Source D**: Skipped (requires key)
- **Source E Cricket**: Skipped (requires key)
- **Source B HTML**: Blocked (robots.txt)
- **Source A pages** (the schedule page, match page, `/match-scorecard`; used by `/api/live`): no key; unofficial; ~15 s cache on the site. Not a licence to republish commercially. `$LIVE_SOURCE_BASE` robots Allow; we do not call `/api/*`. Source B's cricket JSON is not used (its match cards trailed its own header). Match-details getIV4 (`tb`/`tp`) = match named squad / XI when listed — **not** tournament availability.
- **Source C**: Blocked (robots.txt)
- **Match Preview news**: empty until `NEWS_SEARCH_URL` / `NEWS_RSS_URL` (or optional search key) are set

With just Source A (no keys needed), you get some matches.  
With Source D key (free), you get reliable match data.

## API Limits & Best Practices

### Source D
- **Limit:** 100 requests/day
- **Strategy:** 
  - Check current matches once every 6 hours (4 requests/day)
  - Fetch match details for new matches only
  - Stay well under limit

### Source E Cricket
- **Limit:** Varies (typically 100-500/day on free tier)
- **Strategy:**
  - Use as backup to Source D
  - Cache results
  - Check docs for specific limits

## Verification

Test your keys:

```bash
# Test Source D
curl "$SRC_D_BASE/v1/currentMatches?apikey=YOUR_KEY&offset=0"

# Should return JSON with match data
```

## Troubleshooting

### "API error: fail"
- Check your API key is correct
- Verify you haven't exceeded daily limit
- Check API status page

### "Source skipped"
- API key not set in environment
- Check secret names match exactly:
  - `CRICKETDATA_API_KEY` (not CRICAPI_KEY or similar)
  - `RAPIDAPI_CRICKET_KEY`

### Rate Limit Exceeded
- Wait 24 hours for reset
- Reduce scraping frequency
- Consider using fewer sources

## Cost Summary

| Source | Cost | Signup | Credit Card | Daily Limit |
|--------|------|--------|-------------|-------------|
| Source A | Free | No | No | Unlimited* |
| Source D | Free | Yes | No | 100 req/day |
| Source E Cricket | Free | Yes | No | Varies |
| Source B HTML | N/A | N/A | N/A | Blocked |
| Source A pages (HTML) | Free | No | No | Unofficial; site live scores |
| Source C | N/A | N/A | N/A | Blocked |

*Subject to rate limiting and polite delay (5 seconds between requests)

## Recommended Setup

**Minimum** (Free, works today):
- No keys: Source A only (some matches)

**Recommended** (Free, 5 minutes setup):
- Source D key: Reliable match data

**Maximum** (Free, 10 minutes setup):
- Source D + Source E: Multiple sources, conflict resolution

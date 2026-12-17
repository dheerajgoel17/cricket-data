#!/usr/bin/env bash
# Tips poll loop: keeps one Actions run polling for ~55 minutes instead of one poll per run.
# Telegram every TIPS_TG_EVERY s (default 30), the full poll (adds X) and settlement every 5 min,
# cursors committed every 10 min and at the end. The scheduler Worker starts the next run once this one ends.
# A failed settle is reported as a GitHub ::error and fails the run, after the rest of the loop and the last cursor commit.
set -u
dur=${TIPS_LOOP_SECONDS:-3300}; tg=${TIPS_TG_EVERY:-30}
start=$SECONDS; last_full=-9999; last_settle=-9999; last_commit=0; settle_failed=0
log=$(mktemp)

commit_cursors() {
  git config user.name "github-actions[bot]"
  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
  git add value_bets/out/tips_poll_state.json value_bets/out/tips_glossary.json 2>/dev/null || git add value_bets/out/tips_poll_state.json || true
  git add value_bets/out/tips_alerts.json 2>/dev/null || true  # open tips past their fixture's end, read by the alerts workflow
  git diff --cached --quiet && return 0
  git commit -qm "chore(tips): advance tipster poll cursors"
  git push -q || { git pull --rebase --autostash -q && git push -q; } || true
}

while :; do
  t=$((SECONDS - start))
  [ "$t" -ge "$dur" ] && break
  if [ $((t - last_full)) -ge 300 ]; then args=(); last_full=$t; else args=(--telegram-only); fi
  python -m value_bets.tips_poll ${args[@]+"${args[@]}"} >"$log" 2>&1 || { echo "poll failed ($t s)"; tail -n 40 "$log"; }
  grep -E '^(X READ FAILED|TG READ FAILED|AI READER)' "$log" | sed "s/$/ ($t s)/"
  grep -q '"collected": [1-9]' "$log" && { echo "poll ($t s):"; grep -E '"(collected|ingest)' "$log"; }
  if [ $((t - last_settle)) -ge 300 ]; then
    last_settle=$t
    git pull -q --rebase --autostash || git rebase --abort 2>/dev/null || true  # match data that landed since this hour-long run began
    if [ -f .tipscache/all_json.zip ] && python -m value_bets.tips_settle --zip .tipscache/all_json.zip --archive-stale; then
      python scripts/download_base_archive.py .tipscache/all_json.zip || echo "archive refresh failed"
    fi
    if [ -f .tipscache/all_json.zip ]; then python -m value_bets.tips_settle --zip .tipscache/all_json.zip --alerts-out value_bets/out/tips_alerts.json; else python -m value_bets.tips_settle --alerts-out value_bets/out/tips_alerts.json; fi ||
      { echo "::error::tips settle failed ($t s)"; settle_failed=$((settle_failed + 1)); }
  fi
  if [ $((t - last_commit)) -ge 600 ]; then last_commit=$t; commit_cursors; fi
  sleep "$tg"
done
commit_cursors
if [ "$settle_failed" -gt 0 ]; then echo "::error::tips settle failed $settle_failed time(s) in this run"; exit 1; fi

#!/usr/bin/env python3
"""Read-only fetch of recent TC Edge Telegram posts to reconcile the four ids missing from the audit export."""
import json
from pathlib import Path
from value_bets import tips_tg_private, tips_poll
tipsters=tips_poll.load_tipsters(Path('config/tipsters.json'))
tc=[t for t in tipsters if t.get('tipster_key')=='tc_edge']
diag={}
posts=tips_tg_private.fetch_private_channels(tc, {}, diagnostics=diag, avatars=False)
sel=[p for p in posts if 625 <= int(p.get('id') or 0) <= 642]
out={'diagnostics':diag,'selected':sel,'count':len(posts)}
Path('/tmp/tips_audit_tc_gap.json').write_text(json.dumps(out,ensure_ascii=False,default=str),encoding='utf-8')
print(json.dumps({'diagnostics':diag,'count':len(posts),'selected':[(p['id'],p.get('posted_at'),(p.get('text') or '')[:80]) for p in sel]},ensure_ascii=False,default=str))

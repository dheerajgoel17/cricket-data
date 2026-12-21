#!/usr/bin/env python3
"""Read-only retry of the X timelines that were rate-limited during the audit export."""
import json, os
from datetime import datetime, timezone
from pathlib import Path
from value_bets import tips_x
out={}
for handle in ('TradeCric','kad75263','iamenaam'):
    for attempt in range(3):
        diag={}
        posts=tips_x.fetch_handle_timeline(handle, since=datetime(2026,12,14,tzinfo=timezone.utc), diagnostics=diag)
        out[handle]={'posts':posts,'diagnostics':diag,'attempt':attempt+1}
        print(handle,'attempt',attempt+1,'posts',len(posts),diag)
        if posts: break
Path('/tmp/tips_audit_x_recheck.json').write_text(json.dumps(out,ensure_ascii=False),encoding='utf-8')

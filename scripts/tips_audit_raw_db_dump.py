#!/usr/bin/env python3
"""One-off read-only raw tips dump for the Nov 1–Dec 21 audit (includes rows hidden by the feed dedupe)."""
import json, os, urllib.parse, urllib.request
from pathlib import Path
base=(os.environ.get('SUPABASE_URL') or '').rstrip('/'); key=(os.environ.get('SUPABASE_SERVICE_KEY') or '').strip()
q=urllib.parse.urlencode({'select':'*','posted_at':'gte.2026-11-01T00:00:00Z','order':'posted_at.asc,id','limit':'5000'})
req=urllib.request.Request(f'{base}/rest/v1/tips?{q}', headers={'apikey':key,'Authorization':f'Bearer {key}','Accept-Encoding':'gzip'})
with urllib.request.urlopen(req, timeout=60) as r:
    raw=r.read()
    if r.headers.get('Content-Encoding','').lower()=='gzip':
        import gzip; raw=gzip.decompress(raw)
rows=json.loads(raw.decode() or '[]')
Path('/tmp/tips_audit_raw_db_nov.json').write_text(json.dumps(rows,ensure_ascii=False),encoding='utf-8')
print(json.dumps({'rows':len(rows)}))

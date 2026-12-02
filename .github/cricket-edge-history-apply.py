import json
import os
import sys
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError

base = os.environ.get('SUPABASE_URL', '').strip().rstrip('/')
token = os.environ.get('SUPABASE_SERVICE_KEY', '').strip()
if not base.startswith('https://') or not token:
    sys.exit('Tips database credentials are unavailable')
old_key, key = 'tc_edge', 'x_the_cricket_edge'
name = 'The Cricket Edge'
profile = 'https://x.com/TheCricEdge0'
avatar = 'https://pbs.twimg.com/profile_images/2111781996196446208/kLspLsOe_400x400.jpg'
old_avatar_path = '/storage/v1/object/public/avatars/tipsters/tc_edge.jpg'
headers = {'apikey': token, 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'}

def request(table, query, method='GET', body=None, prefer=None):
    req = Request(f'{base}/rest/v1/{table}?{urlencode(query)}', method=method,
                  data=json.dumps(body).encode() if body is not None else None,
                  headers={**headers, **({'Prefer': prefer} if prefer else {})})
    try:
        with urlopen(req, timeout=20) as resp:
            payload = resp.read()
    except HTTPError as error:
        sys.exit(f'Tips database {method} {table} returned HTTP {error.code}')
    return json.loads(payload) if payload else []

payload = json.loads(Path('.github/cricket-edge-history-rows.json').read_text())
expected = {row['id']: row for row in payload}
if len(expected) != 39 or len(payload) != 39:
    sys.exit('Expected exactly 39 reviewed records')
if not all(row['url'] == profile or row['url'].startswith(profile + '/status/') for row in payload):
    sys.exit('Unexpected post profile')

ids = 'in.(' + ','.join(sorted(expected)) + ')'
select = {'id': ids, 'select': 'id,source,tipster_key,url,status,pnl_u'}
before = request('tips', select)
if len(before) != 39 or not all(
    row['source'] == 'twitter' and row['tipster_key'] in (old_key,key)
    and all(row[k] == expected[row['id']][k] for k in ('url','status','pnl_u'))
    for row in before
):
    sys.exit('Reviewed history does not match the live database')
print(f'Verified {len(before)} records, {sum(row["tipster_key"] == old_key for row in before)} to move')
if os.environ.get('DRY_RUN') == 'true':
    sys.exit(0)

request('tipsters', {'on_conflict': 'tipster_key'}, 'POST',
        {'tipster_key': key, 'name': name, 'avatar': avatar, 'url': profile, 'sources': ['twitter']},
        'resolution=merge-duplicates,return=minimal')
request('tips', {'id': ids, 'tipster_key': f'eq.{old_key}', 'source': 'eq.twitter'}, 'PATCH',
        {'tipster_key': key, 'tipster_name': name})
meta = request('tipsters', {'tipster_key': f'eq.{old_key}', 'select': 'sources,avatar,url'})
if len(meta) == 1 and meta[0]['url'] == profile:
    restore = {'url': '', 'sources': [source for source in meta[0]['sources'] if source != 'twitter']}
    if meta[0]['avatar'] == avatar:
        restore['avatar'] = base + old_avatar_path
    request('tipsters', {'tipster_key': f'eq.{old_key}', 'url': f'eq.{profile}'}, 'PATCH', restore)
after = request('tips', select)
if len(after) != 39 or any(row['tipster_key'] != key for row in after):
    sys.exit('Profile transfer remains incomplete')
print('Verified all 39 rows on The Cricket Edge without changing their grades')

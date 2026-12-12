import hashlib,json,os,re,sys,urllib.request,urllib.error,urllib.parse
from datetime import datetime,timezone
from value_bets.tips_settle import tip_pnl_u
base=os.environ['SUPABASE_URL'].rstrip('/')
key=os.environ['SUPABASE_SERVICE_KEY']
assert urllib.parse.urlsplit(base).scheme=='https' and key
endpoint=base+'/rest/v1/tips'
def req(method, filters, body=None):
 url=endpoint+'?'+urllib.parse.urlencode(filters)
 h={'apikey':key,'Authorization':'Bearer '+key,'Content-Type':'application/json','Prefer':'return=representation'}
 try:
  with urllib.request.urlopen(urllib.request.Request(url,data=None if body is None else json.dumps(body).encode(),headers=h,method=method),timeout=25) as f:
   raw=f.read()
   return json.loads(raw) if raw else []
 except urllib.error.HTTPError as e:
  sys.exit(f'Guarded Tips request returned HTTP {e.code}. No private response printed.')
# Original and direct reply: https://t.me/Rockingbets0105/2791 and /2792.
# 08:51:26Z -> 08:53:59Z, 153 seconds.
def norm(x): return re.sub(r'[^a-z0-9]','',str(x).lower())
rows=req('GET', [('select','id,source,posted_at,text,match_key,team,status,result_value,pnl_u,parent_id,units,odds,action,updated_at'),
 ('tipster_key','eq.rocking_bets'),('kind','eq.fancy'),('market','eq.team_total_sixes'),('side','eq.under'),('line','eq.5.5'),
 ('posted_at','gte.2026-12-11T08:51:00Z'),('posted_at','lt.2026-12-11T08:52:00Z'),('limit','8')])
if len(rows)!=1: sys.exit(f'Expected exactly one source record, got {len(rows)}.')
t=rows[0]
if not (t['id'].lower()=='tg:rockingbets0105:2791' and t['source']=='telegram' and
        norm(t['team']) in {'indiaawomen','indiaa','indiaaw'} and norm(t['match_key']) in
        {'indiaawomenvsenglandawomen','englandawomenvsindiaawomen','indiaavsenglanda','englandavsindiaa'} and
        not t['parent_id'] and t['status']=='lost' and t['result_value']==11 and t['action']=='back' and
        re.search(r"\bIndia\s+A\s+sixes\s+under\s+5\.5\b",t['text'] or '',re.I)):
 sys.exit('Could not prove the exact original; nothing written.')
if (t['units'], t['pnl_u']) == (0.5,-0.5):
 print('Already verified: Lost, 11, 0.5u and -0.5u. No write.')
 sys.exit(0)
if (t['units'],t['pnl_u']) != (1,-1): sys.exit('Unexpected historical stake or result; nothing written.')
guards=[('id','eq.'+t['id']),('tipster_key','eq.rocking_bets'),('status','eq.lost'),('result_value','eq.11'),
        ('units','eq.1'),('pnl_u','eq.-1'),('parent_id','is.null'),('select','id,status,result_value,units,pnl_u')]
if t['updated_at']: guards.append(('updated_at','eq.'+t['updated_at']))
out=req('PATCH',guards,{'units':0.5,'pnl_u':-0.5,'updated_at':datetime.now(timezone.utc).isoformat()})
if len(out)!=1 or (out[0]['id'],out[0]['status'],out[0]['result_value'],out[0]['units'],out[0]['pnl_u']) != (t['id'],'lost',11,0.5,-0.5):
 sys.exit('Stake change not verified; inspect before retrying.')
print('Verified original only: Lost, score 11, stake 0.5u, P&L -0.5u. No new card.')

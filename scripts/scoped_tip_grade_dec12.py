import hashlib,json,os,re,sys,urllib.request,urllib.error,urllib.parse
from datetime import datetime,timezone
from value_bets.tips_settle import tip_pnl_u
base=os.environ['SUPABASE_URL'].rstrip('/')
key=os.environ['SUPABASE_SERVICE_KEY']
assert urllib.parse.urlsplit(base).scheme=='https' and key
endpoint=base+'/rest/v1/tips'
def req(method, filters, body=None):
 url=endpoint+'?'+urllib.parse.urlencode(filters)
 h={'apikey':key,'Authorization':'Bearer '+key,'Content-Type':'application/json','Prefer':'resolution=merge-duplicates,return=representation' if method=='POST' else 'return=representation'}
 try:
  with urllib.request.urlopen(urllib.request.Request(url,data=None if body is None else json.dumps(body).encode(),headers=h,method=method),timeout=25) as f:
   raw=f.read()
   return json.loads(raw) if raw else []
 except urllib.error.HTTPError as e:
  sys.exit(f'Guarded Tips request returned HTTP {e.code}. No private response printed.')
# Use only the verified same-fixture original. The 2.14 quote is a manually supplied estimate,
# not an exact execution; the site must show the approximate-price label before applying.
def fold(s): return re.sub(r'[^a-z0-9]','',str(s).lower())
fields='id,source,tipster_key,posted_at,text,match_key,kind,market,side,line,odds,units,action,status,result_value,pnl_u,parent_id,settled_at,updated_at'
rows=req('GET', [('select',fields),('tipster_key','eq.tc_edge'),('kind','eq.fancy'),('market','eq.match_draw'),('side','eq.under'),('line','eq.0.5'),('action','eq.lay'),('odds','eq.2.32'),
 ('posted_at','gte.2026-12-09T08:47:00Z'),('posted_at','lt.2026-12-09T08:48:00Z'),('limit','4')])
if len(rows)!=1: sys.exit(f'Expected exactly one match, got {len(rows)}; nothing written.')
t=rows[0]
if (fold(t['match_key']) not in {'sawvsindw','southafricawomenvsindiawomen','southafricavsindia'}
        or not re.search(r'\bdraw\s+laid\s+@\s*2\.32\b',t['text'] or '',re.I)
        or t['parent_id'] or t['units']!=1 or t['status'] not in ('open','unsettled') or t['result_value'] is not None
        or t['pnl_u'] is not None):
 sys.exit('Unexpected fixture, stake, or prior settlement. Nothing written.')
at='2026-12-09T09:58:42+00:00'
if t['settled_at'] and datetime.fromisoformat(t['settled_at'].replace('Z','+00:00'))!=datetime.fromisoformat(at):
 sys.exit('Existing settlement differs; not applying.')
odds=2.14
pnl=round((1 - t['odds']/odds) * t['units'] / (t['odds'] - 1),4)
assert pnl == -0.0637
stamp=hashlib.sha256(json.dumps(t,sort_keys=True,separators=(',',':')).encode()).hexdigest()
expected=os.getenv('PREVIEW_SHA256','').strip()
print(json.dumps({'mode':'apply' if expected else 'preview','plan_sha256':stamp,'case':'Dec 9 India Women Test draw lay','was':t['status'],'estimate':odds,'estimated_pnl_u':pnl}))
if not expected: sys.exit(0)
if expected!=stamp: sys.exit('Parent changed since preview; nothing written.')
u={'id':'repair:tc_edge:2026-12-09-draw-exit','source':t['source'],'tipster_key':'tc_edge','posted_at':at,'parent_id':t['id'],'status':'unsettled','odds':odds,
   'text':'Exited\n[Estimated exit price from owner-provided odds history, Dec 9 15:28 IST]'}
# One singly linked audit record, not a new card or another graded selection.
child=req('POST',[('select','id,parent_id,odds')],u)
if len(child)!=1 or (child[0]['id'],child[0]['parent_id'],child[0]['odds']) != (u['id'],t['id'],odds):
 sys.exit('Linked estimate record not verified. Inspect before retry.')
guards=[('id','eq.'+t['id']),('status','eq.'+t['status']),('parent_id','is.null'),('tipster_key','eq.tc_edge'),
        ('result_value','is.null'),('pnl_u','is.null'),('select','id,status,result_value,pnl_u,settled_at')]
if t['updated_at']: guards.append(('updated_at','eq.'+t['updated_at']))
result=req('PATCH',guards,{'status':'lost','result_value':None,'pnl_u':pnl,'settled_at':at,'updated_at':datetime.now(timezone.utc).isoformat()})
if len(result)!=1 or (result[0]['id'],result[0]['status'],result[0]['result_value'],result[0]['pnl_u'])!=(t['id'],'lost',None,pnl):
 sys.exit('Parent exit was not verified; inspect before retrying.')
print('Verified: one original now exited with estimated 2.14, P&L -0.0637u. No result score or new card.')

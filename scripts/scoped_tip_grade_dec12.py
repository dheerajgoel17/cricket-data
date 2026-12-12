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
fields='id,source,tipster_key,posted_at,text,match_key,match_a,match_b,kind,market,team,inn,side,line,odds,units,action,status,result_value,pnl_u,parent_id,settled_at,updated_at'
filters=[('select',fields),('tipster_key','eq.tc_edge'),('kind','eq.fancy'),('posted_at','gte.2026-12-06T18:20:00Z'),('posted_at','lt.2026-12-10T11:12:00Z'),('line','in.(294.5,370.5,411.5)'),('limit','40')]
rows=req('GET',filters)
if len(rows)>=40: sys.exit('Unexpected candidate volume; stopped.')
def norm(x): return re.sub(r'[^a-z0-9]','',str(x).lower())
def minute(t):
 return datetime.fromisoformat(t['posted_at'].replace('Z','+00:00')).astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M')
specs=[
 ('Perth day 1',294.5,294,'won',{'2026-12-06T18:23','2026-12-06T18:24'}, {'ausvsnz','australiavsnewzealand'},'day_1_runs',r'\b295\s+(?:runs\s+)?not\b'),
 ('India W 370.5',370.5,457,'lost',{'2026-12-10T08:22'}, {'sawvsindw','southafricawomenvsindiawomen','southafricavsindia'},'team_total_runs',r'\b371\s+not\b'),
 ('India W 411.5',411.5,457,'lost',{'2026-12-10T11:08'}, {'sawvsindw','southafricawomenvsindiawomen','southafricavsindia'},'team_total_runs',r'\b412\s+not\b'),
]
plan=[]; preview=[]
for label,line,value,want,times,fixtures,market,quote in specs:
 near=[t for t in rows if t['line']==line and minute(t) in times]
 matches=[t for t in near if norm(t['match_key']) in fixtures and t['market']==market and not t['parent_id'] and
          t['side']=='under' and re.search(quote,t['text'] or '',re.I) and
          (market=='day_1_runs' or (norm(t['team']) in {'indw','indiaw','indiawomen','india'} and int(t['inn'] or 0) in (0,1)))]
 if not 1<=len(matches)<=2 or len(matches)!=len(near) or (len(matches)==2 and {t['source'] for t in matches}!={'telegram','twitter'}):
  print(json.dumps({'case':label,'rows_in_minute':len(near),'safely_matched':len(matches),'details':[{k:t[k] for k in ('source','market','team','match_key','inn','side','line','status')} for t in near]}))
  sys.exit('A target could not be uniquely and safely verified. Nothing written.')
 if len(matches)==2 and len({(float(t.get('odds') or 0),float(t.get('units') or 0)) for t in matches})!=1:
  sys.exit(f'{label}: cross-post price or stake differs; stopped before writing.')
 settled=[t for t in matches if t['status']==want and t['result_value']==value]
 if any(t['status']!='open' or t['result_value'] is not None for t in matches if t not in settled):
  sys.exit(f'{label}: unexpected prior result or cash-out; stopped before writing.')
 if len(settled)>1: sys.exit(f'{label}: already counted twice; stopped before writing.')
 chosen=settled[0] if settled else sorted(matches,key=lambda t:(t['source']!='telegram',minute(t),t['id']))[0]
 pnl=tip_pnl_u(want,chosen['odds'],action=chosen['action'] or 'back',units=chosen['units'] or 1)
 if not settled: plan.append((label,chosen,value,want,pnl))
 preview.append({'case':label,'matched_copies':len(matches),'counted_source':chosen['source'],'was':chosen['status'],'grade':want,'result':value,'pnl_u':pnl,'other_copies_left_unchanged':len(matches)-1})
stamp=hashlib.sha256(json.dumps({'plan':plan,'matching_rows':rows},sort_keys=True,separators=(',',':')).encode()).hexdigest()
approved=os.getenv('PREVIEW_SHA256','').strip()
print(json.dumps({'mode':'apply' if approved else 'preview','plan_sha256':stamp,'cases':preview,'writes_planned':len(plan)},indent=2))
if not approved: sys.exit(0)
if approved!=stamp: sys.exit('Rows changed since preview; nothing written.')
for label,t,value,want,pnl in plan:
 cond=[('id','eq.'+t['id']),('tipster_key','eq.tc_edge'),('status','eq.open'),('parent_id','is.null'),('result_value','is.null'),('market','eq.'+t['market']),('line','eq.'+str(t['line'])),('select','id,status,result_value,pnl_u')]
 if t['updated_at']: cond.append(('updated_at','eq.'+t['updated_at']))
 patch={'status':want,'result_value':value,'pnl_u':pnl,'settled_at':datetime.now(timezone.utc).isoformat()}
 out=req('PATCH',cond,patch)
 if len(out)!=1 or out[0]['id']!=t['id'] or (out[0]['status'],out[0]['result_value'],float(out[0]['pnl_u']))!=(want,value,pnl):
  sys.exit(f'{label}: write could not be verified, inspect state before retrying.')
 print(json.dumps({'verified_write':label,'status':want,'result':value,'pnl_u':pnl}))

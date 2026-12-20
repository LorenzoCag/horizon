"""Contractor profile: USAspending recipient records plus Lobbying Disclosure Act filings."""
import datetime,hashlib,json,re,subprocess,threading,time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote,urlencode

API='https://api.usaspending.gov/api/v2/'
LDA='https://lda.gov/api/v1/filings/'
pool=ThreadPoolExecutor(6)
locks=[threading.Lock() for _ in range(16)]
SUFFIX=r'\b(INCORPORATED|INC|CORPORATION|CORPORORATION|CORP|COMPANY|CO|LLC|L\.L\.C|LLP|LP|LTD|LIMITED|PLC|THE|HOLDINGS?)\b'

def short(name):
    """Lobbying search term: a broad contains-search. Exact matching is normalize() in public/profile.js."""
    s=re.sub(SUFFIX,' ',re.sub(r'[^A-Z0-9 ]',' ',name.upper().replace('&',' AND ')))
    s=re.sub(r'( AND)+$','',' '.join(s.split()))
    # Search on the words before an ampersand: lda.gov stores "&" literally, and exact matching happens in the browser.
    head=s.split(' AND ')[0]
    return head if len(head)>=4 else s

def curl(url,body=None,timeout=50):
    cmd=['curl','-fsSL','--max-time',str(timeout),'--retry','1',url]
    if body is not None:cmd+=['-H','Content-Type: application/json','-d',json.dumps(body)]
    return json.loads(subprocess.check_output(cmd))

def cached(name,ttl,make):
    path=Path('data')/name
    if path.exists() and time.time()-path.stat().st_mtime<ttl:return json.loads(path.read_text())
    try:value=make()
    except Exception as e:
        print(name,e,flush=True)
        if path.exists():return json.loads(path.read_text())
        raise
    if value.get('complete',True):
        tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(value));tmp.replace(path)
    return value

def resolve(uei):
    """Find the recipient hash for a UEI, preferring the entity itself over a parent rollup."""
    rows=[r for r in curl(API+'recipient/',dict(keyword=uei,award_type='contracts',limit=10))['results'] if r.get('uei')==uei]
    rows.sort(key=lambda r:r['recipient_level']=='P')
    if not rows:raise LookupError(uei)
    return rows[0]['id']

def lobbying(names):
    """Quarterly reports for the last three calendar years whose client name contains a search term."""
    year=datetime.date.today().year
    def fetch(term):
        def make():
            out,complete=[],True
            for y in range(year-2,year+1):
                url=LDA+'?'+urlencode(dict(client_name=term,filing_year=y,page_size=25))
                for _ in range(8):
                    d=curl(url,timeout=30)
                    for f in d['results']:
                        if f['filing_type'] in ('RR','RA'):continue
                        out.append(dict(uuid=f['filing_uuid'],type=f['filing_type'],year=f['filing_year'],period=f['filing_period'],
                            posted=f['dt_posted'],registrant=f['registrant']['name'],registrant_id=f['registrant']['id'],
                            client=f['client']['name'],client_id=f['client']['id'],income=f['income'],expenses=f['expenses'],
                            url=f['filing_document_url'],
                            issues=sorted({a['general_issue_code_display'] for a in f['lobbying_activities'] if a.get('general_issue_code_display')}),
                            entities=sorted({g['name'] for a in f['lobbying_activities'] for g in a.get('government_entities') or [] if g.get('name')})))
                    url=d['next']
                    if not url:break
                else:complete=False
            return dict(filings=out,complete=complete,term=term)
        return cached('lobby-'+hashlib.sha256(term.encode()).hexdigest()[:24]+'.json',7*86400,make)
    terms=list(dict.fromkeys(t for t in map(short,names) if len(t)>=3))
    results=[fetch(t) for t in terms]
    seen,filings=set(),[]
    for r in results:
        for f in r['filings']:
            if f['uuid'] not in seen:seen.add(f['uuid']);filings.append(f)
    return dict(filings=filings,terms=terms,complete=all(r['complete'] for r in results))

def build(rid):
    today=datetime.date.today()
    fy=today.year+int(today.month>=10)
    info=curl(API+'recipient/'+quote(rid,safe='')+'/?year=all')
    f={'award_type_codes':list('ABCD'),'recipient_id':rid,'time_period':[{'start_date':'2017-10-01','end_date':today.isoformat()}]}
    recent={**f,'time_period':[{'start_date':f'{fy-5}-10-01','end_date':today.isoformat()}]}
    jobs=dict(
        years=pool.submit(curl,API+'search/spending_over_time/',dict(filters=f,group='fiscal_year')),
        agencies=pool.submit(curl,API+'search/spending_by_category/awarding_agency/',dict(filters=recent,limit=10)),
        products=pool.submit(curl,API+'search/spending_by_category/psc/',dict(filters=recent,limit=8)),
        awards=pool.submit(curl,API+'search/spending_by_award/',dict(filters=recent,limit=25,sort='Award Amount',order='desc',
            fields=['Award ID','Award Amount','Awarding Agency','Start Date','End Date','Description','generated_internal_id','Last Modified Date'])),
        family=pool.submit(curl,API+'recipient/children/'+quote(info['parent_uei'],safe='')+'/?year=all') if info.get('parent_uei') else None,
        lobbying=pool.submit(lobbying,[info['name'],*([info['parent_name']] if info.get('parent_name') else [])]))
    out=dict(recipient=info,date=datetime.datetime.now(datetime.timezone.utc).date().isoformat(),errors=[],fy=fy)
    for k,j in jobs.items():
        if j is None:out[k]=None;continue
        try:
            r=j.result()
            out[k]=r if k in ('family','lobbying') else r['results']
        except Exception as e:
            print('profile',k,e,flush=True);out[k]=None;out['errors'].append(k)
    if out['family']:out['family']=sorted(out['family'],key=lambda c:-(c.get('amount') or 0))[:25]
    out['complete']=not out['errors']
    return out

def profile(key):
    """key is a 12-character UEI or a USAspending recipient hash."""
    if re.fullmatch(r'[A-Z0-9]{12}',key):
        rid=cached('rid-'+key+'.json',30*86400,lambda:dict(id=resolve(key)))['id']
    elif re.fullmatch(r'[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}-[CPR]',key):rid=key
    else:raise ValueError()
    with locks[int(hashlib.sha256(rid.encode()).hexdigest()[:4],16)%len(locks)]:
        return json.dumps(cached('profile-'+rid+'.json',86400,lambda:build(rid))).encode()

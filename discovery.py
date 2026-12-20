"""Daily, on-demand national sample. Only server-selected award IDs reach the API."""
import calendar
import concurrent.futures
import datetime
import json
import subprocess
import threading
import time
from pathlib import Path
from urllib.parse import quote

agencies=['Department of Labor','Environmental Protection Agency','National Science Foundation',
          'Smithsonian Institution','National Archives and Records Administration',
          'Small Business Administration','Department of Education','Department of the Interior']
workers=concurrent.futures.ThreadPoolExecutor(4)
lock=threading.Lock()
running=set()

def competition(award):
    url='https://api.usaspending.gov/api/v2/awards/'+quote(award,safe='')+'/'
    d=json.loads(subprocess.check_output(['curl','-fsSL','--max-time','20',url]))
    if d.get('generated_unique_award_id')!=award:raise ValueError(award)
    latest=d.get('latest_transaction_contract_data') or {}
    return {'offers':latest.get('number_of_offers_received'),
            'competition':latest.get('extent_competed_description'),
            'reason':latest.get('other_than_full_and_open_description')}

def ranges(year):
    today=datetime.date.today()
    for m in [10,11,12,*range(1,10)]:
        y=year-int(m>=10)
        if datetime.date(y,m,1)>today:continue
        yield f'{y}-{m:02}',dict(start_date=f'{y}-{m:02}-01',end_date=min(today,datetime.date(y,m,calendar.monthrange(y,m)[1])).isoformat()),None
    for name in agencies:
        yield name,dict(start_date=f'{year-1}-10-01',end_date=min(today,datetime.date(year,9,30)).isoformat()),name

def scan(year,query,fields):
    jobs={}
    for key,period,name in ranges(year):
        filters=dict(award_type_codes=list('ABCD'),time_period=[period])
        if name:filters['agencies']=[dict(type='awarding',tier='toptier',name=name)]
        jobs[key]=workers.submit(query,'spending_by_transaction',filters,fields=fields,
                                 limit=10 if name else 25,sort='Transaction Amount',order='desc')
    actions={}
    checks={}
    errors=[]
    for key,job in jobs.items():
        try: rows=job.result()
        except Exception:
            errors.append(key)
            continue
        selected=set()
        for a in rows:
            award=a.get('generated_internal_id')
            if not award or (a.get('Transaction Amount') or 0)<=0:continue
            actions[(award,a.get('Mod'),a.get('Action Date'),a['Transaction Amount'])]=a
            if len(selected)<2:
                selected.add(award)
                if award not in checks:checks[award]=workers.submit(competition,award)
    details={}
    for award,job in checks.items():
        try:details[award]=job.result()
        except Exception:errors.append(award)
    return dict(actions=list(actions.values()),details=details,errors=errors,attempted=len(checks),
                scanned=datetime.datetime.now(datetime.timezone.utc).isoformat())

def feed(year,query,fields):
    path=Path('data')/f'discovery-{year}.json'
    def refresh():
        try:
            result=scan(year,query,fields)
            tmp=path.with_suffix('.tmp')
            tmp.write_text(json.dumps(result))
            tmp.replace(path)
        finally:
            with lock:running.discard(year)
    with lock:
        old=json.loads(path.read_text()) if path.exists() else {}
        ttl=1800 if old.get('errors') else 86400
        if year not in running and (not old or time.time()-path.stat().st_mtime>=ttl):
            running.add(year)
            threading.Thread(target=refresh,daemon=True).start()
        return json.dumps({**old,'pending':year in running,'agencies':agencies}).encode()

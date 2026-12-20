"""Local viewer for US federal prime contract actions."""
from concurrent.futures import ThreadPoolExecutor
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from discovery import feed
from contractor import profile
from urllib.parse import urlparse,parse_qs
import datetime,hashlib,json,re,subprocess,threading,time

today=datetime.date.today()
current_fy=today.year+int(today.month>=10)
CACHE=Path('data')
CACHE.mkdir(exist_ok=True)
pool=ThreadPoolExecutor(8)
locks=[threading.Lock() for _ in range(31)]
fields=['Award ID','Action Date','Recipient Name','Recipient UEI','Transaction Amount','Transaction Description','Awarding Agency','Awarding Sub Agency','Funding Agency','pop_city_name','pop_state_code','pop_country_name','product_or_service_description','product_or_service_code','Mod','generated_internal_id']
def query(endpoint,filters,**options):
    payload=json.dumps(dict(filters=filters,**options))
    cmd=['curl','-fsSL','--max-time','50','--retry','1','https://api.usaspending.gov/api/v2/search/'+endpoint+'/', '-H','Content-Type: application/json','-d',payload]
    result=json.loads(subprocess.check_output(cmd))
    return result['results']

def get(year,scope='',value='',page=1):
    key=hashlib.sha256(json.dumps([year,scope,value,page]).encode()).hexdigest()
    path=CACHE/(key+'.json')
    with locks[int(key[:4],16)%len(locks)]:
        if path.exists() and time.time()-path.stat().st_mtime<86400:return path.read_bytes()
        f={'award_type_codes':list('ABCD'),'time_period':[{'start_date':f'{year-1}-10-01','end_date':f'{year}-09-30'}]}
        if scope=='state':f['place_of_performance_locations']=[dict(country='USA',state=value)]
        elif scope=='agency':f['agencies']=[dict(type='awarding',tier='toptier',name=value)]
        elif scope=='vendor':f['recipient_search_text']=[value]
        elif scope=='psc':f['psc_codes']=[value]
        elif scope=='search':f['keywords']=[value]
        elif scope:raise ValueError()
        calls={'transactions':('spending_by_transaction',dict(fields=fields,limit=50,page=page,sort='Transaction Amount',order='desc'))}
        if page==1:
            calls.update(months=('spending_over_time',dict(group='month')),awards=('spending_by_award_count',{}),states=('spending_by_geography',dict(scope='place_of_performance',geo_layer='state')))
            for k in ('recipient','awarding_agency','psc'):
                calls[k]=('spending_by_category/'+k,dict(limit=100))
        jobs={k:pool.submit(query,p,f,**args) for k,(p,args) in calls.items()}
        data={'date':datetime.datetime.now(datetime.timezone.utc).date().isoformat()}
        for k,j in jobs.items():
            try:data[k]=j.result()
            except Exception as e:print(k,e,flush=True);data[k]=None
        if None in data.values() and path.exists():return path.read_bytes()
        raw=json.dumps(data).encode()
        if None not in data.values():path.write_bytes(raw)
        return raw

class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args):super().__init__(*args,directory='public')
    def do_GET(self):
        url=urlparse(self.path)
        if url.path not in ('/api','/discovery','/profile'):return super().do_GET()
        q={k:v[0] for k,v in parse_qs(url.query).items()}
        if url.path=='/profile':
            try:body=profile(q.get('id',''))
            except ValueError:return self.send_error(400)
            except LookupError:return self.send_error(404)
            except Exception as e:print('profile',e,flush=True);return self.send_error(502)
            return self.json(body)
        try:
            year=int(q.get('year',2025));page=int(q.get('page',1))
            if year not in range(2022,current_fy+1) or not 1<=page<=100 or len(q.get('value',''))>200:raise ValueError()
            body=feed(year,query,fields) if url.path=='/discovery' else get(year,q.get('scope',''),q.get('value',''),page)
        except ValueError:return self.send_error(400)
        self.json(body)
    def json(self,body):
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(body)
if __name__=='__main__':ThreadingHTTPServer(('127.0.0.1',8765),Handler).serve_forever()

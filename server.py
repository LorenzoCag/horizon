import concurrent.futures, datetime, email.utils, html, json, re, subprocess, threading, time
import xml.etree.ElementTree as ET
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

sources = [
 ('Ukrainska Pravda','Ukraine','🇺🇦',31,49,'www.pravda.com.ua/rss/eng/'),
 ('The Moscow Times','Russia','🇷🇺',65,59,'www.themoscowtimes.com/rss/news'),
 ('Jerusalem Post','Israel','🇮🇱',35,31,'www.jpost.com/rss/rssfeedsfrontpage.aspx'),
 ('OC Media','Georgia','🇬🇪',44,42,'oc-media.org/feed/'),
 ('Dawn','Pakistan','🇵🇰',70,30,'www.dawn.com/feeds/home'),
 ('Premium Times','Nigeria','🇳🇬',8,9,'www.premiumtimesng.com/feed'),
 ('Rappler','Philippines','🇵🇭',122,12,'www.rappler.com/feed/'),
 ('South China Morning Post','Hong Kong','🇭🇰',114,23,'www.scmp.com/rss/91/feed'),
 ('Buenos Aires Times','Argentina','🇦🇷',-64,-34,'www.batimes.com.ar/feed'),
 ('Brasil de Fato','Brazil','🇧🇷',-50,-11,'www.brasildefato.com.br/rss'),
 ('France 24','France','🇫🇷',2,46,'www.france24.com/en/rss'),
 ('The Guardian','United Kingdom','🇬🇧',-4,55,'www.theguardian.com/world/rss'),
 ('NPR','United States','🇺🇸',-99,39,'feeds.npr.org/1004/rss.xml'),
 ('The Japan Times','Japan','🇯🇵',139,37,'www.japantimes.co.jp/feed/'),
 ('Daily Maverick','South Africa','🇿🇦',25,-29,'www.dailymaverick.co.za/feed/'),
]
cache=Path('.news.json')
data=json.loads(cache.read_text()) if cache.exists() else {}
lock=threading.Lock()

def clean(s):
    return ' '.join(html.unescape(re.sub('<[^>]*>', ' ',s or '')).split())

def fetch(source):
    name,country,flag,x,y,url=source
    row=dict(name=name,country=country,flag=flag,x=x,y=y,url='https://'+url,items=[],updated=0)
    try:
        raw=subprocess.check_output(['curl','-fsL','--proto','=https','--max-time','12','--max-filesize','8000000',row['url']])
        for item in ET.fromstring(raw).iter('item'):
            title=clean(item.findtext('title'))
            link=(item.findtext('link') or '').strip()
            if not title or urlparse(link).scheme not in ['http','https']: continue
            try: date=email.utils.parsedate_to_datetime(item.findtext('pubDate')).timestamp()
            except (TypeError,ValueError,AttributeError): date=0
            row['items'].append(dict(title=title,link=link,date=date,summary=clean(item.findtext('description'))[:650]))
        if not row['items']: raise ValueError()
        row.update(updated=time.time(),ok=True)
    except (ValueError,ET.ParseError,subprocess.SubprocessError):
        row={**data.get(name,row),'ok':False}
    return row

def refresh():
    global data
    if not lock.acquire(False): return
    try:
        with concurrent.futures.ThreadPoolExecutor(12) as pool:
            data={r['name']:r for r in pool.map(fetch,sources)}
        temp=cache.with_suffix('.tmp')
        temp.write_text(json.dumps(data))
        temp.replace(cache)
    finally: lock.release()

class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args): super().__init__(*args,directory='public')
    def do_GET(self):
        if self.path!='/news': return super().do_GET()
        body=json.dumps(list(data.values())).encode()
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(body)
    def do_POST(self):
        if self.path!='/refresh' or self.headers.get('X-Horizon')!='1': return self.send_error(400)
        refresh()
        self.path='/news'
        self.do_GET()

if __name__=='__main__':
    server=ThreadingHTTPServer(('127.0.0.1',8765),Handler)
    def periodic():
        while True:
            refresh()
            time.sleep(900)
    threading.Thread(target=periodic,daemon=True).start()
    server.serve_forever()

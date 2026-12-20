# Horizon

From this directory run `python3 server.py` and visit http://127.0.0.1:8765/ in your browser. Stop with Ctrl+C. Requires Python 3.10+ and curl. No npm install or API key needed.

The server checks the public RSS URLs in server.py every 15 minutes and caches the latest successful result per outlet in .news.json. Failed feeds may display older items. Saved reports use browser local storage. Search runs locally. Opening an article contacts the publisher.

Map locations represent editorial coverage or country of origin. Counts reflect feed lengths and filters, not incident frequency. Topics are keyword guesses, mostly English with limited Ukrainian support. Articles are unverified and may overlap.

Bundled assets from D3 v7, TopoJSON Client v3 and World Atlas v2 (Natural Earth).

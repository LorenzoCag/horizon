# Horizon — federal contracts

Run `python3 server.py` from this directory and open http://127.0.0.1:8765/. Stop with Ctrl+C. Requires Python 3.10+ and curl. No API key or package installation is required.

The server queries https://api.usaspending.gov/api/v2/search/ and caches successful responses under data/ for 24 hours. Uncached filters require internet access. Search terms go to USAspending. The UI and map are local. Map boundaries use US Atlas, with D3, TopoJSON and Inter bundled under public/.

## Reading the data

- Fiscal years run October through September. FY 2025 is the default. Net obligations sum monthly contract obligations across award types A–D. These are commitments including reductions, not disbursements.
- Award counts include contracts with activity. Each transaction is one action, which may modify an existing award.
- Geography refers to the primary place of performance. Gray areas have no matching state result. State sums may exclude overseas and unspecified work.
- Contractor rankings use recipient entities, without rolling up parents. Select one to query its UEI when present. Name searches can match multiple entities.
- Select a state, agency, contractor or product to replace the current scope. Rankings are capped at 100 entries. The transactions view displays up to 100 pages of 50 actions. CSV export covers the visible ranking or the current transaction page (first 50 from Overview).
- The dashboard excludes grants, subawards, and state or municipal procurement. Records can be revised or published late.

## Investigations

Open http://127.0.0.1:8765/#investigations for monthly comparisons, contractor concentration and changes in annual obligations. National history starts in FY 2022. Filtered investigations request up to three fiscal years. Use a row to see annual amounts and open nationwide actions for that entity in either comparison year.

Rankings match observed IDs in both years. Missing entries are never interpreted as zero. A rebound is an increase after a decline, even if the earlier level has not been recovered. Fastest growth requires at least $10M in prior obligations. Shares require complete monthly series. All amounts are nominal. These patterns can reflect purchasing cycles, reporting delays or changes to individual awards. Run matching checks with `node trends.test.js`.

## Discovery

Visit http://127.0.0.1:8765/#discovery. This national view clears any existing scope. It scans the selected fiscal year on demand, caches each scan for 24 hours and rechecks automatically while the feed stays open. Partial scans retry after 30 minutes. No background service runs while the app is stopped. Browser storage holds saved lead IDs and compares lead membership across successful scans. New means newly detected since the prior scan in this browser, not newly awarded.

The sample combines the 25 largest actions per elapsed fiscal month and 10 largest per selected agency (see discovery.py). Only positive actions are retained. Award, modification, date and amount identify duplicates. The two largest distinct awards per sample are checked for latest competition details. One offer under full and open competition (including after exclusions) is separate from explicitly noncompeted awards. These fields can postdate the sampled action. Repeated actions must span three sampled months. Cross-agency actions need at least $50M and different funding and awarding agencies.

Annual changes require a matched entity, $10M prior obligations, and both $50M and 35% absolute movement. The current fiscal year is available for action discovery and excludes annual comparisons. Signal filters overlap. The feed is a sample, not an audit. Run `node discovery.test.js` and `node trends.test.js` to check the detection logic.

## Contractor profiles

Open a profile from a contractor filter, a transaction detail, a Discovery lead or an Investigations contractor row, or visit http://127.0.0.1:8765/#profile/<UEI>. Profiles are cached for 24 hours and lobbying searches for 7 days. The first visit can take about 15 seconds.

A profile combines USAspending recipient records (parent, other recipient IDs under that parent, business types, prime contract obligations by fiscal year since FY 2018, and top agencies, products and awards for the last five fiscal years) with Lobbying Disclosure Act quarterly reports from https://lda.gov/api/v1/ for the last three calendar years. Company names go to lda.gov; no key is required.

A lobbying filing counts only when its client name equals the recipient or reported parent name after removing punctuation and suffixes such as Inc., Corp. and LLC. Similar names are listed but not counted, so divisions that file separately can be missed. Amendments replace the original quarterly report. In-house expenses and outside firm income are shown separately because they can overlap. Lobbying uses calendar years and contracts use fiscal years. Observations describe records and do not establish wrongdoing. Exclusion and misconduct checks link out to SAM.gov, POGO and the FEC. Run `node profile.test.js` to check matching and aggregation.

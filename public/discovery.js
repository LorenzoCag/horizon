function discover(scan,snapshots,fy,compare){
 const groups=new Map(),buckets=[[],[],[],[],[]]
 for(const a of scan.actions||[]){
  const key=a.generated_internal_id
  if(!key||!(a['Transaction Amount']>0))continue
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(a)
 }
 for(const [key,rows] of groups){
  rows.sort((a,b)=>b['Transaction Amount']-a['Transaction Amount'])
  const a=rows[0],info=scan.details?.[key],method=info?.competition||''
  const single=Number(info?.offers)===1&&method.startsWith('FULL AND OPEN COMPETITION')
  const direct=method.startsWith('NOT COMPETED')
  const months=new Set(rows.map(r=>r['Action Date'].slice(0,7))).size
  const cross=rows.find(r=>r['Transaction Amount']>=5e7&&r['Funding Agency']&&r['Awarding Agency']&&r['Funding Agency']!==r['Awarding Agency'])
  if(!direct&&!single&&months<3&&!cross)continue
  const total=rows.reduce((n,r)=>n+r['Transaction Amount'],0)
  const lead={key:fy+'-'+key,rows,cross,info,months,total,name:a['Recipient Name'],id:a['Award ID'],
   agency:a['Awarding Agency'],amount:a['Transaction Amount'],
   type:single?'One offer':direct?'Not competed':months>=3?'Repeat actions':'Cross-agency'}
  buckets[single?0:direct?3:2].push(lead)
 }
 if(snapshots[fy-1]){
  for(const kind of ['recipient','psc','awarding_agency','states']){
   const {matches,years}=compare(snapshots,fy,kind)
   for(const m of matches){
    if(m.prior<1e7||m.amount<0||Math.abs(m.diff)<5e7||Math.abs(m.pct)<35)continue
    const type=m.diff<0?'Decline':m.rebound?'Rebound':m.sustained?'Sustained growth':'Growth'
    buckets[m.diff<0?4:1].push({...m,years,kind,type,key:fy+'-'+kind+'-'+m.id})
   }
  }
 }
 // Alternate signal types so large programs cannot monopolize the first page.
 for(const bucket of buckets)bucket.sort((a,b)=>Math.abs(b.diff??b.total)-Math.abs(a.diff??a.total))
 const result=[]
 for(let i=0;buckets.some(b=>b[i]);i++)for(const bucket of buckets)if(bucket[i])result.push(bucket[i])
 return result
}
if(typeof module!=='undefined')module.exports=discover

let feedFilter='All leads',feedSearch=''
async function discovery(version){
 const panel=$('#content'),fy=year
 const active=()=>version===investigationVersion&&tab==='Discovery'&&fy===year&&!$('#content').classList.contains('busy')
 $('#subtitle').textContent='Federal contract leads · FY '+fy+' · National scan'
 $('#export').disabled=true
 panel.innerHTML='<section>Checking monthly actions, competition records and annual changes…</section>'
 const history={[fy]:data}
 const earlier=fy===currentFY?[]:d3.range(Math.max(2022,fy-2),fy).map(async y=>{
  try{history[y]=await request(y)}catch{history[y]=null}
 })
 async function poll(){
  try{
   const res=await fetch('/discovery?year='+fy)
   if(!res.ok)throw Error()
   const scan=await res.json()
   await Promise.all(earlier)
   if(!active())return
   if(scan.pending){
    setTimeout(()=>{if(active())poll()},3000)
    if(!scan.scanned){
     panel.innerHTML='<section><h2>Scanning FY '+fy+'</h2><p>Checking available monthly samples, eight agencies and up to 40 award records. Results will appear automatically.</p></section>'
     return
    }
   }
   showDiscovery(scan,history,fy)
  }catch(e){
   if(!active())return
   console.error(e)
   panel.innerHTML='<section>Discovery scan unavailable. <button class="link">Retry</button></section>'
   $('section .link').onclick=render
  }
 }
 await poll()
}
function showDiscovery(scan,history,fy){
 const leads=discover(scan,history,fy,analyze)
 if(!scan.pending){
  const timer=investigationVersion
  const wait=(scan.errors.length?1800000:86400000)+Date.parse(scan.scanned)-Date.now()+3000
  setTimeout(()=>{if(timer===investigationVersion&&tab==='Discovery')load()},Math.max(60000,wait))
 }
 const bookmarks=new Set(JSON.parse(localStorage.getItem('horizon-leads')||'[]'))
 const errors=scan.errors||[]
 const gaps=Object.values(history).some(d=>!d||Object.keys(categories).some(k=>!d[k]))
 const storageKey='discovery-seen-'+fy
 const seen=JSON.parse(localStorage.getItem(storageKey)||'null')
 const prior=seen?.scan===scan.scanned?seen.previous:seen?.keys
 const fresh=new Set(prior?leads.filter(l=>!prior.includes(l.key)).map(l=>l.key):[])
 if(!scan.pending&&!errors.length&&!gaps)localStorage.setItem(storageKey,JSON.stringify({scan:scan.scanned,keys:leads.map(l=>l.key),previous:prior||null}))
 const options=['All leads','New since last scan','Competition','Repeat actions','Cross-agency',...(fy===currentFY?[]:['Spending shifts']),'Saved']
 if(!options.includes(feedFilter))feedFilter='All leads'
 const matches=(l,k)=>k==='All leads'||(k==='New since last scan'?fresh.has(l.key):k==='Cross-agency'?!!l.cross:k==='Saved'?bookmarks.has(l.key):k==='Competition'?['One offer','Not competed'].includes(l.type):k==='Spending shifts'?!!l.kind:l.months>=3)
 $('#content').innerHTML=`<div class="discovery">
 <aside><section><h2>Explore leads</h2><div id="choices"></div></section>
 <section class="method"><h3>Scan coverage</h3>
 <p><b>${scan.actions.length}</b> positive actions<br><b>${Object.keys(scan.details).length} / ${scan.attempted}</b> award checks returned</p>
 <small>${scan.pending?'Refreshing · ':''}Scanned ${esc(new Date(scan.scanned).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))}</small>
 <details><summary>Selection rules</summary>
 <p>Top 25 actions by obligation each month, plus the top 10 for each of eight agencies. Positive actions only. Duplicate award, modification, date and amount combinations count once.</p>
 <p>${esc(scan.agencies.join(', '))}.</p>
 <p>We check the two largest distinct awards per sample. Competition fields come from the latest award record and may postdate FY ${fy}. Missing offers never count as one.</p>
 <p>Cross-agency leads require different awarding and funding agencies on an action of at least $50M. Repeat activity requires three distinct months. Totals omit unsampled actions and reductions. Annual shifts require at least $50M and 35% change on a $10M or larger prior base. Only matching identifiers in both annual rankings qualify. Rankings are capped at 100 per category.</p>
 <p>Lead types alternate, largest sampled sums or absolute changes first within each type. Signals prompt research and cannot establish misconduct. Saved marks stay in this browser for leads still in the scan.</p></details></section></aside>
 <div class="stream"><div class="line"><b id="count"></b><input id="leadQuery" type="search" aria-label="Search leads" placeholder="Search leads or IDs"></div>
 ${errors.length||gaps?'<p class="warning">Partial coverage. '+errors.length+' scan requests failed. '+(gaps?'Some annual rankings are unavailable.':'')+'</p>':''}
 ${fy===currentFY?'<p class="warning">Year to date · Reporting is incomplete. Annual growth comparisons resume for completed years.</p>':''}
 <div id="leadList"></div></div></div>`
 $('#leadQuery').value=feedSearch
 $('#leadQuery').oninput=e=>{feedSearch=e.target.value;draw()}
 function draw(){
  $('#choices').innerHTML=options.map(k=>'<button class="'+(k===feedFilter?'chosen':'')+'">'+k+'<b>'+leads.filter(l=>matches(l,k)).length+'</b></button>').join('')
  all('#choices button').forEach((b,i)=>b.onclick=()=>{feedFilter=options[i];draw()})
  const filtered=leads.filter(l=>matches(l,feedFilter)&&JSON.stringify(l).toLowerCase().includes(feedSearch.trim().toLowerCase()))
  $('#count').textContent=filtered.length+(filtered.length===1?' lead':' leads')+' · FY '+fy
  exportRows=filtered.map(l=>({year:fy,signal:l.type,name:l.name,identifier:l.id,category:l.kind||'award',agency:l.agency,cross_agency_funder:l.cross?.['Funding Agency'],
   prior_obligations:l.prior,current_obligations:l.kind?l.amount:null,change:l.diff,sampled_positive_sum:l.total,
   latest_offers:l.info?.offers,latest_competition:l.info?.competition,reason:l.info?.reason,
   source:l.rows?awardUrl(l.rows[0]):'https://www.usaspending.gov/search',scanned:scan.scanned}))
  $('#export').disabled=!filtered.length
  $('#export').title='Export filtered leads'
  $('#leadList').innerHTML=filtered.map((l,i)=>`<section class="lead">
   <div class="line"><span class="badge ${l.kind?'annual':''}">${l.type}</span>
   <button data-save="${i}" aria-pressed="${bookmarks.has(l.key)}">${icon('bookmark')+(bookmarks.has(l.key)?'Saved':'Save')}</button></div>
   ${l.kind?annualCard(l,fy):awardCard(l)}
   <details><summary>Review evidence</summary>${l.kind?annualEvidence(l):awardEvidence(l)}</details>
   </section>`).join('')||'<section>No leads match this selection. Try All leads or clear the search.</section>'
  all('[data-save]').forEach(b=>b.onclick=()=>{
   const key=filtered[b.dataset.save].key
   if(bookmarks.has(key))bookmarks.delete(key);else bookmarks.add(key)
   localStorage.setItem('horizon-leads',JSON.stringify([...bookmarks]))
   if(feedFilter==='Saved')return draw()
   b.innerHTML=icon('bookmark')+(bookmarks.has(key)?'Saved':'Save')
   b.setAttribute('aria-pressed',bookmarks.has(key))
   $('#choices button:last-child b').textContent=leads.filter(l=>bookmarks.has(l.key)).length
  })
  bindProfiles($('#leadList'))
  all('.lead').forEach((el,i)=>{
   const l=filtered[i]
   el.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>detail(l.rows[b.dataset.action]))
   el.querySelectorAll('[data-fy]').forEach(b=>b.onclick=()=>{
    year=+b.dataset.fy;$('#year').value=year
    filter(categories[l.kind][1],l.kind==='awarding_agency'?l.name:String(l.id),l.name,'Transactions')
   })
  })
 }
 draw()
}
function awardUrl(a){return 'https://www.usaspending.gov/award/'+encodeURIComponent(a.generated_internal_id)+'/'}
function awardCard(l){
 const a=l.rows[0]
 const headline=l.type==='One offer'?'One offer reported under open competition':l.type==='Not competed'?'Award marked as not competed':l.type==='Cross-agency'?'Two agencies behind one purchase':l.rows.length+' large actions across '+l.months+' months'
 return `<h2>${pretty(l.name)}</h2><p class="finding">${headline}</p><p>${esc(l.agency)}</p>
 <p>${pretty(a.product_or_service_description||a['Transaction Description'])} · ${esc(l.id)}</p>
 <div class="takeaway">${compact(l.amount)} on ${esc(a['Action Date'])}${l.rows.length>1?' · '+compact(l.total)+' across '+l.rows.length+' sampled actions':''}</div>
 ${l.cross?'<p>Funded by <b>'+esc(l.cross['Funding Agency'])+'</b> · '+compact(l.cross['Transaction Amount'])+' on '+esc(l.cross['Action Date'])+'</p>':''}
 <small>${l.type==='Cross-agency'?'What role did the awarding agency play in the purchase?':l.type==='Repeat actions'?'Do scheduled installments or changes in scope explain the pattern?':'Competition reflects the latest award record and may postdate this action.'}</small>`
}
function awardEvidence(l){
 const info=l.info
 return (info?'<p>Latest record · '+esc(info.competition)+' · Offers: '+esc(info.offers??'unreported')+'</p>'+(info.reason?'<p>Reported exception: '+esc(info.reason)+'</p>':''):'')+
 '<p>Sampled positive actions only. These do not represent the full award history.</p>'+
 l.rows.map((a,i)=>'<button class="action" data-action="'+i+'">'+esc(a['Action Date'])+' · Mod '+esc(a.Mod)+' · '+money(a['Transaction Amount'])+' →</button>').join('')+
 '<p>'+esc(l.rows[0]['Transaction Description'])+'</p><a target="_blank" rel="noopener" href="'+awardUrl(l.rows[0])+'">Official award history ↗</a>'+profileButton(l.rows[0]['Recipient UEI'])
}
function annualCard(l,fy){
 return '<h2>'+pretty(l.name)+' · '+(l.pct>0?'+':'')+percent(l.pct)+'</h2><p>'+labels[l.kind]+' · '+esc(l.id)+'</p><div class="takeaway">'+compact(l.prior)+' → '+compact(l.amount)+' · '+signed(l.diff)+'</div><small>FY '+(fy-1)+' to FY '+fy+' net obligations. Was the change driven by one large action?</small>'
}
function annualEvidence(l){
 return l.years.map((y,i)=>'<div class="split"><span>FY '+y+'</span><b>'+money(l.history[i])+'</b></div>').join('')+
 '<p>Compare the largest transactions in each year.</p>'+l.years.slice(-2).map(y=>'<button class="action" data-fy="'+y+'">FY '+y+' transactions →</button>').join('')
}

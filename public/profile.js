// Contractor profiles. Lobbying filings are matched by exact normalized client name, never by fuzzy similarity.
const SUFFIX=/\b(INCORPORATED|INC|CORPORATION|CORPORORATION|CORP|COMPANY|CO|LLC|LLP|LP|LTD|LIMITED|PLC|THE|HOLDINGS?)\b/g
function normalize(name){
 return String(name||'').toUpperCase().replaceAll('&',' AND ').replace(/[^A-Z0-9 ]/g,' ').replace(SUFFIX,' ').split(/\s+/).filter(Boolean).join(' ').replace(/( AND)+$/,'')
}
// One report per registrant, client, year and quarter: amendments replace the original.
// In-house filers report expenses; outside firms report income from the client. The two can overlap.
function lobbySummary(filings,names){
 const wanted=new Set(names.map(normalize).filter(Boolean)),latest=new Map(),skipped=new Set()
 for(const f of filings||[]){
  if(!wanted.has(normalize(f.client))){skipped.add(f.client);continue}
  const key=[f.registrant_id,f.client_id,f.year,f.period].join('|')
  if(!latest.has(key)||latest.get(key).posted<f.posted)latest.set(key,f)
 }
 const reports=[...latest.values()].sort((a,b)=>b.year-a.year||b.period.localeCompare(a.period))
 const years=new Map(),firms=new Map(),issues=new Map(),entities=new Map()
 const bump=(m,k,n=1)=>m.set(k,(m.get(k)||0)+n)
 for(const r of reports){
  if(!years.has(r.year))years.set(r.year,{year:r.year,inHouse:0,outside:0,reports:0})
  const y=years.get(r.year)
  y.reports++
  if(r.expenses!=null)y.inHouse+=Number(r.expenses)
  else if(r.income!=null){y.outside+=Number(r.income);bump(firms,r.registrant,Number(r.income))}
  r.issues.forEach(i=>bump(issues,i))
  r.entities.forEach(e=>bump(entities,e))
 }
 const top=(m,n)=>[...m].sort((a,b)=>b[1]-a[1]).slice(0,n).map(([name,value])=>({name,value}))
 const clients=[...new Set(reports.map(r=>r.client))]
 return {reports,firmCount:firms.size,years:[...years.values()].sort((a,b)=>a.year-b.year),firms:top(firms,8),issues:top(issues,8),entities:top(entities,8),
  clients,skipped:[...skipped].filter(Boolean).sort(),total:[...years.values()].reduce((n,y)=>n+y.inHouse+y.outside,0)}
}
function facts(p){
 const fy=p.fy
 const history=(p.years||[]).map(r=>({year:+r.time_period.fiscal_year,amount:r.aggregated_amount})).sort((a,b)=>a.year-b.year)
 const at=y=>history.find(h=>h.year===y)?.amount??null
 const last=at(fy-1),prior=at(fy-2)
 const windowTotal=history.filter(h=>h.year>=fy-4).reduce((n,h)=>n+h.amount,0)
 const lead=p.agencies?.[0]
 return {history,last,prior,lastYear:fy-1,
  change:last!=null&&prior!=null?last-prior:null,
  pct:last!=null&&prior>0?100*(last-prior)/prior:null,
  topAgency:lead?.name??null,
  topShare:lead&&windowTotal>0?Math.min(100,100*lead.amount/windowTotal):null,
  familySize:p.family?.length??0}
}
if(typeof module!=='undefined')module.exports={normalize,lobbySummary,facts}

let profileId='',profiles={}
function openProfile(id){
 if(!id)return
 if($('dialog').open)$('dialog').close()
 history.pushState(null,'','#profile/'+encodeURIComponent(id))
 profileId=id;navigate('Profile')
}
const profileButton=id=>id?'<button class="link" data-profile="'+esc(id)+'">Contractor profile →</button>':''
function bindProfiles(root=document){root.querySelectorAll('[data-profile]').forEach(b=>b.onclick=()=>openProfile(b.dataset.profile))}
async function contractorProfile(version){
 const id=profileId,panel=$('#content')
 const active=()=>version===investigationVersion&&tab==='Profile'&&id===profileId
 $('#export').disabled=true
 $('h1').textContent='Contractor profile'
 $('#subtitle').textContent='Combining USAspending records and lobbying disclosures…'
 panel.innerHTML='<section>Building this profile. The first visit can take 15 seconds while public records are retrieved.</section>'
 try{
  profiles[id]??=fetch('/profile?id='+encodeURIComponent(id)).then(r=>{if(!r.ok)throw Error(r.status);return r.json()})
  const p=await profiles[id]
  if(active())showProfile(p)
 }catch(e){
  delete profiles[id]
  if(!active())return
  panel.innerHTML='<section>'+(String(e.message)==='404'?'No contract recipient matches this identifier.':'Profile unavailable. <button class="link">Retry</button>')+'</section>'
  $('section .link')?.addEventListener('click',render)
 }
}
const clip=s=>s&&s.length>110?s.slice(0,105).replace(/\s+\S*$/,'')+'…':s
const humanize=s=>esc(String(s).replaceAll('_',' ').replace(/^\w/,c=>c.toUpperCase()))
function showProfile(p){
 const r=p.recipient,f=facts(p),fy=p.fy
 const lobby=p.lobbying?lobbySummary(p.lobbying.filings,[r.name,r.parent_name].filter(Boolean)):null
 const place=[r.location?.city_name,r.location?.state_code,r.location?.country_code!=='USA'?r.location?.country_name:''].filter(Boolean).join(', ')
 $('h1').innerHTML=r.name?pretty(r.name):'Contractor profile'
 $('#subtitle').textContent=['UEI '+(r.uei||'unreported'),place,r.recipient_level==='P'?'Parent rollup':''].filter(Boolean).join('  ·  ')
 $('#date').textContent='Profile retrieved '+new Date(p.date+'T00:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})
 const peak=d3.max(f.history,h=>Math.abs(h.amount))||1
 const bars=f.history.map(h=>{
  const tip='FY '+h.year+(h.year===fy?' (year to date)':'')+' · '+money(h.amount)
  return '<div data-tip="'+tip+'"><b class="'+(h.year===fy?'ytd':h.year===f.lastYear?'peak':'')+'" style="height:'+Math.abs(h.amount)/peak*75+'%;'+(h.amount<0?'background:#c44837':'')+'"></b>'+String(h.year).slice(2)+'</div>'
 }).join('')
 const parent=r.parent_id&&r.parent_uei!==r.uei?'<p>Reported parent <button class="link" data-profile="'+esc(r.parent_id)+'">'+pretty(r.parent_name)+' →</button></p>':''
 const observations=[
  f.pct!=null&&Math.abs(f.pct)>=35&&Math.abs(f.change)>=1e7?'Contract obligations '+(f.change>0?'rose':'fell')+' '+percent(Math.abs(f.pct))+' from FY '+(f.lastYear-1)+' to FY '+f.lastYear+' ('+signed(f.change)+').':'',
  f.topShare!=null&&f.topShare>=80?percent(f.topShare)+' of contract obligations since FY '+(fy-4)+' came from '+esc(f.topAgency)+'.':'',
  lobby?.reports.length?lobby.reports.length+' quarterly lobbying reports since '+lobby.years[0].year+', from '+(lobby.firmCount?lobby.firmCount+' outside firm'+(lobby.firmCount>1?'s':'')+(lobby.years.some(y=>y.inHouse)?' and in-house staff':''):'in-house staff')+'.':'',
  new Set((r.parents||[]).map(x=>normalize(x.parent_name)).filter(Boolean)).size>1?'USAspending links this ID to '+(r.parents.length)+' parent records with different names: '+r.parents.map(x=>pretty(x.parent_name)).join('; ').replace(/\.$/,'')+'. Ownership records may be inconsistent or out of date.':'',
  f.familySize>1?'One of '+f.familySize+(f.familySize===25?'+':'')+' recipient IDs reported under the same parent.':''
 ].filter(Boolean)
 const list=(items,key='amount')=>'<div class="rank">'+(items||[]).map((a,i)=>'<div class="row"><span class="no">'+String(i+1).padStart(2,'0')+'</span><div><strong>'+pretty(a.name)+'</strong><em><i style="width:'+Math.max(0,a[key]/(items[0][key]||1)*100)+'%"></i></em></div><b>'+compact(a[key])+'</b></div>').join('')+'</div>'
 const since=(fy-5)+'-10-01',awards=(p.awards||[]).filter(a=>!a['End Date']||a['End Date']>=since).slice(0,10)
 $('#content').innerHTML=`<div class="cards">
 <section><h3>${icon('dollar')}Contract obligations · FY ${f.lastYear}</h3><div class="big" title="${money(f.last)}">${compact(f.last)}</div>${f.pct==null?'<small>No prior-year comparison</small>':'<span class="delta '+(f.pct<0?'down':'')+'">'+(f.pct<0?'↓':'↑')+' '+Math.abs(f.pct).toFixed(1)+'%</span><small>vs FY '+(f.lastYear-1)+'</small>'}</section>
 <section><h3>${icon('paper')}Lobbying reported</h3><div class="big">${lobby?compact(lobby.total):'—'}</div><small>${lobby?(lobby.reports.length?'Calendar '+lobby.years[0].year+'–'+lobby.years.at(-1).year+' · '+lobby.reports.length+' reports':'No matching filings since '+(new Date().getFullYear()-2)):'Lobbying records unavailable'}</small></section>
 <section><h3>${icon('bars')}Obligations by fiscal year</h3><div class="spark">${bars}</div></section></div>
 <section class="profileHead"><div class="line"><h2>What stands out</h2>${r.recipient_id?'<a target="_blank" rel="noopener" href="https://www.usaspending.gov/recipient/'+encodeURIComponent(r.recipient_id)+'/latest">USAspending recipient page ↗</a>':''}</div>
 ${observations.length?'<ul>'+observations.map(o=>'<li>'+o+'</li>').join('')+'</ul>':'<p>No large year-over-year change, agency dependence or lobbying match in these records.</p>'}
 ${parent}<div class="tags">${(r.business_types||[]).filter(t=>!['category_business','special_designations'].includes(t)).map(t=>'<span>'+humanize(t)+'</span>').join('')}</div>
 ${r.alternate_names?.length?'<details><summary>Other names on file ('+r.alternate_names.length+')</summary><p>'+r.alternate_names.map(pretty).join(' · ')+'</p></details>':''}
 <small>Observations describe reported records. They do not establish wrongdoing.</small></section>
 <div class="grid"><section><div class="line"><h2>Awarding agencies</h2></div><div class="sub">Contract obligations since FY ${fy-4}</div>${p.agencies?list(p.agencies.slice(0,6)):'<p>Unavailable</p>'}</section>
 <section><div class="line"><h2>Products & services</h2></div><div class="sub">Contract obligations since FY ${fy-4}</div>${p.products?list(p.products.slice(0,6)):'<p>Unavailable</p>'}</section></div>
 <section><div class="line"><h2>Largest awards</h2><small>Active since FY ${fy-4}</small></div><div class="sub">Total reported value over each award's life, not one year's obligations · Select a row for the award history</div>
 <div class="scroll"><table><thead><tr><th>Award</th><th>Agency</th><th>Description</th><th>Years</th><th>Award amount</th></tr></thead><tbody>${awards.map((a,i)=>'<tr data-award="'+i+'"><td><button>'+esc(a['Award ID'])+'</button></td><td>'+esc(a['Awarding Agency'])+'</td><td class="desc" title="'+esc(a.Description)+'">'+pretty(clip(a.Description))+'</td><td class="period">'+esc(a['Start Date']?.slice(0,4))+' – '+esc(a['End Date']?.slice(0,4))+'</td><td>'+money(a['Award Amount'])+'</td></tr>').join('')}</tbody></table></div>${awards.length?'':'<p>No awards found.</p>'}</section>
 <div class="grid">${lobbyPanel(lobby,p,f)}${familyPanel(p,r)}</div>
 <section class="profileHead"><h2>Checks to run next</h2><ul>
 <li><a target="_blank" rel="noopener" href="https://sam.gov/search/?index=ex">SAM.gov exclusions ↗</a> Search UEI <b>${esc(r.uei)}</b> for debarments or suspensions.</li>
 <li><a target="_blank" rel="noopener" href="https://www.contractormisconduct.org/">POGO Federal Contractor Misconduct Database ↗</a> Covers the largest contractors.</li>
 <li><a target="_blank" rel="noopener" href="https://www.fec.gov/data/committees/?q=${encodeURIComponent(normalize(r.parent_name||r.name))}">FEC committee search ↗</a> Find a company political action committee.</li>
 ${awards[0]?'<li><a target="_blank" rel="noopener" href="'+awardUrl(awards[0])+'">Largest award history ↗</a> Check whether modifications grew it past its original value.</li>':''}</ul>
 <details><summary>How this profile is built</summary><p>Contract figures use USAspending prime contracts (award types A–D) for this recipient ID, without other IDs under the same parent. Fiscal years run October to September and the latest is incomplete. Award amounts are current reported values, not obligations in a single year.</p>
 <p>Lobbying uses Lobbying Disclosure Act quarterly reports from lda.gov for the last three calendar years. A filing counts only when its client name matches this recipient or its reported parent after removing punctuation and suffixes such as Inc. or Corp. Amendments replace the original report. In-house expenses and outside firm income are shown separately and can overlap. Filers round to the nearest $10,000 and report amounts under $5,000 as zero.</p>
 <p>Lobbying years are calendar years; contract years are fiscal years. A match in timing does not show that lobbying caused an award.</p></details></section>`
 exportRows=awards.map(a=>({recipient:r.name,uei:r.uei,award_id:a['Award ID'],agency:a['Awarding Agency'],description:a.Description,start:a['Start Date'],end:a['End Date'],award_amount:a['Award Amount'],source:awardUrl(a)}))
 $('#export').disabled=!exportRows.length
 $('#export').title='Export largest awards'
 if(p.errors?.length)$('#status').textContent='Some profile sources failed ('+p.errors.join(', ')+'). Those panels may be missing.'
 else if(p.lobbying&&!p.lobbying.complete)$('#status').textContent='Lobbying results were capped for a common name. Totals may be incomplete.'
 all('#content [data-tip]').forEach(b=>{b.onmousemove=e=>showTip(e,b.dataset.tip);b.onmouseleave=hideTip})
 all('[data-award]').forEach(b=>b.onclick=()=>window.open(awardUrl(awards[b.dataset.award]),'_blank','noopener'))
 bindProfiles($('#content'))
}
function lobbyPanel(lobby,p,f){
 if(!lobby)return '<section><h2>Lobbying</h2><p>Lobbying records unavailable.</p></section>'
 const fyAmount=y=>f.history.find(h=>h.year===y)?.amount
 const skipped=lobby.skipped.length?'<details><summary>Similar client names not counted ('+lobby.skipped.length+')</summary><p>'+lobby.skipped.map(pretty).join(' · ')+'</p><p>These matched the search but not the exact name. Some may be divisions of this company.</p></details>':''
 if(!lobby.reports.length)return '<section><h2>Lobbying</h2><div class="sub">Lobbying Disclosure Act reports</div><p>No reports name '+esc(normalize(p.recipient.name))+(p.recipient.parent_name?' or its parent':'')+' as a client since '+(new Date().getFullYear()-2)+'. The company may lobby under another name.</p>'+skipped+'</section>'
 return `<section class="lobby"><div class="line"><h2>Lobbying</h2><small>${lobby.clients.map(pretty).join(' · ')}</small></div><div class="sub">Lobbying Disclosure Act reports by calendar year</div>
 <div class="scroll"><table><thead><tr><th>Year</th><th>In-house</th><th>Outside firms</th><th>Contract obligations (FY)</th></tr></thead><tbody>${lobby.years.map(y=>'<tr><td>'+y.year+(y.year===new Date().getFullYear()?' · partial':'')+'</td><td>'+compact(y.inHouse)+'</td><td>'+compact(y.outside)+'</td><td>'+compact(fyAmount(y.year))+(y.year===p.fy?' YTD':'')+'</td></tr>').join('')}</tbody></table></div>
 ${lobby.issues.length?'<h3>Issues lobbied</h3><div class="tags">'+lobby.issues.map(i=>'<span>'+esc(i.name)+' · '+i.value+'</span>').join('')+'</div>':''}
 ${lobby.entities.length?'<h3>Offices contacted</h3><div class="tags">'+lobby.entities.map(i=>'<span>'+pretty(i.name)+' · '+i.value+'</span>').join('')+'</div>':''}
 ${lobby.firms.length?'<h3>Outside firms</h3>'+lobby.firms.map(x=>'<div class="split"><span>'+pretty(x.name)+'</span><b>'+compact(x.value)+'</b></div>').join(''):''}
 <details><summary>Filings (${lobby.reports.length})</summary>${lobby.reports.map(r=>'<a target="_blank" rel="noopener" href="'+esc(r.url)+'">'+r.year+' '+humanize(r.period)+' · '+pretty(r.registrant)+' · '+compact(r.expenses??r.income??0)+' ↗</a>').join('')}</details>${skipped}</section>`
}
function familyPanel(p,r){
 const family=p.family||[]
 if(family.length<2)return '<section><h2>Corporate family</h2><div class="sub">Recipient IDs under the same reported parent</div><p>'+(r.parent_uei?'No other recipient IDs reported under this parent.':'No parent company reported.')+'</p></section>'
 return '<section><div class="line"><h2>Corporate family</h2><small>'+family.length+(family.length===25?'+':'')+' IDs</small></div><div class="sub">All prime award types under '+pretty(r.parent_name)+' · Select one to open its profile</div><div class="rank">'+
  family.map((c,i)=>'<button class="row'+(c.recipient_id===r.recipient_id?' self':'')+'" data-profile="'+esc(c.recipient_id)+'"><span class="no">'+String(i+1).padStart(2,'0')+'</span><div><strong>'+pretty(c.name)+'</strong><small>'+esc(c.uei)+(c.state_province?' · '+esc(c.state_province):'')+(c.recipient_id===r.recipient_id?' · This profile':'')+'</small><em><i style="width:'+Math.max(0,(c.amount||0)/(family[0].amount||1)*100)+'%"></i></em></div><b>'+compact(c.amount)+'</b></button>').join('')+'</div></section>'
}

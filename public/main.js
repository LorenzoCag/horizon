const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)]
const icons={
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 compass:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16.5 7.5l-3 6-6 3 3-6Z',
 pulse:'M2 12h5l3-9 4 18 3-9h5',
 office:'M3 21V4h12v17M15 9h6v12H2M7 8h1m3 0h.5M7 12h1m3 0h.5M8 21v-5h3v5',
 bank:'M2 9l10-6 10 6H2zm3 3v6m5-6v6m4-6v6m5-6v6M2 21h20',
 rows:'M3 5h18v14H3zM3 10h18M3 14.5h18M9 5v14',
 panel:'M3 4h18v16H3zM9 4v16',
 bookmark:'M6 3h12v18l-6-4-6 4z',
 calendar:'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4',
 download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10v.3',
 dollar:'M12 2v20m5-15c-2-4-11-3-10 2 1 4 10 2 10 7 0 4-8 5-11 1',
 paper:'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6m-6 4h6',
 bars:'M4 20V9h3v11zm7 0V4h3v16zm7 0V12h3v8z'
}
function icon(id){return '<svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[id]+'"/></svg>'}
all('[data-icon]').forEach(b=>b.insertAdjacentHTML('afterbegin',icon(b.dataset.icon)))
const narrow=matchMedia('(max-width: 900px)')
function menuState(open){
 document.body.classList.toggle('rail-open',open)
 $('#menu').setAttribute('aria-expanded',String(open))
 $('#rail').inert=!open
}
menuState(!narrow.matches)
narrow.onchange=()=>menuState(!narrow.matches)
$('#menu').onclick=()=>menuState(!document.body.classList.contains('rail-open'))
$('#shade').onclick=()=>menuState(false)
$('#rail').addEventListener('click',e=>{if(narrow.matches&&e.target.closest('button,a'))menuState(false)})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&narrow.matches)menuState(false)})
const esc=x=>String(x??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const money=n=>n==null?'—':n.toLocaleString('en-US',{style:'currency',currency:'USD'})
const compact=n=>n==null?'—':(n<0?'−':'')+'$'+Math.abs(n).toLocaleString('en-US',{notation:'compact',minimumFractionDigits:2,maximumFractionDigits:2})
const pretty=s=>esc(s&&s===s.toUpperCase()?s.toLowerCase().replace(/\b\w/g,c=>c.toUpperCase()).replace(/\b(Llc|Llp|Usa|It|Rtx|L3|Inc|Nasa|Bae|Saic|Ibm|Dhs|Uei)\b/g,c=>c==='Inc'?c:c.toUpperCase()).replace(/\bMc([a-z])/g,(m,c)=>'Mc'+c.toUpperCase()).replace('Triwest','TriWest'):s)
const months='Oct Nov Dec Jan Feb Mar Apr May Jun Jul Aug Sep'.split(' ')
const mapData=fetch('us.json').then(r=>r.json()).then(w=>topojson.feature(w,w.objects.states).features)
const categories={recipient:['Contractors','vendor'],awarding_agency:['Agencies','agency'],psc:['Products & services','psc'],states:['States & territories','state']}
function fromHash(){
 const h=location.hash
 if(h.startsWith('#profile/')){profileId=decodeURIComponent(h.slice(9));return 'Profile'}
 return h==='#discovery'?'Discovery':h==='#investigations'?'Investigations':'Overview'
}
let year=2025,tab=fromHash(),scope='',value='',label='',page=1,data,previous,transactions,seq=0,exportRows=[]
const today=new Date(),currentFY=today.getFullYear()+Number(today.getMonth()>=9)
for(let y=currentFY;y>=2022;y--)$('#year').add(new Option('FY '+y+(y===currentFY?' · YTD':''),y,false,y===year))
function request(y,p=1){
 return fetch('/api?'+new URLSearchParams({year:y,scope,value,page:p})).then(r=>{if(!r.ok)throw Error();return r.json()})
}
function filter(k='',v='',name='',destination='Overview'){
 scope=k;value=v;label=name;tab=destination;page=1;load()
}
function navigate(t){
 if(t==='Discovery'&&scope)return filter('','','',t)
 tab=t;page=1;transactions=data?.transactions
 if(data&&!$('#content').classList.contains('busy'))render()
 window.scrollTo(0,0)
}
all('nav button').forEach(b=>b.onclick=()=>navigate(b.dataset.tab))
$('#brand').onclick=()=>filter()
$('#year').onchange=e=>{year=+e.target.value;page=1;load()}
function busy(flag){
 $('#content').classList.toggle('busy',flag)
 $('#export').disabled=flag
 $('#status').textContent=flag?'Retrieving records from USAspending…':''
}
async function load(){
 const id=++seq
 busy(true)
 filterBar()
 try{
  const result=await request(year)
  if(id!==seq)return
  if(!result.months && !result.transactions)throw Error()
  data=result;previous=null;transactions=data.transactions;busy(false);filterBar();render()
  window.scrollTo(0,0)
  if(!['Discovery','Investigations','Profile'].includes(tab)&&!scope&&year>2022&&year<currentFY)request(year-1).then(d=>{
   if(seq===id){previous=d;if(page===1&&tab==='Overview')render()}
  }).catch(()=>{})
 }catch{
  if(id!==seq)return
  busy(false);data=null;$('#content').replaceChildren();$('#export').disabled=true
  $('#status').innerHTML='Could not retrieve this selection. <button>Retry</button>'
  $('#status button').onclick=load
 }
}
// A name search can match several recipients, so offer a profile for each match.
function filterBar(){
 const uei=scope==='vendor'&&/^[A-Z0-9]{12}$/.test(value)
 const matches=scope==='vendor'&&!uei&&data?(data.recipient||[]).filter(r=>r.uei||r.recipient_id).slice(0,5):[]
 $('#filter').innerHTML=scope?esc(label)+' <button>Clear filter ×</button>'+(uei?profileButton(value):'')+
  (matches.length?'<div class="matches">Contractor profiles: '+matches.map(r=>'<button class="link" data-profile="'+esc(r.uei||r.recipient_id)+'">'+pretty(r.name)+' →</button>').join('')+(data.recipient.length>5?'<small>Top 5 of '+data.recipient.length+' matches by obligations</small>':'')+'</div>':''):''
 bindProfiles($('#filter'))
 if(scope)$('#filter button').onclick=()=>filter('','','',tab==='Investigations'?tab:'Overview')
}
const sum=d=>d?.months?.reduce((n,m)=>n+m.aggregated_amount,0)
function change(a,b,fallback){
 if(!b||a==null)return '<small>'+fallback+'</small>'
 const pct=(a-b)/Math.abs(b)*100
 return '<span class="delta '+(pct<0?'down':'')+'">'+(pct<0?'↓':'↑')+' '+Math.abs(pct).toFixed(1)+'%</span><small>vs FY '+(year-1)+'</small>'
}
function cards(){
 const total=sum(data),count=data.awards?.contracts
 const vals=months.map((m,i)=>data.months?.find(r=>+r.time_period.month===i+1)?.aggregated_amount)
 const peak=d3.max(vals,Math.abs)||1
 return '<div class="cards"><section><h3>'+icon('dollar')+'Net obligations</h3><div class="big" title="'+money(total)+'">'+compact(total)+'</div>'+change(total,sum(previous),'Federal commitments')+'</section>'+
 '<section><h3>'+icon('paper')+'Contract awards</h3><div class="big">'+(count?.toLocaleString('en-US')??'—')+'</div>'+change(count,previous?.awards?.contracts,'Awards with activity')+'</section>'+
 '<section><h3>'+icon('bars')+'Monthly obligations</h3><div class="spark">'+vals.map((v,i)=>'<div data-tip="'+months[i]+' · '+money(v)+'"><b class="'+(v===peak?'peak':'')+'" style="height:'+Math.abs(v||0)/peak*75+'%;'+(v<0?'background:#c44837':'')+'"></b>'+months[i]+'</div>').join('')+'</div></section></div>'
}
function rows(k){
 if(k==='states')return (data.states||[]).filter(d=>d.display_name).map(d=>({name:d.display_name,code:d.shape_code,amount:d.aggregated_amount})).sort((a,b)=>b.amount-a.amount)
 return data[k]||[]
}
function rank(k,limit=6){
 const items=rows(k).slice(0,limit)
 const full=limit===100
 const heading={recipient:'Top contractors',awarding_agency:'Top awarding agencies',psc:'Products & services',states:'States & territories'}[k]
 return '<section><div class="line"><h2>'+heading+'</h2>'+(full?'<small>'+items.length+' results</small>':'<button data-view="'+categories[k][0]+'">View all →</button>')+'</div>'+
 '<div class="sub">'+({recipient:'Net obligations by legal entity',psc:'By product or service code',awarding_agency:'By obligation amount',states:'By place of performance'})[k]+'</div>'+
 (full?'<form id="find"><input required maxlength="180" aria-label="Search" placeholder="'+(k==='recipient'?'Search any contractor by name or UEI':'Filter this list')+'"><button>Search</button></form>':'')+
 '<div class="rank">'+(items.map((a,i)=>'<button class="row" data-kind="'+k+'" data-index="'+i+'" title="'+esc(a.name)+' · '+money(a.amount)+'"><span class="no">'+String(i+1).padStart(2,'0')+'</span><div><strong>'+pretty(a.name)+'</strong>'+(full?'<small>'+esc(a.uei||a.code)+'</small>':'')+'<em><i style="width:'+Math.min(100,Math.max(0,a.amount/(items[0].amount||1)*100))+'%"></i></em></div><b>'+compact(a.amount)+'</b></button>').join('')||'<p>No results</p>')+'</div></section>'
}
function showTip(e,t){
 const tip=$('#tip');tip.textContent=t;tip.hidden=false
 tip.style.left=Math.max(4,Math.min(e.clientX+14,innerWidth-tip.offsetWidth-10))+'px'
 tip.style.top=Math.max(4,e.clientY-48)+'px'
}
function hideTip(){$('#tip').hidden=true}
const blues=['#e3ebff','#bfd3ff','#91b3fc','#5986ef','#305cce','#173889']
function mapPanel(){
 return '<section><div class="line"><h2>Spending by state</h2><button data-view="States & territories">View all →</button></div><div class="sub">By primary place of performance</div><svg id="map" viewBox="0 0 600 360"></svg><div class="key"><span>Lower</span>'+blues.map(c=>'<b style="background:'+c+'"></b>').join('')+'<span>Higher</span></div></section>'
}
async function map(){
 const features=await mapData
 if(!$('#map'))return
 const projection=d3.geoAlbersUsa().fitExtent([[4,4],[596,356]],{type:'FeatureCollection',features})
 const path=d3.geoPath(projection)
 const states=rows('states')
 const scale=d3.scaleQuantile(states.map(s=>s.amount),blues)
 const svg=d3.select('#map')
 features.forEach(d=>{
  if(!path(d))return
  const name=d.properties.name,a=states.find(s=>s.name.toLowerCase()===name.toLowerCase())
  const shape=svg.append('path').attr('d',path(d)).attr('fill',a?scale(a.amount):'#e4e8ef')
  if(!a)return
  shape.attr('tabindex',0).attr('aria-label',name+' '+money(a.amount)).attr('role','button')
    .on('mousemove',e=>showTip(e,name+' · '+money(a.amount))).on('mouseleave',hideTip)
    .on('click',()=>{hideTip();filter('state',a.code,name)})
    .on('keydown',e=>{if(e.key==='Enter')filter('state',a.code,name)})
  if(path.area(d)>800){
   const [x,y]=path.centroid(d)
   svg.append('text').attr('x',x).attr('y',y+4).attr('text-anchor','middle').attr('fill',blues.indexOf(scale(a.amount))>=3?'white':'#193e71').text(a.code)
  }
 })
}
function table(full){
 const items=(transactions||[]).slice(0,full?50:6)
 return '<section><div class="line"><h2>Largest contract transactions</h2>'+(full?'':'<button data-view="Transactions">View all →</button>')+'</div><div class="sub">Individual actions, including modifications · Select a row for award details</div>'+
 (full?'<form id="search"><input required aria-label="Keyword" maxlength="180" placeholder="Search contract keywords"><button>Search</button></form>':'')+
 '<div class="scroll"><table><thead><tr><th>Action date</th><th>Contractor</th><th>Awarding agency</th><th>Product or service</th><th>Performance</th><th>Obligation</th></tr></thead><tbody>'+
 items.map((a,i)=>'<tr data-action="'+i+'"><td>'+esc(a['Action Date'])+'</td><td><button>'+pretty(a['Recipient Name'])+'</button></td><td>'+esc(a['Awarding Agency'])+'</td><td>'+pretty(a.product_or_service_description)+'</td><td>'+esc(a.pop_state_code||a.pop_country_name)+'</td><td>'+money(a['Transaction Amount'])+'</td></tr>').join('')+'</tbody></table></div>'+
 (!items.length?'<p>No transactions found.</p>':'')+
 (full?'<div class="pager"><button id="prev" '+(page===1?'disabled':'')+'>Previous</button>Page '+page+'<button id="next" '+(items.length<50||page>=100?'disabled':'')+'>Next</button></div>':'')+'</section>'
}
async function turn(n){
 const id=++seq
 busy(true)
 try{
  const d=await request(year,page+n)
  if(id!==seq)return
  if(!d.transactions)throw Error()
  transactions=d.transactions;page+=n;busy(false);render();window.scrollTo(0,0)
 }catch{if(id===seq){busy(false);$('#status').textContent='Page unavailable. Please retry.'}}
}
function render(){
 investigationVersion++
 history.replaceState(null,"",tab==="Profile"?"#profile/"+encodeURIComponent(profileId):tab==="Discovery"?"#discovery":tab==="Investigations"?"#investigations":location.pathname)
 $('.tools label').hidden=tab==='Profile'
 $('#filter').hidden=tab==='Profile'
 hideTip()
 const overview=tab==='Overview',tx=tab==='Transactions'
 const k=Object.keys(categories).find(k=>categories[k][0]===tab)
 all('nav button').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab))
 $('h1').textContent=overview?'Federal contract spending':tab
 $('#subtitle').textContent='U.S. federal government  ·  Oct 1, '+(year-1)+' – '+(year===currentFY?'year to date · reporting incomplete':'Sep 30, '+year)
 $('#current').textContent=tab==='Profile'?'Contractor profile':tab
 $('#date').textContent='Data retrieved '+new Date(data.date+'T00:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})
 $('#status').textContent=Object.values(data).includes(null)?'Some source queries failed. Missing panels may be incomplete.':''
 if(tab==='Profile')return contractorProfile(investigationVersion)
 if(tab==='Discovery')return discovery(investigationVersion)
 if(tab==='Investigations'&&year===currentFY){
  $('#export').disabled=true
  $('#content').innerHTML='<section>Annual comparisons are paused for the current fiscal year. Choose a completed year or <button class="link" id="recent">explore current actions in Discovery →</button></section>'
  $('#recent').onclick=()=>navigate('Discovery')
  return
 }
 if(tab==='Investigations')return investigations(investigationVersion)
 $('#content').innerHTML=overview?cards()+'<div class="grid">'+mapPanel()+rank('recipient')+'</div><div class="grid">'+rank('awarding_agency',5)+rank('psc',5)+'</div>'+table(false):tx?table(true):rank(k,100)
 if(overview)map()
 exportRows=overview||tx?transactions||[]:rows(k)
 $('#export').disabled=!exportRows.length
 $('#export').title=overview||tx?'Export this page of transactions':'Export displayed ranking'
 all('[data-view]').forEach(b=>b.onclick=()=>navigate(b.dataset.view))
 all('[data-tip]').forEach(b=>{b.onmousemove=e=>showTip(e,b.dataset.tip);b.onmouseleave=hideTip})
 all('[data-action]').forEach(b=>b.onclick=()=>detail(transactions[b.dataset.action]))
 all('[data-kind]').forEach(b=>b.onclick=()=>{
  const key=b.dataset.kind,a=rows(key)[b.dataset.index]
  filter(categories[key][1],key==='awarding_agency'?a.name:key==='recipient'?a.uei||a.name:a.code,a.name+(a.uei?' · UEI '+a.uei:''))
 })
 if(tx){
  $('#prev').onclick=()=>turn(-1);$('#next').onclick=()=>turn(1)
  $('#search').onsubmit=e=>{e.preventDefault();const v=$('#search input').value.trim();if(v)filter('search',v,'Keyword · '+v)}
 }
 if(k){
  $('#find').onsubmit=e=>{e.preventDefault();const v=$('#find input').value.trim();if(k==='recipient'&&v)filter('vendor',v,'Recipient search · '+v)}
  if(k!=='recipient')$('#find input').oninput=e=>{
   const q=e.target.value.toLowerCase()
   exportRows=rows(k).filter((a,i)=>{
    const keep=(a.name+' '+a.code).toLowerCase().includes(q)
    all('.row')[i].style.display=keep?'':'none'
    return keep
   })
   $('#export').disabled=!exportRows.length
  }
 }
}
function modal(html){$('#detail').innerHTML=html;$('dialog').showModal()}
$('#close').onclick=()=>$('dialog').close()
function detail(a){
 const entries={'Obligation':money(a['Transaction Amount']),'Action date':a['Action Date'],'Award ID':a['Award ID'],'Modification':a.Mod,'Recipient UEI':a['Recipient UEI'],'Awarding agency':a['Awarding Agency'],'Subagency':a['Awarding Sub Agency'],'Funding agency':a['Funding Agency'],'Work location':[a.pop_city_name,a.pop_state_code,a.pop_country_name].filter(Boolean).join(', '),'Product code':a.product_or_service_code}
 modal('<h2>'+pretty(a['Recipient Name'])+'</h2><p>'+esc(a['Transaction Description'])+'</p>'+Object.entries(entries).map(([k,v])=>'<div class="split"><small>'+k+'</small>'+esc(v)+'</div>').join('')+'<a target="_blank" rel="noopener" href="https://www.usaspending.gov/award/'+encodeURIComponent(a.generated_internal_id)+'/">Open award on USAspending ↗</a>'+profileButton(a['Recipient UEI']))
 bindProfiles($('#detail'))
}
$('#info').onclick=()=>modal(`<h2>Reading the numbers</h2>
<p><b>Net obligations</b> are commitments made in the federal fiscal year, less reductions. Cash payments and potential future contract values are separate measures. Red monthly bars indicate net reductions.</p>
<p><b>Awards</b> count prime contracts with activity, including modifications. A transaction is one action on an award. Grants, subcontracts and indefinite delivery vehicles are excluded.</p>
<p><b>Location</b> is the reported primary place of performance. Blue shades divide reporting locations into six groups by amount. Gray indicates missing data. National totals can include work abroad.</p>
<p><b>Contractors</b> are individual recipients. One parent company can have multiple Unique Entity IDs (UEIs). Rankings show up to 100 entries. Selecting an entry replaces the previous filter. Year comparisons use national totals.</p>
<p><b>Investigations</b> compares nominal net obligations for matched entities. The CSV includes the filtered comparison rows. The latest fiscal year can change as agencies report. A change alone does not demonstrate wrongdoing.</p>
<p><b>Contractor profiles</b> combine one recipient ID's prime contracts with lobbying reports whose client name exactly matches the company or its parent after removing suffixes like Inc. Lobbying is by calendar year and contracts by fiscal year. Similar names are listed, not counted.</p>
<p><b>Export</b> downloads the current ranking or up to 50 transactions on the overview or a transaction page. Transactions are sorted by obligation, up to 100 pages. Data is cached locally for 24 hours. Federal records may be revised or delayed.</p>
<a href="https://www.usaspending.gov/" target="_blank" rel="noopener">Explore the official source ↗</a>`)
$('#export').onclick=()=>{
 const keys=Object.keys(exportRows[0])
 function quote(v){
  let s=String(v??'')
  if(typeof v==='string'&&/^\s*[=+@-]/.test(s))s="'"+s
  return '"'+s.replaceAll('"','""')+'"'
 }
 const csv=[keys,...exportRows.map(r=>keys.map(k=>r[k]))].map(r=>r.map(quote).join(',')).join('\r\n')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}))
 a.download='horizon-'+year+'-'+(tab==='Overview'?'Transactions':tab)+'-'+page+'.csv'
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
load()

window.addEventListener('hashchange',()=>navigate(fromHash()))

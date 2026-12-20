const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)]
const paths={grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',book:'M5 21V3h14v18l-7-5Z',radio:'M9 8a5 5 0 0 0 0 8M15 8a5 5 0 0 1 0 8M6 4a10 10 0 0 0 0 16M18 4a10 10 0 0 1 0 16M11 12h2',search:'M17 17l5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',refresh:'M21 4v6h-6M3 20v-6h6M21 10A9 9 0 0 0 4 8M3 14a9 9 0 0 0 17 2',globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',pulse:'M1 12h6l3-9 4 18 3-9h6',target:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6'}
const icon=(k,on=false)=>'<svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" fill="'+(on?'#59e1c4':'none')+'" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[k]+'"/></svg>'
all('[data-icon]').forEach(e=>e.insertAdjacentHTML('afterbegin',icon(e.dataset.icon)))
const topics=['All reports','Conflict','Military','Diplomacy','Politics','Other']
const colors=['','#ff897e','#f6b863','#76baff','#b8a0fa','#94afbf']
function classify(t){
 if(/атак|удар|обстріл|загинул|вибух|attack|strike|kill|bomb|missile|shelling|clash|offensive|invasion|assault|battle|violence|\bwar\b|wounded|terror/i.test(t))return 1
 if(/військ|зсу|дрон|military|drone|defen[cs]e|troop|soldier|army|navy|naval|weapon|fighter jet|arms|forces|nato/i.test(t))return 2
 if(/peace|talks|summit|ceasefire|diploma|sanction|treaty|negotiat|ambassador|foreign|deal/i.test(t))return 3
 if(/president|election|minister|government|politic|protest|vote|party|parliament|trump|putin|congress/i.test(t))return 4
 return 5
}
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const stamp=t=>t?new Date(t*1000).toUTCString().slice(5,22)+' UTC':'Date unknown'
function age(t){
 let m=Math.floor((Date.now()/1000-t)/60)
 return !t||m<0||m>=1440?stamp(t):m<60?m+'m ago':Math.floor(m/60)+'h ago'
}
let sources=[],saved=JSON.parse(localStorage.horizon||'{}'),page=0,topic=-1,country='',records=[],markers
const svg=d3.select('#world'),layer=svg.append('g'),projection=d3.geoMercator().scale(149).translate([470,300]),path=d3.geoPath(projection)
const zoom=d3.zoom().scaleExtent([1,9]).translateExtent([[0,0],[940,490]]).on('zoom',e=>{
 layer.attr('transform',e.transform)
 layer.selectAll('.pin').attr('transform',d=>'translate('+projection([d.x,d.y])+') scale('+1/e.transform.k+')')
})
svg.call(zoom)
$('#plus').onclick=()=>svg.transition().call(zoom.scaleBy,1.6)
$('#minus').onclick=()=>svg.transition().call(zoom.scaleBy,.625)
$('#home').onclick=()=>{svg.transition().call(zoom.transform,d3.zoomIdentity);country='';render()}
fetch('world.json').then(r=>r.json()).then(w=>{
 layer.append('path').attr('d',path(d3.geoGraticule().step([20,20])())).attr('stroke','#253749').attr('stroke-width',.55).attr('fill','none')
 layer.selectAll('.land').data(topojson.feature(w,w.objects.countries).features.filter(d=>d.id!='010')).join('path').attr('d',path).attr('fill','#2b4053').attr('stroke','#101e2c').attr('stroke-width',.75)
 for(let [name,x,y] of [['NORTH AMERICA',-106,50],['SOUTH AMERICA',-61,-16],['EUROPE',17,57],['AFRICA',17,1],['ASIA',91,50],['OCEANIA',135,-26]]){
 let [a,b]=projection([x,y])
 layer.append('text').attr('x',a).attr('y',b).attr('text-anchor','middle').attr('fill','#91a5b8').style('font','10px Menlo,monospace').style('letter-spacing','2px').text(name)
 }
 markers=layer.append('g');render()
})
function selectCountry(c){country=country===c?'':c;render()}
function draw(rows){
 if(!markers)return
 markers.selectAll('*').remove()
 let pins=markers.selectAll('g').data(rows).join('g').attr('class','pin').attr('transform',d=>'translate('+projection([d.x,d.y])+') scale('+1/d3.zoomTransform(svg.node()).k+')').style('cursor','pointer').on('click',(e,d)=>selectCountry(d.country))
 pins.append('title').text(d=>d.country+' · '+d.n+' reports')
 for(let [r,o] of [[17,.12],[11,.25],[5,1]])pins.append('circle').attr('r',r).attr('fill',d=>country===d.country?'#ffba62':'#45f8cd').attr('opacity',o).attr('stroke',r===5?'#c6fff4':'none')
}
function render(){
 let q=$('input').value.trim().toLowerCase(),hours=+$('select').value
 $('#dashboard').hidden=page===1
 $('#dashboard').classList.toggle('single',page===2)
 $('#filters').hidden=page===1
 $('h1').textContent=['Global overview','Sources','Saved reports'][page]
 $('input').placeholder=page===1?'Search sources':'Search reports or countries'
 $('#directory').innerHTML=page===1?sources.filter(s=>(s.name+s.country).toLowerCase().includes(q)).map(s=>'<section><span>'+s.flag+' '+s.country+'</span><h3>'+s.name+'</h3><small>'+(s.ok?'Connected':s.updated?'Cached':'Unavailable')+' · '+s.items.length+' reports</small><p style="padding:0">Last success · '+(s.updated?stamp(s.updated):'Never')+'</p><a target="_blank" rel="noreferrer" href="'+s.url+'">RSS feed ↗</a></section>').join('')||'No sources found':''
 if(page===1)return
 $('#filters').innerHTML=(['Conflict + military',...topics]).map((t,i)=>'<button class="'+(topic===i-1?'active':'')+'">'+t+'</button>').join('')+(country?'<button class="active">'+country+' ×</button>':'')
 all('#filters button').forEach((b,i)=>b.onclick=()=>{if(i===topics.length+1)country='';else topic=i-1;render()})
 let list=(page===2?Object.values(saved):records).filter(a=>(topic===-1?a.topic<=2:!topic||a.topic===topic)&&(!hours||a.date>Date.now()/1000-hours*3600)&&[a.title,a.country,a.name,a.summary].join(' ').toLowerCase().includes(q)).sort((a,b)=>b.date-a.date)
 let rows=sources.map(s=>({...s,n:list.filter(a=>a.country===s.country).length})).filter(s=>s.n).sort((a,b)=>b.n-a.n)
 draw(rows)
 $('#count').textContent=rows.length+' locations'
 $('#ranking').innerHTML=rows.slice(0,5).map(s=>'<button class="row"><span><div class="flag">'+s.flag+'</div>'+s.country+'</span><div class="track"><div style="width:'+100*s.n/rows[0].n+'%"></div></div><small>'+s.n+'</small></button>').join('')||'<p>No matching reports</p>'
 all('.row').forEach((b,i)=>b.onclick=()=>selectCountry(rows[i].country))
 if(country)list=list.filter(a=>a.country===country)
 $('#feedTitle').textContent=page===2?'Saved ('+list.length+')':'Latest reports'
 $('#stories').innerHTML=list.map(a=>'<article tabindex="0"><div class="meta"><span class="flag">'+a.flag+'</span>'+a.country+'<small title="'+stamp(a.date)+'">'+age(a.date)+'</small></div><h3>'+esc(a.title)+'</h3><div class="meta"><span class="tag" style="--c:'+colors[a.topic]+'">'+topics[a.topic]+'</span>'+a.name+'<button aria-label="'+(saved[a.link]?'Unsave':'Save')+' report">'+icon('book',saved[a.link])+'</button></div></article>').join('')||'<p>'+(sources.length?'No matching reports.':'Waiting for feeds…')+'</p>'
 $('#stories').scrollTop=0
 all('article').forEach((el,i)=>{
 let a=list[i]
 el.onclick=()=>{
 let d=$('dialog')
 d.innerHTML='<button aria-label="Close">×</button>'+a.flag+' '+a.name+'<h2>'+esc(a.title)+'</h2><small>'+stamp(a.date)+'</small><p>'+esc(a.summary)+'</p><a rel="noreferrer" target="_blank" href="'+esc(a.link)+'">Read original article ↗</a>'
 d.querySelector('button').onclick=()=>d.close();d.showModal()
 }
 el.onkeydown=e=>{if(e.key==='Enter'&&e.target===el)el.click()}
 el.querySelector('button').onclick=e=>{
 e.stopPropagation()
 if(saved[a.link])delete saved[a.link];else saved[a.link]=a
 localStorage.horizon=JSON.stringify(saved)
 let pos=$('#stories').scrollTop;render();$('#stories').scrollTop=pos
 }
 })
}
all('nav button').forEach((b,i)=>b.onclick=()=>{
 page=i;topic=i===0?-1:0;country='';$('input').value='';$('select').value=0
 all('nav button').forEach(x=>x.classList.toggle('active',x===b));render()
})
$('input').oninput=render;$('select').onchange=render
async function load(force=false){
 let b=$('#refresh');b.disabled=true;b.innerHTML=icon('refresh')+'Updating'
 try{
 let r=await fetch(force?'/refresh':'/news',force?{method:'POST',headers:{'X-Horizon':'1'}}:{})
 sources=await r.json()
 records=sources.flatMap(({name,flag,country,items})=>items.map(a=>({...a,name,flag,country,topic:classify(a.title)})))
 $('footer').textContent=sources.filter(s=>s.ok).length+' / '+sources.length+' feeds connected · Updates every 15 min · Countries indicate source coverage · Topics estimated from headlines'
 let pos=$('#stories').scrollTop;render();$('#stories').scrollTop=pos
 if(!sources.length)setTimeout(()=>load(),4000)
 }catch(e){$('footer').textContent='Unable to update. Check the local server.';console.error(e)}
 finally{b.disabled=false;b.innerHTML=icon('refresh')+'Refresh'}
}
$('#refresh').onclick=()=>load(true)
function clock(){$('time').textContent=new Date().toISOString().slice(11,19)+' UTC'}
clock();setInterval(clock,1000);load();setInterval(()=>load(),900000)

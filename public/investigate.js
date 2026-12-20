let investigationVersion=0,dimension='recipient',direction='absolute',queryText=''
const signed=n=>(n>0?'+':'')+compact(n)
const percent=n=>n==null?'—':n.toFixed(1)+'%'
const labels={recipient:'Contractors',awarding_agency:'Agencies',psc:'Products & services',states:'States'}
async function investigations(version){
 const panel=$('#content')
 $('#export').disabled=true
 if(year===2022){
  panel.innerHTML='<section><h2>FY 2022 is the baseline</h2><p>Choose FY 2023 or later to compare two years.</p><button class="link">Compare FY 2023 with FY 2022 →</button></section>'
  $('section .link').onclick=()=>{$('#year').value=2023;$('#year').onchange({target:$('#year')})}
  return
 }
 $('#subtitle').textContent='FY '+year+' compared with FY '+(year-1)+' · Changes in net obligations'
 panel.innerHTML='<section>Comparing annual records for this selection…</section>'
 const snapshots={[year]:data}
 const years=d3.range(Math.max(2022,year-(scope?2:4)),year)
 await Promise.all(years.map(async y=>{
  try{snapshots[y]=await request(y)}catch{snapshots[y]=null}
 }))
 if(version!==investigationVersion||$('#content').classList.contains('busy'))return
 previous=snapshots[year-1]
 if(!previous?.months){
  panel.innerHTML='<section>Prior-year data unavailable. <button class="link">Retry</button></section>'
  $('section .link').onclick=render
  return
 }
 const {series}=analyze(snapshots,year,dimension)
 const now=series.at(-1),before=series.at(-2)
 const peak=d3.max([...now.values,...before.values],Math.abs)||1
 const bars=months.map((m,i)=>{
  const values=[before.values[i],now.values[i]]
  const tip=m+' · '+(year-1)+' '+money(values[0])+' / '+year+' '+money(values[1])
  return '<div class="pair" tabindex="0" aria-label="'+tip+'" data-tip="'+tip+'"><div>'+values.map(n=>'<i style="height:'+Math.abs(n||0)/peak*100+'%;'+(n<0?'background:#b64d38':'')+'"></i>').join('')+'</div>'+m+'</div>'
 }).join('')
 const measure=(name,key,description)=>{
  const a=now[key],b=before[key],diff=a!=null&&b!=null?a-b:null
  return '<div class="measure"><h3>'+name+'</h3><div><b>'+percent(a)+'</b> <span>'+(diff==null?'No comparison':(diff>0?'+':'')+diff.toFixed(1)+' pp')+'</span></div><small>'+description+' · Prior '+percent(b)+'</small></div>'
 }
 panel.innerHTML=`<div class="analysisGrid">
 <section><div class="line"><h2>Monthly obligations</h2><small><i class="swatch"></i> FY ${year-1} &nbsp; <i class="swatch recent"></i> FY ${year}</small></div>
 <div class="sub">${now.total!=null&&before.total!=null?compact(now.total)+' total · '+signed(now.total-before.total)+' year over year':'Annual comparison unavailable for incomplete months'}</div>
 <div class="chart">${bars}</div></section>
 <section>${measure('Top five contractors','concentration','Share of obligations')}${measure('September spending','september','Share in the final fiscal month')}</section></div>
 <section class="moves"><div class="line"><h2>Spending shifts</h2><small id="matched"></small></div>
 <div class="settings"><select id="dimension" aria-label="Compare by">${Object.entries(labels).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select>
 <select id="direction" aria-label="Change type"><option value="absolute">Largest dollar changes</option><option value="up">Increases</option><option value="down">Decreases</option><option value="streak">Two consecutive increases</option><option value="rebound">Rebounds after a decline</option><option value="fast">Fastest growth · $10M+ prior</option></select>
 <input type="search" id="needle" placeholder="Find within results" aria-label="Search matched results"></div>
 <div id="results"></div>
 <details><summary>How to read these leads</summary><p>Each year includes up to 100 ranked entries per category, plus reported locations. We match recipient UEIs, agency IDs, product codes or state codes. Missing or ambiguous identifiers are excluded. An absent entry could be below the cutoff. No spending is inferred from a missing row.</p>
 <p>Changes are nominal. Percent growth needs a positive baseline. Two consecutive increases require three reported years. The top five can change each year and may include related companies. Shares use net obligations, so reductions can distort them. “pp” means percentage points. Red monthly bars represent reductions. Annual shares require all 12 months.</p>
 <p>These comparisons identify questions, not misconduct. Check reporting delays, large modifications and changes in purchasing schedules. Selecting a detail link replaces the current scope.</p>
 <p>${Object.entries(snapshots).map(([y,d])=>'FY '+y+' fetched '+(d?.date||'unavailable')).join(' · ')}</p></details></section>`
 all('.pair').forEach(b=>{
  b.onmousemove=e=>showTip(e,b.dataset.tip);b.onmouseleave=hideTip
  b.onfocus=()=>{const r=b.getBoundingClientRect();showTip({clientX:r.x,clientY:r.y},b.dataset.tip)}
  b.onblur=hideTip
 })
 $('#dimension').value=dimension
 $('#direction').value=direction
 $('#needle').value=queryText
 $('#dimension').onchange=e=>{dimension=e.target.value;queryText=$('#needle').value='';display()}
 $('#direction').onchange=e=>{direction=e.target.value;display()}
 $('#needle').oninput=e=>{queryText=e.target.value;display()}
 function display(){
  const {matches,available,years}=analyze(snapshots,year,dimension)
  const chosen=matches.filter(a=>(a.name+' '+a.id).toLowerCase().includes(queryText.trim().toLowerCase())&&
   ({absolute:true,up:a.diff>0,down:a.diff<0,rebound:a.rebound,streak:a.sustained&&a.diff>0,fast:a.prior>=1e7&&a.diff>0})[direction])
  chosen.sort((a,b)=>direction==='fast'?b.pct-a.pct:Math.abs(b.diff)-Math.abs(a.diff))
  $('#matched').textContent=matches.length+' of '+available+' entries matched · '+chosen.length+' shown'
  exportRows=chosen.map(a=>({scope:label||'National',category:dimension,id:a.id,name:a.name,...Object.fromEntries(years.map((y,i)=>['FY'+y,a.history[i]])),change:a.diff,percent_change:a.pct,rebound:a.rebound,two_consecutive_increases:a.sustained&&a.diff>0}))
  $('#export').disabled=!chosen.length
  $('#export').title='Export matched spending shifts'
  const missing=!data[dimension]||!previous[dimension]
  $('#results').innerHTML=chosen.length?`<div class="scroll"><table><thead><tr><th>${labels[dimension]}</th><th>FY ${years[0]}–${year}</th><th>FY ${year-1}</th><th>FY ${year}</th><th>Change</th><th>Growth</th></tr></thead><tbody>`+chosen.map((a,i)=>{
   const max=d3.max(a.history,Math.abs)||1
   return '<tr data-move="'+i+'"><td><button>'+pretty(a.name)+'</button><small>'+esc(a.id)+(a.rebound?' · Rebound after a decline':a.sustained&&a.diff>0?' · 2 consecutive increases':'')+'</small></td><td><div class="history">'+a.history.map((v,j)=>'<i title="FY '+years[j]+' · '+money(v)+'" style="height:'+(v==null?0:Math.max(2,Math.abs(v)/max*32))+'px;'+(v<0?'background:#b64d38':'')+'"></i>').join('')+'</div></td><td>'+compact(a.prior)+'</td><td>'+compact(a.amount)+'</td><td class="'+(a.diff<0?'fall':'rise')+'">'+signed(a.diff)+'</td><td>'+percent(a.pct)+'</td></tr>'
  }).join('')+'</tbody></table></div>':'<p>'+(missing?'Ranking unavailable for one of these years.':['streak','rebound'].includes(direction)&&years.length<3?'Select FY 2024 or later for a three-year comparison.':'No matching changes. Try another category or filter.')+'</p>'
  all('[data-move]').forEach(row=>row.onclick=()=>evidence(chosen[row.dataset.move],years))
 }
 display()
}
function evidence(a,years){
 const kind=categories[dimension][1]
 const key=kind==='agency'?a.name:a.id
 modal('<h2>'+pretty(a.name)+'</h2><small>'+esc(a.id)+' · '+esc(label||'National')+'</small><p>Net obligations changed by <b>'+signed(a.diff)+'</b> from FY '+(year-1)+' to FY '+year+'.</p>'+
 years.map((y,i)=>'<div class="split"><small>FY '+y+'</small><b>'+(a.history[i]==null?'Not in available ranking':money(a.history[i]))+'</b></div>').join('')+
 (dimension==='recipient'?'<p>'+profileButton(a.id)+'</p>':'')+'<p>Compare the largest actions in both years. Did a single award modification drive the shift, or did several purchases change?</p><small>Open nationwide transactions for this entry. This replaces any existing filter.</small><div class="pager">'+[year-1,year].map(y=>'<button data-year="'+y+'">FY '+y+' actions →</button>').join('')+'</div>')
 bindProfiles($('#detail'))
 all('[data-year]').forEach(b=>b.onclick=()=>{
  $('dialog').close();year=+b.dataset.year;$('#year').value=year
  filter(kind,String(key),a.name+' · '+a.id,'Transactions')
 })
}

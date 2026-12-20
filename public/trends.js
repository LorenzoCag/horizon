// Annual ranking snapshots are truncated. Only match stable identifiers observed in both years.
function analyze(snapshots,year,kind){
 const years=Object.keys(snapshots).map(Number).sort((a,b)=>a-b)
 function index(d){
  const result=new Map()
  for(const item of d?.[kind]||[]){
   const id=({recipient:item.uei,awarding_agency:item.id,psc:item.code,states:item.shape_code})[kind]
   const amount=kind==='states'?item.aggregated_amount:item.amount
   const name=kind==='states'?item.display_name:item.name
   if(!id||!name||!Number.isFinite(amount))continue
   result.set(id,result.has(id)?null:{id,name,amount})
  }
  return result
 }
 const maps=years.map(y=>index(snapshots[y]))
 const matches=[]
 for(const entry of maps.at(-1).values()){
  if(!entry)continue
  const history=maps.map(m=>m.get(entry.id)?.amount??null)
  const prior=history.at(-2),current=history.at(-1),base=history.at(-3)
  if(prior===null||prior===undefined)continue
  const diff=current-prior
  matches.push({...entry,history,prior,diff,pct:prior>0?100*diff/prior:null,
   rebound:base!=null&&base>prior&&diff>0,
   sustained:base!=null && (base<prior&&diff>0||base>prior&&diff<0)})
 }
 const series=years.map(y=>{
  const d=snapshots[y]
  const values=Array.from({length:12},(_,i)=>d?.months?.find(m=>Number(m.time_period.month)===i+1)?.aggregated_amount??null)
  const total=values.every(Number.isFinite)?values.reduce((a,b)=>a+b,0):null
  const top=d?.recipient?.slice(0,5)
  const concentration=total>0&&top?.length===5&&top.every(r=>Number.isFinite(r.amount))?100*top.reduce((n,r)=>n+r.amount,0)/total:null
  return {year:y,values,total,concentration,september:total>0?100*values[11]/total:null}
 })
 return {years,series,matches,available:maps.at(-1).size}
}
if(typeof module!=='undefined')module.exports=analyze

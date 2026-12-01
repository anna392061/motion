/* C02-C architecture prototype ONLY. Not loaded by MOTION. or service worker.
 * In-memory reference model for a future same-database transactional summary index.
 * No IndexedDB, network, localStorage, or application mutations. */
"use strict";
const scalarFields=["id","date","start","type","title","source","sourceKey","minutes","duration","distance","hr","pace","speed","gain","cal","power","sets","shoeId","route","linkedManualId","linkedWatchId","cyclingSport","fitChecked","fitDecoder","streamsChecked","detailChecked"];
const detailFields=["cyclingRaw","routePoints","routeTimedPoints","distanceTimeSeries","hrSeries","altitudeSeries","speedSeries","paceSeries","cadenceSeries","powerSeries","splits"];
const scalar=v=>v===null||typeof v==="string"||typeof v==="boolean"||typeof v==="number"&&Number.isFinite(v);
const clone=v=>JSON.parse(JSON.stringify(v));
function project(full,revision){
 if(!full||typeof full.id!=="string"||!full.id||!Number.isSafeInteger(revision)||revision<1)throw Error("invalid record or revision");
 const summary={};
 for(const k of scalarFields)if(Object.prototype.hasOwnProperty.call(full,k)&&scalar(full[k]))summary[k]=full[k];
 // Keep existing exercise logs in the prototype: strength-core.last() reads
 // history to prefill training loads. Do not silently drop that behavior.
 if(full.type==="strength"){
  if(Array.isArray(full.log))summary.log=clone(full.log);
  if(Array.isArray(full.exNames))summary.exNames=clone(full.exNames);
 }
 const available={};
 for(const k of detailFields){
  const v=full[k];
  if(k==="cyclingRaw")available[k]=!!v?.samples?.length;
  else available[k]=Array.isArray(v)&&v.length>0;
 }
 available.archivedFit=typeof full.cyclingRaw?.fitBase64==="string"&&full.cyclingRaw.fitBase64.length>0;
 return {id:full.id,revision,summary,available};
}
function createModel(records=[]){
 let full=new Map(),index=new Map(),revisions=new Map();
 for(const row of records){
  if(full.has(row.id))throw Error("duplicate id");
  full.set(row.id,clone(row));index.set(row.id,project(row,1));revisions.set(row.id,1);
 }
 function transaction(operations,failAt=-1){
  // Staged copies model all-or-nothing commit; not a real IndexedDB test.
  const f=new Map(full),s=new Map(index),r=new Map(revisions);
  for(let i=0;i<operations.length;i++){
   if(i===failAt)throw Error("injected transaction failure");
   const op=operations[i],row=f.get(op.id),entry=s.get(op.id);
   if(op.kind==="insert"){
    if(row||op.full?.id!==op.id)throw Error("insert conflict");
    const value=clone(op.full),rev=(r.get(op.id)||0)+1;f.set(op.id,value);s.set(op.id,project(value,rev));r.set(op.id,rev);continue;
   }
   if(!row||!entry||op.expectedRevision!==entry.revision)throw Error("revision conflict");
   if(op.kind==="delete"){f.delete(op.id);s.delete(op.id);continue}
   if(op.kind!=="patch")throw Error("unknown operation");
   const next=clone(row);
   for(const [key,value] of Object.entries(op.set||{})){
    if(!scalarFields.includes(key)&&!detailFields.includes(key)&&!["log","exNames"].includes(key)||key==="id")throw Error("unsupported field");
    next[key]=clone(value);
   }
   for(const key of op.remove||[]){
    if(!scalarFields.includes(key)||key==="id")throw Error("unsupported remove");
    delete next[key];
   }
   f.set(op.id,next);s.set(op.id,project(next,entry.revision+1));r.set(op.id,entry.revision+1);
  }
  full=f;index=s;revisions=r;
 }
 return {list:()=>[...index.values()].map(clone),read:id=>full.has(id)?clone(full.get(id)):null,exportFull:()=>[...full.values()].map(clone),transaction,rebuild(){index=new Map([...full.values()].map(row=>[row.id,project(row,revisions.get(row.id))]))}};
}
function fixture(i){
 const base={id:"synthetic-"+i,date:"2026-01-01",start:"2026-01-01T10:00:00",title:"Synthetic activity",source:"Synthetic",sourceKey:"synthetic:"+i,minutes:77,distance:32};
 if(i%5===3)return {...base,type:"strength",sets:3,log:[{id:"squat",sets:[{weight:30,reps:10},{weight:30,reps:10},{weight:30,reps:10}]}],exNames:["Squat"]};
 if(i%5===4)return {...base,type:"tennis",hr:120};
 if(i%5===2){const path=Array.from({length:2501},(_,j)=>[0,j/100000,j]);return {...base,type:"run",distance:10,shoeId:"shoe-1",routePoints:path.map(p=>p.slice(0,2)),routeTimedPoints:path,distanceTimeSeries:path.map((_,j)=>[j,j*4]),hrSeries:path.filter((_,j)=>j%8===0).map((_,j)=>[j*8,145])}}
 const samples=Array.from({length:4604},(_,j)=>[j,j*7,7,75+j%30,82,null,20+j%5*.2]);
 const path=samples.map((_,j)=>[0,j/100000,j]);
 return {...base,type:"cycle",power:74,cyclingRaw:{version:2,samples,route:path,events:[{t:0,action:"start"},{t:4603,action:"stop"}],timer:4603,elapsed:4603,distance:32221,fitBase64:"A".repeat(340176)},routePoints:path.map(p=>p.slice(0,2)),routeTimedPoints:path,distanceTimeSeries:samples.map(p=>[p[0],p[1]]),powerSeries:samples.filter((_,j)=>j%12===0).map(p=>[p[0],p[3]])};
}
function estimate(n){
 let full=2,index=2;
 for(let i=0;i<n;i++){const row=fixture(i);full+=JSON.stringify(row).length+(i?1:0);index+=JSON.stringify(project(row,1)).length+(i?1:0)}
 return {records:n,fullJsonBytes:full,summaryJsonBytes:index,reductionPercent:100*(1-index/full)};
}
function tests(){
 let count=0;const check=(x,name)=>{if(!x)throw Error(name);count++};
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const fails=fn=>{try{fn();return false}catch{return true}};
 const ride={...fixture(0),futureUnknownField:{retained:true}},run=fixture(2),strength=fixture(3),watch={...fixture(4),type:"strength",linkedManualId:strength.id};strength.linkedWatchId=watch.id;
 const records=[ride,run,strength,watch],m=createModel(records),rows=m.list();
 check(rows.length===records.length,"all summaries");
 check(rows.every(r=>!detailFields.some(k=>k in r.summary)),"no raw detail in index");
 check(rows[0].available.archivedFit&&rows[0].available.cyclingRaw,"raw availability");
 check(rows[1].summary.shoeId===run.shoeId,"shoe mileage field");
 check(same(rows[2].summary.log,strength.log),"strength prefill log");
 check(rows[2].summary.linkedWatchId===watch.id&&rows[3].summary.linkedManualId===strength.id,"link pointers");
 check(same(m.exportFull(),records),"full backup complete");
 const snapshot=m.read(ride.id);snapshot.cyclingRaw.samples[0][3]=999;
 check(m.read(ride.id).cyclingRaw.samples[0][3]!==999,"read isolated");
 m.transaction([{kind:"patch",id:ride.id,expectedRevision:1,set:{title:"Renamed"}}]);
 const saved=m.read(ride.id);
 check(saved.title==="Renamed"&&same(saved.cyclingRaw,ride.cyclingRaw),"metadata patch retains full FIT");
 check(same(saved.futureUnknownField,ride.futureUnknownField),"unknown future field preserved");
 check(m.list()[0].revision===2&&m.list()[0].summary.title==="Renamed","summary updated");
 check(fails(()=>m.transaction([{kind:"patch",id:ride.id,expectedRevision:1,set:{title:"Stale"}}])),"stale revision refused");
 check(fails(()=>m.transaction([{kind:"patch",id:ride.id,expectedRevision:2,set:{id:"wrong"}}])),"identity protected");
 const before=m.exportFull(),idx=m.list();
 const unlink=[{kind:"patch",id:strength.id,expectedRevision:1,remove:["linkedWatchId"]},{kind:"patch",id:watch.id,expectedRevision:1,remove:["linkedManualId"]}];
 check(fails(()=>m.transaction(unlink,1))&&same(m.exportFull(),before)&&same(m.list(),idx),"pair atomic on injected failure");
 m.transaction(unlink);
 check(!("linkedWatchId" in m.read(strength.id))&&!("linkedManualId" in m.read(watch.id)),"pair unlink committed");
 check(m.list().find(r=>r.id===strength.id).revision===2,"pair revision updated");
 m.transaction([{kind:"delete",id:run.id,expectedRevision:1}]);
 check(m.read(run.id)===null&&!m.list().some(r=>r.id===run.id),"delete both");
 check(fails(()=>m.transaction([{kind:"insert",id:ride.id,full:ride}])),"duplicate insert rejected");
 m.transaction([{kind:"insert",id:run.id,full:run}]);
 check(same(m.read(run.id),run),"restore exact ID and data");
 check(m.list().find(r=>r.id===run.id).revision===2&&fails(()=>m.transaction([{kind:"patch",id:run.id,expectedRevision:1,set:{title:"Deleted old version"}}])),"delete and reinsert invalidates stale writer");
 const fullBefore=m.exportFull(),indexBefore=m.list();m.rebuild();
 check(same(m.exportFull(),fullBefore)&&same(m.list(),indexBefore),"rebuild derived index without touching records");
 return count;
}
if(require.main===module)console.log(JSON.stringify({assertions:tests(),estimates:[10,100,250].map(estimate)},null,2));
module.exports={project,createModel,fixture,estimate,tests};

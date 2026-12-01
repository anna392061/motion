/* Run with: node activity-storage.test.cjs */
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'runtime.js'),'utf8');
const block=source.slice(source.indexOf("const LEGACY_ACTIVITY_KEY="),source.indexOf("async function hydrate()"));
const body=source.slice(source.indexOf("function getStart(a)"),source.indexOf("function saveConfig()"));
async function runStorageTests(block,body){
 let count=0;const test=(ok,msg)=>{if(!ok)throw Error(msg);count++};
 const copy=x=>JSON.parse(JSON.stringify(x));
 function fixture({legacy='[{"id":"recovery"}]',initial=[{id:"a",type:"cycle",date:"2026-01-01",minutes:20}],failRead=false}={}){
  let disk=new Map(initial.map(x=>[x.id,copy(x)])),failNext=false,alerts=0,writes=0,exported=null;
  const db={transaction(name,mode){
   const pending=new Map([...disk].map(([k,v])=>[k,copy(v)]));let aborted=false;const requests=[];
   const tx={error:null,abort(){aborted=true;this.onabort?.()},objectStore(){return {
    getAll(){const req={};requests.push(()=>{req.result=[...pending.values()].map(copy);req.onsuccess?.()});return req},
    get(id){const req={};requests.push(()=>{req.result=pending.has(id)?copy(pending.get(id)):undefined;req.onsuccess?.()});return req},
    put(x){pending.set(x.id,copy(x))},add(x){if(pending.has(x.id))throw Error("duplicate key");pending.set(x.id,copy(x))},delete(id){pending.delete(id)},clear(){pending.clear()}
   }}};
   Promise.resolve().then(()=>{while(requests.length&&!aborted)requests.shift()();if(aborted)return;if(failNext||(mode==="readonly"&&failRead)){failNext=false;tx.error=Error("simulated failure");tx.onabort?.();return}
    if(mode==="readwrite"){disk=pending;writes++}tx.oncomplete?.()});
   return tx;
  }};
  const state={manual:[]};
  const api=new Function("openDB","localStorage","console","alert","downloadJSON","state",block+body+"\nreturn {listSavedActivities,readFullActivities,readFullActivity,patchActivityBatch,patchVisibleActivities,linkCanonicalStrength,unlinkCanonicalStrength,deleteCanonicalActivity,mergeCanonicalDetails,detailSnapshot,storeActivity,removeSavedActivity,clearActivities,writeActivityBatch,activityStorageLabel,legacyRecoveryNotice,exportLegacyActivityRecovery,addActivity};")(
   async()=>db,{getItem:()=>legacy,setItem(){throw Error("fallback write forbidden")},removeItem(){throw Error("fallback removal forbidden")}},
   {error(){}},()=>alerts++,(data,name)=>{exported={data,name}},state);
  return {api,state,fail:()=>failNext=true,read:()=>[...disk.values()],alerts:()=>alerts,writes:()=>writes,exported:()=>exported};
 }
 async function rejects(fn){try{await fn();return false}catch{return true}}
 const f=fixture();
 test(await rejects(()=>f.api.storeActivity({id:"early"})),"writes blocked before hydration");
 f.state.manual=await f.api.listSavedActivities();
 test(f.state.manual.length===1&&f.state.manual[0].id==="a","primary read, no automatic legacy merge");
 test(f.api.activityStorageLabel()==="IndexedDB"&&f.api.legacyRecoveryNotice().includes("未自动合并"),"legacy notice");
 f.api.exportLegacyActivityRecovery();
 test(f.exported().data.recoveryOnly===true&&f.exported().data.activities[0].id==="recovery","separate recovery export");
 await f.api.writeActivityBatch({put:[{id:"b"},{id:"c"}],remove:["a"]});
 test(f.read().map(x=>x.id).join(",")==="b,c","atomic batch put and remove");
 f.fail();
 test(await rejects(()=>f.api.writeActivityBatch({put:[{id:"d"}],remove:["b"]})),"abort rejects");
 test(f.read().map(x=>x.id).join(",")==="b,c","aborted batch unchanged");
 test(f.api.activityStorageLabel().includes("只读")&&f.alerts()===1,"fail closed with warning");
 test(await rejects(()=>f.api.removeSavedActivity("c"))&&f.read().length===2,"subsequent delete blocked");
 test(await rejects(()=>f.api.clearActivities())&&f.read().length===2,"subsequent clear blocked");
 const unavailable=fixture({failRead:true});
 test((await unavailable.api.listSavedActivities()).length===0&&unavailable.api.activityStorageLabel().includes("只读"),"read failure is not writable empty database");
 test(await rejects(()=>unavailable.api.storeActivity({id:"x"}))&&unavailable.writes()===0,"failed read cannot overwrite");
 unavailable.api.exportLegacyActivityRecovery();test(unavailable.exported().data.activities[0].id==="recovery","recovery available despite read failure");
 const corrupt=fixture({legacy:"malformed"});
 await corrupt.api.listSavedActivities();corrupt.api.exportLegacyActivityRecovery();
 test(corrupt.exported().data.raw==="malformed","malformed legacy preserved");
 const g=fixture();g.state.manual=await g.api.listSavedActivities();
 await g.api.addActivity({id:"n",type:"run",date:"2026-01-02",minutes:30});
 test(g.state.manual.some(x=>x.id==="n")&&g.read().some(x=>x.id==="n"),"new activity committed before visible");
 g.fail();test(await rejects(()=>g.api.addActivity({id:"z",type:"run",date:"2026-01-03",minutes:30}))&&!g.state.manual.some(x=>x.id==="z"),"failed add not visible as saved");
 const h=fixture();h.state.manual=await h.api.listSavedActivities();h.fail();
 test(await rejects(()=>h.api.addActivity({id:"duplicate",type:"cycle",date:"2026-01-01",minutes:20,hr:120}))&&h.state.manual[0].hr===undefined,"failed duplicate patch not applied");
 const j=fixture();await j.api.listSavedActivities();await j.api.clearActivities();
 test(j.read().length===0&&j.api.legacyRecoveryNotice().length>0,"clear primary retains legacy recovery");
 // C02-C1a: canonical reads, atomic explicit patches, stale-field rejection.
 const raw={id:"raw",type:"run",date:"2026-01-01",minutes:20,shoeId:"old",cyclingRaw:{samples:[[0,0,1,20]],fitBase64:"synthetic"},futureUnknown:{flag:true}};
 const k=fixture({initial:[raw,{id:"second",type:"run",shoeId:"old"}]});k.state.manual=await k.api.listSavedActivities();
 test((await k.api.readFullActivity("raw")).cyclingRaw.fitBase64==="synthetic"&&await k.api.readFullActivity("missing")===null,"full by-id read and missing sentinel");
 const full=await k.api.readFullActivities();full[0].cyclingRaw.samples[0][3]=999;
 test(k.read()[0].cyclingRaw.samples[0][3]===20,"detached full read");
 // Simulate committed changes by another writer after hydration.
 await k.api.storeActivity({...raw,futureUnknown:{flag:true,newField:5},cyclingRaw:{...raw.cyclingRaw,fitBase64:"new-original"}});
 const op={id:"raw",set:{shoeId:"new"},remove:[],expect:{type:"run",shoeId:"old"}};
 await k.api.patchVisibleActivities([op]);
 test(k.read()[0].shoeId==="new"&&k.state.manual[0].shoeId==="new","patch publishes after commit");
 test(k.read()[0].cyclingRaw.fitBase64==="new-original"&&k.read()[0].futureUnknown.newField===5,"current canonical detail and unknown fields retained");
 test(await rejects(()=>k.api.patchVisibleActivities([op]))&&k.api.activityStorageLabel()==="IndexedDB","stale scalar rejected without blocking storage");
 test(await rejects(()=>k.api.patchActivityBatch([{id:"missing",set:{shoeId:"new"},remove:[],expect:{shoeId:undefined}}]))&&!k.read().some(x=>x.id==="missing"),"missing row not recreated");
 test(await rejects(()=>k.api.patchActivityBatch([{id:"raw",set:{cyclingRaw:null},remove:[],expect:{cyclingRaw:undefined}}])),"raw data replacement forbidden");
 test(await rejects(()=>k.api.patchActivityBatch([{id:"raw",set:{shoeId:null},remove:[],expect:{}}])),"expected old value required");
 const before=JSON.stringify(k.read());
 const batch=[{id:"raw",set:{},remove:["shoeId"],expect:{shoeId:"new"}},{id:"second",set:{},remove:["shoeId"],expect:{shoeId:"wrong"}}];
 test(await rejects(()=>k.api.patchVisibleActivities(batch))&&JSON.stringify(k.read())===before&&k.state.manual[0].shoeId==="new","second patch conflict rolls back entire batch");
 batch[1].expect.shoeId="old";await k.api.patchVisibleActivities(batch);
 test(k.read().every(x=>!("shoeId" in x))&&k.state.manual.every(x=>!("shoeId" in x)),"explicit field removal committed");
 k.fail();test(await rejects(()=>k.api.patchVisibleActivities([{id:"raw",set:{shoeId:"bad"},remove:[],expect:{shoeId:undefined}}]))&&!k.state.manual[0].shoeId&&k.api.activityStorageLabel().includes("只读"),"I/O abort blocks writes and preserves visible state");
 const failBackup=fixture({failRead:true});test(await rejects(()=>failBackup.api.readFullActivities()),"full read failure throws instead of empty backup");
 // C02-C1b1: current canonical pair and deletion semantics.
 const manual={id:"m",type:"strength",date:"2026-01-01",log:[{id:"squat",sets:[{weight:30,reps:10}]}],future:{keep:true}};
 const watch={id:"w",type:"strength",date:"2026-01-01",source:"Apple Watch",hrSeries:[[0,100]],future:{keep:true}};
 const pair=fixture({initial:[manual,watch]});pair.state.manual=await pair.api.listSavedActivities();
 const [m,w]=pair.state.manual;
 await pair.api.storeActivity({...watch,hrSeries:[[0,130]],future:{keep:true,newer:true}});
 await pair.api.linkCanonicalStrength(m,w);
 test(pair.read()[0].linkedWatchId==="w"&&pair.read()[1].linkedManualId==="m"&&m.linkedWatchId==="w"&&w.linkedManualId==="m","reciprocal link committed");
 test(pair.read()[1].hrSeries[0][1]===130&&pair.read()[1].future.newer,"link preserves current raw Watch data");
 const oldPair=JSON.stringify(pair.read());pair.fail();
 test(await rejects(()=>pair.api.unlinkCanonicalStrength(m))&&JSON.stringify(pair.read())===oldPair&&m.linkedWatchId==="w","failed unlink leaves both disk and UI unchanged");
 const stale=fixture({initial:[manual,watch]});stale.state.manual=await stale.api.listSavedActivities();
 await stale.api.storeActivity({...watch,linkedManualId:"another"});
 test(await rejects(()=>stale.api.linkCanonicalStrength(...stale.state.manual))&&stale.api.activityStorageLabel()==="IndexedDB"&&!stale.read()[0].linkedWatchId,"changed link guard rejects without blocking");
 const linked={...manual,linkedWatchId:"w"},linkedWatch={...watch,linkedManualId:"m"};
 const u=fixture({initial:[linked,linkedWatch]});u.state.manual=await u.api.listSavedActivities();
 await u.api.storeActivity({...linkedWatch,hrSeries:[[0,150]],unknown:"keep"});
 await u.api.unlinkCanonicalStrength(u.state.manual[0]);
 test(u.read().every(x=>!x.linkedManualId&&!x.linkedWatchId)&&u.state.manual.every(x=>!x.linkedManualId&&!x.linkedWatchId),"unlink clears only both pointers");
 test(u.read()[1].unknown==="keep"&&u.read()[1].hrSeries[0][1]===150,"unlink preserves current details");
 const orphan=fixture({initial:[linked,{...watch,linkedManualId:"another"}]});orphan.state.manual=await orphan.api.listSavedActivities();
 await orphan.api.unlinkCanonicalStrength(orphan.state.manual[0]);
 test(!orphan.read()[0].linkedWatchId&&orphan.read()[1].linkedManualId==="another","unrelated pointer untouched");
 const missing=fixture({initial:[linked]});missing.state.manual=await missing.api.listSavedActivities();
 await missing.api.unlinkCanonicalStrength(missing.state.manual[0]);
 test(missing.read().length===1&&!missing.read()[0].linkedWatchId,"orphan cleanup never recreates partner");
 const del=fixture({initial:[linked,linkedWatch]});del.state.manual=await del.api.listSavedActivities();
 await del.api.storeActivity({...linkedWatch,hrSeries:[[0,160]],newField:1});
 await del.api.storeActivity({id:"hidden",linkedWatchId:"m",future:7});
 await del.api.deleteCanonicalActivity(del.state.manual[0]);
 test(del.read().length===2&&!del.read().some(x=>x.id==="m")&&del.state.manual.length===1,"delete canonical target");
 test(del.read().every(x=>!x.linkedManualId&&!x.linkedWatchId)&&del.read().find(x=>x.id==="w").newField===1&&del.read().find(x=>x.id==="hidden").future===7,"delete clears all incoming pointers without replacing payload");
 const d2=fixture({initial:[linked,linkedWatch]});d2.state.manual=await d2.api.listSavedActivities();d2.fail();
 test(await rejects(()=>d2.api.deleteCanonicalActivity(d2.state.manual[0]))&&d2.read().length===2&&d2.read()[1].linkedManualId==="m"&&d2.state.manual.length===2,"delete abort atomic");
 const d3=fixture({initial:[manual,watch]});d3.state.manual=await d3.api.listSavedActivities();await d3.api.storeActivity(linked);
 test(await rejects(()=>d3.api.deleteCanonicalActivity(d3.state.manual[0]))&&d3.read().length===2,"stale deletion refuses newly linked target");
 const d4=fixture({initial:[linked,linkedWatch]});d4.state.manual=await d4.api.listSavedActivities();
 test(await rejects(()=>d4.api.patchActivityBatch([{id:"m",set:{type:"run"},remove:[],expect:{type:"strength"}}]))&&d4.read()[0].type==="strength","cannot change linked sport without unlink");
 // C02-C1b2a: imported detail merges preserve canonical data and reject stale replacement.
 const source={id:"source",type:"cycle",date:"2026-01-01",minutes:20,sourceKey:"garmin:1",title:"Original",cyclingRaw:{version:2,samples:[[0,0,1,70]],fitBase64:"original"},routePoints:[[0,0]],future:{keep:true}};
 const imp=fixture({initial:[source]});imp.state.manual=await imp.api.listSavedActivities();
 const snap=imp.api.detailSnapshot(imp.state.manual[0]);
 await imp.api.storeActivity({...source,title:"Renamed elsewhere",future:{keep:true,newer:true},shoeId:"other"});
 await imp.api.mergeCanonicalDetails(snap,{...source,powerSeries:[[0,100]],cyclingRaw:{version:2,samples:[[0,0,1,100]]}},"sync");
 test(imp.read()[0].title==="Renamed elsewhere"&&imp.read()[0].shoeId==="other"&&imp.read()[0].future.newer,"canonical unrelated fields preserved");
 test(imp.read()[0].cyclingRaw.fitBase64==="original"&&imp.read()[0].cyclingRaw.samples[0][3]===100,"archive retained with refreshed samples");
 test(await rejects(()=>imp.api.mergeCanonicalDetails(snap,{...source,cyclingRaw:{version:2,samples:[[0,0,1,200]]}},"sync"))&&imp.read()[0].cyclingRaw.samples[0][3]===100,"stale raw replacement rejected");
 const latest=imp.api.detailSnapshot(imp.state.manual[0]);
 test(await rejects(()=>imp.api.mergeCanonicalDetails(latest,{...source,cyclingRaw:{version:2,samples:[[0,0,1,200]],fitBase64:"different"}},"fit"))&&imp.api.activityStorageLabel()==="IndexedDB","different original FIT refused");
 await imp.api.mergeCanonicalDetails(latest,{...source,cyclingRaw:{version:1,samples:[[0,0,1,1]]}},"fit");
 test(imp.read()[0].cyclingRaw.version===2,"no raw version downgrade");
 await imp.api.mergeCanonicalDetails(latest,{...source,routePoints:[]},"sync");test(imp.read()[0].routePoints.length===1,"empty detail never erases data");
 const absent=fixture({initial:[]});absent.state.manual=await absent.api.listSavedActivities();
 test(await rejects(()=>absent.api.mergeCanonicalDetails(source,source,"sync"))&&absent.read().length===0,"refresh never resurrects deleted record");
 const ded=fixture({initial:[]});ded.state.manual=await ded.api.listSavedActivities();
 await ded.api.storeActivity(source);
 test(await ded.api.addActivity({...source,id:"new-id",hr:125})==="duplicate"&&ded.read().length===1&&ded.read()[0].hr===125,"dedupe against current disk not stale UI");
 test(ded.state.manual.length===1&&ded.state.manual[0].id==="source","canonical duplicate published");
 test(await rejects(()=>ded.api.addActivity({...source,sourceKey:"garmin:2",date:"2026-02-01"}))&&ded.read().length===1,"ID collision cannot overwrite");
 const diff=fixture({initial:[source]});diff.state.manual=await diff.api.listSavedActivities();
 await diff.api.mergeCanonicalDetails(diff.api.detailSnapshot(diff.state.manual[0]),{...source,sourceKey:"intervals:2",routePoints:[[1,1]]},"sync");
 test(diff.read()[0].routePoints[0][0]===0,"different source cannot replace existing detail");
 const abort=fixture({initial:[source]});abort.state.manual=await abort.api.listSavedActivities();abort.fail();
 test(await rejects(()=>abort.api.mergeCanonicalDetails(abort.api.detailSnapshot(abort.state.manual[0]),{...source,hr:120},"sync"))&&abort.state.manual[0].hr===undefined&&abort.read()[0].hr===undefined,"failed merge does not publish");
 return count;
}
runStorageTests(block,body).then(count=>console.log(count+' storage assertions passed')).catch(e=>{console.error(e);process.exitCode=1});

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
   const pending=new Map([...disk].map(([k,v])=>[k,copy(v)]));let aborted=false;
   const tx={error:null,abort(){aborted=true;this.onabort?.()},objectStore(){return {
    getAll(){return {result:[...pending.values()].map(copy)}},
    put(x){pending.set(x.id,copy(x))},delete(id){pending.delete(id)},clear(){pending.clear()}
   }}};
   Promise.resolve().then(()=>{if(aborted)return;if(failNext||(mode==="readonly"&&failRead)){failNext=false;tx.error=Error("simulated failure");tx.onabort?.();return}
    if(mode==="readwrite"){disk=pending;writes++}tx.oncomplete?.()});
   return tx;
  }};
  const state={manual:[]};
  const api=new Function("openDB","localStorage","console","alert","downloadJSON","state",block+body+"\nreturn {listSavedActivities,storeActivity,removeSavedActivity,clearActivities,writeActivityBatch,activityStorageLabel,legacyRecoveryNotice,exportLegacyActivityRecovery,addActivity};")(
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
 return count;
}
runStorageTests(block,body).then(count=>console.log(count+' storage assertions passed')).catch(e=>{console.error(e);process.exitCode=1});

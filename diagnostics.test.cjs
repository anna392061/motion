/* C02-A deterministic diagnostic module tests, no real activity data. */
"use strict";
function runDiagnosticsTests(createDiagnostics){
 let clock=0,stored=null,frames=[],observerCount=0,observer;
 class Observer{
  static supportedEntryTypes=["longtask"];
  constructor(cb){this.cb=cb;observer=this;observerCount++}
  observe(){}
  disconnect(){this.stopped=true}
 }
 const storage={getItem:()=>stored,setItem:(k,v)=>stored=v,removeItem:()=>stored=null};
 const env={storage,performance:{now:()=>clock},Observer,raf:fn=>frames.push(fn),visible:()=>true};
 const api=createDiagnostics(env);
 let checks=0;const check=(ok,name)=>{if(!ok)throw Error(name);checks++};
 check(!api.isEnabled()&&api.begin("archive-read")===null&&observerCount===0,"default off");
 check(api.setEnabled(true)&&stored==="1"&&observerCount===1,"explicit enable");
 const token=api.begin("archive-read");clock=20;api.end(token,100);
 check(api.report().events[0].ms===20&&api.report().events[0].count===100,"read duration and count");
 check(api.begin("private-name")===null,"fixed labels");
 api.end({label:"private-url",t:0,epoch:1});check(api.report().events.length===1,"reject unknown stage");
 api.startupReady();clock=35;frames.shift()();clock=50;frames.shift()();
 check(api.report().events.some(x=>x.stage==="startup-frame-estimate"&&x.ms===50),"frame estimate");
 api.startupReady();check(api.report().events.filter(x=>x.stage==="startup-ready").length===1,"single startup event");
 observer.cb({getEntries:()=>[{duration:51,name:"secret",attribution:[{containerSrc:"secret"}]}]});
 check(JSON.stringify(api.report()).includes("long-task")&&!JSON.stringify(api.report()).includes("secret"),"no attribution");
 const copy=api.report();copy.events[0].ms=999;check(api.report().events[0].ms===20,"snapshot isolated");
 const reload=createDiagnostics(env);
 check(reload.isEnabled()&&reload.report().events.length===0,"only opt-in persists across reload");
 for(let i=0;i<140;i++){const t=api.begin("cycling-stream");clock++;api.end(t,1000)}
 check(api.report().events.length===120&&api.report().dropped>0,"bounded");
 const old=api.begin("archive-read"),before=api.report();api.setEnabled(false);clock+=1;api.end(old,1);
 check(!api.isEnabled()&&stored===null&&JSON.stringify(api.report().events)===JSON.stringify(before.events),"stop preserves report and rejects stale mark");
 api.clear();check(api.report().events.length===0,"clear");
 const blocked=createDiagnostics({storage:{getItem(){throw Error("blocked")},setItem(){throw Error("blocked")}},performance:{now:()=>clock}});
 check(!blocked.isEnabled()&&!blocked.setEnabled(true)&&blocked.isEnabled(),"blocked storage supports page-only recording");
 check(!blocked.report().longTaskSupported,"no unsupported observer");
 const stale=reload.begin("archive-read");reload.clear();reload.end(stale,20);
 check(reload.report().events.length===0,"clear invalidates active marks");
 const hidden=createDiagnostics({storage:{getItem:()=>"1"},performance:{now:()=>clock},raf:()=>{throw Error("must not schedule")},visible:()=>false});
 hidden.startupReady();check(hidden.report().events.length===1&&hidden.report().events[0].stage==="startup-ready","hidden page no frame estimate");
 return checks;
}
if(require.main===module)console.log(runDiagnosticsTests(require("./diagnostics.js").createDiagnostics)+" diagnostic assertions passed");
module.exports={runDiagnosticsTests};

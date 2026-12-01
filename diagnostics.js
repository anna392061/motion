/* MOTION. opt-in, local-only timing diagnostics — RC15 */
(function(){
"use strict";
function createDiagnostics(env){
 const KEY="motion-diagnostics-enabled-v1",LIMIT=120;
 const labels=new Set(["archive-read","first-render","startup-ready","startup-frame-estimate","overview-render","activity-detail","cycling-stream","cycling-splits","chart-axis-switch","startup-insights","long-task"]);
 let enabled=false,epoch=0,events=[],dropped=0,observer=null,first=false;
 try{enabled=env.storage?.getItem(KEY)==="1"}catch{}
 const now=()=>{try{return env.performance.now()}catch{return null}};
 const number=n=>typeof n==="number"&&Number.isFinite(n)&&n>=0;
 function record(label,ms,count){
  if(!enabled||!labels.has(label)||!number(ms))return;
  const row={stage:label,ms:Math.round(ms*100)/100};
  if(number(count)&&Number.isSafeInteger(count))row.count=count;
  if(events.length===LIMIT){events.shift();dropped++}
  events.push(row);
 }
 function begin(label){if(!enabled||!labels.has(label))return null;const t=now();return number(t)?{label,t,epoch}:null}
 function end(token,count){if(!enabled||!token||token.epoch!==epoch)return;const t=now();if(number(t))record(token.label,t-token.t,count)}
 function observe(){
  if(!enabled||observer||!env.Observer?.supportedEntryTypes?.includes("longtask"))return;
  try{const generation=epoch;observer=new env.Observer(list=>{
   if(!enabled||generation!==epoch)return;
   for(const entry of list.getEntries())record("long-task",entry.duration);
  });observer.observe({entryTypes:["longtask"]})}catch{try{observer?.disconnect()}catch{}observer=null}
 }
 function stopObserver(){try{observer?.disconnect()}catch{}observer=null}
 function setEnabled(value){
  enabled=!!value;epoch++;stopObserver();
  let persisted=true;try{if(enabled)env.storage?.setItem(KEY,"1");else env.storage?.removeItem(KEY);if(!env.storage)persisted=false}catch{persisted=false}
  if(enabled){events=[];dropped=0;observe()}
  return persisted;
 }
 function clear(){epoch++;stopObserver();events=[];dropped=0;if(enabled)observe()}
 function startupReady(){
  if(!enabled||first)return;first=true;
  const t=now();if(number(t))record("startup-ready",t);
  // Two animation frames approximate a displayed frame, not guaranteed paint.
  const generation=epoch;
  if(env.raf&&env.visible?.()){
   env.raf(()=>{if(enabled&&epoch===generation&&env.visible?.())env.raf(()=>{
    if(enabled&&epoch===generation&&env.visible?.()){const v=now();if(number(v))record("startup-frame-estimate",v)}
   })});
  }
 }
 function report(){
  return {format:"motion-performance-v1",appVersion:"1.4.12-rc.15",enabled,limits:{events:LIMIT},dropped,longTaskSupported:!!env.Observer?.supportedEntryTypes?.includes("longtask"),events:events.map(e=>({...e}))};
 }
 observe();
 return {begin,end,startupReady,setEnabled,clear,report,isEnabled:()=>enabled};
}
if(typeof module!=="undefined"&&module.exports){module.exports={createDiagnostics};return}
if(typeof window==="undefined")return;
let storage=null;try{storage=window.localStorage}catch{}
const api=createDiagnostics({storage,performance:window.performance,Observer:window.PerformanceObserver,raf:window.requestAnimationFrame?.bind(window),visible:()=>document.visibilityState==="visible"});
function panel(){
 const data=api.report(),n=data.events.length;
 return '<section class="section" id="motion-diagnostics"><h2 class="section-title">性能诊断 · 本地</h2><div class="card p18"><p class="helper">默认关闭。只记录耗时与数量，不记录运动内容、标识、位置或口令，不自动上传。开启后重新打开应用可测量启动。</p><div class="settings-row"><div><b>'+(api.isEnabled()?"正在记录":"已关闭")+'</b><small>'+n+' / 120 条'+(data.dropped?' · 已覆盖 '+data.dropped+' 条':'')+'</small></div><button class="soft-btn" onclick="MOTIONDiagnostics.toggle()">'+(api.isEnabled()?"停止":"开启")+'</button></div><div class="row" style="gap:8px;flex-wrap:wrap"><button class="soft-btn" onclick="MOTIONDiagnostics.exportReport()" '+(n?"":"disabled")+'>导出诊断 JSON</button><button class="soft-btn" onclick="MOTIONDiagnostics.clearReport()">清空诊断</button></div><p class="helper">报告仅在当前页面内存中，关闭或刷新页面后消失。导出前可自行检查；不包含浏览器标识。长任务检测取决于浏览器支持。</p></div></section>';
}
function refresh(){const el=document.getElementById("motion-diagnostics");if(el)el.outerHTML=panel()}
window.MOTIONDiagnostics={...api,panel,toggle(){const value=!api.isEnabled(),saved=api.setEnabled(value);refresh();if(typeof toast==="function")toast(value?(saved?"已开启。重新打开应用可记录启动":"仅本页开启，无法保存诊断开关"):"已停止记录")},clearReport(){api.clear();refresh()},exportReport(){const report=api.report();if(report.events.length&&typeof downloadJSON==="function")downloadJSON(report,"MOTION-performance.json");refresh()}};
})();

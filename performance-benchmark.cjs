// C02. Run locally; optional private FIT. No network or app-data writes.
"use strict";
const fs=require("node:fs"),{performance}=require("node:perf_hooks"),os=require("node:os");
const {loadEngine}=require("./fit-regression.cjs");
const {api,decode}=loadEngine();
const channels=[["speed","km/h"],["power","W"],["cadence","rpm"],["heartRate","bpm"],["elevation","m"]];
function synthetic(hours){
 const n=Math.round(hours*3600);
 return {version:2,samples:Array.from({length:n+1},(_,i)=>[i,i*7,7,100+50*Math.sin(i/20),80,120,20+8*Math.sin(i/150)]),timer:n,elapsed:n,distance:n*7,events:[{t:0,action:"start"},{t:n,action:"stop"}]};
}
function stats(xs){xs.sort((a,b)=>a-b);const q=p=>+xs[Math.ceil(xs.length*p)-1].toFixed(2);return {median:q(.5),p95:q(.95),max:q(1),n:xs.length}}
function measure(fn,n=25){for(let i=0;i<4;i++)fn();const xs=[];for(let i=0;i<n;i++){const t=performance.now();fn();xs.push(performance.now()-t)}return stats(xs)}
function charts(a,axis){return channels.map(([key,unit])=>api.metricChart(a,key,key,unit,"#888888",axis)).join("")}
function detail(raw){api.clearActivityStream();const a={type:"cycle",cyclingRaw:raw};return [api.summaryFields(a),charts(a,"moving"),api.gradeChart(a)]}
function benchmark(raw,n=25){
 const a={type:"cycle",cyclingRaw:raw},stream=api.buildActivityStream(raw);
 if(!stream)throw Error("Movement stream unavailable");
 api.clearActivityStream();let memory=null;
 if(global.gc){
  global.gc();const before=process.memoryUsage().heapUsed;detail(raw);const afterDetail=process.memoryUsage().heapUsed;
  global.gc();const retained=process.memoryUsage().heapUsed;
  api.clearActivityStream();global.gc();const cleared=process.memoryUsage().heapUsed;
  const mib=v=>+(v/1048576).toFixed(2);
  memory={snapshotBeforeGcMiB:mib(afterDetail-before),retainedAfterGcMiB:mib(retained-before),afterClearMiB:mib(cleared-before)};
 }
 const timings={build:measure(()=>api.buildActivityStream(raw),n),split5:measure(()=>api.analyzeStream(stream,5),n),allSplits:measure(()=>[5,10,20,30].map(k=>api.analyzeStream(stream,k)),n),coldDetail:measure(()=>detail(raw),n),axisSwitch:measure(()=>charts(a,"elapsed"),n),grade:measure(()=>api.gradeChart(a),n)};
 api.clearActivityStream();
 return {samples:raw.samples.length,timings,memory,serializedJsonBytes:Buffer.byteLength(JSON.stringify(raw))};
}
function main(){
 const result={environment:{node:process.version,platform:process.platform,cpu:os.cpus()[0]?.model},workloads:{}};
 if(process.argv[2]){
  const b=fs.readFileSync(process.argv[2]),bytes=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
  result.decode=measure(()=>api.fromDecoded(decode(bytes)));
  result.workloads.privateFit=benchmark(api.fromDecoded(decode(bytes)));
 }
 for(const h of [2,8,12])result.workloads[h+"h"]=benchmark(synthetic(h));
 console.log(JSON.stringify(result,null,2));
}
if(require.main===module)main();
module.exports={synthetic,stats,benchmark};

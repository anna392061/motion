// Local-only real FIT benchmark. Never commits/uploads input or output.
"use strict";
const fs=require("node:fs"),path=require("node:path");
function loadEngine(root=__dirname){
 const source=fs.readFileSync(path.join(root,"cycling-analytics.js"),"utf8");
 const importer=fs.readFileSync(path.join(root,"v14.js"),"utf8");
 const api=new Function("return (\n"+source.trim().replace(/;\s*$/,"")+"\n)")();
 const start=importer.indexOf("function decodeRawFit("),end=importer.indexOf("async function getFITContents(",start);
 if(start<0||end<0)throw Error("Local FIT decoder not found");
 const helpers=importer.split("\n").filter(l=>l.startsWith("function validNum(")||l.startsWith("function getMetric("));
 if(helpers.length!==2)throw Error("FIT decoder helpers not found");
 const decode=new Function("window",helpers.join("\n")+"\n"+importer.slice(start,end)+"\nreturn decodeRawFit")({MOTIONCycling:api});
 return {api,decode};
}
function report(api,decoded){
 const raw=api.fromDecoded(decoded),activity={type:"cycle",cyclingRaw:raw,source:"FIT"};
 const before=JSON.stringify(raw),issues=[],checks=[];
 function check(name,pass){checks.push({name,pass:!!pass});if(!pass)issues.push(name)}
 const splits={};
 for(const km of [5,10,20,30]){
  const result=api.analyze(raw,km);if(!result){check(km+"km analyzable",false);continue}
  const o=result.overall,r=result.rows;
  for(const key of ["elapsedConserved","distance","time"])check(km+"km "+key,result.checks[key]===true);
  if(result.reliableTimer)for(const key of ["timerConserved","partitionConserved"])check(km+"km "+key,result.checks[key]===true);
  if(Number.isFinite(o.moving)&&r.every(x=>Number.isFinite(x.moving)))check(km+"km moving sum",Math.abs(r.reduce((s,x)=>s+x.moving,0)-o.moving)<.01);
  if(Number.isFinite(o.gain)&&r.every(x=>Number.isFinite(x.gain)))check(km+"km gain sum",Math.abs(r.reduce((s,x)=>s+x.gain,0)-o.gain)<.01);
  check(km+"km NP coverage",r.every(x=>x.np===null||x.npStats?.timeCoverage>=.95-1e-8&&x.npStats?.windowCoverage>=.9-1e-8&&x.npStats.validWindows>0));
  splits[km]={checks:result.checks,overall:o,rows:r};
 }
 const fields=api.summaryFields(activity),calories=api.summaryCalories(activity),charts={},grade=api.gradeData(raw);
 const get=label=>fields.find(x=>x[0]===label);
 for(const [key,label,format] of [["distance","距离",v=>(v/1000).toFixed(2)+" km"],["power","平均功率",v=>v.toFixed(0)+" W"],["cadence","平均踏频",v=>v.toFixed(0)+" rpm"],["np","标准化功率（设备）",v=>v.toFixed(0)+" W"],["ascent","累计爬升",v=>v.toFixed(0)+" m"],["heartRate","平均心率",v=>v.toFixed(0)+" bpm"]])if(Number.isFinite(raw[key]))check("session "+key,get(label)?.[1]===format(raw[key])&&get(label)?.[2]==="device");
 if(Number.isFinite(raw.calories))check("session calories",calories.value===raw.calories&&calories.source==="device");
 const timeline=api.movingChartTimeline(activity);
 for(const axis of ["moving","elapsed"]){
  charts[axis]={};
  for(const [key,unit] of [["speed","km/h"],["power","W"],["cadence","rpm"],["heartRate","bpm"],["elevation","m"]]){
   const data=api.metricChartSeries(activity,key,axis);
   const html=api.metricChart(activity,key,key,unit,"#888888",axis);
   const pts=data.points,shownRuns=new Set(pts.map(p=>p[2])).size;
   const paths=(html.match(/\bd="([ML][^"]*)"/)?.[1].match(/M/g)||[]).length;
   check(axis+" "+key+" bounded",pts.length<=380);
   check(axis+" "+key+" SVG runs",paths===shownRuns&&!html.includes("NaN")&&!html.includes("Infinity"));
   check(axis+" "+key+" chronological",pts.every((p,i)=>i===0||p[0]>=pts[i-1][0]));
   if(pts.length)check(axis+" "+key+" extrema",Math.min(...pts.map(p=>p[1]))===data.min&&Math.max(...pts.map(p=>p[1]))===data.max);
   if(axis==="moving"&&timeline)check(key+" moving span",data.axis==="moving"&&Math.abs(data.xMax-data.xMin-timeline.duration)<.01);
   charts[axis][key]={axis:data.axis,count:data.count,shown:pts.length,min:data.min,max:data.max,span:data.xMax-data.xMin,runCount:data.runCount,shownRuns,unmapped:data.unmapped};
  }
 }
 const valid=grade.points.filter(p=>Number.isFinite(p[1]));
 check("grade bounded",grade.points.length<=600);
 check("grade SVG finite",!api.gradeChart(activity).includes("NaN"));
 check("source unchanged",JSON.stringify(raw)===before);
 return {engine:"MOTION. local FIT decoder",recordCount:raw.samples.length,timerEventCount:raw.events.length,powerMissing:raw.samples.filter(p=>p[3]===null).length,session:decoded.session,fields,calories,splits,charts,grade:{window:grade.window,valid:valid.length,count:grade.points.length,coverage:grade.covered,min:valid.length?Math.min(...valid.map(p=>p[1])):null,max:valid.length?Math.max(...valid.map(p=>p[1])):null},checks,issues};
}
function main(){
 const input=process.argv[2];if(!input){console.error("Usage: node fit-regression.cjs /private/path/activity.fit [local-report.json]");process.exitCode=2;return}
 const {api,decode}=loadEngine(),b=fs.readFileSync(input),decoded=decode(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
 const result=report(api,decoded),json=JSON.stringify(result,null,2);
 if(process.argv[3])fs.writeFileSync(process.argv[3],json+"\n",{flag:"wx"});else console.log(json);
 console.error(result.checks.filter(c=>c.pass).length+"/"+result.checks.length+" invariant checks passed; inspect data quality and external reference separately.");
 if(result.issues.length)process.exitCode=1;
}
if(require.main===module)main();
module.exports={loadEngine,report};

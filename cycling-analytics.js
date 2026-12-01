/* MOTION. cycling analytics — v1.4.12-rc.14; independent of running */
(function cyclingModule(){
"use strict";
const DISTANCES=[5,10,20,30], MAX_GAP=10, MIN_COVERAGE=.95, NP_WINDOW=30, NP_MAX_GAP=5, NP_SHORT=600, NP_MIN_TIME_COVERAGE=.95, NP_MIN_WINDOW_COVERAGE=.90, ELEVATION_DEADBAND=.5, ELEVATION_MIN_COVERAGE=.95;
const finite=n=>typeof n==="number"&&Number.isFinite(n);
const safe=(n,min=0,max=Infinity)=>finite(n)&&n>=min&&n<=max?n:null;
const avg=(sum,secs,total)=>total>0&&secs/total>=MIN_COVERAGE?sum/secs:null;
const round=(v,d=0)=>finite(v)?Number(v.toFixed(d)):null;
function eventAction(event,type){
 const e=String(event).toLowerCase().replace(/[_\s-]/g,""),t=String(type).toLowerCase().replace(/[_\s-]/g,"");
 if(e!=="timer"&&e!=="0")return null;
 if(t==="start"||t==="0")return "start";
 if(["stop","stopall","stopdisable","stopdisableall","1","4","8","9"].includes(t))return "stop";
 return null;
}
function timerEvents(events,startMs,asTimestamp){
 return (events||[]).map(e=>({t:(asTimestamp(e.timestamp)-startMs)/1000,action:eventAction(e.event,e.eventType)})).filter(e=>finite(e.t)&&e.action).sort((a,b)=>a.t-b.t);
}
function archiveFit(buffer){const bytes=new Uint8Array(buffer);let binary="";for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(binary)}
function fromDecoded(decoded){
 const {rows,route,session,events}=decoded;
 const samples=rows.map(r=>[r.t,safe(r.dist),safe(r.speed,0,100),safe(r.power,0,5000),safe(r.cadence,0,300),safe(r.hr,0,255),safe(r.alt,-1000,10000)]);
 return {version:2,samples,route:route||[],events:events||[],timer:safe(session.totalTimerTime),elapsed:safe(session.totalElapsedTime),distance:safe(session.totalDistance),np:safe(session.normalizedPower,0,5000),cadence:safe(session.avgCadence,0,300),power:safe(session.avgPower,0,5000),ascent:safe(session.totalAscent,0,65534),heartRate:safe(session.avgHeartRate,1,254),calories:safe(session.totalCalories,0,65534),speed:safe(session.enhancedAvgSpeed,0,100)??safe(session.avgSpeed,0,100)};
}
function newBucket(start,end){
 return {start,end,seconds:0,recordedElapsed:0,recordedTimer:0,recordedPaused:0,recordedStationary:0,timeAllocationEstimated:false,powerSum:0,powerTime:0,cadenceSum:0,cadenceTime:0,hrSum:0,hrTime:0,gain:0,gainTime:0,gainDistance:0,pieces:[],badPower:false};
}
function addPiece(b,dt,p,c,h,g,breakBefore,valid,npValid,dist){
 if(dt<=0)return;
 b.seconds+=dt;
 if(valid&&finite(p)){b.powerSum+=p*dt;b.powerTime+=dt}
 if(valid&&finite(c)&&c>0){b.cadenceSum+=c*dt;b.cadenceTime+=dt}
 if(valid&&finite(c)){b.cadenceKnown=(b.cadenceKnown||0)+dt}
 if(valid&&finite(h)&&h>0){b.hrSum+=h*dt;b.hrTime+=dt}
 if(finite(g)){b.gain+=g;b.gainTime+=dt;b.gainDistance+=dist}
 if(!valid||!finite(p))b.badPower=true;
 b.pieces.push({dt,p:npValid&&valid&&finite(p)?p:null,breakBefore});
}
function normalized(b){
 // Potential windows follow uninterrupted moving runs, including invalid power.
 // Actual windows reset at invalid samples; never interpolate across a dropout.
 let ring=[],sum=0,total=0,count=0,remain=1,acc=0,run=0,potential=0,validTime=0;
 const eps=1e-8;
 function closeRun(){potential+=Math.max(0,Math.floor(run+eps)-NP_WINDOW+1);run=0}
 function reset(){ring=[];sum=0;remain=1;acc=0}
 for(const q of b.pieces){
  if(q.breakBefore){closeRun();reset()}
  run+=q.dt;
  if(!finite(q.p)){reset();continue}
  validTime+=q.dt;
  let left=q.dt;
  while(left>eps){const take=Math.min(left,remain);acc+=q.p*take;remain-=take;left-=take;
   if(remain<eps){ring.push(acc);sum+=acc;if(ring.length>NP_WINDOW)sum-=ring.shift();if(ring.length===NP_WINDOW){total+=(sum/NP_WINDOW)**4;count++}remain=1;acc=0}
  }
 }
 closeRun();
 const timeCoverage=b.seconds>0?Math.min(1,validTime/b.seconds):0;
 const windowCoverage=potential>0?Math.min(1,count/potential):0;
 const eligible=count>0&&timeCoverage+eps>=NP_MIN_TIME_COVERAGE&&windowCoverage+eps>=NP_MIN_WINDOW_COVERAGE;
 return {value:eligible?Math.pow(total/count,.25):null,timeCoverage,windowCoverage,validWindows:count,potentialWindows:potential,validSeconds:validTime};
}
function finish(b,allowNP){
 const npStats=allowNP?normalized(b):null;
 const cadence=b.cadenceKnown/b.seconds>=MIN_COVERAGE&&b.cadenceTime>0?b.cadenceSum/b.cadenceTime:null;
 return {start:b.start,end:b.end,seconds:b.seconds,speed:b.seconds>0?(b.end-b.start)*3600/b.seconds:null,power:avg(b.powerSum,b.powerTime,b.seconds),np:npStats?.value??null,npStats,cadence,hr:avg(b.hrSum,b.hrTime,b.seconds),gain:b.seconds>0&&b.gainTime/b.seconds+1e-8>=ELEVATION_MIN_COVERAGE&&b.end>b.start&&b.gainDistance/(b.end-b.start)+1e-8>=ELEVATION_MIN_COVERAGE?b.gain:null};
}
// B04: bounded min/max sampling of observed points, not reconstructed values.
// Retain first/last and each bucket's extreme observations in chronological order.
function extremaSeries(points,limit=380){
 const budget=Math.max(4,Math.min(380,Math.floor(limit)||380));
 const clean=[];let ordered=true;
 for(const p of points||[]){
  if(!Array.isArray(p)||!finite(p[0])||!finite(p[1]))continue;
  if(clean.length&&p[0]<clean.at(-1)[0])ordered=false;
  clean.push([p[0],p[1]]);
 }
 if(!ordered)clean.sort((a,b)=>a[0]-b[0]);
 if(clean.length<=budget)return clean;
 const n=clean.length-2,buckets=Math.floor((budget-2)/2),out=[clean[0]];
 for(let b=0;b<buckets;b++){
  const lo=1+Math.floor(b*n/buckets),hi=1+Math.floor((b+1)*n/buckets);
  if(lo>=hi)continue;
  let low=lo,high=lo;
  for(let j=lo+1;j<hi;j++){if(clean[j][1]<clean[low][1])low=j;if(clean[j][1]>clean[high][1])high=j}
  if(low===high)out.push(clean[low]);else if(low<high)out.push(clean[low],clean[high]);else out.push(clean[high],clean[low]);
 }
 out.push(clean.at(-1));return out;
}
const CHART_FIELDS={speed:[2,"speedSeries",3.6,0,100],power:[3,"powerSeries",1,0,5000],cadence:[4,"cadenceSeries",1,0,300],heartRate:[5,"hrSeries",1,1,254],elevation:[6,"altitudeSeries",1,-1000,10000]};
// B05: assign discontinuity identifiers before downsampling. Keep the
// recorded zero values; a missing sensor reading is never treated as zero.
function chartRuns(rows,index,scale,min,max,events,gap,timeline=null){
 const ordered=rows.filter(p=>Array.isArray(p)&&finite(p[0]));
 if(ordered.some((p,i)=>i>0&&p[0]<ordered[i-1][0]))ordered.sort((a,b)=>a[0]-b[0]);
 const timers=(events||[]).filter(e=>finite(e.t)&&["start","stop"].includes(e.action)).sort((a,b)=>a.t-b.t);
 let eidx=0,active=true,last=null,broken=true,run=-1,low=Infinity,high=-Infinity;
 const points=[];
 let projectedRun=-1,previousSource=null,previousMotion=null,projectionBroken=true;
 for(const row of ordered){
  const t=row[0];
  while(eidx<timers.length&&timers[eidx].t<=t){
   const next=timers[eidx++].action==="start";
   if(next!==active)broken=true;
   active=next;
  }
  if(last!==null&&t-last>gap)broken=true;
  last=t;
  if(safe(row[index],min,max)===null){broken=true;continue}
  if(broken){run++;broken=false}
  const value=row[index]*scale;
  if(timeline){
   const position=timeline.positions.get(t);
   if(!position){projectionBroken=true;continue}
   if(projectionBroken||run!==previousSource||position[1]!==previousMotion)projectedRun++;
   points.push([position[0],value,projectedRun]);
   previousSource=run;previousMotion=position[1];projectionBroken=false;
  }else points.push([t,value,run]);
  low=Math.min(low,value);high=Math.max(high,value);
 }
 return {points,runCount:timeline?projectedRun+1:run+1,min:points.length?low:null,max:points.length?high:null,xMin:timeline?0:ordered[0]?.[0]??null,xMax:timeline?timeline.duration:ordered.at(-1)?.[0]??null};
}
function extremaIndices(points,limit){
 const budget=Math.max(4,Math.min(380,Math.floor(limit)||380));
 if(points.length<=budget)return points.map((_,i)=>i);
 const n=points.length-2,buckets=Math.floor((budget-2)/2),out=[0];
 for(let b=0;b<buckets;b++){
  const lo=1+Math.floor(b*n/buckets),hi=1+Math.floor((b+1)*n/buckets);
  if(lo>=hi)continue;
  let low=lo,high=lo;
  for(let j=lo+1;j<hi;j++){if(points[j][1]<points[low][1])low=j;if(points[j][1]>points[high][1])high=j}
  if(low===high)out.push(low);else if(low<high)out.push(low,high);else out.push(high,low);
 }
 out.push(points.length-1);return out;
}
function sampleChartRuns(points,limit=380){
 if(points.length<=limit)return points.map(p=>p.slice());
 // Preserve both endpoints of every run when they fit the global point
 // budget, plus global extrema. In very fragmented records preserve
 // global extrema and never connect samples from different runs.
 const required=new Set([0,points.length-1]);let low=0,high=0;
 for(let i=0;i<points.length;i++){
  if(points[i][1]<points[low][1])low=i;
  if(points[i][1]>points[high][1])high=i;
  if(i>0&&points[i][2]!==points[i-1][2]){required.add(i-1);required.add(i)}
 }
 required.add(low);required.add(high);
 // Direct index selection: identical extrema buckets and tie order, without
 // allocating two full-length temporary arrays of [index,value] pairs.
 if(required.size>limit)return extremaIndices(points,limit).map(i=>points[i].slice());
 const room=limit-required.size;
 if(room>=4)for(const i of extremaIndices(points,room))required.add(i);
 return [...required].sort((a,b)=>a-b).map(i=>points[i].slice());
}
// B06: chart-only projection using accepted moving-time analysis.
let chartAxis="moving";
function movingChartTimeline(a){
 const raw=a?.cyclingRaw,stream=activityStream(raw);
 if(!stream)return null;
 if(Object.prototype.hasOwnProperty.call(streamCache,"chartTimeline"))return streamCache.chartTimeline;
 const result=displayAnalysis(raw,5)?.overall;
 if(!finite(result?.moving)||result.moving<=0||result.quality?.movingTime?.status==="conflicting"){
  streamCache.chartTimeline=null;return null;
 }
 const positions=new Map();let duration=0,run=-1,continuing=false,previousEnd=null,unmapped=0;
 for(const q of stream.intervals){
  const dt=q.t1-q.t0,move=q.moving||0;
  const pure=move>0&&q.paused<=1e-8&&!q.unknown&&q.uncertainty<=1e-8&&Math.abs(move-dt)<=1e-8;
  if(pure){
   if(!continuing||previousEnd!==q.t0)run++;
   positions.set(q.t0,[duration,run]);positions.set(q.t1,[duration+move,run]);
   continuing=true;
  }else{continuing=false;unmapped+=move}
  duration+=move;previousEnd=q.t1;
 }
 const timeline=positions.size>=2&&Math.abs(duration-result.moving)<.01?{positions,duration,unmapped,estimated:result.quality?.movingTime?.status!=="verified"}:null;
 streamCache.chartTimeline=timeline;return timeline;
}
function metricChartSeries(a,key,axis="elapsed"){
 const def=CHART_FIELDS[key];if(!def)return {points:[],source:"unavailable"};
 const [index,legacy,scale,min,max]=def,raw=a?.cyclingRaw?.samples;
 const hasRaw=Array.isArray(raw)&&raw.length>0;
 const rows=hasRaw?raw:Array.isArray(a?.[legacy])?a[legacy]:[];
 // Legacy data was already decimated; avoid interpreting its normal
 // sampling cadence as a dropout. Large gaps here are only inferred.
 let gap=MAX_GAP;
 if(!hasRaw){
  const times=rows.filter(p=>Array.isArray(p)&&finite(p[0])).map(p=>p[0]).sort((a,b)=>a-b);
  const steps=times.slice(1).map((t,i)=>t-times[i]).filter(t=>t>0).sort((a,b)=>a-b);
  if(steps.length)gap=Math.max(MAX_GAP,steps[Math.floor(steps.length/2)]*3);
 }
 const timeline=axis==="moving"&&hasRaw?movingChartTimeline(a):null;
 const result=chartRuns(rows,hasRaw?index:1,scale,min,max,hasRaw?a.cyclingRaw.events:[],gap,timeline);
 const points=sampleChartRuns(result.points);
 const span=hasRaw&&finite(result.xMin)&&finite(result.xMax)?result.xMax-result.xMin:null;
 const elapsedMatches=hasRaw&&finite(a.cyclingRaw.elapsed)&&finite(span)&&Math.abs(a.cyclingRaw.elapsed-span)<.01;
 return {points,source:hasRaw?"raw":"legacy",count:result.points.length,min:result.min,max:result.max,xMin:result.xMin,xMax:result.xMax,runCount:result.runCount,shownRuns:new Set(points.map(p=>p[2])).size,gapThreshold:gap,axis:timeline?"moving":"elapsed",elapsedMatches,estimated:!!timeline?.estimated,unmapped:timeline?.unmapped||0};
}
// Cache only compact display series for the current viewed activity.
// Public metricChartSeries remains fresh; no full-resolution chart cache.
function displayChartSeries(a,key,axis){
 const raw=a?.cyclingRaw;
 if(!raw?.samples?.length||!CHART_FIELDS[key]||!["moving","elapsed"].includes(axis))return metricChartSeries(a,key,axis);
 // The overview/summary normally establishes the stream before chart render.
 // Do not build a movement stream merely to cache an isolated elapsed chart.
 if(axis==="moving")activityStream(raw);
 if(!matchesStream(raw))return metricChartSeries(a,key,axis);
 const cache=streamCache,tag=key+":"+axis;
 if(!cache.charts.has(tag))cache.charts.set(tag,metricChartSeries(a,key,axis));
 return cache.charts.get(tag);
}
function metricChart(a,key,title,unit,color="#b96182",axis=chartAxis){
 const data=displayChartSeries(a,key,axis);
 const wrap=html=>'<div data-motion-chart="'+key+'">'+html+'</div>';
 if(!data.points.length)return wrap("");
 const digits=key==="speed"?1:0;
 let caption=(data.source==="raw"?"原始记录范围 ":"历史采样范围 ")+fmt(data.min,digits)+"–"+fmt(data.max,digits)+" "+unit;
 if(data.axis==="moving")caption="移动时段"+caption.replace("原始记录范围 ","采样范围 ");
 if(data.runCount>1)caption+=" · 记录间断处不连线";
 if(data.unmapped>0)caption+=" · 部分移动区间位置不确定，未绘制";
 if(data.estimated&&data.axis==="moving")caption+=" · 移动时间估算";
 if(data.source==="legacy")caption+=" · 历史采样，暂停信息可能不完整";
 if(data.shownRuns<data.runCount)caption+=" · 部分零散区间未绘制";
 const W=340,H=130,m=14,range=data.max-data.min,pad=range?range*.15:Math.max(.5,Math.abs(data.min)*.02);
 const ylo=data.min-pad,yhi=data.max+pad;
 const px=x=>m+(x-data.xMin)/(data.xMax-data.xMin||1)*(W-2*m);
 const py=y=>H-m-(y-ylo)/(yhi-ylo)*(H-2*m);
 let path="",dots="",previous=null;
 for(let i=0;i<data.points.length;i++){
  const p=data.points[i],x=px(p[0]).toFixed(1),y=py(p[1]).toFixed(1),start=p[2]!==previous;
  path+=(start?"M":"L")+x+","+y+" ";
  if(start&&data.points[i+1]?.[2]!==p[2])dots+='<circle cx="'+x+'" cy="'+y+'" r="1.8" fill="'+color+'"/>';
  previous=p[2];
 }
 return wrap('<div class="card p18 section metric-chart"><div class="micro">'+title+'</div><p class="chart-caption">'+caption+'</p><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+title+'真实数据曲线"><line x1="'+m+'" x2="'+(W-m)+'" y1="'+(H-m)+'" y2="'+(H-m)+'" stroke="#ead7e1"/><path d="'+path.trim()+'" fill="none" stroke="'+color+'" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>'+dots+'</svg><div class="chart-labels"><span>开始</span><span>'+(data.axis==="moving"?"移动时间":data.elapsedMatches?"总耗时":"记录跨度")+' '+timeLabel(data.xMax-data.xMin)+'</span></div></div>');
}
const CHART_DISPLAY={speed:["SPEED · 速度","km/h","#c57741"],power:["POWER · 功率","W","#a67b60"],cadence:["CYCLING CADENCE · 踏频","rpm","#a27f5f"],heartRate:["HEART RATE · 心率","bpm","#b96182"],elevation:["ELEVATION · 海拔","m","#9b87b3"]};
function chartAxisControl(a,axis=chartAxis){
 const available=!!movingChartTimeline(a),effective=available&&axis==="moving"?"moving":"elapsed";
 const label=available?"移动时间排除停车与暂停；总耗时保留原始记录间隔。":"移动时间依据不足，仅展示记录跨度。";
 return '<section class="section" id="cycling-chart-axis"><div class="spread"><h2 class="section-title">图表时间轴</h2></div><div class="filter-line" style="margin:10px 0;gap:6px;flex-wrap:wrap"><button class="pill '+(effective==="moving"?"active":"")+'" aria-pressed="'+(effective==="moving")+'" '+(available?'onclick="MOTIONCycling.setChartAxis(\'moving\')"':'disabled')+'>移动时间</button><button class="pill '+(effective==="elapsed"?"active":"")+'" aria-pressed="'+(effective==="elapsed")+'" onclick="MOTIONCycling.setChartAxis(\'elapsed\')">总耗时</button></div><p class="helper">'+label+' 坡度图保持距离轴。</p></section>';
}
function setChartAxis(axis){
 if(!["moving","elapsed"].includes(axis)||state.overlay!=="activity")return;
 const a=state.manual.find(x=>x.id===state.activityID);
 if(a?.type!=="cycle"||axis==="moving"&&!movingChartTimeline(a))return;
 if(chartAxis===axis)return;
 const diag=typeof window!=="undefined"?window.MOTIONDiagnostics:null,mark=diag?.begin("chart-axis-switch");
 chartAxis=axis;
 const control=document.getElementById("cycling-chart-axis");
 if(control)control.outerHTML=chartAxisControl(a);
 for(const node of document.querySelectorAll("[data-motion-chart]")){
  const key=node.getAttribute("data-motion-chart"),display=CHART_DISPLAY[key];
  if(display)node.outerHTML=metricChart(a,key,...display);
 }
 diag?.end(mark,a.cyclingRaw?.samples?.length);
}
// Calculate elevation once across continuous observed movement runs.
// Small fixed-window median with reusable scratch space; preserve the
// previous upper-middle convention for even-sized ascent edge windows.
function smallMedian(values,lo,hi,scratch){
 let n=0;
 for(let i=lo;i<hi;i++){
  const v=values[i];let j=n++;
  while(j>0&&scratch[j-1]>v){scratch[j]=scratch[j-1];j--}
  scratch[j]=v;
 }
 return scratch[Math.floor(n/2)];
}
function assignElevationGain(intervals){
 let run=[];const scratch=new Array(5);
 function flush(){
  if(!run.length)return;
  const elevations=new Array(run.length+1);elevations[0]=run[0].alt0;
  for(let i=0;i<run.length;i++)elevations[i+1]=run[i].alt1;
  const median=i=>smallMedian(elevations,Math.max(0,i-2),Math.min(elevations.length,i+3),scratch);
  let anchor=median(0);
  for(let i=1;i<elevations.length;i++){
   const value=median(i),q=run[i-1],diff=value-anchor;q.gain=0;
   if(diff>=ELEVATION_DEADBAND-1e-8){q.gain=diff;anchor=value}
   else if(diff<=-ELEVATION_DEADBAND+1e-8)anchor=value;
  }
  run=[];
 }
 for(const q of intervals){
  if(!q.elevationValid){flush();continue}
  if(q.breakBefore)flush();
  run.push(q);
 }
 flush();
}
// Build a transient, device-independent analysis stream once per activity.
// Distances are km; all time values are seconds; source samples are not modified.
function buildActivityStream(raw){
 if(!raw)return null;
 const rows=(raw.samples||[]).filter(r=>finite(r[0])&&finite(r[1]));
 if(rows.some((r,i)=>i>0&&r[0]<rows[i-1][0]))rows.sort((a,b)=>a[0]-b[0]);
 if(rows.length<2)return null;
 const first=rows[0],last=rows.at(-1),recordElapsed=last[0]-first[0],rawDistance=(last[1]-first[1])/1000;
 if(rawDistance<=0||recordElapsed<=0||rawDistance>2000)return null;
 const events=(raw.events||[]).filter(e=>finite(e.t)&&["start","stop"].includes(e.action)).sort((a,b)=>a.t-b.t);
 let active=true,eidx=0,activeTime=0,pausedTime=0,stationaryTime=0,unknownTime=0,excludedDistance=0,negativeDistance=false,moveDistance=0;
 const intervals=[];
 let breakBefore=true;
 while(eidx<events.length&&events[eidx].t<=first[0])active=events[eidx++].action==="start";
 for(let i=1;i<rows.length;i++){
  const a=rows[i-1],b=rows[i],dt=b[0]-a[0],dm=b[1]-a[1];
  if(dt<=0){if(Math.abs(dm)>.01)negativeDistance=true;continue}
  if(dm<-.01){negativeDistance=true;continue}
  const meters=Math.max(0,dm);let cursor=a[0],live=0;
  while(eidx<events.length&&events[eidx].t<=cursor)active=events[eidx++].action==="start";
  while(eidx<events.length&&events[eidx].t<b[0]){
   const ev=events[eidx++];if(active)live+=ev.t-cursor;cursor=ev.t;active=ev.action==="start";
  }
  if(active)live+=b[0]-cursor;
  const paused=Math.max(0,dt-live);activeTime+=live;pausedTime+=paused;
  if(live<=1e-8){excludedDistance+=meters;intervals.push({t0:a[0],t1:b[0],start:moveDistance,end:moveDistance,rawMeters:meters,state:"paused",moving:0,live:0,paused,stationary:0,uncertainty:0});breakBefore=true;continue}
  const speeds=[a[2],b[2]].filter(v=>finite(v)&&v>=0&&v<=45);
  const bothMoving=speeds.length===2&&speeds.every(v=>v>.5);
  const stoppedEvidence=!bothMoving&&(!speeds.length||speeds.some(v=>v<=.5));
  // Distance is authoritative for stationary detection, except very short samples
  // with a moving speed sensor (distance may be quantized).
  // Very slow pedalling is not necessarily stationary. Require short, corroborated samples;
  // never promote distance drift alone to movement.
  const slowPedalling=paused<=1e-7&&dt<=MAX_GAP&&meters>.01&&speeds.length===2&&speeds.every(v=>v>.05&&v<=.5)&&[a[4],b[4]].every(c=>finite(c)&&c>0&&c<=300)&&meters/live>=Math.min(...speeds)*.5&&meters/live<=Math.max(...speeds)*2;
  const stationary=meters<=.01&&!bothMoving||meters/live<=.2&&stoppedEvidence&&!slowPedalling;
  if(stationary){stationaryTime+=live;excludedDistance+=meters;intervals.push({t0:a[0],t1:b[0],start:moveDistance,end:moveDistance,rawMeters:meters,state:"stationary",moving:0,live,paused,stationary:live,uncertainty:0});breakBefore=true;continue}
  const implied=meters/live;
  let moving=live,estimated=slowPedalling,unknown=false;
  if(meters<=.01){
   if(live<=2&&bothMoving){estimated=true}
   else{unknown=true;moving=0}
  }else if(implied>45){unknown=true}
  else if(live>MAX_GAP){
   // Smart recording can have sparse time stamps. Use active time as an
   // estimate for short gaps; for longer gaps require speed evidence.
   estimated=true;
   if(live>30){
    const v=speeds.length===2?(speeds[0]+speeds[1])/2:null;
    if(bothMoving&&v>0&&implied<=v*2&&implied>=v*.25){moving=Math.min(live,meters/v)}
    else unknown=true;
   }
  }
  if(paused>1e-7)estimated=true;
  if(unknown){unknownTime+=live;moving=meters>.01?live:0}
  // Any non-moving remainder from an inferred long gap is unobserved,
  // not a confirmed stop. Keep it in the uncertainty budget.
  const unresolved=unknown?live:Math.max(0,live-moving);
  if(!unknown&&unresolved>0)unknownTime+=unresolved;
  const elevationValid=!unknown&&paused<=1e-7&&dt<=MAX_GAP&&safe(a[6],-1000,10000)!==null&&safe(b[6],-1000,10000)!==null;
  const start=moveDistance;moveDistance+=meters/1000;
  // Bounded previous-value reconstruction for short irregular FIT intervals; never bridge a pause or missing endpoint power.
  const powerEndpoints=safe(a[3],0,5000)!==null&&safe(b[3],0,5000)!==null;
  const npInterpolated=dt>1&&dt<=NP_MAX_GAP;
  const npSparse=unknown||paused>1e-7||dt>NP_MAX_GAP||!powerEndpoints||dt>2&&!(bothMoving||slowPedalling);
  intervals.push({t0:a[0],t1:b[0],start,end:moveDistance,rawMeters:meters,state:unknown?"uncertain":paused>1e-7||unresolved>0?"mixed":estimated?"estimated":"moving",moving,live,paused,stationary:0,uncertainty:unresolved,estimated:estimated||unknown,unknown,p:a[3],c:a[4],h:a[5],gain:null,alt0:a[6],alt1:b[6],elevationValid,valid:!unknown&&paused<=1e-7&&dt<=MAX_GAP,npSparse,npInterpolated,breakBefore:breakBefore||paused>1e-7||unknown});
  breakBefore=unknown||paused>1e-7;
 }
 if(negativeDistance||moveDistance<=0)return null;
 assignElevationGain(intervals);
 const total=moveDistance;
 const timerKnown=events.length>0||finite(raw.timer)&&Math.abs(raw.timer-recordElapsed)<=2;
 const timerMismatch=finite(raw.timer)&&Math.abs(activeTime-raw.timer)>Math.max(3,raw.timer*.01);
 const reliableTimer=timerKnown&&!timerMismatch;
 const sessionDistance=finite(raw.distance)?raw.distance/1000:null;
 const distanceMismatch=finite(sessionDistance)&&Math.abs(rawDistance-sessionDistance)>Math.max(.05,sessionDistance*.005);
 const edgeElapsed=finite(raw.elapsed)&&raw.elapsed>=recordElapsed-2?Math.max(recordElapsed,raw.elapsed):recordElapsed;
 const unobserved=Math.max(0,edgeElapsed-recordElapsed);
 const elapsedConflict=finite(raw.elapsed)&&raw.elapsed<recordElapsed-2;
 const timerConflict=timerMismatch&&(events.length>0||raw.timer>edgeElapsed+3);
 // Missing timer metadata is not the same as contradictory metadata. Permit
 // explicitly estimated movement from the recorded samples only, with the same
 // distance and uncertainty checks. Do not invent device timer or pause totals.
 const sampleFallback=!events.length&&!finite(raw.timer)&&unobserved<=3;
 // Raw speed chart keeps its original elapsed-time axis and observed zero speeds.
 // Bound the derived chart to the same sampling density as the existing UI.
 const speedSamples=(raw.samples||[]).filter(r=>finite(r[0])&&finite(r[2])).map(r=>[r[0],r[2]]);
 const rawSpeed=extremaSeries(speedSamples);
 return {schemaVersion:1,intervals,total,recordElapsed,activeTime,pausedTime,stationaryTime,unknownTime,excludedDistance,reliableTimer,distanceMismatch,edgeElapsed,unobserved,sampleFallback,deviceTimer:finite(raw.timer)?raw.timer:null,timerConflict,elapsedConflict,deviceElapsed:finite(raw.elapsed)?raw.elapsed:null,rawSpeed};
}
// Only the activity currently being viewed is cached in memory. Raw objects are
// replaced on import/refresh; openActivity also explicitly clears this cache.
let streamCache=null;
function clearActivityStream(){streamCache=null}
function rawSignature(raw){return [raw.samples,raw.samples?.length,raw.events,raw.events?.length,raw.timer,raw.elapsed,raw.distance]}
function matchesStream(raw){return !!raw&&streamCache?.raw===raw&&rawSignature(raw).every((v,i)=>Object.is(v,streamCache.signature[i]))}
function activityStream(raw){
 if(!raw){clearActivityStream();return null}
 if(matchesStream(raw))return streamCache.stream;
 const signature=rawSignature(raw);
 const diag=typeof window!=="undefined"?window.MOTIONDiagnostics:null,mark=diag?.begin("cycling-stream");
 const stream=buildActivityStream(raw);
 diag?.end(mark,raw.samples?.length);
 streamCache={raw,signature,stream,analyses:new Map(),charts:new Map()};return stream;
}
// Keep at most four compact results for the current record; public analysis
// stays fresh so callers cannot mutate the internal cached display data.
function displayAnalysis(raw,km){
 const stream=activityStream(raw);if(!stream||!DISTANCES.includes(km))return null;
 if(!streamCache.analyses.has(km)){const diag=typeof window!=="undefined"?window.MOTIONDiagnostics:null,mark=diag?.begin("cycling-splits");streamCache.analyses.set(km,analyzeStream(stream,km));diag?.end(mark,raw.samples?.length)}
 return streamCache.analyses.get(km);
}
function speedChartSeries(a){
 const points=activityStream(a?.cyclingRaw)?.rawSpeed;
 return points?.length>1?points.map(p=>[p[0],p[1]]):a?.speedSeries||[];
}
function analyze(raw,km){return DISTANCES.includes(km)?analyzeStream(buildActivityStream(raw),km):null}
// Quality is categorical evidence, not a statistical confidence score.
const quality=(status,...reasons)=>({status,reasons});
const isApproximate=q=>q?.status==="estimated"||q?.status==="partial";
function metricQuality(value,coverage,computed,estimated,reason){
 if(!computed)return quality("unavailable","moving_metrics_unavailable");
 if(!finite(value))return quality(coverage>0&&coverage<1?"partial":"unavailable",reason);
 if(coverage<1-1e-8)return quality("partial",reason);
 return estimated?quality("estimated","estimated_moving_time"):quality("verified","recorded_samples");
}
function analyzeStream(stream,km){
 if(!stream||!DISTANCES.includes(km))return null;
 const {intervals,total,recordElapsed,activeTime,pausedTime,stationaryTime,unknownTime,excludedDistance,reliableTimer,distanceMismatch,edgeElapsed,unobserved,sampleFallback,deviceTimer,timerConflict,elapsedConflict,deviceElapsed}=stream;
 const buckets=Array.from({length:Math.ceil(total/km-1e-9)},(_,i)=>newBucket(i*km,Math.min(total,(i+1)*km)));
 const overall=newBucket(0,total);
 const at=d=>buckets[Math.max(0,Math.min(buckets.length-1,Math.floor((d+1e-9)/km)))];
 // Half-open distance buckets [start,end); a stop exactly at a split
 // boundary belongs to the next split, except at the final distance.
 // Times before/after the sampled span remain unallocated, not invented.
 function addTime(target,q,ratio,approximate){
  target.recordedElapsed+=(q.t1-q.t0)*ratio;
  target.recordedTimer+=q.live*ratio;
  target.recordedPaused+=q.paused*ratio;
  target.recordedStationary+=q.stationary*ratio;
  target.timeAllocationEstimated=target.timeAllocationEstimated||approximate;
 }
 const cuts=[];
 for(const q of intervals){
  if(q.state==="paused"||q.state==="stationary"){
   addTime(at(q.start),q,1,false);addTime(overall,q,1,false);continue;
  }
  const span=q.end-q.start;cuts.length=0;cuts.push(q.start);
  if(span>0)for(let mark=(Math.floor((q.start+1e-9)/km)+1)*km;mark<q.end-1e-9;mark+=km)cuts.push(mark);
  cuts.push(q.end);
  for(let j=1;j<cuts.length;j++){
   const lo=cuts[j-1],hi=cuts[j],ratio=span>0?(hi-lo)/span:1;
   if(ratio<=0)continue;
   const bucket=at((lo+hi)/2);
   // Without a sample at a distance boundary the elapsed/timer split is
   // interpolated. A mixed moving/paused interval is particularly ambiguous.
   const boundaryEstimate=cuts.length>2;
   addTime(bucket,q,ratio,boundaryEstimate);
   addTime(overall,q,ratio,false);
   for(const target of [bucket,overall]){
    target.active=(target.active||0)+q.live*ratio;
    target.uncertainty=(target.uncertainty||0)+q.uncertainty*ratio;
    target.estimated=target.estimated||q.estimated;
    target.npSparse=target.npSparse||q.npSparse;
    target.npInterpolated=target.npInterpolated||q.npInterpolated;
    addPiece(target,q.moving*ratio,q.p,q.c,q.h,finite(q.gain)?q.gain*ratio:null,q.breakBefore&&j===1||target.pieces.length===0,q.valid,!q.npSparse,span*ratio);
   }
  }
 }
 function finishBucket(b){
  const uncertainty=b.uncertainty||0,activeSeconds=b.active||0;
  // Small unknown intervals may yield an explicitly approximate result.
  // Do not suppress an entire 20 km segment for a one-second ambiguity.
  const ok=(reliableTimer||sampleFallback)&&!distanceMismatch&&b.seconds>0&&uncertainty<=Math.max(10,activeSeconds*.05);
  const r=finish(b,ok&&reliableTimer);
  return {...r,seconds:ok?b.seconds:null,speed:ok?r.speed:null,power:ok?r.power:null,np:ok?r.np:null,cadence:ok?r.cadence:null,hr:ok?r.hr:null,gain:ok?r.gain:null,estimated:ok&&(sampleFallback||!!b.estimated||uncertainty>0),unknown:uncertainty,complete:ok,active:activeSeconds,
   moving:ok?b.seconds:null,elapsed:b.recordedElapsed,timer:reliableTimer?b.recordedTimer:null,
   recordedElapsed:b.recordedElapsed,recordedTimer:reliableTimer?b.recordedTimer:null,
   paused:reliableTimer?b.recordedPaused:null,stationary:b.recordedStationary,
   timeAllocationEstimated:b.timeAllocationEstimated,timeScope:"recorded-span"};
 }
 const result=finishBucket(overall),out=buckets.map(finishBucket);
 result.elapsed=edgeElapsed;result.timer=finite(deviceTimer)?deviceTimer:reliableTimer?activeTime:null;
 result.deviceTimer=deviceTimer;result.unallocatedElapsed=unobserved;result.timeScope="activity";
 result.timerBasis=finite(deviceTimer)?"device-summary":reliableTimer?"recorded-events":"unavailable";
 result.stopped=reliableTimer&&unobserved<=3?pausedTime+stationaryTime:null;
 result.paused=reliableTimer?pausedTime:null;result.stationary=stationaryTime;
 const sum=key=>out.reduce((s,r)=>s+(r[key]||0),0);
 const elapsedConserved=Math.abs(sum("recordedElapsed")-recordElapsed)<.01;
 const timerConserved=reliableTimer?Math.abs(sum("recordedTimer")-activeTime)<.01:null;
 const partitionConserved=reliableTimer?out.every(r=>Math.abs(r.recordedElapsed-r.recordedTimer-r.paused)<.01):null;
 const checks={elapsedConserved,timerConserved,partitionConserved,distance:Math.abs(out.reduce((s,r)=>s+r.end-r.start,0)-total)<1e-6,time:Math.abs(sum("active")+pausedTime+stationaryTime-recordElapsed)<.01,timer:reliableTimer,distanceMatchesSession:!distanceMismatch,unobservedSeconds:unobserved,unknownSeconds:unknownTime,excludedDistanceMeters:excludedDistance};
 if(!checks.time||!checks.distance||!elapsedConserved||timerConserved===false||partitionConserved===false){for(const r of [...out,result]){r.moving=r.seconds=r.speed=r.power=r.np=r.cadence=r.hr=r.gain=null;r.complete=false}}
 // Attach per-metric evidence after conservation checks, without changing
 // moving calculations or replacing sensor absence with numeric zero.
 const invalidPartition=!checks.time||!checks.distance||!elapsedConserved||timerConserved===false||partitionConserved===false;
 function annotate(r,b,isOverall){
  const reasons=[];
  if(sampleFallback)reasons.push("timer_metadata_missing");
  if(b.estimated)reasons.push("movement_inferred");
  if(b.uncertainty>0)reasons.push("uncertain_intervals");
  if(b.timeAllocationEstimated)reasons.push("distance_boundary_interpolated");
  if(isOverall&&unobserved>0)reasons.push("unobserved_activity_edges");
  const movingQuality=invalidPartition?quality("conflicting","partition_conservation_failed"):distanceMismatch?quality("conflicting","session_distance_mismatch"):timerConflict?quality("conflicting","timer_metadata_mismatch"):!finite(r.moving)?quality(b.uncertainty>0?"partial":"unavailable",b.uncertainty>0?"uncertain_intervals":unobserved>0?"unobserved_activity_edges":"timer_evidence_insufficient"):reasons.length?quality("estimated",...reasons):quality("verified","recorded_samples","timer_evidence");
  const elapsedQuality=invalidPartition||elapsedConflict?quality("conflicting",invalidPartition?"partition_conservation_failed":"elapsed_metadata_mismatch"):isOverall&&unobserved>0?quality("partial","unobserved_activity_edges"):b.timeAllocationEstimated?quality("estimated","distance_boundary_interpolated"):isOverall&&!finite(deviceElapsed)?quality("estimated","recorded_span_only"):quality("verified","recorded_timestamps");
  const timerQuality=invalidPartition||timerConflict?quality("conflicting",invalidPartition?"partition_conservation_failed":"timer_metadata_mismatch"):!finite(r.timer)?quality("unavailable","timer_evidence_insufficient"):!reliableTimer?quality("partial","timer_summary_without_event_reconciliation"):b.timeAllocationEstimated?quality("estimated","distance_boundary_interpolated"):isOverall&&unobserved>0?quality("partial","unobserved_activity_edges"):quality("verified","timer_evidence");
  const cover=(seconds)=>b.seconds>0?Math.max(0,Math.min(1,(seconds||0)/b.seconds)):0;
  const computed=finite(r.moving),estimated=isApproximate(movingQuality);
  const coverage={power:cover(b.powerTime),cadence:cover(b.cadenceKnown),heartRate:cover(b.hrTime),elevation:cover(b.gainTime),elevationDistance:b.end>b.start?Math.min(1,b.gainDistance/(b.end-b.start)):0};
  const sensorQuality=(value,c,why)=>movingQuality.status==="conflicting"?quality("conflicting",...movingQuality.reasons):metricQuality(value,c,computed,estimated,why);
  const npPartial=!!r.npStats&&(r.npStats.timeCoverage<1-1e-8||r.npStats.windowCoverage<1-1e-8);
  const npQuality=movingQuality.status==="conflicting"?quality("conflicting",...movingQuality.reasons):!computed?quality("unavailable","moving_metrics_unavailable"):finite(r.np)?quality(npPartial?"partial":estimated||b.npInterpolated?"estimated":"verified",...(npPartial?["np_valid_windows_only"]:[]),...(estimated?["estimated_moving_time"]:[]),...(b.npInterpolated?["bounded_power_reconstruction"]:["recorded_power_samples"]),...(b.seconds<NP_SHORT?["np_short_duration"]:[])) :!reliableTimer?quality("unavailable","timer_evidence_insufficient"):b.seconds<NP_WINDOW-1e-8?quality("unavailable","np_duration_under_30s"):r.npStats&&(r.npStats.timeCoverage+1e-8<NP_MIN_TIME_COVERAGE||r.npStats.potentialWindows>0&&r.npStats.windowCoverage+1e-8<NP_MIN_WINDOW_COVERAGE)?quality(r.npStats.validSeconds>0?"partial":"unavailable","np_power_sampling_insufficient"):quality("unavailable","np_continuous_window_insufficient");
  r.quality={movingTime:movingQuality,movingSpeed:movingQuality,elapsedTime:elapsedQuality,timerTime:timerQuality,power:sensorQuality(r.power,coverage.power,"power_coverage_insufficient"),np:npQuality,cadence:sensorQuality(r.cadence,coverage.cadence,"cadence_coverage_insufficient"),heartRate:sensorQuality(r.hr,coverage.heartRate,"heart_rate_coverage_insufficient"),gain:movingQuality.status==="conflicting"?quality("conflicting",...movingQuality.reasons):finite(r.gain)?quality(coverage.elevation<1-1e-8||coverage.elevationDistance<1-1e-8?"partial":"estimated","smoothed_elevation","elevation_deadband_0_5m"):quality(b.gainTime>0?"partial":"unavailable","elevation_evidence_insufficient")};
  r.coverage=coverage;
 }
 out.forEach((r,i)=>annotate(r,buckets[i],false));annotate(result,overall,true);
 const movingStatuses=out.map(r=>r.quality.movingTime.status);
 const dataQuality=result.quality.movingTime.status==="conflicting"?"conflicting":movingStatuses.some(x=>x==="conflicting")?"conflicting":movingStatuses.some(x=>x==="partial"||x==="unavailable")?(out.some(r=>finite(r.moving))?"partial":result.quality.movingTime.status):result.quality.movingTime.status==="estimated"||movingStatuses.includes("estimated")?"estimated":result.quality.movingTime.status;
 return {quality:{status:dataQuality,scope:"moving_metrics",reasons:result.quality.movingTime.reasons},rows:out,overall:result,movingBasis:reliableTimer?"timer-assisted":sampleFallback?"sample-estimate":"unverified",basis:!result.complete?"部分移动时间无法核实；仅显示可计算的路段":sampleFallback?"无设备计时器；移动时间根据记录采样估算":out.some(r=>r.estimated)||result.estimated?"排除停车与暂停；部分移动时间根据采样估算":"仅按移动距离与移动时间计算",reliableTimer,estimated:out.some(r=>r.estimated)||result.estimated,source:"FIT",checks};
}
function legacy(a,km){
 const splits=a.splits||[];if(!splits.length)return null;
 const out=[];let start=0,end=0,secs=0,expected=1;
 for(const s of splits){
  if(s.km!==expected++||!finite(s.distanceKm)||s.distanceKm<=0||s.distanceKm>1.001||!finite(s.seconds)||s.seconds<=0)break;
  end+=s.distanceKm;secs+=s.seconds;
  if(end-start>=km-.001||s.distanceKm<.999||s===splits.at(-1)){
   out.push({start,end,seconds:secs,speed:(end-start)*3600/secs});start=end;secs=0;
  }
 }
 if(secs>0)out.push({start,end,seconds:secs,speed:(end-start)*3600/secs});
 const partial=finite(a.distance)&&end<a.distance-.03;
 for(const r of out)r.quality={movingTime:quality("unavailable","legacy_time_basis_unknown"),movingSpeed:quality("unavailable","legacy_time_basis_unknown"),legacyTime:quality("estimated","legacy_time_basis_unknown")};
 return {rows:out,quality:quality(partial?"partial":"unavailable","legacy_time_basis_unknown"),basis:"历史分段时间（可能含暂停）",source:"历史分段",partial};
}
function results(a,km){return a.cyclingRaw?analyzeStream(activityStream(a.cyclingRaw),km):legacy(a,km)}
function timeLabel(s){if(!finite(s)||s<0)return "—";s=Math.round(s);const h=Math.floor(s/3600),m=Math.floor(s%3600/60),ss=String(s%60).padStart(2,"0");return h?`${h}:${String(m).padStart(2,"0")}:${ss}`:`${m}:${ss}`}
const fmt=(x,d=0)=>finite(x)?x.toFixed(d):"—";
const labelKm=x=>Number(x.toFixed(2)).toString();
let selectedKm=5,mode="basic";
function qualityNote(data){
 if(!data||data.source!=="FIT")return "";
 const status=data.quality?.status;
 const labels={estimated:"含估算值",partial:"部分分段数据不足",unavailable:"移动时间依据不足",conflicting:"数据冲突，相关计算已停用"};
 return labels[status]?" 数据质量："+labels[status]+"。":"";
}
function elevationNote(data){
 if(data?.source!=="FIT")return "";
 const complete=data.rows.every(r=>finite(r.gain));
 return complete?" 分段爬升合计 "+fmt(data.rows.reduce((s,r)=>s+r.gain,0))+" m；与设备总爬升口径不同。":" 部分路段海拔覆盖不足，不显示爬升。";
}
function npNote(data){
 if(data?.source!=="FIT")return "";
 const labels={np_duration_under_30s:"移动时间不足30秒",np_power_sampling_insufficient:"功率采样不足或不连续",np_continuous_window_insufficient:"连续功率窗口不足",timer_evidence_insufficient:"计时依据不足",moving_metrics_unavailable:"移动数据不足",partition_conservation_failed:"分段数据冲突",session_distance_mismatch:"距离数据冲突",timer_metadata_mismatch:"计时数据冲突"};
 const groups=new Map();
 for(const r of data.rows||[]){if(finite(r.np))continue;const reason=(r.quality?.np?.reasons||[]).map(k=>labels[k]).find(Boolean)||"数据不足";const list=groups.get(reason)||[];list.push(labelKm(r.start)+"–"+labelKm(r.end));groups.set(reason,list)}
 const short=data.rows.some(r=>finite(r.np)&&r.quality?.np?.reasons.includes("np_short_duration"));
 const reconstructed=data.rows.some(r=>finite(r.np)&&r.quality?.np?.reasons.includes("bounded_power_reconstruction"));
 const partial=data.rows.some(r=>finite(r.np)&&r.quality?.np?.reasons.includes("np_valid_windows_only"));
 return (short?" 不足10分钟的NP仅供参考。":"")+(reconstructed?" 部分NP使用短间隔功率估算。":"")+(partial?" 部分NP仅使用有效连续功率窗口。":"")+(groups.size?" NP 未显示："+[...groups].map(([reason,segments])=>segments.join("、")+" km（"+reason+"）").join("；")+"。":"");
}
function renderSplits(a,viewMode=mode){
 const data=a.cyclingRaw?displayAnalysis(a.cyclingRaw,selectedKm):legacy(a,selectedKm);
 const header=`<section class="section cycling-splits" id="cycling-splits"><div class="spread"><h2 class="section-title">分段均速</h2></div><div class="filter-line" style="margin:12px 0;gap:6px;flex-wrap:wrap">${DISTANCES.map(k=>`<button class="pill ${k===selectedKm?"active":""}" onclick="MOTIONCycling.select(${k})" aria-pressed="${k===selectedKm}">${k} km</button>`).join("")}</div><div class="filter-line" style="margin:8px 0;gap:6px"><button class="pill ${viewMode==="basic"?"active":""}" onclick="MOTIONCycling.view('basic')">基础表现</button><button class="pill ${viewMode==="training"?"active":""}" onclick="MOTIONCycling.view('training')">训练分析</button></div>`;
 const status=refreshState.get(a.id),refresh=needsRefresh(a)?`<p id="cycling-refresh-status" class="helper" aria-live="polite">${status==="failed"?"原始数据更新失败。":status==="busy"?"正在自动更新原始数据…":"正在准备原始数据更新…"}</p>${status==="failed"?`<button class="soft-btn" onclick="MOTIONCycling.enrich()" style="margin-top:8px">重试</button>`:""}`:"";
 if(!data?.rows.length)return header+`<div class="card p18"><p class="helper">尚无可用分段数据。</p>${refresh}</div></section>`;
 const training=viewMode==="training",heads=training?["路段 km","均功率 W","NP W","踏频 rpm","心率 bpm","爬升 m"]:(data.source==="FIT"?["路段 km","移动时间","均速 km/h"]:["路段 km","历史用时","历史均速 km/h"]);
 const rows=data.rows.map(r=>[`${labelKm(r.start)}–${labelKm(r.end)}`,...(training?[r.power,r.np,r.cadence,r.hr,r.gain].map(value=>fmt(value)):[timeLabel(r.seconds),fmt(r.speed,1)])]);
 return header+`<div class="card p18" style="margin-top:12px;overflow-x:auto;padding-inline:12px"><table style="width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap"><thead><tr>${heads.map(x=>`<th scope="col" style="font-weight:500;padding:10px 3px;text-align:right">${x}</th>`).join("")}</tr></thead><tbody>${rows.map(row=>`<tr style="border-top:1px solid rgba(143,107,97,.16)">${row.map((x,i)=>`<td style="padding:13px 3px;text-align:right;${i===0||i===2&&!training?"font-weight:650;":""}">${x}</td>`).join("")}</tr>`).join("")}</tbody></table><p class="helper" style="margin-top:10px">时间：${data.basis}。${data.partial?"历史数据不完整，仅显示已有分段。":""}${qualityNote(data)}${data.source==="FIT"?(training?" 功率含滑行零值，踏频仅计踩踏；NP 按有效连续30秒窗口计算。爬升为估算。":" 停留时间仅在运动概览统计。"):" 旧记录仅展示历史计算值，不等同移动均速。"}${training?npNote(data)+elevationNote(data):""}</p>${refresh}</div></section>`;
}
// B07: grade only inside continuous observed moving elevation runs.
function gradeData(raw){
 const stream=activityStream(raw);
 if(!stream||stream.timerConflict||stream.distanceMismatch||!stream.reliableTimer&&!stream.sampleFallback)return {points:[],total:null,window:100,covered:0};
 const total=stream.total*1000,window=100*Math.max(1,Math.ceil((total-1e-6)/60000));
 const count=Math.min(600,Math.floor((total+1e-7)/window)),points=Array.from({length:count},(_,i)=>[(i+.5)*window/1000,null,-1]);
 let run=[],runId=-1,covered=0;
 function flush(){
  if(!run.length)return;
  runId++;
  const samples=[[run[0].start*1000,run[0].alt0]];
  for(const q of run){
   const d=q.end*1000;
   if(d>samples.at(-1)[0]+1e-7)samples.push([d,q.alt1]);
  }
  // Symmetric median of up to five samples, never across a stop.
  // Only evaluate medians used by window endpoints. Do not allocate an
  // entire smoothed altitude series for a chart of at most 600 windows.
  if(samples.length>=2){
   const values=samples.map(p=>p[1]),scratch=new Array(5);
   let cursor=0;
   function median(i){
    const radius=Math.min(2,i,samples.length-1-i);
    return smallMedian(values,i-radius,i+radius+1,scratch);
   }
   function altitude(d){
    while(cursor+1<samples.length&&samples[cursor+1][0]<d-1e-7)cursor++;
    const a=samples[cursor],b=samples[cursor+1];
    if(Math.abs(d-a[0])<=1e-7)return median(cursor);
    if(!b||d<a[0]-1e-7||d>b[0]+1e-7)return null;
    const first=median(cursor),second=median(cursor+1);
    return first+(second-first)*(d-a[0])/(b[0]-a[0]);
   }
   const lo=Math.max(0,Math.ceil((samples[0][0]-1e-7)/window));
   const hi=Math.min(count,Math.floor((samples.at(-1)[0]+1e-7)/window));
   for(let k=lo;k<hi;k++){
    const before=altitude(k*window),after=altitude((k+1)*window);
    if(finite(before)&&finite(after)){points[k][1]=(after-before)/window*100;points[k][2]=runId;covered+=window}
   }
  }
  run=[];
 }
 for(const q of stream.intervals){
  // Grade needs a valid spatial baseline, unlike accumulated ascent.
  const valid=q.elevationValid&&q.moving>0&&q.rawMeters>1e-7&&q.rawMeters<=50&&q.uncertainty<=1e-8;
  if(!valid){flush();continue}
  if(q.breakBefore||run.length&&Math.abs(run.at(-1).end-q.start)>1e-9)flush();
  run.push(q);
 }
 flush();return {points,total:stream.total,window,covered:total>0?Math.min(1,covered/total):0};
}
function gradeSeries(raw){return gradeData(raw).points}
function gradeChart(a){
 const raw=a.cyclingRaw;activityStream(raw);
 const cache=matchesStream(raw)?streamCache:null;
 const data=cache?(cache.gradeDisplay??=gradeData(raw)):gradeData(raw),points=data.points,valid=points.filter(p=>finite(p[1]));
 if(!valid.length)return "";
 const xmax=data.total,W=340,H=154,left=38,right=12,top=12,bottom=24;
 const maxAbs=valid.reduce((m,p)=>Math.max(m,Math.abs(p[1])),0);
 const rough=Math.max(1,maxAbs/2),magnitude=10**Math.floor(Math.log10(rough)),step=[1,2,5,10].find(n=>n*magnitude>=rough)*magnitude,max=step*2;
 const x=d=>left+d/xmax*(W-left-right),y=g=>top+(max-g)/(2*max)*(H-top-bottom);
 const ticks=[-max,-step,0,step,max];
 const grid=ticks.map(v=>'<line x1="'+left+'" x2="'+(W-right)+'" y1="'+y(v).toFixed(1)+'" y2="'+y(v).toFixed(1)+'" stroke="currentColor" opacity="'+(v===0?.28:.1)+'"/><text x="'+(left-5)+'" y="'+(y(v)+3).toFixed(1)+'" text-anchor="end" fill="currentColor" opacity=".7" font-size="9">'+(v>0?"+":"")+fmt(v,0)+'%</text>').join("");
 let path="",dots="",previous=null;
 for(let i=0;i<points.length;i++){
  const [d,g,run]=points[i];
  if(!finite(g)){previous=null;continue}
  const px=x(d).toFixed(1),py=y(g).toFixed(1),start=run!==previous;
  path+=(start?"M":"L")+px+","+py+" ";
  if(start&&(!finite(points[i+1]?.[1])||points[i+1]?.[2]!==run))dots+='<circle cx="'+px+'" cy="'+py+'" r="2" fill="#9b87b3"/>';
  previous=run;
 }
 const lo=Math.min(...valid.map(p=>p[1])),hi=Math.max(...valid.map(p=>p[1]));
 const caption=data.window+" m 距离窗口平均坡度 · 范围 "+fmt(lo,1)+"%–"+fmt(hi,1)+"%"+(data.covered<.9999?" · 有效窗口覆盖 "+fmt(data.covered*100,0)+"%":"");
 return '<div class="card p18 section metric-chart"><div class="micro">GRADE · 坡度</div><p class="chart-caption">'+caption+'</p><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="骑行坡度与距离曲线">'+grid+'<path d="'+path.trim()+'" fill="none" stroke="#9b87b3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'+dots+'<text x="'+left+'" y="'+(H-6)+'" font-size="10" fill="currentColor">0 km</text><text x="'+(W-right)+'" y="'+(H-6)+'" font-size="10" text-anchor="end" fill="currentColor">'+xmax.toFixed(2)+' km</text></svg><p class="helper">根据海拔和有效移动距离估算，非瞬时坡度；不跨暂停或海拔缺失区间。</p></div>';
}
// Source priority is per metric: FIT session, independently calculated,
// or explicitly labelled legacy value. Never treat arbitrary legacy aggregates as FIT.
function summaryFields(a){
 const raw=a.cyclingRaw||{},data=displayAnalysis(a.cyclingRaw,5),r=data?.overall;
 const fields=[];
 function field(label,value,format,source){fields.push([label,finite(value)?format(value):"—",finite(value)?source:"unavailable"])}
 function prefer(label,device,derived,legacy,format){
  if(finite(device))field(label,device,format,"device");
  else if(finite(derived))field(label,derived,format,"derived");
  else field(label,legacy,format,"legacy");
 }
 const meters=safe(raw.distance,0,2000000);
 prefer("距离",meters===null?null:meters/1000,r?.end,safe(a.distance,0,2000),v=>fmt(v,2)+" km");
 field("移动均速",r?.speed,v=>fmt(v,1)+" km/h","derived");
 field("移动时间",r?.seconds,timeLabel,"derived");
 const elapsedConflict=r?.quality?.elapsedTime?.status==="conflicting";
 field(elapsedConflict?"记录跨度（设备总耗时冲突）":finite(raw.elapsed)?"总耗时":"记录跨度（估算）",elapsedConflict?r?.elapsed:safe(raw.elapsed,0,864000)??r?.elapsed,timeLabel,!elapsedConflict&&safe(raw.elapsed,0,864000)!==null?"device":"derived");
 field("停留时间",r?.stopped,timeLabel,"derived");
 const timer=safe(raw.timer,0,864000);
 field(r?.quality?.timerTime?.status==="conflicting"?"设备计时（冲突）":timer!==null||finite(r?.timer)?"计时时间":"历史记录时长",timer??r?.timer??(finite(a.minutes)?a.minutes*60:null),timeLabel,timer!==null?"device":finite(r?.timer)?"derived":"legacy");
 prefer("平均功率",safe(raw.power,0,5000),r?.power,safe(a.power,0,5000),v=>fmt(v)+" W");
 const np=safe(raw.np,0,5000);
 field(np!==null?"标准化功率（设备）":"标准化功率（计算）",np??r?.np,v=>fmt(v)+" W",np!==null?"device":"derived");
 prefer("平均踏频",safe(raw.cadence,0,300),r?.cadence,null,v=>fmt(v)+" rpm");
 prefer("平均心率",safe(raw.heartRate,1,254),r?.hr,safe(a.hr,1,254),v=>fmt(v)+" bpm");
 // Prior v2 records stored ascent/calories at activity level without source metadata.
 const ascent=safe(raw.ascent,0,65534),legacyGain=safe(a.gain,0,65534);
 if(ascent!==null)field("累计爬升",ascent,v=>fmt(v)+" m","device");
 else if(legacyGain!==null)field("累计爬升",legacyGain,v=>fmt(v)+" m","legacy");
 else field("累计爬升",r?.gain,v=>fmt(v)+" m","derived");
 fields.push(["来源",a.source||"—","source"]);
 if(!finite(r?.speed)){
  const speed=safe(raw.speed,0,100);
  if(speed!==null)field("设备均速（原始）",speed*3.6,v=>fmt(v,1)+" km/h","device");
  else if(finite(a.speed))field("历史均速",safe(a.speed,0,360),v=>fmt(v,1)+" km/h","legacy");
 }
 return fields;
}
function summarySourceNote(fields){
 const groups=[["device","设备原始"],["derived","独立计算"],["legacy","历史记录"]];
 const notes=groups.map(([source,label])=>{const names=fields.filter(x=>x[2]===source).map(x=>x[0].replace(/（设备）|（计算）/g,""));return names.length?label+"："+names.join("、"):""}).filter(Boolean);
 return notes.length?'<p class="helper" style="margin-top:10px">'+notes.join("；")+"。分段按有效移动记录独立计算。</p>":"";
}
function summaryCalories(a){
 const device=safe(a.cyclingRaw?.calories,0,65534),legacy=safe(a.cal,0,65534);
 return {value:device??legacy,source:device!==null?"device":legacy!==null?"legacy":"unavailable"};
}
function replacePanel(){const a=state.manual.find(x=>x.id===state.activityID),panel=document.getElementById("cycling-splits");if(a?.type==="cycle"&&panel)panel.outerHTML=renderSplits(a)}
function select(k){if(DISTANCES.includes(k)){selectedKm=k;replacePanel()}}
function view(v){if(["basic","training"].includes(v)){mode=v;replacePanel()}}
const refreshState=new Map();
function needsRefresh(a){return a?.type==="cycle"&&(!a.cyclingRaw?.samples?.length&&String(a.sourceKey||"").startsWith("garmin:")||a.cyclingRaw?.version===1&&!!a.cyclingRaw.fitBase64)}
async function enrich(id=state.activityID,automatic=false){
 const a=state.manual.find(x=>x.id===id);
 if(!needsRefresh(a)||refreshState.get(id)==="busy"||(automatic&&refreshState.get(id)==="failed"))return;
 refreshState.set(id,"busy");if(state.activityID===id&&state.overlay==="activity")replacePanel();
 try{
  const copy={...a};
  if(a.cyclingRaw?.fitBase64){const binary=atob(a.cyclingRaw.fitBase64),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));const full=await parseGarminFull(bytes.buffer,"cycle");Object.assign(copy,full)}
  else await importGarminCandidate(copy,String(a.sourceKey).slice(7));
  if(!copy.cyclingRaw?.samples?.length||copy.cyclingRaw.version!==2)throw Error("原始数据未成功解析");
  if(!state.manual.includes(a)||a.type!=="cycle")return;
  // Save a new object first, then update the visible record; never overwrite title, notes or equipment.
  const next={...a};
  for(const k of ["cyclingRaw","power","cadenceSeries","powerSeries","speedSeries","distanceTimeSeries","routeTimedPoints","routePoints","altitudeSeries","hrSeries","splits","fitChecked","fitDecoder","distance","gain","cal","hr"])if(copy[k]!=null)next[k]=copy[k];
  const previous={...a};Object.assign(a,next);
  try{await storeActivity(a,{requireIndexedDB:true})}catch(e){for(const k of Object.keys(a))if(!(k in previous))delete a[k];Object.assign(a,previous);throw e}
  if(!state.manual.includes(a)||a.type!=="cycle")return;
  clearActivityStream();refreshState.delete(id);
  if(state.activityID===id&&state.overlay==="activity"){const old=document.querySelector(".overlay")?.scrollTop||0;showOverlay();const overlay=document.querySelector(".overlay");if(overlay)overlay.scrollTop=old}
 }catch(e){refreshState.set(id,"failed");if(state.activityID===id&&state.overlay==="activity")replacePanel();console.warn("Cycling FIT refresh failed",e)}
 finally{if(refreshState.get(id)==="busy")refreshState.delete(id);if(state.overlay!=="activity"||state.activityID!==id)clearActivityStream()}
}
function rawChart(...args){return graphSVG(...args).replace(/平均 [^·]* · /,"原始采样 · ")}
const api={rawChart,extremaSeries,metricChartSeries,metricChart,movingChartTimeline,chartAxisControl,setChartAxis,buildActivityStream,analyzeStream,clearActivityStream,speedChartSeries,DISTANCES,eventAction,timerEvents,fromDecoded,archiveFit,analyze,legacy,results,summaryFields,summarySourceNote,summaryCalories,gradeData,gradeSeries,gradeChart,renderSplits,select,view,enrich,needsRefresh,timeLabel};
if(typeof window!=="undefined"){window.MOTIONCycling=api;if(typeof openActivity==="function"){const previous=openActivity;openActivity=function(id){clearActivityStream();selectedKm=5;mode="basic";chartAxis="moving";const result=previous(id);const a=state.manual.find(x=>x.id===id);if(needsRefresh(a))void enrich(id,true);return result}}}
return api;
})();

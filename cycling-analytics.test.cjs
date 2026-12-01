/* Run with: node cycling-analytics.test.cjs */
const fs=require('node:fs');const vm=require('node:vm');const path=require('node:path');
const api=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'cycling-analytics.js'),'utf8'));
const count=(function runTests(api){
 const assert=(ok,msg)=>{if(!ok)throw Error(msg)};let count=0;const test=(ok,msg)=>{assert(ok,msg);count++};
 const near=(a,b)=>Math.abs(a-b)<1e-6;
 const raw={samples:Array.from({length:3601},(_,t)=>[t,10*t,10,100,80,120,20]),timer:3600,events:[{t:0,action:"start"},{t:3600,action:"stop"}]};
 for(const k of [5,10,20,30]){const r=api.analyze(raw,k);test(r.rows.length===Math.ceil(36/k),`count ${k}`);test(near(r.rows[0].speed,36),`speed ${k}`);test(near(r.rows.at(-1).end,36),`tail ${k}`)}
 const r=api.analyze(raw,5);test(near(r.overall.np,100),"constant NP");test(near(r.rows[0].np,100),"short NP computed");test(near(r.overall.power,100),"power");test(near(r.overall.cadence,80),"cadence");
 const pause={samples:Array.from({length:1301},(_,t)=>[t,(t<=600?t:t<700?600:t-100)*10,10,100,80,120,20]),timer:1200,events:[{t:0,action:"start"},{t:600,action:"stop"},{t:700,action:"start"},{t:1300,action:"stop"}]};
 const p=api.analyze(pause,10);test(p.reliableTimer&&near(p.overall.seconds,1200),"pause");test(near(p.overall.speed,36),"pause speed");
 const zero=api.analyze({...raw,samples:raw.samples.map(x=>[...x.slice(0,3),0,...x.slice(4)])},5);test(zero.overall.power===0&&zero.overall.np===0,"valid zero power");
 const missing=api.analyze({...raw,samples:raw.samples.map(x=>[...x.slice(0,3),null,...x.slice(4)])},5);test(missing.overall.power===null&&missing.overall.np===null,"missing not zero");
 const sparse=api.analyze({...raw,samples:raw.samples.filter((_,i)=>i%5===0)},5);test(near(sparse.overall.np,100)&&sparse.overall.quality.np.status==="estimated","bounded sparse power NP estimated");
 const unsure=api.analyze({...raw,timer:3400,events:[]},5);test(!unsure.reliableTimer&&unsure.overall.np===null,"unknown timer");
 const secs=[227,142,136,177,216,152,149,131,135,139,161,146,136,136,133,136,135,133,134];
 const legacy=api.legacy({distance:31.97,splits:secs.map((seconds,i)=>({km:i+1,distanceKm:1,seconds}))},5);
 test(legacy.partial,"partial screenshot");test(legacy.rows[0].seconds===898&&legacy.rows[1].seconds===706&&legacy.rows[2].seconds===712,"screenshot first 3 splits");
 test(api.eventAction("timer","stopAll")==="stop"&&api.eventAction(0,0)==="start","FIT event mapping");
 const full=api.legacy({distance:31.97,splits:Array.from({length:32},(_,i)=>({km:i+1,distanceKm:i===31?.97:1,seconds:144}))},5);
 test(full.rows.length===7&&near(full.rows.at(-1).end,31.97)&&!full.partial,"legacy final segment");
 test(api.renderSplits({type:"cycle",distance:31.97,splits:secs.map((seconds,i)=>({km:i+1,distanceKm:1,seconds}))}).includes("均速 km/h"),"render cycling speed unit");
 test(api.renderSplits({type:"cycle",sourceKey:"garmin:123"}).includes("正在准备原始数据更新"),"automatic migration status");
 const grade=api.gradeSeries({samples:Array.from({length:101},(_,t)=>[t,t*10,10,100,80,120,t*.5])});test(grade.length===10&&grade.every(p=>near(p[1],5)),"5 percent grade");
 
 const stop={samples:Array.from({length:1301},(_,t)=>[t,(t<=600?t:t<700?600:t-100)*10,t>=600&&t<700?0:10,t>=600&&t<700?999:100,80,120,20]),timer:1300,elapsed:1300,events:[{t:0,action:"start"},{t:1300,action:"stop"}]};
 const stationary=api.analyze(stop,5);test(near(stationary.overall.seconds,1200)&&near(stationary.overall.stopped,100),"stationary excluding stops");test(near(stationary.overall.power,100),"exclude stationary power");test(stationary.checks.time&&stationary.checks.distance,"stationary reconciliation");
 test(near(stationary.rows.reduce((s,r)=>s+r.seconds,0),stationary.overall.seconds),"sum moving");test(stationary.rows.every(r=>r.stopped===undefined)&&near(stationary.overall.stopped,100),"stops are activity-only");
 const absent={...pause,samples:pause.samples.filter(r=>r[0]<600||r[0]>=700)};const gap=api.analyze(absent,5);test(near(gap.overall.seconds,1200)&&near(gap.overall.stopped,100),"FIT gap with pause");test(near(gap.overall.speed,36),"distance across pause not diluted");test(gap.checks.time&&gap.checks.distance,"gap reconciliation");
 const sparseMoving=api.analyze({...raw,samples:raw.samples.filter(r=>r[0]<500||r[0]>550)},5);test(near(sparseMoving.overall.seconds,3600)&&sparseMoving.overall.estimated,"sparse moving gap with speed evidence");test(sparseMoving.rows.every(r=>near(r.speed,36)),"all split speeds retained with sufficient evidence");
 const smallUnknown=api.analyze({...raw,samples:raw.samples.filter(r=>r[0]!==100).map(r=>r[0]===101?[r[0],r[1],r[2],...r.slice(3)]:r)},20);test(smallUnknown.rows.every(r=>near(r.speed,36)),"minor sampling interval");
 const severe=api.analyze({...raw,samples:raw.samples.filter(r=>r[0]<300||r[0]>700).map(r=>[r[0],r[1],null,...r.slice(3)])},5);test(severe.rows[0].speed===null&&severe.rows[1].speed===null&&near(severe.rows[2].speed,36),"major ambiguous gaps suppressed locally");
 const drift={...pause,samples:pause.samples.map(r=>[r[0],r[1]+(r[0]>=700?30:r[0]>=600?(r[0]-600)*.3:0),...r.slice(2)])};const noPauseDistance=api.analyze(drift,5);test(near(noPauseDistance.overall.end,12)&&near(noPauseDistance.checks.excludedDistanceMeters,30),"distance accumulated during pause excluded");test(near(noPauseDistance.overall.seconds,1200),"pause distance never alters time");
 const mixed={...raw,samples:raw.samples.filter(r=>r[0]<1050||r[0]>1067||r[0]===1060)};const five=api.analyze(mixed,5),twenty=api.analyze(mixed,20);test(five.rows.every(r=>Number.isFinite(r.speed))&&twenty.rows.every(r=>Number.isFinite(r.speed)),"5 and 20 km tolerate sparse intervals");test(near(five.overall.seconds,twenty.overall.seconds)&&near(twenty.rows[0].seconds,five.rows.slice(0,4).reduce((s,r)=>s+r.seconds,0)),"same moving time across split choices");
 const html=api.renderSplits({type:"cycle",cyclingRaw:pause});test(!html.includes(">停留</th>"),"no pause column in split table");
 const smallAmbiguous=api.analyze({...raw,samples:raw.samples.filter(r=>r[0]<1100||r[0]>1135).map(r=>[r[0],r[1],null,...r.slice(3)])},20);test(smallAmbiguous.rows[0].estimated&&near(smallAmbiguous.rows[0].speed,36),"small uncertain portion yields labeled estimate");
 const coast=api.analyze({...raw,samples:raw.samples.map(r=>[...r.slice(0,3),r[0]<1800?100:0,r[0]<1800?80:0,...r.slice(5)])},5);test(near(coast.overall.power,50)&&near(coast.overall.cadence,80),"coasting included in power excluded in cadence");test(near(coast.overall.seconds,3600),"coasting is moving");
 const mismatch=api.analyze({...raw,distance:35000},5);test(mismatch.overall.speed===null&&!mismatch.checks.distanceMatchesSession,"session distance check");
 test(api.needsRefresh({type:"cycle",sourceKey:"garmin:12"})&&!api.needsRefresh({type:"run",sourceKey:"garmin:12"}),"cycling-only migration");
 test(!api.needsRefresh({type:"cycle",sourceKey:"garmin:12",cyclingRaw:{version:2,samples:[[0,0]]}}),"no repeat after migration");
 test(api.needsRefresh({type:"cycle",cyclingRaw:{version:1,fitBase64:"abc",samples:[[0,0]]}}),"local FIT migration");
 test(api.summaryFields({type:"cycle",cyclingRaw:stop,distance:12,power:999}).find(x=>x[0]==="平均功率")[1]==="100 W","summary uses derived power if no FIT device average");
 test(api.timeLabel(0)==="0:00","zero stop display");
 
 // Reproduce the screenshot's shape with synthetic distances, two sparse areas
 // and a 16:07 cafe stop. No real FIT measurements are assumed.
 const ride=[];let timestamp=0,meters=0;const events=[{t:0,action:"start"}];
 while(meters<31960){
  ride.push([timestamp,meters,7,90,80,130,25]);
  if(meters===28000){events.push({t:timestamp,action:"stop"});timestamp+=967;events.push({t:timestamp,action:"start"});ride.push([timestamp,meters,7,90,80,130,25]);}
  const step=Math.min(7,31960-meters);timestamp+=step/7;meters+=step;
 }
 ride.push([timestamp,meters,7,90,80,130,25]);events.push({t:timestamp,action:"stop"});
 // 28,000 is an exact multiple of 7; stop occurs once.
 const screen={samples:ride.filter(r=>!(r[1]>12000&&r[1]<12080)&&!(r[1]>22000&&r[1]<22085)),timer:timestamp-967,elapsed:timestamp,events,distance:31960};
 const screen5=api.analyze(screen,5),screen20=api.analyze(screen,20);test(screen5.rows.length===7&&screen20.rows.length===2,"31.96 km split shape");test(screen5.rows.every(r=>near(r.speed,25.2))&&screen20.rows.every(r=>near(r.speed,25.2)),"screenshot-shaped gaps no blank averages");test(near(screen5.overall.stopped,967)&&near(screen5.overall.seconds,timestamp-967),"16:07 only in overview");

 // Stage 02-A: distinguish missing timer metadata from contradictory timer metadata.
 const fallbackRaw={...stop,timer:null,events:[]};
 const fallback=api.analyze(fallbackRaw,5);
 test(fallback.movingBasis==="sample-estimate"&&!fallback.reliableTimer,"fallback provenance");
 test(near(fallback.overall.seconds,1200)&&near(fallback.overall.speed,36),"fallback excludes observed stop");
 test(fallback.overall.estimated&&fallback.rows.every(r=>r.estimated),"all fallback moving estimates labelled");
 test(fallback.overall.timer===null&&fallback.overall.stopped===null&&fallback.overall.np===null,"no invented timer, stop total or NP");
 test(!api.renderSplits({type:"cycle",cyclingRaw:fallbackRaw}).includes("≈"),"no approximation glyph in basic table");
 test(api.analyze({...fallbackRaw,timer:1100},5).overall.seconds===null,"contradictory timer still rejected");
 test(api.analyze({...fallbackRaw,elapsed:1400},5).overall.seconds===null,"unobserved activity edges rejected");
 test(api.analyze({...fallbackRaw,distance:11000},5).overall.seconds===null,"fallback still rejects session distance mismatch");
 const absentSpeed={...raw,timer:null,events:[],samples:raw.samples.map(x=>[x[0],x[1],null,...x.slice(3)])};
 test(near(api.analyze(absentSpeed,5).overall.seconds,3600),"dense distance-only fallback");
 const sparseFallback={...absentSpeed,samples:absentSpeed.samples.filter(r=>r[0]<300||r[0]>700)};
 test(api.analyze(sparseFallback,5).rows[0].seconds===null,"fallback does not hide major ambiguous gap");
 const low={samples:Array.from({length:1201},(_,t)=>[t,t*.15,.15,100,60,110,20]),timer:1200,elapsed:1200,events:[{t:0,action:"start"},{t:1200,action:"stop"}],distance:180};
 const slow=api.analyze(low,5);
 test(near(slow.overall.seconds,1200)&&near(slow.overall.end,.18)&&slow.overall.estimated,"corroborated very slow pedalling retained");
 const driftOnly={...low,samples:low.samples.map(x=>[...x.slice(0,4),0,...x.slice(5)])};
 test(api.analyze(driftOnly,5)===null,"slow drift without pedalling not promoted");
 const contradictorySlow={...low,samples:low.samples.map(x=>[x[0],x[1],.49,...x.slice(3)])};
 test(api.analyze(contradictorySlow,5)===null,"slow sensor/distance disagreement not promoted");
 for(const k of [5,10,20,30]){
  const result=api.analyze(fallbackRaw,k);
  test(near(result.rows.reduce((sum,r)=>sum+r.seconds,0),1200)&&result.checks.time&&result.checks.distance,"fallback conservation "+k);
 }

 // Stage 02-B: reusable in-memory timeline without changing time or distance semantics.
 const stream=api.buildActivityStream(pause), frozenRaw=JSON.stringify(pause);
 test(stream.schemaVersion===1&&stream.intervals.length===1300,"stream includes all recorded intervals");
 test(near(stream.intervals.reduce((s,q)=>s+q.paused,0),100),"stream retains pause duration");
 test(near(stream.intervals.reduce((s,q)=>s+q.moving,0),1200),"stream retains moving duration");
 test(stream.intervals.some(q=>q.state==="paused"&&q.start===q.end),"paused interval state and distance");
 const stopStream=api.buildActivityStream(stop);
 test(near(stopStream.intervals.reduce((s,q)=>s+q.stationary,0),100),"stream retains stationary duration");
 test(stopStream.intervals.every(q=>near(q.t1-q.t0,q.live+q.paused)),"recorded interval time conserved");
 for(const k of [5,10,20,30]){
  test(JSON.stringify(api.analyzeStream(stream,k))===JSON.stringify(api.analyze(pause,k)),"same prepared and standalone analysis "+k);
  test(JSON.stringify(api.results({cyclingRaw:pause},k))===JSON.stringify(api.analyze(pause,k)),"same cached and standalone analysis "+k);
 }
 test(JSON.stringify(pause)===frozenRaw,"analysis does not mutate raw data");
 const chart=api.speedChartSeries({cyclingRaw:stop});
 test(chart.length<=381&&chart.some(p=>p[1]===0)&&chart[0][0]===0&&chart.at(-1)[0]===1300,"raw speed chart retains stopped samples and elapsed axis");
 chart[0][1]=999;test(api.speedChartSeries({cyclingRaw:stop})[0][1]!==999,"chart cannot mutate cache");
 test(api.speedChartSeries({speedSeries:[[0,1],[1,2]]}).length===2,"historical chart fallback");
 const activity={cyclingRaw:pause};api.results(activity,5);activity.cyclingRaw=raw;
 test(near(api.results(activity,5).overall.seconds,3600),"raw replacement invalidates cache");
 const changed={...raw};api.results({cyclingRaw:changed},5);changed.timer=3000;
 test(api.results({cyclingRaw:changed},5).overall.seconds===null,"timer change invalidates cache");
 api.clearActivityStream();test(near(api.results({cyclingRaw:pause},5).overall.seconds,1200),"explicit cache reset");
 test(api.analyzeStream(null,5)===null&&api.analyzeStream(stream,7)===null,"invalid stream or split rejected");

 // Stage 02-C: elapsed, timer and moving time are independent.
 const manual=api.analyze(pause,5),auto=api.analyze(stop,5);
 const times=(r)=>[r.elapsed,r.timer,r.moving];
 test(JSON.stringify(times(manual.rows[1]))===JSON.stringify([600,500,500]),"manual pause only increases elapsed");
 test(JSON.stringify(times(auto.rows[1]))===JSON.stringify([600,600,500]),"stationary timer increases elapsed and timer");
 test(manual.rows[1].paused===100&&manual.rows[1].stationary===0,"manual pause recorded in split");
 test(auto.rows[1].paused===0&&auto.rows[1].stationary===100,"stationary recorded in split");
 test(JSON.stringify(times(manual.overall))===JSON.stringify([1300,1200,1200]),"manual activity time bases");
 test(JSON.stringify(times(auto.overall))===JSON.stringify([1300,1300,1200]),"stationary activity time bases");
 for(const k of [5,10,20,30]){
  for(const fixture of [pause,stop,absent]){
   const result=api.analyze(fixture,k);
   const total=key=>result.rows.reduce((sum,r)=>sum+r[key],0);
   test(near(total("elapsed"),1300)&&near(total("timer"),result.overall.timer)&&near(total("moving"),1200),"all time bases conserved "+k);
   test(result.checks.elapsedConserved&&result.checks.timerConserved&&result.checks.partitionConserved,"partition checks "+k);
  }
 }
 const noTimer=api.analyze(fallbackRaw,5);
 test(noTimer.rows.every(r=>r.timer===null&&r.paused===null)&&noTimer.overall.timer===null,"fallback does not claim known timer or pause");
 test(near(noTimer.rows.reduce((sum,r)=>sum+r.elapsed,0),1300)&&near(noTimer.overall.moving,1200),"fallback preserves observed elapsed");
 const edge=api.analyze({...pause,elapsed:1400},5);
 test(edge.overall.elapsed===1400&&edge.overall.unallocatedElapsed===100&&near(edge.rows.reduce((sum,r)=>sum+r.elapsed,0),1300),"unsampled activity edges not fabricated");
 const boundary={samples:Array.from({length:1301},(_,i)=>[i,(i<=500?i:i<600?500:i-100)*10,i>=500&&i<600?0:10,100,80,120,20]),timer:1200,elapsed:1300,events:[{t:0,action:"start"},{t:500,action:"stop"},{t:600,action:"start"},{t:1300,action:"stop"}]};
 const exact=api.analyze(boundary,5);
 test(exact.rows[0].paused===0&&exact.rows[1].paused===100,"boundary stop assigned to next split");
 const tail={samples:Array.from({length:1101},(_,i)=>[i,Math.min(i,1000)*10,i>=1000?0:10,100,80,120,20]),timer:1100,elapsed:1100,events:[{t:0,action:"start"},{t:1100,action:"stop"}]};
 const tailResult=api.analyze(tail,5);
 test(tailResult.rows.length===2&&tailResult.rows[1].stationary===100&&near(tailResult.rows[1].elapsed,600),"final stop assigned to last split");
 const crossing={samples:[[0,0,10,100,80,120,20],[499,4990,10,100,80,120,20],[511,5010,10,100,80,120,20],[1010,10000,10,100,80,120,20]],timer:1000,elapsed:1010,events:[{t:0,action:"start"},{t:500,action:"stop"},{t:510,action:"start"},{t:1010,action:"stop"}]};
 const cross=api.analyze(crossing,5);
 test(cross.rows.every(r=>r.timeAllocationEstimated)&&near(cross.rows.reduce((sum,r)=>sum+r.elapsed,0),1010),"interpolated boundary allocation marked");
 test(cross.checks.elapsedConserved&&cross.checks.timerConserved,"mixed boundary conserved");
 const historical=api.legacy({distance:1,splits:[{km:1,distanceKm:1,seconds:120}]},5);
 test(historical.rows[0].timer===undefined&&historical.rows[0].moving===undefined,"legacy time not relabelled");
 test(!api.renderSplits({type:"cycle",cyclingRaw:pause}).includes(">总耗时</th>"),"default table stays minimal");

 // Stage 02-D: provenance and quality classification, without probability scores.
 const verified=api.analyze(raw,5);
 test(verified.quality.status==="verified"&&verified.overall.quality.movingTime.status==="verified","clean movement verified");
 test(verified.overall.coverage.power===1&&verified.overall.quality.power.status==="verified","complete power coverage");
 test(verified.rows[0].quality.np.status==="verified"&&verified.rows[0].quality.np.reasons.includes("np_short_duration"),"short NP caveat");
 const estimated=api.analyze(fallbackRaw,5);
 test(estimated.quality.status==="estimated"&&estimated.overall.quality.movingTime.reasons.includes("timer_metadata_missing"),"missing timer estimates labelled");
 test(estimated.overall.quality.timerTime.status==="unavailable"&&estimated.overall.quality.np.status==="unavailable","no fabricated timer or NP quality");
 const conflict=api.analyze({...raw,distance:35000},5);
 test(conflict.quality.status==="conflicting"&&conflict.rows.every(r=>r.quality.movingSpeed.status==="conflicting"&&r.speed===null),"distance conflict classified");
 const timerConflict=api.analyze({...raw,timer:3400},5);
 test(timerConflict.quality.status==="conflicting"&&timerConflict.overall.quality.timerTime.status==="conflicting","timer contradiction classified");
 const missingEvents=api.analyze({...raw,timer:3400,events:[]},5);
 test(missingEvents.overall.quality.timerTime.status==="partial"&&missingEvents.overall.quality.movingTime.status==="unavailable","summary without events is not automatically contradictory");
 const partialGap=api.analyze({...raw,samples:raw.samples.filter(r=>r[0]<300||r[0]>700).map(r=>[r[0],r[1],null,...r.slice(3)])},5);
 test(partialGap.quality.status==="partial"&&partialGap.rows[0].quality.movingTime.status==="partial"&&partialGap.rows[2].quality.movingTime.status==="verified","major gaps localised");
 const noPower=api.analyze({...raw,samples:raw.samples.map(x=>[...x.slice(0,3),null,...x.slice(4)])},5);
 test(noPower.overall.power===null&&noPower.overall.coverage.power===0&&noPower.overall.quality.power.status==="unavailable","missing power distinct from zero");
 test(zero.overall.quality.power.status==="verified"&&zero.overall.power===0,"actual zero power valid");
 const partialPower=api.analyze({...raw,samples:raw.samples.map((x,i)=>[...x.slice(0,3),i<36?null:x[3],...x.slice(4)])},5);
 test(near(partialPower.overall.coverage.power,.99)&&partialPower.overall.power===100&&partialPower.overall.quality.power.status==="partial","available but partially covered power");
 const insufficientPower=api.analyze({...raw,samples:raw.samples.map((x,i)=>[...x.slice(0,3),i<360?null:x[3],...x.slice(4)])},5);
 test(insufficientPower.overall.power===null&&insufficientPower.overall.quality.power.status==="partial","insufficient coverage suppresses metric");
 test(api.analyze({...pause,elapsed:1400},5).overall.quality.elapsedTime.status==="partial","unsampled edges indicated");
 test(api.analyze({...pause,elapsed:1000},5).overall.quality.elapsedTime.status==="conflicting","shorter device elapsed contradiction");
 test(cross.rows.every(r=>r.quality.elapsedTime.status==="estimated"),"boundary allocation quality");
 test(historical.quality.status==="unavailable"&&historical.rows[0].quality.movingTime.status==="unavailable","legacy moving time not claimed");
 test(api.renderSplits({type:"cycle",cyclingRaw:{...raw,distance:35000}}).includes("数据冲突"),"conflict visible in existing helper");
 test(api.renderSplits({type:"cycle",cyclingRaw:fallbackRaw}).includes("含估算值"),"estimate visible in existing helper");
 test(!api.renderSplits({type:"cycle",cyclingRaw:raw}).includes("数据质量："),"clean results no extra status");
 test(api.summaryFields({type:"cycle",cyclingRaw:fallbackRaw,minutes:20}).some(x=>x[0]==="历史记录时长"),"unknown timer not mislabeled");
 test(api.summaryFields({type:"cycle",cyclingRaw:estimated?fallbackRaw:raw}).find(x=>x[0]==="移动时间")[1].match(/^\d+:\d{2}(?::\d{2})?$/),"summary estimated movement numeric only");
 test(api.summaryFields({type:"cycle",cyclingRaw:{...raw,samples:raw.samples.map((x,i)=>[...x.slice(0,3),i<36?null:x[3],...x.slice(4)])}}).find(x=>x[0]==="平均功率")[1]==="100 W","summary partial sensor coverage numeric only");
 test(api.summaryFields({type:"cycle",cyclingRaw:{...pause,elapsed:1000}}).some(x=>x[0]==="记录跨度（设备总耗时冲突）"),"elapsed conflict summary labelled");
 test(api.summaryFields({type:"cycle",cyclingRaw:{...raw,timer:3400}}).some(x=>x[0]==="设备计时（冲突）"),"timer conflict summary labelled");

 // Stage 02-E: long rides, immutable backups and repeated display paths.
 for(const n of [7200,28800,43200]){
  const large={samples:Array.from({length:n+1},(_,i)=>[i,i*7,7,120,85,130,20]),timer:n,elapsed:n,distance:n*7,events:[{t:0,action:"start"},{t:n,action:"stop"}]};
  const stream=api.buildActivityStream(large);
  test(stream.intervals.length===n&&stream.rawSpeed.length<=381,"bounded chart and long ride "+n);
  for(const k of [5,10,20,30]){
   const r=api.analyzeStream(stream,k);
   test(near(r.overall.seconds,n)&&near(r.overall.speed,25.2)&&r.checks.elapsedConserved&&r.checks.timerConserved,"long ride conservation "+n+"/"+k);
  }
 }
 const backupRecord={id:"synthetic",type:"cycle",date:"2026-01-01",minutes:20,title:"Original",notes:"Keep",cyclingRaw:{...pause,version:2,fitBase64:"AQID"},shoeId:"keep"};
 const encoded=JSON.stringify({format:"motion-backup-v1",activities:[backupRecord]});
 const restored=JSON.parse(encoded).activities[0];
 test(JSON.stringify(api.results(restored,5))===JSON.stringify(api.results(backupRecord,5)),"JSON roundtrip preserves analysis");
 api.renderSplits(restored);api.summaryFields(restored);api.renderSplits(restored);
 test(JSON.stringify(restored)===JSON.stringify(backupRecord),"display does not modify source or archive");
 const exposed=api.results(restored,5);exposed.rows[0].speed=999;
 test(!api.renderSplits(restored).includes(">999.0<"),"public analysis cannot poison display cache");
 api.clearActivityStream();test(api.summaryFields(restored).find(x=>x[0]==="移动时间")[1]==="20:00","reopen after cache release");
 test(api.needsRefresh({type:"run",sourceKey:"garmin:12"})===false,"running untouched by cycling migration");
 const shortNP=api.renderSplits({type:"cycle",cyclingRaw:raw},"training");
 test(!shortNP.includes("≈")&&shortNP.includes("不足10分钟的NP仅供参考"),"training no glyph and short NP explained");
 const sparseRaw={...raw,samples:raw.samples.filter((_,i)=>i%5===0).map(x=>[x[0],x[1]/2,x[2]/2,...x.slice(3)])};
 const sparseNP=api.renderSplits({type:"cycle",cyclingRaw:sparseRaw},"training");
 test(sparseNP.includes("部分NP使用短间隔功率估算"),"sparse NP explained");
 test(!api.summaryFields({type:"cycle",cyclingRaw:fallbackRaw}).some(x=>x[1].includes("≈")),"summary has no approximation glyph");
 test(api.renderSplits({type:"cycle",cyclingRaw:fallbackRaw},"training").includes("计时依据不足"),"missing timer NP explained");
 test(api.summaryFields({type:"cycle",cyclingRaw:{...sparseRaw,np:96}}).some(x=>x[0]==="标准化功率（设备）"&&x[1]==="96 W"),"device NP primary");
 const tiny=n=>({samples:Array.from({length:n+1},(_,i)=>[i,i*10,10,120,80,120,20]),timer:n,events:[{t:0,action:"start"},{t:n,action:"stop"}]});
 test(api.analyze(tiny(29),5).overall.np===null,"29s cannot produce window");
 test(near(api.analyze(tiny(30),5).overall.np,120),"30s exactly one window");
 test(near(api.analyze(tiny(31),5).overall.np,120),"31s valid");
 test(api.renderSplits({type:"cycle",cyclingRaw:tiny(29)},"training").includes("移动时间不足30秒"),"under 30 reason");
 const irregular={...raw,samples:raw.samples.filter((_,i)=>i%5===0||i%5===2)};
 test(near(api.analyze(irregular,5).overall.np,100),"irregular 2-3s records");
 const longGap={...raw,samples:raw.samples.filter((_,i)=>i<100||i>105)};
 test(near(api.analyze(longGap,5).overall.np,100)&&api.analyze(longGap,5).overall.quality.np.reasons.includes("np_valid_windows_only"),"6s gap excluded not bridged");
 const dropout={...irregular,samples:irregular.samples.map((x,i)=>i===40?[...x.slice(0,3),null,...x.slice(4)]:x)};
 test(near(api.analyze(dropout,5).overall.np,100)&&api.analyze(dropout,5).overall.npStats.timeCoverage<1,"missing endpoint excluded not invented");
 const variable={...raw,samples:raw.samples.map((x,i)=>[...x.slice(0,3),i%60<30?50:200,...x.slice(4)])};
 const values=variable.samples.slice(0,-1).map(x=>x[3]);let total=0;for(let i=0;i<=values.length-30;i++)total+=(values.slice(i,i+30).reduce((s,v)=>s+v,0)/30)**4;
 test(near(api.analyze(variable,5).overall.np,(total/(values.length-29))**.25),"variable power independent rolling reference");
 const splitPause={samples:Array.from({length:81},(_,i)=>[i,(i<=20?i:i<60?20:i-40)*10,i>=20&&i<60?0:10,120,80,120,20]),timer:40,events:[{t:0,action:"start"},{t:20,action:"stop"},{t:60,action:"start"},{t:80,action:"stop"}]};
 test(api.analyze(splitPause,5).overall.np===null,"two 20s intervals do not form 30s window across pause");
 const dev=api.summaryFields({type:"cycle",cyclingRaw:{...raw,np:96}});
 test(dev.filter(x=>x[0].startsWith("标准化功率")).length===1&&dev.some(x=>x[0]==="标准化功率（设备）"&&x[1]==="96 W"),"one device-first summary");
 test(api.summaryFields({type:"cycle",cyclingRaw:{...raw,np:65535}}).some(x=>x[0]==="标准化功率（计算）"&&x[1]==="100 W"),"invalid device NP uses computed");
 test(api.summaryFields({type:"cycle",cyclingRaw:{...raw,np:0}}).some(x=>x[0]==="标准化功率（设备）"&&x[1]==="0 W"),"zero device NP preserved");
 // B01: synthetic resume dropout fixture, no private FIT data.
 const resume={samples:Array.from({length:1261},(_,i)=>[i,(i<=600?i:i<660?600:i-60)*10,i>=600&&i<660?0:10,i===660?null:100,80,120,20]),timer:1200,events:[{t:0,action:"start"},{t:600,action:"stop"},{t:660,action:"start"},{t:1260,action:"stop"}]};
 const res=api.analyze(resume,5);
 test(near(res.overall.np,100)&&res.rows.every(r=>near(r.np,100)),"resume dropout restores all eligible splits");
 test(res.overall.npStats.validWindows===1141&&res.overall.npStats.potentialWindows===1142,"resume window counts no cross-pause window");
 test(res.overall.quality.np.status==="partial"&&res.overall.npStats.timeCoverage<1,"resume NP provenance");
 const missingOften={...raw,samples:raw.samples.map((x,i)=>i%35===0?[...x.slice(0,3),null,...x.slice(4)]:x)};
 test(api.analyze(missingOften,5).overall.np===null,"frequent dropouts fail window coverage");
 const missingBlock={...raw,samples:raw.samples.map((x,i)=>i>=1000&&i<1300?[...x.slice(0,3),null,...x.slice(4)]:x)};
 test(api.analyze(missingBlock,5).overall.np===null,"long dropout fails duration coverage");
 const missingOne={...raw,samples:raw.samples.map((x,i)=>i===100?[...x.slice(0,3),null,...x.slice(4)]:x)};
 const single=api.analyze(missingOne,5).overall;
 test(single.npStats.validWindows===3540&&single.npStats.potentialWindows===3571,"single missing sample excludes both adjacent seconds and affected windows");
 test(near(single.np,100),"isolated dropout preserves constant power NP");
 test(api.renderSplits({type:"cycle",cyclingRaw:missingOne},"training").includes("仅使用有效连续功率窗口"),"partial window disclosure");
 const insufficient=tiny(30);insufficient.samples[15][3]=null;
 test(api.analyze(insufficient,5).overall.np===null,"short interrupted interval cannot fabricate a window");
 const shortGap=tiny(300);shortGap.samples[150][3]=null;
 test(api.analyze(shortGap,5).overall.np===null,"high time coverage but insufficient valid windows");
 // B02: elevation runs, deadband, coverage and split conservation.
 {
 const elev=(n,fn)=>({samples:Array.from({length:n+1},(_,i)=>[i,i*10,10,100,80,120,fn(i)]),timer:n,events:[{t:0,action:"start"},{t:n,action:"stop"}]});
 const flat=api.analyze(elev(120,i=>20+(i%2?.2:0)),5);
 test(flat.overall.gain===0,"flat sub-deadband noise suppressed");
 const hills=api.analyze(elev(1000,i=>20+(i<=500?i:1000-i)*.02),5);
 test(hills.overall.gain>=9&&hills.overall.gain<=10.01,"sustained modest ascent detected");
 test(near(hills.overall.gain,hills.rows.reduce((s,r)=>s+r.gain,0)),"gain conservation at split boundary");
 const spike=api.analyze(elev(120,i=>20+(i===60?50:0)),5);
 test(spike.overall.gain===0,"single altitude spike removed by median");
 const pauseAlt={...pause,samples:pause.samples.map(x=>[...x.slice(0,6),x[0]<700?20:40])};
 test(api.analyze(pauseAlt,5).overall.gain===0,"pause altitude shift excluded");
 const missingAlt=api.analyze(elev(120,i=>i>=30&&i<70?null:20),5);
 test(missingAlt.overall.gain===null&&missingAlt.overall.quality.gain.status==="partial","insufficient elevation coverage suppressed");
 test(api.analyze(elev(120,()=>null),5).overall.gain===null,"absent elevation not zero");
 const gapAlt=api.analyze(elev(1000,i=>i===300?null:i<300?20:40),5);
 test(gapAlt.overall.gain===0&&gapAlt.overall.quality.gain.status==="partial","isolated missing altitude cannot bridge altitude jump");
 const elevTail=api.analyze(elev(1234,i=>20+i*.015),5);
 test(near(elevTail.overall.gain,elevTail.rows.reduce((s,r)=>s+r.gain,0)),"tail split gain conservation");
 test(api.summaryFields({type:"cycle",cyclingRaw:elev(120,i=>20+i*.1),gain:113}).some(x=>x[0]==="累计爬升"&&x[1]==="113 m"),"device session ascent unchanged");
 test(api.renderSplits({type:"cycle",cyclingRaw:elev(120,i=>20+i*.1)},"training").includes("与设备总爬升口径不同"),"split estimate provenance visible");
 }
 // B03: per-field source priority; old FIT v2 records work without migration.
 {
 const activity={type:"cycle",cyclingRaw:{...raw,distance:36009.22,power:74,cadence:82,np:96,ascent:113,heartRate:141,calories:422,speed:7},distance:36,power:999,gain:12,hr:100,cal:33};
 const fields=api.summaryFields(activity),get=label=>fields.find(x=>x[0]===label);
 test(get("距离")[1]==="36.01 km"&&get("距离")[2]==="device","device distance preferred");
 test(get("平均功率")[1]==="74 W"&&get("平均功率")[2]==="device","FIT average power preferred");
 test(get("平均踏频")[1]==="82 rpm"&&get("平均踏频")[2]==="device","FIT cadence preferred");
 test(get("平均心率")[1]==="141 bpm"&&get("累计爬升")[1]==="113 m","session HR and ascent preferred");
 test(api.summaryCalories(activity).value===422&&api.summaryCalories(activity).source==="device","session calories preferred");
 test(get("移动均速")[1]==="36.0 km/h"&&get("移动均速")[2]==="derived","moving speed independent");
 test(get("移动时间")[1]==="1:00:00"&&get("移动时间")[2]==="derived","moving time independent");
 test(api.summarySourceNote(fields).includes("设备原始：距离")&&api.summarySourceNote(fields).includes("独立计算：移动均速"),"source groups displayed");
 test(api.summaryFields({...activity,cyclingRaw:{...raw,power:0,cadence:0}}).find(x=>x[0]==="平均功率")[1]==="0 W","device zero valid");
 const fallback=api.summaryFields({...activity,cyclingRaw:{...raw,power:65535,heartRate:255,ascent:65535}});
 test(fallback.find(x=>x[0]==="平均功率")[1]==="100 W"&&fallback.find(x=>x[0]==="平均功率")[2]==="derived","invalid FIT power never used");
 test(fallback.find(x=>x[0]==="累计爬升")[1]==="12 m"&&fallback.find(x=>x[0]==="累计爬升")[2]==="legacy","legacy ascent not falsely labelled device");
 const decoded=api.fromDecoded({rows:[],session:{totalDistance:31970,avgPower:74,avgCadence:82,totalAscent:113,avgHeartRate:255,totalCalories:422,enhancedAvgSpeed:7}});
 test(decoded.power===74&&decoded.cadence===82&&decoded.ascent===113&&decoded.heartRate===null&&decoded.calories===422&&decoded.speed===7,"new FIT summary fields preserved");
 test(api.summaryCalories({cyclingRaw:{calories:0},cal:20}).value===0,"zero calories preserved");
 const before=JSON.stringify(activity);api.summaryFields(activity);test(before===JSON.stringify(activity),"source selection does not mutate historical record");
 test(api.summaryFields({type:"cycle",cyclingRaw:{...raw,power:74}}).filter(x=>x[0].includes("平均功率")).length===1,"one average power field");
 }
 // B04: narrow extrema, all sensor channels, bounded output, immutable source.
 {
 const points=Array.from({length:4604},(_,i)=>[i,i===137?386:i===311?-7:75]);
 const snapshot=JSON.stringify(points),sampled=api.extremaSeries(points);
 test(sampled.length<=380&&sampled[0][0]===0&&sampled.at(-1)[0]===4603,"chart budget and endpoints");
 test(sampled.some(p=>p[0]===137&&p[1]===386)&&sampled.some(p=>p[0]===311&&p[1]===-7),"isolated maximum and minimum retained");
 test(sampled.every((p,i)=>i===0||p[0]>=sampled[i-1][0]),"chronological extrema ordering");
 test(JSON.stringify(points)===snapshot,"sampling does not mutate observations");
 sampled[0][1]=999;test(points[0][1]===75,"sampling output independent");
 test(JSON.stringify(api.extremaSeries([[2,3],[0,0],[1,2],[3,null]]))===JSON.stringify([[0,0],[1,2],[2,3]]),"invalid data removed and unordered records sorted");
 const full={samples:Array.from({length:4604},(_,i)=>[i,i*7,i===137?10.0028:i===311?0:7,i===137?386:i===311?0:75,i===137?101:82,i===137?170:120,i===137?95:i===311?-5:20])};
 const activity={cyclingRaw:full,powerSeries:[[0,75],[1,340]],cadenceSeries:[[0,82],[1,100]],altitudeSeries:[[0,20],[1,50]],speedSeries:[[0,7],[1,9]],hrSeries:[[0,120],[1,150]]};
 for(const [key,max,min] of [["power",386,0],["speed",36.01008,0],["cadence",101,82],["heartRate",170,120],["elevation",95,-5]]){
  const d=api.metricChartSeries(activity,key);
  test(d.source==="raw"&&near(d.max,max)&&near(d.min,min)&&d.count===4604,"full raw range "+key);
  test(d.points.length<=380&&d.points.some(p=>near(p[1],max))&&d.points.some(p=>near(p[1],min)),"preserved chart extrema "+key);
 }
 const legacy=api.metricChartSeries({powerSeries:[[0,50],[1,340]]},"power");
 test(legacy.source==="legacy"&&legacy.max===340,"legacy range remains explicitly legacy");
 test(api.metricChartSeries({cyclingRaw:{samples:[[0,0,0,null],[1,10,10,null]]},powerSeries:[[0,1],[1,2]]},"power").points.length===0,"missing raw channel not filled from historical series");
 const veryLong=api.extremaSeries(Array.from({length:43201},(_,i)=>[i,i===10007?1000:1]));
 test(veryLong.length<=380&&veryLong.some(p=>p[1]===1000),"12-hour chart bounded and peak preserved");
 test(api.extremaSeries(Array.from({length:500},(_,i)=>[i,i%3]),20).length<=20,"custom budget respected");
 }
 // B05: breaks assigned before sampling, timer transitions and per-channel gaps.
 {
 const mk=(time,power=80,speed=7)=>[time,time*7,speed,power,80,120,20];
 const raw={samples:[mk(0),mk(1),mk(2),mk(20),mk(21)],events:[{t:0,action:"start"},{t:3,action:"stop"},{t:19,action:"start"}]};
 const paused=api.metricChartSeries({cyclingRaw:raw},"power");
 test(paused.runCount===2&&paused.points[2][2]!==paused.points[3][2],"pause without records breaks path");
 const recorded={samples:[mk(0),mk(1),mk(2,0,0),mk(3,0,0),mk(4),mk(5)],events:[{t:2,action:"stop"},{t:4,action:"start"}]};
 const actual=api.metricChartSeries({cyclingRaw:recorded},"speed");
 test(actual.runCount===3&&actual.points.filter(p=>p[1]===0).length===2,"observed pause zeros preserved in separate run");
 const stationary=api.metricChartSeries({cyclingRaw:{samples:recorded.samples}},"speed");
 test(stationary.runCount===1&&stationary.min===0,"recorded stationary speed is not a missing sample");
 const sensor={cyclingRaw:{samples:[mk(0),mk(1),mk(2,null),mk(3,0),mk(4)]}};
 const broken=api.metricChartSeries(sensor,"power");
 test(broken.runCount===2&&broken.count===4&&broken.points.some(p=>p[1]===0),"missing power breaks only power channel; zero retained");
 test(api.metricChartSeries(sensor,"speed").runCount===1,"power dropout does not break observed speed");
 test(api.metricChartSeries({cyclingRaw:{samples:[mk(0),mk(5),mk(10)]}},"power").runCount===1,"normal irregular intervals retained");
 test(api.metricChartSeries({cyclingRaw:{samples:[mk(0),mk(5),mk(16)]}},"power").runCount===2,"long raw gap disconnected without timer event");
 const eventsInside={cyclingRaw:{samples:[mk(0),mk(5),mk(6)],events:[{t:2,action:"stop"},{t:4,action:"start"}]}};
 test(api.metricChartSeries(eventsInside,"power").runCount===2,"stop and start between adjacent samples break path");
 const legacy=api.metricChartSeries({powerSeries:[[0,75],[15,80],[30,90],[45,70],[180,85],[195,80]]},"power");
 test(legacy.runCount===2&&legacy.gapThreshold===45&&legacy.source==="legacy","legacy gaps account for historical decimation");
 const large={cyclingRaw:{samples:Array.from({length:4604},(_,i)=>mk(i,i===137?386:i===2000?null:i===311?0:75))}};
 const sampled=api.metricChartSeries(large,"power");
 test(sampled.points.length<=380&&sampled.runCount===2&&sampled.shownRuns===2,"global budget across runs");
 test(sampled.points.some(p=>p[0]===1999)&&sampled.points.some(p=>p[0]===2001),"gap endpoints survive sampling");
 test(sampled.min===0&&sampled.max===386&&sampled.points.some(p=>p[1]===386),"global extremes survive gap sampling");
 const fragmented=api.metricChartSeries({cyclingRaw:{samples:Array.from({length:1600},(_,i)=>mk(i,i%2===0?i===136?386:75:null))}},"power");
 test(fragmented.points.length<=380&&fragmented.runCount===800&&fragmented.shownRuns<800,"fragmented chart stays bounded");
 test(fragmented.points.some(p=>p[1]===386)&&fragmented.points.every((p,i)=>i===0||p[2]!==fragmented.points[i-1][2]),"fragmented peak retained without false connections");
 const svg=api.metricChart(sensor,"power","POWER","W");
 test(svg.includes("记录间断处不连线")&&/d="M[^"]*M/.test(svg)&&!svg.includes("NaN"),"SVG contains distinct subpaths");
 const single=api.metricChart({cyclingRaw:{samples:[mk(0,null),mk(1,100),mk(2,null)]}},"power","POWER","W");
 test(single.includes("<circle")&&!single.includes("NaN"),"single observed sample rendered as dot");
 const stable=JSON.stringify(large);api.metricChart(large,"power","POWER","W");test(stable===JSON.stringify(large),"no mutation");
 }
 // B06: shared moving time, gaps and fallback.
 {
 const samples=Array.from({length:101},(_,i)=>[i,(i<=40?i:i<=60?40:i-20)*10,i>40&&i<60?0:10,i>40&&i<60?999:i===10?0:100,80,120,20]);
 const raw={samples,timer:80,elapsed:100,events:[{t:0,action:"start"},{t:40,action:"stop"},{t:60,action:"start"},{t:100,action:"stop"}]};
 const a={type:"cycle",cyclingRaw:raw};
 const move=api.metricChartSeries(a,"power","moving"),elapsed=api.metricChartSeries(a,"power","elapsed");
 test(move.axis==="moving"&&near(move.xMax,80)&&near(move.xMax,api.analyze(raw,5).overall.moving),"moving chart uses same moving duration");
 test(elapsed.axis==="elapsed"&&elapsed.xMax===100&&elapsed.elapsedMatches,"elapsed chart retains full recorded span");
 test(move.max===100&&elapsed.max===999&&move.min===0,"exclude paused power only from moving chart; coasting zero retained");
 const edge=move.points.filter(p=>p[0]===40);
 test(edge.length===2&&edge[0][2]!==edge[1][2],"compressed pause retains separate runs");
 for(const key of ["speed","cadence","heartRate","elevation"])test(api.metricChartSeries(a,key,"moving").xMax===move.xMax,"shared moving axis "+key);
 test(api.metricChart(a,"power","POWER","W").includes("移动时间 1:20"),"default UI moving axis");
 test(api.metricChart(a,"power","POWER","W","#123456","elapsed").includes("总耗时 1:40"),"elapsed UI labels known session duration");
 const stationary={...raw,events:[{t:0,action:"start"},{t:100,action:"stop"}],timer:100};
 test(api.metricChartSeries({cyclingRaw:stationary},"power","moving").xMax===80,"manual stationary time excluded");
 const dropout={...raw,samples:samples.map(x=>x[0]===20?[...x.slice(0,3),null,...x.slice(4)]:x)};
 const dr=api.metricChartSeries({cyclingRaw:dropout},"power","moving");
 const l=dr.points.find(p=>p[0]===19),r=dr.points.find(p=>p[0]===21);
 test(dr.runCount===move.runCount+1&&l&&r&&l[2]!==r[2],"moving sensor gap retained");
 test(api.metricChartSeries({cyclingRaw:dropout},"speed","moving").runCount===api.metricChartSeries(a,"speed","moving").runCount,"channel-specific dropout remains isolated");
 const legacy={type:"cycle",powerSeries:[[0,1],[30,3]]};
 test(api.metricChartSeries(legacy,"power","moving").axis==="elapsed"&&api.chartAxisControl(legacy).includes("disabled"),"legacy fallback without invented time axis");
 const conflict={...raw,timer:5};
 test(api.metricChartSeries({cyclingRaw:conflict},"power","moving").axis==="elapsed","timer conflict falls back");
 const extended={...raw,elapsed:120};
 test(api.metricChart({cyclingRaw:extended},"power","POWER","W","#123456","elapsed").includes("记录跨度 1:40"),"unknown activity edges not invented");
 const before=JSON.stringify(raw);api.metricChartSeries(a,"power","elapsed");api.metricChartSeries(a,"power","moving");test(before===JSON.stringify(raw),"axis switch read-only");
 test(api.chartAxisControl(a).includes('aria-pressed="true"')&&api.chartAxisControl(a).includes("移动时间"),"one shared axis control");
 api.clearActivityStream();
 }
 // B07: grade uses continuous valid distance windows and no fabricated slope.
 {
 const route=(n,alt,step=10)=>({samples:Array.from({length:n+1},(_,i)=>[i,i*step,step,100,80,120,alt(i)]),timer:n,events:[{t:0,action:"start"},{t:n,action:"stop"}]});
 const up=route(100,i=>20+i*.5),down=route(100,i=>20-i*.8);
 test(api.gradeSeries(up).length===10&&api.gradeSeries(up).every(p=>near(p[1],5)),"linear uphill preserved");
 test(api.gradeSeries(down).length===10&&api.gradeSeries(down).every(p=>near(p[1],-8)),"signed downhill preserved");
 const flat=route(100,i=>20+(i===42?30:0));
 test(api.gradeSeries(flat).every(p=>p[1]===0),"isolated altitude spike removed");
 const missing=route(100,i=>i===45?null:20);
 const gaps=api.gradeData(missing);
 test(gaps.points[4][1]===null&&gaps.points[3][1]===0&&gaps.points[5][1]===0,"missing altitude window blank not zero");
 const pause={samples:Array.from({length:121},(_,i)=>[i,(i<=50?i:i<=70?50:i-20)*10,i>50&&i<70?0:10,100,80,120,i<60?20:70]),timer:100,events:[{t:0,action:"start"},{t:50,action:"stop"},{t:70,action:"start"},{t:120,action:"stop"}]};
 const paused=api.gradeData(pause);
 test(near(paused.total,1)&&paused.points.every(p=>p[1]===0)&&paused.points[4][2]!==paused.points[5][2],"pause altitude offset not counted; runs remain separate");
 const html=api.gradeChart({cyclingRaw:pause});
 test(html.includes("100 m 距离窗口")&&html.includes("0%")&&/d="M[^"]*M/.test(html),"grade ticks and separate SVG subpaths");
 const sp=route(100,i=>20+i*.5);sp.samples=sp.samples.filter(x=>x[0]!==45&&x[0]!==46&&x[0]!==47&&x[0]!==48&&x[0]!==49);
 test(api.gradeData(sp).points[4][1]===null,"greater-than-50m gap not bridged");
 const noAlt=route(100,()=>null);
 test(api.gradeSeries(noAlt).length===10&&api.gradeSeries(noAlt).every(p=>p[1]===null)&&api.gradeChart({cyclingRaw:noAlt})==="","no altitude no grade chart");
 const short=route(5,i=>i);
 test(api.gradeSeries(short).length===0,"less than full window no invented grade");
 const single=api.gradeChart({cyclingRaw:route(10,i=>i*.4)});
 test(single.includes("<circle")&&single.includes("范围 4.0%–4.0%")&&single.includes(">0%</text>")&&!single.includes("NaN"),"single valid window dot and ticks");
 const long=api.gradeData(route(20000,i=>i*.5));
 test(long.points.length===500&&long.window===400&&long.points.every(p=>near(p[1],5)),"long ride bounded adaptive distance window");
 const conflict={...up,timer:2};test(api.gradeSeries(conflict).length===0,"timer conflict no grade");
 const snapshot=JSON.stringify(up);api.gradeChart({cyclingRaw:up});test(snapshot===JSON.stringify(up),"grade read-only");
 }
 // C02-B1: display cache stays bounded to the viewed raw record.
 {
 const raw={samples:Array.from({length:1001},(_,i)=>[i,i*7,7,i===77?386:i%30,80,120,20+Math.sin(i/40)]),timer:1000,elapsed:1000,distance:7000,events:[{t:0,action:"start"},{t:1000,action:"stop"}]};
 const a={type:"cycle",cyclingRaw:raw};
 api.clearActivityStream();
 const initial=api.metricChart(a,"power","P","W","#888","moving");
 test(initial.includes("386 W"),"cached chart retains peak");
 const firstElapsed=api.metricChart(a,"power","P","W","#888","elapsed");
 test(api.metricChart(a,"power","P","W","#888","moving")===initial&&api.metricChart(a,"power","P","W","#888","elapsed")===firstElapsed,"cached axes repeat exactly");
 const external=api.metricChartSeries(a,"power","moving");external.points[0][1]=5000;
 test(api.metricChart(a,"power","P","W","#888","moving")===initial,"public chart series does not expose display cache");
 const grade=api.gradeChart(a);const outside=api.gradeData(raw);outside.points[0][1]=5000;
 test(api.gradeChart(a)===grade,"public grade does not expose display cache");
 raw.samples=raw.samples.map((r,i)=>i===77?[...r.slice(0,3),420,...r.slice(4)]:r);
 const updated=api.metricChart(a,"power","P","W","#888","moving");
 test(updated!==initial&&updated.includes("420 W"),"sample array replacement invalidates display cache");
 const other={type:"cycle",cyclingRaw:{...raw,samples:raw.samples.map(r=>[...r.slice(0,3),70,...r.slice(4)])}};
 test(api.metricChart(other,"power","P","W","#888","moving").includes("70–70 W"),"switch activity does not reuse previous display");
 api.clearActivityStream();test(api.metricChart(a,"power","P","W","#888","moving")===updated,"clear then recompute exactly");
 const before=JSON.stringify(raw);api.gradeChart(a);api.metricChart(a,"power","P","W","#888","elapsed");test(JSON.stringify(raw)===before,"display cache read-only");
 api.clearActivityStream();
 }
 // C02-B2: direct moving projection and on-demand grade medians.
 {
 const raw={samples:Array.from({length:1201},(_,i)=>[i,(i<=400?i:i<=450?400:i-50)*10,i>400&&i<450?0:10,i===123?386:i===230?null:100,80,120,i<425?20+i*.5:45+(i-450)*.5]),timer:1150,elapsed:1200,events:[{t:0,action:"start"},{t:400,action:"stop"},{t:450,action:"start"},{t:1200,action:"stop"}]};
 const a={type:"cycle",cyclingRaw:raw};
 const moving=api.metricChartSeries(a,"power","moving"),elapsed=api.metricChartSeries(a,"power","elapsed");
 test(moving.xMax===1150&&elapsed.xMax===1200,"direct projection shared durations");
 test(moving.max===386&&elapsed.max===386,"direct projection preserves peak");
 test(moving.runCount>=3&&moving.points.some(p=>p[0]===229)&&moving.points.some(p=>p[0]===231),"direct projection sensor boundary");
 const grade=api.gradeData(raw);
 test(grade.points.length===115&&grade.points.every(p=>near(p[1],5)),"on-demand medians preserve slope across pause offset");
 test(grade.points[39][2]!==grade.points[40][2],"grade runs remain separate");
 const reversed={...raw,samples:[...raw.samples].reverse()};
 test(JSON.stringify(api.metricChartSeries({cyclingRaw:reversed},"power","moving"))===JSON.stringify(moving),"unordered samples yield same chart");
 const short={samples:[[0,0,10,100,80,120,1],[10,100,10,100,80,120,6]],timer:10,events:[{t:0,action:"start"},{t:10,action:"stop"}]};
 test(api.gradeSeries(short).every(p=>p[1]===null),"spatial gap remains unavailable");
 api.clearActivityStream();
 }
 return count;
})(api);console.log(count+' cycling assertions passed');

/* MOTION. v1.4.12-rc.15 — scoped, allowlisted app-shell cache. */
const PREFIX='motion-shell:'+self.registration.scope+':';
const CACHE=PREFIX+'v1-4-12-rc15';
const FILES=['./','./index.html','./styles.css','./theme.css','./v14.css?v=1440','./v141.css','./pace-format.js?v=1440','./v14.js?v=1412rc15','./v141.js?v=1412rc15','./diagnostics.js?v=1412rc15','./runtime.js?v=1412rc15','./app.js?v=1412rc15','./strength-core.js?v=20261123-leftcheck-v2','./strength-core.css?v=20261123-leftcheck-v2','./performance.css?v=1460','./performance.js?v=1412rc15','./cycling-analytics.js?v=1412rc15','./peach-glow.css?v=20261111','./peach-glow-glass.css?v=20261123-sports2','./sport-icons/run.png','./sport-icons/cycle.png','./sport-icons/strength.png','./sport-icons/tennis.png','./manifest.webmanifest','./icon.svg','./apple-touch-icon.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
// Installed shell assets are served locally; navigation checks the network
// with a bounded wait when a cached shell is available. No private API traffic.
async function shellResponse(request,isNavigation){
 const cache=await caches.open(CACHE),hit=await cache.match(request);
 if(!isNavigation&&hit)return hit;
 if(isNavigation&&hit){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),1500);
  try{const response=await fetch(request,{signal:controller.signal});return response.ok?response:hit}
  catch(_){return hit}finally{clearTimeout(timer)}
 }
 try{return await fetch(request)}catch(_){return hit||Response.error()}
}
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==self.location.origin||!FILES.some(file=>new URL(file,self.registration.scope).href===url.href))return;
 event.respondWith(shellResponse(event.request,event.request.mode==='navigate'));
});

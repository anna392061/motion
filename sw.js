/* MOTION. v1.4.12 dev.02f — scoped, allowlisted app-shell cache. */
const PREFIX='motion-shell:'+self.registration.scope+':';
const CACHE=PREFIX+'v1-4-12-dev02f';
const FILES=['./','./index.html','./styles.css','./theme.css','./v14.css?v=1440','./v141.css','./pace-format.js?v=1440','./v14.js?v=14120f','./v141.js?v=14120f','./runtime.js?v=14120f','./app.js?v=14120f','./strength-core.js?v=20261123-leftcheck-v2','./strength-core.css?v=20261123-leftcheck-v2','./performance.css?v=1460','./performance.js?v=1470','./cycling-analytics.js?v=14120f','./peach-glow.css?v=20261111','./peach-glow-glass.css?v=20261123-sports2','./sport-icons/run.png','./sport-icons/cycle.png','./sport-icons/strength.png','./sport-icons/tennis.png','./manifest.webmanifest','./icon.svg','./apple-touch-icon.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==self.location.origin||!FILES.some(file=>new URL(file,self.registration.scope).href===url.href))return;
 event.respondWith(fetch(event.request).then(response=>{
   if(response.ok&&FILES.some(file=>new URL(file,self.registration.scope).href===event.request.url)){
     const clone=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,clone)).catch(()=>{});
   }
   return response;
 }).catch(()=>caches.open(CACHE).then(cache=>cache.match(event.request)).then(hit=>hit||Response.error())));
});

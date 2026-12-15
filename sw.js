const C='keeply-1.0';
const SHELL=['./','index.html','style.css','app.js','render.js','ai.js','mediabunny.min.mjs','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))));self.skipWaiting();});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('keeply-')&&n!==C).map(n=>caches.delete(n)))).then(()=>clients.claim())));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.pathname.endsWith('version.json'))return;
  const lib=['cdn.jsdelivr.net','storage.googleapis.com'].includes(u.hostname);
  if(u.origin!==location.origin&&!lib)return;
  e.respondWith(caches.match(e.request,{ignoreSearch:!lib}).then(hit=>hit||fetch(e.request).then(res=>{
    if(res.ok){const copy=res.clone();caches.open(C).then(c=>c.put(e.request,copy));}return res;})));
});

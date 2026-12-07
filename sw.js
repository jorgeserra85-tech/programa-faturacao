// Caixa Cozinha do Ave — permite instalar a app e abrir sem internet.
// Vai sempre buscar a versão mais recente quando há internet; a cópia guardada só é usada sem ligação.
const CACHE='cx-caixa-v116';
const BASE=['./','./index.html','./ponte.js','./firebase-ponte.js','./firebase-config.js','./manifest.webmanifest','./caixa-icone-192.png','./caixa-icone-512.png','./logo-v3-claro.png','./logo-v3-escuro.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(BASE)).catch(()=>{}))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('cx-caixa-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url);if(u.origin!==location.origin)return; // Firebase e outros: direto à internet
  e.respondWith(fetch(r.url,{cache:'no-cache',credentials:'same-origin'}).then(res=>{
    if(res.ok){const cp=res.clone();caches.open(CACHE).then(c=>c.put(r.mode==='navigate'?'./index.html':r,cp))}
    return res}).catch(()=>caches.match(r).then(m=>m||(r.mode==='navigate'?caches.match('./index.html'):undefined))));
});

const CACHE='estoque-casa-shell-v11';
const SHELL=['./','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 const responses=await Promise.all(SHELL.map(path=>fetch(new URL(path,self.registration.scope),{cache:'reload',credentials:'same-origin'})));
 if(responses.some(r=>!r.ok||r.redirected))throw Error('Application shell unavailable');
 await Promise.all(responses.map((r,i)=>cache.put(new URL(SHELL[i],self.registration.scope),r)));
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('estoque-casa-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin)return;
 if(req.mode==='navigate'&&['/','/index.html'].map(p=>new URL('.'+p,self.registration.scope).pathname).includes(url.pathname)){
   event.respondWith(fetch(req).catch(()=>caches.match(new URL('./',self.registration.scope))));return;
 }
 if(SHELL.slice(1).some(path=>new URL(path,self.registration.scope).href===url.href))event.respondWith(caches.match(req).then(response=>response||fetch(req)));
});

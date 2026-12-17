const SHELL_CACHE='aj-tv-shell-v3';
const DATA_CACHE='aj-tv-data-v3';
const SHELL_URLS=['/','/manifest.webmanifest'];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(SHELL_CACHE).then(cache=>cache.addAll(SHELL_URLS)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>![SHELL_CACHE,DATA_CACHE].includes(key)).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin)return;
  if(request.mode==='navigate'){
    event.respondWith(fetch(request).then(response=>{
      if(response.ok){const copy=response.clone();caches.open(SHELL_CACHE).then(cache=>cache.put('/',copy));}
      return response;
    }).catch(async()=>await caches.match(request)||await caches.match('/')));
    return;
  }
  if(url.pathname.endsWith('.json')){
    event.respondWith(caches.open(DATA_CACHE).then(async cache=>{
      const cached=await cache.match(request);
      const network=fetch(request).then(response=>{if(response.ok)cache.put(request,response.clone());return response}).catch(()=>null);
      return cached||await network||Response.error();
    }));
    return;
  }
  event.respondWith(caches.match(request).then(cached=>{
    if(cached)return cached;
    return fetch(request).then(response=>{
      if(response.ok&&response.type==='basic')caches.open(SHELL_CACHE).then(cache=>cache.put(request,response.clone()));
      return response;
    });
  }));
});
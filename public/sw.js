const SHELL_CACHE='aj-tv-shell-v6';
const DATA_CACHE='aj-tv-data-v5';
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
  // API responses must always come from the live server, never the offline shell cache.
  if(url.pathname.startsWith('/api/')){event.respondWith(fetch(request,{cache:'no-store'}));return;}
  if(request.mode==='navigate'){
    event.respondWith(fetch(request,{cache:'no-store'}).then(response=>{
      if(response.ok){const copy=response.clone();caches.open(SHELL_CACHE).then(cache=>cache.put('/',copy));}
      return response;
    }).catch(async()=>await caches.match(request)||await caches.match('/')));
    return;
  }
  if(url.pathname.endsWith('.json')){
    event.respondWith(fetch(request,{cache:'no-store'}).then(response=>response).catch(async()=>await caches.match(request)||Response.error()));
    return;
  }
  event.respondWith(caches.match(request).then(cached=>{
    if(cached)return cached;
    return fetch(request).then(response=>{
      if(response.ok&&response.type==='basic'&&(/\\.(?:js|css|woff2?|png|jpe?g|svg|webp|ico)$/i.test(url.pathname)))caches.open(SHELL_CACHE).then(cache=>cache.put(request,response.clone()));
      return response;
    });
  }));
});
self.addEventListener('push',event=>{
 let data={title:'AJ TV update',body:'New content is available.',url:'/'};
 try{if(event.data)data={...data,...event.data.json()}}catch{}
 event.waitUntil(self.registration.showNotification(data.title||'AJ TV update',{body:data.body||'New content is available.',icon:data.icon||'/icons/aj-tv-radio.png',badge:data.badge||'/icons/aj-tv-radio.png',data:{url:data.url||data.target_url||'/',content_id:data.content_id||'',content_type:data.content_type||''},vibrate:[100,50,100]}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();const data=event.notification.data||{};const target=new URL(data.content_id?'/?aj-open-content='+encodeURIComponent(data.content_id)+'&type='+encodeURIComponent(data.content_type||'movie'):(data.url||'/'),self.location.origin).href;
 event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{for(const client of list){if(new URL(client.url).origin===self.location.origin){client.navigate(target);return client.focus()}}return clients.openWindow(target)}));
});


import './style.css';

import Hls from 'hls.js';
import { createClient } from '@supabase/supabase-js';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { PushNotifications } from '@capacitor/push-notifications';
import { Browser } from '@capacitor/browser';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { FileTransfer } from '@capacitor/file-transfer';
import { FileOpener } from '@capawesome-team/capacitor-file-opener';
import { initializeAds, syncBannerAds, handleAppForeground } from './ads.js';
import { iptvPage, bindIptv, closeIptv } from './iptv.js';
import { professionalHome } from './home.js';
const AJDownload=registerPlugin('AJDownload');
const AJSettings=registerPlugin('AJSettings');
const API='https://de1.api.radio-browser.info/json';
const serverUrl=path=>'https://radio.asabajumah.top'+path;
async function fetchApi(path,options){return fetch(serverUrl(path),options)}

const S={page:sessionStorage.getItem('aj-tv-page')||'home',notifications:[],notificationUnread:0,country:'Worldwide',genre:'',search:'',stations:[],countries:[],tags:[],tv:[],movies:[],series:[],episodes:[],movieWatermark:null,seriesActive:null,trending:[],trendingIndex:0,tvCat:'All',tvCountry:'All',tvSearch:'',tvLimit:80,tvWorldLoaded:false,tvWorldLoading:false,tvWorldError:null,tvActive:null,tvHls:null,tvQuality:'auto',fav:new Set(JSON.parse(localStorage.getItem('aj-fav')||'[]')),current:null,playing:false,theme:localStorage.getItem('aj-theme')||'dark',prompt:null,searchOpen:false,globalSearch:'',searchStations:[],searchType:'all',profile:null,profileLoading:false,profilePlan:'one_month',deviceStatus:null,paymentWatchTx:null};
function randomChannels(items,count){const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a.slice(0,count)}
function refreshChannelPicks(){S.homePicks=randomChannels(S.tv,12);S.homeVisibleCount=1;const filtered=S.tv.filter(c=>(S.tvCat==='All'||c.category===S.tvCat)&&(S.tvCountry==='All'||c.country===S.tvCountry)&&(!S.tvSearch||cleanChannelName(c.name).toLowerCase().includes(S.tvSearch.toLowerCase())));S.tvTotal=filtered.length;S.tvPicks=filtered.slice(0,S.tvLimit);}
function refreshHomeDiscovery(){S.homeTvPicks=randomChannels((S.tv||[]).filter(x=>x&&x.name&&(x.streamUrl||x.embedUrl)),12);S.homeRadioPicks=randomChannels((S.stations||[]).filter(x=>x&&x.name&&x.url_resolved),12);S.homeDiscoveryUpdatedAt=Date.now();}
function dismissBootSplash(){
 if(window.__ajSplashDismissScheduled)return;
 window.__ajSplashDismissScheduled=true;
 const splash=document.querySelector('.boot-splash');
 if(!splash)return;
 const started=Number(window.__ajSplashStartedAt)||Date.now();
 const remaining=Math.max(0,5000-(Date.now()-started));
 setTimeout(()=>{
  const current=document.querySelector('.boot-splash');
  if(!current)return;
  current.classList.add('is-hidden');
  setTimeout(()=>current.remove(),400);
 },remaining);
}
const audio=new Audio();audio.preload='none';const $=s=>document.querySelector(s);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const AJ_APP_LOGO='/icons/aj-tv-radio.png';
function seoSlug(value){return String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'content'}
function setContentSeoRoute(item,type){if(!item||Capacitor.isNativePlatform())return;const title=String(item.title||item.name||'AJ TV').trim();const vj=String(item.vj_name||item.vjName||'').trim();const displayTitle=type==='movies'&&vj?title+' by VJ '+vj:title;const movieSlug=seoSlug(title).split('-').map(part=>part.charAt(0).toUpperCase()+part.slice(1)).join('-');const path=type==='movies'?'/'+movieSlug:type==='series-episode'?'/series/'+seoSlug(item.series_title||item.seriesTitle||item.country||'series')+'/episode-'+Number(item.episode_number||item.episodeNumber||1)+'/'+encodeURIComponent(String(item.episode_id||item.id||'')):'/'+type+'/'+seoSlug(title)+'/';try{history.pushState({ajContentRoute:true},'',path)}catch{}document.title=displayTitle+' | AJ TV';let description=String(item.description||('Watch '+displayTitle+' on AJ TV.')).replace(/\s+/g,' ').slice(0,300);let meta=document.querySelector('meta[name="description"]');if(meta)meta.content=description;else{meta=document.createElement('meta');meta.name='description';meta.content=description;document.head.append(meta)}let canonical=document.querySelector('link[rel="canonical"]');if(!canonical){canonical=document.createElement('link');canonical.rel='canonical';document.head.append(canonical)}canonical.href=location.origin+path}
function resetContentSeoRoute(){if(Capacitor.isNativePlatform())return;try{history.pushState({},'', '/')}catch{}document.title='AJ TV | Radio, TV, Movies and Series';const canonical=document.querySelector('link[rel="canonical"]');if(canonical)canonical.href=location.origin+'/'}

function imageCandidate(item,keys){
 for(const key of keys){const value=String(item?.[key]||'').trim();if(!value)continue;try{const url=new URL(value,location.origin);if(url.protocol==='https:'||url.protocol==='http:')return url.href}catch{}}
 return '';
}
function officialSiteIcon(item){
 const site=imageCandidate(item,['homepage','website','official_website','site_url']);
 if(!site)return '';
 try{return 'https://www.google.com/s2/favicons?domain_url='+encodeURIComponent(new URL(site).origin)+'&sz=128'}catch{return ''}
}
function logo(item){return imageCandidate(item,['logo_url','logoUrl','tvg_logo','tvg-logo','logo','icon_url','iconUrl','thumbnail','thumbnail_url','image_url','image','favicon'])||officialSiteIcon(item)||AJ_APP_LOGO}
function poster(item){return imageCandidate(item,['poster_url','posterUrl','cover_url','coverUrl','image_url','image','logo_url','logoUrl','backdrop_url','thumbnail','thumbnail_url','favicon'])||officialSiteIcon(item)||AJ_APP_LOGO}
function directDownloadUrl(item){const url=String(item?.download_url||item?.downloadUrl||item?.video_url||item?.streamUrl||'').trim();return /\.m3u8(?:$|[?#])|iframe\.mediadelivery\.net\/embed\//i.test(url)?'':url}
const svg=(p)=>`<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const I={movies:svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m10 9 5 3-5 3z"/>'),home:svg('<path d="m3 10 9-7 9 7v10H4V10M9 21v-7h6v7"/>'),radio:svg('<circle cx="12" cy="12" r="2"/><path d="M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M2 2a14 14 0 0 0 0 20M22 2a14 14 0 0 1 0 20"/>'),tv:svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m8 2 4 3 4-3"/>'),heart:svg('<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>'),search:svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'),sun:svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4"/>'),moon:svg('<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z"/>'),play:svg('<path d="m8 5 12 7-12 7z" fill="currentColor" stroke="none"/>'),pause:svg('<path d="M7 5h4v14H7zm7 0h4v14h-4z" fill="currentColor" stroke="none"/>'),download:svg('<path d="M21 15v4H3v-4m4-5 5 5 5-5m-5 5V3"/>'),series:svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4m-4 6h4m10-6h4m-4 6h4"/>'),premium:svg('<path d="m12 2 3 6 7 1-5 5 1 8-6-3-6 3 1-8-5-5 7-1 3-6Z"/>'),user:svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>')};
async function api(path){let r=await fetch(API+path);if(!r.ok)throw Error(r.status);return r.json()}
const AJ_DB='aj-tv-offline-v1';
function offlineDB(){return new Promise((resolve,reject)=>{if(!('indexedDB'in window))return reject(Error('IndexedDB unavailable'));const q=indexedDB.open(AJ_DB,1);q.onupgradeneeded=()=>{if(!q.result.objectStoreNames.contains('data'))q.result.createObjectStore('data')};q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)})}
async function saveOffline(key,value){try{const db=await offlineDB();await new Promise((resolve,reject)=>{const tx=db.transaction('data','readwrite');tx.objectStore('data').put(value,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});db.close()}catch{}}
async function readOffline(key){try{const db=await offlineDB();const value=await new Promise((resolve,reject)=>{const q=db.transaction('data','readonly').objectStore('data').get(key);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();return value}catch{return null}}
let supabaseAuthClient=null;
async function getSupabaseAuthClient(){if(supabaseAuthClient)return supabaseAuthClient;const cfg=await loadSupabaseConfig();if(!cfg.url||!cfg.anonKey)throw Error('Account service is not configured.');supabaseAuthClient=createClient(cfg.url,cfg.anonKey,{auth:{persistSession:true,autoRefreshToken:false,detectSessionInUrl:!Capacitor.isNativePlatform(),flowType:'pkce'}});return supabaseAuthClient}
async function restoreOAuthSession(){try{const client=await getSupabaseAuthClient();const {data,error}=await client.auth.getSession();if(error)throw error;if(data?.session?.access_token){saveAuthSession(data.session,true);return true}return false}catch(error){const detail=String(error?.message||'');if(detail)console.warn('AJ TV OAuth callback:',detail);return false}}
async function loadNotifications(){const token=await refreshAuthSession();if(!token){S.notifications=[];S.notificationUnread=0;return}try{const r=await fetchApi('/api/notifications',{headers:{Authorization:'Bearer '+token},cache:'no-store'});if(!r.ok)throw Error();const d=await r.json();S.notifications=d.notifications||[];S.notificationUnread=Number(d.unread||0)}catch{S.notifications=[];S.notificationUnread=0}}
async function markAllNotificationsRead(){const token=await refreshAuthSession();if(!token)return;try{await fetchApi('/api/notifications',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'read-all'})});await loadNotifications()}catch{}}
async function markNotificationRead(id){const token=await refreshAuthSession();if(!token)return notice('Sign in to view notifications.');try{const r=await fetchApi('/api/notifications',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'read',id})});if(!r.ok)throw Error();await loadNotifications();render()}catch{notice('Could not update notification.')}}
async function requestMovie(title,year,notes){const token=await refreshAuthSession();if(!token){S.page='profile';render();notice('Please sign in before requesting a movie.');return}try{const r=await fetchApi('/api/notifications',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'request-movie',title,year,notes})});const d=await r.json();if(!r.ok)throw Error(d.error||'Could not submit movie request');await loadNotifications();render();notice('Movie request submitted. Check your notifications.')}catch(e){notice(e.message||'Could not submit request.')}}
async function loadMovies(){
 const cached=await readOffline('managed-movies');
 if(Array.isArray(cached)){S.movies=cached.filter(x=>(x.content_type||'movie')==='movie');S.series=cached.filter(x=>x.content_type==='series');S.episodes=cached.filter(x=>x.content_type==='episode')}
 let lastError=null;
 for(let attempt=0;attempt<3;attempt++){
  try{
   const response=await fetchApi('/api/catalog?type=movies&_='+Date.now(),{cache:'no-store',headers:{Accept:'application/json'}});
   if(!response.ok)throw Error('Movie catalogue returned HTTP '+response.status);
   const data=await response.json();
   if(!data||!Array.isArray(data.movies))throw Error('Movie catalogue response is invalid.');
   const rows=data.movies;S.movieWatermark=data.movieWatermark||null;
   S.movies=rows.filter(x=>(x.content_type||'movie')==='movie');
   S.series=rows.filter(x=>x.content_type==='series');
   S.episodes=rows.filter(x=>x.content_type==='episode');
   await saveOffline('managed-movies',rows);
   S.catalogErrors={...(S.catalogErrors||{}),movies:null};
   return S.movies;
  }catch(error){lastError=error;if(attempt<2)await new Promise(resolve=>setTimeout(resolve,350*(attempt+1)))}
 }
 S.catalogErrors={...(S.catalogErrors||{}),movies:String(lastError?.message||'Movie catalogue unavailable')};
 return S.movies||[];
}
async function loadTrending(){try{const r=await fetchApi('/api/trending',{cache:'no-store'});if(!r.ok)throw Error('Trending unavailable');const d=await r.json();S.trending=Array.isArray(d.items)?d.items:[]}catch{S.trending=[]}S.trendingIndex=0;}
async function checkForAppUpdate(){
 if(!Capacitor.isNativePlatform())return;
 const platform=Capacitor.getPlatform();
 try{
  const info=await App.getInfo();
  if(platform==='ios'){
   const response=await fetchApi('/api/ios-app-update',{cache:'no-store',headers:{Accept:'application/json'}});
   if(!response.ok)return;
   const release=await response.json();
   const latestBuild=Number(release.latest_build||0),installedBuild=Number.parseInt(String(info.build||'0'),10)||0;
   if(!release.available||!release.update_url||!latestBuild||latestBuild<=installedBuild||document.getElementById('aj-app-update'))return;
   const overlay=document.createElement('div');overlay.id='aj-app-update';overlay.className='aj-update-overlay';
   overlay.innerHTML='<section class="aj-update-card" role="dialog" aria-modal="true" aria-labelledby="aj-update-title"><div class="aj-update-mark">AJ</div><span class="eyebrow">AJ TV UPDATE</span><h2 id="aj-update-title">AJ TV update available</h2><p>A newer iPhone version is ready. Continue to the official AJ TV iPhone update page.</p><div class="aj-update-versions"><span>Installed: '+esc(info.version||'Current')+'</span><span>Latest: '+esc(release.version||'Latest')+'</span></div><button type="button" class="profile-primary aj-update-action" id="aj-ios-update-now">Continue to update</button><button type="button" class="aj-update-later" id="aj-ios-update-later">Update later</button></section>';
   document.body.append(overlay);
   overlay.querySelector('#aj-ios-update-now').onclick=async()=>{const button=overlay.querySelector('#aj-ios-update-now');button.disabled=true;button.textContent='Opening update page…';const destination=release.update_page||'https://radio.asabajumah.top/download/iphone';try{await Browser.open({url:destination})}catch{window.open(destination,'_blank','noopener')}button.disabled=false;button.textContent='Continue to update'};
   overlay.querySelector('#aj-ios-update-later').onclick=()=>overlay.remove();
   return;
  }
  if(platform!=='android')return;
  // Bypass intermediary caches so a newly published GitHub release is detected promptly.
  const response=await fetchApi('/api/app-update?check='+Date.now(),{cache:'no-store',headers:{Accept:'application/json','Cache-Control':'no-cache'}});
  if(!response.ok)return;
  const release=await response.json();
  const match=String(release.tag_name||'').match(/^aj-tv-build-(\d+)$/i);
  const latestCode=Number(release.build_code||match?.[1]||0);
  const installedCode=Number.parseInt(String(info.build||'0'),10)||0;
  if(!latestCode||latestCode<=installedCode||document.getElementById('aj-app-update'))return;
  const assets=Array.isArray(release.assets)?release.assets:[];
  const apk=assets.find(x=>/\.apk(?:$|[?#])/i.test(String(x.name||x.browser_download_url||''))||String(x.content_type||'').toLowerCase().includes('android.package-archive'));
  const downloadPage=release.update_page||release.html_url||'https://radio.asabajumah.top/download/ajtvapp';
  const downloadUrl=apk?(/^https?:\/\//i.test(String(release.download_url||''))?release.download_url:(apk.browser_download_url||serverUrl('/api/app-update?download=1'))):'';
  const overlay=document.createElement('div');overlay.id='aj-app-update';overlay.className='aj-update-overlay';
  overlay.innerHTML='<section class="aj-update-card" role="dialog" aria-modal="true" aria-labelledby="aj-update-title"><div class="aj-update-mark">AJ</div><span class="eyebrow">OFFICIAL AJ TV UPDATE</span><h2 id="aj-update-title">AJ TV update available</h2><p>A newer AJ TV version is ready. Update now to get the latest fixes and improvements.</p><div class="aj-update-versions"><span>Installed: '+esc(info.version||'Current')+'</span><span>Latest: '+esc(release.version||release.name||release.tag_name||'Latest')+'</span></div><div id="aj-update-progress-wrap" hidden style="margin:16px 0;text-align:left"><div style="display:flex;justify-content:space-between;gap:12px;font-size:13px;margin-bottom:8px"><b id="aj-update-stage">Preparing download…</b><b id="aj-update-percent">0%</b></div><div style="height:9px;background:#ffffff25;border-radius:20px;overflow:hidden"><div id="aj-update-progress" style="height:100%;width:0%;background:#35c879;border-radius:20px;transition:width .15s"></div></div><p id="aj-update-detail" style="font-size:12px;opacity:.75;margin:7px 0 0">Please keep AJ TV open.</p></div><button type="button" class="profile-primary aj-update-action" id="aj-update-now">Update Now</button><button type="button" class="profile-primary aj-update-action" id="aj-update-store">Update from App Store</button><button type="button" class="aj-update-later" id="aj-update-later">Update later</button></section>';
  document.body.append(overlay);
  overlay.querySelector('#aj-update-now').onclick=async()=>{
   const button=overlay.querySelector('#aj-update-now');
   if(!downloadUrl){button.disabled=true;button.textContent='Opening download page…';try{await Browser.open({url:downloadPage})}catch{window.open(downloadPage,'_blank','noopener')}button.disabled=false;button.textContent='Open Download Page';return;}
   const wrap=overlay.querySelector('#aj-update-progress-wrap'),stage=overlay.querySelector('#aj-update-stage'),percent=overlay.querySelector('#aj-update-percent'),bar=overlay.querySelector('#aj-update-progress'),detail=overlay.querySelector('#aj-update-detail');
   button.disabled=true;button.textContent='Downloading…';wrap.hidden=false;
   let listener=null;
   try{
    const target=await Filesystem.getUri({directory:Directory.Cache,path:'aj-tv-update.apk'});
    listener=await FileTransfer.addListener('progress',event=>{const total=Number(event.total||0),done=Number(event.bytes||0);if(total>0){const value=Math.max(0,Math.min(100,Math.round(done/total*100)));percent.textContent=value+'%';bar.style.width=value+'%';stage.textContent='Downloading update';detail.textContent=(done/1048576).toFixed(1)+' MB of '+(total/1048576).toFixed(1)+' MB';}});
    await FileTransfer.downloadFile({url:downloadUrl,path:target.uri,progress:true});
    percent.textContent='100%';bar.style.width='100%';stage.textContent='Download complete';detail.textContent='Preparing Android package installer…';
    button.textContent='Opening installer…';stage.textContent='Installing update';percent.textContent='';bar.style.width='100%';bar.style.animation='ajUpdatePulse 1s ease-in-out infinite alternate';detail.textContent='Android will ask you to confirm installation.';
    await FileOpener.openFile({path:target.uri,mimeType:'application/vnd.android.package-archive'});
    button.textContent='Complete installation in Android';detail.textContent='Follow the Android installer to finish.';
   }catch(error){console.warn('AJ TV in-app APK update:',error);button.disabled=false;button.textContent='Retry Update';stage.textContent='Download or install failed';percent.textContent='';detail.textContent='Check permission to install unknown apps, then retry.';notice('Could not start the Android installer. Check that AJ TV is allowed to install updates from this source, then try again.');}
   finally{try{await listener?.remove()}catch{}}
  };
  overlay.querySelector('#aj-update-store').onclick=async()=>{const button=overlay.querySelector('#aj-update-store');button.disabled=true;button.textContent='Opening download page…';const destination='https://radio.asabajumah.top/download/ajtvapp';try{await Browser.open({url:destination})}catch{window.open(destination,'_blank','noopener')}button.disabled=false;button.textContent='Update from App Store'};
  overlay.querySelector('#aj-update-later').onclick=()=>overlay.remove();
 }catch(error){console.warn('AJ TV update check:',error)}
}

let nativeBackListenerReady=false;
let nativePageHistory=[];
let lastRenderedPage=S.page;
let restoringNativePage=false;
function goBackInApp(){
 if(S.tvActive){closeTV();return}
 if(S.seriesActive){S.seriesActive=null;render();return}
 if(S.page==='iptv'){closeIptv();S.page=nativePageHistory.pop()||'tv';restoringNativePage=true;render();return}
 const previous=nativePageHistory.pop();
 if(previous){S.page=previous;restoringNativePage=true;sessionStorage.setItem('aj-tv-page',S.page);render();return}
 if(S.page!=='home'){S.page='home';restoringNativePage=true;sessionStorage.setItem('aj-tv-page','home');render();return}
 if(Capacitor.isNativePlatform())App.exitApp();
}
async function registerNativeBackListener(){
 if(!Capacitor.isNativePlatform()||nativeBackListenerReady)return;
 nativeBackListenerReady=true;
 try{await App.addListener('backButton',()=>goBackInApp())}catch(error){nativeBackListenerReady=false;console.warn('AJ TV hardware back listener:',error)}
}
async function init(){
  if('serviceWorker'in navigator){navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).catch(error=>console.warn('AJ TV service worker registration failed:',error));}
  // Render the app shell immediately. IndexedDB can stall on some Android devices;
  // it must never be allowed to leave a blank screen after the splash disappears.
  try{render()}catch(error){console.error('AJ TV first render failed:',error)}
  dismissBootSplash();
  const cacheLoad=Promise.all([readOffline('managed-tv'),readOffline('stations'),readOffline('countries'),readOffline('tags'),readOffline('managed-movies')]).then(([cachedTV,cachedStations,cachedCountries,cachedTags,cachedMovies])=>{
    S.tv=Array.isArray(cachedTV)?cachedTV:[];S.tvWorldLoaded=false;S.tvWorldError=null;if(S.tv.length)refreshChannelPicks();
    if(Array.isArray(cachedStations))S.stations=cachedStations;
    if(Array.isArray(cachedCountries))S.countries=cachedCountries;
    if(Array.isArray(cachedTags))S.tags=cachedTags;
    if(Array.isArray(cachedMovies)){S.movies=cachedMovies.filter(x=>(x.content_type||'movie')==='movie');S.series=cachedMovies.filter(x=>x.content_type==='series');S.episodes=cachedMovies.filter(x=>x.content_type==='episode');}
    S.country='Worldwide';if(S.tv.length)refreshChannelPicks();refreshHomeDiscovery();render();
  }).catch(error=>console.warn('AJ TV offline cache restore failed:',error));
  // Continue startup even if IndexedDB is slow; a late cache result still refreshes the screen.
  await Promise.race([cacheLoad,new Promise(resolve=>setTimeout(resolve,1200))]);
  // Check for a newer native APK immediately after the first screen appears.
  checkForAppUpdate();
  // Authentication and catalogue refreshes run after the cached screen is already visible.
  const authTask=restoreOAuthSession();
  const metadataTask=(async()=>{try{const [countries,tags]=await Promise.all([api('/countries?order=stationcount&reverse=true'),api('/tags?order=stationcount&reverse=true&limit=100')]);S.countries=countries;S.tags=tags;saveOffline('countries',countries);saveOffline('tags',tags)}catch{}})();
  await Promise.allSettled([stations(),loadWorldwideTV(),loadMovies(),authTask,metadataTask]);
  // Direct website URLs must reopen the matching item in the in-page player after a refresh or shared-link visit.
  openDirectContentRoute();
  await loadTrending();refreshHomeDiscovery();
  if(!window.ajHomeDiscoveryTimer)window.ajHomeDiscoveryTimer=setInterval(()=>{refreshHomeDiscovery();if(S.page==='home')render()},30*60*1000);
  // Keep the installed Android app in sync with the same live catalogues as the website.
  if(!window.ajLiveCatalogRefresh)window.ajLiveCatalogRefresh=setInterval(async()=>{if(!navigator.onLine||document.visibilityState==='hidden')return;await Promise.allSettled([stations(),loadWorldwideTV(),loadMovies(),loadTrending()]);if(S.page==='home'||S.page==='radio'||S.page==='movies'||S.page==='series'||S.page==='tv')render()},60*1000);
  if(!window.ajLiveNetworkRefresh){window.ajLiveNetworkRefresh=true;window.addEventListener('online',async()=>{await Promise.allSettled([loadWorldwideTV(),loadMovies(),stations()]);if(S.page==='home'||S.page==='movies'||S.page==='series'||S.page==='tv')render()})}
  if(localStorage.getItem('aj_access_token')||sessionStorage.getItem('aj_access_token')){await loadProfile();await loadNotifications()}
  render();registerNativeBackListener();initializeAds(()=>!!S.profile?.adFree).catch(error=>console.warn('AJ TV ads:',error));App.addListener('appStateChange',state=>{if(state.isActive){checkForAppUpdate();handleAppForeground(()=>!!S.profile?.adFree);Promise.allSettled([stations(),loadWorldwideTV(),loadMovies(),loadTrending()]).then(()=>{if(['home','radio','movies','series','tv'].includes(S.page))render()});if(localStorage.getItem('aj_access_token')||sessionStorage.getItem('aj_access_token')){loadProfile();loadNotifications()}}}).catch(()=>{});
  // Recheck the APK release periodically and refresh live catalogues whenever AJ TV returns to the foreground.
  if(!window.ajAppUpdateCheckTimer)window.ajAppUpdateCheckTimer=setInterval(()=>{if(navigator.onLine&&document.visibilityState==='visible')checkForAppUpdate()},15*60*1000);
  if(!window.ajForegroundRefreshInstalled){window.ajForegroundRefreshInstalled=true;document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&navigator.onLine){checkForAppUpdate();Promise.allSettled([stations(),loadWorldwideTV(),loadMovies(),loadTrending()]).then(()=>{if(['home','radio','movies','series','tv'].includes(S.page))render()})}})}
  const returnParams=new URLSearchParams(window.location.search);const returnedTx=returnParams.get('tx_ref');const pendingTx=returnedTx||sessionStorage.getItem('aj-pending-payment');if(returnedTx){sessionStorage.setItem('aj-pending-payment',returnedTx);history.replaceState({},document.title,window.location.pathname+window.location.hash)}if(pendingTx)watchPremiumPayment(pendingTx);
}
async function stations(){let p=new URLSearchParams({limit:60,order:'clickcount',reverse:'true',hidebroken:'true'});if(S.country!=='Worldwide')p.set('country',S.country);if(S.genre)p.set('tag',S.genre);if(S.search)p.set('name',S.search);try{S.stations=await api('/stations/search?'+p)}catch{S.stations=await readOffline('stations')||[];if(!S.stations.length)notice('Radio directory unavailable. Connect to the internet to load stations.')}try{const managed=await fetchApi('/api/catalog?type=radio').then(r=>r.ok?r.json():{stations:[]});const custom=(managed.stations||[]).map(x=>({stationuuid:'aj-'+x.id,name:x.name,country:x.country,tags:[x.genre,x.language].filter(Boolean).join(','),url_resolved:x.stream_url,favicon:logo(x),homepage:x.website,source:'aj-managed'}));S.stations=[...custom.filter(x=>(S.country==='Worldwide'||x.country===S.country)&&(!S.genre||x.tags.toLowerCase().includes(S.genre.toLowerCase()))&&(!S.search||x.name.toLowerCase().includes(S.search.toLowerCase()))),...S.stations]}catch{}saveOffline('stations',S.stations);render()}
async function downloadContent(url,name,triggerButton){
 if(!url)return notice('No download file is available for this title.');
 if(/\.m3u8(?:$|[?#])/i.test(url))return notice('This is an HLS stream. Add a direct MP4 download link in Admin to enable downloads.');
 const filename=(String(name||'AJ-TV').replace(/[^a-z0-9 _.-]/gi,'').trim()||'AJ-TV')+'.mp4';
 const formatBytes=value=>{const n=Number(value);if(!Number.isFinite(n)||n<=0)return 'Size unavailable';const units=['B','KB','MB','GB','TB'];const i=Math.min(units.length-1,Math.floor(Math.log(n)/Math.log(1024)));return (n/Math.pow(1024,i)).toFixed(i>1?2:1)+' '+units[i]};
 if(Capacitor.getPlatform?.()==='android'){
  const box=document.createElement('div');box.className='aj-download-progress-overlay';box.innerHTML='<section class="aj-download-progress-card" role="dialog" aria-modal="true"><div class="section-kicker">AJ TV DOWNLOAD</div><h2>'+esc(name||'Your movie')+'</h2><p id="ajDownloadState">Preparing download…</p><div class="aj-download-progress-meta"><b id="ajDownloadPercent">0%</b><span id="ajDownloadSize">Checking file size…</span></div><progress id="ajDownloadBar" max="100" value="0"></progress><p class="aj-download-folder">Saving to Phone / Downloads / AJ TV</p><button id="ajDownloadCancel" class="profile-secondary" type="button">Cancel download</button></section>';document.body.append(box);
  const state=box.querySelector('#ajDownloadState'),percent=box.querySelector('#ajDownloadPercent'),size=box.querySelector('#ajDownloadSize'),bar=box.querySelector('#ajDownloadBar'),cancel=box.querySelector('#ajDownloadCancel');let downloadId=null,timer=null,finished=false;
  const close=()=>{if(timer)clearInterval(timer);box.remove()};
  cancel.onclick=async()=>{if(finished){close();return}cancel.disabled=true;cancel.textContent='Cancelling…';try{if(downloadId)await AJDownload.cancel({id:downloadId});state.textContent='Download cancelled.';finished=true;setTimeout(close,500);notice('Download cancelled.')}catch(error){cancel.disabled=false;cancel.textContent='Cancel download';notice(error.message||'Could not cancel this download.')}};
  try{const started=await AJDownload.enqueue({url,fileName:filename});downloadId=started.id;state.textContent='Downloading…';timer=setInterval(async()=>{if(finished)return;try{const result=await AJDownload.status({id:downloadId});if(result.totalBytes>0){const label=formatBytes(result.totalBytes);size.textContent=label;if(triggerButton){triggerButton.title='Download · '+label;triggerButton.dataset.fileSize=label;let small=triggerButton.querySelector('small');if(!small){small=document.createElement('small');triggerButton.append(small)}small.textContent=label}}else size.textContent='File size not provided by server';const value=Number(result.percent)||0;bar.value=value;percent.textContent=value+'%';if(result.state==='complete'){finished=true;state.textContent='Download complete';percent.textContent='100%';bar.value=100;cancel.textContent='Close';notice('Saved to Downloads / AJ TV on your phone.')}else if(result.state==='failed'||result.state==='missing'){finished=true;state.textContent='Download failed';cancel.textContent='Close';notice('The download could not be completed.')}}catch(error){console.warn('AJ TV download status:',error)}},700);return}catch(error){close();console.warn('Native AJ TV DownloadManager unavailable:',error)}
 }
 if(Capacitor.isNativePlatform()){
  const box=document.createElement('div');box.className='aj-download-progress-overlay';box.innerHTML='<section class="aj-download-progress-card"><div class="section-kicker">AJ TV DOWNLOAD</div><h2>'+esc(name||'Your movie')+'</h2><p id="ajDownloadState">Downloading…</p><div class="aj-download-progress-meta"><b id="ajDownloadPercent">0%</b><span id="ajDownloadSize">Preparing file…</span></div><progress id="ajDownloadBar" max="100" value="0"></progress><p class="aj-download-folder">Saving to AJ TV app documents.</p><button id="ajDownloadClose" class="profile-secondary" type="button">Close</button></section>';document.body.append(box);
  const state=box.querySelector('#ajDownloadState'),percent=box.querySelector('#ajDownloadPercent'),size=box.querySelector('#ajDownloadSize'),bar=box.querySelector('#ajDownloadBar');box.querySelector('#ajDownloadClose').onclick=()=>box.remove();let listener=null;
  try{await Filesystem.mkdir({directory:Directory.Documents,path:'Download/AJ TV',recursive:true}).catch(()=>{});const target=await Filesystem.getUri({directory:Directory.Documents,path:'Download/AJ TV/'+filename});listener=await FileTransfer.addListener('progress',event=>{if(event.type!=='download'||event.url!==url)return;const total=Number(event.contentLength||0),done=Number(event.bytes||0);if(total>0){const value=Math.min(100,Math.round(done/total*100));bar.value=value;percent.textContent=value+'%';size.textContent=formatBytes(total)+' total';if(triggerButton){triggerButton.title='Download · '+formatBytes(total);triggerButton.dataset.fileSize=formatBytes(total);let small=triggerButton.querySelector('small');if(!small){small=document.createElement('small');triggerButton.append(small)}small.textContent=formatBytes(total)}}});await FileTransfer.downloadFile({url,path:target.uri,progress:true});state.textContent='Download complete';bar.value=100;percent.textContent='100%';notice('Download saved in AJ TV app documents.')}catch(error){state.textContent='Download failed';notice(error?.message||'Could not save this file.')}finally{if(listener)await listener.remove().catch(()=>{})}return;
 }
 try{const head=await fetch(url,{method:'HEAD'});const size=Number(head.headers.get('content-length')||0);if(size){const label=formatBytes(size);notice('Download size: '+label+'. Starting download…');if(triggerButton){triggerButton.title='Download · '+label;triggerButton.dataset.fileSize=label;let small=triggerButton.querySelector('small');if(!small){small=document.createElement('small');triggerButton.append(small)}small.textContent=label}}}catch{}
 const a=document.createElement('a');a.href=url;a.download=filename;a.rel='noopener';a.target='_blank';document.body.append(a);a.click();a.remove();notice('Download started in your browser. Check your Downloads folder.');
}
function removeUnavailableChannel(channel){if(!channel?.id)return;let bad=[];try{bad=JSON.parse(localStorage.getItem('aj-unavailable-tv')||'[]')}catch{}if(!bad.includes(String(channel.id)))bad.push(String(channel.id));localStorage.setItem('aj-unavailable-tv',JSON.stringify(bad.slice(-1000)));if(S.tvHls){S.tvHls.destroy();S.tvHls=null}if(S.tvActive?.id===channel.id)S.tvActive=null;S.tv=S.tv.filter(x=>String(x.id)!==String(channel.id));saveOffline('tv',S.tv);refreshChannelPicks();notice('Unavailable channel removed from your TV list.');render();}
function cleanUserMessage(value){const message=String(value||'').trim();if(!message)return 'Something went wrong. Please try again.';if(/server returned|instead of json|redeploy|api route|http\s*\d{3}|unexpected token|syntaxerror|json parse|<!doctype|<html|internal server error|stack trace|failed to fetch|networkerror|cors|supabase|vercel|function invocation/i.test(message))return 'Something went wrong. Please try again. If the problem continues, contact AJ TV support.';return message} function notice(t){let n=document.createElement('div');n.className='toast';n.textContent=cleanUserMessage(t);document.body.append(n);setTimeout(()=>n.remove(),2800)}
function paymentAnnouncement(success,title,message){document.getElementById('aj-payment-announcement')?.remove();const box=document.createElement('div');box.id='aj-payment-announcement';box.className='aj-payment-announcement';box.setAttribute('role','alertdialog');box.setAttribute('aria-modal','true');box.innerHTML='<div class="aj-payment-announcement-card"><div class="aj-payment-result '+(success?'success':'failed')+'">'+(success?'✓':'×')+'</div><h2>'+title+'</h2><p>'+message+'</p><button type="button" class="profile-primary" id="aj-payment-announcement-close">OK</button></div>';document.body.append(box);box.querySelector('#aj-payment-announcement-close')?.addEventListener('click',()=>box.remove())}
async function paymentReviewAnnouncement(txRef){document.getElementById('aj-payment-announcement')?.remove();const box=document.createElement('div');box.id='aj-payment-announcement';box.className='aj-payment-announcement';box.setAttribute('role','alertdialog');box.setAttribute('aria-modal','true');box.innerHTML='<div class="aj-payment-announcement-card"><div class="aj-payment-result failed">×</div><h2>Payment pending review</h2><p>We received a payment update. You can cancel this payment or return to the same checkout to complete it.</p><div class="aj-payment-actions"><button type="button" class="profile-secondary" id="aj-payment-cancel">Cancel</button><button type="button" class="profile-primary" id="aj-payment-resume">Pay now</button></div></div>';document.body.append(box);const cancel=box.querySelector('#aj-payment-cancel'),resume=box.querySelector('#aj-payment-resume');cancel?.addEventListener('click',async()=>{if(cancel.disabled)return;cancel.disabled=true;resume.disabled=true;cancel.textContent='Cancelling…';box.classList.add('is-closing');box.remove();notice('Cancelling payment…');try{const token=await refreshAuthSession();const r=await fetchApi('/api/billing?action=payment-choice',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({tx_ref:txRef,choice:'cancel'})});const d=await responseJson(r);if(!r.ok)throw Error(d.error||'Could not cancel this payment.');sessionStorage.removeItem('aj-pending-payment');notice('Payment cancelled. You will not receive this payment reminder again.')}catch(error){notice(error.message||'Could not cancel payment.')}});resume?.addEventListener('click',async()=>{cancel.disabled=true;resume.disabled=true;resume.textContent='Opening checkout…';try{const token=await refreshAuthSession();const r=await fetchApi('/api/billing?action=payment-choice',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({tx_ref:txRef,choice:'pay'})});const d=await responseJson(r);if(!r.ok)throw Error(d.error||'This checkout is no longer available.');sessionStorage.setItem('aj-pending-payment',txRef);box.remove();if(Capacitor.isNativePlatform())await Browser.open({url:d.payment_url});else window.location.assign(d.payment_url)}catch(error){cancel.disabled=false;resume.disabled=false;resume.textContent='Pay now';notice(error.message||'Could not reopen payment checkout.')}});}
function card(s){let id=s.stationuuid;return `<article class="station"><button class="station-play" data-play="${esc(id)}"><img src="${esc(logo(s))}" data-site-icon="${esc(officialSiteIcon(s))}"><span><b>${esc(s.name)}</b><small>${esc(s.country||'Worldwide')} · ${esc((s.tags||'').split(',').slice(0,2).join(' · '))}</small></span><i>${S.current?.stationuuid===id&&S.playing?I.pause:I.play}</i></button><button class="fav ${S.fav.has(id)?'on':''}" data-fav="${esc(id)}">${I.heart}</button></article>`}
function countryOpts(){return `<option>Worldwide</option>`+S.countries.map(c=>`<option ${S.country===c.name?'selected':''}>${esc(c.name)}</option>`).join('')}

async function loadWorldwideTV(){
  if(S.tvWorldLoading)return;
  S.tvWorldLoading=true;S.tvWorldError=null;render();
  try{
    let managed=null,lastError=null;
    for(let attempt=0;attempt<2;attempt++){
      try{
        const response=await fetchApi('/api/catalog?type=channels',{cache:'no-store',credentials:'same-origin',headers:{Accept:'application/json'}});
        if(!response.ok){let detail='';try{const body=await response.json();detail=body.error||''}catch{}throw new Error(detail||'Server returned HTTP '+response.status);}
        managed=await response.json();
        if(!managed||!Array.isArray(managed.channels))throw new Error('The channel service returned an unexpected response.');
        break;
      }catch(error){lastError=error;if(attempt<1)await new Promise(resolve=>setTimeout(resolve,250));}
    }
    if(!managed)throw lastError||new Error('The channel service could not be reached.');
    S.tv=managed.channels.filter(x=>{const stream=String(x.stream_url||'').trim(),embed=String(x.embed_url||'').trim();return (stream.startsWith('https://')||stream.startsWith('http://')||embed.startsWith('https://')||embed.startsWith('http://'));}).map(x=>({id:'aj-'+x.id,name:x.name,country:x.country,category:x.category,website:x.website,streamUrl:x.stream_url,embedUrl:x.embed_url,logoText:x.logo_text,logoUrl:logo(x),isPremium:!!x.is_premium,source:'aj-managed'}));
    saveOffline('managed-tv',S.tv);S.tvWorldLoaded=true;S.tvWorldError=null;S.tvCat='All';S.tvCountry='All';S.tvSearch='';refreshChannelPicks();
    
  }catch(error){
    const cached=await readOffline('managed-tv');S.tv=Array.isArray(cached)?cached:[];S.tvWorldLoaded=true;S.tvWorldError=String(error?.message||'TV channel service unavailable.');
    if(S.tv.length)notice('Showing saved TV channels. The latest list could not be refreshed.');else notice('TV channel list could not be refreshed. Tap Retry to try again.');
    refreshChannelPicks();
  }finally{S.tvWorldLoading=false;render()}
}

function isPremiumChannel(c){const n=String(c?.name||'').toLowerCase(),cat=String(c?.category||'').toLowerCase();return /(espn|sky sports|tnt sports|bein sports|dazn|fox sports|supersport|super sport|premier sports|eurosport|f1 tv|formula 1|ufc fight pass|nba tv|nfl network|mlb network|nhl network|hbo|cinemax|showtime|starz|amc\b|sky cinema|sky movies|star movies|zee cinema|sony max|sony pix|movies?\b|cinema\b|film\b)/i.test(n)||/(sports?|movies?|cinema|films?)/i.test(cat)}
function premiumAllowed(){const p=S.profile||{},sub=p.subscription||{};if(p.premiumAccess===true||p.adFree===true)return true;const status=String(sub.status||'').toLowerCase();if(status==='lifetime'||String(sub.plan_code||'').toLowerCase()==='lifetime')return true;if(!['active','trialing'].includes(status))return false;const ends=sub.ends_at?Date.parse(sub.ends_at):0;return !ends||ends>Date.now()}
function cleanChannelName(name){return String(name||'').replace(/\s*\([^)]*\b\d{3,4}p\b[^)]*\)/ig,'').replace(/\s+\b\d{3,4}p\b/ig,'').replace(/\s+/g,' ').trim()}
function tvCard(c){const playable=!!(c.streamUrl||c.embedUrl);const cleanName=cleanChannelName(c.name),premium=!!c.isPremium||isPremiumChannel(c);return `<article class="tv-card"><img class="tv-logo-img" src="${esc(logo(c))}" data-site-icon="${esc(officialSiteIcon(c))}" alt="${esc(cleanName)} logo" loading="lazy"><span><b>${esc(cleanName)} ${premium&&!premiumAllowed()?'<em class="premium-badge">PREMIUM</em>':''}</b><small>${esc(c.country)} · ${esc(c.category)}</small><small class="tv-status ${playable?'ready':'pending'}">${playable?'In-app playback available':'Stream not configured'}</small></span><button class="tv-watch" data-tvplay="${esc(c.id)}" ${playable||(premium&&!premiumAllowed())?'':'disabled'}>${premium&&!premiumAllowed()?'Unlock':playable?'Watch':'Unavailable'}</button>${c.website?`<a href="${esc(c.website)}" target="_blank" rel="noopener noreferrer" class="tv-site">Site ↗</a>`:''}</article>`}
function updateTVDiscoveryGrid(){const grid=$('.channel-discovery-grid');if(grid)grid.innerHTML=(S.tvPicks||[]).map(tvCard).join('')||'<p class="empty">No channels match your search.</p>';document.querySelectorAll('[data-tvplay]').forEach(b=>b.onclick=()=>{const x=S.tv.find(c=>c.id===b.dataset.tvplay);if(x)openTV(x)})}
function qualityOptions(levels){const select=$('#tvQuality');if(!select)return;const unique=[...new Set((levels||[]).map(x=>x.height).filter(Boolean))].sort((a,b)=>b-a);select.innerHTML='<option value="-1">Auto</option>'+unique.map(h=>'<option value="'+h+'">'+h+'p</option>').join('');select.value='-1';select.disabled=!unique.length}
function tvPlayer(){const c=S.tvActive;if(!c)return '';if(S.premiumGate){const signedIn=!!(localStorage.getItem('aj_access_token')||sessionStorage.getItem('aj_access_token'));return `<div class="tv-modal premium-gate-modal" role="dialog" aria-modal="true"><div class="tv-modal-head"><div class="tv-title-lockup"><span class="premium-lock">♛</span><div><b>${esc(cleanChannelName(c.name))}</b><small>PREMIUM CONTENT · ${esc(c.category||'TV')}</small></div></div><button id="tvClose" class="tv-player-back" type="button" aria-label="Go back to previous screen"><span aria-hidden="true">←</span><b>Back</b></button></div><div class="premium-gate-content"><div class="premium-gate-icon">♛</div><span class="section-kicker">AJ TV PREMIUM</span><h2>This content requires a paid subscription</h2><p>${esc(cleanChannelName(c.name))} is locked for free accounts. ${signedIn?'Choose and pay for a subscription plan to unlock this premium content.':'Sign in or create an account, then choose and pay for a subscription plan to unlock this premium content.'}</p><button class="profile-primary" data-premium-subscribe>${signedIn?'View paid subscription plans →':'Sign in & view paid plans →'}</button><button class="profile-secondary" data-premium-close>Maybe later</button></div></div><div class="tv-backdrop" id="tvBackdrop"></div>`;}const direct=!!c.streamUrl;if(c.isMovie){const movieList=(S.movies||[]).filter(x=>String(x.id)!==String(c.id.replace(/^movie-/,' ' ).trim()));const picks=randomChannels(movieList,12);const channelPicks=randomChannels((S.tv||[]).filter(x=>x&&x.id!==c.id&&(x.streamUrl||x.embedUrl)),12);let saved=[];try{saved=JSON.parse(localStorage.getItem('aj-saved-movies')||'[]')}catch{}const isSaved=saved.includes(String(c.id).replace(/^movie-/,'').trim());const poster=logo(c),downloadUrl=directDownloadUrl(c);const sameMovieParts=(S.movies||[]).filter(x=>x.content_type==='movie'&&String(x.title||'').trim().toLowerCase()===String(c.name||'').trim().toLowerCase()&&String(x.vj_name||'').trim().toLowerCase()===String(c.vjName||'').trim().toLowerCase());return `<div class="tv-modal movie-watch-modal" id="tvModal" role="dialog" aria-modal="true" aria-label="${esc(c.name)} player"><div class="tv-modal-head"><div class="tv-title-lockup"><span class="player-live-dot"></span><div><b>NOW PLAYING</b><small>AJ TV MOVIES</small></div></div><button id="tvClose" class="tv-player-back" type="button" aria-label="Go back to previous screen"><span aria-hidden="true">←</span><b>Back</b></button></div><div class="movie-player-screen" id="tvScreen">${c.embedUrl?`<iframe id="tvFrame" src="${esc(c.embedUrl)}" title="${esc(c.name)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`:`<video id="tvVideo" controls autoplay playsinline webkit-playsinline poster="${esc(poster)}"></video>`}${c.vjName?`<span class="player-vj-badge">VJ ${esc(c.vjName)}</span>`:''}${S.movieWatermark?`<img class="aj-movie-watermark" src="${esc(S.movieWatermark)}" alt="AJ TV watermark">`:''}</div><section class="movie-player-details"><h1>${esc(c.name)}</h1><div class="movie-player-meta"><span>${esc(c.releaseYear||'2026')}</span><i>★</i><b>${esc(c.rating||'AJ TV')}</b><span>◷ ${esc(c.duration||'Movie')}</span></div><div class="movie-player-tags"><span>${esc(c.ageRating||'All ages')}</span><span>${esc(c.language||c.country||'English')}</span><span class="movie-player-highlight">${esc(c.genre||c.category||'Movie')}</span>${c.vjName?`<span>VJ ${esc(c.vjName)}</span>`:''}<span>AJ TV</span></div><div class="movie-player-actions"><button class="movie-player-watch" data-movie-watch>▶ <span>Watch Now</span></button><button id="tvFullscreen" class="movie-player-icon" type="button" aria-label="Fullscreen" title="Fullscreen">⛶</button>${downloadUrl?`<button class="movie-player-icon" data-download-url="${esc(downloadUrl)}" data-download-name="${esc(c.name)}" aria-label="Download" title="Download">${I.download}</button>`:''}<button class="movie-player-icon" data-movie-save aria-label="Save movie" title="Save movie">${isSaved?'▣':'♧'}</button></div><p class="movie-player-description" id="movieDescription">${esc(c.description||'Enjoy this movie on AJ TV.')}</p><button class="movie-description-more" data-description-toggle>See more</button></section>${sameMovieParts.length>1?`<section class="movie-player-recommend"><div class="player-browser-heading"><div><span class="section-kicker">MORE PARTS</span><h3>${esc(c.name)}</h3></div><span class="player-channel-count">${sameMovieParts.length} PARTS</span></div><div class="movie-recommend-rail">${sameMovieParts.sort((a,b)=>Number(a.season_number||1)-Number(b.season_number||1)).map(x=>`<button class="movie-recommend-card" data-player-part="${esc(x.id)}"><img src="${esc(poster(x))}" alt=""><b>Part ${esc(x.season_number||1)}</b><small>${esc(x.title)}</small></button>`).join('')}</div></section>`:''}<section class="movie-player-recommend"><div class="player-browser-heading"><div><span class="section-kicker">KEEP WATCHING</span><h3>Recommended</h3></div><span class="player-channel-count">${picks.length} MOVIES</span></div><div class="movie-recommend-rail">${picks.map(x=>`<button class="movie-recommend-card" data-player-movie="${esc(x.id)}"><img src="${esc(poster(x))}" alt="" loading="lazy" onerror="this.onerror=null;this.src=AJ_APP_LOGO"><b>${esc(x.title)}</b><small>${esc(x.release_year||x.language||'AJ TV')}</small></button>`).join('')||'<p class="empty">More movies will appear here soon.</p>'}</div></section><section class="movie-player-recommend"><div class="player-browser-heading"><div><span class="section-kicker">DISCOVER MORE</span><h3>Recommended Channels</h3></div><span class="player-channel-count">${channelPicks.length} CHANNELS</span></div><div class="movie-recommend-rail tv-recommend-rail">${channelPicks.map(x=>`<button class="movie-recommend-card tv-recommend-card" data-player-channel="${esc(x.id)}"><img src="${esc(logo(x))}" alt="" loading="lazy" onerror="this.onerror=null;this.src=AJ_APP_LOGO"><b>${esc(cleanChannelName(x.name))}</b><small>${esc(x.country||'Worldwide')} · ${esc(x.category||'TV')}</small></button>`).join('')||'<p class="empty">No playable channels are available right now.</p>'}</div></section></div><div class="tv-backdrop" id="tvBackdrop"></div>`}const sameCategory=S.tv.filter(x=>x.id!==c.id&&String(x.category||'').toLowerCase()===String(c.category||'').toLowerCase());const more=randomChannels(sameCategory,16);const moviePicks=randomChannels((S.movies||[]).filter(x=>x&&x.video_url),12);const poster=logo(c);const description=c.description||'Watch '+cleanChannelName(c.name)+' live on AJ TV.';return `<div class="tv-modal movie-watch-modal tv-watch-modal" id="tvModal" role="dialog" aria-modal="true" aria-label="${esc(cleanChannelName(c.name))} player"><div class="tv-modal-head"><div class="tv-title-lockup"><span class="player-live-dot"></span><div><b>NOW PLAYING</b><small>AJ TV LIVE TELEVISION</small></div></div><button id="tvClose" class="tv-player-back" type="button" aria-label="Go back to previous screen"><span aria-hidden="true">←</span><b>Back</b></button></div><div class="movie-player-screen tv-movie-screen" id="tvScreen">${direct?`<video id="tvVideo" controls autoplay playsinline webkit-playsinline poster="${esc(poster)}"></video>`:c.embedUrl?`<iframe id="tvFrame" src="${esc(c.embedUrl)}" title="${esc(cleanChannelName(c.name))}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`:`<div class="tv-unavailable"><b>Live playback is not configured</b><p>This broadcaster has no verified direct stream or official embeddable player yet.</p></div>`}</div><section class="movie-player-details tv-player-details"><h1>${esc(cleanChannelName(c.name))}</h1><div class="movie-player-meta"><span>${esc(c.country||'Worldwide')}</span><i>●</i><b>LIVE</b><span>◷ ${esc(c.category||'Television')}</span></div><div class="movie-player-tags"><span>LIVE TV</span><span>${esc(c.country||'Worldwide')}</span><span class="movie-player-highlight">${esc(c.category||'General')}</span><span>AJ TV</span></div><div class="movie-player-actions"><button class="movie-player-watch" data-tv-watch>▶ <span>Watch Live</span></button></div><div class="tv-player-tools"><label class="quality-control"><span>QUALITY</span><select id="tvQuality" aria-label="Video quality" ${direct?"":"disabled"}><option value="-1">Auto</option></select></label><button id="tvFullscreen" class="player-tool-btn" type="button">⛶ <span>Fullscreen</span></button><button id="tvTheater" class="player-tool-btn" type="button">▣ <span>Theater</span></button><span class="player-tools-note">${direct?'Available resolutions depend on this stream.':'Use the broadcaster player controls for quality settings.'}</span></div><p class="movie-player-description" id="movieDescription">${esc(description)}</p><button class="movie-description-more" data-description-toggle>See more</button></section><section class="movie-player-recommend"><div class="player-browser-heading"><div><span class="section-kicker">KEEP WATCHING</span><h3>More Live Channels</h3></div><span class="player-channel-count">${more.length} CHANNELS</span></div><div class="movie-recommend-rail tv-recommend-rail">${more.map(x=>`<button class="movie-recommend-card tv-recommend-card" data-player-channel="${esc(x.id)}"><img src="${esc(logo(x))}" alt="" loading="lazy" onerror="this.onerror=null;this.src=AJ_APP_LOGO"><b>${esc(cleanChannelName(x.name))}</b><small>${esc(x.country||'Worldwide')} · ${esc(x.category||'TV')}</small></button>`).join('')||'<p class="empty">Load the worldwide channel guide to discover more.</p>'}</div></section><section class="movie-player-recommend"><div class="player-browser-heading"><div><span class="section-kicker">DISCOVER MORE</span><h3>Recommended Movies</h3></div><span class="player-channel-count">${moviePicks.length} MOVIES</span></div><div class="movie-recommend-rail">${moviePicks.map(x=>`<button class="movie-recommend-card" data-player-movie="${esc(x.id)}"><img src="${esc(poster(x))}" alt="" loading="lazy" onerror="this.onerror=null;this.src=AJ_APP_LOGO"><b>${esc(x.title)}</b><small>${esc(x.release_year||x.language||'AJ TV')}</small></button>`).join('')||'<p class="empty">More playable movies will appear here soon.</p>'}</div></section></div><div class="tv-backdrop" id="tvBackdrop"></div>`}
async function enterPlayerLandscape(){
 const player=$('#tvModal');
 if(!player)return;
 document.documentElement.classList.add('aj-player-landscape');
 try{if(!document.fullscreenElement&&player.requestFullscreen)await player.requestFullscreen({navigationUI:'hide'});if(screen.orientation&&screen.orientation.lock)await screen.orientation.lock('landscape')}catch(error){console.debug('AJ TV landscape mode:',error&&error.message||error)}
}
async function exitPlayerLandscape(){
 document.documentElement.classList.remove('aj-player-landscape');
 try{if(screen.orientation&&screen.orientation.unlock)screen.orientation.unlock()}catch{}
 try{const fullscreen=document.fullscreenElement;const modal=$('#tvModal');if(fullscreen&&modal&&(fullscreen===modal||modal.contains(fullscreen)))await document.exitFullscreen()}catch{}
}
async function openTV(c){if(c.isMovie&&c.streamUrl&&/iframe\.mediadelivery\.net\/embed\//i.test(c.streamUrl)){try{const bunnyUrl=new URL(c.streamUrl);bunnyUrl.searchParams.set('autoplay','true');bunnyUrl.searchParams.set('loop','false');bunnyUrl.searchParams.delete('muted');c.embedUrl=bunnyUrl.href}catch{c.embedUrl=c.streamUrl+(c.streamUrl.includes('?')?'&':'?')+'autoplay=true&loop=false'}c.streamUrl=''}if(c.isMovie?!!c.isPremium:(!!c.isPremium||isPremiumChannel(c))){let allowed=premiumAllowed();if(!allowed&&(localStorage.getItem('aj_access_token')||sessionStorage.getItem('aj_access_token'))){try{const token=await refreshAuthSession();const r=await fetchApi('/api/billing?action=me',{headers:{Authorization:'Bearer '+token}});if(r.ok){S.profile=await r.json();allowed=!!(S.profile.premiumAccess??S.profile.adFree)}}catch{}}if(!allowed){S.tvActive=c;S.premiumGate=true;sessionStorage.setItem('aj-return-premium-item',String(c.id));sessionStorage.setItem('aj-return-premium-type',c.isEpisode?'episode':c.isMovie?'movie':'tv');audio.pause();render();return}}S.premiumGate=false;setContentSeoRoute({title:c.name,vj_name:c.vjName,description:c.description,series_title:c.seriesTitle||c.country,episode_number:c.episodeNumber,episode_id:String(c.id||'').replace(/^movie-/,'')},c.isEpisode?'series-episode':c.isMovie?'movies':'tv');audio.pause();if(S.tvHls){S.tvHls.destroy();S.tvHls=null}S.tvActive=c;S.tvQuality='auto';render(true);const video=$('#tvVideo');const quality=$('#tvQuality');if(quality)quality.addEventListener('change',()=>{if(!S.tvHls)return;const h=Number(quality.value);S.tvHls.currentLevel=h<0?-1:S.tvHls.levels.findIndex(x=>x.height===h)});$('#tvFullscreen')?.addEventListener('click',async()=>{try{if(document.documentElement.classList.contains('aj-player-landscape')){await exitPlayerLandscape();return}await enterPlayerLandscape();}catch(error){document.documentElement.classList.remove('aj-player-landscape');notice('Landscape full-screen is not supported by this browser.');console.debug('AJ TV full-screen landscape:',error)}});$('#tvTheater')?.addEventListener('click',()=>$('#tvModal')?.classList.toggle('theater-mode'));document.querySelectorAll('[data-player-channel]').forEach(b=>b.addEventListener('click',()=>{const next=S.tv.find(x=>String(x.id)===String(b.dataset.playerChannel));if(next)openTV(next)}));if(video){let trendRecorded=false;video.addEventListener('playing',()=>{if(trendRecorded)return;trendRecorded=true;if(c.isMovie){trackPlay('movie',{id:String(c.id).replace(/^movie-/,'').trim(),title:c.name,image:c.logoUrl,country:c.country}).then(ok=>ok?loadTrending().then(render):null)}else{trackPlay('tv',{id:c.id,title:c.name,image:c.logoUrl,country:c.country}).then(ok=>ok?loadTrending().then(render):null)}},{once:true});const url=String(c.streamUrl||'').trim();const mediaType=String(c.mime||c.mime_type||c.format||'');const sourceHint=(url+' '+mediaType).toLowerCase();const isHls=/\.m3u8(?:$|[?#])/.test(sourceHint)||/mpegurl|application\/vnd\.apple\.mpegurl|x-mpegurl/.test(sourceHint);const isDash=/\.mpd(?:$|[?#])/.test(sourceHint)||/dash\+xml|application\/mpd/.test(sourceHint);video.preload='auto';if(c.isMovie){const progressKey='aj-watch-progress:'+String(c.id),savedProgress=Number(localStorage.getItem(progressKey)||0);let progressWriteAt=0;video.addEventListener('loadedmetadata',()=>{if(savedProgress>5&&savedProgress<video.duration-10){video.currentTime=savedProgress;notice('Resuming your movie from where you stopped.')}});video.addEventListener('timeupdate',()=>{if(video.currentTime-progressWriteAt>=5){progressWriteAt=video.currentTime;localStorage.setItem(progressKey,String(video.currentTime))}});video.addEventListener('ended',()=>localStorage.removeItem(progressKey))}video.onerror=()=>{const code=video.error?.code;const detail=code===2?'Network connection interrupted.':code===3?'The video format or stream data could not be decoded.':code===4?'This video source is unavailable or unsupported.':'Playback was interrupted.';notice(detail+' The player will stay open so you can retry.');};if(isHls){if(Hls.isSupported()){const h=new Hls({enableWorker:false,lowLatencyMode:false,backBufferLength:60,maxBufferLength:30,manifestLoadingMaxRetry:5,levelLoadingMaxRetry:5,fragLoadingMaxRetry:6,manifestLoadingRetryDelay:1000,levelLoadingRetryDelay:1000,fragLoadingRetryDelay:1000,manifestLoadingTimeOut:20000,levelLoadingTimeOut:20000,fragLoadingTimeOut:30000});S.tvHls=h;h.loadSource(url);h.attachMedia(video);h.on(Hls.Events.MANIFEST_PARSED,()=>{qualityOptions(h.levels);video.play().catch(()=>notice('Tap play to start this channel.'))});let networkRetries=0,mediaRetries=0,retryTimer=null;h.on(Hls.Events.ERROR,(_,data)=>{if(S.tvHls!==h)return;if(data.type===Hls.ErrorTypes.NETWORK_ERROR){networkRetries++;if(retryTimer)clearTimeout(retryTimer);const delay=Math.min(1000*Math.pow(1.7,Math.min(networkRetries,6)),15000);notice('Live stream connection interrupted. Reconnecting…');retryTimer=setTimeout(()=>{if(S.tvHls===h){try{h.startLoad(-1)}catch{}}},delay);return}if(data.type===Hls.ErrorTypes.MEDIA_ERROR){mediaRetries++;notice('Recovering live video…');try{if(mediaRetries%3===0)h.swapAudioCodec();h.recoverMediaError()}catch{}return}if(data.fatal){notice('This broadcaster rejected or ended the stream. Try another channel; AJ TV will keep the player open.')}});h.on(Hls.Events.MANIFEST_PARSED,()=>{networkRetries=0;qualityOptions(h.levels);video.play().catch(()=>notice('Tap play to start this channel.'))});h.on(Hls.Events.FRAG_LOADED,()=>{networkRetries=0});}else if(video.canPlayType('application/vnd.apple.mpegurl')){video.src=url;video.load();qualityOptions([]);video.play().catch(()=>notice('Tap play to start this live stream.'))}else notice('This device cannot play this HLS stream. The broadcaster may require a compatible stream or official embed.')}else if(isDash){qualityOptions([]);notice('This channel uses MPEG-DASH, which this player does not currently support. A compatible HLS or MP4 stream is required.')}else{qualityOptions([]);video.src=url;video.load();video.play().catch(()=>notice('Tap the play button to start this video.'))}}}
function openDirectContentRoute(){
 const parts=location.pathname.split('/').filter(Boolean);
 if(!parts.length)return false;
 const kind=parts.length>1?parts[0].toLowerCase():'movie';
 const wanted=seoSlug(parts.length>1?parts.slice(1).join('-'):parts[0]);
 if(!wanted)return false;
 if(kind==='movie'||kind==='movies'){
  const item=(S.movies||[]).find(x=>seoSlug(x.title)===wanted);
  if(!item)return false;
  openTV({id:'movie-'+item.id,isMovie:true,isPremium:!!item.is_premium,name:item.title,country:item.language||'Movies',language:item.language,category:item.genre||'Movie',genre:item.genre,releaseYear:item.release_year,description:item.description,streamUrl:item.video_url,downloadUrl:item.download_url,vjName:item.vj_name,logoUrl:item.poster_url,moviePart:item.season_number||1});
  return true;
 }
 if(kind==='series'&&parts.length>=4){
  const episodeId=decodeURIComponent(parts[parts.length-1]);
  const episode=(S.episodes||[]).find(x=>String(x.id)===episodeId);
  if(!episode)return false;
  const series=(S.series||[]).find(x=>String(x.id)===String(episode.series_id));
  if(!series||seoSlug(series.title)!==seoSlug(parts[1]))return false;
  const episodeNumber=Number(episode.episode_number||1);
  if(seoSlug(parts[2])!==seoSlug('episode-'+episodeNumber))return false;
  openTV({id:'movie-'+episode.id,isMovie:true,isEpisode:true,isPremium:!!(episode.is_premium||series.is_premium),name:episode.episode_title||episode.title,country:series.title,seriesTitle:series.title,language:series.language,category:series.genre||'Series',genre:series.genre,releaseYear:episode.release_year||series.release_year,description:episode.description||series.description,streamUrl:episode.video_url,downloadUrl:episode.download_url,vjName:episode.vj_name||series.vj_name,logoUrl:episode.poster_url||series.poster_url,episodeNumber,seasonNumber:episode.season_number||1});
  return true;
 }
 if(kind==='tv'){
  const item=(S.tv||[]).find(x=>seoSlug(x.name)===wanted);
  if(!item)return false;
  openTV(item);return true;
 }
 if(kind==='radio'){
  const item=(S.stations||[]).find(x=>seoSlug(x.name)===wanted);
  if(!item)return false;
  play(item);return true;
 }
 return false;
}
function closeTV(){const closingVideo=$('#tvVideo');if(closingVideo&&S.tvActive?.isMovie){const key='aj-watch-progress:'+String(S.tvActive.id);if(Number.isFinite(closingVideo.duration)&&closingVideo.currentTime>=closingVideo.duration-8)localStorage.removeItem(key);else if(closingVideo.currentTime>5)localStorage.setItem(key,String(closingVideo.currentTime));}resetContentSeoRoute();exitPlayerLandscape();S.premiumGate=false;if(S.tvHls){S.tvHls.destroy();S.tvHls=null}const v=$('#tvVideo');if(v){v.pause();v.removeAttribute('src');v.load()}const f=$('#tvFrame');if(f){f.src='about:blank'}S.tvActive=null;render(true)}
function nav(){const icons={requests:svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 4l-3 5m10-5-3 5m10-5-3 5"/>'),saved:svg('<path d="M6 4h12v17l-6-4-6 4z"/>'),about:svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>'),contact:svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'),privacy:svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>'),terms:svg('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7m-7 4h7"/>'),copyright:svg('<circle cx="12" cy="12" r="9"/><path d="M15 9.5a3 3 0 1 0 0 5"/>'),complaints:svg('<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/><path d="M12 8v4m0 4h.01"/>'),advertising:svg('<path d="m3 11 18-5v12L3 13z"/><path d="M11 13.5 13 21H8l-2-8M21 11h2m-2 4h2"/>'),cookie:svg('<path d="M20 13a8 8 0 1 1-9-9 4 4 0 0 0 9 9Z"/><path d="M8 10h.01M12 14h.01M15 9h.01M10 17h.01"/>'),disclaimer:svg('<path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5m0 3h.01"/>')};const item=(key,label)=>'<span class="nav-icon">'+(icons[key]||I[key]||I.home)+'</span><span>'+label+'</span>';const links=[['about','About'],['contact','Contact'],['privacy','Privacy Policy'],['terms','Terms of Service'],['copyright','Copyright &amp; DMCA'],['complaints','Content Complaints'],['advertising','Advertising Disclosure'],['cookie','Cookie Policy'],['disclaimer','Disclaimer']];return `<aside class="nav">${[['home','Home'],['radio','Radio'],['tv','TV Channels'],['movies','Movies'],['movie-requests','Request Movies'],['series','Series'],['favorites','Saved'],['premium','Premium'],['profile','Profile']].map(([p,n])=>`<button data-page="${p}" class="${S.page===p?'active':''}">${item(p==='movie-requests'?'requests':p==='favorites'?'saved':p,n)}</button>`).join('')}<div class="nav-legal-title">INFORMATION &amp; POLICIES</div>${links.map(([key,label])=>`<a href="/${key==='privacy'?'privacy-policy':key==='terms'?'terms':key==='copyright'?'copyright':key==='complaints'?'content-complaints':key==='advertising'?'advertising':key==='cookie'?'cookie-policy':key}">${item(key,label)}</a>`).join('')}</aside>`}
function player(){if(!S.current)return '';return `<div class="player"><img src="${esc(logo(S.current))}"><span><b>${esc(S.current.name)}</b><small>${esc(S.current.country||'Live radio')}</small></span><button id="toggle">${S.playing?I.pause:I.play}</button><button id="stop">×</button></div>`}
function planDeal(k){return ({two_days:'Starter plan',one_week:'Save 43%',two_weeks:'Save 10%',one_month:'Save 20%',six_months:'Save 20%',one_year:'Save 20%',lifetime:'One-time payment'})[k]||''}
function profilePage(){
 const token=localStorage.getItem('aj_access_token')||sessionStorage.getItem('aj_access_token');
 if(!token)return '<header class="pagehead auth-pagehead"><span class="eyebrow">AJ TV ACCOUNT</span><h1>Sign in to continue.</h1><p>Use Google, Facebook or your email to access your AJ TV profile, subscriptions and saved entertainment.</p></header><section class="profile-panel auth-panel"><div class="profile-avatar auth-brand-avatar">AJ</div><h2>Welcome to AJ TV</h2><p class="profile-muted">Choose a secure sign-in method below.</p><div class="profile-auth"><div class="oauth-buttons"><button type="button" id="googleSignIn" class="oauth-button google-auth-button"><span class="oauth-google-mark">G</span><span>Continue with Google</span></button><button type="button" id="facebookSignIn" class="oauth-button facebook-auth-button"><span class="oauth-facebook-mark">f</span><span>Continue with Facebook</span></button></div><div class="auth-divider"><span>OR CONTINUE WITH EMAIL</span></div><div id="emailAuthFields"><input id="profileEmail" type="email" placeholder="Email address" autocomplete="email"><div class="password-field"><input id="profilePassword" type="password" placeholder="Password (minimum 8 characters)" autocomplete="current-password"><button id="toggleProfilePassword" class="password-visibility" type="button" aria-label="Show password" aria-pressed="false" title="Show password"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button></div><label class="remember-row"><input id="rememberMe" type="checkbox" checked> Keep me signed in for 30 days</label><div class="profile-auth-actions"><button id="profileSignIn" class="profile-primary">Sign in</button><button id="profileSignUp" class="profile-secondary">Create account</button></div><button id="profileForgotPassword" class="profile-secondary" type="button">Forgot password?</button></div><div class="auth-action-notices" aria-label="Account help and notifications"><div class="auth-action-notice"><b>Sign in</b><span>Already have an account? Enter your email and password, then tap Sign in.</span></div><div class="auth-action-notice"><b>Create account</b><span>New here? Enter your email and choose a password with at least 8 characters.</span></div><div class="auth-action-notice"><b>Email confirmation</b><span>If confirmation is required, check your inbox and spam folder and open the AJ TV link.</span></div><div class="auth-action-notice"><b>Forgot password?</b><span>Enter your email, tap Forgot password, then follow the reset link we email you.</span></div></div><p id="profileAuthMessage" class="profile-auth-message" role="status" aria-live="polite"></p></div></section>';
 if(S.profileLoading||!S.profile)return '<p class="empty">Loading your profile…</p>';
 const d=S.profile,u=d.user||{},sub=d.subscription||null,active=!!(d.premiumAccess??d.adFree),profile=d.profile||{},ends=sub?.ends_at?new Date(sub.ends_at):null,started=sub?.starts_at?new Date(sub.starts_at):null,remaining=ends?Math.max(0,Math.ceil((ends-Date.now())/86400000)):null,status=sub?.status==='trialing'&&active?'Free trial active':active?(sub?.status==='lifetime'?'Lifetime active':'Subscription active'):'Free plan',plans=d.plans||{};
 const day=x=>x?x.toLocaleDateString(undefined,{year:'numeric',month:'long',day:'numeric'}):'—';
 let html='';
 html+='<section class="profile-panel"><div class="profile-top"><div class="profile-avatar profile-avatar-photo">'+(profile.avatar_url?'<img src="'+esc(profile.avatar_url)+'" alt="Profile picture">':'AJ')+'</div><div><h2>'+esc(u.email||u.phone||'AJ TV user')+'</h2><p class="profile-muted">Member since '+day(u.created_at?new Date(u.created_at):null)+'</p></div><span class="profile-status '+(active?'is-active':'is-free')+'">'+esc(status)+'</span></div><p class="profile-muted">Use Google, Facebook or your email to access your AJ TV profile, subscriptions and saved entertainment.</p>';
 html+='<div class="profile-photo-control"><label for="profilePhoto">Upload profile picture</label><input id="profilePhoto" type="file" accept="image/png,image/jpeg,image/webp"><small>JPG, PNG or WebP · maximum 3 MB</small></div><div class="profile-stats"><div><small>SUBSCRIPTION PLAN</small><b>'+esc(sub?.plan_code?(plans[sub.plan_code]?.label||sub.plan_code):'Free')+'</b></div><div><small>START DATE</small><b>'+day(started)+'</b></div><div><small>LAST SUBSCRIPTION DAY</small><b>'+(sub?.status==='lifetime'?'No expiry':day(ends))+'</b></div><div><small>DAYS LEFT</small><b>'+(sub?.status==='lifetime'?'Unlimited':remaining===null?'—':remaining+' days')+'</b></div></div><p class="profile-muted">'+(active?'Your subscription is active.':'You are using the free plan.')+'</p><button id="enablePushNotifications" class="profile-secondary">Enable app notifications</button><p class="profile-muted">Get alerts for new movies, radio/TV additions and AJ TV app updates.</p><button id="profileSignOut" class="profile-secondary">Sign out</button></section>';
 html+='<section class="profile-panel profile-security"><span class="eyebrow">ACCOUNT SECURITY</span><h2>Protect your account</h2><p class="profile-muted">Change your password or permanently delete your AJ TV account.</p><div class="profile-auth"><input id="newAccountPassword" type="password" autocomplete="new-password" placeholder="New password (at least 8 characters)"><input id="confirmAccountPassword" type="password" autocomplete="new-password" placeholder="Confirm new password"><button id="updateAccountPassword" class="profile-primary" type="button">Update password</button></div><div class="profile-danger-zone"><b>Delete account</b><p class="profile-muted">Permanently delete your account and sign-in access. This action cannot be undone.</p><button id="deleteAccount" class="profile-delete-btn" type="button">Delete my account</button></div></section>';
 html+='<section class="profile-upgrade"><span class="eyebrow">PLANS & PRICING</span><h2>Upgrade your subscription</h2><p class="profile-muted">Choose a plan to unlock eligible premium features.</p><div class="profile-plans" id="profilePlans">';
 Object.entries(plans).forEach(([k,p])=>{html+='<div class="profile-plan '+(S.profilePlan===k?'selected':'')+'"><div class="profile-plan-heading"><b>'+esc(p.label)+'</b><div class="profile-plan-meta"><span>'+(p.days?p.days+' days':'Lifetime access')+'</span><span>Up to '+Number(p.max_devices||1)+' device'+(Number(p.max_devices||1)===1?'':'s')+'</span></div></div><strong>UGX '+Number(p.price).toLocaleString()+'</strong>'+(d.cardPrices&&Number.isFinite(Number(d.cardPrices[k]))?'<small class="profile-muted">International card estimate: USD '+Number(d.cardPrices[k]).toFixed(2)+'</small>':'')+'<em class="plan-deal">'+esc(planDeal(k))+'</em><button data-profile-plan="'+esc(k)+'">Select</button></div>'});
 html+='</div><button id="profileTrial" class="profile-secondary">Start one-day free trial</button><section class="profile-referral"><span class="eyebrow">INVITE FRIENDS</span><h3>Refer 5 friends · Get 1 free day</h3><p class="profile-muted">Share your referral link. You earn one free day when five friends register and confirm their email.</p><div class="referral-link-row"><input id="profileReferralLink" readonly value="'+esc(d.referral?.link||'')+'"><button id="copyReferralLink" class="profile-secondary">Copy link</button></div><p class="profile-muted">Confirmed referrals: <b>'+Number(d.referral?.confirmed||0)+'</b> / 5 · Free days earned: <b>'+Number(d.referral?.daysEarned||0)+'</b></p></section><div class="profile-payment"><label for="profilePaymentMethod">Payment method</label><select id="profilePaymentMethod"><option value="mobile_money">Uganda Mobile Money · MTN / Airtel</option><option value="card">International debit / credit card · Visa / Mastercard</option></select><input id="profilePhone" type="tel" placeholder="MTN or Airtel number (2567XXXXXXXX)" value="'+esc(localStorage.getItem('aj-payment-phone')||'')+'"><button id="profilePay" class="profile-primary">Continue to payment · '+esc(plans[S.profilePlan]?.label||'Select a plan')+'</button><p class="profile-muted">International card prices are converted automatically from UGX using the latest available exchange rate. Payments activate only after server verification.</p></div></section>';return html;
}
async function watchPremiumPayment(txRef){
  if(!txRef||S.paymentWatchTx===txRef)return;
  S.paymentWatchTx=txRef;
  const started=Date.now();let lastStatus='pending';
  try{
    while(Date.now()-started<20*60*1000){
      await new Promise(resolve=>setTimeout(resolve,5000));
      const token=await refreshAuthSession();if(!token)return;
      try{
        const r=await fetchApi('/api/billing?action=payment-status&tx_ref='+encodeURIComponent(txRef),{headers:{Authorization:'Bearer '+token},cache:'no-store'});
        const d=await responseJson(r);if(!r.ok)throw Error(d.error||'Could not check payment status.');
        if(d.status!==lastStatus){lastStatus=d.status;if(['review_required','failed'].includes(d.status))paymentReviewAnnouncement(txRef);}
        if(d.status==='verified'&&d.active){
          sessionStorage.removeItem('aj-pending-payment');await loadProfile();
          const id=sessionStorage.getItem('aj-return-premium-item'),kind=sessionStorage.getItem('aj-return-premium-type');
          if(id){
            let requested=S.tv.find(x=>String(x.id)===id);
            if(!requested&&kind==='episode'){
              await loadMovies();const episode=(S.episodes||[]).find(x=>String(x.id)===id);const series=episode?(S.series||[]).find(x=>String(x.id)===String(episode.series_id)):null;
              if(episode&&series)requested={id:'movie-'+episode.id,name:episode.episode_title||episode.title,isMovie:true,isEpisode:true,isPremium:true,category:series.genre||'Series',country:series.title,seriesTitle:series.title,episodeNumber:episode.episode_number,seasonNumber:episode.season_number||1,description:episode.description||series.description,streamUrl:episode.video_url,downloadUrl:episode.download_url,vjName:episode.vj_name||series.vj_name,logoUrl:episode.poster_url||series.poster_url};
            }
            if(!requested&&kind==='movie'){
              await loadMovies();const movieId=String(id).replace(/^movie-/,'');const movie=(S.movies||[]).find(x=>String(x.id)===movieId);
              if(movie)requested={id:movie.id,name:movie.title||movie.name,isMovie:true,isPremium:true,category:movie.genre||'Movie',country:'Movies',streamUrl:movie.video_url,embedUrl:movie.embed_url,logoUrl:movie.poster_url};
            }
            if(requested){
              sessionStorage.removeItem('aj-return-premium-item');sessionStorage.removeItem('aj-return-premium-type');
              S.page='tv';await openTV(requested);paymentAnnouncement(true,'Payment successful','Your plan has been activated. Opening your selected content now.');return;
            }
          }
          paymentAnnouncement(true,'Payment successful','Your plan has been activated successfully. Enjoy AJ TV!');return;
        }
        if(d.status==='cancelled'){sessionStorage.removeItem('aj-pending-payment');sessionStorage.removeItem('aj-return-premium-item');sessionStorage.removeItem('aj-return-premium-type');return;}
        if(['failed','rejected','refunded','reversed'].includes(d.status)){
          sessionStorage.removeItem('aj-pending-payment');sessionStorage.removeItem('aj-return-premium-item');sessionStorage.removeItem('aj-return-premium-type');
          paymentAnnouncement(false,'Payment unsuccessful','Your payment was not successful. Your plan has not been activated. You can try again.');return;
        }
      }catch(error){console.warn('Payment status check:',error)}
    }
    notice('Payment is still awaiting confirmation. You can return to AJ TV; your selected content is saved and will be checked when you revisit.');
  }finally{if(S.paymentWatchTx===txRef)S.paymentWatchTx=null}
}
const SUPABASE_PUBLIC_CONFIG={url:'https://agvcfnsdpibbphfrblfq.supabase.co',anonKey:'sb_publishable_xK_OMrqf8jSlaxWL11p-gQ_esnaNRuq'};
async function loadSupabaseConfig(){
  try{
    const response=await fetchApi('/api/config',{headers:{Accept:'application/json'}});
    const type=response.headers.get('content-type')||'';
    if(response.ok&&type.includes('application/json')){
      const cfg=await response.json();
      if(cfg?.url&&cfg?.anonKey)return cfg;
    }
  }catch{}
  // The public Supabase key is safe for browser use; this fallback keeps signup working
  // if the Vercel serverless config route is temporarily returning the SPA HTML page.
  return SUPABASE_PUBLIC_CONFIG;
}
async function responseJson(response){
  const raw=await response.text();
  try{return raw?JSON.parse(raw):{}}
  catch{throw Error('Something went wrong. Please try again. If the problem continues, contact AJ TV support.')}
}
function authStore(){return localStorage.getItem('aj_access_token')?localStorage:sessionStorage}
async function refreshAuthSession(){const store=authStore(),token=store.getItem('aj_access_token');if(!token)return null;const deadline=Number(store.getItem('aj_remember_until')||0);if(deadline&&Date.now()>deadline){['aj_access_token','aj_refresh_token','aj_auth_expires','aj_remember_until'].forEach(k=>store.removeItem(k));return null}const exp=Number(store.getItem('aj_auth_expires')||0);if(exp>Date.now()+60000)return token;const refresh=store.getItem('aj_refresh_token');if(!refresh){store.removeItem('aj_access_token');return null}try{const cfg=await loadSupabaseConfig(),r=await fetch(cfg.url.replace(/\/$/,'')+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{'Content-Type':'application/json',apikey:cfg.anonKey},body:JSON.stringify({refresh_token:refresh})}),d=await responseJson(r);if(!r.ok||!d.access_token)throw Error('Session expired');store.setItem('aj_access_token',d.access_token);if(d.refresh_token)store.setItem('aj_refresh_token',d.refresh_token);store.setItem('aj_auth_expires',String(Date.now()+Math.min(Number(d.expires_in)||3600,2592000)*1000));return d.access_token}catch{['aj_access_token','aj_refresh_token','aj_auth_expires','aj_remember_until'].forEach(k=>store.removeItem(k));return null}}
let presenceTimer=null;
async function sendPresence(){const token=await refreshAuthSession();if(!token||document.visibilityState!=='visible')return;try{await fetchApi('/api/presence',{method:'POST',headers:{Authorization:'Bearer '+token}})}catch{}}
function startPresence(){if(!localStorage.getItem('aj_access_token')&&!sessionStorage.getItem('aj_access_token')){if(presenceTimer){clearInterval(presenceTimer);presenceTimer=null}return}sendPresence();if(!presenceTimer)presenceTimer=setInterval(sendPresence,60000)}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')sendPresence()});
async function sendPasswordReset(){
  try{
    const email=$('#profileEmail')?.value.trim();if(!email)throw Error('Enter your email address first.');
    const cfg=await loadSupabaseConfig();if(!cfg.url||!cfg.anonKey)throw Error('Account service is not configured.');
    const response=await fetch(cfg.url.replace(/\/$/,'')+'/auth/v1/recover?redirect_to='+encodeURIComponent(location.origin+'/reset-password.html'),{method:'POST',headers:{'Content-Type':'application/json',apikey:cfg.anonKey},body:JSON.stringify({email})});
    const data=await responseJson(response);
    if(!response.ok){const detail=data.msg||data.message||data.error_description||'Could not send reset email.';if(/error sending recovery email/i.test(detail))throw Error('AJ TV could not send the password recovery email. Email delivery is unavailable right now. The administrator must check the Supabase SMTP settings.');throw Error(detail);}
    const el=$('#profileAuthMessage');
    if(el){const message='If this email belongs to an AJ TV account, a password reset link has been sent. Check your inbox and spam folder.';el.textContent=message;el.classList.add('auth-feedback-centered');clearTimeout(window.ajAuthFeedbackTimer);window.ajAuthFeedbackTimer=setTimeout(()=>{if(el.textContent===message){el.textContent='';el.classList.remove('auth-feedback-centered')}},8000);}
    else notice('Password reset request submitted.');
  }catch(error){
    const el=$('#profileAuthMessage');if(el)el.textContent=error.message||'Could not send reset email.';else notice(error.message||'Could not send reset email.');
  }
}
async function registerProfileDevice(token){try{const device=await fetchApi('/api/devices?action=register',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({deviceId:getDeviceId(),label:getDeviceLabel()})});const deviceData=await responseJson(device);if(!device.ok){if(device.status===403){S.deviceStatus=deviceData;S.page='device-limit';render()}else console.warn('AJ TV device registration:',deviceData.error||'Could not register this device.')}else{S.deviceStatus=null;if(deviceData.replacedDevice)notice('Device limit reached. Your least recently used device was replaced with this device.');if(S.page==='device-limit'){S.page='home';render()}}}catch(error){console.warn('AJ TV device registration:',error)}}
function scrollToPendingProfilePlans(){if(sessionStorage.getItem('aj-scroll-profile-plans')!=='1')return;sessionStorage.removeItem('aj-scroll-profile-plans');requestAnimationFrame(()=>{const target=$('#profilePlans')||$('.welcome-plans')||$('.auth-panel');target?.scrollIntoView({behavior:'smooth',block:'start'})})}
async function loadProfile(){const token=await refreshAuthSession();if(!token){startPresence();S.profile=null;S.profileLoading=false;render();scrollToPendingProfilePlans();return}startPresence();const hadProfile=!!S.profile;if(!hadProfile){S.profileLoading=true;render()}try{const r=await fetchApi('/api/billing?action=me',{headers:{Authorization:'Bearer '+token},cache:'no-store'});const d=await responseJson(r);if(!r.ok)throw Error(d.error||'Please sign in again.');S.profile=d;S.profileLoading=false;if(S.profile.isNewUser&&!S.profile.onboardingCompleted)S.page='welcome-subscription';render();scrollToPendingProfilePlans();registerProfileDevice(token);syncExistingAppPush(token);if(Capacitor.getPlatform()==='android'&&localStorage.getItem('aj-native-push-consent')==='granted')enableNativeAjPush(false);const pending=(d.payments||[]).find(p=>['pending','review_required','processing'].includes(String(p.status||'')));if(pending&&!S.paymentWatchTx)watchPremiumPayment(pending.tx_ref)}catch(e){S.profileLoading=false;if(!S.profile)S.profile=null;notice(e.message||'Could not load your profile.');render()}}
function getDeviceId(){let id=localStorage.getItem('aj-device-id');if(!id){id=crypto.randomUUID?crypto.randomUUID():'aj-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);localStorage.setItem('aj-device-id',id)}return id}
function getDeviceLabel(){const ua=navigator.userAgent||'';const mobile=/Android|iPhone|iPad/i.test(ua);return (mobile?'Mobile device':'Web browser')+' · '+(navigator.platform||'Device').slice(0,32)}
async function completeOnboarding(){const token=await refreshAuthSession();if(!token)return notice('Please sign in again.');try{const r=await fetchApi('/api/billing?action=complete-onboarding',{method:'POST',headers:{Authorization:'Bearer '+token}});const d=await responseJson(r);if(!r.ok)throw Error(d.error||'Could not finish welcome setup.');if(S.profile){S.profile.isNewUser=false;S.profile.onboardingCompleted=true}S.page='home';render();notice('Welcome to AJ TV. Enjoy exploring!')}catch(e){notice(e.message||'Could not finish setup.')}}
function welcomeSubscriptionPage(){const plans=S.profile?.plans||{};return '<header class="pagehead welcome-head"><span class="eyebrow">YOUR AJ TV JOURNEY STARTS HERE</span><h1>Welcome to AJ TV!</h1><p>Your account is ready. Discover worldwide radio, explore live television and choose the subscription that fits how you watch.</p></header><section class="welcome-hero"><div class="welcome-brand">AJ <b>TV</b></div><h2>One app. A world of entertainment.</h2><p>Listen to radio from around the world, discover TV channels, save favourites and receive app updates.</p><div class="welcome-feature-grid"><div><b>◉ Worldwide radio</b><small>Explore stations by country and genre.</small></div><div><b>▣ TV discovery</b><small>Browse sports, movies and more.</small></div><div><b>♛ Premium access</b><small>Eligible subscriptions unlock AJ TV premium features.</small></div></div></section><section class="welcome-plans"><span class="eyebrow">CHOOSE YOUR EXPERIENCE</span><h2>Subscription plans</h2><p class="profile-muted">Subscriptions unlock eligible premium features. You can also continue on the free plan.</p><div class="profile-plans">'+Object.entries(plans).map(([k,p])=>'<div class="profile-plan"><b>'+esc(p.label)+'</b><strong>UGX '+Number(p.price).toLocaleString()+'</strong><em class="plan-deal">'+esc(planDeal(k))+'</em><small>'+(p.days?p.days+' days':'Lifetime access')+' · Up to '+Number(p.max_devices||1)+' device'+(Number(p.max_devices||1)===1?'':'s')+'</small><button data-welcome-plan="'+esc(k)+'">Choose plan</button></div>').join('')+'</div><button class="profile-secondary welcome-free" id="welcomeFreePlan">Continue with free plan</button><small class="welcome-note">You can upgrade or change your plan later from your Profile.</small></section>'}
function deviceLimitPage(){const d=S.deviceStatus||{},devices=d.devices||[];return '<header class="pagehead"><span class="eyebrow">DEVICE LIMIT</span><h1>Manage your AJ TV devices</h1><p>This subscription has reached its device limit. Remove a device you no longer use, then try again.</p></header><section class="profile-panel"><h2>'+Number(d.limit||1)+' device limit</h2><p class="profile-muted">Registered devices: '+devices.length+' / '+Number(d.limit||1)+'</p><div class="device-list">'+devices.map(x=>'<div class="device-row"><span><b>'+esc(x.label||'AJ TV device')+'</b><small>Last active '+esc(x.last_seen?new Date(x.last_seen).toLocaleString():'—')+'</small></span><button class="profile-secondary" data-remove-device="'+esc(x.id)+'">Remove</button></div>').join('')+'</div><button id="deviceLimitSignOut" class="profile-secondary">Sign out</button></section>'}
async function saveAppPushSubscription(subscription,token){const saved=await fetchApi('/api/push?action=subscribe',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({subscription:subscription.toJSON()})}),data=await responseJson(saved);if(!saved.ok)throw Error(data.error||'Could not save notification settings.');return data}
async function syncExistingAppPush(token){try{if(!token||!('serviceWorker'in navigator)||!('PushManager'in window)||!('Notification'in window)||Notification.permission!=='granted')return;const registration=await navigator.serviceWorker.ready,subscription=await registration.pushManager.getSubscription();if(!subscription)return;await saveAppPushSubscription(subscription,token);const button=$('#enablePushNotifications');if(button)button.textContent='Notifications enabled ✓'}catch(error){console.warn('AJ TV push subscription sync failed:',error)}}
let ajNativePushListenersReady=false;
async function enableNativeAjPush(requestPermission=true){
 if(Capacitor.getPlatform()!=='android')return;
 if(!requestPermission&&localStorage.getItem('aj-native-push-consent')!=='granted')return;
 const token=await refreshAuthSession();
 if(!token){S.page='profile';render();notice('Sign in before enabling AJ TV notifications.');return}
 try{
  if(!ajNativePushListenersReady){
   await PushNotifications.addListener('registration',async result=>{
    try{
     if(Capacitor.getPlatform()!=='android'||localStorage.getItem('aj-native-push-consent')!=='granted')return;
     const current=await refreshAuthSession();
     if(!current)return;
     const response=await fetchApi('/api/push?action=native-subscribe',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+current},body:JSON.stringify({token:result.value,platform:Capacitor.getPlatform(),deviceId:getDeviceId(),deviceLabel:getDeviceLabel()})});
     const data=await responseJson(response);
     if(!response.ok)throw Error(data.error||'Could not register this phone for AJ TV notifications.');
     const button=$('#enablePushNotifications');if(button)button.textContent='Notifications enabled ✓';
     notice('AJ TV phone notifications are enabled.');
    }catch(error){notice(error.message||'Could not save your notification registration.')}
   });
   await PushNotifications.addListener('registrationError',error=>notice('AJ TV notification registration failed: '+(error?.error||'Please try again.')));
   await PushNotifications.addListener('pushNotificationReceived',notification=>{notice(notification?.title||'New AJ TV notification');loadNotifications()});
   await PushNotifications.addListener('pushNotificationActionPerformed',action=>{const target=action?.notification?.data?.url||action?.notification?.data?.target_url||'/';if(target.startsWith('/')){location.href=target}else{location.href='/'}});
   if(Capacitor.getPlatform()==='android')await PushNotifications.createChannel({id:'aj-tv-updates',name:'AJ TV Updates',description:'New movies, channels and important AJ TV alerts',importance:5,visibility:1,sound:'default',vibration:true});
   ajNativePushListenersReady=true;
  }
  let permission=await PushNotifications.checkPermissions();
  if(permission.receive!=='granted'&&requestPermission)permission=await PushNotifications.requestPermissions();
  if(permission.receive!=='granted'){
   localStorage.removeItem('aj-native-push-consent');
   if(permission.receive==='denied'){
    localStorage.removeItem('aj-native-push-prompt-choice');
    let overlay=document.getElementById('ajNativePushSettingsPrompt');
    if(!overlay){
     overlay=document.createElement('div');overlay.id='ajNativePushSettingsPrompt';overlay.className='aj-push-overlay';
     overlay.innerHTML='<section class="aj-push-dialog" role="dialog" aria-modal="true"><div class="aj-push-symbol">🔔</div><h2>Allow AJ TV notifications</h2><p>Notifications are currently blocked on this phone. Open Android settings and switch on notifications for AJ TV so you can receive alerts when the app is closed.</p><button type="button" id="ajOpenPushSettings" class="profile-primary">Open notification settings</button><button type="button" id="ajClosePushSettings" class="profile-secondary">Later</button></section>';
     document.body.appendChild(overlay);
     overlay.querySelector('#ajOpenPushSettings').onclick=async()=>{try{await AJSettings.openNotificationSettings();overlay.remove()}catch(error){notice(error?.message||'Open Android Settings → Apps → AJ TV → Notifications.')}};
     overlay.querySelector('#ajClosePushSettings').onclick=()=>overlay.remove();
    }
   }else notice('Please allow AJ TV notifications when Android asks.');
   return;
  }
  localStorage.setItem('aj-native-push-consent','granted');
  await PushNotifications.register();
  notice('Registering this phone for AJ TV notifications…');
 }catch(error){notice(error?.message||'Could not enable phone notifications.')}
}
async function enableAppPush(){if(Capacitor.getPlatform()==='android'){await enableNativeAjPush(true);return}try{if(!('serviceWorker'in navigator)||!('PushManager'in window)||!('Notification'in window))throw Error('Push notifications are not supported in this browser. Open AJ TV in Chrome and install it from the browser menu.');const token=await refreshAuthSession();if(!token){S.page='profile';render();notice('Sign in before enabling notifications.');return}let permission=Notification.permission;if(permission!=='granted'){if(permission==='denied')throw Error('Notifications are blocked for AJ TV. Open Chrome → Site settings → radio.asabajumah.top → Notifications → Allow, then reload.');permission=await Notification.requestPermission()}if(permission!=='granted')throw Error('Notification permission was not granted. Allow notifications for radio.asabajumah.top in your browser settings.');const keyResponse=await fetchApi('/api/push?action=public-key',{cache:'no-store'}),keyData=await responseJson(keyResponse);if(!keyResponse.ok)throw Error(keyData.error||'Push service is not configured.');const applicationServerKey=Uint8Array.from(atob(keyData.publicKey.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(keyData.publicKey.length/4)*4,'=')),x=>x.charCodeAt(0));await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});const registration=await navigator.serviceWorker.ready;if(!registration.active)throw Error('AJ TV notification service is still starting. Reload the page and try again.');let subscription=await registration.pushManager.getSubscription();if(subscription){const oldKey=subscription.options?.applicationServerKey;if(oldKey&&oldKey.byteLength&&oldKey.byteLength!==applicationServerKey.byteLength){await subscription.unsubscribe();subscription=null}}if(!subscription)subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});await saveAppPushSubscription(subscription,token);const button=$('#enablePushNotifications');if(button)button.textContent='Notifications enabled ✓';notice('AJ TV notifications enabled on this device. Keep notifications allowed in your browser settings.')}catch(e){notice(e.message||'Could not enable notifications.')}}
function moviePoster(x){const premium=!!x.is_premium,vj=x.vj_name||'',dl=directDownloadUrl(x);return '<article class="poster-card movie-poster"><button class="poster-open" data-movie-play="'+esc(x.id)+'" aria-label="Open '+esc(x.title)+'"><img src="'+esc(poster(x))+'" data-site-icon="'+esc(officialSiteIcon(x))+'" alt="'+esc(x.title)+'" loading="lazy"><span class="poster-ribbon '+(premium&&!premiumAllowed()?'gold':'')+'">'+(premium&&!premiumAllowed()?'PREMIUM':'AJ TV')+'</span>'+(vj?'<span class="vj-badge">VJ '+esc(vj)+'</span>':'')+(Number(x.season_number)>0?'<span class="series-episode-count">PART '+esc(x.season_number)+'</span>':'')+(premium&&!premiumAllowed()?'<span class="poster-lock">♛ PREMIUM</span>':'')+'</button>'+(dl?'<button class="poster-download" data-download-url="'+esc(dl)+'" data-download-name="'+esc(x.title)+'" aria-label="Download '+esc(x.title)+'" title="Download">'+I.download+'</button>':'')+'<div class="poster-caption"><b>'+esc(x.title)+'</b><small>'+esc(x.release_year||x.genre||x.language||'Movie')+'</small></div></article>'}
function seriesPoster(x){const count=(S.episodes||[]).filter(e=>String(e.series_id)===String(x.id)).length;return '<article class="poster-card series-poster"><button class="poster-open" data-series-open="'+esc(x.id)+'" aria-label="Open series '+esc(x.title)+'"><img src="'+esc(poster(x))+'" data-site-icon="'+esc(officialSiteIcon(x))+'" alt="'+esc(x.title)+'" loading="lazy"><span class="poster-ribbon">SERIES</span>'+(x.vj_name?'<span class="vj-badge">VJ '+esc(x.vj_name)+'</span>':'')+'<span class="series-episode-count">'+count+' EPISODES</span></button><div class="poster-caption"><b>'+esc(x.title)+'</b><small>'+esc(x.release_year||x.genre||'Series')+'</small></div></article>'}
function seriesModal(){const s=S.seriesActive;if(!s)return '';const eps=(S.episodes||[]).filter(e=>String(e.series_id)===String(s.id)).sort((a,b)=>(Number(a.season_number||1)-Number(b.season_number||1))||(Number(a.episode_number||0)-Number(b.episode_number||0)));const seasons=[...new Set(eps.map(e=>Number(e.season_number||1)))];return '<div class="series-detail-modal" role="dialog" aria-modal="true"><div class="series-detail-head"><div><span class="section-kicker">AJ TV SERIES</span><h2>'+esc(s.title)+'</h2><p>'+esc(s.description||'Select an episode to start watching.')+'</p></div><button type="button" data-series-close aria-label="Close series">×</button></div><div class="series-detail-meta">'+(s.vj_name?'<span>VJ '+esc(s.vj_name)+'</span>':'')+'<span>'+eps.length+' episodes</span><span>'+esc(s.release_year||'')+'</span></div>'+seasons.map(season=>'<section class="series-season"><h3>Season '+season+'</h3><div class="series-episode-list">'+eps.filter(e=>Number(e.season_number||1)===season).map(e=>'<article class="series-episode"><button class="series-episode-play" data-episode-play="'+esc(e.id)+'"><img src="'+esc(poster(e)||poster(s))+'" alt=""><span><b>Episode '+esc(e.episode_number||'—')+': '+esc(e.episode_title||e.title)+'</b><small>'+esc(e.description||'Watch episode')+'</small></span><strong>▶</strong></button>'+(directDownloadUrl(e)?'<button class="poster-download" data-download-url="'+esc(directDownloadUrl(e))+'" data-download-name="'+esc((s.title||'Series')+' S'+(e.season_number||1)+'E'+(e.episode_number||''))+'" aria-label="Download episode">'+I.download+'</button>':'')+'</article>').join('')+'</div></section>').join('')+(eps.length?'':'<p class="empty">Episodes will appear here when the administrator adds them.</p>')+'</div><div class="series-detail-backdrop" data-series-close></div>'}
function radioPoster(x){return '<article class="poster-card radio-poster"><button class="poster-open" data-play="'+esc(x.stationuuid)+'" aria-label="Listen to '+esc(x.name)+'"><img src="'+esc(logo(x))+'" data-site-icon="'+esc(officialSiteIcon(x))+'" alt="'+esc(x.name)+'" loading="lazy"><span class="poster-ribbon">LIVE RADIO</span><span class="poster-play-icon">▶</span></button><div class="poster-caption"><b>'+esc(x.name)+'</b><small>'+esc(x.country||'Worldwide')+'</small></div></article>'}
function tvPoster(x){const premium=!!x.isPremium||isPremiumChannel(x);const available=!!(x.streamUrl||x.embedUrl);return '<article class="poster-card tv-poster"><button class="poster-open" data-tvplay="'+esc(x.id)+'" aria-label="Watch '+esc(cleanChannelName(x.name))+'"><img src="'+esc(logo(x))+'" data-site-icon="'+esc(officialSiteIcon(x))+'" alt="'+esc(x.name)+'" loading="lazy"><span class="poster-ribbon '+(premium?'gold':'')+'">'+(premium?'PREMIUM':'LIVE TV')+'</span>'+(premium&&!premiumAllowed()?'<span class="poster-lock">♛ PREMIUM</span>':'')+'<span class="poster-play-icon">▶</span></button><div class="poster-caption"><b>'+esc(cleanChannelName(x.name))+'</b><small>'+esc(x.country||x.category||'Live TV')+(available?'':' · Link unavailable')+'</small></div></article>'}
function searchPage(){const q=String(S.globalSearch||'').trim();const tab=S.searchType||'all';const movies=(S.movies||[]).filter(x=>!q||(x.title||'').toLowerCase().includes(q.toLowerCase())||(x.genre||'').toLowerCase().includes(q.toLowerCase())||(tab==='vj'&&(x.vj_name||'').toLowerCase().includes(q.toLowerCase().replace(/^vj\s+/i,''))));const series=(S.series||[]).filter(x=>!q||(x.title||'').toLowerCase().includes(q.toLowerCase())||(x.genre||'').toLowerCase().includes(q.toLowerCase())||(tab==='vj'&&(x.vj_name||'').toLowerCase().includes(q.toLowerCase().replace(/^vj\s+/i,''))));const tv=S.tv.filter(x=>!q||(x.name||'').toLowerCase().includes(q.toLowerCase())||(x.country||'').toLowerCase().includes(q.toLowerCase())||(x.category||'').toLowerCase().includes(q.toLowerCase()));const radio=S.searchStations||[];const section=(label,items,renderer,type)=>'<section class="unified-search-section"><div class="unified-search-heading"><b>'+label+'</b><span>'+items.length+' results</span></div><div class="poster-grid">'+(items.length?items.map(renderer).join(''):'<p class="empty">No matching '+type+' found.</p>')+'</div></section>';return '<div class="unified-search-page"><div class="unified-search-bar"><span>'+I.search+'</span><input id="globalSearchInput" value="'+esc(S.globalSearch||'')+'" placeholder="Search movies, series, VJ names, TV channels and radio…" autocomplete="off"><button id="globalSearchGo">Search</button></div><div class="unified-search-tabs">'+[['all','All'],['movie','Movies'],['series','Series'],['vj','VJs'],['tv','TV'],['radio','Radio']].map(([k,n])=>'<button data-search-type="'+k+'" class="'+(tab===k?'active':'')+'">'+n+'</button>').join('')+'</div>'+(q?((tab==='all'||tab==='movie')?section('Movies',movies.slice(0,60),moviePoster,'movies'):'')+((tab==='all'||tab==='series'||tab==='vj')?section(tab==='vj'?'Series by this VJ':'Series',series.slice(0,60),seriesPoster,'series'):'')+((tab==='all'||tab==='vj')?section('Movies by this VJ',movies.slice(0,60),moviePoster,'movies'):'')+((tab==='all'||tab==='tv')?section('TV Channels',tv.slice(0,60),tvPoster,'TV channels'):'')+((tab==='all'||tab==='radio')?section('Radio Stations',radio.slice(0,60),radioPoster,'radio stations'):''):'<p class="unified-search-hint">Search once to discover movies, live TV channels and radio stations together.</p>')+'</div>'}
async function runUnifiedSearch(query){S.globalSearch=String(query||'').trim();S.searchStations=[];render();if(!S.globalSearch)return;try{const params=new URLSearchParams({name:S.globalSearch,limit:'60',order:'clickcount',reverse:'true',hidebroken:'true'});S.searchStations=await api('/stations/search?'+params)}catch{S.searchStations=(S.stations||[]).filter(x=>(x.name||'').toLowerCase().includes(S.globalSearch.toLowerCase()))}render()}
function page(){if(S.deviceStatus&&S.page!=='device-limit')return deviceLimitPage();if(S.page==='welcome-subscription')return welcomeSubscriptionPage();if(S.page==='device-limit')return deviceLimitPage();if(S.page==='profile')return profilePage();if(S.page==='home')return professionalHome(S,{radioCard:card,tvCard,esc,icons:I,moviePoster,radioPoster,tvPoster,seriesPoster});
if(S.page==='movies'){const movies=S.movies||[];return '<header class="pagehead"><h1>Movies</h1></header><div class="poster-grid movie-poster-grid">'+(movies.map(moviePoster).join('')||'<p class="empty">No movies have been published yet.</p>')+'</div>';}
if(S.page==='movie-requests'){return '<header class="pagehead"><span class="eyebrow">AJ TV COMMUNITY</span><h1>Request a Movie</h1><p>Can’t find the movie you want? Send us the title and our team will review your request.</p></header><section class="movie-request-panel movie-request-page"><h2>Tell us what you want to watch</h2><p>Submit a title, and optionally include its release year and any details that help us identify it.</p><form id="movieRequestForm"><label for="movieRequestTitle">Movie title</label><input id="movieRequestTitle" maxlength="180" required placeholder="Enter movie title"><label for="movieRequestYear">Release year (optional)</label><input id="movieRequestYear" type="number" min="1900" max="2100" placeholder="e.g. 2024"><label for="movieRequestNotes">Additional details (optional)</label><textarea id="movieRequestNotes" maxlength="500" rows="4" placeholder="Language, actors, version or other details"></textarea><button class="profile-primary" type="submit">Send movie request</button></form></section><p class="movie-request-footnote">You can follow updates about your request in Notifications.</p>';}
if(S.page==='series'){const series=S.series||[];return '<div class="poster-grid series-poster-grid">'+(series.map(seriesPoster).join('')||'<p class="empty">No series have been published yet.</p>')+'</div>'; } if(S.page==='notifications'){return '<header class="pagehead"><h1>Notifications</h1></header><section class="notifications-page">'+(S.notifications||[]).map(n=>'<article class="notification-item '+(n.is_read?'read':'unread')+'"><div><b>'+esc(n.title)+'</b><p>'+esc(n.body)+'</p><small>'+new Date(n.created_at).toLocaleString()+'</small></div>'+(n.is_read?'<span>Seen</span>':'<button data-notification-read="'+esc(n.id)+'">Mark as read</button>')+'</article>').join('')+' </section>';}
if(S.page==='radio')return `<div class="poster-grid radio-poster-grid">${S.stations.map(radioPoster).join('')||'<p class="empty">No radio stations loaded yet.</p>'}</div>`;
if(S.page==='premium'){const premiumMovies=(S.movies||[]).filter(x=>x.is_premium);const premiumTV=S.tv.filter(c=>!!c.isPremium||isPremiumChannel(c));return `<section class="premium-poster-section"><div class="premium-section-heading"><b>Premium Movies</b><span>${premiumMovies.length} titles</span></div><div class="poster-grid premium-poster-grid">${premiumMovies.map(moviePoster).join('')||'<p class="empty">Premium movies will appear here when published.</p>'}</div></section><section class="premium-poster-section"><div class="premium-section-heading"><b>Premium TV Channels</b><span>${premiumTV.length} channels</span></div><div class="poster-grid premium-poster-grid">${premiumTV.map(tvPoster).join('')||'<p class="empty">Premium TV channels will appear when the channel guide has loaded.</p>'}</div></section><p class="notice">AJ TV subscription access does not replace a broadcaster subscription or grant streaming rights. Only watch content AJ TV is authorized to distribute.</p>`;}
if(S.page==='tv'){const list=S.tv.slice(0,S.tvLimit);if(list.length)return `<header class="pagehead"><h1>TV Channels</h1></header><div class="poster-grid radio-poster-grid tv-poster-grid">${list.map(tvPoster).join('')}</div>${list.length<S.tv.length?'<button class="load-more-tv" id="loadMoreTV">Load more channels</button>':''}`;const message=S.tvWorldLoading?'Loading channels…':S.tvWorldError?'Channel list could not be refreshed. Check your connection and retry.':'TV channel cards will appear here when available.';return `<header class="pagehead"><h1>TV Channels</h1></header><section class="tv-empty-state"><p>${message}</p><button class="profile-primary" id="loadWorldTV" ${S.tvWorldLoading?'disabled':''}>${S.tvWorldLoading?'Loading…':'Refresh channels'}</button></section>`;}
if(S.page==='search')return searchPage();
if(S.page==='iptv')return iptvPage();
if(S.page==='favorites'){let a=S.stations.filter(x=>S.fav.has(x.stationuuid));return `<header class="pagehead"><h1>Favourites</h1><p>Saved on this device.</p></header><div class="grid">${a.map(card).join('')||'<p class="empty">Tap the heart on a station to save it here.</p>'}</div>`}
let text={about:['About AJ TV','AJ TV is a worldwide entertainment discovery app for television and radio. Browse channels, discover broadcasters, listen to radio and save favourites. Some channels are marked Premium and require an active AJ TV subscription. Channel availability, streaming rights and playback are controlled by each broadcaster. AJ TV is not affiliated with third-party broadcasters.'],contact:['Contact Us','For support, channel corrections, removal requests, licensing questions or partnership enquiries, email <a href="mailto:kyakapeyawap@gmail.com">kyakapeyawap@gmail.com</a>.'],disclaimer:['Disclaimer','Radio streams are supplied by third-party stations and may stop working, change URL or be unavailable in some regions. Logos, names and trademarks belong to their owners. Television links are provided for convenience. AJ Radio & TV does not host or claim ownership of third-party broadcasts. Only add streams you own or are authorized to distribute.']}[S.page];return `<header class="pagehead"><span class="eyebrow">AJ RADIO & TV</span><h1>${text[0]}</h1></header><div class="prose">${text[1]}</div>`}
function channelTicker(){const channels=S.tv.filter(c=>c.name).slice(0,60);if(!channels.length)return '';const items=[...channels,...channels];return `<div class="channel-ticker"><div class="ticker-label"><span class="live-dot"></span><b>LIVE TV</b><small>WORLDWIDE</small></div><div class="ticker-window"><div class="ticker-track">${items.map(c=>`<button class="ticker-channel" data-tv-ticker="${esc(c.id)}" aria-label="Open ${esc(cleanChannelName(c.name))}"><img src="${esc(logo(c))}" data-site-icon="${esc(officialSiteIcon(c))}" alt="" loading="lazy"><span>${esc(cleanChannelName(c.name))}</span><small>${esc(c.country||'Worldwide')}</small></button>`).join('')}</div></div></div>`}
let homeRevealTimer=null;
function installContentImageFallbacks(){document.querySelectorAll('#app img').forEach(img=>{img.onerror=()=>{const siteIcon=img.dataset.siteIcon||'';if(siteIcon&&img.dataset.ajSiteIconTried!=='1'&&siteIcon!==img.src){img.dataset.ajSiteIconTried='1';img.src=siteIcon;return}if(img.dataset.ajFallbackApplied==='1'){img.style.visibility='hidden';return}img.dataset.ajFallbackApplied='1';img.src=AJ_APP_LOGO}})}
function render(forcePlayerReload=false){const activePlayer=document.querySelector('#tvModal');if(activePlayer&&!forcePlayerReload)return;if(S.page!==lastRenderedPage){if(restoringNativePage)restoringNativePage=false;else if(lastRenderedPage&&lastRenderedPage!==S.page){nativePageHistory.push(lastRenderedPage);if(nativePageHistory.length>40)nativePageHistory.shift()}lastRenderedPage=S.page;}sessionStorage.setItem('aj-tv-page',S.page);if(!homeRevealTimer)homeRevealTimer=setInterval(()=>{if(S.page==='home'){if((S.trending?.length||S.homeBannerCount||0)>1){const count=S.trending?.length||S.homeBannerCount;S.trendingIndex=((S.trendingIndex||0)+1)%count;render()}else if(S.homePicks?.length&&(S.homeVisibleCount||1)<S.homePicks.length){S.homeVisibleCount=(S.homeVisibleCount||1)+1;render()}}},5000);document.documentElement.dataset.theme=S.theme;$('#app').innerHTML=`<header class="top"><button class="brand brand-wordmark" data-page="home"><img class="brand-logo" src="${AJ_APP_LOGO}" alt="AJ TV logo" onerror="this.onerror=null;this.src='/icons/aj-tv-icon.svg'"><span>AJ <b>RADIO & TV</b><small>STREAM THE WORLD</small></span></button><div class="top-actions"><button id="notificationsToggle" class="header-notifications-icon" aria-label="Notifications">🔔<span class="notification-count">${S.notificationUnread||''}</span></button><button id="searchToggle" class="header-search-icon" aria-label="Open search" aria-expanded="${S.searchOpen}">${I.search}</button><button id="theme" aria-label="Toggle theme">${S.theme==='dark'?I.sun:I.moon}</button><button id="menu" aria-label="Open menu">☰</button></div></header>${channelTicker()}<div class="connection-status ${navigator.onLine?'online':'offline'}" role="status">${navigator.onLine?'● ONLINE · LIVE SERVICES AVAILABLE':'● OFFLINE MODE · SAVED CHANNELS AVAILABLE'}</div><div class="layout">${nav()}<main>${page()}</main></div>${player()}${tvPlayer()}${seriesModal()}${Capacitor.isNativePlatform()?"":`<footer class="aj-site-footer"><div class="aj-footer-links"><a href="/about">About AJ TV</a><a href="/contact">Contact</a><a href="/privacy-policy">Privacy Policy</a><a href="/terms">Terms of Service</a><a href="/copyright">Copyright &amp; DMCA</a><a href="/content-complaints">Content Complaints</a><a href="/disclaimer">Disclaimer</a><a href="/advertising">Advertising Disclosure</a><a href="/cookie-policy">Cookie Policy</a><a href="/download">Download AJ TV</a></div><div>© ${new Date().getFullYear()} AJ Radio & TV <span>Listen worldwide · Watch officially</span></div></footer>`}<nav class="mobile-nav">${[['home','Home'],['tv','TV'],['movies','Movies'],['series','Series'],['premium','Premium']].map(([p,n])=>`<button data-page="${p}" class="${S.page===p?'active':''}">${I[p]||I.heart}<small>${n}</small></button>`).join('')}<button data-page="profile" class="mobile-account" aria-label="Profile">${I.user}<small>Profile</small></button></nav>`;installContentImageFallbacks();bind();syncBannerAds(!!S.profile?.adFree);if(S.page==='iptv')bindIptv(notice,render)}
function trackPlay(type,item){if(!item)return Promise.resolve(false);return fetchApi('/api/trending',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type,id:String(item.id||item.stationuuid||''),title:String(item.title||item.name||'').slice(0,180),image:String(item.image||item.backdrop_url||item.poster_url||item.logoUrl||item.favicon||''),country:String(item.country||item.language||'').slice(0,100)})}).then(r=>r.ok).catch(()=>false)}
function play(s){if(!s?.url_resolved)return notice('No playable stream URL for this station.');setContentSeoRoute({name:s.name,description:s.description},'radio');S.current=s;audio.src=s.url_resolved;audio.play().then(()=>{S.playing=true;trackPlay('radio',{...s,id:s.stationuuid}).then(ok=>ok?loadTrending().then(render):null);render()}).catch(()=>notice('Stream unavailable or blocked.'))}
let ajPullRefreshInstalled=false;
function installPullToRefresh(){
 if(ajPullRefreshInstalled)return;ajPullRefreshInstalled=true;
 let startY=0,lastY=0,tracking=false,indicator=null;
 const atTop=()=>((document.scrollingElement?.scrollTop??window.scrollY??0)<=2);
 const clear=()=>{tracking=false;if(indicator){indicator.remove();indicator=null}};
 const show=(distance)=>{
  if(!indicator){indicator=document.createElement('div');indicator.className='aj-pull-refresh-indicator';indicator.setAttribute('role','status');document.body.append(indicator)}
  indicator.textContent=distance>=88?'↑ Release to refresh':'↓ Pull down to refresh';
  indicator.style.transform='translate(-50%,'+Math.min(30,Math.max(0,distance*.32))+'px)';
 };
 window.addEventListener('touchstart',event=>{
  if(event.touches.length!==1||!atTop()||document.querySelector('.tv-modal,.iptv-player-modal')){tracking=false;return}
  startY=lastY=event.touches[0].clientY;tracking=true;
 },{passive:true});
 window.addEventListener('touchmove',event=>{
  if(!tracking||event.touches.length!==1)return;
  lastY=event.touches[0].clientY;
  const distance=lastY-startY;
  if(distance>8&&atTop())show(distance);
  else if(distance<0)clear();
 },{passive:true});
 window.addEventListener('touchend',()=>{
  if(!tracking)return;
  const distance=lastY-startY;
  if(distance>=88&&atTop()&&!document.querySelector('.tv-modal,.iptv-player-modal')){
   tracking=false;
   if(indicator)indicator.textContent='Refreshing AJ TV…';
   window.location.reload();
   return;
  }
  clear();
 },{passive:true});
 window.addEventListener('touchcancel',clear,{passive:true});
}
function bind(){installPullToRefresh();if(!window.ajPlaybackDelegationInstalled){window.ajPlaybackDelegationInstalled=true;document.addEventListener('click',event=>{const target=event.target instanceof Element?event.target.closest('[data-movie-play],[data-tvplay],[data-play],[data-tv-ticker],[data-episode-play],[data-player-movie],[data-player-channel],[data-player-part]'):null;if(!target)return;const attr=target.dataset;if(target.disabled)return;let handled=false;const openMovie=movie=>{if(!movie)return;handled=true;openTV({id:'movie-'+movie.id,isMovie:true,isPremium:!!movie.is_premium,name:movie.title,country:movie.language||'Movies',language:movie.language,category:movie.genre||'Movie',genre:movie.genre,releaseYear:movie.release_year,description:movie.description,streamUrl:movie.video_url,downloadUrl:movie.download_url,vjName:movie.vj_name,logoUrl:movie.poster_url,moviePart:movie.season_number||1})};if(attr.moviePlay){openMovie((S.movies||[]).find(x=>String(x.id)===String(attr.moviePlay)))}else if(attr.tvplay){const c=(S.tv||[]).find(x=>String(x.id)===String(attr.tvplay));if(c){handled=true;openTV(c)}}else if(attr.play){const station=(S.stations||[]).find(x=>String(x.stationuuid)===String(attr.play));if(station){handled=true;play(station)}}else if(attr.tvTicker){const c=(S.tv||[]).find(x=>String(x.id)===String(attr.tvTicker));if(c){handled=true;S.page='tv';openTV(c)}}else if(attr.episodePlay){const episode=(S.episodes||[]).find(x=>String(x.id)===String(attr.episodePlay));const series=(S.series||[]).find(x=>String(x.id)===String(episode?.series_id));if(episode&&series){handled=true;S.seriesActive=null;openTV({id:'movie-'+episode.id,isMovie:true,isEpisode:true,name:episode.episode_title||episode.title,country:series.title,seriesTitle:series.title,episodeNumber:episode.episode_number,seasonNumber:episode.season_number,language:series.language,category:series.genre||'Series',genre:series.genre,releaseYear:episode.release_year||series.release_year,description:episode.description||series.description,streamUrl:episode.video_url,downloadUrl:episode.download_url,vjName:episode.vj_name||series.vj_name,logoUrl:episode.poster_url||series.poster_url,isPremium:!!(episode.is_premium||series.is_premium)})}}else if(attr.playerMovie||attr.playerPart){openMovie((S.movies||[]).find(x=>String(x.id)===String(attr.playerMovie||attr.playerPart)))}else if(attr.playerChannel){const c=(S.tv||[]).find(x=>String(x.id)===String(attr.playerChannel));if(c){handled=true;openTV(c)}}if(handled){event.preventDefault();event.stopPropagation();event.stopImmediatePropagation()}},true)}}$('#toggleProfilePassword')?.addEventListener('click',()=>{const field=$('#profilePassword');const button=$('#toggleProfilePassword');if(!field||!button)return;const visible=field.type==='password';field.type=visible?'text':'password';button.setAttribute('aria-label',visible?'Hide password':'Show password');button.setAttribute('aria-pressed',String(visible));button.title=visible?'Hide password':'Show password';button.innerHTML=visible?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a15.7 15.7 0 0 1-3.1 3.9M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7a10.7 10.7 0 0 0 3-.4"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';});document.querySelectorAll('[data-series-open]').forEach(b=>b.onclick=()=>{S.seriesActive=S.series.find(x=>String(x.id)===b.dataset.seriesOpen)||null;if(S.seriesActive)setContentSeoRoute(S.seriesActive,'series');render()});document.querySelectorAll('[data-series-close]').forEach(b=>b.onclick=()=>{S.seriesActive=null;resetContentSeoRoute();render()});document.querySelectorAll('[data-episode-play]').forEach(b=>b.onclick=()=>{const e=S.episodes.find(x=>String(x.id)===b.dataset.episodePlay),s=S.series.find(x=>String(x.id)===String(e?.series_id));if(!e||!s)return;S.seriesActive=null;openTV({id:'movie-'+e.id,isMovie:true,isEpisode:true,name:(e.episode_title||e.title),country:s.title,seriesTitle:s.title,episodeNumber:e.episode_number,seasonNumber:e.season_number,language:s.language,category:s.genre||'Series',genre:s.genre,releaseYear:e.release_year||s.release_year,description:e.description||s.description,streamUrl:e.video_url,downloadUrl:e.download_url,vjName:e.vj_name||s.vj_name,logoUrl:e.poster_url||s.poster_url,seasonNumber:e.season_number,episodeNumber:e.episode_number,isPremium:!!(e.is_premium||s.is_premium)})});document.querySelectorAll('[data-download-url]').forEach(b=>b.onclick=async e=>{e.stopPropagation();let allowed=premiumAllowed();if(!allowed&&(localStorage.getItem('aj_access_token')||sessionStorage.getItem('aj_access_token'))){try{const token=await refreshAuthSession();const r=await fetchApi('/api/billing?action=me',{headers:{Authorization:'Bearer '+token}});if(r.ok){S.profile=await r.json();allowed=premiumAllowed()}}catch{}}if(!allowed){notice('Downloads are for premium members only. Please buy a subscription plan to download.');return}downloadContent(b.dataset.downloadUrl,b.dataset.downloadName||'AJ-TV-download',b)});document.querySelectorAll('[data-notification-read]').forEach(b=>b.onclick=()=>markNotificationRead(b.dataset.notificationRead));$('#notificationsToggle')?.addEventListener('click',async()=>{S.page='notifications';await markAllNotificationsRead();await loadNotifications();render()});$('#movieRequestForm')?.addEventListener('submit',async e=>{e.preventDefault();const b=e.submitter;if(b){b.disabled=true;b.textContent='Sending…'}await requestMovie($('#movieRequestTitle').value,$('#movieRequestYear').value,$('#movieRequestNotes').value);if(b){b.disabled=false;b.textContent='Send movie request'}});document.querySelectorAll('[data-trending-index]').forEach(b=>b.onclick=()=>{S.trendingIndex=Number(b.dataset.trendingIndex)||0;render()});document.querySelector('[data-trending-play]')?.addEventListener('click',e=>{const b=e.currentTarget,type=b.dataset.trendingPlay,id=b.dataset.trendingId;if(type==='radio'){const station=S.stations.find(x=>String(x.stationuuid)===id);if(station)play(station)}else if(type==='tv'){const channel=S.tv.find(x=>String(x.id)===id);if(channel)openTV(channel)}else if(type==='movie'){S.page='movies';sessionStorage.setItem('aj-tv-page',S.page);render();loadMovies().then(render)}});document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{if(b.dataset.page!=='iptv')closeIptv();S.page=b.dataset.page;sessionStorage.setItem('aj-tv-page',S.page);render();if(S.page==='radio')stations();if(S.page==='movies')loadMovies().then(render);if(S.page==='search')setTimeout(()=>$('#globalSearchInput')?.focus(),40);if(S.page==='profile')loadProfile();if(S.page==='notifications')loadNotifications().then(render)});document.querySelectorAll('[data-play]').forEach(b=>b.onclick=()=>play(S.stations.find(s=>s.stationuuid===b.dataset.play)));document.querySelectorAll('[data-fav]').forEach(b=>b.onclick=()=>{let id=b.dataset.fav;S.fav.has(id)?S.fav.delete(id):S.fav.add(id);localStorage.setItem('aj-fav',JSON.stringify([...S.fav]));render()});document.querySelectorAll('[data-genre]').forEach(b=>b.onclick=()=>{S.page='radio';S.genre=b.dataset.genre;stations()});document.querySelectorAll('[data-tv-home-category]').forEach(b=>b.onclick=()=>{S.page='tv';S.tvCat=b.dataset.tvHomeCategory;S.tvCountry='All';S.tvSearch='';S.tvLimit=80;refreshChannelPicks();render()});document.querySelectorAll('[data-interest]').forEach(b=>b.onclick=()=>{const interest=b.dataset.interest;if(interest==='football'){S.page='tv';S.tvCat='All';S.tvSearch='';refreshChannelPicks();render()}else{S.page='radio';S.genre=interest;stations()}});document.querySelectorAll('[data-tvcat]').forEach(b=>b.onclick=()=>{S.tvCat=b.dataset.tvcat;S.tvLimit=80;refreshChannelPicks();render()});$('#loadMoreTV')?.addEventListener('click',()=>{S.tvLimit+=80;refreshChannelPicks();render()});$('#loadWorldTV')?.addEventListener('click',loadWorldwideTV);document.querySelectorAll('[data-movie-play]').forEach(b=>b.onclick=()=>{const movie=(S.movies||[]).find(x=>String(x.id)===b.dataset.moviePlay);if(!movie)return;openTV({id:'movie-'+movie.id,isMovie:true,isPremium:!!movie.is_premium,name:movie.title,country:movie.language||'Movies',language:movie.language,category:movie.genre||'Movie',genre:movie.genre,releaseYear:movie.release_year,description:movie.description,streamUrl:movie.video_url,downloadUrl:movie.download_url,vjName:movie.vj_name,logoUrl:movie.poster_url,moviePart:movie.season_number||1})});document.querySelectorAll('[data-tvplay]').forEach(b=>b.onclick=()=>{const c=S.tv.find(x=>String(x.id)===String(b.dataset.tvplay));if(c)openTV(c)});document.querySelectorAll('[data-player-part]').forEach(b=>b.onclick=()=>{const movie=(S.movies||[]).find(x=>String(x.id)===b.dataset.playerPart);if(movie)openTV({id:'movie-'+movie.id,isMovie:true,isPremium:!!movie.is_premium,name:movie.title,country:movie.language||'Movies',language:movie.language,category:movie.genre||'Movie',genre:movie.genre,releaseYear:movie.release_year,description:movie.description,streamUrl:movie.video_url,downloadUrl:movie.download_url,vjName:movie.vj_name,logoUrl:movie.poster_url})});document.querySelectorAll('[data-player-movie]').forEach(b=>b.onclick=()=>{const movie=(S.movies||[]).find(x=>String(x.id)===b.dataset.playerMovie);if(movie)openTV({id:'movie-'+movie.id,isMovie:true,isPremium:!!movie.is_premium,name:movie.title,country:movie.language||'Movies',category:movie.genre||'Movie',genre:movie.genre,language:movie.language,releaseYear:movie.release_year,description:movie.description,streamUrl:movie.video_url,downloadUrl:movie.download_url,vjName:movie.vj_name,logoUrl:movie.poster_url})});$('#tvModal [data-tv-watch]')?.addEventListener('click',()=>{const v=$('#tvVideo');if(v){if(v.paused)v.play().catch(()=>notice('Playback could not start. Check whether this broadcaster allows playback on this device.'))}else{const f=$('#tvFrame');if(f){try{f.contentWindow?.focus()}catch{}notice('Use the play control inside the broadcaster player.')}}});$('#tvModal [data-movie-watch]')?.addEventListener('click',()=>{const v=$('#tvVideo');if(v){v.play().catch(()=>notice('Playback could not start. Tap the video play control or check the movie link.'))}else{const f=$('#tvFrame');if(f){try{f.contentWindow?.focus()}catch{}notice('Use the play control inside the Bunny video player.')}}});$('#tvModal [data-movie-save]')?.addEventListener('click',e=>{const id=String(S.tvActive?.id||'').replace(/^movie-/,'').trim();let saved=[];try{saved=JSON.parse(localStorage.getItem('aj-saved-movies')||'[]')}catch{};saved=saved.includes(id)?saved.filter(x=>x!==id):[...saved,id];localStorage.setItem('aj-saved-movies',JSON.stringify(saved));e.currentTarget.textContent=saved.includes(id)?'▣':'♧';notice(saved.includes(id)?'Movie saved to your list.':'Movie removed from your list.')});$('#tvModal [data-description-toggle]')?.addEventListener('click',e=>{const p=$('#movieDescription');p?.classList.toggle('expanded');e.currentTarget.textContent=p?.classList.contains('expanded')?'See less':'See more'});document.querySelectorAll('[data-tv-ticker]').forEach(b=>b.onclick=()=>{const c=S.tv.find(x=>String(x.id)===String(b.dataset.tvTicker));if(c){S.page='tv';openTV(c)}});$('#tvClose')?.addEventListener('click',closeTV);document.querySelector('[data-premium-subscribe]')?.addEventListener('click',()=>{if(S.tvActive?.id){sessionStorage.setItem('aj-return-premium-item',String(S.tvActive.id));sessionStorage.setItem('aj-return-premium-type',S.tvActive.isMovie?'movie':'tv')}sessionStorage.setItem('aj-scroll-profile-plans','1');S.premiumGate=false;S.tvActive=null;S.page='profile';render();loadProfile()});document.querySelectorAll('[data-welcome-plan]').forEach(b=>b.onclick=()=>{S.profilePlan=b.dataset.welcomePlan;S.page='profile';render()});document.querySelector('[data-premium-close]')?.addEventListener('click',closeTV);$('#tvBackdrop')?.addEventListener('click',closeTV);document.onkeydown=e=>{if(e.key==='Escape'&&S.tvActive)closeTV()};$('#tvCountry')?.addEventListener('change',e=>{S.tvCountry=e.target.value;S.tvLimit=80;refreshChannelPicks();render()});const authMessage=t=>{const el=$('#profileAuthMessage');if(el){el.textContent=t;el.classList.add('auth-feedback-centered');clearTimeout(window.ajAuthFeedbackTimer);window.ajAuthFeedbackTimer=setTimeout(()=>{if(el.textContent===t){el.textContent='';el.classList.remove('auth-feedback-centered')}},8000)}else notice(t)};function saveAuthSession(data,remember){if(!data?.access_token)throw Error('Authentication did not return a session.');const store=remember?localStorage:sessionStorage,other=remember?sessionStorage:localStorage;other.removeItem('aj_access_token');other.removeItem('aj_refresh_token');other.removeItem('aj_auth_expires');store.setItem('aj_access_token',data.access_token);if(data.refresh_token)store.setItem('aj_refresh_token',data.refresh_token);store.setItem('aj_auth_expires',String(Date.now()+Math.min(Number(data.expires_in)||3600,2592000)*1000));store.setItem('aj_remember_until',remember?String(Date.now()+30*86400000):'');}

let nativeOAuthListenerReady=false;
async function handleNativeOAuthCallback(rawUrl){
  try{
    const callback=new URL(rawUrl);
    if(callback.protocol!=='ajtv:'||callback.hostname!=='auth'||callback.pathname!=='/callback')return;
    const client=await getSupabaseAuthClient();
    const code=callback.searchParams.get('code');
    if(code){
      const {data,error}=await client.auth.exchangeCodeForSession(code);
      if(error)throw error;
      if(data?.session)saveAuthSession(data.session,true);
    }else{
      const hash=new URLSearchParams(callback.hash.replace(/^#/,''));
      const access_token=hash.get('access_token'),refresh_token=hash.get('refresh_token');
      if(access_token&&refresh_token){
        const {data,error}=await client.auth.setSession({access_token,refresh_token});
        if(error)throw error;
        if(data?.session)saveAuthSession(data.session,true);
      }
    }
    await Browser.close().catch(()=>{});
    const {data,error}=await client.auth.getSession();
    if(error)throw error;
    if(data?.session?.access_token){
      saveAuthSession(data.session,true);
      S.page='profile';
      await loadProfile();
      notice('Signed in successfully. Welcome to AJ TV.');
    }else{
      authMessage('Sign-in returned to AJ TV, but no session was received. Please try again.');
    }
  }catch(error){
    await Browser.close().catch(()=>{});
    console.warn('AJ TV native OAuth callback:',error);
    authMessage(error?.message||'Could not finish sign-in. Please try again.');
  }
}
async function registerNativeOAuthListener(){
  if(!Capacitor.isNativePlatform()||nativeOAuthListenerReady)return;
  nativeOAuthListenerReady=true;
  await App.addListener('appUrlOpen',event=>handleNativeOAuthCallback(event.url));
  const launch=await App.getLaunchUrl();
  if(launch?.url)await handleNativeOAuthCallback(launch.url);
}

registerNativeOAuthListener().catch(error=>console.warn('AJ TV app-link listener:',error));

async function startOAuth(provider){
  const button=$('#'+provider+'SignIn');
  if(button)button.disabled=true;
  try{
    const client=await getSupabaseAuthClient();
    const native=Capacitor.isNativePlatform();
    const redirectTo=native?'ajtv://auth/callback':location.origin+'/';
    authMessage('Opening secure '+(provider==='google'?'Google':'Facebook')+' sign-in…');
    const options={redirectTo,skipBrowserRedirect:native};
    if(provider==='google')options.queryParams={prompt:'select_account'};
    const {data,error}=await client.auth.signInWithOAuth({provider,options});
    if(error)throw error;
    if(native){
      if(!data?.url)throw Error('The sign-in provider did not return an authorization link.');
      await Browser.open({url:data.url});
    }
  }catch(e){
    authMessage(e.message||'Could not start '+provider+' sign-in.');
  }finally{
    if(button)button.disabled=false;
  }
}
async function facebookAuth(){return startOAuth('facebook')}
async function googleAuth(){return startOAuth('google')}
async function profileAuth(mode){try{const cfg=await loadSupabaseConfig();if(!cfg.url||!cfg.anonKey)throw Error('Account service is not configured yet.');const email=$('#profileEmail')?.value.trim(),password=$('#profilePassword')?.value;if(!email||!password||password.length<8)throw Error('Enter a valid email and a password of at least 8 characters.');const endpoint=mode==='signup'?'/auth/v1/signup':'/auth/v1/token?grant_type=password';const referralCode=new URLSearchParams(location.search).get('ref')||'';const payload={email,password};if(mode==='signup'&&referralCode)payload.data={referral_code:referralCode};const response=await fetch(cfg.url.replace(/\/$/,'')+endpoint,{method:'POST',headers:{'Content-Type':'application/json',apikey:cfg.anonKey},body:JSON.stringify(payload)});const data=await responseJson(response);if(!response.ok){const detail=data.msg||data.message||data.error_description||data.error||'Authentication failed.';if(mode==='signup'&&/already.?registered|already.?exists|email.?exists|user.?exists|duplicate|already.?been.?registered/i.test(detail)){authMessage('Email already registered. Please sign in or use Forgot password?');return}if(/error sending confirmation email/i.test(detail))throw Error('AJ TV could not send the confirmation email. Email delivery is unavailable right now. Please try again later; the administrator must check the Supabase SMTP settings.');throw Error(detail)}if(!data.access_token){const identities=data.user?.identities;if(mode==='signup'&&Array.isArray(identities)&&identities.length===0){authMessage('Email already registered. Please sign in or use Forgot password?');return}authMessage(mode==='signup'?'Account request received. Check your inbox and spam folder for the confirmation link to finish registration.':'Email confirmation is required. Check your inbox and spam folder, then tap the confirmation link before signing in.');return}saveAuthSession(data,$('#rememberMe')?.checked!==false);if(mode==='signin')sessionStorage.setItem('aj-scroll-profile-plans','1');S.page='profile';S.profile=null;await loadProfile()}catch(e){authMessage(e.message||'Could not sign in.')}}
$('#welcomeFreePlan')?.addEventListener('click',completeOnboarding);document.querySelectorAll('[data-welcome-plan]').forEach(b=>b.addEventListener('click',()=>{S.profilePlan=b.dataset.welcomePlan;S.page='profile';render();loadProfile()}));document.querySelectorAll('[data-remove-device]').forEach(b=>b.addEventListener('click',async()=>{const token=await refreshAuthSession();try{const r=await fetchApi('/api/devices?action=remove',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({id:b.dataset.removeDevice})});const d=await responseJson(r);if(!r.ok)throw Error(d.error||'Could not remove device.');await loadProfile()}catch(e){notice(e.message)}}));$('#deviceLimitSignOut')?.addEventListener('click',()=>{['aj_access_token','aj_refresh_token','aj_auth_expires','aj_remember_until'].forEach(k=>{localStorage.removeItem(k);sessionStorage.removeItem(k)});S.profile=null;S.deviceStatus=null;S.page='home';render()});$('#profileSignIn')?.addEventListener('click',()=>profileAuth('signin'));$('#profileSignUp')?.addEventListener('click',()=>profileAuth('signup'));$('#profileForgotPassword')?.addEventListener('click',sendPasswordReset);$('#facebookSignIn')?.addEventListener('click',facebookAuth);$('#googleSignIn')?.addEventListener('click',googleAuth);$('#profileForgotPassword')?.addEventListener('click',sendPasswordReset);$('#profileTrial')?.addEventListener('click',async()=>{const token=await refreshAuthSession();try{const r=await fetchApi('/api/billing?action=trial',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({planCode:S.profilePlan})});const d=await responseJson(r);if(!r.ok)throw Error(d.error||'Could not start trial.');notice(d.message||'Free trial started.');await completeOnboarding();await loadProfile()}catch(e){notice(e.message)}});document.querySelectorAll('[data-profile-plan]').forEach(b=>b.onclick=()=>{S.profilePlan=b.dataset.profilePlan;render();requestAnimationFrame(()=>{const section=$('.profile-payment');section?.scrollIntoView({behavior:'smooth',block:'center'});$('#profilePaymentMethod')?.focus({preventScroll:true})})});$('#profilePhoto')?.addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>3*1024*1024){notice('Choose an image smaller than 3 MB.');return}const token=await refreshAuthSession();const cfg=await loadSupabaseConfig();const ext=(file.type.split('/')[1]||'jpeg').replace('jpeg','jpg');const path=encodeURIComponent(S.profile?.user?.id||'')+'/profile.'+ext;try{const upload=await fetch(cfg.url.replace(/\/+$/,'')+'/storage/v1/object/aj-avatars/'+path,{method:'POST',headers:{apikey:cfg.anonKey,Authorization:'Bearer '+token,'Content-Type':file.type,'x-upsert':'true'},body:file});const ud=await responseJson(upload);if(!upload.ok)throw Error(ud.message||ud.error||'Image upload failed. Run the profile-picture SQL setup first.');const url=cfg.url.replace(/\/+$/,'')+'/storage/v1/object/public/aj-avatars/'+path+'?v='+Date.now();const update=await fetch(cfg.url.replace(/\/+$/,'')+'/rest/v1/aj_profiles?user_id=eq.'+encodeURIComponent(S.profile.user.id),{method:'PATCH',headers:{apikey:cfg.anonKey,Authorization:'Bearer '+token,'Content-Type':'application/json','Prefer':'return=minimal'},body:JSON.stringify({avatar_url:url})});if(!update.ok)throw Error('Uploaded image, but could not save it to your profile.');notice('Profile picture updated.');await loadProfile()}catch(err){notice(err.message||'Could not upload profile picture.')}});$('#copyReferralLink')?.addEventListener('click',async()=>{const field=$('#profileReferralLink');if(!field?.value)return notice('Referral link is not ready yet.');try{await navigator.clipboard.writeText(field.value);notice('Referral link copied.')}catch{field.select();document.execCommand('copy');notice('Referral link copied.')}});$('#enablePushNotifications')?.addEventListener('click',enableAppPush);$('#updateAccountPassword')?.addEventListener('click',async()=>{const password=$('#newAccountPassword')?.value||'',confirmPassword=$('#confirmAccountPassword')?.value||'';if(password.length<8)return notice('Use a password with at least 8 characters.');if(password!==confirmPassword)return notice('The passwords do not match.');const token=await refreshAuthSession();if(!token)return notice('Please sign in again.');const button=$('#updateAccountPassword');button.disabled=true;button.textContent='Updating…';try{const cfg=await loadSupabaseConfig();const response=await fetch(cfg.url.replace(/\/+$/)+'/auth/v1/user',{method:'PUT',headers:{'Content-Type':'application/json',apikey:cfg.anonKey,Authorization:'Bearer '+token},body:JSON.stringify({password})});const data=await responseJson(response);if(!response.ok)throw Error(data.msg||data.message||data.error_description||'Could not update your password.');$('#newAccountPassword').value='';$('#confirmAccountPassword').value='';notice('Your password has been updated.')}catch(error){notice(error.message||'Password update failed.')}finally{button.disabled=false;button.textContent='Update password'}});
$('#deleteAccount')?.addEventListener('click',async()=>{if(!window.confirm('Permanently delete your AJ TV account? This cannot be undone.'))return;const typed=window.prompt('Type DELETE to confirm account deletion.');if(typed!=='DELETE')return notice('Account deletion cancelled.');const token=await refreshAuthSession();if(!token)return notice('Please sign in again.');const button=$('#deleteAccount');button.disabled=true;button.textContent='Deleting account…';try{const response=await fetchApi('/api/account?action=delete',{method:'POST',headers:{Authorization:'Bearer '+token}});const data=await responseJson(response);if(!response.ok)throw Error(data.error||'Could not delete your account.');['aj_access_token','aj_refresh_token','aj_auth_expires','aj_remember_until','aj-payment-phone'].forEach(k=>{localStorage.removeItem(k);sessionStorage.removeItem(k)});S.profile=null;S.page='home';render();notice('Your AJ TV account has been deleted.')}catch(error){notice(error.message||'Account deletion failed.');button.disabled=false;button.textContent='Delete my account'}});
$('#profileSignOut')?.addEventListener('click', async () => {
  try {
    if (supabaseAuthClient) await supabaseAuthClient.auth.signOut();
  } catch (error) {
    console.warn('AJ TV sign-out:', error);
  }
  ['aj_access_token', 'aj_refresh_token', 'aj_auth_expires', 'aj_remember_until'].forEach(key => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  });
  Object.keys(localStorage).filter(key => key.includes('auth-token')).forEach(key => localStorage.removeItem(key));
  if (presenceTimer) {
    clearInterval(presenceTimer);
    presenceTimer = null;
  }
  S.profile = null;
  S.page = 'home';
  notice('You have signed out.');
  render();
});
$('#profilePaymentMethod')?.addEventListener('change', () => {
  const isMobile = $('#profilePaymentMethod')?.value !== 'card';
  const phone = $('#profilePhone');
  if (phone) {
    phone.hidden = !isMobile;
    phone.required = isMobile;
  }
});
$('#profilePay')?.addEventListener('click', async () => {
  const token = await refreshAuthSession();
  const method = $('#profilePaymentMethod')?.value || 'mobile_money';
  const phone = $('#profilePhone')?.value.trim();
  if (method === 'mobile_money' && !phone) return notice('Enter your MTN or Airtel phone number.');
  if (method === 'mobile_money') localStorage.setItem('aj-payment-phone', phone);
  const button = $('#profilePay');
  button.disabled = true;
  button.textContent = 'Preparing secure payment…';
  try {
    const response = await fetchApi('/api/billing?action=pay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ planCode: S.profilePlan, paymentMethod: method, ...(method === 'mobile_money' ? { phone } : {}) })
    });
    const data = await responseJson(response);
    if (!response.ok) throw Error(data.error || 'Payment request failed.');
    sessionStorage.setItem('aj-pending-payment', data.tx_ref);
    notice('Opening secure JJuma checkout…');
    await completeOnboarding();
    await loadProfile();
    if (Capacitor.isNativePlatform()) {
      await Browser.open({ url: data.payment_url });
      watchPremiumPayment(data.tx_ref);
    } else {
      window.location.assign(data.payment_url);
    }
  } catch (error) {
    notice(error.message);
  } finally {
    button.disabled = false;
    button.textContent = 'Continue to payment';
  }
});
$('#searchToggle')?.addEventListener('click', () => {
  S.page = 'search';
  S.globalSearch = '';
  S.searchStations = [];
  S.searchType = 'all';
  render();
  $('#globalSearchInput')?.focus();
});
$('#theme').onclick = () => {
  S.theme = S.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('aj-theme', S.theme);
  render();
};
$('#menu').onclick = event => {
  event.stopPropagation();
  document.body.classList.toggle('nav-open');
};
document.addEventListener('click', () => {
  if (document.body.classList.contains('nav-open')) document.body.classList.remove('nav-open');
});
$('#homeCountry')?.addEventListener('change', event => {
  S.country = event.target.value;
  stations();
});
$('#country')?.addEventListener('change', event => { S.country = event.target.value; });
$('#genre')?.addEventListener('change', event => { S.genre = event.target.value; });
$('#searchBtn')?.addEventListener('click', () => {
  S.search = $('#q').value;
  stations();
});
$('#q')?.addEventListener('keydown', event => {
  if (event.key === 'Enter') {
    S.search = event.target.value;
    stations();
  }
});
document.querySelectorAll('[data-search-type]').forEach(button => {
  button.onclick = () => {
    S.searchType = button.dataset.searchType;
    render();
  };
});
const runSearch = () => runUnifiedSearch($('#globalSearchInput')?.value || S.globalSearch);
$('#globalSearchGo')?.addEventListener('click', runSearch);
$('#globalSearchInput')?.addEventListener('keydown', event => {
  if (event.key === 'Enter') runSearch();
});
$('#toggle')?.addEventListener('click', () => audio.paused ? audio.play() : audio.pause());
$('#stop')?.addEventListener('click', () => {
  audio.pause();
  S.current = null;
  S.playing = false;
  render();
});
audio.onplay=()=>{S.playing=true;render()};audio.onpause=()=>{S.playing=false;render()};window.addEventListener('online',()=>{render();stations();loadWorldwideTV()});window.addEventListener('offline',render);window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();S.prompt=e});
function showInstallNotificationPrompt(){if(!('Notification'in window)||Notification.permission==='granted'||localStorage.getItem('aj-push-prompt-choice')==='done'||!document.body)return;const standalone=window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true||sessionStorage.getItem('aj-app-installed')==='1';if(!standalone)return;if(document.getElementById('ajInstallPushPrompt'))return;const el=document.createElement('div');el.id='ajInstallPushPrompt';el.className='aj-push-overlay';el.innerHTML='<section class="aj-push-dialog" role="dialog" aria-modal="true" aria-labelledby="ajPushTitle"><div class="aj-push-symbol">🔔</div><h2 id="ajPushTitle">Stay updated with AJ TV</h2><p>Turn on notifications to receive new channel announcements, movie updates and important AJ TV news—even when the app is closed.</p><button type="button" id="ajPushEnable" class="profile-primary">Enable notifications</button><button type="button" id="ajPushLater" class="profile-secondary">Maybe later</button><small>You can change this anytime in your phone settings.</small></section>';document.body.appendChild(el);el.querySelector('#ajPushLater').onclick=()=>{localStorage.setItem('aj-push-prompt-choice','done');el.remove()};el.querySelector('#ajPushEnable').onclick=async()=>{if(!S.profile?.user){localStorage.setItem('aj-push-prompt-choice','pending');el.remove();S.page='profile';render();await loadProfile();notice('Sign in, then enable notifications from your Profile.');return}localStorage.setItem('aj-push-prompt-choice','done');el.remove();await enableAppPush()};}
window.addEventListener('appinstalled',()=>{sessionStorage.setItem('aj-app-installed','1');setTimeout(showInstallNotificationPrompt,700)});
init().then(()=>{startPresence();refreshChannelPicks();render();setTimeout(showInstallNotificationPrompt,1400);}).catch(error=>{console.error('AJ TV startup failed:',error);dismissBootSplash();try{render()}catch(renderError){console.error('AJ TV recovery render failed:',renderError)}notice('AJ TV could not finish loading. Please check your connection and reopen the app.')});
/* AJ TV cross-platform app download promotion */
function showAjDownloadBanner(){
  if(Capacitor?.isNativePlatform?.())return;
  if(!document.body||document.getElementById('aj-download-banner'))return;
  try{if(localStorage.getItem('aj-download-banner-dismissed')==='1')return}catch{}
  const native=!!Capacitor?.isNativePlatform?.();
  const platform=native?(Capacitor.getPlatform?.()||'web'):'web';
  const isIOS=platform==='ios';
  const isAndroid=platform==='android';
  const storeName=isIOS?'App Store':isAndroid?'Google Play':'AJ TV app';
  const storeIcon=isIOS
    ? '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M22.7 17.1c0-3.1 2.5-4.6 2.6-4.7-1.4-2.1-3.6-2.4-4.4-2.4-1.9-.2-3.7 1.1-4.7 1.1s-2.5-1.1-4.1-1.1c-2.1 0-4 1.2-5.1 3.1-2.2 3.8-.6 9.4 1.5 12.5 1 1.5 2.2 3.2 3.8 3.1 1.5-.1 2.1-1 4-.1 1.9.9 2.5.8 4.1.1 1.6-.7 2.6-2.6 3.6-4.1-2.3-1.1-3.3-3.2-3.3-5.5ZM19.6 7.9c.8-1 1.4-2.4 1.2-3.8-1.2.1-2.7.8-3.6 1.8-.8.9-1.5 2.3-1.3 3.7 1.4.1 2.8-.7 3.7-1.7Z"/></svg>'
    : '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#34a853" d="M4 3.5c-.6.5-1 1.3-1 2.4v20.2c0 1.1.4 1.9 1 2.4l12-12.5z"/><path fill="#4285f4" d="m4 3.5 14.8 8.7-2.8 3.8z"/><path fill="#fbbc04" d="m4 28.5 14.8-8.7-2.8-3.8z"/><path fill="#ea4335" d="m18.8 12.2 7.5 4.4c1.6.9 1.6 2.1 0 3l-7.5 4.4-5.1-8.2z"/></svg>';
  const badgeText=native?(isIOS?'App Store listing coming soon':'Google Play listing coming soon'):'Android & iPhone';
  const cta=native?(isIOS?'View app availability':'Download AJ TV'):'Choose your device';
  const el=document.createElement('aside');
  el.id='aj-download-banner';
  el.className='aj-download-banner'+(native?' is-native':'');
  el.setAttribute('aria-label','Download the AJ TV app');
  el.innerHTML='<div class="aj-download-mark">'+storeIcon+'</div><div class="aj-download-copy"><strong>Enjoy more with the AJ TV app</strong><span>'+badgeText+' · Faster, app-style entertainment</span></div><a class="aj-download-cta" href="/download">'+cta+'</a><button class="aj-download-close" type="button" aria-label="Hide app download banner">×</button>';
  document.body.appendChild(el);
  el.querySelector('.aj-download-close').addEventListener('click',()=>{
    try{localStorage.setItem('aj-download-banner-dismissed','1')}catch{}
    el.classList.add('is-closing');
    setTimeout(()=>el.remove(),220);
  });
}
setTimeout(showAjDownloadBanner,1800);

setInterval(async()=>{const before=(S.movies||[]).length;await loadMovies();if(S.page==='home'||S.page==='movies'||S.page==='series')render();},60000);
setInterval(()=>{if(navigator.onLine&&!S.tvWorldLoading)loadWorldwideTV()},60000);

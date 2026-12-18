const BANNER={id:'aj-ad-mobile',key:'ce735640194a5f6300da321d42df6315',height:50,width:320};
const EXTRA_AD_SCRIPTS=[
 'https://capitalhospitals.org/1/a0a18e3505414b5992f87629bcb6b9e3',
 'https://czernik.org/14/4a73075812f7ad5c6e7f33b5b0ebbb57'
];

export function monetizationHtml(){
 return '<style>.aj-ad-wrap{display:flex;flex-direction:column;align-items:center}.aj-ad-slot{width:100%;height:0;min-height:0;margin:0 auto;overflow:hidden;display:flex;justify-content:center;align-items:center}.aj-ad-slot.ad-loaded{height:auto;min-height:50px;margin:6px auto}.aj-ad-slot iframe{max-width:100%;border:0}</style><section id="aj-ad-wrap" class="aj-ad-wrap" aria-label="Advertisements"><div class="aj-ad-caption" hidden>ADVERTISEMENT</div><div id="aj-ad-mobile" class="aj-ad-slot"></div></section>';
}
function adStatus(){
 const token=localStorage.getItem('aj_access_token')||sessionStorage.getItem('aj_access_token');
 if(!window.__ajAdStatusPromise||window.__ajAdStatusToken!==token){
  window.__ajAdStatusToken=token;
  window.__ajAdStatusPromise=(async()=>{
   if(!token)return {adsVisible:true,showPrompt:true};
   try{
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),4500);
    const r=await fetch('/api/billing?action=me',{headers:{Authorization:'Bearer '+token},signal:controller.signal});
    clearTimeout(timeout);
    if(r.ok){const d=await r.json();return {adsVisible:!d.adFree&&d.adsEnabled!==false,showPrompt:!d.adFree};}
   }catch{}
   return {adsVisible:true,showPrompt:true};
  })();
 }
 return window.__ajAdStatusPromise;
}
function loadExtraAdScripts(){
 for(const src of EXTRA_AD_SCRIPTS){
  if(document.querySelector('script[data-aj-ad-src="'+src+'"]'))continue;
  const script=document.createElement('script');
  script.dataset.ajAdSrc=src;
  script.dataset.cfasync='false';
  script.async=true;
  script.src=src;
  document.body.appendChild(script);
 }
}
function loadBanner(slot){
 if(!slot||slot.dataset.loaded==='1')return;
 slot.dataset.loaded='1';
 const frame=document.createElement('div');
 frame.style.cssText='width:320px;max-width:100%;min-height:50px;margin:auto;overflow:hidden';
 slot.appendChild(frame);
 const observer=new MutationObserver(()=>{
  if(frame.querySelector('iframe,ins,[data-google-query-id]')){
   slot.classList.add('ad-loaded');
   const caption=document.querySelector('#aj-ad-wrap .aj-ad-caption');
   if(caption)caption.hidden=false;
   observer.disconnect();
  }
 });
 observer.observe(frame,{childList:true,subtree:true});
 window.atOptions={key:BANNER.key,format:'iframe',height:BANNER.height,width:BANNER.width,params:{}};
 const script=document.createElement('script');
 script.dataset.cfasync='false';
 script.async=false;
 script.src='https://czernik.org/22/'+BANNER.key;
 script.onerror=()=>observer.disconnect();
 frame.appendChild(script);
}
export async function mountPlayerAd(){
 const layer=document.getElementById('ajPlayerAdLayer');
 const slot=document.getElementById('ajPlayerAdSlot');
 if(!layer||!slot||layer.dataset.loaded==='1')return;
 const status=await adStatus();
 if(!status.adsVisible||!document.body.contains(layer))return;
 layer.dataset.loaded='1';
 const observer=new MutationObserver(()=>{
  if(slot.querySelector('iframe,ins,[data-google-query-id]')){
   layer.hidden=false;
   observer.disconnect();
  }
 });
 observer.observe(slot,{childList:true,subtree:true});
 window.atOptions={key:BANNER.key,format:'iframe',height:BANNER.height,width:BANNER.width,params:{}};
 const script=document.createElement('script');
 script.async=false;
 script.dataset.cfasync='false';
 script.src='https://czernik.org/22/'+BANNER.key;
 script.onerror=()=>{observer.disconnect();layer.remove()};
 slot.appendChild(script);
 setTimeout(()=>{
  if(!slot.querySelector('iframe,ins,[data-google-query-id]')){
   observer.disconnect();
   layer.remove();
  }
 },9000);
}
export async function mountMonetization(){
 const wrap=document.getElementById('aj-ad-wrap');
 if(!wrap)return {adsVisible:false,showPrompt:false};
 const result=await adStatus();
 if(!result.adsVisible){wrap.remove();return result;}
 loadExtraAdScripts();
 loadBanner(document.getElementById(BANNER.id));
 return result;
}

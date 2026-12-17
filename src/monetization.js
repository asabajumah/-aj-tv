const ADS=[
 {id:'aj-ad-mobile',key:'ce735640194a5f6300da321d42df6315',height:50,width:320},
 {id:'aj-ad-rectangle',key:'ff434a0eb8c0e4ced489f69963289286',height:250,width:300}
];
const PLAYER_AD={key:'ce735640194a5f6300da321d42df6315',height:50,width:320};

export function monetizationHtml(){
 return '<style>.aj-ad-wrap{display:flex;flex-direction:column;align-items:center;gap:0}.aj-ad-slot{width:100%;height:0;min-height:0;margin:0 auto;overflow:hidden;display:flex;justify-content:center;align-items:center;transition:height .18s ease,min-height .18s ease}.aj-ad-slot.ad-loaded{height:auto;min-height:var(--ad-height,0px);margin:6px auto}.aj-ad-slot iframe{max-width:100%;border:0}</style><section id="aj-ad-wrap" class="aj-ad-wrap" aria-label="Advertisements"><div class="aj-ad-caption" hidden>ADVERTISEMENT</div><div id="aj-ad-mobile" class="aj-ad-slot" style="--ad-height:50px"></div><div id="aj-ad-rectangle" class="aj-ad-slot" style="--ad-height:250px"></div></section>';
}
function adStatus(){
 if(!window.__ajAdStatusPromise){
  window.__ajAdStatusPromise=(async()=>{
   const token=localStorage.getItem('aj_access_token');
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
async function loadAdsOnce(wrap){
 if(!wrap||wrap.dataset.loaded==='1')return;
 wrap.dataset.loaded='1';
 for(const ad of ADS){
  const slot=document.getElementById(ad.id);if(!slot)continue;
  const frame=document.createElement('div');
  frame.style.cssText='width:'+ad.width+'px;max-width:100%;min-height:'+ad.height+'px;margin:auto;overflow:hidden';
  slot.appendChild(frame);
  const observer=new MutationObserver(()=>{
   if(frame.querySelector('iframe,ins,[data-google-query-id]')){
    slot.classList.add('ad-loaded');
    const caption=wrap.querySelector('.aj-ad-caption');if(caption)caption.hidden=false;
    observer.disconnect();
   }
  });
  observer.observe(frame,{childList:true,subtree:true});
  window.atOptions={key:ad.key,format:'iframe',height:ad.height,width:ad.width,params:{}};
  const script=document.createElement('script');
  script.async=false;script.dataset.cfasync='false';script.src='https://czernik.org/22/'+ad.key;
  await new Promise(resolve=>{
   let settled=false;
   const finish=()=>{if(settled)return;settled=true;resolve()};
   script.onload=finish;script.onerror=finish;
   setTimeout(finish,2600);
   frame.appendChild(script);
  });
 }
 if(!document.getElementById('aj-ad-extra-script')){
  const extra=document.createElement('script');
  extra.id='aj-ad-extra-script';extra.dataset.cfasync='false';
  extra.src='https://czernik.org/14/4a73075812f7ad5c6e7f33b5b0ebbb57';
  document.body.appendChild(extra);
 }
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
 window.atOptions={key:PLAYER_AD.key,format:'iframe',height:PLAYER_AD.height,width:PLAYER_AD.width,params:{}};
 const script=document.createElement('script');
 script.async=false;script.dataset.cfasync='false';
 script.src='https://czernik.org/22/'+PLAYER_AD.key;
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
 loadAdsOnce(wrap);
 return result;
}

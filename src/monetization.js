const ADS=[
 {id:'aj-ad-top',key:'ebe8e62b654d633deb5fa135b86c087a',height:90,width:728},
 {id:'aj-ad-mobile',key:'ce735640194a5f6300da321d42df6315',height:50,width:320},
 {id:'aj-ad-rectangle',key:'ff434a0eb8c0e4ced489f69963289286',height:250,width:300},
 {id:'aj-ad-bottom',key:'ebe8e62b654d633deb5fa135b86c087a',height:90,width:728}
];
export function monetizationHtml(){
 return '<section id="aj-ad-wrap" class="aj-ad-wrap" aria-label="Advertisements"><div class="aj-ad-caption">ADVERTISEMENT</div><div id="aj-ad-top" class="aj-ad-slot"></div><div id="aj-ad-mobile" class="aj-ad-slot"></div><div id="aj-ad-rectangle" class="aj-ad-slot"></div><div id="aj-ad-bottom" class="aj-ad-slot"></div></section>';
}
async function loadAdsOnce(wrap){
 if(!wrap||wrap.dataset.loaded==='1')return;
 wrap.dataset.loaded='1';
 for(const ad of ADS){
  const slot=document.getElementById(ad.id);if(!slot)continue;
  const frame=document.createElement('div');
  frame.style.cssText='width:'+ad.width+'px;max-width:100%;min-height:'+ad.height+'px;margin:auto;overflow:hidden';
  slot.appendChild(frame);
  window.atOptions={key:ad.key,format:'iframe',height:ad.height,width:ad.width,params:{}};
  const script=document.createElement('script');
  script.async=false;script.dataset.cfasync='false';script.src='https://czernik.org/22/'+ad.key;
  await new Promise(resolve=>{let settled=false;const finish=()=>{if(settled)return;settled=true;resolve()};script.onload=finish;script.onerror=finish;setTimeout(finish,2600);frame.appendChild(script)});
 }
 if(!document.getElementById('aj-ad-extra-script')){
  const extra=document.createElement('script');extra.id='aj-ad-extra-script';extra.dataset.cfasync='false';extra.src='https://czernik.org/14/4a73075812f7ad5c6e7f33b5b0ebbb57';document.body.appendChild(extra);
 }
}
export async function mountMonetization(){
 const wrap=document.getElementById('aj-ad-wrap');
 if(!wrap)return {adsVisible:false,showPrompt:false};
 if(!window.__ajAdStatusPromise){
  window.__ajAdStatusPromise=(async()=>{
   const token=localStorage.getItem('aj_access_token');
   if(!token)return {adsVisible:true,showPrompt:true};
   try{
    const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),4500);
    const r=await fetch('/api/billing?action=me',{headers:{Authorization:'Bearer '+token},signal:controller.signal});
    clearTimeout(timeout);
    if(r.ok){const d=await r.json();return {adsVisible:!d.adFree&&d.adsEnabled!==false,showPrompt:!d.adFree};}
   }catch{}
   return {adsVisible:true,showPrompt:true};
  })();
 }
 const result=await window.__ajAdStatusPromise;
 if(!result.adsVisible){wrap.remove();return result;}
 loadAdsOnce(wrap);
 return result;
}

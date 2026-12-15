const $=id=>document.getElementById(id);
let country="Worldwide", favourites=JSON.parse(localStorage.getItem("ajtv-favs")||"[]");
let customTV=JSON.parse(localStorage.getItem("ajtv-tv")||"[]");
let customStations=JSON.parse(localStorage.getItem("ajtv-stations")||"[]");
let showFav=false, tvCategory="All";
$("year").textContent=new Date().getFullYear();

function tab(t){["home","radio","tv","games","more","account"].forEach(x=>$(x).classList.toggle("hidden",x!==t));if(t==="radio")loadRadio();if(t==="tv")renderTV()}
document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>tab(b.dataset.tab));

function saveFavs(){localStorage.setItem("ajtv-favs",JSON.stringify(favourites))}
function play(name,url,isVideo=false){
 if(!url){alert("No authorized stream is configured for this item.");return}
 $("player").classList.remove("hidden");$("playing").textContent=name;
 const a=$("audio"),v=$("video");
 if(isVideo){a.pause();a.classList.add("hidden");v.classList.remove("hidden");v.src=url;v.play().catch(()=>{})}
 else{v.pause();v.classList.add("hidden");a.classList.remove("hidden");a.src=url;a.play().catch(()=>{})}
 window.scrollTo({top:0,behavior:"smooth"});
}
$("stop").onclick=()=>{$("audio").pause();$("video").pause();$("playing").textContent="Nothing playing"};
async function loadRadio(){
 $("status").textContent="Loading stations…";
 const p=new URLSearchParams({limit:"80",hidebroken:"true",order:"clickcount",reverse:"true"});
 if(country==="Uganda")p.set("country","Uganda");if($("query").value.trim())p.set("name",$("query").value.trim());
 try{
  const r=await fetch("https://de1.api.radio-browser.info/json/stations/search?"+p);if(!r.ok)throw Error();
  const data=await r.json();$("stations").replaceChildren();
  const combined=[...customStations.map(s=>({...s,country:"Custom"})),...data];
  const shown=combined.filter(s=>!showFav||favourites.includes(s.stationuuid||s.url_resolved||s.url));
  shown.forEach(s=>{
   const key=s.stationuuid||s.url_resolved||s.url, row=document.createElement("div");row.className="station";
   const info=document.createElement("div"),n=document.createElement("b"),meta=document.createElement("small");
   n.textContent=s.name||"Radio station";meta.textContent=[s.country,s.tags].filter(Boolean).join(" · ");info.append(n,meta);
   const actions=document.createElement("div"),playBtn=document.createElement("button"),fav=document.createElement("button");
   playBtn.textContent="PLAY";playBtn.onclick=()=>play(s.name,s.url_resolved||s.url);
   fav.textContent=favourites.includes(key)?"★":"☆";fav.title="Toggle favourite";
   fav.onclick=()=>{favourites=favourites.includes(key)?favourites.filter(x=>x!==key):[...favourites,key];saveFavs();loadRadio()};
   actions.append(playBtn,fav);row.append(info,actions);$("stations").append(row)
  });
  $("status").textContent=`${shown.length} stations displayed. Stream uptime and availability vary.`;
 }catch(e){$("status").textContent="Radio directory unavailable. Try again later."}
}
let timer;$("query").oninput=()=>{clearTimeout(timer);timer=setTimeout(loadRadio,400)};
$("world").onclick=()=>{country="Worldwide";showFav=false;loadRadio()};
$("ug").onclick=()=>{country="Uganda";showFav=false;loadRadio()};
$("favOnly").onclick=()=>{showFav=!showFav;loadRadio()};

const defaultTV=[
 {name:"NTV Uganda",category:"Uganda",detail:"Official live page",page:"https://ntv.co.ug/live-tv",streamUrl:""},
 {name:"NBS Television",category:"Uganda",detail:"Official broadcaster site",page:"https://nbs.ug/",streamUrl:""},
 {name:"UBC TV",category:"Uganda",detail:"Official broadcaster site",page:"https://ubc.go.ug/tv/",streamUrl:""},
 {name:"DStv Uganda",category:"Premium",detail:"Premium subscription required",page:"https://www.dstv.com/en-ug/",streamUrl:"",premium:true}
];
function renderTV(){
 const all=[...defaultTV,...customTV];const cats=["All",...new Set(all.map(c=>c.category||"Other"))];
 $("tvFilters").replaceChildren();cats.forEach(c=>{const b=document.createElement("button");b.textContent=c;b.classList.toggle("selected",tvCategory===c);b.onclick=()=>{tvCategory=c;renderTV()};$("tvFilters").append(b)});
 $("channels").replaceChildren();all.filter(c=>tvCategory==="All"||c.category===tvCategory).forEach(c=>{
  const row=document.createElement("div");row.className="station";const info=document.createElement("div"),n=document.createElement("b"),meta=document.createElement("small");
  n.textContent=c.name;meta.textContent=c.detail||c.category;info.append(n,meta);
  const b=document.createElement("button");b.textContent=c.streamUrl?"PLAY":"OFFICIAL PAGE";
  b.onclick=()=>c.streamUrl?play(c.name,c.streamUrl,true):window.open(c.page,"_blank","noopener");
  row.append(info,b);$("channels").append(row)
 });
}
$("adminUnlock").onclick=()=>{if($("adminCode").value==="AJTV-DEMO-CHANGE-ME")$("adminPanel").classList.remove("hidden");else alert("Incorrect demo code. Change this before local testing.")};
$("addChannel").onclick=()=>{
 const c={name:$("chName").value.trim(),category:$("chCategory").value.trim()||"Other",page:$("chPage").value.trim(),streamUrl:$("chStream").value.trim(),detail:"Added locally"};
 if(!c.name||!c.page){alert("Enter a channel name and official page URL.");return}
 customTV.push(c);localStorage.setItem("ajtv-tv",JSON.stringify(customTV));["chName","chCategory","chPage","chStream"].forEach(id=>$(id).value="");renderTV();
};
$("addStation").onclick=()=>{
 const s={name:$("stName").value.trim(),url:$("stUrl").value.trim()};
 if(!s.name||!/^https:\/\//i.test(s.url)){alert("Enter a station name and HTTPS stream URL.");return}
 customStations.push(s);localStorage.setItem("ajtv-stations",JSON.stringify(customStations));$("stName").value="";$("stUrl").value="";alert("Station shortcut saved on this device.");
};

// Local-only demo profile; replace with Firebase/Auth0/Supabase Auth before release.
function refreshAccount(){
 const profile=JSON.parse(localStorage.getItem("ajtv-profile")||"null");
 $("signedOut").classList.toggle("hidden",!!profile);$("signedIn").classList.toggle("hidden",!profile);
 if(profile)$("profile").textContent=`Signed in locally as ${profile.name} (${profile.email})`;
}
$("signIn").onclick=()=>{const email=$("email").value.trim(),name=$("displayName").value.trim();if(!/^\S+@\S+\.\S+$/.test(email)||!name){alert("Enter a valid email and your name.");return}localStorage.setItem("ajtv-profile",JSON.stringify({email,name}));refreshAccount()};
$("signOut").onclick=()=>{localStorage.removeItem("ajtv-profile");refreshAccount()};
refreshAccount();

// A real payment provider must validate prices and entitlements server-side.
$("subscribe").onclick=async()=>{
 const endpoint=localStorage.getItem("ajtv-checkout-endpoint");
 if(!endpoint){$("payStatus").textContent="Checkout not connected. Configure AJTV_CHECKOUT_ENDPOINT in your secure backend and call it from this app.";return}
 try{const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({plan:"premium",returnUrl:location.href})});const d=await r.json();if(d.checkoutUrl)location.href=d.checkoutUrl;else throw Error()}
 catch(e){$("payStatus").textContent="Could not start checkout. Contact the AJ TV administrator."}
};

// Browser notifications: permission is requested only after the user taps.
$("notify").onclick=async()=>{
 if(!("Notification" in window)){$("notifyStatus").textContent="Notifications are not supported in this browser.";return}
 const p=await Notification.requestPermission();$("notifyStatus").textContent=p==="granted"?"Notifications enabled on this browser.":"Notification permission was not granted.";
 if(p==="granted")new Notification("AJ TV notifications enabled",{body:"You can receive updates when notification services are connected."});
};
renderTV();

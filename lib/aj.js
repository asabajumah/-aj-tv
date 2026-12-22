import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';

export const plans = {
  two_days:{label:'2 Days',days:2,price:500,max_devices:1},
  one_week:{label:'1 Week',days:7,price:1000,max_devices:1},
  two_weeks:{label:'2 Weeks',days:14,price:1800,max_devices:2},
  one_month:{label:'1 Month',days:30,price:3200,max_devices:3},
  six_months:{label:'6 Months',days:182,price:15360,max_devices:5},
  one_year:{label:'1 Year',days:365,price:24576,max_devices:8},
  lifetime:{label:'Lifetime',days:null,price:150000,max_devices:10}
};
export function db(){
  const url=process.env.SUPABASE_URL;
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key) throw new Error('Supabase server environment is not configured.');
  return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}
export function json(res,status,data){res.status(status).setHeader('Content-Type','application/json; charset=utf-8').end(JSON.stringify(data));}
export async function body(req){if(req.body&&typeof req.body==='object')return req.body;let s='';for await(const c of req)s+=c;try{return JSON.parse(s||'{}')}catch{return {}}}
export async function userFromRequest(req,supabase){
  const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
  if(!token)return null;
  const {data,error}=await supabase.auth.getUser(token);
  return error?null:data.user;
}
function cookieValue(req,name){const raw=req.headers.cookie||'';const item=raw.split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='));return item?decodeURIComponent(item.slice(name.length+1)):'';}
export function adminCookie(req){
  const token=cookieValue(req,'aj_admin');
  const [exp,sig]=token.split('.');
  const secret=process.env.ADMIN_SESSION_SECRET||'';
  if(!secret||!exp||!sig||Number(exp)<Date.now())return false;
  const expected=crypto.createHmac('sha256',secret).update(exp).digest('hex');
  return Buffer.byteLength(sig)===Buffer.byteLength(expected)&&crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(expected));
}
export function setAdminCookie(res){
  const exp=String(Date.now()+8*60*60*1000);
  const sig=crypto.createHmac('sha256',process.env.ADMIN_SESSION_SECRET).update(exp).digest('hex');
  res.setHeader('Set-Cookie',`aj_admin=${exp}.${sig}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800`);
}
export function clearAdminCookie(res){res.setHeader('Set-Cookie','aj_admin=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0');}
export function addDays(date,days){return new Date(new Date(date).getTime()+days*86400000).toISOString();}
export function activeEntitlement(sub){
  if(!sub)return false;
  if(sub.status==='lifetime')return true;
  if(!['active','trialing'].includes(sub.status))return false;
  return !sub.ends_at||new Date(sub.ends_at).getTime()>Date.now();
}
export async function latestSubscription(supabase,userId){
  const {data}=await supabase.from('aj_subscriptions').select('*').eq('user_id',userId).order('created_at',{ascending:false}).limit(1).maybeSingle();
  return data||null;
}

let usdUgxCache=null;
export async function getUsdUgxRate(supabase){
  if(usdUgxCache&&Date.now()-usdUgxCache.cachedAt<60*60*1000)return usdUgxCache.rate;
  const {data:stored,error:storedError}=await supabase.from('aj_app_settings').select('setting_value').eq('setting_key','usd_ugx_rate').maybeSingle();
  if(storedError)throw storedError;
  try{
    const response=await fetch('https://open.er-api.com/v6/latest/UGX',{headers:{Accept:'application/json'}});
    const data=await response.json().catch(()=>({}));
    const rate=Number(data?.rates?.USD),providerUpdated=Number(data?.time_last_update_unix||0)*1000;
    if(!response.ok||data?.result!=='success'||!Number.isFinite(rate)||rate<=0||!providerUpdated||Date.now()-providerUpdated>48*60*60*1000)throw new Error('Live UGX/USD exchange rate is temporarily unavailable.');
    const value={rate,source:'open.er-api.com',provider_updated_at:new Date(providerUpdated).toISOString(),updated_at:new Date().toISOString()};
    const {error}=await supabase.from('aj_app_settings').upsert({setting_key:'usd_ugx_rate',setting_value:value,updated_at:value.updated_at});
    if(error)throw error;
    usdUgxCache={rate,cachedAt:Date.now()};return rate;
  }catch(error){
    const savedRate=Number(stored?.rate),savedAt=Date.parse(stored?.updated_at||'');
    if(Number.isFinite(savedRate)&&savedRate>0&&savedAt&&Date.now()-savedAt<=48*60*60*1000){usdUgxCache={rate:savedRate,cachedAt:Date.now()};return savedRate;}
    throw error;
  }
}
export async function getPlans(supabase){
  const {data,error}=await supabase.from('aj_app_settings').select('setting_value').eq('setting_key','plans').maybeSingle();
  if(error)throw error;
  const current={...plans,...(data?.setting_value||{})};
  let rate=null;try{rate=await getUsdUgxRate(supabase)}catch{}
  if(!rate)return current;
  const updatedAt=new Date().toISOString(),next={},discounts={};
  const ordered=Object.entries(current).filter(([,p])=>Number(p.days)>0&&Number(p.price)>0).sort((a,b)=>Number(a[1].days)-Number(b[1].days));
  ordered.forEach(([code,plan],index)=>{if(index===0){discounts[code]=0;return;}const previous=ordered[index-1][1],daily=Number(plan.price)/Number(plan.days),previousDaily=Number(previous.price)/Number(previous.days);discounts[code]=previousDaily>0?Math.max(0,Math.round((1-daily/previousDaily)*100)):0;});
  for(const [code,plan] of Object.entries(current)){
    const price=Number(plan.price||0),discount=Object.prototype.hasOwnProperty.call(discounts,code)?discounts[code]:null;
    next[code]={...plan,usd_price:Math.round((price*rate+Number.EPSILON)*100)/100,usd_exchange_rate:rate,usd_updated_at:updatedAt,discount_percent:discount};
  }
  const changed=Object.keys(next).some(code=>Number(current[code]?.usd_price)!==next[code].usd_price||Number(current[code]?.usd_exchange_rate)!==rate||Number(current[code]?.discount_percent)!==next[code].discount_percent);
  if(changed){
    const {error:saveError}=await supabase.from('aj_app_settings').upsert({setting_key:'plans',setting_value:next,updated_at:updatedAt});
    if(saveError)throw saveError;
  }
  return next;
}

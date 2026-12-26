import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';

export const plans = {
  two_days:{label:'2 Days',days:2,price:500,max_devices:1,download_limit:3},
  one_week:{label:'1 Week',days:7,price:1000,max_devices:1,download_limit:10},
  two_weeks:{label:'2 Weeks',days:14,price:1800,max_devices:2,download_limit:20},
  one_month:{label:'1 Month',days:30,price:3200,max_devices:3,download_limit:50},
  six_months:{label:'6 Months',days:182,price:15360,max_devices:5,download_limit:300},
  one_year:{label:'1 Year',days:365,price:24576,max_devices:8,download_limit:600},
  lifetime:{label:'Lifetime',days:null,price:150000,max_devices:10,download_limit:-1}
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

export async function getPlans(supabase){const {data}=await supabase.from('aj_app_settings').select('setting_value').eq('setting_key','plans').maybeSingle();const saved=data?.setting_value||{},merged={...plans,...saved};return Object.fromEntries(Object.entries(merged).map(([code,plan])=>[code,{...(plans[code]||{}),...(plan||{})}]));}

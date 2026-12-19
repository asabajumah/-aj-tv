import {db,json,body,userFromRequest,latestSubscription,activeEntitlement,getPlans} from '../lib/aj.js';
const DEFAULT_LIMITS={two_days:1,one_week:1,two_weeks:2,one_month:3,six_months:5,one_year:8,lifetime:10};
async function deviceList(supabase,userId){const {data,error}=await supabase.from('aj_user_devices').select('id,device_key,label,first_seen,last_seen').eq('user_id',userId).order('last_seen',{ascending:false});if(error)throw error;return data||[]}
export default async function handler(req,res){
 try{
  const supabase=db(),user=await userFromRequest(req,supabase);
  if(!user)return json(res,401,{error:'Sign in required'});
  const action=String(req.query?.action||'');
  if(req.method==='GET'&&action==='list')return json(res,200,{devices:await deviceList(supabase,user.id)});
  if(req.method==='POST'&&action==='register'){
   const input=await body(req),deviceKey=String(input.deviceId||'').trim(),label=String(input.label||'AJ TV device').slice(0,100);
   if(deviceKey.length<12||deviceKey.length>180)return json(res,400,{error:'Invalid device identifier'});
   const {data:existing,error:lookupError}=await supabase.from('aj_user_devices').select('id').eq('user_id',user.id).eq('device_key',deviceKey).maybeSingle();
   if(lookupError)throw lookupError;
   const sub=await latestSubscription(supabase,user.id),plans=await getPlans(supabase);
   const planKey=activeEntitlement(sub)?sub.plan_code:'free';
   const limit=activeEntitlement(sub)?Number(plans[planKey]?.max_devices||DEFAULT_LIMITS[planKey]||1):1;
   if(existing){
    const {error}=await supabase.from('aj_user_devices').update({label,last_seen:new Date().toISOString()}).eq('id',existing.id);
    if(error)throw error;
    return json(res,200,{ok:true,limit,devices:await deviceList(supabase,user.id)});
   }
   let devices=await deviceList(supabase,user.id),replacedDevice=null;
   if(devices.length>=limit){
    // Replace the least recently active device so a returning user can sign in
    // on the current device without getting locked out by an old registration.
    const oldest=devices.slice().sort((a,b)=>new Date(a.last_seen||a.first_seen||0)-new Date(b.last_seen||b.first_seen||0))[0];
    if(oldest){
     const {error:removeError}=await supabase.from('aj_user_devices').delete().eq('id',oldest.id).eq('user_id',user.id);
     if(removeError)throw removeError;
     replacedDevice=oldest;
    }
   }
   const {error}=await supabase.from('aj_user_devices').insert({user_id:user.id,device_key:deviceKey,label});
   if(error)throw error;
   return json(res,200,{ok:true,limit,replacedDevice:replacedDevice?{label:replacedDevice.label,last_seen:replacedDevice.last_seen}:null,devices:await deviceList(supabase,user.id)});
  }
  if(req.method==='POST'&&action==='remove'){
   const input=await body(req),id=String(input.id||'');
   if(!id)return json(res,400,{error:'Device id is required'});
   const {error}=await supabase.from('aj_user_devices').delete().eq('id',id).eq('user_id',user.id);
   if(error)throw error;
   return json(res,200,{ok:true,devices:await deviceList(supabase,user.id)});
  }
  return json(res,405,{error:'Unsupported action'});
 }catch(error){return json(res,500,{error:error.message||'Device service error'});}
}
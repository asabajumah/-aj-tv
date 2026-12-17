import {db,json,body,plans,adminCookie,setAdminCookie,clearAdminCookie,addDays,getPlans} from '../lib/aj.js';
import crypto from 'node:crypto';
const safeEqual=(a,b)=>{const x=Buffer.from(String(a||''));const y=Buffer.from(String(b||''));return x.length===y.length&&crypto.timingSafeEqual(x,y)};
export default async function handler(req,res){
 try{
  const action=String(req.query?.action||'');
  if(action==='login'&&req.method==='POST'){
   const input=await body(req);
   if(!process.env.ADMIN_PASSWORD||!process.env.ADMIN_SESSION_SECRET)return json(res,503,{error:'Admin environment variables are not configured.'});
   if(!safeEqual(input.password,process.env.ADMIN_PASSWORD))return json(res,401,{error:'Incorrect admin password.'});
   setAdminCookie(res);return json(res,200,{ok:true});
  }
  if(action==='logout'){clearAdminCookie(res);return json(res,200,{ok:true});}
  if(!adminCookie(req))return json(res,401,{error:'Admin sign-in required.'});
  const supabase=db();
  if(req.method==='GET'&&action==='overview'){
   const [users,payments,subs,presence,settings,profileCount]=await Promise.all([
    supabase.auth.admin.listUsers({page:1,perPage:1}),
    supabase.from('aj_payments').select('id,tx_ref,user_id,plan_code,amount_ugx,status,phone,created_at').order('created_at',{ascending:false}).limit(100),
    supabase.from('aj_subscriptions').select('id,user_id,plan_code,status,starts_at,ends_at,created_at').order('created_at',{ascending:false}).limit(100),
    supabase.from('aj_user_presence').select('user_id,last_seen'),
    supabase.from('aj_app_settings').select('*'),
    supabase.from('aj_profiles').select('user_id',{count:'exact',head:true})
   ]);
   if(users.error)throw users.error;if(profileCount.error)throw profileCount.error;if(payments.error)throw payments.error;if(subs.error)throw subs.error;if(presence.error)throw presence.error;if(settings.error)throw settings.error;
   const cutoff=Date.now()-120000;const online=(presence.data||[]).filter(x=>new Date(x.last_seen).getTime()>cutoff).length;
   return json(res,200,{userCount:profileCount.count??users.data.total??0,onlineCount:online,offlineCount:Math.max(0,(profileCount.count??users.data.total??0)-online),payments:payments.data||[],subscriptions:subs.data||[],settings:settings.data||[],plans:await getPlans(supabase)});
  }
  if(req.method==='GET'&&action==='users'){
   const page=Math.max(1,Number(req.query?.page)||1),perPage=Math.min(100,Math.max(1,Number(req.query?.perPage)||100));
   const {data,error}=await supabase.auth.admin.listUsers({page,perPage});if(error)throw error;
   const ids=(data.users||[]).map(u=>u.id);
   const [subs,profiles,presence,profileCount]=await Promise.all([
    ids.length?supabase.from('aj_subscriptions').select('*').in('user_id',ids).order('created_at',{ascending:false}):Promise.resolve({data:[]}),
    ids.length?supabase.from('aj_profiles').select('*').in('user_id',ids):Promise.resolve({data:[]}),
    ids.length?supabase.from('aj_user_presence').select('*').in('user_id',ids):Promise.resolve({data:[]}),
    supabase.from('aj_profiles').select('user_id',{count:'exact',head:true})
   ]);
   for(const result of [subs,profiles,presence,profileCount])if(result.error)throw result.error;
   const cutoff=Date.now()-120000;
   const users=(data.users||[]).map(u=>{
    const latest=(subs.data||[]).find(s=>s.user_id===u.id)||null;
    const seen=(presence.data||[]).find(p=>p.user_id===u.id)||null;
    const profile=(profiles.data||[]).find(p=>p.user_id===u.id)||null;
    return {id:u.id,email:u.email||'',created_at:u.created_at,confirmed_at:u.email_confirmed_at||null,last_sign_in_at:u.last_sign_in_at||null,banned_until:u.banned_until||null,display_name:profile?.display_name||'',phone:profile?.phone||'',subscription:latest,last_seen:seen?.last_seen||null,is_online:!!seen&&new Date(seen.last_seen).getTime()>cutoff};
   });
   return json(res,200,{users,total:profileCount.count??data.total??users.length,page,perPage,hasMore:users.length===perPage});
  }
  if(req.method==='POST'){
   const input=await body(req);
   if(action==='set-subscription'){
    const currentPlans=await getPlans(supabase),plan=currentPlans[input.planCode];if(!plan||!input.userId)return json(res,400,{error:'Valid user and plan required.'});
    const now=new Date().toISOString(),ends=plan.days?addDays(now,Number(plan.days)):null;
    const {data,error}=await supabase.from('aj_subscriptions').insert({user_id:input.userId,plan_code:input.planCode,status:input.planCode==='lifetime'?'lifetime':'active',starts_at:now,ends_at:ends}).select().single();
    if(error)throw error;return json(res,200,{ok:true,subscription:data});
   }
   if(action==='ban-user'){
    if(!input.userId)return json(res,400,{error:'User ID required.'});
    const {data,error}=await supabase.auth.admin.updateUserById(input.userId,{ban_duration:input.banned?'876000h':'none'});
    if(error)throw error;return json(res,200,{ok:true,user:{id:data.user.id,banned_until:data.user.banned_until||null}});
   }
   if(action==='delete-user'){
    if(!input.userId)return json(res,400,{error:'User ID required.'});
    const {error}=await supabase.auth.admin.deleteUser(input.userId);if(error)throw error;
    return json(res,200,{ok:true});
   }
   if(action==='verify-payment'){
    if(!input.paymentId)return json(res,400,{error:'Payment ID required.'});
    const {data:p,error}=await supabase.from('aj_payments').select('*').eq('id',input.paymentId).single();if(error||!p)return json(res,404,{error:'Payment not found.'});
    if(p.status==='verified')return json(res,409,{error:'This payment has already been approved.'});
    const currentPlans=await getPlans(supabase),plan=currentPlans[p.plan_code];if(!plan)return json(res,400,{error:'The payment plan no longer exists.'});
    const now=new Date().toISOString();
    const {data:updated,error:updateError}=await supabase.from('aj_payments').update({status:'verified',verified_at:now}).eq('id',p.id).select().single();if(updateError)throw updateError;
    const {error:subError}=await supabase.from('aj_subscriptions').insert({user_id:p.user_id,plan_code:p.plan_code,status:p.plan_code==='lifetime'?'lifetime':'active',starts_at:now,ends_at:plan.days?addDays(now,Number(plan.days)):null});if(subError)throw subError;
    return json(res,200,{ok:true,payment:updated});
   }
   if(action==='set-ads'){
    const {error}=await supabase.from('aj_app_settings').upsert({setting_key:'ads_enabled',setting_value:!!input.enabled,updated_at:new Date().toISOString()});if(error)throw error;return json(res,200,{ok:true});
   }
   if(action==='update-plan'){
    const current=await getPlans(supabase);if(!current[input.planCode]||!Number.isInteger(Number(input.price))||Number(input.price)<0)return json(res,400,{error:'Valid plan and price required.'});
    const next={...current,[input.planCode]:{...current[input.planCode],price:Number(input.price)}};
    const {error}=await supabase.from('aj_app_settings').upsert({setting_key:'plans',setting_value:next,updated_at:new Date().toISOString()});if(error)throw error;return json(res,200,{ok:true,plans:next});
   }
  }
  return json(res,405,{error:'Unsupported admin action'});
 }catch(e){return json(res,500,{error:e.message||'Admin API error'});}
}
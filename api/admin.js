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
   const [users,payments,subs]=await Promise.all([
    supabase.from('aj_profiles').select('user_id',{count:'exact',head:true}),
    supabase.from('aj_payments').select('id,tx_ref,user_id,plan_code,amount_ugx,status,phone,created_at').order('created_at',{ascending:false}).limit(100),
    supabase.from('aj_subscriptions').select('id,user_id,plan_code,status,starts_at,ends_at,created_at').order('created_at',{ascending:false}).limit(100)
   ]);
   const {data:settings}=await supabase.from('aj_app_settings').select('*');
   return json(res,200,{userCount:users.count||0,payments:payments.data||[],subscriptions:subs.data||[],settings:settings||[],plans:await getPlans(supabase)});
  }
  if(req.method==='GET'&&action==='users'){
   const {data,error}=await supabase.auth.admin.listUsers({page:1,perPage:200});
   if(error)throw error;
   const ids=(data.users||[]).map(u=>u.id);
   const {data:subs}=ids.length?await supabase.from('aj_subscriptions').select('*').in('user_id',ids).order('created_at',{ascending:false}):{data:[]};
   return json(res,200,{users:(data.users||[]).map(u=>({...u,subscription:(subs||[]).find(s=>s.user_id===u.id)||null}))});
  }
  if(req.method==='POST'){
   const input=await body(req);
   if(action==='set-subscription'){
    const plan=plans[input.planCode];if(!plan||!input.userId)return json(res,400,{error:'Valid user and plan required.'});
    const now=new Date().toISOString();const ends=plan.days?addDays(now,plan.days):null;
    const {data,error}=await supabase.from('aj_subscriptions').insert({user_id:input.userId,plan_code:input.planCode,status:input.planCode==='lifetime'?'lifetime':'active',starts_at:now,ends_at:ends}).select().single();
    if(error)throw error;return json(res,200,{ok:true,subscription:data});
   }
   if(action==='verify-payment'){
    if(!input.paymentId)return json(res,400,{error:'Payment ID required.'});
    const {data:p,error}=await supabase.from('aj_payments').select('*').eq('id',input.paymentId).single();if(error||!p)return json(res,404,{error:'Payment not found.'});
    if(p.status==='verified')return json(res,409,{error:'This payment has already been approved.'});
    // Admin must confirm the payment against JPesa merchant transaction history before approving.
    const {data:updated,error:updateError}=await supabase.from('aj_payments').update({status:'verified',verified_at:new Date().toISOString()}).eq('id',p.id).select().single();if(updateError)throw updateError;
    const plan=plans[p.plan_code];const now=new Date().toISOString();const {error:subError}=await supabase.from('aj_subscriptions').insert({user_id:p.user_id,plan_code:p.plan_code,status:p.plan_code==='lifetime'?'lifetime':'active',starts_at:now,ends_at:plan?.days?addDays(now,plan.days):null});if(subError)throw subError;
    return json(res,200,{ok:true,payment:updated});
   }
   if(action==='set-ads'){
    const {error}=await supabase.from('aj_app_settings').upsert({setting_key:'ads_enabled',setting_value:!!input.enabled,updated_at:new Date().toISOString()});if(error)throw error;return json(res,200,{ok:true});
   }
   if(action==='update-plan'){
    if(!plans[input.planCode]||!Number.isInteger(Number(input.price))||Number(input.price)<0)return json(res,400,{error:'Valid plan and price required.'});
    const {data:current}=await supabase.from('aj_app_settings').select('setting_value').eq('setting_key','plans').maybeSingle();
    const next={...(current?.setting_value||plans),[input.planCode]:{...(current?.setting_value?.[input.planCode]||plans[input.planCode]),price:Number(input.price)}};
    const {error}=await supabase.from('aj_app_settings').upsert({setting_key:'plans',setting_value:next,updated_at:new Date().toISOString()});if(error)throw error;return json(res,200,{ok:true,plans:next});
   }
  }
  return json(res,405,{error:'Unsupported admin action'});
 }catch(e){return json(res,500,{error:e.message||'Admin API error'});}
}

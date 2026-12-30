import {db,json,body,userFromRequest,latestSubscription,activeEntitlement,getPlans} from '../lib/aj.js';
import nodemailer from 'nodemailer';
const DEFAULT_LIMITS={two_days:1,one_week:1,two_weeks:2,one_month:3,six_months:5,one_year:8,lifetime:10};

async function sendDeviceReplacementEmail(user,oldDevice,newLabel){
 const gmailUser=process.env.GMAIL_USER,appPassword=String(process.env.GMAIL_APP_PASSWORD||'').replace(/\s+/g,'');
 if(!gmailUser||!appPassword||!user.email)return {sent:false,reason:'email_not_configured'};
 const oldLabel=String(oldDevice?.label||'Another device').replace(/[<>]/g,'');
 const currentLabel=String(newLabel||'New device').replace(/[<>]/g,'');
 const transporter=nodemailer.createTransport({
  host:'smtp.gmail.com',port:587,secure:false,
  auth:{user:gmailUser,pass:appPassword},
  connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000
 });
 const text='One of your registered AJ TV devices ('+oldLabel+') has been logged out because your subscription reached its device limit. Your new device ('+currentLabel+') has now been added. Please sign in to AJ TV on the new device to continue watching. If you did not make this change, update your password and contact AJ TV support.';
 const html='<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#18202b"><h2>AJ TV device security notice</h2><p>Hello,</p><p>One of your registered AJ TV devices ('+oldLabel+') has been logged out because your subscription reached its device limit.</p><p>Your new device ('+currentLabel+') has now been added. Please sign in to AJ TV on the new device to continue watching.</p><p>If you did not make this change, please update your password and contact AJ TV support.</p><p>Regards,<br>AJ TV Support</p></div>';
 await transporter.sendMail({from:{name:'AJ TV',address:gmailUser},to:user.email,subject:'AJ TV: one of your devices was logged out',text,html});
 return {sent:true};
}
async function deviceList(supabase,userId){const {data,error}=await supabase.from('aj_user_devices').select('id,device_key,label,first_seen,last_seen').eq('user_id',userId).order('last_seen',{ascending:false});if(error)throw error;return data||[]}
export default async function handler(req,res){
 try{
  const supabase=db(),user=await userFromRequest(req,supabase);
  if(!user)return json(res,401,{error:'Sign in required'});
  const action=String(req.query?.action||'');
  if(req.method==='POST'&&action==='delete'){
   const {error}=await supabase.auth.admin.deleteUser(user.id);
   if(error){console.error('AJ TV account deletion failed:',error.message);return json(res,500,{error:'The account could not be deleted right now. Please contact AJ TV support.'});}
   return json(res,200,{ok:true,message:'Account deleted.'});
  }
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
   let emailNotice={sent:false};
   if(replacedDevice){try{emailNotice=await sendDeviceReplacementEmail(user,replacedDevice,label);}catch(mailError){console.error('AJ TV device replacement email failed:',mailError.message);emailNotice={sent:false,reason:'send_failed'};}}
   return json(res,200,{ok:true,limit,replacedDevice:replacedDevice?{label:replacedDevice.label,last_seen:replacedDevice.last_seen}:null,emailNotice,devices:await deviceList(supabase,user.id)});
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
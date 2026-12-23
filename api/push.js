import webpush from 'web-push';
import {db,json,body,userFromRequest,adminCookie} from '../lib/aj.js';
import {sendAudienceNotification} from '../lib/notification-delivery.js';

function configure(){const pub=process.env.VAPID_PUBLIC_KEY,priv=process.env.VAPID_PRIVATE_KEY;if(!pub||!priv)throw new Error('Push notifications are not configured. Add VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in Vercel.');webpush.setVapidDetails(process.env.VAPID_SUBJECT||'mailto:info@asabajumah.top',pub,priv);return pub}
export default async function handler(req,res){
 try{
  const requestUrl=new URL(req.url||'/', 'https://aj-tv.local');
  const supabase=db(),action=String(req.query?.action||requestUrl.searchParams.get('action')||'');
  if(req.method==='GET'&&action==='public-key'){const key=configure();return json(res,200,{publicKey:key})}
  if(req.method==='POST'&&action==='subscribe'){
   const user=await userFromRequest(req,supabase);if(!user)return json(res,401,{error:'Sign in required'});
   const input=await body(req),sub=input.subscription;if(!sub?.endpoint||!sub?.keys?.p256dh||!sub?.keys?.auth)return json(res,400,{error:'Invalid push subscription'});
   const {error}=await supabase.from('aj_push_subscriptions').upsert({user_id:user.id,endpoint:sub.endpoint,subscription:sub,updated_at:new Date().toISOString()},{onConflict:'endpoint'});if(error)throw error;
   return json(res,200,{ok:true});
  }
  if(req.method==='POST'&&action==='fcm-subscribe'){
   const user=await userFromRequest(req,supabase);if(!user)return json(res,401,{error:'Sign in required'});
   const input=await body(req),token=String(input.token||'').trim();
   if(token.length<40||token.length>4096)return json(res,400,{error:'Invalid Firebase registration token.'});
   const platform=input.platform==='ios'?'ios':'android';
   const {error}=await supabase.from('aj_fcm_tokens').upsert({user_id:user.id,token,platform,device_id:String(input.deviceId||'').slice(0,160)||null,updated_at:new Date().toISOString()},{onConflict:'token'});
   if(error)throw error;
   return json(res,200,{ok:true});
  }
  if(req.method==='POST'&&action==='fcm-unsubscribe'){
   const user=await userFromRequest(req,supabase);if(!user)return json(res,401,{error:'Sign in required'});
   const input=await body(req),token=String(input.token||'').trim();
   if(!token)return json(res,400,{error:'Token required.'});
   const {error}=await supabase.from('aj_fcm_tokens').delete().eq('user_id',user.id).eq('token',token);if(error)throw error;
   return json(res,200,{ok:true});
  }
  if(req.method==='POST'&&action==='unsubscribe'){
   const user=await userFromRequest(req,supabase);if(!user)return json(res,401,{error:'Sign in required'});
   const input=await body(req);if(!input.endpoint)return json(res,400,{error:'Endpoint required'});
   const {error}=await supabase.from('aj_push_subscriptions').delete().eq('user_id',user.id).eq('endpoint',input.endpoint);if(error)throw error;return json(res,200,{ok:true});
  }
  if(req.method==='POST'&&action==='broadcast'){
   if(!adminCookie(req))return json(res,401,{error:'Owner sign-in required to send app-wide notifications.'});
   const input=await body(req),title=String(input.title||'AJ TV update').slice(0,100),message=String(input.body||'New content is now available on AJ TV.').slice(0,240),requestedUrl=String(input.url||'/'),url=requestedUrl.startsWith('/')&&!requestedUrl.startsWith('//')?requestedUrl:'/',image=String(input.image||'');
   const allowedCategories=['announcements','movies','tv','radio','programmes','app_updates'];const category=allowedCategories.includes(String(input.category||''))?String(input.category):'announcements';\n   const result=await sendAudienceNotification(supabase,{title,body:message,targetUrl:url,imageUrl:image,type:category==='announcements'?'announcement':'new_content',category});
   return json(res,200,{ok:true,...result,pushConfigured:result.webSent+result.fcmSent>0});
  }
  if(req.method==='POST'&&action==='release-notification'){
   const secret=String(process.env.AJTV_RELEASE_WEBHOOK_SECRET||'');
   const supplied=String(req.headers['x-ajtv-release-secret']||req.headers.authorization||'').replace(/^Bearer\\s+/i,'');
   if(!secret||supplied!==secret)return json(res,401,{error:'Invalid release notification authorization.'});
   const input=await body(req);
   const result=await sendAudienceNotification(supabase,{title:String(input.title||'AJ TV app update available').slice(0,100),body:String(input.body||'A new AJ TV app update is ready. Tap to view and install it.').slice(0,240),targetUrl:'/download/ajtvapp',imageUrl:String(input.image||''),type:'app_update',category:'app_updates',relatedId:String(input.releaseTag||'')||null});
   return json(res,200,{ok:true,...result});
  }
  if(req.method==='POST'&&action==='renewal-reminder'){
   if(!adminCookie(req))return json(res,401,{error:'Owner sign-in required to send renewal reminders.'});
   configure();const input=await body(req),ids=[...new Set((input.userIds||[]).map(String).filter(Boolean))];
   if(!ids.length)return json(res,400,{error:'Select at least one expiring subscriber.'});
   if(ids.length>500)return json(res,400,{error:'Send reminders to no more than 500 users at once.'});
   const title=String(input.title||'Your AJ TV plan is expiring soon').slice(0,100),message=String(input.body||'Your AJ TV subscription expires soon. Renew your plan to keep enjoying premium access.').slice(0,240);
   const {data:rows,error}=await supabase.from('aj_push_subscriptions').select('id,user_id,subscription').in('user_id',ids);if(error)throw error;
   let sent=0,failed=0;const expired=[];
   await Promise.all((rows||[]).map(async row=>{try{await webpush.sendNotification(row.subscription,JSON.stringify({title,body:message,url:'/'}));sent++}catch(e){failed++;if(e.statusCode===404||e.statusCode===410)expired.push(row.id)}}));
   if(expired.length)await supabase.from('aj_push_subscriptions').delete().in('id',expired);
   return json(res,200,{ok:true,selected:ids.length,subscribedDevices:(rows||[]).length,sent,failed,withoutPush:Math.max(0,ids.length-new Set((rows||[]).map(x=>x.user_id)).size)});
  }
  return json(res,405,{error:'Unsupported push action'});
 }catch(e){return json(res,500,{error:e.message||'Push service error'})}
}

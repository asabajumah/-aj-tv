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
   const user=await userFromRequest(req,supabase),input=await body(req),sub=input.subscription,deviceId=String(input.deviceId||'').trim();
   if(!sub?.endpoint||!sub?.keys?.p256dh||!sub?.keys?.auth)return json(res,400,{error:'Invalid push subscription'});
   if(deviceId.length<12||deviceId.length>180)return json(res,400,{error:'A valid device identifier is required.'});
   const {error}=await supabase.from('aj_push_subscriptions').upsert({user_id:user?.id||null,device_id:deviceId,endpoint:sub.endpoint,subscription:sub,updated_at:new Date().toISOString()},{onConflict:'endpoint'});if(error)throw error;
   return json(res,200,{ok:true,registeredAs:user?'account':'guest'});
  }
  if(req.method==='POST'&&action==='fcm-subscribe'){
   const user=await userFromRequest(req,supabase),input=await body(req),token=String(input.token||'').trim(),deviceId=String(input.deviceId||'').trim();
   if(token.length<40||token.length>4096)return json(res,400,{error:'Invalid Firebase registration token.'});
   if(deviceId.length<12||deviceId.length>180)return json(res,400,{error:'A valid device identifier is required.'});
   const platform=['android','ios'].includes(input.platform)?input.platform:'android';
   const {error}=await supabase.from('aj_fcm_tokens').upsert({user_id:user?.id||null,token,platform,device_id:deviceId,updated_at:new Date().toISOString()},{onConflict:'token'});
   if(error)throw error;
   return json(res,200,{ok:true,registeredAs:user?'account':'guest'});
  }
  if(req.method==='POST'&&action==='fcm-unsubscribe'){
   const input=await body(req),token=String(input.token||'').trim(),deviceId=String(input.deviceId||'').trim();
   if(!token||!deviceId)return json(res,400,{error:'Token and device identifier are required.'});
   const {error}=await supabase.from('aj_fcm_tokens').delete().eq('device_id',deviceId).eq('token',token);if(error)throw error;
   return json(res,200,{ok:true});
  }
  if(req.method==='POST'&&action==='unsubscribe'){
   const input=await body(req),deviceId=String(input.deviceId||'').trim();if(!input.endpoint||!deviceId)return json(res,400,{error:'Endpoint and device identifier are required.'});
   const {error}=await supabase.from('aj_push_subscriptions').delete().eq('device_id',deviceId).eq('endpoint',input.endpoint);if(error)throw error;return json(res,200,{ok:true});
  }
  if(req.method==='POST'&&action==='broadcast'){
   if(!adminCookie(req))return json(res,401,{error:'Owner sign-in required to send app-wide notifications.'});
   const input=await body(req),title=String(input.title||'AJ TV update').slice(0,100),message=String(input.body||'New content is now available on AJ TV.').slice(0,240),requestedUrl=String(input.url||'/'),url=requestedUrl.startsWith('/')&&!requestedUrl.startsWith('//')?requestedUrl:'/',image=String(input.image||'');
   const allowedCategories=['announcements','movies','tv','radio','programmes','app_updates'];const category=allowedCategories.includes(String(input.category||''))?String(input.category):'announcements';
   const result=await sendAudienceNotification(supabase,{title,body:message,targetUrl:url,imageUrl:image,type:category==='announcements'?'announcement':'new_content',category});
   return json(res,200,{ok:true,...result,pushConfigured:result.webSent+result.fcmSent>0});
  }
  if(req.method==='POST'&&action==='release-notification'){
   const input=await body(req),tag=String(input.releaseTag||'');
   if(!/^aj-tv-v\d+\.\d+\.\d+-build-\d+$/.test(tag))return json(res,400,{error:'Invalid AJ TV release tag.'});
   const githubToken=process.env.GITHUB_TOKEN;
   if(!githubToken)return json(res,503,{error:'GitHub release verification is not configured.'});
   const releaseResponse=await fetch('https://api.github.com/repos/asabajumah/-aj-tv/releases/tags/'+encodeURIComponent(tag),{headers:{Authorization:'Bearer '+githubToken,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
   if(!releaseResponse.ok)return json(res,403,{error:'This AJ TV release could not be verified.'});
   const release=await releaseResponse.json();
   const hasApk=(release.assets||[]).some(asset=>String(asset.name||'').toLowerCase().replace(/[^a-z0-9]/g,'')==='ajtvapk');
   if(release.draft||release.prerelease||release.target_commitish!=='main'||!hasApk)return json(res,403,{error:'Only published AJ TV main-branch APK releases can trigger app-update notifications.'});
   const version=String(input.version||'').slice(0,32);
   const result=await sendAudienceNotification(supabase,{title:'AJ TV app update available',body:'AJ TV version '+(version||tag)+' is ready. Tap to view and install the latest update.',targetUrl:'/download/ajtvapp',imageUrl:String(input.image||''),type:'app_update',category:'app_updates',relatedId:tag});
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

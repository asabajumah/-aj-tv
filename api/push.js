import webpush from 'web-push';
import {db,json,body,userFromRequest,adminCookie} from '../lib/aj.js';
import {sendAjFcmNotification} from '../lib/fcm.js';

function configure(){const pub=process.env.VAPID_PUBLIC_KEY,priv=process.env.VAPID_PRIVATE_KEY;if(!pub||!priv)throw new Error('Push notifications are not configured. Add VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in Vercel.');webpush.setVapidDetails(process.env.VAPID_SUBJECT||'mailto:info@asabajumah.top',pub,priv);return pub}
export default async function handler(req,res){
 let activeReleaseTag='',releaseDb=null;
 try{
  const requestUrl=new URL(req.url||'/', 'https://aj-tv.local');
  const supabase=db(),action=String(req.query?.action||requestUrl.searchParams.get('action')||'');releaseDb=supabase;
  if(req.method==='GET'&&action==='public-key'){const key=configure();return json(res,200,{publicKey:key})}
  if(req.method==='GET'&&action==='status'){const user=await userFromRequest(req,supabase);if(!user)return json(res,401,{error:'Sign in required'});const {count,error}=await supabase.from('aj_push_subscriptions').select('id',{count:'exact',head:true}).eq('user_id',user.id);if(error)throw error;const {count:fcmCount,error:fcmError}=await supabase.from('aj_fcm_tokens').select('id',{count:'exact',head:true}).eq('user_id',user.id);if(fcmError)throw fcmError;const required=['GOOGLE_CLOUD_PROJECT_ID','GOOGLE_CLOUD_PROJECT_NUMBER','GOOGLE_WIF_POOL_ID','GOOGLE_WIF_PROVIDER_ID','GOOGLE_SERVICE_ACCOUNT_EMAIL'];const fcmMissing=required.filter(key=>!process.env[key]);return json(res,200,{ok:true,subscribedDevices:count||0,pushConfigured:!!(process.env.VAPID_PUBLIC_KEY&&process.env.VAPID_PRIVATE_KEY),fcmConfigured:fcmMissing.length===0,fcmDevices:fcmCount||0,fcmMissing})}
  if(req.method==='POST'&&action==='native-subscribe'){
   const user=await userFromRequest(req,supabase);if(!user)return json(res,401,{error:'Sign in required'});
   const input=await body(req),token=String(input.token||'').trim();
   if(String(input.platform||'').toLowerCase()!=='android')return json(res,400,{error:'Native Firebase tokens are accepted only from Android devices.'});
   if(token.length<40||token.length>4096)return json(res,400,{error:'Invalid Firebase device token'});
   const deviceId=String(input.deviceId||'').slice(0,100);if(deviceId){const {error:oldError}=await supabase.from('aj_fcm_tokens').delete().eq('user_id',user.id).eq('device_id',deviceId).neq('token',token);if(oldError)throw oldError}const {error}=await supabase.from('aj_fcm_tokens').upsert({user_id:user.id,token,platform:'android',device_id:deviceId,device_label:String(input.deviceLabel||'AJ TV device').slice(0,120),updated_at:new Date().toISOString()},{onConflict:'token'});if(error)throw error;
   return json(res,200,{ok:true});
  }
  if(req.method==='POST'&&action==='release-announcement'){
   const input=await body(req),appType=String(input.appType||'aj_tv').toLowerCase(),tag=String(input.releaseTag||'').trim(),version=String(input.version||'').trim(),buildCode=Number(input.buildCode||0);
   if(!['aj_tv','aj_tv_admin'].includes(appType))return json(res,400,{error:'Unsupported app type.'});
   const prefix=appType==='aj_tv_admin'?'aj-tv-admin':'aj-tv';
   const assetName=appType==='aj_tv_admin'?'ajtvadminapk':'ajtvapk';
   const title=appType==='aj_tv_admin'?'AJ TV Admin update available':'AJ TV app update available';
   const appLabel=appType==='aj_tv_admin'?'AJ TV Admin':'AJ TV';
   const targetUrl=appType==='aj_tv_admin'?'/download/ajtvappadmin/':'/download/ajtvapp/';
   const releaseTagPattern=appType==='aj_tv_admin'?/^aj-tv-admin-v\d+\.\d+\.\d+\.\d+-build-\d+$/i:/^aj-tv-v\d+\.\d+\.\d+\.\d+-build-\d+$/i;
   if(!releaseTagPattern.test(tag)||!version||!Number.isInteger(buildCode)||buildCode<1)return json(res,400,{error:'Valid app release metadata is required.'});
   const githubToken=String(req.headers.authorization||'').replace(/^Bearer\s+/i,'').trim();
   if(!githubToken)return json(res,401,{error:'A GitHub Actions authorization token is required for release announcements.'});
   const releaseResponse=await fetch('https://api.github.com/repos/asabajumah/-aj-tv/releases/tags/'+encodeURIComponent(tag),{headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+githubToken,'X-GitHub-Api-Version':'2022-11-28'}});
   if(!releaseResponse.ok)return json(res,403,{error:'A published GitHub release is required before an announcement can be sent.'});
   const verifiedRelease=await releaseResponse.json();
   const tagVersion=tag.match(/-v(\\d+\\.\\d+\\.\\d+\\.\\d+)-build-(\\d+)$/i);
   const publishedBuildCode=Number((verifiedRelease.body||'').match(/Build code:\\s*([0-9]+)/i)?.[1]||0);
   const hasApk=(verifiedRelease.assets||[]).some(asset=>String(asset.name||'').toLowerCase().replace(/[^a-z0-9]/g,'')===assetName);
   if(verifiedRelease.tag_name!==tag||!tagVersion||tagVersion[1]!==version||publishedBuildCode!==buildCode)return json(res,403,{error:'Release version or build code does not match the published GitHub release.'});
   if(verifiedRelease.draft||verifiedRelease.prerelease||!verifiedRelease.published_at||!hasApk)return json(res,403,{error:'The published release does not contain the required APK.'});
   let {data:claim,error:claimError}=await supabase.from('aj_release_announcements').insert({release_tag:tag,app_type:appType,version,build_code:buildCode,target_url:targetUrl,status:'processing'}).select().maybeSingle();
   if(claimError&&claimError.code!=='23505')throw claimError;
   if(!claim){
    const {data:existing,error:existingError}=await supabase.from('aj_release_announcements').select('status,created_at').eq('release_tag',tag).maybeSingle();if(existingError)throw existingError;
    if(existing?.status==='sent')return json(res,200,{ok:true,duplicate:true,message:'This release was already announced.'});
    const stale=existing?.status==='processing'&&Date.now()-new Date(existing.created_at).getTime()>10*60*1000;
    if(stale){const {data:recovered,error:recoverError}=await supabase.from('aj_release_announcements').update({status:'processing',created_at:new Date().toISOString()}).eq('release_tag',tag).eq('status','processing').lt('created_at',new Date(Date.now()-10*60*1000).toISOString()).select().maybeSingle();if(recoverError)throw recoverError;claim=recovered}
    if(!claim)return json(res,409,{error:'This release announcement is already being processed.'});
   }
   activeReleaseTag=tag;
   const message=appLabel+' '+version+' is ready. Tap to download the latest app update.';
   const userIds=[];for(let page=1;;page++){const {data:users,error:userError}=await supabase.auth.admin.listUsers({page,perPage:1000});if(userError)throw userError;const batch=(users.users||[]).map(user=>user.id);userIds.push(...batch);if(batch.length<1000)break;}
   for(let i=0;i<userIds.length;i+=500){const rows=userIds.slice(i,i+500).map(user_id=>({user_id,title,body:message,target_url:targetUrl,notification_type:'app_update'}));if(rows.length){const {error}=await supabase.from('aj_notifications').insert(rows);if(error)throw error}}
   let webSent=0,webFailed=0;
   if(process.env.VAPID_PUBLIC_KEY&&process.env.VAPID_PRIVATE_KEY){
    try{configure();const {data:subs,error}=await supabase.from('aj_push_subscriptions').select('id,subscription');if(error)throw error;const expired=[];await Promise.all((subs||[]).map(async row=>{try{await webpush.sendNotification(row.subscription,JSON.stringify({title,body:message,url:targetUrl,icon:'/icons/aj-tv-radio.png',badge:'/icons/aj-tv-radio.png'}));webSent++}catch(e){webFailed++;if(e.statusCode===404||e.statusCode===410)expired.push(row.id)}}));if(expired.length)await supabase.from('aj_push_subscriptions').delete().in('id',expired)}catch(error){console.warn(appLabel+' release web push:',error?.message||error)}
   }
   let fcm={configured:false,sent:0,failed:0,devices:0};try{fcm=await sendAjFcmNotification(supabase,{title,body:message,url:targetUrl})}catch(error){console.warn(appLabel+' release FCM:',error?.message||error)}
   const {error:finishError}=await supabase.from('aj_release_announcements').update({status:'sent',sent_at:new Date().toISOString(),in_app_sent:userIds.length,web_push_sent:webSent,fcm_sent:fcm.sent||0}).eq('release_tag',tag);if(finishError)throw finishError;
   return json(res,200,{ok:true,appType,releaseTag:tag,inAppSent:userIds.length,webSent,webFailed,fcmSent:fcm.sent||0,fcmFailed:fcm.failed||0,fcmDevices:fcm.devices||0,fcmConfigured:!!fcm.configured});
  }
  if(req.method==='GET'&&action==='status'){const user=await userFromRequest(req,supabase);if(!user)return json(res,401,{error:'Sign in required'});const {count,error}=await supabase.from('aj_push_subscriptions').select('id',{count:'exact',head:true}).eq('user_id',user.id);if(error)throw error;return json(res,200,{ok:true,subscribedDevices:count||0,pushConfigured:!!(process.env.VAPID_PUBLIC_KEY&&process.env.VAPID_PRIVATE_KEY)})}
  if(req.method==='POST'&&action==='subscribe'){
   const user=await userFromRequest(req,supabase);if(!user)return json(res,401,{error:'Sign in required'});
   const input=await body(req),sub=input.subscription;if(!sub?.endpoint||!sub?.keys?.p256dh||!sub?.keys?.auth)return json(res,400,{error:'Invalid push subscription'});
   const {error}=await supabase.from('aj_push_subscriptions').upsert({user_id:user.id,endpoint:sub.endpoint,subscription:sub,updated_at:new Date().toISOString()},{onConflict:'endpoint'});if(error)throw error;
   return json(res,200,{ok:true});
  }
  if(req.method==='POST'&&action==='unsubscribe'){
   const user=await userFromRequest(req,supabase);if(!user)return json(res,401,{error:'Sign in required'});
   const input=await body(req);if(!input.endpoint)return json(res,400,{error:'Endpoint required'});
   const {error}=await supabase.from('aj_push_subscriptions').delete().eq('user_id',user.id).eq('endpoint',input.endpoint);if(error)throw error;return json(res,200,{ok:true});
  }
  if(req.method==='POST'&&action==='broadcast'){
   if(!adminCookie(req))return json(res,401,{error:'Owner sign-in required to send app-wide notifications.'});
   let pushReady=true;try{configure()}catch{pushReady=false}const input=await body(req),title=String(input.title||'AJ TV update').slice(0,100),message=String(input.body||'New content is now available on AJ TV.').slice(0,240),requestedUrl=String(input.url||'/'),url=requestedUrl.startsWith('/')&&!requestedUrl.startsWith('//')?requestedUrl:'/'; 
   const {data:users,error:userError}=await supabase.auth.admin.listUsers({page:1,perPage:1000});if(userError)throw userError;
   const userIds=(users.users||[]).map(u=>u.id);
   for(let i=0;i<userIds.length;i+=500){const batch=userIds.slice(i,i+500).map(user_id=>({user_id,title,body:message,target_url:url,notification_type:'announcement'}));if(batch.length){const {error}=await supabase.from('aj_notifications').insert(batch);if(error)throw error}}
   let fcm={configured:false,sent:0,failed:0},fcmError='';try{fcm=await sendAjFcmNotification(supabase,{title,body:message,url})}catch(error){fcmError=String(error?.message||'FCM delivery failed').slice(0,240);console.error('AJ TV FCM broadcast failed:',fcmError)}
   if(!pushReady)return json(res,200,{ok:true,sent:0,failed:0,fcmSent:fcm.sent||0,fcmFailed:fcm.failed||0,fcmDevices:fcm.devices||0,fcmError,inAppSent:userIds.length,pushConfigured:false,fcmConfigured:!!fcm.configured});
   const {data:rows,error}=await supabase.from('aj_push_subscriptions').select('id,subscription');if(error)throw error;
   let sent=0,failed=0;const expired=[];
   await Promise.all((rows||[]).map(async row=>{try{await webpush.sendNotification(row.subscription,JSON.stringify({title,body:message,url,icon:'/icons/aj-tv-radio.png',badge:'/icons/aj-tv-radio.png'}));sent++}catch(e){failed++;if(e.statusCode===404||e.statusCode===410)expired.push(row.id)}}));
   if(expired.length)await supabase.from('aj_push_subscriptions').delete().in('id',expired);
   return json(res,200,{ok:true,sent,failed,fcmSent:fcm.sent||0,fcmFailed:fcm.failed||0,fcmDevices:fcm.devices||0,fcmError,subscribedDevices:(rows||[]).length,inAppSent:userIds.length,pushConfigured:true,fcmConfigured:!!fcm.configured});
   return json(res,200,{ok:true,sent,failed,subscribedDevices:(rows||[]).length,inAppSent:userIds.length,pushConfigured:true});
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
 }catch(e){if(activeReleaseTag&&releaseDb){try{await releaseDb.from('aj_release_announcements').update({status:'failed'}).eq('release_tag',activeReleaseTag).eq('status','processing')}catch{}}return json(res,500,{error:e.message||'Push service error'})}
}

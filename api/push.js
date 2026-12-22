import webpush from 'web-push';
import {db,json,body,userFromRequest,adminCookie} from '../lib/aj.js';
import {sendAjFcmNotification} from '../lib/fcm.js';

function configure(){const pub=process.env.VAPID_PUBLIC_KEY,priv=process.env.VAPID_PRIVATE_KEY;if(!pub||!priv)throw new Error('Push notifications are not configured. Add VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in Vercel.');webpush.setVapidDetails(process.env.VAPID_SUBJECT||'mailto:info@asabajumah.top',pub,priv);return pub}
export default async function handler(req,res){
 try{
  const requestUrl=new URL(req.url||'/', 'https://aj-tv.local');
  const supabase=db(),action=String(req.query?.action||requestUrl.searchParams.get('action')||'');
  if(req.method==='GET'&&action==='public-key'){const key=configure();return json(res,200,{publicKey:key})}
  if(req.method==='GET'&&action==='status'){const user=await userFromRequest(req,supabase);if(!user)return json(res,401,{error:'Sign in required'});const {count,error}=await supabase.from('aj_push_subscriptions').select('id',{count:'exact',head:true}).eq('user_id',user.id);if(error)throw error;return json(res,200,{ok:true,subscribedDevices:count||0,pushConfigured:!!(process.env.VAPID_PUBLIC_KEY&&process.env.VAPID_PRIVATE_KEY)})}
  if(req.method==='POST'&&action==='native-subscribe'){
   const user=await userFromRequest(req,supabase);if(!user)return json(res,401,{error:'Sign in required'});
   const input=await body(req),token=String(input.token||'').trim();
   if(token.length<40||token.length>4096)return json(res,400,{error:'Invalid Firebase device token'});
   const {error}=await supabase.from('aj_fcm_tokens').upsert({user_id:user.id,token,platform:String(input.platform||'android').slice(0,20),device_id:String(input.deviceId||'').slice(0,100),device_label:String(input.deviceLabel||'AJ TV device').slice(0,120),updated_at:new Date().toISOString()},{onConflict:'token'});
   if(error)throw error;
   return json(res,200,{ok:true});
  }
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
   let fcmSent=0,fcmFailed=0,fcmConfigured=!!(process.env.GOOGLE_CLOUD_PROJECT_ID&&process.env.GOOGLE_CLOUD_PROJECT_NUMBER&&process.env.GOOGLE_WIF_POOL_ID&&process.env.GOOGLE_WIF_PROVIDER_ID&&process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL);
   if(fcmConfigured){
    try{
     const {getVercelOidcToken}=await import('@vercel/oidc');
     const {ExternalAccountClient}=await import('google-auth-library');
     const projectNumber=process.env.GOOGLE_CLOUD_PROJECT_NUMBER;
     const poolId=process.env.GOOGLE_WIF_POOL_ID;
     const providerId=process.env.GOOGLE_WIF_PROVIDER_ID;
     const serviceAccount=process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
     const authClient=ExternalAccountClient.fromJSON({
      type:'external_account',
      audience:`//iam.googleapis.com/projects/${projectNumber}/locations/global/workloadIdentityPools/${poolId}/providers/${providerId}`,
      subject_token_type:'urn:ietf:params:oauth:token-type:jwt',
      token_url:'https://sts.googleapis.com/v1/token',
      service_account_impersonation_url:`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${serviceAccount}:generateAccessToken`,
      subject_token_supplier:{getSubjectToken:()=>getVercelOidcToken()}
     });
     if(!authClient)throw Error('Google workload identity configuration is incomplete.');
     const access=await authClient.getAccessToken();
     const accessToken=typeof access==='string'?access:access?.token;
     if(!accessToken)throw Error('Google Cloud did not issue an FCM access token.');
     const {data:tokens,error:tokenError}=await supabase.from('aj_fcm_tokens').select('id,token');if(tokenError)throw tokenError;
     const dead=[];
     for(let i=0;i<(tokens||[]).length;i+=100){
      const batch=tokens.slice(i,i+100);
      const results=await Promise.all(batch.map(async row=>{
       try{
        const response=await fetch(`https://fcm.googleapis.com/v1/projects/${process.env.GOOGLE_CLOUD_PROJECT_ID}/messages:send`,{method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},body:JSON.stringify({message:{token:row.token,notification:{title,body:message},data:{url,notification_type:'announcement'},android:{priority:'HIGH',notification:{channel_id:'aj-tv-updates',sound:'default'}}}})});
        const result=await response.json().catch(()=>({}));
        if(response.ok)return {ok:true};
        const errorCode=result?.error?.details?.find(x=>x.errorCode)?.errorCode||result?.error?.status||'';
        if(errorCode==='UNREGISTERED'||errorCode==='INVALID_ARGUMENT'&&String(result?.error?.message||'').toLowerCase().includes('registration token'))dead.push(row.id);
        console.error('AJ TV FCM send failed:',response.status,result?.error?.message||errorCode||'Unknown FCM error');
        return {ok:false};
       }catch(error){console.error('AJ TV FCM request failed:',error?.message||error);return {ok:false}}
      }));
      fcmSent+=results.filter(x=>x.ok).length;fcmFailed+=results.filter(x=>!x.ok).length;
     }
     if(dead.length)await supabase.from('aj_fcm_tokens').delete().in('id',dead);
    }catch(error){fcmConfigured=false;console.error('AJ TV FCM authentication/delivery failed:',error?.message||error)}
   }
   if(!pushReady&&!fcmConfigured)return json(res,200,{ok:true,sent:0,failed:0,fcmSent,fcmFailed,inAppSent:userIds.length,pushConfigured:false,fcmConfigured:false});
   const {data:rows,error}=await supabase.from('aj_push_subscriptions').select('id,subscription');if(error)throw error;
   let sent=0,failed=0;const expired=[];
   await Promise.all((rows||[]).map(async row=>{try{await webpush.sendNotification(row.subscription,JSON.stringify({title,body:message,url,icon:'/icons/aj-tv-radio.png',badge:'/icons/aj-tv-radio.png'}));sent++}catch(e){failed++;if(e.statusCode===404||e.statusCode===410)expired.push(row.id)}}));
   if(expired.length)await supabase.from('aj_push_subscriptions').delete().in('id',expired);
   return json(res,200,{ok:true,sent,failed,fcmSent,fcmFailed,subscribedDevices:(rows||[]).length,inAppSent:userIds.length,pushConfigured:true,fcmConfigured});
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
   let fcm={configured:false,sent:0,failed:0};try{fcm=await sendAjFcmNotification(supabase,{userIds:ids,title,body:message,url:'/'})}catch(error){console.warn('AJ TV renewal FCM failed:',error?.message||error)}
   return json(res,200,{ok:true,selected:ids.length,subscribedDevices:(rows||[]).length,sent,failed,fcmSent:fcm.sent||0,fcmFailed:fcm.failed||0,withoutPush:Math.max(0,ids.length-new Set((rows||[]).map(x=>x.user_id)).size)});
  }
  return json(res,405,{error:'Unsupported push action'});
 }catch(e){return json(res,500,{error:e.message||'Push service error'})}
}

import webpush from 'web-push';
import {GoogleAuth} from 'google-auth-library';
import {getVercelOidcToken} from '@vercel/oidc';

function configureWebPush(){
 const pub=process.env.VAPID_PUBLIC_KEY,priv=process.env.VAPID_PRIVATE_KEY;
 if(!pub||!priv)return false;
 webpush.setVapidDetails(process.env.VAPID_SUBJECT||'mailto:info@asabajumah.top',pub,priv);
 return true;
}
async function getFcmCredentials(){
 const projectId=process.env.GOOGLE_CLOUD_PROJECT_ID||process.env.FIREBASE_PROJECT_ID||'aj-tv-51f5c';
 const serviceJson=process.env.FIREBASE_SERVICE_ACCOUNT_JSON||process.env.GOOGLE_SERVICE_ACCOUNT_JSON||process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON;
 if(serviceJson){
  let credentials;try{credentials=JSON.parse(serviceJson)}catch{throw new Error('Firebase service-account JSON is invalid.')}
  if(!credentials.project_id||!credentials.client_email||!credentials.private_key)throw new Error('Firebase service-account JSON is missing project_id, client_email or private_key.');
  const auth=new GoogleAuth({credentials,scopes:['https://www.googleapis.com/auth/firebase.messaging']});
  const client=await auth.getClient(),access=await client.getAccessToken();
  if(!access?.token)throw new Error('Firebase service-account authentication did not return an access token.');
  return {projectId:credentials.project_id,accessToken:access.token};
 }
 const poolProjectNumber=process.env.GOOGLE_CLOUD_PROJECT_NUMBER,poolId=process.env.GOOGLE_WIF_POOL_ID,providerId=process.env.GOOGLE_WIF_PROVIDER_ID,serviceAccount=process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
 if(!projectId||!poolProjectNumber||!poolId||!providerId||!serviceAccount)return null;
 const audience=`//iam.googleapis.com/projects/${poolProjectNumber}/locations/global/workloadIdentityPools/${poolId}/providers/${providerId}`;
 const subjectToken=await getVercelOidcToken({audience});
 const exchangeResponse=await fetch('https://sts.googleapis.com/v1/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:token-exchange',audience,requested_token_type:'urn:ietf:params:oauth:token-type:access_token',scope:'https://www.googleapis.com/auth/cloud-platform',subject_token_type:'urn:ietf:params:oauth:token-type:jwt',subject_token:String(subjectToken||'')})});
 const exchange=await exchangeResponse.json().catch(()=>({}));
 if(!exchangeResponse.ok||!exchange.access_token)throw new Error('Google STS token exchange failed: '+String(exchange.error_description||exchange.error||exchangeResponse.status).slice(0,300));
 const impersonationUrl='https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/'+encodeURIComponent(serviceAccount)+':generateAccessToken';
 const impersonationResponse=await fetch(impersonationUrl,{method:'POST',headers:{Authorization:'Bearer '+exchange.access_token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({scope:['https://www.googleapis.com/auth/firebase.messaging'],lifetime:'3600s'})});
 const impersonated=await impersonationResponse.json().catch(()=>({}));
 if(!impersonationResponse.ok||!impersonated.accessToken)throw new Error('Google service-account impersonation failed: '+String(impersonated.error?.message||impersonationResponse.status).slice(0,300));
 return {projectId,accessToken:impersonated.accessToken};
}
async function allUserIds(supabase){
 const ids=[];
 for(let page=1;page<=1000;page++){
  const {data,error}=await supabase.auth.admin.listUsers({page,perPage:1000});
  if(error)throw error;
  const batch=data?.users||[];ids.push(...batch.map(x=>x.id));
  if(batch.length<1000)break;
 }
 return ids;
}
export async function sendAudienceNotification(supabase,{title,body,targetUrl='/',imageUrl='',type='announcement',category='announcements',relatedId=null}={}){
 const safeTitle=String(title||'AJ TV update').slice(0,100);
 const safeBody=String(body||'New content is available on AJ TV.').slice(0,240);
 const safeTarget=String(targetUrl||'/').startsWith('/')&&!String(targetUrl||'/').startsWith('//')?String(targetUrl||'/'):'/';
 const safeImage=/^https:\/\//i.test(String(imageUrl||''))?String(imageUrl):'';
 let inAppImage=safeImage;
 if(!inAppImage){
  const {data:watermark,error:watermarkError}=await supabase.from('aj_app_settings').select('setting_value').eq('setting_key','movie_watermark').maybeSingle();
  if(watermarkError&&watermarkError.code!=='42P01')throw watermarkError;
  inAppImage=typeof watermark?.setting_value==='string'?watermark.setting_value:'';
 }
 if(relatedId){
  const {data,error}=await supabase.from('aj_notifications').select('id').eq('related_id',String(relatedId)).eq('notification_type',type).limit(1);
  if(error)throw error;
  if(data?.length)return {inAppSent:0,webSent:0,webFailed:0,fcmSent:0,fcmFailed:0,duplicate:true};
 }
 const allIds=await allUserIds(supabase);
 const {data:preferences,error:preferenceError}=await supabase.from('aj_notification_preferences').select('user_id,announcements,movies,tv,radio,programmes,app_updates');
 if(preferenceError&&preferenceError.code!=='42P01')throw preferenceError;
 const preferenceMap=new Map((preferences||[]).map(x=>[x.user_id,x]));
 const ids=allIds.filter(id=>{const p=preferenceMap.get(id);return !p||p[category]!==false;});
 for(let i=0;i<ids.length;i+=500){
  const batch=ids.slice(i,i+500).map(user_id=>({user_id,title:safeTitle,body:safeBody,target_url:safeTarget,image_url:inAppImage||null,notification_type:type,related_id:relatedId?String(relatedId):null}));
  if(batch.length){const {error}=await supabase.from('aj_notifications').insert(batch);if(error)throw error;}
 }
 let webSent=0,webFailed=0,fcmSent=0,fcmFailed=0;
 if(configureWebPush()){
  const [accountRows,guestRows]=await Promise.all([
   ids.length?supabase.from('aj_push_subscriptions').select('id,user_id,subscription').in('user_id',ids):Promise.resolve({data:[],error:null}),
   supabase.from('aj_push_subscriptions').select('id,user_id,subscription').is('user_id',null)
  ]);
  if(accountRows.error)throw accountRows.error;if(guestRows.error)throw guestRows.error;
  const rows=[...(accountRows.data||[]),...(guestRows.data||[])];
  const expired=[];
  await Promise.all((rows||[]).map(async row=>{
   try{await webpush.sendNotification(row.subscription,JSON.stringify({title:safeTitle,body:safeBody,url:safeTarget,image:safeImage||undefined,icon:'/icons/aj-tv-radio.png',badge:'/icons/aj-tv-radio.png'}));webSent++;}
   catch(error){webFailed++;if(error.statusCode===404||error.statusCode===410)expired.push(row.id);}
  }));
  if(expired.length)await supabase.from('aj_push_subscriptions').delete().in('id',expired);
 }
 const wifConfigured=!!(process.env.GOOGLE_CLOUD_PROJECT_ID&&process.env.GOOGLE_CLOUD_PROJECT_NUMBER&&process.env.GOOGLE_WIF_POOL_ID&&process.env.GOOGLE_WIF_PROVIDER_ID&&process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL);
 const serviceAccountConfigured=!!(process.env.FIREBASE_SERVICE_ACCOUNT_JSON||process.env.GOOGLE_SERVICE_ACCOUNT_JSON||process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON);
 if(wifConfigured||serviceAccountConfigured){
  const [accountRows,guestRows]=await Promise.all([
   ids.length?supabase.from('aj_fcm_tokens').select('id,user_id,token').in('user_id',ids):Promise.resolve({data:[],error:null}),
   supabase.from('aj_fcm_tokens').select('id,user_id,token').is('user_id',null)
  ]);
  if(accountRows.error)throw accountRows.error;if(guestRows.error)throw guestRows.error;
  const rows=[...(accountRows.data||[]),...(guestRows.data||[])];
  if(rows.length){
   try{
    const {projectId,accessToken}=await getFcmCredentials();
    const invalid=[];
    for(let i=0;i<rows.length;i+=50){
     const batch=rows.slice(i,i+50);
     const results=await Promise.all(batch.map(async row=>{
      try{
       const response=await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`,{
        method:'POST',
        headers:{Authorization:`Bearer ${accessToken}`,'Content-Type':'application/json'},
        body:JSON.stringify({message:{
         token:row.token,
         notification:{title:safeTitle,body:safeBody,...(safeImage?{image:safeImage}:{})},
         data:{url:safeTarget,target_url:safeTarget,image_url:safeImage,notification_type:String(type||'announcement'),...(relatedId?{related_id:String(relatedId)}:{})},
         android:{priority:'HIGH',notification:{channel_id:'aj-tv-updates',...(safeImage?{image:safeImage}:{})}}
        }})
       });
       const result=await response.json().catch(()=>({}));
       if(response.ok)return {ok:true};
       const status=result?.error?.status,details=Array.isArray(result?.error?.details)?result.error.details:[];
       const fcmCode=details.map(x=>x?.errorCode).find(Boolean)||'';
       if(status==='UNREGISTERED'||status==='NOT_FOUND'||fcmCode==='SENDER_ID_MISMATCH'||response.status===404)invalid.push(row.id);
       console.error('AJ TV FCM send failed:',status||response.status,result?.error?.message||'');
       return {ok:false};
      }catch(error){console.error('AJ TV FCM send failed:',error?.message||error);return {ok:false}}
     }));
     fcmSent+=results.filter(x=>x.ok).length;
     fcmFailed+=results.filter(x=>!x.ok).length;
    }
    if(invalid.length)await supabase.from('aj_fcm_tokens').delete().in('id',invalid);
   }catch(error){fcmFailed+=rows.length;console.error('AJ TV FCM Workload Identity:',error?.message||error);}
  }
 }
 return {inAppSent:ids.length,webSent,webFailed,fcmSent,fcmFailed,pushConfigured:!!(configureWebPush()||wifConfigured||serviceAccountConfigured),duplicate:false};
}

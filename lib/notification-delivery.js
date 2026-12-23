import webpush from 'web-push';
import {getApps,initializeApp,cert} from 'firebase-admin/app';
import {getMessaging} from 'firebase-admin/messaging';

function configureWebPush(){
 const pub=process.env.VAPID_PUBLIC_KEY,priv=process.env.VAPID_PRIVATE_KEY;
 if(!pub||!priv)return false;
 webpush.setVapidDetails(process.env.VAPID_SUBJECT||'mailto:info@asabajumah.top',pub,priv);
 return true;
}
function firebaseMessaging(){
 const raw=process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
 if(!raw)return null;
 let serviceAccount;
 try{serviceAccount=JSON.parse(raw)}catch{throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON must contain valid Firebase service-account JSON.')}
 const app=getApps().find(x=>x.name==='aj-tv-notifications')||initializeApp({credential:cert(serviceAccount),projectId:serviceAccount.project_id||'aj-tv-51f5c'},'aj-tv-notifications');
 return getMessaging(app);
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
 if(!inAppImage){const {data:watermark,error:watermarkError}=await supabase.from('aj_app_settings').select('setting_value').eq('setting_key','movie_watermark').maybeSingle();if(watermarkError&&watermarkError.code!=='42P01')throw watermarkError;inAppImage=typeof watermark?.setting_value==='string'?watermark.setting_value:'';}
 if(relatedId){
  const {data,error}=await supabase.from('aj_notifications').select('id').eq('related_id',String(relatedId)).eq('notification_type',type).limit(1);
  if(error)throw error;
  if(data?.length)return {inAppSent:0,webSent:0,fcmSent:0,duplicate:true};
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
  const {data:rows,error}=await supabase.from('aj_push_subscriptions').select('id,user_id,subscription').in('user_id',ids);
  if(error)throw error;
  const expired=[];
  await Promise.all((rows||[]).map(async row=>{
   try{await webpush.sendNotification(row.subscription,JSON.stringify({title:safeTitle,body:safeBody,url:safeTarget,image:safeImage||undefined,icon:'/icons/aj-tv-radio.png',badge:'/icons/aj-tv-radio.png'}));webSent++;}
   catch(error){webFailed++;if(error.statusCode===404||error.statusCode===410)expired.push(row.id);}
  }));
  if(expired.length)await supabase.from('aj_push_subscriptions').delete().in('id',expired);
 }
 const messaging=firebaseMessaging();
 if(messaging){
  const {data:rows,error}=await supabase.from('aj_fcm_tokens').select('id,user_id,token').in('user_id',ids);
  if(error)throw error;
  const invalid=[];
  for(let i=0;i<(rows||[]).length;i+=500){
   const batch=rows.slice(i,i+500);
   if(!batch.length)continue;
   try{
    const result=await messaging.sendEachForMulticast({
     tokens:batch.map(x=>x.token),
     notification:{title:safeTitle,body:safeBody,...(safeImage?{imageUrl:safeImage}:{})},
     data:{url:safeTarget,target_url:safeTarget,notification_type:String(type||'announcement'),...(relatedId?{related_id:String(relatedId)}:{})},
     android:{priority:'high',notification:{channelId:'aj-tv-updates',clickAction:'FCM_PLUGIN_ACTIVITY'}}
    });
    fcmSent+=result.successCount;fcmFailed+=result.failureCount;
    result.responses.forEach((item,index)=>{if(!item.success&&['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(item.error?.code))invalid.push(batch[index].id);});
   }catch(error){fcmFailed+=batch.length;console.error('AJ TV FCM delivery:',error?.message||error);}
  }
  if(invalid.length)await supabase.from('aj_fcm_tokens').delete().in('id',invalid);
 }
 return {inAppSent:ids.length,webSent,webFailed,fcmSent,fcmFailed,duplicate:false};
}

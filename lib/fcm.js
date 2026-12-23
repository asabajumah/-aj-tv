import { getVercelOidcToken } from '@vercel/oidc';
import { ExternalAccountClient } from 'google-auth-library';

export async function sendAjFcmNotification(supabase,{title,body,url='/',userIds=null,image='',contentId=null,contentType='movie'}={}){
 const required=['GOOGLE_CLOUD_PROJECT_ID','GOOGLE_CLOUD_PROJECT_NUMBER','GOOGLE_WIF_POOL_ID','GOOGLE_WIF_PROVIDER_ID','GOOGLE_SERVICE_ACCOUNT_EMAIL'];
 const missing=required.filter(key=>!process.env[key]);
 if(missing.length)return {configured:false,sent:0,failed:0,reason:'Google Workload Identity settings are incomplete.'};
 const audience=`//iam.googleapis.com/projects/${process.env.GOOGLE_CLOUD_PROJECT_NUMBER}/locations/global/workloadIdentityPools/${process.env.GOOGLE_WIF_POOL_ID}/providers/${process.env.GOOGLE_WIF_PROVIDER_ID}`;
 const auth=ExternalAccountClient.fromJSON({
  type:'external_account',audience,subject_token_type:'urn:ietf:params:oauth:token-type:jwt',
  token_url:'https://sts.googleapis.com/v1/token',
  service_account_impersonation_url:`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL}:generateAccessToken`,
  subject_token_supplier:{getSubjectToken:()=>getVercelOidcToken({audience})}
 });
 if(!auth)throw new Error('Google Workload Identity could not be initialized.');
 const access=await auth.getAccessToken(),accessToken=typeof access==='string'?access:access?.token;
 if(!accessToken)throw new Error('Google Cloud did not issue an FCM access token.');
 const tokens=[];for(let offset=0;;offset+=1000){let query=supabase.from('aj_fcm_tokens').select('id,user_id,token').order('id').range(offset,offset+999);if(Array.isArray(userIds)&&userIds.length)query=query.in('user_id',userIds);const {data:page,error}=await query;if(error)throw error;tokens.push(...(page||[]));if(!page||page.length<1000)break;}
 let sent=0,failed=0;const dead=[];
 for(let i=0;i<(tokens||[]).length;i+=100){
  const batch=tokens.slice(i,i+100);
  const results=await Promise.all(batch.map(async row=>{
   try{
    const response=await fetch(`https://fcm.googleapis.com/v1/projects/${process.env.GOOGLE_CLOUD_PROJECT_ID}/messages:send`,{
     method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},
     body:JSON.stringify({message:{token:row.token,notification:{title:String(title||'AJ TV update').slice(0,100),body:String(body||'New content is available on AJ TV.').slice(0,240),...( /^https:\/\//i.test(String(image||''))?{image:String(image)}:{image:'https://radio.asabajumah.top/icons/aj-tv-radio.png'})},data:{url:String(url||'/').startsWith('/')?String(url||'/'):'/',target_url:String(url||'/').startsWith('/')?String(url||'/'):'/',notification_type:'aj_tv_update',...(contentId?{content_id:String(contentId),content_type:String(contentType||'movie')}:{})},android:{priority:'HIGH',notification:{channel_id:'aj-tv-updates',sound:'default',...( /^https:\/\//i.test(String(image||''))?{image:String(image)}:{})}}}})
    });
    const result=await response.json().catch(()=>({}));
    if(response.ok)return true;
    const status=result?.error?.details?.find(x=>x.errorCode)?.errorCode||result?.error?.status||'';
    if(status==='UNREGISTERED'||status==='SENDER_ID_MISMATCH')dead.push(row.id);
    console.error('AJ TV FCM delivery:',response.status,result?.error?.message||status||'Unknown error');
    return false;
   }catch(error){console.error('AJ TV FCM request:',error?.message||error);return false}
  }));
  sent+=results.filter(Boolean).length;failed+=results.filter(x=>!x).length;
 }
 if(dead.length)await supabase.from('aj_fcm_tokens').delete().in('id',dead);
 return {configured:true,sent,failed,devices:(tokens||[]).length};
}

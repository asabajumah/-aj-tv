import {db,json,body,plans,adminCookie,setAdminCookie,clearAdminCookie,addDays,getPlans} from '../lib/aj.js';
import crypto from 'node:crypto';
import {sendAudienceNotification} from '../lib/notification-delivery.js';
import {publicIptvChannels} from './catalog.js';

const safeEqual=(a,b)=>{const x=Buffer.from(String(a||''));const y=Buffer.from(String(b||''));return x.length===y.length&&crypto.timingSafeEqual(x,y)};
function readCookie(req,name){const raw=req.headers.cookie||'';const item=raw.split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='));return item?decodeURIComponent(item.slice(name.length+1)):''}
function modSession(req){
 const raw=readCookie(req,'aj_mod');const parts=raw.split('.');if(parts.length!==3)return null;
 const uid=parts[0],exp=parts[1],sig=parts[2],secret=process.env.ADMIN_SESSION_SECRET||'';
 if(!uid||!exp||Number(exp)<Date.now()||!secret)return null;
 const expected=crypto.createHmac('sha256',secret).update(uid+'.'+exp).digest('hex');
 return safeEqual(sig,expected)?uid:null;
}
function setModCookie(res,uid){
 const exp=String(Date.now()+8*60*60*1000),sig=crypto.createHmac('sha256',process.env.ADMIN_SESSION_SECRET).update(uid+'.'+exp).digest('hex');
 res.setHeader('Set-Cookie',['aj_mod='+encodeURIComponent(uid+'.'+exp+'.'+sig)+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800','aj_admin=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0']);
}
function clearStaffCookies(res){res.setHeader('Set-Cookie',['aj_admin=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0','aj_mod=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0'])}
async function audit(supabase,actor,action,targetType,targetId,details){
 try{await supabase.from('aj_admin_audit').insert({actor_id:actor?.id||null,actor_label:actor?.label||'admin',action,target_type:targetType||null,target_id:targetId?String(targetId):null,details:details||{}})}catch{}
}
export default async function handler(req,res){
 try{
  const requestUrl=new URL(req.url||'/', 'https://aj-tv.local');
  const action=String(req.query?.action||requestUrl.searchParams.get('action')||'');
  if(action==='health'&&req.method==='GET'){
   const checks={supabaseUrl:!!process.env.SUPABASE_URL,serviceRoleKey:!!process.env.SUPABASE_SERVICE_ROLE_KEY,adminPassword:!!process.env.ADMIN_PASSWORD,adminSessionSecret:!!process.env.ADMIN_SESSION_SECRET};
   const tables={};let database=false;
   if(checks.supabaseUrl&&checks.serviceRoleKey){try{const s=db();const names=['aj_profiles','aj_user_presence','aj_subscriptions','aj_payments','aj_app_settings','aj_movies','aj_staff','aj_admin_audit','aj_tv_channels','aj_radio_stations'];const results=await Promise.all(names.map(async name=>{const {error}=await s.from(name).select('*',{head:true,count:'exact'}).limit(1);tables[name]=!error;return tables[name]}));database=results.every(Boolean)}catch{}}
   checks.database=database;
   return json(res,200,{checks,ready:checks.supabaseUrl&&checks.serviceRoleKey&&checks.adminPassword&&checks.adminSessionSecret&&database});
  }
  if(action==='login'&&req.method==='POST'){
   const input=await body(req);
   if(!process.env.ADMIN_PASSWORD||!process.env.ADMIN_SESSION_SECRET)return json(res,503,{error:'Admin environment variables are not configured.'});
   if(!safeEqual(input.password,process.env.ADMIN_PASSWORD))return json(res,401,{error:'Incorrect admin password.'});
   setAdminCookie(res);return json(res,200,{ok:true,role:'owner'});
  }
  if(action==='login-moderator'&&req.method==='POST'){
   const input=await body(req),url=process.env.SUPABASE_URL,key=process.env.SUPABASE_ANON_KEY;
   if(!url||!key||!process.env.ADMIN_SESSION_SECRET)return json(res,503,{error:'Moderator sign-in is not configured.'});
   const auth=await fetch(url.replace(/\/$/,'')+'/auth/v1/token?grant_type=password',{method:'POST',headers:{'Content-Type':'application/json',apikey:key},body:JSON.stringify({email:String(input.email||''),password:String(input.password||'')})});
   const authData=await auth.json().catch(()=>({}));
   if(!auth.ok||!authData.access_token)return json(res,401,{error:'Email or password is incorrect.'});
   const supabase=db(),{data:staff,error}=await supabase.from('aj_staff').select('user_id,is_active,role').eq('user_id',authData.user?.id||'').maybeSingle();
   if(error)throw error;if(!staff||!staff.is_active)return json(res,403,{error:'This account is not an active AJ TV moderator.'});
   setModCookie(res,staff.user_id);return json(res,200,{ok:true,role:'moderator'});
  }
  if(action==='logout'){res.setHeader('Set-Cookie',['aj_admin=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0','aj_mod=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0']);return json(res,200,{ok:true})}
  const supabase=db(),owner=adminCookie(req);let actor={id:null,label:'owner'},role=owner?'owner':'';
  if(!owner){
   const uid=modSession(req);
   if(uid){const {data:staff,error}=await supabase.from('aj_staff').select('user_id,is_active,role').eq('user_id',uid).maybeSingle();if(error)throw error;if(staff?.is_active){role='moderator';actor={id:uid,label:'moderator'}}}
  }
  if(!role)return json(res,401,{error:'Admin or moderator sign-in required.'});
  const ownerOnly=new Set(['outages','start-outage','resolve-outage','coupons','save-coupon','delete-coupon','movie-analytics','set-watermark','bunny-create-upload','create-movie','update-movie','delete-movie','channels','radio','create-channel','update-channel','delete-channel','create-radio','update-radio','delete-radio','finance','renewals','users','ban-user','delete-user','set-subscription','delete-subscription','payments','verify-payment','manual-approve-payment','cancel-pending-payments','set-ads','update-plan','staff','add-moderator','remove-moderator','audit','movie-requests','update-movie-request','add-vj-name','update-vj-profile','devices']);
  if(ownerOnly.has(action)&&!owner)return json(res,403,{error:'Only the account owner can perform this action.'});

  if(req.method==='GET'&&action==='outages'){
   const [{data:events,error:eventError},{data:claims,error:claimError}]=await Promise.all([
    supabase.from('aj_service_outages').select('*').order('starts_at',{ascending:false}).limit(50),
    supabase.from('aj_outage_recovery_claims').select('outage_id,days_restored')
   ]);
   if(eventError)throw eventError;if(claimError)throw claimError;
   const totals=new Map();for(const claim of claims||[]){const item=totals.get(claim.outage_id)||{count:0,days:0};item.count++;item.days+=Number(claim.days_restored||0);totals.set(claim.outage_id,item)}
   return json(res,200,{outages:(events||[]).map(event=>({...event,claims_count:totals.get(event.id)?.count||0,days_restored:totals.get(event.id)?.days||0}))});
  }
  if(req.method==='GET'&&action==='overview'){
   const [users,presence,profileCount,movieCount,settings]=await Promise.all([
    supabase.auth.admin.listUsers({page:1,perPage:1}),
    supabase.from('aj_user_presence').select('user_id,last_seen'),
    supabase.from('aj_profiles').select('user_id',{count:'exact',head:true}),
    supabase.from('aj_movies').select('id',{count:'exact',head:true}),
    owner?supabase.from('aj_app_settings').select('*'):Promise.resolve({data:[]})
   ]);
   for(const x of [users,presence,profileCount,movieCount,settings])if(x.error)throw x.error;
   const cutoff=Date.now()-120000,online=(presence.data||[]).filter(x=>new Date(x.last_seen).getTime()>cutoff).length,total=profileCount.count??users.data.total??0;
   return json(res,200,{role,userCount:total,onlineCount:online,offlineCount:Math.max(0,total-online),movieCount:movieCount.count||0,settings:settings.data||[],plans:owner?await getPlans(supabase):{}});
  }
  if(req.method==='GET'&&action==='finance'){
   let rows=[],offset=0;while(offset<100000){const {data,error}=await supabase.from('aj_payments').select('id,user_id,tx_ref,plan_code,amount_ugx,discount_ugx,status,created_at').order('created_at',{ascending:false}).range(offset,offset+999);if(error)throw error;rows.push(...(data||[]));if(!data||data.length<1000)break;offset+=1000;}const now=new Date(),startWeek=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));const day=startWeek.getUTCDay();startWeek.setUTCDate(startWeek.getUTCDate()-(day===0?6:day-1));
   const startMonth=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1)),startLastMonth=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,1));
   const verified=rows.filter(p=>p.status==='verified'),sum=list=>list.reduce((n,p)=>n+Number(p.amount_ugx||0),0),since=(p,d)=>new Date(p.created_at)>=d;
   return json(res,200,{currency:'UGX',allTime:sum(verified),customerSavings:verified.reduce((n,p)=>n+Number(p.discount_ugx||0),0),thisWeek:sum(verified.filter(p=>since(p,startWeek))),thisMonth:sum(verified.filter(p=>since(p,startMonth))),lastMonth:sum(verified.filter(p=>since(p,startLastMonth)&&new Date(p.created_at)<startMonth)),verifiedCount:verified.length,pending:rows.filter(p=>['pending','processing','review_required'].includes(String(p.status).toLowerCase())),unsuccessful:rows.filter(p=>['failed','unsuccessful','cancelled','rejected'].includes(String(p.status).toLowerCase()))});
  }
  if(req.method==='GET'&&action==='renewals'){
   const now=new Date(),until=new Date(now.getTime()+7*86400000);
   const {data,error}=await supabase.from('aj_subscriptions').select('id,user_id,plan_code,status,ends_at').in('status',['active','trialing']).gte('ends_at',now.toISOString()).lte('ends_at',until.toISOString()).order('ends_at',{ascending:true});if(error)throw error;
   const rows=[];for(const sub of data||[]){const {data:u}=await supabase.auth.admin.getUserById(sub.user_id);rows.push({...sub,email:u?.user?.email||'',daysLeft:Math.max(0,Math.ceil((new Date(sub.ends_at)-now)/86400000))})}
   return json(res,200,{users:rows});
  }
  if(req.method==='GET'&&action==='channels'){const [{data,error},feed]=await Promise.all([supabase.from('aj_tv_channels').select('*').order('created_at',{ascending:false}),publicIptvChannels()]);if(error)throw error;const saved=data||[],byUrl=new Map(saved.filter(x=>x.source_stream_url||x.stream_url).map(x=>[String(x.source_stream_url||x.stream_url).toLowerCase(),x]));const imported=feed.map(x=>{const override=byUrl.get(String(x.stream_url||'').toLowerCase());return override?{...x,...override,id:override.id,is_imported:true,source_stream_url:x.stream_url}:{...x,is_imported:true,source_stream_url:x.stream_url}});const feedUrls=new Set(feed.map(x=>String(x.stream_url||'').toLowerCase()));const savedOnly=saved.filter(x=>!feedUrls.has(String(x.source_stream_url||x.stream_url||'').toLowerCase())&&!x.source_stream_url);return json(res,200,{channels:[...savedOnly,...imported]})}
  if(req.method==='GET'&&action==='radio'){const {data,error}=await supabase.from('aj_radio_stations').select('*').order('created_at',{ascending:false});if(error)throw error;return json(res,200,{stations:data||[]})}
  if(req.method==='GET'&&action==='movie-requests'){
   const {data,error}=await supabase.from('aj_movie_requests').select('*').order('created_at',{ascending:false}).limit(500);if(error)throw error;
   const rows=[];for(const item of data||[]){const [profile,user]=await Promise.all([supabase.from('aj_profiles').select('display_name,phone').eq('user_id',item.user_id).maybeSingle(),supabase.auth.admin.getUserById(item.user_id)]);rows.push({...item,display_name:profile.data?.display_name||'',phone:profile.data?.phone||'',email:user.data?.user?.email||''})}
   return json(res,200,{requests:rows});
  }
  if(req.method==='GET'&&action==='vj-names'){
   const {data,error}=await supabase.from('aj_vj_names').select('id,name').order('name',{ascending:true});if(error)throw error;return json(res,200,{vjNames:data||[]});
  }
  if(req.method==='GET'&&action==='movies'){
   const {data,error}=await supabase.from('aj_movies').select('*').order('created_at',{ascending:false}).limit(1000);if(error)throw error;return json(res,200,{movies:data||[]});
  }
  if(req.method==='GET'&&action==='movie-by-id'){
   const id=String(requestUrl.searchParams.get('id')||req.query?.id||'');if(!id)return json(res,400,{error:'Content ID required.'});const {data,error}=await supabase.from('aj_movies').select('*').eq('id',id).maybeSingle();if(error)throw error;if(!data)return json(res,404,{error:'Content not found.'});return json(res,200,{movie:data});
  }
  if(req.method==='GET'&&action==='mobifliks-catalogue'){
   const page=Math.max(1,Math.min(10000,Number(requestUrl.searchParams.get('page')||1)||1)),limit=Math.max(10,Math.min(100,Number(requestUrl.searchParams.get('limit')||50)||50));const type=['movie','series','episode'].includes(requestUrl.searchParams.get('type'))?requestUrl.searchParams.get('type'):'movie';const q=String(requestUrl.searchParams.get('q')||'').replace(/[(),%_*]/g,' ').trim().slice(0,80);const fields='id,title,description,genre,release_year,language,poster_url,content_type,series_id,season_number,episode_number,episode_title,vj_name,video_url,download_url,is_premium,is_published,cast_members,crew,tmdb_id,backdrop_url,tagline,runtime,rating,trailer_key,source_key';let query=supabase.from('aj_movies').select(fields,{count:'exact'}).eq('content_type',type).order('title',{ascending:true});if(type==='series'){const parentIds=new Set();const {data:sourceParents,error:sourceError}=await supabase.from('aj_movies').select('id').eq('content_type','series').like('source_key','ft:%');if(sourceError)throw sourceError;(sourceParents||[]).forEach(x=>parentIds.add(x.id));for(let start=0;;start+=1000){const {data,error}=await supabase.from('aj_movies').select('series_id').eq('content_type','episode').not('series_id','is',null).or('source_key.like.ft:%,video_url.ilike.%mobifliks%,download_url.ilike.%mobifliks%').range(start,start+999);if(error)throw error;(data||[]).forEach(x=>{if(x.series_id)parentIds.add(x.series_id)});if(!data||data.length<1000)break;}const ids=[...parentIds];if(!ids.length)return json(res,200,{rows:[],total:0,page,limit,type});query=query.in('id',ids);}else{query=query.or('source_key.like.ft:%,video_url.ilike.%mobifliks%,download_url.ilike.%mobifliks%');}if(q)query=query.or('title.ilike.%'+q+'%,vj_name.ilike.%'+q+'%');query=query.range((page-1)*limit,page*limit-1);const {data,error,count}=await query;if(error)throw error;return json(res,200,{rows:data||[],total:count||0,page,limit,type});
  }
  if(req.method==='GET'&&action==='movie-analytics'){
   const period=String(requestUrl.searchParams.get('period')||req.query?.period||'today');
   const now=new Date(),start=new Date(now);
   if(period==='yesterday'){start.setUTCHours(0,0,0,0);start.setUTCDate(start.getUTCDate()-1)}
   else if(period==='week')start.setTime(now.getTime()-7*86400000);
   else if(period==='month')start.setTime(now.getTime()-30*86400000);
   else start.setUTCHours(0,0,0,0);
   const end=period==='yesterday'?new Date(start.getTime()+86400000):now;
   let rows=[],offset=0;
   while(offset<100000){const {data,error}=await supabase.from('aj_play_events').select('content_type,content_id,title,created_at').eq('content_type','movie').gte('created_at',start.toISOString()).lt('created_at',end.toISOString()).order('created_at',{ascending:false}).range(offset,offset+999);if(error)throw error;rows.push(...(data||[]));if(!data||data.length<1000)break;offset+=1000}
   const grouped=new Map();for(const row of rows){const id=String(row.content_id||'');if(!id)continue;const item=grouped.get(id)||{content_id:id,title:row.title||'Untitled',content_type:'movie',plays:0,last_played:row.created_at};item.plays++;if(new Date(row.created_at)>new Date(item.last_played))item.last_played=row.created_at;grouped.set(id,item)}
   const ids=[...grouped.keys()];let metadata=[];if(ids.length){const {data,error}=await supabase.from('aj_movies').select('id,title,content_type,series_id,episode_title,season_number,episode_number').in('id',ids);if(error)throw error;metadata=data||[]}const meta=new Map(metadata.map(x=>[String(x.id),x]));const items=[...grouped.values()].map(item=>{const movie=meta.get(item.content_id);return {...item,content_type:movie?.content_type||'movie',title:movie?.content_type==='episode'?(movie.episode_title||movie.title||item.title):movie?.title||item.title,series_id:movie?.series_id||null,season_number:movie?.season_number||null,episode_number:movie?.episode_number||null}}).sort((x,y)=>y.plays-x.plays||new Date(y.last_played)-new Date(x.last_played));
   return json(res,200,{period,from:start.toISOString(),to:end.toISOString(),totalPlays:rows.length,items});
  }
  
  if(req.method==='POST'&&action==='verify-payment'){
   const input=await body(req),paymentId=String(input.paymentId||'');
   if(!paymentId)return json(res,400,{error:'Payment ID is required.'});
   const {data:payment,error:paymentError}=await supabase.from('aj_payments').select('*').eq('id',paymentId).maybeSingle();
   if(paymentError)throw paymentError;if(!payment)return json(res,404,{error:'Payment not found.'});
   if(payment.status==='verified')return json(res,200,{ok:true,status:'verified',alreadyVerified:true});
   let saved={};try{saved=typeof payment.request_response==='string'?JSON.parse(payment.request_response):(payment.request_response||{})}catch{}
   const transactionId=String(saved.jjuma_transaction_id||'');
   if(!transactionId||!process.env.JJUMA_SECRET_KEY)return json(res,409,{error:'This payment has no JJuma transaction ID to verify.'});
   const response=await fetch('https://api.jjuma.com/api/v1/payments/verify/'+encodeURIComponent(transactionId),{headers:{Authorization:'Bearer '+process.env.JJUMA_SECRET_KEY,Accept:'application/json'}});
   const result=await response.json().catch(()=>({})),verified=result?.data||{};
   if(!response.ok)return json(res,502,{error:'JJuma could not verify this transaction right now.'});
   if(verified.status!=='successful'||Math.abs(Number(verified.amount)-Number(payment.amount??payment.amount_ugx))>=0.005||String(verified.currency||'').toUpperCase()!==String(payment.currency||'UGX').toUpperCase()){
    const status=['failed','cancelled','refunded','reversed'].includes(String(verified.status||''))?'failed':'review_required';
    await supabase.from('aj_payments').update({status,callback_payload:result}).eq('id',paymentId).neq('status','verified');
    return json(res,409,{status:verified.status||'pending',error:'JJuma has not confirmed a successful payment matching this amount and currency.'});
   }
   const {data:claimed,error:claimError}=await supabase.from('aj_payments').update({status:'processing'}).eq('id',paymentId).in('status',['pending','review_required']).select('id').maybeSingle();
   if(claimError)throw claimError;
   if(!claimed)return json(res,409,{error:'This payment is already being processed. Refresh the payment list.'});
   const plan=(await getPlans(supabase))[payment.plan_code];
   if(!plan){await supabase.from('aj_payments').update({status:'review_required'}).eq('id',paymentId);return json(res,409,{error:'The original plan configuration is missing. Payment held for review.'});}
   const now=new Date().toISOString();
   const {error:subError}=await supabase.from('aj_subscriptions').insert({user_id:payment.user_id,plan_code:payment.plan_code,status:payment.plan_code==='lifetime'?'lifetime':'active',starts_at:now,ends_at:plan.days===null?null:addDays(now,Number(plan.days)+Math.max(0,Number(payment.bonus_days||0))),bonus_downloads:Math.max(0,Number(payment.bonus_downloads||0))});
   if(subError){await supabase.from('aj_payments').update({status:'review_required'}).eq('id',paymentId);throw subError;}
   const {error:updateError}=await supabase.from('aj_payments').update({status:'verified',verified_at:now,callback_payload:result,request_response:JSON.stringify({...saved,verified_status:'successful'})}).eq('id',paymentId);
   if(updateError)throw updateError;
   await audit(supabase,actor,'payment_verified','payment',paymentId,{tx_ref:payment.tx_ref,plan_code:payment.plan_code,amount_ugx:payment.amount_ugx});
   return json(res,200,{ok:true,status:'verified',message:'JJuma confirmed the payment and the subscription is active.'});
  }
  if(req.method==='POST'&&action==='manual-approve-payment'){
   const input=await body(req),paymentId=String(input.paymentId||''),reason=String(input.reason||'').trim().slice(0,500);
   if(!paymentId||!reason)return json(res,400,{error:'Payment ID and a reason for manual approval are required.'});
   const {data:payment,error:paymentError}=await supabase.from('aj_payments').select('*').eq('id',paymentId).maybeSingle();
   if(paymentError)throw paymentError;if(!payment)return json(res,404,{error:'Payment not found.'});
   if(payment.status==='verified')return json(res,200,{ok:true,status:'verified',alreadyVerified:true});
   const {data:claimed,error:claimError}=await supabase.from('aj_payments').update({status:'processing'}).eq('id',paymentId).in('status',['pending','review_required','failed']).select('id').maybeSingle();
   if(claimError)throw claimError;if(!claimed)return json(res,409,{error:'This payment cannot be manually approved from its current status. Refresh the payment list.'});
   const plan=(await getPlans(supabase))[payment.plan_code];
   if(!plan){await supabase.from('aj_payments').update({status:'review_required'}).eq('id',paymentId);return json(res,409,{error:'The original plan configuration is missing. Payment held for review.'});}
   const now=new Date().toISOString();
   const {error:subError}=await supabase.from('aj_subscriptions').insert({user_id:payment.user_id,plan_code:payment.plan_code,status:payment.plan_code==='lifetime'?'lifetime':'active',starts_at:now,ends_at:plan.days===null?null:addDays(now,Number(plan.days)+Math.max(0,Number(payment.bonus_days||0))),bonus_downloads:Math.max(0,Number(payment.bonus_downloads||0))});
   if(subError){await supabase.from('aj_payments').update({status:'review_required'}).eq('id',paymentId);throw subError;}
   const {error:updateError}=await supabase.from('aj_payments').update({status:'verified',verified_at:now,request_response:JSON.stringify({manual_approval:{approved_by:actor.label,approved_at:now,reason}})}).eq('id',paymentId);
   if(updateError)throw updateError;
   await audit(supabase,actor,'payment_manually_approved','payment',paymentId,{tx_ref:payment.tx_ref,plan_code:payment.plan_code,amount_ugx:payment.amount_ugx,reason});
   return json(res,200,{ok:true,status:'verified',message:'Payment manually approved and subscription activated. Confirm the funds were actually received before using this action.'});
  }
  if(req.method==='POST'&&action==='cancel-pending-payments'){
   const {data,error}=await supabase.from('aj_payments').update({status:'cancelled'}).in('status',['pending','review_required']).select('id');
   if(error)throw error;const cancelled=(data||[]).length;
   await audit(supabase,actor,'pending_payments_cancelled','payment',null,{count:cancelled});
   return json(res,200,{ok:true,cancelled,message:cancelled+' pending/review-required payment(s) cancelled.'});
  }
  if(req.method==='GET'&&action==='payments'){const {data,error}=await supabase.from('aj_payments').select('id,tx_ref,user_id,plan_code,amount_ugx,list_price_ugx,discount_ugx,coupon_code,amount,currency,exchange_rate,status,phone,created_at').order('created_at',{ascending:false}).limit(200);if(error)throw error;return json(res,200,{payments:data||[]})}
  if(req.method==='GET'&&action==='coupons'){
   const {data,error}=await supabase.from('aj_coupons').select('*').order('created_at',{ascending:false});if(error)throw error;
   const coupons=await Promise.all((data||[]).map(async coupon=>{const {count}=await supabase.from('aj_payments').select('id',{count:'exact',head:true}).eq('coupon_id',coupon.id).eq('status','verified');return {...coupon,used_count:count||0}}));
   return json(res,200,{coupons});
  }
  if(req.method==='GET'&&action==='devices'){
   const {data,error}=await supabase.from('aj_app_devices').select('id,device_key,user_id,label,platform,first_seen,last_seen').order('last_seen',{ascending:false}).limit(1000);
   if(error)throw error;
   const ids=[...new Set((data||[]).map(x=>x.user_id).filter(Boolean))];
   const [profiles,accounts]=await Promise.all([
    ids.length?supabase.from('aj_profiles').select('user_id,display_name').in('user_id',ids):Promise.resolve({data:[],error:null}),
    supabase.auth.admin.listUsers({page:1,perPage:1000})
   ]);
   if(profiles.error)throw profiles.error;if(accounts.error)throw accounts.error;
   const profileMap=new Map((profiles.data||[]).map(x=>[x.user_id,x.display_name||'']));
   const emailMap=new Map((accounts.data?.users||[]).map(x=>[x.id,x.email||'']));
   const cutoff=Date.now()-120000;
   const devices=(data||[]).map(x=>({...x,device_key:undefined,display_name:profileMap.get(x.user_id)||'',email:emailMap.get(x.user_id)||'',is_guest:!x.user_id,is_online:new Date(x.last_seen).getTime()>cutoff}));
   return json(res,200,{devices,onlineCount:devices.filter(x=>x.is_online).length,offlineCount:devices.filter(x=>!x.is_online).length});
  }
  if(req.method==='GET'&&action==='staff'){
   const {data,error}=await supabase.from('aj_staff').select('user_id,role,is_active,created_at,created_by').order('created_at',{ascending:false});if(error)throw error;
   const rows=[];for(const s of data||[]){const {data:u}=await supabase.auth.admin.getUserById(s.user_id);rows.push({...s,email:u?.user?.email||'Unknown account'})}
   return json(res,200,{staff:rows});
  }
  if(req.method==='GET'&&action==='audit'){
   const {data,error}=await supabase.from('aj_admin_audit').select('*').order('created_at',{ascending:false}).limit(100);if(error)throw error;return json(res,200,{events:data||[]});
  }
  if(req.method==='GET'&&action==='users'){
   const page=Math.max(1,Number(req.query?.page)||1),perPage=Math.min(100,Math.max(1,Number(req.query?.perPage)||100));
   const {data,error}=await supabase.auth.admin.listUsers({page,perPage});if(error)throw error;const ids=(data.users||[]).map(u=>u.id);
   const [subs,profiles,presence,profileCount]=await Promise.all([
    ids.length?supabase.from('aj_subscriptions').select('*').in('user_id',ids).order('created_at',{ascending:false}):Promise.resolve({data:[]}),
    ids.length?supabase.from('aj_profiles').select('*').in('user_id',ids):Promise.resolve({data:[]}),
    ids.length?supabase.from('aj_user_presence').select('*').in('user_id',ids):Promise.resolve({data:[]}),
    supabase.from('aj_profiles').select('user_id',{count:'exact',head:true})
   ]);
   for(const x of [subs,profiles,presence,profileCount])if(x.error)throw x.error;
   const cutoff=Date.now()-120000;
   const rows=(data.users||[]).map(u=>{const latest=(subs.data||[]).find(s=>s.user_id===u.id)||null,seen=(presence.data||[]).find(p=>p.user_id===u.id)||null,profile=(profiles.data||[]).find(p=>p.user_id===u.id)||null;return {id:u.id,email:u.email||'',created_at:u.created_at,confirmed_at:u.email_confirmed_at||null,last_sign_in_at:u.last_sign_in_at||null,banned_until:u.banned_until||null,display_name:profile?.display_name||'',phone:profile?.phone||'',subscription:latest,last_seen:seen?.last_seen||null,is_online:!!seen&&new Date(seen.last_seen).getTime()>cutoff}});
   return json(res,200,{users:rows,total:profileCount.count??data.total??rows.length,page,perPage,hasMore:rows.length===perPage});
  }
  if(req.method==='POST'){
   const input=await body(req);
   if(action==='bunny-create-upload'){
    const title=String(input.title||'').trim(),fileName=String(input.fileName||'').trim(),fileType=String(input.fileType||'').trim();
    const libraryId=String(process.env.BUNNY_STREAM_LIBRARY_ID||''),apiKey=String(process.env.BUNNY_STREAM_API_KEY||'');
    if(!libraryId||!apiKey)return json(res,503,{error:'Bunny Stream is not configured in Vercel.'});
    if(!/^\d+$/.test(libraryId))return json(res,503,{error:'Bunny Stream library ID is invalid.'});
    if(!title||title.length>180||!fileName||fileName.length>240)return json(res,400,{error:'A valid movie title and file name are required.'});
    if(!fileType.startsWith('video/'))return json(res,400,{error:'Choose a video file to upload.'});
    const response=await fetch('https://video.bunnycdn.com/library/'+encodeURIComponent(libraryId)+'/videos',{method:'POST',headers:{AccessKey:apiKey,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({title})});
    const video=await response.json().catch(()=>({}));
    if(!response.ok||!video.guid)return json(res,502,{error:'Bunny could not create the video upload. Check the Stream API key permissions and library.'});
    const expirationTime=Math.floor(Date.now()/1000)+86400;
    const signature=crypto.createHash('sha256').update(libraryId+apiKey+expirationTime+video.guid).digest('hex');
    await audit(supabase,actor,'bunny_upload_created','video',video.guid,{title,fileName});
    return json(res,200,{videoId:video.guid,libraryId,expirationTime,signature,embedUrl:'https://iframe.mediadelivery.net/embed/'+libraryId+'/'+video.guid});
   }
   if(action==='update-vj-profile'){
    const name=String(input.name||'').trim().replace(/\\s+/g,' '),image=String(input.profileImageUrl||'').trim();
    if(!name||name.length>60)return json(res,400,{error:'Enter a valid saved VJ name.'});
    if(image&&!/^https:\/\//i.test(image))return json(res,400,{error:'Profile image must be an HTTPS URL.'});
    const {data,error}=await supabase.from('aj_vj_profiles').upsert({vj_name:name,profile_image_url:image,updated_at:new Date().toISOString()},{onConflict:'vj_name'}).select().single();
    if(error)throw error;await audit(supabase,actor,'vj_profile_updated','vj_profile',data.id,{name});return json(res,200,{ok:true,profile:data});
   }
   if(action==='add-vj-name'){
    const name=String(input.name||'').trim().replace(/\\s+/g,' ');if(!name||name.length>60)return json(res,400,{error:'Enter a VJ name between 1 and 60 characters.'});
    const {data:existing,error:lookupError}=await supabase.from('aj_vj_names').select('id,name').ilike('name',name).maybeSingle();if(lookupError)throw lookupError;if(existing)return json(res,200,{ok:true,vjName:existing,existing:true});
    const {data,error}=await supabase.from('aj_vj_names').insert({name}).select('id,name').single();if(error)throw error;await audit(supabase,actor,'vj_name_created','vj_name',data.id,{name});return json(res,200,{ok:true,vjName:data});
   }
   if(action==='update-movie-request'){
    const id=String(input.id||''),status=String(input.status||'');
    if(!id||!['requested','approved','added','declined'].includes(status))return json(res,400,{error:'Valid request ID and status are required.'});
    const {data,error}=await supabase.from('aj_movie_requests').update({status,updated_at:new Date().toISOString()}).eq('id',id).select().single();if(error)throw error;
    if(status==='added'){const {error:notifyError}=await supabase.from('aj_notifications').insert({user_id:data.user_id,title:'Your movie is now available',body:'The movie you requested has been added to AJ TV. Open Movies to watch it.',target_url:'/movies',notification_type:'movie_request',related_id:data.id});if(notifyError)throw notifyError}
    await audit(supabase,actor,'movie_request_updated','movie_request',id,{status});return json(res,200,{ok:true,request:data});
   }
   if(['create-channel','update-channel','delete-channel'].includes(action)){
    const sourceUrl=String(input.sourceStreamUrl||'').trim();const imported=!!(input.isImported&&sourceUrl);
    if(action==='delete-channel'){
     if(imported){let {data:existing,error:lookupError}=await supabase.from('aj_tv_channels').select('id').eq('source_stream_url',sourceUrl).maybeSingle();if(lookupError)throw lookupError;if(!existing){const legacy=await supabase.from('aj_tv_channels').select('id').eq('stream_url',sourceUrl).maybeSingle();if(legacy.error)throw legacy.error;existing=legacy.data;}if(existing){const {error}=await supabase.from('aj_tv_channels').update({is_published:false,updated_at:new Date().toISOString()}).eq('id',existing.id);if(error)throw error;}else{const {error}=await supabase.from('aj_tv_channels').insert({name:String(input.name||'Imported channel'),country:String(input.country||'Worldwide'),category:String(input.category||'General'),website:'',stream_url:sourceUrl,source_stream_url:sourceUrl,embed_url:'',logo_text:'',logo_url:String(input.logoUrl||''),is_premium:false,is_published:false,updated_at:new Date().toISOString()});if(error)throw error;}}
     else{if(!input.id)return json(res,400,{error:'Channel ID required.'});const {error}=await supabase.from('aj_tv_channels').delete().eq('id',input.id);if(error)throw error;}
     await audit(supabase,actor,'channel_deleted','channel',input.id||sourceUrl,{name:String(input.name||'')});return json(res,200,{ok:true});
    }
    const row={name:String(input.name||'').trim(),country:String(input.country||'Worldwide'),category:String(input.category||'General'),website:String(input.website||''),stream_url:String(input.streamUrl||'').trim(),source_stream_url:imported?sourceUrl:null,embed_url:String(input.embedUrl||'').trim(),logo_text:String(input.logoText||''),logo_url:String(input.logoUrl||''),is_premium:!!input.isPremium,is_published:input.isPublished!==false,updated_at:new Date().toISOString()};
    const validWebUrl=value=>{if(!value)return true;try{return ['http:','https:'].includes(new URL(value).protocol)}catch{return false}};if(!row.name||(!row.stream_url&&!row.embed_url)||!validWebUrl(row.stream_url)||!validWebUrl(row.embed_url))return json(res,400,{error:'Enter a channel name and valid authorized HTTP(S) stream or embed URL.'});
    let data,error;if(imported){let {data:existing,error:lookupError}=await supabase.from('aj_tv_channels').select('id').eq('source_stream_url',sourceUrl).maybeSingle();if(lookupError)throw lookupError;if(!existing){const legacy=await supabase.from('aj_tv_channels').select('id').eq('stream_url',sourceUrl).maybeSingle();if(legacy.error)throw legacy.error;existing=legacy.data;}const result=existing?await supabase.from('aj_tv_channels').update(row).eq('id',existing.id).select().single():await supabase.from('aj_tv_channels').insert(row).select().single();data=result.data;error=result.error;}else{if(action==='update-channel'&&!input.id)return json(res,400,{error:'Channel ID required.'});const result=action==='create-channel'?await supabase.from('aj_tv_channels').insert(row).select().single():await supabase.from('aj_tv_channels').update(row).eq('id',input.id).select().single();data=result.data;error=result.error;}
    if(error)throw error;await audit(supabase,actor,action,'channel',data.id,{name:data.name,imported});if(!imported&&action==='create-channel'&&row.is_published){await sendAudienceNotification(supabase,{title:'New TV channel on AJ TV',body:data.name+' is now available in Live TV.',targetUrl:'/?aj_tv='+encodeURIComponent('aj-'+data.id),imageUrl:data.logo_url,type:'new_content',category:'tv',relatedId:data.id});}return json(res,200,{ok:true,channel:data});
   }
   if(['create-radio','update-radio','delete-radio'].includes(action)){
    if(action==='delete-radio'){if(!input.id)return json(res,400,{error:'Station ID required.'});const {error}=await supabase.from('aj_radio_stations').delete().eq('id',input.id);if(error)throw error;await audit(supabase,actor,'radio_deleted','radio',input.id,{});return json(res,200,{ok:true})}
    const row={name:String(input.name||'').trim(),country:String(input.country||'Worldwide'),language:String(input.language||''),genre:String(input.genre||''),stream_url:String(input.streamUrl||''),website:String(input.website||''),logo_url:String(input.logoUrl||''),is_published:input.isPublished!==false,updated_at:new Date().toISOString()};
    let validStream=false;try{const parsed=new URL(row.stream_url);validStream=['http:','https:'].includes(parsed.protocol)}catch{}if(!row.name||!validStream)return json(res,400,{error:'Station name and a valid authorized HTTP(S) stream URL are required.'});
    if(action==='update-radio'&&!input.id)return json(res,400,{error:'Station ID required.'});const q=action==='create-radio'?supabase.from('aj_radio_stations').insert(row):supabase.from('aj_radio_stations').update(row).eq('id',input.id);const {data,error}=await q.select().single();if(error)throw error;await audit(supabase,actor,action,'radio',data.id,{name:data.name});if(action==='create-radio'&&row.is_published){await sendAudienceNotification(supabase,{title:'New radio station on AJ TV',body:data.name+' is now available on AJ TV Radio.',targetUrl:'/?aj_radio='+encodeURIComponent('aj-'+data.id),imageUrl:data.logo_url,type:'new_content',category:'radio',relatedId:data.id});}return json(res,200,{ok:true,station:data});
   }
   if(action==='create-movie'||action==='update-movie'){
    const contentType=['movie','series','episode'].includes(String(input.contentType||'movie'))?String(input.contentType||'movie'):'movie';
    const movie={title:String(input.title||'').trim(),description:String(input.description||''),genre:String(input.genre||'Drama'),release_year:input.releaseYear?Number(input.releaseYear):null,language:String(input.language||'Luganda'),poster_url:String(input.posterUrl||''),cast_members:String(input.castMembers||''),crew:String(input.crew||''),tmdb_id:input.tmdbId?Number(input.tmdbId):null,backdrop_url:String(input.backdropUrl||''),tagline:String(input.tagline||''),runtime:String(input.runtime||''),rating:input.rating?Number(input.rating):null,trailer_key:String(input.trailerKey||''),video_url:String(input.videoUrl||'').trim()||null,is_premium:!!input.isPremium,is_published:input.isPublished!==false,content_type:contentType,series_id:contentType==='episode'?(String(input.seriesId||'')||null):null,season_number:input.seasonNumber?Number(input.seasonNumber):null,episode_number:input.episodeNumber?Number(input.episodeNumber):null,episode_title:contentType==='episode'?String(input.title||'').trim():'',vj_name:String(input.vjName||'').trim(),download_url:String(input.downloadUrl||'').trim(),updated_at:new Date().toISOString()};
    movie.is_premium=contentType==='episode'?(input.isPremium===undefined?true:!!input.isPremium):!!input.isPremium;
    movie.access_type=movie.is_premium?'premium':'free';
    movie.upload_mode=input.uploadMode==='parts'?'parts':'full';
    const suppliedParts=Array.isArray(input.parts)?input.parts:[];movie.parts=movie.upload_mode==='parts'?suppliedParts.map((part,index)=>({part_number:Number(part.part_number)||index+1,title:String(part.title||('Part '+(index+1))).slice(0,80),video_url:String(part.video_url||'').trim()})).filter(part=>/^https:\/\//i.test(part.video_url)):[];
    if(movie.upload_mode==='parts'&&movie.parts.length<2)return json(res,400,{error:'Upload at least two movie parts to Bunny Stream before saving.'});
    if(movie.upload_mode==='parts')movie.video_url=movie.parts[0].video_url;
    if(!movie.title)return json(res,400,{error:'A title is required.'});
    if(movie.vj_name&&contentType!=='episode'){
     let duplicateQuery=supabase.from('aj_movies').select('id,title').ilike('title',movie.title).ilike('vj_name',movie.vj_name).eq('content_type',contentType).limit(1);
     if(action==='update-movie'&&input.id)duplicateQuery=duplicateQuery.neq('id',input.id);
     const {data:duplicates,error:duplicateError}=await duplicateQuery;if(duplicateError)throw duplicateError;
     if(duplicates?.length)return json(res,409,{error:'This '+contentType+' title already exists for '+movie.vj_name+'. The same title is allowed for a different VJ.'});
    }

    if(contentType!=='series'&&!movie.video_url)return json(res,400,{error:'Add an authorized playback URL for a movie or episode.'});
    if(contentType!=='movie'&&movie.upload_mode==='parts')return json(res,400,{error:'Parts mode is available for full movies only.'});
    if(contentType==='episode'&&(!movie.series_id||!movie.episode_number||movie.episode_number<1||!movie.season_number||movie.season_number<1))return json(res,400,{error:'Select a series and enter valid season and episode numbers.'});
    if(contentType==='episode'){const {data:parent,error:parentError}=await supabase.from('aj_movies').select('id,content_type').eq('id',movie.series_id).maybeSingle();if(parentError)throw parentError;if(!parent||parent.content_type!=='series')return json(res,400,{error:'The selected series could not be found.'});}
    if(movie.release_year&&(!Number.isInteger(movie.release_year)||movie.release_year<1900||movie.release_year>2100))return json(res,400,{error:'Enter a valid release year.'});
    if(movie.download_url&&!/^https?:\/\//i.test(movie.download_url))return json(res,400,{error:'Download URL must use HTTP or HTTPS.'});
    let result;
    if(action==='create-movie'){movie.created_by=actor.id;const {data,error}=await supabase.from('aj_movies').insert(movie).select().single();if(error)throw error;result=data;await audit(supabase,actor,contentType+'_created',contentType,data.id,{title:data.title})}
    else{if(!input.id)return json(res,400,{error:'Content ID required.'});const {data,error}=await supabase.from('aj_movies').update(movie).eq('id',input.id).select().single();if(error)throw error;result=data;await audit(supabase,actor,contentType+'_updated',contentType,data.id,{title:data.title})}
    if(action==='create-movie'&&movie.is_published){
     const title=contentType==='episode'?'New episode on AJ TV':'New '+(contentType==='series'?'series':'movie')+' on AJ TV';
     const label=contentType==='episode'?'S'+movie.season_number+' E'+movie.episode_number+' · ':'';
     const message=(movie.vj_name?'VJ '+movie.vj_name+' · ':'')+label+movie.title+' is now available.'+(movie.description?' '+movie.description.slice(0,180):'');
     const target=contentType==='series'?'/?aj_series='+encodeURIComponent(result.id):contentType==='episode'?'/?aj_episode='+encodeURIComponent(result.id):'/?aj_movie='+encodeURIComponent(result.id);
     await sendAudienceNotification(supabase,{title,body:message,targetUrl:target,imageUrl:movie.poster_url,type:'new_content',category:'movies',relatedId:result.id});
    }
    return json(res,200,{ok:true,movie:result});
   }
   if(action==='delete-movie'){if(!input.id)return json(res,400,{error:'Movie ID required.'});const {error}=await supabase.from('aj_movies').delete().eq('id',input.id);if(error)throw error;await audit(supabase,actor,'movie_deleted','movie',input.id,{});return json(res,200,{ok:true})}
   if(action==='add-moderator'){
    const email=String(input.email||'').trim().toLowerCase();if(!email)return json(res,400,{error:'Moderator email is required.'});
    const {data,error}=await supabase.auth.admin.listUsers({page:1,perPage:1000});if(error)throw error;
    const user=(data.users||[]).find(u=>(u.email||'').toLowerCase()===email);if(!user)return json(res,404,{error:'This person must create an AJ TV account first. Then add their registered email here.'});
    const {data:staff,error:insertError}=await supabase.from('aj_staff').upsert({user_id:user.id,role:'moderator',is_active:true,created_by:'owner'},{onConflict:'user_id'}).select().single();if(insertError)throw insertError;
    await audit(supabase,actor,'moderator_added','user',user.id,{email});return json(res,200,{ok:true,moderator:{...staff,email}});
   }
   if(action==='remove-moderator'){if(!input.userId)return json(res,400,{error:'Moderator user ID required.'});const {error}=await supabase.from('aj_staff').delete().eq('user_id',input.userId);if(error)throw error;await audit(supabase,actor,'moderator_removed','user',input.userId,{});return json(res,200,{ok:true})}
   if(action==='delete-subscription'){
    if(!input.subscriptionId)return json(res,400,{error:'Subscription ID required.'});
    const {data,error}=await supabase.from('aj_subscriptions').delete().eq('id',input.subscriptionId).select('id,user_id,plan_code').maybeSingle();if(error)throw error;if(!data)return json(res,404,{error:'Subscription not found.'});
    await audit(supabase,actor,'subscription_deleted','subscription',data.id,{userId:data.user_id,planCode:data.plan_code});return json(res,200,{ok:true,subscription:data});
   }
   if(action==='set-subscription'){
    const currentPlans=await getPlans(supabase),plan=currentPlans[input.planCode];if(!plan||!input.userId)return json(res,400,{error:'Valid user and plan required.'});
    const now=new Date().toISOString(),ends=plan.days?addDays(now,Number(plan.days)):null;
    const {data,error}=await supabase.from('aj_subscriptions').insert({user_id:input.userId,plan_code:input.planCode,status:input.planCode==='lifetime'?'lifetime':'active',starts_at:now,ends_at:ends}).select().single();if(error)throw error;
    await audit(supabase,actor,'subscription_granted','subscription',data.id,{userId:input.userId,planCode:input.planCode});return json(res,200,{ok:true,subscription:data});
   }
   if(action==='ban-user'){if(!input.userId)return json(res,400,{error:'User ID required.'});const {data,error}=await supabase.auth.admin.updateUserById(input.userId,{ban_duration:input.banned?'876000h':'none'});if(error)throw error;await audit(supabase,actor,input.banned?'user_banned':'user_unbanned','user',input.userId,{});return json(res,200,{ok:true,user:{id:data.user.id,banned_until:data.user.banned_until||null}})}
   if(action==='delete-user'){if(!input.userId)return json(res,400,{error:'User ID required.'});const {error}=await supabase.auth.admin.deleteUser(input.userId);if(error)throw error;await audit(supabase,actor,'user_deleted','user',input.userId,{});return json(res,200,{ok:true})}
   if(action==='verify-payment'){
    if(!input.paymentId)return json(res,400,{error:'Payment ID required.'});const {data:p,error}=await supabase.from('aj_payments').select('*').eq('id',input.paymentId).single();if(error||!p)return json(res,404,{error:'Payment not found.'});if(p.status==='verified')return json(res,409,{error:'This payment has already been approved.'});
    const currentPlans=await getPlans(supabase),plan=currentPlans[p.plan_code];if(!plan)return json(res,400,{error:'The payment plan no longer exists.'});const now=new Date().toISOString();
    const {data:updated,error:updateError}=await supabase.from('aj_payments').update({status:'verified',verified_at:now}).eq('id',p.id).select().single();if(updateError)throw updateError;
    const {error:subError}=await supabase.from('aj_subscriptions').insert({user_id:p.user_id,payment_id:p.id,plan_code:p.plan_code,status:p.plan_code==='lifetime'?'lifetime':'active',starts_at:now,ends_at:plan.days?addDays(now,Number(plan.days)):null});if(subError)throw subError;
    await audit(supabase,actor,'payment_verified','payment',p.id,{userId:p.user_id});return json(res,200,{ok:true,payment:updated});
   }
   if(action==='start-outage'){
    const {data:active,error:activeError}=await supabase.from('aj_service_outages').select('id').eq('status','active').limit(1).maybeSingle();
    if(activeError)throw activeError;
    if(active)return json(res,409,{error:'An outage is already marked as active. Resolve it before opening another.'});
    const title=String(input.title||'AJ TV service interruption').trim().slice(0,120),details=String(input.details||'').trim().slice(0,1000),startsAt=input.startsAt?new Date(input.startsAt):new Date();
    if(!Number.isFinite(startsAt.getTime())||startsAt.getTime()>Date.now())return json(res,400,{error:'Outage start time must be a valid time in the past or present.'});
    const {data,error}=await supabase.from('aj_service_outages').insert({title:title||'AJ TV service interruption',details,starts_at:startsAt.toISOString(),status:'active',recovery_enabled:input.recoveryEnabled!==false,created_by:'owner'}).select().single();
    if(error)throw error;
    await audit(supabase,actor,'service_outage_opened','service_outage',data.id,{title:data.title,recoveryEnabled:data.recovery_enabled});
    return json(res,200,{ok:true,outage:data});
   }
   if(action==='resolve-outage'){
    const outageId=String(input.outageId||'');if(!outageId)return json(res,400,{error:'Outage ID is required.'});
    const {data:existing,error:lookupError}=await supabase.from('aj_service_outages').select('id,status,title,starts_at').eq('id',outageId).maybeSingle();
    if(lookupError)throw lookupError;if(!existing)return json(res,404,{error:'Outage not found.'});
    if(existing.status!=='active')return json(res,409,{error:'This outage has already been resolved.'});
    const now=new Date(),endsAt=input.endsAt?new Date(input.endsAt):now;
    if(!Number.isFinite(endsAt.getTime())||endsAt.getTime()>now.getTime()||endsAt.getTime()<=new Date(existing.starts_at||0).getTime())return json(res,400,{error:'Service restoration time must be valid, not in the future, and later than the outage start.'});
    const resolvedAt=now.toISOString(),endedAt=endsAt.toISOString();
    const {data,error}=await supabase.from('aj_service_outages').update({status:'resolved',ends_at:endedAt,resolved_at:resolvedAt,resolved_by:'owner'}).eq('id',outageId).eq('status','active').select().single();
    if(error)throw error;
    await audit(supabase,actor,'service_outage_resolved','service_outage',outageId,{title:existing.title,endsAt:endedAt});
    return json(res,200,{ok:true,outage:data});
   }
   if(action==='set-watermark'){
    const image=String(input.image||'').trim();
    if(image && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image)||image.length>480000))return json(res,400,{error:'Upload a PNG, JPG or WebP watermark smaller than 350 KB.'});
    const libraryId=String(process.env.BUNNY_STREAM_LIBRARY_ID||''),streamKey=String(process.env.BUNNY_STREAM_API_KEY||''),accountKey=String(process.env.BUNNY_ACCOUNT_API_KEY||'');
    if(!/^\d+$/.test(libraryId)||!streamKey||!accountKey)return json(res,503,{error:'Burned-in video watermarking needs BUNNY_STREAM_LIBRARY_ID, BUNNY_STREAM_API_KEY and BUNNY_ACCOUNT_API_KEY in Vercel.'});
    const libraryUrl='https://video.bunnycdn.com/library/'+libraryId,accountUrl='https://api.bunny.net/videolibrary/'+libraryId;
    if(image){
     const match=image.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
     const uploaded=await fetch(accountUrl+'/watermark',{method:'PUT',headers:{AccessKey:accountKey,Accept:'application/json','Content-Type':match[1]},body:Buffer.from(match[2],'base64')});
     if(!uploaded.ok)return json(res,502,{error:'Bunny could not upload the burned-in watermark. Check the Bunny account API key and library permissions.'});
     const positioned=await fetch(accountUrl,{method:'POST',headers:{AccessKey:accountKey,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({WatermarkPositionLeft:2,WatermarkPositionTop:2,WatermarkWidth:8,WatermarkHeight:8,EnableMP4Fallback:true,KeepOriginalFiles:true,AllowEarlyPlay:false,ExposeOriginals:false})});
     if(!positioned.ok)return json(res,502,{error:'Bunny uploaded the watermark but could not set its top-left position. Check the Bunny account API key.'});
    }else{
     const removed=await fetch(accountUrl+'/watermark',{method:'DELETE',headers:{AccessKey:accountKey,Accept:'application/json'}});
     if(!removed.ok&&removed.status!==404)return json(res,502,{error:'Bunny could not remove the burned-in watermark.'});
     const positioned=await fetch(accountUrl,{method:'POST',headers:{AccessKey:accountKey,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({WatermarkPositionLeft:0,WatermarkPositionTop:0,WatermarkWidth:0,WatermarkHeight:0,EnableMP4Fallback:true,KeepOriginalFiles:true,AllowEarlyPlay:false,ExposeOriginals:false})});
     if(!positioned.ok)return json(res,502,{error:'Bunny removed the watermark image but could not clear its position settings.'});
    }
    const {data:videos,error:videoError}=await supabase.from('aj_movies').select('id,video_url').not('video_url','is',null).limit(1000);
    if(videoError)throw videoError;
    const videoIds=[...new Set((videos||[]).map(row=>{
     try{const u=new URL(row.video_url),p=u.pathname.split('/').filter(Boolean);if(!/(iframe|player).mediadelivery.net$/.test(u.hostname)||p[0]!=='embed'||p[1]!==libraryId)return null;return p[2]||null}catch{return null}
    }).filter(Boolean))];
    const reencodeResults=await Promise.all(videoIds.map(async id=>{
     try{const r=await fetch(libraryUrl+'/videos/'+encodeURIComponent(id)+'/reencode',{method:'POST',headers:{AccessKey:streamKey,Accept:'application/json'}});return {id,ok:r.ok,status:r.status}}catch{return {id,ok:false,status:0}}
    }));
    const queued=reencodeResults.filter(x=>x.ok).length,failed=reencodeResults.length-queued;
    const {error}=await supabase.from('aj_app_settings').upsert({setting_key:'movie_watermark',setting_value:image||null,updated_at:new Date().toISOString()});
    if(error)throw error;
    await audit(supabase,actor,image?'movie_watermark_updated':'movie_watermark_removed','setting','movie_watermark',{enabled:!!image,reencodeQueued:queued,reencodeFailed:failed});
    return json(res,200,{ok:true,enabled:!!image,reencodeQueued:queued,reencodeFailed:failed,message:failed?'Watermark setting updated. Some existing videos could not be re-encoded; Bunny must retain their original source files.':'Watermark setting updated and re-encoding was queued for '+queued+' existing Bunny videos.'});
   }
   if(action==='set-ads'){const {error}=await supabase.from('aj_app_settings').upsert({setting_key:'ads_enabled',setting_value:!!input.enabled,updated_at:new Date().toISOString()});if(error)throw error;await audit(supabase,actor,'ads_setting_changed','setting','ads_enabled',{enabled:!!input.enabled});return json(res,200,{ok:true})}
   if(action==='update-plan'){const current=await getPlans(supabase),downloadLimit=Number(input.downloadLimit),maxDevices=Number(input.maxDevices);if(!current[input.planCode]||!Number.isInteger(Number(input.price))||Number(input.price)<0||!Number.isInteger(downloadLimit)||downloadLimit< -1||!Number.isInteger(maxDevices)||maxDevices<1||maxDevices>100)return json(res,400,{error:'Enter a valid plan price, device limit (1–100), and download limit (-1 means unlimited).'});const next={...current,[input.planCode]:{...current[input.planCode],price:Number(input.price),max_devices:maxDevices,download_limit:downloadLimit}};const {error}=await supabase.from('aj_app_settings').upsert({setting_key:'plans',setting_value:next,updated_at:new Date().toISOString()});if(error)throw error;await audit(supabase,actor,'plan_price_device_and_download_limits_changed','plan',input.planCode,{price:Number(input.price),max_devices:maxDevices,download_limit:downloadLimit});return json(res,200,{ok:true,plans:next})}
    if(action==='save-coupon'){
     const code=String(input.code||'').trim().toUpperCase().replace(/\s+/g,'-'),discountPercent=Number(input.discountPercent||0),bonusDays=Number(input.bonusDays||0),bonusDownloads=Number(input.bonusDownloads||0),maxRedemptions=input.maxRedemptions===''||input.maxRedemptions==null?null:Number(input.maxRedemptions),allowedPlanCodes=String(input.planCodes||'').split(',').map(x=>x.trim()).filter(Boolean);
     if(!/^[A-Z0-9-]{3,32}$/.test(code)||!Number.isInteger(discountPercent)||discountPercent<0||discountPercent>99||!Number.isInteger(bonusDays)||bonusDays<0||!Number.isInteger(bonusDownloads)||bonusDownloads<0||(maxRedemptions!==null&&(!Number.isInteger(maxRedemptions)||maxRedemptions<1)))return json(res,400,{error:'Enter a valid coupon code, discount (0–99%), bonus days/downloads and optional redemption limit.'});
     const currentPlans=await getPlans(supabase);if(allowedPlanCodes.some(x=>!currentPlans[x]))return json(res,400,{error:'One or more allowed plan codes do not exist.'});
     const row={code,description:String(input.description||'').trim().slice(0,160),discount_percent:discountPercent,bonus_days:bonusDays,bonus_downloads:bonusDownloads,max_redemptions:maxRedemptions,allowed_plan_codes:allowedPlanCodes,expires_at:input.expiresAt?new Date(input.expiresAt).toISOString():null,is_active:true,updated_at:new Date().toISOString()};
     const {data,error}=await supabase.from('aj_coupons').upsert(row,{onConflict:'code'}).select().single();if(error)throw error;await audit(supabase,actor,'coupon_saved','coupon',data.id,{code,discountPercent,bonusDays,bonusDownloads});return json(res,200,{ok:true,coupon:data});
    }
    if(action==='delete-coupon'){
     const id=String(input.id||'');if(!id)return json(res,400,{error:'Coupon ID is required.'});
     const {data,error}=await supabase.from('aj_coupons').update({is_active:false,updated_at:new Date().toISOString()}).eq('id',id).select().single();if(error)throw error;await audit(supabase,actor,'coupon_deactivated','coupon',id,{code:data.code});return json(res,200,{ok:true,coupon:data});
    }
  }
  return json(res,405,{error:'Unsupported admin action'});
 }catch(e){return json(res,500,{error:e.message||'Admin API error'})}
}

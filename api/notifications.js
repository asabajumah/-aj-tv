import {db,json,body,userFromRequest} from '../lib/aj.js';
export default async function handler(req,res){
 try{
  const supabase=db(),user=await userFromRequest(req,supabase);
  const input=req.method==='POST'?await body(req):{},action=String(input.action||req.query?.action||'');
  if(req.method==='POST'&&action==='presence'){
   const deviceKey=String(input.deviceId||'').trim(),label=String(input.label||'AJ TV device').slice(0,100);
   if(deviceKey.length<12||deviceKey.length>180)return json(res,400,{error:'A valid device identifier is required.'});
   const platform=['android','ios','web'].includes(input.platform)?input.platform:'web',now=new Date().toISOString();
   const {error}=await supabase.from('aj_app_devices').upsert({device_key:deviceKey,user_id:user?.id||null,label,platform,last_seen:now},{onConflict:'device_key'});
   if(error)throw error;
   if(user){const {error:presenceError}=await supabase.from('aj_user_presence').upsert({user_id:user.id,last_seen:now},{onConflict:'user_id'});if(presenceError)throw presenceError;}
   res.setHeader('Cache-Control','no-store');return json(res,200,{ok:true,registeredAs:user?'account':'guest'});
  }
  if(!user)return json(res,401,{error:'Sign in required.'});
  if(req.method==='GET'){
   const [{data,error},{count:unreadCount,error:unreadError},{data:preferences,error:preferenceError}]=await Promise.all([
    supabase.from('aj_notifications').select('id,title,body,target_url,image_url,notification_type,is_read,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(100),
    supabase.from('aj_notifications').select('id',{count:'exact',head:true}).eq('user_id',user.id).eq('is_read',false),
    supabase.from('aj_notification_preferences').select('announcements,movies,tv,radio,programmes,app_updates').eq('user_id',user.id).maybeSingle()
   ]);
   if(error)throw error;if(unreadError)throw unreadError;if(preferenceError&&preferenceError.code!=='42P01')throw preferenceError;
   const rows=data||[];
   return json(res,200,{notifications:rows,unread:Number(unreadCount||0),preferences:preferences||{announcements:true,movies:true,tv:true,radio:true,programmes:true,app_updates:true}});
  }
  if(req.method==='POST'){
   if(action==='preferences'){
    const allowed=['announcements','movies','tv','radio','programmes','app_updates'];
    const updates={user_id:user.id,updated_at:new Date().toISOString()};
    for(const key of allowed)if(typeof input[key]==='boolean')updates[key]=input[key];
    if(Object.keys(updates).length===2)return json(res,400,{error:'Choose at least one notification preference to update.'});
    const {data,error}=await supabase.from('aj_notification_preferences').upsert(updates,{onConflict:'user_id'}).select('announcements,movies,tv,radio,programmes,app_updates').single();
    if(error)throw error;return json(res,200,{ok:true,preferences:data});
   }
   if(action==='request-movie'){
    const title=String(input.title||'').trim(),year=input.year?Number(input.year):null,notes=String(input.notes||'').trim().slice(0,500);
    if(!title||title.length>180)return json(res,400,{error:'Enter a movie title (up to 180 characters).'});
    if(year!==null&&(!Number.isInteger(year)||year<1900||year>2100))return json(res,400,{error:'Enter a valid release year.'});
    const {data:request,error}=await supabase.from('aj_movie_requests').insert({user_id:user.id,movie_title:title,release_year:year,notes}).select('id').single();if(error)throw error;
    const message='The movie you have requested will be added in 48 hours.';
    const {error:notifyError}=await supabase.from('aj_notifications').insert({user_id:user.id,title:'Movie request received',body:message,target_url:'/notifications',notification_type:'movie_request',related_id:request.id});if(notifyError)throw notifyError;
    return json(res,201,{ok:true,requestId:request.id,message});
   }
   if(action==='read'){
    const id=String(input.id||'');if(!id)return json(res,400,{error:'Notification ID required.'});const {error}=await supabase.from('aj_notifications').update({is_read:true,read_at:new Date().toISOString()}).eq('id',id).eq('user_id',user.id);if(error)throw error;return json(res,200,{ok:true});
   }
   if(action==='read-all'){
    const {error}=await supabase.from('aj_notifications').update({is_read:true,read_at:new Date().toISOString()}).eq('user_id',user.id).eq('is_read',false);if(error)throw error;return json(res,200,{ok:true});
   }
  }
  res.setHeader('Allow','GET, POST');return json(res,405,{error:'Method not allowed.'});
 }catch(error){console.error('AJ TV notifications:',error);return json(res,500,{error:'Notifications are temporarily unavailable.'})}
}
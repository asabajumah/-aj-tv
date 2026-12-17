import {db,json,userFromRequest} from '../lib/aj.js';
export default async function handler(req,res){
 try{
  if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
  const supabase=db(),user=await userFromRequest(req,supabase);
  if(!user)return json(res,401,{error:'Sign in required'});
  const {error}=await supabase.from('aj_user_presence').upsert({user_id:user.id,last_seen:new Date().toISOString()},{onConflict:'user_id'});
  if(error)throw error;
  res.setHeader('Cache-Control','no-store');
  return json(res,200,{ok:true});
 }catch(e){return json(res,500,{error:e.message||'Presence update failed'});}
}
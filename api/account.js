import {db,json,userFromRequest} from '../lib/aj.js';

export default async function handler(req,res){
  if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
  try{
    const supabase=db();
    const user=await userFromRequest(req,supabase);
    if(!user)return json(res,401,{error:'Sign in required.'});
    const action=String(req.query?.action||'');
    if(action!=='delete')return json(res,400,{error:'Unknown account action.'});
    const {error}=await supabase.auth.admin.deleteUser(user.id);
    if(error){
      console.error('AJ TV account deletion failed:',error.message);
      return json(res,500,{error:'The account could not be deleted right now. Please contact AJ TV support.'});
    }
    return json(res,200,{ok:true,message:'Account deleted.'});
  }catch(error){
    console.error('AJ TV account API:',error);
    return json(res,500,{error:'Account service is temporarily unavailable.'});
  }
}
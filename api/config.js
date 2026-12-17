import {json} from '../lib/aj.js';
export default function handler(req,res){
 if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 return json(res,200,{url:process.env.SUPABASE_URL||'',anonKey:process.env.SUPABASE_ANON_KEY||''});
}
import {json} from '../lib/aj.js';

const SUPABASE_URL=process.env.SUPABASE_URL||'https://agvcfnsdpibbphfrblfq.supabase.co';
const SUPABASE_ANON_KEY=process.env.SUPABASE_ANON_KEY||'sb_publishable_xK_OMrqf8jSlaxWL11p-gQ_esnaNRuq';

export default function handler(req,res){
 if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 return json(res,200,{url:SUPABASE_URL,anonKey:SUPABASE_ANON_KEY});
}
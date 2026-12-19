import {db,json} from '../lib/aj.js';

export default async function handler(req,res){
 if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 try{
  const type=new URL(req.url||'/', 'https://aj-tv.local').searchParams.get('type')||'channels';
  const supabase=db();
  if(type==='config')return json(res,200,{url:process.env.SUPABASE_URL||'https://agvcfnsdpibbphfrblfq.supabase.co',anonKey:process.env.SUPABASE_ANON_KEY||'sb_publishable_xK_OMrqf8jSlaxWL11p-gQ_esnaNRuq'});
  if(type==='channels'){
   const {data,error}=await supabase.from('aj_tv_channels').select('*').eq('is_published',true).order('created_at',{ascending:false}).limit(500);
   if(error)throw error;return json(res,200,{channels:data||[]});
  }
  if(type==='radio'){
   const {data,error}=await supabase.from('aj_radio_stations').select('*').eq('is_published',true).order('created_at',{ascending:false}).limit(500);
   if(error)throw error;return json(res,200,{stations:data||[]});
  }
  if(type==='movies'){
   const {data,error}=await supabase.from('aj_movies').select('*').eq('is_published',true).order('created_at',{ascending:false}).limit(500);
   if(error)throw error;return json(res,200,{movies:data||[]});
  }
  return json(res,400,{error:'Unknown content type'});
 }catch(error){return json(res,500,{error:error.message||'Could not load AJ TV content'});}
}

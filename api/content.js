import {db,json} from '../lib/aj.js';
export default async function handler(req,res){
 if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 try{const type=new URL(req.url||'/', 'https://aj-tv.local').searchParams.get('type')||'channels';const s=db();
 if(type==='channels'){const {data,error}=await s.from('aj_tv_channels').select('*').eq('is_published',true).order('created_at',{ascending:false}).limit(500);if(error)throw error;return json(res,200,{channels:data||[]})}
 if(type==='radio'){const {data,error}=await s.from('aj_radio_stations').select('*').eq('is_published',true).order('created_at',{ascending:false}).limit(500);if(error)throw error;return json(res,200,{stations:data||[]})}
 return json(res,400,{error:'Unknown content type'});}catch(e){return json(res,500,{error:e.message||'Could not load managed content'})}
}
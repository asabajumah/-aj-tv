import {db,json,body} from '../lib/aj.js';

export default async function handler(req,res){
 try{
  const supabase=db();
  const requestUrl=new URL(req.url||'/', 'https://aj-tv.local');
  const action=String(req.query?.action||requestUrl.searchParams.get('action')||'');
  if(req.method==='POST'&&action==='content-view'){
   const input=await body(req),id=String(input.id||'');
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return json(res,400,{error:'Valid content ID required.'});
   const {error}=await supabase.rpc('aj_tv_record_view',{content_id:id});
   if(error)throw error;
   res.setHeader('Cache-Control','no-store');
   return json(res,200,{ok:true});
  }
  if(req.method==='POST'){
   const input=await body(req);
   const type=String(input.type||''),id=String(input.id||''),title=String(input.title||'').trim();
   if(!['movie','tv','radio'].includes(type)||!id||!title||id.length>180||title.length>180)return json(res,400,{error:'Invalid play event.'});
   const image=String(input.image||'').slice(0,1200),country=String(input.country||'').slice(0,100);
   const {error}=await supabase.from('aj_play_events').insert({content_type:type,content_id:id,title,image_url:image,country});
   if(error)throw error;
   return json(res,202,{ok:true});
  }
  if(req.method==='GET'){
   const since=new Date(Date.now()-24*60*60*1000).toISOString();
   const {data,error}=await supabase.from('aj_play_events').select('content_type,content_id,title,image_url,country,created_at').gte('created_at',since).order('created_at',{ascending:false}).limit(10000);
   if(error)throw error;
   const counts=new Map();
   for(const row of data||[]){
    const key=row.content_type+':'+row.content_id;
    const item=counts.get(key)||{type:row.content_type,id:row.content_id,title:row.title,image:row.image_url||'',country:row.country||'',plays:0,lastPlayed:row.created_at};
    item.plays++;if(!item.image&&row.image_url)item.image=row.image_url;
    counts.set(key,item);
   }
   const trending=[...counts.values()].sort((a,b)=>b.plays-a.plays||new Date(b.lastPlayed)-new Date(a.lastPlayed)).slice(0,10);
   return json(res,200,{windowHours:24,items:trending});
  }
  res.setHeader('Allow','GET, POST');return json(res,405,{error:'Method not allowed.'});
 }catch(error){console.error('Trending API:',error);return json(res,500,{error:'Trending data is temporarily unavailable.'})}
}
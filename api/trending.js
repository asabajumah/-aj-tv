import {db,json,body} from '../lib/aj.js';

export default async function handler(req,res){
 try{
  const supabase=db();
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
   // VJ rankings use all-time movie play events, not the 24-hour trending window.
   const {data:publishedMovies,error:movieError}=await supabase.from('aj_movies').select('id,title,vj_name,poster_url,content_type,is_published').eq('content_type','movie').eq('is_published',true).not('vj_name','is',null).limit(10000);
   if(movieError)throw movieError;
   const movieIds=new Set((publishedMovies||[]).map(movie=>String(movie.id)));
   const allTimeViews=new Map();let offset=0;
   while(offset<100000){
    const {data:events,error:eventError}=await supabase.from('aj_play_events').select('content_type,content_id').eq('content_type','movie').order('created_at',{ascending:false}).range(offset,offset+999);
    if(eventError)throw eventError;
    for(const event of events||[]){const id=String(event.content_id||'');if(movieIds.has(id))allTimeViews.set(id,(allTimeViews.get(id)||0)+1)}
    if(!events||events.length<1000)break;
    offset+=1000;
   }
   const vjMap=new Map();
   for(const movie of publishedMovies||[]){
    const name=String(movie.vj_name||'').trim();if(!name)continue;
    const key=name.toLowerCase(),entry=vjMap.get(key)||{name,movieCount:0,allTimeViews:0,movies:[]};
    entry.movieCount++;const views=allTimeViews.get(String(movie.id))||0;entry.allTimeViews+=views;
    entry.movies.push({id:String(movie.id),title:movie.title,poster_url:movie.poster_url||'',views});
    vjMap.set(key,entry);
   }
   const vjSections=[...vjMap.values()].filter(vj=>vj.movieCount>=50)
    .sort((a,b)=>b.allTimeViews-a.allTimeViews||b.movieCount-a.movieCount||a.name.localeCompare(b.name))
    .map((vj,index)=>({...vj,rank:index+1,movies:vj.movies.sort((a,b)=>b.views-a.views||a.title.localeCompare(b.title)).slice(0,18)}));
   return json(res,200,{windowHours:24,items:trending,vjSections});
  }
  res.setHeader('Allow','GET, POST');return json(res,405,{error:'Method not allowed.'});
 }catch(error){console.error('Trending API:',error);return json(res,500,{error:'Trending data is temporarily unavailable.'})}
}
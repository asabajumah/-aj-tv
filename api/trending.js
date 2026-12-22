import {db,json,body} from '../lib/aj.js';

async function vjSections(supabase){
 const {data:movieRows,error:movieError}=await supabase.from('aj_movies').select('id,title,description,genre,release_year,language,poster_url,video_url,download_url,is_premium,is_published,content_type,vj_name,season_number').eq('is_published',true).or('content_type.eq.movie,content_type.is.null').not('vj_name','is',null).order('created_at',{ascending:false}).limit(5000);
 if(movieError)throw movieError;
 const movies=(movieRows||[]).filter(x=>String(x.vj_name||'').trim());
 const {data:vjRows,error:vjError}=await supabase.from('aj_vj_names').select('id,name,avatar_url').order('name',{ascending:true});if(vjError)throw vjError;
 const events=[];for(let offset=0;offset<100000;offset+=1000){const {data,error}=await supabase.from('aj_play_events').select('content_id').eq('content_type','movie').range(offset,offset+999);if(error)throw error;events.push(...(data||[]));if(!data||data.length<1000)break;}
 const counts=new Map();for(const event of events){const id=String(event.content_id||'').replace(/^movie-/,'');if(id)counts.set(id,(counts.get(id)||0)+1)}
 const profiles=new Map((vjRows||[]).map(x=>[String(x.name||'').trim().toLowerCase(),x]));const groups=new Map();
 for(const movie of movies){const name=String(movie.vj_name||'').trim(),key=name.toLowerCase();if(!groups.has(key))groups.set(key,{name,profile:profiles.get(key)||null,movies:[],totalViews:0});const views=counts.get(String(movie.id))||0;const group=groups.get(key);group.movies.push({...movie,views});group.totalViews+=views;}
 const sections=[...groups.values()].filter(x=>x.movies.length>=50).map(group=>({name:group.name,avatarUrl:group.profile?.avatar_url||'',movieCount:group.movies.length,totalViews:group.totalViews,movies:group.movies.sort((a,b)=>b.views-a.views||String(a.title).localeCompare(String(b.title))).slice(0,18)})).sort((a,b)=>b.totalViews-a.totalViews||a.name.localeCompare(b.name)).map((x,i)=>({...x,rank:i+1}));return {sections,eligibleVjCount:sections.length,threshold:50,sort:'all_time_movie_views'};
}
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
  if(req.method==='GET'&&(req.query?.type||new URL(req.url||'/', 'https://aj-tv.local').searchParams.get('type'))==='vj'){const result=await vjSections(supabase);res.setHeader('Cache-Control','no-store, max-age=0');return json(res,200,result)}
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
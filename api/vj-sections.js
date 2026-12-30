import {db,json} from '../lib/aj.js';

export default async function handler(req,res){
  try{
    if(req.method!=='GET')return json(res,405,{error:'Method not allowed.'});
    const url=new URL(req.url||'/', 'https://aj-tv.local');
    const requestedVj=String(url.searchParams.get('vj')||'').trim();
    const supabase=db();
    if(requestedVj){
      const safeName=requestedVj.replace(/[%,_]/g,' ').replace(/\s+/g,' ').trim();
      if(!safeName)return json(res,400,{error:'VJ name is required.'});
      const {data:movies,error}=await supabase.from('aj_movies')
        .select('id,title,description,poster_url,release_year,genre,language,views_count,is_premium,video_url,download_url,vj_name,parts,created_at')
        .eq('content_type','movie').eq('is_published',true)
        .ilike('vj_name',safeName)
        .order('created_at',{ascending:false}).limit(1000);
      if(error)throw error;
      res.setHeader('Cache-Control','s-maxage=60, stale-while-revalidate=300');
      return json(res,200,{vj_name:safeName,movies:movies||[]});
    }
    res.setHeader('Cache-Control','s-maxage=60, stale-while-revalidate=300');
    const {data:leaders,error}=await supabase.from('aj_vj_section_stats').select('vj_name,movie_count,all_time_views').order('all_time_views',{ascending:false}).limit(50);
    if(error)throw error;
    const rows=await Promise.all((leaders||[]).map(async (leader,index)=>{
      const {data:movies,error:movieError}=await supabase.from('aj_movies')
        .select('id,title,description,poster_url,release_year,genre,language,views_count,is_premium,video_url,download_url,vj_name,parts,created_at')
        .eq('content_type','movie').eq('is_published',true).ilike('vj_name',leader.vj_name)
        .order('created_at',{ascending:false}).limit(9);
      if(movieError)throw movieError;
      return {...leader,rank:index+1,movies:movies||[]};
    }));
    return json(res,200,{sections:rows});
  }catch(error){console.error('AJ TV VJ sections:',error);return json(res,500,{error:'VJ sections are temporarily unavailable.'})}
}

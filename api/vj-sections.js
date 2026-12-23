import {db,json} from '../lib/aj.js';

export default async function handler(req,res){
  try{
    if(req.method!=='GET')return json(res,405,{error:'Method not allowed.'});
    res.setHeader('Cache-Control','s-maxage=60, stale-while-revalidate=300');
    const supabase=db();
    const {data:leaders,error}=await supabase.from('aj_vj_section_stats').select('vj_name,movie_count,all_time_views').order('all_time_views',{ascending:false}).limit(50);
    if(error)throw error;
    const rows=await Promise.all((leaders||[]).map(async (leader,index)=>{
      const [profile,movies]=await Promise.all([
        supabase.from('aj_vj_profiles').select('profile_image_url').ilike('vj_name',leader.vj_name).maybeSingle(),
        supabase.from('aj_movies').select('id,title,poster_url,release_year,genre,language,views_count,is_premium').eq('content_type','movie').eq('is_published',true).ilike('vj_name',leader.vj_name).order('views_count',{ascending:false}).limit(18)
      ]);
      if(movies.error)throw movies.error;
      return {...leader,rank:index+1,profile_image_url:profile.data?.profile_image_url||'',movies:movies.data||[]};
    }));
    return json(res,200,{sections:rows});
  }catch(error){console.error('AJ TV VJ sections:',error);return json(res,500,{error:'VJ sections are temporarily unavailable.'})}
}

import {db,json} from '../lib/aj.js';

export default async function handler(req,res){
  if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
  try{
    const supabase=db();
    const {data,error}=await supabase.from('aj_movies').select('*').eq('is_published',true).order('created_at',{ascending:false}).limit(500);
    if(error)throw error;
    return json(res,200,{movies:data||[]});
  }catch(error){return json(res,500,{error:error.message||'Could not load movies'});}
}

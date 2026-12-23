import {db,json,body} from '../lib/aj.js';
export default async function handler(req,res){
  try{
    if(req.method!=='POST')return json(res,405,{error:'Method not allowed.'});
    const input=await body(req),id=String(input.id||'');
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return json(res,400,{error:'Valid content ID required.'});
    const {error}=await db().rpc('aj_tv_record_view',{content_id:id});
    if(error)throw error;
    res.setHeader('Cache-Control','no-store');
    return json(res,200,{ok:true});
  }catch(error){console.error('AJ TV view tracking:',error);return json(res,500,{error:'Could not record this view.'})}
}

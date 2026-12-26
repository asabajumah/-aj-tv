import {db,json,userFromRequest,latestSubscription,activeEntitlement} from '../lib/aj.js';
import {Readable} from 'node:stream';

const ALLOWED_HOSTS=new Set(['mobifliks.info','media.vjluga.com']);

function safeSource(value){
  try{
    const url=new URL(String(value||''));
    if(url.protocol!=='https:'||!ALLOWED_HOSTS.has(url.hostname.toLowerCase())||url.username||url.password)return null;
    return url;
  }catch{return null}
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  if(req.method!=='GET')return json(res,405,{error:'Method not allowed.'});
  try{
    const params=new URL(req.url||'/','https://aj-tv.local').searchParams;
    const id=String(req.query?.id||params.get('id')||'').trim();
    if(!id||id.length>80)return json(res,400,{error:'A valid movie ID is required.'});
    const supabase=db();
    const {data:movie,error}=await supabase.from('aj_movies').select('id,title,video_url,parts,is_published,content_type,is_premium').eq('id',id).maybeSingle();
    if(error)throw error;
    if(!movie||movie.is_published!==true||movie.content_type==='series')return json(res,404,{error:'This movie is not available.'});
    if(movie.is_premium){
      const user=await userFromRequest(req,supabase);
      if(!user)return json(res,401,{error:'Sign in and subscribe to watch this premium title.'});
      const sub=await latestSubscription(supabase,user.id);
      if(!activeEntitlement(sub))return json(res,403,{error:'This is a premium title. Subscribe to an AJ TV plan to watch it.'});
    }
    const partNumber=Number(params.get('part')||0);
    let source=movie.video_url;
    if(partNumber>0){
      const part=(Array.isArray(movie.parts)?movie.parts:[]).find(x=>Number(x?.part_number)===partNumber);
      if(!part)return json(res,404,{error:'This movie part is unavailable.'});
      source=part.video_url;
    }
    const upstreamUrl=safeSource(source);
    if(!upstreamUrl)return json(res,409,{error:'This movie source is not supported by the AJ TV stream relay.'});
    const headers={Accept:'video/mp4,video/*;q=0.9,*/*;q=0.5','User-Agent':'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36'};
    const range=String(req.headers?.range||'').trim();
    if(range&&/^bytes=\d*-\d*(,\d*-\d*)*$/.test(range))headers.Range=range;
    const upstream=await fetch(upstreamUrl.href,{headers,redirect:'follow',signal:AbortSignal.timeout(55000)});
    if(!upstream.ok||!upstream.body){
      if(upstream.status===416){res.statusCode=416;const cr=upstream.headers.get('content-range');if(cr)res.setHeader('Content-Range',cr);return res.end();}
      return json(res,502,{error:'The movie host could not provide a playable video stream.'});
    }
    const type=upstream.headers.get('content-type')||'video/mp4';
    if(!/^video\//i.test(type)&&!/application\/octet-stream/i.test(type)){
      await upstream.body.cancel().catch(()=>{});
      return json(res,502,{error:'The movie host returned a non-video response.'});
    }
    res.statusCode=upstream.status===206?206:200;
    res.setHeader('Content-Type',type);
    res.setHeader('Content-Disposition','inline');
    res.setHeader('Accept-Ranges',upstream.headers.get('accept-ranges')||'bytes');
    for(const name of ['content-length','content-range','last-modified','etag']){
      const value=upstream.headers.get(name);if(value)res.setHeader(name.replace(/(^|-)([a-z])/g,(_,a,b)=>a+b.toUpperCase()),value);
    }
    Readable.fromWeb(upstream.body).on('error',error=>{console.error('AJ TV movie stream relay:',error);res.destroy(error)}).pipe(res);
  }catch(error){
    console.error('AJ TV movie stream:',error);
    if(!res.headersSent)return json(res,502,{error:'The movie stream was interrupted. Please try again.'});
    res.destroy(error);
  }
}

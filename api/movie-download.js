import {db,json} from '../lib/aj.js';
import {Readable} from 'node:stream';

function bunnyVideoId(value,expectedLibrary){
 try{
  const u=new URL(String(value||''));
  if(!/(?:iframe|player)\.mediadelivery\.net$/i.test(u.hostname))return null;
  const p=u.pathname.split('/').filter(Boolean);
  if(!['embed','play'].includes(p[0])||p[1]!==String(expectedLibrary)||!p[2])return null;
  return p[2];
 }catch{return null}
}

export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store, max-age=0');
 if(req.method!=='GET')return json(res,405,{error:'Method not allowed.'});
 try{
  const id=String(req.query?.id||new URL(req.url||'/', 'https://aj-tv.local').searchParams.get('id')||'').trim();
  if(!id||id.length>80)return json(res,400,{error:'A valid movie ID is required.'});
  const libraryId=String(process.env.BUNNY_STREAM_LIBRARY_ID||'');
  const streamKey=String(process.env.BUNNY_STREAM_API_KEY||'');
  const accountKey=String(process.env.BUNNY_ACCOUNT_API_KEY||'');
  if(!/^\d+$/.test(libraryId)||!streamKey||!accountKey)return json(res,503,{error:'AJ TV watermarked downloads are not configured.'});
  const supabase=db();
  const [{data:movie,error:movieError},{data:watermark,error:watermarkError}]=await Promise.all([
   supabase.from('aj_movies').select('id,title,video_url,parts,is_published,content_type').eq('id',id).maybeSingle(),
   supabase.from('aj_app_settings').select('setting_value').eq('setting_key','movie_watermark').maybeSingle()
  ]);
  if(movieError)throw movieError;
  if(watermarkError)throw watermarkError;
  if(!movie||movie.is_published!==true)return json(res,404,{error:'This movie is not available for download.'});
  if(!watermark?.setting_value)return json(res,409,{error:'AJ TV watermark is not configured. Admin must upload the watermark in App Settings before downloads are enabled.'});
  const source=Array.isArray(movie.parts)&&movie.parts.length?movie.parts.slice().sort((a,b)=>(Number(a.part_number)||1)-(Number(b.part_number)||1))[0].video_url:movie.video_url;
  const videoId=bunnyVideoId(source,libraryId);
  if(!videoId)return json(res,409,{error:'This movie has no AJ TV-watermarked Bunny Stream master. Admin must upload it through Bunny Stream; external download links are not released without the watermark.'});
  const [libraryResponse,videoResponse]=await Promise.all([
   fetch('https://api.bunny.net/videolibrary/'+encodeURIComponent(libraryId),{headers:{AccessKey:accountKey,Accept:'application/json'}}),
   fetch('https://video.bunnycdn.com/library/'+encodeURIComponent(libraryId)+'/videos/'+encodeURIComponent(videoId),{headers:{AccessKey:streamKey,Accept:'application/json'}})
  ]);
  if(!libraryResponse.ok)return json(res,502,{error:'AJ TV could not verify the watermarked video library.'});
  if(!videoResponse.ok)return json(res,502,{error:'AJ TV could not verify this video’s encoded download files.'});
  const [library,video]=await Promise.all([libraryResponse.json(),videoResponse.json()]);
  if(library.HasWatermark!==true)return json(res,409,{error:'The AJ TV watermark is not active in Bunny Stream. Ask Admin to reapply it before downloading.'});
  if(video.status!==4||video.hasMP4Fallback!==true)return json(res,409,{error:'Your watermarked movie file is still being prepared. Please try again after encoding finishes.'});
  const resolutions=String(video.availableResolutions||'').split(',').map(x=>Number(String(x).trim().replace(/p$/i,''))).filter(x=>Number.isFinite(x)&&x>0);
  if(!resolutions.length)return json(res,409,{error:'Bunny Stream has not generated a downloadable MP4 for this movie yet.'});
  const resolution=resolutions.includes(720)?720:resolutions.filter(x=>x<=1080).sort((a,b)=>b-a)[0]||Math.max(...resolutions);
  const pullZoneId=Number(library.PullZoneId);
  if(!Number.isInteger(pullZoneId)||pullZoneId<=0)return json(res,502,{error:'AJ TV could not locate the Bunny Stream download zone.'});
  const zoneResponse=await fetch('https://api.bunny.net/pullzone/'+pullZoneId,{headers:{AccessKey:accountKey,Accept:'application/json'}});
  if(!zoneResponse.ok)return json(res,502,{error:'AJ TV could not resolve the Bunny Stream download host.'});
  const zone=await zoneResponse.json();
  const host=(zone.Hostnames||[]).find(x=>x.IsSystemHostname&&/\.b-cdn\.net$/i.test(String(x.Value||'')))?.Value||(zone.Hostnames||[]).find(x=>/\.b-cdn\.net$/i.test(String(x.Value||'')))?.Value;
  if(!host)return json(res,502,{error:'No Bunny CDN hostname is configured for this video library.'});
  const target='https://'+host+'/'+encodeURIComponent(videoId)+'/play_'+resolution+'p.mp4';
  const params=new URL(req.url||'/', 'https://aj-tv.local').searchParams;
  if(params.get('file')==='1'){
   // Proxy the MP4 from the same AJ TV origin. This avoids Bunny CDN CORS
   // restrictions in Android WebView and keeps the download response as an attachment.
   const upstream=await fetch(target,{headers:{Accept:'video/mp4'}});
   if(!upstream.ok||!upstream.body)return json(res,502,{error:'Bunny Stream could not provide the downloadable MP4. Please try again later.'});
   const safeName=String(movie.title||'AJ-TV').replace(/[^a-z0-9 _.-]/gi,'').trim()||'AJ-TV';
   res.statusCode=200;
   res.setHeader('Content-Type',upstream.headers.get('content-type')||'video/mp4');
   res.setHeader('Content-Disposition','attachment; filename="'+safeName.replace(/"/g,'')+'.mp4"');
   const length=upstream.headers.get('content-length');if(length)res.setHeader('Content-Length',length);
   res.setHeader('Cache-Control','private, no-store, max-age=0');
   Readable.fromWeb(upstream.body).pipe(res);
   return;
  }
  const wantsJson=params.get('json')==='1';
  if(wantsJson)return json(res,200,{download_url:'/api/movie-download?id='+encodeURIComponent(id)+'&file=1',resolution:resolution+'p',watermarked:true});
  res.statusCode=302;res.setHeader('Location',target);return res.end();
 }catch(error){console.error('AJ TV watermarked movie download:',error);return json(res,500,{error:'Could not prepare the AJ TV watermarked download. Please try again later.'});}
}

import {db,json,userFromRequest,latestSubscription,activeEntitlement} from '../lib/aj.js';

export default async function handler(req,res){
 if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 try{
  const supabase=db(),user=await userFromRequest(req,supabase);
  if(!user)return json(res,401,{error:'Sign in to download this movie.'});
  const sub=await latestSubscription(supabase,user.id);
  if(!activeEntitlement(sub))return json(res,403,{error:'An active AJ TV subscription is required to download movies.'});
  const id=String(req.query?.id||new URL(req.url||'/', 'https://aj-tv.local').searchParams.get('id')||'');
  if(!id)return json(res,400,{error:'Movie ID is required.'});
  const {data:movie,error}=await supabase.from('aj_movies').select('id,title,video_url,is_published,content_type').eq('id',id).maybeSingle();
  if(error)throw error;
  if(!movie||!movie.is_published||!['movie','episode'].includes(movie.content_type||'movie'))return json(res,404,{error:'This movie or episode is not available.'});
  const libraryId=String(process.env.BUNNY_STREAM_LIBRARY_ID||''),streamKey=String(process.env.BUNNY_STREAM_API_KEY||''),accountKey=String(process.env.BUNNY_ACCOUNT_API_KEY||'');
  if(!/^\\d+$/.test(libraryId)||!streamKey||!accountKey)return json(res,503,{error:'Watermarked downloads are not configured yet.'});
  let embed;
  try{embed=new URL(movie.video_url)}catch{return json(res,409,{error:'This title is not stored in AJ TV Bunny Stream. Upload it through Admin to enable watermarked downloads.'})}
  const parts=embed.pathname.split('/').filter(Boolean);
  if(!/(iframe|player)\\.mediadelivery\\.net$/i.test(embed.hostname)||parts[0]!=='embed'||parts[1]!==libraryId||!parts[2])return json(res,409,{error:'This title is not stored in AJ TV Bunny Stream. Upload it through Admin to enable watermarked downloads.'});
  const videoId=parts[2],library=await fetch('https://api.bunny.net/videolibrary/'+libraryId,{headers:{AccessKey:accountKey,Accept:'application/json'}});
  if(!library.ok)return json(res,502,{error:'Could not verify the AJ TV video library with Bunny.'});
  const libraryData=await library.json(),pullZoneId=Number(libraryData.PullZoneId||0);
  if(!pullZoneId)return json(res,502,{error:'Bunny did not return the video library CDN information.'});
  const zone=await fetch('https://api.bunny.net/pullzone/'+pullZoneId,{headers:{AccessKey:accountKey,Accept:'application/json'}});
  if(!zone.ok)return json(res,502,{error:'Could not load the Bunny video delivery address.'});
  const zoneData=await zone.json(),host=Array.isArray(zoneData.Hostnames)?zoneData.Hostnames.map(x=>typeof x==='string'?x:x?.Value||x?.value).find(Boolean):'';
  if(!host||!/^(?:[a-z0-9-]+\\.)+[a-z]{2,}$/i.test(host))return json(res,502,{error:'Bunny did not return a valid video CDN hostname.'});
  const video=await fetch('https://video.bunnycdn.com/library/'+libraryId+'/videos/'+encodeURIComponent(videoId),{headers:{AccessKey:streamKey,Accept:'application/json'}});
  if(!video.ok)return json(res,502,{error:'Could not check the encoded video file.'});
  const videoData=await video.json();
  if(videoData.hasMP4Fallback!==true)return json(res,409,{error:'This watermarked MP4 is not ready yet. Wait for Bunny encoding to finish or enable MP4 fallback in the Bunny library.'});
  const resolutions=String(videoData.availableResolutions||'').split(',').map(x=>x.trim()).filter(x=>/^\\d+p$/.test(x));
  const preferred=['720p','1080p','480p','360p','240p','1440p','2160p'];
  const quality=preferred.find(x=>resolutions.includes(x))||resolutions[0];
  if(!quality)return json(res,409,{error:'Bunny has not finished encoding a downloadable MP4 for this title.'});
  const downloadUrl='https://'+host+'/'+videoId+'/play_'+quality+'.mp4';
  res.setHeader('Cache-Control','no-store, max-age=0');
  return json(res,200,{url:downloadUrl,filename:(String(movie.title||'AJ-TV').replace(/[^a-z0-9 _.-]/gi,'').trim()||'AJ-TV')+'.mp4',quality,watermarked:true});
 }catch(error){console.error('AJ TV watermarked download:',error);return json(res,500,{error:'Could not prepare this watermarked download.'})}
}

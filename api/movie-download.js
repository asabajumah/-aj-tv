import {db,json,userFromRequest,latestSubscription,activeEntitlement,getPlans} from '../lib/aj.js';
import {Readable} from 'node:stream';
import https from 'node:https';
import crypto from 'node:crypto';
function bunnyVideoId(value,expectedLibrary){try{const u=new URL(String(value||''));if(!/(?:iframe|player)\.mediadelivery\.net$/i.test(u.hostname))return null;const p=u.pathname.split('/').filter(Boolean);if(!['embed','play'].includes(p[0])||p[1]!==String(expectedLibrary)||!p[2])return null;return p[2]}catch{return null}}
function secret(){return process.env.DOWNLOAD_TOKEN_SECRET||process.env.ADMIN_SESSION_SECRET||''}
function sign(userId,movieId){const key=secret();if(!key)throw new Error('Download token signing is not configured.');const payload=Buffer.from(JSON.stringify({u:userId,m:movieId,e:Date.now()+1800000,n:crypto.randomUUID()})).toString('base64url');return payload+'.'+crypto.createHmac('sha256',key).update(payload).digest('hex')}
function verify(token,movieId){const key=secret();if(!key)return null;const [payload,sig,...extra]=String(token||'').split('.');if(!payload||!sig||extra.length)return null;const expected=crypto.createHmac('sha256',key).update(payload).digest('hex'),a=Buffer.from(sig),b=Buffer.from(expected);if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return null;try{const d=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));return d.m===movieId&&d.u&&Number(d.e)>=Date.now()?d:null}catch{return null}}
async function allowance(supabase,userId,sub){if(!sub||!activeEntitlement(sub))return {limit:0,remaining:0,plan:null};const all=await getPlans(supabase),plan=all[sub.plan_code];if(!plan)return {limit:0,remaining:0,plan:null};const base=Number(plan.download_limit??0),bonus=Math.max(0,Number(sub.bonus_downloads||0)),limit=base<0?-1:Math.max(0,base)+bonus,since=sub.starts_at||sub.created_at||new Date(0).toISOString();const {count,error}=await supabase.from('aj_download_events').select('id',{count:'exact',head:true}).eq('user_id',userId).gte('created_at',since);if(error)throw error;return {limit,remaining:limit<0?-1:Math.max(0,limit-Number(count||0)),plan}}

function requestHttps(url,headers){
 return new Promise((resolve,reject)=>{
  const agent=new https.Agent({keepAlive:false,ALPNProtocols:['http/1.1']});
  const request=https.request(url,{method:'GET',headers,agent},response=>{response.once('close',()=>agent.destroy());resolve(response)});
  request.setTimeout(60000,()=>request.destroy(new Error('Movie host connection timed out.')));
  request.once('error',error=>{agent.destroy();reject(error)});
  request.end();
 });
}
const STREAM_ALLOWED_HOSTS=new Set(['mobifliks.info','www.mobifliks.info','mobifliks.com','www.mobifliks.com','media.vjluga.com','usc1.contabostorage.com']);
function isMobifliksHost(host){const name=String(host||'').toLowerCase();return STREAM_ALLOWED_HOSTS.has(name)||name.endsWith('.mobifliks.info')||name.endsWith('.mobifliks.com')}
function safeStreamSource(value,base){
 try{const url=new URL(String(value||''),base),host=url.hostname.toLowerCase().replace(/\.$/,'');if(url.protocol!=='https:'||url.username||url.password)return null;const isMp4=/\.mp4$/i.test(decodeURIComponent(url.pathname));const isPublicDomain=host.includes('.')&&!/^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(host)&&!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)&&!host.startsWith('[');if(!isMobifliksHost(host)&&!isMp4)return null;if(!isMobifliksHost(host)&&!isPublicDomain)return null;return url}catch{return null}
}
async function openMovieStream(url,headers,redirects=0){
 const safe=safeStreamSource(url.href||url);if(!safe)throw new Error('This Mobifliks media host is not supported.');
 const response=await requestHttps(safe,headers),status=Number(response.statusCode||0);
 if([301,302,303,307,308].includes(status)&&response.headers.location){
  response.resume();
  if(redirects>=7)throw new Error('Movie host redirected too many times.');
  const next=safeStreamSource(response.headers.location,safe);if(!next)throw new Error('Movie host redirected outside supported media hosts.');
  return openMovieStream(next,headers,redirects+1);
 }
 return response;
}
async function resolveMobifliksStream(url,headers,depth=0){
 const response=await openMovieStream(url,headers);
 const type=String(response.headers['content-type']||'').toLowerCase();
 if(/^video\//.test(type)||/application\/(octet-stream|x-download|vnd\.apple\.mpegurl|x-mpegurl|dash\+xml)/.test(type)||/attachment/i.test(String(response.headers['content-disposition']||'')))return response;
 if(!/text\/html|application\/xhtml\+xml/.test(type)||depth>=3){response.resume();throw new Error('Mobifliks did not return a video file.');}
 const chunks=[];let size=0;
 for await(const chunk of response){size+=chunk.length;if(size>1200000)break;chunks.push(Buffer.from(chunk))}
 const html=Buffer.concat(chunks).toString('utf8');
 const candidates=new Set();
 const patterns=[/(?:src|href|data-src|data-file|file|url|source)\s*=\s*["']([^"'<>]+)["']/gi,/(https?:\/\/[^"'\s<>\\]+|\/[^"'\s<>]+\.mp4(?:\?[^"'\s<>]*)?)/gi];
 for(const pattern of patterns){let match;while((match=pattern.exec(html))!==null){const candidate=safeStreamSource(match[1],url);if(candidate&&candidate.href!==url.href)candidates.add(candidate.href)}}
 for(const candidate of candidates){try{return await resolveMobifliksStream(new URL(candidate),headers,depth+1)}catch{}}
 throw new Error('Mobifliks page did not expose a playable video file.');
}
async function streamMovie(req,res,supabase,id,params){
 const {data:movie,error}=await supabase.from('aj_movies').select('id,title,video_url,parts,is_published,content_type,is_premium').eq('id',id).maybeSingle();
 if(error)throw error;
 if(!movie||movie.is_published!==true||!['movie','episode'].includes(movie.content_type))return json(res,404,{error:'This movie or episode is not available.'});
 if(movie.is_premium){const signed=verify(params.get('token'),id);const user=signed?{id:signed.u}:await userFromRequest(req,supabase);if(!user)return json(res,401,{error:'Sign in and subscribe to watch this premium title.'});const sub=await latestSubscription(supabase,user.id);if(!activeEntitlement(sub))return json(res,403,{error:'This is a premium title. Subscribe to an AJ TV plan to watch it.'})}
 const partNumber=Number(params.get('part')||0);let source=movie.video_url;
 if(partNumber>0){const part=(Array.isArray(movie.parts)?movie.parts:[]).find(x=>Number(x?.part_number)===partNumber);if(!part)return json(res,404,{error:'This movie part is unavailable.'});source=part.video_url}
 const upstreamUrl=safeStreamSource(source);if(!upstreamUrl)return json(res,409,{error:'This movie source is not supported by the AJ TV stream relay.'});
 const headers={Accept:'video/mp4,video/*;q=0.9,*/*;q=0.5','User-Agent':'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36'};
 const range=String(req.headers?.range||'').trim();if(range&&/^bytes=\d*-\d*(,\d*-\d*)*$/.test(range))headers.Range=range;
 const mobifliksSource=isMobifliksHost(upstreamUrl.hostname);const requestHeaders={...headers,'Accept-Encoding':'identity',...(mobifliksSource?{'Referer':'https://mobifliks.info/','Origin':'https://mobifliks.info'}:{'Referer':'https://radio.asabajumah.top/'}),...(req.headers?.['if-range']?{'If-Range':String(req.headers['if-range'])}:{})};
 const upstream=isMobifliksHost(upstreamUrl.hostname)?await resolveMobifliksStream(upstreamUrl,requestHeaders):await openMovieStream(upstreamUrl,requestHeaders);
 const status=Number(upstream.statusCode||0);
 if(status===416){res.statusCode=416;const cr=upstream.headers['content-range'];if(cr)res.setHeader('Content-Range',cr);upstream.resume();return res.end()}
  if(status<200||status>=300){upstream.resume();return json(res,502,{error:'The movie host could not provide a playable video stream (HTTP '+status+'). Please retry in a moment.'})}const upstreamType=String(upstream.headers['content-type']||'').toLowerCase();if(/text\/html|application\/xhtml\+xml/.test(upstreamType)){upstream.resume();return json(res,502,{error:'This link returned a web page instead of an MP4 video file.'})}
 res.statusCode=status===206?206:200;const type=String(upstream.headers['content-type']||'video/mp4');res.setHeader('Content-Type',type);res.setHeader('Content-Disposition','inline');res.setHeader('Cache-Control','private, no-store, no-transform');const rangeSupport=upstream.headers['accept-ranges'];if(rangeSupport||status===206)res.setHeader('Accept-Ranges',rangeSupport||'bytes');
 for(const name of ['content-length','content-range','last-modified','etag']){const value=upstream.headers[name];if(value)res.setHeader(name.replace(/(^|-)([a-z])/g,(_,a,b)=>a+b.toUpperCase()),value)}
 res.once('close',()=>{if(!upstream.destroyed)upstream.destroy()});upstream.once('error',error=>{console.error('AJ TV movie stream relay:',error);if(!res.headersSent)return json(res,502,{error:'The movie stream was interrupted. Please retry.'});res.destroy(error)});upstream.pipe(res);
}

export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store, max-age=0');if(req.method!=='GET')return json(res,405,{error:'Method not allowed.'});
 try{
  const params=new URL(req.url||'/', 'https://aj-tv.local').searchParams,id=String(req.query?.id||params.get('id')||'').trim();if(!id||id.length>80)return json(res,400,{error:'A valid movie ID is required.'});
  const supabase=db();
  if(params.get('mode')==='authorize'){
   const user=await userFromRequest(req,supabase);
   if(!user)return json(res,401,{error:'Sign in to authorize this protected video stream.'});
   const {data:movie,error}=await supabase.from('aj_movies').select('id,is_published,content_type,is_premium').eq('id',id).maybeSingle();
   if(error)throw error;
   if(!movie||movie.is_published!==true||!['movie','episode'].includes(movie.content_type))return json(res,404,{error:'This movie or episode is not available.'});
   if(movie.is_premium){const sub=await latestSubscription(supabase,user.id);if(!activeEntitlement(sub))return json(res,403,{error:'An active AJ TV subscription is required to watch this title.'});}
   const token=sign(user.id,id),part=Number(params.get('part')||0),base=String(process.env.APP_BASE_URL||'https://radio.asabajumah.top').replace(/\/+$/,'');
   const streamUrl=base+'/api/movie-download?mode=stream&id='+encodeURIComponent(id)+'&token='+encodeURIComponent(token)+(part>0?'&part='+encodeURIComponent(part):'');
   return json(res,200,{stream_url:streamUrl,expires_in:1800});
  }
  if(params.get('mode')==='stream')return await streamMovie(req,res,supabase,id,params);const file=params.get('file')==='1',wantJson=params.get('json')==='1';let userId='',downloadToken='',existing=null;
  if(file){downloadToken=String(params.get('token')||'');const token=verify(downloadToken,id);if(!token)return json(res,401,{error:'This download link expired. Tap Download again.'});userId=String(token.u);const prior=await supabase.from('aj_download_events').select('id').eq('download_token',downloadToken).maybeSingle();if(prior.error)throw prior.error;existing=prior.data}
  else{const user=await userFromRequest(req,supabase);if(!user)return json(res,401,{error:'Sign in to download movies. You can enable notifications without signing in.'});userId=user.id}
  const sub=await latestSubscription(supabase,userId),quota=await allowance(supabase,userId,sub);
  if(!quota.plan||quota.limit===0)return json(res,403,{error:'Movie downloads are not included in your current plan.'});
  if(!existing&&quota.limit>0&&quota.remaining<=0)return json(res,429,{error:'You have used all '+quota.limit+' downloads included in your '+(quota.plan.label||sub.plan_code)+' plan.'});
  const [{data:movie,error:movieError},{data:watermark,error:watermarkError}]=await Promise.all([supabase.from('aj_movies').select('id,title,video_url,download_url,parts,is_published,content_type,is_premium').eq('id',id).maybeSingle(),supabase.from('aj_app_settings').select('setting_value').eq('setting_key','movie_watermark').maybeSingle()]);
  if(movieError)throw movieError;if(watermarkError)throw watermarkError;if(!movie||movie.is_published!==true||movie.content_type==='series')return json(res,404,{error:'This movie or episode is not available for download.'});
  if(movie.is_premium&&!activeEntitlement(sub))return json(res,403,{error:'This is a premium title. Subscribe to an AJ TV plan to download it.'});
  // Direct MP4 files saved on a published AJ TV title can be downloaded from
  // their original host. Never proxy arbitrary URLs or bypass host restrictions.
  const partSources=Array.isArray(movie.parts)?movie.parts.slice().sort((a,b)=>(Number(a.part_number)||1)-(Number(b.part_number)||1)).map(x=>x?.video_url):[];
  const directCandidates=[movie.download_url,movie.video_url,...partSources].filter(Boolean);
  const directMp4=directCandidates.map(value=>{try{const u=new URL(String(value));if(u.protocol!=='https:'||u.username||u.password||!/\.mp4$/i.test(decodeURIComponent(u.pathname))||/^(localhost|127\.|10\.|192\.168\.|169\.254\.)/i.test(u.hostname))return null;return u.href}catch{return null}}).find(Boolean);
  if(directMp4){
   const downloadToken=crypto.randomUUID();
   const {error}=await supabase.from('aj_download_events').insert({user_id:userId,movie_id:id,plan_code:sub.plan_code,download_token:downloadToken});
   if(error)throw error;
   return json(res,200,{download_url:directMp4,direct:true,watermarked:false,remainingDownloads:quota.limit<0?-1:Math.max(0,quota.remaining-1),downloadLimit:quota.limit});
  }
  const source=Array.isArray(movie.parts)&&movie.parts.length?movie.parts.slice().sort((a,b)=>(Number(a.part_number)||1)-(Number(b.part_number)||1))[0].video_url:movie.video_url,videoId=bunnyVideoId(source,process.env.BUNNY_STREAM_LIBRARY_ID||'');
  if(!videoId){
   const mobifliksSource=directCandidates.map(value=>safeStreamSource(value)).find(u=>u&&isMobifliksHost(u.hostname));
   if(!mobifliksSource)return json(res,409,{error:'This video host does not provide a supported downloadable link.'});
   const streamToken=sign(userId,id);
   const base=String(process.env.APP_BASE_URL||'https://radio.asabajumah.top').replace(/\/+$/,'');
   const {error}=await supabase.from('aj_download_events').insert({user_id:userId,movie_id:id,plan_code:sub.plan_code,download_token:crypto.randomUUID()});
   if(error)throw error;
   return json(res,200,{download_url:base+'/api/movie-download?mode=stream&id='+encodeURIComponent(id)+'&token='+encodeURIComponent(streamToken),direct:true,watermarked:false,remainingDownloads:quota.limit<0?-1:Math.max(0,quota.remaining-1),downloadLimit:quota.limit});
  }
  const libraryId=String(process.env.BUNNY_STREAM_LIBRARY_ID||''),streamKey=String(process.env.BUNNY_STREAM_API_KEY||''),accountKey=String(process.env.BUNNY_ACCOUNT_API_KEY||'');
  if(!/^\\d+$/.test(libraryId)||!streamKey||!accountKey)return json(res,503,{error:'AJ TV watermarked downloads are not configured. Admin must check Bunny Stream settings.'});
  const [lr,vr]=await Promise.all([fetch('https://api.bunny.net/videolibrary/'+encodeURIComponent(libraryId),{headers:{AccessKey:accountKey,Accept:'application/json'}}),fetch('https://video.bunnycdn.com/library/'+encodeURIComponent(libraryId)+'/videos/'+encodeURIComponent(videoId),{headers:{AccessKey:streamKey,Accept:'application/json'}})]);
  if(!lr.ok)return json(res,502,{error:'AJ TV could not verify the watermarked video library.'});if(!vr.ok)return json(res,502,{error:'AJ TV could not verify this video’s encoded download files.'});
  const [library,video]=await Promise.all([lr.json(),vr.json()]);if(video.status!==4||video.hasMP4Fallback!==true)return json(res,409,{error:'Your watermarked movie file is still being prepared. Try again after encoding finishes.'});
  const resolutions=String(video.availableResolutions||'').split(',').map(x=>Number(String(x).trim().replace(/p$/i,''))).filter(x=>Number.isFinite(x)&&x>0);if(!resolutions.length)return json(res,409,{error:'Bunny Stream has not generated a downloadable MP4 yet.'});
  const resolution=resolutions.includes(720)?720:resolutions.filter(x=>x<=1080).sort((a,b)=>b-a)[0]||Math.max(...resolutions),pullZoneId=Number(library.PullZoneId);if(!Number.isInteger(pullZoneId)||pullZoneId<=0)return json(res,502,{error:'AJ TV could not locate the Bunny Stream download zone.'});
  const zr=await fetch('https://api.bunny.net/pullzone/'+pullZoneId,{headers:{AccessKey:accountKey,Accept:'application/json'}});if(!zr.ok)return json(res,502,{error:'AJ TV could not resolve the Bunny Stream download host.'});
  const zone=await zr.json(),host=(zone.Hostnames||[]).find(x=>x.IsSystemHostname&&/\.b-cdn\.net$/i.test(String(x.Value||'')))?.Value||(zone.Hostnames||[]).find(x=>/\.b-cdn\.net$/i.test(String(x.Value||'')))?.Value;if(!host)return json(res,502,{error:'No Bunny CDN hostname is configured for this video library.'});
  const target='https://'+host+'/'+encodeURIComponent(videoId)+'/play_'+resolution+'p.mp4';
  if(wantJson){const token=sign(userId,id);return json(res,200,{download_url:(String(process.env.APP_BASE_URL||'https://radio.asabajumah.top').replace(/\/+$/,'')+'/api/movie-download?id='+encodeURIComponent(id)+'&file=1&token='+encodeURIComponent(token)),resolution:resolution+'p',watermarked:true,remainingDownloads:quota.remaining,downloadLimit:quota.limit})}
  if(file){
   const range=String(req.headers?.range||'').trim(),headers={Accept:'video/mp4'};if(range)headers.Range=range;const upstream=await fetch(target,{headers});
   if(!upstream.ok||!upstream.body){if(upstream.status===416){res.statusCode=416;const cr=upstream.headers.get('content-range');if(cr)res.setHeader('Content-Range',cr);return res.end()}return json(res,502,{error:'Bunny Stream could not provide the downloadable MP4.'})}
   if(!existing){const {error}=await supabase.from('aj_download_events').insert({user_id:userId,movie_id:id,plan_code:sub.plan_code,download_token:downloadToken});if(error&&error.code!=='23505'){await upstream.body.cancel().catch(()=>{});throw error}}
   const name=String(movie.title||'AJ-TV').replace(/[^a-z0-9 _.-]/gi,'').trim()||'AJ-TV';res.statusCode=upstream.status===206?206:200;res.setHeader('Content-Type',upstream.headers.get('content-type')||'video/mp4');res.setHeader('Content-Disposition','attachment; filename="'+name.replace(/"/g,'')+'.mp4"');const length=upstream.headers.get('content-length'),cr=upstream.headers.get('content-range');if(length)res.setHeader('Content-Length',length);if(cr)res.setHeader('Content-Range',cr);res.setHeader('Accept-Ranges','bytes');Readable.fromWeb(upstream.body).pipe(res);return;
  }
  return json(res,400,{error:'Use the AJ TV app download button to prepare a protected download.'});
 }catch(error){console.error('AJ TV watermarked movie download:',error);return json(res,500,{error:'Could not prepare the AJ TV watermarked download. Please try again later.'})}
}

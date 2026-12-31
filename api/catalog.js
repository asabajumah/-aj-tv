import {db,json} from '../lib/aj.js';

const OWNER='asabajumah';
const REPO='-aj-tv';

const IPTV_PLAYLISTS=[
 ['Uganda','https://iptv-org.github.io/iptv/countries/ug.m3u'],
 ['East Africa','https://iptv-org.github.io/iptv/regions/eaf.m3u'],
 ['Africa','https://iptv-org.github.io/iptv/regions/afr.m3u'],
 ['Kenya','https://iptv-org.github.io/iptv/countries/ke.m3u'],
 ['Tanzania','https://iptv-org.github.io/iptv/countries/tz.m3u'],
 ['Rwanda','https://iptv-org.github.io/iptv/countries/rw.m3u'],
 ['South Africa','https://iptv-org.github.io/iptv/countries/za.m3u'],
 ['Nigeria','https://iptv-org.github.io/iptv/countries/ng.m3u'],
 ['Ghana','https://iptv-org.github.io/iptv/countries/gh.m3u'],
 ['United Kingdom','https://iptv-org.github.io/iptv/countries/uk.m3u'],
 ['United States','https://iptv-org.github.io/iptv/countries/us.m3u'],
 ['Germany','https://iptv-org.github.io/iptv/countries/de.m3u']
];
function parsePublicPlaylist(text,region){
 const lines=String(text||'').replace(/^\uFEFF/,'').split(/\r?\n/);
 const out=[];let meta=null;
 for(const raw of lines){
  const line=raw.trim();if(!line)continue;
  if(line.startsWith('#EXTINF:')){
   const comma=line.lastIndexOf(',');
   const attrs=line.slice(0,comma>-1?comma:undefined);
   const name=comma>-1?line.slice(comma+1).trim():'Unnamed channel';
   const attr=k=>{const m=attrs.match(new RegExp('(?:^|\s)'+k+'="([^"]*)"','i'));return m?m[1]:''};
   meta={name:name||attr('tvg-name')||'Unnamed channel',logo:attr('tvg-logo'),group:attr('group-title')||'General',country:attr('tvg-country')||region};
   continue;
  }
  if(line.startsWith('#')||!meta)continue;
  try{
   const stream=new URL(line);
   if(stream.protocol==='https:'&&stream.hostname&&!/^(localhost|127\.|10\.|192\.168\.)/.test(stream.hostname)){
    const id='iptv-'+Buffer.from(stream.href).toString('base64url').slice(0,32);
    out.push({id,name:meta.name,country:meta.country,category:meta.group,website:'',stream_url:stream.href,embed_url:'',logo_text:'',logo_url:meta.logo,is_premium:false,source:'iptv-org'});
   }
  }catch{}
  meta=null;
  if(out.length>=1500)break;
 }
 return out;
}
const FRESH_TEACHER='https://raw.githubusercontent.com/Fresh-Teacher/fresh-teacher.github.io/main/src/lib/';
async function freshTeacherJson(path){
 const response=await fetch(FRESH_TEACHER+path,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000),cache:'no-store'});
 if(!response.ok)throw new Error('Fresh Teacher catalogue returned HTTP '+response.status);
 const rows=await response.json();if(!Array.isArray(rows))throw new Error('Fresh Teacher catalogue format is invalid.');return rows;
}
function safeStream(value){try{const u=new URL(String(value||''));return ['http:','https:'].includes(u.protocol)?u.href:''}catch{return ''}}
async function freshTeacherChannels(){
 const rows=await freshTeacherJson('freshflix/tv-home-snapshot.json'),seen=new Set(),out=[];
 for(const row of rows){
  if(!Array.isArray(row)||row.length<6)continue;
  const stream=safeStream(row[2]);if(!stream||seen.has(stream))continue;seen.add(stream);
  out.push({id:String(row[0]||'fresh-tv-'+out.length),name:String(row[1]||'Live TV'),country:String(row[5]||'Worldwide'),category:Array.isArray(row[7])?row[7].join(', '):String(row[7]||row[6]||'General'),website:String(row[4]||''),stream_url:stream,embed_url:'',logo_text:'',logo_url:safeStream(row[3]),is_premium:!!row[8],source:'fresh-teacher'});
 }
 return out;
}
async function freshTeacherRadio(){
 const [local,global]=await Promise.all([
  freshTeacherJson('music/live-stations-catalog.json'),
  freshTeacherJson('music/radio-home-snapshot.json')
 ]);
 const seen=new Set(),out=[];
 for(const [kind,rows] of [['uganda',local],['world',global]])for(const row of rows){
  if(!Array.isArray(row)||row.length<6)continue;
  const stream=safeStream(row[5]);if(!stream||seen.has(stream))continue;seen.add(stream);
  const isLocal=kind==='uganda';
  out.push({id:String(row[0]||'fresh-radio-'+out.length),name:String(row[1]||'Radio station'),country:isLocal?'Uganda':String(row[2]||'Worldwide'),region:isLocal?String(row[3]||''):'',genre:String(row[4]||'Music'),stream_url:stream,logo_url:safeStream(row[6]),website:safeStream(row[7]),language:String(row[8]||''),tags:String(row[9]||row[4]||'radio'),source:'fresh-teacher'});
 }
 return out;
}

export async function publicIptvChannels(){
 const results=await Promise.all(IPTV_PLAYLISTS.map(async([region,url])=>{
  try{const response=await fetch(url,{headers:{Accept:'text/plain'},signal:AbortSignal.timeout(9000)});if(!response.ok)return [];return parsePublicPlaylist(await response.text(),region)}catch{return []}
 }));
 const seen=new Set(),channels=[];
 const extra=[{id:'iptv-sparktv-ug',name:'Spark TV',country:'Uganda',category:'Entertainment',website:'https://www.ntv.co.ug/',stream_url:'https://uvotv-aniview.global.ssl.fastly.net/hls/live/2119694/sparktv/playlist.m3u8',embed_url:'',logo_text:'',logo_url:'https://i.imgur.com/c4pthr9.png',is_premium:false,source:'iptv-org'}];
 for(const channel of [...results.flat(),...extra]){
  const key=channel.stream_url.toLowerCase();if(seen.has(key))continue;seen.add(key);channels.push(channel);
  if(channels.length>=1500)break;
 }
 return channels;
}

function githubHeaders(accept='application/vnd.github+json'){
 const headers={Accept:accept,'X-GitHub-Api-Version':'2022-11-28','User-Agent':'AJ-TV-Updater'};
 if(process.env.GITHUB_TOKEN)headers.Authorization='Bearer '+process.env.GITHUB_TOKEN;
 return headers;
}

async function getAllGitHubReleases(){
 const all=[];
 for(let page=1;page<=30;page++){
  const response=await fetch('https://api.github.com/repos/'+OWNER+'/'+REPO+'/releases?per_page=100&page='+page,{headers:githubHeaders()});
  if(!response.ok)throw new Error('GitHub releases returned HTTP '+response.status);
  const batch=await response.json();
  if(!Array.isArray(batch))throw new Error('GitHub returned an invalid releases list.');
  all.push(...batch);
  if(batch.length<100)break;
 }
 return all;
}
async function preserveDownloadTotal(settingKey,measured){
 const {data,error}=await db().rpc('aj_keep_download_total',{p_setting_key:settingKey,p_new_total:Math.max(0,Number(measured)||0)});
 if(error)throw error;
 return Math.max(0,Number(data)||0);
}
async function appUpdate(req,res){
 res.setHeader('Cache-Control','no-store, max-age=0');
 try{
  // AJ TV Admin releases must never be mistaken for the AJ TV player APK.
  const releases=await getAllGitHubReleases();
  const candidates=(releases||[]).filter(item=>{
   const tag=String(item.tag_name||'');
   return !item.draft&&!item.prerelease&&(/^aj-tv-v\d+\.\d+\.\d+\.\d+(?:-build-\d+)?$/i.test(tag)||/^aj-tv-build-\d+$/i.test(tag))&&
    (item.assets||[]).some(asset=>String(asset.name||'').toLowerCase().replace(/[^a-z]/g,'')==='ajtvapk');
  }).map(item=>({...item,_buildCode:Number(String(item.body||'').match(/Build code:\s*(\d+)/i)?.[1]||String(item.tag_name||'').match(/(\d+)$/)?.[1]||0)}))
    .sort((a,b)=>b._buildCode-a._buildCode);
  const release=candidates[0];
  if(!release){json(res,404,{error:'Latest AJ TV APK has not been published yet.'});return;}
  const apk=(release.assets||[]).find(asset=>String(asset.name||'').toLowerCase().replace(/[^a-z]/g,'')==='ajtvapk');
  const measuredDownloads=releases.filter(item=>/^aj-tv-v\\d+\\.\\d+\\.\\d+\\.\\d+(?:-build-\\d+)?$/i.test(String(item.tag_name||''))||/^aj-tv-build-\\d+$/i.test(String(item.tag_name||''))).flatMap(item=>item.assets||[]).filter(asset=>String(asset.name||'').toLowerCase().replace(/[^a-z]/g,'')==='ajtvapk').reduce((sum,asset)=>sum+Number(asset.download_count||0),0);
  const totalDownloads=await preserveDownloadTotal('aj_tv_download_total',measuredDownloads);
  if(req.query?.download==='1'){
   const fileResponse=await fetch(apk.url,{headers:githubHeaders('application/octet-stream')});
   if(!fileResponse.ok)throw new Error('APK download returned HTTP '+fileResponse.status);
   const bytes=Buffer.from(await fileResponse.arrayBuffer());
   res.setHeader('Content-Type','application/vnd.android.package-archive');
   res.setHeader('Content-Disposition','attachment; filename="AJ TV.apk"');
   res.setHeader('Content-Length',String(bytes.length));
   res.status(200).send(bytes);
   return;
  }
  const version=String(release.tag_name||'').match(/^aj-tv-v(.+?)(?:-build-\d+)?$/i)?.[1]||release.tag_name;
  json(res,200,{tag_name:release.tag_name,name:release.name||('AJ TV v'+version),version,build_code:release._buildCode,updated_at:release.published_at||release.created_at||null,assets:[{name:'AJ TV.apk',size:apk.size}],downloads:totalDownloads,download_url:'/api/app-update?download=1'});
 }catch(error){
  console.error('AJ TV update proxy:',error);
  json(res,503,{error:'AJ TV update service is temporarily unavailable.'});
 }
}

async function adminAppUpdate(req,res){
 res.setHeader('Cache-Control','no-store, max-age=0');
 try{
  // GitHub paginates releases. Admin releases can be beyond page one because
  // AJ TV player releases are published between Admin builds.
  const scanned=await getAllGitHubReleases();
  const candidates=scanned.filter(item=>
   !item.draft&&!item.prerelease&&
   (/^aj-tv-admin-v\\d+\\.\\d+\\.\\d+\\.\\d+(?:-build-\\d+)?$/i.test(String(item.tag_name||''))||/^aj-tv-admin-build-\\d+$/i.test(String(item.tag_name||'')))&&
   (item.assets||[]).some(asset=>String(asset.name||'').toLowerCase().replace(/[^a-z0-9]/g,'')==='ajtvadminapk')
  ).map(item=>({...item,_buildCode:Number(String(item.body||'').match(/Build code:\\s*(\\d+)/i)?.[1]||String(item.tag_name||'').match(/-build-(\\d+)$/i)?.[1]||String(item.tag_name||'').match(/(\\d+)$/)?.[1]||0)}));
  candidates.sort((a,b)=>b._buildCode-a._buildCode);
  const release=candidates[0];
  if(!release){json(res,404,{error:'Latest AJ TV Admin APK has not been published yet.'});return;}
  const apk=(release.assets||[]).find(asset=>String(asset.name||'').toLowerCase().replace(/[^a-z0-9]/g,'')==='ajtvadminapk');
  if(!apk){json(res,404,{error:'Latest AJ TV Admin APK is not available.'});return;}
  const measuredDownloads=scanned.filter(item=>/^aj-tv-admin-v\\d+\\.\\d+\\.\\d+\\.\\d+(?:-build-\\d+)?$/i.test(String(item.tag_name||''))||/^aj-tv-admin-build-\\d+$/i.test(String(item.tag_name||''))).flatMap(item=>item.assets||[]).filter(asset=>String(asset.name||'').toLowerCase().replace(/[^a-z0-9]/g,'')==='ajtvadminapk').reduce((sum,asset)=>sum+Number(asset.download_count||0),0);
  const totalDownloads=await preserveDownloadTotal('aj_tv_admin_download_total',measuredDownloads);
  const download=new URL(req.url||'/', 'https://aj-tv.local').searchParams.get('download')==='1'||req.query?.download==='1';
  if(download){
   const fileResponse=await fetch(apk.url,{headers:githubHeaders('application/octet-stream')});
   if(!fileResponse.ok)throw new Error('Admin APK download returned HTTP '+fileResponse.status);
   const bytes=Buffer.from(await fileResponse.arrayBuffer());
   res.setHeader('Content-Type','application/vnd.android.package-archive');
   res.setHeader('Content-Disposition','attachment; filename="AJ TV Admin.apk"');
   res.setHeader('Content-Length',String(bytes.length));
   res.status(200).send(bytes);return;
  }
  const version=String(release.tag_name||'').match(/^aj-tv-admin-v(.+?)(?:-build-\d+)?$/i)?.[1]||release.tag_name;
  json(res,200,{tag_name:release.tag_name,name:release.name||('AJ TV Admin v'+version),version,build_code:release._buildCode,updated_at:release.published_at||release.created_at||null,assets:[{name:'AJ TV Admin.apk',size:apk.size}],downloads:totalDownloads,download_url:'/api/admin-app-update?download=1'});
 }catch(error){console.error('AJ TV Admin update proxy:',error);json(res,503,{error:'AJ TV Admin update service is temporarily unavailable.'});}
}

export default async function handler(req,res){
 if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 res.setHeader('Cache-Control','s-maxage=60, stale-while-revalidate=120');
 const url=new URL(req.url||'/', 'https://aj-tv.local');
 const type=url.searchParams.get('type')||'channels';
 const offset=Math.max(0,Number.parseInt(url.searchParams.get('offset')||'0',10)||0);
 const pageSize=Math.min(1000,Math.max(100,Number.parseInt(url.searchParams.get('limit')||'1000',10)||1000));
 if(type==='app-update')return appUpdate(req,res);
 if(type==='admin-app-update')return adminAppUpdate(req,res);
 if(type==='ios-app-update'){
  res.setHeader('Cache-Control','no-store, max-age=0');
  const latestBuild=Number.parseInt(String(process.env.AJTV_IOS_LATEST_BUILD||'0'),10)||0;
  const storeUrl=String(process.env.AJTV_IOS_APP_STORE_URL||process.env.AJTV_IOS_TESTFLIGHT_URL||'').trim();
  const version=String(process.env.AJTV_IOS_VERSION||'1.1.0').trim();
  let safeUrl='';
  try{const parsed=new URL(storeUrl);if(parsed.protocol==='https:'&&(parsed.hostname==='apps.apple.com'||parsed.hostname.endsWith('.apps.apple.com')||parsed.hostname==='testflight.apple.com'))safeUrl=parsed.href}catch{}
  return json(res,200,{platform:'ios',available:!!(latestBuild>0&&safeUrl),latest_build:latestBuild,version,update_url:safeUrl||null,update_page:'https://radio.asabajumah.top/download/iphone',bundle_id:'top.asabajumah.ajtv.ios'});
 }
 try{
  if(type==='config')return json(res,200,{url:process.env.SUPABASE_URL||'https://agvcfnsdpibbphfrblfq.supabase.co',anonKey:process.env.SUPABASE_ANON_KEY||'sb_publishable_xK_OMrqf8jSlaxWL11p-gQ_esnaNRuq'});
  const supabase=db();
  if(type==='movie-cast'){
   const title=String(url.searchParams.get('title')||'').trim();
   if(!title)return json(res,400,{error:'Movie title is required.'});
   const token=process.env.TMDB_ACCESS_TOKEN;
   if(!token)return json(res,200,{cast:[]});
   try{
    const headers={Authorization:'Bearer '+token,Accept:'application/json'};
    const searchResponse=await fetch('https://api.themoviedb.org/3/search/movie?include_adult=false&language=en-US&page=1&query='+encodeURIComponent(title),{headers});
    if(!searchResponse.ok)return json(res,200,{cast:[]});
    const search=await searchResponse.json();
    const normalized=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    const candidates=Array.isArray(search.results)?search.results:[];
    const match=candidates.find(item=>normalized(item.title)===normalized(title))||candidates[0];
    if(!match?.id)return json(res,200,{cast:[]});
    const creditsResponse=await fetch('https://api.themoviedb.org/3/movie/'+encodeURIComponent(match.id)+'/credits?language=en-US',{headers});
    if(!creditsResponse.ok)return json(res,200,{cast:[]});
    const credits=await creditsResponse.json();
    const cast=(credits.cast||[]).slice(0,20).map(person=>({name:person.name||'',character:person.character||'',job:'Cast',photo:person.profile_path?'https://image.tmdb.org/t/p/w185'+person.profile_path:''})).filter(person=>person.name);
    const crew=(credits.crew||[]).filter(person=>['Director','Writer','Screenplay','Producer','Executive Producer','Director of Photography','Cinematography','Editor','Original Music Composer','Production Design','Casting'].includes(person.job)).slice(0,14).map(person=>({name:person.name||'',character:'',job:person.job,photo:person.profile_path?'https://image.tmdb.org/t/p/w185'+person.profile_path:''})).filter(person=>person.name);
    res.setHeader('Cache-Control','public, s-maxage=86400, stale-while-revalidate=604800');
    return json(res,200,{cast:[...cast,...crew]});
   }catch(error){return json(res,200,{cast:[]})}
  }
  if(type==='service-recovery'){
   const {data,error}=await supabase.from('aj_service_outages').select('id,title,details,starts_at,ends_at,status,recovery_enabled').in('status',['active','resolved']).eq('recovery_enabled',true).order('starts_at',{ascending:false}).limit(1).maybeSingle();
   if(error)throw error;
   res.setHeader('Cache-Control','no-store, max-age=0, must-revalidate');
   return json(res,200,{announcement:data||null});
  }
  if(type==='channels'){
   const [rows,{data:watermark}]=await Promise.all([
    freshTeacherChannels(),
    supabase.from('aj_app_settings').select('setting_value').eq('setting_key','movie_watermark').maybeSingle()
   ]);
   res.setHeader('Cache-Control','no-store, max-age=0, must-revalidate');
   return json(res,200,{channels:rows,brandingWatermark:watermark?.setting_value||null,source:'Fresh Teacher',imported_count:rows.length,refreshed_at:new Date().toISOString()});
  }
  if(type==='radio'){
   const stations=await freshTeacherRadio();
   res.setHeader('Cache-Control','no-store, max-age=0, must-revalidate');
   return json(res,200,{stations,source:'Fresh Teacher',imported_count:stations.length,refreshed_at:new Date().toISOString()});
  }
  if(type==='movies'){
   const [{data,error},{data:watermark},{data:drafts,error:draftError}]=await Promise.all([
    supabase.from('aj_movies').select('*').eq('is_published',true).order('created_at',{ascending:false}).range(offset,offset+pageSize-1),
    supabase.from('aj_app_settings').select('setting_value').eq('setting_key','movie_watermark').maybeSingle(),
    supabase.from('aj_movies').select('id,title,description,genre,release_year,language,poster_url,video_url,download_url,is_premium,access_type,vj_name,parts,created_at').eq('is_published',false).eq('content_type','movie').order('created_at',{ascending:false}).limit(500)
   ]);
   if(error)throw error;if(draftError)throw draftError;
   return json(res,200,{movies:data||[],hasMore:(data||[]).length===pageSize,nextOffset:offset+(data||[]).length,nonTranslatedMovies:drafts||[],movieWatermark:watermark?.setting_value||null,brandingWatermark:watermark?.setting_value||null});
  }
  return json(res,400,{error:'Unknown content type'});
 }catch(error){return json(res,500,{error:error.message||'Could not load AJ TV content'});}
}

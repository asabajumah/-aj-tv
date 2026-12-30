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
    const attr=k=>{const m=attrs.match(new RegExp('(?:^|\\s)'+k+'="([^"]*)"','i'));return m?m[1]:''};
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
async function publicIptvChannels(){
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
async function appUpdate(req,res){
 res.setHeader('Cache-Control','no-store, max-age=0');
 try{
  // AJ TV Admin releases must never be mistaken for the AJ TV player APK.
  const response=await fetch('https://api.github.com/repos/'+OWNER+'/'+REPO+'/releases?per_page=100',{headers:githubHeaders()});
  if(!response.ok)throw new Error('Update service returned HTTP '+response.status);
  const releases=await response.json();
  const candidates=(releases||[]).filter(item=>{
   const tag=String(item.tag_name||'');
   return !item.draft&&!item.prerelease&&(/^aj-tv-v\d+\.\d+\.\d+\.\d+(?:-build-\d+)?$/i.test(tag)||/^aj-tv-build-\d+$/i.test(tag))&&
    (item.assets||[]).some(asset=>String(asset.name||'').toLowerCase().replace(/[^a-z]/g,'')==='ajtvapk');
  }).map(item=>({...item,_buildCode:Number(String(item.body||'').match(/Build code:\s*(\d+)/i)?.[1]||String(item.tag_name||'').match(/(\d+)$/)?.[1]||0)}))
    .sort((a,b)=>b._buildCode-a._buildCode);
  const release=candidates[0];
  if(!release){json(res,404,{error:'Latest AJ TV APK has not been published yet.'});return;}
  const apk=(release.assets||[]).find(asset=>String(asset.name||'').toLowerCase().replace(/[^a-z]/g,'')==='ajtvapk');
  const totalDownloads=(releases||[]).filter(item=>/^aj-tv-v\d+\.\d+\.\d+\.\d+(?:-build-\d+)?$/i.test(String(item.tag_name||''))||/^aj-tv-build-\d+$/i.test(String(item.tag_name||''))).flatMap(item=>item.assets||[]).filter(asset=>String(asset.name||'').toLowerCase().replace(/[^a-z]/g,'')==='ajtvapk').reduce((sum,asset)=>sum+Number(asset.download_count||0),0);
  if(req.query?.download==='1')return res.redirect(302,apk.browser_download_url);
  const version=String(release.tag_name||'').match(/^aj-tv-v(.+?)(?:-build-\d+)?$/i)?.[1]||release.tag_name;
  json(res,200,{tag_name:release.tag_name,name:release.name||('AJ TV v'+version),version,build_code:release._buildCode,updated_at:release.published_at||release.created_at||null,assets:[{name:'AJ TV.apk',size:apk.size}],downloads:totalDownloads,download_url:apk.browser_download_url});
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
  let scanned=[],candidates=[];
  for(let page=1;page<=10;page++){
   const url='https://api.github.com/repos/'+OWNER+'/'+REPO+'/releases?per_page=100&page='+page;
   const response=await fetch(url,{headers:githubHeaders()});
   if(!response.ok)throw new Error('Admin update service returned HTTP '+response.status);
   const releases=await response.json();
   scanned.push(...(releases||[]));
   const matches=(releases||[]).filter(item=>
    !item.draft&&!item.prerelease&&
    (/^aj-tv-admin-v\d+\.\d+\.\d+\.\d+(?:-build-\d+)?$/i.test(String(item.tag_name||''))||/^aj-tv-admin-build-\d+$/i.test(String(item.tag_name||'')))&&
    (item.assets||[]).some(asset=>String(asset.name||'').toLowerCase().replace(/[^a-z0-9]/g,'')==='ajtvadminapk')
   );
   if(matches.length){
    candidates=matches.map(item=>({...item,_buildCode:Number(String(item.body||'').match(/Build code:\s*(\d+)/i)?.[1]||String(item.tag_name||'').match(/-build-(\d+)$/i)?.[1]||String(item.tag_name||'').match(/(\d+)$/)?.[1]||0)}));
    break;
   }
   if(!Array.isArray(releases)||releases.length<100)break;
  }
  candidates.sort((a,b)=>b._buildCode-a._buildCode);
  const release=candidates[0];
  if(!release){json(res,404,{error:'Latest AJ TV Admin APK has not been published yet.'});return;}
  const apk=(release.assets||[]).find(asset=>String(asset.name||'').toLowerCase().replace(/[^a-z0-9]/g,'')==='ajtvadminapk');
  if(!apk){json(res,404,{error:'Latest AJ TV Admin APK is not available.'});return;}
  const totalDownloads=scanned.filter(item=>/^aj-tv-admin-v\d+\.\d+\.\d+\.\d+(?:-build-\d+)?$/i.test(String(item.tag_name||''))||/^aj-tv-admin-build-\d+$/i.test(String(item.tag_name||''))).flatMap(item=>item.assets||[]).filter(asset=>String(asset.name||'').toLowerCase().replace(/[^a-z0-9]/g,'')==='ajtvadminapk').reduce((sum,asset)=>sum+Number(asset.download_count||0),0);
  const download=new URL(req.url||'/', 'https://aj-tv.local').searchParams.get('download')==='1'||req.query?.download==='1';
  if(download)return res.redirect(302,apk.browser_download_url);
  const version=String(release.tag_name||'').match(/^aj-tv-admin-v(.+?)(?:-build-\d+)?$/i)?.[1]||release.tag_name;
  json(res,200,{tag_name:release.tag_name,name:release.name||('AJ TV Admin v'+version),version,build_code:release._buildCode,updated_at:release.published_at||release.created_at||null,assets:[{name:'AJ TV Admin.apk',size:apk.size}],downloads:totalDownloads,download_url:apk.browser_download_url});
 }catch(error){console.error('AJ TV Admin update proxy:',error);json(res,503,{error:'AJ TV Admin update service is temporarily unavailable.'});}
}

export default async function handler(req,res){
 if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 res.setHeader('Cache-Control','s-maxage=60, stale-while-revalidate=120');
 const type=new URL(req.url||'/', 'https://aj-tv.local').searchParams.get('type')||'channels';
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
  if(type==='movie-cast'){
   const title=new URL(req.url||'/', 'https://aj-tv.local').searchParams.get('title')?.trim()||'';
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
    const photo=person=>person.profile_path?'https://image.tmdb.org/t/p/w185'+person.profile_path:'';
    const cast=(credits.cast||[]).slice(0,20).map(person=>({name:person.name||'',character:person.character||'',photo:photo(person)})).filter(person=>person.name);
    const crew=(credits.crew||[]).filter(person=>['Director','Writer','Screenplay','Producer','Director of Photography','Editor','Original Music Composer'].includes(person.job)).slice(0,12).map(person=>({name:person.name||'',job:person.job||'Crew',photo:photo(person)})).filter(person=>person.name);
    res.setHeader('Cache-Control','public, s-maxage=86400, stale-while-revalidate=604800');
    return json(res,200,{cast,crew});
   }catch{return json(res,200,{cast:[]})}
  }
  const supabase=db();
  if(type==='channels'){
   const [{data,error},publicChannels]=await Promise.all([
    supabase.from('aj_tv_channels').select('*').order('created_at',{ascending:false}).limit(500),
    publicIptvChannels()
   ]);
   if(error)throw error;
   const managed=data||[],known=new Set(managed.map(x=>String(x.stream_url||'').toLowerCase()));
   const imported=publicChannels.filter(x=>!known.has(String(x.stream_url||'').toLowerCase()));
   res.setHeader('Cache-Control','no-store, max-age=0, must-revalidate');
   return json(res,200,{channels:[...managed,...imported],source:'iptv-org',imported_count:imported.length,refreshed_at:new Date().toISOString()});
  }
  if(type==='radio'){
   const {data,error}=await supabase.from('aj_radio_stations').select('*').eq('is_published',true).order('created_at',{ascending:false}).limit(500);
   if(error)throw error;return json(res,200,{stations:data||[]});
  }
  if(type==='movies'){
   const [{data,error},{data:watermark}]=await Promise.all([supabase.from('aj_movies').select('*').eq('is_published',true).order('created_at',{ascending:false}).limit(500),supabase.from('aj_app_settings').select('setting_value').eq('setting_key','movie_watermark').maybeSingle()]);
   if(error)throw error;return json(res,200,{movies:data||[],movieWatermark:watermark?.setting_value||null});
  }
  return json(res,400,{error:'Unknown content type'});
 }catch(error){return json(res,500,{error:error.message||'Could not load AJ TV content'});}
}

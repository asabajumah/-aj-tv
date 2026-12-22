import {db} from '../lib/aj.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slug=value=>String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
const absoluteHttp=value=>{try{const u=new URL(String(value||''));return /^https?:$/.test(u.protocol)?u.href:''}catch{return ''}};
const truthy=value=>value===true||value===1||['true','1','yes','on'].includes(String(value||'').toLowerCase());
function page(item,type){
 const name=String(item.title||item.name||'AJ TV content').trim();
 const vj=String(item.vj_name||'').trim();
 const title=type==='movies'&&vj?name+' — VJ '+vj:name;
 const description=String(item.description||('Watch '+title+' on AJ TV.')).replace(/\s+/g,' ').slice(0,300);
 const image=absoluteHttp(item.poster_url||item.posterUrl||item.cover_url||item.coverUrl||item.image_url||item.logo_url||item.logoUrl)||'https://radio.asabajumah.top/icons/aj-tv-radio.png';
 const routeSlug=slug(name);
 const canonical='https://radio.asabajumah.top/'+type+'/'+routeSlug;
 const appRoute='https://radio.asabajumah.top/'+routeSlug.split('-').map(part=>part.charAt(0).toUpperCase()+part.slice(1)).join('-');
 const premium=truthy(item.is_premium)||truthy(item.premium)||truthy(item.is_paid);
 const video=type==='movies'&&!premium?absoluteHttp(item.video_url||item.stream_url||item.content_url):'';
 const embed=type==='movies'&&!premium?absoluteHttp(item.embed_url||item.video_embed_url):'';
 const mime=String(item.mime_type||item.video_mime_type||'').toLowerCase();
 const isMp4=video&&(/\.mp4(?:$|\?)/i.test(video)||mime==='video/mp4');
 const published=item.created_at||item.published_at||item.release_date||null;
 const data={'@context':'https://schema.org','@type':type==='movies'?'Movie':type==='series'?'TVSeries':type==='tv'?'TelevisionChannel':'RadioBroadcastService',name:title,description,url:canonical,image,...(published?{datePublished:String(published).slice(0,10)}:{}),...(type==='movies'?{...(vj?{actor:{'@type':'Person',name:'VJ '+vj}}:{}),isAccessibleForFree:!premium}: {})};
 if(type==='movies'){
  const videoObject={'@type':'VideoObject',name:title,description,thumbnailUrl:[image],...(published?{uploadDate:new Date(published).toISOString()}:{}),...(item.duration?{duration:String(item.duration)}:{}),...(premium?{isAccessibleForFree:false}:video||embed?{isAccessibleForFree:true,...(embed?{embedUrl:embed}:{}),...(isMp4?{contentUrl:video}:{} )}:{isAccessibleForFree:!premium})};
  data.subjectOf=videoObject;
 }
 const player=isMp4?'<video class="player" controls playsinline preload="metadata" poster="'+esc(image)+'"><source src="'+esc(video)+'" '+(mime?'type="'+esc(mime)+'"':'')+'></video>':embed?'<div class="embed"><iframe src="'+esc(embed)+'" title="'+esc(title)+' video player" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>':'';
 const details=(item.release_year?'<p><b>Release year:</b> '+esc(item.release_year)+'</p>':'')+(item.country?'<p><b>Country:</b> '+esc(item.country)+'</p>':'')+(item.genre?'<p><b>Category:</b> '+esc(item.genre)+'</p>':'')+(vj?'<p><b>VJ:</b> '+esc(vj)+'</p>':'');
 const access=premium?'<p class="notice">Premium content. Sign in and subscribe in AJ TV to watch the full movie.</p>':'';
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+' | AJ TV</title><meta name="description" content="'+esc(description)+'"><link rel="canonical" href="'+esc(canonical)+'"><meta name="robots" content="index,follow,max-image-preview:large"><meta property="og:type" content="'+(type==='movies'||type==='series'?'video.movie':'website')+'"><meta property="og:site_name" content="AJ TV"><meta property="og:title" content="'+esc(title)+' | AJ TV"><meta property="og:description" content="'+esc(description)+'"><meta property="og:image" content="'+esc(image)+'"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="'+esc(title)+' | AJ TV"><meta name="twitter:description" content="'+esc(description)+'"><meta name="twitter:image" content="'+esc(image)+'"><script type="application/ld+json">'+JSON.stringify(data).replace(/</g,'\\u003c')+'</script><style>*{box-sizing:border-box}body{margin:0;background:#07111f;color:#f5f8ff;font:16px system-ui}main{max-width:980px;margin:32px auto;padding:24px}.tag{color:#7dc5ff;font-size:12px;font-weight:800;letter-spacing:2px}h1{font-size:clamp(28px,5vw,46px);margin:14px 0}.poster{width:min(100%,360px);max-height:520px;object-fit:contain;border-radius:16px;background:#142238}.player{display:block;width:100%;max-height:70vh;background:#000;border-radius:14px;margin:22px 0}.embed{position:relative;width:100%;aspect-ratio:16/9;margin:22px 0}.embed iframe{position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:14px}p{color:#bdc9d9;line-height:1.7}.notice{padding:14px;border:1px solid #6b477b;border-radius:10px;background:#21152c}.button{display:inline-block;margin-top:18px;padding:14px 22px;background:#ff4b78;color:white;border-radius:10px;text-decoration:none;font-weight:800}.back{display:block;margin-top:25px;color:#a9c5e3}</style></head><body><main><div class="tag">AJ TV · '+esc(type.toUpperCase())+'</div><h1>'+esc(title)+'</h1>'+(player||'<img class="poster" src="'+esc(image)+'" alt="'+esc(title)+' poster">')+'<p>'+esc(description)+'</p>'+details+access+'<a class="button" href="'+esc(appRoute)+'">Watch in AJ TV</a><a class="back" href="/">← Back to AJ TV</a></main></body></html>';
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','public, s-maxage=300, stale-while-revalidate=900');
 try{
  const url=new URL(req.url,'https://radio.asabajumah.top');
  const type=String(req.query?.type||url.searchParams.get('type')||'');
  const wanted=slug(String(req.query?.slug||url.searchParams.get('slug')||'').replace(/\/$/,''));
  if(!['movies','series','tv','radio'].includes(type)||!wanted)return res.status(404).send('Content not found');
  const supabase=db();let rows,error;
  if(type==='movies'||type==='series'){
   ({data:rows,error}=await supabase.from('aj_movies').select('*').eq('is_published',true).in('content_type',type==='movies'?['movie']:['series']).limit(1000));
  }else if(type==='tv'){
   ({data:rows,error}=await supabase.from('aj_tv_channels').select('*').eq('is_published',true).limit(1000));
  }else{
   ({data:rows,error}=await supabase.from('aj_radio_stations').select('*').eq('is_published',true).limit(1000));
  }
  if(error)throw error;
  let item=(rows||[]).find(x=>slug(type==='movies'||type==='series'?x.title:x.name)===wanted);
  if(!item&&type==='tv'){
   const response=await fetch('https://radio.asabajumah.top/api/catalog?type=channels',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(12000)});
   if(response.ok){const result=await response.json();item=(result.channels||[]).find(x=>slug(x.name)===wanted);}
  }
  if(!item&&type==='radio'){
   const response=await fetch('https://de1.api.radio-browser.info/json/stations/search?name='+encodeURIComponent(wanted.replace(/-/g,' '))+'&limit=100',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(9000)});
   if(response.ok){const stations=await response.json();const station=(stations||[]).find(x=>slug(x.name)===wanted);if(station)item={...station,name:station.name,logo_url:station.favicon||'',country:station.country,genre:station.tags};}
  }
  if(!item)return res.status(404).send('Content not found');
  res.setHeader('Content-Type','text/html; charset=utf-8');
  return res.status(200).send(page(item,type));
 }catch(error){console.error('AJ TV SEO page:',error);return res.status(503).send('AJ TV content is temporarily unavailable.');}
}

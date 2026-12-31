import {adminCookie,json} from '../lib/aj.js';

export default async function handler(req,res){
 if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
 if(!adminCookie(req))return json(res,401,{error:'Owner admin sign-in required.'});
 const token=process.env.TMDB_ACCESS_TOKEN;
 if(!token)return json(res,503,{error:'TMDB_ACCESS_TOKEN is not configured in Vercel environment variables.'});
 const url=new URL(req.url||'/', 'https://aj-tv.local');
 const id=url.searchParams.get('id');
 const query=url.searchParams.get('q');
 if(!id&&!query)return json(res,400,{error:'Enter a movie title to search.'});
 const endpoint=id
  ? 'https://api.themoviedb.org/3/movie/'+encodeURIComponent(id)+'?language=en-US&append_to_response=credits,videos'
  : 'https://api.themoviedb.org/3/search/movie?include_adult=false&language=en-US&page=1&query='+encodeURIComponent(query);
 try{
  const response=await fetch(endpoint,{headers:{Authorization:'Bearer '+token,Accept:'application/json'}});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)return json(res,response.status,{error:data.status_message||'TMDB request failed.'});
  if(id)return json(res,200,{movie:{id:data.id,title:data.title||data.original_title||'',description:data.overview||'',releaseYear:data.release_date?Number(data.release_date.slice(0,4)):null,language:data.original_language||'en',genre:(data.genres||[]).map(x=>x.name).join(', ')||'Movie',posterUrl:data.poster_path?'https://image.tmdb.org/t/p/w500'+data.poster_path:'',backdropUrl:data.backdrop_path?'https://image.tmdb.org/t/p/w1280'+data.backdrop_path:'',rating:data.vote_average||null,tagline:data.tagline||'',runtime:data.runtime?data.runtime+' min':'',trailerKey:(data.videos?.results||[]).find(x=>x.site==='YouTube'&&x.type==='Trailer')?.key||'',tmdbId:data.id,castMembers:(data.credits?.cast||[]).slice(0,18).map(x=>x.name),crew:(data.credits?.crew||[]).filter(x=>['Director','Writer','Screenplay','Producer','Executive Producer'].includes(x.job)).slice(0,20).map(x=>x.name+' ('+x.job+')')}});
  return json(res,200,{results:(data.results||[]).slice(0,15).map(x=>({id:x.id,title:x.title||x.original_title||'',description:x.overview||'',releaseYear:x.release_date?Number(x.release_date.slice(0,4)):null,language:x.original_language||'en',posterUrl:x.poster_path?'https://image.tmdb.org/t/p/w500'+x.poster_path:'',backdropUrl:x.backdrop_path?'https://image.tmdb.org/t/p/w1280'+x.backdrop_path:'',rating:x.vote_average||null}))});
 }catch(error){return json(res,502,{error:'Could not reach TMDB. Please try again.'})}
}

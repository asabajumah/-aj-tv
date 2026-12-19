export function professionalHome(S, helpers) {
  const { radioCard, tvCard, esc } = helpers;
  const shuffle=items=>{const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
  const movies=shuffle((S.movies||[]).filter(m=>m.is_published!==false));
  const featuredPool=movies.filter(m=>m.backdrop_url||m.poster_url||m.video_url);
  const featured=featuredPool.length?featuredPool[Math.floor(Math.random()*featuredPool.length)]:movies[0];
  const movieCard=m=>'<button class="stream-poster" data-movie-play="'+esc(m.id)+'"><img src="'+esc(m.poster_url||'https://placehold.co/320x460/101827/ffffff?text=AJ+TV')+'" alt="'+esc(m.title)+'" loading="lazy"><span class="poster-title">'+esc(m.title)+'</span><small>'+esc(m.genre||m.language||'Movie')+'</small></button>';
  const tv=shuffle((S.tv||[]).filter(x=>x.logoUrl||x.logoText)).slice(0,18);
  const radio=shuffle(S.stations||[]).slice(0,16);
  const series=movies.filter(m=>/series|season|episode/i.test(String(m.content_type||m.genre||'')));
  const featuredImage=featured?.backdrop_url||featured?.poster_url||'https://placehold.co/1200x650/101827/ffffff?text=AJ+TV';
  const hero=featured?'<section class="stream-hero" style="--stream-hero-image:url(&quot;'+esc(featuredImage)+'&quot;)"><div class="stream-hero-shade"></div><div class="stream-hero-copy"><span class="stream-eyebrow">AJ TV FEATURED</span><h1>'+esc(featured.title)+'</h1><p>'+esc(featured.description||featured.genre||'Discover movies and entertainment on AJ TV.')+'</p><div class="stream-hero-actions"><button class="stream-watch" data-movie-play="'+esc(featured.id)+'">▶ &nbsp; Watch now</button><button class="stream-mylist" data-page="movies">＋ &nbsp; Explore movies</button></div></div><span class="stream-hero-mark">AJ TV</span></section>':'<section class="stream-hero stream-hero-empty"><div class="stream-hero-copy"><span class="stream-eyebrow">WELCOME TO AJ TV</span><h1>Your world of entertainment.</h1><p>Discover television, radio and movies in one place.</p><div class="stream-hero-actions"><button class="stream-watch" data-page="tv">Explore TV</button><button class="stream-mylist" data-page="radio">Listen to radio</button></div></div></section>';
  const rail=(title,kicker,items,empty,action)=>'<section class="stream-section"><div class="stream-section-head"><div><span class="stream-eyebrow">'+kicker+'</span><h2>'+title+'</h2></div><button class="stream-seeall" data-page="'+action+'">See all ›</button></div><div class="stream-rail">'+(items||empty)+'</div></section>';
  const movieRail=movies.slice(0,18).map(movieCard).join('');
  const tvRail=tv.map(c=>'<button class="stream-tv-card" data-tvplay="'+esc(c.id)+'">'+(c.logoUrl?'<img src="'+esc(c.logoUrl)+'" alt="" loading="lazy">':'<span class="stream-tv-initial">'+esc(c.logoText||String(c.name||'TV').slice(0,2))+'</span>')+'<b>'+esc(c.name)+'</b><small>'+esc(c.category||c.country||'TV channel')+'</small></button>').join('');
  const radioRail=radio.map(r=>'<button class="stream-radio-card" data-play="'+esc(r.stationuuid)+'"><img src="'+esc(r.favicon||'https://placehold.co/100x100/14243a/ffffff?text=RADIO')+'" alt="" loading="lazy"><span><b>'+esc(r.name)+'</b><small>'+esc(r.country||'Worldwide')+'</small></span><i>▶</i></button>').join('');
  const categoryButtons=['Football','News','Movies','Music','Gospel','Entertainment'].map((x,i)=>'<button class="stream-category" data-interest="'+x.toLowerCase()+'"><span>'+['⚽','◉','▣','♫','✦','✧'][i]+'</span><b>'+x+'</b></button>').join('');
  return '<div class="stream-home">'+hero+
    rail('Latest movies on AJ TV','JUST ADDED',movieRail,'<p class="stream-empty">New movies will appear here when published.</p>','movies')+
    rail('Live TV channels','WATCH LIVE',tvRail,'<p class="stream-empty">TV channels are loading. Please check your connection.</p>','tv')+
    rail('Popular radio stations','LISTEN NOW',radioRail,'<p class="stream-empty">Radio stations are loading.</p>','radio')+
    (series.length?rail('Series to discover','SERIES',series.slice(0,16).map(movieCard).join(''),'','movies'):'')+
    '<section class="stream-section"><div class="stream-section-head"><div><span class="stream-eyebrow">FIND SOMETHING TO WATCH</span><h2>Browse categories</h2></div></div><div class="stream-categories">'+categoryButtons+'</div></section>'+
    '<section class="stream-bottom-promo"><div><span class="stream-eyebrow">YOUR ENTERTAINMENT HUB</span><h2>More to watch. More to listen.</h2><p>Explore the AJ TV collection and discover your next favourite.</p></div><button class="stream-watch" data-page="tv">Explore AJ TV ›</button></section></div>';
}
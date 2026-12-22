export function professionalHome(S, helpers) {
  const { esc } = helpers;
  const movies=(S.movies||[]).filter(m=>m.is_published!==false);
  const series=(S.series||[]).filter(m=>m.is_published!==false);
  const tv=(S.homeTvPicks||[]).filter(x=>x.is_published!==false);
  const radio=(S.homeRadioPicks||[]).filter(x=>x.url_resolved);
  const items=(S.trending||[]).filter(x=>x&&['movie','tv','radio'].includes(x.type)&&x.id&&x.title).slice(0,10);S.homeBannerCount=items.length;
  const index=Math.max(0,Math.min(Number(S.trendingIndex)||0,Math.max(0,items.length-1)));
  const active=items[index]||items[0];
  const image=active?.image||'/icons/aj-tv-radio.png';
  const action=active?.type==='radio'?'Listen now':active?.type==='tv'?'Watch live':'Watch Now';
  const dots=items.map((x,i)=>'<button class="trending-dot '+(i===index?'active':'')+'" data-trending-index="'+i+'" aria-label="Show trending item '+(i+1)+'"></button>').join('');
  const banner=active?'<section class="trending-banner" style="--trending-image:url(&quot;'+esc(image)+'&quot;)"><div class="trending-banner-shade"></div><div class="trending-banner-top"><span class="trending-brand">AJ TV</span><nav class="trending-nav-label" aria-label="Browse tabs"><button type="button" data-page="home">ALL</button><button type="button" data-page="movies">MOVIES</button><button type="button" data-page="series">SERIES</button></nav><span class="trending-status">● TRENDING NOW</span></div><div class="trending-banner-copy"><span class="trending-kicker">TRENDING NOW'+(active.plays?' · '+esc(active.plays)+' PLAYS IN 24H':'')+'</span><h1>'+esc(active.title)+'</h1><p>'+esc(active.country|| (active.type==='movie'?'Movie':active.type==='tv'?'Live TV':'Radio'))+'</p><div class="trending-actions"><button class="trending-watch" data-trending-play="'+esc(active.type)+'" data-trending-id="'+esc(active.id)+'">▶ &nbsp; '+action+'</button>'+(active.type==='movie'?'<button class="trending-list" data-page="movies">＋ My List</button>':'')+'</div><div class="trending-dots">'+dots+'</div></div></section>':'<section class="trending-banner trending-empty"><div class="trending-banner-copy"><span class="trending-kicker">TRENDING NOW</span><h1>Your next favourite starts here.</h1><p>Movies, live TV and radio in one place.</p></div></section>';
  const movieCard=m=>helpers.moviePoster?helpers.moviePoster(m):'<button class="poster-open" data-movie-play="'+esc(m.id)+'"><img src="'+esc(m.poster_url||'')+'" alt="'+esc(m.title)+'"><span class="poster-ribbon">AJ TV</span></button><div class="poster-caption"><b>'+esc(m.title)+'</b></div>';
  const tvCard=c=>helpers.tvPoster?helpers.tvPoster(c):'<button class="poster-open" data-tvplay="'+esc(c.id)+'"><img src="'+esc(c.logoUrl||'')+'" alt="'+esc(c.name)+'"><span class="poster-ribbon">LIVE TV</span></button><div class="poster-caption"><b>'+esc(c.name)+'</b></div>';
  const radioCard=r=>helpers.radioPoster?helpers.radioPoster(r):'<button class="poster-open" data-play="'+esc(r.stationuuid)+'"><img src="'+esc(r.favicon||'')+'" alt="'+esc(r.name)+'"><span class="poster-ribbon">LIVE RADIO</span></button><div class="poster-caption"><b>'+esc(r.name)+'</b></div>';
  const popularIds=new Map((S.trending||[]).filter(x=>x.type==='movie').map(x=>[String(x.id),Number(x.plays||0)]));
  const popularMovies=[...movies].sort((a,b)=>(popularIds.get(String(b.id))||0)-(popularIds.get(String(a.id))||0));
  const freeMovies=movies.filter(x=>!x.is_premium),freeSeries=series.filter(x=>!x.is_premium);
  const freeRail=[...freeMovies.map(movieCard),...freeSeries.map(m=>helpers.seriesPoster?helpers.seriesPoster(m):movieCard(m))].slice(0,18).join('');
  const popularRail=popularMovies.slice(0,18).map(movieCard).join('');
  const movieRail=movies.slice(0,18).map(movieCard).join('');
  const seriesRail=series.slice(0,18).map(m=>helpers.seriesPoster?helpers.seriesPoster(m):'<button class="poster-open" data-series-open="'+esc(m.id)+'"><img src="'+esc(m.poster_url||'/icons/aj-tv-radio.png')+'"><span class="poster-ribbon">SERIES</span></button><div class="poster-caption"><b>'+esc(m.title)+'</b></div>').join('');
  const tvRail=tv.slice(0,18).map(tvCard).join('');
  const radioRail=radio.slice(0,16).map(radioCard).join('');
  const vjSections=(S.vjSections||[]).map(vj=>{
    const cards=(vj.movies||[]).map(movie=>{const item=movies.find(x=>String(x.id)===String(movie.id));return item?movieCard(item):'<button class="poster-open" data-movie-play="'+esc(movie.id)+'"><img src="'+esc(movie.poster_url||'/icons/aj-tv-radio.png')+'" alt="'+esc(movie.title)+'"><span class="poster-ribbon">VJ '+esc(vj.name)+'</span></button><div class="poster-caption"><b>'+esc(movie.title)+'</b></div>'}).join('');
    return '<section class="stream-section vj-ranking-section"><div class="stream-section-head"><div><span class="stream-eyebrow">TOP VJ · ALL-TIME RANK #'+esc(vj.rank)+'</span><h2>'+esc(vj.name)+'</h2><p class="vj-ranking-meta">'+esc(vj.movieCount)+' movies · '+esc(vj.allTimeViews.toLocaleString())+' all-time views</p></div><span class="vj-rank-number">#'+esc(vj.rank)+'</span></div><div class="poster-grid home-poster-grid">'+cards+'</div></section>';
  }).join('');
  const rail=(title,kicker,items,empty,action)=>'<section class="stream-section"><div class="stream-section-head"><div><span class="stream-eyebrow">'+kicker+'</span><h2>'+title+'</h2></div><button class="stream-seeall" data-page="'+action+'">See all ›</button></div><div class="poster-grid home-poster-grid">'+(items||empty)+'</div></section>';
  const categoryButtons=['Football','News','Movies','Music','Gospel','Entertainment'].map((x,i)=>'<button class="stream-category" data-interest="'+x.toLowerCase()+'"><span>'+['⚽','◉','▣','♫','✦','✧'][i]+'</span><b>'+x+'</b></button>').join('');
  return '<div class="stream-home">'+banner+
    rail('Most popular movies','MOST WATCHED',popularRail,'<p class="stream-empty">Popular movies will appear here as people watch.</p>','movies')+
    rail('Free movies and series','WATCH FREE',freeRail,'<p class="stream-empty">Free movies and series will appear here when published.</p>','movies')+
    rail('Latest movies on AJ TV','JUST ADDED',movieRail,'<p class="stream-empty">New movies will appear here when published.</p>','movies')+
    rail('Series on AJ TV','SEASONS & EPISODES',seriesRail,'<p class="stream-empty">New series will appear here when published.</p>','series')+
    vjSections+
    rail('Live TV channels','WATCH LIVE',tvRail,'<p class="stream-empty">TV channels are loading. Please check your connection.</p>','tv')+
    rail('Popular radio stations','LISTEN NOW',radioRail,'<p class="stream-empty">Radio stations are loading.</p>','radio')+
    '<section class="stream-section"><div class="stream-section-head"><div><span class="stream-eyebrow">FIND SOMETHING TO WATCH</span><h2>Browse categories</h2></div></div><div class="stream-categories">'+categoryButtons+'</div></section>'+
    '<section class="stream-bottom-promo"><div><span class="stream-eyebrow">YOUR ENTERTAINMENT HUB</span><h2>More to watch. More to listen.</h2><p>Explore the AJ TV collection and discover your next favourite.</p></div><button class="stream-watch" data-page="tv">Explore AJ TV ›</button></section></div>';
}

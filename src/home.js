export function professionalHome(S, helpers) {
  const { esc } = helpers;
  const movies=(S.movies||[]).filter(m=>m.is_published!==false);
  const series=(S.series||[]).filter(m=>m.is_published!==false);
  const tv=(S.homeTvPicks||[]).filter(x=>x.is_published!==false);
  const nonTranslated=(S.nonTranslatedMovies||[]).filter(m=>m&&m.id&&m.video_url);
  const items=(S.trending||[]).filter(x=>x&&['movie','tv','radio'].includes(x.type)&&x.id&&x.title).slice(0,10);S.homeBannerCount=items.length;
  const index=Math.max(0,Math.min(Number(S.trendingIndex)||0,Math.max(0,items.length-1)));
  const active=items[index]||items[0];
  const image=active?.image||helpers.brandingImage?.()||'/icons/aj-tv-radio.png';
  const action=active?.type==='radio'?'Listen now':active?.type==='tv'?'Watch live':'Watch Now';
  const dots=items.map((x,i)=>'<button class="trending-dot '+(i===index?'active':'')+'" data-trending-index="'+i+'" aria-label="Show trending item '+(i+1)+'"></button>').join('');
  const banner=active?'<section class="trending-banner" style="--trending-image:url(&quot;'+esc(image)+'&quot;)"><div class="trending-banner-shade"></div><div class="trending-banner-top"><span class="trending-brand">AJ TV</span><nav class="trending-nav-label" aria-label="Browse tabs"><button type="button" data-page="home">ALL</button><button type="button" data-page="movies">MOVIES</button><button type="button" data-page="series">SERIES</button></nav><span class="trending-status">● TRENDING NOW</span></div><div class="trending-banner-copy"><span class="trending-kicker">TRENDING NOW'+(active.plays?' · '+esc(active.plays)+' PLAYS IN 24H':'')+'</span><h1>'+esc(active.title)+'</h1><p>'+esc(active.country|| (active.type==='movie'?'Movie':active.type==='tv'?'Live TV':'Radio'))+'</p><div class="trending-actions"><button class="trending-watch" data-trending-play="'+esc(active.type)+'" data-trending-id="'+esc(active.id)+'">▶ &nbsp; '+action+'</button>'+(active.type==='movie'?'<button class="trending-list" data-page="movies">＋ My List</button>':'')+'</div><div class="trending-dots">'+dots+'</div></div></section>':'<section class="trending-banner trending-empty"><div class="trending-banner-copy"><span class="trending-kicker">TRENDING NOW</span><h1>Your next favourite starts here.</h1><p>Movies, live TV and radio in one place.</p></div></section>';
  const movieCard=m=>helpers.moviePoster?helpers.moviePoster(m):'<button class="poster-open" data-movie-play="'+esc(m.id)+'"><img src="'+esc(m.poster_url||'')+'" alt="'+esc(m.title)+'"><span class="poster-ribbon">AJ TV</span></button><div class="poster-caption"><b>'+esc(m.title)+'</b></div>';
  const tvCard=c=>helpers.tvPoster?helpers.tvPoster(c):'<button class="poster-open" data-tvplay="'+esc(c.id)+'"><img src="'+esc(c.logoUrl||'')+'" alt="'+esc(c.name)+'"><span class="poster-ribbon">LIVE TV</span></button><div class="poster-caption"><b>'+esc(c.name)+'</b></div>';
  const nonTranslatedCard=m=>'<article class="poster-card movie-poster"><button class="poster-open" data-movie-play="'+esc(m.id)+'" aria-label="Open '+esc(m.title)+'"><img src="'+esc(m.poster_url||'/icons/aj-tv-radio.png')+'" alt="'+esc(m.title)+'" loading="lazy" onerror="this.onerror=null;this.src=\'/icons/aj-tv-radio.png\'"><span class="poster-ribbon">NOT TRANSLATED</span></button><div class="poster-caption"><b>'+esc(m.title)+'</b><small>'+esc(m.release_year||m.genre||'Original language')+'</small></div></article>';
  const movieRail=movies.slice(0,18).map(movieCard).join('');
  const freeMovies=movies.filter(m=>!m.is_premium);
  const freeSeries=series.filter(s=>!s.is_premium&&(S.episodes||[]).some(e=>String(e.series_id)===String(s.id)&&!e.is_premium));
  const freeRail=[...freeMovies.map(movieCard),...freeSeries.map(m=>helpers.seriesPoster?helpers.seriesPoster(m):'<button class="poster-open" data-series-open="'+esc(m.id)+'"><img src="'+esc(m.poster_url||'/icons/aj-tv-radio.png')+'"><span class="poster-ribbon">FREE SERIES</span></button><div class="poster-caption"><b>'+esc(m.title)+'</b></div>')].slice(0,18).join('');
  const seriesRail=series.slice(0,18).map(m=>helpers.seriesPoster?helpers.seriesPoster(m):'<button class="poster-open" data-series-open="'+esc(m.id)+'"><img src="'+esc(m.poster_url||'/icons/aj-tv-radio.png')+'"><span class="poster-ribbon">SERIES</span></button><div class="poster-caption"><b>'+esc(m.title)+'</b></div>').join('');
  const tvRail=tv.slice(0,18).map(tvCard).join('');
  const nonTranslatedRail=nonTranslated.slice(0,9).map(nonTranslatedCard).join('');
  const cartoons=movies.filter(m=>/cartoon|animation|animated/i.test(String(m.genre||'')+' '+String(m.category||''))).slice(0,9);
  const kidsRail=cartoons.map(movieCard).join('');
  const rail=(title,kicker,items,empty,action)=>'<section class="stream-section"><div class="stream-section-head"><div><span class="stream-eyebrow">'+kicker+'</span><h2>'+title+'</h2></div><button class="stream-seeall" data-page="'+action+'">See all ›</button></div><div class="poster-grid home-poster-grid">'+(items||empty)+'</div></section>';
  const categoryButtons=['Football','News','Movies','Music','Gospel','Entertainment'].map((x,i)=>'<button class="stream-category" data-interest="'+x.toLowerCase()+'"><span>'+['⚽','◉','▣','♫','✦','✧'][i]+'</span><b>'+x+'</b></button>').join('');
  return '<div class="stream-home">'+banner+
    rail('Latest movies on AJ TV','JUST ADDED',movieRail,'<p class="stream-empty">New movies will appear here when published.</p>','movies')+
    rail('Free movies and series','FREE TO WATCH',freeRail,'<p class="stream-empty">Free movies and series will appear here when available.</p>','movies')+
    rail('Series on AJ TV','SEASONS & EPISODES',seriesRail,'<p class="stream-empty">New series will appear here when published.</p>','series')+
    ((S.vjSections||[]).length?'<section class="stream-section vj-sections"><div class="stream-section-head"><div><span class="stream-eyebrow">TOP VJ RANKINGS</span><h2>Trending VJS</h2></div></div>'+(S.vjSections||[]).map(v=>'<div class="vj-section-block"><div class="vj-section-heading"><div><span class="stream-eyebrow">RANK #'+esc(v.rank)+'</span><h3>'+esc(v.vj_name)+'</h3><small>'+esc(v.all_time_views||0)+' all-time views · '+esc(v.movie_count)+' movies</small></div></div><div class="poster-grid home-poster-grid">'+(v.movies||[]).slice(0,9).map(movieCard).join('')+'</div><button class="stream-seeall" data-vj-open="'+esc(v.vj_name)+'">See all movies by '+esc(v.vj_name)+' ›</button><div class="vj-section-block-end">+'</div></div>').join('')+'</section>':'')+
    rail('Non translated movies','ORIGINAL LANGUAGE',nonTranslatedRail,'<p class="stream-empty">Non translated movies will appear here when available.</p>','movies')+
    rail('KIDS ZONE','CARTOONS & ANIMATION',kidsRail,'<p class="stream-empty">Cartoons will appear here when available.</p>','movies')+
    rail('Live TV channels','WATCH LIVE',tvRail,'<p class="stream-empty">TV channels are loading. Please check your connection.</p>','tv')+
    '<section class="stream-section"><div class="stream-section-head"><div><span class="stream-eyebrow">FIND SOMETHING TO WATCH</span><h2>Browse categories</h2></div></div><div class="stream-categories">'+categoryButtons+'</div></section>'+
    '<section class="stream-bottom-promo"><div><span class="stream-eyebrow">YOUR ENTERTAINMENT HUB</span><h2>More to watch. More to listen.</h2><p>Explore the AJ TV collection and discover your next favourite.</p></div><button class="stream-watch" data-page="tv">Explore AJ TV ›</button></section></div>';
}

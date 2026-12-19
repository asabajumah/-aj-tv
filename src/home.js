export function professionalHome(S, helpers) {
  const { radioCard, tvCard, esc } = helpers;
  const movies=(S.movies||[]).filter(m=>m.is_published!==false);
  const tv=(S.tv||[]).filter(x=>x.is_published!==false);
  const radio=S.stations||[];
  const fallback=[
    ...movies.map(m=>({type:'movie',id:String(m.id),title:m.title,image:m.backdrop_url||m.poster_url||'',country:m.language||'Movie',plays:0})),
    ...tv.map(c=>({type:'tv',id:String(c.id),title:c.name,image:c.logoUrl||'',country:c.country||'TV',plays:0})),
    ...radio.map(r=>({type:'radio',id:String(r.stationuuid),title:r.name,image:r.favicon||'',country:r.country||'Radio',plays:0}))
  ];
  const items=(S.trending?.length?S.trending:fallback).slice(0,10);S.homeBannerCount=items.length;
  const index=Math.max(0,Math.min(Number(S.trendingIndex)||0,Math.max(0,items.length-1)));
  const active=items[index]||items[0];
  const image=active?.image||'https://placehold.co/1200x700/10243a/ffffff?text=AJ+TV';
  const action=active?.type==='radio'?'Listen now':active?.type==='tv'?'Watch live':'Watch Now';
  const dots=items.map((x,i)=>'<button class="trending-dot '+(i===index?'active':'')+'" data-trending-index="'+i+'" aria-label="Show trending item '+(i+1)+'"></button>').join('');
  const banner=active?'<section class="trending-banner" style="--trending-image:url(&quot;'+esc(image)+'&quot;)"><div class="trending-banner-shade"></div><div class="trending-banner-top"><span class="trending-brand">AJ TV</span><span class="trending-nav-label">ALL　 MOVIES　 SERIES</span><span class="trending-status">● TRENDING NOW</span></div><div class="trending-banner-copy"><span class="trending-kicker">TRENDING NOW'+(active.plays?' · '+esc(active.plays)+' PLAYS IN 24H':'')+'</span><h1>'+esc(active.title)+'</h1><p>'+esc(active.country|| (active.type==='movie'?'Movie':active.type==='tv'?'Live TV':'Radio'))+'</p><div class="trending-actions"><button class="trending-watch" data-trending-play="'+esc(active.type)+'" data-trending-id="'+esc(active.id)+'">▶ &nbsp; '+action+'</button>'+(active.type==='movie'?'<button class="trending-list" data-page="movies">＋ My List</button>':'')+'</div><div class="trending-dots">'+dots+'</div></div></section>':'<section class="trending-banner trending-empty"><div class="trending-banner-copy"><span class="trending-kicker">TRENDING NOW</span><h1>Your next favourite starts here.</h1><p>Movies, live TV and radio in one place.</p></div></section>';
  const movieCard=m=>'<button class="stream-poster" data-movie-play="'+esc(m.id)+'"><img src="'+esc(m.poster_url||'https://placehold.co/320x460/101827/ffffff?text=AJ+TV')+'" alt="'+esc(m.title)+'" loading="lazy"><span class="poster-title">'+esc(m.title)+'</span><small>'+esc(m.genre||m.language||'Movie')+'</small></button>';
  const rail=(title,kicker,items,empty,action)=>'<section class="stream-section"><div class="stream-section-head"><div><span class="stream-eyebrow">'+kicker+'</span><h2>'+title+'</h2></div><button class="stream-seeall" data-page="'+action+'">See all ›</button></div><div class="stream-rail">'+(items||empty)+'</div></section>';
  const movieRail=movies.slice(0,18).map(movieCard).join('');
  const tvRail=tv.slice(0,18).map(c=>'<button class="stream-tv-card" data-tvplay="'+esc(c.id)+'">'+(c.logoUrl?'<img src="'+esc(c.logoUrl)+'" alt="" loading="lazy">':'<span class="stream-tv-initial">'+esc(c.logoText||String(c.name||'TV').slice(0,2))+'</span>')+'<b>'+esc(c.name)+'</b><small>'+esc(c.category||c.country||'TV channel')+'</small></button>').join('');
  const radioRail=radio.slice(0,16).map(r=>'<button class="stream-radio-card" data-play="'+esc(r.stationuuid)+'"><img src="'+esc(r.favicon||'https://placehold.co/100x100/14243a/ffffff?text=RADIO')+'" alt="" loading="lazy"><span><b>'+esc(r.name)+'</b><small>'+esc(r.country||'Worldwide')+'</small></span><i>▶</i></button>').join('');
  const categoryButtons=['Football','News','Movies','Music','Gospel','Entertainment'].map((x,i)=>'<button class="stream-category" data-interest="'+x.toLowerCase()+'"><span>'+['⚽','◉','▣','♫','✦','✧'][i]+'</span><b>'+x+'</b></button>').join('');
  return '<div class="stream-home">'+banner+
    rail('Latest movies on AJ TV','JUST ADDED',movieRail,'<p class="stream-empty">New movies will appear here when published.</p>','movies')+
    rail('Live TV channels','WATCH LIVE',tvRail,'<p class="stream-empty">TV channels are loading. Please check your connection.</p>','tv')+
    rail('Popular radio stations','LISTEN NOW',radioRail,'<p class="stream-empty">Radio stations are loading.</p>','radio')+
    '<section class="stream-section"><div class="stream-section-head"><div><span class="stream-eyebrow">FIND SOMETHING TO WATCH</span><h2>Browse categories</h2></div></div><div class="stream-categories">'+categoryButtons+'</div></section>'+
    '<section class="stream-bottom-promo"><div><span class="stream-eyebrow">YOUR ENTERTAINMENT HUB</span><h2>More to watch. More to listen.</h2><p>Explore the AJ TV collection and discover your next favourite.</p></div><button class="stream-watch" data-page="tv">Explore AJ TV ›</button></section></div>';
}

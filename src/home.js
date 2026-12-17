export function professionalHome(S, helpers) {
  const { radioCard, tvCard, esc, icons } = helpers;
  const featured = S.tv.filter(c => c.streamUrl || c.embedUrl).slice(0, 8);
  const fallback = S.tv.slice(0, 8);
  const picks = featured.length ? featured : fallback;
  const sports = [
    {name:'SuperSport Football',region:'Africa',url:'https://www.dstv.com/'},
    {name:'SuperSport Premier League',region:'Africa',url:'https://www.dstv.com/'},
    {name:'SuperSport La Liga',region:'Africa',url:'https://www.dstv.com/'},
    {name:'ESPN',region:'Worldwide',url:'https://www.espn.com/watch/'},
    {name:'beIN SPORTS',region:'Worldwide',url:'https://www.beinsports.com/'},
    {name:'Sky Sports',region:'UK & Ireland',url:'https://www.skysports.com/watch'},
    {name:'DAZN',region:'Selected countries',url:'https://www.dazn.com/'},
    {name:'FIFA+',region:'Selected countries',url:'https://www.plus.fifa.com/'},
    {name:'UEFA.tv',region:'Worldwide',url:'https://www.uefa.tv/'},
    {name:'CAF TV',region:'Africa',url:'https://www.cafonline.com/'}
  ];
  const sportsHtml = sports.map((c,i) => '<a class="sports-card" href="'+esc(c.url)+'" target="_blank" rel="noopener noreferrer"><span class="sports-number">'+String(i+1).padStart(2,'0')+'</span><span class="sports-copy"><b>'+esc(c.name)+'</b><small>'+esc(c.region)+' · Official platform</small></span><span class="sports-arrow">↗</span></a>').join('');
  const featuredHtml = picks.map(c => tvCard(c)).join('');
  const radioHtml = S.stations.slice(0,4).map(radioCard).join('');
  const genres = ['Football','News','Music','Gospel','Talk','Afrobeats','Jazz','Entertainment'];
  return '<section class="home-hero"><div class="hero-copy"><span class="hero-kicker"><i></i> AJ TV · PREMIUM DISCOVERY EXPERIENCE</span><h1>Entertainment<br><em>without borders.</em></h1><p>Explore live television, worldwide radio and official sports broadcasters — all in one beautifully organized place.</p><div class="hero-actions"><button class="cta" data-page="tv">Explore TV channels <span>→</span></button><button class="hero-secondary" data-page="radio">Listen to radio</button></div><div class="hero-proof"><span>✦ Worldwide discovery</span><span>✦ In-app playback for supported streams</span></div></div><div class="hero-art"><div class="hero-orbit orbit-one"></div><div class="hero-orbit orbit-two"></div><div class="hero-screen"><div class="screen-top"><span class="screen-live"><i></i> LIVE GUIDE</span><span>AJ</span></div><div class="screen-ball">▶</div><div class="screen-caption"><b>One world. More to watch.</b><small>TV · RADIO · SPORTS</small></div></div><div class="floating-tag tag-top">WORLDWIDE <b>TV</b></div><div class="floating-tag tag-bottom">SPORTS <b>LIVE</b></div></div></section>'+
  '<section class="home-section"><div class="section-heading"><div><span class="section-kicker">HANDPICKED FOR YOU</span><h2>Featured channels</h2><p>Discover selected television channels and start watching where an authorized stream is available.</p></div><button class="section-link" data-page="tv">Browse all channels <b>→</b></button></div><div class="featured-grid">'+(featuredHtml||'<div class="home-empty">Your TV directory is ready. Open TV Channels to load the worldwide channel guide.</div>')+'</div></section>'+
  '<section class="sports-section"><div class="section-heading"><div><span class="section-kicker">THE BIG GAME STARTS HERE</span><h2>Football & sports</h2><p>Find official sports broadcasters and streaming services. Availability and subscriptions vary by country.</p></div><span class="sports-pill">SPORTS GUIDE</span></div><div class="sports-grid">'+sportsHtml+'</div></section>'+
  '<section class="home-section"><div class="section-heading"><div><span class="section-kicker">TUNE IN ANYWHERE</span><h2>Popular radio</h2><p>Listen to community-listed radio stations from around the world.</p></div><button class="section-link" data-page="radio">Explore radio <b>→</b></button></div><div class="grid">'+(radioHtml||'<div class="home-empty">Radio stations are loading. Please check your connection.</div>')+'</div></section>'+
  '<section class="home-section explore-section"><div class="section-heading"><div><span class="section-kicker">FIND YOUR NEXT FAVORITE</span><h2>Explore by interest</h2></div></div><div class="interest-grid">'+genres.map((g,i)=>'<button class="interest-card interest-'+i+'" data-interest="'+esc(g.toLowerCase())+'"><span>'+['⚽','◉','♫','✦','▤','♪','◌','✧'][i]+'</span><b>'+esc(g)+'</b><small>Explore collection →</small></button>').join('')+'</div></section>'+
  '<section class="home-footer-promo"><div><span class="section-kicker">YOUR ENTERTAINMENT HUB</span><h2>Ready to discover more?</h2><p>Browse channels by country, search by name, and save the stations you love.</p></div><button class="cta" data-page="tv">Open channel guide →</button></section>';
}

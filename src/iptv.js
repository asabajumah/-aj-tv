import Hls from 'hls.js';

const state = {
  channels: [],
  category: 'All',
  search: '',
  favorites: new Set(JSON.parse(localStorage.getItem('aj-iptv-favs') || '[]')),
  active: null,
  hls: null,
  sourceName: '',
  error: ''
};

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

function safeUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function parseM3U(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const channels = [];
  let meta = null;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const comma = line.lastIndexOf(',');
      const attrs = line.slice(0, comma > -1 ? comma : undefined);
      const name = comma > -1 ? line.slice(comma + 1).trim() : 'Unnamed channel';
      const get = key => {
        const match = attrs.match(new RegExp('(?:^|\\s)' + key + '="([^"]*)"', 'i'));
        return match ? match[1] : '';
      };
      meta = {
        name: name || get('tvg-name') || 'Unnamed channel',
        logo: get('tvg-logo'),
        group: get('group-title') || 'Other',
        id: get('tvg-id') || ''
      };
      continue;
    }

    if (line.startsWith('#') || !meta) continue;
    const url = safeUrl(line);
    if (url) {
      channels.push({
        id: meta.id || url,
        name: meta.name,
        logo: safeUrl(meta.logo),
        group: meta.group,
        url
      });
    }
    meta = null;
  }
  return channels;
}

function categoryOptions() {
  const categories = ['All', ...new Set(state.channels.map(c => c.group || 'Other'))].sort((a, b) => a === 'All' ? -1 : b === 'All' ? 1 : a.localeCompare(b));
  return categories.map(c => `<option value="${esc(c)}" ${state.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('');
}

function playerMarkup() {
  if (!state.active) return '';
  return `<div class="iptv-backdrop" id="iptvBackdrop"></div>
    <section class="iptv-player-modal" role="dialog" aria-modal="true" aria-label="IPTV player">
      <header><div><b>${esc(state.active.name)}</b><small>${esc(state.active.group)}</small></div><button id="iptvClose" aria-label="Close player">✕</button></header>
      <div class="iptv-video-wrap"><video id="iptvVideo" controls autoplay playsinline webkit-playsinline></video></div>
      <p class="iptv-player-note">Playback depends on the stream provider, network and regional rights.</p>
    </section>`;
}

function card(channel) {
  const fav = state.favorites.has(channel.id);
  return `<article class="iptv-channel">
    ${channel.logo ? `<img src="${esc(channel.logo)}" alt="" loading="lazy" onerror="this.style.display='none'">` : '<div class="iptv-channel-placeholder">TV</div>'}
    <span><b>${esc(channel.name)}</b><small>${esc(channel.group || 'Other')}</small></span>
    <button class="iptv-fav ${fav ? 'on' : ''}" data-iptv-fav="${esc(channel.id)}" aria-label="Toggle favourite">${fav ? '♥' : '♡'}</button>
    <button class="iptv-play" data-iptv-play="${esc(channel.id)}">Play</button>
  </article>`;
}

export function iptvPage() {
  const filtered = state.channels.filter(c =>
    (state.category === 'All' || (c.group || 'Other') === state.category) &&
    (!state.search || c.name.toLowerCase().includes(state.search.toLowerCase()))
  );
  return `<header class="pagehead"><span class="eyebrow">YOUR PLAYLISTS</span><h1>IPTV</h1>
    <p>Load your own M3U/M3U8 playlist or connect to an IPTV service you are authorized to use.</p></header>
    <section class="iptv-import">
      <h2>Add a playlist</h2>
      <div class="iptv-import-grid">
        <label>Playlist URL<input id="iptvUrl" type="url" placeholder="https://provider.example/playlist.m3u"></label>
        <button class="cta" id="iptvLoadUrl">Load URL</button>
        <label class="iptv-file-label">Or choose an M3U file<input id="iptvFile" type="file" accept=".m3u,.m3u8,audio/x-mpegurl,application/vnd.apple.mpegurl"></label>
      </div>
      <details class="iptv-xtream"><summary>Connect with Xtream Codes login</summary>
        <div class="iptv-xtream-grid">
          <label>Server URL<input id="xtreamHost" type="url" placeholder="https://provider.example:port"></label>
          <label>Username<input id="xtreamUser" autocomplete="username"></label>
          <label>Password<input id="xtreamPass" type="password" autocomplete="current-password"></label>
          <button class="cta" id="xtreamConnect">Connect</button>
        </div>
      </details>
      <p class="iptv-help">Playlist URLs and Xtream services may reject browser requests (CORS). If a URL cannot load, download its M3U file from your provider and select it here. Credentials are used only in this app session and are not sent to AJ TV servers.</p>
      ${state.error ? `<p class="iptv-error">${esc(state.error)}</p>` : ''}
      ${state.sourceName ? `<p class="iptv-loaded">Loaded: ${esc(state.sourceName)} · ${state.channels.length} channels</p>` : ''}
    </section>
    <div class="iptv-toolbar"><input id="iptvSearch" placeholder="Search channels…" value="${esc(state.search)}"><select id="iptvCategory">${categoryOptions()}</select><button id="iptvClear" class="ghost">Clear playlist</button></div>
    <div class="iptv-channel-list">${filtered.map(card).join('') || '<p class="empty">No channels loaded. Add an M3U playlist or connect to your provider above.</p>'}</div>
    <p class="notice">AJ TV does not provide IPTV subscriptions or channel streams. Add only playlists and streams you own or are licensed to access. Some providers block playback outside their apps.</p>
    ${playerMarkup()}`;
}

function stopPlayer() {
  if (state.hls) {
    state.hls.destroy();
    state.hls = null;
  }
  const video = document.querySelector('#iptvVideo');
  if (video) {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
  state.active = null;
}

function playChannel(channel, notice) {
  stopPlayer();
  state.active = channel;
  const host = document.querySelector('main');
  host.innerHTML = host.innerHTML.replace(/$/, '');
  // The app renderer is called by the caller after active is set.
  window.dispatchEvent(new CustomEvent('aj-iptv-player-open'));
  setTimeout(() => {
    const video = document.querySelector('#iptvVideo');
    if (!video) return;
    if (/\.m3u8($|[?#])/i.test(channel.url)) {
      if (Hls.isSupported()) {
        state.hls = new Hls({ enableWorker: true });
        state.hls.loadSource(channel.url);
        state.hls.attachMedia(video);
        state.hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) notice('The IPTV stream failed. Check the URL, provider access and network.');
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = channel.url;
      } else {
        notice('HLS playback is not supported on this device.');
      }
    } else {
      video.src = channel.url;
    }
    video.play().catch(() => notice('Tap Play in the video controls to start this channel.'));
  }, 50);
}

export function bindIptv(notice, rerender) {
  document.querySelector('#iptvLoadUrl')?.addEventListener('click', async () => {
    const url = safeUrl(document.querySelector('#iptvUrl')?.value);
    if (!url) return notice('Enter a valid http or https playlist URL.');
    state.error = '';
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const channels = parseM3U(await response.text());
      if (!channels.length) throw new Error('No valid channels found in this playlist.');
      state.channels = channels;
      state.category = 'All';
      state.search = '';
      state.sourceName = new URL(url).hostname;
      rerender();
    } catch (error) {
      state.error = 'Could not load playlist URL. The provider may block browser access (CORS). Try downloading the M3U file and uploading it instead.';
      rerender();
    }
  });

  document.querySelector('#iptvFile')?.addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const channels = parseM3U(await file.text());
      if (!channels.length) throw new Error('No valid channels found.');
      state.channels = channels;
      state.category = 'All';
      state.search = '';
      state.sourceName = file.name;
      state.error = '';
      rerender();
    } catch (error) {
      state.error = error.message || 'Could not read this playlist file.';
      rerender();
    }
  });

  document.querySelector('#xtreamConnect')?.addEventListener('click', async () => {
    const hostInput = document.querySelector('#xtreamHost')?.value?.trim().replace(/\/+$/, '');
    const username = document.querySelector('#xtreamUser')?.value?.trim();
    const password = document.querySelector('#xtreamPass')?.value;
    const host = safeUrl(hostInput);
    if (!host || !username || !password) return notice('Enter the server URL, username and password.');
    state.error = '';
    try {
      const endpoint = new URL('/player_api.php', host);
      endpoint.search = new URLSearchParams({ username, password }).toString();
      const response = await fetch(endpoint);
      if (!response.ok) throw new Error('Provider request failed');
      const auth = await response.json();
      if (!auth?.user_info || Number(auth.user_info.auth) !== 1) throw new Error('Login was rejected by the provider.');
      const categoriesUrl = new URL('/player_api.php', host);
      categoriesUrl.search = new URLSearchParams({ username, password, action: 'get_live_categories' }).toString();
      const streamsUrl = new URL('/player_api.php', host);
      streamsUrl.search = new URLSearchParams({ username, password, action: 'get_live_streams' }).toString();
      const [catResponse, streamResponse] = await Promise.all([fetch(categoriesUrl), fetch(streamsUrl)]);
      if (!catResponse.ok || !streamResponse.ok) throw new Error('Could not retrieve live channels.');
      const [categories, streams] = await Promise.all([catResponse.json(), streamResponse.json()]);
      const names = new Map((Array.isArray(categories) ? categories : []).map(c => [String(c.category_id), c.category_name]));
      state.channels = (Array.isArray(streams) ? streams : []).map(s => {
        const id = String(s.stream_id);
        return {
          id,
          name: s.name || 'Channel ' + id,
          logo: safeUrl(s.stream_icon),
          group: names.get(String(s.category_id)) || 'Other',
          url: new URL(`/live/${encodeURIComponent(username)}/${encodeURIComponent(password)}/${encodeURIComponent(id)}.m3u8`, host).href
        };
      });
      if (!state.channels.length) throw new Error('The provider returned no live channels.');
      state.category = 'All';
      state.search = '';
      state.sourceName = 'Xtream service';
      rerender();
    } catch (error) {
      state.error = error.message || 'Could not connect. Your provider may block browser requests (CORS).';
      rerender();
    }
  });

  document.querySelector('#iptvSearch')?.addEventListener('input', event => {
    state.search = event.target.value;
    const pos = event.target.selectionStart;
    rerender();
    const input = document.querySelector('#iptvSearch');
    input?.focus();
    input?.setSelectionRange(pos, pos);
  });
  document.querySelector('#iptvCategory')?.addEventListener('change', event => {
    state.category = event.target.value;
    rerender();
  });
  document.querySelector('#iptvClear')?.addEventListener('click', () => {
    stopPlayer();
    state.channels = [];
    state.category = 'All';
    state.search = '';
    state.sourceName = '';
    state.error = '';
    rerender();
  });
  document.querySelectorAll('[data-iptv-fav]').forEach(button => button.addEventListener('click', () => {
    const id = button.dataset.iptvFav;
    state.favorites.has(id) ? state.favorites.delete(id) : state.favorites.add(id);
    localStorage.setItem('aj-iptv-favs', JSON.stringify([...state.favorites]));
    rerender();
  }));
  document.querySelectorAll('[data-iptv-play]').forEach(button => button.addEventListener('click', () => {
    const channel = state.channels.find(c => c.id === button.dataset.iptvPlay);
    if (!channel) return;
    state.active = channel;
    rerender();
    const video = document.querySelector('#iptvVideo');
    if (!video) return;
    if (/\.m3u8($|[?#])/i.test(channel.url)) {
      if (Hls.isSupported()) {
        state.hls = new Hls({ enableWorker: true });
        state.hls.loadSource(channel.url);
        state.hls.attachMedia(video);
        state.hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) notice('The IPTV stream failed. Check provider access and network.');
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) video.src = channel.url;
      else notice('HLS playback is not supported on this device.');
    } else video.src = channel.url;
    video.play().catch(() => notice('Tap Play to start the channel.'));
  }));
  document.querySelector('#iptvClose')?.addEventListener('click', () => { stopPlayer(); rerender(); });
  document.querySelector('#iptvBackdrop')?.addEventListener('click', () => { stopPlayer(); rerender(); });
}

export function closeIptv() { stopPlayer(); }

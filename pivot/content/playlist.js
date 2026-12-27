// Pivot — playlist tools: search inside a playlist, sort it, find duplicates, load
// every track. Nothing here edits the playlist itself: filtering hides rows and
// sorting only changes the order they are drawn in.
(() => {
  'use strict';
  const PV = globalThis.PV;
  const { el } = PV;

  const SORTS = {
    default: null,
    'title a–z': (a, b) => a.title.localeCompare(b.title),
    'artist a–z': (a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title),
    'album a–z': (a, b) => a.album.localeCompare(b.album) || a.i - b.i,
    'shortest first': (a, b) => a.dur - b.dur,
    'longest first': (a, b) => b.dur - a.dur,
    reversed: (a, b) => b.i - a.i,
  };

  let shelf = null;
  let bar = null;
  let refs = {};
  let state = { q: '', sort: 'default', dupes: false };
  let observer = null;
  let timer = 0;
  let loadingAll = false;
  let lastUrl = '';
  let signature = '';

  const contents = () => (shelf ? shelf.querySelector('#contents') : null);
  const rowsOf = () => {
    const c = contents();
    return c ? [...c.children].filter((n) => n.localName === 'ytmusic-responsive-list-item-renderer') : [];
  };
  const text = (node) => (node ? node.textContent.trim() : '');
  const parseDur = (s) => (/^\d+(:\d+)+$/.test(s) ? s.split(':').reduce((a, p) => a * 60 + parseInt(p, 10), 0) : 0);
  // "Song (Remastered 2011)" and "Song" by the same lead artist count as the same track.
  const norm = (s) =>
    s
      .toLowerCase()
      .replace(/\s*[([][^)\]]*(remaster|version|edit|mix|live|feat|ft\.|explicit|mono|stereo)[^)\]]*[)\]]/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();

  const read = (row, i) => {
    const cols = [...row.querySelectorAll('.secondary-flex-columns .flex-column')].map(text);
    const durEl = row.querySelector('.fixed-columns yt-formatted-string.fixed-column');
    const title = text(row.querySelector('.title'));
    const artist = cols[0] || '';
    return { row, i, title, artist, album: cols[1] || '', dur: parseDur(text(durEl)), hay: `${title} ${cols.join(' ')}`.toLowerCase() };
  };

  const clearRows = () => {
    for (const row of rowsOf()) {
      row.classList.remove('pv-pl-hide', 'pv-pl-dupe');
      row.style.order = '';
    }
    const c = contents();
    if (c) c.classList.remove('pv-pl-sorted');
  };

  const apply = () => {
    if (!shelf || !bar) return;
    const c = contents();
    if (!c) return;
    const items = rowsOf().map(read);
    signature = `${items.length}|${items[0] ? items[0].title : ''}|${items.length ? items[items.length - 1].title : ''}`;

    const counts = new Map();
    for (const it of items) {
      it.key = `${norm(it.title)}|${norm(it.artist.split(/[,&]/)[0])}`;
      counts.set(it.key, (counts.get(it.key) || 0) + 1);
    }
    const dupeTotal = items.filter((it) => counts.get(it.key) > 1).length;

    const tokens = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    let seconds = 0;
    for (const it of items) {
      const isDupe = counts.get(it.key) > 1;
      const match = tokens.every((t) => it.hay.includes(t));
      const hide = !match || (state.dupes && !isDupe);
      it.row.classList.toggle('pv-pl-hide', hide);
      it.row.classList.toggle('pv-pl-dupe', state.dupes && isDupe);
      if (!hide) {
        shown++;
        seconds += it.dur;
      }
    }

    const cmp = SORTS[state.sort];
    // In duplicates view, keep copies of the same track next to each other.
    const order = state.dupes && !cmp ? (a, b) => a.key.localeCompare(b.key) || a.i - b.i : cmp;
    c.classList.toggle('pv-pl-sorted', !!order);
    if (order) {
      items
        .slice()
        .sort(order)
        .forEach((it, rank) => {
          it.row.style.order = String(rank);
        });
      for (const other of c.children) {
        if (other.localName !== 'ytmusic-responsive-list-item-renderer') other.style.order = '1000000';
      }
    } else {
      for (const it of items) it.row.style.order = '';
    }

    const more = !!shelf.querySelector('ytmusic-continuation-item-renderer');
    refs.dupes.textContent = `duplicates · ${dupeTotal}`;
    refs.dupes.classList.toggle('pv-on', state.dupes);
    refs.dupes.disabled = !dupeTotal && !state.dupes;
    refs.load.hidden = !more && !loadingAll;
    refs.load.textContent = loadingAll ? 'stop loading' : 'load all';
    const count = shown === items.length ? `${items.length} songs` : `${shown} of ${items.length} songs`;
    refs.info.textContent = `${count}${seconds ? ' · ' + PV.fmtDuration(seconds * 1000) : ''}${more ? ' · more to load' : ''}`;
  };

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => PV.safe('playlist.apply', apply), 180);
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Playlists load 100 songs at a time as you scroll; this does the scrolling for you.
  const loadAll = async () => {
    if (loadingAll) {
      loadingAll = false;
      return;
    }
    loadingAll = true;
    const startY = scrollY;
    let stalls = 0;
    apply();
    while (loadingAll && stalls < 8 && shelf && shelf.isConnected) {
      const cont = shelf.querySelector('ytmusic-continuation-item-renderer');
      if (!cont) break;
      const before = rowsOf().length;
      cont.scrollIntoView({ block: 'center' });
      await sleep(900);
      stalls = rowsOf().length === before ? stalls + 1 : 0;
    }
    loadingAll = false;
    scrollTo(0, startY);
    apply();
  };

  const build = () => {
    refs.search = el('input', {
      class: 'pv-pl-search',
      type: 'search',
      placeholder: 'search in this playlist',
      'aria-label': 'Search in this playlist',
      oninput: (e) => {
        state.q = e.target.value;
        schedule();
      },
      // keep YouTube Music's single-key shortcuts from firing while typing
      onkeydown: (e) => e.stopPropagation(),
      onkeyup: (e) => e.stopPropagation(),
      onkeypress: (e) => e.stopPropagation(),
    });
    refs.sort = el(
      'select',
      {
        class: 'pv-pl-select',
        'aria-label': 'Sort',
        onchange: (e) => {
          state.sort = e.target.value;
          apply();
        },
      },
      Object.keys(SORTS).map((name) => el('option', { value: name, text: name === 'default' ? 'playlist order' : name }))
    );
    refs.dupes = el('button', {
      class: 'pv-pl-btn',
      type: 'button',
      text: 'duplicates',
      onclick: () => {
        state.dupes = !state.dupes;
        apply();
      },
    });
    refs.load = el('button', { class: 'pv-pl-btn', type: 'button', text: 'load all', onclick: () => PV.safe('playlist.loadAll', loadAll) });
    refs.info = el('span', { class: 'pv-pl-info', 'aria-live': 'polite' });
    return el('div', { class: 'pv-pl pv-ui', role: 'search' }, refs.search, refs.sort, refs.dupes, refs.load, refs.info);
  };

  const reset = () => {
    state = { q: '', sort: 'default', dupes: false };
    loadingAll = false;
    if (bar) {
      refs.search.value = '';
      refs.sort.value = 'default';
    }
    clearRows();
  };

  const mount = () => {
    const found = document.querySelector('ytmusic-browse-response ytmusic-playlist-shelf-renderer');
    const c = found ? found.querySelector('#contents') : null;
    if (!found || !c) return;
    if (found !== shelf || !bar || !bar.isConnected) {
      shelf = found;
      if (bar) bar.remove();
      bar = build();
      c.parentElement.insertBefore(bar, c);
      if (observer) observer.disconnect();
      observer = new MutationObserver(schedule);
      observer.observe(c, { childList: true });
      apply();
    }
  };

  const tick = () => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      reset();
      schedule();
    }
    mount();
    if (!shelf || !bar) return;
    // Rows are recycled when YouTube Music re-sorts or swaps data: catch that too.
    const rows = rowsOf();
    const first = rows[0] ? text(rows[0].querySelector('.title')) : '';
    const last = rows.length ? text(rows[rows.length - 1].querySelector('.title')) : '';
    if (`${rows.length}|${first}|${last}` !== signature) schedule();
  };

  PV.playlist = {
    start() {
      lastUrl = location.href;
      setInterval(() => PV.safe('playlist.tick', tick), 1200);
      PV.safe('playlist.tick', tick);
    },
  };
})();

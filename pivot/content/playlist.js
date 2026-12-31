// Pivot — playlist tools: search inside a playlist, sort it, find duplicates, load
// every track. Filtering hides rows and sorting only changes the order they are drawn
// in; neither edits the playlist. The one thing that does is "remove copies", which
// the user has to press twice, and which goes through YouTube Music's own menu.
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
  let copies = []; // rows that repeat an earlier row exactly, and are showing
  let hold = null; // the remove button is being held down: { start, raf }
  let job = null; // a removal in progress: { done, total, stop }
  let note = ''; // a short result line, shown for a few seconds
  let noteTimer = 0;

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
      row.classList.remove('pv-pl-hide', 'pv-pl-dupe', 'pv-pl-copy');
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

    // Exact copies are a narrower thing than duplicates: the same title as written, the
    // same lead artist and the same length to within two seconds. The first one in the
    // playlist is the original; the later ones are what "remove copies" takes out. A
    // remaster or a live take is a duplicate above but never a copy here.
    const originals = new Map();
    for (const it of items) {
      const exact = `${it.title.toLowerCase().replace(/\s+/g, ' ')}|${it.artist.split(/[,&]/)[0].trim().toLowerCase()}`;
      const lengths = originals.get(exact) || [];
      it.copy = lengths.some((d) => Math.abs(d - it.dur) <= 2);
      if (!it.copy) {
        lengths.push(it.dur);
        originals.set(exact, lengths);
      }
    }

    const tokens = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    let seconds = 0;
    copies = [];
    for (const it of items) {
      const isDupe = counts.get(it.key) > 1;
      const match = tokens.every((t) => it.hay.includes(t));
      const hide = !match || (state.dupes && !isDupe);
      it.row.classList.toggle('pv-pl-hide', hide);
      it.row.classList.toggle('pv-pl-dupe', state.dupes && isDupe);
      it.row.classList.toggle('pv-pl-copy', state.dupes && it.copy);
      if (!hide) {
        shown++;
        seconds += it.dur;
        // only what is on screen can be removed: what you see is what goes
        if (state.dupes && it.copy) copies.push(it.row);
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
    refs.load.textContent = loadingAll ? `stop · ${items.length} loaded` : 'load all';
    refs.remove.hidden = !job && !(state.dupes && copies.length);
    // the label stays the same while it is held, so the button does not change size under the pointer
    refs.remove.textContent = job ? `stop · ${job.done} of ${job.total} removed` : `hold to remove copies · ${copies.length}`;
    const count = shown === items.length ? `${items.length} songs` : `${shown} of ${items.length} songs`;
    const summary = `${count}${seconds ? ' · ' + PV.fmtDuration(seconds * 1000) : ''}${more ? ' · more to load' : ''}`;
    refs.info.textContent = note ? `${note} · ${summary}` : summary;
  };

  const say = (text) => {
    note = text;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => {
      note = '';
      PV.safe('playlist.apply', apply);
    }, 7000);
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

  // Removing a row is done by the page bridge, in the page's own world, through the
  // row's own menu. This marks the row, asks, and waits for the answer.
  const askToRemove = (row) =>
    new Promise((resolve) => {
      const token = `pv${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      let guard = 0;
      const finish = (result) => {
        document.removeEventListener('pv:remove-row-done', heard);
        clearTimeout(guard);
        row.removeAttribute('data-pv-remove');
        resolve(result);
      };
      const heard = (e) => {
        const [t, result] = String(e.detail).split('|');
        if (t === token) finish(result);
      };
      guard = setTimeout(() => finish('timeout'), 12000);
      row.setAttribute('data-pv-remove', token);
      document.addEventListener('pv:remove-row-done', heard);
      document.dispatchEvent(new CustomEvent('pv:remove-row', { detail: token }));
    });

  // Takes the copies out one at a time, the first of each track staying where it is.
  const removeCopies = async () => {
    if (job) return;
    if (!document.documentElement.dataset.pvBridge) {
      say('could not reach the page, reload and try again');
      apply();
      return;
    }
    const mine = shelf;
    const startY = scrollY;
    const failed = new WeakSet();
    let stuck = 0;
    let blocked = '';
    job = { done: 0, total: copies.length, stop: false };
    apply();
    while (!job.stop && shelf === mine && mine.isConnected) {
      const row = copies.find((r) => !failed.has(r));
      if (!row) break;
      row.scrollIntoView({ block: 'center' });
      const result = await askToRemove(row);
      if (result === 'removed') {
        job.done++;
      } else if (result === 'not-editable') {
        blocked = 'this playlist cannot be edited from your account';
        break;
      } else {
        failed.add(row);
        stuck++;
      }
      await sleep(350);
      apply();
    }
    const done = job.done;
    job = null;
    scrollTo(0, startY);
    const removed = done ? `removed ${done} ${done === 1 ? 'copy' : 'copies'}` : 'nothing was removed';
    say(blocked || (stuck ? `${removed} · ${stuck} would not go` : removed));
    apply();
  };

  // The button that removes has to be held, not clicked: the fill runs across it while
  // the pointer (or Space / Enter) is down, and letting go early takes it back. Nothing
  // is removed by a stray click.
  const HOLD_MS = 1200;
  const startHold = () => {
    if (job || hold || !copies.length) return;
    hold = { start: performance.now(), raf: 0 };
    refs.remove.classList.add('pv-holding');
    const step = (now) => {
      if (!hold) return;
      const p = Math.min(1, (now - hold.start) / HOLD_MS);
      refs.remove.style.setProperty('--pv-hold', p.toFixed(3));
      if (p >= 1) endHold(true);
      else hold.raf = requestAnimationFrame(step);
    };
    hold.raf = requestAnimationFrame(step);
    apply();
  };
  const endHold = (completed) => {
    if (!hold) return;
    cancelAnimationFrame(hold.raf);
    const held = performance.now() - hold.start;
    hold = null;
    refs.remove.classList.remove('pv-holding');
    refs.remove.style.setProperty('--pv-hold', '0');
    if (completed) PV.safe('playlist.remove', removeCopies);
    else if (held < 300) say('hold the button down to remove');
    apply();
  };
  const onRemoveDown = (e) => {
    if (e.type === 'keydown') {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
    } else if (e.button !== 0 || e.isPrimary === false) {
      return;
    }
    if (job) job.stop = true;
    else startHold();
  };
  const onRemoveUp = (e) => {
    if (e.type === 'keyup') {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      e.stopPropagation();
    }
    endHold(false);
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
    refs.remove = el('button', {
      class: 'pv-pl-btn pv-pl-remove',
      type: 'button',
      hidden: true,
      title: 'Hold to remove repeated copies of a track (same title, artist and length) from this playlist and keeps the first of each. Remasters, live versions and other variants are left alone.',
      text: 'remove copies',
      onpointerdown: (e) => PV.safe('playlist.hold', () => onRemoveDown(e)),
      onpointerup: (e) => PV.safe('playlist.hold', () => onRemoveUp(e)),
      onpointerleave: (e) => PV.safe('playlist.hold', () => onRemoveUp(e)),
      onpointercancel: (e) => PV.safe('playlist.hold', () => onRemoveUp(e)),
      onkeydown: (e) => PV.safe('playlist.hold', () => onRemoveDown(e)),
      onkeyup: (e) => PV.safe('playlist.hold', () => onRemoveUp(e)),
      onblur: () => PV.safe('playlist.hold', () => endHold(false)),
    });
    refs.load = el('button', { class: 'pv-pl-btn', type: 'button', text: 'load all', onclick: () => PV.safe('playlist.loadAll', loadAll) });
    refs.info = el('span', { class: 'pv-pl-info', 'aria-live': 'polite' });
    return el('div', { class: 'pv-pl pv-ui', role: 'search' }, refs.search, refs.sort, refs.dupes, refs.remove, refs.load, refs.info);
  };

  const reset = () => {
    state = { q: '', sort: 'default', dupes: false };
    loadingAll = false;
    if (job) job.stop = true;
    if (hold) {
      cancelAnimationFrame(hold.raf);
      hold = null;
    }
    note = '';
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

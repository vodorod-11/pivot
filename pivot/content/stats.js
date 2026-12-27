// Pivot — listening stats. Everything is kept in the browser's local extension
// storage and never leaves this machine.
(() => {
  'use strict';
  const PV = globalThis.PV;
  const KEY = 'pv_stats';
  const HISTORY_MAX = 300;
  const TRACKS_MAX = 1500;
  const PLAY_AFTER_MS = 30000; // a track counts as played after 30 s of listening

  let data = { tracks: {}, history: [], days: {}, totalMs: 0 };
  let dirty = false;
  let lastTick = 0;
  let current = null; // { key, ms, counted }

  const today = () => {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  const save = () => {
    if (!dirty) return;
    dirty = false;
    PV.store.set(KEY, data);
  };

  const trim = () => {
    const keys = Object.keys(data.tracks);
    if (keys.length <= TRACKS_MAX) return;
    keys
      .sort((a, b) => data.tracks[a].last - data.tracks[b].last)
      .slice(0, keys.length - TRACKS_MAX)
      .forEach((k) => delete data.tracks[k]);
    const days = Object.keys(data.days).sort();
    days.slice(0, Math.max(0, days.length - 400)).forEach((d) => delete data.days[d]);
  };

  const onTime = (video) => {
    const now = performance.now();
    const delta = now - lastTick;
    lastTick = now;
    if (!PV.settings.stats || video.paused || !PV.track) return;
    if (delta <= 0 || delta > 2000) return; // skip gaps: seeks, stalls, sleeping tab
    const t = PV.track;
    if (!current || current.key !== t.key) current = { key: t.key, ms: 0, counted: false };
    current.ms += delta;
    data.totalMs += delta;
    const day = today();
    data.days[day] = (data.days[day] || 0) + delta;
    const rec = (data.tracks[t.key] = data.tracks[t.key] || { title: t.title, artist: t.artist, art: t.art, plays: 0, ms: 0, last: 0 });
    rec.ms += delta;
    rec.last = Date.now();
    if (t.art) rec.art = t.art;
    if (!current.counted && current.ms >= PLAY_AFTER_MS) {
      current.counted = true;
      rec.plays += 1;
      data.history.unshift({ at: Date.now(), title: t.title, artist: t.artist, art: t.art });
      if (data.history.length > HISTORY_MAX) data.history.length = HISTORY_MAX;
      trim();
      PV.emit('stats');
    }
    dirty = true;
  };

  const top = (list, n) => list.sort((a, b) => b.ms - a.ms).slice(0, n);

  PV.stats = {
    async start() {
      const saved = await PV.store.get(KEY, null);
      if (saved && saved.tracks) data = { tracks: {}, history: [], days: {}, totalMs: 0, ...saved };
      PV.on('video:timeupdate', (v) => PV.safe('stats.time', () => onTime(v)));
      PV.on('track', () => {
        current = null;
      });
      setInterval(save, 15000);
      document.addEventListener('visibilitychange', save);
      addEventListener('pagehide', save);
    },
    summary() {
      const tracks = Object.values(data.tracks);
      const artists = {};
      for (const t of tracks) {
        const name = (t.artist || 'unknown artist').split(',')[0].trim();
        const a = (artists[name] = artists[name] || { name, ms: 0, plays: 0, art: t.art });
        a.ms += t.ms;
        a.plays += t.plays;
      }
      const days = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000);
        const pad = (n) => String(n).padStart(2, '0');
        const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        days.push({ label: d.toLocaleDateString(undefined, { weekday: 'short' }).toLowerCase(), ms: data.days[key] || 0 });
      }
      return {
        totalMs: data.totalMs,
        todayMs: data.days[today()] || 0,
        plays: tracks.reduce((n, t) => n + t.plays, 0),
        trackCount: tracks.length,
        topTracks: top(tracks.slice(), 8),
        topArtists: top(Object.values(artists), 8),
        history: data.history.slice(0, 40),
        days,
      };
    },
    recentArt(n = 24) {
      const seen = new Set();
      const out = [];
      for (const h of data.history) {
        if (h.art && !seen.has(h.art)) {
          seen.add(h.art);
          out.push(h.art);
          if (out.length >= n) break;
        }
      }
      return out;
    },
    async clear() {
      data = { tracks: {}, history: [], days: {}, totalMs: 0 };
      current = null;
      await PV.store.set(KEY, data);
      PV.emit('stats');
    },
  };
})();

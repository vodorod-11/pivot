// Pivot — core: settings storage, a tiny event bus, DOM helpers and track detection.
(() => {
  'use strict';
  const PV = globalThis.PV;
  const hasExt = typeof chrome !== 'undefined' && !!(chrome.storage && chrome.storage.local);
  const SETTINGS_KEY = 'pv_settings';

  // ── event bus ──────────────────────────────────────────────
  const listeners = {};
  PV.on = (name, fn) => {
    (listeners[name] = listeners[name] || []).push(fn);
  };
  PV.emit = (name, data) => {
    (listeners[name] || []).forEach((fn) => {
      try {
        fn(data);
      } catch (e) {
        PV.fail(name, e);
      }
    });
  };
  // Errors land on <html data-pv-error> so they can be seen without opening DevTools.
  PV.fail = (where, e) => {
    const msg = `${where}: ${(e && e.message) || e}`;
    console.warn('[Pivot]', msg, e);
    document.documentElement.dataset.pvError = msg;
  };
  PV.safe = (where, fn) => {
    try {
      return fn();
    } catch (e) {
      PV.fail(where, e);
    }
  };

  // ── storage ────────────────────────────────────────────────
  PV.store = {
    async get(key, fallback) {
      if (hasExt) {
        const out = await chrome.storage.local.get(key);
        return out[key] === undefined ? fallback : out[key];
      }
      try {
        const raw = localStorage.getItem('pv:' + key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) {
        return fallback;
      }
    },
    async set(key, value) {
      if (hasExt) return chrome.storage.local.set({ [key]: value });
      localStorage.setItem('pv:' + key, JSON.stringify(value));
    },
  };

  const mirror = () => {
    try {
      localStorage.setItem(PV.MIRROR_KEY, JSON.stringify(PV.settings));
    } catch (e) {
      /* the mirror only avoids a flash on load */
    }
  };

  PV.set = (patch) => {
    PV.settings = { ...PV.settings, ...patch };
    PV.applyRoot(PV.settings);
    mirror();
    PV.store.set(SETTINGS_KEY, PV.settings);
    PV.emit('settings', patch);
  };

  PV.loadSettings = async () => {
    const saved = await PV.store.get(SETTINGS_KEY, null);
    if (saved) {
      if (saved.accent === 'zune') saved.accent = 'magenta'; // renamed
      PV.settings = { ...PV.DEFAULTS, ...saved };
      PV.applyRoot(PV.settings);
      mirror();
    } else {
      PV.store.set(SETTINGS_KEY, PV.settings);
    }
    if (hasExt) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !changes[SETTINGS_KEY]) return;
        const next = { ...PV.DEFAULTS, ...(changes[SETTINGS_KEY].newValue || {}) };
        const patch = {};
        for (const k of Object.keys(next)) {
          if (JSON.stringify(next[k]) !== JSON.stringify(PV.settings[k])) patch[k] = next[k];
        }
        if (!Object.keys(patch).length) return;
        PV.settings = next;
        PV.applyRoot(next);
        mirror();
        PV.emit('settings', patch);
      });
    }
  };

  // ── DOM helpers ────────────────────────────────────────────
  PV.el = (tag, attrs, ...kids) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v === null || v === undefined) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return node;
  };
  PV.svg = (path, size = 20) => {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('width', size);
    s.setAttribute('height', size);
    s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', path);
    p.setAttribute('fill', 'currentColor');
    s.append(p);
    return s;
  };
  // ── bar graphics ───────────────────────────────────────────
  // Sliders are drawn as rows of small rounded bars: an audio-waveform shape for the
  // progress bar, rising level bars for volume and option sliders.
  //
  // A row of bars as one SVG path. levels: array of 0..1, one per bar.
  PV.barSvg = ({ levels, pitch = 5, barWidth = 3, height = 18, paint }) => {
    const ns = 'http://www.w3.org/2000/svg';
    const width = levels.length * pitch;
    const mid = height / 2;
    let d = '';
    levels.forEach((level, i) => {
      const x = (i * pitch + pitch / 2).toFixed(1);
      const half = Math.max(0, (Math.max(barWidth, level * height) - barWidth) / 2);
      d += `M${x} ${(mid - half).toFixed(1)}V${(mid + half + 0.01).toFixed(2)}`;
    });
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('width', width);
    s.setAttribute('height', height);
    s.setAttribute('viewBox', `0 0 ${width} ${height}`);
    s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke-width', barWidth);
    p.setAttribute('stroke-linecap', 'round');
    if (paint) p.setAttribute('stroke', paint);
    s.append(p);
    return s;
  };
  // Waveform-like levels, the same every time for the same seed (the track).
  PV.waveform = (seed, n) => {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
    const rnd = () => (h = (Math.imul(h, 1664525) + 1013904223) >>> 0) / 4294967296;
    const table = (step) => Array.from({ length: Math.ceil(n / step) + 2 }, rnd);
    const coarse = table(16);
    const mid = table(5);
    const at = (arr, t) => {
      const i = Math.floor(t);
      const f = t - i;
      return arr[i] + (arr[i + 1] - arr[i]) * (f * f * (3 - 2 * f));
    };
    return Array.from({ length: n }, (_, i) => {
      const v = 0.5 * at(coarse, i / 16) + 0.32 * at(mid, i / 5) + 0.18 * rnd();
      const edge = Math.min(1, (i + 1) / 8, (n - i) / 8); // quiet intro and outro
      return Math.max(0.14, Math.min(1, Math.pow(v, 1.6) * 1.75) * (0.35 + 0.65 * edge));
    });
  };
  // Rising levels, for volume and other "how much" sliders.
  PV.ramp = (n) => Array.from({ length: n }, (_, i) => 0.22 + 0.78 * Math.pow(n > 1 ? i / (n - 1) : 1, 1.15));

  PV.ICONS = {
    prev: 'M19 6.2v11.6a1 1 0 0 1-1.55.83L9 13.1V18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v4.9l8.45-5.53A1 1 0 0 1 19 6.2Z',
    next: 'M5 6.2v11.6a1 1 0 0 0 1.55.83L15 13.1V18a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-1a1 1 0 0 0-1 1v4.9L6.55 5.37A1 1 0 0 0 5 6.2Z',
    play: 'M8 5.14v13.72a1 1 0 0 0 1.52.86l11.1-6.86a1 1 0 0 0 0-1.72L9.52 4.28A1 1 0 0 0 8 5.14Z',
    pause: 'M7 4.5h2.5A1.5 1.5 0 0 1 11 6v12a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 18V6A1.5 1.5 0 0 1 7 4.5Zm7.5 0H17A1.5 1.5 0 0 1 18.5 6v12a1.5 1.5 0 0 1-1.5 1.5h-2.5A1.5 1.5 0 0 1 13 18V6a1.5 1.5 0 0 1 1.5-1.5Z',
    close: 'M5.3 4 4 5.3 10.7 12 4 18.7 5.3 20 12 13.3 18.7 20 20 18.7 13.3 12 20 5.3 18.7 4 12 10.7z',
    stage: 'M3 4h18v12H3zM5 6v8h14V6zM8 18h8v2H8z',
    mini: 'M3 5h18v14H3zM5 7v10h14V7zM12 12h6v4h-6z',
    heart: 'M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55l-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z',
    heartOn: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
    volume: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
    muted: 'M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z',
  };
  PV.fmtTime = (sec) => {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const s = Math.floor(sec % 60);
    const m = Math.floor(sec / 60) % 60;
    const h = Math.floor(sec / 3600);
    const pad = (n) => String(n).padStart(2, '0');
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  };
  PV.fmtDuration = (ms) => {
    const min = Math.round(ms / 60000);
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    return `${h} h ${min % 60} min`;
  };
  PV.hiRes = (url, px = 1200) => {
    if (!url) return url;
    if (/googleusercontent\.com|ggpht\.com/.test(url) && /=[ws]\d+/.test(url)) {
      return url.replace(/=[ws]\d+.*$/, `=w${px}-h${px}-l90-rj`);
    }
    return url;
  };

  // ── player access ──────────────────────────────────────────
  PV.video = () => document.querySelector('#movie_player video') || document.querySelector('video');
  // ── the two player bars ────────────────────────────────────
  // YouTube Music ships two player bars: the long-standing <ytmusic-player-bar>, and a
  // newer <ytmusic-miniplayer> it is rolling out (seen first in Firefox). Everything
  // that reads or drives the bar goes through this section, so the rest of Pivot does
  // not care which one is on the page.
  const OLD = 'ytmusic-player-bar';
  const NEW = 'ytmusic-miniplayer';
  PV.barKind = () => (document.querySelector(OLD) ? 'classic' : document.querySelector(NEW) ? 'new' : null);
  // position and length of the current track in whole seconds, as the bar shows them
  const barClock = () => {
    const a = document.querySelector(`${OLD} #progress-bar`);
    if (a) return { val: parseFloat(a.getAttribute('value')), max: parseFloat(a.getAttribute('aria-valuemax')) };
    const b = document.querySelector(`${NEW} .ytMusicMiniPlayerProgressBar`);
    if (b) return { val: parseFloat(b.value), max: parseFloat(b.max) };
    return { val: NaN, max: NaN };
  };
  // ── the track clock ────────────────────────────────────────
  // The media element is not a reliable clock: YouTube Music can stitch consecutive
  // songs into one continuous stream, so its currentTime and duration run across
  // tracks. The player's own progress bar always holds the per-track position and
  // length (in whole seconds). This combines the two: the bar says where we are, the
  // media element supplies the fraction of a second in between.
  let clockOffset = 0;
  let clockPrimed = false;
  PV.time = () => {
    const v = PV.video();
    const vt = v ? v.currentTime : 0;
    const { val, max } = barClock();
    if (!isFinite(max) || max <= 0 || !isFinite(val)) {
      return { pos: vt, dur: v && isFinite(v.duration) ? v.duration : 0 };
    }
    const raw = vt - val; // stream time minus track time, give or take the bar's one-second steps
    if (Math.abs(raw) < 1.5) {
      clockOffset = 0; // not stitched: the media element is exact
      clockPrimed = true;
    } else if (!clockPrimed || Math.abs(raw - clockOffset) > 2.5) {
      clockOffset = raw; // new track in a stitched stream
      clockPrimed = true;
    } else if (raw < clockOffset) {
      clockOffset = raw; // the bar shows floor(seconds), so the smallest gap seen is the true offset
    }
    let pos = vt - clockOffset;
    if (pos < val - 0.3 || pos > val + 1.3) pos = val; // never stray from what the bar shows
    return { pos: Math.max(0, Math.min(max, pos)), dur: max };
  };

  // clicks the control in whichever bar is on the page
  const clickBar = (oldSel, newSel) => {
    const b = document.querySelector(`${OLD} ${oldSel}`) || document.querySelector(`${NEW} ${newSel}`);
    if (b) b.click();
  };
  const PLAY = ['#play-pause-button', '.ytmusicPlayerControlsPlayPauseButton button'];
  let newBarVolume = 100;
  PV.player = {
    prev: () => clickBar('.previous-button', '.ytmusicPlayerControlsPreviousButton button'),
    next: () => clickBar('.next-button', '.ytmusicPlayerControlsNextButton button'),
    toggle: () => clickBar(...PLAY),
    pause: () => {
      const v = PV.video();
      if (v && !v.paused) clickBar(...PLAY);
    },
    // sec is a position within the current track
    seek: (sec) => {
      if (!isFinite(sec)) return;
      const target = Math.max(0, sec);
      if (document.documentElement.dataset.pvBridge) {
        document.dispatchEvent(new CustomEvent('pv:seek', { detail: String(target) }));
        return;
      }
      const v = PV.video();
      if (v) v.currentTime = target + clockOffset;
    },
    // Volume is YouTube Music's own 0–100 slider value, set through the page bridge.
    volume: () => {
      const s = document.querySelector(`${OLD} #volume-slider`);
      let n = s ? parseFloat(s.getAttribute('value')) : NaN;
      if (!s) {
        // The new bar parks its slider at 0 while muted, so the last level seen while
        // unmuted is kept. (The media element's own volume is no guide: YouTube Music
        // scales it per track to even out loudness.)
        const input = document.querySelector(`${NEW} .ytMusicMiniPlayerVolumePopup input[type="range"]`);
        const v = PV.video();
        if (input && !(v && v.muted)) newBarVolume = parseFloat(input.value);
        n = input ? newBarVolume : NaN;
      }
      return Number.isFinite(n) ? n : 100;
    },
    setVolume: (n) => document.dispatchEvent(new CustomEvent('pv:set-volume', { detail: String(n) })),
    muted: () => {
      const v = PV.video();
      return !!(v && v.muted);
    },
    toggleMute: () => clickBar('.right-controls-buttons .volume', '.ytMusicMiniPlayerMuteButton button'),
    liked: () => {
      const r = document.querySelector(`${OLD} ytmusic-like-button-renderer`);
      if (r) return r.getAttribute('like-status') === 'LIKE';
      return !!document.querySelector(`${NEW} like-button-view-model button[aria-pressed="true"]`);
    },
    toggleLike: () => clickBar('ytmusic-like-button-renderer .like button', 'like-button-view-model button'),
  };

  // ── track detection ────────────────────────────────────────
  PV.track = null;
  // The new bar: title and cover from its own elements; artist and album from the
  // page's media-session metadata, which names them cleanly (the byline is one run of
  // text with nothing to tell an artist from an album).
  const readNewBar = () => {
    const bar = document.querySelector(NEW);
    if (!bar) return null;
    const titleEl = bar.querySelector('.ytmusicTrackInfoTitle');
    const title = titleEl ? titleEl.textContent.trim() : '';
    if (!title) return null;
    let artist = '';
    let album = '';
    const meta = navigator.mediaSession && navigator.mediaSession.metadata;
    if (meta && meta.title === title) {
      artist = meta.artist || '';
      album = meta.album || '';
    }
    if (!artist) {
      const by = bar.querySelector('.ytmusicTrackInfoByline');
      const parts = by ? by.textContent.split('•').map((s) => s.trim()).filter(Boolean) : [];
      artist = parts[0] || '';
      if (parts.length > 2 && !/^\d+$/.test(parts[1])) album = parts[1];
    }
    const img = bar.querySelector('img.ytmusicTrackInfoThumbnail');
    return {
      title,
      artist,
      album,
      art: (img && img.src) || '',
      duration: PV.time().dur,
      key: `${artist} — ${title}`.toLowerCase(),
    };
  };

  const readTrack = () => {
    // During an advert the new bar shows the advert's own title. It is not a track:
    // keep whatever was playing before, so adverts never reach lyrics, stats or alerts.
    if (document.querySelector('#movie_player.ad-showing')) return null;
    const bar = document.querySelector(OLD);
    if (!bar) return readNewBar();
    const titleEl = bar.querySelector('.content-info-wrapper .title');
    const title = titleEl ? titleEl.textContent.trim() : '';
    if (!title) return null;
    const by = bar.querySelector('.content-info-wrapper .byline') || bar.querySelector('.content-info-wrapper .subtitle');
    let artist = '';
    let album = '';
    if (by) {
      const links = [...by.querySelectorAll('a')];
      const href = (a) => a.getAttribute('href') || '';
      artist = links
        .filter((a) => /channel\/|browse\/UC/.test(href(a)))
        .map((a) => a.textContent.trim())
        .join(', ');
      const albumLink = links.find((a) => /browse\/MPRE/.test(href(a)));
      if (albumLink) album = albumLink.textContent.trim();
      if (!artist) {
        const parts = by.textContent.split('•').map((s) => s.trim()).filter(Boolean);
        artist = parts[0] || '';
        if (!album && parts.length > 2 && !/\d/.test(parts[1])) album = parts[1];
      }
    }
    const img = bar.querySelector('.thumbnail-image-wrapper img');
    const v = PV.video();
    return {
      title,
      artist,
      album,
      art: (img && img.src) || '',
      duration: PV.time().dur,
      key: `${artist} — ${title}`.toLowerCase(),
    };
  };

  const checkTrack = () => {
    const next = readTrack();
    if (!next) return;
    const prev = PV.track;
    if (!prev || prev.key !== next.key) {
      PV.track = next;
      PV.emit('track', next);
    } else if (prev.art !== next.art || prev.duration !== next.duration || prev.album !== next.album) {
      PV.track = next;
      PV.emit('trackmeta', next);
    }
  };

  let boundVideo = null;
  const bindVideo = () => {
    const v = PV.video();
    if (!v || v === boundVideo) return;
    boundVideo = v;
    for (const type of ['play', 'pause', 'timeupdate', 'durationchange', 'ended', 'ratechange', 'loadeddata', 'volumechange']) {
      v.addEventListener(type, () => PV.emit('video:' + type, v));
    }
    PV.emit('video', v);
  };

  PV.startCore = () => {
    const tick = () => {
      PV.safe('core.tick', () => {
        bindVideo();
        checkTrack();
      });
    };
    tick();
    setInterval(tick, 1000);
  };
})();

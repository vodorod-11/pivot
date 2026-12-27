// Pivot — "now playing" state. Builds one small description of what is playing, feeds
// it to the mini window, and (when the pill on other tabs is on) shares it through the
// extension's in-memory session storage. Commands from the pill come back the same way.
(() => {
  'use strict';
  const PV = globalThis.PV;
  const NOW = 'pv_now';
  const CMD = 'pv_cmd';
  const hasExt = typeof chrome !== 'undefined' && !!(chrome.storage && chrome.runtime && chrome.runtime.id);
  // Chromium shares through in-memory session storage. Firefox does not open that to
  // page scripts, so there the state goes through local storage instead, which the
  // background script empties when the browser starts.
  const AREA = hasExt && chrome.storage.session ? 'session' : 'local';
  const store = hasExt ? chrome.storage[AREA] : null;
  const canShare = !!store;

  let lyr = null; // synced lyrics of the current track
  let lyrKey = '';
  let line = '';
  let artData = null; // small JPEG of the cover, base64
  let artFor = '';
  let artImage = null; // the cover as a CORS-clean image, safe to paint on a canvas
  let last = null; // last state handed out
  let lastSent = 0;
  let shared = false;
  let woke = null;
  document.documentElement.dataset.pvShare = canShare ? 'ready' : 'unavailable';

  const accent = () => {
    const s = document.documentElement.style;
    return [s.getPropertyValue('--pv-a1').trim() || '#f10da2', s.getPropertyValue('--pv-a2').trim() || '#f58220'];
  };

  const build = () => {
    const t = PV.track;
    if (!t) return null;
    const v = PV.video();
    const [a1, a2] = accent();
    return {
      title: t.title,
      artist: t.artist,
      art: PV.hiRes(t.art, 600),
      artData: artFor === t.art ? artData : null,
      lyric: PV.settings.lyrics ? line : '',
      playing: !!v && !v.paused,
      pos: PV.time().pos,
      dur: PV.time().dur,
      at: Date.now(),
      rate: v ? v.playbackRate : 1,
      volume: PV.player.volume(),
      muted: PV.player.muted(),
      liked: PV.player.liked(),
      popout: PV.mini.isOpen, // the pill steps aside while the pop-out window is showing
      a1,
      a2,
    };
  };

  const wake = () => {
    if (!woke) {
      woke = new Promise((resolve) => {
        try {
          chrome.runtime.sendMessage({ type: 'pv:wake' }, () => {
            void chrome.runtime.lastError;
            resolve();
          });
        } catch (e) {
          resolve();
        }
      });
    }
    return woke;
  };

  const share = async (state) => {
    if (!canShare) return;
    try {
      if (PV.settings.island && state) {
        await wake();
        await store.set({ [NOW]: state });
        shared = true;
      } else if (shared) {
        shared = false;
        await store.remove(NOW);
      }
    } catch (e) {
      woke = null; // wake the background worker again on the next update
      document.documentElement.dataset.pvShare = String((e && e.message) || e);
    }
  };

  const publish = () => {
    last = build();
    lastSent = Date.now();
    PV.emit('now', last);
    share(last);
  };

  // A 96 px copy of the cover that can be drawn on any site without loading an image there.
  const makeArt = (url) => {
    if (!url || url === artFor) return;
    artFor = url;
    artData = null;
    artImage = null;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (artFor !== url) return;
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 96;
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        c.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 96, 96);
        artData = c.toDataURL('image/jpeg', 0.82).split(',')[1];
        artImage = img;
        publish();
      } catch (e) {
        artData = null; // image without CORS headers: the pill shows a plain tile
      }
    };
    img.src = PV.hiRes(url, 400);
  };

  const loadLyrics = async () => {
    const t = PV.track;
    // Only look lyrics up when something will show them.
    const wanted = PV.settings.lyrics && (PV.settings.island || PV.mini.isOpen);
    if (!t || !wanted) {
      lyr = null;
      line = '';
      return;
    }
    if (lyrKey === t.key) return;
    lyrKey = t.key;
    lyr = null;
    line = '';
    const found = await PV.lyrics.get(t);
    if (PV.track && PV.track.key === t.key) lyr = found;
  };

  const currentLine = (pos) => {
    if (!lyr || !lyr.synced.length) return '';
    const now = pos + 0.25;
    let text = '';
    for (const l of lyr.synced) {
      if (l.t <= now) text = l.text;
      else break;
    }
    return text;
  };

  const onTime = (v) => {
    if (!last) return publish();
    const { pos, dur } = PV.time();
    const nextLine = currentLine(pos);
    const expected = last.pos + (last.playing ? ((Date.now() - last.at) / 1000) * last.rate : 0);
    const jumped = Math.abs(pos - expected) > 1.2; // a seek
    const stale = Date.now() - lastSent > 15000;
    const changed =
      nextLine !== line ||
      PV.player.volume() !== last.volume ||
      PV.player.muted() !== last.muted ||
      PV.player.liked() !== last.liked ||
      Math.abs(dur - last.dur) > 0.5;
    line = nextLine;
    if (jumped || stale || changed) publish();
  };

  const exec = (cmd, value) => {
    switch (cmd) {
      case 'toggle':
        return PV.player.toggle();
      case 'next':
        return PV.player.next();
      case 'prev':
        return PV.player.prev();
      case 'seek':
        return PV.player.seek(Number(value));
      case 'volume':
        return PV.player.setVolume(Number(value));
      case 'mute':
        return PV.player.toggleMute();
      case 'like':
        return PV.player.toggleLike();
      default:
        return undefined;
    }
  };

  PV.now = {
    exec(cmd, value) {
      PV.safe('now.exec', () => exec(cmd, value));
      // the player needs a moment before its state reflects the command
      setTimeout(publish, 150);
      setTimeout(publish, 600);
    },
    get state() {
      return last || build();
    },
    get artImage() {
      return artImage;
    },
    refresh() {
      loadLyrics().then(publish, publish);
    },
    start() {
      const onTrack = (t) => {
        makeArt(t.art);
        loadLyrics().then(publish, publish);
        publish();
      };
      PV.on('track', onTrack);
      PV.on('trackmeta', onTrack);
      for (const type of ['play', 'pause', 'ratechange', 'durationchange']) PV.on(`video:${type}`, publish);
      PV.on('video:timeupdate', (v) => PV.safe('now.time', () => onTime(v)));
      PV.on('settings', (patch) => {
        if ('island' in patch || 'lyrics' in patch) loadLyrics().then(publish, publish);
        else if ('accent' in patch || 'dynamicAccent' in patch) setTimeout(publish, 400);
      });
      // volume, mute and like can change while paused, when no time events arrive
      setInterval(() => {
        const v = PV.video();
        if (v && v.paused && last) PV.safe('now.idle', () => onTime(v));
      }, 1000);
      if (canShare) {
        chrome.storage.onChanged.addListener((changes, area) => {
          if (area !== AREA || !changes[CMD] || !changes[CMD].newValue) return;
          const c = changes[CMD].newValue;
          if (Date.now() - c.at < 4000) PV.now.exec(c.cmd, c.value);
        });
        addEventListener('pagehide', () => {
          try {
            store.remove(NOW);
          } catch (e) {
            /* nothing to clean up */
          }
        });
      }
      if (PV.track) onTrack(PV.track);
    },
  };
})();

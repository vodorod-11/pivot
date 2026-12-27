// Pivot — lyrics. Looks the current track up on LRCLIB (https://lrclib.net), a free
// public lyrics database. The request goes through the background worker and carries
// only the track title, artist, album and length.
(() => {
  'use strict';
  const PV = globalThis.PV;
  const cache = new Map();

  const cleanTitle = (t) =>
    t
      .replace(/\s*[([](?:official|lyrics?|audio|video|visuali[sz]er|hd|hq|4k|remaster(?:ed)?(?: \d{4})?|explicit|clean)[^)\]]*[)\]]/gi, '')
      .replace(/\s+-\s+(?:official|lyrics?|audio|video).*$/i, '')
      .trim();

  const parseLrc = (text) => {
    const lines = [];
    for (const raw of text.split(/\r?\n/)) {
      const stamps = [...raw.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
      if (!stamps.length) continue;
      const body = raw.replace(/\[[^\]]*\]/g, '').trim();
      for (const m of stamps) {
        lines.push({ t: parseInt(m[1], 10) * 60 + parseFloat(m[2].replace(':', '.')), text: body });
      }
    }
    return lines.sort((a, b) => a.t - b.t);
  };

  const direct = async (q) => {
    const base = 'https://lrclib.net/api';
    const p = new URLSearchParams({ track_name: q.title, artist_name: q.artist });
    const r = await fetch(`${base}/search?${p}`);
    if (!r.ok) return null;
    const list = await r.json();
    return list.find((x) => x.syncedLyrics) || list[0] || null;
  };

  const request = (q) =>
    new Promise((resolve) => {
      const viaExt = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id;
      if (!viaExt) {
        direct(q).then(resolve, () => resolve(null));
        return;
      }
      try {
        chrome.runtime.sendMessage({ type: 'pv:lyrics', query: q }, (res) => {
          if (chrome.runtime.lastError) resolve(null);
          else resolve(res || null);
        });
      } catch (e) {
        resolve(null);
      }
    });

  PV.lyrics = {
    // Resolves to { synced: [{t, text}], plain: string } or null when nothing was found.
    get(track) {
      if (!track || !track.title) return Promise.resolve(null);
      if (cache.has(track.key)) return Promise.resolve(cache.get(track.key));
      // several views can ask for the same track at once: share one lookup
      if (!pending.has(track.key)) {
        pending.set(
          track.key,
          lookup(track).finally(() => pending.delete(track.key))
        );
      }
      return pending.get(track.key);
    },
  };

  const pending = new Map();
  const lookup = async (track) => {
    {
      // Right after a track change the player still reports the previous song's
      // length for a moment; wait for it to settle so the match is made on the right one.
      await new Promise((r) => setTimeout(r, 900));
      const current = PV.track && PV.track.key === track.key;
      const q = {
        title: cleanTitle(track.title),
        artist: (track.artist || '').split(',')[0].trim(),
        album: track.album || '',
        duration: Math.round((current ? PV.time().dur : track.duration) || 0),
      };
      const hit = await request(q);
      let out = null;
      if (hit && (hit.syncedLyrics || hit.plainLyrics)) {
        out = {
          synced: hit.syncedLyrics ? parseLrc(hit.syncedLyrics) : [],
          plain: hit.plainLyrics || '',
        };
      }
      cache.set(track.key, out);
      if (cache.size > 60) cache.delete(cache.keys().next().value);
      return out;
    }
  };
})();

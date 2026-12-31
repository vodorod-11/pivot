// Pivot — the mini player card. One piece of UI used in two places: the always-on-top
// mini window opened from YouTube Music, and the pill on other tabs that expands into
// it. It knows nothing about YouTube Music or the extension: it is given a state
// object to show and a function to send commands through.
//
// state: { title, artist, art, artData, lyric, playing, pos, dur, at, rate,
//          volume, muted, liked, a1, a2 }
(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const D = {
    prev: 'M19 6.2v11.6a1 1 0 0 1-1.55.83L9 13.1V18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v4.9l8.45-5.53A1 1 0 0 1 19 6.2Z',
    next: 'M5 6.2v11.6a1 1 0 0 0 1.55.83L15 13.1V18a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-1a1 1 0 0 0-1 1v4.9L6.55 5.37A1 1 0 0 0 5 6.2Z',
    play: 'M8 5.14v13.72a1 1 0 0 0 1.52.86l11.1-6.86a1 1 0 0 0 0-1.72L9.52 4.28A1 1 0 0 0 8 5.14Z',
    pause: 'M7 4.5h2.5A1.5 1.5 0 0 1 11 6v12a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 18V6A1.5 1.5 0 0 1 7 4.5Zm7.5 0H17A1.5 1.5 0 0 1 18.5 6v12a1.5 1.5 0 0 1-1.5 1.5h-2.5A1.5 1.5 0 0 1 13 18V6a1.5 1.5 0 0 1 1.5-1.5Z',
    heart: 'M12 20.4C12 20.4 3.6 15.4 3.6 8.9 3.6 6.2 5.7 4.1 8.2 4.1 9.8 4.1 11.2 4.9 12 6.1 12.8 4.9 14.2 4.1 15.8 4.1 18.3 4.1 20.4 6.2 20.4 8.9 20.4 15.4 12 20.4 12 20.4Z',
    heartOn: 'M12 20.4C12 20.4 3.6 15.4 3.6 8.9 3.6 6.2 5.7 4.1 8.2 4.1 9.8 4.1 11.2 4.9 12 6.1 12.8 4.9 14.2 4.1 15.8 4.1 18.3 4.1 20.4 6.2 20.4 8.9 20.4 15.4 12 20.4 12 20.4Z',
    volume: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
    muted: 'M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z',
    open: 'M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z',
    close: 'M5.3 4 4 5.3 10.7 12 4 18.7 5.3 20 12 13.3 18.7 20 20 18.7 13.3 12 20 5.3 18.7 4 12 10.7z',
  };

  const CSS = `
    .pvc-card, .pvc-card * { box-sizing: border-box; }
    .pvc-card {
      --a1: #f10da2; --a2: #f58220;
      display: flex; flex-direction: column; gap: 10px;
      padding: 14px 16px 12px;
      color: #fff; text-align: left;
      font: 13px/1.3 'Segoe UI Variable Display', 'Segoe UI', 'Selawik', 'Inter', system-ui, sans-serif;
      -webkit-user-select: none; user-select: none;
      position: relative; overflow: hidden; background: #0e0e11;
    }
    /* the cover, blurred, as the card's own backdrop: identical in the pill and the mini window */
    .pvc-wash { position: absolute; inset: 0; z-index: 0; overflow: hidden; pointer-events: none; }
    .pvc-wash canvas, .pvc-wash img {
      position: absolute; left: -20%; top: -20%; width: 140%; height: 140%; object-fit: cover; border: 0;
      filter: blur(32px) saturate(1.6); opacity: 0.55;
    }
    .pvc-wash [hidden] { display: none; }
    .pvc-wash::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(10, 10, 12, 0.4), rgba(10, 10, 12, 0.84)); }
    .pvc-head, .pvc-seek, .pvc-ctl { position: relative; z-index: 1; }
    .pvc-head { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .pvc-art {
      position: relative; flex: none; width: 56px; height: 56px;
      border-radius: 12px; overflow: hidden;
      background: linear-gradient(135deg, var(--a1), var(--a2));
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4);
    }
    .pvc-art canvas, .pvc-art img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; border: 0; }
    .pvc-art [hidden] { display: none; }
    .pvc-info { flex: 1; min-width: 0; display: flex; align-items: flex-start; gap: 6px; }
    .pvc-meta { flex: 1; min-width: 0; }
    .pvc-title { font-size: 16px; font-weight: 700; letter-spacing: -0.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .pvc-artist { margin-top: 1px; font-size: 13px; color: rgba(255, 255, 255, 0.66); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .pvc-lyric {
      margin-top: 4px; font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      background: linear-gradient(90deg, var(--a1), var(--a2)); -webkit-background-clip: text; background-clip: text; color: transparent;
    }
    .pvc-lyric:empty { display: none; }
    .pvc-side { display: flex; gap: 2px; flex: none; }
    .pvc-btn {
      -webkit-appearance: none; appearance: none; border: 0; margin: 0; padding: 0; background: none; color: inherit; font: inherit;
      cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex: none;
      width: 34px; height: 34px; border-radius: 50%;
      transition: background 0.12s, transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    .pvc-btn:hover { background: rgba(255, 255, 255, 0.14); }
    .pvc-btn:active { transform: scale(0.9); }
    @media (prefers-reduced-motion: reduce) { .pvc-btn, .pvc-fill { transition: none !important; } }
    .pvc-btn:focus-visible { outline: 2px solid var(--a1); outline-offset: 2px; }
    .pvc-btn svg { display: block; fill: currentColor; }
    .pvc-quiet { color: rgba(255, 255, 255, 0.7); }
    .pvc-play { width: 44px; height: 44px; background: linear-gradient(135deg, var(--a1), var(--a2)); color: #fff; box-shadow: 0 6px 16px rgba(0, 0, 0, 0.35); }
    .pvc-play:hover { background: linear-gradient(135deg, var(--a1), var(--a2)); transform: scale(1.07); }
    .pvc-heart-on {
      display: none; width: 24px; height: 24px; transform: scale(0.88);
      background: linear-gradient(135deg, var(--a1), var(--a2));
      clip-path: path('${D.heartOn}');
    }
    .pvc-like svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linejoin: round; }
    .pvc-like.pvc-on svg { display: none; }
    .pvc-like.pvc-on .pvc-heart-on { display: block; }
    .pvc-seek { display: flex; align-items: center; gap: 10px; }
    .pvc-time { flex: none; min-width: 4.2ch; font-size: 11px; font-variant-numeric: tabular-nums; color: rgba(255, 255, 255, 0.62); }
    .pvc-time:last-child { text-align: right; }
    .pvc-track { flex: 1; height: 16px; padding: 5.5px 0; cursor: pointer; }
    .pvc-track-in { height: 100%; border-radius: 99px; background: rgba(255, 255, 255, 0.2); overflow: hidden; }
    .pvc-fill { height: 100%; background: linear-gradient(90deg, var(--a1), var(--a2)); transform-origin: left center; transform: scaleX(0); transition: transform 0.25s linear; }
    .pvc-ctl { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .pvc-buttons { display: flex; align-items: center; gap: 6px; }
    .pvc-vol { display: flex; align-items: center; gap: 4px; padding: 0 12px 0 0; border-radius: 99px; background: rgba(255, 255, 255, 0.08); }
    .pvc-pct { min-width: 4ch; text-align: right; font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; color: rgba(255, 255, 255, 0.8); }
    .pvc-range { -webkit-appearance: none; appearance: none; width: 92px; height: 18px; margin: 0; padding: 0; border: 0; background: transparent; cursor: pointer; }
    .pvc-range::-webkit-slider-runnable-track {
      height: 5px; border-radius: 99px;
      background: linear-gradient(90deg, var(--a1), var(--a2)) no-repeat left / var(--fill, 0%) 100%, rgba(255, 255, 255, 0.22);
    }
    .pvc-range::-webkit-slider-thumb { -webkit-appearance: none; width: 13px; height: 13px; margin-top: -4px; border: 0; border-radius: 50%; background: #fff; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4); }
    /* Firefox names the same parts differently */
    .pvc-range::-moz-range-track { height: 5px; border-radius: 99px; background: rgba(255, 255, 255, 0.22); }
    .pvc-range::-moz-range-progress { height: 5px; border-radius: 99px; background: linear-gradient(90deg, var(--a1), var(--a2)); }
    .pvc-range::-moz-range-thumb { width: 13px; height: 13px; border: 0; border-radius: 50%; background: #fff; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4); }
    .pvc-range:focus-visible { outline: 2px solid var(--a1); outline-offset: 2px; border-radius: 99px; }

    /* the mini window: fills the window; when it is made taller the cover takes the space */
    .pvc-window { height: 100vh; justify-content: flex-end; padding: 14px 16px 12px; }
    @media (min-height: 330px) {
      .pvc-window .pvc-head { flex: 1; min-height: 0; flex-direction: column; align-items: stretch; gap: 14px; }
      .pvc-window .pvc-art { flex: 1; min-height: 0; width: auto; height: auto; max-width: 100%; aspect-ratio: 1; align-self: center; border-radius: 16px; box-shadow: 0 18px 44px rgba(0, 0, 0, 0.55); }
      .pvc-window .pvc-info { flex: none; }
      .pvc-window .pvc-title { font-size: 18px; }
      .pvc-window .pvc-lyric { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
    }
    @media (max-width: 330px) {
      .pvc-range { width: 56px; }
      .pvc-pct { display: none; }
    }
  `;

  const fmt = (sec) => {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const s = Math.floor(sec % 60);
    const m = Math.floor(sec / 60) % 60;
    const h = Math.floor(sec / 3600);
    const pad = (n) => String(n).padStart(2, '0');
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  };

  // Where the playhead is right now, worked out from the last report.
  const position = (s) => {
    if (!s) return 0;
    let pos = s.pos || 0;
    if (s.playing) pos += ((Date.now() - s.at) / 1000) * (s.rate || 1);
    return s.dur ? Math.min(pos, s.dur) : pos;
  };

  // Paints a small cover from image bytes. Pages cannot block this the way they can
  // block an <img> pointing at another site.
  const drawArt = async (canvas, b64) => {
    try {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      canvas.getContext('2d').drawImage(bmp, 0, 0);
      canvas.hidden = false;
    } catch (e) {
      canvas.hidden = true;
    }
  };

  const installStyles = (rootNode, doc, css) => {
    try {
      const Sheet = doc.defaultView.CSSStyleSheet;
      const sheet = new Sheet();
      sheet.replaceSync(css);
      rootNode.adoptedStyleSheets = [...rootNode.adoptedStyleSheets, sheet];
    } catch (e) {
      const style = doc.createElement('style');
      style.textContent = css;
      (rootNode.head || rootNode).append(style);
    }
  };

  // opts: { window: bool, preferData: bool, extra: [{label, icon, run}] }
  const create = (doc, send, opts = {}) => {
    const h = (tag, cls, kids) => {
      const n = doc.createElement(tag);
      if (cls) n.className = cls;
      for (const k of kids || []) n.append(k);
      return n;
    };
    const ico = (d, size = 20) => {
      const s = doc.createElementNS(NS, 'svg');
      s.setAttribute('viewBox', '0 0 24 24');
      s.setAttribute('width', size);
      s.setAttribute('height', size);
      s.setAttribute('aria-hidden', 'true');
      const p = doc.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      s.append(p);
      return s;
    };
    const btn = (cls, label, d, size, run) => {
      const b = h('button', `pvc-btn ${cls}`, [ico(d, size)]);
      b.type = 'button';
      b.title = label;
      b.setAttribute('aria-label', label);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        run();
      });
      return b;
    };

    const canvas = h('canvas');
    canvas.hidden = true;
    const img = h('img');
    img.alt = '';
    img.hidden = true;
    img.addEventListener('error', () => (img.hidden = true));
    const title = h('div', 'pvc-title');
    const artist = h('div', 'pvc-artist');
    const lyric = h('div', 'pvc-lyric');
    const like = btn('pvc-like pvc-quiet', 'Like', D.heart, 20, () => send('like'));
    like.append(h('span', 'pvc-heart-on'));
    const side = h('div', 'pvc-side', [like]);
    for (const x of opts.extra || []) side.append(btn('pvc-quiet', x.label, D[x.icon], 18, x.run));

    const fill = h('div', 'pvc-fill');
    const track = h('div', 'pvc-track', [h('div', 'pvc-track-in', [fill])]);
    const now = h('span', 'pvc-time');
    const total = h('span', 'pvc-time');
    now.textContent = total.textContent = '0:00';

    const play = btn('pvc-play', 'Play or pause', D.play, 22, () => send('toggle'));
    const mute = btn('pvc-quiet', 'Mute', D.volume, 18, () => send('mute'));
    const range = h('input', 'pvc-range');
    range.type = 'range';
    range.min = '0';
    range.max = '100';
    range.step = '1';
    range.setAttribute('aria-label', 'Volume');
    const pct = h('span', 'pvc-pct');

    const washCanvas = h('canvas');
    washCanvas.hidden = true;
    const washImg = h('img');
    washImg.alt = '';
    washImg.hidden = true;
    washImg.addEventListener('error', () => (washImg.hidden = true));

    const root = h('div', `pvc-card${opts.window ? ' pvc-window' : ''}`, [
      h('div', 'pvc-wash', [washCanvas, washImg]),
      h('div', 'pvc-head', [h('div', 'pvc-art', [canvas, img]), h('div', 'pvc-info', [h('div', 'pvc-meta', [title, artist, lyric]), side])]),
      h('div', 'pvc-seek', [now, track, total]),
      h('div', 'pvc-ctl', [
        h('div', 'pvc-buttons', [btn('', 'Previous', D.prev, 18, () => send('prev')), play, btn('', 'Next', D.next, 18, () => send('next'))]),
        h('div', 'pvc-vol', [mute, range, pct]),
      ]),
    ]);

    let s = null;
    let artKey = '';
    let playing = null;
    let muted = null;
    let volHold = 0; // while the user drags the volume, ignore echoes of older values

    const showVolume = (v) => {
      range.value = String(v);
      range.style.setProperty('--fill', `${v}%`);
      pct.textContent = `${Math.round(v)}%`;
    };
    range.addEventListener('input', () => {
      const v = Number(range.value);
      volHold = Date.now() + 900;
      showVolume(v);
      send('volume', v);
    });
    for (const type of ['keydown', 'keyup', 'keypress']) range.addEventListener(type, (e) => e.stopPropagation());
    track.addEventListener('click', (e) => {
      if (!s || !s.dur) return;
      const box = track.getBoundingClientRect();
      send('seek', Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * s.dur);
    });

    const tick = () => {
      if (!s) return;
      const pos = position(s);
      fill.style.transform = `scaleX(${s.dur ? pos / s.dur : 0})`;
      now.textContent = fmt(pos);
    };
    const timer = doc.defaultView.setInterval(tick, 250);

    const update = (state) => {
      s = state;
      if (!s) return;
      root.style.setProperty('--a1', s.a1 || '#f10da2');
      root.style.setProperty('--a2', s.a2 || '#f58220');
      if (title.textContent !== s.title) title.textContent = s.title || 'nothing playing';
      if (artist.textContent !== (s.artist || '')) artist.textContent = s.artist || '';
      if (lyric.textContent !== (s.lyric || '')) lyric.textContent = s.lyric || '';
      total.textContent = fmt(s.dur || 0);
      like.classList.toggle('pvc-on', !!s.liked);
      like.title = s.liked ? 'Remove like' : 'Like';
      if (playing !== !!s.playing) {
        playing = !!s.playing;
        play.replaceChildren(ico(playing ? D.pause : D.play, 22));
      }
      const isMuted = !!s.muted || s.volume === 0;
      if (muted !== isMuted) {
        muted = isMuted;
        mute.replaceChildren(ico(muted ? D.muted : D.volume, 18));
        mute.title = muted ? 'Unmute' : 'Mute';
      }
      if (Date.now() > volHold && typeof s.volume === 'number') showVolume(s.volume);
      const useData = opts.preferData && s.artData;
      const key = useData ? `d:${s.artData.length}:${s.artData.slice(-32)}` : `u:${s.art || ''}`;
      if (key !== artKey) {
        artKey = key;
        if (useData) {
          img.hidden = washImg.hidden = true;
          drawArt(canvas, s.artData);
          drawArt(washCanvas, s.artData);
        } else {
          canvas.hidden = washCanvas.hidden = true;
          img.hidden = washImg.hidden = !s.art;
          if (s.art) img.src = washImg.src = s.art;
        }
      }
      tick();
    };

    return {
      root,
      update,
      destroy() {
        doc.defaultView.clearInterval(timer);
        root.remove();
      },
    };
  };

  globalThis.PVCard = { CSS, create, fmt, position, drawArt, installStyles };
})();

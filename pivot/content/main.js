// Pivot — main: wires the modules together and adds the small features
// (sleep timer, shortcuts, album-art accent, entry buttons, song alerts).
(() => {
  'use strict';
  const PV = globalThis.PV;
  const { el, svg, ICONS } = PV;
  const hasRuntime = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id;

  // ── sleep timer ────────────────────────────────────────────
  // mode: 0 = off, -1 = end of the current track, otherwise minutes
  PV.sleep = {
    mode: 0,
    until: 0,
    set(mins) {
      this.mode = mins;
      this.until = mins > 0 ? Date.now() + mins * 60000 : 0;
    },
    describe() {
      if (this.mode === -1) return 'Pausing when this track ends.';
      if (this.mode > 0) return `Pausing in ${PV.fmtTime(Math.max(0, (this.until - Date.now()) / 1000))}.`;
      return 'Timer is off.';
    },
    tick() {
      if (this.mode > 0 && Date.now() >= this.until) {
        this.mode = 0;
        PV.player.pause();
      }
    },
  };
  PV.on('video:timeupdate', (v) => {
    // "End of track": stop just before the player rolls over to the next song.
    const { pos, dur } = PV.time();
    if (PV.sleep.mode === -1 && dur > 0 && dur - pos < 0.8) {
      PV.sleep.mode = 0;
      PV.player.pause();
    }
  });

  // ── accent from the album art ──────────────────────────────
  const toHex = (r, g, b) => '#' + [r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('');
  const hslToRgb = (h, s, l) => {
    const f = (n) => {
      const k = (n + h * 12) % 12;
      return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    };
    return [f(0) * 255, f(8) * 255, f(4) * 255];
  };
  const rgbToHsl = (r, g, b) => {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h / 6 + 1) % 1;
    return [h, s, l];
  };
  const sampleAccent = (url) =>
    new Promise((resolve) => {
      if (!url) return resolve(null);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onerror = () => resolve(null);
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = c.height = 24;
          const g = c.getContext('2d', { willReadFrequently: true });
          g.drawImage(img, 0, 0, 24, 24);
          const px = g.getImageData(0, 0, 24, 24).data;
          // weighted average hue of the vivid pixels
          let best = null;
          let x = 0;
          let y = 0;
          let weight = 0;
          for (let i = 0; i < px.length; i += 4) {
            const [h, s, l] = rgbToHsl(px[i], px[i + 1], px[i + 2]);
            const w = s * (1 - Math.abs(l - 0.5) * 2);
            if (w < 0.15) continue;
            x += Math.cos(h * 2 * Math.PI) * w;
            y += Math.sin(h * 2 * Math.PI) * w;
            weight += w;
          }
          if (weight > 4) {
            const h = (Math.atan2(y, x) / (2 * Math.PI) + 1) % 1;
            best = [toHex(...hslToRgb(h, 0.82, 0.52)), toHex(...hslToRgb((h + 0.09) % 1, 0.86, 0.58))];
          }
          resolve(best);
        } catch (e) {
          resolve(null); // cross-origin image without CORS headers
        }
      };
      img.src = url;
    });
  const updateAccent = async () => {
    if (!PV.settings.dynamicAccent) {
      PV.dynamicPair = null;
      PV.applyRoot(PV.settings);
      return;
    }
    const t = PV.track;
    const pair = await sampleAccent(t && t.art);
    if (t !== PV.track) return;
    PV.dynamicPair = pair;
    PV.applyRoot(PV.settings);
    PV.emit('accent');
  };

  // ── tab icon in the accent ─────────────────────────────────
  // Swaps the page's favicon for the same accent disc as the redrawn logo. This changes
  // the icon of a browser tab; an installed app's taskbar icon belongs to the browser.
  let stockIcons = null;
  const updateFavicon = () => {
    const want = PV.settings.skin && PV.settings.logo;
    const links = [...document.querySelectorAll('link[rel~="icon"]')];
    if (!want) {
      if (stockIcons) {
        links.filter((l) => l.dataset.pivot).forEach((l) => l.remove());
        stockIcons.forEach((l) => document.head.append(l));
        stockIcons = null;
      }
      return;
    }
    const style = document.documentElement.style;
    const a1 = style.getPropertyValue('--pv-a1').trim() || '#f10da2';
    const a2 = style.getPropertyValue('--pv-a2').trim() || '#f58220';
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(8, 8, 56, 56);
    grad.addColorStop(0, a1);
    grad.addColorStop(1, a2);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(32, 32, 30, 0, Math.PI * 2);
    g.fill();
    const s = 34 / 24;
    g.translate(32 - 14.55 * s, 32 - 12 * s);
    g.scale(s, s);
    g.fillStyle = '#fff';
    g.fill(new Path2D(ICONS.play));
    const href = c.toDataURL('image/png');
    const mine = links.find((l) => l.dataset.pivot);
    if (mine) {
      if (mine.href !== href) mine.href = href;
      return;
    }
    stockIcons = links;
    links.forEach((l) => l.remove());
    const link = document.createElement('link');
    link.rel = 'icon';
    link.type = 'image/png';
    link.dataset.pivot = '1';
    link.href = href;
    document.head.append(link);
  };

  // ── wave progress bar ──────────────────────────────────────
  // A travelling wave drawn along the played part of the bar. It hangs off the
  // slider's own knob and reaches left from it, so it follows playback, seeking and
  // dragging without any bookkeeping here. Styling and the on/off switch are in skin.css.
  const WAVES = [
    { sel: 'ytmusic-player-bar #progress-bar', kind: 'waveform', height: 24, pitch: 6, bar: 2.5, glide: true },
    { sel: 'ytmusic-player-bar #volume-slider', kind: 'ramp', height: 16, pitch: 5, bar: 2.5, glide: false },
    { sel: 'ytmusic-player-bar #expand-volume-slider', kind: 'ramp', height: 16, pitch: 5, bar: 2.5, glide: false },
    // the newer player bar: its progress is a plain range input inside a wrapper
    { sel: 'ytmusic-miniplayer .ytMusicMiniPlayerProgressBarWrapper', kind: 'waveform', height: 24, pitch: 6, bar: 2.5, glide: true, range: true },
  ];
  const waveState = new Map(); // slider host -> { draw, times, sync }
  const mountWave = () => {
    for (const w of WAVES) {
      const host = document.querySelector(w.sel);
      if (!host || waveState.has(host)) continue;
      const input = w.range ? host.querySelector('input[type="range"]') : null;
      const track = w.range ? host : host.querySelector('.bar-container');
      const knob = w.range ? null : host.querySelector('#sliderKnob');
      if (!track || !(knob || input)) continue;
      const rest = el('div', { class: 'pv-wave-rest', 'aria-hidden': 'true' });
      const fill = el('div', { class: 'pv-wave-fill', 'aria-hidden': 'true' });
      track.append(rest, fill);
      track.style.setProperty('--pv-wave-h', `${w.height}px`);
      if (!w.glide) track.classList.add('pv-wave-now');
      let drawn = '';
      const draw = () => {
        const width = Math.floor(track.clientWidth);
        if (width < 20) return; // hidden for now: the size observer calls back when it shows
        const n = Math.floor(width / w.pitch);
        const seed = w.kind === 'waveform' ? (PV.track ? PV.track.key : 'pivot') : 'ramp';
        const key = `${n}|${seed}`;
        if (key === drawn) return;
        drawn = key;
        const levels = w.kind === 'waveform' ? PV.waveform(seed, n) : PV.ramp(n);
        const shape = { levels, height: w.height, pitch: w.pitch, barWidth: w.bar };
        rest.replaceChildren(PV.barSvg(shape));
        fill.replaceChildren(PV.barSvg({ ...shape, paint: 'url(#pv-line-grad)' }));
      };
      let sync;
      if (input) {
        // the range input holds whole seconds; the track clock adds the fraction, so
        // the fill can be moved a little on every time event instead of once a second
        let dragging = false;
        sync = () => {
          const max = parseFloat(input.max);
          const pos = dragging ? parseFloat(input.value) : PV.time().pos;
          track.style.setProperty('--pv-p', String(max > 0 && Number.isFinite(pos) ? Math.max(0, Math.min(1, pos / max)) : 0));
        };
        input.addEventListener('input', () => {
          dragging = true;
          track.classList.add('pv-wave-drag');
          sync();
        });
        const release = () => {
          dragging = false;
          track.classList.remove('pv-wave-drag');
        };
        input.addEventListener('change', release);
        input.addEventListener('pointerup', release);
        track.classList.add('pv-wave-live');
      } else {
        // the slider moves its knob with an inline "left: N%"; mirror that as a fraction
        sync = () => {
          const pct = parseFloat(knob.style.left);
          track.style.setProperty('--pv-p', String(Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) / 100 : 0));
        };
        new MutationObserver(sync).observe(knob, { attributes: true, attributeFilter: ['style'] });
      }
      new ResizeObserver(() => PV.safe('wave.draw', draw)).observe(track);
      sync();
      draw();
      // elapsed and total time at the two ends of the waveform
      let times = null;
      if (w.kind === 'waveform') {
        times = [el('span', { class: 'pv-wave-time pv-wave-time-a' }), el('span', { class: 'pv-wave-time pv-wave-time-b' })];
        host.append(...times);
      }
      host.classList.add('pv-waved');
      waveState.set(host, { draw, times, sync: input ? sync : null });
    }
  };
  // a new song gets its own waveform
  PV.on('track', () => waveState.forEach((s) => PV.safe('wave.draw', s.draw)));
  const waveClock = () => {
    const { pos, dur } = PV.time();
    waveState.forEach((s) => {
      if (s.sync) s.sync();
      if (!s.times) return;
      const a = PV.fmtTime(pos);
      const b = PV.fmtTime(dur);
      if (s.times[0].textContent !== a) s.times[0].textContent = a;
      if (s.times[1].textContent !== b) s.times[1].textContent = b;
    });
  };
  PV.on('video:timeupdate', () => PV.safe('wave.clock', waveClock));

  // ── entry points in the page ───────────────────────────────
  // An SVG gradient the skin can paint icons with (see the like button in skin.css).
  const mountDefs = () => {
    if (document.getElementById('pv-defs')) return;
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.id = 'pv-defs';
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('width', '0');
    s.setAttribute('height', '0');
    s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    const g = document.createElementNS(ns, 'linearGradient');
    g.id = 'pv-icon-grad';
    g.setAttribute('x1', '0');
    g.setAttribute('y1', '0');
    g.setAttribute('x2', '1');
    g.setAttribute('y2', '1');
    for (const [offset, name] of [['0', '--pv-a1'], ['1', '--pv-a2']]) {
      const stop = document.createElementNS(ns, 'stop');
      stop.setAttribute('offset', offset);
      stop.style.stopColor = `var(${name})`;
      g.append(stop);
    }
    // a second gradient, straight left to right, for the bar sliders
    const wg = document.createElementNS(ns, 'linearGradient');
    wg.id = 'pv-line-grad';
    wg.setAttribute('x1', '0');
    wg.setAttribute('y1', '0');
    wg.setAttribute('x2', '1');
    wg.setAttribute('y2', '0');
    for (const [offset, name] of [['0', '--pv-a1'], ['1', '--pv-a2']]) {
      const stop = document.createElementNS(ns, 'stop');
      stop.setAttribute('offset', offset);
      stop.style.stopColor = `var(${name})`;
      wg.append(stop);
    }
    const defs = document.createElementNS(ns, 'defs');
    defs.append(g, wg);
    s.append(defs);
    document.body.append(s);
  };

  // Shuffle and repeat belong beside previous and next, as in every other player. The
  // old bar keeps them among the tools on the right, so its own two buttons are moved
  // (not copied: their state and click handlers come along) into the transport, and
  // back again if the skin is switched off. The newer bar already has them there.
  const placeModes = () => {
    const bar = document.querySelector('ytmusic-player-bar');
    if (!bar) return;
    const transport = bar.querySelector('.left-controls-buttons');
    const tools = bar.querySelector('.right-controls-buttons');
    const shuffle = bar.querySelector('yt-icon-button.shuffle');
    const repeat = bar.querySelector('yt-icon-button.repeat:not(#expand-repeat)');
    if (!transport || !tools || !shuffle || !repeat) return;
    const home = PV.settings.skin ? transport : tools;
    if (shuffle.parentNode === home && repeat.parentNode === home) return;
    if (home === transport) {
      transport.prepend(shuffle);
      transport.append(repeat);
    } else {
      const before = tools.querySelector('.expand-button');
      tools.insertBefore(repeat, before);
      tools.insertBefore(shuffle, before);
    }
  };

  const mountButtons = () => {
    mountDefs();
    mountWave();
    placeModes();
    const nav = document.querySelector('ytmusic-nav-bar #right-content');
    if (nav && !nav.querySelector('.pv-nav-btn')) {
      nav.prepend(el('button', { class: 'pv-nav-btn pv-ui', type: 'button', title: 'Pivot settings (Alt+P)', onclick: () => PV.hub.toggle(), text: 'pivot' }));
    }
    const barButtons = () => [
      el('button', { class: 'pv-bar-btn pv-ui', type: 'button', title: 'Now playing (Alt+N)', 'aria-label': 'Open the now-playing stage', onclick: () => PV.stage.toggle() }, svg(ICONS.stage, 22)),
      el('button', { class: 'pv-bar-btn pv-ui pv-mini-btn', type: 'button', title: 'Pop-out player (Alt+M)', 'aria-label': 'Open the pop-out player', onclick: () => PV.mini.toggle() }, svg(ICONS.mini, 22)),
    ];
    const bar = document.querySelector('ytmusic-player-bar .right-controls-buttons');
    if (bar && !bar.querySelector('.pv-bar-btn')) bar.prepend(...barButtons());
    // the newer player bar: next to its volume button
    const newBar = document.querySelector('ytmusic-miniplayer .ytMusicMiniPlayerRightSection');
    if (newBar && !newBar.querySelector('.pv-bar-btn')) {
      const volume = newBar.querySelector('.ytMusicMiniPlayerVolumeWrapper');
      if (volume) volume.before(...barButtons());
      else newBar.append(...barButtons());
    }
    // Mark the sidebar "Upgrade" entry so the hide-upgrade option can remove it.
    for (const entry of document.querySelectorAll('ytmusic-guide-entry-renderer:not(.pv-seen)')) {
      entry.classList.add('pv-seen');
      const icon = entry.querySelector('yt-icon.guide-icon');
      const text = (entry.textContent || '').trim().toLowerCase();
      const link = entry.querySelector('a[href*="premium"]');
      if (link || (icon && /UPSELL|PREMIUM/i.test(icon.getAttribute('icon') || '')) || text === 'upgrade') entry.classList.add('pv-upgrade-entry');
    }
  };

  // ── a like that answers back ───────────────────────────────
  // When a track is liked, its heart dips and swells once. Only a click that turns the
  // like on does it: a heart that is already filled when a liked track comes up stays
  // still, and un-liking is quiet. The styling (and the reduce-motion rule) is in skin.css.
  const onLikeClick = (e) => {
    const button = e.target.closest && e.target.closest('ytmusic-like-button-renderer .like button, ytmusic-miniplayer like-button-view-model button');
    if (!button) return;
    const old = button.closest('ytmusic-like-button-renderer');
    const wasLiked = old ? old.getAttribute('like-status') === 'LIKE' : button.getAttribute('aria-pressed') === 'true';
    if (wasLiked) return;
    const icon = button.querySelector('yt-icon, .ytSpecButtonShapeNextIcon') || button;
    icon.classList.remove('pv-pop');
    void icon.offsetWidth; // lets the animation start over on a quick second like
    icon.classList.add('pv-pop');
    setTimeout(() => icon.classList.remove('pv-pop'), 700);
  };

  // ── shortcuts ──────────────────────────────────────────────
  const onKey = (e) => {
    if (e.key === 'Escape') {
      if (PV.hub.isOpen) {
        PV.hub.close();
        e.stopPropagation();
      } else if (PV.stage.isOpen) {
        PV.stage.close();
        e.stopPropagation();
      }
      return;
    }
    if (!PV.settings.shortcuts || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const k = e.code;
    if (k === 'KeyP') PV.hub.toggle();
    else if (k === 'KeyN') PV.stage.toggle();
    else if (k === 'KeyM' && PV.mini.supported) PV.mini.toggle();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  // ── song change alerts ─────────────────────────────────────
  const notify = (t) => {
    if (!PV.settings.notify || !hasRuntime || document.visibilityState === 'visible') return;
    try {
      chrome.runtime.sendMessage({ type: 'pv:notify', title: t.title, artist: t.artist, art: t.art });
    } catch (e) {
      /* extension was reloaded; the next page load reconnects */
    }
  };

  const start = async () => {
    await PV.loadSettings();
    PV.startCore();
    PV.audio.start();
    await PV.stats.start();
    PV.stage.start();
    PV.hub.start();
    PV.mini.start();
    PV.now.start();
    PV.playlist.start();

    PV.on('track', (t) => {
      updateAccent();
      notify(t);
    });
    PV.on('trackmeta', updateAccent);
    const markPlaying = () => {
      const v = PV.video();
      document.documentElement.toggleAttribute('data-pv-playing', !!v && !v.paused);
      document.documentElement.toggleAttribute('data-pv-muted', !!v && (v.muted || v.volume === 0));
    };
    PV.on('video', markPlaying);
    PV.on('video:volumechange', markPlaying);
    PV.on('video:play', markPlaying);
    PV.on('video:pause', markPlaying);
    markPlaying();
    PV.on('settings', (patch) => {
      if ('dynamicAccent' in patch) updateAccent();
      if ('accent' in patch || 'dynamicAccent' in patch || 'logo' in patch || 'skin' in patch) PV.safe('favicon', updateFavicon);
    });
    PV.on('accent', () => PV.safe('favicon', updateFavicon));
    updateAccent();
    PV.safe('favicon', updateFavicon);

    document.documentElement.toggleAttribute('data-pv-no-popout', !PV.mini.supported);
    mountButtons();
    setInterval(() => {
      PV.safe('main.tick', () => {
        mountButtons();
        PV.sleep.tick();
      });
    }, 1000);
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('click', (e) => PV.safe('main.like', () => onLikeClick(e)), true);

    if (hasRuntime) {
      chrome.runtime.onMessage.addListener((msg) => {
        if (!msg) return;
        if (msg.type === 'pv:open-hub') PV.hub.open(msg.section);
        if (msg.type === 'pv:open-stage') PV.stage.open();
      });
    }
    document.documentElement.dataset.pvReady = '1';
  };

  start().catch((e) => PV.fail('start', e));
})();

// Pivot — the pill on other tabs. While YouTube Music is playing in another tab, a
// small pill sits on this page; pointing at it expands it into the mini player card.
// Drag it anywhere: the position is remembered and shared by every tab.
//
// This script runs on every site, so it is deliberately blind: it never reads the
// page, only draws its own element inside a closed shadow root.
(() => {
  'use strict';
  if (window.top !== window || !globalThis.PVCard || !globalThis.chrome || !chrome.storage) return;
  if (globalThis.__pvIsland) return; // already running in this tab
  globalThis.__pvIsland = true;
  // A copy of this script from before the extension was updated or reloaded cannot be
  // reached any more, but the pill it drew is still on the page: clear it away.
  for (const stale of document.querySelectorAll('[data-pivot-island]')) stale.remove();

  const NOW = 'pv_now';
  const CMD = 'pv_cmd';
  const SETTINGS = 'pv_settings';
  const POS = 'pv_island_pos';
  // where YouTube Music's tab shares what is playing: session storage in Chromium,
  // local storage in Firefox, which keeps session storage away from page scripts
  const AREA = chrome.storage.session ? 'session' : 'local';
  const shared = chrome.storage[AREA];
  const EDGE = 8; // gap kept from the window edge, px
  const HALF = 200; // half the expanded width, px

  const CSS = `
    :host { all: initial; }
    .isl {
      --a1: #f10da2; --a2: #f58220;
      position: fixed; z-index: 2147483647;
      left: clamp(${HALF + EDGE}px, var(--x, 50vw), calc(100vw - ${HALF + EDGE}px));
      transform: translateX(-50%);
      width: 250px; max-width: calc(100vw - ${EDGE * 2}px);
      border-radius: 21px; overflow: hidden;
      background: rgba(14, 14, 17, 0.88);
      -webkit-backdrop-filter: blur(22px) saturate(1.6); backdrop-filter: blur(22px) saturate(1.6);
      box-shadow: 0 10px 34px rgba(0, 0, 0, 0.45), inset 0 0 0 1px rgba(255, 255, 255, 0.1);
      color: #fff; cursor: grab;
      font: 13px/1.3 'Segoe UI Variable Display', 'Segoe UI', 'Selawik', 'Inter', system-ui, sans-serif;
      transition: width 0.3s cubic-bezier(0.2, 0.8, 0.2, 1) 0.3s, border-radius 0.3s 0.3s;
    }
    .isl.open { width: ${HALF * 2}px; border-radius: 24px; transition-delay: 0s; }
    .isl.drag { cursor: grabbing; transition: none; }
    .pill {
      position: relative; display: flex; align-items: center; gap: 10px;
      height: 42px; padding: 0 14px 0 8px; overflow: hidden;
      transition: height 0.3s cubic-bezier(0.2, 0.8, 0.2, 1) 0.3s, opacity 0.2s 0.3s;
    }
    .isl.open .pill { height: 0; opacity: 0; transition-delay: 0s; }
    .pill::after {
      content: ''; position: absolute; left: 14px; right: 14px; bottom: 4px; height: 2px; border-radius: 2px;
      background: linear-gradient(90deg, var(--a1), var(--a2)) no-repeat left / var(--p, 0%) 100%, rgba(255, 255, 255, 0.16);
    }
    .thumb { position: relative; flex: none; width: 26px; height: 26px; border-radius: 50%; overflow: hidden; background: linear-gradient(135deg, var(--a1), var(--a2)); }
    .thumb canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
    .thumb canvas[hidden] { display: none; }
    .name { flex: 1; min-width: 0; font-size: 13.5px; font-weight: 700; letter-spacing: -0.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .eq { flex: none; display: flex; align-items: flex-end; gap: 2px; height: 12px; }
    .eq i { width: 3px; height: 12px; border-radius: 2px; background: linear-gradient(0deg, var(--a1), var(--a2)); transform-origin: bottom; animation: eq 0.9s ease-in-out infinite; }
    .eq i:nth-child(2) { animation-delay: -0.3s; }
    .eq i:nth-child(3) { animation-delay: -0.6s; }
    .paused .eq i { animation: none; transform: scaleY(0.25); opacity: 0.5; }
    @keyframes eq { 0%, 100% { transform: scaleY(0.25); } 50% { transform: scaleY(1); } }
    .wrap { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.3s cubic-bezier(0.2, 0.8, 0.2, 1) 0.3s; }
    .isl.open .wrap { grid-template-rows: 1fr; transition-delay: 0s; }
    .inner { min-height: 0; overflow: hidden; }
    @media (prefers-reduced-motion: reduce) { .isl, .pill, .wrap { transition-duration: 0s; } .eq i { animation: none; } }
  `;

  let host = null;
  let shadow = null;
  let isl = null;
  let refs = {};
  let card = null;
  let state = null;
  let enabled = true;
  let dismissed = false;
  let pausedAt = 0; // when playback last stopped, to tell a pause from a track change
  let pos = { x: 0.5, v: EDGE }; // x: centre as a fraction of the width; v: px from the top (negative: from the bottom)
  let thumbKey = '';
  let timer = 0;
  let closeTimer = 0;
  let dead = false;

  // After the extension is reloaded this copy of the script is orphaned: clean up quietly.
  const guard = (fn) => {
    try {
      return fn();
    } catch (e) {
      dead = true;
      if (host) host.remove();
      clearInterval(timer);
      return undefined;
    }
  };

  const send = (cmd, value) =>
    guard(() => shared.set({ [CMD]: { id: Math.random().toString(36).slice(2), at: Date.now(), cmd, value } }));

  const place = () => {
    if (!isl) return;
    isl.style.setProperty('--x', `${Math.round(pos.x * 10000) / 100}vw`);
    if (pos.v >= 0) {
      isl.style.top = `${pos.v}px`;
      isl.style.bottom = 'auto';
    } else {
      isl.style.bottom = `${-pos.v}px`;
      isl.style.top = 'auto';
    }
  };

  const setOpen = (open) => {
    clearTimeout(closeTimer);
    if (open) isl.classList.add('open');
    else closeTimer = setTimeout(() => isl && isl.classList.remove('open'), 260);
  };

  const enableDrag = () => {
    let start = null;
    isl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button, input, .pvc-track')) return;
      const box = isl.getBoundingClientRect();
      start = { x: e.clientX, y: e.clientY, cx: box.left + box.width / 2, top: box.top, bottom: box.bottom, moved: false };
      isl.setPointerCapture(e.pointerId);
    });
    isl.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!start.moved && Math.hypot(dx, dy) < 5) return;
      start.moved = true;
      isl.classList.add('drag');
      const w = innerWidth;
      const hgt = innerHeight;
      const top = Math.max(EDGE, Math.min(hgt - 50, start.top + dy));
      pos.x = Math.max(0, Math.min(1, (start.cx + dx) / w));
      // Anchor to whichever edge is nearer, so the card always opens into the page.
      pos.v = top + 21 < hgt / 2 ? Math.round(top) : -Math.round(Math.max(EDGE, hgt - (start.bottom + dy)));
      place();
    });
    const end = (e) => {
      if (!start) return;
      const moved = start.moved;
      start = null;
      isl.classList.remove('drag');
      try {
        isl.releasePointerCapture(e.pointerId);
      } catch (err) {
        /* already released */
      }
      if (moved) guard(() => chrome.storage.local.set({ [POS]: pos }));
    };
    isl.addEventListener('pointerup', end);
    isl.addEventListener('pointercancel', end);
  };

  const build = () => {
    host = document.createElement('div');
    host.setAttribute('data-pivot-island', '');
    host.style.cssText = 'all: initial; position: fixed; top: 0; left: 0; width: 0; height: 0; z-index: 2147483647;';
    shadow = host.attachShadow({ mode: 'closed' });
    PVCard.installStyles(shadow, document, PVCard.CSS + CSS);

    const mk = (tag, cls) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      return n;
    };
    refs.thumb = mk('canvas');
    refs.thumb.hidden = true;
    const thumbBox = mk('div', 'thumb');
    thumbBox.append(refs.thumb);
    refs.name = mk('div', 'name');
    const eq = mk('div', 'eq');
    eq.append(mk('i'), mk('i'), mk('i'));
    refs.pill = mk('div', 'pill');
    refs.pill.append(thumbBox, refs.name, eq);

    card = PVCard.create(document, send, {
      preferData: true,
      extra: [
        { label: 'Open YouTube Music', icon: 'open', run: () => guard(() => chrome.runtime.sendMessage({ type: 'pv:focus' })) },
        {
          label: 'Hide on this tab',
          icon: 'close',
          run: () => {
            dismissed = true;
            render();
          },
        },
      ],
    });
    const inner = mk('div', 'inner');
    inner.append(card.root);
    const wrap = mk('div', 'wrap');
    wrap.append(inner);

    isl = mk('div', 'isl');
    isl.setAttribute('role', 'group');
    isl.setAttribute('aria-label', 'Pivot mini player');
    isl.append(refs.pill, wrap);
    shadow.append(isl);

    isl.addEventListener('pointerenter', () => setOpen(true));
    isl.addEventListener('pointerleave', () => {
      if (isl.classList.contains('drag')) return;
      // let go of focus so a clicked button doesn't hold the card open
      if (shadow.activeElement) shadow.activeElement.blur();
      setOpen(false);
    });
    isl.addEventListener('focusin', () => setOpen(true));
    isl.addEventListener('focusout', () => !isl.matches(':hover') && setOpen(false));
    enableDrag();
    place();
  };

  const tick = () => {
    if (!isl || !state) return;
    const p = state.dur ? (PVCard.position(state) / state.dur) * 100 : 0;
    refs.pill.style.setProperty('--p', `${p.toFixed(1)}%`);
  };

  const render = () => {
    if (dead) return;
    const show = enabled && !dismissed && state && state.title && !state.popout && !document.fullscreenElement;
    if (!show) {
      if (host && host.isConnected) host.remove();
      clearInterval(timer);
      timer = 0;
      return;
    }
    if (!host) build();
    if (!host.isConnected) document.documentElement.append(host);
    if (!timer) timer = setInterval(tick, 500);
    isl.style.setProperty('--a1', state.a1 || '#f10da2');
    isl.style.setProperty('--a2', state.a2 || '#f58220');
    isl.classList.toggle('paused', !state.playing);
    if (refs.name.textContent !== state.title) refs.name.textContent = state.title;
    const key = state.artData ? `${state.artData.length}:${state.artData.slice(-32)}` : '';
    if (key !== thumbKey) {
      thumbKey = key;
      if (state.artData) PVCard.drawArt(refs.thumb, state.artData);
      else refs.thumb.hidden = true;
    }
    card.update(state);
    tick();
  };

  const start = async () => {
    // Wakes the background worker, which opens session storage to content scripts.
    await new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: 'pv:wake' }, () => {
          void chrome.runtime.lastError;
          resolve();
        });
      } catch (e) {
        resolve();
      }
    });
    const local = await chrome.storage.local.get([SETTINGS, POS]);
    enabled = !local[SETTINGS] || local[SETTINGS].island !== false;
    if (local[POS] && typeof local[POS].x === 'number') pos = local[POS];
    const session = await shared.get(NOW);
    state = session[NOW] || null;
    render();

    chrome.storage.onChanged.addListener((changes, area) => {
      guard(() => {
        if (area === AREA && changes[NOW]) {
          const next = changes[NOW].newValue || null;
          // "Hide on this tab" lasts until the music is started again after a real pause.
          // The blip between two tracks is not one, so the pill stays hidden through it.
          const wasPlaying = !!(state && state.playing);
          if (next && !next.playing && wasPlaying) pausedAt = Date.now();
          if (dismissed && next && next.playing && state && !wasPlaying && Date.now() - pausedAt > 1500) dismissed = false;
          state = next;
          render();
        }
        if (area === 'local' && changes[SETTINGS]) {
          const next = changes[SETTINGS].newValue;
          enabled = !next || next.island !== false;
          render();
        }
        if (area === 'local' && changes[POS] && changes[POS].newValue && !(isl && isl.classList.contains('drag'))) {
          pos = changes[POS].newValue;
          place();
        }
      });
    });
    document.addEventListener('fullscreenchange', render);
  };

  start().catch(() => {
    /* storage not reachable on this page: stay out of the way */
  });
})();

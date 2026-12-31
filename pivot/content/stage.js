// Pivot — the now-playing stage: a full-screen view with oversized type, an album-art
// mosaic, synced lyrics and a spectrum.
(() => {
  'use strict';
  const PV = globalThis.PV;
  const { el, svg, ICONS } = PV;

  let root = null;
  let refs = {};
  let open = false;
  let lyr = null; // { synced, plain } for the current track
  let lyrKey = '';
  let activeLine = -1;
  let raf = 0;

  const build = () => {
    refs.mosaic = el('div', { class: 'pv-mosaic' });
    refs.ghost = el('div', { class: 'pv-stage-ghost', 'aria-hidden': 'true' });
    refs.art = el('img', { class: 'pv-stage-art', alt: '' });
    refs.artist = el('div', { class: 'pv-stage-artist' });
    refs.title = el('div', { class: 'pv-stage-title' });
    refs.album = el('div', { class: 'pv-stage-album' });
    refs.lines = el('div', { class: 'pv-lyr-lines' });
    refs.lyrics = el('div', { class: 'pv-stage-lyrics' }, refs.lines);
    refs.viz = el('canvas', { class: 'pv-stage-viz', 'aria-hidden': 'true' });
    refs.fill = el('div', { class: 'pv-stage-fill' });
    refs.seek = el('div', { class: 'pv-stage-seek', role: 'slider', 'aria-label': 'Seek', onclick: onSeek }, el('div', { class: 'pv-stage-seek-track' }, refs.fill));
    refs.now = el('span', { class: 'pv-stage-time', text: '0:00' });
    refs.total = el('span', { class: 'pv-stage-time', text: '0:00' });
    refs.playIcon = el('span', { class: 'pv-ico' }, svg(ICONS.play, 26));
    const btn = (label, icon, fn, cls = '') =>
      el('button', { class: `pv-round-btn ${cls}`, type: 'button', 'aria-label': label, title: label, onclick: fn }, icon);

    root = el(
      'div',
      { id: 'pv-stage', class: 'pv-stage pv-ui', hidden: true, role: 'dialog', 'aria-label': 'Now playing' },
      el('div', { class: 'pv-stage-bg' }, refs.mosaic, el('div', { class: 'pv-stage-tint' })),
      refs.ghost,
      el('div', { class: 'pv-stage-top' },
        el('span', { class: 'pv-stage-kicker', text: 'now playing' }),
        el('button', { class: 'pv-text-btn', type: 'button', onclick: () => PV.stage.close(), text: 'close' })
      ),
      el('div', { class: 'pv-stage-main' },
        el('div', { class: 'pv-stage-left' }, refs.art, el('div', { class: 'pv-stage-meta' }, refs.artist, refs.title, refs.album)),
        refs.lyrics
      ),
      refs.viz,
      el('div', { class: 'pv-stage-bar' },
        refs.seek,
        el('div', { class: 'pv-stage-controls' },
          refs.now,
          el('div', { class: 'pv-stage-buttons' },
            btn('Previous', svg(ICONS.prev, 20), () => PV.player.prev()),
            btn('Play or pause', refs.playIcon, () => PV.player.toggle(), 'pv-round-btn-lg'),
            btn('Next', svg(ICONS.next, 20), () => PV.player.next())
          ),
          refs.total
        )
      )
    );
    document.body.append(root);
  };

  function onSeek(e) {
    const { dur } = PV.time();
    if (!dur) return;
    const box = refs.seek.getBoundingClientRect();
    PV.player.seek(((e.clientX - box.left) / box.width) * dur);
  }

  const renderMosaic = () => {
    // current cover, then the queue, then listening history
    const arts = [];
    const t = PV.track;
    if (t && t.art) arts.push(t.art);
    for (const img of document.querySelectorAll('ytmusic-player-queue-item img')) {
      if (img.src && img.src.startsWith('http')) arts.push(img.src);
      if (arts.length > 30) break;
    }
    arts.push(...PV.stats.recentArt(24));
    const unique = [...new Set(arts)].slice(0, 48);
    refs.mosaic.replaceChildren();
    if (!unique.length) return;
    // repeat what we have so the wall is always full
    for (let i = 0; i < 48; i++) {
      const tile = el('div', { class: 'pv-mosaic-tile' });
      tile.style.backgroundImage = `url("${PV.hiRes(unique[i % unique.length], 400)}")`;
      refs.mosaic.append(tile);
    }
  };

  const renderTrack = () => {
    const t = PV.track;
    if (!t || !root) return;
    refs.artist.textContent = t.artist || 'unknown artist';
    refs.ghost.textContent = (t.artist || t.title || '').split(',')[0];
    refs.title.textContent = t.title;
    refs.album.textContent = t.album || '';
    const art = PV.settings.hiResArt ? PV.hiRes(t.art) : t.art;
    if (art && refs.art.src !== art) refs.art.src = art;
    renderMosaic();
    loadLyrics();
  };

  const showLyricMessage = (text) => {
    refs.lines.replaceChildren(el('div', { class: 'pv-lyr-msg', text }));
    refs.lines.style.transform = '';
  };

  // While the lyrics are being looked up, grey lines stand where they will appear, so
  // the column does not jump when they arrive. The words are there for screen readers.
  const showLyricPlaceholder = () => {
    const widths = [62, 88, 74, 94, 55, 80];
    const lines = widths.map((w) => {
      const line = el('span');
      line.style.width = `${w}%`;
      return line;
    });
    refs.lines.replaceChildren(el('div', { class: 'pv-lyr-skel', role: 'status', 'aria-label': 'Finding lyrics' }, lines));
    refs.lines.style.transform = '';
  };

  const loadLyrics = async () => {
    const t = PV.track;
    if (!t) return;
    if (!PV.settings.lyrics) {
      lyr = null;
      lyrKey = '';
      root.classList.add('pv-stage-nolyrics');
      return;
    }
    root.classList.remove('pv-stage-nolyrics');
    if (lyrKey === t.key && lyr) return;
    lyrKey = t.key;
    lyr = null;
    activeLine = -1;
    showLyricPlaceholder();
    const found = await PV.lyrics.get(t);
    if (!PV.track || PV.track.key !== t.key) return; // track changed while we waited
    lyr = found;
    if (!found) {
      showLyricMessage('no lyrics found for this track');
      return;
    }
    refs.lines.replaceChildren();
    refs.lines.style.transform = '';
    if (found.synced.length) {
      found.synced.forEach((line, i) => {
        refs.lines.append(
          el('button', { class: 'pv-lyr-line', type: 'button', 'data-i': i, onclick: () => PV.player.seek(line.t), text: line.text || '♪' })
        );
      });
      refs.lyrics.classList.remove('pv-lyr-plain');
    } else {
      found.plain.split(/\r?\n/).forEach((line) => refs.lines.append(el('div', { class: 'pv-lyr-line pv-lyr-static', text: line || ' ' })));
      refs.lyrics.classList.add('pv-lyr-plain');
    }
    syncLyrics(true);
  };

  const syncLyrics = (force) => {
    if (!lyr || !lyr.synced.length) return;
    const now = PV.time().pos + 0.25;
    let idx = -1;
    for (let i = 0; i < lyr.synced.length; i++) {
      if (lyr.synced[i].t <= now) idx = i;
      else break;
    }
    if (idx === activeLine && !force) return;
    activeLine = idx;
    const kids = refs.lines.children;
    for (let i = 0; i < kids.length; i++) {
      kids[i].classList.toggle('pv-lyr-on', i === idx);
      kids[i].classList.toggle('pv-lyr-past', i < idx);
    }
    const target = kids[Math.max(idx, 0)];
    if (target) {
      const offset = target.offsetTop + target.offsetHeight / 2 - refs.lyrics.clientHeight * 0.42;
      refs.lines.style.transform = `translateY(${-Math.max(0, offset)}px)`;
    }
  };

  const renderTime = () => {
    if (!root) return;
    const { pos, dur: d } = PV.time();
    refs.fill.style.transform = `scaleX(${d ? Math.min(1, pos / d) : 0})`;
    refs.now.textContent = PV.fmtTime(pos);
    refs.total.textContent = PV.fmtTime(d);
    syncLyrics(false);
  };

  const renderPlayState = () => {
    const v = PV.video();
    if (!root) return;
    refs.playIcon.replaceChildren(svg(v && !v.paused ? ICONS.pause : ICONS.play, 26));
  };

  // spectrum: flat bars along the bottom edge, in the accent gradient. It is constant
  // motion, so it stays off for anyone who has asked their system to reduce motion.
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const drawViz = () => {
    raf = 0;
    if (!open) return;
    const canvas = refs.viz;
    const analyser = PV.settings.visualizer && PV.audio.active && !calm.matches ? PV.audio.analyser : null;
    canvas.hidden = !analyser;
    if (analyser) {
      const dpr = Math.min(2, devicePixelRatio || 1);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const g = canvas.getContext('2d');
      const bins = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(bins);
      g.clearRect(0, 0, canvas.width, canvas.height);
      const style = getComputedStyle(document.documentElement);
      const grad = g.createLinearGradient(0, 0, canvas.width, 0);
      grad.addColorStop(0, style.getPropertyValue('--pv-a1').trim() || '#f10da2');
      grad.addColorStop(1, style.getPropertyValue('--pv-a2').trim() || '#f58220');
      g.fillStyle = grad;
      const count = 72;
      const gap = 3 * dpr;
      const bw = (canvas.width - gap * (count - 1)) / count;
      for (let i = 0; i < count; i++) {
        const bin = bins[Math.floor(Math.pow(i / count, 1.6) * (bins.length * 0.8))] / 255;
        const bh = Math.max(2 * dpr, bin * canvas.height);
        g.fillRect(i * (bw + gap), canvas.height - bh, bw, bh);
      }
    }
    raf = requestAnimationFrame(drawViz);
  };

  PV.stage = {
    get isOpen() {
      return open;
    },
    open() {
      if (!root) build();
      open = true;
      root.hidden = false;
      // next frame so the entrance transition runs
      requestAnimationFrame(() => root.classList.add('pv-open'));
      renderTrack();
      renderTime();
      renderPlayState();
      if (!raf) raf = requestAnimationFrame(drawViz);
    },
    close() {
      if (!root || !open) return;
      open = false;
      root.classList.remove('pv-open');
      setTimeout(() => {
        if (!open) root.hidden = true;
      }, 260);
    },
    toggle() {
      open ? PV.stage.close() : PV.stage.open();
    },
    start() {
      PV.on('track', () => open && PV.safe('stage.track', renderTrack));
      PV.on('trackmeta', () => open && PV.safe('stage.track', renderTrack));
      PV.on('video:timeupdate', () => open && PV.safe('stage.time', renderTime));
      PV.on('video:play', () => PV.safe('stage.play', renderPlayState));
      PV.on('video:pause', () => PV.safe('stage.play', renderPlayState));
      PV.on('settings', (patch) => {
        if (open && ('lyrics' in patch || 'hiResArt' in patch)) PV.safe('stage.track', renderTrack);
      });
    },
  };
})();

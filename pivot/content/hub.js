// Pivot — the hub: a full-screen settings panorama with pivot sections.
(() => {
  'use strict';
  const PV = globalThis.PV;
  const { el } = PV;

  const SECTIONS = ['look', 'sound', 'now playing', 'stats', 'tweaks', 'about'];
  let root = null;
  let body = null;
  let tabs = null;
  let current = 'look';
  let open = false;
  let sleepTimerLabel = null;

  // ── controls ───────────────────────────────────────────────
  const row = (label, hint, control) =>
    el('div', { class: 'pv-row' },
      el('div', { class: 'pv-row-text' }, el('div', { class: 'pv-row-label', text: label }), hint ? el('div', { class: 'pv-row-hint', text: hint }) : null),
      control
    );

  const toggle = (key, label, hint, turnOn) => {
    const btn = el('button', {
      class: 'pv-toggle',
      type: 'button',
      role: 'switch',
      'aria-label': label,
      'aria-checked': String(!!PV.settings[key]),
      // turnOn, when given, replaces the plain switch-on (used where the browser must be asked first)
      onclick: () => (turnOn && !PV.settings[key] ? turnOn() : PV.set({ [key]: !PV.settings[key] })),
    }, el('span', { class: 'pv-toggle-knob' }));
    btn.dataset.key = key;
    return row(label, hint, el('div', { class: 'pv-toggle-wrap' }, el('span', { class: 'pv-toggle-state', text: PV.settings[key] ? 'on' : 'off' }), btn));
  };

  const slider = (key, label, hint, min, max, step, fmt) => {
    const out = el('span', { class: 'pv-slider-value', text: fmt(PV.settings[key]) });
    const fill = (v) => wrap.style.setProperty('--pv-f', String((v - min) / (max - min)));
    const input = el('input', {
      class: 'pv-slider',
      type: 'range',
      min,
      max,
      step,
      'aria-label': label,
      oninput: (e) => {
        const v = parseFloat(e.target.value);
        out.textContent = fmt(v);
        fill(v);
        PV.set({ [key]: v });
      },
    });
    input.value = PV.settings[key];
    // drawn as rising level bars, like the player's volume slider
    const shape = { levels: PV.ramp(52), height: 18, pitch: 5, barWidth: 2.5 };
    const rest = el('div', { class: 'pv-ws-rest' });
    rest.append(PV.barSvg(shape));
    const bars = el('div', { class: 'pv-ws-fill' });
    bars.append(PV.barSvg({ ...shape, paint: 'url(#pv-line-grad)' }));
    const wrap = el('div', { class: 'pv-ws' }, rest, bars, input);
    fill(PV.settings[key]);
    return row(label, hint, el('div', { class: 'pv-slider-wrap' }, wrap, out));
  };

  const choice = (key, label, hint, options) =>
    row(label, hint,
      el('div', { class: 'pv-choice', role: 'radiogroup', 'aria-label': label },
        options.map((o) =>
          el('button', {
            class: 'pv-choice-btn' + (PV.settings[key] === o ? ' pv-on' : ''),
            type: 'button',
            role: 'radio',
            'aria-checked': String(PV.settings[key] === o),
            text: o,
            onclick: () => {
              PV.set({ [key]: o });
              render();
            },
          })
        )
      )
    );

  const heading = (text) => el('h3', { class: 'pv-h3', text });
  const note = (text) => el('p', { class: 'pv-note', text });

  // ── sections ───────────────────────────────────────────────
  const look = () => [
    toggle('skin', 'metro skin', 'Restyles YouTube Music. Turn off to get the stock look back; the tools keep working.'),
    choice('theme', 'theme', 'Light is experimental: a few stock elements stay dark.', ['dark', 'black', 'light']),
    row('accent', 'Used for highlights, the progress bar and the now-playing stage.',
      el('div', { class: 'pv-swatches' },
        Object.entries(PV.ACCENTS).map(([name, pair]) => {
          const b = el('button', {
            class: 'pv-swatch' + (PV.settings.accent === name && !PV.settings.dynamicAccent ? ' pv-on' : ''),
            type: 'button',
            title: name,
            'aria-label': `${name} accent`,
            onclick: () => {
              PV.set({ accent: name, dynamicAccent: false });
              render();
            },
          });
          b.style.background = `linear-gradient(135deg, ${pair[0]}, ${pair[1]})`;
          return b;
        })
      )
    ),
    toggle('dynamicAccent', 'match the album art', 'Takes the accent from the cover of whatever is playing.'),
    toggle('lowercase', 'lowercase headings', 'Section titles, tabs and buttons. Song and album names in lists are left alone.'),
    toggle('motion', 'entrance motion', 'Shelves slide in when a page opens.'),
    choice('corners', 'corners', 'Soft is the modern look; sharp is classic Metro.', ['soft', 'sharp']),
    toggle('ambient', 'colour glow', 'Accent light behind the app and the blurred cover at the top of album and playlist pages.'),
    toggle('wave', 'waveform sliders', 'Draws the progress bar as a waveform and the volume slider as level bars, with the played part in your accent.'),
    toggle('logo', 'accent logo', 'Redraws the YouTube Music mark and the tab icon in your accent. An installed app\'s taskbar icon is set by the browser, not the page.'),
    toggle('glass', 'glass bars', 'Blurs what scrolls behind the top bar and the player bar. Turn off on slower machines.'),
    toggle('compact', 'compact track rows', 'Fits more songs on screen.'),
  ];

  const sound = () => {
    const s = PV.settings;
    const nodes = [
      toggle('audio', 'audio studio', 'Routes playback through the equaliser and effects below. Off means the sound is untouched.'),
    ];
    if (PV.audio.error && s.audio) nodes.push(el('p', { class: 'pv-warn', text: PV.audio.error }));
    nodes.push(
      heading('moods'),
      el('div', { class: 'pv-tiles pv-tiles-sm' },
        Object.keys(PV.audio.MOODS).map((name) =>
          el('button', {
            class: 'pv-tile pv-tile-btn',
            type: 'button',
            text: name,
            onclick: () => {
              PV.set({ audio: true, ...PV.audio.MOODS[name] });
              render();
            },
          })
        )
      ),
      heading('equaliser'),
      el('div', { class: 'pv-choice pv-choice-wrap' },
        Object.keys(PV.audio.EQ_PRESETS).map((name) =>
          el('button', {
            class: 'pv-choice-btn' + (s.eqPreset === name ? ' pv-on' : ''),
            type: 'button',
            text: name,
            onclick: () => {
              PV.set({ eqPreset: name, eq: PV.audio.EQ_PRESETS[name].slice() });
              render();
            },
          })
        )
      ),
      el('div', { class: 'pv-eq' },
        PV.audio.FREQS.map((f, i) => {
          const val = el('span', { class: 'pv-eq-val', text: (s.eq[i] > 0 ? '+' : '') + s.eq[i] });
          const input = el('input', {
            class: 'pv-slider pv-eq-slider',
            type: 'range',
            min: -12,
            max: 12,
            step: 1,
            'aria-label': `${f} hertz`,
            oninput: (e) => {
              const eq = PV.settings.eq.slice();
              eq[i] = parseInt(e.target.value, 10);
              val.textContent = (eq[i] > 0 ? '+' : '') + eq[i];
              PV.set({ eq, eqPreset: 'custom' });
            },
          });
          input.value = s.eq[i];
          return el('div', { class: 'pv-eq-band' }, val, input, el('span', { class: 'pv-eq-freq', text: f >= 1000 ? f / 1000 + 'k' : String(f) }));
        })
      ),
      slider('preamp', 'preamp', 'Lower this if a boosted equaliser starts to distort.', -12, 12, 1, (v) => `${v > 0 ? '+' : ''}${v} dB`),
      heading('effects'),
      slider('speed', 'speed', null, 0.5, 1.5, 0.05, (v) => `${v.toFixed(2)}×`),
      toggle('lockPitch', 'keep pitch when changing speed', 'Off gives the classic slowed / sped-up sound.'),
      slider('reverb', 'reverb', null, 0, 0.8, 0.05, (v) => `${Math.round(v * 100)}%`),
      slider('width', 'stereo width', '100% is the original mix.', 0, 2, 0.05, (v) => `${Math.round(v * 100)}%`),
      toggle('normalize', 'volume leveller', 'Evens out quiet and loud tracks.'),
      slider('fade', 'fade in / out', 'Eases each track in and out.', 0, 8, 0.5, (v) => (v ? `${v} s` : 'off'))
    );
    return nodes;
  };

  const nowPlaying = () => {
    sleepTimerLabel = el('span', { class: 'pv-row-hint', text: PV.sleep.describe() });
    return [
      el('div', { class: 'pv-tiles' },
        el('button', {
          class: 'pv-tile pv-tile-accent pv-tile-btn',
          type: 'button',
          onclick: () => {
            PV.hub.close();
            PV.stage.open();
          },
        }, el('span', { class: 'pv-tile-big', text: 'open the stage' }), el('span', { class: 'pv-tile-sub', text: 'alt + n' })),
        PV.mini.supported
          ? el('button', {
              class: 'pv-tile pv-tile-btn',
              type: 'button',
              onclick: () => {
                PV.hub.close();
                PV.mini.toggle();
              },
            }, el('span', { class: 'pv-tile-big', text: 'pop-out player' }), el('span', { class: 'pv-tile-sub', text: 'alt + m · stays over other apps' }))
          : null
      ),
      toggle('island', 'mini player on other tabs', 'A small pill on your other tabs that opens into the mini player when you point at it. Drag it where you want it; it stays there. The first time you turn it on, the browser asks to let Pivot run on other sites; Pivot only draws the pill there and reads nothing from those pages.',
        () => chrome.runtime.sendMessage({ type: 'pv:pill-on' }, () => void chrome.runtime.lastError)),
      toggle('lyrics', 'lyrics', 'Synced lyrics on the stage and in the mini player, looked up on lrclib.net. Only the track title, artist, album and length are sent.'),
      toggle('visualizer', 'spectrum', 'Bars along the bottom of the stage. Needs the audio studio turned on.'),
      toggle('hiResArt', 'high-resolution cover', 'Loads a larger copy of the cover for the stage.'),
      heading('sleep timer'),
      el('div', { class: 'pv-row' },
        el('div', { class: 'pv-row-text' }, el('div', { class: 'pv-row-label', text: 'pause the music after' }), sleepTimerLabel),
        el('div', { class: 'pv-choice' },
          [['off', 0], ['15 min', 15], ['30 min', 30], ['60 min', 60], ['end of track', -1]].map(([label, mins]) =>
            el('button', {
              class: 'pv-choice-btn' + (PV.sleep.mode === mins ? ' pv-on' : ''),
              type: 'button',
              text: label,
              onclick: () => {
                PV.sleep.set(mins);
                render();
              },
            })
          )
        )
      ),
    ];
  };

  const artTile = (art) => {
    const t = el('span', { class: 'pv-list-art' });
    if (art) t.style.backgroundImage = `url("${PV.hiRes(art, 120)}")`;
    return t;
  };

  const stats = () => {
    const s = PV.stats.summary();
    const maxDay = Math.max(1, ...s.days.map((d) => d.ms));
    const list = (items, primary, secondary) =>
      items.length
        ? el('ol', { class: 'pv-list' },
            items.map((it, i) =>
              el('li', { class: 'pv-list-item' },
                el('span', { class: 'pv-list-rank', text: String(i + 1).padStart(2, '0') }),
                artTile(it.art),
                el('span', { class: 'pv-list-text' }, el('span', { class: 'pv-list-primary', text: primary(it) }), el('span', { class: 'pv-list-secondary', text: secondary(it) }))
              )
            )
          )
        : note('Nothing yet — play a few songs and check back.');
    return [
      toggle('stats', 'keep listening stats', 'Stored only in this browser. Nothing is uploaded.'),
      el('div', { class: 'pv-tiles' },
        el('div', { class: 'pv-tile pv-tile-accent' }, el('span', { class: 'pv-tile-big', text: PV.fmtDuration(s.totalMs) }), el('span', { class: 'pv-tile-sub', text: 'total listening' })),
        el('div', { class: 'pv-tile' }, el('span', { class: 'pv-tile-big', text: PV.fmtDuration(s.todayMs) }), el('span', { class: 'pv-tile-sub', text: 'today' })),
        el('div', { class: 'pv-tile' }, el('span', { class: 'pv-tile-big', text: String(s.plays) }), el('span', { class: 'pv-tile-sub', text: 'plays' })),
        el('div', { class: 'pv-tile' }, el('span', { class: 'pv-tile-big', text: String(s.trackCount) }), el('span', { class: 'pv-tile-sub', text: 'different songs' }))
      ),
      heading('last seven days'),
      el('div', { class: 'pv-days' },
        s.days.map((d) => {
          const bar = el('span', { class: 'pv-day-bar' });
          bar.style.height = `${Math.round((d.ms / maxDay) * 100)}%`;
          return el('div', { class: 'pv-day', title: PV.fmtDuration(d.ms) }, el('div', { class: 'pv-day-track' }, bar), el('span', { class: 'pv-day-label', text: d.label }));
        })
      ),
      el('div', { class: 'pv-columns' },
        el('div', {}, heading('top songs'), list(s.topTracks, (t) => t.title, (t) => `${t.artist} · ${t.plays} plays · ${PV.fmtDuration(t.ms)}`)),
        el('div', {}, heading('top artists'), list(s.topArtists, (a) => a.name, (a) => `${a.plays} plays · ${PV.fmtDuration(a.ms)}`)),
        el('div', {}, heading('recently played'), list(s.history.slice(0, 8), (h) => h.title, (h) => `${h.artist} · ${new Date(h.at).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`))
      ),
      el('div', { class: 'pv-actions' },
        el('button', {
          class: 'pv-btn',
          type: 'button',
          text: 'clear stats',
          onclick: (e) => {
            const b = e.currentTarget;
            if (b.dataset.armed) {
              PV.stats.clear().then(render);
            } else {
              b.dataset.armed = '1';
              b.textContent = 'click again to clear everything';
            }
          },
        })
      ),
    ];
  };

  const tweaks = () => [
    toggle('hideUpgrade', 'hide upgrade prompts', 'Removes the Premium banners and the sidebar upgrade entry.'),
    toggle('hideCast', 'hide the cast button'),
    toggle('hideDislike', 'hide the dislike button'),
    toggle('hidePreview', 'hide the floating cover', 'The small cover or video that floats in the corner while the player page is closed. The arrow in the player bar opens the page again.'),
    toggle('notify', 'song change alerts', 'A desktop notification when a new track starts.'),
    toggle('shortcuts', 'keyboard shortcuts'),
    el('dl', { class: 'pv-keys' },
      [['alt + p', 'open or close this hub'], ['alt + n', 'open or close the now-playing stage'], ['esc', 'close whichever is open']].flatMap(([k, d]) => [el('dt', { text: k }), el('dd', { text: d })])
    ),
  ];

  const about = () => [
    el('p', { class: 'pv-lead', text: 'pivot is a Metro-style skin and toolkit for YouTube Music.' }),
    note('It only changes how the page looks and behaves in your browser. Your settings and listening stats stay in this browser’s extension storage.'),
    note('Lyrics come from lrclib.net, a free public lyrics database. Turning lyrics off stops those lookups.'),
    note('Not affiliated with YouTube, Google or Microsoft.'),
    el('div', { class: 'pv-actions' },
      el('button', {
        class: 'pv-btn',
        type: 'button',
        text: 'reset all settings',
        onclick: () => {
          PV.set({ ...PV.DEFAULTS });
          render();
        },
      })
    ),
  ];

  const RENDER = { look, sound, 'now playing': nowPlaying, stats, tweaks, about };

  function render() {
    if (!root) return;
    for (const b of tabs.children) {
      const on = b.dataset.section === current;
      b.classList.toggle('pv-on', on);
      b.setAttribute('aria-selected', String(on));
    }
    const keepScroll = body.dataset.section === current ? body.scrollTop : 0;
    body.dataset.section = current;
    body.replaceChildren(...RENDER[current]().flat().filter(Boolean));
    body.scrollTop = keepScroll;
  }

  // Reflect outside changes (popup, another tab) without rebuilding while a slider is dragged.
  const refreshControls = () => {
    if (!open) return;
    for (const t of body.querySelectorAll('.pv-toggle')) {
      const on = !!PV.settings[t.dataset.key];
      t.setAttribute('aria-checked', String(on));
      const state = t.parentElement.querySelector('.pv-toggle-state');
      if (state) state.textContent = on ? 'on' : 'off';
    }
  };

  const build = () => {
    tabs = el('div', { class: 'pv-pivots', role: 'tablist' },
      SECTIONS.map((name) =>
        el('button', {
          class: 'pv-pivot',
          type: 'button',
          role: 'tab',
          'data-section': name,
          text: name,
          onclick: () => {
            current = name;
            body.classList.remove('pv-swap');
            void body.offsetWidth; // restart the slide animation
            body.classList.add('pv-swap');
            render();
          },
        })
      )
    );
    body = el('div', { class: 'pv-hub-body pv-swap' });
    root = el('div', { id: 'pv-hub', class: 'pv-hub pv-ui', hidden: true, role: 'dialog', 'aria-label': 'Pivot settings' },
      el('div', { class: 'pv-hub-head' },
        el('h2', { class: 'pv-hub-title', text: 'pivot' }),
        el('button', { class: 'pv-text-btn', type: 'button', text: 'close', onclick: () => PV.hub.close() })
      ),
      tabs,
      body
    );
    document.body.append(root);
  };

  PV.hub = {
    get isOpen() {
      return open;
    },
    open(section) {
      if (!root) build();
      if (section && RENDER[section]) current = section;
      open = true;
      root.hidden = false;
      requestAnimationFrame(() => root.classList.add('pv-open'));
      render();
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
      open ? PV.hub.close() : PV.hub.open();
    },
    start() {
      PV.on('settings', (patch) => {
        if (!open) return;
        // structural changes need a rebuild; value changes just refresh the switches
        if ('audio' in patch || 'theme' in patch || 'accent' in patch || 'dynamicAccent' in patch || 'corners' in patch) render();
        else refreshControls();
      });
      PV.on('stats', () => open && current === 'stats' && render());
      setInterval(() => {
        if (open && current === 'now playing' && sleepTimerLabel) sleepTimerLabel.textContent = PV.sleep.describe();
      }, 1000);
    },
  };
})();

// Pivot — boot. Runs at document_start so the skin is on before the first paint.
// Defines the settings model shared by every other content script.
(() => {
  'use strict';
  const PV = (globalThis.PV = globalThis.PV || {});

  PV.DEFAULTS = {
    // look
    skin: true,
    theme: 'dark', // dark | black | light
    accent: 'magenta',
    dynamicAccent: true, // the accent comes from the cover of what is playing
    lowercase: true,
    motion: true,
    ambient: true,
    glass: true,
    logo: true,
    wave: true,
    corners: 'soft', // soft | sharp
    compact: false,
    // tweaks
    hideCast: false,
    hideUpgrade: true,
    hideDislike: false,
    hidePreview: true, // the cover that floats in the corner while the player page is closed
    notify: false,
    shortcuts: true,
    stats: true,
    // now playing
    lyrics: true,
    visualizer: true,
    hiResArt: true,
    island: false, // needs the optional all-sites access; turned on from the hub
    // sound
    audio: false,
    eqPreset: 'flat',
    eq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    preamp: 0,
    speed: 1,
    lockPitch: true,
    reverb: 0,
    width: 1,
    normalize: false,
    fade: 0,
  };

  // Two-stop accents: the first colour is the solid accent, the pair makes the gradient.
  PV.ACCENTS = {
    magenta: ['#f10da2', '#f58220'],
    crimson: ['#e51400', '#fa6800'],
    amber: ['#f0a30a', '#e3c800'],
    lime: ['#60a917', '#a4c400'],
    teal: ['#00aba9', '#1ba1e2'],
    cobalt: ['#0050ef', '#00aba9'],
    violet: ['#aa00ff', '#f472d0'],
    steel: ['#9aa0a6', '#ffffff'],
  };

  PV.MIRROR_KEY = 'pv:settings';
  PV.dynamicPair = null; // set by main.js when "match album art" is on

  PV.applyRoot = (s) => {
    const root = document.documentElement;
    if (!root) return;
    const flag = (name, on) => (on ? root.setAttribute(name, '') : root.removeAttribute(name));
    flag('data-pivot', s.skin);
    root.setAttribute('data-pv-theme', s.theme);
    flag('data-pv-lower', s.lowercase);
    flag('data-pv-motion', s.motion);
    flag('data-pv-ambient', s.ambient);
    flag('data-pv-glass', s.glass);
    flag('data-pv-logo', s.logo);
    flag('data-pv-wave', s.wave);
    root.setAttribute('data-pv-corners', s.corners);
    flag('data-pv-compact', s.compact);
    flag('data-pv-hide-cast', s.hideCast);
    flag('data-pv-hide-upgrade', s.hideUpgrade);
    flag('data-pv-hide-dislike', s.hideDislike);
    flag('data-pv-hide-preview', s.hidePreview);
    const pair = (s.dynamicAccent && PV.dynamicPair) || PV.ACCENTS[s.accent] || PV.ACCENTS.magenta;
    root.style.setProperty('--pv-a1', pair[0]);
    root.style.setProperty('--pv-a2', pair[1]);
  };

  let settings = { ...PV.DEFAULTS };
  try {
    const raw = localStorage.getItem(PV.MIRROR_KEY);
    if (raw) settings = { ...settings, ...JSON.parse(raw) };
  } catch (e) {
    /* first run, or storage blocked: defaults are fine */
  }
  PV.settings = settings;
  PV.applyRoot(settings);
})();

// Pivot — page bridge. Runs in the page's own JavaScript world, which is the only
// place YouTube Music's volume slider can be driven so that its UI, its saved volume
// and the actual sound all stay in step, and where a seek can be given as a position
// within the current track. It does nothing but answer these two events.
(() => {
  'use strict';
  document.documentElement.dataset.pvBridge = '1';
  document.addEventListener('pv:seek', (e) => {
    const n = Number(e.detail);
    const player = document.querySelector('#movie_player');
    if (player && typeof player.seekTo === 'function' && Number.isFinite(n)) player.seekTo(n, true);
  });
  document.addEventListener('pv:set-volume', (e) => {
    const n = Math.max(0, Math.min(100, Math.round(Number(e.detail))));
    if (!Number.isFinite(n)) return;
    // the long-standing player bar: a Polymer slider
    const slider = document.querySelector('ytmusic-player-bar #volume-slider');
    if (slider) {
      slider.value = n;
      slider.dispatchEvent(new CustomEvent('change', { bubbles: true }));
      return;
    }
    // the newer player bar: a plain range input, which only notices typed-in values
    // when they are set through the native setter and announced with input events
    const input = document.querySelector('ytmusic-miniplayer .ytMusicMiniPlayerVolumePopup input[type="range"]');
    if (!input) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(n));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
})();

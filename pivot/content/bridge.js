// Pivot — page bridge. Runs in the page's own JavaScript world, which is the only
// place YouTube Music's volume slider can be driven so that its UI, its saved volume
// and the actual sound all stay in step, where a seek can be given as a position
// within the current track, and where a playlist row's own "remove from playlist"
// menu entry can be told apart from the others. It does nothing but answer these
// three events.
(() => {
  'use strict';
  document.documentElement.dataset.pvBridge = '1';

  // ── remove one row from the playlist being shown ───────────────────────────
  // The playlist tool marks a row and asks for it to go. This opens that row's own
  // menu and presses YouTube Music's own "remove from playlist" entry, so the page
  // makes the change exactly as if the user had clicked it. The entry is recognised
  // by what it does, not by its label, so it works in every language. A playlist
  // that cannot be edited (someone else's, or signed out) has no such entry, and
  // nothing is pressed.
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const removalOf = (renderer) => {
    const edit = renderer && renderer.serviceEndpoint && renderer.serviceEndpoint.playlistEditEndpoint;
    const action = edit && (edit.actions || []).find((a) => a.action === 'ACTION_REMOVE_VIDEO');
    return action || null;
  };
  const openDropdown = () => {
    for (const d of document.querySelectorAll('ytmusic-popup-container tp-yt-iron-dropdown')) {
      if (getComputedStyle(d).display !== 'none') return d;
    }
    return null;
  };
  const closeDropdown = () => {
    const d = openDropdown();
    if (d && typeof d.close === 'function') d.close();
  };
  const removeRow = async (token) => {
    const row = document.querySelector(`ytmusic-responsive-list-item-renderer[data-pv-remove="${CSS.escape(token)}"]`);
    if (!row) return 'gone';
    const data = row.data;
    const setId = data && data.playlistItemData && data.playlistItemData.playlistSetVideoId;
    const items = (data && data.menu && data.menu.menuRenderer && data.menu.menuRenderer.items) || [];
    const editable = items.some((i) => {
      const a = removalOf(i.menuServiceItemRenderer);
      return a && (!setId || a.setVideoId === setId);
    });
    if (!editable) return 'not-editable';
    const menu = row.querySelector('ytmusic-menu-renderer');
    const button = menu && menu.querySelector(':scope > yt-button-shape button, :scope > yt-icon-button, :scope > tp-yt-paper-icon-button');
    if (!button) return 'no-menu';
    closeDropdown();
    button.click();
    let entry = null;
    for (let i = 0; i < 20 && !entry; i++) {
      await sleep(100);
      const d = openDropdown();
      if (!d) continue;
      entry = [...d.querySelectorAll('ytmusic-menu-service-item-renderer')].find((e) => {
        const a = removalOf(e.data);
        // the entry must belong to this very row, not to a menu left open by something else
        return a && (!setId || a.setVideoId === setId);
      });
    }
    if (!entry) {
      closeDropdown();
      return 'no-entry';
    }
    entry.click();
    for (let i = 0; i < 60; i++) {
      await sleep(100);
      if (!row.isConnected) return 'removed';
    }
    closeDropdown();
    return 'timeout';
  };
  let removing = Promise.resolve();
  document.addEventListener('pv:remove-row', (e) => {
    const token = String(e.detail);
    // one at a time: two menus cannot be open at once
    removing = removing
      .then(() => removeRow(token))
      .catch(() => 'error')
      .then((result) => document.dispatchEvent(new CustomEvent('pv:remove-row-done', { detail: `${token}|${result}` })));
  });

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

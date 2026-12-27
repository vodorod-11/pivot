// Pivot — background worker: lyric lookups, song-change notifications, and the pill's optional access.
'use strict';

const LRCLIB = 'https://lrclib.net/api';

async function findLyrics(q) {
  const exact = new URLSearchParams({ track_name: q.title, artist_name: q.artist });
  if (q.album) exact.set('album_name', q.album);
  if (q.duration) exact.set('duration', String(q.duration));
  try {
    const r = await fetch(`${LRCLIB}/get?${exact}`);
    if (r.ok) {
      const hit = await r.json();
      if (hit && (hit.syncedLyrics || hit.plainLyrics)) return hit;
    }
  } catch (e) {
    /* fall through to search */
  }
  const loose = new URLSearchParams({ track_name: q.title, artist_name: q.artist });
  const r = await fetch(`${LRCLIB}/search?${loose}`);
  if (!r.ok) return null;
  const list = await r.json();
  if (!Array.isArray(list) || !list.length) return null;
  // Prefer synced lyrics whose length is closest to the track that is playing.
  const score = (x) => (x.syncedLyrics ? 0 : 1000) + (q.duration ? Math.abs((x.duration || 0) - q.duration) : 0);
  return list.sort((a, b) => score(a) - score(b))[0];
}

// The pill on other tabs reads the now-playing state from in-memory session storage.
// Content scripts may only use that storage once the worker has opened it to them.
// (Firefox has no setAccessLevel; there now.js and island.js fall back to local storage.)
const sessionOpen = chrome.storage.session.setAccessLevel
  ? chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' }).catch(() => {})
  : Promise.resolve();

async function focusMusicTab() {
  const tabs = await chrome.tabs.query({ url: 'https://music.youtube.com/*' });
  const tab = tabs.find((t) => t.audible) || tabs[0];
  if (!tab) return;
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;
  if (msg.type === 'pv:wake') {
    sessionOpen.then(() => sendResponse(true));
    return true;
  }
  if (msg.type === 'pv:focus') {
    focusMusicTab().catch(() => {});
    return;
  }
  if (msg.type === 'pv:lyrics') {
    findLyrics(msg.query).then(
      (hit) => sendResponse(hit ? { syncedLyrics: hit.syncedLyrics || '', plainLyrics: hit.plainLyrics || '' } : null),
      () => sendResponse(null)
    );
    return true; // keep the channel open for the async reply
  }
  if (msg.type === 'pv:notify') {
    chrome.notifications.create('pv-track', {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/128.png'),
      title: msg.title || 'Now playing',
      message: msg.artist || '',
      silent: true,
    });
  }
});

// ── the pill on other tabs ──────────────────────────────────────
// Running on other sites is an optional permission, asked for the first time the
// "mini player on other tabs" switch is turned on. The pill's script is registered
// only while the switch is on and the access is granted.
const SETTINGS = 'pv_settings';
const ALL_SITES = { origins: ['http://*/*', 'https://*/*'] };
const PILL = {
  id: 'pv-pill',
  matches: ALL_SITES.origins,
  excludeMatches: ['https://music.youtube.com/*'],
  js: ['content/card.js', 'content/island.js'],
  runAt: 'document_idle',
  persistAcrossSessions: true,
};

const setPillSetting = async (on) => {
  const stored = await chrome.storage.local.get(SETTINGS);
  const settings = stored[SETTINGS] || {};
  if (!!settings.island === on) return;
  await chrome.storage.local.set({ [SETTINGS]: { ...settings, island: on } });
};

// Tabs that were already open get the pill straight away instead of after a reload.
const addPillToOpenTabs = async () => {
  const tabs = await chrome.tabs.query({ url: ALL_SITES.origins });
  await Promise.all(
    tabs
      .filter((t) => t.id != null && !(t.url || '').startsWith('https://music.youtube.com/'))
      .map((t) => chrome.scripting.executeScript({ target: { tabId: t.id }, files: PILL.js }).catch(() => {}))
  );
};

let pillQueue = Promise.resolve();
const syncPill = () => {
  pillQueue = pillQueue
    .then(async () => {
      const stored = await chrome.storage.local.get(SETTINGS);
      const wanted = !!(stored[SETTINGS] && stored[SETTINGS].island);
      const allowed = await chrome.permissions.contains(ALL_SITES);
      const registered = (await chrome.scripting.getRegisteredContentScripts({ ids: [PILL.id] })).length > 0;
      if (wanted && !allowed) await setPillSetting(false); // access was taken away: the switch follows
      if (wanted && allowed && !registered) {
        await chrome.scripting.registerContentScripts([PILL]);
        await addPillToOpenTabs();
      }
      if (!(wanted && allowed) && registered) await chrome.scripting.unregisterContentScripts({ ids: [PILL.id] });
    })
    .catch(() => {});
  return pillQueue;
};

const turnPillOn = async () => {
  if (await chrome.permissions.contains(ALL_SITES)) return setPillSetting(true);
  // The browser only shows its permission prompt from an extension page, after a click.
  await chrome.windows.create({ url: chrome.runtime.getURL('popup/allow.html'), type: 'popup', width: 440, height: 420, focused: true });
};

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'pv:pill-on') turnPillOn().catch(() => {});
});
chrome.permissions.onAdded.addListener((p) => {
  if ((p.origins || []).some((o) => ALL_SITES.origins.includes(o))) setPillSetting(true).then(syncPill);
});
chrome.permissions.onRemoved.addListener(syncPill);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[SETTINGS]) syncPill();
});
chrome.runtime.onInstalled.addListener(syncPill);
chrome.runtime.onStartup.addListener(syncPill);

// Where the now-playing state has to live in local storage (Firefox), nothing clears it
// when the browser closes, so a stale copy is dropped at the next start.
const dropStaleState = () => {
  if (!chrome.storage.session.setAccessLevel) chrome.storage.local.remove(['pv_now', 'pv_cmd']).catch(() => {});
};
chrome.runtime.onInstalled.addListener(dropStaleState);
chrome.runtime.onStartup.addListener(dropStaleState);

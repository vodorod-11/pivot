// Pivot — asks the browser for the optional all-sites access the pill needs. The
// browser only shows that prompt from an extension page, after a click, so the hub
// opens this small window instead of asking from inside YouTube Music.
'use strict';

const KEY = 'pv_settings';
const ACCENTS = {
  magenta: ['#f10da2', '#f58220'], crimson: ['#e51400', '#fa6800'], amber: ['#f0a30a', '#e3c800'], lime: ['#60a917', '#a4c400'],
  teal: ['#00aba9', '#1ba1e2'], cobalt: ['#0050ef', '#00aba9'], violet: ['#aa00ff', '#f472d0'], steel: ['#9aa0a6', '#ffffff'],
};
const $ = (id) => document.getElementById(id);

chrome.storage.local.get(KEY).then((stored) => {
  const pair = ACCENTS[(stored[KEY] || {}).accent] || ACCENTS.magenta;
  document.body.style.setProperty('--a1', pair[0]);
  document.body.style.setProperty('--a2', pair[1]);
});

$('no').addEventListener('click', () => window.close());
$('yes').addEventListener('click', async () => {
  let granted = false;
  try {
    granted = await chrome.permissions.request({ origins: ['http://*/*', 'https://*/*'] });
  } catch (e) {
    granted = false;
  }
  if (!granted) {
    $('status').textContent = 'Not allowed, so the pill stays off.';
    return;
  }
  // the background worker sees the new access and turns the switch on
  $('status').textContent = 'Done. The pill is on.';
  setTimeout(() => window.close(), 700);
});

// Pivot — toolbar popup: the handful of switches worth reaching in one click.
'use strict';

const KEY = 'pv_settings';
const DEFAULTS = { skin: true, theme: 'dark', accent: 'magenta', dynamicAccent: false, audio: false };
const ACCENTS = {
  magenta: ['#f10da2', '#f58220'],
  crimson: ['#e51400', '#fa6800'],
  amber: ['#f0a30a', '#e3c800'],
  lime: ['#60a917', '#a4c400'],
  teal: ['#00aba9', '#1ba1e2'],
  cobalt: ['#0050ef', '#00aba9'],
  violet: ['#aa00ff', '#f472d0'],
  steel: ['#9aa0a6', '#ffffff'],
};
const $ = (id) => document.getElementById(id);
let settings = { ...DEFAULTS };

const save = (patch) => {
  settings = { ...settings, ...patch };
  chrome.storage.local.set({ [KEY]: settings });
  render();
};

const render = () => {
  const pair = ACCENTS[settings.accent] || ACCENTS.magenta;
  document.body.style.setProperty('--a1', pair[0]);
  document.body.style.setProperty('--a2', pair[1]);
  $('skin').setAttribute('aria-checked', String(!!settings.skin));
  $('audio').setAttribute('aria-checked', String(!!settings.audio));
  for (const b of $('theme').children) b.classList.toggle('on', b.dataset.value === settings.theme);
  for (const b of $('accent').children) b.classList.toggle('on', b.dataset.value === settings.accent && !settings.dynamicAccent);
};

const musicTab = async () => {
  const tabs = await chrome.tabs.query({ url: 'https://music.youtube.com/*' });
  return tabs.find((t) => t.active) || tabs[0] || null;
};

const tell = async (message) => {
  const tab = await musicTab();
  if (!tab) {
    $('status').textContent = 'Open YouTube Music in a tab first.';
    return;
  }
  try {
    await chrome.tabs.sendMessage(tab.id, message);
    chrome.tabs.update(tab.id, { active: true });
    window.close();
  } catch (e) {
    $('status').textContent = 'Reload the YouTube Music tab, then try again.';
  }
};

const init = async () => {
  for (const name of ['dark', 'black', 'light']) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.value = name;
    b.textContent = name;
    b.addEventListener('click', () => save({ theme: name }));
    $('theme').append(b);
  }
  for (const [name, pair] of Object.entries(ACCENTS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.value = name;
    b.title = name;
    b.setAttribute('aria-label', `${name} accent`);
    b.style.background = `linear-gradient(135deg, ${pair[0]}, ${pair[1]})`;
    b.addEventListener('click', () => save({ accent: name, dynamicAccent: false }));
    $('accent').append(b);
  }
  $('skin').addEventListener('click', () => save({ skin: !settings.skin }));
  $('audio').addEventListener('click', () => save({ audio: !settings.audio }));
  $('open-hub').addEventListener('click', () => tell({ type: 'pv:open-hub' }));
  $('open-stage').addEventListener('click', () => tell({ type: 'pv:open-stage' }));

  const stored = await chrome.storage.local.get(KEY);
  settings = { ...DEFAULTS, ...(stored[KEY] || {}) };
  if (settings.accent === 'zune') settings.accent = 'magenta'; // renamed
  render();
  const tab = await musicTab();
  $('status').textContent = tab ? 'Changes apply straight away.' : 'Open YouTube Music to see it.';
};

init();

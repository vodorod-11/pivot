# Pivot — Metro UI skin & tools for YouTube Music

A browser extension that reskins [music.youtube.com](https://music.youtube.com) as a
modernised Metro: big lowercase type, pivots and one bold magenta-to-orange accent, finished
with soft corners, depth, glass bars and colour that glows through. It also adds a set of
listening tools on top.

Works in Chromium browsers (Vivaldi, Chrome, Edge, Brave) from version 121, and in Firefox
from version 140. One folder and one manifest serve both.

![Home page with the Pivot skin](store/screenshots/1-home.png)

## Install

**[Get Pivot from the Chrome Web Store](https://chromewebstore.google.com/detail/jdaokhfchpcbimehnpnmmlfinmehmmdo)**
for Chrome, Vivaldi, Edge, Brave and other Chromium browsers.

**[Get Pivot from Firefox Add-ons](https://addons.mozilla.org/firefox/addon/pivot-metro-for-youtube-music/)**
for Firefox 140 and later.

Or load it straight from this repository:

**Chromium browsers**

1. Download or clone the repository.
2. Open the extensions page: `vivaldi://extensions`, `chrome://extensions` or `edge://extensions`.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and pick the `pivot` folder.
5. Open or reload YouTube Music.

**Firefox**

1. Download or clone the repository.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on** and pick `pivot/manifest.json`.
4. Open or reload YouTube Music. A temporary add-on is removed when Firefox closes.

If another YouTube Music extension that restyles the page or processes audio is running
(SuperMusic, Velvetone, …), turn it off for YouTube Music first. Two skins fight over the
same elements, and only one extension can own the player's audio at a time.

## What it does

**Skin**
- Sidebar, chips and tabs become pivot headers; the current one is bold and in the accent gradient.
- Rounded artwork with depth, gradient play buttons, soft rows with the playing track highlighted.
- Glass top bar and player bar, and an accent glow behind the app.
- The player bar laid out like other players: the track on the left, the transport (with shuffle
  and repeat) in the centre right over the progress bar, and volume and tools on the right.
  The cover that floats in the corner while the player page is closed is hidden; "hide the
  floating cover" in the hub brings it back.
- Waveform sliders: the progress bar is a row of thin bars shaped like an audio waveform (played
  part in the accent, gliding with the song), and volume and option sliders are rising level bars.
- The YouTube Music mark and the tab icon redrawn in your accent ("accent logo" in the hub).
  An installed app's taskbar and title-bar icon belong to the browser and stay as they are.
- Themes: dark, black, light (experimental). Eight accents, or take the accent from the album art.
- Options: soft or sharp corners, lowercase headings, entrance motion, colour glow, glass bars, compact rows.

**Playlist tools** (a bar above the tracks on any playlist page)
- Search inside the playlist, sort it (title, artist, album, length, reversed), and show duplicates.
- **Remove copies:** in the duplicates view, exact copies of a track (same title, artist and
  length) can be taken out of a playlist you own, keeping the first of each. The button has
  to be held down, it goes through YouTube Music's own "remove from playlist", and it leaves
  remasters and live versions alone.
- "Load all" pulls in a long playlist without manual scrolling.
- Nothing is edited: filtering hides rows and sorting only changes the order they are drawn in.

**Mini player**
- One compact card: cover, title, like, current lyric line, seek bar, transport and volume.
- **Pill on other tabs** (off until you turn it on in the hub): while music plays, a small pill sits
  on your other tabs and opens into the card when you point at it. Drag it anywhere; the spot is
  remembered and shared by every tab. The first time you turn it on, the browser asks to let Pivot
  run on other sites.
- **Pop-out player** (button in the player bar, or `Alt+M`): the same card in an always-on-top
  window that stays over other apps, with like, seek and volume. The browser puts its own title
  bar on this window and decides where it opens. The pill hides while the pop-out is open, so
  there is only ever one mini player on screen. Chromium browsers only: Firefox does not let an
  extension draw in that kind of window, so the button is hidden there.

**Now-playing stage** (button in the player bar, or `Alt+N`)
- Full-screen view with the artist name in giant type, a cover mosaic, and transport controls.
- Synced lyrics from [LRCLIB](https://lrclib.net); click a line to jump to it.
- Spectrum bars when the audio studio is on.

**Audio studio** (off by default)
- 10-band equaliser with presets, preamp, playback speed with optional pitch lock,
  reverb, stereo width, a volume leveller and fade in / out.
- One-tap moods: slowed + reverb, sped up, concert hall, wide.

**Also**
- Listening stats kept locally: totals, last seven days, top songs and artists, history.
- Sleep timer: 15 / 30 / 60 minutes or the end of the current track.
- Hide the cast button, the dislike button and upgrade prompts.
- Optional desktop alert on song change.

Open everything from the **pivot** button at the top right of YouTube Music, `Alt+P`,
or the toolbar popup.

## YouTube Music's two player bars

YouTube Music is trying out a new player bar on some visitors (transport in the middle, time
on the right) alongside the long-standing one. Which one you get is YouTube's choice and can
change. Pivot supports both: waveform, transport, hearts, the stage and the mini player work
the same on either. On the new bar the shuffle and repeat icons keep YouTube's own drawing.

## Privacy

- Settings and stats live in the browser's extension storage on this machine.
- The only network request the extension makes is the lyrics lookup to lrclib.net, which
  sends the track title, artist, album and length. Turning lyrics off stops it.
- Pivot only runs on music.youtube.com unless you turn on "mini player on other tabs". That
  switch asks the browser for access to other sites, which is needed to draw the pill there.
  The pill script only draws its own element; it does not read the page. Turn the switch off
  and the script is removed again.

The full policy is in [PRIVACY.md](PRIVACY.md).

## Not included (yet)

Things other YouTube Music extensions offer that this one does not: ad blocking, true
crossfade between tracks, pitch shifting independent of speed, playlist folders, Discord
presence and custom shortcut editing.

## Layout

```
pivot/                the extension (load this folder unpacked)
  manifest.json
  background.js        lyric lookups, notifications, the pill's optional access
  content/boot.js      settings model, applies the skin before first paint
  content/skin.css     the Metro skin (scoped to html[data-pivot])
  content/ui.css       hub, stage and button styles
  content/core.js      storage, events, track detection
  content/audio.js     Web Audio graph
  content/lyrics.js    LRCLIB client
  content/stats.js     listening stats
  content/stage.js     now-playing stage
  content/card.js      the mini player card (shared by the pill and the mini window)
  content/island.js    the pill on other tabs
  content/now.js       now-playing state shared with the pill
  content/mini.js      mini window
  content/bridge.js    page-side helper for the volume slider, seeking and playlist removal
  content/playlist.js  playlist search, sort, duplicates, removing copies
  content/hub.js       settings hub
  content/main.js      wiring, sleep timer, shortcuts, album-art accent
  popup/               toolbar popup, and the window that asks for the pill's access
  icons/
store/                Chrome Web Store listing text, screenshots and promo tile
```

## Licence

[MIT](LICENSE).

YouTube Music is a trademark of Google LLC. Pivot is an independent project and is not
affiliated with or endorsed by YouTube, Google or Microsoft.

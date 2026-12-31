# Chrome Web Store listing

Text to paste into the Developer Dashboard. Files to upload are in this folder and in
`dist/` (built package).

## Store listing tab

**Name** (taken from the manifest): Pivot — Metro skin & tools for YouTube Music

**Summary** (taken from the manifest description):
A modern Metro UI skin for YouTube Music with a now-playing stage, synced lyrics, mini player, playlist tools, equaliser and stats.

**Category:** Entertainment (or Tools)

**Language:** English

**Description:**

Pivot gives YouTube Music a modern Metro look: big lowercase type, pivot headers, one bold
accent gradient, soft corners and glass bars. On top of the skin it adds the tools a music
player should have.

SKIN
• Sidebar, chips and tabs become pivot headers
• Player bar with the transport centred over a waveform progress bar that glides with the song
• Level-bar volume and sliders
• Heart and broken-heart like buttons, redrawn transport controls
• Dark, black and light themes, eight accents, or take the accent from the album art
• Soft or sharp corners, glass bars, compact rows

NOW PLAYING
• Full-screen stage with the artist in giant type and a cover mosaic
• Synced lyrics from LRCLIB; click a line to jump to it
• Spectrum bars

MINI PLAYER
• Pop-out player that stays on top of other apps
• Optional pill on your other tabs that opens into a mini player when you point at it

PLAYLIST TOOLS
• Search inside a playlist, sort it, find duplicates and remove exact copies, load long playlists in one go

AUDIO STUDIO
• 10-band equaliser with presets, playback speed, reverb, stereo width, volume leveller,
  fade in and out

ALSO
• Listening stats kept on your device
• Sleep timer
• Hide the cast button, the dislike button and upgrade prompts

PRIVACY
Pivot has no account, no analytics and no ads. Settings and stats stay in your browser.
The only request it makes is the lyrics lookup to lrclib.net (track title, artist, album
and length). It runs only on music.youtube.com unless you turn on the mini player on
other tabs, which asks for access first.

Open the settings from the "pivot" button at the top right of YouTube Music, Alt+P, or the
toolbar icon.

YouTube Music is a trademark of Google LLC. Pivot is an independent project and is not
affiliated with or endorsed by YouTube or Google.

**Graphics:**
- Store icon: `pivot/icons/128.png`
- Screenshots (1280×800): the five files in `store/screenshots/`
- Small promo tile (440×280): `store/promo-440x280.png`

**Homepage URL:** https://github.com/vodorod-11/pivot

**Support URL:** https://github.com/vodorod-11/pivot/issues

## Privacy tab

**Single purpose:**
Pivot restyles the YouTube Music web player and adds listening tools to it (now-playing
view with lyrics, mini player, playlist tools, equaliser, listening stats).

**Permission justifications:**

- `storage` — saves the user's settings, the mini-player position and local listening
  stats, and shares the now-playing state between the YouTube Music tab and the mini
  player.
- `notifications` — optional "song changed" desktop alert, off by default.
- `scripting` — registers the mini-player pill script only after the user turns on "mini
  player on other tabs" and grants access, and removes it when the user turns it off.
- Host permission `https://music.youtube.com/*` — the page the extension restyles and
  controls.
- Host permission `https://lrclib.net/*` — fetches lyrics for the playing track from the
  LRCLIB public API.
- Optional host permissions `http://*/*`, `https://*/*` — requested at runtime only when
  the user enables "mini player on other tabs". Used solely to draw a small mini-player
  pill (inside a closed shadow root) on the user's other tabs. The script does not read
  or modify page content.

**Remote code:** No. All code is in the package.

**Data usage:** Pivot's developer receives no data. The one outbound request sends the
playing track's title, artist, album and length to lrclib.net to fetch lyrics. If the
form is read strictly, that is "Website content"; tick it and describe it as above. Leave
every other category unticked, and certify the three statements (no selling, no unrelated
use, no creditworthiness use).

**Privacy policy URL:** https://github.com/vodorod-11/pivot/blob/main/PRIVACY.md

## Distribution tab

Free, all regions, public.

# Firefox Add-ons (addons.mozilla.org) listing

The same package as the Chrome Web Store: `dist/pivot-<version>.zip`. The code is plain
JavaScript and CSS with no build step, so no separate source upload is needed; if asked,
answer "No" to "Do you use any of the following: code generators, minifiers, bundlers".

**Name:** Pivot — Metro skin & tools for YouTube Music

**Summary** (250 characters at most):
A modern Metro UI skin for YouTube Music with a now-playing stage, synced lyrics, a mini
player on your other tabs, playlist tools, an equaliser and listening stats.

**Description:** the Chrome description above, with the "Pop-out player" line removed
(Firefox does not let an extension draw in that window, so Pivot hides it there).

**Categories:** Appearance; Photos, Music & Videos

**Homepage:** https://github.com/vodorod-11/pivot

**Support site:** https://github.com/vodorod-11/pivot/issues

**Licence:** MIT

**Privacy policy:** paste the text of `PRIVACY.md`, or link to
https://github.com/vodorod-11/pivot/blob/main/PRIVACY.md

**Data collection** (declared in the manifest, shown by Firefox at install): "website
content". The one thing sent is the playing track's title, artist, album and length, to
lrclib.net, to fetch lyrics.

**Notes for reviewers:**

Pivot restyles music.youtube.com and adds listening tools. No account is needed to test:
open https://music.youtube.com and play any song.

- All code is in the package, unminified. No remote code, no analytics.
- Network: only https://lrclib.net/api (lyrics lookup from the background script).
- `content/bridge.js` runs in the page world. It handles three events only: seeking through
  the page's own player, setting the page's own volume slider, and pressing the page's own
  "remove from playlist" menu entry for a row the user chose to remove in the playlist tool.
- `scripting` and the optional `http://*/*`, `https://*/*` access are used only for the
  optional "mini player on other tabs": the hub switch opens `popup/allow.html`, which
  calls `permissions.request`; `background.js` then registers `content/island.js`, which
  draws a small pill in a closed shadow root and reads nothing from the page. Turning the
  switch off unregisters it.
- `background.service_worker` is there for Chromium; Firefox uses `background.scripts`.

# Changelog

Each version here matches a release on GitHub with the same zip that goes to the
Chrome Web Store and Firefox Add-ons.

## 1.0.3 (2026-12-31)

**Playlist tool**
- **Remove copies:** in the duplicates view, exact copies of a track (same title, artist and
  length) can be removed from a playlist you own, keeping the first of each. The button has
  to be held down for about a second; a click does nothing. It uses YouTube Music's own
  "remove from playlist". Remasters, live versions and other variants are never removed.
- "Load all" shows how many tracks it has loaded so far.
- The controls in the bar have corners that follow the bar's own.

**Polish**
- A heart dips and swells once when you like a track.
- Grey lines stand in for the lyrics in the stage while they are being fetched.
- The accent follows the album art by default on new installs. Existing installs keep
  their setting; it is "match the album art" in the hub.
- Shelf arrows and the sidebar buttons lose their outlines.
- With "reduce motion" switched on in the system, the stage's spectrum bars and the new
  animations stay still.

## 1.0.2 (2026-12-28)

**Player bar**
- New layout in the pattern Spotify and Apple Music use: the track on the left, the
  transport centred over the waveform, the tools on the right. The centre block is at most
  722px wide and the gaps either side of it are always equal.
- Shuffle and repeat sit beside previous and next.
- The volume slider sits beside the speaker at a fixed, small size, always showing.
- While a track buffers, the play button and the queue's playing marker show a white spinner
  on the accent disc. Before, the spinner was red on the accent and all but invisible.
- The bar is 92px tall instead of 104px.

**Other**
- The cover that floats in the corner while the player page is closed is hidden. "hide the
  floating cover" in the hub's tweaks brings it back.
- A pill hidden with "Hide on this tab" comes back when the music is started again after a
  pause. Before, it stayed hidden until the tab was reloaded.

## 1.0.1 (2026-12-27)

- Support for YouTube Music's new player bar, which some visitors get in place of the old
  one: waveform, transport, hearts, the stage and the mini player work on either.
- Firefox 140 and later, from the same package. The pop-out player is Chromium only.
- Adverts are no longer treated as tracks in the stage, lyrics, stats and alerts.
- Tabs that were open while the extension updated no longer keep a dead pill beside the
  new one.

## 1.0.0 (2026-12-27)

First release: the Metro skin, now-playing stage with synced lyrics, mini player pill on
other tabs, pop-out player, playlist tools, equaliser, listening stats, sleep timer and
song change alerts.

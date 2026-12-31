# Pivot privacy policy

Last updated: 31 December 2026 (version 1.0.3)

Pivot is a browser extension that restyles YouTube Music and adds listening tools. It has
no account, no server of its own, no analytics and no advertising. Nothing is sold or
shared with anyone.

## What stays on your device

- **Settings** (theme, accent, switches, equaliser values) and the **position of the
  mini-player pill**.
- **Listening stats**, if the stats switch is on: titles, artists and play time of the
  tracks you play in YouTube Music, used to draw the stats page. You can clear them from
  that page, and turning the switch off stops recording.
- **What is playing right now** (title, artist, a small copy of the cover, position,
  volume), shared with the mini-player pill while that is switched on. In Chromium
  browsers it is held in temporary session storage and erased when the browser closes.
  Firefox keeps that storage away from page scripts, so there it is held in the
  extension's local storage and erased the next time Firefox starts.

All of this is kept in the browser's extension storage on your computer. Removing the
extension deletes it.

## What leaves your device

One thing: the **lyrics lookup**. When lyrics are on, Pivot asks
[LRCLIB](https://lrclib.net), a free public lyrics database, for the lyrics of the track
that is playing. The request contains the track's title, artist, album and length, and
nothing that identifies you. LRCLIB sees your IP address, as any website you contact
does. Turning the lyrics switch off stops these requests.

## Access to websites

- **music.youtube.com**: required. This is the page Pivot restyles and controls.
- **lrclib.net**: required for the lyrics lookup described above.
- **All other sites**: optional, and off by default. It is requested only if you turn on
  "mini player on other tabs", and is used only to draw the mini-player pill on the
  pages you have open. Pivot does not read, collect or change the content of those
  pages. Turning the switch off removes the pill script; you can also withdraw the
  access in the browser's extension settings.

## Your YouTube account

Pivot does not read your Google account details, password or payment information. When
you press like, play, next or similar in Pivot, it presses the matching control in
YouTube Music for you.

## Changes and contact

Changes to this policy are published in this file. Questions and problems: open an issue at
https://github.com/vodorod-11/pivot/issues.

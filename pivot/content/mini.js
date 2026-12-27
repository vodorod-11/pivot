// Pivot — the pop-out player: the mini player card in a small always-on-top window
// that stays over other apps (Document Picture-in-Picture).
//
// It is the same card the pill opens into, with like, seek and volume. The browser
// puts its own title bar on this kind of window and decides where it appears;
// Chromium reopens it where it was last left. While it is open the pill on other
// tabs steps aside, so there is only ever one mini player on screen.
(() => {
  'use strict';
  const PV = globalThis.PV;
  const PVCard = globalThis.PVCard;

  const CSS = `
    html, body { height: 100%; margin: 0; }
    body { overflow: hidden; background: #0e0e11; }
  `;
  let win = null;
  let card = null;

  PV.mini = {
    error: null,
    // Chromium only. Firefox has this kind of window too, but does not let an extension's
    // page script reach the document inside it, so there is nothing to draw the card on.
    supported: 'documentPictureInPicture' in window && !navigator.userAgent.includes('Firefox/'),
    get isOpen() {
      return !!win;
    },
    async open() {
      if (win) return;
      PV.mini.error = null;
      const api = PV.mini.supported ? globalThis.documentPictureInPicture : null;
      if (!api) {
        PV.mini.error = 'This browser has no picture-in-picture window for pages.';
        return;
      }
      try {
        win = await api.requestWindow({ width: 400, height: 166, disallowReturnToOpener: true });
      } catch (e) {
        win = null;
        PV.mini.error = 'The browser would not open the pop-out window.';
        return;
      }
      let doc;
      try {
        doc = win.document;
        doc.title = 'Pivot mini player';
      } catch (e) {
        // a window we cannot draw in is no use: close it instead of leaving it empty
        try {
          win.close();
        } catch (e2) {
          /* already gone */
        }
        win = null;
        PV.mini.error = 'The browser would not let Pivot use the pop-out window.';
        return;
      }
      PVCard.installStyles(doc, doc, PVCard.CSS + CSS);
      card = PVCard.create(doc, (cmd, value) => PV.now.exec(cmd, value), {
        window: true,
        extra: [
          {
            label: 'Show YouTube Music',
            icon: 'open',
            run: () => {
              try {
                chrome.runtime.sendMessage({ type: 'pv:focus' });
              } catch (e) {
                /* extension reloaded: nothing to focus through */
              }
            },
          },
        ],
      });
      doc.body.append(card.root);
      doc.addEventListener('keydown', (e) => {
        if (e.code === 'Space') PV.now.exec('toggle');
        else if (e.code === 'ArrowRight') PV.now.exec('next');
        else if (e.code === 'ArrowLeft') PV.now.exec('prev');
        else return;
        e.preventDefault();
      });
      win.addEventListener('pagehide', () => {
        win = null;
        card = null;
        PV.now.refresh(); // lets the pill come back
      });
      PV.now.refresh(); // picks up lyrics, and tells the pill a pop-out is showing
      if (PV.now.state) card.update(PV.now.state);
    },
    close() {
      if (win) win.close();
      win = null;
    },
    toggle() {
      if (win) PV.mini.close();
      else PV.mini.open().catch((e) => PV.fail('mini.open', e));
    },
    start() {
      PV.on('now', (state) => {
        if (win && card && state) PV.safe('mini.show', () => card.update(state));
      });
    },
  };
})();

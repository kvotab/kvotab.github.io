/* ==========================================================================
   A FILE HANDED TO THE DATA BROWSER: THE SENDING HALF

   A page that has just computed something opens rb.html in another tab and
   hands it the result as an HDF5 file, without the file ever reaching the
   disk. This is the half that sends; the half that receives, and the
   protocol in full, is rb-handoff.js.

     const tab = RbHandoff.open();                 // in the click itself
     if (!tab) { ... the browser blocked the new tab ... }
     try {
       const bytes = buildTheFile();               // a Uint8Array
       await tab.send('run.h5', bytes);            // the names it opened under
     } catch (e) {
       ... e.message says what went wrong ...
     } finally {
       tab.cancel();
     }

   The tab is opened first, before the file exists, and that is not an
   accident: a pop-up is only allowed out of a user gesture, and building the
   file takes longer than the click. So the window goes first, and the bytes
   follow once the far side has said it is listening -- which it repeats every
   second, so taking a while over the building is safe.

   The browser is a sibling page, so the hand-off is same-origin. Used by
   facsimile.html and rtm.html; Kompartment, which is modules, has its own
   (kompartment/src/ui/handoff.js).

   One global, RbHandoff.
   ========================================================================== */
(function (root) {
  'use strict';

  /** Where the browser is: a sibling page. */
  const BROWSER = 'rb.html';
  /** How long to wait for the tab to say it is listening, and then to answer. */
  const READY_MS = 45000;
  const OPEN_MS = 60000;

  /**
   * Opens the Data Browser in a new tab; to be called in a click. Null where
   * the browser blocked the tab. Else { send, cancel }: send(name, bytes)
   * hands the tab the file and resolves with the names it opened it under,
   * or rejects with what went wrong; cancel() stops listening to the tab, and
   * is to be called when the hand-off is over, however it ended.
   */
  function open() {
    const origin = window.location.origin;
    const win = window.open(`${BROWSER}#handoff=${encodeURIComponent(origin)}`, '_blank');
    if (!win) return null;

    let ready = false;
    let onReady = null;
    let settle = null;
    const onMessage = (ev) => {
      if (ev.origin !== origin || !ev.data || typeof ev.data !== 'object') return;
      const kind = ev.data.kvot;
      if (kind === 'rb-ready') { ready = true; if (onReady) onReady(); }
      else if (kind === 'rb-opened' && settle) settle({ ok: true, names: ev.data.names || [] });
      else if (kind === 'rb-error' && settle) settle({ ok: false, message: ev.data.message || '' });
    };
    // Listening from now, before the file is built, not after: a ready ping
    // that arrives while it is being built has to have somewhere to land.
    window.addEventListener('message', onMessage);
    const cancel = () => window.removeEventListener('message', onMessage);

    async function send(name, bytes) {
      if (!ready) {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error('the tab did not answer; it may still be loading')), READY_MS);
          onReady = () => { clearTimeout(timer); resolve(); };
        });
      }
      // Transferred rather than copied: the file is megabytes, and a structured
      // clone of it would be a second copy on a page already holding the first.
      // Bytes that are a part of a larger buffer are copied out of it first.
      const buffer = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
        ? bytes.buffer : bytes.slice().buffer;
      const answered = new Promise((resolve) => {
        const timer = setTimeout(
          () => resolve({ ok: false, message: 'it did not say whether the file opened' }), OPEN_MS);
        settle = (r) => { clearTimeout(timer); settle = null; resolve(r); };
      });
      win.postMessage({ kvot: 'rb-open', name, buffer }, origin, [buffer]);
      const answer = await answered;
      if (!answer.ok) throw new Error(answer.message || 'the Data Browser refused the file');
      return answer.names;
    }

    return { send, cancel };
  }

  root.RbHandoff = Object.freeze({ open });
}(typeof self !== 'undefined' ? self : this));

/* ==========================================================================
   RB.HTML IN A VS CODE WEBVIEW: AFTER THE PAGE'S OWN SCRIPTS

   Files come from the extension instead of the page's file input:

   * one read whole (under 256 MB, or as the hdf5Browser.readLazily setting
     says, and an Ecolego assessment always) arrives as bytes and goes in
     through ingestFileBuffer, the entry point the file picker and the
     handoff use: an assessment as a file for each run it keeps, and, read
     again after a change on disk, as the runs that were open;
   * one read lazily arrives as a token, and goes in through registerLazyFile
     with a reader that asks the extension, whose worker thread answers as
     rb-lazy-worker.js answers in the page.

   Either way what follows is what every way of opening files on the page
   ends with (showOpenedFiles in rb-file.js): the tabs, the tree, the ticker.
   Add Files asks the extension for VS Code's open dialog, which in a remote
   window shows the remote machine's files.
   A drop that reaches the page (only with Shift held; VS Code keeps other
   drags from a webview and the extension handles those) is files, which
   rb-dragdrop.js reads, or addresses from VS Code's Explorer, which go to
   the extension.
   ========================================================================== */

(function () {
  'use strict';

  const host = window.KvotVscodeHost;

  /** An ArrayBuffer of exactly these bytes, however they arrived. */
  function bufferOf(bytes) {
    if (bytes instanceof ArrayBuffer) return bytes;
    return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
      ? bytes.buffer
      : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  }

  /** What each file the extension has given was opened as, and the file that is: itself, or a run each of an assessment. */
  const openedAs = new Map();

  /** Whether a file the extension has given is open, or some of it. */
  function isOpenHere(name) {
    return [...(openedAs.get(name) || [])].some(([key, file]) => loadedFiles[key] === file);
  }

  /** Whether its reader has closed it: one that could not be opened is not closed. */
  function wasClosedHere(name) {
    return openedAs.has(name) && !isOpenHere(name);
  }

  async function openOne(f, why) {
    let names;
    if (f.mode === 'lazy') {
      const head = bufferOf(f.head);
      if (!validateHdf5Buffer(head).ok) throw new Error(`${f.name}: ${whyNotOpened(head)}`);
      const call = (cmd, args) => host.lazy(f.token, cmd, args);
      let opened;
      try { opened = await call('open', {}); } catch (err) { throw hdf5OpenError(f.name, err, head, f.size); }
      names = [await registerLazyFile(f.name, opened, call, 'vscode:open')];
    } else {
      names = await ingestFileBuffer(f.name, bufferOf(f.bytes), 'vscode:open',
                                     why === 'changed' ? { reopen: openRunsOf(f.name) } : {});
    }
    // (of an assessment, the runs opened before and not now are open still)
    const still = [...(openedAs.get(f.name) || [])].filter(([key, file]) => loadedFiles[key] === file);
    openedAs.set(f.name, new Map([...still, ...names.map(key => [key, loadedFiles[key]])]));
  }

  /** Files the extension sends: opened, reopened after a change, or added. */
  async function openFromHost(files, why) {
    const opened = [];
    const failed = [];
    showFileLoadTicker(0, files.length, why === 'changed' ? 'Reloading…' : 'Starting…');
    try {
      await waitForH5Wasm();
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        updateFileLoadTicker(i, files.length, why === 'changed' ? `${f.name} changed on disk` : f.name);
        try {
          await openOne(f, why);
          opened.push({ name: f.name, mode: f.mode });
        } catch (err) {
          failed.push({ name: f.name, message: String(err && err.message || err) });
          reportFailure('vscode:open', err, { told: notOpened(f.name, err) });
          // (half written, it may be: the next change on the disk opens it)
          if (!isOpenHere(f.name)) openedAs.delete(f.name);
        }
      }
      await showOpenedFiles(files.length);
    } catch (err) {
      hideFileLoadTicker();
      failed.push({ name: '*', message: String(err && err.message || err) });
      reportFailure('vscode:open', err, { userMessage: 'Opening the files failed.' });
    }
    expectFile('');
    host.post('status', { kind: 'opened', why, opened, failed });
  }

  // One batch at a time, in the order they came: a reload must not overtake
  // the open it replaces.
  let queue = Promise.resolve();
  host.on('open', (m) => {
    queue = queue.then(() => openFromHost(m.files || [], m.why || 'open'));
  });

  /*
    Files this view has been given before, changed on the disk or chosen once
    more. Of those changed, one its reader has closed stays closed. Of those
    chosen, one that is open is so already, which is said where nothing else
    comes of the choice; but an assessment may be chosen for another run.
  */
  host.on('known', (m) => {
    queue = queue.then(() => {
      const changed = m.why === 'changed';
      const again = m.files.filter(({ name }) => (changed ? !wasClosedHere(name) : !isOpenHere(name) || openRunsOf(name).length > 0));
      if (again.length) host.post('again', { why: m.why, tokens: again.map(({ token }) => token) });
      const others = m.files.filter(file => !again.includes(file)).map(({ name }) => name);
      if (!others.length) return;
      if (!changed) {
        if (m.alone) notifyUser(`${others.join(', ')} ${others.length === 1 ? 'is' : 'are'} open already.`);
        return;
      }
      // (nor does one that has changed come back by Undo, as it was before)
      if (_closedLast && _closedLast.files.some(({ file }) => others.some(name => [...openedAs.get(name).values()].includes(file)))) forgetClosed();
    });
  });

  // The extension could not read it: empty, too large to read whole, gone.
  host.on('failed', (m) => {
    reportFailure('vscode:open', new Error(m.message), { told: notOpened(m.name, m.message) });
    // (nothing else is on its way: the start screen has its ways in)
    if (m.last) queue = queue.then(() => expectFile(''));
  });

  // Something to tell, not a failure: a drop of nothing the browser opens.
  host.on('notice', (m) => notifyUser(String(m.text || '')));

  host.on('closed', (m) => {
    if (wasClosedHere(m.name)) return;
    // The file went away on disk; it stays on screen, but says so.
    notifyUser(`${m.name} was deleted or moved on disk. What is shown is what it held before.`);
  });

  // Add Files: VS Code's own open dialog, through the extension.
  KVOT_ACTIONS.openFilePicker = () => host.post('pick');

  /**
   * The files a drop names without carrying them: dragged from VS Code's
   * Explorer, which a webview is let see only with Shift held, a drop is a
   * list of addresses. The extension reads them, as for Add Files. Files
   * dragged from the Finder are files, and rb-dragdrop.js reads them itself.
   */
  function droppedAddresses(dt) {
    const lines = (type) => String(dt.getData(type) || '').split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#'));
    let uris = lines('application/vnd.code.uri-list');
    if (!uris.length) uris = lines('text/uri-list');
    if (!uris.length) {
      try {
        const listed = JSON.parse(dt.getData('ResourceURLs') || '[]');
        if (Array.isArray(listed)) uris = listed.map(String);
      } catch (_) {
        ignoreFailure('vscode:drop', _);
      }
    }
    return [...new Set(uris)];
  }

  // Ahead of rb-dragdrop.js's own listener on the body, which stops the drop there.
  document.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    if (!dt || dt.files.length) return;
    const uris = droppedAddresses(dt);
    if (uris.length) host.post('drop', { uris });
  }, true);

  // The light/dark toggle build.mjs puts in the files bar (early.js switches).
  registerActions({ 'vscode:toggleTheme': () => host.toggleTheme() });

  document.addEventListener('DOMContentLoaded', () => host.post('ready', { build: host.config.build }));
})();

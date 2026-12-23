/* ==========================================================================
   ZOTERIFY.HTML, THE PAGE: THE TWO FILES

   The document and the library, opened by a dialog or a drop, in any order
   and together or one by one. The library is a folder with two files in it,
   zotero.sqlite and, while Zotero runs, zotero.sqlite-wal: the folder can be
   opened or dropped as it is.

   Where the browser gives a page a handle to a file or a folder (Chrome and
   Edge), the page reads it again from there when asked -- the document after
   an edit in Word, the library after a work was added in Zotero -- and says
   when it has changed on the disk. The handle is kept for the next visit
   (zoterify-keep.js) while the setting For the next visit is ticked.
   Elsewhere a file is opened anew.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // zoterify-ui-core.js
    $, esc, state, readControls, saveSettings, recodeOptions, setStatus, setProgress, tick, inTurn, plural,
    // zoterify-ui-review.js
    renderAll,
  } = ui;

  const DATABASE = 'zotero.sqlite';
  const canPick = (what) => typeof window[what] === 'function';
  const stampOf = (...files) => files.map((f) => (f ? `${f.size}@${f.lastModified}` : '')).join('|');

  /* ---------------------------------------------------------------------
     Opening
     --------------------------------------------------------------------- */
  /** Files as they come from a dialog or a drop; `handles` beside them,
      where there are any; `example` when they are the example's. */
  async function addFiles(files, handles = [], example = false) {
    let db = null;
    let wal = null;
    let refused = ''; // what was said of a file that was not taken
    for (const [k, f] of Array.from(files || []).entries()) {
      const name = f.name.toLowerCase();
      if (/\.(docx|docm)$/.test(name)) { if (!await openDoc(f, handles[k] || null, example)) refused = $('zfStatus').textContent; }
      else if (/-wal$/.test(name)) wal = f;
      else if (/\.(sqlite|sqlite3|db)$/.test(name)) db = f;
      else if (/\.(doc|odt|rtf|pdf)$/.test(name)) refused = `${f.name}: only Word .docx documents can be read. Save it as .docx in Word first.`;
      else refused = `${f.name} is neither a .docx document nor an SQLite database.`;
    }
    // The library's own word, that it is open, does not cover that.
    const opened = db || wal ? await openLibrary(db, wal, null, example) : true;
    if (refused && opened) setStatus(refused, 'error');
  }

  /** The bytes of a file, or null, which is said: one that has changed since
      it was chosen, as Zotero's do while it runs, the browser does not read. */
  async function bytesOf(file) {
    try {
      return await file.arrayBuffer();
    } catch (e) {
      setStatus(`${file.name} could not be read: it may have changed since it was chosen, or the browser may not be let read it. Open it again.`, 'error');
      return null;
    }
  }

  const openDoc = (file, handle, example = false) => inTurn(async () => {
    const size = kvotFileTooLarge(file);
    if (size.tooLarge) { setStatus(size.reason, 'error'); return false; }
    setStatus(`Reading ${file.name}…`);
    const bytes = await bytesOf(file);
    if (!bytes) return false;
    let ok = true;
    try {
      const pkg = await ZFDocx.open(bytes, JSZip);
      const analysed = ZFDocx.analyse(pkg, { recode: recodeOptions() });
      state.doc = { name: file.name, bytes, inventory: ZFDocx.inventory(pkg, analysed), handle, stamp: stampOf(file), changed: false, example };
      if (!example && state.db && state.db.example) closeLibrary();
      if (state.settings.keep && handle) ZFKeep.keepFile('document', handle);
      invalidate();
      sayNext();
    } catch (e) {
      ok = false;
      setStatus(`${file.name}: ${e.message}`, 'error');
    }
    renderFiles();
    return ok;
  });

  /**
   * The library: its database, its -wal file, or both. A -wal file alone is
   * of the database that is open, or waits for one to be; a database alone
   * takes the -wal file that waited. `folder` is the handle of the folder
   * the two were read from.
   */
  const openLibrary = (dbFile, walFile, folder, example = false) => inTurn(async () => {
    if (dbFile) {
      const size = kvotFileTooLarge(dbFile, KVOT_FILE_SIZE_LIMITS.dataset);
      if (size.tooLarge) { setStatus(size.reason, 'error'); return false; }
    }
    const walBytes = walFile && await bytesOf(walFile);
    if (walFile && !walBytes) return false;
    const bytes = dbFile && await bytesOf(dbFile);
    if (dbFile && !bytes) return false;
    const wal = walFile ? { walName: walFile.name, walBytes: new Uint8Array(walBytes) } : null;
    if (!dbFile && !state.db) {
      state.pendingWal = wal;
      setStatus(`${walFile.name} will be read with the database; now open zotero.sqlite.`);
      return true;
    }
    const before = state.db;
    const db = dbFile ? Object.assign({ name: dbFile.name, bytes: new Uint8Array(bytes), walName: '', walBytes: null, folder }, wal || state.pendingWal)
      : Object.assign({}, before, wal);
    db.stamp = stampOf(dbFile, walFile);
    db.changed = false;
    db.example = example;
    state.pendingWal = null;
    if (before && before.sqldb) before.sqldb.close();
    db.sqldb = null;
    state.db = db;
    setStatus(`Opening ${db.name}…`);
    setProgress(0.1);
    let ok = true;
    try {
      const SQL = await ZFZotero.loadSqlJs();
      setProgress(0.4);
      await tick();
      Object.assign(db, ZFZotero.openDatabase(SQL, db.bytes, db.walBytes));
      setProgress(0.7);
      await tick();
      db.items = ZFZotero.readItems(db.sqldb, db.info);
      ZFZotero.fillScope($('zfScope'), db.info, db.items);
      if (!example && state.doc && state.doc.example) state.doc = null;
      if (state.settings.keep && folder) ZFKeep.keepFile('library', folder);
      invalidate();
      sayNext();
    } catch (e) {
      ok = false;
      if (db.sqldb) { try { db.sqldb.close(); } catch (e2) { /* already gone */ } }
      db.sqldb = null;
      ZFZotero.fillScope($('zfScope'), null);
      setStatus(`${db.name}: ${e.message}`, 'error');
    }
    setProgress(null);
    renderFiles();
    KvotInfo.refresh();
    return ok;
  });

  function closeLibrary() {
    if (state.db.sqldb) state.db.sqldb.close();
    state.db = null;
    ZFZotero.fillScope($('zfScope'), null);
  }

  /** The two files of a Zotero folder, by its handle. */
  async function filesIn(folder) {
    const get = async (name) => {
      try { return await (await folder.getFileHandle(name)).getFile(); } catch (e) { if (e && e.name === 'NotFoundError') return null; throw e; }
    };
    const db = await get(DATABASE);
    if (!db) throw new Error(`there is no ${DATABASE} in the folder “${folder.name}”. Zotero → Settings → Advanced → Files and Folders shows the folder it is in`);
    return [db, await get(`${DATABASE}-wal`)];
  }

  async function openFolder(folder) {
    const [db, wal] = await filesIn(folder);
    return openLibrary(db, wal, folder);
  }

  /** New files: what was found is of the old ones. The decisions about a
      document are kept with it, and come back with its next analysis. */
  function invalidate() {
    state.run = null;
    state.report = null;
    state.changed = '';
    renderAll();
  }

  function sayNext() {
    const ready = state.doc && state.db && state.db.sqldb;
    setStatus(ready ? 'Press Analyse.' : state.doc ? 'Now open your zotero.sqlite.' : 'Now open the Word document.', 'ok');
  }

  /* ---------------------------------------------------------------------
     The browser's dialogs
     --------------------------------------------------------------------- */
  const failed = (what) => (e) => {
    if (e && e.name === 'AbortError') return; // the dialog was closed
    setStatus(`${what}: ${e && e.message ? e.message : e}.`, 'error');
  };

  async function chooseDoc() {
    if (!canPick('showOpenFilePicker')) { $('zfDocFile').click(); return; }
    let handle;
    try {
      [handle] = await window.showOpenFilePicker({ id: 'zoterify-document', types: [{ description: 'Word documents', accept: { 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'], 'application/vnd.ms-word.document.macroEnabled.12': ['.docm'] } }] });
    } catch (e) {
      if (!e || e.name !== 'AbortError') $('zfDocFile').click(); // a browser that refuses it here
      return;
    }
    await openDoc(await handle.getFile(), handle);
  }

  async function chooseFolder() {
    if (!canPick('showDirectoryPicker')) { $('zfDbFile').click(); return; }
    await openFolder(await window.showDirectoryPicker({ id: 'zoterify-library', mode: 'read' }));
  }

  /* ---------------------------------------------------------------------
     Reading again
     --------------------------------------------------------------------- */
  async function allowed(handle) {
    const mode = { mode: 'read' };
    let may = typeof handle.queryPermission === 'function' ? await handle.queryPermission(mode) : 'granted';
    if (may !== 'granted') may = await handle.requestPermission(mode);
    if (may !== 'granted') throw new Error(`the browser was not let read “${handle.name}”`);
  }

  /** A file opened again through its handle, from this visit or the last;
      with an analysis there was, it is made again, and the tab in view stays. */
  async function readAgain(role, handle) {
    const analysed = !!state.run;
    try {
      await allowed(handle);
      const ok = role === 'document' ? await openDoc(await handle.getFile(), handle) : await openFolder(handle);
      if (ok && analysed) await ui.analyse(true);
    } catch (e) {
      if (e && e.name === 'NotFoundError') {
        ZFKeep.keepFile(role, null);
        delete remembered[role];
        renderFiles();
        setStatus(`“${handle.name}” is not where it was. Open it from where it is.`, 'error');
        return;
      }
      failed('It could not be read again')(e);
    }
  }

  /** Whether what was read has changed on the disk since: looked at when the
      user comes back to the page, and only where the browser asks nothing. */
  async function lookForChanges() {
    if (state.busy) return;
    const { doc, db } = state;
    const may = async (handle) => handle && (typeof handle.queryPermission !== 'function' || await handle.queryPermission({ mode: 'read' }) === 'granted');
    try {
      if (doc && !doc.changed && await may(doc.handle)) doc.changed = stampOf(await doc.handle.getFile()) !== doc.stamp;
      if (db && db.sqldb && !db.changed && await may(db.folder)) db.changed = stampOf(...await filesIn(db.folder)) !== db.stamp;
    } catch (e) { return; } // moved or taken away: said when it is read again
    if ((doc && doc.changed) || (db && db.changed)) renderFiles();
  }

  /* ---------------------------------------------------------------------
     What is open
     --------------------------------------------------------------------- */
  // The files of the last visit the browser has handles to: { library, document }.
  const remembered = {};

  const again = (role, label) => `<button type="button" class="zf-btn small secondary" data-on-click="zf:readAgain" data-role="${role}">${label}</button>`;

  function renderFiles() {
    renderDocInfo();
    renderDbInfo();
    renderStart();
    renderKept();
  }

  function renderDocInfo() {
    const box = $('zfDocInfo');
    const d = state.doc;
    $('sec-doc').classList.toggle('has-file', !!d);
    $('zfDocOpen').textContent = d ? 'Another…' : 'Open…';
    $('zfDocLead').textContent = d ? 'Drop another here, or' : 'Drop a .docx here, or';
    $('zfDocAgain').innerHTML = !d && remembered.document ? again('document', `Open ${esc(remembered.document.name)} again`) : '';
    box.hidden = !d;
    if (!d) return;
    const inv = d.inventory;
    const k = inv.fieldsByKind;
    const bits = [plural(inv.paragraphs - inv.footnoteParagraphs, 'paragraph')];
    if (inv.footnoteParagraphs) bits.push(`${plural(inv.footnoteParagraphs, 'paragraph')} in notes`);
    const cites = [];
    if (k.zotero) cites.push(plural(k.zotero, 'Zotero citation'));
    if (k.endnote) cites.push(plural(k.endnote, 'EndNote citation'));
    if (k.mendeley) cites.push(plural(k.mendeley, 'Mendeley citation'));
    const lines = [
      `<div class="zf-file-name">${esc(d.name)}</div>`,
      `<div class="zf-file-meta">${esc(bits.join(', '))}</div>`,
      `<div class="zf-file-meta">${inv.revisions ? `${plural(inv.revisions, 'tracked change')} already in it, kept as they are.` : 'No tracked changes in it yet.'} Track Changes is ${inv.trackingOn ? 'on' : 'off'}.</div>`,
    ];
    if (cites.length) lines.push(`<div class="zf-file-meta">Already coded: ${esc(cites.join(', '))}.</div>`);
    if (d.changed) lines.push('<div class="zf-file-warn">It has changed on the disk since it was read.</div>');
    if (d.handle) lines.push(again('document', 'Read it again'));
    box.innerHTML = lines.join('');
  }

  function renderDbInfo() {
    const box = $('zfDbInfo');
    const { db } = state;
    const open = !!(db && db.sqldb);
    const folders = canPick('showDirectoryPicker');
    $('sec-db').classList.toggle('has-file', open);
    $('zfDbFolder').hidden = !folders;
    $('zfDbFolder').textContent = open ? 'Another folder…' : 'Open the Zotero folder…';
    $('zfDbLead').textContent = open ? 'Drop another here, or' : 'Drop the Zotero folder or its zotero.sqlite here, or';
    $('zfDbOpen').textContent = folders ? (open ? 'Another file…' : 'Open the file…') : open ? 'Another…' : 'Open…';
    $('zfDbAgain').innerHTML = !open && remembered.library ? again('library', `Open ${esc(remembered.library.name)} again`) : '';
    box.hidden = !db;
    if (!db) return;
    const lines = [`<div class="zf-file-name">${esc(db.name)}${db.walName ? ` + ${esc(db.walName)}` : ''}</div>`];
    if (open && db.items) {
      const libs = ZFZotero.citableLibraries(db.info);
      lines.push(`<div class="zf-file-meta">${plural(db.items.length, 'citable item')} in ${esc(libs.map((l) => l.name).join(' and '))}.</div>`);
      const wal = ZFZotero.walStatus(db);
      if (wal) lines.push(`<div class="${wal.warn ? 'zf-file-warn' : 'zf-file-meta'}">${esc(wal.text)}</div>`);
      if (db.changed) lines.push('<div class="zf-file-warn">It has changed since it was read.</div>');
      if (db.folder) lines.push(again('library', 'Read it again'));
    }
    box.innerHTML = lines.join('');
  }

  /** The start of a visit, in To review: the steps, with what is done of them. */
  function renderStart() {
    const { doc, db } = state;
    const open = !!(db && db.sqldb);
    const step = (done, now, title, text, buttons) => `<li class="${done ? 'done' : now ? 'now' : ''}"><div><b>${title}</b><p>${text}</p>${buttons ? `<div class="zf-step-buttons">${buttons}</div>` : ''}</div></li>`;
    const button = (action, label, primary) => `<button type="button" class="zf-btn${primary ? '' : ' secondary'}" data-on-click="${action}">${label}</button>`;
    const role = (r, primary) => (remembered[r] ? `<button type="button" class="zf-btn${primary ? '' : ' secondary'}" data-on-click="zf:readAgain" data-role="${r}">Open ${esc(remembered[r].name)} again</button>` : '');
    const docButtons = doc ? '' : role('document', true) + button('zf:openDoc', 'Open the document…', !remembered.document);
    const folders = canPick('showDirectoryPicker');
    const dbButtons = open ? '' : role('library', !!doc) + (folders ? button('zf:openFolder', 'Open the Zotero folder…', !!doc && !remembered.library) : '') + button('zf:openDb', folders ? 'Open the file…' : 'Open zotero.sqlite…', !!doc && !folders);
    $('zfReviewEmpty').innerHTML = '<ol class="zf-steps">'
      + step(!!doc, !doc, 'The Word document', doc ? `${esc(doc.name)} is open.` : 'The .docx whose citations are plain text. It is never changed: you get a copy.', docButtons)
      + step(open, !!doc && !open, 'Your Zotero library', open ? `${plural(db.items.length, 'item')} in ${esc(db.name)}.` : `The folder with <b>zotero.sqlite</b> in it: <code>~/Zotero</code> on a Mac or Linux, <code>C:\\Users\\<i>you</i>\\Zotero</code> on Windows. Zotero may be running.${folders ? '' : ' Drop the folder on the page, or open zotero.sqlite and zotero.sqlite-wal from it.'}`, dbButtons)
      + step(false, !!doc && open, 'Analyse', 'Every citation is looked up in the library. The ones that want a decision from you are then listed here, and Save writes the document.', doc && open ? button('zf:analyse', 'Analyse', true) : '')
      + '</ol>'
      + (doc || db ? '' : `<p class="zf-example">Or ${'<button type="button" class="zf-link" data-on-click="zf:example">try it with an example</button>'}: a short invented report and a library to go with it.</p>`)
      + '<p class="zf-example">Both files can be dropped anywhere on the page. Nothing is uploaded: they are read in your browser.</p>';
  }

  /** Under For the next visit: what the browser keeps now. */
  async function renderKept() {
    const docs = state.settings.keep ? await ZFKeep.documents() : [];
    const n = docs.reduce((k, d) => k + d.entries.length, 0);
    const bits = [];
    if (n) bits.push(`${plural(n, 'decision')} about ${plural(docs.length, 'document')}`);
    for (const role of ['library', 'document']) {
      const f = state.settings.keep ? await ZFKeep.file(role) : null;
      if (f) bits.push(`the way to “${f.name}”`);
    }
    $('zfKeptInfo').innerHTML = bits.length ? `${esc(`Kept: ${bits.join('; ')}.`)} <button type="button" class="zf-btn tiny secondary" data-on-click="zf:forgetAll">Forget all</button>` : '';
    $('zfKeptInfo').hidden = !bits.length;
  }

  async function forgetAll() {
    await Promise.all([ZFKeep.forget(), ZFKeep.keepFile('library', null), ZFKeep.keepFile('document', null)]);
    delete remembered.library;
    delete remembered.document;
    renderFiles();
  }

  /** The setting ticked or not: what is there now is kept from here on, or nothing. */
  async function keepChanged() {
    readControls();
    saveSettings();
    KvotInfo.refresh();
    if (!state.settings.keep) { await forgetAll(); return; }
    if (state.doc && state.doc.handle) ZFKeep.keepFile('document', state.doc.handle);
    if (state.db && state.db.folder) ZFKeep.keepFile('library', state.db.folder);
    ui.keepDecisions();
    renderKept();
  }

  /** At the start: what the last visit left. */
  async function recall() {
    if (state.settings.keep) {
      for (const role of ['library', 'document']) {
        const f = await ZFKeep.file(role);
        if (f) remembered[role] = f.handle;
      }
    }
    renderFiles();
  }

  /* ---------------------------------------------------------------------
     The example, and files dropped

     The example's two files go together: a file of the user's opened after
     it puts the other of them away too. Nothing about it is kept for the
     next visit, and its items have no link to the user's Zotero.
     --------------------------------------------------------------------- */
  async function openExample() {
    setStatus('Fetching the example…');
    const files = await Promise.all([['example.docx', 'zoterify/example/example.docx'], ['example.sqlite', 'zoterify/example/example.sqlite']].map(async ([name, url]) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${name}: ${res.status}`);
      return new File([await res.blob()], name);
    }));
    await addFiles(files, [], true);
    await ui.analyse();
  }

  /** What was dropped: files, folders and their handles. All of it is asked
      for before anything is waited for: it is gone once the event is over. */
  async function dropped(transfer) {
    const items = [...(transfer.items || [])].filter((i) => i.kind === 'file');
    if (!items.length) { await addFiles(transfer.files); return; }
    const parts = items.map((i) => ({
      file: i.getAsFile(),
      entry: typeof i.webkitGetAsEntry === 'function' ? i.webkitGetAsEntry() : null,
      handle: typeof i.getAsFileSystemHandle === 'function' ? i.getAsFileSystemHandle().catch(() => null) : null,
    }));
    const files = [];
    const handles = [];
    for (const part of parts) {
      const handle = await part.handle;
      if (handle && handle.kind === 'directory') { await openFolder(handle); continue; }
      if (part.entry && part.entry.isDirectory) {
        const get = (name) => new Promise((resolve) => { part.entry.getFile(name, {}, (f) => f.file(resolve, () => resolve(null)), () => resolve(null)); });
        const [db, wal] = [await get(DATABASE), await get(`${DATABASE}-wal`)];
        if (!db) throw new Error(`there is no ${DATABASE} in the folder “${part.entry.name}”`);
        await openLibrary(db, wal, null);
        continue;
      }
      if (part.file) { files.push(part.file); handles.push(handle); }
    }
    await addFiles(files, handles);
  }

  function initDrop() {
    const root = $('zf');
    let depth = 0;
    root.addEventListener('dragenter', (ev) => { ev.preventDefault(); depth++; root.classList.add('dragging'); });
    root.addEventListener('dragover', (ev) => { ev.preventDefault(); });
    root.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) root.classList.remove('dragging'); });
    root.addEventListener('drop', (ev) => {
      ev.preventDefault();
      depth = 0;
      root.classList.remove('dragging');
      if (ev.dataTransfer) dropped(ev.dataTransfer).catch(failed('What was dropped could not be read'));
    });
  }

  function initFiles() {
    initDrop();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') lookForChanges(); });
    window.addEventListener('focus', lookForChanges);
    renderFiles();
    recall();
  }

  registerActions({
    'zf:openDoc': () => chooseDoc().catch(failed('The document could not be opened')),
    'zf:openDb': () => $('zfDbFile').click(),
    'zf:openFolder': () => chooseFolder().catch(failed('The folder could not be read')),
    'zf:filesChosen': async (ev, el) => { const files = Array.from(el.files || []); el.value = ''; await addFiles(files); },
    'zf:readAgain': (ev, el) => {
      const { role } = el.dataset;
      const now = role === 'document' ? state.doc && state.doc.handle : state.db && state.db.folder;
      return readAgain(role, now || remembered[role]);
    },
    'zf:example': () => openExample().catch(failed('The example could not be fetched')),
    'zf:keepChanged': () => keepChanged(),
    'zf:forgetAll': () => forgetAll(),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    addFiles, renderKept, initFiles,
  });
}(ZFUi));

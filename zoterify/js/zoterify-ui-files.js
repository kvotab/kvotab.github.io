/* ==========================================================================
   ZOTERIFY.HTML, THE PAGE: THE TWO FILES

   The document and the library, opened by a dialog or a drop, in any order
   and together or one by one. The library is a folder with two files in it,
   zotero.sqlite and, while Zotero runs, zotero.sqlite-wal: the folder can be
   opened or dropped as it is.

   What a file is, its first bytes say (zoterify-file.js), and what cannot be
   used is told with what to do about it. What is open stays open until the
   file that takes its place has been read.

   Where the browser gives a page a handle to a file or a folder (Chrome and
   Edge), the page reads it again from there when asked -- the document after
   an edit in Word, the library after a work was added in Zotero -- and says
   when it has changed on the disk. The handle is kept for the next visit
   (zoterify-ui-kept.js) while the setting For the next visit is ticked.
   Elsewhere a file is opened anew.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // zoterify-ui-core.js
    $, esc, state, settingChanged, recodeOptions, setStatus, setProgress, tick, whenLetGo, inTurn, plural, renderFolded,
    // zoterify-ui-review.js
    renderAll,
  } = ui;

  const DATABASE = 'zotero.sqlite';
  const canPick = (what) => typeof window[what] === 'function';
  const stampOf = (...files) => files.map((f) => (f ? `${f.size}@${f.lastModified}` : '')).join('|');

  /* ---------------------------------------------------------------------
     Opening
     --------------------------------------------------------------------- */
  let refusal = null; // says once more what could not be done last
  function sayFault(text, button) {
    refusal = () => setStatus(text, 'error', button);
    refusal();
    return false;
  }
  /** A file that could not be used: said, and what was open stays. */
  const refuse = (name, why, button) => sayFault(why.startsWith(name) ? why : `${name}: ${why}`, button);

  /** Files opened one after the other. What was said of the first that could not be used is said again when
      the others are open; whether all of them could be. */
  async function inOrder(openings) {
    let first = null;
    for (const open of openings) {
      refusal = null;
      await open();
      first = first || refusal;
    }
    refusal = first;
    if (first) first();
    return !first;
  }

  /** The first bytes of a file; none when it cannot be read, which is said when all of it is asked for. */
  const headOf = async (file) => { try { return new Uint8Array(await file.slice(0, 1024).arrayBuffer()); } catch (e) { return new Uint8Array(0); } };

  /** Files as they come from a dialog or a drop; `handles` beside them,
      where there are any; `example` when they are the example's. They are
      opened in the order they were given in, also when the first is one that
      is kept online, and has to be fetched before a byte of it is read. */
  let opening = 0; // how many times files were given that are not open yet
  let given = Promise.resolve();
  function addFiles(files, ...more) {
    const all = Array.from(files || []); // (at once: what was dropped is not in its list when the event is over)
    opening += 1;
    const done = given.then(() => openAll(all, ...more)).finally(() => { opening -= 1; });
    given = done.catch(() => {});
    return done;
  }

  async function openAll(files, handles = [], example = false) {
    const found = { document: [], database: [], wal: [], beside: [], decisions: [] };
    const refused = []; // [name, why] of those that were not taken
    for (const [k, file] of files.entries()) {
      setStatus(`Reading ${file.name}…`);
      const role = ZFFile.roleOf(file.name, await headOf(file));
      const one = { file, handle: handles[k] || null };
      if (role) found[role].push(one);
      else if (/\.json$/iu.test(file.name)) found.decisions.push(one);
      else refused.push([file.name, ZFFile.refusal(file.name, await wholeOf(file))]);
    }
    // Of a folder's databases the library: Zotero's own name for it, before a backup of it. And the -wal file is the one that goes with it: with a backup none does.
    const databases = found.database.map((d) => d.file).sort((a, b) => likeness(b.name) - likeness(a.name));
    const [db] = databases;
    const wals = found.wal.map((w) => w.file);
    const wal = db && isBackup(db.name) ? null : (db && wals.find((w) => w.name === `${db.name}-wal`)) || (wals.length === 1 ? wals[0] : null);
    const [doc, ...others] = found.document;
    const all = await inOrder([
      ...(doc ? [() => openDoc(doc.file, doc.handle, example)] : []),
      ...(db || wal ? [() => openLibrary(db, wal, null, example)] : []),
      ...found.decisions.map(({ file }) => async () => {
        const bytes = await bytesOf(file);
        return bytes ? ui.takeDecisions(file.name, new TextDecoder().decode(bytes)) : refuse(file.name, UNREAD);
      }),
    ]);
    if (!doc && !db && !wal && found.beside.length) refused.push([found.beside[0].file.name, `It is a file that SQLite keeps for itself. Open ${DATABASE}, which is beside it, or the whole folder.`]);
    if (!all) return;
    if (refused.length) refuse(refused[0][0], `${refused[0][1]}${refused.length > 1 ? ` (${plural(refused.length - 1, 'other file')} could not be used either.)` : ''}`);
    else if (others.length) setStatus(`${doc.file.name} is open. One document is worked on at a time: ${others.map((o) => o.file.name).join(', ')} ${others.length === 1 ? 'was' : 'were'} not opened.`, 'warn');
  }
  const isBackup = (name) => /\.bak$/iu.test(name);
  const likeness = (name) => (name.toLowerCase() === DATABASE ? 2 : isBackup(name) ? 0 : 1);
  /** What is said of a file that is larger than there is room for, or ''. */
  const tooLarge = (file, most, advice = '') => (kvotFileTooLarge(file, most).tooLarge ? `It is ${kvotFormatBytes(file.size)}, over the ${kvotFormatBytes(most)} that this page can read.${advice}` : '');
  /** All of a file that is not wanted, to say what it is; of a large one the beginning. */
  const wholeOf = async (file) => { try { return new Uint8Array(await file.slice(0, 5e7).arrayBuffer()); } catch (e) { return new Uint8Array(0); } };

  /** The bytes of a file, or null: one that has changed since it was
      chosen, as Zotero's do while it runs, the browser does not read. */
  const bytesOf = async (file) => { try { return await file.arrayBuffer(); } catch (e) { return null; } };
  const UNREAD = 'It could not be read: it may have changed since it was chosen, be kept online and out of reach, or be one that the browser is not let read. Open it again.';

  const openDoc = (file, handle, example = false) => inTurn(async () => {
    const large = tooLarge(file, KVOT_FILE_SIZE_LIMITS.document, ' Divide it in Word, and convert each part by itself.');
    if (large) return refuse(file.name, large);
    setStatus(`Reading ${file.name}…`);
    const bytes = await bytesOf(file);
    if (!bytes) return refuse(file.name, UNREAD);
    const none = ZFFile.notADocument(file.name, new Uint8Array(bytes));
    if (none) return refuse(file.name, none);
    try {
      const pkg = await ZFDocx.open(bytes, JSZip);
      const analysed = ZFDocx.analyse(pkg, { recode: recodeOptions() });
      state.doc = { name: file.name, bytes, inventory: ZFDocx.inventory(pkg, analysed), handle, stamp: stampOf(file), changed: false, example };
    } catch (e) {
      return refuse(file.name, e.message);
    }
    if (!example && state.db && state.db.example) closeLibrary();
    if (state.settings.keep && handle) ZFKeep.keepFile('document', handle);
    ZFZotero.loadSqlJs().catch(() => {}); // what reads the library, on its way while the library is looked for; told of when it is needed
    invalidate();
    sayNext();
    renderFiles();
    return true;
  });

  /**
   * The library: its database, its -wal file, or both. A -wal file alone is
   * of the database that is open, or waits for one to be; a database alone
   * takes the -wal file that waited. `folder` is the handle of the folder
   * the two were read from.
   */
  const openLibrary = (dbFile, walFile, folder, example = false) => inTurn(async () => {
    const name = (dbFile || walFile).name;
    const large = dbFile ? tooLarge(dbFile, KVOT_FILE_SIZE_LIMITS.dataset) : '';
    if (large) return refuse(name, large);
    if (!dbFile && state.db && isBackup(state.db.name)) return refuse(name, `It is not of the backup that is open. Open ${DATABASE}, which is beside it, or the whole folder.`);
    setStatus(`Reading ${name}…`);
    const walBytes = walFile && await bytesOf(walFile);
    if (walFile && !walBytes) return refuse(walFile.name, UNREAD);
    const wal = walFile ? { walName: walFile.name, walBytes: new Uint8Array(walBytes) } : null;
    if (!dbFile && (!state.db || state.db.example)) {
      state.pendingWal = wal;
      setStatus(`${walFile.name} will be read with the database; now open ${DATABASE}.`);
      return true;
    }
    const read = dbFile && await bytesOf(dbFile);
    if (dbFile && !read) return refuse(name, UNREAD);
    const bytes = read && new Uint8Array(read);
    const none = bytes ? ZFFile.notADatabase(name, bytes) : '';
    if (none) return refuse(name, none);

    const before = state.db;
    const db = dbFile ? Object.assign({ name: dbFile.name, bytes, walName: '', walBytes: null, folder, saved: dbFile.lastModified }, wal || (example || isBackup(name) ? null : state.pendingWal))
      : Object.assign({}, before, wal);
    Object.assign(db, { stamp: stampOf(dbFile, walFile), changed: false, example, sqldb: null });
    setStatus(`Opening ${db.name}…`);
    setProgress(0.1);
    let SQL;
    try {
      SQL = await ZFZotero.loadSqlJs();
      setProgress(0.4);
      await tick();
      // Two libraries at once may be more than there is room for, so the one that is open goes first; if the new one cannot be read it is opened again.
      if (before) before.sqldb.close();
      openBytes(SQL, db);
      setProgress(0.7);
      await tick();
      db.items = ZFZotero.readItems(db.sqldb, db.info);
    } catch (e) {
      if (db.sqldb) db.sqldb.close();
      setProgress(null);
      if (SQL && before) { try { openBytes(SQL, before); } catch (e2) { state.db = null; fillLists(null); invalidate(); renderFiles(); } }
      return refuse(db.name, ZFZotero.inWords(e).message, e.unfetched ? { action: 'zf:tryAgain', label: 'Try again' } : null);
    }
    setProgress(null);
    state.pendingWal = null;
    state.db = db;
    fillLists(db, before);
    if (!example && state.doc && state.doc.example) state.doc = null;
    if (state.settings.keep && folder) ZFKeep.keepFile('library', folder);
    invalidate();
    sayNext();
    renderFiles();
    KvotInfo.refresh();
    return true;
  }).then((ok) => { lastAsked = ok ? null : [dbFile, walFile, folder, example]; return ok; });
  let lastAsked = null; // the library that was not opened, for Try again
  /** A database opened from the bytes that are kept of it. */
  const openBytes = (SQL, db) => Object.assign(db, ZFZotero.openDatabase(SQL, db.bytes, db.walBytes));

  /** The lists made of a library's own names: where to look, and which goes first. What was chosen stays, when it is the same library. */
  function fillLists(db, before) {
    const scope = $('zfScope');
    const had = scope.value;
    ZFZotero.fillScope(scope, db && db.info, db && db.items);
    const same = db && before && db.info.userId === before.info.userId && db.info.localUserKey === before.info.localUserKey;
    if (same && [...scope.options].some((o) => o.value === had)) scope.value = had;
    const libraries = db ? ZFZotero.citableLibraries(db.info).map((l) => l.name) : [];
    const prefer = $('zfPrefer');
    $('zfPreferRow').hidden = libraries.length < 2;
    prefer.replaceChildren(new Option('Ask me', ''), ...libraries.map((n) => new Option(n, n)));
    prefer.value = libraries.includes(state.settings.prefer) ? state.settings.prefer : '';
  }

  function closeLibrary() {
    if (state.db.sqldb) state.db.sqldb.close();
    state.db = null;
    fillLists(null);
  }

  const noDatabase = (folder) => `there is no ${DATABASE} in the folder “${folder}”. In Zotero, Settings → Advanced → Files and Folders → Show Data Directory opens the folder it is in`;
  /** The two files of a Zotero folder, by its handle. */
  async function filesIn(folder) {
    const get = async (name) => {
      try { return await (await folder.getFileHandle(name)).getFile(); } catch (e) { if (e && e.name === 'NotFoundError') return null; throw e; }
    };
    const db = await get(DATABASE);
    if (!db) throw new Error(noDatabase(folder.name));
    return [db, await get(`${DATABASE}-wal`)];
  }

  /** The library in a folder. Zotero may write to the two files just as they are read: they are then read once more. */
  async function openFolder(folder) {
    for (let left = 2; ; left--) {
      const files = await filesIn(folder);
      const ok = await openLibrary(...files, folder);
      if (!left || (ok && stampOf(...await filesIn(folder)) === stampOf(...files))) return ok;
      if (!ok && stampOf(...await filesIn(folder)) === stampOf(...files)) return ok;
    }
  }

  /** New files: what was found is of the old ones. The decisions about a
      document are kept with it, and come back with its next analysis. */
  function invalidate() {
    state.run = null;
    state.saved = null;
    state.changed = '';
    if (state.tab === 'saved') ui.showTab('review');
    renderAll();
  }

  function sayNext() {
    refusal = null;
    const ready = state.doc && state.db;
    setStatus(ready ? 'Press Analyse.' : state.doc ? 'Now open your Zotero library.' : 'Now open the Word document.', 'ok');
  }

  /* ---------------------------------------------------------------------
     The browser's dialogs
     --------------------------------------------------------------------- */
  const failed = (what) => (e) => {
    if (e && e.name === 'AbortError') return; // the dialog was closed
    sayFault(`${what}: ${e && e.message ? e.message : e}.`);
  };
  const FOLDER = 'The folder could not be read';

  async function chooseDoc() {
    if (!canPick('showOpenFilePicker')) { $('zfDocFile').click(); return; }
    let handle;
    try {
      [handle] = await window.showOpenFilePicker({ id: 'zoterify-document', types: [{ description: 'Word documents', accept: { 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'], 'application/vnd.ms-word.document.macroEnabled.12': ['.docm'] } }] });
    } catch (e) {
      if (!e || e.name !== 'AbortError') $('zfDocFile').click(); // a browser that refuses it here
      return;
    }
    await addFiles([await handle.getFile()], [handle]);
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
        delete state.remembered[role];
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
      if (db && !db.changed && await may(db.folder)) db.changed = stampOf(...await filesIn(db.folder)) !== db.stamp;
    } catch (e) { return; } // moved or taken away: said when it is read again
    if ((doc && doc.changed) || (db && db.changed)) whenLetGo(renderFiles);
  }

  /* ---------------------------------------------------------------------
     What is open
     --------------------------------------------------------------------- */
  const again = (role, label) => `<button type="button" class="zf-btn small secondary" data-on-click="zf:readAgain" data-role="${role}">${label}</button>`;

  function renderFiles() {
    renderDocInfo();
    renderDbInfo();
    renderStart();
    renderFolded();
    ui.renderKept();
  }

  function renderDocInfo() {
    const box = $('zfDocInfo');
    const d = state.doc;
    const { remembered } = state;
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
    const { db, remembered } = state;
    const folders = canPick('showDirectoryPicker');
    $('sec-db').classList.toggle('has-file', !!db);
    $('zfDbFolder').hidden = !folders;
    $('zfDbFolder').textContent = db ? 'Another folder…' : 'Open the Zotero folder…';
    $('zfDbLead').textContent = db ? 'Drop another here, or' : 'Drop the Zotero folder or its zotero.sqlite here, or';
    $('zfDbOpen').textContent = folders ? (db ? 'Another file…' : 'Open the file…') : db ? 'Another…' : 'Open…';
    $('zfDbAgain').innerHTML = !db && remembered.library ? again('library', `Open ${esc(remembered.library.name)} again`) : '';
    box.hidden = !db;
    if (!db) return;
    const lines = [`<div class="zf-file-name">${esc(db.name)}${db.walName ? ` + ${esc(db.walName)}` : ''}</div>`];
    const libs = ZFZotero.citableLibraries(db.info);
    lines.push(`<div class="zf-file-meta">${plural(db.items.length, 'citable item')} in ${esc(libs.map((l) => l.name).join(' and '))}.</div>`);
    if (isBackup(db.name)) {
      const of = db.saved ? ` of ${new Date(db.saved).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}` : '';
      lines.push(`<div class="zf-file-warn">It is a backup${of} that Zotero keeps beside the library. What was added or changed since is not in it.</div>`);
    } else {
      const wal = ZFZotero.walStatus(db);
      if (wal) lines.push(`<div class="${wal.warn ? 'zf-file-warn' : 'zf-file-meta'}">${esc(wal.text)}</div>`);
    }
    if (db.changed) lines.push('<div class="zf-file-warn">It has changed since it was read.</div>');
    if (db.folder) lines.push(again('library', 'Read it again'));
    box.innerHTML = lines.join('');
  }

  /** The start of a visit, in To review: what the page does, and the steps, with what is done of them. */
  let start = ''; // the page a visit starts with, as it was drawn last: drawn anew when it says something else, for the keyboard may be on it
  function renderStart() {
    const { doc, db, remembered } = state;
    const step = (done, now, title, text, buttons) => `<li class="${done ? 'done' : now ? 'now' : ''}"><div><b>${title}</b><p>${text}</p>${buttons ? `<div class="zf-step-buttons">${buttons}</div>` : ''}</div></li>`;
    const button = (action, label, primary) => `<button type="button" class="zf-btn${primary ? '' : ' secondary'}" data-on-click="${action}">${label}</button>`;
    const role = (r, primary) => (remembered[r] ? `<button type="button" class="zf-btn${primary ? '' : ' secondary'}" data-on-click="zf:readAgain" data-role="${r}">Open ${esc(remembered[r].name)} again</button>` : '');
    const docButtons = doc ? '' : role('document', true) + button('zf:openDoc', 'Open the document…', !remembered.document);
    const folders = canPick('showDirectoryPicker');
    const dbButtons = db ? '' : role('library', !!doc) + (folders ? button('zf:openFolder', 'Open the Zotero folder…', !!doc && !remembered.library) : '') + button('zf:openDb', folders ? 'Open the file…' : 'Open zotero.sqlite…', !!doc && !folders);
    const html = '<div class="zf-welcome"><h2>Typed citations, made live in Zotero</h2>'
      + '<p>The citations of a Word document that are only text are found, looked up in your Zotero library, and put back as Zotero’s own, each as a tracked change in a copy of the document.</p>'
      + '<div class="zf-picture" role="img" aria-label="In the document: Smith &amp; Jones 2020 in parentheses, as text. In the copy: the text struck through, and beside it the citation from Zotero.">'
      + '<div aria-hidden="true"><span>Your document</span><p>…swells when it takes up water (Smith &amp; Jones 2020, p. 4).</p></div>'
      + '<div aria-hidden="true"><span>The copy</span><p>…swells when it takes up water <del>(Smith &amp; Jones 2020, p. 4)</del> <ins>(Smith and Jones, 2020, p. 4)</ins>.</p></div></div></div>'
      + '<ol class="zf-steps">'
      + step(!!doc, !doc, 'The Word document', doc ? `${esc(doc.name)} is open.` : 'The .docx whose citations are text. It is never changed: you get a copy.', docButtons)
      + step(!!db, !!doc && !db, 'Your Zotero library', db ? `${plural(db.items.length, 'item')} in ${esc(db.name)}.` : `The folder with <b>zotero.sqlite</b> in it: <code>~/Zotero</code> on a Mac or Linux, <code>C:\\Users\\<i>you</i>\\Zotero</code> on Windows. Zotero may be running.${folders ? '' : ' Drop the folder on the page, or open zotero.sqlite and zotero.sqlite-wal from it.'}`, dbButtons)
      + step(false, !!doc && !!db, 'Analyse', 'Every citation is looked up. The ones that want a decision from you are then listed here, and Save writes the copy.', doc && db ? button('zf:analyse', 'Analyse', true) : '')
      + '</ol>'
      + (doc || db ? '' : `<p class="zf-example">Or ${'<button type="button" class="zf-link" data-on-click="zf:example">try it with an example</button>'}: a short invented report and a library to go with it.</p>`)
      + '<p class="zf-example">The files can be dropped anywhere on the page. Nothing is uploaded: they are read in your browser.</p>';
    if (html !== start) $('zfReviewEmpty').innerHTML = html;
    start = html;
  }

  /* ---------------------------------------------------------------------
     The example, and files dropped

     The example's two files go together: a file of the user's opened after
     it puts the other of them away too. Nothing about it is kept for the
     next visit, and its items have no link to the user's Zotero.
     --------------------------------------------------------------------- */
  async function openExample() {
    const { doc, db } = state;
    setStatus('Fetching the example…');
    const files = await Promise.all(['example.docx', 'example.sqlite'].map(async (name) => new File([await ZFZotero.bytesAt(`zoterify/example/${name}`)], name)));
    if (state.busy || opening || state.doc !== doc || state.db !== db) return; // (a file of the user's was opened while it came)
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
    const openings = [];
    const files = [];
    const handles = [];
    for (const { file, entry, handle: coming } of parts) {
      const handle = await coming;
      if (handle && handle.kind === 'directory') openings.push(() => openFolder(handle).catch(failed(FOLDER)));
      else if (entry && entry.isDirectory) openings.push(() => openEntry(entry).catch(failed(FOLDER)));
      else if (file) { files.push(file); handles.push(handle); }
    }
    if (files.length) openings.push(() => addFiles(files, handles));
    await inOrder(openings);
  }
  /** A folder dropped where the browser gives no handle to it: its two files are read once. */
  async function openEntry(folder) {
    const get = (name) => new Promise((resolve) => { folder.getFile(name, {}, (f) => f.file(resolve, () => resolve(null)), () => resolve(null)); });
    const [db, wal] = [await get(DATABASE), await get(`${DATABASE}-wal`)];
    if (!db) throw new Error(noDatabase(folder.name));
    return openLibrary(db, wal, null);
  }

  /** Files over the page: the browser says so a few times a second while they are, and not when they have gone. */
  function initDrop() {
    const root = $('zf');
    let gone = 0;
    const over = (on) => { clearTimeout(gone); root.classList.toggle('dragging', on); if (on) gone = setTimeout(() => over(false), 900); };
    const ofFiles = (ev) => ev.dataTransfer && [...ev.dataTransfer.types].includes('Files'); // (words dragged into a box are the box's)
    for (const type of ['dragenter', 'dragover']) root.addEventListener(type, (ev) => { if (ofFiles(ev)) { ev.preventDefault(); over(true); } });
    root.addEventListener('drop', (ev) => {
      over(false);
      if (!ofFiles(ev)) return;
      ev.preventDefault();
      dropped(ev.dataTransfer).catch(failed('What was dropped could not be read'));
    });
  }

  function initFiles() {
    initDrop();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') lookForChanges(); });
    window.addEventListener('focus', lookForChanges);
    renderFiles();
  }

  registerActions({
    'zf:openDoc': () => chooseDoc().catch(failed('The document could not be opened')),
    'zf:openDb': () => $('zfDbFile').click(),
    'zf:openFolder': () => chooseFolder().catch(failed(FOLDER)),
    'zf:filesChosen': (ev, el) => { const files = Array.from(el.files || []); el.value = ''; return addFiles(files).catch(failed('What was chosen could not be read')); },
    'zf:tryAgain': () => { if (lastAsked) return openLibrary(...lastAsked); },
    'zf:readAgain': (ev, el) => {
      const { role } = el.dataset;
      const now = role === 'document' ? state.doc && state.doc.handle : state.db && state.db.folder;
      return readAgain(role, now || state.remembered[role]);
    },
    'zf:example': () => openExample().catch(failed('The example could not be fetched')),
    'zf:preferChanged': (ev, el) => { state.settings.prefer = el.value; settingChanged('setting'); },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    addFiles, renderFiles, initFiles, refuse,
  });
}(ZFUi));

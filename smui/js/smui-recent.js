/* ==========================================================================
   SMUI.HTML: THE FILES OPENED LATELY

   File > Open Recent and the Home tab list what was opened lately, the
   latest first, ten at the most:

     a file from the disk    where the browser gives the page a handle to
                             it (Chrome and Edge, by File > Open or a
                             drop). The handle is kept, not the file: opened
                             again, the file is read as it is on the disk
                             then, and the browser asks first whether the
                             page may read it.
     a web address           fetched again (smui-web.js)
     a statsmodels dataset   loaded again in the Python engine

   A browser without such handles (Safari, Firefox) gives a page no way
   back to a file on the disk: there the list has no files from the disk.
   Examples are not listed; Home has them all.

   The list is in this browser's database 'smui-recent' (the store 'files',
   a record an entry) and nowhere else. It is kept while Keep my work in
   this browser is ticked (smui-session.js): unticked, the list is
   forgotten and nothing is added, and File > Open is the plain file dialog.

     SM.recent.keeps()          whether entries are kept now
     SM.recent.add(entry)       { kind: 'file' | 'web' | 'dataset', name, and
                                handle, url or key }: a promise of whether it
                                was listed
     SM.recent.list()           the entries, the latest first
     SM.recent.reopen(id)       an entry, opened again
     SM.recent.forget(id)       an entry, off the list
     SM.recent.clear()          all of them
     SM.recent.homeBox(app)     the Home tab's part (null with nothing to list)
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { el } = SM.util;

  const DB = 'smui-recent';
  const MAX = 10;

  let app = null;
  let entries = [];                 // the latest first

  /* ---- the database --------------------------------------------------------- */
  let dbp = null;
  function open() {
    if (!dbp) {
      dbp = new Promise((res, rej) => {
        let req;
        try { req = root.indexedDB.open(DB, 1); } catch (e) { rej(e); return; }
        req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id' }); };
        req.onsuccess = () => { const db = req.result; db.onversionchange = () => { db.close(); dbp = null; }; res(db); };
        req.onerror = () => rej(req.error || new Error('the browser refused its storage'));
        req.onblocked = () => rej(new Error('the browser\'s storage is held by another tab'));
      });
      dbp.catch(() => { dbp = null; });
    }
    return dbp;
  }

  // one transaction: fn(files) asks for what it needs, and what it returns is the answer once all of it is done
  function tx(mode, fn) {
    return open().then((db) => new Promise((res, rej) => {
      const t = db.transaction(['files'], mode);
      let out;
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error || new Error('the browser\'s storage failed'));
      t.onabort = () => rej(t.error || new Error('the browser\'s storage gave up'));
      try { out = fn(t.objectStore('files')); } catch (e) { try { t.abort(); } catch (e2) { /* done already */ } rej(e); }
    }));
  }

  /* ---- the list -------------------------------------------------------------- */
  // kept with the work of a visit: one tick box for all the page keeps in the browser
  const keeps = () => !!root.indexedDB && (!SM.session || SM.session.state === 'on');

  const valid = (e) => e && typeof e.id === 'string' && typeof e.name === 'string'
    && ((e.kind === 'file' && e.handle && typeof e.handle.getFile === 'function') || (e.kind === 'web' && typeof e.url === 'string') || (e.kind === 'dataset' && typeof e.key === 'string'));

  async function same(a, b) {
    if (a.kind !== b.kind) return false;
    if (a.kind === 'web') return a.url === b.url;
    if (a.kind === 'dataset') return a.key === b.key;
    try { return await a.handle.isSameEntry(b.handle); } catch (e) { return false; }
  }

  const redraw = () => { if (app) app._renderHome(); };
  const quiet = (e) => { console.warn('smui: the list of recent files is not kept:', e); };

  // the list as the database has it (another tab of the page may have added to it)
  async function read() {
    const all = (await tx('readonly', (files) => files.getAll())).result || [];
    return all.filter(valid).sort((a, b) => (b.when || 0) - (a.when || 0));
  }

  // (a browser that refuses its database: smui-session.js says so, once)
  async function load() {
    if (!keeps()) { entries = []; redraw(); return; }
    try { entries = (await read()).slice(0, MAX); } catch (e) { entries = []; }
    redraw();
  }

  // one change of the list at a time
  let chain = Promise.resolve();
  const queued = (fn) => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };

  function add(entry) {
    if (!keeps() || !entry || !entry.name) return Promise.resolve(false);
    const e = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, kind: entry.kind, name: String(entry.name), when: Date.now() };
    if (entry.kind === 'file' && entry.handle) e.handle = entry.handle;
    else if (entry.kind === 'web' && entry.url) e.url = String(entry.url);
    else if (entry.kind === 'dataset' && entry.key) e.key = String(entry.key);
    else return Promise.resolve(false);
    return queued(async () => {
      if (!keeps()) return false;
      const all = await read();
      // (the latest first, also of two opened within one millisecond)
      if (all.length) e.when = Math.max(e.when, (all[0].when || 0) + 1);
      // what was listed already goes to the top: its old line is taken away
      const again = [];
      for (const x of all) if (await same(x, e)) again.push(x);
      const next = [e, ...all.filter((x) => !again.includes(x))];
      const gone = [...again, ...next.slice(MAX)];
      await tx('readwrite', (files) => { files.put(e); for (const x of gone) files.delete(x.id); });
      entries = next.slice(0, MAX);
      redraw();
      return true;
    }).catch((err) => { quiet(err); return false; });
  }

  function forget(id) {
    return queued(async () => {
      await tx('readwrite', (files) => { files.delete(id); });
      entries = entries.filter((x) => x.id !== id);
      redraw();
    });
  }

  function clear() {
    entries = [];
    redraw();
    if (!root.indexedDB) return Promise.resolve();
    return queued(() => tx('readwrite', (files) => { files.clear(); }));
  }

  /* An entry, opened again. A file from the disk is read through its
     handle: the browser asks whether the page may (it remembers for the
     visit), and a file that is gone from its place goes off the list. */
  async function reopen(id) {
    const asked = app.asked();
    const e = entries.find((x) => x.id === id);
    if (!e) throw new Error('that file is no longer on the list');
    if (e.kind === 'web') { SM.web.open(app, e.url, { go: true }); return true; }
    if (e.kind === 'dataset') {
      SM.ui.toast(`Loading ${e.name} from statsmodels…`);
      await app.openDataset(e.key, null, asked);
      return true;
    }
    const h = e.handle;
    let may = 'granted';
    if (typeof h.queryPermission === 'function') may = await h.queryPermission({ mode: 'read' });
    if (may !== 'granted' && typeof h.requestPermission === 'function') may = await h.requestPermission({ mode: 'read' });
    if (may !== 'granted') throw new Error(`${e.name}: the browser was not let read it`);
    let file;
    try { file = await h.getFile(); } catch (err) {
      if (err && err.name === 'NotFoundError') {
        await forget(id);
        throw new Error(`${e.name} is not where it was, and is off the list. File > Open finds it where it is.`);
      }
      throw err;
    }
    await app.openFiles([file], { handles: [h], asked });
    return true;
  }

  // (pressed again while it is still being opened: it is opened once)
  const coming = new Set();
  const run = (id) => {
    if (coming.has(id)) return Promise.resolve();
    coming.add(id);
    return reopen(id).catch((e) => SM.ui.toast(e.message || String(e), { error: true })).finally(() => coming.delete(id));
  };

  /* ---- words ----------------------------------------------------------------- */
  function where(e) {
    if (e.kind === 'dataset') return 'a statsmodels dataset';
    if (e.kind === 'file') return 'a file on this computer';
    try { return new URL(e.url).hostname; } catch (err) { return 'a web address'; }
  }

  const when = (ms) => (SM.session ? SM.session.when(ms) : new Date(ms).toLocaleString());

  /* ---- the Home tab's part ------------------------------------------------------ */
  function homeBox() {
    if (!keeps() || !entries.length) return null;          // nothing to list: no part
    const box = el('section', { class: 'sm-recent', 'aria-label': 'Recent files' });
    box.append(el('div', { class: 'sm-recent-head' }, el('h3', { text: 'Recent files' }), typeof KvotInfo !== 'undefined' ? KvotInfo.slot('home:recent') : null));
    const ul = el('ul', { class: 'sm-keptlist' });
    for (const e of entries) {
      const openBtn = el('button', { type: 'button', class: 'sm-btn small', text: 'Open', 'aria-label': `Open ${e.name} again` });
      openBtn.addEventListener('click', () => run(e.id));
      const forgetBtn = el('button', { type: 'button', class: 'sm-btn small', text: 'Forget', 'aria-label': `Take ${e.name} off the list` });
      // (the list is drawn again: the keyboard goes on from the button that stands there, or the one before)
      forgetBtn.addEventListener('click', () => {
        const at = entries.indexOf(e);
        forget(e.id).then(() => {
          const left = app && app.activeTab === app.homeTab ? app.homeEl.querySelectorAll('.sm-recent .sm-kept-btns button:last-child') : [];
          if (left.length) left[Math.min(at, left.length - 1)].focus({ preventScroll: true });
        }, (err) => SM.ui.toast(err.message || String(err), { error: true }));
      });
      ul.append(el('li', { dataset: { recent: e.id, kind: e.kind } },
        el('span', { class: 'sm-kept-when', text: when(e.when) }),
        el('span', { class: 'sm-kept-what' }, el('strong', { text: e.name }), ` · ${where(e)}`),
        el('span', { class: 'sm-kept-btns' }, openBtn, forgetBtn)));
    }
    box.append(ul);
    return box;
  }

  /* ---- the menu, and the words of the (i) -------------------------------------- */
  SM.commands.register({
    menu: 'File', label: 'Open Recent', order: 24,
    enabled: () => keeps() && entries.length > 0,
    submenu: () => (entries.length ? [...entries.map((e) => ({ label: `${e.name} · ${where(e)}`, action: () => run(e.id) })), { separator: true }, { label: 'Clear Recent Files', action: () => clear() }]
      : [{ label: '(nothing opened lately)', disabled: true }]),
    about: 'The files, web addresses and statsmodels datasets opened lately, to open again; Clear Recent Files empties the list. Home lists the same, each with Forget.',
    topics: {
      'home:recent': {
        kicker: 'Home', title: 'Recent files',
        lead: 'What was opened lately, the latest first, ten at the most: **Open** opens one again, **Forget** takes it off the list. File > Open Recent has the same list, and Clear Recent Files, which empties it.',
        sections: [
          { heading: 'What is listed', choices: [
            ['A file on this computer', 'Opened by File > Open or dropped on the page, in a browser that gives a page a handle to a file: Chrome and Edge do, Safari and Firefox do not, and there no file from the disk is listed. The file is read again as it is on the disk when it is opened; the browser asks first whether the page may read it. A file moved or deleted since goes off the list.'],
            ['A web address', 'A file opened by File > Open from Web Address: it is fetched again.'],
            ['A statsmodels dataset', 'Loaded again in the Python engine.'],
          ] },
          { heading: 'Where the list is', text: 'In this browser\'s own storage, and nowhere else: the names, the web addresses, and for a file on this computer the browser\'s handle to it, not the file. It is kept while **Keep my work in this browser** is ticked (Home, or File > Keep Work in This Browser); unticking that forgets the list. The examples are not listed: Home has them all.' },
        ],
        more: { label: 'Saving your work', id: 'help-saving' },
      },
    },
  });

  /* ---- the start ------------------------------------------------------------------ */
  SM.whenApp((a) => {
    app = a;
    load();
    // (another tab of the page may have opened something meanwhile)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
  });

  SM.recent = Object.freeze({ keeps, add, list: () => entries.slice(), reopen, forget, clear, homeBox, MAX });
}(typeof self !== 'undefined' ? self : this));

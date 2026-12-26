/* ==========================================================================
   SMUI.HTML: THE WORK OF A VISIT, KEPT IN THE BROWSER

   A reload, a tab closed by mistake or a browser that stops would take the
   open tables, reports and notebooks with it. So the page keeps them in
   this browser's own database (IndexedDB) while they are worked on, and the
   Home tab of the next visit offers them again: Open brings a visit's
   tables, reports (run again), notebooks and tab groups back, as a project
   file does; Forget removes it. Nothing is sent anywhere.

   What is kept: the visit in hand and the three before it, none older than
   thirty days. A table of more than five million cells is not kept (the
   visit's line says so). The page looks every few seconds, and when it goes
   out of sight, for something that changed, and writes only that: a table's
   values when they changed, its row states when those did, the reports'
   settings and the tab groups (small) whenever any of it did. With nothing
   open nothing is written, so that what was kept last stays.

   Keep my work in this browser (Home, and File > Keep Work in This
   Browser) turns it off, which forgets everything kept, and on again; the
   choice is kept in localStorage ('smui.keepWork', '0' for off), and other
   tabs that have the page open follow it. The list of files opened lately
   (smui-recent.js) is kept and forgotten with it.

   Leaving the page: the browser asks first where that would lose work, and
   only there. Work is lost when it has changes that are in no file (a
   table edited or made in the page, a notebook edited: SM.app.unsaved())
   and the browser does not keep it: keeping is off, the window lets the
   page keep nothing, the last write failed, or the table is too large to
   keep. Whoever stays is told what is not saved. It asks, too, where such
   work was changed since the last write that is known to have got
   through (pending()): the write begun as the page goes is not waited
   for by a browser, and for a table of some hundred thousand cells it
   does not get through (measured in Chrome: kept to 100,000 cells, half
   the time at 500,000, never at two million). While the question stands
   the write goes on (kept every time at two million cells, and at five
   million once the question had stood a second), and whoever stays is
   told that the changes are kept. The transaction is told to commit as
   soon as its puts are asked for (txOn), and is begun before leaving()
   returns: a page that is going does not come back to end a transaction,
   and without the commit what is written with no question asked (the
   first write of a visit, row states) was lost at a reload; a write that
   waited for a read first was not made while the question stood.

   In the database 'smui-work': the store 'visits' has a record for each
   visit (when, which tables, the reports as a project file has them, the
   tab groups), and 'parts' the larger pieces under '<visit>|table|<id>',
   '<visit>|rows|<id>' and '<visit>|notebooks', so that one of them is
   written without the others.

     SM.session.state            'on', 'off' or 'unavailable' (no database)
     SM.session.earlier()        the visits kept, the latest first
     SM.session.flush()          write now what has changed (a promise)
     SM.session.reopen(id)       a kept visit, opened in this one
     SM.session.forget(id)       a kept visit, removed
     SM.session.setKeeping(on)   on, or off and everything forgotten
     SM.session.homeBox(app)     the Home tab's part
     SM.session.atRisk()         the names of what leaving now would lose
     SM.session.pending()        the names of what is kept, but changed since
                                 the last write known to have got through
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { el } = SM.util;

  const DB = 'smui-work';
  const KEY = 'smui.keepWork';
  const KEEP_VISITS = 3;            // the visits kept beside the one in hand
  const KEEP_DAYS = 30;
  const MAX_CELLS = 5e6;            // a larger table is not kept
  const EVERY_MS = 4000;

  let app = null;
  let state = 'on';
  let visit = null;                 // { id, started }
  let written = new Map();          // table id -> { key, rows, work }: what the database has of this visit
  let writtenNotebooks = null;
  let lastSig = null;
  let asked = null;                 // the signature of what the database was last asked to write, whether it has answered or not
  let saving = null;                // the write under way
  let again = false;
  let beside = null;                // what was asked for beside it as the page went
  let blind = false;                // written as the page went, with no look at what the database still has: the next look makes up for it
  let earlier = [];                 // the other visits' records, the latest first
  const adopted = new Set();        // visits opened in this one: gone once this one is written
  const rowTick = new WeakMap();    // table -> its row state changes, counted
  let warned = false;
  let failing = false;              // the last write did not get through

  const newVisit = () => ({ id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, started: Date.now() });

  function hash(s) {
    let h = 2166136261;
    const t = String(s == null ? '' : s);
    for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  /* ---- the database ------------------------------------------------------- */
  let dbp = null;
  let dbNow = null;                 // the database, once it is open: what a write as the page goes is begun on
  function open() {
    if (!dbp) {
      dbp = new Promise((res, rej) => {
        let req;
        try { req = root.indexedDB.open(DB, 1); } catch (e) { rej(e); return; }
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('visits')) db.createObjectStore('visits', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('parts')) db.createObjectStore('parts');
        };
        req.onsuccess = () => {
          const db = req.result;
          const gone = () => { if (dbNow === db) dbNow = null; dbp = null; };
          db.onversionchange = () => { db.close(); gone(); };
          db.onclose = gone;                    // (the browser took its storage away)
          dbNow = db;
          res(db);
        };
        req.onerror = () => rej(req.error || new Error('the browser refused its storage'));
        req.onblocked = () => rej(new Error('the browser\'s storage is held by another tab'));
      });
      dbp.catch(() => { dbp = null; });
    }
    return dbp;
  }

  /* One transaction over both stores: fn(visits, parts) asks for what it
     needs, and what it returns is the answer once all of it is done. A
     transaction that writes is told to commit as soon as it has been asked
     everything: a browser otherwise commits only once the page has heard
     the answer to each request, which a page being closed never does, and
     what it wrote as it went was lost. ends: a question is told so too, as
     a write that stands behind it as the page goes was lost as well. (Not
     one for a table: Chrome says that it is over before it has the values.) */
  function txOn(db, mode, fn, ends = mode === 'readwrite') {
    return new Promise((res, rej) => {
      let t;
      try { t = db.transaction(['visits', 'parts'], mode); } catch (e) { rej(e); return; }
      let out;
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error || new Error('the browser\'s storage failed'));
      t.onabort = () => rej(t.error || new Error('the browser\'s storage gave up'));
      try {
        out = fn(t.objectStore('visits'), t.objectStore('parts'));
        if (ends && typeof t.commit === 'function') t.commit();
      } catch (e) { try { t.abort(); } catch (e2) { /* done already */ } rej(e); }
    });
  }

  const tx = (mode, fn, ends) => open().then((db) => txOn(db, mode, fn, ends));

  const partsOf = (id) => root.IDBKeyRange.bound(`${id}|`, `${id}|\uffff`);

  /* ---- what a visit is made of -------------------------------------------- */
  const notebooks = () => (SM.notebook ? SM.notebook.notebooks : []);

  // what of a table makes its values worth writing again (its notes, its
  // source and the widths set by hand change without a change of version)
  const widths = (t) => { let s = ''; for (const c of t.columns) if (c.width) s += `${c.id}:${c.width},`; return s; };
  const tableKey = (t) => `${t.version}|${t.name}|${hash(t.notes)}|${hash(t.source)}|${widths(t)}`;

  const tooLarge = (t) => t.nrows * Math.max(1, t.columns.length) > MAX_CELLS;

  /* A table as a project file has it, without its row states (they change
     with every selection, and are written by themselves), its numbers as
     typed arrays: a tenth of the time to write, and infinities stay. */
  function packTable(t, plain) {
    let j = t.toJSON();
    if (plain) j = JSON.parse(JSON.stringify(j));
    delete j.rowStates; delete j.colors; delete j.markers;
    for (const c of j.columns) {
      if (c.dataType !== 'numeric' || !Array.isArray(c.values)) continue;
      const a = new Float64Array(c.values.length);
      let ok = true;
      for (let i = 0; i < a.length; i++) {
        const v = c.values[i];
        if (v == null) a[i] = NaN; else if (typeof v === 'number') a[i] = v; else { ok = false; break; }
      }
      if (ok) c.values = a;
    }
    return j;
  }

  const packRows = (t) => ({ state: t.state.slice(), color: t.color.slice(), marker: t.marker.slice() });

  function unpackTable(part, rows) {
    const j = { ...part, columns: (part.columns || []).map((c) => (ArrayBuffer.isView(c.values) ? { ...c, values: Array.from(c.values) } : c)) };
    if (rows) { j.rowStates = Array.from(rows.state || []); j.colors = Array.from(rows.color || []); j.markers = Array.from(rows.marker || []); }
    return j;
  }

  /* The visit as it stands: the tables that are kept, the reports and the
     notebooks as a project file has them, and the tab groups, a tab by its
     place among those. */
  function snapshot() {
    const nbs = notebooks();
    const kept = app.tables.filter((t) => !tooLarge(t));
    // (a report of a table that is not kept could not be run again: it is not kept either)
    const reps = app.reports.filter((r) => !r.table || kept.includes(r.table));
    const at = (list, x) => (list.includes(x) ? list.indexOf(x) : null);
    const ref = (word, i) => (i == null ? null : `${word}:${i}`);
    const refOf = (tab) => (tab === app.homeTab ? 'home' : tab === app.helpTab ? 'help'
      : tab.kind === 'table' ? ref('table', at(kept, tab.table))
        : tab.kind === 'report' ? ref('report', at(reps, tab.report))
          : tab.notebook ? ref('notebook', at(nbs, tab.notebook)) : null);
    return {
      kept, nbs,
      skipped: app.tables.filter(tooLarge).map((t) => t.name),
      reports: reps.map((r) => r.toJSON()),
      layout: app.dock.layout(refOf),
    };
  }

  const notebookSig = (nbs) => JSON.stringify(nbs.map((n) => [n.name, n.cells.map((c) => [c.type, hash(c.source), c.count, (c.outputs || []).length])]));

  function signature(s) {
    return JSON.stringify([s.kept.map((t) => [t.id, tableKey(t), rowTick.get(t) || 0]), s.skipped, s.reports, notebookSig(s.nbs), s.layout]);
  }

  /* ---- writing ------------------------------------------------------------ */
  function fail(e) {
    failing = true;
    // (a private window, a full disk, storage turned off: said once, and the visit goes on)
    if (e && e.name === 'QuotaExceededError') {
      if (!warned) SM.ui.toast('This browser\'s storage is full: the work of this visit is not kept for the next one. File > Save Project saves it to a file.', { error: true, ms: 9000 });
      warned = true;
      return;
    }
    console.warn('smui: the work of this visit is not kept in the browser:', e);
    if (state === 'on' && !written.size && !earlier.length) { state = 'unavailable'; if (app) app._renderHome(); }
  }

  // put, with what cannot be copied as it is (a function left in a value) written as its JSON
  function put(store, key, make) {
    try { store.put(make(false), key); } catch (e) { if (e && e.name === 'DataCloneError') store.put(make(true), key); else throw e; }
  }

  /* now: the page is going (closed, reloaded, left, out of sight), and what
     is not asked of the database before this call returns may never be.
     Then nothing is waited for first: the look at what the database still
     has is left out, and the transaction is begun on the open database. */
  async function write(now = false) {
    if (state !== 'on' || !app) return false;
    const s = snapshot();
    if (!s.kept.length && !s.nbs.length) return false;       // nothing open: what was kept last stays
    const sig = signature(s);
    const same = sig === lastSig;
    if (now ? same || sig === asked : same && !blind) return false;
    const db = now ? dbNow : null;
    if (!db) {
      const before = asked;
      // another tab's tidying may have taken this visit: what is not there any more is written again
      const there = new Set((await tx('readonly', (visits, parts) => parts.getAllKeys(partsOf(visit.id)), true)).result);
      if (asked !== before) return false;                    // (the page went meanwhile, and wrote: flush() looks again)
      blind = false;
      let whole = true;
      for (const id of [...written.keys()]) if (!there.has(`${visit.id}|table|${id}`)) { written.delete(id); whole = false; }
      if (writtenNotebooks && !there.has(`${visit.id}|notebooks`)) { writtenNotebooks = null; whole = false; }
      if (same && whole) return false;
    }
    const next = new Map();
    const nbSig = s.nbs.length ? notebookSig(s.nbs) : '';     // (no notebooks, no part)
    const meta = JSON.parse(JSON.stringify({
      id: visit.id, started: visit.started, saved: Date.now(),
      tables: s.kept.map((t) => ({ id: t.id, name: t.name, nrows: t.nrows, ncols: t.columns.length })),
      skipped: s.skipped, nreports: s.reports.length, nnotebooks: s.nbs.length,
      reports: s.reports, layout: s.layout,
    }));
    const all = (visits, parts) => {
      asked = sig;
      if (db) blind = true;
      visits.put(meta);
      for (const t of s.kept) {
        const was = written.get(t.id) || {};
        const key = tableKey(t), rows = rowTick.get(t) || 0;
        if (was.key !== key) put(parts, `${visit.id}|table|${t.id}`, (plain) => packTable(t, plain));
        if (was.key !== key || was.rows !== rows) parts.put(packRows(t), `${visit.id}|rows|${t.id}`);
        // (work: what of the table beside its values is work, see SM.app._extras: worked out
        // again only where the row states, the name or the notes have changed)
        next.set(t.id, { key, rows, work: was.key === key && was.rows === rows && was.work != null ? was.work : app._extras(t) });
      }
      for (const id of written.keys()) if (!next.has(id)) { parts.delete(`${visit.id}|table|${id}`); parts.delete(`${visit.id}|rows|${id}`); }
      if (nbSig !== (writtenNotebooks || '')) {
        if (nbSig) parts.put(JSON.parse(JSON.stringify(s.nbs.map((n) => n.toJSON()))), `${visit.id}|notebooks`);
        else parts.delete(`${visit.id}|notebooks`);
      }
      // a visit opened in this one is in this one now
      for (const id of adopted) { visits.delete(id); parts.delete(partsOf(id)); }
    };
    await (db ? txOn(db, 'readwrite', all) : tx('readwrite', all)).catch((e) => { asked = null; throw e; });
    written = next;
    writtenNotebooks = nbSig;
    lastSig = sig;
    adopted.clear();
    failing = false;
    return true;
  }

  /* Write what has changed. One write at a time: a call during one has the
     write under way look once more when it is done, and gets its promise
     (of whether anything was written). The calls must not each start
     another look of their own: two that did, one on top of the other, kept
     calling each other with nothing to write and never let the page go on.
     Only a page that is going does not wait for the write under way, which
     may itself be waiting for an answer that never comes any more: what
     there is to write is asked for beside it, once. */
  const failed = (e) => { fail(e); return false; };
  function flush({ now = false } = {}) {
    if (saving) {
      again = true;
      if (now) beside = Promise.all([beside, write(true).catch(failed)]).then((all) => all.some(Boolean));
      return saving;
    }
    const run = async () => {
      let wrote = false, first = now;
      do {
        again = false;
        // (write() runs as far as its first wait before this call returns)
        const w = write(first).catch(failed);
        first = false;
        if (await w) wrote = true;
        const b = beside;
        beside = null;
        if (await b) wrote = true;
      } while (again);
      return wrote;
    };
    saving = run().finally(() => { saving = null; });
    return saving;
  }

  /* ---- the visits kept ------------------------------------------------------ */
  /* The records, the latest first; those too old or too many are removed. */
  async function tidy() {
    const all = (await tx('readonly', (visits) => visits.getAll())).result || [];
    const others = all.filter((v) => v && v.id !== visit.id).sort((a, b) => (b.saved || 0) - (a.saved || 0));
    const old = Date.now() - KEEP_DAYS * 86400e3;
    const keep = others.filter((v, i) => i < KEEP_VISITS && (v.saved || 0) >= old);
    const drop = others.filter((v) => !keep.includes(v));
    if (drop.length) await tx('readwrite', (visits, parts) => { for (const v of drop) { visits.delete(v.id); parts.delete(partsOf(v.id)); } });
    earlier = keep.filter((v) => !adopted.has(v.id));
  }

  async function read(id) {
    const meta = (await tx('readonly', (visits) => visits.get(id))).result;
    if (!meta) throw new Error('that work is no longer kept in this browser');
    const got = await tx('readonly', (visits, parts) => ({
      tables: (meta.tables || []).map((t) => [parts.get(`${id}|table|${t.id}`), parts.get(`${id}|rows|${t.id}`)]),
      notebooks: parts.get(`${id}|notebooks`),
    }));
    const tables = [];
    (meta.tables || []).forEach((t, i) => {
      const part = got.tables[i][0].result;
      if (!part) throw new Error(`the table ${t.name} is missing from what was kept`);
      tables.push({ id: t.id, ...unpackTable(part, got.tables[i][1].result) });
    });
    return { format: 'smui-project', version: 1, saved: new Date(meta.saved || Date.now()).toISOString(), tables, reports: meta.reports || [], notebooks: got.notebooks.result || [], layout: meta.layout || null };
  }

  const coming = new Set();        // the visits being opened: pressed again, one is opened once
  async function reopen(id) {
    if (coming.has(id)) return;
    coming.add(id);
    const wanted = app.asked();       // (taken as it is asked for; asked, here, is what the disk was asked)
    const v = earlier.find((x) => x.id === id);
    let j;
    try { j = await read(id); } finally { coming.delete(id); }
    app.loadProject(j, { what: v ? `the work of ${when(v.saved).toLowerCase()}` : 'the kept work', saved: false, asked: wanted });
    // it is this visit's now: off the list, and out of the database once this visit is written
    adopted.add(id);
    earlier = earlier.filter((x) => x.id !== id);
    app._renderHome();
    lastSig = null; asked = null;
    await flush();
    // (nothing of it came back, so nothing was written: it stays kept)
    if (adopted.has(id)) { adopted.delete(id); await tidy(); app._renderHome(); }
  }

  async function forget(id) {
    await tx('readwrite', (visits, parts) => { visits.delete(id); parts.delete(partsOf(id)); });
    adopted.delete(id);
    earlier = earlier.filter((x) => x.id !== id);
    if (app) app._renderHome();
  }

  function keeping() {
    try { return localStorage.getItem(KEY) !== '0'; } catch (e) { return true; }
  }

  async function setKeeping(on) {
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* for this visit only */ }
    if (on) {
      state = 'on';
      visit = newVisit();
      written = new Map(); writtenNotebooks = null; lastSig = null; asked = null; warned = false; failing = false;
      if (app) app._renderHome();
      // (the database open from here on: a write as the page goes is begun on it)
      await open().catch(fail);
      await flush();
      return;
    }
    state = 'off';
    earlier = [];
    adopted.clear();
    written = new Map(); writtenNotebooks = null; lastSig = null; asked = null; failing = false;
    if (app) app._renderHome();
    // the list of files opened lately goes with it
    const recent = SM.recent ? SM.recent.clear().catch(() => {}) : null;
    if (saving) await saving;
    try { await tx('readwrite', (visits, parts) => { visits.clear(); parts.clear(); }); } catch (e) { /* nothing was kept */ }
    await recent;
  }

  /* ---- leaving the page ------------------------------------------------------ */
  // The names of what leaving now would lose: changes that are in no file
  // and that this browser does not keep.
  function atRisk() {
    if (!app) return [];
    const u = app.unsaved();
    const kept = state === 'on' && !failing;
    return [...u.tables.filter((t) => !kept || tooLarge(t)).map((t) => t.name), ...(kept ? [] : u.notebooks.map((n) => n.name))];
  }

  // The names of what is in no file and is kept, but was changed since the
  // last write that is known to have got through: it is being written, or
  // about to be.
  function pending() {
    if (!app || state !== 'on') return [];
    const u = app.unsaved();
    const names = u.tables.filter((t) => {
      if (tooLarge(t)) return false;
      const was = written.get(t.id);
      return !was || was.key !== tableKey(t) || was.work !== app._extras(t);
    }).map((t) => t.name);
    const nbs = notebooks();
    if (u.notebooks.length && (nbs.length ? notebookSig(nbs) : '') !== (writtenNotebooks || '')) names.push(...u.notebooks.map((n) => n.name));
    return names;
  }

  function leaving(ev) {
    if (state === 'on') flush({ now: true });     // what has changed since the last look, written as the page goes
    const lost = atRisk();
    const late = pending().filter((name) => !lost.includes(name));
    if (!lost.length && !late.length) return;
    ev.preventDefault();
    ev.returnValue = '';                      // (what older browsers ask on)
    // the browser's question says nothing of what: whoever stays is told,
    // once the write that was begun has ended
    setTimeout(() => {
      Promise.resolve(saving).then(() => {
        const names = atRisk();
        const shown = names.slice(0, 4).join(', ') + (names.length > 4 ? ` and ${names.length - 4} more` : '');
        if (names.length) SM.ui.toast(`Not saved to a file, and not kept in this browser: ${shown}. File > Save Project saves everything that is open.`, { ms: 9000 });
        else if (!pending().length) SM.ui.toast('The last changes are kept in this browser now.', { ms: 6000 });
      });
    }, 300);
  }

  /* ---- words ---------------------------------------------------------------- */
  function when(ms) {
    const d = new Date(ms), now = new Date();
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const days = Math.round((day(now) - day(d)) / 86400e3);
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    if (days === 0) return `Today ${hm}`;
    if (days === 1) return `Yesterday ${hm}`;
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ''} ${hm}`;
  }

  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  function what(v) {
    const ts = v.tables || [];
    const names = ts.slice(0, 3).map((t) => `${t.name} (${t.nrows} × ${t.ncols})`);
    if (ts.length > 3) names.push(`${ts.length - 3} more`);
    const parts = [];
    if (names.length) parts.push(names.join(', '));
    if (v.nreports) parts.push(count(v.nreports, 'report'));
    if (v.nnotebooks) parts.push(count(v.nnotebooks, 'notebook'));
    let text = parts.join('; ');
    if (v.skipped && v.skipped.length) text += `${text ? '. ' : ''}Not kept, too large: ${v.skipped.join(', ')}`;
    return text;
  }

  /* ---- the Home tab's part ---------------------------------------------------- */
  // the box is made anew whenever Home is drawn: the keyboard's place goes to what stands there now
  function refocus(sel) {
    const e = app && app.homeEl ? app.homeEl.querySelector(`.sm-kept ${sel.split(',').map((x) => x.trim()).join(', .sm-kept ')}`) : null;
    if (e && app.activeTab === app.homeTab) e.focus({ preventScroll: true });
  }

  function homeBox() {
    const box = el('section', { class: 'sm-kept', 'aria-label': 'Work kept in this browser' });
    const info = typeof KvotInfo !== 'undefined' ? KvotInfo.slot('home:kept') : null;
    if (state === 'unavailable') {
      box.append(el('p', { class: 'sm-ob-note sm-kept-keep' }, 'This window does not let the page keep work for the next visit (a private window, or the browser\'s storage is off): File > Save Project saves it to a file.', info));
      return box;
    }
    if (state === 'on' && earlier.length) {
      box.append(el('h3', { text: 'Continue where you left off' }));
      const ul = el('ul', { class: 'sm-keptlist' });
      for (const v of earlier) {
        const openBtn = el('button', { type: 'button', class: 'sm-btn small', text: 'Open', 'aria-label': `Open the work of ${when(v.saved)}` });
        openBtn.addEventListener('click', () => { openBtn.disabled = true; reopen(v.id).catch((e) => { SM.ui.toast(`Kept work: ${e.message || e}`, { error: true }); app._renderHome(); }); });
        const forgetBtn = el('button', { type: 'button', class: 'sm-btn small', text: 'Forget', 'aria-label': `Forget the work of ${when(v.saved)}` });
        // (the box is drawn again: the keyboard goes on from the next visit's button, or the tick box)
        forgetBtn.addEventListener('click', () => { forget(v.id).then(() => refocus('.sm-kept-btns button:last-child, .sm-kept-keep input'), (e) => SM.ui.toast(`Kept work: ${e.message || e}`, { error: true })); });
        ul.append(el('li', { dataset: { visit: v.id } },
          el('span', { class: 'sm-kept-when', text: when(v.saved) }),
          el('span', { class: 'sm-kept-what', text: what(v) }),
          el('span', { class: 'sm-kept-btns' }, openBtn, forgetBtn)));
      }
      box.append(ul);
    }
    const cb = el('input', { type: 'checkbox' });
    cb.checked = state === 'on';
    cb.addEventListener('change', () => { const done = setKeeping(cb.checked); refocus('.sm-kept-keep input'); done.catch(fail); });
    box.append(el('p', { class: 'sm-ob-note sm-kept-keep' }, el('label', null, cb, 'Keep my work in this browser for the next visit'), info));
    return box;
  }

  /* ---- the menu, and the words of the (i) ------------------------------------ */
  SM.commands.register({
    menu: 'File', label: 'Reopen Earlier Work', order: 150,
    enabled: () => state === 'on' && earlier.length > 0,
    submenu: () => (earlier.length ? earlier.map((v) => ({ label: `${when(v.saved)}: ${what(v)}`, action: () => reopen(v.id) }))
      : [{ label: '(no earlier work is kept)', disabled: true }]),
    about: 'The tables, reports and notebooks of an earlier visit, kept in this browser: opened again in this one, the reports run again. Home lists the same visits, with Forget.',
    topics: {
      'home:kept': {
        kicker: 'Home', title: 'Work kept in this browser',
        lead: 'While you work, the page keeps the open tables, reports and notebooks in this browser\'s own storage, so that a reload, a tab closed by mistake or a browser that stops does not lose them. Nothing is sent anywhere.',
        sections: [
          { heading: 'What is kept', list: [
            'Every open table as File > Save Table writes it: its values, modeling types, formats, formulas, column properties, scripts and row states.',
            'Every report as its settings (roles, options, filters, closed outlines), not its numbers: opened again, it is run again.',
            'Every notebook with its outputs, and the tab groups as they were arranged.',
            'A table of more than five million cells is not kept; the visit\'s line names it. The steps of Edit > Undo are not kept.',
          ] },
          { heading: 'Opening it again', text: 'Home lists the visits kept, the latest first, each with its tables. **Open** brings one into the visit in hand, beside whatever is open, as File > Open Project does; **Forget** removes it from the browser. File > Reopen Earlier Work has the same visits.' },
          { heading: 'How long', text: 'The visit in hand and the three before it, none older than thirty days. The page writes a few seconds after a change, so the very last one may be missing after a crash. A visit with nothing open leaves what was kept before as it is.' },
          { heading: 'Turning it off', text: 'Untick **Keep my work in this browser** (here, or File > Keep Work in This Browser): everything kept is forgotten at once, the list of recent files with it, and nothing more is written, by any tab of this browser, until it is ticked again. A private window keeps nothing after it is closed. For a file of your own, to keep or to take to another computer, use File > Save Project.' },
          { heading: 'Leaving the page', text: 'The browser asks before the page is closed, reloaded or left only where that would lose work: a table changed or made here, or a notebook edited, that is in no file (File > Save Table, Export and Save Project write files) and that the browser does not keep, because keeping is off, the window keeps nothing, the storage is full, or the table has more than five million cells. Whoever stays is told which. It asks, too, where such work was changed in the last few seconds and is only now being written to the browser\'s storage: stay, and the page says a moment later that it is kept. A change is one of a table\'s values, columns, notes or name, or of which rows are excluded, hidden, labelled, coloured or marked; which rows are selected is not one. Reports are not counted: they are run again from their tables.' },
        ],
        more: { label: 'Saving your work', id: 'help-saving' },
      },
    },
  });

  SM.commands.register({
    menu: 'File', label: 'Keep Work in This Browser', order: 160,
    enabled: () => state !== 'unavailable',
    checked: () => state === 'on',
    action: () => setKeeping(state !== 'on').then(() => SM.ui.toast(state === 'on' ? 'The work of each visit is kept in this browser for the next one' : 'Nothing is kept in this browser: what was kept is forgotten')),
    about: 'Whether the page keeps the open tables, reports and notebooks in this browser\'s storage for the next visit, and the list of recent files (ticked at the start). Unticking it forgets everything kept. While it is unticked, the browser asks before a page with changes that are in no file is left.',
  });

  /* ---- the start --------------------------------------------------------------- */
  SM.whenApp((a) => {
    app = a;
    visit = newVisit();
    root.addEventListener('beforeunload', leaving);
    if (!root.indexedDB || !root.IDBKeyRange) { state = 'unavailable'; app._renderHome(); return; }
    state = keeping() ? 'on' : 'off';
    const watch = (t) => { t.on('rowstate', () => rowTick.set(t, (rowTick.get(t) || 0) + 1)); };
    app.tables.forEach(watch);
    app.on('tableadded', watch);
    if (state === 'on') tidy().then(() => app._renderHome(), fail);
    else app._renderHome();
    // every few seconds while the page is seen (not on top of a write that is
    // still under way), and as it goes out of sight
    setInterval(() => { if (state === 'on' && document.visibilityState === 'visible' && !saving) flush(); }, EVERY_MS);
    document.addEventListener('visibilitychange', () => { if (state === 'on' && document.visibilityState === 'hidden') flush({ now: true }); });
    root.addEventListener('pagehide', () => { if (state === 'on') flush({ now: true }); });
    // the choice is the browser's: made in another tab, it holds in this one
    root.addEventListener('storage', (ev) => {
      if (ev.key !== KEY || ev.newValue == null || state === 'unavailable') return;
      if (keeping() !== (state === 'on')) setKeeping(keeping()).catch(fail);
    });
  });

  SM.session = Object.freeze({
    get state() { return state; },
    get visit() { return visit ? visit.id : null; },
    earlier: () => earlier.slice(),
    flush, reopen, forget, setKeeping, homeBox, atRisk, pending, tidy: () => tidy().then(() => { if (app) app._renderHome(); }),
    when, what, MAX_CELLS, KEEP_VISITS, KEEP_DAYS,
  });
}(typeof self !== 'undefined' ? self : this));

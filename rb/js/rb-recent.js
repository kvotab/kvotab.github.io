/* ==========================================================================
   THE FILES OPENED LATELY

   A list of them, the latest first, to open again: under the tree while no
   file is open, and in the Open menu.

     a file on this computer    where the browser gives the page a handle to
                                it (Chrome and Edge). The handle is kept, not
                                the file: opened again, the file is read as it
                                is then, and the browser asks first whether
                                the page may.
     an address                 fetched again. One that holds a password or a
                                token is not listed (addressIsPlain).

   Safari and Firefox give a page no way back to a file on the disk: there the
   list has addresses only.

   It is in this browser's database 'rb-recent' and nowhere else: a record for
   each file, RECENT_MAX at most. Each can be taken off it, and all of them.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

const RECENT_DB = 'rb-recent';
const RECENT_MAX = 8;

/**
 * @typedef {Object} RecentFile
 * @property {string} id
 * @property {string} name
 * @property {number} when - When it was opened last, in ms since the epoch
 * @property {FileSystemFileHandle} [handle] - A file on this computer
 * @property {{modified: number, size: number}} [was] - As that file was then: a browser does not say what folder it is in
 * @property {string} [url] - Or an address
 */
/** The list as it is shown, the latest first. @type {RecentFile[]} */
let _recentFiles = [];

let _recentDb = null;
/** The database, opened once. @returns {Promise<IDBDatabase>} */
function recentDb() {
  if (!_recentDb) {
    _recentDb = new Promise((resolve, reject) => {
      const asked = window.indexedDB.open(RECENT_DB, 1);
      asked.onupgradeneeded = () => { asked.result.createObjectStore('files', { keyPath: 'id' }); };
      asked.onsuccess = () => {
        const db = asked.result;
        db.onversionchange = () => { db.close(); _recentDb = null; };
        resolve(db);
      };
      asked.onerror = () => reject(asked.error || new Error('no storage'));
    });
    _recentDb.catch(() => { _recentDb = null; });
  }
  return _recentDb;
}

/**
 * One transaction. What `ask` returns of the store is a request, whose
 * answer it comes to once all of it is done.
 *
 * @param {'readonly'|'readwrite'} mode
 * @param {function(IDBObjectStore): (IDBRequest|void)} ask
 */
async function recentTransaction(mode, ask) {
  const db = await recentDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('files', mode);
    const request = ask(transaction.objectStore('files'));
    transaction.oncomplete = () => resolve(request ? request.result : undefined);
    transaction.onerror = transaction.onabort = () => reject(transaction.error || new Error('no storage'));
  });
}

/** The list as it is kept: another tab may have added to it. */
async function readRecent() {
  const kept = await recentTransaction('readonly', store => store.getAll());
  return (kept || []).filter(({ id, name, handle, url }) => typeof id === 'string' && typeof name === 'string'
    && ((handle && typeof handle.getFile === 'function') || typeof url === 'string'))
    .sort((a, b) => (b.when || 0) - (a.when || 0));
}

/** One change of the list at a time. */
let _recentChange = Promise.resolve();
function changeRecent(change) {
  const done = _recentChange.then(change);
  // (a private window, storage turned off: there is no list, and no more to say of it)
  _recentChange = done.catch(e => ignoreFailure('changeRecent', e));
  return _recentChange;
}

/** Whether two entries are of one file. */
async function sameRecent(a, b) {
  if (a.url || b.url) return a.url === b.url;
  return a.handle.isSameEntry(b.handle).catch(() => false);
}

/**
 * Put a file that has been opened at the top of the list, where the page can
 * find it again (fileCameFrom).
 *
 * @param {FileSource} source
 * @returns {Promise<void>}
 */
function rememberOpened({ name, handle, url, was }) {
  if (rbInVsCode() || !window.indexedDB || !(handle || (url && addressIsPlain(url)))) return Promise.resolve();
  const entry = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, name, when: Date.now(), ...(handle ? { handle, was } : { url }) };
  return changeRecent(async () => {
    const kept = await readRecent();
    // (the latest first, two opened within one millisecond too)
    if (kept.length) entry.when = Math.max(entry.when, (kept[0].when || 0) + 1);
    const others = [];
    const gone = [];
    for (const other of kept) (await sameRecent(other, entry) ? gone : others).push(other);
    const list = [entry, ...others];
    gone.push(...list.splice(RECENT_MAX));
    await recentTransaction('readwrite', (store) => {
      store.put(entry);
      for (const { id } of gone) store.delete(id);
    });
    _recentFiles = list;
    showRecent();
  });
}

/** Take a file off the list. */
function forgetRecent(id) {
  return changeRecent(async () => {
    await recentTransaction('readwrite', (store) => { store.delete(id); });
    _recentFiles = _recentFiles.filter(entry => entry.id !== id);
    showRecent();
  });
}

/** Empty the list. */
function forgetAllRecent() {
  return changeRecent(async () => {
    await recentTransaction('readwrite', (store) => { store.clear(); });
    _recentFiles = [];
    showRecent();
  });
}

/**
 * Open a file of the list again. A file that is no longer where it was goes
 * off it.
 *
 * @param {RecentFile} entry
 * @returns {Promise<void>}
 */
async function openRecent({ id, name, handle, url }) {
  try {
    if (handle) {
      // (asked for within the click: a browser lets a page ask only then)
      if (!await mayRead(handle)) { notifyUser(`${name}: the browser was not let read it.`); return; }
      await openFiles([await handle.getFile()], [handle]);
      return;
    }
    setFileLoadProgress(0, `${name}…`);
    await openAddress(url, { context: 'openRecent', onProgress: (as, read, total) => setFileLoadProgress(total ? read / total : null, `${as} — ${kvotFormatBytes(read)}`) });
    await showOpenedFiles('openRecent');
  } catch (err) {
    hideFileLoadTicker();
    if (handle && err && err.name === 'NotFoundError') {
      await forgetRecent(id);
      notifyUser(`${name} is not where it was, and is off the list. Open finds it where it is now.`);
      return;
    }
    reportFailure('openRecent', err, { userMessage: `Could not open ${name}: ${err && err.message ? err.message : err}` });
  }
}

/* ── where it is shown ──────────────────────────────────────────────────── */

/** What tells a file of the list from another of its name: its size and when it was saved, or the site it is on. */
function recentFacts({ url, was }) {
  if (was && was.size >= 0) return `${kvotFormatBytes(was.size)}, saved ${momentText(was.modified)}`;
  try { return new URL(url).hostname; } catch (_) { return 'on this computer'; }
}

/** The list under the tree's note while no file is open, and in the Open menu. */
function showRecent() {
  const box = document.getElementById('recentFiles');
  if (box) {
    const had = box.contains(document.activeElement) ? [...box.querySelectorAll('.rb-recent-forget')].indexOf(document.activeElement) : -1;
    box.hidden = fileOrder.length > 0 || rbInVsCode();
    box.replaceChildren();
    if (!box.hidden && _recentFiles.length) {
      const list = _el('ul');
      for (const entry of _recentFiles) {
        const open = _el('button', 'rb-recent-open', entry.name);
        open.type = 'button';
        open.title = `${entry.url || 'Open it again, as it is on the disk now'}\nOpened last ${momentText(entry.when)}`;
        open.addEventListener('click', () => { openRecent(entry); });
        const forget = _el('button', 'rb-recent-forget', '×');
        forget.type = 'button';
        forget.title = 'Take it off the list';
        forget.setAttribute('aria-label', `Take ${entry.name} off the list`);
        forget.addEventListener('click', () => { forgetRecent(entry.id); });
        const row = _el('li');
        row.append(open, forget, _el('span', 'rb-recent-facts', recentFacts(entry)));
        list.append(row);
      }
      box.append(_el('h4', '', 'Opened before'), list);
      // One taken off: the keyboard goes on from the one that stands there now
      const left = box.querySelectorAll('.rb-recent-forget');
      if (had >= 0 && left.length) left[Math.min(had, left.length - 1)].focus({ preventScroll: true });
    }
    if (!box.hidden) {
      const example = _el('button', 'rb-recent-open', 'Open an example');
      example.type = 'button';
      example.title = 'Two runs of made-up numbers, to try the page with';
      example.addEventListener('click', () => { openExample(); });
      const line = _el('p', 'rb-recent-example', _recentFiles.length ? '' : 'No file at hand? ');
      line.append(example);
      box.append(line);
    }
  }

  const menu = document.getElementById('rbOpenMenu');
  if (!menu) return;
  for (const old of menu.querySelectorAll('.rb-menu-recent')) old.remove();
  if (!_recentFiles.length) return;
  const item = (text, hint, title, action) => {
    const button = _el('button', 'rb-menu-item rb-menu-recent');
    button.type = 'button';
    button.append(_el('span', 'rb-menu-name', text));
    button.setAttribute('role', 'menuitem');
    button.dataset.hint = hint;
    if (title) button.title = title;
    button.addEventListener('click', action);
    return button;
  };
  const line = _el('div', 'rb-menu-sep rb-menu-recent');
  line.setAttribute('role', 'separator');
  menu.append(line, _el('div', 'rb-menu-head rb-menu-recent', 'Opened before'),
    ..._recentFiles.map(entry => item(entry.name, recentFacts(entry), `${entry.url ? `${entry.url}\n` : ''}Opened last ${momentText(entry.when)}`, () => { openRecent(entry); })),
    item('Forget these files', 'the list, not the files', '', () => { forgetAllRecent(); }));
}

/** The list of the last visit; and again when the page is come back to, since another tab may have opened files. */
function loadRecent() {
  if (rbInVsCode() || !window.indexedDB) return;
  changeRecent(async () => {
    const list = (await readRecent()).slice(0, RECENT_MAX);
    // (drawn again only where it is another: something of it may have the keyboard)
    if (list.length === _recentFiles.length && list.every(({ id }, i) => id === _recentFiles[i].id)) return;
    _recentFiles = list;
    showRecent();
  });
}
document.addEventListener('DOMContentLoaded', () => { showRecent(); loadRecent(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') loadRecent(); });

/* ==========================================================================
   ZOTERIFY.HTML: WHAT THE BROWSER KEEPS FOR THE NEXT VISIT

   Two things, in this browser's database 'kvot-zoterify' and nowhere else:

     decisions   what was decided about each document's references
                 (zoterify-choices.js): a record a document, by its file
                 name, of the latest MAX_DOCUMENTS. It holds the references
                 as the page labels them, and of an item linked its URI,
                 creators, year and title: nothing of the document's text.
     files       where the browser gives a page a handle to a file or a
                 folder (Chrome and Edge), the one to the Zotero folder and
                 the one to the document, to read them again. The handle is
                 kept, not the file, and the browser asks before the page
                 may use it on another visit.

   Nothing here is needed for the page to work: where the browser refuses
   its database (a private window, storage blocked), a read answers with
   nothing and a write with false.

     ZFKeep.documents()                  [{ name, when, entries }], the latest first
     ZFKeep.keep(name, entries)          entries of a document; with none, it is forgotten
     ZFKeep.forget()                     all the decisions
     ZFKeep.file(role)                   { role, name, handle }, or null; role is
                                         'library' or 'document'
     ZFKeep.keepFile(role, handle)       with null, it is forgotten
   ========================================================================== */
(function (root) {
  'use strict';

  const DB = 'kvot-zoterify';
  const MAX_DOCUMENTS = 30;

  let opening = null;
  function open() {
    if (!opening) {
      opening = new Promise((resolve, reject) => {
        const req = root.indexedDB.open(DB, 1);
        req.onupgradeneeded = () => {
          req.result.createObjectStore('decisions', { keyPath: 'name' });
          req.result.createObjectStore('files', { keyPath: 'role' });
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => { db.close(); opening = null; };
          resolve(db);
        };
        req.onerror = () => reject(req.error || new Error('the browser refused its storage'));
        req.onblocked = () => reject(new Error('the browser’s storage is held by another tab'));
      });
      opening.catch(() => { opening = null; });
    }
    return opening;
  }

  /** One transaction on a store: `act` asks for what it needs, and the
      result of the request it returns is the answer when all of it is done. */
  async function transact(store, mode, act) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction([store], mode);
      let asked = null;
      t.oncomplete = () => resolve(asked ? asked.result : undefined);
      t.onerror = () => reject(t.error || new Error('the browser’s storage failed'));
      t.onabort = () => reject(t.error || new Error('the browser’s storage gave up'));
      asked = act(t.objectStore(store));
    });
  }

  const quiet = (e) => { console.warn('zoterify: the browser keeps nothing:', e); };
  // One write at a time, in the order they were asked for; a read finds those asked for before it.
  let chain = Promise.resolve();
  const read = (store, act, none) => chain.then(() => transact(store, 'readonly', act)).catch((e) => { quiet(e); return none; });
  function write(store, act) {
    const done = chain.then(() => transact(store, 'readwrite', act)).then(() => true, (e) => { quiet(e); return false; });
    chain = done;
    return done;
  }

  const latestFirst = (all) => all.filter((d) => d && typeof d.name === 'string' && Array.isArray(d.entries)).sort((a, b) => (b.when || 0) - (a.when || 0));
  const documents = () => read('decisions', (s) => s.getAll(), []).then(latestFirst);

  /** The entries of a document put in, or the document out; and out with the oldest, where there are too many. */
  const keep = (name, entries) => write('decisions', (s) => {
    if (entries.length) s.put({ name, when: Date.now(), entries }); else s.delete(name);
    const all = s.getAll();
    all.onsuccess = () => { for (const d of latestFirst(all.result).slice(MAX_DOCUMENTS)) s.delete(d.name); };
  });

  root.ZFKeep = Object.freeze({
    MAX_DOCUMENTS, documents, keep,
    forget: () => write('decisions', (s) => { s.clear(); }),
    file: (role) => read('files', (s) => s.get(role), null).then((f) => (f && f.handle ? f : null)),
    keepFile: (role, handle) => write('files', (s) => { if (handle) s.put({ role, name: handle.name, handle }); else s.delete(role); }),
  });
}(typeof self !== 'undefined' ? self : this));

/* ==========================================================================
   SKB QC SUMMARY: the folders to open again

   Where the browser gives a page a handle to a folder (Chrome and Edge), the
   last few are kept in its database 'kvot-skb-qc', by name and handle: never
   a file, nor anything that was read from one. The browser asks before the
   page may use a handle on another visit. Without the database (a private
   window, storage blocked) nothing is kept, and nothing else changes.
   ========================================================================== */
'use strict';
/* eslint-disable no-unused-vars */

const Kept = (() => {
  const MOST = 4;
  let opening = null;
  function open() {
    if (opening) return opening;
    opening = new Promise((resolve, reject) => {
      const req = indexedDB.open('kvot-skb-qc', 1);
      req.onupgradeneeded = () => { req.result.createObjectStore('folders', { keyPath: 'id', autoIncrement: true }); };
      req.onsuccess = () => { const db = req.result; db.onversionchange = () => { db.close(); opening = null; }; resolve(db); };
      req.onerror = () => reject(req.error || new Error('the browser refused its storage'));
      req.onblocked = () => reject(new Error('the browser’s storage is held by another tab'));
    });
    opening.catch(() => { opening = null; });
    return opening;
  }
  async function transact(mode, act) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(['folders'], mode);
      let asked = null;
      t.oncomplete = () => resolve(asked ? asked.result : undefined);
      t.onerror = t.onabort = () => reject(t.error || new Error('the browser’s storage gave up'));
      asked = act(t.objectStore('folders'));
    });
  }
  /* One at a time, in the order they were asked for. */
  let chain = Promise.resolve();
  const inTurn = (work, none) => { const done = chain.then(work).catch(() => none); chain = done; return done; };
  const all = () => transact('readonly', (s) => s.getAll()).then((list) => list.filter((f) => f?.handle).sort((a, b) => b.when - a.when));
  return Object.freeze({
    /* [{ id, name, handle, when }], the latest first. */
    folders: () => inTurn(all, []),
    keep: (handle) => inTurn(async () => {
      const list = await all(), out = [];
      let id;
      for (const f of list) if (await f.handle.isSameEntry(handle).catch(() => false)) { if (id === undefined) id = f.id; else out.push(f.id); }
      for (const f of list.filter((x) => x.id !== id && !out.includes(x.id)).slice(MOST - 1)) out.push(f.id);
      await transact('readwrite', (s) => { for (const old of out) s.delete(old); return s.put({ ...(id === undefined ? {} : { id }), name: handle.name, handle, when: Date.now() }); });
      return true;
    }, false),
    forget: (id) => inTurn(async () => { await transact('readwrite', (s) => s.delete(id)); return true; }, false),
  });
})();

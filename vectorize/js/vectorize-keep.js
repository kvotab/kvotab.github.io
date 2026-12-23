/*
  vectorize-keep.js -- the last picture and its edits, kept in this browser so
  that vectorize.html can go on with them the next time it is opened.

  One is kept, the latest, in the browser's own database (IndexedDB): its file
  as it was given, and what was done to it. It is sent nowhere. The page works
  the same where the database cannot be used: then there is nothing to go on
  with.

  The file is a row of its own, written once, and what is done to it another,
  written at each change. It is kept as bytes, not as the Blob it is: Safari
  takes no Blob into its database in a private window.
*/
'use strict';

const KVOT_VZ_KEEP = (() => {
  const BASE = 'vectorize', TABLE = 'work', ROW = 'last';
  const MOST = 40e6;          // bytes: a larger file is not kept

  // The name of each file's row: one of its own, so that what is done in one
  // window is never laid over the picture of another.
  const names = new WeakMap();
  function nameOf(blob) {
    if (!names.has(blob)) names.set(blob, `file ${Date.now()} ${Math.random()}`);
    return names.get(blob);
  }

  function open() {
    return new Promise((resolve, reject) => {
      const q = indexedDB.open(BASE, 1);
      q.onupgradeneeded = () => q.result.createObjectStore(TABLE);
      q.onsuccess = () => resolve(q.result);
      q.onerror = q.onblocked = () => reject(q.error || new Error('The database is in use.'));
    });
  }

  async function use(mode, what) {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const t = db.transaction(TABLE, mode), q = what(t.objectStore(TABLE));
        t.oncomplete = () => resolve(q.result);
        t.onerror = t.onabort = () => reject(t.error || new Error('The database did not take it.'));
      });
    } finally { db.close(); }
  }

  // One thing at a time, in the order asked for.
  let last = Promise.resolve();
  const turn = (what) => { const p = last.then(what); last = p.catch(() => {}); return p; };

  /* work in the place of what is there, where its file is there already.
     Whether it was. */
  const change = (work) => use('readwrite', (s) => {
    const q = s.getKey(work.file);
    q.onsuccess = () => { if (q.result) s.put(work, ROW); };
    return q;
  });
  /* The same, with its file. */
  const replace = (work, file) => use('readwrite', (s) => { s.clear(); s.put(file, work.file); return s.put(work, ROW); });

  return {
    MOST,
    /* What was kept, all but its file, or null. */
    get: () => turn(() => use('readonly', s => s.get(ROW))).then(v => (v && v.file ? v : null), () => null),
    /* The file of work, as get gave it, or null: another window may have put
       its own there since. */
    file: (work) => turn(() => use('readonly', s => s.get(work.file))).then((v) => {
      const blob = v ? new Blob([v.bytes], { type: v.type }) : null;
      if (blob) names.set(blob, work.file);
      return blob;
    }, () => null),
    /* Keep work, { blob, name, ... }, in place of what is there. Whether it was. */
    put: ({ blob, ...work }) => turn(async () => {
      work.file = nameOf(blob);
      if (!await change(work)) await replace(work, { type: blob.type, bytes: await blob.arrayBuffer() });
    }).then(() => true, () => false),
    drop: () => turn(() => use('readwrite', s => s.clear())).then(() => true, () => false),
  };
})();

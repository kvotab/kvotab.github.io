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

  A page that is left by a link is kept by the browser as it stands, for the
  way back. Safari keeps with it what it was asking of the database, half done,
  and whatever another page asks of the same database waits for that, for as
  long as the first is kept. So what is under way as the page goes is taken
  back, and asked again if the page is shown again. What was done last, and is
  not in the database yet, goes into localStorage, which takes it at once
  (leave); the next visit finds it there.
*/
'use strict';

const KVOT_VZ_KEEP = (() => {
  const BASE = 'vectorize', TABLE = 'work', ROW = 'last';
  const NOTE = 'vectorize.last';   // in localStorage: what the database had no time for
  const MOST = 40e6;          // bytes: a larger file is not kept
  const PATIENCE = 10;        // the seconds an answer is waited for, and for every 2 MB to write one more
  const REST = 30000;         // ms for which nothing is asked after a question that had none

  // The name of each file's row: one of its own, so that what is done in one
  // window is never laid over the picture of another. And those that are there.
  const names = new WeakMap(), there = new Set();
  function nameOf(blob) {
    if (!names.has(blob)) names.set(blob, `file ${Date.now()} ${Math.random()}`);
    return names.get(blob);
  }

  const because = (why, text) => Object.assign(new Error(text), { why });
  const underWay = new Set();   // what takes back each question that has no answer yet
  let away = null;              // while the page is gone: { back, come }, the promise that it is shown again and what fulfils it

  /* One transaction: what(store) asks, and the answer to what it returns is
     the answer when all of it is done. The seconds are counted one by one, so
     that those a computer sleeps through are not among them. */
  function ask(mode, what, patience) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(BASE, 1);
      let db = null, t = null, over = false, waited = 0;
      const end = (settle, v) => {
        if (over) return;
        over = true;
        clearInterval(clock);
        underWay.delete(takeBack);
        settle(v);
        if (db) db.close();
      };
      const giveUp = (error) => {
        if (over) return;
        try { const at = t || open.transaction; if (at) at.abort(); } catch (e) { /* it is over in the browser too */ }
        end(reject, error);
      };
      const takeBack = () => giveUp(because('left', 'The page was left.'));
      const clock = setInterval(() => { if (++waited >= patience) giveUp(because('silent', 'The database gives no answer.')); }, 1000);
      underWay.add(takeBack);
      open.onupgradeneeded = () => { try { open.result.createObjectStore(TABLE); } catch (e) { /* taken back before this was heard */ } };
      open.onerror = open.onblocked = () => end(reject, open.error || new Error('The database is in use.'));
      open.onsuccess = () => {
        if (over) { open.result.close(); return; }
        db = open.result;
        try {
          t = db.transaction(TABLE, mode);
          const q = what(t.objectStore(TABLE));
          t.oncomplete = () => end(resolve, q.result);
          t.onerror = t.onabort = () => end(reject, t.error || new Error('The database did not take it.'));
        } catch (e) { end(reject, e); }
      };
    });
  }

  let restsTill = 0;
  /* The same, when the page is there to hear the answer: asked again when it
     is back, and not at all for a while after a question that had no answer. */
  async function use(mode, what, bytes = 0) {
    for (;;) {
      while (away) await away.back;
      if (Date.now() < restsTill) throw because('silent', 'The database gives no answer.');
      try { return await ask(mode, what, PATIENCE + bytes / 2e6); } catch (e) {
        if (e.why === 'silent') restsTill = Date.now() + REST;
        if (e.why !== 'left') throw e;
      }
    }
  }

  // One thing at a time, in the order asked for.
  let last = Promise.resolve();
  const turn = (what) => { const p = last.then(what); last = p.catch(() => {}); return p; };

  // ── The note ──────────────────────────────────────────────────────────────

  const note = () => { try { return JSON.parse(localStorage.getItem(NOTE) || 'null'); } catch (e) { return null; } };
  const tear = () => { try { localStorage.removeItem(NOTE); } catch (e) { /* no storage: no note */ } };
  /* What was kept, by the database's word or by a later one in the note. */
  function latest(v) {
    const n = note(), good = !!v && !!v.file;
    if (n && good && n.file === v.file && n.at >= v.at) return n;
    if (n) tear();
    return good ? v : null;
  }

  /* work in the place of what is there, where its file is there already.
     Whether it was. */
  const change = (work) => use('readwrite', (s) => {
    const q = s.getKey(work.file);
    q.onsuccess = () => { if (q.result) s.put(work, ROW); };
    return q;
  });
  /* The same, with its file. */
  const replace = (work, file) => use('readwrite', (s) => { s.clear(); s.put(file, work.file); return s.put(work, ROW); }, file.bytes.byteLength);

  return {
    MOST,
    /* What was kept, all but its file, or null. */
    get: () => turn(() => use('readonly', s => s.get(ROW))).then(latest, () => null),
    /* The file of work, as get gave it, or null: another window may have put
       its own there since. */
    file: (work) => turn(() => use('readonly', s => s.get(work.file), MOST)).then((v) => {
      const blob = v ? new Blob([v.bytes], { type: v.type }) : null;
      if (blob) { names.set(blob, work.file); there.add(work.file); }
      return blob;
    }, () => null),
    /* Keep work, { blob, name, ... }, in place of what is there. Whether it was. */
    put: ({ blob, ...work }) => turn(async () => {
      work.file = nameOf(blob);
      if (!await change(work)) await replace(work, { type: blob.type, bytes: await blob.arrayBuffer() });
      there.add(work.file);
      tear();
    }).then(() => true, () => false),
    drop: () => { tear(); return turn(() => use('readwrite', s => s.clear())).then(() => true, () => false); },
    /* Nothing is left to keep of this file: away with what is there of it. */
    forget(blob) {
      if (!names.has(blob)) return Promise.resolve(true);
      tear();
      return turn(() => use('readwrite', (s) => {
        const q = s.get(ROW);
        q.onsuccess = () => { if (q.result && q.result.file === nameOf(blob)) s.clear(); };
        return q;
      })).then(() => true, () => false);
    },
    /* The page goes, and the browser keeps it for the way back where stays;
       work is what is not kept yet, as for put, or null. */
    leave(work, stays) {
      if (work && there.has(nameOf(work.blob))) {
        const { blob, ...rest } = work;
        try { localStorage.setItem(NOTE, JSON.stringify(Object.assign(rest, { file: nameOf(blob) }))); } catch (e) { /* no room, or no storage */ }
      }
      if (!stays || away) return;
      away = {};
      away.back = new Promise((come) => { away.come = come; });
      for (const takeBack of [...underWay]) takeBack();
    },
    /* It is shown again. */
    back() { const was = away; away = null; if (was) was.come(); },
  };
})();

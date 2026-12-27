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
   its database (a private window, storage blocked), or gives no answer, a
   read answers with nothing and a write with false, and trouble() says
   which it was.

     ZFKeep.documents()                  [{ name, when, entries }], the latest first
     ZFKeep.keep(name, entries, when)    entries of a document, decided when (now, unless
                                         that is said); with none, it is forgotten
     ZFKeep.file(role)                   { role, name, handle }, or null; role is
                                         'library' or 'document'
     ZFKeep.keepFile(role, handle)       with null, it is forgotten
     ZFKeep.trouble()                    what became of the last of these: '', or 'refused',
                                         or 'silent' where no answer came
   ========================================================================== */
(function (root) {
  'use strict';

  const DB = 'kvot-zoterify';
  const MAX_DOCUMENTS = 30;
  const PATIENCE = 10; // the seconds an answer is waited for
  const REST = 30000; // for how long nothing is asked after a question that had none; twice as long after the next

  const because = (why, text) => Object.assign(new Error(text), { why });
  const silent = () => because('silent', 'the browser’s storage gives no answer');
  const left = () => because('left', 'the page was left');

  /* ---------------------------------------------------------------------
     As the page goes
     ---------------------------------------------------------------------
     A page that is left by a link is kept by the browser as it stands, for
     the way back. Safari keeps with it what it was writing, half done, and
     whatever another page asks of the same storage waits for that, for as
     long as the first is kept. So what is under way as the page goes is
     taken back, and is asked again if the page is shown again; what is
     asked while it is gone waits for that. (A page that is closed or loaded
     again is not kept: what it was writing may still get there.)
  */
  const underWay = new Set(); // of each question, what takes it back
  let away = null; // while the page is gone: { back, come }, the promise that it is shown again and what fulfils it
  root.addEventListener('pagehide', ({ persisted }) => {
    if (!persisted || away) return;
    away = {};
    away.back = new Promise((come) => { away.come = come; });
    for (const takeBack of [...underWay]) takeBack();
  });
  root.addEventListener('pageshow', () => {
    const was = away;
    away = null;
    if (was) was.come();
  });

  /** One thing asked of the browser: its answer; or an error, the browser's own, or that the page was left, or that PATIENCE
      seconds have gone by. They are counted one by one, so that those a computer sleeps through are not among them.
      `ask(yes, no)` begins it, and gives what takes it back. */
  const answered = (ask) => new Promise((resolve, reject) => {
    let undo = null;
    let waited = 0;
    const end = (settle) => (what) => { clearInterval(clock); underWay.delete(takeBack); settle(what); };
    const giveUp = (error) => {
      end(reject)(error);
      try { undo(); } catch (e) { /* it is over in the browser too */ }
    };
    const takeBack = () => giveUp(left());
    const clock = setInterval(() => { waited += 1; if (waited >= PATIENCE) giveUp(silent()); }, 1000);
    underWay.add(takeBack);
    try { undo = ask(end(resolve), end(reject)); } catch (e) { end(reject)(e); }
  });

  let opening = null;
  function open() {
    if (!opening) {
      const mine = answered((yes, no) => {
        const req = root.indexedDB.open(DB, 1);
        let late = false;
        req.onupgradeneeded = () => {
          try {
            req.result.createObjectStore('decisions', { keyPath: 'name' });
            req.result.createObjectStore('files', { keyPath: 'role' });
          } catch (e) { /* taken back before this was heard */ }
        };
        req.onsuccess = () => {
          const db = req.result;
          const gone = () => { if (opening === mine) opening = null; };
          db.onversionchange = () => { db.close(); gone(); };
          db.onclose = gone; // (told by the browser, where it has shut it itself)
          if (late) db.close(); else yes(db);
        };
        req.onerror = () => no(req.error || new Error('the browser refused its storage'));
        req.onblocked = () => no(new Error('the browser’s storage is held by another tab'));
        return () => { late = true; if (req.transaction) req.transaction.abort(); }; // (being made, it is written to as well)
      });
      opening = mine;
      mine.catch(() => { if (opening === mine) opening = null; });
    }
    return opening;
  }
  /** The next question opens the database anew. */
  function letGo() {
    if (opening) opening.then((db) => db.close(), () => {});
    opening = null;
  }

  /** One transaction on a store: `act` asks for what it needs, and the
      result of the request it returns is the answer when all of it is done. */
  async function transact(store, mode, act) {
    const db = await open();
    return answered((yes, no) => {
      const t = db.transaction([store], mode);
      let asked = null;
      t.oncomplete = () => yes(asked ? asked.result : undefined);
      t.onabort = () => no(t.error || new Error('the browser’s storage gave up'));
      asked = act(t.objectStore(store));
      return () => t.abort();
    });
  }

  let restsTill = 0;  // nothing is asked before this
  let unanswered = 0; // how many questions in a row have had no answer
  /** The same, asked again where that is of use: when the page is back; and once with the database opened anew, since the
      browser may have shut it, as while the computer slept. */
  async function asking(store, mode, act) {
    for (let anew = false; ;) {
      while (away) await away.back;
      if (Date.now() < restsTill) throw silent();
      try {
        const answer = await transact(store, mode, act);
        unanswered = 0;
        return answer;
      } catch (e) {
        if (e.why === 'silent') {
          if (Date.now() >= restsTill) { restsTill = Date.now() + REST * 2 ** Math.min(unanswered, 5); unanswered += 1; }
          throw e;
        }
        if (e.why !== 'left') {
          if (anew) throw e;
          anew = true;
          letGo();
        }
      }
    }
  }

  let trouble = '';
  const quiet = (e) => { if (!trouble) console.warn('zoterify: the browser keeps nothing:', e); trouble = e.why === 'silent' ? 'silent' : 'refused'; };
  const fine = (v) => { trouble = ''; return v; };
  // One write at a time, in the order they were asked for; a read finds those asked for before it.
  let chain = Promise.resolve();
  const read = (store, act, none) => chain.then(() => asking(store, 'readonly', act)).then(fine, (e) => { quiet(e); return none; });
  function write(store, act) {
    const done = chain.then(() => asking(store, 'readwrite', act)).then(() => fine(true), (e) => { quiet(e); return false; });
    chain = done;
    return done;
  }

  const latestFirst = (all) => all.filter((d) => d && typeof d.name === 'string' && Array.isArray(d.entries)).sort((a, b) => (b.when || 0) - (a.when || 0));
  const documents = () => read('decisions', (s) => s.getAll(), []).then(latestFirst);

  /** The entries of a document put in, or the document out; and out with the oldest, where there are too many. */
  const keep = (name, entries, when = Date.now()) => write('decisions', (s) => {
    if (entries.length) s.put({ name, when, entries }); else s.delete(name);
    const all = s.getAll();
    all.onsuccess = () => { for (const d of latestFirst(all.result).slice(MAX_DOCUMENTS)) s.delete(d.name); };
  });

  root.ZFKeep = Object.freeze({
    MAX_DOCUMENTS, documents, keep, trouble: () => trouble,
    file: (role) => read('files', (s) => s.get(role), null).then((f) => (f && f.handle ? f : null)),
    keepFile: (role, handle) => write('files', (s) => { if (handle) s.put({ role, name: handle.name, handle }); else s.delete(role); }),
  });
}(typeof self !== 'undefined' ? self : this));

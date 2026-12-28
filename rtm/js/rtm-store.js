/* ==========================================================================
   RTM.HTML: WHAT THE BROWSER KEEPS, THE STORE UNDER IT

   The browser's own IndexedDB on the reader's computer, as much of it as the
   page needs: a database by its name, with one or more shelves of things
   that each have an `id`. Nothing in it is sent anywhere, and no other
   browser or computer has it. The reader's own models are on one
   (rtm-library.js), the earlier versions of a text and the last run on
   another (rtm-history.js).

     const store = RtmStore.open(name, shelves, idb)
     store.all(shelf)            everything on a shelf
     store.get(shelf, id)        one thing, or undefined
     store.ids(shelf)            what is there, by its ids alone
     store.put(shelf, things)    written, all of them or none: it throws
                                 where there is no room for them
     store.remove(shelf, ids)
     store.keeps()               whether what is put here is there the next
                                 time the page is opened

   Each call answers when the browser has done it. Where the browser keeps
   nothing for the page -- it has no such store, or will not open it -- the
   things are held until the page is closed, and keeps() says so. `idb` is
   the browser's indexedDB, or a stand-in for it: the tests of the two files
   above run in Node on one of their own.

   And all of it forgotten at once (rtm-ui-keeps.js), with what the page has
   in the browser beside its stores:

     RtmStore.forgetNext()       everything goes as this tab loads the page
                                 the next time
     RtmStore.forgotten          whether it went as the page was loaded now

   One global, RtmStore.
   ========================================================================== */
(function (root, factory) {
  const api = factory(root);
  root.RtmStore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  function open(name, shelves, idb = typeof indexedDB === 'undefined' ? null : indexedDB) {
    // What is held where the browser keeps nothing.
    const held = new Map(shelves.map((shelf) => [shelf, new Map()]));
    let refused = !idb;
    let opening = null;

    function connect() {
      if (!opening) {
        opening = new Promise((resolve, reject) => {
          const req = idb.open(name, 1);
          req.onupgradeneeded = () => { for (const shelf of shelves) req.result.createObjectStore(shelf, { keyPath: 'id' }); };
          req.onsuccess = () => {
            const db = req.result;
            // Another tab of a later page, or the browser clearing the site, asks for it: let go, and opened again when needed.
            db.onversionchange = () => { db.close(); opening = null; };
            db.onclose = () => { opening = null; };
            resolve(db);
          };
          req.onerror = () => reject(req.error);
        });
        opening.catch(() => { opening = null; });
      }
      return opening;
    }

    async function transact(shelf, mode, work) {
      const db = await connect();
      return new Promise((resolve, reject) => {
        const t = db.transaction(shelf, mode);
        const asked = work(t.objectStore(shelf));
        t.oncomplete = () => resolve(asked ? asked.result : undefined);
        t.onabort = () => reject(t.error || new Error('the browser stopped it'));
        t.onerror = () => {};
        // A page on its way out keeps what it has said it has written: some browsers let go of the rest.
        if (mode === 'readwrite' && t.commit) t.commit();
      });
    }

    /** Read from the browser; where it will not, what is held, from now on. */
    async function read(shelf, work, otherwise) {
      if (!refused) {
        try { return await transact(shelf, 'readonly', work); } catch (e) { refused = true; }
      }
      return otherwise(held.get(shelf));
    }

    return {
      all: (shelf) => read(shelf, (s) => s.getAll(), (m) => [...m.values()]),
      get: (shelf, id) => read(shelf, (s) => s.get(id), (m) => m.get(id)),
      ids: (shelf) => read(shelf, (s) => s.getAllKeys(), (m) => [...m.keys()]),
      async put(shelf, things) {
        if (!refused) await transact(shelf, 'readwrite', (s) => { for (const x of things) s.put(x); });
        else for (const x of things) held.get(shelf).set(x.id, x);
      },
      async remove(shelf, ids) {
        if (!refused) await transact(shelf, 'readwrite', (s) => { for (const id of ids) s.delete(id); });
        else for (const id of ids) held.get(shelf).delete(id);
      },
      keeps: () => !refused,
    };
  }

  /*
    ALL OF IT FORGOTTEN. A page writes as it is left, and from more than one place. So what is asked for in one is done by
    the next, before anything has been read there: this file comes before all that read. What the page has in the browser
    is known here by its names -- the settings and texts, the stores, and the copy of the page itself with what gives it
    (rtm-ui-offline.js, rtm-sw.js); rtm/tests/test-store.js sees that each name the page uses is among them. What is the
    site's, its light or dark theme, is not the page's to take.
  */
  const KEYS = /^kvot[-.]rtm[-.]/;
  const STORES = ['kvot-rtm-models', 'kvot-rtm-history', 'kvot-rtm-batch', 'kvot-rtm-databases'];
  const COPY = 'rtm-v1';
  const ASKED = 'kvot-rtm-forget';

  /** The copy of the page taken away. The worker that gives it may just be putting in what came last, and so begin it again: until it stays gone. */
  async function dropCopy(caches) {
    for (let tries = 0; tries < 10 && await caches.delete(COPY); tries++) await new Promise((resolve) => setTimeout(resolve, 200));
  }

  /** It throws where the browser keeps nothing. */
  const forgetNext = (at = root) => at.sessionStorage.setItem(ASKED, '1');

  /** Whether it was asked for before the page was loaded; and then it is done. `at` is the page's window, or a stand-in for it. */
  function forgetNow(at) {
    // One that the browser does not let the page have holds nothing of it.
    const each = (work) => { try { return work(); } catch (e) { return undefined; } };
    if (!at.document || each(() => at.sessionStorage.getItem(ASKED)) !== '1') return false;
    for (const box of ['localStorage', 'sessionStorage']) each(() => { for (const key of Object.keys(at[box])) if (KEYS.test(key)) at[box].removeItem(key); });
    // (A store is opened after this is done with it: the browser takes what is asked of one in turn.)
    for (const name of STORES) each(() => at.indexedDB.deleteDatabase(name));
    // The copy when the page has all its files: they may be coming from it.
    at.addEventListener('load', async () => {
      try {
        const here = new URL('./rtm', at.location.href).href;
        for (const one of await at.navigator.serviceWorker.getRegistrations()) if (one.scope === here) await one.unregister();
        await dropCopy(at.caches);
      } catch (e) { /* a browser that has no copies */ }
    });
    return true;
  }

  return { open, forgetNext, forgetNow, forgotten: forgetNow(root), dropCopy, KEYS, STORES, COPY };
}));

/* IndexedDB, as much of it as rtm/js/rtm-store.js uses, for the tests that run in Node: what is put is there when the
   browser says it has written it, all of a transaction or none.

     standIn({ refuse, room })   `refuse`, a browser that opens nothing; `room`, how many things fit on a shelf
     .kept                       what is on the first shelf, a Map; shelf(name) another's
     .opened                     the connections given
     .made()                     how many times the shelves were made
*/
'use strict';

module.exports = function standIn({ refuse = false, room = Infinity } = {}) {
  const shelves = new Map();
  const first = new Map();
  const shelf = (name) => {
    if (!shelves.has(name)) shelves.set(name, shelves.size ? new Map() : first);
    return shelves.get(name);
  };
  const later = (f) => { setTimeout(f, 0); };
  let made = 0;
  const opened = [];
  const connection = () => ({
    shut: false,
    createObjectStore(name) { shelf(name); made += 1; },
    close() { this.shut = true; },
    transaction(name) {
      if (this.shut) throw Object.assign(new Error('it is closed'), { name: 'InvalidStateError' });
      const kept = shelf(name);
      const t = { error: null };
      const work = [];
      t.objectStore = () => ({
        getAll() { const r = {}; work.push((now) => { r.result = [...now.values()].map((m) => ({ ...m })); }); return r; },
        getAllKeys() { const r = {}; work.push((now) => { r.result = [...now.keys()]; }); return r; },
        get(id) { const r = {}; work.push((now) => { r.result = now.has(id) ? { ...now.get(id) } : undefined; }); return r; },
        put(m) { const copy = { ...m }; work.push((now) => { now.set(copy.id, copy); }); return {}; },
        delete(id) { work.push((now) => { now.delete(id); }); return {}; },
      });
      later(() => {
        const now = new Map(kept);
        for (const f of work) f(now);
        if (now.size > room) { t.error = Object.assign(new Error('no room'), { name: 'QuotaExceededError' }); t.onabort(); return; }
        kept.clear();
        for (const [k, v] of now) kept.set(k, v);
        t.oncomplete();
      });
      return t;
    },
  });
  return {
    kept: first,
    shelf,
    opened,
    made: () => made,
    open() {
      const req = {};
      later(() => {
        if (refuse) { req.error = new Error('not here'); req.onerror(); return; }
        req.result = connection();
        opened.push(req.result);
        if (!made) req.onupgradeneeded();
        req.onsuccess();
      });
      return req;
    },
  };
};

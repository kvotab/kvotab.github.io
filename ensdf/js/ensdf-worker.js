/* ==========================================================================
   ENSDF.HTML: THE WORKER

   Holds the databases the visitor opened. Messages in:

     { type: 'open',   id, db, files: [File, ...], folder }
     { type: 'stop',   of }          the reading of that id, nobody waits for it
     { type: 'detail', id, db, a }
     { type: 'close',  db }

   and out: { type: 'progress' | 'opened' | 'detail' | 'unknown' | 'error',
   id, ... }. `db` is a number of the page's own for each database. The
   details stay here and go to the page one mass number at a time, as the
   page asks for them, until it closes the database; only the summary
   crosses in one piece. 'unknown' answers for a database that is not here:
   the page began a new worker after this one's forerunner was lost.

   Version stamps: bump this file's own stamp in ensdf-sources.js whenever
   the list below changes. A Worker does not inherit the page's
   cache-busting.
   ========================================================================== */
/* global KVOT_ENSDF_OPEN */
importScripts('./ensdf-parse.js?v=20261225c', './ensdf-open.js?v=20261226a');

const held = new Map();      // a database's number -> its details, by mass number
const stopped = new Set();   // the readings nobody waits for

self.onmessage = async (ev) => {
  const msg = ev.data || {};
  if (msg.type === 'open') {
    try {
      const res = await KVOT_ENSDF_OPEN.readFiles(msg.files, (p) => self.postMessage({ type: 'progress', id: msg.id, ...p }),
        { folder: msg.folder, stopped: () => stopped.has(msg.id) });
      held.set(msg.db, res.details);
      self.postMessage({ type: 'opened', id: msg.id, summary: res.summary });
    } catch (e) {
      self.postMessage({ type: 'error', id: msg.id, message: (e && e.message) || String(e) });
    } finally {
      stopped.delete(msg.id);
    }
  } else if (msg.type === 'stop') {
    stopped.add(msg.of);
  } else if (msg.type === 'detail') {
    const details = held.get(msg.db);
    self.postMessage(details ? { type: 'detail', id: msg.id, a: msg.a, detail: details.get(msg.a) || null } : { type: 'unknown', id: msg.id });
  } else if (msg.type === 'close') {
    held.delete(msg.db);
  }
};

/* ==========================================================================
   distributions.html: THE WORKER

   The jobs that can take seconds (jobs.js), off the page's thread.
   Messages: { id, type: 'fit' | 'mc' | 'sample', payload } in;
   { id, type: 'progress' | 'result' | 'error', ... } out. A fit reports
   its progress after each family, the Sample tab before each distribution;
   the worker passes it on at most every 60 ms, and a fit's end always.
   ========================================================================== */

import { runJobHere, transferables } from './jobs.js';

self.onmessage = (ev) => {
  const { id, type, payload } = ev.data || {};
  let lastPost = 0;
  const progress = (done, total, label) => {
    const now = Date.now();
    if (now - lastPost > 60 || done === total) { lastPost = now; self.postMessage({ id, type: 'progress', done, total, label }); }
  };
  try {
    const result = runJobHere(type, payload, progress);
    self.postMessage({ id, type: 'result', result }, transferables(type, result));
  } catch (e) {
    self.postMessage({ id, type: 'error', message: e && e.message ? e.message : String(e) });
  }
};

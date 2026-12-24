/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: A LONG CALCULATION OFF THE PAGE'S THREAD

   One message in, {kind, input}: a job of sf-jobs.js. Messages out while it
   is done, {type: 'progress', done, total}, and at the end {type: 'done',
   result} with the arrays handed over, or {type: 'error', message}. The page
   starts a worker for every job and ends it to stop one. It compiles the
   same dataset with the same options as the page has, so the places of the
   constants, elements and solids mean the same there.
   ========================================================================== */
'use strict';

self.importScripts('./sf-model.js?v=20261223', './sf-number.js?v=20261223', './sf-water.js?v=20261223', './sf-table.js?v=20261223', './sf-results.js?v=20261223', './sf-jobs.js?v=20261223');

self.onmessage = (ev) => {
  const { kind, input } = ev.data || {};
  try {
    const job = self.SFJobs.start(kind, input);
    self.postMessage({ type: 'progress', done: 0, total: job.total });
    while (!job.step(120)) self.postMessage({ type: 'progress', done: job.done, total: job.total });
    const result = job.result();
    self.postMessage({ type: 'done', result }, self.SFJobs.buffers(job.transfer(result)));
  } catch (e) {
    self.postMessage({ type: 'error', message: e && e.message ? e.message : String(e) });
  }
};

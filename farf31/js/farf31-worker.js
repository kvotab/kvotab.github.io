/* ==========================================================================
   FARF31.HTML: THE CALCULATION OFF THE MAIN THREAD

   One message in, one or more out, every one with the id it came with:

     { id, input }              the case as Farf31Model.run takes it. Progress
                                while it runs, { type: 'progress', done, n,
                                what }, then { type: 'done', result }
     { want }                   what the runs that follow are to give, as
                                Farf31Model.runLean takes it; nothing back
     { id, input, lean: true }  a run of many: { type: 'done', result } with
                                runLean's result, the curves in single
                                precision, which is all a chart of them needs

   What goes wrong comes back as { type: 'error', message }. The arrays are
   handed over, not copied.

   A Worker does not inherit the page's cache stamps: bump the one on the
   import below, and this file's own in farf31-ui-run.js (WORKER_URL),
   whenever farf31-model.js changes.
   ========================================================================== */
'use strict';

self.importScripts('./farf31-model.js?v=20261223');

let want = {};

function buffersOf(res) {
  const all = new Set();
  const add = (a) => { if (a && a.buffer) all.add(a.buffer); };
  add(res.times);
  res.out.forEach(add);
  res.bq.forEach(add);
  for (const r of res.responses) { add(r.t); add(r.h); add(r.dh); add(r.d2h); }
  if (res.at) { add(res.at.times); res.at.out.forEach(add); }
  return Array.from(all);
}

self.onmessage = (ev) => {
  const { id, input, lean } = ev.data || {};
  if (ev.data && ev.data.want) { want = ev.data.want; return; }
  try {
    if (lean) {
      const res = self.Farf31Model.runLean(input, want);
      res.at = res.at.map((a) => Float32Array.from(a));
      self.postMessage({ id, type: 'done', result: res }, res.at.map((a) => a.buffer));
      return;
    }
    let last = 0;
    const res = self.Farf31Model.run(input, (done, n, what) => {
      const now = Date.now();
      if (now - last > 100 || done === n) { self.postMessage({ id, type: 'progress', done, n, what }); last = now; }
    });
    self.postMessage({ id, type: 'done', result: res }, buffersOf(res));
  } catch (e) {
    self.postMessage({ id, type: 'error', message: e && e.message ? e.message : String(e) });
  }
};

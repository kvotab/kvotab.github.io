/*
  dose_coefficients.html: the workers that calculate.

  The ages of a run are separate integrations, and so are the inhalations
  behind radon at home and the rows of a batch: they go to a pool of workers
  (worker.js), one for each core the machine can spare and six at most, each
  of which loads the data once and keeps it. A worker does one request at a
  time; those waiting are taken by rank (what the settings show first, then
  runs, then comparisons, then radon, then batches) and in the order asked.
*/

export const POOL_SIZE = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 2) - 1));
export const RANK = { show: 0, run: 1, compare: 2, radon: 3, batch: 4 };
const pool = []; // {worker, job}
const queue = [];
let seq = 0;
function startWorker() {
  const slot = { worker: new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), job: null };
  slot.worker.onmessage = (ev) => {
    const job = slot.job;
    if (!job || ev.data.id !== job.id) return;
    if (ev.data.type === 'progress') { job.progress?.(ev.data); return; }
    slot.job = null;
    if (ev.data.type === 'result') job.resolve(ev.data.result);
    else job.reject(new Error(ev.data.message || 'calculation failed'));
    dispatch();
  };
  // A worker that fails outside a request -- that cannot start, say -- is
  // ended, and its request fails with the reason.
  slot.worker.onerror = (ev) => {
    ev.preventDefault();
    endWorker(slot, new Error(ev.message || 'the calculation worker failed to start'));
    dispatch();
  };
  pool.push(slot);
  return slot;
}
function endWorker(slot, err) {
  slot.worker.terminate();
  const i = pool.indexOf(slot);
  if (i >= 0) pool.splice(i, 1);
  slot.job?.reject(err);
  slot.job = null;
}
function dispatch() {
  while (queue.length) {
    const slot = pool.find((s) => !s.job) || (pool.length < POOL_SIZE ? startWorker() : null);
    if (!slot) return;
    slot.job = queue.shift();
    slot.worker.postMessage({ id: slot.job.id, ...slot.job.msg });
  }
}
/** Ask a worker: the reply, or the reason it failed. progress(message) hears of what the worker reports meanwhile. */
export function ask(msg, progress, rank = RANK.show) {
  return new Promise((resolve, reject) => {
    const job = { id: ++seq, msg, progress, rank, resolve, reject };
    let at = queue.length;
    while (at > 0 && queue[at - 1].rank > rank) at--;
    queue.splice(at, 0, job);
    dispatch();
  });
}
/** Stop the requests of a rank: those waiting fail, and the workers busy with one are ended. */
export function stopRank(rank) {
  const err = new Error('stopped');
  for (const slot of pool.filter((s) => s.job?.rank === rank)) endWorker(slot, err);
  for (let k = queue.length - 1; k >= 0; k--) if (queue[k].rank === rank) queue.splice(k, 1)[0].reject(err);
  dispatch();
}

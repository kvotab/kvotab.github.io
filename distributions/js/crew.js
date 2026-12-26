/* ==========================================================================
   distributions.html: THE PAGE'S WORKERS

   The jobs that can take seconds (jobs.js), run off the page's thread by
   worker.js. One worker takes the fits and the draws, one after the other;
   the samples that say how sure a fit is have one to themselves, as they can
   take minutes, and so do the comparisons, of which only the last is wanted.
   Nothing else waits for those, or is stopped with them.

   A worker that cannot be made, that breaks, or that is never heard from
   costs no result: its jobs are done in the page, and after a second failure
   so are all others.
   ========================================================================== */

import { runJobHere } from './jobs.js';
import { BUILD, WORKER_FILES } from './version.js';

const VERSION_KEY = 'kvot-distributions.worker';
const TRIES = 2;
/* How long a worker is waited for, and before it its files, in ms: over a connection that has gone silent neither ever comes. */
const PATIENCE = 12000;

let failures = 0;
let jobId = 0;
let files = null;

/*
 * A worker knows nothing of the import map that gives the page's modules
 * their stamps, so its files are the plain ones, of which the browser may
 * have kept some of an older version. The first time a version of the page
 * wants a worker they are all asked for past what is kept.
 */
function freshFiles() {
  if (files) return files;
  let kept = '';
  try { kept = window.localStorage.getItem(VERSION_KEY); } catch (e) { /* no storage: asked for on every visit */ }
  files = kept === BUILD ? Promise.resolve()
    : Promise.all(WORKER_FILES.map((f) => fetch(new URL(f, import.meta.url), { cache: 'no-cache', signal: AbortSignal.timeout(PATIENCE) }).then((r) => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); })))
      .then(() => { window.localStorage.setItem(VERSION_KEY, BUILD); }).catch(() => { /* the worker says whether it can do without */ });
  return files;
}

/* One worker, made when its first job comes, and what it has been given. */
function makeCrew() {
  let worker = null;
  const jobs = new Map();

  function get() {
    if (worker || failures >= TRIES) return worker;
    try {
      const made = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      const lost = () => {
        if (worker !== made) return;      // stopped before: it has nothing left to do
        failures += 1;
        made.terminate();
        worker = null;
        const left = [...jobs.values()];
        jobs.clear();
        for (const job of left) here(job);
      };
      const silent = setTimeout(lost, PATIENCE);
      made.onmessage = (ev) => {
        clearTimeout(silent);             // the first it says is that it has come
        const m = ev.data;
        const job = jobs.get(m.id);
        if (!job) return;
        if (m.type === 'progress') { if (job.progress) job.progress(m.done, m.total, m.label); return; }
        jobs.delete(m.id);
        if (m.type === 'error') job.reject(new Error(m.message));
        else job.resolve(m.result);
      };
      made.onerror = (ev) => { ev.preventDefault(); clearTimeout(silent); lost(); };
      worker = made;
    } catch (e) { failures = TRIES; }
    return worker;
  }

  /* A job done in the page. */
  function here(job) {
    Promise.resolve().then(() => runJobHere(job.type, job.payload, job.progress)).then(job.resolve, job.reject);
  }

  return {
    run(type, payload, progress) {
      return new Promise((resolve, reject) => {
        const id = ++jobId;
        const job = { type, payload, progress, resolve, reject };
        jobs.set(id, job);
        freshFiles().then(() => {
          if (jobs.get(id) !== job) return;       // stopped in the meantime
          const w = get();
          if (w) w.postMessage({ id, type, payload });
          else { jobs.delete(id); here(job); }
        });
      });
    },
    stop() {
      if (worker) { worker.terminate(); worker = null; }
      const left = [...jobs.values()];
      jobs.clear();
      for (const job of left) job.reject(new Error('stopped'));
    },
  };
}

const crews = { most: makeCrew(), bootstrap: makeCrew(), compare: makeCrew() };
const crewOf = (type) => crews[type] || crews.most;

/**
 * A job in a worker, or in the page when there is none.
 *
 * @param {string} type      one of jobs.js's
 * @param {Object} payload
 * @param {function(number, number, string)} [progress]
 * @returns {Promise<Object>}   rejects with 'stopped' when stopJobs took it away
 */
export const runJob = (type, payload, progress) => crewOf(type).run(type, payload, progress);

/** Stop every job in the worker a kind of job runs in: the fits and the draws together, or one of the kinds that have a worker to themselves. */
export const stopJobs = (type) => crewOf(type).stop();

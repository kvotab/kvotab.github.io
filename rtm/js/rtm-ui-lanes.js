/* ==========================================================================
   RTM.HTML, THE PAGE: MANY RUNS AT ONCE

   The runs of a sweep, of each constant in turn and of an uncertainty's draws,
   through as many workers as there are to be had: the page's own, which its
   charts go on asking things of meanwhile, and others like it, started for the
   runs and ended with them. rtm-lanes.js shares them out and says when the
   others are worth starting; here are the workers, what the status line says as
   the runs go and of what came of them, and their Stop, which keeps the finished.

   None of the chemistry is here: see rtm-ui-core.js for how these files fit
   together.
   ========================================================================== */
(function (ui) {
  'use strict';

  const {
    // rtm-ui-core.js
    afterPress, state, WORKER_URL, request, worksInline, endWorker, repaint, setStatus, setProgress, timesOf, fmtTime,
  } = ui;

  /** How many may work at once: as many as the cores the browser reports less one for the page, at most eight; two where it says it has under 4 GB. */
  const LANES_MAX = 8;
  function coresFree() {
    const nav = typeof navigator !== 'undefined' ? navigator : {};
    return Math.max(1, Math.min(nav.deviceMemory && nav.deviceMemory < 4 ? 2 : LANES_MAX, (nav.hardwareConcurrency || 2) - 1));
  }
  /** Of a large model fewer: what they keep of their runs, `points` of each, is to come to no more than this together, in bytes. */
  const ROOM = 1e9;
  function lanesFor(m, points) {
    return worksInline() ? 1 : Math.max(1, Math.min(coresFree(), Math.floor(ROOM / (8 * points * Math.max(1, m.states || 1)))));
  }

  /** A run that two workers broke down on, in words. */
  const brokeOn = (e) => (e.broke ? Object.assign(new Error(`the background worker broke down on it twice${e.cause ? ` (${e.cause})` : ''}`), { broke: true, up: e.up }) : e);

  /** A worker beside the page's own, asked one thing after another. */
  function another() {
    const w = new Worker(WORKER_URL);
    let waits = null;
    let up = false;
    let n = 0;
    const broke = (cause) => {
      const one = waits;
      waits = null;
      if (one) one.reject(Object.assign(new Error('the worker broke down'), { broke: true, up, cause }));
    };
    w.onmessage = ({ data }) => {
      up = true;
      if (!waits || data.id !== waits.id) return;
      if (data.type === 'progress') { waits.on(data); return; }
      const one = waits;
      waits = null;
      if (data.type === 'error') one.reject(new Error(data.error)); else one.resolve(data);
    };
    w.onerror = (ev) => { ev.preventDefault(); broke(String(ev.message || '').replace(/^Uncaught (Error: )?/, '')); };
    w.onmessageerror = () => broke('what it sent could not be read');
    const end = () => { w.onmessage = null; w.onmessageerror = null; w.onerror = (ev) => ev.preventDefault(); w.terminate(); };
    return {
      ask: (message, on) => new Promise((resolve, reject) => {
        waits = { id: n += 1, on, resolve, reject };
        w.postMessage({ ...message, equations: state.mostEquations, id: n });
      }),
      close: end,
      end,
    };
  }
  /** The page's own: it stays when the runs are done, and is ended where they are stopped in the middle of its work. */
  const own = { ask: request, close() {}, end: () => endWorker() };

  // The runs under way, for Stop.
  let going = null;

  /**
    Many runs of a model, m as it is compiled: `total` of them, `message(list)` what the worker is asked for those of a list, by their
    numbers, `is(i)` what says which one run i is, and `points` how many points each keeps while it goes. What comes back is a worker's
    own answer, of them all: its runs in their order, each with its number, `nth` -- those that were finished, where Stop was pressed --
    and { asked, lanes, stopped, why, seconds }, as rtm-lanes.js says.
  */
  async function manyRuns({ total, m, points, message, is }) {
    const said = {};
    const nothing = (v) => v === null || v === undefined || (Array.isArray(v) && !v.length);
    let now = null;   // the run the page's own is at, since when, and how far it has come
    let far = null;
    let due = 0;
    let ended = false;
    const open = async (i) => {
      let hand = own;
      if (i) { try { hand = another(); } catch (e) { return null; } }
      return {
        async ask(list, on) {
          // On the page itself nothing is drawn while a run goes on: between two of them it is, and Stop is heard.
          if (worksInline()) await repaint();
          if (ended) return [];
          try {
            const reply = await hand.ask(message(list), (p) => {
              if (!i) { const run = list[p.run]; now = { ...p, run, since: now && now.run === run ? now.since : Date.now() }; }
              on(p.frac);
            });
            for (const [key, v] of Object.entries(reply)) if (nothing(said[key])) said[key] = v;
            return reply.runs;
          } catch (e) { throw brokeOn(e); }
        },
        close: hand.close,
        end: hand.end,
      };
    };
    const tell = () => {
      due = 0;
      const wait = far.left === null ? '' : `, ${RtmAccount.waitWords(far.left)} left`;
      setProgress(far.share);
      // Of one that takes a while, how far it has come itself.
      const at = now && Date.now() - now.since > 1000 ? timesOf(m, () => `: ${fmtTime(now.t)} of ${fmtTime(now.tend)}, ${RtmLook.count(now.nsteps)} steps`) : '';
      setStatus(far.lanes === 1 && now ? `Running ${now.run + 1} of ${total}${at}${wait}`
        : `Running ${total} times${far.lanes > 1 ? `, ${far.lanes} at a time` : ''}: ${far.finished} done${wait}`);
    };
    const many = RtmLanes.run({ total, lanes: lanesFor(m, points), open, progress: (p) => { far = p; due = due || setTimeout(tell, 100); } });
    going = { stop() { ended = true; many.stop(); } };
    try {
      const { runs, lanes, stopped, why, ms } = await many.done;
      const made = [];
      runs.forEach((r, i) => { if (r) made.push({ ...is(i), nth: i, ...r }); });
      return { ...said, runs: made, asked: total, lanes, stopped, why, seconds: ms / 1000 };
    } finally {
      clearTimeout(due);
      going = null;
      // What came is drawn, which may move a button: not from under a press.
      await new Promise((go) => { afterPress(go); });
    }
  }

  /** Stop: the runs are ended where they are, and those that were finished come to whoever asked for them. */
  function stopMany() { if (going) going.stop(); }

  /** How they were made: how long it took, and by how many at a time. */
  const howMade = ({ seconds, lanes }) => `in ${seconds.toFixed(2)} s${lanes > 1 ? `, ${lanes} at a time` : ''}`;
  /** Why some of the runs asked for are not there, `missing` of them, or ''. `lacks` is what it was, by its name, where none of those counted is missing. */
  const whyFewer = ({ stopped, why }, missing, lacks) => (!stopped ? '' : why ? `${missing ? `the other ${missing}` : lacks} could not be made: ${why}`
    : `stopped before ${missing ? `the other ${missing}` : `${lacks} was run`}`);
  /**
    What came of them, for the status line: [words, tone]. `runs`, those that are counted, of `asked`; `failedSaid`, what is said of the
    first that failed; `unheld`, what is said of those whose amounts part from what is shown, or ''; `lacks`, as whyFewer has it.
  */
  function cameOf(reply, { runs = reply.runs, asked = reply.asked, failedSaid, unheld, lacks }) {
    const failed = runs.filter((r) => !r.ok);
    const done = runs.length - failed.length;
    const fewer = whyFewer(reply, asked - runs.length, lacks);
    return [`${done} of ${asked} runs done ${howMade(reply)}${failed.length ? `; ${failedSaid(failed[0])}` : ''}${fewer ? `; ${fewer}. What was finished is drawn.` : failed.length ? '' : '.'}${unheld}`,
      failed.length || unheld || fewer ? 'warn' : 'ok'];
  }
  /** The same for the record of them, every one counted. */
  function runsSaid(reply) {
    const { runs, asked } = reply;
    const failed = runs.filter((r) => !r.ok);
    const fewer = whyFewer(reply, asked - runs.length);
    return `${runs.length}${fewer ? ` of ${asked}` : ''}, ${howMade(reply)}${fewer ? `; ${fewer}` : ''}${
      failed.length ? `; ${failed.length} failed, the first of them: ${failed[0].error}` : ''}`;
  }

  Object.assign(ui, {
    coresFree, manyRuns, stopMany, cameOf, whyFewer, runsSaid,
  });
}(RtmUI));

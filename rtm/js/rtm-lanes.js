/* ==========================================================================
   RTM.HTML: MANY RUNS OF THE MODEL AT ONCE, THE RULES

   A sweep, each constant in turn and the draws of an uncertainty are runs that
   have nothing to do with each other, so several workers take them between
   them. What is here shares the runs out and puts what comes back in its
   place, and sees to it that none that was finished is lost, whatever ends
   first:

     const many = RtmLanes.run({ total, lanes, open, progress });
     many.stop();      ended where it is, at once
     await many.done   what came of it

   total     how many runs there are, numbered from 0
   lanes     how many workers there may be at the most
   open(i)   the i-th of them, counted from 0, or null where none can be had.
             The first is the page's own, which its charts ask things of too.
             { ask(list, on), close(), end() }: ask puts the runs of a list, by
             their numbers, to it, and promises what came of them, in the
             list's order; on(frac) tells how far through the list it has come.
             close lets it go once there is nothing more for it, end stops it
             where it is
   progress({ finished, total, lanes, share, left })   called as they go: how
             much of the whole is done, and how many milliseconds there are
             left of it, null until that can be said

   THE FIRST WORKER BEGINS BY ITSELF, since a worker takes a while to start and
   most sweeps are over before that. The others join it where there is something
   left worth starting them for. A worker is asked for one run at a time, and
   where they are short for as many as take a fifth of a second: what a chart
   asks of the page's own waits for no longer than that.

   WHERE A WORKER BREAKS DOWN (ask fails with an error that has `broke`) each
   run it had is tried once more, by itself; the one that breaks down that too
   is a run that failed, { ok: false, error }, and the rest go on. One that
   never came up (`up` is false) has not tried anything: its runs are for the
   others. Any other failure is what every run would meet: no more is begun,
   and what is finished is kept.

   many.done gives { runs, finished, lanes, stopped, why, ms }: runs, what came
   of each in its place, undefined for one that was not made; finished, how many
   were; lanes, how many workers had a part in it; stopped, whether it was
   ended before its time; why, what kept it from going on, or null; ms, how long
   it took. It fails only where nothing was finished and something kept it from it.

   rtm/tests/test-lanes.js plants each of these failures, by a clock of its own.

   No page and no worker in it. One global, RtmLanes.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmLanes = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** How long what is asked for at a time is to take, in milliseconds, and how many runs that is at the most. */
  const PART = 200;
  const MOST = 50;
  /** When the others may join, looked at every so often; and what is to be left to do, at the pace of the one, for them to. */
  const SOON = 300;
  const WORTH = 700;
  /** How much is to have gone by and be done before it is said how long is left. */
  const TELLS = 2000;
  const SEEN = 0.02;

  const CLOCK = { now: () => Date.now(), after: (ms, go) => { setTimeout(go, ms); } };

  function run({ total, lanes = 1, open, progress = () => {}, clock = CLOCK }) {
    const runs = new Array(total);
    const again = [];          // what is to be tried by itself: { run, tries }
    const hands = new Set();   // the workers at it
    const under = new Map();   // what each is at: { n, frac }
    const had = new Set();     // the lanes that have finished something
    const began = clock.now();
    let next = 0;
    let finished = 0;
    let spent = 0;             // what the finished ones took, all workers together
    let width = 1;
    let atWork = 0;
    let over = false;
    let failed = null;         // what every run would meet
    let settle;
    let refuse;
    const done = new Promise((resolve, reject) => { settle = resolve; refuse = reject; });

    /** What is to be run next: one that is to be tried by itself first; nothing once no more is to be begun. */
    function take() {
      if (over || failed) return null;
      if (again.length) { const one = again.shift(); return { list: [one.run], tries: one.tries }; }
      if (next >= total) return null;
      const each = finished ? spent / finished : Infinity;
      const n = Math.max(1, Math.min(MOST, Math.floor(PART / Math.max(each, 0.001)), Math.ceil((total - next) / (2 * width))));
      const list = Array.from({ length: n }, (_, i) => next + i);
      next += n;
      return { list, tries: 0 };
    }

    /** How much of the whole is done: the finished runs, and of those under way what they have come to. */
    function share() {
      let sum = finished;
      for (const { n, frac } of under.values()) sum += n * frac;
      return total ? Math.min(1, sum / total) : 1;
    }
    function tell() {
      if (over) return;
      const s = share();
      const gone = clock.now() - began;
      progress({ finished, total, lanes: width, share: s, left: gone >= TELLS && s >= SEEN ? gone * (1 - s) / s : null });
    }

    async function lane(i) {
      let hand = null;
      const letGo = (how) => { if (hand) { hands.delete(hand); hand[how](); hand = null; } };
      for (let p = take(); p; p = take()) {
        const { list, tries } = p;
        const back = (n) => { again.push(...list.map((r) => ({ run: r, tries: n }))); };
        try {
          if (!hand) {
            hand = await open(i);
            if (over) { letGo('end'); return; }
            if (!hand) throw Object.assign(new Error('no worker could be started'), { broke: true, up: false });
            hands.add(hand);
          }
          const from = clock.now();
          under.set(i, { n: list.length, frac: 0 });
          const got = await hand.ask(list, (frac) => {
            if (over) return;
            under.set(i, { n: list.length, frac: Math.max(0, Math.min(1, frac)) });
            tell();
          });
          if (over) return;
          list.forEach((r, k) => { runs[r] = got[k]; });
          finished += list.length;
          spent += clock.now() - from;
          had.add(i);
        } catch (e) {
          if (over) return;
          if (!e.broke) { failed = failed || e; break; }
          letGo('end');
          if (e.up === false && i) { back(tries); break; }
          if (list.length > 1 || !tries) back(tries + 1);
          else { runs[list[0]] = { ok: false, error: e.message }; finished += 1; }
        } finally {
          under.delete(i);
        }
        tell();
      }
      letGo('close');
    }

    function whole() {
      if (over) return;
      over = true;
      const kept = { runs, finished, lanes: Math.max(1, had.size), stopped: finished < total, why: failed ? failed.message : null, ms: clock.now() - began };
      if (failed && !finished) refuse(failed); else settle(kept);
    }

    function begin(i) {
      atWork += 1;
      lane(i).catch((e) => { failed = failed || e; }).then(() => {
        atWork -= 1;
        if (atWork || over) return;
        // The last there was could not have a worker of its own: the page's takes what it had.
        if (again.length && !failed) begin(0); else whole();
      });
    }

    /** The others, where the rest is worth starting them for: at the pace so far, or while the first run is still not done. */
    function join() {
      if (over || failed || width > 1) return;
      const s = share();
      const left = s > 0 ? (clock.now() - began) * (1 - s) / s : Infinity;
      if (left >= WORTH) {
        width = Math.min(lanes, 1 + total - next);
        for (let i = 1; i < width; i++) begin(i);
        if (width > 1) { tell(); return; }
      }
      clock.after(SOON, join);
    }

    if (total) begin(0); else whole();
    if (lanes > 1 && total > 1) clock.after(SOON, join);

    return {
      done,
      stop() {
        if (over) return;
        failed = null;
        whole();
        for (const hand of [...hands]) hand.end();
        hands.clear();
      },
    };
  }

  return { run };
}));

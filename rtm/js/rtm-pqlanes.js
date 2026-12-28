/* ==========================================================================
   RTM.HTML: A BATCH'S RUNS THROUGH SEVERAL PHREEQCS AT ONCE, THE RULES

   A batch is thousands of runs that have nothing to do with each other, so
   several PHREEQCs take them between them, a part of a few hundred at a time.
   What is here shares the parts out and puts what comes back in its order,
   and sees to it that no run that was finished is lost, whatever ends first:

     const batch = RtmPqLanes.run({ total, each, size, lanes, open, progress });
     batch.stop();     no more is begun; what is under way is finished
     batch.end();      ended where it is, at once
     await batch.done  what came of it

   total     how many runs there are, numbered from 0
   each      how many of them, one after another, are one thing -- a water with
             each of its solids: of a batch that is stopped only whole ones are
             kept, as the lowest over half of the solids is no answer
   size      how many runs a part has at the most
   lanes     how many PHREEQCs work at once at the most
   open(i)   the i-th of them to work with, counted from 0, or null where none
             can be had. The first is the page's own, which others use too.
             { ask(from, to, came), end(), close() }: ask puts the runs `from`
             to `to` to it and gives { reply, stop }: a promise of all that came
             of them, and what tells it to end after the run it is at;
             came(part) is called with what is finished as it goes. end stops it
             where it is, close lets it go once there is nothing more for it
   progress({ finished, total, lanes })   called as runs are finished

   What comes back of a part, on the way (came) or at its end, is { from, head,
   rows, errors, warned, version, database }: from, which run of the part the
   first row is; head, the names of the columns; rows, the values of each run,
   null for one that gave nothing; errors, [row, why] of each of those, the first
   of the rows being row 0, and a third item, true, where it is PHREEQC that broke
   down on it; warned, [row, [text ...]] of each that PHREEQC warned of something
   in; version and database, which PHREEQC it was and with what.

   WHERE A PHREEQC BREAKS DOWN (the promise fails with an error that is `lost`)
   what it had finished stands, and the rest of its part is tried once more by
   another. Where that breaks down too, those runs are marked with why, and the
   batch goes on with the rest. One that never came up (`up` is false) has not
   tried anything: its part goes to the page's own. Any other failure is what
   every part would meet -- a database that cannot be read, no PHREEQC to be
   had: nothing more is begun, and what is finished is kept.

   batch.done gives { head, rows, said, lost, warned, version, database, finished,
   stopped, why }: rows, the values of each run under head, null for one that was
   refused or lost, undefined for one that was not run; said, a Map of why, by
   run; lost, a Set of the runs that PHREEQC broke down on; warned, what PHREEQC
   warned of, [{ said, times, first }], each thing once, in how many runs, and the
   first of those; finished, how many runs are done with, the lost among them;
   stopped, whether some were not run; why, what kept the batch from going on, or
   null where it was asked to stop, or came to its end.
   It fails only where nothing at all was finished and something kept it from it.

   rtm/tests/test-pqlanes.js plants each of these failures.

   No page and no worker in it. One global, RtmPqLanes.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmPqLanes = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function run({ total, each = 1, size = 200, lanes = 1, open, progress = () => {} }) {
    const part = Math.max(1, Math.floor(size / each)) * each;
    const again = [];         // what is to be tried once more: { from, to, tries }
    const got = [];           // what came back, as it came: { from, head, rows, errors }, from counted over the batch
    const lost = new Map();   // the runs PHREEQC broke down on twice, and why
    const hands = new Set();  // the PHREEQCs open
    const under = new Set();  // what is under way
    const width = Math.max(1, Math.min(lanes, Math.ceil(total / part)));
    let next = 0;
    let finished = 0;
    let version = '';
    let database = '';
    let stopping = false;
    let over = false;
    let failed = null;        // what every part would meet

    /** The next part to run: one to be tried again first; none once nothing more is to be begun. */
    function take() {
      if (stopping || failed) return null;
      if (again.length) return again.shift();
      if (next >= total) return null;
      const from = next;
      next = Math.min(total, next + part);
      return { from, to: next, tries: 0 };
    }

    async function lane(i) {
      let hand = null;
      let which = i;
      const letGo = (how) => { if (hand) { hands.delete(hand); hand[how](); hand = null; } };
      for (let p = take(); p; p = take()) {
        // How far the part has come: what is told on the way and what is told at its end overlap.
        let at = p.from;
        const came = (part) => {
          if (over) return;
          version = part.version || version;
          database = part.database || database;
          const { from = 0, head, rows, errors, warned = [] } = part;
          const k = at - (p.from + from);
          if (k < 0 || k >= rows.length) return;
          const rest = (list) => list.filter(([r]) => r >= k).map(([r, ...what]) => [r - k, ...what]);
          got.push({ from: at, head, rows: rows.slice(k), errors: rest(errors), warned: rest(warned) });
          finished += rows.length - k;
          at += rows.length - k;
          progress({ finished, total, lanes: width });
        };
        let asked = null;
        try {
          if (!hand) {
            hand = await open(which);
            if (!hand && which) { which = 0; hand = await open(0); }
            if (!hand) throw new Error('PHREEQC could not be started');
            if (over) { letGo('close'); return; }
            hands.add(hand);
          }
          asked = hand.ask(p.from, p.to, came);
          under.add(asked);
          if (stopping) asked.stop();
          const last = await asked.reply;
          if (over) return;
          came(last);
          // Told to stop, it has ended before its last run: the rest is what was not run.
          if (at < p.to && !stopping) throw Object.assign(new Error('PHREEQC did not answer for all of its runs'), { lost: true, up: true });
        } catch (e) {
          if (over) return;
          if (!e.lost) { failed = failed || e; break; }
          letGo('end');
          if (e.up === false) {
            which = 0;
            again.unshift({ ...p, from: at });
          } else if (at < p.to && !p.tries) again.push({ from: at, to: p.to, tries: 1 });
          else for (let k = at; k < p.to; k++) lost.set(k, e.message);
        } finally {
          under.delete(asked);
        }
      }
      letGo('close');
    }

    /** What came of it: the columns in the order the runs brought them, the runs in theirs. */
    function whole() {
      over = true;
      const head = [];
      const column = new Map();
      const rows = new Array(total);
      const said = new Map();
      got.sort((a, b) => a.from - b.from);
      const places = got.map((g) => g.head.map((h) => {
        if (!column.has(h)) { column.set(h, head.length); head.push(h); }
        return column.get(h);
      }));
      got.forEach((g, i) => {
        const to = places[i];
        g.rows.forEach((r, k) => {
          if (!r) { rows[g.from + k] = null; return; }
          const values = new Array(head.length).fill(null);
          for (let j = 0; j < to.length; j++) if (r[j] !== undefined) values[to[j]] = r[j];
          rows[g.from + k] = values;
        });
        for (const [k, why, broke] of g.errors) { said.set(g.from + k, why); if (broke) lost.set(g.from + k, why); }
      });
      for (const [k, why] of lost) { rows[k] = null; said.set(k, why); }
      // A thing of several runs that is not whole is not kept.
      let kept = 0;
      for (let u = 0; u < total; u += each) {
        let has = 0;
        const end = Math.min(total, u + each);
        for (let k = u; k < end; k++) if (rows[k] !== undefined) has++;
        if (has === end - u) { kept += has; continue; }
        for (let k = u; k < end; k++) { rows[k] = undefined; said.delete(k); lost.delete(k); }
      }
      // The parts are in their order, so the first run that something is met in is the first it was warned of in.
      const warned = new Map();
      for (const g of got) {
        for (const [k, texts] of g.warned) {
          if (rows[g.from + k] === undefined) continue;
          for (const text of texts) {
            const w = warned.get(text);
            if (w) w.times += 1; else warned.set(text, { said: text, times: 1, first: g.from + k });
          }
        }
      }
      return { head, rows, said, lost: new Set(lost.keys()), warned: [...warned.values()], version, database, finished: kept, stopped: kept < total,
        why: failed ? failed.message : null };
    }

    let settle;
    const done = new Promise((resolve, reject) => {
      settle = () => {
        if (over) return;
        const all = whole();
        if (failed && !all.finished) reject(failed); else resolve(all);
      };
    });
    Promise.all(Array.from({ length: total ? width : 0 }, (_, i) => lane(i))).then(settle, (e) => { failed = failed || e; settle(); });

    return {
      done,
      lanes: width,
      stop() {
        if (over || stopping) return;
        stopping = true;
        for (const asked of under) asked.stop();
      },
      end() {
        if (over) return;
        stopping = true;
        settle();
        for (const hand of [...hands]) hand.end();
        hands.clear();
      },
    };
  }

  return { run };
}));

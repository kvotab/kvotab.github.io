#!/usr/bin/env node
/* Many runs of the model shared between several workers (rtm/js/rtm-lanes.js): each comes back in its place and is made once; the others
   are started only where there is something left worth starting them for; a worker is asked for as many as take a fifth of a second and no
   more; and nothing that was finished is lost, whatever ends first -- the runs stopped, a worker that breaks down once or for good, one
   that never comes up, none to be had at all, what every run would meet. The workers are stand-ins whose failures are planted, and the
   clock is the test's own: how long this computer takes has no part in it.

       node rtm/tests/test-lanes.js [-v]
*/
'use strict';

const path = require('path');

const RtmLanes = require(path.join(__dirname, '..', 'js', 'rtm-lanes.js'));

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}
const turn = () => new Promise((go) => { setImmediate(go); });
const broke = (why, up = true) => Object.assign(new Error(why), { broke: true, up });
const upTo = (n) => Array.from({ length: n }, (_, i) => i);

/**
  Runs through stand-ins, by a clock that goes from one thing that is due to the next. `takes(run)`, how long a run takes; `plan(lane, run, nth)`
  is asked as a run is begun, the nth time it is, and what it throws is the worker breaking down there, or all of them refusing; `never`, the
  lanes that never come up; `none`, that there are none but the first; `start`, how long another takes to start; `stopAt`, when Stop is pressed.
*/
async function through({ total, lanes, takes = () => 100, plan = () => {}, never = [], none = false, start = 250, stopAt = null }) {
  let t = 0;
  let n = 0;
  const due = [];
  const after = (ms, go) => { due.push({ at: t + ms, n: n += 1, go }); };
  const pause = (ms) => new Promise((go) => { after(ms, go); });
  const seen = { opened: [], ended: [], closed: [], asked: [], made: [], told: [] };
  const times = new Map();
  const open = async (lane) => {
    if (none && lane) return null;
    const one = { lane, gone: false };
    seen.opened.push([lane, t]);
    if (lane) await pause(start);
    return {
      async ask(list, on) {
        seen.asked.push([lane, t, list]);
        if (never.includes(lane)) { await pause(5); throw broke('its scripts did not load', false); }
        const out = [];
        for (const r of list) {
          times.set(r, (times.get(r) || 0) + 1);
          plan(lane, r, times.get(r));
          await pause(takes(r) / 2);
          on((out.length + 0.5) / list.length);
          await pause(takes(r) / 2);
          if (one.gone) return new Promise(() => {});
          seen.made.push(r);
          out.push({ ok: true, is: r * r, lane });
        }
        return out;
      },
      close() { seen.closed.push(lane); },
      end() { one.gone = true; seen.ended.push(lane); },
    };
  };
  const many = RtmLanes.run({ total, lanes, open, clock: { now: () => t, after }, progress: (p) => { seen.told.push({ at: t, ...p }); } });
  let end = null;
  many.done.then((r) => { end = r; }, (e) => { end = { refused: e.message }; });
  if (stopAt !== null) after(stopAt, () => many.stop());
  for (let k = 0; k < 100000; k++) {
    for (let i = 0; i < 12 && !end; i++) await turn();
    if (end || !due.length) break;
    due.sort((a, b) => a.at - b.at || a.n - b.n);
    const e = due.shift();
    t = e.at;
    e.go();
  }
  return { end, seen, t, ran: end && end.runs ? end.runs.map((r) => (r ? r.is : null)) : null };
}
const inPlace = (r, total) => r.ran.length === total && r.ran.every((v, i) => v === i * i);
const once = (r, total) => [...r.seen.made].sort((a, b) => a - b).join() === upTo(total).join();

async function main() {
  // --- one worker, and when the others come ---
  let r = await through({ total: 5, lanes: 1 });
  check('one worker: every run made once, and each in its place', [inPlace(r, 5), once(r, 5), r.end.finished, r.end.lanes, r.end.stopped, r.end.why], [true, true, 5, 1, false, null]);
  check('  let go at the end, and not stopped', [r.seen.closed, r.seen.ended], [[0], []]);

  r = await through({ total: 40, lanes: 8, takes: () => 10 });
  check('over before another would be up: none is started', [r.seen.opened.map(([lane]) => lane), inPlace(r, 40), r.end.ms], [[0], true, 400]);

  r = await through({ total: 40, lanes: 8, takes: () => 100 });
  check('four seconds of work: the others join after a third of one', [r.seen.opened.map(([lane, at]) => [lane, at])], [[[0, 0], ...upTo(7).map((i) => [i + 1, 300])]]);
  check('  every run made once, each in its place, by eight of them', [inPlace(r, 40), once(r, 40), r.end.lanes], [true, true, 8]);
  check('  in a quarter of the time', r.end.ms < 1100, true);
  check('  and all of them let go', [...r.seen.closed].sort(), upTo(8));

  r = await through({ total: 3, lanes: 8, takes: () => 5000 });
  check('three long runs: two others, and no more', [r.seen.opened.map(([lane]) => lane), r.end.ms < 5600], [[0, 1, 2], true]);
  r = await through({ total: 1, lanes: 8, takes: () => 5000 });
  check('one run: the page\'s own worker', r.seen.opened.map(([lane]) => lane), [0]);
  r = await through({ total: 60, lanes: 4, takes: (i) => (i < 20 ? 5 : 400) });
  check('what begins quickly and turns slow: the others come when it does', [r.seen.opened.length, r.end.lanes, inPlace(r, 60), once(r, 60)], [4, 4, true, true]);
  r = await through({ total: 0, lanes: 4 });
  check('nothing to run: nothing is started, and it is over', [r.end.runs, r.end.finished, r.end.stopped, r.seen.opened], [[], 0, false, []]);

  // --- how many are asked for at a time ---
  r = await through({ total: 400, lanes: 4, takes: () => 20 });
  const sizes = r.seen.asked.map(([, , list]) => list.length);
  check('short runs are asked for as many at a time as take a fifth of a second, the first alone, and fewer towards the end',
    [sizes[0], Math.max(...sizes), sizes[sizes.length - 1] < 10, inPlace(r, 400), once(r, 400)], [1, 10, true, true, true]);
  r = await through({ total: 2000, lanes: 2, takes: () => 1 });
  check('  and never more than fifty', [Math.max(...r.seen.asked.map(([, , list]) => list.length)), inPlace(r, 2000)], [50, true]);
  r = await through({ total: 12, lanes: 3, takes: () => 900 });
  check('  long ones one by one', r.seen.asked.every(([, , list]) => list.length === 1), true);

  // --- how far it has come ---
  r = await through({ total: 30, lanes: 3, takes: () => 1000 });
  const shares = r.seen.told.map((p) => p.share);
  check('how far it has come is told as it goes, and never backwards, up to the whole', [shares.every((s, i) => !i || s >= shares[i - 1] - 1e-12), shares[shares.length - 1], r.seen.told[0].left], [true, 1, null]);
  const half = r.seen.told.find((p) => p.share >= 0.5);
  check('  and how long there is left: half way through ten seconds\' work, about five', [half.lanes, Math.abs(half.left - (r.end.ms - half.at)) < 600], [3, true]);

  // --- stopped ---
  r = await through({ total: 40, lanes: 4, takes: () => 100, stopAt: 1050 });
  const kept = r.end.runs.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
  check('stopped: at once, and what was finished is there, each in its place', [r.t, r.end.stopped, r.end.finished, kept.length, kept.every((i) => r.end.runs[i].is === i * i), r.end.why], [1050, true, kept.length, kept.length, true, null]);
  check('  those that were not have nothing, and every worker is ended where it is', [r.end.runs.length, r.end.finished < 40, [...r.seen.ended].sort()], [40, true, [0, 1, 2, 3]]);
  r = await through({ total: 4, lanes: 2, takes: () => 5000, stopAt: 100 });
  check('  before the first was finished: nothing, and that is no error', [r.end.finished, r.end.stopped, r.end.why], [0, true, null]);
  r = await through({ total: 4, lanes: 3, takes: () => 5000, stopAt: 400 });
  check('  while the others are still starting: they are ended as they come up, and are asked for nothing', [r.end.finished, r.seen.asked.length], [0, 1]);

  // --- a worker that breaks down ---
  r = await through({ total: 40, lanes: 4, plan: (lane, i, nth) => { if (i === 17 && nth === 1) throw broke('out of memory'); } });
  check('a worker breaks down once: its runs are made by another, and none is lost', [inPlace(r, 40), r.end.finished, r.end.stopped], [true, 40, false]);
  r = await through({ total: 40, lanes: 4, takes: () => 30, plan: (lane, i) => { if (i === 17) throw broke('out of memory'); } });
  check('  a run that breaks down two of them: it failed, and says why; the others with it are made', [r.end.runs[17], r.ran.filter((v, i) => i !== 17 && v === i * i).length, r.end.finished, r.end.why],
    [{ ok: false, error: 'out of memory' }, 39, 40, null]);
  check('  and is not tried a third time', r.seen.asked.filter(([, , list]) => list.includes(17)).length, 2);
  r = await through({ total: 6, lanes: 1, plan: (lane, i) => { if (i === 2) throw broke('out of memory'); } });
  check('  so too with one worker', [r.end.runs[2].ok, r.ran.filter((v) => v !== null && v !== undefined).length, r.end.finished], [false, 5, 6]);
  r = await through({ total: 5, lanes: 3, takes: () => 1000, plan: () => { throw broke('out of memory'); } });
  check('every run breaks down: each says so, and it comes to its end', [r.end.runs.every((x) => x.ok === false && x.error === 'out of memory'), r.end.finished, r.end.stopped], [true, 5, false]);

  // --- a worker that never comes up, and none ---
  r = await through({ total: 40, lanes: 4, never: [1, 2] });
  check('two that never come up: their runs are for the others, each made once', [inPlace(r, 40), once(r, 40), r.end.lanes], [true, true, 2]);
  r = await through({ total: 3, lanes: 3, takes: (i) => (i ? 400 : 1000), never: [1, 2], start: 5000 });
  check('  the last of them after the page\'s own had nothing more to do: it takes them up', [inPlace(r, 3), r.end.lanes, r.end.finished], [true, 1, 3]);
  r = await through({ total: 20, lanes: 4, none: true });
  check('none to be had: the page\'s own makes them all', [inPlace(r, 20), once(r, 20), r.end.lanes], [true, true, 1]);

  // --- what every run would meet ---
  r = await through({ total: 10, lanes: 1, plan: () => { throw new Error('the model has no such number'); } });
  check('what every run would meet, at the first: that is what is said', r.end, { refused: 'the model has no such number' });
  r = await through({ total: 10, lanes: 1, takes: () => 900, plan: (lane, i) => { if (i === 4) throw new Error('no room for it'); } });
  check('  after some were finished: they are kept, no more is begun, and why', [r.end.finished, r.end.stopped, r.end.why, r.seen.made], [4, true, 'no room for it', [0, 1, 2, 3]]);

  console.log(`\n${checks - failures.length} of ${checks} checks passed`);
  if (failures.length) { console.log(`FAILED: ${failures.join(' | ')}`); process.exitCode = 1; }
}
main();

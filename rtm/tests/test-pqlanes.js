#!/usr/bin/env node
/* A batch's runs through several PHREEQCs at once (rtm/js/rtm-pqlanes.js) and in each of them (rtm/js/rtm-phreeqc-engine.js,
   its batch): every run comes back in its place whichever PHREEQC did it; nothing that was finished is lost, whatever
   ends first -- the batch stopped, or ended where it is, a PHREEQC that breaks down once or for good, one that never
   comes up, none to be had at all -- and what is lost is said, run by run. The lanes are tried with stand-ins whose
   failures are planted; the batch itself with the page's own PHREEQC, broken down on purpose at one water.

       node rtm/tests/test-pqlanes.js [-v]
*/
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const RtmPqLanes = require(path.join(root, 'rtm/js/rtm-pqlanes.js'));
const RtmPhreeqcEngine = require(path.join(root, 'rtm/js/rtm-phreeqc-engine.js'));
global.RtmPhreeqc = require(path.join(root, 'rtm/js/rtm-phreeqc.js'));
const createPhreeqc = require(path.join(root, 'vendors/phreeqc/phreeqc.js'));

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
const lost = (why, up = true) => Object.assign(new Error(why), { lost: true, up });

/**
  Stand-ins for PHREEQC, `lanes` of them. Run i gives [i, 2 i] under a and b, and i + 0.5 under c as well from run 500 on;
  every 97th is refused. They tell of every ten runs. `plan(lane, run)` is called before a run: what it throws is the
  PHREEQC breaking down there; `never`, the lanes that never come up; `none`, that there are none to be had but the first.
*/
function standIns({ plan = () => {}, never = [], none = false, slow = 0 } = {}) {
  const made = { opened: [], ended: [], closed: [], asked: [], told: 0 };
  const open = async (lane) => {
    if (none && lane) return null;
    const one = { lane, gone: false };
    made.opened.push(lane);
    return {
      ask(from, to, came) {
        made.asked.push([lane, from, to]);
        let stopping = false;
        const reply = (async () => {
          await turn();
          if (never.includes(lane)) throw lost('its scripts did not load', false);
          const head = ['a', 'b'];
          const rows = [];
          const errors = [];
          let said = 0;
          for (let i = from; i < to && !stopping; i++) {
            for (let k = 0; k < slow; k++) await turn();
            if (one.gone) return new Promise(() => {});
            plan(lane, i);
            if (i >= 500 && head.length < 3) head.push('c');
            if (i % 97 === 96) { errors.push([rows.length, `run ${i} refused`]); rows.push(null); } else rows.push([i, 2 * i, ...(i >= 500 ? [i + 0.5] : [])]);
            if (rows.length % 10 === 0) {
              made.told += 1;
              came({ from: said, head: head.slice(), rows: rows.slice(said), errors: errors.filter(([k]) => k >= said).map(([k, why]) => [k - said, why]) });
              said = rows.length;
              await turn();
            }
          }
          return { from: 0, head, rows, errors, version: '3.8.6', database: 'phreeqc.dat' };
        })();
        return { reply, stop() { stopping = true; } };
      },
      end() { one.gone = true; made.ended.push(lane); },
      close() { made.closed.push(lane); },
    };
  };
  return { made, open };
}
/** Whether every run that has an answer has its own: [answered right, refused with its word, not run, wrong]. */
function count(r, total) {
  const n = { right: 0, refused: 0, not: 0, wrong: 0, lost: r.lost.size };
  for (let i = 0; i < total; i++) {
    const v = r.rows[i];
    if (v === undefined) n.not++;
    else if (r.lost.has(i)) { if (v !== null || !r.said.has(i)) n.wrong++; } else if (v === null) { if (i % 97 === 96 && r.said.get(i) === `run ${i} refused`) n.refused++; else n.wrong++; } else {
      const c = r.head.indexOf('c');
      if (v[r.head.indexOf('a')] === i && v[r.head.indexOf('b')] === 2 * i && (i >= 500 ? v[c] === i + 0.5 : c < 0 || v[c] === null) && i % 97 !== 96) n.right++; else n.wrong++;
    }
  }
  return n;
}

async function lanes() {
  console.log('--- a batch shared out ---');
  {
    const { made, open } = standIns();
    let last = null;
    let most = 0;
    const b = RtmPqLanes.run({ total: 2050, size: 200, lanes: 4, open, progress: (p) => { last = p; most = Math.max(most, p.finished); } });
    const r = await b.done;
    check('2,050 runs over four PHREEQCs, each run\'s answer in its place, the 21 refused with what was said', count(r, 2050),
      { right: 2029, refused: 21, not: 0, wrong: 0, lost: 0 });
    check('  the columns in the order the runs bring them, a run without one of them nothing there', [r.head, r.rows[0], r.rows[600]], [['a', 'b', 'c'], [0, 0, null], [600, 1200, 600.5]]);
    check('  all of it, by which PHREEQC and database, told as it went to the last run',
      [r.finished, r.stopped, r.why, r.version, r.database, last, most], [2050, false, null, '3.8.6', 'phreeqc.dat', { finished: 2050, total: 2050, lanes: 4 }, 2050]);
    check('  four opened, eleven parts, each PHREEQC let go once and none ended', [made.opened, made.asked.length, made.closed.sort(), made.ended], [[0, 1, 2, 3], 11, [0, 1, 2, 3], []]);
  }
  check('no more PHREEQCs than there are parts', RtmPqLanes.run({ total: 14, size: 200, lanes: 8, open: standIns().open }).lanes, 1);
  {
    const r = await RtmPqLanes.run({ total: 0, lanes: 3, open: standIns().open }).done;
    check('nothing to run is done at once', [r.finished, r.stopped, r.rows], [0, false, []]);
  }

  console.log('\n--- stopped ---');
  {
    const { made, open } = standIns({ slow: 1 });
    const b = RtmPqLanes.run({ total: 6000, size: 200, lanes: 4, open, progress: ({ finished }) => { if (finished >= 100) b.stop(); } });
    const r = await b.done;
    const n = count(r, 6000);
    check('told to stop, each ends after the run it is at, and every finished one is kept', [n.wrong, n.right + n.refused === r.finished, r.finished >= 100, r.finished < 200, r.stopped, r.why],
      [0, true, true, true, true, null]);
    check('  no part is begun after it, and each PHREEQC is let go, not ended', [made.asked.length, made.closed.sort(), made.ended], [4, [0, 1, 2, 3], []]);
  }
  {
    // Two solids a water: a water with the one and not the other has no lowest.
    const { open } = standIns({ slow: 1 });
    const b = RtmPqLanes.run({ total: 3000, each: 3, size: 200, lanes: 4, open, progress: ({ finished }) => { if (finished >= 100) b.stop(); } });
    const r = await b.done;
    const units = Array.from({ length: 1000 }, (_, u) => [0, 1, 2].filter((k) => r.rows[3 * u + k] !== undefined).length);
    check('of runs that belong together by threes, only whole threes are kept', [units.filter((k) => k && k < 3).length, units.filter((k) => k === 3).length * 3 === r.finished, r.finished > 90], [0, true, true]);
  }
  {
    // One that is stuck at run 450 for good: it is only ended.
    const { made, open } = standIns({ slow: 0 });
    const stuck = async (lane) => {
      const hand = await open(lane);
      const { ask } = hand;
      hand.ask = (from, to, came) => (from === 400 ? { reply: new Promise(() => { came({ from: 0, head: ['a', 'b'], rows: Array.from({ length: 50 }, (_, k) => [400 + k, 800 + 2 * k]), errors: [] }); }), stop() {} }
        : ask(from, to, came));
      return hand;
    };
    const b = RtmPqLanes.run({ total: 600, size: 200, lanes: 3, open: stuck });
    for (let i = 0; i < 300; i++) await turn();
    let ended = false;
    b.done.then(() => { ended = true; });
    b.stop();
    for (let i = 0; i < 50; i++) await turn();
    const waits = ended;
    b.end();
    const r = await b.done;
    check('one that does not come to the end of its run is ended, and what it had finished is kept', [waits, r.finished, r.rows[449], r.rows[450], r.stopped, made.ended.includes(2)],
      [false, 450, [449, 898, null].slice(0, r.head.length), null, true, true].map((x, i) => (i === 3 ? undefined : x)));
  }

  console.log('\n--- a PHREEQC that breaks down ---');
  {
    let once = true;
    const { made, open } = standIns({ plan: (lane, i) => { if (i === 1053 && once) { once = false; throw lost('memory access out of bounds'); } } });
    const r = await RtmPqLanes.run({ total: 2000, size: 200, lanes: 4, open }).done;
    check('once: the rest of its part is run by another, and nothing is missing', count(r, 2000), { right: 1980, refused: 20, not: 0, wrong: 0, lost: 0 });
    check('  what it had finished is not run again: the part goes on where it was last told of', made.asked.filter(([, from]) => from % 200).map(([, from, to]) => [from, to]), [[1050, 1200]]);
    check('  the one that broke down is ended, another opened in its place', [made.ended.length, made.opened.length], [1, 5]);
  }
  {
    const { open } = standIns({ plan: (lane, i) => { if (i === 1053) throw lost('memory access out of bounds'); } });
    const r = await RtmPqLanes.run({ total: 2000, size: 200, lanes: 4, open }).done;
    const n = count(r, 2000);
    check('at the same run again: the rest of that part is marked with why, and every other run is there', [n.wrong, n.not, n.lost, n.right + n.refused, r.said.get(1053), r.stopped, r.why],
      [0, 0, 150, 1850, 'memory access out of bounds', false, null]);
  }
  {
    const { open } = standIns({ plan: () => { throw lost('gone'); } });
    const r = await RtmPqLanes.run({ total: 500, size: 200, lanes: 2, open }).done;
    check('at every run: each is marked, and the batch comes to its end', [r.lost.size, r.finished, r.stopped, [...new Set(r.said.values())]], [500, 500, false, ['gone']]);
  }
  {
    // A PHREEQC that breaks down within its worker says of itself which run it was, told on the way and at the end alike.
    const rows = [[0, 0], null, null, [3, 6]];
    const errors = [[1, 'no such phase'], [2, 'broke down on it twice', true]];
    const ask = (from, to, came) => { came({ from: 0, head: ['a', 'b'], rows: rows.slice(0, 2), errors: errors.slice(0, 1) }); return { reply: Promise.resolve({ from: 0, head: ['a', 'b'], rows, errors }), stop() {} }; };
    const r = await RtmPqLanes.run({ total: 4, lanes: 1, open: async () => ({ ask, end() {}, close() {} }) }).done;
    check('at one run, in a worker that goes on: that one is lost, one refused is not', [[...r.lost], [...r.said], r.rows], [[2], [[1, 'no such phase'], [2, 'broke down on it twice']], rows]);
  }

  console.log('\n--- one that never comes up ---');
  {
    const { made, open } = standIns({ never: [1, 3] });
    const r = await RtmPqLanes.run({ total: 2000, size: 200, lanes: 4, open }).done;
    check('its part goes to the page\'s own, tried by nobody yet, and nothing is missing', [count(r, 2000), made.ended.sort()], [{ right: 1980, refused: 20, not: 0, wrong: 0, lost: 0 }, [1, 3]]);
  }
  {
    const { made, open } = standIns({ none: true });
    const r = await RtmPqLanes.run({ total: 2000, size: 200, lanes: 4, open }).done;
    check('no copies to be had: the page\'s own does it all', [count(r, 2000).right, [...new Set(made.asked.map(([lane]) => lane))]], [1980, [0]]);
  }
  {
    let said = '';
    await RtmPqLanes.run({ total: 2000, size: 200, lanes: 4, open: async () => ({ ask: () => ({ reply: Promise.reject(new Error('PHREEQC did not come')), stop() {} }), end() {}, close() {} }) }).done
      .catch((e) => { said = e.message; });
    check('none at all, or a database none can read: the batch fails, with why', said, 'PHREEQC did not come');
  }
  {
    // Every 7th run warns of one thing, run 500 and those after it of another as well: told in parts that overlap, and out of their order.
    const { open } = standIns({ slow: 1 });
    const warning = (i) => [...(i % 7 === 3 ? ['seventh'] : []), ...(i >= 500 ? ['late'] : [])];
    const warns = async (lane) => {
      const hand = await open(lane);
      const { ask } = hand;
      const add = (from, part) => ({ ...part, warned: part.rows.flatMap((r, k) => (r && warning(from + part.from + k).length ? [[k, warning(from + part.from + k)]] : [])) });
      hand.ask = (from, to, came) => { const a = ask(from, to, (part) => came(add(from, part))); return { ...a, reply: a.reply.then((part) => add(from, part)) }; };
      return hand;
    };
    const want = (n, is) => { const all = Array.from({ length: n }, (_, i) => i).filter((i) => i % 97 !== 96 && is(i)); return { times: all.length, first: all[0] }; };
    const r = await RtmPqLanes.run({ total: 1300, size: 200, lanes: 4, open: warns }).done;
    check('what PHREEQC warned of: each thing once, in how many runs, and the first of them', r.warned.sort((a, b) => a.first - b.first),
      [{ said: 'seventh', ...want(1300, (i) => i % 7 === 3) }, { said: 'late', ...want(1300, (i) => i >= 500) }]);
    const b = RtmPqLanes.run({ total: 3000, each: 3, size: 200, lanes: 2, open: warns, progress: ({ finished }) => { if (finished >= 60) b.stop(); } });
    const s = await b.done;
    const kept = s.rows.map((v, i) => (v !== undefined ? i : -1)).filter((i) => i >= 0 && i % 97 !== 96 && i % 7 === 3);
    check('  of a batch that was stopped, only in the runs that are kept', s.warned.filter((w) => w.said === 'seventh'), [{ said: 'seventh', times: kept.length, first: kept[0] }]);
  }
  {
    // The database could be read by the first ones only: it stands for whatever goes wrong for every part, half way.
    const { open } = standIns();
    let asked = 0;
    const r = await RtmPqLanes.run({ total: 2000, size: 200, lanes: 2, open: async (lane) => {
      const hand = await open(lane);
      const { ask } = hand;
      hand.ask = (...a) => { asked += 1; return asked > 4 ? { reply: Promise.reject(new Error('no database')), stop() {} } : ask(...a); };
      return hand;
    } }).done;
    check('half way: what is finished is kept, no more is begun, and why is said', [r.finished, r.stopped, r.why, count(r, 2000).wrong, asked <= 6], [800, true, 'no database', 0, true]);
  }
}

/** The page's PHREEQC, whose module breaks down where an input has the word given: `times` of those times. */
function breaking(word, times) {
  const seen = { made: 0, broke: 0 };
  const factory = async (args) => {
    const M = await createPhreeqc(args);
    seen.made += 1;
    const own = M._RunString;
    M._RunString = (id, p) => {
      if (seen.broke < times && M.UTF8ToString(p).includes(word)) { seen.broke += 1; throw new WebAssembly.RuntimeError('memory access out of bounds'); }
      return own(id, p);
    };
    return M;
  };
  return { factory, seen };
}
const NACL = 'SOLUTION 1\n units mmol/kgw\n pH 7\n Na {Na}\n Cl {Na}\nSELECTED_OUTPUT 1\n -reset false\n -totals Na\nEND\n';
const waters = (n) => Array.from({ length: n }, (_, i) => [String(1 + (i % 500) / 10)]);

async function batches() {
  const builtin = fs.readFileSync(path.join(root, 'vendors/phreeqc/phreeqc.dat'), 'latin1');
  const ask = (handle, msg) => new Promise((resolve) => {
    const told = [];
    handle(msg, (m) => { if (m.type === 'progress') told.push(m); else resolve({ ...m, told }); });
  });
  // PHREEQC brings its totals within 1e-8 of what they are to be.
  const right = (r, skip = []) => r.rows.every((v, i) => (skip.includes(i) ? v === null : Math.abs(v[0] / ((1 + (i % 500) / 10) * 1e-3) - 1) < 2e-8));

  console.log('\n--- in one PHREEQC ---');
  {
    const handle = RtmPhreeqcEngine.handler(createPhreeqc, { builtin });
    const going = ask(handle, { id: 1, type: 'batch', database: null, template: NACL, columns: ['Na'], rows: waters(9000), user: 1 });
    const after = ask(handle, { id: 2, type: 'batch', database: null, template: NACL, columns: ['Na'], rows: waters(3), user: 1 });
    const r = await going;
    check('9,000 waters, the sodium of each what it was given', [r.type, r.rows.length, right(r), r.stopped], ['done', 9000, true, false]);
    const joined = r.told.flatMap((m) => m.part.rows);
    check('  told of as it goes, each row once and in order, as the whole has them', [r.told.length > 1, r.told.every((m, i) => m.part.from === (i ? r.told[i - 1].done : 0)),
      JSON.stringify(joined) === JSON.stringify(r.rows.slice(0, joined.length))], [true, true, true]);
    const next = await after;
    check('  and what was asked meanwhile waits for its turn, its own database read again', [next.rows.length, right(next)], [3, true]);

    const stopped = ask(handle, { id: 3, type: 'batch', database: null, template: NACL, columns: ['Na'], rows: waters(60000), user: 1 });
    setTimeout(() => handle({ type: 'stop', of: 3 }, () => {}), 300);
    const s = await stopped;
    check('stopped: it ends within a row, and answers with all that are done', [s.type, s.stopped, s.rows.length > 0 && s.rows.length < 60000, right(s)], ['done', true, true, true]);
    const early = ask(handle, { id: 4, type: 'batch', database: null, template: NACL, columns: ['Na'], rows: waters(50), user: 1 });
    handle({ type: 'stop', of: 4 }, () => {});
    const e = await early;
    check('  one stopped before its turn has none', [e.type, e.rows, e.stopped], ['done', [], true]);
    const again = await ask(handle, { id: 5, type: 'batch', database: null, template: NACL, columns: ['Na'], rows: waters(5), user: 1 });
    check('  and the next is whole', [again.rows.length, again.stopped, right(again)], [5, false, true]);
  }
  {
    const { factory, seen } = breaking('Na 3\n', 1);
    const r = await ask(RtmPhreeqcEngine.handler(factory, { builtin }), { id: 1, type: 'batch', database: null, template: NACL, columns: ['Na'], rows: waters(60), user: 1 });
    check('PHREEQC broken down on a water, once: that water is tried again in a new one, and no row is lost', [r.type, r.errors, right(r), seen], ['done', [], true, { made: 2, broke: 1 }]);
  }
  {
    const { factory, seen } = breaking('Na 3\n', 99);
    const handle = RtmPhreeqcEngine.handler(factory, { builtin });
    const r = await ask(handle, { id: 1, type: 'batch', database: null, template: NACL, columns: ['Na'], rows: waters(60), user: 1 });
    check('  at every try: that water says so, and those after it are run in another', [r.errors, right(r, [20]), seen.made],
      [[[20, 'PHREEQC broke down on it twice (memory access out of bounds)', true]], true, 3]);
    const one = await ask(handle, { id: 2, type: 'batchOne', database: null, template: NACL, columns: ['Na'], row: ['3'], user: 1 });
    const two = await ask(handle, { id: 3, type: 'batchOne', database: null, template: NACL, columns: ['Na'], row: ['4'], user: 1 });
    check('  and a question that breaks it down is the last to meet that one', [/broke down/.test(one.refused || one.error || ''), two.type, two.refused], [true, 'done', null]);
  }
  {
    // A PHREEQC whose memory the work before has spoiled falls over the next question, which is no fault of that one.
    const { factory, seen } = breaking('Na 3\n', 1);
    const handle = RtmPhreeqcEngine.handler(factory, { builtin });
    const one = (id, na) => ask(handle, { id, type: 'batchOne', database: null, template: NACL, columns: ['Na'], row: [na], user: 1 });
    const [a, b] = [await one(1, '4'), await one(2, '3')];
    check('a question that breaks down one that has answered others is put to a new one', [a.type, b.type, b.refused, seen], ['done', 'done', null, { made: 2, broke: 1 }]);
  }
  {
    const { factory, seen } = breaking('Na 3\n', 99);
    const handle = RtmPhreeqcEngine.handler(factory, { builtin });
    const one = (id, na) => ask(handle, { id, type: 'batchOne', database: null, template: NACL, columns: ['Na'], row: [na], user: 1 });
    const first = await one(1, '3');
    const made = seen.made;
    const [, again] = [await one(2, '4'), await one(3, '3')];
    check('  once: one that breaks down a new one, or two of them, is told so', [first.type, first.broken, made, again.type, again.broken, seen.made], ['error', true, 1, 'error', true, 3]);
  }
  {
    const template = 'SOLUTION 1\n Na 1\n Cl 1\n {el} 1\nSELECTED_OUTPUT 1\n -reset false\n -totals Na\n';
    const r = await ask(RtmPhreeqcEngine.handler(createPhreeqc, { builtin }), { id: 1, type: 'batch', database: null, template, columns: ['el'], rows: [['K'], ['SO4'], ['K'], ['ca'], ['Se']], user: 1 });
    const said = (el) => [`WARNING: Could not find element in database, ${el}.\n\tConcentration is set to zero.`];
    check('what it warned of comes with the rows, on the way and at the end', [r.warned, r.errors.map(([i]) => i), r.told.map((m) => m.part.warned)],
      [[[1, said('SO4')], [4, said('Se')]], [3], [[], [[0, said('SO4')]], [], [], [[0, said('Se')]]]]);
  }
  {
    const text = 'SOLUTION 1\n units mmol/kgw\n pH 7\n Na 1\n Cl 1\n SO4 1\nEQUILIBRIUM_PHASES 1\n Calcite 0 0\n';
    const r = await ask(RtmPhreeqcEngine.handler(createPhreeqc, { builtin }), { id: 1, type: 'toModel', database: null, water: { name: 'w', text }, options: {} });
    check('and with a model written, once, whatever PHREEQC is asked after the water', [r.type, r.warnings.filter((w) => /SO4/.test(w)).length, new Set(r.warnings).size === r.warnings.length], ['done', 1, true]);
  }
  {
    // One that cannot be started, as when the memory for it is not to be had, is asked for again by the next question.
    let tries = 0;
    const handle = RtmPhreeqcEngine.handler(async (args) => { tries += 1; if (tries === 1) throw new Error('no memory'); return createPhreeqc(args); }, { builtin });
    const first = await ask(handle, { id: 1, type: 'load', database: null });
    const second = await ask(handle, { id: 2, type: 'load', database: null });
    check('one that could not be started is started by the next question', [first.type, first.error, second.type], ['error', 'no memory', 'done']);
  }
}

(async () => {
  await lanes();
  await batches();
  console.log(failures.length ? `\n${failures.length} of ${checks} checks FAILED` : `\nall ${checks} checks passed`);
  // Not process.exit(): output still on its way to a pipe would be cut.
  process.exitCode = failures.length ? 1 : 0;
})();

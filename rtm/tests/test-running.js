#!/usr/bin/env node
/* One run, from its settings to what may be said of its answer, through the worker's own handler (rtm/js/rtm-worker.js):
   the solver a text asks for, and the points between the steps.

       node rtm/tests/test-running.js [-v]
*/
'use strict';

const path = require('path');

const root = path.join(__dirname, '..', '..');
const load = (dir, file) => require(path.join(root, dir, file));
global.FacsimileModel = load('facsimile/js', 'facsimile-model.js');
global.FacsimileODE = load('resources/js', 'facsimile-solver.js');
global.RtmModel = load('rtm/js', 'rtm-model.js');
global.FacsimileOdeJulia = load('facsimile/js', 'facsimile-ode-julia.js');
global.RtmAccount = load('rtm/js', 'rtm-account.js');
global.RtmEdit = load('rtm/js', 'rtm-edit.js');
global.RtmChecks = load('rtm/js', 'rtm-checks.js');
global.RtmProblems = load('rtm/js', 'rtm-problems.js');
const { handleRtmMessage, rtmHandOver, RTM_HANDS } = load('rtm/js', 'rtm-worker.js');
const { RtmModel, FacsimileOdeJulia } = global;

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}
const near = (got, want, share) => (Math.abs(got - want) <= share * Math.abs(want) ? 'near' : got);

// The settings a run of the page is given.
const SOLVER = { method: 'ndf', rtol: 1e-6, atol: 1e-20, matrix: 'auto', norm: 'max', maxOrder: 5, minOrder: 1, hmax: 0, h0: 0, kappa: 1e-3,
  maxJacAge: 20, belowTolRun: 5, stagnationTol: 0.5, maxSteps: 500000, maxPoints: 4000, nonNegative: true, autoAtol: false, smoothEst: true };
/** What the worker answers a message, the last of it. */
function answer(msg) {
  let last = null;
  handleRtmMessage({ id: 1, ...msg }, (m) => { if (m.type !== 'progress') last = m; });
  return last;
}
/** A text run as the page runs it: its answer, or its error. */
const runOf = (text, solver = {}) => answer({ type: 'run', text, solver: { ...SOLVER, ...solver } });
const batch = (settings, species, reactions) => `<SETTINGS>\nMODE = batch\n${settings}\n<SPECIES>\n${species}\n<REACTIONS>\n${reactions}\n`;

console.log('\n--- the solver a text asks for ---');
{
  const text = (more) => batch(`TEND = 5\n${more}`, 'A 1\nB 0', 'A => B, k = 0.5');
  const read = (more) => { const s = RtmModel.compile(text(more)).settings; return [s.METHOD, s.RTOL, s.ATOL]; };
  check('a text that says nothing of it gives nothing, and each line what it says', [read(''), read('METHOD = Ros23\nRTOL = 1e-4\nATOL = 2*10**-9')], [['', 0, 0], ['ros23', 1e-4, 2e-9]]);
  check('  the page’s own name of the method, the BDF formulas with it, and only what is given', ['', 'METHOD = bdf', 'METHOD = QBDF\nRTOL = 1e-3', 'atol = 1e-12'].map((m) => RtmModel.solverOf(text(m))),
    [{}, { method: 'ndf', bdf: true }, { method: 'julia_qndf', bdf: true, rtol: 1e-3 }, { atol: 1e-12 }]);
  check('  the same from the settings of the compiled model as from the text', ['METHOD = bdf\nRTOL = 1e-5', 'ATOL = 1e-9'].map((m) => JSON.stringify(RtmModel.solverOf(text(m))) === JSON.stringify(RtmModel.solverOf(RtmModel.compile(text(m)).settings))), [true, true]);
  check('  a comment, another section and a line that is wrong are none of it', [RtmModel.solverOf(text('# METHOD = bdf')), RtmModel.solverOf(`${text('')}<PARAMETERS>\nMETHOD all 3\n`),
    RtmModel.solverOf(text('METHOD = none such\nRTOL = 3\nATOL = -1')), RtmModel.solverOf('RTOL = 1e-3')], [{}, {}, {}, {}]);
  const refused = (more) => { try { RtmModel.compile(text(more)); return ''; } catch (e) { return e.message.replace(/^Line \d+: /, ''); } };
  check('  a tolerance is held to what one can be', ['RTOL = 1', 'RTOL = 1e-14', 'ATOL = 0', 'ATOL = x'].map((m) => refused(m).slice(0, 30)),
    ['RTOL = 1 must be 1e-13 or more', 'RTOL = 1e-14 must be 1e-13 or ', 'ATOL = 0 must be above 0: it i', 'ATOL = "x" is not a number, or']);
  // Each method the text can ask for is one that there is, and gets the answer.
  const { solvers } = answer({ type: 'capabilities', text: '' });
  const wrong = [];
  for (const [word, [id, bdf]] of Object.entries(RtmModel.METHODS)) {
    if (!solvers.includes(id)) wrong.push(`${word}: no ${id}`);
    const r = runOf(text(`METHOD = ${word}`), { method: '', bdf: false });
    const got = r.type === 'result' ? r.states[(r.n - 1) * r.width] : NaN;
    if (!(Math.abs(got - Math.exp(-2.5)) < 1e-4)) wrong.push(`${word}: ${got}`);
    if (!!bdf !== /bdf$/.test(word) && !['fbdf'].includes(word)) wrong.push(`${word}: ${bdf ? '' : 'not '}the BDF formulas`);
  }
  check(`each of the ${Object.keys(RtmModel.METHODS).length} methods is one the page has, and exp(-2.5) by it`, wrong, []);
  check('  and every method of the menu can be asked for', solvers.filter((s) => !Object.values(RtmModel.METHODS).some(([id]) => id === s)), []);
  // What the page gives goes before the text; what it leaves out is the text's.
  const steps = (more, solver) => runOf(text(more), solver).stats.nsteps;
  check('what the page gives goes before the text, and what it does not give is the text’s', [steps('METHOD = ros23\nRTOL = 1e-3') === steps('RTOL = 1e-3'), steps('METHOD = ros23\nRTOL = 1e-3', { method: '', rtol: undefined }) === steps('', { method: 'ros23', rtol: 1e-3 }),
    steps('METHOD = bdf', { method: '' }) === steps('', { bdf: true })], [true, true, true]);
  // No number of the model's: a sweep, a slider and a fit are not offered them.
  const { numbersIn } = load('rtm/js', 'rtm-tune.js');
  check('neither tolerance is a number to try others of', numbersIn(text('RTOL = 1e-3\nATOL = 1e-9'), RtmModel).filter((x) => x.kind === 'setting').map((x) => x.name), ['TEND']);
}

console.log('\n--- the points between the steps ---');
{
  const help = require('fs').readFileSync(path.join(root, 'rtm.html'), 'utf8');
  const iron = /<pre data-try="Oxygen let into water with iron">([\s\S]*?)<\/pre>/.exec(help)[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const r = runOf(iron);
  const { TEND } = RtmModel.compile(iron).settings;
  const e = RtmModel.compile(iron).speciesNames.indexOf('e-');
  const pe = (t) => { let k = 0; while (k + 1 < r.n && r.t[k + 1] <= t) k += 1; return -Math.log10(r.states[k * r.width + e]); };
  const at = [...r.t].filter((_, i) => !r.between[i]);
  check('a run of few steps has points between them: its pe stays low until just before the fifth day is out, and then jumps',
    [at.length === r.stats.nsteps + 1, r.n > at.length + 150, pe(4.5) < 2, pe(4.95) < 4, pe(5.06) > 12], [true, true, true, true, true]);
  const options = { solver: 'ndf', rtol: 1e-6, atol: 1e-20, norm: 'max', nonNegative: true, stagnationTol: 0.5, belowTolRun: 5, maxPoints: 4000, maxSteps: 500000 };
  const alone = global.FacsimileODE.runModel(RtmModel.compile(iron), { ...options, tend: TEND });
  check('  its steps are to the last bit those of a run that was asked for nothing between them', [at.length, at.every((t, i) => t === alone.t[i])], [alone.t.length, true]);
  let sorted = true; let crowded = 0; let first = 0;
  for (let i = 1; i < r.n; i += 1) {
    if (!(r.t[i] > r.t[i - 1])) sorted = false;
    if (r.between[i] !== r.between[i - 1] && r.t[i] - r.t[i - 1] < 0.08 * Math.min(TEND / 200, r.t[i])) crowded += 1;
    if (r.between[i] && r.t[i] < at[1]) first += 1;
  }
  check('  they stand in the order of time, none beside a step and none before the first one', [sorted, crowded, first], [true, 0, 0]);
  const failed = runOf(batch('TEND = 100', 'A 1', 'A + A => A + A + A, k = 0.1'));
  check('  a run that stopped has them as far as it came, and none past that', [failed.type, failed.partial.between.some((x) => x), failed.partial.between[failed.partial.n - 1], failed.partial.ended.reached === failed.partial.t[failed.partial.n - 1]], ['error', true, 0, true]);

  // A mineral that the acid from one end has used up: the curve through steps that have none of it has its dust, which is none.
  const acid = `<SETTINGS>\nMODE = transport\nCELLS = 2\nLENGTH = 0.05\nDIFFUSION = 1\nLEFT = dirichlet\nRIGHT = neumann\nTEND = 3e4\nACTIVITY = davies\nEQUILIBRATE = always
<SPECIES>\nH+ 1e-8 D=1e-7 left=3e-3\nOH- 1e-6 D=1e-7 left=3e-12\nNa+ 4e-3 D=1e-7 left=1e-3\nCl- 2e-3 D=1e-7 left=6e-3\nCa+2 1e-3 D=1e-7 left=1e-3\nCO2 1e-4 D=1e-7 left=1e-4
HCO3- 4e-3 D=1e-7 left=0\nCO3-2 1e-5 D=1e-7 left=0\nCalcite 1e-4 mineral
<EQUILIBRIUM>\n <=> H+ + OH-, logK = -14\nCO2 + H2O <=> H+ + HCO3-, logK = -6.352\nHCO3- <=> H+ + CO3-2, logK = -10.329\nCalcite <=> Ca+2 + CO3-2, logK = -8.48\n`;
  const gone = runOf(acid);
  const calcite = RtmModel.compile(acid).speciesNames.indexOf('Calcite');
  const ns = RtmModel.compile(acid).speciesNames.length;
  const amounts = [0, 1].map((c) => Array.from({ length: gone.n }, (_, i) => gone.states[i * gone.width + c * ns + calcite]));
  check('a mineral that is used up is none from then on, between the steps too, and not a trace of the arithmetic\'s',
    amounts.map((a) => { const from = a.findIndex((x, i) => i > 0 && x === 0); return [from > 0 && from < gone.n - 50, a.slice(from).every((x) => x === 0), gone.between.slice(from).some(Boolean)]; }), [[true, true, true], [true, true, true]]);

  // Two fast pairs that hold each other: what is read between two steps holds them as the steps do, by every method that can take them.
  const pairs = batch('TEND = 300', 'A 1\nB\nC\nD', 'A <=> B, kf = 1e9, kb = 1e8\nB + C <=> D, kf = 1e12, kb = 1e6\nB => C, k = 0.01');
  const off = (ys) => ys.reduce((w, [A, B, C, D]) => Math.max(w, Math.abs(B / A / 10 - 1), Math.abs(D / (B * C) / 1e6 - 1), Math.abs(A + B + C + 2 * D - 1)), 0);
  const wrong = [];
  for (const word of Object.keys(RtmModel.METHODS)) {
    if (['dp45', 'tsit5', 'vern7'].includes(word)) continue;
    const x = runOf(`${pairs.replace('TEND = 300', `TEND = 300\nMETHOD = ${word}`)}`, { method: '' });
    const rows = Array.from({ length: x.n }, (_, i) => i).filter((i) => x.t[i] > 1).map((i) => [...x.states.slice(i * x.width, i * x.width + 4)]);
    if (!(off(rows) < 2e-3)) wrong.push(`${word}: ${off(rows)}`);
  }
  check('two fast reactions against each other hold between the steps as at them, by each method for stiff models', wrong, []);
  const run = runOf(pairs);
  const checked = answer({ type: 'check', runKey: run.runKey, text: pairs, solver: { ...SOLVER, rtol: 1e-8, atol: 1e-22 }, floor: 1e-14 });
  check('  so the check of such a run finds that nothing of it moves', [checked.failed, Math.max(...checked.moved) < 1e-5], ['', true]);
  check('  and asks at the steps alone, also of a run that a new worker is handed', (() => {
    const kept = { ...run, t: Float64Array.from(run.t), states: Float64Array.from(run.states) };
    answer({ type: 'run', text: iron, solver: SOLVER });
    const again = answer({ type: 'check', runKey: 'another', text: pairs, t: kept.t, states: kept.states, n: kept.n, width: kept.width, between: kept.between, solver: { ...SOLVER, rtol: 1e-8, atol: 1e-22 }, floor: 1e-14 });
    return [again.upTo === run.stats.nsteps + 1, [...again.at].every((i) => i < 0 || !kept.between[i])];
  })(), [true, true]);
}

console.log('\n--- a run cut short ---');
{
  /** Everything the worker says of a run, on a clock that goes 50 ms each time it is read. */
  const toldOf = (text, solver = {}, more = { hands: true }) => {
    const said = [];
    const real = Date.now;
    let now = 0;
    Date.now = () => { now += 50; return now; };
    try { handleRtmMessage({ id: 1, type: 'run', text, solver: { ...SOLVER, ...solver }, ...more }, (m) => said.push(m)); } finally { Date.now = real; }
    return { kept: said.filter((m) => m.type === 'kept'), last: said[said.length - 1] };
  };
  /** What was handed over as the page puts it together, up to so many of the parts. */
  const together = (kept) => {
    const wide = kept[0].y.length / kept[0].t.length;
    const n = kept.reduce((s, p) => s + p.t.length, 0);
    const all = { t: new Float64Array(n), y: new Float64Array(n * wide), between: new Uint8Array(n) };
    let at = 0;
    for (const p of kept) { all.t.set(p.t, at); all.y.set(p.y, at * wide); all.between.set(p.between, at); at += p.t.length; }
    return all;
  };
  const same = (a, b) => a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const EXAMPLES = load('rtm/js', 'rtm-examples.js').RTM_EXAMPLES;
  const of = (id) => EXAMPLES.find((e) => e.id === id).text;
  // One that keeps concentrations; and two whose state is of logarithms and totals (EQUILIBRATE = always), a water and a column.
  const texts = [['the built-in model', load('rtm/js', 'rtm-default.js').RTM_DEFAULT_MODEL], ['redoxzones', of('redoxzones')], ['freshening', of('freshening')]];
  for (const [name, text] of texts) {
    const { kept, last } = toldOf(text);
    const plain = answer({ type: 'run', text, solver: SOLVER });
    check(`${name}: handing over what it has come to changes nothing of the run`, [last.type, same([...last.t], [...plain.t]), same([...last.states], [...plain.states])], ['result', true, true]);
    const all = together(kept.slice(0, Math.max(1, kept.length - 1)));
    check(`  every point is handed over once, in the order of time (${kept.length} times, ${all.t.length} of ${last.n} points)`,
      [kept.length > 1, all.t.every((t, i) => i === 0 || t > all.t[i - 1]), all.t[0], kept.every((m) => m.tend === last.t[last.n - 1] && m.nsteps > 0)], [true, true, 0, true]);
    const ended = { reached: all.t[all.t.length - 1], asked: kept[0].tend, why: { kind: 'stopped' }, error: '' };
    const part = answer({ type: 'cut', text, solver: SOLVER, nsteps: kept[kept.length - 2].nsteps, ended, ...all });
    // Every point of the part that the whole run has kept too: the same numbers, to the last bit.
    const at = new Map([...plain.t].map((t, i) => [t, i]));
    let both = 0; let other = 0;
    for (let i = 0; i < part.n; i += 1) {
      const k = at.get(part.t[i]);
      if (k === undefined) continue;
      both += 1;
      if (!same([...part.states.subarray(i * part.width, (i + 1) * part.width)], [...plain.states.subarray(k * plain.width, (k + 1) * plain.width)])) other += 1;
    }
    check('  and what is drawn of them is what the whole run has there, to the last bit', [part.type, both > 0.9 * Math.min(part.n, plain.n * (ended.reached / ended.asked)) || both > 50, other], ['result', true, 0]);
    check('  with the model, what crosses its ends, the account of it and how it ended', [part.model.nspecies, !!part.besides === !!plain.besides, part.account.nothing, part.ended, part.stats.nsteps > 0],
      [plain.model.nspecies, true, [], ended, true]);
  }
  // Nothing is said of a run that the page has not asked it of, nor of one that is quickly done.
  check('a run that was not asked for it hands nothing over', toldOf(texts[0][1], {}, {}).kept.length, 0);
  // Bounds: no more at a time than so many bytes, and the newest point always.
  {
    const posts = [];
    let now = 0;
    const wide = 1000;
    const most = Math.floor(RTM_HANDS.bytes / (8 * wide));
    const hand = rtmHandOver((m) => posts.push(m), 7, wide, 1e6, () => now);
    const kept = { t: [], y: [], gridT: [], gridY: [] };
    for (let i = 1; i <= 5000; i += 1) { kept.t.push(i); kept.y.push(new Float64Array(wide).fill(i)); now += 1; hand(i, kept); }
    const t = posts.map((p) => p.t.length);
    check('a run of many numbers a point hands over no more than so much at a time, evenly, and its newest point', [posts.length, Math.max(...t) <= most, t[0] === most, posts.every((p) => p.y.every((v, i) => v === p.t[Math.floor(i / wide)])),
      posts.every((p) => p.t[p.t.length - 1] === p.nsteps), posts[1].t[0] > posts[0].t[most - 1]], [2, true, true, true, true, true]);
    // The driver thins what it keeps as it goes: what has been handed over is not handed over again.
    kept.t = kept.t.filter((_, i) => i % 2 === 0); kept.y = kept.y.filter((_, i) => i % 2 === 0);
    now += 5000;
    for (let i = 5001; i <= 5100; i += 1) { kept.t.push(i); kept.y.push(new Float64Array(wide).fill(i)); now += 1; hand(i, kept); }
    check('  also when the driver has let every other point go', [posts.length, posts[2].t[0] > posts[1].t[posts[1].t.length - 1]], [3, true]);
  }
  // What a run is headed for.
  const { pace, waitWords } = global.RtmAccount;
  /** What it says of itself four times a second: how far it is at a wait of w ms, and in how many steps. */
  const seen = (until, t, n) => Array.from({ length: Math.floor(until / 250) }, (_, i) => ({ w: 250 * (i + 1), t: t(250 * (i + 1)), n: Math.round(n(250 * (i + 1))) }));
  const even = pace(seen(10000, (w) => w / 100, (w) => w), { tend: 500, maxSteps: 500000 });
  check('a run at an even pace: a fifth of the way after ten seconds, forty seconds left', [Math.round(even.left / 1000), even.ends], [40, null]);
  check('  not told before there is something to tell it by', pace(seen(2000, (w) => w / 100, (w) => w), { tend: 500, maxSteps: 500000 }), { left: null, ends: null });
  check('  nor of one that goes faster and faster, whose wait nobody knows', pace(seen(10000, (w) => Math.exp(w / 1000), (w) => w), { tend: 1e9, maxSteps: 500000 }), { left: null, ends: null });
  const short = pace(seen(20000, (w) => w / 1000, (w) => 5 * w), { tend: 1000, maxSteps: 500000 });
  check('a run whose steps will not take it to its end: where they end, at the pace it has', [short.left, Math.round(short.ends)], [null, 100]);
  check('  not where they will, or where so few are taken that nothing can be told', [pace(seen(20000, (w) => w / 1000, (w) => 5 * w), { tend: 90, maxSteps: 500000 }).ends, pace(seen(4000, (w) => w / 1000, (w) => 2 * w), { tend: 1000, maxSteps: 500000 }).ends], [null, null]);
  check('a wait in words', [2e3, 12e3, 41e3, 89e3, 100e3, 1500e3, 6000e3, 40 * 3600e3, 100 * 3600e3].map(waitWords),
    ['a few seconds', 'about 10 s', 'about 40 s', 'about 90 s', 'about 2 min', 'about 25 min', 'about 1.7 h', 'about 40 h', 'about 4 days']);
}

console.log('\n--- a run is known by a key ---');
{
  // The page keeps runs through Stop and through a visit's end, each of them from a worker of its own, and knows what has
  // been worked out for a run by the run's key.
  const file = path.join(root, 'rtm/js', 'rtm-worker.js');
  const other = () => { delete require.cache[require.resolve(file)]; return require(file).handleRtmMessage; };
  const keyFrom = (handler) => {
    let key = null;
    handler({ id: 1, type: 'run', text: batch('TEND = 1', 'A 1', 'A => , k = 1'), solver: SOLVER }, (m) => { if (m.runKey || (m.result && m.result.runKey)) key = m.runKey || m.result.runKey; });
    return key;
  };
  const [one, two] = [handleRtmMessage, other()];
  const keys = [keyFrom(one), keyFrom(one), keyFrom(two), keyFrom(two)];
  check('no two runs have the same, whether one worker made them or two', [keys.every((k) => typeof k === 'string' && k.length > 6), new Set(keys).size], [true, 4]);
}

console.log(failures.length ? `\n${failures.length} of ${checks} checks FAILED\n  ${failures.join('\n  ')}` : `\nall ${checks} checks passed`);
process.exitCode = failures.length ? 1 : 0;

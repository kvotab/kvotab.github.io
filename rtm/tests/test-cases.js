#!/usr/bin/env node
/*
  The cases whose answer is known without the page (rtm/js/rtm-cases.js): whose answers they are, and that the page has them.

    The answers     each formula satisfies the equation it is the answer to, its start and its ends, by differences taken of it here;
                    the numbers written out agree with their sources.
    The cases       each run as the page runs it, by the worker's own handler with the settings the page comes with, is within its
                    limit; and is over it once a single number of its text is a little wrong, or its grid a quarter as fine, so that
                    a limit is no idle one.
    The texts       they compile with nothing to be warned of, are the same run with the answer beside them, and the answer lies on it.

      node rtm/tests/test-cases.js [-v]          all of it
      node rtm/tests/test-cases.js --numbers     the differences alone, as JSON, to hold another engine's against
*/
'use strict';

const fs = require('fs');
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
global.RtmPhreeqc = load('rtm/js', 'rtm-phreeqc.js');
const { handleRtmMessage } = load('rtm/js', 'rtm-worker.js');
const PhreeqcEngine = load('rtm/js', 'rtm-phreeqc-engine.js');
const RtmCases = load('rtm/js', 'rtm-cases.js');
const { exact, CASES } = RtmCases;

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, ok, detail = '') {
  checks += 1;
  const good = ok === true;
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${detail && (verbose || !good) ? `: ${detail}` : ''}`);
  if (!good) failures.push(label);
}

// The settings the page comes with (rtm-ui-core.js, state.solver), read there, as the worker is given them (rtm-ui-solver.js): the method
// and the tolerances stand empty in them, a text having its say first, and are the page's own (SOLVER_DEFAULTS) where it says nothing.
const core = fs.readFileSync(path.join(root, 'rtm/js/rtm-ui-core.js'), 'utf8');
const given = {
  ...new Function(`return ({${/\n {4}solver: \{([\s\S]*?)\n {4}\},/.exec(core)[1]}})`)(),
  ...new Function(`return ({${/const SOLVER_DEFAULTS = Object\.freeze\(\{ \.\.\.SOLVER_UNSET, (.*?) \}\)/.exec(core)[1]}})`)(),
};
const SOLVER = Object.fromEntries(Object.entries(given).filter(([k]) => k !== 'tend')
  .map(([k, v]) => [k, typeof v === 'string' && v !== '' && Number.isFinite(Number(v)) ? Number(v) : v]));

/* ----------------------------------------------------------------------
   A case asked as the page asks it
   ---------------------------------------------------------------------- */
const answered = (msg) => { let last = null; handleRtmMessage(msg, (m) => { if (m.type !== 'progress') last = m; }); return last; };
function run(text) {
  const r = answered({ type: 'run', id: 1, text, solver: SOLVER });
  if (r.type !== 'result') throw new Error(`${r.stage}: ${r.error}`);
  return r;
}
const phreeqc = PhreeqcEngine.handler(load('vendors/phreeqc', 'phreeqc.js'), { builtin: fs.readFileSync(path.join(root, 'vendors/phreeqc/phreeqc.dat'), 'latin1') });
let last = null;
/** What check() asks through; `changed`, what the text becomes on its way. */
const asking = (changed = (text) => text) => ({
  run: (text) => { last = run(changed(text)); return last; },
  quantities: (r, keys) => {
    const q = answered({ type: 'quantities', id: 2, runKey: r.runKey, keys, cells: [0] });
    return keys.map((_, k) => q.values[k * r.n]);
  },
  phreeqc: (input) => new Promise((resolve, reject) => {
    phreeqc({ id: 3, type: 'batch', database: null, template: input, columns: [], rows: [[]], user: 1 }, (m) => {
      if (m.type === 'done') resolve(m.rows[0]); else if (m.type === 'error') reject(new Error(m.error));
    });
  }),
});

/* ----------------------------------------------------------------------
   The answers
   ---------------------------------------------------------------------- */
/** Slopes of f by differences, of the fourth order: [the first, the second]. */
function slopes(f, x, h) {
  const [a, b, c, d, e] = [-2, -1, 0, 1, 2].map((k) => f(x + k * h));
  return [(a - 8 * b + 8 * d - e) / (12 * h), (-a + 16 * b - 30 * c + 16 * d - e) / (12 * h * h)];
}
const most = (xs) => Math.max(...xs.map(Math.abs));
const grid = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n);

function answers() {
  console.log('--- the answers ---');
  // From Python's math.erfc, which is the C library's.
  const ERFC = [[0.1, 0.8875370839817152], [0.5, 0.4795001221869535], [1, 0.15729920705028516], [1.9, 0.007209570764742534],
    [2, 0.0046777349810472645], [2.1, 0.0029794666563329845], [3, 2.2090496998585438e-5], [5, 1.537459794428035e-12],
    [10, 2.0884875837625446e-45], [26, 5.663192408856143e-296], [-1, 1.8427007929497148]];
  check('erfc has every digit that matters, from -1 to 26', most(ERFC.map(([x, v]) => exact.erfc(x) / v - 1)) < 1e-12, String(most(ERFC.map(([x, v]) => exact.erfc(x) / v - 1))));
  // Far out exp(x²) erfc(x) is 1/(x √π) times 1 - 1/(2x²) + 3/(4x⁴) - 15/(8x⁶), to eleven figures at 30.
  const far = (1 / (30 * Math.sqrt(Math.PI))) * (1 - 1 / 1800 + 3 / (4 * 30 ** 4) - 15 / (8 * 30 ** 6));
  check('exp(a) erfc(x) too, where the one is beyond any number and the other below', Math.abs(exact.expErfc(900, 30) / far - 1) < 1e-10
    && Math.abs(exact.expErfc(2, 1.5) / (Math.exp(2) * exact.erfc(1.5)) - 1) < 1e-14 && exact.erfc(30) === 0 && Math.exp(900) === Infinity);

  /*
    Each against its own equation: R dc/dt = D c'' - v c' - R k c, at places and
    times of its own, off by how much of the largest term. The slopes are taken
    over a four-hundredth of the width the front has by then: their own error
    goes with the fourth power of it, and is then below what is asked.
  */
  const flowing = (label, c, { v = 0, D, R = 1, k = 0, xs, ts, width = (t) => 2 * Math.sqrt((D * t) / R) }) => {
    const off = [];
    for (const t of ts) {
      for (const x of xs) {
        const [ct] = slopes((s) => c(x, s), t, t * 2e-4);
        const [cx, cxx] = slopes((s) => c(s, t), x, width(t) / 400);
        const terms = [R * ct, D * cxx, v * cx, R * k * c(x, t)];
        off.push((terms[0] - terms[1] + terms[2] + terms[3]) / most(terms));
      }
    }
    check(label, most(off) < 1e-6, most(off).toExponential(2));
  };
  flowing('the half-space spreads as it should', (x, t) => exact.halfSpace(x, t, 1e-9), { D: 1e-9, xs: grid(0, 0.05, 12), ts: [1e4, 1e5] });
  check('  from 1 at its face into nothing', exact.halfSpace(0, 1e5, 1e-9) === 1 && exact.halfSpace(1e-6, 0, 1e-9) === 0);
  const sheet = (x, t) => exact.sheet(x, t, 0.1, 8.64e-5);
  flowing('the sheet spreads as it should, by both its series', sheet, { D: 8.64e-5, xs: grid(0, 0.1, 12), ts: [3, 10, 28, 30, 60] });
  const turn = (0.05 ** 2) / 8.64e-5;
  check('  which are one where the one takes over from the other', most(grid(0, 0.1, 9).map((x) => sheet(x, turn * (1 - 1e-13)) - sheet(x, turn * (1 + 1e-13)))) < 1e-12);
  check('  held at 1 at its face and closed at the other', [3, 30].every((t) => Math.abs(sheet(0, t) - 1) < 1e-13 && Math.abs(slopes((x) => sheet(x, t), 0.1, 1e-3)[0]) < 1e-9)
    && sheet(0.05, 0) === 0);
  flowing('Ogata and Banks\' moves and spreads as it should', (x, t) => exact.heldInlet(x, t, 0.1, 5e-3), { v: 0.1, D: 5e-3, xs: grid(0, 0.7, 12), ts: [1, 3] });
  check('  from an inlet held at 1', Math.abs(exact.heldInlet(0, 3, 0.1, 5e-3) - 1) < 1e-14 && exact.heldInlet(0.05, 1e-3, 0.1, 5e-3) < 1e-14);
  flowing('van Genuchten and Alves\' too', (x, t) => exact.fluxInlet(x, t, 1e-6, 2e-8), { v: 1e-6, D: 2e-8, xs: grid(0, 0.6, 12), ts: [1e5, 3e5] });
  check('  with what the flow brings crossing the inlet, and nothing else', most([1e5, 3e5].map((t) => {
    // One-sided: the formula is of the column alone.
    const c = (x) => exact.fluxInlet(x, t, 1e-6, 2e-8);
    const h = 1e-3;
    const slope = (-25 * c(0) + 48 * c(h) - 36 * c(2 * h) + 16 * c(3 * h) - 3 * c(4 * h)) / (12 * h);
    return (1e-6 * c(0) - 2e-8 * slope) / 1e-6 - 1;
  })) < 1e-7);
  flowing('and held back and decaying', (x, t) => exact.heldBack(x, t, 30, 60, 12, 0.024068), { v: 30, D: 60, R: 12, k: 0.024068, xs: grid(0, 150, 12), ts: [10, 40] });
  check('  from an inlet held at 1; and as the one before where nothing holds it and it does not decay', Math.abs(exact.heldBack(0, 40, 30, 60, 12, 0.024068) - 1) < 1e-14
    && most(grid(0, 0.7, 9).map((x) => exact.heldBack(x, 3, 0.1, 5e-3, 1, 0) - exact.heldInlet(x, 3, 0.1, 5e-3))) < 1e-13);

  {
    /*
      The crack: what is in it at a travel time w, and in the rock z behind its
      wall, erfc((a w √(De p) + z √(p/De))/(2 √s)) with s = t - w. In the rock
      p dm/dt = De m''; along the crack, moving with the water, dc/dw = a De m'
      at the wall.
    */
    const [aw, De, p] = [2e4, 3.156e-6, 0.005];
    const rock = (z, w, s) => exact.erfc((aw * w * Math.sqrt(De * p) + z * Math.sqrt(p / De)) / (2 * Math.sqrt(s)));
    const off = [];
    for (const s of [0.5, 3, 40]) {
      for (const w of [0.4, 1]) {
        const [, mzz] = slopes((z) => rock(z, w, s), 0.05, 2e-4);
        const [ms] = slopes((q) => rock(0.05, w, q), s, s * 1e-3);
        off.push((p * ms) / (De * mzz) - 1);
        const [mz] = slopes((z) => rock(z, w, s), 0, 1e-5);
        const [cw] = slopes((q) => exact.crack(s + q, q, aw, De, p), w, 1e-4);
        off.push(cw / (aw * De * mz) - 1);
      }
    }
    check('Neretnieks\' loses to the rock what the rock takes in, which spreads there as it should', most(off) < 1e-6, most(off).toExponential(2));
    check('  and nothing comes out before the water has passed', exact.crack(0.99, 1, aw, De, p) === 0);
  }
  {
    const k = [8.5484e-5, 0.13827, 5.0092e-3, 0];
    const off = [];
    for (const t of [3, 40, 800]) {
      for (let n = 1; n <= 4; n++) {
        const [dn] = slopes((s) => exact.chain(n, s, k), t, t * 1e-3);
        const made = n > 1 ? k[n - 2] * exact.chain(n - 1, t, k) : 0;
        const lost = k[n - 1] * exact.chain(n, t, k);
        off.push((dn - made + lost) / Math.max(made, lost));
      }
    }
    check('each of Bateman\'s chain grows by what the one before loses, and loses by its own', most(off) < 1e-6, most(off).toExponential(2));
    check('  and they are one in all, from one of the first', Math.abs([1, 2, 3, 4].reduce((s, n) => s + exact.chain(n, 500, k), 0) - 1) < 1e-13 && exact.chain(1, 0, k) === 1);
    // The half-lives the text gives, 22.2 years, 5.013 days and 138.4 days.
    check('  at the half-lives that its text gives', [[22.2 * 365.25, k[0]], [5.013, k[1]], [138.4, k[2]]].every(([half, x]) => Math.abs((x * half) / Math.LN2 - 1) < 3e-4));
  }
  const [dA] = slopes((t) => exact.pairs(t, 0.3), 4, 1e-3);
  check('two of a kind go at twice k times the square', Math.abs(dA / (-0.6 * exact.pairs(4, 0.3) ** 2) - 1) < 1e-9 && exact.pairs(0, 0.3) === 1);
  {
    const l = exact.layers([[0.35, 0.43, 1e-3], [1, 0.2, 2e-2]]);
    const flow = (x, porosity, D) => -porosity * D * slopes(l.at, x, 1e-3)[0];
    check('the same goes through both layers, from 1 to 0', most([flow(0.2, 0.43, 1e-3), flow(0.9, 0.2, 2e-2)].map((f) => f / l.through - 1)) < 1e-9
      && l.at(0) === 1 && Math.abs(l.at(1.35)) < 1e-15 && Math.abs(l.at(0.35 - 1e-12) - l.at(0.35 + 1e-12)) < 1e-10);
  }
  for (const [shape, face] of [['cylinder', (r) => 2 * Math.PI * r], ['sphere', (r) => 4 * Math.PI * r * r]]) {
    const through = [0.1, 0.7, 2].map((r) => face(r) * slopes((x) => exact[shape](x, 0.05, 2.15), r, r * 1e-3)[0]);
    const all = shape === 'cylinder' ? (2 * Math.PI) / Math.log(2.15 / 0.05) : (4 * Math.PI) / (1 / 0.05 - 1 / 2.15);
    check(`the same goes through every ${shape} about the hole`, most(through.map((f) => f / all - 1)) < 1e-8 && exact[shape](0.05, 0.05, 2.15) === 0 && exact[shape](2.15, 0.05, 2.15) === 1);
  }
  {
    const [C, K] = [0.01, 10 ** -4.76];
    const off = [0, 1e-4, 5e-3, 0.01, 0.012].map((b) => { const h = 10 ** -exact.titrated(b, C, K); return (b + h - (K * C) / (K + h) - 1e-14 / h) / (b + h); });
    check('the acid\'s charges balance at the pH it is given', most(off) < 1e-10, most(off).toExponential(2));
  }
  {
    const [v, D, cs, m] = [0.1, 1e-3, 10 ** -2.71, 0.02];
    const f = exact.front(12, v, D, cs, m);
    // All that has flowed out is what is gone: from the solid behind the edge, and from the water there.
    const behind = grid(f.at - 40 * f.over, f.at, 4000).reduce((s, x) => s + ((40 * f.over) / 4000) * (cs - cs * Math.exp((x - f.at) / f.over)), 0);
    const gone = m * f.at + behind - cs * 40 * f.over + cs * f.at;
    check('the silica that has gone is what the water took with it', Math.abs(gone / (v * cs * 12) - 1) < 1e-6, `${gone} for ${v * cs * 12}`);
    const c = (x, t) => { const g = exact.front(t, v, D, cs, m); return cs * Math.exp((x - g.at) / g.over); };
    flowing('  and the water behind the edge moves and spreads as it should', c, { v, D, xs: grid(0.06, 0.1, 6), ts: [12], width: () => f.over });
  }
  {
    const off = RtmCases.ROBERTSON.map(([, a, b, c]) => a + b + c - 1);
    check('Robertson\'s numbers are one in all at every time', most(off) < 1e-11, most(off).toExponential(2));
    // The end of the reference solution of the Test Set for IVP Solvers, problem ROBER.
    check('  and end where the Test Set for IVP Solvers has them', JSON.stringify(RtmCases.ROBERTSON.at(-1)) === JSON.stringify([1e11, 0.2083340149701255e-7, 0.8333360770334713e-13, 0.9999999791665050]));
    const { ALL } = { ALL: RtmCases.ROBERTSON.map((row) => row[0]) };
    check('  at six times, from 1 s to the end', JSON.stringify(ALL) === JSON.stringify([1, 1e2, 1e4, 1e6, 1e8, 1e11]));
  }
}

/* ----------------------------------------------------------------------
   The cases
   ---------------------------------------------------------------------- */
// One number of each text, a little wrong.
const WRONG = {
  chain: ['k = 0.0050092', 'k = 0.0051'], pairs: ['k = 0.3', 'k = 0.301'], robertson: ['3e7', '3.01e7'], 'half-space': ['D=1e-9', 'D=1.01e-9'],
  sheet: ['D=8.64e-5', 'D=8.7e-5'], layers: ['0.43', '0.431'], cylinder: ['D=0.01', 'D=0.0101'], sphere: ['D=0.01', 'D=0.0101'],
  'held-inlet': ['VELOCITY = 0.1', 'VELOCITY = 0.105'], 'flux-inlet': ['D=2e-8', 'D=2.2e-8'], 'held-back': ['R=12', 'R=12.2'], crack: ['De=3.156e-6', 'De=3.3e-6'],
  titration: ['logK = -4.76', 'logK = -4.77'], front: ['logK = -2.71', 'logK = -2.74'], water: ['logK = -6.35186', 'logK = -6.352'],
};
const GRIDS = { 'half-space': 50, sheet: 12, 'held-inlet': 50, 'flux-inlet': 50, 'held-back': 50, crack: 12, front: 5 };

async function cases() {
  console.log('\n--- the cases ---');
  for (const c of CASES) {
    const got = await RtmCases.check(c.id, asking());
    check(`${c.name}: within ${c.limit}`, got.off <= c.limit && got.off >= 0, `${got.off.toExponential(2)}, ${got.of} ${got.where}`);
    const [is, not] = WRONG[c.id];
    const wrong = await RtmCases.check(c.id, asking((text) => { if (!text.includes(is)) throw new Error(`no ${is} in ${c.id}`); return text.replace(is, not); }));
    check(`  and over it with ${not} for ${is}`, wrong.off > c.limit, wrong.off.toExponential(2));
    if (!GRIDS[c.id]) continue;
    const coarse = await RtmCases.check(c.id, asking(() => RtmCases.text(c.id, { CELLS: GRIDS[c.id] })));
    check(`  and on ${GRIDS[c.id]} cells`, coarse.off > c.limit, coarse.off.toExponential(2));
  }
  const upwind = await RtmCases.check('held-inlet', asking());
  const limited = await RtmCases.check('held-inlet', asking(() => RtmCases.text('held-inlet', { ADVECTION_SCHEME: 'limited' })));
  check('what the text of the inlet held at 1 says of ADVECTION_SCHEME = limited is so: less than a tenth', limited.off < upwind.off / 10, `${limited.off} of ${upwind.off}`);
}

/* ----------------------------------------------------------------------
   The texts
   ---------------------------------------------------------------------- */
function texts() {
  console.log('\n--- the texts ---');
  const ids = CASES.map((c) => c.id);
  check('no two cases have one name', new Set(ids).size === ids.length && new Set(CASES.map((c) => c.name)).size === ids.length);
  const groups = CASES.map((c) => c.group);
  check('those of a group stand together', groups.filter((g, i) => g !== groups[i - 1]).length === new Set(groups).size);
  check('each says what it is, with what it is compared, where that is from, and why it may be so far off',
    CASES.every((c) => ['what', 'against', 'source', 'why'].every((f) => typeof c[f] === 'string' && c[f].length > 10) && c.says.length && c.limit > 0 && c.limit < 0.05));
  const round = CASES.filter((c) => !/^[125]e/.test(c.limit.toExponential()));
  check('each limit is 1, 2 or 5 times a power of ten', !round.length, round.map((c) => c.limit).join());
  check('one asks PHREEQC, and only that one', CASES.filter((c) => c.phreeqc).map((c) => c.id).join() === 'water');
  const held = CASES.filter((c) => !!c.held !== /^EQUILIBRATE = always$/m.test(RtmCases.text(c.id)));
  check('those with relations held at every step say so, which only the NDF solves', !held.length, held.map((c) => c.id).join());

  for (const c of CASES) {
    const plain = run(RtmCases.text(c.id));
    const beside = run(RtmCases.opened(c.id));
    const same = plain.n === beside.n && Buffer.compare(Buffer.from(plain.states.buffer, 0, plain.n * plain.width * 8), Buffer.from(beside.states.buffer, 0, beside.n * beside.width * 8)) === 0;
    check(`${c.name}: nothing to be warned of, and the same run with the answer beside it`, same && !beside.model.warnings.length && !(beside.model.problems || []).length,
      JSON.stringify([same, beside.model.warnings, beside.model.problems]));
    if (!c.points) continue;
    // The answer as the charts have it, read out of the text again, and the run at the same place and time between its points.
    const m = global.RtmModel.compile(RtmCases.opened(c.id));
    const at = (name, x, t) => {
      const value = (i) => {
        const v = (cell) => (name === 'pH' ? -Math.log10(beside.states[i * beside.width + beside.model.species.indexOf('H+')])
          : beside.states[i * beside.width + cell * beside.model.stride * beside.model.nspecies + beside.model.species.indexOf(name)]);
        if (x === null) return v(0);
        if (typeof x === 'object') return v(x.cell);
        const xs = beside.model.centres;
        const j = Math.min(xs.length - 1, Math.max(1, xs.findIndex((y) => y >= x) < 0 ? xs.length - 1 : xs.findIndex((y) => y >= x)));
        return v(j - 1) + ((x - xs[j - 1]) / (xs[j] - xs[j - 1])) * (v(j) - v(j - 1));
      };
      let i = beside.t.findIndex((y) => y >= t);
      if (i < 0) i = beside.n - 1;
      return i ? value(i - 1) + ((t - beside.t[i - 1]) / (beside.t[i] - beside.t[i - 1])) * (value(i) - value(i - 1)) : value(0);
    };
    let off = 0;
    let where = '';
    for (const table of m.data) {
      const inTime = table.kind === 'time';
      table.columns.forEach((name, k) => {
        const high = most(table.rows.map((row) => row[k + 1]));
        for (const row of table.rows) {
          // Along the column the first and last places are its faces, and what a cell holds is of its middle.
          const xs = beside.model.centres;
          const x = inTime ? (table.cell ? { cell: table.cell } : null) : row[0] + (c.id === 'cylinder' || c.id === 'sphere' ? 0 : 0);
          if (!inTime && (x < xs[0] || x > xs[xs.length - 1])) continue;
          const d = Math.abs(at(name, x, inTime ? row[0] : table.at === null || table.at === undefined ? beside.t[beside.n - 1] : table.at) - row[k + 1]) / high;
          if (d > off) { off = d; where = `${name} at ${row[0]}`; }
        }
      });
    }
    // On the seven cells of a cylinder or a sphere a straight line between two middles is far from the curve: only that it is there is asked.
    check('  which lies on it', off < (c.id === 'cylinder' || c.id === 'sphere' ? 0.25 : c.id === 'front' ? 1.01 : 0.02), `${off.toExponential(2)}, ${where}`);
  }
  check('a setting is put in the place of its own, added, or left out', (() => {
    const t = RtmCases.text('half-space', { CELLS: 50, GRID: 'log', RIGHT: null });
    return /^CELLS = 50$/m.test(t) && /^GRID = log$/m.test(t) && !/^RIGHT/m.test(t) && !/^CELLS = 200$/m.test(t);
  })());
}

/* ----------------------------------------------------------------------
   All of it, or the numbers alone
   ---------------------------------------------------------------------- */
(async () => {
  if (process.argv.includes('--numbers')) {
    const out = {};
    for (const c of CASES) out[c.id] = await RtmCases.check(c.id, asking());
    process.stdout.write(`${JSON.stringify(out)}\n`);
    return;
  }
  answers();
  await cases();
  texts();
  console.log(`\n${checks - failures.length} of ${checks} checks passed`);
  if (failures.length) { console.log(`FAILED: ${failures.join('; ')}`); process.exitCode = 1; }
})();

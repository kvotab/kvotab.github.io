#!/usr/bin/env node
/* ==========================================================================
   THE EQUATIONS OF A MODEL AS THEY ARE WRITTEN (rtm/js/rtm-equations.js), in
   Node

   What the page writes out as a model's equations is worked out here, sign by
   sign as it is written, with numbers of this suite's own for every species,
   and set beside what the solver is given for them:

     every example, and models of this suite's own for what no example has --
     both ways and a share of the whole, a kf, water that goes, a gas phase, a
     solid solution, sites and a potential, a table at the clock, a phase
     written the other way round, functions: how fast each species changes,
     what is held in balance, the sums the balances share out and how fast
     they change, and each activity coefficient

     columns of a profile that is smooth: how fast each cell changes against
     the written equation at its middle, closer the finer the cells are; what
     passes the two ends against what is written of them; of plane, cylinder
     and sphere, layers, an uneven flow, ions that pull on each other, what
     diffuses down its activity, and the rock beside a column

   And that what is written is MathML and LaTeX that closes what it opens.

     node rtm/tests/test-equations.js [-v]
   ========================================================================== */
'use strict';

const path = require('path');

const root = path.join(__dirname, '..', '..');
const load = (dir, file) => require(path.join(root, dir, file));
const M = load('rtm/js', 'rtm-model.js');
const E = load('rtm/js', 'rtm-equations.js');
const { RTM_EXAMPLES } = load('rtm/js', 'rtm-examples.js');

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}
/** Numbers that are the same on every run. */
const drawing = (seed) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };

/* --------------------------------------------------------------------------
   What a written equation comes to
   -------------------------------------------------------------------------- */
const FUNCTIONS = { exp: Math.exp, ln: Math.log, log: Math.log, log10: Math.log10, sqrt: Math.sqrt, abs: Math.abs, min: Math.min, max: Math.max, pow: Math.pow, sign: Math.sign, tanh: Math.tanh, sin: Math.sin,
  ramp: (x) => Math.max(x, 0), step: (x) => (x > 0 ? 1 : 0) };
/** A name on paper: its letter, what is lowered after it, and which species it is of. */
const keyOf = (t) => [t.type, t.kind || '', t.name, typeof t.sub === 'object' ? `${t.sub.of}${t.sub.sum ? ' all' : ''}` : t.sub || '', t.where || ''].join('|');
const sym = (name, sub = '') => ({ type: 'sym', name, sub });

/** What a tree comes to where `at` says what each name is, what each species' derivative is, and which species there are. */
function value(t, at) {
  const of = (x) => value(x, at);
  switch (t.type) {
    case 'num': return t.v;
    case 'neg': return -of(t.a);
    case 'bin': {
      const l = of(t.l);
      const r = of(t.r);
      return { '+': () => l + r, '-': () => l - r, '*': () => l * r, '/': () => l / r, '**': () => l ** r }[t.op]();
    }
    case 'call': return FUNCTIONS[t.name] ? FUNCTIONS[t.name](...t.args.map(of)) : at.table(t.name, of(t.args[0]), t.args[1] && t.args[1].name);
    case 'sum': return at.all().reduce((sum, one) => sum + value(t.of, one), 0);
    case 'd': return at.derivative(t);
    default: return at.name(t);
  }
}

/** What a table in a text has at a time: straight between its rows, and at its ends as there. */
function tableIn(text) {
  return (name, t, column) => {
    const lines = text.split(`\n<TABLE ${name}>`)[1].split('\n<')[0].split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
    const rows = lines.slice(1).map((l) => l.split(/\s+/).map(Number));
    const c = column ? lines[0].split(/\s+/).indexOf(column) : 1;
    if (t <= rows[0][0]) return rows[0][c];
    for (let i = 1; i < rows.length; i++) if (t <= rows[i][0]) return rows[i - 1][c] + ((rows[i][c] - rows[i - 1][c]) * (t - rows[i - 1][0])) / (rows[i][0] - rows[i - 1][0]);
    return rows[rows.length - 1][c];
  };
}

/**
 * What the names in a model's equations are in one place of it: `c`, what every species has there, `gamma` ln of its
 * coefficient, `rock` what each has in the rock behind it, `place` the model's own cell (whose the parameters are).
 */
function placeOf(model, text, parts, { c, lnG, rock = null, t = 0, place = 0, more = {} }) {
  const names = model.speciesNames;
  const k0 = (name) => names.indexOf(name);
  const table = tableIn(text);
  const part = (key) => parts.find((p) => p.key === key);
  const base = {
    names: new Map(), i: null, table,
    all() { return names.map((name, k) => k).filter((k) => !(model.rank && model.rank[k] >= 2) && !model.speciesList[k].immobile && names[k] !== 'H2O').map((k) => ({ ...this, i: names[k] })); },
    // Level all along, unless a suite of its own says otherwise.
    derivative: () => 0,
    water: (name) => c[k0(name)],
    inRock: (name) => rock[k0(name)],
    active(name) {
      const k = k0(name);
      if (name === 'H2O' && k < 0) return this.name(sym('aw'));
      // A gas in a bubble at a given pressure has its share of it, and a part of a solid solution that is ideal its share of that.
      const together = model.settings.GAS_PRESSURE && model.speciesList[k].gas ? names.filter((_, j) => model.speciesList[j].gas) : (model.solidSolutions.find((x) => x.members.includes(name)) || {}).members;
      if (together) return (this.water(name) / together.reduce((sum, other) => sum + this.water(other), 0)) * (model.speciesList[k].gas ? model.settings.GAS_PRESSURE : 1);
      return this.water(name) * Math.exp(lnG[k]);
    },
    name(x) {
      const own = (name) => (name === '*' ? this.i : name);
      if (x.type === 'conc') return x.where === 'm' ? this.inRock(own(x.name)) : this.water(own(x.name));
      if (x.type === 'act') return this.active(own(x.name));
      if (x.type === 'sat') { const sr = value(part('saturation').rows.find((r) => r.eqs[0].left.name === x.name).eqs[0].right, this.with(part('saturation').rows.find((r) => r.eqs[0].left.name === x.name).where)); return x.kind === 'SI' ? Math.log10(sr) : sr; }
      const key = keyOf(typeof x.sub === 'string' && x.sub === '*' ? { ...x, sub: { of: this.i } } : x);
      if (this.names.has(key)) { const known = this.names.get(key); return typeof known === 'function' ? known(this) : known; }
      if (key in more) return typeof more[key] === 'function' ? more[key](this) : more[key];
      if (x.type === 'id' && x.name === 't') return t;
      if (x.type === 'id' && x.name === 'π') return Math.PI;
      throw new Error(`nothing says what ${key} is`);
    },
    /** This place with what a row says of its own names: each worked out when it is asked for, in the row. */
    with(where) {
      const names2 = new Map(this.names);
      for (const w of where) {
        // log10 K = 3.2 says what K is.
        const [left, turned] = w.left.type === 'call' ? [w.left.args[0], (v) => 10 ** v] : [w.left, (v) => v];
        // What is said from the least to the most is each cell's own: a parameter, a constant that goes with the temperature, the water's share.
        const own = () => (left.type === 'id' ? model.parameterValues[model.parameters.indexOf(left.name)][place]
          : left.name === 'K' ? Math.exp(typeof left.sub === 'object' ? model.saturations.find((ph) => ph.name === left.sub.of).lnKc[place] : model.equilibria[Number(left.sub) - 1].lnKc[place]) : model.shape.share[place]);
        names2.set(keyOf(left), w.right ? (at) => turned(value(w.right, at)) : own);
      }
      return { ...this, names: names2 };
    },
  };
  return base;
}

/** The rates as the first part has them, each worked out in its own row: a Map of r's names to numbers; in the rock with the rock's water. */
function ratesAt(parts, at, inRock = false) {
  const out = new Map();
  const there = inRock ? { ...at, water: at.inRock } : at;
  const part = parts.find((p) => p.key === 'rates');
  for (const row of part ? part.rows : []) {
    for (const e of row.eqs) out.set(keyOf(inRock ? sym('r', `m,${e.left.sub}`) : e.left), value(e.right, there.with(row.where)));
  }
  return out;
}

/**
 * Which of the solver's own sums each written one is made of, and so many times: what it comes to with one species there and
 * no other, of every species that is an amount, is so many times what each of the solver's comes to then. Null where there
 * are no such numbers: a sum that the relations do change.
 */
function madeOfTotals(model, rows, sumOf, R) {
  const { totals } = model.holds;
  const counted = model.speciesNames.map((_, k) => k).filter((k) => !(model.rank && model.rank[k] >= 2));
  return rows.map((row) => {
    const m = counted.map((k) => [...totals.map((u) => u[k]), sumOf(row, (name) => (name === model.speciesNames[k] ? 1 : 0)) / R(k)]);
    const n = totals.length;
    for (let c = 0; c < n; c++) {
      const at = m.reduce((best, r, i) => (i >= c && Math.abs(r[c]) > (best < 0 ? 1e-9 : Math.abs(m[best][c])) ? i : best), -1);
      if (at < 0) return null;
      [m[c], m[at]] = [m[at], m[c]];
      m[c] = m[c].map((v, _, r) => v / r[c]);
      m.forEach((r, i) => { if (i !== c && r[c]) { const by = r[c]; m[i] = r.map((v, j) => v - by * m[c][j]); } });
    }
    return m.slice(n).some((r) => Math.abs(r[n]) > 1e-9) ? null : m.slice(0, n).map((r) => r[n]);
  });
}
/** How many of the rows of numbers say something that the others do not. */
function rankOf(rows) {
  const m = rows.map((r) => [...r]);
  let rank = 0;
  for (let c = 0; m.length && c < m[0].length; c++) {
    const at = m.reduce((best, r, i) => (i >= rank && Math.abs(r[c]) > (best < 0 ? 1e-9 : Math.abs(m[best][c])) ? i : best), -1);
    if (at < 0) continue;
    [m[rank], m[at]] = [m[at], m[rank]];
    for (let i = rank + 1; i < m.length; i++) { const by = m[i][c] / m[rank][c]; m[i] = m[i].map((v, j) => v - by * m[rank][j]); }
    rank += 1;
  }
  return rank;
}

/** What is written of a species that moves, by the letter of it: in its column of the table, or beside the equations where it is the same of them all; null where nothing is. */
function writtenOf(parts, letter, name, column = new RegExp(`^${letter}(?: \\(|$)`)) {
  const p = parts.find((x) => x.key === 'moves');
  if (!p) return null;
  const seen = (x) => (x.right ? x.right.v : [x.from.v, x.to.v]);
  const beside = p.rows.flatMap((r) => r.where).find((w) => w.left.type === 'sym' && w.left.name === letter && w.left.sub === '*');
  if (beside) return seen(beside);
  const j = p.table ? p.table.head.findIndex((h) => column.test(h)) : -1;
  const row = j > 0 && p.table.rows.find((r) => r[0] === name);
  return row ? seen(row[j]) : null;
}
/** What is wrong of the numbers that are written of each species that moves, and of those that nothing is written of though an equation reads them. */
function wrongNumbers(model, parts) {
  const wrong = [];
  const part = (key) => parts.find((p) => p.key === key);
  if (!part('moves')) return wrong;
  const ns = model.speciesNames.length;
  /** The letters with something lowered after them that so many parts' equations read. */
  const lettersOf = (list) => {
    const out = new Set();
    const look = (t) => { if (!t || typeof t !== 'object') return; if (t.type === 'sym') out.add(t.name); Object.values(t).forEach((x) => (Array.isArray(x) ? x.forEach(look) : look(x))); };
    list.filter(Boolean).forEach((p) => p.rows.forEach((r) => r.eqs.forEach((e) => { look(e.left); look(e.right); })));
    return out;
  };
  const letters = lettersOf(parts.filter((p) => p.key !== 'activity'));
  const span = (values) => { const [lo, hi] = [Math.min(...values), Math.max(...values)]; return lo === hi ? lo : [lo, hi]; };
  const same = (a, b) => a !== null && [a].flat().length === [b].flat().length && [a].flat().every((v, i) => near(v, [b].flat()[i], 0, 1e-12));
  const end = { left: /^c at the (?:left end|inner face)/, right: /^c at the (?:right end|outer face)/ };
  const given = new Set(['left', 'right'].filter((side, j) => part('ends') && lettersOf([{ rows: [part('ends').rows[j]] }]).has('c')));
  model.speciesNames.forEach((name, k) => {
    if (!model.mobile[k]) return;
    const sp = model.speciesList[k];
    const has = (letter, want, none, column) => {
      const got = writtenOf(parts, letter, name, column);
      if (got === null ? (letter !== 'c' && letters.has(letter)) || !same(none, want) : !same(got, want)) wrong.push(`${letter} of ${name} is written ${got}, and is ${want}`);
    };
    has('D', model.settings.DIFFUSION ? span(sp.Dcell ? [...sp.Dcell.subarray(0, model.fracture)] : [sp.D]) : 0, 0);
    has('R', span(Array.from({ length: model.fracture }, (_, i) => model.massOf[model.cellOf(i, 0) * ns + k])), 1);
    if (letters.has('z')) has('z', sp.z === null || sp.z === undefined ? M.chargeOf(name) : sp.z, null);
    for (const side of ['left', 'right']) {
      const value1 = sp[side] === null || sp[side] === undefined ? sp.initial : sp[side];
      if (given.has(side)) has('c', value1, null, end[side]);
      else if (writtenOf(parts, 'c', name, end[side]) !== null) wrong.push(`what ${name} is given at the ${side} end is written, and nothing reads it`);
    }
  });
  return wrong;
}

/** The number a derivative is multiplied by on the left of an equation. */
const factorOf = (tree, at) => value(tree, { ...at, derivative: () => 1 });
const near = (got, want, size, tol) => Math.abs(got - want) <= tol * (Math.abs(got) + Math.abs(want) + size);

/* --------------------------------------------------------------------------
   Of a water that is level all along
   -------------------------------------------------------------------------- */
/** What is wrong of a model's written equations at one state: sentences, none where all is right. */
function wrongAt(text, model, parts, cAll, t, tol) {
  const wrong = [];
  const ns = model.speciesNames.length;
  const names = model.speciesNames;
  const held = !!model.holds;
  const y = held ? model.fromConcentrations(cAll) : cAll;
  const f = new Float64Array(y.length);
  model.rhs(t, y, f);
  // An inner cell of the column, where all beside it is as it is there; and the rock's middle layer behind it.
  const i = Math.floor(model.fracture / 2);
  const cell = model.transport ? model.cellOf(i, 0) : 0;
  const c = cAll.subarray(cell * ns, (cell + 1) * ns);
  // What passes in and out of a cell, of which a level water leaves nothing but its last figures: how much that is, by a water that is not level.
  const steep = held ? null : new Float64Array(y.length);
  if (steep) model.rhs(t, Float64Array.from(y, (v, k) => (Math.floor(k / ns) % 2 ? v : 1.5 * v)), steep);
  const passing = (k) => (steep ? Math.abs(steep[k]) : 0);
  const listing = model.listingAt(cAll, t, cell);
  const q = (name) => { const k = model.quantities.findIndex((x) => x.key === name); return k < 0 ? NaN : listing.values[k]; };
  const inRock = parts.some((p) => p.key === 'rock');
  const layer = inRock ? model.cellOf(i, Math.ceil(model.matrix.n / 2)) : 0;
  const rock = inRock ? cAll.subarray(layer * ns, (layer + 1) * ns) : null;
  // The area, wherever it stands before what comes to nothing here, may be any. A and B of a temperature that varies are not among the values.
  const { A, B } = M.debyeHuckelAB(listing.tc);
  const Rm = (name) => { const k = names.indexOf(name); return model.massOf[layer * ns + k]; };
  const rockNames = inRock ? [...names.map((name) => [keyOf(sym('Rm', { of: name })), Rm(name)]), ...names.map((name, k) => [keyOf(sym('De', { of: name })), model.speciesList[k].Dm]),
    [keyOf(sym('ε')), model.matrix.porosity], [keyOf(sym('a', 'w')), model.matrix.aw]] : [];
  const more = { ...Object.fromEntries(rockNames), 'id||S||': 1, 'id||A||': A, 'id||B||': B, [keyOf(sym('φ'))]: model.transport ? model.shape.share[i] : 1, [keyOf(sym('aw'))]: q('a(H2O)'), 'id||I||': q('I'), 'id||TC||': listing.tc, 'id||TK||': listing.tc + 273.15 };
  names.forEach((name, k) => { more[keyOf(sym('γ', { of: name }))] = Math.exp(listing.lnG[k]); });
  let at = placeOf(model, text, parts, { c, lnG: listing.lnG, rock, t, place: cell, more });

  /* the activities, as they are written */
  const activity = parts.find((p) => p.key === 'activity');
  if (activity && ['davies', 'debye-huckel'].includes(model.activity.kind)) {
    const [{ eqs, where }] = activity.rows;
    const I = value(eqs.find((e) => e.left.name === 'I').right, at.with([]).name === undefined ? at : { ...at, names: new Map(names.map((name) => [keyOf(sym('z', { of: name })), M.chargeOf(name)])) });
    if (!near(I, q('I'), 0, 1e-9)) wrong.push(`I is ${I}, and the run's ${q('I')}`);
    names.forEach((name, k) => {
      const sp = model.speciesList[k];
      if (sp.immobile || (model.rank && model.rank[k] >= 2) || name === 'H2O') return;
      const z = sp.z === null || sp.z === undefined ? M.chargeOf(name) : sp.z;
      const own = z === 0 ? /no charge/ : sp.dha !== null && model.activity.kind === 'debye-huckel' ? /given an .a/ : /^an ion/;
      const e = eqs.find((x) => x.of && own.test(x.of) && !(own.source === '^an ion' && /given an .a/.test(x.of)));
      const here = { ...at.with(where), i: name };
      here.names = new Map([...here.names, [keyOf(sym('z', { of: name })), z], [keyOf(sym('a', { of: name })), sp.dha], [keyOf(sym('b', { of: name })), sp.dhb === null ? (z === 0 ? 0.1 : 0) : sp.dhb]]);
      const got = value(e.right, here) * Math.LN10;
      // A and B stand there to five figures.
      if (!near(got, listing.lnG[k], 1e-6, 3e-5)) wrong.push(`ln γ of ${name} is ${got}, and the run's ${listing.lnG[k]}`);
    });
    const aw = value(eqs.find((e) => e.left.type === 'act' && e.left.name === 'H2O').right, at);
    if (!near(aw, q('a(H2O)'), 0, 1e-9)) wrong.push(`a(H2O) is ${aw}, and the run's ${q('a(H2O)')}`);
  }

  /* the R of a species, which stands in the rows of others too: said once in each part, or where it is said how they move */
  const inTable = names.flatMap((name, k) => { const r = writtenOf(parts, 'R', name); return r === null ? [] : [[keyOf(sym('R', { of: name })), typeof r === 'number' ? r : model.massOf[cell * ns + k]]]; });
  const Rs = (part) => new Map([...inTable, ...(part ? part.rows : []).flatMap((r) => r.where.filter((w) => w.left.name === 'R').map((w) => [keyOf(w.left), value(w.right, at.with(r.where))]))]);

  /* how fast each species changes, and in the rock too */
  const rates = ratesAt(parts, at);
  const ratesThere = inRock ? ratesAt(parts, at, true) : new Map();
  at = { ...at, names: new Map([...rates, ...ratesThere]) };
  const size = Math.max(0, ...[...rates.values()].map(Math.abs));
  const said = parts.find((p) => p.key === 'species');
  const capacities = parts.find((p) => p.key === 'rock');
  const seen = new Set();
  const compare = (row, got, k, where) => {
    const [{ left, right }] = row.eqs.slice(-1);
    const here = { ...at.with(row.where), i: names[k] };
    const want = value(right, here) / factorOf(left, here);
    if (!near(got, want, size * 1e-6, tol) && Math.abs(got - want) > 1e-13 * passing((where ? layer : cell) * ns + k)) wrong.push(`d${names[k]}/dt${where} is written ${want}, and the solver has ${got}`);
    seen.add(`${k}${where}`);
  };
  at = { ...at, names: new Map([...at.names, ...Rs(said)]) };
  const each = (rows) => rows.flatMap((row) => [row.species].flat().map((name) => [row, names.indexOf(name)]));
  for (const [row, k] of each(said ? said.rows : [])) compare(row, f[cell * ns + k], k, '');
  for (const [row, k] of each(capacities ? capacities.rows.filter((r) => r.species && r.eqs.length === 1) : [])) compare(row, f[layer * ns + k], k, ' in the rock');

  /* what no row is written of does not change, or is solved for */
  const inBalance = new Set(held ? model.holds.relations.flatMap((eq) => [...eq.net, ...(eq.moves || [])].map(([k]) => k)) : []);
  names.forEach((name, k) => {
    if (seen.has(`${k}`) || inBalance.has(k) || (model.rank && model.rank[k] >= 2) || model.fixedAt[cell * ns + k]) return;
    if (Math.abs(f[cell * ns + k]) > 1e-12 * size + 1e-13 * passing(cell * ns + k)) wrong.push(`nothing is written of ${name}, and the solver has it change by ${f[cell * ns + k]}`);
  });

  /* what is held in balance, and the sums */
  const balance = parts.find((p) => p.key === 'balance');
  if (held && balance) {
    model.holds.relations.forEach((eq, r) => {
      const row = balance.rows[r];
      const got = value(row.eqs[0].right, at);
      const K = Math.log10(at.with(row.where).name(sym('K', String(row.n))));
      const m = eq.mineral;
      // While there is any of the mineral; and a relation whose species are none says nothing.
      if ((m >= 0 && !(c[m] > 1e-12)) || !(got > 0) || !Number.isFinite(got)) return;
      if (!near(Math.log10(got), K, 0, 1e-5) && Math.abs(Math.log10(got) - K) > 1e-6) wrong.push(`relation ${row.n} comes to 10^${Math.log10(got)}, and K is 10^${K}`);
    });
    const { totals } = model.holds;
    const rows = parts.find((p) => p.key === 'totals').rows;
    at = { ...at, names: new Map([...at.names, ...Rs(parts.find((p) => p.key === 'totals'))]) };
    const made = madeOfTotals(model, rows, (row, water) => value(row.eqs[0].right, { ...at.with(row.where), water }), (k) => model.massOf[cell * ns + k]);
    if (made.includes(null)) return [...wrong, `the relations change the sum of ${rows[made.indexOf(null)].species}`];
    if (rankOf(made) !== totals.length) wrong.push(`the sums that are written say ${rankOf(made)} things of the water, and the solver's say ${totals.length}`);
    /** What the solver has of a written sum, in the water of one place, and how much stands in it that may cancel. */
    const has = (of, place, j) => made[j].reduce((sum, v, i) => sum + v * of[model.stateWidth + place * totals.length + i], 0);
    const amounts = (there, j) => made[j].reduce((sum, v, i) => sum + Math.abs(v) * totals[i].reduce((s, u, k) => s + Math.abs(u * there[k]), 0), 0);
    rows.forEach((row, j) => {
      const here = at.with(row.where);
      const T = value(row.eqs[0].right, here);
      if (Math.abs(T - has(y, cell, j)) > 1e-9 * amounts(c, j)) wrong.push(`the sum of ${row.species} is written ${T}, and the run has ${has(y, cell, j)}`);
      const over = { ...here, names: new Map([...here.names, [keyOf(sym('T', { of: row.species })), T]]) };
      const want = value(row.eqs[1].right, over);
      if (!near(has(f, cell, j), want, size * 1e-6 + model.settings.EVAPORATION * amounts(c, j), tol)) wrong.push(`the sum of ${row.species} is written to change by ${want}, and the solver has ${has(f, cell, j)}`);
    });
    if (inRock) {
      capacities.rows.filter((r) => r.eqs.length === 2 && r.species).forEach((row, j) => {
        const T = value(row.eqs[0].right, at);
        if (Math.abs(T - has(y, layer, j)) > 1e-9 * amounts(rock, j)) wrong.push(`the rock's sum of ${row.species} is written ${T}, and the run has ${has(y, layer, j)}`);
        const want = value(row.eqs[1].right, at);
        if (!near(has(f, layer, j), want, size * 1e-6, tol)) wrong.push(`the rock's sum of ${row.species} is written to change by ${want}, and the solver has ${has(f, layer, j)}`);
      });
    }
  }
  return wrong;
}

/** A model at states of this suite's own: what is wrong at any of them, and at how many it was looked at. */
function wrongOf(text, { draws = 3, seed = 7 } = {}) {
  const model = M.compile(text);
  const parts = E.of(text, model);
  const draw = drawing(seed);
  const ns = model.speciesNames.length;
  const all = model.allCells;
  const wrong = [];
  let moved = 0;
  // The cell that is looked at, whose own temperature a balance is one of.
  const b = model.transport ? model.cellOf(Math.floor(model.fracture / 2), 0) * ns : 0;
  /** One water in every cell, and every layer of the rock. */
  const level = (c) => { const out = new Float64Array(all * ns); for (let i = 0; i < all; i++) out.set(c, i * ns); return out; };
  for (let n = 0; n < draws; n++) {
    const t = n * 0.37 * model.settings.TEND;
    let c;
    if (model.holds) {
      // What the run starts from, its sums made a little larger or smaller and shared out anew.
      const start = model.toConcentrations(model.initialState(), 0).slice(b, b + ns);
      c = level(start);
      // Not every such water settles, and one whose electrons are few not at all: then a smaller step from where it starts.
      for (let step = n ? 0.1 : 0; step > 1e-6; step /= 10) {
        const y = model.fromConcentrations(level(start));
        const nb = model.holds.totals.length;
        const by = Array.from({ length: nb }, () => 1 + step * (draw() - 0.5));
        for (let i = 0; i < all; i++) for (let j = 0; j < nb; j++) y[model.stateWidth + i * nb + j] *= by[j];
        for (let k = 0; k < ns; k++) if (!model.holds.relations.some((eq) => eq.net.some(([k2]) => k2 === k))) { const v = 1 + draw(); for (let i = 0; i < all; i++) y[i * ns + k] *= v; }
        const drawn = model.toConcentrations(y, t).slice(b, b + ns);
        const back = model.fromConcentrations(level(drawn));
        if (drawn.every(Number.isFinite) && by.every((_, j) => near(back[model.stateWidth + j], y[model.stateWidth + j], 1e-3 * Math.max(...drawn.map(Math.abs)), 1e-7))) { c = level(drawn); moved += 1; break; }
      }
    } else c = level(Float64Array.from({ length: ns }, () => 10 ** (-5 + 4 * draw())));
    wrong.push(...wrongAt(text, model, parts, c, t, model.holds ? 1e-6 : 1e-9));
  }
  if (model.holds && !moved) wrong.push('no water but the first was found');
  wrong.push(...wrongNumbers(model, parts));
  return { wrong, model, parts };
}

for (const { id, title, text } of RTM_EXAMPLES) {
  const { wrong, model, parts } = wrongOf(text);
  check(`${title || id}: as they are written the equations come to what the solver is given (${parts.map((p) => p.key).join(', ')}${model.nreactions ? `; ${model.nreactions} rate${model.nreactions > 1 ? 's' : ''}` : ''})`, wrong.slice(0, 4), []);
}

/* --------------------------------------------------------------------------
   What no example has
   -------------------------------------------------------------------------- */
const batch = (settings, rest) => `<SETTINGS>\nMODE = batch\nTEND = 10\n${settings}\n${rest}`;
const column = (settings, rest) => `<SETTINGS>\nMODE = transport\nCELLS = 9\nLENGTH = 0.1\nTEND = 1000\nADVECTION = 1\nVELOCITY = 1e-5\nDIFFUSION = 1\n${settings}\n${rest}`;
const SALTS = '<SPECIES>\nH+ 1e-4\nOH- 1e-10\nCO3-2 1e-5\nHCO3- 2e-3\nCO2 1e-4\nNa+ 5e-3 a=4 b=0.075\nCl- 3e-3 a=3.5 b=0.015\nCa+2 1e-3\n';
const WATER = ' <=> H+ + OH-, logK = -14, dH = 55.8\nHCO3- <=> H+ + CO3-2, logK = -10.33, dH = 14.9\nCO2 + H2O <=> H+ + HCO3-, logK = -6.352, dH = 9.1\n';
const OWN = [
  ['both ways, a share of the whole with an R on either side, a constant made of another and of a parameter, and a law of functions and names of its own', batch('CONC_UNIT = mol/L',
    `<SPECIES>\nA 1 R=3\nB 0.5 R=7\nC 0.1\n<PARAMETERS>\ns all 0.3\n<REACTIONS>
A <=> 2 B, kf = 0.4, kb = kf/50, on = inventory
A + 2 C => B, k = 1.5*s
A <=> C, kf = 2, kb = 0.3
B => , k = 0.01, on = inventory
=> C, r = s*a*exp(-g/sqrt(a)) + (step(a - 0.01) + ramp(0.2 - a))*a^(2/3) - sign(b)*abs(-b)/(1 + log10(1 + b) + ln(2 + b)) - -a**2/3, a = [A], b = [B]*a + t/7, g = 2/3
`)],
  ['relations with a kf, which are rates both ways, between activities', batch('ACTIVITY = davies', `${SALTS}<EQUILIBRIUM>\n <=> H+ + OH-, logK = -14, kf = 1e-6\nHCO3- <=> H+ + CO3-2, logK = -10.33, kf = 3\nCO2 + H2O <=> H+ + HCO3-, logK = -6.352, kf = 0.04\n`)],
  ['the same between concentrations', batch('', `${SALTS}<EQUILIBRIUM>\nHCO3- <=> H+ + CO3-2, logK = -10.33, kf = 3\nCO2 + H2O <=> H+ + HCO3-, logK = -6.352, kf = 0.04\n`)],
  ['ions with an a and a b of their own, an activity in a law, and the ionic strength and the temperature', batch('ACTIVITY = debye-huckel\nTEMPERATURE = 40',
    `${SALTS}<REACTIONS>\nCa+2 + CO3-2 => , r = 1e-3*{Ca+2}*{CO3-2}*{H2O}**2*sqrt(I)*exp(-50/TK)*TC\n`)],
  ['a phase written the other way round, and one of <PHASES>, asked for as SR and as SI', batch('ACTIVITY = davies', `${SALTS}Calcite 1e-3 mineral\n<EQUILIBRIUM>\nCa+2 + CO3-2 <=> Calcite, logK = 8.48\n<PHASES>\nGypsumlike + 2 H+ <=> Ca+2 + 2 H2O + CO2, logK = 3.2
<REACTIONS>\nCalcite => Ca+2 + CO3-2, r = 1e-6*(1 - SR(Calcite)**0.5)\n=> Ca+2, r = 1e-7*(SI(Gypsumlike) - 2*SI(Calcite))\n`)],
  ['water that goes', batch('EVAPORATION = 0.03', '<SPECIES>\nNa+ 0.01\nCl- 0.01 R=2\nX 0.3 fixed\n<REACTIONS>\nNa+ => , k = 0.2\n')],
  ['water that is added', batch('EVAPORATION = -0.03', '<SPECIES>\nNa+ 0.01\nCl- 0.01 R=2\n<REACTIONS>\nNa+ => , k = 0.2\n')],
  ['water that goes, of a water held in balance', batch('EVAPORATION = 0.03\nEQUILIBRATE = always\nACTIVITY = davies', `${SALTS}<EQUILIBRIUM>\n${WATER}<REACTIONS>\n=> CO2, k = 1e-6\n`)],
  ['a gas phase of a given volume', batch('EQUILIBRATE = always\nGAS_VOLUME = 0.5', `${SALTS}CO2(g) 0 gas\n<EQUILIBRIUM>\n${WATER}CO2(g) <=> CO2, logK = -1.468\n<REACTIONS>\n=> CO2, k = 1e-6\n`)],
  ['a gas phase at a given pressure', batch('EQUILIBRATE = always\nGAS_PRESSURE = 1', `${SALTS}CO2(g) 1e-3 gas\nN2(g) 1e-2 gas\nN2 1e-4\n<EQUILIBRIUM>\n${WATER}CO2(g) <=> CO2, logK = -1.468\nN2(g) <=> N2, logK = -3.18\n<REACTIONS>\n=> CO2, k = 1e-6\n`)],
  ['a solid solution, with electrons', batch('EQUILIBRATE = always\nACTIVITY = davies', `<SPECIES>\nA+ 1e-3\nB+ 1e-7\nX- 2e-3\nNa+ 1e-3\nMA 1e-3 mineral\nMB 1e-4 mineral\nFe+2 1e-4\nFe+3 1e-6\ne- electron
<EQUILIBRIUM>\nMA <=> A+ + X-, logK = -6\nMB <=> B+ + X-, logK = -7\nFe+2 <=> Fe+3 + e-, logK = -13.02\n<SOLID_SOLUTIONS>\nMAB  MA  MB\n<REACTIONS>\n=> B+ + X-, k = 3e-6\nFe+2 => Fe+3 + e-, k = 1e-5\n`)],
  ['a surface that is charged, along a column that lets water in', column('EQUILIBRATE = always\nTEMPERATURE = 25', `<SPECIES>\nH+ 1e-8 D=1e-9 left=1e-4\nOH- 1e-6 D=1e-9 left=1e-10\nNa+ 0.01 D=1e-9 left=0.01\nCl- 0.01 D=1e-9 left=0.0101
S_psi potential area=600 grams=0.09\nS_OH surface sites=2e-4\nS_OH2+ surface\nS_O- surface\n<EQUILIBRIUM>\n <=> H+ + OH-, logK = -14\nS_OH + H+ <=> S_OH2+, logK = 7.29\nS_OH <=> S_O- + H+, logK = -8.93\n`)],
  ['relations that go with a temperature that is another one in every cell', column('EQUILIBRATE = always\nACTIVITY = davies\nTEMPERATURE = Tc', `${SALTS}<PARAMETERS>\nTc all 10+300*x\n<EQUILIBRIUM>\n${WATER}<REACTIONS>\n=> CO2, r = 1e-9*TC\n`)],
  ['the same with a kf, and a phase that goes with it', column('ACTIVITY = davies\nTEMPERATURE = Tc', `${SALTS}<PARAMETERS>\nTc all 10+300*x\n<EQUILIBRIUM>\nHCO3- <=> H+ + CO3-2, logK = -10.33, dH = 14.9, kf = 3\n<PHASES>\nCalcite <=> Ca+2 + CO3-2, logK = -8.48, dH = -9.6\n<REACTIONS>\n=> Ca+2 + CO3-2, r = 1e-8*(1 - SR(Calcite))\n`)],
  ['rock beside the column that holds the same relations, with a rate that counts in the water and one that takes a share of the whole',
    column('EQUILIBRATE = always\nMATRIX_CELLS = 5\nMATRIX_DEPTH = 0.1\nMATRIX_POROSITY = 0.02\nAPERTURE = 1e-3', '<SPECIES>\nA 1e-3 De=1e-11 Rm=0.5 left=1e-3\nB 2e-3 De=2e-11 Rm=0.02 left=1e-3\nC 1e-3 De=1e-11 Rm=3 left=0 R=4\nS 1e-4 immobile\n<EQUILIBRIUM>\nA <=> B, logK = 0.3\n<REACTIONS>\nA => C, k = 1e-3\nC => , k = 1e-2, on = inventory\nC <=> S, kf = 1e-3, kb = 2e-3\n')],
];
for (const [what, text] of OWN) {
  const { wrong, parts } = wrongOf(text);
  check(`${what}: written as the solver has it (${parts.map((p) => p.key).join(', ')})`, wrong.slice(0, 4), []);
}

/* --------------------------------------------------------------------------
   Of a water that is another one along the column
   -------------------------------------------------------------------------- */
/** What each species has along a column of length L: level at its ends, or steep at one of them, or as much less at the left as the flow takes with it. */
const profileOf = (names, L, steep) => new Map(names.map((name, k) => {
  const a = 1e-3 * (1 + 0.7 * k);
  const by = k % 2 ? -0.35 : 0.4;
  if (typeof steep === 'object') return [name, (x) => a * (1 + steep[k] * x * (1 - x / L) ** 2)];
  return [name, (x) => a * (1 + by * Math.cos((Math.PI * x) / L) + (steep === 'left' ? 0.3 * (1 - x / L) ** 2 : steep === 'right' ? 0.3 * (x / L) ** 2 : 0))];
}));

/** The names of a column's equations at x of it, nothing reacting, its water as `profile` has it; `ends`, what is given at its two ends. */
function along(model, parts, profile, ends = {}) {
  const names = model.speciesNames;
  const part = (key) => parts.find((p) => p.key === key);
  const [{ eqs, where }] = part('moves').rows;
  const L = model.grid.L;
  const h = 1e-4 * L;
  const cellAt = (x) => { let i = 0; while (i < model.fracture - 1 && x > model.grid.faces[i + 1]) i++; return i; };
  const written = new Map(eqs.map((e) => [e.left.type === 'd' ? 'dΦ' : keyOf(e.left), e.right]));
  const values = new Map(where.filter((w) => w.right).map((w) => [keyOf(w.left), w.right]));
  const activity = part('activity');
  const sums = new Map((part('totals') ? part('totals').rows : []).map((r) => [r.species, r.eqs[0].right]));
  const place = (x, i = null) => ({
    i, x,
    all: () => names.map((name) => place(x, name)),
    derivative(t) {
      if (t.of.type === 'sym' && t.of.name === 'Φ') return value(written.get('dΦ'), this);
      return (value(t.of, place(x + h, i)) - value(t.of, place(x - h, i))) / (2 * h);
    },
    name(t) {
      const of = t.name === '*' ? i : typeof t.sub === 'object' ? t.sub.of : t.sub === '*' ? i : null;
      const k = names.indexOf(of);
      const cell = cellAt(x);
      if (t.type === 'conc') return t.where ? ends[t.where].get(of) : profile.get(t.name === '*' ? i : t.name)(x);
      if (t.type === 'act') return value(activity.rows[0].eqs[0].right, place(x, t.name === '*' ? i : t.name));
      if (t.type === 'id' && t.name === 'x') return x;
      if (t.type === 'id' && t.name === 'π') return Math.PI;
      if (t.type === 'id' && ['A', 'I'].includes(t.name)) return t.name === 'I' ? value(activity.rows[0].eqs.find((e) => e.left.name === 'I').right, this) : value(activity.rows[0].where.find((w) => w.left.name === 'A').right, this);
      if (t.name === 'D') return model.speciesList[k].Dcell ? model.speciesList[k].Dcell[cell] : model.speciesList[k].D;
      if (t.name === 'R') return model.massOf[model.cellOf(cell, 0) * names.length + k];
      if (t.name === 'z') return M.chargeOf(of);
      if (t.name === 'b') return 0.1;
      if (t.name === 'φ') return model.shape.share[cell];
      if (t.name === 'c') return ends[this.end].get(of);
      if (t.name === 'γ') return 10 ** value(activity.rows[0].eqs.find((e) => e.of && (M.chargeOf(of) ? /^an ion/ : /no charge/).test(e.of)).right, this);
      if (t.name === 'J' && t.sub.sum) return value(sums.get(of), { ...this, name: (u) => (u.type === 'conc' ? (model.mobile[names.indexOf(u.name)] ? place(x).name(sym('J', { of: u.name })) : 0) : 1) });
      if (t.name === 'J') return value(written.get(keyOf(sym('J', '*'))), place(x, of));
      const key = keyOf(t);
      if (written.has(key)) return value(written.get(key), this);
      if (values.has(key)) return value(values.get(key), this);
      throw new Error(`nothing says what ${key} is`);
    },
  });
  return place;
}

/**
 * How far the solver is from what is written, on so many cells: `inside`, the most any cell away from the ends and the edges of
 * layers changes otherwise than the equation at its middle has it, of the most any changes; and `left` and `right`, what passes
 * each end, of the most that passes anywhere, where what is written of that end is so of the profile.
 */
function offAlong(make, n, { steep = '', skip = [] }) {
  // The text first with any numbers at its ends, to have its equations; and then with those that what is written there asks for.
  let text = make(n, () => '');
  let model = M.compile(text);
  let parts = E.of(text, model);
  const names = model.speciesNames;
  const ns = names.length;
  const L = model.grid.L;
  const profile = profileOf(names, L, steep);
  if (model.holds) profile.set('B', (x) => 2 * profile.get('A')(x));
  const ends = { left: new Map(names.map((name) => [name, 0])), right: new Map(names.map((name) => [name, 0])) };
  const rows = parts.find((p) => p.key === 'ends').rows;
  const unmet = [];
  const asks = { left: false, right: false };
  ['left', 'right'].forEach((side, j) => {
    const [e] = rows[j].eqs;
    if (!e) return;
    for (const name of names) {
      const off = (v) => { ends[side].set(name, v); const at = { ...along(model, parts, profile, ends)(side === 'left' ? 0 : L, name), end: side }; return value(e.left, at) - value(e.right, at); };
      const [o, one] = [off(0), off(1)];
      // What is given there, as the equation has it; where nothing is, it is to be so of the profile by itself.
      asks[side] = o !== one;
      if (o !== one) ends[side].set(name, o / (o - one));
      else if (Math.abs(o) > 1e-6 * Math.max(...names.map((nm) => Math.abs(along(model, parts, profile, ends)(L / 2, nm).name(sym('J', '*')))))) unmet.push(`${side} ${name} ${o}`);
    }
  });
  /** What the solver has every cell change by, with so much given at the two ends. */
  const changes = () => {
    text = make(n, (name, side) => `${side}=${ends[side].get(name)}`);
    model = M.compile(text);
    parts = E.of(text, model);
    const c = new Float64Array(model.allCells * ns);
    for (let i = 0; i < model.allCells; i++) names.forEach((name, k) => { c[i * ns + k] = profile.get(name)(i < model.fracture ? model.grid.centres[i] : model.extra ? model.extra.centres[i - model.fracture] : 0); });
    for (const side of ['left', 'right']) if (model.reservoir[side] >= 0) names.forEach((name, k) => { c[model.reservoir[side] * ns + k] = ends[side].get(name); });
    const y = model.holds ? model.fromConcentrations(c) : c;
    const f = new Float64Array(y.length);
    model.rhs(0, y, f);
    return f;
  };
  // An end that is written with what is given there is one that the solver reads it at, and the other way round.
  const before = changes();
  for (const side of ['left', 'right']) {
    const given = ends[side];
    ends[side] = new Map([...given].map(([name, v]) => [name, 2 * v + 1e-3]));
    const cell = model.cellOf(side === 'left' ? 0 : model.fracture - 1, 0) * ns;
    const other = changes();
    if (names.some((_, k) => other[cell + k] !== before[cell + k]) !== asks[side] && !model.holds) unmet.push(`${side}: ${asks[side] ? 'written with what is given there, which the solver does not read' : 'the solver reads what is given there, and it is not written'}`);
    ends[side] = given;
  }
  const f = changes();
  unmet.push(...wrongNumbers(model, parts));
  const place = along(model, parts, profile, ends);
  const out = { inside: 0, left: 0, right: 0, unmet };
  const rowsOf = model.holds ? parts.find((p) => p.key === 'totals').rows : parts.find((p) => p.key === 'species').rows;
  const sums = model.holds ? model.holds.totals.length : 0;
  const made = model.holds ? madeOfTotals(model, rowsOf, (row, water) => value(row.eqs[0].right, { ...place(L / 2), name: (t) => (t.type === 'conc' ? water(t.name) : place(L / 2).name(t)) }), (k) => model.massOf[model.cellOf(0, 0) * ns + k]) : [];
  rowsOf.flatMap((row, j) => [row.species].flat().map((name) => [row, j, name])).forEach(([row, j, name]) => {
    const e = row.eqs[row.eqs.length - 1];
    const k = names.indexOf(name);
    const at = (x) => place(x, name);
    const got = (i) => (model.holds ? made[j].reduce((sum, v, q) => sum + v * f[model.stateWidth + model.cellOf(i, 0) * sums + q], 0) : f[model.cellOf(i, 0) * ns + k]);
    const J = (x) => at(x).name(sym('J', { of: name, ...(model.holds ? { sum: true } : {}) }));
    const S = (x) => (model.shape.geometry === 'plane' ? 1 : place(x).name({ type: 'id', name: 'S' }));
    let most = 0;
    let off = 0;
    for (let i = 0; i < model.fracture; i++) {
      const x = model.grid.centres[i];
      if (x < 0.06 * L || x > 0.94 * L || skip.some((edge) => Math.abs(x - edge) < 0.03 * L)) continue;
      const want = value(e.right, at(x)) / factorOf(e.left, at(x));
      most = Math.max(most, Math.abs(want));
      off = Math.max(off, Math.abs(got(i) - want));
    }
    out.inside = Math.max(out.inside, off / most);
    // What the first cell and the last let in, by how fast they change and by what is written of what leaves them inwards.
    const passes = Math.max(...Array.from({ length: 21 }, (_, q) => Math.abs(S((q * L) / 20) * J((q * L) / 20))));
    const last = model.fracture - 1;
    const gain = (i) => model.shape.water[i] * factorOf(e.left, at(model.grid.centres[i])) * got(i);
    out.left = Math.max(out.left, Math.abs(gain(0) + S(model.grid.faces[1]) * J(model.grid.faces[1]) - S(0) * J(0)) / passes);
    if (!model.extra) out.right = Math.max(out.right, Math.abs(S(model.grid.faces[last]) * J(model.grid.faces[last]) - gain(last) - S(L) * J(L)) / passes);
  });
  return out;
}

// What is given at an end is written on the lines of the species where it may be, also where the water goes out.
const plane = (settings, species, rest = '') => (n, given) => `<SETTINGS>\nMODE = transport\nCELLS = ${n}\nLENGTH = 0.1\nTEND = 1\n${settings}\n<SPECIES>\n${
  species.map(([name, more]) => `${name} 0 ${more} ${/LEFT = (dirichlet|robin|reservoir)/.test(settings) ? given(name, 'left') : ''} ${/RIGHT = (dirichlet|robin|reservoir)/.test(settings) ? given(name, 'right') : ''}`).join('\n')}\n${rest}`;
const FLOWS = 'ADVECTION = 1\nVELOCITY = 1e-5\nDIFFUSION = 1';
const ALONG = [
  ['a column that water goes through, in at one end and out at the other', plane(`${FLOWS}\nPOROSITY = 0.4\nLEFT = robin\nRIGHT = neumann`, [['A', 'D=1e-7'], ['B', 'D=3e-7 R=4']]), { steep: 'left' }],
  ['the same the other way', plane(`${FLOWS.replace('1e-5', '-1e-5')}\nLEFT = neumann\nRIGHT = robin`, [['A', 'D=1e-7'], ['B', 'D=3e-7 R=4']]), { steep: 'right' }],
  ['one whose ends are both of the kind that takes in what flows in', plane(`${FLOWS}\nLEFT = robin\nRIGHT = robin`, [['A', 'D=1e-7'], ['B', 'D=3e-7 R=4']]), { steep: 'left' }],
  ['one that water goes into with nothing in it', plane(`${FLOWS}\nLEFT = neumann\nRIGHT = neumann`, [['A', 'D=1e-7'], ['B', 'D=3e-7 R=4']]), { steep: [100, 100 / 3] }],
  ['one held at both ends, with nothing flowing', plane('DIFFUSION = 1\nLEFT = dirichlet\nRIGHT = dirichlet', [['A', 'D=1e-7'], ['B', 'D=3e-7 R=4']]), { steep: 'left' }],
  ['one that is shut at both ends', plane('DIFFUSION = 1\nLEFT = neumann\nRIGHT = neumann', [['A', 'D=1e-7'], ['B', 'D=3e-7']]), {}],
  ['a water of its own at one end, and a column that goes on at the other', plane(`${FLOWS}\nLEFT = reservoir\nRIGHT = semi-infinite`, [['A', 'D=1e-7'], ['B', 'D=3e-7 R=4']]), { steep: 'left' }],
  ['an uneven flow', plane(`${FLOWS}\nPECLET = 5\nLEFT = robin\nRIGHT = neumann`, [['A', 'D=0'], ['B', 'D=1e-7']]), { steep: 'left' }],
  ['an uneven flow the other way, with nothing diffusing', plane(`${FLOWS.replace('1e-5', '-1e-5').replace('DIFFUSION = 1', 'DIFFUSION = 0')}\nPECLET = 5\nLEFT = neumann\nRIGHT = robin`, [['A', 'D=1e-7'], ['B', 'D=0 R=4']]), { steep: 'right' }],
  ['a hollow cylinder that water goes out through', plane(`${FLOWS}\nPOROSITY = 0.4\nGEOMETRY = cylinder\nINNER_RADIUS = 0.05\nLEFT = dirichlet\nRIGHT = neumann`, [['A', 'D=1e-7'], ['B', 'D=3e-7 R=4']]), { steep: 'left' }],
  ['a hollow sphere, with an uneven flow', plane(`${FLOWS}\nPECLET = 5\nGEOMETRY = sphere\nINNER_RADIUS = 0.05\nLEFT = robin\nRIGHT = neumann`, [['A', 'D=1e-7'], ['B', 'D=3e-7 R=4']]), { steep: 'left' }],
  ['a solid sphere held at its outside', plane('DIFFUSION = 1\nGEOMETRY = sphere\nRIGHT = dirichlet', [['A', 'D=1e-7'], ['B', 'D=3e-7 R=4']]), { steep: 'right' }],
  ['layers with a porosity, a D and an R each', plane(`${FLOWS}\nPOROSITY = por\nLEFT = robin\nRIGHT = neumann`, [['A', 'D=1e-7'], ['B', 'D=Dl R=Rl']], '<PARAMETERS>\npor 0-0.05m 0.4\npor 0.05m-0.1m 0.2\nDl 0-0.05m 1e-7\nDl 0.05m-0.1m 3e-7\nRl 0-0.05m 2\nRl 0.05m-0.1m 9\n'), { steep: 'left', skip: [0.05] }],
  ['ions that pull on each other', plane(`${FLOWS.replace('DIFFUSION = 1', 'DIFFUSION = nernst-planck')}\nLEFT = robin\nRIGHT = neumann`, [['Na+', 'D=1.33e-9'], ['Cl-', 'D=2.03e-9'], ['Ca+2', 'D=0.79e-9'], ['CO2', 'D=1.9e-9']]), { steep: '' }],
  ['what diffuses down its activity', plane('ACTIVITY = davies\nDIFFUSION = 1\nDIFFUSION_GRADIENT = activity\nLEFT = neumann\nRIGHT = neumann', [['Na+', 'D=1.33e-9'], ['Cl-', 'D=2.03e-9'], ['Ca+2', 'D=0.79e-9'], ['CO2', 'D=1.9e-9']]), {}],
  ['both at once', plane('ACTIVITY = davies\nDIFFUSION = nernst-planck\nDIFFUSION_GRADIENT = activity\nLEFT = neumann\nRIGHT = neumann', [['Na+', 'D=1.33e-9'], ['Cl-', 'D=2.03e-9'], ['Ca+2', 'D=0.79e-9']]), {}],
  ['sums that are shared out as they move', plane(`${FLOWS}\nEQUILIBRATE = always\nLEFT = robin\nRIGHT = neumann`, [['A', 'D=1e-7'], ['B', 'D=4e-7 R=3']], '<EQUILIBRIUM>\nA <=> B, K = 2\n'), { steep: 'left' }],
];
for (const [what, make, how] of ALONG) {
  const coarse = offAlong(make, 150, how);
  const fine = offAlong(make, 300, how);
  const good = (key, most) => fine[key] < 1e-6 || (fine[key] < most && fine[key] < 0.75 * coarse[key]);
  check(`${what}: each cell changes as is written, closer the finer the cells are, and what passes its ends is what is written of them (off by ${fine.inside.toExponential(1)}, ${fine.left.toExponential(1)} and ${fine.right.toExponential(1)})`,
    [good('inside', 0.03), good('left', 0.03), good('right', 0.03), [...coarse.unmet, ...fine.unmet]], [true, true, true, []]);
}

/* --------------------------------------------------------------------------
   Of a rock whose water is another one the further in
   -------------------------------------------------------------------------- */
{
  const text = (n) => column(`MATRIX_CELLS = ${n}\nMATRIX_DEPTH = 0.1\nMATRIX_FIRST = ${0.1 / n}\nMATRIX_POROSITY = 0.02\nAPERTURE = 1e-3`,
    '<SPECIES>\nA 1e-3 De=1e-11 Rm=0.5 left=1e-3\nB 2e-3 De=2e-11 Rm=0.02 left=1e-3 R=4\n<REACTIONS>\nA => B, k = 1e-9\nB => A, k = 3e-9, on = inventory\n');
  const off = (n) => {
    const model = M.compile(text(n));
    const parts = E.of(text(n), model);
    const names = model.speciesNames;
    const ns = names.length;
    const { depth, centre, porosity, aw } = model.matrix;
    const c = new Float64Array(model.allCells * ns);
    const inRock = (k, z) => 1e-3 * (k + 1) * (1 - 0.5 * Math.sin((Math.PI * z) / (2 * depth)));
    for (let i = 0; i < model.fracture; i++) for (let j = 0; j <= n; j++) for (let k = 0; k < ns; k++) c[model.cellOf(i, j) * ns + k] = inRock(k, j ? centre[j - 1] : 0);
    const f = new Float64Array(c.length);
    model.rhs(0, c, f);
    const more = { [keyOf(sym('ε'))]: porosity, [keyOf(sym('a', 'w'))]: aw };
    names.forEach((name, k) => { more[keyOf(sym('Rm', { of: name }))] = model.massOf[model.cellOf(4, 1) * ns + k]; more[keyOf(sym('De', { of: name }))] = model.speciesList[k].Dm; more[keyOf(sym('R', { of: name }))] = k ? 4 : 1; });
    const h = depth * 1e-4;
    const bare = (z) => placeOf(model, text(n), parts, { c: names.map((_, k) => inRock(k, 0)), lnG: names.map(() => 0), rock: names.map((_, k) => inRock(k, z)), more });
    const at = (z) => {
      const here = bare(z);
      return { ...here, names: new Map([...ratesAt(parts, here), ...ratesAt(parts, here, true)]),
        derivative: (t) => (t.by !== 'z' ? 0 : t.order === 2 ? (value(t.of, bare(z + h)) - 2 * value(t.of, bare(z)) + value(t.of, bare(z - h))) / (h * h) : (value(t.of, bare(h)) - value(t.of, bare(-h))) / (2 * h)) };
    };
    const worst = { rock: 0, column: 0 };
    const cell = model.cellOf(4, 0);
    for (const row of parts.find((p) => p.key === 'species').rows) {
      const k = names.indexOf(row.species);
      const [e] = row.eqs;
      worst.column = Math.max(worst.column, Math.abs(f[cell * ns + k] / (value(e.right, at(0).with(row.where)) / factorOf(e.left, at(0).with(row.where))) - 1));
    }
    for (const row of parts.find((p) => p.key === 'rock').rows.filter((r) => r.species)) {
      const k = names.indexOf(row.species);
      const [e] = row.eqs;
      const want = Array.from(centre, (z) => value(e.right, at(z)) / factorOf(e.left, at(z)));
      const most = Math.max(...want.map(Math.abs));
      want.forEach((w, j) => { if (j > 1 && j < n - 1) worst.rock = Math.max(worst.rock, Math.abs(f[model.cellOf(4, j + 1) * ns + k] - w) / most); });
    }
    return worst;
  };
  const [coarse, fine] = [off(40), off(80)];
  check(`the rock beside a column: each layer changes as is written, and the column by what goes into the rock, closer the thinner the layers are (off by ${fine.rock.toExponential(1)} and ${fine.column.toExponential(1)})`,
    [fine.rock < 1e-3 && fine.rock < 0.5 * coarse.rock, fine.column < 0.02 && fine.column < 0.7 * coarse.column], [true, true]);
}

/* --------------------------------------------------------------------------
   As it is written
   -------------------------------------------------------------------------- */
{
  /** The first thing that is not closed in MathML and HTML, or ''. */
  const unclosed = (markup) => {
    const open = [];
    for (const [, end, name, rest] of markup.matchAll(/<(\/?)([a-z][a-z0-9]*)([^>]*)>/g)) {
      if (!end) { if (!rest.endsWith('/')) open.push(name); } else if (open.pop() !== name) return `</${name}>`;
    }
    return open.length ? `<${open[0]}>` : /&(?!#x?[0-9a-f]+;|[a-z]+;)/i.test(markup) || /undefined|NaN|\[object/.test(markup) ? 'something that is no text' : '';
  };
  /** The same of LaTeX: its braces, what it begins and ends, \left and \right, and a line that begins with a bracket. */
  const unclosedTex = (tex) => {
    const plain = tex.replace(/%.*/g, '').replace(/\\[\\{}$%&#_]/g, (m) => (m === '\\\\' ? '\\\\' : ''));
    let depth = 0;
    for (const ch of plain) { if (ch === '{') depth += 1; if (ch === '}') depth -= 1; if (depth < 0) return 'a brace'; }
    const count = (re) => (plain.match(re) || []).length;
    const begun = [...plain.matchAll(/\\(begin|end)\{([a-z*]+)\}/g)].map(([, how, name]) => `${how} ${name}`);
    for (let i = 0; i < begun.length; i += 2) if (begun[i + 1] !== begun[i].replace('begin', 'end')) return begun[i];
    return depth ? 'a brace' : count(/\\left[^a-z]/g) !== count(/\\right[^a-z]/g) ? '\\left' : count(/\$/g) % 2 ? '$' : /\\\\\n\[/.test(plain) ? 'a bracket at the beginning of a line'
      : [...plain].find((ch) => ch > '~' && !/[åäöÅÄÖéü“”’]/.test(ch)) || (/undefined|NaN/.test(plain) ? 'something that is no text' : '');
  };
  const all = [...RTM_EXAMPLES.map((e) => [e.id, e.text]), ...OWN, ...ALONG.map(([what, make]) => [what, make(9, (_, side) => `${side}=1`)])].map(([what, text]) => [what, E.of(text, M.compile(text))]);
  check('what is written on the page closes all that it opens, and has a value in every place', all.map(([what, parts]) => [what, unclosed(parts.map((p) => E.html(p)).join(''))]).filter(([, wrong]) => wrong), []);
  check('so does the LaTeX, which has no sign that LaTeX has none of', all.map(([what, parts]) => [what, unclosedTex(E.latex(parts, 'A & B'))]).filter(([, wrong]) => wrong), []);

  const partsOf = (text) => { const parts = E.of(text, M.compile(text)); return (key) => parts.find((p) => p.key === key); };
  const text = (markup) => markup.replace(/<[^>]*>/g, '').replace(/&#x206[12];/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const two = partsOf(batch('CONC_UNIT = mol/L\nTIME_UNIT = hour', '<SPECIES>\nCa+2 1e-3\nCO3-2 1e-3\nCaCO3 0\nA 1\n<REACTIONS>\nCa+2 + CO3-2 => CaCO3, k = 3e7\nCaCO3 => Ca+2 + CO3-2, k = 1/3\nA =>, k = 0.1, on = inventory\nCaCO3 =>, k = 0.2, on = inventory\n'));
  const lines = E.html(two('rates')).split('\n').map(text);
  check('a rate, its constant with a unit, and one that was worked out to six figures', lines.slice(1, 3), ['1 Ca2+ + CO32− → CaCO3 line 12r1=k1[Ca2+][CO32−]k1=3×107 L/(mol·h)', '2 CaCO3 → Ca2+ + CO32− line 13r2=k2[CaCO3]k2=13=0.333333 1/h']);
  check('what is so of more than one is said once, with their numbers', [lines[lines.length - 1], lines.filter((l) => /share/.test(l)).length], ['3 and 4 Each takes a share of all there is of what it uses.', 1]);
  check('what the concentrations are counted in, and the time', /in mol\/L each hour/.test(lines[0]), true);
  check('the line of a reaction is what the page makes of it', /<small><a data-line="12">12<\/a><\/small>/.test(E.html(two('rates'), { line: (n) => `<a data-line="${n}">${n}</a>` })), true);
  /* a wide equation goes on in the next line, on the page and in LaTeX, and no sign of it is lost */
  const wholeOf = (e) => `${text(E.math(e.left))}=${text(E.math(e.right))}`;
  const cut = [];
  let longest = 0;
  for (const [what, parts] of all) {
    const eqs = parts.flatMap((p) => p.rows.flatMap((r) => r.eqs));
    const shown = parts.map((p) => E.html(p)).join('\n').split('<div class="is').slice(1).map((x) => x.split('</div>')[0].split('<span class="at">')[0]);
    if (shown.length !== eqs.length) cut.push(`${what}: ${shown.length} of ${eqs.length} equations`);
    shown.forEach((x, i) => {
      const pieces = x.split('<math').length - 1;
      longest = Math.max(longest, pieces);
      const got = text(`<${x}`).replace(/\s/g, '');
      if (got !== wholeOf(eqs[i]).replace(/\s/g, '')) cut.push(`${what}: ${got}`);
      if (/^ long/.test(x) !== (pieces > 1)) cut.push(`${what}: ${pieces} pieces, and ${x.slice(0, 20)}`);
    });
    const joined = E.latex(parts).replace(/ \\\\\n&\\quad (?:\{\})?(?=[-+]|\\cdot)/g, ' ').replace(/ \\\\\n&\\quad \{\}\\times /g, '\\,').replace(/&=/g, '=');
    for (const e of eqs) if (!joined.includes(`${E.tex(e.left)} = ${E.tex(e.right)}`)) cut.push(`${what}: not in the LaTeX: ${E.tex(e.left)} = ${E.tex(e.right).slice(0, 80)}`);
  }
  check('an equation too wide for its line goes on in the next, and says what it says whole, on the page and in LaTeX', [cut.slice(0, 3), longest > 10], [[], true]);
  const linesOf = (latex) => latex.split('\n').filter((l) => /&/.test(l) && !/tabular|hline/.test(l));
  const plume = RTM_EXAMPLES.find((e) => e.id === 'redoxplume').text;
  const plumeParts = E.of(plume, M.compile(plume));
  check('no line of the LaTeX is wider than a paper’s', Math.max(...linesOf(E.latex(plumeParts.filter((p) => p.key === 'totals'))).map((l) => l.replace(/\\mathrm|\\left|\\right|\\partial|\\quad|[{}\\_^&]/g, '').length)) < 90, true);

  /* which sums, and in which words */
  const sumsIn = (settings, rest) => { const p = partsOf(batch(`EQUILIBRATE = always\n${settings}`, rest))('totals'); return { rows: p.rows.map((r) => wholeOf(r.eqs[0])), says: p.says }; };
  const calcite = sumsIn('ACTIVITY = davies', `${SALTS}Calcite 1e-3 mineral\n<EQUILIBRIUM>\n${WATER}Calcite <=> Ca+2 + CO3-2, logK = -8.48\n<REACTIONS>\nNa+ => , k = 1e-3\n`);
  check('a water in balance with calcite: all the carbon there is, all the calcium, and the charge', calcite.rows,
    ['TC=[CO32−]+[HCO3−]+[CO2]+[Calcite]', 'TCa=[Ca2+]+[Calcite]', 'Tcharge=[H+]−[OH−]−2[CO32−]−[HCO3−]+2[Ca2+]']);
  check('it is said what may change them, and what they are', calcite.says, ['The relations turn these species into each other and never change the sums, *T*; only the reactions with a rate do. At every moment the relations share each sum out between its species.',
    'The *T* of an element is all there is of it in them; and that of the charge is what charge they have between them.']);
  const kept = sumsIn('', '<SPECIES>\nH+ 1e-5\nOH- 1e-9\nSO4-2 1e-3\nHSO4- 1e-6\nHS- 1e-6\nH2S 1e-4\nNaX 1e-3\nNa+ 1e-2\nCaX2 1e-3\nCa+2 1e-3\n<EQUILIBRIUM>\n <=> H+ + OH-, logK = -14\nSO4-2 + H+ <=> HSO4-, logK = 1.988\nHS- + H+ <=> H2S, logK = 6.994\n2 NaX + Ca+2 <=> CaX2 + 2 Na+, logK = 0.8\n');
  check('a sulfate and a sulfide that nothing ties together have a sum each, by a name; an exchanger’s sites have one too', kept.rows,
    ['TSO42−=[SO42−]+[HSO4−]', 'TH2S=[HS−]+[H2S]', 'TNa=[NaX]+[Na+]', 'TX=[NaX]+2[CaX2]', 'TCa=[CaX2]+[Ca2+]', 'Tcharge=[H+]−[OH−]−2[SO42−]−[HSO4−]−[HS−]+[Na+]+2[Ca2+]']);
  check('and it is said of them', kept.says[1], 'The *T* of an element or of a kind of site is all there is of it in them; that of *[SO4-2]* and *[H2S]* is the S in each and in what it turns into; and that of the charge is what charge they have between them.');
  check('nothing changes the sums where nothing goes on', /never change the sums, \*T\*, and nothing else does in this model\./.test(kept.says[0]), true);
  const redox = sumsIn('', '<SPECIES>\nFe+2 1e-4\nFe+3 1e-6\nCe+4 1e-6\nCe+3 1e-4\ne- electron\n<EQUILIBRIUM>\nFe+2 <=> Fe+3 + e-, logK = -13.02\nCe+3 <=> Ce+4 + e-, logK = -29\n');
  check('the electrons are counted from one form of each', [redox.rows.length, /that of (?:\*\[e-\]\* is how many electrons they hold, counted from one form of each|the charge is what charge they have between them)\.$/.test(redox.says[1])], [3, true]);
  check('a name in a sentence is set as one, with its brackets where it has them', [E.words('that of *[SO4-2]*, *J* and [Na+] & 2'), E.latex([{ title: 'x', says: ['that of *[SO4-2]*, *J* and [Na+] & 2'], rows: [], notes: [] }]).split('\n').pop() || E.latex([{ title: 'x', says: ['that of *[SO4-2]*, *J* and [Na+] & 2'], rows: [], notes: [] }]).split('\n').slice(-2)[0]],
    ['that of SO<sub>4</sub><sup>2−</sup>, <i>J</i> and [Na<sup>+</sup>] &amp; 2', 'that of $\\mathrm{SO_{4}^{2-}}$, $J$ and $[\\mathrm{Na^{+}}]$ \\& 2']);

  /* what several have in common is said once; what each has of its own, of each */
  const three = '<SPECIES>\nA 1 D=1e-9 R=2 left=1\nB 2 D=2e-9 R=2 left=0.5\nC 0 D=1e-9 R=2 left=0\n';
  const of3 = partsOf(column('CONC_UNIT = mol/L\nLEFT = robin', three));
  check('species that nothing makes or uses have one row, of any of them', [of3('species').rows.map((r) => [r.species, wholeOf(r.eqs[0])]), text(E.html(of3('species'))).includes('A, B and C'), /for \} i = \\mathrm\{A\},\\ \\mathrm\{B\},\\ \\mathrm\{C\}/.test(E.latex([of3('species')]))],
    [[[['A', 'B', 'C'], 'Ri∂[i]∂t=−∂Ji∂x']], true, true]);
  check('an R that is the same of them all stands beside the equations, and a D that is another one of each in the table, with what c is counted in',
    [of3('moves').table.head, of3('moves').rows[0].where.map((w) => text(E.math(w.left)))], [['Species', 'D (m²/s)', 'c at the left end (mol/L)'], ['v', 'Ri']]);
  const plain = partsOf(column('LEFT = neumann\nRIGHT = free', '<SPECIES>\nA 1 D=1e-9\nB 1 D=1e-9\n'));
  check('where nothing is of each there is no table, and an R of one is not spoken of', [plain('moves').table === undefined, plain('moves').rows[0].where.map((w) => text(E.math(w.left))), /\*R\*/.test(plain('species').says.join(' '))], [true, ['v', 'Di'], false]);
  const still = partsOf(column('PECLET = 10\nLEFT = neumann\nRIGHT = free', '<SPECIES>\nA 1 D=0\nB 1 D=0\n'));
  check('with a D of nought for all it is the flow that spreads them, and no D is written', [wholeOf(still('moves').rows[0].eqs[0]), /what the water carries and what the uneven flow spreads\./.test(still('moves').says[0])], ['Ji=v[i]−vLPe∂[i]∂x', true]);
  const goes = partsOf(batch('EVAPORATION = 0.03\nTIME_UNIT = day', '<SPECIES>\nNa+ 0.01\nK+ 0.01\nCl- 0.01 R=2\nBr- 0.02 R=3\nX 0.3 fixed\n'))('species');
  check('in a batch each R stands beside its own species, and it is said what the water that goes does', [goes.rows.map((r) => [r.species, r.where.length]), goes.says[0]],
    [[[['Na+', 'K+'], 0], ['Cl-', 1], ['Br-', 1]], 'What a species gains less what it loses: what it rises by as the water goes, 0.03 of what there was at the start each day.']);
  const comes = partsOf(batch('EVAPORATION = -0.03', '<SPECIES>\nNa+ 0.01\n'))('species');
  check('water that is added thins it out', [wholeOf(comes.rows[0].eqs[0]), /falls by as water is added, 0\.03 of what there was at the start each second/.test(comes.says[0])], ['d[Na+]dt=−0.031+0.03t[Na+]', true]);
  check('the parts come in the order they lean on each other', [plumeParts.map((p) => p.key), partsOf(column('LEFT = robin', `${three}<REACTIONS>\nA => C, k = 1\n`))('rates') && E.of(column('LEFT = robin', `${three}<REACTIONS>\nA => C, k = 1\n`), M.compile(column('LEFT = robin', `${three}<REACTIONS>\nA => C, k = 1\n`))).map((p) => p.key)],
    [['rates', 'balance', 'totals', 'species', 'activity', 'moves', 'ends'], ['rates', 'species', 'moves', 'ends']]);

  const sum = partsOf(`${batch('', '<SPECIES>\n')}${Array.from({ length: 20 }, (_, k) => `S${k} 1`).join('\n')}\n`)('species');
  check('many that stay as they are are counted, and few are named', [sum.says, partsOf(batch('', '<SPECIES>\nA 1\nB 1 fixed\n'))('species').says],
    [['20 species stay as they start: nothing changes them.'], ['[B] is held as it is given.', '[A] stays as it starts: nothing changes it.']]);
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) { console.log(`FAILED:\n  ${failures.join('\n  ')}`); process.exitCode = 1; }

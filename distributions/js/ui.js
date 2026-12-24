/* ==========================================================================
   distributions.html: THE PAGE

   The state (state.js) is a list of distributions as the user typed them
   (strings, so that a half-typed number stays as typed), the selected one,
   and the settings of each tab; it is kept in this browser's storage.
   Everything shown is worked out from it: each distribution's spec
   (dist.js), from the spec the evaluated distribution, from those the list,
   the editor, the charts and the tables. After every change the state is
   shown to the history (history.js), which makes a step of what differs.

   Five kinds of distribution share one list:
     family      a parametric family in one of its parameterisations
     empirical   made from data (interpolated, kernel density, histogram, ECDF)
     table       a cumulative or probability table typed in
     mix         a mixture of other distributions, by letter and weight
     mc          a Monte Carlo expression of other distributions, by letter

   A Monte Carlo distribution's draws are made in the page's worker and kept
   with a signature of everything they depend on, so they are redrawn only
   when one of their distributions changes. The fits run in the same worker;
   the samples that say how sure a fit is have one to themselves, as they can
   take minutes.

   On a phone the column on the left is a tab of its own, the first.
   ========================================================================== */

import { FAMILIES, familyById, GROUPS, parameterisationsOf, KNOWN, fixedKeys } from './families.js';
import { MAX_DISTS, KINDS, letterOf, valuesFor, blankDist, initialState, exampleDists, readState } from './state.js';
import { makeHistory } from './history.js';
import { makeDistribution } from './dist.js';
import { DOMAINS, PROPERTIES, propertyById } from './kit.js';
import { solveKnown, matchFamily, KNOWN_TIME_MS } from './solve.js';
import { EMPIRICAL_METHODS, BIN_RULES, BANDWIDTH_RULES } from './empirical.js';
import { parseExpression } from './expr.js';
import { MC_MAX } from './mc.js';
import { SCHEMES, SCHEME_SHORT, LETTERS } from './sampling.js';
import { pairsTouching, groupsOf } from './correlate.js';
import { probBetween } from './calcmath.js';
import { runJobHere } from './jobs.js';
import { specKey } from './signature.js';
import { setupSample } from './samplepanel.js';
import { fmt, fmtField, fmtStat, parseNum, parseNumberList, parsePairs, looksDecimalComma, csvText, download } from './format.js';
import { figure, plot, theme, slotStyle, colourKey, curveRows, describeParams, fillBins, syncBinsField } from './chart.js';
import { sketch } from './sketch.js';
import { renderStatsTable, statsCsvRows } from './statstable.js';
import { setupFit } from './fitpanel.js';
import { setupCalc } from './calcpanel.js';
import { setupHelp } from './help.js';
import { setupFile } from './filemenu.js';
import { setupCode } from './codepanel.js';
import { setupPicker } from './picker.js';
import { setupPictures } from './pictures.js';
import { setupMenus } from './menus.js';
import { setupKeys } from './keys.js';
import { el, copyText } from './dom.js';
import { infoTopics } from './info.js';

/* ---- constants ------------------------------------------------------------------- */

const STORAGE_KEY = 'kvot-distributions';
const SHOW_DATA_MAX = 5000;

const $ = (id) => document.getElementById(id);

/* ---- the state --------------------------------------------------------------------- */

let state = initialState();
state.dists = exampleDists();

/** A new distribution in the first free slot, or null when every slot is taken. */
const newDist = (kind, family) => blankDist(state.dists, kind, family);

function load() {
  let next = null;
  try { next = readState(JSON.parse(localStorage.getItem(STORAGE_KEY))); } catch (e) { next = null; }
  if (!next) return false;
  state = next;
  return true;
}

let saveTimer = null;
let storageWarned = false;
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 500);
}
function save() {
  const text = JSON.stringify(state);
  try {
    localStorage.setItem(STORAGE_KEY, text);
  } catch (e) {
    /* too much for the browser's storage: keep everything but the largest data */
    try {
      const slim = JSON.parse(text);
      for (const d of slim.dists) if (d.data && d.data.length > 20000) { d.data = null; d.dataLabel = ''; }
      if (slim.fit && slim.fit.text && slim.fit.text.length > 200000) slim.fit.text = '';
      localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
      if (!storageWarned) status('The largest data sets are too big for this browser’s storage and will not be there on your next visit.', 'error');
      storageWarned = true;
    } catch (e2) {
      if (!storageWarned) status('This browser does not let the page keep its distributions between visits.', 'error');
      storageWarned = true;
    }
  }
}

/* ---- names ----------------------------------------------------------------------------- */

const activeDist = () => state.dists.find((d) => d.id === state.active) || null;
const distById = (id) => state.dists.find((d) => d.id === id) || null;
const distByLetter = (letter) => state.dists.find((d) => letterOf(d) === letter) || null;
const isLetter = (name) => name.length === 1 && LETTERS.includes(name);
/* Two numbers the same to nine figures: what was typed is kept while it still gives what is there. */
const closeTo = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b), 1e-300);

function kindLabel(d) {
  if (d.kind === 'empirical') return `Empirical (${(EMPIRICAL_METHODS.find((m) => m[0] === d.emp.method) || ['', 'interpolated'])[1].split(' (')[0].toLowerCase()})`;
  if (d.kind === 'table') return d.table.mode === 'pmf' ? 'Probability table' : 'Cumulative table';
  if (d.kind === 'mix') { const l = mixLetters(d); return l.length ? `Mixture of ${l.length > 1 ? `${l.slice(0, -1).join(', ')} and ` : ''}${l[l.length - 1]}` : 'Mixture'; }
  if (d.kind === 'mc') return d.mc.expr ? `Monte Carlo: ${d.mc.expr}` : 'Monte Carlo';
  const fam = familyById(d.family);
  return fam ? fam.label : 'Distribution';
}

/** The name shown: what the user typed, or the family. */
function distName(d) { return (d.name || '').trim() || kindLabel(d); }
const fullName = (d) => `${letterOf(d)}: ${distName(d)}`;

/* ---- what a distribution is made of --------------------------------------------------------- */

/* The letters a mixture has a weight for that is not zero. */
function mixLetters(d) {
  return Object.keys(d.mix.weights).filter((l) => String(d.mix.weights[l]).trim() !== '' && parseNum(d.mix.weights[l]) !== 0).sort();
}

/** The letters of the distributions another is made of: none, for most kinds. */
function lettersOf(d) {
  if (d.kind === 'mix') return mixLetters(d);
  if (d.kind !== 'mc') return [];
  try { return parseExpression(String(d.mc.expr || ''), isLetter).variables; } catch (e) { return []; }
}

/** Whether a distribution is made of another, directly or through others. */
function madeOf(d, other, seen = new Set()) {
  if (seen.has(d.id)) return false;
  seen.add(d.id);
  return lettersOf(d).some((l) => { const x = distByLetter(l); return !!x && (x.id === other.id || madeOf(x, other, seen)); });
}

/** The current canonical parameters of a family distribution, if it resolves. */
function currentParams(d) {
  const r = derived.get(d.id);
  return r && r.D && r.D.params ? r.D.params : null;
}

/* ---- building a distribution from what was typed ----------------------------------------------- */

const knownCache = new Map();

/** The shift typed for a distribution: 0 for none, NaN for one that is not a number. */
function typedShift(d) {
  const t = String(d.shift ?? '').trim();
  return t === '' ? 0 : parseNum(t);
}

/** The same, 0 for a bad one too. */
function shiftOf(d) {
  const v = typedShift(d);
  return Number.isFinite(v) ? v : 0;
}

/* A known-value row as numbers, or which of its fields is wrong. */
function readKnownRow(r) {
  const value = parseNum(r.value);
  if (!Number.isFinite(value)) return { bad: 'value' };
  if (r.prop !== 'q') return { row: { prop: r.prop, value } };
  const p = parseNum(r.p);
  return p > 0 && p < 100 ? { row: { prop: 'q', p, value } } : { bad: 'p' };
}

/* A known-value row's property of D: a percentile (p in per cent), or one of its statistics. */
function statOf(D, prop, p) {
  if (prop === 'q') return p > 0 && p < 100 ? D.quantile(p / 100) : NaN;
  const st = D.stats();
  return { mean: st.mean, median: st.median, mode: st.mode, sd: st.sd, var: st.variance, cv: st.cv, gm: st.gm, gsd: st.gsd }[prop];
}

function solveKnownCached(fam, rows, fixed, start, shift = 0) {
  const key = JSON.stringify([fam.id, rows, fixed, shift]);
  if (knownCache.has(key)) {
    const hit = knownCache.get(key);
    if (hit.error) { const e = new Error(hit.error); e.closest = hit.closest; e.closestValues = hit.closestValues; throw e; }
    return hit.params;
  }
  try {
    const params = solveKnown(fam, rows, { ...fam.defaults, ...(start || {}), ...fixed }, shift, { timeMs: KNOWN_TIME_MS });
    knownCache.set(key, { params });
    if (knownCache.size > 200) knownCache.delete(knownCache.keys().next().value);
    return params;
  } catch (e) {
    knownCache.set(key, { error: e.message, closest: e.closest, closestValues: e.closestValues });
    throw e;
  }
}

/** The bounds of a truncation, or null for none: values, or percentiles as probabilities. */
function truncOf(d, fieldErrors) {
  const byP = d.trunc.by === 'percentile';
  const read = (key) => {
    const t = String(d.trunc[key] ?? '').trim();
    if (t === '') return null;
    const v = parseNum(t);
    if (!Number.isFinite(v)) fieldErrors[`trunc.${key}`] = 'not a number';
    else if (byP && !(v >= 0 && v <= 100)) fieldErrors[`trunc.${key}`] = 'not a percentile';
    return v;
  };
  const lo = read('lo');
  const hi = read('hi');
  if (lo === null && hi === null) return null;
  const ok = (v) => Number.isFinite(v);
  if (byP) return { by: 'p', lo: ok(lo) ? lo / 100 : null, hi: ok(hi) ? hi / 100 : null };
  return { lo: ok(lo) ? lo : null, hi: ok(hi) ? hi : null };
}

/* What the bounds were cut at, read back as the other kind: a value as the
   percentile of the distribution before truncation whose value it is, a
   percentile as its value. Empty where there is no bound or nothing to read. */
function convertTrunc(d, by) {
  const r = derived.get(d.id) || {};
  const D = r.D;
  let base = null;
  try { base = r.spec ? makeDistribution({ ...r.spec, trunc: null }) : null; } catch (e) { base = null; }
  if (!D || !D.truncated || !base) return { lo: '', hi: '' };
  const { lo, hi } = D.truncated;
  if (by === 'percentile') {
    const pct = (x, none) => {
      if (!Number.isFinite(x)) return '';
      const p = 100 * base.cdf(x);
      return p > 0 && p < 100 && p !== none ? fmtField(p) : '';
    };
    return { lo: pct(lo, 0), hi: pct(hi, 100) };
  }
  return { lo: Number.isFinite(lo) ? fmtField(lo) : '', hi: Number.isFinite(hi) ? fmtField(hi) : '' };
}

/**
 * The spec of a distribution, with the fields that are wrong and why.
 * @returns {{spec: ?Object, error: string, fieldErrors: Object, note: string, pending?: boolean}}
 */
function buildSpec(d, specs) {
  const fieldErrors = {};
  const fail = (error) => ({ spec: null, error, fieldErrors, note: '' });
  const shift = typedShift(d);
  if (!Number.isFinite(shift)) { fieldErrors.shift = 'not a number'; return fail('The shift is not a number.'); }
  const done = (spec, note = '') => ({ spec: shift ? { ...spec, shift } : spec, error: '', fieldErrors, note });
  const trunc = truncOf(d, fieldErrors);
  if (Object.values(fieldErrors).includes('not a number')) return fail('A bound of the truncation is not a number.');
  if (Object.keys(fieldErrors).length) return fail('A percentile of the truncation must be between 0 and 100.');

  if (d.kind === 'empirical') {
    const data = d.data || [];
    if (data.length < 2) return fail('Paste at least two values into the data box.');
    const spec = { family: 'empirical', method: d.emp.method, data, trunc };
    if (d.emp.method === 'kde') {
      if (d.emp.bw === 'given') {
        const h = parseNum(d.emp.bwValue);
        if (!(h > 0)) { fieldErrors['emp.bwValue'] = 'must be above 0'; return fail('Give a bandwidth above zero.'); }
        spec.bw = h;
      } else spec.bw = d.emp.bw;
      spec.log = !!d.emp.log;
    }
    if (d.emp.method === 'histogram') {
      if (d.emp.bins === 'count') {
        const k = parseNum(d.emp.binCount);
        if (!(Number.isInteger(k) && k >= 1 && k <= 10000)) { fieldErrors['emp.binCount'] = 'a whole number from 1 to 10000'; return fail('Give a number of bins from 1 to 10,000.'); }
        spec.bins = k;
      } else spec.bins = d.emp.bins;
    }
    return done(spec);
  }

  if (d.kind === 'table') {
    const { rows, bad } = parsePairs(d.table.text, d.table.comma);
    const commas = !d.table.comma && looksDecimalComma(d.table.text) ? ' Its commas look like decimal marks: tick decimal comma.' : '';
    if (!rows.length) return fail(`Type the table, one pair of numbers per line.${commas}`);
    return done({ family: 'table', mode: d.table.mode, rows, trunc }, bad ? `${bad} line${bad > 1 ? 's' : ''} without exactly two numbers ${bad > 1 ? 'are' : 'is'} left out.${commas}` : commas.trim());
  }

  if (d.kind === 'mix') {
    if (d._cycle) return fail('The mixture is a part of itself, through another distribution.');
    const parts = [];
    for (const letter of LETTERS) {
      const typed = String(d.mix.weights[letter] ?? '').trim();
      if (typed === '') continue;
      const bad = (why, words) => { fieldErrors[`mix.weights.${letter}`] = why; return fail(words); };
      const w = parseNum(typed);
      if (!Number.isFinite(w)) return bad('not a number', `The weight of ${letter} is not a number.`);
      if (w < 0) return bad('below zero', `The weight of ${letter} is below zero.`);
      if (w === 0) continue;
      const part = distByLetter(letter);
      if (!part) return bad('removed', `There is no distribution ${letter} any more: empty its weight, or bring it back with Undo.`);
      const got = specs.get(part.id);
      if (got && got.pending) return { spec: null, error: '', fieldErrors, note: '', pending: true };
      if (!got || !got.spec) return fail(`${letter} has an error; it cannot be a part of the mixture.`);
      parts.push({ w, letter, spec: got.spec });
    }
    if (!parts.length) return fail('Give a weight to at least one distribution.');
    return done({ family: 'mixture', parts, trunc });
  }

  if (d.kind === 'mc') {
    if (d._cycle) return fail('The expression uses this distribution itself, through another Monte Carlo distribution.');
    const run = mcRuns.get(d.id);
    const want = mcSignature(d, specs);
    if (want.error) return fail(want.error);
    if (!run || run.sig !== want.sig) { requestMc(d, want); return { spec: null, error: '', fieldErrors, note: '', pending: true }; }
    if (run.status === 'running') return { spec: null, error: '', fieldErrors, note: '', pending: true };
    if (run.status === 'error') return fail(run.error);
    if (run.values.length < 2) return fail('Fewer than two draws gave a finite number.');
    const note = run.dropped ? `${run.dropped.toLocaleString('en')} of the ${Number(d.mc.n).toLocaleString('en')} draws gave no finite number and are left out.` : '';
    return done({ family: 'empirical', method: d.mc.method, data: run.values, trunc }, note);
  }

  /* a family */
  const fam = familyById(d.family);
  if (!fam) return fail('Unknown family.');
  const pars = parameterisationsOf(fam);
  const par = pars.find((p) => p.id === d.param) || pars[0];
  if (par.id === KNOWN) {
    const fixed = {};
    const store = d.values[KNOWN] || {};
    for (const key of fixedKeys(fam)) {
      const def = fam.params.find((p) => p.key === key);
      const v = parseNum(store[key] ?? '');
      const why = !Number.isFinite(v) ? 'is missing' : (DOMAINS[def.domain] || DOMAINS.real).check(v);
      if (why) { fieldErrors[`values.${KNOWN}.${key}`] = why; return fail(`${def.label} ${why}.`); }
      fixed[key] = v;
    }
    const rows = [];
    for (let i = 0; i < d.known.length; i++) {
      const got = readKnownRow(d.known[i]);
      if (got.bad === 'value') { fieldErrors[`known.${i}.value`] = 'missing'; return fail('Give every value.'); }
      if (got.bad === 'p') { fieldErrors[`known.${i}.p`] = 'between 0 and 100'; return fail('A percentile must be between 0 and 100.'); }
      rows.push(got.row);
    }
    let params;
    try {
      params = solveKnownCached(fam, rows, fixed, d._lastParams, shift);
    } catch (e) {
      let msg = e.message;
      if (e.closest) {
        /* its values as the search found them: worked out again here, at
           extreme parameters, they could take minutes */
        try {
          const D = makeDistribution({ family: fam.id, params: e.closest, shift });
          const has = e.closestValues ? `, has ${rows.map((r, i) => describeRow(r, e.closestValues[i])).join(', ')}` : '';
          msg += ` The nearest, ${describeParams(D)}${has}.`;
        } catch (e2) { /* no nearest to show */ }
      }
      return fail(msg);
    }
    return done({ family: fam.id, params, trunc });
  }
  const values = {};
  const store = d.values[par.id] || {};
  for (const f of par.fields) {
    const v = parseNum(store[f.key] ?? '');
    if (!Number.isFinite(v)) { fieldErrors[`values.${par.id}.${f.key}`] = 'missing'; return fail(`${f.label} is missing.`); }
    const why = (DOMAINS[f.domain] || DOMAINS.real).check(v);
    if (why) { fieldErrors[`values.${par.id}.${f.key}`] = why; return fail(`${f.label} ${why}.`); }
    values[f.key] = v;
  }
  let params;
  try { params = par.to(values); } catch (e) { return fail(e.message); }
  return done({ family: fam.id, params: { ...fam.defaults, ...params }, trunc });
}

function describeRow(row, value) {
  const label = row.prop === 'q' ? `P${+row.p}` : (propertyById(row.prop) || { label: row.prop }).label.toLowerCase();
  return `${label} ${fmt(value, 5)}`;
}

/* ---- Monte Carlo runs ------------------------------------------------------------------------- */

const mcRuns = new Map();   // id -> { sig, status, values, dropped, inputs, error }

/** What a Monte Carlo distribution's draws depend on, or why it cannot be drawn. */
function mcSignature(d, specs) {
  const expr = String(d.mc.expr || '').trim();
  if (!expr) return { error: 'Type an expression of the distributions’ letters, such as A * B.' };
  const n = parseNum(d.mc.n);
  if (!(Number.isInteger(n) && n >= 2 && n <= MC_MAX)) return { error: `The number of draws must be a whole number from 2 to ${MC_MAX.toLocaleString('en')}.` };
  const seed = parseNum(d.mc.seed);
  if (!Number.isInteger(seed)) return { error: 'The seed must be a whole number.' };
  let vars;
  try {
    vars = parseExpression(expr, (name) => !!distByLetter(name)).variables;
  } catch (e) { return { error: e.message }; }
  if (!vars.length) return { error: 'The expression names no distribution.' };
  const deps = {};
  for (const letter of vars) {
    const dep = distByLetter(letter);
    if (dep.id === d.id) return { error: 'The expression uses this distribution itself.' };
    const s = specs.get(dep.id);
    if (!s || !s.spec) return { error: s && s.pending ? 'Waiting for the distributions it uses.' : `${letter} has an error; it cannot be drawn.` };
    deps[letter] = s.spec;
  }
  const scheme = d.mc.scheme;
  /* the rank correlations that bear on its letters */
  const pairs = pairsTouching(samplePanel ? samplePanel.pairs() : [], vars);
  const sig = JSON.stringify([expr, n, seed, scheme, pairs]) + Object.keys(deps).sort().map((k) => `|${k}:${specKey(deps[k])}`).join('');
  return { sig, deps, expr, n, seed, scheme, pairs };
}

let workerBroken = false;
let jobId = 0;

/* A worker, made when the first job comes, and what it has been given. */
function makeCrew() {
  let worker = null;
  const jobs = new Map();
  function get() {
    if (workerBroken) return null;
    if (worker) return worker;
    try {
      worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (ev) => {
        const m = ev.data;
        const job = jobs.get(m.id);
        if (!job) return;
        if (m.type === 'progress') { if (job.progress) job.progress(m.done, m.total, m.label); return; }
        jobs.delete(m.id);
        if (m.type === 'error') job.reject(new Error(m.message));
        else job.resolve(m.result);
      };
      worker.onerror = () => {
        workerBroken = true;
        for (const [, job] of jobs) job.reject(new Error('worker failed'));
        jobs.clear();
        worker = null;
      };
    } catch (e) {
      workerBroken = true;
      worker = null;
    }
    return worker;
  }
  return {
    /** A job in the worker, or in the page when there is no worker. */
    run(type, payload, progress) {
      const w = get();
      if (!w) return Promise.resolve().then(() => runJobHere(type, payload, progress));
      return new Promise((resolve, reject) => {
        const id = ++jobId;
        jobs.set(id, { resolve, reject, progress });
        w.postMessage({ id, type, payload });
      }).catch((e) => {
        if (e.message === 'worker failed') return runJobHere(type, payload, progress);
        throw e;
      });
    },
    /** Stop everything it has been given. */
    stop() {
      if (worker) { worker.terminate(); worker = null; }
      for (const [, job] of jobs) job.reject(new Error('stopped'));
      jobs.clear();
    },
  };
}

/* One worker for the fits and the draws, one after the other, and one of its
   own for the samples of "How sure a fit is", which can take minutes, and for
   the comparisons, of which only the last is wanted: nothing else waits for
   those or is stopped with them. */
const crews = { most: makeCrew(), bootstrap: makeCrew(), compare: makeCrew() };
const crewOf = (type) => crews[type] || crews.most;
const runJob = (type, payload, progress) => crewOf(type).run(type, payload, progress);

/** Stop every job in the worker (a fit the user stopped), or the one of a kind that has a worker to itself. */
const stopJobs = (type) => crewOf(type).stop();

function requestMc(d, want) {
  mcRuns.set(d.id, { sig: want.sig, status: 'running', values: null, dropped: 0, error: '' });
  const drawing = `Drawing ${fullName(d)}…`;
  status(drawing);
  /* what was said in the meantime of something else stays */
  const drawn = () => { if ($('dsStatus').textContent === drawing) status(''); };
  runJob('mc', { specs: want.deps, expr: want.expr, n: want.n, seed: want.seed, scheme: want.scheme, pairs: want.pairs }).then((res) => {
    const run = mcRuns.get(d.id);
    if (!run || run.sig !== want.sig) return;
    mcRuns.set(d.id, { sig: want.sig, status: 'done', values: Array.from(res.values), dropped: res.dropped, inputs: res.inputs, pairs: want.pairs, error: '' });
    drawn();
    refresh();
  }).catch((e) => {
    const run = mcRuns.get(d.id);
    if (!run || run.sig !== want.sig) return;
    /* stopped with the fits it shared the worker with: drawn again */
    if (e.message === 'stopped') { mcRuns.delete(d.id); setTimeout(() => refresh(), 0); return; }
    mcRuns.set(d.id, { sig: want.sig, status: 'error', values: null, dropped: 0, error: e.message });
    drawn();
    refresh();
  });
}

/* ---- evaluating everything ---------------------------------------------------------------------- */

const derived = new Map();   // id -> { spec, D, error, note, fieldErrors, pending }

/* Those made of others after the ones they are made of. */
function evaluationOrder() {
  const order = [];
  const placed = new Set();
  const place = (d) => { order.push(d); placed.add(d.id); };
  for (const d of state.dists) if (d.kind !== 'mc' && d.kind !== 'mix') place(d);
  const left = () => state.dists.filter((d) => !placed.has(d.id));
  for (let grew = true; grew;) {
    grew = false;
    for (const d of left()) {
      if (lettersOf(d).every((l) => { const x = distByLetter(l); return !x || placed.has(x.id) || x.id === d.id; })) { place(d); grew = true; }
    }
  }
  const round = left();
  for (const d of state.dists) d._cycle = round.includes(d);
  return [...order, ...round];
}

function recompute() {
  const specs = new Map();
  for (const d of evaluationOrder()) {
    const r = buildSpec(d, specs);
    if (r.spec) {
      try {
        r.D = makeDistribution(r.spec);
        if (r.D.note) r.note = r.note ? `${r.note} ${r.D.note}` : r.D.note;
        if (r.D.params) d._lastParams = r.D.params;
      } catch (e) {
        r.error = e.message;
        r.D = null;
        r.spec = null;
      }
    }
    specs.set(d.id, r);
    derived.set(d.id, r);
  }
  for (const id of [...derived.keys()]) if (!distById(id)) derived.delete(id);
  for (const id of [...mcRuns.keys()]) if (!distById(id)) mcRuns.delete(id);
}

/* Data sorted once per data set: an edit makes a new array, and nothing sorts or writes these in place. */
const sortedData = new WeakMap();
function sortedOf(data) {
  let s = sortedData.get(data);
  if (!s) { s = Float64Array.from(data).sort(); sortedData.set(data, s); }
  return s;
}

/** Every distribution as the charts and tables take it. */
export function items() {
  return state.dists.map((d) => {
    const r = derived.get(d.id) || {};
    const data = d.data && (d.kind === 'empirical' || (d.kind === 'family' && d.data.length)) ? sortedOf(d.data) : null;
    const sample = samplePanel ? samplePanel.sortedSample(d.id, letterOf(d)) : null;
    return { key: d.id, dist: d, name: fullName(d), kind: kindLabel(d), letter: letterOf(d), slot: d.slot, D: r.D || null, error: r.error || '', pending: !!r.pending, visible: d.visible, data, sample };
  });
}

/* ---- the status line ---------------------------------------------------------------------------- */

let statusTimer = null;
/** A line at the foot of the column; `then` is a button after it, { label, action }. */
function status(text, tone = '', then = null) {
  const line = $('dsStatus');
  if (!line) return;
  line.textContent = text || '';
  if (text && then) line.append(' ', el('button', { type: 'button', class: 'ds-link', 'data-on-click': then.action, text: then.label }));
  line.classList.toggle('error', tone === 'error');
  clearTimeout(statusTimer);
  const shown = line.textContent;
  if (text) statusTimer = setTimeout(() => { if (line.textContent === shown) line.textContent = ''; }, then ? 15000 : 9000);
}

/* ---- the list ------------------------------------------------------------------------------------ */

function renderList() {
  const list = $('dsList');
  const th = theme();
  list.replaceChildren();
  for (const d of state.dists) {
    const r = derived.get(d.id) || {};
    const { colour, dash } = slotStyle(d.slot, th);
    const li = document.createElement('li');
    li.className = 'ds-item' + (d.id === state.active ? ' active' : '') + (d.visible ? '' : ' hidden-in-chart') + (r.error ? ' invalid' : '');
    li.style.setProperty('--ds-colour', colour);
    li.dataset.id = d.id;
    const sw = document.createElement('button');
    sw.type = 'button';
    sw.className = 'ds-swatch' + (dash === 'dash' ? ' dashed' : '');
    sw.dataset.id = d.id;
    sw.dataset.onClick = 'ds:toggleVisible';
    const what = d.visible ? `Hide ${fullName(d)} in the charts` : `Show ${fullName(d)} in the charts`;
    sw.title = what;
    sw.setAttribute('aria-label', what);
    sw.setAttribute('aria-pressed', String(d.visible));
    const main = document.createElement('button');
    main.type = 'button';
    main.className = 'ds-item-main';
    main.dataset.id = d.id;
    main.dataset.onClick = 'ds:select';
    main.setAttribute('aria-current', d.id === state.active ? 'true' : 'false');
    const nm = document.createElement('span');
    nm.className = 'ds-item-name';
    const letter = document.createElement('span');
    letter.className = 'ds-letter';
    letter.textContent = letterOf(d);
    nm.append(letter, document.createTextNode(distName(d)));
    const desc = document.createElement('span');
    desc.className = 'ds-item-desc' + (r.error ? ' error' : '');
    desc.textContent = r.error ? r.error : r.pending ? 'drawing…' : describeItem(d, r);
    main.append(nm, desc);
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'ds-remove';
    rm.textContent = '×';
    rm.dataset.id = d.id;
    rm.dataset.onClick = 'ds:remove';
    rm.title = `Remove ${fullName(d)}`;
    rm.setAttribute('aria-label', `Remove ${fullName(d)}`);
    li.append(sw, main, rm);
    list.append(li);
  }
  $('dsCount').textContent = `${state.dists.length} of ${MAX_DISTS}`;
  $('dsAdd').disabled = state.dists.length >= MAX_DISTS;
  $('dsDuplicate').disabled = state.dists.length >= MAX_DISTS || !activeDist();
  for (const [id, can, label, word] of [['dsUndo', steps.canUndo(), steps.undoLabel(), 'Undo'], ['dsRedo', steps.canRedo(), steps.redoLabel(), 'Redo']]) {
    $(id).disabled = !can;
    $(id).setAttribute('aria-label', can ? `${word}: ${label}` : word);
  }
}

function describeItem(d, r) {
  if (!r.D) return '';
  const tr = r.D.truncated ? ` on [${fmt(r.D.truncated.lo, 4)}, ${fmt(r.D.truncated.hi, 4)}]` : '';
  if (d.kind === 'family') {
    const fam = familyById(d.family);
    const label = (d.name || '').trim() ? `${fam.label}: ` : '';
    return label + describeParams(r.D) + tr;
  }
  const st = r.D.stats();
  if (d.kind === 'mix') return `${sharesOf(r.spec).map(([l, share]) => `${fmt(100 * share, 3)} % ${l}`).join(', ')}; mean ${fmt(st.mean, 4)}, SD ${fmt(st.sd, 4)}${tr}`;
  const moved = r.D.shift ? `, shifted by ${fmt(r.D.shift, 4)}` : '';
  if (d.kind === 'empirical' || d.kind === 'mc') return `n = ${(d.kind === 'mc' ? (mcRuns.get(d.id)?.values?.length ?? 0) : d.data.length).toLocaleString('en')}, mean ${fmt(st.mean, 4)}, SD ${fmt(st.sd, 4)}${moved}${tr}`;
  return `mean ${fmt(st.mean, 4)}, SD ${fmt(st.sd, 4)}${moved}${tr}`;
}

/* The share of each part of a mixture's spec: its weight over the sum of them. */
function sharesOf(spec) {
  const sum = spec.parts.reduce((a, p) => a + p.w, 0);
  return spec.parts.map((p) => [p.letter, p.w / sum]);
}

/* ---- the editor ------------------------------------------------------------------------------------ */

/* A labelled row of the editor with an (i) on its label line. */
function row(label, infoKey, control, forId) {
  const line = el('div', { class: 'kvot-info-line' }, el('label', { for: forId, text: label }));
  if (infoKey) line.append(KvotInfo.slot(infoKey));
  return el('div', { class: 'ds-row' }, line, control);
}

function kindSelect(d) {
  const sel = el('select', { id: 'dsFamily', 'data-on-change': 'ds:setFamily' });
  for (const [g, glabel] of GROUPS) {
    const og = el('optgroup', { label: glabel });
    for (const f of FAMILIES.filter((x) => x.group === g)) og.append(el('option', { value: f.id, text: f.label }));
    sel.append(og);
  }
  const og = el('optgroup', { label: 'No family' });
  for (const [k, label] of KINDS) og.append(el('option', { value: `kind:${k}`, text: label }));
  sel.append(og);
  sel.value = d.kind === 'family' ? d.family : `kind:${d.kind}`;
  return sel;
}

function inputField(path, value, label, extra = {}) {
  const input = el('input', { type: 'text', inputmode: extra.inputmode || 'decimal', class: 'num', 'data-path': path, 'data-on-input': 'ds:edit', value: value ?? '', 'aria-label': label, placeholder: extra.placeholder || '', spellcheck: 'false', autocomplete: 'off' });
  return input;
}

function renderEditor() {
  const box = $('dsEditor');
  const d = activeDist();
  box.replaceChildren();
  $('dsEditorTitle').textContent = d ? fullName(d) : 'Distribution';
  if (!d) {
    box.append(el('p', { class: 'ds-hint', text: 'No distribution. Add one with + Add.' }));
    return;
  }
  box.append(row('Name', 'set:name', el('input', { type: 'text', id: 'dsName', 'data-path': 'name', 'data-on-input': 'ds:edit', value: d.name, placeholder: kindLabel(d), maxlength: '60', autocomplete: 'off' }), 'dsName'));
  box.append(row('Family', 'set:family', el('div', { class: 'ds-withbtn' }, kindSelect(d), el('button', { type: 'button', class: 'ds-btn small secondary', 'data-on-click': 'ds:pick', 'aria-label': 'Browse the families by their shapes', text: 'Browse…' })), 'dsFamily'));
  if (d.kind === 'family') renderFamilyEditor(box, d);
  else if (d.kind === 'empirical') renderEmpiricalEditor(box, d);
  else if (d.kind === 'table') renderTableEditor(box, d);
  else if (d.kind === 'mix') renderMixEditor(box, d);
  else renderMcEditor(box, d);
  box.append(el('p', { class: 'ds-msg error', id: 'dsEditorError', hidden: true }));
  box.append(el('p', { class: 'ds-msg note', id: 'dsEditorNote', hidden: true }));
  box.append(el('dl', { class: 'ds-facts', id: 'dsEditorFacts' }));
  /* shift */
  const sh = el('details', { class: 'ds-sub', id: 'dsShiftBox' });
  if (String(d.shift ?? '').trim() !== '') sh.open = true;
  sh.append(el('summary', { class: 'ds-sub-title', style: 'cursor: pointer' }, 'Shift'));
  if (d.kind === 'family' && d.fitInfo) box.append(el('p', { class: 'ds-hint', id: 'dsFitInfo' }));
  const wholeOnly = d.kind === 'family' && (familyById(d.family) || {}).kind === 'discrete';
  sh.append(el('div', { class: 'ds-fields' },
    el('label', { class: 'ds-field' }, el('span', { text: 'Added to every value' }), inputField('shift', d.shift, 'Shift: a number added to every value', { placeholder: '0' }))));
  const shLine = el('div', { class: 'kvot-info-line' }, el('span', { class: 'ds-hint', text: wholeOnly ? 'X + shift: a whole number for counts. The spread and shape stay as they are; the bounds of a truncation are in shifted values.' : 'X + shift: the whole distribution moved along x, its spread and shape as they are. The bounds of a truncation are in shifted values.' }));
  shLine.append(KvotInfo.slot('set:shift'));
  sh.append(shLine);
  box.append(sh);
  /* truncation */
  const tr = el('details', { class: 'ds-sub', id: 'dsTruncBox' });
  if (String(d.trunc.lo).trim() !== '' || String(d.trunc.hi).trim() !== '') tr.open = true;
  const sum = el('summary', { class: 'ds-sub-title', style: 'cursor: pointer' }, 'Truncation');
  tr.append(sum);
  const byP = d.trunc.by === 'percentile';
  const radio = (value, text) => el('label', {}, el('input', { type: 'radio', name: 'dsTruncBy', value, checked: (d.trunc.by || 'value') === value, 'data-on-change': 'ds:truncBy' }), el('span', { text }));
  const by = el('div', { class: 'ds-inline ds-trunc-by' }, el('span', { text: 'Bounds as' }),
    el('span', { class: 'ds-seg', role: 'radiogroup', 'aria-label': 'Bounds of the truncation as' }, radio('value', 'values'), radio('percentile', 'percentiles')));
  const tf = el('div', { class: 'ds-fields' },
    el('label', { class: 'ds-field' }, el('span', { text: byP ? 'Lower percentile (%)' : 'Lower bound' }), inputField('trunc.lo', d.trunc.lo, byP ? 'Lower percentile of the truncation, in per cent' : 'Lower bound of the truncation', { placeholder: 'none' })),
    el('label', { class: 'ds-field' }, el('span', { text: byP ? 'Upper percentile (%)' : 'Upper bound' }), inputField('trunc.hi', d.trunc.hi, byP ? 'Upper percentile of the truncation, in per cent' : 'Upper bound of the truncation', { placeholder: 'none' })));
  tr.append(by);
  const line = el('div', { class: 'kvot-info-line' }, el('span', { class: 'ds-hint', id: 'dsTruncNote', text: '' }));
  line.append(KvotInfo.slot('set:trunc'));
  tr.append(tf, line);
  box.append(tr);
  if (d.kind === 'family' && d.data && d.data.length) {
    const att = el('div', { class: 'ds-sub' },
      el('div', { class: 'kvot-info-line' }, el('span', { class: 'ds-sub-title', text: 'Data' }), KvotInfo.slot('set:famData')),
      el('p', { class: 'ds-hint', text: `${d.dataLabel || 'Data'}: ${d.data.length.toLocaleString('en')} values, drawn behind the curves when Data is ticked in the chart.` }),
      el('div', { class: 'ds-inline' }, fitButton(), el('button', { type: 'button', class: 'ds-btn small secondary', 'data-on-click': 'ds:detachData', text: 'Remove the data' })));
    box.append(att);
  }
  KvotInfo.mount(box);
  updateEditorState();
}

function renderFamilyEditor(box, d) {
  const fam = familyById(d.family);
  box.append(el('p', { class: 'ds-hint', text: fam.blurb }));
  const pars = parameterisationsOf(fam);
  const par = pars.find((p) => p.id === d.param) || pars[0];
  const psel = el('select', { id: 'dsParam', 'data-on-change': 'ds:setParam' });
  for (const p of pars) psel.append(el('option', { value: p.id, text: p.label }));
  psel.value = par.id;
  box.append(row('Given by', 'set:param', psel, 'dsParam'));
  if (par.id === KNOWN) {
    const fixed = fixedKeys(fam);
    if (fixed.length) {
      const store = d.values[KNOWN] || {};
      const grid = el('div', { class: 'ds-fields' });
      for (const key of fixed) {
        const def = fam.params.find((p) => p.key === key);
        grid.append(el('label', { class: 'ds-field' }, el('span', { text: `${def.label} (kept)` }), inputField(`values.${KNOWN}.${key}`, store[key] ?? '', def.label)));
      }
      box.append(grid);
    }
    const kbox = el('div', { class: 'ds-known', id: 'dsKnown' });
    const usable = PROPERTIES.filter((p) => !p.positive || fam.support(fam.defaults)[0] >= 0);
    d.known.forEach((r, i) => {
      const sel = el('select', { 'data-path': `known.${i}.prop`, 'data-on-change': 'ds:editKnownProp', 'aria-label': `Property ${i + 1}` });
      for (const p of usable) sel.append(el('option', { value: p.id, text: p.label }));
      sel.value = r.prop;
      const pct = inputField(`known.${i}.p`, r.p, `Percentile ${i + 1}, in per cent`, { placeholder: '%' });
      pct.classList.add('pct');
      if (r.prop !== 'q') pct.hidden = true;
      const val = inputField(`known.${i}.value`, r.value, `Value ${i + 1}`);
      kbox.append(el('div', { class: 'ds-known-row' }, sel, pct, val));
    });
    box.append(kbox);
    box.append(el('p', { class: 'ds-hint', text: `Solved for ${fam.free.keys.map((k) => fam.params.find((p) => p.key === k).label).join(', ')}.` }));
    return;
  }
  const store = d.values[par.id] || {};
  const grid = el('div', { class: 'ds-fields' });
  for (const f of par.fields) {
    const note = DOMAINS[f.domain] && f.domain !== 'real' ? DOMAINS[f.domain].note : '';
    grid.append(el('label', { class: 'ds-field' }, el('span', {}, f.label, note ? el('small', { text: ` (${note})` }) : null), inputField(`values.${par.id}.${f.key}`, store[f.key] ?? '', f.label, { inputmode: f.domain.endsWith('int') || f.domain === 'int' ? 'numeric' : 'decimal' })));
  }
  box.append(grid);
  if (par.covers) {
    const p = currentParams(d);
    if (p && !par.covers(p)) box.append(el('p', { class: 'ds-msg note', text: `This parameterisation describes only ${par.coversText}.` }));
  }
}

function renderEmpiricalEditor(box, d) {
  const msel = el('select', { id: 'dsEmpMethod', 'data-path': 'emp.method', 'data-on-change': 'ds:editStructure' });
  for (const [k, label] of EMPIRICAL_METHODS) msel.append(el('option', { value: k, text: label }));
  msel.value = d.emp.method;
  box.append(row('Method', 'set:empMethod', msel, 'dsEmpMethod'));
  if (d.emp.method === 'kde') {
    const bsel = el('select', { 'data-path': 'emp.bw', 'data-on-change': 'ds:editStructure', 'aria-label': 'Bandwidth rule' });
    for (const [k, label] of BANDWIDTH_RULES) bsel.append(el('option', { value: k, text: label }));
    bsel.append(el('option', { value: 'given', text: 'Given' }));
    bsel.value = d.emp.bw;
    const line = el('div', { class: 'ds-inline' }, bsel);
    if (d.emp.bw === 'given') line.append(inputField('emp.bwValue', d.emp.bwValue, 'Bandwidth', { placeholder: 'h' }));
    box.append(row('Bandwidth', 'set:bandwidth', line));
    box.append(el('label', { class: 'ds-check', style: 'margin: -4px 0 9px' }, el('input', { type: 'checkbox', 'data-path': 'emp.log', 'data-on-change': 'ds:editStructure', checked: d.emp.log }), 'in ln x (positive data)'));
  }
  if (d.emp.method === 'histogram') {
    const bsel = el('select', { 'data-path': 'emp.bins', 'data-on-change': 'ds:editStructure', 'aria-label': 'Bin rule' });
    for (const [k, label] of BIN_RULES) bsel.append(el('option', { value: k, text: label }));
    bsel.append(el('option', { value: 'count', text: 'A number of bins' }));
    bsel.value = d.emp.bins;
    const line = el('div', { class: 'ds-inline' }, bsel);
    if (d.emp.bins === 'count') line.append(inputField('emp.binCount', d.emp.binCount, 'Number of bins', { inputmode: 'numeric', placeholder: 'bins' }));
    box.append(row('Bins', 'set:bins', line));
  }
  const n = d.data ? d.data.length : 0;
  const ta = el('textarea', { id: 'dsEmpData', 'data-on-input': 'ds:empData', spellcheck: 'false', rows: '6', 'aria-label': 'Data' });
  const typed = n ? typedData.get(d.data) : null;
  if (typed) ta.value = typed.text;
  else if (n && n <= SHOW_DATA_MAX) ta.value = d.data.join('\n');
  else if (n) ta.placeholder = `${n.toLocaleString('en')} values${d.dataLabel ? ' from ' + d.dataLabel : ''}, too many to show here. Paste values to replace them.`;
  else ta.placeholder = 'Paste or type the values, separated by spaces, commas, semicolons or new lines.';
  box.append(row('Data', 'set:empData', ta, 'dsEmpData'));
  box.append(el('div', { class: 'ds-inline ds-under' }, el('label', { class: 'ds-check' }, el('input', { type: 'checkbox', id: 'dsEmpComma', 'data-on-change': 'ds:empComma', checked: d.emp.comma }), 'decimal comma (1,5)'), el('span', { class: 'ds-hint', id: 'dsEmpRead' }), fitButton()));
}

/* What a distribution has that can be fitted, the draws of its expression or its data, and the button that hands them to the Fit tab. */
const valuesOf = (d) => (d.kind === 'mc' ? mcRuns.get(d.id)?.values : d.data) || [];
const fitButton = () => el('button', { type: 'button', class: 'ds-btn small secondary', id: 'dsToFit', 'data-on-click': 'ds:toFit', text: 'Fit these' });

/* What was typed or pasted for a list of values, for as long as the list is there: the box shows it as it was. */
const typedData = new WeakMap();

function readTyped(d, text) {
  const { values, skipped } = parseNumberList(text, d.emp.comma);
  d.data = values;
  d.dataLabel = '';
  typedData.set(values, { text, skipped });
}

/* The line under the data box: how many values were read, and what was not. */
function readWords(d) {
  const n = d.data ? d.data.length : 0;
  const typed = n || d.data ? typedData.get(d.data) : null;
  if (!n && !(typed && typed.text.trim())) return '';
  const out = [`${n.toLocaleString('en')} value${n === 1 ? '' : 's'}`];
  if (typed && typed.skipped) out.push(`, ${typed.skipped.toLocaleString('en')} that ${typed.skipped === 1 ? 'is no number' : 'are no numbers'} left out`);
  if (typed && !d.emp.comma && looksDecimalComma(typed.text)) out.push('. The commas look like decimal marks: tick the box');
  return `${out.join('')}.`;
}

/* A mixture: a weight for each of the other distributions, the ones with none left empty. */
function renderMixEditor(box, d) {
  const others = state.dists.filter((x) => x.id !== d.id && !madeOf(x, d)).map(letterOf);
  const letters = [...new Set([...others, ...Object.keys(d.mix.weights).filter((l) => String(d.mix.weights[l]).trim() !== '')])].sort();
  const th = theme();
  const grid = el('div', { class: 'ds-mix', id: 'dsMix' });
  for (const l of letters) {
    const x = distByLetter(l);
    const input = inputField(`mix.weights.${l}`, d.mix.weights[l] ?? '', `Weight of ${x ? fullName(x) : l}`, { placeholder: 'none' });
    grid.append(el('label', { class: 'ds-mix-row' }, el('span', { class: 'ds-mix-name' }, x ? colourKey(x.slot, th) : null, ` ${x ? fullName(x) : `${l}: removed`}`), input, el('span', { class: 'ds-mix-share', 'data-share': l })));
  }
  if (!letters.length) grid.append(el('p', { class: 'ds-hint', text: 'A mixture is made of other distributions: add them first, with + Add.' }));
  box.append(row('Weights', 'set:mix', grid));
}

function renderTableEditor(box, d) {
  const msel = el('select', { id: 'dsTableMode', 'data-path': 'table.mode', 'data-on-change': 'ds:editStructure' });
  msel.append(el('option', { value: 'cdf', text: 'Cumulative: x and F(x), straight lines between' }), el('option', { value: 'pmf', text: 'Probabilities: x and P(X = x)' }));
  msel.value = d.table.mode;
  box.append(row('Table', 'set:tableMode', msel, 'dsTableMode'));
  const ta = el('textarea', { id: 'dsTableText', 'data-path': 'table.text', 'data-on-input': 'ds:edit', spellcheck: 'false', rows: '7', 'aria-label': 'Table rows' });
  ta.value = d.table.text;
  box.append(row(d.table.mode === 'pmf' ? 'Rows: x  p' : 'Rows: x  F(x)', 'set:tableRows', ta, 'dsTableText'));
  box.append(el('label', { class: 'ds-check ds-under' }, el('input', { type: 'checkbox', id: 'dsTableComma', 'data-path': 'table.comma', 'data-on-change': 'ds:edit', checked: d.table.comma }), 'decimal comma (0,5)'));
}

function renderMcEditor(box, d) {
  box.append(row('Expression', 'set:mcExpr', el('input', { type: 'text', id: 'dsMcExpr', class: 'num', 'data-path': 'mc.expr', 'data-on-input': 'ds:edit', value: d.mc.expr, placeholder: 'e.g. A * B + 2', spellcheck: 'false', autocomplete: 'off' }), 'dsMcExpr'));
  box.append(el('div', { class: 'ds-fields' },
    el('label', { class: 'ds-field' }, el('span', { text: 'Draws' }), inputField('mc.n', d.mc.n, 'Number of draws', { inputmode: 'numeric' })),
    el('label', { class: 'ds-field' }, el('span', { text: 'Seed' }), inputField('mc.seed', d.mc.seed, 'Seed', { inputmode: 'numeric' }))));
  const ssel = el('select', { id: 'dsMcScheme', 'data-path': 'mc.scheme', 'data-on-change': 'ds:editStructure' });
  for (const [k, label] of SCHEMES) ssel.append(el('option', { value: k, text: label }));
  ssel.value = d.mc.scheme;
  box.append(row('Sampling scheme', 'set:mcScheme', ssel, 'dsMcScheme'));
  const msel = el('select', { id: 'dsMcMethod', 'data-path': 'mc.method', 'data-on-change': 'ds:editStructure' });
  for (const [k, label] of EMPIRICAL_METHODS) msel.append(el('option', { value: k, text: label }));
  msel.value = d.mc.method;
  box.append(row('The draws as', 'set:mcMethod', el('div', { class: 'ds-withbtn' }, msel, fitButton()), 'dsMcMethod'));
  box.append(el('div', { class: 'ds-inputs', id: 'dsMcInputs', hidden: true }));
}

/* Which input matters: the rank correlation of the result with each distribution of the expression, strongest first. */
function renderInputs(box, d, D) {
  const run = mcRuns.get(d.id);
  const list = D && run && run.status === 'done' ? run.inputs.filter((x) => Number.isFinite(x.rho)).sort((a, b) => Math.abs(b.rho) - Math.abs(a.rho)) : [];
  box.hidden = !list.length;
  if (!list.length) return;
  const th = theme();
  const line = el('div', { class: 'kvot-info-line' }, el('span', { class: 'ds-label', text: 'Which input matters' }), KvotInfo.slot('set:mcInputs'));
  box.replaceChildren(line, ...list.map(({ letter, rho }) => {
    const x = distByLetter(letter);
    const bar = el('i', { class: rho < 0 ? 'neg' : '' });
    bar.style.width = `${Math.round(50 * Math.abs(rho))}%`;
    if (x) bar.style.setProperty('--ds-colour', slotStyle(x.slot, th).colour);
    return el('div', { class: 'ds-input-row' }, el('span', { class: 'ds-input-name', text: x ? fullName(x) : letter }), el('span', { class: 'ds-input-bar' }, bar), el('span', { class: 'num', text: fmt(rho, 2) }));
  }), run.pairs.length ? el('p', { class: 'ds-hint', text: `Drawn with the rank correlations of the Sample tab: ${groupsOf(run.pairs).flatMap((g) => g.pairs.map((p) => `${p.a} and ${p.b} ${fmt(p.used, 3)}${g.moved.includes(p) ? ` (${fmt(p.asked, 3)} asked for)` : ''}`)).join('; ')}.` }) : '');
  KvotInfo.mount(box);
}

/* Where a fitted distribution came from, and whether it is still the fit. */
function fitWords(d, D) {
  const f = d.fitInfo;
  const how = f.method === 'points' ? `Fitted to ${f.n} percentiles${f.rms === null ? '' : f.rms < 1e-6 ? ', going through them all' : `, ${fmt(100 * f.rms, 2)} percentage points off them`}` : `Fitted by ${f.method === 'mle' ? 'maximum likelihood' : 'the method of moments'}${f.n ? ` to ${f.n.toLocaleString('en')} values` : ''}${f.logL !== null ? `, log-likelihood ${fmt(f.logL, 5)}` : ''}`;
  if (!f.params || !D || !D.params) return `${how}.`;
  const fam = familyById(d.family);
  if (fam.params.every((p) => f.params[p.key] === undefined || closeTo(D.params[p.key], f.params[p.key]))) return `${how}.`;
  return `${how}; its parameters have been changed since. The fit gave ${describeParams({ family: fam, params: { ...D.params, ...f.params } }, 5)}.`;
}

/* What changes while typing: messages, red fields, facts. The editor itself is not rebuilt. */
function updateEditorState() {
  const d = activeDist();
  if (!d) return;
  const r = derived.get(d.id) || {};
  const err = $('dsEditorError');
  const note = $('dsEditorNote');
  if (err) { err.textContent = r.error || ''; err.hidden = !r.error; }
  if (note) { note.textContent = r.pending ? 'Drawing…' : (r.note || ''); note.hidden = !(r.note || r.pending); }
  for (const input of document.querySelectorAll('#dsEditor [data-path]')) {
    const bad = r.fieldErrors && r.fieldErrors[input.dataset.path];
    input.setAttribute('aria-invalid', bad ? 'true' : 'false');
  }
  const readLine = $('dsEmpRead');
  if (readLine) readLine.textContent = readWords(d);
  if ($('dsToFit')) $('dsToFit').disabled = !valuesOf(d).length;
  const fitLine = $('dsFitInfo');
  if (fitLine) fitLine.textContent = d.fitInfo ? fitWords(d, r.D) : '';
  const shares = new Map(d.kind === 'mix' && r.spec ? sharesOf(r.spec) : []);
  for (const span of document.querySelectorAll('#dsMix [data-share]')) span.textContent = shares.has(span.dataset.share) ? `${fmt(100 * shares.get(span.dataset.share), 3)} %` : '';
  if ($('dsMcInputs')) renderInputs($('dsMcInputs'), d, r.D);
  const facts = $('dsEditorFacts');
  if (facts) {
    facts.replaceChildren();
    if (r.D) {
      const D = r.D;
      const add = (k, v) => facts.append(el('dt', { text: k }), el('dd', { text: v }));
      add('Support', supportText(D));
      if (d.kind === 'family' && d.param !== familyById(d.family).parameterisations[0].id) add('Parameters', describeParams(D, 6));
      const st = D.stats();
      add('Mean, SD', `${fmtStat(st.mean)}, ${fmtStat(st.sd)}`);
      add('Median', fmt(st.median, 6));
      if (d.kind === 'empirical' && D.prepared && D.prepared.h) add('Bandwidth h', fmt(D.prepared.h, 5) + (d.emp.log ? ' (in ln x)' : ''));
      if (d.kind === 'empirical' && D.prepared && D.prepared.bins) add('Bins', `${D.prepared.bins.counts.length} of width ${fmt(D.prepared.bins.width, 4)}`);
    }
  }
  const tn = $('dsTruncNote');
  if (tn) tn.textContent = truncNote(d, r.D);
  $('dsEditorTitle').textContent = fullName(d);
  /* left empty, the name is what the distribution is made of, as it is now */
  $('dsName').placeholder = kindLabel(d);
}

/* The line under the bounds: what they hold, and where percentiles cut. */
function truncNote(d, D) {
  if (!D || !D.truncated) return d.trunc.by === 'percentile' ? 'Leave a percentile empty for none: 0 and 100 are none too.' : 'Leave a bound empty for none.';
  const t = D.truncated;
  const share = `${fmt(100 * t.mass, 5)} % of the distribution before truncation`;
  if (d.trunc.by !== 'percentile') return `The bounds hold ${share}.`;
  const lo = Number.isFinite(t.lo) && t.plo != null;
  const hi = Number.isFinite(t.hi) && t.phi != null;
  if (lo && hi) return `The bounds are ${fmt(t.lo, 6)} and ${fmt(t.hi, 6)}; they hold ${share}.`;
  if (lo) return `The lower bound is ${fmt(t.lo, 6)}; it keeps ${share}.`;
  if (hi) return `The upper bound is ${fmt(t.hi, 6)}; it keeps ${share}.`;
  return `The bounds hold ${share}.`;
}

function supportText(D) {
  const [a, b] = D.support;
  if (D.kind === 'discrete' && D.integer) return `{${Number.isFinite(a) ? fmt(a, 8) : '…'}, …, ${Number.isFinite(b) ? fmt(b, 8) : '∞'}}`;
  if (D.kind === 'discrete') return `${D.atoms()[0].length.toLocaleString('en')} values from ${fmt(a, 6)} to ${fmt(b, 6)}`;
  return `${Number.isFinite(a) ? '[' + fmt(a, 6) : '(−∞'}, ${Number.isFinite(b) ? fmt(b, 6) + ']' : '∞)'}`;
}

/* ---- changing a distribution ---------------------------------------------------------------------- */

function setPath(obj, path, value) {
  const parts = path.split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (o[k] === undefined || o[k] === null || typeof o[k] !== 'object') o[k] = /^\d+$/.test(parts[i + 1]) ? [] : {};
    o = o[k];
  }
  o[parts[parts.length - 1]] = value;
}

function setFamily(d, value) {
  const prev = (derived.get(d.id) || {}).D || null;
  if (value.startsWith('kind:')) {
    const kind = value.slice(5);
    if (kind === d.kind) return;
    d.kind = kind;
    if (kind === 'empirical' && !(d.data && d.data.length) && prev) {
      /* a start: a sample of the distribution as it was */
      const n = 200;
      d.data = Array.from({ length: n }, (_, i) => +prev.quantile((i + 0.5) / n).toPrecision(8));
      d.dataLabel = 'percentiles of the previous distribution';
    }
    if (kind === 'mix' && !mixLetters(d).length) {
      /* a start: the first two others, in equal parts */
      const others = state.dists.filter((x) => x.id !== d.id && !madeOf(x, d)).slice(0, 2);
      d.mix.weights = Object.fromEntries(others.map((x) => [letterOf(x), others.length > 1 ? '0.5' : '1']));
    }
    if (kind === 'mc' && !d.mc.expr) {
      const others = state.dists.filter((x) => x.id !== d.id && x.kind !== 'mc' && !madeOf(x, d)).map(letterOf);
      d.mc.expr = others.length >= 2 ? `${others[0]} + ${others[1]}` : others.length ? `2 * ${others[0]}` : '';
    }
    return;
  }
  const fam = familyById(value);
  if (!fam) return;
  /* a count takes only a whole-number shift (another one is dropped); the
     new family is matched to the values before the shift it will have */
  const famShift = fam.kind === 'discrete' && !Number.isInteger(shiftOf(d)) ? 0 : shiftOf(d);
  if (famShift !== shiftOf(d)) d.shift = '';
  const params = matchFamily(fam, prev, famShift, { timeMs: KNOWN_TIME_MS });
  d.kind = 'family';
  d.family = fam.id;
  const par = parameterisationsOf(fam)[0];
  d.param = par.id;
  d.values = { [par.id]: valuesFor(par, params) };
  d.known = [];
  d._lastParams = params;
  if (d.fitInfo) d.fitInfo = null;
}

function setParam(d, id) {
  const fam = familyById(d.family);
  const pars = parameterisationsOf(fam);
  const par = pars.find((p) => p.id === id);
  if (!par) return;
  const params = currentParams(d) || d._lastParams || fam.defaults;
  d.param = par.id;
  if (par.id === KNOWN) {
    const store = {};
    for (const key of fixedKeys(fam)) store[key] = fmtField(params[key]);
    d.values[KNOWN] = store;
    const shift = shiftOf(d);
    if (!d.known.length || d.known.length !== fam.free.keys.length) { d.known = defaultKnownRows(fam, params, shift); return; }
    /* rows typed before are kept while they still give this distribution;
       otherwise they keep their properties and take this distribution's
       values, so that the switch moves nothing */
    if (!knownRowsGive(fam, d.known, store, params, shift)) for (let i = 0; i < d.known.length; i++) d.known[i].value = knownValue(fam, params, d.known[i], shift);
    return;
  }
  /* What was typed under this parameterisation comes back when it still
     describes the distribution (to nine figures): going from GM and GSD to
     mean and SD and back shows the 10 typed, not the 9.99999999995 that
     twelve-figure fields would give. */
  const kept = d.values[par.id];
  if (kept && sameParams(fam, par, kept, params)) return;
  d.values[par.id] = valuesFor(par, params, kept);
}

function sameParams(fam, par, values, params) {
  const v = {};
  for (const f of par.fields) {
    const x = parseNum(values[f.key]);
    if (!Number.isFinite(x)) return false;
    v[f.key] = x;
  }
  let p;
  try { p = par.to(v); } catch (e) { return false; }
  return fam.params.every((def) => {
    const a = p[def.key];
    const b = params[def.key];
    return a === undefined || closeTo(a, b);
  });
}

/* Known values to start from: percentiles that span the distribution, filled
   in from it. A symmetric family's three would not fix its shape (the t's ν),
   so it gets the median and two upper percentiles. */
function defaultKnownRows(fam, params, shift = 0) {
  const k = fam.free.keys.length;
  const plan = fam.id === 'studentt' ? [['median'], ['q', 75], ['q', 99]]
    : k === 1 ? [['median']] : k === 2 ? [['median'], ['q', 95]] : k === 3 ? [['q', 5], ['median'], ['q', 95]] : [['q', 5], ['q', 25], ['q', 75], ['q', 95]];
  return plan.map(([prop, p]) => {
    const row = { prop, p: p !== undefined ? String(p) : '', value: '' };
    row.value = knownValue(fam, params, row, shift);
    return row;
  });
}

/* A known-value row's value in the distribution with these parameters (and shift), as a field shows it. */
function knownValue(fam, params, row, shift = 0) {
  let D;
  try { D = makeDistribution({ family: fam.id, params, shift }); } catch (e) { return ''; }
  return fmtField(statOf(D, row.prop, parseNum(row.p)));
}

/* Whether known-value rows solve to these parameters (to nine figures). */
function knownRowsGive(fam, rows, store, params, shift = 0) {
  const read = rows.map(readKnownRow);
  if (read.some((x) => !x.row)) return false;
  const fixed = {};
  for (const key of fixedKeys(fam)) fixed[key] = parseNum(store[key]);
  let got;
  try { got = solveKnownCached(fam, read.map((x) => x.row), fixed, params, shift); } catch (e) { return false; }
  return fam.free.keys.every((key) => closeTo(got[key], params[key]));
}

function refillKnown(d, i) {
  const r = (derived.get(d.id) || {});
  if (!r.D || !r.D.params) return;
  d.known[i].value = knownValue(familyById(d.family), r.D.params, d.known[i], r.D.shift || 0);
}

/* ---- the refresh ------------------------------------------------------------------------------------ */

let refreshTimer = null;
function refreshSoon() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => refresh(), 90);
}

function refresh({ editor = false } = {}) {
  clearTimeout(refreshTimer);
  steps.see(state);
  recompute();
  renderList();
  if (editor) renderEditor(); else updateEditorState();
  renderPane();
  if (codePanel) codePanel.render();
  saveSoon();
  if (typeof KvotInfo !== 'undefined') KvotInfo.refresh();
}

/* ---- undo and redo ------------------------------------------------------------------------------------- */

const steps = makeHistory({ nameOf: fullName });

/* The boxes and the panels of the tabs, after the settings came from somewhere else. */
function settingsChanged() {
  applySettingsToControls();
  if (fitPanel) fitPanel.reset();
  if (samplePanel) samplePanel.reset();
  if (calcPanel) calcPanel.reset();
}

/** A step taken back or made again. */
function travel(way) {
  /* what is still being typed is a step first */
  clearTimeout(refreshTimer);
  steps.see(state);
  const got = way === 'undo' ? steps.undo() : steps.redo();
  if (!got) return;
  state.dists = got.dists;
  state.active = got.active;
  if (got.settings) { Object.assign(state, got.settings); settingsChanged(); }
  refresh({ editor: true });
  status(`${way === 'undo' ? 'Undone' : 'Done again'}: ${got.label}.`);
}

/** A whole set, with its settings, in the place of the one there is: one step. */
function replaceState(next, label) {
  clearTimeout(refreshTimer);
  steps.see(state);
  const was = state;
  state = { ...next, tab: was.tab, sideWidth: was.sideWidth };
  if (!state.dists.find((d) => d.id === state.active)) state.active = state.dists.length ? state.dists[0].id : null;
  steps.see(state, { label, was });
  settingsChanged();
  refresh({ editor: true });
}

/* ---- the panes ---------------------------------------------------------------------------------------- */

let fitPanel = null;
let calcPanel = null;
let samplePanel = null;
let codePanel = null;
let help = null;

/* On a phone the column on the left is a tab beside the others. */
const phone = window.matchMedia('(max-width: 760px)');
let sideOpen = false;
const onSide = () => sideOpen && phone.matches;

/** Open a tab: one of the state's, or, on a phone, the column of distributions. */
function openTab(tab) {
  sideOpen = tab === 'dists';
  if (!sideOpen) state.tab = tab;
  renderPane();
  saveSoon();
  const b = document.querySelector(`.ds-tabs [data-tab="${tab}"]`);
  if (b) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (phone.matches) document.querySelector('.content').scrollTop = 0;
}

function renderPane() {
  const tab = onSide() ? 'dists' : state.tab;
  $('dsRoot').classList.toggle('side-open', onSide());
  for (const b of document.querySelectorAll('.ds-tabs [data-tab]')) {
    const on = b.dataset.tab === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  for (const p of document.querySelectorAll('.ds-pane')) p.hidden = p.id !== `pane-${tab}`;
  if (help && tab !== 'help') help.leave();
  $('dsPreview').hidden = tab !== 'dists';
  if (tab === 'dists') drawPreview();
  else if (tab === 'chart') drawCharts();
  else if (tab === 'stats') renderStatsTable($('dsStatsTable'), items(), statsSettings());
  else if (tab === 'fit' && fitPanel) fitPanel.render();
  else if (tab === 'calc' && calcPanel) calcPanel.render();
  else if (tab === 'sample' && samplePanel) samplePanel.render();
  else if (tab === 'help' && help) help.build();
  /* the draws follow the distributions, while anything shows them */
  if (samplePanel) samplePanel.update();
}

function chartSettings() {
  const c = state.chart;
  return {
    logx: !!c.logx, logy: !!c.logy, showData: !!c.showData, showSamples: !!c.showSamples, bins: c.bins,
    pmin: Number.isFinite(parseNum(c.pmin)) ? parseNum(c.pmin) : 0.1,
    pmax: Number.isFinite(parseNum(c.pmax)) ? parseNum(c.pmax) : 99.9,
    xmin: String(c.xmin).trim() === '' ? NaN : parseNum(c.xmin),
    xmax: String(c.xmax).trim() === '' ? NaN : parseNum(c.xmax),
  };
}

function statsSettings() {
  const pcts = parseNumberList(state.stats.percentiles).values.filter((p) => p > 0 && p < 100);
  return { digits: Number(state.stats.digits) || 5, percentiles: pcts };
}

/* What is shaded, from a to b, an empty end being none; null for nothing. */
function shading() {
  const c = state.chart;
  const end = (text, none) => (String(text).trim() === '' ? none : parseNum(text));
  const a = end(c.sa, -Infinity);
  const b = end(c.sb, Infinity);
  return c.shade && state.active && b > a && (Number.isFinite(a) || Number.isFinite(b)) ? { key: state.active, a, b } : null;
}

const percentilesOf = (text, most) => parseNumberList(text).values.filter((p) => p > 0 && p < 100).slice(0, most);

/* What the charts have besides their curves. */
function chartExtras() {
  const c = state.chart;
  return {
    shade: shading(), named: state.active, xname: c.xname,
    marks: { mean: c.markMean, median: c.markMedian, mode: c.markMode, pcts: c.markPct ? percentilesOf(c.markP, 12) : [] },
  };
}

/** The charts as Plotly takes them, in a theme's colours, for a picture of them. */
function figures(th) {
  const its = items();
  if (!its.some((it) => it.visible && it.D)) return [];
  return [['dsPlotTop', state.chart.top], ['dsPlotBottom', state.chart.bottom]].filter(([, fn]) => fn !== 'none')
    .map(([id, fn]) => ({ id, fn, fig: figure(its, fn, chartSettings(), th, chartExtras()) }));
}

/* The distributions above their editor on a phone, the selected one on top. */
function drawPreview() {
  const th = theme();
  const shown = items().filter((it) => it.visible && it.D);
  const strong = (it) => it.key === state.active;
  const list = [...shown.filter((it) => !strong(it)), ...shown.filter(strong)].map((it) => ({ D: it.D, ...slotStyle(it.slot, th), strong: strong(it) }));
  $('dsPreview').replaceChildren(sketch(list, { width: 360, height: 92, logx: !!state.chart.logx }));
}

function drawCharts() {
  const its = items();
  const s = chartSettings();
  const th = theme();
  const extras = chartExtras();
  const visible = its.filter((it) => it.visible && it.D);
  $('dsChartEmpty').hidden = visible.length > 0;
  const plots = [['dsPlotTop', state.chart.top], ['dsPlotBottom', state.chart.bottom]];
  for (const [id, fn] of plots) {
    const div = $(id);
    if (fn === 'none' || !visible.length) {
      div.hidden = true;
      if (div.data) Plotly.purge(div);
      continue;
    }
    div.hidden = false;
    const fig = figure(its, fn, s, th, { ...extras, size: [div.clientWidth, div.clientHeight] });
    plot(div, fig);
    if (div.on && !div._dsLegend) {
      div._dsLegend = true;
      div.on('plotly_legendclick', (ev) => {
        const trace = ev.data[ev.curveNumber];
        const d = trace && distById(trace.legendgroup);
        if (d) { d.visible = !d.visible; refresh(); }
        return false;
      });
      div.on('plotly_legenddoubleclick', () => false);
    }
  }
  const notes = [];
  if (s.logx && visible.some((it) => it.D.support[0] < 0)) notes.push('A logarithmic x-axis shows only the positive part of a distribution that reaches below zero.');
  if (visible.some((it) => it.D.kind === 'discrete') && visible.some((it) => it.D.kind === 'continuous') && (state.chart.top === 'pdf' || state.chart.bottom === 'pdf')) notes.push('Stems are probabilities, curves densities: comparable where the values are one apart.');
  $('dsChartNote').textContent = notes.join(' ');
  renderStrip(visible);
}

/* The main numbers of every distribution the chart shows, under it, and of
   each one's draws where the chart shows them too; the selected one in bold. */
function renderStrip(its) {
  const strip = $('dsStrip');
  strip.replaceChildren();
  if (!its.length) return;
  const digits = statsSettings().digits;
  const th = theme();
  const shade = shading();
  const between = shade && (shade.a === -Infinity ? `P(X ≤ ${fmt(shade.b, 4)})` : shade.b === Infinity ? `P(X ≥ ${fmt(shade.a, 4)})` : `P(${fmt(shade.a, 4)} ≤ X ≤ ${fmt(shade.b, 4)})`);
  const table = el('table', { class: 'ds-table ds-below', id: 'dsBelowTable' });
  const head = table.createTHead().insertRow();
  for (const label of ['', 'Mean', 'SD', 'Median', 'Mode', '5th percentile', '95th percentile', ...(shade ? [between] : [])]) head.append(el('th', { text: label }));
  const body = table.createTBody();
  for (const it of its) {
    const st = it.D.stats();
    const tr = body.insertRow();
    if (it.key === state.active) tr.classList.add('active');
    tr.insertCell().append(colourKey(it.slot, th), document.createTextNode(it.name));
    for (const v of [fmtStat(st.mean, digits), fmtStat(st.sd, digits), fmt(st.median, digits), st.modeText || fmt(st.mode, digits), fmt(it.D.quantile(0.05), digits), fmt(it.D.isf(0.05), digits), ...(shade ? [fmt(probBetween(it.D, shade.a, shade.b), digits)] : [])]) tr.insertCell().textContent = v;
    const sm = samplePanel ? samplePanel.summaryFor(it.key, it.letter) : null;
    if (sm) {
      const dr = body.insertRow();
      dr.className = 'ds-below-draws';
      dr.insertCell().append(colourKey(it.slot, th, true), document.createTextNode(`its ${sm.n.toLocaleString('en')} draws (${SCHEME_SHORT[state.sample.scheme] || state.sample.scheme})`));
      for (const v of [fmt(sm.mean, digits), fmt(sm.sd, digits), fmt(sm.q[2], digits), '—', fmt(sm.q[1], digits), fmt(sm.q[3], digits), ...(shade ? ['—'] : [])]) dr.insertCell().textContent = v;
    }
  }
  strip.append(el('div', { class: 'ds-table-wrap' }, table));
}

/* ---- actions ----------------------------------------------------------------------------------------------- */

function addDist(d) {
  if (!d) { status(`At most ${MAX_DISTS} distributions.`, 'error'); return null; }
  state.dists.push(d);
  state.dists.sort((a, b) => a.slot - b.slot);
  state.active = d.id;
  refresh({ editor: true });
  return d;
}

/** A new distribution from a fit or a sample, for the other panels. */
function addFromPanel(make) {
  const d = newDist('family');
  if (!d) { status(`At most ${MAX_DISTS} distributions. Remove one first.`, 'error'); return null; }
  make(d);
  return addDist(d);
}

/* ---------------------------------------------------------------------
   The full window
   --------------------------------------------------------------------- */
/* The page without the site's header and footer (distributions.css
   :root.ds-full), by the button at the right end of the tab bar; kept for the
   next visit, which the page's head puts in it before the first paint. */
const FULL_KEY = 'kvot.distributions.full';

function setFull(on) {
  document.documentElement.classList.toggle('ds-full', !!on);
  try { localStorage.setItem(FULL_KEY, on ? '1' : '0'); } catch (e) { /* storage unavailable: for this visit only */ }
  fullState();
  // The charts follow the window and not their box.
  resizeCharts();
}

function fullState() {
  const on = document.documentElement.classList.contains('ds-full');
  const b = $('dsFull');
  if (!b) return;
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', on ? 'Leave the full window' : 'Full window');
  b.title = on ? 'Show the site\'s header and footer again' : 'Full window: the page without the site\'s header and footer';
}

function resizeCharts() {
  for (const id of ['dsPlotTop', 'dsPlotBottom', 'dsFitPlot', 'dsPointsPlot']) {
    const div = $(id);
    if (div && div.data && !div.hidden && div.offsetParent) Plotly.Plots.resize(div);
  }
}

/* The middle half of the selected distribution, as something to shade. */
function middleHalf() {
  const D = state.active ? (derived.get(state.active) || {}).D : null;
  if (!D) return;
  const c = state.chart;
  c.sa = String(+D.quantile(0.25).toPrecision(3));
  c.sb = String(+D.quantile(0.75).toPrecision(3));
  $('dsSa').value = c.sa;
  $('dsSb').value = c.sb;
}

/* The Marks button says when something is marked; ends the wrong way round are red. */
function marksState() {
  const c = state.chart;
  $('dsMarksBtn').classList.toggle('on', c.markMean || c.markMedian || c.markMode || c.markPct || c.shade);
  const end = (t) => String(t).trim() === '' || Number.isFinite(parseNum(t));
  const cross = Number.isFinite(parseNum(c.sa)) && Number.isFinite(parseNum(c.sb)) && !(parseNum(c.sb) > parseNum(c.sa));
  $('dsSa').setAttribute('aria-invalid', String(!end(c.sa) || cross));
  $('dsSb').setAttribute('aria-invalid', String(!end(c.sb) || cross));
}

/* The chart's settings, read from their boxes. */
function readChartBoxes() {
  const c = state.chart;
  c.top = $('dsTop').value;
  c.bottom = $('dsBottom').value;
  c.logx = $('dsLogX').checked;
  c.logy = $('dsLogY').checked;
  c.showData = $('dsShowData').checked;
  c.showSamples = $('dsShowSamples').checked;
  if (samplePanel) samplePanel.syncShow();
  c.bins = { rule: $('dsBins').value, value: $('dsBinsValue').value };
  syncBinsField($('dsBins'), $('dsBinsValue'), c.bins);
  c.pmin = $('dsPmin').value;
  c.pmax = $('dsPmax').value;
  c.xmin = $('dsXmin').value;
  c.xmax = $('dsXmax').value;
  c.xname = $('dsXname').value;
  c.markMean = $('dsMarkMean').checked;
  c.markMedian = $('dsMarkMedian').checked;
  c.markMode = $('dsMarkMode').checked;
  c.markPct = $('dsMarkPct').checked;
  c.markP = $('dsMarkP').value;
  c.sa = $('dsSa').value;
  c.sb = $('dsSb').value;
  /* the first time, the middle half of the selected distribution */
  if ($('dsShade').checked && !c.shade && !c.sa.trim() && !c.sb.trim()) middleHalf();
  c.shade = $('dsShade').checked;
  marksState();
  const bad = (id, v, ok) => $(id).setAttribute('aria-invalid', ok(v) ? 'false' : 'true');
  bad('dsPmin', parseNum(c.pmin), (v) => v > 0 && v < 50);
  bad('dsPmax', parseNum(c.pmax), (v) => v > 50 && v < 100);
  bad('dsXmin', c.xmin, (v) => String(v).trim() === '' || Number.isFinite(parseNum(v)));
  bad('dsXmax', c.xmax, (v) => String(v).trim() === '' || Number.isFinite(parseNum(v)));
  if (state.tab === 'chart') drawCharts();
  /* samples just asked for are drawn: what the chart lacks comes after a pause */
  if (samplePanel) samplePanel.update();
  saveSoon();
  KvotInfo.refresh();
}

registerActions({
  'ds:full': () => setFull(!document.documentElement.classList.contains('ds-full')),
  'ds:tab': (ev, b) => openTab(b.dataset.tab),
  'ds:undo': () => travel('undo'),
  'ds:redo': () => travel('redo'),
  'ds:select': (ev, b) => { if (state.active !== b.dataset.id) { state.active = b.dataset.id; refresh({ editor: true }); } },
  'ds:toggleVisible': (ev, b) => { const d = distById(b.dataset.id); if (d) { d.visible = !d.visible; refresh(); } },
  'ds:remove': (ev, b) => {
    const i = state.dists.findIndex((d) => d.id === b.dataset.id);
    if (i < 0) return;
    const [gone] = state.dists.splice(i, 1);
    if (state.active === gone.id) state.active = state.dists.length ? state.dists[Math.min(i, state.dists.length - 1)].id : null;
    refresh({ editor: true });
    status(`${fullName(gone)} removed.`, '', { label: 'Undo', action: 'ds:undo' });
  },
  'ds:add': () => {
    const src = activeDist();
    const d = newDist('family', 'normal');
    if (!d) return addDist(null);
    /* a normal with the mean and SD of the selected distribution, so that it starts near it */
    const D = src ? (derived.get(src.id) || {}).D : null;
    if (D) {
      const st = D.stats();
      if (Number.isFinite(st.mean) && st.sd > 0 && Number.isFinite(st.sd)) d.values = { 'mu-sigma': { mu: fmtField(st.mean), sigma: fmtField(st.sd) } };
    }
    addDist(d);
  },
  'ds:duplicate': () => {
    const src = activeDist();
    if (!src) return;
    const d = newDist();
    if (!d) return addDist(null);
    const copy = JSON.parse(JSON.stringify(src));
    addDist({ ...copy, id: d.id, slot: d.slot, name: src.name ? `${src.name} (copy)` : '' });
  },
  'ds:edit': (ev, input) => {
    const d = activeDist();
    if (!d) return;
    const path = input.dataset.path;
    setPath(d, path, input.type === 'checkbox' ? input.checked : input.value);
    if (path === 'name') { renderList(); updateEditorState(); saveSoon(); refreshSoon(); return; }
    refreshSoon();
  },
  'ds:truncBy': (ev, input) => {
    const d = activeDist();
    if (!d || d.trunc.by === input.value) return;
    const had = String(d.trunc.lo).trim() !== '' || String(d.trunc.hi).trim() !== '';
    const conv = convertTrunc(d, input.value);
    /* What was typed under the other choice comes back while it still gives
       these bounds (to nine figures): percentiles to values and back shows
       the 25 typed, not the 24.9999999999 that twelve-figure fields give. */
    const same = (a, b) => {
      const x = String(a ?? '').trim();
      const y = String(b ?? '').trim();
      if (!x || !y) return !x && !y;
      const u = parseNum(x);
      const v = parseNum(y);
      return Number.isFinite(u) && Number.isFinite(v) && closeTo(u, v);
    };
    const kept = d.trunc.kept;
    const next = kept && kept.by === input.value && same(kept.lo, conv.lo) && same(kept.hi, conv.hi) ? { lo: kept.lo, hi: kept.hi } : conv;
    d.trunc = { ...next, by: input.value, kept: { by: d.trunc.by, lo: d.trunc.lo, hi: d.trunc.hi } };
    if (had && !conv.lo && !conv.hi && !(derived.get(d.id) || {}).D) status('The bounds could not be read as the other kind while the distribution has an error; give them again.', 'error');
    refresh({ editor: true });
  },
  'ds:editStructure': (ev, input) => {
    const d = activeDist();
    if (!d) return;
    setPath(d, input.dataset.path, input.type === 'checkbox' ? input.checked : input.value);
    refresh({ editor: true });
  },
  'ds:setFamily': (ev, sel) => { const d = activeDist(); if (d) { setFamily(d, sel.value); refresh({ editor: true }); } },
  'ds:setParam': (ev, sel) => { const d = activeDist(); if (d) { setParam(d, sel.value); refresh({ editor: true }); } },
  'ds:editKnownProp': (ev, sel) => {
    const d = activeDist();
    if (!d) return;
    const i = Number(sel.dataset.path.split('.')[1]);
    d.known[i].prop = sel.value;
    if (sel.value === 'q' && !d.known[i].p) d.known[i].p = '50';
    refillKnown(d, i);
    refresh({ editor: true });
  },
  'ds:empData': (ev, ta) => {
    const d = activeDist();
    if (!d) return;
    readTyped(d, ta.value);
    refreshSoon();
  },
  'ds:empComma': (ev, cb) => {
    const d = activeDist();
    if (!d) return;
    d.emp.comma = cb.checked;
    /* read again as it was typed; values too many to show are not there to be read */
    const text = $('dsEmpData').value;
    if (text.trim()) readTyped(d, text);
    refresh();
  },
  'ds:toFit': () => {
    const d = activeDist();
    const values = d ? valuesOf(d) : [];
    if (!values.length) return;
    app.fitPanel.setData(values, d.kind === 'mc' ? `${values.length.toLocaleString('en')} draws of ${fullName(d)}` : d.dataLabel || fullName(d));
    openTab('fit');
  },
  'ds:detachData': () => { const d = activeDist(); if (d) { d.data = null; d.dataLabel = ''; d.fitInfo = null; refresh({ editor: true }); } },
  'ds:chartSetting': readChartBoxes,
  'ds:curvesCsv': () => {
    const its = items();
    const s = chartSettings();
    const top = curveRows(its, state.chart.top, s);
    const below = state.chart.bottom === 'none' ? [] : curveRows(its, state.chart.bottom, s);
    download('distribution-curves.csv', csvText(below.length ? [...top, [], ...below] : top));
  },
  /* an end typed ticks the shading, and both emptied take it off */
  'ds:shadeEnd': () => {
    $('dsShade').checked = !!($('dsSa').value.trim() || $('dsSb').value.trim());
    readChartBoxes();
  },
  'ds:statsSetting': () => {
    state.stats.digits = Number($('dsDigits').value);
    state.stats.percentiles = $('dsPercentiles').value;
    renderStatsTable($('dsStatsTable'), items(), statsSettings());
    saveSoon();
  },
  'ds:statsCopy': () => copyText(statsCsvRows(items(), statsSettings()).map((r) => r.join('\t')).join('\n'))
    .then(() => status('The table is copied.'), () => status('The browser did not let the page copy; save it as CSV instead.', 'error')),
  'ds:statsCsv': () => download('distribution-statistics.csv', csvText(statsCsvRows(items(), statsSettings()))),
});

/* ---- the column's width ---------------------------------------------------------------------------------- */

function setupResize() {
  const handle = $('dsResize');
  const root = $('dsRoot');
  const apply = (w) => { root.style.setProperty('--ds-side-width', `${w}px`); };
  if (state.sideWidth) apply(state.sideWidth);
  let start = null;
  handle.addEventListener('pointerdown', (ev) => {
    if (ev.button) return;
    start = { x: ev.clientX, w: $('dsSide').getBoundingClientRect().width };
    handle.setPointerCapture(ev.pointerId);
    handle.classList.add('active');
  });
  handle.addEventListener('pointermove', (ev) => {
    if (!start) return;
    const w = Math.min(Math.max(250, start.w + ev.clientX - start.x), Math.max(300, window.innerWidth * 0.6));
    apply(w);
    state.sideWidth = w;
  });
  const end = () => { if (start) { start = null; handle.classList.remove('active'); saveSoon(); window.dispatchEvent(new Event('resize')); } };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  // To the browser a short drag by a finger is a tap as well, and the tap goes to the nearest thing that
  // can be pressed, such as a button beside the edge. So a finger that has moved does not tap.
  let at = null, moved = 0; // where the finger was put down, and how far from there it has been
  handle.addEventListener('pointerdown', (ev) => { at = [ev.clientX, ev.clientY]; moved = 0; });
  handle.addEventListener('pointermove', (ev) => { if (at) moved = Math.max(moved, Math.hypot(ev.clientX - at[0], ev.clientY - at[1])); });
  handle.addEventListener('touchend', (ev) => { if (moved > 3 && ev.cancelable) ev.preventDefault(); });
  handle.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    ev.preventDefault();
    const w = $('dsSide').getBoundingClientRect().width + (ev.key === 'ArrowLeft' ? -20 : 20);
    state.sideWidth = Math.min(Math.max(250, w), window.innerWidth * 0.6);
    apply(state.sideWidth);
    saveSoon();
    window.dispatchEvent(new Event('resize'));
  });
}

/* ---- boot --------------------------------------------------------------------------------------------------- */

function applySettingsToControls() {
  const c = state.chart;
  $('dsTop').value = c.top;
  $('dsBottom').value = c.bottom;
  $('dsLogX').checked = !!c.logx;
  $('dsLogY').checked = !!c.logy;
  $('dsShowData').checked = !!c.showData;
  $('dsShowSamples').checked = !!c.showSamples;
  fillBins($('dsBins'), $('dsBinsValue'), c.bins);
  $('dsPmin').value = c.pmin;
  $('dsPmax').value = c.pmax;
  $('dsXmin').value = c.xmin;
  $('dsXmax').value = c.xmax;
  $('dsXname').value = c.xname;
  $('dsMarkMean').checked = c.markMean;
  $('dsMarkMedian').checked = c.markMedian;
  $('dsMarkMode').checked = c.markMode;
  $('dsMarkPct').checked = c.markPct;
  $('dsMarkP').value = c.markP;
  $('dsShade').checked = c.shade;
  $('dsSa').value = c.sa;
  $('dsSb').value = c.sb;
  marksState();
  $('dsDigits').value = String(state.stats.digits);
  $('dsPercentiles').value = state.stats.percentiles;
}

/** What the other panels need of the page. */
export const app = {
  get state() { return state; },
  items, refresh, refreshSoon, status, saveSoon, addFromPanel, runJob, stopJobs, fullName, activeDist, letterOf, replaceState, openTab, figures,
  derived: (id) => derived.get(id) || {},
  /** The most values the data box shows; a larger set is kept but not shown. */
  showDataMax: SHOW_DATA_MAX,
  redraw: () => renderPane(),
  /** A family, or one of the kinds that are none, for the selected distribution. */
  chooseFamily(value) { const d = activeDist(); if (d) { setFamily(d, value); refresh({ editor: true }); const sel = $('dsFamily'); if (sel) sel.focus({ preventScroll: true }); } },
  /** The Help at a heading or a family. */
  openHelp(id) { if (help) help.go(id); },
  /** The rank correlations asked for between the distributions' draws. */
  pairs: () => (samplePanel ? samplePanel.pairs() : []),
  /** The interval of the Calculate tab, shaded in the chart. */
  shadeInterval(a, b) {
    Object.assign(state.chart, { shade: true, sa: a, sb: b });
    if (state.chart.top !== 'pdf' && state.chart.bottom !== 'pdf') state.chart.top = 'pdf';
    applySettingsToControls();
    openTab('chart');
  },
  /** The distributions for code.js: those others are made of first, the letters left out for an error, and those still being drawn. */
  codeItems() {
    const list = [];
    const left = [];
    const pending = [];
    const letters = state.dists.map(letterOf);
    for (const d of evaluationOrder()) {
      const r = derived.get(d.id) || {};
      if (!r.D) { (r.pending ? pending : left).push(letterOf(d)); continue; }
      const mc = d.kind === 'mc' ? { expr: String(d.mc.expr).trim(), n: parseNum(d.mc.n), seed: parseNum(d.mc.seed), scheme: d.mc.scheme, pairs: app.pairs(), letters } : null;
      list.push({ letter: letterOf(d), title: distName(d), spec: r.spec, D: r.D, mc });
    }
    return { items: list, left, pending };
  },
  /** Samples in the chart, on or off, from either place that sets it. */
  setShowSamples(on) {
    state.chart.showSamples = !!on;
    $('dsShowSamples').checked = !!on;
    if (samplePanel) samplePanel.syncShow();
    saveSoon();
    renderPane();
  },
};

function boot() {
  load();
  if (!state.dists.length) state.dists = exampleDists();
  if (!state.active) state.active = state.dists[0].id;
  /* a stored state the page cannot start from is put aside, not left to stop it */
  const restart = () => {
    state = { ...initialState(), dists: exampleDists() };
    state.active = state.dists[0].id;
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* nothing kept */ }
  };
  try { applySettingsToControls(); } catch (e) { restart(); applySettingsToControls(); }
  setupResize();
  help = setupHelp(() => { if (state.tab !== 'help' || onSide()) openTab('help'); });
  KvotInfo.setup({
    topics: infoTopics(app),
    onMore: () => openTab('help'),
  });
  let fresh = false;
  try {
    fitPanel = setupFit(app);
    calcPanel = setupCalc(app);
    samplePanel = setupSample(app);
    refresh({ editor: true });
  } catch (e) {
    restart();
    applySettingsToControls();
    if (!fitPanel) fitPanel = setupFit(app); else fitPanel.reset();
    if (!calcPanel) calcPanel = setupCalc(app); else calcPanel.reset();
    if (!samplePanel) samplePanel = setupSample(app); else samplePanel.reset();
    refresh({ editor: true });
    fresh = true;
  }
  app.fitPanel = fitPanel;
  if (fresh) status('What this browser had kept for the page could not be read; the page started again.', 'error');
  document.documentElement.addEventListener('kvot-theme-change', () => { renderList(); renderPane(); });
  window.addEventListener('resize', resizeCharts);
  phone.addEventListener('change', () => renderPane());
  fullState();
  setupMenus();
  setupPictures(app);
  setupPicker(app);
  codePanel = setupCode(app);
  setupKeys({ openTab });
  /* undo and redo, but in a field the browser's own, of what is typed there */
  document.addEventListener('keydown', (ev) => {
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
    const key = ev.key.toLowerCase();
    const way = key === 'z' ? (ev.shiftKey ? 'redo' : 'undo') : key === 'y' && !ev.shiftKey ? 'redo' : '';
    if (!way || ev.target.closest('input:not([type="checkbox"], [type="radio"]), textarea, dialog')) return;
    ev.preventDefault();
    travel(way);
  });
  setupFile(app).readAddress();
}

boot();

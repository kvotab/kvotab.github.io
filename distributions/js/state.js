/* ==========================================================================
   distributions.html: THE PAGE'S STATE

   What the page keeps between visits, writes into a file and carries in a
   link: the distributions as they were typed (strings, so that a half-typed
   number stays as typed), the name of the set and what is said of it, and
   the settings of each tab. Here are its defaults and the two ways it
   leaves the page and comes back:

     setText(state)    the set as a file: everything but this browser's own
                       column width and open tab
     linkText(state)   the same for a link: of each distribution only the
                       parts its kind uses, and no data of the Fit tab
     readState(got)    any of them, or what the browser's storage held, made
                       whole: every part of the type of its default, a choice
                       one of its choices, nothing the page does not know

   What a file or a link holds is somebody else's until it is read, so
   readState takes nothing on trust. A distribution's defaults are part of
   the format: a part that is missing is read as its default, so a default
   that changes would change what an old link means.

   No page in it: tests/test-parts.mjs runs it in Node.
   ========================================================================== */

import { familyById, parameterisationsOf, KNOWN } from './families.js';
import { LETTERS, knownScheme } from './sampling.js';
import { fmtField, parseNum } from './format.js';
import { HIST_BINS } from './chart.js';
import { groupLimits } from './limits.js';

export const STATE_VERSION = 1;

/* a distribution's letter is its slot's: as many as the letters, which are as many as the sequences' dimensions */
export const MAX_DISTS = LETTERS.length;

/* the longest name of a set, and the longest note on it or on a distribution, in characters */
export const TITLE_MAX = 120;
export const NOTE_MAX = 4000;

/** The most percentiles marked on the curves, and in the table of the Calculate tab. */
export const PCTS_MAX = 12;

/** The kinds that are no family, with their words in the family list. */
export const KINDS = [
  ['empirical', 'Empirical, from data'],
  ['table', 'Table, typed in'],
  ['mix', 'Mixture of distributions'],
  ['mc', 'Monte Carlo of an expression'],
];
const KIND_IDS = ['family', ...KINDS.map(([k]) => k)];

export const letterOf = (d) => LETTERS[d.slot];

export function uid() { return 'd' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4); }

/* ---- defaults -------------------------------------------------------------------- */

/** A distribution as a new one starts, all but its slot: a stored one lacking a part takes it from here too. */
export function distDefaults() {
  return {
    id: uid(), name: '', note: '', visible: true, kind: 'family', family: 'normal', param: '', values: {},
    known: [], shift: '', trunc: { lo: '', hi: '', by: 'value' },
    data: null, limits: null, dataLabel: '', fitInfo: null,
    emp: { method: 'kde', bw: 'silverman', bwValue: '', log: false, bins: 'sturges', binCount: '', comma: false },
    table: { mode: 'cdf', text: '0 0\n1 0.25\n3 0.75\n4 1', comma: false },
    mix: { weights: {} },
    mc: { expr: '', n: '10000', seed: '1', scheme: 'random', method: 'kde' },
  };
}

/** The fields of a parameterisation filled in from canonical parameters. */
export function valuesFor(par, params, previous) {
  const out = {};
  let v;
  try { v = par.from(params, previous ? Object.fromEntries(Object.entries(previous).map(([k, x]) => [k, parseNum(x)])) : undefined); } catch (e) { v = {}; }
  for (const f of par.fields) out[f.key] = fmtField(v[f.key]);
  return out;
}

/** A new distribution in the first slot the others leave free, or null when every slot is taken. */
export function blankDist(dists, kind = 'family', family = 'normal') {
  const taken = new Set(dists.map((d) => d.slot));
  let slot = 0;
  while (taken.has(slot)) slot++;
  if (slot >= MAX_DISTS) return null;
  const fam = familyById(family) || familyById('normal');
  const par = parameterisationsOf(fam)[0];
  return { ...distDefaults(), slot, kind, family: fam.id, param: par.id, values: { [par.id]: valuesFor(par, fam.defaults) } };
}

export function initialState() {
  return {
    v: STATE_VERSION, dists: [], active: null, tab: 'chart', sideWidth: null,
    about: { title: '', text: '' },
    chart: {
      top: 'pdf', bottom: 'cdf', logx: false, logy: false, logyBelow: false, showData: true, showSamples: false,
      pmin: '0.1', pmax: '99.9', xmin: '', xmax: '', bins: { rule: 'fd', value: '' },
      markMean: false, markMedian: false, markMode: false, markPct: false, markP: '5, 95',
      shade: false, sa: '', sb: '', xname: '',
    },
    stats: { digits: 5, percentiles: '1, 5, 10, 25, 50, 75, 90, 95, 99' },
    fit: {
      from: 'values', text: '', fileLabel: '', comma: false, column: -1, limits: 'limits',
      kind: 'auto', mle: true, mom: false, criterion: 'aic', trials: '', families: null, allFits: false, measures: false,
      plot: 'pdf', plotLogx: false, bins: { rule: 'fd', value: '' }, bootN: '999', bootSeed: '1',
      points: '', pointsComma: false, pointsLogx: false,
    },
    calc: { x: '', a: '', b: '', pcts: '0.1, 2.5, 50, 97.5, 99.9', cover: '95', t: '', level: '95', cx: null, cy: null, mcExpr: '', mcN: '10000', mcSeed: '1', mcScheme: 'random' },
    sample: { n: '1000', scheme: 'random', seed: '1', skip: [], corr: [] },
  };
}

/** The page as a first visit finds it: a lognormal and the gamma with the
 *  same mean and standard deviation, to show that two numbers do not fix a
 *  shape. */
export function exampleDists() {
  const dists = [];
  const a = blankDist(dists, 'family', 'lognormal');
  a.param = 'gm-gsd';
  a.values = { 'gm-gsd': { gm: '10', gsd: '2' } };
  dists.push(a);
  const s2 = Math.log(2) ** 2;
  const mean = 10 * Math.exp(s2 / 2);
  const sd = mean * Math.sqrt(Math.expm1(s2));
  const b = blankDist(dists, 'family', 'gamma');
  b.param = 'mean-sd';
  b.values = { 'mean-sd': { mean: fmtField(mean), sd: fmtField(sd) } };
  dists.push(b);
  return dists;
}

/** Whether a state holds nothing of the reader's own: the two distributions of a first visit, unchanged, nothing said of them and no data to fit. */
export function isExample(state) {
  const bare = (dists) => JSON.stringify(dists.map((d) => { const { id, ...rest } = leanDist(d); return rest; }));
  return bare(state.dists) === bare(exampleDists()) && ![state.fit.text, state.fit.points, state.about.title, state.about.text].some((t) => t.trim());
}

/* ---- reading ---------------------------------------------------------------------- */

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
/* what a field holds is text, whatever was stored */
const text = (v) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const oneOf = (v, list, def) => (list.includes(v) ? v : def);
/* every stored setting takes the type of its default (text stays text, a
   number written as one becomes text, anything else the default) */
const like = (def, v) => {
  if (typeof def === 'string') return typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : def;
  if (typeof def === 'boolean') return typeof v === 'boolean' ? v : def;
  if (typeof def === 'number') return typeof v === 'number' && Number.isFinite(v) ? v : def;
  return typeof v === 'string' ? v : def;   // a distribution's id, or none
};

/* Numbers by name, and nothing else: parameters, standard errors. */
function numbersOf(o) {
  const out = Object.fromEntries(Object.entries(obj(o)).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)));
  return Object.keys(out).length ? out : null;
}

/* Where a fitted distribution came from, or null. */
function readFitInfo(f) {
  const g = obj(f);
  if (!['mle', 'mom', 'points'].includes(g.method)) return null;
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return { method: g.method, n: num(g.n), limits: num(g.limits), logL: num(g.logL), aic: num(g.aic), rms: num(g.rms), se: numbersOf(g.se), params: numbersOf(g.params) };
}

/* The values of some data known only as limits (limits.js), or null. */
function readLimits(list) {
  if (!Array.isArray(list)) return null;
  const good = (l) => l && typeof l === 'object' && ['<', '≤', '>', '≥'].includes(l.sign) && Number.isFinite(l.at) && Number.isInteger(l.n) && l.n > 0 && l.n <= 1e7;
  return groupLimits(list.filter(good));
}

/** A stored distribution with any part it lacks filled in, an unknown family replaced and what the page does not know left out. */
export function repairDist(d) {
  const blank = distDefaults();
  const part = (name) => {
    const g = obj(d[name]);
    return Object.fromEntries(Object.entries(blank[name]).map(([k, def]) => [k, k in g ? like(def, g[k]) : def]));
  };
  const kept = obj(obj(d.trunc).kept);
  const out = {
    ...blank,
    id: typeof d.id === 'string' && d.id ? d.id.slice(0, 80) : blank.id,
    slot: d.slot,
    name: text(d.name).slice(0, 200),
    note: text(d.note).slice(0, NOTE_MAX),
    visible: d.visible !== false,
    kind: oneOf(d.kind, KIND_IDS, 'family'),
    family: d.family, param: d.param, values: obj(d.values),
    shift: text(d.shift),
    trunc: {
      lo: text(obj(d.trunc).lo), hi: text(obj(d.trunc).hi), by: obj(d.trunc).by === 'percentile' ? 'percentile' : 'value',
      ...(kept.by === 'value' || kept.by === 'percentile' ? { kept: { by: kept.by, lo: text(kept.lo), hi: text(kept.hi) } } : {}),
    },
    dataLabel: text(d.dataLabel),
    fitInfo: readFitInfo(d.fitInfo),
    emp: part('emp'), table: part('table'), mc: part('mc'),
  };
  out.table.mode = out.table.mode === 'pmf' ? 'pmf' : 'cdf';
  out.table.text = text(obj(d.table).text ?? blank.table.text);
  out.mc.scheme = knownScheme(out.mc.scheme);
  for (const k of ['expr', 'n', 'seed']) if (k in obj(d.mc)) out.mc[k] = text(d.mc[k]);
  /* the parts of a mixture: a weight, as typed, for a letter */
  const weights = obj(obj(d.mix).weights);
  out.mix = { weights: Object.fromEntries(Object.entries(weights).filter(([l]) => l.length === 1 && LETTERS.includes(l)).map(([l, w]) => [l, text(w)])) };
  if (!familyById(out.family)) { out.family = 'normal'; out.param = ''; out.values = {}; }
  const pars = parameterisationsOf(familyById(out.family));
  if (!pars.find((p) => p.id === out.param)) out.param = pars[0].id;
  out.values = Object.fromEntries(Object.entries(out.values).filter(([k]) => pars.some((p) => p.id === k)).map(([k, v]) => [k, Object.fromEntries(Object.entries(obj(v)).map(([f, x]) => [f, text(x)]))]));
  if (out.param !== KNOWN && !out.values[out.param]) out.values[out.param] = valuesFor(pars.find((p) => p.id === out.param), familyById(out.family).defaults);
  out.known = Array.isArray(d.known) ? d.known.filter((r) => r && typeof r === 'object' && typeof r.prop === 'string').map((r) => ({ prop: r.prop, p: text(r.p), value: text(r.value) })) : [];
  out.data = Array.isArray(d.data) ? d.data.filter(Number.isFinite) : null;
  out.limits = out.data && out.data.length ? readLimits(d.limits) : null;
  const last = numbersOf(d._lastParams);
  if (last) out._lastParams = last;
  return out;
}

/* One rank correlation asked for between two distributions' draws, or null. */
function readPair(p) {
  const g = obj(p);
  const isLetter = (l) => typeof l === 'string' && l.length === 1 && LETTERS.includes(l);
  return isLetter(g.a) && isLetter(g.b) ? { a: g.a, b: g.b, r: text(g.r) } : null;
}

/**
 * A stored state, a set opened from a file or one a link brought, made
 * whole; null when it is none. Built aside: one that fails half way leaves
 * the caller's as it was.
 *
 * @param {*} got   the parsed JSON
 * @returns {?Object}
 */
export function readState(got) {
  if (!got || typeof got !== 'object' || got.v !== STATE_VERSION || !Array.isArray(got.dists)) return null;
  const base = initialState();
  const section = (name) => {
    const g = obj(got[name]);
    return Object.fromEntries(Object.entries(base[name]).map(([k, def]) => [k, k in g ? like(def, g[k]) : def]));
  };
  const next = {
    ...base,
    active: typeof got.active === 'string' ? got.active : null,
    tab: oneOf(got.tab, ['chart', 'stats', 'sample', 'fit', 'calc', 'help'], 'chart'),
    sideWidth: Number.isFinite(got.sideWidth) && got.sideWidth > 0 ? got.sideWidth : null,
    about: section('about'), chart: section('chart'), stats: section('stats'), fit: section('fit'), calc: section('calc'), sample: section('sample'),
  };
  next.about = { title: next.about.title.slice(0, TITLE_MAX), text: next.about.text.slice(0, NOTE_MAX) };
  next.sample.scheme = knownScheme(next.sample.scheme);
  next.calc.mcScheme = knownScheme(next.calc.mcScheme);
  /* a histogram's bins: a rule, or a number or width typed */
  const binsOf = (b) => ({ rule: oneOf(obj(b).rule, HIST_BINS.map(([k]) => k), 'fd'), value: typeof obj(b).value === 'string' ? obj(b).value : '' });
  next.chart.bins = binsOf(obj(got.chart).bins);
  next.fit.bins = binsOf(obj(got.fit).bins);
  const skip = obj(got.sample).skip;
  next.sample.skip = Array.isArray(skip) ? skip.filter((x) => typeof x === 'string') : [];
  const corr = obj(got.sample).corr;
  next.sample.corr = Array.isArray(corr) ? corr.map(readPair).filter(Boolean).slice(0, 120) : [];
  const FNS = ['pdf', 'cdf', 'sf', 'quantile', 'hazard'];
  next.chart.top = oneOf(next.chart.top, FNS, base.chart.top);
  next.chart.bottom = oneOf(next.chart.bottom, [...FNS, 'none'], base.chart.bottom);
  /* one setting was both charts' */
  if (!('logyBelow' in obj(got.chart))) next.chart.logyBelow = next.chart.logy;
  /* the shading was a setting of the Calculate tab, between its a and b */
  if (obj(got.calc).shade === true && !('shade' in obj(got.chart))) Object.assign(next.chart, { shade: true, sa: next.calc.a, sb: next.calc.b });
  next.stats.digits = oneOf(next.stats.digits, [3, 4, 5, 6, 8, 10, 15], base.stats.digits);
  next.fit.from = oneOf(next.fit.from, ['values', 'percentiles'], 'values');
  next.fit.kind = oneOf(next.fit.kind, ['auto', 'continuous', 'discrete'], 'auto');
  next.fit.plot = oneOf(next.fit.plot, ['pdf', 'cdf', 'pp', 'qq'], 'pdf');
  next.fit.column = Number.isInteger(next.fit.column) && next.fit.column >= 0 ? next.fit.column : -1;
  next.fit.limits = oneOf(next.fit.limits, ['limits', 'half', 'none'], 'limits');
  const fams = obj(got.fit).families;
  const names = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : null);
  next.fit.families = fams && typeof fams === 'object' && !Array.isArray(fams) ? { continuous: names(fams.continuous), discrete: names(fams.discrete) } : null;
  const slots = new Set();
  const ids = new Set();
  next.dists = got.dists
    .filter((d) => d && typeof d === 'object' && Number.isInteger(d.slot) && d.slot >= 0 && d.slot < MAX_DISTS && !slots.has(d.slot) && slots.add(d.slot))
    .map(repairDist)
    .sort((a, b) => a.slot - b.slot);
  /* two with one id could not be told apart */
  for (const d of next.dists) { while (ids.has(d.id)) d.id = uid(); ids.add(d.id); }
  if (!next.dists.find((d) => d.id === next.active)) next.active = next.dists.length ? next.dists[0].id : null;
  return next;
}

/* ---- leaving the page --------------------------------------------------------------- */

/* A distribution without what is only the page's own while it works (a
   name with an underscore), all but the parameters its known values were
   last solved to, which the next search starts from. */
function plainDist(d) {
  const { _cycle, ...rest } = d;
  return rest;
}

/** A distribution with only the parts its kind uses. */
export function leanDist(d) {
  const out = { id: d.id, slot: d.slot, kind: d.kind };
  if (d.name) out.name = d.name;
  if (d.note) out.note = d.note;
  if (!d.visible) out.visible = false;
  if (String(d.shift).trim()) out.shift = d.shift;
  if (String(d.trunc.lo).trim() || String(d.trunc.hi).trim()) out.trunc = { lo: d.trunc.lo, hi: d.trunc.hi, by: d.trunc.by };
  if (d.kind === 'family') {
    out.family = d.family;
    out.param = d.param;
    if (d.values[d.param]) out.values = { [d.param]: d.values[d.param] };
    if (d.param === KNOWN) { out.known = d.known; if (d._lastParams) out._lastParams = d._lastParams; }
    if (d.fitInfo) out.fitInfo = d.fitInfo;
  }
  if (d.kind === 'empirical') out.emp = d.emp;
  if (d.kind === 'table') out.table = d.table;
  if (d.kind === 'mix') out.mix = d.mix;
  if (d.kind === 'mc') out.mc = d.mc;
  if ((d.kind === 'empirical' || d.kind === 'family') && d.data && d.data.length) {
    out.data = d.data;
    if (d.limits && d.kind === 'family') out.limits = d.limits;
    if (d.dataLabel) out.dataLabel = d.dataLabel;
  }
  return out;
}

/* Stands for a list of data while the rest is written with a line for each part; no key or name on the page starts with a zero character. */
const MARK = `${String.fromCharCode(0)}list `;

/** The set as the text of a file: JSON, a line for each setting and one for each list of data. */
export function setText(state) {
  const { sideWidth, tab, ...rest } = state;
  const lists = [];
  const marked = JSON.stringify({ ...rest, dists: state.dists.map(plainDist) }, (key, v) => {
    if ((key === 'data' || key === 'limits') && Array.isArray(v)) { lists.push(JSON.stringify(v)); return `${MARK}${lists.length - 1}`; }
    return v;
  }, 1);
  return `${marked.replace(/"\\u0000list (\d+)"/g, (m, i) => lists[Number(i)] ?? m)}\n`;
}

/**
 * The set as the text a link carries: its name, the distributions with only
 * what their kinds use, named by their letters, and the settings of what is
 * drawn, listed and sampled.
 */
export function linkText(state) {
  const nameOf = new Map(state.dists.map((d) => [d.id, letterOf(d)]));
  const { skip, ...sample } = state.sample;
  return JSON.stringify({
    v: STATE_VERSION,
    ...(state.about.title || state.about.text ? { about: state.about } : {}),
    active: nameOf.get(state.active) || null,
    dists: state.dists.map((d) => ({ ...leanDist(d), id: letterOf(d) })),
    chart: state.chart, stats: state.stats,
    sample: { ...sample, skip: skip.map((id) => nameOf.get(id)).filter(Boolean) },
  });
}

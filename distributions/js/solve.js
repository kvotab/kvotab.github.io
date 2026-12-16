/* ==========================================================================
   distributions.html: A DISTRIBUTION FROM KNOWN VALUES

   "Any two known values": the member of a family with, say, a mean of 5 and
   a 95th percentile of 20. As many values as the family has free
   parameters, each a property (mean, median, mode, SD, variance, CV, a
   percentile, geometric mean or SD); the parameters are found by
   Nelder-Mead on the squared relative misses from several starts, then
   polished by Newton's method until the values are met to about twelve
   figures. When no member of the family has the values (a lognormal whose
   mean is below its median), the nearest is reported, not used. With a
   shift the values are those of the shifted distribution, X + shift. A
   mean, median, mode, percentile or geometric mean outside where the
   family's members lie is refused before any search.

   Also here: the member of a family nearest a distribution, which a switch
   of family starts from.
   ========================================================================== */

import { makeDistribution } from './dist.js';
import { fixedKeys, reachOf } from './families.js';
import { fmtField } from './format.js';
import { propertyById } from './kit.js';
import { nelderMead, newtonSystem } from './numeric.js';
import { TIME_UP, withDeadline } from './special.js';

/* The properties that say where a distribution lies, and of them the ones
   a shift moves by its own amount (a geometric mean is not one). */
const WHERE = ['mean', 'median', 'mode', 'q', 'gm'];
const MOVED_BY_SHIFT = ['mean', 'median', 'mode', 'q'];

/** The time the page gives a search for known values, in milliseconds. */
export const KNOWN_TIME_MS = 2000;

/* A time in seconds, for a message. */
function seconds(ms) {
  const s = +(ms / 1000).toPrecision(3);
  return `${s} second${s === 1 ? '' : 's'}`;
}

/**
 * A property of a distribution: closed forms first, the evaluated statistics
 * after. D is the distribution with the shift; params are the family's
 * own, before it.
 */
export function propertyValue(fam, D, params, row, shift = 0) {
  const has = (name) => typeof fam[name] === 'function';
  const closed = (name) => (has(name) ? fam[name](params) : undefined);
  const lazy = () => D.stats();
  const moved = (v) => (v === undefined ? undefined : v + shift);
  switch (row.prop) {
    case 'mean': { const v = moved(closed('mean')); return v !== undefined ? v : lazy().mean; }
    case 'median': { const v = moved(closed('median')); return v !== undefined ? v : D.quantile(0.5); }
    case 'mode': { const v = moved(closed('mode')); return v !== undefined ? v : lazy().mode; }
    case 'var': { const v = closed('variance'); return v !== undefined ? v : lazy().variance; }
    case 'sd': { const v = closed('variance'); return Math.sqrt(v !== undefined ? v : lazy().variance); }
    case 'cv': {
      const m = moved(closed('mean')); const v = closed('variance');
      const mm = m !== undefined ? m : lazy().mean;
      const vv = v !== undefined ? v : lazy().variance;
      return Math.sqrt(vv) / Math.abs(mm);
    }
    case 'q': return D.quantile(row.p / 100);
    /* the logarithms of shifted values have no closed form */
    case 'gm': { const lm = !shift && has('logMoments') ? fam.logMoments(params) : null; return lm ? Math.exp(lm[0]) : lazy().gm; }
    case 'gsd': { const lm = !shift && has('logMoments') ? fam.logMoments(params) : null; return lm ? Math.exp(Math.sqrt(lm[1])) : lazy().gsd; }
    default: return NaN;
  }
}

/* 1st, 2nd, 3rd, 4th, 11th to 13th, 21st, 0.1st, 2.5th: by the last figure, as said */
function ordinal(v) {
  const s = String(v);
  return s + (/1[123]$/.test(s) ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[s.slice(-1)] || 'th');
}

/** The label of a known-value row, as a message names it. */
export function rowLabel(row) {
  if (row.prop === 'q') return `the ${ordinal(+row.p)} percentile`;
  const p = propertyById(row.prop);
  return p ? `the ${p.label.toLowerCase()}` : row.prop;
}

/** The same, to begin a sentence. */
function rowLabelCapital(row) {
  const label = rowLabel(row);
  return label[0].toUpperCase() + label.slice(1);
}

/* A family's name in running text: "gamma", "inverse Gaussian", but "Weibull" and "F" */
function familyName(fam) {
  const label = fam.label;
  return /^(?:[A-Z]+\b|Pareto|Weibull|Gumbel|Cauchy|Laplace|Student|Rayleigh)/.test(label) ? label : label[0].toLowerCase() + label.slice(1);
}

/* Why a row's value of where the distribution lies is none of the family's
   members', moved by the shift, or ''. `reach` is where the members lie,
   before the shift. A mode can be at an end (a gamma's, for a shape of 1 or
   less); the other values lie strictly inside. */
function outsideReach(fam, row, [lo, hi], shift) {
  const low = lo + shift;
  const high = hi + shift;
  const v = row.value;
  const mode = row.prop === 'mode';
  if (mode ? v >= low && v <= high : v > low && v < high) return '';
  const n = fmtField;
  const both = Number.isFinite(low) && Number.isFinite(high);
  const must = both ? (mode ? `must be from ${n(low)} to ${n(high)}` : `must be between ${n(low)} and ${n(high)}`)
    : Number.isFinite(low) ? (mode ? `cannot be below ${n(low)}` : `must be above ${n(low)}`)
      : (mode ? `cannot be above ${n(high)}` : `must be below ${n(high)}`);
  const lies = both ? `between ${n(lo)} and ${n(hi)}` : Number.isFinite(lo) ? `above ${n(lo)}` : `below ${n(hi)}`;
  /* with fixed parameters (beta's ends) the members lie there only here */
  const here = fixedKeys(fam).length ? ' here' : '';
  const moved = shift ? `, and the shift moves it by ${n(shift)}` : '';
  return `${rowLabelCapital(row)} ${must}: every ${familyName(fam)} distribution${here} lies ${lies}${moved}.`;
}

/**
 * The parameters of the member of fam whose properties are the rows'.
 *
 * @param {Object} fam
 * @param {Array<{prop: string, p?: number, value: number}>} rows
 * @param {Object} p0   the current parameters (a start, and the fixed ones)
 * @param {number} [shift]   added to every value: the rows describe X + shift
 * @param {{timeMs?: number}} [opts]   timeMs: how long the search may take
 *   (unlimited when not given); one cut short says so, with the nearest
 *   member it found
 * @returns {Object} canonical parameters (before the shift); when no member
 *   is found, the error thrown has the nearest one tried as `closest` and,
 *   when there was time for them, its values of the rows as `closestValues`
 */
export function solveKnown(fam, rows, p0, shift = 0, { timeMs = Infinity } = {}) {
  if (!fam.free) throw new Error('This family cannot be given by known values.');
  const k = fam.free.keys.length;
  if (rows.length !== k) throw new Error(`Give ${k} value${k > 1 ? 's' : ''}.`);
  const seen = new Set();
  for (const row of rows) {
    if (!Number.isFinite(row.value)) throw new Error(`Give a value for ${rowLabel(row)}.`);
    if (row.prop === 'q' && !(row.p > 0 && row.p < 100)) throw new Error('A percentile must be between 0 and 100.');
    const prop = propertyById(row.prop);
    if (prop && prop.domain === 'pos' && !(row.value > 0)) throw new Error(`${rowLabelCapital(row)} must be above zero.`);
    if (prop && prop.domain === 'gt1' && !(row.value > 1)) throw new Error('The geometric SD must be above 1.');
    const key = row.prop === 'q' ? `q${row.p}` : row.prop;
    if (seen.has(key)) throw new Error(`${rowLabelCapital(row)} is given twice.`);
    seen.add(key);
  }
  /* The scale a miss is measured against: the value itself, or for a value
     at zero the spread the other values imply. */
  const spread = (() => {
    const loc = rows.filter((r) => WHERE.includes(r.prop)).map((r) => r.value);
    const sd = rows.find((r) => r.prop === 'sd');
    const v = rows.find((r) => r.prop === 'var');
    if (sd) return sd.value;
    if (v) return Math.sqrt(v.value);
    if (loc.length > 1) return Math.max(...loc) - Math.min(...loc);
    return Math.max(1e-300, ...loc.map(Math.abs));
  })();
  const scales = rows.map((r) => Math.abs(r.value) > 0 ? Math.abs(r.value) : spread || 1);
  const fixed = {};
  for (const key of fixedKeys(fam)) fixed[key] = p0 && Number.isFinite(p0[key]) ? p0[key] : fam.defaults[key];
  const base = { ...fam.defaults, ...fixed };
  /* fixed parameters no member can have (beta's ends the wrong way round) */
  const invalid = fam.validate ? fam.validate(base) : '';
  if (invalid) throw new Error(invalid);
  /* A value of where the distribution lies, outside where the members lie:
     a search would head for ever more extreme members, for seconds */
  const reach = reachOf(fam, base);
  for (const row of rows) {
    const why = WHERE.includes(row.prop) ? outsideReach(fam, row, reach, shift) : '';
    if (why) throw new Error(why);
  }
  /* The time is looked at before each evaluation, and within one by the
     special functions' long loops (one at extreme parameters can take
     minutes); they throw TIME_UP when it is up */
  let deadline = performance.now() + timeMs;
  let outOfTime = false;
  const inTime = () => {
    if (performance.now() > deadline) throw TIME_UP;
  };
  /* the rows' values of the member at z, or null */
  const values = (z) => {
    let params;
    try { params = { ...base, ...fam.free.from(z, base), ...fixed }; } catch (e) { return null; }
    let D;
    try { D = makeDistribution({ family: fam.id, params, shift }); } catch (e) { if (e === TIME_UP) throw e; return null; }
    const v = [];
    for (const row of rows) {
      const x = propertyValue(fam, D, params, row, shift);
      if (!Number.isFinite(x)) return null;
      v.push(x);
    }
    return v;
  };
  const misses = (v) => v.map((x, i) => (x - rows[i].value) / scales[i]);
  const residual = (z) => {
    const v = values(z);
    return v && misses(v);
  };
  let nearest = null;   // the best point tried, for a search cut short
  const cost = (z) => {
    inTime();
    const r = residual(z);
    const c = r ? r.reduce((a, b) => a + b * b, 0) : Infinity;
    if (!nearest || c < nearest.f) nearest = { x: z.slice(), f: c };
    return c;
  };
  const starts = [];
  const add = (p) => {
    try {
      const q = { ...base, ...p, ...fixed };
      if (fam.validate && fam.validate(q)) return;
      const z = fam.free.to(q);
      if (z.every(Number.isFinite)) starts.push(z);
    } catch (e) { /* not a start */ }
  };
  /* the starts are placed by the values before the shift */
  const unshifted = shift ? rows.map((r) => (MOVED_BY_SHIFT.includes(r.prop) ? { ...r, value: r.value - shift } : r)) : rows;
  if (p0) add(p0);
  add(fam.defaults);
  add(scaledDefaults(fam, unshifted));
  for (const p of rangeStarts(fam, unshifted)) add(p);
  /* Each start is searched until the values are met (a cost of 1e-20), or
     until the search stops getting nearer, which is where it ends when no
     member has the values */
  let best = null;
  try {
    withDeadline(deadline, () => {
      for (const z0 of starts) {
        if (!Number.isFinite(cost(z0))) continue;
        const got = nelderMead(cost, z0, { maxIter: 500 * k, ftol: 1e-20, xtol: 1e-12, fTarget: 1e-20, stall: 50 * k });
        if (!best || got.f < best.f) best = got;
        if (best.f < 1e-20) break;
      }
    });
  } catch (e) {
    if (e !== TIME_UP) throw e;
    outOfTime = true;
    if (nearest && (!best || nearest.f < best.f)) best = nearest;
  }
  const name = familyName(fam);
  const notFound = () => `No ${name} distribution with these values was found within ${seconds(timeMs)}.`;
  if (!best || !Number.isFinite(best.f)) throw new Error(outOfTime ? notFound() : `No ${name} distribution has these values.`);
  /* Newton's method from the best point found (a search cut short gives it
     a quarter of its time again), then the values there, with a quarter of
     the time of their own */
  if (outOfTime) deadline = performance.now() + timeMs / 4;
  let z = best.x;
  try {
    const polished = withDeadline(deadline, () => newtonSystem((x) => { inTime(); return residual(x) || new Array(k).fill(NaN); }, best.x, { tol: 1e-15 }));
    if (Number.isFinite(polished.norm) && polished.norm * polished.norm <= best.f) z = polished.x;
  } catch (e) {
    if (e !== TIME_UP) throw e;
    outOfTime = true;
  }
  let v = null;
  try {
    v = withDeadline(performance.now() + timeMs / 4, () => values(z));
  } catch (e) {
    if (e !== TIME_UP) throw e;
    outOfTime = true;
  }
  const r = v && misses(v);
  const params = { ...base, ...fam.free.from(z, base), ...fixed };
  const miss = r ? Math.max(...r.map(Math.abs)) : Infinity;
  if (!(miss < 1e-9)) {
    const err = new Error(outOfTime ? notFound() : `No ${name} distribution has exactly these values.`);
    err.closest = params;
    if (v) err.closestValues = v;
    throw err;
  }
  return params;
}

/**
 * The member of fam nearest the distribution `previous` (dist.js's), which a
 * switch of family starts from: the one with the same mean and SD (the mean
 * alone for a family of one parameter, and the median as well for one of
 * three). The family's defaults when it has no such member, or when the one
 * it has is a spike with a long tail: its middle half, measured in its SD,
 * under a thousandth of the distribution's (a gamma with the mean and SD of
 * a normal centred near 0 has nearly all of it next to 0). `shift` is the
 * one the new member will have, so it matches the values before it.
 */
export function matchFamily(fam, previous, shift = 0, { timeMs = Infinity } = {}) {
  const p0 = { ...fam.defaults };
  if (!previous) return p0;
  const st = previous.stats();
  const mean = st.mean - shift;
  const sd = st.sd;
  if (!(Number.isFinite(mean) && Number.isFinite(sd) && sd > 0)) return p0;
  if (fam.kind === 'continuous' && fam.free) {
    const k = fam.free.keys.length;
    const rows = [{ prop: 'mean', value: mean }, { prop: 'sd', value: sd }, { prop: 'median', value: st.median - shift }].slice(0, k);
    if (rows.length < k) return p0;
    let params;
    try { params = solveKnown(fam, rows, p0, 0, { timeMs }); } catch (e) { return p0; }
    const bulk = (D, sdOf) => (D.quantile(0.75) - D.quantile(0.25)) / sdOf;
    try {
      const was = bulk(previous, sd);
      const now = withDeadline(performance.now() + timeMs, () => { const D = makeDistribution({ family: fam.id, params }); return bulk(D, propertyValue(fam, D, params, { prop: 'sd' })); });
      if (was > 0 && !(now >= 1e-3 * was)) return p0;
    } catch (e) { return p0; }
    return params;
  }
  if (fam.kind === 'discrete' && mean > 0) {
    try {
      if (fam.id === 'poisson') return { lambda: mean };
      if (fam.id === 'geometric') return { p: 1 / (1 + mean) };
      if (fam.id === 'negbinomial' && sd * sd > mean) return { r: mean * mean / (sd * sd - mean), p: mean / (sd * sd) };
      if (fam.id === 'binomial' && sd * sd < mean) { const p = 1 - sd * sd / mean; const n = Math.max(1, Math.round(mean / p)); return { n, p: Math.min(1, mean / n) }; }
    } catch (e) { /* defaults */ }
  }
  return p0;
}

/* Starts for the families given by their ends and corners (a, c, b, d):
   the corners spread around the values given, at three widths, in the
   logarithms for a log shape. Started from defaults far from the values, a
   search over corners ends on a boundary. */
function rangeStarts(fam, rows) {
  const keys = fam.params.map((p) => p.key);
  if (!keys.includes('a') || !keys.includes('b')) return [];
  const logShape = fam.support(fam.defaults)[0] >= 0 && /^log/.test(fam.id);
  const where = rows.filter((r) => WHERE.includes(r.prop)).map((r) => r.value);
  if (!where.length || (logShape && where.some((v) => !(v > 0)))) return [];
  const tx = logShape ? Math.log : (v) => v;
  const back = logShape ? Math.exp : (v) => v;
  const vals = where.map(tx).sort((p, q) => p - q);
  const lo = vals[0];
  const hi = vals[vals.length - 1];
  const sdRow = rows.find((r) => r.prop === 'sd');
  const spread = hi > lo ? hi - lo : (sdRow && !logShape ? 4 * sdRow.value : Math.max(Math.abs(lo), 1));
  const mode = rows.find((r) => r.prop === 'mode');
  const mid = mode ? tx(mode.value) : vals[Math.floor(vals.length / 2)];
  const out = [];
  for (const k of [0.25, 1, 3]) {
    const a = lo - k * spread;
    const b = hi + k * spread;
    const c = Math.min(b - 1e-9 * (b - a), Math.max(a + 1e-9 * (b - a), mid));
    const p = { a: back(a), b: back(b), c: back(c) };
    if (keys.includes('d')) Object.assign(p, { b: back(mid - spread / 4), c: back(mid + spread / 4), d: back(b) });
    out.push(p);
  }
  return out;
}

/* The defaults moved to where the values are: a start nearer than the
   defaults when the values are far from them. */
function scaledDefaults(fam, rows) {
  const loc = rows.find((r) => WHERE.includes(r.prop));
  const out = { ...fam.defaults };
  if (!loc) return out;
  for (const def of fam.params) {
    if (def.domain === 'real' && /^(mu|x0)$/.test(def.key)) out[def.key] = loc.value;
    if (def.domain === 'pos' && /^(theta|lambda|sigma|beta|s|b|gamma|alpha|xm)$/.test(def.key) && loc.value > 0 && fam.support(fam.defaults)[0] >= 0) {
      out[def.key] = fam.defaults[def.key] * loc.value;
    }
  }
  return out;
}

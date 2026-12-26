/* ==========================================================================
   distributions.html: A DISTRIBUTION IN WORDS

   What a distribution is called when nobody has named it, how it is given,
   and where a fitted one came from: for the list, the editor and the report.

     kindLabel(d)     its family, or what it is made of
     givenWords(d)    how it is given, as it was typed
     wholeWords(d)    both: all that is needed to have it again
     fitWords(d, D)   what it was fitted to, and whether it still is the fit

   No page in it: tests/test-parts.mjs runs it in Node.
   ========================================================================== */

import { familyById, parameterisationsOf, fixedKeys, KNOWN } from './families.js';
import { propertyById, symbolOf } from './kit.js';
import { EMPIRICAL_METHODS, BANDWIDTH_RULES, BIN_RULES } from './empirical.js';
import { SCHEME_SHORT } from './sampling.js';
import { fmt, parseNum, parsePairs } from './format.js';

/* Two numbers the same to nine figures. */
export const closeTo = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b), 1e-300);

const typed = (v) => String(v ?? '').trim();
const list = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);
const count = (n) => n.toLocaleString('en');

/** The parameters of a distribution, and its shift: 'μ = 1, σ = 2'. */
export function describeParams(D, sig = 4) {
  if (!D) return '';
  const parts = D.family ? D.family.params.map((p) => `${symbolOf(p)} = ${fmt(D.params[p.key], sig)}`) : [];
  if (D.shift) parts.push(`shifted by ${fmt(D.shift, sig)}`);
  return parts.join(', ');
}

/** The letters a mixture has a weight for that is not zero. */
export function mixLetters(d) {
  return Object.keys(d.mix.weights).filter((l) => typed(d.mix.weights[l]) !== '' && parseNum(d.mix.weights[l]) !== 0).sort();
}

const labelIn = (choices, key) => (choices.find(([k]) => k === key) || ['', ''])[1];

/** A distribution's family, or what it is made of. */
export function kindLabel(d) {
  if (d.kind === 'empirical') return `Empirical (${(labelIn(EMPIRICAL_METHODS, d.emp.method) || 'interpolated').split(' (')[0].toLowerCase()})`;
  if (d.kind === 'table') return d.table.mode === 'pmf' ? 'Probability table' : 'Cumulative table';
  if (d.kind === 'mix') { const l = mixLetters(d); return l.length ? `Mixture of ${list(l)}` : 'Mixture'; }
  if (d.kind === 'mc') return d.mc.expr ? `Monte Carlo: ${d.mc.expr}` : 'Monte Carlo';
  const fam = familyById(d.family);
  return fam ? fam.label : 'Distribution';
}

/* How many rows of a table are written out. */
const TABLE_ROWS = 24;

/** How a distribution is given: what was typed, or chosen, for it. */
export function givenWords(d) {
  const out = [];
  if (d.kind === 'family') {
    const fam = familyById(d.family);
    const par = parameterisationsOf(fam).find((p) => p.id === d.param) || parameterisationsOf(fam)[0];
    const values = d.values[par.id] || {};
    const label = (key) => (fam.params.find((p) => p.key === key) || { label: key }).label;
    if (par.id === KNOWN) {
      const known = d.known.map((r) => `${r.prop === 'q' ? `the ${typed(r.p)} % percentile` : (propertyById(r.prop) || { label: r.prop }).label.toLowerCase()} ${typed(r.value)}`);
      out.push(`solved for ${list([...known, ...fixedKeys(fam).map((key) => `${label(key)} ${typed(values[key])}`)])}`);
    } else out.push(par.fields.map((f) => `${f.label} ${typed(values[f.key])}`).join(', '));
  }
  if (d.kind === 'empirical') {
    const n = (d.data || []).length;
    out.push(`${count(n)} value${n === 1 ? '' : 's'}${d.dataLabel ? ` (${d.dataLabel})` : ''}`);
    if (d.emp.method === 'kde') out.push(`bandwidth ${d.emp.bw === 'given' ? typed(d.emp.bwValue) : `by ${labelIn(BANDWIDTH_RULES, d.emp.bw).split(':')[0]}’s rule`}${d.emp.log ? ', in ln x' : ''}`);
    if (d.emp.method === 'histogram') out.push(d.emp.bins === 'count' ? `${typed(d.emp.binCount)} bins` : `bins by the ${labelIn(BIN_RULES, d.emp.bins).split(':')[0].toLowerCase().replace(/^(sturges|freedman–diaconis|scott)$/, (s) => ({ sturges: 'Sturges', scott: 'Scott' }[s] || 'Freedman–Diaconis'))} rule`);
  }
  if (d.kind === 'table') {
    const { rows } = parsePairs(d.table.text, d.table.comma);
    out.push(`${d.table.mode === 'pmf' ? 'x and its probability' : 'x and the probability of at most x'}: ${rows.slice(0, TABLE_ROWS).map(([x, p]) => `${x}: ${p}`).join('; ')}${rows.length > TABLE_ROWS ? `; and ${count(rows.length - TABLE_ROWS)} more row${rows.length === TABLE_ROWS + 1 ? '' : 's'}` : ''}`);
  }
  if (d.kind === 'mix') out.push(`weights ${mixLetters(d).map((l) => `${l} ${typed(d.mix.weights[l])}`).join(', ')}`);
  if (d.kind === 'mc') out.push(`${typed(d.mc.n)} draws (${SCHEME_SHORT[d.mc.scheme] || d.mc.scheme}, seed ${typed(d.mc.seed)}), as ${{ kde: 'a kernel density', histogram: 'a histogram', ecdf: 'steps' }[d.mc.method] || 'a line through them'}`);
  if (typed(d.shift) !== '') out.push(`shifted by ${typed(d.shift)}`);
  const [lo, hi] = [typed(d.trunc.lo), typed(d.trunc.hi)];
  const unit = d.trunc.by === 'percentile' ? ' %' : '';
  if (lo || hi) out.push(`truncated ${unit ? 'at its percentiles' : 'to'} ${lo && hi ? `${lo}${unit} to ${hi}${unit}` : lo ? `${unit ? '' : 'values '}from ${lo}${unit}` : `${unit ? '' : 'values '}up to ${hi}${unit}`}`);
  return out.join('; ');
}

/** A distribution whole; the expression of a Monte Carlo is in what it is called. */
export const wholeWords = (d) => `${kindLabel(d)}${d.kind === 'mc' && typed(d.mc.expr) ? ',' : ':'} ${givenWords(d)}`;

/** Where a fitted distribution came from, and whether it is still the fit. */
export function fitWords(d, D) {
  const f = d.fitInfo;
  const size = () => ` to ${count(f.n - (f.limits || 0))} values${f.limits ? ` and ${count(f.limits)} limits` : ''}`;
  const how = f.method === 'points'
    ? `Fitted to ${f.n} percentiles${f.rms === null ? '' : f.rms < 1e-6 ? ', going through them all' : `, ${fmt(100 * f.rms, 2)} percentage points off them`}`
    : `Fitted by ${f.method === 'mle' ? 'maximum likelihood' : 'the method of moments'}${f.n ? size() : ''}${f.logL !== null ? `, log-likelihood ${fmt(f.logL, 5)}` : ''}`;
  if (!f.params || !D || !D.params) return `${how}.`;
  const fam = familyById(d.family);
  if (fam.params.every((p) => f.params[p.key] === undefined || closeTo(D.params[p.key], f.params[p.key]))) return `${how}.`;
  return `${how}; its parameters have been changed since. The fit gave ${describeParams({ family: fam, params: { ...D.params, ...f.params } }, 5)}.`;
}

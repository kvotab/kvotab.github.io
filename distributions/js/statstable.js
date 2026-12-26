/* ==========================================================================
   distributions.html: THE STATISTICS TABLE

   Every distribution side by side, a column each, a statistic a row: what
   it is, where it lies, how spread and how shaped it is, the percentiles
   asked for, and, for a distribution that carries data, how well it fits
   them. The CSV carries the numbers at full precision; the table rounds them
   to the significant figures chosen.
   ========================================================================== */

import { fmt, fmtStat } from './format.js';
import { el, rowHead } from './dom.js';
import { theme, keyed } from './chart.js';
import { describeParams } from './words.js';
import { ksDistance } from './fit.js';
import { limitWords, limitsLogLik, ksOfSteps } from './limits.js';

function supportOf(D, sig) {
  const [a, b] = D.support;
  if (D.kind === 'discrete' && D.integer) return `${Number.isFinite(a) ? fmt(a, sig) : '…'} to ${Number.isFinite(b) ? fmt(b, sig) : '∞'}`;
  return `${Number.isFinite(a) ? fmt(a, sig) : '−∞'} to ${Number.isFinite(b) ? fmt(b, sig) : '∞'}`;
}

/* How well a distribution describes the data it carries, sorted, and their limits: log-likelihood and K-S D. */
function dataFit(D, { data, limits, steps }) {
  let ll = 0;
  for (const x of data) ll += D.logpdf(x);
  if (!limits) return { ll, ks: ksDistance(D, data) };
  return { ll: ll + limitsLogLik({ discrete: D.kind === 'discrete', logcdf: D.logcdf, logsf: D.logsf }, limits), ks: ksOfSteps(D, steps) };
}

/**
 * The rows: { label, values } for a statistic, `text` set where the values
 * are words; { label, group } for a heading. Each value is [shown, exact]
 * so the CSV can carry the exact one.
 */
export function statsRows(items, settings) {
  const sig = settings.digits;
  const rows = [];
  const group = (label) => rows.push({ label, group: true });
  const add = (label, get, text = false) => {
    rows.push({
      label,
      text,
      values: items.map((it) => {
        if (!it.D) return ['—', ''];
        try { return get(it.D, it.D.stats(), it); } catch (e) { return ['—', '']; }
      }),
    });
  };
  const num = (v) => [fmt(v, sig), Number.isFinite(v) ? String(v) : (v === Infinity ? 'inf' : v === -Infinity ? '-inf' : '')];
  /* a moment that does not exist reads "undefined"; anything else missing "—" */
  const mom = (v) => [fmtStat(v, sig), Number.isFinite(v) ? String(v) : (v === Infinity ? 'inf' : v === -Infinity ? '-inf' : Number.isNaN(v) ? 'undefined' : '')];

  group('The distribution');
  add('Kind', (D, s, it) => [it.kind, it.kind], true);
  add('Parameters', (D) => { const t = describeParams(D, sig); return [t || '—', describeParams(D, 17)]; }, true);
  add('Support', (D) => { const t = supportOf(D, sig); return [t, supportOf(D, 17)]; }, true);
  if (items.some((it) => it.D && it.D.shift)) add('Shift', (D) => num(D.shift || 0));
  if (items.some((it) => it.D && it.D.truncated)) {
    add('Truncated to', (D) => (D.truncated ? [`${fmt(D.truncated.lo, sig)} to ${fmt(D.truncated.hi, sig)}`, `${D.truncated.lo} to ${D.truncated.hi}`] : ['—', '']), true);
    add('Probability kept', (D) => (D.truncated ? num(D.truncated.mass) : ['—', '']));
  }

  group('Location');
  add('Mean', (D, s) => mom(s.mean));
  add('Median', (D, s) => num(s.median));
  add('Mode', (D, s) => (s.modeText ? [s.modeText, s.modeText] : num(s.mode)));
  add('Geometric mean', (D, s) => num(s.gm));

  group('Spread');
  add('Standard deviation', (D, s) => mom(s.sd));
  add('Variance', (D, s) => mom(s.variance));
  add('Coefficient of variation', (D, s) => mom(s.cv));
  add('Geometric SD', (D, s) => num(s.gsd));
  add('Interquartile range', (D, s) => num(s.iqr));
  add('Median absolute deviation', (D, s) => num(s.mad));

  group('Shape');
  add('Skewness', (D, s) => mom(s.skewness));
  add('Excess kurtosis', (D, s) => mom(s.kurtosis));
  add('Entropy (nats)', (D, s) => num(s.entropy));

  group('Percentiles');
  for (const p of settings.percentiles) add(`P${+p}`, (D) => num(p <= 50 ? D.quantile(p / 100) : D.isf(1 - p / 100)));

  if (items.some((it) => it.D && it.data && it.dist.kind === 'family')) {
    group('Against its data');
    add('Values', (D, s, it) => (it.data && it.dist.kind === 'family' ? [it.data.length.toLocaleString('en'), String(it.data.length)] : ['—', '']));
    if (items.some((it) => it.D && it.limits)) add('Limits', (D, s, it) => (it.limits ? [limitWords(it.limits, fmt), limitWords(it.limits, fmt, Infinity)] : it.data && it.dist.kind === 'family' ? ['0', '0'] : ['—', '']), true);
    const fits = new Map();
    const fitOf = (it) => {
      if (!fits.has(it.key)) fits.set(it.key, it.data && it.dist.kind === 'family' ? dataFit(it.D, it) : null);
      return fits.get(it.key);
    };
    add('Log-likelihood', (D, s, it) => { const f = fitOf(it); return f ? num(f.ll) : ['—', '']; });
    add('K–S D', (D, s, it) => { const f = fitOf(it); return f ? num(f.ks) : ['—', '']; });
  }
  return rows;
}

/** The table, drawn into a <table>. */
export function renderStatsTable(table, items, settings) {
  const th = theme();
  table.replaceChildren();
  if (!items.length) return;
  const rows = statsRows(items, settings);
  const head = table.createTHead().insertRow();
  const corner = document.createElement('th');
  corner.textContent = 'Statistic';
  head.append(corner);
  for (const it of items) {
    const c = document.createElement('th');
    c.append(keyed(it.slot, th, it.name));
    if (!it.visible) {
      c.classList.add('dim');
      const note = document.createElement('span');
      note.className = 'ds-th-note';
      note.textContent = ' (hidden in the charts)';
      c.append(note);
    }
    head.append(c);
  }
  let body = null;      // each group of rows is a body of its own, which stays together on paper
  const errorRow = items.some((it) => !it.D);
  if (errorRow) {
    const tr = table.createTBody().insertRow();
    const td = tr.insertCell();
    td.textContent = '';
    for (const it of items) {
      const cell = tr.insertCell();
      if (!it.D) { cell.className = 'err'; cell.textContent = it.pending ? 'drawing…' : (it.error || 'not defined'); }
    }
  }
  for (const r of rows) {
    if (r.group || !body) body = table.createTBody();
    const tr = body.insertRow();
    if (r.group) {
      tr.className = 'group';
      const td = tr.insertCell();
      td.colSpan = items.length + 1;
      td.append(el('div', { text: r.label }));
      continue;
    }
    tr.append(rowHead(r.label));
    for (const [shown] of r.values) {
      const td = tr.insertCell();
      td.textContent = shown;
      if (shown === 'undefined' || shown === '—') td.classList.add('dim');
      if (r.text) td.classList.add('text');
    }
  }
}

/** The table as CSV rows, at full precision. */
export function statsCsvRows(items, settings) {
  const rows = statsRows(items, { ...settings, digits: 17 });
  const out = [['Statistic', ...items.map((it) => it.name)]];
  for (const r of rows) {
    if (r.group) continue;
    out.push([r.label, ...r.values.map(([shown, exact]) => (exact !== '' ? exact : shown))]);
  }
  return out;
}

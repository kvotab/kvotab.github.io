/* ==========================================================================
   distributions.html: THE CALCULATE TAB

   Five cards, each a small form and a table over the distributions (or a
   pair of them): probabilities at x and between a and b, percentiles and
   intervals, tail expectations, a comparison of two, and a Monte Carlo
   expression that becomes a distribution of its own. The numbers come from
   calcmath.js; this file reads the forms and writes the tables. Samples
   have a tab of their own (samplepanel.js).
   ========================================================================== */

import { probabilities, centralInterval, shortestInterval, tailStats, compare, compareEffort, COMPARE_LONG } from './calcmath.js';
import { fmt, parseCount, parseNum, parsePercentiles } from './format.js';
import { PCTS_MAX } from './state.js';
import { parseExpression } from './expr.js';
import { wrongDraws, wrongSeed } from './mc.js';
import { theme, keyed } from './chart.js';
import { rowHead, copyText, tableText, tableCells } from './dom.js';
import { SCHEMES } from './sampling.js';
import { specKey } from './signature.js';
import { once } from './once.js';

export function setupCalc(app) {
  const $ = (id) => document.getElementById(id);
  const c = () => app.state.calc;

  function restore() {
    const s = c();
    $('dsCalcX').value = s.x; $('dsCalcA').value = s.a; $('dsCalcB').value = s.b;
    $('dsCalcPcts').value = s.pcts; $('dsCalcCover').value = s.cover;
    $('dsCalcT').value = s.t; $('dsCalcLevel').value = s.level;
    $('dsCalcMcExpr').value = s.mcExpr; $('dsCalcMcN').value = s.mcN; $('dsCalcMcSeed').value = s.mcSeed;
    const sel = $('dsCalcMcScheme');
    if (!sel.options.length) for (const [k, label] of SCHEMES) sel.append(new Option(label, k));
    sel.value = s.mcScheme;
    for (const id of ['dsCalcCX', 'dsCalcCY']) $(id).replaceChildren();     // filled by render, with the pair of these settings
  }
  function store() {
    const s = c();
    s.x = $('dsCalcX').value; s.a = $('dsCalcA').value; s.b = $('dsCalcB').value;
    s.pcts = $('dsCalcPcts').value; s.cover = $('dsCalcCover').value;
    s.t = $('dsCalcT').value; s.level = $('dsCalcLevel').value;
    s.cx = $('dsCalcCX').value || null; s.cy = $('dsCalcCY').value || null;
    s.mcExpr = $('dsCalcMcExpr').value; s.mcN = $('dsCalcMcN').value; s.mcSeed = $('dsCalcMcSeed').value; s.mcScheme = $('dsCalcMcScheme').value;
    app.saveSoon();
  }

  /* Sensible numbers to start from: the selected distribution's median and quartiles. */
  function seedInputs(its) {
    const s = c();
    const it = its.find((x) => x.key === app.state.active && x.D) || its.find((x) => x.D);
    if (!it) return;
    const D = it.D;
    const nice = (v) => String(+v.toPrecision(3));
    if (String(s.x).trim() === '') { s.x = nice(D.quantile(0.5)); $('dsCalcX').value = s.x; }
    if (String(s.a).trim() === '' && String(s.b).trim() === '') { s.a = nice(D.quantile(0.25)); s.b = nice(D.quantile(0.75)); $('dsCalcA').value = s.a; $('dsCalcB').value = s.b; }
    if (String(s.t).trim() === '') { s.t = nice(D.quantile(0.9)); $('dsCalcT').value = s.t; }
  }

  /* A table: a row per distribution, a column per quantity. */
  function table(id, cols, its, cells) {
    const t = $(id);
    t.replaceChildren();
    const head = t.createTHead().insertRow();
    for (const label of ['Distribution', ...cols]) {
      const th = document.createElement('th');
      th.textContent = label;
      head.append(th);
    }
    const body = t.createTBody();
    const th = theme();
    for (const it of its) {
      const tr = body.insertRow();
      tr.append(rowHead(keyed(it.slot, th, it.name)));
      if (!it.D) {
        const td = tr.insertCell();
        td.colSpan = cols.length;
        td.className = 'err';
        td.textContent = it.pending ? 'drawing…' : (it.error || 'not defined');
        continue;
      }
      let values;
      try { values = cells(it.D, it); } catch (e) { values = cols.map(() => '—'); }
      for (const v of values) tr.insertCell().textContent = v;
    }
  }

  const pct = (v) => (Number.isFinite(v) ? fmt(v, 5) : '—');

  /* A field is red when it has something that cannot be read, or that will not do. */
  const mark = (id, ok) => $(id).setAttribute('aria-invalid', String(!ok));
  const typed = (id) => $(id).value.trim();
  /* The number of a field that may be left empty, and what it then stands for. */
  function read(id, empty = NaN) {
    if (typed(id) === '') { mark(id, true); return empty; }
    const v = parseNum(typed(id));
    mark(id, Number.isFinite(v) || v === empty);
    return v;
  }
  /* The interval from a to b, an empty end being no bound. */
  function interval() {
    const a = read('dsCalcA', -Infinity);
    const b = read('dsCalcB', Infinity);
    if (b < a) { mark('dsCalcA', false); mark('dsCalcB', false); }
    return [a, b];
  }

  function renderProb(its) {
    const x = read('dsCalcX');
    const [a, b] = interval();
    const between = a === -Infinity ? `P(X ≤ ${fmt(b, 4)})` : b === Infinity ? `P(X > ${fmt(a, 4)})` : `P(${fmt(a, 4)} < X ≤ ${fmt(b, 4)})`;
    const cols = [`P(X ≤ ${fmt(x, 4)})`, `P(X > ${fmt(x, 4)})`, between, `f(${fmt(x, 4)})`, `h(${fmt(x, 4)})`];
    table('dsCalcProbTable', cols, its, (D) => {
      const r = probabilities(D, x, a, b);
      return [pct(r.cdf), pct(r.sf), pct(r.between), fmt(r.density, 5), fmt(r.hazard, 5)];
    });
  }

  function renderQuant(its) {
    const { values: ps, all } = parsePercentiles($('dsCalcPcts').value, PCTS_MAX);
    mark('dsCalcPcts', all);
    const cover = parseNum(typed('dsCalcCover'));
    const okCover = cover > 0 && cover < 100;
    mark('dsCalcCover', okCover);
    const cols = [...ps.map((p) => `P${+p}`), ...(okCover ? [`central ${+cover} %`, `shortest ${+cover} %`] : [])];
    table('dsCalcQuantTable', cols, its, (D) => {
      const out = ps.map((p) => fmt(p <= 50 ? D.quantile(p / 100) : D.isf(1 - p / 100), 6));
      if (okCover) {
        const ci = once(D, `central ${cover}`, () => centralInterval(D, cover / 100));
        const si = once(D, `shortest ${cover}`, () => shortestInterval(D, cover / 100));
        out.push(`${fmt(ci[0], 5)} to ${fmt(ci[1], 5)}`, `${fmt(si[0], 5)} to ${fmt(si[1], 5)}`);
      }
      return out;
    });
  }

  function renderTail(its) {
    const t = read('dsCalcT');
    const level = parseNum(typed('dsCalcLevel'));
    const okLevel = level > 0 && level < 100;
    mark('dsCalcLevel', okLevel);
    const cols = [`P(X > ${fmt(t, 4)})`, `E[X | X > ${fmt(t, 4)}]`, `E[X | X ≤ ${fmt(t, 4)}]`, `E[(X − ${fmt(t, 4)})⁺]`, `value at ${okLevel ? +level : '—'} %`, 'mean beyond it'];
    table('dsCalcTailTable', cols, its, (D) => {
      const r = once(D, `tail ${t} ${okLevel ? level : ''}`, () => tailStats(D, t, okLevel ? level / 100 : NaN));
      return [pct(r.pAbove), fmt(r.above, 6), fmt(r.below, 6), fmt(r.excess, 5), fmt(r.var, 6), fmt(r.tvar, 6)];
    });
  }

  function fillPairSelects(its) {
    const s = c();
    for (const [id, keep, fallback] of [['dsCalcCX', s.cx, 0], ['dsCalcCY', s.cy, 1]]) {
      const sel = $(id);
      const current = sel.value || keep;
      sel.replaceChildren();
      for (const it of its) {
        const o = document.createElement('option');
        o.value = it.key;
        o.textContent = it.name;
        sel.append(o);
      }
      const want = its.find((it) => it.key === current) ? current : (its[Math.min(fallback, its.length - 1)] || {}).key;
      if (want) sel.value = want;
    }
  }

  /* The comparison last asked for, by what the two are: whatever field is typed in, every table is drawn again. */
  let compared = {};
  function compareNow(X, Y) {
    const specs = [X, Y].map((it) => app.derived(it.key).spec);
    const key = specs.map(specKey).join(' || ');
    if (compared.key === key) return;
    if (compared.running) app.stopJobs('compare');
    const me = compared = { key };
    if (compareEffort(X.D, Y.D) <= COMPARE_LONG) {
      try { me.r = compare(X.D, Y.D); } catch (e) { me.failed = true; }
      return;
    }
    me.running = true;
    app.runJob('compare', { x: specs[0], y: specs[1] }).then((r) => { me.r = r; }, () => { me.failed = true; }).then(() => {
      me.running = false;
      if (me === compared && app.state.tab === 'calc') renderCompare(app.items());
    });
  }

  function renderCompare(its) {
    const t = $('dsCalcCompareTable');
    t.replaceChildren();
    const X = its.find((it) => it.key === $('dsCalcCX').value);
    const Y = its.find((it) => it.key === $('dsCalcCY').value);
    if (!X || !Y) return;
    const body = t.createTBody();
    const rowOf = (label, value) => { const tr = body.insertRow(); tr.append(rowHead(label)); tr.insertCell().textContent = value; };
    if (!X.D || !Y.D) { rowOf('', `${!X.D ? X.letter : Y.letter} has an error.`); return; }
    if (X.key === Y.key) { rowOf('', 'Choose two different distributions.'); return; }
    compareNow(X, Y);
    const { r, failed } = compared;
    if (!r) { rowOf('', failed ? 'The comparison failed.' : 'Comparing…'); return; }
    rowOf(`P(${X.letter} > ${Y.letter}), independent`, fmt(r.pGreater, 5));
    rowOf(`P(${X.letter} < ${Y.letter})`, fmt(r.pLess, 5));
    if (r.pEqual > 0 || (X.D.kind === 'discrete' && Y.D.kind === 'discrete')) rowOf(`P(${X.letter} = ${Y.letter})`, fmt(r.pEqual, 5));
    rowOf('Overlap of the densities', fmt(r.overlap, 5));
    rowOf('Largest gap between the CDFs (K–S)', fmt(r.ks, 5));
    rowOf('Wasserstein distance', fmt(r.wasserstein, 5));
    rowOf('Hellinger distance', fmt(r.hellinger, 5));
    rowOf(`Kullback–Leibler ${X.letter} ‖ ${Y.letter} (nats)`, fmt(r.klXY, 5));
    rowOf(`Kullback–Leibler ${Y.letter} ‖ ${X.letter} (nats)`, fmt(r.klYX, 5));
  }

  function render() {
    const its = app.items();
    seedInputs(its);
    fillPairSelects(its);
    renderProb(its);
    renderQuant(its);
    renderTail(its);
    renderCompare(its);
    const help = $('dsCalcMcExpr');
    if (!help.value && its.length >= 2) help.placeholder = `e.g. ${its[0].letter} * ${its[1].letter} + 2`;
  }

  /* ---- Monte Carlo ---- */
  const MC_FIELDS = ['dsCalcMcExpr', 'dsCalcMcN', 'dsCalcMcSeed'];
  /* What is wrong in each of the three fields, '' for nothing. */
  function wrongMc(expr) {
    const letters = app.items().map((it) => it.letter);
    let why = '';
    try {
      if (!parseExpression(expr, (name) => letters.includes(name)).variables.length) why = `The expression names no distribution: it needs a letter, such as ${letters[0] || 'A'}.`;
    } catch (e) { why = e.message; }
    return [why, wrongDraws(parseCount(typed('dsCalcMcN'))), wrongSeed(parseCount(typed('dsCalcMcSeed')))];
  }
  function sayMc(wrong) {
    MC_FIELDS.forEach((id, i) => mark(id, !wrong[i]));
    $('dsCalcMcMsg').textContent = wrong.filter(Boolean).join(' ');
    $('dsCalcMcMsg').hidden = !wrong.some(Boolean);
    return wrong.some(Boolean);
  }
  function addMc() {
    const expr = typed('dsCalcMcExpr');
    if (sayMc(wrongMc(expr))) return;
    const d = app.addFromPanel((x) => {
      x.kind = 'mc';
      x.mc = { expr, n: $('dsCalcMcN').value, seed: $('dsCalcMcSeed').value, scheme: $('dsCalcMcScheme').value, method: 'kde' };
      x.name = '';
    });
    if (d) app.status(`Added as ${app.fullName(d)}; it is drawn in the background.`);
    store();
  }

  let timer = null;
  registerActions({
    'ds:calc': () => {
      store();
      clearTimeout(timer);
      timer = setTimeout(render, 120);
    },
    'ds:calcShade': () => {
      const [a, b] = interval();
      if (b > a && (a > -Infinity || b < Infinity)) app.shadeInterval(typed('dsCalcA'), typed('dsCalcB'));
      else app.status('Give a and b as numbers, the smaller first; one of them may be left empty.', 'error');
    },
    'ds:calcCopy': (ev, b) => copyText(tableText($(b.dataset.table)))
      .then(() => app.status('The table is copied, as it is shown.'), () => app.status('The browser did not let the page copy.', 'error')),
    'ds:mcAdd': () => addMc(),
  });
  for (const id of [...MC_FIELDS, 'dsCalcMcScheme']) $(id).addEventListener('change', store);
  /* what was wrong is being put right */
  for (const id of MC_FIELDS) $(id).addEventListener('input', () => sayMc(['', '', '']));
  restore();
  return {
    render,
    reset() { restore(); if (app.state.tab === 'calc') render(); },
    /** The tables for the report, as they are shown: [{ title, table }]. */
    report() {
      render();
      return [['Probabilities', 'dsCalcProbTable'], ['Percentiles and intervals', 'dsCalcQuantTable'], ['Tails and expectations', 'dsCalcTailTable']]
        .map(([title, id]) => ({ title, table: tableCells($(id)) })).filter((c) => c.table.rows.length);
    },
  };
}

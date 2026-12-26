/* ==========================================================================
   distributions.html: A DISTRIBUTION FROM PERCENTILES

   The Fit tab's other way in: not values but what is known of a quantity as
   percentiles, "5 % are below 2, half are below 10, 95 % are below 40",
   from a report, a table or an expert. Every continuous family is brought
   as near those points as it can (pointfit.js, in the worker), and they are
   ranked by how far their cumulative probabilities are from the ones given.
   ========================================================================== */

import { whyNotPoints, THROUGH } from './pointfit.js';
import { familyById, parameterisationsOf } from './families.js';
import { symbolOf } from './kit.js';
import { makeDistribution } from './dist.js';
import { parsePairs, looksDecimalComma, fmt } from './format.js';
import { pointFigure, theme } from './chart.js';
import { plot } from './plotter.js';
import { el } from './dom.js';

/* So many fits a table begins with, and a report has; the rest are shown when they are asked for. */
export const FIT_ROWS = 10;

/**
 * @param {Object} app
 * @param {function()} shown   called when what the panel shows has changed
 */
export function setupPoints(app, shown) {
  const $ = (id) => document.getElementById(id);
  const st = () => app.state.fit;
  let rows = [];
  let last = null;          // { sig, results }
  let chosen = [];          // the families drawn, in the order chosen
  let running = null;
  let timer = null;
  let before = null;        // the percentiles that others were put in the place of: { points, comma }

  const sig = () => JSON.stringify(rows);
  const good = () => (last && last.sig === sig() ? last.results.filter((r) => !r.why) : []);

  function read() {
    const f = st();
    const { rows: got, bad } = parsePairs(f.points, f.pointsComma);
    rows = got;
    const why = f.points.trim() ? whyNotPoints(rows) : '';
    const said = [];
    if (!f.points.trim()) said.push('No percentiles yet.');
    else said.push(`${rows.length} percentile${rows.length === 1 ? '' : 's'} read${bad ? `; ${bad} line${bad > 1 ? 's' : ''} without exactly two numbers left out` : ''}.`);
    if (why) said.push(why);
    if (!f.pointsComma && looksDecimalComma(f.points)) said.push('The commas look like decimal marks: tick decimal comma.');
    $('dsPointsRead').textContent = said.join(' ');
    $('dsPointsRead').classList.toggle('error', !!why);
    return !!f.points.trim() && !why;
  }

  async function run() {
    clearTimeout(timer);
    if (!read()) { last = null; render(); return; }
    if (last && last.sig === sig()) { render(); return; }
    const me = { sig: sig() };
    running = me;
    $('dsPointsState').textContent = 'Fitting…';
    try {
      const out = await app.runJob('points', { rows }, (k, total, what) => { if (running === me) $('dsPointsState').textContent = what ? `Fitting the ${what.toLowerCase()} (${k + 1} of ${total})…` : 'Ranking…'; });
      if (running !== me) return;
      running = null;
      $('dsPointsState').textContent = '';
      last = { sig: me.sig, results: out.results, points: out.points };
      const there = new Set(good().map((r) => r.family));
      chosen = chosen.filter((f) => there.has(f));
      if (!chosen.length) chosen = good().slice(0, 3).map((r) => r.family);
    } catch (e) {
      if (running !== me) return;
      running = null;
      $('dsPointsState').textContent = e.message === 'stopped' ? '' : `The fit failed: ${e.message}`;
      if (e.message === 'stopped') { timer = setTimeout(run, 50); return; }
    }
    render();
  }

  const paramText = (r) => familyById(r.family).params.map((p) => `${symbolOf(p)} = ${fmt(r.params[p.key], 5)}`).join(', ');
  /* the percentiles given that have a column of their own: with many, the plot says more */
  const COLUMNS = 7;

  /* The controls as the settings are; a text that is there already is left alone, with the place in it where one is typing. */
  function controls() {
    const f = st();
    if ($('dsPointsText').value !== f.points) $('dsPointsText').value = f.points;
    $('dsPointsComma').checked = f.pointsComma;
    $('dsPointsLogX').checked = f.pointsLogx;
  }

  function render() {
    const f = st();
    if (f.from !== 'percentiles') return;
    controls();
    const results = good();
    const box = $('dsPointsResults');
    box.hidden = !results.length;
    shown();
    if (!results.length) return;
    const tm = theme();
    const table = $('dsPointsTable');
    const failed = last.results.filter((r) => r.why);
    const whole = !!f.allFits;
    const given = last.points.length <= COLUMNS ? last.points : [];
    table.replaceChildren(el('thead', {}, el('tr', {}, ...[['Draw'], ['#'], ['Distribution', 'text'], ['Parameters', 'text'], ['Off by (% points)'], ...given.map(([p, x]) => [`P${fmt(p, 6)}, given ${fmt(x, 5)}`]), ['']].map(([t, c]) => el('th', { class: c || '' }, t || el('span', { class: 'ds-unseen', text: 'Add it to the distributions' }))))),
      el('tbody', {}, ...results.map((r, i) => {
        const at = chosen.indexOf(r.family);
        if (!whole && i >= FIT_ROWS && at < 0) return null;
        const cb = el('input', { type: 'checkbox', checked: at >= 0, 'data-family': r.family, 'data-on-change': 'ds:pointsToggle', 'aria-label': `Draw ${r.label}` });
        if (at >= 0) cb.style.setProperty('--check-fill', tm.series[at % 8]);
        const D = makeDistribution({ family: r.family, params: r.params });
        return el('tr', { class: i ? '' : 'best' }, el('td', {}, cb), el('td', { text: String(i + 1) }), el('th', { scope: 'row', class: 'text', text: r.label }), el('td', { class: 'text', text: paramText(r) }),
          el('td', { text: r.rms < THROUGH ? '0' : fmt(100 * r.rms, 3) }), ...given.map(([p]) => el('td', { text: fmt(p <= 50 ? D.quantile(p / 100) : D.isf(1 - p / 100), 5) })),
          el('td', {}, el('button', { type: 'button', class: 'ds-btn small secondary', 'data-family': r.family, 'data-on-click': 'ds:pointsAdd', 'aria-label': `Add ${r.label} to the distributions`, text: 'Add' })));
      }), ...(whole ? failed : []).map((r) => el('tr', { class: 'failed' }, el('td'), el('td'), el('th', { scope: 'row', class: 'text', text: r.label }), el('td', { class: 'text wrap', colspan: 3 + given.length, text: `Not fitted: ${r.why}` })))));
    const rest = whole || results.length > FIT_ROWS || failed.length;
    $('dsPointsMore').replaceChildren(...(rest ? [el('button', { type: 'button', class: 'ds-link', 'data-on-click': 'ds:pointsAllFits', 'aria-pressed': String(whole),
      text: whole ? `Only the ${FIT_ROWS} nearest` : `Show all ${results.length} families${failed.length ? ` and the ${failed.length} that could not be fitted` : ''}` })] : []));
    draw();
  }

  /* The curves and the points as Plotly takes them, in a theme's colours; null where there are none. */
  function figure(th) {
    const results = good();
    if (!results.length) return null;
    const fits = chosen.slice(0, 8).map((id, i) => ({ r: results.find((x) => x.family === id), colour: th.series[i] })).filter((x) => x.r)
      .map(({ r, colour }) => ({ key: r.family, name: r.label, colour, D: makeDistribution({ family: r.family, params: r.params }) }));
    return { fig: pointFigure(rows, fits, th, st().pointsLogx), label: `Cumulative probability: the ${rows.length} percentiles given${fits.length ? `, with ${fits.map((f) => f.name).join(', ')}` : ''}` };
  }

  function draw() {
    const { fig, label } = figure(theme()) || {};
    if (fig) plot($('dsPointsPlot'), fig, { label, about: `${sig()}|${st().pointsLogx}` });
  }

  /* The fits as a table to save: { head, rows }. */
  function table() {
    if (!good().length) return null;
    const rowsOut = good().map((r, i) => {
      const D = makeDistribution({ family: r.family, params: r.params });
      return [String(i + 1), r.label, Object.entries(r.params).map(([k, v]) => `${k}=${v}`).join('; '), String(r.rms), String(r.worst), ...last.points.map(([p]) => String(D.at(p / 100, 1 - p / 100))), ''];
    });
    for (const r of last.results.filter((x) => x.why)) rowsOut.push(['', r.label, '', '', '', ...last.points.map(() => ''), `not fitted: ${r.why}`]);
    return { head: ['Rank', 'Family', 'Parameters', 'Root mean square difference of probability', 'Largest difference', ...last.points.map(([p, x]) => `P${p} (given ${x})`), 'Note'], rows: rowsOut };
  }

  function add(r) {
    const fam = familyById(r.family);
    const par = parameterisationsOf(fam)[0];
    let v;
    try { v = par.from(r.params); } catch (e) { v = r.params; }
    const d = app.addFromPanel((x) => {
      x.kind = 'family';
      x.family = r.family;
      x.param = par.id;
      x.values = { [par.id]: Object.fromEntries(par.fields.map((f) => [f.key, String(v[f.key])])) };
      x.name = `${r.label} (percentiles)`;
      x.fitInfo = { method: 'points', n: rows.length, limits: null, logL: null, aic: null, rms: r.rms, se: null, params: { ...r.params } };
    });
    if (d) app.status(`Added as ${app.fullName(d)}.`);
  }

  function changed() {
    const f = st();
    f.points = $('dsPointsText').value;
    f.pointsComma = $('dsPointsComma').checked;
    app.saveSoon();
    read();
    clearTimeout(timer);
    timer = setTimeout(run, 350);
  }

  /* Others in the place of those that are there, which can be put back. */
  const EXAMPLE = '5 2\n50 10\n95 40';
  function put(points, comma, said) {
    const f = st();
    const had = f.points.trim() && f.points !== points && f.points !== EXAMPLE ? { points: f.points, comma: f.pointsComma } : null;
    $('dsPointsText').value = points;
    $('dsPointsComma').checked = comma;
    changed();
    if (!had || !said) return;
    before = had;
    app.status(`${said}.`, '', { label: 'Put the percentiles from before back', action: 'ds:pointsBack' });
  }

  registerActions({
    'ds:pointsData': changed,
    'ds:pointsExample': () => put(EXAMPLE, false, 'The example is in'),
    'ds:pointsClear': () => { put('', $('dsPointsComma').checked, 'The percentiles are cleared'); $('dsPointsText').focus({ preventScroll: true }); },
    'ds:pointsBack': () => {
      if (!before) return;
      const { points, comma } = before;
      before = null;
      put(points, comma);
      app.status('The percentiles are back.');
    },
    'ds:pointsLogx': (ev, cb) => { st().pointsLogx = cb.checked; app.saveSoon(); draw(); },
    'ds:pointsToggle': (ev, cb) => {
      const id = cb.dataset.family;
      chosen = cb.checked ? [...chosen.filter((x) => x !== id), id] : chosen.filter((x) => x !== id);
      if (chosen.length > 8) { chosen = chosen.slice(0, 8); app.status('At most eight fits are drawn at once.'); }
      render();
    },
    'ds:pointsAllFits': () => { st().allFits = !st().allFits; app.saveSoon(); render(); const [b] = $('dsPointsMore').children; if (b) b.focus({ preventScroll: true }); },
    'ds:pointsAdd': (ev, b) => { const r = good().find((x) => x.family === b.dataset.family); if (r) add(r); },
    'ds:pointsAddBest': () => { const [r] = good(); if (r) add(r); },
  });

  return {
    /** The panel, when it is the one shown. */
    render() {
      if (st().from !== 'percentiles') return;
      if (read() && !(last && last.sig === sig()) && !running) run();
      render();
    },
    /** Whether there are fits, and the fits as a table to save, or as a plot in a theme's colours. */
    any: () => good().length > 0,
    table,
    figure,
    /** The same for the report. */
    report() {
      const results = good();
      if (!results.length) return null;
      const given = last.points.map(([p, x]) => `P${fmt(p, 6)} = ${fmt(x, 6)}`).join(', ');
      const rowsIn = results.map((r, i) => ({ r, i })).filter(({ r, i }) => i < FIT_ROWS || chosen.includes(r.family));
      const more = results.length - rowsIn.length;
      return {
        title: 'Distributions through percentiles',
        words: [`Families brought as near these percentiles as they can: ${given}.`],
        table: {
          head: ['#', 'Distribution', 'Parameters', 'Off by (% points)'], words: [1, 2],
          rows: rowsIn.map(({ r, i }) => [String(i + 1), r.label, paramText(r), r.rms < THROUGH ? '0' : fmt(100 * r.rms, 3)]),
        },
        after: more ? `${more} more ${more === 1 ? 'family was' : 'families were'} fitted, none of them nearer than the first ten.` : '',
        caption: 'The percentiles given, and the cumulative curves fitted to them.',
      };
    },
    reset() { last = null; chosen = []; running = null; before = null; clearTimeout(timer); controls(); $('dsPointsState').textContent = ''; read(); render(); },
  };
}

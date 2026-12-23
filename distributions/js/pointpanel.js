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
import { parsePairs, looksDecimalComma, fmt, csvText, download } from './format.js';
import { pointFigure, plot, theme } from './chart.js';
import { el } from './dom.js';

export function setupPoints(app) {
  const $ = (id) => document.getElementById(id);
  const st = () => app.state.fit;
  let rows = [];
  let last = null;          // { sig, results }
  let chosen = [];          // the families drawn, in the order chosen
  let running = null;
  let timer = null;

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

  function render() {
    const f = st();
    if (f.from !== 'percentiles') return;
    $('dsPointsText').value !== f.points && ($('dsPointsText').value = f.points);
    $('dsPointsComma').checked = f.pointsComma;
    $('dsPointsLogX').checked = f.pointsLogx;
    const results = good();
    const box = $('dsPointsResults');
    box.hidden = !results.length;
    if (!results.length) return;
    const tm = theme();
    const table = $('dsPointsTable');
    const failed = last.results.filter((r) => r.why);
    const given = last.points.length <= COLUMNS ? last.points : [];
    table.replaceChildren(el('thead', {}, el('tr', {}, ...[['Draw'], ['#'], ['Distribution', 'text'], ['Parameters', 'text'], ['Off by (% points)'], ...given.map(([p, x]) => [`P${fmt(p, 6)}, given ${fmt(x, 5)}`]), ['']].map(([t, c]) => el('th', { class: c || '', text: t })))),
      el('tbody', {}, ...results.map((r, i) => {
        const at = chosen.indexOf(r.family);
        const cb = el('input', { type: 'checkbox', checked: at >= 0, 'data-family': r.family, 'data-on-change': 'ds:pointsToggle', 'aria-label': `Draw ${r.label}` });
        if (at >= 0) cb.style.setProperty('--check-fill', tm.series[at % 8]);
        const D = makeDistribution({ family: r.family, params: r.params });
        return el('tr', { class: i ? '' : 'best' }, el('td', {}, cb), el('td', { text: String(i + 1) }), el('td', { class: 'text', text: r.label }), el('td', { class: 'text', text: paramText(r) }),
          el('td', { text: r.rms < THROUGH ? '0' : fmt(100 * r.rms, 3) }), ...given.map(([p]) => el('td', { text: fmt(p <= 50 ? D.quantile(p / 100) : D.isf(1 - p / 100), 5) })),
          el('td', {}, el('button', { type: 'button', class: 'ds-btn small secondary', 'data-family': r.family, 'data-on-click': 'ds:pointsAdd', 'aria-label': `Add ${r.label} to the distributions`, text: 'Add' })));
      }), ...failed.map((r) => el('tr', { class: 'failed' }, el('td'), el('td'), el('td', { class: 'text', text: r.label }), el('td', { class: 'text wrap', colspan: 3 + given.length, text: `Not fitted: ${r.why}` })))));
    draw();
  }

  function draw() {
    const results = good();
    const th = theme();
    const fits = chosen.slice(0, 8).map((id, i) => ({ r: results.find((x) => x.family === id), colour: th.series[i] })).filter((x) => x.r)
      .map(({ r, colour }) => ({ key: r.family, name: r.label, colour, D: makeDistribution({ family: r.family, params: r.params }) }));
    plot($('dsPointsPlot'), pointFigure(rows, fits, th, st().pointsLogx));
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
      x.fitInfo = { method: 'points', n: rows.length, logL: null, aic: null, rms: r.rms, se: null, params: { ...r.params } };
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

  registerActions({
    'ds:pointsData': changed,
    'ds:pointsExample': () => { $('dsPointsText').value = '5 2\n50 10\n95 40'; $('dsPointsComma').checked = false; changed(); },
    'ds:pointsClear': () => { $('dsPointsText').value = ''; changed(); $('dsPointsText').focus(); },
    'ds:pointsLogx': (ev, cb) => { st().pointsLogx = cb.checked; app.saveSoon(); draw(); },
    'ds:pointsToggle': (ev, cb) => {
      const id = cb.dataset.family;
      chosen = cb.checked ? [...chosen.filter((x) => x !== id), id] : chosen.filter((x) => x !== id);
      if (chosen.length > 8) { chosen = chosen.slice(0, 8); app.status('At most eight fits are drawn at once.'); }
      render();
    },
    'ds:pointsAdd': (ev, b) => { const r = good().find((x) => x.family === b.dataset.family); if (r) add(r); },
    'ds:pointsAddBest': () => { const [r] = good(); if (r) add(r); },
    'ds:pointsCsv': () => {
      if (!good().length) return;
      const out = [['Rank', 'Family', 'Parameters', 'Root mean square difference of probability', 'Largest difference', ...last.points.map(([p, x]) => `P${p} (given ${x})`), 'Note']];
      good().forEach((r, i) => {
        const D = makeDistribution({ family: r.family, params: r.params });
        out.push([String(i + 1), r.label, Object.entries(r.params).map(([k, v]) => `${k}=${v}`).join('; '), String(r.rms), String(r.worst), ...last.points.map(([p]) => String(D.at(p / 100, 1 - p / 100))), '']);
      });
      for (const r of last.results.filter((x) => x.why)) out.push(['', r.label, '', '', '', ...last.points.map(() => ''), `not fitted: ${r.why}`]);
      download('percentile-fits.csv', csvText(out));
    },
  });

  return {
    /** The panel, when it is the one shown. */
    render() {
      if (st().from !== 'percentiles') return;
      if (read() && !(last && last.sig === sig()) && !running) run();
      render();
    },
    reset() { last = null; chosen = []; running = null; clearTimeout(timer); $('dsPointsText').value = st().points; $('dsPointsState').textContent = ''; read(); render(); },
  };
}

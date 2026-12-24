/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: THE SAMPLES TAB

   The realisations themselves, a page of them at a time, in the order they
   were made or by any column; each leads to its water and its constants on
   the One water tab. And the files they are written to: a table, a workbook,
   the MATLAB struct array transport calculations read, the results this page
   reads back, and the constants that were sampled.
   ========================================================================== */
/* global SFResults, SFNumber, SFChem, SFIO, SFCase, registerActions */
(function (ui) {
  'use strict';

  const { $, state, esc, count, many, numberIn, status } = ui;

  const PAGE = 100;
  let page = 0;
  let marked = -1;                     // the realisation that was gone to
  let of = null;                       // the run the page and the mark are of
  let order = { key: '', list: null };

  /**
   * The places 0 … n − 1 in the order of their values, those without a value
   * last whichever way it goes. The values are sorted as numbers and each one
   * then found among them, which a million of them stand; sorting the places
   * by a comparison takes many times as long.
   */
  function placesBy(values, down) {
    const n = values.length;
    const s = Float64Array.from(values).sort();
    let there = n;
    while (there && Number.isNaN(s[there - 1])) there--;
    const next = new Int32Array(n);
    const out = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const v = values[i];
      let lo = 0, hi = there;
      if (Number.isNaN(v)) lo = there;
      else while (lo < hi) { const m = (lo + hi) >>> 1; if (s[m] < v) lo = m + 1; else hi = m; }
      out[lo + next[lo]++] = i;
    }
    if (down) out.subarray(0, there).reverse();
    return out;
  }

  const PH = 'pH', WATER = 'water';
  /** The realisations in the order asked for, or null for the one they were made in. */
  function orderOf(R) {
    const { sort, down } = state.view.samples;
    if (!sort) return null;
    const key = `${R.made} ${sort} ${down}`;
    if (order.key === key) return order.list;
    let values = null;
    if (sort === WATER) values = R.res.waterIndex;
    else if (sort === PH) values = Float64Array.from(R.res.waterIndex, (w) => R.waters[w].pH);
    else { const e = R.plan.elements.findIndex((E) => `el:${E.el}` === sort); if (e >= 0) values = R.res.S[e]; }
    order = { key, list: values && placesBy(values, down) };
    return order.list;
  }

  function draw() {
    const R = state.result;
    if (of !== R) { of = R; page = 0; marked = -1; }
    const view = state.view.samples;
    const { res, plan, waters } = R;
    const list = orderOf(R);
    page = Math.max(0, Math.min(page, Math.ceil(res.n / PAGE) - 1));
    ui.pager($('sfSamplesPager'), page, res.n, PAGE, 'sf:samplesPage', 'realisations');
    const small = view.as === 'log' ? `log ${ui.unitText()}` : ui.unitText();
    const columns = [{ html: 'Realisation' }, { key: WATER, html: 'Water', cls: 'text' }, { key: PH, html: 'pH' }, ...plan.elements.map((E) => ({ key: `el:${E.el}`, html: `${esc(E.el)}<small>${small}</small>` }))];
    let body = '';
    for (let k = page * PAGE; k < Math.min(res.n, (page + 1) * PAGE); k++) {
      const i = list ? list[k] : k;
      const w = res.waterIndex[i];
      body += `<tr${i === marked ? ' class="selected"' : ''}><th scope="row"><button type="button" class="sf-link" data-on-click="sf:realisation" data-i="${i}" data-key="r${i}" title="Its water and its constants">${count(i + 1)}</button></th><td class="text">${esc(ui.waterName(waters[w], w))}</td><td>${SFNumber.html(waters[w].pH, 4)}</td>`;
      plan.elements.forEach((E, e) => {
        const c = res.control[e][i];
        body += `<td>${ui.solubility(Math.log10(res.S[e][i]), view.as)}${view.solids ? `<small>${c < 255 ? SFChem.html(E.solids[c].id) : ''}</small>` : ''}</td>`;
      });
      body += '</tr>';
    }
    $('sfSamplesTable').innerHTML = `<table class="sf-table sf-realisations"><thead>${ui.head(columns, view.sort, view.down, 'sf:samplesSort')}</thead><tbody>${body}</tbody></table>`;
  }
  ui.TABS.samples = { draw, needsRun: true };

  registerActions({
    'sf:samplesPage': (ev, el) => { page = Number(el.dataset.page); ui.draw(); },
    'sf:samplesSort': (ev, el) => { ui.nextSort(state.view.samples, el.dataset.sort, el.dataset.sort.startsWith('el:')); page = 0; ui.saveState(); ui.draw(); },
    'sf:goTo': (ev, el) => {
      const R = state.result;
      if (!R) return;
      const x = numberIn(el, { whole: true, least: 1, most: R.res.n });
      if (x === undefined) return;
      const list = orderOf(R);
      page = Math.floor((list ? list.indexOf(x - 1) : x - 1) / PAGE);
      marked = x - 1;
      ui.drawNow();
      const row = $('sfSamplesTable').querySelector('tr.selected');
      if (row) row.scrollIntoView({ block: 'center' });
    },
    'sf:realisation': (ev, el) => ui.lookAtRealisation(Number(el.dataset.i)),
  });

  /* ---------------------------------------------------------------------
     Files
     --------------------------------------------------------------------- */
  const run = () => { if (!state.result) throw new Error('there is no run'); return state.result; };
  const MOST_ROWS = 100000;
  async function excel() {
    const R = run();
    const n = Math.min(R.res.n, MOST_ROWS);
    status(`Writing ${many(n, 'realisation')}…`);
    await new Promise((go) => { setTimeout(go, 20); });
    await ui.saveExcel('simplefunctions_samples.xlsx', [
      { name: 'Realisations', rows: SFResults.realisationRows(R, n), widths: [12, 11, 22], freezeColumns: 1 },
      ...ui.summarySheets(R),
    ]);
    if (n < R.res.n) status(`simplefunctions_samples.xlsx written, with the first ${count(n)} of ${many(R.res.n, 'realisation')}. The CSV file has them all.`, 'warn');
  }

  /** The elements of a transport calculation that no solid of these limits: what its files have for them instead. */
  const UNLIMITED = ['Ac', 'C', 'Ca', 'Cd', 'Cl', 'Cs', 'Eu', 'H', 'I', 'Mo', 'Rn'];
  function matlab(all) {
    const { res, plan } = run();
    const names = plan.elements.map((E) => E.el);
    // A field of a MATLAB struct begins with a letter and has nothing but letters, digits and underscores.
    const bad = names.find((el) => !/^[A-Za-z]\w*$/.test(el));
    if (bad) throw new Error(`${bad} cannot be the name of a field in MATLAB`);
    const more = all ? UNLIMITED.filter((el) => !names.includes(el)) : [];
    const none = more.length ? new Float64Array(res.n).fill(1e17) : null;
    const bytes = SFIO.writeMatStructArray('CSOL', [...names, ...more], [...res.S, ...more.map(() => none)], res.n);
    ui.save('CSOL.mat', new Blob([bytes], { type: 'application/octet-stream' }));
    status(`CSOL.mat written: ${many(res.n, 'realisation')} of ${many(names.length, 'element')}, in mol/kg${more.length ? `, and 1e17 for ${more.join(', ')}` : ''}.`, 'ok');
  }
  function results() {
    const R = run();
    const head = { app: SFCase.APP, kind: 'results', build: ui.BUILD, settings: Object.fromEntries(ui.settingsRows(R).slice(1).filter(([k]) => k)) };
    return ui.savePieces('simplefunctions_results.json', SFResults.jsonParts(R, head), 'application/json', many(R.res.n, 'realisation'));
  }
  function constants() {
    const R = run();
    if (!R.res.inputs || !R.res.inputs.index.length) throw new Error('no constants were sampled in this run');
    const { n } = R.res.inputs;
    return ui.savePieces('simplefunctions_constants.csv', SFResults.inputParts(R, ui.csvLine), 'text/csv', `the constants of ${n < R.res.n ? `the first ${count(n)} of ` : ''}${many(R.res.n, 'realisation')}`);
  }

  ui.atStart(() => ui.exports('samples', [
    { label: 'CSV', hint: 'every realisation and its solids', run: () => { const R = run(); return ui.savePieces('simplefunctions_samples.csv', SFResults.csvParts(R, ui.csvLine), 'text/csv', many(R.res.n, 'realisation')); } },
    { label: 'Excel', hint: 'up to 100,000, with the summary', run: excel },
    { label: 'JSON', hint: 'to compare with here, later', run: results },
    null,
    { label: 'MATLAB, CSOL', hint: 'the elements of this run', run: () => matlab(false) },
    { label: 'MATLAB, CSOL, all', hint: '1e17 for those without a limit', run: () => matlab(true) },
    null,
    { label: 'Sampled constants', hint: 'log K° of each realisation, CSV', run: constants },
  ]));
}(window.SFUI));

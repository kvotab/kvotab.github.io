/* ==========================================================================
   FARF31.HTML: THE TABLE AND THE SUMMARY

   Both are of the run they stand beside, with the case that run was made
   from: when the case has been changed since, it is the run's own values
   that are listed, not the ones in the fields.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, el, C, R: RES, T, state, fmt, table } = F;

  /* ----------------------------------------------------------------------
     The table
     ---------------------------------------------------------------------- */

  const UNIT_SETS = { mol: ['mol'], bq: ['bq'], sv: ['sv'], both: ['mol', 'bq'], all: ['mol', 'bq', 'sv'] };

  /** The times typed over the table: { times: null } when it has the run's own. */
  function ownTimes() {
    const text = state.view.tableTimes.trim();
    return text ? T.times(text) : { times: null, error: '' };
  }

  /** What the table shows, as head and rows of numbers; null with no run. */
  function tableOf() {
    const R = state.result;
    if (!R || !R.times.length) return null;
    const own = ownTimes();
    return RES.table(R, { units: UNIT_SETS[state.view.tableUnits], times: own.error ? null : own.times, factors: F.factorsOf(R), sum: state.view.sum });
  }

  function drawTable() {
    const R = state.result, own = ownTimes(), t = tableOf(), box = $('f31Table');
    F.fieldError($('f31TableTimes'), own.error);
    F.putField($('f31TableTimes'), state.view.tableTimes);
    $('f31TableSum').disabled = state.view.tableUnits === 'mol';
    $('f31TableEmpty').hidden = !!t;
    if (!t) { box.replaceChildren(); $('f31TableNote').textContent = ''; $('f31TableEmpty').textContent = R && R.empty ? 'The output is empty: the travel time is negative.' : 'Run the model to get the table.'; return; }
    if (t.head.length < 2) { box.replaceChildren(); $('f31TableEmpty').hidden = false; $('f31TableEmpty').textContent = 'No nuclide has a factor (Sv/Bq): give them on the Input tab.'; $('f31TableNote').textContent = ''; return; }
    const show = t.rows.slice(0, state.tableLimit);
    box.replaceChildren(table(t.head, show.map((r) => r.map((v, q) => (q ? v.toExponential(6) : String(Number(v.toPrecision(7)))))), { caption: 'The release at each time', text: [] }));
    if (show.length < t.rows.length) box.append(el('p', { class: 'f31-more' }, el('button', { type: 'button', class: 'f31-btn secondary small', text: `Show ${Math.min(1000, t.rows.length - show.length)} more`, on: { click: () => { state.tableLimit += 1000; F.draw(); } } })));
    $('f31TableNote').textContent = `${t.rows.length} time${t.rows.length === 1 ? '' : 's'}${show.length < t.rows.length ? `, ${show.length} shown` : ''}`;
  }

  /* ----------------------------------------------------------------------
     The summary
     ---------------------------------------------------------------------- */

  const named = (name) => el('span', { class: 'f31-name' }, el('i', { class: 'f31-dot', style: `background:${F.colorOf(name)}` }), name);
  const inf = (v, unit) => (v === Infinity ? 'infinite' : `${fmt(v)}${unit ? ` ${unit}` : ''}`);

  function caseParts(input, kase) {
    const p = input.params, one = new Set(input.nuclides.map((n) => n.de)).size === 1;
    const facts = [['Case', kase.casename], ['Travel time tw', `${fmt(p.tw)} a`], ['Peclet number', inf(p.Pe)], ['aw', `${fmt(p.aw)} 1/m`], ['F-factor tw·aw', `${fmt(p.tw * p.aw)} a/m`], ['Porosity ε', fmt(p.eps)],
      ['Penetration depth x0', inf(p.x0, 'm')], ['Rock density ρ', `${fmt(p.rho)} kg/m³`], ['Diffusivity De', one && kase.diffusivity === 'SINGLE' ? `${fmt(input.nuclides[0].de)} m²/a for all` : 'per element']];
    const factors = kase.nuclides.map((n) => n.factor), dose = factors.some((f) => f !== null);
    const rows = input.nuclides.map((n, i, all) => {
      const R = p.eps + n.kd * p.rho, Rf = 1 + (n.ka || 0) * p.aw, fills = p.x0 === Infinity || !(n.de > 0) ? Infinity : p.x0 * p.x0 * R / n.de, full = p.x0 === Infinity ? Infinity : Rf + p.aw * p.x0 * R;
      return [named(n.name), fmt(n.thalf), fmt(n.kd), fmt(R), fmt(n.ka || 0), fmt(Rf), fmt(n.de), fmt(fills), fmt(full), ...(dose ? [factors[i] === null ? '–' : fmt(factors[i])] : []),
        [i > 0 && all[i - 1].daughter ? `← ${all[i - 1].name}` : '', n.source ? 'source' : ''].filter(Boolean).join(' · ')];
    });
    return [
      el('div', { class: 'f31-kv' }, facts.map(([a, b]) => el('div', {}, el('b', { text: a }), el('span', { text: b })))),
      table(['Nuclide', 'T½ (a)', 'Kd (m³/kg)', { text: 'R', title: 'ε + Kd·ρ, the matrix’s capacity relative to water' }, 'Ka (m)', { text: 'Rf', title: '1 + Ka·aw, the retardation in the flowing water' }, 'De (m²/a)', { text: 'matrix fills in (a)', title: 'x0²R/De' }, { text: 'retardation when filled', title: 'Rf + aw·x0·R' }, ...(dose ? ['dose factor (Sv/Bq)'] : []), 'chain'], rows, { caption: 'The nuclides of the run', text: [0, dose ? 10 : 9] }),
    ];
  }

  function remarks(R) {
    const out = [], say = (text, ok) => out.push(el('li', { class: ok ? 'ok' : null, text }));
    if (R.stale) say('The case has been changed since this run; what is listed here is the run’s own.');
    for (const n of R.notes || []) say(n);
    if (R.check) {
      const w = R.check.where;
      say(`Check: ${R.check.count} samples recomputed by ${R.check.method === 'dehoog' ? 'de Hoog’s method' : 'the saddle-point method'}; the largest relative difference over values above 1e-6 of each peak is ${fmt(R.check.worst, 2)}${w ? ` (${R.names[w.i]} ← ${R.names[w.j]} at ${fmt(w.t)} a)` : ''}.`, R.check.worst < 1e-6);
    }
    if (R.infPe) say(`Plug flow (Pe = ∞): each response starts at t = Rf·tw exactly${R.rf && R.rf.some((x) => x !== 1) ? ', Rf the retardation by fracture sorption' : ''}.`, true);
    return out.length ? el('ul', { class: 'f31-warnings' }, out) : null;
  }

  function peaks(R) {
    const factors = F.factorsOf(R), dose = factors.some((f) => f !== null);
    const row = (q) => [named(q.name), fmt(q.t, 5), fmt(q.mol, 5), fmt(q.bq, 5), ...(dose ? [q.sv === null ? '–' : fmt(q.sv, 5)] : []), fmt(q.released), q.entered === null ? '–' : fmt(q.entered)];
    const rows = RES.figures(R, factors).map(row);
    if (R.names.length > 1) for (const u of ['bq', ...(dose ? ['sv'] : [])]) {
      if (RES.inTotal(R, u, factors).length < 2) continue;
      const pk = RES.totalPeak(R, u, factors);
      rows.push({ cls: 'total', cells: [`sum in ${RES.UNITS[u].rate}`, fmt(pk.t, 5), '', u === 'bq' ? fmt(pk.rate, 5) : '', ...(dose ? [u === 'sv' ? fmt(pk.rate, 5) : ''] : []), '', ''] });
    }
    return table(['Nuclide', 'peak at (a)', 'peak (mol/a)', 'peak (Bq/a)', ...(dose ? ['peak (Sv/a)'] : []), { text: 'released (mol)', title: 'The integral of the release over the output times' }, 'entered (mol)'], rows, { caption: 'The highest release of each nuclide, and the amounts' });
  }

  function responses(R) {
    return [
      el('h3', { text: 'Unit responses' }),
      el('p', { class: 'f31-muted f31-measure', text: 'T(0) is the fraction of a pulse that leaves the tube, from the Laplace domain; “by the last time” is the part of it that has left by the last time of the response, the same unless the response has a tail beyond the output times (an infinite matrix without decay). The integral of the computed response must equal it: a response that does not is marked here and named in the notes above, and the release computed from it is not reliable.' }),
      table(['Response', 'T(0)', { text: 'by the last time', title: 'What leaves the tube by the response’s last time' }, 'integral', 'peak at (a)', 'peak (1/a)', 'points'],
        R.responses.map((r) => ({ cls: r.balanced === false ? 'bad' : null, cells: [F.pairName(r), fmt(r.T0, 6), r.expected === null || r.expected === undefined ? '–' : fmt(r.expected, 6), fmt(r.integral, 6), r.t.length ? fmt(r.tPeak) : '–', fmt(r.peak), r.t.length] })), { caption: 'The unit responses and their mass balance' }),
    ];
  }

  function against(R) {
    return state.refs.filter((r) => r.comparison).flatMap((ref) => [
      el('h3', { text: `Against ${ref.name}` }),
      ref.comparison.length ? table([ref.kind === 'responses' ? 'Response' : 'Nuclide', 'times', { text: 'difference above 1e-6', title: 'The largest relative difference over values above 1e-6 of the file’s peak' }, 'at (a)', { text: 'above 1e-3', title: 'The same over values above 1e-3 of the peak' }, 'its peak', 'at (a)'],
        ref.comparison.map((q) => [ref.kind === 'responses' ? q.name : named(q.name), q.points, q.used ? fmt(q.w6, 3) : '–', q.used ? fmt(q.t6) : '–', q.used ? fmt(q.w3, 3) : '–', fmt(q.peak), fmt(q.tPeak)]), { caption: `The run against ${ref.name}` })
        : el('p', { class: 'f31-muted', text: `It has no ${ref.kind === 'responses' ? 'response' : 'nuclide'} of this case.` }),
    ]);
  }

  function drawSummary() {
    const R = state.result, m = C.modelInput(state.kase), box = $('f31Summary');
    if (!R) {
      box.replaceChildren(el('h3', { text: 'The case' }), ...(m.error ? [] : caseParts(m.input, state.kase)), el('p', { class: 'f31-muted', text: m.error || 'Press Run for the results.' }));
      return;
    }
    const tm = R.timing || {};
    box.replaceChildren(...[
      el('h3', { text: 'The case' }), ...caseParts(R.input, R.kase),
      el('h3', { text: 'Results' }), remarks(R), ...(R.empty ? [] : [peaks(R), ...responses(R)]), ...against(R),
      el('p', { class: 'f31-muted', text: `Method: ${C.METHOD[R.input.settings.method] || ''}. Time: ${fmt(tm.responses / 1000, 3)} s for the responses, ${fmt(tm.output / 1000, 3)} s for the output, ${fmt(tm.check / 1000, 3)} s for the check; ${(tm.evaluations || 0).toLocaleString('en')} evaluations of the transfer matrix. Output from ${fmt(R.tStart)} to ${fmt(R.tEnd)} a.` }),
    ].filter(Boolean));
  }

  Object.assign(F, { tableOf, drawTable, drawSummary });
}(window.F31));

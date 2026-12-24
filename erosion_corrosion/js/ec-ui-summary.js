/* ==========================================================================
   EROSION_CORROSION.HTML: SUMMARY

   What a run comes to, from the most asked for to the least: a few figures
   large, what there is to look at in the case and its data, how it goes from
   all positions to the failures, what each criterion rejects, the key
   outputs, each realisation, and the settings that are not the usual ones.
   All of it is of the run that is shown, also when the case has been changed
   since.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, el, R, C, T, state, fmt, fmtYears, count, table } = F;

  const few = (x) => fmt(x, 4);

  /* ----------------------------------------------------------------------
     The figures at the top
     ---------------------------------------------------------------------- */

  /** One figure: { label, value, under }. */
  function cards(run) {
    const { summary: s, results } = run.out;
    const n = results.length;
    const { tLim } = results[0].key;
    const lim = fmtYears(tLim);
    const range = (key, f) => { const x = s[key]; return n < 2 ? '' : x.min === x.max ? 'in every realisation' : `${f(x.min)} to ${f(x.max)}`; };
    const mean = (key, f) => f(s[key].mean);
    const some = s.earliestFailure.n;
    const out = [
      { label: 'Failed canisters, corrected mean', value: mean('meanFailedCorrected', few), under: n < 2 ? `${few(s.meanFailed.mean)} without the correction` : range('meanFailedCorrected', few) },
    ];
    if (tLim > 1e5) out.push({ label: 'The same at 100,000 years', value: mean('meanFailed1e5Corrected', few), under: range('meanFailed1e5Corrected', few) });
    out.push(
      { label: 'Fail at the highest sulphide', value: mean('nFailedHighestHs', few), under: n < 2 ? `of ${count(results[0].key.nAccepted, 'accepted position')}` : range('nFailedHighestHs', few) },
      { label: 'Earliest failure, years', value: some ? fmtYears(s.earliestFailure.min) : 'none', under: !some ? `in ${lim} years` : n < 2 ? '' : some < n ? `${count(n - some, 'realisation')} without a failure` : `the latest first failure: ${fmtYears(s.earliestFailure.max)}` },
      { label: `Advective positions at ${lim} years`, value: mean('nAdvAtLim', few), under: range('nAdvAtLim', few) },
      { label: 'Rejected positions', value: mean('nReject', few), under: `${T.pct(s.nReject.mean / s.nTot.mean)} of ${fmt(s.nTot.mean)}` },
    );
    return out;
  }

  /* ----------------------------------------------------------------------
     The tables
     ---------------------------------------------------------------------- */

  const heading = (text) => el('h3', { text });

  /** From all positions to the failures. */
  function funnelTable(run, many) {
    return table(['', ...(many ? ['least', 'mean', 'most'] : ['positions']), 'of those before', ''], R.funnel(run).map((s) => ({
      cls: s.id === 'mean' || s.id === 'corrected' ? 'total' : null,
      cells: [s.label, ...(many ? [s.min, s.mean, s.max] : [s.mean]).map(few),
        s.share === null ? '' : el('span', { class: 'ec-share' }, el('i', {}, el('i', { style: `width:${Math.min(100, 100 * s.share).toFixed(1)}%` })), T.pct(s.share)), s.why],
    })), { caption: 'From all positions to the failed canisters', words: [many ? 5 : 3], cls: 'ec-funnel' });
  }

  /** What each criterion rejects. */
  function rejectionTable(run, many) {
    const num = (s) => (many && s.min !== s.max ? el('span', {}, few(s.mean), el('small', { text: ` ${few(s.min)}–${few(s.max)}` })) : few(s.mean));
    return table(['Criterion', '', many ? 'holds for, mean' : 'holds for', 'only this one', 'could fail', 'holds when'],
      R.rejection(run).map((c) => ({ cls: c.on ? null : 'dim', cells: [c.label, c.on ? 'on' : 'off', num(c.holes), num(c.alone), num(c.failing), c.test] })), { caption: 'What each rejection criterion does', text: [0, 1], words: [5], cls: 'ec-rejection' });
  }

  function keyTable(run, many) {
    return table(['', ...(many ? ['least', 'mean', 'most'] : ['']), ''], R.keyTable(run).map((r) => {
      if (r.group) return { cls: 'group', cells: [r.group, ...(many ? ['', '', ''] : ['']), ''] };
      const v = (x) => (x === null || x === undefined ? 'none' : r.f(x));
      return [r.label, ...(!many ? [v(r.values[0])] : r.one ? ['', v(r.values[0]), ''] : r.min === null ? ['', r.values.some(Boolean) ? 'in some' : v(r.values[0]), ''] : [v(r.min), v(r.mean), v(r.max)]), r.desc];
    }), { caption: 'Key outputs', words: [many ? 4 : 2], cls: 'ec-key-outputs' });
  }

  /** A row for each realisation. */
  function realisationTable(run) {
    const lim = fmtYears(run.out.results[0].key.tLim);
    const look = (ri) => { state.view.holeReal = String(ri); state.view.holesAs = 'table'; F.showTab('holes'); };
    return table(['', 'Realisation', 'positions', 'rejected', ...[`advective at ${lim} yr`, 'failed, corrected mean', 'at the highest sulphide', 'earliest failure, yr', 'failure times'].map((text) => ({ text, cls: 'wrap' }))],
      run.out.results.map((r, ri) => {
        const k = r.key;
        return [`r${ri + 1}`, el('button', { type: 'button', class: 'ec-link', text: run.names[ri], on: { click: () => look(ri) } }), fmt(k.nTot), fmt(k.nReject), fmt(k.nAdvAtLim), few(k.meanFailedCorrected), fmt(k.nFailedHighestHs), k.earliestFailure === null ? 'none' : fmtYears(k.earliestFailure), fmt(k.nFailRows)];
      }), { caption: 'The realisations', text: [0, 1] });
  }

  /** The settings that are not the usual ones, and what the run was made from. */
  function settings(run) {
    const k = run.kase;
    const other = C.differences(C.fresh(), k).filter((d) => d.key !== 'hs' && d.key !== 'hydroFiles');
    const hs = run.sulphide;
    const facts = [
      ['Hydro data', run.names.join(', ')],
      ['Sulphide', `${hs.name}: ${count(hs.values.length, 'value')}, highest ${fmt(run.out.results[0].key.hsMax, 3)} M, mean ${fmt(run.out.results[0].key.hsMean, 3)} M`],
    ];
    const preset = C.presetOf(k);
    return [
      heading('The case'),
      el('p', { class: 'ec-case-facts' }, ...facts.flatMap(([a, b], j) => [j ? el('br') : null, el('span', { class: 'ec-muted', text: `${a}: ` }), b])),
      other.length ? table(['Setting', 'here', 'usual'], other.map((d) => [F.M.PARAM_BY_KEY[d.key] ? el('button', { type: 'button', class: 'ec-link', text: d.label, on: { click: () => F.toParam(d.key) } }) : d.label, el('b', { text: d.b }), el('span', { class: 'dim', text: d.a })]), { caption: 'Settings that are not the usual ones', text: [0] })
        : el('p', { text: 'Every parameter is at its default, the value of the PSAR.' }),
      preset && other.length ? el('p', { class: 'ec-muted', text: `These are the ${preset.label} settings.` }) : null,
    ];
  }

  /** What there is to look at: slips in the case, and what is odd in the data. */
  function oddities(run) {
    return [...C.hints(run.kase, run.tables).map((h) => h.text), ...run.sulphide.remarks, ...F.gathered(run.tables.map((table, j) => ({ name: run.names[j], twin: run.twins[j], table }))).filter((g) => g.odd).map((g) => g.text)];
  }

  /* ----------------------------------------------------------------------
     The tab
     ---------------------------------------------------------------------- */

  let drawn = null;     // the run that is written there

  function drawSummary() {
    const { run } = state;
    const none = F.nothing('what it comes to');
    $('ecStart').hidden = state.hydro.length > 0;
    $('ecSummaryEmpty').hidden = !none || !state.hydro.length;
    $('ecSummaryAll').hidden = !!none;
    if (none) { drawn = null; $('ecSummaryEmpty').replaceChildren(...none); return; }
    $('ecRunName').textContent = run.label;
    const many = run.out.results.length > 1;
    if (drawn === run) return;
    drawn = run;
    $('ecRunWhat').textContent = `${many ? `${run.names.length} realisations` : run.names[0]}, ${count(run.out.results.reduce((s, r) => s + r.n, 0), 'deposition hole')}${many ? ' in all: the figures are means' : ''}`;
    $('ecCards').replaceChildren(...cards(run).map((c) => el('div', { class: 'ec-card' }, el('dt', { text: c.label }), el('dd', { class: 'ec-card-value', text: c.value }), el('dd', { class: 'ec-card-range', text: c.under }))));
    const odd = oddities(run);
    $('ecSummary').replaceChildren(...[
      odd.length ? el('ul', { class: 'ec-warnings' }, odd.map((t) => el('li', { text: t }))) : null,
      heading('From all positions to the failures'), funnelTable(run, many),
      heading('What the criteria reject'), rejectionTable(run, many),
      ...(many ? [heading('Each realisation'), realisationTable(run)] : []),
      heading('Key outputs'), keyTable(run, many),
      ...settings(run),
    ].filter(Boolean));
  }

  Object.assign(F, { drawSummary });
}(window.EC));

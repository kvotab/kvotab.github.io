/* ==========================================================================
   EROSION_CORROSION.HTML: FAILURE TIMES

   The table of failure times: a row for each hole and sulphide value that
   fails in time, which is what the radionuclide transport calculations start
   from. Its headings sort it, and a hole's ID leads to that hole.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, el, R, state, count } = F;

  const FIRST = 300;           // rows are drawn, and a thousand more at each press
  const MORE = 1000;
  let shown = FIRST;
  let of = '';                 // what the rows drawn are of: other rows start from the first again

  /** The choice of a realisation, filled for the run; `all` is the first choice where the tab can show them together. */
  function realChoice(select, value, all) {
    const names = state.run.names;
    F.fillSelect(select, [...(all ? [['all', all]] : []), ...names.map((n, i) => [String(i), `r${i + 1}: ${n}`])], value);
  }
  /** A choice that the run has: 'all', or a realisation there is. */
  const realOf = (value, all) => (value === 'all' ? (all ? 'all' : '0') : Number(value) < state.run.out.results.length ? value : all ? 'all' : '0');

  /** The rows as they are chosen and sorted. */
  function failureRows() {
    const real = realOf(state.view.failReal, true);
    const words = state.find.failures.trim().toLowerCase();
    const rows = state.run.out.table.filter((r) => (real === 'all' || r.dfn === Number(real) + 1) && (!words || String(r.id).toLowerCase().includes(words)));
    const { key, asc } = state.sort.failures;
    return R.sorted(rows, key, asc);
  }
  const columns = () => R.FAILURE_COLUMNS.filter((c) => !c.many || state.run.out.results.length > 1);

  /** Under a table that shows its first rows: how many, and the button for more. */
  function moreLine(box, rows, n, again) {
    box.hidden = rows.length <= n;
    if (!box.hidden) box.replaceChildren(el('span', { class: 'ec-muted', text: `The first ${n.toLocaleString('en')} of ${rows.length.toLocaleString('en')}.` }), el('button', { type: 'button', class: 'ec-btn secondary small', text: rows.length - n > MORE ? `Show ${MORE.toLocaleString('en')} more` : 'Show the rest', on: { click: again } }));
  }

  function drawFailures() {
    const none = F.nothing('the table of failure times') || (state.run.out.table.length ? null : [`No canister fails in ${F.fmtYears(state.run.out.results[0].key.tLim)} years: the table is empty.`]);
    $('ecFailEmpty').hidden = !none;
    $('ecFailTable').hidden = !!none;
    $('ecFailMore').hidden = true;
    $('ecFailNote').textContent = '';
    if (none) { $('ecFailEmpty').replaceChildren(...none); return; }
    realChoice($('ecFailReal'), realOf(state.view.failReal, true), 'all');
    const rows = failureRows();
    const as = JSON.stringify([state.run.key, state.view.failReal, state.find.failures, state.sort.failures]);
    if (as !== of) { of = as; shown = FIRST; }
    const holes = new Set(rows.map((r) => `${r.dfn}|${r.id}`)).size;
    $('ecFailNote').textContent = rows.length ? `${count(rows.length, 'failure time')} of ${count(holes, 'hole')}` : 'No hole has this in its ID.';
    F.grid($('ecFailTable'), {
      columns: columns(), rows: rows.slice(0, shown), sort: state.sort.failures, again: () => { F.save(); drawFailures(); },
      caption: 'Failure times: a row for each hole and sulphide value that fails in time', press: (r) => F.lookAt(r.dfn - 1, r.id),
    });
    moreLine($('ecFailMore'), rows, shown, () => { shown += MORE; drawFailures(); });
  }

  /** The table as it is chosen and sorted, for a file: the numbers in full. */
  function failureTable() {
    const cols = columns();
    const many = state.run.out.results.length > 1;
    const head = cols.map((c) => `${c.label}${c.unit ? ` (${c.unit})` : ''}`);
    return [[...head, ...(many ? ['Hydro data'] : [])], ...failureRows().map((r) => [...cols.map((c) => R.cell(r[c.key])), ...(many ? [r.realisation] : [])])];
  }

  Object.assign(F, { drawFailures, failureTable, realChoice, realOf, moreLine, FIRST, MORE });
}(window.EC));

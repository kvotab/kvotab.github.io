/* ==========================================================================
   EROSION_CORROSION.HTML: RUNS BESIDE EACH OTHER

   A run is kept with its case, the names of its hydro data, its key outputs
   and the corrected mean against time: what the comparison needs, and little
   enough for the browser to keep between visits. The hydro data are not
   kept. The run of the case as it is comes first, and the others are
   compared with it. A run can also come out of a workbook of results, `from`
   its name (ec-workbook.js).
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, el, C, R, T, V, W, state, fmt, fmtYears, count, table } = F;

  const MOST_LINES = 8;        // that every eye tells apart
  const CURVE = 150;           // points of a curve kept
  /** What is kept of a run's key outputs: [key, what a file calls it]. */
  const MEASURES = [
    ['nReject', 'Rejected positions'], ['earliestAdvection', 'Earliest advective time (yr)'], ['nAdv1e5', 'Advective positions at 100,000 yr'], ['nAdvAtLim', 'Advective positions'],
    ['earliestFailure', 'Earliest failure (yr)'], ['meanFailed1e5Corrected', 'Failed canisters at 100,000 yr, corrected mean'], ['meanFailedCorrected', 'Failed canisters, corrected mean'],
    ['nFailedHighestHs', 'Failed canisters at the highest sulphide'], ['nTot', 'Positions'],
  ];

  /* ----------------------------------------------------------------------
     Keeping
     ---------------------------------------------------------------------- */

  /** A number to five digits, for the curve: a store has only so much room. */
  const short = (x) => Number(x.toPrecision(5));

  const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  /** The key outputs of `from`, whatever that is, each as { min, mean, max, n }. */
  const measuresOf = (from) => Object.fromEntries(MEASURES.map(([k]) => { const s = F.isMap(from[k]) ? from[k] : {}; return [k, { min: num(s.min), mean: num(s.mean), max: num(s.max), n: num(s.n) || 0 }]; }));

  /** What a run is to this tab: the run shown, or one to keep. `plain`: its hydro data have one path for a hole, and no particles to choose from. */
  function takenOf(run) {
    const { summary, results } = run.out;
    const m = measuresOf(summary);
    const h = R.history(run, CURVE).nFail;
    return { id: 0, name: run.label, kase: run.kase, n: results.length, tLim: results[0].key.tLim, sulphide: run.sulphide.name, m, curve: { x: h.x.map(short), y: h.mean.map(short) }, slot: -1, plain: !run.tables.some((t) => t.base), from: '', notes: [], unlisted: [] };
  }
  let nowOf = { run: null, taken: null };
  /** The run that is shown, as one that can be kept: its results are gone through once; its name and its case, which can change without them, are as they are. */
  function now() {
    const { run } = state;
    if (nowOf.run !== run) nowOf = { run, taken: takenOf(run) };
    return { ...nowOf.taken, name: run.label, kase: run.kase };
  }

  /** How the cases of two runs differ, without what makes no difference to them: which particle, where there are none, and how the size of the layout is given, where it is the same. */
  const between = (a, b) => C.differences(a.kase, b.kase).filter((d) => !(d.key === 'particles' && (a.plain || b.plain)) && !(d.key === 'totalHoles' && a.m.nTot.mean === b.m.nTot.mean));
  const sameRun = (a, b) => !between(a, b).length && JSON.stringify(a.m) === JSON.stringify(b.m);

  /** The hydro data of a run in few words. */
  const filesOf = (r) => { const [first, ...more] = r.kase.hydroFiles.map(T.bare); return !first ? 'none' : more.length ? `${first} and ${more.length} more` : first; };

  /** A name that says what is other than in the run kept last, where the case has none of its own. */
  function nameFor(run) {
    if (run.kase.name) return run.kase.name;
    const last = state.kept[state.kept.length - 1];
    const d = last ? between(last, run) : [];
    if (!d.length || d.length > 3) return run.name;
    return d.map((q) => (q.key === 'hydroFiles' ? `other hydro data: ${filesOf(run)}` : q.key === 'hs' ? run.sulphide : `${q.label}: ${q.b}`)).join(', ').slice(0, 90);
  }

  /** The least colour that is not taken, or -1. */
  function freeSlot() { const used = new Set(state.kept.map((r) => r.slot)); for (let q = 0; q < MOST_LINES; q++) if (!used.has(q)) return q; return -1; }

  function keepRun() {
    F.finish();
    if (!state.run) { F.say(state.hydro.length ? 'There is no run to keep: press Run first.' : 'Load hydro data first: then there is a run to keep.'); return; }
    if (state.stale) { F.say('The case has been changed since this run: press Run, and keep that.'); return; }
    const run = now();
    const had = state.kept.find((r) => !r.from && sameRun(r, run));
    if (had) { F.say(`This run is kept already, as “${had.name}”.`); return; }
    if (state.kept.length >= F.MOST_KEPT) { F.say(`${F.MOST_KEPT} runs are kept, which is the most there can be: take one out in Compare.`); return; }
    const item = { ...run, id: F.nextId(), name: nameFor(run), kase: C.copy(run.kase), slot: freeSlot() };
    state.kept.push(item);
    F.save();
    F.draw();
    F.say(`Kept as “${item.name}”${state.full ? ', until the page is closed: the browser has no room for more' : ''}.`, state.tab === 'compare' ? null : { label: 'Compare', tab: 'compare', run: () => F.showTab('compare') });
  }

  function drop(item) {
    const q = state.kept.indexOf(item);
    state.kept.splice(q, 1);
    F.save();
    F.draw();
    F.say(`“${item.name}” is taken out.`, { label: 'Undo', run: () => { if (item.slot >= 0 && state.kept.some((r) => r.slot === item.slot)) item.slot = freeSlot(); state.kept.splice(q, 0, item); F.save(); F.draw(); } });
  }
  function dropAll() {
    const was = state.kept;
    state.kept = [];
    F.save();
    F.draw();
    F.say(`${count(was.length, 'run')} taken out.`, { label: 'Undo', run: () => { state.kept = was; F.save(); F.draw(); } });
  }

  function takeCase(item) {
    const kase = C.copy(item.kase);
    kase.name = item.name.slice(0, 120);
    F.takeCase({ kase, notes: [...item.notes, W.untold(item.unlisted)] }, `the case of “${item.name}”`, item.from ? `The case of “${item.name}” is taken from its workbook.` : `The case of “${item.name}” is back.`);
  }

  /* For the browser's store, and out of it: whatever that holds. `series` has the sulphide values, which many runs can have in common. */
  function keptForJson(r, series) {
    const kase = C.forJson(r.kase);
    const { file } = kase.hs;
    if (file && file.values.length) {
      const same = (a) => a.length === file.values.length && a.every((x, i) => x === file.values[i]);
      const at = series.findIndex(same);
      file.at = at < 0 ? series.push(file.values) - 1 : at;
      file.values = [];
    }
    return { name: r.name, kase, n: r.n, tLim: r.tLim, sulphide: r.sulphide, m: r.m, curve: r.curve, slot: r.slot, plain: r.plain, from: r.from, notes: r.notes, unlisted: r.unlisted };
  }
  function keptFromJson(o, series) {
    if (!F.isMap(o) || !F.isMap(o.m) || typeof o.name !== 'string') return null;
    const file = F.isMap(o.kase) && F.isMap(o.kase.hs) && o.kase.hs.file;
    if (file && Array.isArray(series) && Array.isArray(series[file.at])) file.values = series[file.at];
    const texts = (a) => (Array.isArray(a) ? a.filter((s) => typeof s === 'string') : []);
    const c = F.isMap(o.curve) && Array.isArray(o.curve.x) && Array.isArray(o.curve.y) && o.curve.x.length === o.curve.y.length && [...o.curve.x, ...o.curve.y].every(Number.isFinite) ? o.curve : { x: [], y: [] };
    return { id: F.nextId(), name: o.name.slice(0, 120), kase: C.clean(o.kase).kase, n: num(o.n) || 1, tLim: num(o.tLim) || 1e6, sulphide: String(o.sulphide || ''), m: measuresOf(o.m), curve: { x: c.x, y: c.y }, slot: c.x.length && Number.isInteger(o.slot) && o.slot >= 0 && o.slot < MOST_LINES ? o.slot : -1,
      plain: !!o.plain, from: String(o.from || ''), notes: texts(o.notes), unlisted: texts(o.unlisted).filter((k) => F.M.PARAM_BY_KEY[k]) };
  }

  /* ----------------------------------------------------------------------
     Out of workbooks
     ---------------------------------------------------------------------- */

  /** The failure times of the runs that came out of a workbook during this visit: more than a browser can keep. */
  const timesOf = new WeakMap();

  /** Put the runs of workbooks, as ECWorkbook.load() gives them and `from` the file, among those kept. @returns {string} what is to be said of it */
  function addRuns(runs) {
    const [added, twice, left] = [[], [], []];
    for (const r of runs) {
      const item = { id: F.nextId(), name: r.name.slice(0, 120), kase: r.kase, n: r.n, tLim: r.tLim, sulphide: r.sulphide, m: measuresOf(r.m), curve: { x: r.curve.x.map(short), y: r.curve.y.map(short) }, slot: timed(r) ? freeSlot() : -1, plain: r.plain, from: r.from, notes: r.notes, unlisted: r.unlisted };
      const had = state.kept.find((q) => q.from === r.from && sameRun(q, item));
      if (!had && state.kept.length >= F.MOST_KEPT) { left.push(r.from); continue; }
      if (!had) state.kept.push(item);
      timesOf.set(had || item, r.rows);
      (had ? twice : added).push(r.from);
    }
    F.save();
    return [
      added.length === 1 ? `${added[0]} has the results of a run, which is on the Compare tab.` : added.length ? `The runs of ${count(added.length, 'workbook')} are on the Compare tab.` : '',
      twice.length ? `${T.listed(twice, 4)} ${twice.length > 1 ? 'are' : 'is'} there already.` : '',
      left.length ? `${F.MOST_KEPT} runs are kept, which is the most there can be: ${T.listed(left, 4)} ${left.length > 1 ? 'are' : 'is'} left out.` : '',
    ].filter(Boolean).join(' ');
  }

  const verdicts = new WeakMap();
  /** What the failure times of a workbook's run are against those of the run shown, when the two are of one case and the same data; else null. */
  function verdictOf(item) {
    const { run } = state;
    if (!run || !timesOf.has(item)) return null;
    if (!verdicts.has(item) || verdicts.get(item).run !== run) verdicts.set(item, { run, found: W.against({ ...item, rows: timesOf.get(item) }, run) });
    return verdicts.get(item).found;
  }

  /** What is to be known of the runs out of workbooks, each thing once with the names of those it is said of. */
  function drawRemarks() {
    const by = new Map();
    const add = (item, text, odd) => { if (!text) return; if (!by.has(text)) by.set(text, { of: [], odd }); by.get(text).of.push(item.name); };
    for (const r of state.kept) { const a = verdictOf(r); if (a) add(r, W.verdict(a), !W.agrees(a)); }
    for (const r of state.kept) for (const t of [...r.notes, W.untold(r.unlisted)]) add(r, t, false);
    $('ecCmpRemarks').replaceChildren(...[...by].map(([text, g]) => el('li', { class: g.odd ? 'odd' : null }, el('b', { text: `${T.listed(g.of, 4)}: ` }), text)));
  }

  /* ----------------------------------------------------------------------
     The figures
     ---------------------------------------------------------------------- */

  const outOf = (key) => V.OUTPUTS.find((o) => o.key === key);

  /**
   * The runs as they are shown, each with `item`, the one kept: that of the
   * case as it is comes first, or is marked where it is kept already; or all
   * by size.
   */
  function listed() {
    const run = state.run && now();
    const had = run && state.kept.find((r) => !r.from && sameRun(r, run));
    const all = [...(run && !had ? [{ ...run, isNow: true, item: null, name: 'The case now' }] : []), ...state.kept.map((r) => ({ ...r, item: r, isNow: r === had }))];
    if (!state.view.cmpSort) return all;
    const of = (r) => { const x = r.m[state.view.cmpOut]; return x && x.mean !== null ? x.mean : outOf(state.view.cmpOut).time ? Infinity : -Infinity; };
    return all.sort((a, b) => of(b) - of(a) || 0);
  }

  /**
   * Rows with a dot at the mean and a line from the least to the most: runs
   * here, and the variants of the Variations tab. Each { name, s: {min,
   * mean, max}, strong, color }.
   */
  function rangeFigure(rows, o, log, keep) {
    const ink = F.ink('--text-primary');
    const soft = F.ink('--text-muted');
    const f = (x) => (o.time ? fmtYears(x) : o.f(x));
    const has = rows.filter((r) => r.s && r.s.mean !== null);
    if (!has.length) return { empty: o.time ? 'It happens in none of them.' : 'There is nothing to draw.' };
    if (log && !has.some((r) => r.s.mean > 0)) return { empty: 'Every value is 0, which a log scale has no place for.' };
    const at = (r) => rows.length - 1 - rows.indexOf(r);
    const color = (r) => r.color || (r.strong ? ink : F.color(0));
    const traces = [];
    const wide = has.filter((r) => r.s.max > r.s.min && (!log || r.s.max > 0));
    const floor = log ? Math.min(...has.flatMap((r) => [r.s.min, r.s.mean, r.s.max]).filter((x) => x > 0)) / 2 : 0;
    for (const r of wide) traces.push({ type: 'scatter', mode: 'lines', x: [log ? Math.max(r.s.min, floor) : r.s.min, r.s.max], y: [at(r), at(r)], line: { color: color(r), width: 2.4 }, opacity: 0.55, hoverinfo: 'skip', showlegend: false });
    const drawn = has.filter((r) => !log || r.s.mean > 0);
    traces.push({
      type: 'scatter', mode: 'markers', x: drawn.map((r) => r.s.mean), y: drawn.map(at), showlegend: false, marker: { color: drawn.map(color), size: 11, line: { color: F.ink('--bg-primary'), width: 1.5 } },
      text: drawn.map((r) => `<b>${F.plain(r.name)}</b><br>${f(r.s.mean)}${o.unit ? ` ${o.unit}` : ''}${r.s.max > r.s.min ? `, mean<br>${f(r.s.min)} to ${f(r.s.max)}` : ''}`), hovertemplate: '%{text}<extra></extra>',
    });
    const none = rows.filter((r) => !drawn.includes(r));
    const base = rows.find((r) => r.strong && drawn.includes(r));
    const title = `${o.label}${o.unit ? ` (${o.unit})` : ''}`;
    const most = Math.max(...has.map((r) => r.s.max));
    const least = Math.min(...has.map((r) => (log ? Math.max(r.s.min, floor) : 0)));
    const room = log ? 0.04 * (Math.log10(most / least) || 1) : 0;
    const range = log ? [Math.log10(least) - room, Math.log10(most) + room] : [0, most * 1.04 || 1];
    const cut = (s) => (s.length > 44 ? `${s.slice(0, 43)}…` : s);
    return {
      traces, high: 90 + 27 * rows.length,
      layout: F.layout({
        x: F.axis(title, log, range, log || !o.time ? {} : { tickformat: ',' }), y: F.axis('', false, [-0.6, rows.length - 0.4], { title: { text: '' }, tickmode: 'array', tickvals: rows.map(at), ticktext: rows.map((r) => (r.strong ? `<b>${F.plain(cut(r.name))}</b>` : F.plain(cut(r.name)))), showgrid: false, fixedrange: true }), keep,
        extra: {
          hovermode: 'closest', margin: { l: 20, r: 24, t: 30, b: 48 },
          shapes: base ? [{ type: 'line', layer: 'below', x0: base.s.mean, x1: base.s.mean, yref: 'paper', y0: 0, y1: 1, line: { color: soft, width: 1, dash: 'dot' } }] : [],
          annotations: none.map((r) => ({ xref: 'paper', x: 0, xanchor: 'left', xshift: 6, y: at(r), yanchor: 'middle', text: r.s && r.s.mean === 0 ? '0' : o.time ? 'never' : 'none', showarrow: false, font: { size: 11, color: soft } })),
        },
      }),
    };
  }

  /** The colour of a run: the ink for the case as it is, while it is not kept. */
  const colorOf = (r) => (r.item ? F.color(r.slot) : F.ink('--text-primary'));
  const drawn = (r) => !r.item || r.slot >= 0;
  /** Whether there is a curve of it: a workbook can lack the failure times of its run. */
  const timed = (r) => r.curve.x.length > 0;

  const numbersFigure = () => rangeFigure(listed().map((r) => ({ name: r.name, s: r.m[state.view.cmpOut], strong: r.isNow })), outOf(state.view.cmpOut), state.view.cmpLog, `k|${state.view.cmpOut}|${state.view.cmpLog}`);

  function timeFigure() {
    const log = state.view.cmpLogX;
    const rows = listed().filter(drawn);
    if (!rows.length) return { empty: state.kept.some(timed) ? 'Tick the runs to draw, in the list below.' : 'There is no curve to draw: the failure times are not in the workbooks of these runs.' };
    const x = R.stops(rows.map((r) => r.curve.x), log);      // of all of them: what is read off is read at one time
    const traces = rows.map((r) => {
      const y = R.stepAt(r.curve.x, x).map((j, i) => (j < 0 ? 0 : x[i] > r.tLim ? null : r.curve.y[j]));
      return F.line({ x, y, name: F.plain(r.name), line: { shape: 'hv', color: colorOf(r), width: r.isNow ? 2.8 : 1.8 }, ...F.told(y.map((v) => fmt(v, 4))) });
    });
    const from = Math.min(...rows.map((r) => r.curve.x[0]));
    const to = Math.max(...rows.map((r) => r.tLim));
    return { traces, layout: F.layout({ x: F.timeAxis(log, log ? [Math.log10(from), Math.log10(to)] : [0, to]), y: F.axis('failed canisters, corrected mean', false, null, { rangemode: 'tozero' }), keep: `kt|${log}` }) };
  }
  const compareFigure = () => (state.view.cmpAs === 'time' ? timeFigure() : numbersFigure());

  /* ----------------------------------------------------------------------
     The tables
     ---------------------------------------------------------------------- */

  const SHOWN = ['meanFailedCorrected', 'meanFailed1e5Corrected', 'nFailedHighestHs', 'earliestFailure', 'nAdvAtLim', 'earliestAdvection', 'nReject'];
  const HEADS = { meanFailedCorrected: 'failed, corrected mean', meanFailed1e5Corrected: 'at 100,000 yr', nFailedHighestHs: 'at the highest sulphide', earliestFailure: 'earliest failure, yr', nAdvAtLim: 'advective', earliestAdvection: 'earliest advection, yr', nReject: 'rejected' };

  /** A mean, and the range under it where there is one. For a time it is the first over the realisations that is told. */
  function numberCell(s, o) {
    const f = o.time ? fmtYears : o.f;
    if (!s || s.mean === null) return 'none';
    return el('span', { class: 'ec-ranged' }, f(s.mean), s.max > s.min ? el('small', { text: `${f(s.min)}–${f(s.max)}` }) : null);
  }

  /** Tick a run, or not: a line in the chart against time, which takes one of the eight colours. */
  function tick(item, on, box) {
    if (on) {
      const q = freeSlot();
      if (q < 0) { box.checked = false; F.say(`${MOST_LINES} lines are drawn, which is as many as can be told apart: take a tick away first.`); return; }
      item.slot = q;
    } else item.slot = -1;
    F.save();
    F.draw();
  }

  function drawList(rows) {
    const time = state.view.cmpAs === 'time';
    const box = $('ecCmpList');
    const tools = (r) => (!r.item ? '' : el('span', { class: 'ec-row-tools' }, r.isNow ? el('span', { class: 'ec-muted', text: 'the case now' }) : el('button', { type: 'button', class: 'ec-btn secondary small', text: 'Take its case', 'aria-label': `Take the case of ${r.name}`, on: { click: () => takeCase(r.item) } }),
      el('button', { type: 'button', class: 'ec-icon', text: '×', 'aria-label': `Take out ${r.name}`, on: { click: () => drop(r.item) } })));
    const nameCell = (r) => {
      const name = !r.item ? el('b', { text: r.name }) : el('input', { type: 'text', class: 'ec-rename', 'aria-label': 'Name of the run', maxlength: 120, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', value: r.name, 'data-was': r.name, on: { change: (ev) => { r.item.name = ev.target.value.trim() || r.item.name; F.putField(ev.target, r.item.name, true); F.save(); F.draw(); } } });
      const under = [r.n > 1 ? count(r.n, 'realisation') : '', !r.from ? '' : T.bare(r.from) === r.name ? 'from its workbook' : `from ${r.from}`, timed(r) ? '' : 'without the failure times'].filter(Boolean).join(', ');
      const named = under ? el('span', {}, name, el('small', { class: 'ec-under', text: under })) : name;
      if (!time) return named;
      return el('span', { class: 'ec-key' }, !r.item || !timed(r) ? el('span', { class: 'ec-tick-room' }) : el('input', { type: 'checkbox', checked: r.slot >= 0, 'aria-label': `Draw ${r.name}`, on: { change: (ev) => tick(r.item, ev.target.checked, ev.target) } }), drawn(r) ? F.key(colorOf(r)) : el('span', { class: 'ec-key-line' }), named);
    };
    const at = document.activeElement;
    if (at.matches('#ecCmpList .ec-rename') && at.value !== at.dataset.was) return;   // not under the hands: a name that is being typed stays until it is done
    F.anew(box, () => box.replaceChildren(table(['Run', ...SHOWN.map((k) => ({ text: HEADS[k], cls: 'wrap' })), ''], rows.map((r) => ({ cls: r.isNow ? 'now' : null, cells: [nameCell(r), ...SHOWN.map((k) => numberCell(r.m[k], outOf(k))), tools(r)] })), { caption: 'The runs and what they come to', cls: 'ec-runs' })));
  }

  /** The settings that are not the same in all of the runs: { columns: [{key, label}], rows: [[text, whether it is other]] }; the text is '' for what a run's workbook does not tell. */
  function differences(rows) {
    const base = rows.find((r) => r.isNow) || rows[0];
    const by = rows.map((r) => new Map(between(base, r).map((d) => [d.key, d])));
    const columns = [];
    for (const m of by) for (const [key, d] of m) if (!columns.some((c) => c.key === key)) columns.push({ key, label: d.label, base: d.a });
    return { columns, rows: rows.map((r, j) => columns.map((c) => { const d = by[j].get(c.key); return r.unlisted.includes(c.key) ? ['', false] : [c.key === 'hydroFiles' ? filesOf(r) : d ? d.b : c.base, !!d]; })) };
  }

  function drawDifferences(rows) {
    const { columns, rows: cells } = differences(rows);
    $('ecCmpDiff').replaceChildren(...(rows.length < 2 ? [] : [el('h3', { text: 'What differs' }), columns.length
      ? table(['Run', ...columns.map((c) => ({ text: c.label, cls: 'wrap' }))], rows.map((r, j) => ({ cls: r.isNow ? 'now' : null, cells: [r.isNow ? el('b', { text: r.name }) : r.name, ...cells[j].map(([t, other]) => (other ? el('b', { text: t }) : el('span', { class: 'dim', text: t || 'not told' })))] })), { caption: 'The settings that differ between the runs', cls: 'ec-diff' })
      : el('p', { class: 'ec-muted', text: 'The runs have the same settings and the same hydro data.' })]));
  }

  function drawCompare() {
    const v = state.view;
    const none = !state.kept.length;
    $('ecCmpNone').hidden = !none;
    $('ecCmpAll').hidden = none;
    if (none) return;
    F.segments($('ecCmpAs'), 'What is compared', [['numbers', 'Key outputs'], ['time', 'Against time']], v.cmpAs, (x) => { v.cmpAs = x; F.save(); F.draw(); });
    F.fillSelect($('ecCmpOut'), V.OUTPUTS.map((o) => [o.key, o.label]), v.cmpOut);
    document.querySelectorAll('#ecPane-compare [data-cmp]').forEach((e) => { e.hidden = e.dataset.cmp !== v.cmpAs; });
    const rows = listed();
    const figure = compareFigure();
    const box = $('ecChartCompare');
    box.style.height = figure.high ? `${figure.high}px` : '';
    $('ecChartCompareEmpty').classList.toggle('ec-chart', v.cmpAs === 'time');   // as high as the chart: the ticks under it stay where they are
    $('ecCmpNote').textContent = v.cmpAs === 'time' ? '' : rows.some((r) => r.n > 1) ? 'a dot is the mean over the realisations, its line goes from the least to the most' : '';
    drawList(rows);
    drawRemarks();
    $('ecCmpFull').hidden = !state.full;
    drawDifferences(rows);
    F.show('ecChartCompare', figure);
  }

  /* ----------------------------------------------------------------------
     For files
     ---------------------------------------------------------------------- */

  /** The settings that such a table of cases is commonly given with. */
  const USUAL = ['buffModel', 'transmissivityLaw', 'fpcFiltering', 'efpcFiltering', 'transFiltering', 'okFlagFiltering', 'mBuffAdv', 'pessCorrGeo', 'pessAperture', 'fTDilute', 'cIonTemp', 'cIonGlac', 'initialAdvection'];

  /** The runs as two tables, as the sheets Cases and Results of a case summary: what each was made with, and what it came to. */
  function compareSheets() {
    const rows = listed();
    const keys = differences(rows).columns.map((c) => c.key).filter((k) => F.M.PARAM_BY_KEY[k] && !USUAL.includes(k));
    const params = [...USUAL, ...keys].map((k) => F.M.PARAM_BY_KEY[k]);
    const nameOf = (r) => (r.item ? r.name : state.run.label);
    const some = rows.some((r) => r.from);
    const cases = [['ID', 'Case name', ...(some ? ['Read from'] : []), 'Hydro data', 'Realisations', 'Sulphide', 'Assessment time (yr)', ...params.map((d) => `${d.label}${d.unit && d.unit !== '−' ? ` (${d.unit})` : ''}`)],
      ...rows.map((r, j) => [j + 1, nameOf(r), ...(some ? [r.from] : []), r.kase.hydroFiles.join('; '), r.n, r.sulphide, r.tLim, ...params.map((d) => { const x = r.unlisted.includes(d.key) ? '' : r.kase.params[d.key]; return typeof x === 'boolean' ? (x ? 'yes' : 'no') : x; })])];
    const results = [['ID', 'Case name', ...MEASURES.flatMap(([, label]) => ['min', 'mean', 'max'].map((w) => `${label}, ${w}`))],
      ...rows.map((r, j) => [j + 1, nameOf(r), ...MEASURES.flatMap(([k]) => ['min', 'mean', 'max'].map((w) => (r.m[k][w] === null ? '' : r.m[k][w])))])];
    const time = [rows.flatMap((r) => [`${nameOf(r)}: time (yr)`, 'failed canisters, corrected mean'])];
    for (let j = 0; j < Math.max(0, ...rows.map((r) => r.curve.x.length)); j++) time.push(rows.flatMap((r) => (j < r.curve.x.length ? [r.curve.x[j], r.curve.y[j]] : ['', ''])));
    return [['Cases', cases], ['Results', results], ['Against Time', time]];
  }

  Object.assign(F, { keepRun, addRuns, dropAll, keptForJson, keptFromJson, drawCompare, compareFigure, compareSheets, rangeFigure, numberCell, HEADS, SHOWN_OUTPUTS: SHOWN, outOf });
}(window.EC));

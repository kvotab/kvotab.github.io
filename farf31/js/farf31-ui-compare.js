/* ==========================================================================
   FARF31.HTML: RUNS BESIDE EACH OTHER, AND BESIDE FILES

   A run is kept with the case it was made from, so that it can be made again
   when the page is opened the next time, and its case taken back. Files with
   numbers to compare with (an out.ts, an out.response, a table) are beside
   them, for as long as the page is open. The run of the case as it is now is
   the one the others are compared with.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, el, C, R: RES, IO, state, fmt, table } = F;
  const MOST = 12;

  /* A colour for every run kept and every file, which it has until it is
     taken out. The run of the case itself is drawn in ink. */
  function giveSlot(item) {
    const used = new Set([...state.kept, ...state.refs].map((r) => r.slot));
    let q = 0;
    while (used.has(q)) q++;
    item.slot = q;
    return item;
  }

  /* ----------------------------------------------------------------------
     Keeping a run
     ---------------------------------------------------------------------- */

  /** A name that says what is other than in the run kept last. */
  function nameFor(kase) {
    const last = state.kept[state.kept.length - 1];
    const d = last ? C.differences(last.kase, kase).filter((q) => q.what !== 'aw' && !q.what.startsWith('factor')) : [];
    return d.length ? d.slice(0, 2).map((q) => (q.what.startsWith('release of') ? `another ${q.what}` : `${q.what} ${q.b}`)).join(', ') + (d.length > 2 ? ', …' : '') : kase.casename;
  }

  /** What a run kept was made from, as text: it is there before the run is made again. */
  function textOf(r) {
    if (r.text === undefined) { const m = C.modelInput(r.kase); r.text = m.error ? '' : F.inputText(m.input); }
    return r.text;
  }

  /** Keep the run there is. @returns {boolean} whether it is kept now */
  function keepRun(name) {
    const R = state.result;
    const had = state.kept.find((r) => textOf(r) === R.text);
    if (had) { F.say(`This run is kept already, as “${had.name}”.`); return true; }
    if (state.kept.length >= MOST) { F.say(`${MOST} runs are kept, which is the most there can be: take one out in Compare.`); return false; }
    const run = giveSlot({ id: F.nextId(), name: typeof name === 'string' ? name : nameFor(R.kase), kase: C.copy(R.kase), result: R, text: R.text, hidden: false });
    state.kept.push(run);
    F.save();
    F.draw();
    if (typeof name !== 'string') F.say(`Kept as “${run.name}”${state.full ? ', until the page is closed: the browser has no room for more' : ''}.`, state.tab === 'compare' ? null : { label: 'Compare', tab: 'compare', run: () => F.showTab('compare') });
    return true;
  }

  let making = null;
  /** The runs that were kept when the page was open last are made again. */
  function makeKept() {
    const lack = state.kept.filter((r) => !r.result && !r.error);
    if (making || !lack.length) return;
    const inputs = lack.map((r) => C.modelInput(r.kase));
    lack.forEach((r, q) => { if (inputs[q].error) r.error = inputs[q].error; });
    const todo = lack.filter((r) => !r.error);
    if (!todo.length) return;
    making = F.many(todo.map((r) => C.modelInput(r.kase).input), null, {
      each: (q, result) => {
        const r = todo[q];
        if (result.error) r.error = result.error; else { r.result = F.dress(result, C.modelInput(r.kase).input, r.kase); r.text = r.result.text; }
        if (state.tab === 'compare') F.draw();
      },
      done: () => { making = null; if (state.tab === 'compare') F.draw(); },
    });
  }

  /** Take one out, with a way back. */
  function drop(item) {
    const list = state.kept.includes(item) ? state.kept : state.refs, q = list.indexOf(item);
    if (q < 0) return;
    list.splice(q, 1);
    F.save(); F.drawFiles(); F.draw();
    F.say(`“${item.name}” is taken out.`, { label: 'Undo', run: () => { list.splice(q, 0, item); compareFiles(); F.save(); F.drawFiles(); F.draw(); } });
  }

  function load(item) {
    F.newCase(C.copy(item.kase), `the case of “${item.name}”`, `The case of “${item.name}” is back.`);
  }

  /* ----------------------------------------------------------------------
     Files
     ---------------------------------------------------------------------- */

  /** Numbers read from a file, to compare with: `data` by nuclide for a
      release, `blocks` for unit responses. One of the same name goes. */
  function addFile(name, kind, content) {
    const was = state.refs.find((r) => r.name === name && r.kind === kind);
    const ref = { id: F.nextId(), name, kind, hidden: false, comparison: null, slot: was ? was.slot : -1, ...content };
    if (was) state.refs.splice(state.refs.indexOf(was), 1, ref); else { state.refs.push(ref); giveSlot(ref); }
    compareFiles();
  }

  function compareFiles() {
    const R = state.result;
    for (const r of state.refs) r.comparison = !R || R.empty ? null : r.kind === 'release' ? RES.fileAgainst(R, r.data) : RES.responsesAgainst(R, r.blocks);
  }

  /* ----------------------------------------------------------------------
     The tab
     ---------------------------------------------------------------------- */

  const files = () => state.refs.filter((r) => r.kind === 'release');
  const itemColor = (r) => F.color(r.slot);
  const itemDash = (r) => (F.beyond(r.slot) ? 'longdash' : 'solid');

  /** The nuclides that can be chosen: those of any run or file. */
  function choices() {
    const names = [], add = (n) => { if (!names.some((m) => IO.plainName(m) === IO.plainName(n))) names.push(n); };
    if (state.result) state.result.names.forEach(add);
    for (const r of state.kept) r.kase.nuclides.forEach((n) => add(n.name));
    for (const r of files()) Object.keys(r.data).forEach(add);
    return names;
  }
  const indexIn = (R, name) => R.names.findIndex((n) => IO.plainName(n) === IO.plainName(name));

  /** A run's line, { ts, vs }, in the unit chosen; null where it has none. */
  function lineOf(R, of, u, all) {
    if (!R || R.empty) return null;
    const f = F.factorsOf(R), i = indexIn(R, of);
    const y = of === '*sum' ? (RES.inTotal(R, u, f).length ? RES.total(R, u, f) : null) : i < 0 ? null : RES.column(R, i, u, f);
    return y && { ts: R.times, vs: all ? RES.cumulative(R.times, y) : y };
  }
  /** The value of a run at a time: the convolution itself. */
  function valueOf(R, of, u) {
    const f = F.factorsOf(R), i = indexIn(R, of);
    if (of === '*sum') return (t) => RES.totalAt(R, t, u, f);
    const s = i < 0 ? null : RES.scale(R, i, u, f);
    return s === null ? () => NaN : (t) => RES.valueAt(R, i, t) * s;
  }

  function chosen() {
    const v = state.view, names = choices(), R = state.result;
    if (v.cmpOf === '*sum' ? names.length > 1 : names.includes(v.cmpOf)) return v.cmpOf;
    // the one with the highest release, else the first
    if (R && !R.empty && R.peaks.length) return R.names[R.peaks.reduce((b, p, i, a) => (p.rate > a[b].rate ? i : b), 0)];
    return names[0] || '';
  }

  function compareFigure() {
    const v = state.view, u = v.cmpUnits, of = chosen(), R = state.result, all = v.cmpDraw === 'released', ratio = v.cmpDraw === 'ratio', logY = v.cmpLogY;
    if (!state.kept.length && !files().length) return { empty: 'none' };
    if (of === '*sum' && u === 'mol') return { empty: 'Moles of different nuclides are not added: choose Bq/a or Sv/a for the sum.' };
    const now = R && !R.empty ? valueOf(R, of, u) : null, traces = [], lines = [], tops = [];
    const put = (ts, vs, o, marks) => {
      const p = F.xy(ts, vs, v.cmpLogX, logY);
      if (!p.x.length) return;
      lines.push(p); tops.push(p.y.reduce((a, b) => Math.max(a, b), 0));
      traces.push(marks ? { type: 'scatter', mode: 'markers', ...p, name: F.plain(o.name), marker: { color: o.color, size: 6, symbol: 'circle-open' }, ...F.told(p.y) }
        : F.figureLine({ ...p, name: F.plain(o.name), line: { color: o.color, dash: o.dash, width: o.width || 2 }, ...F.told(p.y) }));
    };
    // over the run of the case as it is, where that is more than 1e-9 of its peak
    let floor = 0;
    if (ratio) {
      if (!now) return { empty: 'Run the case: the others are drawn as a share of it.' };
      const l = lineOf(R, of, u, false);
      if (!l) return { empty: `The case has no ${of === '*sum' ? 'sum' : `release of ${of}`} in ${RES.UNITS[u].rate}.` };
      floor = 1e-9 * l.vs.reduce((a, b) => Math.max(a, b), 0);
    }
    const over = (ts, vs) => { const x = [], y = []; for (let k = 0; k < ts.length; k++) { const d = now(ts[k]); if (d > floor && vs[k] > 0) { x.push(ts[k]); y.push(vs[k] / d); } } return [x, y]; };
    if (R && !ratio && !state.hiddenNow) { const l = lineOf(R, of, u, all); if (l) put(l.ts, l.vs, { name: 'the case now', color: F.sumColor(), width: 2.6 }); }
    for (const r of state.kept) {
      if (r.hidden || !r.result) continue;
      const l = lineOf(r.result, of, u, all);
      if (l) put(...(ratio ? over(l.ts, l.vs) : [l.ts, l.vs]), { name: r.name, color: itemColor(r), dash: itemDash(r) });
    }
    if (!all) for (const r of files()) {
      const pts = r.data[IO.plainName(of)], i = R ? indexIn(R, of) : -1;
      if (r.hidden || !pts) continue;
      const s = u === 'mol' ? 1 : i >= 0 ? RES.scale(R, i, u, F.factorsOf(R)) : null;
      const vs = u === 'bq' && pts[0].length > 2 ? pts.map((p) => p[2]) : s === null ? null : pts.map((p) => p[1] * s);
      if (vs) put(...(ratio ? over(pts.map((p) => p[0]), vs) : [pts.map((p) => p[0]), vs]), { name: r.name, color: itemColor(r) }, true);
    }
    if (!traces.length) return { empty: making ? 'The runs kept are being made again…' : `Nothing of ${of === '*sum' ? 'the sum' : of} to draw in ${RES.UNITS[u].rate}.` };
    let span = null, y;
    if (ratio) y = F.figureAxis(`release over that of the case now (${of === '*sum' ? 'sum' : of})`, logY);
    else {
      span = logY ? F.logSpan(tops) : null;
      y = F.figureAxis(all ? `${of === '*sum' ? 'sum' : of}, released until then (${RES.UNITS[u].amount})` : `release of ${of === '*sum' ? 'all' : of} (${RES.UNITS[u].rate})`, logY, span);
      if (!logY) y.rangemode = 'tozero';
    }
    let xr = ratio ? null : F.seen(lines, span ? 10 ** span[0] : 1e-3 * Math.max(...tops));
    if (xr) { const pad = v.cmpLogX ? 0.02 * Math.log10(xr[1] / xr[0]) : 0.02 * (xr[1] - xr[0]); xr = v.cmpLogX ? [Math.log10(xr[0]) - pad, Math.log10(xr[1]) + pad] : [Math.min(0, xr[0]), xr[1] + pad]; }
    return { traces, layout: F.figureLayout({ x: F.figureAxis('time (a)', v.cmpLogX, xr), y, keep: `c|${of}|${u}|${v.cmpDraw}|${v.cmpLogX}|${logY}`, across: ratio ? { y: 1, text: 'as the case now' } : null }) };
  }

  /** What is in the table under the chart, a row for each. */
  function listed(of) {
    const v = state.view, u = v.cmpUnits, R = state.result, rows = [];
    const read = (Q) => {
      const f = F.factorsOf(Q), i = of === '*sum' ? -1 : indexIn(Q, of), s = i < 0 ? null : RES.scale(Q, i, u, f);
      if (of === '*sum') { if (u === 'mol' || !RES.inTotal(Q, u, f).length) return null; const p = RES.totalPeak(Q, u, f), c = RES.cumulative(Q.times, RES.total(Q, u, f)); return { peak: p.rate, t: p.t, released: c[c.length - 1] }; }
      if (s === null) return null;
      const c = RES.cumulative(Q.times, Q.out[i]);
      return { peak: Q.peaks[i].rate * s, t: Q.peaks[i].t, released: c[c.length - 1] * s };
    };
    const now = R && !R.empty ? read(R) : null;
    if (R) rows.push({ id: 'now', name: 'the case now', color: F.sumColor(), dash: 'solid', on: !state.hiddenNow, set: (on) => { state.hiddenNow = !on; F.draw(); }, got: now });
    for (const r of state.kept) rows.push({ id: r.id, item: r, name: r.name, color: itemColor(r), dash: itemDash(r), on: !r.hidden, set: (on) => { r.hidden = !on; F.save(); F.draw(); }, got: r.result && !r.result.empty ? read(r.result) : null, error: r.error });
    for (const r of files()) {
      const c = (r.comparison || []).find((q) => IO.plainName(q.name) === IO.plainName(of)), i = R && of !== '*sum' ? indexIn(R, of) : -1, s = i >= 0 ? RES.scale(R, i, u, F.factorsOf(R)) : null;
      rows.push({ id: r.id, item: r, file: true, name: r.name, color: itemColor(r), dash: 'solid', on: !r.hidden, set: (on) => { r.hidden = !on; F.draw(); }, got: c && s !== null ? { peak: c.peak * s, t: c.tPeak, released: NaN, off: c } : null });
    }
    return rows.map((r) => ({ ...r, cells: [r.got ? fmt(r.got.peak) : r.error || '–', r.got ? fmt(r.got.t) : '–', r.got ? fmt(r.got.released) : '–', r.id === 'now' || !r.got || !now || !(now.peak > 0) ? '' : `× ${fmt(r.got.peak / now.peak, 3)}`,
      ...(files().length ? [r.got && r.got.off && r.got.off.used ? fmt(r.got.off.w3, 3) : ''] : [])] }));
  }

  /* The chart has the height that the list, and what is said under it, leave; and a tick changes what is said. So that
     nothing in the list moves away under the pointer, the chart keeps its height from a press in the list until the
     mouse has left that. What a key or a finger does there holds it too, until something else is drawn. */
  let inList = false, doing = false, held = false;
  const still = (what) => { doing = true; try { what(); } finally { doing = false; } };
  function hold(on) {
    const place = [$('f31ChartCompare'), $('f31ChartCompareEmpty')], high = on ? Math.max(...place.map((e) => e.getBoundingClientRect().height)) : 0;   // one of the two is hidden
    held = high > 0;
    for (const e of place) e.style.flex = held ? `0 0 ${high}px` : '';
  }
  $('f31CmpList').addEventListener('pointerdown', () => { inList = true; });
  $('f31CmpList').addEventListener('pointerleave', (ev) => { inList = false; if (held && ev.pointerType === 'mouse') F.draw(); });
  new ResizeObserver(() => hold(false)).observe($('f31Pane-compare'));   // a tab of another size has another height for it

  function drawList(of) {
    const box = $('f31CmpList'), u = state.view.cmpUnits, rows = listed(of);
    const head = ['run', `peak (${RES.UNITS[u].rate})`, 'peak at (a)', `released (${RES.UNITS[u].amount})`, { text: 'its peak over the case’s now' }, ...(files().length ? [{ text: 'largest difference above 1e-3 of the peak' }] : []), { text: '' }];
    const shape = JSON.stringify([u, rows.map((r) => r.id)]);
    if (box.dataset.shape !== shape) {
      box.dataset.shape = shape;
      box.replaceChildren(table(head, rows.map((r) => [
        el('span', { class: 'f31-key' }, el('input', { type: 'checkbox', on: { change: (ev) => still(() => r.set(ev.target.checked)) } }), el('i'),
          r.item && !r.file ? el('input', { type: 'text', class: 'f31-rename', 'aria-label': 'Its name', on: { change: (ev) => { const t = ev.target; r.item.name = t.value.trim().slice(0, 80) || r.item.kase.casename; t.dataset.was = t.value; F.save(); F.draw(); } } }) : el('span', { text: r.name })),
        ...r.cells.map(() => ''),
        r.item ? el('span', { class: 'f31-row-tools' }, !r.file && el('button', { type: 'button', class: 'f31-btn secondary small', text: 'Take its case', on: { click: () => load(r.item) } }), el('button', { type: 'button', class: 'f31-icon', text: '×', on: { click: () => still(() => drop(r.item)) } })) : '',
      ]), { caption: 'The runs and files compared', cls: 'f31-list' }));
    }
    box.querySelectorAll('tbody tr').forEach((tr, q) => {
      const r = rows[q], name = tr.querySelector('.f31-rename'), tick = tr.querySelector('input[type="checkbox"]'), out = tr.querySelector('.f31-icon');
      tick.checked = r.on;
      tick.setAttribute('aria-label', `Draw ${r.name}`);
      if (out) out.setAttribute('aria-label', `Take out ${r.name}`);
      tr.classList.toggle('off', !r.on);
      tr.querySelector('i').replaceChildren(F.key(r.color, r.dash));
      if (name) F.putField(name, r.name);
      r.cells.forEach((c, i) => { const td = tr.cells[i + 1]; if (td.textContent !== c) td.textContent = c; });
    });
  }

  /** The inputs that are not the same in all of the runs. */
  function drawDifferences() {
    const box = $('f31CmpDiff'), R = state.result, runs = state.kept.filter((r) => !r.hidden);
    if (!R || !runs.length) { box.replaceChildren(); return; }
    const own = C.inputsOf(R.kase), by = runs.map((r) => new Map(C.differences(R.kase, r.kase).map((d) => [d.what, d])));
    const what = [...new Set(by.flatMap((m) => [...m.keys()]))];
    box.replaceChildren(el('h3', { text: 'What differs' }), what.length
      ? table(['input', 'the case now', ...runs.map((r) => r.name)], what.map((w) => [w, own.get(w) || '–', ...by.map((m) => (m.has(w) ? el('b', { text: m.get(w).b }) : el('span', { class: 'dim', text: own.get(w) || '–' })))]), { caption: 'The inputs that differ between the runs', cls: 'f31-diff' })
      : el('p', { class: 'f31-muted', text: 'The runs have the same inputs.' }));
  }

  function drawCompare() {
    makeKept();
    const v = state.view, none = !state.kept.length && !files().length, of = chosen();
    $('f31CmpNone').hidden = !none;
    $('f31CmpAll').hidden = none;
    $('f31CmpKeep').disabled = !state.result || state.result.empty;
    if (none) return;
    const pick = $('f31CmpOf'), names = choices(), list = JSON.stringify(names);
    if (pick.dataset.list !== list) { pick.dataset.list = list; pick.replaceChildren(...F.options([...names.map((n) => [n, n]), ...(names.length > 1 ? [['*sum', 'the sum of all']] : [])])); }
    pick.value = of;
    for (const [id, key] of [['f31CmpUnits', 'cmpUnits'], ['f31CmpDraw', 'cmpDraw']]) $(id).value = v[key];
    const fig = compareFigure();
    if (F.forPaper()) inList = false;   // which has a height of its own for it
    hold(inList || doing);
    drawList(of);
    $('f31CmpFull').hidden = !state.full;
    drawDifferences();
    F.showFigure('f31ChartCompare', fig.empty === 'none' ? { empty: '' } : fig);
  }

  /** The runs at the times of the case's own, side by side, for a file. */
  function compareRows() {
    const v = state.view, of = chosen(), R = state.result, runs = [...(R && !R.empty ? [{ name: 'the case now', result: R }] : []), ...state.kept.filter((r) => r.result && !r.result.empty)];
    if (!runs.length) return null;
    const times = runs[0].result.times, at = runs.map((r) => valueOf(r.result, of, v.cmpUnits));
    return { head: ['time (a)', ...runs.map((r) => `${r.name} (${RES.UNITS[v.cmpUnits].rate})`)], rows: Array.from(times, (t) => [t, ...at.map((f) => f(t))]), of: of === '*sum' ? 'sum' : of };
  }

  Object.assign(F, { keepRun, addFile, compareFiles, dropKept: drop, drawCompare, compareFigure, compareRows, giveSlots: () => { for (const r of state.kept) if (r.slot === undefined) giveSlot(r); } });
}(window.F31));

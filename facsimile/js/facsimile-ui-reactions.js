/* ==========================================================================
   FACSIMILE.HTML: THE REACTIONS TAB

   Which reactions made a species in the last run, and which used it: how
   much each of them over the run or between two times, as a list and as a
   chart. What each reaction has turned over is worked out by the worker, once
   for a run, from the run's own points (facsimile-results.js, account);
   everything else is read off that here, so another species or another pair
   of times is there at once.
   ========================================================================== */
/* global Plotly, JSZip, XlsxWriter, registerActions, reportFailure, notifyUser, kvotCsvCell, FacsimileResults, FacsimileRuns */
(function (ui) {
  'use strict';

  const { $, esc, state, on, YEAR_S, fmtFig, fmtTime, figures } = ui;
  const { netOf, between, turnedOver } = FacsimileResults;

  /** Lines on the chart besides the species' own, and rows of the list before the rest are added up in one. */
  const LINES = 8;
  const ROWS = 12;
  /** The powers of ten a logarithmic axis shows: a reaction a million millionth of the largest is as good as still. */
  const DECADES = 12;

  const set = { species: '', over: 'all', from: '0', to: '1', unit: 'years', draw: 'total', x: 'TIMH', xMin: '1e-4', log: true, every: false };

  /** The account of a result, worked out once: { state: 'going' | 'done' | 'failed', acc, message }. */
  const accounts = new WeakMap();

  /** The species some reaction makes or uses, in the model's order. */
  function touched(model) {
    const names = new Set(model.reactions.flatMap((r) => [...netOf(r).keys()]));
    return model.species.filter((s) => names.has(s));
  }
  /** The one asked about: as chosen, or nitric acid, which this model is for, or the first there is. */
  function species(model) {
    const have = touched(model);
    return [set.species, 'HNO3', have[0]].find((s) => s && have.includes(s)) || '';
  }

  /**
   * What an amount is told in: moles in the canister where the model has its
   * free volume, as the canister model does, and the model's own moles per
   * cm3 where it has not.
   */
  function measure() {
    const cm3 = state.result && state.result.constants && Number(state.result.constants.VOLUME_CM3);
    return cm3 > 0 ? { unit: 'mol', factor: cm3 } : { unit: 'mol/cm³', factor: 1 };
  }

  /** The two times asked about, in seconds, within the run; and what is wrong where they are not two times. */
  function span() {
    const { t, n } = state.result;
    const last = t[n - 1];
    if (set.over === 'all') return { from: t[0], to: last, whole: true };
    const unit = set.unit === 'years' ? YEAR_S : 3600;
    const from = Number(set.from) * unit, to = Number(set.to) * unit;
    if (!set.from.trim() || !set.to.trim() || !Number.isFinite(from) || !Number.isFinite(to)) return { error: 'Give the two times as numbers.' };
    if (!(to > from)) return { error: 'The second time is to be after the first.' };
    if (from >= last) return { error: `The run ends at ${fmtTime(last)}.` };
    return { from: Math.max(t[0], from), to: Math.min(last, to), whole: false };
  }
  /** The time asked about, in the unit it was asked in. */
  const when = ({ from, to, whole }) => {
    if (whole) return `over the run, ${fmtTime(to)}`;
    const s = set.unit === 'years' ? YEAR_S : 3600;
    return `from ${figures(from / s, 6)} to ${figures(to / s, 6)} ${set.unit}`;
  };
  /**
   * Whether the chart's axis starts at the first of the two times, and not
   * where the box beside it says: it does unless that time is the start of the
   * run, which a log axis has no place for.
   */
  const startsAtFirst = () => set.over !== 'all' && Number(set.from) > 0;

  /* ---------------------------------------------------------------------
     The account
     --------------------------------------------------------------------- */
  function account() {
    const { result, ran } = state;
    const had = accounts.get(result);
    if (had) return had;
    const mine = { state: 'going', acc: null, message: '' };
    accounts.set(result, mine);
    ui.request({
      type: 'account', text: ran.text, clampNegative: ran.clamp,
      t: result.t.slice(0, result.n), states: result.states.slice(0, result.n * result.nspecies), events: result.events,
    }).then((reply) => {
      mine.state = 'done';
      mine.acc = reply;
    }).catch((e) => {
      // Stopped with a run that was stopped: asked for again when it is next wanted.
      if (e.stopped) { accounts.delete(result); return; }
      mine.state = 'failed';
      mine.message = e.message;
    }).finally(() => { if (state.result === result) render(); });
    return mine;
  }

  /* ---------------------------------------------------------------------
     Drawing the tab
     --------------------------------------------------------------------- */
  const shown = () => !$('pane-reactions').hidden;

  function render() {
    if (!shown() || ui.underPress(document.querySelector('.fac-rxn-list'), render)) return;
    const { result } = state;
    $('facRxnStart').hidden = !!result;
    $('facRxnBody').hidden = !result;
    if (!result) return;
    const { model } = state.ran;
    const name = species(model);
    renderControls(model, name);
    const say = $('facRxnSay');
    const { state: how, acc, message } = account();
    say.hidden = how === 'done';
    say.textContent = how === 'going' ? 'Adding up what each reaction did…' : how === 'failed' ? `This could not be worked out: ${message}` : '';
    $('facRxnResult').hidden = how !== 'done';
    $('facRxnExportBtn').disabled = how !== 'done';
    if (how !== 'done') return;
    const range = span();
    $('facRxnRange').textContent = range.error || '';
    if (range.error) return;
    const what = tally(acc, model, name, range);
    renderList(what);
    renderChart(what);
  }

  function renderControls(model, name) {
    const pick = $('facRxnSpecies');
    const html = touched(model).map((s) => `<option>${esc(s)}</option>`).join('');
    if (pick.dataset.html !== html) { pick.innerHTML = html; pick.dataset.html = html; }
    pick.value = name;
    $('facRxnOver').value = set.over;
    $('facRxnBetween').hidden = set.over === 'all';
    for (const [id, key] of [['facRxnFrom', 'from'], ['facRxnTo', 'to'], ['facRxnUnit', 'unit'], ['facRxnDraw', 'draw'], ['facRxnX', 'x'], ['facRxnXMin', 'xMin']]) {
      if (document.activeElement !== $(id)) $(id).value = set[key];
    }
    $('facRxnXMinWrap').hidden = set.x.endsWith('-lin') || startsAtFirst();
    $('facRxnXMinUnit').textContent = set.x.startsWith('TIMY') ? 'years' : 'h';
    $('facRxnLog').checked = set.log;
  }

  /**
   * What made a species and what used it between two times, with everything
   * the list, the chart and the files say of it.
   */
  function tally(acc, model, name, range) {
    const { factor, unit } = measure();
    const { made, used, rows } = between(acc, model.reactions, name, range.from, range.to);
    const all = rows.map(({ reaction, amount }) => ({ j: reaction, amount: amount * factor, r: model.reactions[reaction] }));
    const y = ui.columnOf(state.result, ui.stateSeries(name));
    const at = (t) => FacsimileRuns.valueAt(state.result.t.subarray(0, state.result.n), y, t) * factor;
    const makes = all.filter((x) => x.amount > 0), uses = all.filter((x) => x.amount < 0);
    // The lines of the chart: the largest whichever way, each with its place's colour in the list as well.
    const lines = all.filter((x) => x.amount !== 0).slice(0, LINES);
    lines.forEach((x, k) => { x.line = k; });
    const fixed = new Map(acc.balanced.map((b) => [b.reaction, b.species]));
    return {
      acc, model, name, range, unit, factor, makes, uses, lines, fixed,
      made: made * factor, used: used * factor, before: at(range.from), after: at(range.to),
      off: acc.off[model.species.indexOf(name)],
    };
  }

  /** The line a reaction has on the chart, beside it in the list: whole where it makes the species, broken where it uses it. */
  function swatch(x) {
    if (x.line === undefined) return '<svg class="fac-swatch" width="26" height="10" aria-hidden="true"></svg>';
    return `<svg class="fac-swatch" width="26" height="10" aria-hidden="true"><line x1="1" y1="5" x2="25" y2="5" stroke="${ui.lineLook(x.line).color}" stroke-width="2.5"${
      x.amount < 0 ? ' stroke-dasharray="6 3"' : ''}/></svg>`;
  }
  /** A reaction as it is written, without the rate that follows it. */
  const equation = (r) => String(r.text).split(',')[0].trim();
  /**
   * What the model says of a reaction in words, where it does: one with
   * nothing on a side of it is a step written in parts, and its comment has
   * the whole of it. The rest are the numbers of the rate constants.
   */
  const words = (r) => (r.comment && (!r.reactants.length || !r.products.length || r.spec.rf) ? r.comment.replace(/\s*\([^()]*\)\s*$/, '') : '');
  /** Its name where there is no room for both: the words of one written in parts, the equation of any other. */
  const spoken = (r) => (r.reactants.length && r.products.length ? equation(r) : words(r) || equation(r));
  /** How many times over: two figures, and past a hundred thousand as 2.9e16. */
  const times = (x) => (x < 1e5 ? figures(x, 2) : x.toExponential(1).replace('e+', 'e'));
  const share = (v, of) => { const pc = 100 * v / of; return pc >= 99.995 ? '100' : pc >= 0.1 ? figures(pc, 3) : '<0.1'; };

  function renderList(what) {
    const { name, makes, uses, made, used, before, after, unit, fixed } = what;
    // The model text may have been changed since the run: a line that is no longer what it was is not gone to.
    const lines = state.text.split('\n'), were = state.ran.text === state.text ? lines : state.ran.text.split('\n');
    const there = (r) => lines[r.line - 1] === were[r.line - 1];
    const row = (x, of) => `<tr data-reaction="${x.j}"><th scope="row">${swatch(x)}${esc(equation(x.r))}${words(x.r) ? `<span class="fac-rxn-words">${esc(words(x.r))}</span>` : ''}${
      fixed.has(x.j) ? '<span class="fac-rxn-words">from the balance, see below</span>' : ''}</th><td>${
      fmtFig(Math.abs(x.amount))}</td><td>${share(Math.abs(x.amount), of)} %</td><td>${there(x.r)
      ? `<button type="button" class="fac-more" data-line="${x.r.line}" data-on-click="fac:rxnLine">line ${x.r.line}</button>` : ''}</td></tr>`;
    const part = (title, list, of) => {
      const few = set.every ? list : list.slice(0, ROWS).filter((x, k) => k < 3 || Math.abs(x.amount) >= 1e-3 * of);
      const rest = list.slice(few.length);
      const more = rest.reduce((a, x) => a + Math.abs(x.amount), 0);
      return `<tbody><tr class="head"><th scope="colgroup">${title}</th><td>${fmtFig(of)}</td><td></td><td></td></tr>${
        list.length ? few.map((x) => row(x, of)).join('') : `<tr><th scope="row" class="none">no reaction did</th><td></td><td></td><td></td></tr>`}${
        rest.length ? `<tr class="rest"><th scope="row">${rest.length} more</th><td>${fmtFig(more)}</td><td>${share(more, of)} %</td><td></td></tr>` : ''}</tbody>`;
    };
    $('facRxnTable').innerHTML = `<thead><tr><th></th><th>${esc(unit)}</th><th>share</th><th></th></tr></thead>${
      part(`Made ${esc(name)}`, makes, made)}${part(`Used ${esc(name)}`, uses, used)}`;
    const long = makes.length + uses.length > document.querySelectorAll('#facRxnTable tr[data-reaction]').length;
    $('facRxnEvery').hidden = !long && !set.every;
    $('facRxnEvery').textContent = set.every ? 'only the largest' : `all ${makes.length + uses.length} reactions`;

    $('facRxnTitle').textContent = `${name} ${when(what.range)}`;
    $('facRxnSum').innerHTML = `<b>${fmtFig(before)}</b> ${esc(unit)} of it at the start and <b>${fmtFig(after)}</b> at the end; `
      + `in between <b>${fmtFig(made)}</b> was made and <b>${fmtFig(used)}</b> used.`;
    // A pair in balance goes round and round: what is made and used is then far more than what there ever is.
    const { max: most } = FacsimileRuns.figuresOf(what.acc.t, ownSeries(what));
    const round = most > 0 && made > 100 * most
      ? ` It is made and used again many times over: ${times(made / most)} times the most there was of it.` : '';
    const notes = [];
    if (what.off > 1e-3) notes.push(`What was made less what was used is off the change in it by ${figures(100 * what.off, 2)} % of what passed through it, so the smaller amounts here are not to be relied on.`);
    const stars = [...makes, ...uses].filter((x) => fixed.has(x.j));
    if (stars.length) {
      const which = stars.map((x) => `line ${x.r.line} from that of ${fixed.get(x.j)}`);
      notes.push(`From the balance: ${which.join(', ')}. What it turned over is what that species’ balance needs of it. Its own rate does not say: it switches on and off faster than the solver’s steps, or is the little that is left of two that nearly cancel.`);
    }
    $('facRxnNote').textContent = (round + (notes.length ? ` ${notes.join(' ')}` : '')).trim();
  }
  /** The species itself at the account's times. */
  function ownSeries({ acc, model, name, factor }) {
    const i = model.species.indexOf(name), w = state.result.nspecies;
    return Float64Array.from(acc.points, (k) => state.result.states[k * w + i] * factor);
  }

  /**
   * The chart: how much each of the largest has made or used since the start
   * of the time asked about, or how fast. On a log axis what is used is drawn
   * by its size, broken where the reaction uses the species; on a straight
   * one, below nought.
   */
  function renderChart(what) {
    if (typeof Plotly === 'undefined') return;
    const { acc, model, name, range, unit, factor, lines } = what;
    const x = ui.xChoice('facRxnX', 'facRxnXMin');
    const hours = x.name === 'TIMY' ? YEAR_S : 3600;
    if (x.log && startsAtFirst()) x.min = range.from / hours;
    const rate = set.draw === 'rate';
    const nr = acc.nreactions;
    /**
     * A line of the chart off a function of the row, over the time asked
     * about. `ends` is what it comes to at the two times themselves, which
     * need not be among the account's; a rate is that of a step, and has none.
     */
    const line = (f, ends) => {
      const xs = [], ys = [];
      const put = (t, y) => { xs.push(t / hours); ys.push(y); };
      if (ends) put(range.from, ends[0]);
      acc.t.forEach((t, row) => { if (ends ? t > range.from && t < range.to : t >= range.from && t <= range.to) put(t, f(row)); });
      if (ends) put(range.to, ends[1]);
      return ui.xy(xs, ys, x.log, x.min);
    };
    const traces = lines.map((q) => {
      const c = (netOf(q.r).get(name) || 0) * factor;
      const before = turnedOver(acc, q.j, range.from);
      const total = (row) => c * (acc.amounts[row * nr + q.j] - before);
      // Over the step before each point; nothing is known of the first.
      const speed = (row) => (row ? c * (acc.amounts[row * nr + q.j] - acc.amounts[(row - 1) * nr + q.j]) / (acc.t[row] - acc.t[row - 1]) : NaN);
      const { x: xs, y: ys } = rate ? line(speed) : line(total, [0, q.amount]);
      return {
        name: spoken(q.r), x: xs, y: set.log ? ys.map(Math.abs) : ys, mode: 'lines',
        line: { color: ui.lineLook(q.line).color, width: 2, dash: q.amount < 0 ? 'dash' : 'solid' },
      };
    });
    if (!rate) {
      const own = ownSeries(what);
      traces.push({ name: `${name} there is`, ...line((row) => own[row], [what.before, what.after]), mode: 'lines', line: { color: ui.themeColors().text, width: 3 } });
    }
    const layout = ui.baseLayout();
    ui.applyX(layout, x, [range.to / hours]);
    layout.xaxis.exponentformat = 'power';
    layout.yaxis.title = { text: rate ? `${unit === 'mol' ? 'mol' : 'mol/cm³'} s⁻¹` : unit };
    layout.yaxis.exponentformat = 'power';
    if (set.log) ui.logFloor(layout.yaxis, traces, 0, DECADES);
    else { layout.yaxis.zeroline = true; layout.yaxis.zerolinecolor = ui.themeColors().grid; }
    // One reaction to a line under the chart, and room for as many.
    layout.legend.entrywidth = 0.99;
    layout.margin.b = 46 + 19 * traces.length;
    const plot = $('facRxnPlot');
    plot.style.height = `${330 + 19 * traces.length}px`;
    Plotly.react(plot, traces, layout, ui.plotConfig(`${name}_reactions`));
  }

  /* ---------------------------------------------------------------------
     Taking it away
     --------------------------------------------------------------------- */
  function now() {
    const had = state.result && accounts.get(state.result);
    const range = state.result && span();
    if (!had || had.state !== 'done' || range.error) return null;
    return tally(had.acc, state.ran.model, species(state.ran.model), range);
  }
  /** Every reaction that touches the species, as rows of cells, the first a heading. */
  function rowsOut(what) {
    const { name, unit, range, makes, uses, made, used, fixed } = what;
    return [
      ['reaction', 'line', `${name} made (+) or used (-), ${unit}`, 'share of what was made or used (%)', 'from (h)', 'to (h)', 'worked out from the balance of'],
      ...[...makes, ...uses].map((x) => [equation(x.r), x.r.line, x.amount, 100 * Math.abs(x.amount) / (x.amount > 0 ? made : used), range.from / 3600, range.to / 3600, fixed.get(x.j) || '']),
    ];
  }
  const fileName = (what, ending) => `${ui.fileStem()}_${what.name}_reactions.${ending}`;

  function downloadCsv() {
    const what = now();
    if (!what) return;
    ui.downloadBlob(new Blob([rowsOut(what).map((row) => row.map((v) => kvotCsvCell(String(v))).join(',')).join('\n')], { type: 'text/csv' }), fileName(what, 'csv'));
  }
  async function copy() {
    const what = now();
    if (!what) return;
    const rows = rowsOut(what);
    try {
      await navigator.clipboard.writeText(rows.map((row) => row.join('\t')).join('\n'));
      ui.setStatus(`Copied ${rows.length - 1} reactions of ${what.name}.`, 'ok');
    } catch (e) {
      ui.setStatus('The browser did not let the page copy. Export, CSV writes the same to a file.', 'error');
    }
  }
  /** The list, and how much each of its reactions had turned over by each of the account's times. */
  async function downloadXlsx() {
    const what = now();
    if (!what) return;
    if (typeof XlsxWriter === 'undefined' || typeof JSZip === 'undefined') { notifyUser('The Excel writer did not load; use CSV instead.'); return; }
    try {
      const { acc, name, factor, makes, uses } = what;
      const xlsx = new XlsxWriter(fileName(what, 'xlsx'));
      const [head, ...rows] = rowsOut(what);
      xlsx.writeData(rows, 'REACTIONS', { header: head });
      const cols = [...makes, ...uses].map((x) => ({ x, c: (netOf(x.r).get(name) || 0) * factor }));
      const own = ownSeries(what);
      xlsx.writeData(Array.from(acc.t, (t, row) => [t / 3600, own[row], ...cols.map(({ x, c }) => c * acc.amounts[row * acc.nreactions + x.j])]),
        'OVER TIME', { header: ['TIMH', `${name} (${what.unit})`, ...cols.map(({ x }) => equation(x.r))] });
      ui.downloadBlob(await xlsx.save(), fileName(what, 'xlsx'));
    } catch (e) {
      reportFailure('facsimile reactions xlsx', e, { userMessage: 'The Excel file could not be written' });
    }
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'fac:rxn': () => {
      set.species = $('facRxnSpecies').value;
      set.over = $('facRxnOver').value;
      set.unit = $('facRxnUnit').value;
      set.draw = $('facRxnDraw').value;
      set.x = $('facRxnX').value;
      set.xMin = $('facRxnXMin').value;
      set.log = $('facRxnLog').checked;
      render();
      ui.saveState();
    },
    'fac:rxnTimes': () => { set.from = $('facRxnFrom').value; set.to = $('facRxnTo').value; render(); ui.saveState(); },
    'fac:rxnEvery': () => { set.every = !set.every; render(); },
    'fac:rxnLine': (ev, el) => { ui.showTab('model'); ui.markLine(Number(el.dataset.line)); },
    'fac:rxnCsv': () => downloadCsv(),
    'fac:rxnXlsx': () => { downloadXlsx(); },
    'fac:rxnCopy': () => { copy(); },
  });

  ui.TABS.reactions = () => { render(); ui.resizeCharts(); };
  on.save.push(() => { state.kept.reactions = { ...set }; });
  on.forget.push((inText) => { if (!inText(set.species)) set.species = ''; render(); });
  // Told at the end of a run too, and as the text changes: which lines of it can still be gone to.
  on.stale.push(render);
  on.theme.push(render);

  ui.addTopics({
    'pane:reactions': {
      kicker: 'Tab', title: 'Reactions',
      lead: 'Which reactions made a species in the last run, which used it, and how much each of them.',
      sections: [
        { heading: 'The list', text: 'What each reaction made or used of the species between the two times, in moles in the canister, and its share of all that was made, or of all that was used. A reaction that goes both ways counts by its net. The amounts are the reactions’ rates added up over the steps of the run; what was made less what was used is the change in what there is of the species, and a note says so where the two do not agree.' },
        { heading: 'The chart', list: [
          '**amounts, added up**: what each has made or used since the start of that time, and in the text’s colour what there is of the species',
          '**rates**: how fast, at each time',
          'A whole line is a reaction that makes it, a broken line one that uses it. On a straight axis what is used is below nought.',
        ] },
        { heading: '“From the balance”', text: 'The reaction’s own rate, worked out at the steps, is not the one the run went by. The corrosion of the steel is switched by the relative humidity within one part in ten million, which is finer than the solver settles the humidity: where it rests on the limit, the rate at one step is the full one and at the next nothing. And of a reaction that goes both ways fast, the net rate is the little that is left of two large numbers. What such a reaction turned over is taken from the balance of a species it uses or makes instead.' },
        { heading: 'Keep in mind', text: 'Two reactions that undo one another, such as an acid splitting and forming again, can each turn over far more than there ever is of the species. Look for what is left of the two, or at another pair of times.' },
      ],
      more: ui.more('What each reaction did', 'help-reactions'),
    },
  });

  ui.atStart(() => {
    const kept = state.kept.reactions;
    if (kept && typeof kept === 'object') for (const [k, v] of Object.entries(kept)) if (k in set && typeof v === typeof set[k]) set[k] = v;
  });
}(window.FacsimileUI));

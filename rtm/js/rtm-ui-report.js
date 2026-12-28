/* ==========================================================================
   RTM.HTML, THE PAGE: A REPORT

   The model, the run on show and what the tabs have worked out as one
   document, to print, to keep as a PDF or to send. rtm-report.js writes it;
   here its parts are gathered, and here is its window: what it has, ticked,
   beside the document as it will be. It is printed from there, and saved as a
   page of its own with its typeface in it, so that it looks the same to
   whoever it is sent to.

   A report is of the run on show, and so of that run's text, which may be
   another than the one in the page by now; before anything is run, of the
   text. A figure is the chart as its tab is set, in the light theme's colours,
   whether the tab has been opened or not. What a tab has worked out by runs of
   its own has a part to itself, with how it was made; where that is of another
   text than the report is, the part says so, and is left out until it is
   ticked.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, Plotly, listOf, redraw, state, CHARTS, saveState, answersCome, fileName, setStatus, timeUnit,
    // rtm-ui-solver.js
    tendGiven,
    // rtm-ui-charts.js
    ownUnit, chartTable, printedText, besideRun,
    // rtm-ui-export.js
    partOf, saveBlob,
    // rtm-ui-panel.js
    openWindow,
    // rtm-ui-figure.js
    typedChart, figureOf, whyNot,
    // rtm-ui-text.js
    textTitle, asideTitle, asideWhen,
    // rtm-ui-run.js
    modelAbout, factsOf,
    // rtm-ui-account.js
    isStale, sameModel, cautions, runRecord, pageVersion, moment, madeFrom,
    // rtm-ui-equations.js
    equationsOf,
  } = ui;

  /*
    The figures a report can have, by the tab each is drawn on: what the tab
    is called, and the heading over it where it has a part of its own.
  */
  const FIGURES = {
    time: ['Against time'],
    profile: ['Against distance'],
    gradient: ['Gradient'],
    composition: ['Composition'],
    sweep: ['Sweeps', 'The runs of the sweep'],
    fit: ['Fit', 'The fit'],
    uncertainty: ['Uncertainty', 'The uncertainty'],
    diagram: ['Diagrams', 'The diagram'],
    phreeqc: ['PHREEQC', 'The run through PHREEQC'],
    inverse: ['PHREEQC, inverse models', 'The inverse models'],
  };
  const OF_RUN = Object.keys(FIGURES).filter((key) => !FIGURES[key][1]);
  const OF_THEIR_OWN = Object.keys(FIGURES).filter((key) => FIGURES[key][1]);
  // Its parts that are no figures: what each is called in the window.
  const WORDS = { model: 'What the model is', lists: 'Its species, reactions and parameters', equations: 'Its equations', numbers: 'A table of numbers under each figure',
    kept: 'The kept runs beside this one', record: 'How it was solved', text: 'The text of the model' };
  // A figure as a report has it, as wide as the text of a sheet.
  const AS_FIGURE = { ...RtmFigure.CHOICES, width: 16, height: null, type: 9, legend: 'under', title: false };
  // What the rows of a figure's numbers are, where that can be said.
  const A_ROW = { time: 'time', profile: 'cell' };
  // What a tab's table has besides that is no part of a report: every point of every curve, and every run by itself. And what
  // is one with the table of numbers.
  const LONG = ['curves', 'runs'];
  const NUMBERS = ['every species'];
  // The other tables that go with one, by the name of their sheet in a workbook.
  const BESIDES = { fitted: 'What was fitted', 'how far off': 'How far the run is from what was measured', 'half-way': 'When each curve is half-way',
    'every species': 'Every species over the run' };
  // The tables of a water listed on Composition, by the same names, in the order of a listing; the species are in the table itself.
  const LISTED = { composition: 'Solution composition', description: 'Description of solution', species: 'Distribution of species',
    'saturation indices': 'Saturation indices', minerals: 'Minerals', exchange: 'Exchange composition', surface: 'Surface composition',
    gases: 'Gases', 'only in PHREEQC': 'Only in PHREEQC’s speciation' };
  const TITLES_KEPT = 12;
  // Of so many reactions and relations the equations fill a sheet or two: they are in from the start.
  const EQUATIONS_FEW = 8;
  const PAGE = 'https://kvotab.se/rtm.html';

  // The report in the window: what it is of, its parts as they can be ticked, those made already, and whether the page shown is it.
  const now = { of: null, offered: [], ticked: new Map(), made: new Map(), turn: 0, timer: 0, fresh: false };

  function say(text, tone = '') {
    const el = $('rtmReportSaid');
    el.textContent = text;
    el.classList.toggle('error', tone === 'error');
    el.classList.toggle('warn', tone === 'warn');
  }

  /** What a report is of: { text, model, run }, run whether there is one, or else the text in the page; model null where that does not compile. */
  function subject() {
    const { ran, result } = state;
    return ran && result ? { text: ran.text, model: result.model, run: true } : { text: state.text, model: state.compiled, run: false };
  }

  /* ---------------------------------------------------------------------
     What there is to have in it
     --------------------------------------------------------------------- */
  /** What a tab shows: its chart, `typed`, or, where it lists a water in place of drawing one, that `list`; null where it shows neither. */
  function shownOn(key) {
    const chart = CHARTS[key];
    let typed = null;
    try { typed = typedChart(key); } catch (e) { /* what cannot be drawn on its tab is not in a report */ }
    if (typed) return { typed, says: RtmFigure.said(typed) };
    const table = Plotly.there && chart.text && chart.text() ? chart.table() : null;
    return table && table.listed ? { list: table, says: table.listed.says } : null;
  }

  /** The parts there are, in the order of the window: [{ key, label, says, other, on }], `other` why one is of another text. */
  function offer() {
    const { text, model, run } = now.of;
    const chosen = state.report.parts;
    const out = [];
    const add = (key, label, on = true, more = {}) => out.push({ key, label, on: now.ticked.get(key) ?? (more.other ? false : chosen[key] ?? on), ...more });
    add('model', WORDS.model);
    add('lists', WORDS.lists);
    if (model) add('equations', WORDS.equations, model.nreactions + model.nequilibria <= EQUATIONS_FEW, { says: 'as the solver is given them, written as in a paper' });
    for (const [key, [tab]] of Object.entries(FIGURES)) {
      const chart = CHARTS[key];
      const has = shownOn(key);
      if (!has) continue;
      const other = sameModel(madeFrom(chart).text, text) ? '' : 'made from another text than this report is of';
      // From the start what has been looked at, and all that was asked for by itself.
      add(key, tab, OF_THEIR_OWN.includes(key) || key === 'time' || key === state.tab || !!Plotly.asked($(chart.plot)), { says: has.says, other });
    }
    if (out.some((p) => FIGURES[p.key])) add('numbers', WORDS.numbers);
    // From the start where one of them is on the charts too.
    const kept = run ? ui.besideEachOther() : null;
    if (kept) add('kept', WORDS.kept, !!besideRun(), { says: `${listOf(kept.head.slice(1))}: what differs, and what came of it` });
    if (run) add('record', WORDS.record);
    add('text', WORDS.text);
    return out;
  }

  /** The list of them, each with what it shows. */
  function list() {
    now.offered = offer();
    const made = (tag, className, text) => { const el = document.createElement(tag); el.className = className; el.textContent = text; return el; };
    redraw($('rtmReportParts'), now.offered.map((p) => {
      const label = made('label', 'rtm-check', '');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = p.on;
      box.dataset.part = p.key;
      box.dataset.onChange = 'rtm:reportPart';
      const words = made('span', '', p.label);
      if (p.says) words.append(made('small', '', p.says));
      if (p.other) words.append(made('small', 'wrong', p.other));
      label.append(box, words);
      return label;
    }));
    $('rtmReportNone').textContent = !Plotly.there ? 'What draws the charts has not come from the network: there are no figures to have.'
      : !now.of.run ? 'Nothing has been run: with a run its charts can be here too, and how it was solved.'
        : OF_THEIR_OWN.some((key) => now.offered.some((p) => p.key === key)) ? ''
          : 'A sweep, a fit, an uncertainty, a diagram or a look through PHREEQC, once made on its tab, can be here too.';
  }
  const isOn = (key) => now.offered.some((p) => p.key === key && p.on);

  /* ---------------------------------------------------------------------
     Its parts
     --------------------------------------------------------------------- */
  /** What the model is: its own description, and what the page solves of it. */
  function modelBlocks() {
    const { text, model, run } = now.of;
    return [...modelAbout(text).blocks.map((b) => (b.pre ? { pre: b.text } : { p: b.text })),
      model ? { list: factsOf(model, run ? state.ran.solver.tend : tendGiven()) } : { p: 'The text does not compile as it stands.', wrong: true }];
  }

  /** What stands in the text, a table each. */
  function listBlocks() {
    const { text, model } = now.of;
    const { tables, others } = RtmReport.sections(text, { time: timeUnit(model).symbol, amount: ownUnit({ model }).text });
    return [...tables.map(({ title, head, rows }) => ({ table: { head, rows }, says: `${title}.` })),
      ...(others.length ? [{ p: `The text has more in ${listOf(others)}.`, small: true }] : [])];
  }

  /** The equations of the model, a heading for each part of them. */
  const equationBlocks = async () => (await equationsOf(now.of.text)).flatMap((p) => [{ h: p.title }, { equations: p }]);

  /** Which part of a chart's axis there are points on, and whether it is logarithmic: what a table of a few of them is to follow. */
  function seenOf({ data, layout }) {
    const xs = data.flatMap((t) => Array.from(t.x || [])).filter((x) => typeof x === 'number' && Number.isFinite(x));
    const [from, to] = xs.reduce(([a, b], x) => [Math.min(a, x), Math.max(b, x)], [Infinity, -Infinity]);
    return { log: !!layout.xaxis && layout.xaxis.type === 'log', ...(xs.length ? { from, to } : {}) };
  }

  /** A chart's table as it is read: a short column's distances in the unit of the figure's axis, or of its places where that is of something else; the table that is saved has metres. */
  function asDrawn(tab, { layout: { meta } }) {
    const { model } = now.of;
    const unit = (meta && meta.unit) || (model && model.transport ? RtmColumn.measure(model) : null);
    return !tab || !unit ? tab : { ...RtmColumn.tabled(tab, unit), ...(tab.extra ? { extra: tab.extra.map((x) => RtmColumn.tabled(x, unit)) } : {}) };
  }

  /** A water listed, as the tables it is listed in. */
  function listedBlocks({ head, rows, extra, listed: { says, end } }) {
    const bare = (h) => (h.endsWith(end) ? h.slice(0, -end.length) : h);
    const by = new Map([['species', { head, rows }], ...extra.map((x) => [x.name, x])]);
    return [{ p: `${says}.` }, ...Object.entries(LISTED).filter(([name]) => by.has(name) && by.get(name).rows.length)
      .map(([name, title]) => ({ table: { head: by.get(name).head.map(bare), rows: by.get(name).rows }, says: `${title}.` }))];
  }

  /** A tab's figure, the numbers of it and what else its table has; of what the tab worked out itself, how it was made. */
  async function figureBlocks(key) {
    const chart = CHARTS[key];
    const has = shownOn(key);
    if (!has) return [];
    const { typed, says } = has;
    if (!typed) return listedBlocks(has.list);
    const out = [];
    try { out.push({ figure: figureOf(key, AS_FIGURE), says: `${says}.`, alt: says, key }); } catch (e) {
      out.push({ p: `${says}: this figure could not be drawn, for ${whyNot(e)}`, wrong: true });
    }
    // A map has no table that a sheet could hold.
    const map = typed.data.some((t) => ['heatmap', 'contour', 'surface', 'sankey'].includes(t.type));
    const tab = map ? null : asDrawn(chart.table ? await chart.table(typed) : chartTable($(chart.plot), typed), typed);
    if (tab) {
      out.push(...(tab.extra || []).filter((x) => !LONG.includes(x.name))
        .map((x) => ({ ...RtmReport.besides(x, BESIDES[x.name] || `${x.name[0].toUpperCase()}${x.name.slice(1)}`), numbers: NUMBERS.includes(x.name) })));
      out.push(...RtmReport.numbers(tab, { of: key, what: A_ROW[key], ...seenOf(typed) }));
      if (tab.beside) out.push(...RtmReport.numbers(tab.beside, { of: key, what: A_ROW[key], whose: `of ${RtmBeside.called(besideRun())}`, ...seenOf(typed) }));
    }
    if (!FIGURES[key][1]) return out;
    // What its record has that the run's has too is said once, of the run.
    const { text, rows } = madeFrom(chart);
    const same = sameModel(text, now.of.text);
    const known = new Set(!now.of.run || !same ? [] : runRecord().map((r) => r.join('\n')));
    const own = rows.filter((r) => !known.has(r.join('\n')) && r[0] !== 'Made by');
    return [...(same ? [] : [{ p: 'This was made from another text than the one this report is of, and that text is not in it.', wrong: true }]),
      ...out, ...(own.length ? [{ h: 'How it was made' }, { pairs: own }] : [])];
  }

  /** The kept runs beside this one, as the window of them has it: what differs between them, and what came of each. */
  async function keptBlocks() {
    const it = await ui.besideEachOtherWhole();
    return it.parts.map(({ title, rows }) => ({ table: { head: ['', 'This run', ...it.head.slice(1)], rows: rows.map((row) => row.map((v) => (v === null ? 'another model' : v))) },
      says: `${title}.` }));
  }

  const MAKE = { model: modelBlocks, lists: listBlocks, equations: equationBlocks, kept: keptBlocks, record: () => [{ pairs: runRecord() }],
    text: () => [{ p: `This is the whole of it, to be put in the page at ${PAGE}.`, small: true }, { text: now.of.text }] };

  /** The parts ticked, those not made yet made one at a time, the page let go in between; false where another has been asked for meanwhile. */
  async function make(turn) {
    for (const { key, label, on } of now.offered) {
      if (!on || key === 'numbers' || now.made.has(key)) continue;
      if (FIGURES[key]) {
        say(`Drawing ${label}…`);
        await new Promise((done) => { setTimeout(done, 0); });
        if (turn !== now.turn) return false;
      }
      let blocks;
      try { blocks = await (MAKE[key] ? MAKE[key]() : figureBlocks(key)); } catch (e) {
        blocks = [{ p: `${label}: this part could not be made: ${e.message}`, wrong: true }];
      }
      if (turn !== now.turn) return false;
      now.made.set(key, blocks);
    }
    return true;
  }

  /** All that is called by a name, in the model m and of the kept runs: written as it is wherever it stands. */
  const namesOf = (m) => new Set([...(m ? [...m.species, ...(m.quantities || []).map((q) => q.key), ...(m.parameters || [])] : []), ...state.keptRuns.map((k) => k.label)]);

  /** What the reader has written over it. */
  const written = () => ({ title: $('rtmReportHeading').value.trim() || textTitle(now.of.text), author: $('rtmReportBy').value.trim(), notes: $('rtmReportNotes').value });

  /** The report as the text of a web page, `faces` its typeface. */
  function pageOf(faces) {
    const { title, author, notes } = written();
    const parts = [];
    const part = (heading, keys) => {
      const blocks = keys.filter(isOn).flatMap((key) => now.made.get(key) || []).filter((b) => !b.numbers || isOn('numbers'));
      if (blocks.length) parts.push({ title: heading, blocks });
    };
    part('The model', ['model', 'lists']);
    part(WORDS.equations, ['equations']);
    part('Results', OF_RUN);
    part('Runs side by side', ['kept']);
    // (The Fit tab, before anything is fitted, has the run on show against what was measured.)
    for (const key of OF_THEIR_OWN) part(key === 'fit' && CHARTS.fit.ofRun ? 'The run against what was measured' : FIGURES[key][1], [key]);
    part('How it was solved', ['record']);
    part(WORDS.text, ['text']);
    const rounded = parts.find((p) => p.blocks.some((b) => b.numbers && b.table));
    if (rounded) rounded.blocks.push({ p: 'Numbers are given to four figures here. A workbook saved from the tab has them in full.', small: true });
    return RtmReport.page({ title, parts, notes, faces, set: printedText, names: namesOf(now.of.model),
      of: [author, moment(Date.now()), `made with Reactive Transport${pageVersion() ? `, version ${pageVersion()}` : ''}, ${PAGE}`].filter(Boolean).join(' · '),
      mind: now.of.run ? cautions() : [],
      sheet: title.length > 90 ? `${title.slice(0, 89)}…` : title,
      by: `Reactive Transport ${pageVersion()}`.trim() });
  }

  /* ---------------------------------------------------------------------
     Its typeface
     --------------------------------------------------------------------- */
  /** The rules of the page's own typeface that a text needs, each with the address of its file; IBM's files hold some letters each. */
  function facesFor(text) {
    const letters = [...new Set(text)].map((c) => c.codePointAt(0));
    const holds = (range) => [...range.matchAll(/U\+([0-9a-f]+)(?:-([0-9a-f]+))?/gi)].some(([, a, b]) => letters.some((c) => c >= parseInt(a, 16) && c <= parseInt(b || a, 16)));
    const faces = [];
    for (const sheet of document.styleSheets) {
      let rules = [];
      try { rules = [...sheet.cssRules]; } catch (e) { continue; }
      for (const r of rules) {
        if (!(r instanceof CSSFontFaceRule)) continue;
        const of = (name) => r.style.getPropertyValue(name);
        const mono = /IBM Plex Mono/.test(of('font-family'));
        if (!/IBM Plex (Sans|Mono)/.test(of('font-family')) || of('font-style') === 'italic' || !(mono ? /^400/ : /^(400|600)/).test(of('font-weight'))) continue;
        const range = of('unicode-range');
        const [, file] = r.cssText.match(/url\(["']?([^"')]+)["']?\)/) || [];
        if (file && (!range || holds(range))) faces.push({ css: r.cssText, file, url: new URL(file, sheet.href || document.baseURI).href });
      }
    }
    return faces;
  }
  /** For the report shown here: fetched from where the page has them. */
  const facesHere = (text) => facesFor(text).map((f) => f.css.replace(f.file, f.url)).join('\n');
  /** For the file: whole in it. One that cannot be fetched is left out, and the reader's own typeface stands in. */
  async function facesInside(text) {
    const inside = async (f) => {
      const got = await fetch(f.url);
      if (!got.ok) throw new Error(String(got.status));
      const data = await got.blob();
      const url = await new Promise((done, failed) => {
        const r = new FileReader();
        r.onload = () => done(r.result);
        r.onerror = () => failed(r.error);
        r.readAsDataURL(new Blob([data], { type: 'font/woff2' }));
      });
      return f.css.replace(f.file, url);
    };
    const css = (await Promise.allSettled(facesFor(text).map(inside))).filter((r) => r.status === 'fulfilled').map((r) => r.value);
    return css.length ? `/* IBM Plex, copyright IBM Corp., under the SIL Open Font License 1.1 (https://openfontlicense.org) */\n${css.join('\n')}\n` : '';
  }

  /* ---------------------------------------------------------------------
     The window
     --------------------------------------------------------------------- */
  /** The report made as it is ticked and written, and shown, the place one was reading at kept. */
  async function draw() {
    clearTimeout(now.timer);
    now.timer = 0;
    const turn = ++now.turn;
    now.fresh = false;
    say('Making the report…');
    try {
      if (!(await make(turn))) return;
      const bare = pageOf('');
      const page = pageOf(facesHere(bare));
      const view = $('rtmReportView');
      const at = view.contentWindow ? view.contentWindow.scrollY : 0;
      await new Promise((done) => { view.addEventListener('load', done, { once: true }); view.srcdoc = page; });
      if (turn !== now.turn) return;
      if (at) view.contentWindow.scrollTo(0, at);
      now.fresh = true;
      const { run } = now.of;
      if (run && isStale(state.ran)) say(`This is of the run of ${asideWhen(state.ran.at)}, of the text before it was changed.`, 'warn');
      else say('');
    } catch (e) {
      if (turn === now.turn) say(`The report could not be made: ${e.message}`, 'error');
    }
  }
  const soon = () => { now.fresh = false; clearTimeout(now.timer); now.timer = setTimeout(draw, 400); };
  /** Made and shown, whatever was typed last; false where it could not be. */
  async function ready() {
    if (!now.fresh) await draw();
    return now.fresh;
  }
  /** The report for a file: its typeface in it. */
  const whole = async () => pageOf(await facesInside(pageOf('')));

  async function openReport() {
    now.of = subject();
    if (!now.of.text.trim()) { setStatus('There is no model to report on yet.', 'error'); return; }
    now.ticked.clear();
    now.made.clear();
    const kept = state.report.said.find((s) => s.of === asideTitle(now.of.text));
    $('rtmReportHeading').value = kept ? kept.title : textTitle(now.of.text);
    $('rtmReportNotes').value = kept ? kept.notes : '';
    $('rtmReportBy').value = state.report.author;
    const box = openWindow('rtmReport');
    $('rtmReportPrint').focus({ preventScroll: true });
    list();
    const mine = now.of;
    draw();
    // A pH, an index or a listing that no tab has asked for before is worked out first: its chart is then there to be had. (What
    // comes may have more asked for; and what never comes is not waited for without an end.)
    for (let i = 0; i < 4 && await answersCome(); i++) {
      if (!box.open || now.of !== mine) return;
      now.made.clear();
      list();
      draw();
    }
  }

  /** Something written over it: kept for the next report of this model, and who writes for every one. */
  function typed() {
    const { title, author, notes } = written();
    const of = asideTitle(now.of.text);
    state.report.author = author;
    const others = state.report.said.filter((s) => s.of !== of);
    state.report.said = title === textTitle(now.of.text) && !notes.trim() ? others : [...others, { of, title, notes }].slice(-TITLES_KEPT);
    saveState();
    soon();
  }

  // On a phone or a tablet a frame's own print would print the page around it: the report is opened by itself.
  const alone = () => window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  async function print() {
    if (alone()) {
      // The tab is asked for at the press itself: one that comes later is refused.
      const tab = window.open('', '_blank');
      if (!tab) { say('The browser did not let a new tab open. Save the report as a web page, and print that.', 'error'); return; }
      if (!(await ready())) { tab.close(); return; }
      tab.location = URL.createObjectURL(new Blob([await whole()], { type: 'text/html' }));
      return;
    }
    if (!(await ready())) return;
    const { contentWindow } = $('rtmReportView');
    contentWindow.focus();
    contentWindow.print();
  }

  async function save() {
    if (!(await ready())) return;
    const before = $('rtmStatus').textContent;
    const name = `${fileName(['report'], undefined, partOf(now.of.run && state.result.ended))}.html`;
    const saved = await saveBlob(new Blob([await whole()], { type: 'text/html' }), name);
    const told = $('rtmStatus').textContent;
    if (saved) say(saved.asked ? `Saved as ${saved.name}.` : `${saved.name} is with your downloads.`);
    // A file that could not be written is said on the status line, behind the window: here too.
    else if (told !== before) say(told, 'error');
  }

  const box = $('rtmReport');
  if (alone()) $('rtmReportPrint').textContent = 'Open it to print or share';
  box.addEventListener('close', () => {
    now.turn++;
    clearTimeout(now.timer);
    now.made.clear();
    $('rtmReportView').srcdoc = '';
  });
  // The browser's own command, while the window is open, is for the report in it.
  document.addEventListener('keydown', (ev) => {
    if (!box.open || !(ev.metaKey || ev.ctrlKey) || ev.altKey || ev.shiftKey || ev.key.toLowerCase() !== 'p') return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    print();
  }, true);

  registerActions({
    'rtm:report': () => { openReport(); },
    'rtm:reportPart': (ev, el) => {
      const { part } = el.dataset;
      now.ticked.set(part, el.checked);
      const p = now.offered.find((x) => x.key === part);
      p.on = el.checked;
      // One of another text is ticked for this report alone.
      if (!p.other) { state.report.parts[part] = el.checked; saveState(); }
      draw();
    },
    'rtm:reportTyped': () => typed(),
    'rtm:reportPrint': () => { print(); },
    'rtm:reportSave': () => { save(); },
  });

  // What a file before this one uses of it, by ui.name.
  Object.assign(ui, {
    openReport,
  });
}(RtmUI));

/* ==========================================================================
   EROSION_CORROSION.HTML: FILES

   What is opened or dropped, and the realisations there are: hydro data in
   any of the shapes ec-hydro.js reads, a saved case, the results of a run in
   a workbook, a list of holes to reject, sulphide values. A file that is no
   hydro table but could be one of the last two is not taken for it by itself:
   the page says so and asks.

   Nothing read here leaves the browser, and the hydro data are not kept
   after the visit.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, el, T, C, H, HS, W, X, state, fmt, count } = F;

  const names = () => state.hydro.map((h) => h.name);

  /* ----------------------------------------------------------------------
     The tables as the case wants them
     ---------------------------------------------------------------------- */

  /** Arrange the DarcyTools tables by the case's particle, layout and w, and mark the holes of the inflow list, where that is not done. */
  function arrange() {
    const k = state.kase;
    const o = { totalHoles: C.readCount(k.totalHoles).value, particles: k.particles, w: k.params.w };
    const how = JSON.stringify(o);
    const ids = k.inflow ? new Set(k.inflow.ids.map(String)) : null;
    for (const h of state.hydro) {
      const other = !!h.table.base && h.how !== how;
      if (other) h.table = H.arrange(h.table, o);
      h.how = how;
      if (other || h.list !== k.inflow) H.applyInflowList(h.table, ids);
      h.list = k.inflow;
    }
  }

  /** A realisation. Those with the same numbers in them have the same `twin`. */
  const item = (table) => { const id = F.nextId(); return { id, twin: id, name: table.name, table, how: null, list: null }; };

  /** Another set of realisations, with a way back to the one there was. */
  function setHydro(list, told, undoable) {
    const was = state.hydro;
    state.hydro = list;
    F.dataChanged(told);
    if (undoable) F.say(told, { label: 'Undo', run: () => { state.hydro = was; F.dataChanged(''); } });
  }

  function remove(id) {
    const h = state.hydro.find((x) => x.id === id);
    setHydro(state.hydro.filter((x) => x.id !== id), `${h.name} is taken out.`, true);
  }
  const removeAll = () => setHydro([], `${count(state.hydro.length, 'realisation')} taken out.`, true);

  /** The layout that is nobody's, three realisations of it. */
  function loadExample() {
    const list = [1, 2, 3].map((j) => item(X.make(j)));
    setHydro(list, 'Three realisations of a made-up layout are loaded.', state.hydro.length > 0);
  }

  /* ----------------------------------------------------------------------
     Reading
     ---------------------------------------------------------------------- */

  const zipped = (name) => /\.(xls[xm]|zip)$/i.test(name);
  const isBook = (name) => /\.xls[xm]$/i.test(name);
  /** A text that is hole IDs alone, one a line, each with a 0 or a 1 after it perhaps. */
  const looksLikeIds = (text) => { const lines = text.split(/\r\n|\r|\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')); return lines.length > 0 && lines.every((l) => /^\d+(?:[\s;,]+\d+)*$/.test(l)); };

  /** What a file is: { tables }, { kase, notes }, { run }, { ids } or { series }. `to` is what it is opened for, where that is told. */
  async function readOne(file, to) {
    if (zipped(file.name)) await F.needZip();
    if (/\.json$/i.test(file.name)) return C.fromFile(await file.text());
    if (to === 'inflow') {
      if (zipped(file.name)) throw new Error('a list of holes is a text file, one ID a line.');
      const ids = [...H.parseInflowList(await file.text())];
      if (!ids.length) throw new Error('there are no hole IDs in it.');
      return { ids };
    }
    const k = state.kase;
    if (to === 'series' || (C.lacking(k) && file.name === k.hs.file.from)) return { series: await HS.loadSeries(file) };
    const run = isBook(file.name) && await W.load(file);
    if (run && to === 'case') return { kase: { ...run.kase, name: run.name }, notes: [...run.notes, W.untold(run.unlisted)] };
    if (run) return { run: { ...run, from: file.name } };
    if (to === 'case') throw new Error('it is neither a saved case nor a workbook with the results of a run.');
    try {
      return { tables: await H.loadAll(file, { totalHoles: C.readCount(k.totalHoles).value, particles: k.particles, w: k.params.w }) };
    } catch (e) {
      e.perhaps = await perhaps(file).catch(() => null);
      throw e;
    }
  }

  /** What else a file that is no hydro table could be used as. */
  async function perhaps(file) {
    if (/\.zip$/i.test(file.name)) return null;
    if (!zipped(file.name) && looksLikeIds(await file.text())) return { text: `${file.name} is no hydro table. Are its numbers the holes to reject for high inflow?`, label: 'Use it as that list', to: 'inflow' };
    const series = (await HS.loadSeries(file)).filter((s) => s.said || s.values[0] <= 0.1);
    return series.length ? { text: `${file.name} is no hydro table. It has ${count(series.length, 'column')} that can be sulphide values.`, label: 'Use them', to: 'series' } : null;
  }

  let reading = 0;
  /** Read files, one after another, and use them. */
  async function readFiles(files, to) {
    const list = [...files].sort((a, b) => T.natural(T.bare(a.name), T.bare(b.name)));
    const mine = ++reading;
    const found = [];
    const runs = [];
    const news = [];
    const errors = [];
    let kase = null;
    F.status(list.length > 1 ? `Reading ${list.length} files…` : `Reading ${list[0].name}…`);
    for (const file of list) {
      const size = window.kvotFileTooLarge(file);
      if (size.tooLarge) { errors.push(size.reason); continue; }
      try {
        const got = await readOne(file, to);
        if (got.tables) found.push(...got.tables);
        else if (got.kase) kase = { ...got, from: file.name };
        else if (got.run) runs.push(got.run);
        else if (got.ids) news.push(useInflow(file.name, got.ids));
        else if (got.series) news.push(useSeriesOf(file.name, got.series));
      } catch (e) {
        errors.push(`${file.name}: ${T.capital(e.message)}`);
        if (e.perhaps && list.length === 1) F.say(e.perhaps.text, { label: e.perhaps.label, run: () => readFiles([file], e.perhaps.to) });
        else if (!e.message) window.reportFailure('ec:read', e);
      }
      if (mine === reading && list.length > 1) F.status(`Reading ${list.length} files: ${list.indexOf(file) + 1} done…`);
    }
    await F.released();
    if (found.length) news.push(addTables(found));
    const kept = runs.length ? F.addRuns(runs) : '';
    const told = [...news, kept, ...errors].filter(Boolean).join(' ');
    if (kase) F.takeCase(kase, `the case ${kase.from}`, `The case ${kase.name || kase.kase.name || kase.from} is opened.${told ? ` ${told}` : ''}`);
    else if (news.length) F.dataChanged(told, errors.length > 0);
    else if (!kept) F.dataChanged(told, true, true);
    else { F.drawCase(); F.status(told, errors.length ? 'warn' : 'ok'); F.showTab('compare'); }
    if (kept) F.say(kept, state.tab === 'compare' ? null : { label: 'Compare', tab: 'compare', run: () => F.showTab('compare') });
  }

  /** Tables put with the ones there are; the same one twice only once. @returns {string} what is to be said of it */
  function addTables(tables) {
    const twice = [];
    let added = 0;
    for (const t of tables) {
      const h = item(t);
      const like = state.hydro.find((x) => x.name === t.name && same(x.table, t));
      if (like) { twice.push(t.name); continue; }
      const other = state.hydro.find((x) => same(x.table, t));
      if (other) h.twin = other.twin;
      state.hydro.push(h);
      added++;
    }
    return [added && tables.length > 1 ? `${count(added, 'realisation')} read.` : '', twice.length ? `${T.listed(twice, 4)} ${twice.length > 1 ? 'are' : 'is'} loaded already.` : ''].filter(Boolean).join(' ');
  }
  /** The same data: of a DarcyTools table, whatever the particles it is arranged by. */
  function same(a, b) {
    if (!a.base !== !b.base || (a.base && a.base.n !== b.base.n)) return false;
    const as = (t) => (t.base ? H.arrange(t, { particles: 'first' }) : t);
    return a.n === b.n || a.base ? H.same(as(a), as(b)) : false;
  }

  function useInflow(name, ids) {
    state.kase.inflow = { name, ids };
    state.kase.params.highFlowFiltering = true;
    return `${count(ids.length, 'hole')} of ${name} are rejected for high inflow.`;
  }

  /** Use the series of a file: the one the case has only the name of, or the first. */
  function useSeriesOf(from, series) {
    const { table, file } = state.kase.hs;
    const wanted = table === 'file' && !file.values.length ? file.name : '';
    const q = Math.max(0, series.findIndex((s) => s.name === wanted));
    state.series = [...state.series.filter((s) => s.from !== from), ...series.map((s) => ({ name: s.name, from, unit: s.unit, said: s.said, dropped: s.dropped, given: s.given, values: s.values }))];
    F.useSeries(state.series.findIndex((s) => s.from === from) + q);
    const s = series[q];
    const left = s.dropped ? `; ${count(s.dropped, 'cell')} without a positive number left out` : '';
    const not = wanted && s.name !== wanted ? ` There is no ${wanted} among them.` : '';
    return series.length > 1 ? `${from} has ${count(series.length, 'series', 'series')} of sulphide values: ${s.name} is used, the others are in the list${left}.${not}` : `The sulphide values are those of ${from}${left}.`;
  }

  /** Give the case the values of the series it has only the name of, where the file they are in has been opened. */
  function fillSeries() {
    const { table, file } = state.kase.hs;
    if (table !== 'file' || file.values.length) return;
    const s = state.series.find((q) => q.name === file.name && q.from === file.from);
    if (s) state.kase.hs.file = { name: s.name, from: s.from, values: s.values };
  }

  /* ----------------------------------------------------------------------
     The list of realisations
     ---------------------------------------------------------------------- */

  const unfolded = new Set();

  /** What is to be known of a table, [[what, value], ...]. */
  function factsOf(t) {
    const m = t.meta;
    return [
      ['Kind', t.format],
      ['Holes', m.padded ? `${fmt(m.holesInFile)} in the file, ${fmt(t.n)} with the empty ones` : fmt(t.n)],
      ['With a flowing fracture', `${fmt(m.flowing)}, ${T.pct(m.flowing / t.n)}`],
      ...(m.perHole ? [['Particles of a hole', fmt(m.perHole)]] : []),
      ['Coordinates', t.x ? 'yes' : 'none: no map'],
      ...(m.facts || []),
    ];
  }

  /** What is to be said of realisations, [{ name, twin, table }], each thing once: [{ text, odd }], the text naming those it is of. */
  function gathered(list) {
    const by = new Map();
    const add = (text, j, odd) => { const g = by.get(text) || { text, of: [], odd }; g.of.push(j); by.set(text, g); };
    list.forEach((h, j) => { for (const w of h.table.warnings) add(w, j, true); const first = list.find((x) => x.twin === h.twin); if (first !== h) add(`The same numbers as ${first.name}: the realisation counts twice.`, j, true); });
    list.forEach((h, j) => { for (const w of h.table.notes) add(w, j, false); });
    return [...by.values()].map((g) => ({ text: `${list.length < 2 || g.of.length === list.length ? '' : `${T.listed(g.of.map((j) => `r${j + 1}`), 5)}: `}${g.text}`, odd: g.odd }));
  }

  function drawHydro(force) {
    const list = state.hydro;
    const some = list.length > 0;
    $('ecHydroCount').textContent = some ? count(list.length, 'realisation') : '';
    $('ecDropText').textContent = some ? 'Drop more files here, or' : 'Drop hydro files here, or';
    const shape = JSON.stringify(list.map((h) => [h.id, h.table.n, h.how, h.table.warnings.length]));
    const box = $('ecFiles');
    if (box.dataset.shape !== shape) {
      box.dataset.shape = shape;
      box.hidden = !some;
      box.replaceChildren(...list.map((h, j) => el('li', {},
        el('details', { class: 'ec-file', open: unfolded.has(h.id), on: { toggle: (ev) => { if (ev.target.open) unfolded.add(h.id); else unfolded.delete(h.id); } } },
          el('summary', {}, el('span', { class: 'ec-file-no', text: `r${j + 1}` }), el('span', { class: 'ec-file-name', text: h.name }), el('span', { class: 'ec-file-meta', text: count(h.table.n, 'hole') })),
          el('dl', { class: 'ec-facts' }, factsOf(h.table).flatMap(([a, b]) => [el('dt', { text: a }), el('dd', { text: b })]))),
        el('button', { type: 'button', class: 'ec-icon', 'aria-label': `Remove ${h.name}`, text: '×', on: { click: () => remove(h.id) } }))));
      $('ecHydroNotes').replaceChildren(...gathered(list).map((g) => el('li', { class: g.odd ? 'odd' : null, text: g.text })));
    }
    const darcy = list.some((h) => h.table.base);
    $('ecDarcy').hidden = !darcy;
    $('ecParticles').value = state.kase.particles;
    F.putField($('ecTotalHoles'), state.kase.totalHoles, force);
  }

  function particles(select) { state.kase.particles = select.value; F.commit('which particle is used'); }
  function totalHoles(input) {
    const got = C.readCount(input.value);
    if (!F.taken(input, got.error)) return;
    state.kase.totalHoles = got.value ? String(got.value) : '';
    F.commit('the size of the layout');
  }
  function inflowOut() { state.kase.inflow = null; state.kase.params.highFlowFiltering = false; F.commit('the inflow list'); }

  /* ----------------------------------------------------------------------
     Saving, and links
     ---------------------------------------------------------------------- */

  /** The case with the names of the data it is used with. */
  const withFiles = () => ({ ...C.copy(state.kase), hydroFiles: names() });
  /** The start of the names of the files made from a run, or from the case as it is. */
  const fileName = (run) => (run ? C.fileName(run.kase, run.names) : C.fileName(state.kase, names()));

  const saveCase = () => F.saveFile(`${fileName()}_case.json`, C.toFile(withFiles()), 'application/json');
  /** The realisations as CSV files: one as it is, several in a zip file, which the page opens as well. */
  async function saveHydro() {
    const used = new Set();
    const files = state.hydro.map((h) => {
      const stem = `${T.stem(T.bare(h.name)) || 'hydro'}_hydro`;
      let name = stem;
      for (let k = 2; used.has(name.toLowerCase()); k++) name = `${stem}_${k}`;
      used.add(name.toLowerCase());
      return [`${name}.csv`, `${H.toCsv(h.table)}\n`];
    });
    const each = () => files.forEach(([name, text]) => F.saveFile(name, text, 'text/csv'));
    if (files.length < 2) { each(); return; }
    try { await F.needZip(); } catch (e) { each(); return; }
    const zip = new window.JSZip();
    for (const [name, text] of files) zip.file(name, text);
    F.saveFile('hydro_data.zip', await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), 'application/zip');
  }

  async function copyLink() {
    const url = `${location.href.replace(/#.*$/, '')}#case=${await C.toLink(withFiles())}`;
    if (!await F.copy(url, 'a link that opens the page with these settings, without the hydro data')) return;
    const out = C.leftOut(state.kase);
    if (out.length) F.say(`The link is copied. It has no room for ${T.listed(out)}: who opens it needs ${out.length > 1 ? 'the files they are from' : 'the file they are from'}, or a saved case.`);
    else if (url.length > 8000) F.say(`The link is copied. It is ${url.length.toLocaleString('en')} characters long, which some programs cut short: a saved case is safer.`);
  }

  /** The case in the page's address, when there is one. */
  async function openLink() {
    const m = location.hash.match(/^#case=(.+)$/);
    if (!m) return false;
    const got = await C.fromLink(m[1]);
    history.replaceState(null, '', location.href.replace(/#.*$/, ''));   // else a reload would bring it back over later changes
    if (!got) { F.say('The link holds no case, or not the whole of one: it may have been cut short on the way.'); return false; }
    F.takeCase(got, 'the case of the link', `The case ${got.kase.name ? `${got.kase.name} ` : ''}of the link is opened.`);
    return true;
  }

  const preset = (p) => { state.kase = C.withPreset(state.kase, p.id); F.commit(`the settings of ${p.label}`, { force: true }); };

  F.menu($('ecCaseMenu'), 'Case', () => {
    const is = C.presetOf(state.kase);
    return [
      { text: 'Save case', hint: 'a file', run: saveCase }, { text: 'Open case…', run: () => $('ecCaseFile').click() }, { text: 'Copy link', hint: 'to these settings', run: copyLink }, '-',
      ...C.PRESETS.map((p) => ({ text: `${p.label} settings`, hint: is && is.id === p.id ? 'as it is' : '', off: !!is && is.id === p.id, run: () => preset(p) })),
    ];
  });
  F.menu($('ecHydroMenu'), 'More', () => {
    const none = !state.hydro.length;
    return [{ text: 'Save as CSV', hint: state.hydro.length > 1 ? 'in a zip file' : '', off: none, run: saveHydro }, { text: 'Remove all', off: none, run: removeAll }, '-', { text: 'Made-up layout', hint: 'to try the page', run: loadExample }];
  });

  /* ----------------------------------------------------------------------
     Dropping
     ---------------------------------------------------------------------- */

  /** Anywhere on the page: a file let go beside the page's area must not open in the tab. */
  function initDrop() {
    const has = (ev) => ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes('Files');
    let timer = 0;
    function over(on) {
      clearTimeout(timer);
      document.querySelector('.ec').classList.toggle('dropping', on);
      if (on) timer = setTimeout(over, 700, false);
    }
    // They come again and again for as long as files are held over the page: that they have left it, or were given up, is not
    // always told. One made by a script, which the site's front page sends to learn whether this page is ready, shows nothing.
    // The sheet that is shown takes the pointer: files let go over something that has just been drawn anew are given to the
    // piece that was there before, so the page would never hear of them, and Safari would open them in its place.
    for (const kind of ['dragenter', 'dragover']) document.addEventListener(kind, (ev) => { if (has(ev)) { ev.preventDefault(); if (ev.isTrusted) over(true); } });
    document.addEventListener('drop', (ev) => {
      if (!has(ev)) return;
      ev.preventDefault();
      over(false);
      const files = Array.from(ev.dataTransfer.files || []);
      if (files.length) readFiles(files);
    });
  }

  const picked = (to) => (ev, input) => { const files = Array.from(input.files || []); input.value = ''; if (files.length) readFiles(files, to); };

  Object.assign(F, { arrange, fillSeries, drawHydro, gathered, hydroNames: names, loadExample, readFiles, picked, particles, totalHoles, inflowOut, withFiles, fileName, saveCase, copyLink, openLink, initDrop });
}(window.EC));

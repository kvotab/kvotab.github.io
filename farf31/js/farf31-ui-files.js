/* ==========================================================================
   FARF31.HTML: FILES IN AND OUT

   Files dropped on the page or opened: FARF31's own, a case saved here, a
   table from a spreadsheet. What makes up the case is taken all together or
   not at all, as one step to undo. Then what the page gives out: FARF31's
   files, the numbers as text, as a workbook or on the clipboard, pictures, a
   link that holds the case, and paper.
   ========================================================================== */
/* global XLSX, kvotFileTooLarge */
(function (F) {
  'use strict';

  const { $, el, M, C, IO, R: RES, V, T, state, BUILD } = F;

  /* ----------------------------------------------------------------------
     Reading
     ---------------------------------------------------------------------- */

  const ORDER = ['case', 'dat', 'par', 'ts', 'table', 'prm', 'outts', 'outresponse'];
  const CASE = new Set(['case', 'dat', 'par', 'ts', 'table', 'prm']);

  /** The first sheet of a workbook that has a table in it, as text. */
  async function sheetText(file) {
    try { if (typeof XLSX === 'undefined') await F.script('./vendors/js/xlsx-0.20.3.full.min.js?v=20261009'); } catch (e) { throw new Error('the script that reads Excel files did not load; save the sheet as CSV.'); }
    const book = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    for (const name of book.SheetNames) {
      const text = XLSX.utils.sheet_to_csv(book.Sheets[name], { FS: '\t', rawNumbers: true, blankrows: false });
      try { const g = T.grid(text); if (g.columns > 1 && g.rows.some((r) => r.x.some((x) => !Number.isNaN(x)))) return { text, sheet: book.SheetNames.length > 1 ? name : '' }; } catch (e) { /* the next sheet */ }
    }
    throw new Error('no sheet of it has a table with one heading and numbers under it.');
  }

  /** Whether a table is one of stream tubes: it has a travel time and more. */
  function isTubes(text) {
    const tab = V.readTubes(text, state.kase), keys = tab.columns.map((c) => c.key);
    return keys.includes('tw') && keys.some((k) => k && k !== 'tw' && k !== 'name' && k !== 'weight');
  }

  /**
   * Read files, each for what it is.
   * @param {File[]} files
   * @param {?string} to  what they are opened as, when that has been said:
   *   'compare', numbers to compare with; 'series', what enters the tube, an
   *   out.ts as well as a table; 'tubes', a table of stream tubes
   */
  async function readFiles(files, to) {
    const items = [], failed = [];
    for (const f of files) {
      const size = typeof kvotFileTooLarge === 'function' ? kvotFileTooLarge(f) : null;
      try {
        if (size && size.tooLarge) throw new Error(size.reason);
        let text = await f.text(), kind = IO.kindOf(f.name, text), sheet = '';
        if (kind === 'xlsx') { ({ text, sheet } = await sheetText(f)); kind = 'table'; }
        if (kind === 'unknown') throw new Error('it is not a text file.');
        items.push({ name: f.name, text, kind, sheet });
      } catch (e) { failed.push(`${f.name}: ${e.message}`); }
    }
    items.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));

    // a table of tubes is a study, not a part of the case
    const tubes = items.find((it) => it.kind === 'table' && (to === 'tubes' || (!to && isTubes(it.text))));
    if (tubes) { F.openTubes(tubes.text, tubes.name); items.splice(items.indexOf(tubes), 1); if (!items.length && !failed.length) return; }

    const k = C.copy(state.kase), done = [], notes = [], sel = { name: state.srcSel };
    let changed = false, last = null;
    for (const it of items) {
      try {
        const mine = CASE.has(it.kind) || (to === 'series' && it.kind === 'outts');
        if (!mine || (it.kind === 'table' && (to === 'compare' || (!to && state.tab === 'compare')))) { it.what = compareWith(it, k); it.beside = true; done.push(it); continue; }
        const r = apply(k, it, sel);
        if (r.kase) Object.assign(k, r.kase);
        if (r.changed) changed = true;
        it.what = r.what; it.notes = r.notes || [];
        notes.push(...it.notes);
        done.push(it);
        last = it;
      } catch (e) { failed.push(e.message.startsWith(it.name) ? e.message : `${it.name}: ${e.message}`); }
    }
    const broken = failed.length > 0 && changed;
    if (broken) changed = false;   // half of a case is no case
    for (const it of done) if (!it.beside && !broken) state.files.push({ name: it.name, what: `${it.what}${it.sheet ? `, from the sheet “${it.sheet}”` : ''}`, notes: it.notes });
    state.files.splice(0, state.files.length - 6);   // the last six are listed
    drawFiles();
    const said = done.filter((it) => !broken || it.beside).map((it) => `${it.name}: ${it.what}.`).concat(notes).join(' ');
    const mine = done.filter((it) => !it.beside).map((it) => it.name).join(', ');
    if (changed) {
      state.kase = k;
      state.srcSel = sel.name;
      const all = done.some((it) => it.kind === 'case' || it.kind === 'dat');
      if (all) F.forgetColors();
      F.commit(`${mine} read`, { fresh: all, told: [`${mine} read.`, ...notes].join(' ') });   // what each was is in the list of the files
      if (last.kind === 'table' && !to) F.say(`${last.name} is read as what enters the tube.`, { label: 'Compare with it instead', run: () => { F.undo(); compareWith(last, state.kase); F.showTab('compare'); } });
    } else {
      if (done.some((it) => it.beside)) { F.save(); F.draw(); }
      if (failed.length) F.status(`${broken ? 'Nothing of the case was changed. ' : ''}${failed.join(' ')} ${said}`.trim(), 'error');
      else if (said) F.status(said, notes.length ? 'warn' : 'ok');
    }
    if (failed.length) F.say(failed[0]);
  }

  /** Numbers to compare the runs of the case `k` with. @returns {string} what they are */
  function compareWith(it, k) {
    const has = (name) => k.nuclides.find((m) => IO.plainName(m.name) === IO.plainName(name));
    if (it.kind === 'outresponse') {
      const blocks = IO.readOutResponse(it.text);
      if (!blocks.length) throw new Error('no unit response was found in it.');
      F.addFile(it.name, 'responses', { blocks });
      return `${blocks.length} unit responses, drawn as rings on the Unit responses tab`;
    }
    let data;
    if (it.kind === 'outts') data = IO.readOutTs(it.text, it.name);
    else {
      const r = IO.readTable(it.text, it.name, state.srcSel || (k.nuclides[0] || {}).name, (name) => { const m = has(name); return m ? M.bqPerMol(m.thalf) : null; });
      data = {};
      for (const name of r.order) data[IO.plainName(name)] = r.series[name];
    }
    const n = Object.keys(data).length;
    state.view.showRef = true;
    F.addFile(it.name, 'release', { data });
    return `${n} nuclide${n === 1 ? '' : 's'} to compare with, drawn as rings`;
  }

  /** An out.ts read as what enters the tube: the release from another. */
  function givenOut(it) {
    const data = IO.readOutTs(it.text, it.name), series = {};
    for (const [name, pts] of Object.entries(data)) if (pts.length > 1) series[name] = pts.map(([t, mol]) => [t, mol]);
    return { series, order: Object.keys(series), warnings: [] };
  }

  /** Put what a file has into the case `k`: { changed, what, notes }, or
      with `kase` a case of its own. */
  function apply(k, it, sel) {
    const notes = [], of = (name) => k.nuclides.find((m) => IO.plainName(m.name) === IO.plainName(name));
    if (it.kind === 'case') {
      let doc;
      try { doc = JSON.parse(it.text); } catch (e) { throw new Error('it is not a case the page can read.'); }
      if (doc && doc.app && doc.app !== 'kvot-farf31') throw new Error(`it is a case of another page (${doc.app}).`);
      const c = C.sanitize(doc && doc.kase ? doc.kase : doc);
      if (!c || !c.nuclides.length) throw new Error('it is not a FARF31 case.');
      sel.name = null;
      return { kase: c, changed: true, what: `the case “${c.casename}”, ${c.nuclides.length} nuclide${c.nuclides.length === 1 ? '' : 's'}` };
    }
    if (it.kind === 'dat') {
      const d = IO.readDat(it.text, it.name), exact = new Map(k.nuclides.map((n) => [n.name.toUpperCase(), n])), byKey = new Map(k.nuclides.map((n) => [C.keyOf(n.name), n])), series = {};
      k.nuclides = d.nuclides.map((n) => {
        const o = exact.get(n.name.toUpperCase()) || byKey.get(C.keyOf(n.name)), was = exact.get(n.name.toUpperCase());
        return { name: n.name, thalf: n.thalf, kd: o ? o.kd : 0, ka: o ? o.ka || 0 : 0, de: o ? o.de : k.params.de, factor: was ? was.factor : null, daughter: n.daughter, source: n.source };
      });
      k.casename = d.casename; k.print = d.print; k.diffusivity = d.diffusivity;
      for (const n of k.nuclides) if (k.series[n.name]) series[n.name] = k.series[n.name];
      k.series = series;
      return { changed: true, what: `${k.nuclides.length} nuclide${k.nuclides.length === 1 ? '' : 's'}, ${k.nuclides.filter((n) => n.source).length} with a release`, notes: d.warnings };
    }
    if (it.kind === 'par') {
      const par = IO.readPar(it.text, it.name), p = k.params;
      notes.push(...par.warnings);
      if (par.TW !== null && par.TW !== undefined) p.tw = par.TW;
      if (par.PECLET !== null && par.PECLET !== undefined) p.Pe = par.PECLET >= 1e15 ? Infinity : par.PECLET;
      if (par.ASPEC !== null && par.ASPEC !== undefined) { p.aw = par.ASPEC; p.awMode = 'aw'; }
      C.tie(p);
      if (par.EPS !== null && par.EPS !== undefined) p.eps = par.EPS;
      if (par.DE !== null && par.DE !== undefined) p.de = par.DE;
      if (par.PENDEP !== null && par.PENDEP !== undefined) p.x0 = par.PENDEP >= 1e15 ? Infinity : par.PENDEP;
      const rho = [par.extra.DENSITY, par.extra.RHO].find((x) => x !== null && x !== undefined);
      if (rho !== undefined) p.rho = rho;
      const lack = { kd: [], de: [] };
      for (const n of k.nuclides) {
        const key = C.keyOf(n.name), kd = par.kd[key], de = par.de[key];
        if (kd !== null && kd !== undefined) n.kd = kd; else lack.kd.push(n.name);
        n.ka = par.ka[key] || 0;   // FARF31's own in.par has no KA_: Ka 0
        if (de !== null && de !== undefined) n.de = de;
        else if (k.diffusivity === 'SINGLE') n.de = p.de;
        else lack.de.push(n.name);
      }
      if (lack.kd.length) notes.push(`${it.name} has no KDR_ line for ${lack.kd.join(', ')}.`);
      if (lack.de.length) notes.push(`${it.name} has no DE_ line for ${lack.de.join(', ')}.`);
      const missing = ['TW', 'PECLET', 'ASPEC', 'EPS', 'PENDEP'].filter((x) => par[x] === null || par[x] === undefined);
      if (missing.length) notes.push(`${it.name} lacks ${missing.join(', ')}: the values there were are kept.`);
      return { changed: true, what: 'the parameters', notes };
    }
    if (it.kind === 'ts' || it.kind === 'table' || it.kind === 'outts') {
      const first = k.nuclides.find((n) => n.source), r = it.kind === 'outts' ? givenOut(it) : it.kind === 'ts' ? IO.readTs(it.text, it.name) : IO.readTable(it.text, it.name, of(sel.name || '') ? sel.name : first ? first.name : null, (name) => { const m = of(name); return m ? M.bqPerMol(m.thalf) : null; });
      notes.push(...(r.warnings || []), ...(r.notes || []));
      const got = [], none = [];
      for (const name of r.order) { const n = of(name); if (!n) { none.push(name); continue; } k.series[n.name] = r.series[name]; n.source = true; got.push(n.name); }
      if (none.length) notes.push(`${none.join(', ')} ${none.length === 1 ? 'is' : 'are'} in ${it.name} but not among the nuclides: left out.`);
      const lack = k.nuclides.filter((n) => n.source && !k.series[n.name]).map((n) => n.name);
      if (lack.length) notes.push(`${lack.join(', ')} ${lack.length === 1 ? 'is a source' : 'are sources'} but ${it.name} has no series for ${lack.length === 1 ? 'it' : 'them'}.`);
      if (!got.length) throw new Error(`none of its nuclides (${r.order.slice(0, 5).join(', ')}) is in the case.`);
      sel.name = got[0];
      return { changed: true, what: `what enters the tube of ${got.join(', ')}`, notes };
    }
    const r = IO.readPrm(it.text, it.name);
    for (const key of ['method', 'npMin', 'npMax', 'relint', 'bqMin', 'tStart', 'tEnd']) if (r.settings[key] !== null && r.settings[key] !== undefined) k.settings[key] = r.settings[key];
    if (r.settings.rho !== null && r.settings.rho !== undefined) k.params.rho = r.settings.rho;
    notes.push(...r.notes);
    if (r.unused.length) notes.push(`Not used here: ${r.unused.join(', ')}.`);
    return { changed: true, what: 'the numerical settings', notes };
  }

  function drawFiles() {
    const out = state.files.map((f) => el('li', {}, el('span', { class: 'f31-file-name', text: f.name }), el('span', { class: 'f31-file-meta', text: f.what }), ...(f.notes || []).map((n) => el('span', { class: 'f31-file-warn', text: n }))));
    for (const r of state.refs) out.push(el('li', {}, el('span', { class: 'f31-file-name', text: `${r.name}, compared` }), el('button', { type: 'button', class: 'f31-icon', 'aria-label': `Stop comparing with ${r.name}`, text: '×', on: { click: () => F.dropKept(r) } })));
    $('f31FileList').replaceChildren(...out);
    $('f31FileList').hidden = !out.length;
  }

  /* ----------------------------------------------------------------------
     Writing
     ---------------------------------------------------------------------- */

  const nameOf = (R) => F.stem(R ? R.kase.casename : state.kase.casename);

  function saveCase() {
    const doc = { app: 'kvot-farf31', kind: 'case', version: 2, saved: new Date().toISOString(), build: BUILD, kase: C.forJson(state.kase) };
    F.saveFile(`${nameOf()}_case.json`, JSON.stringify(doc, null, 1), 'application/json');
  }

  /** FARF31's own input files, of the case as it is. */
  function writeInput(kind) {
    const k = state.kase, p = k.params, c = {
      print: k.print, casename: k.casename, diffusivity: k.diffusivity,
      params: { tw: p.tw, Pe: p.Pe, aw: C.effectiveAw(k), eps: p.eps, de: p.de, x0: p.x0, rho: p.rho },
      nuclides: k.nuclides.map((n) => ({ ...n, de: k.diffusivity === 'SINGLE' ? p.de : n.de })), series: k.series, settings: k.settings,
    };
    const m = C.modelInput(k);
    if (kind === 'ts' && m.error && m.at !== 'settings') { F.say(m.error); return; }
    const write = { dat: ['in.dat', IO.writeDat], par: ['in.par', IO.writePar], ts: ['in.ts', IO.writeTs], prm: [`${nameOf()}31.prm`, IO.writePrm] };
    for (const q of kind === 'all' ? ['dat', 'par', 'ts', 'prm'] : [kind]) F.saveFile(write[q][0], write[q][1](c));
  }

  async function copyLink() {
    const s = await C.toLink(state.kase), url = `${location.href.replace(/#.*$/, '')}#case=${s}`;
    if (await F.copy(url, 'a link that opens this case')) if (url.length > 8000) F.say(`The link is copied. It is ${url.length.toLocaleString('en')} characters long, which some programs cut short: a saved case is safer.`);
  }

  /** The case in the page's address, when there is one. */
  async function openLink() {
    const m = location.hash.match(/^#case=(.+)$/);
    if (!m) return false;
    const k = await C.fromLink(m[1]);
    history.replaceState(null, '', location.href.replace(/#.*$/, ''));   // else a reload would bring it back over later changes
    if (!k || !k.nuclides.length) { F.say('The link holds no case, or not the whole of one: it may have been cut short on the way.'); return false; }
    F.newCase(k, 'the case of the link', `The case “${k.casename}” of the link is opened.`);
    return true;
  }

  const tables = (R) => { const f = F.factorsOf(R), sv = f.some((x) => x !== null); return { units: sv ? ['mol', 'bq', 'sv'] : ['mol', 'bq'], factors: f, sum: state.view.sum }; };
  const comma = () => state.view.comma;
  /* With decimal commas it is for a spreadsheet, which reads a "³" right only after this mark; other programs may stumble on it. */
  const saveCsv = (name, text) => F.saveFile(name, (comma() ? '\ufeff' : '') + text, 'text/csv');

  function writeResult(kind) {
    const R = state.result, name = nameOf(R);
    if (R.stale) F.say('The case has been changed since the run: the file has the run’s own case.');
    const o = { build: BUILD, casename: R.kase.casename, comma: comma() };
    if (kind === 'csv') saveCsv(`${name}_release.csv`, RES.releaseCsv(R, { ...o, ...tables(R) }));
    else if (kind === 'respcsv') saveCsv(`${name}_responses.csv`, RES.responsesCsv(R, o));
    else if (kind === 'outts') F.saveFile('out.ts', IO.writeOutTs(R, { bqMin: R.kase.settings.bqMin === null ? 1e-3 : R.kase.settings.bqMin }));
    else if (kind === 'outresponse') F.saveFile('out.response', IO.writeOutResponse(R));
    else if (kind === 'xlsx') F.saveExcel(`${name}.xlsx`, RES.sheets(R, R.kase, tables(R)));
  }

  const copyRows = (t, what) => F.copy(RES.csv([t.head, ...t.rows], { comma: comma(), sep: '\t' }), what);
  const saveRows = (t, name) => saveCsv(name, RES.csv([[`# FARF31 model, kvotab.se/FARF31.html, build ${BUILD}`], t.head, ...t.rows], { comma: comma() }));

  /** Print the Summary with the release drawn at its head. */
  async function printSummary() {
    F.showTab('summary');
    const place = $('f31PaperChart');
    try {
      const url = await F.picture(F.releaseFigure, 'svg', { width: 900, height: 480 }), img = el('img', { alt: 'The release from the stream tube', src: url });
      place.replaceChildren(el('h3', { text: 'The release from the stream tube' }), img);
      await img.decode();
    } catch (e) { place.replaceChildren(); }
    window.print();
  }

  const commas = () => ({ text: 'Decimal commas', hint: 'in CSV and copies', ticked: comma(), run: () => { state.view.comma = !comma(); F.save(); } });
  const pictures = (make, name) => [{ text: 'Picture (PNG)', run: () => F.savePicture(make, name(), 'png') }, { text: 'Drawing (SVG)', run: () => F.savePicture(make, name(), 'svg') }];

  const none = () => !state.result || state.result.empty;   // nothing to give
  const MENUS = {
    release: () => { const no = none(); return [
      { text: 'CSV', hint: 'every output time', off: no, run: () => writeResult('csv') }, { text: 'Excel workbook', hint: 'with the case and the responses', off: no, run: () => writeResult('xlsx') }, { text: 'out.ts', hint: 'as FARF31 writes it', off: no, run: () => writeResult('outts') }, '-',
      ...pictures(F.releaseFigure, () => `${nameOf(state.result)}_release`), '-',
      { text: 'Copy the numbers', off: no, run: () => copyRows(RES.table(state.result, tables(state.result)), 'the release') }, commas()]; },
    responses: () => [{ text: 'CSV', hint: 'every response', off: none(), run: () => writeResult('respcsv') }, { text: 'out.response', hint: 'as FARF31 writes it', off: none(), run: () => writeResult('outresponse') }, '-', ...pictures(F.responsesFigure, () => `${nameOf(state.result)}_responses`), '-', commas()],
    table: () => { const t = F.tableOf(), no = !t; return [{ text: 'Copy the table', off: no, run: () => copyRows(t, 'the table') }, { text: 'CSV', hint: 'what the table has', off: no, run: () => saveRows(t, `${nameOf(state.result)}_table.csv`) }, { text: 'Excel workbook', hint: 'what the table has', off: no, run: () => F.saveExcel(`${nameOf(state.result)}_table.xlsx`, [{ name: 'Release', ...t }]) }, { text: 'out.ts', hint: 'as FARF31 writes it', off: no, run: () => writeResult('outts') }, '-', commas()]; },
    compare: () => { const t = F.compareRows(), no = !t; return [{ text: 'CSV', hint: 'the runs side by side', off: no, run: () => saveRows(t, `${nameOf()}_compared_${F.stem(t.of)}.csv`) }, { text: 'Copy the numbers', off: no, run: () => copyRows(t, 'the runs') }, '-', ...pictures(F.compareFigure, () => `${nameOf()}_compared`), '-', commas()]; },
    vary: () => {
      const st = state.study, no = !st || !st.over || !st.base, figs = no ? [] : F.studyFigures(), curves = no ? null : F.studyCurves(), name = `${F.stem(st ? st.kase.casename : '')}_${st ? st.kind : ''}`;
      return [{ text: 'CSV of the runs', hint: 'every nuclide', off: no, run: () => saveRows(F.studyRows(), `${name}_runs.csv`) }, { text: 'CSV of the releases', hint: 'over time', off: !curves, run: () => saveRows(curves, `${name}_releases.csv`) },
        { text: 'Excel workbook', hint: curves ? 'both' : 'the runs', off: no, run: () => F.saveExcel(`${name}.xlsx`, [{ name: 'Runs', ...F.studyRows() }, ...(curves ? [{ name: 'Releases', ...curves }] : [])]) }, '-',
        ...figs.flatMap((f, q) => [{ text: `${f.title} (PNG)`, run: () => F.savePicture(f.make, `${name}_${q + 1}`, 'png', f.size) }, { text: `${f.title} (SVG)`, run: () => F.savePicture(f.make, `${name}_${q + 1}`, 'svg', f.size) }]), ...(figs.length ? ['-'] : []), commas()];
    },
    summary: () => [{ text: 'Print…', hint: 'with the chart', run: printSummary }, { text: 'Excel workbook', off: none(), run: () => writeResult('xlsx') }],
    input: () => [{ text: 'in.dat', hint: 'the nuclides', run: () => writeInput('dat') }, { text: 'in.par', hint: 'the parameters', run: () => writeInput('par') }, { text: 'in.ts', hint: 'what enters the tube', run: () => writeInput('ts') }, { text: `${nameOf()}31.prm`, hint: 'the numerics', run: () => writeInput('prm') }, '-', { text: 'All four', run: () => writeInput('all') }],
  };

  document.querySelectorAll('[data-menu]').forEach((box) => F.menu(box, box.dataset.label || 'Export', MENUS[box.dataset.menu]));

  /* ----------------------------------------------------------------------
     Dropping
     ---------------------------------------------------------------------- */

  function initDrop() {
    const root = document.querySelector('.f31'), zone = $('f31Drop');
    let depth = 0;
    const has = (ev) => ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes('Files');
    const over = (on) => { zone.classList.toggle('over', on); root.classList.toggle('dropping', on); };
    root.addEventListener('dragenter', (ev) => { if (!has(ev)) return; ev.preventDefault(); depth++; over(true); });
    root.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) over(false); });
    // anywhere on the page: a file let go beside the page's area must not open in the tab
    document.addEventListener('dragover', (ev) => { if (has(ev)) ev.preventDefault(); });
    document.addEventListener('drop', (ev) => {
      if (!has(ev)) return;
      ev.preventDefault();
      depth = 0; over(false);
      const files = Array.from(ev.dataTransfer.files || []);
      if (files.length) readFiles(files);
    });
  }

  const picked = (to) => (ev, input) => { const files = Array.from(input.files || []); input.value = ''; if (files.length) readFiles(files, to); };

  Object.assign(F, { drawFiles, saveCase, copyLink, openLink, initDrop, picked });
}(window.F31));

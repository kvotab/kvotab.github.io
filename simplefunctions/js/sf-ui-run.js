/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: THE SETTINGS, A RUN, AND THE FILES A CASE IS IN

   The panel on the left: its fields written from the state and read back,
   Run and Stop, the split of the variability, runs kept to lay beside
   another, and a case -- the settings, the groundwater and the changes in
   the data -- saved to a file, opened from one, and carried in a link.
   ========================================================================== */
/* global SFCase, SFData, SFNumber, SFResults, KvotInfo, kvotFileTooLarge, reportFailure, registerActions */
(function (ui) {
  'use strict';

  const { $, state, esc, count, many, saveState, status, numberIn, put, draw } = ui;

  /* ---------------------------------------------------------------------
     The panel
     --------------------------------------------------------------------- */
  /** Waters listed by name in a select; past this many, their number is typed. */
  const LISTED = 300;

  function writePanel() {
    const { options, run } = state;
    document.querySelectorAll('[data-option]').forEach((el) => {
      const v = options[el.dataset.option];
      if (el.type === 'checkbox') el.checked = v; else el.value = v;
    });
    $('sfUnits').value = state.units;
    put($('sfLimit'), options.limit);
    put($('sfN'), run.n);
    put($('sfSeed'), run.seed);
    $('sfDraw').value = run.draw;
    $('sfLhs').checked = run.lhs;
    $('sfVaryTD').checked = run.varyTD;
    $('sfExample').value = state.example;
    $('sfAddMg').checked = state.addMg;
    writeFixed();
    writeDataLine();
  }

  /** The one water that is drawn, where only one is: by its name, or by its number where there are many. */
  function writeFixed() {
    const { run } = state;
    const waters = ui.waters();
    $('sfFixedRow').hidden = run.draw !== 'fixed';
    if (run.draw !== 'fixed') return;
    if (run.fixedWater >= waters.length) run.fixedWater = 0;
    const listed = waters.length <= LISTED;
    const select = $('sfFixed'), field = $('sfFixedAt');
    select.hidden = !listed;
    field.hidden = listed;
    if (listed) {
      select.innerHTML = waters.map((w, i) => `<option value="${i}">${i + 1}. ${esc(ui.waterName(w, i))}</option>`).join('');
      select.value = String(run.fixedWater);
      $('sfFixedLabel').textContent = 'The water';
    } else {
      put(field, run.fixedWater + 1);
      $('sfFixedLabel').textContent = `The water, 1 to ${count(waters.length)}: ${ui.waterName(waters[run.fixedWater], run.fixedWater)}`;
    }
  }

  /** What the data are, on their section's line and in it. */
  function writeDataLine() {
    const n = ui.edits().length;
    $('sfDataCount').textContent = n ? many(n, 'change') : '';
    $('sfDataLabel').innerHTML = n ? `SR-Site’s, with ${many(n, 'change')} of your own.` : esc(state.data.label || SFData.SRSITE.label);
    $('sfResetData').hidden = !n;
  }

  /** Anything the results hang on has changed: kept, and said over the tabs that show them. */
  function settingsChanged() {
    writeDataLine();
    saveState();
    // An open (i) marks which of its choices is the one.
    KvotInfo.refresh();
    if (state.result && !ui.isStale()) status('The settings are those of the results again.', 'ok');
    draw();
  }

  /* ---------------------------------------------------------------------
     Running
     --------------------------------------------------------------------- */
  /** What stands in the way of a run, in words, or ''. */
  function hindrance() {
    const { run } = state;
    const waters = ui.waters();
    if (!ui.plan() || ui.planError()) return `The data have a mistake: ${ui.planError()}. Put it right on the Data tab.`;
    if (!state.table) return 'Choose the groundwater first: open or paste a table, or take a built-in example.';
    if (!waters.length) return 'None of the table’s waters is drawn from. Choose others on the Groundwater tab.';
    if (state.options.version === 'A') {
      const at = waters.findIndex((w) => !Number.isFinite(w.Eh) || !(w.Fe > 0));
      if (at >= 0) {
        const w = waters[at];
        const lacks = !Number.isFinite(w.Eh) && !(w.Fe > 0) ? 'neither Eh nor total iron' : !Number.isFinite(w.Eh) ? 'no Eh' : 'no total iron';
        const n = waters.filter((x) => !Number.isFinite(x.Eh) || !(x.Fe > 0)).length;
        return `Version A takes the Eh and the total iron of every water, and ${ui.waterName(w, at)}${n > 1 ? `, with ${n - 1} more,` : ''} has ${lacks}. Choose Version B, or a table that has them.`;
      }
    }
    if (run.draw === 'randnorep' && run.n > waters.length) return `Without replacement no more than ${count(waters.length)} realisations can be drawn from ${many(waters.length, 'water')}.`;
    return '';
  }

  const now = () => (typeof performance === 'object' ? performance.now() : Date.now());

  /** `said` is what goes before the line of the run, where something is worth saying still. */
  async function run(said = '') {
    if (state.running) return;
    const against = hindrance();
    if (against) {
      status(against, 'warn');
      if (ui.planError()) ui.showTab('data');
      return;
    }
    const t0 = now();
    const set = ui.asSet();
    const { notes } = state.table;
    const plan = ui.plan();
    const key = ui.keyNow();
    const input = { data: SFData.clone(state.data), options: set.options, waters: set.waters, cfg: { ...set.cfg, keepInputs: true, maxKeptValues: 6e6 } };
    try {
      const { res, summary } = await ui.work(`Calculating ${many(set.cfg.n, 'realisation')}`, 'run', input);
      state.result = {
        ...set, cfg: { ...set.cfg }, plan, res, summary, key, notes, data: input.data,
        made: new Date().toISOString(), seconds: (now() - t0) / 1000, split: null,
      };
      state.water.realisation = 0;
      status(`${said ? `${said} ` : ''}${many(res.n, 'realisation')} in ${SFNumber.print(state.result.seconds, 2)} s, ${res.diag.failed ? `${count(res.diag.failed)} of them without a result` : `each of ${many(plan.elements.length, 'element')}`}.`, res.diag.failed ? 'warn' : 'ok');
      draw();
    } catch (e) { notDone(e, 'The run'); }
  }

  /** A calculation that came to nothing: stopped by the user, or gone wrong. */
  function notDone(e, what) {
    if (e.message === 'stopped') { status(`${what} was stopped.${state.result ? ' The results are those of the run before.' : ''}`, 'warn'); return; }
    // Each browser says it in its own words.
    if (/memory|allocat|array length/i.test(e.message)) { status(`${what} needs more memory than the browser gives a page. Fewer than ${many(state.run.n, 'realisation')} will do.`, 'error'); return; }
    if (typeof reportFailure === 'function') reportFailure('sf:run', e);
    status(`${what} failed: ${e.message}`, 'error');
  }

  /** The groundwater alone and the constants alone, for the run that is shown. */
  async function split() {
    const R = state.result;
    if (!R || state.running) return;
    const row = Math.min(R.waters.length, state.water.row) - 1;
    try {
      const got = await ui.work('Splitting the variability: the groundwater alone, then the constants alone', 'split', {
        data: R.data, options: R.options, waters: R.waters, cfg: R.cfg, row,
      });
      R.split = { ...got, name: ui.waterName(R.waters[row], row) };
      status(`Split: the groundwater alone, and the constants alone in ${R.split.name}, ${many(R.res.n, 'realisation')} each.`, 'ok');
      draw();
    } catch (e) { notDone(e, 'The split'); }
  }

  /* ---------------------------------------------------------------------
     Runs kept
     --------------------------------------------------------------------- */
  const MOST_KEPT = 8;
  function keepRun() {
    const R = state.result;
    if (!R) { status('There is no run to keep yet.', 'warn'); return; }
    const same = state.kept.find((k) => k.made === R.made);
    if (same) { status(`This run is kept already, as “${same.name}”.`, 'warn'); return; }
    if (state.kept.length >= MOST_KEPT) { status(`${MOST_KEPT} runs are kept. Remove one on the Compare tab first.`, 'warn'); return; }
    let n = state.kept.length + 1;
    while (state.kept.some((k) => k.name === `Run ${n}`)) n++;
    const kept = SFResults.keep(R, `Run ${n}`);
    // Its settings as the panel has them, to take them back; the run's own, whatever the panel has been given since.
    kept.case = { options: { ...R.options, ehExact: R.options.ehFactor !== 0.059 }, run: { ...R.cfg } };
    kept.colour = ui.freeColour();
    state.kept.push(kept);
    // What it differs by from the one kept before it says more than a number.
    const other = state.kept[state.kept.length - 2];
    const d = other ? SFResults.differences(other, kept) : [];
    if (d.length === 1 && String(d[0][2]).length < 40) kept.name = `${d[0][0]}: ${d[0][2]}`;
    state.view.compare.other = kept.made;
    status(`Kept as “${kept.name}”, to compare with later runs.`, 'ok');
    draw();
  }

  /** How a run was made, as rows for a file, the changes in its data with them. */
  function settingsRows(R) {
    return [
      ['Setting', 'Value'], ['Made by', `kvotab.se/SimpleFunctions.html, ${ui.BUILD}`], ['Calculated', R.made],
      ...SFResults.settings(R).filter(([, v]) => v !== ''),
      ...R.notes.map((x, i) => [i ? '' : 'Groundwater, notes', x]),
      ...R.edits.map((c, i) => [i ? '' : 'Changes from SR-Site’s data', `${SFResults.changeName(c)}: ${c.text}`]),
    ];
  }

  /* ---------------------------------------------------------------------
     A case
     --------------------------------------------------------------------- */
  const caseNow = () => ({
    options: state.options, run: state.run, units: state.units, addMg: state.addMg, example: state.example,
    table: state.table, data: state.data, water: state.water, tab: state.tab, el: state.el,
  });

  function saveCase() {
    ui.save('simplefunctions_case.json', JSON.stringify(SFCase.make(caseNow())), 'application/json');
    status(state.table && !state.example ? 'The case is written, its groundwater with it.' : 'The case is written.', 'ok');
  }

  async function linkCase() {
    try {
      const link = SFCase.toLink(caseNow());
      const ok = await ui.copyText(link.then(({ hash }) => `${location.href.split('#')[0]}#${hash}`));
      const { waters } = await link;
      if (!ok) { status('The browser did not allow the copy.', 'warn'); return; }
      status(waters ? 'A link that opens this page with this case is copied. The case is in the link itself; nothing was sent.'
        : 'A link to this case is copied, without its groundwater, which is too long for one: whoever opens it has to open the table too, or be given the case as a file.', waters ? 'ok' : 'warn');
    } catch (e) { status(`There is no link: ${e.message}.`, 'warn'); }
  }

  function saveData() {
    ui.save('simplefunctions_data.json', JSON.stringify({ app: SFCase.APP, kind: 'data', saved: new Date().toISOString(), data: state.data }, null, 1), 'application/json');
    status('The thermodynamic data are written.', 'ok');
  }

  /** The thermodynamic data given other values: what is compiled, listed and said follows. `quiet` leaves the undo list alone. */
  function setData(data, quiet) {
    if (!quiet && ui.beforeEdit) ui.beforeEdit();
    state.data = data;
    ui.dataChanged();
    settingsChanged();
  }

  /** What a case or a dataset holds (SFCase.read) put in place of what is there. */
  function takeCase(got, from) {
    const said = [...got.notes || []];
    if (got.kind === 'data') {
      setData(got.data);
      status(`${from}: thermodynamic data ${ui.edits().length ? `with ${many(ui.edits().length, 'change')} from SR-Site’s` : 'as SR-Site’s'}. ${said.join(' ')}`.trim(), said.length ? 'warn' : 'ok');
      return;
    }
    state.options = got.options;
    state.run = got.run;
    const fixed = got.run.fixedWater;
    state.units = got.units;
    state.addMg = got.addMg;
    const mine = ui.edits().length, before = JSON.stringify(state.data);
    if (ui.beforeEdit) ui.beforeEdit();
    state.data = got.data || SFData.clone(SFData.SRSITE);
    ui.dataChanged();
    // The changes that were in the data are not lost with them.
    const aside = mine && before !== JSON.stringify(state.data) ? ` Your ${many(mine, 'change')} in the data gave way to it: Undo on the Data tab brings ${mine === 1 ? 'it' : 'them'} back.` : '';
    if (got.el) state.el = got.el;
    if (got.example && ui.examples[got.example]) ui.loadExample(got.example, true);
    else if (got.table) ui.setTable({ ...got.table, left: [], use: null }, true);
    else if (got.wanted) said.push(`It was made with the groundwater “${got.wanted}”, which is not in it. Open that table too.`);
    if (state.table && got.use) ui.drawOnlyFrom(ui.readUse(got.use));
    // A table put in place starts at its first water: the case's own are put back after it.
    const n = ui.waters().length;
    const at = got.water || { row: 1, edits: {} };
    state.water = { row: at.row <= n ? at.row : 1, edits: at.row <= n ? at.edits : {}, realisation: 0 };
    state.run.fixedWater = fixed < n ? fixed : 0;
    writePanel();
    if (ui.writeTableCard) ui.writeTableCard();
    settingsChanged();
    const against = hindrance();
    // Why it is not run, where it cannot be; of groundwater that is not in it the line tells already.
    if (against && !got.wanted) said.push(against);
    const open = `${from} is open.${aside}`;
    status(`${open} ${said.join(' ')}`.trim(), said.length ? 'warn' : 'ok');
    if (!against && !said.length) run(aside ? open : '');
  }

  /** A JSON file of the page's own: a case, thermodynamic data, or results. */
  async function openJson(file) {
    let doc;
    try { doc = JSON.parse(await file.text()); } catch (e) { throw new Error('it is not JSON, or it is cut short'); }
    const got = SFCase.read(doc);
    if (got.kind === 'results') { await ui.openReference(file); return; }
    takeCase(got, file.name);
  }

  /* ---------------------------------------------------------------------
     Files, whichever way they came
     --------------------------------------------------------------------- */
  const MOST_BYTES = 400 * 1024 * 1024;
  /**
   * Files opened or dropped, each taken for what it is: a case, data or
   * results of this page, solubilities to compare with, or groundwater.
   */
  async function openFiles(files) {
    for (const file of files) {
      const big = kvotFileTooLarge(file, MOST_BYTES);
      if (big.tooLarge) { status(big.reason, 'error'); continue; }
      try {
        if (/\.json$/i.test(file.name)) await openJson(file);
        else if (/\.(mat|h5|hdf5|hdf)$/i.test(file.name)) await ui.openReference(file);
        else await ui.openTable(file);
      } catch (e) { ui.notRead(file.name, e); }
    }
  }

  /** The case an address carries, if it does: read, and the address made plain again. */
  async function openLink() {
    if (!SFCase.isLink(location.hash)) return false;
    const { hash } = location;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* the address stays as it is */ }
    try {
      const got = await SFCase.fromLink(hash);
      takeCase(got, 'The case in the link');
      if (got.tab) ui.showTab(got.tab);
      return true;
    } catch (e) {
      status(`The link could not be read: ${e.message}.`, 'error');
      return false;
    }
  }

  const chosen = (el) => { const files = [...el.files || []]; el.value = ''; return files; };

  registerActions({
    'sf:run': () => run(),
    'sf:stop': () => { if (state.running) state.running.stop(); },
    'sf:split': () => split(),
    'sf:keepRun': () => keepRun(),
    'sf:optionChanged': (ev, el) => {
      state.options[el.dataset.option] = el.type === 'checkbox' ? el.checked : el.value;
      settingsChanged();
    },
    'sf:limitChanged': (ev, el) => {
      const x = numberIn(el, { above: 0, most: 1e6 });
      if (x === undefined) return;
      state.options.limit = x;
      settingsChanged();
    },
    'sf:runSetting': (ev, el) => {
      const k = el.dataset.setting;
      if (k === 'n' || k === 'seed') {
        const x = numberIn(el, k === 'n' ? { whole: true, least: 1, most: SFCase.MAX_N } : { whole: true, least: 0, most: SFCase.MAX_SEED });
        if (x === undefined) return;
        state.run[k] = x;
      } else state.run[k] = el.type === 'checkbox' ? el.checked : el.value;
      writeFixed();
      settingsChanged();
    },
    'sf:fixedWater': (ev, el) => {
      const n = ui.waters().length;
      const x = el.tagName === 'SELECT' ? Number(el.value) : (numberIn(el, { whole: true, least: 1, most: n }) || 0) - 1;
      if (!(x >= 0)) return;
      state.run.fixedWater = x;
      writeFixed();
      settingsChanged();
    },
    'sf:unitsChanged': (ev, el) => { state.units = el.value; saveState(); draw(); },
    'sf:resetData': () => { setData(SFData.clone(SFData.SRSITE)); status('The thermodynamic data are SR-Site’s again. Undo on the Data tab brings yours back.', 'ok'); },
    'sf:saveData': () => saveData(),
    'sf:openData': () => $('sfDataFile').click(),
    'sf:openCase': () => $('sfCaseFile').click(),
    'sf:saveCase': () => saveCase(),
    'sf:linkCase': () => linkCase(),
    'sf:openWater': () => $('sfWaterFile').click(),
    'sf:filesChosen': (ev, el) => openFiles(chosen(el)),
    'sf:openRef': () => $('sfRefFile').click(),
    'sf:refChosen': async (ev, el) => {
      const [file] = chosen(el);
      if (!file) return;
      try { await ui.openReference(file); } catch (e) { ui.notRead(file.name, e); }
    },
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && !document.querySelector('dialog[open]')) {
      ev.preventDefault();
      // What is typed in a field and not yet taken is taken first.
      if (document.activeElement && document.activeElement.matches('input[type="text"]')) document.activeElement.dispatchEvent(new Event('change', { bubbles: true }));
      run();
    }
  });

  Object.assign(ui, { settingsRows, writePanel, writeFixed, writeDataLine, settingsChanged, setData, saveData, run, split, keepRun, openFiles, openLink, takeCase, hindrance });
}(window.SFUI));

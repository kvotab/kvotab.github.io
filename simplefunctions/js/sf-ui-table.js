/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: THE GROUNDWATER

   A table opened, pasted or taken from the examples; the box that shows what
   its columns were taken for, wherever something had to be guessed; its card
   in the panel; and the Groundwater tab, where its waters are looked
   through and those the runs draw from are chosen.

   What the columns hold and what the rows amount to is sf-table.js's.
   ========================================================================== */
/* global SFData, SFModel, SFWater, SFTable, SFNumber, SFChem, SFCase, SFIO, SFResults, registerActions */
(function (ui) {
  'use strict';

  const { $, state, esc, count, many, status, numberIn, draw } = ui;

  /* ---------------------------------------------------------------------
     The table in use
     --------------------------------------------------------------------- */
  const inRange = (w) => w.I <= 0.2 && w.pH > 6 && w.pH < 11;
  const examples = {
    tr1061: { name: 'TR-10-61, the 12 reference waters of table A-1', waters: () => SFData.TR1061_WATERS },
    tr1061range: { name: 'TR-10-61, the 6 waters of table A-1 in the tool’s range', waters: () => SFData.TR1061_WATERS.filter(inRange) },
    tr1061ex: { name: 'TR-10-61, the example water of table 3-1', waters: () => [SFData.TR1061_EXAMPLE] },
  };

  /**
   * A table put in place of the one there is: {name, sheet, waters, notes,
   * left, use, opened}. `opened` is what the box of its columns works on, and
   * is there only for a table read in this visit.
   */
  function setTable(table, quiet) {
    state.table = table && { sheet: '', notes: [], left: [], use: null, opened: null, ...table };
    if (!table || !table.example) state.example = '';
    state.own = table && !table.example ? table.name : '';
    state.water = { row: 1, edits: {}, realisation: 0 };
    state.run.fixedWater = 0;
    page = 0;
    drawOnlyFrom(state.table && state.table.use);
    writeTableCard();
    ui.writePanel();
    ui.settingsChanged();
    if (quiet || !table) return;
    const { left } = state.table;
    status(`${table.name}: ${many(table.waters.length, 'water')}${left.length ? `, ${many(left.length, 'row')} left out` : ''}. Press Run.`, left.length ? 'warn' : 'ok');
  }

  /** Which waters of the table are drawn from, null for all of them: the fields that choose them, and what is kept, say the same. */
  function drawOnlyFrom(use) {
    if (state.table) state.table.use = use;
    filter = { text: '', domain: '', range: false, ...use };
    ui.tableChanged();
    keepTable();
  }

  /** A water more at the end of the table, which is the user's own from then on. */
  function addWater(water) {
    const t = state.table;
    const name = t.example ? `${t.name}, and more` : t.name;
    setTable({ name, sheet: t.sheet, notes: t.notes, left: t.left, use: t.use, waters: [...t.waters, water] }, true);
    const place = ui.waters().findIndex((w) => w.at === state.table.waters.length - 1);
    if (place >= 0) state.water.row = place + 1;
    draw();
    status(place >= 0 ? `“${water.id}” is the last water of the table now.` : `“${water.id}” is in the table now. The runs do not draw from it: it is not ${sayUse(t.use)}.`, place >= 0 ? 'ok' : 'warn');
  }

  function loadExample(key, quiet) {
    const x = examples[key];
    if (!x) return;
    state.example = key;
    setTable({ name: x.name, waters: x.waters().map((w) => ({ ...w })), example: true }, quiet);
  }

  /** A table of the user's own is kept until the browser's tab is closed: in this tab alone, and only where there is room. */
  function keepTable() {
    try {
      const t = state.table;
      if (!t || t.example) { sessionStorage.removeItem(ui.TABLE_KEY); return; }
      const { name, sheet, notes, use } = t;
      sessionStorage.setItem(ui.TABLE_KEY, JSON.stringify({ name, sheet, notes, use, left: t.left.slice(0, 200), waters: t.waters }));
    } catch (e) {
      try { sessionStorage.removeItem(ui.TABLE_KEY); } catch (e2) { /* no storage at all */ }
    }
  }
  function restoreTable() {
    let t = null;
    try { t = JSON.parse(sessionStorage.getItem(ui.TABLE_KEY) || 'null'); } catch (e) { /* nothing that can be read */ }
    const waters = t && SFCase.cleanWaters(t.waters);
    if (!waters || !waters.length) return false;
    const texts = (x) => (Array.isArray(x) ? x.filter((s) => typeof s === 'string') : []);
    const left = (Array.isArray(t.left) ? t.left : []).filter((r) => r && typeof r === 'object').map((r) => ({ row: r.row, id: String(r.id || ''), why: String(r.why || ''), missing: texts(r.missing) }));
    const at = { row: state.water.row, edits: state.water.edits, fixed: state.run.fixedWater };
    setTable({ name: String(t.name || 'groundwater'), sheet: String(t.sheet || ''), notes: texts(t.notes), left, waters, use: readUse(t.use) }, true);
    state.water.row = Math.min(at.row, ui.waters().length || 1);
    state.water.edits = at.edits;
    state.run.fixedWater = at.fixed < ui.waters().length ? at.fixed : 0;
    return true;
  }
  /** Which waters are drawn from, as a file or the storage has it, checked. */
  function readUse(x) {
    if (!x || typeof x !== 'object') return null;
    const use = { text: typeof x.text === 'string' ? x.text.slice(0, 80) : '', domain: typeof x.domain === 'string' ? x.domain.slice(0, 40) : '', range: x.range === true };
    return use.text || use.domain || use.range ? use : null;
  }
  /** The same in words: "in the tool’s range, of the group Glacial". */
  function sayUse(use) {
    return [use.range ? 'in the tool’s range' : '', use.domain ? `of the group ${use.domain}` : '', use.text ? `whose name has “${use.text}”` : ''].filter(Boolean).join(', ');
  }

  /** What the panel says of the table: its name, how many waters, what was done to them. */
  function writeTableCard() {
    const t = state.table;
    const n = ui.waters().length;
    $('sfWaterCount').textContent = t ? many(n, 'water') : '';
    $('sfAddMgRow').hidden = !t || !t.waters.some((w) => w.Mg > 0);
    const host = $('sfTableCard');
    if (!t) { host.innerHTML = '<p class="sf-about">No table is open. A file can be dropped anywhere on the page.</p>'; return; }
    const lines = [];
    if (t.sheet) lines.push(`Sheet “${t.sheet}”.`);
    if (t.use) lines.push(`${count(n)} of ${many(t.waters.length, 'water')} drawn from: those ${sayUse(t.use)}.`);
    if (t.left.length) lines.push(`${many(t.left.length, 'row')} left out.`);
    lines.push(...t.notes);
    host.innerHTML = `<div class="sf-card"><div class="sf-card-head"><b title="${esc(t.name)}">${esc(t.name)}</b><button type="button" class="sf-x" data-on-click="sf:removeTable" aria-label="Remove the table">×</button></div>
      ${lines.length ? `<p>${lines.map((x) => SFChem.prose(x)).join(' ')}</p>` : ''}
      <div class="sf-actions"><button type="button" class="sf-btn secondary small" data-on-click="sf:tab" data-tab="table">Look at it</button>${t.opened ? '<button type="button" class="sf-btn secondary small" data-on-click="sf:columns">Columns and units…</button>' : ''}</div></div>`;
  }

  /* ---------------------------------------------------------------------
     A file of tables
     --------------------------------------------------------------------- */
  /** Of a workbook's sheets the one that is a groundwater table: the one called so, or the first that has every column, or the nearest to it. */
  async function findTable(tables) {
    const { name } = tables;
    const order = tables.sheets.map((s, i) => i).sort((a, b) => /ground\s*water|grundvatten/i.test(tables.sheets[b]) - /ground\s*water|grundvatten/i.test(tables.sheets[a]));
    let best = null, most = 0;
    for (const i of tables.sheets.length ? order : [0]) {
      const rows = await tables.rows(i);
      if (!rows.length) continue;
      const t = SFTable.open(rows, { name, sheet: tables.sheets[i] || '' });
      const known = t.columns.filter((c) => c.key && c.key !== 'id' && c.key !== 'domain').length;
      if (known > most) { most = known; best = { t, sheet: i }; }
      if (best && best.sheet === i && known >= 5 && !t.missing.filter((k) => k !== 'I' && k !== 'Si').length) break;
    }
    return most >= 3 && best.t.columns.some((c) => c.key === 'pH') ? { tables, how: { below: 'limit', fill: {} }, ...best } : null;
  }

  /**
   * A file opened as groundwater. What is plain is taken as it is; where
   * something had to be guessed or is not there the box of the columns is
   * shown first. A table without pH may be one of solubilities, to compare with.
   */
  async function openTable(file) {
    const tables = await SFIO.openTables(file);
    const opened = await findTable(tables);
    if (!opened) {
      let why = '';
      try { await ui.openReference(file); return; } catch (e) { why = e.message; }
      throw new Error(`it is not a groundwater table, which has a column of pH and columns of ions under a row that names them, nor one of solubilities${/no element columns/.test(why) ? '' : ` (${why})`}`);
    }
    if (opened.t.doubts.length || lacking(opened)) { showColumns(opened); return; }
    await takeTable(opened);
  }

  /** What has to be told before the waters can be read: columns that are not there and cannot be worked out. */
  const lacking = (opened) => SFModel.REQUIRED.some((k) => k !== 'I' && k !== 'Si' && !opened.t.columns.some((c) => c.key === k) && !Number.isFinite(opened.how.fill[k]));

  /** The data whose major ions the waters are worked out with: those of the Data tab, or SR-Site's while those have a mistake in them. */
  const usable = () => (ui.planError() ? SFData.SRSITE : state.data);
  const planFor = () => (ui.planError() ? SFModel.compile(SFData.SRSITE) : ui.plan());

  const BIG = 400;
  /** The waters of what was opened: at once where they are few, off the page's thread where they are many. */
  async function readAll(opened) {
    if (opened.t.rows.length <= BIG) return SFTable.read(opened.t, { ...opened.how, plan: planFor() });
    const what = `Reading ${many(opened.t.rows.length - opened.t.first, 'row')}`;
    const input = { data: usable(), options: ui.modelOptions(), table: opened.t, how: opened.how };
    if (!state.running) return ui.work(what, 'read', input);
    // Beside a run that is under way, which goes on.
    status(`${what}…`);
    return ui.job('read', input).promise;
  }
  async function takeTable(opened) {
    const got = await readAll(opened);
    if (!got.waters.length) {
      if (!$('sfColumns').open) { showColumns(opened); return; }
      throw new Error('none of the rows could be used');
    }
    const { name, sheet } = opened.t;
    setTable({ name, sheet, waters: got.waters, notes: got.notes, left: got.left, opened });
  }

  async function pasted(text) {
    try { await openTable({ name: 'Pasted table', text }); return true; } catch (e) { ui.notRead('What was pasted', e); return false; }
  }

  /* ---------------------------------------------------------------------
     The box of the columns

     A line for each column of the file: what it holds, in what unit, and its
     first values. What the table has not is given one value for every water
     or worked out. Under it, what comes of it: how many waters, which rows
     are left out and why, and the first waters as they will be used.
     --------------------------------------------------------------------- */
  let at = null;                       // what the box works on: {t, tables, sheet, how}
  /** What a column can hold, as the select has it; HCO3- comes in three ways. */
  const HOLDS = [
    ['', 'not used'], ['id', 'the name of the water'], ['domain', 'a group of waters'], ['pH', 'pH'], ['I', 'ionic strength'],
    ['HCO3:free', 'HCO₃⁻, free'], ['HCO3:alk', 'alkalinity'], ['HCO3:tic', 'total inorganic carbon'], ['SO4', 'sulphate'], ['Cl', 'chloride'],
    ['Ca', 'calcium'], ['Mg', 'magnesium'], ['Na', 'sodium'], ['K', 'potassium'], ['Si', 'silicon'], ['Eh', 'Eh, or pe'], ['Fe', 'iron, total'],
  ];
  const holds = (c) => (c.key === 'HCO3' ? `HCO3:${c.kind || 'free'}` : c.key);
  const FORMULA = { CaCO3: 'CaCO₃', HCO3: 'HCO₃', H4SiO4: 'H₄SiO₄', SiO2: 'SiO₂', SO4: 'SO₄', CO2: 'CO₂' };
  const options = (list, now) => list.map(([v, text]) => `<option value="${esc(v)}"${v === now ? ' selected' : ''}>${esc(text)}</option>`).join('');

  function showColumns(opened) {
    at = opened;
    writeColumns();
    const box = $('sfColumns');
    if (!box.open) box.showModal();
    box.querySelector('.sf-dialog-scroll').scrollTop = 0;
  }

  function unitCell(c) {
    const units = SFTable.unitsFor(c.key);
    if (!units.length) return '';
    const named = units.map((u) => [u, SFTable.PRINTED[u] || u]);
    if (SFTable.isConcentration(c.key)) named.push(['log mol/kg', 'log₁₀ mol/kg']);
    const now = c.log && c.unit === 'mol/kg' ? 'log mol/kg' : c.unit;
    const bases = SFTable.isMass(c.unit) ? SFTable.basesFor(c.key, c.kind) : [];
    const guessed = c.from && c.from !== 'header' && c.from !== 'row' && c.from !== 'given' && !(c.key === 'I' && c.from === 'usual') && !(c.key === 'Eh' && c.from === 'usual');
    return `<select name="unit-${c.i}" data-on-change="sf:colUnit" data-i="${c.i}" aria-label="Unit of ${esc(c.header || `column ${c.i + 1}`)}"${guessed ? ' class="guessed"' : ''}>${options(named, now)}</select>`
      + `${bases.length ? ` <label>as <select name="basis-${c.i}" data-on-change="sf:colBasis" data-i="${c.i}">${options(bases.map((b) => [b, FORMULA[b] || b]), c.basis || bases[0])}</select></label>` : ''}`;
  }

  function columnRow(c) {
    const name = c.header || `column ${c.i + 1}`;
    return `<tr data-i="${c.i}"><th scope="row">${esc(name)}</th>
      <td><select name="holds-${c.i}" data-on-change="sf:colHolds" data-i="${c.i}" aria-label="What ${esc(name)} holds">${options(HOLDS, holds(c))}</select></td>
      <td>${unitCell(c)}</td><td class="sf-sample">${c.sample.map((s) => esc(s.slice(0, 24))).join(', ')}${c.cells > 3 ? ', …' : ''}</td></tr>`;
  }

  /** The whole box; `writeOutcome` the part of it that follows every choice. */
  function writeColumns() {
    const { t, tables, how } = at;
    const seen = t.columns.filter((c) => c.header || c.cells);
    const some = seen.filter((c) => c.key), rest = seen.filter((c) => !c.key);
    const head = '<thead><tr><th scope="col">Column</th><th scope="col">holds</th><th scope="col">in</th><th scope="col">First values</th></tr></thead>';
    const have = (k) => t.columns.some((c) => c.key === k);
    const fields = ['pH', 'Ca', 'Na', 'Cl', 'SO4', 'HCO3', 'Si', ...(state.options.version === 'A' ? ['Eh', 'Fe'] : [])].filter((k) => !have(k));
    $('sfColumnsTitle').textContent = t.name;
    $('sfColumnsBody').innerHTML = `
      ${tables.sheets.length > 1 ? `<p class="sf-field"><label for="sfColSheet">Sheet</label> <select id="sfColSheet" data-on-change="sf:colSheet">${options(tables.sheets.map((s, i) => [String(i), s]), String(at.sheet))}</select></p>` : ''}
      ${t.doubts.length ? `<ul class="sf-notes">${t.doubts.map((d) => `<li>${SFChem.prose(d.text)}</li>`).join('')}</ul>` : ''}
      <div class="sf-table-wrap"><table class="sf-cols">${head}<tbody>${some.map(columnRow).join('')}</tbody></table></div>
      ${rest.length ? `<details class="sf-fold"${some.length < 6 ? ' open' : ''}><summary>${many(rest.length, 'column')} not used</summary><div class="sf-table-wrap"><table class="sf-cols">${head}<tbody>${rest.map(columnRow).join('')}</tbody></table></div></details>` : ''}
      ${fields.length ? `<h3>Not in the table</h3><p class="sf-muted">One value for every water. Without a column of silicon its concentration is taken as good as nothing, 10<sup>−20</sup>.</p>
      <div class="sf-fills">${fields.map((k) => `<span class="sf-field"><label for="sfFill-${k}">${ui.wordOf(k)}</label> <input type="text" id="sfFill-${k}" size="9" inputmode="decimal" autocomplete="off" data-on-change="sf:colFill" data-k="${k}" value="${Number.isFinite(how.fill[k]) ? esc(SFNumber.write(how.fill[k])) : k === 'Si' ? '1e-20' : ''}"> ${k === 'Eh' ? 'mV' : k === 'pH' ? '' : 'mol/kg'}</span>`).join('')}</div>` : ''}
      <p class="sf-field" id="sfColBelowWrap" hidden><label for="sfColBelow">Values below a limit, “&lt; 0.1”,</label> <select id="sfColBelow" data-on-change="sf:colBelow">${options([['limit', 'taken at the limit'], ['half', 'taken at half of it'], ['out', 'leave the row out']], how.below)}</select></p>
      <h3>What comes of it</h3><div id="sfColOutcome"></div>`;
    writeOutcome();
  }

  const FIRST = 200;
  /** What the choices come to, tried on the first two hundred rows. */
  function writeOutcome() {
    const { t, how } = at;
    const cut = { ...t, rows: t.rows.slice(0, t.first + FIRST) };
    const plan = planFor();
    const got = SFTable.read(cut, { ...how, plan });
    const rows = cut.rows.length - t.first, all = t.rows.length - t.first;
    const below = cut.rows.some((r, i) => i >= t.first && t.columns.some((c) => c.key && c.key !== 'id' && c.key !== 'domain' && SFNumber.cell(r[c.i]).below));
    $('sfColBelowWrap').hidden = !below;
    const use = $('sfColumnsUse');
    use.disabled = !got.waters.length;
    const say = $('sfColumnsSaid');
    if (got.missing.length) {
      say.textContent = '';
      $('sfColOutcome').innerHTML = `<p>Missing: ${got.missing.map((k) => ui.wordOf(k)).join(', ')}. Say which column holds ${got.missing.length > 1 ? 'them' : 'it'}, or give one value for every water.</p>`;
      use.textContent = 'Use these waters';
      return;
    }
    const some = rows < all ? `Of the first ${count(rows)} rows ` : '';
    const n = got.waters.length;
    const keys = SFTable.MEASURES.filter((k) => got.waters.some((w) => Number.isFinite(w[k])));
    const off = got.waters.map((w) => SFWater.report(plan, state.addMg && w.Mg > 0 ? { ...w, Ca: w.Ca + w.Mg } : w).balance).map(Math.abs).sort((a, b) => a - b);
    const middle = off.length ? off[Math.floor(off.length / 2)] : NaN;
    $('sfColOutcome').innerHTML = `<p>${some}${many(n, 'water')} can be used${got.left.length ? `, ${many(got.left.length, 'row')} cannot` : ''}.${Number.isFinite(middle) ? ` The charges are out of balance by ${SFNumber.print(middle, 2)} % in the middle one${middle > 10 ? ', which is much: a unit may be wrong' : ''}.` : ''}</p>
      ${got.left.length ? `<ul class="sf-left">${got.left.slice(0, 5).map((r) => `<li>Row ${esc(r.row)}${r.id ? `, ${esc(r.id)}` : ''}: ${SFChem.prose(r.why)}</li>`).join('')}${got.left.length > 5 ? `<li>and ${many(got.left.length - 5, 'more')}</li>` : ''}</ul>` : ''}
      ${n ? `<div class="sf-table-wrap"><table class="sf-table"><thead><tr><th scope="col" class="text">Water</th>${keys.map((k) => `<th scope="col">${ui.wordOf(k)}</th>`).join('')}</tr></thead><tbody>${got.waters.slice(0, 4).map((w, i) => `<tr><td class="text">${esc(ui.waterName(w, i))}</td>${keys.map((k) => `<td>${SFNumber.html(w[k], 3)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="sf-muted">${got.notes.map((x) => SFChem.prose(x)).join(' ')}${got.notes.length ? ' ' : ''}Concentrations in mol/kg.</p>` : ''}`;
    say.textContent = '';
    use.textContent = rows < all ? 'Use this table' : `Use ${n === 1 ? 'this water' : `these ${count(n)} waters`}`;
  }

  const column = (el) => at.t.columns.find((c) => c.i === Number(el.dataset.i));
  /** A change in the box: its rows written anew, the keyboard left where it was. */
  function columnsChanged(el) {
    const { i } = el.dataset;
    const what = el.dataset.onChange;
    const top = $('sfColumnsBody').scrollTop;
    writeColumns();
    $('sfColumnsBody').scrollTop = top;
    const again = document.querySelector(`#sfColumnsBody [data-i="${i}"][data-on-change="${what}"]`);
    if (again) again.focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------------
     What each water of the table is, worked out in the background: whether
     it adds up, what lies outside the tool's range, its solubilities.
     --------------------------------------------------------------------- */
  let checks = { key: '', got: null, job: null };
  function waterChecks() {
    const { table } = state;
    if (!table || !ui.plan() || ui.planError()) return null;
    const { limit, ...o } = ui.modelOptions();
    const key = `${ui.tableKey()} ${JSON.stringify([o, state.addMg, ui.edits()])}`;
    if (checks.key === key) return checks.got;
    if (checks.job) checks.job.stop();
    const waters = table.waters.map((w) => (state.addMg && w.Mg > 0 ? { ...w, Ca: w.Ca + w.Mg } : w));
    const job = ui.job('waters', { data: state.data, options: ui.modelOptions(), waters });
    checks = { key, got: null, job };
    job.promise.then((got) => { if (checks.job !== job) return; checks.got = got; checks.job = null; if (state.tab === 'table') draw(); },
      (e) => { if (checks.job !== job) return; checks.job = null; if (e.message !== 'stopped') status(`The waters could not be looked through: ${e.message}`, 'error'); });
    return null;
  }

  /* ---------------------------------------------------------------------
     The tab
     --------------------------------------------------------------------- */
  const PAGE = 100;
  let page = 0;
  let filter = { text: '', domain: '', range: false };
  const same = (a, b) => (a ? a.text : '') === (b ? b.text : '') && (a ? a.domain : '') === (b ? b.domain : '') && (a ? a.range : false) === (b ? b.range : false);
  const filtering = () => (filter.text || filter.domain || filter.range ? filter : null);

  const REMARKS = { needs: 'lacks what Version A needs', I: 'I above 0.2', pH: 'pH outside 6 to 11', pe: 'pe outside −8 to 14', balance: 'charges out of balance', stated: 'I not that of its ions' };
  /** What is worked out of a water, as columns: [key, heading, value(i)]. */
  const WORKED = [
    ['Ic', 'I by the ions', (c, i) => c.I[i], (x) => SFNumber.html(x, 3)],
    ['balance', 'Charge balance, %', (c, i) => c.balance[i], (x) => ui.signed(x, 1)],
    ['calcite', 'SI calcite', (c, i) => c.calcite[i], (x) => ui.signed(x)],
    ['siderite', 'SI siderite', (c, i) => c.siderite[i], (x) => ui.signed(x)],
  ];

  /** The places in the table of the waters that pass the filter, in the order asked for. */
  function shownWaters(checked) {
    const { waters } = state.table;
    const list = [];
    const f = filtering();
    waters.forEach((w, i) => { if (ui.isUsed(f, w)) list.push(i); });
    const { sort, down } = state.view.table;
    if (sort) {
      const worked = WORKED.find(([k]) => k === sort);
      const of = worked ? (i) => (checked ? worked[2](checked, i) : NaN) : sort === 'id' || sort === 'domain' ? (i) => waters[i][sort] || '' : (i) => waters[i][sort];
      const way = down ? -1 : 1;
      list.sort((a, b) => {
        const x = of(a), y = of(b);
        if (typeof x === 'string') return way * x.localeCompare(y, 'en', { numeric: true }) || a - b;
        // What there is not goes last, whichever way.
        if (!Number.isFinite(x) || !Number.isFinite(y)) return (Number.isFinite(y) ? 1 : 0) - (Number.isFinite(x) ? 1 : 0) || a - b;
        return way * (x - y) || a - b;
      });
    }
    return list;
  }

  /** The quantities a chart of the waters can have on its axes. */
  function axes() {
    const { waters } = state.table;
    const have = SFTable.MEASURES.filter((k) => waters.some((w) => Number.isFinite(w[k])));
    return [...have.map((k) => [k, `${SFResults.isLog(k) || k === 'Mg' || k === 'K' ? 'log ' : ''}${ui.choiceOf(k)}`]), ['Ic', 'I by the ions'], ['balance', 'Charge balance, %'], ['calcite', 'SI calcite'], ['siderite', 'SI siderite'], ['logS', `log S of ${state.el}`]];
  }

  function drawTable() {
    const t = state.table;
    $('sfTableNone').hidden = !!t;
    $('sfTableOut').hidden = !t;
    if (!t) return;
    const checked = waterChecks();
    const view = state.view.table;
    const list = shownWaters(checked);
    const f = filtering();
    // The filter's fields.
    if (document.activeElement !== $('sfTableFind')) $('sfTableFind').value = filter.text;
    $('sfTableFindWrap').hidden = !t.waters.some((w) => w.id);
    const groups = [...new Set(t.waters.map((w) => w.domain || ''))].filter(Boolean);
    $('sfTableGroupWrap').hidden = groups.length < 2;
    $('sfTableGroup').innerHTML = `<option value="">all</option>${groups.map((g) => `<option value="${esc(g)}"${g === filter.domain ? ' selected' : ''}>${esc(g)}</option>`).join('')}`;
    $('sfTableRange').checked = filter.range;
    const use = $('sfTableUse');
    use.hidden = same(f, t.use);
    use.textContent = f ? `Draw only from these ${count(list.length)}` : `Draw from all ${count(t.waters.length)}`;
    use.disabled = !list.length;
    $('sfTableColumns').hidden = !t.opened;

    const used = ui.waters().length;
    const parts = [`<b>${esc(t.name)}</b>${t.sheet ? `, sheet “${esc(t.sheet)}”` : ''}: ${many(t.waters.length, 'water')}.`];
    if (f) parts.push(`${count(list.length)} shown.`);
    parts.push(t.use ? `The runs draw from ${count(used)} of them, those ${esc(sayUse(t.use))}.` : 'The runs draw from them all.');
    $('sfTableLine').innerHTML = parts.join(' ');

    const notes = [];
    if (checked) {
      const n = {};
      list.forEach((i) => checked.flags[i].forEach((k) => { n[k] = (n[k] || 0) + 1; }));
      const share = (k) => `${count(n[k])} of ${count(list.length)}`;
      if (n.needs) notes.push(`${share('needs')} lack what Version A takes: Eh, or total iron.`);
      if (n.I || n.pH || n.pe) notes.push(`Outside the range the tool was built for: ${[n.I ? `${share('I')} by an ionic strength above 0.2 mol/kg` : '', n.pH ? `${share('pH')} by a pH outside 6 to 11` : '', n.pe ? `${share('pe')} by a pe outside −8 to 14` : ''].filter(Boolean).join(', ')}. They are calculated all the same.`);
      if (n.balance) notes.push(`${share('balance')} are out of balance by more than 10 %: an ion may be missing, or in another unit.`);
      if (n.stated) notes.push(`${share('stated')} state an ionic strength more than 25 % off that of their ions. The one stated is used.`);
    }
    if (t.left.length) notes.push(`${many(t.left.length, 'row')} of the file ${t.left.length === 1 ? 'was' : 'were'} left out: ${t.left.slice(0, 3).map((r) => `row ${r.row}${r.id ? ` (${r.id})` : ''}, ${r.why}`).join('; ')}${t.left.length > 3 ? `; and ${count(t.left.length - 3)} more` : ''}.`);
    $('sfTableNotes').innerHTML = notes.map((x) => `<li>${SFChem.prose(x)}</li>`).join('') + (t.notes.length ? `<li class="quiet">${t.notes.map((x) => SFChem.prose(x)).join(' ')}</li>` : '');

    const chart = view.show === 'chart';
    $('sfTableChartHow').hidden = !chart;
    $('sfTablePagerWrap').hidden = chart || list.length <= PAGE;
    $('sfTableTable').hidden = chart;
    $('sfTableLegend').hidden = !chart;
    if (chart) { drawChart(list, checked); return; }
    ui.noChart('sfChartTable');
    drawRows(list, checked);
  }

  function drawRows(list, checked) {
    const { waters, use } = state.table;
    const view = state.view.table;
    const keys = SFTable.MEASURES.filter((k) => waters.some((w) => Number.isFinite(w[k])));
    const named = waters.some((w) => w.id), grouped = waters.some((w) => w.domain);
    page = Math.max(0, Math.min(page, Math.ceil(list.length / PAGE) - 1));
    ui.pager($('sfTablePager'), page, list.length, PAGE, 'sf:tablePage', 'waters');
    const columns = [{ html: '' }, ...(named ? [{ key: 'id', html: 'Water', cls: 'text' }] : []), ...(grouped ? [{ key: 'domain', html: 'Group', cls: 'text' }] : []),
      ...keys.map((k) => ({ key: k, html: `${ui.wordOf(k).replace(' total', '')}${ui.WORDS[k][2] ? `<small>${ui.WORDS[k][2]}</small>` : ''}` })),
      ...WORKED.map(([k, name], i) => ({ key: k, html: name, cls: i ? '' : 'first' })), { html: 'Remarks', cls: 'text' }];
    const stats = SFTable.statistics(list.map((i) => waters[i]));
    const lead = 1 + (named ? 1 : 0) + (grouped ? 1 : 0);
    const statRow = (name, q) => `<tr><th scope="row" colspan="${lead}">${name}</th>${keys.map((k) => `<td>${stats[k] ? SFNumber.html(stats[k][q], 3) : '–'}</td>`).join('')}<td colspan="${WORKED.length + 1}"></td></tr>`;
    const place = new Map(ui.waters().map((w, i) => [w.at, i]));
    const body = list.slice(page * PAGE, (page + 1) * PAGE).map((i) => {
      const w = waters[i];
      const n = place.get(i);
      const go = n === undefined ? `<span class="dim" title="The runs do not draw from it">${i + 1}</span>` : `<button type="button" class="sf-link" data-on-click="sf:lookAt" data-n="${n + 1}" data-key="w${i}" aria-label="${esc(ui.waterName(w, i))} on the One water tab">${i + 1}</button>`;
      return `<tr${use && n === undefined ? ' class="unused"' : ''}><td>${go}</td>${named ? `<td class="text">${esc(w.id || '')}</td>` : ''}${grouped ? `<td class="text">${esc(w.domain || '')}</td>` : ''}${keys.map((k) => `<td>${SFNumber.html(w[k], 3)}</td>`).join('')}`
        + `${WORKED.map(([, , f, print], k) => `<td${k ? '' : ' class="first"'}>${checked ? print(f(checked, i)) : '…'}</td>`).join('')}<td class="text remark">${checked ? checked.flags[i].map((k) => REMARKS[k]).join(', ') : ''}</td></tr>`;
    }).join('');
    $('sfTableTable').innerHTML = `<table class="sf-table sf-waters"><thead>${ui.head(columns, view.sort, view.down, 'sf:tableSort')}</thead>
      ${list.length > 2 ? `<tbody class="sf-stats">${statRow('largest', 'max')}${statRow('P95', 'p95')}${statRow('P50', 'p50')}${statRow('P5', 'p5')}${statRow('least', 'min')}</tbody>` : ''}<tbody>${body}</tbody></table>${list.length ? '' : '<p class="sf-none">No water of the table is like that.</p>'}`;
  }

  /** The waters as points over two of their quantities, those not drawn from paler. */
  function drawChart(list, checked) {
    const { waters } = state.table;
    const view = state.view.table;
    const all = axes();
    for (const [id, k] of [['sfTableX', 'x'], ['sfTableY', 'y']]) {
      if (!all.some(([a]) => a === view[k])) view[k] = k === 'x' ? 'pH' : 'HCO3';
      $(id).innerHTML = all.map(([v, name]) => `<option value="${v}">${esc(name)}</option>`).join('');
      $(id).value = view[k];
    }
    const plan = ui.plan();
    $('sfTableElWrap').hidden = !plan || (view.x !== 'logS' && view.y !== 'logS');
    const e = plan ? ui.fillElements($('sfTableEl'), plan.elements) : -1;
    const logged = (k) => SFResults.isLog(k) || k === 'Mg' || k === 'K';
    const of = (k, i) => {
      const worked = WORKED.find(([w]) => w === k);
      if (k === 'logS') return checked && e >= 0 ? checked.logS[e][i] : NaN;
      if (worked) return checked ? worked[2](checked, i) : NaN;
      return logged(k) ? Math.log10(waters[i][k]) : waters[i][k];
    };
    const title = (k) => (k === 'logS' ? `log<sub>10</sub> S of ${state.el}, mol/kg` : WORKED.some(([w]) => w === k) ? WORKED.find(([w]) => w === k)[1] : logged(k) ? `log<sub>10</sub> ${ui.wordOf(k)}, mol/kg` : ui.axisOf(k));
    const used = new Set(ui.waters().map((w) => w.at));
    const two = !!state.table.use;
    const trace = (which, colour, name) => ({
      type: list.length > 2000 ? 'scattergl' : 'scatter', mode: 'markers', name, x: which.map((i) => of(view.x, i)), y: which.map((i) => of(view.y, i)),
      customdata: which, text: which.map((i) => esc(ui.waterName(waters[i], i))), hovertemplate: '%{text}<br>%{x:.4g}, %{y:.4g}<extra></extra>', marker: { color: colour, size: list.length > 500 ? 5 : 9, line: { width: list.length > 500 ? 0 : 1.5, color: ui.colours().paper } },
    });
    const ranges = (k) => ({ pH: [6, 11], I: [0.2], Ic: [0.2] }[k] || []);
    const host = ui.chart('sfChartTable', (c) => ({
      data: [...(two ? [trace(list.filter((i) => !used.has(i)), c.dark ? '#444e5a' : '#c3cad2', 'not drawn from')] : []), trace(list.filter((i) => used.has(i)), c.water, 'drawn from')],
      layout: {
        xaxis: { title: title(view.x) }, yaxis: { title: title(view.y) }, hovermode: 'closest', showlegend: two,
        shapes: [...ranges(view.x).map((v) => ({ type: 'line', xref: 'x', yref: 'paper', x0: v, x1: v, y0: 0, y1: 1, line: { color: c.line, width: 1, dash: 'dot' } })),
          ...ranges(view.y).map((v) => ({ type: 'line', yref: 'y', xref: 'paper', y0: v, y1: v, x0: 0, x1: 1, line: { color: c.line, width: 1, dash: 'dot' } }))],
      },
    }), { label: `The waters of the table: ${$('sfTableY').selectedOptions[0].textContent} against ${$('sfTableX').selectedOptions[0].textContent}`, name: 'simplefunctions_waters' });
    $('sfTableLegend').innerHTML = `${ranges(view.x).length || ranges(view.y).length ? 'The dotted lines are the ends of the range the tool was built for. ' : ''}${host ? 'Press a point to see that water.' : ''}`;
    if (host && !host.sfClick) {
      host.sfClick = true;
      host.on('plotly_click', (ev) => {
        const i = ev.points[0].customdata;
        const n = ui.waters().findIndex((w) => w.at === i);
        if (n >= 0) ui.lookAt(n + 1); else status(`The runs do not draw from ${ui.waterName(state.table.waters[i], i)}.`, 'warn');
      });
    }
  }

  /** The waters shown, as rows for a file: the table as it can be read back, and what was worked out beside it. */
  function rowsShown() {
    const checked = waterChecks();
    const list = shownWaters(checked);
    const rows = SFTable.toRows(list.map((i) => state.table.waters[i]));
    if (!checked) return rows;
    return rows.map((r, k) => (k === 0 ? [...r, 'Strength by the ions (mol/kg)', 'Charge balance (%)', 'Saturation index of calcite', 'Saturation index of siderite', 'Remarks']
      : [...r, ...WORKED.map(([, , f]) => f(checked, list[k - 1])), checked.flags[list[k - 1]].map((x) => REMARKS[x]).join(', ')]));
  }

  ui.TABS.table = { draw: drawTable };

  registerActions({
    'sf:chooseExample': (ev, el) => { if (el.value) loadExample(el.value); else if (state.example) setTable(null); },
    'sf:removeTable': () => { setTable(null); status('The groundwater table is taken away.', ''); },
    'sf:addMgChanged': (ev, el) => { state.addMg = el.checked; ui.settingsChanged(); },
    'sf:pasteWater': () => { $('sfPasteSaid').textContent = ''; $('sfPaste').showModal(); $('sfPasteText').focus(); },
    'sf:pasteCancel': () => $('sfPaste').close(),
    'sf:pasteRead': async () => {
      const text = $('sfPasteText').value;
      if (!text.trim()) { $('sfPasteSaid').textContent = 'Nothing is pasted yet.'; return; }
      let opened;
      try {
        opened = await findTable(await SFIO.openTables({ name: 'Pasted table', text }));
        if (!opened) throw new Error('there is no row in it that names pH and the ions');
      } catch (e) { $('sfPasteSaid').textContent = `It could not be read: ${e.message}.`; return; }
      $('sfPaste').close();
      $('sfPasteText').value = '';
      if (opened.t.doubts.length || lacking(opened)) { showColumns(opened); return; }
      try { await takeTable(opened); } catch (e) { ui.notRead('What was pasted', e); }
    },
    'sf:columns': () => { if (state.table && state.table.opened) showColumns(copyOf(state.table.opened)); },
    'sf:columnsCancel': () => $('sfColumns').close(),
    'sf:columnsUse': async (ev, el) => {
      el.disabled = true;
      $('sfColumnsSaid').textContent = 'Reading…';
      try { await takeTable(at); $('sfColumns').close(); } catch (e) { $('sfColumnsSaid').textContent = e.message === 'stopped' ? 'It was stopped.' : `${e.message[0].toUpperCase()}${e.message.slice(1)}.`; }
      el.disabled = false;
    },
    'sf:colSheet': async (ev, el) => {
      const i = Number(el.value);
      const { tables } = at;
      let rows;
      try { rows = await tables.rows(i); } catch (e) {
        el.value = String(at.sheet);
        $('sfColumnsSaid').textContent = `The sheet “${tables.sheets[i]}” could not be read: ${e.message}.`;
        return;
      }
      at = { tables, sheet: i, t: SFTable.open(rows, { name: tables.name, sheet: tables.sheets[i] }), how: { below: 'limit', fill: {} } };
      writeColumns();
      $('sfColSheet').focus();
    },
    'sf:colHolds': (ev, el) => {
      const c = column(el);
      const [key, kind] = el.value.split(':');
      for (const x of at.t.columns) if (x !== c && key && x.key === key) x.key = '';
      if (c.key !== key) {
        const units = SFTable.unitsFor(key);
        if (units.length && !units.includes(c.unit)) {
          const like = at.t.columns.find((x) => x.key && x !== c && SFTable.isConcentration(x.key) && x.unit);
          c.unit = SFTable.isConcentration(key) && like ? like.unit : units[0];
        }
        c.basis = '';
        c.from = 'given';
      }
      at.t.doubts = at.t.doubts.filter((d) => d.key !== c.key && d.key !== key);
      c.key = key;
      c.kind = kind || '';
      // An alkalinity can be a weight of CaCO3 and a total carbon not.
      if (!SFTable.basesFor(c.key, c.kind).includes(c.basis)) c.basis = '';
      columnsChanged(el);
    },
    'sf:colUnit': (ev, el) => {
      const c = column(el);
      c.log = el.value === 'log mol/kg';
      c.unit = c.log ? 'mol/kg' : el.value;
      c.from = 'given';
      // The other columns whose unit was a guess, as this one's was, are in the same unit then.
      if (SFTable.isConcentration(c.key)) for (const x of at.t.columns) if (x !== c && ['size', 'usual', 'others'].includes(x.from) && SFTable.isConcentration(x.key) && SFTable.unitsFor(x.key).includes(c.unit)) { x.unit = c.unit; x.log = c.log; }
      at.t.doubts = at.t.doubts.filter((d) => d.key !== 'unit' && d.key !== c.key);
      columnsChanged(el);
    },
    'sf:colBasis': (ev, el) => { const c = column(el); c.basis = el.value; at.t.doubts = at.t.doubts.filter((d) => d.key !== c.key); columnsChanged(el); },
    'sf:colFill': (ev, el) => {
      const k = el.dataset.k;
      const x = numberIn(el, k === 'pH' ? { least: 0, most: 14, empty: NaN } : k === 'Eh' ? { least: -2500, most: 2500, empty: NaN } : { above: 0, most: 10, empty: NaN });
      if (x === undefined) return;
      at.how.fill[k] = x;
      writeOutcome();
    },
    'sf:colBelow': (ev, el) => { at.how.below = el.value; writeOutcome(); },
    'sf:tableFilter': () => {
      filter = { text: $('sfTableFind').value.trim(), domain: $('sfTableGroup').value, range: $('sfTableRange').checked };
      page = 0;
      draw();
    },
    'sf:tableUse': () => {
      const f = filtering();
      state.run.fixedWater = 0;
      state.water = { row: 1, edits: {}, realisation: 0 };
      drawOnlyFrom(f && { ...f });
      writeTableCard();
      ui.writeFixed();
      ui.settingsChanged();
      status(f ? `The runs draw from ${many(ui.waters().length, 'water')}, those ${sayUse(f)}.` : `The runs draw from all ${many(state.table.waters.length, 'water')}.`, 'ok');
    },
    'sf:tableSort': (ev, el) => { ui.nextSort(state.view.table, el.dataset.sort, false); page = 0; ui.saveState(); draw(); },
    'sf:tablePage': (ev, el) => { page = Number(el.dataset.page); draw(); },
    'sf:lookAt': (ev, el) => ui.lookAt(Number(el.dataset.n)),
  });
  /** What was opened, to try other columns on without touching what is in use. */
  const copyOf = (o) => ({ ...o, how: { below: o.how.below, fill: { ...o.how.fill } }, t: { ...o.t, columns: o.t.columns.map((c) => ({ ...c })), doubts: [...o.t.doubts] } });

  ui.atStart(() => {
    ui.exports('table', [
      { label: 'CSV', hint: 'the waters shown', run: () => ui.saveCsv('groundwater.csv', rowsShown()) },
      { label: 'Excel', hint: 'the waters shown', run: () => ui.saveExcel('groundwater.xlsx', [{ name: 'Groundwater', rows: rowsShown(), widths: [24], freezeColumns: 1 }]) },
      { label: 'Copy for a spreadsheet', run: () => ui.copyRows(rowsShown()) },
      ...ui.figures('sfChartTable'),
    ]);
  });

  Object.assign(ui, { examples, setTable, addWater, loadExample, restoreTable, readUse, sayUse, drawOnlyFrom, writeTableCard, openTable, pasted, waterChecks });
}(window.SFUI));

/* ==========================================================================
   RTM.HTML, THE PAGE: THE BATCH TAB

   One PHREEQC input run for every row of a table of waters: the table, the
   waters rebuilt from reference waters, the solids and the numbers drawn, the
   runs, and what came back as tables, charts, files and a report.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, Plotly, esc, listOf, howMany, quantile, redraw, state, TABS, CHARTS, fileName, infoRefresh, setStatus,
    setProgress, fit4,
    // rtm-ui-libs.js
    partMissing, asSentence, loadPart, need, newWorkbook,
    // rtm-ui-pq.js
    PHREEQC_DAT_SRC, pq, pqSave, pqRenderDatabases, pqDatabase, pqRequest, pqThrough, pqBusy,
    // rtm-ui-pqcheck.js
    pqHold, pqHoldOther, pqPut, pqKnown, pqLook, pqLookSoon, pqTold,
    // rtm-ui-charts.js
    PLOT_CONFIG, PAGE_CONFIG, chartTheme, themeColors, hue, barFill, colourBar, baseLayout,
    // rtm-ui-export.js
    csvOf, plotlyForPage, scriptJson, saveBlob, saidSaved,
    // rtm-ui-panel.js
    showTab,
  } = ui;

  /* ---------------------------------------------------------------------
     The Batch tab: PHREEQC over a table of waters
     --------------------------------------------------------------------- */

  /*
    A BATCH OVER A TABLE OF WATERS: one PHREEQC input run for every row of a
    table -- CSV, or a sheet of an Excel workbook, read by SheetJS the first
    time one is opened -- each {name} in it the row's value in the column of
    that name, the names in the table's first row. Every row runs on a clean
    slate in PHREEQC's worker (RtmPhreeqcEngine's batch), with the database
    the tab has chosen, and of the selected output the input defines the
    last row it gives is kept; a row PHREEQC refuses keeps what it said and
    the rest go on. The rows are sent in parts, run by as many PHREEQCs at
    once as the cores allow and put back in their order (pqThrough), so that
    Stop keeps every row done, and a PHREEQC that breaks down costs only the
    rows it breaks down on twice. What it found is a table, the
    first rows shown and every row saved as CSV or Excel. With solids listed,
    each row runs once for each, {solid} the solid, a row's runs in one part,
    and what is shown is each row's run with the lowest value in a column of
    the selected output, the solid that gave it, and how each solid fared.
    The input, the rows asked for, the solids and the column are kept from
    one visit to the next; the table and what it found are kept too, and
    offered back (rtm-ui-kept.js).
  */
  const PQ_BATCH_SHOWN = 100;
  /** The most waters that have their names written beside them on the map. */
  const PQ_BATCH_NAMED = 30;
  /** A table's rows from CSV or tab-separated text: the delimiter its first line has most of; quoted fields; decimal commas where the delimiter is not a comma. */
  function batchCsvRows(text) {
    const first = String(text).split(/\r?\n/).find((l) => l.trim()) || '';
    const count = (ch) => first.split(ch).length - 1;
    const sep = ['\t', ';', ','].reduce((b, ch) => (count(ch) > count(b) ? ch : b), ',');
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    const t = String(text);
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (quoted) {
        if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
      } else if (ch === '"' && !cell) quoted = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && t[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    const comma = sep !== ',';
    return rows.map((r) => r.map((v) => {
      const x = v.trim();
      return comma && /^[-+]?\d+,\d+([eE][-+]?\d+)?$/.test(x) ? x.replace(',', '.') : x;
    }));
  }
  /** A table from its rows: the first with anything in it its names, the rest those with anything in them; values as text. */
  function batchTableOf(rows, name, more = {}) {
    const has = (r) => r.some((v) => v !== null && v !== undefined && String(v).trim() !== '');
    const text = (v) => (v === null || v === undefined ? '' : typeof v === 'number' ? String(v) : String(v).trim());
    const at = rows.findIndex(has);
    if (at < 0) return { name, ...more, columns: [], rows: [] };
    const seen = new Map();
    const columns = rows[at].map((v, k) => {
      let c = text(v) || `column ${k + 1}`;
      if (seen.has(c)) { seen.set(c, seen.get(c) + 1); c = `${c} (${seen.get(c)})`; } else seen.set(c, 1);
      return c;
    });
    const data = rows.slice(at + 1).filter(has).map((r) => columns.map((_, k) => text(r[k])));
    return { name, ...more, columns, rows: data };
  }
  /** An Excel sheet's rows, as SheetJS reads them: numbers as numbers, to go into PHREEQC's input at full precision. */
  function batchSheetRows(book, sheet) {
    return XLSX.utils.sheet_to_json(book.Sheets[sheet], { header: 1, raw: true, defval: null, blankrows: false });
  }
  /** The most a table is, in bytes: more is too much for one text in a browser. */
  const TABLE_MAX = 250e6;
  let tablesChosen = 0;          // how many times a table has been chosen for the batch: a file read late is put in only where it was the last
  /**
    A table's file read: { book } of a workbook, or { rows } of a text, CSV or by tabs, with `older` where it is not UTF-8.
    What is called .xls is often no workbook: a text with tabs is read as one, a web page's table as SheetJS reads it.
  */
  async function readTable(file) {
    const isBook = async () => {
      if (!/\.xlsx?$/i.test(file.name)) return false;
      const b = new Uint8Array(await file.slice(0, 512).arrayBuffer());
      const start = [[0x50, 0x4b], [0xd0, 0xcf], [0x09, 0x00], [0x09, 0x02], [0x09, 0x04], [0x09, 0x08]];
      return start.some(([x, y]) => b[0] === x && b[1] === y) || /^[\s\ufeff]*</.test(new TextDecoder().decode(b));
    };
    if (file.size > TABLE_MAX) throw new Error(RtmFiles.tooLarge(file.name, file.size, TABLE_MAX, 'a table'));
    if (await isBook()) {
      try { await need('xlsx'); } catch (e) { throw new Error(`${file.name} could not be read: ${e.message} Saved as CSV, a sheet of it can be opened as it is.`); }
      const bytes = await file.arrayBuffer();
      try {
        return { book: XLSX.read(bytes, { type: 'array' }) };
      } catch (e) {
        throw new Error(`${file.name} could not be read as a workbook: ${e.message}`);
      }
    }
    const { text, older } = await RtmFiles.read(file, { max: TABLE_MAX, what: 'a table' });
    return { rows: batchCsvRows(text), older };
  }
  function pqBatchFileChosen(ev) {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (file) pqBatchTakeTable(file);
  }
  /** A table's file, chosen or dropped, as the batch's. */
  async function pqBatchTakeTable(file) {
    const mine = ++tablesChosen;
    let read;
    let older = false;
    try {
      const got = await readTable(file);
      older = got.older;
      if (got.book) {
        const sheet = got.book.SheetNames[0];
        read = batchTableOf(batchSheetRows(got.book, sheet), file.name, { book: got.book, sheets: got.book.SheetNames, sheet });
      } else read = batchTableOf(got.rows, file.name);
    } catch (e) {
      setStatus(e.message, 'error');
      return;
    }
    if (mine !== tablesChosen) return;
    pq.batchTable = read;
    pq.batchRebuilt = null;
    mixReport(null);
    const t = pq.batchTable;
    // A start for the input where there is none: a SOLUTION with pH where the table has it, every column below it to take or leave.
    if (!pq.batch.text.trim() && t.columns.length) startBatch(t.columns);
    pqBatchRender();
    setStatus(t.rows.length ? `${t.name}${t.sheet ? `, sheet ${t.sheet}` : ''}: ${t.rows.length.toLocaleString('en')} row${t.rows.length === 1 ? '' : 's'} and `
      + `${t.columns.length} column${t.columns.length === 1 ? '' : 's'}.${older ? ` ${RtmFiles.olderSaid([t.name])}` : ''}`
      : t.columns.length ? `${t.name} has no rows under its first.` : `${t.name} is empty.`, t.rows.length ? 'ok' : 'warn');
  }
  /**
    The Help's own example, as if a reader had opened its table and written its input: both are read where the Help shows
    them. The input that was in the box, with its settings, is behind the box's button.
  */
  function batchExample() {
    const written = (what) => document.querySelector(`[data-${what}="wells"]`).textContent.trim();
    tablesChosen++;
    pq.batchTable = batchTableOf(batchCsvRows(written('table')), 'twelve made-up wells');
    pq.batchRebuilt = null;
    pq.batchResult = null;
    mixReport(null);
    pqHold('batch', pq.batchMade);
    Object.assign(pq.batch, { text: written('batch'), rows: '', waters: 'each', solids: '', uncertain: '' });
    pq.batchMade = pq.batch.text;
    pq.batchStarter = null;
    pqSave();
    pqBatchRender();
    infoRefresh();
    setStatus('An example: twelve made-up wells, and an input that asks how near each is to being saturated with calcite, gypsum '
      + 'and CO2. Press Run every row.', 'ok');
  }
  /** A first input for a table: a SOLUTION, pH where it has a column so named, and each other column, commented, to put in or not. */
  function batchStarter(columns) {
    const ph = columns.find((c) => c === 'pH');
    const others = columns.filter((c) => c !== ph);
    // The element a column's name plainly is -- Ca, S(6), or Ca of "[Ca]tot (m)" -- and nothing where it is anything else.
    const isElement = (x) => !!(x && RtmModel.ATOMIC_WEIGHTS[x.replace(/\([+-]?\d+\)$/, '')]);
    const guess = (c) => {
      if (/^[A-Z][a-z]?(\([+-]?\d+\))?$/.test(c) && isElement(c)) return c;
      const m = /^\[([A-Z][a-z]?)\]/.exec(c);
      return m && isElement(m[1]) ? m[1] : '';
    };
    return ['# A water a row: {name} is the row\'s value in the column of that name.', 'SOLUTION 1', ' units mol/kgw',
      ...(ph ? [` pH {${ph}}`] : []), ...others.map((c) => `# ${guess(c) || ' '} {${c}}`),
      'SELECTED_OUTPUT 1', ' -reset false', ' -pH true', ' -ionic_strength true', 'END'].join('\n');
  }
  /** That input put in, and known for the page's own: another sheet's columns make another, and nothing of it is kept to be brought back. */
  function startBatch(columns) {
    pq.batch.text = batchStarter(columns);
    pq.batchStarter = pq.batch.text;
    pq.batchMade = pq.batch.text;
    pqSave();
  }
  /** The rows asked for, 0-based: every one, or a list such as 1-100, 205 of the table's rows counted from 1; a string saying what is wrong. */
  function batchRowsAsked(spec, n) {
    const t = String(spec || '').trim();
    if (!t || /^all$/i.test(t)) return Array.from({ length: n }, (_, i) => i);
    const out = [];
    for (const part of t.split(/[,;\s]+/).filter(Boolean)) {
      const m = /^(\d+)(?:-(\d+))?$/.exec(part);
      if (!m) return `"${part}" is no row nor range of rows: write them as 1-100, 205`;
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : a;
      if (a < 1 || b < a || b > n) return `the table has rows 1 to ${n.toLocaleString('en')}: ${part} is not among them`;
      for (let i = a; i <= b; i++) out.push(i - 1);
    }
    return [...new Set(out)];
  }
  /** The names an input asks for as {name}, in the order it first does; not in a comment, from a # outside braces to the line's end. */
  function batchNames(text) {
    const names = [];
    for (const line of String(text).split('\n')) {
      for (const m of line.matchAll(/\{([^{}\n]+)\}|#/g)) {
        if (m[0] === '#') break;
        names.push(m[1]);
      }
    }
    return [...new Set(names)];
  }
  /** The selected output an input defines, the last of them; 1 where it gives no number; null where it has none. */
  function batchOutputOf(text) {
    // PHREEQC's other names for it too: SELECTED_OUT, SELECT_OUTPUT, SELECT_OUT.
    const all = [...String(text).matchAll(/^\s*(?:SELECTED_OUTPUT|SELECTED_OUT|SELECT_OUTPUT|SELECT_OUT)\b[ \t]*(\d*)/gim)];
    if (!all.length) return null;
    const n = all[all.length - 1][1];
    return n ? Number(n) : 1;
  }
  /*
    PHREEQC'S MARKS. Where a water has none of what a column is of -- no
    sulphate, so no saturation index of gypsum -- PHREEQC writes a number of
    its own that stands for "none", -999.999 or -99.99 (rtm-pqmarks.js). What
    came back is kept as it came, and saved so; whatever reads a number out of
    it -- the lowest of the solids, the spread, the charts, the correlations,
    the map -- reads it here, and a mark is no number.
  */
  /** A run's number in the column at k; null where it has none: refused, a text, or PHREEQC's mark for what is not there. */
  const batchValue = (v, run, k) => (run && run.values && k >= 0 ? RtmPqMarks.given(v.head[k], run.values[k], v.lacks) : null);
  /** A number of a table the reader opened, by its column's name: a batch saved and opened again has PHREEQC's marks. NaN for none. */
  const batchTableNumber = (name, x) => (x === '' || x === null || x === undefined ? NaN : RtmPqMarks.given(name, Number(x)) ?? NaN);
  /** The columns with marks in them over the units a table shows, for the note: { name, none, of } each. */
  function batchMarked(v, units) {
    const none = new Array(v.head.length).fill(0);
    let of = 0;
    for (const u of units) {
      if (!u.best) continue;
      of++;
      for (let k = 0; k < none.length; k++) if (RtmPqMarks.isMark(v.head[k], u.best.values[k], v.lacks)) none[k]++;
    }
    return v.head.map((name, k) => ({ name, none: none[k], of })).filter((c) => c.none);
  }
  /** What a batch's rows are counted as in a sentence. */
  const batchWord = (v) => (v.random ? 'realisations' : v.draws ? 'draws' : 'waters');

  /**
    A batch's runs as units -- a water under one draw, or a row where nothing is drawn -- its runs together, one a
    solid; the run kept, with solids the one lowest in column col (the first where two are level) and without the one
    run where PHREEQC gave one; the runs refused, and how many were tried.
  */
  function batchUnits(v, col) {
    const out = [];
    let cur = null;
    for (const run of v.runs) {
      if (!cur || cur.row !== run.row || cur.draw !== run.draw) {
        cur = { row: run.row, draw: run.draw, drawn: run.drawn, runs: [], best: null, bests: null, refused: [], tried: 0 };
        out.push(cur);
      }
      cur.tried++;
      cur.runs.push(run);
      if (!run.values) cur.refused.push(run);
    }
    // The run lowest in column c among those given, the first where two are level.
    const lowest = (runs, c) => {
      const k = v.head.indexOf(c);
      let best = null;
      let least = Infinity;
      for (const r of runs) {
        const x = batchValue(v, r, k);
        if (x !== null && (!best || x < least)) { best = r; least = x; }
      }
      return best;
    };
    for (const u of out) {
      if (!v.solids) u.best = u.runs.find((r) => r.values) || null;
      else if (!v.groups) u.best = lowest(u.runs, col);
      else {
        // An element's lowest is of its own solids only: another's leave it where it was, which may well be lower.
        u.bests = v.groups.map((g) => lowest(u.runs.filter((r) => g.solids.includes(r.solid)), g.col));
        const at = v.groups.findIndex((g) => g.col === col);
        u.best = u.bests[at < 0 ? 0 : at];
      }
    }
    return out;
  }
  /** What the column's values are of: each row's lowest run, or each draw's, with solids; nothing more without. */
  const batchLowestOf = (v) => (!v.solids ? '' : v.draws ? `, the lowest of each ${batchDrawWord(v)}` : ', the lowest of each row');
  /** What the spread is over: the waters, the waters each drawn so many times, or the realisations. */
  const batchOver = (v) => (v.random ? 'realisations' : v.draws ? 'waters × draws' : 'waters');
  /**
    How the values of column col a batch gave spread: a value a unit -- with solids, its lowest run -- sorted, with
    the row, draw and solid each is of; the units that give none, refused or without a number there; and the smallest,
    5th percentile, median, 95th percentile and largest, a percentile between the two nearest values as Excel's
    PERCENTILE.INC and NumPy's percentile put it. Null where no unit gives a number.
  */
  function batchSpread(v, col) {
    const k = v.head.indexOf(col);
    const got = [];
    let none = 0;
    for (const u of batchUnits(v, col)) {
      const x = batchValue(v, u.best, k);
      if (x !== null) got.push({ x, row: u.row, draw: u.draw, solid: u.best.solid }); else none++;
    }
    if (!got.length) return null;
    got.sort((a, b) => a.x - b.x);
    const s = got.map((g) => g.x);
    const at = (q) => quantile(s, q);
    return { col, got, none, over: batchOver(v), n: s.length, min: s[0], p5: at(0.05), p25: at(0.25), p50: at(0.5), p75: at(0.75),
      p95: at(0.95), max: s[s.length - 1] };
  }
  /** The spread's numbers as rows of words and values, for the page and the workbook. */
  const batchSpreadRows = (sp) => [[sp.over, sp.n], ['smallest', sp.min], ['5th percentile', sp.p5], ['median', sp.p50],
    ['95th percentile', sp.p95], ['largest', sp.max], ...(sp.none ? [['left out, refused or with no number', sp.none]] : [])];
  /** A batch's runs that gave nothing: how many PHREEQC refused, and how many it broke down on. */
  function batchBad(v) {
    const bad = v.runs.filter((r) => !r.values);
    const lost = bad.filter((r) => r.lost).length;
    return [bad.length - lost, lost];
  }
  /**
    Those two in words, each with a semicolon before it: `word`, what is counted, where it is not plain; `after`, what is
    to be said behind "refused". '' where there are none.
  */
  function batchBadWords([refused, lost], word = '', after = '') {
    const count = (n) => (word ? howMany(n, word) : n.toLocaleString('en'));
    return `${refused ? `; ${count(refused)} refused${after}` : ''}`
      + `${lost ? `; ${count(lost)} lost, as PHREEQC broke down on ${lost === 1 ? 'it' : 'them'} twice` : ''}`;
  }
  /** What a batch ran, for the (i): its rows, with draws or solids its runs, and how many PHREEQC refused. */
  function batchFact(v) {
    const [refused, lost] = batchBad(v);
    const bad = `${refused.toLocaleString('en')} refused${lost ? `, ${lost.toLocaleString('en')} lost` : ''}`;
    const rows = new Set(v.runs.map((r) => r.row)).size;
    if (!v.solids && !v.draws) return `${howMany(rows, 'row')}, ${bad}`;
    if (v.random) {
      return `${howMany(v.draws, 'realisation')} from ${howMany(v.asked, 'row')}${v.solids ? `, each with ${howMany(v.solids.length, 'solid')}` : ''}`
        + `: ${howMany(v.runs.length, 'run')}, ${bad}`;
    }
    return `${howMany(rows, 'row')}${v.draws ? `, ${v.draws} draws each` : ''}${v.solids ? `, each ${v.draws ? 'draw ' : ''}with ${howMany(v.solids.length, 'solid')}` : ''}`
      + `: ${howMany(v.runs.length, 'run')}, ${bad}`;
  }
  /**
    The solids a batch tries in turn as {solid}: a list, names apart by commas, semicolons or spaces; or a list for
    each element, "Ba: Barite, Witherite; Sr: Celestite, Strontianite", each element's lowest kept in its total,
    Ba(mol/kgw), and of its own solids only. Every solid once, in the order given. A string saying what is wrong.
  */
  function batchSolidGroups(spec) {
    const text = String(spec || '').trim();
    if (!text) return { solids: [], groups: null };
    const parts = text.split(';').map((p) => p.trim()).filter(Boolean);
    const head = (p) => /^([A-Z][a-z]?(?:\([+-]?\d+\))?)\s*:\s*(.*)$/.exec(p);
    const headed = parts.filter((p) => head(p));
    if (!headed.length) return { solids: [...new Set(text.split(/[,;\s]+/).filter(Boolean))], groups: null };
    if (headed.length < parts.length) {
      return `"${parts.find((p) => !head(p))}" is under no element: with solids listed for an element, list each under its own, as Ba: Barite, Witherite; Sr: Celestite`;
    }
    const groups = [];
    for (const p of parts) {
      const [, el, list] = head(p);
      if (!RtmModel.ATOMIC_WEIGHTS[el.replace(/\([+-]?\d+\)$/, '')]) return `"${p}": ${el} is no element`;
      const solids = [...new Set(list.split(/[,\s]+/).filter(Boolean))];
      if (!solids.length) return `"${p}": no solid listed for ${el}`;
      if (groups.some((g) => g.el === el)) return `${el} is listed twice`;
      groups.push({ el, col: `${el}(mol/kgw)`, solids });
    }
    return { solids: [...new Set(groups.flatMap((g) => g.solids))], groups };
  }
  /** Names as words: "Ba", "Ba and Sr", "U, Th and Np". */
  /**
    The values a batch draws: each a name, how it varies and its numbers, apart by semicolons -- "dU normal 0 0.5;
    dSi uniform -0.2 0.2; dK triangular -1 0 0.5" -- the name a {name} of the input. A string saying what is wrong.
  */
  function batchUncertain(spec) {
    const out = [];
    const takes = { normal: 'a mean and a standard deviation', uniform: 'the least and the most', triangular: 'the least, the likeliest and the most' };
    for (const part of String(spec || '').split(/[;\n]+/).map((p) => p.trim()).filter(Boolean)) {
      const [name, how, ...rest] = part.split(/[\s,]+/).filter(Boolean);
      const dist = String(how || '').toLowerCase();
      const x = rest.map(Number);
      const say = (why) => `"${part}": ${why}`;
      if (!takes[dist]) return say('say how it varies, normal, uniform or triangular, as dU normal 0 0.5');
      if (/[{}]/.test(name)) return say(`a name without braces, as dU, written {dU} in the input`);
      if (x.length !== (dist === 'triangular' ? 3 : 2) || x.some((n) => !Number.isFinite(n))) return say(`${dist} takes ${takes[dist]}`);
      if (dist === 'normal' && x[1] < 0) return say('a standard deviation below nought');
      if (dist === 'uniform' && x[0] > x[1]) return say('the least above the most');
      if (dist === 'triangular' && !(x[0] <= x[1] && x[1] <= x[2])) return say('the likeliest not between the least and the most');
      if (out.some((u) => u.name === name)) return say(`${name} is named twice`);
      out.push({ name, dist, x });
    }
    return out;
  }
  /** A whole number from a field, lo or more; dflt where the field is empty; null where it is not one. */
  function batchWhole(text, lo, dflt) {
    const t = String(text || '').trim();
    if (!t) return dflt;
    return /^\d+$/.test(t) && Number(t) >= lo && Number(t) <= 4294967295 ? Number(t) : null;
  }
  /**
    Numbers in [0, 1) for one draw of one water: mulberry32, started from the seed, the row and the draw mixed by
    MurmurHash3's finaliser, so that a water's draws are the same whichever other rows are run.
  */
  /** MurmurHash3's finaliser: a 32-bit word well mixed. */
  function batchMix(h) {
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function batchRandom(seed, row, draw) {
    const mix = batchMix;
    let a = mix(mix(mix((seed + 0x9e3779b9) >>> 0) ^ row) ^ draw);
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /** One value drawn as u says: Box and Muller's for a normal, the inverse of the distribution for a triangular. */
  function batchDrawOne(u, rand) {
    const [a, b, c] = u.x;
    if (u.dist === 'uniform') return a + (b - a) * rand();
    if (u.dist === 'normal') return a + b * Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    if (c === a) return a;
    const p = rand();
    return p < (b - a) / (c - a) ? a + Math.sqrt(p * (c - a) * (b - a)) : c - Math.sqrt((1 - p) * (c - a) * (c - b));
  }
  /*
    REALISATIONS, AS THE SIMPLE FUNCTIONS DRAW THEM: with Waters drawn at
    random, each of n realisations takes a water at random from the rows
    asked for, with replacement, and its values drawn -- each, and the water
    too, by a Latin hypercube over the n realisations, as @Risk drew them for
    SR-Site and the PSAR: the shares 0 to 1 cut into n strata, every stratum
    taken once, in an order of its own for each, and a point at random in it.
    With as many realisations as rows, every water is taken once. A
    realisation's water and values are the same whichever others run.
  */
  const PQ_BATCH_REALISATIONS = 100000;
  /** The stream the water of a realisation is drawn from; the values drawn are streams 0, 1, ... in their order. */
  const BATCH_WATER_STREAM = 0xffff;
  /**
    A bijection of 0 ... n - 1, keyed: an eight-round Feistel network on the fewest even number of bits that hold n,
    walked until it lands below n -- a permutation that takes no memory, however many realisations, and correlates with
    the realisation's number and with another key's as a permutation drawn at random does.
  */
  function batchPermute(i, n, key) {
    let h = 1;
    while (2 ** (2 * h) < n) h++;
    const mask = 2 ** h - 1;
    let x = i;
    do {
      let l = Math.floor(x / 2 ** h);
      let r = x % 2 ** h;
      for (let k = 0; k < 8; k++) {
        const t = l ^ (batchMix((r ^ batchMix((key + k) >>> 0)) >>> 0) & mask);
        l = r;
        r = t;
      }
      x = l * 2 ** h + r;
    } while (x >= n);
    return x;
  }
  /** The share in (0, 1) of realisation r of n in stream k of a Latin hypercube: its stratum, and a point at random in it. */
  function batchStratum(seed, k, r, n) {
    const stratum = batchPermute(r, n, batchMix((seed ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0));
    const u = (stratum + batchRandom(seed, 0x80000000 + k, r)()) / n;
    return Math.min(Math.max(u, 1e-300), 1 - 2 ** -53);
  }
  /** The inverse of the standard normal distribution: Wichura's AS 241 (PPND16), to about 1e-16. */
  function batchNormInv(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    const q = p - 0.5;
    if (Math.abs(q) <= 0.425) {
      const r = 0.180625 - q * q;
      return q * (((((((r * 2509.0809287301226727 + 33430.575583588128105) * r + 67265.770927008700853) * r
        + 45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r
        + 3.387132872796366608)
        / (((((((r * 5226.495278852545925 + 28729.085735721942674) * r + 39307.89580009271061) * r
        + 21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1);
    }
    let r = q < 0 ? p : 1 - p;
    r = Math.sqrt(-Math.log(r));
    let v;
    if (r <= 5) {
      r -= 1.6;
      v = (((((((r * 7.7454501427834140764e-4 + 0.0227238449892691845833) * r + 0.24178072517745061177) * r
        + 1.27045825245236838258) * r + 3.64784832476320460504) * r + 5.7694972214606914055) * r + 4.6303378461565452959) * r
        + 1.42343711074968357734)
        / (((((((r * 1.05075007164441684324e-9 + 5.475938084995344946e-4) * r + 0.0151986665636164571966) * r
        + 0.14810397642748007459) * r + 0.68976733498510000455) * r + 1.6763848301838038494) * r + 2.05319162663775882187) * r + 1);
    } else {
      r -= 5;
      v = (((((((r * 2.01033439929228813265e-7 + 2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r
        + 0.026532189526576123093) * r + 0.29656057182850489123) * r + 1.7848265399172913358) * r + 5.4637849111641143699) * r
        + 6.6579046435011037772)
        / (((((((r * 2.04426310338993978564e-15 + 1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r
        + 7.868691311456132591e-4) * r + 0.0148753612908506148525) * r + 0.13692988092273580531) * r + 0.59983220655588793769) * r + 1);
    }
    return q < 0 ? -v : v;
  }
  /** The value of u's distribution at the share q: its inverse, for a Latin hypercube. */
  function batchDrawAt(u, q) {
    const [a, b, c] = u.x;
    if (u.dist === 'uniform') return a + (b - a) * q;
    if (u.dist === 'normal') return a + b * batchNormInv(q);
    if (c === a) return a;
    return q < (b - a) / (c - a) ? a + Math.sqrt(q * (c - a) * (b - a)) : c - Math.sqrt((1 - q) * (c - a) * (c - b));
  }
  /** The row of the m asked for (0-based among them) that realisation r of n takes. */
  const batchWaterOf = (seed, r, n, m) => Math.min(m - 1, Math.floor(batchStratum(seed, BATCH_WATER_STREAM, r, n) * m));
  /** What a unit with draws is: a draw of a row, or a realisation, a water drawn at random with its values. */
  const batchDrawWord = (v) => (v && v.random ? 'realisation' : 'draw');

  /*
    A WATER HAS ITS NAME. The column of the table that says which water a row
    is (RtmPqWaters: one called name, sample, well, else the first of words)
    stands beside the row's number wherever a water is spoken of: in the
    rows' table, under the pointer in every chart, over PHREEQC's output for
    one water, in what PHREEQC warned of, in the report and in the files.
    Named by has another column in its place, or the row's number alone.
  */
  const namesFound = new WeakMap();
  /** How the waters of a table are named, found once for each: the column, -1 for none, and the columns it could be. */
  function batchNaming(t) {
    if (!t) return { k: -1, could: [] };
    let found = namesFound.get(t);
    if (!found) namesFound.set(t, found = { could: RtmPqWaters.candidates(t.columns, t.rows), chosen: null, k: -1 });
    const chosen = pq.batch.named || '';
    if (found.chosen !== chosen) Object.assign(found, { chosen, k: RtmPqWaters.columnOf(t.columns, t.rows, chosen) });
    return found;
  }
  /** A water of a batch by name, always with its row: "Hill 2, row 2"; "row 2" where the table has no names. */
  const batchRowName = (v, row) => {
    const t = v && v.source;
    const name = t ? RtmPqWaters.nameOf(t.columns, batchNaming(t).k, t.rows[row]) : '';
    return `${name ? `${name}, ` : ''}row ${row + 1}`;
  };
  /** A unit by name: row 5; Hill 2, row 5; row 5, draw 3; realisation 3, row 5. */
  const batchUnitName = (v, row, draw) => (draw === null || draw === undefined ? batchRowName(v, row)
    : v && v.random ? `realisation ${draw + 1}, ${batchRowName(v, row)}` : `${batchRowName(v, row)}, draw ${draw + 1}`);
  /** The same for a chart's hover, which reads marks of HTML in it, and knows no &quot;. */
  const batchHoverName = (...of) => esc(batchUnitName(...of)).replace(/&quot;/g, '"');
  /**
    The column whose lowest a batch with solids keeps, and whose spread is drawn: the one chosen, else the first total of
    an element, else the first in mol/kgw; else, of a batch without solids, the first saturation index of a mineral; else
    the last.
  */
  function batchLowestColumn(v) {
    // Solids for each element: one of their totals, the first unless another is chosen.
    if (v.groups) return v.groups.some((g) => g.col === pq.batch.lowest) ? pq.batch.lowest : v.groups[0].col;
    if (v.head.includes(pq.batch.lowest)) return pq.batch.lowest;
    return v.head.find((h) => /^[A-Z][a-z]?(\([+-]?\d+\))?\(mol\/kgw\)$/.test(h)) || v.head.find((h) => /\(mol\/kgw\)$/.test(h))
      || (!v.solids && v.head.find((h) => /^si_/i.test(h) && !/\(g\)$/.test(h))) || v.head[v.head.length - 1] || '';
  }

  /**
    A field given its value, but for one that is being typed in: what stands there is not read yet, and a batch that ends
    meanwhile draws all of this again. `fieldHad` is what each field had when the page last wrote it or read it.
  */
  const fieldHad = new Map();
  function putField(id, value) {
    const f = $(id);
    if (f === document.activeElement && fieldHad.has(id) && f.value !== fieldHad.get(id)) return;
    if (f.value !== value) f.value = value;
    fieldHad.set(id, value);
  }
  /** What a field holds, as it is read. */
  function takeField(id) {
    const { value } = $(id);
    fieldHad.set(id, value);
    return value;
  }
  function pqBatchRender() {
    const t = pq.batchTable;
    putField('rtmPqBatchText', pq.batch.text);
    putField('rtmPqBatchRows', pq.batch.rows);
    putField('rtmPqBatchSolids', pq.batch.solids);
    putField('rtmPqBatchUncertain', pq.batch.uncertain);
    putField('rtmPqBatchDraws', pq.batch.draws);
    putField('rtmPqBatchSeed', pq.batch.seed);
    const random = pq.batch.waters === 'random';
    $('rtmPqBatchWaters').value = random ? 'random' : 'each';
    putField('rtmPqBatchRealisations', pq.batch.realisations);
    $('rtmPqBatchRealisationsWrap').hidden = !random;
    // How many draws mean something only once there is something to draw and the waters are each run in turn; the seed
    // once anything is drawn, values or waters.
    $('rtmPqBatchDrawsWrap').hidden = !pq.batch.uncertain.trim() && !random;
    $('rtmPqBatchDrawsLabel').hidden = random;
    const shown = 6;
    const sg = batchSolidGroups(pq.batch.solids);
    const solids = typeof sg === 'string' ? [] : sg.solids;
    const uncertain = batchUncertain(pq.batch.uncertain);
    const draws = !random && Array.isArray(uncertain) && uncertain.length ? batchWhole(pq.batch.draws, 1, 10) : null;
    const asked = t && (solids.length || draws || random) ? batchRowsAsked(pq.batch.rows, t.rows.length) : null;
    // As many realisations as rows unless said: every water once.
    $('rtmPqBatchRealisations').placeholder = Array.isArray(asked) ? String(asked.length) : 'as many as rows';
    const s = (n) => (n === 1 ? '' : 's');
    let runs = '';
    if (Array.isArray(asked) && asked.length) {
      const rows = `${asked.length.toLocaleString('en')} row${s(asked.length)} to run`;
      const k = solids.length;
      if (random) {
        const n = batchWhole(pq.batch.realisations, 1, asked.length);
        if (n !== null && n <= PQ_BATCH_REALISATIONS) {
          runs = ` ${n.toLocaleString('en')} realisation${s(n)}, each a water drawn at random from ${asked.length.toLocaleString('en')} row${s(asked.length)}`
            + `${k ? `, each with ${k} solid${s(k)}` : ''}: ${(n * (k || 1)).toLocaleString('en')} runs.`;
        }
      } else if (draws) {
        runs = ` ${rows}, ${draws} draws each${k ? `, each draw with ${k} solid${s(k)}` : ''}: ${(asked.length * draws * (k || 1)).toLocaleString('en')} runs.`;
      } else runs = ` ${rows}, each with ${k} solid${s(k)}: ${(asked.length * k).toLocaleString('en')} runs.`;
    }
    const rb = pq.batchRebuilt;
    const onRebuilt = !!(rb && t === rb.rebuilt);
    redraw($('rtmPqBatchTable'), !t
      ? 'No table yet: CSV, or a sheet of an Excel workbook, a water a row and the columns\' names in the first. '
        + '<button type="button" class="rtm-more" data-on-click="rtm:batchExample">Take an example</button>'
      : esc(`${t.name}${t.sheet ? `, sheet ${t.sheet}` : ''}: ${t.rows.length.toLocaleString('en')} row${s(t.rows.length)}; `
        + `columns ${t.columns.slice(0, shown).join(', ')}${t.columns.length > shown ? ` and ${t.columns.length - shown} more` : ''}.${runs}`)
        + (onRebuilt ? ` Rebuilt from ${rb.refs.length} reference waters. <button type="button" class="rtm-more" data-on-click="rtm:mixUse" `
          + 'data-use="original">Use the table as opened</button>'
          : rb ? ' <button type="button" class="rtm-more" data-on-click="rtm:mixUse" data-use="rebuilt">Use the rebuilt waters</button>' : ''));
    $('rtmPqBatchSheetWrap').hidden = !(t && t.sheets && t.sheets.length > 1);
    if (t && t.sheets) {
      $('rtmPqBatchSheet').innerHTML = t.sheets.map((nm) => `<option value="${esc(nm)}"${nm === t.sheet ? ' selected' : ''}>${esc(nm)}</option>`).join('');
    }
    batchGo();
    pqSfMenuRender();
    pqBatchDraw();
    mixRender();
    pqLookSoon('batch', 0);
    ui.batchChanged();
  }
  /** What the button that runs the batch does next: while it runs, what a press on it does to it. */
  function batchGo() {
    const go = $('rtmPqBatchGo');
    redraw(go, [pq.batchRunning ? (pq.rows ? pq.rows.stop : 'Stop') : pq.batch.waters === 'random' ? 'Run the realisations'
      : pq.batch.rows.trim() ? 'Run the rows asked for' : 'Run every row']);
    go.disabled = pq.busy && !pq.batchRunning;
  }
  /** The button of rows that are going through PHREEQC, pressed: the second click of a double one is no Stop. */
  function rowsPress(ev) {
    if (pq.rows && !(ev && ev.detail > 1)) pq.rows.press();
  }

  /** What a batch is run by, beside the table and the database: the input, and the settings over it. */
  const BATCH_GIVEN = ['text', 'rows', 'waters', 'realisations', 'solids', 'uncertain', 'draws', 'seed'];
  const batchGiven = () => Object.fromEntries(BATCH_GIVEN.map((k) => [k, pq.batch[k]]));
  /**
    A batch of an earlier visit, or the table that was open, in its place again: `read` gives the two, { table, result }.
    What stands in the input's box stays, as the later of the two where the batch had another, and the batch's own is then
    behind the box's button; an empty box gets it. Answers how that is: 'same', 'other', or null where a table was chosen
    while it was read, which is the later choice.
  */
  async function pqBatchBring(read) {
    const mine = ++tablesChosen;
    const { table, result } = await read();
    if (mine !== tablesChosen) return null;
    pq.batchTable = table;
    pq.batchResult = result;
    pq.batchRebuilt = null;
    pq.batchLook = null;
    mixReport(null);
    const own = result && result.settings;
    const empty = !pq.batch.text.trim();
    let how = 'same';
    if (own && empty) pq.batch = { ...pq.batch, ...own };
    else if (own && BATCH_GIVEN.some((k) => own[k] !== pq.batch[k])) { how = 'other'; pqHoldOther('batch', own); }
    else if (empty && table && table.columns.length) startBatch(table.columns);
    pqSave();
    pqBatchRender();
    infoRefresh();
    return how;
  }

  async function pqBatchRun(ev) {
    if (pq.batchRunning) { rowsPress(ev); return; }
    if (pq.busy) return;
    const t = pq.batchTable;
    const text = pq.batch.text;
    const settings = batchGiven();
    const fail = (msg) => setStatus(msg, 'error');
    if (!t) { fail('Open a table of waters first: CSV, or an Excel workbook.'); return; }
    if (!text.trim()) { fail('Write the PHREEQC input to run for each row, {name} for its value in the column of that name.'); return; }
    const user = batchOutputOf(text);
    if (user === null) { fail('The input has no SELECTED_OUTPUT: say there what to keep of each row\'s run, -totals, -pH and the like, or a USER_PUNCH.'); return; }
    const names = batchNames(text);
    const sg = batchSolidGroups(pq.batch.solids);
    if (typeof sg === 'string') { fail(`Solids: ${sg}.`); return; }
    const { solids, groups } = sg;
    const uncertain = batchUncertain(pq.batch.uncertain);
    if (typeof uncertain === 'string') { fail(`Uncertain: ${uncertain}.`); return; }
    const drawn = uncertain.map((u) => u.name);
    if (solids.length && !names.includes('solid')) {
      fail('Solids are listed, but the input has no {solid}: write it where each solid goes, as {solid} 0 10 under EQUILIBRIUM_PHASES.');
      return;
    }
    if (!solids.length && names.includes('solid') && !t.columns.includes('solid') && !drawn.includes('solid')) {
      fail('The input asks for {solid}: list under Solids the solids to try, each in turn.');
      return;
    }
    // Waters drawn at random: realisations, each a water and its values drawn (draws is then how many); else each row
    // asked for in turn, Draws times where values are drawn.
    const random = pq.batch.waters === 'random';
    let draws = !random && uncertain.length ? batchWhole(pq.batch.draws, 1, 10) : null;
    if (!random && uncertain.length && draws === null) { fail('Draws: a whole number from 1, as 10.'); return; }
    const seed = random || uncertain.length ? batchWhole(pq.batch.seed, 0, 1) : null;
    if ((random || uncertain.length) && seed === null) { fail('Seed: a whole number from 0, as 1.'); return; }
    for (const u of uncertain) {
      if (u.name === 'solid' && solids.length) { fail('Uncertain: solid is the name of the solid tried; name the value drawn otherwise.'); return; }
      if (t.columns.includes(u.name)) { fail(`Uncertain: ${u.name} is a column of the table too; name the value drawn otherwise.`); return; }
      if (!names.includes(u.name)) { fail(`The input has no {${u.name}}: write it where the value drawn goes, in a log_k or after -add_logk.`); return; }
    }
    const unknown = names.filter((n) => !(solids.length && n === 'solid') && !drawn.includes(n) && !t.columns.includes(n));
    if (unknown.length) {
      fail(`The input asks for ${unknown.map((n) => `{${n}}`).join(', ')}, but the table has no column so named; its columns: ${t.columns.join(', ')}.`);
      return;
    }
    const asked = batchRowsAsked(pq.batch.rows, t.rows.length);
    if (typeof asked === 'string') { fail(`Rows: ${asked}.`); return; }
    if (!asked.length) { fail('The table has no rows to run.'); return; }
    if (random) {
      draws = batchWhole(pq.batch.realisations, 1, asked.length);
      if (draws === null || draws > PQ_BATCH_REALISATIONS) {
        fail(`Realisations: a whole number from 1 to ${PQ_BATCH_REALISATIONS.toLocaleString('en')}; as many as the rows asked for, ${asked.length.toLocaleString('en')}, unless said.`);
        return;
      }
    }
    // A unit is a water under one draw, a row where nothing is drawn; it runs once for each solid, {solid} the solid,
    // its values drawn once for all of them. The values drawn and the solid are columns more; run i is of unit i / each.
    const each = solids.length ? solids : [null];
    const columns = [...t.columns, ...drawn, ...(solids.length ? ['solid'] : [])];
    const units = [];
    if (random) for (let r = 0; r < draws; r++) units.push({ row: asked[batchWaterOf(seed, r, draws, asked.length)], draw: r });
    else for (const row of asked) for (let d = 0; d < (draws || 1); d++) units.push({ row, draw: draws ? d : null });
    const valuesOf = (un) => {
      if (random) return uncertain.map((u, k) => batchDrawAt(u, batchStratum(seed, k, un.draw, draws)));
      if (!draws) return null;
      const rand = batchRandom(seed, un.row, un.draw);
      return uncertain.map((u) => batchDrawOne(u, rand));
    };
    const jobAt = (i) => {
      const un = units[Math.floor(i / each.length)];
      if (un.drawn === undefined) un.drawn = valuesOf(un);
      return { ...un, solid: each[i % each.length] };
    };
    const rowsOf = (from, to) => Array.from({ length: to - from }, (_, i) => {
      const j = jobAt(from + i);
      return [...t.rows[j.row], ...(j.drawn ? j.drawn.map(String) : []), ...(j.solid === null ? [] : [j.solid])];
    });
    const total = units.length * each.length;
    const several = solids.length || draws;
    const doing = (n) => `${several ? `Running ${n.toLocaleString('en')} of ${total.toLocaleString('en')} runs`
      : `Running row ${n.toLocaleString('en')} of ${total.toLocaleString('en')}`} through PHREEQC`;
    const rowsSpec = pq.batch.rows;
    const slips = pqLook('batch').length;
    const known = pqKnown();
    pq.batchRunning = true;
    statsAgain();
    pqBusy(true, several ? `Running ${total.toLocaleString('en')} runs through PHREEQC…`
      : `Running ${asked.length.toLocaleString('en')} row${asked.length === 1 ? '' : 's'} through PHREEQC…`);
    pqBatchRender();
    const started = Date.now();
    try {
      const got = await pqThrough({ template: text, columns, user, total, each: each.length, rows: rowsOf, doing, button: batchGo });
      const { head, version, database, sum, stopped, together } = got;
      if (!got.finished) {
        setStatus(`Stopped before a row was finished${pq.batchResult ? ': what is shown is the batch before' : ''}.`);
        return;
      }
      const runs = [];
      got.rows.forEach((values, i) => {
        if (values === undefined) return;
        runs.push({ ...jobAt(i), values, said: values ? null : (got.said.get(i) || 'refused'), ...(got.lost.has(i) ? { lost: true } : {}) });
      });
      const seconds = (Date.now() - started) / 1000;
      pq.batchResult = { head, runs, names, table: t.name, sheet: t.sheet || null, asked: asked.length,
        solids: solids.length ? solids : null, groups, uncertain: draws ? uncertain : null, draws, seed, stopped, seconds, version, database, sum, text,
        source: t, rowsSpec, random, settings, at: Date.now(), lacks: RtmPqCheck.lacks(got.warned),
        // What PHREEQC warned of, the first run of each by its row in the table.
        told: RtmPqCheck.told(got.warned.map((w) => ({ ...w, first: jobAt(w.first).row })), known) };
      pq.batchLook = null;
      const bad = batchBadWords(batchBad(pq.batchResult), several ? 'run' : '', ' by PHREEQC, each with what it said');
      const done = new Set(runs.map((r) => r.row)).size;
      const realised = random ? new Set(runs.map((r) => r.draw)).size : 0;
      const per = [!random && draws ? `${draws} draws each` : '',
        solids.length ? `each ${random ? '' : draws ? 'draw ' : ''}with ${solids.length} solid${solids.length === 1 ? '' : 's'}`
          + `${groups ? ` for ${listOf(groups.map((g) => g.el))}` : ''}` : ''].filter(Boolean);
      // An element whose total the selected output does not give has no lowest: said, with what to add.
      const missing = groups && runs.length ? groups.filter((g) => !head.includes(g.col)) : [];
      const warned = pq.batchResult.told.list.length;
      // PHREEQC broke down on every one of them: no version of it did them, and they went through nothing.
      if (runs.length && runs.every((r) => r.lost)) {
        setStatus(`None of the ${howMany(runs.length, 'run')} could be made: ${runs[0].said.replace(' on it twice', ' on each of them twice')}. Load the page again, and try with fewer rows.`, 'error');
        return;
      }
      const what = random
        ? `${realised.toLocaleString('en')} of ${draws.toLocaleString('en')} realisation${draws === 1 ? '' : 's'}, each a water drawn at random from `
          + `${asked.length.toLocaleString('en')} row${asked.length === 1 ? '' : 's'} (${done.toLocaleString('en')} drawn)`
        : `${done.toLocaleString('en')} of ${asked.length.toLocaleString('en')} row${asked.length === 1 ? '' : 's'}`;
      setStatus(`${stopped && !got.why ? 'Stopped: ' : ''}${what}`
        + `${per.map((x) => `, ${x}`).join('')}${per.length || random ? ',' : ''} run through PHREEQC `
        + `${version} with ${database}${together ? `${together},` : ''} in ${seconds.toFixed(1)} s${bad}`
        + `${missing.length ? `; the selected output has no ${listOf(missing.map((g) => g.col))}: add ${listOf(missing.map((g) => g.el))} to its -totals` : ''}.`
        + `${warned ? ` PHREEQC warned of ${howMany(warned, 'thing')}, said above the table.`
          : slips ? ` The input has ${howMany(slips, 'thing')} to look at, listed under it.` : ''}`
        + `${got.why ? ` The rest could not be run: ${got.why}.` : ''}`,
      bad || stopped || missing.length || warned || slips ? 'warn' : 'ok');
    } catch (e) {
      setStatus(`The batch could not be run: ${e.message}`, 'error');
    } finally {
      pq.batchRunning = false;
      setProgress(null);
      pqBusy(false);
      pqBatchRender();
    }
  }

  /*
    THE WATERS REBUILT FROM REFERENCE WATERS (rtm-mix.js, loaded the first time the panel is opened). Each row of the
    batch's table, as opened, a mixture of the reference waters: its shares fitted in the page, the mixture made in
    PHREEQC on the batch's lanes and brought to the phases asked for, and the table the batch runs on then the
    rebuilt waters, the table as opened a click away. The reference waters, what the shares are fitted on, the phases
    and the temperature are kept; the rebuilt table is the visit's.
  */
  const MIX_SRC = 'rtm/js/rtm-mix.js?v=20261115a';
  async function mixReady() {
    return loadPart(MIX_SRC, 'what rebuilds waters from reference waters', () => self.RtmMix);
  }
  /** The reference waters as written: CSV or tab-separated, as the batch reads a table. */
  function mixReferenceTable(text) {
    const rows = batchCsvRows(text).filter((r) => r.some((v) => String(v).trim() !== ''));
    return rows.length ? [rows[0], rows.slice(1)] : [[], []];
  }
  /** Whether the batch is on the waters rebuilt last. */
  const mixOnRebuilt = () => !!pq.batchRebuilt && pq.batchTable === pq.batchRebuilt.rebuilt;
  /** The table the waters are rebuilt from: the batch's, and where that is the rebuilt waters the one they were rebuilt from. */
  const mixSource = () => (mixOnRebuilt() ? pq.batchRebuilt.original : pq.batchTable);

  function mixRender() {
    const panel = $('rtmMix');
    if (!panel) return;
    panel.hidden = !pq.mixOpen;
    // Open from an earlier visit: what rebuilds waters loaded, and the panel drawn again then.
    if (pq.mixOpen && !self.RtmMix && !pq.mixLoading) {
      pq.mixLoading = mixReady().then(() => mixRender(), () => { /* said when it is used */ });
    }
    $('rtmMixOpener').setAttribute('aria-expanded', String(pq.mixOpen));
    putField('rtmMixRefs', pq.mix.refs);
    putField('rtmMixFit', pq.mix.fit);
    putField('rtmMixPhases', pq.mix.phases);
    putField('rtmMixTemp', pq.mix.temp);
    // What the shares are fitted on unless said: what both tables have, worked out once the reference waters read.
    const X = self.RtmMix;
    const t = mixSource();
    let fitDefault = 'Cl, Na, Ca, SO4, HCO3 0.3';
    if (X && t && pq.mix.refs.trim()) {
      const ref = X.readReference(...mixReferenceTable(pq.mix.refs));
      if (!ref.error) fitDefault = X.defaultFit(t.columns, ref.labels) || fitDefault;
    }
    $('rtmMixFit').placeholder = fitDefault;
    $('rtmMixDb').textContent = `With the batch's database, ${pqDatabaseLabel()}; the batch's table ${t ? `${t.name}${t.sheet ? `, sheet ${t.sheet}` : ''}, `
      + `${t.rows.length.toLocaleString('en')} row${t.rows.length === 1 ? '' : 's'}` : 'not yet opened'}.`;
    mixGo();
  }
  /** What the button that rebuilds the waters does next. */
  function mixGo() {
    const go = $('rtmMixGo');
    redraw(go, [pq.mixRunning ? (pq.rows ? pq.rows.stop : 'Stop') : 'Rebuild the waters']);
    go.disabled = pq.busy && !pq.mixRunning;
  }
  /** The database the batch runs with, as its select names it. */
  function pqDatabaseLabel() {
    const sel = $('rtmPqBatchDb');
    const opt = sel && sel.selectedOptions && sel.selectedOptions[0];
    return opt ? opt.textContent : 'phreeqc.dat';
  }
  async function mixPanel() {
    pq.mixOpen = !pq.mixOpen;
    pqSave();
    if (pq.mixOpen) { try { await mixReady(); } catch (e) { setStatus(asSentence(e.message), 'error'); } }
    mixRender();
    if (pq.mixOpen) $('rtmMixRefs').focus();
  }
  function mixSettings() {
    pq.mix.refs = takeField('rtmMixRefs');
    pq.mix.fit = takeField('rtmMixFit').trim();
    pq.mix.phases = takeField('rtmMixPhases').trim();
    pq.mix.temp = takeField('rtmMixTemp').trim();
    pqSave();
    mixRender();
  }
  async function mixFileChosen(ev) {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const got = await readTable(file);
      const rows = got.book ? batchSheetRows(got.book, got.book.SheetNames[0]) : got.rows;
      // As text in the box, a row a line, tab between: to read, and to change.
      pq.mix.refs = rows.filter((r) => r.some((v) => v !== null && String(v).trim() !== ''))
        .map((r) => r.map((v) => (v === null || v === undefined ? '' : String(v).trim())).join('\t')).join('\n');
      pqSave();
      mixRender();
      setStatus(`${file.name}: the reference waters, in the panel to read and change.${got.older ? ` ${RtmFiles.olderSaid([file.name])}` : ''}`, 'ok');
    } catch (e) {
      setStatus(e.message, 'error');
    }
  }
  /** The example: three made-up reference waters, and twelve waters mixed from them as the batch's table. */
  async function mixExample() {
    let X;
    try { X = await mixReady(); } catch (e) { setStatus(asSentence(e.message), 'error'); return; }
    pq.mix.refs = X.EXAMPLE_REFERENCE;
    pq.mix.fit = '';
    pq.mix.phases = 'Calcite';
    pq.mix.temp = '25';
    const ex = X.exampleTable();
    tablesChosen++;
    pq.batchTable = { name: 'twelve made-up waters', columns: ex.columns, rows: ex.rows };
    pq.batchRebuilt = null;
    pq.batchResult = null;
    if (!pq.batch.text.trim()) startBatch(ex.columns);
    pqSave();
    pqBatchRender();
    mixRender();
    setStatus('An example: three made-up reference waters, and twelve waters mixed from them as the batch\'s table. '
      + 'Rebuild the waters, and the shares come back.', 'ok');
  }

  async function mixRun(ev) {
    if (pq.mixRunning) { rowsPress(ev); return; }
    if (pq.busy) return;
    let X;
    try { X = await mixReady(); } catch (e) { setStatus(asSentence(e.message), 'error'); return; }
    if (pq.busy) return;
    const t = mixSource();
    // What the batch was on as they were asked for: another table chosen while they are made stays the batch's.
    const was = pq.batchTable;
    const before = pq.batchRebuilt;
    const fail = (msg) => { setStatus(msg, 'error'); mixReport(null); };
    if (!t) { fail('Open a table of waters first, on the batch\'s line below: CSV, or an Excel workbook, a water a row.'); return; }
    if (!pq.mix.refs.trim()) { fail('Give the reference waters: a row each, its name, pH, pe and temp, then what it has in mol/kgw, as PHREEQC names it.'); return; }
    const ref = X.readReference(...mixReferenceTable(pq.mix.refs));
    if (ref.error) { fail(`The reference waters: ${ref.error}.`); return; }
    const spec = pq.mix.fit || X.defaultFit(t.columns, ref.labels);
    const fit = X.readFit(spec, t.columns, ref.labels);
    if (fit.error) { fail(`Fit the shares on: ${fit.error}.`); return; }
    const ph = X.readPhases(pq.mix.phases);
    if (ph.error) { fail(`Then bring each mixture to: ${ph.error}.`); return; }
    const temp = pq.mix.temp === '' ? null : Number(pq.mix.temp);
    if (temp !== null && !Number.isFinite(temp)) { fail('at: a temperature in °C, as 25, or nothing for the mixture\'s own.'); return; }
    const fits = X.fitAll(ref.waters, fit.terms, t.columns, t.rows);
    const tm = X.template(ref.waters, ref.labels, { phases: ph.phases, temp });
    const ok = fits.map((f, k) => (f ? k : -1)).filter((k) => k >= 0);
    if (!ok.length) { fail(`No row has anything of ${fit.terms.map((x) => x.name).join(', ')} to fit its shares on.`); return; }
    const columns = [...t.columns, ...tm.shareColumns];
    const rows = ok.map((k) => [...t.rows[k], ...fits[k].f.map(String)]);
    pq.mixRunning = true;
    pqBusy(true, `Rebuilding ${rows.length.toLocaleString('en')} waters through PHREEQC…`);
    mixRender();
    const started = Date.now();
    try {
      const run = await pqThrough({ template: tm.text, columns, user: 1, total: rows.length, rows: (from, to) => rows.slice(from, to),
        doing: (n) => `Rebuilding water ${n.toLocaleString('en')} of ${rows.length.toLocaleString('en')} through PHREEQC`, button: mixGo });
      if (!run.rows.some(Boolean) && run.stopped) {
        setStatus('Stopped before a water was rebuilt: the batch\'s table is as it was.');
        return;
      }
      const full = { head: run.head, rows: t.rows.map(() => null) };
      ok.forEach((k, j) => { full.rows[k] = run.rows[j] || null; });
      const out = X.rebuiltTable(t, ref.waters, ref.labels, fits, tm, full, ph.phases);
      const rebuilt = { name: `${t.name}${t.sheet ? `, sheet ${t.sheet}` : ''}, rebuilt`, columns: out.columns,
        rows: out.rows.map((r) => r.map((v) => (v === null || v === undefined ? '' : v))) };
      const refused = [...run.said].filter(([j]) => !run.lost.has(j)).sort((a, b) => a[0] - b[0]).map(([j, said]) => [ok[j], said]);
      pq.batchRebuilt = { original: t, rebuilt, refs: ref.waters.map((w) => w.name), terms: fit.terms, spec, phases: ph.phases, temp,
        database: run.database, sum: run.sum, version: run.version, seconds: (Date.now() - started) / 1000, refused, lost: run.lost.size,
        unfit: t.rows.length - ok.length, made: full.rows.filter(Boolean).length, stopped: run.stopped, why: run.why, fits, out, unread: ref.unread };
      const stays = pq.batchTable !== was && !(before && pq.batchTable === before.rebuilt);
      if (!stays) {
        pq.batchTable = rebuilt;
        pq.batchResult = null;
      }
      const b = pq.batchRebuilt;
      setStatus(`${run.stopped && !run.why ? 'Stopped: ' : ''}${b.made.toLocaleString('en')} of ${t.rows.length.toLocaleString('en')} `
        + `water${t.rows.length === 1 ? '' : 's'} rebuilt from ${ref.waters.length} reference waters through PHREEQC ${run.version} with `
        + `${run.database}${run.together} in ${b.seconds.toFixed(1)} s${batchBadWords([refused.length, b.lost], '', ' by PHREEQC')}`
        + `${b.unfit ? `; ${b.unfit.toLocaleString('en')} with nothing to fit on` : ''}.${run.why ? ` The rest could not be rebuilt: ${run.why}.` : ''} ${stays
          ? `The batch stays on ${batchTableName(pq.batchTable)}, as you chose it meanwhile: “Use the rebuilt waters” puts it on them.`
          : 'The batch now runs on the rebuilt waters.'}`,
      refused.length || b.lost || b.unfit || run.stopped ? 'warn' : 'ok');
    } catch (e) {
      fail(`The waters could not be rebuilt: ${e.message}`);
    } finally {
      pq.mixRunning = false;
      setProgress(null);
      pqBusy(false);
      pqBatchRender();
      mixRender();
      mixReport(pq.batchRebuilt);
    }
  }

  /** What the rebuild did and how near its waters are the table's: under the panel. */
  function mixReport(b) {
    const box = $('rtmMixReport');
    if (!box) return;
    if (!b) { box.hidden = true; box.innerHTML = ''; return; }
    const X = self.RtmMix;
    const t = b.original;
    const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };
    const spread = (a, f) => `${f(q(a, 0.5))} (${f(q(a, 0.05))} to ${f(q(a, 0.95))})`;
    const d3 = (x) => {
      if (!Number.isFinite(x)) return '—';
      const r = Math.round(x * 1000) / 1000;
      return r === 0 ? '0.000' : `${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(3)}`;
    };
    const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : '—');
    const out = [];
    out.push(`<p>${b.made.toLocaleString('en')} of ${t.rows.length.toLocaleString('en')} rebuilt from ${b.refs.map((n) => `<strong>${esc(n)}</strong>`).join(', ')}: `
      + `each a mixture of them, its shares fitted on ${esc(b.terms.map((x) => (x.weight === 1 ? x.name : `${x.name} ${x.weight}`)).join(', '))}, `
      + `then ${b.phases.length ? esc(b.phases.map((p) => (p.si ? `${p.name} at SI ${p.si}` : p.name)).join(', ')) : 'nothing more'}`
      + `${b.temp !== null ? ` at ${b.temp} °C` : ''}; PHREEQC ${esc(b.version)}, ${esc(batchDatabaseSaid(b))}, ${b.seconds.toFixed(1)} s${b.stopped ? ', stopped before every water was made' : ''}.`
      + `${b.unread.length ? ` Not read of the reference waters: ${esc(b.unread.join(', '))}.` : ''}</p>`);
    const fits = b.fits.filter(Boolean);
    out.push(`<p>How well each water is a mixture of them: the misfit, the root mean square of log10 of the mixture over the water on what it is `
      + `fitted on, ${spread(fits.map((x) => x.misfit), (x) => x.toFixed(3))}, the median and the 5th and 95th percentiles. `
      + `The shares: ${b.refs.map((n, i) => `${esc(n)} ${spread(fits.map((x) => x.f[i]), f2)}`).join('; ')}.</p>`);
    // The rebuilt water against the table's own, on what was fitted on and the pH, where the table has it.
    const cols = b.rebuilt.columns;
    const near = [];
    for (const term of b.terms) {
      const iT = t.columns.indexOf(term.column);
      const lb = term.label;
      const name = /^S(\(\+?6\))?$/.test(lb) ? '[SO4-2]tot (m)' : /^C(\(\+?4\))?$/.test(lb) ? '[C]tot (m)' : `[${X ? lb.replace(/\(.*\)$/, '') : lb}]tot (m)`;
      const iR = cols.indexOf(name);
      if (iT < 0 || iR < 0) continue;
      const d = t.rows.map((r, k) => Math.log10(Number(b.rebuilt.rows[k][iR]) / Number(r[iT]))).filter(Number.isFinite);
      if (d.length) near.push(`${esc(term.name)} ${spread(d, d3)}`);
    }
    const iPH = t.columns.findIndex((c) => /^ph$/i.test(String(c).trim()));
    if (iPH >= 0) {
      const iR = cols.indexOf('pH');
      const d = t.rows.map((r, k) => Number(b.rebuilt.rows[k][iR]) - Number(r[iPH])).filter(Number.isFinite);
      if (d.length) near.push(`the pH, rebuilt less the table's, ${spread(d, d3)}`);
    }
    if (near.length) out.push(`<p>Against the table's own, log10 of the rebuilt over the table's: ${near.join('; ')}.</p>`);
    const iEh = cols.indexOf('Eh (mV)');
    const eh = b.rebuilt.rows.map((r) => Number(r[iEh])).filter((x) => Number.isFinite(x) && x !== 0);
    const mv = (x) => { const r = Math.round(x); return `${r < 0 ? '−' : ''}${Math.abs(r)} mV`; };
    if (eh.length) out.push(`<p>Their own Eh, of the couples the reference waters give: ${spread(eh, mv)}.</p>`);
    if (b.lost) {
      out.push(`<p class="warn">PHREEQC broke down twice on ${b.lost.toLocaleString('en')} of the waters, and ${b.lost === 1 ? 'it is' : 'they are'} not rebuilt.</p>`);
    }
    if (b.refused.length) {
      out.push(`<p class="warn">PHREEQC refused ${b.refused.length.toLocaleString('en')}: ${esc(batchRowName({ source: t }, b.refused[0][0]))} first, `
        + `${esc(b.refused[0][1])}. A constituent PHREEQC does not know is named as the database names it: C(+4) in some, C(4) in others.</p>`);
    }
    const on = mixOnRebuilt();
    out.push(`<p>${on ? 'The batch\'s table is now the rebuilt waters' : `The batch's table is ${esc(batchTableName(pq.batchTable))}. The rebuilt waters have`}`
      + `${on ? ',' : ''} ${cols.length} columns: the table's own, then those the Simple Functions read — `
      + 'pH, Eh (mV), [HCO3-] (m), [Ca]tot (m) and on — the rest of each water, the shares and the misfit. '
      + `<button type="button" class="rtm-more" data-on-click="rtm:mixUse" data-use="${on ? 'original' : 'rebuilt'}">${on
        ? 'Use the table as opened' : 'Use the rebuilt waters'}</button> `
      + '<button type="button" class="rtm-more" data-on-click="rtm:mixSave">Save the rebuilt waters…</button></p>');
    redraw(box, out.join(''));
    box.hidden = false;
  }
  /** The batch on the table as opened, or back on the rebuilt waters. */
  function mixUse(which) {
    const b = pq.batchRebuilt;
    if (!b) return;
    tablesChosen++;
    pq.batchTable = which === 'original' ? b.original : b.rebuilt;
    pq.batchResult = null;
    pqBatchRender();
    mixRender();
    mixReport(b);
    setStatus(which === 'original' ? `The batch runs on ${b.original.name} as opened again.` : 'The batch runs on the rebuilt waters again.', 'ok');
  }
  /** The rebuilt waters as a CSV file, to open again on another visit. */
  async function mixSave() {
    const b = pq.batchRebuilt;
    if (!b) return;
    const name = `${fileName(['rebuilt'], RtmNames.stem(b.original.name))}.csv`;
    saidSaved(await saveBlob(new Blob([`${csvOf({ head: b.rebuilt.columns, rows: b.rebuilt.rows })}\n`], { type: 'text/csv' }), name));
  }

  /**
    What the batch found: a note, and its first units as a table, a unit PHREEQC refused with what it said. With draws,
    each draw's number and the values drawn. With solids, each unit's run lowest in the column chosen and the solid that
    gave it, and above them how each solid fared.
  */
  function pqBatchDraw() {
    const v = pq.batchResult;
    $('rtmPqBatchShow').hidden = !v;
    const box = $('rtmPqBatchOut');
    box.hidden = !v;
    pqBatchAll();
    pqBatchSpread();
    pqBatchSens();
    pqBatchAgainst();
    pqBatchMap();
    pqBatchLookDraw(false);
    pqBatchKeptDraw();
    const warned = v ? pqTold(v.told, { of: v.runs.length, word: v.solids || v.draws ? 'run' : 'row', name: (row) => batchRowName(v, row) }) : '';
    redraw($('rtmPqBatchWarned'), warned);
    $('rtmPqBatchWarned').hidden = !warned;
    if (!v) { box.innerHTML = ''; $('rtmPqBatchNone').hidden = true; return; }
    const num = (x) => (x === null || x === undefined ? '' : typeof x === 'number' ? (x === 0 ? '0' : fit4(x)) : String(x));
    // A value under its heading; a dash where PHREEQC wrote its mark for what is not there.
    const cell = (x, name) => (name !== undefined && RtmPqMarks.isMark(name, x, v.lacks) ? '<td class="rtm-pq-none" aria-label="none">–</td>'
      : `<td${typeof x === 'number' ? ` data-v="${x}"` : ''}>${esc(num(x))}</td>`);
    const cells = (values) => v.head.map((h, k) => cell(values[k], h)).join('');
    const bad = v.runs.filter((r) => !r.values).length;
    const where = `${v.table}${v.sheet ? `, sheet ${v.sheet}` : ''}`;
    // The column chosen: with solids, the one each unit's lowest run is lowest in; the one whose spread is drawn either way.
    const col = batchLowestColumn(v);
    $('rtmPqBatchLowestWrap').hidden = !v.head.length;
    // With solids for each element, every element's lowest is in the table: the choice is only which one's spread is drawn.
    $('rtmPqBatchLowestLabel').textContent = v.solids && !v.groups ? 'Lowest in' : 'Spread of';
    $('rtmPqBatchLowest').innerHTML = (v.groups ? v.groups.map((g) => g.col) : v.head)
      .map((h) => `<option value="${esc(h)}"${h === col ? ' selected' : ''}>${esc(h)}</option>`).join('');
    $('rtmPqBatchRunsItem').hidden = !v.solids;
    for (const el of document.querySelectorAll('[data-batch-csol]')) el.hidden = !v.groups;
    $('rtmPqBatchCsvItem').dataset.hint = v.solids ? `the lowest for each ${v.draws ? batchDrawWord(v) : 'row'}` : `every ${v.draws ? batchDrawWord(v) : 'row'}`;
    const units = batchUnits(v, col);
    // A hundred waters or fewer are looked at one by one, and their rows come before the charts; of more, how they spread.
    const first = units.length <= PQ_BATCH_SHOWN;
    const place = $('rtmPqBatchEach');
    if (first !== !!place.nextElementSibling) place.parentElement.insertBefore(place, first ? $('rtmPqBatchAll') : null);
    const rows = new Set(units.map((u) => u.row)).size;
    // The headings, each a button that puts the rows in order by what is under it: the least first, then the greatest,
    // then as the table has them. `ordered` is asked once every heading is written.
    const under = new Map();
    const heading = (key, label, of, cls = '') => {
      under.set(key, of);
      const by = pq.batchOrder && pq.batchOrder.key === key ? ` aria-sort="${pq.batchOrder.down ? 'descending' : 'ascending'}"` : '';
      return `<th${cls ? ` class="${cls}"` : ''}${by}><button type="button" class="rtm-cell-btn" data-on-click="rtm:pqBatchOrder" data-key="${esc(key)}">${esc(label)}</button></th>`;
    };
    const inOrder = () => !!(pq.batchOrder && under.has(pq.batchOrder.key));
    const ordered = () => (inOrder() ? RtmPqWaters.inOrder(units, under.get(pq.batchOrder.key), pq.batchOrder.down) : units).slice(0, PQ_BATCH_SHOWN);
    // What each row begins with, whatever was run: its number, its name where the table has one, the draw and what was
    // drawn. What says which water it is stays in sight as the table is moved sideways, and is a button to its output.
    const t = v.source;
    const { k: named, could } = batchNaming(t);
    const which = (text) => `<button type="button" class="rtm-cell-btn" aria-describedby="rtmPqBatchLookHint">${esc(text)}</button>`;
    const leadHead = [heading('row', 'row', (u) => u.row, named < 0 ? 'rtm-pq-batch-who' : ''),
      ...(named >= 0 ? [heading('name', t.columns[named], (u) => t.rows[u.row][named], 'rtm-pq-batch-who')] : []),
      ...(v.draws ? [heading('draw', batchDrawWord(v), (u) => u.draw), ...v.uncertain.map((d, i) => heading(`drawn:${d.name}`, d.name, (u) => u.drawn[i]))] : []),
    ].join('');
    const leadCells = (u) => {
      const name = named < 0 ? '' : String(t.rows[u.row][named]);
      return (named < 0 ? `<td class="rtm-pq-batch-who">${which(u.row + 1)}</td>`
        : `<td>${name ? u.row + 1 : which(u.row + 1)}</td><td class="rtm-pq-batch-who">${name ? which(name) : ''}</td>`)
        + (v.draws ? `<td>${u.draw + 1}</td>${u.drawn.map((x) => cell(x)).join('')}` : '');
    };
    const outHead = (h, cls = '') => heading(`out:${h}`, h, (u) => batchValue(v, u.best, v.head.indexOf(h)), cls);
    const refusedHead = () => heading('refused', 'refused', (u) => u.refused.length || null);
    $('rtmPqBatchNamedWrap').hidden = !could.length && !(pq.batch.named && named >= 0);
    if (t) {
      $('rtmPqBatchNamed').innerHTML = `<option value="${RtmPqWaters.NONE}">the row's number</option>`
        + t.columns.map((c, k) => `<option value="${esc(c)}"${k === named ? ' selected' : ''}>${esc(c)}</option>`).join('');
    }
    const shown = units.length > PQ_BATCH_SHOWN;
    const firstOnes = `the first ${PQ_BATCH_SHOWN}${shown && pq.batchOrder ? ' in this order' : ''}`;
    const forEls = v.groups ? ` for ${listOf(v.groups.map((g) => g.el))}` : '';
    if (!v.solids && !v.draws) {
      const n = units.length;
      $('rtmPqBatchNote').textContent = `${howMany(n, 'row')} of ${where}${v.stopped ? `, stopped after ${n.toLocaleString('en')} of ${v.asked.toLocaleString('en')}` : ''}; `
        + `${howMany(v.head.length, 'column')} of selected output${batchBadWords(batchBad(v))}`
        + `${shown ? `; ${firstOnes} shown, Export has every row` : ''}.`;
    } else if (!v.draws) {
      $('rtmPqBatchNote').textContent = `${howMany(rows, 'row')} of ${where}, each with ${howMany(v.solids.length, 'solid')}${forEls}: ${howMany(v.runs.length, 'run')}`
        + `${v.stopped ? `, stopped after ${rows.toLocaleString('en')} of ${v.asked.toLocaleString('en')} rows` : ''}${batchBadWords(batchBad(v), 'run')}`
        + `${shown ? `; ${firstOnes} shown, Export has every row and run` : ''}.`;
    } else if (v.random) {
      const realised = units.length;
      $('rtmPqBatchNote').textContent = `${howMany(realised, 'realisation')}, each a water drawn at random from ${howMany(v.asked, 'row')} of ${where}`
        + ` (${rows.toLocaleString('en')} drawn)${v.solids ? `, each with ${howMany(v.solids.length, 'solid')}${forEls}` : ''}: ${howMany(v.runs.length, 'run')}, seed ${v.seed}`
        + `${v.stopped ? `, stopped after ${realised.toLocaleString('en')} of ${v.draws.toLocaleString('en')}` : ''}${batchBadWords(batchBad(v), 'run')}`
        + `${shown ? `; ${firstOnes} shown, Export has every one${v.solids ? ' and every run' : ''}` : ''}.`;
    } else {
      $('rtmPqBatchNote').textContent = `${howMany(rows, 'row')} of ${where}, ${v.draws} draws each`
        + `${v.solids ? `, each draw with ${howMany(v.solids.length, 'solid')}${forEls}` : ''}: ${howMany(v.runs.length, 'run')}, seed ${v.seed}`
        + `${v.stopped ? `, stopped after ${rows.toLocaleString('en')} of ${v.asked.toLocaleString('en')} rows` : ''}${batchBadWords(batchBad(v), 'run')}`
        + `${shown ? `; ${firstOnes} draws shown, Export has every one${v.solids ? ' and every run' : ''}` : ''}.`;
    }
    // The waters with none of what a column is of; with solids for each element the table has no such column.
    const none = v.groups ? '' : RtmPqMarks.said(batchMarked(v, units), batchWord(v));
    $('rtmPqBatchNone').textContent = none;
    $('rtmPqBatchNone').hidden = !none;
    if (!v.solids) {
      const head = leadHead + v.head.map((h) => outHead(h)).join('');
      const body = ordered().map((u) => `<tr${batchPick(u)}>${leadCells(u)}${u.best ? cells(u.best.values)
        : `<td class="rtm-pq-batch-error" colspan="${Math.max(1, v.head.length)}">${esc(u.refused[0].said)}</td>`}</tr>`).join('');
      redraw(box, `<div class="rtm-pq-batch-scroll"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`);
      return;
    }
    if (v.groups) { redraw(box, batchGroupsHtml(v, units, { cell, heading, ordered, leadHead, leadCells, refusedHead, bad })); return; }
    // Each solid: in how many units it held the column lowest, how many of its runs PHREEQC refused, and what it said first.
    const per = new Map(v.solids.map((sd) => [sd, { lowest: 0, refused: 0, runs: 0, said: '' }]));
    for (const r of v.runs) {
      const p = per.get(r.solid);
      p.runs++;
      if (!r.values) { p.refused++; if (!p.said) p.said = r.said; }
    }
    for (const u of units) if (u.best) per.get(u.best.solid).lowest++;
    // What PHREEQC said, only where it refused a run.
    const summary = `<table class="rtm-pq-batch-solids"><thead><tr><th>solid</th><th>lowest in</th><th>refused</th>${bad ? '<th>what PHREEQC said first</th>' : ''}`
      + '</tr></thead><tbody>' + v.solids.map((sd) => {
        const p = per.get(sd);
        return `<tr><td>${esc(sd)}</td><td>${p.lowest.toLocaleString('en')} of ${howMany(units.length, v.draws ? batchDrawWord(v) : 'row')}</td>`
          + `<td>${p.refused.toLocaleString('en')} of ${howMany(p.runs, 'run')}</td>${bad ? `<td class="rtm-pq-said">${esc(p.said)}</td>` : ''}</tr>`;
      }).join('') + '</tbody></table>';
    const anyRefused = units.some((u) => u.refused.length);
    const head = `${leadHead}${heading('solid', 'solid', (u) => u.best && u.best.solid)}`
      + `${v.head.map((h) => outHead(h, h === col ? 'rtm-pq-batch-key' : '')).join('')}${anyRefused ? refusedHead() : ''}`;
    const body = ordered().map((u) => {
      const refused = anyRefused ? `<td>${esc(u.refused.map((r) => r.solid).join(', '))}</td>` : '';
      if (u.best) return `<tr${batchPick(u)}>${leadCells(u)}<td>${esc(u.best.solid)}</td>${cells(u.best.values)}${refused}</tr>`;
      const why = u.refused.length === u.tried ? `every solid refused: ${u.refused[0].said}` : `no run gave ${col}`;
      return `<tr${batchPick(u)}>${leadCells(u)}<td class="rtm-pq-batch-error" colspan="${v.head.length + 1}">${esc(why)}</td>${refused}</tr>`;
    }).join('');
    redraw(box, `${summary}<div class="rtm-pq-batch-scroll"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`);
  }

  /**
    A batch with solids for each element, as the page shows it: above, each element's solids, in how many units each
    was the lowest, how many of its runs PHREEQC refused and what it said first; below, each unit with every element's
    lowest and the solid that gave it, and the solids refused in it.
  */
  function batchGroupsHtml(v, units, { cell, heading, ordered, leadHead, leadCells, refusedHead, bad }) {
    const per = new Map(v.solids.map((sd) => [sd, { refused: 0, runs: 0, said: '' }]));
    for (const r of v.runs) {
      const p = per.get(r.solid);
      p.runs++;
      if (!r.values) { p.refused++; if (!p.said) p.said = r.said; }
    }
    const unitWord = v.draws ? batchDrawWord(v) : 'row';
    const summary = `<table class="rtm-pq-batch-solids"><thead><tr><th>element</th><th>solid</th><th>lowest in</th><th>refused</th>`
      + `${bad ? '<th>what PHREEQC said first</th>' : ''}</tr></thead><tbody>`
      + v.groups.flatMap((g, gi) => g.solids.map((sd) => {
        const p = per.get(sd);
        const lowest = units.filter((u) => u.bests[gi] && u.bests[gi].solid === sd).length;
        return `<tr><td>${esc(g.el)}</td><td>${esc(sd)}</td><td>${lowest.toLocaleString('en')} of ${howMany(units.length, unitWord)}</td>`
          + `<td>${p.refused.toLocaleString('en')} of ${howMany(p.runs, 'run')}</td>${bad ? `<td class="rtm-pq-said">${esc(p.said)}</td>` : ''}</tr>`;
      })).join('') + '</tbody></table>';
    const anyRefused = units.some((u) => u.refused.length);
    const head = leadHead + v.groups.map((g, gi) => heading(`solid:${g.el}`, `${g.el}: solid`, (u) => u.bests[gi] && u.bests[gi].solid)
      + heading(`out:${g.col}`, g.col, (u) => batchValue(v, u.bests[gi], v.head.indexOf(g.col)), 'rtm-pq-batch-key')).join('')
      + (anyRefused ? refusedHead() : '');
    const body = ordered().map((u) => {
      const each = v.groups.map((g, gi) => {
        const b = u.bests[gi];
        if (b) return `<td>${esc(b.solid)}</td>${cell(b.values[v.head.indexOf(g.col)], g.col)}`;
        const mine = u.runs.filter((r) => g.solids.includes(r.solid));
        const why = mine.length && mine.every((r) => !r.values) ? `every solid refused: ${mine[0].said}` : `no run gave ${g.col}`;
        return `<td class="rtm-pq-batch-error" colspan="2">${esc(why)}</td>`;
      }).join('');
      return `<tr${batchPick(u)}>${leadCells(u)}${each}${anyRefused ? `<td>${esc(u.refused.map((r) => r.solid).join(', '))}</td>` : ''}</tr>`;
    }).join('');
    return `${summary}<div class="rtm-pq-batch-scroll"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  /**
    How the column chosen spreads: for each value the share of the units -- the waters, or the waters each under its
    draws -- at or below it, a step a unit, on a log axis where the values are all above nought and span a factor of
    ten or more; the median and the 95th percentile marked, each label on the side of its line that has room; the
    numbers beside it. Drawn only where it is seen -- the Batch tab, which draws it again when it is shown.
  */
  /*
    THE SPREAD AS A DISTRIBUTION, AND BESIDE ANOTHER. Show: the share at or
    below each value, the share above it (an exceedance curve), or a
    histogram of the values' logarithms, stacked by the solid that gave the
    lowest where there are solids. Fitted: a normal and a skew-normal
    distribution of the logarithms by maximum likelihood, as
    SimpleFunctions.html fits them, the better by Akaike's criterion, their
    curves and numbers. Beside it the batch kept or a reference opened -- a
    file of values per element or column: a CSOL file of SR-Site's or the
    PSAR's, a batch saved as CSV -- grey, its numbers in a column of their
    own, and the Kolmogorov–Smirnov distance between the two with its
    p-value. The statistics are SimpleFunctions.html's own (sf-model.js),
    read the first time they are needed.
  */
  /**
    SimpleFunctions' statistics: loaded the first time they are needed, the batch drawn again then; null until then. Where
    they do not come the batch says so under its spread, and they are asked for again with the next batch, at a press on
    Fitted, or when there is a connection.
  */
  let statsGone = '';
  function batchStats() {
    if (self.SFModel) return self.SFModel;
    if (!pq.statsLoading) {
      const src = SF_SCRIPTS.find(([name]) => name === 'SFModel')[1];
      pq.statsLoading = loadPart(src, 'the statistics of the Simple Functions', () => self.SFModel)
        .then(() => { statsGone = ''; }, (e) => { statsGone = e.message; }).then(() => { if (pq.batchResult) pqBatchDraw(); });
    }
    return null;
  }
  function statsAgain() { if (statsGone) { statsGone = ''; pq.statsLoading = null; } }
  window.addEventListener('online', () => { if (statsGone) { statsAgain(); if (pq.batchResult) pqBatchDraw(); } });
  /** The least and the greatest of some numbers, however many there are. */
  function lowHigh(xs) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const x of xs) { if (x < lo) lo = x; if (x > hi) hi = x; }
    return [lo, hi];
  }
  /** A reference's values for a column of the batch: under the column's own name, or its element's, U for U(mol/kgw). */
  function batchRefValues(ref, col) {
    const a = ref.data[col] || ref.data[String(col).replace(/\(mol\/kgw\)$/, '')];
    return a ? Array.from(a).filter((x) => typeof x === 'number' && Number.isFinite(x)) : null;
  }
  /** A spread of plain values, as batchSpread gives one of a batch's units. */
  function batchValuesSpread(col, values, none, over) {
    if (!values || !values.length) return null;
    const s = values.slice().sort((a, b) => a - b);
    const at = (q) => quantile(s, q);
    return { col, got: s.map((x) => ({ x, row: null, draw: null, solid: null })), none, over, n: s.length, min: s[0], p5: at(0.05),
      p25: at(0.25), p50: at(0.5), p75: at(0.75), p95: at(0.95), max: s[s.length - 1] };
  }
  /**
    What the batch shown is set beside: the batch kept, or a reference opened -- what to call it, and its spread in a
    column of the batch, null where it has none there. Null with neither.
  */
  function batchBeside() {
    const kept = batchKeptBeside();
    if (kept) return { kind: 'kept', name: 'kept', spread: (col) => (batchHas(kept, col) ? batchSpread(kept, col) : null) };
    const ref = pq.batchRef;
    if (!ref || !pq.batchResult) return null;
    return { kind: 'reference', name: ref.name, spread: (col) => batchValuesSpread(col, batchRefValues(ref, col), 0, 'values') };
  }
  /** The two-sample Kolmogorov–Smirnov distance between two spreads and its p-value; null without the statistics. */
  function batchKs(a, b) {
    const S = batchStats();
    return S && a && b ? S.ks2(a.got.map((g) => g.x), b.got.map((g) => g.x)) : null;
  }
  /** The normal and skew-normal fits of a spread's logarithms, where its values are all above nought. */
  function batchFits(sp) {
    const S = batchStats();
    return S && sp && sp.min > 0 && sp.n >= 5 ? S.fitDistribution(sp.got.map((g) => g.x)) : null;
  }
  /** A fit's share at or below each of the logarithms xs, in order: the normal's from its distribution, the skew-normal's added up from its density. */
  function batchFitCdf(fit, kind, xs) {
    const S = self.SFModel;
    if (kind === 'normal') return xs.map((x) => S.normCdf((x - fit.normal.mu) / fit.normal.sigma));
    const { xi, omega, alpha } = fit.skew;
    const pdf = (x) => S.skewNormalPdf(x, xi, omega, alpha);
    // From ten widths below its centre, where there is none of it left, in steps of a fiftieth of a width.
    const h = omega / 50;
    let x0 = Math.min(xi - 10 * omega, xs[0]);
    let acc = 0;
    let p0 = pdf(x0);
    return xs.map((x) => {
      while (x0 + h <= x) {
        const p1 = pdf(x0 + h);
        acc += 0.5 * (p0 + p1) * h;
        p0 = p1;
        x0 += h;
      }
      return Math.min(1, acc + 0.5 * (p0 + pdf(x)) * (x - x0));
    });
  }
  /** A fit's numbers as the table shows them. */
  const BATCH_FIT_ROWS = [
    ['normal of the log, mean ± sd', (x) => `${x.normal.mu.toFixed(3)} ± ${x.normal.sigma.toFixed(3)}`],
    ['skew-normal of the log, ξ, ω, α', (x) => `${x.skew.xi.toFixed(3)}, ${x.skew.omega.toFixed(3)}, ${x.skew.alpha.toFixed(2)}`],
    ['the better fit, by Akaike', (x) => x.best],
  ];

  /** The name of a file of batch v, but for what it ends in: it is of its table, not of the model; `parts`, what of it. */
  const batchFile = (v, ...parts) => fileName(['batch', ...parts], RtmNames.stem(v.table));
  // The Batch tab: a batch over a table of waters, and each chart of it.
  TABS.batch = { show: () => { pqBatchAll(); pqBatchSpread(); pqBatchSens(); pqBatchAgainst(); pqBatchMap(); } };
  // Each is of the batch's table, and most of the one column chosen of its results.
  const ofBatch = { ofBatch: true, of: () => RtmNames.stem(pq.batchResult.table) };
  const ofColumn = () => batchLowestColumn(pq.batchResult).replace(/\(mol\/kgw\)$/, '');
  CHARTS.batch = { plot: 'rtmChartPqBatch', draw: () => pqBatchSpread(), note: 'rtmPqBatchNote', name: 'a batch over a table of waters, its spread',
    file: () => ['batch', 'spread', ofColumn()], ...ofBatch };
  CHARTS.batchx = { plot: 'rtmChartPqBatchX', draw: () => pqBatchAgainst(), note: 'rtmPqBatchNote', name: 'a batch over a table of waters, against a column',
    file: () => ['batch', ofColumn(), 'against', $('rtmPqBatchX').selectedOptions[0].textContent], ...ofBatch };
  CHARTS.batchmap = { plot: 'rtmChartPqBatchMap', draw: () => pqBatchMap(), note: 'rtmPqBatchNote', name: 'a batch over a table of waters, its map',
    file: () => ['batch', 'map', ofColumn()], ...ofBatch };
  CHARTS.batchall = { plot: 'rtmChartPqBatchAll', draw: () => pqBatchAll(), note: 'rtmPqBatchNote', name: 'a batch over a table of waters, every element',
    file: () => ['batch', 'every element'], ...ofBatch };
  CHARTS.batchsens = { plot: 'rtmChartPqBatchSens', draw: () => pqBatchSens(), note: 'rtmPqBatchSensNote',
    name: 'a batch over a table of waters, what carries the spread', file: () => ['batch', 'what carries the spread'], ...ofBatch };

  function pqBatchSpread() {
    const v = pq.batchResult;
    const box = $('rtmPqBatchSpread');
    const plot = $('rtmChartPqBatch');
    const sp = v ? batchSpread(v, batchLowestColumn(v)) : null;
    box.hidden = !sp;
    $('rtmPqBatchSpreadBar').hidden = !sp;
    $('rtmPqBatchStatsGone').hidden = !sp || !statsGone;
    $('rtmPqBatchStatsGone').textContent = statsGone
      ? `The fits, the distance to a batch beside and what carries the spread are not worked out: ${statsGone}` : '';
    if (!sp) {
      if (Plotly.there) Plotly.purge(plot);
      $('rtmPqBatchStats').innerHTML = '';
      return;
    }
    const view = ['cdf', 'exceed', 'hist'].includes(pq.batch.view) ? pq.batch.view : 'cdf';
    $('rtmPqBatchView').value = view;
    $('rtmPqBatchFit').checked = pq.batch.fit === 'yes';
    const f = (x) => (x === 0 ? '0' : fit4(x));
    // The batch kept or the reference opened, beside this one, where it has a result in the same column.
    const beside = batchBeside();
    const ksp = beside ? beside.spread(sp.col) : null;
    const ks = ksp ? batchKs(sp, ksp) : null;
    const fits = pq.batch.fit === 'yes' ? batchFits(sp) : null;
    const kfits = fits && ksp ? batchFits(ksp) : null;
    const shown = (x, i) => (i === 0 || i === 6 ? RtmLook.count(x) : esc(f(x)));
    const names = batchSpreadRows({ ...sp, none: Math.max(sp.none, ksp ? ksp.none : 0) }).map(([what]) => what);
    $('rtmPqBatchStats').innerHTML = `<caption>${esc(sp.col)}${batchLowestOf(v)}</caption>`
      + `${ksp ? `<thead><tr><th></th><td>this batch</td><td>${beside.kind === 'kept' ? 'kept' : 'reference'}</td></tr></thead>` : ''}<tbody>`
      + names.map((what, i) => `<tr><th scope="row">${what}</th><td>${shown(batchSpreadValues(sp)[i], i)}</td>`
        + `${ksp ? `<td>${shown(batchSpreadValues(ksp)[i], i)}</td>` : ''}</tr>`).join('')
      + (fits ? BATCH_FIT_ROWS.map(([what, val]) => `<tr><th scope="row">${what}</th><td>${esc(val(fits))}</td>`
        + `${ksp ? `<td>${kfits ? esc(val(kfits)) : ''}</td>` : ''}</tr>`).join('') : '')
      + (ks ? `<tr><th scope="row">Kolmogorov–Smirnov D, p</th><td colspan="2">${ks.D.toFixed(4)}, p ${ks.p < 0.001 ? '< 0.001' : ks.p.toFixed(3)}</td></tr>` : '')
      + '</tbody>';
    if (!Plotly.there || state.tab !== 'batch') return;
    const c = themeColors();
    const { muted } = c;
    // The axis holds this batch and the one beside: logarithmic where all of both are above nought and span a factor of ten.
    const lo = ksp ? Math.min(sp.min, ksp.min) : sp.min;
    const hi = ksp ? Math.max(sp.max, ksp.max) : sp.max;
    const log = lo > 0 && hi / lo >= 10;
    const besideName = ksp ? (beside.kind === 'kept' ? 'kept' : beside.name) : '';
    const layout = baseLayout();
    layout.hovermode = 'closest';
    const margin = { l: 70, r: 30, t: 30, b: 48 };
    const says = { says: `The spread of ${sp.col}${batchLowestOf(v)}, over ${RtmLook.count(sp.n)} ${sp.over}` };
    const traces = [];
    if (view === 'hist') {
      // Bars a tenth of a decade wide on the logarithm; thirty across the range on a linear axis.
      const T = (x) => (log ? Math.log10(x) : x);
      const a = T(lo);
      const width = log ? 0.1 : (T(hi) - a) / 30 || 1;
      const start = Math.floor(a / width + 1e-9) * width;
      const nb = Math.max(1, Math.ceil((T(hi) - start) / width - 1e-9) + 1);
      const edges = Array.from({ length: nb + 1 }, (_, k) => start + k * width);
      const mids = edges.slice(0, -1).map((x) => x + width / 2);
      const binOf = (x) => Math.min(nb - 1, Math.max(0, Math.floor((T(x) - start) / width + 1e-9)));
      // With solids, a bar a solid, stacked, in the order they are listed.
      const g = v.groups ? v.groups.find((x) => x.col === sp.col) : null;
      const solids = g ? g.solids : v.solids || [null];
      solids.forEach((sd, k) => {
        const counts = new Array(nb).fill(0);
        for (const u of sp.got) if (sd === null || u.solid === sd) counts[binOf(u.x)]++;
        if (!counts.some(Boolean)) return;
        traces.push({ type: 'bar', x: mids, y: counts.map((n) => (100 * n) / sp.n), width: width * 0.98, name: sd || 'this batch',
          marker: { color: barFill(k) }, hovertemplate: `${sd ? `${sd}: ` : ''}%{y:.2f} % of the ${sp.over}<extra></extra>` });
      });
      if (ksp) {
        // Beside: its bars' outline, grey, as a share of its own values.
        const counts = new Array(nb).fill(0);
        for (const u of ksp.got) counts[binOf(u.x)]++;
        const ys = counts.map((n) => (100 * n) / ksp.n);
        traces.unshift({ type: 'scatter', mode: 'lines', name: besideName, x: edges, y: [...ys, ys[ys.length - 1]], line: { shape: 'hv', width: 1.5, color: muted },
          hovertemplate: `%{y:.2f} % of the ${besideName === 'kept' ? 'kept batch\'s' : 'reference\'s'} values<extra></extra>` });
      }
      if (fits && log) {
        // Each fit's density, as the share in a bar.
        const xs = Array.from({ length: 241 }, (_, k) => edges[0] + (k / 240) * (edges[nb] - edges[0]));
        const S = self.SFModel;
        traces.push({ type: 'scatter', mode: 'lines', name: 'normal fit', x: xs,
          y: xs.map((x) => 100 * width * Math.exp(-0.5 * ((x - fits.normal.mu) / fits.normal.sigma) ** 2) / (fits.normal.sigma * Math.sqrt(2 * Math.PI))),
          line: { color: c.text, width: 1.5, dash: 'dash' }, hoverinfo: 'skip' });
        traces.push({ type: 'scatter', mode: 'lines', name: 'skew-normal fit', x: xs,
          y: xs.map((x) => 100 * width * S.skewNormalPdf(x, fits.skew.xi, fits.skew.omega, fits.skew.alpha)),
          line: { color: c.text, width: 1.5, dash: 'dot' }, hoverinfo: 'skip' });
      }
      layout.barmode = 'stack';
      layout.bargap = 0;
      layout.showlegend = traces.length > 1;
      // The legend under the axis's title, clear of it.
      if (layout.showlegend) { margin.b = 86; layout.legend = { ...layout.legend, y: -0.32 }; }
      layout.xaxis.title = { text: `${log ? 'log₁₀ of ' : ''}${sp.col}${batchLowestOf(v)}`, font: { size: 11 } };
      layout.yaxis.title = { text: `${sp.over} in each bar (%)`, font: { size: 11 } };
      layout.yaxis.uirevision = sp.col;
      layout.margin = margin;
      layout.meta = says;
      Plotly.react(plot, traces, layout, PLOT_CONFIG);
      Plotly.Plots.resize(plot);
      return;
    }
    // The share at or below each value, or above it: nought up to the smallest, then a step at each unit.
    const above = view === 'exceed';
    const share = (i, n) => (above ? 100 - ((i + 1) / n) * 100 : ((i + 1) / n) * 100);
    const xs = [sp.got[0].x, ...sp.got.map((g) => g.x)];
    const ys = [above ? 100 : 0, ...sp.got.map((_, i) => share(i, sp.n))];
    const of = [sp.got[0], ...sp.got].map((g) => [`${batchHoverName(v, g.row, g.draw)}${g.solid ? `, ${g.solid}` : ''}`, g.row, g.draw]);
    const line = (x) => ({ type: 'scatter', mode: 'lines', x: [x, x], y: [0, 100], line: { color: muted, width: 1, dash: 'dot' },
      hoverinfo: 'skip', showlegend: false });
    const word = above ? 'above' : 'at or below';
    traces.push(
      { type: 'scatter', mode: 'lines', x: xs, y: ys, line: { shape: 'hv', width: 2, color: hue(0) }, customdata: of,
        hovertemplate: `%{x:${RtmLook.FIGURES.amount}}: %{y:.1f} % of the ${sp.over} ${word}<br>%{customdata[0]}<extra></extra>`, showlegend: false },
      line(sp.p50), line(sp.p95),
    );
    if (ksp) {
      // Beside: its curve, grey, behind this one's; its points not to be clicked, its waters not this batch's.
      traces[0].name = 'this batch';
      traces[0].showlegend = true;
      traces.unshift({ type: 'scatter', mode: 'lines', name: besideName, x: [ksp.got[0].x, ...ksp.got.map((g) => g.x)],
        y: [above ? 100 : 0, ...ksp.got.map((_, i) => share(i, ksp.n))], line: { shape: 'hv', width: 2, color: muted },
        hovertemplate: `%{x:${RtmLook.FIGURES.amount}}: %{y:.1f} % of the ${besideName === 'kept' ? 'kept batch\'s' : 'reference\'s'} ${ksp.over} ${word}<extra></extra>` });
    }
    if (fits) {
      // Each fit's share, on the logarithm, across the values.
      const g0 = Math.log10(sp.min);
      const g1 = Math.log10(sp.max);
      const gs = Array.from({ length: 201 }, (_, k) => g0 + (k / 200) * (g1 - g0 || 1));
      for (const [kind, name, dash] of [['normal', 'normal fit', 'dash'], ['skew', 'skew-normal fit', 'dot']]) {
        const cdf = batchFitCdf(fits, kind, gs);
        traces.push({ type: 'scatter', mode: 'lines', name, x: gs.map((x) => 10 ** x), y: cdf.map((p) => 100 * (above ? 1 - p : p)),
          line: { color: c.text, width: 1.5, dash }, hoverinfo: 'skip' });
      }
    }
    // The labels above the plot: each to the side of its line that has room, the median's a row higher where they would meet.
    const T = (x) => (log ? Math.log10(x) : x);
    const span = T(hi) - T(lo) || 1;
    const at = (x) => (T(x) - T(lo)) / span;
    const wide = Math.max(200, plot.clientWidth - margin.l - margin.r);
    const width = (text) => (text.length * 6 + 6) / wide;
    const marks = [{ x: sp.p50, text: `median ${f(sp.p50)}` }, { x: sp.p95, text: `95 %: ${f(sp.p95)}` }].map((m) => {
      const w = width(m.text);
      return { ...m, w, right: at(m.x) + w <= 1.03 };
    });
    if (at(marks[0].x) - marks[0].w >= -0.03) marks[0].right = false;
    const ends = (m) => (m.right ? [at(m.x), at(m.x) + m.w] : [at(m.x) - m.w, at(m.x)]);
    const [a0, a1] = ends(marks[0]);
    const [b0, b1] = ends(marks[1]);
    const meet = a0 < b1 && b0 < a1;
    if (meet) margin.t = 44;
    const annotations = marks.map((m, i) => ({ x: T(m.x), y: 1, xref: 'x', yref: 'paper', yanchor: 'bottom', showarrow: false,
      xanchor: m.right ? 'left' : 'right', xshift: m.right ? 3 : -3, yshift: meet && i === 0 ? 14 : 0, text: m.text,
      font: { size: 10, color: c.text } }));
    if (ksp || fits) {
      // The legend under the axis's title, clear of it.
      layout.showlegend = true;
      margin.b = 86;
      layout.legend = { ...layout.legend, y: -0.32 };
    }
    layout.margin = margin;
    layout.annotations = annotations;
    layout.xaxis.type = log ? 'log' : 'linear';
    layout.xaxis.exponentformat = 'power';
    layout.xaxis.title = { text: `${sp.col}${batchLowestOf(v)}`, font: { size: 11 } };
    layout.yaxis.range = [0, 100];
    layout.yaxis.title = { text: `${sp.over} ${word} (%)`, font: { size: 11 } };
    layout.yaxis.uirevision = `${sp.col}, ${word}`;
    layout.meta = says;
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    // The numbers beside it, a column more with a batch beside, narrow its box: the chart is fitted to it again.
    Plotly.Plots.resize(plot);
    batchClickable(plot);
  }


  /*
    EVERY ELEMENT AT A GLANCE: with solids listed for two elements or more,
    each element's lowest over the units -- the rows, the draws or the
    realisations -- in one box plot, on a log axis: the box from the 25th to
    the 75th percentile, the median in it, the whiskers from the 5th to the
    95th, the smallest and the largest marked; and a table of the same
    numbers, with the solids that held each element lowest and in what share
    of the units, and the share above a line, 0.01 mol/kgw unless said: the
    Simple Functions' line between an element whose solubility limits it and
    one it does not. The batch kept, where it has the same elements, grey
    beside. A box or a row clicked draws that element's spread below. Drawn
    only where it is seen.
  */
  /** The line the share above is counted from, mol/kgw: the one said, else 0.01. */
  function batchLimit() {
    const t = String(pq.batch.limit || '').trim();
    const x = Number(t);
    return t && Number.isFinite(x) && x > 0 ? x : 0.01;
  }
  /** Each element's numbers: its lowest of every unit sorted, the percentiles, the units left out, and the solids that held it lowest, most first. */
  function batchAll(v) {
    if (!v || !v.groups || v.groups.length < 2) return null;
    const units = batchUnits(v, v.groups[0].col);
    return v.groups.map((g, gi) => {
      const k = v.head.indexOf(g.col);
      const xs = [];
      const held = new Map(g.solids.map((sd) => [sd, 0]));
      let none = 0;
      for (const u of units) {
        const b = u.bests[gi];
        const x = batchValue(v, b, k);
        if (x !== null) { xs.push(x); held.set(b.solid, held.get(b.solid) + 1); } else none++;
      }
      xs.sort((a, b) => a - b);
      const at = (q) => (xs.length ? quantile(xs, q) : NaN);
      return { el: g.el, col: g.col, n: xs.length, none, xs, min: xs[0], p5: at(0.05), p25: at(0.25), p50: at(0.5), p75: at(0.75),
        p95: at(0.95), max: xs[xs.length - 1], held: [...held].filter(([, n]) => n).sort((a, b) => b[1] - a[1]) };
    });
  }
  /** The elements of a summary as the batch kept or the reference has them, those it has, in the same order. */
  function batchAllBeside(all, beside) {
    return all.map((e) => {
      const sp = beside.spread(e.col);
      return sp ? { el: e.el, col: e.col, n: sp.n, none: sp.none, xs: sp.got.map((g) => g.x), min: sp.min, p5: sp.p5, p25: sp.p25,
        p50: sp.p50, p75: sp.p75, p95: sp.p95, max: sp.max } : null;
    }).filter((e) => e && e.n);
  }
  /**
    The summary as a table of words and numbers, for the page, the workbook and the report; with the batch kept or a
    reference beside, each element's Kolmogorov–Smirnov distance to it and its p-value.
  */
  function batchAllTable(all, lim, twin) {
    const S = twin && twin.length ? batchStats() : null;
    const head = ['element', 'held lowest by', 'smallest', '5th', '25th', 'median', '75th', '95th', 'largest', `above ${lim} mol/kgw`, 'left out',
      ...(S ? ['KS D', 'p'] : [])];
    const share = (k, n) => (n ? `${Math.round((1000 * k) / n) / 10} %` : '');
    const rows = all.map((e) => {
      const b = S ? twin.find((x) => x.el === e.el) : null;
      const ks = b && e.n ? S.ks2(e.xs, b.xs) : null;
      return [e.el, e.held.map(([sd, k]) => `${sd} ${share(k, e.n)}`).join(', '),
        ...(e.n ? [e.min, e.p5, e.p25, e.p50, e.p75, e.p95, e.max] : [null, null, null, null, null, null, null]),
        e.n ? share(e.xs.filter((x) => x > lim).length, e.n) : '', e.none,
        ...(S ? [ks ? Number(ks.D.toFixed(4)) : null, ks ? (ks.p < 0.001 ? '< 0.001' : Number(ks.p.toFixed(3))) : null] : [])];
    });
    return { head, rows };
  }
  function pqBatchAll() {
    const v = pq.batchResult;
    const box = $('rtmPqBatchAll');
    const plot = $('rtmChartPqBatchAll');
    const all = batchAll(v);
    box.hidden = !all;
    for (const el of document.querySelectorAll('[data-batch-all]')) el.hidden = !all;
    if (!all) {
      if (Plotly.there) Plotly.purge(plot);
      $('rtmPqBatchAllTable').innerHTML = '';
      return;
    }
    const lim = batchLimit();
    if ($('rtmPqBatchLimit').value !== pq.batch.limit) $('rtmPqBatchLimit').value = pq.batch.limit;
    const f = (x) => (x === null || x === undefined || Number.isNaN(x) ? '' : x === 0 ? '0' : fit4(x));
    const units = all[0].n + all[0].none;
    const word = v.draws ? batchDrawWord(v) : 'row';
    $('rtmPqBatchAllNote').textContent = `${all.length} elements, each its lowest of each ${word}, over ${RtmLook.count(units)} ${word}s.`;
    // The batch kept or the reference opened, grey beside, for the elements it has.
    const beside = batchBeside();
    const twin = beside ? batchAllBeside(all, beside) : [];
    const { head, rows } = batchAllTable(all, lim, twin);
    const anyNone = all.some((e) => e.none);
    const cols = head.map((h, k) => k).filter((k) => k !== 10 || anyNone);
    redraw($('rtmPqBatchAllTable'), `<thead><tr>${cols.map((k) => `<th>${esc(head[k])}</th>`).join('')}</tr></thead><tbody>`
      + rows.map((r, i) => `<tr class="rtm-pq-batch-pick" data-on-click="rtm:pqBatchAllPick" data-col="${esc(all[i].col)}">`
        + cols.map((k) => `<td${k === 1 ? ' class="rtm-pq-held"' : ''}>${esc(k >= 2 && k <= 8 ? f(r[k]) : r[k] === null ? '' : String(r[k]))}</td>`).join('')
        + '</tr>').join('') + '</tbody>');
    if (!Plotly.there || state.tab !== 'batch') return;
    const c = themeColors();
    const { muted } = c;
    const shown = all.filter((e) => e.n);
    const els = shown.map((e) => e.el);
    const pick = (list, k) => list.map((e) => e[k]);
    const boxOf = (list, name, color, fill, group) => ({
      type: 'box', name, x: list.map((e) => e.el), q1: pick(list, 'p25'), median: pick(list, 'p50'), q3: pick(list, 'p75'),
      lowerfence: pick(list, 'p5'), upperfence: pick(list, 'p95'), marker: { color }, line: { color, width: 1.2 }, fillcolor: fill,
      offsetgroup: group, hoverinfo: 'x+y',
    });
    const traces = [boxOf(shown, '5th, 25th, 50th, 75th and 95th percentiles', hue(0), RtmLook.tint(hue(0), 0.18), 'this')];
    const ends = { type: 'scatter', mode: 'markers', name: 'smallest and largest', x: [...els, ...els], y: [...pick(shown, 'min'), ...pick(shown, 'max')],
      marker: { symbol: 'line-ew-open', size: 12, color: muted }, offsetgroup: 'this', hovertemplate: `%{x}: %{y:${RtmLook.FIGURES.amount}}<extra></extra>` };
    traces.push(ends);
    const greys = twin.filter((e) => els.includes(e.el));
    if (greys.length) {
      traces[0].name = 'this batch';
      traces.unshift(boxOf(greys, beside.kind === 'kept' ? 'kept' : beside.name, muted, RtmLook.tint(muted, 0.15), 'kept'));
      ends.showlegend = false;
    }
    // The line the share above counts from, across every element.
    traces.push({ type: 'scatter', mode: 'lines', name: `${lim} mol/kgw`, x: els, y: els.map(() => lim),
      line: { color: hue(RtmLook.ROLES.bad), width: 1, dash: 'dot' }, hovertemplate: `${lim} mol/kgw<extra></extra>` });
    const layout = baseLayout();
    layout.hovermode = 'closest';
    layout.showlegend = true;
    layout.margin = { l: 70, r: 20, t: 14, b: 70 };
    if (greys.length) layout.boxmode = 'group';
    const lo = Math.min(...pick(shown, 'min'), ...(greys.length ? pick(greys, 'min') : []), lim);
    layout.yaxis.type = lo > 0 ? 'log' : 'linear';
    layout.yaxis.title = { text: `mol/kgw, the lowest of each ${word}`, font: { size: 11 } };
    layout.xaxis.type = 'category';
    layout.xaxis.categoryorder = 'array';
    layout.xaxis.categoryarray = els;
    layout.meta = { says: `The spread of every element, the lowest of each ${word}` };
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    // A box clicked: that element's spread, below.
    if (typeof plot.removeAllListeners === 'function') plot.removeAllListeners('plotly_click');
    plot.on('plotly_click', (ev) => {
      const at = ev && ev.points && ev.points[0];
      const e = at && all.find((x) => x.el === at.x);
      if (!e) return;
      pq.batch.lowest = e.col;
      pqSave();
      pqBatchDraw();
    });
  }

  /*
    WHAT CARRIES THE SPREAD: for the column whose spread is drawn, Spearman's
    rank correlation of every value drawn and of every column of the table
    with numbers that vary -- a property of the water -- with the column's
    value over the units, as SimpleFunctions.html measures its sensitivity:
    the largest in size as bars, a value drawn in one colour and a column of
    the table in another, the band within which chance alone puts them,
    ±2/√n, dotted. With the realisations of one water, the values drawn
    alone: what carries the spread for that water. Drawn only where it is
    seen.
  */
  const batchSensCache = new WeakMap();
  /** Every input's ρ with column col over the units that give it a number, most first in size; null with nothing that varies or without the statistics. */
  function batchSensitivity(v, col) {
    const S = batchStats();
    if (!S || !v) return null;
    let byCol = batchSensCache.get(v);
    if (!byCol) { byCol = new Map(); batchSensCache.set(v, byCol); }
    if (byCol.has(col)) return byCol.get(col);
    const k = v.head.indexOf(col);
    const units = batchUnits(v, col).filter((u) => batchValue(v, u.best, k) !== null);
    let out = null;
    if (units.length >= 10) {
      const inputs = [];
      if (v.draws && v.uncertain && v.uncertain.length) {
        v.uncertain.forEach((d, i) => inputs.push({ name: d.name, kind: 'drawn', values: units.map((u) => u.drawn[i]) }));
      }
      const t = v.source;
      if (t) {
        t.columns.forEach((c, j) => {
          const xs = units.map((u) => batchTableNumber(c, t.rows[u.row][j]));
          if (xs.every(Number.isFinite)) inputs.push({ name: c, kind: 'table', values: xs });
        });
      }
      const varied = inputs.filter((x) => { const [lo, hi] = lowHigh(x.values); return lo < hi; });
      if (varied.length) {
        const rho = S.spearman(varied.map((x) => x.values), units.map((u) => batchValue(v, u.best, k)));
        out = { col, n: units.length, rows: varied.map((x, i) => ({ name: x.name, kind: x.kind, rho: rho[i] }))
          .filter((x) => Number.isFinite(x.rho)).sort((a, b) => Math.abs(b.rho) - Math.abs(a.rho)) };
      }
    }
    byCol.set(col, out);
    return out;
  }
  function pqBatchSens() {
    const v = pq.batchResult;
    const box = $('rtmPqBatchSens');
    const plot = $('rtmChartPqBatchSens');
    const col = v ? batchLowestColumn(v) : '';
    const sens = v ? batchSensitivity(v, col) : null;
    box.hidden = !sens;
    for (const el of document.querySelectorAll('[data-batch-sens]')) el.hidden = !sens;
    if (!sens) {
      if (Plotly.there) Plotly.purge(plot);
      return;
    }
    const top = pq.batch.sensTop === 'all' ? sens.rows.length : Math.max(1, Number(pq.batch.sensTop) || 15);
    $('rtmPqBatchSensTop').value = ['10', '15', '30', 'all'].includes(pq.batch.sensTop) ? pq.batch.sensTop : '15';
    const rows = sens.rows.slice(0, top);
    const band = 2 / Math.sqrt(sens.n);
    const word = v.draws ? `${batchDrawWord(v)}s` : 'rows';
    $('rtmPqBatchSensTitle').textContent = `What carries the spread of ${col}`;
    $('rtmPqBatchSensNote').textContent = `Spearman's rank correlation with it over ${RtmLook.count(sens.n)} ${word}, `
      + `${rows.length < sens.rows.length ? `the ${rows.length} largest in size of ${sens.rows.length}` : `all ${sens.rows.length}`}; `
      + `within ±${band.toFixed(3)}, dotted, is what chance alone gives.`;
    if (!Plotly.there || state.tab !== 'batch') return;
    const c = themeColors();
    const { muted } = c;
    const shown = rows.slice().reverse();
    const traces = [['drawn', 'a value drawn', hue(1)], ['table', 'a column of the table', hue(0)]].map(([kind, name, color]) => {
      const mine = shown.filter((r) => r.kind === kind);
      return { type: 'bar', orientation: 'h', name, y: mine.map((r) => r.name), x: mine.map((r) => r.rho), marker: { color },
        hovertemplate: '%{y}: ρ %{x:.3f}<extra></extra>' };
    }).filter((t) => t.y.length);
    const names = shown.map((r) => r.name);
    for (const x of [-band, band]) {
      traces.push({ type: 'scatter', mode: 'lines', x: [x, x], y: [names[0], names[names.length - 1]], line: { color: muted, width: 1, dash: 'dot' },
        hoverinfo: 'skip', showlegend: false });
    }
    const layout = baseLayout();
    layout.hovermode = 'closest';
    layout.showlegend = traces.filter((t) => t.type === 'bar').length > 1;
    layout.margin = { l: 20, r: 20, t: 10, b: layout.showlegend ? 64 : 48 };
    layout.xaxis.range = [-1, 1];
    layout.xaxis.title = { text: `Spearman's ρ with ${col}`, font: { size: 11 } };
    layout.yaxis.type = 'category';
    layout.yaxis.categoryorder = 'array';
    layout.yaxis.categoryarray = names;
    layout.yaxis.automargin = true;
    layout.barmode = 'overlay';
    layout.meta = { says: `What carries the spread of ${col}` };
    plot.style.height = `${Math.max(220, 22 * names.length + 90)}px`;
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    Plotly.Plots.resize(plot);
  }

  /**
    What a batch's result can be drawn against: the table's columns with numbers in them, while it is the table the
    batch ran (its rows the same), the values drawn, and PHREEQC's columns -- of the run kept for each unit, the one
    lowest with solids. Each with its key, the group it is listed under, and its value for a unit.
  */
  function batchAgainstOptions(v) {
    const out = [];
    const t = v.source;
    if (t) {
      t.columns.forEach((c, k) => {
        if (t.rows.some((r) => Number.isFinite(batchTableNumber(c, r[k])))) {
          out.push({ key: `table:${c}`, label: c, group: 'the table', names: k === batchNaming(t).k, of: (u) => batchTableNumber(c, t.rows[u.row][k]) });
        }
      });
    }
    if (v.draws) v.uncertain.forEach((d, i) => out.push({ key: `drawn:${d.name}`, label: d.name, group: 'drawn', of: (u) => u.drawn[i] }));
    v.head.forEach((h, k) => out.push({ key: `out:${h}`, label: h, group: 'PHREEQC', of: (u) => batchValue(v, u.best, k) }));
    return out;
  }
  /** The one to draw against: the one chosen, else the first value drawn, else the table's pH, else its first column but the one the waters are named by, else PHREEQC's first other than the result. */
  function batchAgainstPick(options, col) {
    const chosen = options.find((o) => o.key === pq.batch.against || o.label === pq.batch.against);
    return chosen || options.find((o) => o.group === 'drawn') || options.find((o) => o.key === 'table:pH')
      || options.find((o) => o.group === 'the table' && !o.names) || options.find((o) => o.label !== col && !o.names) || options[0] || null;
  }

  /**
    A batch's result against a column: a point a unit -- a water, or a water under one draw -- its result (the column
    under Lowest in or Spread of) up the side and what it is drawn against along the bottom, each axis logarithmic where
    its values are all above nought and span a factor of ten or more; with solids a colour a solid, in the order they
    are listed, a legend naming them. Units with no number for either are left out and counted. Drawn only where it is
    seen -- the Batch tab, which draws it again when it is shown.
  */
  function pqBatchAgainst() {
    const v = pq.batchResult;
    const box = $('rtmPqBatchAgainst');
    const plot = $('rtmChartPqBatchX');
    const wrap = $('rtmPqBatchXWrap');
    const options = v ? batchAgainstOptions(v) : [];
    const col = v ? batchLowestColumn(v) : '';
    const pick = v ? batchAgainstPick(options, col) : null;
    wrap.hidden = !pick;
    if (pick) {
      const groups = [...new Set(options.map((o) => o.group))];
      $('rtmPqBatchX').innerHTML = groups.map((g) => `<optgroup label="${esc(g)}">${options.filter((o) => o.group === g)
        .map((o) => `<option value="${esc(o.key)}"${o === pick ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</optgroup>`).join('');
    }
    const units = pick ? batchUnits(v, col) : [];
    const k = v ? v.head.indexOf(col) : -1;
    const points = [];
    for (const u of units) {
      const y = batchValue(v, u.best, k);
      const x = pick.of(u);
      if (y !== null && typeof x === 'number' && Number.isFinite(x)) points.push({ x, y, u });
    }
    box.hidden = !points.length;
    if (!points.length) {
      if (Plotly.there) Plotly.purge(plot);
      return;
    }
    const left = units.length - points.length;
    const note = $('rtmPqBatchAgainstNote');
    note.hidden = !left;
    note.textContent = left ? `${RtmLook.count(left)} of ${RtmLook.count(units.length)} ${v.draws ? `${batchDrawWord(v)}s` : 'rows'} left out: `
      + `no number for ${pick.label} or ${col}.` : '';
    if (!Plotly.there || state.tab !== 'batch') return;
    const logOf = (xs) => { const [lo, hi] = lowHigh(xs); return lo > 0 && hi / lo >= 10; };
    const many = points.length > 2000;
    const named = (p) => [batchHoverName(v, p.u.row, p.u.draw), p.u.row, p.u.draw];
    const { amount } = RtmLook.FIGURES;
    // A series a solid, in the order the solids are listed, so that a colour is always the same solid.
    const order = v.solids ? (v.groups ? v.groups[Math.max(0, v.groups.findIndex((g) => g.col === col))].solids : v.solids) : [null];
    const traces = order.map((sd, i) => {
      const mine = points.filter((p) => (sd === null ? true : p.u.best.solid === sd));
      return { type: many ? 'scattergl' : 'scatter', mode: 'markers', name: sd || col, x: mine.map((p) => p.x), y: mine.map((p) => p.y),
        customdata: mine.map(named), marker: { size: many ? 4 : 7, opacity: many ? 0.6 : 0.85, color: hue(i) },
        hovertemplate: `${esc(pick.label)} %{x:${amount}}<br>${esc(col)} %{y:${amount}}<br>%{customdata[0]}${sd ? `, ${esc(sd)}` : ''}<extra></extra>` };
    }).filter((tr) => tr.x.length);
    // The batch kept, beside it: its points grey and faint behind, where it has the result and the same thing to draw it against.
    const kept = batchKeptBeside();
    const keptPoints = [];
    const kPick = kept && batchHas(kept, col) ? batchAgainstOptions(kept).find((o) => o.key === pick.key) : null;
    if (kPick) {
      const kk = kept.head.indexOf(col);
      for (const u of batchUnits(kept, col)) {
        const y = batchValue(kept, u.best, kk);
        const x = kPick.of(u);
        if (y !== null && typeof x === 'number' && Number.isFinite(x)) keptPoints.push({ x, y });
      }
    }
    if (keptPoints.length) {
      const { muted } = themeColors();
      if (traces.length === 1 && !v.solids) traces[0].name = 'this batch';
      traces.unshift({ type: keptPoints.length > 2000 ? 'scattergl' : 'scatter', mode: 'markers', name: 'kept',
        x: keptPoints.map((p) => p.x), y: keptPoints.map((p) => p.y),
        marker: { size: keptPoints.length > 2000 ? 3 : 6, opacity: 0.45, color: muted },
        hovertemplate: `the batch kept: ${esc(pick.label)} %{x:${amount}}<br>${esc(col)} %{y:${amount}}<extra></extra>` });
    }
    const all = [...points, ...keptPoints];
    const layout = baseLayout();
    layout.hovermode = 'closest';
    layout.showlegend = traces.length > 1;
    layout.margin = { l: 70, r: 30, t: 14, b: traces.length > 1 ? 64 : 48 };
    layout.xaxis.type = logOf(all.map((p) => p.x)) ? 'log' : 'linear';
    layout.xaxis.exponentformat = 'power';
    layout.xaxis.title = { text: `${pick.label}${pick.group === 'drawn' ? ', drawn' : ''}`, font: { size: 11 } };
    layout.yaxis.type = logOf(all.map((p) => p.y)) ? 'log' : 'linear';
    layout.yaxis.title = { text: `${col}${batchLowestOf(v)}`, font: { size: 11 } };
    layout.meta = { says: `${col}${batchLowestOf(v)}, against ${pick.label}` };
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
    batchClickable(plot);
  }

  /*
    THE RESULT OVER THE WATERS' PLACES: each water at its place, two columns of
    the batch's table as the axes -- those named X and Y unless others are
    chosen, '-' for none -- and coloured by its result, light to dark on one
    hue (dark to light on the dark page, so that a high value always stands
    out), on a logarithmic key where the values are all above nought and span
    a factor of ten or more. With draws, a water's colour is the median of its
    draws, and a click on it looks at the draw nearest that median. Two
    columns named as places keep the map's scale the same both ways.
  */
  function batchMapColumns(v) {
    const t = v && v.source;
    if (!t) return [];
    return t.columns.map((c, k) => ({ c, k })).filter(({ c, k }) => t.rows.some((r) => Number.isFinite(batchTableNumber(c, r[k]))));
  }

  function pqBatchMap() {
    const v = pq.batchResult;
    const box = $('rtmPqBatchMap');
    const plot = $('rtmChartPqBatchMap');
    const cols = batchMapColumns(v);
    box.hidden = cols.length < 2;
    // The map's formats in the Export menu, with the map.
    const offer = (on) => { for (const el of document.querySelectorAll('[data-batch-map]')) el.hidden = !on; };
    const off = () => { plot.hidden = true; offer(false); if (Plotly.there) Plotly.purge(plot); };
    if (box.hidden) { off(); return; }
    const place = /^[xy](\s|\(|_|$)/i;
    const pick = (saved, letter) => (saved === '-' ? '' : cols.some((o) => o.c === saved) ? saved
      : (cols.find((o) => o.c.toLowerCase()[0] === letter && place.test(o.c)) || {}).c || '');
    const cx = pick(pq.batch.mapX, 'x');
    const cy = pick(pq.batch.mapY, 'y');
    const fill = (id, chosen) => {
      $(id).innerHTML = `<option value="-"${chosen ? '' : ' selected'}>—</option>`
        + cols.map((o) => `<option value="${esc(o.c)}"${o.c === chosen ? ' selected' : ''}>${esc(o.c)}</option>`).join('');
    };
    fill('rtmPqBatchMapX', cx);
    fill('rtmPqBatchMapY', cy);
    if (!cx || !cy || cx === cy) { off(); return; }
    const col = batchLowestColumn(v);
    const k = v.head.indexOf(col);
    const kx = v.source.columns.indexOf(cx);
    const ky = v.source.columns.indexOf(cy);
    // Each water's value: its one run's, or with draws the median of its draws and the draw nearest it.
    const byRow = new Map();
    for (const u of batchUnits(v, col)) {
      const y = batchValue(v, u.best, k);
      if (y === null) continue;
      if (!byRow.has(u.row)) byRow.set(u.row, []);
      byRow.get(u.row).push({ y, draw: u.draw });
    }
    const points = [];
    for (const [row, list] of byRow) {
      const x = batchTableNumber(cx, v.source.rows[row][kx]);
      const yy = batchTableNumber(cy, v.source.rows[row][ky]);
      if (!Number.isFinite(x) || !Number.isFinite(yy)) continue;
      const s = list.map((d) => d.y).sort((a, b) => a - b);
      const h = (s.length - 1) / 2;
      const value = s.length % 2 ? s[h] : (s[Math.floor(h)] + s[Math.ceil(h)]) / 2;
      const near = list.reduce((a, d) => (Math.abs(d.y - value) < Math.abs(a.y - value) ? d : a), list[0]);
      points.push({ x, y: yy, value, row, draw: near.draw });
    }
    plot.hidden = !points.length;
    if (!points.length) { off(); return; }
    offer(true);
    if (!Plotly.there || state.tab !== 'batch') return;
    const [lo, hi] = lowHigh(points.map((p) => p.value));
    const log = lo > 0 && hi / lo >= 10;
    // One hue, light to dark; on the dark page dark to light: the high values the ones that stand out.
    const scale = RtmLook.shades(hue(0), 6, chartTheme()).map((c, i, a) => [i / (a.length - 1), c]);
    // The key's decades: a value a hair off one (1.0000000000003e-3) still ticked there, the key's range reaching it.
    const ticks = [];
    if (log) for (let e = Math.ceil(Math.log10(lo) - 1e-6); e <= Math.floor(Math.log10(hi) + 1e-6); e++) ticks.push(e);
    const range = log && ticks.length ? { cmin: Math.min(Math.log10(lo), ticks[0]), cmax: Math.max(Math.log10(hi), ticks[ticks.length - 1]) } : {};
    const many = points.length > 2000;
    const what = `${col}${batchLowestOf(v)}${v.draws ? `, the median of its ${batchDrawWord(v)}s` : ''}`;
    // A few waters have their names beside them.
    const { columns, rows } = v.source;
    const { k: by } = batchNaming(v.source);
    const names = by >= 0 && points.length <= PQ_BATCH_NAMED ? points.map((p) => esc(RtmPqWaters.nameOf(columns, by, rows[p.row])).replace(/&quot;/g, '"')) : null;
    const trace = { type: many ? 'scattergl' : 'scatter', mode: names ? 'markers+text' : 'markers', x: points.map((p) => p.x), y: points.map((p) => p.y),
      ...(names ? { text: names, textposition: 'top center', textfont: { size: 10 }, cliponaxis: false } : {}),
      customdata: points.map((p) => [`${batchHoverName(v, p.row, p.draw)}${p.draw !== null ? ' nearest its median' : ''}`, p.row, p.draw, p.value]),
      marker: { size: many ? 5 : 8, color: points.map((p) => (log ? Math.log10(p.value) : p.value)), colorscale: scale, ...range,
        colorbar: colourBar(what, log ? { tickvals: ticks, ticktext: ticks.map((e) => `10<sup>${String(e).replace('-', '\u2212')}</sup>`) } : {}) },
      // (A place in metres of a national grid has seven figures or more.)
      hovertemplate: `${esc(cx)} %{x:.9~g}, ${esc(cy)} %{y:.9~g}<br>${esc(col)} %{customdata[3]:${RtmLook.FIGURES.amount}}<br>%{customdata[0]}<extra></extra>` };
    const layout = baseLayout();
    layout.hovermode = 'closest';
    layout.margin = { l: 70, r: 20, t: 14, b: 48 };
    layout.xaxis.title = { text: cx, font: { size: 11 } };
    layout.yaxis.title = { text: cy, font: { size: 11 } };
    for (const ax of [layout.xaxis, layout.yaxis]) Object.assign(ax, { exponentformat: 'none', separatethousands: false });
    // Two columns named as places: the same scale both ways.
    if (place.test(cx) && place.test(cy)) { layout.yaxis.scaleanchor = 'x'; layout.yaxis.scaleratio = 1; }
    layout.meta = { says: `${what}, by ${cx} and ${cy}` };
    Plotly.react(plot, [trace], layout, PLOT_CONFIG);
    Plotly.Plots.resize(plot);
    batchClickable(plot);
  }

  /**
    The batch kept: the button that keeps the one shown, and the line saying what is kept -- this batch, which the next
    one will be drawn beside, or another, drawn beside this one where it has a result in the same column.
  */
  function pqBatchKeptDraw() {
    const v = pq.batchResult;
    const kept = pq.batchKept;
    const ref = pq.batchRef;
    const keep = $('rtmPqBatchKeep');
    keep.disabled = !v || kept === v;
    redraw(keep, [v && kept === v ? 'Kept' : 'Keep this batch']);
    $('rtmPqBatchKept').hidden = !(kept || ref) || !v;
    if (!v) return;
    const col = batchLowestColumn(v);
    if (ref && !kept) {
      const has = batchRefValues(ref, col);
      $('rtmPqBatchKeptText').textContent = `Beside it, the reference ${ref.name}, ${ref.format}: ${howMany(Object.keys(ref.data).length, 'column')} of `
        + `values${has ? `, ${has.length.toLocaleString('en')} for ${col}` : `; it has none for ${col}, so it is not drawn`}.`;
      return;
    }
    if (!kept) return;
    $('rtmPqBatchKeptText').textContent = kept === v ? 'This batch is kept: the next one you run is drawn beside it.'
      : `Beside it, the batch kept: ${howMany(new Set(kept.runs.map((r) => r.row)).size, 'row')} of ${kept.table}`
        + `${kept.sheet ? `, sheet ${kept.sheet}` : ''}${kept.random ? `, ${kept.draws.toLocaleString('en')} realisations` : kept.draws ? `, ${kept.draws} draws each` : ''}`
        + `${kept.solids ? `, ${howMany(kept.solids.length, 'solid')}` : ''}, with ${batchDatabaseSaid(kept)}`
        + `${batchHas(kept, col) ? '' : `; it has no ${col}, so it is not drawn`}.`;
  }

  /** A row of the batch's table, to click for its water's whole output. */
  const batchPick = (u) => ` class="rtm-pq-batch-pick" data-on-click="rtm:pqBatchLook" data-row="${u.row}" data-draw="${u.draw === null ? '' : u.draw}"`;
  /** A batch chart's points, to click for their water's whole output: each point's row and draw are in its customdata. */
  function batchClickable(plot) {
    if (typeof plot.removeAllListeners === 'function') plot.removeAllListeners('plotly_click');
    plot.on('plotly_click', (ev) => {
      const at = ev && ev.points && ev.points[0] && ev.points[0].customdata;
      if (Array.isArray(at) && Number.isInteger(at[1])) pqBatchLook(at[1], at[2] === undefined ? null : at[2]);
    });
  }

  /*
    ONE WATER OF A BATCH IN FULL: a row of the table or a point of a chart
    clicked, that water is run again -- the input as the batch filled it, the
    same draw, with solids the solid that gave the lowest, or where every run
    was refused the first -- with what PHREEQC prints of it: its species, its
    saturation indices, what each phase did. Only with the database the batch
    ran with, from the batch's own table, which it keeps.
  */
  async function pqBatchLook(row, draw) {
    const v = pq.batchResult;
    if (!v) return;
    if (pq.busy) { setStatus('PHREEQC is busy: look at the water once it is done.', 'warn'); return; }
    if (v.database !== batchDatabaseName() || (v.sum || '') !== batchDatabaseSum()) {
      setStatus(`The batch ran with ${batchDatabaseSaid(v)}: choose it again to look at one of its waters.`, 'warn');
      return;
    }
    const u = batchUnits(v, batchLowestColumn(v)).find((x) => x.row === row && x.draw === draw);
    if (!u) return;
    const run = u.best || u.refused[0] || u.runs[0];
    const drawnNames = v.draws ? v.uncertain.map((d) => d.name) : [];
    const columns = [...v.source.columns, ...drawnNames, ...(v.solids ? ['solid'] : [])];
    const values = [...v.source.rows[row], ...(run.drawn ? run.drawn.map(String) : []), ...(v.solids ? [run.solid] : [])];
    const what = `${batchUnitName(v, row, draw)}${run.solid ? `, ${run.solid}` : ''}`;
    pqBusy(true, `Running ${what} again, for what PHREEQC prints of it…`);
    try {
      const reply = await pqRequest({ type: 'batchOne', database: pqDatabase(), template: v.text, columns, row: values,
        user: batchOutputOf(v.text) });
      pq.batchLook = { row, draw, solid: run.solid, refused: !!reply.refused,
        text: reply.refused ? `PHREEQC refused this run, and said:\n\n${reply.refused}\n\nThe input, as the batch filled it:\n\n${reply.input}\n` : reply.text };
      setStatus(`PHREEQC's output for ${what}${reply.refused ? ': it refused the run, and said why.' : '.'}`, reply.refused ? 'warn' : 'ok');
    } catch (e) {
      if (e.stopped) setStatus(`Stopped before PHREEQC had run ${what} again.`);
      else setStatus(`The water could not be run again: ${e.message}`, 'error');
    } finally {
      pqBusy(false);
    }
    pqBatchLookDraw(true);
  }

  function pqBatchLookDraw(scroll) {
    const look = pq.batchLook;
    const box = $('rtmPqBatchLook');
    box.hidden = !look;
    $('rtmPqBatchLookHint').hidden = !pq.batchResult || !!look;
    if (!look) return;
    $('rtmPqBatchLookTitle').textContent = `PHREEQC's output for ${batchUnitName(pq.batchResult, look.row, look.draw)}${look.solid ? `, ${look.solid}` : ''}`;
    $('rtmPqBatchLookText').textContent = look.text;
    if (scroll) box.scrollIntoView({ block: 'nearest' });
  }

  async function pqBatchLookSave() {
    const look = pq.batchLook;
    if (!look) return;
    const name = `${batchFile(pq.batchResult, `row${look.row + 1}`, look.draw !== null ? `draw${look.draw + 1}` : '')}.txt`;
    saidSaved(await saveBlob(new Blob([look.text], { type: 'text/plain' }), name));
  }

  /**
    Every row the batch ran, each with the table's values the input asked for, with draws the draw and the values drawn,
    what PHREEQC gave and what it said where it refused. With solids: CSV the lowest for each unit and the solids refused
    in it, 'runs' every run, Excel both. The workbook has the spread's numbers on a sheet of their own.
  */
  /**
    A batch's tables as Export saves them, its table's values from its own table: 'main' -- every row, or with solids
    each unit's lowest -- 'runs' with solids, every run; what its input sheet says of it; and 'lost', the headings of
    PHREEQC's numbers where one was asked of a mineral that the database lacks (RtmPqMarks.listed).
  */
  function batchTables(v) {
    const t = v.source;
    const drawnNames = v.draws ? v.uncertain.map((u) => u.name) : [];
    const asked = v.names.filter((n) => !(v.solids && n === 'solid') && !drawnNames.includes(n));
    const cols = t ? asked.map((n) => t.columns.indexOf(n)) : [];
    const given = cols.length ? asked : [];
    // The water's name after its row, where the table has one that the input did not ask for: as the table writes it, 0041.
    const by = t ? batchNaming(t).k : -1;
    const names = by >= 0 && !given.includes(t.columns[by]) ? [t.columns[by]] : [];
    const nameOf = (row) => names.map(() => { const x = t.rows[row][by]; return String(Number(x)) === x ? Number(x) : x; });
    // A heading of PHREEQC's that a column of the table or a value drawn has too, pH say, said as PHREEQC's.
    const outHead = v.head.map((h) => ([...given, ...names, ...drawnNames].includes(h) ? `${h}, PHREEQC` : h));
    const lost = v.lacks ? outHead : [];
    const fromTable = (row) => cols.map((k) => {
      const x = t.rows[row][k];
      return x !== '' && Number.isFinite(Number(x)) ? Number(x) : x;
    });
    const drawHead = v.draws ? [batchDrawWord(v), ...drawnNames] : [];
    const drawValues = (u) => (v.draws ? [u.draw + 1, ...u.drawn] : []);
    const out = (values) => v.head.map((_, k) => (values && values[k] !== undefined ? values[k] : null));
    const col = batchLowestColumn(v);
    let about = `the PHREEQC input each row of ${v.table} was run with, with ${batchDatabaseSaid(v)}`;
    const drawnOf = v.draws && v.uncertain.length ? ` of ${v.uncertain.map((u) => `${u.name} ${u.dist} ${u.x.join(' ')}`).join('; ')}` : '';
    if (v.random) {
      about += `, ${v.draws.toLocaleString('en')} realisations, each a water drawn at random from the ${v.asked.toLocaleString('en')} rows asked for${drawnOf ? ` and its values${drawnOf}` : ''}`
        + `, by Latin hypercube from seed ${v.seed}`;
    } else if (v.draws) about += `, ${v.draws} draws a row${drawnOf} from seed ${v.seed}`;
    if (!v.solids) {
      const head = ['row', ...names, ...given, ...drawHead, ...outHead, 'refused'];
      return { main: { head, rows: v.runs.map((r) => [r.row + 1, ...nameOf(r.row), ...fromTable(r.row), ...drawValues(r), ...out(r.values), r.said]) }, runs: null, about, lost };
    }
    const head = ['row', ...names, ...given, ...drawHead, 'solid', ...outHead, 'refused'];
    const refusedIn = (u) => u.refused.map((r) => `${r.solid}: ${r.said}`).join('; ') || null;
    // With solids for each element, a unit's lowest of every element and the solid that gave it.
    const lowHead = v.groups ? ['row', ...names, ...given, ...drawHead, ...v.groups.flatMap((g) => [`${g.el}: solid`, g.col]), 'refused'] : head;
    const lowest = batchUnits(v, col).map((u) => [u.row + 1, ...nameOf(u.row), ...fromTable(u.row), ...drawValues(u),
      ...(v.groups ? v.groups.flatMap((g, gi) => (u.bests[gi] ? [u.bests[gi].solid, u.bests[gi].values[v.head.indexOf(g.col)]] : [null, null]))
        : [u.best ? u.best.solid : null, ...out(u.best && u.best.values)]), refusedIn(u)]);
    about += v.groups ? `, {solid} each of ${v.groups.map((g) => `${g.el}: ${g.solids.join(', ')}`).join('; ')} in turn, each element's lowest kept in its total`
      : `, {solid} each of ${v.solids.join(', ')} in turn, the lowest kept in ${col}`;
    return { main: { head: lowHead, rows: lowest },
      runs: { head, rows: v.runs.map((r) => [r.row + 1, ...nameOf(r.row), ...fromTable(r.row), ...drawValues(r), r.solid, ...out(r.values), r.said]) }, about, lost };
  }
  /** The batch kept, where there is one and it is not the one shown. */
  const batchKeptBeside = () => (pq.batchKept && pq.batchKept !== pq.batchResult ? pq.batchKept : null);
  /** Whether a batch has a result in column col: an element's total among its groups, or a column of its selected output. */
  const batchHas = (v, col) => (v.groups ? v.groups.some((g) => g.col === col) : v.head.includes(col));
  /** A spread's numbers in the order of batchSpreadRows: waters, smallest, the percentiles, largest, left out. */
  const batchSpreadValues = (x) => [x.n, x.min, x.p5, x.p50, x.p95, x.max, x.none];

  /**
    Every row the batch ran, each with the table's values the input asked for, with draws the draw and the values drawn,
    what PHREEQC gave and what it said where it refused. With solids: CSV the lowest for each unit and the solids refused
    in it, 'runs' every run, Excel both. The workbook has the spread's numbers on a sheet of their own, and where a batch
    is kept beside it, the kept one's table, input and spread too.
  */
  async function pqBatchSave(as) {
    const v = pq.batchResult;
    if (!v) { setStatus('Run a batch first: there is nothing to save yet.', 'warn'); return; }
    const tables = batchTables(v);
    const named = (...parts) => batchFile(v, ...parts);
    // PHREEQC's marks for what is not there are in a file as PHREEQC wrote them, and what they are is said with it.
    const saidFile = (saved, marks) => {
      const said = RtmPqMarks.inFile(marks);
      if (!said) saidSaved(saved);
      else if (saved) setStatus(`${saved.asked ? `Saved as ${saved.name}` : `${saved.name} saved`}. ${said}`, 'ok');
    };
    const csv = async (head, rows, name) => saidFile(await saveBlob(new Blob([`${csvOf({ head, rows })}\n`], { type: 'text/csv' }), name),
      RtmPqMarks.listed(head, rows, tables.lost));
    if (as === 'csv') { await csv(tables.main.head, tables.main.rows, `${named(v.solids ? 'lowest' : '')}.csv`); return; }
    if (as === 'runs') { if (tables.runs) await csv(tables.runs.head, tables.runs.rows, `${named('runs')}.csv`); return; }
    if (as === 'csol' || as === 'csol17') { await pqBatchCsol(v, as === 'csol17'); return; }
    const xlsx = await newWorkbook(`${named()}.xlsx`);
    if (!xlsx) return;
    const sheets = [[v.solids ? 'lowest' : 'batch', tables.main.head, tables.main.rows]];
    if (tables.runs) sheets.push(['runs', tables.runs.head, tables.runs.rows]);
    // The spread of the column chosen; with solids for each element, of every element's lowest, a column each; the kept
    // batch's beside them, where it has them.
    const col = batchLowestColumn(v);
    const kept = batchKeptBeside();
    const beside = batchBeside();
    const cols = v.groups ? v.groups.map((g) => g.col) : [col];
    // The statistics for the fits, the distances and the sensitivity, read first where they are not yet.
    if (!self.SFModel) { batchStats(); try { await pq.statsLoading; } catch (e) { /* without them */ } }
    const mine = cols.map((c) => [`${c}${batchLowestOf(v)}`, batchSpread(v, c), c]).filter(([, x]) => x);
    const theirs = beside ? cols.map((c) => [`${c}, ${beside.kind === 'kept' ? 'the batch kept' : `the reference ${beside.name}`}`, beside.spread(c), c])
      .filter(([, x]) => x) : [];
    const spreads = [...mine, ...theirs];
    if (spreads.length) {
      const names = batchSpreadRows({ ...spreads[0][1], none: Math.max(...spreads.map(([, x]) => x.none)) || 0 }).map(([what]) => what);
      const rows = names.map((what, i) => [what, ...spreads.map(([, x]) => batchSpreadValues(x)[i])]);
      // Each spread's fits; this batch's distance to the one beside, where it has the column.
      const fits = spreads.map(([, x]) => batchFits(x));
      if (fits.some(Boolean)) {
        for (const [what, get] of [['normal fit of the log, mean', (x) => x.normal.mu], ['normal fit of the log, sd', (x) => x.normal.sigma],
          ['skew-normal fit of the log, ξ', (x) => x.skew.xi], ['skew-normal fit of the log, ω', (x) => x.skew.omega],
          ['skew-normal fit of the log, α', (x) => x.skew.alpha], ['the better fit, by Akaike', (x) => x.best]]) {
          rows.push([what, ...fits.map((x) => (x ? get(x) : null))]);
        }
      }
      if (theirs.length && self.SFModel) {
        const ks = mine.map(([, x, c]) => { const b = theirs.find(([, , d]) => d === c); return b ? batchKs(x, b[1]) : null; });
        rows.push(['Kolmogorov–Smirnov D to the one beside', ...ks.map((x) => (x ? x.D : null)), ...theirs.map(() => null)]);
        rows.push(['Kolmogorov–Smirnov p', ...ks.map((x) => (x ? x.p : null)), ...theirs.map(() => null)]);
      }
      sheets.push(['spread', [`over the ${spreads[0][1].over}`, ...spreads.map(([h]) => h)], rows]);
    }
    // What carries each column's spread: every input's ρ with each.
    const sens = cols.map((c) => batchSensitivity(v, c));
    if (sens.some(Boolean)) {
      const order = [];
      for (const x of sens) if (x) for (const r of x.rows) if (!order.some((o) => o.name === r.name)) order.push(r);
      sheets.push(['sensitivity', ['input', 'what it is', ...cols.map((c) => `ρ with ${c}`)],
        order.map((r) => [r.name, r.kind === 'drawn' ? 'a value drawn' : 'a column of the table',
          ...sens.map((x) => { const got = x && x.rows.find((q) => q.name === r.name); return got ? got.rho : null; })])]);
    }
    const all = batchAll(v);
    if (all) {
      const beside = batchBeside();
      const t = batchAllTable(all, batchLimit(), beside ? batchAllBeside(all, beside) : null);
      sheets.push(['elements', t.head, t.rows]);
    }
    for (const [name, head, rows] of sheets) xlsx.writeData(rows.map((r) => r.map((x) => (x === null ? '' : x))), name, { header: head });
    xlsx.writeData(v.text.split('\n').map((ln) => [ln]), 'input', { header: [tables.about] });
    const marked = [[sheets[0][0], tables.main, tables.lost], ...(tables.runs ? [['runs', tables.runs, tables.lost]] : [])];
    if (kept) {
      const k = batchTables(kept);
      xlsx.writeData(k.main.rows.map((r) => r.map((x) => (x === null ? '' : x))), 'kept', { header: k.main.head });
      xlsx.writeData(kept.text.split('\n').map((ln) => [ln]), 'kept input', { header: [k.about] });
      marked.push(['kept', k.main, k.lost]);
    }
    // Which of the numbers are PHREEQC's marks for what is not there, and what each stands for: a sheet of its own.
    const marks = marked.flatMap(([sheet, t, lost]) => RtmPqMarks.listed(t.head, t.rows, lost).map((x) => ({ sheet, ...x })));
    if (marks.length) {
      xlsx.writeData(marks.map((x) => [x.sheet, x.name, x.mark, x.times, RtmPqMarks.standsFor(x.name, x.mark)]), 'no numbers',
        { header: ['sheet', 'column', 'PHREEQC wrote', 'times', 'which is no number, but stands for'] });
    }
    if (v.told.list.length) {
      xlsx.writeData(v.told.list.map((w) => [w.said, w.times, w.first + 1]), 'warnings', { header: ['PHREEQC warned of', 'in how many runs', 'first in row'] });
    }
    saidFile(await saveBlob(await xlsx.save(), `${named()}.xlsx`), marks);
  }

  /*
    A REFERENCE BESIDE THE BATCH: a file of values -- MATLAB (a struct array
    such as SR-Site's and the PSAR's CSOL, a struct of vectors, or vectors),
    CSV or Excel (a column each, named as an element or as a column of the
    batch, as a batch saved as CSV has them), or HDF5 (a dataset an element,
    read as SimpleFunctions.html reads one) -- set beside the batch as a batch
    kept is: its curve grey, its numbers beside, the Kolmogorov–Smirnov
    distance. For the visit; one at a time, in place of a batch kept.
  */
  /** A MAT file's numbers by name: each field of a struct array its values across the array, of a struct its vector; a vector by its name. */
  function batchMatValues(vars) {
    const out = {};
    for (const x of Object.values(vars)) {
      if (x.cls === 'struct' && x.elements.length > 1) {
        for (const f of x.fields) {
          if (out[f]) continue;
          const a = x.elements.map((o) => (o[f] && o[f].cls === 'numeric' && o[f].data.length ? Number(o[f].data[0]) : NaN));
          if (a.some(Number.isFinite)) out[f] = Float64Array.from(a);
        }
      } else if (x.cls === 'struct' && x.elements.length === 1) {
        for (const f of x.fields) {
          const m = x.elements[0][f];
          if (!out[f] && m && m.cls === 'numeric' && m.data.length) out[f] = Float64Array.from(m.data, Number);
        }
      } else if (x.cls === 'numeric' && x.name && !out[x.name] && x.data.length) out[x.name] = Float64Array.from(x.data, Number);
    }
    return out;
  }
  /** A table's columns of numbers by name: those with a number in most of their rows. */
  function batchColumnValues(t) {
    const out = {};
    t.columns.forEach((c, k) => {
      const given = t.rows.map((r) => (r[k] === '' ? NaN : Number(r[k]))).filter(Number.isFinite);
      // Most of its rows numbers, PHREEQC's marks for what is not there among them, which are no values of it.
      const xs = given.filter((x) => RtmPqMarks.given(c, x) !== null);
      if (xs.length && given.length >= t.rows.length / 2) out[c] = Float64Array.from(xs);
    });
    return out;
  }
  async function pqBatchRefChosen(ev) {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    let data = {};
    let format = '';
    let unread = [];
    try {
      if (/\.mat$/i.test(file.name)) {
        await loadPart(SF_IO_SRC, 'what reads MATLAB files', () => self.SFIO);
        // A variable that cannot be read is left out, and why is kept.
        const vars = await self.SFIO.readMat(new Uint8Array(await file.arrayBuffer()));
        data = batchMatValues(vars);
        unread = vars.unread || [];
        format = 'a MATLAB file';
      } else if (/\.(h5|hdf5|hdf)$/i.test(file.name)) {
        await loadPart(SF_IO_SRC, 'what reads HDF5 files', () => self.SFIO);
        // (It has the HDF5 library from its makers, when it first reads one.)
        try { data = (await self.SFIO.readReference(file)).data; } catch (e) {
          throw /h5wasm/.test(e.message) ? new Error(partMissing('what reads HDF5 files (h5wasm)')) : e;
        }
        format = 'an HDF5 file';
      } else {
        const got = await readTable(file);
        // Of a workbook, the first sheet with columns of numbers.
        for (const sheet of got.book ? got.book.SheetNames : []) {
          const d = batchColumnValues(batchTableOf(batchSheetRows(got.book, sheet), file.name));
          if (Object.keys(d).length) { data = d; format = `Excel, sheet ${sheet}`; break; }
        }
        if (!got.book) {
          data = batchColumnValues(batchTableOf(got.rows, file.name));
          format = 'a table';
        }
      }
      if (!Object.keys(data).length) throw new Error(`it has no column or field of numbers${unread.length ? ` (${unread.slice(0, 2).join('; ')})` : ''}`);
    } catch (e) {
      // (What names the file already says by itself what is wrong with it.)
      setStatus(e.message.startsWith(file.name) ? e.message : `${file.name} could not be read as a reference: ${e.message}`, 'error');
      return;
    }
    pq.batchRef = { name: file.name, format, data };
    pq.batchKept = null;
    pqBatchDraw();
    const v = pq.batchResult;
    const cols = v ? (v.groups ? v.groups.map((g) => g.col) : v.head) : [];
    const matched = cols.filter((c) => batchRefValues(pq.batchRef, c));
    setStatus(`${file.name}, ${format}, is beside the batch for this visit${matched.length ? `: values for ${listOf(matched)}`
      : v ? ', though it has values for none of the batch\'s columns' : ': run a batch to see it beside'}.`, matched.length || !v ? 'ok' : 'warn');
  }

  /*
    A BATCH AS A CSOL FILE: with solids for each element, the MATLAB file
    SR-Site and the PSAR kept their solubility limits in, for the transport
    calculations to read -- a struct array CSOL(1×N), N the rows, draws or
    realisations, each with one scalar field per element, its lowest, in
    mol/kgw; written by SimpleFunctions.html's own writer (sf-io.js). A unit
    with no number for an element -- every solid refused, or the pH not
    held -- has NaN there, and the status line counts them. With the rest,
    also the elements those files gave no limit, 1e17 throughout.
  */
  async function pqBatchCsol(v, rest) {
    if (!v.groups) {
      setStatus('A CSOL file has a field for each element: list the solids under each element first, as U: UO2:2H2O(am), Coffinite.', 'warn');
      return;
    }
    try {
      await loadPart(SF_IO_SRC, 'what writes a MATLAB file', () => self.SFIO);
    } catch (e) {
      setStatus(asSentence(e.message), 'error');
      return;
    }
    const units = batchUnits(v, v.groups[0].col);
    const n = units.length;
    // A field's name as MATLAB takes it: an element's symbol as it is, a valence state's, S(6), as S_6.
    const fields = v.groups.map((g) => g.el.replace(/[^A-Za-z0-9_]+/g, '_').replace(/_+$/, ''));
    const columns = v.groups.map((g, gi) => {
      const k = v.head.indexOf(g.col);
      return Float64Array.from(units, (u) => {
        return batchValue(v, u.bests[gi], k) ?? NaN;
      });
    });
    const gaps = v.groups.map((g, gi) => [g.el, columns[gi].filter((x) => Number.isNaN(x)).length]).filter(([, k]) => k);
    if (rest) {
      for (const el of CSOL_UNLIMITED) {
        if (fields.includes(el)) continue;
        fields.push(el);
        columns.push(new Float64Array(n).fill(1e17));
      }
    }
    const bytes = self.SFIO.writeMatStructArray('CSOL', fields, columns, n, 'rtm.html');
    const saved = await saveBlob(new Blob([bytes], { type: 'application/x-matlab-data' }), `${batchFile(v, 'CSOL')}.mat`);
    if (!saved) return;
    const word = v.draws ? batchDrawWord(v) : 'row';
    setStatus(`${saved.asked ? `Saved as ${saved.name}` : `${saved.name} saved`}: CSOL(1×${n}), a ${word} each, ${fields.length} fields in mol/kgw`
      + `${rest ? `, ${CSOL_UNLIMITED.filter((el) => !v.groups.some((g) => g.el === el)).length} of them without a limit, 1e17` : ''}`
      + `${gaps.length ? `; NaN where a ${word} has no number: ${gaps.map(([el, k]) => `${el} ${k.toLocaleString('en')}`).join(', ')}` : ''}.`,
    gaps.length ? 'warn' : 'ok');
  }

  /*
    A BATCH AS ONE PAGE, to keep or send: what was run -- the table, the rows,
    the database, PHREEQC's version, the solids, the values drawn, the input in
    full, and the batch kept beside it -- what came back -- the note, the
    spread's numbers, the solids and the rows as the tab shows them, its click
    handles left out -- and its charts as drawn, live, plotly.js in the file
    where it can be read, as a chart's own page has it. What is the batch's is
    escaped: the text as HTML, the charts as JSON written for a script.
  */
  async function pqBatchReport() {
    const v = pq.batchResult;
    if (!v) { setStatus('Run a batch first: there is nothing to report yet.', 'warn'); return; }
    const lib = await plotlyForPage();
    const c = themeColors();
    const col = batchLowestColumn(v);
    const kept = batchKeptBeside();
    const chosen = (id) => { const sel = $(id); return sel && sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : ''; };
    // The charts as the tab draws them, those it shows.
    // The tables as the tab shows them, without what makes their rows clickable there.
    const bare = (el) => {
      const copy = el.cloneNode(true);
      for (const tr of copy.querySelectorAll('[data-on-click]')) {
        for (const a of ['data-on-click', 'data-row', 'data-draw', 'data-col']) tr.removeAttribute(a);
        tr.classList.remove('rtm-pq-batch-pick');
      }
      for (const b of copy.querySelectorAll('button')) b.replaceWith(b.textContent);
      return copy;
    };
    const stats = $('rtmPqBatchSpread').hidden ? '' : $('rtmPqBatchStats').outerHTML;
    const allTable = $('rtmPqBatchAll').hidden ? '' : bare($('rtmPqBatchAllTable')).outerHTML;
    const charts = [
      [`Every element, the lowest of each ${v.draws ? batchDrawWord(v) : 'row'}`, 'rtmChartPqBatchAll', 380, allTable],
      [`The spread of ${col}${batchLowestOf(v)}`, 'rtmChartPqBatch', 340, stats],
      [$('rtmPqBatchSensTitle').textContent, 'rtmChartPqBatchSens', Math.round($('rtmChartPqBatchSens').getBoundingClientRect().height) || 360,
        `<p class="note">${esc($('rtmPqBatchSensNote').textContent)}</p>`],
      [`${col} against ${chosen('rtmPqBatchX')}`, 'rtmChartPqBatchX', 360, ''],
      [`The map over ${chosen('rtmPqBatchMapX')} and ${chosen('rtmPqBatchMapY')}`, 'rtmChartPqBatchMap', 480, ''],
    ].map(([title, id, tall, after]) => {
      const plot = $(id);
      if (!plot || plot.hidden || plot.closest('[hidden]') || !plot.data || !plot.data.length) return null;
      const { width, height, ...rest } = plot.layout || {};
      return { title, tall, after, data: scriptJson(plot.data), layout: scriptJson({ ...rest, autosize: true }) };
    }).filter(Boolean);
    const [refused, lost] = batchBad(v);
    const rowsRun = new Set(v.runs.map((r) => r.row)).size;
    const settings = [
      ['Table', `${v.table}${v.sheet ? `, sheet ${v.sheet}` : ''}, ${howMany(v.source.rows.length, 'row')}`],
      ['Rows', `${v.rowsSpec || 'all'}: ${howMany(rowsRun, 'row')} run${v.stopped ? ', then stopped' : ''}`],
      ['Database', batchDatabaseSaid(v)],
      ['PHREEQC', v.version],
      ['Solids', v.groups ? v.groups.map((g) => `${g.el}: ${g.solids.join(', ')}`).join('; ') : v.solids ? v.solids.join(', ') : 'none'],
      ...(v.random ? [['Waters', `drawn at random from the ${v.asked.toLocaleString('en')} rows asked for, by Latin hypercube`],
        ['Realisations', `${v.draws.toLocaleString('en')}, from seed ${v.seed}`]] : []),
      ...(v.draws && v.uncertain.length ? [['Uncertain', v.uncertain.map((u) => `${u.name} ${u.dist} ${u.x.join(' ')}`).join('; ')]] : []),
      ...(v.draws && !v.random ? [['Draws', `${v.draws} a row, from seed ${v.seed}`]] : []),
      [v.solids && !v.groups ? 'Lowest in' : 'Spread of', col],
      ['Runs', `${howMany(v.runs.length, 'run')} in ${v.seconds.toFixed(1)} s, ${refused.toLocaleString('en')} refused`
        + `${lost ? `, ${lost.toLocaleString('en')} lost, as PHREEQC broke down on ${lost === 1 ? 'it' : 'them'} twice` : ''}`],
      ...v.told.list.map((w) => ['PHREEQC warned of', `${w.said} In ${w.times.toLocaleString('en')} of ${howMany(v.runs.length, 'run')}, ${w.times > 1 ? 'the first of them ' : ''}${batchRowName(v, w.first)}.`]),
    ];
    const out = bare($('rtmPqBatchOut'));
    const name = batchFile(v, 'report');
    const title = `A batch over ${v.table}${v.sheet ? `, sheet ${v.sheet}` : ''}`;
    const day = new Date().toISOString().slice(0, 10);
    const version = Plotly.version;
    const config = scriptJson({ ...PAGE_CONFIG, toImageButtonOptions: { filename: name } });
    const library = !charts.length ? '' : lib && lib.text ? `<script>\n${lib.text}\n</script>`
      : lib ? `<script src="${esc(lib.src)}"${lib.integrity ? ` integrity="${esc(lib.integrity)}" crossorigin="anonymous"` : ''}></script>` : '';
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
  html, body { margin: 0; background: ${esc(c.surface)}; color: ${esc(c.text)}; }
  body { font: 14px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 1200px; margin: 0 auto; padding: 16px; }
  h1 { font-size: 18px; font-weight: 600; margin: 0 0 4px; }
  h2 { font-size: 15px; font-weight: 600; margin: 24px 0 6px; }
  h3 { font-size: 13px; font-weight: 600; margin: 16px 0 4px; }
  p { margin: 0 0 8px; }
  .note { opacity: 0.8; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 3px 18px; margin: 0 0 10px; }
  dt { opacity: 0.75; }
  dd { margin: 0; }
  table { border-collapse: collapse; font-size: 12px; margin: 6px 0 12px; }
  th, td { padding: 2px 12px 2px 0; text-align: left; font-variant-numeric: tabular-nums; }
  thead th, thead td { border-bottom: 1px solid ${esc(c.grid)}; font-weight: 600; }
  td.rtm-pq-batch-error { border-left: 3px solid #e0731d; padding-left: 6px; }
  caption { text-align: left; font-weight: 600; padding-bottom: 4px; }
  .chart { width: 100%; }
  details { margin: 6px 0 10px; }
  summary { cursor: pointer; }
  pre { white-space: pre; overflow: auto; max-height: 420px; font: 12px/1.4 ui-monospace, Menlo, Consolas, monospace; }
  .made { margin-top: 18px; font-size: 12px; opacity: 0.7; }
</style>
</head>
<body>
<main>
<h1>${esc(title)}</h1>
<p class="note">${esc([$('rtmPqBatchNote').textContent, $('rtmPqBatchNone').textContent].filter(Boolean).join(' '))}</p>
<h2>What was run</h2>
<dl>${settings.map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join('')}</dl>
<details><summary>The PHREEQC input each row was run with</summary><pre>${esc(v.text)}</pre></details>
${kept ? `<p>${esc($('rtmPqBatchKeptText').textContent)}</p>
<details><summary>The kept batch's input</summary><pre>${esc(kept.text)}</pre></details>
` : pq.batchRef ? `<p>${esc($('rtmPqBatchKeptText').textContent)}</p>
` : ''}<h2>What came back</h2>
${charts.map((ch, i) => `<h3>${esc(ch.title)}</h3>\n<div class="chart" id="chart${i}" style="height:${ch.tall}px"></div>${ch.after ? `\n${ch.after}` : ''}`).join('\n')}
${!charts.length ? `${allTable}${stats}` : ''}
<h3>The rows${v.solids ? ', each with the solid that gave the lowest' : ''}</h3>
${out.innerHTML}
<p class="made">Saved from Reactive Transport, https://kvotab.se/rtm.html, on ${day}: PHREEQC ${esc(v.version)} with ${esc(batchDatabaseSaid(v))}${
  charts.length ? `; the charts drawn by plotly.js ${esc(version)} (MIT licence)${lib && lib.text ? ', which is in this file' : lib ? `, which this page loads from ${esc(new URL(lib.src).host)}` : ''}` : ''}.</p>
</main>
${library}
${charts.length ? `<script>\n${charts.map((ch, i) => `Plotly.newPlot('chart${i}', ${ch.data}, ${ch.layout}, ${config});`).join('\n')}\n</script>` : ''}
</body>
</html>
`;
    const saved = await saveBlob(new Blob([html], { type: 'text/html' }), `${name}.html`);
    if (!saved) return;
    if (!charts.length || (lib && lib.text)) setStatus(`Saved ${saved.name}: the batch as one page, to open in any browser.`, 'ok');
    else setStatus(`Saved ${saved.name}, linking plotly.js: it could not be read to go into the file, so the page needs the internet to draw its charts.`, 'warn');
  }

  /*
    A BATCH'S INPUT AS A FILE: the PHREEQC input, its settings above it as
    comments -- "# Solids: Calcite, Gypsum" -- so that the file is PHREEQC input
    still. Opened, the settings fill their fields, each the file does not give
    left empty, and leave the text; the table and the database it was saved
    with, which the page cannot open for it, are said where they are not the
    ones open. Saved, the settings are written afresh from the fields, any
    pasted into the text dropped, so that a file saved twice has them once.
  */
  const BATCH_HEAD = '# rtm.html batch settings:';
  const BATCH_KEYS = [['Table', null], ['Database', null], ['Rows', 'rows'], ['Waters', 'waters'], ['Realisations', 'realisations'],
    ['Solids', 'solids'], ['Uncertain', 'uncertain'], ['Draws', 'draws'], ['Seed', 'seed'], ['Lowest in', 'lowest'], ['Against', 'against'],
    ['Share above', 'limit']];
  /** The settings a batch input starts with, "# Key: value" among its first comments ("Spread of" read as "Lowest in"), and its text without them. */
  function batchSettingsOf(text) {
    const settings = {};
    const keep = [];
    let head = true;
    for (const line of String(text).replace(/\r\n?/g, '\n').split('\n')) {
      if (head && !/^\s*(#|$)/.test(line)) head = false;
      if (head) {
        if (line.trim() === BATCH_HEAD) continue;
        const m = /^\s*#\s*(Table|Database|Rows|Waters|Realisations|Solids|Uncertain|Draws|Seed|Lowest in|Spread of|Against|Share above)\s*:\s*(.*?)\s*$/i.exec(line);
        if (m) {
          const said = m[1].toLowerCase() === 'spread of' ? 'lowest in' : m[1].toLowerCase();
          settings[BATCH_KEYS.find(([k]) => k.toLowerCase() === said)[0]] = m[2];
          continue;
        }
      }
      keep.push(line);
    }
    // The blank lines the settings stood among, at the top, go with them.
    while (keep.length && !keep[0].trim()) keep.shift();
    return { settings, text: keep.join('\n') };
  }
  /** The database the batch runs with, by name; and the checksum by which it is told from another of its name, '' where it is none of the reader's own. */
  const batchDatabaseName = () => (pqDatabase() || { name: 'phreeqc.dat' }).name;
  const batchDatabaseSum = () => (pqDatabase() || { sum: '' }).sum;
  /** The database that a batch, or a rebuild of waters, was run with, as a record names it. */
  const batchDatabaseSaid = ({ database, sum }) => RtmDatabases.named(database, sum);
  /** The table open, as a batch input's settings name it. */
  const batchTableName = (t) => (t ? `${t.name}${t.sheet ? `, sheet ${t.sheet}` : ''}` : '');

  async function pqBatchInputChosen(ev) {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    let read;
    try {
      read = await RtmFiles.read(file, { what: 'an input for PHREEQC' });
    } catch (e) {
      setStatus(e.message, 'error');
      return;
    }
    if (RtmFiles.phreeqcOf(read.text) === 'database') {
      setStatus(`${file.name} is a database of PHREEQC's, not an input for it: open it under Database.`, 'warn');
      return;
    }
    pqBatchTakeInput({ name: file.name, text: read.text }, read.older ? ` ${RtmFiles.olderSaid([file.name])}` : '');
  }
  /** Whether an input for PHREEQC is a batch's: it has a {name} to fill in, or the settings of one above it. */
  const isBatchInput = (text) => batchNames(text).length > 0 || Object.keys(batchSettingsOf(text).settings).length > 0;
  /** An input as the batch's, with the settings above it, opened with its button or dropped on the page; `more`, what else is said of it. */
  async function pqBatchTakeInput({ name, text: whole }, more = '') {
    const { settings, text } = batchSettingsOf(whole);
    const asked = RtmDatabases.readName(settings.Database || '');
    if (state.tab !== 'batch') showTab('batch');
    // An input saved with the Simple Functions' database: made again, the page having all it takes.
    if (asked.name === SF_DB_NAME && pq.db !== SF_DB_NAME && !pq.busy) {
      pqBusy(true, "Making the Simple Functions' database for PHREEQC…");
      try { await pqSfDatabase(); } catch (e) { /* said below, the database not being the one open */ } finally { pqBusy(false); }
    }
    pqPut('batch', text, pq.batchMade);
    pq.batchStarter = null;
    for (const [key, field] of BATCH_KEYS) if (field) pq.batch[field] = settings[key] || '';
    pq.batch.waters = /random/i.test(pq.batch.waters) ? 'random' : 'each';
    pqSave();
    pqBatchRender();
    infoRefresh();
    // The column's name as the result's bar has it: Lowest in with solids, Spread of without.
    const said = (k) => (k === 'Lowest in' && !pq.batch.solids.trim() ? 'Spread of' : k);
    const given = BATCH_KEYS.filter(([k, f]) => f && settings[k]).map(([k]) => said(k));
    const other = [];
    if (settings.Table && settings.Table !== batchTableName(pq.batchTable)) other.push(`the table ${settings.Table}`);
    if (asked.name && asked.name !== batchDatabaseName()) other.push(`the database ${settings.Database}`);
    else if (asked.sum && asked.sum !== RtmDatabases.short(batchDatabaseSum())) other.push(`another ${asked.name} than the one in use, that with the SHA-256 ${asked.sum}`);
    setStatus(`${name ? `${name} opened: the input` : 'The input that was in the model text is the batch\'s'}${given.length ? ` and its ${given.join(', ')}` : ''}.`
      + `${other.length ? ` It was saved for ${other.join(' and ')}; have ${other.length > 1 ? 'them' : 'it'} open before running.` : ''}${more}`,
    other.length ? 'warn' : 'ok');
  }

  async function pqBatchSaveInput() {
    const text = batchSettingsOf(pq.batch.text).text.replace(/\s+$/, '');
    if (!text.trim()) { setStatus('Write or open an input first: there is nothing to save yet.', 'warn'); return; }
    const t = pq.batchTable;
    const values = { Table: batchTableName(t), Database: batchDatabaseSaid({ database: batchDatabaseName(), sum: batchDatabaseSum() }) };
    for (const [key, field] of BATCH_KEYS) if (field) values[key] = pq.batch[field];
    values.Waters = pq.batch.waters === 'random' ? 'drawn at random' : '';
    if (pq.batch.waters !== 'random') values.Realisations = '';
    const said = (k) => (k === 'Lowest in' && !pq.batch.solids.trim() ? 'Spread of' : k);
    const head = [BATCH_HEAD, ...BATCH_KEYS.filter(([k]) => values[k]).map(([k]) => `# ${said(k)}: ${values[k]}`)];
    const name = fileName(['batch', 'input'], t ? RtmNames.stem(t.name) : undefined);
    saidSaved(await saveBlob(new Blob([`${head.join('\n')}\n\n${text}\n`], { type: 'text/plain' }), `${name}.txt`));
  }

  /*
    THE SIMPLE FUNCTIONS ON PHREEQC: the batch set up to run SKB's Simple
    Functions -- the solubility limits of 20 elements that SimpleFunctions.html
    calculates -- through PHREEQC, from that page's own data (sf-data.js,
    sf-model.js) by rtm-sf-phreeqc.js, all read the first time: the database,
    phreeqc.dat with the Simple Functions' species and solids put in, opened
    as one of the visit's and chosen, and made again on the next visit where
    it was the one chosen; the input for Version A or B; each element's
    solids; and, drawn, the constants to draw. The table open is used where
    it has the columns the version needs, with none open the Simple
    Functions' reference waters; where some rows lack a value the version
    needs, Rows asks for the others.
  */
  const SF_DB_NAME = 'phreeqc.dat with Simple Functions (SR-Site)';
  const SF_SCRIPTS = [['SFData', 'simplefunctions/js/sf-data.js?v=20260925'], ['SFModel', 'simplefunctions/js/sf-model.js?v=20261223'],
    ['RtmSfPhreeqc', 'rtm/js/rtm-sf-phreeqc.js?v=20261114c']];
  const SF_TABLE = "Simple Functions' reference waters (TR-10-61)";
  /** SimpleFunctions.html's file reader and writer, for a batch's MATLAB or HDF5 reference and its CSOL file: at the
      stamp SimpleFunctions.html loads it with, as SFData's and SFModel's are, so that a new copy reaches both pages. */
  const SF_IO_SRC = 'simplefunctions/js/sf-io.js?v=20261223';
  /** The elements SR-Site's and the PSAR's CSOL files gave no solubility limit, 1e17 in every realisation. */
  const CSOL_UNLIMITED = ['Ac', 'C', 'Ca', 'Cd', 'Cl', 'Cs', 'Eu', 'H', 'I', 'Mo', 'Rn'];
  /** What each column the Simple Functions read holds, in words. */
  const SF_COLUMN = { pH: 'pH', Ca: 'calcium', Na: 'sodium', Cl: 'chloride', SO4: 'sulphate', Si: 'silicon', HCO3: 'free HCO3-',
    Eh: 'Eh (mV)', Fe: 'iron' };

  /** The Simple Functions' data, the converter and phreeqc.dat's text, loaded the first time; the definitions made once. */
  async function pqSfReady() {
    await loadPart(PHREEQC_DAT_SRC, 'PHREEQC\'s database phreeqc.dat', () => self.PHREEQC_DAT);
    for (const [name, src] of SF_SCRIPTS) await loadPart(src, 'the data of the Simple Functions', () => self[name]);
    if (!pq.sfBuilt) pq.sfBuilt = self.RtmSfPhreeqc.build(self.SFData.SRSITE, self.SFModel, self.PHREEQC_DAT, RtmModel.ATOMIC_WEIGHTS);
    return pq.sfBuilt;
  }

  /** The database: made and read into PHREEQC once a visit, one of the visit's databases, and chosen. */
  async function pqSfDatabase() {
    const built = await pqSfReady();
    if (!pq.opened.has(SF_DB_NAME)) {
      const text = self.RtmSfPhreeqc.database(self.PHREEQC_DAT, built);
      await pqRequest({ type: 'load', database: { name: SF_DB_NAME, text } });
      pq.opened.set(SF_DB_NAME, { text });
    }
    pq.db = SF_DB_NAME;
    pq.dbPicks++;
    pq.missingDb = null;
    pqRenderDatabases();
    pqSave();
    return built;
  }

  /** Rows counted from 1 as Rows writes them: 1-8, 12. */
  function batchRowsText(rows) {
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      let j = i;
      while (j + 1 < rows.length && rows[j + 1] === rows[j] + 1) j++;
      out.push(j > i ? `${rows[i] + 1}-${rows[j] + 1}` : `${rows[i] + 1}`);
      i = j;
    }
    return out.join(', ');
  }

  /** The Simple Functions' ways ticked in their menu: the pH read as a concentration, the water kept as it is. */
  function sfChoices() {
    return { pHm: pq.batch.sfPh === 'conc', kept: pq.batch.sfWater === 'kept' };
  }

  /** The menu's ticks as the choices are. */
  function pqSfMenuRender() {
    const as = sfChoices();
    $('rtmPqBatchSfPh').setAttribute('aria-checked', String(as.pHm));
    $('rtmPqBatchSfKept').setAttribute('aria-checked', String(as.kept));
  }

  /**
    One of the Simple Functions' ways ticked or not. Where the batch is still what the menu set up -- its input as the
    menu wrote it, for the table open -- the input is written again at once with the way as now ticked; otherwise the
    menu sets the batch up so from its next use.
  */
  async function pqBatchSfAs(which) {
    if (pq.busy) return;
    const was = sfChoices();
    let built = null, cols = null;
    if (pq.batch.sfVersion && pq.batch.text.trim()) {
      try {
        built = await pqSfReady();
        const t = pq.batchTable || batchTableOf(self.RtmSfPhreeqc.referenceRows(self.SFData.TR1061_WATERS), SF_TABLE);
        cols = self.RtmSfPhreeqc.columnsOf(self.SFModel, t.columns).cols;
      } catch (e) { built = null; }
    }
    const opts = (as) => ({ version: pq.batch.sfVersion, drawn: pq.batch.sfDrawn === 'yes', cols, ...as });
    const same = built && cols && self.RtmSfPhreeqc.input(built, opts(was)) === pq.batch.text;
    if (which === 'ph') pq.batch.sfPh = was.pHm ? '' : 'conc';
    else pq.batch.sfWater = was.kept ? '' : 'kept';
    const now = sfChoices();
    const said = which === 'ph'
      ? (now.pHm ? 'reads the pH as the Simple Functions read it, [H+] = 10^-pH' : 'reads the pH as PHREEQC reads it, as the activity of H+')
      : (now.kept ? 'keeps the water as it is, each solid\'s limit from its saturation index, no solid dissolving into it'
        : 'lets each solid dissolve into the water, which it changes');
    if (same) {
      pq.batch.text = self.RtmSfPhreeqc.input(built, opts(now));
      pqSave();
      pqBatchRender();
      setStatus(`The batch now ${said}: its input is written again, as the menu set it up, Version ${pq.batch.sfVersion}.`, 'ok');
    } else {
      pqSave();
      pqSfMenuRender();
      setStatus(`When the Simple Functions menu next sets the batch up, the batch ${said}.`, 'ok');
    }
    infoRefresh();
  }

  /** The Simple Functions' reference waters as the batch's table. */
  async function pqBatchSfWaters() {
    if (pq.busy) return;
    try {
      await pqSfReady();
    } catch (e) {
      setStatus(`The Simple Functions' waters could not be read: ${e.message}`, 'error');
      return;
    }
    tablesChosen++;
    pq.batchTable = batchTableOf(self.RtmSfPhreeqc.referenceRows(self.SFData.TR1061_WATERS), SF_TABLE);
    pq.batchStarter = null;
    pq.batch.rows = '';
    pqSave();
    pqBatchRender();
    infoRefresh();
    setStatus(`${SF_TABLE}: ${pq.batchTable.rows.length} waters, table A-1. Version A runs those with an Eh.`, 'ok');
  }

  /**
    The batch set up as the Simple Functions, Version A or B, the constants as they are or drawn: the database chosen,
    the input, the solids and what to draw; the table open, or the reference waters where none is.
  */
  async function pqBatchSf(version, drawn) {
    if (pq.busy) return;
    pqBusy(true, "Making the Simple Functions' database for PHREEQC…");
    let built;
    try {
      built = await pqSfDatabase();
    } catch (e) {
      if (e.stopped) setStatus('Stopped: the batch is as it was, and so is its database.');
      else setStatus(`The Simple Functions could not be set up: ${e.message}`, 'error');
      return;
    } finally {
      pqBusy(false);
    }
    const P = self.RtmSfPhreeqc;
    const fresh = !pq.batchTable;
    if (fresh) pq.batchTable = batchTableOf(P.referenceRows(self.SFData.TR1061_WATERS), SF_TABLE);
    const t = pq.batchTable;
    const { cols, missingA, missingB } = P.columnsOf(self.SFModel, t.columns);
    const missing = version === 'A' ? missingA : missingB;
    if (missing.length) {
      pqBatchRender();
      setStatus(`${batchTableName(t)} has no column for ${listOf(missing.map((k) => SF_COLUMN[k] || k))}, which Version ${version} `
        + 'needs: name the columns as the Simple Functions read them, pH, Eh (mV), [HCO3-] (m), [Ca]tot (m) and the like.', 'error');
      return;
    }
    const as = sfChoices();
    pqHold('batch', pq.batchMade);
    pq.batch.text = P.input(built, { version, drawn, cols, ...as });
    pq.batchMade = pq.batch.text;
    pq.batch.sfVersion = version;
    pq.batch.sfDrawn = drawn ? 'yes' : '';
    pq.batchStarter = null;
    pq.batch.solids = P.solidsSpec(built);
    pq.batch.uncertain = drawn ? P.uncertainSpec(built) : '';
    // Drawn as the Simple Functions draw: realisations, each a water at random and its constants, as many as the rows
    // unless said otherwise; as they are, each water once.
    pq.batch.waters = drawn ? 'random' : 'each';
    // The rows with every value the version needs; where that is not all of them, Rows asks for those.
    const need = ['pH', 'Ca', 'Na', 'Cl', 'SO4', 'Si', 'HCO3', ...(version === 'A' ? ['Eh', 'Fe'] : [])].map((k) => t.columns.indexOf(cols[k]));
    const whole = t.rows.map((r, i) => (need.every((c) => r[c] !== '' && Number.isFinite(Number(r[c]))) ? i : -1)).filter((i) => i >= 0);
    let rowsSaid = '';
    if (whole.length < t.rows.length) {
      pq.batch.rows = batchRowsText(whole);
      rowsSaid = ` Rows: the ${whole.length} of ${t.rows.length} with ${version === 'A' ? 'an Eh, iron and ' : ''}every value the version needs.`;
    } else if (t.name === SF_TABLE || typeof batchRowsAsked(pq.batch.rows, t.rows.length) === 'string') pq.batch.rows = '';
    pqSave();
    pqBatchRender();
    infoRefresh();
    const asked = batchRowsAsked(pq.batch.rows, t.rows.length);
    const nSolids = built.elements.reduce((a, e) => a + e.solids.length, 0);
    const units = !Array.isArray(asked) ? 0 : drawn ? batchWhole(pq.batch.realisations, 1, asked.length) || asked.length : asked.length;
    const runs = units * nSolids;
    const ways = [as.pHm && 'the pH read as a concentration', as.kept && 'the water kept as it is'].filter(Boolean);
    setStatus(`The batch is set up as the Simple Functions' Version ${version}: the database ${SF_DB_NAME}; `
      + `${nSolids} solids for the ${built.elements.length} elements, each element's lowest kept`
      + `${ways.length ? `, ${listOf(ways)}, as the Simple Functions take them` : ''}; `
      + `${drawn ? `the ${P.uncertainSpec(built).split(';').length} constants drawn by Latin hypercube, ${units.toLocaleString('en')} realisations, `
        + 'each a water drawn at random' : 'the constants as they are'}; `
      + `${batchTableName(t)}${fresh ? ', there being no table open' : ''}, ${runs.toLocaleString('en')} runs.${rowsSaid}`, 'ok');
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    // A batch over a table of waters.
    'rtm:pqBatchOpen': () => $('rtmPqBatchFile').click(),
    'rtm:mixPanel': () => { mixPanel(); },
    'rtm:mixOpen': () => $('rtmMixFile').click(),
    'rtm:mixFileChosen': (ev) => { mixFileChosen(ev); },
    'rtm:mixExample': () => { mixExample(); },
    'rtm:mixSettings': () => mixSettings(),
    'rtm:mixRun': (ev) => { mixRun(ev); },
    'rtm:mixUse': (ev, el) => mixUse(el.dataset.use),
    'rtm:mixSave': () => { mixSave(); },
    'rtm:pqBatchFileChosen': (ev) => { pqBatchFileChosen(ev); },
    'rtm:batchExample': () => batchExample(),
    'rtm:pqBatchSheet': (ev, el) => {
      const t = pq.batchTable;
      if (!t || !t.book) return;
      tablesChosen++;
      pq.batchTable = batchTableOf(batchSheetRows(t.book, el.value), t.name, { book: t.book, sheets: t.sheets, sheet: el.value });
      pq.batchRebuilt = null;
      mixReport(null);
      // The start the page wrote, not yet touched, follows the sheet.
      if (pq.batchStarter && pq.batch.text === pq.batchStarter && pq.batchTable.columns.length) {
        startBatch(pq.batchTable.columns);
      }
      pqBatchRender();
    },
    // As it is typed: the text is kept, whatever is drawn again meanwhile, and what there is to say of it follows.
    'rtm:pqBatchTyped': () => {
      pq.batch.text = takeField('rtmPqBatchText');
      pqSave();
      pqLookSoon('batch');
    },
    'rtm:pqBatchSettings': () => {
      pq.batch.text = takeField('rtmPqBatchText');
      pq.batch.rows = takeField('rtmPqBatchRows').trim();
      pq.batch.waters = $('rtmPqBatchWaters').value === 'random' ? 'random' : 'each';
      pq.batch.realisations = takeField('rtmPqBatchRealisations').trim();
      pq.batch.solids = takeField('rtmPqBatchSolids').trim();
      pq.batch.uncertain = takeField('rtmPqBatchUncertain').trim();
      pq.batch.draws = takeField('rtmPqBatchDraws').trim();
      pq.batch.seed = takeField('rtmPqBatchSeed').trim();
      pqSave();
      pqBatchRender();
      infoRefresh();
    },
    // The batch as one page: what was run, what came back, its charts.
    'rtm:pqBatchReport': () => { pqBatchReport(); },
    // A batch kept, for the next ones to be drawn beside; let go.
    'rtm:pqBatchKeep': () => {
      if (!pq.batchResult) return;
      pq.batchKept = pq.batchResult;
      pq.batchRef = null;
      pqBatchDraw();
      setStatus('This batch is kept: the next one you run is drawn beside it.', 'ok');
    },
    'rtm:pqBatchForget': () => { pq.batchKept = null; pq.batchRef = null; pqBatchDraw(); },
    'rtm:pqBatchRefOpen': () => $('rtmPqBatchRefFile').click(),
    'rtm:pqBatchRefChosen': (ev) => { pqBatchRefChosen(ev); },
    'rtm:pqBatchView': (ev, el) => { pq.batch.view = el.value; pqSave(); pqBatchSpread(); },
    'rtm:pqBatchFit': (ev, el) => { pq.batch.fit = el.checked ? 'yes' : ''; statsAgain(); pqSave(); pqBatchSpread(); },
    'rtm:pqBatchSensTop': (ev, el) => { pq.batch.sensTop = el.value; pqSave(); pqBatchSens(); },
    // One water of the batch in full, from a row of its table; saved; put away.
    'rtm:pqBatchLook': (ev, el) => { pqBatchLook(Number(el.dataset.row), el.dataset.draw === '' ? null : Number(el.dataset.draw)); },
    'rtm:pqBatchLookSave': () => { pqBatchLookSave(); },
    'rtm:pqBatchLookClose': () => { pq.batchLook = null; pqBatchLookDraw(false); },
    // The two columns the map is drawn over; '-' for none.
    'rtm:pqBatchMapAxes': () => {
      pq.batch.mapX = $('rtmPqBatchMapX').value;
      pq.batch.mapY = $('rtmPqBatchMapY').value;
      pqSave();
      pqBatchMap();
    },
    // What the second chart draws the result against.
    'rtm:pqBatchX': (ev, el) => {
      pq.batch.against = el.value;
      pqSave();
      pqBatchAgainst();
    },
    // What the waters are named by: a column of the table, or the row's number alone.
    'rtm:pqBatchNamed': (ev, el) => {
      pq.batch.named = el.value;
      pqSave();
      pqBatchDraw();
    },
    // The rows in order by a heading: the least first, pressed again the greatest, and then as the table has them.
    'rtm:pqBatchOrder': (ev, el) => {
      const { key } = el.dataset;
      const was = pq.batchOrder && pq.batchOrder.key === key ? pq.batchOrder : null;
      pq.batchOrder = !was ? { key, down: false } : was.down ? null : { key, down: true };
      pqBatchDraw();
    },
    // The column whose lowest each row of a batch with solids shows.
    'rtm:pqBatchLowest': (ev, el) => {
      pq.batch.lowest = el.value;
      pqSave();
      pqBatchDraw();
    },
    'rtm:pqBatchSf': (ev, el) => { pqBatchSf(el.dataset.version, el.dataset.drawn === 'yes'); },
    'rtm:pqBatchSfWaters': () => { pqBatchSfWaters(); },
    'rtm:pqBatchSfAs': (ev, el) => { pqBatchSfAs(el.dataset.as); },
    'rtm:pqBatchLimit': (ev, el) => { pq.batch.limit = el.value.trim(); pqSave(); pqBatchAll(); },
    'rtm:pqBatchAllPick': (ev, el) => {
      // An element of the summary picked: its spread drawn, and shown.
      pq.batch.lowest = el.dataset.col;
      pqSave();
      pqBatchDraw();
      $('rtmPqBatchShow').scrollIntoView({ block: 'start', behavior: 'smooth' });
    },
    'rtm:pqBatchOpenInput': () => $('rtmPqBatchInputFile').click(),
    'rtm:pqBatchInputChosen': (ev) => { pqBatchInputChosen(ev); },
    'rtm:pqBatchSaveInput': () => { pqBatchSaveInput(); },
    'rtm:pqBatchRun': (ev) => { pqBatchRun(ev); },
    'rtm:pqBatchSave': (ev, el) => { pqBatchSave(el.dataset.as); },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    batchFact, batchNames, pqBatchRender, pqBatchBring, pqBatchTakeTable, isBatchInput, pqBatchTakeInput, mixReferenceTable, SF_DB_NAME, pqSfDatabase, sfChoices,
  });
}(RtmUI));

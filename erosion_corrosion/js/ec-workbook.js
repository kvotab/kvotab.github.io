/* ==========================================================================
   EROSION_CORROSION.HTML: A RUN OUT OF A WORKBOOK OF RESULTS

   Three programs write the results of a run to an Excel workbook:

     the Python port   the sheets Case Settings, Failure Data and one "Out r1"
                       a realisation, and from some version on Parameters
     the Excel model   a sheet a realisation, its failure table in columns A
                       to F and what the sheet Info shows in H and I
     this page         Case Settings, Key Outputs, Failure Data and HSData

   load() makes of each what is kept of a run: the case, the key outputs over
   the realisations, the corrected mean against time. What the workbook does
   not tell is at its default in the case, and `unlisted` names it. against()
   holds its failure times against those of a run of the page.

   No DOM: runs in the page and under Node for the tests.
   ONE GLOBAL: ECWorkbook.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = node
    ? factory(require('./ec-text.js'), require('./ec-tables.js'), require('./ec-model.js'), require('./ec-hydro.js'), require('./ec-hsdata.js'), require('./ec-case.js'), require('./ec-results.js'))
    : factory(root.ECText, root.ECTables, root.ECModel, root.ECHydro, root.ECHS, root.ECCase, root.ECResults);
  if (node) module.exports = api;
  root.ECWorkbook = api;
}(typeof self !== 'undefined' ? self : globalThis, function (ECText, ECTables, ECModel, ECHydro, ECHS, ECCase, ECResults) {
  'use strict';

  const { PARAMS, PARAM_BY_KEY } = ECModel;
  const { count, fmt, fmtYears } = ECText;

  const CURVE = 150;           // points of the curve against time
  const ALIKE = 1e-6;          // of a failure time: as far apart as two that are the same may be

  /* ---------------------------------------------------------------------
     Names
     --------------------------------------------------------------------- */

  /** A label as it is looked up: in lower case, without what stands in brackets and what only some of the programs write. */
  const bare = (s) => String(s ?? '').replace(/\([^)]*\)|\[[^\]]*\]|\?|post-closure/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

  /** The settings by what the two models call them where they write them out. */
  const KEYS = new Map(Object.entries({
    'fpc filtering': 'fpcFiltering', 'efpc filtering': 'efpcFiltering', 'number of efpc holes': 'efpcNumber',
    'fracture length filtering': 'fracLenFiltering', 'fracture length filtering limit': 'fracLenFilteringLim',
    'fail time filtering': 'tFailFiltering', 'tfail filtering limit': 'tFailFilteringLim', 'okflag filtering': 'okFlagFiltering',
    'filtering of high inflow holes': 'highFlowFiltering', 'filtering of holes with high darcy flow': 'highDarcyFiltering', 'darcy flow filter limit': 'darcyFilterLim',
    'transmissivity filtering': 'transFiltering', 't filter limit': 'transFilteringLim', 'minimum fracture length for transmissivity filtering': 'minFlenT',
    'pessimistic fracture aperture': 'pessAperture', 'initial advection': 'initialAdvection', 'flow averaging': 'averageFlow', 'averaging factor': 'averageFlowFactor',
    'pessimistic corrosion geometry': 'pessCorrGeo', 'buffer model': 'buffModel', 'force rrss to rdephole + 5 cm': 'forceRrss',
    'use effective drcion over temperate and glacial': 'effectiveDR',
    'fraction of dilute conditions with temperate': 'fracTemp', 'fraction of dilute conditions with glacial': 'fracGlac', 'cion temperate': 'cIonTemp', 'cion glacial': 'cIonGlac',
    dp: 'dP', desulphide: 'dSulphide', magg: 'muAgg', ragg: 'rhoAgg', rw: 'rhoW', 'εp': 'ep',
  }));
  // and by their names on this page, in the workbook and in the port
  for (const d of PARAMS) for (const name of [d.label, d.xl, d.py].map(bare)) if (name) KEYS.set(name, d.key);

  /** Settings of the port that name its files, or that nothing depends on. */
  const PORTS_OWN = /^(hs|hydro|result|dtpm)_|^x0$/;
  /** Settings that a workbook need not tell: constants of the two models, which are the defaults here, and what no failure depends on. */
  const NEEDLESS = ['transmissivityLaw', 'cubicRefAperture', 'alphaDeg', 'plugLength', 'nCanisters', 'secPerYear', 'hCan', 'dE', 'ep', 'erfInv', 'flowFactor', 'channelingFactor'];

  /** The key outputs by their labels; the second name is that of the count at 100,000 years. */
  const OUTPUTS = [
    [/^(total number( of)?|all) positions$/, 'nTot'],
    [/^(number of )?rejected( positions)?$/, 'nReject'],
    [/^earliest failure time$/, 'earliestFailure'],
    [/^earliest advective time$/, 'earliestAdvection'],
    [/ at .* (for|at the) highest sulphide/, 'nFailedHighestHs'],
    [/^mean number .*, corrected$/, 'meanFailedCorrected', 'meanFailed1e5Corrected'],
    [/^((number of )?advective positions|number) at .* years$/, 'nAdvAtLim', 'nAdv1e5'],
  ];
  function outputOf(label) {
    const s = bare(label);
    const o = OUTPUTS.find(([words]) => words.test(s));
    if (!o) return '';
    return o[2] && / 100,000 years/.test(s) ? o[2] : o[1];
  }

  /* ---------------------------------------------------------------------
     Values
     --------------------------------------------------------------------- */

  /** Rows of [name, value], from column `at`, as a Map; the first of a name that is there twice. */
  function pairs(rows, at = 0) {
    const out = new Map();
    for (const r of rows) {
      const name = String(r[at] ?? '').trim();
      const v = r[at + 1] ?? '';
      if (name && v !== '' && !out.has(name)) out.set(name, v);
    }
    return out;
  }

  /** The value of a setting as the page has it, or null for what is none. */
  function valueOf(d, v) {
    if (d.type === 'bool') return /^(true|yes|1)$/i.test(v) ? true : /^(false|no|0)$/i.test(v) ? false : null;
    if (d.type === 'select') return v === 'A25' ? 'Amphos2025' : String(v);
    const x = ECTables.toNumber(v);
    return Number.isFinite(x) ? x : null;
  }

  /** A key output: a number, or NaN where there is none, as for the first of what never happens. */
  const number = (v) => (typeof v === 'number' && v < 1e98 ? v : NaN);

  /** The outputs of one realisation, out of names and values. */
  function outputsOf(given) {
    const out = {};
    for (const [label, v] of given) { const k = outputOf(label); if (k) out[k] = number(v); }
    return out;
  }

  /** The name of a file without where it lies; of "[file.xlsx]sheet", as Excel names a sheet, the file. */
  const fileOf = (path) => { const s = String(path ?? '').split(/[\\/]/).pop(); return (/^\[([^\]]+)\]/.exec(s) || [])[1] || s; };

  /** The distribution of that name: a table of the page, or a series with the values the workbook has of it, which can be none. */
  const seriesOf = (name, from, values = []) => (ECHS.TABLES[name] ? { table: name } : { table: 'file', file: { name, from, values } });

  /* ---------------------------------------------------------------------
     A run out of its parts
     --------------------------------------------------------------------- */

  /**
   * @param {object} o
   *   name      of the run
   *   given     Map of the settings' names, whatever they are, and values
   *   strange   names of settings that the page has none of
   *   hs, hydroFiles, more   of the case
   *   plain     its hydro data have no particles to choose from
   *   notes     what is to be known of it
   *   each      the outputs of each realisation
   *   rows      the failure table as failureRows() makes it
   */
  function runOf({ name, given, strange = [], hs, hydroFiles, more, plain, notes = [], each, rows }) {
    const params = {};
    for (const [label, v] of given) {
      const key = KEYS.get(bare(label));
      const x = key && !(key in params) ? valueOf(PARAM_BY_KEY[key], v) : null;
      if (x !== null) params[key] = x;
    }
    const unlisted = PARAMS.map((d) => d.key).filter((k) => !(k in params) && !NEEDLESS.includes(k));
    for (const k of strange) params[k] = 0;
    const got = ECCase.clean({ ...more, name, params, hs, hydroFiles });
    const tLim = got.kase.params.tFailFilteringLim;
    if (tLim === 1e5) for (const e of each) { e.nAdvAtLim = e.nAdv1e5; e.meanFailedCorrected = e.meanFailed1e5Corrected; }

    const m = {};
    for (const [, ...keys] of OUTPUTS) for (const k of keys) m[k] = ECModel.stats(each.map((e) => e[k]));

    // Each row of a realisation is an equal part of its corrected mean.
    const times = each.map((e, j) => rows.t.filter((t, i) => rows.of[i] === j).sort());
    const all = each.map((e, j) => ({ adv: [], highest: [], fail: times[j], corr: times[j].length ? e.meanFailedCorrected / times[j].length : 0 }));
    const whole = each.every((e, j) => e.meanFailedCorrected === 0 || times[j].length > 0);
    const h = ECResults.staircases(all, tLim, CURVE).nFail;
    return {
      name: got.kase.name, kase: got.kase, plain, notes: [...got.notes, ...notes], unlisted, rows,
      n: each.length, tLim, sulphide: ECCase.sulphideName(got.kase), m, curve: whole ? { x: h.x, y: h.mean } : { x: [], y: [] },
    };
  }

  /**
   * The failure tables of `sheets`, one for all realisations or one for each,
   * as columns: `of` the realisation, from 0, the hole's `id` and the time
   * `t`. The columns of a table go by several names.
   */
  function failureRows(sheets) {
    const out = { of: [], id: [], t: [] };
    sheets.forEach((rows, j) => {
      const at = rows.findIndex((r) => /^index$/i.test(r[0]) && r.some((c) => /^tfail/i.test(c)));
      if (at < 0) return;
      const col = (words) => rows[at].findIndex((c) => words.test(c));
      const [id, t, dfn] = [col(/^id/i), col(/^tfail/i), col(/^(dfn|realisation)$/i)];
      for (const r of rows.slice(at + 1)) {
        if (typeof r[t] !== 'number' || r[t] >= 1e98) continue;
        out.of.push(dfn < 0 ? j : r[dfn] - 1);
        out.id.push(String(r[id]));
        out.t.push(r[t]);
      }
    });
    return { of: Uint16Array.from(out.of), id: out.id, t: Float64Array.from(out.t) };
  }

  const NO_LIST = 'High inflow filtering was on, and the list of its holes is not in the file: open that.';

  /* ---------------------------------------------------------------------
     The Python port
     --------------------------------------------------------------------- */

  const OUT = /^Out r\d+$/i;
  /** How the port makes one of a hole's particles, and what that is here. */
  const PARTICLES = { first: 'first', first_valid: 'first-valid', min: 'min', mean: 'mean', median: 'median' };

  async function fromPython(book, name) {
    const given = pairs(await book.rows(book.names.includes('Parameters') ? 'Parameters' : 'Case Settings', 400));
    const said = (...keys) => { const k = keys.find((q) => given.has(q)); return k ? String(given.get(k)) : ''; };
    const each = [];
    const hydroFiles = [];
    for (const sheet of book.names.filter((s) => OUT.test(s))) {
      const out = pairs(await book.rows(sheet, 100));
      each.push(outputsOf(out));
      hydroFiles.push(fileOf(out.get('Hydro data file')));
    }
    const notes = [];
    const g = (k) => Number(given.get(`hs_generic_${k}`));
    let hs = seriesOf(said('hs_series_name', 'Sulfide distribution', 'HSTabName'), fileOf(said('hs_file_name', 'Sulfide data file')));
    if (hs.file && hs.file.name === 'HSGeneric' && given.has('hs_generic_mean')) {
      hs = { table: 'generic', generic: { ...ECHS.GENERIC_DEFAULTS, kind: 'shifted-lognormal', mean: g('mean'), std: g('std'), shift: g('shift'), n: g('n') } };
      notes.push('HSGeneric was drawn at random there. Here it is the quantiles of the same distribution.');
    }
    if (/^true$/i.test(said('high_flow_filtering', 'Filtering of high inflow holes'))) notes.push(NO_LIST);
    // Of files that can be tables of DarcyTools: the particle, and the size of the layout, since such a table need not have the holes that no fracture cuts.
    const plain = !hydroFiles.some((f) => /\.(csv|dtpm|txt|zip)$/i.test(f));
    const more = plain ? {} : { particles: PARTICLES[said('dtpm_part_aggr').toLowerCase()], totalHoles: String(each[0].nTot) };
    if (more.totalHoles && said('dtpm_part_sel') === 'All') { more.totalHoles = ''; notes.push('Every particle was a position of its own there. Here a hole is one position.'); }
    const strange = [...given.keys()].filter((k) => /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/.test(k) && !KEYS.has(bare(k)) && !PORTS_OWN.test(k));
    return runOf({ name: ECText.bare(name), given, strange, hs, hydroFiles, more, plain, notes, each, rows: failureRows([await book.rows('Failure Data')]) });
  }

  /* ---------------------------------------------------------------------
     The Excel model
     --------------------------------------------------------------------- */

  const TITLE = /^input to transport calculations/i;
  const twelve = (x) => Number(x.toPrecision(12));

  async function fromExcel(book, name) {
    const found = [];
    for (const sheet of book.names) {
      const rows = await book.rows(sheet);
      if (!TITLE.test((rows[0] || [])[0])) continue;
      const info = pairs(rows, 7);
      const out = outputsOf(info);
      if (out.nTot) found.push({ info, out, rows });
    }
    if (!found.length) return null;
    const given = found[0].info;
    const by = (words) => (m) => [...m].find(([k]) => words.test(k))?.[1];
    const sulphide = String(by(/^HSTabName/)(given) || '');
    const settings = (f) => JSON.stringify([...f.info].filter(([k]) => KEYS.has(bare(k)) || /^HSTabName/.test(k)).map(([, v]) => v));
    const notes = [];
    if (/^true$/i.test(given.get('Filtering of high inflow holes?'))) notes.push(NO_LIST);
    if (found.some((f) => settings(f) !== settings(found[0]))) notes.push('Its realisations do not have the same settings: the case is that of the first.');
    // per year and in radians there
    const year = given.get('SecpYr');
    for (const k of ['Dp', 'DeSulphide']) if (given.has(k)) given.set(k, twelve(given.get(k) / year));
    if (given.has('alpha')) given.set('alpha', twelve(given.get('alpha') * 180 / Math.PI));
    return runOf({
      name: ECText.bare(name), given, hs: seriesOf(sulphide, ''), hydroFiles: found.map((f) => fileOf(by(/^Hydro data/)(f.info))), plain: true, notes,
      each: found.map((f) => f.out), rows: failureRows(found.map((f) => f.rows)),
    });
  }

  /* ---------------------------------------------------------------------
     This page
     --------------------------------------------------------------------- */

  async function fromPage(book, name) {
    const given = pairs(await book.rows('Case Settings', 400));
    const key = await book.rows('Key Outputs', 200);
    const columns = key[0].map((h, j) => j).filter((j) => j > 0 && !/^(min|mean|max)$/.test(key[0][j]));
    const each = columns.map((j) => outputsOf(key.map((r) => [r[0], r[j]])));
    const values = (await book.rows('HSData')).slice(1).map((r) => r[0]);
    const inflow = given.get('Inflow list');
    const particles = ECHydro.PARTICLES.find((p) => p[1] === given.get('Particles of a hole'));
    const more = { particles: particles && particles[0], totalHoles: given.get('Holes in the layout'), inflowList: inflow && inflow.replace(/: [\d,]+ holes?$/, '') };
    return runOf({
      name: ECText.bare(name), given, hs: seriesOf(String(given.get('Sulphide distribution')), fileOf(name), values), hydroFiles: String(given.get('Hydro data') ?? '').split('; '), more, plain: !particles,
      each, rows: failureRows([await book.rows('Failure Data')]),
    });
  }

  /** The run in a workbook of results, a File of the browser or anything with name and arrayBuffer(); null when it is none. */
  async function load(file) {
    const book = await ECTables.workbook(await file.arrayBuffer());
    const has = (sheet) => book.names.includes(sheet);
    if (has('Case Settings') && has('Key Outputs')) return fromPage(book, file.name);
    if (has('Case Settings') && book.names.some((s) => OUT.test(s))) return fromPython(book, file.name);
    return (await book.texts()).some((t) => TITLE.test(t)) ? fromExcel(book, file.name) : null;
  }

  /** What is to be said of the settings that a workbook does not tell, or ''. */
  function untold(unlisted) {
    const names = unlisted.map((k) => PARAM_BY_KEY[k].label);
    if (!names.length) return '';
    return `${count(names.length, 'setting')} ${names.length > 1 ? 'are' : 'is'} not in the workbook and ${names.length > 1 ? 'are at their defaults' : 'is at its default'} here: ${ECText.listed(names, 3)}.`;
  }

  /* ---------------------------------------------------------------------
     Held against a run of the page
     --------------------------------------------------------------------- */

  const plain = (file) => ECText.bare(file.replace(/\.zip$/i, '')).toLowerCase();

  /** Where each hydro file of a case is among those of a run, by their names; null when they are not the same files. */
  function places(files, names) {
    const here = names.map(plain);
    const at = files.map((f) => here.indexOf(plain(f)));
    return at.length === here.length && new Set(at).size === at.length && !at.includes(-1) ? at : null;
  }

  /**
   * The failure times of a workbook's run `r` against those of a run of the
   * page, hole by hole; null when the two have not the same settings, sulphide
   * and hydro data, as far as they matter for these data. { positions } where there are more of them in the one than
   * in the other; or { holes, same, times, worst, first }: how many holes fail
   * in the one or the other, how many of them at the same times in both, how
   * many times those are and how far apart at most, relatively; and the first
   * hole that is otherwise, { id, there, here }, its times in each. Not among
   * them are `pathless` holes: those that fail here, have no tw and F, and are
   * not in the file, since the port leaves such a hole out of its table.
   */
  function against(r, run) {
    const at = places(r.kase.hydroFiles, run.names);
    const darcy = run.tables.some((t) => t.base);
    const same = { hydroFiles: true, hs: r.sulphide === run.sulphide.name, totalHoles: true, particles: !darcy };      // positions are compared below
    const other = ECCase.differences(r.kase, run.kase).filter((d) => !same[d.key]);
    if (!at || other.length) return null;
    const positions = [r.m.nTot.mean, run.out.summary.nTot.mean];
    if (positions[0] !== positions[1]) return { positions };
    const holes = new Map();
    const add = (side, ri, id, t, path = true) => { const k = `${ri} ${id}`; const h = holes.get(k) || { id, path, there: [], here: [] }; h[side].push(t); holes.set(k, h); };
    const { results } = run.out;
    const known = results.map((res) => new Set(Array.from(res.id, String)));
    // Where a table of DarcyTools has names for its holes, the port has given their places in the alphabet as numbers.
    const numbered = r.rows.id.every((id, i) => !known[at[r.rows.of[i]]].has(id));
    const names = numbered && known.map((ids) => [...ids].filter(Boolean).sort());
    r.rows.t.forEach((t, i) => { const ri = at[r.rows.of[i]]; const id = r.rows.id[i]; add('there', ri, (numbered && names[ri][id - 1]) || id, t); });
    results.forEach((res, ri) => { for (const f of res.failures) add('here', ri, String(f.id), f.tFail, !Number.isNaN(f.f + f.tw)); });
    const out = { holes: 0, same: 0, times: 0, worst: 0, first: null, pathless: 0 };
    for (const { id, path, there, here } of holes.values()) {
      if (!path) { out.pathless++; continue; }
      out.holes++;
      const [a, b] = [there, here].map((ts) => ts.sort((x, y) => x - y));
      const off = a.length === b.length ? a.reduce((w, t, i) => Math.max(w, Math.abs(t - b[i]) / t), 0) : Infinity;
      if (off <= ALIKE) { out.same++; out.times += a.length; out.worst = Math.max(out.worst, off); } else if (!out.first) out.first = { id, there: a, here: b };
    }
    return out;
  }

  /** Whether against() found the two to be the same. */
  const agrees = (a) => !a.positions && a.same === a.holes;

  /** What against() found, in a sentence or two. */
  function verdict(a) {
    if (a.positions) return `The file has ${count(a.positions[0], 'position')}, the run here ${fmt(a.positions[1])}.`;
    const more = !a.pathless ? '' : a.pathless === 1 ? ' One more hole fails here, without a path to the surface: the port leaves such a hole out of its table.'
      : ` ${fmt(a.pathless)} more holes fail here, without a path to the surface: the port leaves such holes out of its table.`;
    if (!a.holes) return `No canister fails, in the file or here.${more}`;
    if (agrees(a)) return `${a.times > 2 ? `All ${fmt(a.times)} failure times in the file are` : a.times > 1 ? 'Both failure times in the file are' : 'The one failure time in the file is'} the same here, to ${a.worst ? Math.min(15, Math.floor(-Math.log10(a.worst))) : 'all'} digits.${more}`;
    const { id, there, here } = a.first;
    const how = !there.length ? 'fails here and not in the file' : !here.length ? 'fails in the file and not here'
      : there.length !== here.length ? `has ${count(there.length, 'failure time')} in the file and ${fmt(here.length)} here` : `fails first after ${fmtYears(there[0])} years in the file and ${fmtYears(here[0])} here`;
    return `Of the ${count(a.holes, 'hole')} that fail in the file or here, ${fmt(a.same)} ${a.same === 1 ? 'has' : 'have'} the same failure times in both. Hole ${id} ${how}.${more}`;
  }

  return { outputOf, load, untold, against, agrees, verdict };
}));

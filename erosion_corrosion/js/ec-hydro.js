/* ==========================================================================
   EROSION_CORROSION.HTML: READING THE HYDRO DATA

   The model wants, for every deposition hole of a layout, ten numbers from
   the hydrogeological modelling (R-09-20, appendix B):

     ID       the position number             OKFLAG  0 when the particle reached the surface
     U0       Darcy flux, m/yr                QEQ     equivalent flow rate, m³/yr
     TW       advective travel time, yr       F       flow-related transport resistance, yr/m
     TRAPP    transport aperture, m           FPC     0, 1 (FPC fracture) or 2 (deformation zone)
     EFPC     number of adjacent holes cut by the same fracture
     FLEN     length of the largest intersecting fracture, m

   and, for the map, where the hole is: XS, YS and ZS.

   Those numbers arrive in four shapes, and this file turns each of them into
   one plain table:

     ConnectFlow CSV    *_pline_merged.csv and the like: a header row
                        (NPOINT or POINT, ..., U0, QEQ, TW, F, ..., TRAPP,
                        ..., FPC, EFPC, FLEN) and one row per hole. Also what
                        Excel writes from the workbook's hydro sheets, and
                        what toCsv() below writes.
     ConnectFlow PTB    the parameter-table file the CSVs were made from:
                        '#' comment lines, a '# POINT XS YS ...' header and
                        whitespace-separated rows.
     DarcyTools         the performance-measure tables of the Hydro-SÄK work:
                        a 'Name' column with ten particle rows per hole, with
                        or without a banner above; see darcyTable().
     Excel, zip         a workbook with such tables on its sheets, or a zip
                        of such files, each table a realisation of its own.
                        They need JSZip (ec-tables.js).

   A table is { name, format, n, id[], okflag, u0, qeq, tw, f, trapp, fpc,
   efpc, flen, x, y, z, inflowReject, velocityIsDirect, warnings, notes, meta }.
   A travel time or transport resistance that is not in the file is NaN, "not
   given", never 0; x, y and z are null without coordinates. `warnings` are
   what is doubtful in the file, `notes` what is as it always is with such a
   file but good to know: the page shows both, neither stops it.

   No DOM: runs in the page and under Node for the tests.
   ONE GLOBAL: ECHydro.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./ec-tables.js') : root.ECTables, node ? require('./ec-text.js') : root.ECText);
  if (node) module.exports = api;
  root.ECHydro = api;
}(typeof self !== 'undefined' ? self : globalThis, function (ECTables, ECText) {
  'use strict';

  const { toNumber, cleanHeader, splitLine, detectDelimiter } = ECTables;
  const { count } = ECText;

  /** The numbers the model takes. */
  const COLUMNS = ['okflag', 'u0', 'qeq', 'tw', 'f', 'trapp', 'fpc', 'efpc', 'flen'];
  const PLACE = ['x', 'y', 'z'];
  /** The path of the particle: without it a number is not given, not 0. */
  const PATH = ['tw', 'f'];
  /** What a hole can be without; a blank is not 0 there. */
  const OPTIONAL = [...PATH, ...PLACE];

  /** The kinds of files that are looked for in a zip. */
  const TABLE_FILE = /\.(csv|txt|ptb|dtpm|dat|xlsx|xlsm)$/i;

  /* ---------------------------------------------------------------------
     Pieces
     --------------------------------------------------------------------- */

  function emptyHydro(name, format, n) {
    const h = { name, format, n, id: new Array(n).fill(''), warnings: [], notes: [], meta: {}, velocityIsDirect: false, x: null, y: null, z: null };
    for (const c of COLUMNS) h[c] = new Float64Array(n);
    h.inflowReject = new Float64Array(n);
    return h;
  }

  /** A position number, whole however it is written: 401, 401.0, 4.010000000E+02. Other names as they are. */
  function idOf(tok) {
    const s = String(tok ?? '').trim();
    if (/^[-+]?\d+(?:\.\d*)?(?:[eEdD][-+]?\d+)?$/.test(s)) {
      const x = toNumber(s);
      if (Number.isInteger(x) && Math.abs(x) < 1e15) return x;
    }
    return s;
  }

  const lower = (s) => String(s).toLowerCase();

  /** What to say of columns that are not there: [[name, what is lost with it], ...]. */
  const without = (list) => `No ${ECText.listed(list.map((m) => m[0]))} in the file: ${ECText.listed(list.map((m) => m[1]))}.`;

  /** What to say of cells that are no numbers, by how many there are in each column. */
  function unread(bad) {
    const n = [...bad.values()].reduce((a, b) => a + b, 0);
    return `${count(n, 'value')} in ${ECText.listed([...bad.keys()])} could not be read as a number and ${n === 1 ? 'was' : 'were'} taken as zero.`;
  }

  /* ---------------------------------------------------------------------
     ConnectFlow
     --------------------------------------------------------------------- */

  /** Column headers as they appear in ConnectFlow output, upper-cased, and what they mean here. */
  const CONNECTFLOW_NAMES = {
    id: ['POINT', 'NPOINT', 'ID', 'IDPROB', 'NAME', 'HOLE'],
    okflag: ['OKFLAG', 'OK_FLAG', 'OK'],
    u0: ['U0', 'U_0', 'U'],
    qeq: ['QEQ', 'Q_EQ'],
    tw: ['TW', 'T_W'],
    f: ['F'],
    trapp: ['TRAPP', 'TR_APP', 'APERTURE'],
    fpc: ['FPC'],
    efpc: ['EFPC'],
    flen: ['FLEN', 'L_FRAC', 'FRACLEN'],
    x: ['XS', 'X'],
    y: ['YS', 'Y'],
    z: ['ZS', 'Z'],
    v: ['V'],              // the velocity itself, as toCsv() saves a DarcyTools table
    t0: ['T0'],
  };
  /** What is lost with a column that is not there. */
  const WITHOUT = {
    okflag: 'every hole is taken to have a path to the surface',
    qeq: 'the plot of Qeq is empty',
    fpc: 'FPC rejects nothing',
    efpc: 'EFPC rejects nothing',
    flen: 'the fracture length and T/L criteria reject nothing',
  };

  const isConnectflowHeader = (cells) => {
    const upper = cells.map((h) => cleanHeader(h).toUpperCase());
    return CONNECTFLOW_NAMES.trapp.some((n) => upper.includes(n)) && [...CONNECTFLOW_NAMES.u0, ...CONNECTFLOW_NAMES.v].some((n) => upper.includes(n));
  };

  /** A header array and rows of tokens, ConnectFlow style: each wanted column is found by its name. */
  function fromConnectflowTable(header, rows, name, format) {
    const upper = header.map((h) => cleanHeader(h).toUpperCase());
    const idx = {};
    for (const [key, names] of Object.entries(CONNECTFLOW_NAMES)) idx[key] = names.reduce((at, nm) => (at >= 0 ? at : upper.indexOf(nm)), -1);
    const direct = idx.u0 < 0 && idx.v >= 0;
    if (direct) idx.u0 = idx.v;
    const essential = ['u0', 'trapp'].filter((c) => idx[c] < 0);
    if (essential.length) {
      const seen = header.map(cleanHeader).filter(Boolean);
      throw new Error(`Not a hydro table: no column called ${essential.map((c) => CONNECTFLOW_NAMES[c][0]).join(' or ')} in the header (${seen.slice(0, 12).join(', ')}${seen.length > 12 ? ', …' : ''}).`);
    }
    // Rows with an empty first token (trailing blanks) are dropped.
    const data = rows.filter((r) => r.length > 1 && String(r[Math.max(0, idx.id)] ?? '').trim() !== '');
    const n = data.length;
    const h = emptyHydro(name, format, n);
    h.velocityIsDirect = direct;
    if (PLACE.every((c) => idx[c] >= 0)) for (const c of PLACE) h[c] = new Float64Array(n);
    for (const c of PATH) if (idx[c] < 0) h[c].fill(NaN);
    const wanted = [...COLUMNS, ...(h.x ? PLACE : [])].filter((c) => idx[c] >= 0);
    const bad = new Map();
    for (let i = 0; i < n; i++) {
      const r = data[i];
      h.id[i] = idx.id >= 0 ? idOf(r[idx.id]) : i + 1;
      for (const c of wanted) {
        const tok = r[idx[c]];
        const x = toNumber(tok);
        if (OPTIONAL.includes(c) && (Number.isNaN(x) || String(tok ?? '').trim() === '')) { h[c][i] = NaN; continue; }
        if (Number.isNaN(x)) { const name = c.toUpperCase(); bad.set(name, (bad.get(name) || 0) + 1); } else h[c][i] = x;
      }
    }
    const missing = Object.keys(WITHOUT).filter((c) => idx[c] < 0);
    if (missing.length) h.warnings.push(without(missing.map((c) => [c.toUpperCase(), WITHOUT[c]])));
    const pathless = PATH.filter((c) => idx[c] < 0);
    if (pathless.length) h.warnings.push(`No ${ECText.listed(pathless.map((c) => c.toUpperCase()))} in the file: left empty in the failure table.`);
    if (bad.size) h.warnings.push(unread(bad));
    if (idx.t0 >= 0 && n) {
      const t0 = toNumber(data[0][idx.t0]);
      if (t0 > 0 && data.every((r) => toNumber(r[idx.t0]) === t0)) h.meta.facts = [['Particles released (T0)', `${ECText.fmt(t0)} yr`]];
    }
    return h;
  }

  function parsePtb(text, name) {
    let header = null;
    let short = 0;
    const rows = [];
    for (const raw of text.split(/\r\n|\r|\n/)) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith('#')) {
        const toks = line.replace(/^#+/, '').trim().split(/\s+/);
        // The header is the last comment line that names the columns, more than one of them.
        if (toks.filter((t) => /^(POINT|U0|TRAPP|QEQ)$/i.test(t)).length > 1) header = toks;
        continue;
      }
      if (line.startsWith('@') || !header) continue;       // a comment, or the counts above the table
      const toks = line.split(/\s+/);
      if (toks.length < header.length - 2) short++; else rows.push(toks);
    }
    if (!header) throw new Error('No column header (a comment line naming POINT, U0, TRAPP, …) found in the PTB file.');
    const h = fromConnectflowTable(header, rows, name, 'ConnectFlow PTB');
    if (short) h.warnings.push(`${count(short, 'line')} had fewer numbers than the header has columns, and ${short === 1 ? 'was' : 'were'} left out.`);
    return h;
  }

  /* ---------------------------------------------------------------------
     DarcyTools
     --------------------------------------------------------------------- */

  /**
   * How the ten particles of a hole become its tw and F.
   */
  const PARTICLES = Object.freeze([
    ['first', 'the first particle'],
    ['first-valid', 'the first that reaches the surface'],
    ['min', 'the one with the lowest F'],
    ['median', 'the median of all'],
    ['mean', 'the mean of all'],
  ]);

  /** What the units in the headings are worth in the model's. */
  const DARCY_UNITS = {
    qeq: { 'm3/year': 1, 'm³/year': 1, 'liter/year': 1e-3, 'litre/year': 1e-3, 'l/year': 1e-3, 'dm3/year': 1e-3 },
    velocity: { 'm/year': 1, 'mm/year': 1e-3, 'm/s': ECText.YEAR },
    length: { m: 1, mm: 1e-3, 'µm': 1e-6 },
    time: { year: 1, years: 1, yr: 1, day: 1 / 365, days: 1 / 365 },
    f: { 'year/m': 1, 'years/m': 1, 'yr/m': 1 },
  };

  /** The headings of a DarcyTools table: { name, unit } in lower case, "Qeq (ECPM) [m3/year]" as "qeq (ecpm)" and "m3/year". */
  const darcyHeads = (header) => header.map((h) => {
    const s = lower(cleanHeader(h));
    const m = s.match(/^(.*?)\s*\[([^\]]*)\]\s*(.*)$/);
    return m ? { name: `${m[1]} ${m[3]}`.trim(), unit: m[2].trim() } : { name: s, unit: '' };
  });
  const isDarcyHeader = (cells) => {
    const heads = darcyHeads(cells);
    return heads[0].name === 'name' && heads.some((h) => ['aperture', 'utot', 'u', 'qeq (ecpm)'].includes(h.name)) && heads.some((h) => h.unit);
  };

  /** What the banner above a DarcyTools table says of it: { total, facts }. */
  function darcyBanner(lines) {
    const text = lines.map((l) => (Array.isArray(l) ? l.filter((c) => c !== '').join(' ') : l)).map((l) => l.trim());
    const said = (re) => { for (const l of text) { const m = l.match(re); if (m) return m[1].trim(); } return ''; };
    const total = Number(said(/Total DHs\s*[:=]\s*(\d+)/i)) || 0;
    const written = text.findIndex((l) => /^#*\s*Generated On/i.test(l));
    const slices = text.filter((l) => /^#\s*[^#\s]/.test(l));
    const facts = [
      ['Project', said(/^[-\s]*Project\s*:\s*(.+)$/i)],
      ['Data', said(/^[-\s]*Data Source\s*:\s*(.+)$/i)],
      ['Particles collected at', said(/^[-\s]*Collection Zone\s*:\s*(.+)$/i)],
      ['Time', slices.length ? slices[slices.length - 1].replace(/^#\s*/, '') : ''],
      ['Holes cut by fractures or zones', said(/DHs intersected by fractures\/ZFMs\s*[:=]\s*(\d+)/i)],
      ['Written', written >= 0 && text[written + 1] ? text[written + 1].replace(/^[-\s]+/, '') : ''],
    ].filter(([, v]) => v);
    return { total, facts };
  }

  /**
   * Both variants have a 'Name' column with several particle rows per hole.
   * What belongs to the hole is taken from the first row of each name, in
   * file order; the flag columns of the .dtpm variant are T/F, where F means
   * that the hole FAILS a criterion:
   *
   *   Collected = F  ->  OKFLAG = 1       ZFMC = F   ->  FPC = 2
   *   FPC = F        ->  FPC = 1          EFPC-5 = F ->  EFPC = 5
   *
   * Most files write Collceted and ZMFC in their headings; both spellings are
   * read. The older CSV variant carries iFPC/iEFPC as (signed) fracture ids
   * whose absolute value is used, no aperture -- TRAPP = 8·porosity/(fractures
   * in contact) -- and 'U [m/year]' scaled by 8/w to match the Serco-style U0.
   *
   * Near-field files have neither tw nor F. FLEN is in none of them, so the
   * fracture-length and T/L criteria cannot apply. The table is padded with
   * empty holes to the size of the layout when that is known (the 'Total DHs:'
   * line of the banner, or the number given by the caller), because the
   * normalisation counts them.
   *
   * What depends on the caller's options -- the padding, the particles, w --
   * is done by arrange(), which can do it again without the file.
   */
  function darcyTable(header, rows, name, lines, opts) {
    const heads = darcyHeads(header);
    const col = (...names) => heads.findIndex((h) => names.includes(h.name));
    const starts = (label) => heads.findIndex((h) => h.name.startsWith(label));
    const flags = {
      collected: col('collected', 'collceted'), zfmc: col('zfmc', 'zmfc'), fpc: col('fpc'),
      efpc: heads.findIndex((h) => /^efpc-?\d*$/.test(h.name)),
    };
    const at = {
      u: col('u'), utot: col('utot'), qeq: starts('qeq (ecpm)'), tw: col('tw'), f: col('f'), aperture: col('aperture'),
      porosity: starts('porosity (ecpm)'), nfr: starts('number of fractures in contact'), ifpc: col('ifpc'), iefpc: col('iefpc'),
      x: col('cg-x', 'x'), y: col('cg-y', 'y'), z: col('cg-z', 'z'),
    };
    const warnings = [];
    /** What to multiply a column by: its unit, or 1 and a warning for one that is not known. */
    const scale = (key, kind) => {
      const i = at[key];
      if (i < 0 || !heads[i].unit) return 1;
      const f = DARCY_UNITS[kind][heads[i].unit];
      if (f === undefined) warnings.push(`${cleanHeader(header[i])}: a unit the page does not know, taken as ${Object.keys(DARCY_UNITS[kind])[0]}.`);
      return f === undefined ? 1 : f;
    };
    const by = { qeq: scale('qeq', 'qeq'), u: scale('u', 'velocity'), utot: scale('utot', 'velocity'), aperture: scale('aperture', 'length'), tw: scale('tw', 'time'), f: scale('f', 'f') };
    if (by.qeq === 1e-3) warnings.push(`Qeq is in ${heads[at.qeq].unit} in the file, and is read as such.`);
    const dtpm = at.aperture >= 0 && at.utot >= 0;

    // the particles in the order of their holes, though a hole's rows need not be together
    const holes = new Map();
    for (const r of rows) {
      const nm = String(r[0] ?? '').trim();
      if (!nm) continue;
      const mine = holes.get(nm);
      if (mine) mine.push(r); else holes.set(nm, [r]);
    }
    const n = holes.size;
    const total = [...holes.values()].reduce((s, a) => s + a.length, 0);
    const base = { variant: dtpm ? 'dtpm' : 'csv', name, n, id: [...holes.keys()], from: new Int32Array(n + 1), tw: new Float64Array(total).fill(NaN), f: new Float64Array(total).fill(NaN), reached: new Uint8Array(total) };
    for (const c of ['v', 'qeq', 'trapp', 'fpc', 'efpc']) base[c] = new Float64Array(n);
    const hasPlace = PLACE.every((c) => at[c] >= 0);
    for (const c of PLACE) base[c] = hasPlace ? new Float64Array(n) : null;
    /** A number of the hole itself: 0 for a blank and without the column, and for what is no number, which is counted. */
    const bad = new Map();
    const number = (r, key) => {
      const x = at[key] < 0 ? 0 : toNumber(r[at[key]]);
      if (!Number.isNaN(x)) return x;
      const heading = cleanHeader(header[at[key]]);
      bad.set(heading, (bad.get(heading) || 0) + 1);
      return 0;
    };
    /** A number that a hole can be without: NaN for a blank, or past the end of a workbook's row. */
    const given = (r, key) => (String(r[at[key]] ?? '').trim() === '' ? NaN : toNumber(r[at[key]]));
    const isF = (r, i) => i >= 0 && String(r[i] ?? '').trim().toUpperCase() === 'F';
    const [nth] = (flags.efpc >= 0 && heads[flags.efpc].name.match(/\d+/)) || [5];
    let p = 0;
    [...holes.values()].forEach((mine, i) => {
      const r = mine[0];
      base.from[i] = p;
      for (const q of mine) {
        base.tw[p] = given(q, 'tw') * by.tw;
        base.f[p] = given(q, 'f') * by.f;
        base.reached[p] = isF(q, flags.collected) ? 0 : 1;
        p++;
      }
      base.qeq[i] = number(r, 'qeq') * by.qeq;
      if (hasPlace) for (const c of PLACE) base[c][i] = given(r, c);
      if (dtpm) {
        base.trapp[i] = number(r, 'aperture') * by.aperture;
        base.v[i] = number(r, 'utot') * by.utot;
        base.fpc[i] = isF(r, flags.zfmc) ? 2 : (isF(r, flags.fpc) ? 1 : 0);
        base.efpc[i] = isF(r, flags.efpc) ? nth : 0;
      } else {
        const nfr = number(r, 'nfr');
        base.trapp[i] = nfr > 0 ? 8 * number(r, 'porosity') / nfr : 0;
        base.v[i] = number(r, 'u') * by.u;
        base.fpc[i] = Math.abs(number(r, 'ifpc'));
        base.efpc[i] = Math.abs(number(r, 'iefpc'));
      }
    });
    base.from[n] = p;
    const { total: inBanner, facts } = darcyBanner(lines);
    base.totalInFile = inBanner;
    base.facts = facts;
    base.hasPath = at.f >= 0;
    base.perHole = total / n;
    const flagged = dtpm
      ? [['Collected', WITHOUT.okflag, flags.collected], ['ZFMC', 'holes in deformation zones are not told apart', flags.zfmc], ['FPC', WITHOUT.fpc, flags.fpc], ['EFPC-5', WITHOUT.efpc, flags.efpc]]
      : [['iFPC', WITHOUT.fpc, at.ifpc], ['iEFPC', WITHOUT.efpc, at.iefpc]];
    const missing = [...flagged, ['Qeq (ECPM)', WITHOUT.qeq, at.qeq]].filter((m) => m[2] < 0);
    if (missing.length) warnings.push(without(missing));
    if (!base.hasPath && at.tw < 0) warnings.push('No tw and F in the file, as in a near-field table: they are left empty in the failure table, and every hole is taken by its other columns.');
    else if (!base.hasPath || at.tw < 0) warnings.push(`No ${base.hasPath ? 'tw' : 'F'} in the file: left empty in the failure table.`);
    if (bad.size) warnings.push(unread(bad));
    base.warnings = warnings;
    return arrange({ base, warnings: [], notes: [], meta: {} }, opts);
  }

  const medianOf = (a) => { const s = Float64Array.from(a).sort(); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  /**
   * A DarcyTools table arranged by other options: { totalHoles, particles, w }.
   * Any other table is returned as it is.
   */
  function arrange(table, opts = {}) {
    const b = table.base;
    if (!b) return table;
    const given = Number(opts.totalHoles) || 0;
    const total = Math.max(b.n, given >= b.n ? given : b.totalInFile || 0);
    const how = PARTICLES.some(([k]) => k === opts.particles) ? opts.particles : 'first';
    const w = opts.w || 5;
    const h = emptyHydro(b.name, b.format || (b.variant === 'dtpm' ? 'DarcyTools dtpm' : 'DarcyTools CSV'), total);
    h.base = b;
    h.velocityIsDirect = b.variant === 'dtpm';
    for (const c of PLACE) if (b[c]) { h[c] = new Float64Array(total).fill(NaN); h[c].set(b[c]); }
    for (const c of ['qeq', 'trapp', 'fpc', 'efpc']) h[c].set(b[c]);
    h.tw.fill(NaN);
    h.f.fill(NaN);
    let pathless = 0;
    let another = 0;
    for (let i = 0; i < b.n; i++) {
      h.id[i] = b.id[i];
      h.u0[i] = h.velocityIsDirect ? b.v[i] : b.v[i] * 8 / w;
      const lo = b.from[i];
      const hi = b.from[i + 1];
      const good = [];
      for (let p = lo; p < hi; p++) if (Number.isFinite(b.f[p])) good.push(p);
      let any = b.reached[lo];                 // whether the hole counts as having a path
      if (how === 'first') { h.tw[i] = b.tw[lo]; h.f[i] = b.f[lo]; } else {
        any = b.reached.subarray(lo, hi).some((x) => x) ? 1 : 0;
        if (good.length) {
          if (how === 'mean' || how === 'median') {
            const some = (a) => good.map((p) => a[p]).filter(Number.isFinite);
            const one = how === 'median' ? medianOf : (a) => a.reduce((s, x) => s + x, 0) / a.length;
            h.f[i] = one(some(b.f));
            h.tw[i] = some(b.tw).length ? one(some(b.tw)) : NaN;
          } else {
            const p = how === 'min' ? good.reduce((m, q) => (b.f[q] < b.f[m] ? q : m)) : good[0];
            h.f[i] = b.f[p];
            h.tw[i] = b.tw[p];
          }
        }
      }
      h.okflag[i] = any ? 0 : 1;
      if (b.hasPath && !Number.isFinite(h.f[i])) { pathless++; if (good.length) another++; }
    }
    h.meta = { variant: b.variant, holesInFile: b.n, padded: total - b.n, facts: b.facts, particles: how, perHole: b.perHole, pathless, another };
    if (b.totalInFile) h.meta.totalFromFile = b.totalInFile;
    h.warnings = b.warnings.slice();
    h.notes.push('No fracture length (FLEN) in a DarcyTools table: the fracture-length and T/L criteria reject nothing.');
    if (b.variant === 'csv') h.notes.push(`Aperture taken as 8·porosity/(fractures in contact) and U0 as 8/w × U, w = ${w} m, as the 2.0 Python port does for this format.`);
    if (given && given < b.n) h.warnings.push(`The layout size given, ${given.toLocaleString('en')}, is less than the ${count(b.n, 'hole')} of the file, and is not used.`);
    if (h.meta.padded > 0) h.notes.push(`${count(b.n, 'hole')} in the file, padded with ${count(h.meta.padded, 'empty hole')} to the ${total.toLocaleString('en')} of the layout.`);
    else if (!given && !b.totalInFile) h.warnings.push(`${count(b.n, 'hole')} in the file and no layout size given: the normalisation uses ${b.n.toLocaleString('en')}.`);
    if (pathless) {
      const which = how === 'first' ? 'the first particle never reached the surface' : 'no particle reached the surface';
      h.warnings.push(`${count(pathless, 'hole')} without tw and F, since ${which}.`);
    }
    finish(h);
    return h;
  }

  /* ---------------------------------------------------------------------
     Text files
     --------------------------------------------------------------------- */

  /** Where a DarcyTools header is among some lines, or -1. */
  const darcyLine = (lines) => lines.findIndex((l) => /^\s*"?Name"?\s*[,;\t]/.test(l) && isDarcyHeader(splitLine(l, detectDelimiter(l))));
  /** Where ConnectFlow's is among the first ones: lines of words can stand above it. Without one it is the first line that says anything, which is then quoted. */
  const headerLine = (lines) => {
    const at = lines.slice(0, 200).findIndex((l) => isConnectflowHeader(splitLine(l, detectDelimiter(l))));
    return at < 0 ? lines.findIndex((l) => l.trim()) : at;
  };

  function detectFormat(text) {
    const head = text.slice(0, 60000);
    if (/PARAMETER TABLE FILE FROM CONNECTFLOW/i.test(head)) return 'ptb';
    const lines = head.split(/\r\n|\r|\n/);
    if (darcyLine(lines) >= 0) return 'darcytools';
    const first = lines.find((l) => l.trim());
    if (first && first.trim().startsWith('#')) {
      // Comment lines then data: a PTB without its banner, or a CSV export
      // whose header begins '# POINT'.
      const firstData = lines.find((l) => l.trim() && !l.trim().startsWith('#'));
      if (firstData && !firstData.includes(',') && !firstData.includes(';')) return 'ptb';
    }
    return 'csv';
  }

  function parseDelimited(text, name, format, opts) {
    const lines = text.split(/\r\n|\r|\n/);
    const darcy = format === 'darcytools';
    const start = (darcy ? darcyLine : headerLine)(lines);
    if (start < 0) throw new Error('there is nothing in it.');
    const delim = detectDelimiter(lines[start]);
    const header = splitLine(lines[start], delim).map(cleanHeader);
    const rows = [];
    for (let i = start + 1; i < lines.length; i++) if (lines[i].trim()) rows.push(splitLine(lines[i], delim));
    if (darcy) return darcyTable(header, rows, name, lines.slice(0, start), opts);
    const h = fromConnectflowTable(header, rows, name, 'ConnectFlow CSV');
    const wide = header.reduce((w, c, i) => (c ? i + 1 : w), 0);
    const short = rows.filter((r) => r.length > 1 && r.length < wide).length;
    if (short) h.warnings.push(`${count(short, 'line')} had fewer values than the header has columns: those not there were taken as blank.`);
    return h;
  }

  /**
   * Parse the text of a hydro file.
   * @param {string} text
   * @param {string} name   for messages
   * @param {object} [opts] {totalHoles, particles, w}: see arrange()
   */
  function parseText(text, name, opts = {}) {
    const format = detectFormat(text);
    const h = format === 'ptb' ? parsePtb(text, name) : parseDelimited(text, name, format, opts);
    if (!h.base) finish(h);
    return h;
  }

  /** What is common to every format: counts, and what is odd in the table. */
  function finish(h) {
    if (h.n === 0) throw new Error(`${h.name}: no deposition holes were read.`);
    let neg = 0;
    let flowing = 0;
    for (let i = 0; i < h.n; i++) {
      if (h.u0[i] < 0 || h.trapp[i] < 0) neg++;
      if (h.trapp[i] > 0 && h.u0[i] > 0) flowing++;
    }
    h.meta.flowing = flowing;
    if (neg) h.warnings.push(`${count(neg, 'hole')} ${neg > 1 ? 'have' : 'has'} a negative U0 or aperture.`);
    if (!flowing) h.warnings.push('No hole has a flowing fracture: both U0 and the aperture are above 0 in none of them.');
    // Duplicate ids make the failure table ambiguous; say so.
    const seen = new Set();
    let dup = 0;
    for (const id of h.id) { const k = String(id); if (k && seen.has(k)) dup++; seen.add(k); }
    if (dup) h.warnings.push(`${count(dup, 'duplicate hole ID')}.`);
    const q = String(h.name).match(/(?:^|[_\-\s.])Q([23])(?=[_\-\s.]|$)/i);
    if (q) h.warnings.push(`The name says Q${q[1]}, the path from the ${q[1] === '2' ? 'excavation-damaged zone' : 'deposition tunnel'}: the model is for Q1, the fracture that crosses the hole.`);
  }

  /* ---------------------------------------------------------------------
     Workbooks, zips and files
     --------------------------------------------------------------------- */

  /** Every hydro table of a workbook: the sheets that have a header with U0 and TRAPP, or DarcyTools' own, among their first rows. */
  async function parseXlsx(buf, name, opts = {}) {
    const book = await ECTables.workbook(buf);
    if (book.names.includes('Failure Data') && book.names.includes('Case Settings')) {
      const from = (await book.rows('Case Settings', 12)).find((r) => /^Hydro data/i.test(String(r[0] ?? '')));
      throw new Error(`the results of a run, not hydro data${from && from[1] ? `: that run used ${String(from[1]).split(/[\\/]/).pop()}` : ''}.`);
    }
    const found = [];
    for (const sheet of book.names) {
      const rows = await book.rows(sheet);
      let at = -1;
      for (let i = 0; i < Math.min(rows.length, 80) && at < 0; i++) {
        const cells = rows[i].map((c) => String(c ?? ''));
        if (isConnectflowHeader(cells) || (lower(cells[0]).trim() === 'name' && isDarcyHeader(cells))) at = i;
      }
      if (at < 0) continue;
      const header = rows[at].map(cleanHeader);
      const label = `${name} [${sheet}]`;
      const h = isDarcyHeader(header) ? darcyTable(header, rows.slice(at + 1), label, rows.slice(0, at), opts) : fromConnectflowTable(header, rows.slice(at + 1), label, 'ConnectFlow table (Excel)');
      if (h.base) h.base.format = h.format = 'DarcyTools table (Excel)'; else finish(h);
      found.push(h);
    }
    if (!found.length) throw new Error(`no sheet has a hydro header (U0 and TRAPP, or DarcyTools’ Name, Aperture and Utot). Sheets: ${ECText.listed(book.names, 8) || 'none'}.`);
    if (found.length === 1) { found[0].name = name; if (found[0].base) found[0].base.name = name; }
    return found;
  }

  /**
   * Every table of a file, a File of the browser or anything with name,
   * arrayBuffer() and text(): one of a text file, one a sheet of a workbook,
   * one a file of a zip.
   */
  async function loadAll(file, opts = {}) {
    const name = file.name || 'hydro data';
    if (/\.zip$/i.test(name)) {
      const zip = await ECTables.openZip(await file.arrayBuffer(), 'Reading a zip');
      const inside = Object.values(zip.files).filter((f) => !f.dir && TABLE_FILE.test(f.name) && !/(^|\/)(__MACOSX|\.)/.test(f.name)).sort((a, b) => ECText.natural(a.name, b.name));
      if (!inside.length) throw new Error('there is no table in the zip (.csv, .ptb, .dtpm, .xlsx).');
      const out = [];
      const not = [];
      for (const f of inside) {
        const one = { name: f.name.split('/').pop(), arrayBuffer: () => f.async('arraybuffer'), text: async () => new TextDecoder().decode(await f.async('uint8array')) };
        try { out.push(...await loadAll(one, opts)); } catch (e) { not.push(`${one.name}: ${e.message}`); }
      }
      if (!out.length) throw new Error(not[0]);
      if (not.length) out[0].warnings.push(`Not read from ${name}: ${not.join(' ')}`);
      return out;
    }
    if (/\.xls[xm]$/i.test(name)) return parseXlsx(await file.arrayBuffer(), name, opts);
    if (/\.xls$/i.test(name)) throw new Error('an .xls of the old kind cannot be read: save it as .xlsx or CSV.');
    return [parseText(await file.text(), name, opts)];
  }

  /** Whether two tables hold the same numbers for the same holes. */
  function same(a, b) {
    if (a.n !== b.n) return false;
    for (let i = 0; i < a.n; i++) if (String(a.id[i]) !== String(b.id[i])) return false;
    return COLUMNS.every((c) => { const p = a[c]; const q = b[c]; for (let i = 0; i < a.n; i++) if (p[i] !== q[i] && !(p[i] !== p[i] && q[i] !== q[i])) return false; return true; });
  }

  /* ---------------------------------------------------------------------
     The inflow list, and saving a table
     --------------------------------------------------------------------- */

  /**
   * An inflow-rejection list: hole IDs, one per line or separated by
   * commas/whitespace, optionally 'ID,flag' pairs where a flag of 0 clears
   * the rejection. Returns a Set of IDs (as strings).
   */
  function parseInflowList(text) {
    const set = new Set();
    const key = (t) => String(idOf(t));
    for (const raw of String(text || '').split(/\r\n|\r|\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const toks = line.split(/[\s;,]+/).filter(Boolean);
      if (toks.length === 2 && /^[01](?:\.0*)?$/.test(toks[1])) {
        if (Number(toks[1])) set.add(key(toks[0]));
        continue;
      }
      for (const t of toks) set.add(key(t));
    }
    return set;
  }

  /** Mark the holes of `hydro` whose ID is in `idSet`. Returns how many matched. */
  function applyInflowList(hydro, idSet) {
    let n = 0;
    hydro.inflowReject = new Float64Array(hydro.n);
    if (!idSet) return 0;
    for (let i = 0; i < hydro.n; i++) {
      if (idSet.has(String(hydro.id[i]))) { hydro.inflowReject[i] = 1; n++; }
    }
    return n;
  }

  /**
   * The table as CSV text, to be read again as the same: the ten columns,
   * and the coordinates where there are any. The velocity of a DarcyTools
   * table is saved as V, since U0 would be read as a Darcy flux, and the
   * empty holes of its padding have names.
   */
  function toCsv(h) {
    const cell = (x) => (Number.isNaN(x) ? '' : x);
    const lines = [`POINT,OKFLAG,${h.velocityIsDirect ? 'V' : 'U0'},QEQ,TW,F,TRAPP,FPC,EFPC,FLEN${h.x ? ',XS,YS,ZS' : ''}`];
    let empty = 0;
    for (let i = 0; i < h.n; i++) {
      const row = [h.id[i] === '' ? `EMPTY-${++empty}` : h.id[i], h.okflag[i], h.u0[i], h.qeq[i], cell(h.tw[i]), cell(h.f[i]), h.trapp[i], h.fpc[i], h.efpc[i], h.flen[i]];
      if (h.x) row.push(cell(h.x[i]), cell(h.y[i]), cell(h.z[i]));
      lines.push(row.join(','));
    }
    return lines.join('\n');
  }

  return { COLUMNS, PARTICLES, TABLE_FILE, detectFormat, parseText, parseXlsx, loadAll, arrange, same, emptyHydro, finish, parseInflowList, applyInflowList, toCsv, toNumber };
}));

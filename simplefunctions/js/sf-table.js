/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: A GROUNDWATER TABLE READ

   From the rows of a file or of a pasted text to waters in mol/kg, in two
   steps, so that the page can show in between what it took the columns for:

     open(rows, from)    where the header is, what each column holds and in
                         what unit, and what is doubtful about it
     read(table, how)    the waters, the rows left out and why, and notes on
                         what was done to the values on the way

   What a column holds is told by its header (SFModel.recogniseColumns),
   its unit by the header, by a row of units under it, by the other columns,
   or, where nothing says, by the size of the numbers and by which unit lets
   the charges of the waters balance. Whatever was guessed is a doubt, and a
   doubt is shown before the table is used.

   A table with the waters side by side, pH and the ions down the left, is
   turned round.

   No page in it: simplefunctions/tests/test-rules.js runs it under Node.
   One global, SFTable.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./sf-model.js') : root.SFModel, node ? require('./sf-number.js') : root.SFNumber, node ? require('./sf-water.js') : root.SFWater);
  if (node) module.exports = api;
  root.SFTable = api;
}(typeof self !== 'undefined' ? self : this, function (SFModel, SFNumber, SFWater) {
  'use strict';

  const { TINY } = SFWater;

  /** What a column can hold: [key, name, how it is written in a table of the page's own]. */
  const ROLES = [
    ['id', 'name of the water', 'Name'], ['domain', 'group of waters', 'Group'],
    ['pH', 'pH', 'pH'], ['I', 'ionic strength', 'IS (mol/kg)'], ['HCO3', 'HCO3-', '[HCO3-] (m)'], ['SO4', 'sulphate', '[SO4-2]tot (m)'],
    ['Cl', 'chloride', '[Cl]tot (m)'], ['Ca', 'calcium', '[Ca]tot (m)'], ['Mg', 'magnesium', '[Mg]tot (m)'], ['Na', 'sodium', '[Na]tot (m)'],
    ['K', 'potassium', '[K]tot (m)'], ['Si', 'silicon', '[Si]tot (m)'], ['Eh', 'Eh', 'Eh (mV)'], ['Fe', 'iron', '[Fe]tot (m)'],
  ];
  const NAME = Object.fromEntries(ROLES.map(([k, name]) => [k, name]));
  const CONCENTRATIONS = ['Ca', 'Mg', 'Cl', 'Na', 'K', 'SO4', 'Si', 'HCO3', 'Fe'];
  const isConcentration = (key) => CONCENTRATIONS.includes(key);
  /** More than any groundwater, brine or pore water holds, mol/kg. A column whose middle value is above it is in another unit. */
  const MOST = { Ca: 5, Mg: 4, Cl: 10, Na: 7, K: 4, SO4: 1.5, Si: 0.03, HCO3: 0.3, Fe: 0.5 };

  /* ---------------------------------------------------------------------
     Units
     --------------------------------------------------------------------- */
  /** g/mol of what a weight can be given as. */
  const WEIGHT = { Ca: 40.078, Mg: 24.305, Cl: 35.453, Na: 22.98977, K: 39.0983, Fe: 55.845, SO4: 96.06, S: 32.06, Si: 28.0855, SiO2: 60.0843, H4SiO4: 96.1149, HCO3: 61.0168, CaCO3: 100.0869, C: 12.011, CO2: 44.0095 };
  /** Equivalents per mole. */
  const CHARGE = { Ca: 2, Mg: 2, Cl: 1, Na: 1, K: 1, Fe: 2, SO4: 2, HCO3: 1 };
  const AMOUNT = { 'mol/kg': 1, 'mmol/kg': 1e-3, 'umol/kg': 1e-6, 'mol/L': 1, 'mmol/L': 1e-3, 'umol/L': 1e-6 };
  const MASS = { 'g/L': 1, 'mg/L': 1e-3, 'ug/L': 1e-6 };
  const EQUIVALENT = { 'eq/L': 1, 'meq/L': 1e-3 };
  /** How a unit is printed. */
  const PRINTED = { 'umol/kg': 'µmol/kg', 'umol/L': 'µmol/L', 'ug/L': 'µg/L' };

  /** The units a column of a kind may have. */
  function unitsFor(key) {
    if (key === 'Eh') return ['mV', 'V', 'pe'];
    if (key === 'I') return ['mol/kg', 'mmol/kg', 'mol/L', 'mmol/L'];
    if (!isConcentration(key)) return [];
    return [...Object.keys(AMOUNT), ...Object.keys(MASS), ...(CHARGE[key] ? Object.keys(EQUIVALENT) : [])];
  }
  /** What a weight of it may be a weight of. The first is what it is taken for where nothing says. */
  function basesFor(key, kind) {
    if (key === 'SO4') return ['SO4', 'S'];
    if (key === 'Si') return ['Si', 'SiO2', 'H4SiO4'];
    if (key === 'HCO3') return kind === 'tic' ? ['C', 'HCO3', 'CO2'] : ['HCO3', 'CaCO3', ...(kind === 'alk' ? [] : ['C'])];
    return [];
  }

  /** What a number in a column is multiplied by to be mol/kg (eq/kg for an alkalinity). */
  function factorOf(key, unit, basis, kind) {
    if (unit in AMOUNT) return AMOUNT[unit];
    if (unit in EQUIVALENT) return EQUIVALENT[unit] / (CHARGE[key] || 1);
    if (unit in MASS) {
      const of = basis || basesFor(key, kind)[0] || key;
      return MASS[unit] / WEIGHT[of] * (key === 'HCO3' && of === 'CaCO3' ? 2 : 1);
    }
    return NaN;
  }

  /* ---------------------------------------------------------------------
     What the columns hold
     --------------------------------------------------------------------- */
  const text = (v) => String(v === undefined || v === null ? '' : v).trim();
  const isNumber = (v) => { const c = SFNumber.cell(v); return c.value !== undefined; };

  /** The rows turned round, the first column's cells becoming the header. */
  function turned(rows) {
    const width = rows.reduce((a, r) => Math.max(a, r.length), 0);
    const out = [];
    for (let c = 0; c < width; c++) out.push(rows.map((r) => (r[c] === undefined ? '' : r[c])));
    return out;
  }

  /** What a weight is of where the name of a column says it, and the unit does not. */
  const NAMED = [
    ['Si', /^sio2|^silica|^kiselsyra/, 'SiO2'], ['Si', /^h4sio4|^si\(oh\)4/, 'H4SiO4'], ['SO4', /^(so4-?s|s-so4|s)$/, 'S'], ['HCO3', /^co2t$/, 'CO2'],
  ];
  const known = (cells) => SFModel.recogniseColumns(cells.map(text)).map;
  /** The names of a place, as a heading taken apart has them. */
  const PLACE = /^(site|area|location|locality|station|borehole|borrhål|borrhal|plats|område|omrade|lokal)$/;
  const ions = (map) => ['Ca', 'Cl', 'Na', 'SO4', 'HCO3', 'Mg', 'Si', 'K'].filter((k) => k in map).length;

  /** The row that names the columns: the first with pH and two ions or more, or else the one that names the most, or -1. */
  function headerRow(rows) {
    let best = -1, most = 1;
    for (let r = 0; r < Math.min(rows.length, 40); r++) {
      const map = known(rows[r]);
      if ('pH' in map && ions(map) >= 2) return r;
      const n = ions(map) + ('pH' in map ? 1 : 0);
      if (n > most) { most = n; best = r; }
    }
    return best;
  }

  const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN; };

  /**
   * The rows of a file taken for a groundwater table. The result says what
   * every column holds, [{i, header, key, unit, basis, kind, log, from,
   * sample, numbers}], and what is doubtful. `from` is where the unit came
   * from: 'header', 'row', 'others', 'size' or 'usual'.
   */
  function open(rows, from = {}) {
    let table = rows;
    let sideways = false;
    let h = headerRow(rows);
    if (h < 0 || !('pH' in known(rows[h]))) {
      // The waters side by side: pH and the ions named down one of the first columns.
      const t = turned(rows.slice(0, 400));
      for (let c = 0; c < Math.min(3, t.length); c++) {
        const map = known(t[c]);
        if ('pH' in map && ions(map) >= 3) {
          table = [t[c], ...t.slice(0, c), ...t.slice(c + 1)];
          sideways = true;
          h = 0;
          break;
        }
      }
    }
    const numbers = !sideways && rows.numbers;
    const width = table.reduce((a, r) => Math.max(a, r.length), 0);
    const headers = Array.from({ length: width }, (_, c) => (h >= 0 ? text(table[h][c]) : ''));
    const { map, parts } = SFModel.recogniseColumns(headers);
    let first = h + 1;
    // A row of units under the header, or, in a table turned round, the units in a column of their own.
    let units = [];
    for (let r = first; r < Math.min(table.length, first + 2); r++) {
      const u = table[r].map((v) => (typeof v === 'number' ? { unit: '' } : SFModel.unitOf(text(v).replace(/^[([]|[)\]]$/g, ''))));
      const said = u.filter((x) => x.unit).length;
      if (said >= 2 && said >= table[r].filter(isNumber).length) {
        // What may stand between the header and the units, "field, lab, lab", is of the heading as well.
        units = u;
        first = r + 1;
        break;
      }
    }
    const roleAt = [];
    for (const [k, c] of Object.entries(map)) roleAt[c] = k;
    const columns = headers.map((header, i) => {
      const key = roleAt[i] || '';
      const p = parts[i];
      const cells = [];
      for (let r = first; r < table.length && cells.length < 2000; r++) { const v = table[r][i]; if (text(v) !== '') cells.push(v); }
      const values = cells.map((v) => SFNumber.cell(v).value).filter((x) => x !== undefined);
      const col = { i, header, key, unit: p.unit, basis: p.basis, kind: '', log: !!p.log, from: p.unit ? 'header' : '', sample: cells.slice(0, 3).map((v) => (typeof v === 'number' ? SFNumber.write(v) : text(v))), numbers: values.length, cells: cells.length, kinds: new Set(cells.map(text)).size, middle: median(values.map(Math.abs)) };
      if (!col.unit && units[i] && units[i].unit) { col.unit = units[i].unit; col.basis = col.basis || units[i].basis; col.log = col.log || !!units[i].log; col.from = 'row'; }
      if (key && !col.basis) col.basis = (NAMED.find(([k, name]) => k === key && name.test(p.name)) || [])[2] || '';
      if (key === 'HCO3') col.kind = /^alk/.test(p.name) ? 'alk' : /^(dic|tic|c|c\(4\)|co2t)$/.test(p.name) ? 'tic' : 'free';
      if (key === 'Eh' && p.name === 'pe') { col.unit = 'pe'; col.from = 'header'; }
      return col;
    });
    // The waters' names where no header says so: the first column, if it is of texts.
    if (!columns.some((c) => c.key === 'id')) {
      const c = columns.find((x) => !x.key && x.cells > 0 && x.numbers === 0);
      if (c && (c.i === 0 || c.header === '')) c.key = 'id';
    }
    // A group to choose them by where no header says so: a place, beside their names, that several of them share.
    if (columns.some((c) => c.key === 'id') && !columns.some((c) => c.key === 'domain')) {
      const c = columns.find((x) => !x.key && PLACE.test(parts[x.i].name) && x.kinds > 1 && 2 * x.kinds <= x.cells);
      if (c) c.key = 'domain';
    }
    const t = { rows: table, header: h, first, numbers, columns, sideways, name: from.name || '', sheet: from.sheet || '', doubts: [] };
    guessUnits(t);
    return t;
  }

  /** The units that no header and no row of units gives, and what is doubtful in what is there. */
  function guessUnits(t) {
    const doubt = (key, why) => t.doubts.push({ key, text: why });
    const conc = t.columns.filter((c) => isConcentration(c.key));
    const open = conc.filter((c) => !c.unit || !unitsFor(c.key).includes(c.unit));
    const said = conc.filter((c) => !open.includes(c));
    if (open.length) {
      let unit = 'mol/kg', from = 'usual';
      const names = open.map((c) => c.header || NAME[c.key]).join(', ');
      if (said.length) {
        const count = {};
        for (const c of said) count[c.unit] = (count[c.unit] || 0) + 1;
        unit = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
        from = 'others';
        doubt('unit', `${names}: no unit is given. Taken for ${PRINTED[unit] || unit}, as the other columns are.`);
      } else {
        // Judged by the middle of a column, so that one mistyped cell does not turn the table.
        const over = open.filter((c) => !c.log && c.middle > MOST[c.key]).sort((a, b) => b.middle / MOST[b.key] - a.middle / MOST[a.key])[0];
        if (over) {
          unit = byBalance(t, open);
          from = 'size';
          doubt('unit', `No unit is given, and ${over.header || NAME[over.key]} of ${SFNumber.print(over.middle)} cannot be mol/kg. Taken for ${PRINTED[unit] || unit}, with which the charges of the waters come nearest to balancing.`);
        }
      }
      for (const c of open) { c.unit = unit; c.from = from; }
    }
    for (const c of t.columns) {
      if (c.key === 'I' && !unitsFor('I').includes(c.unit)) {
        c.unit = c.middle > 5 ? 'mmol/kg' : 'mol/kg';
        c.from = c.middle > 5 ? 'size' : 'usual';
        if (c.from === 'size') doubt('I', `An ionic strength of ${SFNumber.print(c.middle)} cannot be mol/kg. Taken for mmol/kg.`);
      }
      if (c.key === 'Eh' && !unitsFor('Eh').includes(c.unit)) {
        const volts = c.middle > 0 && c.middle <= 1.2;
        c.unit = volts ? 'V' : 'mV';
        c.from = volts ? 'size' : 'usual';
        if (volts) doubt('Eh', `An Eh of about ${SFNumber.print(c.middle, 2)} in size is taken for volts.`);
      }
      if (c.key === 'HCO3' && c.kind === 'alk' && c.unit in MASS && !c.basis) doubt('HCO3', 'An alkalinity in weight is given as HCO3 by some laboratories and as CaCO3 by others. Taken as HCO3.');
      if (isConcentration(c.key) && c.from !== 'size' && !c.log && c.middle * factorOf(c.key, c.unit, c.basis, c.kind) > MOST[c.key]) doubt(c.key, `${c.header || NAME[c.key]}: ${SFNumber.print(c.middle)} ${PRINTED[c.unit] || c.unit} is more than a groundwater holds. Is the unit right?`);
    }
    const have = new Set(t.columns.map((c) => c.key));
    t.missing = SFModel.REQUIRED.filter((k) => !have.has(k));
  }

  /** Of the units that numbers too large for mol/kg may have, the one that lets the charges of the waters balance best. */
  function byBalance(t, cols) {
    const at = Object.fromEntries(t.columns.filter((c) => c.key).map((c) => [c.key, c]));
    let best = 'mg/L', off = Infinity;
    for (const unit of ['mg/L', 'mmol/L']) {
      let sum = 0, n = 0;
      for (let r = t.first; r < Math.min(t.rows.length, t.first + 200); r++) {
        const eq = (k) => {
          if (!at[k]) return 0;
          const v = SFNumber.cell(t.rows[r][at[k].i]).value;
          return v > 0 ? v * factorOf(k, cols.includes(at[k]) ? unit : at[k].unit, at[k].basis, at[k].kind) * CHARGE[k] : 0;
        };
        const cat = eq('Ca') + eq('Mg') + eq('Na') + eq('K'), an = eq('Cl') + eq('SO4') + eq('HCO3');
        if (cat > 0 && an > 0) { sum += Math.abs(cat - an) / (cat + an); n++; }
      }
      const mean = n ? sum / n : Infinity;
      if (mean < off - 1e-6) { off = mean; best = unit; }
    }
    return best;
  }

  /* ---------------------------------------------------------------------
     The waters
     --------------------------------------------------------------------- */
  const HOW = {
    below: 'limit',        // a value given as "<x": 'limit' takes x, 'half' x/2, 'out' leaves the row out
    fill: {},              // {key: a number for every water}, for a column the table has not
    compute: true,         // an ionic strength the table has not is worked out
  };

  /**
   * The waters of a table that was opened, in mol/kg:
   *
   *   waters   [{pH, Ca, Mg, Cl, …, id, domain, row}], `row` as the file counts
   *   left     [{row, why}]: the rows that could not be used
   *   notes    what was done to the values, in words
   *
   * `how.plan` is a compiled dataset, whose major ions are used where an
   * ionic strength or a free HCO3- has to be worked out.
   */
  function read(t, how = {}) {
    const opt = { ...HOW, ...how, fill: { ...HOW.fill, ...(how.fill || {}) } };
    const cols = {};
    for (const c of t.columns) if (c.key && !(c.key in cols)) cols[c.key] = c;
    const given = (k) => k in cols || Number.isFinite(opt.fill[k]);
    if (!('Si' in cols) && !Number.isFinite(opt.fill.Si)) opt.fill.Si = TINY;
    const computeI = opt.compute && !given('I');
    const missing = SFModel.REQUIRED.filter((k) => !given(k) && !(k === 'I' && computeI));
    const count = { below: 0, above: 0, about: 0, zero: 0, computed: 0, free: 0 };
    const waters = [], left = [];
    if (missing.length) return { waters, left, notes: [], missing };
    const rowOf = (r) => (t.numbers ? t.numbers[r] : t.sideways ? `column ${r + 1}` : r + 1);
    for (let r = t.first; r < t.rows.length; r++) {
      const row = t.rows[r];
      if (!row || row.every((v) => text(v) === '')) continue;
      const w = { row: rowOf(r) };
      const why = [];
      let below = 0, above = 0, about = 0, zero = 0;
      for (const [k, c] of Object.entries(cols)) {
        if (k === 'id' || k === 'domain') { w[k] = typeof row[c.i] === 'number' ? SFNumber.write(row[c.i]) : text(row[c.i]); continue; }
        const cell = SFNumber.cell(row[c.i]);
        if (cell.bad !== undefined) { why.push(`${c.header || NAME[k]} is “${cell.bad.slice(0, 40)}”`); continue; }
        if (cell.missing) { w[k] = NaN; continue; }
        let v = cell.value;
        if (cell.below) {
          if (opt.below === 'out') { why.push(`${c.header || NAME[k]} is below a limit`); continue; }
          if (opt.below === 'half') v /= 2;
          below++;
        }
        if (cell.above) above++;
        if (cell.about) about++;
        if (c.log) v = Math.pow(10, v);
        if (k === 'Eh') v *= c.unit === 'V' ? 1000 : c.unit === 'pe' ? 59.16 : 1;
        else if (k === 'I') v *= AMOUNT[c.unit];
        else if (k !== 'pH') {
          if (v < 0) { why.push(`${c.header || NAME[k]} is ${SFNumber.print(v)}, below zero`); continue; }
          if (v === 0) { zero++; v = TINY; } else v *= factorOf(k, c.unit, c.basis, c.kind);
          if (v > 10) { why.push(`${c.header || NAME[k]} comes to ${SFNumber.print(v, 3)} mol/kg: is the unit right?`); continue; }
        }
        w[k] = v;
      }
      for (const [k, v] of Object.entries(opt.fill)) if (Number.isFinite(v) && !(k in cols)) w[k] = v;
      if (Number.isFinite(w.pH) && (w.pH < 0 || w.pH > 14)) why.push(`pH ${SFNumber.print(w.pH)} is not between 0 and 14`);
      if (Number.isFinite(w.I) && (w.I < 0 || w.I > 30)) why.push(`the ionic strength is ${SFNumber.print(w.I, 3)} mol/kg`);
      if (Number.isFinite(w.Eh) && Math.abs(w.Eh) > 2500) why.push(`Eh is ${SFNumber.print(w.Eh)} mV`);
      const absent = SFModel.REQUIRED.filter((k) => !Number.isFinite(w[k]) && !(k === 'I' && computeI));
      if (!why.length && absent.length) why.push(`no value for ${absent.join(', ')}`);
      if (why.length) { left.push({ row: w.row, id: w.id || '', why: why.join('; '), missing: absent }); continue; }
      // What the analysis does not say, worked out from what it does.
      const kind = cols.HCO3 ? cols.HCO3.kind : 'free';
      if (opt.plan && (computeI || kind !== 'free')) {
        const whole = { ...w, Ca: w.Ca + (Number.isFinite(w.Mg) ? w.Mg : 0) };
        const done = SFWater.complete(opt.plan, whole, { I: computeI, ...(kind !== 'free' ? { HCO3: { kind, amount: w.HCO3 } } : {}) });
        if (!Number.isFinite(done.I) || !Number.isFinite(done.HCO3)) { left.push({ row: w.row, id: w.id || '', why: 'its ions could not be worked out', missing: [] }); continue; }
        if (computeI) { w.I = done.I; count.computed++; }
        if (kind !== 'free') { w.HCO3 = done.HCO3; count.free++; }
      }
      count.below += below; count.above += above; count.about += about; count.zero += zero;
      waters.push(w);
    }
    return { waters, left, notes: notesOf(t, cols, opt, count, waters.length), missing: [] };
  }

  /** What was done to the values, in words, for the table's card and for the files written. */
  function notesOf(t, cols, opt, count, n) {
    const out = [];
    const many = (k, one, more) => (k === 1 ? `1 ${one}` : `${k.toLocaleString('en')} ${more}`);
    if (!n) return out;
    if (t.sideways) out.push('The table has the waters side by side and was turned round.');
    if (count.computed) out.push('The ionic strength is worked out from the ions, since the table has none.');
    if (count.free) out.push(`The free HCO3- is worked out from the ${cols.HCO3.kind === 'tic' ? 'total carbonate' : 'alkalinity'}.`);
    if (!('Si' in cols)) out.push(opt.fill.Si === TINY ? 'Silicon is not in the table: 1e−20 mol/kg.' : `Silicon is not in the table: ${SFNumber.print(opt.fill.Si)} mol/kg in every water.`);
    for (const [k, v] of Object.entries(opt.fill)) if (k !== 'Si' && Number.isFinite(v) && !(k in cols)) out.push(`${NAME[k] ? NAME[k][0].toUpperCase() + NAME[k].slice(1) : k} is not in the table: ${SFNumber.print(v)} ${k === 'Eh' ? 'mV ' : k === 'pH' ? '' : 'mol/kg '}in every water.`);
    if (count.below) out.push(`${many(count.below, 'value', 'values')} below a limit taken ${opt.below === 'half' ? 'at half of it' : 'at the limit'}.`);
    if (count.above) out.push(`${many(count.above, 'value', 'values')} above a limit taken at the limit.`);
    if (count.about) out.push(`${many(count.about, 'value', 'values')} marked as approximate, “~” or “ca”, taken as given.`);
    if (count.zero) out.push(`${many(count.zero, 'zero', 'zeros')} taken as 1e−20 mol/kg.`);
    if (Object.values(cols).some((c) => /\/L$/.test(c.unit) && isConcentration(c.key))) out.push('A litre of the water is taken for a kilogram.');
    return out;
  }

  /* ---------------------------------------------------------------------
     A table of waters looked at
     --------------------------------------------------------------------- */
  const MEASURES = ['pH', 'I', 'HCO3', 'SO4', 'Cl', 'Ca', 'Mg', 'Na', 'K', 'Si', 'Eh', 'Fe'];

  /** The percentiles of every quantity the waters have: {key: {n, min, p5, p50, p95, max}}. */
  function statistics(waters) {
    const out = {};
    for (const k of MEASURES) {
      const s = Float64Array.from(waters.filter((w) => Number.isFinite(w[k])), (w) => w[k]).sort();
      if (!s.length) continue;
      const q = (p) => SFModel.quantileSorted(s, p);
      out[k] = { n: s.length, min: s[0], p5: q(0.05), p50: q(0.5), p95: q(0.95), max: s[s.length - 1] };
    }
    return out;
  }

  /** The waters as rows, with headers this file reads back. */
  function toRows(waters) {
    const used = ROLES.filter(([k]) => waters.some((w) => (k === 'id' || k === 'domain' ? w[k] : Number.isFinite(w[k]))));
    return [used.map(([, , header]) => header), ...waters.map((w) => used.map(([k]) => (k === 'id' || k === 'domain' ? w[k] || '' : Number.isFinite(w[k]) ? w[k] : '')))];
  }

  return Object.freeze({ ROLES, NAME, MEASURES, PRINTED, unitsFor, basesFor, factorOf, isConcentration, open, read, statistics, toRows, isMass: (u) => u in MASS });
}));

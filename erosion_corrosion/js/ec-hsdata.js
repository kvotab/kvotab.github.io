/* ==========================================================================
   EROSION_CORROSION.HTML: SULPHIDE DISTRIBUTIONS

   The tables of the workbook's sheet "HSData" -- HSForsmark, HSLaxemar and
   HSTest -- with the values the workbook holds (SKBdoc 1895159, v 2.0), plus
   the two generated distributions the later versions use in place of the
   one-point HSGeneric table: a shifted lognormal given by mean, standard
   deviation and shift (the 2.4 Python port), and a log10-normal given by its
   mean and standard deviation in log10 units (the @Risk workbook, SKBdoc
   2057353: 10^RiskNormal(-5.79757, 0.63849)). And tables of the user's own:
   numbers pasted in, or the named series of a workbook or a text file.

   Concentrations are in mol/L. Every table is returned sorted in descending
   order because that is how the model reads it (see ec-model.js).

   HSForsmark: 40 sulphide analyses from Forsmark plus 6 below the detection
   limit set to 10^-6.9 (sheet "History", v 0_4). HSLaxemar: the distribution
   from the review version of the sulphide report (v 0_8). HSTest: 10 values
   1E-4·85/(85+k), k = 0..9, which with the test hydro file give corrosion
   times of 850,000 to 940,000 years in steps of 10,000 (SKBdoc 1895157,
   section 5).
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = node ? factory(require('./ec-model.js'), require('./ec-tables.js'), require('./ec-text.js'))
    : factory(root.ECModel, root.ECTables, root.ECText);
  if (node) module.exports = api;
  root.ECHS = api;
}(typeof self !== 'undefined' ? self : globalThis, function (ECModel, ECTables, ECText) {
  'use strict';

  const HS_FORSMARK = Float64Array.from([
    0.00012006486621343476, 1.21936006985592e-05, 1.1476330069232181e-05, 1.0603131042225406e-05, 1.0072974490114138e-05, 9.761117694754565e-06,
    6.4242499844071555e-06, 5.363936880184613e-06, 4.9273373666812115e-06, 4.303623775962072e-06, 4.241252416890158e-06, 3.5863531466350657e-06,
    3.3992390694193183e-06, 3.3680533898833637e-06, 2.5260400424125205e-06, 2.3701116447327367e-06, 2.1206262084450826e-06, 1.933512131229336e-06,
    1.8087694130855074e-06, 1.4657269381899803e-06, 1.4657269381899803e-06, 1.060313104222541e-06, 1.0291274246865824e-06, 9.043847065427537e-07,
    8.420133474708392e-07, 7.48456308862968e-07, 7.172706293270124e-07, 5.613422316472265e-07, 5.613422316472265e-07, 4.36599513503399e-07,
    3.742281544314839e-07, 3.4304247489552707e-07, 3.1185679535957037e-07, 2.8067111582361323e-07, 2.8067111582361323e-07, 2.8067111582361323e-07,
    2.494854362876566e-07, 2.1829975675169945e-07, 1.2474271814382826e-07, 1.2474271814382826e-07, 1.2474271814382826e-07, 1.2474271814382826e-07,
    1.2474271814382826e-07, 1.2474271814382826e-07, 1.2474271814382826e-07, 1.2474271814382826e-07,
  ]);

  const HS_LAXEMAR = Float64Array.from([
    7.79641988398927e-05, 3.49279610802719e-05, 2.7568140709786014e-05, 2.3139774215680115e-05, 2.023950601883612e-05, 1.652841015405724e-05,
    1.256782885299068e-05, 9.043847065427545e-06, 8.919104347283718e-06, 5.800536393688016e-06, 5.613422316472261e-06, 5.145637123432909e-06,
    4.147695378282289e-06, 2.80671115823613e-06, 2.5572257219484773e-06, 2.3077402856608215e-06, 2.182997567516993e-06, 1.7152123744776373e-06,
    1.652841015405725e-06, 1.5592839767978535e-06, 1.4345412586540248e-06, 1.1850558223663684e-06, 1.1226844632944531e-06, 9.979417451506246e-07,
    9.66756065614668e-07, 9.355703860787124e-07, 9.043847065427537e-07, 8.73199027006798e-07, 7.796419883989268e-07, 7.796419883989268e-07,
    6.860849497910543e-07, 6.548992702550992e-07, 5.613422316472265e-07, 5.301565521112706e-07, 3.1185679535957037e-07, 3.1185679535957037e-07,
    2.1829975675169945e-07, 2.1829975675169945e-07, 1.871140772157423e-07, 1.2474271814382826e-07, 1.2474271814382826e-07, 1.2474271814382826e-07,
    9.355703860787113e-08, 9.355703860787113e-08, 9.355703860787113e-08, 9.355703860787113e-08, 9.355703860787113e-08, 9.355703860787113e-08,
    9.355703860787113e-08, 9.355703860787113e-08, 9.355703860787113e-08,
  ]);

  /** 1E-4·85/(85+k): the table the code documentation's test case expects. */
  const HS_TEST = Float64Array.from(Array.from({ length: 10 }, (_, k) => 1e-4 * 85 / (85 + k)));

  const TABLES = Object.freeze({
    HSForsmark: { label: 'HSForsmark: 46 values, Forsmark (PSAR)', values: HS_FORSMARK },
    HSLaxemar: { label: 'HSLaxemar: 51 values, Laxemar', values: HS_LAXEMAR },
    HSTest: { label: 'HSTest: 10 values for the code test', values: HS_TEST },
  });

  /** Defaults of the generated distributions. */
  const GENERIC_DEFAULTS = Object.freeze({
    kind: 'shifted-lognormal',   // or 'log10-normal'
    mean: 6.29301e-6,            // mol/L    (2.4 port: hs_generic_mean)
    std: 3.16131e-5,             // mol/L    (hs_generic_std)
    shift: 1.2e-7,               // mol/L    (hs_generic_shift)
    mu10: -5.79757,              // log10(mol/L)   (@Risk workbook)
    sigma10: 0.63849,
    n: 1000,
  });

  /**
   * Quantiles of a lognormal distribution, descending.
   *
   * Deterministic midpoint quantiles p_k = (k - 1/2)/n rather than random
   * draws: the 2.4 port draws n random probabilities with a fixed seed and
   * the @Risk workbook samples with Latin hypercube; both are approximations
   * of exactly these quantiles, and these need no random number generator to
   * be reproduced.
   */
  function generic(opts) {
    const o = { ...GENERIC_DEFAULTS, ...(opts || {}) };
    const n = Math.max(1, Math.min(200000, Math.round(o.n)));
    const out = new Float64Array(n);
    if (o.kind === 'log10-normal') {
      for (let k = 0; k < n; k++) {
        const p = (k + 0.5) / n;
        out[n - 1 - k] = Math.pow(10, o.mu10 + o.sigma10 * ECModel.normInv(p));
      }
      return out;
    }
    // A shifted lognormal with the given arithmetic mean and standard
    // deviation of the unshifted part: sigma² = ln(1 + (std/mean)²),
    // mu = ln(mean) - sigma²/2.
    const s2 = Math.log(1 + (o.std / o.mean) ** 2);
    const mu = Math.log(o.mean) - s2 / 2;
    const s = Math.sqrt(s2);
    for (let k = 0; k < n; k++) {
      const p = (k + 0.5) / n;
      out[n - 1 - k] = Math.exp(mu + s * ECModel.normInv(p)) + o.shift;
    }
    return out;
  }

  /* ---------------------------------------------------------------------
     Tables of the user's own
     --------------------------------------------------------------------- */

  /** The units sulphide is given in, and what one of them is in mol/L. */
  const UNITS = Object.freeze([
    ['M', 'mol/L', 1],
    ['mM', 'mmol/L', 1e-3],
    ['µM', 'µmol/L', 1e-6],
    ['mg/L', 'mg/L, as sulphur', 1e-3 / ECText.SULPHUR],
  ]);
  /** Numbers that are in one of the units, in mol/L. */
  const toMolar = (numbers, unit) => {
    const f = UNITS.find((u) => u[0] === unit)[2];
    return Float64Array.from(numbers, (x) => ECText.inUnit(x, f));
  };

  /** Above this, in mol/L, a value is hardly a sulphide concentration of deep groundwater: 0.01 mol/L is 320 mg/L. */
  const UNLIKELY = 0.01;

  const descending = (values) => Float64Array.from(values).sort().reverse();

  /**
   * Numbers out of pasted text: any separator, decimal comma allowed when no
   * dot occurs in the token, and anything that is not a positive finite
   * number is dropped and counted.
   */
  function parseCustom(text, unit = 'M') {
    const values = [];
    let dropped = 0;
    const take = (tok) => {
      if (!tok) return;
      let x = Number(tok);
      if (Number.isNaN(x)) x = ECText.number(tok);         // 6·10⁻⁶ and the like
      if (Number.isFinite(x) && x > 0) values.push(x); else dropped++;
    };
    for (const chunk of String(text || '').split(/[\s;]+/)) {
      if (!chunk.includes(',')) { take(chunk); continue; }
      // A comma inside a chunk is a decimal comma when the chunk is one
      // number written that way, and a separator otherwise.
      if (/^[-+]?\d+,\d+(?:[eE][-+]?\d+)?$/.test(chunk)) { take(chunk.replace(',', '.')); continue; }
      for (const tok of chunk.split(',')) take(tok);
    }
    return { values: toMolar(descending(values), unit), dropped };
  }

  /**
   * The percentiles typed for the values to be cut at: numbers between 0 and
   * 100, in any order; at most four, since five groups are as many as the
   * colours tell apart. Null if it is not that.
   */
  function percentiles(text) {
    const { values, dropped } = parseCustom(text);
    const cuts = [...new Set(values)].reverse();
    return dropped || !cuts.length || cuts.length > 4 || cuts[cuts.length - 1] >= 100 ? null : cuts;
  }

  /** What a heading says of its unit: 'mean_mmol', 'HS [mM]', 'Sulphide (mg/L)'. Null when it says nothing. */
  function unitOfHeading(heading) {
    const h = String(heading);
    const said = (h.match(/[[(]([^\])]*)[\])]\s*$/) || [])[1] || (h.match(/_([a-zµμ/]+)$/i) || [])[1] || '';
    const u = said.trim().replace('μ', 'µ');
    if (/^(mmol(\/(l|dm3|dm³|kg))?|mm)$/i.test(u) && u !== 'mm' && u !== 'MM') return 'mM';
    if (/^(µ|u)(mol(\/(l|dm3|dm³|kg))?|M)$/i.test(u)) return 'µM';
    if (/^mg(\/(l|dm3|dm³|kg))?$/i.test(u)) return 'mg/L';
    if (u === 'M' || /^mol(\/(l|dm3|dm³|kg))?$/i.test(u)) return 'M';
    return null;
  }

  /** Columns that go along with a distribution and are not one. */
  const NOT_VALUES = /^(#|no\.?|nr|n|index|id|sample|realisation|realization|rank|probability|prob\.?|p|cdf|ccdf|ecdf|percentile|quantile|cumulative.*|date|depth.*|secup|seclow|borehole)$/i;

  const filled = (c) => String(c ?? '').trim() !== '';
  const isNumber = (c) => (typeof c === 'number' ? Number.isFinite(c) : filled(c) && Number.isFinite(ECTables.toNumber(c)));
  /** 1, 2, 3, ... or the same backwards: the numbers of the rows. */
  const isCount = (a) => a.length > 2 && a.every((x, i) => Number.isInteger(x) && (i === 0 || Math.abs(x - a[i - 1]) === 1));

  /**
   * The sulphide series of one table: each column of positive numbers under
   * a heading, but not the ones that go along with it (sample, probability,
   * row numbers), nor one that is there again in another unit ('p5_mmol'
   * beside 'p5'). A cell that is no positive number ('<0.02') is left out and
   * counted; a column with more of those than numbers is no series.
   *
   * @param {Array[]} rows  the cells, numbers or text
   * @param {string} sheet  the sheet's or the file's name, for names such as 'mean'
   * @returns {{name, sheet, unit, said, given, values, dropped}[]} `given` in
   *   the unit of the table and `values` in mol/L, both highest first
   */
  function seriesOf(rows, sheet = '') {
    const first = rows.findIndex((r) => r.some(isNumber));
    if (first < 0) return [];
    // The heading: the nearest row above the first numbers with anything in it.
    let at = first - 1;
    while (at >= 0 && !rows[at].some(filled)) at--;
    const heads = at >= 0 ? rows[at].map((c) => ECTables.cleanHeader(c)) : [];
    const width = rows.slice(first).reduce((w, r) => Math.max(w, r.length), 0);
    const out = [];
    for (let j = 0; j < width; j++) {
      const head = heads[j] || '';
      if (NOT_VALUES.test(head) || (!head && at >= 0)) continue;
      const numbers = [];
      let dropped = 0;
      for (let i = first; i < rows.length; i++) {
        const c = rows[i][j];
        if (!filled(c)) continue;
        const x = isNumber(c) ? ECTables.toNumber(c) : NaN;
        if (x > 0) numbers.push(x); else dropped++;
      }
      if (!numbers.length || dropped > numbers.length || isCount(numbers)) continue;
      const said = unitOfHeading(head);
      const given = descending(numbers);
      out.push({ head, name: head || (width > 1 ? `column ${j + 1}` : sheet || 'values'), sheet, unit: said || 'M', said: !!said, dropped, given, values: toMolar(given, said || 'M') });
    }
    // 'p5_mmol' beside 'p5' is the same series twice: the one in mol/L stays.
    const plain = new Set(out.filter((s) => !s.said).map((s) => s.head.toLowerCase()));
    const own = out.filter((s) => !(s.said && s.head.includes('_') && plain.has(s.head.replace(/_[^_]*$/, '').toLowerCase())));
    // 'mean' says nothing without the name of its sheet.
    for (const s of own) if (sheet && (/^(p\d+|mean|median|min|max|value|values|hs|hs-|hs⁻|sulphide|sulfide|concentration)\b/i.test(s.name) || /^column \d+$/.test(s.name))) s.name = `${sheet}: ${s.name}`;
    return own;
  }

  const sameValues = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  /**
   * Every sulphide series of a file (a File, or anything with name,
   * arrayBuffer() and text()): the columns of a workbook's sheets, or of a
   * text table. Series that are there twice are given once.
   */
  async function loadSeries(file) {
    const name = file.name || 'sulphide values';
    const found = [];
    const take = (list) => {
      for (const s of list) {
        if (found.some((f) => sameValues(f.values, s.values))) continue;
        // a name of its own for each, by which the page finds it again
        const called = (as) => found.find((f) => f.name === as);
        const own = called(s.name) && called(s.name).sheet !== s.sheet ? `${s.name} (sheet ${s.sheet})` : s.name;
        let label = own;
        for (let k = 2; called(label); k++) label = `${own} (${k})`;
        found.push({ ...s, name: label });
      }
    };
    if (/\.xls[xm]$/i.test(name)) {
      const book = await ECTables.workbook(await file.arrayBuffer());
      for (const sheet of book.names) take(seriesOf(await book.rows(sheet), book.names.length > 1 ? sheet : ECText.bare(name)));
    } else if (/\.xls$/i.test(name)) {
      throw new Error('an .xls of the old kind cannot be read: save it as .xlsx or CSV.');
    } else {
      const text = await file.text();
      const lines = text.replace(/^\ufeff/, '').split(/\r\n|\r|\n/).filter((l) => l.trim() && !l.trim().startsWith('#'));
      const delim = ECTables.detectDelimiter(lines[0] || '');
      let rows = lines.map((l) => ECTables.splitLine(l, delim));
      // Numbers on one line are a column too. With one number a line, 'HS (mmol/L)'
      // is one heading and '0,5' one number, unless the heading is as 'No,HS'.
      const whole = (l) => !Number.isNaN(ECTables.toNumber(l.replace(/^\s*[<>≤≥~]/, '')));
      const parted = lines.length && !whole(lines[0]) && /,\S/.test(lines[0]);
      if (lines.length === 1 && !whole(lines[0])) rows = rows[0].map((c) => [c]);
      else if (rows.slice(1).every((r, i) => r.length === 1 || (!parted && whole(lines[i + 1])))) rows = lines.map((l) => [l]);
      take(seriesOf(rows, ECText.bare(name)));
    }
    if (!found.length) throw new Error('no column of positive numbers was found in it.');
    return found;
  }

  /** What is odd about a table of values, as sentences. */
  function remarks(values) {
    const d = describe(values);
    const out = [];
    if (d.max > UNLIKELY) out.push(`The highest value is ${ECText.fmt(d.max)} mol/L, or ${ECText.fmt(d.max * 1000 * ECText.SULPHUR)} mg/L as sulphur, more than groundwater at repository depth has: is the unit right?`);
    return out;
  }

  /** The count, the ends and the mean of the values of a distribution: by one loop, since 200,000 spread into Math.min run past the stack. */
  function describe(values) {
    let min = Infinity, max = 0, sum = 0;
    for (const x of values) {
      sum += x;
      if (x < min) min = x;
      if (x > max) max = x;
    }
    return { n: values.length, min, max, mean: sum / values.length };
  }

  return { TABLES, HS_FORSMARK, HS_LAXEMAR, HS_TEST, GENERIC_DEFAULTS, UNITS, toMolar, generic, parseCustom, percentiles, seriesOf, loadSeries, unitOfHeading, remarks, describe };
}));

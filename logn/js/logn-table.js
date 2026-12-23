/* ==========================================================================
   logn.html: A TABLE OF LOGNORMALS, CONVERTED ROW BY ROW

   A pasted table -- a name and two numbers in each row, with a heading or
   without -- read into columns, what each column is taken for, and every
   row worked out by logn/js/logn-model.js; and any table of the page as text
   for a spreadsheet or a CSV file. Nothing of the page is in it:
   logn/js/logn-ui-table.js draws it and logn/tests/test-table.mjs checks it
   under Node. It is LognTable in the browser.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root.LognModel, root.LognNumber);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LognTable = api;
}(typeof self !== 'undefined' ? self : this, function (M, LognNumber) {
  'use strict';

  /* The most rows worked out at once, and columns looked at. */
  const ROWS = 20000, COLUMNS = 40;

  /* What a column can be: nothing, the row's name, a metric, or a
     percentile, p with its number. */
  const METRICS = ['mu', 'mean', 'GM', 'mode', 'sigma', 'SD', 'GSD', 'CV', 'error'];

  /* What the headings of a table call them, in English and in Swedish: the
     heading in small letters, without its unit and with single blanks. */
  const HEADINGS = {
    mu: /^(?:μ|µ|mu|mean ?log|log ?-?mean|ln ?mean|mean of ln ?\(?x\)?|mean ln ?\(?x\)?|medel(?:värde)? (?:av|för) ln ?\(?x\)?)$/,
    sigma: /^(?:σ|sigma|sd ?log|log ?-?sd|ln ?sd|sd of ln ?\(?x\)?|sd ln ?\(?x\)?|(?:log|ln) ?-?(?:std|stdev|standard deviation))$/,
    GM: /^(?:gm|geo(?:metric|\.)? ?mean|geomean|median|p50|geometriskt medel(?:värde)?)$/,
    GSD: /^(?:gsd|geo(?:metric|\.)? ?(?:sd|std|stdev|st\.? ?dev\.?|standard deviation)|geometrisk standardavvikelse)$/,
    mean: /^(?:mean|average|am|arith(?:metic|\.)? ?mean|expected value|medel(?:värde)?|aritmetiskt medel(?:värde)?|väntevärde)$/,
    SD: /^(?:sd|s\.d\.|std|stdev|std\.? ?dev\.?|st\.? ?dev\.?|standard deviation|arith(?:metic|\.)? ?(?:sd|standard deviation)|standardavvikelse|stdav)$/,
    CV: /^(?:cv|c\.v\.|coefficient of variation|rsd|rel(?:ative|\.)? ?(?:sd|std|standard deviation)|variationskoefficient)$/,
    mode: /^(?:mode|most likely|most probable(?: value)?|best estimate|typvärde)$/,
    error: /^(?:ef|error ?factor|felfaktor)$/,
    name: /^(?:name|id|parameter|element|nuclide|radionuclide|isotope|species|substance|sample|site|no\.?|nr\.?|#|namn|ämne|grundämne|nuklid|prov|beteckning)$/,
  };
  const PERCENTILE = /^(?:p|q|percentile ?|perc\.? ?|quantile ?)(\d{1,2}(?:[.,]\d+)?)(?: ?%)?$|^(\d{1,2}(?:[.,]\d+)?) ?(?:%|(?:st|nd|rd|th|:e)?[- ]?(?:%-?ile|percentile|perc\.?|percentilen|%))$/;

  /** What a heading says its column is: a metric, 'p95', 'name' or ''. */
  function meaning(heading) {
    const text = String(heading || '').toLowerCase().replace(/\s*[[(](?!x\))[^\])]*[\])]\s*$/, '').replace(/[\s_]+/g, ' ').trim();
    for (const [what, pattern] of Object.entries(HEADINGS)) if (pattern.test(text)) return what;
    const p = PERCENTILE.exec(text);
    if (!p) return '';
    const value = Number((p[1] || p[2]).replace(',', '.'));
    /* q0.95 is a share, p95 a percentile */
    const percent = value < 1 && /^(?:q|quantile)/.test(text) ? +(value * 100).toPrecision(12) : value;
    return percent > 0 && percent < 100 ? `p${percent}` : '';
  }

  /* The cells of a line between `mark`s, a cell in quotes whole and with its
     doubled quotes made single. */
  function splitAt(line, mark) {
    const cells = [];
    let cell = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quoted) {
        if (c !== '"') cell += c;
        else if (line[i + 1] === '"') { cell += c; i++; } else quoted = false;
      } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
      else if (c === mark) { cells.push(cell.trim()); cell = ''; }
      else cell += c;
    }
    cells.push(cell.trim());
    return cells;
  }
  const isNumber = (cell) => cell !== '' && (LognNumber.read(cell).state === 'number' || LognNumber.read(cell, 'percent').state === 'number');

  /* The cells of a line between blanks. All that is no number at its start
     is its name; two blanks or more part the words of a heading. */
  function splitAtBlanks(line) {
    const pieces = line.replace(/(\d)\s+%/g, '$1%').split(/\s+/), wide = line.split(/\s{2,}/);
    let last = pieces.length;
    while (last > 0 && isNumber(pieces[last - 1])) last--;
    if (last === pieces.length) return wide.length > 1 ? wide : pieces;
    return last === 0 ? pieces : [pieces.slice(0, last).join(' '), ...pieces.slice(last)];
  }

  /* What parts the cells: tabs where there are any, then semicolons, then
     commas where they are no decimal marks, then blanks. A comma is a
     decimal mark as in a list of values, where a line then still has two
     numbers. */
  function markOf(lines) {
    if (lines.some((line) => line.includes('\t'))) return '\t';
    if (lines.some((line) => line.includes(';'))) return ';';
    if (!lines.some((line) => line.includes(','))) return ' ';
    const decimal = LognNumber.commaRole(lines.join('\n')) === 'decimal'
      && lines.some((line) => splitAtBlanks(line).filter(isNumber).length >= M.SLOT_COUNT);
    return decimal ? ' ' : ',';
  }

  /**
   * A pasted table: its heading, its columns and what each is taken for.
   *
   * @param {string} text
   * @returns {?{heading: ?string[], rows: string[][], columns: Array<{title: string, what: string, numbers: boolean}>, mark: string, more: number}}
   *   null for a text with nothing in it; `mark` what parts the cells; `more`
   *   the rows past the most that are worked out
   */
  function parse(text) {
    const lines = String(text || '').replace(/^\ufeff/, '').split(/\r\n|\r|\n/).map((line) => line.replace(/\s+$/, '')).filter((line) => line.trim());
    if (!lines.length) return null;
    /* leading blanks part nothing, but a leading tab is an empty cell */
    const mark = markOf(lines), all = lines.map((line) => (mark === ' ' ? splitAtBlanks(line.trim()) : splitAt(line, mark)));
    const numbers = (row) => row.filter(isNumber).length;
    /* A heading is a first line with a word where the next line has a number,
       and with no number of its own but a percentile's. */
    const heading = all.length > 1 && numbers(all[0]) === 0 && numbers(all[1]) > 0 ? all[0]
      : all.length > 1 && all[0].filter((cell) => meaning(cell)).length >= 2 ? all[0] : null;
    let rows = heading ? all.slice(1) : all;
    const more = Math.max(0, rows.length - ROWS);
    if (more) rows = rows.slice(0, ROWS);
    const count = Math.min(COLUMNS, Math.max(...rows.slice(0, 200).map((row) => row.length), heading ? heading.length : 0));
    const columns = Array.from({ length: count }, (_, i) => {
      const filled = rows.slice(0, 200).filter((row) => (row[i] || '') !== '');
      return { title: heading ? heading[i] || '' : '', what: '', numbers: filled.length > 0 && filled.filter((row) => isNumber(row[i])).length * 2 > filled.length };
    });
    /* A heading written over blanks can be a word short: the names have none. */
    if (heading && mark === ' ' && heading.length === count - 1 && !columns[0].numbers) {
      for (let i = count - 1; i > 0; i--) columns[i].title = heading[i - 1];
      columns[0].title = '';
    }
    /* What the headings say, two metrics that go together at most; then,
       where they say nothing, the mean and the sd of the first two columns
       of numbers. */
    const taken = [];
    for (const column of columns) {
      const what = meaning(column.title);
      if (!what || what === 'name' || !column.numbers || taken.length >= M.SLOT_COUNT) continue;
      if (taken.length && !together(taken[0].what, what)) continue;
      column.what = what;
      taken.push(column);
    }
    if (!taken.length) columns.filter((column) => column.numbers).slice(0, 2).forEach((column, i) => { column.what = i ? 'SD' : 'mean'; });
    const named = columns.find((column) => meaning(column.title) === 'name' && !column.what) || columns.find((column) => !column.numbers);
    if (named) named.what = 'name';
    return { heading, rows, columns, mark, more };
  }

  const isPercentile = (what) => /^p\d/.test(what);
  const metricOf = (what) => (isPercentile(what) ? 'percentile' : what);
  function together(a, b) {
    if (isPercentile(a) && isPercentile(b)) return a !== b;
    return metricOf(a) !== metricOf(b) && M.pairAllowed(metricOf(a), metricOf(b));
  }

  /** Why the columns as chosen give no distributions, or ''. */
  function problem(columns, label) {
    const used = columns.filter((column) => column.what && column.what !== 'name').map((column) => column.what);
    if (used.length !== 2) return used.length < 2 ? 'Choose what two of the columns are.' : 'Choose two columns, not more: two numbers fix a lognormal.';
    if (used.includes('p')) return 'Give the percentile a number above 0 and below 100.';
    if (!together(used[0], used[1])) return used[0] === used[1] ? `Two columns are both ${label(used[0])}.` : `${label(used[0])} and ${label(used[1])} say the same thing, so they do not fix a lognormal together.`;
    return '';
  }

  /**
   * Every row worked out.
   *
   * @param {{rows: string[][], columns: Array<{what: string}>}} table
   * @param {number} digits  for the numbers in a message
   * @returns {Array<{name: string, metrics: string[], values: Object, stats: ?Object, several: number, error: string}>}
   */
  function convert({ rows, columns }, digits) {
    const used = columns.map((column, i) => ({ what: column.what, i })).filter(({ what }) => what && what !== 'name');
    const name = columns.findIndex((column) => column.what === 'name');
    const metrics = used.map(({ what }) => metricOf(what));
    /* two percentile points are a percentile chosen alone */
    const selection = metrics[0] === 'percentile' && metrics[1] === 'percentile' ? ['percentile'] : metrics;
    return rows.map((row, index) => {
      const values = {};
      used.forEach(({ what, i }, k) => {
        const metric = metricOf(what), cell = row[i] || '';
        values[M.storeKey(metric, k + 1)] = metric === 'percentile' ? { p: what.slice(1), x: cell } : { [M.METRIC_FIELD[metric]]: cell };
      });
      const outcome = M.resolve(selection, values, digits);
      const missing = outcome.missing ? 'A number is missing.' : '';
      return {
        name: name >= 0 ? row[name] || '' : String(index + 1), metrics: selection, values,
        stats: outcome.stats || null, several: outcome.solutions ? outcome.solutions.length : 0, error: outcome.error || missing,
      };
    });
  }

  /* ---- Tables as text ---------------------------------------------------------- */

  /** A cell as text: a number to fifteen significant digits, all that a
      spreadsheet holds, with the decimal mark asked for; nothing for none. */
  function cellText(value, mark) {
    if (typeof value !== 'number') return value === undefined || value === null ? '' : String(value);
    if (!Number.isFinite(value)) return '';
    const text = String(+value.toPrecision(15));
    return mark === ',' ? text.replace('.', ',') : text;
  }

  /** Rows for pasting into a spreadsheet: tabs between the cells. */
  function forSpreadsheet(rows, mark) {
    return rows.map((row) => row.map((cell) => cellText(cell, mark).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
  }

  /** Rows as a CSV file: a byte-order mark, so that spreadsheet programs read
      μ and σ, and a semicolon between the cells where the decimal mark is a
      comma. `quote` is the site's own quoting of a cell (kvotCsvCell). */
  function csv(rows, mark, quote) {
    return '\uFEFF' + rows.map((row) => row.map((cell) => quote(cellText(cell, mark))).join(mark === ',' ? ';' : ',')).join('\r\n');
  }

  return Object.freeze({ ROWS, METRICS, meaning, parse, problem, convert, together, cellText, forSpreadsheet, csv });
}));

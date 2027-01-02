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

  /* What a column can be: nothing, the row's name, a metric, a CV in percent
     whose cells do not say so, or a percentile, p with its number. */
  const METRICS = ['mu', 'mean', 'GM', 'mode', 'sigma', 'SD', 'GSD', 'CV', 'CV%', 'error'];

  /* What the headings of a table call them, in English and in Swedish: the
     heading in small letters with single blanks, without what it says in
     brackets or after a comma. */
  const GEO = 'geo(?:m(?:etric|etrisk|etriskt|\\.)?|\\.)?';
  const DEVIATION = '(?:sd|s\\.d\\.|std\\.?|stdev|(?:std|st)\\.? ?dev(?:iation|\\.)?|standard ?dev(?:iation|\\.)?|std\\.? ?avv(?:ikelse|\\.)?|st\\.? ?avv\\.?|standardavv(?:ikelse|\\.)?|stdav)';
  const AVERAGE = '(?:mean(?: value)?|average(?: value)?|avg\\.?|medel(?:värde)?|medelv\\.?)';
  const whole = (text) => new RegExp(`^(?:${text})$`);
  const HEADINGS = {
    mu: /^(?:μ|µ|mu|mean ?log|log ?-?mean|ln ?-?mean|mean (?:of )?ln ?\(?x\)?|ln ?\(?(?:gm|median)\)?|medel(?:värde)? (?:av|för) ln ?\(?x\)?)$/,
    sigma: whole(`σ|sigma|sd ?log|log ?-?sd|ln ?-?sd|sd (?:of )?ln ?\\(?x\\)?|ln ?\\(?gsd\\)?|(?:log|ln) ?-?${DEVIATION}`),
    GM: whole(`gm|g\\.m\\.|${GEO} ?-?${AVERAGE}|med\\.?|median(?: value|värde)?|p50`),
    GSD: whole(`gsd|g\\.s\\.d\\.|(?:σ|sigma) ?g|${GEO} ?-?${DEVIATION}`),
    mean: whole(`${AVERAGE}|am|arith(?:metic|\\.)? ?mean|expected value|aritmetiskt medel(?:värde)?|väntevärde`),
    SD: whole(`${DEVIATION}|arith(?:metic|\\.)? ?${DEVIATION}`),
    CV: whole(`cv|c\\.v\\.|cov|coeff?(?:icient|\\.)? of var(?:iation|\\.)?|rsd|r\\.s\\.d\\.|rel(?:ative|ativ|\\.)? ?${DEVIATION}|variationskoefficient`),
    mode: /^(?:mode|most likely(?: value)?|most probable(?: value)?|best estimate|typvärde)$/,
    error: /^(?:ef|error ?factor|felfaktor)$/,
    name: /^(?:name|id|parameter|variable|element|nuclide|radionuclide|isotope|species|substance|compound|analyte|material|sample|site|station|location|no\.?|nr\.?|#|namn|variabel|ämne|grundämne|nuklid|radionuklid|isotop|prov|plats|beteckning)$/,
  };
  const PERCENTILE = /^(?:p|q|percentile?|perc\.?|pct\.?|quantile)[- ]?(\d{1,2}(?:[.,]\d+)?)(?: ?%)?$|^(\d{1,2}(?:[.,]\d+)?) ?(?:%|(?:st|nd|rd|th|:e)?[- ]?(?:%-?ile|percentile?|perc\.?|pct\.?|percentilen))$/;

  /* What a heading without more to it calls its column. */
  function called(text) {
    for (const [what, pattern] of Object.entries(HEADINGS)) if (pattern.test(text)) return what;
    const p = PERCENTILE.exec(text);
    if (!p) return '';
    const value = Number((p[1] || p[2]).replace(',', '.'));
    /* q0.95 is a share, p95 a percentile */
    const percent = value < 1 && /^(?:q|quantile)/.test(text) ? +(value * 100).toPrecision(12) : value;
    return percent > 0 && percent < 100 ? `p${percent}` : '';
  }

  const UNIT = /[/%‰°^⁻²³]|^(?:[kmcdnpµμgt]?(?:g|m|l|bq|sv|gy|mol|pa|j|w)|ppm|ppb|years?|yrs?|days?|år)(?=$|[ ·*.-])/;

  /* A heading parted into what it calls its column and what it says of it:
     in brackets at its end, after a comma, as a percent sign at either end,
     or as a unit or a logarithm after a blank. null where there is nothing
     more to take off. */
  function partOff(text) {
    if (/[)\]]$/.test(text)) {
      let depth = 0;
      for (let i = text.length - 1; i >= 0; i--) {
        if (/[)\]]/.test(text[i])) depth++;
        else if (/[([]/.test(text[i]) && --depth === 0) return [text.slice(0, i), text.slice(i + 1, -1)];
      }
      return null;
    }
    const comma = /^(.*?),(?!\d)(.*)$/.exec(text) || /^(% ?)(.+)$/.exec(text) || /^(.*?)( ?%)$/.exec(text);
    if (comma) return comma[1].trim() === '%' ? [comma[2], '%'] : [comma[1], comma[2]];
    const words = text.split(' ');
    for (let n = words.length - 1; n > 0; n--) {
      const more = words.slice(n).join(' ');
      if (called(words.slice(0, n).join(' ')) && (/^(?:(?:of|av|för) )?(?:ln|log|lg)/.test(more) || (words[n].length > 1 && UNIT.test(words[n])))) return [words.slice(0, n).join(' '), more];
    }
    return null;
  }

  /**
   * What a heading says its column is: `what` a metric, 'p95', 'name' or '',
   * and the `unit` of its numbers, or ''.
   *
   * The mean and the sd of ln x are μ and σ. Those of log₁₀ x are not, nor
   * is a percentile of a logarithm one of x, and "log" on a mean does not say
   * which logarithm: they are left to the visitor.
   */
  function understood(heading) {
    const said = [];
    let text = String(heading || '').toLowerCase().replace(/[\s_]+/g, ' ').trim();
    while (!called(text)) {
      const parts = partOff(text);
      if (!parts || !parts[0].trim()) return { what: '', unit: '' };
      text = parts[0].trim();
      said.unshift(parts[1].trim());
    }
    const what = called(text), says = (pattern) => said.some((part) => pattern.test(part));
    const unit = said.find((part) => UNIT.test(part)) || '', percent = says(/^(?:in |i |as )?(?:%|per ?cent|procent)$/);
    const ten = says(/log ?-?(?:10|₁₀)|\blg\b|10 ?-?log|¹⁰log/), natural = says(/\bln\b|natural log/), log = ten || natural || says(/\blog/);
    const geometric = says(/^geo|^g\.?s?\.?[md]\.?$/);
    if (what === 'name') return { what, unit: '' };
    if (ten) return { what: '', unit: '' };
    if (what === 'mu' || (what === 'sigma' && !geometric)) return { what, unit: '' };
    if (log) return { what: natural && (what === 'mean' || what === 'SD') ? { mean: 'mu', SD: 'sigma' }[what] : '', unit: '' };
    if (geometric && (what === 'mean' || what === 'SD' || what === 'sigma')) return { what: what === 'mean' ? 'GM' : 'GSD', unit: what === 'mean' ? unit : '' };
    if (what === 'CV') return { what: percent ? 'CV%' : 'CV', unit: '' };
    if (what === 'GSD' || what === 'error') return { what: percent ? '' : what, unit: '' };
    return { what, unit };
  }
  const meaning = (heading) => understood(heading).what;

  /* The lines of a text. A line break inside a cell in quotes, which a
     spreadsheet writes for one within a cell, is a blank. */
  function linesOf(text) {
    const s = text.includes('"') ? text.replace(/(^|[\t;,\r\n])( *"[^"]*(?:""[^"]*)*")(?= *(?:[\t;,\r\n]|$))/g, (all, before, cell) => before + cell.replace(/\s*[\r\n]+\s*/g, ' ')) : text;
    return s.split(/\r\n|\r|\n/).map((line) => line.trimEnd()).filter((line) => line.trim());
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
      } else if (c === '"' && !cell.trim() && line.indexOf('"', i + 1) >= 0) { quoted = true; cell = ''; }
      else if (c === mark) { cells.push(cell.trim()); cell = ''; }
      else cell += c;
    }
    cells.push(cell.trim());
    return cells;
  }
  const isNumber = (cell) => cell !== '' && (LognNumber.read(cell).state === 'number' || LognNumber.read(cell, 'percent').state === 'number');

  /* The blanks around the × of a number, 3 × 10⁻⁵, which part no cells. */
  const TIMES_TEN = /\d[.,]?\s*[×xX*·⋅]\s*10\s*(?:\^\s*\(?\s*[+−-]?\d+(?:\s*\))?|[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+)/g;

  /* The cells of a line between blanks. All that is no number at its start
     is its name; two blanks or more part the words of a heading. */
  function splitAtBlanks(text) {
    const line = LognNumber.joined(text).replace(TIMES_TEN, (number) => number.replace(/\s+/g, ''));
    const pieces = line.replace(/(\d)\s+%/g, '$1%').split(/\s+/), wide = line.split(/\s{2,}/);
    let last = pieces.length;
    while (last > 0 && isNumber(pieces[last - 1])) last--;
    if (last === pieces.length) return wide.length > 1 ? wide : pieces;
    return last === 0 ? pieces : [pieces.slice(0, last).join(' '), ...pieces.slice(last)];
  }
  const cellsOf = (line, mark) => (mark === ' ' ? splitAtBlanks(line.trim()) : splitAt(line, mark));
  const numbersIn = (row) => row.filter(isNumber).length;

  /* What parts the cells: tabs where there are any; then semicolons, commas
     or blanks, the one that finds two numbers in the most lines, so that one
     in a title or in a note decides nothing. Where a line has two numbers
     either way, a comma is what it is in a list of values. */
  function markOf(lines) {
    if (lines.some((line) => line.includes('\t'))) return '\t';
    const some = lines.slice(0, 500), two = (line, mark) => numbersIn(cellsOf(line, mark)) >= M.SLOT_COUNT;
    const count = (mark) => some.filter((line) => two(line, mark)).length;
    const [semicolons, commas, blanks] = [';', ',', ' '].map(count);
    if (some.some((line) => line.includes(';')) && semicolons >= Math.max(commas, blanks)) return ';';
    const body = commas || blanks ? some.filter((line) => two(line, ',') || two(line, ' ')) : some;
    if (!body.some((line) => line.includes(','))) return ' ';
    return blanks && ['decimal', 'thousands'].includes(LognNumber.commaRole(body.join('\n'))) ? ' ' : ',';
  }

  /* How far down a heading is looked for. */
  const TOP = 10;

  /**
   * Where the heading of a table is, or -1, and whether the line under it
   * has the units of the columns.
   *
   * A heading is a line of words over one with numbers, or one in which two
   * cells say what their columns are, which for 5 % and 95 % takes numbers
   * without a percent sign under them. Of several lines of words the one that
   * says the most is it, and those over it are titles.
   */
  function findHeading(all) {
    const filled = (row) => row.filter((cell) => cell && !/^[-–—]+$/.test(cell)).length;
    const says = (row) => row.filter((cell) => meaning(cell)).length;
    const clear = (i) => says(all[i]) >= 2 && all[i].every((cell, k) => !cell.includes('%') || !isNumber(cell) || !(all[i + 1][k] || '').includes('%'));
    const wide = (all.find((row) => numbersIn(row) >= 2) || all.find((row) => numbersIn(row)) || []).length;
    const rank = (i) => says(all[i]) * 1000 + Math.min(filled(all[i]), wide);
    let at = -1, numbers = false;
    for (let i = 0; i < Math.min(TOP, all.length - 1); i++) {
      const sure = clear(i), words = !numbers && numbersIn(all[i]) === 0 && filled(all[i]) >= Math.min(2, wide);
      if ((sure || words) && (at < 0 || rank(i) >= rank(at)) && !(numbers && at >= 0 && clear(at))) at = i;
      else if (numbersIn(all[i]) >= 2) break;
      if (!sure && numbersIn(all[i])) numbers = true;
    }
    if (at < 0) return { at, units: false };
    const next = all[at + 1], units = all.length > at + 2 && numbersIn(next) === 0 && (/^(?:[-–—]*|units?|enhet(?:er)?)$/i.test(next[0]) || next.every((cell) => !cell || /^[[(].*[\])]$/.test(cell)));
    return clear(at) || numbersIn(all[at + (units ? 2 : 1)]) > 0 ? { at, units } : { at: -1, units: false };
  }

  /**
   * A pasted table: its heading, its columns and what each is taken for.
   *
   * @param {string} text
   * @returns {?{heading: ?string[], rows: string[][], columns: Array<{title: string, what: string, numbers: boolean}>, mark: string, more: number, above: number, unclear: boolean}}
   *   null for a text with nothing in it; `mark` what parts the cells; `more`
   *   the rows past the most that are worked out; `above` the lines over the
   *   heading, which are left out; `unclear` where there is a heading and it
   *   says of no column what it is
   */
  function parse(text) {
    const lines = linesOf(String(text || '').replace(/^\ufeff/, ''));
    if (!lines.length) return null;
    /* leading blanks part nothing, but a leading tab is an empty cell */
    const mark = markOf(lines), all = lines.slice(0, ROWS + TOP + 2).map((line) => cellsOf(line, mark));
    const { at, units } = findHeading(all), from = at + (units ? 2 : 1);
    const unitOf = (cell) => (cell && !/^[-–—]+$/.test(cell) ? ` (${cell.replace(/^[[(](.*)[\])]$/, '$1')})` : '');
    const heading = at < 0 ? null : units ? Array.from({ length: Math.max(all[at].length, all[at + 1].length) }, (_, i) => `${all[at][i] || ''}${i ? unitOf(all[at + 1][i]) : ''}`.trim()) : all[at];
    const rows = all.slice(from, from + ROWS), more = Math.max(0, lines.length - from - ROWS);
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
    /* What the headings say, two metrics that go together at most, and in
       the same unit; an sd in percent of a mean that is not in percent is no
       sd. Without a heading, the mean and the sd of the first two columns of
       numbers. */
    const taken = [], said = columns.map((column) => understood(column.title));
    const sameUnit = (a, b) => a.unit === b.unit || (!a.unit && b.unit !== '%') || (!b.unit && a.unit !== '%') || ![a, b].every(({ what }) => HAS_UNIT.test(what));
    columns.forEach((column, i) => {
      const { what } = said[i];
      if (!what || what === 'name' || !column.numbers || taken.length >= M.SLOT_COUNT) return;
      if (taken.length && !(together(said[taken[0]].what, what) && sameUnit(said[taken[0]], said[i]))) return;
      column.what = what;
      taken.push(i);
    });
    if (!heading) columns.filter((column) => column.numbers).slice(0, 2).forEach((column, i) => { column.what = i ? 'SD' : 'mean'; });
    /* The names: words under a heading for names, else words before the
       numbers, else the column of a heading for names, which can be a
       number, else any words. */
    const first = columns.findIndex((column) => column.what), names = columns.filter((column, i) => said[i].what === 'name' && !column.what), words = columns.filter((column) => !column.numbers && !column.what);
    const named = names.find((column) => !column.numbers) || words.find((column) => columns.indexOf(column) < first && rows.some((row) => row[columns.indexOf(column)])) || names[0] || words[0];
    if (named) named.what = 'name';
    return { heading, rows, columns, mark, more, above: Math.max(0, at), unclear: !!heading && !taken.length };
  }

  const HAS_UNIT = /^(?:mean|GM|mode|SD|p\d.*)$/;
  const isPercentile = (what) => /^p\d/.test(what);
  const metricOf = (what) => (isPercentile(what) ? 'percentile' : what === 'CV%' ? 'CV' : what);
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
   * The cells of a table as its numbers are to be read: without the marks of
   * thousands that the numbers of its columns, taken together, show that they
   * have, and a CV in percent with its sign.
   *
   * @returns {(row: string[], i: number) => string}
   */
  function reader({ rows, columns }) {
    const used = columns.map((column, i) => (column.what && column.what !== 'name' ? i : -1)).filter((i) => i >= 0);
    const marks = LognNumber.marksOf(rows.flatMap((row) => used.map((i) => row[i] || '').filter((cell) => /\d[.,]\d/.test(cell) && !/\s/.test(cell))).join('\n'));
    return (row, i) => {
      const cell = LognNumber.unmarked(row[i] || '', marks);
      return columns[i].what === 'CV%' && cell && !/%\s*$/.test(cell) ? `${cell} %` : cell;
    };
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
    const metrics = used.map(({ what }) => metricOf(what)), cellOf = reader({ rows, columns });
    /* two percentile points are a percentile chosen alone */
    const selection = metrics[0] === 'percentile' && metrics[1] === 'percentile' ? ['percentile'] : metrics;
    return rows.map((row, index) => {
      const values = {};
      used.forEach(({ what, i }, k) => {
        const metric = metricOf(what), cell = cellOf(row, i);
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

  return Object.freeze({ ROWS, METRICS, meaning, parse, problem, convert, reader, together, cellText, forSpreadsheet, csv });
}));

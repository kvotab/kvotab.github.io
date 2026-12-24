/* ==========================================================================
   SMUI.HTML: WHAT IS DONE WITH A TABLE'S CELLS

   The work behind the data grid's copy, paste, clear and fill, and the
   numbers its bar shows of a block of cells (smui-grid.js has the mouse and
   the keys). Nothing here knows the page: tests/test-cells.js runs it
   outside the browser.

   Copied cells are text with a tab between two cells and a line a row, as
   spreadsheets take it: every number with all its digits (0.3333333333333333,
   however few the grid shows) and with a plain minus sign, dates as
   2025-12-31 and times as 08:30:00, missing cells empty, a missing value code
   as the code and a labelled value as the value, so that a paste gives them
   back. A text with a tab or a line end in it goes in quotes.

   Pasted cells are read the other way round (stores): in a numeric column a
   cell that holds no number becomes missing and is counted, so that the grid
   can say so. How the numbers, dates and times of a column are written is told
   by all of its pasted cells together, as in a file (SM.readText.column).

     SM.cells.text(t, rows, cols, { names })   the cells as text
     SM.cells.rowsOf(text)                     a pasted text as rows of cells
     SM.cells.stores(c, texts)                 what texts store in column c:
                                               { values, lost, sample }
     SM.cells.paste(t, at, text, undo)         text into the table, from cell
                                               at on: what was done
     SM.cells.clear(t, r0, r1, cols, undo)     cells made missing
     SM.cells.fill(t, cols, rows, kind, to, undo)
     SM.cells.sums(t, rows, cols)              count, mean, sum, least, most
     SM.cells.kindFor(text)                    the column that a text typed
                                               into an empty one asks for
   undo has two functions that keep what a step of Edit > Undo needs, called
   before the change: all(label), for the whole table, and
   cells(label, row, count, columns) for a part of some columns.
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { isMissing, storedOf } = SM.table;
  const { isTime } = SM.util;

  // what stands for nothing among numbers: no loss when it becomes missing
  const NOTHING = /^(\.{0,3}|[-–—*?]|n\/?a|nan|null|missing|#[a-z/0]+[!?]?)$/i;
  // what a column's numbers are shown as: 'date', 'time' or 'number'
  const looks = (format) => (format && /date/.test(format.kind || '') ? 'date' : isTime(format) ? 'time' : 'number');
  const isPercent = (c) => !!(c.format && c.format.kind === 'percent');
  const many = (n, one) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;

  /* ---- cells as text --------------------------------------------------------- */
  const quoted = (s) => (/[\t\n\r]|^"/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

  function text(t, rows, cols, { names = false } = {}) {
    const lines = names ? [cols.map((c) => quoted(c.name)).join('\t')] : [];
    for (const r of rows) lines.push(cols.map((c) => quoted(SM.io.cellText(c, storedOf(c, r)))).join('\t'));
    return lines.join('\n');
  }

  const rowsOf = (s) => SM.readText.parseRows(String(s == null ? '' : s).replace(/^\ufeff/, ''), '\t', { empties: true });

  /* ---- texts as cells ---------------------------------------------------------- */
  function stores(c, texts) {
    if (!c.isNumeric) return { values: texts.map((s) => (s == null || s === '' ? null : String(s))), lost: 0, sample: null };
    const cells = texts.map((s) => String(s == null ? '' : s).trim());
    const lostIn = (vals) => { let n = 0; for (let i = 0; i < vals.length; i++) if (Number.isNaN(vals[i]) && !NOTHING.test(cells[i])) n++; return n; };
    let values = cells.map((s) => SM.grid.typedValue(c, s));
    let lost = lostIn(values);
    // together they may tell what a cell alone does not: 1,234 beside
    // 12,345.6 is a thousand and more, 01/02/2025 beside 31/12/2025 the first of February
    if (cells.length > 1 && !(isPercent(c) && !lost) && cells.some((s) => /[,./\s'’]/.test(s))) {
      const all = SM.table.numbersOf(cells);
      if (all.values && looks(all.format) === looks(c.format)) { const n = lostIn(all.values); if (n <= lost) { values = all.values; lost = n; } }
    }
    return { values, lost, sample: lost ? cells.find((s, i) => Number.isNaN(values[i]) && !NOTHING.test(s)) : null };
  }

  /* The type and format that a text typed into a column with nothing in it
     asks for: { dataType, format, value }, or { either } for a date that can
     be read in two ways. */
  function kindFor(s) {
    const got = SM.readText.column([s]);
    if (got && got.either) return got;
    if (got && got.values && !Number.isNaN(got.values[0])) return { dataType: 'numeric', format: got.format || null, value: got.values[0] };
    return { dataType: 'character', format: null, value: s };
  }

  // a table nothing has been put into, and nobody has set up: New Data Table's
  const untouched = (t) => t.columns.every((c) => /^Column( \d+)?$/.test(c.name) && !c.formula && !c.properties.length && c.values.every(isMissing) && !c.coded);

  /* Text into the table, from the cell at.row, at.col on. at.rows and
     at.cols, the block it goes into: one copied cell fills all of it, and
     cells that fit into it a whole number of times are repeated (not with
     at.once). Rows and columns are added where the cells reach past the
     table's; a new column is a column as a file's would be. The first line
     is no cells when it repeats the names of the columns it would go into
     (rows copied from a table of the same columns).
     A table with nothing in it becomes the table that was copied, names and
     all, as File > New Table from Clipboard would make it. */
  function paste(t, at, s, undo) {
    let lines = rowsOf(s);
    if (!lines.length) return null;
    const widest = (list) => { let w = 0; for (const l of list) if (l.length > w) w = l.length; return w; };
    let wide = widest(lines);
    if (at.row === 0 && at.col === 0 && (lines.length > 1 || wide > 1) && untouched(t)) {
      let made = null;
      try { made = SM.io.tableFromCopied(s); } catch (e) { /* no table: its cells, then */ }
      if (made) {
        undo.all('Paste');
        const m = made.table;
        t.restore({ ...m.snapshot(), name: t.name, notes: t.notes, source: t.source, scripts: t.scripts });
        return { row: 0, col: 0, rows: m.nrows, cols: m.columns.length, addedRows: 0, addedCols: 0, lost: 0, sample: null, whole: made };
      }
    }
    const named = lines.length > 1 && lines[0].every((v, j) => t.columns[at.col + j] && t.columns[at.col + j].name === v.trim());
    if (named) { lines = lines.slice(1); wide = widest(lines); }
    let high = lines.length;
    const R = at.rows || 1, C = at.cols || 1;
    if (R * C > 1 && ((high === 1 && wide === 1) || (!at.once && R % high === 0 && C % wide === 0))) {
      const one = lines, h1 = high, w1 = wide;
      lines = Array.from({ length: R }, (_, i) => Array.from({ length: C }, (_2, j) => one[i % h1][j % w1]));
      high = R;
      wide = C;
    }
    const addedRows = Math.max(0, at.row + high - t.nrows), addedCols = Math.max(0, at.col + wide - t.columns.length);
    const into = [];
    for (let j = 0; j < wide; j++) { const c = t.columns[at.col + j]; if (c && !c.formula) into.push([c, j]); }
    if (addedRows || addedCols) undo.all('Paste'); else undo.cells('Paste', at.row, high, into.map(([c]) => c));
    if (addedRows) t.addRows(addedRows);
    const cellsAt = (j) => lines.map((l) => (l[j] == null ? '' : l[j]));
    let lost = 0, sample = null;
    // (a line that is shorter than the others leaves the cells past its end as they are)
    const full = lines.every((l) => l.length >= wide);
    for (const [c, j] of into) {
      const got = stores(c, cellsAt(j));
      if (got.lost) { lost += got.lost; sample = sample || got.sample; }
      if (full) t.setRange(c, at.row, got.values);
      else lines.forEach((l, i) => { if (j < l.length) t.setRange(c, at.row + i, [got.values[i]]); });
    }
    for (let j = wide - addedCols; j < wide; j++) {
      const cells = cellsAt(j), got = SM.readText.column(cells);
      const numeric = !!(got && got.values);
      const fill = numeric ? NaN : null, values = new Array(at.row).fill(fill).concat(numeric ? got.values : cells);
      t.addColumn({ name: `Column ${t.columns.length + 1}`, dataType: numeric ? 'numeric' : 'character', format: numeric ? got.format : null, values });
    }
    t._changed('data', { pasted: true });      // (the data version too: results computed before are stale)
    return { row: at.row, col: at.col, rows: high, cols: wide, addedRows, addedCols, lost, sample, named, skipped: wide - addedCols - into.length };
  }

  /* ---- clear and fill ------------------------------------------------------------- */
  // Rows r0 to r1 of the columns made missing (a formula's cells stay): how many cells.
  function clear(t, r0, r1, cols, undo, label = 'Clear Cells') {
    const list = cols.filter((c) => !c.formula), n = r1 - r0 + 1;
    if (!list.length || n < 1) return 0;
    undo.cells(label, r0, n, list);
    for (const c of list) t.setRange(c, r0, new Array(n).fill(c.isNumeric ? NaN : null));
    t._changed('data', { columns: list.map((c) => c.id) });
    return n * list.length;
  }

  /* The cells of the columns after the last of rows, down to row `to`, from
     those of rows: kind 'value', the last one's; 'repeat', over and over;
     'continue', numbers and dates along the straight line through them (1, 2
     -> 3, 4, …); 'auto', what a drag asks for: a sequence of numbers goes on,
     other values repeat, one is copied. Formula columns fill themselves.
     How many cells. */
  function fill(t, cols, rows, kind, to, undo) {
    const list = cols.filter((c) => !c.formula), last = rows[rows.length - 1];
    to = Math.min(t.nrows - 1, to);
    const n = to - last;
    if (!list.length || n < 1) return 0;
    undo.cells(kind === 'repeat' ? 'Repeat Sequence' : kind === 'continue' ? 'Continue Sequence' : 'Fill', last + 1, n, list);
    for (const c of list) {
      const from = rows.map((r) => storedOf(c, r)), m = from.length;
      const numbers = c.isNumeric && from.every((v) => Number.isFinite(v));
      const how = kind !== 'auto' ? kind : m === 1 ? 'value' : numbers ? 'continue' : 'repeat';
      let at = () => from[m - 1];
      if (how === 'repeat') at = (k) => from[k % m];
      else if (how === 'continue') {
        // the least squares line through (position, value): exact for 1, 2, 3 or dates a week apart
        const mx = (m - 1) / 2, my = from.reduce((a, b) => a + b, 0) / m;
        let sxy = 0, sxx = 0;
        from.forEach((y, i) => { sxy += (i - mx) * (y - my); sxx += (i - mx) * (i - mx); });
        const b = sxx ? sxy / sxx : 0;
        at = (k) => { const y = my + b * (m + k - mx); return Number.isFinite(y) ? +y.toPrecision(14) : NaN; };
      }
      t.setRange(c, last + 1, Array.from({ length: n }, (_, k) => at(k)));
    }
    t._changed('data', { columns: list.map((c) => c.id) });
    return n * list.length;
  }

  /* ---- what a block of cells adds up to ----------------------------------------------- */
  /* { cells, missing, n, sum, mean, min, max, sd, kind }: kind 'number',
     'date' or 'time' when every column is one, and then the numbers; 'text'
     or 'mixed' otherwise. rows is an array of row numbers, or the first and
     the last as { r0, r1 }. Excluded rows count like the others: these are the
     cells, not an analysis. */
  function sums(t, rows, cols) {
    const range = !Array.isArray(rows);
    const count = range ? rows.r1 - rows.r0 + 1 : rows.length;
    const kinds = new Set(cols.map((c) => (!c.isNumeric ? 'text' : looks(c.format))));
    const kind = kinds.size === 1 ? [...kinds][0] : 'mixed', numbers = kind !== 'text' && kind !== 'mixed';
    let n = 0, sum = 0, off = 0, mean = 0, m2 = 0, min = Infinity, max = -Infinity;
    for (const c of cols) {
      const v = c.values;
      for (let k = 0; k < count; k++) {
        const x = v[range ? rows.r0 + k : rows[k]];
        if (isMissing(x)) continue;
        n++;
        if (!numbers) continue;
        if (x < min) min = x;
        if (x > max) max = x;
        // (the sum with what each addition loses added back: 0.1 ten times is 1)
        const s = sum + x;
        off += Math.abs(sum) >= Math.abs(x) ? (sum - s) + x : (x - s) + sum;
        sum = s;
        const d = x - mean;
        mean += d / n;
        m2 += d * (x - mean);
      }
    }
    const cells = count * cols.length, out = { cells, missing: cells - n, n, kind };
    if (n && numbers) Object.assign(out, { min, max, sum: Number.isNaN(off) ? sum : sum + off, mean: Number.isNaN(off) ? sum / n : (sum + off) / n, sd: n > 1 ? Math.sqrt(m2 / (n - 1)) : NaN });
    return out;
  }

  SM.cells = Object.freeze({ text, rowsOf, stores, paste, clear, fill, sums, kindFor, many });
}(typeof self !== 'undefined' ? self : this));

/* ==========================================================================
   VALUES AND CONTENTS

   Two parts of the information panel (rb-info.js puts them in it): a
   dataset's values as a table, and what a group holds as a list to go on
   from.

   The table is the dataset as its shape says: a column for a vector, rows
   and columns for a matrix, and of an array of more dimensions the matrix, or
   the line, that its view shows, the same as in the chart (viewOf,
   rb-scales.js). Every value is there to scroll to, and only the rows in view
   are in the page: a million rows cost what forty do. Beside the values,
   where it has them: what the rows and the columns are along -- a scale, or
   the time of a series -- and the names an `index` or `columns` attribute
   gives the columns. What is chosen in it is added up under it (chooseCells,
   rb-cells.js), and what all of it comes to is a fold away (rb-statistics.js).

   Everything shown comes from a file, so it is set as text, never markup.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** A row's height in pixels: fixed, so that the rows in view follow from how far the table is scrolled. */
const VALUES_ROW_HEIGHT = 24;
/** The height the table's box is given (rb.css has the same for .rb-values-box). */
const VALUES_BOX_HEIGHT = 320;
/** Rows drawn above and below those in view, so that a scroll shows no gap. */
const VALUES_ROWS_BEYOND = 12;
/** Columns drawn at a time; more are a step away (the buttons under the table). */
const VALUES_COLUMNS_SHOWN = 50;
/** The tallest a table is, in pixels: of an element of more than 17.9 million Firefox draws nothing, and names that stay at the top it lets go of after half of that. */
const VALUES_HEIGHT_MAX = 8000000;
/** The most cells Copy puts on the clipboard; more are a file's work (Download CSV). */
const VALUES_COPY_MAX = 500000;
/** How many rows and columns are read together of a dataset that is read a part at a time, and how many such parts are looked through for a sum or a copy. */
const VALUES_TILE = Object.freeze([1000, 200]);
const VALUES_TILES_MAX = 8;
/** The most cells chosen that are added up as they are drawn over; more are once the hand is still. */
const VALUES_SUM_AT_ONCE = 200000;
/** On paper a table has all of its rows where they are no more than the first of these, and else as many as the second. */
const VALUES_ON_PAPER = Object.freeze([60, 30]);
/** The members of a group listed at first; Show all lists the rest. */
const CONTENTS_SHOWN = 200;
/** The most members a group's kinds are counted for: each is a question to the file. */
const CONTENTS_COUNTED = 2000;

/**
 * A dataset's values as a grid: how many rows and columns, a cell at a place,
 * the columns' names, and beside each row what it is along, where there is one.
 *
 * The dimensions that count are those longer than one, as for the data
 * preview (numericPreviewValues): 1000×1 is a column of 1000. A compound
 * dataset, which comes as a row of members for each element, is a table of
 * its members.
 *
 * @param {Object} node - The dataset
 * @param {*} data - Its values (datasetValues): flat, in the file's order; null for one that is read a
 *   part at a time (readInParts)
 * @param {Object} [file] - Its file, for what it is along
 * @param {string} [fileKey]
 * @param {function} [later] - Called when what is shown has come, where it has to be waited for
 * @returns {{rows: number, cols: number, slices: number, total: number, shape: number[],
 *   cell: function(number, number): *, exact: function(number, number): *, headings: string[], named: boolean, axes: Axis[],
 *   view: (View|null), time: ({values: Array, label: string, text: function(number): string}|null), values: ArrayLike,
 *   nested: boolean, tiles: (Object|null)}} `exact`: a cell with the digits it was written with (plainDigits);
 *   `slices`: how many places there are in the dimensions it is at one place of; `tiles`: valuesTiles, where it is
 *   read a part at a time
 */
function valuesGrid(node, data, file, fileKey, later) {
  const names = enumNames(node.metadata);
  let values = data === null ? [] : (data && typeof data === 'object' && data.length !== undefined) ? data : [data];
  // An enumeration's numbers by the names it gives them: TRUE and FALSE, say
  if (names) values = Array.from(values, v => names.get(Number(v)) ?? v);
  const dims = Array.isArray(node.shape) ? node.shape.map(Number) : [];
  const axes = axesOf(node, file);
  const total = data === null ? axes.reduce((n, axis) => n * axis.n, 1) : values.length;
  const nested = total > 0 && Array.isArray(values[0]);

  let rows = total, cols = 1, slices = 1, view = null, tiles = null;
  let cell = (i) => values[i];
  if (nested) {
    cols = values.reduce((n, r) => Math.max(n, Array.isArray(r) ? r.length : 1), 1);
    cell = (i, j) => (Array.isArray(values[i]) ? values[i][j] : (j === 0 ? values[i] : undefined));
  } else if (axes.length && (axes.length > 1 || data === null) && axes.reduce((n, axis) => n * axis.n, 1) === total) {
    view = viewOf(node.path, axes, node);
    slices = viewHeld(axes, view).reduce((n, i) => n * axes[i].n, 1);
    const steps = viewSteps(axes, view);
    ({ rows, cols } = steps);
    if (data === null) {
      tiles = valuesTiles({ node, file, axes, view, rows, cols, later });
      cell = tiles.cell;
    } else {
      cell = (i, j) => values[steps.from + i * steps.down + j * steps.across];
    }
  }

  // The columns' names: the members of a compound, else what `index` or
  // `columns` names, or the coordinates, where there is one for each column.
  let headings = null;
  if (nested) {
    // (a compound's dtype is its members, [name, type] each)
    if (Array.isArray(node.dtype) && node.dtype.length === cols && node.dtype.every(m => Array.isArray(m) && typeof m[0] === 'string')) {
      headings = node.dtype.map(m => m[0]);
    }
  }
  if (!headings && !(view && view.cols === 0)) {
    const index = indexHeaderRow(node);
    if (index && index.length === cols) headings = Array.from(index, valuesText);
  }
  if (!headings && cols > 1 && !(view && view.cols === 0)) {
    const named = parseColumnsAttribute(getAttrOrGroup(node, 'columns'));
    if (named.length === cols) headings = named;
  }
  const across = view && view.cols >= 0 ? placesOf(fileKey, axes[view.cols].path) : null;
  if (!headings && across) headings = Array.from({ length: cols }, (_, j) => across.text(j));
  const named = !!headings;
  if (!headings) headings = cols === 1 ? ['Value'] : Array.from({ length: cols }, (_, j) => String(j + 1));

  // What each row is along: its scale, or the time of a series with a time point for each
  let time = null;
  try {
    const down = !nested && rows > 1 ? axes[view ? view.rows : 0] : null;
    const places = down && placesOf(fileKey, down.path);
    if (places) {
      const unit = places.date ? '' : String(unitOf(FileService.get(file, down.path)) ?? '');
      time = { values: places.values || places.names, label: unit ? `${down.name} (${unit})` : down.name, text: places.date ? places.text : null };
    } else if (file && down && (!view || view.rows === 0) && isTimeDependent(node) && !checkTimeProbabilistic(file, node.path)) {
      const points = getTimeData(file, node.path);
      if (points && points.length === rows) {
        const unit = getTimeUnit(file, node.path);
        const plain = plainDigits(FileService.get(file, timePathFor(file, node.path)));
        time = { values: plain ? points.map(plain) : points, label: unit ? `Time (${valuesText(unit)})` : 'Time', text: null };
      }
    }
  } catch (e) { ignoreFailure('valuesGrid:time', e); }

  const plain = nested ? null : plainDigits(node, data === null ? undefined : data);
  const exact = plain ? (i, j) => plain(cell(i, j)) : cell;
  return { rows, cols, slices, total, shape: axes.length ? axes.map(axis => axis.n) : dims, cell, exact, headings, named, axes, view, time, values, nested, tiles };
}

/**
 * What a view shows of a dataset that is read a part at a time, as a cell at
 * a place: it is read with the rows and the columns round it. Undefined while
 * it is waited for, and where it cannot be read.
 *
 * @returns {{cell: function(number, number): *, few: function(Block): boolean, waiting: boolean, unread: (Error|null)}}
 *   `few`: whether a block lies in so few parts that they can all be held; `waiting` and `unread`: whether one of the
 *   cells asked for has not come, and why one cannot be read, since they were last set back
 */
function valuesTiles({ node, file, axes, view, rows, cols, later }) {
  const [high, wide] = VALUES_TILE;
  const across = Math.ceil(cols / wide);
  const turned = view.cols >= 0 && view.rows > view.cols;
  const read = new Map();
  const tiles = {
    waiting: false,
    unread: null,
    few: ({ top, left, bottom, right }) => (Math.floor(bottom / high) - Math.floor(top / high) + 1) * (Math.floor(right / wide) - Math.floor(left / wide) + 1) <= VALUES_TILES_MAX,
    cell: (i, j) => {
      const [r, c] = [Math.floor(i / high), Math.floor(j / wide)];
      const which = r * across + c;
      if (!read.has(which)) {
        const [from, to] = [r * high, Math.min(rows, (r + 1) * high)];
        const [left, right] = [c * wide, Math.min(cols, (c + 1) * wide)];
        const ranges = node.shape.map(n => [0, Number(n), 1]);
        axes.forEach((axis, d) => { ranges[axis.dim] = d === view.rows ? [from, to, 1] : d === view.cols ? [left, right, 1] : [view.at[d], view.at[d] + 1, 1]; });
        const tile = { part: null, error: null, high: to - from, wide: right - left };
        try { tile.part = partOf(node, file, ranges, later); } catch (e) { tile.error = e; }
        read.set(which, tile);
      }
      const { part, error, high: down, wide: over } = read.get(which);
      if (part) return part[turned ? (j % wide) * down + i % high : (i % high) * over + j % wide];
      if (error) tiles.unread = error;
      else tiles.waiting = true;
      return undefined;
    },
  };
  return tiles;
}

/**
 * A dataset as the table that a file of it holds (downloadDatasetAsCSV,
 * downloadDatasetAsExcel): a line for each row, as the table on the page has
 * them, but with all of an array of more dimensions, not the place on show.
 * Of an array along scales each line begins with where it is, a column for
 * each dimension but the last, whose places are the columns' names; of a
 * series with its time.
 *
 * @param {Object} node - The dataset
 * @param {*} data - Its values (datasetValues)
 * @param {string} fileKey
 * @param {function(number): *} [dated] - What a date is written as, given its milliseconds; its text where left out
 * @returns {{names: (Array|null), where: {date: boolean}[], rows: number, cols: number, lines: function(): Iterable<Array>}}
 *   `names`: of every column, null where the file gives them none; `where`: the first of them, which say where a
 *   line is; `cols`: those after them
 */
function datasetTable(node, data, fileKey, dated = null) {
  const table = valuesGrid(node, data, loadedFiles[fileKey], fileKey);
  const { axes, values, time } = table;
  const count = values.length;
  const plain = plainDigits(node, data) || (v => v);
  const cells = (from, n) => Array.from({ length: n }, (_, j) => plain(values[from + j]));

  if (!table.nested && axes.length > 1 && axes.some(axis => axis.name) && axes.reduce((n, axis) => n * axis.n, 1) === count) {
    const along = axes.map(axis => placesOf(fileKey, axis.path));
    const place = (d, i) => (!along[d] ? i + 1 : along[d].date ? (dated ? dated(along[d].values[i]) : along[d].text(i)) : along[d].values ? along[d].values[i] : along[d].text(i));
    const last = axes.length - 1;
    const cols = axes[last].n;
    const name = (j) => (!along[last] ? `${axisName(axes[last])} ${j + 1}` : along[last].date ? along[last].text(j) : place(last, j));
    return {
      names: [...axes.slice(0, last).map(axisName), ...Array.from({ length: cols }, (_, j) => name(j))],
      where: along.slice(0, last).map(places => ({ date: !!(places && places.date) })), rows: count / cols, cols,
      *lines() {
        const at = new Array(last).fill(0);
        for (let from = 0; from < count; from += cols) {
          yield [...at.map((i, d) => place(d, i)), ...cells(from, cols)];
          for (let d = last - 1; d >= 0 && ++at[d] === axes[d].n; d--) at[d] = 0;
        }
      },
    };
  }
  if ((time && table.slices === 1) || table.nested) {
    const beside = (i) => (!time ? [] : [time.text && dated ? dated(time.values[i]) : valuesBeside(table, i)]);
    return {
      names: [...(time ? [time.label] : []), ...table.headings], where: time ? [{ date: !!time.text }] : [], rows: table.rows, cols: table.cols,
      *lines() {
        for (let i = 0; i < table.rows; i++) yield [...beside(i), ...Array.from({ length: table.cols }, (_, j) => table.exact(i, j))];
      },
    };
  }
  // By its shape: a column, or rows and columns, under the names of the `index` attribute where they fit. Of more
  // dimensions, and of values without a shape, the names say how many columns there are; else the last dimension.
  const names = indexHeaderRow(node);
  const shape = Array.isArray(node.shape) ? node.shape.map(Number) : [];
  const named = names && count % names.length === 0 ? names.length : 0;
  const cols = Math.max(1, shape.length === 1 ? 1 : shape.length === 2 ? shape[1] : named || (shape.length ? shape[shape.length - 1] : 1));
  return {
    names: names && names.length === cols ? names : null, where: [], rows: Math.floor(count / cols), cols,
    *lines() {
      for (let from = 0; from + cols <= count; from += cols) yield cells(from, cols);
    },
  };
}


/* ── how a value is written ───────────────────────────────────────────── */

/**
 * A value as the text of a cell or of a line copied: a number as JavaScript
 * writes it, which is every digit it has, a BigInt exact, text as it is, and
 * anything else as the attributes' table shows it.
 *
 * @param {*} value
 * @returns {string}
 */
function valuesText(value) {
  if (typeof value === 'number' || typeof value === 'bigint' || typeof value === 'string') return String(value);
  if (value === undefined) return '';
  return attributeText(value);
}

/** The number of 16 bits nearest to another, as Math.fround has that of 32. */
function nearestHalf(value) {
  const step = 2 ** (Math.max(-14, Math.floor(Math.log2(Math.abs(value)))) - 10);
  const parts = Math.abs(value) / step;
  const low = Math.floor(parts);
  const near = parts - low > 0.5 || (parts - low === 0.5 && low % 2) ? low + 1 : low;
  return Math.sign(value) * near * step;
}

/**
 * What gives a number that is kept in 32 bits, or in 16, the digits it was
 * written with: 0.1, where 64 bits make 0.10000000149011612 of the same. It is
 * the shortest number that the few bits have the same for. A number that so few
 * bits cannot hold, as a mean of some, stays as it is.
 *
 * @param {Object} node - The dataset
 * @param {*} [values] - Its values, where they are at hand: unpacked they are in 64 bits, unless there are very many (unpackedValues)
 * @returns {(function(*): *)|null} Null where its numbers have the digits they were written with as they are
 */
function plainDigits(node, values) {
  const bits = /^[<>|=]?([ef])$/.exec(String(node && node.dtype));
  const packing = packingOf(node);
  const scaled = !!packing && (packing.scale !== 1 || packing.offset !== 0);
  if (!(values instanceof Float32Array) && (!bits || scaled)) return null;
  const half = !!bits && bits[1] === 'e' && !scaled;
  const near = half ? nearestHalf : Math.fround;
  const [from, to] = half ? [3, 5] : [6, 9];
  return (value) => {
    // (whole numbers have all their digits up to 2 to the 24th)
    if (typeof value !== 'number' || !Number.isFinite(value) || (Number.isInteger(value) && Math.abs(value) <= 16777216)) return value;
    if (near(value) !== value) return value;
    let written = value;
    for (let digits = from; digits <= to; digits++) {
      written = Number(value.toPrecision(digits));
      if (near(written) === value) break;
    }
    return written;
  };
}

/** The one value of a dataset of one, in words where it is an enumeration's (enumNames). */
function singleValueText(node, value) {
  const names = enumNames(node.metadata);
  const plain = plainDigits(node);
  return valuesText((names && names.get(Number(value))) ?? (plain ? plain(value) : value));
}

/**
 * How many times each different text is among some values, the most frequent
 * first, or null where there are more than a few different ones.
 *
 * @param {ArrayLike} values
 * @returns {[string, number][]|null}
 */
function valuesTally(values) {
  const seen = new Map();
  for (let i = 0; i < values.length; i++) {
    if (typeof values[i] !== 'string') return null;
    seen.set(values[i], (seen.get(values[i]) || 0) + 1);
    if (seen.size > 6) return null;
  }
  return [...seen].sort((a, b) => b[1] - a[1]);
}

/**
 * A number in a cell: six significant digits, which a column of them can be
 * read down; whole numbers in full, and anything that is no number as
 * valuesText has it. One that six digits have no room for, or that begins
 * with a row of zeros, is written with its power of ten: 1.23457e+6 for
 * 1234567.8, where 1234570 would be another number, and 5.80436e-5. The cell
 * chosen is shown with every digit.
 *
 * @param {*} value
 * @returns {string}
 */
function valuesShort(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return valuesText(value);
  const size = Math.abs(value);
  if (Number.isInteger(value) && size < 1e15) return String(value);
  const near = Number(value.toPrecision(6));
  return size >= 1e6 || size < 1e-4 ? near.toExponential() : String(near);
}

/**
 * What some numbers come to: how many there are, the least, the greatest,
 * the mean and the sum of those that are numbers, and how many are not (NaN,
 * or infinite). Null for values that are not numbers: text, a compound.
 *
 * @param {number} n
 * @param {function(number): *} at - The one at a place, from 0
 * @returns {{count: number, finite: number, min: number, max: number, mean: number, sum: number}|null}
 */
function summaryOf(n, at) {
  if (!n) return null;
  let finite = 0, min = Infinity, max = -Infinity, sum = 0;
  for (let i = 0; i < n; i++) {
    let v = at(i);
    if (typeof v === 'bigint') v = Number(v);
    else if (typeof v !== 'number') return null;
    if (!Number.isFinite(v)) continue;
    finite++;
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  if (!finite) return { count: n, finite: 0, min: NaN, max: NaN, mean: NaN, sum: NaN };
  // A sum past what a number holds gives no mean; the mean of the halves does.
  let mean = sum / finite;
  if (!Number.isFinite(mean)) {
    mean = 0;
    for (let i = 0; i < n; i++) {
      const v = Number(at(i));
      if (Number.isFinite(v)) mean += v / finite;
    }
  }
  return { count: n, finite, min, max, mean, sum };
}

/** What a dataset's numbers come to (summaryOf). */
function valuesSummary(values) {
  return summaryOf(values.length, i => values[i]);
}

/** A count with its thousands apart, as text: 1,000,000. */
function valuesCount(n) {
  return Number(n).toLocaleString('en-US');
}

/** What a row of a grid is along, with every digit it has; a date as a date. */
function valuesBeside(grid, i) {
  return grid.time.text ? grid.time.text(i) : grid.time.values[i];
}

/**
 * The lines of a table copied: the columns' names, then a line for each row,
 * the cells a tab apart, with every digit; what the row is along first where
 * the table has it. Tabs and line breaks in a text would break the table for
 * whatever it is pasted into, and go as spaces.
 *
 * @param {Object} grid - From valuesGrid
 * @param {Block} [block] - A part of it: its cells and nothing else, as from a spreadsheet
 * @returns {string}
 */
function valuesAsText(grid, block = null) {
  const plain = (v) => valuesText(v).replace(/[\t\r\n]+/g, ' ');
  const { top, left, bottom, right } = block || { top: 0, left: 0, bottom: grid.rows - 1, right: grid.cols - 1 };
  const beside = !block && grid.time;
  const lines = [];
  if (!block) lines.push([...(beside ? [grid.time.label] : []), ...grid.headings].map(plain).join('\t'));
  for (let i = top; i <= bottom; i++) {
    const row = beside ? [plain(valuesBeside(grid, i))] : [];
    for (let j = left; j <= right; j++) row.push(plain(grid.exact(i, j)));
    lines.push(row.join('\t'));
  }
  return lines.join('\n') + '\n';
}


/* ── the table ────────────────────────────────────────────────────────── */

/** How many tables have been made: each has a name of its own for the cell that is chosen in it. */
let _valuesTables = 0;

/** By the box of a table, what makes of it what is printed (valuesForPaper). @type {WeakMap<HTMLElement, function(): Object>} */
const _valuesPaper = new WeakMap();

/**
 * What a sheet of paper has of a table of values, which has only the rows in
 * view in the page: the rows from the first in view, all of them where they
 * are few, and from the first column in view as many as there is room for.
 *
 * @param {HTMLElement} box - The table's (valuesTable)
 * @returns {{element: HTMLElement, fit: function(number)}|null} `fit`, once the element is in the page: leaves out the
 *   columns there is no room for, in so many px, and says which part of the table this is. Null where nothing of it
 *   has been read, and of a box that has another table
 */
function valuesForPaper(box) {
  const make = _valuesPaper.get(box);
  return make ? make() : null;
}

/**
 * The table of a grid, in a box that scrolls both ways, with what is chosen
 * in it (chooseCells). Only the rows in view are in the page, and a few
 * either side; the rest are two rows of nothing, as high as they would be.
 *
 * A browser has no room for a table of all the rows there can be. One of more
 * than VALUES_HEIGHT_MAX is as high as that, and its scroll bar goes over
 * them all: a place on it is many rows, while the wheel and the keys still go
 * from one row to the next.
 *
 * @param {Object} of
 * @param {function(): Object} of.grid - What it is of, from valuesGrid, as it is now
 * @param {string} of.name - What a screen reader calls it
 * @param {function} of.drawn - Told when rows have been drawn
 * @param {function} of.chosen - Told when other cells are chosen
 * @param {function} of.copy - Asked to copy them
 * @returns {{box: HTMLElement, cells: Object, columns: function(): [number, number], columnsFrom: function(number),
 *   goTo: function(number, number), again: function(boolean)}}
 */
function valuesTable({ grid, name, drawn, chosen, copy }) {
  const H = VALUES_ROW_HEIGHT;
  const id = `rbValuesCell${++_valuesTables}`;
  const box = _el('div', 'info-content rb-values-box');
  const table = _el('table', 'rb-values-table');
  const thead = document.createElement('thead');
  const tbody = document.createElement('tbody');
  table.append(thead, tbody);
  box.appendChild(table);
  table.tabIndex = 0;
  table.setAttribute('role', 'grid');
  table.setAttribute('aria-label', name);
  table.setAttribute('aria-multiselectable', 'true');

  let firstCol = 0;      // the first column drawn
  let topRow = 0;        // the first row in view
  let scrolled = 0;      // how far this has scrolled the box itself, where the scroll bar goes over more rows than are high
  let rest = 0;          // what a turn of the wheel has left that is less than a row
  let shown = '';        // which rows and columns are drawn
  const lastCol = () => Math.min(grid().cols, firstCol + VALUES_COLUMNS_SHOWN);

  const seen = () => box.clientHeight || VALUES_BOX_HEIGHT;
  const room = () => Math.max(1, Math.floor(seen() / H) - 1);
  const tall = () => Math.min(grid().rows * H, VALUES_HEIGHT_MAX);
  const over = () => grid().rows * H > VALUES_HEIGHT_MAX;
  const lastTop = () => Math.max(0, grid().rows - room());
  const furthest = () => Math.max(1, H + tall() - seen());

  /** The row of the columns' names, from one column to before another */
  const headRow = (from, to) => {
    const { cols, time, headings, tiles, cell } = grid();
    const tr = document.createElement('tr');
    tr.setAttribute('aria-rowindex', '1');
    const head = (text, className) => {
      const th = _el('th', className, text);
      th.scope = 'col';
      tr.appendChild(th);
      return th;
    };
    head('#', 'rb-values-corner');
    if (time) head(time.label, 'rb-values-time');
    for (let j = from; j < to; j++) {
      // (a name stands over its column's words as over its numbers)
      const th = head(headings[j], !tiles && typeof cell(0, j) === 'string' ? 'rb-values-text' : '');
      th.dataset.col = String(j);
      if (cols > VALUES_COLUMNS_SHOWN) th.setAttribute('aria-colindex', String(j + 2 + (time ? 1 : 0)));
    }
    return tr;
  };
  /** And one of values */
  const valuesRow = (now, i, from, to) => {
    const tr = document.createElement('tr');
    tr.dataset.row = String(i);
    tr.setAttribute('aria-rowindex', String(i + 2));
    const th = _el('th', '', String(i + 1));
    th.scope = 'row';
    tr.appendChild(th);
    if (now.time) tr.appendChild(_el('td', 'rb-values-time', now.time.text ? now.time.text(i) : valuesShort(now.time.values[i])));
    for (let j = from; j < to; j++) {
      const value = now.cell(i, j);
      const td = _el('td', typeof value !== 'number' && typeof value !== 'bigint' ? 'rb-values-text' : '', valuesShort(value));
      td.dataset.row = String(i);
      td.dataset.col = String(j);
      if (now.cols > VALUES_COLUMNS_SHOWN) td.setAttribute('aria-colindex', String(j + 2 + (now.time ? 1 : 0)));
      tr.appendChild(td);
    }
    return tr;
  };

  const drawHead = () => {
    const { cols, time } = grid();
    thead.replaceChildren(headRow(firstCol, lastCol()));
    table.setAttribute('aria-rowcount', String(grid().rows + 1));
    table.setAttribute('aria-colcount', String(cols + 1 + (time ? 1 : 0)));
    shown = '';
  };

  const drawRows = () => {
    const now = grid();
    // Where the first row in view is from the rows' beginning, and how many more there is room for above and below
    const at = over() ? box.scrollTop : topRow * H;
    const above = Math.min(VALUES_ROWS_BEYOND, topRow, Math.floor(at / H));
    const first = topRow - above;
    const last = Math.min(now.rows, topRow + room() + 1 + VALUES_ROWS_BEYOND, topRow + Math.floor((tall() - at) / H));
    const drawing = [first, last, firstCol, at - above * H].join();
    if (drawing === shown) return;
    shown = drawing;
    if (now.tiles) Object.assign(now.tiles, { waiting: false, unread: null });
    const pad = (height) => {
      const tr = _el('tr', 'rb-values-pad');
      tr.setAttribute('aria-hidden', 'true');
      const td = document.createElement('td');
      td.colSpan = 1 + (now.time ? 1 : 0) + (lastCol() - firstCol);
      td.style.height = `${height}px`;
      tr.appendChild(td);
      return tr;
    };
    const before = at - above * H;
    const after = tall() - before - (last - first) * H;
    const rows = before > 0 ? [pad(before)] : [];
    for (let i = first; i < last; i++) rows.push(valuesRow(now, i, firstCol, lastCol()));
    if (after > 0) rows.push(pad(after));
    tbody.replaceChildren(...rows);
    markCells();
    drawn();
  };

  /** The cells drawn that are chosen, marked; the first of them is where the keyboard is */
  const markCells = () => {
    const at = cells.at();
    const block = cells.block();
    let here = null;
    for (const td of tbody.querySelectorAll('td[data-row]')) {
      const [i, j] = [Number(td.dataset.row), Number(td.dataset.col)];
      const within = !!block && i >= block.top && i <= block.bottom && j >= block.left && j <= block.right;
      const first = within && i === at[0] && j === at[1];
      td.classList.toggle('chosen', first);
      td.classList.toggle('within', within && cells.several());
      if (within) td.setAttribute('aria-selected', 'true');
      else td.removeAttribute('aria-selected');
      if (first) here = td;
      else td.removeAttribute('id');
    }
    if (here) {
      here.id = id;
      table.setAttribute('aria-activedescendant', id);
    } else {
      table.removeAttribute('aria-activedescendant');
    }
  };

  /** Scroll so that a row is the first in view. */
  const scrollToRow = (row) => {
    topRow = Math.max(0, Math.min(lastTop(), row));
    scrolled = over() ? topRow / Math.max(1, lastTop()) * furthest() : topRow * H;
    box.scrollTop = scrolled;
    if (over()) scrolled = box.scrollTop;
    drawRows();
  };
  let frame = 0;
  box.addEventListener('scroll', () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!over()) {
        topRow = Math.floor(box.scrollTop / H);
      } else if (Math.abs(box.scrollTop - scrolled) >= 1) {
        // (by the scroll bar, or by a finger)
        scrolled = box.scrollTop;
        topRow = Math.round(scrolled / furthest() * lastTop());
      }
      drawRows();
    });
  }, { passive: true });
  const turned = (event) => {
    if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    // (at either end the page is what is scrolled on)
    if (event.deltaY < 0 ? topRow === 0 : topRow === lastTop()) return;
    event.preventDefault();
    rest += event.deltaY * [1, H, seen()][event.deltaMode] / H;
    const rows = Math.trunc(rest);
    rest -= rows;
    if (rows) scrollToRow(topRow + rows);
  };
  const hearWheel = () => {
    box.removeEventListener('wheel', turned);
    if (over()) box.addEventListener('wheel', turned, { passive: false });
  };

  const columnsFrom = (first) => {
    firstCol = Math.max(0, Math.min(grid().cols - 1, first));
    drawHead();
    drawRows();
    box.scrollLeft = 0;
  };
  /** Bring a cell into view: at the edge it comes from, or in the middle of the rows. */
  const show = (i, j, middle = false) => {
    if (j < firstCol || j >= lastCol()) columnsFrom(Math.floor(j / VALUES_COLUMNS_SHOWN) * VALUES_COLUMNS_SHOWN);
    const high = room();
    const first = over() ? topRow : Math.ceil(box.scrollTop / H);
    if (i < first || i >= first + high) scrollToRow(middle ? i - Math.floor(high / 2) : i < first ? i : i - high + 1);
    const td = tbody.querySelector(`td[data-row="${i}"][data-col="${j}"]`);
    if (!td) return;
    const names = thead.rows[0].cells[0].offsetWidth;
    const [left, right] = [td.offsetLeft, td.offsetLeft + td.offsetWidth];
    if (left - names < box.scrollLeft) box.scrollLeft = left - names;
    else if (right > box.scrollLeft + box.clientWidth) box.scrollLeft = right - box.clientWidth;
  };

  const cells = chooseCells({
    table, box, show, copy,
    size: () => [grid().rows, grid().cols],
    view: () => ({ first: over() ? topRow : Math.ceil(box.scrollTop / H), rows: room(), col: firstCol }),
    turn: (rows) => scrollToRow(topRow + rows),
    changed: () => { markCells(); chosen(); },
  });

  const again = (anew) => {
    if (anew) {
      firstCol = topRow = 0;
      box.scrollLeft = box.scrollTop = scrolled = 0;
      cells.take(null);
    }
    hearWheel();
    drawHead();
    drawRows();
  };
  _valuesPaper.set(box, () => {
    const now = grid();
    const [all, some] = VALUES_ON_PAPER;
    const top = now.rows <= all ? 0 : Math.min(topRow, now.rows - some);
    const high = now.rows <= all ? now.rows : some;
    // (the names of the rows stand over the columns scrolled past)
    const [corner, ...names] = thead.rows[0].cells;
    const seen = names.find(th => th.dataset.col && th.offsetLeft - corner.offsetWidth >= box.scrollLeft - 1);
    const left = seen ? Number(seen.dataset.col) : firstCol;
    const rows = [];
    if (now.tiles) Object.assign(now.tiles, { waiting: false, unread: null });
    for (let i = top; i < top + high; i++) {
      const tr = valuesRow(now, i, left, lastCol());
      // (what has not been read cannot be waited for)
      if (now.tiles && (now.tiles.waiting || now.tiles.unread)) break;
      rows.push(tr);
    }
    if (!rows.length) return null;
    const element = _el('div', 'rb-values-paper');
    const sheet = _el('table', 'rb-values-table');
    const [sheetHead, sheetBody] = [document.createElement('thead'), document.createElement('tbody')];
    sheetHead.appendChild(headRow(left, lastCol()));
    sheetBody.append(...rows);
    sheet.append(sheetHead, sheetBody);
    element.appendChild(sheet);
    const fit = (room) => {
      const start = sheet.getBoundingClientRect().left;
      const heads = [...sheetHead.rows[0].cells];
      const least = now.time ? 3 : 2;   // (the rows' names and one column, however wide)
      let n = heads.length;
      while (n > least && heads[n - 1].getBoundingClientRect().right - start > room + 1) n--;
      for (const tr of sheet.rows) while (tr.cells.length > n) tr.lastChild.remove();
      const wide = n - least + 1;
      const part = [];
      if (rows.length < now.rows) part.push(`Rows ${valuesCount(top + 1)}–${valuesCount(top + rows.length)} of ${valuesCount(now.rows)}`);
      if (wide < now.cols) part.push(`${part.length ? 'columns' : 'Columns'} ${valuesCount(left + 1)}–${valuesCount(left + wide)} of ${valuesCount(now.cols)}`);
      if (part.length) element.append(_el('p', 'rb-values-note', `${part.join(', ')}.`));
    };
    return { element, fit };
  });

  return { box, cells, columns: () => [firstCol, lastCol()], columnsFrom, goTo: (i, j) => { cells.take([i, j]); show(i, j, true); }, again };
}

/** Where a cell is, in words: its row, its column's name, and what the row is along. */
function valuesWhere(grid, i, j) {
  return `Row ${valuesCount(i + 1)}${grid.cols > 1 ? `, column ${grid.headings[j]}` : ''}${grid.time ? ` (${grid.time.label} ${valuesText(valuesBeside(grid, i))})` : ''}`;
}

/** What a block of a table is of, in words: "Rows 5–12, columns 2–3", "Column Cs-137". */
function blockWhere(grid, { top, left, bottom, right }) {
  const rows = top === 0 && bottom === grid.rows - 1 ? '' : top === bottom ? `row ${valuesCount(top + 1)}` : `rows ${valuesCount(top + 1)}–${valuesCount(bottom + 1)}`;
  const all = left === 0 && right === grid.cols - 1;
  const cols = grid.cols === 1 || all ? '' : left === right ? `column ${grid.headings[left]}` : `columns ${grid.headings[left]}–${grid.headings[right]}`;
  const text = [rows, cols].filter(Boolean).join(', ') || 'all of it';
  return text[0].toUpperCase() + text.slice(1);
}

/** What the numbers in a block come to, after how many values it has: ": 16 values, sum 123, mean 7.7, min 1, max 20". */
function blockSummary(grid, block) {
  const wide = block.right - block.left + 1;
  const n = blockSize(block);
  const count = `: ${valuesCount(n)} ${n === 1 ? 'value' : 'values'}`;
  const got = summaryOf(n, (k) => {
    const value = grid.cell(block.top + Math.floor(k / wide), block.left + k % wide);
    return typeof value === 'number' || typeof value === 'bigint' ? value : NaN;
  });
  if (!got.finite) return count;
  return `${count}${got.finite < n ? `, ${valuesCount(got.finite)} of them numbers` : ''}, sum ${valuesShort(got.sum)}, mean ${valuesShort(got.mean)}, min ${valuesShort(got.min)}, max ${valuesShort(got.max)}`;
}

/**
 * The part of the information panel with a dataset's values: what it holds
 * in a line, the table, and under it the cell chosen with every digit, or
 * what a block of them comes to, the row to go to and the columns' steps.
 * Copy takes what is chosen, or the table as it stands, for a spreadsheet;
 * Download CSV and Download Excel the whole dataset as a file
 * (downloadDatasetAsCSV, downloadDatasetAsExcel).
 *
 * @param {Object} node - The dataset
 * @param {*} data - Its values (datasetValues); null for one that is read a part at a time (readInParts)
 * @param {string} path
 * @param {string} fileKey
 * @returns {HTMLElement}
 */
function buildValuesSection(node, data, path, fileKey) {
  const section = _el('div', 'info-section rb-values');
  const look = () => valuesGrid(node, data, loadedFiles[fileKey], fileKey, () => { if (section.isConnected) lookAgain(); });
  let grid = look();

  // The heading: what the table is of, and what can be done with it
  const label = _el('div', 'info-label rb-values-label');
  const tools = _el('span', 'rb-values-tools');
  label.append(_el('span', 'rb-values-name', `Values (${grid.shape.length ? grid.shape.map(valuesCount).join(' × ') : valuesCount(grid.total)})`), tools);
  const status = _el('span', 'rb-values-status');
  status.setAttribute('role', 'status');
  const tool = (className, text, title, press) => {
    const button = _el('button', `info-btn-csv ${className}`, text);
    button.type = 'button';
    if (title) button.title = title;
    button.addEventListener('click', press);
    return button;
  };
  tools.append(status, tool('rb-values-copy', 'Copy', '', () => copyCells(!table.cells.several())));
  if (data !== null) {
    const csv = tool('', 'Download CSV', 'All the values, as a CSV file', () => downloadDatasetAsCSV(node, data, path, fileKey));
    csv.prepend(pageIcon('download'));
    tools.append(csv, excelButton(path, fileKey));
  }
  section.appendChild(label);

  // Which of its dimensions are the rows and the columns, and the place in the others
  let viewHost = null;
  if (grid.view && (grid.axes.length > 2 || grid.axes.some(axis => axis.name))) {
    viewHost = _el('div', 'rb-view rb-values-view');
    section.appendChild(viewHost);
  }

  // What the values come to, or, of an enumeration, how many there are of each name
  const summary = grid.nested || data === null ? null : valuesSummary(grid.values);
  const line = _el('div', 'rb-values-summary');
  // (a number and the word for what it is, the word the fainter of the two)
  const say = (number, word, wordFirst = false) => {
    const said = document.createElement('span');
    const term = _el('span', 'rb-values-term', word);
    said.append(...(wordFirst ? [term, ` ${number}`] : [`${number} `, term]));
    line.appendChild(said);
  };
  if (summary) {
    say(valuesCount(summary.count), summary.count === 1 ? 'value' : 'values');
    if (summary.finite) for (const what of ['min', 'max', 'mean']) say(valuesShort(summary[what]), what, true);
    if (summary.finite < summary.count) say(valuesCount(summary.count - summary.finite), 'not a number (NaN or infinite)');
  } else if (!grid.nested && enumNames(node.metadata)) {
    for (const [text, n] of valuesTally(grid.values) || []) say(valuesCount(n), text);
  }
  if (line.firstChild) section.appendChild(line);

  const table = valuesTable({
    grid: () => grid,
    name: `The values of ${path.split('/').pop() || path}`,
    drawn: () => sayNote(),
    chosen: () => { sayChosen(); if (statistics) statistics.again(true); },
    copy: () => copyCells(false),
  });
  section.appendChild(table.box);

  // Under it: what is chosen, and ways to go
  const foot = _el('div', 'rb-values-foot');
  const chosenLine = _el('span', 'rb-values-chosen');
  chosenLine.setAttribute('aria-live', 'polite');
  const goTo = _el('span', 'rb-values-goto');
  const pager = _el('span', 'rb-values-pager');
  foot.append(chosenLine, goTo, pager);
  section.appendChild(foot);

  const goToField = (word, take) => {
    const field = document.createElement('input');
    Object.assign(field, { type: 'number', min: '1' });
    const within = _el('label', '', `${word} `);
    within.appendChild(field);
    goTo.appendChild(within);
    field.addEventListener('input', () => {
      const at = Math.round(Number(field.value));
      // (what is half typed, or past the end, leaves the table where it is)
      if (field.value !== '' && at >= 1 && at <= Number(field.max)) take(at - 1);
    });
    field.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') table.box.querySelector('table').focus({ preventScroll: true });
    });
    // (gone into, it is all marked, so that what is typed takes the place of the number before)
    let entered = false;
    field.addEventListener('focus', () => { entered = true; field.select(); });
    field.addEventListener('click', () => { if (entered) field.select(); entered = false; });
    return field;
  };
  const now = () => table.cells.at() || [0, table.columns()[0]];
  const rowField = goToField('Go to row', i => table.goTo(i, now()[1]));
  const colField = goToField('column', j => table.goTo(now()[0], j));

  const colsLine = document.createElement('span');
  const step = (text, title, by) => {
    const button = _el('button', 'rb-values-step', text);
    button.type = 'button';
    button.setAttribute('aria-label', title);
    button.addEventListener('click', () => table.columnsFrom(table.columns()[0] + by));
    return button;
  };
  const colsBack = step('‹', 'The columns before', -VALUES_COLUMNS_SHOWN);
  const colsOn = step('›', 'The columns after', VALUES_COLUMNS_SHOWN);
  pager.append(colsLine, colsBack, colsOn);
  /** The ways to go there are: none to a row that is in view, nor to columns where all are drawn */
  const sayWays = () => {
    const [first, last] = table.columns();
    rowField.max = String(grid.rows);
    colField.max = String(grid.cols);
    pager.hidden = colField.parentElement.hidden = grid.cols <= VALUES_COLUMNS_SHOWN;
    goTo.hidden = grid.rows * VALUES_ROW_HEIGHT <= VALUES_BOX_HEIGHT && pager.hidden;
    colsLine.textContent = `Columns ${valuesCount(first + 1)}–${valuesCount(last)} of ${valuesCount(grid.cols)}`;
    colsBack.disabled = first === 0;
    colsOn.disabled = last >= grid.cols;
  };

  const note = _el('div', 'rb-values-note');
  section.appendChild(note);
  /** What has to be said of what is in the table: that it has not come yet, or cannot be read */
  const sayNote = () => {
    const { tiles } = grid;
    note.textContent = !tiles ? '' : tiles.unread ? unreadText('This part of it cannot be read', tiles.unread) : tiles.waiting ? 'Reading…'
      : `The dataset is ${kvotFormatBytes(bytesOf(node))} large, and is read a part at a time.`;
    note.hidden = !note.textContent;
    sayWays();
  };

  let adding = 0;
  const sayChosen = () => {
    clearTimeout(adding);
    const at = table.cells.at();
    chosenLine.classList.toggle('hint', !at);
    if (!at) {
      const words = !grid.tiles && grid.cols === 1 && typeof grid.cell(0, 0) === 'string';
      chosenLine.textContent = words ? 'Click one to see all of it.' : 'Click a value to see it with every digit, or drag over several to add them up.';
      return;
    }
    if (!table.cells.several()) { chosenLine.textContent = `${valuesWhere(grid, ...at)}: ${valuesText(grid.exact(...at))}`; return; }
    const block = table.cells.block();
    const size = blockSize(block);
    const where = blockWhere(grid, block);
    const add = () => { chosenLine.textContent = where + blockSummary(grid, block); };
    if (grid.tiles && !grid.tiles.few(block)) {
      chosenLine.textContent = `${where}: ${valuesCount(size)} values`;
    } else if (size <= VALUES_SUM_AT_ONCE) {
      add();
    } else {
      chosenLine.textContent = `${where}: ${valuesCount(size)} values…`;
      adding = setTimeout(add, 150);
    }
  };

  /** Waits until all of a block has been read, of a dataset that is read a part at a time: whether it could be */
  const told = [];
  const whole = async (block) => {
    const { tiles, rows, cols } = grid;
    if (!tiles) return true;
    const [high, wide] = VALUES_TILE;
    for (;;) {
      Object.assign(grid.tiles, { waiting: false, unread: null });
      for (let i = block.top; i <= block.bottom; i = (Math.floor(i / high) + 1) * high) {
        for (let j = block.left; j <= block.right; j = (Math.floor(j / wide) + 1) * wide) grid.cell(i, j);
      }
      if (!grid.tiles.waiting) return !grid.tiles.unread;
      await new Promise(tell => { told.push(tell); });
      if (grid.rows !== rows || grid.cols !== cols) return false;
    }
  };
  const copyCells = async (all) => {
    const block = all ? null : table.cells.block();
    const of = block || { top: 0, left: 0, bottom: grid.rows - 1, right: grid.cols - 1 };
    const cells = block ? blockSize(block) : grid.rows * (grid.cols + (grid.time ? 1 : 0));
    if (cells > VALUES_COPY_MAX || (grid.tiles && !grid.tiles.few(of))) {
      status.textContent = `Too many to copy (${valuesCount(cells)} values): ${data === null ? 'choose fewer' : 'download them as CSV'}.`;
      return;
    }
    if (!await whole(of)) {
      status.textContent = 'Not copied: they cannot be read.';
      return;
    }
    const ok = await rbCopyText(block && cells === 1 ? valuesText(grid.exact(block.top, block.left)) : valuesAsText(grid, block));
    status.textContent = !ok ? `Could not copy: ${data === null ? 'the browser does not let the page' : 'download the values as CSV'}.`
      : block ? `Copied ${valuesCount(cells)} ${cells === 1 ? 'value' : 'values'}.` : 'Copied.';
  };

  /** The table as its view is now: another place in the array, or other rows and columns */
  function lookAgain() {
    const { rows, cols } = grid;
    grid = look();
    if (viewHost) showViewFields(viewHost, { fileKey, axes: grid.axes, view: grid.view });
    const another = rows !== grid.rows || cols !== grid.cols;
    if (another) rowField.value = colField.value = '';   // (they were of the rows and columns before)
    table.again(another);
    sayChosen();
    if (statistics) statistics.again();
    for (const tell of told.splice(0)) tell();
  }

  // What all of it comes to, and what is shown, and what is chosen: where there are numbers
  const statistics = summary || grid.nested || grid.tiles
    ? buildStatistics({ grid: () => grid, path, fileKey, cells: table.cells, goTo: table.goTo, later: () => { if (section.isConnected) lookAgain(); } }) : null;
  if (statistics) section.appendChild(statistics.fold);

  table.again(true);
  if (viewHost) {
    showViewFields(viewHost, { fileKey, axes: grid.axes, view: grid.view });
    watchView(section, lookAgain);
  }
  return section;
}


/* ── what a group holds, and the path ─────────────────────────────────── */

/** So many of something, in words. */
function countedAs(n, one, many) {
  return `${valuesCount(n)} ${n === 1 ? one : many}`;
}

/** How many a group's members are of each kind, in words: ['4 groups', '1 dataset']. */
function memberCounts(kinds) {
  const groups = kinds.filter(kind => kind === 'Group').length;
  const datasets = kinds.filter(kind => kind === 'Dataset').length;
  const damaged = kinds.filter(kind => kind === 'Damaged').length;
  const types = kinds.filter(kind => kind === 'Datatype').length;
  const others = kinds.length - groups - datasets - damaged - types;
  return [groups && countedAs(groups, 'group', 'groups'), datasets && countedAs(datasets, 'dataset', 'datasets'),
          types && countedAs(types, 'named datatype', 'named datatypes'),
          others && countedAs(others, 'link', 'links'), damaged && `${valuesCount(damaged)} damaged`].filter(Boolean);
}

/**
 * The part of the information panel with what a group holds: how many
 * groups and datasets, and a line for each, its name a button that goes to
 * it in the tree. Names hidden by the tree (those of a merged tree's other
 * files, say) are the group's all the same: this is the file's own list.
 *
 * @param {Object} group - The group
 * @param {string} path - Its path
 * @param {string} fileKey - Its file
 * @returns {HTMLElement|null} Null where the group cannot be listed
 */
function buildContentsSection(group, path, fileKey) {
  let keys;
  try { keys = FileService.keys(group); } catch (e) { return null; }
  if (!Array.isArray(keys)) return null;

  // What a member is, asked of the file when its line is drawn
  const describe = (key) => {
    let obj = null;
    try { obj = group.get(key); } catch (e) { ignoreFailure('buildContentsSection', e); }
    const link = getLinkInfo(group, `${path === '/' ? '' : path}/${key}`, obj);
    const type = link && link.type === 'broken' ? 'BrokenSoftLink' : obj ? String(obj.type) : '';
    const kind = { BrokenSoftLink: 'Broken link', ExternalLink: 'External link', '': 'Unreadable' }[type] || type;
    const what = type === 'Dataset' ? `${formatDataType(obj.dtype, obj.metadata)} [${shapeText(obj.shape, ' × ')}]`
      : type === 'Datatype' ? formatDataType(obj.dtype, obj.metadata) : type === 'Damaged' ? 'cannot be read' : '';
    return { key, kind, what, to: type === 'Group' || type === 'Dataset' || type === 'Datatype' };
  };
  // How many of each kind, where asking each is little work; a group of
  // thousands says how many items it has, and each line its kind as it is drawn.
  const known = new Map();
  const member = (key) => {
    if (!known.has(key)) known.set(key, describe(key));
    return known.get(key);
  };
  const counts = !keys.length ? [] : keys.length <= CONTENTS_COUNTED ? memberCounts(keys.map(key => member(key).kind)) : [countedAs(keys.length, 'item', 'items')];

  const section = document.createElement('div');
  section.className = 'info-section rb-contents';
  const label = document.createElement('div');
  label.className = 'info-label';
  const { unlisted = '' } = group;
  if (unlisted) counts.push(keys.length ? 'and what cannot be listed' : 'cannot be listed');
  label.textContent = `Contents (${counts.join(', ') || 'empty'})`;
  section.appendChild(label);
  if (unlisted) {
    section.classList.add('link-info', 'broken', 'rb-prose');
    const cut = document.createElement('div');
    cut.className = 'info-content rb-unlisted';
    cut.textContent = unreadText(keys.length ? 'The rest of what it holds cannot be listed' : 'What it holds cannot be listed', unlisted);
    section.appendChild(cut);
  }
  if (!keys.length) return section;

  const content = document.createElement('div');
  content.className = 'info-content rb-contents-box';
  const table = document.createElement('table');
  table.className = 'attrs-table rb-contents-table';
  const head = document.createElement('tr');
  head.className = 'attrs-header';
  for (const text of ['Name', 'Kind', 'Type and shape']) {
    const th = document.createElement('th');
    th.textContent = text;
    head.appendChild(th);
  }
  table.createTHead().appendChild(head);
  const body = table.createTBody();

  const line = (key) => {
    const m = member(key);
    const tr = document.createElement('tr');
    tr.className = 'attrs-row';
    const nameTd = document.createElement('td');
    if (m.to) {
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'rb-contents-go';
      go.textContent = m.key;
      go.addEventListener('click', () => goToTreeItem(path === '/' ? `/${m.key}` : `${path}/${m.key}`, fileKey));
      nameTd.appendChild(go);
    } else {
      nameTd.textContent = m.key;
    }
    const kindTd = document.createElement('td');
    kindTd.textContent = m.kind;
    if (m.kind === 'Damaged') tr.classList.add('rb-damaged');
    const whatTd = document.createElement('td');
    whatTd.textContent = m.what;
    tr.append(nameTd, kindTd, whatTd);
    return tr;
  };
  for (const key of keys.slice(0, CONTENTS_SHOWN)) body.appendChild(line(key));
  content.appendChild(table);
  section.appendChild(content);

  if (keys.length > CONTENTS_SHOWN) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'info-btn-csv rb-contents-more';
    more.textContent = `Show all ${valuesCount(keys.length)}`;
    more.addEventListener('click', () => {
      const rest = document.createDocumentFragment();
      for (const key of keys.slice(CONTENTS_SHOWN)) rest.appendChild(line(key));
      body.appendChild(rest);
      more.remove();
    });
    section.appendChild(more);
  }
  return section;
}

/**
 * The Path part of the information panel: the path, each group on the way
 * a button that goes to it in the tree, and a button that copies it. Read
 * as text it is the path and nothing else.
 *
 * @param {string} path
 * @param {string} fileKey
 * @returns {HTMLElement}
 */
function buildPathSection(path, fileKey) {
  const line = document.createElement('span');
  line.className = 'rb-path';
  const parts = String(path).split('/').filter(Boolean);
  if (!parts.length) {
    line.appendChild(document.createTextNode('/'));
  }
  let at = '';
  parts.forEach((part, i) => {
    at += '/' + part;
    line.appendChild(document.createTextNode('/'));
    if (i < parts.length - 1) {
      const to = at;
      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'rb-path-up';
      up.textContent = part;
      up.addEventListener('click', () => goToTreeItem(to, fileKey));
      line.appendChild(up);
    } else {
      const here = document.createElement('span');
      here.className = 'rb-path-here';
      here.textContent = part;
      line.appendChild(here);
    }
  });
  const section = infoSection('Path', line, 'rb-path-section');
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'rb-path-copy';
  copy.setAttribute('aria-label', 'Copy the path');
  const icon = document.createElement('span');
  icon.className = 'rb-ico rb-ico-copy';
  icon.setAttribute('aria-hidden', 'true');
  copy.appendChild(icon);
  copy.addEventListener('click', async () => {
    const ok = await rbCopyText(path);
    copy.classList.toggle('done', ok);
    copy.setAttribute('aria-label', ok ? 'Copied the path' : 'Could not copy the path');
    setTimeout(() => {
      copy.classList.remove('done');
      copy.setAttribute('aria-label', 'Copy the path');
    }, 1500);
  });
  section.querySelector('.info-content').appendChild(copy);
  return section;
}

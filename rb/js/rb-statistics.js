/* ==========================================================================
   STATISTICS OF A DATASET'S VALUES

   A fold under the table of values (buildValuesSection, rb-values.js): how
   many there are, the least and the greatest and where they are, the mean
   and how they spread. Of all the values, of what is shown of an array of
   more than two dimensions, and of the cells chosen in the table, side by
   side. Worked out where the fold is open, and it stays open from one dataset
   to the next.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** The statistics there are, by the names statisticsOf has them under, and what the page calls them. */
const STATISTICS = Object.freeze([
  ['count', 'Values'], ['nan', 'Not a number'], ['infinite', 'Infinite'], ['min', 'Minimum'], ['p5', '5th percentile'], ['p25', '25th percentile'],
  ['p50', 'Median'], ['p75', '75th percentile'], ['p95', '95th percentile'], ['max', 'Maximum'], ['mean', 'Mean'], ['geometric', 'Geometric mean'],
  ['deviation', 'Standard deviation (n − 1)'], ['sum', 'Sum'],
]);
/** Those said only where there is something to say. */
const STATISTICS_IF_ANY = new Set(['nan', 'infinite', 'geometric']);

/** From so many values on, the page says that it is working before it does. */
const STATISTICS_LONG = 1000000;

/** Whether the reader has the statistics open: those of the next dataset are too. */
let _statisticsOpen = false;

/**
 * The one that would be at a place of some numbers in order, without putting
 * all of them in order: afterwards those before it are no greater, and those
 * after it no less.
 *
 * @param {Float64Array|Float32Array} numbers - None of them NaN; they change places
 * @param {number} low - The part of them looked at, from here
 * @param {number} high - to here
 * @param {number} k
 * @returns {number}
 */
function inOrderAt(numbers, low, high, k) {
  while (high > low) {
    // (one of them by chance, so that no order they come in is a bad one)
    const middle = numbers[low + Math.floor(Math.random() * (high - low + 1))];
    let i = low;
    let j = high;
    while (i <= j) {
      while (numbers[i] < middle) i++;
      while (numbers[j] > middle) j--;
      if (i <= j) {
        const kept = numbers[i];
        numbers[i++] = numbers[j];
        numbers[j--] = kept;
      }
    }
    if (k <= j) high = j;
    else if (k >= i) low = i;
    else break;
  }
  return numbers[k];
}

/**
 * What some numbers come to. Those that are NaN or infinite are counted, and
 * left out of the rest. A percentile lies between the two nearest in order, by
 * a straight line, as those of the charts do (percentileOfFinite, rb-series.js);
 * the standard deviation is that of a sample, with n − 1.
 *
 * @param {number} n - How many there are
 * @param {function(number): (number|bigint)} at - The one at a place, from 0
 * @returns {Object} By the names of STATISTICS, and `minAt` and `maxAt`, the first place of each; NaN what
 *   there are too few numbers for, and `geometric` where one of them is not above 0
 */
function statisticsOf(n, at) {
  const kept = new Float64Array(n);
  let count = 0, nan = 0, infinite = 0, min = Infinity, max = -Infinity, minAt = -1, maxAt = -1, sum = 0, lost = 0, logs = 0;
  for (let k = 0; k < n; k++) {
    const v = Number(at(k));
    if (Number.isNaN(v)) { nan++; continue; }
    if (!Number.isFinite(v)) { infinite++; continue; }
    kept[count++] = v;
    if (v < min) { min = v; minAt = k; }
    if (v > max) { max = v; maxAt = k; }
    // (with what each step loses of the smaller of the two, put back at the end)
    const next = sum + v;
    lost += Math.abs(sum) >= Math.abs(v) ? (sum - next) + v : (v - next) + sum;
    sum = next;
    logs += Math.log(v);
  }
  const of = { count: n, nan, infinite, min: NaN, max: NaN, minAt, maxAt, p5: NaN, p25: NaN, p50: NaN, p75: NaN, p95: NaN, mean: NaN, geometric: NaN, deviation: NaN, sum: NaN };
  if (!count) return of;

  const numbers = kept.subarray(0, count);
  Object.assign(of, { min, max, sum: Number.isFinite(sum) ? sum + lost : sum });
  // By the greatest of them, so that no square is past what a number holds, nor lost below it
  const size = Math.max(Math.abs(min), Math.abs(max)) || 1;
  const mean = Number.isFinite(sum) ? of.sum / count / size : numbers.reduce((m, v) => m + v / size / count, 0);
  let squares = 0;
  let drift = 0;
  for (let k = 0; k < count; k++) {
    const from = numbers[k] / size - mean;
    squares += from * from;
    drift += from;
  }
  of.mean = mean * size;
  if (count > 1) of.deviation = size * Math.sqrt(Math.max(0, squares - drift * drift / count) / (count - 1));
  if (min > 0) of.geometric = Math.exp(logs / count);
  let low = 0;
  for (const p of [5, 25, 50, 75, 95]) {
    const place = p / 100 * (count - 1);
    const below = Math.floor(place);
    const value = inOrderAt(numbers, low, count - 1, below);
    low = below;
    const above = place > below ? inOrderAt(numbers, below + 1, count - 1, below + 1) : value;
    of[`p${p}`] = value * (1 - (place - below)) + above * (place - below);
  }
  return of;
}

/**
 * The place in an array of a value by its place in the file, each dimension's
 * from 0: the last goes fastest.
 */
function placeInArray(k, axes) {
  const at = new Array(axes.length);
  for (let d = axes.length - 1; d >= 0; d--) {
    at[d] = k % axes[d].n;
    k = Math.floor(k / axes[d].n);
  }
  return at;
}

/**
 * The fold with the statistics of a table of values.
 *
 * @param {Object} of
 * @param {function(): Object} of.grid - What the table is of, as it is now (valuesGrid)
 * @param {string} of.path
 * @param {string} of.fileKey
 * @param {Object} of.cells - What is chosen in it (chooseCells)
 * @param {function(number, number)} of.goTo - Goes to one of its cells
 * @param {function} of.later - Called when what is shown has come, of a dataset that is read a part at a time
 * @returns {{fold: HTMLElement, again: function(boolean=)}} `again`: something else is shown, or (true) chosen
 */
function buildStatistics({ grid, path, fileKey, cells, goTo, later }) {
  const fold = _el('details', 'rb-values-stats');
  const heading = _el('summary', '', 'Statistics');
  // (by the press, and not by what the browser tells of it afterwards: the next dataset may be there by then)
  heading.addEventListener('click', () => { _statisticsOpen = !fold.open; });
  fold.appendChild(heading);
  const body = _el('div', 'rb-stats-body');
  fold.appendChild(body);
  fold.open = _statisticsOpen;

  /** What they are of: a name, how many, one by its place, and where that is: in words, and how to go there */
  const columnsNow = () => {
    const now = grid();
    const { rows, cols, axes, view, values, tiles } = now;
    const columns = [];
    const cell = (i, j) => ({ text: valuesWhere(now, i, j), go: () => goTo(i, j) });
    const place = (at) => {
      const [i, j] = [at[view.rows], view.cols < 0 ? 0 : at[view.cols]];
      const elsewhere = viewHeld(axes, view).some(d => view.at[d] !== at[d]);
      const text = axes.some(axis => axis.name) ? viewPlaceText(fileKey, axes, { rows: -1, cols: -1, at }) : axes.length > 2 ? `(${at.map(i => i + 1).join(', ')})` : valuesWhere(now, i, j);
      return { text, go: () => { if (elsewhere) lookAt(view, axes, at); goTo(i, j); } };
    };
    if (!now.nested && !tiles) {
      columns.push({ name: 'All', id: 'all', n: values.length, at: k => values[k], place: k => (view ? place(placeInArray(k, axes)) : cell(k, 0)) });
    }
    if (view && now.slices > 1) {
      const id = JSON.stringify([view.rows, view.cols, viewHeld(axes, view).map(d => view.at[d])]);
      const at = (k) => { const place = [...view.at]; place[view.rows] = Math.floor(k / cols); if (view.cols >= 0) place[view.cols] = k % cols; return place; };
      let of = k => now.cell(Math.floor(k / cols), k % cols);
      if (tiles) {
        const read = rows * cols <= RB_MATRIX_MAX ? viewValues({ values: null, axes, from: { fileKey, path } }, view, [1, 1], later) : null;
        of = read ? k => read.samples[k] : null;
      }
      columns.push({ name: viewPlaceText(fileKey, axes, view), id, n: rows * cols, at: of, place: k => place(at(k)) });
    }
    const block = cells.block();
    if (block && cells.several() && (!tiles || tiles.few(block))) {
      const wide = block.right - block.left + 1;
      const within = k => [block.top + Math.floor(k / wide), block.left + k % wide];
      const value = (k) => { const v = now.cell(...within(k)); return typeof v === 'number' || typeof v === 'bigint' ? v : NaN; };
      columns.push({ name: 'Chosen', id: JSON.stringify([view, block]), n: blockSize(block), at: value, place: k => cell(...within(k)) });
    }
    return columns;
  };

  const known = new Map();   // those worked out, by what they are of: the last few
  let turn = 0;
  let table = null;
  const work = async () => {
    const mine = ++turn;
    if (!fold.open) return;
    try {
      const columns = columnsNow();
      const waiting = columns.some(({ at }) => !at);
      if (!columns.length || waiting) {
        body.replaceChildren(_el('p', 'rb-values-note', waiting ? 'Reading…' : 'Choose a column by its name, or some of the values, to see their statistics.'));
        return;
      }
      const long = columns.filter(({ id }) => !known.has(id)).reduce((n, column) => n + column.n, 0) > STATISTICS_LONG;
      if (long) {
        if (!table) body.replaceChildren(_el('p', 'rb-values-note', 'Working them out…'));
        await yieldForPaint();
        if (mine !== turn || !fold.isConnected) return;
      }
      for (const { id, n, at } of columns) if (!known.has(id)) known.set(id, statisticsOf(n, at));
      draw(columns.map(column => ({ ...column, of: known.get(column.id) })));
      while (known.size > 12) known.delete([...known.keys()].find(id => !columns.some(column => column.id === id)));
    } catch (e) {
      table = null;
      body.replaceChildren(_el('p', 'rb-values-note', unreadText('They cannot be worked out', e)));
    }
  };

  const draw = (columns) => {
    const lines = STATISTICS.filter(([what]) => !STATISTICS_IF_ANY.has(what) || columns.some(({ of }) => of[what] > 0));
    table = _el('table', 'rb-stats-table');
    const head = table.createTHead().insertRow();
    for (const name of ['', ...columns.map(({ name }) => name)]) {
      const th = _el('th', '', name);
      th.scope = 'col';
      head.appendChild(name ? th : document.createElement('td'));
    }
    const rows = table.createTBody();
    for (const [what, name] of lines) {
      const row = rows.insertRow();
      const th = _el('th', '', name);
      th.scope = 'row';
      row.appendChild(th);
      for (const { of, place } of columns) {
        const counted = what === 'count' || what === 'nan' || what === 'infinite';
        const td = _el('td', '', counted ? valuesCount(of[what]) : Number.isNaN(of[what]) ? '–' : valuesShort(of[what]));
        const k = { min: of.minAt, max: of.maxAt }[what];
        if (k >= 0) {
          // Where it is: a press goes there, in the table and in the chart
          const { text, go } = place(k);
          const button = _el('button', 'rb-stats-go', text[0].toLowerCase() + text.slice(1));
          button.type = 'button';
          button.addEventListener('click', go);
          td.append(document.createElement('br'), button);
        }
        row.appendChild(td);
      }
    }
    const status = _el('span', 'rb-values-status');
    status.setAttribute('role', 'status');
    const copy = _el('button', 'info-btn-csv', 'Copy');
    copy.type = 'button';
    copy.title = 'Copy the statistics, to paste into a spreadsheet';
    copy.addEventListener('click', async () => {
      const text = [['', ...columns.map(({ name }) => name)], ...lines.map(([what, name]) => [name, ...columns.map(({ of }) => (Number.isNaN(of[what]) ? '' : valuesText(of[what])))])]
        .map(cells => cells.map(cell => String(cell).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n') + '\n';
      status.textContent = await rbCopyText(text) ? 'Copied.' : 'Could not copy.';
    });
    const foot = _el('div', 'rb-stats-foot');
    foot.append(copy, status);
    body.replaceChildren(table, foot);
  };

  fold.addEventListener('toggle', () => { if (fold.open && !table) work(); });
  let soon = 0;
  return {
    fold,
    again: (chosen = false) => {
      clearTimeout(soon);
      if (fold.open) soon = setTimeout(work, chosen ? 120 : 0);
      else table = null;
    },
  };
}

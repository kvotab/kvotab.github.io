/* ==========================================================================
   VALUES AND CONTENTS

   Two parts of the information panel (rb-info.js puts them in it): a
   dataset's values as a table, and what a group holds as a list to go on
   from.

   The table is the dataset as its shape says: a column for a vector, rows
   and columns for a matrix, and of an array of more dimensions the matrix of
   its first two at one place in the others, a slice, counted as the data
   preview counts them (previewSlice). Every value is there to scroll to, and
   only the rows in view are in the page: a million rows cost what forty do.
   Beside the values, where it has them: the time of each row of a series,
   and the names an `index` or `columns` attribute gives the columns.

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
/** Rows a table is drawn for: a browser draws nothing taller than some thirty million pixels. */
const VALUES_ROWS_MAX = 1000000;
/** The most cells Copy puts on the clipboard; more are a file's work (Download CSV). */
const VALUES_COPY_MAX = 500000;
/** The members of a group listed at first; Show all lists the rest. */
const CONTENTS_SHOWN = 200;
/** The most members a group's kinds are counted for: each is a question to the file. */
const CONTENTS_COUNTED = 2000;

/**
 * A dataset's values as a grid: how many rows, columns and slices, a cell
 * at a place, the columns' names, and the time of each row where there is one.
 *
 * The dimensions that count are those longer than one, as for the data
 * preview (numericPreviewValues): 1000×1 is a column of 1000. A compound
 * dataset, which comes as a row of members for each element, is a table of
 * its members.
 *
 * @param {Object} node - The dataset
 * @param {*} data - Its values (datasetValues): flat, in the file's order
 * @param {Object} [file] - Its file, for the time of a series
 * @returns {{rows: number, cols: number, slices: number, total: number, shape: number[],
 *   cell: function(number, number, number): *, headings: string[], named: boolean,
 *   time: ({values: Array, label: string}|null), values: ArrayLike, nested: boolean}}
 */
function valuesGrid(node, data, file) {
  const names = enumNames(node.metadata);
  let values = (data && typeof data === 'object' && data.length !== undefined) ? data : [data];
  // An enumeration's numbers by the names it gives them: TRUE and FALSE, say
  if (names) values = Array.from(values, v => names.get(Number(v)) ?? v);
  const dims = Array.isArray(node.shape) ? node.shape.map(Number) : [];
  const long = dims.filter(d => d > 1);
  const total = values.length;
  const nested = total > 0 && Array.isArray(values[0]);

  let rows = total, cols = 1, slices = 1;
  let cell = (i) => values[i];
  if (nested) {
    cols = values.reduce((n, r) => Math.max(n, Array.isArray(r) ? r.length : 1), 1);
    cell = (i, j) => (Array.isArray(values[i]) ? values[i][j] : (j === 0 ? values[i] : undefined));
  } else if (long.length >= 2 && long.reduce((n, d) => n * d, 1) === total) {
    rows = long[0];
    cols = long[1];
    slices = long.slice(2).reduce((n, d) => n * d, 1);
    // The last dimension is the fastest: a slice is one place in each block
    // of the others' values.
    cell = (i, j, s) => values[(i * cols + j) * slices + (s || 0)];
  }

  // The columns' names: the members of a compound, else what `index` or
  // `columns` names, where there is a name for each column.
  let headings = null;
  if (nested) {
    // (a compound's dtype is its members, [name, type] each)
    if (Array.isArray(node.dtype) && node.dtype.length === cols && node.dtype.every(m => Array.isArray(m) && typeof m[0] === 'string')) {
      headings = node.dtype.map(m => m[0]);
    }
  }
  if (!headings) {
    const index = indexHeaderRow(node);
    if (index && index.length === cols) headings = Array.from(index, valuesText);
  }
  if (!headings && cols > 1) {
    const named = parseColumnsAttribute(getAttrOrGroup(node, 'columns'));
    if (named.length === cols) headings = named;
  }
  const named = !!headings;
  if (!headings) headings = cols === 1 ? ['Value'] : Array.from({ length: cols }, (_, j) => String(j + 1));

  // The time of each row, for a series with a time point for each
  let time = null;
  try {
    if (file && !nested && rows > 1 && isTimeDependent(node) && !checkTimeProbabilistic(file, node.path)) {
      const points = getTimeData(file, node.path);
      if (points && points.length === rows) {
        const unit = getTimeUnit(file, node.path);
        time = { values: points, label: unit ? `Time (${valuesText(unit)})` : 'Time' };
      }
    }
  } catch (e) { ignoreFailure('valuesGrid:time', e); }

  return { rows, cols, slices, total, shape: long.length ? long : dims, cell, headings, named, time, values, nested };
}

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

/** The one value of a dataset of one, in words where it is an enumeration's (enumNames). */
function singleValueText(node, value) {
  const names = enumNames(node.metadata);
  return valuesText((names && names.get(Number(value))) ?? value);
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
 * valuesText has it. The cell chosen is shown with every digit.
 *
 * @param {*} value
 * @returns {string}
 */
function valuesShort(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return valuesText(value);
  if (Number.isInteger(value) && Math.abs(value) < 1e15) return String(value);
  return String(Number(value.toPrecision(6)));
}

/**
 * What a dataset's numbers come to: how many there are, the least, the
 * greatest and the mean of those that are numbers, and how many are not
 * (NaN, or infinite). Null for values that are not numbers: text, a compound.
 *
 * @param {ArrayLike} values
 * @returns {{count: number, finite: number, min: number, max: number, mean: number}|null}
 */
function valuesSummary(values) {
  const n = values.length;
  if (!n) return null;
  let finite = 0, min = Infinity, max = -Infinity, sum = 0;
  for (let i = 0; i < n; i++) {
    let v = values[i];
    if (typeof v === 'bigint') v = Number(v);
    else if (typeof v !== 'number') return null;
    if (!Number.isFinite(v)) continue;
    finite++;
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  if (!finite) return { count: n, finite: 0, min: NaN, max: NaN, mean: NaN };
  // A sum past what a number holds gives no mean; the mean of the halves does.
  let mean = sum / finite;
  if (!Number.isFinite(mean)) {
    mean = 0;
    for (let i = 0; i < n; i++) {
      const v = Number(values[i]);
      if (Number.isFinite(v)) mean += v / finite;
    }
  }
  return { count: n, finite, min, max, mean };
}

/** A count with its thousands apart, as text: 1,000,000. */
function valuesCount(n) {
  return Number(n).toLocaleString('en-US');
}

/**
 * The lines of a table copied: the columns' names, then a line for each row,
 * the cells a tab apart, with every digit; the time first where the table
 * has it. Tabs and line breaks in a text would break the table for whatever
 * it is pasted into, and go as spaces.
 *
 * @param {Object} grid - From valuesGrid
 * @param {number} slice - Which slice, from 0
 * @returns {string}
 */
function valuesAsText(grid, slice) {
  const plain = (v) => valuesText(v).replace(/[\t\r\n]+/g, ' ');
  const lines = [];
  const head = grid.headings.map(plain);
  lines.push((grid.time ? [plain(grid.time.label)].concat(head) : head).join('\t'));
  for (let i = 0; i < grid.rows; i++) {
    const row = grid.time ? [plain(grid.time.values[i])] : [];
    for (let j = 0; j < grid.cols; j++) row.push(plain(grid.cell(i, j, slice)));
    lines.push(row.join('\t'));
  }
  return lines.join('\n') + '\n';
}

/**
 * The part of the information panel with a dataset's values: what it holds
 * in a line, the table, and under it the cell chosen with every digit and
 * the columns' steps. Copy takes the table as it stands, for a spreadsheet;
 * Download CSV the whole dataset as a file (downloadDatasetAsCSV).
 *
 * @param {Object} node - The dataset
 * @param {*} data - Its values (datasetValues)
 * @param {string} path
 * @param {string} fileKey
 * @returns {HTMLElement}
 */
function buildValuesSection(node, data, path, fileKey) {
  const grid = valuesGrid(node, data, loadedFiles[fileKey]);
  const state = { slice: 0, firstCol: 0, chosen: null, drawn: null };
  const shownRows = Math.min(grid.rows, VALUES_ROWS_MAX);

  const section = document.createElement('div');
  section.className = 'info-section rb-values';

  // The heading: what the table is of, and what can be done with it
  const label = document.createElement('div');
  label.className = 'info-label rb-values-label';
  const name = document.createElement('span');
  name.className = 'rb-values-name';
  name.textContent = `Values (${grid.shape.length ? grid.shape.map(valuesCount).join(' × ') : valuesCount(grid.total)})`;
  label.appendChild(name);
  const tools = document.createElement('span');
  tools.className = 'rb-values-tools';
  label.appendChild(tools);

  let sliceInput = null;
  if (grid.slices > 1) {
    const wrap = document.createElement('label');
    wrap.className = 'rb-values-slice';
    wrap.appendChild(document.createTextNode('Slice '));
    sliceInput = document.createElement('input');
    sliceInput.type = 'number';
    sliceInput.min = '1';
    sliceInput.max = String(grid.slices);
    sliceInput.value = '1';
    sliceInput.setAttribute('aria-label', 'Slice');
    wrap.appendChild(sliceInput);
    wrap.appendChild(document.createTextNode(` of ${valuesCount(grid.slices)}`));
    tools.appendChild(wrap);
  }
  const status = document.createElement('span');
  status.className = 'rb-values-status';
  status.setAttribute('role', 'status');
  tools.appendChild(status);
  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'info-btn-csv rb-values-copy';
  copyBtn.textContent = 'Copy';
  tools.appendChild(copyBtn);
  const csvBtn = document.createElement('button');
  csvBtn.type = 'button';
  csvBtn.className = 'info-btn-csv';
  csvBtn.title = 'Download full dataset as CSV';
  csvBtn.textContent = '⬇ Download CSV';
  csvBtn.addEventListener('click', () => downloadDatasetAsCSV(node, Array.isArray(data) ? data : Array.from(grid.values), path, fileKey));
  tools.appendChild(csvBtn);
  section.appendChild(label);

  // What the values come to
  const summary = grid.nested ? null : valuesSummary(grid.values);
  if (summary) {
    const line = document.createElement('div');
    line.className = 'rb-values-summary';
    // A number and the word for what it is, the word the fainter of the two
    const part = (number, word, wordFirst = false) => {
      const span = document.createElement('span');
      const term = document.createElement('span');
      term.className = 'rb-values-term';
      term.textContent = word;
      if (wordFirst) span.append(term, document.createTextNode(' ' + number));
      else span.append(document.createTextNode(number + ' '), term);
      line.appendChild(span);
    };
    part(valuesCount(summary.count), summary.count === 1 ? 'value' : 'values');
    if (summary.finite) {
      part(valuesShort(summary.min), 'min', true);
      part(valuesShort(summary.max), 'max', true);
      part(valuesShort(summary.mean), 'mean', true);
    }
    if (summary.finite < summary.count) {
      part(valuesCount(summary.count - summary.finite), 'not a number (NaN or infinite)');
    }
    section.appendChild(line);
  } else if (!grid.nested && enumNames(node.metadata)) {
    // An enumeration: how many of each name
    const line = document.createElement('div');
    line.className = 'rb-values-summary';
    for (const [text, n] of valuesTally(grid.values) || []) {
      const span = document.createElement('span');
      const term = document.createElement('span');
      term.className = 'rb-values-term';
      term.textContent = text;
      span.append(document.createTextNode(`${valuesCount(n)} `), term);
      line.appendChild(span);
    }
    if (line.firstChild) section.appendChild(line);
  }

  // The table, in a box that scrolls both ways
  const box = document.createElement('div');
  box.className = 'info-content rb-values-box';
  box.tabIndex = 0;
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', `The values of ${path.split('/').pop() || path}`);
  const table = document.createElement('table');
  table.className = 'rb-values-table';
  const thead = document.createElement('thead');
  const tbody = document.createElement('tbody');
  table.append(thead, tbody);
  box.appendChild(table);
  section.appendChild(box);

  // Under it: the cell chosen, and the columns' steps
  const foot = document.createElement('div');
  foot.className = 'rb-values-foot';
  const chosenLine = document.createElement('span');
  chosenLine.className = 'rb-values-chosen';
  chosenLine.setAttribute('aria-live', 'polite');
  foot.appendChild(chosenLine);
  let colsLine = null, colsBack = null, colsOn = null;
  if (grid.cols > VALUES_COLUMNS_SHOWN) {
    const pager = document.createElement('span');
    pager.className = 'rb-values-pager';
    colsLine = document.createElement('span');
    const step = (text, title) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rb-values-step';
      b.textContent = text;
      b.setAttribute('aria-label', title);
      return b;
    };
    colsBack = step('‹', 'The columns before');
    colsOn = step('›', 'The columns after');
    pager.append(colsLine, colsBack, colsOn);
    foot.appendChild(pager);
  }
  section.appendChild(foot);
  if (grid.rows > shownRows) {
    const note = document.createElement('div');
    note.className = 'rb-values-note';
    note.textContent = `The first ${valuesCount(shownRows)} of ${valuesCount(grid.rows)} rows; Download CSV and Download Excel have them all.`;
    section.appendChild(note);
  }

  const lastCol = () => Math.min(grid.cols, state.firstCol + VALUES_COLUMNS_SHOWN);

  const drawHead = () => {
    const tr = document.createElement('tr');
    const corner = document.createElement('th');
    corner.className = 'rb-values-corner';
    corner.scope = 'col';
    corner.textContent = '#';
    tr.appendChild(corner);
    if (grid.time) {
      const th = document.createElement('th');
      th.className = 'rb-values-time';
      th.scope = 'col';
      th.textContent = grid.time.label;
      tr.appendChild(th);
    }
    for (let j = state.firstCol; j < lastCol(); j++) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = grid.headings[j];
      tr.appendChild(th);
    }
    thead.replaceChildren(tr);
    if (colsLine) {
      colsLine.textContent = `Columns ${valuesCount(state.firstCol + 1)}–${valuesCount(lastCol())} of ${valuesCount(grid.cols)}`;
      colsBack.disabled = state.firstCol === 0;
      colsOn.disabled = lastCol() >= grid.cols;
    }
  };

  // The rows in view, and a few either side; the rest are two rows of nothing, as high as they would be
  const drawRows = (force) => {
    const inView = Math.ceil(VALUES_BOX_HEIGHT / VALUES_ROW_HEIGHT);
    const first = Math.max(0, Math.min(shownRows, Math.floor(box.scrollTop / VALUES_ROW_HEIGHT) - VALUES_ROWS_BEYOND));
    const last = Math.min(shownRows, first + inView + 2 * VALUES_ROWS_BEYOND);
    if (!force && state.drawn && state.drawn[0] === first && state.drawn[1] === last) return;
    state.drawn = [first, last];
    const span = 1 + (grid.time ? 1 : 0) + (lastCol() - state.firstCol);
    const pad = (count) => {
      const tr = document.createElement('tr');
      tr.className = 'rb-values-pad';
      tr.setAttribute('aria-hidden', 'true');
      const td = document.createElement('td');
      td.colSpan = span;
      td.style.height = `${count * VALUES_ROW_HEIGHT}px`;
      tr.appendChild(td);
      return tr;
    };
    const rows = [];
    if (first > 0) rows.push(pad(first));
    for (let i = first; i < last; i++) {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.scope = 'row';
      th.textContent = String(i + 1);
      tr.appendChild(th);
      if (grid.time) {
        const td = document.createElement('td');
        td.className = 'rb-values-time';
        td.textContent = valuesShort(grid.time.values[i]);
        tr.appendChild(td);
      }
      for (let j = state.firstCol; j < lastCol(); j++) {
        const value = grid.cell(i, j, state.slice);
        const td = document.createElement('td');
        td.dataset.row = String(i);
        td.dataset.col = String(j);
        if (typeof value !== 'number' && typeof value !== 'bigint') td.className = 'rb-values-text';
        if (state.chosen && state.chosen[0] === i && state.chosen[1] === j) td.classList.add('chosen');
        td.textContent = valuesShort(value);
        tr.appendChild(td);
      }
      rows.push(tr);
    }
    if (last < shownRows) rows.push(pad(shownRows - last));
    tbody.replaceChildren(...rows);
  };

  const showChosen = () => {
    if (!state.chosen) { chosenLine.textContent = 'Click a value to see it with every digit.'; return; }
    const [i, j] = state.chosen;
    const where = grid.cols > 1 ? `Row ${valuesCount(i + 1)}, column ${grid.headings[j]}` : `Row ${valuesCount(i + 1)}`;
    const at = grid.time ? ` (${grid.time.label} ${valuesText(grid.time.values[i])})` : '';
    chosenLine.textContent = `${where}${at}: ${valuesText(grid.cell(i, j, state.slice))}`;
  };

  let frame = 0;
  box.addEventListener('scroll', () => {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; drawRows(false); });
  }, { passive: true });
  tbody.addEventListener('click', (e) => {
    const td = e.target.closest('td[data-row]');
    if (!td) return;
    state.chosen = [Number(td.dataset.row), Number(td.dataset.col)];
    tbody.querySelectorAll('td.chosen').forEach(el => el.classList.remove('chosen'));
    td.classList.add('chosen');
    showChosen();
  });
  if (sliceInput) {
    // Read as it is typed, and never written back while it is typed in
    sliceInput.addEventListener('input', () => {
      const n = Math.round(Number(sliceInput.value));
      if (!Number.isFinite(n) || n < 1 || n > grid.slices) return;
      state.slice = n - 1;
      drawRows(true);
      showChosen();
    });
  }
  if (colsBack) {
    const stepTo = (first) => {
      state.firstCol = Math.max(0, Math.min(grid.cols - 1, first));
      drawHead();
      drawRows(true);
      box.scrollLeft = 0;
    };
    colsBack.addEventListener('click', () => stepTo(state.firstCol - VALUES_COLUMNS_SHOWN));
    colsOn.addEventListener('click', () => stepTo(state.firstCol + VALUES_COLUMNS_SHOWN));
  }
  copyBtn.addEventListener('click', async () => {
    const cells = grid.rows * (grid.cols + (grid.time ? 1 : 0));
    if (cells > VALUES_COPY_MAX) {
      status.textContent = `Too many to copy (${valuesCount(cells)} values): download them as CSV.`;
      return;
    }
    const ok = await rbCopyText(valuesAsText(grid, state.slice));
    status.textContent = ok ? 'Copied.' : 'Could not copy: download the values as CSV.';
  });

  drawHead();
  drawRows(true);
  showChosen();
  return section;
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
      : type === 'Damaged' ? 'cannot be read' : '';
    return { key, kind, what, to: type === 'Group' || type === 'Dataset' };
  };
  // How many of each kind, where asking each is little work; a group of
  // thousands says how many items it has, and each line its kind as it is drawn.
  const known = new Map();
  const member = (key) => {
    if (!known.has(key)) known.set(key, describe(key));
    return known.get(key);
  };
  const counted = (n, one, many) => `${valuesCount(n)} ${n === 1 ? one : many}`;
  const counts = [];
  if (keys.length && keys.length <= CONTENTS_COUNTED) {
    const all = keys.map(member);
    const groups = all.filter(m => m.kind === 'Group').length;
    const datasets = all.filter(m => m.kind === 'Dataset').length;
    const damaged = all.filter(m => m.kind === 'Damaged').length;
    const others = all.length - groups - datasets - damaged;
    if (groups) counts.push(counted(groups, 'group', 'groups'));
    if (datasets) counts.push(counted(datasets, 'dataset', 'datasets'));
    if (others) counts.push(counted(others, 'link', 'links'));
    if (damaged) counts.push(`${valuesCount(damaged)} damaged`);
  } else if (keys.length) {
    counts.push(counted(keys.length, 'item', 'items'));
  }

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
  table.appendChild(head);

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
  for (const key of keys.slice(0, CONTENTS_SHOWN)) table.appendChild(line(key));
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
      table.appendChild(rest);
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

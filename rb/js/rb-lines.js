/* ==========================================================================
   THE CHART'S LINES AS A TABLE

   Under a time chart, once Table by its controls is pressed: for each line
   its peak and when that is, its value at a time typed or clicked in the
   chart, how much of the total that is, its integral over time, and how near
   its peak is to the reference lines on its axis (rb-reflines.js). They are
   of the times in view, so that a chart zoomed to 1,000 to 10,000 years has
   the peaks between them. The numbers are the chart's own, in the units its
   axes show; a copy has every digit.

   The table follows the chart, whatever draws it again (renderChart), zooms
   it or hides a line of it. Whether it is open is kept for the next visit.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

const LINES_OPEN_KEY = 'rb.linesTable';

let _linesOpen = (() => {
  try { return localStorage.getItem(LINES_OPEN_KEY) === '1'; } catch (e) { return false; }
})();
/** The column the lines are ordered by, and whether the greatest is first. */
let _linesOrder = { by: 'peak', down: true };
/** What the table shows: its columns and rows, from linesTable. */
let _linesTable = null;
/** What the time asked for is in: the unit in the file, and the power of ten its axis has beside it (keepAskedTime). */
let _linesTimeIn = null;
let _linesRefresh = null;

/**
 * @typedef {Object} ChartLine
 * @property {string} name
 * @property {number} index - Its place among the chart's traces
 * @property {number[]} x - Its times and values, as the axes show them
 * @property {number[]} y
 * @property {string} unit - Its values', with the axis's prefix
 * @property {string} [path] - The dataset it is of, where it is of one
 * @property {string} [fileKey]
 * @property {boolean} isTotal - Whether it is a group's total
 * @property {string} of - Which total is its own: a file's, in a group
 * @property {string} axis - The y axis it is drawn against: 'yaxis', 'yaxis2' ...
 */

/** The lines the chart shows its reader: not their bands, nor one realisation dotted over a mean. @returns {ChartLine[]} */
function chartLines(plotDiv) {
  const e = chartExponents().y;
  const lines = [];
  for (const full of plotDiv._fullData || []) {
    const t = plotDiv.data[full.index];
    if (!t || full.visible !== true || t._isCIBand || t._isSDOMBand || t._isIterTrace || !t.x || !t.y || !t.x.length) continue;
    lines.push({
      name: String(t._exportName || t._baseName || t.name), index: full.index, x: t.x, y: t.y,
      unit: unitWithPrefix(t._unit, e), path: t._path, fileKey: t._fileKey,
      isTotal: /^(__)?total(__)?$/i.test(t._datasetKey || ''),
      of: `${t._fileKey} ${t._groupIndex || 0} ${t.yaxis || 'y'}`,
      axis: `yaxis${(t.yaxis || 'y').slice(1)}`
    });
  }
  return lines;
}

/**
 * What a line comes to between two times: its greatest value and when it is,
 * its integral, and its value at a time, each on the straight lines between
 * its points. A point without a number leaves a gap.
 *
 * @param {ChartLine} line
 * @param {number[]} view - From and to
 * @param {number|null} at
 * @returns {{peak: number|null, peakAt: number|null, integral: number|null, value: number|null}}
 */
function lineFacts({ x, y }, [from, to], at) {
  const facts = { peak: null, peakAt: null, integral: null, value: null };
  const see = (t, v) => {
    if (facts.peak === null || v > facts.peak) { facts.peak = v; facts.peakAt = t; }
  };
  let was = null;
  for (let i = 0; i < x.length; i++) {
    const t = Number(x[i]);
    const v = y[i] === null || y[i] === undefined ? NaN : Number(y[i]);
    if (!Number.isFinite(t) || !Number.isFinite(v)) { was = null; continue; }
    if (t === at && facts.value === null) facts.value = v;
    if (!was) {
      if (t >= from && t <= to) see(t, v);
    } else {
      const on = (s) => (s === t || t === was.t ? v : was.v + (v - was.v) * ((s - was.t) / (t - was.t)));
      const a = Math.max(was.t, from), b = Math.min(t, to);
      if (a <= b) {
        const va = on(a), vb = on(b);
        see(a, va);
        see(b, vb);
        facts.integral = (facts.integral || 0) + (va + vb) / 2 * (b - a);
      }
      if (at !== null && at > was.t && at < t) facts.value = on(at);
    }
    was = { t, v };
  }
  return facts;
}

/**
 * The unit of a value's integral over time: Bq/year over years is Bq, and
 * Sv over years Sv·years. Over times whose unit the file does not say it is
 * not the value's own: Bq/year·time.
 */
function integralUnit(unit, timeUnit) {
  const word = (u) => {
    const s = String(u).trim().toLowerCase();
    const long = { y: 'year', yr: 'year', a: 'year', d: 'day', h: 'hour', s: 'second', sec: 'second' };
    return long[s] || long[s.replace(/s$/, '')] || s.replace(/s$/, '');
  };
  if (!unit) return timeUnit || '';
  if (!timeUnit) return `${unit}·time`;
  const per = /^(.*\S)\s*\/\s*([^/\s]+)$/.exec(unit);
  return per && word(per[2]) === word(timeUnit) ? per[1] : `${unit}·${timeUnit}`;
}

/**
 * The chart's lines worked out: the columns, and a row for each line in the
 * order chosen. Null while there is no time chart on the page.
 *
 * @param {HTMLElement} plotDiv
 * @param {number|null} asked - The time asked for; null for that of the highest peak, the total's where there is one
 */
function linesTable(plotDiv, asked) {
  if (!_timeChartOnScreen() || !plotDiv.data) return null;
  const lines = chartLines(plotDiv);
  if (!lines.length) return null;

  const { titles, exp } = currentChartData.axisUnits;
  const time = titles[Object.keys(titles).find(key => key.startsWith('x'))] || { units: [] };
  const timeUnit = unitsWithPrefix(time.units, exp.x);
  const axis = plotDiv._fullLayout.xaxis;
  const ends = axis.range.map(v => (axis.type === 'log' ? Math.pow(10, v) : Number(v))).sort((a, b) => a - b);
  // All of them in view is all there are: a time of 0 too, which a log axis has no place for
  const all = lines.every(({ x }) => x.every(t => (t >= ends[0] && t <= ends[1]) || (axis.type === 'log' && t <= 0)));
  const view = all ? [-Infinity, Infinity] : ends;

  const peaks = lines.map(line => lineFacts(line, view, null));
  const highest = (among) => among.reduce((best, i) => (peaks[i].peak !== null && (best === null || peaks[i].peak > peaks[best].peak) ? i : best), null);
  const every = lines.map((_, i) => i);
  const top = highest(every.filter(i => lines[i].isTotal)) ?? highest(every);
  const at = asked ?? (top === null ? null : peaks[top].peakAt);

  // (the integral is over the file's times, whatever prefix the axis has)
  const scale = Math.pow(10, exp.x);
  const rows = lines.map((line, i) => {
    const facts = lineFacts(line, view, at);
    return { ...line, ...facts, integral: facts.integral === null ? null : facts.integral * scale };
  });
  const totals = new Map(rows.filter(row => row.isTotal).map(row => [row.of, row.value]));
  for (const row of rows) {
    const total = totals.get(row.of);
    row.share = total > 0 && row.value !== null ? 100 * row.value / total : null;
  }
  const limits = new Map();   // the reference lines, each by the name of its column
  for (const { line, key, value } of referencesOnChart()) {
    if (line.axis !== 'y' || !(value > 0)) continue;
    limits.set(line.id, referenceName(line));
    for (const row of rows) if (row.axis === key && row.peak !== null) row[line.id] = 100 * row.peak / value;
  }

  const units = [...new Set(rows.map(row => row.unit))];
  const one = units.length === 1 ? units[0] : null;
  const after = (word, unit) => (unit ? `${word} (${unit})` : word);
  const fileTime = unitsWithPrefix(time.units, 0);
  const mixed = time.units.length > 1;   // (each line's name then says what its own times are in)
  const columns = [
    { key: 'name', head: 'Line' },
    ...(one === null ? [{ key: 'unit', head: 'Unit' }] : []),
    { key: 'peak', head: after('Peak', one), title: 'The greatest value of the times in view' },
    { key: 'peakAt', head: after('Time of peak', timeUnit) },
    ...[...limits].map(([key, name]) => ({ key, head: `Peak, % of ${name}`, percent: true, title: `The greatest value of the times in view, against the reference line ${name}` })),
    { key: 'value', head: after(`At ${at === null ? '–' : valuesShort(at)}${timeUnit ? ` ${timeUnit}` : ''}`, one),
      title: 'The value at that time, on the straight line between the time points beside it' },
    ...(totals.size ? [{ key: 'share', head: '% of Total', percent: true, title: 'How much of the total the line is at that time' }] : []),
    { key: 'integral', head: after('Integral', one === null || mixed ? '' : integralUnit(one, fileTime)),
      title: `The values summed over the times in view, by the straight lines between the time points${mixed ? ', each line\'s over its own unit of time' : fileTime ? `, the time in ${fileTime}` : ''}` }
  ];
  return { columns, rows: orderLines(rows), at, all, view, timeUnit, asked: asked !== null, topIsTotal: top !== null && lines[top].isTotal };
}

/** The rows in the order chosen, those with nothing to go by last. */
function orderLines(rows) {
  const { by, down } = _linesOrder;
  const way = down ? -1 : 1;
  return rows.slice().sort((a, b) => {
    const [p, q] = [a[by], b[by]];
    if (typeof p === 'string') return way * p.localeCompare(q, 'en', { numeric: true });
    if (p === null || p === undefined || q === null || q === undefined) return (p ?? null) === (q ?? null) ? 0 : (p ?? null) === null ? 1 : -1;
    return way * (p - q);
  });
}

/**
 * The time asked for stays the time it is where the axis has come to show it
 * otherwise, with a prefix or in another chart: 1000 years are 1 kyear, and
 * not 1000. In a unit that says something else, days for years, it is let go.
 *
 * @param {HTMLInputElement} field
 */
function keepAskedTime(field) {
  const { titles, exp } = currentChartData.axisUnits;
  const time = titles[Object.keys(titles).find(key => key.startsWith('x'))];
  const was = _linesTimeIn;
  const now = _linesTimeIn = { unit: unitsWithPrefix(time ? time.units : [], 0), e: exp.x };
  const asked = typedNumber(field.value);
  if (!was || !Number.isFinite(asked)) return;
  // (of a file without a unit there is no more to say than its number)
  const shift = was.unit && now.unit ? unitShift(was.unit, now.unit) : 0;
  if (shift === null) field.value = '';
  else if (shift + was.e !== now.e) field.value = numberToType(shiftDecimal(asked, shift + was.e - now.e));
}

/** The table as lines of text, every digit there: with tabs between for the clipboard, or as a CSV file has it. */
function linesAsText({ columns, rows }, between, asCell) {
  const line = (cells) => cells.map(asCell).join(between);
  return [line(columns.map(c => c.head)), ...rows.map(row => line(columns.map(c => row[c.key] ?? '')))].join('\n') + '\n';
}

/* ── on the page ────────────────────────────────────────────────────────── */

/** Table, by the chart's controls: open the table under the chart, or close it. */
function toggleLinesTable() {
  _linesOpen = !_linesOpen;
  try {
    if (_linesOpen) localStorage.setItem(LINES_OPEN_KEY, '1');
    else localStorage.removeItem(LINES_OPEN_KEY);
  } catch (e) { ignoreFailure('toggleLinesTable', e); }
  refreshLinesTable();
}

/** The table's box with what does not change in it, made when it is first opened. */
function linesBox() {
  const box = document.getElementById('chartLines');
  if (!box || box.firstChild) return box;

  const label = _el('div', 'info-label rb-values-label');
  const tools = _el('span', 'rb-values-tools');
  const at = _el('label', 'rb-lines-at', 'Value at ');
  const time = _el('input');
  Object.assign(time, { type: 'text', id: 'linesTime', inputMode: 'decimal', autocomplete: 'off', spellcheck: false });
  time.title = 'A time to read the lines at: typed, or clicked in the chart. Empty, it is the time of the highest peak.';
  time.addEventListener('input', () => refreshLinesTable());
  at.append(time, _el('span', 'rb-lines-unit'));
  const status = _el('span', 'rb-values-status');
  status.setAttribute('role', 'status');
  const button = (text, title, action) => {
    const b = _el('button', 'info-btn-csv', text);
    b.type = 'button';
    b.title = title;
    b.addEventListener('click', action);
    return b;
  };
  let said = 0;
  tools.append(at, status,
    button('Copy', 'Copy the table, to paste into a spreadsheet', async () => {
      const done = await rbCopyText(linesAsText(_linesTable, '\t', cell => valuesText(cell).replace(/[\t\r\n]+/g, ' ')));
      status.textContent = done ? 'Copied' : 'Not copied';
      clearTimeout(said);
      said = setTimeout(() => { status.textContent = ''; }, 2500);
    }),
    button('CSV', 'Save the table as a CSV file', () => {
      saveFileAs(new Blob([linesAsText(_linesTable, ',', escapeCSV)], { type: 'text/csv' }), chartFileName('_lines.csv'));
    }));
  tools.lastChild.prepend(pageIcon('download'));
  label.append(_el('span', 'rb-lines-name'), tools);

  const scroll = _el('div', 'rb-values-box');
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', 'The chart\'s lines');
  const table = _el('table', 'rb-values-table rb-lines-table');
  table.append(_el('thead'), _el('tbody'));
  scroll.append(table);
  box.append(label, scroll, _el('div', 'rb-values-note'));

  table.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button || !_linesTable) return;
    const by = button.dataset.by;
    if (by) {
      // The same column again is the other way about; a name begins with the first, a number with the greatest
      _linesOrder = { by, down: _linesOrder.by === by ? !_linesOrder.down : !['name', 'unit'].includes(by) };
      refreshLinesTable();
      box.querySelector(`button[data-by="${by}"]`)?.focus();
      return;
    }
    const line = _linesTable.rows.find(row => row.index === Number(button.closest('tr').dataset.line));
    if (line) goToTreeItem(line.path, line.fileKey);
  });
  const lit = (event) => {
    const row = event.target instanceof Element && event.target.closest('tbody tr');
    lightLine(event.type === 'mouseleave' || !row ? null : Number(row.dataset.line));
  };
  table.addEventListener('mouseover', lit);
  table.addEventListener('mouseleave', lit);
  return box;
}

/** Show one of the chart's lines among the others, which are dimmed; null shows them all. */
function lightLine(index) {
  const plotDiv = document.getElementById('plotlyChart');
  for (const full of plotDiv._fullData || []) {
    const drawn = plotDiv.querySelectorAll(`.trace${CSS.escape(full.uid)}`);
    for (const el of drawn) el.style.opacity = index === null || full.index === index ? '' : '0.15';
  }
}

/** Mark the row of a line the pointer is on in the chart; null marks none. */
function lightRow(index) {
  for (const row of document.querySelectorAll('#chartLines tbody tr')) row.classList.toggle('lit', Number(row.dataset.line) === index);
}

/** Bring the table up to date with the chart, or take it away. */
function refreshLinesTable() {
  clearTimeout(_linesRefresh);
  _linesRefresh = null;
  const button = document.getElementById('linesTableBtn');
  if (button) button.setAttribute('aria-pressed', String(_linesOpen));
  const box = _linesOpen ? linesBox() : document.getElementById('chartLines');
  if (!box) return;
  const typed = document.getElementById('linesTime');
  if (typed && _linesOpen && _timeChartOnScreen()) keepAskedTime(typed);
  const text = typed ? typed.value.trim() : '';
  const asked = text === '' ? null : typedNumber(text);
  _linesTable = _linesOpen ? linesTable(document.getElementById('plotlyChart'), Number.isFinite(asked) ? asked : null) : null;
  box.hidden = !_linesTable;
  if (!_linesTable) return;

  const { columns, rows, at, all, view, timeUnit, topIsTotal } = _linesTable;
  typed.classList.toggle('wrong', text !== '' && !Number.isFinite(asked));
  typed.placeholder = at === null ? '' : valuesShort(at);
  box.querySelector('.rb-lines-unit').textContent = timeUnit ? ` ${timeUnit}` : '';
  box.querySelector('.rb-lines-name').textContent = `${rows.length === 1 ? 'Line' : 'Lines'} (${valuesCount(rows.length)})`;

  // The heads and the names are made anew, and the one with the keyboard keeps it
  const held = box.contains(document.activeElement) ? document.activeElement : null;
  const row = held && held.closest('tbody tr');
  const keyboard = row ? `tr[data-line="${row.dataset.line}"] button` : held && held.dataset.by ? `button[data-by="${held.dataset.by}"]` : null;

  const head = _el('tr');
  for (const { key, head: words, title } of columns) {
    const th = _el('th');
    th.scope = 'col';
    if (_linesOrder.by === key) th.setAttribute('aria-sort', _linesOrder.down ? 'descending' : 'ascending');
    const sort = _el('button', 'rb-lines-sort', words);
    sort.type = 'button';
    sort.dataset.by = key;
    sort.title = `${title ? `${title}. ` : ''}Click to order the lines by it`;
    th.append(sort);
    head.append(th);
  }
  box.querySelector('thead').replaceChildren(head);

  const plotDiv = document.getElementById('plotlyChart');
  box.querySelector('tbody').replaceChildren(...rows.map((row) => {
    const tr = _el('tr');
    tr.dataset.line = String(row.index);
    for (const { key, percent } of columns) {
      const cell = _el(key === 'name' ? 'th' : 'td');
      if (key === 'name') {
        cell.scope = 'row';
        // (as it is drawn: a line that was given no colour has one of Plotly's)
        const { color, dash, width } = ((plotDiv._fullData || [])[row.index] || plotDiv.data[row.index]).line || {};
        const swatch = _el('span', 'rb-lines-swatch');
        swatch.style.borderTop = `${Math.max(1.5, width || 2)}px ${{ solid: 'solid', dot: 'dotted' }[dash || 'solid'] || 'dashed'} ${color || 'currentColor'}`;
        cell.append(swatch);
        if (row.path) {
          const go = _el('button', 'rb-contents-go', row.name);
          go.type = 'button';
          go.title = `Go to ${row.path}`;
          cell.append(go);
        } else cell.append(row.name);
      } else {
        const value = row[key];
        cell.textContent = value === null || value === undefined ? '–'
          : valuesShort(percent ? Number(value.toPrecision(3)) : value);
        if (typeof value === 'number') cell.title = String(value);
      }
      tr.append(cell);
    }
    return tr;
  }));
  if (keyboard) box.querySelector(keyboard)?.focus({ preventScroll: true });

  const end = (t) => valuesShort(Number(t.toPrecision(3)));
  const note = box.querySelector('.rb-values-note');
  note.textContent = all ? 'Over all times.' : `Over the times in view, ${end(view[0])} to ${end(view[1])}${timeUnit ? ` ${timeUnit}` : ''}.`;
  if (!_linesTable.asked && at !== null) {
    note.append(` The values are at the ${topIsTotal ? 'Total’s peak' : 'highest peak'}`, _el('span', 'rb-screen-only', ': type a time, or click in the chart, for another'), '.');
  }
}

/** The same once what is under way is done: a zoom also restyles the legend's lines. */
function refreshLinesSoon() {
  if (_linesRefresh === null) _linesRefresh = setTimeout(refreshLinesTable, 0);
}

/** A time chart has been drawn (renderChart): the table is of it, and follows it. */
function linesTableFollows(plotDiv) {
  for (const event of ['plotly_relayout', 'plotly_update', 'plotly_restyle']) {
    onPlotEvent(plotDiv, event, `lines:${event}`, refreshLinesSoon);
  }
  onPlotEvent(plotDiv, 'plotly_click', 'lines:click', ({ points } = {}) => {
    const time = document.getElementById('linesTime');
    if (!_linesTable || !time || !points || !points.length) return;
    time.value = String(points[0].x);
    refreshLinesTable();
  });
  onPlotEvent(plotDiv, 'plotly_hover', 'lines:hover', ({ points } = {}) => lightRow(points && points.length ? points[0].curveNumber : null));
  onPlotEvent(plotDiv, 'plotly_unhover', 'lines:unhover', () => lightRow(null));
  refreshLinesTable();
}

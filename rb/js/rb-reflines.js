/* ==========================================================================
   REFERENCE LINES

   Lines of the reader's own on the time charts, to compare with: a dose
   limit, a release rate, a time. Each has a value and a unit, and is drawn on
   every chart that has an axis in that unit, whatever prefix either of them
   has: 14 µSv/year is at 1.4e-5 on an axis in Sv/year and at 0.014 on one in
   mSv/y. One against a y axis runs across the chart, and one against the time
   down it. They are made and changed in the axes' window (the gear), are in
   the pictures and the exports, and stay in this browser for the next visit.

   They are layout.shapes of the chart, as the background's phases are, and
   whatever writes those for new axes writes both (shapesForAxes).
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

const REF_LINES_KEY = 'rb.referenceLines';
const REF_LINES_MAX = 30;
const REF_NAME_MAX = 60;
/** How the lines are told from the background's phases, and from the room kept over one for its name. */
const REFERENCE_SHAPE_NAME = 'kvot-reference-line';
const REFERENCE_ROOM_NAME = 'kvot-reference-room';
/** Their look: the exports draw them by it as well, in the light theme's colour. */
const REFERENCE_LOOK = Object.freeze({ light: '#b3261e', dark: '#ff8a80', width: 1.5, dash: '9px,4px' });

/**
 * @typedef {Object} ReferenceLine
 * @property {string} id
 * @property {string} axis - 'y', a value across the chart, or 'x', a time down it
 * @property {number} value - In `unit`
 * @property {string} unit - As the axis showed it when the line was made; '' for none
 * @property {string} name - '' for one that goes by its value
 * @property {boolean} on
 */

let _referenceNumber = 0;
/** @type {ReferenceLine[]} */
let _referenceLines = readReferenceLines();

/** The lines as they were kept; what does not read as one is left out. */
function readReferenceLines() {
  try {
    const kept = JSON.parse(localStorage.getItem(REF_LINES_KEY) || '[]');
    return (Array.isArray(kept) ? kept : [])
      .filter(l => l && Number.isFinite(l.value) && (l.axis === 'x' || l.axis === 'y') && typeof l.unit === 'string')
      .slice(0, REF_LINES_MAX)
      .map(l => ({ id: `ref${++_referenceNumber}`, axis: l.axis, value: l.value, unit: l.unit.slice(0, 80),
        name: String(l.name || '').slice(0, REF_NAME_MAX), on: l.on !== false }));
  } catch (e) {
    ignoreFailure('readReferenceLines', e);
    return [];
  }
}

function keepReferenceLines() {
  try {
    if (_referenceLines.length) localStorage.setItem(REF_LINES_KEY, JSON.stringify(_referenceLines.map(({ id, ...line }) => line)));
    else localStorage.removeItem(REF_LINES_KEY);
  } catch (e) { ignoreFailure('keepReferenceLines', e); }
}

/* ── which axes a line is for ──────────────────────────────────────────── */

/**
 * A unit without its prefix, and the prefix's power of ten: µSv/y is Sv/year
 * and -6. A year is one however it is written: y, yr, a or years.
 *
 * @param {string} unit
 * @returns {{of: string, e: number}}
 */
function unitParts(unit) {
  const text = String(unit ?? '').trim().replace(/\s+/g, ' ');
  if (text === '' || /^[-–—−1]$/.test(text)) return { of: '', e: 0 };
  const perYear = (s) => s
    .replace(/(?: ?\/ ?| per )(?:a|y|yrs?|years?)(?![A-Za-z])/i, '/year')
    .replace(/[ ·*.]?\b(?:a|y|yr|year)(?:\^?\(?[-−]1\)?|⁻¹|<sup>[-−]1<\/sup>)/i, '/year')
    .replace(/ ?\/ ?/g, '/');
  const m = /^([A-Za-zµμ]+)([\s\S]*)$/.exec(text);
  if (!m) return { of: perYear(text), e: 0 };
  let [, symbol, rest] = m;
  let e = 0;
  // (a power right after the symbol raises its prefix too: km3 is not 10³ m3)
  if (!isPrefixableUnit(symbol) && PREFIX_IN_UNIT[symbol[0]] !== undefined && isPrefixableUnit(symbol.slice(1))
      && !/^(?:[\d^²³¹⁰-⁻]|\*\*|[-−]\d|<sup)/i.test(rest)) {
    e = PREFIX_IN_UNIT[symbol[0]];
    symbol = symbol.slice(1);
  }
  if (/^(?:a|y|yrs?|years?)$/i.test(symbol)) symbol = 'year';
  return { of: symbol + perYear(rest), e };
}

/**
 * The power of ten a value in one unit is multiplied by to be in another:
 * -6 from µSv/year to Sv/y; null where they are not of the same quantity.
 */
function unitShift(from, to) {
  const a = unitParts(from);
  const b = unitParts(to);
  return a.of === b.of ? a.e - b.e : null;
}

/**
 * The lines that are on and have an axis in their unit among these, each with
 * its value as that axis shows it.
 *
 * @param {{titles: Object, exp: {x: number, y: number}}} axisUnits - As currentChartData keeps them
 * @param {{x: string, y: string}} scales - 'log' or 'linear': a log axis has no place for a value of 0
 * @returns {{line: ReferenceLine, key: string, value: number}[]} key: 'yaxis', 'yaxis2', 'xaxis' ...
 */
function referencesOnAxes({ titles, exp }, scales) {
  const found = [];
  for (const line of _referenceLines) {
    if (!line.on) continue;
    for (const [key, title] of Object.entries(titles)) {
      if (key[0] !== line.axis || !title) continue;
      const shifts = new Set((title.units.length ? title.units : ['']).map(u => unitShift(line.unit, u)).filter(e => e !== null));
      // (none of its units, or two of them that differ by a prefix, where the axis is of neither)
      if (shifts.size !== 1) continue;
      const value = shiftDecimal(line.value, [...shifts][0] - exp[line.axis]);
      if (scales[line.axis] === 'log' && !(value > 0)) continue;
      found.push({ line, key, value });
    }
  }
  return found;
}

/** The same for the chart on screen: what its exports and its table of lines go by. */
function referencesOnChart() {
  const plotDiv = document.getElementById('plotlyChart');
  if (!_timeChartOnScreen()) return [];
  const { xaxis, yaxis } = plotDiv._fullLayout;
  return referencesOnAxes(currentChartData.axisUnits, { x: xaxis.type, y: yaxis.type });
}

/** What a line is called: its name, or else its value. */
function referenceName(line) {
  return line.name || `${valuesShort(line.value)}${line.unit ? ` ${line.unit}` : ''}`;
}

/* ── on the chart ───────────────────────────────────────────────────────── */

/**
 * The lines as shapes for a chart with these axes.
 *
 * @param {{titles: Object, exp: Object}} axisUnits
 * @param {{x: string, y: string}} scales
 * @param {Object[]} traces - What the chart draws, for which side of a time its name goes
 * @returns {Object[]} for layout.shapes
 */
function referenceShapes(axisUnits, scales, traces) {
  const color = isDarkTheme() ? REFERENCE_LOOK.dark : REFERENCE_LOOK.light;
  // Plotly reads markup in a label, and a name is words
  const label = (line, at) => ({ text: referenceName(line).replace(/&/g, '&amp;').replace(/</g, '&lt;'),
    font: { size: 11, color }, padding: 3, ...at });
  const shapes = [];
  for (const { line, key, value } of referencesOnAxes(axisUnits, scales)) {
    const drawn = { type: 'line', name: REFERENCE_SHAPE_NAME, layer: 'above',
      line: { color, width: REFERENCE_LOOK.width, dash: REFERENCE_LOOK.dash } };
    if (line.axis === 'x') {
      const right = timeIsLate(value, traces, scales.x);
      shapes.push({ ...drawn, xref: 'x', x0: value, x1: value, yref: 'paper', y0: 0, y1: 1,
        label: label(line, { textposition: 'end', textangle: 0, xanchor: right ? 'right' : 'left', yanchor: 'top' }) });
      continue;
    }
    const yref = `y${key.slice(5)}`;
    shapes.push({ ...drawn, xref: 'paper', x0: 0, x1: 1, yref, y0: value, y1: value,
      label: label(line, { textposition: 'end', yanchor: 'bottom' }) });
    shapes[shapes.length - 1].label.text += '\u00a0';   // (it ends where the line does, at the edge)
    // On auto range a line above everything else would be at the very edge, and its name outside:
    // Plotly keeps 20 px over a shape this high, though it is drawn down from the line
    if (scales.y !== 'log') {
      shapes.push({ type: 'rect', name: REFERENCE_ROOM_NAME, xref: 'paper', x0: 0, x1: 0,
        yref, ysizemode: 'pixel', yanchor: value, y0: 0, y1: 20, line: { width: 0 }, fillcolor: 'rgba(0,0,0,0)' });
    }
  }
  return shapes;
}

/** Whether a time is in the last fifth of those drawn, where a name after it would run off the chart. */
function timeIsLate(time, traces, scale) {
  const on = (t) => (scale === 'log' ? Math.log10(t) : t);
  let from = Infinity, to = -Infinity;
  for (const { x } of traces || []) {
    for (const t of x && x.length ? [x[0], x[1], x[x.length - 1]] : []) {
      if (!Number.isFinite(on(Number(t)))) continue;
      from = Math.min(from, Number(t));
      to = Math.max(to, Number(t));
    }
  }
  return to > from && on(time) > on(from) + 0.8 * (on(to) - on(from));
}

/**
 * The layout.shapes a relayout must carry when it gives the axes another
 * scale: the background's phases and the reference lines, for the axes as
 * they will be. Null where the chart has neither.
 *
 * @param {HTMLElement} plotDiv
 * @param {{x: (string|undefined), y: (string|undefined)}} [scales] - Those that change
 * @returns {Object[]|null}
 */
function shapesForAxes(plotDiv, scales = {}) {
  const fl = plotDiv && plotDiv._fullLayout;
  if (!fl || !fl.xaxis || !fl.yaxis) return null;
  const x = scales.x || fl.xaxis.type;
  const y = scales.y || fl.yaxis.type;
  const phases = backgroundShapesForXScale(plotDiv, x);
  const lines = _timeChartOnScreen() ? referenceShapes(currentChartData.axisUnits, { x, y }, plotDiv.data) : [];
  const had = (plotDiv.layout.shapes || []).some(s => s && s.name === REFERENCE_SHAPE_NAME);
  return phases || lines.length || had ? [...(phases || []), ...lines] : null;
}

/** The lines' values against a y axis and those that follow it, for its range (snapLogRangeToDecades). */
function referenceValuesOnYAxis(plotDiv, key) {
  const fl = plotDiv._fullLayout;
  return referencesOnChart()
    .filter(r => r.line.axis === 'y' && (r.key === key || (fl[r.key] && fl[r.key].matches === `y${key.slice(5)}`)))
    .map(r => r.value);
}

/** Draw the lines on the chart anew, after one was made or changed: an axis on auto range takes them in. */
async function redrawReferenceLines() {
  const plotDiv = document.getElementById('plotlyChart');
  if (!_timeChartOnScreen()) return;
  const shapes = shapesForAxes(plotDiv);
  if (!shapes) return;
  const update = { shapes };
  for (const [key, axis] of Object.entries(plotDiv._fullLayout).filter(([k]) => /^[xy]axis\d*$/.test(k))) {
    // Given the type it has, an axis is ranged anew by all that is drawn; by autorange alone, by the lines there were
    if (axis.autorange || isAutoLogY(plotDiv, key)) Object.assign(update, { [`${key}.type`]: axis.type, [`${key}.autorange`]: true });
  }
  _suppressPresetSync = true;
  try {
    await Plotly.relayout(plotDiv, update);
  } finally {
    _suppressPresetSync = false;
  }
  await snapLogRangeToDecades(plotDiv);
}

/* ── in the axes' window ───────────────────────────────────────────────── */

/** The units a line can be made in: those of the chart's axes, as they show them, each with the file's own (`of`). */
function referenceUnits() {
  if (!_timeChartOnScreen()) return [];
  const { titles, exp } = currentChartData.axisUnits;
  const units = (axis) => new Set(Object.keys(titles).filter(key => key[0] === axis && titles[key])
    .flatMap(key => (titles[key].units.length ? titles[key].units.map(String) : [''])));
  const shownOn = (axis) => [...units(axis)].map((unit) => {
    const shown = unitWithPrefix(unit, exp[axis]);
    // Kept as it was typed; a prefix that is no part of a unit (10³ ppm) is taken into the value
    const readable = unitShift(shown, unit) === exp[axis];
    return { axis, of: unit, unit: readable ? shown : unit, e: readable ? 0 : exp[axis],
      text: axis === 'x' ? (shown ? `${shown} (time)` : 'time') : shown || 'no unit' };
  });
  return [...shownOn('y'), ...shownOn('x')];
}

/** Bring the window's part about the lines up to date with them and the chart (_syncPresetPanel). */
function syncReferenceLines() {
  const box = document.getElementById('presetRefs');
  if (!box) return;
  if (!box.firstChild) makeReferenceBox(box);
  const list = box.querySelector('.ref-list');
  const ids = _referenceLines.map(l => l.id).join(' ');
  if (list.dataset.ids !== ids) {
    list.replaceChildren(..._referenceLines.map(referenceRow));
    list.dataset.ids = ids;
  }
  const units = referenceUnits();
  const chart = units.length > 0;
  _referenceLines.forEach((line, i) => {
    const row = list.children[i];
    const here = !chart || units.some(u => u.axis === line.axis && unitShift(line.unit, u.unit) !== null);
    row.classList.toggle('is-elsewhere', !here);
    row.title = here ? '' : `Not on this chart, which has no axis in ${line.unit || 'no unit'}`;
  });
  // The add row keeps what is typed in it; only the units to choose from follow the chart
  const add = box.querySelector('.ref-add');
  const unit = add.querySelector('select');
  const sig = JSON.stringify(units);
  if (unit.dataset.sig !== sig) {
    const was = JSON.parse(unit.dataset.sig || '[]')[Number(unit.value)];
    unit.replaceChildren(...units.map((u, i) => {
      const option = _el('option', null, u.text);
      option.value = String(i);
      return option;
    }));
    // The one chosen stays so with another prefix, and in a chart that has it written otherwise
    const find = (like) => units.findIndex(u => was && u.axis === was.axis && like(u));
    const same = [find(u => u.of === was.of), find(u => unitShift(u.of, was.of) !== null), 0].find(i => i >= 0);
    unit.value = units.length ? String(same) : '';
    unit.dataset.sig = sig;
  }
  const full = _referenceLines.length >= REF_LINES_MAX;
  add.disabled = !chart || full;
  const why = box.querySelector('.ref-empty');
  why.textContent = full ? `There are ${REF_LINES_MAX}, and no more than that: take one away to make another.`
    : 'Draw a chart first: a line is made in the unit of one of its axes.';
  why.hidden = !add.disabled;
}

/** What does not change in it: its heading, the list, and the row that makes a line. */
function makeReferenceBox(box) {
  const head = _el('div', 'preset-section-head');
  head.append(_el('span', 'preset-section-title', 'Reference lines'),
    _el('span', 'preset-hint', 'A dose limit, say: on every chart with an axis in its unit'));
  const list = _el('div', 'ref-list');
  const add = _el('fieldset', 'ref-row ref-add');
  add.setAttribute('aria-label', 'A new reference line');
  const value = referenceField('ref-value', 'Value', 'Value of the new line');
  value.id = 'refNewValue';
  value.inputMode = 'decimal';
  const unit = _el('select');
  unit.setAttribute('aria-label', 'Unit of the new line');
  unit.title = 'A value on the y axis is a line across the chart; a time is one down it';
  const name = referenceField('ref-name', 'Name, if any', 'Name of the new line');
  name.maxLength = REF_NAME_MAX;
  const button = _presetButton('Add', 'Draw the line (Enter)', addReferenceLine);
  add.append(_el('span'), value, unit, name, button);
  add.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.target === button) return;
    event.preventDefault();
    addReferenceLine();
  });
  box.append(head, list, _el('p', 'preset-empty ref-empty'), add);
}

/** A field of a row. */
function referenceField(className, placeholder, label) {
  const field = _el('input', className);
  Object.assign(field, { type: 'text', autocomplete: 'off', spellcheck: false, placeholder });
  field.setAttribute('aria-label', label);
  return field;
}

/** A number for a field, every digit of it: 1.4e-5 rather than 0.000014. */
function numberToType(v) {
  const size = Math.abs(v);
  return size !== 0 && (size < 1e-3 || size >= 1e7) ? v.toExponential().replace('e+', 'e') : String(v);
}

/** A line's row: on or off, its value, unit and name, which are changed where they stand, and its ×. */
function referenceRow(line) {
  const row = _el('div', 'ref-row');
  row.dataset.id = line.id;
  const changed = () => {
    keepReferenceLines();
    return redrawReferenceLines();
  };
  const on = _el('input');
  on.type = 'checkbox';
  on.checked = line.on;
  on.setAttribute('aria-label', `Draw ${referenceName(line)}`);
  on.addEventListener('change', () => { line.on = on.checked; changed(); });
  const value = referenceField('ref-value', 'Value', `Value of ${referenceName(line)}`);
  value.inputMode = 'decimal';
  value.value = numberToType(line.value);
  value.addEventListener('change', () => {
    const typed = typedNumber(value.value);
    if (Number.isFinite(typed)) line.value = typed;
    else notifyUser(`“${value.value}” is not a number.`);
    value.value = numberToType(line.value);
    changed();
  });
  const unit = _el('span', 'ref-unit', line.unit || (line.axis === 'x' ? 'time' : 'no unit'));
  unit.title = `${unit.textContent}${line.axis === 'x' ? ': a time' : ''}`;
  const name = referenceField('ref-name', 'Name, if any', `Name of ${referenceName(line)}`);
  name.maxLength = REF_NAME_MAX;
  name.value = line.name;
  name.addEventListener('change', () => { line.name = name.value.trim(); changed(); });
  const remove = _presetButton('×', `Take away ${referenceName(line)}`, () => {
    const at = _referenceLines.indexOf(line);
    _referenceLines.splice(at, 1);
    syncReferenceLines();
    const rows = document.querySelectorAll('#presetRefs .ref-list .ref-row');
    const next = rows[Math.min(at, rows.length - 1)];
    (next ? next.querySelector('button') : document.getElementById('refNewValue')).focus();
    changed();
  }, 'preset-panel-close ref-remove');
  remove.setAttribute('aria-label', `Take away ${referenceName(line)}`);
  row.append(on, value, unit, name, remove);
  // Enter in a field is done with it, as leaving it is
  row.addEventListener('keydown', (event) => { if (event.key === 'Enter' && event.target.type === 'text') event.target.blur(); });
  return row;
}

/** Make a line of what the add row says. */
function addReferenceLine() {
  const add = document.querySelector('#presetRefs .ref-add');
  const [value, unit, name] = [add.querySelector('.ref-value'), add.querySelector('select'), add.querySelector('.ref-name')];
  const of = referenceUnits()[Number(unit.value)];
  const typed = typedNumber(value.value);
  if (!of || !Number.isFinite(typed)) {
    notifyUser(value.value.trim() ? `“${value.value}” is not a number.` : 'Type the line’s value first.');
    value.focus();
    return;
  }
  _referenceLines.push({ id: `ref${++_referenceNumber}`, axis: of.axis, value: shiftDecimal(typed, of.e), unit: of.unit,
    name: name.value.trim(), on: true });
  value.value = '';
  name.value = '';
  keepReferenceLines();
  syncReferenceLines();
  _keepPresetPanelInView();
  value.focus();
  redrawReferenceLines();
}

/**
 * Open the window at the lines, for a new one: from the chart's menu, with
 * the value where the pointer was.
 *
 * @param {{key: string, value: number}|null} [at] - From chartValueAt
 */
function openReferenceLines(at = null) {
  openPresetManager();
  syncReferenceLines();
  const value = document.getElementById('refNewValue');
  const unit = document.querySelector('#presetRefs .ref-add select');
  if (at) {
    const shown = unitWithPrefix(currentChartData.axisUnits.titles[at.key].units[0], chartExponents().y);
    const same = referenceUnits().findIndex(u => u.axis === 'y' && u.text === (shown || 'no unit'));
    if (same >= 0) unit.value = String(same);
    value.value = valuesShort(Number(at.value.toPrecision(3)));
  }
  value.scrollIntoView({ block: 'nearest' });
  value.focus();
  value.select();
}

/** The y axis at a height in the chart, and its value there; null outside the plot. */
function chartValueAt(plotDiv, clientY) {
  if (!_timeChartOnScreen()) return null;
  const y = clientY - plotDiv.getBoundingClientRect().top;
  const fl = plotDiv._fullLayout;
  for (const key of Object.keys(currentChartData.axisUnits.titles).filter(k => k[0] === 'y')) {
    const axis = fl[key];
    if (!axis || y < axis._offset || y > axis._offset + axis._length) continue;
    const value = Number(axis.p2d(y - axis._offset));
    return Number.isFinite(value) ? { key, value } : null;
  }
  return null;
}

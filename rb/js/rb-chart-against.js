/* ==========================================================================
   RB CHART - what the data preview is drawn against

   In a scatter or as a line, a vector -- or each column of a matrix -- is
   drawn against its place, or against another dataset as long as it is: the
   file's time points, depths, another variable of a MAT-file. One of several
   selected can be that; and so can one that is not, where it is in the same
   group or in a group above it. (A series that its file marks as one over
   time is drawn as such without being asked, by rb-chart.js.)
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** How many members of a group are looked at for vectors, and how many are offered. */
const NEAR_LOOK_MAX = 300;
const NEAR_OFFER_MAX = 40;

/**
 * What the reader last chose to draw against: '' the place, a path in the
 * file, or the number of one of those selected, which holds for that
 * selection alone. Null until something is chosen.
 */
let _against = { value: null, key: '' };

/** The vectors of numbers in the groups looked at: file object -> group's path -> [{ path, name, n }] */
const _groupVectors = new WeakMap();

/** The vectors of numbers in a group: datasets with one dimension longer than one. */
function vectorsOfGroup(file, group) {
  if (!_groupVectors.has(file)) _groupVectors.set(file, new Map());
  const known = _groupVectors.get(file);
  if (known.has(group)) return known.get(group);
  const found = [];
  try {
    const node = group === '/' ? file : FileService.get(file, group);
    for (const name of Array.from(node.keys()).slice(0, NEAR_LOOK_MAX)) {
      const child = node.get(name);
      if (!child || child.type !== 'Dataset' || !Array.isArray(child.shape) || !isRealNumbers(child)) continue;
      const long = child.shape.map(Number).filter(d => d > 1);
      if (long.length === 1) found.push({ path: `${group === '/' ? '' : group}/${name}`, name, n: long[0] });
    }
  } catch (e) { ignoreFailure('vectorsOfGroup', e); }
  known.set(group, found);
  return found;
}

/**
 * The datasets a vector or a matrix can be drawn against that are not
 * selected: its time points (timePathFor) first, then the vectors of its
 * group and of the groups above it.
 *
 * @param {{fileKey: string, path: string}|undefined} from - Where its values are
 * @param {number[]} lengths - The lengths that will do: its own, or a matrix's rows and columns
 * @returns {{path: string, name: string, time: boolean}[]}
 */
function vectorsNear(from, lengths) {
  const file = from && loadedFiles[from.fileKey];
  if (!file || !from.path) return [];
  const time = timePathFor(file, from.path);
  const parts = from.path.split('/').filter(Boolean).slice(0, -1);
  const near = [];
  for (let depth = parts.length; depth >= 0; depth--) {
    const group = '/' + parts.slice(0, depth).join('/');
    for (const { path, name, n } of vectorsOfGroup(file, group)) {
      if (path === from.path || !lengths.includes(n)) continue;
      near.push({ path, name: depth === parts.length ? name : path, time: path === time });
    }
  }
  return near.sort((a, b) => b.time - a.time);
}

/**
 * The numbers of a dataset near one drawn, as what that is drawn against.
 * Of a file read a piece at a time they may still have to come: null then,
 * and the preview is drawn again when they have.
 */
function valuesAgainst(fileKey, path, data) {
  const file = loadedFiles[fileKey];
  const state = file && lazyStateOf(file);
  if (state && !state.values.has(path)) {
    state.ensureValues([path]).then(() => {
      if (state.values.has(path) && currentPdfHistogramData === data) redrawHistogram();
    }).catch(e => ignoreFailure('valuesAgainst', e));
    return null;
  }
  try {
    const values = datasetValues(FileService.get(file, path));
    return values && values.length !== undefined ? Array.from(values, Number) : null;
  } catch (e) {
    ignoreFailure('valuesAgainst', e);
    return null;
  }
}

/**
 * A dataset's name with its unit after it, as the title of an axis has them:
 * flux (Bq/year). The unit as the file has it, as in a chart over time, where
 * m<sup>2</sup> is raised.
 */
function withUnit(name, from) {
  let unit;
  try { if (from) unit = getAttrOrGroup(FileService.get(loadedFiles[from.fileKey], from.path), 'unit'); } catch (e) { ignoreFailure('withUnit', e); }
  return chartText(name) + (unit === undefined || unit === null || unit === '' ? '' : ` (${unit})`);
}

/**
 * What the preview's vectors or matrices are drawn against, as the X axis
 * field says, which is filled here and shown where there is a choice.
 *
 * @param {Object} data - The preview's data (createPdfHistogram)
 * @param {Object} how
 * @param {Object} how.shown - The same at the slice drawn (previewSlice)
 * @param {boolean} how.offered - Whether the values are drawn against anything: in a scatter and as a line
 * @param {boolean} how.lines - As a line: against the time points until something else is chosen
 * @param {string} how.placeName - What a place is called: Element, Iteration
 * @returns {{label: string, of: function(Object): number[]|null, index: number|null}|null} What to draw
 *   against -- its values for one item, null where it has none for it -- or null for the place
 */
function previewAgainst(data, { shown, offered, lines, placeName }) {
  const field = document.getElementById('histXLabel');
  const select = document.getElementById('histXSelect');
  if (field) field.style.display = 'none';
  if (!offered || !field || !select) return null;
  const items = shown.type === 'lookup' ? shown.entries : [shown];
  const matrices = items.some(item => item.matrix);

  // One of several selected, where another is as long
  const options = [{ value: '', label: matrices ? 'Row or column' : placeName }];
  const selected = new Set();
  if (!matrices && items.length > 1) {
    const alike = (n) => items.filter(item => item.samples.length === n).length > 1;
    items.forEach((item, i) => {
      if (!alike(item.samples.length)) return;
      options.push({ value: String(i), label: item.label });
      if (item.from) selected.add(item.from.path);
    });
  }
  // One near them in their files
  let time = null;
  const near = new Set();
  for (const item of items) {
    for (const v of vectorsNear(item.from, item.matrix || [item.samples.length])) {
      if (selected.has(v.path) || near.has(v.path) || near.size === NEAR_OFFER_MAX) continue;
      near.add(v.path);
      options.push({ value: v.path, label: v.name });
      if (v.time && time === null) time = v.path;
    }
  }
  if (options.length < 2) return null;

  const key = String(data.key || data.path);
  const has = (value) => options.some(o => o.value === value);
  const ownChoice = /^\d+$/.test(_against.value || '');
  const value = _against.value !== null && has(_against.value) && (!ownChoice || _against.key === key) ? _against.value
    : lines && time !== null ? time : '';
  select.replaceChildren(...options.map(o => new Option(o.label, o.value)));
  select.value = value;
  select.dataset.key = key;
  field.style.display = '';

  if (value === '') return null;
  if (!value.startsWith('/')) {
    const along = items[Number(value)];
    const values = Array.from(along.samples, Number);
    return { label: withUnit(along.label, along.from), index: Number(value), of: (item) => (item.samples.length === values.length ? values : null) };
  }
  // (at the same path in each file, where several are drawn)
  const read = new Map();
  const of = ({ from, matrix, dims = matrix, samples }) => {
    if (!from) return null;
    if (!read.has(from.fileKey)) read.set(from.fileKey, valuesAgainst(from.fileKey, value, data));
    const values = read.get(from.fileKey);
    return values && (dims || [samples.length]).includes(values.length) ? values : null;
  };
  const first = items.find(item => of(item));
  return first ? { label: withUnit(value.split('/').pop(), { fileKey: first.from.fileKey, path: value }), index: null, of } : null;
}

/** The X axis field changed: draw against that, and what is selected next too where it is there. */
function choosePreviewAgainst() {
  const select = document.getElementById('histXSelect');
  _against = { value: select.value, key: select.dataset.key };
  redrawHistogram();
}

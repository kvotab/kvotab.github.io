/* ==========================================================================
   RB CHART - what the data preview is drawn against

   In a scatter or as a line, a vector -- or each column of a matrix -- is
   drawn against its place, or against another dataset as long as it is: the
   scale it is along, where its file says so (rb-scales.js), the file's time
   points, depths, another variable of a MAT-file. One of several selected can
   be that; and so can one that is not, where it is in the same group or in a
   group above it. (A series that its file marks as one over time is drawn as
   such without being asked, by rb-chart.js.)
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
 * The places that a dataset near one drawn gives (placesOf). Of a file read a
 * piece at a time they may still have to come, and of one in memory what
 * unpacks them: null then, and the preview is drawn again when they have.
 */
function placesAgainst(fileKey, path, data) {
  const file = loadedFiles[fileKey];
  const state = lazyStateOf(file);
  const unpacks = state ? null : rbPluginsOf([FileService.get(file, path)]);
  const places = unpacks ? undefined : placesOf(fileKey, path);
  if (places !== undefined) return places;
  if (!unpacks && (!state || state.unread.has(path))) return null;
  (unpacks || state.ensureGroup(rbLazyDirname(path)).then(() => state.ensureValues([path])).then(() => state.values.has(path))).then((there) => {
    if (there && currentPdfHistogramData === data) redrawHistogram();
  }).catch(e => ignoreFailure('placesAgainst', e));
  return null;
}

/** The title of an axis that has a dataset's values: what they are of and in (axisTitleOf). */
function titleFrom(from, name) {
  const node = previewNode(from);
  try { if (node) return axisTitleOf(node, name); } catch (e) { ignoreFailure('titleFrom', e); }
  return chartText(name);
}

/** The title of an axis that has the values of several datasets in one unit: Value (Bq/year). */
function valueWithUnit(from) {
  let unit;
  try { unit = unitOf(previewNode(from)); } catch (e) { ignoreFailure('valueWithUnit', e); }
  return unit === undefined || unit === null || String(unit).trim() === '' ? 'Value' : `Value (${unitMarkup(unit)})`;
}

/**
 * What the preview's vectors or matrices are drawn against.
 *
 * @typedef {Object} Against
 * @property {string} label - The axis's title
 * @property {boolean} date
 * @property {string} hover - How one of the dates is written
 * @property {string[]|null} names - Words for the places, from 1, where it is of words
 * @property {function(Object): number[]|null} of - Its values for an item of the preview; null where it has none for it
 * @property {function(Object): 'rows'|'columns'|null} along - Which of a matrix's dimensions it is along, where it is its scale
 * @property {function(Object, number): string} text - The place i of an item, from 0, in words
 * @property {number|null} index - Which of those selected it is itself
 */

/**
 * What the preview's vectors or matrices are drawn against, as the X axis
 * field says, which is filled here and shown where there is a choice: until
 * something is chosen, the scale they are along, where the file gives them
 * one; or for a line the time points.
 *
 * @param {Object} data - The preview's data (createPdfHistogram)
 * @param {Object} how
 * @param {Object} how.shown - The same as they are looked at (previewAt)
 * @param {boolean} how.offered - Whether the values are drawn against anything: in a scatter and as a line
 * @param {boolean} how.lines - As a line: against the time points until something else is chosen
 * @param {string} how.placeName - What a place is called: Element, Iteration
 * @returns {Against|null} Null for the place
 */
function previewAgainst(data, { shown, offered, lines, placeName }) {
  const field = document.getElementById('histXLabel');
  const select = document.getElementById('histXSelect');
  if (field) field.style.display = 'none';
  if (!offered || !field || !select) return null;
  const items = shown.type === 'lookup' ? shown.entries : [shown];
  const matrices = items.some(item => item.matrix);
  // How long an item is, before it was thinned (previewAt)
  const lengths = (item) => (item.matrix ? item.along.map(axis => axis.n) : [item.count ?? item.samples.length]);

  // One of several selected, where another is as long
  const options = [{ value: '', label: matrices ? 'Row or column' : placeName }];
  const selected = new Set();
  if (!matrices && items.length > 1) {
    const alike = (n) => items.filter(item => lengths(item)[0] === n).length > 1;
    items.forEach((item, i) => {
      if (!alike(lengths(item)[0])) return;
      options.push({ value: String(i), label: item.label });
      if (item.from) selected.add(item.from.path);
    });
  }
  // What they are along, as the file has it: of a matrix the longer of the two first
  let scale = null;
  const near = new Set();
  for (const item of items) {
    const along = (item.along || []).filter(axis => axis.path && !selected.has(axis.path));
    if (item.matrix && along.length === 2 && along[1].n > along[0].n) along.reverse();
    for (const axis of along) {
      if (scale === null) scale = axis.path;
      if (near.has(axis.path)) continue;
      near.add(axis.path);
      options.push({ value: axis.path, label: axis.name });
    }
  }
  // One near them in their files
  let time = null;
  for (const item of items) {
    for (const v of vectorsNear(item.from, lengths(item))) {
      if (v.time && time === null) time = v.path;
      if (selected.has(v.path) || near.has(v.path) || near.size === NEAR_OFFER_MAX) continue;
      near.add(v.path);
      options.push({ value: v.path, label: v.name });
    }
  }
  if (options.length < 2) return null;

  const key = String(data.key || data.path);
  const has = (value) => options.some(o => o.value === value);
  const ownChoice = /^\d+$/.test(_against.value || '');
  const value = _against.value !== null && has(_against.value) && (!ownChoice || _against.key === key) ? _against.value
    : scale !== null ? scale : lines && time !== null ? time : '';
  select.replaceChildren(...options.map(o => new Option(o.label, o.value)));
  select.value = value;
  select.dataset.key = key;
  field.style.display = '';

  if (value === '') return null;
  if (!value.startsWith('/')) {
    const along = items[Number(value)];
    const values = Array.from(along.samples, digitsOf(along) || Number);
    return {
      label: along.from ? titleFrom(along.from, along.label) : chartText(along.label), date: false, hover: '', names: null, index: Number(value),
      of: (item) => (item.samples.length === values.length ? values : null), along: () => null, text: null,
    };
  }
  // (at the same path in each file, where several are drawn)
  const read = new Map();
  const placesFor = (item) => {
    if (!item.from) return null;
    if (!read.has(item.from.fileKey)) {
      const places = placesAgainst(item.from.fileKey, value, data);
      read.set(item.from.fileKey, places && places.names ? { ...places, values: places.names.map((_, i) => i + 1) } : places);
    }
    const places = read.get(item.from.fileKey);
    return places && lengths(item).includes(places.values.length) ? places : null;
  };
  const first = items.map(placesFor).find(Boolean);
  return first ? {
    label: first.title, date: first.date, hover: first.hover, names: first.names, index: null,
    of: (item) => { const places = placesFor(item); return places && places.values; },
    along: ({ along }) => (along && along.length === 2 ? (along[0].path === value ? 'rows' : along[1].path === value ? 'columns' : null) : null),
    text: (item, i) => { const places = placesFor(item); return places ? places.text(i) : ''; },
  } : null;
}

/** The X axis field changed: draw against that, and what is selected next too where it is there. */
function choosePreviewAgainst() {
  const select = document.getElementById('histXSelect');
  _against = { value: select.value, key: select.dataset.key };
  redrawHistogram();
}

/* ==========================================================================
   WHAT DIFFERS BETWEEN TWO FILES

   Two of the files ticked gone through side by side, or a group of each, or
   two groups of one file: which datasets hold other values and by how much,
   what is in one of them alone, and which attributes are not the same. The
   ≠ by the tree's ∅ ∩ ∪ opens it as a column beside the chart, and a name in
   it goes to that dataset in the tree and draws the two together.

   Two datasets are held against each other value by value. How much they
   differ is the greatest difference there is between two values of one
   place, as a share of the greatest value in either: a series that differs
   only where it is next to nothing differs by next to nothing. Or, where its
   reader so chooses, as a share of the greatest value of the group it is in,
   which leaves what is next to nothing beside the rest of a chart. Beside it
   is how the greatest value changed: of a series, of the line its chart
   draws, which for realisations is their mean.

   Two runs seldom have the same time points. Series of other times are held
   against each other by those lines: straight from point to point, over the
   times that both have.

   A file in memory is read here, a little at a time so that the page goes on
   answering. A large one (rb-lazy.js) is read by its worker, and what is
   read of it for a comparison is not kept.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** A dataset with more values than this is not read. */
const COMPARE_VALUES_MAX = 50e6;
/** How many values, and how many datasets, are read at a time at most. */
const COMPARE_BATCH_VALUES = 4e6;
const COMPARE_BATCH_DATASETS = 100;
/** How long it goes on before the page has its turn, in ms. */
const COMPARE_TURN_MS = 40;
/** Two times are the same time this near each other: one of the files may keep them in fewer digits. */
const COMPARE_SAME_TIME = 1e-6;
/** Two lines are the same line this near each other, as a share of the greatest value: what a point between two is
    worked out to is rounded, and more so from numbers of 32 bits. */
const COMPARE_SAME_LINE = 1e-12;
const COMPARE_SAME_LINE_32 = 2e-7;
/** Whether a difference is a share of the dataset's own greatest value, or of its group's (localStorage). */
const COMPARE_OF_KEY = 'rb.compareOf';
/** How many rows of a list are drawn at first, and with each press of More. */
const COMPARE_ROWS = 200;
/** Attributes of a text longer than this are cut in the list. */
const COMPARE_TEXT_MAX = 160;

/**
 * @typedef {Object} CompareSide
 * @property {string} fileKey
 * @property {string} base - The group or dataset compared: '/' for the whole file
 */
/**
 * @typedef {Object} Comparison
 * @property {CompareSide[]} sides - The first and the second
 * @property {Object[]} files - The files themselves: one read again under its name is another
 * @property {'ready'|'running'|'done'|'stopped'|'failed'|'old'} state - 'ready': waits to be started, since a
 *   large file is about to be read; 'stopped': by its reader; 'old': of files closed or read again since
 * @property {string} note - Why it failed, or what it is old by
 * @property {number} seen - Objects come to
 * @property {boolean} listed - Whether every one has been, and it is their values' turn
 * @property {Object[]} pairs - The datasets in both
 * @property {number} done - How many of those have been held against each other
 * @property {number} same - How many of those hold the same values
 * @property {number} references - Datasets that hold places in their own file, which are not compared
 * @property {Object[]} rows - The datasets that differ
 * @property {Map<string, number>} greatest - The greatest size of a value in each group, of one unit (compareGroup)
 * @property {{rel: string, side: number, what: string}[]} only - What is in one of them alone
 * @property {Map<string, {name: string, said: (string|null)[], rels: string[]}>} attributes -
 *   The attributes that differ, those that differ in the same way as one
 * @property {string[]} timesOf - What was found of other times, in words
 * @property {Set<string>} timesUnread - The times that cannot be read, and in which file
 */

/** The comparison in the panel, or null. @type {Comparison|null} */
let _comparison = null;
/** What the panel shows of it. */
const _compareView = {
  tab: 'values', filter: '', under: '', order: { by: 'measure', down: true }, rows: COMPARE_ROWS, chosen: null,
  ofGroup: (() => { try { return localStorage.getItem(COMPARE_OF_KEY) === 'group'; } catch (e) { return false; } })()
};

/* ── places and names ───────────────────────────────────────────────────── */

/** The path in a file of a place told from where the comparison begins. */
function comparePath({ base }, rel) {
  return rel ? (base === '/' ? `/${rel}` : `${base}/${rel}`) : base;
}

/** What the two are called: by their files, or by their groups where it is one file, or both where neither tells them apart. */
function compareNames(sides) {
  const [a, b] = sides;
  if (a.base === b.base) return sides.map(({ fileKey }) => fileKey);
  if (a.fileKey === b.fileKey) return sides.map(({ base }) => base);
  return sides.map(({ fileKey, base }) => `${fileKey} ${base}`);
}

/* ── going through the two ──────────────────────────────────────────────── */

const COMPARE_STOPPED = new Error('stopped');

/** The files of a comparison that are not what they were when it began: closed, or read again under their names. */
function compareGone(job) {
  return job.sides.filter(({ fileKey }, i) => (loadedFiles[fileKey] || null) !== job.files[i]).map(({ fileKey }) => fileKey);
}

/** Let the page have its turn now and then; and stop, where that has been asked for or a file is gone. */
async function comparePause(job) {
  if (job.state === 'running' && compareGone(job).length) comparisonFollowsFiles();
  if (job.state !== 'running') throw COMPARE_STOPPED;
  if (performance.now() - job.turn < COMPARE_TURN_MS) return;
  showCompareProgress(job);
  await yieldForFrame();
  job.turn = performance.now();
  if (job.state !== 'running') throw COMPARE_STOPPED;
}

/** What is at a path of a side, a large file's group fetched first. */
async function compareNode({ fileKey }, path) {
  const file = loadedFiles[fileKey];
  const lazy = lazyStateOf(file);
  if (lazy) await lazy.ensureGroup(rbLazyDirname(path));
  return path === '/' ? file : FileService.get(file, path);
}

/** What a group holds, by name; in `cut` the error where that is not all, as in a damaged file. @returns {Promise<Map<string, Object|null>>} */
async function compareMembers(side, path) {
  const members = new Map();
  const lazy = lazyStateOf(loadedFiles[side.fileKey]);
  if (lazy) await lazy.ensureGroup(path);
  const group = await compareNode(side, path);
  for (const name of group.keys()) {
    let node = null;
    try { node = group.get(name); } catch (e) { ignoreFailure('compareMembers', e); }
    members.set(name, node);
  }
  members.cut = group.unlisted || '';
  return members;
}

/**
 * Where the group at a path leads, where it is a link to a place that is
 * compared anyway: told from where the comparison begins, so that the two
 * sides' can be the same.
 *
 * @returns {string|null} Null for anything else
 */
function compareLink({ base }, node, path) {
  const target = softLinkTarget(node, path);
  if (!target) return null;
  const place = rbLazyJoin(rbLazyDirname(path), target);
  if (base === '/') return place;
  return place === base ? '/' : place.startsWith(`${base}/`) ? place.slice(base.length) : null;
}

/** An object's attributes, but for a dimension scale's bookkeeping, which is of places in its file. */
function compareAttrs(node) {
  const attrs = getAllAttrs(node);
  for (const name of RB_PACKAGE_SKIP_ATTRS) delete attrs[name];
  return attrs;
}

/**
 * Whether two values are the same: the same number whatever type keeps it,
 * nothing (NaN) as nothing, one in a list of one as itself, and lists by
 * what is in them. A reference, which is a place in its own file, is taken
 * as the same as another.
 */
function sameValue(p, q) {
  if (p === q) return true;
  const list = (v) => v !== null && typeof v === 'object' && v.length !== undefined;
  if (list(p) && p.length === 1 && !list(q)) return sameValue(p[0], q);
  if (list(q) && q.length === 1 && !list(p)) return sameValue(p, q[0]);
  const number = (v) => typeof v === 'number' || typeof v === 'bigint';
  // (== is exact between a BigInt and a number, which === calls two kinds)
  if (number(p) && number(q)) return p == q || (Number.isNaN(p) && Number.isNaN(q));
  if (list(p) && list(q)) {
    if (p.length !== q.length) return false;
    for (let i = 0; i < p.length; i++) if (!sameValue(p[i], q[i])) return false;
    return true;
  }
  if (p && q && typeof p === 'object' && typeof q === 'object' && !list(p) && !list(q)) {
    return ('ref_data' in p && 'ref_data' in q) || attributeText(p) === attributeText(q);
  }
  return false;
}

/**
 * An attribute that differs, as the list has it for each of the two: its text,
 * and where that is alike, what is not. A long list is shown by its first
 * values: then how many it has, or the first that differs. '1' as text and 1
 * as a number: the text in quotes.
 *
 * @param {Object[]} attrs - The attributes of each
 * @param {string} name
 * @returns {(string|null)[]} Null where one has none
 */
function differingTexts(attrs, name) {
  const [p, q] = attrs.map(own => own[name]);
  const texts = attrs.map(own => (name in own ? attributeText(own[name]) : null));
  if (texts[0] === null || texts[0] !== texts[1]) return texts;
  const list = (v) => v !== null && typeof v === 'object' && v.length !== undefined;
  if (list(p) && list(q)) {
    if (p.length !== q.length) return [p, q].map(v => `${v.length} values`);
    const at = Array.from(p).findIndex((v, i) => !sameValue(v, q[i]));
    return [p, q].map(v => `${attributeText(v[at])} at ${at + 1}`);
  }
  return [p, q].map((v, i) => (typeof v === 'string' ? `“${v}”` : texts[i]));
}

/** Put down that an attribute, or something told as one, is not the same in the two; null where one has none. */
function noteAttribute(job, name, said, rel) {
  const key = JSON.stringify([name, said]);
  if (!job.attributes.has(key)) job.attributes.set(key, { name, said, rels: [] });
  job.attributes.get(key).rels.push(rel);
}

/** What a kind of object is called in the lists. */
function compareKind(node) {
  const words = { Group: 'a group', Dataset: 'a dataset', BrokenSoftLink: 'a broken link', ExternalLink: 'a link to another file', Datatype: 'a named type', Damaged: 'damaged' };
  return (node && words[node.type]) || 'unreadable';
}

/** A dataset's dimensions as text: 60 × 12, or how many values, where they are in a row. */
function compareSize(shape) {
  if (!shape) return 'no values';
  if (shape.length > 1) return shape.map(valuesCount).join(' × ');
  return !shape.length || Number(shape[0]) === 1 ? 'one value' : `${valuesCount(shape[0])} values`;
}

/** A dataset's type to tell it from another's: not how long its texts are, nor the order of its bytes. */
function compareType(dtype) {
  return JSON.stringify(dtype ?? null).replace(/[<>|=]/g, '').replace(/"S\d+"/g, '"S"');
}

/**
 * What is at one place in both: its attributes are compared at once, a group
 * is put down to be gone into, and a dataset to have its values compared.
 *
 * @param {Comparison} job
 * @param {string} rel - The place, told from where the comparison begins
 * @param {Object[]} nodes
 * @param {{attrs: Object[], above: string[][]}} group - The two groups they are in: their attributes, and the groups the walk is in
 * @param {Object[]} below - Where the groups to go into are put
 */
function comparePair(job, rel, nodes, group, below) {
  job.seen++;
  const damaged = nodes.flatMap((node, i) => (node && node.type === 'Damaged' ? [`${job.sides[i].fileKey}: damaged`] : []));
  if (damaged.length) {
    job.rows.push({ rel, why: 'unread', said: damaged });
    return;
  }
  const kinds = nodes.map(compareKind);
  if (kinds[0] !== kinds[1]) {
    job.rows.push({ rel, why: 'kind', said: kinds });
    return;
  }
  const [{ type }] = nodes.map(node => node || {});
  if (type !== 'Group' && type !== 'Dataset') {
    const leads = nodes.map(node => (!node ? '' : type === 'ExternalLink' ? `${node.filename}:${node.obj_path}` : type === 'BrokenSoftLink' ? String(node.target) : ''));
    if (leads[0] !== leads[1]) noteAttribute(job, 'Link', leads, rel);
    return;
  }

  const paths = job.sides.map(side => comparePath(side, rel));
  // (a link in both to the same place, which is compared where it is)
  const links = rel ? nodes.map((node, i) => compareLink(job.sides[i], node, paths[i])) : [null, null];
  if (links[0] !== null && links[0] === links[1]) return;

  const attrs = nodes.map(compareAttrs);
  // (of a damaged list none is given, and so none can be said to be missing)
  const unlisted = nodes.map((node, i) => (Object.keys(attrs[i]).length ? '' : unreadAttributes(node)));
  if (unlisted.some(Boolean)) {
    noteAttribute(job, 'All of them', attrs.map((own, i) => (unlisted[i] ? `(cannot be read: ${whyUnread(`HDF5: ${unlisted[i]}`)})` : Object.keys(own).join(', ') || 'none')), rel);
  } else {
    for (const name of new Set(attrs.flatMap(Object.keys))) {
      if (sameValue(attrs[0][name], attrs[1][name])) continue;
      noteAttribute(job, name, differingTexts(attrs, name), rel);
    }
  }
  if (type === 'Group') {
    const above = rel ? nodes.map((node, i) => walkInto(node, paths[i], group.above[i])) : paths.map(path => [path]);
    if (above.every(Boolean)) below.push({ rel, attrs, above });
    return;
  }

  if (compareType(nodes[0].dtype) !== compareType(nodes[1].dtype)) {
    noteAttribute(job, 'Data type', nodes.map(node => formatDataType(node.dtype, node.metadata, true)), rel);
  }
  // What an attribute of the dataset says, or else its group's (getAttrOrGroup)
  const told = attrs.map((mine, i) => {
    const own = paths[i].slice(paths[i].lastIndexOf('/') + 1).startsWith('_');
    const say = (name) => mine[name] ?? (own ? undefined : group.attrs[i][name]);
    return {
      series: isTruthyAttribute(say('time_dependent')), probabilistic: isTruthyAttribute(say('probabilistic')),
      columns: parseColumnsAttribute(say('columns')), unit: unitFrom(name => mine[name], say)
    };
  });
  job.pairs.push({ rel, nodes, told, counts: nodes.map(({ shape }) => (shape ? shape.reduce((n, d) => n * Number(d), 1) : 0)) });
}

/** Put down what is in one of the two alone: with how much there is below it, where it is a group. */
async function compareLone(job, side, rel, node) {
  let what = compareKind(node).replace(/^an? /, '');
  if (node && node.type === 'Dataset') what = `dataset, ${compareSize(node.shape)}`;
  if (node && node.type === 'Group') {
    const path = comparePath(job.sides[side], rel);
    const lazy = lazyStateOf(node);
    let below = 0;
    if (lazy) {
      below = lazyPathsUnder(lazy, path).size;
    } else {
      const stack = [{ node, path, above: [path] }];
      while (stack.length) {
        const at = stack.pop();
        for (const name of FileService.keys(at.node)) {
          await comparePause(job);
          below++;
          const child = FileService.get(at.node, name);
          const place = `${at.path}/${name}`;
          const above = child && child.type === 'Group' ? walkInto(child, place, at.above) : null;
          if (above) stack.push({ node: child, path: place, above });
        }
      }
    }
    what = below ? `group, ${valuesCount(below)} item${below === 1 ? '' : 's'} in it` : 'empty group';
  }
  job.only.push({ rel, side, what });
}

/** Go through the two from where they begin: every place that is in both, and the topmost of what is not. */
async function compareStructure(job) {
  const nodes = [];
  const attrs = [];
  for (const side of job.sides) {
    const node = await compareNode(side, side.base);
    if (!node) throw new Error(`There is no ${side.base} in ${side.fileKey}.`);
    if (node.type === 'Damaged') throw new Error(`${side.base} in ${side.fileKey} is damaged and cannot be read.`);
    nodes.push(node);
    const up = rbLazyDirname(side.base);
    attrs.push(up === '/' ? {} : compareAttrs(await compareNode(side, up)));
  }
  const stack = [];
  comparePair(job, '', nodes, { attrs, above: [[], []] }, stack);
  while (stack.length) {
    const group = stack.pop();
    const members = [];
    for (const side of job.sides) members.push(await compareMembers(side, comparePath(side, group.rel)));
    const below = [];
    const cut = job.sides.flatMap((side, i) => (members[i].cut ? `${side.fileKey}: not all that it holds can be listed, ${whyUnread(members[i].cut)}` : []));
    if (cut.length) job.rows.push({ rel: group.rel, why: 'unread', said: cut });
    for (const name of new Set(members.flatMap(m => [...m.keys()]))) {
      await comparePause(job);
      const rel = group.rel ? `${group.rel}/${name}` : name;
      const here = members.map(m => m.has(name));
      if (here[0] && here[1]) comparePair(job, rel, members.map(m => m.get(name)), group, below);
      // (where the other's list is not whole, it may have it as well)
      else if (!members[here[0] ? 1 : 0].cut) await compareLone(job, here[0] ? 0 : 1, rel, members[here[0] ? 0 : 1].get(name));
    }
    stack.push(...below.reverse());
  }
}

/* ── their values ───────────────────────────────────────────────────────── */

/** The values of some datasets of a side, in their order; an Error for one that cannot be read. */
async function compareRead({ fileKey }, nodes) {
  const file = loadedFiles[fileKey];
  const lazy = lazyStateOf(file);
  if (lazy) {
    const paths = nodes.map(node => node.path);
    const { values, errors } = await lazy.call('values', { fid: lazy.fid, paths });
    return nodes.map((node) => {
      const { path, metadata } = node;
      return path in errors ? new Error(errors[path]) : unpackedValues(node, storedValues({ metadata, value: values[path] }));
    });
  }
  const read = [];
  for (const node of nodes) {
    try {
      const plugins = rbPluginsOf([node]);
      if (plugins) await plugins;
      read.push(datasetValues(node));
    } catch (e) {
      read.push(e instanceof Error ? e : new Error(String(e)));
    }
  }
  return read;
}

/** What was read of a dataset, as a list: none, or one, or many. One number that is kept in 32 bits is as a list of such (compareNumbers). */
function compareList(values, node = null) {
  if (values === null || values === undefined) return [];
  if (typeof values === 'object' && values.length !== undefined) return values;
  return node && /^[<>|=]?f$/.test(String(node.dtype)) && Math.fround(values) === values ? Float32Array.of(values) : [values];
}

/** The times of what is below a side's topmost group (timePathFor), read once; null where it has none, and `unread` where they cannot be read. */
async function compareTimes(job, i, path) {
  const top = path.split('/').filter(Boolean)[0] || '';
  const times = job.times[i];
  if (!times.has(top)) {
    const { fileKey } = job.sides[i];
    const file = loadedFiles[fileKey];
    const place = timePathFor(file, path);
    const node = FileService.get(file, place);
    let found = null;
    if (node && node.type === 'Dataset') {
      const [values] = await compareRead(job.sides[i], [node]);
      found = values instanceof Error ? 'unread'
        : { values: compareList(values), unit: attributeText(ownUnitOf(node) ?? ''), each: isTruthyAttribute(getAttr(node, 'probabilistic')) };
    } else if (node && node.type === 'Damaged') {
      found = 'unread';
    }
    if (found === 'unread') job.timesUnread.add(`${place} in ${fileKey}`);
    times.set(top, found);
  }
  return times.get(top);
}

/** Whether two files' times are the same times. */
function sameTimes(a, b) {
  if (!a || !b) return a === b;
  if (a.values.length !== b.values.length) return false;
  for (let i = 0; i < a.values.length; i++) {
    const p = Number(a.values[i]), q = Number(b.values[i]);
    if (p !== q && !(Number.isNaN(p) && Number.isNaN(q)) && !(Math.abs(p - q) <= COMPARE_SAME_TIME * Math.max(Math.abs(p), Math.abs(q)))) return false;
  }
  return true;
}

/**
 * How the numbers of two datasets of one size differ. A number kept in fewer
 * digits in one of them (32 bits) is the same when it is the nearest there is.
 *
 * @param {ArrayLike<number|bigint>} a
 * @param {ArrayLike<number|bigint>} b
 * @returns {{differ: number, missing: number, most: number|null, largest: number, at: number}} How many differ, and of
 *   those how many are no number in one of the two; the greatest difference, null where there is none to measure, the
 *   greatest size of a value in either, and where the difference is
 */
function compareNumbers(a, b) {
  const as = (a instanceof Float32Array) !== (b instanceof Float32Array) ? Math.fround : Number;
  let differ = 0, missing = 0, most = 0, at = -1, largest = 0, gap = -1;
  for (let i = 0; i < a.length; i++) {
    const p = as(a[i]), q = as(b[i]);
    const size = Math.max(Math.abs(p), Math.abs(q));
    if (size < Infinity) {
      if (size > largest) largest = size;
      // (whole numbers of 64 bits can be too great for a number to tell them apart, or how far apart they are)
      const long = size > Number.MAX_SAFE_INTEGER && typeof a[i] === 'bigint' && typeof b[i] === 'bigint';
      const by = Math.abs(long ? Number(a[i] - b[i]) : p - q);
      if (!by) continue;
      differ++;
      if (by > most) { most = by; at = i; }
      continue;
    }
    // One of the two at least is no number, or without end
    if (p === q || (Number.isNaN(p) && Number.isNaN(q))) continue;
    for (const v of [Math.abs(p), Math.abs(q)]) if (v < Infinity && v > largest) largest = v;
    differ++;
    missing++;
    if (gap < 0) gap = i;
  }
  return { differ, missing, most: at < 0 ? null : most, largest, at: at < 0 ? gap : at };
}

/** The same of values that are not numbers: how many are not the same, and the first of them. */
function compareOthers(a, b) {
  let differ = 0, at = -1;
  for (let i = 0; i < a.length; i++) {
    if (sameValue(a[i], b[i])) continue;
    differ++;
    if (at < 0) at = i;
  }
  return { differ, missing: 0, most: null, largest: 0, at };
}

/** The mean of the numbers there are among some values; NaN where there is none. */
function meanOfNumbers(list, from, count) {
  let sum = 0, n = 0;
  for (let i = from; i < from + count; i++) {
    const v = Number(list[i]);
    if (Number.isFinite(v)) { sum += v; n++; }
  }
  return n ? sum / n : NaN;
}

/**
 * The line over time a chart draws of a dataset: its values, or the mean of
 * its realisations, or the column of the file's that is their mean. Null for
 * what is not one line: several columns of other things, or realisations
 * that each have their own times.
 *
 * @param {{series: boolean, probabilistic: boolean, columns: string[]}} told
 * @param {ArrayLike} list
 * @param {number[]|null} shape
 * @param {Object|null} times
 * @returns {{t: ArrayLike, v: Float64Array, mean: boolean}|null}
 */
function compareLine({ series, probabilistic, columns }, list, shape, times) {
  const rows = series && shape && shape.length ? Number(shape[0]) : 0;
  if (!rows || !times || times.each || times.values.length !== rows) return null;
  const cols = list.length / rows;
  const kept = cols > 1 && columns.length === cols ? columns.findIndex(name => name.toLowerCase() === 'mean') : -1;
  if (cols !== 1 && kept < 0 && !probabilistic) return null;
  const v = new Float64Array(rows);
  for (let i = 0; i < rows; i++) {
    v[i] = cols === 1 ? Number(list[i]) : kept >= 0 ? Number(list[i * cols + kept]) : meanOfNumbers(list, i * cols, cols);
  }
  return { t: times.values, v, mean: cols > 1 };
}

/**
 * How far apart two lines are at most, and when, each straight from point to
 * point: over the times that both have. Where a line has two values at one
 * time, as on the two sides of a switch, it steps there; what one has before
 * a step is held against what the other has before it, and not after. A
 * point without a number leaves a gap, which counts where the other line has
 * none.
 *
 * @param {{t: ArrayLike, v: Float64Array}} p
 * @param {{t: ArrayLike, v: Float64Array}} q
 * @param {number} near - A distance no greater than this is none
 * @returns {{most: number|null, time: number, there: number[], missing: number}|null} The points that are missing in
 *   one; the first of them, where there is no distance to measure. Null where they have no time in common
 */
function compareLines(p, q, near) {
  let found = null, gap = null;
  const gaps = new Set();
  const at = (line, i, time) => {
    const from = Number(line.t[i]), to = Number(line.t[i + 1]);
    return time === from ? line.v[i] : time === to ? line.v[i + 1] : line.v[i] + (line.v[i + 1] - line.v[i]) * ((time - from) / (to - from));
  };
  for (let i = 0, j = 0; i < p.v.length - 1 && j < q.v.length - 1;) {
    const ends = [Number(p.t[i + 1]), Number(q.t[j + 1])];
    const from = Math.max(Number(p.t[i]), Number(q.t[j])), to = Math.min(...ends);
    // (a stretch no longer than two times may be apart and be the same is none)
    if (to - from > COMPARE_SAME_TIME * Math.max(Math.abs(from), Math.abs(to))) {
      for (const time of [from, to]) {
        const there = [at(p, i, time), at(q, j, time)];
        const by = Math.abs(there[0] - there[1]);
        if (by < Infinity) {
          if (!found || by > Math.max(near, found.most)) found = { most: by > near ? by : 0, time, there };
          continue;
        }
        [[p, i], [q, j]].forEach(([line, k], side) => {
          if (Number.isFinite(there[side]) || !Number.isFinite(there[1 - side])) return;
          const point = [k, k + 1].find(n => Number(line.t[n]) === time);
          if (point === undefined) return;
          gaps.add(`${side} ${point}`);
          if (!gap) gap = { most: null, time, there };
        });
      }
    }
    if (ends[0] <= ends[1]) i++;
    if (ends[1] <= ends[0]) j++;
  }
  const said = found && found.most ? found : gap || found;
  return said && { ...said, missing: gaps.size };
}

/**
 * The greatest value of a dataset, and when it is: of a line, its peak; of
 * realisations of one value, their mean; else of all there is.
 *
 * @returns {{value: number, time: number|null, mean: boolean}|null}
 */
function compareGreatest(line, { series, probabilistic }, list, shape, times) {
  const rows = series && shape && shape.length ? Number(shape[0]) : 0;
  if (!line && probabilistic && !rows && list.length > 1) {
    const mean = meanOfNumbers(list, 0, list.length);
    return Number.isNaN(mean) ? null : { value: mean, time: null, mean: true };
  }
  const values = line ? line.v : list;
  let best = null, at = -1;
  for (let i = 0; i < values.length; i++) {
    const v = Number(values[i]);
    if (Number.isFinite(v) && (best === null || v > best)) { best = v; at = i; }
  }
  if (best === null) return null;
  const each = !!(times && times.each);
  return { value: best, time: compareTimeAt(times, rows, each ? at : Math.floor(at / (values.length / (rows || 1))), each), mean: !!line && line.mean };
}

/** The time of a row of a series, or of a value of its own time; null where there is none to give. */
function compareTimeAt(times, rows, at, each) {
  if (!times || !rows || (!each && times.values.length !== rows) || at >= times.values.length) return null;
  const time = Number(times.values[at]);
  return Number.isFinite(time) ? time : null;
}

/**
 * Two datasets held against each other.
 *
 * @param {Comparison} job
 * @param {Object} pair - From comparePair
 * @param {Array} read - The values of the two (compareRead)
 * @param {(Object|string|null)[]} times - The times of the two, for series (compareTimes)
 * @returns {Object|null} A row for the list; null where they are the same
 */
function compareDatasets(job, { rel, nodes, told, counts }, read, times) {
  // (where one's times cannot be read, nobody knows that they are others: value by value, at the times of the other)
  if (times.includes('unread')) {
    const known = times.find(t => t && t !== 'unread') || null;
    times = [known, known];
  }
  const unread = read.flatMap((values, i) => (values instanceof Error ? [`${job.sides[i].fileKey}: its values cannot be read, ${whyUnread(values)}`] : []));
  if (unread.length) return { rel, why: 'unread', said: unread };

  const lists = read.map((values, i) => compareList(values, nodes[i]));
  const kinds = lists.map(list => (!list.length ? null : ['number', 'bigint'].includes(typeof list[0]) ? 'number'
    : list[0] && typeof list[0] === 'object' && 'ref_data' in list[0] ? 'reference' : 'other'));
  if (kinds.includes('reference')) { job.references++; return null; }

  const shapes = nodes.map(node => node.shape);
  const long = shapes.map(shape => (shape ? shape.map(Number).filter(d => d !== 1) : null));
  const series = told.some(t => t.series);
  const row = { rel, why: null, of: counts[0], unit: attributeText(told[0].unit ?? told[1].unit ?? ''), timeUnit: series && times[0] ? times[0].unit : '' };
  if (kinds[0] && kinds[1] && kinds[0] !== kinds[1]) {
    return { ...row, why: 'type', said: nodes.map(node => formatDataType(node.dtype, node.metadata, true)) };
  }
  const numbers = kinds[0] === 'number' && kinds[1] === 'number';
  const lines = numbers ? lists.map((list, i) => compareLine(told[i], list, shapes[i], times[i])) : [null, null];
  if (numbers) row.greatest = lists.map((list, i) => compareGreatest(lines[i], told[i], list, shapes[i], times[i]));
  const most = (values) => { let n = 0; for (let i = 0; i < values.length; i++) { const v = Math.abs(Number(values[i])); if (v > n && v < Infinity) n = v; } return n; };
  const seen = (largest) => {
    row.largest = largest;
    const group = compareGroup(row);
    if (!(job.greatest.get(group) >= largest)) job.greatest.set(group, largest);
  };

  const sameSize = JSON.stringify(long[0]) === JSON.stringify(long[1]);
  if (series && !sameTimesOf(job, times)) {
    // (years are not held against seconds)
    if (lines[0] && lines[1] && times[0].unit === times[1].unit) {
      seen(Math.max(most(lines[0].v), most(lines[1].v)));
      const near = lists.some(list => list instanceof Float32Array) ? COMPARE_SAME_LINE_32 : COMPARE_SAME_LINE;
      const apart = compareLines(...lines, near * row.largest);
      if (apart) return apart.most || apart.missing ? { ...row, ...apart, line: true } : null;
    }
    return { ...row, why: 'times', said: shapes.map(compareSize) };
  }
  if (!sameSize) {
    if (numbers) seen(Math.max(...lists.map(most)));
    return { ...row, why: 'size', said: shapes.map(compareSize) };
  }

  const [a, b] = lists;
  const found = numbers ? compareNumbers(a, b) : compareOthers(a, b);
  if (numbers) seen(found.largest);
  if (!found.differ) return null;
  Object.assign(row, { differ: found.differ, missing: found.missing, most: found.most, there: [a[found.at], b[found.at]] });
  // Where in the dataset that is: a place in each of its dimensions
  let rest = found.at;
  row.place = (long[0].length ? long[0] : [1]).slice().reverse().map((d) => { const i = rest % d; rest = (rest - i) / d; return i; }).reverse();
  const each = !!(times[0] && times[0].each);
  const rows = series && shapes[0] && shapes[0].length ? Number(shapes[0][0]) : 0;
  row.time = compareTimeAt(times[0], rows, each ? found.at : Math.floor(found.at / (a.length / (rows || 1))), each);
  row.realisations = told[0].probabilistic;
  return row;
}

/** Which group's greatest value a dataset is held against: that of the group it is in, among those of its unit. */
function compareGroup({ rel, unit }) {
  return JSON.stringify([rel.slice(0, Math.max(0, rel.lastIndexOf('/'))), unit]);
}

/** sameTimes, asked once for each two lists of times; those that differ are put down in words: how many there are, and which both have. */
function sameTimesOf(job, times) {
  let known = job.timesTold.find(t => t.times[0] === times[0] && t.times[1] === times[1]);
  if (!known) {
    known = { times, same: sameTimes(...times) };
    job.timesTold.push(known);
    if (!known.same) {
      const count = (t) => (t ? valuesCount(t.values.length) : 'no');
      const many = count(times[0]) === count(times[1]) ? `${count(times[0])} points in each, but not the same` : `${count(times[0])} points and ${count(times[1])}`;
      const units = times.map(t => (t ? t.unit : ''));
      // Which times are in both, where not all are
      const ends = times.map(t => (t && !t.each && t.values.length ? [Number(t.values[0]), Number(t.values[t.values.length - 1])] : null));
      let both = '';
      if (units[0] !== units[1] && times[0] && times[1]) both = `, in ${units.map(unit => unit || 'no unit').join(' and in ')}`;
      else if (ends[0] && ends[1] && (ends[0][0] !== ends[1][0] || ends[0][1] !== ends[1][1])) {
        const [from, to] = [Math.max(ends[0][0], ends[1][0]), Math.min(ends[0][1], ends[1][1])];
        both = from < to ? `, ${compareFigure(from, 6)} to ${compareFigure(to, 6)}${units[0] ? ` ${units[0]}` : ''} in both` : ', none in both';
      }
      job.timesOf.push(many + both);
    }
  }
  return known.same;
}

/** Hold every two datasets against each other. */
async function compareAllValues(job) {
  let next = 0;
  while (next < job.pairs.length) {
    await comparePause(job);
    const batch = [];
    let values = 0;
    while (next < job.pairs.length && batch.length < COMPARE_BATCH_DATASETS && values < COMPARE_BATCH_VALUES) {
      const pair = job.pairs[next++];
      if (Math.max(...pair.counts) > COMPARE_VALUES_MAX) {
        job.rows.push({ rel: pair.rel, why: 'large', said: pair.nodes.map(node => compareSize(node.shape)) });
        job.done++;
        continue;
      }
      batch.push(pair);
      values += pair.counts[0] + pair.counts[1];
    }
    const read = [];
    for (const i of [0, 1]) read.push(batch.length ? await compareRead(job.sides[i], batch.map(pair => pair.nodes[i])) : []);
    for (const [n, pair] of batch.entries()) {
      await comparePause(job);
      const times = [null, null];
      if (pair.told.some(t => t.series)) {
        for (const i of [0, 1]) times[i] = await compareTimes(job, i, comparePath(job.sides[i], pair.rel));
      }
      const row = compareDatasets(job, pair, [read[0][n], read[1][n]], times);
      if (row) job.rows.push(row);
      else job.same++;
      job.done++;
      pair.nodes = null;   // (done with: a results file has thousands)
    }
  }
}

/**
 * How much two datasets differ, as a share of the greatest value of the
 * dataset or of its group: by their greatest difference or, where their
 * values cannot be held against each other, by their greatest values.
 *
 * @returns {number|null} Null for what cannot be measured
 */
function compareShare(job, row, ofGroup) {
  const [a, b] = row.greatest || [];
  const most = row.most ?? (row.why && a && b ? Math.abs(b.value - a.value) : null);
  const whole = ofGroup ? job.greatest.get(compareGroup(row)) : row.largest;
  return most === null || !(whole > 0) ? null : most / whole;
}

/**
 * Compare two sides, and show how it goes in the panel.
 *
 * @param {CompareSide[]} sides
 * @param {boolean} [asked=false] - Whether to begin though a large file has to be read for it
 * @returns {Promise<void>} When it is done, or has been stopped
 */
async function startComparison(sides, asked = false) {
  stopComparison();
  const was = _comparison;
  // (of something else: the lists from their beginning)
  if (!was || !sides.every(({ fileKey, base }) => was.sides.some(side => side.fileKey === fileKey && side.base === base))) {
    Object.assign(_compareView, { tab: 'values', filter: '' });
  }
  const files = sides.map(({ fileKey }) => loadedFiles[fileKey] || null);
  const job = _comparison = {
    sides, files, state: 'running', note: '', seen: 0, listed: false, pairs: [], done: 0, same: 0, references: 0, rows: [], greatest: new Map(), only: [],
    attributes: new Map(), times: [new Map(), new Map()], timesTold: [], timesOf: [], timesUnread: new Set(),
    turn: performance.now()
  };
  Object.assign(_compareView, { rows: COMPARE_ROWS, chosen: null });
  const [a, b] = sides;
  if (files.some(file => !file) || (a.fileKey === b.fileKey && a.base === b.base)) {
    Object.assign(job, { state: 'failed', note: 'Choose two different files.' });
  } else if (!asked && files.some(file => lazyStateOf(file))) {
    job.state = 'ready';
  }
  showComparison();
  if (job.state !== 'running') return;
  try {
    await compareStructure(job);
    job.listed = true;
    await compareAllValues(job);
    if (job.state === 'running') {
      job.state = 'done';
      const counts = compareCounts(job);
      if (!counts[_compareView.tab]) _compareView.tab = COMPARE_TABS.map(({ key }) => key).find(key => counts[key]) || 'values';
    }
  } catch (e) {
    if (compareGone(job).length) {
      if (_comparison === job) comparisonFollowsFiles();
    } else if (e !== COMPARE_STOPPED) {
      kvotWarn('compare:', e);
      Object.assign(job, { state: 'failed', note: e && e.message ? e.message : String(e) });
    }
  }
  if (_comparison === job) showComparison();
}

/** Stop a comparison under way; what it has found so far stays. */
function stopComparison() {
  if (_comparison && _comparison.state === 'running') _comparison.state = 'stopped';
}

/** The files open or ticked have changed (updateTabs): the lists of them, and a comparison of one that is gone. */
function comparisonFollowsFiles() {
  const button = document.getElementById('compareBtn');
  if (button) button.hidden = getEnabledFiles().length < 2;
  const job = _comparison;
  if (!job) return;
  const [name] = compareGone(job);
  if (name !== undefined) {
    // (told of what it was of: a file closed takes nothing off the lists, but its names go nowhere)
    Object.assign(job, { state: 'old', note: loadedFiles[name] ? `${name} has been read again since.` : `${name} has been closed since.` });
  }
  showComparison();
}

/* ── in words ───────────────────────────────────────────────────────────── */

/** A number to read beside others: three digits, or as many as asked for, and no row of zeros after them. */
function compareFigure(v, digits = 3) {
  const near = Number(Number(v).toPrecision(digits));
  return Math.abs(near) >= 1e6 && near !== Infinity && near !== -Infinity ? near.toExponential().replace('e+', 'e') : valuesShort(near);
}

/** How one value became another: in per cent, or by what factor where that says more. */
function compareChange(from, to) {
  if (from === to) return 'the same';
  if (from === 0) return 'from 0';
  const ratio = to / from;
  if (ratio >= 10) return `× ${compareFigure(ratio)}`;
  if (ratio > 0 && ratio <= 0.1) return `÷ ${compareFigure(1 / ratio)}`;
  const percent = 100 * (to - from) / Math.abs(from);
  return `${percent > 0 ? '+' : '−'}${compareFigure(Math.abs(percent))} %`;
}

/** The change in per cent, for a file; empty where the first is 0. */
function comparePercent(from, to) {
  return from ? 100 * (to - from) / Math.abs(from) : from === to ? 0 : '';
}

/** A value of a dataset in a few words. */
function compareText(value) {
  if (typeof value === 'number') return compareFigure(value, 4);
  const text = valuesText(value);
  return typeof value === 'string' ? `“${text.length > 24 ? `${text.slice(0, 23)}…` : text}”` : text.length > 40 ? `${text.slice(0, 39)}…` : text;
}

/**
 * Where the greatest difference is, in words: a time, and in full the
 * realisation or the column too; or a place in each dimension, from 1.
 */
function comparePlace(row, full = false) {
  if (!row.place && !row.line) return '';
  if (row.time !== null) {
    const beside = full && row.place ? row.place.slice(1).map(i => valuesCount(i + 1)).join(', ') : '';
    const what = row.realisations ? 'realisation' : 'column';
    return `at ${compareFigure(row.time, 4)}${row.timeUnit ? ` ${row.timeUnit}` : ''}${beside ? `, ${what} ${beside}` : ''}`;
  }
  return row.of > 1 ? `at ${row.place.map(i => valuesCount(i + 1)).join(', ')}` : '';
}

/** What a row says of how two datasets differ: in short, and under it. @returns {string[]} */
function compareSaid(row, share) {
  switch (row.why) {
    case 'kind': return ['another kind', row.said.join(' / ')];
    case 'type': return ['another type', row.said.join(' / ')];
    case 'size': return ['another size', row.said.join(' / ')];
    case 'times': return ['other times', row.said.join(' / ')];
    case 'large': return ['not read', `${row.said[0]}: too large`];
    case 'unread': return ['not read', row.said.join('; ')];
  }
  const missing = row.missing ? `${valuesCount(row.missing)} missing in one` : '';
  if (row.most === null) {
    return [missing || (row.of > 1 ? `${valuesCount(row.differ)} of ${valuesCount(row.of)}` : 'another value'),
            missing ? comparePlace(row) : `${row.there.map(compareText).join(' → ')} ${comparePlace(row)}`.trim()];
  }
  return [`${compareFigure(100 * share)} %`, [comparePlace(row), missing].filter(Boolean).join('; ')];
}

/** What came of it, in a sentence or two. */
function compareSummary(job) {
  const [first, second] = compareNames(job.sides);
  const sets = (n) => `${valuesCount(n)} dataset${n === 1 ? '' : 's'}`;
  const only = [0, 1].map(side => job.only.filter(it => it.side === side).length);
  const unlike = job.rows.filter(row => row.why === 'kind').length;
  const unread = job.rows.filter(row => row.why === 'unread' || row.why === 'large').length;
  const differ = job.rows.length - unlike - unread;
  if (job.state === 'done' && !job.rows.length && !job.only.length && !job.attributes.size) {
    return `They are the same: ${sets(job.pairs.length)}, with the same values and the same attributes.`;
  }
  const parts = [`${sets(job.pairs.length)} in both: ${valuesCount(job.same)} with the same values, ${valuesCount(differ)} that ${differ === 1 ? 'differs' : 'differ'}.`];
  if (job.state === 'stopped') parts[0] = `Stopped after ${valuesCount(job.done)} of ${sets(job.pairs.length)} in both: ${valuesCount(job.same)} with the same values, ${valuesCount(differ)} that differ.`;
  if (unread) parts.push(`${valuesCount(unread)} ${unread === 1 ? 'was' : 'were'} not read, too large or damaged, and not compared.`);
  if (unlike) parts.push(`${valuesCount(unlike)} ${unlike === 1 ? 'is' : 'are'} a group in one and something else in the other.`);
  if (only[0]) parts.push(`${valuesCount(only[0])} only in ${first}.`);
  if (only[1]) parts.push(`${valuesCount(only[1])} only in ${second}.`);
  if (job.timesOf.length) parts.push(`Their times differ (${job.timesOf.join('; ')}), so what varies over time is compared by the straight lines between the time points.`);
  if (job.timesUnread.size) parts.push(`${[...job.timesUnread].join(' and ')} cannot be read, so what varies over ${job.timesUnread.size === 1 ? 'it' : 'them'} is compared value by value, in order.`);
  if (job.references) parts.push(`${sets(job.references)} of references ${job.references === 1 ? 'is' : 'are'} left out.`);
  return parts.join(' ');
}

/* ── what the lists show ────────────────────────────────────────────────── */

/** The rows of a list that a filter and a limit leave, in an order: of the open list, as its reader has set them. */
function compareShown(job, { tab, filter, under, order, ofGroup } = _compareView) {
  const wanted = filter.trim() ? wildcardToRegex(filter.trim().replace(/^\/+/, '')) : null;
  const named = (rel) => !wanted || wanted.test(rel);
  const byPath = (a, b) => a.rel.localeCompare(b.rel, 'en', { numeric: true });
  if (tab === 'only') return job.only.filter(it => named(it.rel)).sort((a, b) => a.side - b.side || byPath(a, b));
  if (tab === 'attributes') {
    return [...job.attributes.values()]
      .map(it => ({ ...it, rels: it.rels.filter(rel => named(rel) || (wanted && wanted.test(it.name))) }))
      .filter(it => it.rels.length)
      .sort((a, b) => b.rels.length - a.rels.length || a.name.localeCompare(b.name));
  }
  const least = typedNumber(under);
  const change = ({ greatest: [a, b] = [] }) => (a && b ? Math.abs(a.value === b.value ? 0 : a.value ? comparePercent(a.value, b.value) : Infinity) : -1);
  const rows = job.rows.filter(row => named(row.rel)).map(row => ({ ...row, share: compareShare(job, row, ofGroup), change: change(row) }))
    // (its greatest value counts as much as any other, where a difference is held against that)
    .filter(row => !(least > 0) || row.share === null || row.missing || 100 * row.share >= least || (!ofGroup && row.change >= least));
  const way = order.down ? -1 : 1;
  const key = { measure: row => row.share ?? Infinity, change: row => row.change, rel: () => 0 }[order.by];
  return rows.sort((a, b) => { const [p, q] = [key(a), key(b)]; return (p === q ? 0 : way * (p - q)) || (order.by === 'rel' ? way : 1) * byPath(a, b); });
}

/** A list as a table for a file or the clipboard: every row, with every digit. @returns {Array[]} */
function compareTable(job, view = _compareView) {
  const { tab } = view;
  const names = compareNames(job.sides);
  const rows = compareShown(job, view);
  const path = (rel) => comparePath(job.sides[0], rel);
  if (tab === 'only') return [['Path', 'Only in', 'What'], ...rows.map(it => [comparePath(job.sides[it.side], it.rel), names[it.side], it.what])];
  if (tab === 'attributes') {
    return [['Attribute', `In ${names[0]}`, `In ${names[1]}`, 'Path'],
            ...rows.flatMap(it => it.rels.map(rel => [it.name, it.said[0] ?? '', it.said[1] ?? '', path(rel)]))];
  }
  const timeUnit = [...new Set(rows.map(row => row.timeUnit).filter(Boolean))].join(', ');
  const time = (word) => (timeUnit ? `${word} (${timeUnit})` : word);
  return [
    ['Path', 'Unit', 'How they differ', 'Values that differ', 'Values', 'Greatest difference', '% of its greatest value', '% of its group’s greatest value', time('Time of it'), 'Place of it',
     `There in ${names[0]}`, `There in ${names[1]}`, `Greatest value in ${names[0]}`, time('Time of it'), `Greatest value in ${names[1]}`, time('Time of it'), 'Change of the greatest value, %'],
    ...rows.map((row) => {
      const [a, b] = row.greatest || [];
      const share = (ofGroup) => { const part = compareShare(job, row, ofGroup); return part === null ? '' : 100 * part; };
      return [path(row.rel), row.unit || '', row.why || row.most === null ? compareSaid(row, null).filter(Boolean).join(': ') : row.line ? 'other values, by the lines' : 'other values',
              row.differ ?? '', row.of ?? '', row.most ?? '', share(false), share(true), row.time ?? '', row.place && row.of > 1 ? row.place.map(i => i + 1).join(' ') : '',
              ...(row.there || ['', '']).map(v => (typeof v === 'number' ? v : valuesText(v))),
              a ? a.value : '', a ? a.time ?? '' : '', b ? b.value : '', b ? b.time ?? '' : '', a && b ? comparePercent(a.value, b.value) : ''];
    })
  ];
}

/** What a file of a comparison is called: by the two compared. */
function compareFileName({ sides }) {
  const names = [...new Set(sides.map(({ fileKey, base }) => [fileStem(fileKey), ...base.split('/').filter(Boolean).slice(-1)].join('_')))];
  return `compare_${names.join('_and_')}`.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 120);
}

/** The whole comparison as a workbook: what was compared and what came of it, and a sheet for each list. */
async function saveComparisonAsExcel(job) {
  try {
    const name = compareFileName(job);
    const xlsx = new (await workbookWriter())(`${name}.xlsx`);
    const { headerFormat, labelFormat, valueFormat, titleFormat } = makeDatasetExcelFormats(xlsx);
    const S = 'Summary';
    writeCell(xlsx, 0, 0, 'What differs between two files', titleFormat, S);
    const facts = [
      ...job.sides.flatMap(({ fileKey, base }, i) => [[`${['First', 'Second'][i]} file`, fileKey], [`${['First', 'Second'][i]} path`, base]]),
      ['Result', compareSummary(job)],
      ['How they differ', 'The greatest difference between two values of one place, as a share of the greatest value in either, of the dataset or of the group it is in. Series of other times are held against each other by the straight lines between their time points. The greatest value of a series is that of the line its chart draws: of realisations, their mean.'],
      ['Date', new Date().toISOString()]
    ];
    facts.forEach(([label, text], i) => {
      writeCell(xlsx, 2 + i, 0, label, labelFormat, S);
      writeCell(xlsx, 2 + i, 1, text, valueFormat, S);
    });
    xlsx.setColumn(0, 0, 18, null, {}, S);
    xlsx.setColumn(1, 1, 110, null, {}, S);
    for (const { key, label } of COMPARE_TABS) {
      const [heads, ...rows] = compareTable(job, { tab: key, filter: '', under: '', order: { by: 'measure', down: true }, ofGroup: false });
      heads.forEach((text, j) => {
        writeCell(xlsx, 0, j, text, headerFormat, label);
        xlsx.setColumn(j, j, j ? Math.min(40, Math.max(14, text.length + 2)) : 60, null, {}, label);
      });
      rows.slice(0, 1e6).forEach((cells, i) => cells.forEach((cell, j) => { if (cell !== '') writeCell(xlsx, 1 + i, j, cell, null, label); }));
      xlsx.freezePanes(label, 1, 1);
    }
    saveFileAs(await xlsx.save(), `${name}.xlsx`);
  } catch (e) {
    reportFailure('saveComparisonAsExcel', e, { userMessage: 'The Excel file could not be created' });
  }
}

/**
 * What the tree's menu offers to compare: two groups, or two datasets,
 * where those are what is selected; else what is at a row's path in two of
 * the files ticked, its own and the first other that has it.
 *
 * @param {HTMLElement} row
 * @returns {{text: string, title: string, sides: CompareSide[]}|null}
 */
function compareOffer(row) {
  const ticked = getEnabledFiles();
  const { mode, items } = selectionNow();
  if (items.length === 2 && (mode === 'groups' || mode === 'multi')) {
    const what = mode === 'groups' ? 'groups' : 'datasets';
    return { text: `Compare the two ${what}…`, title: `What differs between the two ${what} selected`,
             sides: items.map(({ path, fileKey }) => ({ fileKey: fileKey || ticked[0], base: path })) };
  }
  const { path, fileKey } = rowItem(row);
  const having = ticked.filter(key => checkIfPathExistsInFile(key, path));
  const own = fileKey || having[0];
  const other = having.find(key => key !== own);
  if (!other || !having.includes(own)) return null;
  return {
    text: fileKey ? `Compare with ${other}…` : 'Compare between the files…',
    title: path === '/' ? 'What differs between the two files' : `What differs between the two files in this ${row.classList.contains('group') ? 'group' : 'dataset'}`,
    sides: ticked.filter(key => key === own || key === other).map(key => ({ fileKey: key, base: path }))
  };
}

/* ── the panel ──────────────────────────────────────────────────────────── */

const COMPARE_TABS = [
  { key: 'values', label: 'Values', none: 'Every dataset in both holds the same values.' },
  { key: 'only', label: 'In one only', none: 'Nothing is in one of them alone.' },
  { key: 'attributes', label: 'Attributes', none: 'Every attribute is the same in both.' }
];

/** The panel, made the first time it is opened. */
function comparePanel() {
  let panel = document.getElementById('comparePanel');
  if (panel) return panel;
  const button = (cls, text, title, action) => {
    const b = _el('button', cls, text);
    b.type = 'button';
    b.title = title;
    b.addEventListener('click', action);
    return b;
  };
  panel = _el('aside', 'panel rb-compare');
  panel.id = 'comparePanel';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', 'What differs between two files');
  panel.tabIndex = -1;
  panel.hidden = true;

  const head = _el('div', 'rb-help-head');
  const close = button('rb-help-close', '×', 'Close (Esc)', () => closeComparison(true));
  close.setAttribute('aria-label', 'Close the comparison');
  head.append(_el('h3', '', 'What differs'), close);

  const setup = _el('div', 'rb-compare-setup');
  const select = (id, label) => {
    const box = _el('select', 'rb-compare-file');
    box.id = id;
    box.setAttribute('aria-label', label);
    box.addEventListener('change', () => compareChosen());
    return box;
  };
  const swap = button('rb-compare-swap', '⇄', 'Change places: which is the first and which the second', () => {
    if (_comparison) startComparison(_comparison.sides.slice().reverse(), true);
  });
  swap.setAttribute('aria-label', 'Change places');
  setup.append(select('compareFirst', 'The first'), swap, select('compareSecond', 'The second'), _el('div', 'rb-compare-within'));

  const status = _el('div', 'rb-compare-status');
  status.setAttribute('role', 'status');

  const tabs = _el('div', 'rb-compare-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'What differs');
  for (const { key } of COMPARE_TABS) {
    const tab = button('rb-compare-tab', '', '', () => { Object.assign(_compareView, { tab: key, rows: COMPARE_ROWS }); showCompareLists(); });
    tab.id = `compareTab-${key}`;
    tab.dataset.tab = key;
    tab.removeAttribute('title');
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', 'compareList');
    tabs.append(tab);
  }
  tabs.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const all = [...tabs.children];
    const to = all[(all.indexOf(document.activeElement) + step + all.length) % all.length];
    to.click();
    to.focus();
  });

  const page = _el('div', 'rb-compare-page');
  page.id = 'compareList';
  page.setAttribute('role', 'tabpanel');
  const tools = _el('div', 'rb-compare-tools');
  const filter = _el('input');
  Object.assign(filter, { type: 'search', id: 'compareFilter', placeholder: 'Only paths with…', autocomplete: 'off', autocapitalize: 'off', spellcheck: false });
  filter.setAttribute('autocorrect', 'off');
  filter.setAttribute('aria-label', 'Show only paths with this in them; a star stands for any letters');
  filter.addEventListener('input', () => { Object.assign(_compareView, { filter: filter.value, rows: COMPARE_ROWS }); showCompareLists(); });
  const under = _el('label', 'rb-compare-under', 'Hide under ');
  const least = _el('input');
  Object.assign(least, { type: 'text', id: 'compareUnder', inputMode: 'decimal', autocomplete: 'off', spellcheck: false, placeholder: '0' });
  least.title = 'Leave out what differs by less than this, both value by value and in its greatest value';
  least.addEventListener('input', () => { Object.assign(_compareView, { under: least.value, rows: COMPARE_ROWS }); showCompareLists(); });
  under.append(least, ' % of ');
  const of = _el('select', 'rb-compare-of');
  of.id = 'compareOf';
  of.setAttribute('aria-label', 'What a difference is a share of');
  of.title = 'What a difference is a share of. The greatest value of its group leaves out what is next to nothing beside the rest of the group, among those of the same unit.';
  for (const [value, text] of [['own', 'its greatest value'], ['group', 'its group’s greatest value']]) {
    const option = _el('option', '', text);
    option.value = value;
    of.append(option);
  }
  of.value = _compareView.ofGroup ? 'group' : 'own';
  of.addEventListener('change', () => {
    Object.assign(_compareView, { ofGroup: of.value === 'group', rows: COMPARE_ROWS });
    try { localStorage.setItem(COMPARE_OF_KEY, of.value); } catch (e) { ignoreFailure('compareOf', e); }
    showCompareLists();
  });
  const limit = _el('div', 'rb-compare-limit');
  limit.append(under, of);
  tools.append(filter, limit);

  const box = _el('div', 'rb-compare-box');
  box.tabIndex = 0;
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', 'The list');
  const table = _el('table', 'rb-compare-table');
  table.append(_el('thead'), _el('tbody'));
  box.append(table, _el('div', 'rb-compare-more'));

  const foot = _el('div', 'rb-compare-foot');
  const said = _el('span', 'rb-values-status');
  said.setAttribute('role', 'status');
  let forget = 0;
  foot.append(_el('span', 'rb-compare-count'), said,
    button('info-btn-csv', 'Copy', 'Copy the list, to paste into a spreadsheet', async () => {
      const lines = compareTable(_comparison).map(cells => cells.map(cell => valuesText(cell).replace(/[\t\r\n]+/g, ' ')).join('\t'));
      said.textContent = await rbCopyText(`${lines.join('\n')}\n`) ? 'Copied' : 'Not copied';
      clearTimeout(forget);
      forget = setTimeout(() => { said.textContent = ''; }, 2500);
    }),
    button('info-btn-csv rb-saves', 'CSV', 'Save the list as a CSV file', () => {
      const text = compareTable(_comparison).map(cells => cells.map(escapeCSV).join(',')).join('\n');
      saveFileAs(new Blob([`${text}\n`], { type: 'text/csv' }), `${compareFileName(_comparison)}_${_compareView.tab}.csv`);
    }),
    button('info-btn-csv rb-saves', 'Excel', 'Save all three lists as an Excel workbook', () => saveComparisonAsExcel(_comparison)));
  for (const saves of foot.querySelectorAll('.rb-saves')) saves.prepend(pageIcon('download'));
  page.append(tools, box, foot);
  panel.append(head, setup, status, tabs, page);

  table.addEventListener('click', (event) => {
    const pressed = event.target.closest('button');
    if (!pressed) return;
    const { by } = pressed.dataset;
    if (by) {
      const { order } = _compareView;
      _compareView.order = { by, down: order.by === by ? !order.down : by !== 'rel' };
      showCompareLists();
      table.querySelector(`button[data-by="${by}"]`).focus();
      return;
    }
    const row = pressed.closest('tr');
    for (const other of table.querySelectorAll('tr.chosen')) other.classList.remove('chosen');
    row.classList.add('chosen');
    _compareView.chosen = compareRowKey(row);
    goToCompared(row.dataset.rel, row.dataset.side ? Number(row.dataset.side) : null);
  });
  // Up and down go from name to name
  table.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const names = [...table.querySelectorAll('tbody button')];
    const at = names.indexOf(document.activeElement);
    if (at < 0) return;
    event.preventDefault();
    names[Math.max(0, Math.min(names.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))].focus();
  });
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    closeComparison(true);
  });
  document.querySelector('.container').append(panel);
  return panel;
}

/** The ≠ by ∅ ∩ ∪: open the panel, with what it had, or with the first two files ticked; or close it. */
function toggleComparison() {
  const panel = document.getElementById('comparePanel');
  if (panel && !panel.hidden) { closeComparison(true); return; }
  if (_comparison && _comparison.state !== 'old') openComparison();
  else openComparison(getEnabledFiles().slice(0, 2).map(fileKey => ({ fileKey, base: '/' })));
}

/**
 * Open the panel.
 *
 * @param {CompareSide[]|null} [sides] - What to compare; none: what was compared last
 */
function openComparison(sides = null) {
  const panel = comparePanel();
  const was = panel.hidden;
  panel.hidden = false;
  document.getElementById('compareBtn')?.setAttribute('aria-expanded', 'true');
  if (sides) startComparison(sides);
  else showComparison();
  panel.focus({ preventScroll: true });
  if (was) window.dispatchEvent(new Event('resize'));   // the chart beside it has another width
}

/** @param {boolean} [returnFocus=false] - Whether the keyboard goes back to the ≠ */
function closeComparison(returnFocus = false) {
  const panel = document.getElementById('comparePanel');
  if (!panel || panel.hidden) return;
  stopComparison();
  panel.hidden = true;
  const button = document.getElementById('compareBtn');
  if (button) {
    button.setAttribute('aria-expanded', 'false');
    if (returnFocus && !button.hidden) button.focus();
  }
  window.dispatchEvent(new Event('resize'));
}

/** One of the two files chosen anew. A group compared stays the one compared where both have it. */
function compareChosen() {
  const chosen = ['compareFirst', 'compareSecond'].map(id => document.getElementById(id).value);
  const bases = _comparison ? _comparison.sides.map(side => side.base) : ['/', '/'];
  const same = bases[0] === bases[1];
  startComparison(chosen.map((fileKey, i) => ({ fileKey, base: same || chosen[0] === chosen[1] ? bases[i] : '/' })));
}

/** Show the comparison in the panel, as far as it has come. */
function showComparison() {
  const panel = document.getElementById('comparePanel');
  if (!panel || panel.hidden || !_comparison) return;
  const job = _comparison;
  const { sides, state } = job;

  // The files to choose among: those ticked, and those compared
  const files = [...new Set([...getEnabledFiles(), ...sides.map(side => side.fileKey)])];
  ['compareFirst', 'compareSecond'].forEach((id, i) => {
    const box = document.getElementById(id);
    box.replaceChildren(...files.map((name) => {
      const option = _el('option', '', name);
      option.value = name;
      return option;
    }));
    box.value = sides[i].fileKey;
    box.title = sides[i].fileKey;
  });
  const within = panel.querySelector('.rb-compare-within');
  within.hidden = sides.every(side => side.base === '/');
  within.replaceChildren();
  if (!within.hidden) {
    const one = sides[0].base === sides[1].base;
    within.append(one ? 'Only ' : 'Its ', _el('code', '', sides[0].base));
    if (!one) within.append(' against ', _el('code', '', sides[1].base));
    if (sides[0].fileKey !== sides[1].fileKey) {
      const whole = _el('button', 'rb-compare-whole', 'the whole files');
      whole.type = 'button';
      whole.addEventListener('click', () => startComparison(sides.map(({ fileKey }) => ({ fileKey, base: '/' }))));
      within.append(' · compare ', whole);
    }
  }

  const status = panel.querySelector('.rb-compare-status');
  status.replaceChildren();
  const again = (text) => {
    const b = _el('button', 'rb-compare-go', text);
    b.type = 'button';
    b.addEventListener('click', () => startComparison(sides, true));
    return b;
  };
  if (state === 'running') {
    const bar = _el('progress', 'rb-compare-progress');
    bar.setAttribute('aria-label', 'How far the comparison has come');
    const cancel = _el('button', 'rb-compare-go', 'Stop');
    cancel.type = 'button';
    cancel.addEventListener('click', stopComparison);
    status.append(bar, _el('span', 'rb-compare-far'), cancel);
    showCompareProgress(job);
  } else if (state === 'ready') {
    const large = sides.filter(({ fileKey }) => lazyStateOf(loadedFiles[fileKey])).map(side => side.fileKey);
    status.append(_el('span', '', `${large.join(' and ')} ${large.length === 1 ? 'is a large file' : 'are large files'}, read from where ${large.length === 1 ? 'it is' : 'they are'} as you look at ${large.length === 1 ? 'it' : 'them'}. To compare, all that is compared has to be read.`), again('Compare'));
  } else if (state === 'failed') {
    status.append(_el('span', 'rb-compare-wrong', job.note));
  } else if (state === 'old') {
    status.append(_el('span', 'rb-compare-wrong', job.note));
    if (sides.every(({ fileKey }) => loadedFiles[fileKey])) status.append(again('Compare again'));
  } else {
    status.append(_el('span', '', compareSummary(job)));
    if (state === 'stopped') status.append(again('Start over'));
  }
  const listed = state === 'done' || state === 'stopped';
  panel.querySelector('.rb-compare-tabs').hidden = !listed;
  panel.querySelector('.rb-compare-page').hidden = !listed;
  if (listed) showCompareLists();
}

/** How far a comparison has come. */
function showCompareProgress(job) {
  if (job !== _comparison) return;
  const bar = document.querySelector('#comparePanel .rb-compare-progress');
  const far = document.querySelector('#comparePanel .rb-compare-far');
  if (!bar || !far) return;
  if (job.listed) {
    bar.max = job.pairs.length;
    bar.value = job.done;
    far.textContent = `${valuesCount(job.done)} of ${valuesCount(job.pairs.length)} datasets`;
  } else {
    bar.removeAttribute('value');
    far.textContent = `Looking through them: ${valuesCount(job.seen)}`;
  }
}

/** How much there is in each list. */
function compareCounts(job) {
  return { values: job.rows.length, only: job.only.length, attributes: job.attributes.size };
}

/** The tabs, and the open list. */
function showCompareLists() {
  const panel = document.getElementById('comparePanel');
  const job = _comparison;
  if (!panel || !job) return;
  const { tab, order } = _compareView;
  const counts = compareCounts(job);
  for (const { key, label } of COMPARE_TABS) {
    const el = document.getElementById(`compareTab-${key}`);
    el.replaceChildren(label, ' ', _el('span', 'rb-compare-tally', valuesCount(counts[key])));
    el.setAttribute('aria-selected', String(key === tab));
    el.tabIndex = key === tab ? 0 : -1;
  }
  document.getElementById('compareList').setAttribute('aria-labelledby', `compareTab-${tab}`);
  const filter = document.getElementById('compareFilter');
  if (filter.value !== _compareView.filter) filter.value = _compareView.filter;
  panel.querySelector('.rb-compare-limit').hidden = tab !== 'values';
  document.getElementById('compareUnder').classList.toggle('wrong', _compareView.under.trim() !== '' && !(typedNumber(_compareView.under) >= 0));

  const shown = compareShown(job);
  const drawn = shown.slice(0, _compareView.rows);
  const heads = {
    values: [
      { by: 'rel', text: 'Dataset' },
      { by: 'measure', text: 'Differs by', title: `The greatest difference between two values of one place, as a share of the greatest value ${_compareView.ofGroup ? 'of the group it is in' : 'in either'}` },
      { by: 'change', text: 'Greatest value', title: `The greatest value in ${compareNames(job.sides).join(' and in ')}: of a series, of the line its chart draws, which for realisations is their mean` }
    ],
    only: [{ text: 'Path' }, { text: 'What' }],
    attributes: [{ text: 'Attribute' }, { text: `${compareNames(job.sides).join(' → ')}` }]
  }[tab];
  const head = _el('tr');
  for (const { by, text, title } of heads) {
    const th = _el('th');
    th.scope = 'col';
    if (by) {
      if (order.by === by) th.setAttribute('aria-sort', order.down ? 'descending' : 'ascending');
      const sort = _el('button', 'rb-lines-sort', text);
      sort.type = 'button';
      sort.dataset.by = by;
      sort.title = `${title ? `${title}. ` : ''}Click to order the list by it`;
      th.append(sort);
    } else th.textContent = text;
    head.append(th);
  }
  const table = panel.querySelector('.rb-compare-table');
  table.dataset.list = tab;
  table.tHead.replaceChildren(head);
  table.tBodies[0].replaceChildren(...compareRows(job, tab, drawn));

  const { none } = COMPARE_TABS.find(({ key }) => key === tab);
  const more = panel.querySelector('.rb-compare-more');
  more.replaceChildren();
  if (!counts[tab]) more.append(job.state === 'stopped' ? 'None found before it was stopped.' : none);
  else if (!shown.length) more.append('None that the choices above leave.');
  else if (shown.length > drawn.length) {
    const next = _el('button', 'rb-compare-go', `Show ${valuesCount(Math.min(COMPARE_ROWS, shown.length - drawn.length))} more`);
    next.type = 'button';
    next.addEventListener('click', () => { _compareView.rows += COMPARE_ROWS; showCompareLists(); });
    more.append(next);
  }
  panel.querySelector('.rb-compare-count').textContent = shown.length === counts[tab] ? '' : `${valuesCount(shown.length)} of ${valuesCount(counts[tab])}`;
}

/** What tells a row of the lists from the others, for the one gone to last to stay marked. */
function compareRowKey(row) {
  return [_compareView.tab, row.dataset.side || '', row.dataset.rel, row.querySelector('button').textContent].join('\n');
}

/** The rows of a list, as elements. */
function compareRows(job, tab, shown) {
  // A name to go to, and under it the group it is in
  const place = (row, rel, name, under) => {
    const cell = _el('th');
    cell.scope = 'row';
    const go = _el('button', 'rb-contents-go', name);
    go.type = 'button';
    go.title = `Go to ${rel ? comparePath(job.sides[row.dataset.side || 0], rel) : job.sides[0].base}`;
    cell.append(go, _el('div', 'rb-compare-sub', under));
    row.dataset.rel = rel;
    row.append(cell);
    row.classList.toggle('chosen', compareRowKey(row) === _compareView.chosen);
  };
  const split = (rel) => {
    const at = rel.lastIndexOf('/');
    return rel ? [rel.slice(at + 1), at < 0 ? '' : rel.slice(0, at)] : [job.sides[0].base.split('/').pop() || '/', ''];
  };
  const cell = (first, second, title = '', cls = '') => {
    const td = _el('td', cls);
    td.append(_el('div', '', first), _el('div', 'rb-compare-sub', second));
    if (title) td.title = title;
    return td;
  };
  let side = null;
  return shown.flatMap((it) => {
    const row = _el('tr');
    if (tab === 'only') {
      const out = [];
      if (it.side !== side) {
        side = it.side;
        const count = job.only.filter(o => o.side === side).length;
        const heading = _el('tr', 'rb-compare-side');
        const th = _el('th', '', `Only in ${compareNames(job.sides)[side]} (${valuesCount(count)})`);
        th.colSpan = 2;
        th.scope = 'rowgroup';
        heading.append(th);
        out.push(heading);
      }
      row.dataset.side = String(it.side);
      place(row, it.rel, ...split(it.rel));
      row.append(_el('td', '', it.what));
      return [...out, row];
    }
    if (tab === 'attributes') {
      const [first] = it.rels;
      const more = it.rels.length - 1;
      place(row, first, it.name, `${first || job.sides[0].base}${more ? ` and ${valuesCount(more)} more` : ''}`);
      const td = _el('td');
      td.append(...it.said.map((text) => {
        const line = _el('div', text === null ? 'rb-compare-none' : 'rb-compare-attr', text === null ? 'has none' : text.length > COMPARE_TEXT_MAX ? `${text.slice(0, COMPARE_TEXT_MAX - 1)}…` : text || '(empty)');
        if (text !== null) line.title = text.slice(0, 2000);
        return line;
      }));
      if (more) row.title = it.rels.slice(0, 30).map(rel => comparePath(job.sides[0], rel)).join('\n') + (it.rels.length > 30 ? '\n…' : '');
      row.append(td);
      return [row];
    }
    place(row, it.rel, ...split(it.rel));
    const [much, where] = compareSaid(it, it.share);
    const exact = it.there && it.most !== null
      ? `${it.there.map(valuesText).join(' → ')}${it.unit ? ` ${it.unit}` : ''} ${comparePlace(it, true)}`.trim() + (it.line ? '\nby the straight lines between the time points' : it.of > 1 ? `\n${valuesCount(it.differ)} of ${valuesCount(it.of)} values differ` : '')
      : [much, where].filter(Boolean).join(': ');
    row.append(cell(much, where, exact));
    const [a, b] = it.greatest || [];
    const when = (g) => `${valuesText(g.value)}${it.unit ? ` ${it.unit}` : ''}${g.mean ? ', the mean' : ''}${g.time === null ? '' : `, at ${compareFigure(g.time, 6)}${it.timeUnit ? ` ${it.timeUnit}` : ''}`}`;
    row.append(a && b ? cell(compareChange(a.value, b.value), a.value === b.value ? compareFigure(a.value) : `${compareFigure(a.value)} → ${compareFigure(b.value)}`, `${when(a)}\n→ ${when(b)}`) : cell('–', ''));
    return [row];
  });
}

/**
 * Go to what a row is of: in the tree, with the two drawn together where
 * they are datasets, or what is in one of them alone by itself.
 *
 * @param {string} rel
 * @param {number|null} [only] - The side it is in alone
 */
async function goToCompared(rel, only = null) {
  const job = _comparison;
  const merged = isIntersectMode() || isUnionMode();
  const ticked = getEnabledFiles();
  const sides = job.sides.filter((side, i) => (only === null || i === only) && loadedFiles[side.fileKey]);
  const there = sides.filter(side => ticked.includes(side.fileKey));
  if (!there.length) {
    notifyUser(`${sides.length ? sides.map(side => side.fileKey).join(' and ') : 'The file'} is not among the files ticked, which are those the tree shows.`);
    return;
  }
  const items = [];
  for (const side of there) {
    const item = { path: comparePath(side, rel), fileKey: merged ? null : side.fileKey };
    if (!items.some(it => it.path === item.path && it.fileKey === item.fileKey)) items.push(item);
  }
  const wanted = goingInTree();
  let isGroup = false;
  for (const side of there) {
    const node = await compareNode(side, comparePath(side, rel));
    isGroup = isGroup || !!node && node.type === 'Group';
  }
  if (!wanted()) return;
  // Groups are drawn together where they draw a chart; of others the first is shown
  const mode = !isGroup ? 'multi' : items.every(groupDrawsChart) ? 'groups' : 'group';
  // (over the whole of a small window: out of the way of what was gone to)
  if (window.innerWidth <= 720) closeComparison();
  putSelection({ mode, items: mode === 'group' ? items.slice(0, 1) : items });
  await revealSelection(undefined, { all: true });
  if (isIntersectMode() && !findTreeItem(items[0].path)) notifyUser('With ∩ the tree has only what every file ticked has: ∅ and ∪ show the rest.');
}

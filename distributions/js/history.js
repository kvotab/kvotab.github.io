/* ==========================================================================
   distributions.html: UNDO AND REDO

   Every change to the distributions is a step that can be taken back: one
   added, removed, edited, hidden; and a whole set opened or the page
   started again, with its settings. The page does not say what it changed:
   after each change it hands over the state as it is now, and the history
   sees what differs from the last one it was given, and names it.

   Typing into one field is one step while it goes on, and a field put back
   as it was leaves no step. The selected distribution, the open tab and the
   settings of the tabs are not steps of their own.

   A snapshot is a copy of the distributions without their data, which are
   kept by reference: the page never changes a list of numbers in place, an
   edit makes a new one, so a hundred steps on a large data set hold it once.

     makeHistory(opts)     see(state, opts), undo(), redo(), canUndo(), ...
     describeChange(a, b)  { label, key }: the step in words, and what it is
                           a step of, for typing to go on in it

   No page in it: tests/test-parts.mjs runs it in Node.
   ========================================================================== */

/** What of the settings a whole set brings with it. */
export const SETTINGS = ['about', 'chart', 'stats', 'fit', 'calc', 'sample'];

const copy = (v) => JSON.parse(JSON.stringify(v));

/* A distribution's own text, its data left out and named apart by identity. */
const dataIds = new WeakMap();
let nextDataId = 0;
function dataId(data) {
  if (!data) return 0;
  if (!dataIds.has(data)) dataIds.set(data, ++nextDataId);
  return dataIds.get(data);
}
function textOf(d) {
  const { data, _lastParams, _cycle, ...rest } = d;
  return `${JSON.stringify(rest)}#${dataId(data)}`;
}

/* A copy to keep: everything but the data copied, the data the same list. */
function keep(d) {
  const { data, _cycle, ...rest } = d;
  return { ...copy(rest), data: data || null };
}

function snapshot(state, whole) {
  const snap = { dists: state.dists.map(keep), texts: state.dists.map(textOf), active: state.active };
  if (whole) snap.settings = Object.fromEntries(SETTINGS.map((k) => [k, copy(state[k])]));
  return snap;
}

const same = (a, b) => a.texts.length === b.texts.length && a.texts.every((t, i) => t === b.texts[i]);

/* ---- what changed, in words ---------------------------------------------------------- */

/* The paths of the leaves in which two values differ, in the first's order. */
function differences(a, b, path = '') {
  if (a === b) return [];
  const isObj = (v) => v && typeof v === 'object';
  if (!isObj(a) || !isObj(b)) return [path];
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  return keys.flatMap((k) => differences(a[k], b[k], path ? `${path}.${k}` : k));
}

const PART_WORDS = {
  name: 'name', note: 'note', shift: 'shift', trunc: 'truncation', known: 'known values', values: 'parameters', data: 'data', limits: 'data', dataLabel: 'data',
  emp: 'method', table: 'table', mc: 'Monte Carlo', mix: 'weights',
};

/**
 * A step in words, and its key: the one field a person types into, or ''
 * for a change that is a step by itself.
 *
 * @param {Object[]} before   distributions
 * @param {Object[]} after
 * @param {function(Object): string} nameOf   a distribution's letter and name
 */
export function describeChange(before, after, nameOf) {
  const was = new Map(before.map((d) => [d.id, d]));
  const is = new Map(after.map((d) => [d.id, d]));
  const added = after.filter((d) => !was.has(d.id));
  const removed = before.filter((d) => !is.has(d.id));
  if (added.length && removed.length) return { label: 'the set changed', key: '' };
  if (added.length) return { label: added.length === 1 ? `${nameOf(added[0])} added` : `${added.length} distributions added`, key: '' };
  if (removed.length) return { label: removed.length === 1 ? `${nameOf(removed[0])} removed` : `${removed.length} distributions removed`, key: '' };
  const changed = after.filter((d) => textOf(d) !== textOf(was.get(d.id)));
  if (changed.length !== 1) return { label: 'the distributions changed', key: '' };
  const d = changed[0];
  const old = was.get(d.id);
  const strip = ({ data, _lastParams, _cycle, fitInfo, ...rest }) => rest;
  const paths = differences(strip(old), strip(d));
  if ((old.data || null) !== (d.data || null)) paths.push('data');
  const parts = [...new Set(paths.map((p) => p.split('.')[0]))];
  const name = nameOf(d);
  if (parts.length === 1 && parts[0] === 'visible') return { label: `${name} ${d.visible ? 'shown' : 'hidden'}`, key: `${d.id}:visible` };
  if (parts.includes('kind') || parts.includes('family')) return { label: `${name}, family changed`, key: '' };
  if (parts.includes('param')) return { label: `${name}, given another way`, key: '' };
  /* data come with a name and, some of them, as limits: one thing changed */
  const words = new Set(parts.map((p) => PART_WORDS[p]));
  const word = words.size === 1 ? [...words][0] : '';
  /* the same field typed into again goes on with the same step */
  const fields = parts.includes('data') ? paths.filter((p) => !/^(dataLabel|limits)\b/.test(p)) : paths;
  return { label: word ? `${name}, ${word} changed` : `${name} changed`, key: fields.length === 1 ? `${d.id}:${fields[0]}` : '' };
}

/* ---- the history ---------------------------------------------------------------------- */

/**
 * @param {Object} opts
 * @param {function(Object): string} opts.nameOf
 * @param {number} [opts.limit]     steps kept
 * @param {number} [opts.mergeMs]   how long after a change to a field another to it is the same step
 * @param {function(): number} [opts.now]
 */
export function makeHistory({ nameOf, limit = 100, mergeMs = 2000, now = () => Date.now() }) {
  let last = null;        // the state as the history last saw it
  let undos = [];         // { before, after, label, key, at }
  let redos = [];

  /**
   * The state as it is now. A difference from the last one seen is a step.
   *
   * @param {Object} state
   * @param {{label?: string, was?: Object, key?: string}} [opts]   a whole set
   *   put in the place of another: its words, and the state that was there,
   *   whose settings the step brings back too. With a key, sets that come one
   *   after another with nothing done between them are one step
   */
  function see(state, { label = '', was = null, key = '' } = {}) {
    if (was) {
      const top = undos[undos.length - 1];
      if (key && top && top.key === key && same(top.after, snapshot(was))) {
        top.after = snapshot(state, true);
        redos = [];
        last = snapshot(state);
        return true;
      }
      const step = { before: snapshot(was, true), after: snapshot(state, true), label, key, at: now() };
      undos.push(step);
      if (undos.length > limit) undos.shift();
      redos = [];
      last = snapshot(state);
      return true;
    }
    const cur = snapshot(state);
    if (!last || same(last, cur)) { last = cur; return false; }
    const what = describeChange(last.dists, cur.dists, nameOf);
    const at = now();
    const top = undos[undos.length - 1];
    redos = [];
    if (top && what.key && top.key === what.key && at - top.at <= mergeMs) {
      top.after = cur;
      top.at = at;
      top.label = what.label;
      if (same(top.before, cur)) undos.pop();
    } else {
      undos.push({ before: last, after: cur, label: what.label, key: what.key, at });
      if (undos.length > limit) undos.shift();
    }
    last = cur;
    return true;
  }

  /* The next change is a step of its own, whatever field it is in. */
  function seal() { if (undos.length) undos[undos.length - 1].key = ''; }

  /* A step taken, one way or the other: the distributions to put back (and
     the settings, for a whole set), and which of them to show. */
  function take(from, to, side) {
    const step = from.pop();
    if (!step) return null;
    to.push({ ...step, key: '' });
    /* a field typed into after this is a step of its own */
    seal();
    const snap = step[side];
    last = snap;
    const dists = snap.dists.map((d) => ({ ...keep(d) }));
    const other = step[side === 'before' ? 'after' : 'before'];
    /* the one the step is about: changed or come back; else the one selected then */
    const texts = new Map(other.dists.map((d, i) => [d.id, other.texts[i]]));
    const about = snap.dists.filter((d, i) => texts.get(d.id) !== snap.texts[i]);
    const active = about.length === 1 ? about[0].id : dists.some((d) => d.id === snap.active) ? snap.active : (dists[0] || { id: null }).id;
    return { dists, active, settings: snap.settings ? copy(snap.settings) : null, label: step.label };
  }

  return {
    see,
    undo: () => take(undos, redos, 'before'),
    redo: () => take(redos, undos, 'after'),
    canUndo: () => undos.length > 0,
    canRedo: () => redos.length > 0,
    /** The step the next undo or redo is of, in words. */
    undoLabel: () => (undos.length ? undos[undos.length - 1].label : ''),
    redoLabel: () => (redos.length ? redos[redos.length - 1].label : ''),
    seal,
  };
}

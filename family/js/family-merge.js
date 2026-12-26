/* ==========================================================================
   THE FAMILY LINK - PUTTING TOGETHER (family-merge.js)

   Two devices have both changed what they share. What comes of it is worked
   out from three things: what they last had in common (the base), what is
   here now and what the family has now. Whatever only one of them has
   changed is taken from that one, whether it was changed, added or taken
   away. So nothing has to be marked as removed, no clock is asked, and the
   games' own formats stay as they are.

     FAM_MERGE.three(base, mine, theirs, rules, {prefer})

   What is shared is JSON, with objects where things have names ("people" by
   their ids, not a list of them). undefined means "not there". Where both
   have changed the same thing:

     changed here, taken away there    what was changed stays
     two objects                       name by name
     anything else                     the rule for the place, or `prefer`:
                                       'mine' (the usual) or 'theirs'

   Rules are a table of places and what goes there, * for any name:

     { 'people.*.days.*': 'max', 'people.*.facts.*': (mine, theirs, base, how) => ... }

     'max', 'min'   the larger, the smaller (numbers, dates as text, booleans)
     'list'         a list in order: what either has added or taken out
     'set'          the same, where the order says nothing
     'lines'        a text, as the list of its lines
     'whole'        never name by name: one of the two as it is
     a function     given (mine, theirs, base, how), base undefined if there
                    is none; how.prefer as above; how.met is true when the two
                    have met before, so that what has no base is new on both
                    sides since then. With counts = true on it, it is asked
                    also when both have come to the same: two that have each
                    counted three more have counted six

     FAM_MERGE.gone(was, now, passing)     how much of the one the other has not
     FAM_MERGE.without(it, passing)        it, but for what is at those places

   Pure. Node runs it in tests/test-merge.mjs.
   ========================================================================== */

const FAM_MERGE = (() => {
  'use strict';

  const isObject = x => !!x && typeof x === 'object' && !Array.isArray(x);
  /* No prototype: a name may be anything, "__proto__" too. */
  const empty = () => Object.create(null);
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const at = (o, k) => (isObject(o) && has(o, k) ? o[k] : undefined);

  /** Whether two pieces of JSON say the same, whatever order the names come in. */
  function same(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return a !== a && b !== b;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false;
      return true;
    }
    const names = Object.keys(a);
    if (names.length !== Object.keys(b).length) return false;
    for (const k of names) if (!has(b, k) || !same(a[k], b[k])) return false;
    return true;
  }

  /** A copy that shares nothing with what it was made from: ordinary objects, as JSON.parse makes them. */
  function copy(x) {
    if (Array.isArray(x)) return x.map(copy);
    if (!isObject(x)) return x;
    return Object.fromEntries(Object.keys(x).filter(k => x[k] !== undefined).map(k => [k, copy(x[k])]));
  }

  /* ── The table of rules, as a tree to walk down with the JSON ────────── */

  const RULE = Symbol('rule');
  const branch = () => ({ [RULE]: true, next: new Map(), rule: null, counts: false });

  function tree(rules) {
    if (!rules || rules[RULE]) return rules;
    const top = branch();
    for (const place of Object.keys(rules)) {
      const way = [top];
      for (const name of place.split('.')) {
        const node = way[way.length - 1];
        if (!node.next.has(name)) node.next.set(name, branch());
        way.push(node.next.get(name));
      }
      way[way.length - 1].rule = rules[place];
      if (rules[place] && rules[place].counts) for (const node of way) node.counts = true; // something is counted here or further in
    }
    return top;
  }
  const down = (node, name) => (node ? node.next.get(name) || node.next.get('*') || null : null);

  /* ── The rules that have names ───────────────────────────────────────── */

  /* What can be compared. An object cannot, and one with a toString of its own, which a box may hold as well as anything else, throws. */
  const usable = x => ['number', 'string', 'boolean'].includes(typeof x) && x === x;
  const larger = (a, b) => (!usable(a) ? b : !usable(b) ? a : b > a ? b : a);
  const smaller = (a, b) => (!usable(a) ? b : !usable(b) ? a : b < a ? b : a);

  const NAMED = {
    max: larger,
    min: smaller,
    list: (mine, theirs, base, how) => list(base, mine, theirs, true, how),
    set: (mine, theirs, base, how) => list(base, mine, theirs, false, how),
    lines: (mine, theirs, base, how) => (typeof mine !== 'string' ? theirs : typeof theirs !== 'string' ? mine : list(lines(base), lines(mine), lines(theirs), true, how).join('\n')),
  };
  const lines = text => (typeof text === 'string' ? text.split('\n') : undefined);

  /*
    A list in order. It is theirs, without what has been taken out here, and
    with what has been put in here after whatever it stands after here; with
    nothing in common, the preferred one and then what only the other has. A
    thing is told by its JSON; the same one twice counts as one.
  */
  function list(base, mine, theirs, ordered, { prefer }) {
    if (!Array.isArray(mine)) return theirs;
    if (!Array.isArray(theirs)) return mine;
    if (!Array.isArray(base) && prefer === 'mine') [mine, theirs] = [theirs, mine];
    const key = x => JSON.stringify(x);
    const was = new Set((Array.isArray(base) ? base : []).map(key)), here = new Set(mine.map(key)), there = new Set(theirs.map(key));
    const out = theirs.filter(x => { const k = key(x); return here.has(k) || !was.has(k); });
    const added = new Set();
    mine.forEach((x, i) => {
      const k = key(x);
      if (was.has(k) || there.has(k) || added.has(k)) return;
      added.add(k);
      if (!ordered || !Array.isArray(base)) { out.push(x); return; }
      let to = 0;
      for (let j = i - 1; j >= 0; j--) {
        const before = key(mine[j]), found = out.findIndex(y => key(y) === before);
        if (found >= 0) { to = found + 1; break; }
      }
      out.splice(to, 0, x);
    });
    return out;
  }

  /* ── Three into one ──────────────────────────────────────────────────── */

  function join(base, mine, theirs, node, how) {
    if (same(mine, base)) return theirs;
    if (same(theirs, base) || (!(node && node.counts) && same(mine, theirs))) return mine;
    if (mine === undefined) return theirs;
    if (theirs === undefined) return mine;
    const rule = node && node.rule;
    if (typeof rule === 'function') return rule(mine, theirs, base, how);
    if (rule && NAMED[rule]) return NAMED[rule](mine, theirs, base, how);
    if (isObject(mine) && isObject(theirs) && rule !== 'whole') {
      const out = empty();
      for (const from of [theirs, mine]) {
        for (const k of Object.keys(from)) {
          if (has(out, k)) continue;
          const v = join(at(base, k), at(mine, k), at(theirs, k), down(node, k), how);
          if (v !== undefined) out[k] = v;
        }
      }
      return out;
    }
    return how.prefer === 'theirs' ? theirs : mine;
  }

  /**
   * What comes of what was common, what is here and what the family has.
   * None of the three is changed, and the answer shares nothing with them.
   */
  function three(base, mine, theirs, rules = null, { prefer = 'mine' } = {}) {
    return copy(join(base, mine, theirs, tree(rules), { prefer, met: base !== undefined }));
  }

  /* ── What has gone ───────────────────────────────────────────────────── */

  const marked = places => tree(Object.fromEntries((places || []).map(place => [place, 'passing'])));

  /**
   * How much of `was` is not in `now`: every name that has gone, with all that it had, whatever has gone out of a list, and
   * the lines that have gone out of a text of several. What has another value now has not gone. passing: places, written as
   * for the rules, where things come and go by themselves, such as something under way: those are not counted.
   */
  function gone(was, now, passing) {
    const less = (all, left) => { const has = new Set((left || []).map(x => JSON.stringify(x))); return all.filter(x => !has.has(JSON.stringify(x))).length; };
    const count = (a, b, node) => {
      if (a === undefined || (node && node.rule)) return 0;
      const name = b === undefined ? 1 : 0;
      if (Array.isArray(a)) return name + less(a, Array.isArray(b) ? b : null);
      if (typeof a === 'string' && typeof b === 'string' && a.includes('\n')) return less(lines(a), lines(b));
      return isObject(a) ? Object.keys(a).reduce((n, k) => n + count(a[k], at(b, k), down(node, k)), name) : name;
    };
    return count(was, now, marked(passing));
  }

  /** The same, but for what is at those places. */
  function without(it, passing) {
    const cut = (x, node) => (!node || !isObject(x) ? x
      : Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v, down(node, k)]).filter(([, , next]) => !(next && next.rule)).map(([k, v, next]) => [k, cut(v, next)])));
    return cut(it, marked(passing));
  }

  return { three, same, copy, gone, without, tree, isObject, usable, larger, smaller };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = FAM_MERGE;

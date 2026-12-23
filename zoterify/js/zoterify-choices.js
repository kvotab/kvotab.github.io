/* ==========================================================================
   ZOTERIFY.HTML: THE DECISIONS OF A REVIEW

   What the user decides about the references of a document, one decision a
   reference, holding wherever the document cites it (the parser's ref.key):

     chosen      one of the items offered                      uri
     picked      an item found by searching the library        uri
     dismissed   none of the items offered is the work         against
     unlinked    the item it was matched to is not the work    uri, against
     left        it stays text                                 against

   and, about the text rather than the library,

     aside       what was read as a citation is not one
     cited       what was put aside is a citation after all

   Items are named by their URI, which is the same whenever and wherever
   the library is read; so a decision can be used again after another
   analysis, with the library as it is now, in the next version of the
   document, or on another day (zoterify-keep.js keeps them).

   A decision against items holds against those there were (`against`), not
   against one that comes later: when the work that was missing has been
   added to Zotero, the reference is one to decide again, or is matched.

   Runs under Node for zoterify/tests/ and in the browser as ZFChoices.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ZFChoices = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const WITH_ITEM = new Set(['chosen', 'picked']);
  const AGAINST = new Set(['dismissed', 'unlinked', 'left']);
  const OF_TEXT = new Set(['aside', 'cited']);

  /** The URIs of the items a result of the matcher has: the one it links and those it offers. */
  function urisOf(result) {
    const out = new Set(result.candidates.map((c) => c.item.uri));
    if (result.item) out.add(result.item.uri);
    return [...out];
  }

  /**
   * Where a reference stands: what the matcher found (`result`) and what
   * was decided about it (`decision`, or null) put together, with the items
   * of the library in use by their URI (`byUri`):
   *
   *   { status, item }  the status is the decision's `how` when it holds,
   *                     else the matcher's; the item is the one linked, or
   *                     null
   *   lost              the decision, when the item it takes is not among
   *                     those looked in now
   *   again             the decision, when it was made against other items
   *                     than there are now
   */
  function settle(result, decision, byUri) {
    const asFound = { status: result.status, item: result.status === 'matched' ? result.item : null };
    if (!decision) return asFound;
    if (WITH_ITEM.has(decision.how)) {
      const item = byUri.get(decision.uri);
      return item ? { status: decision.how, item } : Object.assign(asFound, { lost: decision });
    }
    if (!AGAINST.has(decision.how)) return asFound;
    const known = new Set(decision.against || []);
    if (urisOf(result).every((uri) => known.has(uri))) return { status: decision.how, item: null };
    return Object.assign(asFound, { again: decision });
  }

  /** An entry as it is kept: the parts it has, and no others. */
  function clean(e) {
    if (!e || typeof e.key !== 'string' || !e.key) return null;
    const out = { key: e.key, how: e.how, label: String(e.label || ''), when: Number(e.when) || 0 };
    if (OF_TEXT.has(e.how)) return out;
    if (WITH_ITEM.has(e.how) ? typeof e.uri !== 'string' || !e.uri : !AGAINST.has(e.how)) return null;
    if (typeof e.uri === 'string' && e.uri) out.uri = e.uri;
    if (e.what) out.what = String(e.what);
    if (AGAINST.has(e.how)) out.against = (Array.isArray(e.against) ? e.against : []).filter((u) => typeof u === 'string');
    return out;
  }

  /** The decisions of one document, with the way back from each. */
  function createBook(entries = []) {
    const items = new Map();  // key -> what it is linked to, or that it is not
    const text = new Map();   // key -> whether it is a citation
    const steps = [];         // { label, how, keys, ofText, before: [[map, key, entry or undefined]] }
    const mapOf = (how) => (OF_TEXT.has(how) ? text : items);
    for (const e of entries.map(clean)) if (e) mapOf(e.how).set(e.key, e);

    /** Changes [[map, key, entry or null]] made as one step. */
    function step(label, how, changes) {
      const before = [];
      for (const [map, key, entry] of changes) {
        before.push([map, key, map.get(key)]);
        if (entry) map.set(key, entry); else map.delete(key);
      }
      if (before.length) steps.push({ label, how, keys: before.map(([, key]) => key), ofText: before.some(([map]) => map === text), before });
      return before.length;
    }

    return {
      /** The decision about an item for a reference, or null. */
      of: (key) => items.get(key) || null,
      /** 'aside', 'cited' or null. */
      reads: (key) => (text.has(key) ? text.get(key).how : null),
      /** The keys the user put aside, or said are citations. */
      keysRead: (how) => [...text].filter(([, e]) => e.how === how).map(([key]) => key),
      get size() { return items.size + text.size; },
      entries: () => [...items.values(), ...text.values()],

      decide(entry, now = Date.now()) {
        const e = clean(Object.assign({ when: now }, entry));
        if (!e) throw new Error(`not a decision: ${JSON.stringify(entry)}`);
        return step(e.label, e.how, [[mapOf(e.how), e.key, e]]);
      },
      /** Several decisions at once, taken back at once; those there are already stay. */
      take(some, label) {
        const fresh = some.map(clean).filter((e) => e && !mapOf(e.how).has(e.key));
        return step(label, 'kept', fresh.map((e) => [mapOf(e.how), e.key, e]));
      },
      /** All of them withdrawn, in one step. */
      clear(label) {
        return step(label, 'withdrawn', [items, text].flatMap((map) => [...map.keys()].map((key) => [map, key, null])));
      },
      /** The decision about a reference withdrawn; `of` says which kind: 'item' or 'text'. */
      withdraw(key, of = 'item') {
        const map = of === 'text' ? text : items;
        const e = map.get(key);
        return e ? step(e.label, 'withdrawn', [[map, key, null]]) : 0;
      },
      /** The last step, { label, how, keys, ofText }, or null; `ofText` when it says what is a citation. */
      last: () => steps[steps.length - 1] || null,
      /** The last step taken back; what it was, or null. */
      undo() {
        const s = steps.pop();
        if (!s) return null;
        for (const [map, key, entry] of s.before.slice().reverse()) if (entry) map.set(key, entry); else map.delete(key);
        return s;
      },
    };
  }

  /**
   * Of decisions kept, those that make a difference here: about a reference
   * this document cites, with an item its library has, and not what the
   * matcher found by itself. `results` holds the matcher's result by key,
   * `aside` the keys of what was put aside.
   */
  function useful(entries, results, aside, byUri) {
    return entries.filter((e) => {
      if (e.how === 'cited') return aside.has(e.key);
      const result = results.get(e.key);
      if (!result) return false;
      if (e.how === 'aside') return true;
      const then = settle(result, e, byUri); // as found, when the item is gone or others have come
      const found = settle(result, null, byUri);
      return then.status !== found.status && !(found.item && then.item === found.item);
    });
  }

  /**
   * The kept document whose decisions are for this one, of `kept`, a list of
   * { name, when, entries }:
   *
   *   { doc, entries, same: true }   kept under this name, and at least half
   *                                  of the decisions are about references
   *                                  that are here: to be used
   *   { doc, entries, same: false }  of another name or much changed, with
   *                                  the most decisions that make a
   *                                  difference here: to be offered
   *   null                           none
   */
  function forDocument(kept, name, results, aside, byUri) {
    const here = (e) => results.has(e.key) || aside.has(e.key);
    const own = kept.find((d) => d.name === name);
    if (own && own.entries.length && own.entries.filter(here).length * 2 >= own.entries.length) return { doc: own, entries: own.entries, same: true };
    let best = null;
    for (const doc of kept) {
      const entries = useful(doc.entries, results, aside, byUri);
      if (entries.length && (!best || entries.length > best.entries.length || (entries.length === best.entries.length && doc.when > best.doc.when))) best = { doc, entries, same: false };
    }
    return best;
  }

  return { createBook, settle, urisOf, useful, forDocument };
}));

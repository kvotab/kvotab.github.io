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

   and, about a link whoever made it,

     seen        it has been looked at and is right            uri

   Items are named by their URI, which is the same whenever and wherever
   the library is read; so a decision can be used again after another
   analysis, with the library as it is now, in the next version of the
   document, or on another day (zoterify-keep.js keeps them).

   A decision against items holds against those there were (`against`), not
   against one that comes later: when the work that was missing has been
   added to Zotero, the reference is one to decide again, or is matched.
   And a link that has been looked at is one to look at again when it goes
   to another item.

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
  const SEEN = 'seen';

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
    if (WITH_ITEM.has(e.how) || e.how === SEEN ? typeof e.uri !== 'string' || !e.uri : !AGAINST.has(e.how)) return null;
    if (typeof e.uri === 'string' && e.uri) out.uri = e.uri;
    if (e.what) out.what = String(e.what);
    if (AGAINST.has(e.how)) out.against = (Array.isArray(e.against) ? e.against : []).filter((u) => typeof u === 'string');
    return out;
  }

  /** The decisions of one document, with the way back from each. */
  function createBook(entries = []) {
    const items = new Map();  // key -> what it is linked to, or that it is not
    const text = new Map();   // key -> whether it is a citation
    const seen = new Map();   // key -> the link that has been looked at
    const steps = [];         // { label, how, keys, ofText, changes: [[map, key, entry before, entry after]] }
    let undone = [];          // those taken back, the last one last
    const mapOf = (how) => (OF_TEXT.has(how) ? text : how === SEEN ? seen : items);
    for (const e of entries.map(clean)) if (e) mapOf(e.how).set(e.key, e);

    const put = (map, key, entry) => { if (entry) map.set(key, entry); else map.delete(key); };
    /** Changes [[map, key, entry or null]] made as one step. */
    function step(label, how, some) {
      const changes = some.map(([map, key, entry]) => [map, key, map.get(key), entry]);
      for (const [map, key, , entry] of changes) put(map, key, entry);
      if (!changes.length) return 0;
      steps.push({ label, how, keys: changes.map(([, key]) => key), ofText: changes.some(([map]) => map === text), changes });
      undone = [];
      return changes.length;
    }
    const decision = (entry, now) => {
      const e = clean(Object.assign({ when: now }, entry));
      if (!e) throw new Error(`not a decision: ${JSON.stringify(entry)}`);
      return e;
    };

    return {
      /** The decision about an item for a reference, or null. */
      of: (key) => items.get(key) || null,
      /** 'aside', 'cited' or null. */
      reads: (key) => (text.has(key) ? text.get(key).how : null),
      /** The keys the user put aside, or said are citations. */
      keysRead: (how) => [...text].filter(([, e]) => e.how === how).map(([key]) => key),
      /** Whether the link of a reference to the item `uri` has been looked at. */
      isSeen: (key, uri) => seen.has(key) && seen.get(key).uri === uri,
      /** How many decisions there are, and how many links looked at. */
      get size() { return items.size + text.size; },
      get looked() { return seen.size; },
      entries: () => [...items.values(), ...text.values(), ...seen.values()],

      decide(entry, now = Date.now()) {
        const e = decision(entry, now);
        return step(e.label, e.how, [[mapOf(e.how), e.key, e]]);
      },
      /** Several decisions of one kind made as one, under a label for all. */
      decideAll(some, label, now = Date.now()) {
        const all = some.map((e) => decision(e, now));
        return step(all.length === 1 ? all[0].label : label, all.length ? all[0].how : '', all.map((e) => [mapOf(e.how), e.key, e]));
      },
      /** The marks of links looked at taken off again. */
      unsee(keys, label) {
        const all = keys.filter((key) => seen.has(key));
        return step(all.length === 1 ? seen.get(all[0]).label : label, 'unseen', all.map((key) => [seen, key, null]));
      },
      /** Several decisions at once, taken back at once; those there are already stay. */
      take(some, label) {
        const fresh = some.map(clean).filter((e) => e && !mapOf(e.how).has(e.key));
        return step(label, 'kept', fresh.map((e) => [mapOf(e.how), e.key, e]));
      },
      /** All of them withdrawn, in one step. */
      clear(label) {
        return step(label, 'withdrawn', [items, text, seen].flatMap((map) => [...map.keys()].map((key) => [map, key, null])));
      },
      /** The decision about a reference withdrawn; `of` says which kind: 'item' or 'text'. */
      withdraw(key, of = 'item') {
        const map = of === 'text' ? text : items;
        const e = map.get(key);
        return e ? step(e.label, 'withdrawn', [[map, key, null]]) : 0;
      },
      /** The last step, { label, how, keys, ofText }, or null; `ofText`
          when it says what is a citation. And the last one taken back. */
      last: () => steps[steps.length - 1] || null,
      next: () => undone[undone.length - 1] || null,
      /** The last step taken back; what it was, or null. */
      undo() {
        const s = steps.pop();
        if (!s) return null;
        for (const [map, key, entry] of s.changes.slice().reverse()) put(map, key, entry);
        undone.push(s);
        return s;
      },
      /** The last one taken back made again; what it is, or null. */
      redo() {
        const s = undone.pop();
        if (!s) return null;
        for (const [map, key, , entry] of s.changes) put(map, key, entry);
        steps.push(s);
        return s;
      },
    };
  }

  /**
   * Of decisions kept, those that make a difference here: about a reference
   * this document cites, with an item its library has, and not what the
   * matcher found by itself; and the links looked at that are the same here.
   * `results` holds the matcher's result by key, `aside` the keys of what
   * was put aside.
   */
  function useful(entries, results, aside, byUri) {
    const kept = new Map(entries.filter((e) => WITH_ITEM.has(e.how)).map((e) => [e.key, e]));
    return entries.filter((e) => {
      if (e.how === 'cited') return aside.has(e.key);
      const result = results.get(e.key);
      if (!result) return false;
      if (e.how === 'aside') return true;
      if (e.how === SEEN) {
        const { item } = settle(result, kept.get(e.key) || null, byUri);
        return !!item && item.uri === e.uri;
      }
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

  /* ---------------------------------------------------------------------
     A file of decisions, to go on with in another browser or by another
     person: { format, version, document, saved, names, decisions }
     --------------------------------------------------------------------- */
  const FORMAT = 'zoterify-decisions';

  /** The decisions about the document `name`, and the user's list of
      abbreviated names, as the text of a file. */
  const toFile = ({ name, entries, names }, now = new Date()) => `${JSON.stringify({
    format: FORMAT, version: 1, document: name, saved: now.toISOString(), names: names || '', decisions: entries.map(clean).filter(Boolean),
  }, null, 1)}\n`;

  /** What such a file holds, { name, saved, names, entries }, or null when it is none. */
  function fromFile(text) {
    let all;
    try { all = JSON.parse(text.replace(/^\ufeff/u, '')); } catch (e) { return null; }
    if (!all || all.format !== FORMAT || !Array.isArray(all.decisions)) return null;
    const saved = new Date(all.saved);
    return {
      name: String(all.document || ''), saved: Number.isNaN(saved.getTime()) ? null : saved,
      names: typeof all.names === 'string' ? all.names : '', entries: all.decisions.map(clean).filter(Boolean),
    };
  }

  return { createBook, settle, urisOf, useful, forDocument, toFile, fromFile };
}));

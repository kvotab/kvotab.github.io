/* ==========================================================================
   distributions.html: WHAT THE BROWSER KEEPS

   The page's state is kept in this browser's storage, and is there on the
   next visit. Four things can go wrong with that, and none of them may cost
   the reader what they have made:

   - What is kept cannot be read, or the page does not come up with it. It is
     moved aside whole, under a name of its own, for the reader to open, to
     save as a file or to throw away, and the page starts with its example.
   - The page is left the moment after something was typed. What has not been
     written yet is written as the page goes.
   - The page is open in two windows. What one of them keeps the other takes
     up as soon as it is looked at, so that neither writes over what it has
     not seen.
   - The data are too many for the storage, which holds some five million
     characters. Everything but the largest sets is kept, with a note of how
     many values were left out of it.

     store.open()     what was kept: { state, missing }, { aside: why } or {}
     store.soon()     the state is written after a pause, store.flush() now
     store.look()     what another window has kept since, taken up
     store.started()  the page has come up with what it was given
     store.aside()    what has been moved aside, store.drop(key) throws it away

   No page in it: what things are kept in, the state and what is done with
   another window's are given to it, and tests/test-parts.mjs runs it in Node.
   ========================================================================== */

import { readState, isExample } from './state.js';

export const KEY = 'kvot-distributions';
const ASIDE = `${KEY}.aside`;
const STARTING = `${KEY}.starting`;
/** A start older than this that never came to its end did not come up. */
const STUCK_MS = 20000;
/* Data and text longer than this are left out when there is no room for them. */
const LONG_DATA = 20000;
const LONG_TEXT = 200000;

/* A value as text with its parts in the order of their names, without what is only the page's own while it works. */
const ordered = (v) => JSON.stringify(v, (key, x) => {
  if (key.startsWith('_')) return undefined;
  if (!x || typeof x !== 'object' || Array.isArray(x)) return x;
  return Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]]));
});

/** Whether two states hold the same work: all but the open tab, the selected distribution and the column's width. */
export function sameWork(a, b) {
  const work = ({ tab, active, sideWidth, ...rest }) => ordered(rest);
  return work(a) === work(b);
}

/**
 * @param {Object} opts
 * @param {function(): Storage} opts.box       what things are kept in; may throw
 * @param {function(): Object} opts.state      the state as it is now
 * @param {function(Object)} opts.adopt        takes up another window's state
 * @param {function(string)} opts.say          'large': some data were left out; 'refused': nothing is kept
 * @param {number} [opts.pause]                before a change is written, in ms
 * @param {function(): number} [opts.now]
 */
export function makeStore({ box, state, adopt, say, pause = 500, now = () => Date.now() }) {
  let known = null;       // the text in the storage as this window last wrote or read it
  let dirty = false;
  let timer = null;
  let told = false;
  let held = '';          // why what is kept stays where it is, unread: there was no room to move it aside

  const get = (key) => { try { return box().getItem(key); } catch (e) { return null; } };
  const put = (key, text) => { try { box().setItem(key, text); return true; } catch (e) { return false; } };
  const remove = (key) => { try { box().removeItem(key); } catch (e) { /* nothing is kept */ } };

  /* ---- moved aside ---- */
  const asideKeys = () => Array.from({ length: 9 }, (_, i) => (i ? `${ASIDE}.${i + 1}` : ASIDE));

  /** What has been moved aside: [{ key, why, text }]. */
  function aside() {
    const moved = asideKeys().map((key) => [key, get(key)]).filter(([, t]) => t !== null).map(([key, t]) => {
      const m = /^(\w+) ([\s\S]*)$/.exec(t);
      return m ? { key, why: m[1], text: m[2] } : { key, why: 'unread', text: t };
    });
    return held ? [{ key: KEY, why: held, text: get(KEY) || '' }, ...moved] : moved;
  }

  function setAside(text, why) {
    if (text === null || aside().some((a) => a.text === text)) { remove(KEY); return; }
    const key = asideKeys().find((k) => get(k) === null) || ASIDE;
    if (put(key, `${why} ${text}`)) { remove(KEY); return; }
    /* no room for it twice: moved, or left where it was, and then nothing is written over it */
    remove(KEY);
    if (!put(key, `${why} ${text}`)) { put(KEY, text); held = why; }
  }

  /** What was moved aside thrown away. */
  function drop(key) {
    remove(key);
    if (key === KEY) { held = ''; soon(); }
  }

  /** The page could not start from what it was given. */
  function failed() { setAside(get(KEY), 'failed'); known = null; }

  /* ---- at the start ---- */
  /* How many values a set lacks for the want of room, by the slot of its distribution. */
  const missingFrom = (raw) => (Array.isArray(raw.dists) ? raw.dists : []).filter((d) => d && d.left > 0 && !d.data).map((d) => ({ slot: d.slot, n: d.left }));

  function open() {
    const text = get(KEY);
    if (text === null) { put(STARTING, String(now())); return {}; }
    let raw = null;
    let next = null;
    try { raw = JSON.parse(text); next = readState(raw); } catch (e) { next = null; }
    const began = Number(get(STARTING));
    const why = !next ? 'unread' : began && now() - began > STUCK_MS ? 'stuck' : '';
    put(STARTING, String(now()));
    if (why) { setAside(text, why); return { aside: why }; }
    known = text;
    return { state: next, missing: missingFrom(raw) };
  }

  function started() { remove(STARTING); }

  /* ---- another window's ---- */
  /* The data another window had no room for, where this one has them. */
  function fillIn(raw) {
    const mine = state();
    for (const d of Array.isArray(raw.dists) ? raw.dists : []) {
      if (!d || !(d.left > 0) || d.data) continue;
      const own = mine.dists.find((x) => x.id === d.id);
      if (own && own.data && own.data.length === d.left) d.data = own.data;
    }
    if (raw.fit && raw.fit.left > 0 && !raw.fit.text && mine.fit.text.length === raw.fit.left) raw.fit.text = mine.fit.text;
  }
  function stateOf(text) {
    try { const raw = JSON.parse(text); fillIn(raw); return readState(raw); } catch (e) { return null; }
  }

  /* Whether anything was made here since the last time this window wrote or read: a draw that came, or another tab opened, is not. */
  function changedHere() {
    if (known === null) return !isExample(state());
    const was = stateOf(known);
    return !was || !sameWork(was, state());
  }

  /** Whether another window has kept something else since, which is then taken up; what was made here since comes first. */
  function look() {
    const text = get(KEY);
    if (held || text === null || text === known || (dirty && changedHere())) return false;
    known = text;
    const next = stateOf(text);
    if (!next || sameWork(next, state())) return false;
    adopt(next);
    return true;
  }

  /* ---- writing ---- */
  function write() {
    clearTimeout(timer);
    timer = null;
    if (held) return;
    const there = get(KEY);
    if (there !== null && there !== known && !changedHere()) { look(); dirty = false; return; }
    dirty = false;
    const text = JSON.stringify(state());
    if (text === known) return;
    if (put(KEY, text)) { known = text; return; }
    /* too much for the storage: everything but the largest data */
    const slim = JSON.parse(text);
    for (const d of slim.dists) if (d.data && d.data.length > LONG_DATA) { d.left = d.data.length; d.data = null; }
    if (slim.fit && slim.fit.text && slim.fit.text.length > LONG_TEXT) { slim.fit.left = slim.fit.text.length; slim.fit.text = ''; }
    const lean = JSON.stringify(slim);
    const kept = put(KEY, lean);
    if (kept) known = lean;
    if (!told) say(kept ? 'large' : 'refused');
    told = true;
  }
  function soon() { dirty = true; clearTimeout(timer); timer = setTimeout(write, pause); }
  function flush() { if (dirty) write(); }

  return { open, started, failed, soon, flush, look, aside, drop };
}

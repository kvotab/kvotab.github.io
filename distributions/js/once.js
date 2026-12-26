/* ==========================================================================
   distributions.html: WHAT HAS BEEN WORKED OUT

   A curve of a distribution made from thousands of values, or the shortest
   interval of one, takes long to work out, and stays as it is while the
   others beside it are changed. The page keeps a distribution for as long as
   its spec is the same (ui.js), and this keeps with it the last things that
   were worked out of it, each under a text that says what it is and by which
   settings. Nothing that is kept here is changed by who asks for it.
   ========================================================================== */

const KEEP = 24;
const worked = new WeakMap();   // distribution -> (text -> what came of it), the latest last

/** What `make` gives for the distribution D, worked out once for as long as it is among the last that were asked for. */
export function once(D, what, make) {
  if (!worked.has(D)) worked.set(D, new Map());
  const had = worked.get(D);
  const got = had.has(what) ? had.get(what) : make();
  had.delete(what);
  had.set(what, got);
  if (had.size > KEEP) had.delete(had.keys().next().value);
  return got;
}

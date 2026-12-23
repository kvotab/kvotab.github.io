/* ==========================================================================
   distributions.html: SIGNATURES

   Short strings that change when what they describe changes, kept with a
   result (a Monte Carlo run, a sample, a fit) to tell whether it still
   belongs to the distribution, data and settings on the page.

   Data are compared by content, by FNV-1a over the bits of the numbers, not
   by writing a million numbers into a string. The page never changes a data
   array or a spec in place (an edit makes new ones), so the signature of
   each is worked out once and remembered while the object lives.
   ========================================================================== */

const bits = new Float64Array(1);
const words = new Uint32Array(bits.buffer);
const digests = new WeakMap();
const keys = new WeakMap();

/** The count and an FNV-1a hash of the bits of a list of numbers. */
export function digest(values) {
  const known = digests.get(values);
  if (known) return known;
  let h = 0x811c9dc5;
  for (let i = 0; i < values.length; i++) {
    bits[0] = values[i];
    h = Math.imul(h ^ words[0], 0x01000193);
    h = Math.imul(h ^ words[1], 0x01000193);
  }
  const out = `${values.length}:${h >>> 0}`;
  digests.set(values, out);
  return out;
}

/** A distribution's spec (dist.js) as a string, its data by their digest and a mixture's parts by their own keys. */
export function specKey(spec) {
  const known = keys.get(spec);
  if (known) return known;
  const { data, parts, ...rest } = spec;
  const out = JSON.stringify(rest) + (data ? `|${digest(data)}` : '') + (parts ? `|[${parts.map((p) => `${p.w}*${specKey(p.spec)}`).join('|')}]` : '');
  keys.set(spec, out);
  return out;
}

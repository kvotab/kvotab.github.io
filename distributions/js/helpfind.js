/* ==========================================================================
   distributions.html: SEARCHING THE HELP

   What the search box over the Help's contents finds, as rules on text:
   which places have all the words typed, in what order they are listed, and
   the line shown of each. help.js reads the places from the page and draws
   the list.

   Part of a word finds the word; capitals, accents and raised or lowered
   digits make no difference; several words must all be in one place, in any
   order, or some of them there and the rest in the heading it stands under;
   words between double quotes are looked for as they stand.

   No page in it: tests/test-parts.mjs runs it in Node.
   ========================================================================== */

/* One character as it is compared: may come out as none or as several. */
const plain = (c) => c.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[\u2018\u2019\u2032]/g, '\'').replace(/[\u201c\u201d]/g, '"').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s/g, ' ');

/** A text as it is compared, with the place in the original of each of its characters. */
export function folded(text) {
  let out = '';
  const at = [];
  let i = 0;
  for (const c of String(text)) {
    for (const p of plain(c)) {
      if (!(p === ' ' && out.endsWith(' '))) { out += p; at.push(i); }
    }
    i += c.length;
  }
  at.push(i);
  return { text: out, at };
}

/** The words and quoted phrases of what was typed. */
export function wordsOf(query) {
  const q = folded(query).text;
  return [...q.matchAll(/"([^"]+)"|([^\s"]+)/g)].map((m) => (m[1] ?? m[2]).trim()).filter(Boolean);
}

/** Where the words stand in a text, [from, to) in the original, in order; null when one of them does not. */
export function found(text, words) { return standing(folded(text), words); }

function standing(f, words) {
  const out = [];
  for (const w of words) {
    let i = f.text.indexOf(w);
    if (i < 0) return null;
    for (; i >= 0; i = f.text.indexOf(w, i + w.length)) out.push([f.at[i], f.at[i + w.length]]);
  }
  out.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  /* one within another is one */
  return out.filter((r, i) => !out.slice(0, i).some((q) => r[0] < q[1]));
}

/* The part of a text around the first of the words, in pieces: [text, whether it is one of them]. */
function snippet(text, spans, about = 110) {
  let from = Math.max(0, spans[0][0] - 36);
  if (from > 0) { const space = text.indexOf(' ', from); from = space >= 0 && space < spans[0][0] ? space + 1 : from; }
  let to = Math.min(text.length, Math.max(from + about, spans[0][1]));
  if (to < text.length) { const space = text.lastIndexOf(' ', to); if (space > spans[0][1]) to = space; }
  const out = [];
  if (from > 0) out.push(['… ', false]);
  let i = from;
  for (const [a, b] of spans) {
    if (a >= to) break;
    if (a > i) out.push([text.slice(i, a), false]);
    out.push([text.slice(a, Math.min(b, to)), true]);
    i = Math.min(b, to);
  }
  if (i < to) out.push([text.slice(i, to), false]);
  if (to < text.length) out.push([' …', false]);
  return out;
}

/**
 * The places that have every word: the headings first, then those with all
 * of them in their own text, then those with some of them in their section's
 * heading; each in the order of the text.
 *
 * @param {Array<{title: string, text: string, heading: boolean}>} blocks   title: the section's
 * @param {string} query
 * @param {number} [most]   listed, at most
 * @returns {{total: number, hits: Array<{index: number, title: string, heading: boolean, line: Array}>}}
 */
export function search(blocks, query, most = 60) {
  const words = wordsOf(query);
  if (!words.length) return { total: 0, hits: [] };
  const has = (f, w) => f.text.includes(w);
  const ranked = [[], [], []];
  let title = null;      // the last section's heading, folded once for all of its places
  let over = null;
  blocks.forEach((b, index) => {
    const f = folded(b.text);
    const here = words.filter((w) => has(f, w));
    if (!here.length) return;
    if (b.title !== title) { title = b.title; over = folded(title); }
    if (here.length < words.length && !words.every((w) => has(f, w) || has(over, w))) return;
    ranked[b.heading ? 0 : here.length === words.length ? 1 : 2].push({ index, title: b.title, heading: b.heading, line: snippet(b.text, standing(f, here)) });
  });
  const hits = ranked.flat();
  return { total: hits.length, hits: hits.slice(0, most) };
}

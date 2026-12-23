/*
  dose_coefficients.html: finding words in the Help, the rules.

  The Help is some twenty sections, several of them of dozens of long
  paragraphs. Its box looks for what is typed in every paragraph, list item,
  table row and heading -- a place each -- and lists the places that have
  all of it, each under the section it is in. The rules are here, with no
  page in them (ui-help.js is the page's part, and
  dose_coefficients/tests/test-help-find.mjs runs these in Node):

    fold(text)                  text as it is compared
    squeeze(raw)                a place's text as it reads, and where each
                                character of it stands in the markup's own
    queryTerms(query)           what a query asks for
    indexOf(places)             the places, each under its headings
    findPlaces(entries, terms)  the places that have every term
    matchRanges(folded, terms)  where the terms stand in a place
    bestRange(folded, terms)    the one of them to show first
    snippet(entry, terms)       a place cut to the words found in it
    pathLine(entry)             the headings a place is under, as a line

  Letters are compared folded -- case, the accent on a letter, the quotes,
  dashes and spaces of print against the ones a keyboard has, a small digit
  against the digit -- one character for one, so that a place found in the
  folded text is the same place in the text itself. A radionuclide is found
  as either way of writing it: K-40 finds 40K, and 40K finds K-40.
*/

/* What a keyboard types for what the Help prints. */
const AS_TYPED = {
  '‘': "'", '’': "'", '“': '"', '”': '"',
  '‐': '-', '‑': '-', '‒': '-', '–': '-', '—': '-', '−': '-',
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-', '×': 'x', 'µ': 'u', 'μ': 'u',
};
/* The blanks of print, each a plain one: no-break, thin, narrow no-break. */
const BLANKS = /[\u00a0\u2009\u202f]/g;

/** Text as it is compared, as long as the text it is given, unit for unit. */
export function fold(text) {
  const s = String(text ?? '').replace(BLANKS, ' ');
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i], code = s.charCodeAt(i);
    if (code < 128) { out += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : ch; continue; }
    if (AS_TYPED[ch] !== undefined) { out += AS_TYPED[ch]; continue; }
    // Half of a pair (a rare letter, an emoji) is left as it is.
    if (code >= 0xd800 && code <= 0xdfff) { out += ch; continue; }
    // A letter with an accent is its letter and the accent after it, taken apart.
    const apart = ch.normalize('NFD');
    const low = (apart.length > 1 && apart.charCodeAt(0) < 128 ? apart[0] : ch).toLowerCase();
    out += low.length === 1 ? low : ch;
  }
  return out;
}

/**
 * A place's text as it reads -- the markup's own with every run of blanks
 * and line ends one blank and none at either end -- and, for each character
 * of it, where that character stands in the text given: { text, at }, at
 * one longer than the text, its last the place after the last character.
 */
export function squeeze(raw) {
  const s = String(raw ?? '');
  const at = [];
  let text = '', gap = false, end = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === ' ' || c === '\n' || c === '\t' || c === '\r' || c === '\f') { gap = text !== ''; continue; }
    if (gap) { text += ' '; at.push(i - 1); gap = false; }
    text += c;
    at.push(i);
    end = i + 1;
  }
  at.push(end);
  return { text, at };
}

/** How few letters are looked for: one letter is in every paragraph. */
const FEWEST = 2;
/** How many of the places found are listed; every one is counted. */
export const MOST = 100;

/* A term that reads as a radionuclide, either way round: its other spellings
   too, each only where no letter or digit runs on from it (K-40 is not in
   K-401, nor 40K in 140K). */
const NUCLIDE = /^(?:([a-z]{1,2})-?(\d{1,3})(m\d?)?|(\d{1,3})(m\d?)?-?([a-z]{1,2}))$/;
function term(text) {
  const m = NUCLIDE.exec(text);
  if (!m) return { text, also: [] };
  const [el, a, state] = m[1] ? [m[1], m[2], m[3] || ''] : [m[6], m[4], m[5] || ''];
  return { text, also: [`${el}-${a}${state}`, `${el} ${a}${state}`, `${el}${a}${state}`, `${a}${state}${el}`].filter((s) => s !== text) };
}

/**
 * What a query asks for: its words, folded, each to be found somewhere in a
 * place, and what stands between double quotes as one run of text. Empty
 * where there is too little to look for.
 */
export function queryTerms(query) {
  const q = fold(query).trim();
  const words = [];
  const add = (t) => { if (t && !words.includes(t)) words.push(t); };
  let rest = '', from = 0;
  for (const m of q.matchAll(/"([^"]*)"/g)) {
    rest += `${q.slice(from, m.index)} `;
    add(m[1].replace(/\s+/g, ' ').trim());
    from = m.index + m[0].length;
  }
  // A quote with no partner is not a word to look for.
  rest += q.slice(from).replace(/"/g, ' ');
  for (const word of rest.split(/\s+/)) add(word);
  if (words.join('').length < FEWEST) return [];
  return words.map(term);
}

const alnum = (c) => c !== undefined && /[a-z0-9]/.test(c);
/** Where a term stands in a folded text, as [from, to), from `at` on; null where it does not. */
function nextOf(folded, t, at) {
  let best = null;
  const take = (i, n) => { if (i >= 0 && (!best || i < best[0] || (i === best[0] && i + n > best[1]))) best = [i, i + n]; };
  take(folded.indexOf(t.text, at), t.text.length);
  for (const s of t.also) {
    for (let i = folded.indexOf(s, at); i >= 0; i = folded.indexOf(s, i + 1)) {
      if (alnum(folded[i - 1]) || alnum(folded[i + s.length])) continue;
      take(i, s.length);
      break;
    }
  }
  return best;
}
const has = (folded, t) => nextOf(folded, t, 0) !== null;

/**
 * Every place that can be found, in the order it is read, from the places as
 * the page reads them off the Help: [{ kind, level, id, lead, raw }], kind
 * 'heading' (with its level, 2 to 4), 'text', 'item' or 'row'; id its own
 * address if it has one; lead the bold words a list item begins with, which
 * name it as a heading would. Each comes back as { n, kind, level, id, text,
 * at, folded, path, lead }: n its number among those given; text and at as
 * squeeze has them; id its own, or that of the heading it is under; path the
 * headings it is under, outermost first, the Help's title (level 2) aside.
 * A place with no text is left out.
 */
export function indexOf(places) {
  const out = [], under = [];
  let id = '';
  places.forEach((p, n) => {
    const { text, at } = squeeze(p.raw);
    if (!text) return;
    const folded = fold(text);
    if (p.kind === 'heading') {
      const level = p.level || 3;
      while (under.length && under[under.length - 1].level >= level) under.pop();
      id = p.id || '';
      out.push({ n, kind: 'heading', level, id, text, at, folded, lead: '', path: under.map((u) => u.text) });
      if (level > 2) under.push({ level, text });
      return;
    }
    const lead = squeeze(p.lead).text;
    out.push({ n, kind: p.kind, level: 0, id: p.id || id, text, at, folded, lead, path: [...under.map((u) => u.text), ...(lead ? [lead] : [])] });
  });
  return out;
}

/**
 * Where the terms stand in a folded text: every occurrence of each, as
 * [from, to), in order, with those that touch or overlap made one.
 */
export function matchRanges(folded, terms) {
  const found = [];
  for (const t of terms) for (let r = nextOf(folded, t, 0); r; r = nextOf(folded, t, r[1])) found.push(r);
  found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [];
  for (const r of found) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

/** The width of what is shown of a place found, in characters. */
const WIDTH = 120;
/**
 * The first of those ranges to show, in a place that can be pages long: the
 * one from which most of the different terms are within a window's width.
 */
export function bestRange(folded, terms, width = WIDTH) {
  const ranges = matchRanges(folded, terms);
  let best = null, most = 0;
  for (const r of ranges) {
    const seen = folded.slice(r[0], r[0] + Math.round((2 * width) / 3));
    const n = terms.reduce((k, t) => k + (has(seen, t) ? 1 : 0), 0);
    if (n > most) { best = r; most = n; }
    if (most === terms.length) break;
  }
  return best;
}

/**
 * The places of an index that have every term: { hits, total }, the first
 * `most` of them and how many there are. The sections named after the terms
 * come first, then the list items their bold words name after them, then the
 * rest, each in the order it is read.
 */
export function findPlaces(entries, terms, { most = MOST } = {}) {
  if (!terms.length) return { hits: [], total: 0 };
  const ranks = [[], [], []];
  for (const e of entries) {
    if (!terms.every((t) => has(e.folded, t))) continue;
    const named = e.lead ? fold(e.lead) : '';
    ranks[e.kind === 'heading' ? 0 : named && terms.every((t) => has(named, t)) ? 1 : 2].push(e);
  }
  const all = ranks.flat();
  return { hits: all.slice(0, most), total: all.length };
}

/**
 * A place's text cut to the words found in it: a window about the range that
 * bestRange picks, opened and closed between words, with what is found told
 * apart -- [{ text, found }], in order, an ellipsis where the text goes on.
 */
export function snippet(entry, terms, width = WIDTH) {
  const { text, folded } = entry;
  const ranges = matchRanges(folded, terms);
  let from = 0, to = text.length;
  if (text.length > width) {
    const first = bestRange(folded, terms, width)?.[0] ?? 0;
    // A third of the window before the word, so that what it is said about is read with it.
    from = Math.max(0, Math.min(first - Math.floor(width / 3), text.length - width));
    to = Math.min(text.length, from + width);
    // Between words, where one is near: a window that opens mid-word reads as a misprint.
    if (from > 0) {
      const space = text.indexOf(' ', from);
      if (space >= 0 && space - from < 16 && space < first) from = space + 1;
    }
    if (to < text.length) {
      const space = text.lastIndexOf(' ', to);
      const lastEnd = ranges.reduce((m, r) => (r[0] < to ? Math.max(m, Math.min(r[1], to)) : m), from);
      if (space > from && to - space < 16 && space >= lastEnd) to = space;
    }
  }
  const out = [];
  const say = (a, b, found) => { if (b > a) out.push({ text: text.slice(a, b), found }); };
  if (from > 0) out.push({ text: '…', found: false });
  let at = from;
  for (const [a, b] of ranges) {
    if (b <= from) continue;
    if (a >= to) break;
    const s = Math.max(a, from), e = Math.min(b, to);
    say(at, s, false);
    say(s, e, true);
    at = e;
  }
  say(at, to, false);
  if (to < text.length) out.push({ text: '…', found: false });
  return out;
}

/** The headings a place is under, as one line; a heading with itself last, and `title` where there are none. */
export function pathLine(entry, title = '') {
  const path = entry.kind === 'heading' && entry.level > 2 ? [...entry.path, entry.text] : entry.path;
  return path.length ? path.join(' › ') : title;
}

/**
 * An address for what a list item's bold words name, under its section's:
 * 'help-60' and 'Respiratory tract' make 'help-60-respiratory-tract'.
 */
export function leadId(section, lead, taken = new Set()) {
  const slug = fold(squeeze(lead).text).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').split('-').slice(0, 5).join('-');
  let id = `${section}-${slug || 'item'}`;
  for (let k = 2; taken.has(id); k++) id = `${section}-${slug || 'item'}-${k}`;
  taken.add(id);
  return id;
}

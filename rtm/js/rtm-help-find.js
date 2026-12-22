/* ==========================================================================
   RTM.HTML: FINDING WORDS IN THE HELP, THE RULES

   The Help is some sixty sections and three hundred paragraphs, and its
   contents name the sections, not what is said in them. So the Help tab has
   a box: what is typed in it is looked for in every paragraph, list item,
   table row, listing and heading -- a place each -- and every place that has
   all of the words is listed under the section it is in, to go to.

   The rules are here, with no page in them (rtm-ui-help.js is the page's
   part, and rtm/tests/test-help-find.js runs these in Node):

     fold(text)                   text as it is compared
     squeeze(raw)                 a place's text as it reads, and where each
                                  character of it stands in the markup's own
     queryTerms(query)            what a query asks for
     indexOf(places)              the places, each under its headings
     findPlaces(entries, terms)   the places that have every term
     matchRanges(folded, terms)   where the terms stand in a place
     snippet(entry, terms)        a place cut to the words found in it
     pathLine(entry)              the headings a place is under, as a line

   Letters are compared folded -- case, the accent on a letter, the quotes,
   dashes and spaces of print against the ones a keyboard has, a subscript or
   superscript digit against the digit -- one character for one, so that a
   place found in the folded text is the same place in the text itself,
   which is how the words found are marked where they stand.

   The rules are Kompartment's (kompartment/src/ui/helpsearch.js), which reads
   its Help from Markdown; this page's Help is markup, so a place's text is
   given to indexOf as the page reads it there.

   One global, RtmHelpFind.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmHelpFind = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** What a keyboard types for what the Help prints. */
  const AS_TYPED = {
    '‘': "'", '’': "'", '“': '"', '”': '"',
    '‐': '-', '‑': '-', '‒': '-', '–': '-', '—': '-', '−': '-',
    '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
    '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
    '⁺': '+', '⁻': '-', '₊': '+', '₋': '-', '×': 'x',
  };
  /** The blanks of print, each a plain one: no-break, thin, narrow no-break. */
  const BLANKS = /[\u00a0\u2009\u202f]/g;

  /**
   * Text as it is compared: lower case, a letter without its accent, and the
   * quotes, dashes, blanks and small digits of print as the ones typed. As
   * long as the text it is given, unit for unit.
   */
  function fold(text) {
    const s = String(text == null ? '' : text).replace(BLANKS, ' ');
    let out = '';
    for (let i = 0; i < s.length; i += 1) {
      const ch = s[i];
      const code = s.charCodeAt(i);
      if (code < 128) {
        out += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : ch;
        continue;
      }
      const typed = AS_TYPED[ch];
      if (typed !== undefined) { out += typed; continue; }
      // Half of a pair (a rare letter, an emoji) is left as it is.
      if (code >= 0xd800 && code <= 0xdfff) { out += ch; continue; }
      // A letter with an accent is its letter and the accent after it, taken apart.
      const apart = ch.normalize('NFD');
      const base = apart.length > 1 && apart.charCodeAt(0) < 128 ? apart[0] : ch;
      const low = base.toLowerCase();
      out += low.length === 1 ? low : ch;
    }
    return out;
  }

  /**
   * A place's text as it reads: the markup's own text with every run of
   * blanks and line ends one blank and none at either end -- a paragraph is
   * written over several lines of markup, indented -- and, for each
   * character of it, where that character stands in the text given:
   * { text, at }, at one longer than the text, its last the place after the
   * last character kept.
   */
  function squeeze(raw) {
    const s = String(raw == null ? '' : raw);
    let text = '';
    const at = [];
    let gap = false;
    let end = 0;
    for (let i = 0; i < s.length; i += 1) {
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
  const MOST = 100;

  /**
   * What a query asks for: its words, folded, each to be found somewhere in
   * a place, and what stands between double quotes as one run of text.
   * Empty where there is too little to look for.
   */
  function queryTerms(query) {
    const q = fold(query).trim();
    const terms = [];
    const add = (t) => { if (t && !terms.includes(t)) terms.push(t); };
    const quoted = /"([^"]*)"/g;
    let rest = '';
    let from = 0;
    for (let m = quoted.exec(q); m; m = quoted.exec(q)) {
      rest += `${q.slice(from, m.index)} `;
      add(m[1].replace(/\s+/g, ' ').trim());
      from = quoted.lastIndex;
    }
    // A quote with no partner is not a word to look for.
    rest += q.slice(from).replace(/"/g, ' ');
    for (const word of rest.split(/\s+/)) add(word);
    if (terms.join('').length < FEWEST) return [];
    return terms;
  }

  /**
   * Every place that can be found, in the order it is read, from the places
   * as the page reads them off the Help: [{ kind, level, id, raw }], kind
   * 'heading' (with its level, 2 to 4, and its id), 'text', 'item', 'row' or
   * 'code'. Each comes back as { n, kind, level, id, text, at, folded, path }:
   * n its number among those given, so that the page can go to it; text and
   * at as squeeze has them; id the heading's own, or that of the heading the
   * place is under; path the headings it is under, outermost first, the
   * Help's title (level 2) aside. A place with no text is left out.
   */
  function indexOf(places) {
    const out = [];
    const under = [];
    let id = '';
    places.forEach((p, n) => {
      const { text, at } = squeeze(p.raw);
      if (!text) return;
      if (p.kind === 'heading') {
        const level = p.level || 3;
        while (under.length && under[under.length - 1].level >= level) under.pop();
        id = p.id || '';
        // The heading's own path is what it is under: it is not under itself.
        out.push({ n, kind: 'heading', level, id, text, at, folded: fold(text), path: under.map((h) => h.text) });
        if (level > 2) under.push({ level, text });
        return;
      }
      out.push({ n, kind: p.kind, level: 0, id, text, at, folded: fold(text), path: under.map((h) => h.text) });
    });
    return out;
  }

  /**
   * Where the terms stand in a folded text: every occurrence of each, as
   * [from, to), in order, with those that touch or overlap made one.
   */
  function matchRanges(folded, terms) {
    const found = [];
    for (const term of terms) {
      if (!term) continue;
      for (let at = folded.indexOf(term); at >= 0; at = folded.indexOf(term, at + term.length)) {
        found.push([at, at + term.length]);
      }
    }
    found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const out = [];
    for (const r of found) {
      const last = out[out.length - 1];
      if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
      else out.push([r[0], r[1]]);
    }
    return out;
  }

  /**
   * The places of an index that have every term, the sections named after
   * them first -- a search for `sweeps` is most often for the section called
   * so -- and the rest in the order they are read: { hits, total }, the first
   * `most` of them and how many there are.
   */
  function findPlaces(entries, terms, { most = MOST } = {}) {
    if (!terms.length) return { hits: [], total: 0 };
    const heads = [];
    const rest = [];
    for (const e of entries) {
      let has = true;
      for (const term of terms) {
        if (!e.folded.includes(term)) { has = false; break; }
      }
      if (!has) continue;
      (e.kind === 'heading' ? heads : rest).push(e);
    }
    return { hits: [...heads, ...rest].slice(0, most), total: heads.length + rest.length };
  }

  /**
   * A place's text cut to the words found in it: a window about the first of
   * them, opened and closed between words, with what is found told apart --
   * [{ text, found }], in order, an ellipsis where the text goes on.
   */
  function snippet(entry, terms, width = 110) {
    const { text, folded } = entry;
    const ranges = matchRanges(folded, terms);
    let from = 0;
    let to = text.length;
    if (text.length > width) {
      const first = ranges.length ? ranges[0][0] : 0;
      // A third of the window before the first word found, so that what it is said about is read with it.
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
      const s = Math.max(a, from);
      const e = Math.min(b, to);
      say(at, s, false);
      say(s, e, true);
      at = e;
    }
    say(at, to, false);
    if (to < text.length) out.push({ text: '…', found: false });
    return out;
  }

  /** The headings a place is under, as one line: The model text › <SPECIES>; a heading with itself last. */
  function pathLine(entry, title = '') {
    const path = entry.kind === 'heading' && entry.level > 2 ? [...entry.path, entry.text] : entry.path;
    return path.length ? path.join(' › ') : title;
  }

  return { FEWEST, MOST, fold, squeeze, queryTerms, indexOf, matchRanges, findPlaces, snippet, pathLine };
}));

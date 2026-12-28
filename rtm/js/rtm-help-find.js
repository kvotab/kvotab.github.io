/* ==========================================================================
   RTM.HTML: FINDING WORDS IN THE HELP, THE RULES

   The Help is a hundred sections and more, and its contents name the
   sections, not what is said in them. So the Help tab has a box: what is
   typed in it is looked for in every paragraph, list item, table row,
   listing and heading, and in every (i) panel -- a place each -- and every
   place that has all of the words is listed under the section it is in, to
   go to.

   The rules are here, with no page in them (rtm-ui-help.js is the page's
   part, and rtm/tests/test-help-find.js runs these in Node):

     fold(text)                   text as it is compared
     squeeze(raw)                 a place's text as it reads, and where each
                                  character of it stands in the markup's own
     queryTerms(query)            what a query asks for
     formsOf(term)                a term and the other words for it
     indexOf(places)              the places, each under its headings
     rankOf(folded, terms)        how well a place has them: as words, or as parts of words
     findPlaces(entries, terms)   the places that have every term, the best first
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

  /** The small words of a question, which every other paragraph has: left out of it where it has other words. */
  const SMALL = new Set(['a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'do', 'does', 'for', 'from', 'get', 'getting', 'how', 'i', 'in', 'is', 'it', 'its',
    'my', 'of', 'on', 'or', 'that', 'the', 'there', 'this', 'to', 'what', 'when', 'where', 'which', 'why', 'with', 'you', '?']);

  /**
   * Other words for a thing the Help calls by one name, folded: whoever looks
   * for the first is shown the places that have any of the rest too.
   */
  const OTHER = {
    arrow: ['=>'],
    boundary: ['the end of the column', 'ends of the column'],
    boundaries: ['the ends of the column', 'ends of the column'],
    centre: ['center'],
    center: ['centre'],
    cite: ['citing'],
    citation: ['citing'],
    color: ['colour'],
    colors: ['colours'],
    contact: ['fault report'],
    crash: ['stops', 'stopped'],
    crashes: ['stops', 'stopped'],
    converge: ['tolerances', 'stops'],
    dispersivity: ['dispersion'],
    error: ['wrong', 'refused'],
    export: ['save'],
    'half-life': ['ln(2)'],
    halflife: ['half-life', 'ln(2)'],
    inlet: ['left end'],
    kinetics: ['rate law', 'rate laws', 'at a rate'],
    kinetic: ['rate law', 'at a rate'],
    legend: ['curves'],
    license: ['licence'],
    mesh: ['grid'],
    molarity: ['mol/l'],
    molality: ['mol/kgw'],
    negative: ['below zero', 'below nought'],
    outlet: ['right end'],
    oxidation: ['redox'],
    print: ['paper'],
    reduction: ['redox'],
    retardation: ['r='],
    sorption: ['kd', 'surface complexation'],
    started: ['first model', 'start here'],
    sulfate: ['sulphate', 'so4'],
    sulphate: ['sulfate', 'so4'],
    timestep: ['step'],
    troubleshooting: ['goes wrong'],
    tutorial: ['first model'],
    unit: ['units'],
    validation: ['checked', 'compared with'],
    verification: ['checked', 'compared with'],
  };

  /**
   * What a query asks for: its words, folded, each to be found somewhere in
   * a place, and what stands between double quotes as one run of text. The
   * small words of a question are left out, "how do I hold the pH" asking for
   * hold and ph; and so is a letter by itself, beside a longer word. Empty
   * where there is too little to look for.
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
    // A question's own marks are none of its words: "how fast?", "Kd, R".
    const words = rest.split(/\s+/).map((w) => w.replace(/^[(,;]+|[?!,;:]+$/g, '')).filter(Boolean);
    const long = words.filter((w) => !SMALL.has(w) && w.length > 1);
    for (const word of long.length || terms.length ? long : words) add(word);
    if (terms.join('').length < FEWEST) return [];
    return terms;
  }

  /** A term, and the other words for it. */
  const formsOf = (term) => (Object.prototype.hasOwnProperty.call(OTHER, term) ? [term, ...OTHER[term]] : [term]);

  /** Whether a character is part of a word: a letter or a digit. */
  const inWord = (ch) => ch !== undefined && ch !== '' && /[a-z0-9\u00df-\uffff]/.test(ch);

  /**
   * How well one term stands in a folded text: 3 as a word of its own, 2 as
   * the beginning of one, 1 inside one -- "mm" in "comments" -- and 0 where
   * it is not there; half a step less for another word for it.
   */
  function termRank(folded, term) {
    let best = 0;
    formsOf(term).forEach((form, i) => {
      for (let at = folded.indexOf(form); at >= 0 && best < 3; at = folded.indexOf(form, at + 1)) {
        const opens = !inWord(folded[at - 1]) || !inWord(form[0]);
        const closes = !inWord(folded[at + form.length]) || !inWord(form[form.length - 1]);
        best = Math.max(best, (opens ? (closes ? 3 : 2) : 1) - (i ? 0.5 : 0));
      }
    });
    return best;
  }

  /** How well a place has the terms: as well as it has the one it has least well; 0 where one is missing. */
  function rankOf(folded, terms) {
    let least = Infinity;
    for (const term of terms) {
      least = Math.min(least, termRank(folded, term));
      if (!least) return 0;
    }
    return least === Infinity ? 0 : least;
  }

  /**
   * Every place that can be found, in the order it is read, from the places
   * as the page reads them off the Help: [{ kind, level, id, raw }], kind
   * 'heading' (with its level, 1 to 4, and its id), 'text', 'item', 'row',
   * 'code', or 'panel' for an (i) panel, which is under no heading and has a
   * name of its own. Each comes back as { n, kind, level, id, text, at,
   * folded, path }: n its number among those given, so that the page can go
   * to it; text and at as squeeze has them; id the heading's own, or that of
   * the heading the place is under; path the headings it is under, outermost
   * first, the Help's title aside. A place with no text is left out.
   *
   * title: the level of the Help's own title, 2 where nothing is said. The
   * Help of rtm.html has its parts at that level and says 1; the other pages'
   * have none.
   */
  function indexOf(places, { title = 2 } = {}) {
    const out = [];
    const under = [];
    let id = '';
    places.forEach((p, n) => {
      const { text, at } = squeeze(p.raw);
      if (!text) return;
      if (p.kind === 'panel') {
        out.push({ n, kind: 'panel', level: 0, id: '', text, at, folded: fold(text), path: [p.name], named: fold(p.name), key: p.key });
        return;
      }
      if (p.kind === 'heading') {
        const level = p.level || 3;
        while (under.length && under[under.length - 1].level >= level) under.pop();
        id = p.id || '';
        // The heading's own path is what it is under: it is not under itself.
        out.push({ n, kind: 'heading', level, id, text, at, folded: fold(text), path: under.map((h) => h.text), title: level <= title });
        if (level > title) under.push({ level, text });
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
      for (const form of formsOf(term)) {
        for (let at = folded.indexOf(form); at >= 0; at = folded.indexOf(form, at + form.length)) {
          found.push([at, at + form.length]);
        }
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
   * The places of an index that have every term: { hits, total }, the first
   * `most` of them and how many there are. The sections named after the terms
   * come first -- a search for `sweeps` is most often for the section called
   * so -- and the (i) panels so named with them, then the rest. Among each,
   * those that have the terms as words come before those that have them as
   * the beginnings of words, and those before the ones that have them inside
   * others; and the equal ones stand in the order they are read.
   */
  function findPlaces(entries, terms, { most = MOST } = {}) {
    if (!terms.length) return { hits: [], total: 0 };
    const found = [];
    entries.forEach((e, i) => {
      const rank = rankOf(e.folded, terms);
      if (!rank) return;
      const named = e.kind === 'heading' ? 2 : e.kind === 'panel' && rankOf(e.named, terms) ? 1 : 0;
      found.push({ e, i, rank, named });
    });
    found.sort((a, b) => (b.named > 0) - (a.named > 0) || b.rank - a.rank || b.named - a.named || a.i - b.i);
    return { hits: found.slice(0, most).map((f) => f.e), total: found.length };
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
        // Nor does it end within a word that was found: the window stops before it, unless it is the first.
        const cut = ranges.find((r) => r[0] < to && r[1] > to && r[0] > first);
        if (cut) to = text.lastIndexOf(' ', cut[0]) > from ? text.lastIndexOf(' ', cut[0]) : cut[0];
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
    const path = entry.kind === 'heading' && !entry.title ? [...entry.path, entry.text] : entry.path;
    return path.length ? path.join(' › ') : title;
  }

  return { FEWEST, MOST, SMALL, OTHER, fold, squeeze, queryTerms, formsOf, rankOf, indexOf, matchRanges, findPlaces, snippet, pathLine };
}));

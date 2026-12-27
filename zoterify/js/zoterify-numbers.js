/* ==========================================================================
   ZOTERIFY.HTML: RAISED NUMBERS, AND NUMBERS IN ROUND BRACKETS

   "[3]" is a citation nearly wherever it stands. "text³" and "text (3)" are
   so in a document that cites in that way, and even there "10³", "m²",
   "R²", "¹⁴C", "Eq. (3)", "ten (10)" and the mark of a note under a table
   are none. What tells them apart is what stands around the number, and the
   numbered reference list the document has.

     raised(paras, { skip, last })   the raised numbers that may cite, by
                                     paragraph: a Map of its index to
                                     [{ start, end, nums, why }], nums being
                                     [number, [start, end)] of each work
     round(text, groups, { cell, last })
                                     of the numbers in round brackets in one
                                     paragraph, { start, end, nums }, those
                                     that may cite, each with its `why`
     listNumber(paragraph)           the number an entry of a reference list
                                     begins with in one of the forms that a
                                     list cited so has -- "¹Smith", "(1)
                                     Smith", "1<tab>Smith" -- as { num, rest }

   A paragraph is what zoterify-docx.js gives: { text, story, level, cell,
   raised, fixed }. `skip` holds the paragraphs that are not read, the
   reference lists above all. `last` is the highest number of the list that
   a citation belongs to, Infinity when there is no list; for raised it is a
   function of the paragraph's index.

   What is certainly none is left out. What may be either is given with the
   reason it is put aside for, `why`:
     power    raised after a number, a letter or a bracket: "35³", "x²"
     count    in brackets after a number: "12 (3)"
     alone    alone in a cell of a table
     number   higher than the list goes
   and '' for a citation. A raised number may be typed as one, "³", or be a
   number in raised type: to this they are the same.

   Runs under Node for zoterify/tests/ and in the browser as ZFNumbers.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ZFNumbers = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------------------------------------------------------------------
     Numbers as they are written
     --------------------------------------------------------------------- */
  const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  const RAISED_RE = /[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]/gu;
  /** Digits typed as raised ones made plain ones: a text of the same length. */
  const plain = (text) => text.replace(RAISED_RE, (c) => (c === '⁻' ? '-' : String(RAISED.indexOf(c))));

  const ONE = '[1-9]\\d{0,2}';
  const PART = `${ONE}(?:\\s*[-‐‑–—]\\s*${ONE})?`;
  const NUMBERS = new RegExp(`^${PART}(?:\\s*[,;]\\s*${PART})*$`, 'u');

  /** The numbers of "1, 4–6" that stands at `at`, each with its place, that
      of the whole "4–6" for each of its three; null when it is no such list. */
  function numbersIn(text, at) {
    if (!NUMBERS.test(text)) return null;
    const out = [];
    for (const m of text.matchAll(new RegExp(PART, 'gu'))) {
      const [a, b = a] = m[0].match(/\d+/gu).map(Number);
      if (b < a || b - a > 300) return null;
      for (let n = a; n <= b; n++) out.push([n, [at + m.index, at + m.index + m[0].length]]);
    }
    return out;
  }

  /** The line that [a, b) is in, [start, end): lines and the cells of a row are cut by breaks and tabs. */
  function lineOf(text, a, b) {
    const before = text.slice(0, a);
    const after = text.slice(b).search(/[\n\t]/u);
    return [Math.max(before.lastIndexOf('\n'), before.lastIndexOf('\t')) + 1, after < 0 ? text.length : b + after];
  }

  /* ---------------------------------------------------------------------
     Raised numbers
     --------------------------------------------------------------------- */

  /** The raised pieces of a paragraph, [start, end), those joined that a
      comma or a dash in ordinary type stands between: "³,⁴". */
  function raisedPieces(p, text) {
    const typed = Array.from(p.text.matchAll(RAISED_RE), (m) => [m.index, m.index + 1]);
    const all = [...(p.raised || []), ...typed].map(([a, b]) => [a, b]).sort((x, y) => x[0] - y[0]);
    const out = [];
    for (const [a, b] of all) {
      const last = out[out.length - 1];
      const between = last ? text.slice(last[1], a) : '';
      const joins = last && (a <= last[1] || /^\s*[,;\-‐‑–—]\s*$/u.test(between)
        || (/^\s*$/u.test(between) && (/[,;\-‐‑–—]\s*$/u.test(text.slice(last[0], last[1])) || /^\s*[,;\-‐‑–—]/u.test(text.slice(a, b)))));
      if (joins) last[1] = Math.max(last[1], b); else out.push([a, b]);
    }
    return out;
  }

  // What a raised number makes a power of. A length is squared wherever it
  // stands, and what is under a stroke: "5 m²", "kg/s²". Any other unit
  // after its number is not: "for 3 h²" cites.
  const LENGTH = /(?:(?:^|[^\p{L}])(?:[pnµμmcdk]?m|Å)|(?:\d\s*|[/·⋅*×]\s*)(?:in|ft|yd|mi)|[/·⋅*×]\s*\p{L}{1,4})$/u;
  const MEASURED = /\d\s+[µμ\p{L}]{1,3}$/u;
  // A letter alone is a variable, "R²", but not after what it is the letter of: "vitamin D³".
  const LETTER = /(?:^|[^\p{L}\p{N}])\p{L}$/u;
  const LETTERED = /(?:vitamins?|hepatitis|types?|groups?|class(?:es)?|grades?|categor(?:y|ies)|panels?|factors?|proteins?|compounds?|samples?|sites?|models?|phases?|append(?:ix|ices)|tables?|figures?|sections?|parts?|typ|grupp|klass|kategori|bilaga|tabell|figur|del|modell|prov)\s+\p{L}$/iu;
  const YEAR_BEFORE = /(?:^|[^\d.,])(?:1[89]|20)\d{2}$/u;

  /** Whether what stands before a raised number makes it no citation, true, or perhaps none, 'power'; else ''. */
  function notCited(before, nums) {
    if (/(?:^|[^\d])10$/u.test(before)) return true;
    const single = nums.length === 1 ? nums[0][0] : 0;
    if (!single) return '';
    if (/\d$/u.test(before)) return YEAR_BEFORE.test(before) ? '' : 'power';
    if (single <= 4 && LENGTH.test(before)) return true;
    if (MEASURED.test(before) || LETTERED.test(before)) return '';
    if (LETTER.test(before) || /\d(?!(?:st|nd|rd|th|D)$)\p{L}{1,2}$/u.test(before)) return 'power'; // "m²K⁴"
    if (single <= 4 && /[)\]]$/u.test(before)) {
      const open = before.lastIndexOf(before.endsWith(')') ? '(' : '[');
      const inside = open < 0 ? '' : before.slice(open + 1, -1);
      if (inside && (/[+−*/×·^]|\s[-–]\s/u.test(inside) || !/\p{L}{3}|=/u.test(inside))) return 'power';
    }
    return '';
  }

  const words = (text) => (text.match(/[\p{L}\p{N}]+/gu) || []).length;
  const SENTENCE_END = /[.!?:;]["”’)]*\s*[\d\s,;–-]*$/u;

  function raised(paras, { skip, last }) {
    const found = new Map(); // paragraph -> its marks
    const notes = []; // [paragraph, number] of those that begin with a raised number
    paras.forEach((p, i) => {
      if (skip.has(i) || Number.isInteger(p.level)) return;
      const text = plain(p.text);
      const marks = [];
      for (const [from, to] of raisedPieces(p, text)) {
        const piece = text.slice(from, to);
        const start = from + piece.search(/[^\s,;]|$/u);
        const end = to - (piece.length - piece.replace(/[\s,;]+$/u, '').length);
        const nums = end > start ? numbersIn(text.slice(start, end), start) : null;
        if (!nums || (p.fixed || []).some(([a, b]) => a < end && b > start)) continue;
        const before = text.slice(lineOf(text, start, end)[0], start);
        if (!before.trim()) { // the number of a note, a mark of its own, "¹⁴C"
          if (!text.slice(0, start).trim() && nums.length === 1 && text.slice(end).trim()) notes.push([i, nums[0][0]]);
          continue;
        }
        if (/^[\p{L}\p{N}]/u.test(text.slice(end))) continue; // "UO₂ of ²³⁵U"
        const none = notCited(before, nums);
        if (none !== true) marks.push({ start, end, nums, why: none || (nums.some(([n]) => n > last(i) + 5) ? 'number' : '') });
      }
      if (marks.length) found.set(i, marks);
    });
    leaveNotes(paras, found, notes);
    leaveAuthors(paras, found, skip);
    return found;
  }

  const CAPTION = /^\s*(?:table|tabell|tabelle|tab|figure|figur|fig|abbildung)\b/iu;

  /** The marks that notes typed under a table or a text explain: those with
      the note's number in the table above it, or in the paragraph nearest above. */
  function leaveNotes(paras, found, notes) {
    const isNote = new Set(notes.map(([i]) => i));
    const has = (k, n) => (found.get(k) || []).some((m) => m.nums.some(([v]) => v === n));
    const drop = (k, n) => { if (has(k, n)) found.set(k, found.get(k).filter((m) => !m.nums.some(([v]) => v === n))); };
    for (const [i, n] of notes) {
      const { story } = paras[i];
      for (let k = i - 1; k >= Math.max(0, i - 60) && paras[k].story === story && !Number.isInteger(paras[k].level); k--) {
        if (isNote.has(k) || !paras[k].text.trim()) continue;
        if (paras[k].cell && !paras[i].cell) {
          for (; k >= 0 && (paras[k].cell || !paras[k].text.trim()); k--) drop(k, n);
          if (k >= 0 && CAPTION.test(paras[k].text)) drop(k, n);
          break;
        }
        if (has(k, n)) { drop(k, n); break; }
      }
    }
  }

  /** The marks after the names of the document's own authors, which stand
      before its first paragraph of text, in a line that is no sentence. */
  function leaveAuthors(paras, found, skip) {
    const first = paras.findIndex((p, i) => p.story === 'body' && !p.cell && !skip.has(i) && !Number.isInteger(p.level) && words(p.text) >= 25 && SENTENCE_END.test(plain(p.text)));
    for (const [i, marks] of found) {
      if (i >= first || SENTENCE_END.test(plain(paras[i].text))) continue;
      if (marks.every((m) => /\p{Lu}[\p{L}\p{M}'’‐-]*\.?,?\s?$/u.test(plain(paras[i].text).slice(0, m.start)))) found.delete(i);
    }
  }

  /* ---------------------------------------------------------------------
     Numbers in round brackets
     --------------------------------------------------------------------- */

  // What a number in brackets is the number of, and not a citation after.
  const LABEL = new RegExp(`(?:^|[^\\p{L}])(?:${[
    'eqs?', 'eqns?', 'equations?', 'ekv', 'ekvation(?:en|er|erna)?', 'gleichung(?:en)?', 'gl', 'formulae?', 'formulas', 'formel', 'formeln', 'formlerna?',
    'expressions?', 'inequalit(?:y|ies)', 'figs?', 'figures?', 'figur(?:en|er|erna)?', 'abb', 'tables?', 'tab', 'tabell(?:en|er|erna)?',
    'sections?', 'sects?', 'secs?', 'avsnitt(?:et|en)?', 'chapters?', 'chaps?', 'kapitel', 'kap', 'appendi(?:x|ces)', 'bilag(?:a|or)',
    'steps?', 'steg(?:en|et)?', 'reactions?', 'reaktion(?:en|er|erna)?', 'theorems?', 'lemmas?', 'nos?', 'nrs?', 'pages?', 'pp?', 'sid(?:a|an|or)?', 'columns?', 'kolumn(?:en|er)?',
  ].join('|')})\\.?\\s*$`, 'iu');
  // The same of words that are as often what is cited: with a capital, inside a sentence.
  const NAMED = /[\p{L},;]\s+(?:Assumption|Case|Class|Condition|Definition|Group|Hypothesis|Item|Level|Line|Method|Model|Phase|Point|Problem|Proposition|Question|Row|Sample|Scenario|Series|Stage|Type|Antagande|Fall|Fråga|Grupp|Klass|Metod|Modell|Nivå|Punkt|Rad|Steg|Typ)\s*$/u;
  // Between two of them: "Eqs. (3) and (4)".
  const GOES_ON = /^\s*(?:,|;|and|och|or|eller|und|to|till|through|bis|[-‐‑–—]|,\s*(?:and|och|or|eller))\s*$/u;
  const JOINS = /(?:^|\s)(?:and|or|och|eller|samt|und|oder)\s+$/iu;

  const NUMERALS = new Map(Object.entries({
    1: 'one en ett', 2: 'two två', 3: 'three tre', 4: 'four fyra', 5: 'five fem', 6: 'six sex', 7: 'seven sju', 8: 'eight åtta', 9: 'nine nio', 10: 'ten tio',
    11: 'eleven elva', 12: 'twelve tolv', 13: 'thirteen tretton', 14: 'fourteen fjorton', 15: 'fifteen femton', 16: 'sixteen sexton', 17: 'seventeen sjutton',
    18: 'eighteen arton', 19: 'nineteen nitton', 20: 'twenty tjugo', 30: 'thirty trettio', 40: 'forty fyrtio', 50: 'fifty femtio',
  }).flatMap(([n, names]) => names.split(' ').map((w) => [w, Number(n)])));

  function round(text, groups, { cell, last }) {
    const all = groups.slice().sort((a, b) => a.start - b.start);
    const listed = enumerators(text, all);
    const out = [];
    let labelled = null; // the last one left out for what it is the number of
    for (const g of all) {
      const [from, to] = lineOf(text, g.start, g.end);
      const [before, after] = [text.slice(from, g.start), text.slice(g.end, to)];
      const single = g.nums.length === 1 ? g.nums[0][0] : 0;
      if (listed.has(g) || /[\p{L}\p{N}]$/u.test(before) || /^[\p{L}\p{N}]/u.test(after)) continue;
      if (!before.trim() || !/\S/u.test(before + after)) {
        // The number of an equation, or of a paragraph; in a table it may be the source of the row.
        if (cell && !after.replace(/[.,;]/gu, '').trim()) out.push(Object.assign(g, { why: 'alone' }));
        continue;
      }
      if (/\s{2,}$/u.test(before) && !after.trim()) continue; // an equation's at the margin
      if (LABEL.test(before) || NAMED.test(before) || (labelled && labelled.end >= from && GOES_ON.test(text.slice(labelled.end, g.start)))) { labelled = g; continue; }
      const word = /(\p{L}+)\s*$/u.exec(before);
      if (single && word && NUMERALS.get(word[1].toLowerCase()) === single) continue;
      const counted = /\d\s*$/u.test(before) && !YEAR_BEFORE.test(before.trimEnd());
      if (counted && cell) continue;
      const high = Math.max(...g.nums.map(([n]) => n));
      if (high > last + 5) continue;
      out.push(Object.assign(g, { why: counted ? 'count' : high > last ? 'number' : '' }));
    }
    return out;
  }

  /** Those that number the parts of a sentence, "(1) the first, (2) the second and (3) the last". */
  function enumerators(text, all) {
    const placed = all.filter((g) => g.nums.length === 1 && /^\s+["“‘]?\p{L}/u.test(text.slice(g.end))
      && (/(?:^|[:;,.–—\n])\s*$/u.test(text.slice(0, g.start)) || JOINS.test(text.slice(0, g.start))));
    const out = new Set();
    let run = [];
    for (const g of [...placed, null]) {
      if (g && g.nums[0][0] === run.length + 1) { run.push(g); continue; }
      if (run.length > 1) for (const r of run) out.add(r);
      run = g && g.nums[0][0] === 1 ? [g] : [];
    }
    return out;
  }

  /* ---------------------------------------------------------------------
     The number of an entry
     --------------------------------------------------------------------- */
  function listNumber(p) {
    const text = plain(p.text);
    const lead = /^\s*/u.exec(text)[0].length;
    const up = raisedPieces(p, text).find(([a]) => a <= lead);
    if (up) {
      const num = /^\s*([1-9]\d{0,2})\s*$/u.exec(text.slice(0, up[1]));
      const rest = p.text.slice(up[1]).trim();
      return num && /^[\p{L}“"]/u.test(rest) ? { num: Number(num[1]), rest } : null;
    }
    const m = /^\s*(?:\(([1-9]\d{0,2})\)\s*|([1-9]\d{0,2})(?:\s*\t\s*|\s+))(?=[\p{L}“"])/u.exec(p.text);
    return m ? { num: Number(m[1] || m[2]), rest: p.text.slice(m[0].length) } : null;
  }

  return { raised, round, listNumber, numbersIn };
}));

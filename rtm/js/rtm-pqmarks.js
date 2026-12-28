/* ==========================================================================
   RTM.HTML: WHAT PHREEQC WRITES WHERE IT HAS NO NUMBER, THE RULES

   Every cell of a selected output holds a number. Where there is none to give
   -- a water with no sulphate has no saturation index of gypsum and no activity
   of SO4-2 -- PHREEQC writes one of its own that stands for "there is none".
   Taken for a number, it puts gypsum a thousand orders of magnitude under
   saturation, and a median, a curve or a map's colours with it. These are the
   ones PHREEQC 3.8.6 writes, which is the one the page runs:

     -999.999           under -saturation_indices and -activities: the columns
                        si_ and la_
     -99.99             SI(), LA() and LM() in a USER_PUNCH
     -99                SI() of a mineral the database does not have; and the
                        time, the step and the distance (dist_x) of a
                        calculation that has none, as a SOLUTION's
     -999.9, -999.99    LK_PHASE() and LK_SPECIES() of what the database does
                        not have
     -9999.999          an isotope's ratio, or a calculated value, without one
     1e-99              MOL() and ACT() of a species the water has none of,
                        which is as good as nought and is read as it

     isMark(name, v, lost)   whether the value v in the column `name` is a mark.
                             lost: PHREEQC said that the database lacks a
                             mineral the input asks for, so that -99 is one in
                             any column
     given(name, v, lost)    the number, or null where there is none: a mark, a
                             text, nothing
     kindOf(name)            { kind, thing }: what a column is of, by its heading
     said(columns, word, shown)   what a note says of the columns that have
                             marks: [{ name, none, of }], `none` of `of` waters;
                             shown: how the page shows it, 'dash' in a table,
                             'gap' in a curve
     standsFor(name, v)      what a mark stands for, in words
     listed(head, rows, lost)   the marks in a table: [{ name, mark, times }],
                             in the order of its columns; a calculation without
                             a time or a step, as every SOLUTION is, is not
                             listed. lost: the headings under which -99 is one,
                             PHREEQC's own where it said what isMark's `lost`
                             is
     inFile(list)            what is said of a file that has them

   What is saved keeps PHREEQC's numbers as they are, marks and all, with a word
   on what they are. A table of the reader's own, a batch saved and opened again
   among them, is read by the same rule, but for -99, which may be a real one.

   No page in it. One global, RtmPqMarks.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmPqMarks = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MARKS = new Set([-999.999, -99.99, -9999.999, -999.99, -999.9]);
  /** The columns PHREEQC heads itself in which -99 is a calculation's having no such thing. */
  const CLOCKS = new Map([['time', 'time'], ['step', 'step'], ['dist_x', 'distance']]);
  /** What the BASIC functions MOL and ACT give for a species that is not there. */
  const NOUGHT = 1e-99;

  function isMark(name, v, lost) {
    // Nearly every value is above them all.
    if (!(v <= -99)) return false;
    return MARKS.has(v) || (v === -99 && (!!lost || CLOCKS.has(name)));
  }

  function given(name, v, lost) {
    if (typeof v !== 'number' || !Number.isFinite(v) || isMark(name, v, lost)) return null;
    return v === NOUGHT ? 0 : v;
  }

  function kindOf(name) {
    const text = String(name);
    if (CLOCKS.has(text)) return { kind: 'clock', thing: CLOCKS.get(text) };
    const m = /^(si|la|lm|I|V)_(.+)$/.exec(text);
    if (!m) return { kind: 'value', thing: text };
    if (m[1] === 'si') return { kind: /\(g\)$/.test(m[2]) ? 'gas' : 'mineral', thing: m[2] };
    if (m[1] === 'I') return { kind: 'isotope', thing: m[2] };
    if (m[1] === 'V') return { kind: 'value', thing: m[2] };
    return { kind: 'species', thing: m[2] };
  }

  const count = (n) => n.toLocaleString('en');
  /** At most so many columns are named in a note; the rest are counted. */
  const NAMED = 6;

  /** One column's sentence: how many of the waters have none of it, and why. */
  function saidOfOne({ kind, thing, none, of }, word) {
    const all = none >= of;
    const start = all ? (of === 1 ? 'There is no' : `None of the ${count(of)} ${word} has`)
      : `${count(none)} of ${count(of)} ${word} ${none === 1 ? 'has' : 'have'} no`;
    const any = all && of > 1;
    if (kind === 'value') {
      return `${start} ${any ? 'a number' : 'number'} for ${thing}: PHREEQC wrote its mark for a mineral or a species that is not there.`;
    }
    const from = of === 1 ? 'the water' : !all && none === 1 ? 'it' : 'them';
    return `${start} such ${any ? (/^[aeiou]/.test(kind) ? 'an ' : 'a ') : ''}${kind}, ${thing}: an element of it is missing from ${from}.`;
  }

  function said(columns, word = 'waters', shown = 'dash') {
    // A calculation with no time and no step is what every SOLUTION is: nothing to be told of.
    const cols = columns.map((c) => ({ ...c, ...kindOf(c.name) })).filter((c) => c.none > 0 && c.kind !== 'clock');
    if (!cols.length) return '';
    if (cols.length === 1) {
      const c = cols[0];
      return `${saidOfOne(c, word)}${shown !== 'gap' ? '' : c.none >= c.of ? ' There is no curve of it.' : ' Its curve has a gap there.'}`;
    }
    const each = cols.slice(0, NAMED).map(({ thing, none, of }, i) => {
      const all = none >= of;
      if (i) return `${thing} in ${all ? `all ${count(of)}` : count(none)}`;
      return `${thing} in ${all ? `all ${count(of)}` : `${count(none)} of ${count(of)}`} ${word}`;
    });
    const more = cols.length - each.length;
    return `${shown === 'gap' ? 'A curve has a gap' : 'A dash stands'} where a water lacks an element of the mineral, gas or species, so that `
      + `PHREEQC has no number for it: ${each.join(', ')}${more ? `, and ${count(more)} column${more === 1 ? '' : 's'} more` : ''}.`;
  }

  function standsFor(name, v) {
    if (v === -99 && CLOCKS.has(name)) return `a calculation with no ${CLOCKS.get(name)} of its own, as a SOLUTION's`;
    if (v === -99) return 'a mineral or a gas that the database does not have';
    if (v === -999.9 || v === -999.99) return 'a log K of what the database does not have';
    if (v === -9999.999) return 'an isotope or a calculated value that has no number';
    const { kind, thing } = kindOf(name);
    return kind === 'value' ? 'a mineral, a gas or a species that the water has none of'
      : `no such ${kind}, ${thing}: an element of it is missing from the water`;
  }

  function listed(head, rows, lost = []) {
    const out = [];
    // A heading the reader's table has too is written "si_Gypsum, PHREEQC" where a batch is saved.
    head.map((h) => String(h).replace(/, PHREEQC$/, '')).forEach((name, k) => {
      if (CLOCKS.has(name)) return;
      const seen = new Map();
      const none = lost.includes(head[k]);
      for (const r of rows) if (typeof r[k] === 'number' && isMark(name, r[k], none)) seen.set(r[k], (seen.get(r[k]) || 0) + 1);
      for (const [mark, times] of seen) out.push({ name, mark, times });
    });
    return out;
  }

  function inFile(list) {
    if (!list.length) return '';
    const marks = [...new Set(list.map((x) => x.mark))];
    const one = marks.length === 1;
    const each = marks.map((mark) => {
      const names = list.filter((x) => x.mark === mark).map((x) => x.name);
      return `${mark} in ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}`;
    });
    return `${each.join('; ')}: ${one ? 'that is no number, but PHREEQC\'s mark' : 'those are no numbers, but PHREEQC\'s marks'} for what is not there.`;
  }

  return { isMark, given, kindOf, said, standsFor, listed, inFile };
}));

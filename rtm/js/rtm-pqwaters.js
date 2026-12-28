/* ==========================================================================
   RTM.HTML: THE WATERS OF A TABLE, BY NAME AND IN ORDER

   A table of waters has a row for each, and mostly a column that says which
   it is: "Hill 2", "KFM01A", sample 1041. What the Batch tab says of a water
   it says with that name, and with its row's number, which tells two of the
   same name apart. What is here has no page in it:

     nameColumn(columns, rows)   which column that is, as far as can be told:
                                 one that is called a name (name, sample,
                                 well, borehole, prov ...), else the first
                                 whose values are words, nearly all of them
                                 different. -1 where there is none
     candidates(columns, rows)   the columns that could be it: called a name,
                                 or of words
     columnOf(columns, rows, chosen)   the one to go by: the one a reader has
                                 chosen, NONE for the row's number alone, else
                                 as nameColumn has it
     nameOf(columns, k, row)     a water's name from its row, as it is said:
                                 the text, or with its heading where it is a
                                 number ("Sample 1041"); '' where the row has
                                 none
     inOrder(list, valueOf, down)   a list by a value of each, the least first
                                 or the greatest; what has no value stands
                                 last either way, and what has the same stays
                                 in the order it was in

   rtm/tests/test-pqwaters.js runs these in Node.

   One global, RtmPqWaters.
   ========================================================================== */
(function (root, factory) {
  const inNode = typeof module !== 'undefined' && module.exports;
  const api = factory();
  if (inNode) module.exports = api;
  else root.RtmPqWaters = api;
}(typeof self !== 'undefined' ? self : this, () => {
  'use strict';

  /** What is chosen for the row's number alone. A table's heading is trimmed, so none is this. */
  const NONE = ' ';
  /** The longest a name is where it is said in a sentence; the table and the files have it whole. */
  const LONGEST = 60;

  // What a column of names is called, in English and in Swedish: a name by itself, or what is named with or without
  // "name", "id", "no" after it. "No" alone is as good as the row's number, and a salt's or a gas's formula is none.
  const THING = 'waters?|samples?|wells?|bore ?holes?|sites?|stations?|locations?|locality|springs?|lakes?|specimens?|points?|places?'
    + '|vatten|vattenprov|prov|borrhål|brunn|brunnar|plats|punkt|provpunkt|provplats|källa|sjö|lokal';
  const KIND = 'names?|ids?|no\\.?|nr\\.?|number|code|label|key|namn|nummer|kod|beteckning|märkning';
  const CALLED = new RegExp(`^(?:(?:${THING})(?:[ _-]?(?:${KIND}))?|names?|ids?|id ?code|code|label|namn|beteckning|märkning)$`, 'i');

  const text = (x) => (x === null || x === undefined ? '' : String(x).trim());
  // A number as a table has it, a comma or a point in it, "<0.01" of what lies under what can be measured; a date; and what
  // stands for nothing measured.
  const NUMBER = /^[<>≤≥~≈±]?\s*[-+−]?(?:\d[\d\s\u00a0]*(?:[.,]\d*)?|[.,]\d+)(?:e[-+]?\d+)?\s*%?$/i;
  const DATE = /^(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})(?:[T ]\d{1,2}[:.]\d{2}.*)?$/;
  const NOTHING = /^(?:[-–—.?*]+|n\.?\s?[ad]\.?|n\/a|nan|null|none|b\.?d\.?(?:l\.?)?|<\s*[a-z.]+)$/i;
  const isWord = (t) => !NUMBER.test(t) && !DATE.test(t) && !NOTHING.test(t);

  /** What a column holds: how many values, how many of them words or whole numbers, how many different ones, and whether they only count the rows. */
  function lookAt(rows, k) {
    let filled = 0;
    let words = 0;
    let whole = 0;
    let counts = true;
    const different = new Set();
    rows.forEach((r, i) => {
      const t = text(r[k]);
      if (!t || NOTHING.test(t)) return;
      filled++;
      different.add(t);
      if (isWord(t)) words++;
      else if (/^\d+$/.test(t)) whole++;
      if (t !== String(i + 1)) counts = false;
    });
    return { filled, words, whole, different: different.size, counts };
  }
  /** Whether a column called a name holds names: words or whole numbers, and not the rows' own numbers over again. */
  const namesIn = (c) => c.filled > 0 && c.words + c.whole >= 0.8 * c.filled && !c.counts;
  const wordsIn = (c) => c.filled > 0 && c.words >= 0.8 * c.filled;
  const isCalled = (column) => CALLED.test(text(column));

  function candidates(columns, rows) {
    return columns.map((_, k) => k).filter((k) => {
      const c = lookAt(rows, k);
      return wordsIn(c) || (isCalled(columns[k]) && namesIn(c));
    });
  }

  function nameColumn(columns, rows) {
    const seen = columns.map((_, k) => lookAt(rows, k));
    // Of several that are called names -- a borehole, and the sample from it -- the one that tells most rows apart.
    const called = columns.map((_, k) => k).filter((k) => isCalled(columns[k]) && namesIn(seen[k]));
    if (called.length) return called.reduce((b, k) => (seen[k].different > seen[b].different ? k : b));
    return columns.findIndex((_, k) => wordsIn(seen[k]) && seen[k].different >= 0.9 * seen[k].filled);
  }

  function columnOf(columns, rows, chosen) {
    if (chosen === NONE) return -1;
    const k = chosen ? columns.indexOf(chosen) : -1;
    return k >= 0 ? k : nameColumn(columns, rows);
  }

  function nameOf(columns, k, row) {
    const t = k >= 0 && row ? text(row[k]).replace(/\s+/g, ' ') : '';
    if (!t || NOTHING.test(t)) return '';
    const said = NUMBER.test(t) ? `${text(columns[k])} ${t}` : t;
    return said.length > LONGEST ? `${said.slice(0, LONGEST - 1).trimEnd()}…` : said;
  }

  function inOrder(list, valueOf, down = false) {
    const none = (x) => x === null || x === undefined || x === '' || (typeof x === 'number' && Number.isNaN(x));
    const words = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    const at = list.map((item, i) => ({ item, i, x: valueOf(item) }));
    at.sort((a, b) => {
      if (none(a.x) || none(b.x)) return none(a.x) - none(b.x) || a.i - b.i;
      const numbers = typeof a.x === 'number' && typeof b.x === 'number';
      const d = numbers ? a.x - b.x : words.compare(String(a.x), String(b.x));
      return (down ? -d : d) || a.i - b.i;
    });
    return at.map((x) => x.item);
  }

  return { nameColumn, candidates, columnOf, nameOf, inOrder, NONE };
}));

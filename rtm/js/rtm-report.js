/* ==========================================================================
   RTM.HTML: A REPORT OF A MODEL AND WHAT CAME OF IT

   One document to print, to keep as a PDF or to send to somebody: what the
   model is, its figures with their numbers, how it was solved, and the text
   all of it was made from. What goes into one is gathered by
   rtm-ui-report.js, with the page's charts. Here, with no page in it:

     sections(text, units) what the text says of its species, its equilibria,
                           its reactions and its parameters, a table of each
     numbers(table, seen)  the numbers of a chart as paper has room for them:
                           some of its rows, few columns beside each other,
                           what all of them end in said once over them
     besides(table, says)  a table that goes with one, whole, the place that
                           its columns are of said once over it
     some(rows, most, seen)
                           so many rows of a long table: the first, the last,
                           and those nearest to even steps between them
     number(v)             a number as paper has it: 1.234 × 10⁻⁵
     shared, sharedWords, powers, capital
                           parts of these, given for their tests
     page(report)          the whole, as the text of a web page with nothing
                           fetched from anywhere

   What is given to `page` is plain text throughout: whatever a model's text,
   its names or its comments hold is written out as it stands, and nothing in
   it is read as markup.

   One global, RtmReport.
   ========================================================================== */
(function (root, factory) {
  const api = factory(() => root.RtmModel || require('./rtm-model.js'), () => root.RtmEquations || require('./rtm-equations.js'));
  root.RtmReport = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function (theModel, theEquations) {
  'use strict';

  const MINUS = '\u2212';
  const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------------------------------------------------------------------
     Numbers and words as paper has them
     --------------------------------------------------------------------- */
  const signed = (s) => String(s).replace(/^[-+]/, (c) => (c === '-' ? MINUS : ''));
  const power = (m, e) => `${m === '1' ? '' : m === '-1' ? MINUS : `${signed(m)}\u00a0×\u00a0`}10<sup>${signed(e)}</sup>`;

  /**
   * A number for a table on paper, as HTML: to four figures, written out from a thousandth to a million, else with a power of
   * ten. `short`: without the noughts that only say how many figures there are, as a time or a distance is written.
   */
  function number(v, short = false) {
    if (typeof v !== 'number' || Number.isNaN(v)) return '';
    if (!Number.isFinite(v)) return v > 0 ? '∞' : `${MINUS}∞`;
    if (v === 0) return '0';
    const a = Math.abs(v);
    if (a >= 1e-3 && a < 1e6) {
      const text = a >= 1e4 ? String(Math.round(v)) : v.toPrecision(4);
      // (9999.7 to four figures is 1.000e+4.)
      return signed(/e/.test(text) ? String(Math.round(v)) : short ? String(Number(text)) : text);
    }
    const [m, e] = v.toExponential(3).split('e');
    return power(short ? String(Number(m)) : m, e);
  }

  /** What a column of a table is written by: whole numbers as they are, others to four figures, words as words. */
  function writer(values, first, words) {
    const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
    const whole = nums.length > 0 && nums.every((v) => Number.isInteger(v) && Math.abs(v) < 1e6);
    return (v) => (v === null || v === undefined ? '' : typeof v !== 'number' ? words(v) : whole ? signed(String(v)) : number(v, first));
  }

  /** 2.2e-7 in a line of words, as paper has it, its figures as they were typed. In text that is HTML already. */
  const powers = (html) => html.replace(/(^|[^\w.])([-\u2212]?)(\d+(?:\.\d*)?|\.\d+)[eE]([-+]?\d+)(?!\w|\.\d)/g,
    (_, before, sign, m, e) => `${before}${power(`${sign ? '-' : ''}${m}`, String(Number(e)))}`);

  /* ---------------------------------------------------------------------
     What the text says, as tables
     --------------------------------------------------------------------- */
  const ARROWS = [['<=>', '⇌'], ['=>', '→'], ['<=', '←'], ['=', '=']];
  /** An equation with the arrow that paper has. */
  function equation(text) {
    const [typed, shown] = ARROWS.find(([a]) => text.includes(a)) || ['', ''];
    return (typed ? text.split(typed).map((s) => s.trim()).join(` ${shown} `) : text).trim();
  }
  /** What a line's own comment says; '' where it has none. */
  const remark = (raw) => { const m = /(?:^|\s)#+\s*(.*?)\s*$/.exec(raw); return m ? m[1] : ''; };
  /** A table without the columns that say nothing in any row. */
  function dense({ head, rows }) {
    const on = head.map((h, j) => !j || rows.some((r) => r[j] !== '' && r[j] !== null && r[j] !== undefined));
    return on.every(Boolean) ? { head, rows } : { head: head.filter((h, j) => on[j]), rows: rows.map((r) => r.filter((v, j) => on[j])) };
  }

  /**
   * A number as it was typed, or one of more figures than are typed by hand, 1.68046985326473e-8, as a number, for as many of
   * them as the others have: the text has them all.
   */
  const FIGURES_TYPED = 6;
  const NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/;
  const typed = (text) => {
    const [, figures] = NUMBER.exec(text) || [];
    return figures && figures.replace('.', '').replace(/^0+/, '').length > FIGURES_TYPED ? Number(text) : text;
  };

  /** The keys of a species' line that have a column each; the others stand together, as they are written. */
  const OWN_COLUMN = { left: 'At the left end', right: 'At the right end', D: 'D' };
  function speciesTable(lines, { time, amount }) {
    const rows = lines.map(({ code, note }) => {
      const [name, ...parts] = code.trim().split(/[\s,;]+/).filter(Boolean);
      const own = { left: '', right: '', D: '' };
      const also = [];
      let start = '';
      for (const part of parts) {
        const [, key, value] = /^([A-Za-z_]\w*)=(.+)$/.exec(part) || [];
        if (key && Object.prototype.hasOwnProperty.call(own, key)) own[key] = value;
        else if (key) also.push(`${key} = ${value}`);
        else if (!start && !/^[A-Za-z_]+$/.test(part)) start = part;
        else also.push(part);
      }
      return [name, typed(start), typed(own.left), typed(own.right), typed(own.D), also.join(', '), note];
    });
    return { title: `The species${amount ? `, amounts in ${amount}` : ''}`, ...dense({ head: ['Species', 'At the start', OWN_COLUMN.left, OWN_COLUMN.right, `D${time ? ` (m²/${time})` : ''}`, 'What else is given', 'Remark'], rows }) };
  }

  /** The lines of equations: the equation, and what stands after it; an equilibrium's log K in a column of its own. */
  function equationTable(title, head, lines, constant) {
    const { equationEnd } = theModel();
    const rows = lines.map(({ code, note }) => {
      const end = equationEnd(code);
      const after = code.slice(end + 1).trim();
      const k = constant ? constant.exec(after) : null;
      const rest = k ? [after.slice(0, k.index), after.slice(k.index + k[0].length)].map((s) => s.replace(/^[\s,]+|[\s,]+$/g, '')).filter(Boolean).join(', ') : after;
      return [{ equation: equation(code.slice(0, end)) }, ...(constant ? [k ? typed(k[1]) : ''] : []), rest.replace(/\s*=\s*/g, ' = '), note];
    });
    return { title, ...dense({ head, rows }) };
  }

  /**
   * What a model's text says, a table of each of its sections that is a list: [{ title, head, rows }]; and `others`, the names
   * of the sections that are in the text alone. `time`, the unit that D is counted by, 's'; `amount`, what a species starts in, 'mol/L'.
   */
  function sections(text, { time = '', amount = '' } = {}) {
    const { textLines, parameterLine } = theModel();
    const by = new Map();
    for (const l of textLines(text)) {
      if (!l.section) continue;
      if (!by.has(l.section)) by.set(l.section, []);
      if (!l.header && l.code.trim()) by.get(l.section).push({ code: l.code, note: remark(l.raw) });
    }
    const of = (name) => by.get(name) || [];
    const tables = [
      speciesTable(of('SPECIES'), { time, amount }),
      equationTable('What is held at equilibrium', ['Relation', 'log K', 'What else is given', 'Remark'], of('EQUILIBRIUM'), /\blogK\s*=\s*([-+]?[\d.]+(?:[eE][-+]?\d+)?)(?=\s*(?:,|$))/i),
      equationTable('The reactions', ['Reaction', 'Its rate', 'Remark'], of('REACTIONS')),
      { title: 'The parameters', ...dense({ head: ['Parameter', 'Where', 'Value', 'Remark'], rows: of('PARAMETERS').map(({ code, note }) => {
        const p = parameterLine(code) || { name: code.trim(), cells: '', value: '', scope: 'both' };
        const cells = !p.cells || p.cells === 'all' ? '' : /^\d+(?:-\d+)?$/.test(p.cells) ? `cells ${p.cells}` : p.cells;
        return [p.name, [cells, p.scope === 'both' ? '' : p.scope === 'matrix' ? 'in the rock' : 'in the water'].filter(Boolean).join(', '), typed(p.value), note];
      }) }) },
    ].filter((t) => t.rows.length);
    const shown = ['SPECIES', 'EQUILIBRIUM', 'REACTIONS', 'PARAMETERS', 'SETTINGS'];
    return { tables, others: [...by].filter(([name, lines]) => !shown.includes(name) && lines.length).map(([name]) => `<${name}>`) };
  }

  /* ---------------------------------------------------------------------
     A table of numbers cut to what paper holds
     --------------------------------------------------------------------- */
  /**
   * So many rows of a table, `most` at the most, by what stands first in them: the first row, the last, and those nearest to
   * even steps between. `seen`: { log, from, to }, whether the steps are even along a log axis, and the part of it that is drawn.
   * A first row at nought is kept where the axis cannot show it: it says what there was at the start.
   */
  function some(rows, most, { log = false, from = -Infinity, to = Infinity } = {}) {
    const at = (r) => (typeof r[0] === 'number' ? (log ? (r[0] > 0 ? Math.log(r[0]) : NaN) : r[0]) : NaN);
    const within = rows.filter((r) => typeof r[0] !== 'number' || (r[0] >= from && r[0] <= to));
    const start = rows.length && rows[0][0] === 0 && !within.includes(rows[0]) ? [rows[0]] : [];
    const all = within.length ? within : rows;
    const room = most - start.length;
    if (all.length <= room) return [...start, ...all];
    const xs = all.map(at);
    const first = xs.findIndex((x) => !Number.isNaN(x));
    const last = all.length - 1;
    const picked = new Set([0, last]);
    const even = first >= 0 && xs.slice(first).every((x, i, a) => !i || x >= a[i - 1]) && xs[last] > xs[first];
    const n = room - (first > 0 ? 2 : 1);
    if (first > 0) picked.add(first);
    for (let i = 1, k = Math.max(first, 0); i < n; i++) {
      if (!even) { picked.add(Math.round((i * last) / n)); continue; }
      const want = xs[first] + (i / n) * (xs[last] - xs[first]);
      while (k < last && Math.abs(xs[k + 1] - want) <= Math.abs(xs[k] - want)) k += 1;
      picked.add(k);
    }
    return [...start, ...[...picked].sort((a, b) => a - b).map((i) => all[i])];
  }

  /** A table of more than `most` columns beside the first as several, each with the first column and the rows that say something in it. */
  function beside({ head, rows }, most) {
    const out = [];
    for (let j = 1; j < head.length || !out.length; j += most) {
      const some = rows.map((r) => [r[0], ...r.slice(j, j + most)]);
      const filled = head.length > most + 1 ? some.filter((r) => r.some((v, i) => i && v !== '' && v !== null && v !== undefined)) : some;
      out.push({ head: [head[0], ...head.slice(j, j + most)], rows: filled });
    }
    return out;
  }

  /** What two headings or more all end in, from where a unit or a place begins: ' (mol/L) at cell 0 (0.005 m)'; '' where that is nothing. */
  function shared(heads) {
    if (heads.length < 2) return '';
    const starts = (h) => [...h.matchAll(/ (?=\(|at )/g)].map((m) => m.index).filter((i) => i > 0).map((i) => h.slice(i));
    const [longest = ''] = starts(heads[0]).filter((end) => heads.every((h) => h.endsWith(end) && h.length > end.length)).sort((a, b) => b.length - a.length);
    // A bracket that is opened before what is shared is not cut in two.
    return (longest.match(/\(/g) || []).length === (longest.match(/\)/g) || []).length ? longest : '';
  }
  /** What those headings of a table end in that are of one place, or else all of them, to be said once over it; and the headings without it. */
  function saidOnce(head) {
    const heads = head.slice(1);
    const placed = heads.filter((h) => / at /.test(h));
    const end = shared(placed.length > 1 ? placed : heads);
    return { end, bare: head.map((h, j) => (j && end && h.endsWith(end) ? h.slice(0, -end.length) : h)) };
  }
  /** The same as a sentence goes on with it: 'in mol/L, at cell 0 (0.005 m)'. */
  const sharedWords = (end) => end.trim().replace(/^\(([^()]*(?:\([^()]*\)[^()]*)*)\)/, 'in $1,').replace(/,$/, '').replace(/, *$/, '');

  /*
    THE NUMBERS UNDER A FIGURE. All of a table of so many rows and fewer; of a
    longer one a row at each of so many even steps, from where the figure
    begins, of those that have the first curve's value: a value measured
    between two cells has a row of its own, blank but for it. Eight columns stand beside each other on a sheet, and of more
    the next stand under them, each table with what tells its rows apart
    first in it: where that does not tell them apart, all stand in one, in
    smaller type, and there is no picking a few of many. Of more than there
    is any reading of, none.
  */
  const WHOLE = 25;
  const ACROSS = 7;
  const COLUMNS_MOST = 21;
  /**
   * A chart's table, { head, rows }, as blocks of a report. `of`, the figure's key; `most`, how many rows of a long one; `log`,
   * `from` and `to`, how the figure's axis goes and which part of it is seen; `what`, what a row is, 'time'; `whose`, which of
   * the figure's runs it is of, where that is not the one on show.
   */
  function numbers(table, { of, most = 11, what = 'row', whose = '', ...seen }) {
    const { head, rows } = dense(table);
    if (!rows.length || head.length < 2) return [];
    const apart = new Set(rows.map((r) => r[0])).size === rows.length;
    const many = head.length - 1 > COLUMNS_MOST ? `${head.length - 1} columns` : !apart && rows.length > WHOLE ? `${rows.length.toLocaleString('en')} rows` : '';
    if (many) return [{ p: `The numbers of this figure are in ${many}, more than a sheet has room for: a workbook saved from its tab has them.`, small: true, numbers: true }];
    const drawn = rows.filter((r) => r[1] !== '' && r[1] !== null && r[1] !== undefined);
    const all = drawn.length < most ? rows : drawn;
    const shown = rows.length <= WHOLE ? rows : some(all, most, seen);
    const cut = shown.length < all.length ? `${shown.length} of ${all.length.toLocaleString('en')} ${what}s` : '';
    const few = dense({ head, rows: shown });
    const { end, bare } = saidOnce(few.head);
    return beside({ head: bare, rows: few.rows }, apart ? ACROSS : COLUMNS_MOST).map((part, i) => ({ table: part, of, numbers: true,
      says: i ? 'its further columns' : [whose, sharedWords(end), cut].filter(Boolean).join('; ') }));
  }

  /** A table that goes with a chart's, whole, as a block: what those of its columns that are of one place end in is said once. */
  function besides(table, says) {
    const { head, rows } = dense(table);
    const { end, bare } = saidOnce(head);
    return { table: { head: bare, rows }, says: `${says}${end ? `, ${sharedWords(end)}` : ''}.` };
  }

  /* ---------------------------------------------------------------------
     The page
     --------------------------------------------------------------------- */
  /** So wide a table has room for in its own type, in em; a wider one is set in smaller type, down to so much of it. */
  const ROOM = 60;
  const SMALLEST = 0.7;
  // Of a column of words so many letters are reckoned with: what is longer goes on in the next line.
  const WORDS_WIDE = 18;

  const STYLE = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; background: #fff; color: #161b22; font: 14px/1.5 "IBM Plex Sans", "Helvetica Neue", Helvetica, Arial, sans-serif; }
article { max-width: 46rem; margin: 0 auto; padding: 34px 28px 48px; }
h1 { margin: 0 0 4px; font-size: 25px; line-height: 1.25; overflow-wrap: anywhere; }
h2 { margin: 32px 0 8px; font-size: 18px; line-height: 1.3; }
h2::after { content: ''; display: block; margin: 4px 0 0; border-top: 1px solid #dbe0e6; }
h3 { margin: 20px 0 4px; font-size: 14px; }
p { margin: 0 0 8px; overflow-wrap: anywhere; }
ul { margin: 0 0 12px; padding: 0 0 0 1.2em; }
li { margin: 0 0 3px; overflow-wrap: anywhere; }
sub, sup { font-size: .72em; line-height: 0; }
.of { margin: 0 0 18px; color: #5d6773; font-size: 12px; }
.notes { margin: 0 0 10px; padding: 8px 12px; border-left: 3px solid #dbe0e6; white-space: pre-line; overflow-wrap: anywhere; }
.mind { margin: 0 0 14px; padding: 8px 12px; border: 1px solid #b4530f; border-left-width: 4px; break-inside: avoid; }
.mind p { margin: 0 0 4px; }
.mind p:last-child { margin: 0; }
.small { color: #454e59; font-size: 12px; }
.wrong { color: #a3260f; }
table { width: 100%; margin: 0 0 14px; border-collapse: collapse; font-size: calc(12px * var(--k, 1)); font-variant-numeric: tabular-nums; }
caption { padding: 0 0 4px; color: #454e59; font-size: 12px; text-align: left; }
figcaption b, caption b { color: #161b22; font-weight: 600; }
thead { display: table-header-group; }
tr, .whole { break-inside: avoid; }
table.few { width: auto; min-width: 50%; }
th, td { padding: 3px 10px 3px 0; border-bottom: 1px solid #e6eaee; text-align: right; vertical-align: top; }
thead th { border-bottom: 1px solid #aab3bd; font-weight: 600; vertical-align: bottom; }
tbody th { font-weight: 400; }
/* a number stands in one line, words break where they have to */
td, tbody th { white-space: nowrap; }
th.words, td.words { text-align: left; white-space: normal; }
.pairs tbody th { width: 27%; font-weight: 600; }
.words { overflow-wrap: break-word; }
.pairs td { overflow-wrap: anywhere; }
/* the equations: one block for each reaction or species (rtm-equations.js) */
.eq { padding: 7px 0; border-top: 1px solid #e6eaee; break-inside: avoid; }
.eq p, .eq .of { margin: 0; color: inherit; font-size: inherit; }
.eq .of b { display: inline-block; min-width: 26px; }
.eq .of small { margin-left: 8px; color: #5d6773; font-size: 12px; }
.eq .is { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 24px; padding: 4px 0 4px 26px; }
.eq .is.long { display: block; padding-left: 54px; line-height: 1.9; }
.eq .is math { font-size: calc(16px * var(--k, 1)); }
.eq .is.long math:first-child { margin-left: -28px; }
.eq .at, .eq .with, .with { color: #454e59; font-size: 12px; }
.eq .with, .eq + .with { margin: 2px 0 0; padding-left: 26px; }
.eq + .with { margin-bottom: 8px; }
.eq .with .v { white-space: nowrap; }
.eq .with .v math { color: #161b22; font-size: 14px; }
.eq-table { margin: 10px 0 14px; }
.eq-table table { width: auto; margin: 0; }
.eq-table th, .eq-table td { padding-right: 18px; white-space: nowrap; }
.eq-table th:first-child { text-align: left; }
figure { margin: 10px 0 16px; break-inside: avoid; }
figure img { display: block; width: auto; max-width: 100%; height: auto; }
figcaption { margin: 4px 0 0; color: #454e59; font-size: 12px; }
pre { margin: 0 0 10px; font: 12px/1.45 "IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
.text { margin: 0; padding: 0; font: calc(11px * var(--k, 1))/1.45 "IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace; list-style: none; }
.text li { display: grid; grid-template-columns: 3.2em minmax(0, 1fr); break-inside: avoid; }
.text li::before { content: attr(data-n); padding-right: 1.1em; color: #5d6773; text-align: right; }
.text span { white-space: pre-wrap; overflow-wrap: anywhere; }
@media screen { .scroll, .eq-table { overflow-x: auto; } .eq .is { overflow: auto hidden; } }
@media screen and (max-width: 700px) { article { padding: 18px 14px 30px; } table.few { width: 100%; } }
@page { margin: 17mm 20mm 18mm; }
@media print {
  body { font-size: 12px; }
  article { max-width: none; padding: 0; }
  table { font-size: calc(10.5px * var(--k, 1)); }
  .small, caption, figcaption { font-size: 10.5px; }
  h1 { font-size: 22px; }
  h2 { font-size: 16px; }
  h3 { font-size: 13px; }
  pre { font-size: 9.5px; }
  .eq .is math { font-size: calc(14px * var(--k, 1)); }
  .eq .with .v math { font-size: 12.5px; }
  .eq .at, .eq .with, .with, .eq .of small { font-size: 10.5px; }
  .text { font-size: calc(9.5px * var(--k, 1)); }
}
/* Nothing stands by itself at the foot of a sheet. A heading and the top of a table hold a place under themselves that is
   not to be cut, and what follows stands in it: with too little left of a sheet all of it goes to the next. (break-after:
   avoid would say it shorter, but Safari does not know it.) */
@media print {
  h2, h3, caption { break-inside: avoid; }
  h2::after { padding-bottom: var(--keep, 110px); margin-bottom: calc(-1 * var(--keep, 110px)); }
  h3::after, .scroll::before { content: ''; display: block; }
  h3::after { height: var(--keep, 80px); margin-bottom: calc(-1 * var(--keep, 80px)); }
  .scroll::before { height: 84px; margin-bottom: -84px; break-inside: avoid; }
}
@media print { @supports (-webkit-touch-callout: none) { article { width: 620px; } } }
`;

  // A table of no more rows than this is not cut in two by the end of a sheet: what is lost is a quarter of one at the most.
  const TOGETHER = 12;
  const TOGETHER_PAIRS = 18;
  const LAST_LINES = 4;
  // In px: how wide the text of a sheet is, how high a row of a table, and each line that a value goes on in besides.
  const SHEET = 643;
  const ROW = 23;
  const MORE = 16;
  /** How high a block stands that is whole on its sheet, as near as can be said here: so much a heading over it keeps under itself. 0 where it may be cut. */
  function stands(b) {
    if (b && b.figure) return Math.round(b.figure.height * Math.min(1, SHEET / b.figure.width)) + 60;
    if (b && b.pairs && b.pairs.length <= TOGETHER_PAIRS) return b.pairs.reduce((sum, [, v]) => sum + ROW + MORE * Math.floor(String(v).length / 85), 10);
    if (b && b.table && b.table.rows.length <= TOGETHER) return ROW * (b.table.rows.length + 3);
    // What is said first of a part of the equations, and the first of its rows.
    if (b && b.equations) return 18 * Math.ceil(b.equations.says.join(' ').length / 110) + 8 + b.equations.rows.slice(0, 1).reduce((sum, r) => sum + 34 + 44 * r.eqs.length + 20 * (r.where.length ? 1 : 0) + 17 * r.notes.length, 0);
    return 0;
  }
  const keep = (b) => { const high = stands(b); return high ? ` style="--keep: ${high}px"` : ''; };

  /**
   * A heading with a capital, as the others of a report have one: 'time (s)' is 'Time (s)'. What a model calls something by,
   * one of `names`, keeps its letters, and so does a heading that is one of them itself, and what is no plain word.
   */
  function capital(head, names = new Set()) {
    const [word] = /^[a-z]{2,}(?=[ ,:]|$)/.exec(head) || [];
    return word && !names.has(word) && !names.has(head) ? word[0].toUpperCase() + head.slice(1) : head;
  }

  /** A text as a string of CSS. */
  const cssText = (text) => `"${String(text).replace(/[\\"]/g, '\\$&').replace(/[\u0000-\u001f\u007f<>]/g, ' ')}"`;
  /** The foot of every sheet: what the report is and what made it, and which page it is. */
  const feet = (left) => `@page { @bottom-left { content: ${cssText(left)}; color: #5d6773; font: 9px "Helvetica Neue", Helvetica, Arial, sans-serif; }
  @bottom-right { content: counter(page) " / " counter(pages); color: #5d6773; font: 9px "Helvetica Neue", Helvetica, Arial, sans-serif; } }\n`;

  // So many letters of a line of the model's text have room on a sheet; where some are longer, all of it is set in smaller type, down to so much.
  const LINE = 106;
  const SMALLEST_TEXT = 0.8;
  function typeOf(text) {
    const k = Math.max(SMALLEST_TEXT, Math.min(1, LINE / Math.max(1, ...text.split('\n').map((l) => l.trimEnd().length))));
    return k < 1 ? ` style="--k: ${k.toFixed(2)}"` : '';
  }

  const plain = (html) => html.replace(/<[^>]*>/g, '').replace(/&\w+;|&#\d+;/g, '.');
  const longest = (text) => Math.max(0, ...text.split(/[ \n]+/).map((w) => w.length));

  /** Bytes as text for an address: the drawing goes in the page as a picture of its own, so that it can be copied out of it. */
  function base64(text) {
    if (typeof Buffer !== 'undefined') return Buffer.from(text, 'utf8').toString('base64');
    const bytes = new TextEncoder().encode(text);
    let out = '';
    for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(out);
  }

  /**
   * The report as the text of a web page. `it`:
   *
   *   title, of, notes    over it all: what it is called, a line of whom and when, and what the writer has to say first
   *   mind                sentences to be read before the numbers are used, or none
   *   parts               [{ title, blocks }]; a block is one of
   *     { p, small, wrong }   a paragraph
   *     { list }              sentences, one under the other
   *     { h }                 a heading in a part
   *     { pre }               lines that keep their spacing
   *     { pairs }             [[what, value]]
   *     { table: { head, rows }, says, after, few, of }
   *                           numbered by itself; `after`, a line under it; `of`, the figure whose numbers they are; a cell
   *                           is a number, a text or { equation }
   *     { figure: { svg, width, height }, says, alt, key }
   *                           numbered by itself, `says` its words, the size in px
   *     { text }              a model's text, its lines numbered
   *     { equations }         a part of a model's equations, as rtm-equations.js has them
   *   sheet               what stands at the foot of every sheet, the title where it is not said
   *   names               the names in the model, a Set: what a heading of a table may begin with that is to keep its letters
   *   set(html)           what sets the names of species in a text as paper has them; without one they stand as typed
   *   faces               the rules of the typeface, or ''
   */
  function page(it) {
    const set = it.set || ((html) => html);
    const say = (text) => powers(set(esc(text)));
    const lines = (text) => say(text).replace(/\n/g, '<br>');
    // (A number as it was typed has the sign that the others have.)
    const cell = (v) => (v && typeof v === 'object' ? say(v.equation) : say(v).replace(/^-(?=\.?\d)/, MINUS));
    let figures = 0;
    let tables = 0;
    // The number each figure is going to have, for the tables that are of it.
    const numbered = new Map();
    for (const { blocks } of it.parts) for (const b of blocks) if (b.figure) numbered.set(b.key || b, numbered.size + 1);
    const caption = ({ of, says = '' }) => (numbered.has(of) ? `The numbers of Figure ${numbered.get(of)}${says ? `, ${say(says)}` : ''}.` : say(says));

    function table({ table: given, says = '', after = '', few }) {
      const { head, rows } = dense(given);
      const write = head.map((_, j) => writer(rows.map((r) => r[j]), !j, cell));
      const cells = rows.map((r) => head.map((_, j) => write[j](r[j])));
      const isWords = head.map((_, j) => rows.some((r) => r[j] !== null && r[j] !== undefined && r[j] !== '' && typeof r[j] !== 'number' && !NUMBER.test(r[j])));
      const heads = head.map((h) => say(capital(h, it.names)));
      const need = head.reduce((sum, _, j) => sum + 0.8 + 0.55 * Math.max(Math.min(24, longest(plain(heads[j]))),
        ...cells.map((r) => (isWords[j] ? Math.min(WORDS_WIDE, plain(r[j]).length) : plain(r[j]).length))), 0);
      const k = Math.max(SMALLEST, Math.min(1, ROOM / need));
      const as = (j) => (isWords[j] ? ' class="words"' : '');
      tables += 1;
      return `<div class="scroll${rows.length > TOGETHER ? '' : ' whole'}"><table${few || need < 0.55 * ROOM ? ' class="few"' : ''}${k < 1 ? ` style="--k: ${k.toFixed(2)}"` : ''}>
<caption><b>Table ${tables}.</b> ${says}</caption>
<thead><tr>${heads.map((h, j) => `<th scope="col"${as(j)}>${h}</th>`).join('')}</tr></thead>
<tbody>${cells.map((r) => `<tr>${r.map((v, j) => (j ? `<td${as(j)}>${v}</td>` : `<th scope="row"${as(j)}>${v}</th>`)).join('')}</tr>`).join('\n')}</tbody>
</table></div>${after ? `\n<p class="small">${say(after)}</p>` : ''}`;
    }

    const block = (b, i, all) => {
      if (b.h) return `<h3${keep(all[i + 1])}>${say(b.h)}</h3>`;
      if (b.pre) return `<pre>${esc(b.pre)}</pre>`;
      if (b.pairs) return `<div class="scroll${b.pairs.length > TOGETHER_PAIRS ? '' : ' whole'}"><table class="pairs"><tbody>${b.pairs.map(([what, v]) => `<tr><th scope="row" class="words">${esc(what)}</th><td class="words">${lines(v)}</td></tr>`).join('\n')}</tbody></table></div>`;
      if (b.text !== undefined) {
        const items = b.text.replace(/\n$/, '').split('\n').map((l, i) => `<li data-n="${i + 1}"><span>${esc(l.replace(/\r$/, '')) || ' '}</span></li>`);
        // The last of them are together on a sheet: no line stands on one by itself.
        const last = items.splice(items.length > 2 * LAST_LINES ? -LAST_LINES : 0);
        return [[items, 'text'], [last, 'text whole']].filter(([some]) => some.length)
          .map(([some, name]) => `<ol class="${name}"${typeOf(b.text)}>${some.join('\n')}</ol>`).join('\n');
      }
      if (b.table) return table({ ...b, says: caption(b) });
      if (b.equations) return theEquations().html(b.equations);
      if (b.list) return `<ul>${b.list.map((s) => `<li>${say(s)}</li>`).join('\n')}</ul>`;
      if (b.figure) {
        figures += 1;
        return `<figure><img src="data:image/svg+xml;base64,${base64(b.figure.svg)}" width="${Math.round(b.figure.width)}" alt="${esc(b.alt || b.says)}"><figcaption><b>Figure ${figures}.</b> ${say(b.says)}</figcaption></figure>`;
      }
      return `<p${b.wrong ? ' class="wrong"' : b.small ? ' class="small"' : ''}>${lines(b.p)}</p>`;
    };
    const body = it.parts.map((part) => `<h2${keep(part.blocks[0])}>${say(part.title)}</h2>\n${part.blocks.map(block).join('\n')}`).join('\n');
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="${esc(it.by || 'Reactive Transport')}">
<title>${esc(it.title)}</title>
<style>${it.faces || ''}${STYLE}${feet(it.sheet || it.title)}</style>
</head>
<body>
<article>
<h1>${say(it.title)}</h1>
<p class="of">${esc(it.of || '')}</p>
${it.mind && it.mind.length ? `<div class="mind"><p><b>To know before the numbers are used.</b></p>${it.mind.map((s) => `<p>${say(s)}</p>`).join('')}</div>\n` : ''}${
  it.notes && it.notes.trim() ? `<p class="notes">${say(it.notes.trim())}</p>\n` : ''}${body}
</article>
</body>
</html>
`;
  }

  return { sections, numbers, besides, some, shared, sharedWords, number, powers, capital, page };
}));

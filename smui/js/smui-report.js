/* ==========================================================================
   SMUI.HTML: REPORTS

   A report is one tab: the platform's outline boxes, filled by its
   render(ctx) once per By group. The parts a platform builds with:

     ctx.outline(title, { menu, closed, parent, info })   an outline box
     ctx.rt({ columns, rows }, opts)   a report table (the shape util.table
                                       makes in Python); p-values as <.0001*
     ctx.kv([[label, value, fmt], ...])   a two-column list
     ctx.plot(traces, layout, opts)    a Plotly graph, linked to the table
     ctx.code(text)                    the Python behind a result
     ctx.note(text), ctx.warn(text), ctx.error(e)
     ctx.call(fn, payload)             the engine, with table and rows filled in
     ctx.opt(key, default, scope), ctx.set(key, value, scope)   options that
                                       the red-triangle menus toggle; set()
                                       redraws the report
     ctx.saveColumn(name, { rows, values }, spec)   a new column in the table
     ctx.saveFormula(name, expr, spec)   a live formula column (Save Prediction
                                       Formula): expr in smui-formula.js's language

   A number that is a value of a column of times or dates (its mean, a
   quantile) is written as a time or a date, and a length of time (its
   standard deviation, a difference of two) as such: of times it is a time
   too, of dates so many days or hours. { units: [col, 'mean', '~sd'] } with
   ctx.rt names the columns of the table (by their keys), and with ctx.kv
   the pairs (by their labels), that hold such numbers, the lengths of time
   with a ~ before them. SM.report.like(col), for a length apart(col), in one
   column, or as the fourth thing of a pair, says the same, and
   SM.report.asIn(col, v), or asApart(col, v), writes one into a text. A
   column saved to the table is shown as times or dates when its name says
   that it holds the column's predictions or the like (savedFormat below); a
   column of a new table takes ...SM.report.formatLike(col, values), or
   formatApart for lengths of time. A column of plain numbers that all lie
   far from zero beside what is between them (seconds since 1970, metres
   north of the equator) has its values written in the same ways, with the
   digits that tell them apart. Where the rows of a table are about
   different columns, or only some of them are such values, its column
   takes ...SM.report.perRow((row) => like(col) or apart(col) or null).

   Linking. A trace may carry rows, the table row of each point (a number)
   or of each bar (an array of row numbers). Clicking a point or a bar, or
   dragging a rectangle, selects those rows in the table; selecting rows
   anywhere highlights them here. Points take the rows' colours and
   markers, labeled rows show their label, hidden rows are not drawn.
   Histograms show their selected part as a darker bar over the bar.

   Rows by number. A report is read, clicked in and asked more while its
   table is sorted, added to and deleted from, and Python may answer long
   after it was asked. The numbers a report has for its rows (ctx.rows, the
   rows of a trace, those in an answer) are the ones they had when its run
   began, ctx.rowIds. What is done to the table with them goes through ctx,
   which finds the rows where they are now: ctx.select(rows, mode),
   ctx.setState, ctx.setColor, ctx.setMarker, ctx.saveColumn. ctx.call asks
   Python about the rows as they were. What reads the table at a press
   (which rows have a missing value now) reads ctx.values(column) and
   ctx.states instead of the column's values and the table's row states:
   the same, by the report's numbers. A sort during a run begins the run
   again, so render() may read the table itself.
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { el, svg, fmt, fmtP, fmtPct, uid, pyStr, pyLit, pyJson, escRe, isTime, isSpan, isTimely, formatDate, fmtAs, SPAN_UNITS } = SM.util;

  const SYMBOLS = ['circle', 'square', 'diamond', 'triangle-up', 'triangle-down', 'cross', 'x', 'star', 'hexagon', 'pentagon', 'circle-open', 'square-open'];
  // The points' colour. #2f6690 is 2.3:1 on the dark theme's panels, so the
  // dark theme takes the lighter blue Graph Maker uses there (5.2:1).
  const LIGHT_BASE = '#2f6690', DARK_BASE = '#6fa3d6';
  const baseColor = () => (document.documentElement.getAttribute('data-theme') === 'dark' ? DARK_BASE : LIGHT_BASE);
  const BAR = '#8fa9c2';
  const SELECTED = '#d9822b';

  // What Edit > Undo leaves alone in a report's spec: what changes without a
  // run and is no analysis (a graph's size, the code shown), and Graph
  // Maker's state, which its own Undo takes back; and the report's name.
  const UNDO_SKIP = ['plotSizes', 'showCode', 'gm', 'reportName', 'reportCopy'];
  function specKey(spec) {
    const options = { ...((spec && spec.options) || {}) };
    for (const k of UNDO_SKIP) delete options[k];
    return JSON.stringify({ ...spec, options });
  }

  // A run longer than this (ms) shows its progress in the report's bar.
  const PROGRESS_AFTER = 800;
  const RUNNING = new Set();      // the reports with a run going
  // seconds as the bar says them: 7 s, 1 min 05 s
  const elapsed = (s) => (s < 60 ? `${Math.floor(s)} s` : `${Math.floor(s / 60)} min ${String(Math.floor(s % 60)).padStart(2, '0')} s`);

  /* ---- formatting a cell ----------------------------------------------------- */
  const isDated = (c) => !!c && c.isNumeric && SM.util.isDate(c.format);
  // What makes a cell show its number as a column's values are shown, where the column is one of times or dates; or with the digits
  // that tell its values apart ({ sig, far }), where these all lie far from zero beside what is between them.
  const like = (c) => (isDated(c) ? { like: SM.dates.shownAs(c) } : !c || !c.isNumeric ? {} : isTime(c.format) ? { like: c.format } : SM.util.digitsOf(c));
  // The same for a length of time in such a column: a standard deviation, a difference, a residual.
  const apart = (c) => (isDated(c) ? { like: SM.dates.spanOf(c) } : c && c.isNumeric && isTime(c.format) ? { like: c.format } : {});
  // The same for a column of a table by its rows: of(row) says it of one of them, as like(col) or apart(col) do, or null for a plain number.
  const formOf = (as) => (as ? as.like || (as.sig ? as : null) : null);
  const perRow = (of) => ({ like: (row) => formOf(of(row)) });
  // The same for a sum of such a column: a time of times, and of dates a plain number, which means nothing.
  const summed = (c) => (isDated(c) ? {} : like(c));
  /* The same for the estimates of a linear model whose response y is a column
     of dates, in the columns { estimate, se } (the limits as the estimate):
     the intercept as a date, an effect as a length of time. {} for any other
     response: its estimates are plain numbers, the intercept of one far from
     zero with the digits of its values where no standard error (row.se) says
     how many it is worth. */
  function estimatesLike(y) {
    const first = (row) => /^intercept$/i.test(String(row.term ?? '').trim());
    if (isDated(y)) return { estimate: perRow((row) => (first(row) ? like : apart)(y)), se: apart(y) };
    return { estimate: like(y).sig ? perRow((row) => (first(row) && !(row.se > 0) ? like(y) : null)) : {}, se: {} };
  }
  // The columns of a table of such estimates (Term, Estimate, Std Error, limits, as the engine names them) with these formats put in.
  function estimatesIn(columns, y) {
    const as = estimatesLike(y);
    return columns.map((c) => ({ ...c, ...(/^(?:estimate|lower|upper|ols|iv)$/.test(c.key) ? as.estimate : /^(?:se|se_robust|se_naive|ols_se|iv_se|diff)$/.test(c.key) ? as.se : {}) }));
  }
  // An estimate of the term in a text, as such a table writes it.
  function estimateText(y, term, v, opts) {
    const as = estimatesLike(y).estimate.like;
    return as ? fmtAs(v, as({ term }), opts) : fmt(v, opts);
  }
  // The same in an equation of the columns cols and y, whose terms together give what the fit does (null for a response that is no column).
  const equationText = (y, cols, term, v) => estimateText(y, term, v, SM.util.equationDigits(7, 4, y, ...cols));
  /* What a model says of the columns of dates among its regressors, cols: it
     counts them in days, so that their estimates are by the day. A text for
     a note, '' without such a column. */
  function daysNote(cols, said = 'estimates are per day') {
    const own = [...new Set(cols)].filter(isDated).map((c) => c.name), last = own.length > 1 ? own.pop() : null;
    return own.length ? `The model counts ${last ? `${own.join(', ')} and ${last}` : own[0]} in days since 1970-01-01: ${last ? 'their' : 'its'} ${said}.` : '';
  }
  // What the parameters of a distribution fitted to a column are, in the order of distribution.py's _families: a place in it (p), a length (l) or neither.
  const PARAMETERS = Object.freeze({ normal: 'pl', logistic: 'pl', cauchy: 'pl', t: 'pl-', johnsonsu: '--pl', johnsonsb: '--pl', weibull: 'p-', exponential: 'p', gamma: '-l', normal2: 'ppll-', normal3: 'ppplll--', poisson: 'p', negbin: 'p-' });
  // The same where every row of the table is about a column of its own, named in row[key].
  const likeIn = (table, key) => perRow((row) => like(table && table.col(row[key])));
  const apartIn = (table, key) => perRow((row) => apart(table && table.col(row[key])));
  // The format of times, dates or lengths of time of a cell of column c of such a table, in this row; null for a plain number.
  const likeOf = (c, row) => { const f = typeof c.like === 'function' ? c.like(row) : c.like; return isTimely(f) ? f : null; };
  // The same for the columns, or the pairs, that opts.units names: [column, name, name …], a length of time as ~name.
  const inUnits = ([c, ...names] = [], name = null) => (names.includes(name) ? like(c) : names.includes(`~${name}`) ? apart(c) : {});
  // What tells ctx.plot (its opts) that these axes of a graph are in the units of a column, '~yaxis' that one has lengths of time: { clocks }.
  const axesIn = (c, ...axes) => ({ clocks: Object.fromEntries(axes.map((a) => (a[0] === '~' ? [a.slice(1), apart(c).like || false] : [a, like(c).like || false]))) });
  // The format of a new column whose values are in the units of c: { format }, or nothing where c is no column of times or dates.
  const formatLike = (c, values) => (!c || !c.isNumeric || !values.some((v) => Number.isFinite(v)) ? {} : isTime(c.format) ? { format: SM.util.timeFormat(values, c.format) } : isDated(c) ? { format: SM.util.dateFormat(values) } : {});
  // The same for lengths of time: of dates they are numbers of milliseconds, as a formula has them (inMs: which the column's notes say).
  const formatApart = (c, values) => (isDated(c) ? { inMs: true } : formatLike(c, values));
  // A column of lengths of time for a new table: of dates in the unit that its name then has, Residual y (days).
  function columnApart(c, name, values) {
    if (!isDated(c)) return { name, dataType: 'numeric', values, ...formatLike(c, values) };
    const [size, , many] = SPAN_UNITS[SM.dates.spanOf(c).unit];
    return { name: `${name} (${many})`, dataType: 'numeric', values: values.map((v) => (Number.isFinite(v) ? +(v / size).toPrecision(15) : v)) };
  }
  // A number in the units of a column, in a text of the report; and a length of time.
  const asIn = (c, v, opts) => (typeof v === 'number' ? fmtAs(v, formOf(like(c)), opts) : fmt(v, opts));
  const asApart = (c, v, opts) => (typeof v === 'number' ? fmtAs(v, apart(c).like, opts) : fmt(v, opts));
  /* An axis of densities over a column's values, { by, title }: over dates
     they are by the day, or by the unit that the column's lengths of time
     have, which is so many milliseconds; over any other column by 1. */
  function densityIn(c) {
    if (!isDated(c)) return { by: 1, title: 'Density' };
    const [by, one] = SPAN_UNITS[SM.dates.spanOf(c).unit];
    return { by, title: `Density (per ${one})` };
  }

  /* The format of a column saved from a report whose values are in the
     units of a column of times or dates, by its name: that column's
     prediction, its residual or a limit of these, its trend, its mean by
     groups, the level a model calls (not its standardized residual, its rank, a probability). Of the
     columns whose names are in it the longest counts: { format }, or { inMs }
     for lengths of time of dates; {} for any other.
     A third entry says that the name is one of lengths of time, a fourth
     that it is one of the column's own levels: a nominal column has no
     other in its units (Pred h, of a model of its levels, is a probability). */
  const SAVED = [
    [/^(?:(?:Cond|Conditional|Jackknife|First Stage) )?(?:Pred|Predicted)(?: Formula| Quantile\([\d.]+\))? $|^Cond Pred Formula $/, /^(?: |$)/],
    [/^(?:(?:Cond|Conditional|Jackknife|First Stage) )?(?:Resid|Residuals?)(?: Formula| Quantile\([\d.]+\))? $|^Quantile\([\d.]+\) Residual $/, /^(?: |$)/, true],
    [/^StdErr (?:Cond )?(?:Pred|Resid|Indiv)(?: Formula)? $/, /^(?: |$)/, true],
    [/^(?:Lower|Upper) (?:[\d.]+% (?:Cond )?(?:Mean|Indiv)|CL(?: \([\d.]+%?\))?) $/, /^(?: |$)/],
    [/^(?:Trend|Seasonally Adjusted) $/, /^(?: |$)/],
    [/^(?:Seasonal|Irregular|Detrended|Decycled|Difference) $/, /^(?: |$)/, true],
    [/^(?:Mean|Mode) Imputed\[$/, /^\]/, false, true],
    [/^(?:Called|Decision|Most Likely|Most Profitable) $/, /^(?: |$)/, false, true],
    [/^[\d.]+ Quantile $/, /^(?: |$)/],
    [/^$/, /^ mean by |^ Simulation Formula/],
    [/^$/, /^ centered by |^ \(1 − B/, true],
  ];
  function savedFormat(table, name, values) {
    let col = null, long = false;
    for (const c of table.columns) {
      if (!c.name || (col && c.name.length <= col.name.length)) continue;
      for (let i = name.indexOf(c.name); i >= 0; i = name.indexOf(c.name, i + 1)) {
        const before = name.slice(0, i), after = name.slice(i + c.name.length), as = SAVED.find(([a, b, , level]) => (level || c.modelingType === 'continuous') && a.test(before) && b.test(after));
        if (as) { col = c; long = !!as[2]; break; }
      }
    }
    return (long ? formatApart : formatLike)(col, values);
  }
  const notesOf = (notes, inMs) => (inMs ? `${notes}; a length of time, in milliseconds` : notes);

  /* A report table's column c as the cell of its row r is written: an estimate,
     or a limit of it, that is ten thousand standard errors or more from zero
     (the mean of a response in seconds since 1970) with the digits that the
     standard error leaves (a quarter of the interval's width where the row
     has the limits only). */
  const SURE = /^(?:estimate|mean|lsmean|pred|forecast|lower|upper)$/;
  function cellIn(c, r) {
    if (typeof c.like === 'function') {
      const own = c.like(r);
      if (isTimely(own)) return { ...c, like: own };
      c = { ...c, like: null, ...(own && own.sig ? { far: true, sig: Math.max(c.sig || 0, own.sig) } : {}) };
    }
    if (c.like || c.digits != null || !SURE.test(c.key)) return c;
    const se = r.se ?? (r.upper - r.lower) / 4, far = se > 0 ? Math.log10(Math.abs(r[c.key]) / se) : 0;
    return far > 4 ? { ...c, far: true, sig: Math.max(c.sig || 7, Math.min(15, Math.ceil(far) + 3)) } : c;
  }

  function cellText(v, f = 'num', col = {}, alpha = 0.05) {
    if (f === 'text') return v == null ? '' : String(v);
    if (v == null || (typeof v === 'number' && Number.isNaN(v))) return '.';
    if (typeof v === 'string' && v !== 'Infinity' && v !== '-Infinity') return v;
    if (f === 'p') return fmtP(typeof v === 'string' ? Number(v) : v, alpha);
    if (f === 'pct') return fmtPct(v, col.digits ?? 1);
    if (f === 'int') return fmt(Math.round(v));
    if (isTimely(col.like) && Number.isFinite(Number(v))) return fmtAs(Number(v), col.like);
    if (col.digits != null && !(Math.abs(v) >= 1e12)) return fmt(v, { digits: col.digits });
    return fmt(v, { sig: col.sig || 7, far: col.far });
  }

  /* ---- outline boxes ------------------------------------------------------------- */
  function triangle() {
    return svg('svg', { viewBox: '0 0 10 10', width: 10, height: 10, 'aria-hidden': 'true' }, svg('path', { d: 'M1 2.5 L9 2.5 L5 8 Z', fill: 'currentColor' }));
  }

  function redTriangle() {
    return svg('svg', { viewBox: '0 0 10 10', width: 11, height: 11, 'aria-hidden': 'true' }, svg('path', { d: 'M1.5 2.5 L8.5 2.5 L5 8.5 Z', fill: 'currentColor' }));
  }

  class Outline {
    constructor(title, { level = 1, menu = null, closed = false, info = null, onToggle = null } = {}) {
      this.el = el('section', { class: `sm-ob level-${level}` });
      this.toggleBtn = el('button', { type: 'button', class: 'sm-ob-toggle', 'aria-expanded': 'true', 'aria-label': `Show or hide ${title}` }, triangle());
      this.titleEl = el(`h${Math.min(4, level + 2)}`, { text: title });
      this.head = el('div', { class: 'sm-ob-head' }, this.toggleBtn);
      if (menu) {
        this.menuBtn = el('button', { type: 'button', class: 'sm-ob-menu', 'aria-label': `Options for ${title}`, 'aria-haspopup': 'menu' }, redTriangle());
        this.menuBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const items = typeof menu === 'function' ? menu() : menu;
          SM.ui.menu(items, this.menuBtn, { returnFocus: this.menuBtn, path: [this.titleEl.textContent] });
        });
        this.head.append(this.menuBtn);
      }
      // the red triangle's items, as its button opens them (Help > Search reads them: smui-search.js)
      this.menuItems = () => (menu ? (typeof menu === 'function' ? menu() : menu) : []);
      this.head.append(this.titleEl);
      if (info && typeof KvotInfo !== 'undefined') this.head.append(KvotInfo.slot(info));
      this.body = el('div', { class: 'sm-ob-body' });
      this.el.append(this.head, this.body);
      this.onToggle = onToggle;
      this.toggleBtn.addEventListener('click', () => this.setOpen(this.el.classList.contains('is-closed')));
      this.titleEl.addEventListener('dblclick', () => this.setOpen(this.el.classList.contains('is-closed')));
      if (closed) this.setOpen(false, true);
      this.el._outline = this;
    }
    setOpen(open, quiet = false) {
      this.el.classList.toggle('is-closed', !open);
      this.toggleBtn.setAttribute('aria-expanded', String(open));
      if (!quiet && this.onToggle) this.onToggle(open);
      if (open) requestAnimationFrame(() => kickPlots(this.body));
    }
    get isOpen() { return !this.el.classList.contains('is-closed'); }
    add(...nodes) { this.body.append(...nodes.flat().filter(Boolean)); return this; }
    setTitle(t) { this.titleEl.textContent = t; }
    remove() { this.el.remove(); }
  }

  /* ---- report tables --------------------------------------------------------------------- */
  /* The rows of a result: the list they are, or of very many (util.Rows) the
     columns that come instead, each the bytes of an array in base64. Their
     rows are objects that read their values from the arrays: a hundred
     thousand pairs of levels are there at once. more: columns made of the
     others, { a: (row) => names[row.i] }. */
  function rowsOf(t, more = null) {
    if (Array.isArray(t)) return more ? t.map((r) => { const o = { ...r }; for (const k of Object.keys(more)) o[k] = more[k](r); return o; }) : t;
    class Row { constructor(i) { this._i = i; } }
    const has = (key, get) => Object.defineProperty(Row.prototype, key, { get, enumerable: true });
    for (const key of Object.keys(t.columns)) {
      // (the array stays in the result, which the report keeps, in place of its text)
      if (Array.isArray(t.columns[key])) t.columns[key] = arrayOf(...t.columns[key]);
      const v = t.columns[key];
      if (!v) has(key, () => null);
      else if (v instanceof Float64Array) has(key, function () { const x = v[this._i]; return Number.isFinite(x) ? x : Number.isNaN(x) ? null : x > 0 ? 'Infinity' : '-Infinity'; });
      else has(key, function () { return v[this._i]; });
    }
    for (const key of Object.keys(more || {})) has(key, function () { return more[key](this); });
    return Array.from({ length: t.packed }, (_, i) => new Row(i));
  }

  const ARRAYS = { f8: Float64Array, u2: Uint16Array, u4: Uint32Array };
  function arrayOf(type, text) {
    if (Uint8Array.fromBase64) return new ARRAYS[type](Uint8Array.fromBase64(text).buffer);
    const s = atob(text), bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return new ARRAYS[type](bytes.buffer);
  }

  /* The rows sorted by a column, in place: the missing last, equal ones as
     they stood. The values are taken out once, and each text is compared once
     with the others there are, for the tables with very many rows. */
  function sortRows(rows, key, dir) {
    const vals = rows.map((r) => r[key]), is = (v) => v != null && !Number.isNaN(v);
    let place;
    if (vals.every((v) => v == null || typeof v === 'number' || v === 'Infinity' || v === '-Infinity')) place = Float64Array.from(vals, (v) => (v == null ? NaN : Number(v)));
    else {
      const compare = (x, y) => (typeof x === 'number' && typeof y === 'number' ? x - y : SM.table.collator.compare(String(x), String(y)));
      const at = new Map();
      let n = 0;
      [...new Set(vals)].filter(is).sort(compare).forEach((v, i, all) => { if (i && compare(all[i - 1], v) !== 0) n++; at.set(v, n); });
      place = Float64Array.from(vals, (v) => (is(v) ? at.get(v) : NaN));
    }
    const order = Uint32Array.from(rows, (_, i) => i).sort((i, j) => {
      const a = place[i], b = place[j], none = Number.isNaN(a) - Number.isNaN(b);
      return none || (a < b ? -dir : a > b ? dir : i - j);
    });
    const was = rows.slice();
    order.forEach((i, to) => { rows[to] = was[i]; });
  }

  /* A report table: t = { columns: [{ key, label, fmt, digits, hidden, title }],
     rows: [{ key: value }] }, and like, the format of a column of times or
     dates whose values these are (SM.report.like, apart; a function of the row where only some
     are). Columns marked hidden are optional ones the reader can show from
     the right-click menu, as JMP's Columns submenu. A click on a heading
     sorts.
     A bar column, { key, label, bar: 'count' }, draws a bar in each row
     for the value of the column named by bar (zero or more), from the left,
     its length the value against the largest in the table, the rows not
     shown too (barCell). Its heading is empty, as JMP's bar columns are;
     the label names it in the Columns submenu, where the reader can hide
     it. It is no data: Copy Table, Make into Data Table, Sort by Column and
     tbl._rt leave it out, and Bootstrap on it takes the column it draws. */
  function rt(t, opts = {}) {
    const alpha = opts.alpha ?? 0.05;
    const all = (t.columns || []).map((c) => ({ ...inUnits(opts.units, c.key), ...c, ...(c.bar != null ? { _optional: true } : {}) }));
    const rows = (t.rows || []).slice();
    const tbl = el('table', { class: `sm-rt${opts.className ? ` ${opts.className}` : ''}` });
    const caption = opts.caption ?? t.caption;
    if (caption) tbl.append(el('caption', { text: caption }));
    const thead = el('thead');
    const body = el('tbody');
    const foot = t.footer || opts.footer ? el('tfoot') : null;
    let sortKey = null, sortDir = 1;
    const shownCols = () => all.filter((c) => !c.hidden);
    const isData = (c) => c.bar == null;
    const fill = () => {
      const cols = shownCols();
      body.replaceChildren();
      const shown = opts.maxRows && rows.length > opts.maxRows ? rows.slice(0, opts.maxRows) : rows;
      // each bar column's longest bar: the largest value of its column in all the rows
      const tops = new Map();
      for (const c of cols) {
        if (isData(c)) continue;
        let top = 0;
        for (const r of rows) { const v = barValue(r[c.bar]); if (v > top) top = v; }
        tops.set(c, top);
      }
      for (const r of shown) {
        const tr = el('tr');
        for (const c of cols) {
          if (!isData(c)) {
            const td = barCell(barValue(r[c.bar]), tops.get(c));
            if (opts.cellClass) { const k = opts.cellClass(r, c); if (k) td.classList.add(...String(k).split(/\s+/).filter(Boolean)); }
            tr.append(td);
            continue;
          }
          const v = r[c.key];
          const f = c.fmt || 'num';
          const td = el('td', { text: cellText(v, f, cellIn(c, r), alpha) });
          if (f === 'text' || c.left) td.className = 'sm-l';
          if (f === 'p' && typeof v === 'number' && v < alpha) td.classList.add('p-sig');
          if (c.title) td.title = c.title;
          // cellClass(row, column) -> class names for one cell (a minimum
          // marked, a colour-map cell); kept when columns are shown or sorted.
          if (opts.cellClass) { const k = opts.cellClass(r, c); if (k) td.classList.add(...String(k).split(/\s+/).filter(Boolean)); }
          tr.append(td);
        }
        if (opts.onRow) { tr.style.cursor = 'pointer'; tr.addEventListener('click', (ev) => opts.onRow(r, ev)); }
        body.append(tr);
      }
      if (opts.maxRows && rows.length > opts.maxRows) {
        body.append(el('tr', null, el('td', { class: 'sm-l', colspan: String(cols.length), text: `… ${(rows.length - opts.maxRows).toLocaleString('en-US')} more rows (right click: Make into Data Table)` })));
      }
      if (foot) foot.replaceChildren(el('tr', null, el('td', { colspan: String(cols.length), text: t.footer || opts.footer })));
    };
    const header = () => {
      const head = el('tr');
      for (const c of shownCols()) {
        if (!isData(c)) { head.append(el('th', { class: 'sm-rt-barhead', scope: 'col', 'aria-label': c.label ?? c.key })); continue; }
        const th = el('th', { text: c.label ?? c.key, scope: 'col' });
        if ((c.fmt || 'num') === 'text' || c.left) th.className = 'sm-l';
        if (c.title) th.title = c.title;
        if (sortKey === c.key) th.setAttribute('aria-sort', sortDir > 0 ? 'ascending' : 'descending');
        if (opts.sortable !== false && rows.length > 2) {
          th.addEventListener('click', () => {
            if (sortKey === c.key) sortDir = -sortDir; else { sortKey = c.key; sortDir = 1; }
            sortRows(rows, c.key, sortDir);
            header();
            fill();
          });
        }
        head.append(th);
      }
      thead.replaceChildren(head);
    };
    tbl.append(thead, body);
    if (foot) tbl.append(foot);
    header();
    fill();
    tbl.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      const cols = shownCols();
      const data = cols.filter(isData);
      const optional = all.filter((c) => c.hidden || c._optional);
      const combined = tbl.dataset.group != null ? combinedTables(tbl) : null;
      // the column clicked; on a bar, the column it draws
      const at = cols[ev.target.closest('td, th')?.cellIndex ?? -1] || null;
      const clicked = at && !isData(at) ? all.find((c) => isData(c) && c.key === at.bar) || null : at;
      SM.ui.menu([
        optional.length ? { label: 'Columns', submenu: () => optional.map((c) => ({ label: c.label ?? c.key, checked: !c.hidden, action: () => { c._optional = true; c.hidden = !c.hidden; header(); fill(); } })) } : null,
        { label: 'Sort by Column…', submenu: () => data.map((c) => ({ label: c.label ?? c.key, checked: sortKey === c.key, action: () => { thead.querySelectorAll('th')[cols.indexOf(c)]?.click(); } })) },
        { separator: true },
        ...SM.rtcopy.items(tbl, { name: opts.name, data: () => tableFromRT({ columns: data, rows }, 'Report table') }),
        combined && combined.length > 1 ? { label: `Make Combined Data Table (${combined.length} groups)`, action: () => SM.app.addUnique(combineRT(combined, opts.name || SM.rtcopy.nameOf(tbl))) } : null,
        ...(SM.bootstrap ? [{ separator: true }, SM.bootstrap.item(tbl, clicked)] : []),
      ], { x: ev.clientX, y: ev.clientY });
    });
    tbl._rt = { get columns() { return shownCols().filter(isData); }, rows, all: all.filter(isData) };
    return tbl;
  }

  /* A bar column's value: a number of zero or more, else none (0). */
  const barValue = (v) => { const x = typeof v === 'number' ? v : v == null || v === '' ? NaN : Number(v); return Number.isFinite(x) && x > 0 ? x : 0; };

  /* A bar column's cell: a track of fixed width, the bar from its left edge,
     as long as the value against top (a value above zero is a pixel at least).
     data-bar keeps the fraction for Save Report as Word. */
  function barCell(v, top) {
    const frac = top > 0 ? Math.min(1, v / top) : 0;
    const track = el('span', { class: 'sm-rt-bartrack', 'aria-hidden': 'true' });
    if (frac > 0) track.append(el('span', { class: 'sm-rt-bar', style: { width: `${+(100 * frac).toFixed(3)}%` } }));
    return el('td', { class: 'sm-rt-barcell', dataset: { bar: String(+frac.toFixed(6)) } }, track);
  }

  /* The tables of the same kind in the other By groups of the report: the
     same caption or outline title, in the same place. */
  function combinedTables(tbl) {
    const rep = tbl.closest('.sm-reportbody');
    if (!rep) return null;
    const key = tbl.dataset.rtKey;
    return [...rep.querySelectorAll('table.sm-rt')].filter((x) => x.dataset.rtKey === key && x.dataset.group != null && x._rt);
  }

  function combineRT(tables, name) {
    const first = tables[0]._rt;
    const columns = [{ key: '__group', label: 'By', fmt: 'text' }, ...first.columns];
    const rows = [];
    for (const tb of tables) for (const r of tb._rt.rows) rows.push(Object.assign(Object.create(r), { __group: tb.dataset.group }));
    return tableFromRT({ columns, rows }, name);
  }

  /* A table of a report as a data table. Its times and dates are such
     columns, and its lengths of time numbers of their unit, which the
     column's name has: Std Error (days). A column with dates or lengths of
     time in some rows and other numbers in others has them as the report
     writes them, and so has one of a format of its own. */
  function tableFromRT(t, name) {
    const columns = t.columns.map((c) => {
      const vals = t.rows.map((r) => r[c.key]);
      const numeric = (c.fmt || 'num') !== 'text' && vals.every((v) => v == null || typeof v === 'number' || v === 'Infinity' || v === '-Infinity');
      const said = String(c.label ?? c.key), as = numeric && c.like ? t.rows.filter((r) => r[c.key] != null).map((r) => likeOf(c, r)) : [];
      const one = as.length > 0 && as.every((f) => f && (f.kind === as[0].kind || (SM.util.isDate(f) && SM.util.isDate(as[0]))) && (!isSpan(f) || f.unit === as[0].unit)) ? as[0] : null;
      if (!one ? as.some((f) => f && !isTime(f)) : SM.util.isOwn(one)) return { name: said, dataType: 'character', values: t.rows.map((r) => (r[c.key] == null ? null : cellText(r[c.key], c.fmt || 'num', { ...c, like: likeOf(c, r) }))) };
      const span = isSpan(one) ? SPAN_UNITS[one.unit] : null;
      return {
        name: span ? `${said} (${span[2]})` : said, dataType: numeric ? 'numeric' : 'character',
        values: numeric ? vals.map((v) => (v == null ? NaN : span && typeof v === 'number' ? +(v / span[0]).toPrecision(15) : SM.table.toNumber(v))) : vals.map((v) => (v == null ? null : String(v))),
        format: c.fmt === 'p' ? { kind: 'fixed', digits: 4 } : isTime(one) ? SM.util.timeFormat(vals) : one && !span ? SM.util.dateFormat(vals) : null,
      };
    });
    return new SM.Table({ name, columns, source: 'made from a report table' });
  }

  const copyText = (text) => SM.ui.toClipboard(text).then((ok) => { SM.ui.toast(ok ? 'Copied' : 'Copying was refused by the browser', { error: !ok }); return ok; });

  function kv(pairs, opts = {}) {
    const alpha = opts.alpha ?? 0.05;
    const tbl = el('table', { class: 'sm-kv' });
    if (opts.caption) tbl.append(el('caption', { text: opts.caption }));
    const body = el('tbody');
    const rows = [];
    for (const p of pairs) {
      if (!p) continue;
      const [label, v, f = 'num', col = inUnits(opts.units, label)] = p;
      const td = el('td', { text: cellText(v, f, col, alpha) });
      if (f === 'p' && typeof v === 'number' && v < alpha) td.classList.add('p-sig');
      body.append(el('tr', null, el('td', { text: label }), td));
      rows.push({ label: String(label), value: f === 'text' ? (v == null ? null : String(v)) : v, like: likeOf(col) });
    }
    tbl.append(body);
    // As a report table to the right-click menu: Copy, Make into Data Table, Bootstrap.
    const columns = [{ key: 'label', label: '', fmt: 'text' }, { key: 'value', label: 'Value', like: (r) => r.like }];
    tbl._rt = { columns, rows, all: columns };
    tbl.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      SM.ui.menu([
        ...SM.rtcopy.items(tbl, { data: () => tableFromRT({ columns: [{ key: 'label', label: 'Statistic', fmt: 'text' }, columns[1]], rows }, 'Report table') }),
        ...(SM.bootstrap ? [{ separator: true }, SM.bootstrap.item(tbl, columns[1])] : []),
      ], { x: ev.clientX, y: ev.clientY });
    });
    return tbl;
  }

  /* A date column is a number in the page (milliseconds since 1970), one of
     times too (seconds after midnight), and both are text in the CSV the
     code reads (as File > Export CSV writes it): code that uses one gets,
     after its read_csv line, the line that turns it back into that number,
     as the backend's code does (util.dated_code). A column the code parses
     itself (pd.to_datetime(df[...])) is left to it. */
  function datedCode(text, table) {
    if (!text || !table || !table.columns || !/pd\.read_csv\(/.test(text)) return text;
    // (and missing value codes to missing values, after these lines: smui-table.js)
    const coded = (code) => (SM.table && SM.table.codedCode ? SM.table.codedCode(code, table) : code);
    const need = [];
    for (const c of table.columns) {
      const time = isTime(c.format);
      if (!c.isNumeric || !c.format || !(time || /^date/.test(c.format.kind || ''))) continue;
      const forms = [JSON.stringify(c.name), pyJson(c.name), `'${c.name}'`];
      if (!forms.some((f) => text.includes(f))) continue;
      if (forms.some((f) => new RegExp(`pd\\.to_${time ? 'timedelta' : 'datetime'}\\(\\s*df\\[\\s*${escRe(f)}`).test(text))) continue;
      need.push([c.name, time]);
    }
    if (!need.length) return coded(text);
    const line = ([n, time]) => { const q = JSON.stringify(n); return time ? `df[${q}] = pd.to_timedelta(df[${q}]).dt.total_seconds()   # a time: text in the CSV, seconds after midnight here as in the page` : `df[${q}] = ((pd.to_datetime(df[${q}], format="ISO8601") - pd.Timestamp("1970-01-01")) / pd.Timedelta(milliseconds=1)).round()   # a date: text in the CSV, milliseconds since 1970 here as in the page`; };
    return coded(text.split('\n').flatMap((l) => (/^df = pd\.read_csv\(/.test(l) ? [l, ...need.map(line)] : [l])).join('\n'));
  }

  /* Table text never becomes code. A level, value label or text of the table
     that holds a line break (a table from a file is hostile input), found as
     it is in a report's code, is put on one line there. The code escapes
     every value it puts in a string literal (JSON or repr: no raw line break),
     so a raw one from the table can only be where a platform wrote the text
     as it is, in a comment, whose end it would be, the rest becoming code.
     Column and table names are on one line already (SM.table.cleanName);
     util.one_line and SM.util.oneLine keep the comments that write values on
     one line where they are written; this is the net under them. The values
     are indexed by the text before their first line break, so a table of
     long texts (Text Analysis's) costs a lookup per line of the code. */
  const BREAK = /[\r\n\0]/g;
  const KEY = 12;
  const breakIndexes = new WeakMap();
  function breakIndex(table) {
    const got = breakIndexes.get(table);
    if (got && got.version === table.version) return got.index;
    const index = new Map();
    const seen = new Set();
    const add = (s) => {
      if (typeof s !== 'string' || seen.has(s)) return;
      seen.add(s);
      BREAK.lastIndex = 0;
      const m = BREAK.exec(s);
      if (!m) return;
      const key = s.slice(Math.max(0, m.index - KEY), m.index);
      if (!index.has(key)) index.set(key, []);
      index.get(key).push([m.index, s]);
    };
    for (const c of table.columns || []) {
      if (!c.isNumeric) for (const v of c.values) add(v);
      if (c.valueLabels) for (const v of Object.values(c.valueLabels)) add(v);
    }
    breakIndexes.set(table, { version: table.version, index });
    return index;
  }
  function unbroken(text, table) {
    if (!text || !table || !table.columns || typeof text !== 'string') return text;
    const index = breakIndex(table);
    if (!index.size) return text;
    const hits = [];
    BREAK.lastIndex = 0;
    for (let m = BREAK.exec(text); m; m = BREAK.exec(text)) {
      const i = m.index;
      for (let L = 0; L <= KEY && L <= i; L++) {
        const list = index.get(text.slice(i - L, i));
        if (list) for (const [b, s] of list) if (Math.min(b, KEY) === L && text.startsWith(s, i - b)) hits.push([i - b, s]);
      }
    }
    if (!hits.length) return text;
    // the longest first where two start alike; an overlapped one is left (it is inside the other)
    hits.sort((a, b) => a[0] - b[0] || b[1].length - a[1].length);
    let out = '', at = 0;
    for (const [start, s] of hits) {
      if (start < at) continue;
      out += text.slice(at, start) + SM.util.oneLine(s);
      at = start + s.length;
    }
    return out + text.slice(at);
  }

  /* The head of a code snippet written in the page (a graph's code, when the
     page chose its bins or its lines): the same lines as the backend's
     util.code_head, so that every snippet starts alike and runs on its own. */
  function codeHead(tableName, extraImports = []) {
    return ['import numpy as np', 'import pandas as pd', 'import statsmodels.api as sm', 'import statsmodels.formula.api as smf', ...extraImports,
      '# the table, as File > Export CSV writes it (an empty field is missing)',
      `df = pd.read_csv(${JSON.stringify(`${tableName}.csv`)}, float_precision="round_trip", keep_default_na=False, na_values=[""])`].join('\n');
  }

  /* After the head of a graph's code: the By group's rows (its where lines)
     and, of those, the ones the report uses (excluded and filtered rows
     dropped). A name or a value goes into a comment as one line: a line
     break in it would end the comment, and they come from a file. */
  function keepLines(ctx) {
    const t = ctx.table, where = ctx.where || [];
    const L = where.map((w) => `df = df[df[${pyStr(w.column)}] == ${pyLit(w.value)}]   # only the rows where ${SM.util.oneLine(`${w.column} is ${SM.grid.cellText(t.col(w.column), w.value)}`)}`);
    const cols = where.map((w) => t.col(w.column));
    const keep = new Set(ctx.rows), drop = [];
    for (let r = 0; r < t.nrows; r++) if (!keep.has(r) && where.every((w, k) => cols[k] && cols[k].values[r] === w.value)) drop.push(r);
    if (!drop.length) return L;
    if (!where.length && ctx.rows.length <= t.nrows / 2) return [`df = df.loc[[${ctx.rows.join(', ')}]]   # the rows of the report`];
    return [...L, `df = df.drop(index=[${drop.join(', ')}])   # the rows the report leaves out`];
  }

  /* A graph with its code block under it, as one item of a row; the graph
     alone when there is no code. */
  const withCode = (graph, codeBlock) => (codeBlock ? el('div', { class: 'sm-plotcode' }, graph, codeBlock) : graph);

  /* A result's Python, folded away until the Python code button (or its
     heading) opens it. Copy copies it; Notebook sends it to a notebook as a
     cell; Edit turns it into an editor with Run: the code runs here, on its
     own (a namespace of its own, the table read as the code reads it), and
     its output shows under it. Reset puts the report's code back. An edit
     lasts until the report is drawn again. */
  function code(text, { open = false, title = null, table = null } = {}) {
    if (!text) return null;
    text = unbroken(text, table);
    const d = el('details', { class: 'sm-code' });
    if (open) d.open = true;
    let current = text;
    const btn = (label, hint, fn, cls = '') => {
      const b = el('button', { type: 'button', class: `sm-btn small ${cls}`, text: label, title: hint });
      b.addEventListener('click', (ev) => { ev.preventDefault(); fn(); });
      return b;
    };
    const copy = btn('Copy', 'Copy the code', () => copyText(current));
    const edit = SM.editor && SM.notebook ? btn('Edit', 'Edit the code and run it here: its output shows under it', () => startEdit()) : null;
    const toNb = SM.notebook ? btn('Notebook', 'Send the code to a notebook, as a cell (the one used last, or a new one)', () => SM.notebook.collect(current, { title: title || 'a report', table })) : null;
    const pre = el('pre', null, el('code', { text }));
    const out = el('div', { class: 'sm-nb-out sm-code-out', 'aria-live': 'polite', hidden: true });
    // The buttons are not in the summary but in a bar before the <details>,
    // drawn over the room the summary keeps for them (kvot-summary-tools.js):
    // a button inside a <summary> is out of reach of some keyboards and
    // screen readers, and Chrome reports each one. So what goes into the
    // report is the box holding the two; the block itself is the <details>.
    d.append(el('summary', null, 'Python code', el('span', { class: 'kvot-summary-room sm-code-room', 'aria-hidden': 'true' })), pre, out);
    const frame = el('div', { class: 'kvot-summary-box sm-code-box' }, el('span', { class: 'kvot-summary-tools sm-code-btns' }, copy, edit, toNb), d);
    if (typeof KvotSummaryTools !== 'undefined') KvotSummaryTools.mount(frame);
    // The report's code as given (base), and as shown: set() puts in another (the graph's
    // Axis Settings, smui-axis.js), which Reset then puts back; an edit under way stays.
    d._code = { base: text, get: () => text, set(t) { const edited = current !== text; text = t; if (!edited) current = t; if (!editor) pre.firstChild.textContent = current; } };
    let editor = null, box = null;
    function startEdit() {
      d.open = true;
      if (editor) { editor.focus(); return; }
      const ns = uid('code');
      const status = el('span', { class: 'sm-code-status', role: 'status' });
      let runBtn = null;
      const run = async () => {
        runBtn.disabled = true;
        status.textContent = 'Running…';
        try {
          const res = await SM.notebook.exec(ns, editor.value, { label: 'code', fresh: true });
          SM.notebook.renderOutputs(out, res.outputs);
          status.textContent = res.outputs.some((o) => o.type === 'error') ? 'It stopped at an error: see below.' : res.outputs.length ? '' : 'It ran, and showed nothing.';
        } catch (e) {
          SM.notebook.renderOutputs(out, [{ type: 'error', ename: 'Error', evalue: e.message, traceback: [/^stopped$/.test(e.message) ? 'Stopped: Python was restarted.' : `The engine: ${e.message}`] }]);
          status.textContent = '';
        } finally { runBtn.disabled = false; }
      };
      editor = SM.editor.create({ value: current, language: 'python', label: 'The Python code of this result',
        onKey: (ev) => { if (ev.key === 'Enter' && (ev.shiftKey || ev.ctrlKey || ev.metaKey)) { run(); return true; } return false; } });
      runBtn = btn('▶ Run', 'Run the code (Shift+Enter). It reads the table as it is now, from the file the report\'s code names', run, 'primary');
      const reset = btn('Reset', 'Put back the report\'s own code', () => { editor.value = text; current = text; reset.disabled = true; SM.notebook.renderOutputs(out, []); status.textContent = ''; });
      reset.disabled = current === text;
      editor.on('change', (v) => { current = v; reset.disabled = v === text; });
      const done = btn('Close', 'Back to the code as text (the output stays)', () => {
        pre.firstChild.textContent = current;
        box.replaceWith(pre);
        editor = null; box = null;
        if (edit) edit.hidden = false;
      });
      box = el('div', { class: 'sm-code-edit' }, editor.el, el('div', { class: 'sm-code-bar' }, runBtn, reset, done, status));
      // as wide as the code as text was (its long lines wrap), so that Edit leaves the report's layout as it is
      const w = pre.getBoundingClientRect().width;
      if (w > 0) box.style.width = `${Math.round(w)}px`;
      pre.replaceWith(box);
      if (edit) edit.hidden = true;
      requestAnimationFrame(() => editor && editor.focus());
    }
    return frame;
  }

  const note = (text) => el('p', { class: 'sm-ob-note', text });
  const warn = (text) => el('div', { class: 'sm-ob-warn', role: 'note', text });

  function error(e) {
    const box = el('div', { class: 'sm-ob-error', role: 'alert' });
    box.append(el('strong', { text: e && e.fn ? `${e.fn}: ` : '' }), document.createTextNode((e && e.message) || String(e)));
    if (e && e.traceback) {
      const d = el('details', { class: 'sm-code' }, el('summary', { text: 'Python traceback' }), el('pre', { text: e.traceback }));
      box.append(d);
    }
    return box;
  }

  /* ---- plots --------------------------------------------------------------------------------- */
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  function merge(a, b) {
    const out = { ...a };
    for (const [k, v] of Object.entries(b || {})) out[k] = isObj(v) && isObj(out[k]) ? merge(out[k], v) : v;
    return out;
  }

  function themedLayout(user, w, h) {
    const c = SM.util.themeColors();
    const axis = { gridcolor: c.grid, zerolinecolor: c.grid, linecolor: c.muted, tickcolor: c.muted, automargin: true, showline: true, mirror: false, ticks: 'outside', ticklen: 3 };
    let L = merge({
      paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
      font: { family: '"IBM Plex Sans", verdana, sans-serif', size: 11, color: c.text },
      margin: { l: 50, r: 12, t: 8, b: 36 },
      showlegend: false, hovermode: 'closest', dragmode: 'zoom',
      legend: { font: { size: 10.5 }, bgcolor: 'rgba(0,0,0,0)' },
      hoverlabel: { font: { family: '"IBM Plex Sans", verdana, sans-serif', size: 11 } },
      width: w, height: h, autosize: false,
    }, user);
    for (const k of Object.keys(L)) if (/^[xy]axis\d*$/.test(k)) L[k] = merge(axis, L[k]);
    if (!L.xaxis) L.xaxis = { ...axis };
    if (!L.yaxis) L.yaxis = { ...axis };
    if (L.title && typeof L.title === 'string') L.title = { text: L.title, font: { size: 12 } };
    return L;
  }

  const CONFIG = {
    displaylogo: false, responsive: false, scrollZoom: false,
    modeBarButtonsToRemove: ['sendDataToCloud', 'toggleSpikelines', 'hoverClosestCartesian', 'hoverCompareCartesian', 'autoScale2d'],
    toImageButtonOptions: { format: 'png', scale: 2 },
  };

  let io = null;
  function observer() {
    if (!io && typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver((entries) => {
        for (const e of entries) if (e.isIntersecting && e.target._plot) e.target._plot.draw();
      }, { rootMargin: '300px' });
    }
    return io;
  }

  /* Draw the plots inside an element that has just become visible (an
     outline opened, a tab shown). */
  function kickPlots(node) {
    if (!node) return;
    node.querySelectorAll('.sm-plot').forEach((p) => { if (p._plot && p.offsetParent !== null) p._plot.draw(); });
  }

  // The font of an axis' name with so many pixels for it: a long one is
  // written smaller, where some of it would be cut off.
  const smaller = (name, room) => { const size = room / (0.6 * String(name).length); return size < 12 ? { font: { size: Math.max(7, size) } } : {}; };

  /* Plotly reads a little HTML in its text (<b>, <br>, <a href>): a value
     from a table goes in with &, < and > escaped, and shows as typed, and
     with a %{ that a hovertemplate would take for a placeholder as &#37;{
     (which still shows as %). */
  const plotlyText = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/%\{/g, '&#37;{');

  /* A graph's size as the reader sets it: its corner dragged, its grip's
     arrow keys, or Size… in its right-click menu. Kept in the report's spec,
     options.plotSizes, by the graph's key (SM.axis.keyOf: the outlines it is
     in, its title, its place), so a redraw, Redo, the same graph of every By
     group and a saved project keep it. A graph whose platform keeps its own
     size (Graph Maker's Graph Size) passes opts.sizer: set(w, h) and reset();
     room(), the room there is for it (0 while it is not on show); width(),
     how wide it would be drawn now; redraw(); and over, the element that the
     outline of a drag is laid over. One of a grid of small graphs (a
     profiler's cells, fit: false) or with resize: false has no grip. */
  const MIN_W = 240, MIN_H = 140, MAX_H = 2400;
  function sizeOf(p) {
    const all = p.report && p.report.spec && p.report.spec.options && p.report.spec.options.plotSizes;
    const k = all && SM.axis ? SM.axis.keyOf(p) : null;
    const v = k ? all[k] : null;
    return Array.isArray(v) && v.length === 2 && v.every((x) => Number.isFinite(x) && x > 0) ? [Math.round(v[0]), Math.round(v[1])] : null;
  }
  function storeSize(p, wh) {
    const rep = p.report;
    const k = rep && rep.spec && SM.axis ? SM.axis.keyOf(p) : null;
    if (!k) return;
    const o = rep.spec.options || (rep.spec.options = {});
    const all = { ...(o.plotSizes || {}) };
    if (wh) all[k] = wh; else delete all[k];
    if (Object.keys(all).length) o.plotSizes = all; else delete o.plotSizes;
  }
  const resizable = (p) => p.opts.resize !== false && p.opts.fit !== false;
  /* The room around a graph: its parent's content box, or, where the parent
     only hugs the graph (a box of a graph and its code, as Distribution's),
     the first box up that does not: wider (the room it may grow into) or
     narrower (the room it must fit). Measured by the parent alone, a graph
     made narrower by a narrow window never grew back, its hugging parent
     as narrow as it. */
  function roomAround(box) {
    const w = box.offsetWidth;
    for (let p = box.parentElement; p; p = p.parentElement) {
      if (!p.clientWidth) return 0;
      const cs = getComputedStyle(p);
      const inner = p.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      if (Math.abs(inner - w) > 2 || p.matches('.sm-ob-body, .sm-reportcol') || !p.parentElement) return Math.max(0, Math.floor(inner));
    }
    return 0;
  }
  // (a platform that keeps the size itself, Graph Maker, measures the room itself)
  const roomOfPlot = (p) => (p.opts.sizer ? p.opts.sizer.room() : roomAround(p.box));

  // scattergl needs WebGL; without it (a headless browser, a locked-down
  // machine) Plotly would draw a notice instead of the graph.
  let webgl = null;
  function hasWebGL() {
    if (webgl == null) {
      try { const c = document.createElement('canvas'); webgl = !!(c.getContext('webgl') || c.getContext('experimental-webgl')); } catch (e) { webgl = false; }
    }
    return webgl;
  }
  // A diverging colour scale for values from -1 to 1 (correlations), by theme.
  const DIVERGING = { dark: [[0, '#5b9cf0'], [0.5, '#3a3431'], [1, '#e8604f']], light: [[0, '#2f6ec7'], [0.5, '#f6f3f0'], [1, '#c0392b']] };
  const divergingScale = () => (SM.util.themeColors().dark ? DIVERGING.dark : DIVERGING.light).map((s) => s.slice());
  // Each row's name in a graph's hover text: its value in the label column
  // (the table's, unless the platform has a Label role), as the table shows
  // it and escaped for Plotly, and its number.
  function rowLabels(ctx, rows, lab = ctx.table ? ctx.table.labelColumn() : null) {
    return rows.map((r) => (lab && !SM.table.isMissing(lab.values[r]) ? `${plotlyText(SM.grid.cellText(lab, lab.values[r]))} (row ${r + 1})` : `row ${r + 1}`));
  }
  // The trace type for n points: scattergl past `limit` where there is WebGL.
  const scatterType = (n, limit = 4000) => (n > limit && hasWebGL() ? 'scattergl' : 'scatter');
  // A line drawn over a graph (a fit, a reference): no hover, no legend entry.
  const lineTrace = (x, y, color, dash = 'solid', width = 1.3) => ({ type: 'scatter', mode: 'lines', x, y, line: { color, dash, width }, hoverinfo: 'skip', showlegend: false });
  // The range of the finite values of some arrays (nulls skipped): [0, 1]
  // when there are none, a unit wide around a single value.
  function extent(...arrs) {
    let lo = Infinity, hi = -Infinity;
    for (const a of arrs) if (a) for (const v of a) if (v != null && Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
    if (!(lo <= hi)) return [0, 1];
    if (lo === hi) return [lo - 0.5, hi + 0.5];
    return [lo, hi];
  }

  class Plot {
    constructor(report, traces, layout = {}, opts = {}) {
      if (!hasWebGL()) traces = traces.map((t) => (t && t.type === 'scattergl' ? { ...t, type: 'scatter' } : t));
      this.report = report;
      this.table = opts.table || (report && report.table) || null;
      this.rowIds = this.table ? opts.rowIds || this.table.rowIds : null;       // (its rows are numbered as they stood then)
      this.opts = opts;
      // rowColors: false for a graph coloured by a column of its own (Graph
      // Maker's Color zone), where the rows' colours would fight it.
      this.rowColors = opts.rowColors !== false;
      this.width = opts.width || 420;
      this.ownWidth = this.width;
      this.height = opts.height || 280;
      this.defaultSize = [this.width, this.height];     // the platform's size (Default Size goes back to it)
      this.userLayout = layout;
      this.rows = [];
      this.kinds = [];
      this.base = [];
      this.traces = traces.map((t0, i) => {
        const t = { ...t0 };
        const rows = t.rows || null;
        delete t.rows;
        this.scales = this.scales || [];
        this.scales[i] = t.rowsScale || 1;   // a number, or one per bar
        delete t.rowsScale;
        this.rows[i] = rows;
        // points: one row per point; groups: points that stand for groups of
        // rows (subgroup means, cells); bars: an array of rows per bar.
        const first = rows ? rows.find((r) => r != null) : undefined;
        const scatterish = t.type == null || t.type === 'scatter' || t.type === 'scattergl';
        this.kinds[i] = !rows ? null : Array.isArray(first) ? (scatterish ? 'groups' : 'bars') : (t.type === 'histogram' ? 'hist' : (['scatter', 'scattergl', 'box', 'violin', undefined].includes(t.type) ? 'points' : null));
        if (this.kinds[i] === 'groups') {
          t.selected = t.selected || { marker: { color: SELECTED, opacity: 1 } };
          t.unselected = t.unselected || { marker: { opacity: 0.35 } };
        }
        if (this.kinds[i] === 'points' && (t.type === 'scatter' || t.type === 'scattergl' || t.type == null)) {
          this.base[i] = { x: t.x ? t.x.slice() : null, y: t.y ? t.y.slice() : null, color: (t.marker && t.marker.color) || baseColor(), symbol: (t.marker && t.marker.symbol) || 'circle' };
          if (!t.hovertemplate && !t.hovertext) {
            const lab = this.table ? this.table.labelColumn() : null;
            t.hovertext = rows.map((r) => `row ${r + 1}${lab && lab.values[r] != null ? `: ${plotlyText(lab.values[r])}` : ''}`);
            t.hovertemplate = '%{hovertext}<br>(%{x}, %{y})<extra></extra>';
          } else if (t.text && !t.hovertext) {
            t.hovertext = t.text;
            delete t.text;
          }
          t.marker = { color: baseColor(), size: 6, ...t.marker };
          t.selected = t.selected || { marker: { color: SELECTED, opacity: 1 } };
          t.unselected = t.unselected || { marker: { opacity: 0.28 } };
        }
        if (this.kinds[i] === 'hist') this._fixBins(t);
        if (t.type === 'histogram' && !t.marker) t.marker = { color: BAR, line: { color: SM.util.themeColors().surface, width: 0.6 } };
        if (t.type === 'bar' && !t.marker) t.marker = { color: BAR };
        return t;
      });
      // Companion traces: the selected part of histogram bars and count bars.
      this.companions = [];
      const n = this.traces.length;
      for (let i = 0; i < n; i++) {
        if (this.kinds[i] === 'hist' || this.kinds[i] === 'bars') {
          const t = this.traces[i];
          const horiz = this._horizontal(t);
          const comp = { type: 'bar', x: [], y: [], orientation: horiz ? 'h' : 'v', marker: { color: SELECTED }, hoverinfo: 'skip', showlegend: false, xaxis: t.xaxis, yaxis: t.yaxis };
          if (this.kinds[i] === 'hist') comp.width = [];
          else if (t.width != null && !Array.isArray(t.width)) comp.width = t.width;
          if (t.offset != null) comp.offset = t.offset;
          // A bar that starts above zero (a stacked mosaic cell) keeps its base,
          // so that its selected part is drawn inside it.
          if (t.base != null) comp.base = Array.isArray(t.base) ? [] : t.base;
          this.companions.push({ of: i, at: this.traces.length });
          this.traces.push(comp);
        }
      }
      if (this.companions.length) this.userLayout = merge({ barmode: 'overlay', bargap: this.traces.some((t) => t.type === 'histogram') ? 0 : undefined }, this.userLayout);
      if (this.kinds.some((k) => k === 'points' || k === 'groups') && !('dragmode' in layout) && opts.select !== false) this.userLayout = merge({ dragmode: 'select' }, this.userLayout);
      this.box = el('div', { class: 'sm-plot', style: { width: `${this.width}px`, height: `${this.height}px` } });
      if (opts.title) this.box.setAttribute('aria-label', opts.title);
      this.box._plot = this;
      this.drawn = false;
      const o = observer();
      if (o) o.observe(this.box); else requestAnimationFrame(() => this.draw());
    }

    _horizontal(t) {
      if (t.type === 'histogram') return t.y != null && t.x == null;
      return t.orientation === 'h';
    }

    _fixBins(t) {
      const horiz = this._horizontal(t);
      const key = horiz ? 'ybins' : 'xbins';
      const data = (horiz ? t.y : t.x).filter((v) => Number.isFinite(v));
      if (t[key] && t[key].size) return;
      const format = SM.axis ? SM.axis.clockOf(this, horiz ? `yaxis${(t.yaxis || 'y').slice(1)}` : `xaxis${(t.xaxis || 'x').slice(1)}`, this.userLayout) : null;
      const b = niceBins(data, null, format && { format }, { equal: true });
      t[key] = b;
      t.autobinx = false;
    }

    async draw() {
      if (this.drawn || this.drawing || typeof Plotly === 'undefined') return;
      if (!this.box.isConnected || this.box.offsetParent === null) return;
      this.drawing = true;
      if (io) io.unobserve(this.box);
      // the size the reader gave this graph, if any (kept with the report)
      const mine = resizable(this) && !this.opts.sizer ? sizeOf(this) : null;
      if (mine) { [this.width, this.height] = mine; this.ownWidth = mine[0]; this.box.style.height = `${this.height}px`; this.box.style.width = `${this.width}px`; }
      // Drawn no wider than the room there is (a phone, a narrow window),
      // unless the platform says fit: false (a forest plot whose text columns
      // must keep their width scrolls instead).
      const room = this.opts.fit !== false ? roomOfPlot(this) : 0;
      if (room && room < this.width) { this.width = Math.max(240, room); this.box.style.width = `${this.width}px`; }
      // the axes as set by Axis Settings (smui-axis.js), on the platform's layout
      const layout = themedLayout(SM.axis ? SM.axis.layout(this, this.userLayout) : this.userLayout, this.width, this.height);
      if (mine) { layout.width = this.width; layout.height = this.height; }
      if (SM.axis) SM.axis.clocks(this, layout);
      // the axis types the page gave (category, date, log), before Plotly writes its guesses into the layout: a restyle keeps them
      const types = Object.fromEntries(Object.keys(layout).filter((k) => /^[xy]axis\d*$/.test(k) && layout[k] && layout[k].type && layout[k].type !== '-').map((k) => [k, layout[k].type]));
      // the camera in the graph's corner saves the picture that Save Graph As does
      const camera = SM.axis && this.report && typeof this.report.plotImage === 'function' ? {
        modeBarButtonsToRemove: [...CONFIG.modeBarButtonsToRemove, 'toImage'],
        modeBarButtonsToAdd: [{ name: 'savePicture', title: 'Save the graph as a PNG picture', icon: Plotly.Icons.camera, click: () => SM.axis.saveGraph(this, 'png') }],
      } : {};
      try {
        await Plotly.newPlot(this.box, this.traces, layout, { ...CONFIG, ...camera, ...(this.opts.config || {}), toImageButtonOptions: { ...CONFIG.toImageButtonOptions, filename: (this.opts.title || 'plot').replace(/[^\w.-]+/g, '_') } });
      } catch (e) {
        this.box.replaceChildren(error(e));
        this.drawing = false;
        return;
      }
      this.drawn = true;
      this.drawing = false;
      this.axisTypes = types;
      const gd = this.box;
      gd.on('plotly_click', (ev) => this._click(ev));
      gd.on('plotly_selected', (ev) => { if (ev) this._selected(ev); });
      gd.on('plotly_deselect', () => { if (this.table && !this.quiet) this.own(() => this.table.select([])); });
      this.refreshStates();
      if (resizable(this)) this._grip();
      if (this.opts.onDraw) this.opts.onDraw(gd);
      if (SM.axis) { SM.axis.wire(this); SM.axis.amend(this); }
    }

    /* The size the reader gave the graph ([w, h]), or null. */
    userSize() { return this.opts.sizer ? null : sizeOf(this); }

    /* The graph at a size: no narrower than 240 px nor wider than the room,
       140 to 2400 px tall. keep: stored with the report (at the end of a
       drag, not at each step of it). */
    setSize(w, h, { keep = true } = {}) {
      // (a platform that keeps the size itself, Graph Maker, bounds it itself)
      const room = !this.opts.sizer && this.box.isConnected ? roomAround(this.box) : 0;
      w = Math.round(Math.max(MIN_W, room ? Math.min(w, room) : w));
      h = Math.round(Math.min(MAX_H, Math.max(MIN_H, h)));
      if (keep && this.opts.sizer) { this.opts.sizer.set(w, h); return [w, h]; }
      this.ownWidth = w;
      this.width = w;
      this.height = h;
      this.box.style.width = `${w}px`;
      this.box.style.height = `${h}px`;
      if (this.drawn) { try { Plotly.relayout(this.box, { width: w, height: h }); } catch (e) { /* being drawn again */ } }
      if (keep) { storeSize(this, [w, h]); if (SM.axis) SM.axis.amend(this); }
      return [w, h];
    }

    /* Back to the platform's own size. */
    resetSize() {
      if (this.opts.sizer) { this.opts.sizer.reset(); return; }
      storeSize(this, null);
      const [w, h] = this.defaultSize;
      const room = this.opts.fit !== false && this.box.parentElement ? roomOfPlot(this) : 0;
      this.ownWidth = w;
      this.width = room ? Math.max(MIN_W, Math.min(w, room)) : w;
      this.height = h;
      this.box.style.width = `${this.width}px`;
      this.box.style.height = `${h}px`;
      if (this.drawn) { try { Plotly.relayout(this.box, { width: this.width, height: h }); } catch (e) { /* being drawn again */ } }
      if (SM.axis) SM.axis.amend(this);
    }

    /* The grip in the graph's corner: drag it (mouse, pen or finger), or
       focus it and use the arrow keys (shift: 50 px a step); a double-click
       puts the platform's size back. */
    _grip() {
      const gd = this.box;
      if (gd.querySelector(':scope > .sm-plot-grip')) return;
      const S = SM.util.svg;
      const grip = el('button', { type: 'button', class: 'sm-plot-grip', title: 'Drag to resize the graph; double-click for its own size. The arrow keys resize it too.', 'aria-label': `Resize the graph${this.opts.title ? ` ${this.opts.title}` : ''}` },
        S('svg', { viewBox: '0 0 10 10', width: 10, height: 10, 'aria-hidden': 'true' }, S('path', { d: 'M9 3 L3 9 M9 6 L6 9', stroke: 'currentColor', 'stroke-width': 1.2, fill: 'none', 'stroke-linecap': 'round' })));
      grip.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        ev.stopPropagation();
        try { grip.setPointerCapture(ev.pointerId); } catch (e) { /* a synthetic event */ }
        const x0 = ev.clientX, y0 = ev.clientY, w0 = this.width, h0 = this.height;
        let next = null, frame = 0;
        // a platform that keeps the size itself redraws on a change of the graph's layout: an outline of the new size
        // follows the pointer, and the size goes to the platform when it is let go. (It is not in the graph's own box: one
        // around that, which scrolls, would cut it off.)
        const over = this.opts.sizer && this.opts.sizer.over, ghost = over ? el('div', { class: 'sm-plot-ghost' }) : null;
        const outline = (w, h) => {
          const a = gd.getBoundingClientRect(), b = over.getBoundingClientRect();
          Object.assign(ghost.style, { left: `${a.left - b.left}px`, top: `${a.top - b.top}px`, width: `${Math.max(MIN_W, w)}px`, height: `${Math.min(MAX_H, Math.max(MIN_H, h))}px` });
        };
        if (ghost) { outline(w0, h0); over.append(ghost); }
        const step = () => {
          frame = 0;
          if (!next) return;
          if (ghost) outline(...next); else this.setSize(next[0], next[1], { keep: false });
        };
        const move = (e) => { next = [w0 + e.clientX - x0, h0 + e.clientY - y0]; if (!frame) frame = requestAnimationFrame(step); };
        const up = () => {
          grip.removeEventListener('pointermove', move);
          grip.removeEventListener('pointerup', up);
          grip.removeEventListener('pointercancel', up);
          if (frame) cancelAnimationFrame(frame);
          document.documentElement.classList.remove('sm-resizing');
          if (ghost) ghost.remove();
          if (next) this.setSize(next[0], next[1]);
        };
        grip.addEventListener('pointermove', move);
        grip.addEventListener('pointerup', up);
        grip.addEventListener('pointercancel', up);
        document.documentElement.classList.add('sm-resizing');
      });
      grip.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); });
      grip.addEventListener('dblclick', (ev) => { ev.preventDefault(); ev.stopPropagation(); this.resetSize(); });
      let asked = null;       // the size last asked of a platform that draws the graph anew: a key pressed again goes on from it
      grip.addEventListener('keydown', (ev) => {
        const d = ev.shiftKey ? 50 : 10;
        const by = { ArrowRight: [d, 0], ArrowLeft: [-d, 0], ArrowDown: [0, d], ArrowUp: [0, -d] }[ev.key];
        if (!by) return;
        ev.preventDefault();
        ev.stopPropagation();
        const [w, h] = asked || [this.width, this.height], size = this.setSize(w + by[0], h + by[1]);
        if (this.opts.sizer) asked = size;
      });
      gd.append(grip);
    }

    rowsOf(pt) {
      const rows = this.rows[pt.curveNumber];
      if (!rows) {
        const comp = this.companions.find((c) => c.at === pt.curveNumber);
        if (!comp) return [];
        return this.rowsOf({ ...pt, curveNumber: comp.of });
      }
      const kind = this.kinds[pt.curveNumber];
      if (kind === 'bars' || kind === 'groups') return rows[pt.pointNumber] || [];
      if (kind === 'hist') {
        const t = this.traces[pt.curveNumber];
        if (Array.isArray(pt.pointNumbers)) return pt.pointNumbers.map((k) => rows[k]);
        // A click on the companion bar: the rows whose values fall in that bin.
        const horiz = this._horizontal(t);
        const b = t[horiz ? 'ybins' : 'xbins'];
        const data = horiz ? t.y : t.x;
        const center = horiz ? pt.y : pt.x;
        const lo = center - b.size / 2, hi = center + b.size / 2;
        return rows.filter((r, k) => data[k] >= lo && data[k] < hi);
      }
      if (Array.isArray(pt.pointNumbers)) return pt.pointNumbers.map((k) => rows[k]);
      return pt.pointNumber != null && rows[pt.pointNumber] != null ? [rows[pt.pointNumber]] : [];
    }

    // Rows of the graph selected in the table, where they are now; and the row states by the graph's numbers.
    select(rows, mode) { this.table.select(this.table.placed(this.rowIds, rows), mode); }
    get states() { return this.table.statesAsNumbered(this.rowIds); }

    _click(ev) {
      if (!this.table || !ev || !ev.points || !ev.points.length) return;
      const rows = [...new Set(ev.points.flatMap((p) => this.rowsOf(p)))];
      if (!rows.length) return;
      const e = ev.event || {};
      this.select(rows, e.shiftKey ? 'add' : (e.metaKey || e.ctrlKey) ? 'toggle' : 'replace');
    }

    _selected(ev) {
      if (!this.table || !ev.points || this.quiet) return;
      const rows = [...new Set(ev.points.flatMap((p) => this.rowsOf(p)))];
      this.own(() => this.select(rows, (ev.event && ev.event.shiftKey) ? 'add' : 'replace'));
    }

    /* A selection made in this graph (fn selects the rows): the redraw it
       causes keeps the graph's selection box, which the user may still
       move or resize. */
    own(fn) {
      this.owning = (this.owning || 0) + 1;
      try { return fn(); } finally { this.owning -= 1; }
    }

    /* The graph with other curves, and its layout with these changes (a
       graph without rows: the Prediction Profiler's, as a factor moves). */
    redraw(traces, layout = {}) {
      this.traces = traces;
      this.userLayout = merge(this.userLayout, layout);
      if (!this.drawn) return;
      const L = merge(this.box.layout, layout);
      for (const name of Object.keys(this.clock || {})) if (L[name]) for (const k of ['tickvals', 'ticktext', 'tickmode']) delete L[name][k];
      for (const [name, N] of Object.entries(this.names || {})) if (L[name] && !(layout[name] && layout[name].tickvals)) Object.assign(L[name], { tickvals: N.vals, ticktext: N.text });
      if (SM.axis) SM.axis.clocks(this, L);
      Plotly.react(this.box, this.traces, L);
    }

    /* Row states onto the graph (applyStates, which a platform may wrap)
       with the graph's selection events held back meanwhile. A full redraw
       makes Plotly announce a kept selection box again (a box stays in
       layout.selections, the more so once an edge has been moved), and
       that taken for a new selection would redraw again, without end: the
       tab hung. A selection made elsewhere (the grid, another graph) takes
       the box away, as it no longer shows what is selected. */
    refreshStates(kind) {
      if (!this.drawn) return;
      this.quiet = (this.quiet || 0) + 1;
      try {
        const gd = this.box;
        const kept = gd.layout && Array.isArray(gd.layout.selections) && gd.layout.selections.length;
        if (kept && !this.owning && (!kind || kind === 'selected' || kind === 'all')) {
          try { Plotly.relayout(gd, { selections: [] }); } catch (e) { console.warn('SM: relayout failed', e); }
        }
        this.applyStates(kind);
      } finally { this.quiet -= 1; }
    }

    /* Row states onto the graph: selection, colours, markers, labels, hidden. */
    applyStates(kind = 'all') {
      if (!this.drawn || !this.table) return;
      const selectionOnly = kind === 'selected';
      const t = this.states;
      const gd = this.box;
      const st = t.state;
      let anySel = false;
      for (let i = 0; i < t.nrows; i++) if (st[i] & 1) { anySel = true; break; }
      const lab = t.labelColumn();
      const pointIdx = [], selpts = [], xs = [], ys = [], colors = [], symbols = [], texts = [], modes = [];
      const skip = new Set();
      for (let i = 0; i < this.kinds.length; i++) {
        if (this.kinds[i] !== 'points') continue;
        const rows = this.rows[i];
        pointIdx.push(i);
        if (anySel) {
          const s = [];
          for (let k = 0; k < rows.length; k++) if (st[rows[k]] & 1) s.push(k);
          selpts.push(s);
        } else selpts.push(null);
        const b = selectionOnly ? null : this.base[i];
        if (b) {
          let anyHidden = false, anyColor = false, anyMarker = false, anyLabel = false;
          for (const r of rows) { if (st[r] & 4) anyHidden = true; if (this.rowColors && t.color[r] >= 0) anyColor = true; if (t.marker[r] >= 0) anyMarker = true; if (st[r] & 8) anyLabel = true; }
          // What was applied last time: a trace that had and has no row
          // states is left alone (restyling x would make Plotly guess the
          // axis type again, and a date axis would turn linear).
          const was = b.applied || {};
          b.applied = { hidden: anyHidden, color: anyColor, marker: anyMarker, label: anyLabel };
          const need = anyHidden || anyColor || anyMarker || anyLabel || was.hidden || was.color || was.marker || was.label;
          if (!need) { skip.add(i); continue; }
          ys.push(anyHidden && b.y ? b.y.map((v, k) => ((st[rows[k]] & 4) ? null : v)) : b.y);
          xs.push(anyHidden && b.x ? b.x.map((v, k) => ((st[rows[k]] & 4) ? null : v)) : b.x);
          colors.push(anyColor ? rows.map((r, k) => (t.color[r] >= 0 ? SM.util.colorOf(t.color[r]) : (Array.isArray(b.color) ? b.color[k] : b.color))) : b.color);
          symbols.push(anyMarker ? rows.map((r) => (t.marker[r] >= 0 ? SYMBOLS[t.marker[r] % SYMBOLS.length] : b.symbol)) : b.symbol);
          texts.push(anyLabel ? rows.map((r) => ((st[r] & 8) ? plotlyText(lab ? (lab.values[r] ?? '') : r + 1) : '')) : null);
          modes.push(anyLabel ? 'markers+text' : (this.traces[i].mode || 'markers'));
        }
      }
      // Groups: a point is selected when any of its rows is.
      const gIdx = [], gSel = [];
      for (let i = 0; i < this.kinds.length; i++) {
        if (this.kinds[i] !== 'groups') continue;
        gIdx.push(i);
        gSel.push(anySel ? this.rows[i].map((rs, k) => ((rs || []).some((r) => st[r] & 1) ? k : -1)).filter((k) => k >= 0) : null);
      }
      if (gIdx.length) { try { Plotly.restyle(gd, { selectedpoints: gSel }, gIdx); } catch (e) { console.warn('SM: restyle failed', e); } }
      if (pointIdx.length) {
        const upd = { selectedpoints: selpts };
        const withBase = selectionOnly ? [] : pointIdx.filter((i) => this.base[i] && !skip.has(i));
        try {
          Plotly.restyle(gd, upd, pointIdx);
          if (withBase.length) {
            restyle(gd, { x: xs, y: ys, 'marker.color': colors, 'marker.symbol': symbols, text: texts, mode: modes, textposition: withBase.map(() => 'top right'), 'textfont.size': withBase.map(() => 10) }, withBase);
          }
        } catch (e) { console.warn('SM: restyle failed', e); }
      }
      // Companions: the selected share of each bar. All of them in one call for each set of attributes: a call each
      // drew the graph again for every trace, and a mosaic's many held the page. One that had and has nothing is left alone.
      const calls = new Map();
      for (const c of this.companions) {
        const i = c.of;
        const tr = this.traces[i];
        const rows = this.rows[i];
        const horiz = this._horizontal(tr);
        let pos = [], val = [], width = null, bases = null;
        if (anySel && this.kinds[i] === 'hist') {
          const b = tr[horiz ? 'ybins' : 'xbins'];
          const data = horiz ? tr.y : tr.x;
          const nb = Math.max(1, Math.round((b.end - b.start) / b.size));
          const counts = new Array(nb).fill(0);
          let total = 0;
          for (let k = 0; k < rows.length; k++) {
            const v = data[k];
            if (!Number.isFinite(v)) continue;
            total++;
            if (!(st[rows[k]] & 1)) continue;
            const j = Math.min(nb - 1, Math.max(0, Math.floor((v - b.start) / b.size)));
            counts[j]++;
          }
          const norm = tr.histnorm || '';
          const scale = norm === 'probability' ? 1 / total : norm === 'percent' ? 100 / total : norm === 'probability density' ? 1 / (total * b.size) : norm === 'density' ? 1 / b.size : 1;
          for (let j = 0; j < nb; j++) if (counts[j]) { pos.push(b.start + (j + 0.5) * b.size); val.push(counts[j] * scale); }
          width = pos.map(() => b.size);
        } else if (anySel && this.kinds[i] === 'bars') {
          const cats = horiz ? tr.y : tr.x;
          const scale = this.scales[i] || 1;
          const widths = Array.isArray(tr.width) ? [] : null;
          bases = Array.isArray(tr.base) ? [] : null;
          rows.forEach((rs, k) => {
            let s = 0;
            for (const r of rs || []) if (st[r] & 1) s++;
            if (s) { pos.push(cats[k]); val.push(s * (Array.isArray(scale) ? scale[k] ?? 1 : scale)); if (widths) widths.push(tr.width[k]); if (bases) bases.push(tr.base[k]); }
          });
          if (widths) width = widths;
        }
        if (!pos.length && !c.on) continue;
        c.on = pos.length > 0;
        const upd = horiz ? { x: val, y: pos } : { x: pos, y: val };
        if (width) upd.width = width;
        if (bases) upd.base = bases;
        const sig = Object.keys(upd).join();
        if (!calls.has(sig)) calls.set(sig, { upd: Object.fromEntries(Object.keys(upd).map((k) => [k, []])), idx: [] });
        const call = calls.get(sig);
        call.idx.push(c.at);
        for (const [k, v] of Object.entries(upd)) call.upd[k].push(v);
      }
      for (const { upd, idx } of calls.values()) { try { restyle(gd, upd, idx); } catch (e) { console.warn('SM: restyle failed', e); } }
    }

    retheme() {
      if (!this.drawn) return;
      Plotly.relayout(this.box, (() => {
        const L = themedLayout(this.userLayout, this.width, this.height);
        const u = { 'font.color': L.font.color };
        for (const k of Object.keys(L)) if (/^[xy]axis\d*$/.test(k)) { u[`${k}.gridcolor`] = L[k].gridcolor; u[`${k}.linecolor`] = L[k].linecolor; u[`${k}.zerolinecolor`] = L[k].zerolinecolor; u[`${k}.tickcolor`] = L[k].tickcolor; }
        return u;
      })());
    }

    purge() {
      if (io) io.unobserve(this.box);
      if (this.drawn && typeof Plotly !== 'undefined') {
        // After the redraw under way: Plotly ends each one in a promise
        // callback that reads the graph's layout, and a graph purged in the
        // same moment (rows selected, then the report closed) made it throw.
        // The graph's element is on its way out, never drawn in again.
        const gd = this.box;
        setTimeout(() => { try { Plotly.purge(gd); } catch (e) { /* gone already */ } }, 0);
      }
      this.drawn = false;
    }
  }

  /* Plotly.restyle of a graph's data (x, y and the like), keeping the axis
     types it was drawn with. Plotly 2.27 guesses the types again after such
     a restyle (of the first traces' axes, whichever traces changed), so the
     categories of a Pareto plot of ages ("12", "13") became a linear axis,
     its bars in numeric order, and a date axis a number axis. */
  function restyle(gd, upd, idx) {
    const types = gd && gd._plot && gd._plot.axisTypes;
    // each type given again, with the axis's range as it is now (a type given again resets it; a zoom stays);
    // an axis that the layout names and no trace uses (a pie's) is not there to be given one
    const keep = {}, drawn = gd._fullLayout || {};
    for (const [k, type] of Object.entries(types || {})) {
      if (!drawn[k]) continue;
      keep[`${k}.type`] = type;
      const A = gd.layout && gd.layout[k];
      if (A && Array.isArray(A.range) && A.autorange !== true) keep[`${k}.range`] = A.range.slice();
    }
    return Object.keys(keep).length ? Plotly.update(gd, upd, keep, idx) : Plotly.restyle(gd, upd, idx);
  }

  /* Bins at round numbers, about as many as Sturges' rule asks for; of a
     column of times (column) at round times, 15 minutes or an hour, and of
     one of dates at the days, weeks, months and years of the calendar: {
     start, end, size }, for months edges too, the borders of the bins, which
     are of different widths (size is then their mean width; equal: none
     such). step: the width asked for, as SM.dates has it. SM.report.binsOf
     has what is asked of them. */
  function niceBins(data, want = null, column = null, { step = null, equal = false } = {}) {
    const timed = !!column && isTime(column.format), dated = !!column && (SM.util.isDate(column.format) || isSpan(column.format));
    const n = data.length;
    if (!n) return { start: 0, end: 1, size: 1 };
    let lo = Infinity, hi = -Infinity;
    for (const v of data) { if (v < lo) lo = v; if (v > hi) hi = v; }
    if (dated) return SM.dates.bins(lo, hi, want || Math.max(5, Math.min(40, Math.ceil(Math.log2(n) + 1))), column.format, { step, equal });
    if (typeof step === 'number' && step > 0) { const start = Math.floor(lo / step) * step; let end = Math.ceil(hi / step) * step; if (end <= hi) end += step; return { start, end, size: step }; }
    if (lo === hi) return timed ? { start: lo - 30, end: hi + 30, size: 60 } : { start: lo - 0.5, end: hi + 0.5, size: 1 };
    const k = want || Math.max(5, Math.min(40, Math.ceil(Math.log2(n) + 1)));
    const raw = (hi - lo) / k;
    const p = 10 ** Math.floor(Math.log10(raw));
    const size = (timed ? SM.axis.timeSizes(raw) : [1, 2, 2.5, 5, 10].map((m) => m * p)).reduce((best, s) => (Math.abs(Math.log(s / raw)) < Math.abs(Math.log(best / raw)) ? s : best));
    const start = Math.floor(lo / size) * size;
    let end = Math.ceil(hi / size) * size;
    if (end <= hi) end += size;
    return { start, end, size };
  }

  /* What is asked of the bins that niceBins gives: n, how many; of(v), which
     one a value is in (the first and the last take what lies beyond); from(j),
     to(j) and mid(j); mids; wide(j), and width, which a bar trace takes, one
     number or a list; and py(x), the Python lines that give nb, the bins'
     borders or start and size, mids, and k, the bin of each of the values x
     (null: without k). */
  function binsOf(b) {
    const E = b.edges || null, n = E ? E.length - 1 : Math.max(1, Math.round((b.end - b.start) / b.size));
    const from = (j) => (E ? E[j] : b.start + j * b.size), mid = (j) => (E ? (E[j] + E[j + 1]) / 2 : b.start + (j + 0.5) * b.size), wide = (j) => (E ? E[j + 1] - E[j] : b.size);
    const of = E ? (v) => { let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (E[m] <= v) lo = m; else hi = m; } return lo; }
      : (v) => Math.min(n - 1, Math.max(0, Math.floor((v - b.start) / b.size + 1e-9)));
    return { n, of, from, to: (j) => from(j + 1), mid, wide, mids: Array.from({ length: n }, (_, j) => mid(j)), width: E ? Array.from({ length: n }, (_, j) => wide(j)) : b.size, size: b.size, equal: !E, py: (x, note = '') => binLines(b, n, x, note) };
  }

  /* The Python of bins, as smui.util.bin_lines writes it. */
  function binLines(b, n, x, note = '') {
    const says = b.step != null && b.start > 1e9 ? `the page's bins: ${SM.dates.stepText(b.step)} from ${formatDate(b.start, b.start % 86400000 ? 'datetime' : 'date')}, in milliseconds` : 'the page\'s bins';
    if (!b.edges) {
      return [`start, size, nb = ${SM.util.pyNum(b.start)}, ${SM.util.pyNum(b.size)}, ${n}   # ${says}${note}`, ...(x ? [`k = np.clip(np.floor((${x} - start) / size + 1e-9), 0, nb - 1).astype(int)   # each value's bin, as the page counts`] : []), 'mids = start + (np.arange(nb) + 0.5) * size'];
    }
    return [`edges = pd.date_range("${formatDate(b.start)}", "${formatDate(b.end)}", freq="${SM.dates.monthsIn(b.step)}MS")   # the page's bins, calendar months: ${SM.dates.stepText(b.step)} each${note}`,
      'edges = ((edges - pd.Timestamp(0)) / pd.Timedelta(milliseconds=1)).to_numpy()   # as the page has them', 'size, nb = np.diff(edges), len(edges) - 1',
      ...(x ? [`k = np.clip(np.searchsorted(edges, ${x}, side="right") - 1, 0, nb - 1)   # each value's bin`] : []), 'mids = (edges[:-1] + edges[1:]) / 2'];
  }

  /* ---- data filters (a report's Local Data Filter, Rows > Data Filter) ---------------------------
     A filter is a list of { col, levels: [...] } (categorical) or
     { col, lo, hi } (continuous) entries; a row matches when it matches
     every entry that says something. */
  function filterRows(t, f, rows) {
    if (!f || !f.length || !t) return rows;
    const tests = [];
    for (const e of f) {
      const c = t.col(e.col);
      if (!c) continue;
      if (e.levels) {
        if (!e.levels.length) continue;
        const set = new Set(e.levels);
        tests.push((r) => set.has(c.values[r]));
      } else {
        const lo = e.lo, hi = e.hi;
        if (lo == null && hi == null) continue;
        tests.push((r) => { const v = c.values[r]; return Number.isFinite(v) && (lo == null || v >= lo) && (hi == null || v <= hi); });
      }
    }
    return tests.length ? rows.filter((r) => tests.every((fn) => fn(r))) : rows;
  }

  function filterActive(f) {
    return !!f && f.some((e) => (e.levels ? e.levels.length : e.lo != null || e.hi != null));
  }

  const isDate = (c) => !!(c && c.isNumeric && c.format && /date/.test(c.format.kind || ''));
  const DAY = 86400000, MINUTE = 59.999;        // (the last of a day, in milliseconds, and of a minute, in seconds)
  const isMinutes = (c) => !!(c && c.isNumeric && isTime(c.format) && c.format.short);

  /* A limit of a filter as its field has it: a number with all its digits, a
     percentage with its sign, a date as the column shows it (with the time of
     day where that is no longer the whole of the limit), a time. */
  function limitText(c, v) {
    if (v == null) return '';
    if (!isDate(c)) return SM.grid.editText(c, isMinutes(c) && Math.abs((((v % 60) + 60) % 60) - MINUTE) < 1e-6 ? Math.round(v - MINUTE) : v);
    const time = ((v % DAY) + DAY) % DAY;
    return formatDate(v, time && time !== DAY - 1 ? 'datetime' : c.format.kind);
  }

  /* What a text typed there sets: null for no limit, NaN when it cannot be
     read. A day as the upper limit is the whole of that day, and 10:00 in a
     column that shows no seconds the whole of that minute. */
  function limitOf(c, key, text) {
    if (text.trim() === '') return null;
    const x = SM.grid.typedValue(c, text);
    if (Number.isNaN(x)) return NaN;
    if (!Number.isFinite(x)) return null;
    if (key !== 'hi') return x;
    return isDate(c) && !/\d:\d/.test(text) ? x + DAY - 1 : isMinutes(c) && !/:\d+:/.test(text) ? x + MINUTE : x;
  }

  /* Buttons that are one stop of the Tab key together: the arrows, Home and
     End go from one to the next. at: the one the Tab key comes to. */
  function oneStop(list, at) {
    const all = () => [...list.children];
    const stop = (b) => { for (const x of all()) x.tabIndex = x === b ? 0 : -1; };
    if (list.firstElementChild) stop(at || list.firstElementChild);
    if (list.dataset.stop) return;                   // (listened to already: its buttons are new)
    list.dataset.stop = '1';
    list.addEventListener('focusin', (ev) => { if (ev.target.parentNode === list) stop(ev.target); });
    list.addEventListener('keydown', (ev) => {
      const bs = all(), i = bs.indexOf(ev.target), n = bs.length;
      if (i < 0 || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: n - 1 }[ev.key];
      if (to === undefined) return;
      ev.preventDefault();
      bs[Math.max(0, Math.min(n - 1, to))].focus();
    });
  }

  const FILTER_MARKS = new WeakMap();   // of a condition: the level clicked last, where a shift-click sweep starts, and what its levels are looked for by
  const FILTER_LOST = new WeakMap();    // of a filter: the conditions whose columns have gone, with their places, for when Undo brings one back
  const FILTER_DRAWN = new WeakMap();   // of a host: the filter drawn in it
  const LEVELS_SHOWN = 200, LEVELS_FIND = 20;
  const shortText = (s) => { const x = s.trim(); return x.length > 40 ? `${x.slice(0, 39)}…` : x; };

  /* Draw a filter into host; onChange after every change, onClose for the ×.
     extra: nodes to put under the count (the global filter's modes).
       A level pressed and a limit typed change what is drawn in its place, and
     a filter that is as it was drawn is left alone (a report asks for it after
     every run): the keyboard stays where it is, what is being typed in the
     next field is not lost, and a press under way ends on the button it began
     on. Where all is drawn anew (a column added or removed, other data), the
     keyboard goes back to the control it was at. Without a filter: the host is
     emptied, and nothing keeps the table it was of. */
  function renderFilter(host, t, f, opts) {
    if (!f) { host.replaceChildren(); FILTER_DRAWN.delete(host); return; }
    const { title, info, onClose, onChange, extra = null, base = null } = opts;
    const lost = (FILTER_LOST.get(f) || []).filter(([i, e]) => { if (!t.col(e.col)) return true; f.splice(Math.min(i, f.length), 0, e); return false; });
    for (let i = f.length - 1; i >= 0; i--) if (!t.col(f[i].col)) lost.unshift([i, f.splice(i, 1)[0]]);
    FILTER_LOST.set(f, lost);
    const pool = base ? base() : t.includedRows();
    const seen = `${t.id} ${t.dataVersion ?? t.version} ${extra ? '' : hashRows(pool)}`;
    const was = FILTER_DRAWN.get(host);
    if (was && !extra && was.f === f && was.seen === seen && was.text === JSON.stringify(f) && was.head.parentNode === host) return;
    // the keyboard, where it is in here: at which control, with what is typed there
    const had = host.contains(document.activeElement) ? document.activeElement : null;
    const at = had && (had.dataset.at || (had.closest('.kvot-info-slot') ? 'info' : ''));
    const typing = had && had.matches('input[type="text"], input[type="search"]') ? [had.value, had.selectionStart, had.selectionEnd] : null;
    if (was) was.live = false;           // (a field that is taken away says that it has changed on its way out)

    const slot = info && typeof KvotInfo !== 'undefined' ? KvotInfo.slot(info) : null;
    const head = el('div', { class: 'sm-filter-head' }, el('strong', { text: title }), slot, el('span', { class: 'sm-spacer' }));
    const count = el('div', { class: 'sm-filter-count', role: 'status' });
    const tell = () => { const n = filterRows(t, f, pool).length; count.textContent = `${n} matching ${n === 1 ? 'row' : 'rows'} of ${pool.length}`; };
    const F = { t, pool, live: true, f, seen, text: JSON.stringify(f), head };
    F.changed = () => { tell(); F.text = JSON.stringify(f); onChange(); };        // (drawn already, in its place)
    const redraw = () => renderFilter(host, t, f, opts);
    const anew = () => { redraw(); onChange(); };
    if (onClose) {
      const close = el('button', { type: 'button', class: 'sm-dialog-x', 'aria-label': `Close the ${title}`, text: '×', dataset: { at: 'close' } });
      close.addEventListener('click', () => { onClose(); if (SM.app && SM.app.focusFront) SM.app.focusFront(); });
      head.append(close);
    }
    const add = el('button', { type: 'button', class: 'sm-btn small', text: 'Add Filter Columns ▾', 'aria-haspopup': 'menu', dataset: { at: 'add' } });
    add.addEventListener('click', () => {
      const used = new Set(f.map((e) => e.col)), left = t.columns.filter((c) => !used.has(c.id));
      SM.ui.menu(!left.length ? [{ label: 'Every column is in the filter', disabled: true }] : left.map((c) => ({
        label: c.name, mark: c.isCategorical ? '▦' : '◢',
        action: () => {
          const keys = host.contains(document.activeElement);
          f.push(c.isCategorical || !c.isNumeric ? { col: c.id, levels: [] } : { col: c.id, lo: null, hi: null });
          redraw();
          const first = keys && [...host.querySelectorAll('.sm-filter-col')].pop().querySelector('input, .sm-filter-level[tabindex="0"]');
          if (first) first.focus();              // chosen with the keyboard: it goes on in the new column
        },
      })), add, { returnFocus: add });
    });
    const clearAll = el('button', { type: 'button', class: 'sm-btn small', text: 'Clear', dataset: { at: 'clear' } });
    clearAll.addEventListener('click', () => {
      for (const e of f) { if (e.levels) { e.levels = []; if (FILTER_MARKS.has(e)) FILTER_MARKS.get(e).find = ''; } else { e.lo = null; e.hi = null; } }
      anew();
    });
    tell();
    host.replaceChildren(head, count, ...(extra ? [extra] : []), el('div', { class: 'sm-filter-actions' }, add, clearAll));
    if (!f.length) host.append(el('p', { class: 'sm-ob-note', text: 'Add columns to filter by. A row matches when it matches every filter column.' }));
    for (const e of f) {
      const c = t.col(e.col);
      const remove = el('button', { type: 'button', class: 'sm-linkbtn', text: 'remove', 'aria-label': `Remove the ${c.name} filter`, dataset: { at: `remove:${c.id}` } });
      remove.addEventListener('click', () => { f.splice(f.indexOf(e), 1); anew(); });
      host.append(el('div', { class: 'sm-filter-col' },
        el('div', { class: 'sm-filter-colhead' }, SM.util.typeIcon(c.modelingType), el('span', { class: 'sm-colname', text: c.name, title: c.name }), el('span', { class: 'sm-spacer' }), remove),
        e.levels ? filterLevels(F, e, c) : filterLimits(F, e, c)));
    }
    if (typeof KvotInfo !== 'undefined') KvotInfo.mount(host);
    FILTER_DRAWN.set(host, F);
    if (!had) return;
    const next = (at === 'info' ? slot && slot.querySelector('button') : [...host.querySelectorAll('[data-at]')].find((x) => x.dataset.at === at)) || add;
    next.focus({ preventScroll: true });
    if (typing && next.dataset.at === at) { next.value = typing[0]; next.setSelectionRange(typing[1], typing[2]); }
  }

  /* The levels of a categorical column, as buttons: a click keeps that level
     alone, ctrl/⌘ adds one or takes it away, shift sweeps over several. A
     finger, a pen and the keyboard, which have no such key to hold (a Mac
     keeps ctrl and ⌘ with the space bar to itself), add the level or take it
     away; shift with the space bar sweeps. Among many levels one is looked
     for by a part of its name. */
  function filterLevels(F, e, c) {
    const counts = new Map();
    for (const r of F.pool) { const v = c.values[r]; if (!SM.table.isMissing(v)) counts.set(v, (counts.get(v) || 0) + 1); }
    // (a chosen level that no row has any more stays in sight: it is why so few rows match)
    const own = F.t.levels(c), has = new Set(own), kept = new Set(e.levels);
    const all = [...own.filter((v) => counts.has(v) || kept.has(v)), ...e.levels.filter((v) => !has.has(v))];
    if (!FILTER_MARKS.has(e)) FILTER_MARKS.set(e, { anchor: null, find: '' });
    const mark = FILTER_MARKS.get(e), many = all.length > LEVELS_FIND;
    const list = el('div', { class: 'sm-filter-levels', role: 'group', 'aria-label': `${c.name} levels` });
    const more = el('div', { class: 'sm-filter-says', role: 'status' });
    let words = null, found = all, shown = [], hand = '';
    const looked = () => (many ? mark.find.trim() : '');

    const paint = () => {
      const on = new Set(e.levels);
      shown.forEach((v, i) => { const b = list.children[i], is = on.has(v); b.classList.toggle('is-on', is); b.setAttribute('aria-pressed', String(is)); });
    };
    const draw = () => {
      const q = looked().toLowerCase(), on = new Set(e.levels);
      if (q && !words) words = all.map((v) => SM.grid.cellText(c, v).toLowerCase());
      found = q ? all.filter((v, i) => words[i].includes(q)) : all;
      const first = new Set(found.slice(0, LEVELS_SHOWN));
      shown = all.filter((v) => first.has(v) || on.has(v)).slice(0, 2 * LEVELS_SHOWN);       // (what is chosen stays in sight, whatever is looked for)
      const buttons = shown.map((v) => el('button', { type: 'button', class: 'sm-filter-level', dataset: { at: `level:${c.id}:${v}` } },
        el('span', { text: SM.grid.cellText(c, v) }), el('span', { class: 'sm-count', text: String(counts.get(v) || 0) })));
      list.replaceChildren(...buttons);
      paint();
      oneStop(list, buttons[shown.indexOf(mark.at)]);
      const drawn = new Set(shown), rest = found.reduce((n, v) => n + (drawn.has(v) ? 0 : 1), 0);
      more.textContent = q && !found.length ? `No level has “${shortText(looked())}”.` : rest ? `… ${rest} more ${rest === 1 ? 'level' : 'levels'}${q ? '' : ': type a part of the name to find one'}.` : '';
    };
    const choose = (on) => { e.levels = all.filter((v) => on.has(v)); paint(); F.changed(); };
    const press = (b, keys) => {
      const on = new Set(e.levels), i = [...list.children].indexOf(b);
      if (i < 0) return;
      SM.util.listClick(keys, shown[i], shown, on, mark);
      choose(on);
    };
    list.addEventListener('focusin', (ev) => { const i = [...list.children].indexOf(ev.target); if (i >= 0) mark.at = shown[i]; });
    list.addEventListener('pointerdown', (ev) => { hand = ev.pointerType; });
    list.addEventListener('click', (ev) => {
      const b = ev.target.closest('.sm-filter-level'), one = /touch|pen/.test(hand) && !ev.shiftKey;
      hand = '';
      if (b) press(b, one ? { ctrlKey: true } : ev);
    });
    list.addEventListener('keydown', (ev) => {
      if ((ev.key !== ' ' && ev.key !== 'Enter') || ev.altKey || ev.ctrlKey || ev.metaKey || !ev.target.matches('.sm-filter-level')) return;
      ev.preventDefault();
      if (!ev.repeat) press(ev.target, ev.shiftKey ? { shiftKey: true } : { ctrlKey: true });
    });
    list.addEventListener('keyup', (ev) => { if (ev.key === ' ') ev.preventDefault(); });
    draw();

    const out = [list, more, el('div', { class: 'sm-ob-note', text: root.matchMedia && root.matchMedia('(hover: none) and (pointer: coarse)').matches ? 'Tap the levels to keep; tap one again to let it go.' : 'Click a level; ctrl/⌘ adds one more, shift a range.' })];
    if (many) {
      const find = el('input', { type: 'search', class: 'sm-filter-find', placeholder: `Find among ${all.length} levels`, 'aria-label': `Find a level of ${c.name}`, autocomplete: 'off', spellcheck: 'false', dataset: { at: `find:${c.id}` } });
      find.value = mark.find;
      find.addEventListener('input', () => { mark.find = find.value; draw(); });
      find.addEventListener('keydown', (ev) => {
        if (ev.isComposing) return;
        if (ev.key === 'Enter') { if (looked() && found.length) { choose(new Set(found)); draw(); } }          // all that have it
        else if (ev.key === 'ArrowDown' && list.firstChild) (list.querySelector('[tabindex="0"]') || list.firstChild).focus();
        else return;
        ev.preventDefault();
      });
      out.unshift(find);
    }
    return out;
  }

  /* The limits of a continuous column, written and read in its own format
     (dates as dates, times as times). A text that cannot be read changes
     nothing, and that is said beside it. */
  function filterLimits(F, e, c) {
    let lo = Infinity, hi = -Infinity;
    for (const r of F.pool) { const v = c.values[r]; if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } }
    const any = lo <= hi, day = isDate(c), timed = isTime(c.format), long = day && c.format.kind === 'datetime';
    // (ten digits or more, not the column's few decimals: the last value typed as it stands here is to keep its own row)
    const end = (v) => (day || (c.format && c.format.kind === 'percent') ? SM.grid.valueText(c, v) : timed ? SM.grid.editText(c, v) : fmtAs(v, SM.util.digitsOf(c), { sig: 10 }));
    const whole = (v) => el('span', { style: { whiteSpace: 'nowrap' }, text: end(v) });          // (a date is not broken at its hyphens)
    const note = el('div', { class: 'sm-ob-note', id: uid('fn') }, any ? ['The data run from ', whole(lo), ' to ', whole(hi), '; empty means no limit.'] : 'No row has a value in this column.');
    const says = el('div', { class: 'sm-filter-says is-error', role: 'status' }), bad = new Map();
    const mk = (key, value, label) => {
      const i = el('input', { type: 'text', inputmode: day || timed || lo < 0 ? null : 'decimal', size: 9, autocomplete: 'off', spellcheck: 'false', 'aria-label': `${c.name} ${label}`, 'aria-describedby': note.id, placeholder: any ? end(value) : '', dataset: { at: `${key}:${c.id}` } });
      let text = limitText(c, e[key]);
      i.value = text;
      const say = (m) => {
        if (m) { bad.set(key, m); i.setAttribute('aria-invalid', 'true'); } else { bad.delete(key); i.removeAttribute('aria-invalid'); }
        says.textContent = [...bad.values()].join(' ');
      };
      const apply = () => {
        if (!F.live) return;
        const x = i.value === text ? (e[key] ?? null) : limitOf(c, key, i.value);
        if (Number.isNaN(x)) { say(`“${shortText(i.value)}” is no ${day ? 'date that can be read in one way only: write 2025-12-31' : timed ? 'time: write 08:30, or 08:30:00' : 'number'}. The filter is as it was.`); return; }
        say('');
        i.value = text = limitText(c, x);
        if (x === (e[key] ?? null)) return;
        e[key] = x;
        F.changed();
      };
      i.addEventListener('change', apply);
      i.addEventListener('blur', () => { if (document.activeElement !== i) apply(); });         // (typed before the panel was drawn anew: no `change` comes of it)
      i.addEventListener('keydown', (ev) => {
        if (ev.isComposing) return;
        if (ev.key === 'Enter') { ev.preventDefault(); apply(); }
        else if (ev.key === 'Escape' && i.value !== text) { ev.preventDefault(); ev.stopPropagation(); i.value = text; say(''); }
      });
      return i;
    };
    const from = mk('lo', lo, 'from'), to = mk('hi', hi, 'to'), word = (s) => el('span', { text: s, 'aria-hidden': 'true' });
    return [el('div', { class: `sm-filter-range${long ? ' is-long' : ''}` }, long ? word('from') : null, from, word('to'), to), says, note];
  }

  /* ---- a report ------------------------------------------------------------------------------ */
  const deepCopy = (x) => JSON.parse(JSON.stringify(x));

  class Report extends SM.util.Emitter {
    constructor(app, platform, spec, table) {
      super();
      this.id = uid('r');
      this.app = app;
      this.platform = platform;
      this.table = table;
      this.spec = deepCopy({ roles: {}, options: {}, ...spec, platform: platform.id });
      this.spec.options = this.spec.options || {};
      this.closed = new Map(Object.entries(this.spec.closed || {}));
      this.cache = new Map();
      this.plots = [];
      this.seq = 0;
      this.stale = false;
      this.el = el('div', { class: 'sm-report', dataset: { platform: platform.id } });
      this.bar = el('div', { class: 'sm-reportbar' });
      this.body = el('div', { class: 'sm-reportbody', tabindex: '-1' });
      // The Local Data Filter lives beside the content and survives redraws.
      this.filterHost = el('aside', { class: 'sm-filter', hidden: true, 'aria-label': 'Local data filter' });
      this.switchHost = el('div', { class: 'sm-switcher', hidden: true, role: 'group', 'aria-label': 'Column switcher' });
      this.content = el('div', { class: 'sm-reportmain' });
      this.main = el('div', { class: 'sm-reportcol' }, this.switchHost, this.content);
      this.body.append(this.filterHost, this.main);
      this.el.append(this.bar, this.body);
      this._buildBar();
      // a table that a platform draws itself (a crosstab, an effect summary) is copied like the others
      this.content.addEventListener('contextmenu', (ev) => {
        const tbl = !ev.defaultPrevented && ev.target.closest('table');
        if (!tbl || tbl._rt || !this.content.contains(tbl) || ev.target.closest('input, select, textarea')) return;       // (_rt: a report table, which has its own menu)
        ev.preventDefault();
        SM.ui.menu(SM.rtcopy.items(tbl), { x: ev.clientX, y: ev.clientY });
      });
      // a code block opened or closed by its own heading: the button follows
      this.body.addEventListener('toggle', (ev) => { if (ev.target.matches && ev.target.matches('details.sm-code')) this._codeState(); }, true);
      this._refilter = SM.util.debounce(() => this.run(), 160);
      // When the window (or the side panel) changes the room, the graphs are
      // made narrower, never wider than they were drawn (but for Graph Maker's,
      // which is drawn anew).
      if (typeof ResizeObserver !== 'undefined') {
        const fit = SM.util.debounce(() => this.fitPlots(), 120);
        this._ro = new ResizeObserver(fit);
        this._ro.observe(this.body);
      }
      if (this.spec.filter) requestAnimationFrame(() => this._renderFilter());
      if (this.spec.switcher) requestAnimationFrame(() => this._renderSwitcher());
      // A report may have no table (DOE > Sample Size and Power). Not
      // this.off: that is the Emitter's own method.
      this._unsub = table ? [
        table.on('rowstate', (e) => this._rowstate(e)),
        table.on('data', (e) => this._data(e)),
      ] : [];
    }

    // its own name (Rename Report), or the platform's for what it analyses, numbered in a duplicate
    get title() {
      const p = this.platform, o = this.spec.options || {};
      return o.reportName || `${(p.title ? p.title(this.spec, this.table) : p.label) || p.label}${o.reportCopy ? ` (${o.reportCopy})` : ''}`;
    }

    _buildBar() {
      const redo = el('button', { type: 'button', class: 'sm-btn small', text: 'Redo ▾', 'aria-haspopup': 'menu' });
      redo.addEventListener('click', () => SM.ui.menu(this.redoMenu(), redo, { returnFocus: redo }));
      const codeBtn = this.codeBtn = el('button', { type: 'button', class: 'sm-btn small', text: 'Python code', 'aria-pressed': 'false' });
      codeBtn.addEventListener('click', () => this.toggleCode());
      const exp = el('button', { type: 'button', class: 'sm-btn small', text: 'Save ▾', 'aria-haspopup': 'menu' });
      exp.addEventListener('click', () => SM.ui.menu(this.saveMenu(), exp, { returnFocus: exp }));
      const parts = this.partsBtn = el('button', { type: 'button', class: 'sm-btn small', text: 'Contents ▾', 'aria-haspopup': 'menu', hidden: true });
      parts.addEventListener('click', () => SM.ui.menu(this.contentsMenu(), parts, { returnFocus: parts }));
      this.noteEl = el('span', { class: 'sm-reportnote' });
      this.staleEl = el('button', { type: 'button', class: 'sm-btn small', text: 'Data changed: Redo', hidden: true });
      this.staleEl.addEventListener('click', () => this.run());
      this.progressEl = el('div', { class: 'sm-progress', hidden: true });
      this.bar.append(redo, codeBtn, exp, parts, this.staleEl, this.progressEl, el('span', { class: 'sm-spacer' }), this.noteEl, typeof KvotInfo !== 'undefined' ? KvotInfo.slot('report:bar') : null);
    }

    /* ---- getting around in a long report ----------------------------------------
       Contents ▾ lists the outline boxes, those inside others set in; one of
       them chosen is opened, with those it is in, and scrolled to. A report
       with a great many (By groups, a column each) has a submenu for each
       box that has others in it. */
    outlines() {
      return [...this.content.querySelectorAll('.sm-ob')].filter((e) => e._outline).map((e) => {
        let depth = 0;
        for (let p = e.parentElement.closest('.sm-ob'); p; p = p.parentElement.closest('.sm-ob')) depth++;
        return { o: e._outline, depth, title: e._outline.titleEl.textContent };
      });
    }

    contentsMenu() {
      const all = this.outlines();
      const go = (x, indent = 0) => ({ label: x.title, indent, action: () => this.goTo(x.o) });
      const head = [
        { label: 'Open All', disabled: all.every((x) => x.o.isOpen), action: () => this.openAll(true) },
        { label: 'Close All', disabled: !all.some((x) => x.depth && x.o.isOpen), action: () => this.openAll(false) },
        { separator: true },
      ];
      if (all.length <= 30) return [...head, ...all.map((x) => go(x, x.depth))];
      const nested = (list) => {
        const out = [];
        for (let i = 0; i < list.length;) {
          let j = i + 1;
          while (j < list.length && list[j].depth > list[i].depth) j++;
          const x = list[i], inside = list.slice(i + 1, j);
          out.push(inside.length ? { label: x.title, submenu: () => [go(x), { separator: true }, ...nested(inside)] } : go(x));
          i = j;
        }
        return out;
      };
      const tops = all.filter((x) => !x.depth);
      return [...head, ...(tops.length === 1 ? [go(tops[0]), ...nested(all.slice(1))] : nested(all))];
    }

    // every box open, or closed but for the outermost
    openAll(open) { for (const x of this.outlines()) if (open ? !x.o.isOpen : x.depth && x.o.isOpen) x.o.setOpen(open); }

    goTo(o) {
      for (let p = o.el.parentElement.closest('.sm-ob'); p; p = p.parentElement.closest('.sm-ob')) if (p._outline && !p._outline.isOpen) p._outline.setOpen(true);
      if (!o.isOpen) o.setOpen(true);
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.body.scrollBy({ top: o.head.getBoundingClientRect().top - this.body.getBoundingClientRect().top - 8, behavior: still ? 'auto' : 'smooth' });
      o.toggleBtn.focus({ preventScroll: true });
      o.head.classList.remove('is-new');
      void o.head.offsetWidth;          // the flash starts again on a second choice
      o.head.classList.add('is-new');
      o.head.addEventListener('animationend', () => o.head.classList.remove('is-new'), { once: true });
    }

    /* ---- a run that takes a while ------------------------------------------------
       PROGRESS_AFTER into a run, the bar shows a bar that moves, what Python
       is doing, the time gone and Stop. What it is doing comes from the
       'smui:progress' lines of this report's own calls (Fit All: the
       distribution, and how many of them); without them the bar only moves
       and says whether Python is on this report or still on another's. Stop
       restarts the engine, the only way to interrupt a call into Python, so
       it stops whatever else Python runs too (another report, a notebook
       cell); the reports say they were stopped. A platform that shows its
       own progress in the bar (mixed models, with their Stop) marks it
       data-progress, and this one steps aside. */
    _progressBegin(seq) {
      if (this._prog) this._prog.end();
      const st = { seq, t0: performance.now(), last: null, stopped: false, shown: false, timers: [], off: null };
      this._prog = st;
      RUNNING.add(this);
      const box = this.progressEl;
      const bar = el('progress', { class: 'sm-progress-bar', 'aria-label': 'Progress of the analysis' });
      const text = el('span', { class: 'sm-progress-text', role: 'status' });
      const time = el('span', { class: 'sm-progress-time', 'aria-hidden': 'true' });
      const stop = el('button', { type: 'button', class: 'sm-btn small', text: 'Stop' });
      stop.addEventListener('click', () => {
        if (st.stopped) return;
        st.stopped = true;
        this._stopped = { seq, secs: (performance.now() - st.t0) / 1000 };
        stop.disabled = true;
        say();
        SM.engine.restart();
      });
      const say = () => {
        const own = this.bar.querySelector('[data-progress]');
        box.hidden = !!own;
        if (own) return;
        const secs = (performance.now() - st.t0) / 1000;
        time.textContent = secs >= 1 ? elapsed(secs) : '';
        const p = st.last;
        if (p && p.total > 0) { bar.max = p.total; bar.value = Math.min(p.done, p.total); } else bar.removeAttribute('value');
        let words;
        if (st.stopped) words = 'Stopping: the Python engine restarts…';
        else if (p && p.text) words = p.done < p.total ? `${p.text} (${fmt(p.done + 1)} of ${fmt(p.total)})` : p.text;
        else if (p && p.total > 0) words = `${fmt(p.done)} of ${fmt(p.total)}`;
        else if (SM.engine.state !== 'ready') words = 'Waiting for the Python engine to load…';
        else if (SM.engine.running && SM.engine.running.owner && SM.engine.running.owner !== this) words = 'Waiting for Python: it is on another analysis…';
        else if (SM.engine.loading) words = SM.engine.loading;   // a package the call needs, on its first use (scikit-learn)
        else words = `Python is working on ${this.platform.label}…`;
        if (text.textContent !== words) text.textContent = words;
      };
      st.off = SM.engine.on('progress', (p) => {
        // this report's calls; an unclaimed line when no other report runs
        if (p.owner === this || (p.owner == null && RUNNING.size === 1)) { st.last = p; if (st.shown) say(); }
      });
      st.timers.push(setTimeout(() => {
        st.shown = true;
        box.replaceChildren(bar, text, time, stop, typeof KvotInfo !== 'undefined' ? KvotInfo.slot('report:progress') : null);
        if (typeof KvotInfo !== 'undefined') KvotInfo.mount(box);
        say();
        st.timers.push(setInterval(say, 1000));
      }, PROGRESS_AFTER));
      // once: at the run's end, or when a newer run of the report takes over
      st.end = () => {
        if (st.ended) return;
        st.ended = true;
        for (const t of st.timers) { clearTimeout(t); clearInterval(t); }
        if (st.off) st.off();
        if (this._prog === st) { this._prog = null; RUNNING.delete(this); box.hidden = true; box.replaceChildren(); }
      };
      return st;
    }

    redoMenu() {
      return [
        { label: 'Redo Analysis', action: () => this.run() },
        this.platform.launch ? { label: 'Relaunch Analysis…', action: () => this.relaunch() } : null,
        { label: 'Automatic Recalc', checked: !!this.spec.autoRecalc, action: () => { this.spec.autoRecalc = !this.spec.autoRecalc; if (this.spec.autoRecalc && this.stale) this.run(); } },
        { separator: true },
        { label: 'Duplicate Report', title: 'The same analysis in a report of its own, to change beside this one', action: () => this.app.duplicateReport(this) },
        { label: 'Rename Report…', action: () => this.rename() },
        { label: 'Close Report', action: () => this.app.closeReport(this) },
      ];
    }

    saveMenu() {
      return [
        { label: 'Save Python Script (.py)', action: () => SM.util.download(`${slug(this.title)}.py`, this.pythonScript(), 'text/x-python') },
        { label: 'Copy Python Script', action: () => copyText(this.pythonScript()) },
        { label: 'Open Script in Notebook', action: () => SM.notebook.fromReport(this), disabled: !SM.notebook, title: 'The report\'s Python as the cells of a new notebook, to run and change' },
        // JMP's Save Script > To Data Table: the report as a script of its table (smui-scripts.js)
        { label: 'Save Script to Data Table…', action: () => SM.scripts.saveFromReport(this), disabled: !SM.scripts || !this.table, title: 'The report kept with its data table, in the Table panel\'s scripts: a click there runs it again' },
        { label: 'Save Report as HTML', action: () => this.exportHtml() },
        { label: 'Save Report as Word', action: () => this.exportDocx(), disabled: !SM.docx },
        { label: 'Save Report\'s Tables as Excel', action: () => this.exportXlsx(), title: 'The open parts of the report on one sheet: the tables under their headings, each number with all its digits, and the notes' },
        { label: 'Print…', action: () => this.printReport() },
      ];
    }

    // The code blocks of the results (an error's traceback is not one).
    codeBlocks() { return [...this.body.querySelectorAll('details.sm-code')].filter((d) => !d.closest('.sm-ob-error')); }
    // Shown when every block is open; with none, as the report is set.
    codeShown() { const b = this.codeBlocks(); return b.length ? b.every((d) => d.open) : !!this.spec.options.showCode; }
    _codeState() { if (this.codeBtn) this.codeBtn.setAttribute('aria-pressed', String(this.codeShown())); }

    /* Every code block open or closed, and the report set to show (or not)
       the code of the results still to come. */
    setCode(open) {
      this.spec.options.showCode = open;
      const blocks = this.codeBlocks();
      for (const d of blocks) d.open = open;
      this._codeState();
      return blocks;
    }

    /* The Python code button and the red triangle's Show Python Code. They
       go by what is open, not by the setting, so a click never does nothing
       after a block was closed by its own heading. The code shows where it
       can be seen: when all of it is in closed outlines the first one's
       open, when none is in view the report scrolls to the nearest, and a
       report with no code says so. */
    toggleCode() {
      const blocks = this.setCode(!this.codeShown());
      if (!this.spec.options.showCode) return;
      if (!blocks.length) {
        SM.ui.toast(this.pyCode && this.pyCode.length
          ? 'This report shows none of its Python code: Save ▾ > Save Python Script (.py) has it.'
          : 'This report ran no Python, so it has no code to show. Results computed in Python, such as a fit or a test, show their code under them.', { ms: 6000 });
        return;
      }
      let seen = blocks.filter((d) => d.getClientRects().length);
      if (!seen.length) {
        for (let ob = blocks[0].closest('.sm-ob.is-closed'); ob; ob = ob.parentElement && ob.parentElement.closest('.sm-ob.is-closed')) if (ob._outline) ob._outline.setOpen(true);
        seen = blocks.filter((d) => d.getClientRects().length);
      }
      if (!seen.length) return;
      const box = this.body.getBoundingClientRect();
      // how far a block is out of the report's view (0: enough of it is in it)
      const off = (d) => {
        const r = d.getBoundingClientRect();
        if (Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top) >= Math.min(r.height, 60)) return 0;
        return r.top < box.top ? r.top - box.top - 12 : Math.min(r.top - box.top - 12, r.bottom - box.bottom + 12);
      };
      if (seen.every((d) => off(d) !== 0)) {
        const dy = seen.map(off).reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
        this.body.scrollBy({ top: dy, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
      for (const d of seen) {
        d.classList.remove('is-new');
        void d.offsetWidth;          // the flash starts again on a second click
        d.classList.add('is-new');
        d.addEventListener('animationend', () => d.classList.remove('is-new'), { once: true });
      }
    }

    /* The report's name: on its tab, at its head, and of the files saved from it. */
    async rename() {
      const v = await SM.ui.form({ title: 'Rename Report', fields: [{ key: 'name', label: 'Name', value: this.title, help: 'On the report\'s tab, at its head, and the name of the files saved from it. Empty: named after its analysis again.' }] });
      if (!v) return;
      const name = v.name.trim(), o = this.spec.options;
      if (name === this.title) return;
      if (name) o.reportName = name; else delete o.reportName;
      this.app.retitle(this);
      await this.run('theme');        // (the same results, drawn under the new name)
    }

    relaunch() {
      SM.launch.open({ platform: this.platform, table: this.table, spec: this.spec, onOK: (spec) => { this.spec = { ...this.spec, ...deepCopy(spec), options: { ...this.spec.options, ...(spec.options || {}) } }; this.cache.clear(); this.app.retitle(this); this.run(); } });
    }

    _rowstate(e) {
      for (const p of this.plots) p.refreshStates(e && e.kind);
      if (e && e.kind === 'excluded' || e && e.kind === 'all') this._data();
    }

    _data(e) {
      // A new column (Save Residuals, a formula) changes no analysis already made.
      if (e && e.added) return;
      if (this.spec.filter) this._renderFilter();
      // Rows sorted or deleted under a run: it would find others where it has still to read. It begins again.
      const again = this._prog && this.table.placesSince(this.rowIds);
      if (this.spec.autoRecalc || again) { clearTimeout(this._auto); this._auto = setTimeout(() => this.run(), 250); }
      else { this.stale = true; this.staleEl.hidden = false; }
    }

    /* ---- the Local Data Filter -------------------------------------------
       spec.filter: null (off) or a list of { col, levels: [...] } for
       categorical columns and { col, lo, hi } for continuous ones. The rows
       that do not match are left out of this report only. */
    toggleFilter(on) {
      const want = on != null ? on : !this.spec.filter;
      this.spec.filter = want ? (this.spec.filter || []) : null;
      this._renderFilter();
      this.run();
    }

    filterRows(rows) { return filterRows(this.table, this.spec.filter, rows); }

    /* ---- the Column Switcher ------------------------------------------------
       spec.switcher = { role, index, list: [column ids] }: one column of a
       role is swapped for another from the list, and the report redrawn. */
    async columnSwitcher() {
      const t = this.table;
      if (!t) return;
      if (this.spec.switcher) { this.spec.switcher = null; this._renderSwitcher(); return; }
      const cast = [];
      for (const [role, ids] of Object.entries(this.spec.roles || {})) (ids || []).forEach((id, i) => { const c = t.col(id); if (c) cast.push([`${role}:${i}`, `${c.name} (${role})`]); });
      if (!cast.length) { SM.ui.toast('This report has no columns to switch'); return; }
      const v = await SM.ui.form({
        title: 'Column Switcher', info: 'report:switcher',
        fields: [
          { key: 'which', label: 'Switch the column', type: 'select', value: cast[0][0], choices: cast, help: 'The column of the analysis, with its role, that the switcher replaces. Each column in the switcher\'s list then takes its place in that role, with every other setting of the report kept.' },
          { key: 'types', label: 'Offer columns of the same modeling type only', type: 'check', value: true, helpLabel: 'Same modeling type only', help: 'On: the list offers the columns of the same modeling type (any nominal or ordinal column for a categorical one), which the analysis can take. Off: every column of the table.' },
        ],
      });
      if (!v) return;
      const [role, idx] = v.which.split(':');
      const cur = t.col(this.spec.roles[role][+idx]);
      const list = t.columns.filter((c) => !v.types || c.modelingType === cur.modelingType || (cur.isCategorical && c.isCategorical)).map((c) => c.id);
      this.spec.switcher = { role, index: +idx, list };
      this._renderSwitcher();
    }

    _renderSwitcher() {
      const sw = this.spec.switcher;
      const host = this.switchHost;
      host.hidden = !sw;
      host.replaceChildren();
      if (!sw || !this.table) return;
      const t = this.table;
      const cur = (this.spec.roles[sw.role] || [])[sw.index];
      const close = el('button', { type: 'button', class: 'sm-dialog-x', 'aria-label': 'Close the column switcher', text: '×' });
      close.addEventListener('click', () => { this.spec.switcher = null; this._renderSwitcher(); if (this.app && this.app.focusFront) this.app.focusFront(); });
      const list = el('div', { class: 'sm-switch-list' });
      let now = null;
      for (const id of sw.list) {
        const c = t.col(id);
        if (!c) continue;
        const b = el('button', { type: 'button', class: `sm-filter-level${id === cur ? ' is-on' : ''}`, 'aria-pressed': String(id === cur) }, SM.util.typeIcon(c.modelingType), el('span', { text: c.name }));
        b.addEventListener('click', () => {
          this.spec.roles[sw.role][sw.index] = id;
          if (this.spec.roleNames && this.spec.roleNames[sw.role]) this.spec.roleNames[sw.role][sw.index] = c.name;
          for (const x of list.children) { x.classList.toggle('is-on', x === b); x.setAttribute('aria-pressed', String(x === b)); }        // (in its place: the keyboard stays on it)
          this.app.retitle(this);
          this.run();
        });
        if (id === cur) now = b;
        list.append(b);
      }
      oneStop(list, now);
      host.append(el('div', { class: 'sm-filter-head' }, el('strong', { text: 'Column Switcher' }), typeof KvotInfo !== 'undefined' ? KvotInfo.slot('report:switcher') : null, el('span', { class: 'sm-spacer' }), close), list);
      if (typeof KvotInfo !== 'undefined') KvotInfo.mount(host);
    }

    _renderFilter() {
      const f = this.spec.filter;
      this.filterHost.hidden = !f;
      this.body.classList.toggle('has-filter', !!f);
      if (!f || !this.table) { renderFilter(this.filterHost); return; }
      renderFilter(this.filterHost, this.table, f, {
        title: 'Local Data Filter', info: 'report:filter',
        onClose: () => this.toggleFilter(false),
        onChange: () => this._refilter(),
      });
    }

    /* The rows of each By group: the included rows, split by the By columns,
       numbered as they stand now (rowIds). */
    groups() {
      const t = this.table;
      if (!t) return [{ label: null, rows: [], where: [] }];
      const rowIds = t.rowIds;
      const rows = this.filterRows(t.includedRows());
      const byIds = (this.spec.roles && this.spec.roles.by) || [];
      const by = byIds.map((id) => t.col(id)).filter(Boolean);
      if (!by.length) return [{ label: null, rows, where: [], rowIds }];
      const levelMaps = by.map((c) => { const lv = t.levels(c); return new Map(lv.map((v, i) => [v, i])); });
      const groups = new Map();
      for (const r of rows) {
        const key = [];
        let skip = false;
        for (let k = 0; k < by.length; k++) {
          const v = by[k].values[r];
          if (SM.table.isMissing(v)) { skip = true; break; }
          key.push(levelMaps[k].get(v));
        }
        if (skip) continue;
        const s = key.join('\u0001');
        if (!groups.has(s)) groups.set(s, { key, rows: [] });
        groups.get(s).rows.push(r);
      }
      const list = [...groups.values()].sort((a, b) => { for (let k = 0; k < a.key.length; k++) if (a.key[k] !== b.key[k]) return a.key[k] - b.key[k]; return 0; });
      return list.map((g) => {
        const where = by.map((c, k) => ({ column: c.name, value: t.levels(c)[g.key[k]] }));
        return { label: where.map((w) => `${w.column}=${SM.grid.cellText(t.col(w.column), w.value)}`).join(', '), rows: g.rows, where, rowIds };
      });
    }

    /* reason: 'redo' (the default), 'theme' (the theme changed: the same
       results drawn again), or what a caller passes. A platform that changes
       the table while rendering (Color Clusters) can skip it on 'theme'. */
    async run(reason = 'redo') {
      const seq = ++this.seq;
      this._noteChange(reason);
      const prog = this._progressBegin(seq);
      try { await this._run(seq, reason); } finally {
        prog.end();
        // what the run itself wrote in the spec (a platform's own bookkeeping) is no change of the reader's
        if (seq === this.seq) this._specSeen = specKey(this.spec);
      }
    }

    /* ---- undo of a report's changes ---------------------------------------------
       A run that starts from another spec than the last run's follows a change
       of the report: a red-triangle option, Remove, Axis Settings, a filter, a
       relaunch. Edit > Undo can put the spec back (app.recordReport), named by
       the menu item that was chosen since the last run, if one was. A run for
       the theme, or one an undo starts, records nothing. specKey leaves out
       what is no analysis (UNDO_SKIP). */
    _noteChange(reason) {
      const now = specKey(this.spec);
      const before = this._specSeen, since = this._specSeenAt || 0;
      this._specSeen = now;
      this._specSeenAt = performance.now();
      if (before == null || before === now || reason === 'undo' || reason === 'theme' || !this.app || !this.app.recordReport) return;
      const p = SM.ui.picked && SM.ui.picked();
      this.app.recordReport(this, p && p.at > since ? p.path[p.path.length - 1] : `Change in ${this.title}`, before);
    }

    /* A spec from Edit > Undo or Redo (specKey's text) put back and run; what
       undo leaves alone (a graph's size, the code shown) stays as it is. */
    restoreSpec(key) {
      const spec = JSON.parse(key);
      spec.options = spec.options || {};
      for (const k of UNDO_SKIP) if (this.spec.options && k in this.spec.options) spec.options[k] = this.spec.options[k];
      this.spec = spec;
      this._renderFilter();
      this._renderSwitcher();
      if (this.app && this.app.retitle) this.app.retitle(this);
      return this.run('undo');
    }

    get undoKey() { return specKey(this.spec); }

    async _run(seq, reason) {
      this.reason = reason;
      this.rowIds = this.table ? this.table.rowIds : null;
      this.stale = false;
      this.staleEl.hidden = true;
      const fresh = el('div', { class: 'sm-reportcontent' });
      const oldPlots = this.plots;
      this.plots = [];
      this.pyCode = [];
      this.body.classList.add('is-running');
      const first = !this.content.firstChild;
      if (first) { this.content.append(fresh); this.content.append(el('p', { class: 'sm-ob-note sm-waiting', text: SM.engine.state === 'ready' ? 'Running…' : 'Waiting for the Python engine to load…' })); }
      let groups;
      try { groups = this.groups(); } catch (e) { groups = []; fresh.append(error(e)); }
      if (!groups.length) fresh.append(warn('No rows to analyse: every row is excluded, or every By value is missing.'));
      let used = 0;
      // What this run draws. A newer run (a Redo, a theme change, an option)
      // may start while this one waits on Python: from then on this run adds
      // nothing to the report's graphs and code, and at its end it purges
      // only its own graphs, not the newer run's.
      const made = [];
      for (const g of groups) {
        used += g.rows.length;
        const title = g.label ? `${this.title} ${g.label}` : this.title;
        const path = g.label || '';
        const ctx = new Ctx(this, g, fresh, path);
        ctx.seq = seq;
        ctx.made = made;
        const top = ctx.outline(title, { level: 0, menu: () => ctx.topMenu() });
        ctx.container = top.body;
        ctx.top = top;
        // after a Stop the rest of the run (the other By groups) is not analysed
        if (this._stopped && this._stopped.seq === seq) { top.body.append(warn('Not analysed: Stop restarted the Python engine. Redo runs the analysis again.')); continue; }
        try {
          const missing = ctx.missingColumns();
          if (missing.length) throw new Error(`the column${missing.length > 1 ? 's' : ''} ${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} no longer in the table; relaunch the analysis`);
          await this.platform.render(ctx);
        } catch (e) {
          // Stop (this report's or another's) restarted the engine under the run
          if (e && e.message === 'stopped') {
            const s = this._stopped && this._stopped.seq === seq ? this._stopped : null;
            top.body.append(warn(s ? `Stopped after ${elapsed(s.secs)}: Stop restarted the Python engine before the analysis was finished. Redo runs it again.`
              : 'Stopped: the Python engine was restarted (by Stop, here, in another report or in a notebook) before this analysis was finished. Redo runs it again.'));
          } else {
            console.error(e);
            top.body.append(error(e));
          }
        }
        if (ctx.warnings.length) {
          const w = ctx.outline('Messages from statsmodels', { closed: false, level: 1 });
          w.add(...ctx.warnings.map((m) => warn(m)));
        }
        if (seq !== this.seq) { for (const p of made) p.purge(); this.plots = this.plots.filter((p) => !made.includes(p)); return; }
      }
      while (this._held) await this._held;        // (a file is being made of what is shown)
      if (seq !== this.seq) { for (const p of made) p.purge(); this.plots = this.plots.filter((p) => !made.includes(p)); return; }
      // The view stays where it is now, not where it was when the run began: a
      // report is read, and scrolled, while the rest of it is worked out. (Set
      // only where it has moved: that would end a scroll under way.)
      const at = this.body.scrollTop;
      this.content.querySelector('.sm-waiting')?.remove();
      if (!first) this.content.replaceChildren(fresh);
      if (this.spec.filter) this._renderFilter();
      for (const p of oldPlots) p.purge();
      this.body.classList.remove('is-running');
      if (!first && this.body.scrollTop !== at) this.body.scrollTop = at;
      if (this.spec.options.showCode) this.setCode(true); else this._codeState();
      this.partsBtn.hidden = this.content.querySelectorAll('.sm-ob').length < 2;
      if (this.table) {
        const c = this.table.counts();
        const filtered = this.spec.filter && this.spec.filter.length ? ', filtered' : '';
        this.noteEl.textContent = `${this.table.name}: ${used} of ${c.all} rows${c.excluded ? `, ${c.excluded} excluded` : ''}${filtered}${groups.length > 1 ? `, ${groups.length} groups` : ''}`;
      } else this.noteEl.textContent = '';
      if (typeof KvotInfo !== 'undefined') KvotInfo.mount(this.body);
      if (SM.axis) SM.axis.settle(this);
      requestAnimationFrame(() => kickPlots(this.body));
      this.emit('done', this);
    }

    pythonScript() {
      const parts = [`# ${SM.util.oneLine(this.title)}`, this.table ? `# Made by the User Interface for statsmodels (kvotab.se/smui.html) from the table "${SM.util.oneLine(this.table.name)}" (export it with File > Export > CSV).` : '# Made by the User Interface for statsmodels (kvotab.se/smui.html).', ''];
      const seen = new Set();
      for (const c of this.pyCode) if (!seen.has(c)) { seen.add(c); parts.push(c, ''); }
      if (!this.pyCode.length) parts.push('# (this report ran no Python)');
      return parts.join('\n');
    }

    /* A graph as an image for a document: drawn in the light theme (paper is
       white), at its size on the page. `background` paints the paper (a
       picture for the clipboard or a file of its own, which may land on any
       colour); without it the paper is see-through, as on the page. A picture
       has none of the page's fonts: its texts are measured in one that every
       computer has, and drawn in it. */
    async plotImage(p, format = 'svg', scale = 1, { background = null } = {}) {
      if (!p.drawn) { const closed = p.box.closest('.sm-ob.is-closed'); if (!closed) await p.draw(); }
      if (!p.drawn) return null;
      const gd = p.box;
      let traces = gd.data.map((t) => ({ ...t })), layout = JSON.parse(JSON.stringify(gd.layout || {}));
      layout.font = { ...(layout.font || {}), family: 'Arial, Helvetica, sans-serif' };
      if (SM.util.themeColors().dark) {
        layout.font.color = PAPER.text;
        for (const k of Object.keys(layout)) if (/^[xy]axis\d*$/.test(k)) Object.assign(layout[k], { gridcolor: PAPER.grid, zerolinecolor: PAPER.grid, linecolor: PAPER.muted, tickcolor: PAPER.muted });
        if (layout.legend) layout.legend = { ...layout.legend, font: { ...(layout.legend.font || {}), color: PAPER.text } };
        // whatever else is drawn in a colour of the dark theme takes the light
        // theme's: the points' blue, a box plot's lines (the text's colour),
        // the edges of bars (the ground's), a note's text, a colour map
        const paper = onPaper();
        layout = paper(layout);
        traces = traces.map(paper);
        // Axis Settings' reference lines and their labels in the light theme's colours (smui-axis.js)
        if (SM.axis && SM.axis.paperLayout) SM.axis.paperLayout(layout);
      }
      if (background) layout.paper_bgcolor = background;
      try {
        const data = await Plotly.toImage({ data: traces, layout }, { format, width: p.width, height: p.height, scale });
        return { data, w: p.width, h: p.height, alt: p.opts.title || 'graph' };
      } catch (e) { return null; }
    }

    /* A file is made of the report as it is when it is asked for. The graphs
       become pictures one after another, which takes its time: until all of
       them have, a run that is done meanwhile waits with its results (two
       minutes at most), and a report that is closed keeps its graphs. */
    _whole(work) {
      const file = work();
      const done = Promise.all([this._held, file.catch(() => {})]), late = new Promise((res) => { setTimeout(res, 120000); });
      const held = Promise.race([done, late]).then(() => { if (this._held === held) this._held = null; });
      this._held = held;
      return file;
    }

    /* The report as a document (Save Report as HTML, Print): the open parts,
       the graphs as images, without the page's buttons and inputs. */
    documentHtml() { return this._whole(() => this._documentHtml()); }

    async _documentHtml() {
      const clone = this.content.cloneNode(true);
      // diagrams drawn as SVG (a tree, a network) with their paint written in:
      // the document has none of the page's style sheets
      const own = (root) => [...root.querySelectorAll('svg')].filter((s) => !s.closest('.sm-plot') && !s.ownerSVGElement);
      const liveSvg = own(this.content), copySvg = own(clone);
      liveSvg.forEach((s, i) => { if (copySvg[i]) copySvg[i].replaceWith(paintedSvg(s)); });
      const live = [...this.content.querySelectorAll('.sm-plot')];
      const copies = [...clone.querySelectorAll('.sm-plot')];
      for (let i = 0; i < live.length; i++) {
        const p = live[i]._plot;
        const img = p ? await this.plotImage(p, 'svg') : null;
        copies[i].replaceChildren(img ? el('img', { src: img.data, alt: img.alt, width: img.w, height: img.h }) : el('em', { text: '(graph not drawn)' }));
      }
      // (a code block's buttons go with their bar, and the room its summary kept for them)
      clone.querySelectorAll('button, .kvot-info-slot, .kvot-summary-tools, .kvot-summary-room, [data-noexport], input, select, textarea').forEach((b) => b.remove());
      // The Python goes along when the report shows it (the Python code button) or its block is open; a traceback always.
      if (!this.spec.options.showCode) clone.querySelectorAll('details.sm-code').forEach((d) => { if (!d.closest('.sm-ob-error') && !d.open) d.remove(); });
      clone.querySelectorAll('details').forEach((d) => d.setAttribute('open', ''));
      const css = `body{font-family:"IBM Plex Sans",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;font-size:12.5px;color:#161b22;background:#fff;margin:20px}h2,h3,h4{font-size:13px;margin:10px 0 4px}.sm-ob-body{padding-left:18px}.sm-ob.is-closed>.sm-ob-body{display:none}table{border-collapse:collapse;margin:2px 0 8px}th,td{padding:2px 9px;border-bottom:1px solid #dbe0e6;text-align:right;white-space:nowrap}th{background:#f2f4f6}.sm-l{text-align:left}.p-sig{color:#c8322b;font-weight:600}caption{text-align:left;font-weight:600;color:#454e59;padding-bottom:3px}.sm-ob-row{display:flex;flex-wrap:wrap;gap:16px 22px}td.sm-rt-barcell{vertical-align:middle}.sm-rt-bartrack{display:block;width:100px;height:10px}.sm-rt-bar{display:block;height:100%;min-width:1px;background:#8fa9c2;border-radius:0 4px 4px 0;-webkit-print-color-adjust:exact;print-color-adjust:exact}pre{background:#f2f4f6;padding:8px;border:1px solid #dbe0e6;font-family:"IBM Plex Mono",ui-monospace,Menlo,Consolas,monospace;font-size:11.5px;overflow-x:auto;white-space:pre-wrap}.sm-ob-note{color:#454e59;font-size:11.5px}.sm-ob-warn{border-left:3px solid #f3b87b;padding:4px 8px;background:#fdf4e9}.sm-ob-error{border-left:3px solid #c0392b;padding:4px 8px}img,.sm-plot,.sm-ob-row>*{max-width:100%}img{height:auto}.sm-plot{height:auto!important}.sm-plot>img{display:block}`
        + '@page{margin:15mm}@media print{body{margin:0}table,img,.sm-plot,caption{break-inside:avoid}h2,h3,h4{break-after:avoid}summary{list-style:none}}';
      return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(this.title)}</title><style>${css}</style></head><body><h1 style="font-size:16px">${escapeHtml(this.title)}</h1><p style="color:#5d6773">${this.table ? `Table: ${escapeHtml(this.table.name)}. ` : ''} Made with the User Interface for statsmodels (kvotab.se/smui.html), statsmodels${SM.engine.versions ? ` ${escapeHtml(SM.engine.versions.statsmodels)}` : ''}, ${new Date().toISOString().slice(0, 10)}.</p>${clone.innerHTML}</body></html>`;
    }

    async exportHtml() {
      SM.util.download(`${slug(this.title)}.html`, await this.documentHtml(), 'text/html');
    }

    /* Print: the document above in a hidden frame, printed from there, so the
       paper has the report and not the page around it. */
    async printReport() {
      const html = await this.documentHtml();
      const frame = el('iframe', { class: 'sm-print-frame', title: `Print ${this.title}`, 'aria-hidden': 'true', tabindex: '-1' });
      document.body.append(frame);
      await new Promise((res) => { frame.addEventListener('load', res, { once: true }); frame.srcdoc = html; });
      const doc = frame.contentDocument;
      await Promise.all([...doc.images].map((im) => (im.complete ? null : new Promise((r) => { im.onload = r; im.onerror = r; }))));
      this._printFrame = frame;
      const done = () => { frame.remove(); if (this._printFrame === frame) this._printFrame = null; };
      frame.contentWindow.addEventListener('afterprint', () => setTimeout(done, 0), { once: true });
      setTimeout(done, 10 * 60 * 1000);
      frame.contentWindow.focus();
      frame.contentWindow.print();
      return frame;
    }

    /* Save Report as Word: smui-docx.js, with the graphs as PNG pictures. */
    async exportDocx() {
      const blob = await this._whole(() => SM.docx.report(this, { plotImage: (p) => this.plotImage(p, 'png', 2) }));
      SM.util.download(`${slug(this.title)}.docx`, blob, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      return blob;
    }

    /* Save Report's Tables as Excel: smui-xlsx.js. */
    async exportXlsx() {
      try {
        const blob = await SM.xlsx.report(this);
        SM.util.download(`${slug(this.title)}.xlsx`, blob);
        return blob;
      } catch (e) { SM.ui.toast(e.message, { error: true }); return null; }
    }

    retheme() { for (const p of this.plots) p.retheme(); }

    fitPlots() {
      if (matchMedia('print').matches) return;      // (what is too wide for the paper is scaled: fitForPrint)
      for (const p of this.plots) {
        if (!p.drawn || !p.box.isConnected || p.opts.fit === false) continue;
        const room = p.box.parentElement ? roomOfPlot(p) : p.ownWidth;
        if (!room) continue;
        // (where the platform keeps the size, the graph gets wider than it was drawn too: drawn anew, but not for a scroll bar's width)
        if (p.opts.sizer && p.opts.sizer.width() > p.ownWidth + 24) { p.opts.sizer.redraw(); continue; }
        const w = Math.max(240, Math.min(p.ownWidth, room));
        if (Math.abs(w - p.width) < 4) continue;
        p.width = w;
        p.box.style.width = `${w}px`;
        try { Plotly.relayout(p.box, { width: w }); } catch (e) { /* a graph being replaced */ }
      }
    }

    close() {
      this.seq++;
      clearTimeout(this._auto);
      if (this._ro) this._ro.disconnect();
      for (const f of this._unsub) f();
      const plots = this.plots, away = () => { for (const p of plots) p.purge(); };
      if (this._held) this._held.then(away); else away();
      this.plots = [];
      this.el.remove();
    }

    toJSON() {
      // idNames: every column's name by id, so that a project opened again
      // (where the columns get new ids) finds every column the report refers
      // to — in its roles, options, filters and closed outlines.
      const idNames = this.table ? Object.fromEntries(this.table.columns.map((c) => [c.id, c.name])) : {};
      return { platform: this.platform.id, table: this.table ? this.table.id : null, idNames, spec: { ...this.spec, closed: Object.fromEntries(this.closed) } };
    }
  }

  // A graph's colours on paper (and in a document) are the light theme's.
  const PAPER = { text: '#161b22', muted: '#5d6773', grid: '#dbe0e6' };

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  const slug = (s) => String(s).replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'report';

  /* ---- what a platform's render(ctx) gets --------------------------------------------------------- */
  class Ctx {
    constructor(report, group, container, path) {
      this.report = report;
      this.table = report.table;
      this.spec = report.spec;
      this.rows = group.rows;
      this.rowIds = group.rowIds || (report.table ? report.table.rowIds : null);     // (which rows those numbers are: see the head of the file)
      this.byLabel = group.label;
      this.reason = report.reason || 'redo';
      this.where = group.where;
      this.container = container;
      this.path = path;
      this.warnings = [];
      this.top = null;
    }

    get alpha() { return Number(this.opt('alpha', 0.05)) || 0.05; }

    col(id) { return this.table ? this.table.col(id) : null; }

    /* The columns cast into a role, as Column objects. */
    roles(key) { return this.table ? ((this.spec.roles && this.spec.roles[key]) || []).map((id) => this.table.col(id)).filter(Boolean) : []; }
    role(key) { return this.roles(key)[0] || null; }
    names(key) { return this.roles(key).map((c) => c.name); }
    name(key) { const c = this.role(key); return c ? c.name : null; }

    missingColumns() {
      const out = [];
      if (!this.table) return out;
      for (const [k, ids] of Object.entries(this.spec.roles || {})) for (const id of ids || []) if (!this.table.col(id)) out.push(`${id} (${k})`);
      return out;
    }

    /* The table by the report's numbers ("Rows by number" at the head of the
       file). at(r): where row r is now, -1 when it has been deleted;
       placed(rows): where these are, without the deleted; numbered(rows): the
       way back, rows of the table now as the report numbers them; values(c):
       column c now, a deleted row's value missing. A row added since the run
       has a number after the others'. */
    at(r) { const to = this.table.placesSince(this.rowIds); return to ? to[r] : r; }
    placed(rows) { return this.table.placed(this.rowIds, rows); }
    numbered(rows) {
      const to = this.table.placesSince(this.rowIds);
      if (!to) return rows;
      const back = new Int32Array(this.table.nrows);
      to.forEach((at, r) => { if (at >= 0) back[at] = r; });
      return rows.map((r) => back[r]);
    }
    values(c) {
      const to = this.table.placesSince(this.rowIds);
      return to ? Array.from(to, (at) => (at >= 0 ? c.values[at] : c.isNumeric ? NaN : null)) : c.values;
    }
    get states() { return this.table.statesAsNumbered(this.rowIds); }
    select(rows, mode) { this.table.select(this.placed(rows), mode); }
    setState(rows, flag, on) { this.table.setState(this.placed(rows), flag, on); }
    setColor(rows, color) { this.table.setColor(this.placed(rows), color); }
    setMarker(rows, marker) { this.table.setMarker(this.placed(rows), marker); }
    // The numbers of now, for a platform that goes on to draw all of it anew from the table (Graph Maker).
    renumber() {
      if (!this.table || !this.table.placesSince(this.rowIds)) return;
      this.rows = this.placed(this.rows).sort((a, b) => a - b);
      this.rowIds = this.table.rowIds;
    }

    /* Options: a scoped value (one column's) wins over the report's. */
    opt(key, dflt, scope) {
      const o = this.spec.options || {};
      if (scope != null && `${scope}|${key}` in o) return o[`${scope}|${key}`];
      if (key in o) return o[key];
      return dflt;
    }

    set(key, value, scope, { rerun = true } = {}) {
      if (this.headless) return;
      const o = this.spec.options;
      if (scope != null) o[`${scope}|${key}`] = value; else {
        o[key] = value;
        for (const k of Object.keys(o)) if (k.endsWith(`|${key}`)) delete o[k];
      }
      if (rerun) this.report.run();
    }

    toggle(key, scope, dflt = false) { this.set(key, !this.opt(key, dflt, scope), scope); }

    /* A menu item that toggles an option. */
    check(label, key, scope, dflt = false, extra = {}) {
      return { label, checked: !!this.opt(key, dflt, scope), action: () => this.toggle(key, scope, dflt), ...extra };
    }

    /* The report's rows as a payload has them. Every row, in order, goes as no
       row list at all: the same to Python, and a long list is slow to send. A
       resample (Bootstrap) may have as many rows as the table and still not
       be every row. */
    get rowsArg() {
      const to = this.table && this.table.placesSince(this.rowIds);
      return !this.resampled && this.table && this.rows.length === (to ? to.length : this.table.nrows) ? null : this.rows;
    }

    async call(fn, payload = {}) {
      const body = { rows: this.rowsArg, ...payload };
      const { rows, ...rest } = body;
      const moved = this.table && this.table.placesSince(this.rowIds);
      const key = `${fn}\u0001${this.table ? (this.table.dataVersion ?? this.table.version) : 0}${moved ? ` ${hashRows(this.rowIds)}` : ''}\u0001${hashRows(rows)}\u0001${JSON.stringify(rest)}`;
      let r = this.headless ? null : this.report.cache.get(key);
      if (!r) {
        // the report owns the call: its progress lines go to its bar
        r = SM.engine.call(fn, this.table ? body : rest, this.table, { owner: this.report, rowIds: this.rowIds });
        if (!this.headless) {
          this.report.cache.set(key, r);
          r.catch(() => this.report.cache.delete(key));
          if (this.report.cache.size > 400) this.report.cache.delete(this.report.cache.keys().next().value);
        }
      }
      const out = await r;
      if (out && Array.isArray(out.warnings)) for (const w of out.warnings) if (!this.warnings.includes(w)) this.warnings.push(w);
      if (out && out.code && !this.headless && this.current) this.report.pyCode.push(unbroken(out.code, this.table));
      return out;
    }

    // false once a newer run of the report has started (a headless Ctx has no run: always true)
    get current() { return this.seq == null || this.seq === this.report.seq; }

    outline(title, opts = {}) {
      const parent = opts.parent ? (opts.parent.body || opts.parent) : this.container;
      const level = opts.level != null ? opts.level : (opts.parent && opts.parent.el ? levelOf(opts.parent) + 1 : 1);
      const pathKey = `${this.path}\u0001${opts.key || title}`;
      const remembered = this.report.closed.get(pathKey);
      const o = new Outline(title, {
        level, menu: opts.menu || null, info: opts.info || null,
        closed: remembered != null ? remembered : !!opts.closed,
        onToggle: (open) => this.report.closed.set(pathKey, !open),
      });
      parent.append(o.el);
      return o;
    }

    row(...nodes) { return el('div', { class: 'sm-ob-row' }, ...nodes); }

    plot(traces, layout, opts = {}) {
      // A headless run (Bootstrap reruns a report on resamples) draws nothing.
      if (this.headless) return el('div', { class: 'sm-plot' });
      const p = new Plot(this.report, traces, layout, opts.table ? opts : { rowIds: this.rowIds, ...opts });
      if (this.made) this.made.push(p);
      if (this.current) this.report.plots.push(p);
      return p.box;
    }

    rt(t, opts = {}) {
      const tbl = rt(t, { alpha: this.alpha, ...opts });
      if (this.byLabel != null) {
        tbl.dataset.group = this.byLabel;
        tbl.dataset.rtKey = opts.key || opts.caption || t.caption || '';
        // Without a caption, the outline the table ends up in names it.
        if (!tbl.dataset.rtKey) requestAnimationFrame(() => { const h = tbl.closest('.sm-ob')?.querySelector(':scope > .sm-ob-head h3, :scope > .sm-ob-head h4'); tbl.dataset.rtKey = h ? h.textContent : ''; });
      }
      return tbl;
    }
    kv(pairs, opts = {}) { return kv(pairs, { alpha: this.alpha, ...opts }); }
    // Code a platform shows that no call returned (worked out in the page)
    // goes into Save Python Script too; the calls' own code is there already.
    code(text) {
      text = unbroken(datedCode(text, this.report.table), this.report.table);
      if (text && !this.headless && this.current) for (const part of String(text).split('\n\n# ----\n')) if (!this.report.pyCode.includes(part)) this.report.pyCode.push(part);
      return code(text, { open: !!this.spec.options.showCode, title: this.report.title, table: this.report.table });
    }
    note(text) { return note(text); }
    warn(text) { return warn(text); }
    error(e) { return error(e); }

    /* A new column in the table from values for some rows (the rest
       missing): Save Residuals, Save Predicteds, Save Principal Components. */
    saveColumn(name, { rows, values }, { inMs = false, ...spec } = {}) {
      if (this.headless) return null;
      const t = this.table;
      // JSON has no infinities: util.clean sends them as 'Infinity' and '-Infinity'.
      const INF = { Infinity: Infinity, '-Infinity': -Infinity, NaN: NaN };
      if (spec.dataType !== 'character' && values.some((v) => typeof v === 'string') && values.every((v) => v == null || typeof v === 'number' || v in INF)) values = values.map((v) => (typeof v === 'string' ? INF[v] : v));
      const numeric = spec.dataType !== 'character' && values.every((v) => v == null || typeof v === 'number');
      const full = new Array(t.nrows).fill(numeric ? NaN : null);
      const to = t.placesSince(this.rowIds);        // (where the rows are now; one deleted since gets nothing)
      rows.forEach((r, k) => { const at = to ? to[r] : r; if (at >= 0) full[at] = values[k] == null ? (numeric ? NaN : null) : values[k]; });
      const as = numeric && !('format' in spec) ? savedFormat(t, name, full) : {};
      const c = t.addColumn({ name, dataType: numeric ? 'numeric' : 'character', values: full, ...(as.format ? { format: as.format } : {}), ...spec, notes: notesOf(spec.notes || `saved from ${this.report.title}`, inMs || as.inMs) });
      SM.ui.toast(`Saved the column ${c.name} to ${t.name}`);
      return c;
    }

    /* A live formula column in the table (Save Prediction Formula and the
       like): expr is in the page's formula language (smui-formula.js), so
       the column is worked out again for rows added or edited later and goes
       with the table to a file. spec as saveColumn's (modelingType,
       valueOrder, notes, format). A formula that does not compile throws,
       and nothing is added. */
    saveFormula(name, expr, { inMs = false, ...spec } = {}) {
      if (this.headless) return null;
      const t = this.table;
      const { modelingType, valueOrder, ...rest } = spec;
      const c = t.addColumn({ name, dataType: 'numeric', values: [], notes: spec.notes || `saved from ${this.report.title}`, ...rest });
      try {
        SM.formula.apply(t, c, expr);
      } catch (e) {
        t.removeColumn(c.id);
        throw e;
      }
      const as = c.isNumeric && !c.format && !('format' in spec) ? savedFormat(t, name, c.values) : {}, { format } = as;
      if (format) c.format = format;
      c.notes = notesOf(c.notes, c.isNumeric && (inMs || as.inMs));
      if (valueOrder) c.valueOrder = valueOrder;
      if (modelingType && !(modelingType === 'continuous' && !c.isNumeric)) c.modelingType = modelingType;
      if (valueOrder || modelingType || format) t._changed('schema', { info: c.id });
      SM.ui.toast(`Saved the formula column ${c.name} to ${t.name}`);
      return c;
    }

    /* The red triangle of the top outline: the platform's items, then the
       ones every report has. */
    topMenu() {
      const items = this.report.platform.triangle ? (this.report.platform.triangle(this) || []) : [];
      return [
        ...items,
        items.length ? { separator: true } : null,
        { label: 'Set α Level', submenu: () => [0.01, 0.05, 0.1].map((a) => ({ label: String(a), checked: this.alpha === a, action: () => this.set('alpha', a) })).concat([{ label: 'Other…', action: async () => { const v = await SM.ui.form({ title: 'Set α Level', fields: [{ key: 'a', label: 'α (between 0 and 1)', type: 'number', value: this.alpha, help: 'The significance level of this report: its confidence intervals are 100(1 − α)% intervals and p-values below α are marked. The report is computed again with it.' }], validate: (x) => (x.a > 0 && x.a < 1 ? null : 'α must be between 0 and 1') }); if (v) this.set('alpha', v.a); } }]) },
        { label: 'Local Data Filter', checked: !!this.spec.filter, disabled: !this.table, action: () => this.report.toggleFilter() },
        { label: 'Column Switcher', checked: !!this.spec.switcher, disabled: !this.table, action: () => this.report.columnSwitcher() },
        { label: 'Redo', submenu: () => this.report.redoMenu() },
        { label: 'Save Script', submenu: () => this.report.saveMenu() },
        { label: 'Show Python Code', checked: this.report.codeShown(), action: () => this.report.toggleCode() },
        SM.axis ? SM.axis.reportItem(this.report) : null,
      ];
    }
  }

  /* A graph's traces or layout as paper has them (Report.plotImage, in the
     dark theme): a copy in which every colour that is one of the dark
     theme's is the light theme's (the style sheets' tokens by
     lightColors(), the points' blue, the colour map of correlations). Only
     what is under a name ending in "color" is taken for a colour, so that
     no text, and none of the data, is read as one; the data's own arrays
     are not copied. */
  let paperMap = null;
  function rgbOf(v) {
    const s = String(v).trim().toLowerCase();
    let m = /^#([0-9a-f]{3})$/.exec(s);
    if (m) return `rgb(${[...m[1]].map((h) => parseInt(h + h, 16)).join(', ')})`;
    m = /^#([0-9a-f]{6})$/.exec(s);
    if (m) return `rgb(${[0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).join(', ')})`;
    m = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(s);
    return m ? `rgb(${m[1]}, ${m[2]}, ${m[3]})` : null;
  }
  function onPaper() {
    if (!paperMap) { paperMap = lightColors(); paperMap.set(rgbOf(DARK_BASE), LIGHT_BASE); }
    const map = paperMap, memo = new Map();
    const one = (v) => {
      if (typeof v !== 'string') return v;
      let r = memo.get(v);
      if (r === undefined) { const k = rgbOf(v); r = (k && map.get(k)) || v; memo.set(v, r); }
      return r;
    };
    const colour = (v) => (Array.isArray(v) ? v.map(colour) : one(v));
    const plain = (v) => v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
    const darkScale = JSON.stringify(DIVERGING.dark);
    const walk = (o) => {
      const out = {};
      for (const [k, v] of Object.entries(o)) {
        if (/color$/i.test(k)) out[k] = colour(v);
        else if (k === 'colorscale' && Array.isArray(v) && JSON.stringify(v) === darkScale) out[k] = DIVERGING.light.map((s) => s.slice());
        else if (plain(v)) out[k] = walk(v);
        else if (Array.isArray(v) && plain(v[0])) out[k] = v.map((x) => (plain(x) ? walk(x) : x));
        else out[k] = v;      // numbers, texts, the data
      }
      return out;
    };
    return walk;
  }

  /* An inline SVG (a tree, a network, a word cloud) for a document: a copy
     with the computed paint of each shape written in, so that it needs no
     style sheet, and without its buttons. In the dark theme the theme's
     colours become the light theme's, as paper is white. */
  const PAINT = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'fill-opacity', 'stroke-opacity', 'font-size', 'font-family', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline', 'display', 'visibility'];
  function paintedSvg(svg) {
    const copy = svg.cloneNode(true);
    const a = [svg, ...svg.querySelectorAll('*')], b = [copy, ...copy.querySelectorAll('*')];
    const light = SM.util.themeColors().dark ? lightColors() : null;
    for (let i = 0; i < a.length && i < b.length; i++) {
      const cs = getComputedStyle(a[i]);
      b[i].setAttribute('style', PAINT.map((p) => {
        let v = cs.getPropertyValue(p);
        if (light && (p === 'fill' || p === 'stroke') && light.has(v)) v = light.get(v);
        return `${p}:${v}`;
      }).join(';'));
    }
    copy.querySelectorAll('[role="button"]').forEach((e) => e.remove());     // a node's red triangle
    const r = svg.getBoundingClientRect();
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    if (r.width > 0 && r.height > 0) { copy.setAttribute('width', String(Math.round(r.width))); copy.setAttribute('height', String(Math.round(r.height))); }
    return copy;
  }

  /* The dark theme's colours (as computed, rgb()) mapped to the light
     theme's: the tokens of the style sheets' :root rules (the light ones;
     the dark ones sit under [data-theme] and prefers-color-scheme). */
  function lightColors() {
    const lightVars = {};
    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch (e) { continue; }
      for (const r of rules) {
        if (r.selectorText !== ':root' || !r.style) continue;
        for (let i = 0; i < r.style.length; i++) { const k = r.style[i]; if (k.startsWith('--')) lightVars[k] = r.style.getPropertyValue(k).trim(); }
      }
    }
    const probe = document.createElement('span');
    document.body.append(probe);
    const rgb = (v) => { if (!v || /var\(/.test(v)) return null; probe.style.color = ''; probe.style.color = v; return probe.style.color ? getComputedStyle(probe).color : null; };
    const root = getComputedStyle(document.documentElement);
    const map = new Map();
    for (const [k, lv] of Object.entries(lightVars)) {
      const d = rgb(root.getPropertyValue(k).trim()), l = rgb(lv);
      if (d && l && d !== l && !map.has(d)) map.set(d, l);
    }
    probe.remove();
    return map;
  }

  /* FNV-1a over the row numbers: a short cache key for a long row list. */
  function hashRows(rows) {
    if (!Array.isArray(rows) && !ArrayBuffer.isView(rows)) return String(rows);
    let h = 2166136261;
    for (let i = 0; i < rows.length; i++) { h ^= rows[i]; h = Math.imul(h, 16777619); }
    return `${rows.length}:${(h >>> 0).toString(36)}`;
  }

  function levelOf(o) {
    const m = /level-(\d+)/.exec(o.el.className);
    return m ? +m[1] : 1;
  }

  // Redraw the reports in the other theme: axes, and traces that took the
  // theme's colours when they were made. The results come from the cache.
  if (typeof MutationObserver !== 'undefined') {
    const redraw = SM.util.debounce(() => { if (SM.app && SM.app.reports) for (const r of SM.app.reports) r.run('theme'); }, 60);
    // Only a change of theme: setting the theme that is already on redraws nothing.
    new MutationObserver((muts) => { if (muts.some((m) => m.oldValue !== document.documentElement.getAttribute('data-theme'))) redraw(); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'], attributeOldValue: true });
  }

  /* The browser's own Print prints the report in view (smui.css, @media
     print). Graphs and tables have a size in pixels, so for the print what
     is wider than the paper is scaled to fit it, and boxes that scroll show
     all they hold; both only on paper (classes that the print rules use). */
  const PRINT_WIDTH = 700;     // A4 or Letter within the page margins, in CSS pixels
  let printFitted = [];
  function unfitForPrint() {
    for (const e of printFitted) { e.classList.remove('sm-print-flow', 'sm-print-zoom'); e.style.removeProperty('--sm-print-zoom'); }
    printFitted = [];
  }
  function fitForPrint() {
    unfitForPrint();
    // the report in front of the group in use (smui-dock.js), the one printed
    const body = document.querySelector('.sm-group.is-focused > .sm-views > .sm-view:not([hidden]) .sm-reportbody');
    if (!body) return;
    const all = [...body.querySelectorAll('div, table, pre, section, aside')].filter((e) => !e.closest('.js-plotly-plot') || e.classList.contains('js-plotly-plot'));
    for (const e of all) {
      const cs = getComputedStyle(e);
      if (/auto|scroll/.test(cs.overflowX + cs.overflowY)) { e.classList.add('sm-print-flow'); printFitted.push(e); }
    }
    const left0 = body.getBoundingClientRect().left + parseFloat(getComputedStyle(body).paddingLeft || 0);
    const zoomed = [];
    for (const e of body.querySelectorAll('.sm-plot, table.sm-rt, table.sm-kv, .sm-prof, svg, canvas')) {
      if (zoomed.some((z) => z.contains(e)) || (e.tagName.toLowerCase() !== 'div' && e.closest('.sm-plot, .js-plotly-plot')) || (e.ownerSVGElement)) continue;
      const w = Math.max(e.scrollWidth || 0, e.getBoundingClientRect().width);
      // the outline's indent: where the element starts once its row wraps
      const ob = e.closest('.sm-ob-body');
      const indent = ob ? Math.max(0, ob.getBoundingClientRect().left + parseFloat(getComputedStyle(ob).paddingLeft || 0) - left0) : 0;
      if (w > 0 && indent + w > PRINT_WIDTH) {
        e.style.setProperty('--sm-print-zoom', String(Math.max(0.25, (PRINT_WIDTH - indent) / w)));
        e.classList.add('sm-print-zoom');
        zoomed.push(e);
        if (!printFitted.includes(e)) printFitted.push(e);
      }
    }
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('beforeprint', fitForPrint);
    window.addEventListener('afterprint', unfitForPrint);
  }

  // Plotly loads on its own (async in smui.html), so the workbench can start
  // without waiting for it: graphs that were to be drawn before it came are
  // drawn when it does.
  if (typeof document !== 'undefined') {
    const tag = document.querySelector('script[src*="plotly"]');
    if (tag) tag.addEventListener('load', () => { if (document.body) kickPlots(document.body); });
  }

  SM.report = Object.freeze({ Report, Outline, Plot, Ctx, rt, rowsOf, combineRT, hasWebGL, scatterType, lineTrace, extent, divergingScale, rowLabels, plotlyText, smaller, paintedSvg, kv, like, apart, summed, perRow, formOf, estimatesLike, estimatesIn, estimateText, equationText, daysNote, PARAMETERS, likeIn, apartIn, likeOf, asIn, asApart, densityIn, axesIn, formatLike, formatApart, columnApart, code, codeHead, keepLines, withCode, datedCode, unbroken, note, warn, error, cellText, tableFromRT, copyText, niceBins, binsOf, kickPlots, filterRows, filterActive, renderFilter, restyle, SYMBOLS, SELECTED, get BASE() { return baseColor(); }, BAR, merge });
}(typeof self !== 'undefined' ? self : this));

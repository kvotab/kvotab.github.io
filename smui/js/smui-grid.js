/* ==========================================================================
   SMUI.HTML: THE DATA GRID

   The table as a statistics program's data grid shows it: row numbers with
   the row states (excluded ⊘, hidden, labeled, a colour dot) on the left,
   one column per table column with its modeling type. Only the rows and the
   columns in view are drawn, so a hundred thousand rows, or a spectrum's
   thousand columns, scroll as fast as a hundred cells.

   Mouse: a row number selects its row (shift for a range, ctrl/⌘ to
   toggle), a heading its column, a cell takes the cursor. A drag from a
   cell, or a click with shift, selects a block of cells; the small square at
   its corner, dragged down, fills. Double click or typing edits a cell; on a
   touch screen a tap on the cell that has the cursor does. An edge of a
   heading drags the column's width, and a double click there fits it to its
   cells (Grid.fit). Right click a heading, a row number or a cell for their menus.
   Keys: arrows, Home, End, Page Up and Down, with ctrl/⌘ to the table's
   edges, with shift selecting; Enter or F2 edits, Tab goes on (after Esc it
   leaves the grid); Delete clears, ctrl/⌘+C, X and V copy, cut and paste,
   ctrl/⌘+D fills down. What is done to the cells is smui-cells.js's.
   ctrl/⌘+F opens Find (smui-find.js), a line under the bar.

   The line under the last row, with a + for its number, is a new row: what
   is typed there adds it.

   A table of more than some 360,000 rows is taller than a browser lays out
   to the pixel, and a longer one than it lays out at all: it is scrolled in
   less height than its rows have (Grid.top, over, slip).

   A column is as wide as its name and its cells ask for (between MIN_W and
   MAX_W, by a sample of the rows, once it is drawn; a wider cell typed or
   pasted later widens it, nothing narrows it by itself) until its width is
   set by hand: that is the column's own (width, smui-table.js), saved with it.

   Header Graphs (the button in the bar, off at the start): a small
   histogram of each continuous column and a bar chart of each nominal or
   ordinal one under its heading, from every row, the selected rows' share
   drawn darker; hovering one says what it shows.

     grid.cursor = { row, col }    the cell with the cursor (a block goes)
     grid.block                    { r0, r1, c0, c1 }, or null in an empty table
     grid.goTo(row, col)           the cursor there, and in sight
     grid.top                      the view's distance from the first row, in
                                   pixels, every row with its place
     grid.selectBlock(r0, c0, r1, c1)
     grid.selectedColumns()
     grid.copy({ names }), cut(), clearCells(), fillDown()    as the keys do
     grid.fit(columns), autoWidth(columns)    their widths to all of their
                                   cells; by themselves again
     grid.refresh()                drawn again
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { el, svg, typeIcon, fmt, isTime, fmtTime, fmtTimeStat, timeText, formatDate } = SM.util;
  const { isMissing } = SM.table;

  const ROW_H = 22;
  const HEAD_H = 26;
  const GRAPH_H = 46;         // a header graph under a heading
  const RHEAD_W = 74;
  const MIN_W = 72, MAX_W = 240, FIT_W = 900;       // a column's width by its contents; the widest a fit makes it
  const SUMS_AT_ONCE = 200000;                      // more cells are added up a moment later
  // a table taller than a browser lays out: the height its rows are given, the
  // part at each end where the scroll bar goes row by row, how far the bar may
  // stand from its share, and more than a press of the bar moves
  const TALL = 8e6, LEVEL = 5e5, DRIFT = 1e5, LEAP = 4000;
  const MAC = /Mac|iPhone|iPad/.test((root.navigator && root.navigator.platform) || '');
  const MAX_BARS = 30;        // a categorical column's bars; more levels: the largest, and a note

  function stateIcon(kind) {
    const s = svg('svg', { viewBox: '0 0 10 10', width: 10, height: 10, 'aria-hidden': 'true' });
    if (kind === 'excluded') {
      s.append(svg('circle', { cx: 5, cy: 5, r: 4, fill: 'none', stroke: '#c0392b', 'stroke-width': 1.3 }), svg('path', { d: 'M2.2 7.8 L7.8 2.2', stroke: '#c0392b', 'stroke-width': 1.3 }));
    } else if (kind === 'hidden') {
      s.append(svg('path', { d: 'M1 5 Q5 1 9 5 Q5 9 1 5 Z', fill: 'none', stroke: 'currentColor', 'stroke-width': 1 }), svg('path', { d: 'M1.5 8.5 L8.5 1.5', stroke: 'currentColor', 'stroke-width': 1 }));
    } else if (kind === 'labeled') {
      s.append(svg('path', { d: 'M1 1 H5.5 L9 4.5 L4.5 9 L1 5.5 Z', fill: 'none', stroke: 'currentColor', 'stroke-width': 1 }), svg('circle', { cx: 3.2, cy: 3.2, r: 0.9, fill: 'currentColor' }));
    }
    return s;
  }

  class Grid {
    constructor(host, app) {
      this.app = app;
      this.table = null;
      this.auto = new Map();       // column id -> its width by its contents
      this.x = [0];                // the left edges of the columns, and the right one of the last
      this.colSel = new Set();
      this.cursor = { row: 0, col: 0 };
      this.kind = 'cells';         // what was selected last: 'cells', 'rows' or 'cols'
      this.anchorRow = null;
      this.anchorCol = null;
      this.editing = null;
      this.host = host;
      this.bar = el('div', { class: 'sm-gridbar' });
      this.cellRef = el('span', { class: 'sm-cellref' });
      let graphsOn = false;
      try { graphsOn = localStorage.getItem('smui.headerGraphs') === '1'; } catch (e) { /* storage unavailable */ }
      this.graphs = graphsOn;
      this.graphBtn = el('button', { type: 'button', class: 'sm-btn small sm-graphbtn', text: 'Header Graphs', 'aria-pressed': String(graphsOn), title: 'Small graphs of each column under its heading: a histogram, or a bar per level' });
      this.graphBtn.addEventListener('click', () => this.setGraphs(!this.graphs));
      this.bar.append(
        el('button', { type: 'button', class: 'sm-btn small', text: '+ Row', onclick: () => this._addRow() }),
        el('button', { type: 'button', class: 'sm-btn small', text: '+ Column', onclick: () => app.newColumn() }),
        this.graphBtn, typeof KvotInfo !== 'undefined' ? KvotInfo.slot('grid:headergraphs') : null,
        this.cellRef, el('span', { class: 'sm-spacer' }), typeof KvotInfo !== 'undefined' ? KvotInfo.slot('grid:cells') : null);
      this.scroller = el('div', { class: 'sm-grid', tabindex: '0', role: 'grid', 'aria-label': 'Data table', 'aria-multiselectable': 'true' });
      this.inner = el('div', { class: 'sm-grid-inner', role: 'presentation' });
      this.head = el('div', { class: 'sm-grid-head', role: 'row', 'aria-rowindex': '1' });
      this.rows = el('div', { class: 'sm-grid-rows', role: 'rowgroup' });
      this.handle = el('div', { class: 'sm-fillgrip', title: 'Drag down to fill; double-click to fill to the last row' });
      this.blockEl = el('div', { class: 'sm-block', hidden: true }, this.handle);
      this.fillEl = el('div', { class: 'sm-fillto', hidden: true });
      this.inner.append(this.head, this.rows, this.blockEl, this.fillEl);
      this.scroller.append(this.inner);
      this.empty = el('div', { class: 'sm-grid-empty' });
      host.append(el('div', { class: 'sm-gridwrap' }, this.bar, this.scroller));
      this.over = this.slip = this._bar = this._wheel = 0;
      this._later = null;
      this.uid = SM.util.uid('grid');
      this.scroller.addEventListener('scroll', () => this._schedule());
      this.scroller.addEventListener('wheel', () => { this._wheel = Date.now(); }, { passive: true });
      new ResizeObserver(() => this._schedule()).observe(this.scroller);
      this.scroller.addEventListener('keydown', (ev) => this._key(ev));
      this.scroller.addEventListener('copy', (ev) => this._copy(ev));
      this.scroller.addEventListener('cut', (ev) => this._copy(ev, true));
      this.scroller.addEventListener('paste', (ev) => this._paste(ev));
      this.scroller.addEventListener('pointerdown', (ev) => { this.touch = ev.pointerType === 'touch'; });
      this.scroller.addEventListener('mousedown', (ev) => this._mouse(ev));
      this.scroller.addEventListener('contextmenu', (ev) => this._context(ev));
      this.scroller.addEventListener('focus', () => { this.tabOut = false; });
      // a cell cut short says all of itself to the pointer that rests on it
      this.rows.addEventListener('mouseover', (ev) => {
        const cell = ev.target.closest('.sm-cell');
        if (cell && !cell.title && cell.scrollWidth > cell.clientWidth) cell.title = cell.textContent.slice(0, 2000);
      });
      // (the site's fonts may come after the first table: measured again then)
      if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(() => { this.auto.clear(); if (this.table) this.refresh(); });
    }

    /* The cell with the cursor takes what is typed. A block has it at one
       corner and end at the other; the cursor set anew is a cell alone. Its
       row may be the one after the last: the line of a new row. */
    get cursor() { return this._cursor; }
    set cursor(at) { this._cursor = at; this.end = null; }

    get block() {
      const t = this.table;
      if (!t || !t.columns.length || !t.nrows || this._cursor.row >= t.nrows) return null;
      const a = this._cursor, b = this.end || a;
      const row = (r) => Math.max(0, Math.min(t.nrows - 1, r)), col = (c) => Math.max(0, Math.min(t.columns.length - 1, c));
      return { r0: row(Math.min(a.row, b.row)), r1: row(Math.max(a.row, b.row)), c0: col(Math.min(a.col, b.col)), c1: col(Math.max(a.col, b.col)) };
    }

    // the block, when it is more than one cell
    _many() { const b = this.end && this.block; return b && (b.r1 > b.r0 || b.c1 > b.c0) ? b : null; }

    selectBlock(r0, c0, r1, c1) {
      this.cursor = { row: r0, col: c0 };
      this.end = { row: r1, col: c1 };
      this.kind = 'cells';
      this._render();
    }

    goTo(row, col) {
      this.cursor = { row, col };
      this.kind = 'cells';
      this._reveal();
      this._render();
    }

    setTable(table) {
      if (this.off) this.off.forEach((f) => f());
      this.table = table;
      this._had = null;
      this.colSel.clear();
      this.cursor = { row: 0, col: 0 };
      this.kind = 'cells';
      this.cancelEdit();
      if (table) {
        this.off = [
          table.on('data', (d) => { this._graphCache = null; this._widen(d); this._layout(); this._schedule(); }),
          table.on('schema', (d) => { if (d && (d.retyped || d.info || d.renamed || d.restored)) this.auto.clear(); }),
          table.on('rowstate', (e) => {
            const chosen = !e || e.kind === 'selected' || e.kind === 'all';
            // rows selected elsewhere (a graph, a menu) are what is selected now, not the block
            if (chosen && !this._own) this.end = null;
            // the header graphs show the selected rows' share
            if (chosen && this.graphs) this._headFor = null;
            this._schedule();
          }),
        ];
      } else this.off = null;
      this._layout();
      this.top = 0;
      this._schedule();
    }

    /* ---- up and down --------------------------------------------------------------
       A browser lays out no element taller than 17.8 (Firefox) or 33.5
       million pixels (Chrome, Safari), and less than that zoomed in: the rows
       past it all lay in one place, out of reach. And from 2^23 pixels on
       Chrome rounds where a view is to every other pixel. So the rows of a
       taller table are given TALL pixels; `over` is what they lack, and a row
       stands `slip` pixels higher than its number says. The wheel, the keys and a
       drag past the edge move the view by the rows they pass. The scroll bar,
       dragged, goes to the same share of the table; and as the bar is
       elsewhere than the rows' share of it after a long way with the wheel,
       it is set there again now and then (DRIFT). In the first and the last
       LEVEL pixels bar and rows go together, so that both ends are reached.
       For every other table over and slip are 0. */
    get top() {
      const s = this.scroller;
      if (!this.over) return s.scrollTop;
      if (s.clientHeight) {              // (a hidden grid's bar is at 0: it stays where it was)
        const at = s.scrollTop;
        if (this._later != null) this.top = this._later;
        else if (at !== this._bar) {
          const [far, bar] = this._ends(), near = Math.abs(at - this._bar) < LEAP || Date.now() - this._wheel < 300;
          this.top = near ? at + this.slip : share(at, bar, far);
        }
      }
      return this._bar + this.slip;
    }

    set top(y) {
      const s = this.scroller;
      this._later = null;
      if (!this.over) { this.slip = 0; s.scrollTop = y; return; }
      if (!s.clientHeight) { this._later = y; return; }
      const [far, bar] = this._ends(), to = Math.max(0, Math.min(far, y)), at = share(to, far, bar);
      if (at <= LEVEL || at >= bar - LEVEL || Math.abs(to - this.slip - at) > DRIFT) this.slip = Math.round(to - at);
      s.scrollTop = to - this.slip;
      this._bar = s.scrollTop;           // (as the browser rounds it)
    }

    // how far down the view can go: past the rows, and on the bar
    _ends() { const bar = Math.max(0, this.headH + this._height() - this.over - this.scroller.clientHeight); return [bar + this.over, bar]; }

    // the height of all rows, with the line of a new one
    _height() { const t = this.table; return (t.nrows + (t.columns.length ? 1 : 0)) * ROW_H; }

    // what of it is more than a browser lays out
    _tooTall() { return Math.max(0, Math.round(this._height() - Math.min(TALL, 3e7 / (root.devicePixelRatio || 1)))); }

    // where a row stands
    _y(row) { return row * ROW_H - this.slip; }

    /* ---- the widths of the columns ---------------------------------------------- */
    width(c) {
      if (c.width) return c.width;
      if (!this.auto.has(c.id)) this.auto.set(c.id, Math.max(MIN_W, Math.min(MAX_W, this._asks(c, this._sample(this._few(400))))));
      return this.auto.get(c.id);
    }

    // how many rows of each column are looked at: fewer of a table with a great many columns
    _few(n) { return Math.max(10, Math.min(n, Math.floor((n * 120) / Math.max(1, this.table.columns.length)))); }

    // n rows of the table: its first ones, and others spread over the rest
    _sample(n) {
      const all = this.table ? this.table.nrows : 0;
      if (all <= n) return Array.from({ length: all }, (_, i) => i);
      const half = n >> 1, step = (all - half) / (n - half);
      return Array.from({ length: n }, (_, k) => (k < half ? k : Math.floor(half + (k - half) * step)));
    }

    // the width that a column's heading and its cells in these rows ask for
    _asks(c, rows, name = true) {
      const cs = this._face || (this.scroller.isConnected ? this._face = faces(this.scroller) : faces(this.scroller));
      let w = 0;
      if (name) {
        w = 34 + textWidth(c.name, cs.head);
        const flags = [c.formula ? 'ƒ' : '', c.role === 'label' ? 'label' : ''].filter(Boolean).join(' ');
        if (flags) w += 6 + textWidth(flags, cs.flag);
      }
      // of many cells only those with the most characters are measured
      let texts = rows.map((r) => shownIn(c, r));
      if (texts.length > 60) texts = [...new Set(texts)].sort((a, b) => b.length - a.length).slice(0, 60);
      for (const s of texts) { const x = 18 + textWidth(s.length > 400 ? s.slice(0, 400) : s, cs.cell); if (x > w) w = x; }
      return Math.ceil(w);
    }

    // after a change of the cells: a column that follows its contents and has a wider cell now is widened
    _widen(d) {
      const t = this.table;
      if (!t || !this.auto.size) return;
      const wider = (c, rows) => { const w = Math.min(MAX_W, this._asks(c, rows, false)); if (w > this.auto.get(c.id)) this.auto.set(c.id, w); };
      if (d && Array.isArray(d.cells)) {
        for (const [r, id] of d.cells.slice(0, 400)) { const c = t.col(id); if (c && !c.width && this.auto.has(id) && r < t.nrows) wider(c, [r]); }
        return;
      }
      const only = d && (d.columns || d.formula || (d.column ? [d.column] : null));
      const rows = this._sample(this._few(200));
      for (const c of t.columns) if (!c.width && this.auto.has(c.id) && (!Array.isArray(only) || only.includes(c.id))) wider(c, rows);
    }

    /* The widths of these columns (the selected ones, or all) to their
       heading and their cells, every row of them (a sample of the longest
       tables). */
    fit(cols = this.colSel.size ? this.selectedColumns() : this.table ? this.table.columns : []) {
      const rows = this._sample(100000);
      for (const c of cols) c.width = Math.max(40, Math.min(FIT_W, this._asks(c, rows)));
      this.refresh();
      return cols.length;
    }

    // widths set by hand let go: by the contents again
    autoWidth(cols = this.table ? this.table.columns : []) {
      for (const c of cols) { c.width = null; this.auto.delete(c.id); }
      this.refresh();
    }

    _startResize(ev, j) {
      ev.preventDefault();
      ev.stopPropagation();
      const c = this.table.columns[j];
      // the edge of a selected heading sets the width of all that are selected
      const cols = this.colSel.has(c.id) ? this.selectedColumns() : [c];
      if (ev.detail === 2) { this.fit(cols); return; }
      const x0 = ev.clientX, w0 = this.width(c);
      const move = (e2) => { if (e2.clientX === x0) return; for (const x of cols) x.width = Math.max(40, Math.round(w0 + e2.clientX - x0)); this._layout(); this._render(); };
      const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); };
      addEventListener('mousemove', move);
      addEventListener('mouseup', up);
    }

    // the height of the headings: taller with the header graphs
    get headH() { return this.graphs ? HEAD_H + GRAPH_H : HEAD_H; }

    /* Header Graphs on or off (kept for the next visit in this browser). */
    setGraphs(on) {
      this.graphs = !!on;
      this.graphBtn.setAttribute('aria-pressed', String(this.graphs));
      try { localStorage.setItem('smui.headerGraphs', this.graphs ? '1' : '0'); } catch (e) { /* storage unavailable */ }
      this.refresh();
    }

    /* The places of the columns, and the size of it all; and the headings,
       those in view, at once (the cells come with the next frame). */
    _layout() {
      const t = this.table;
      this._headFor = null;
      this.head.classList.toggle('with-graphs', !!(t && this.graphs));
      this.rows.style.top = `${this.headH}px`;
      if (!t) { this.x = [0]; this.over = 0; this.head.replaceChildren(); this.inner.style.width = '0px'; this.inner.style.height = '0px'; return; }
      this._hold();
      const x = new Array(t.columns.length + 1);
      x[0] = 0;
      t.columns.forEach((c, j) => { x[j + 1] = x[j] + this.width(c); });
      this.x = x;
      const total = RHEAD_W + x[t.columns.length];
      this.inner.style.width = this.head.style.width = this.rows.style.width = `${total}px`;
      const was = this.over, over = this._tooTall(), y = was ? this.top : over ? this.scroller.scrollTop : 0;
      this.over = over;
      this.inner.style.height = `${this.headH + this._height() - over}px`;
      if (was || over) this.top = y;
      this.scroller.setAttribute('aria-rowcount', String(t.nrows + (t.columns.length ? 2 : 1)));       // (the headings and the new row are rows of it)
      this.scroller.setAttribute('aria-colcount', String(t.columns.length + 1));
      this._drawHead();
    }

    // the headings of the columns in view, drawn when these are others than before
    _drawHead() {
      const [j0, j1] = this._inView(), view = `${j0} ${j1}`;
      if (this._headFor !== view) { this._renderHead(j0, j1); this._headFor = view; }
      return [j0, j1];
    }

    // the cursor in the table, when rows or columns of it have gone
    _hold() {
      const t = this.table, at = this._cursor, was = this._had;
      this._had = t.nrows;
      if (at.col >= t.columns.length) at.col = Math.max(0, t.columns.length - 1);
      if (was != null && t.nrows < was && at.row >= t.nrows) at.row = at.row >= was ? t.nrows : Math.max(0, t.nrows - 1);
    }

    // the column at a distance from the left edge of the first
    _colAt(px) {
      let a = 0, b = Math.max(0, this.x.length - 2);
      while (a < b) { const m = (a + b + 1) >> 1; if (this.x[m] <= px) a = m; else b = m - 1; }
      return a;
    }

    // the columns in view, [first, after the last], and one more on each side
    _inView() {
      const n = this.table.columns.length;
      if (!n) return [0, 0];
      const left = this.scroller.scrollLeft, wide = (this.scroller.clientWidth || 1200) - RHEAD_W;
      return [Math.max(0, this._colAt(left) - 1), Math.min(n, this._colAt(left + wide) + 2)];
    }

    _renderHead(j0, j1) {
      const t = this.table;
      const corner = el('div', { class: 'sm-grid-corner', style: { width: `${RHEAD_W}px` }, role: 'columnheader', 'aria-colindex': '1', 'aria-label': 'Row' });
      corner.addEventListener('click', () => { this.kind = 'rows'; this._own = true; t.select(t.nrows ? Array.from({ length: t.nrows }, (_, i) => i) : []); this._own = false; });
      this.head.replaceChildren(corner);
      for (let j = j0; j < j1; j++) {
        const c = t.columns[j], w = this.x[j + 1] - this.x[j];
        const flags = [c.formula ? 'ƒ' : '', c.role === 'label' ? 'label' : ''].filter(Boolean).join(' ');
        const parts = [typeIcon(c.modelingType), el('span', { class: 'sm-hname', text: c.name }), flags ? el('span', { class: 'sm-hflag', text: flags }) : null];
        const edge = el('span', { class: 'sm-resizer', dataset: { resize: String(j) } });
        const h = this.graphs
          ? el('div', { class: `sm-hcell with-graph${this.colSel.has(c.id) ? ' is-selected' : ''}`, style: { width: `${w}px`, height: `${this.headH}px` }, dataset: { col: String(j) }, role: 'columnheader' },
            el('div', { class: 'sm-hline' }, ...parts), this._headerGraph(c, w), edge)
          : el('div', { class: `sm-hcell${this.colSel.has(c.id) ? ' is-selected' : ''}`, style: { width: `${w}px` }, dataset: { col: String(j) }, role: 'columnheader' },
            ...parts, edge);
        if (j === j0) h.style.marginLeft = `${this.x[j0]}px`;       // (the room of the columns that are not drawn)
        h.setAttribute('aria-label', `${c.name}, ${SM.util.TYPE_LABEL[c.modelingType]}`);
        h.setAttribute('aria-colindex', String(j + 2));
        if (w < this._asks(c, [])) h.title = c.name;
        this.head.append(h);
      }
    }

    /* A column's header graph: its bins (or levels) and their counts, over
       every row, with the selected rows' counts. */
    graphData(c) {
      const t = this.table;
      if (!this._graphCache || this._graphCache.version !== t.version) this._graphCache = { version: t.version, cols: new Map() };
      let d = this._graphCache.cols.get(c.id);
      if (!d) {
        const vals = c.values;
        if (c.isNumeric && !c.isCategorical) {
          const xs = [];
          let lo = Infinity, hi = -Infinity;
          for (const v of vals) if (Number.isFinite(v)) { xs.push(v); if (v < lo) lo = v; if (v > hi) hi = v; }
          if (!xs.length) d = { kind: 'none', n: 0 };
          else {
            const b = SM.report.niceBins(xs, Math.min(14, Math.max(4, Math.ceil(Math.log2(xs.length) + 1))), c), B = SM.report.binsOf(b);
            d = { kind: 'hist', start: b.start, size: b.size, step: b.step, k: B.n, bin: B.of, n: xs.length, lo, hi };
          }
        } else {
          const lv = t.levels(c);
          const at = new Map(lv.map((v, i) => [v, i]));
          d = { kind: 'bars', levels: lv, at, n: vals.filter((v) => !isMissing(v)).length };
        }
        this._graphCache.cols.set(c.id, d);
      }
      // counts: of every row, and of the selected ones (drawn over them)
      const m = d.kind === 'hist' ? d.k : d.kind === 'bars' ? d.levels.length : 0;
      const all = new Array(m).fill(0), sel = new Array(m).fill(0);
      const vals = c.values;
      for (let i = 0; i < vals.length; i++) {
        const v = vals[i];
        let j = -1;
        if (d.kind === 'hist') { if (Number.isFinite(v)) j = d.bin(v); } else if (d.kind === 'bars') { const k = d.at.get(v); if (k != null) j = k; }
        if (j < 0) continue;
        all[j]++;
        if (t.state[i] & 1) sel[j]++;
      }
      return { ...d, all, sel };
    }

    _headerGraph(c, w) {
      const d = this.graphData(c);
      const W = Math.max(20, w - 10), H = GRAPH_H - 8;
      const box = SM.util.svg('svg', { class: 'sm-hgraph', width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img' });
      let title;
      if (d.kind === 'none' || !d.all.length || !d.n) {
        title = `${c.name}: no values`;
        box.append(SM.util.svg('line', { x1: 0, y1: H - 0.5, x2: W, y2: H - 0.5, class: 'sm-hgraph-axis' }));
      } else {
        // the largest bars of a column with many levels
        let idx = d.all.map((_, i) => i);
        if (d.kind === 'bars' && idx.length > MAX_BARS) idx = idx.sort((a, b) => d.all[b] - d.all[a]).slice(0, MAX_BARS).sort((a, b) => a - b);
        const top = Math.max(1, ...idx.map((i) => d.all[i]));
        const bw = W / idx.length;
        const gap = d.kind === 'bars' ? Math.min(2, bw * 0.2) : Math.min(1, bw * 0.08);
        idx.forEach((i, k) => {
          const h = (d.all[i] / top) * (H - 2), hs = (d.sel[i] / top) * (H - 2);
          const x = k * bw + gap / 2, ww = Math.max(0.5, bw - gap);
          if (h > 0) box.append(SM.util.svg('rect', { x: x.toFixed(2), y: (H - h).toFixed(2), width: ww.toFixed(2), height: h.toFixed(2), class: 'sm-hgraph-bar' }));
          if (hs > 0) box.append(SM.util.svg('rect', { x: x.toFixed(2), y: (H - hs).toFixed(2), width: ww.toFixed(2), height: hs.toFixed(2), class: 'sm-hgraph-sel' }));
        });
        box.append(SM.util.svg('line', { x1: 0, y1: H - 0.5, x2: W, y2: H - 0.5, class: 'sm-hgraph-axis' }));
        const nsel = d.sel.reduce((a, b) => a + b, 0);
        if (d.kind === 'hist') title = `${c.name}: a histogram of ${d.n} values, ${valueText(c, d.lo)} to ${valueText(c, d.hi)}, bins of ${d.step == null ? SM.report.asApart(c, d.size) : SM.dates.stepText(d.step)}${nsel ? `; ${nsel} selected (darker)` : ''}`;
        else title = `${c.name}: ${d.levels.length} levels, ${d.n} values${idx.length < d.levels.length ? `; the ${idx.length} largest drawn` : ''}: ${idx.slice(0, 6).map((i) => `${cellText(c, d.levels[i])} ${d.all[i]}`).join(', ')}${idx.length > 6 ? ', …' : ''}${nsel ? `; ${nsel} selected (darker)` : ''}`;
      }
      box.setAttribute('aria-label', title);
      box.append(SM.util.svg('title', {}, document.createTextNode(title)));
      return box;
    }

    _schedule() {
      if (this._raf) return;
      this._raf = requestAnimationFrame(() => { this._raf = null; this._render(); });
    }

    refresh() { this._layout(); this._render(); }

    _render() {
      const t = this.table;
      if (!t) { this.rows.replaceChildren(); this.blockEl.hidden = true; return; }
      if (this.over !== this._tooTall()) this._layout();       // (zoomed in or out)
      const top = this.top;
      const h = this.scroller.clientHeight || 600;
      const first = Math.max(0, Math.floor(top / ROW_H) - 4);
      const last = Math.min(t.nrows, Math.ceil((top + h) / ROW_H) + 4);
      this._seen = [first, last];
      const [j0, j1] = this._drawHead();
      const b = this.kind === 'cells' ? this.block : null, more = this.kind === 'cells' ? this._many() : null;
      for (const hc of this.head.querySelectorAll('.sm-hcell')) hc.classList.toggle('is-at', !!b && +hc.dataset.col >= b.c0 && +hc.dataset.col <= b.c1);
      const frag = document.createDocumentFragment();
      const cols = t.columns;
      // a cell's width; the first one drawn leaves the room of the columns before it
      const room = (j) => ({ width: `${this.x[j + 1] - this.x[j]}px`, ...(j === j0 && j ? { marginLeft: `${this.x[j0]}px` } : {}) });
      const label = t.labelColumn();
      // Find (smui-find.js), while its line is open: the cells with the text are marked
      const found = this.finder && this.finder.active ? this.finder : null;
      if (found) found._say();      // (which of the matches the cursor is on, as it moves)
      const at = this._cursor;
      let here = null;              // the cell with the cursor, for a screen reader: the grid itself has the keyboard
      const name = (cell, i, j) => { cell.id = here = `${this.uid}-${i}-${t.columns[j].id}`; };
      for (let i = first; i < last; i++) {
        const st = t.state[i];
        const inRows = !!b && i >= b.r0 && i <= b.r1;
        const row = el('div', { class: 'sm-grow', style: { top: `${this._y(i)}px` }, dataset: { row: String(i) }, role: 'row', 'aria-rowindex': String(i + 2) });
        if (st & 1) { row.classList.add('is-selected'); row.setAttribute('aria-selected', 'true'); }
        if (st & 2) row.classList.add('is-excluded');
        if (st & 4) row.classList.add('is-hidden');
        const marks = el('span', { class: 'sm-rstate' });
        if (t.color[i] >= 0) marks.append(el('span', { class: 'sm-rdot', style: { background: SM.util.colorOf(t.color[i]) } }));
        if (st & 2) marks.append(stateIcon('excluded'));
        if (st & 4) marks.append(stateIcon('hidden'));
        if (st & 8) marks.append(stateIcon('labeled'));
        const says = st & 14 ? `${i + 1}${st & 2 ? ', excluded' : ''}${st & 4 ? ', hidden' : ''}${st & 8 ? ', labeled' : ''}` : null;
        row.append(el('div', { class: `sm-rhead${inRows ? ' is-at' : ''}`, style: { width: `${RHEAD_W}px` }, dataset: { rh: String(i) }, role: 'rowheader', 'aria-colindex': '1', 'aria-label': says, title: label ? String(label.values[i] ?? '') : null },
          marks, el('span', { class: 'sm-rnum', text: String(i + 1) })));
        for (let j = j0; j < j1; j++) {
          const c = cols[j];
          const v = c.values[i];
          // a missing value code shows as it is stored, drawn as missing
          const code = c.coded && c.coded[i] !== undefined ? c.coded[i] : undefined;
          const miss = code === undefined && isMissing(v);
          const cell = el('div', { class: `sm-cell${c.isNumeric ? ' num' : ''}${miss ? ' miss' : ''}${code !== undefined ? ' miss coded' : ''}${this.colSel.has(c.id) ? ' is-colsel' : ''}${at.row === i && at.col === j ? ' is-cursor' : ''}${found && found.hit(i, c) ? ' is-found' : ''}`, style: room(j), dataset: { c: String(j) }, role: 'gridcell', 'aria-colindex': String(j + 2), 'aria-label': miss ? 'missing' : null });
          if (more && inRows && j >= b.c0 && j <= b.c1) cell.setAttribute('aria-selected', 'true');
          if (at.row === i && at.col === j) name(cell, i, j);
          if (code !== undefined) { cell.textContent = cellText(c, code); cell.title = `${valueText(c, code)}: a missing value code of ${c.name}`; }
          else if (miss) cell.textContent = c.isNumeric ? '•' : '';
          else {
            cell.textContent = cellText(c, v);
            if (c.valueLabels && SM.table.labelOf(c, v) != null) { cell.classList.add('labeled'); cell.title = `${valueText(c, v)}: ${SM.table.labelOf(c, v)}`; }
          }
          row.append(cell);
        }
        frag.append(row);
      }
      // the line of a new row
      if (cols.length && Math.ceil((top + h) / ROW_H) + 4 >= t.nrows) {
        const row = el('div', { class: 'sm-newrow', style: { top: `${this._y(t.nrows)}px` }, role: 'row', 'aria-rowindex': String(t.nrows + 2), 'aria-label': 'A new row' },
          el('div', { class: 'sm-rhead', style: { width: `${RHEAD_W}px` }, role: 'rowheader', 'aria-colindex': '1', 'aria-label': 'A new row', title: 'Type in this line to add a row' }, el('span', { class: 'sm-rnum', text: '+' })));
        for (let j = j0; j < j1; j++) {
          const on = at.row === t.nrows && at.col === j;
          const cell = el('div', { class: `sm-cell${on ? ' is-cursor' : ''}`, style: room(j), dataset: { c: String(j) }, role: 'gridcell', 'aria-colindex': String(j + 2), 'aria-label': 'empty, a new row' });
          if (on) name(cell, 'new', j);
          row.append(cell);
        }
        frag.append(row);
      }
      this.rows.replaceChildren(frag);
      if (here) this.scroller.setAttribute('aria-activedescendant', here); else this.scroller.removeAttribute('aria-activedescendant');
      this._drawBlock();
      this._updateRef();
      if (this.editing) this._placeEditor();
    }

    // The frame of the block, with the square that fills at its corner.
    _drawBlock() {
      const b = this.kind === 'cells' && !this.editing ? this.block : null;
      // (in a table taller than a browser lays out the frame may be too: around the rows in sight, then)
      const r0 = b && this.over ? Math.max(b.r0, this._seen[0]) : b && b.r0, r1 = b && this.over ? Math.min(b.r1, this._seen[1]) : b && b.r1;
      this.blockEl.hidden = !b || r1 < r0;
      if (!b) return;
      const cols = this.table.columns.slice(b.c0, b.c1 + 1);
      Object.assign(this.blockEl.style, { left: `${RHEAD_W + this.x[b.c0]}px`, top: `${this.headH + this._y(r0)}px`, width: `${this.x[b.c1 + 1] - this.x[b.c0]}px`, height: `${Math.max(1, r1 - r0 + 1) * ROW_H - 1}px` });
      this.blockEl.classList.toggle('is-many', !!this._many());
      this.handle.hidden = cols.every((c) => c.formula) || b.r1 >= this.table.nrows - 1;
    }

    /* The bar's line: the cell with the cursor and its value, or what the
       selected cells, or the selected columns, add up to. */
    _updateRef() {
      const t = this.table;
      const say = (s) => { if (this.cellRef.textContent !== s) { this.cellRef.textContent = s; this.cellRef.title = s; } };
      clearTimeout(this._sumsLater);
      if (!t || !t.columns.length || !t.nrows) { say(t ? `${t.nrows} rows × ${t.columns.length} columns` : ''); return; }
      const b = this._many(), cols = this.kind === 'cols' ? this.selectedColumns() : [];
      if (b || cols.length) {
        const list = b ? t.columns.slice(b.c0, b.c1 + 1) : cols, rows = b ? { r0: b.r0, r1: b.r1 } : { r0: 0, r1: t.nrows - 1 };
        const where = b ? `${many(b.r1 - b.r0 + 1, 'row')} × ${many(list.length, 'column')}` : list.length === 1 ? list[0].name : many(list.length, 'column');
        const key = `${t.version} ${rows.r0} ${rows.r1} ${list.map((c) => c.id).join()}`;
        if (this._sums && this._sums.key === key) { say(`${where}: ${this._sums.text}`); return; }
        const add = () => { this._sums = { key, text: sumsText(list, SM.cells.sums(t, rows, list)) }; say(`${where}: ${this._sums.text}`); };
        if ((rows.r1 - rows.r0 + 1) * list.length <= SUMS_AT_ONCE) add();
        else { say(`${where}: …`); this._sumsLater = setTimeout(add, 180); }
        return;
      }
      const at = this._cursor, c = t.columns[at.col];
      if (!c) return;
      if (at.row >= t.nrows) { say(`a new row, ${c.name}`); return; }
      const s = SM.table.storedOf(c, at.row);
      const lab = SM.table.labelOf(c, s);
      const coded = c.coded && c.coded[at.row] !== undefined;
      say(`row ${at.row + 1}, ${c.name}: ${isMissing(s) ? '(missing)' : `${valueText(c, s)}${lab != null ? ` (${lab})` : ''}${coded ? ', a missing value code' : ''}`}`);
    }

    /* ---- mouse -------------------------------------------------------- */
    _hit(ev) {
      const cell = ev.target.closest('.sm-cell');
      const rh = ev.target.closest('.sm-rhead');
      const hc = ev.target.closest('.sm-hcell');
      const row = ev.target.closest('.sm-grow'), last = ev.target.closest('.sm-newrow');
      return { cell, rh, hc, row: row ? +row.dataset.row : last ? this.table.nrows : null, col: cell ? +cell.dataset.c : hc ? +hc.dataset.col : null };
    }

    /* The pointer followed from a press to its release: at(row, col) for
       every place it comes to, held to the table, and at its end done().
       Near an edge of the grid and past it the grid scrolls on. */
    _follow(ev, at, done = null) {
      let x = ev.clientX, y = ev.clientY, timer = 0, moved = false;
      const place = () => {
        const s = this.scroller, r = s.getBoundingClientRect(), t = this.table;
        if (!t || !t.nrows) return;
        const row = Math.floor((y - r.top - this.headH + this.top) / ROW_H);
        at(Math.max(0, Math.min(t.nrows - 1, row)), this._colAt(x - r.left + s.scrollLeft - RHEAD_W));
      };
      const past = () => {
        const r = this.scroller.getBoundingClientRect();
        const by = (p, a, b) => (p < a ? Math.max(-90, p - a - 8) : p > b ? Math.min(90, p - b + 8) : 0);
        return [by(x, r.left + RHEAD_W, r.right - 6), by(y, r.top + this.headH, r.bottom - 6)];
      };
      const tick = () => { const [dx, dy] = past(); if (!dx && !dy) { clearInterval(timer); timer = 0; return; } this.scroller.scrollBy(dx, dy); place(); };
      const up = () => { clearInterval(timer); removeEventListener('mousemove', move); removeEventListener('mouseup', up); if (done) done(moved); };
      const move = (e) => {
        if (e.buttons === 0 && e.isTrusted) { up(); return; }          // (released where the page does not see it)
        if (e.clientX === x && e.clientY === y) return;
        x = e.clientX;
        y = e.clientY;
        moved = true;
        place();
        const [dx, dy] = past();
        if ((dx || dy) && !timer) timer = setInterval(tick, 40);
      };
      addEventListener('mousemove', move);
      addEventListener('mouseup', up);
    }

    /* A press. The cells and headings are drawn anew by it, so the browser
       sends no click and no double click for them (their first press fell on
       an element that is gone): the second press says it is one (detail). */
    _mouse(ev) {
      if (ev.button !== 0) return;
      const t = this.table;
      if (!t) return;
      const rz = ev.target.closest('.sm-resizer');
      if (rz) { this._startResize(ev, +rz.dataset.resize); return; }
      if (ev.target === this.handle) { this._startFill(ev); return; }
      const h = this._hit(ev);
      if (h.hc) { this._mouseHead(ev, h.col); return; }
      if (h.rh && h.row != null) {
        ev.preventDefault();
        this.commitEdit();
        this.scroller.focus({ preventScroll: true });
        if (h.row >= t.nrows) { this.goTo(t.nrows, 0); return; }
        const r = h.row;
        const pick = (rows, mode) => { this._own = true; t.select(rows, mode); this._own = false; };
        this.kind = 'rows';
        this.end = null;
        if (ev.shiftKey && this.anchorRow != null) pick(range(Math.min(this.anchorRow, r), Math.max(this.anchorRow, r)), ev.metaKey || ev.ctrlKey ? 'add' : 'replace');
        else {
          if (ev.metaKey || ev.ctrlKey) pick([r], 'toggle');
          else pick(t.has(r, 'selected') && t.counts().selected === 1 ? [] : [r]);
          this.anchorRow = r;
        }
        // a drag down the row numbers selects them
        this._follow(ev, (r2) => pick(range(Math.min(r, r2), Math.max(r, r2))));
        return;
      }
      if (h.cell && h.row != null) {
        ev.preventDefault();                 // (a drag selects cells, not their text)
        if (this.editing && (this.editing.row !== h.row || this.editing.col !== h.col)) this.commitEdit();
        this.scroller.focus({ preventScroll: true });
        const at = this._cursor, again = at.row === h.row && at.col === h.col && !this.end && this.kind === 'cells';
        if (ev.detail === 2 || (this.touch && again)) { this.startEdit(h.row, h.col); return; }
        this.kind = 'cells';
        if (ev.shiftKey && h.row < t.nrows && at.row < t.nrows) this.end = { row: h.row, col: h.col };
        else this.cursor = { row: h.row, col: h.col };
        this._render();
        if (h.row >= t.nrows) return;
        this._follow(ev, (row, col) => {
          const e = this.end || this._cursor;
          if (e.row === row && e.col === col) return;
          this.end = { row, col };
          this._drawBlock();
          this._schedule();
        });
      }
    }

    _mouseHead(ev, j) {
      const t = this.table, c = t.columns[j];
      this.commitEdit();
      if (ev.detail === 2) { this.colSel.clear(); this.colSel.add(c.id); this._chosen(); this.app.columnInfo(c); return; }
      this.kind = 'cols';
      this.end = null;
      const span = (a, b) => { for (let k = Math.min(a, b); k <= Math.max(a, b); k++) this.colSel.add(t.columns[k].id); };
      if (ev.shiftKey && this.colSel.size) {
        const idx = t.columns.map((x, k) => (this.colSel.has(x.id) ? k : -1)).filter((k) => k >= 0);
        span(Math.min(...idx, j), Math.max(...idx, j));
      } else if (ev.metaKey || ev.ctrlKey) {
        if (this.colSel.has(c.id)) this.colSel.delete(c.id); else this.colSel.add(c.id);
        this.anchorCol = j;
      } else {
        const only = this.colSel.size === 1 && this.colSel.has(c.id);
        this.colSel.clear();
        if (!only) this.colSel.add(c.id);
        this.anchorCol = j;
      }
      this._cursor.col = j;
      this._chosen();
      // a drag along the headings selects them
      const from = j;
      let now = j;
      this._follow(ev, (row, col) => { if (col === now) return; now = col; this.colSel.clear(); span(from, col); this._chosen(); });
    }

    // the selected columns changed
    _chosen() {
      this._headFor = null;
      this._render();
      this.app.emit('columnselection', this.selectedColumns());
    }

    // The small square at the block's corner, dragged down: the block goes on to the row it is let go at.
    _startFill(ev) {
      ev.preventDefault();
      ev.stopPropagation();
      const t = this.table, b = this.block;
      if (!b) return;
      const cols = t.columns.slice(b.c0, b.c1 + 1), rows = range(b.r0, b.r1);
      const fill = (to) => {
        const n = SM.cells.fill(t, cols, rows, 'auto', to, this._undo());
        if (!n) return;
        this.selectBlock(b.r0, b.c0, to, b.c1);
        SM.ui.toast(`Filled ${many(n, 'cell')}, rows ${b.r1 + 2} to ${to + 1}`);
      };
      if (ev.detail === 2) { fill(t.nrows - 1); return; }
      let to = b.r1;
      this._follow(ev, (row) => {
        to = Math.max(b.r1, row);
        this.fillEl.hidden = to === b.r1;
        Object.assign(this.fillEl.style, { left: this.blockEl.style.left, width: this.blockEl.style.width, top: `${this.headH + this._y(b.r1 + 1)}px`, height: `${(to - b.r1) * ROW_H - 1}px` });
      }, () => { this.fillEl.hidden = true; if (to > b.r1) fill(to); });
    }

    _context(ev) {
      const t = this.table;
      if (!t) return;
      const h = this._hit(ev);
      let at = { x: ev.clientX, y: ev.clientY };
      if (!h.hc && !h.rh && !h.cell && ev.button !== 2 && this.block) {
        // the keyboard's menu key: the cell with the cursor
        const s = this.scroller, r = s.getBoundingClientRect();
        h.cell = s;
        h.row = this._cursor.row;
        h.col = this._cursor.col;
        at = { x: r.left + RHEAD_W + this.x[h.col] - s.scrollLeft + 20, y: r.top + this.headH + (h.row + 1) * ROW_H - this.top };
      }
      if (h.hc) {
        ev.preventDefault();
        const c = t.columns[h.col];
        this.kind = 'cols';
        this.end = null;
        if (!this.colSel.has(c.id)) { this.colSel.clear(); this.colSel.add(c.id); this._chosen(); }
        SM.ui.menu(this.app.columnMenu(c), at, { returnFocus: this.scroller });
      } else if ((h.rh || h.cell) && h.row != null && h.row < t.nrows) {
        ev.preventDefault();
        const b = h.cell && this._many(), inside = !!b && h.row >= b.r0 && h.row <= b.r1 && h.col >= b.c0 && h.col <= b.c1;
        if (h.cell && !inside) { this.cursor = { row: h.row, col: h.col }; this.kind = 'cells'; }
        // the rows' commands work on the selected rows: this one's, or the block's
        const rows = inside ? range(b.r0, b.r1) : [h.row], were = !inside && t.has(h.row, 'selected');
        if (rows.some((r) => !t.has(r, 'selected'))) { this._own = true; t.select(rows); this._own = false; }
        this._render();
        const items = this.app.rowMenu();
        if (h.cell && t.columns[h.col]) items.unshift(...this.cellItems(h.row, h.col, were), { separator: true });
        SM.ui.menu(items, at, { returnFocus: this.scroller });
      }
    }

    /* A cell's right click, before the rows' commands: for the cell or the
       block, or (rows) for the selected rows it was made on. */
    cellItems(row, col, rows = false) {
      const t = this.table, c = t.columns[col], b = this._many();
      const from = () => (rows ? this._copied() : this._target());
      const v = SM.table.storedOf(c, row), none = isMissing(v), word = none ? '' : cellText(c, v);
      const same = (x) => (none ? isMissing(x) : x === v);
      const here = (fn) => () => { this.scroller.focus({ preventScroll: true }); return fn(); };
      return [
        { label: 'Cut', key: 'ctrl X', action: here(() => this.cut(from())) },
        { label: 'Copy', key: 'ctrl C', action: here(() => this.copy({ from: from() })) },
        { label: 'Copy with Column Names', action: here(() => this.copy({ names: true, from: from() })) },
        { label: b ? 'Clear Cells' : 'Clear Cell', key: 'delete', action: here(() => this.clearCells()) },
        { label: 'Fill', submenu: () => this.fillItems(col) },
        { label: none ? `Select Rows with Missing ${short(c.name)}` : `Select Rows with ${short(word)}`, title: `The rows where ${c.name} is ${none ? 'missing' : `${word}`}`, action: () => {
          const rows = range(0, t.nrows - 1).filter((r) => same(SM.table.storedOf(c, r)));
          t.select(rows);
          SM.ui.toast(`${many(rows.length, 'row')} with ${c.name} ${none ? 'missing' : word} selected`);
        } },
      ];
    }

    /* ---- Fill (a cell's right click) -----------------------------------------
       The source is the block's cells, or with no block the column's cells in
       the selected rows (the cell's own row is selected by the right click),
       taken in row order; the rows after the last of them are filled:
         Fill to Row…            with the last source value, to the row given
         Fill to End of Table    with the last source value, to the last row
         Repeat Sequence…        the source values over and over
         Continue Sequence…      numbers (dates too) along the straight line
                                 through the source values (1, 2 -> 3, 4, …)
       and Fill Down puts the block's first row into its other rows. A
       formula column fills itself; Edit > Undo takes a fill back. */
    _fillFrom(col) {
      const t = this.table, b = this._many();
      if (b && col >= b.c0 && col <= b.c1) return { rows: range(b.r0, b.r1), cols: t.columns.slice(b.c0, b.c1 + 1) };
      const sel = t.selectedRows();
      return { rows: sel.length ? sel : [Math.min(this._cursor.row, t.nrows - 1)], cols: [t.columns[col]] };
    }

    fillItems(col) {
      const t = this.table;
      if (!t || !t.columns[col] || !t.nrows) return [];
      const { rows, cols } = this._fillFrom(col);
      const last = rows[rows.length - 1], b = this._many(), name = cols.length === 1 ? cols[0].name : null;
      const own = cols.filter((c) => !c.formula);
      const none = !own.length ? (name ? `${name} is a formula column` : 'formula columns fill themselves') : last >= t.nrows - 1 ? 'no rows after the selection' : null;
      const numbers = own.every((c) => c.isNumeric && rows.every((r) => Number.isFinite(SM.table.storedOf(c, r))));
      const few = rows.length < 2;
      return [
        b && b.r1 > b.r0 ? { label: 'Fill Down', key: 'ctrl D', disabled: !own.length, title: 'The first row of the block in its other rows', action: () => { this.scroller.focus({ preventScroll: true }); this.fillDown(); } } : null,
        { label: 'Fill to Row…', disabled: !!none, title: none, action: () => this.fillToRow(cols) },
        { label: 'Fill to End of Table', disabled: !!none, title: none, action: () => this.fill(cols, 'value', t.nrows - 1) },
        { label: 'Repeat Sequence to End of Table', disabled: !!none || few, title: none || (few ? 'select two or more rows: their values repeat' : null), action: () => this.fill(cols, 'repeat', t.nrows - 1) },
        { label: 'Continue Sequence to End of Table', disabled: !!none || few || !numbers, title: none || (few ? 'select two or more rows: their sequence goes on' : !numbers ? 'a sequence of numbers (or dates) goes on' : null), action: () => this.fill(cols, 'continue', t.nrows - 1) },
      ].filter(Boolean);
    }

    async fillToRow(cols) {
      const t = this.table, list = Array.isArray(cols) ? cols : [cols];
      const { rows } = this._fillFrom(t.colIndex(list[0]));
      const last = rows[rows.length - 1], of = list.length === 1 ? list[0].name : 'each column';
      const v = await SM.ui.form({ title: 'Fill to Row', info: 'grid:fill', fields: [{ key: 'row', label: 'Fill down to row', type: 'number', value: t.nrows, help: `The last row to fill, after row ${last + 1} (the last selected row), up to ${t.nrows}: the rows between take the last selected row's value of ${of}.` }],
        validate: (x) => (!(x.row > last + 1) ? `A row after ${last + 1}` : null) });
      if (!v) return null;
      return this.fill(list, 'value', Math.min(t.nrows, Math.round(v.row)) - 1);
    }

    /* Fill the columns after the source rows, to row index `to`: kind
       'value', 'repeat' or 'continue'. Returns how many cells changed. */
    fill(cols, kind, to) {
      const t = this.table, list = Array.isArray(cols) ? cols : [cols];
      if (list.every((c) => c.formula)) { SM.ui.toast(`${list[0].name} is a formula column: its formula fills it`); return 0; }
      const { rows } = this._fillFrom(t.colIndex(list[0]));
      const last = rows[rows.length - 1];
      const n = SM.cells.fill(t, list, rows, kind, to, this._undo());
      if (!n) { SM.ui.toast('No rows to fill after the selected ones'); return 0; }
      SM.ui.toast(`Filled ${many(n, 'cell')}${list.length === 1 ? ` of ${list[0].name}` : ''}, rows ${last + 2} to ${Math.min(t.nrows - 1, to) + 1}`);
      return n;
    }

    // ctrl/⌘+D: the first row of the block into its other rows; a cell alone takes the one above it.
    fillDown() {
      const t = this.table, b = this.block;
      if (!b) return 0;
      const from = b.r1 > b.r0 ? b.r0 : b.r0 - 1;
      if (from < 0) return 0;
      const n = SM.cells.fill(t, t.columns.slice(b.c0, b.c1 + 1), [from], 'value', b.r1, this._undo());
      if (n) SM.ui.toast(`Filled ${many(n, 'cell')} from row ${from + 1}`);
      return n;
    }

    // what SM.cells asks for a step of Edit > Undo (one table's copy is less than a great many cells one by one)
    _undo() {
      const t = this.table;
      return { all: (label) => this.app.record(t, label), cells: (label, row, n, cols) => this.app.recordBlock(t, label, row, n, cols) };
    }

    selectedColumns() {
      return this.table ? this.table.columns.filter((c) => this.colSel.has(c.id)) : [];
    }

    /* ---- editing -------------------------------------------------------- */
    startEdit(row, col, initial = null) {
      const t = this.table;
      if (!t || row < 0 || row > t.nrows || col < 0 || col >= t.columns.length) return;
      const c = t.columns[col];
      if (c.formula) { SM.ui.toast(`${c.name} is a formula column; edit its formula in Column Info`); return; }
      this.cancelEdit();
      // (a block stays while its first cell is typed in: ctrl/⌘+Enter puts it in all of them)
      if (this._cursor.row !== row || this._cursor.col !== col) this.cursor = { row, col };
      this.kind = 'cells';
      const input = el('input', { class: 'sm-cell-edit', type: 'text', 'aria-label': `Edit ${c.name}, ${row < t.nrows ? `row ${row + 1}` : 'a new row'}`, autocomplete: 'off' });
      // the stored value, not its label: what is typed is stored
      const v = row < t.nrows ? SM.table.storedOf(c, row) : null;
      input.value = initial != null ? initial : (isMissing(v) ? '' : editText(c, v));
      // (the text as the editor opens with it: left as it is, the cell is left as it is)
      // (typed over: the left and right arrows go on to the next cell, until a click or F2 in the text)
      this.editing = { row, col, input, text0: initial != null ? null : input.value, over: initial != null };
      this.inner.append(input);
      this._placeEditor();
      this._drawBlock();
      input.focus();
      if (initial != null) input.setSelectionRange(input.value.length, input.value.length); else input.select();
      const back = () => this.scroller.focus({ preventScroll: true });
      const go = (dr, dc) => { this.commitEdit(); this._move(dr, dc); back(); };
      const over = () => this.editing && this.editing.over;
      const keys = {
        Enter: (ev) => { if (ev.metaKey || ev.ctrlKey) { this.commitEdit(true); back(); } else go(ev.shiftKey ? -1 : 1, 0); },
        ArrowDown: () => go(1, 0),
        ArrowUp: () => go(-1, 0),
        ArrowRight: () => (over() ? go(0, 1) : false),
        ArrowLeft: () => (over() ? go(0, -1) : false),
        Tab: (ev) => { this.commitEdit(); this._tab(ev.shiftKey); back(); },
        Escape: () => { this.cancelEdit(); this._render(); back(); },
        F2: () => { this.editing.over = !this.editing.over; },
      };
      input.addEventListener('keydown', (ev) => {
        if (ev.isComposing || !keys[ev.key] || (/^Arrow/.test(ev.key) && (ev.shiftKey || ev.altKey || ev.metaKey || ev.ctrlKey))) return;
        // (the key ends here: on the grid, where it would go on to, it means something else)
        if (keys[ev.key](ev) !== false) { ev.preventDefault(); ev.stopPropagation(); }
      });
      input.addEventListener('mousedown', () => { if (this.editing) this.editing.over = false; });
      input.addEventListener('blur', () => { if (this.editing && this.editing.input === input) this.commitEdit(); });
    }

    _placeEditor() {
      const e = this.editing;
      if (!e) return;
      Object.assign(e.input.style, { left: `${RHEAD_W + this.x[e.col]}px`, top: `${this.headH + this._y(e.row)}px`, width: `${this.x[e.col + 1] - this.x[e.col]}px`, height: `${ROW_H}px` });
    }

    /* What was typed goes into the cell (all: into every cell of the block).
       A text that is no number leaves a cell of numbers as it was, and that
       is said; a column with nothing in it becomes what is typed first. In
       the line under the last row, a row is added. */
    commitEdit(all = false) {
      const e = this.editing;
      if (!e) return;
      this.editing = null;
      const t = this.table;
      const c = t.columns[e.col];
      const text = e.input.value.trim();
      e.input.remove();
      const b = all ? this._many() : null, fresh = e.row >= t.nrows;
      // Nothing typed, nothing changed: the editor shows a number as the grid
      // writes it (rounded, a percent, ∞), which is not always the number.
      if (!b && ((e.text0 != null && e.input.value === e.text0) || (fresh && text === ''))) { this._render(); return; }
      let { values: [v], lost } = SM.cells.stores(c, [text]);
      let as = null, doubt = false;
      if (c.isNumeric && !c.properties.length && !c.coded && c.values.every(isMissing) && text !== '' && (lost || /%$/.test(text))) {
        as = SM.cells.kindFor(text);
        if (as.either || (!lost && !as.format)) { doubt = as.of === 'times'; as = null; } else { v = as.value; lost = 0; }
      }
      if (lost) {
        SM.ui.toast(isDate(c) ? `“${short(text)}” is no date that can be read in one way only: ${c.name} is as it was. Write 2025-12-31.`
          : isClock(c) ? `“${short(text)}” is no time of day: ${c.name} is as it was. Write 08:30, or with the seconds 08:30:00.`
            : doubt ? `“${short(text)}” may be hours and minutes, or minutes and seconds: write 08:30 for a time of day, 00:08:30 for minutes and seconds.` : `“${short(text)}” is no number, and ${c.name} holds numbers: it is as it was. Cols > Column Info changes its data type.`, { error: true });
        this._render();
        return;
      }
      const same = (old) => (c.isNumeric && !as ? (Number.isNaN(old) && Number.isNaN(v)) || old === v : (old ?? '') === (v ?? ''));
      if (!b && !fresh && !as && same(SM.table.storedOf(c, e.row))) { this._render(); return; }
      if (as) this.app.record(t, 'Edit Cell');
      else if (fresh) this.app.recordRows(t, 'Add Row', t.nrows, 1);
      else if (b) this.app.recordBlock(t, 'Edit Cells', b.r0, b.r1 - b.r0 + 1, t.columns.slice(b.c0, b.c1 + 1).filter((x) => !x.formula));
      else this.app.recordCells(t, 'Edit Cell', [[e.row, c.id]]);
      if (as) {
        if (as.dataType !== c.dataType) t.setType(c, { dataType: as.dataType });
        c.format = as.format ? { ...as.format } : null;
      }
      if (fresh) t.addRows(1);
      if (!b) { t.setCell(e.row, c.id, v); return; }
      const cols = t.columns.slice(b.c0, b.c1 + 1).filter((x) => !x.formula), n = b.r1 - b.r0 + 1;
      let left = 0;
      for (const x of cols) {
        const got = SM.cells.stores(x, [text]);
        if (got.lost) left++; else t.setRange(x, b.r0, new Array(n).fill(got.values[0]));
      }
      t._changed('data', { columns: cols.map((x) => x.id) });
      SM.ui.toast(`${many(n * (cols.length - left), 'cell')} filled${left ? `; ${many(left, 'column')} of numbers left as ${left === 1 ? 'it was' : 'they were'}` : ''}`);
    }

    /* Undo for a few cells: their old values (Find's Replace). */
    recordEdit(t, label, cells) { this.app.recordCells(t, label, cells); }

    cancelEdit() {
      const e = this.editing;
      if (!e) return;
      this.editing = null;             // (first: the box loses the keyboard as it goes, which would store what is in it)
      e.input.remove();
    }

    // + Row: the line under the last row takes the keyboard; what is typed there adds the row
    _addRow() {
      const t = this.table;
      if (!t || !t.columns.length) { if (t) this.app.newColumn(); return; }
      this.goTo(t.nrows, 0);
      const c = t.columns.findIndex((x) => !x.formula);
      if (c >= 0) this.startEdit(t.nrows, c);
    }

    /* ---- keys ------------------------------------------------------------- */
    _move(dr, dc, { extend = false } = {}) {
      const t = this.table;
      if (!t || !t.columns.length) return;
      const from = extend ? this.end || this._cursor : this._cursor;
      // (one row past the last is the line of a new row: a step down goes there, a jump does not)
      const bottom = !extend && dr === 1 && dc === 0 ? t.nrows : Math.max(0, t.nrows - 1);
      const row = Math.max(0, Math.min(Math.max(bottom, extend || dc === 0 ? 0 : Math.min(from.row, t.nrows)), from.row + dr));
      const col = Math.max(0, Math.min(t.columns.length - 1, from.col + dc));
      if (extend && this._cursor.row < t.nrows) this.end = { row, col }; else this.cursor = { row, col };
      this.kind = 'cells';
      this._reveal(extend ? this.end : null);
      this._render();
    }

    // Tab: the next cell, after the last column the next row's first (and the new row's after the last)
    _tab(back) {
      const t = this.table, { row, col } = this._cursor, end = t.columns.length - 1;
      if (back ? col > 0 || row === 0 : col < end || row >= t.nrows) this._move(0, back ? -1 : 1);
      else this.goTo(row + (back ? -1 : 1), back ? end : 0);
    }

    // a cell in sight (the cursor's)
    _reveal(at = null) {
      const { row, col } = at || this._cursor;
      const s = this.scroller, y = row * ROW_H, top = this.top, room = s.clientHeight - this.headH;
      if (y < top) this.top = y;
      else if (y + ROW_H > top + room) this.top = y + ROW_H - room;
      if (!(col < this.x.length - 1)) return;
      const x = RHEAD_W + this.x[col], w = this.x[col + 1] - this.x[col];
      if (x < s.scrollLeft + RHEAD_W) s.scrollLeft = x - RHEAD_W;
      else if (x + w > s.scrollLeft + s.clientWidth) s.scrollLeft = Math.min(x - RHEAD_W, x + w - s.clientWidth);
    }

    _key(ev) {
      if (this.editing || !this.table || ev.defaultPrevented) return;
      const t = this.table;
      const mod = ev.metaKey || ev.ctrlKey;
      const k = ev.key, far = 1e9;
      const page = Math.max(1, Math.floor((this.scroller.clientHeight - this.headH) / ROW_H) - 1);
      const moves = {
        ArrowDown: [mod ? far : 1, 0], ArrowUp: [mod ? -far : -1, 0], ArrowRight: [0, mod ? far : 1], ArrowLeft: [0, mod ? -far : -1],
        PageDown: [page, 0], PageUp: [-page, 0], Home: [mod ? -far : 0, -far], End: [mod ? far : 0, far],
      };
      const altGr = !!(ev.getModifierState && ev.getModifierState('AltGraph'));
      if (moves[k] && !ev.altKey) { ev.preventDefault(); this._move(...moves[k], { extend: ev.shiftKey }); }
      else if (k === 'Tab') {
        // (Esc, then Tab, leaves the grid: the keyboard is not held in it)
        if (this.tabOut) return;
        ev.preventDefault();
        this._tab(ev.shiftKey);
      } else if (k === 'Escape') {
        if (this.end) { ev.preventDefault(); this.end = null; this._render(); } else this.tabOut = true;
        return;
      } else if (k === ' ' && ev.shiftKey && !mod) {
        const b = this.block;
        if (b) { ev.preventDefault(); this.kind = 'rows'; this.end = null; this._own = true; t.select(range(b.r0, b.r1)); this._own = false; }
      } else if (k === ' ' && ev.ctrlKey) {
        const b = this.block;
        if (b) { ev.preventDefault(); this.kind = 'cols'; this.end = null; this.colSel.clear(); for (let j = b.c0; j <= b.c1; j++) this.colSel.add(t.columns[j].id); this._chosen(); }
      } else if (k === 'Enter' || k === 'F2') { ev.preventDefault(); this.startEdit(this._cursor.row, this._cursor.col); }
      else if (k === 'Delete' || k === 'Backspace') { ev.preventDefault(); this.clearCells(); }
      else if (mod && (k === 'z' || k === 'Z')) { ev.preventDefault(); if (ev.shiftKey) this.app.redo(); else this.app.undo(); }
      else if (mod && (k === 'y' || k === 'Y')) { ev.preventDefault(); this.app.redo(); }
      else if (mod && (k === 'a' || k === 'A')) { ev.preventDefault(); this.kind = 'rows'; t.select(range(0, t.nrows - 1)); }
      else if (mod && (k === 'd' || k === 'D') && !ev.shiftKey && !ev.altKey) { ev.preventDefault(); this.fillDown(); }
      // a letter: alt makes letters on a Mac (alt+2 is @ on a Swedish keyboard), AltGr on the others
      else if (k.length === 1 && !ev.metaKey && (altGr || (!ev.ctrlKey && (!ev.altKey || MAC)))) { ev.preventDefault(); this.startEdit(this._cursor.row, this._cursor.col, k); }
      // an accent before its letter, or another way of writing: the editor takes it from here
      else if ((k === 'Dead' || k === 'Process') && !mod) this.startEdit(this._cursor.row, this._cursor.col, '');
      this.tabOut = false;
    }

    /* ---- clipboard --------------------------------------------------------
       What cut and clear work on, and copy and paste start from: the block;
       the selected rows, or columns, when those were selected last in the
       grid; the cell with the cursor. */
    _target() {
      const t = this.table, b = this._many();
      if (!t || !t.columns.length || !t.nrows) return null;
      if (b) return { kind: 'block', rows: range(b.r0, b.r1), cols: t.columns.slice(b.c0, b.c1 + 1) };
      if (this.kind === 'rows') { const rows = t.selectedRows(); if (rows.length) return { kind: 'rows', rows, cols: t.columns }; }
      if (this.kind === 'cols') { const cols = this.selectedColumns(); if (cols.length) return { kind: 'cols', rows: range(0, t.nrows - 1), cols }; }
      const { row, col } = this._cursor;
      return row < t.nrows ? { kind: 'cell', rows: [row], cols: [t.columns[col]] } : null;
    }

    // the cells to copy: the target; for a cell alone the rows and columns that are selected, if any
    _copied() {
      const t = this.table, at = this._target();
      if (!at || at.kind === 'block') return at;
      const rows = t.selectedRows(), cols = this.selectedColumns();
      if (rows.length || cols.length) return { kind: rows.length ? 'rows' : 'cols', rows: rows.length ? rows : range(0, t.nrows - 1), cols: cols.length ? cols : t.columns };
      return at;
    }

    // [the text, what to say of it]; whole rows and columns take their names along
    _textOf(from, names) {
      const n = from.rows.length, m = from.cols.length;
      return [SM.cells.text(this.table, from.rows, from.cols, { names }), `${many(n, 'row')} × ${many(m, 'column')}${names ? ', with the column names' : ''}`];
    }

    _copy(ev, cut = false, from = cut ? this._target() : this._copied()) {
      if (!this.table || this.editing || !from) return;
      const [s, says] = this._textOf(from, !cut && (from.kind === 'rows' || from.kind === 'cols'));
      ev.clipboardData.setData('text/plain', s);
      ev.preventDefault();
      if (cut) this._clear(from, 'Cut', `Cut ${says}`); else SM.ui.toast(`Copied ${says}`);
    }

    // where a paste would start, in words
    place() {
      const t = this.table, from = this._target(), b = this.block, c = (from && from.kind === 'cols' ? from.cols[0] : null) || t.columns[b ? b.c0 : this._cursor.col];
      const row = from && from.kind === 'rows' ? from.rows[0] : from && from.kind === 'cols' ? 0 : b ? b.r0 : this._cursor.row;
      return !c ? 'the first cell' : `${row < t.nrows ? `row ${row + 1}` : 'a new row'}${from && from.kind === 'rows' ? '' : ` of ${c.name}`}`;
    }

    // ctrl/⌘+C in the Columns panel: the selected columns, whatever block is selected here
    copyColumns(ev) {
      const t = this.table, cols = this.selectedColumns(), rows = t ? t.selectedRows() : [];
      if (cols.length && t.nrows) this._copy(ev, false, { kind: rows.length ? 'rows' : 'cols', rows: rows.length ? rows : range(0, t.nrows - 1), cols });
    }

    /* Copy and Cut from a menu: the page writes the clipboard itself. */
    copy({ names = null, from = this._copied() } = {}) {
      if (!from) { SM.ui.toast('No cells to copy'); return false; }
      const [s, says] = this._textOf(from, names != null ? names : from.kind === 'rows' || from.kind === 'cols');
      return SM.ui.toClipboard(s).then((ok) => { SM.ui.toast(ok ? `Copied ${says}` : 'The browser refused the copy: ctrl/⌘+C in the grid copies too', { error: !ok }); return ok; });
    }

    cut(from = this._target()) {
      if (!from) return false;
      const [s, says] = this._textOf(from, false);
      return SM.ui.toClipboard(s).then((ok) => { if (ok) this._clear(from, 'Cut', `Cut ${says}`); else SM.ui.toast('The browser refused the copy, so nothing was cut: ctrl/⌘+X in the grid cuts too', { error: true }); return ok; });
    }

    clearCells() {
      const from = this._target();
      if (from) this._clear(from, from.kind === 'cell' ? 'Clear Cell' : 'Clear Cells', null);
    }

    _clear(from, label, says) {
      const t = this.table, { rows, cols, kind } = from;
      const own = cols.filter((c) => !c.formula);
      if (!own.length) { SM.ui.toast(`${cols[0].name} is a formula column: its formula fills it`); return; }
      const r0 = rows[0], r1 = rows[rows.length - 1];
      let n = rows.length * own.length;
      if (r1 - r0 + 1 === rows.length) n = SM.cells.clear(t, r0, r1, own, this._undo(), label);
      else {
        // rows here and there
        this.app.recordBlock(t, label, r0, r1 - r0 + 1, own);
        for (const c of own) for (const r of rows) t.setRange(c, r, [c.isNumeric ? NaN : null]);
        t._changed('data', { columns: own.map((c) => c.id) });
      }
      if (says || kind !== 'cell') SM.ui.toast(`${says || `Cleared ${many(n, 'cell')}`}${kind === 'rows' ? '. The rows stay: Rows > Delete Selected Rows takes them away' : kind === 'cols' ? '. The columns stay: Cols > Delete Column takes them away' : ''}`);
    }

    _paste(ev) {
      const t = this.table;
      if (!t || this.editing) return;
      const text = ev.clipboardData.getData('text/plain');
      if (!text) return;
      ev.preventDefault();
      this.paste(text);
    }

    /* Copied cells into the table: from the block's first cell on, the first
       selected row's, or the top of the first selected column. */
    paste(text) {
      const t = this.table;
      const from = this._target(), b = this.block;
      const at = !from || from.kind === 'cell' ? { row: this._cursor.row, col: this._cursor.col }
        : from.kind === 'block' ? { row: b.r0, col: b.c0, rows: b.r1 - b.r0 + 1, cols: b.c1 - b.c0 + 1 }
          : { row: from.rows[0], col: t.colIndex(from.cols[0]), rows: from.kind === 'cols' ? t.nrows : 1, cols: from.kind === 'cols' ? from.cols.length : 1, once: true };
      const got = SM.cells.paste(t, at, text, this._undo());
      if (!got) return null;
      this.selectBlock(got.row, got.col, got.row + got.rows - 1, got.col + got.cols - 1);
      const added = [got.addedCols ? `${many(got.addedCols, 'column')} added` : ''].filter(Boolean).join(', ');
      if (got.whole) SM.ui.toast(`Pasted ${many(got.rows, 'row')} × ${many(got.cols, 'column')}${got.whole.header ? '; the first row is the column names' : ''}`);
      else {
        SM.ui.toast(`Pasted ${got.rows} × ${got.cols} cells at row ${got.row + 1}${added ? ` (${added})` : ''}${got.named ? '; the first line, the names of the columns, is left out' : ''}${got.skipped ? `; ${many(got.skipped, 'formula column')} left as ${got.skipped === 1 ? 'it is' : 'they are'}` : ''}${got.lost ? `; ${many(got.lost, 'cell')} with no number (${short(got.sample)}) ${got.lost === 1 ? 'is' : 'are'} missing` : ''}`, got.lost ? { ms: 7000 } : undefined);
      }
      return got;
    }
  }

  /* ---- helpers ------------------------------------------------------------ */
  // a place on a way of `from` pixels, on one of `to`: the ends as they are, the middle in proportion
  const share = (at, from, to) => (at <= LEVEL ? at : at >= from - LEVEL ? at - from + to : LEVEL + ((at - LEVEL) * (to - 2 * LEVEL)) / (from - 2 * LEVEL));
  const { many } = SM.cells;
  const range = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);
  const short = (s) => { const x = String(s).replace(/\s+/g, ' '); return x.length > 30 ? `${x.slice(0, 29)}…` : x; };
  const isDate = (c) => !!(c.format && /date/.test(c.format.kind || ''));
  const isClock = (c) => c.isNumeric && isTime(c.format);

  // what the grid writes in a cell
  function shownIn(c, r) {
    const v = SM.table.storedOf(c, r);
    return isMissing(v) ? '' : cellText(c, v);
  }

  // the faces the grid is written in, as a canvas takes them, and a text's width in one
  function faces(host) {
    // (a grid that is not in the page yet has no face of its own: the page's)
    const cs = getComputedStyle(host), size = parseFloat(cs.fontSize) || 12.5, family = cs.fontFamily || getComputedStyle(document.body).fontFamily;
    return { cell: `${size}px ${family}`, head: `600 ${size}px ${family}`, flag: `10px ${family}` };
  }
  let pen = null;
  function textWidth(s, face) {
    if (!pen) pen = document.createElement('canvas').getContext('2d');
    pen.font = face;
    return pen.measureText(s.replace(/\d/g, '0')).width;        // (the grid's digits are all as wide as a 0)
  }

  // what a block adds up to, in the bar's words
  function sumsText(cols, s) {
    const miss = s.missing ? `, ${s.missing.toLocaleString('en-US')} missing` : '', n = `N ${s.n.toLocaleString('en-US')}${miss}`;
    if (!s.n) return `${many(s.cells, 'cell')}, all missing`;
    if (s.kind === 'number') {
      // (six digits, and of a large number the whole of it: from a thousand million on fmt would write 1.2346e9)
      const f = (x) => { const big = Math.floor(Math.log10(Math.abs(x) || 1)); return big >= 9 && big < 15 && !Number.isInteger(x) ? fmt(x, { digits: Math.min(2, 14 - big) }) : fmt(x, { sig: Math.max(6, Math.min(15, big + 3)) }); };
      return `${n}, mean ${f(s.mean)}, sum ${f(s.sum)}, min ${f(s.min)}, max ${f(s.max)}`;
    }
    if (s.kind === 'date') return `${n}, from ${valueText(cols[0], s.min)} to ${valueText(cols[0], s.max)}`;
    if (s.kind === 'time') { const f = (x) => fmtTimeStat(x, cols[0].format); return `${n}, mean ${f(s.mean)}, sum ${f(s.sum)}, min ${f(s.min)}, max ${f(s.max)}`; }
    return n;
  }

  /* A value as the page shows it: its value label (Column Info) when it has
     one, otherwise in the column's format. For display only; valueText()
     is the value itself, as it is typed, copied and stored. */
  function cellText(c, v) {
    if (!c) return String(v);
    if (c.valueLabels) { const lab = SM.table.labelOf(c, v); if (lab != null) return lab; }
    return valueText(c, v);
  }

  function valueText(c, v) {
    if (c.isNumeric) {
      const f = c.format;
      if (f && (f.kind === 'date' || f.kind === 'datetime')) return formatDate(v, f.kind);
      if (isTime(f)) return fmtTime(v, f);
      if (f && f.kind === 'fixed' && f.digits != null) return fmt(v, { digits: f.digits });
      if (f && f.kind === 'percent') return `${fmt(100 * v, { sig: 6 })}%`;
      return SM.util.fmtAs(v, SM.util.digitsOf(c), { sig: 10 });
    }
    return String(v);
  }

  /* A number as its cell's editor opens with it: whole, where the grid shows
     it rounded, a time with the seconds that its column leaves out, and a
     date with its time of day where it has one. */
  function editText(c, v) {
    if (!c.isNumeric || !Number.isFinite(v)) return valueText(c, v);
    if (isDate(c)) return SM.io.cellText(c, v);
    if (isTime(c.format)) { const t = valueText(c, v); return SM.io.parseTime(t) === v ? t : timeText(v).replace('-', '−'); }
    if (c.format && c.format.kind === 'percent') return `${+(100 * v).toPrecision(15)}%`;
    return String(v);
  }

  /* What a text typed into a cell of column c stores, the other way round
     from valueText(): a number (a date as its number; NaN for no number),
     or the text. A decimal comma is a point, and digits may stand in threes
     (1 234,5; 1,234.5); with a percent sign it is a hundredth of itself
     (12.5% is 0.125; without the sign 12.5 is 12.5, in a column shown as
     percent too); ∞ and −∞ are the infinities, as the grid writes them; a
     date is one the calendar has, written so that it can be read in one way
     only (2025-12-31, 31 Dec 2025, 31/12/2025; not 01/02/2025); a time is
     one of the day (8:30, 08:30:15, 8:30 pm), or with its seconds any
     length of time (25:30:00, -00:30:00). */
  function typedValue(c, text) {
    const s = String(text == null ? '' : text).trim();
    if (!c.isNumeric) return s;
    if (isDate(c)) return s === '' ? NaN : SM.io.parseDate(s);
    if (isClock(c)) return SM.io.parseTime(s);
    if (/^[-+−]?∞$/.test(s)) return /^[-−]/.test(s) ? -Infinity : Infinity;
    const part = /%$/.test(s), bare = part ? s.slice(0, -1).trim() : s;
    let x = SM.table.toNumber(bare.replace(',', '.'));
    if (Number.isNaN(x) && SM.readText && /\d/.test(bare)) {
      const n = [SM.readText.number(bare, 'comma'), SM.readText.number(bare, 'point')].find((v) => typeof v === 'number' && !Number.isNaN(v));
      if (n !== undefined) x = n;
    }
    return part ? x / 100 : x;
  }

  // What a text that typedValue() cannot read is said to be, for a message.
  const notValue = (c) => (c && c.isNumeric && isDate(c) ? 'not a date (write 2024-03-01, or 2024-03-01 12:30)' : c && isClock(c) ? 'not a time (write 08:30, or 08:30:00)' : 'not a number');

  /* Values of column c typed as a list, with commas, semicolons or spaces
     between them: { values, wrong }. In a column of times each is a time of
     its own (8:30 pm is one), in one of dates a date (2024-03-01 12:30 is
     one, and with commas between them so is 1 Mar 2024), and wrong says
     which is none, for the dialog; what is no number is left out, as nothing
     else reads it. */
  function typedList(c, text) {
    const clock = !!c && isClock(c), dated = !!c && c.isNumeric && isDate(c), s = String(text == null ? '' : text).replace(/−/g, '-');
    const parts = (dated && /[,;\n]/.test(s) ? s.split(/[,;\n]/).map((p) => p.trim())
      : (clock ? s.replace(/\s+([ap])\.?\s?m\b\.?/gi, '$1m') : dated ? s.replace(/(\d{4}-\d\d-\d\d) +(?=\d\d?:\d\d)/g, '$1T') : s).split(/[,;\s]+/)).filter((p) => p !== '');
    const all = parts.map((p) => (clock ? SM.io.parseTime(p) : dated ? SM.io.parseDate(p) : Number(p)));
    const none = clock || dated ? all.findIndex((v) => !Number.isFinite(v)) : -1;
    return { values: all.filter(Number.isFinite), wrong: none < 0 ? null : `“${parts[none]}” is ${notValue(c)}` };
  }

  // The same values as such a list has them.
  const listText = (c, values) => (values || []).map((v) => (c && c.isNumeric && (isClock(c) || isDate(c)) ? editText(c, v) : String(v))).join(', ');

  SM.grid = Object.freeze({ Grid, cellText, valueText, editText, typedValue, notValue, typedList, listText, ROW_H });
}(typeof self !== 'undefined' ? self : this));

/* ==========================================================================
   PYLAB.HTML: THE VARIABLES VIEW

   PL.VariableView    a variable in a tab of its own: an array, a table, text,
                      a cell array or a struct, seen and changed as in a
                      spreadsheet. Only the cells in view are drawn, and
                      fetched by blocks from the engine (var_view), so a
                      variable of any size scrolls.
   PL.Grid            the grid under it: rows and columns that scroll, a
                      selection, a cell to type in. It knows nothing of the
                      engine: fetch() gives it blocks, its events say what
                      was done.

   In the view: arrows, Page and Home keys move, with Shift they select (as
   do a drag, and a press on a row's or a column's head); typing, F2 or a
   double-click changes a cell; Ctrl/⌘+C, X and V exchange cells with a
   spreadsheet, numbers with every digit they have and with either decimal
   sign; Delete empties; Ctrl/⌘+Z takes a change back. What is typed past
   the last row or column makes the variable grow. The rest is in the bar
   over the cells and in the menu of a right-click.

   What was done goes to the engine as one operation (var_edit in
   plab/vareditor.py); the desktop's Workspace follows from its answer.

   The cells are drawn anew at each move and the keyboard is in a text field
   over them, which is nothing to a screen reader: the grid says what the
   keys come to (Grid._tell).
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const U = PL.util;
  const { el, Emitter } = U;

  const HEAD = 46;               // the width of the rows' heads,
  const NUM = 84, WIDE = 158;    // of a column of numbers of five digits, and of all their digits,
  const MIN_W = 40, MAX_W = 420; // and what a column may be made
  const MAX_PX = 8000000;        // the browsers' limit to how tall or wide a scrolled thing may be (the least of them, halved)
  const BR = 64, BC = 24;        // a block: rows and columns
  const KEEP_BLOCKS = 160;
  const SPARE_R = 8, SPARE_C = 4;        // empty rows and columns past the last, to type in
  const SHEET = 1200, SHEET_R = 512;     // for paper: so wide at the most (made smaller to fit a sheet, it can still be read), so many rows
  const ON_PAPER = matchMedia('print');

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  /* Python answers when it has the time: at once as a rule, but not before a calculation that goes on is done. Something
     else may have been done by then, and an answer that went by what is chosen now would open or change the wrong cell.
     still(box), called as something is asked for, gives a function that says whether the answer is still waited for:
     nothing has been pressed since anywhere in the page (a key, the mouse, a finger), the box is in sight, and no
     program's window has taken the keyboard. */
  let pressed = 0;
  for (const kind of ['keydown', 'pointerdown']) window.addEventListener(kind, () => { pressed += 1; }, true);
  function still(box) {
    const was = pressed, had = document.activeElement;
    return () => {
      const has = document.activeElement;
      return pressed === was && box.getClientRects().length > 0 && (has === had || has === document.body || box.contains(has));
    };
  }

  /* ---- the grid --------------------------------------------------------------------- */
  class Grid extends Emitter {
    /* fetch(r0, c0, nr, nc) → a promise of { cells: [[text]], opens?, rowLabels? }.
       Events: 'select' (the selection changed), 'edit' (r, c, text), 'open' (r, c), 'begin' (r, c: the text to edit is
       asked for; call edit(text)), 'key' (event), 'menu' (event), 'paste' (text), 'head' (c: a column's head pressed twice). */
    constructor({ fetch, label }) {
      super();
      this.fetch = fetch;
      this.rows = this.cols = 0;
      this.over = new Map();             // a column's own width, where it is not the common one
      this.W = NUM;
      this.H = U.byTouch() ? 30 : 20;
      this.top = 0;                      // the first row and column in view, and how far they are scrolled past (px)
      this.left = 0;
      this.dy = this.dx = 0;
      this.blocks = new Map();           // 'row,column' of a block → { rev, data }
      this.asked = new Map();            // the same → the rev it is asked for
      this.rev = 0;
      this.at = { r: 0, c: 0 };          // the active cell, and the corner a selection started from
      this.from = { r: 0, c: 0 };
      this.whole = null;                 // 'rows', 'cols' or 'all': whole ones are selected
      this.editing = false;
      this.colHead = (c) => String(c + 1);
      this.rowHead = null;               // (r) → a text, else the row's number
      this.leftText = () => false;       // whether a column's cells stand at the left
      this.rowText = null;               // (r) and
      this.colText = null;               // (c) → a row's and a column's name as it is said, else its number
      this.editable = false;
      this.scroller = el('div', { class: 'pl-g-in' });
      this.ta = el('textarea', { class: 'pl-g-ta', rows: '1', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', 'aria-label': label || 'Cell' });
      this.ta.setAttribute('data-gramm', 'false');
      this.view = el('div', { class: 'pl-g-view' }, this.scroller, this.ta);
      this.size = el('div', { class: 'pl-g-size' }, this.view);
      this.el = el('div', { class: 'pl-g', tabindex: '-1', translate: 'no' }, this.size);
      this._wire();
      new ResizeObserver(() => { cancelAnimationFrame(this._rz); this._rz = requestAnimationFrame(() => { if (this.printed()) return; this._measure(); this.draw(); }); }).observe(this.el);
    }

    /* The variable as it is: its size, how its heads read. What was fetched before is shown until its new text is here. */
    set(m) {
      Object.assign(this, m);
      this.rev += 1;
      const maxR = Math.max(0, this.allRows() - 1), maxC = Math.max(0, this.allCols() - 1);
      for (const p of [this.at, this.from]) { p.r = clamp(p.r, 0, maxR); p.c = clamp(p.c, 0, maxC); }
      this._measure();
      this.draw();
      this._tell();
    }

    // the rows and columns shown: with some to type in past the last
    allRows() { return this.editable && !this.fixedRows ? Math.max(this.rows + SPARE_R, Math.ceil((this.el.clientHeight || 0) / this.H)) : this.rows; }
    allCols() { return this.editable && !this.fixedCols ? Math.max(this.cols + SPARE_C, Math.ceil(((this.el.clientWidth || 0) - HEAD) / this.W)) : this.cols; }

    /* ---- where things are ---- */
    width(c) { return this.over.get(c) ?? this.W; }

    x(c) {
      let x = c * this.W;
      for (const [k, w] of this.over) if (k < c) x += w - this.W;
      return x;
    }

    colAt(x) {
      let lo = 0, hi = Math.max(0, this.allCols() - 1);
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.x(mid) <= x) lo = mid; else hi = mid - 1; }
      return lo;
    }

    _measure() {
      const h = this.allRows() * this.H + this.H, w = this.x(this.allCols()) + this.head();
      this.tall = h > MAX_PX;
      this.broad = w > MAX_PX;
      this.size.style.height = `${Math.min(h, MAX_PX)}px`;
      this.size.style.width = `${Math.min(w, MAX_PX)}px`;
      this.vh = this.el.clientHeight;
      this.vw = this.el.clientWidth;
      this.view.style.height = `${this.vh}px`;
      this.view.style.width = `${this.vw}px`;
    }

    head() { return this.headW || HEAD; }
    fullRows() { return Math.max(1, Math.floor((this.vh - this.H) / this.H)); }

    /* What the frame's scroll says is in view. A variable too tall for the browser's own scrolling is scrolled by its share. */
    _fromScroll() {
      const s = this.el;
      if (this.tall) {
        const f = s.scrollTop / Math.max(1, MAX_PX - this.vh);
        this.top = Math.round(f * Math.max(0, this.allRows() - this.fullRows()));
        this.dy = 0;
      } else { this.top = Math.floor(s.scrollTop / this.H); this.dy = s.scrollTop - this.top * this.H; }
      if (this.broad) {
        const f = s.scrollLeft / Math.max(1, MAX_PX - this.vw);
        this.left = Math.round(f * Math.max(0, this.allCols() - 1));
        this.dx = 0;
      } else { this.left = this.colAt(s.scrollLeft); this.dx = s.scrollLeft - this.x(this.left); }
    }

    _toScroll() {
      const s = this.el;
      const t = this.tall ? this.top / Math.max(1, this.allRows() - this.fullRows()) * (MAX_PX - this.vh) : this.top * this.H + this.dy;
      const l = this.broad ? this.left / Math.max(1, this.allCols() - 1) * (MAX_PX - this.vw) : this.x(this.left) + this.dx;
      this._own = true;
      s.scrollTop = t;
      s.scrollLeft = l;
      this._ownAt = [s.scrollTop, s.scrollLeft];
      requestAnimationFrame(() => { this._own = false; });
    }

    /* The cell scrolled into view (its nearest edge). */
    reveal(r, c) {
      const rows = this.fullRows();
      if (r < this.top || (r === this.top && this.dy > 0)) { this.top = r; this.dy = 0; }
      else if (r >= this.top + rows) { this.top = r - rows + 1; this.dy = 0; }
      const room = this.vw - this.head();
      if (c < this.left || (c === this.left && this.dx > 0)) { this.left = c; this.dx = 0; }
      else if (this.x(c + 1) - this.x(this.left) - this.dx > room) {
        const want = this.x(c + 1) - room;
        if (this.width(c) >= room) { this.left = c; this.dx = 0; }
        else { this.left = this.colAt(want); this.dx = want - this.x(this.left); }
      }
      this._toScroll();
    }

    /* ---- the selection ---- */
    // { r0, r1, c0, c1 }, the ends left out
    sel() {
      const a = this.at, b = this.from;
      const s = { r0: Math.min(a.r, b.r), r1: Math.max(a.r, b.r) + 1, c0: Math.min(a.c, b.c), c1: Math.max(a.c, b.c) + 1 };
      if (this.whole === 'rows' || this.whole === 'all') { s.c0 = 0; s.c1 = Math.max(1, this.cols); }
      if (this.whole === 'cols' || this.whole === 'all') { s.r0 = 0; s.r1 = Math.max(1, this.rows); }
      return s;
    }

    select(r, c, extend = false, whole = null) {
      const maxR = Math.max(0, this.allRows() - 1), maxC = Math.max(0, this.allCols() - 1);
      this.at = { r: clamp(r, 0, maxR), c: clamp(c, 0, maxC) };
      if (!extend) this.from = { ...this.at };
      this.whole = whole;
      this.draw();
      this.emit('select');
      this._tell();
    }

    selectAll() {
      this.from = { r: 0, c: 0 };
      this.at = { r: 0, c: 0 };
      this.whole = 'all';
      this.draw();
      this.emit('select');
      this._tell();
    }

    /* ---- for a screen reader ---- */
    /* The cells are drawn anew at every move, and the keyboard is in the text field that lies over them: a reader hears
       nothing of either. So what the keys have come to is said: the cell's text, then what is new of its place; of
       several cells chosen, which they are. A change of the cell is said too; nothing while the keyboard is elsewhere, and
       then the next is told with all of its place, as it is after a cell that was changed before it had been told (_begun). */
    _tell() {
      clearTimeout(this._telling);
      this._telling = 0;
      if (!this.heard()) { this._said = null; return; }
      this._telling = setTimeout(() => this.tellNow(), 60);
    }

    _begun() { this.editing = true; if (this._telling) this._tell(); }

    tellNow() {
      clearTimeout(this._telling);
      this._telling = 0;
      if (!this.heard()) { this._said = null; return; }
      const { r, c } = this.at, s = this.sel(), was = this._said || {};
      const row = (i) => (this.rowText && this.rowText(i)) || `row ${i + 1}`, col = (i) => (this.colText && this.colText(i)) || `column ${i + 1}`;
      const span = (a, b, name, many) => (b - a === 1 ? name(a) : `${many} ${name(a).replace(/^(row|column) /, '')} to ${name(b - 1).replace(/^(row|column) /, '')}`);
      const out = r >= this.rows || c >= this.cols;
      const text = out ? '' : this.text(r, c);
      if (text === undefined) return;              // (said when it is here)
      const many = s.r1 - s.r0 > 1 || s.c1 - s.c0 > 1 || this.whole;
      const rows = span(s.r0, s.r1, row, 'rows'), cols = span(s.c0, s.c1, col, 'columns');
      const key = many ? `${rows}, ${cols}` : '';
      const now = this._said = { r, c, text, key };
      if (many) { if (key !== was.key) U.say(`${this.whole === 'all' ? 'All' : this.whole === 'rows' ? rows : this.whole === 'cols' ? cols : key} selected`); return; }
      const at = [now.r !== was.r || was.key ? row(r) : '', now.c !== was.c || was.key ? col(c) : ''].filter(Boolean);
      if (at.length || text !== was.text) U.say([`${text || (out ? 'past the end' : 'empty')}${!out && this.opens(r, c) ? ', F2 opens it' : ''}`, ...at].join(', '));
    }

    // whether the keys are here, at the cells
    heard() { return !this.editing && document.activeElement === this.ta; }

    /* ---- drawing ---- */
    _block(r, c) { return this.blocks.get(`${Math.floor(r / BR)},${Math.floor(c / BC)}`); }

    text(r, c) {
      const b = this._block(r, c);
      const row = b && b.data.cells && b.data.cells[r % BR];
      return row ? row[c % BC] : undefined;
    }

    opens(r, c) {
      const b = this._block(r, c);
      const row = b && b.data.opens && b.data.opens[r % BR];
      return !!(row && row[c % BC]);
    }

    label(r) {
      const b = this._block(r, this.left);
      const l = b && b.data.rowLabels;
      return l ? l[r % BR] : undefined;
    }

    /* The blocks in view that are not here (or are of the variable as it was) are asked for. */
    _want(r0, r1, c0, c1) {
      if (!this.rows || !this.cols) return;
      for (let i = Math.floor(r0 / BR); i * BR < Math.min(r1, this.rows); i++) {
        for (let j = Math.floor(c0 / BC); j * BC < Math.min(c1, this.cols); j++) {
          const k = `${i},${j}`;
          const have = this.blocks.get(k);
          if ((have && have.rev === this.rev) || this.asked.get(k) === this.rev) continue;
          const rev = this.rev;
          this.asked.set(k, rev);
          this.fetch(i * BR, j * BC, BR, BC).then((data) => {
            if (this.asked.get(k) === rev) this.asked.delete(k);
            if (!data || rev !== this.rev) return;
            this.blocks.delete(k);
            this.blocks.set(k, { rev, data });
            while (this.blocks.size > KEEP_BLOCKS) this.blocks.delete(this.blocks.keys().next().value);
            this.drawSoon();
            this._tell();
          }, () => this.asked.delete(k));
        }
      }
    }

    drawSoon() { if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this.draw(); }); }

    draw() {
      if (!this.vh || !this.vw || this.printed()) return;
      const R = this.allRows(), C = this.allCols(), H = this.H;
      this.top = clamp(this.top, 0, Math.max(0, R - 1));
      this.left = clamp(this.left, 0, Math.max(0, C - 1));
      const r1 = Math.min(R, this.top + Math.ceil((this.vh + this.dy) / H) + 1);
      let c1 = this.left, x = -this.dx;
      while (c1 < C && x < this.vw - this.head()) { x += this.width(c1); c1 += 1; }
      this._want(this.top, r1, this.left, c1);
      this.scroller.innerHTML = this._table(this.top, r1, this.left, c1);
      this.scroller.scrollTop = this.dy;
      this.scroller.scrollLeft = this.dx;
      this._placeTa();
    }

    // (the frame has the paper's size then, and not the view, but the table for paper is in it)
    printed() { return !!this.onPaper && ON_PAPER.matches; }

    /* For paper, where nothing scrolls: the cells that are here around the ones in view, as many as a sheet has room
       for; and the view again. */
    drawForPaper() {
      delete this.el.dataset.part;
      const here = (r, c) => { const b = this._block(r, c); return !!b && b.rev === this.rev; };
      let r0 = Math.min(this.top, this.rows), r1 = r0, c0 = Math.min(this.left, this.cols), c1 = c0, w = this.head();
      const at = c0;
      while (r1 < this.rows && r1 - r0 < SHEET_R && here(r1, at)) r1 += 1;
      while (r0 > 0 && r1 - r0 < SHEET_R && here(r0 - 1, at)) r0 -= 1;
      const fits = (c) => {
        if (c1 > c0 && w + this.width(c) > SHEET) return false;
        for (let r = r0; r < r1; r = (Math.floor(r / BR) + 1) * BR) if (!here(r, c)) return false;
        return true;
      };
      while (c1 < this.cols && fits(c1)) { w += this.width(c1); c1 += 1; }
      while (c0 > 0 && fits(c0 - 1)) { c0 -= 1; w += this.width(c0); }
      if (r1 === r0 || c1 === c0) return;
      this.onPaper = true;
      this.scroller.innerHTML = this._table(r0, r1, c0, c1, true);
      if (r1 - r0 < this.rows || c1 - c0 < this.cols) this.el.dataset.part = `rows ${r0 + 1} to ${r1}, columns ${c0 + 1} to ${c1}`;
    }

    drawForScreen() { this.onPaper = false; this.draw(); }

    /* These rows and columns (the ends left out) as a table. For paper its measures follow its letters, and those are as
       large as the sheet's width lets them be (cqw: a hundredth of the frame's). */
    _table(r0, r1, c0, c1, paper) {
      const len = paper ? (px) => `${(px / 12).toFixed(3)}em` : (px) => `${px}px`;
      const H = len(this.H), s = this.sel();
      const many = s.r1 - s.r0 > 1 || s.c1 - s.c0 > 1;
      let w = this.head(), cols = '';
      for (let c = c0; c < c1; c++) { w += this.width(c); cols += `<col style="width:${len(this.width(c))}">`; }
      let h = `<table aria-label="${esc(this.name || 'Cells')}" aria-rowcount="${this.rows}" aria-colcount="${this.cols}" style="width:${len(w)}${paper ? `;font-size:min(12px, ${(1200 / w).toFixed(4)}cqw)` : ''}"><colgroup><col style="width:${len(this.head())}">${cols}`;
      h += `</colgroup><thead><tr style="height:${H}"><th class="k${this.whole === 'all' ? ' h' : ''}" title="Select all">${esc(this.corner || '')}</th>`;
      for (let c = c0; c < c1; c++) {
        const out = c >= this.cols;
        const head = out ? { text: this.fixedCols ? '' : String(c + 1) } : this._head(c);
        h += `<th class="${out ? 'o ' : ''}${c >= s.c0 && c < s.c1 ? 'h' : ''}" aria-colindex="${c + 1}" data-c="${c}"${head.title ? ` title="${esc(head.title)}"` : ''}>${esc(head.text)}${head.small ? `<span class="pl-sr-in">, </span><small>${esc(head.small)}</small>` : ''}</th>`;
      }
      h += '</tr></thead><tbody>';
      for (let r = r0; r < r1; r++) {
        const outR = r >= this.rows;
        const lab = outR ? undefined : this.label(r);
        h += `<tr style="height:${H}" aria-rowindex="${r + 1}"><td role="rowheader" class="rh${outR ? ' o' : ''}${r >= s.r0 && r < s.r1 ? ' h' : ''}${lab !== undefined ? ' txt' : ''}" data-r="${r}">${lab !== undefined ? esc(lab) : r + 1}</td>`;
        for (let c = c0; c < c1; c++) {
          const out = outR || c >= this.cols;
          const t = out ? '' : this.text(r, c);
          const inSel = r >= s.r0 && r < s.r1 && c >= s.c0 && c < s.c1;
          const cls = `${out ? 'o ' : ''}${!out && this.leftText(c) ? 'txt ' : ''}${inSel && many ? 's ' : ''}${r === this.at.r && c === this.at.c ? 'a ' : ''}${!out && this.opens(r, c) ? 'op' : ''}`.trim();
          const long = t && t.length * 7.3 > this.width(c) - 12;
          h += `<td${cls ? ` class="${cls}"` : ''}${long ? ` title="${esc(t.slice(0, 400))}"` : ''}>${t === undefined ? '<i>…</i>' : esc(t.length > 300 ? `${t.slice(0, 300)}…` : t)}</td>`;
        }
        h += '</tr>';
      }
      return `${h}</tbody></table>`;
    }

    _head(c) { const h = this.colHead(c); return typeof h === 'string' ? { text: h } : h; }

    /* The text field lies over the active cell: seen while the cell is typed in, and out of sight else (it has the
       keyboard, so letters begin an edit, whatever keyboard or input method they come from). */
    _placeTa() {
      const x = this.head() + this.x(this.at.c) - this.x(this.left) - this.dx;
      const y = this.H + (this.at.r - this.top) * this.H - this.dy;
      const st = this.ta.style;
      st.left = `${clamp(x, 0, Math.max(0, this.vw - 8))}px`;
      st.top = `${clamp(y, 0, Math.max(0, this.vh - 8))}px`;
      if (this.editing) {
        const w = Math.max(this.width(this.at.c), Math.min(this.vw - x - 4, this.ta.value.length * 7.6 + 22));
        st.width = `${Math.max(40, w)}px`;
        st.height = `${Math.max(this.H, Math.min(this.H * 6, this.H * this.ta.value.split('\n').length))}px`;
      } else { st.width = '1px'; st.height = `${this.H}px`; }
    }

    /* A column as wide as its text in view needs. */
    fit(c) {
      const head = this._head(c);
      let n = head.text.length + 1 + (head.small ? head.small.length + 1 : 0);
      for (let r = this.top; r < Math.min(this.rows, this.top + this.fullRows() + 1); r++) n = Math.max(n, (this.text(r, c) || '').length);
      this.over.set(c, clamp(Math.round(n * 7.3) + 18, MIN_W, MAX_W));
      this._measure();
      this.draw();
    }

    /* ---- typing in a cell ---- */
    focus() { this.ta.focus({ preventScroll: true }); }

    begin() {
      if (this.editing || !this.editable) return;
      this.emit('begin', this.at.r, this.at.c);
    }

    // the text field over the cell, with this text in it
    edit(text, all = true) {
      this._begun();
      this.reveal(this.at.r, this.at.c);
      this.ta.value = text;
      this.el.classList.add('is-editing');
      this.draw();
      this.focus();
      if (all) this.ta.select(); else this.ta.setSelectionRange(text.length, text.length);
      this.emit('typing', text);
    }

    commit(dr = 0, dc = 0) {
      if (!this.editing) return;
      const { r, c } = this.at;
      const text = this.ta.value;
      this._endEdit();
      // (what was typed stands in the cell at once; the engine's own text of it follows)
      const b = this._block(r, c);
      if (b && b.data.cells[r % BR] && text.trim()) b.data.cells[r % BR][c % BC] = text;
      this.emit('edit', r, c, text);
      if (dr || dc) this.select(r + dr, c + dc);
      this.reveal(this.at.r, this.at.c);
      this.draw();
    }

    cancel() { if (this.editing) { this._endEdit(); this.draw(); this.emit('select'); this._said = null; this._tell(); } }

    _endEdit() {
      this.editing = false;
      this.ta.value = '';
      this.el.classList.remove('is-editing');
    }

    /* ---- the mouse, the finger and the keyboard ---- */
    _where(ev) {
      const r = this.view.getBoundingClientRect();
      const px = ev.clientX - r.left, py = ev.clientY - r.top;
      const c = px < this.head() ? -1 : this.colAt(px - this.head() + this.x(this.left) + this.dx);
      const row = py < this.H ? -1 : this.top + Math.floor((py - this.H + this.dy) / this.H);
      return { r: Math.min(row, this.allRows() - 1), c, px, py };
    }

    // the column whose right edge is at px (its head can be drawn wider), or -1
    _edge(px) {
      const x = px - this.head() + this.x(this.left) + this.dx;
      if (px < this.head()) return -1;
      const c = this.colAt(x + 5);
      if (c > 0 && Math.abs(this.x(c) - x) <= 5) return c - 1;
      return Math.abs(this.x(c + 1) - x) <= 5 ? c : -1;
    }

    _wire() {
      const s = this.el;
      s.addEventListener('scroll', () => {
        if (this._own && this._ownAt && s.scrollTop === this._ownAt[0] && s.scrollLeft === this._ownAt[1]) return;
        this._fromScroll();
        this.draw();
      });
      // a variable too tall for the browser's scrolling: the wheel goes by rows, not by its share of the whole
      s.addEventListener('wheel', (ev) => {
        if (!this.tall || ev.ctrlKey || !ev.deltaY) return;
        ev.preventDefault();
        this._wheel = (this._wheel || 0) + (ev.deltaMode === 1 ? ev.deltaY : ev.deltaY / this.H);
        const n = Math.trunc(this._wheel);
        if (!n) return;
        this._wheel -= n;
        this.top = clamp(this.top + n, 0, Math.max(0, this.allRows() - this.fullRows()));
        this._toScroll();
        this.draw();
      }, { passive: false });

      let drag = null;
      this.view.addEventListener('pointerdown', (ev) => {
        if (ev.target === this.ta && this.editing) return;
        if (ev.button !== 0 || (U.isMac && ev.ctrlKey)) return;
        const w = this._where(ev);
        if (ev.pointerType === 'touch') { drag = { touch: true, x: ev.clientX, y: ev.clientY, w }; return; }
        ev.preventDefault();
        if (this.editing) this.commit();
        const edge = w.r < 0 ? this._edge(w.px) : -1;
        // (two presses in one place are counted here: the cells are drawn anew by the first, so the browser's own
        // double-click never comes)
        const last = this._last;
        const twice = !!last && !ev.shiftKey && last.edge === edge && (edge >= 0 || (last.r === w.r && last.c === w.c)) && ev.timeStamp - last.t < 500;
        this._last = twice ? null : { edge, r: w.r, c: w.c, t: ev.timeStamp };
        if (edge >= 0) drag = { edge, x: ev.clientX, was: this.width(edge), twice };
        else {
          this._press(w, ev.shiftKey);
          drag = { w, whole: this.whole, twice };
        }
        this.view.setPointerCapture(ev.pointerId);
        this.focus();
      });
      this.view.addEventListener('pointermove', (ev) => {
        if (!drag) {
          const w = this._where(ev);
          this.view.style.cursor = w.r < 0 && this._edge(w.px) >= 0 ? 'col-resize' : '';
          return;
        }
        if (drag.touch) return;
        if (drag.twice) { if (Math.abs(ev.clientX - (drag.x ?? ev.clientX)) < 3) return; drag.twice = false; }
        if (drag.edge !== undefined) {
          this.over.set(drag.edge, clamp(drag.was + ev.clientX - drag.x, MIN_W, MAX_W));
          this._measure();
          this.drawSoon();
          return;
        }
        if (drag.whole === 'all') return;
        const w = this._where(ev);
        const r = clamp(w.r, 0, this.allRows() - 1), c = clamp(w.c, 0, this.allCols() - 1);
        if (r === this.at.r && c === this.at.c) return;
        this.at = { r, c };
        this.whole = drag.whole;
        // dragged past the edge, the grid follows
        if (w.py < this.H || w.py > this.vh - 4 || w.px < this.head() || w.px > this.vw - 4) this.reveal(r, c);
        this.drawSoon();
        this.emit('select');
      });
      const up = (ev) => {
        const d = drag;
        drag = null;
        if (d && d.twice && ev.type === 'pointerup') { if (d.edge !== undefined) this.fit(d.edge); else this._twice(d.w); return; }
        // a tap (a finger that did not scroll) picks a cell; the on-screen keyboard waits for a second one
        if (d && d.touch && ev.type === 'pointerup' && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 10) {
          if (this.editing) this.commit();
          const again = d.w.r >= 0 && d.w.c >= 0 && d.w.r === this.at.r && d.w.c === this.at.c && this._tapped && Date.now() - this._tapped < 450;
          this._tapped = Date.now();
          this._press(d.w, false);
          if (again) this._twice(d.w);
        }
      };
      this.view.addEventListener('pointerup', up);
      this.view.addEventListener('pointercancel', up);
      this.view.addEventListener('contextmenu', (ev) => {
        if (ev.target === this.ta && this.editing) return;
        ev.preventDefault();
        const w = this._where(ev);
        const q = this.sel();
        const inside = (w.r < 0 || (w.r >= q.r0 && w.r < q.r1)) && (w.c < 0 || (w.c >= q.c0 && w.c < q.c1));
        if (!inside || (w.r < 0 && !this.whole) || (w.c < 0 && !this.whole)) this._press(w, false);
        this.emit('menu', ev);
      });

      const ta = this.ta;
      ta.addEventListener('input', () => {
        if (this.editing) { this._placeTa(); this.emit('typing', ta.value); return; }
        // a letter typed with the cell only chosen begins the edit with it
        if (!this.editable) { ta.value = ''; return; }
        const text = ta.value;
        this.reveal(this.at.r, this.at.c);
        this._begun();
        this.el.classList.add('is-editing');
        this.draw();
        this.emit('typing', text);
      });
      ta.addEventListener('paste', (ev) => {
        if (this.editing) return;
        ev.preventDefault();
        this.emit('paste', ev.clipboardData ? ev.clipboardData.getData('text/plain') : '');
      });
      ta.addEventListener('blur', () => { if (this.editing) this.commit(); this.el.classList.remove('has-focus'); });
      ta.addEventListener('focus', () => { this.el.classList.add('has-focus'); this._said = null; this._tell(); });
      ta.addEventListener('keydown', (ev) => this._key(ev));
    }

    _press(w, extend) {
      if (w.r < 0 && w.c < 0) this.selectAll();
      else if (w.r < 0) this.select(extend && this.whole === 'cols' ? this.at.r : this.top, w.c, extend, 'cols');
      else if (w.c < 0) this.select(w.r, extend && this.whole === 'rows' ? this.at.c : this.left, extend, 'rows');
      else this.select(w.r, w.c, extend);
    }

    _twice(w) {
      if (w.r < 0 && w.c >= 0 && w.c < this.cols) { this.emit('head', w.c); return; }
      if (w.r < 0 || w.c < 0) return;
      if (this.opens(w.r, w.c)) this.emit('open', w.r, w.c);
      else this.begin();
    }

    _key(ev) {
      if (ev.isComposing) return;
      const mod = U.mod(ev), k = ev.key;
      const stop = () => { ev.preventDefault(); ev.stopPropagation(); };
      if (this.editing) {
        if (k === 'Enter' && !ev.altKey) { stop(); this.commit(ev.shiftKey ? -1 : 1, 0); }
        else if (k === 'Tab') { stop(); this._tabs = true; this.commit(0, ev.shiftKey ? -1 : 1); }
        else if (k === 'Escape') { stop(); this.cancel(); }
        else if (k === 'F2') stop();
        return;
      }
      const { r, c } = this.at;
      const lastR = Math.max(0, (mod ? this.rows : this.allRows()) - 1), lastC = Math.max(0, (mod ? this.cols : this.allCols()) - 1);
      const page = this.fullRows() - 1;
      const go = {
        ArrowUp: [mod ? 0 : r - 1, c], ArrowDown: [mod ? lastR : r + 1, c], ArrowLeft: [r, mod ? 0 : c - 1], ArrowRight: [r, mod ? lastC : c + 1],
        PageUp: [r - page, c], PageDown: [r + page, c], Home: [mod ? 0 : r, 0], End: [mod ? lastR : r, Math.max(0, this.cols - 1)],
      }[k];
      if (go && !ev.altKey) {
        stop();
        this._tabs = false;
        this.select(go[0], go[1], ev.shiftKey, ev.shiftKey ? this.whole : null);
        this.reveal(this.at.r, this.at.c);
        this.draw();
        return;
      }
      if (k === 'Enter' && !mod) { stop(); this.select(r + (ev.shiftKey ? -1 : 1), c); this.reveal(this.at.r, this.at.c); this.draw(); return; }
      // Tab goes on along the row while cells are being filled in, and leaves the grid else
      if (k === 'Tab' && this._tabs && !mod) { stop(); this.select(r, c + (ev.shiftKey ? -1 : 1)); this.reveal(this.at.r, this.at.c); this.draw(); return; }
      if (k === 'F2') { stop(); if (r < this.rows && c < this.cols && this.opens(r, c)) this.emit('open', r, c); else this.begin(); return; }
      if (mod && (k === 'a' || k === 'A')) { stop(); this.selectAll(); return; }
      this.emit('key', ev);
    }
  }

  /* ---- a variable in its tab ------------------------------------------------------------- */
  const NUMERIC = new Set(['double', 'single', 'int8', 'uint8', 'int16', 'uint16', 'int32', 'uint32', 'int64', 'uint64', 'logical', 'duration']);
  const PLOTS = [['plot', 'g_plot'], ['bar', 'g_bar'], ['area', 'g_area'], ['stairs', 'g_stairs'], ['stem', 'g_stem'], ['scatter', 'g_scatter'], ['histogram', 'g_hist'], ['pie', 'g_pie'],
    ['imagesc', 'g_image'], ['surf', 'g_surf'], ['contour', 'g_contour']];

  let views = 0;

  class VariableView {
    constructor(app, name) {
      this.app = app;
      this.name = name;
      this.page = [];
      this.long = !!U.store.get('varLong', false);
      this.comma = !!U.store.get('copyComma', false);
      this.kind = null;
      this.meta = null;
      this.id = `pl-var-${++views}`;
      this.lineOf = this.lineText = '';  // the cell whose text is in the line over the cells, and the whole of it (null: on its way)
      this.bar = el('div', { class: 'pl-varbar', role: 'toolbar', tabindex: '-1', 'aria-label': `${name}: actions` });
      this.line = el('div', { class: 'pl-varline' });
      this.body = el('div', { class: 'pl-varbody' });
      this.note = el('div', { class: 'pl-varnote', hidden: true });
      this.el = el('div', { class: 'pl-vargrid' }, this.bar, this.line, this.note, this.body);
      this._build();
      this.refresh();
    }

    focus() { if (this.grid && this.body.contains(this.grid.el)) this.grid.focus(); }

    /* The keyboard into the cells, or among the fields: opened just now, once they are here. */
    async takeKeys() {
      for (let r; r !== this.ready;) { r = this.ready; await r; }
      const a = document.activeElement, view = this.el.parentElement;
      if (a !== document.body && !view.contains(a)) return;                  // (the keys have gone elsewhere)
      if (this.kind === 'grid') this.grid.focus();
      else (this.kind === 'fields' ? this.list : this.what).focus({ preventScroll: true, focusVisible: true });
    }

    /* ---- the bar and the line under it ---- */
    _build() {
      const txt = (label, title, fn) => el('button', { class: 'pl-btn', type: 'button', title, 'aria-haspopup': label.endsWith('▾') ? 'menu' : null, onclick: (ev) => fn(ev.currentTarget) }, U.downLabel(label));
      const under = (b, items) => { const r = b.getBoundingClientRect(); U.menu(r.left, r.bottom + 2, items); };
      this.what = el('span', { class: 'what', tabindex: '-1' });
      this.pager = el('span', { class: 'pages', hidden: true });
      this.bUndo = U.iconBtn('undo', `Take the last change back (${U.modName}Z)`, () => this.step('undo'), { disabled: true });
      this.bRedo = U.iconBtn('redo', 'Make it again', () => this.step('redo'), { disabled: true });
      this.edits = [
        txt('Insert ▾', 'Rows and columns put in', (b) => under(b, this.insertItems())),
        txt('Delete ▾', 'Rows and columns taken out', (b) => under(b, this.deleteItems())),
        txt('Sort ▾', 'The rows in the order of the selected column', (b) => under(b, this.sortItems())),
        this.bTransp = txt('Transpose', 'Rows as columns', () => this.edit({ op: 'transpose' })),
      ];
      this.uses = [
        this.bPlot = txt('Plot ▾', 'A chart of the selected cells', (b) => under(b, this.plotItems())),
        txt('New variable', 'The selected cells as a variable of their own', () => this.part()),
      ];
      this.bCopy = txt('Copy ▾', 'The selected cells to the clipboard, for a spreadsheet or a program', (b) => under(b, this.copyItems()));
      this.bPaste = txt('Paste', `Cells from the clipboard, at the selected cell (${U.modName}V)`, () => this.pasteAsk());
      const long = el('input', { type: 'checkbox' });
      long.checked = this.long;
      long.addEventListener('change', () => { this.long = long.checked; U.store.set('varLong', this.long); this.widths = false; this.refresh(); });
      this.digits = el('label', { class: 'pl-check', title: 'Every number with all its digits' }, long, 'All digits');
      this.bar.append(this.what, this.pager, el('span', { class: 'sep' }), this.bUndo, this.bRedo, ...this.edits, el('span', { class: 'sep' }), ...this.uses,
        el('span', { class: 'sep' }), this.bCopy, this.bPaste, el('span', { class: 'gap' }), this.digits);
      // the active cell: its place, its whole text (which can be changed here too), and what the selection adds up to
      this.where = el('span', { class: 'where' });
      this.whole = el('input', { class: 'whole', type: 'text', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': 'The cell’s whole text' });
      this.sums = el('span', { class: 'sums' });
      this.line.append(this.where, this.whole, this.sums);
      this.whole.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); if (this.lineText !== null) this._typed(this.grid.at.r, this.grid.at.c, this.whole.value); this.grid.select(this.grid.at.r + 1, this.grid.at.c); this.grid.reveal(this.grid.at.r, this.grid.at.c); this.grid.draw(); this.grid.focus(); }
        if (ev.key === 'Escape') { ev.preventDefault(); this.grid.focus(); this._cell(); }
      });
    }

    /* A note over the cells: why something was not done, what a paste left out. It goes with the next thing done. */
    say(text, kind = 'err') {
      this.note.textContent = text || '';
      this.note.hidden = !text;
      U.say(text);
      this.note.className = `pl-varnote is-${kind}`;
    }

    /* ---- the variable as it is now ---- */
    refresh() { this.ready = this._refresh(); return this.ready; }

    async _refresh() {
      const seq = this._seq = (this._seq || 0) + 1;
      let v;
      const g = this.grid;
      // the block in view comes with it
      const r0 = g ? Math.floor(g.top / BR) * BR : 0, c0 = g ? Math.floor(g.left / BC) * BC : 0;
      try { v = await PL.engine.call('var_view', this.name, r0, c0, BR, BC, JSON.stringify(this._opts())); } catch (e) { return; }
      if (seq !== this._seq) return;
      this.meta = v;
      if (v.error) { this._plain([el('div', { class: 'pl-varhead' }, `${this.name}: ${v.error}`)]); this.what.textContent = this.name; this._buttons(); return; }
      this.what.replaceChildren(el('b', null, v.name), `  ${v.size} ${v.class}`);
      this._pages(v);
      if (v.kind === 'struct' || v.kind === 'object') this._fields(v);
      else this._grid(v, r0, c0);
      this._buttons();
    }

    _opts() { return { long: this.long, page: this.page }; }

    _plain(nodes) {
      this.kind = null;
      this.line.hidden = true;
      this.body.replaceChildren(...nodes);
    }

    _pages(v) {
      const p = v.pages || [];
      this.pager.hidden = !p.length;
      if (!p.length) { this.page = []; this._pagerKey = ''; return; }
      this.page = v.page;
      const key = p.join('×');
      if (this._pagerKey !== key) {
        this._pagerKey = key;
        this.pager.replaceChildren('page', ...p.map((n, k) => {
          const inp = el('input', { type: 'number', min: '1', max: String(n), 'aria-label': `Subscript ${k + 3}` });
          inp.addEventListener('change', () => { const x = clamp(Math.round(Number(inp.value)) || 1, 1, n); inp.value = String(x); this.page[k] = x; this.refresh(); });
          return el('span', null, inp, `of ${n}`);
        }));
      }
      this.pager.querySelectorAll('input').forEach((inp, k) => { if (document.activeElement !== inp) inp.value = String(this.page[k]); });
    }

    _buttons() {
      const v = this.meta || {};
      const grid = !!this.grid && this.kind === 'grid' && !v.error;
      const can = grid && !!v.editable;
      this.bUndo.disabled = !v.undo;
      this.bRedo.disabled = !v.redo;
      for (const b of this.edits) b.hidden = !can;
      this.bTransp.hidden = !can || v.kind === 'table' || !!(v.pages && v.pages.length) || v.class === 'char';
      for (const b of this.uses) b.hidden = !grid;
      this.bPlot.hidden = !grid || !!v.text || v.kind === 'structarray';
      this.bCopy.hidden = !grid;
      this.bPaste.hidden = !can;
      this.digits.hidden = !grid || (!!v.text && v.class !== 'cell') || v.kind === 'structarray' || v.kind === 'table';
      this.can = can;
      this._lock();
    }

    // (the line can be typed in where the cell can, once the cell's whole text is there)
    _lock() { this.whole.readOnly = !this.can || this.lineText === null; }

    _grid(v, r0, c0) {
      if (!this.grid) {
        const g = this.grid = new Grid({
          fetch: (r, c, nr, nc) => PL.engine.call('var_view', this.name, r, c, nr, nc, JSON.stringify(this._opts())).then((b) => (b.error ? null : b)) });
        g.on('select', () => this._cell());
        g.on('typing', (t) => { this.whole.value = t; if (this.lineText === null) { this.lineText = ''; this._lock(); } });
        g.on('edit', (r, c, t) => this._typed(r, c, t));
        g.on('begin', async (r, c) => {
          const may = still(g.el);
          const x = await PL.engine.call('var_cell', this.name, r, c, JSON.stringify(this.page)).catch(() => null);
          // (a letter typed meanwhile has begun the edit itself)
          if (x && may() && !g.editing && g.at.r === r && g.at.c === c) g.edit(x.text || '');
        });
        g.on('open', (r, c) => this.app.openVariable(this.element(r, c), U.byKeys()));
        g.on('head', (c) => { if (this.meta.kind === 'table') this.app.openVariable(this.field(this.meta.fields[c])); });
        g.on('paste', (t) => this.paste(t));
        g.on('menu', (ev) => U.menu(ev.clientX, ev.clientY, this.menuItems()));
        g.on('key', (ev) => this._key(ev));
      }
      const g = this.grid;
      if (this.kind !== 'grid') { this.kind = 'grid'; this.line.hidden = false; this.body.replaceChildren(g.el); }
      const table = v.kind === 'table', recs = v.kind === 'structarray';
      g.colHead = table ? (c) => ({ text: v.fields[c], small: v.fieldClasses[c], title: `${v.fields[c]}: ${v.fieldClasses[c]}. Press twice to open it` }) : recs ? (c) => v.fields[c] : (c) => (v.class === 'char' ? 'text' : String(c + 1));
      g.leftText = table ? (c) => !NUMERIC.has(v.fieldClasses[c]) : () => recs || !!v.text;
      g.corner = table ? v.rowHead || '' : '';
      g.name = `${this.name}, ${v.size.replace(/[×x]/g, ' by ')} ${v.class}`;
      g.ta.setAttribute('aria-label', g.name);
      g.colText = table || recs ? (c) => v.fields[c] : v.class === 'char' ? () => ' ' : null;
      g.rowText = (r) => { const l = g.label(r); return l === undefined ? '' : l; };
      g.headW = Math.max(HEAD, String(v.rows).length * 8 + 20, v.rowLabels ? 104 : 0);
      g.W = this.long && !v.text ? WIDE : v.text || recs ? 120 : NUM;
      g.set({ rows: v.rows, cols: v.cols, editable: !!v.editable, fixedCols: table || recs || v.class === 'char', fixedRows: recs });
      g.blocks.set(`${r0 / BR},${c0 / BC}`, { rev: g.rev, data: v });
      // columns of text as wide as their first rows need
      if (!this.widths && (v.text || table || recs) && v.cells.length) { this.widths = true; g.over.clear(); g.vh && Array.from({ length: Math.min(v.cols, BC) }, (_, c) => g.fit(c)); }
      else if (!this.widths) { this.widths = true; g.over.clear(); }
      g._measure();
      g.draw();
      this._cell();
    }

    /* A struct (or an object): its fields, one a row; a value that one cell can hold is changed here. By the keys: Up and
       Down go through the fields, Enter changes one, or opens it. The box round them has the keyboard, and keeps it when
       they are drawn anew. */
    _fields(v) {
      if (!this.list) {
        this.list = el('div', { class: 'pl-varscroll', role: 'grid', tabindex: '0' });
        this.list.addEventListener('keydown', (ev) => {
          if (ev.target !== this.list || !this.rows.length || ev.altKey || ev.ctrlKey || ev.metaKey) return;
          const n = this.rows.length, i = this.rows.findIndex((r) => r.name === this.fieldAt);
          const to = { ArrowDown: Math.min(n - 1, i + 1), ArrowUp: Math.max(0, i - 1), Home: 0, End: n - 1 }[ev.key];
          if (to !== undefined) { ev.preventDefault(); this.fieldAt = this.rows[to].name; this._fieldMark(true); }
          else if ((ev.key === 'Enter' || ev.key === 'F2') && i >= 0 && this.rows[i].act) { ev.preventDefault(); this.rows[i].act(); }
        });
        this.list.addEventListener('focus', () => { if (this.rows.length && !this.rows.some((r) => r.name === this.fieldAt)) this.fieldAt = this.rows[0].name; this._fieldMark(); });
      }
      const box = this.list;
      box.setAttribute('aria-label', `${v.name}, ${v.size.replace(/[×x]/g, ' by ')} ${v.class}, its fields`);
      const t = el('table', { class: 'pl-varfields', role: 'presentation' }, el('thead', null, el('tr', { role: 'row' }, ['Field', 'Value', 'Size', 'Class'].map((h) => el('th', { role: 'columnheader' }, h)))));
      const b = el('tbody');
      this.rows = v.fields.map((f, i) => {
        const name = el('td', { role: 'gridcell', class: `txt${f.open ? ' open' : ''}` }, f.name);
        const q = this.field(f.name);
        const open = f.open && q ? () => this.app.openVariable(q, U.byKeys()) : null;
        if (open) name.addEventListener('click', open);
        const val = el('td', { role: 'gridcell', class: `txt${f.edit ? ' can' : ''}`, title: f.edit ? 'Press twice to change it' : null }, f.value);
        const act = f.edit ? () => this._fieldEdit(val, f) : open;
        if (act) val.addEventListener('dblclick', act);
        const tr = el('tr', { role: 'row', id: `${this.id}-${i}` }, name, val, el('td', { role: 'gridcell', class: 'txt' }, f.size || ''), el('td', { role: 'gridcell', class: 'txt' }, f.class || ''));
        b.append(tr);
        return { name: f.name, tr, act };
      });
      t.append(b);
      box.replaceChildren(t);
      this._fieldMark();
      if (this.kind !== 'fields') this._plain([box]);
      this.kind = 'fields';
    }

    // the field that the keys are at
    _fieldMark(show) {
      const at = this.rows.find((r) => r.name === this.fieldAt);
      for (const r of this.rows) r.tr.classList.toggle('is-at', r === at);
      U.atRow(this.list, at ? at.tr : null);
      if (at && show) at.tr.scrollIntoView({ block: 'nearest' });
    }

    async _fieldEdit(td, f) {
      const byKeys = document.activeElement === this.list, may = still(this.list);
      const x = await PL.engine.call('var_cell', this.name, 0, f.name).catch(() => null);
      if (!x || x.error || !may()) return;
      const input = el('input', { type: 'text', value: x.text, spellcheck: 'false', 'aria-label': f.name });
      td.replaceChildren(input);
      input.focus();
      input.select();
      let over = false;      // (the edit ends once: Enter and Escape take the field away, which is a blur too)
      const done = (save) => {
        if (over) return;
        over = true;
        td.textContent = f.value;
        if (byKeys && (!document.activeElement || document.activeElement === document.body)) this.list.focus({ preventScroll: true, focusVisible: true });
        if (save && input.value !== x.text) this.edit({ op: 'set', r: 0, c: f.name, text: input.value });
      };
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); done(true); }
        if (ev.key === 'Escape') { ev.preventDefault(); done(false); }
      });
      input.addEventListener('blur', () => done(true));
    }

    /* ---- the active cell and the selection ---- */
    // a field of this variable as an expression: by its name, or quoted, s.('…'), when that is no name (a name never becomes code)
    field(f) { const q = U.isName(f) ? f : U.mstr(f) && `(${U.mstr(f)})`; return q ? `${this.name}.${q}` : null; }

    element(r, c) {
      const v = this.meta;
      if (v.kind === 'structarray') return `${this.name}(${r + 1}).${v.fields[c]}`;
      const p = this.page.map((k) => `,${k}`).join('');
      return v.class === 'cell' ? `${this.name}{${r + 1},${c + 1}${p}}` : `${this.name}(${r + 1},${c + 1}${p})`;
    }

    /* The selected cells as an expression of the language: A(2:4,1), T.flow(1:3), A when all of it is. */
    expression() {
      const v = this.meta, s = this.grid.sel();
      const r1 = Math.min(s.r1, v.rows), c1 = Math.min(s.c1, v.cols);
      if (s.r0 >= r1 || s.c0 >= c1) return null;
      const one = (a, b, n) => (a === 0 && b === n ? ':' : b - a === 1 ? String(a + 1) : `${a + 1}:${b}`);
      const R = one(s.r0, r1, v.rows), C = one(s.c0, c1, v.cols);
      if (v.kind === 'table') {
        if (c1 - s.c0 === 1) { const f = this.field(v.fields[s.c0]); return R === ':' ? f : `${f}(${R})`; }
        return `${this.name}{${R},${C}}`;
      }
      const p = this.page.map((k) => `,${k}`).join('');
      return R === ':' && C === ':' && !p ? this.name : `${this.name}(${R},${C}${p})`;
    }

    _cell() {
      const g = this.grid, v = this.meta;
      if (!g || !v || this.kind !== 'grid') return;
      const { r, c } = g.at;
      const inside = r < v.rows && c < v.cols;
      const s = g.sel();
      const n = Math.max(0, Math.min(s.r1, v.rows) - s.r0) * Math.max(0, Math.min(s.c1, v.cols) - s.c0);
      this.where.textContent = v.kind === 'table' && inside ? `${v.fields[c]}(${r + 1})` : v.class === 'char' ? `row ${r + 1}` : `(${r + 1}, ${c + 1}${this.page.map((k) => `, ${k}`).join('')})`;
      clearTimeout(this._cellTimer);
      this.sums.textContent = '';
      // The line has the cell's text as it is drawn until the whole of it is here, and is not typed in before that: the text
      // of the cell before stood there else, and was entered in this one. What somebody is typing is left alone.
      const at = `${r},${c},${this.page}`, typing = g.editing || (this.lineOf === at && document.activeElement === this.whole);
      if (!typing && (this.lineOf !== at || this.whole.value !== this.lineText)) {
        this.whole.value = (inside && g.text(r, c)) || '';
        this.lineOf = at;
        this.lineText = inside ? null : '';
        this._lock();
      }
      const seq = this._cseq = (this._cseq || 0) + 1;
      this._cellTimer = setTimeout(async () => {
        if (inside && !g.editing) {
          const x = await PL.engine.call('var_cell', this.name, r, c, JSON.stringify(this.page)).catch(() => null);
          if (seq !== this._cseq || !x || g.editing || (this.lineText !== null && document.activeElement === this.whole)) return;
          this.whole.value = x.text || '';
          this.lineText = this.whole.value;
          this._lock();
        }
        if (n > 1) {
          const q = await PL.engine.call('var_stats', this.name, JSON.stringify({ ...s, page: this.page })).catch(() => null);
          if (seq !== this._cseq || !q) return;
          this.sums.textContent = q.text;
          if (g.heard()) { g.tellNow(); U.say(q.text.replace(/ {2,}/g, ', ')); }      // (which cells first)
        }
      }, 70);
    }

    /* ---- what is done to it ---- */
    _typed(r, c, text) {
      // (nothing typed over a number leaves it; text is emptied so)
      const v = this.meta;
      const words = v.text || (v.kind === 'table' && !NUMERIC.has(v.fieldClasses[c]));
      if (!text.trim() && !words) { this.refresh(); return; }
      if (this.grid.text(r, c) === undefined && !text) return;
      this.edit({ op: 'set', r, c, text });
    }

    async edit(op) {
      if (PL.engine.busy && !this.app.debug) { this.say('A program is running: the variable can be changed when it has ended.'); this.refresh(); return null; }
      this.say('');
      let res;
      try { res = await PL.engine.call('var_edit', this.name, JSON.stringify({ page: this.page, ...op })); } catch (e) { res = { error: e.message }; }
      if (res.error) { this.say(res.error); await this.refresh(); return null; }
      if (res.note) this.say(res.note, 'note');
      if (res.ws) this.app.ws.update(res.ws);
      this.app.refreshVariableViews();
      return res;
    }

    async step(op) {
      const res = await this.edit({ op });
      if (res) U.say(op === 'undo' ? 'The last change is taken back' : 'The change is made again');
      return res;
    }

    async part() {
      const s = this.grid.sel();
      const res = await this.edit({ op: 'part', ...s });
      if (res && res.made) this.app.openVariable(res.made, U.byKeys());
    }

    async paste(text) {
      const s = this.grid.sel(), may = still(this.grid.el);
      if (!text) { this.say('There is no text on the clipboard.'); return; }
      const res = await this.edit({ op: 'paste', r: s.r0, c: s.c0, nr: s.r1 - s.r0, nc: s.c1 - s.c0, text });
      if (!res || !res.size || !may()) return;
      // what was pasted is the selection, unless somebody has gone on to another cell
      const g = this.grid;
      g.from = { r: s.r0, c: s.c0 };
      g.at = { r: s.r0 + res.size[0] - 1, c: s.c0 + res.size[1] - 1 };
      g.whole = null;
      g.drawSoon();
      this._cell();
    }

    async pasteAsk() {
      let text;
      try { text = await navigator.clipboard.readText(); } catch (e) { this.say(`The browser did not let the page read the clipboard: click a cell and press ${U.modName}V.`); return; }
      this.paste(text);
      this.grid.focus();
    }

    /* The selection to the clipboard. The text is handed over as a promise, so the key pressed still counts as the
       person's own when the engine has written it. */
    async copy(o = {}) {
      const v = this.meta, s = this.grid.sel();
      const ask = PL.engine.call('var_text', this.name, JSON.stringify({ ...s, page: this.page, comma: this.comma && !o.code, ...o }));
      const text = ask.then((r) => { if (r.error) throw new Error(r.error); return r.text; });
      const n = Math.max(0, Math.min(s.r1, v.rows) - s.r0) * Math.max(0, Math.min(s.c1, v.cols) - s.c0);
      try {
        if (window.ClipboardItem && navigator.clipboard.write) {
          await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then((t) => new Blob([t], { type: 'text/plain' })) })]);
        } else await navigator.clipboard.writeText(await text);
        this.say('');
        U.toast(`${n} cell${n === 1 ? '' : 's'} copied${o.code ? ' as code' : ''}.`, 1500);
        return true;
      } catch (e) {
        const why = await text.then(() => 'The browser did not let the page write to the clipboard.', (x) => x.message);
        this.say(why);
        return false;
      }
    }

    plot(fn) {
      const v = this.meta, s = this.grid.sel(), x = this.expression();
      if (!x) return;
      if (fn === 'scatter') {
        if (Math.min(s.c1, v.cols) - s.c0 !== 2) { this.say('scatter takes two columns: select them first.'); return; }
        const col = (k) => { const g = this.grid; const keep = [g.at, g.from, g.whole]; g.from = { r: s.r0, c: k }; g.at = { r: Math.min(s.r1, v.rows) - 1, c: k }; g.whole = null; const e = this.expression(); [g.at, g.from, g.whole] = keep; return e; };
        this.app.runCommand(`scatter(${col(s.c0)}, ${col(s.c0 + 1)})`);
        return;
      }
      this.app.runCommand(`${fn}(${x})`);
    }

    /* ---- menus ---- */
    _lines(what) {
      const s = this.grid.sel();
      return what === 'rows' ? s.r1 - s.r0 : s.c1 - s.c0;
    }

    insertItems() {
      const s = this.grid.sel(), v = this.meta, nr = s.r1 - s.r0, nc = s.c1 - s.c0;
      const say = (n, w) => (n === 1 ? w : `${n} ${w}s`);
      const oneCol = v.kind === 'table' || v.class === 'char';
      return [
        { label: `Insert ${say(nr, 'row')} above`, action: () => this.edit({ op: 'insrows', at: s.r0, n: nr }) },
        { label: `Insert ${say(nr, 'row')} below`, action: () => this.edit({ op: 'insrows', at: s.r1, n: nr }) },
        ...(oneCol ? [] : [
          { label: `Insert ${say(nc, 'column')} to the left`, action: () => this.edit({ op: 'inscols', at: s.c0, n: nc }) },
          { label: `Insert ${say(nc, 'column')} to the right`, action: () => this.edit({ op: 'inscols', at: s.c1, n: nc }) }]),
      ];
    }

    deleteItems() {
      const s = this.grid.sel(), v = this.meta;
      const nr = Math.max(0, Math.min(s.r1, v.rows) - s.r0), nc = Math.max(0, Math.min(s.c1, v.cols) - s.c0);
      const which = (n, a, w) => (n === 1 ? `${w} ${a + 1}` : `${w}s ${a + 1} to ${a + n}`);
      return [
        { label: `Delete ${which(nr, s.r0, 'row')}`, disabled: !nr, action: () => this.edit({ op: 'delrows', ...s }) },
        v.class === 'char' ? null : { label: v.kind === 'table' && nc === 1 ? `Delete the variable ${v.fields[s.c0]}` : `Delete ${which(nc, s.c0, v.kind === 'table' ? 'variable' : 'column')}`, disabled: !nc, action: () => this.edit({ op: 'delcols', ...s }) },
        '-',
        { label: 'Empty the selected cells', kbd: 'Del', disabled: !nr || !nc, action: () => this.edit({ op: 'empty', ...s }) },
      ];
    }

    sortItems() {
      const v = this.meta, c = Math.min(this.grid.at.c, v.cols - 1);
      const by = v.kind === 'table' ? v.fields[c] : v.rows === 1 ? 'value' : `column ${c + 1}`;
      return [
        { label: `Sort by ${by}, smallest first`, disabled: v.cols < 1, action: () => this.edit({ op: 'sort', c }) },
        { label: `Sort by ${by}, largest first`, disabled: v.cols < 1, action: () => this.edit({ op: 'sort', c, desc: true }) },
      ];
    }

    plotItems() { return [{ heading: this.expression() ? 'Selected cells' : 'No cell selected' }, ...PLOTS.map(([fn]) => ({ label: fn, disabled: !this.expression(), action: () => this.plot(fn) }))]; }

    copyItems() {
      return [
        { label: 'Copy', kbd: `${U.modName}C`, action: () => this.copy() },
        this.meta.kind === 'table' ? { label: 'Copy with the variables’ names', action: () => this.copy({ heads: true }) } : null,
        { label: 'Copy as code', title: '[1 2; 3 4], to paste into a program', action: () => this.copy({ code: true }) },
        '-',
        { label: 'Numbers with a decimal comma', checked: this.comma, title: 'For a spreadsheet that writes 3,14', action: () => { this.comma = !this.comma; U.store.set('copyComma', this.comma); } },
      ];
    }

    menuItems() {
      const v = this.meta, g = this.grid, s = g.sel();
      const at = g.at, inside = at.r < v.rows && at.c < v.cols;
      const opens = inside && g.opens(at.r, at.c);
      return [
        opens ? { label: `Open ${this.element(at.r, at.c)}`, action: () => this.app.openVariable(this.element(at.r, at.c)) } : null,
        v.kind === 'table' && s.c1 - s.c0 === 1 && s.c0 < v.cols ? { label: `Open ${v.fields[s.c0]}`, action: () => this.app.openVariable(this.field(v.fields[s.c0])) } : null,
        v.editable && !opens ? { label: 'Change the cell', kbd: 'F2', action: () => { g.focus(); g.begin(); } } : null,
        '-',
        { label: 'Copy', kbd: `${U.modName}C`, action: () => this.copy() },
        v.editable ? { label: 'Cut', kbd: `${U.modName}X`, action: () => this.cut() } : null,
        v.editable ? { label: 'Paste', kbd: `${U.modName}V`, action: () => this.pasteAsk() } : null,
        ...(v.editable ? ['-', ...this.insertItems(), ...this.deleteItems().filter((x) => x && x !== '-'), '-', ...this.sortItems()] : []),
        '-',
        { label: 'New variable from the selected cells', disabled: !this.expression(), action: () => this.part() },
        !v.text && v.kind !== 'structarray' ? { label: 'Plot the selected cells', disabled: !this.expression(), action: () => this.plot('plot') } : null,
      ];
    }

    // (the cells chosen now: the copy takes its time)
    async cut() { const what = { ...this.grid.sel(), page: [...this.page] }; if (await this.copy()) this.edit({ op: 'empty', ...what }); }

    _key(ev) {
      const mod = U.mod(ev), k = ev.key.toLowerCase();
      const v = this.meta;
      const take = (fn) => { ev.preventDefault(); ev.stopPropagation(); fn(); };
      if (mod && !ev.altKey && k === 'c') take(() => this.copy());
      else if (mod && !ev.altKey && k === 'x' && v.editable) take(() => this.cut());
      else if (mod && !ev.altKey && k === 'z') take(() => this.step(ev.shiftKey ? 'redo' : 'undo'));
      else if (!U.isMac && ev.ctrlKey && k === 'y') take(() => this.step('redo'));
      else if ((ev.key === 'Delete' || ev.key === 'Backspace') && v.editable) take(() => this.edit({ op: 'empty', ...this.grid.sel() }));
    }
  }

  PL.Grid = Grid;
  PL.VariableView = VariableView;
})(window);

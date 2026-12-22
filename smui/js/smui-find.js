/* ==========================================================================
   SMUI.HTML: FIND IN A DATA TABLE

   Edit > Find… (ctrl/⌘+F while a table is in front) opens a line under the
   grid's bar: the text to find, how many cells hold it, Previous and Next,
   and Select Rows, which selects every row with a match, so that they light
   up in the graphs and can be excluded, subset or labeled as any selection.

   The grid draws only the rows in view, so the browser's own Find sees a
   screenful; this one looks through every cell, as the grid shows it: a
   value label, a date or a rounded number as written there (and a labelled
   value by its stored value too). Missing cells match nothing. With columns
   selected, only those are searched.

   The search goes row by row from the top, a slice at a time, so that a
   large table does not hold the page; what is found so far is counted and
   marked at once. The matches are kept up to 200,000 cells (the rows with a
   match are all kept). A change of the table or of the selected columns
   searches again, and leaves the cursor where it is: only what is typed in
   the line, and Next and Previous, move it. Those two go from where the
   cursor stands, which may be a cell clicked since the last match.

     SM.find.open(grid)      the line, opened on a grid (its Finder)
     grid.finder             a grid's Finder, once opened: hit(row, column)
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { el } = SM.util;
  const { isMissing } = SM.table;

  const MAX_MATCHES = 200000;
  const SLICE_MS = 12;
  const MEMO = 50000;

  class Finder {
    constructor(grid) {
      this.grid = grid;
      this.active = false;
      this.matchers = new Map();      // column id -> (row) => whether its cell matches
      this.rows = [];                 // the matches, in reading order: row,
      this.cols = [];                 // and column (its place in the table)
      this.hitRows = [];              // every row with a match
      this.total = 0;                 // matches counted (kept or not)
      this.scanning = false;
      this.input = el('input', { type: 'search', class: 'sm-find-input', placeholder: 'Find in the table', 'aria-label': 'Find in the table', autocomplete: 'off', spellcheck: 'false' });
      this.count = el('span', { class: 'sm-find-count', role: 'status' });
      const btn = (text, label, fn) => { const b = el('button', { type: 'button', class: 'sm-btn small', text, 'aria-label': label }); b.addEventListener('click', fn); return b; };
      this.prevBtn = btn('↑', 'Previous match', () => this.step(-1));
      this.nextBtn = btn('↓', 'Next match', () => this.step(1));
      this.selBtn = btn('Select Rows', 'Select the rows with a match', () => this.selectRows());
      const check = (text, fn) => { const i = el('input', { type: 'checkbox' }); i.addEventListener('change', fn); return [el('label', { class: 'sm-find-opt' }, i, text), i]; };
      const [caseLab, caseBox] = check('Match case', () => this.scan());
      const [wholeLab, wholeBox] = check('Whole cell', () => this.scan());
      this.caseBox = caseBox;
      this.wholeBox = wholeBox;
      this.bar = el('div', { class: 'sm-find', role: 'search', hidden: true },
        this.input, this.prevBtn, this.nextBtn, this.count, this.selBtn, caseLab, wholeLab,
        el('span', { class: 'sm-spacer' }), typeof KvotInfo !== 'undefined' ? KvotInfo.slot('grid:find') : null,
        btn('×', 'Close Find', () => this.close()));
      this.bar.lastChild.classList.add('sm-find-x');
      grid.bar.after(this.bar);
      this.input.addEventListener('input', () => { clearTimeout(this._typed); this._typed = setTimeout(() => this.scan(), 120); });
      this.input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); clearTimeout(this._typed); if (this.q !== this.input.value) this.scan(); else this.step(ev.shiftKey ? -1 : 1); }
        else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); this.close(); }
      });
      this.bar.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !ev.defaultPrevented) { ev.preventDefault(); this.close(); } });
      // a change of the table, or of the columns looked in, searches again
      // (until it has, what is found is of the table as it was: stale)
      const again = SM.util.debounce(() => { if (this.active && this.stale) this.scan({ keep: true }); }, 200);
      this._again = () => { this.stale = true; again(); };
      grid.app.on('columnselection', () => { if (this.active && grid.app.grid === grid) this._again(); });
    }

    open() {
      const g = this.grid;
      if (!g.table) return;
      if (!this.active) {
        this.active = true;
        this.bar.hidden = false;
        this.bar.parentElement.classList.add('has-find');
        this.off = g.table.on('data', () => this._again());
        this.table = g.table;
        this.scan();
      }
      this.input.focus({ preventScroll: true });
      this.input.select();
    }

    close() {
      if (!this.active) return;
      this.active = false;
      this._stop();
      if (this.off) this.off();
      this.off = null;
      this.bar.hidden = true;
      this.bar.parentElement.classList.remove('has-find');
      this.matchers = new Map();
      this.rows = []; this.cols = []; this.hitRows = []; this.total = 0;
      this.grid.refresh();
      this.grid.scroller.focus({ preventScroll: true });
    }

    // whether the cell of a row in a column is a match (the grid marks those in view)
    hit(row, c) {
      const m = this.matchers.get(c.id);
      return m ? m(row) : false;
    }

    _stop() { clearTimeout(this._timer); this._timer = null; this.scanning = false; }

    _matcher(c, needle, opts) {
      const test = (text) => { const s = opts.case ? text : text.toLowerCase(); return opts.whole ? s === needle : s.includes(needle); };
      const memo = new Map();
      const { cellText, valueText } = SM.grid;
      return (i) => {
        const code = c.coded && c.coded[i] !== undefined ? c.coded[i] : undefined;
        const v = code !== undefined ? code : c.values[i];
        if (code === undefined && isMissing(v)) return false;
        let r = memo.get(v);
        if (r === undefined) {
          r = test(cellText(c, v)) || (c.valueLabels ? test(valueText(c, v)) : false);
          if (memo.size < MEMO) memo.set(v, r);
        }
        return r;
      };
    }

    /* Search again, from the top. What was typed takes the cursor to the
       first match at or after where it stands (the first of all where none
       is); with keep, for a table or a choice of columns that changed, the
       cursor stays where it is. */
    scan({ keep = false } = {}) {
      const g = this.grid, t = g.table;
      this._stop();
      this.stale = false;
      if (this.table !== t) { if (this.off) this.off(); this.off = t ? t.on('data', () => this._again()) : null; this.table = t; }
      this.q = this.input.value;
      this.matchers = new Map();
      this.rows = []; this.cols = []; this.hitRows = []; this.total = 0;
      if (!t || this.q === '') { this._say(); g.refresh(); return; }
      const opts = { case: this.caseBox.checked, whole: this.wholeBox.checked };
      const needle = opts.case ? this.q : this.q.toLowerCase();
      const sel = g.selectedColumns();
      this.scope = sel.length ? sel.length : 0;
      const idx = [];
      t.columns.forEach((c, j) => { if (sel.length && !sel.includes(c)) return; idx.push(j); this.matchers.set(c.id, this._matcher(c, needle, opts)); });
      const ms = idx.map((j) => this.matchers.get(t.columns[j].id));
      let i = 0;
      this.scanning = true;
      this.done = 0;
      const slice = () => {
        const t0 = performance.now();
        while (i < t.nrows) {
          let any = false;
          for (let k = 0; k < idx.length; k++) {
            if (!ms[k](i)) continue;
            any = true;
            this.total++;
            if (this.rows.length < MAX_MATCHES) { this.rows.push(i); this.cols.push(idx[k]); }
          }
          if (any) this.hitRows.push(i);
          i++;
          if ((i & 127) === 0 && performance.now() - t0 > SLICE_MS) break;
        }
        this.done = i;
        if (i < t.nrows) { this._say(); this._timer = setTimeout(slice, 0); return; }
        this.scanning = false;
        if (!keep && this.rows.length) this._go(this._place() % this.rows.length);
        else { this._say(); g.refresh(); }
      };
      slice();
      if (this.scanning) g.refresh();
    }

    // where the cursor stands among the matches (they are in reading order):
    // the place of the first match at or after it, their number where none is
    _place() {
      const { row, col } = this.grid.cursor;
      let lo = 0, hi = this.rows.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (this.rows[mid] < row || (this.rows[mid] === row && this.cols[mid] < col)) lo = mid + 1; else hi = mid;
      }
      return lo;
    }

    _onMatch(k) {
      const c = this.grid.cursor;
      return k < this.rows.length && this.rows[k] === c.row && this.cols[k] === c.col;
    }

    // the match the cursor is on (its place among them), or -1
    get at() { const k = this._place(); return this._onMatch(k) ? k : -1; }

    // the cursor to a match, in view
    _go(k) {
      const g = this.grid;
      g.cursor = { row: this.rows[k], col: this.cols[k] };
      g._reveal();
      this._say();
      g.refresh();
    }

    // what is found, of the table as it is now: false while a search is under way
    _fresh() {
      if (this.stale) this.scan({ keep: true });
      return !this.scanning;
    }

    step(d) {
      if (!this._fresh() || !this.rows.length) return;
      // from where the cursor stands: on a match, the one after or before it;
      // elsewhere, the first after it or the last before it
      const n = this.rows.length, k = this._place();
      this._go(d > 0 ? (this._onMatch(k) ? k + 1 : k) % n : (k - 1 + n) % n);
    }

    selectRows() {
      const t = this.grid.table;
      if (!t || !this._fresh() || !this.hitRows.length) return;
      t.select(this.hitRows);
      SM.ui.toast(`Selected ${this.hitRows.length.toLocaleString('en-US')} row${this.hitRows.length === 1 ? '' : 's'} with ${this.q}`);
    }

    // the count, and which of the matches the cursor is on (the grid calls it as the cursor moves)
    _say() {
      const n = this.total, kept = this.rows.length, at = this.at;
      const where = this.scope ? ` of ${this.scope} selected column${this.scope === 1 ? '' : 's'}` : '';
      let text = '';
      if (this.q === '' || !this.grid.table) text = '';
      else if (this.scanning) text = `Searching… ${Math.floor((100 * this.done) / Math.max(1, this.grid.table.nrows))}%`;
      else if (!n) text = `No cell${where ? ` ${where.trim()}` : ''} has it`;
      else text = `${at < 0 ? '' : `${(at + 1).toLocaleString('en-US')} of `}${kept < n ? `the first ${kept.toLocaleString('en-US')} of ${n.toLocaleString('en-US')}` : n.toLocaleString('en-US')} cell${n === 1 ? '' : 's'}${where}, in ${this.hitRows.length.toLocaleString('en-US')} row${this.hitRows.length === 1 ? '' : 's'}`;
      if (this.count.textContent !== text) this.count.textContent = text;
      this.count.classList.toggle('is-none', !this.scanning && this.q !== '' && !n);
      const off = this.scanning || !kept;
      this.prevBtn.disabled = off; this.nextBtn.disabled = off; this.selBtn.disabled = off;
    }
  }

  function open(grid) {
    if (!grid || !grid.table) return null;
    if (!grid.finder) grid.finder = new Finder(grid);
    grid.finder.open();
    return grid.finder;
  }

  SM.commands.register({
    menu: 'Edit', label: 'Find…', order: 140, key: 'ctrl F',
    enabled: (app) => !!app.current,
    action: (app) => { app.showTab(app.tabOf(app.current)); open(app.grid); },
    about: 'Finds text in the cells of the current table: how many cells hold it, Previous and Next, and Select Rows for every row with a match. ctrl/⌘+F opens it while a table is in front.',
    topics: {
      'grid:find': {
        kicker: 'The grid', title: 'Find',
        lead: 'Looks through every cell of the table for the text typed, as the grid shows the cells: a number as it is written there, a date as a date, a value label as the label (and by its stored value too). Capital and small letters count as the same unless Match case is ticked.',
        sections: [
          { heading: 'Using it', list: [
            'Type, and the cursor goes to the first cell with the text at or after where it stood; every match in view is marked.',
            '**↓** and **↑** (Enter and shift+Enter in the box) go to the next and the previous match from where the cursor stands, around the ends. The line says which of the matches the cursor is on.',
            'A change of the table, or of the columns selected, is looked through again shortly, and the cursor stays where it is.',
            '**Select Rows** selects every row with a match, in place of the selection: the rows light up in the graphs, and the Rows menu excludes, hides, labels or subsets them.',
            'Escape, or ×, closes the line; the cursor stays on the match.',
          ] },
          { heading: 'Choices', choices: [
            ['Match case', 'Capital and small letters must be as typed.'],
            ['Whole cell', 'The cell must be the text and nothing else: 12 finds 12 and not 120 or 3.12.'],
          ] },
          { heading: 'Where it looks', text: 'In every column, or only in the selected ones when columns are selected (click a heading; shift and ctrl/⌘ add). Missing cells match nothing: Rows > Row Selection > Select Where… finds those, and compares numbers as numbers. The count is of cells; a table with more than 200,000 matching cells steps through the first 200,000, and Select Rows still takes every row.' },
        ],
        more: { label: 'Data tables', id: 'help-tables' },
      },
    },
  });

  // ctrl/⌘+F with a table in front: this Find (the browser's own sees only
  // the rows drawn). Pressed again in the box, it is the browser's.
  document.addEventListener('keydown', (ev) => {
    if (ev.defaultPrevented || !(ev.ctrlKey || ev.metaKey) || ev.altKey || ev.shiftKey || String(ev.key).toLowerCase() !== 'f') return;
    const app = SM.app;
    const tab = app && app.activeTab;
    if (!tab || tab.kind !== 'table' || document.querySelector('.sm-modal-back')) return;
    const t = ev.target;
    if (t && t.closest && t.closest('.sm-find, input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
    const grid = app.grids.get(tab.table.id);
    if (!grid) return;
    ev.preventDefault();
    open(grid);
  });

  SM.find = Object.freeze({ open, Finder, MAX_MATCHES });
}(typeof self !== 'undefined' ? self : this));

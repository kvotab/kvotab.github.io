/* ==========================================================================
   SMUI.HTML: FIND AND REPLACE IN A DATA TABLE

   Edit > Find… (ctrl/⌘+F while a table is in front) opens a line under the
   grid's bar: the text to find, how many cells hold it, Previous and Next,
   and Select Rows, which selects every row with a match, so that they light
   up in the graphs and can be excluded, subset or labeled as any selection.

   The grid draws only the rows in view, so the browser's own Find sees a
   screenful; this one looks through every cell, as the grid shows it: a
   value label, a date, a time or a rounded number as written there (and a
   labelled value by its stored value too). Missing cells match nothing.
   With columns selected, only those are searched.

   The search goes row by row from the top, a slice at a time, so that a
   large table does not hold the page; what is found so far is counted and
   marked at once. The matches are kept up to 200,000 cells (the rows with a
   match are all kept). A change of the table or of the selected columns
   searches again, and leaves the cursor where it is: only what is typed in
   the line, and Next and Previous, move it. Those two go from where the
   cursor stands, which may be a cell clicked since the last match.

   Replace (Replace ▾ in the line, or Edit > Replace…) shows a second
   line: the text to put in the place of what is found, Replace for the
   cell the cursor is on (and on to the next match) and Replace All for
   every cell with a match, in one step of Undo. The text worked on is a
   cell's stored value as the grid's editor writes it, and what it becomes
   is stored as if typed (SM.grid.typedValue): a number in a numeric
   column, a date in a date column, a time in one of times. A cell that
   would then hold none, a formula column's cell, and a cell where the text
   stands in its value label only are left as they are, and counted.

     SM.find.open(grid, { replace })   the line, opened on a grid (its Finder)
     grid.finder                       a grid's Finder, once opened: hit(row, column)
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { el } = SM.util;
  const { isMissing } = SM.table;

  const MAX_MATCHES = 200000;
  const SLICE_MS = 12;
  const MEMO = 50000;
  const CELLS_UNDO = 20000;       // Replace All: more cells than this are undone by a copy of the table

  // a typed hyphen is the minus sign the grid writes a negative number with
  const hyphen = (s) => s.replace(/−/g, '-');
  const literal = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const plural = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

  // why Replace leaves a cell as it is
  const WHY = {
    formula: (n) => `${plural(n, 'cell', 'cells')} of a formula column`,
    label: (n) => `${plural(n, 'cell', 'cells')} with the text in a value label only`,
    number: (n) => `${plural(n, 'cell', 'cells')} that would hold no number`,
    date: (n) => `${plural(n, 'cell', 'cells')} that would hold no date`,
    time: (n) => `${plural(n, 'cell', 'cells')} that would hold no time`,
  };
  const WHY_ONE = { formula: 'a formula column fills itself', label: 'the text is in its value label only (Column Info has the labels)', number: 'it would hold no number', date: 'it would hold no date', time: 'it would hold no time' };
  const kindOf = (c) => (c.format && /date/.test(c.format.kind || '') ? 'date' : SM.util.isTime(c.format) ? 'time' : 'number');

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
      // Replace: a second line, shown when asked for
      this.withInput = el('input', { type: 'text', class: 'sm-find-input sm-find-with', placeholder: 'Replace with', 'aria-label': 'Replace with', autocomplete: 'off', spellcheck: 'false' });
      this.repBtn = btn('Replace', 'Replace in the cell the cursor is on, and go to the next match', () => this.replace());
      this.allBtn = btn('Replace All', 'Replace in every cell with a match', () => this.replaceAll());
      this.rep = el('div', { class: 'sm-find-rep', hidden: true }, this.withInput, this.repBtn, this.allBtn);
      this.repToggle = btn('Replace ▾', 'Replace: show or hide its line', () => this.showReplace(this.rep.hidden));
      this.repToggle.classList.add('sm-find-more');
      this.repToggle.setAttribute('aria-expanded', 'false');
      const x = btn('×', 'Close Find', () => this.close());
      x.classList.add('sm-find-x');
      this.bar = el('div', { class: 'sm-find', role: 'search', hidden: true },
        this.input, this.prevBtn, this.nextBtn, this.count, this.selBtn, caseLab, wholeLab, this.repToggle,
        el('span', { class: 'sm-spacer' }), typeof KvotInfo !== 'undefined' ? KvotInfo.slot('grid:find') : null, x, this.rep);
      grid.bar.after(this.bar);
      this.withInput.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); this.replace(); } });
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

    open({ replace = false } = {}) {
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
      if (replace) this.showReplace(true, { focus: false });
      // (asked to replace with something to find already typed: the keyboard goes to what to put there)
      const field = replace && this.input.value !== '' ? this.withInput : this.input;
      field.focus({ preventScroll: true });
      field.select();
    }

    // the second line, shown or hidden
    showReplace(on, { focus = true } = {}) {
      this.rep.hidden = !on;
      this.repToggle.setAttribute('aria-expanded', String(!!on));
      this.repToggle.textContent = on ? 'Replace ▴' : 'Replace ▾';
      if (focus) (on ? this.withInput : this.input).focus({ preventScroll: true });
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
      // (in a numeric column a typed hyphen finds the grid's minus sign)
      const as = c.isNumeric ? hyphen : (x) => x;
      const want = as(needle);
      const test = (text) => { const s = as(opts.case ? text : text.toLowerCase()); return opts.whole ? s === want : s.includes(want); };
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
       cursor stays where it is. `then` runs once all of it is looked
       through, in place of either. */
    scan({ keep = false, then = null } = {}) {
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
      this.opts = { ...opts, needle };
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
        if (then) then();
        else if (!keep && this.rows.length) this._go(this._place() % this.rows.length);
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

    // the cursor to the first match after a cell (around the end), or nowhere when none is left
    _goAfter(row, col) {
      const n = this.rows.length;
      if (!n) { this._say(); this.grid.refresh(); return; }
      let lo = 0, hi = n;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (this.rows[mid] < row || (this.rows[mid] === row && this.cols[mid] <= col)) lo = mid + 1; else hi = mid;
      }
      this._go(lo % n);
    }

    /* ---- Replace -------------------------------------------------------------
       What Replace makes of the cell of row i in column c: { value } to
       store, { same: true } where nothing would change, or { left } with why
       the cell is left as it is. The text worked on is the stored value as
       the grid's editor writes it; what it becomes is stored as if typed. */
    _replacement(c, i) {
      if (c.formula) return { left: 'formula' };
      const o = this.opts, put = this.withInput.value;
      const stored = SM.table.storedOf(c, i);
      const as = c.isNumeric ? hyphen : (x) => x;
      const text = isMissing(stored) ? '' : as(SM.grid.valueText(c, stored));
      const hay = o.case ? text : text.toLowerCase();
      const needle = as(o.needle);
      let out;
      if (o.whole) {
        if (hay !== needle) return { left: 'label' };
        out = put;
      } else {
        if (!needle || !hay.includes(needle)) return { left: 'label' };
        if (hay.length === text.length) {
          // every place it stands, as found: a place in the folded text is the place in the text
          out = '';
          let at = 0;
          for (let k = hay.indexOf(needle); k >= 0; k = hay.indexOf(needle, at)) { out += text.slice(at, k) + put; at = k + needle.length; }
          out += text.slice(at);
        } else out = text.replace(new RegExp(literal(as(this.q)), o.case ? 'gu' : 'giu'), () => put);
      }
      if (out === text) return { same: true };
      const v = SM.grid.typedValue(c, out);
      if (c.isNumeric && out.trim() !== '' && Number.isNaN(v)) return { left: kindOf(c) };
      const same = c.isNumeric ? (Number.isNaN(stored) && Number.isNaN(v)) || stored === v : (stored ?? '') === (v ?? '');
      return same ? { same: true } : { value: v };
    }

    // what is found is of what stands in the line now; false while a search is under way
    _current() {
      clearTimeout(this._typed);
      const typed = this.q !== this.input.value;
      if (typed) this.scan();
      return { typed, ready: this._fresh() };
    }

    /* Replace in the cell the cursor is on, and go on to the next match.
       With the cursor on no match (or something typed since the last
       search) it goes to a match first: the next press replaces in it. */
    replace() {
      const g = this.grid, t = g.table;
      if (!t) return;
      const now = this._current();
      if (!now.ready || now.typed || !this.rows.length) return;
      const k = this._place();
      if (!this._onMatch(k)) { this._go(k % this.rows.length); return; }
      const row = this.rows[k], col = this.cols[k], c = t.columns[col];
      const r = this._replacement(c, row);
      if (r.left) SM.ui.toast(`${c.name}, row ${row + 1}, is left as it is: ${WHY_ONE[r.left]}`);
      if (r.value === undefined) { this._goAfter(row, col); return; }
      g.recordEdit(t, 'Replace', [[row, c.id]]);
      t.setCell(row, c.id, r.value);
      // the table as it is now is looked through, and the cursor goes on from the cell
      this.scan({ keep: true, then: () => this._goAfter(row, col) });
    }

    /* Replace in every cell with a match (those past the 200,000 stepped
       through as well): one step of Undo, and a note of how many cells
       changed and how many were left as they are. The cursor stays. */
    replaceAll() {
      const g = this.grid, t = g.table;
      if (!t || !this._current().ready || !this.total) return;
      const changes = [];             // [row, column, value]
      const left = { formula: 0, label: 0, number: 0, date: 0, time: 0 };
      const each = (row, c) => {
        const r = this._replacement(c, row);
        if (r.left) left[r.left]++;
        else if (r.value !== undefined) changes.push([row, c, r.value]);
      };
      if (this.rows.length === this.total) for (let k = 0; k < this.rows.length; k++) each(this.rows[k], t.columns[this.cols[k]]);
      else {
        const cols = t.columns.filter((c) => this.matchers.has(c.id));
        for (let i = 0; i < t.nrows; i++) for (const c of cols) if (this.matchers.get(c.id)(i)) each(i, c);
      }
      const why = Object.keys(left).filter((k) => left[k]).map((k) => WHY[k](left[k])).join(', ');
      const n = changes.length;
      if (!n) { SM.ui.toast(why ? `Nothing replaced. Left as they are: ${why}` : 'Nothing replaced: the cells hold that already'); return; }
      const large = t.nrows * Math.max(1, t.columns.length) > 4e6;      // (no copy of a table that large is kept)
      if (n > CELLS_UNDO && !large) g.app.record(t, 'Replace All');
      else g.recordEdit(t, 'Replace All', changes.map(([row, c]) => [row, c.id]));
      for (const [row, c, v] of changes) t.setCell(row, c.id, v, { silent: true });
      t._changed('data', { replaced: true });
      this.scan({ keep: true });
      SM.ui.toast(`Replaced in ${plural(n, 'cell', 'cells')}${why ? `. Left as they are: ${why}` : ''}`);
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
      this.repBtn.disabled = off; this.allBtn.disabled = off;
    }
  }

  function open(grid, opts) {
    if (!grid || !grid.table) return null;
    if (!grid.finder) grid.finder = new Finder(grid);
    grid.finder.open(opts);
    return grid.finder;
  }

  SM.commands.register({
    menu: 'Edit', label: 'Find…', order: 140, key: 'ctrl F',
    enabled: (app) => !!app.current,
    action: (app) => { app.showTab(app.tabOf(app.current)); open(app.grid); },
    about: 'Finds text in the cells of the current table: how many cells hold it, Previous and Next, and Select Rows for every row with a match. ctrl/⌘+F opens it while a table is in front. Replace ▾ in its line shows the line to replace with.',
    topics: {
      'grid:find': {
        kicker: 'The grid', title: 'Find',
        lead: 'Looks through every cell of the table for the text typed, as the grid shows the cells: a number as it is written there, a date as a date, a time as a time, a value label as the label (and by its stored value too). Capital and small letters count as the same unless Match case is ticked.',
        sections: [
          { heading: 'Using it', list: [
            'Type, and the cursor goes to the first cell with the text at or after where it stood; every match in view is marked.',
            '**↓** and **↑** (Enter and shift+Enter in the box) go to the next and the previous match from where the cursor stands, around the ends. The line says which of the matches the cursor is on.',
            'A change of the table, or of the columns selected, is looked through again shortly, and the cursor stays where it is.',
            '**Select Rows** selects every row with a match, in place of the selection: the rows light up in the graphs, and the Rows menu excludes, hides, labels or subsets them.',
            'Escape, or ×, closes the line; the cursor stays on the match.',
          ] },
          { heading: 'Replacing', list: [
            '**Replace ▾** in the line, or Edit > Replace…, shows a second line with a box for what to put in the place of the text found.',
            '**Replace** changes the cell the cursor is on and goes to the next match; Enter in the Replace with box does the same. With the cursor on no match it goes to one first, and the next press changes it.',
            '**Replace All** changes every cell with a match, as one step of Edit > Undo, and says how many cells changed.',
            'The text is replaced at every place it stands in a cell. With **Whole cell** ticked the cell becomes the new text and nothing else. An empty Replace with box takes the text away, and a cell left with nothing is missing: find 999 with Whole cell ticked and replace it with nothing, and every 999 is missing.',
            'What a cell becomes is stored as if it were typed there: a number in a numeric column, a date in a date column, a time in a column of times. A number is worked on as the grid writes it: in a cell that shows 3.14 for 3.14159, 14 replaced with 15 stores 3.15.',
            'Left as they are, and counted in the note: a cell that would hold no number (or no date, or no time), the cells of a formula column, and a cell where the text stands in its value label only (Cols > Column Info has the labels).',
          ] },
          { heading: 'Choices', choices: [
            ['Match case', 'Capital and small letters must be as typed.'],
            ['Whole cell', 'The cell must be the text and nothing else: 12 finds 12 and not 120 or 3.12.'],
          ] },
          { heading: 'Where it looks', text: 'In every column, or only in the selected ones when columns are selected (click a heading; shift and ctrl/⌘ add). Missing cells match nothing: Rows > Row Selection > Select Where… finds those, and compares numbers as numbers. A typed hyphen finds the minus sign of a negative number. The count is of cells; a table with more than 200,000 matching cells steps through the first 200,000, and Select Rows and Replace All still take every one.' },
        ],
        more: { label: 'Data tables', id: 'help-tables' },
      },
    },
  });

  SM.commands.register({
    menu: 'Edit', label: 'Replace…', order: 141,
    enabled: (app) => !!app.current,
    action: (app) => { app.showTab(app.tabOf(app.current)); open(app.grid, { replace: true }); },
    about: 'Find, with its second line shown: the text to put in the place of what is found, Replace for the cell the cursor is on and Replace All for every cell with a match (one step of Undo).',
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

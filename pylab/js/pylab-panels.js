/* ==========================================================================
   PYLAB.HTML: THE PANELS

   PL.History          the commands run, by session (kept in localStorage)
   PL.HistoryPanel     Command History: double-click runs, Enter too; a field
                       over it that leaves only the commands with a text
   PL.FolderPanel      Current Folder: double-click opens (programs in the
                       Editor, MAT-files into the workspace, folders as the
                       current folder); files dropped on it are uploaded;
                       several are chosen with Shift and Ctrl or ⌘, and moved
                       by a drag onto a folder; a folder downloads as one ZIP
                       file, a ZIP file unpacks
   PL.DetailsPanel     a program's help comment, a MAT-file's variables, a
                       picture, a text's first lines, what a ZIP file holds
   PL.WorkspacePanel   Name, Value, Size, Class and more on request (Min, Max,
                       Mean, ...); double-click opens the variable; the
                       selection feeds the PLOTS tab
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const U = PL.util;
  const { el, Emitter } = U;

  /* A table's header row, a click on a column sorting the rows by it (again: the other way); the order is
     kept under storeKey. cols: [key, label, width]; owner.sort is the order, owner.render() draws it. */
  function sortHead(owner, cols, storeKey) {
    return el('tr', null, cols.map(([k, label, width]) => {
      const th = el('th', { scope: 'col', style: { width } }, label,
        owner.sort.key === k ? el('span', { class: 'pl-sortmark' }, owner.sort.dir > 0 ? '▲' : '▼') : null);
      th.addEventListener('click', () => {
        owner.sort = { key: k, dir: owner.sort.key === k ? -owner.sort.dir : 1 };
        U.store.set(storeKey, owner.sort);
        owner.render();
      });
      return th;
    }));
  }

  /* ---- history ------------------------------------------------------------- */
  class History extends Emitter {
    constructor() {
      super();
      this.items = U.store.get('history', []);      // [{c, t, s (session start), e (error)}]
      this.session = Date.now();
      this.max = 5000;
    }

    commands() { return this.items.map((i) => i.c); }

    add(code, ok = true) {
      const c = code.replace(/\s+$/, '');
      if (!c.trim()) return;
      const last = this.items[this.items.length - 1];
      if (last && last.c === c && last.s === this.session) { last.e = !ok; this.save(); this.emit('change', 'last'); return; }
      this.items.push({ c, t: Date.now(), s: this.session, e: !ok });
      const over = this.items.length > this.max;
      if (over) this.items.splice(0, this.items.length - this.max);
      this.save();
      this.emit('change', over ? 'all' : 'added');
    }

    markLast(ok) {
      const last = this.items[this.items.length - 1];
      if (last) { last.e = !ok; this.save(); this.emit('change', 'last'); }
    }

    remove(indices) {
      const set = new Set(indices);
      this.items = this.items.filter((_, i) => !set.has(i));
      this.save();
      this.emit('change');
    }

    clear() { this.items = []; this.save(); this.emit('change'); }
    save() { U.store.set('history', this.items); }
  }

  class HistoryPanel {
    constructor(history, app) {
      this.h = history;
      this.app = app;
      this.sel = new Set();
      this.find = el('input', { type: 'search', placeholder: 'Filter', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': 'Only the commands that have this text' });
      this.list = el('div', { class: 'pl-hist-list', tabindex: '0', role: 'listbox', translate: 'no', 'aria-label': 'Command history', 'aria-multiselectable': 'true' });
      this.el = el('div', { class: 'pl-hist' }, el('label', { class: 'pl-hist-find' }, U.icon('find'), this.find), this.list);
      // (what a command added or how it ended is drawn alone: the list can be thousands long)
      history.on('change', (what) => {
        if (what === 'added' && !this.find.value) this.append(this.h.items.length - 1);
        else if (what === 'last' && !this.find.value) this.mark(this.h.items.length - 1);
        else this.render();
      });
      this.find.addEventListener('input', () => { this.sel.clear(); this.render(); });
      this.find.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape' && this.find.value) { ev.preventDefault(); this.find.value = ''; this.render(); }
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); this.list.focus(); this.step(ev.key === 'ArrowUp' ? -1 : 1); }
      });
      const at = (ev) => { const r = ev.target.closest('.pl-hist-item'); return r ? Number(r.dataset.i) : -1; };
      this.list.addEventListener('click', (ev) => { const i = at(ev); if (i >= 0) this.click(i, ev); });
      this.list.addEventListener('dblclick', (ev) => { const i = at(ev); if (i >= 0) this.app.runCommand(this.h.items[i].c); });
      this.list.addEventListener('dragstart', (ev) => { const i = at(ev); if (i >= 0) ev.dataTransfer.setData('text/plain', this.h.items[i].c); });
      this.list.addEventListener('contextmenu', (ev) => {
        const i = at(ev);
        if (i < 0) return;
        ev.preventDefault();
        if (!this.sel.has(i)) this.choose([i]);
        U.menu(ev.clientX, ev.clientY, [
          { label: 'Evaluate selection', kbd: 'Enter', action: () => this.runSelected() },
          { label: 'Copy', kbd: `${U.modName}C`, action: () => navigator.clipboard?.writeText(this.selectedText()) },
          { label: 'Put in the Command Window', action: () => this.app.cmd.setLine(this.selectedText()) },
          { label: 'Create script from selection', action: () => this.app.newScript(this.selectedText()) },
          '-',
          { label: 'Delete selection', kbd: 'Del', action: () => this.removeSelected() },
          { label: 'Clear Command History…', action: () => this.askClear() },
        ]);
      });
      this.list.addEventListener('keydown', (ev) => {
        const mod = U.mod(ev);
        if (ev.key === 'Enter' && this.sel.size) { ev.preventDefault(); this.runSelected(); }
        if (ev.key === 'F9' && this.sel.size) { ev.preventDefault(); this.runSelected(); }
        if ((ev.key === 'Delete' || ev.key === 'Backspace') && this.sel.size) { ev.preventDefault(); this.removeSelected(); }
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); this.step(ev.key === 'ArrowDown' ? 1 : -1, ev.shiftKey); }
        if (mod && (ev.key === 'c' || ev.key === 'C') && this.sel.size) { ev.preventDefault(); navigator.clipboard?.writeText(this.selectedText()); }
        if (mod && (ev.key === 'a' || ev.key === 'A')) { ev.preventDefault(); this.choose(this.shown()); }
      });
      this.render();
      // the latest command in view once the panel has a size (it is made before it is shown), if the list stood at its end
      this.end = true;
      this.list.addEventListener('scroll', () => { this.end = this.list.scrollTop + this.list.clientHeight >= this.list.scrollHeight - 6; });
      new ResizeObserver(() => { if (this.end) this.list.scrollTop = this.list.scrollHeight; }).observe(this.list);
    }

    _row(it, i) {
      return el('div', { class: `pl-hist-item${this.sel.has(i) ? ' is-sel' : ''}${it.e ? ' is-err' : ''}`, role: 'option', 'aria-selected': String(this.sel.has(i)), 'data-i': String(i), title: it.c, draggable: 'true' },
        it.c.split('\n')[0] + (it.c.includes('\n') ? ' …' : ''));
    }

    _session(it) {
      const d = new Date(it.s);
      return el('div', { class: 'pl-hist-session' }, `%-- ${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} --%`);
    }

    render() {
      const frag = document.createDocumentFragment();
      const q = this.find.value.toLowerCase();
      let session = null;
      let n = 0;
      this.h.items.forEach((it, i) => {
        if (q && !it.c.toLowerCase().includes(q)) return;
        if (it.s !== session) { session = it.s; frag.append(this._session(it)); }
        frag.append(this._row(it, i));
        n += 1;
      });
      if (!n) frag.append(el('div', { class: 'pl-empty' }, q ? `No command has ${this.find.value}.` : 'Commands you run appear here.'));
      this.list.replaceChildren(frag);
      this.list.scrollTop = this.list.scrollHeight;
    }

    append(i) {
      const it = this.h.items[i], before = this.h.items[i - 1];
      if (!before) { this.render(); return; }
      if (before.s !== it.s) this.list.append(this._session(it));
      this.list.append(this._row(it, i));
      this.list.scrollTop = this.list.scrollHeight;
    }

    mark(i) {
      const r = this.list.querySelector(`[data-i="${i}"]`);
      if (r) r.classList.toggle('is-err', !!this.h.items[i].e);
    }

    // the commands listed now, by their place in the history
    shown() { return [...this.list.querySelectorAll('.pl-hist-item')].map((r) => Number(r.dataset.i)); }

    choose(list) {
      this.sel = new Set(list);
      for (const r of this.list.querySelectorAll('.pl-hist-item')) { const on = this.sel.has(Number(r.dataset.i)); r.classList.toggle('is-sel', on); r.setAttribute('aria-selected', String(on)); }
    }

    step(d, extend = false) {
      const all = this.shown();
      if (!all.length) return;
      const from = this.at !== undefined && this.sel.size ? all.indexOf(this.at) : d > 0 ? -1 : all.length;
      const k = Math.max(0, Math.min(all.length - 1, from + d));
      this.at = all[k];
      if (extend && this.anchor != null) this.choose(all.slice(Math.min(all.indexOf(this.anchor), k), Math.max(all.indexOf(this.anchor), k) + 1));
      else { this.anchor = this.at; this.choose([this.at]); }
      this.list.querySelector(`[data-i="${this.at}"]`)?.scrollIntoView({ block: 'nearest' });
    }

    click(i, ev) {
      const all = this.shown();
      this.at = i;
      if (ev.shiftKey && this.anchor != null && all.includes(this.anchor)) {
        const [a, b] = [all.indexOf(this.anchor), all.indexOf(i)].sort((x, y) => x - y);
        this.choose(all.slice(a, b + 1));
        return;
      }
      if (U.mod(ev)) { const s = new Set(this.sel); if (s.has(i)) s.delete(i); else s.add(i); this.choose(s); } else this.choose([i]);
      this.anchor = i;
    }

    selectedText() { return [...this.sel].sort((a, b) => a - b).map((i) => this.h.items[i].c).join('\n'); }
    // (none is chosen any more before the list is drawn again: the places have moved)
    removeSelected() { const gone = [...this.sel]; this.sel.clear(); this.h.remove(gone); }
    runSelected() { const t = this.selectedText(); if (t) this.app.runCommand(t); }

    async askClear() {
      if (await U.confirm('Clear Command History', 'Remove every command from the history?', 'Clear')) this.h.clear();
    }
  }

  /* A modification time as short as the column: the time today, the day and
     month this year, the date before that. */
  function shortDate(d) {
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
    return d.toLocaleDateString([], { year: 'numeric', month: '2-digit', day: '2-digit' });
  }

  /* ---- class glyphs ------------------------------------------------------------- */
  const CLASS_TINT = {
    double: ['#2f6fb0', '#'], single: ['#3f7fc0', 's'], logical: ['#3a8a3a', '✓'], char: ['#8a4fb0', 'ch'], string: ['#8a4fb0', '"'],
    cell: ['#a0662a', '{}'], struct: ['#b0472f', 's'], function_handle: ['#5b5b5b', '@'],
  };

  function classGlyph(cls) {
    const [bg, t] = CLASS_TINT[cls] || (/int/.test(cls) ? ['#2f6f8a', 'i'] : ['#666', '·']);
    return el('span', { class: 'pl-cls', style: { background: bg }, 'aria-hidden': 'true' }, t);
  }

  /* ---- the workspace ---------------------------------------------------------- */
  /* The columns there are beside Name: [key, label, width]. The engine works out the last five for each variable,
     after every command, only while they are shown. */
  const WS_COLS = [['value', 'Value', 34], ['size', 'Size', 18], ['class', 'Class', 18], ['min', 'Min', 16], ['max', 'Max', 16], ['mean', 'Mean', 16], ['std', 'Std', 16], ['bytes', 'Bytes', 16]];
  const WS_STATS = ['min', 'max', 'mean', 'std', 'bytes'];
  const five = (x) => (Number.isInteger(x) && Math.abs(x) < 1e6 ? String(x) : String(Number(x.toPrecision(5))));

  class WorkspacePanel extends Emitter {
    constructor(app) {
      super();
      this.app = app;
      this.rows = [];
      this.sel = new Set();
      this.sort = U.store.get('wsSort', { key: 'name', dir: 1 });
      this.shown = U.store.get('wsCols', ['value', 'size', 'class']);
      this.table = el('table', { class: 'pl-table', translate: 'no' });
      this.el = el('div', { class: 'pl-wspanel', tabindex: '0', style: { minHeight: '100%' } }, this.table);
      this.el.addEventListener('keydown', (ev) => {
        if ((ev.key === 'Delete' || ev.key === 'Backspace') && this.sel.size) { ev.preventDefault(); this.app.runCommand(`clear ${[...this.sel].join(' ')}`, { silentEcho: false }); }
        if (ev.key === 'Enter' && this.sel.size === 1) { ev.preventDefault(); this.app.openVariable([...this.sel][0]); }
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); this.step(ev.key === 'ArrowDown' ? 1 : -1, ev.shiftKey); }
        if (U.mod(ev) && (ev.key === 'a' || ev.key === 'A')) { ev.preventDefault(); this.sel = new Set(this.rows.map((r) => r.name)); this.render(); this.emit('selection', this.selected()); }
      });
      // a block of cells pasted from a spreadsheet: a variable of its own (told before, or Safari's Edit menu has no Paste here)
      this.el.addEventListener('beforepaste', (ev) => ev.preventDefault());
      // (on the document: Firefox gives a paste outside of a field to where text was marked last, not to what has the keyboard)
      document.addEventListener('paste', (ev) => {
        if (document.activeElement !== this.el || ev.defaultPrevented) return;
        ev.preventDefault();
        this.app.pasteVariable(ev.clipboardData ? ev.clipboardData.getData('text/plain') : '');
      });
      this.el.addEventListener('contextmenu', (ev) => {
        if (ev.target.closest('tr[data-name]')) return;
        ev.preventDefault();
        U.menu(ev.clientX, ev.clientY, this.menuItems());
      });
      this.render();
    }

    /* The workspace's own menu (its title bar's, and a right-click on no variable). */
    menuItems() {
      return [
        { label: 'New variable…', action: () => this.app.newVariable() },
        { label: 'New variable from the clipboard', kbd: `${U.modName}V`, title: 'Cells copied in a spreadsheet, or numbers copied anywhere', action: () => this.app.pasteVariable() },
        { label: 'Save workspace…', action: () => this.app.saveWorkspace() },
        { label: 'Import data…', title: 'A MAT-file, a spreadsheet or a text file of your computer', action: () => this.app.importData() },
        { label: 'Clear workspace…', disabled: !this.rows.length, action: () => this.app.clearWorkspace() },
        { heading: 'Columns' },
        ...WS_COLS.map(([key, label]) => ({ label, checked: this.shown.includes(key), action: () => this.toggleColumn(key) })),
      ];
    }

    toggleColumn(key) {
      this.shown = this.shown.includes(key) ? this.shown.filter((k) => k !== key) : WS_COLS.map((c) => c[0]).filter((k) => k === key || this.shown.includes(k));
      U.store.set('wsCols', this.shown);
      this.askStats();
    }

    /* The engine told which figures to work out, and the rows with them. */
    async askStats() {
      try {
        await PL.engine.call('ws_columns', JSON.stringify(this.shown.filter((k) => WS_STATS.includes(k))));
        this.rows = await PL.engine.call('workspace_json');
      } catch (e) { /* the engine is not running: they come with the next command */ }
      this.render();
    }

    // the next variable (d 1) or the one before (-1) in the order listed
    step(d, extend) {
      const names = [...this.table.querySelectorAll('tr[data-name]')].map((r) => r.dataset.name);
      if (!names.length) return;
      const i = Math.max(0, Math.min(names.length - 1, this.at && this.sel.size ? names.indexOf(this.at) + d : d > 0 ? 0 : names.length - 1));
      this.at = names[i];
      if (extend && this.anchor && names.includes(this.anchor)) { const a = names.indexOf(this.anchor); this.sel = new Set(names.slice(Math.min(a, i), Math.max(a, i) + 1)); }
      else { this.anchor = this.at; this.sel = new Set([this.at]); }
      this.render();
      this.table.querySelector(`tr[data-name="${this.at}"]`)?.scrollIntoView({ block: 'nearest' });
      this.emit('selection', this.selected());
    }

    update(rows) {
      const old = new Map(this.rows.map((r) => [r.name, r.value + r.size + r.class]));
      this.changed = new Set(rows.filter((r) => old.has(r.name) ? old.get(r.name) !== r.value + r.size + r.class : this.rows.length > 0).map((r) => r.name));
      this.rows = rows;
      for (const n of [...this.sel]) if (!rows.find((r) => r.name === n)) this.sel.delete(n);
      this.render();
      this.emit('selection', this.selected());
    }

    selected() { return this.rows.filter((r) => this.sel.has(r.name)); }

    render() {
      const cols = WS_COLS.filter((c) => this.shown.includes(c[0]));
      const all = 30 + cols.reduce((n, c) => n + c[2], 0);
      const head = sortHead(this, [['name', 'Name', 30], ...cols].map(([k, label, w]) => [k, label, `${100 * w / all}%`]), 'wsSort');
      // (more columns than fit go on past the edge)
      this.table.style.minWidth = cols.length > 4 ? `${(cols.length + 1) * 72}px` : '';
      const rows = [...this.rows].sort((a, b) => {
        const k = this.sort.key;
        if (WS_STATS.includes(k)) { const x = a[k] ?? null, y = b[k] ?? null; return x === null || y === null ? (x === null) - (y === null) : (x - y) * this.sort.dir; }
        const x = k === 'size' ? a.numel : String(a[k]).toLowerCase(), y = k === 'size' ? b.numel : String(b[k]).toLowerCase();
        return (x < y ? -1 : x > y ? 1 : 0) * this.sort.dir;
      });
      const cell = {
        value: (r) => el('td', { class: 'pl-mono', title: r.value }, r.value),
        size: (r) => el('td', { class: 'pl-mono' }, r.size),
        class: (r) => el('td', null, r.class + (r.complex ? ' (complex)' : '')),
        bytes: (r) => el('td', { class: 'pl-mono' }, r.bytes ? U.fmtBytes(r.bytes) : ''),
      };
      const stat = (k) => (r) => el('td', { class: 'pl-mono' }, typeof r[k] === 'number' ? five(r[k]) : '');
      const body = el('tbody');
      for (const r of rows) {
        const tr = el('tr', { 'data-name': r.name, class: `${this.sel.has(r.name) ? 'is-sel' : ''}${this.changed && this.changed.has(r.name) ? ' is-new' : ''}`, draggable: 'true' },
          el('td', null, el('span', { class: 'pl-name' }, classGlyph(r.class), el('span', null, r.name + (r.global ? ' (global)' : '')))),
          ...cols.map(([k]) => (cell[k] || stat(k))(r)));
        tr.addEventListener('click', (ev) => this.click(r.name, ev, rows));
        tr.addEventListener('dblclick', () => this.app.openVariable(r.name));
        tr.addEventListener('dragstart', (ev) => ev.dataTransfer.setData('text/plain', r.name));
        tr.addEventListener('contextmenu', (ev) => {
          ev.preventDefault();
          if (!this.sel.has(r.name)) { this.sel = new Set([r.name]); this.render(); this.emit('selection', this.selected()); }
          const names = [...this.sel];
          U.menu(ev.clientX, ev.clientY, [
            { label: 'Open selection', action: () => names.forEach((n) => this.app.openVariable(n)) },
            { label: 'Plot selection', disabled: !this.app.plotGallery.canPlot('plot'), action: () => this.app.plotGallery.plot('plot') },
            '-',
            { label: 'Rename…', disabled: names.length !== 1, action: () => this.app.renameVariable(names[0]) },
            { label: 'Duplicate', disabled: names.length !== 1, action: () => this.app.duplicateVariable(names[0]) },
            { label: 'Copy name', action: () => navigator.clipboard?.writeText(names.join(' ')) },
            { label: 'Save as MAT-file…', action: () => this.app.saveWorkspace(names) },
            '-',
            { label: 'Delete', kbd: 'Del', action: () => this.app.runCommand(`clear ${names.join(' ')}`) },
          ]);
        });
        body.append(tr);
      }
      this.table.replaceChildren(el('thead', null, head), body);
      if (!rows.length) this.table.append(el('caption', { class: 'pl-empty', style: { captionSide: 'bottom', textAlign: 'left' } }, 'The workspace is empty.'));
      this.changed = null;
    }

    click(name, ev, rows) {
      this.at = name;
      if (ev.shiftKey && this.anchor) {
        const names = rows.map((r) => r.name);
        const a = names.indexOf(this.anchor), b = names.indexOf(name);
        this.sel = new Set(names.slice(Math.min(a, b), Math.max(a, b) + 1));
      } else if (U.mod(ev)) {
        if (this.sel.has(name)) this.sel.delete(name); else this.sel.add(name);
        this.anchor = name;
      } else { this.sel = new Set([name]); this.anchor = name; }
      this.render();
      this.emit('selection', this.selected());
    }
  }

  /* ---- the current folder ---------------------------------------------------- */
  class FolderPanel extends Emitter {
    constructor(app) {
      super();
      this.app = app;
      this.path = '';
      this.items = [];
      this.sel = null;           // the item chosen last, whose details are shown
      this.many = new Set();     // the names of all that are chosen
      this.sort = U.store.get('fileSort', { key: 'name', dir: 1 });
      this.table = el('table', { class: 'pl-table', translate: 'no' });
      this.el = el('div', { class: 'pl-folder', tabindex: '0', style: { position: 'relative', minHeight: '100%' } }, this.table);
      this.el.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' && this.sel) { ev.preventDefault(); this.open(this.sel); }
        if (ev.key === 'F2' && this.sel) { ev.preventDefault(); this.rename(this.sel); }
        if ((ev.key === 'Delete' || ev.key === 'Backspace') && this.sel) { ev.preventDefault(); this.removeAll(this.chosen()); }
        if (U.mod(ev) && (ev.key === 'a' || ev.key === 'A')) { ev.preventDefault(); this.many = new Set(this.items.map((i) => i.name)); this.paint(); }
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
          ev.preventDefault();
          const names = this.sorted().map((i) => i.name);
          const k = Math.max(-1, names.indexOf(this.sel?.name)) + (ev.key === 'ArrowDown' ? 1 : -1);
          const it = this.sorted()[Math.max(0, Math.min(names.length - 1, k))];
          if (it) { this.select(it, ev.shiftKey ? 'range' : null); this.table.querySelector('tr.is-at')?.scrollIntoView({ block: 'nearest' }); }
        }
      });
      this.el.addEventListener('contextmenu', (ev) => {
        if (ev.target.closest('tr[data-name]')) return;
        ev.preventDefault();
        this.folderMenu(ev.clientX, ev.clientY);
      });
      // files dropped from the computer are copied here, or into the folder under the pointer
      this.el.addEventListener('dragover', (ev) => {
        if (this.dragged) {
          // files of this folder over a folder in it: moved there
          const row = ev.target.closest?.('tr[data-name]');
          const it = row && this.items.find((i) => i.dir && i.name === row.dataset.name);
          for (const tr of this.table.querySelectorAll('tr.is-droptarget')) if (tr !== row || !it) tr.classList.remove('is-droptarget');
          if (!it || this.dragged.includes(it.name)) return;
          ev.preventDefault();
          ev.dataTransfer.dropEffect = 'move';
          row.classList.add('is-droptarget');
          return;
        }
        if (![...ev.dataTransfer.types].includes('Files')) return;
        ev.preventDefault();
        ev.dataTransfer.dropEffect = 'copy';
        this.dropTarget(ev.target.closest?.('tr[data-name]'));
      });
      this.el.addEventListener('dragleave', (ev) => { if (!this.el.contains(ev.relatedTarget)) this.dropTarget(false); });
      this.el.addEventListener('drop', (ev) => {
        if (this.dragged) {
          const row = ev.target.closest?.('tr[data-name]');
          const it = row && this.items.find((i) => i.dir && i.name === row.dataset.name);
          const names = this.dragged;
          this.dragged = null;
          row?.classList.remove('is-droptarget');
          if (it && !names.includes(it.name)) { ev.preventDefault(); ev.stopPropagation(); this.move(names, U.joinPath(this.path, it.name)); }
          return;
        }
        if (![...ev.dataTransfer.types].includes('Files')) return;
        ev.preventDefault();
        const into = this.dropInto || this.path;
        this.dropTarget(false);
        this.app.takeDrop(ev.dataTransfer, into, false);
      });
    }

    /* The zone and the folder row a drop would go into (a row that is no
       folder means this folder); false hides them. They hide by themselves
       when dragover stops coming (the drag left or was given up). */
    dropTarget(row) {
      clearTimeout(this.zoneTimer);
      const it = row && this.items.find((i) => i.dir && i.name === row.dataset.name);
      for (const tr of this.table.querySelectorAll('tr.is-droptarget')) if (!it || tr !== row) tr.classList.remove('is-droptarget');
      if (row === false) { this.zone?.remove(); this.zone = null; this.dropInto = null; return; }
      if (it) row.classList.add('is-droptarget');
      this.dropInto = it ? U.joinPath(this.path, it.name) : null;
      if (!this.zone) { this.zone = el('div', { class: 'pl-dropzone' }); this.el.append(this.zone); }
      this.zone.textContent = `Drop to upload into ${it ? it.name : U.basename(this.path) || '/'}`;
      this.zoneTimer = setTimeout(() => this.dropTarget(false), 250);
    }

    folderItems() {
      return [
        { label: 'New script', action: () => this.app.newFile('script', this.path) },
        { label: 'New function', action: () => this.app.newFile('function', this.path) },
        { label: 'New folder…', action: () => this.app.newFolder(this.path) },
        '-',
        { label: 'Upload files…', action: () => this.app.pickUpload(this.path) },
        { label: 'Upload a folder…', title: 'A folder of your computer with all that is in it', action: () => this.app.pickUploadFolder(this.path) },
        { label: 'Find Files…', action: () => this.app.findFiles() },
        { label: 'Download this folder as ZIP', title: 'The folder and all that is in it, as one file', action: () => this.app.downloadFolder(this.path) },
        { label: 'Refresh', action: () => this.refresh() },
      ];
    }

    folderMenu(x, y) {
      U.menu(x, y, this.folderItems());
    }

    async show(path) {
      this.path = path;
      await this.refresh();
    }

    async refresh() {
      let res;
      try { res = await PL.engine.call('list_dir', this.path); } catch (e) { return; }
      if (res.error) { this.items = []; this.render(res.error); return; }
      this.items = res.items;
      const there = new Set(this.items.map((i) => i.name));
      if (this.sel && !there.has(this.sel.name)) this.emit('select', null, null);      // (gone: Details shows it no longer)
      if (this.sel) this.sel = this.items.find((i) => i.name === this.sel.name) || null;
      this.many = new Set([...this.many].filter((n) => there.has(n)));
      this.render();
    }

    sorted() {
      const k = this.sort.key;
      return [...this.items].sort((a, b) => {
        if (a.dir !== b.dir) return a.dir ? -1 : 1;
        const x = k === 'name' ? a.name.toLowerCase() : k === 'size' ? a.size : a.mtime;
        const y = k === 'name' ? b.name.toLowerCase() : k === 'size' ? b.size : b.mtime;
        return (x < y ? -1 : x > y ? 1 : 0) * this.sort.dir;
      });
    }

    render(error) {
      const head = sortHead(this, [['name', 'Name', '62%'], ['mtime', 'Date modified', '38%']], 'fileSort');
      const body = el('tbody');
      for (const it of this.sorted()) {
        const d = new Date(it.mtime * 1000);
        const tr = el('tr', { 'data-name': it.name, class: `${this.many.has(it.name) ? 'is-sel' : ''}${this.sel && this.sel.name === it.name ? ' is-at' : ''}`, draggable: 'true' },
          el('td', { title: it.dir ? it.name : `${it.name} (${U.fmtBytes(it.size)})` }, el('span', { class: 'pl-name' }, U.fileIcon(it.kind), el('span', null, it.name))),
          el('td', { class: 'pl-mono', style: { color: 'var(--pl-muted)' }, title: `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` }, shortDate(d)));
        tr.addEventListener('click', (ev) => this.select(it, ev.shiftKey ? 'range' : U.mod(ev) ? 'toggle' : null));
        tr.addEventListener('dblclick', () => this.open(it));
        tr.addEventListener('dragstart', (ev) => {
          if (!this.many.has(it.name)) this.select(it);
          this.dragged = [...this.many];
          ev.dataTransfer.effectAllowed = 'copyMove';
          ev.dataTransfer.setData('text/plain', this.chosen().map((x) => (x.kind === 'mfile' ? x.name.replace(/\.m$/, '') : `'${x.name}'`)).join(' '));
        });
        tr.addEventListener('dragend', () => { this.dragged = null; for (const x of this.table.querySelectorAll('tr.is-droptarget')) x.classList.remove('is-droptarget'); });
        tr.addEventListener('contextmenu', (ev) => {
          ev.preventDefault();
          if (!this.many.has(it.name)) this.select(it);
          const p = U.joinPath(this.path, it.name);
          const all = this.chosen();
          if (all.length > 1) {
            U.menu(ev.clientX, ev.clientY, [
              { heading: `${all.length} chosen` },
              { label: 'Open', action: () => all.filter((x) => !x.dir).forEach((x) => this.open(x)) },
              { label: 'Download as ZIP', action: () => this.app.downloadFolder(this.path, all.map((x) => x.name)) },
              { label: 'Move to…', action: () => this.moveAsk(all.map((x) => x.name)) },
              { label: 'Delete…', kbd: 'Del', action: () => this.removeAll(all) },
            ]);
            return;
          }
          U.menu(ev.clientX, ev.clientY, [
            { label: it.dir ? 'Open folder' : 'Open', action: () => this.open(it) },
            it.kind === 'mfile' ? { label: 'Run', kbd: 'F5', action: () => this.app.runFile(p) } : null,
            /\.html?$/i.test(it.name) ? { label: 'Open in the Editor', action: () => this.app.openFile(p) } : null,
            it.kind === 'mfile' ? { label: 'Publish', action: () => this.app.publish(p) } : null,
            it.kind === 'mfile' && PL.designer ? { label: 'Open in App Designer', action: () => PL.designer.open(p) } : null,
            /\.(csv|tsv|txt|dat|xlsx|xlsm)$/i.test(it.name) ? { label: 'Import data…', title: 'Its columns as a variable', action: () => this.app.importFile(p) } : null,
            it.kind === 'mat' && U.mstr(p) ? { label: 'Load into the workspace', action: () => this.app.runCommand(`load(${U.mstr(p)})`) } : null,
            it.dir && U.mstr(p) ? { label: 'Add to path', action: () => this.app.runCommand(`addpath(${U.mstr(p)})`) } : null,
            !it.dir && /\.zip$/i.test(it.name) && U.mstr(p) ? { label: 'Unpack here', title: 'unzip: its files and folders into this folder', action: () => this.app.runCommand(`unzip(${U.mstr(p)}, ${U.mstr(this.path)})`) } : null,
            '-',
            it.dir ? { label: 'Download as ZIP', title: 'The folder and all that is in it, as one file', action: () => this.app.downloadFolder(p) }
              : { label: 'Download', action: () => this.app.downloadFile(p) },
            { label: 'Rename…', kbd: 'F2', action: () => this.rename(it) },
            { label: 'Move to…', action: () => this.moveAsk([it.name]) },
            { label: 'Duplicate', disabled: it.dir, action: () => this.app.duplicateFile(p) },
            { label: 'Delete…', kbd: 'Del', action: () => this.removeAll([it]) },
            '-',
            ...this.folderItems(),
          ]);
        });
        body.append(tr);
      }
      this.table.replaceChildren(el('thead', null, head), body);
      if (error) this.table.append(el('caption', { class: 'pl-empty', style: { captionSide: 'bottom' } }, error));
      else if (!this.items.length) this.table.append(el('caption', { class: 'pl-empty', style: { captionSide: 'bottom', textAlign: 'left' } }, 'This folder is empty. Drop files here to upload them.'));
    }

    /* One item chosen; how 'toggle': it put to those chosen or taken from them; 'range': all from the one chosen
       before to it. */
    select(it, how = null) {
      const names = this.sorted().map((i) => i.name);
      if (how === 'range' && this.anchor && names.includes(this.anchor)) {
        const [a, b] = [names.indexOf(this.anchor), names.indexOf(it.name)].sort((x, y) => x - y);
        this.many = new Set(names.slice(a, b + 1));
      } else {
        if (how === 'toggle') { if (this.many.has(it.name)) this.many.delete(it.name); else this.many.add(it.name); } else this.many = new Set([it.name]);
        this.anchor = it.name;
      }
      this.sel = it;
      this.paint();
      this.emit('select', it.dir ? null : U.joinPath(this.path, it.name), it);
    }

    paint() {
      for (const tr of this.table.querySelectorAll('tr[data-name]')) {
        tr.classList.toggle('is-sel', this.many.has(tr.dataset.name));
        tr.classList.toggle('is-at', !!this.sel && tr.dataset.name === this.sel.name);
      }
    }

    // the items chosen, in the order listed
    chosen() { return this.sorted().filter((i) => this.many.has(i.name)); }

    open(it) {
      const p = U.joinPath(this.path, it.name);
      if (it.dir) this.app.cd(p);
      else if (it.kind === 'mat') { if (U.mstr(p)) this.app.runCommand(`load(${U.mstr(p)})`); }
      else if (it.kind === 'fig') { if (U.mstr(p)) this.app.runCommand(`openfig(${U.mstr(p)})`); }
      else if (it.kind === 'image') this.app.previewImage(p);
      else if (/\.html?$/i.test(it.name)) this.app.openReport(p);
      else if (/\.xls[xm]$/i.test(it.name)) this.app.importFile(p);
      else if (/\.zip$/i.test(it.name)) U.toast(`${it.name} is a ZIP file: ${U.menuPress().toLowerCase()} it and choose Unpack here.`, 5000);
      else this.app.openFile(p);
    }

    async rename(it) {
      const name = await U.prompt('Rename', `Rename ${it.name} to`, it.name);
      if (!name || name === it.name) return;
      if (/[\/\\]/.test(name)) { U.toast('A name cannot hold a slash.'); return; }
      const from = U.joinPath(this.path, it.name), to = U.joinPath(this.path, name);
      if (!(await this.app.mayReplace(to, it.dir))) return;
      try {
        await PL.engine.fs('rename', { from, to });
        await this.app.fileRenamed(from, to);
      } catch (e) { U.toast(`Could not rename: ${e.message}`); }
      this.refresh();
    }

    async removeAll(items) {
      if (!items.length) return;
      const one = items[0], n = items.length, folders = items.filter((i) => i.dir).length;
      const what = n === 1 ? `Delete ${one.dir ? 'the folder ' : ''}${one.name}${one.dir ? ' and everything in it' : ''}?`
        : `Delete these ${n}${folders ? `, ${folders === 1 ? 'a folder' : `${folders} folders`} with everything in ${folders === 1 ? 'it' : 'them'} among them` : ''}: ${items.length > 6 ? `${items.slice(0, 5).map((i) => i.name).join(', ')} and ${n - 5} more` : items.map((i) => i.name).join(', ')}?`;
      if (!(await U.confirm('Delete', `${what} This cannot be undone.`, 'Delete'))) return;
      for (const it of items) {
        const p = U.joinPath(this.path, it.name);
        try { await PL.engine.fs('remove', { path: p }); this.app.fileRemoved(p); } catch (e) { U.toast(`Could not delete ${it.name}: ${e.message}`); }
      }
      this.refresh();
    }

    /* Files and folders of this folder into another (asked before one there is replaced). */
    async move(names, into) {
      if (into === this.path) return;
      if ((await PL.engine.fs('exists', { path: into }).catch(() => false)) !== 'dir') { U.toast(`There is no folder ${into}.`, 4000); return; }
      let n = 0;
      for (const name of names) {
        const from = U.joinPath(this.path, name), to = U.joinPath(into, name);
        if (into === from || into.startsWith(`${from}/`)) { U.toast(`${name} cannot be moved into itself.`, 4000); continue; }
        const it = this.items.find((i) => i.name === name);
        if (!(await this.app.mayReplace(to, !!(it && it.dir)))) continue;
        try { await PL.engine.fs('rename', { from, to }); await this.app.fileRenamed(from, to); n += 1; } catch (e) { U.toast(`Could not move ${name}: ${e.message}`); }
      }
      if (n) U.toast(`${n === 1 ? names.length === 1 ? names[0] : 'One item' : `${n} items`} moved to ${U.basename(into) || '/'}.`);
      this.refresh();
    }

    async moveAsk(names) {
      const to = await U.prompt('Move', `${names.length === 1 ? names[0] : `${names.length} items`} to the folder`, U.dirname(this.path));
      if (to && to.trim()) this.move(names, U.joinPath(this.path, to.trim()).replace(/(.)\/+$/, '$1'));
    }
  }

  class DetailsPanel {
    constructor() {
      this.el = el('div', { class: 'pl-details' });
      this.show(null);
    }

    /* A file's details: what it is by its kind, and its size and time. it: its item in the folder's list. */
    async show(path, it) {
      const seq = this._seq = (this._seq || 0) + 1;
      if (this.url) { URL.revokeObjectURL(this.url); this.url = null; }
      if (!path) { this.el.replaceChildren(el('span', { class: 'pl-muted' }, it && it.dir ? 'A folder: press twice to open it.' : 'Select a file to see its details.')); return; }
      const name = U.basename(path);
      const when = it && it.mtime ? new Date(it.mtime * 1000) : null;
      const line = (...more) => el('div', { class: 'pl-muted' }, [...more, it ? U.fmtBytes(it.size) : '', when ? `${when.toLocaleDateString()} ${when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''].filter(Boolean).join(' · '));
      const put = (...parts) => { if (seq === this._seq) this.el.replaceChildren(el('h4', null, name), ...parts); };
      const table = (heads, rows) => el('table', { class: 'pl-table' }, el('thead', null, el('tr', null, heads.map((h) => el('th', null, h)))), el('tbody', null, rows.map((r) => el('tr', null, r.map((c, i) => el('td', { class: i ? 'pl-mono' : '', title: c }, c))))));
      if (/\.(png|jpe?g|gif|svg)$/i.test(name)) {
        if (it && it.size > 20e6) { put(line('Picture')); return; }
        const data = await PL.engine.fs('read', { path, binary: true }).catch(() => null);
        if (!data || seq !== this._seq) return;
        this.url = URL.createObjectURL(new Blob([data], { type: /\.svg$/i.test(name) ? 'image/svg+xml' : 'image/png' }));
        const img = el('img', { src: this.url, alt: name });
        const said = line('Picture');
        img.addEventListener('load', () => { said.textContent = `${img.naturalWidth} × ${img.naturalHeight} · ${said.textContent}`; });
        put(said, img);
        return;
      }
      let info;
      const program = /\.(m|mat)$/i.test(name);
      try { info = await PL.engine.call(program ? 'file_info' : 'file_head', path); } catch (e) { return; }
      if (info.error) put(line(), el('div', { class: 'pl-muted' }, info.error));
      else if (info.vars) put(line(`${info.vars.length} variable${info.vars.length === 1 ? '' : 's'}`), table(['Name', 'Size', 'Class'], info.vars.map((v) => [v.name, v.size, v.class])));
      else if (program) put(line(info.kind === 'function' ? 'Function' : 'Script'), el('pre', null, info.help || '(no help comment)'));
      else if (info.entries) put(line(`${info.count} file${info.count === 1 ? '' : 's'} and folders`), table(['In it', 'Size'], info.entries.map(([n, size]) => [n, n.endsWith('/') ? '' : U.fmtBytes(size)])));
      else if (info.head !== undefined) put(line(info.all ? `${info.rows} line${info.rows === 1 ? '' : 's'}` : ''), el('pre', { class: 'head' }, info.head));
      else put(line());
    }
  }

  PL.History = History;
  PL.HistoryPanel = HistoryPanel;
  PL.WorkspacePanel = WorkspacePanel;
  PL.FolderPanel = FolderPanel;
  PL.DetailsPanel = DetailsPanel;
})(window);

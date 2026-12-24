/* ==========================================================================
   SMUI.HTML: THE TABLE, COLUMNS AND ROWS PANELS

   The strip left of the grid, as in a JMP data table:

     Table    the open tables, the current one's name and where it came from
     Columns  every column with its modeling type; click the icon to change
              the type, click a name to select the column, drag names to
              reorder them or onto a launch dialog's role, right click for
              the column menu, double click for Column Info; the same by
              the keyboard, but for the drag onto a role
     Rows     how many rows are selected, excluded, hidden and labeled;
              click a line to select those rows
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { el, typeIcon, TYPE_LABEL } = SM.util;

  class Panels {
    constructor(host, app) {
      this.app = app;
      this.table = null;
      this.off = null;

      // Table
      this.tableSelect = el('select', { class: 'sm-tablename', 'aria-label': 'Open tables' });
      this.tableSelect.addEventListener('change', () => app.showTable(this.tableSelect.value));
      this.meta = el('div', { class: 'sm-tablemeta' });
      const tmenu = el('button', { type: 'button', class: 'sm-ob-menu', 'aria-label': 'Table options', 'aria-haspopup': 'menu' }, redTriangle());
      tmenu.addEventListener('click', () => SM.ui.menu(app.tableMenu(), tmenu, { returnFocus: tmenu }));
      this.pTable = el('div', { class: 'sm-panel sm-panel-table' },
        el('h3', null, tmenu, 'Table', el('span', { class: 'sm-grow' }), infoSlot('panel:table')),
        el('div', { class: 'sm-tablebox' }, this.tableSelect, this.meta));

      // Columns
      this.colCount = el('span', { class: 'sm-count' });
      this.colFilter = el('input', { type: 'search', class: 'sm-colfilter', placeholder: 'Filter', 'aria-label': 'Filter columns' });
      this.colFilter.addEventListener('input', () => this.renderColumns());
      this.colList = el('ul', { class: 'sm-collist', role: 'listbox', 'aria-label': 'Columns', 'aria-multiselectable': 'true', tabindex: '0' });
      this.colItems = new Map();                       // a column's id -> its item
      this.colMark = { anchor: null, at: null };       // where a range by shift begins, and where the keyboard is
      const cmenu = el('button', { type: 'button', class: 'sm-ob-menu', 'aria-label': 'Columns options', 'aria-haspopup': 'menu' }, redTriangle());
      cmenu.addEventListener('click', () => SM.ui.menu(app.colsMenuItems(), cmenu, { returnFocus: cmenu }));
      this.pCols = el('div', { class: 'sm-panel sm-panel-cols' },
        el('h3', null, cmenu, 'Columns', this.colCount, el('span', { class: 'sm-grow' }), infoSlot('panel:columns')),
        this.colFilter, this.colList);
      this._wireColumns();

      // Rows
      this.rowTable = el('table', { class: 'sm-rowcounts' });
      const rmenu = el('button', { type: 'button', class: 'sm-ob-menu', 'aria-label': 'Rows options', 'aria-haspopup': 'menu' }, redTriangle());
      rmenu.addEventListener('click', () => SM.ui.menu(app.rowsMenuItems(), rmenu, { returnFocus: rmenu }));
      this.pRows = el('div', { class: 'sm-panel sm-panel-rows' },
        el('h3', null, rmenu, 'Rows', el('span', { class: 'sm-grow' }), infoSlot('panel:rows')), this.rowTable);

      // Rows > Data Filter, docked here while it is open.
      this.pFilter = el('div', { class: 'sm-panel sm-panel-filter', hidden: true });

      host.append(this.pTable, this.pCols, this.pFilter, this.pRows);
    }

    /* The global data filter of a table: its matching rows are selected,
       and optionally the others hidden and excluded, in the table itself. */
    renderDataFilter() {
      const t = this.table;
      const df = t && t.dataFilter;
      this.pFilter.hidden = !df;
      if (!df) { SM.report.renderFilter(this.pFilter); return; }
      const all = () => Array.from({ length: t.nrows }, (_, i) => i);
      const apply = () => this._applyDataFilter();
      const mode = (key, label) => {
        const i = el('input', { type: 'checkbox', dataset: { at: `mode:${key}` } });
        i.checked = !!df[key];
        i.addEventListener('change', () => {
          df[key] = i.checked;
          if (!i.checked) {
            if (key === 'select') t.select([]);
            else { t.setState(all(), key === 'show' ? 'hidden' : 'excluded', false); }
          }
          apply();
        });
        return el('label', null, i, label);
      };
      const modes = el('div', { class: 'sm-filter-modes' }, mode('select', 'Select'), mode('show', 'Show'), mode('include', 'Include'));
      SM.report.renderFilter(this.pFilter, t, df.entries, {
        title: 'Data Filter', info: 'rows:datafilter', extra: modes, base: all,
        onClose: () => this.app.toggleDataFilter(false),
        onChange: apply,
      });
    }

    _applyDataFilter() {
      const t = this.table, df = t.dataFilter;
      const active = SM.report.filterActive(df.entries);
      const match = active ? new Set(SM.report.filterRows(t, df.entries, Array.from({ length: t.nrows }, (_, i) => i))) : null;
      if (df.select) t.select(active ? [...match] : []);
      const set = (flag, on) => {
        if (!on) return;
        for (let i = 0; i < t.nrows; i++) { const bit = SM.table.STATE_BIT[flag]; if (active && !match.has(i)) t.state[i] |= bit; else t.state[i] &= ~bit; }
        t.emit('rowstate', { kind: flag });
      };
      set('hidden', df.show);
      set('excluded', df.include);
    }

    /* The table has changed: the filter has its columns, levels and counts as
       they are now. Which rows it selects, hides and excludes is worked out
       again when the filter itself changes, and so when a column that it
       filters by is deleted. (Undo brings that column back, the condition on
       it, and the rows as they were.) */
    _filterFollows(e) {
      if (!this.table.dataFilter || (e && e.added)) return;
      clearTimeout(this.following);
      // (a million rows take a tenth of a second to count: not between one cell typed and the next)
      if (this.table.nrows > 2e5) this.following = setTimeout(() => this._follow(), 300);
      else this._follow();
    }

    _follow() {
      clearTimeout(this.following);
      this.following = null;
      const df = this.table && this.table.dataFilter;
      const said = df ? df.entries.filter((x) => SM.report.filterActive([x])) : [];
      this.renderDataFilter();
      if (said.some((x) => !df.entries.includes(x))) this._applyDataFilter();
    }

    setTable(t) {
      if (this.following) this._follow();            // (the table that is left: what its last change has still to do)
      if (this.off) this.off.forEach((f) => f());
      this.table = t;
      this.off = t ? [
        t.on('schema', () => { this.renderColumns(); this.renderTable(); }),
        t.on('data', (e) => { this.renderTable(); this.renderRows(); this._filterFollows(e); }),
        t.on('rowstate', () => this.renderRows()),
      ] : null;
      this.renderTable();
      this.renderColumns();
      this.renderRows();
      this._follow();                                // (it may have changed while another was in front)
    }

    renderTable() {
      const app = this.app;
      this.tableSelect.replaceChildren(...app.tables.map((t) => el('option', { value: t.id, text: t.name, selected: t === this.table ? true : null })));
      this.tableSelect.disabled = !app.tables.length;
      if (!app.tables.length) this.tableSelect.append(el('option', { text: 'No table open' }));
      const t = this.table;
      this.meta.replaceChildren();
      if (!t) return;
      this.meta.append(el('div', { text: `${t.nrows} row${t.nrows === 1 ? '' : 's'}, ${t.columns.length} column${t.columns.length === 1 ? '' : 's'}` }));
      if (t.source) this.meta.append(el('div', { text: t.source }));
      if (t.notes) this.meta.append(el('div', { class: 'sm-tablenotes', text: t.notes.length > 180 ? `${t.notes.slice(0, 180)}…` : t.notes, title: t.notes }));
      // the table's scripts, as JMP lists them: a click runs one (smui-scripts.js)
      const scripts = SM.scripts ? SM.scripts.list(t) : null;
      if (scripts) this.meta.append(scripts);
    }

    renderColumns() {
      const t = this.table;
      this.colList.replaceChildren();
      this.colItems = new Map();
      if (!t) { this.colCount.textContent = ''; return; }
      const f = this.colFilter.value.trim().toLowerCase();
      for (const c of t.columns) {
        if (f && !c.name.toLowerCase().includes(f)) continue;
        // (the buttons in an item are for the pointer: the keyboard has the list, its Enter and its menu)
        const tb = el('button', { type: 'button', class: 'sm-typebtn', tabindex: '-1', 'aria-label': `${c.name}: ${TYPE_LABEL[c.modelingType]}. Change the modeling type`, dataset: { type: c.id } }, typeIcon(c.modelingType));
        const flags = [c.formula ? 'ƒ' : '', c.role === 'label' ? 'label' : '', c.isNumeric ? '' : 'abc'].filter(Boolean).join(' ');
        // JMP's asterisk: the column has properties (a click opens Column Info); and its preselected role
        const props = c.properties || [];
        const star = props.length ? el('button', { type: 'button', class: 'smc-star', tabindex: '-1', dataset: { props: c.id }, text: '*', title: `Column properties: ${props.join(', ')}`, 'aria-label': `${c.name}: column properties ${props.join(', ')}. Open Column Info` }) : null;
        const role = c.preselectRole ? el('span', { class: 'smc-role', text: c.preselectRole === 'Weight' ? 'W' : c.preselectRole === 'Freq' ? 'F' : c.preselectRole, title: `Preselected role: ${c.preselectRole}` }) : null;
        const li = el('li', { id: `sm-panelcol-${c.id}`, role: 'option', draggable: 'true', dataset: { id: c.id }, 'aria-selected': 'false' },
          tb, el('span', { class: 'sm-colname', text: c.name }), role, star, flags ? el('span', { class: 'sm-colflag', text: flags }) : null);
        li.title = `${c.name}: ${TYPE_LABEL[c.modelingType]}, ${c.dataType}${props.length ? `; ${props.join(', ')}` : ''}${c.notes ? `. ${c.notes}` : ''}`;
        this.colItems.set(c.id, li);
        this.colList.append(li);
      }
      this.markColumns();
    }

    /* Which columns are selected, and which one the keyboard is at:
       marked on the items that are there, since a list made anew under the
       pointer would end the drag that is about to start. */
    markColumns() {
      const t = this.table;
      if (!t) return;
      const sel = new Set(this.app.selectedColumns().map((c) => c.id));
      this.colCount.textContent = `${sel.size ? `${sel.size}/` : ''}${t.columns.length}`;
      for (const [id, li] of this.colItems) {
        const on = sel.has(id);
        if (on !== li.classList.contains('is-selected')) { li.classList.toggle('is-selected', on); li.setAttribute('aria-selected', String(on)); }
      }
      this.colKeys.show();
    }

    _wireColumns() {
      const list = this.colList;
      const mark = this.colMark, shown = () => [...this.colItems.keys()];
      // the selection is the grid's
      const chosen = () => { const g = this.app.grid; g.refresh(); this.app.emit('columnselection', g.selectedColumns()); };
      list.addEventListener('click', (ev) => {
        const t = this.table;
        if (!t) return;
        const star = ev.target.closest('.smc-star');
        if (star) { ev.stopPropagation(); this.app.columnInfo(t.col(star.dataset.props)); return; }
        const tb = ev.target.closest('.sm-typebtn');
        if (tb) {
          const c = t.col(tb.dataset.type);
          SM.ui.menu(['continuous', 'ordinal', 'nominal'].map((m) => ({
            label: TYPE_LABEL[m], checked: c.modelingType === m, disabled: m === 'continuous' && !c.isNumeric,
            title: m === 'continuous' && !c.isNumeric ? 'A character column cannot be continuous; change its data type in Column Info' : null,
            action: () => { if (c.modelingType !== m) { this.app.recordOutline(t, 'Modeling Type'); t.setType(c.id, { modelingType: m }); } },
          })), tb, { returnFocus: list });
          return;
        }
        const li = ev.target.closest('li');
        if (!li) return;
        SM.util.listClick(ev, li.dataset.id, shown(), this.app.grid.colSel, mark);
        list.focus({ preventScroll: true });
        chosen();
      });
      list.addEventListener('dblclick', (ev) => {
        const li = ev.target.closest('li');
        if (li && !ev.target.closest('.sm-typebtn')) this.app.columnInfo(this.table.col(li.dataset.id));
      });
      list.addEventListener('contextmenu', (ev) => {
        // (the keyboard's menu key: the column it is at)
        const byKey = ev.target === list && ev.button !== 2, li = byKey ? this.colItems.get(mark.at) : ev.target.closest('li');
        if (!li) return;
        ev.preventDefault();
        const g = this.app.grid, r = li.getBoundingClientRect();
        mark.at = li.dataset.id;
        if (!g.colSel.has(li.dataset.id)) { g.colSel.clear(); g.colSel.add(li.dataset.id); chosen(); } else this.markColumns();
        SM.ui.menu(this.app.columnMenu(this.table.col(li.dataset.id)), byKey ? { x: r.left + 30, y: r.bottom } : { x: ev.clientX, y: ev.clientY }, { returnFocus: list });
      });

      let moving = null;                // the step of Undo of a move by the keys, which goes on while nothing else is done
      const shift = (by) => {
        const t = this.table, g = this.app.grid, app = this.app, set = g.colSel;
        if (!set.size) return;
        const to = SM.util.shifted(t.columns, (c) => set.has(c.id), by);
        if (to.every((c, i) => c === t.columns[i])) return;
        const move = () => t.orderColumns(to);
        if (moving && moving.version === t.version && app.undoStack[app.undoStack.length - 1] === moving.step) move();
        else if (!app.reorder(t, 'Move Column', move)) return;
        moving = { step: app.undoStack[app.undoStack.length - 1], version: t.version };
        g.refresh();
      };
      this.colKeys = SM.ui.listbox(list, {
        ids: shown, sel: () => this.app.grid.colSel, item: (id) => this.colItems.get(id), mark, changed: chosen, move: shift, none: true,
        enter: () => { const c = this.table.col(mark.at); if (c) this.app.columnInfo(c); },
      });
      // from the filter down into the list
      this.colFilter.addEventListener('keydown', (ev) => {
        if (ev.key !== 'ArrowDown' || !this.colItems.size) return;
        ev.preventDefault();
        const g = this.app.grid, first = shown()[0];
        list.focus();
        g.colSel.clear();
        SM.util.listClick(null, first, shown(), g.colSel, mark);
        chosen();
      });
      list.addEventListener('copy', (ev) => { if (this.app.grid) this.app.grid.copyColumns(ev); });

      /* Drag to another place in the list, or onto a launch dialog's role:
         the selected columns when the one dragged is among them. In the list
         they land above or below the name under the pointer, where the line
         shows; under the last name, at the end. */
      let dragged = null;
      const unmark = () => list.querySelectorAll('.sm-drop-before, .sm-drop-after').forEach((x) => x.classList.remove('sm-drop-before', 'sm-drop-after'));
      const place = (ev) => {
        const li = ev.target.closest('li') || list.lastElementChild;
        if (!li) return null;
        const r = li.getBoundingClientRect();
        return { li, after: ev.clientY > r.top + r.height / 2 };
      };
      list.addEventListener('dragstart', (ev) => {
        const li = ev.target.closest('li');
        if (!li) return;
        const g = this.app.grid;
        dragged = g.colSel.has(li.dataset.id) ? g.selectedColumns().map((c) => c.id) : [li.dataset.id];
        ev.dataTransfer.setData(SM.launch.MIME, JSON.stringify(dragged));
        ev.dataTransfer.setData('text/plain', dragged.map((id) => this.table.col(id).name).join('\n'));
        ev.dataTransfer.effectAllowed = 'copyMove';
      });
      list.addEventListener('dragover', (ev) => {
        const p = dragged && place(ev);
        if (!p) return;
        ev.preventDefault();
        unmark();
        p.li.classList.add(p.after ? 'sm-drop-after' : 'sm-drop-before');
      });
      list.addEventListener('dragleave', unmark);
      list.addEventListener('drop', (ev) => {
        const p = dragged && place(ev), t = this.table;
        unmark();
        if (!p) return;
        ev.preventDefault();
        const before = p.after ? t.columns[t.colIndex(p.li.dataset.id) + 1] || null : p.li.dataset.id;
        this.app.reorder(t, dragged.length > 1 ? 'Move Columns' : 'Move Column', () => t.moveColumns(dragged, before));
      });
      list.addEventListener('dragend', () => { dragged = null; unmark(); });
    }

    renderRows() {
      const t = this.table;
      this.rowTable.replaceChildren();
      if (!t) return;
      const c = t.counts();
      const lines = [['All rows', c.all, null], ['Selected', c.selected, 'selected'], ['Excluded', c.excluded, 'excluded'], ['Hidden', c.hidden, 'hidden'], ['Labeled', c.labeled, 'labeled']];
      for (const [label, n, flag] of lines) {
        const tr = el('tr', { class: n ? '' : 'is-zero' }, el('td', { text: label }), el('td', { text: String(n) }));
        if (n && flag !== 'selected') {
          tr.style.cursor = 'pointer';
          tr.title = flag ? `Select the ${label.toLowerCase()} rows` : 'Select all rows';
          tr.addEventListener('click', () => t.select(flag ? t.rowsWith(flag) : Array.from({ length: t.nrows }, (_, i) => i)));
        }
        this.rowTable.append(tr);
      }
    }
  }

  function redTriangle() {
    return SM.util.svg('svg', { viewBox: '0 0 10 10', width: 11, height: 11, 'aria-hidden': 'true' }, SM.util.svg('path', { d: 'M1.5 2.5 L8.5 2.5 L5 8.5 Z', fill: 'currentColor' }));
  }

  function infoSlot(key) {
    return typeof KvotInfo !== 'undefined' ? KvotInfo.slot(key) : null;
  }

  SM.panels = Object.freeze({ Panels, redTriangle });
}(typeof self !== 'undefined' ? self : this));

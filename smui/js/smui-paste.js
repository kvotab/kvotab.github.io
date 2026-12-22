/* ==========================================================================
   SMUI.HTML: A TABLE FROM COPIED CELLS

   File > New Table from Clipboard… (and Home's button) opens a dialog with
   a box to paste into: cells copied in a spreadsheet, a table of a web
   page, or rows of text. Under the box is what the table will be, as it is
   read: its rows and columns, its names and the first rows, read again
   whenever the text or a choice changes (SM.io.tableFromCopied).

   A paste on the page itself, with no text field, grid or dialog in use,
   opens the same dialog with what was pasted, so that copied cells become
   a table by ctrl/⌘+V alone and Enter. Files pasted that way (copied in
   the Finder or the Explorer) open as dropped files do.

   The browser's clipboard is not read by the page: a paste is the user's
   own, and asks for no permission.

     SM.paste.open(app, text)     the dialog, with text in its box
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { el } = SM.util;

  const SHOW_ROWS = 5, SHOW_COLS = 8;
  const SEPS = [['auto', 'Automatic'], ['\t', 'Tab'], [',', 'Comma'], [';', 'Semicolon'], ['space', 'Spaces'], ['|', 'Vertical bar']];
  const SEP_WORD = { '\t': 'tabs', ',': 'commas', ';': 'semicolons', space: 'spaces', '|': 'vertical bars' };
  const FILES = /\.(csv|tsv|txt|dat|tab|xlsx|xlsm|json|dta|sas7bdat|xpt|jmp|h5|hdf5|he5|hdf|nc|nc4|mat|ipynb|py|jsl)$/i;

  const kindOf = (c) => (c.format && /date/.test(c.format.kind || '') ? 'date' : c.isNumeric ? 'number' : 'text');

  function open(app, text = '') {
    const box = el('textarea', { class: 'sm-paste-text', rows: '7', wrap: 'off', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Copied cells', placeholder: 'Paste here: ctrl/⌘+V' });
    box.value = text;
    const field = (label, input) => { input.id = SM.util.uid('f'); return [el('label', { for: input.id, text: label }), input]; };
    const select = (choices, value) => el('select', null, ...choices.map(([v, lab]) => el('option', { value: v, selected: v === value ? true : null, text: lab })));
    const name = el('input', { type: 'text', autocomplete: 'off' });
    name.value = app.uniqueTableName('Pasted');
    const first = select([['auto', 'Automatic'], ['names', 'The column names'], ['data', 'Data']], 'auto');
    const sep = select(SEPS, 'auto');
    const dec = select([['auto', 'Automatic'], ['point', 'Point (1.5)'], ['comma', 'Comma (1,5)']], 'auto');
    const says = el('p', { class: 'sm-paste-says', role: 'status' });
    const shown = el('div', { class: 'sm-paste-preview' });
    const body = el('div', { class: 'sm-paste' },
      el('p', { class: 'sm-dialog-lead', text: 'Copy cells in a spreadsheet, a table on a web page or rows of text, and paste them in the box. What the table will be shows under it.' }),
      box,
      el('div', { class: 'sm-form' }, ...field('Table name', name), ...field('First row', first), ...field('Columns separated by', sep), ...field('Decimal mark', dec)),
      says, shown);

    let made = null;       // { table, header, delimiter }, or null when the text makes none
    const read = () => {
      made = null;
      shown.replaceChildren();
      says.classList.remove('is-error');
      if (!box.value.trim()) { says.textContent = 'Nothing pasted yet.'; return; }
      try {
        made = SM.io.tableFromCopied(box.value, { name: name.value.trim() || 'Pasted', sep: sep.value, header: first.value === 'auto' ? 'auto' : first.value === 'names', decimal: dec.value });
      } catch (e) {
        says.textContent = `No table: ${e.message || e}.`;
        says.classList.add('is-error');
        return;
      }
      const t = made.table;
      says.textContent = `${t.nrows} row${t.nrows === 1 ? '' : 's'} × ${t.columns.length} column${t.columns.length === 1 ? '' : 's'}${t.columns.length > 1 ? `, separated by ${SEP_WORD[made.delimiter] || made.delimiter}` : ''}; the first row is ${made.header ? 'the column names' : 'data'}.`;
      const cols = t.columns.slice(0, SHOW_COLS);
      const more = t.columns.length - cols.length;
      const head = el('tr', null, ...cols.map((c) => el('th', { class: c.isNumeric ? null : 'sm-l' }, c.name, el('span', { class: 'sm-paste-kind', text: kindOf(c) }))), more > 0 ? el('th', { class: 'sm-l', text: `… ${more} more` }) : null);
      const rows = [];
      for (let i = 0; i < Math.min(SHOW_ROWS, t.nrows); i++) {
        rows.push(el('tr', null, ...cols.map((c) => {
          const v = c.values[i];
          return el('td', { class: c.isNumeric ? null : 'sm-l', text: SM.table.isMissing(v) ? (c.isNumeric ? '•' : '') : SM.grid.cellText(c, v) });
        }), more > 0 ? el('td', { class: 'sm-l' }) : null));
      }
      if (t.nrows > SHOW_ROWS) rows.push(el('tr', null, el('td', { class: 'sm-l', colspan: String(cols.length + (more > 0 ? 1 : 0)), text: `… ${t.nrows - SHOW_ROWS} more row${t.nrows - SHOW_ROWS === 1 ? '' : 's'}` })));
      shown.append(el('table', { class: 'sm-rt' }, el('thead', null, head), el('tbody', null, ...rows)));
    };
    const later = SM.util.debounce(read, 160);
    box.addEventListener('input', later);
    for (const i of [first, sep, dec]) i.addEventListener('change', read);
    read();

    const dlg = SM.ui.dialog({
      title: 'New Table from Clipboard', body, info: 'file:clipboard', className: 'sm-paste-dialog',
      buttons: [
        { label: 'Cancel' },
        { label: 'Make Table', primary: true, action: () => {
          read();          // (the text may have changed since the last look)
          if (!made) { box.focus(); return false; }
          const t = made.table;
          t.name = app.uniqueTableName(name.value.trim() || 'Pasted');
          app.addTable(t);
          SM.ui.toast(`New table ${t.name}: ${t.nrows} rows × ${t.columns.length} columns`);
          return true;
        } },
      ],
    });
    // with cells in the box already, Enter makes the table
    if (text) requestAnimationFrame(() => dlg.el.querySelector('.sm-dialog-foot .primary')?.focus({ preventScroll: true }));
    return dlg;
  }

  SM.commands.register({
    menu: 'File', label: 'New Table from Clipboard…', order: 15,
    action: (app) => { open(app); },
    about: 'A table from cells copied in a spreadsheet, a table on a web page or rows of text: pasted into a box, with what the table will be shown under it. A paste on the page itself (ctrl/⌘+V outside a text field and the grid) opens it with what was pasted.',
    topics: {
      'file:clipboard': {
        kicker: 'File', title: 'New Table from Clipboard',
        lead: 'Makes a table of cells copied elsewhere: select them in a spreadsheet, a table on a web page or a text file, copy, and paste them in the box. A paste on the page itself (ctrl/⌘+V with no text field or grid in use) opens this dialog with what was pasted. The page does not read the clipboard by itself.',
        sections: [
          { heading: 'Fields', choices: [
            ['Table name', 'The name of the new table, on its tab. A name another open table has gets a number added.'],
            ['First row', 'Whether the first row pasted holds the column names. **Automatic** takes it for names unless one of its cells is a number or a date; without names the columns are Column 1, Column 2, …'],
            ['Columns separated by', 'What stands between two cells of a row. **Automatic**: tabs where the text has any, as cells copied in a spreadsheet do; otherwise the comma, semicolon or vertical bar that splits the first rows evenly, and where there is none of them, blanks if every row then has as many cells. **Spaces** takes any run of blanks as one separator.'],
            ['Decimal mark', '**Automatic** reads 1,5 as one and a half when numbers are written so and none with a point; choose Point or Comma when it guesses wrong.'],
          ] },
          { heading: 'What the table gets', text: 'A column of numbers is numeric and continuous, dates written as 2024-03-31 are dates, anything else is text and nominal; empty cells, a lone point and NA are missing. The lines under the box show the first rows as they are read: check them before Make Table. Modeling types and formats can be changed afterwards (Cols > Column Info).' },
          { heading: 'Into a table that is open', text: 'To put copied cells into a table instead, click the cell where they are to start and paste: rows are added as needed, and so are columns when the cells reach past the last one.' },
        ],
        more: { label: 'Data tables', id: 'help-tables' },
      },
    },
  });

  /* A paste on the page itself. */
  document.addEventListener('paste', (ev) => {
    const app = SM.app;
    if (ev.defaultPrevented || !app || !app.started) return;
    const t = ev.target;
    if (t && t.closest && t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), .sm-grid, .sm-modal-back')) return;
    if (document.querySelector('.sm-modal-back')) return;
    const cd = ev.clipboardData;
    if (!cd) return;
    const files = [...(cd.files || [])].filter((f) => FILES.test(f.name));
    if (files.length) { ev.preventDefault(); app.openFiles(files); return; }
    const text = cd.getData('text/plain');
    if (!text || !text.trim()) return;
    ev.preventDefault();
    open(app, text);
  });

  SM.paste = Object.freeze({ open });
}(typeof self !== 'undefined' ? self : this));

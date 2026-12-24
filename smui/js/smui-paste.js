/* ==========================================================================
   SMUI.HTML: A TABLE FROM COPIED CELLS

   File > New Table from Clipboard… (and Home's button) opens a dialog with
   a box to paste into: cells copied in a spreadsheet, a table of a web
   page, or rows of text. Under the box is what the table will be, as it is
   read: its rows and columns, its names and the first rows, read again
   whenever the text or a choice changes (SM.io.tableFromCopied). The
   choices are those of File > Open with Options (smui-import.js).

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
  const { many } = SM.cells;

  function open(app, text = '') {
    const box = el('textarea', { class: 'sm-paste-text', rows: '7', wrap: 'off', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Copied cells', placeholder: 'Paste here: ctrl/⌘+V' });
    box.value = text;
    const name = el('input', { type: 'text', autocomplete: 'off', id: SM.util.uid('f') });
    name.value = app.uniqueTableName('Pasted');
    const ch = new SM.importer.Choices(['sep', 'header', 'units', 'decimal', 'dates'], () => read());
    const says = el('p', { class: 'sm-paste-says', role: 'status' });
    const note = el('p', { class: 'sm-import-remarks' });
    const shown = el('div', { class: 'sm-paste-preview' });
    const body = el('div', { class: 'sm-paste' },
      el('p', { class: 'sm-dialog-lead', text: 'Copy cells in a spreadsheet, a table on a web page or rows of text, and paste them in the box. What the table will be shows under it.' }),
      box,
      el('div', { class: 'sm-form sm-form2' }, el('label', { for: name.id, text: 'Table name' }), name, ...ch.nodes),
      says, note, shown);

    let made = null;       // what SM.io.tableFromCopied gives, or null when the text makes no table
    function read() {
      made = null;
      shown.replaceChildren();
      note.textContent = '';
      says.classList.remove('is-error');
      if (!box.value.trim()) { says.textContent = 'Nothing pasted yet.'; ch.found(null); return; }
      try {
        made = SM.io.tableFromCopied(box.value, { name: name.value.trim() || 'Pasted', ...ch.values() });
      } catch (e) {
        says.textContent = `No table: ${e.message || e}.`;
        says.classList.add('is-error');
        ch.found(null);
        return;
      }
      ch.found({ ...made, ncol: made.table.columns.length });
      says.textContent = SM.importer.says(made.table, made);
      note.textContent = SM.importer.sentences(made.remarks);
      SM.importer.preview(shown, made.table);
    }
    const later = SM.util.debounce(read, 160);
    box.addEventListener('input', later);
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
          SM.ui.toast(`New table ${t.name}: ${many(t.nrows, 'row')} × ${many(t.columns.length, 'column')}`);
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
            ...['sep', 'header', 'units', 'decimal', 'dates'].map((k) => SM.importer.FIELD_HELP[k]),
          ] },
          { heading: 'What the table gets', text: 'A column of numbers is numeric and continuous, one of dates a date, anything else text and nominal; empty cells, a lone point and NA are missing, and so are a dash and Excel\'s errors (#N/A) among numbers. Tabs stand between the cells where the text has any, whatever else it holds. The lines under the box show the first rows as they are read: check them before Make Table. Modeling types and formats can be changed afterwards (Cols > Column Info).' },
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
    // (a picture that comes with copied cells is no file to open)
    const files = [...(cd.files || [])].filter((f) => app.opens(f.name));
    if (files.length) { ev.preventDefault(); app.openFiles(files); return; }
    const text = cd.getData('text/plain');
    if (!text || !text.trim()) return;
    ev.preventDefault();
    open(app, text);
  });

  SM.paste = Object.freeze({ open });
}(typeof self !== 'undefined' ? self : this));

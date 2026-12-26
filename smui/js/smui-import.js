/* ==========================================================================
   SMUI.HTML: A FILE READ BY CHOICE

   File > Open reads a text file, or a workbook's sheets, by what it finds in
   them (smui-readtext.js). File > Open with Options… shows that reading
   before the table is made: the file's first lines as they are, each marked
   for what it is taken for; every finding, with the choices there are
   instead; and the first rows of the table, read again at every change. A
   click on a line says that the table starts there.

   Read the File Again… (the Table panel's red triangle, and the note after
   File > Open where the reading had something to tell) opens the dialog for
   a table that came from such a file. The table then gets the new reading in
   place, as one step of Edit > Undo, and keeps what was done to it since:
   the names, types and properties of its columns, formulas, and row states
   where the rows are the same (SM.Table's mergeOf has the rules). The file
   is read as it is on the disk now, where the browser gives the page a way
   back to it (File > Open Recent has the same), and fetched again where it
   came from a web address: a file that has grown is read again this way.

   What a dialog shows is read from the beginning of the file, PART bytes of
   it; the table is made of all of it.

     SM.importer.choose(app)       asks for a file, and opens the dialog for it
     SM.importer.open(app, file, { handle, web, into, options, sheet })
                                   the dialog; into: the table to read it into,
                                   web: the address the file came from
     SM.importer.can(table)        whether there is a file to read again
     SM.importer.again(app, table) the dialog for a table's own file
     SM.importer.told(name, tables)  the note of a file opened: { text, action }

   Shared with the clipboard's dialog (smui-paste.js):
     new SM.importer.Choices(keys, onChange, values)   the choices, their
                                   labels and fields; values(), found(what)
     SM.importer.preview(host, table, { rows, cols })  a table's first rows
     SM.importer.says(table, found)                    what it is, in a line
     SM.importer.FIELD_HELP        the words of the (i) on each choice
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { el } = SM.util;
  const { many } = SM.cells;
  const { ENCODINGS, DATE_WORD } = SM.readText;

  const PART = 600000;              // the bytes of a file the dialog reads
  const RAW_LINES = 60;             // the lines of it that are shown as they are
  const TAKES = ['.csv', '.tsv', '.txt', '.dat', '.tab', '.xlsx', '.xlsm', '.xls', '.xlsb', '.ods', '.html', '.htm'];

  /* ---- the choices -------------------------------------------------------------- */
  const SEP_WORD = { '\t': 'tabs', ',': 'commas', ';': 'semicolons', space: 'blanks', '|': 'vertical bars' };
  const encodingName = (k) => (ENCODINGS.find(([v]) => v === k) || [k, k])[1];
  // each: its label, its choices after Automatic, and what Automatic found, in words
  const FIELDS = {
    encoding: { label: 'Text encoding', choices: ENCODINGS.slice(1), found: (f) => (f.encoding ? encodingName(f.encoding) : '') },
    sep: { label: 'Columns separated by', choices: [['\t', 'Tab'], [',', 'Comma'], [';', 'Semicolon'], ['space', 'Blanks'], ['|', 'Vertical bar']], found: (f) => (f.ncol > 1 ? SEP_WORD[f.delimiter] || f.delimiter : f.ncol === 1 ? 'one column' : '') },
    skip: { label: 'Lines above the table', text: true },
    header: { label: 'First row', choices: [['names', 'The column names'], ['data', 'Data']], found: (f) => (f.header ? 'the names' : 'data') },
    units: { label: 'Second row', choices: [['units', 'Units, for the names'], ['data', 'Data']], found: (f) => (f.units ? 'units' : 'data') },
    decimal: { label: 'Decimal mark', choices: [['point', 'Point (1.5)'], ['comma', 'Comma (1,5)']], found: (f) => (f.decimal === 'each' ? '' : f.decimal) },
    dates: { label: 'Dates', choices: [['dmy', 'Day, month, year'], ['mdy', 'Month, day, year'], ['ymd', 'Year, month, day'], ['text', 'Leave them as text']], found: (f) => (f.dates ? DATE_WORD[f.dates] : '') },
  };

  const FIELD_HELP = {
    encoding: ['Text encoding', 'How the file writes its letters. **Automatic** reads UTF-8 and UTF-16, and takes a text that is neither for Windows-1252, as Excel on Windows writes a CSV file, or for an old Mac\'s or DOS\'s where their letters make the words. If å, é or ß come out as other signs, choose another.'],
    sep: ['Columns separated by', 'What stands between two cells of a row. **Automatic** takes the tab, semicolon, vertical bar or comma that divides the rows into as many cells each, and blanks where none of them does. **Blanks** takes any run of them as one separator.'],
    skip: ['Lines above the table', 'How many lines stand before the first row of the table: a title, comments, an instrument\'s settings. Empty, it is found: the marks beside the lines show it, and a click on a line says that the table starts there. The lines go into the table\'s notes, as do lines under the table that an empty line sets apart.'],
    header: ['First row', 'Whether the first row holds the column names. **Automatic** tells by what stands under it: text over numbers is a name, and so are years and evenly spaced whole numbers over other numbers; a number over numbers of its kind is data. Without names the columns are Column 1, Column 2, …'],
    units: ['Second row', 'Whether the row under the names holds the units of the columns: s, °C, mg/l. They go into the names, time (s). **Automatic** takes it for units when each stands over a column that is all numbers, dates or times.'],
    decimal: ['Decimal mark', '**Automatic** tells the decimal comma from the decimal point by the numbers themselves; the other mark, a blank or an apostrophe may group the digits in threes (1 234,5; 1,234.5). Choose when it cannot know: 1,234 is either.'],
    dates: ['Dates', 'The order of day, month and year in dates like 31/12/2025. **Automatic** takes the one that reads every date of the column. When two do (01/02/2025), the column stays text until the order is chosen, unless another column of the table tells. Dates with the month\'s name, or the year first, need no choice.'],
  };

  class Choices {
    constructor(keys, onChange, values = {}) {
      this.keys = keys;
      this.inputs = {};
      this.nodes = [];            // label, field, label, field …
      for (const k of keys) {
        const f = FIELDS[k], id = SM.util.uid('f');
        let input;
        if (f.text) {
          input = el('input', { type: 'text', inputmode: 'numeric', id, size: 5, autocomplete: 'off', placeholder: 'Automatic' });
          input.value = values[k] == null || values[k] === 'auto' ? '' : String(values[k]);
          input.addEventListener('input', SM.util.debounce(onChange, 160));
        } else {
          input = el('select', { id }, el('option', { value: 'auto', text: 'Automatic' }), ...f.choices.map(([v, lab]) => el('option', { value: v, text: lab })));
          input.value = Choices.toField(k, values[k]);
          input.addEventListener('change', onChange);
        }
        input.dataset.choice = k;
        this.inputs[k] = input;
        this.nodes.push(el('label', { for: id, text: f.label }), input);
      }
    }

    // header and units are true and false to the reader
    static toField(k, v) { return v == null || v === 'auto' ? 'auto' : k === 'header' ? (v ? 'names' : 'data') : k === 'units' ? (v ? 'units' : 'data') : v; }

    // the choices as SM.readText takes them; an Error for a number of lines that is none
    values() {
      const out = {};
      for (const k of this.keys) {
        const v = this.inputs[k].value;
        if (k === 'skip') {
          const t = v.trim();
          if (t !== '' && !/^\d{1,7}$/.test(t)) throw new Error(`${FIELDS.skip.label}: a whole number, or nothing for Automatic`);
          out.skip = t === '' ? 'auto' : Number(t);
        } else out[k] = v === 'auto' ? 'auto' : k === 'header' ? v === 'names' : k === 'units' ? v === 'units' : v;
      }
      return out;
    }

    // what was found, beside Automatic (null: nothing to tell)
    found(what) {
      for (const k of this.keys) {
        const f = FIELDS[k], input = this.inputs[k];
        if (f.text) { input.placeholder = what && what.skip != null ? `Automatic: ${what.skip}` : 'Automatic'; continue; }
        const word = what && input.value === 'auto' ? f.found(what) : '';
        input.options[0].textContent = word ? `Automatic: ${word}` : 'Automatic';
      }
    }
  }

  /* ---- the table as it is read ---------------------------------------------------- */
  const kindOf = (c) => (c.format && /date/.test(c.format.kind || '') ? 'date' : SM.util.isTime(c.format) ? 'time' : c.isNumeric ? 'number' : 'text');

  function preview(host, t, { rows = 5, cols = 8 } = {}) {
    const shown = t.columns.slice(0, cols), more = t.columns.length - shown.length;
    const head = el('tr', null, ...shown.map((c) => el('th', { class: c.isNumeric ? null : 'sm-l' }, c.name, el('span', { class: 'sm-paste-kind', text: kindOf(c) }))), more > 0 ? el('th', { class: 'sm-l', text: `… ${more} more` }) : null);
    const body = [];
    for (let i = 0; i < Math.min(rows, t.nrows); i++) {
      body.push(el('tr', null, ...shown.map((c) => {
        const v = c.values[i];
        return el('td', { class: c.isNumeric ? null : 'sm-l', text: SM.table.isMissing(v) ? (c.isNumeric ? '•' : '') : SM.grid.cellText(c, v) });
      }), more > 0 ? el('td', { class: 'sm-l' }) : null));
    }
    if (t.nrows > rows) body.push(el('tr', null, el('td', { class: 'sm-l', colspan: String(shown.length + (more > 0 ? 1 : 0)), text: `… ${many(t.nrows - rows, 'more row')}` })));
    host.replaceChildren(el('table', { class: 'sm-rt' }, el('thead', null, head), el('tbody', null, ...body)));
  }

  const says = (t, found) => `${many(t.nrows, 'row')} × ${many(t.columns.length, 'column')}${found.delimiter && t.columns.length > 1 ? `, separated by ${SEP_WORD[found.delimiter] || found.delimiter}` : ''}; the first row is ${found.header ? 'the column names' : 'data'}${found.units ? ', the second their units' : ''}.`;

  // the remarks of a reading as sentences: "The first row holds no names. …"
  const sentences = (remarks) => remarks.map((r) => `${r.charAt(0).toUpperCase()}${r.slice(1)}.`).join(' ');

  /* ---- the dialog --------------------------------------------------------------------- */
  const size = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} kB` : `${(n / 1e6).toFixed(1)} MB`);
  const stemOf = (name) => String(name || 'table').replace(SM.io.TEXT_NAME, '').replace(SM.io.BOOK_NAME, '');

  /* The file, as the dialog reads it again and again: source.sheets, their
     names, for a workbook; source.read(options, sheet) the table of its
     beginning, { table, found, whole }; source.lines(options, sheet) its
     first lines; source.all(options, sheet) the table of all of it. */
  async function textSource(file) {
    const whole = file.size <= PART;
    const u8 = new Uint8Array(await (whole ? file : file.slice(0, PART)).arrayBuffer());
    const read = ({ encoding, ...options }) => {
      const got = SM.io.textOf(u8, encoding, { part: !whole });
      let text = got.text;
      if (!whole) { const k = Math.max(text.lastIndexOf('\n'), text.lastIndexOf('\r')); if (k > 0) text = text.slice(0, k); }      // (the last line may be cut short)
      const table = SM.io.tableFromText(text, stemOf(file.name), options);
      const { found } = SM.io.origin(table);
      return { table, found: { ...found, encoding: got.encoding }, whole };
    };
    const lines = ({ encoding }) => SM.io.textOf(u8, encoding, { part: !whole }).text.replace(/^\ufeff/, '').split(/\r\n|\n|\r/, 5000);
    const all = async (options) => SM.io.tableOfBytes(whole ? u8 : new Uint8Array(await file.arrayBuffer()), file, options);
    return { sheets: null, read, lines, all, whole };
  }

  async function bookSource(file) {
    if (SM.io.byEngine(file.name)) SM.ui.toast(`Reading ${file.name} in the Python engine…`);
    const { sheets, notRead } = await SM.io.workbook(await file.arrayBuffer(), file.name);
    const full = sheets.filter((s) => s.rows.length);
    if (!full.length) throw new Error(notRead.length ? `no sheet could be read: ${notRead.join('; ')}` : 'the workbook has no data');
    const make = (options, k, rows) => SM.io.tableFromSheet({ ...full[k], rows }, { ...options, name: `${stemOf(file.name)}${sheets.length > 1 ? ` — ${full[k].name}` : ''}`, source: SM.io.sheetOf(file.name, full[k].name) });
    const HEAD = 3000;
    const read = (options, k) => { const whole = full[k].rows.length <= HEAD; const table = make(options, k, whole ? full[k].rows : full[k].rows.slice(0, HEAD)); return { table, found: SM.io.origin(table).found, whole }; };
    const all = async (options, k) => { const t = make(options, k, full[k].rows); SM.io.origin(t).file = file; return t; };
    return { sheets: full.map((s) => s.name), read, lines: (options, k) => full[k].rows.slice(0, 5000).map((r) => r.join('\u2003│\u2003')), all };
  }

  async function open(app, file, { handle = null, web = null, into = null, options = {}, sheet = null } = {}) {
    let source, book;
    try { book = await SM.io.isBook(file); source = await (book ? bookSource : textSource)(file); } catch (e) {
      if (e && e.name === 'NotReadableError') throw new Error(`${file.name} has changed or moved since it was opened, and the browser gives the page no way back to it. Open it again with File > Open.`);
      throw e;
    }
    const keys = book ? ['skip', 'header', 'units', 'dates'] : ['encoding', 'sep', 'skip', 'header', 'units', 'decimal', 'dates'];
    let made = null;            // { table, found, whole }, or null when the choices make no table
    let ch = null;
    const raw = el('div', { class: 'sm-raw', role: 'group', 'aria-label': 'The first lines of the file, as they are' });
    const line = el('p', { class: 'sm-paste-says', role: 'status' });
    const note = el('p', { class: 'sm-import-remarks' });
    const stays = into ? el('p', { class: 'sm-import-remarks sm-import-stays' }) : null;      // what becomes of what is the table's own
    const shown = el('div', { class: 'sm-paste-preview' });
    const sheetAt = () => (source.sheets ? Number(sheetSel.value) : 0);

    const drawRaw = (opts, found, fail) => {
      const lines = source.lines(opts, sheetAt());
      if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();        // (the last line's own end)
      const at = Math.min(lines.length, Math.max(RAW_LINES, (found ? found.skip : 0) + 12));
      // the first rows of the table: the first lines after those above it that hold something
      const rows = [];
      for (let i = found ? found.skip : 0; i < at && rows.length < 2; i++) if (lines[i].replace(/[;,\t|\s\u2003│]/g, '')) rows.push(i);
      const tag = (i) => (fail || !found ? '' : i < found.skip ? 'above' : found.header && i === rows[0] ? 'names' : found.units && i === rows[1] ? 'units' : '');
      const top = raw.scrollTop;
      raw.replaceChildren(...lines.slice(0, at).map((l, i) => {
        const t = tag(i);
        return el('div', { class: `sm-raw-line${t ? ` is-${t}` : ''}`, dataset: { line: i }, title: `Start the table on ${book ? 'row' : 'line'} ${i + 1}` },
          el('span', { class: 'sm-raw-n', text: String(i + 1) }), el('span', { class: 'sm-raw-tag', text: t }), el('span', { class: 'sm-raw-text', text: l.length > 400 ? `${l.slice(0, 400)}…` : l || ' ' }));
      }));
      if (lines.length > at) raw.append(el('div', { class: 'sm-raw-line' }, el('span', { class: 'sm-raw-n' }), el('span', { class: 'sm-raw-tag' }), el('span', { class: 'sm-raw-text', text: '…' })));
      raw.scrollTop = top;
    };

    const read = () => {
      made = null;
      line.classList.remove('is-error');
      note.textContent = '';
      if (stays) stays.textContent = '';
      let opts = {};
      try {
        opts = ch.values();
        made = source.read(opts, sheetAt());
      } catch (e) {
        line.textContent = `No table: ${e.message || e}.`;
        line.classList.add('is-error');
        shown.replaceChildren();
        ch.found(null);
        try { drawRaw(opts, null, true); } catch (e2) { raw.replaceChildren(); }
        return;
      }
      const { table, found, whole } = made;
      ch.found({ ...found, ncol: table.columns.length });
      line.textContent = `${says(table, found)}${whole ? '' : ` That is the beginning of the ${book ? 'sheet' : `file, ${size(PART)} of ${size(file.size)}`}: the table is made of all of it.`}`;
      note.textContent = sentences(found.remarks);
      if (into) {
        const { gone, grown } = into.mergeOf(table);
        const states = into.state.some((v) => v & ~1) || into.color.some((v) => v >= 0) || into.marker.some((v) => v >= 0);
        stays.textContent = [
          gone.length ? `Not in the file, so ${gone.length === 1 ? 'this column goes' : 'these columns go'}: ${gone.slice(0, 6).join(', ')}${gone.length > 6 ? ` and ${gone.length - 6} more` : ''}.` : '',
          whole && states ? (grown ? 'The rows that were there are the same: they keep their row states.' : 'The rows are not those that were there: the row states (excluded, hidden, labeled, colours, markers) go.') : '',
        ].filter(Boolean).join(' ');
      }
      preview(shown, table, { rows: 7, cols: 10 });
      drawRaw(opts, found, false);
    };
    raw.addEventListener('click', (ev) => {
      const l = ev.target.closest('.sm-raw-line[data-line]');
      if (!l || String(root.getSelection ? root.getSelection() : '')) return;       // (a line's text selected, to copy it)
      const k = Number(l.dataset.line);
      // (the line that Automatic starts on is Automatic's)
      ch.inputs.skip.value = '';
      const auto = (() => { try { return source.read({ ...ch.values(), skip: 'auto' }, sheetAt()).found.skip; } catch (e) { return null; } })();
      ch.inputs.skip.value = k === auto ? '' : String(k);
      read();
    });

    ch = new Choices(keys, read, options);
    let sheetSel = null;
    const top = [];
    const name = el('input', { type: 'text', autocomplete: 'off', id: SM.util.uid('f') });
    const nameFor = (k) => app.uniqueTableName(`${stemOf(file.name)}${source.sheets && source.sheets.length > 1 ? ` — ${source.sheets[k]}` : ''}`);
    if (source.sheets) {
      sheetSel = el('select', { id: SM.util.uid('f') }, ...source.sheets.map((s, k) => el('option', { value: String(k), text: s })));
      const k = source.sheets.indexOf(sheet);
      sheetSel.value = String(Math.max(0, k));
      let own = true;           // the name follows the sheet until it is typed over
      name.addEventListener('input', () => { own = false; });
      sheetSel.addEventListener('change', () => { if (own) name.value = nameFor(sheetAt()); read(); });
      top.push(el('label', { for: sheetSel.id, text: /\.html?$/i.test(file.name) ? 'Table' : 'Sheet' }), sheetSel);
    }
    if (!into) { name.value = nameFor(sheetAt()); top.unshift(el('label', { for: name.id, text: 'Table name' }), name); }
    read();
    const body = el('div', { class: 'sm-import' },
      el('p', { class: 'sm-dialog-lead', text: into
        ? `The file as it is now, read into ${into.name}: its cells become those shown below. The columns keep the names, types and properties they have been given, and formulas are computed again. Edit > Undo puts the table back.`
        : 'What Automatic finds is shown beside each choice. The table is read again at every change.' }),
      el('p', { class: 'sm-raw-head' }, el('strong', { text: file.name }), ` · ${size(file.size)} · a click on a ${book ? 'row' : 'line'} starts the table there`),
      raw,
      el('div', { class: 'sm-form sm-form2' }, ...top, ...ch.nodes),
      line, note, stays, shown);

    const make = async (dlg) => {
      read();                   // (a number may have been typed since the last look)
      if (!made) { line.scrollIntoView({ block: 'nearest' }); return false; }
      const opts = ch.values(), k = sheetAt();
      line.textContent = 'Reading…';
      await new Promise((r) => setTimeout(r));
      let t;
      try { t = await source.all(opts, k); } catch (e) {
        line.textContent = `No table: ${e.message || e}.`;
        line.classList.add('is-error');
        return false;
      }
      if (!dlg.open) return false;       // (cancelled meanwhile)
      const from = SM.io.origin(t);
      if (handle) from.handle = handle;
      if (web) { from.web = web; t.source = `from ${web}`; }
      if (into) {
        app.record(into, 'Read the File Again');
        const m = into.takeFrom(t);
        if (SM.formula) SM.formula.recalc(into);
        if (!m.own) app.markSaved(into);       // (it is as the file has it)
        const g = app.grids.get(into.id);
        if (g) g.refresh();
        const tab = app.tabOf(into);
        if (tab) app.showTab(tab);
        SM.ui.toast(`${into.name}: ${many(into.nrows, 'row')} × ${many(into.columns.length, 'column')} read again`);
      } else {
        t.name = app.uniqueTableName(name.value.trim() || stemOf(file.name));
        app.addTable(t, { saved: true });
        if (handle && SM.recent) SM.recent.add({ kind: 'file', name: file.name, handle });
        SM.ui.toast(`Opened ${file.name}: ${many(t.nrows, 'row')} × ${many(t.columns.length, 'column')}`);
      }
      return true;
    };
    return SM.ui.dialog({
      title: into ? 'Read the File Again' : 'Open with Options', body, info: 'file:import', className: 'sm-import-dialog',
      buttons: [{ label: 'Cancel' }, { label: into ? 'Read Again' : 'Open', primary: true, action: make }],
    });
  }

  /* ---- choosing the file ----------------------------------------------------------------- */
  let input = null;
  async function choose(app) {
    const take = async (file, handle) => {
      // what has no choices to make opens as File > Open opens it
      if (!SM.io.TEXT_NAME.test(file.name) && !SM.io.BOOK_NAME.test(file.name)) { await app.openFiles([file], { handles: handle ? [handle] : null }); return; }
      await open(app, file, { handle });
    };
    const fail = (e) => SM.ui.toast(e.message || String(e), { error: true });
    if (typeof root.showOpenFilePicker === 'function' && SM.recent && SM.recent.keeps()) {
      let picked = null;
      try {
        picked = await root.showOpenFilePicker({ multiple: false, types: [{ description: 'Text and workbooks', accept: { 'application/octet-stream': TAKES } }] });
      } catch (e) { if (e && e.name === 'AbortError') return; }
      if (picked) { try { await take(await picked[0].getFile(), picked[0]); } catch (e) { fail(e); } return; }
    }
    if (!input) {
      input = el('input', { type: 'file', accept: TAKES.join(','), hidden: true, 'aria-hidden': 'true' });
      input.addEventListener('change', () => { const f = input.files[0]; input.value = ''; if (f) take(f, null).catch(fail); });
      app.host.append(input);
    }
    input.click();
  }

  /* ---- a table's own file, again ------------------------------------------------------------- */
  const can = (t) => { const o = t && SM.io.origin(t); return !!(o && o.file); };

  async function again(app, t) {
    const o = SM.io.origin(t);
    if (!o || !o.file) throw new Error(`${t.name} did not come from a text file or a workbook that was opened in this visit.`);
    let file = o.file;
    if (o.web) {
      SM.ui.toast(`Fetching ${file.name} again…`);
      try { file = (await SM.web.fetchFile(o.web)).file; } catch (e) { SM.ui.toast(`${e.message} What was fetched the first time is read.`, { error: true }); }
      if (file !== o.file) file = new File([file], o.file.name, { type: file.type });
    } else if (o.handle) {
      const h = o.handle;
      let may = 'granted';
      if (typeof h.queryPermission === 'function') may = await h.queryPermission({ mode: 'read' });
      if (may !== 'granted' && typeof h.requestPermission === 'function') may = await h.requestPermission({ mode: 'read' });
      if (may !== 'granted') throw new Error(`${file.name}: the browser was not let read it`);
      try { file = await h.getFile(); } catch (e) {
        if (e && e.name === 'NotFoundError') throw new Error(`${o.file.name} is not where it was. File > Open finds it where it is.`);
        throw e;
      }
    }
    return open(app, file, { handle: o.handle || null, web: o.web || null, into: t, options: o.options, sheet: o.sheet || null });
  }

  /* The note after File > Open: how large the tables are and what the
     reading has to tell, with a button for reading it another way when it
     told something, or for showing it when it has come behind something else. */
  function told(app, name, tables) {
    const text = `Opened ${name}: ${tables.map((t) => `${many(t.nrows, 'row')} × ${many(t.columns.length, 'column')}`).join('; ')}`;
    const remarks = [...new Set(tables.flatMap((t) => { const o = SM.io.origin(t); return o ? o.found.remarks : []; }))];
    const front = tables.some((t) => app.tabOf(t) === app.activeTab), show = front || !tables.length ? null : app.toShow(tables[tables.length - 1]);
    if (!remarks.length) { SM.ui.toast(text, { action: show }); return; }
    const more = remarks.length > 3 ? ` … and ${remarks.length - 3} more to tell.` : '';
    const one = tables.length === 1 && can(tables[0]) ? tables[0] : null;
    SM.ui.toast(`${text}. ${sentences(remarks.slice(0, 3))}${more}`, {
      ms: 9000, action: show || (one ? { label: 'Read It Another Way…', run: () => again(app, one) } : null),
    });
  }

  /* ---- the menu, and the words of the (i) --------------------------------------------------------- */
  SM.commands.register({
    menu: 'File', label: 'Open with Options…', order: 21,
    action: (app) => choose(app),
    about: 'Opens a text file or a workbook\'s sheet with its first lines, every choice of how it is read, and the table it makes in sight: the text encoding, the separator, the lines above the table, names and units, the decimal mark and the order of dates.',
    topics: {
      'file:import': {
        kicker: 'File', title: 'Open with Options',
        lead: 'How a text file (CSV, TSV, any delimited text), a sheet of a workbook (Excel, OpenDocument) or a table of a saved web page becomes a table here. File > Open finds all of this by itself; here each finding is shown and can be chosen instead, and the table is read again at every change. **Read the File Again…**, in the red triangle of the Table panel, opens the same dialog for a table that is open.',
        sections: [
          { heading: 'The first lines', text: 'The file as it is, with the numbers of the lines. The marks beside them say what a line is taken for: **above** the table, the **names**, their **units**. Click a line to start the table there.' },
          { heading: 'The choices', choices: ['encoding', 'sep', 'skip', 'header', 'units', 'decimal', 'dates'].map((k) => FIELD_HELP[k]) },
          { heading: 'What a column becomes', list: [
            'A column of numbers is numeric and continuous, one of dates a date; anything else is text and nominal. Modeling types and formats can be changed afterwards (Cols > Column Info).',
            'A column of times of day (08:30, 08:30:15, 8:30 pm) is one of times: numbers of seconds after midnight, shown as times. Lengths of time are read by their seconds: 25:30:00. When no cell tells hours and minutes from minutes and seconds (1:10, 2:45), the column stays text; Data type in Cols > Column Info asks which they are.',
            'Empty cells, a lone point, NA, NaN and null are missing. So are a dash, .. or *, and Excel\'s errors (#N/A, #DIV/0!), in a column whose other cells are numbers; the column\'s notes say how many there were.',
            'A column in which every number has a percent sign is read as parts of one and shown as percentages: 12% is 0.12.',
            'Whole numbers with zeros in front that are all as long (02139) are codes and stay text, and so do numbers too long for a number to hold.',
          ] },
          { heading: 'Read the File Again', list: [
            'The cells of the table become those of the new reading, as one step of Edit > Undo: for a file that was read wrongly, and for one that has grown since. Reports made of the table stay; run them again for the new values (Redo).',
            'A column stays the same column, with the name it has been given. Where it is read as it was the first time it keeps its data type, modeling type, format, value order, labels, missing value codes, limits and notes. Columns deleted since come back, and cells typed over are the file\'s again.',
            'Columns with a formula stay, computed from the new cells, as long as the columns they use are there.',
            'When the rows that were there are unchanged and new ones only follow them, the row states stay, and so do columns filled by hand; otherwise those go. The dialog says so beforehand.',
            'In Chrome and Edge the file is read as it is on the disk now; a file from a web address is fetched again. In other browsers the page has the file only as it was when it was opened: open it anew when it has changed.',
          ] },
        ],
        more: { label: 'Data tables', id: 'help-tables' },
      },
    },
  });

  SM.importer = Object.freeze({ choose, open, can, again, told, Choices, preview, says, sentences, FIELD_HELP, SEP_WORD, PART });
}(typeof self !== 'undefined' ? self : this));

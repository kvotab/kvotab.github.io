/* ==========================================================================
   logn.html: A PASTED TABLE, CONVERTED

   The section "Convert a table": a text area, what each of the pasted
   columns is taken for, every row worked out beside it, and the lot copied,
   saved, or a row of it taken up as a distribution of the page. The reading
   and the arithmetic are in logn-table.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const M = root.LognModel, N = root.LognNumber, T = root.LognTable, P = root.LognParts;
  const { byId, el } = P;

  /* The most rows drawn; a copy or a file has them all. */
  const SHOWN = 300;

  /* What is worked out for each row, before the percentiles asked for. */
  const COLUMNS = [['μ', 'mu'], ['σ', 'sigma'], ['gm', 'median'], ['gsd', 'gsd'], ['Mean', 'mean'], ['sd', 'sd'], ['Mode', 'mode'], ['CV', 'cv'], ['Error factor', 'error_factor']];

  const EXAMPLE = 'Element\tMedian\tGSD\nCs\t0.11\t2.5\nSr\t0.005\t3.2\nI\t0.0003\t4\nRa\t2.4\t1.9';

  /* What a column is called: in a list, and in a sentence. */
  const isPoint = (what) => /^p\d/.test(what);
  const listed = (what) => (isPoint(what) ? `P${what.slice(1)}` : what === 'CV%' ? 'CV, in %' : P.METRICS[what].pill);
  const said = (what) => (isPoint(what) ? `P${what.slice(1)}` : what === 'CV%' ? 'the CV in %' : P.METRICS[what].said);

  /** @param {Object} page  what logn-ui.js hands its parts */
  function lognTableView(page) {
    const { settings } = page, text = P.takesFiles(byId('table-text')), out = byId('table-out');
    let table = null, results = [], problem = '', unkept = false;

    /** Read the text; the columns keep what was said of them while they are
        the same columns. */
    function read() {
      const before = table;
      table = T.parse(text.value);
      if (table && before && before.columns.length === table.columns.length && before.columns.every(({ title }, i) => title === table.columns[i].title)) {
        table.columns.forEach((column, i) => { column.what = before.columns[i].what; });
      }
      work();
    }
    function work() {
      problem = table ? T.problem(table.columns, said) : '';
      if (problem && table.unclear && !table.columns.some(({ what }) => what && what !== 'name')) problem = 'The headings do not say what the columns are: choose two.';
      results = table && !problem ? T.convert(table, page.digits()) : [];
      draw();
      page.pasted();
    }

    let asked = 0;
    text.addEventListener('input', () => { clearTimeout(asked); asked = setTimeout(read, 200); });
    /* Another text in the place of the one there is, which an Undo brings back. */
    function put(now, said_) {
      const before = state(), lost = text.value.trim() && text.value !== now;
      clearTimeout(asked);
      text.value = now;
      table = null;
      read();
      if (lost) page.undoable(said_, null, before);
    }
    byId('table-example').addEventListener('click', () => put(EXAMPLE, 'The example is in the place of your rows.'));
    byId('table-clear').addEventListener('click', () => { put('', 'The rows are cleared.'); text.focus(); });

    /* ---- The columns ---------------------------------------------------------- */

    /* What a column is taken for: a choice, and for a percentile its number. */
    function columnHead(column, i) {
      const point = column.what === 'p' || isPoint(column.what);
      const select = el('select', { 'data-column': i, 'aria-label': `What column ${i + 1}${column.title ? `, ${column.title},` : ''} is`, value: point ? 'p' : column.what },
        el('option', { value: '', text: 'not used' }), el('option', { value: 'name', text: 'name' }),
        ...T.METRICS.map((what) => el('option', { value: what, text: listed(what) })), el('option', { value: 'p', text: 'percentile' }));
      const number = point && el('input', { 'data-column': i, type: 'text', class: 'field tiny', 'data-range': 'percent', 'data-kind': 'percent', inputmode: 'decimal', autocomplete: 'off', 'aria-label': 'Which percentile', value: column.what.slice(1) });
      return el('th', { scope: 'col', class: column.what === 'name' ? 'is-words' : null }, el('span', { class: 'column-title', text: column.title || `column ${i + 1}` }), el('span', { class: 'column-what' }, select, number));
    }

    out.addEventListener('change', ({ target }) => {
      const column = target.dataset.column && table.columns[Number(target.dataset.column)];
      if (!column) return;
      if (target.tagName === 'SELECT') column.what = target.value === 'p' ? `p${table.columns.some(({ what }) => what === 'p95') ? 5 : 95}` : target.value;
      else {
        const got = N.read(target.value, 'percent');
        column.what = got.state === 'number' && got.value > 0 && got.value < 100 ? `p${got.value}` : 'p';
      }
      work();
    });

    const percentiles = () => page.percentiles().list;
    const outTitles = () => [...COLUMNS.map(([title]) => title), ...percentiles().map((p) => `P${page.exact(p)}`)];
    const outNumbers = (stats) => [...COLUMNS.map(([, key]) => stats[key]), ...percentiles().map((p) => M.percentile(stats.mu, stats.sigma, p))];
    const noteOf = (row) => row.error || (row.several > 1 ? `${row.several === 2 ? 'Two' : 'Three'} lognormals fit; this is the narrowest.` : '');

    function draw() {
      const failed = results.filter((row) => row.error).length, notes = results.some((row) => !row.error && noteOf(row));
      const left = table && table.above ? `${table.above === 1 ? 'The line' : `The ${table.above} lines`} above the headings ${table.above === 1 ? 'is' : 'are'} left out.` : '', lasts = table && unkept ? 'The rows are more than the browser keeps for the next visit.' : '';
      byId('table-state').textContent = !table ? '' : problem ? [problem, left].filter(Boolean).join(' ') : [
        `${table.rows.length.toLocaleString('en')} ${table.rows.length === 1 ? 'row' : 'rows'}${failed ? `, ${failed.toLocaleString('en')} of them not worked out` : ''}.`,
        table.more ? `The ${table.more.toLocaleString('en')} rows after the first ${T.ROWS.toLocaleString('en')} are left out.` : '',
        table.rows.length > SHOWN ? `The first ${SHOWN} are shown; a copy or a file has them all.` : '', left, lasts,
      ].filter(Boolean).join(' ');
      byId('table-state').classList.toggle('is-error', !!problem);
      byId('table-clear').disabled = !text.value;
      byId('table-end').hidden = !results.length;
      if (!table) { out.replaceChildren(); return; }

      const titles = outTitles();
      const head = el('thead', null,
        el('tr', { class: 'table-groups' }, el('td'), el('th', { colspan: table.columns.length, scope: 'colgroup', text: 'As pasted' }), !problem && el('th', { colspan: titles.length + (notes ? 1 : 0), scope: 'colgroup', class: 'is-first', text: 'Worked out' })),
        el('tr', null, el('td'), ...table.columns.map(columnHead), ...(problem ? [] : [...titles.map((title, i) => el('th', { scope: 'col', class: i ? null : 'is-first', text: title })), notes && el('th', { scope: 'col', class: 'is-words', text: 'Note' })])));
      const body = el('tbody', null, ...table.rows.slice(0, SHOWN).map((cells, r) => {
        const row = results[r];
        /* the button first, in sight however wide the table is */
        const add = row && !row.error && el('button', { type: 'button', class: 'btn small', 'data-add': r, 'aria-label': `Add ${row.name} to the page's distributions`, text: '+ add' });
        return el('tr', { 'data-row': r }, el('td', { class: 'add' }, add), ...table.columns.map((column, i) => el('td', { class: column.what === 'name' ? 'is-words' : column.what ? null : 'is-unused', text: cells[i] || '' })),
          ...(!row ? [] : row.error ? [el('td', { class: 'is-first row-error', colspan: titles.length + (notes ? 1 : 0), text: row.error })]
            : [...outNumbers(row.stats).map((v, i) => el('td', { class: i ? null : 'is-first', text: page.number(v) })), notes && el('td', { class: 'row-note', text: noteOf(row) })]));
      }));
      P.renew(out, head, body);
    }

    out.addEventListener('click', (event) => {
      const button = event.target.closest('[data-add]');
      if (!button) return;
      const { name, metrics, values } = results[Number(button.dataset.add)];
      page.add({ name, metrics, values });
    });

    /* ---- Copying and saving ------------------------------------------------------ */

    function rows() {
      const used = table.columns.map(({ what }, i) => ({ what, i })).filter(({ what }) => what && what !== 'name');
      const cellOf = T.reader(table);
      const cell = (row, i, what) => { const got = N.read(cellOf(row, i), isPoint(what) ? '' : M.kindOf(M.METRIC_FIELD[what === 'CV%' ? 'CV' : what])); return got.state !== 'number' ? row[i] || '' : what === 'CV%' ? +(100 * got.value).toPrecision(15) : got.value; };
      return [
        ['Name', ...used.map(({ what }) => `${listed(what)}, given`), ...outTitles(), 'Note'],
        ...results.map((row, r) => [row.name, ...used.map(({ what, i }) => cell(table.rows[r], i, what)), ...(row.stats ? outNumbers(row.stats) : outTitles().map(() => undefined)), noteOf(row)]),
      ];
    }
    byId('table-end').append(P.menu('Export', [
      { text: 'Copy', hint: 'for a spreadsheet', run: () => P.copy(T.forSpreadsheet(rows(), settings.mark), 'The table is') },
      { text: 'CSV', hint: 'as a file', run: () => P.save('lognormal-table.csv', T.csv(rows(), settings.mark, root.kvotCsvCell), 'text/csv;charset=utf-8') },
      { text: 'Excel', hint: 'as a workbook', run: () => P.saveExcel('lognormal-table.xlsx', 'Lognormals', rows()) },
      '-',
      page.decimalComma(),
    ], 'export-table'));

    /* What a visit leaves for the next. */
    function state() { return { text: text.value, whats: table ? table.columns.map(({ what }) => what) : [] }; }

    return Object.freeze({
      /** After a change of the digits or the percentiles. */
      draw: () => { if (table) draw(); },
      state,
      /** Whether the rows are more than the browser keeps. */
      tooMany(is) { if (is !== unkept) { unkept = is; draw(); } },
      /** What an earlier visit left, or an Undo brings back; nothing where
          there is none. */
      restore({ text: before, whats }) {
        clearTimeout(asked);
        text.value = typeof before === 'string' ? before : '';
        table = T.parse(text.value);
        if (table && Array.isArray(whats) && whats.length === table.columns.length) {
          const known = (what) => what === '' || what === 'name' || what === 'p' || isPoint(what) || T.METRICS.includes(what);
          table.columns.forEach((column, i) => { if (known(whats[i])) column.what = whats[i]; });
        }
        work();
      },
    });
  }

  root.lognTableView = lognTableView;
}(typeof self !== 'undefined' ? self : this));

/* ==========================================================================
   SMUI.HTML: A REPORT'S TABLE ON THE CLIPBOARD

   Copy Table, in the right click of every table of a report, puts it on the
   clipboard twice: as a table (HTML), which a document or a message takes as
   one, with its headings, their levels and the alignment of the columns; and
   as text with a tab between two cells, for a text editor. The numbers are
   those the report shows, with a plain minus sign (-), so that a spreadsheet
   takes them for numbers. Copy Table As has the others: with all digits, with
   true minus signs (−) for a document, and as Markdown or LaTeX source.

   A table to copy is { head: [row, …], body: [row, …], left: [column, …] }: a
   row is a list of cells { text, span, down }, null where a cell to the left
   or above covers the place, with the number behind the text, all its digits,
   as value where one is known (for smui-xlsx.js); left says which columns are
   set to the left. A crosstab stacks several numbers in a cell and names them
   in its corner: here each is a row of its own, its name in the second column
   (stacked).

     SM.rtcopy.of(table)                  from the table on the page, as it is
                                          shown; the rows it leaves out too
     SM.rtcopy.nameOf(table)              what to call it: its caption, or the
                                          heading it stands under
     SM.rtcopy.digits(rt)                 from a report table's numbers, with
                                          all their digits
     SM.rtcopy.text(s), html(s, { minus }), markdown(s), latex(s)
     SM.rtcopy.items(table, { name })     the menu's items: Copy Table, Copy
                                          Table As and Make into Data Table
   The writers know nothing of the page: tests/test-rtcopy.js runs them
   outside the browser.
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});

  // A table with more rows than this, one for each pair of many levels, is not copied whole: its text would take the page's memory.
  const MOST = 100000;
  const count = (n) => n.toLocaleString('en-US');

  const oneLine = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  // a number's minus sign as a keyboard has it
  const plain = (s) => s.replace(/−(?=[\d.∞])/g, '-');
  const wide = (s) => [...s.head, ...s.body].reduce((n, r) => Math.max(n, r.length), 0);

  /* ---- the table on the page ------------------------------------------------- */
  // A cell's lines: a crosstab stacks its counts and percentages in one. A ticked box is a ✓.
  const boxIn = (cell) => cell.querySelector('input[type="checkbox"], input[type="radio"]');
  function linesOf(cell) {
    const box = boxIn(cell);
    if (box) return [box.checked ? '✓' : ''];
    const divs = [...cell.querySelectorAll('div')].filter((d) => !d.querySelector('div'));
    return divs.length > 1 ? divs.map((d) => oneLine(d.textContent)) : [oneLine(cell.textContent)];
  }

  /* The rows of a part of the table (thead, tbody) as cells with their
     spans. A row whose cells have several lines becomes as many rows, so that
     every number has a cell of its own; names, where the lines have them, go
     into a second column. */
  function rowsOf(trs, names = null) {
    const out = [], down = [];          // down[j]: how many more rows a cell above covers column j
    for (const tr of trs) {
      const cells = [];
      let j = 0;
      const covered = () => { while (down[j] > 0) { down[j]--; cells[j] = null; j++; } };
      for (const td of tr.cells) {
        covered();
        const span = td.colSpan || 1, rows = td.rowSpan || 1;
        cells[j] = { lines: linesOf(td), span, down: rows, box: !!boxIn(td) };
        for (let k = 0; k < span; k++) { if (k) cells[j + k] = null; if (rows > 1) down[j + k] = rows - 1; }
        j += span;
      }
      covered();
      const high = Math.max(1, ...cells.map((c) => (c ? c.lines.length : 1)));
      const flat = cells.every((c) => !c || c.down === 1);
      const one = (text) => ({ text, span: 1, down: 1 });
      if (names) for (let k = 0; k < high; k++) out.push([one(cells[0].lines[k] || ''), one(names[k] || ''), ...cells.slice(1).map((c) => c && { text: c.lines[k] || '', span: c.span, down: 1 })]);
      else if (high > 1 && flat) for (let k = 0; k < high; k++) out.push(cells.map((c) => c && { text: c.lines[k] || '', span: c.span, down: 1 }));
      else out.push(cells.map((c) => c && { text: c.lines.filter(Boolean).join(' '), span: c.span, down: c.down, ...(c.box ? { box: true } : {}) }));
    }
    return out;
  }

  // The names of the lines that a crosstab stacks in its cells: the lines of its corner, or null.
  function namesOf(headRows, bodyRows) {
    if (headRows.length !== 1 || !bodyRows.length) return null;
    const names = linesOf(headRows[0].cells[0]);
    if (names.length < 2 || [...headRows[0].cells].slice(1).some((c) => linesOf(c).length > 1)) return null;
    const fits = (tr) => [...tr.cells].every((c, j) => c.rowSpan === 1 && c.colSpan === 1 && linesOf(c).length <= (j ? names.length : 1));
    return bodyRows.every(fits) ? names : null;
  }

  // columns with nothing in them (bars), and those of boxes with none ticked, left out
  function withoutEmpty(s) {
    const all = [...s.head, ...s.body], n = wide(s);
    const keep = Array.from({ length: n }, (_, j) => s.body.some((r) => r[j] && r[j].text !== '') || (all.some((r) => r[j] && r[j].text !== '') && !s.body.some((r) => r[j] && r[j].box)));
    if (keep.every(Boolean) || all.some((r) => r.some((c) => c && (c.span > 1 || c.down > 1)))) return s;
    const cut = (r) => r.filter((_, j) => keep[j]);
    return { ...s, head: s.head.map(cut), body: s.body.map(cut), left: s.left.filter((_, j) => keep[j]) };
  }

  function of(table) {
    const headRows = table.tHead ? [...table.tHead.rows] : [];
    let bodyRows = [...table.tBodies].flatMap((b) => [...b.rows]);
    const rt = table._rt;
    // a long table shows its first rows only, and says so in a line of its own
    const cut = !!rt && !table.classList.contains('sm-kv') && rt.rows.length > bodyRows.length - 1 && bodyRows.length > 0 && bodyRows[bodyRows.length - 1].cells.length === 1 && rt.columns.length > 1;
    if (cut) bodyRows = [];
    const names = cut ? null : namesOf(headRows, bodyRows);
    const s = { head: rowsOf(headRows), body: rowsOf(bodyRows, names), left: [] };
    if (names) Object.assign(s, { stacked: true, head: [['', '', ...[...headRows[0].cells].slice(1).map((c) => oneLine(c.textContent))].map((text) => ({ text, span: 1, down: 1 }))] });
    if (cut) {
      s.body = rt.rows.slice(0, MOST).map((r) => rt.columns.map((c) => ({ text: SM.report.cellText(r[c.key], c.fmt || 'num', c), value: r[c.key], span: 1, down: 1 })));
      if (rt.rows.length > MOST) s.body.push(rt.columns.map((_, j) => ({ text: j ? '' : `… ${count(rt.rows.length - MOST)} more rows`, span: 1, down: 1 })));
    }
    else if (rt && s.body.length === bodyRows.length) withValues(s.body, bodyRows, rt);
    const n = wide(s), sample = cut ? null : bodyRows[0];
    let j = 0;
    s.left = new Array(n).fill(false);
    if (cut) s.left = rt.columns.map((c) => (c.fmt || 'num') === 'text' || !!c.left);
    else if (table.classList.contains('sm-kv')) s.left = s.left.map((_, k) => k === 0);
    else if (sample) for (const td of sample.cells) { const l = td.classList.contains('sm-l') || (td.tagName === 'TH' && !/right|center/.test(root.getComputedStyle ? getComputedStyle(td).textAlign : '')); for (let k = 0; k < (td.colSpan || 1); k++) s.left[j++] = l; if (names && j === 1) s.left[j++] = true; }
    return withoutEmpty(s);
  }

  /* The number behind each cell that shows one, with all its digits, as the
     cell's value: for a workbook. The rows on the page are those of the
     table's own, and its columns but for the bars. A p-value under the limit
     is marked strong. */
  function withValues(body, trs, rt) {
    trs.forEach((tr, i) => {
      let k = 0;
      [...tr.cells].forEach((td, j) => {
        if (td.classList.contains('sm-rt-barcell')) return;
        const c = rt.columns[k++], v = c && rt.rows[i] ? rt.rows[i][c.key] : null;
        if (!body[i][j]) return;
        if (typeof v === 'number' && Number.isFinite(v)) body[i][j].value = v;
        if (td.classList.contains('p-sig')) body[i][j].strong = true;
      });
    });
  }

  function nameOf(table) {
    const box = table.closest('.sm-ob');
    return oneLine(table.caption && table.caption.textContent) || oneLine(box && box._outline && box._outline.titleEl.textContent) || 'Report table';
  }

  // A report table's own numbers, every digit of them: { columns, rows }, as rt() has them. A date is one, with what there is of its time of day.
  function digits(rt, { header = true } = {}) {
    const U = SM.util, as = (c, r) => (c.like && SM.report ? SM.report.likeOf(c, r) : null);
    const cell = (v, f) => {
      if (f && typeof v === 'number' && Number.isFinite(v) && !U.isTime(f)) return { text: U.isOwn(f) ? f.text(v) : U.isDate(f) ? U.fmtDateStat(v, { kind: v % 60000 ? 'datetime' : 'date', fine: true }) : `${v / U.SPAN_UNITS[f.unit][0]} ${U.SPAN_UNITS[f.unit][2]}`, span: 1, down: 1 };
      const x = v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : v;
      return { text: x == null || (typeof x === 'number' && Number.isNaN(x)) ? '' : typeof x === 'number' ? (Number.isFinite(x) ? String(x) : x > 0 ? '∞' : '-∞') : oneLine(x), span: 1, down: 1 };
    };
    return {
      head: header ? [rt.columns.map((c) => ({ text: oneLine(c.label != null ? c.label : c.key), span: 1, down: 1 }))] : [],
      body: rt.rows.map((r) => rt.columns.map((c) => cell(r[c.key], as(c, r)))),
      left: rt.columns.map((c) => (c.fmt || 'num') === 'text' || !!c.left),
    };
  }

  /* ---- its forms ------------------------------------------------------------------- */
  function text(s) {
    const n = wide(s);
    const line = (r) => Array.from({ length: n }, (_, j) => plain(r[j] ? r[j].text : '')).join('\t');
    return [...s.head, ...s.body].map(line).join('\n');
  }

  const escapeHtml = (x) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* Ruled above and below its headings and at its foot, as reports and papers
     set a table; the styles are in the cells, since a clipboard has no sheet
     of styles. */
  function html(s, { minus = '-' } = {}) {
    const sign = (t) => (minus === '-' ? plain(t) : t);
    const rule = '1px solid #000';
    const row = (r, tag, i, rows, first, last) => {
      const cells = r.map((c, j) => {
        if (!c) return '';
        const right = !s.left[j];
        const css = ['padding:2px 8px', `text-align:${c.span > 1 && tag === 'th' ? 'center' : right ? 'right' : 'left'}`, 'vertical-align:top'];
        if (tag === 'th') css.push('font-weight:bold');
        if (first) css.push(`border-top:${rule}`);
        if (last || i + c.down >= rows) css.push(`border-bottom:${rule}`);
        return `<${tag}${c.span > 1 ? ` colspan="${c.span}"` : ''}${c.down > 1 ? ` rowspan="${c.down}"` : ''} style="${css.join(';')}">${escapeHtml(sign(c.text)) || '&nbsp;'}</${tag}>`;
      });
      return `<tr>${cells.join('')}</tr>`;
    };
    const head = s.head.map((r, i) => row(r, 'th', i, s.head.length, i === 0, false));
    const body = s.body.map((r, i) => row(r, 'td', i, s.body.length, i === 0 && !head.length, false));
    return `<meta charset="utf-8"><table style="border-collapse:collapse;font-size:10pt">${head.length ? `<thead>${head.join('')}</thead>` : ''}<tbody>${body.join('')}</tbody></table>`;
  }

  // one line of headings from several: "sex F Mean"
  function flatHead(s) {
    const n = wide(s), out = new Array(n).fill('');
    for (const r of s.head) {
      let at = null, to = 0;
      for (let j = 0; j < n; j++) {
        if (r[j]) { at = r[j].text; to = j + r[j].span; }
        if (at && j < to) out[j] = out[j] ? `${out[j]} ${at}` : at;
      }
    }
    return out;
  }

  function markdown(s) {
    const n = wide(s);
    const cell = (x) => plain(x).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/([*_`<])/g, '\\$1');
    const line = (list) => `| ${list.join(' | ')} |`;
    const head = s.head.length ? flatHead(s).map(cell) : new Array(n).fill('');
    return [line(head), line(Array.from({ length: n }, (_, j) => (s.left[j] ? ':--' : '--:'))),
      ...s.body.map((r) => line(Array.from({ length: n }, (_, j) => cell(r[j] ? r[j].text : ''))))].join('\n') + '\n';
  }

  const TEX = {
    '\\': '\\textbackslash{}', '&': '\\&', '%': '\\%', $: '\\$', '#': '\\#', _: '\\_', '{': '\\{', '}': '\\}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}',
    '<': '$<$', '>': '$>$', '|': '$|$', '≤': '$\\le$', '≥': '$\\ge$', '≈': '$\\approx$', '≠': '$\\ne$', '±': '$\\pm$', '×': '$\\times$', '−': '$-$', '∞': '$\\infty$', '√': '$\\surd$', '·': '$\\cdot$',
    '²': '$^2$', '³': '$^3$', '⁻': '$^-$', '¹': '$^1$', '₀': '$_0$', '₁': '$_1$', '₂': '$_2$', '…': '\\dots{}', '–': '--', '°': '$^\\circ$',
  };
  const GREEK = { α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'varepsilon', ζ: 'zeta', η: 'eta', θ: 'theta', κ: 'kappa', λ: 'lambda', μ: 'mu', µ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi', ρ: 'rho', σ: 'sigma', τ: 'tau', φ: 'varphi', χ: 'chi', ψ: 'psi', ω: 'omega', Γ: 'Gamma', Δ: 'Delta', Θ: 'Theta', Λ: 'Lambda', Π: 'Pi', Σ: 'Sigma', Φ: 'Phi', Ψ: 'Psi', Ω: 'Omega' };
  for (const [k, v] of Object.entries(GREEK)) TEX[k] = `$\\${v}$`;

  function latex(s) {
    const n = wide(s);
    // (a negative number whole in its dollars; signs beside each other share theirs, χ² is $\chi^2$)
    const cell = (x) => {
      if (/^[−-][\d.][\d.,eE+−-]*$/.test(x)) return `$${plain(x)}$`;
      let out = '', math = '';
      const close = () => { if (math) out += `$${math}$`; math = ''; };
      for (const c of x) {
        const t = TEX[c] || c;
        if (t.length > 2 && t[0] === '$') math += t.slice(1, -1);
        else { close(); out += t; }
      }
      close();
      return out;
    };
    const line = (r, tag) => {
      const out = [];
      for (let j = 0; j < n;) {
        const c = r[j];
        if (c && c.span > 1) { out.push(`\\multicolumn{${c.span}}{${tag === 'th' ? 'c' : s.left[j] ? 'l' : 'r'}}{${cell(c.text)}}`); j += c.span; } else { out.push(c ? cell(c.text) : ''); j++; }
      }
      return `${out.join(' & ')} \\\\`;
    };
    return [`\\begin{tabular}{${Array.from({ length: n }, (_, j) => (s.left[j] ? 'l' : 'r')).join('')}}`, '\\hline',
      ...(s.head.length ? [...s.head.map((r) => line(r, 'th')), '\\hline'] : []),
      ...s.body.map((r) => line(r, 'td')), '\\hline', '\\end{tabular}'].join('\n') + '\n';
  }

  /* ---- the menu ------------------------------------------------------------------------ */
  // Onto the clipboard, and said.
  async function put(says, plainText, asHtml = null) {
    const ok = await SM.ui.toClipboard(plainText, asHtml);
    SM.ui.toast(ok ? says : 'Copying was refused by the browser', { error: !ok });
    return ok;
  }

  /* The table as a data table: one line of names, a crosstab's level on each
     of its rows, and a p-value without the asterisk that marks it. */
  function asData(table) {
    const s = of(table);
    s.body = s.body.map((r) => r.map((c) => (c && /^[\d.]+\*$/.test(c.text) ? { ...c, text: c.text.slice(0, -1) } : c)));
    s.head = [flatHead(s).map((x) => ({ text: x, span: 1, down: 1 }))];
    if (s.stacked) { let at = ''; for (const r of s.body) { if (r[0].text) at = r[0].text; else r[0] = { ...r[0], text: at }; } }
    return SM.io.tableFromCopied(text(s)).table;
  }

  function items(table, { name = null, data = null } = {}) {
    const rt = table._rt, kv = table.classList.contains('sm-kv');
    const made = () => {
      const t = data ? data() : asData(table);
      t.name = name || nameOf(table);
      t.source = 'made from a report table';
      return t;
    };
    const copy = (run) => () => (rt && rt.rows.length > MOST ? SM.ui.toast(`This table has ${count(rt.rows.length)} rows, more than the ${count(MOST)} that are copied: make a data table of it instead`, { error: true }) : run());
    return [
      { label: 'Copy Table', title: 'As a table for a document or a spreadsheet, with the digits shown', action: copy(() => { const s = of(table); return put('Table copied', text(s), html(s)); }) },
      { label: 'Copy Table As', submenu: () => [
        { label: 'With All Digits', disabled: !rt, title: 'Each number with all its digits, for a spreadsheet', action: copy(() => { const s = digits(rt, { header: !kv }); return put('Table copied, with all digits', text(s), html(s)); }) },
        { label: 'With True Minus Signs (−)', title: 'For a document; a spreadsheet may take −4.5 for a text', action: copy(() => { const s = of(table); return put('Table copied, with true minus signs', text(s), html(s, { minus: '−' })); }) },
        { label: 'Markdown', action: copy(() => put('Table copied as Markdown', markdown(of(table)))) },
        { label: 'LaTeX', action: copy(() => put('Table copied as LaTeX', latex(of(table)))) },
      ] },
      { label: 'Make into Data Table', disabled: !SM.app, action: () => SM.app.addUnique(made()) },
    ];
  }

  SM.rtcopy = Object.freeze({ of, nameOf, digits, text, html, markdown, latex, items });
}(typeof self !== 'undefined' ? self : this));

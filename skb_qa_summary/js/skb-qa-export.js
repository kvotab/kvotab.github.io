/* ==========================================================================
   SKB QC SUMMARY: what can be taken from the page

   What is shown, as the filters leave it: one table as CSV, or all of them as
   an Excel workbook with numbers as numbers; a work list with a sheet for
   each reviewer; the page on paper; and a link to the view.
   ========================================================================== */
'use strict';
/* eslint-disable no-unused-vars */

/*
  Quoting alone was not enough. The reviewer and comment columns come out of an
  uploaded workbook, and a cell someone had typed as "=HYPERLINK(...)" was
  written through unchanged — so opening the export in Excel ran it as a
  formula. kvotCsvCell forces such a value back to text.
*/
const csvText = (table) => '\ufeff' + table.map((a) => a.map((v) => kvotCsvCell(v)).join(';')).join('\r\n');
const saveCsv = (name, { head, body }) => download(new Blob([csvText([head, ...body])], { type: 'text/csv;charset=utf-8' }), `skb_qc_${name}.csv`);
/* A cell as a table has it: a number where the workbook has one. */
const cellValue = (v) => (typeof v === 'number' ? v : showValue(v));

/* ---- The tables: { head, body } --------------------------------------------------------------- */
function rowsTable(st) {
  return {
    head: ['Folder', 'File', 'Sheet', 'Excel row', 'ID', 'QC reviewer', 'QC status', 'QC comment', 'Time', 'Value', 'Unit', 'Distribution', 'Reference', 'Information', 'Comment'],
    body: st.list.map((r) => [r.folder, r.file, r.sheet, r.row, r.id, r.reviewer, r.label, r.comment, cellValue(r.time), cellValue(r.value), r.unit, r.dist || (r.type && typeKey(r.type) !== 'const') ? usedDistText(r.type, r.dist) : '', r.reference, r.information, r.note]),
  };
}
/* A parameter's value: the number it is, or what a series runs over. */
const valueCellOf = (e) => { const s = summaryOf(e), v = valueOf(e); return s.n === 1 && !s.series ? cellValue(s.value) : `${v.text} (${v.more})`; };
function paramsTable(params) {
  const { notes } = checksOf(), use = setsOfParams();
  return {
    head: ['Folder', 'File', 'ID', 'Rows', 'QC status', 'Approved', 'QC reviewers', 'Sheets', 'Needing attention', 'Worth a look', 'QC comment', 'Value', 'Unit', 'Distribution', 'Reference', 'Information', 'Input sets'],
    body: params.map((e) => [e.folder, e.file, e.id, e.rows, e.status, e.approved ? 'yes' : 'no', [...e.reviewers].join(', '), [...e.sheets].join(', '), e.why.join('; '), joined(notes.get(e.p) || []), joined(wordsOf(e, 'comment')),
      valueCellOf(e), summaryOf(e).unit, distOf(e), joined(wordsOf(e, 'reference')), joined(wordsOf(e, 'information')), (use.get(e.p) || []).map((s) => s.name).join(', ')]),
  };
}
function filesTable(st) {
  const head = ['Kind', 'Folder', 'File', 'Sheets', 'Parameters', 'Rows or values', 'Approved', 'In review', 'Preliminary', 'Other statuses', 'Traced to a QC row', 'From raw data', 'From workbooks not read', 'From sheets without QC columns', 'Not found in their workbook', 'QC reviewers', 'Traced to a delivery of raw data', 'Values that differ', 'Out of date'];
  const states = (params) => { const c = new Map(statusCounts(params)), ok = approvedIn(params), review = c.get('In review') || 0, prelim = c.get('Preliminary') || 0; return [ok, review, prelim, params.length - ok - review - prelim]; };
  const body = [...bookSummaries(st)].sort(byPath).map((b) => ['Source workbook', b.folder, b.file, [...b.sheets.keys()].join(', '), b.params.length, b.rows, ...states(b.params), '', '', '', '', '', reviewersText(b.params), '', '', '']);
  for (const x of visibleExports(st)) { const t = x.e.trace; body.push(['Input set', x.e.folder, x.e.name, x.e.sheet, x.params.length, x.e.values, ...states(x.params), t.traced, t.raw + t.none, t.missing, t.noQc, t.notFound, reviewersText(x.params), t.delivered, t.changed, x.e.stale ? 'yes' : 'no']); }
  return { head, body };
}
/* Every value of the input sets shown that is not what its workbook says now. */
function staleTable(st) {
  const body = [];
  for (const { e } of visibleExports(st)) for (const { s, c, r, id } of exportChanges(e)) { if (!st.mask[c.i]) continue; const [from, to] = c.what === 'value' ? [cellValue(c.from), cellValue(c.to)] : changeWords(c); body.push([e.set, id, c.what, from, to, r.unit, r.label, r.path, r.sheet, r.row, s.file]); }
  return { head: ['Input set', 'ID', 'What differs', 'In the export', 'In the workbook', 'Unit', 'QC status', 'Workbook', 'Sheet', 'Excel row', 'Source given in the export'], body };
}
function casesTable() {
  const info = (c) => { const d = document.createElement('div'); d.append(kvotSanitizeHtml(String(c.file.toml.info ?? ''))); return d.textContent.trim().replace(/\s+/g, ' '); };
  return {
    head: ['Case', 'Folder', 'Description', 'Parameter files', 'Input sets', 'Data files', 'Parameters', 'Approved', 'Needing attention', 'Counted from', 'Exports out of date'],
    body: cases.list.map((c) => { const ps = paramsOfRows(caseMembers(c)).params, keys = setKeysOf(c); return [c.name, c.config.folder, info(c), c.inputs.files.map((f) => f.file).join(', '), c.inputs.files.map((f) => f.set).filter(Boolean).join(', '), c.data.length, ps.length, approvedIn(ps), flaggedIn(ps), { export: 'exports', toml: 'data.toml', none: '' }[caseSource(c)], exportFiles.filter((e) => e.stale && keys.includes(setKey(e.set))).map((e) => e.set).join(', ')]; }),
  };
}
/* The comparison that is under Compare, a line for each difference. */
function compareTable(st) {
  const result = comparing.kind === 'earlier' ? currentChanges() : comparison(), body = [];
  for (const x of comparedLines(st, result).list) {
    const f = x.b || x.a, where = [f.id, f.source || f.path || ''];
    if (x.only) body.push([...where, x.only === 'a' ? (comparing.kind === 'earlier' ? 'Gone' : 'Only in the first') : comparing.kind === 'earlier' ? 'New' : 'Only in the second', x.only === 'a' ? pointsWord(f) : '', x.only === 'b' ? pointsWord(f) : '', '', f.status]);
    else for (const d of x.diffs) {
      const one = d.what === 'value' && d.points.length === 1 && isBlank(d.points[0][0]) ? d.points[0] : null;
      body.push([...where, aspectLabel(d.what), one ? cellValue(one[1] ?? '') : d.from, one ? cellValue(one[2] ?? '') : d.to, d.note || '', x.slipped ? 'approved then and now' : f.status]);
    }
  }
  return { head: ['ID', 'Workbook', 'What differs', ...(comparing.kind === 'earlier' ? ['Then', 'Now'] : ['First', 'Second']), 'Note', 'QC status'], body };
}
const compareNames = () => (comparing.kind === 'earlier' ? [stateName(snapshot), 'now'] : [comparing.a, comparing.b].map((v) => sidesOf(comparing.kind).find((s) => s.value === v)?.label || ''));

/* ---- Excel ------------------------------------------------------------------------------------------ */
async function excelBook() {
  if (!window.JSZip) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', { integrity: 'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG', crossOrigin: 'anonymous' });
  if (typeof XlsxWriter === 'undefined') await loadScript('./resources/js/xlsxwrite.js?v=20261223');
  const book = new XlsxWriter('skb_qc.xlsx');
  return { book, title: book.addFormat({ bold: true, font_size: 14 }), strong: book.addFormat({ bold: true }), top: book.addFormat({ bold: true, bg_color: 'E9EDF1', text_wrap: true, valign: 'top', bottom: 1 }), names: new Set() };
}
/* A text as a cell can hold it: at most 32,767 characters, and none that the file, which is XML, has no way to write. */
const CELL_LONGEST = 32767;
function cellText(text) {
  const t = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, ' '), cut = t.length > CELL_LONGEST ? `${t.slice(0, CELL_LONGEST - 1)}…` : t;
  return cut.toWellFormed?.() ?? cut;
}
/* Rows put on a sheet. To the writer a text that begins with = is a formula; written as a string it is the text it is. */
function putRows(x, sheet, rows) {
  const texts = [];
  x.book.writeData(rows.map((row, r) => row.map((v, c) => { if (typeof v !== 'string') return v; const t = cellText(v); if (!t.startsWith('=')) return t; texts.push([r, c, t]); return ''; })), sheet);
  for (const [r, c, t] of texts) x.book.writeString(r, c, t, null, sheet);
}
/* A sheet of the book: its table with a heading that stays, each column as wide as what is in it, up to a point. */
function addSheet(x, name, { head, body }) {
  /* Excel's rules for a sheet's name: 31 letters, without these signs, and no two alike whatever their case. */
  const base = cellText(String(name)).replace(/[[\]:*?/\\]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Sheet';
  let sheet = base;
  for (let k = 2; x.names.has(sheet.toLowerCase()); k++) sheet = `${base.slice(0, 28)} ${k}`;
  x.names.add(sheet.toLowerCase());
  putRows(x, sheet, [head, ...body]);
  head.forEach((h, c) => {
    x.book.write(0, c, h, x.top, sheet);
    let wide = Math.min(h.length, 14);
    for (let r = 0; r < Math.min(body.length, 400); r++) { const v = body[r][c]; if (v != null) wide = Math.max(wide, String(v).length); }
    x.book.setColumn(c, c, Math.min(wide + 2, 60), null, {}, sheet);
  });
  x.book.freezePanes(sheet, 1, 0);
  x.book.fitToPage(sheet, { landscape: true });
  return sheet;
}
/* The first sheet: when, of what, through which filters, and how far the review has come. */
function addSummary(x, st) {
  const sheet = 'Summary', words = filterWords(), counts = statusCounts(st.params);
  x.names.add('summary');
  const lines = [['QC summary'], ['Made', new Date().toLocaleString('en-GB')], ['Files read', loadedFiles.length + tomlFiles.length], ['Filters', words.length ? words.map((w) => `${w.name}: ${w.all || w.text}`).join('; ') : 'none'], [],
    ['Parameters', st.params.length], ['Approved', approvedIn(st.params), pct(approvedIn(st.params), st.params.length)], [], ['QC status', 'Parameters', 'Share'], ...counts.map(([k, n]) => [k, n, pct(n, st.params.length)]), [],
    ['QC reviewer', 'Parameters', 'Approved', 'Not approved'], ...matrixRows(st, 'reviewer').map((m) => [m.label, m.params.length, approvedIn(m.params), notApproved(m.params)])];
  putRows(x, sheet, lines);
  lines.forEach((l, r) => { if (l[0] === 'QC summary') x.book.write(r, 0, l[0], x.title, sheet); else if (l[0] === 'QC status' || l[0] === 'QC reviewer') l.forEach((v, c) => x.book.write(r, c, v, x.top, sheet)); });
  x.book.setColumn(0, 0, 26, null, {}, sheet); x.book.setColumn(1, 3, 16, null, {}, sheet);
}
/* A workbook made while the page says so; what goes wrong is said too. */
async function saveExcel(name, fill) {
  showStatus('Making the workbook…');
  await new Promise((resolve) => setTimeout(resolve, 30));
  try {
    const x = await excelBook();
    fill(x);
    download(await x.book.save(), name);
    showStatus(`Saved as ${name}.`);
  } catch (e) { showStatus(`The workbook could not be made: ${faultOf(e)}. The CSV files have the same tables.`, { error: true }); }
}
const exportExcel = () => saveExcel('skb_qc_summary.xlsx', (x) => {
  const st = filterState();
  addSummary(x, st);
  if (rows.length) addSheet(x, 'Parameters', paramsTable(st.params));
  addSheet(x, 'Files', filesTable(st));
  const stale = staleTable(st);
  if (stale.body.length) addSheet(x, 'Values out of date', stale);
  if (cases?.list.length) addSheet(x, 'Calculation cases', casesTable());
  if (snapshot) { const was = { ...comparing }; Object.assign(comparing, { kind: 'earlier', aspect: '' }); try { addSheet(x, 'Changed', compareTable(st)); } finally { Object.assign(comparing, was); } }
});
/* What is left for each reviewer: the parameters shown that are not approved, a sheet a person, workbook by workbook. */
const exportWork = () => saveExcel('skb_qc_work_list.xlsx', (x) => {
  const st = filterState(), who = new Map();
  for (const e of st.params) if (!e.approved) for (const r of e.reviewers) { if (!who.has(r)) who.set(r, []); who.get(r).push(e); }
  /* By name; of one name spelled in two ways, the usual one first. */
  const people = [...who].sort((a, b) => (a[0] === BLANK) - (b[0] === BLANK) || PLAIN.compare(a[0].toLowerCase(), b[0].toLowerCase()) || b[1].length - a[1].length);
  addSheet(x, 'All', { head: ['QC reviewer', 'Parameters not approved', 'In review', 'Preliminary', 'To look at'], body: people.map(([name, list]) => { const c = new Map(statusCounts(list)); return [name, list.length, c.get('In review') || 0, c.get('Preliminary') || 0, list.filter((e) => remarksOf(e).length).length]; }) });
  for (const [name, list] of people) {
    addSheet(x, name === BLANK ? 'No reviewer' : name, {
      head: ['Workbook', 'Sheet', 'Rows', 'ID', 'Value', 'Unit', 'Distribution', 'QC status', 'QC comment', 'To look at', 'Reference', 'Folder'],
      body: list.map((e) => [e.file, [...e.sheets].join(', '), rowsText(e.at.map((i) => rows[i].row)), e.id, valueCellOf(e), summaryOf(e).unit, distOf(e), e.status, joined(wordsOf(e, 'comment')), joined(remarksOf(e)), joined(wordsOf(e, 'reference')), e.folder]),
    });
  }
});

/* ---- The menu ---------------------------------------------------------------------------------------- */
const EXPORTS = {
  'export-xlsx-btn': { run: exportExcel, there: () => rows.length > 0 || exportFiles.length > 0 },
  'export-work-btn': { run: exportWork, there: () => filterState().params.some((e) => !e.approved) },
  'export-params-btn': { run: () => saveCsv('parameters', paramsTable(sortedParams(filterState()))), there: () => rows.length > 0 },
  'export-btn': { run: () => saveCsv('filtered', rowsTable(filterState())), there: () => rows.length > 0 },
  'export-files-btn': { run: () => saveCsv('files', filesTable(filterState())), there: () => rows.length > 0 || exportFiles.length > 0 },
  'export-stale-btn': { run: () => saveCsv('out_of_date', staleTable(filterState())), there: () => staleTable(filterState()).body.length > 0 },
  'export-cases-btn': { run: () => saveCsv('cases', casesTable()), there: () => cases?.list.length > 0 },
  'export-compare-btn': { run: () => saveCsv('comparison', compareTable(filterState())), there: () => activeTab === 'compare' && !$('compare-result').hidden },
  'export-print-btn': { run: () => window.print(), there: () => true },
  'export-link-btn': { run: async () => showStatus(await copyText(linkToView()) ? 'The link is copied. It opens this view for somebody who adds the same files; it holds the names in the filters, not the files.' : 'The browser did not let the page copy the link.'), there: () => true },
};
function wireExports() {
  for (const [id, x] of Object.entries(EXPORTS)) $(id).addEventListener('click', x.run);
  $('export-menu').addEventListener('beforetoggle', (e) => {
    if (e.newState !== 'open') return;
    for (const [id, x] of Object.entries(EXPORTS)) $(id).hidden = !x.there();
    if (!$('export-compare-btn').hidden) $('export-compare-btn').dataset.hint = `${compareNames().join(' and ')}, a line for each difference`;
  });
}

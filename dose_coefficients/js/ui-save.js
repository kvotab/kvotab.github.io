/*
  dose_coefficients.html: what a tab shows, saved or copied.

  A tab gives its tables (tables(), a member of its part of the page,
  ui-base.js) as { file, sheets, about }: file the name without its ending;
  sheets [{ name, head, rows, widths, freeze }], a header of texts and rows of
  numbers and texts, the numbers in full; about [[what, text], ...], what the
  numbers are of. It can say more: said, how many of its rows these are;
  digits, other than the page's; aboutName, another name for the sheet About;
  tableOnly, a CSV file with one header row and nothing over it. From them
  come

    an Excel workbook   a sheet each, and the sheet About (xlsxwrite.js and
                        JSZip, loaded when first needed)
    a CSV file          the sheets one under another, each under its name
                        where there are several, below what they are of
    the clipboard       the tables as text for a spreadsheet and, for a
                        document, as tables

  A number goes to the workbook as it is and is shown with the digits asked
  for; in a CSV file and on the clipboard it has six figures.
*/
import { $, h, download, csvLine, saveCsv, digits, tablesOf } from './ui-base.js';
import { menuSaid, whyNot } from './ui-menu.js';

const JSZIP = {
  src: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  integrity: 'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG',
};
const loadScript = (src, integrity) => new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = src;
  if (integrity) { s.integrity = integrity; s.crossOrigin = 'anonymous'; }
  s.onload = resolve;
  s.onerror = () => { s.remove(); reject(new Error(`${src.split('/').pop().split('?')[0]} did not load`)); };
  document.head.append(s);
});
/** The writer of Excel workbooks, loaded once. */
async function excelWriter() {
  if (typeof window.JSZip === 'undefined') await loadScript(JSZIP.src, JSZIP.integrity);
  if (typeof window.XlsxWriter === 'undefined') await loadScript(new URL('../../resources/js/xlsxwrite.js?v=20261004', import.meta.url).href);
  return window.XlsxWriter;
}
/** A text that a spreadsheet would take for a formula, with a blank before it. */
export const plainText = (v) => (typeof v === 'string' && /^[=+\-@]/.test(v) ? ` ${v}` : v);

/** The page, as a file says where its numbers were calculated. */
export const PAGE = 'https://kvotab.se/dose_coefficients.html';
export const calculatedAt = (when = new Date()) => `${when.toISOString().slice(0, 16).replace('T', ' ')} UTC, in a web browser, by ${PAGE}`;

async function saveExcel(t) {
  const Writer = await excelWriter();
  const x = new Writer(`${t.file}.xlsx`);
  const bold = x.addFormat({ bold: true });
  // A number is there in full and shown as the page would: whole ones as they are, others to three figures, very small and very large ones with a power of ten.
  const formats = new Map(), power = `0.${'0'.repeat((t.digits ?? digits()) - 1)}E+00`;
  const formatOf = (v) => {
    const a = Math.abs(v);
    const f = Number.isInteger(v) && a < 1e9 ? 'General' : a < 1e-2 || a >= 1e5 ? power
      : a >= 100 ? '0' : `0.${'0'.repeat(2 - Math.floor(Math.log10(a)))}`;
    if (!formats.has(f)) formats.set(f, x.addFormat({ numFormat: f }));
    return formats.get(f);
  };
  for (const s of t.sheets) {
    x.writeRow(0, 0, s.head.map(plainText), bold, s.name);
    s.rows.forEach((r, i) => r.forEach((v, j) => {
      if (v == null || v === '') return;
      x.write(i + 1, j, plainText(v), typeof v === 'number' ? formatOf(v) : undefined, s.name);
    }));
    x.freezePanes(s.name, 1, s.freeze ?? 1);
    s.head.forEach((_, j) => x.setColumn(j, j, s.widths?.[j] ?? s.widths?.[s.widths.length - 1] ?? 14, undefined, {}, s.name));
  }
  const about = t.aboutName || 'About';
  t.about.forEach(([k, v], i) => { x.write(i, 0, k, bold, about); x.write(i, 1, plainText(String(v)), undefined, about); });
  x.setColumn(0, 0, 24, undefined, {}, about);
  x.setColumn(1, 1, 110, undefined, {}, about);
  download(await x.save(), `${t.file}.xlsx`);
}

const six = (v) => (v == null ? '' : typeof v === 'number' ? String(Number(v.toPrecision(6))) : v);
function saveText(t) {
  const lines = t.tableOnly ? [] : [...t.about.map(([k, v]) => csvLine([k, v])), ''];
  t.sheets.forEach((s, k) => {
    if (k) lines.push('');
    if (t.sheets.length > 1) lines.push(csvLine([s.name]));
    lines.push(csvLine(s.head), ...s.rows.map((r) => csvLine(r.map(six))));
  });
  saveCsv(lines, `${t.file}.csv`);
}

/** Text to the clipboard, with the same as markup where the browser takes it; throws where it refuses. */
export async function toClipboard(text, html) {
  if (html && typeof ClipboardItem === 'function' && navigator.clipboard?.write) {
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
  } else if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
  else throw new Error('this browser gives the page no clipboard');
}
async function copyTables(t) {
  const clean = (v) => String(six(v)).replace(/[\t\r\n]+/g, ' ');
  const text = t.sheets.map((s) => [t.sheets.length > 1 ? s.name : null, s.head.map(clean).join('\t'), ...s.rows.map((r) => r.map(clean).join('\t'))].filter((l) => l !== null).join('\n')).join('\n\n');
  const cells = (tag, r) => h('tr', {}, r.map((v) => h(tag, {}, clean(v))));
  const html = t.sheets.map((s) => (t.sheets.length > 1 ? h('p', {}, h('b', {}, s.name)).outerHTML : '')
    + h('table', { border: 1 }, h('thead', {}, cells('th', s.head)), h('tbody', {}, s.rows.map((r) => cells('td', r)))).outerHTML).join('');
  await toClipboard(text, html);
}

/** A tab's tables, saved as 'xlsx' or 'csv' or copied ('copy'); el is the menu's item. */
export async function saveTab(tab, as, el) {
  const t = tablesOf(tab);
  if (!t) { menuSaid(el, 'Nothing is calculated yet.', true); return; }
  const some = t.said ? ` (${t.said})` : '';
  try {
    if (as === 'xlsx') { menuSaid(el, 'Making the workbook…'); await saveExcel(t); menuSaid(el, `Saved: ${t.file}.xlsx${some}`); }
    else if (as === 'csv') { saveText(t); menuSaid(el, `Saved: ${t.file}.csv${some}`); }
    else { await copyTables(t); menuSaid(el, `${t.sheets.length > 1 ? `Copied: ${t.sheets.length} tables` : 'Copied'}${some}`); }
  } catch (err) {
    menuSaid(el, as === 'xlsx' ? `No workbook (${whyNot(err)}); the CSV file has the same tables.`
      : as === 'copy' ? `Not copied: the browser refused (${whyNot(err)}).` : `Not saved: ${whyNot(err)}.`, true);
  }
}

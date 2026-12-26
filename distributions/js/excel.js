/* ==========================================================================
   distributions.html: EXCEL FILES

   What opens a workbook and what writes one are loaded the first time either
   is asked for: JSZip, from cdnjs and checked against its hash, and the
   site's own writer.

     jszip()                 JSZip, for a workbook opened (datafile.js)
     cells(rows)             rows as the CSV files have them, made of text,
                             with the numbers among them as numbers
     saveWorkbook(app, ...)  sheets of rows saved as a workbook; what goes
                             wrong is told, with what to do instead

   A sheet is { name, head, rows, widths }: its names stand in bold and stay
   in sight when the rest scrolls. A text is a text there whatever it begins
   with: "=1+1" is no formula.
   ========================================================================== */

import { loadScript } from './dom.js';
import { download } from './format.js';

/* The JSZip the site's other pages pin (rb.html, facsimile.html). */
const JSZIP = {
  src: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  integrity: 'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG',
};
const WRITER = './resources/js/xlsxwrite.js?v=20261223';

/* A script asked for once while it is on its way, and again after it failed to come. */
const once = (load) => {
  let coming = null;
  return () => { coming = coming || load().catch((e) => { coming = null; throw e; }); return coming; };
};

/* How long it is waited for: a firewall that swallows a request says nothing for minutes. */
const PATIENCE = 20000;

/** JSZip, when it has come. */
export const jszip = once(async () => {
  let clock;
  const late = new Promise((_, reject) => { clock = setTimeout(reject, PATIENCE); });
  try { if (!window.JSZip) await Promise.race([loadScript(JSZIP.src, JSZIP.integrity), late]); } catch (e) { throw new Error('the script that reads and writes Excel files did not come; CSV needs none'); } finally { clearTimeout(clock); }
  return window.JSZip;
});

const writer = once(async () => {
  /* the writer takes JSZip from the page as it loads, so JSZip first */
  await jszip();
  if (!window.XlsxWriter) await loadScript(WRITER);
  return window.XlsxWriter;
});

/** Rows made of text with the numbers in them as numbers. */
export const cells = (rows) => rows.map((r) => r.map((v) => (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : v)));

/* A text as a cell takes it: no control characters, which make a workbook unreadable, and no more than Excel holds. */
const clean = (v) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').slice(0, 32767);

async function workbook(sheets) {
  const Writer = await writer();
  const x = new Writer('distributions.xlsx');
  const bold = x.addFormat({ bold: true });
  for (const { name, head, rows, widths = [] } of sheets) {
    head.forEach((h, j) => x.writeString(0, j, clean(h), bold, name));
    rows.forEach((r, i) => r.forEach((v, j) => {
      if (typeof v === 'number') { if (Number.isFinite(v)) x.writeNumber(i + 1, j, v, undefined, name); } else if (v !== '' && v !== null && v !== undefined) x.writeString(i + 1, j, clean(v), undefined, name);
    }));
    x.freezePanes(name, 1);
    head.forEach((h, j) => x.setColumn(j, j, widths[j] ?? Math.min(40, Math.max(12, String(h).length + 2)), undefined, {}, name));
  }
  return x.save();
}

/**
 * Sheets saved as a workbook.
 *
 * @param {Object} app
 * @param {string} name     the file's, with .xlsx
 * @param {Array<{name: string, head: string[], rows: Array<Array<string|number>>, widths?: number[]}>} sheets
 */
export async function saveWorkbook(app, name, sheets) {
  let told = false;
  const clock = setTimeout(() => { told = true; app.status(`${name} is being made…`); }, 1000);
  try {
    /* save() builds the file; handing it over is the page's to do */
    const file = await workbook(sheets);
    download(name, file);
    if (told) app.status(`${name} is saved.`);
  } catch (e) { app.status(`Excel could not be written: ${e.message}. Save as CSV instead.`, 'error'); } finally { clearTimeout(clock); }
}

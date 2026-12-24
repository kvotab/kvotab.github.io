/*
  What skb_qa_summary.html reads out of one .xlsx or .xlsm workbook, in a
  worker or, where there is none, on the page itself. What a sheet is, and what
  is kept of its rows, is skb-qa-sheet.js's; the rows come from xlsx-stream.mjs,
  only the columns wanted, as the XML is inflated. Most of an export's columns
  are read only for the rows whose source is a workbook.

  A .xls or .xlsb, or a workbook that reader refuses, comes back as
  { fallback: reason } for the page to read with SheetJS.
*/
import './skb-qa-sheet.js?v=20261224';
import { openZip, workbookParts, sharedStrings, readRows } from './xlsx-stream.mjs?v=20261224';

const { ARRAYS, isHeader, takeSheet } = globalThis.QcSheet;
const ZIPPED = /\.(xlsx|xlsm)$/i;

/*
  One workbook: `book` is { file, path, folder, name }. QC rows come back as
  records; exports as their counts and their traceable values.
*/
export async function readBook(book) {
  if (!ZIPPED.test(book.name)) return { fallback: 'not an Office Open XML workbook' };
  let zip, parts, sst;
  try {
    zip = await openZip(book.file);
    parts = await workbookParts(zip);
    sst = await sharedStrings(zip, parts.strings);
  } catch (e) {
    return { fallback: String(e.message || e) };
  }
  const sheets = [], records = [], exports = [];
  for (const sheet of parts.sheets) {
    let took = null;
    if (sheet.part && zip.parts.has(sheet.part)) {
      const wanted = (col) => took === null || took.wanted(col);
      await readRows(zip, sheet.part, sst, (number, cells, more) => {
        if (took) { took.row(number, cells, more); return true; }
        /* The header is the sheet's first row with something in it. */
        if (!isHeader(cells)) return true;
        took = takeSheet(book, sheet.name, cells, records, exports);
        if (!took.row) return false;
        wanted.last = took.wanted.last;
        return true;
      }, wanted);
      took?.done();
    }
    sheets.push(took ? took.info : { name: sheet.name, kind: 'empty' });
  }
  return { sheets, records, exports };
}

/* The typed arrays of a result, to hand over from a worker instead of copying. */
export function transferables(result) {
  const out = [];
  for (const e of result.exports || []) for (const s of e.sources) for (const k of ARRAYS) out.push(s[k].buffer);
  return out;
}

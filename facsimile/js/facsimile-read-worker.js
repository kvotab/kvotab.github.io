/* ==========================================================================
   FACSIMILE.HTML: A WORKBOOK READ OFF THE PAGE'S THREAD

   A run saved as an Excel file is tens of megabytes, a few seconds' reading
   the page would stand still for. In: { bytes, name }. Out: { tables } as
   FacsimileRuns.fromBook gives them, or { error }.
   ========================================================================== */
/* global XLSX, FacsimileRuns */
importScripts('../../vendors/js/xlsx-0.20.3.full.min.js?v=20261009', './facsimile-runs.js?v=20261222');

self.onmessage = (ev) => {
  try {
    self.postMessage({ tables: FacsimileRuns.fromBook(XLSX, new Uint8Array(ev.data.bytes), ev.data.name) });
  } catch (e) {
    self.postMessage({ error: e.message || String(e) });
  }
};

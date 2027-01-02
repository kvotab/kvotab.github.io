/* ==========================================================================
   RB CHART - chart data export to CSV

   The chart's "Download CSV" button: what is drawn, a row for each point of
   each series. The Excel export, which is a chart of its own, is in
   rb-chart-excel.js.

   Nothing here runs at load time: the file holds declarations only.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/**
 * Export current chart data to a CSV file.
 * Creates a downloadable file with columns: Series, X, Y.
 * Each trace in the chart becomes a series in the CSV; a heatmap is written
 * as its matrix instead.
 *
 * The values are in the file's units, whatever prefix the axes show them
 * with (changeAxisPrefix): a CSV says nothing of units, but for those in a
 * name (nameUnits), so it holds the numbers the file does, with the digits
 * they were written with (plainDigits).
 *
 * @returns {void}
 */
function downloadChartData() {
  if (!currentChartData) {
    notifyUser('There is no chart data to download yet.');
    return;
  }

  // A name in quotes, its own quotes doubled
  const quoted = (text) => `"${String(text).replace(/"/g, '""')}"`;
  let csv = '';
  const heatmaps = currentChartData.traces.filter(t => t.type === 'heatmap');
  if (heatmaps.length) {
    // A heatmap is its matrix, a line for each row, with the values the file
    // holds whatever scale the colours are on; a block for each file's.
    for (const t of heatmaps) {
      const m = t._matrix;
      // Each row and column by its place, or by its coordinate where the matrix is along some
      const place = (d, i) => {
        const places = m.along && m.along[d];
        const at = i * (m.thin ? m.thin[d] : 1);
        return !places ? at + 1 : places.values && !places.date ? places.values[at] : quoted(places.text(at));
      };
      const [rows = '', columns = ''] = m.names || [];
      const corner = rows || columns ? quoted(`${rows || 'row'} / ${columns || 'column'}`) : 'Row';
      csv += `${quoted(t.name)}\n${corner},${Array.from({ length: m.cols }, (_, j) => place(1, j)).join(',')}\n`;
      for (let i = 0; i < m.rows; i++) {
        csv += `${place(0, i)},${Array.from(m.values.slice(i * m.cols, (i + 1) * m.cols), m.digits || (v => v)).join(',')}\n`;
      }
    }
  } else {
    csv = 'Series,X,Y\n';
    for (const trace of currentChartData.traces) {
      const name = quoted(nameInUnits(trace, trace._exportName || trace.name, { x: 0, y: 0 }));
      const x = ('_fileX' in trace ? trace._fileX : trace.x) || [];
      // A histogram's points are its values, with no y of their own.
      const y = ('_fileY' in trace ? trace._fileY : trace.y) || [];
      const plain = trace._digits || (v => v);
      const plainX = trace._digitsX || (v => v);
      for (let i = 0; i < x.length; i++) {
        csv += `${name},${plainX(x[i])},${plain(y[i]) ?? ''}\n`;
      }
    }
  }
  
  saveFileAs(new Blob([csv], { type: 'text/csv' }), chartFileName('.csv'));
}

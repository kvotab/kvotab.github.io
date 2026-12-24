/* ==========================================================================
   CLIPBOARD & EXPORT
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why
/**
 * The chart as a picture, a data URL: a PNG at twice 1200 by 800, or an SVG
 * drawing of 800 by 600. On a light page the PNG is on white paper and the
 * SVG on none; the chart gets its own ground back however the drawing goes.
 *
 * @param {HTMLElement} gd - The chart
 * @param {string} format - 'png' or 'svg'
 * @returns {Promise<string>}
 */
async function chartPicture(gd, format) {
  const svg = format === 'svg';
  const light = !isDarkTheme();
  const paper = gd.layout.paper_bgcolor;
  const plot = gd.layout.plot_bgcolor;
  const ground = svg ? 'rgba(0,0,0,0)' : '#ffffff';
  try {
    if (light) await Plotly.relayout(gd, { paper_bgcolor: ground, plot_bgcolor: ground });
    return await Plotly.toImage(gd, svg ? { format: 'svg', width: 800, height: 600, scale: 1 }
      : { format: 'png', width: 1200, height: 800, scale: 2 });
  } finally {
    if (light) await Plotly.relayout(gd, { paper_bgcolor: paper, plot_bgcolor: plot });
  }
}

/**
 * Copy the current chart to clipboard as a PNG image (chartPicture).
 * Uses the Clipboard API with ClipboardItem for image data, and falls back
 * to a file download if clipboard access is denied or unavailable.
 *
 * @returns {Promise<void>}
 */
async function copyChartToClipboard() {
  if (!currentChartData) {
    notifyUser('There is no chart to copy yet.');
    return;
  }

  const plotDiv = document.getElementById('plotlyChart');

  try {
    // Check clipboard API availability
    if (!navigator.clipboard || !navigator.clipboard.write) {
      throw new Error('Clipboard API not supported');
    }

    // Try to request permission if needed
    try {
      const permissionStatus = await navigator.permissions.query({ name: 'clipboard-write' });
      if (permissionStatus.state === 'denied') {
        throw new Error('Clipboard permission denied');
      }
    } catch (permErr) {
      // Permission query not universally supported; attempt the write anyway
    }

    const blob = await fetch(await chartPicture(plotDiv, 'png')).then(r => r.blob());
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);

  } catch (err) {
    console.error('Clipboard copy failed:', err);

    // Fallback: download as PNG
    try {
      saveFileAs(await chartPicture(plotDiv, 'png'), `chart_${Date.now()}.png`);

      if (err.message && (err.message.includes('denied') || err.message.includes('permission'))) {
        notifyUser('Clipboard access was denied, so the chart was downloaded instead.');
      }
    } catch (downloadErr) {
      reportFailure('copyChartToClipboard', downloadErr,
        { userMessage: 'The chart could not be copied or downloaded' });
    }
  }
}

/**
 * Save the chart as a picture file (chartPicture).
 *
 * @param {string} format - 'png' or 'svg'
 * @param {string} [name] - The file's name without its ending
 * @returns {Promise<void>}
 */
async function saveChartPicture(format, name = `chart_${Date.now()}`) {
  const gd = document.getElementById('plotlyChart');
  if (!gd || !gd.data || !gd.layout) {
    notifyUser('There is no chart to save yet.');
    return;
  }
  try {
    saveFileAs(await chartPicture(gd, format), `${name}.${format === 'svg' ? 'svg' : 'png'}`);
  } catch (err) {
    reportFailure('saveChartPicture', err, { userMessage: 'The chart could not be saved as a picture' });
  }
}

/**
 * The chart's menu, at a right-click on it: the chart as a picture, copied
 * or saved, and its data as a file. The same are in the bar Plotly shows
 * over the chart's corner, which says nothing until the pointer is on it.
 */
(function installChartMenu() {
  const chart = document.getElementById('plotlyChart');
  if (!chart) return;
  chart.addEventListener('contextmenu', (event) => {
    // Nothing drawn: the browser's own menu
    if (!chart.data || !chart.data.length) return;
    // (text being typed in the chart, a title or a legend's name, keeps the browser's menu)
    if (event.target && event.target.isContentEditable) return;
    event.preventDefault();
    const items = [
      { text: 'Copy the chart', title: 'The chart as a picture, on the clipboard', action: () => { copyChartToClipboard(); } },
      { text: 'Save as PNG', title: 'The chart as a picture file', action: () => { saveChartPicture('png'); } },
      { text: 'Save as SVG', title: 'The chart as a drawing that can be scaled and edited', action: () => { saveChartPicture('svg'); } }
    ];
    if (currentChartData) {
      items.push(null);
      items.push({ text: 'Download the data as CSV', action: () => { downloadChartData(); } });
      items.push({ text: 'Download the data and the chart as Excel', action: () => { downloadChartDataAsExcel(); } });
    }
    const python = document.querySelector('.chart-controls [data-on-click="openPythonDialog"]');
    if (python && python.getClientRects().length) {
      items.push(null);
      items.push({ text: 'Python for this chart…', title: python.title, action: () => { openPythonDialog(); } });
    }
    if (_timeChartOnScreen()) {
      const at = chartValueAt(chart, event.clientY);
      items.push(null);
      items.push({ text: 'Reference line…', title: 'A line to compare with, a dose limit say, on every chart with an axis in its unit',
        action: () => { openReferenceLines(at); } });
    }
    openMenuAt({ label: 'The chart', head: 'The chart', items, x: event.clientX, y: event.clientY, back: null, over: chart.closest('.right-panel-content') });
  });
})();

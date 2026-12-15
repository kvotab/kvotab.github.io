/* ==========================================================================
   RTM.HTML, THE PAGE: WHAT IS SAVED

   A chart saved as a figure, as its numbers or as a page of its own; the run as
   CSV and as an HDF5 file, saved or opened in the Data Browser; and the save
   dialog itself.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, Plotly, esc, state, CHARTS, fileStem, setStatus,
    // rtm-ui-solver.js
    solverPayload,
    // rtm-ui-pq.js
    pq,
    // rtm-ui-charts.js
    PLOT_CONFIG, themeColors, timeTable,
  } = ui;

  /* ---------------------------------------------------------------------
     CSV
     --------------------------------------------------------------------- */
  async function downloadCsv() {
    if (!state.result) { setStatus('Run the model first: there is nothing to save yet.', 'error'); return; }
    const tab = await timeTable();
    saidSaved(await saveBlob(new Blob([csvOf(tab)], { type: 'text/csv' }), `${tab.name}.csv`));
  }

  /** A table as CSV: a header, then a row per point, a blank where there is no value. */
  function csvOf(tab) {
    const cell = (v) => {
      if (v === null || v === undefined) return '';
      const s = String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return [tab.head, ...tab.rows].map((row) => row.map(cell).join(',')).join('\n');
  }

  /**
   * Saves what a chart shows: its figure as SVG or PNG, at the size it is
   * drawn, or its numbers as CSV or as an Excel workbook -- the numbers on
   * one sheet, the model text the run was made with on another.
   */
  async function exportPane(pane, as) {
    const chart = CHARTS[pane] || {};
    // A diagram, a sweep, a fit and the uncertainty runs have their own runs: the rest are of the run.
    if (!state.result && chart.ofRun) {
      setStatus('Run the model first: there is nothing to save yet.', 'error');
      return;
    }
    const plot = $(chart.plot);
    if (as === 'txt') {
      const listed = chart.text ? chart.text() : null;
      if (!listed) { setStatus('List a water first: Show the water, as PHREEQC lists it.', 'error'); return; }
      saidSaved(await saveBlob(new Blob([listed.text], { type: 'text/plain' }), `${listed.name}.txt`));
      return;
    }
    if (as === 'html') { await saveChartPage(plot, pane); return; }
    if (as === 'svg' || as === 'png') {
      if (!plot || plot.hidden || !plot.data) { setStatus('Draw something first: the chart is empty.', 'error'); return; }
      const box = plot.getBoundingClientRect();
      // Made by Plotly as it would download it, and saved where asked.
      const url = await Plotly.toImage(plot, { format: as,
        width: Math.max(400, Math.round(box.width)), height: Math.max(300, Math.round(box.height)) });
      saidSaved(await saveBlob(await (await fetch(url)).blob(), `${fileStem()}_${pane}.${as}`));
      return;
    }
    // The time chart's every point, the others what they draw.
    const tab = chart.table ? await chart.table() : null;
    if (!tab) { setStatus('Draw something first: the chart is empty.', 'error'); return; }
    if (as === 'csv') { saidSaved(await saveBlob(new Blob([csvOf(tab)], { type: 'text/csv' }), `${tab.name}.csv`)); return; }
    if (typeof XlsxWriter === 'undefined' || typeof JSZip === 'undefined') {
      setStatus('The Excel writer did not load; save as CSV instead.', 'error');
      return;
    }
    const xlsx = new XlsxWriter(`${tab.name}.xlsx`);
    xlsx.writeData(tab.rows.map((row) => row.map((v) => (v === null ? '' : v))), 'run', { header: tab.head });
    for (const more of tab.extra || []) xlsx.writeData(more.rows.map((row) => row.map((v) => (v === null ? '' : v))), more.name, { header: more.head });
    const text = (state.ran && state.ran.text) || state.text;
    xlsx.writeData(text.split('\n').map((ln) => [ln]), 'model', { header: ['the model text the run was made with'] });
    saidSaved(await saveBlob(await xlsx.save(), `${tab.name}.xlsx`));
  }

  /*
    A chart as a page of its own (HTML): the figure as it is drawn, and as
    live -- zoom, pan, hover, a PNG of it -- with the pane's note above it
    and the model text the run was made with under it. plotly.js goes in the
    file: the very build this page runs, read again under the hash it is
    loaded with (fetch's integrity), so that it is that build or nothing,
    and the page opens anywhere without the internet. Where it cannot be
    read -- this page offline, say -- the page links to it as this one does
    and needs the internet to open, and the status line says so. What is the
    model's is escaped: the text as HTML, the figure as JSON with <, > and &
    written as \u escapes, so that no name or comment can end the script it
    is in.
  */
  // plotly.js as this page loads it, once read: { src, integrity, text }.
  let plotlyRead = null;

  /** plotly.js to put in a page: its text, or where this page loads it from when that cannot be read. */
  async function plotlyForPage() {
    if (plotlyRead) return plotlyRead;
    const el = document.querySelector('script[src*="plotly"]');
    if (!el) return null;
    const linked = { src: el.src, integrity: el.integrity || '', text: null };
    try {
      const res = await fetch(el.src, { integrity: el.integrity || undefined, credentials: 'omit' });
      const text = res.ok ? await res.text() : '';
      // Nothing in it may end the script it goes into.
      if (text && !/<\/script|<!--/i.test(text)) {
        plotlyRead = { ...linked, text };
        return plotlyRead;
      }
    } catch (e) { /* offline, or not the build the hash names: linked instead */ }
    return linked;
  }

  /** JSON to write into a script: typed arrays as arrays, and nothing that HTML reads as markup. */
  const scriptJson = (v) => JSON.stringify(v, (k, x) => (ArrayBuffer.isView(x) ? Array.from(x) : x))
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

  async function saveChartPage(plot, pane) {
    if (!plot || plot.hidden || !plot.data || !plot.data.length) { setStatus('Draw something first: the chart is empty.', 'error'); return; }
    const lib = await plotlyForPage();
    if (!lib) { setStatus('plotly.js is not on this page: there is nothing to draw a chart with.', 'error'); return; }
    let data;
    let layout;
    try {
      data = scriptJson(plot.data);
      // As wide as the window it is opened in, as high as it is drawn here.
      const { width, height, ...rest } = plot.layout || {};
      layout = scriptJson({ ...rest, autosize: true });
    } catch (e) {
      setStatus(`The chart could not be written as a page: ${e.message}`, 'error');
      return;
    }
    const c = themeColors();
    const tall = Math.max(320, Math.round(plot.getBoundingClientRect().height));
    const chart = CHARTS[pane] || {};
    const noteEl = $(chart.note);
    const note = noteEl ? noteEl.textContent.trim() : '';
    const name = `${fileStem()}_${pane}`;
    const title = `${fileStem()}: ${chart.name || pane}`;
    // A batch's chart is of PHREEQC's runs over a table, not of the model's run: under it, the input each row was run with.
    const batch = chart.ofBatch && pq.batchResult;
    const text = batch ? pq.batchResult.text : (state.ran && state.ran.text) || state.text;
    const version = (typeof Plotly !== 'undefined' && Plotly.version) || '';
    const config = scriptJson({ ...PLOT_CONFIG, toImageButtonOptions: { filename: name } });
    const day = new Date().toISOString().slice(0, 10);
    const library = lib.text ? `<script>\n${lib.text}\n</script>`
      : `<script src="${esc(lib.src)}"${lib.integrity ? ` integrity="${esc(lib.integrity)}" crossorigin="anonymous"` : ''}></script>`;
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
  html, body { margin: 0; background: ${esc(c.surface)}; color: ${esc(c.text)}; }
  body { font: 14px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 1400px; margin: 0 auto; padding: 16px; }
  h1 { font-size: 16px; font-weight: 600; margin: 0 0 4px; }
  p { margin: 0 0 10px; }
  .note { opacity: 0.8; }
  #chart { width: 100%; height: ${tall}px; }
  details { margin-top: 14px; }
  summary { cursor: pointer; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.4 ui-monospace, Menlo, Consolas, monospace; }
  .made { margin-top: 12px; font-size: 12px; opacity: 0.7; }
</style>
</head>
<body>
<main>
<h1>${esc(title)}</h1>
${note ? `<p class="note">${esc(note)}</p>\n` : ''}<div id="chart"></div>
<details><summary>${batch ? 'The PHREEQC input each row was run with' : 'The model text the run was made with'}</summary><pre>${esc(text)}</pre></details>
<p class="made">Saved from rtm.html, kvotab.github.io/rtm.html, on ${day}. Drawn by plotly.js ${esc(version)} (MIT licence)${
  lib.text ? ', which is in this file' : `, which this page loads from ${esc(new URL(lib.src).host)}`}.</p>
</main>
${library}
<script>
Plotly.newPlot('chart', ${data}, ${layout}, ${config});
</script>
</body>
</html>
`;
    const saved = await saveBlob(new Blob([html], { type: 'text/html' }), `${name}.html`);
    if (!saved) return;
    if (lib.text) setStatus(`Saved ${saved.name}: the chart as a page of its own, plotly.js in it, to open in any browser.`, 'ok');
    else {
      setStatus(`Saved ${saved.name}, linking plotly.js from ${new URL(lib.src).host}: it could not be read to go into the file, `
        + 'so the page needs the internet to open.', 'warn');
    }
  }

  /*
    SAVING ASKS WHERE. Save… and every export open the operating system's
    save dialog, the name the file would have had offered, as Kompartment's
    Save… does: a file dropped into the downloads folder under a fixed name
    -- model.rtm, then model (1).rtm -- had to be found and renamed. A page
    may open the dialog only out of a click, which Chrome lets count for five
    seconds; a file slower to make -- a workbook of a long run, an HDF5 file
    of 60 MB -- would be refused it, so where the click is spent the window
    Ready to save says the file is ready, and its Save… is a click of its
    own. Where the browser has no such dialog (Safari, Firefox), or will not
    open it, the file is downloaded as before.
  */
  const SAVE_TYPES = {
    rtm: { description: 'Model text', type: 'text/plain', ext: '.rtm' },
    csv: { description: 'CSV', type: 'text/csv', ext: '.csv' },
    txt: { description: 'Text', type: 'text/plain', ext: '.txt' },
    xlsx: { description: 'Excel workbook', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: '.xlsx' },
    html: { description: 'Web page', type: 'text/html', ext: '.html' },
    h5: { description: 'HDF5', type: 'application/x-hdf5', ext: '.h5' },
    svg: { description: 'SVG picture', type: 'image/svg+xml', ext: '.svg' },
    png: { description: 'PNG picture', type: 'image/png', ext: '.png' },
    mat: { description: 'MATLAB data', type: 'application/x-matlab-data', ext: '.mat' },
  };
  // The window Ready to save, while it is open: what the dialog is to be asked, and the promise it answers.
  state.saveReady = null;

  /** The save dialog, as window.showSaveFilePicker opens it -- out of the click, or, where the click is spent, out of the window's own. */
  function savePicker(options) {
    if (!navigator.userActivation || navigator.userActivation.isActive !== false) return window.showSaveFilePicker(options);
    return new Promise((resolve, reject) => {
      state.saveReady = { options, resolve, reject, asked: false };
      $('rtmSaveReadyName').textContent = options.suggestedName;
      $('rtmSaveReady').showModal();
      $('rtmSaveReadyGo').focus();
    });
  }

  /**
   * A file, asking where it should go, the name offered; downloaded as before
   * where the browser cannot ask. { name, asked } of what was saved, or null:
   * a cancel, which is an answer and is not remarked on, or a write that
   * failed, which is said.
   */
  async function saveBlob(blob, name) {
    const t = SAVE_TYPES[((/\.([A-Za-z0-9]+)$/.exec(name) || [])[1] || '').toLowerCase()];
    if (typeof window.showSaveFilePicker === 'function') {
      let handle = null;
      try {
        handle = await savePicker({ suggestedName: name,
          ...(t ? { types: [{ description: t.description, accept: { [t.type]: [t.ext] } }] } : {}) });
      } catch (e) {
        // A cancel is an answer. Refused rather than cancelled -- a frame of another site may not open it -- the
        // point of pressing Save is a file, so it is downloaded.
        if (e && e.name === 'AbortError') return null;
      }
      if (handle) {
        try {
          const to = await handle.createWritable();
          await to.write(blob);
          await to.close();
          return { name: handle.name, asked: true };
        } catch (e) {
          setStatus(`${name} could not be written: ${e.message}. The folder may be read-only: try again, and pick another place.`,
            'error');
          return null;
        }
      }
    }
    downloadBlob(blob, name);
    return { name, asked: false };
  }

  /** The status line after an export saved where it was asked: where it went. Downloaded, the browser says so. */
  const saidSaved = (saved) => { if (saved && saved.asked) setStatus(`Saved as ${saved.name}.`, 'ok'); };

  function downloadBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ---------------------------------------------------------------------
     The run as an HDF5 file

     The same two things facsimile.html offers: the file handed straight to
     the Data Browser in another tab, and the same file as a download. The
     tree itself is rtm-hdf5.js.
     --------------------------------------------------------------------- */

  /** The run as HDF5 bytes, described by the model that produced it. */
  function buildHdf5() {
    const ran = state.ran || { solver: solverPayload(), text: state.text };
    const picked = $('rtmExample') && $('rtmExample').value;
    const example = picked ? ui.EXAMPLES.find((x) => x.id === picked) : null;
    return RtmHDF5.resultFile(state.result, {
      solver: ran.solver, text: ran.text, cell: state.cell, layer: state.layer,
      title: example ? example.label : 'Reactive transport',
    });
  }

  /**
   * Opens the Data Browser and hands it this run, without a file ever reaching
   * the disk (rb-handoff-send.js). The tab is opened first, in the click, and
   * the file built after: a pop-up is only allowed out of a user gesture.
   */
  async function viewInHdf5Browser() {
    if (!state.result) { setStatus('Run the model first: there is nothing to send yet.', 'error'); return; }
    const tab = RbHandoff.open();
    if (!tab) {
      setStatus('The browser blocked the new tab. Allow pop-ups for this page, or use '
        + '“HDF5” beside it and open the file in the Data Browser yourself.', 'error');
      return;
    }
    const name = `${fileStem()}.h5`;
    try {
      setStatus(`Writing ${name}…`);
      await new Promise((r) => setTimeout(r, 0));     // let that reach the screen
      const bytes = buildHdf5();
      setStatus(`Sending ${name} (${(bytes.length / 1048576).toFixed(1)} MB) to the Data Browser…`);
      await tab.send(name, bytes);
      setStatus(`${name} is open in the Data Browser.`, 'ok');
    } catch (e) {
      setStatus(`The handoff failed: ${e.message}. “HDF5” beside it writes the same file.`, 'error');
    } finally {
      tab.cancel();
    }
  }

  /** The same file, saved where asked. */
  async function downloadHdf5() {
    if (!state.result) { setStatus('Run the model first: there is nothing to save yet.', 'error'); return; }
    const name = `${fileStem()}.h5`;
    let bytes;
    try {
      bytes = buildHdf5();
    } catch (e) {
      setStatus(`The HDF5 file could not be written: ${e.message}`, 'error');
      return;
    }
    const saved = await saveBlob(new Blob([bytes], { type: 'application/x-hdf5' }), name);
    if (saved) setStatus(`${saved.name} written (${(bytes.length / 1048576).toFixed(1)} MB).`, 'ok');
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'rtm:downloadCsv': () => downloadCsv(),
    'rtm:export': (ev, el) => { exportPane(el.dataset.pane, el.dataset.as); },
    'rtm:toHdf5': () => { viewInHdf5Browser(); },
    'rtm:downloadHdf5': () => downloadHdf5(),
    // Ready to save: its Save… a click of its own for the dialog to open out of; Cancel, or Escape, an answer.
    'rtm:saveReadyGo': () => {
      const r = state.saveReady;
      if (!r) return;
      r.asked = true;
      $('rtmSaveReady').close();
      window.showSaveFilePicker(r.options).then(r.resolve, r.reject);
    },
    'rtm:saveReadyCancel': () => $('rtmSaveReady').close(),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    csvOf, plotlyForPage, scriptJson, saveBlob, saidSaved,
  });
}(RtmUI));

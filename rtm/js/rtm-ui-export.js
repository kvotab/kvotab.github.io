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
    $, Plotly, esc, state, CHARTS, picked, fileStem, fileName, setStatus,
    // rtm-ui-libs.js
    newWorkbook, libText,
    // rtm-ui-solver.js
    solverPayload,
    // rtm-ui-pq.js
    pq,
    // rtm-ui-charts.js
    PAGE_CONFIG, themeColors, endedOf, timeTable,
  } = ui;

  /** What the name of every file of a run ends in, where the run did not reach its end: mywater_time_part.csv. */
  const partOf = (ended) => (ended ? 'part' : '');
  /** What a file of a chart is called, but for what it ends in, whatever it is saved as (CHARTS' `file`). */
  function chartFile(pane) {
    const chart = CHARTS[pane];
    return fileName(chart.file(), chart.of ? chart.of() : undefined, partOf(endedOf(chart)));
  }
  /** What a file of the whole run is called. */
  const runFile = () => `${fileName([], undefined, partOf(state.result.ended))}.h5`;

  /* ---------------------------------------------------------------------
     CSV
     --------------------------------------------------------------------- */
  async function downloadCsv() {
    if (!state.result) { setStatus('Run the model first: there is nothing to save yet.', 'error'); return; }
    const tab = await timeTable();
    if (tab) saidSaved(await saveBlob(new Blob([csvOf(abreast(tab))], { type: 'text/csv' }), `${chartFile('time')}.csv`));
  }

  /** The kept run's part of a table (timeTable), each of its columns saying whose it is: where that run has times of its own. */
  const kepts = ({ label, head, rows }) => ({ head: head.map((h) => `${h}, ${label}`), rows });
  /** A table with that part to the right of it, for a file that is one table; blank where the shorter of the two is over. */
  function abreast({ head, rows, beside }) {
    if (!beside) return { head, rows };
    const two = [{ head, rows }, kepts(beside)];
    return { head: two.flatMap((one) => one.head),
      rows: Array.from({ length: Math.max(...two.map((one) => one.rows.length)) }, (_, i) => two.flatMap((one) => one.rows[i] || one.head.map(() => null))) };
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
   * Saves what a chart shows: as a picture, SVG or PNG, or copied as one
   * (savePicture, rtm-ui-figure.js), or its numbers as CSV or as an Excel
   * workbook -- the numbers on one sheet, the model text they were made from
   * on another, and how they were made on a third (madeFrom,
   * rtm-ui-account.js).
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
      saidSaved(await saveBlob(new Blob([listed], { type: 'text/plain' }), `${chartFile(pane)}.txt`));
      return;
    }
    if (as === 'html') { await saveChartPage(plot, pane); return; }
    if (as === 'svg' || as === 'png' || as === 'copy') { await ui.savePicture(pane, as); return; }
    // The time chart's every point, the others what they draw; false where why there is none is said already.
    const tab = chart.table ? await chart.table() : null;
    if (tab === false) return;
    if (!tab) { setStatus('Draw something first: the chart is empty.', 'error'); return; }
    const name = chartFile(pane);
    if (as === 'csv') { saidSaved(await saveBlob(new Blob([csvOf(abreast(tab))], { type: 'text/csv' }), `${name}.csv`)); return; }
    const xlsx = await newWorkbook(`${name}.xlsx`);
    if (!xlsx) return;
    xlsx.writeData(tab.rows.map((row) => row.map((v) => (v === null ? '' : v))), 'run', { header: tab.head });
    for (const more of [...(tab.beside ? [{ name: 'kept run', ...kepts(tab.beside) }] : []), ...(tab.extra || [])]) xlsx.writeData(more.rows.map((row) => row.map((v) => (v === null ? '' : v))), more.name, { header: more.head });
    const from = ui.madeFrom(chart);
    xlsx.writeData(from.text.split('\n').map((ln) => [ln]), 'model', { header: [from.textIs] });
    if (from.rows.length) xlsx.writeData(from.rows, from.about, { header: ['what', 'value'] });
    saidSaved(await saveBlob(await xlsx.save(), `${name}.xlsx`));
  }

  /*
    A CHART AS A SMALL PICTURE, for a card in the gallery (rtm-ui-gallery.js)
    and, by rtm/scripts/gen-example-pictures.py, for each example's: what is
    drawn, without its numbers, titles, legend and colour scales, which could
    not be read at that size, on nothing, so that it lies on a light page and
    a dark one alike -- the frame and the lines drawn in the page's own ink
    in a grey that both can show. The names written in the fields of a
    diagram stay, where there are few enough to read. A data: address, or
    null where nothing is drawn.
  */
  const SMALL_W = 320;
  const SMALL_H = 200;
  const SMALL_INK = '#8b8f98';
  /** A line's colour that a dark page can show as well: one near black, half way to the grey. */
  function smallColor(v) {
    const h = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(v) || /^rgb\((\d+), ?(\d+), ?(\d+)\)$/.exec(v);
    if (!h) return v;
    const rgb = h.slice(1).map((x) => parseInt(x, v[0] === '#' ? 16 : 10));
    const lum = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    if (lum >= 60) return v;
    const ink = [1, 3, 5].map((k) => parseInt(SMALL_INK.slice(k, k + 2), 16));
    return `rgb(${rgb.map((x, i) => Math.round((x + ink[i]) / 2)).join(', ')})`;
  }
  /** The names that can be read where they are written in a figure this small: whole in it, and clear of one another. */
  function smallNames(named, full) {
    const boxes = named.map((a) => {
      const xa = full[a.xref === 'x' || !a.xref ? 'xaxis' : a.xref.replace(/^x/, 'xaxis')];
      const ya = full[a.yref === 'y' || !a.yref ? 'yaxis' : a.yref.replace(/^y/, 'yaxis')];
      if (!xa || !ya || !xa.range || !ya.range) return null;
      const along = (ax, v) => (v - ax.range[0]) / (ax.range[1] - ax.range[0]);
      const w = 7.5 * String(a.text).replace(/<[^>]*>/g, '').length + 6;
      const cx = 6 + along(xa, a.x) * (SMALL_W - 12);
      const cy = 6 + (1 - along(ya, a.y)) * (SMALL_H - 12);
      const x0 = a.xanchor === 'left' ? cx : a.xanchor === 'right' ? cx - w : cx - w / 2;
      const y0 = a.yanchor === 'top' ? cy : a.yanchor === 'bottom' ? cy - 20 : cy - 10;
      return [x0, y0, x0 + w, y0 + 20];
    });
    const clear = (a, b) => a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];
    return named.filter((a, i) => {
      const b = boxes[i];
      return b && b[0] >= 2 && b[1] >= 2 && b[2] <= SMALL_W - 2 && b[3] <= SMALL_H - 2
        && boxes.every((o, k) => k === i || !o || clear(b, o));
    });
  }
  async function smallPicture(plot) {
    if (!Plotly.there || !plot || plot.hidden || !plot.data || !plot.data.length) return null;
    const plain = (v) => JSON.parse(JSON.stringify(v, (k, x) => (ArrayBuffer.isView(x) ? Array.from(x) : x)));
    const data = plain(plot.data);
    const { width, height, title, updatemenus, sliders, ...layout } = plain(plot.layout || {});
    // The whole of it, where a part is looked at.
    for (const [a, range] of Plotly.parts(plot)) Object.assign(layout[a], { range: range || undefined, autorange: !range });
    const c = themeColors();
    const own = [c.text, c.grid].map((v) => v.toLowerCase());
    const ink = (o, key) => { if (o && typeof o[key] === 'string' && own.includes(o[key].toLowerCase())) o[key] = SMALL_INK; };
    for (const t of data) {
      t.showlegend = false;
      if ('showscale' in t || t.type === 'heatmap' || t.type === 'contour' || t.type === 'surface') t.showscale = false;
      delete t.colorbar;
      if (t.contours) t.contours.showlabels = false;
      if (t.marker) {
        t.marker.showscale = false;
        delete t.marker.colorbar;
        ink(t.marker, 'color');
        ink(t.marker.line, 'color');
        if (typeof t.marker.size === 'number') t.marker.size = Math.max(5, t.marker.size);
      }
      if (t.line) {
        ink(t.line, 'color');
        if (typeof t.line.color === 'string') t.line.color = smallColor(t.line.color);
        if (t.type !== 'contour' || (t.line.width || 0) > 1) t.line.width = Math.max(2, (t.line.width || 2) * 1.2);
      }
      for (const e of [t.error_x, t.error_y]) ink(e, 'color');
      // A mark's own words: the names of a diagram's lines, written where they are drawn.
      if (/text/.test(t.mode || '')) t.mode = t.mode.replace(/\+?text/, '') || 'none';
    }
    for (const key of Object.keys(layout)) {
      if (!/^[xy]axis\d*$/.test(key)) continue;
      Object.assign(layout[key], { title: { text: '' }, showticklabels: false, ticks: '', showgrid: false, zeroline: false,
        automargin: false, linecolor: SMALL_INK, linewidth: 1, showline: layout[key].showline !== false && layout[key].visible !== false,
        minor: { ticks: '', showgrid: false } });
    }
    for (const s of layout.shapes || []) ink(s.line, 'color');
    const named = (layout.annotations || []).filter((a) => a.text && !a.showarrow && (a.xref || 'x') !== 'paper');
    // eslint-disable-next-line no-underscore-dangle
    layout.annotations = plot.id === CHARTS.diagram.plot && plot._fullLayout ? smallNames(named, plot._fullLayout)
      .map((a) => ({ ...a, font: { ...(a.font || {}), size: 13, color: a.bgcolor ? (a.font || {}).color : SMALL_INK } })) : [];
    if (layout.scene) {
      for (const k of ['xaxis', 'yaxis', 'zaxis']) {
        layout.scene[k] = { ...(layout.scene[k] || {}), title: { text: '' }, showticklabels: false };
      }
    }
    Object.assign(layout, { showlegend: false, margin: { l: 6, r: 6, t: 6, b: 6 }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)' });
    return Plotly.toImage({ data, layout }, { format: 'webp', width: SMALL_W, height: SMALL_H, scale: 1.5 });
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
  // plotly.js once read (libText).
  let plotlyRead = null;

  /** plotly.js to put in a page: its text, or where its makers have it when that cannot be read. */
  async function plotlyForPage() {
    if (plotlyRead) return plotlyRead;
    const lib = await libText('plotly');
    if (lib && lib.text) plotlyRead = lib;
    return lib;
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
    const name = chartFile(pane);
    const title = `${chart.of ? chart.of() : fileStem()}: ${chart.name || pane}`;
    // A batch's chart is of PHREEQC's runs over a table, not of the model's run: under it, the input each row was run with.
    const batch = chart.ofBatch && pq.batchResult;
    const from = batch ? { text: batch.text, textIs: 'the PHREEQC input each row was run with', about: '', rows: [] } : ui.madeFrom(chart);
    const Said = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    const version = Plotly.version;
    const config = scriptJson({ ...PAGE_CONFIG, toImageButtonOptions: { filename: name } });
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
  table { border-collapse: collapse; margin-top: 8px; font-size: 13px; }
  th, td { padding: 4px 12px 4px 0; text-align: left; vertical-align: baseline; overflow-wrap: anywhere; }
  th { font-weight: 600; white-space: nowrap; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.4 ui-monospace, Menlo, Consolas, monospace; }
  .made { margin-top: 12px; font-size: 12px; opacity: 0.7; }
</style>
</head>
<body>
<main>
<h1>${esc(title)}</h1>
${note ? `<p class="note">${esc(note)}</p>\n` : ''}<div id="chart"></div>
<details><summary>${esc(Said(from.textIs))}</summary><pre>${esc(from.text)}</pre></details>
${from.rows.length ? `<details><summary>${esc(Said(from.about))}</summary><table>${from.rows.map(([what, v]) => `<tr><th scope="row">${esc(what)}</th><td>${esc(v)}</td></tr>`).join('')}</table></details>
` : ''}<p class="made">Saved from Reactive Transport, https://kvotab.se/rtm.html, on ${day}. Drawn by plotly.js ${esc(version)} (MIT licence)${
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
    rtmwork: { description: 'Work in Reactive Transport', type: RtmWork.TYPE, ext: RtmWork.EXT },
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
    const from = picked();
    return RtmHDF5.resultFile(state.result, {
      solver: ran.solver, text: ran.text, cell: state.cell, layer: state.layer,
      title: from ? from.name : 'Reactive transport',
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
    const name = runFile();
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
    const name = runFile();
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
    chartFile, partOf, csvOf, smallPicture, plotlyForPage, scriptJson, saveBlob, saidSaved,
  });
}(RtmUI));

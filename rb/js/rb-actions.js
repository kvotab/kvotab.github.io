/* ==========================================================================
   DATA BROWSER ACTIONS

   The names the page's controls declare in their data-on-* attributes, and
   the functions they reach. The dispatch mechanism itself is shared with the
   rest of the site; see kvot-actions.js.

   Each entry is a thunk rather than a direct reference: the target functions
   live in rb-chart.js, rb-init.js and rb-tree.js, which load after this file.
   Resolving them when the action fires removes any load-order dependency.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why
registerActions({
  /* ── Loading files ────────────────────────────────────────────────────── */
  openFilePicker:         () => chooseFiles(),
  openUrlDialog:          () => openUrlDialog(),
  closeUrlDialog:         () => closeUrlDialog(),
  loadFromUrl:            () => loadFromUrl(),
  // These three must call straight through, within the click: Google's
  // sign-in window may open from it (rb-drive.js).
  openGoogleDrive:        () => openGoogleDrive(),
  closeDriveDialog:       () => closeDriveDialog(),
  chooseDriveFiles:       () => chooseDriveFiles(),
  openSampleDataDialog:   () => openSampleDataDialog(),
  closeSampleDataDialog:  () => closeSampleDataDialog(),
  loadSelectedSampleData: () => loadSelectedSampleData(),
  openVscodeDialog:       () => openVscodeDialog(),
  closeVscodeDialog:      () => closeVscodeDialog(),
  openExample:            () => openExample(),
  openChartExport:        (event, el) => openChartExport(el),
  openPythonDialog:       () => openPythonDialog(),
  closePythonDialog:      () => closePythonDialog(),
  copyPythonCode:         () => copyPythonCode(),
  downloadPythonCode:     () => downloadPythonCode(),
  cancelTreeRefresh:      () => cancelTreeRefresh(),
  // What differs between two files (rb-compare.js).
  toggleComparison:       () => toggleComparison(),
  // Back to the selection before, and forward again (rb-selection.js).
  stepSelection:          (event, el) => stepSelection(Number(el.dataset.by)),
  // The page without the site's header and footer (rb-tabs.js).
  toggleFullWindow:       () => toggleFullWindow(),
  // The help, beside the page (rb-help.js).
  toggleHelp:             () => toggleHelp(),
  openHelpAt:             (event, el) => openHelpAt(el.dataset.topic, el),
  openMessages:           () => openMessages(),
  // The page as an app (rb-offline.js).
  installApp:             () => installApp(),

  /* ── Chart series and overlays ────────────────────────────────────────── */
  toggleDynamicLegend:     () => toggleDynamicLegend(),
  toggleOverlayGroups:     () => toggleOverlayGroups(),
  toggleShowTotal:         () => toggleShowTotal(),
  toggleShowRatio:         () => toggleShowRatio(),
  toggleShowMax:           () => toggleShowMax(),
  toggleShowCI:            () => toggleShowCI(),
  toggleShowSDOM:          () => toggleShowSDOM(),
  toggleShowIteration:     () => toggleShowIteration(),
  toggleBackgroundOverlay: () => toggleBackgroundOverlay(),
  toggleLinesTable:        () => toggleLinesTable(),

  /* ── Axes and presets ────────────────────────────────────────────────── */
  changeAxisPrefix:    (event, el) => changeAxisPrefix(el.dataset.axis),
  toggleAxesLock:      () => toggleAxesLock(),
  applySelectedPreset: () => applySelectedPreset(),
  saveCurrentAsPreset: () => saveCurrentAsPreset(),
  togglePresetManager: () => togglePresetManager(),
  closePresetManager:  () => closePresetManager(),
  importPresets:       () => importPresets(),
  exportPresets:       () => exportPresets(),

  /* ── Data preview histogram ──────────────────────────────────────────── */
  redrawHistogram: () => redrawHistogram(),
  choosePreviewAgainst: () => choosePreviewAgainst(),
  setHistogramMode: (event, el) => setHistogramMode(el.dataset.mode),
});

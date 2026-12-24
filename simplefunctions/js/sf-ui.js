/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: THE PAGE STARTED

   Every part of the page is in a file of its own, loaded before this one
   (SimpleFunctions.html lists them). Here what was kept is read back, the
   parts are started, and the page is given its groundwater: that of a case
   in the address, the table that was open in this browser tab, the built-in
   example that was chosen, or, on a first visit, one to begin with. Where
   there is a table there is a run, so that no tab stands empty.
   ========================================================================== */
/* global KvotInfo, SFCase */
(function (ui) {
  'use strict';

  const { $, state, status } = ui;

  const known = ui.loadState();
  KvotInfo.setup({ topics: ui.topics, onMore: ({ id }) => ui.helpAt(id) });
  ui.starts.forEach((f) => f());
  // Last: it wires the menus, which the tabs have made by now.
  ui.startPanel();
  $('sfBuild').textContent = `Build ${ui.BUILD}. The calculation runs in your browser; nothing is sent anywhere.`;

  document.documentElement.addEventListener('kvot-theme-change', ui.draw);
  let wait = 0;
  window.addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(ui.resizeCharts, 80); });
  // What was changed last may not have been written yet.
  window.addEventListener('pagehide', ui.saveNow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') ui.saveNow(); });

  /** The example that was chosen, those of its waters drawn from that were, the one that was looked at still the one looked at. */
  function exampleAgain() {
    const { row, edits } = state.water;
    const { fixedWater } = state.run;
    ui.loadExample(state.example, true);
    ui.drawOnlyFrom(ui.readUse(state.use));
    const n = ui.waters().length;
    if (row <= n) state.water = { row, edits, realisation: 0 };
    state.run.fixedWater = fixedWater < n ? fixedWater : 0;
    ui.writePanel();
    ui.writeTableCard();
  }

  /** The place of the Help an address names, shown. */
  const helpAsked = () => /^#help-/.test(location.hash) && ui.helpAt(location.hash.slice(1));

  async function start() {
    if (SFCase.isLink(location.hash)) {
      ui.showTab(state.tab);
      if (await ui.openLink()) return;
      // A link that cannot be read is said so, and the page is as it was left.
      const said = $('sfStatus').textContent;
      await begin();
      status(said, 'error');
      return;
    }
    begin();
    helpAsked();
  }

  /** The groundwater there is to begin with, and its run, which is what is given back. */
  function begin() {
    const back = ui.restoreTable();
    if (!back) {
      if (state.example && ui.examples[state.example]) exampleAgain();
      else if (!known) ui.loadExample('tr1061range', true);
      else { state.example = ''; ui.writePanel(); ui.writeTableCard(); }
    }
    let ran = null;
    if (state.table && !ui.hindrance()) ran = ui.run();
    else if (state.table) status(ui.hindrance(), 'warn');
    else status(state.own ? `“${state.own}” was open last. A table of your own is kept only until its browser tab is closed: open it again, or choose a built-in example.` : 'Open a groundwater table, or choose a built-in example.');
    ui.showTab(state.tab);
    return ran;
  }

  window.addEventListener('hashchange', () => { if (SFCase.isLink(location.hash)) ui.openLink(); else helpAsked(); });

  ui.writePanel();
  ui.writeViews();
  ui.writeTableCard();
  start();

  /** For the tests. */
  window.SFPage = Object.freeze({ getState: () => state, run: ui.run, loadExample: ui.loadExample, showTab: ui.showTab, topicTitles: ui.topicTitles });
}(window.SFUI));

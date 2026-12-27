/* ==========================================================================
   ENSDF.HTML, THE PAGE: BEFORE A NUCLIDE IS CHOSEN

   What the Nuclide tab has while no nuclide is chosen: what the chart is
   of, some nuclides to begin with, and what the page can answer, each by an
   example that a press opens. Whatever the database on show lacks is left
   out. The map of the page's files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    esc, state, nameHtml,
    // ensdf-ui-save.js
    releaseName,
  } = ui;

  const C = KVOT_ENSDF_CORE;

  /* Well known, and different from each other: a fission product, two sources, an isomer and two that begin long chains. */
  const PICKS = ['137Cs', '60Co', '99mTc', '226Ra', '238U'];

  /* What may be asked, by what a press does. `of`: the nuclides the example needs. */
  const TASKS = [
    { ask: 'How does a nuclide decay, level by level?', of: ['60Co'], does: 'nz:goName', data: { name: '60Co', view: 'scheme' }, see: 'the decay scheme of 60Co' },
    { ask: 'What does it turn into, and what does that turn into?', of: ['238U'], does: 'nz:goName', data: { name: '238U', view: 'chain' }, see: 'the decay chain of 238U' },
    { ask: 'How much of a daughter is there after a day?', of: ['99Mo', '99mTc'], does: 'nz:goName', data: { name: '99Mo', tab: 'inventory' }, see: '99mTc growing in from 99Mo' },
    { ask: 'Which nuclide gives off this γ ray?', of: ['137Cs'], does: 'nz:linesExample', data: { text: '661.7', kind: 'g' }, see: 'a line at 661.7 keV' },
    { ask: 'Which nuclides are behind a whole spectrum?', of: ['60Co', '137Cs', '241Am'], does: 'nz:peaksExample', data: { text: '59.5 88.0 122.1 136.5 165.9 391.7 514.0 661.7 898.0 1173.2 1332.5 1836.1', life: '1d' }, see: 'the twelve peaks of a calibration source' },
    { ask: 'Where is a shell of neutrons full?', of: ['120Sn', '132Sn', '134Sn'], does: 'nz:goName', data: { name: '120Sn', tab: 'trends', quantity: 's2n' }, see: 'S(2n) along the isotopes of tin' },
  ];

  /* A nuclide's name in a text, set as it is everywhere: 60Co, 99mTc. */
  const setNames = (text) => esc(text).replace(/\b(\d+m?)([A-Z][a-z]?)\b/g, '<sup>$1</sup>$2');
  const has = (name) => C.findState(state.idx, name);
  const pick = (name, html) => `<button type="button" class="nz-pick" data-on-click="nz:goName" data-name="${esc(name)}">${html}</button>`;

  /* The nuclides to begin with: those above, or in a database of a few files the ones it has most data sets of. */
  function picksHtml() {
    let list = PICKS.filter(has).map((name) => [name, setNames(name)]);
    if (list.length < 3) {
      list = state.idx.shown.slice().sort((p, q) => (q.nd || 0) - (p.nd || 0) || p.a - q.a).slice(0, 5)
        .map((n) => [C.name(n.z, n.a, 0, n).key, nameHtml(n.z, n.a, 0, n)]);
    }
    return list.map(([name, html]) => pick(name, html)).join(' ');
  }

  function tasksHtml() {
    const items = TASKS.filter((t) => t.of.every(has)).map((t) => {
      const data = Object.entries(t.data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
      return `<li><span class="nz-task-ask">${esc(t.ask)}</span> <button type="button" class="nz-link" data-on-click="${t.does}"${data}>See ${setNames(t.see)}</button></li>`;
    });
    return items.length ? `<h3>What do you want to know?</h3><ul class="nz-tasks">${items.join('')}</ul>` : '';
  }

  /** The Nuclide tab before a nuclide is chosen, as markup. */
  function startHtml() {
    if (!state.idx || !state.source) return '<div class="nz-welcome"><h2>Chart of nuclides</h2><p>Every nuclide in ENSDF, the Evaluated Nuclear Structure Data File: how long it lives, how it decays and to what, its levels and its radiation.</p></div>';
    const r = state.source.summary.release;
    const n = r.nuclides.toLocaleString('en');
    return `<div class="nz-welcome"><h2>Chart of nuclides</h2>
      <p>${esc(releaseName())} has ${r.nuclides === 1 ? 'one nuclide' : `${n} nuclides`}: how long ${r.nuclides === 1 ? 'it lives, how it decays and to what, its' : 'each lives, how it decays and to what, its'} levels and its radiation.</p>
      <p>Choose one on the chart, type its name in the search field, or begin with one of these:</p>
      <p class="nz-picks">${picksHtml()}</p>
      ${tasksHtml()}
      <p class="nz-dim">Drag the chart to move it; the wheel, or two fingers, zooms it. <button type="button" class="nz-link" data-on-click="nz:helpGo" data-topic="help-start">Getting started</button>, in the Help, has the rest.</p></div>`;
  }

  // What the files after this one use of it.
  Object.assign(ui, {
    startHtml,
  });
}(EnsdfUI));

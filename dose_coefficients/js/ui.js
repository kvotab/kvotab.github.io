/*
  dose_coefficients.html: the start of the page's script.

  The script is this file and the ui-*.js modules beside it, in layers
  (ui-base.js lists them); the calculations run in workers (worker.js).
  Here: the tabs, the tooltips, the width of the settings column, the full
  window, what each control of the page does, and the start, which takes up
  what the last visit kept, or a link's choices.
*/
import { $, h, radio, state, part, tell, drawTab, drawOpen, load, save, status, supText } from './ui-base.js';
import { stopRank, RANK } from './ui-pool.js';
import { loadDecayReleases, decayLabel, decayValid, ensureDecay, closeGet, archiveChosen } from './ui-decay.js';
import { showSuggest, setupSuggest } from './ui-suggest.js';
import {
  routeSettings, currentCatalog, loadCatalog, populateDecay, findEntry, nuclideChanged, populateForms, formChanged, describeSoon, run,
  chooseDecay, chooseSystem, openEnsdf, forgetDecay, setupEnsdfDrop, readHash, applyChoices,
} from './ui-settings.js';
import { coefCsv } from './ui-coef.js';
import { hidePlotTip, resizePlots } from './ui-charts.js';
import { VIEW, viewSeries, renderView, viewPlay, viewStop } from './ui-view.js';
import { linkParts, linkTransfers } from './ui-model.js';
import './ui-chain.js';
import './ui-risk.js';
import { chooseRadonDecay, radonReset, radonRetry } from './ui-radon.js';
import { renderBatch, batchCsv, batchExcel } from './ui-batch.js';
import { topicsFor } from './ui-topics.js';

/* ---- tooltips ------------------------------------------------------------------------------ */
/* The page's own tooltip for every [data-tip] (the boxes, arrows and body of
   the Model tab, marked values): shown after 80 ms, where the browser's
   native one waits about a second, and in the page's theme, where the native
   one follows the operating system's (dark on a light page when the system
   is dark). It follows the pointer and keeps inside the window. */
function setupTips(root) {
  const tip = h('div', { class: 'dc-tip', role: 'tooltip' });
  document.body.append(tip);
  let target = null, timer = 0, at = [0, 0];
  const place = () => {
    const r = tip.getBoundingClientRect();
    const [x, y] = at;
    const left = Math.min(x + 14, innerWidth - r.width - 8);
    const top = y + 20 + r.height > innerHeight - 8 ? y - r.height - 12 : y + 20;
    tip.style.left = `${Math.max(8, left)}px`;
    tip.style.top = `${Math.max(8, top)}px`;
  };
  const show = () => {
    if (!target) return;
    tip.replaceChildren(...supText(target.getAttribute('data-tip')));
    tip.classList.add('on');
    place();
  };
  const hide = () => { clearTimeout(timer); target = null; tip.classList.remove('on'); };
  root.addEventListener('pointerover', (ev) => {
    const t = ev.target.closest?.('[data-tip]');
    at = [ev.clientX, ev.clientY];
    if (t === target) return;
    hide();
    if (!t?.getAttribute('data-tip')) return;
    target = t;
    timer = setTimeout(show, 80);
  });
  root.addEventListener('pointermove', (ev) => { at = [ev.clientX, ev.clientY]; if (tip.classList.contains('on')) place(); });
  root.addEventListener('pointerleave', hide);
  root.addEventListener('focusin', (ev) => {
    const t = ev.target.closest?.('[data-tip]');
    if (!t?.getAttribute('data-tip')) return;
    const r = t.getBoundingClientRect();
    target = t;
    at = [r.left, r.bottom - 12];
    show();
  });
  root.addEventListener('focusout', hide);
  window.addEventListener('scroll', hide, true);
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') hide(); });
}

/* ---- tabs, layout -------------------------------------------------------------------------- */
function showTab(tab) {
  state.tab = tab;
  if (tab !== 'model') viewStop();
  for (const b of document.querySelectorAll('.dc-tabs button')) {
    const on = b.dataset.tab === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  }
  for (const p of document.querySelectorAll('.dc-pane')) p.hidden = p.id !== `pane-${tab}`;
  // The Batch and Radon at home tabs have settings of their own: those of the side rest meanwhile.
  const own = { batch: 'The Batch tab', radon: 'Radon at home' }[tab];
  $('dcRoot').classList.toggle('dc-side-away', !!own);
  $('dcSideNote').hidden = !own;
  if (own) $('dcSideNote').textContent = `These settings are for a single calculation and its tabs. ${own} has its own, so they rest here while it is open; they still work.`;
  hidePlotTip();
  if (tab !== 'coef') drawTab(tab); // the Coefficients tab is drawn when its result comes
  if (tab === 'batch') renderBatch();
  save();
}

function setupResize() {
  const handle = $('dcResize');
  const root = $('dcRoot');
  let drag = false;
  const set = (px) => {
    const w = Math.max(240, Math.min(px, window.innerWidth * 0.6));
    root.style.setProperty('--dc-side-width', `${w}px`);
  };
  handle.addEventListener('pointerdown', (e) => { drag = true; handle.classList.add('active'); handle.setPointerCapture(e.pointerId); });
  handle.addEventListener('pointermove', (e) => { if (drag) set(e.clientX - root.getBoundingClientRect().left); });
  const end = () => { if (!drag) return; drag = false; handle.classList.remove('active'); save(); resizePlots(); };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  handle.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    set($('dcSide').getBoundingClientRect().width + (e.key === 'ArrowRight' ? 20 : -20));
    save();
    resizePlots();
  });
}

/* ---- the full window -------------------------------------------------------------------------- */
/* The page without the site's header and footer (dose_coefficients.css :root.dc-full), by the
   button at the right end of the tab bar; kept for the next visit, which the page's head puts in
   it before the first paint. */
const FULL = 'kvot.dose.full';
function setFull(on) {
  document.documentElement.classList.toggle('dc-full', !!on);
  try { localStorage.setItem(FULL, on ? '1' : '0'); } catch { /* storage unavailable: for this visit only */ }
  fullState();
  resizePlots();
}
function fullState() {
  const on = document.documentElement.classList.contains('dc-full');
  const b = $('dcFull');
  b.setAttribute('aria-pressed', String(on));
  b.title = on ? 'Show the site’s header and footer again' : 'Full window: the page without the site’s header and footer';
}

/* ---- what the controls do ------------------------------------------------------------------- */
/* The page's markup names an action on each control (data-on-click, data-on-change, ...: kvot-actions.js). */
registerActions({
  'dc:systemChanged': (e, el) => chooseSystem(el.value),
  'dc:decayChanged': (e, el) => { if (!archiveChosen(el, state.decay)) chooseDecay(el.value); },
  'dc:decayOpen': () => $('dcDecayFile').click(),
  'dc:decayFile': (e, el) => { const f = [...(el.files || [])]; el.value = ''; openEnsdf(f); },
  'dc:decayForget': () => forgetDecay(state.decay),
  'dc:getClose': () => closeGet(),
  'dc:getOpen': () => { closeGet(); $('dcDecayFile').click(); },
  'dc:nuclideChanged': () => { nuclideChanged(); save(); },
  'dc:nuclideTyped': () => { showSuggest(); if (findEntry()) nuclideChanged(); },
  'dc:routeChanged': () => { routeSettings(); populateForms(); save(); },
  'dc:formChanged': () => { formChanged(); save(); },
  'dc:settingChanged': () => { describeSoon(); save(); },
  'dc:run': () => run(),
  'dc:stop': () => { stopRank(RANK.run); },
  'dc:tab': (e, el) => showTab(el.dataset.tab),
  'dc:full': () => setFull(!document.documentElement.classList.contains('dc-full')),
  'dc:shares': () => { drawTab('coef'); save(); },
  'dc:redraw': () => drawOpen(),
  'dc:radonKind': () => drawTab('radon'),
  'dc:radonParams': () => drawTab('radon'),
  'dc:radonDefaults': () => radonReset(),
  'dc:radonRetry': () => radonRetry(),
  'dc:radonDecay': (e, el) => chooseRadonDecay(el),
  'dc:modelAge': (e, el) => { VIEW.age = Number(el.value); drawTab('model'); },
  'dc:modelView': () => {
    Object.assign(VIEW, { show: $('dcModelShow').value, dose: $('dcModelDose').value, from: $('dcModelFrom').value });
    drawTab('model');
    save();
  },
  'dc:bucketsTime': (e, el) => {
    viewStop();
    const v = viewSeries();
    if (v) VIEW.time = v.ser.times[Math.min(Number(el.value), v.ser.times.length - 1)];
    renderView();
  },
  'dc:bucketsPlay': () => viewPlay(),
  'dc:csv': () => coefCsv(),
  'dc:batchCsv': () => batchCsv(),
  'dc:batchExcel': () => batchExcel(),
});

/* ---- start ------------------------------------------------------------------------------------ */
part({
  saved: () => ({ tab: state.tab, side: getComputedStyle($('dcRoot')).getPropertyValue('--dc-side-width').trim() || null }),
  restore(kept) { if (kept.side) $('dcRoot').style.setProperty('--dc-side-width', kept.side); },
});

async function start() {
  // What the last visit kept, and over it a link's choices.
  const fromHash = readHash();
  const s = { ...load(), ...(fromHash || {}) };
  if (s.system === '60' || s.system === '103') {
    state.system = s.system;
    radio('dcSystem', s.system).checked = true;
  }
  await loadDecayReleases();
  // A link's decay data that this browser does not have (a release opened in another): not calculated with others.
  const lost = fromHash?.decay && !decayValid(fromHash.decay) ? decayLabel(fromHash.decay, state.system) : null;
  if (lost) fromHash.run = false;
  tell('restore', s);
  fullState();
  if (typeof KvotInfo !== 'undefined') KvotInfo.setup({ topics: topicsFor(), onMore: (more) => { showTab('help'); document.getElementById(more.id)?.scrollIntoView({ behavior: 'smooth' }); } });
  setupResize();
  setupSuggest(() => currentCatalog()?.nuclides);
  window.addEventListener('resize', resizePlots);
  linkParts($('dcModelFigs'));
  setupTips($('dcRoot'));
  linkTransfers($('dcModel'));
  // The charts hold the theme's colours (the other tabs follow the stylesheet).
  document.documentElement.addEventListener('kvot-theme-change', () => drawOpen('retention'));
  // A link pasted into the open page changes only the hash.
  window.addEventListener('hashchange', () => { const c = readHash(); if (c) applyChoices(c, true); });
  showTab(['coef', 'retention', 'model', 'chain', 'batch', 'risk', 'radon', 'help'].includes(s.tab) ? s.tab : 'coef');
  if (!$('dcNuclide').value) $('dcNuclide').value = 'Cs-137';
  setupEnsdfDrop();
  $('dcGet').addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) closeGet(); });
  try {
    await ensureDecay(state.decay).catch((err) => { status(`Could not make the decay data: ${err.message}`, 'error'); state.decay = ''; populateDecay(); });
    await loadCatalog(state.system);
    if (lost) status(`The link names decay data this browser does not have (${lost}); open that release here to calculate with it.`, 'error');
    // The form and the aerosol size, now that the radionuclide's are there.
    if (s.form) populateForms(s.form);
    if (s.amad) $('dcAmad').value = s.amad;
    if (fromHash?.run && state.entry) run();
  } catch (err) {
    status(`Could not load the data: ${err.message}`, 'error');
  }
}
start();

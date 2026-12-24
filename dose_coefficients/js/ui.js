/*
  dose_coefficients.html: the start of the page's script.

  The script is this file and the ui-*.js modules beside it, in layers
  (ui-base.js lists them); the calculations run in workers (worker.js).
  Here: which tab is shown, the tooltips, the width of the settings column,
  the full window, what each control of the page does, and the start, which
  takes up what the last visit kept, or a link's choices.
*/
import { $, h, radio, state, part, tell, drawTab, drawOpen, settle, load, save, status, supText } from './ui-base.js';
import { stopRank, RANK } from './ui-pool.js';
import { loadDecayReleases, decayLabel, decayValid, ensureDecay, closeGet, archiveChosen } from './ui-decay.js';
import { showSuggest, setupSuggest } from './ui-suggest.js';
import {
  routeSettings, currentCatalog, loadCatalog, populateDecay, findEntry, nuclideChanged, populateForms, formChanged, describeSoon, run,
  chooseDecay, chooseSystem, openEnsdf, forgetDecay, setupEnsdfDrop, applyChoices, writeHash, resultLink,
} from './ui-settings.js';
import { choosePartsBy } from './ui-parts.js';
import { amountSaid } from './ui-amount.js';
import { fieldValue } from './ui-fields.js';
import { byFinger, onTap, works } from './ui-touch.js';
import './ui-coef.js';
import { compareAdd, compareAge, compareClear, compareReference, compareRemove, compareStop } from './ui-compare.js';
import { chartsAgain, hidePlotTip, resizePlots } from './ui-charts.js';
import { renderReading } from './ui-reading.js';
import { VIEW, viewSeries, renderView, viewPlay, viewStop } from './ui-view.js';
import { linkParts, linkTransfers, saveModelDrawing } from './ui-model.js';
import { chainAll, chainSort } from './ui-chain.js';
import './ui-risk.js';
import { chooseRadonDecay, radonReset, radonRetry, radonTyped } from './ui-radon.js';
import { batchFind, batchSort } from './ui-batch.js';
import { helpHas, helpTo, helpGo, helpHit, helpKey, helpSearch, helpToc } from './ui-help.js';
import { topicsFor } from './ui-topics.js';
import { markTab, moveTabs, setupTabs } from './ui-tabs.js';
import { toggleMenu, menuSaid, whyNot } from './ui-menu.js';
import { saveTab, toClipboard } from './ui-save.js';
import { setupKeys } from './ui-keys.js';
import './ui-print.js';
import { TABS, linkChoices } from './link.js';

/* ---- tooltips ------------------------------------------------------------------------------ */
/* The page's own tooltip for every [data-tip] (the boxes, arrows and body of
   the Model tab, marked values): shown after 80 ms, where the browser's
   native one waits about a second, and in the page's theme, where the native
   one follows the operating system's (dark on a light page when the system
   is dark). It follows the pointer and keeps inside the window; after a
   finger's tap it stays where it is until the next. */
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
    if (byFinger(ev)) return;
    const t = ev.target.closest?.('[data-tip]');
    at = [ev.clientX, ev.clientY];
    if (t === target) return;
    hide();
    if (!t?.getAttribute('data-tip')) return;
    target = t;
    timer = setTimeout(show, 80);
  });
  root.addEventListener('pointermove', (ev) => {
    if (byFinger(ev)) return;
    at = [ev.clientX, ev.clientY];
    if (tip.classList.contains('on')) place();
  });
  root.addEventListener('pointerleave', (ev) => { if (!byFinger(ev)) hide(); });
  onTap((t, ev) => {
    hide();
    const said = t.closest('[data-tip]');
    if (!said?.getAttribute('data-tip') || !root.contains(said) || works(t)) return;
    target = said;
    at = [ev.clientX, ev.clientY];
    show();
  });
  // By the keyboard: a press on a link moves the focus too, and leaves for where it goes.
  root.addEventListener('focusin', (ev) => {
    const t = ev.target.closest?.('[data-tip]');
    if (!t?.getAttribute('data-tip') || !ev.target.matches(':focus-visible')) return;
    const r = t.getBoundingClientRect();
    target = t;
    at = [r.left, r.bottom - 12];
    show();
  });
  root.addEventListener('focusout', (ev) => { if (ev.target.closest?.('[data-tip]') === target) hide(); });
  window.addEventListener('scroll', hide, true);
  let width = innerWidth; // (a phone turned; not its keyboard gone, which a tap beside a field does too)
  window.addEventListener('resize', () => { if (innerWidth !== width) hide(); width = innerWidth; });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') hide(); });
}

/* ---- tabs, layout -------------------------------------------------------------------------- */
function showTab(tab) {
  state.tab = tab;
  if (tab !== 'model') viewStop();
  markTab(tab);
  for (const p of document.querySelectorAll('.dc-pane')) p.hidden = p.id !== `pane-${tab}`;
  // The Batch and Radon at home tabs have settings of their own: those of the side rest meanwhile.
  const own = { batch: 'The Batch tab', radon: 'Radon at home' }[tab];
  $('dcRoot').classList.toggle('dc-side-away', !!own);
  $('dcSideNote').hidden = !own;
  if (own) $('dcSideNote').textContent = `These settings are for a single calculation and its tabs. ${own} has its own, so they rest here while it is open; they still work.`;
  hidePlotTip();
  if (tab === 'coef') settle(tab); // (drawn when its result comes)
  else drawTab(tab);
  save();
}

/** A tab, gone to: shown, and in the page's address. */
function goTab(tab) {
  showTab(tab);
  writeHash();
}

/* The edge between the settings and the results: dragged, or moved by the arrow
   keys; a double click or Enter gives the settings the width they began with. */
function setupResize() {
  const handle = $('dcResize'), side = $('dcSide'), root = $('dcRoot');
  let from = null; // while it is dragged: the width of the settings, less where the pointer is
  const width = () => side.getBoundingClientRect().width;
  const told = () => handle.setAttribute('aria-valuenow', String(Math.round(100 * width() / innerWidth)));
  const set = (px) => {
    root.style.setProperty('--dc-side-width', `${Math.max(240, Math.min(px, innerWidth * 0.6))}px`);
    told();
  };
  const done = () => { save(); resizePlots(); };
  const reset = () => { root.style.removeProperty('--dc-side-width'); told(); done(); };
  handle.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    from = width() - e.clientX;
    handle.classList.add('active');
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener('pointermove', (e) => { if (from !== null) set(from + e.clientX); });
  const end = () => { if (from === null) return; from = null; handle.classList.remove('active'); done(); };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  // To the browser a short drag by a finger is a tap as well, and the tap goes to the nearest thing that
  // can be pressed, such as a button beside the edge. So a finger that has moved does not tap.
  let at = null, moved = 0; // where the finger was put down, and how far from there it has been
  handle.addEventListener('pointerdown', (ev) => { at = [ev.clientX, ev.clientY]; moved = 0; });
  handle.addEventListener('pointermove', (ev) => { if (at) moved = Math.max(moved, Math.hypot(ev.clientX - at[0], ev.clientY - at[1])); });
  handle.addEventListener('touchend', (ev) => { if (moved > 3 && ev.cancelable) ev.preventDefault(); });
  handle.addEventListener('dblclick', reset);
  handle.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -20, ArrowRight: 20, Enter: 0 }[e.key];
    if (by === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (!by) { reset(); return; }
    set(width() + by);
    done();
  });
  window.addEventListener('resize', told);
  told();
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

/* ---- Calculate ---------------------------------------------------------------------------------- */
/** What Calculate does: on a narrow screen, where the results lie under the settings, they are brought into view once they are there. */
async function calculate() {
  if (!(await run()) || !matchMedia('(max-width: 760px)').matches) return;
  const bar = document.querySelector('.dc-tabbar');
  if (bar.getBoundingClientRect().top > innerHeight / 3) bar.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/* ---- links -------------------------------------------------------------------------------------- */
/** What the address asks for, done: a place of the Help, a tab, or a result calculated and shown on one. */
function followHash() {
  if (openHelp(location.hash.slice(1))) return;
  const c = linkChoices(location.hash);
  if (!c) return;
  showTab(c.tab);
  if (c.run) applyChoices(c, true);
}
async function copyLink(el) {
  if (!state.result) { menuSaid(el, 'Nothing is calculated yet.', true); return; }
  try { await toClipboard(resultLink()); menuSaid(el, 'Copied: the link'); } catch (err) { menuSaid(el, `Not copied: the browser refused (${whyNot(err)}). The address of the page is the link.`, true); }
}

/* ---- the Help --------------------------------------------------------------------------------- */
/** The Help open at a place's address (help-60), if it has it. */
function openHelp(id) {
  if (!helpHas(id)) return false;
  showTab('help');
  helpTo(id);
  return true;
}
/* A link pressed to be followed here: its own way is stopped. */
function here(ev) {
  if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return false;
  ev.preventDefault();
  return true;
}

/* ---- what the controls do ------------------------------------------------------------------- */
/* The page's markup names an action on each control (data-on-click, data-on-change, ...: kvot-actions.js). */
const byKey = (click) => click.detail === 0; // no pointer: Enter or Space on a button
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
  'dc:run': () => calculate(),
  'dc:stop': () => { stopRank(RANK.run); },
  'dc:tab': (e, el) => goTab(el.dataset.tab),
  'dc:tabsOn': (e, el) => moveTabs(Number(el.dataset.by)),
  'dc:full': () => setFull(!document.documentElement.classList.contains('dc-full')),
  'dc:shares': () => { drawTab('coef'); save(); },
  'dc:redraw': () => drawOpen(),
  'dc:partsBy': (e, el) => { choosePartsBy(el.value); drawTab('coef'); save(); },
  'dc:amount': (e, el) => { if (el.type === 'text' && e.type === 'change') amountSaid(el); drawTab('coef'); },
  'dc:retAxes': () => { drawTab('retention'); save(); },
  'dc:reading': (e, el) => { if (e.type === 'change' && el.type === 'text') fieldValue(el, true); renderReading(); },
  'dc:radonKind': () => drawTab('radon'),
  'dc:radonParams': (e, el) => radonTyped(el, e.type === 'change'),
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
  'dc:chainSort': (e, el) => chainSort(el.dataset.by),
  'dc:chainAll': () => chainAll(),
  'dc:compareAdd': (e, el) => compareAdd(el.dataset.add, el.dataset.per || null, byKey(e)),
  'dc:compareRemove': (e, el) => compareRemove(Number(el.dataset.id)),
  'dc:compareRef': (e, el) => compareReference(Number(el.value)),
  'dc:compareAge': (e, el) => compareAge(Number(el.value)),
  'dc:compareClear': (e) => compareClear(byKey(e)),
  'dc:compareStop': () => compareStop(),
  'dc:batchFind': (e, el) => batchFind(el.value),
  'dc:batchSort': (e, el) => batchSort(el.dataset.by),
  'dc:menu': (e, el) => toggleMenu(el, byKey(e)),
  'dc:save': (e, el) => saveTab(el.dataset.save, el.dataset.as, el),
  'dc:saveDrawing': (e, el) => saveModelDrawing(el.dataset.as, el),
  'dc:copyLink': (e, el) => copyLink(el),
  'dc:helpTyped': () => helpSearch(),
  'dc:helpKey': (e) => helpKey(e),
  'dc:helpToc': () => helpToc(),
  // A link of the Help's own is followed within the page, unless it is being opened elsewhere: in a new tab, a new window.
  'dc:helpGo': (e, el) => { if (here(e)) helpGo(el); },
  'dc:helpHit': (e, el) => { if (here(e)) helpHit(Number(el.dataset.i)); },
});

/* ---- start ------------------------------------------------------------------------------------ */
part({
  saved: () => ({ tab: state.tab, side: getComputedStyle($('dcRoot')).getPropertyValue('--dc-side-width').trim() || null }),
  restore(kept) { if (kept.side) $('dcRoot').style.setProperty('--dc-side-width', kept.side); },
});

async function start() {
  // What the last visit kept, and over it a link's choices.
  const fromHash = linkChoices(location.hash);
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
  if (typeof KvotInfo !== 'undefined') KvotInfo.setup({ topics: topicsFor(), onMore: (more) => openHelp(more.id) });
  setupTabs(goTab);
  setupResize();
  setupSuggest(() => currentCatalog()?.nuclides);
  window.addEventListener('resize', resizePlots);
  linkParts($('dcModelFigs'));
  setupTips($('dcRoot'));
  linkTransfers($('dcModel'));
  setupKeys(calculate);
  document.documentElement.addEventListener('kvot-theme-change', chartsAgain); // all else follows the stylesheet
  // A link pasted into the open page changes only the hash.
  window.addEventListener('hashchange', followHash);
  showTab(TABS.includes(s.tab) ? s.tab : 'coef');
  openHelp(location.hash.slice(1));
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

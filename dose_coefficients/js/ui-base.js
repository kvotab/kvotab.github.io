/*
  dose_coefficients.html: what every part of the page stands on.

  The page is ui.js and the ui-*.js modules beside it, in layers, each
  importing only from those under it:

    ui.js          the start: the links, the actions of the controls
    ui-topics.js   the (i) panels
    ui-help.js     the Help's contents and its search
    ui-tabs.js, ui-keys.js, ui-print.js
                   the row of tabs, the page's keys, a tab on paper
    ui-batch.js    the Batch tab (with ui-picker.js, its radionuclide picker)
    ui-compare.js  the Compare tab
    ui-coef.js     the Coefficients tab (with ui-parts.js, what e is made of,
                   and ui-amount.js, the dose of an intake or a stay)
    ui-model.js    the Model tab (with ui-view.js, and ui-figure.js, its
                   drawing saved); its chart is drawn as ui-charts.js draws
    ui-charts.js   the Retention tab (with ui-reading.js, what it says in
                   numbers)
    ui-chain.js, ui-risk.js, ui-radon.js
                   one tab each
    ui-settings.js the settings column, the calculation it asks for and the
                   result it leaves (with ui-suggest.js, the nuclide field)
    ui-save.js     a tab's tables saved and copied (with ui-menu.js, the menus)
    ui-fields.js   the fields for typed numbers
    ui-touch.js    pointing with a finger: a tap, and what it was meant for
    ui-decay.js    the decay data at hand
    ui-pool.js     the workers that calculate (worker.js)
    ui-base.js     this file: the page's elements, its state, what it keeps
                   between visits, and how numbers, times and units are written

  Rules with no page in them, which the tests also run in Node:

    numbers.js       numbers as people type them, and the units that suit them
    link.js          what stands after the # of the page's address
    forms.js         the form of the other system nearest to one
    retention.js     what a curve is at a time, and when it comes to a level
    region-names.js  the source regions in words
    help-find.js     where the Help has the words looked for

  A module reaches those above it only through what they register here as a
  part of the page (part(), below). Everything that comes from data is put
  in the page as text nodes.
*/
import { AGE_LABEL } from './tissues.js';

export const $ = (id) => document.getElementById(id);
export const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
};
/** A cell that says which row it is: a heading to who hears the page, to who sees it a cell like the others (the stylesheet: th[scope="row"]). */
export const rowHead = (attrs, ...kids) => h('th', { scope: 'row', ...attrs }, ...kids);
/** The value of the radio button that is checked in a group. */
export const checked = (name, otherwise) => document.querySelector(`input[name="${name}"]:checked`)?.value || otherwise;
/** The radio button of a value in a group, or null. */
export const radio = (name, value) => document.querySelector(`input[name="${name}"][value="${value}"]`);
/** A select with these options in place of its own, its choice kept where it is still one of them. */
export function refill(sel, options, otherwise) {
  const prev = sel.value;
  sel.replaceChildren(...options);
  sel.value = prev !== '' && [...sel.options].some((o) => o.value === prev) ? prev : otherwise;
}
/** A definition list of [term, text] rows. */
export const dl = (rows) => h('dl', {}, rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));

/* ---- the state ------------------------------------------------------------ */
export const state = {
  system: '103',     // '60' or '103'
  decay: '',         // the decay data chosen (ui-decay.js): '' for the system's own
  catalogs: {},      // the catalogues that have come, by system and decay data
  catalogP: {},      // the same, as asked for: promises
  entry: null,       // the catalogue entry of the chosen nuclide
  described: null,   // the chosen system before any run: {key, age, system, decay, spec, entry, form, info, error}
  result: null,      // the last run: {system, decay, spec, form, entry, ages, rtol, out, amad, key}
  running: false,
  tab: 'coef',
};
export const SYSTEM_LABEL = { 60: 'ICRP 60 system (Publications 56–72)', 103: 'ICRP 103 system (Publication 158, Part 2 and 3 drafts)' };
/** The Federal Guidance Report whose external exposure a system follows. */
export const FGR = { 60: 'FGR 12', 103: 'FGR 15' };

/* ---- the parts of the page -------------------------------------------------- */
/* What a module lets the others ask of it without knowing it, each optional:
     tab, draw()   its tab, drawn from the result or the choice shown
     tables()      what its tab shows as tables, to be saved or copied
                   (ui-save.js says how they are given), or null
     saved()       what it keeps between visits, as {key: value}
     restore(kept) what it kept at the last visit, taken up again at the start
     decayMenu()   its menu of decay data refilled (the releases at hand changed)
     forget(decay) a release of decay data is forgotten: let go of it
     settings()    the settings changed */
const PARTS = [];
export const part = (p) => { PARTS.push(p); };
export const tell = (what, ...args) => { for (const p of PARTS) p[what]?.(...args); };
export const drawTab = (tab) => { redraw($(`pane-${tab}`), () => PARTS.find((p) => p.tab === tab)?.draw()); settle(tab); };
/* Safari counts a scroll bar that has just come under a table, or gone, into the height of what is
   round it only with the layout after that: until then what follows lies over the bar, or too far
   down, and it moves away under the first press. So that layout is had at once, where a bar takes
   room. */
const hadBar = new WeakSet();
export function settle(tab) {
  const pane = $(`pane-${tab}`);
  const barred = [...pane.querySelectorAll('.dc-table-wrap, .dc-diagram')].filter((e) => {
    const was = hadBar.has(e), is = e.offsetHeight > e.clientHeight + 4;
    if (is) hadBar.add(e); else hadBar.delete(e);
    return was || is;
  });
  for (const px of barred.length ? ['1px', ''] : []) { for (const e of barred) e.style.paddingBottom = px; void pane.offsetHeight; }
}
export const tablesOf = (tab) => PARTS.find((p) => p.tab === tab)?.tables?.() ?? null;
/** Draw the open tab again; given tabs, only if it is one of them. */
export const drawOpen = (...tabs) => { if (!tabs.length || tabs.includes(state.tab)) drawTab(state.tab); };

/* ---- what is drawn anew while it is in use ------------------------------------- */
/* What is drawn anew is there as it was left: the keyboard on the control that is, in the new, the
   one that had it, and a table scrolled as far to the side. */
const nameOf = (e) => JSON.stringify([e.id, e.name, e.getAttribute('href'), { ...e.dataset }]);
export function redraw(box, draw) {
  const had = box.contains(document.activeElement) ? document.activeElement : null, name = had && nameOf(had);
  const alike = () => [...box.querySelectorAll(had.tagName)].filter((e) => nameOf(e) === name), tables = () => [...box.querySelectorAll('.dc-table-wrap')];
  const at = had ? alike().indexOf(had) : 0, along = tables().map((e) => e.scrollLeft);
  draw();
  if (had && !had.isConnected) alike()[at]?.focus({ preventScroll: true });
  tables().forEach((e, i) => { if (along[i]) e.scrollLeft = along[i]; });
}
/* A press does what it is for only where what it began on is there when it ends: what comes meanwhile,
   the results of calculations, waits for that. (A finger's click comes some time after it is lifted; a
   list opened takes the end of the press with it.) */
let pressing = false, over = 0;
const waiting = new Set();
const ended = (wait) => {
  clearTimeout(over);
  over = setTimeout(() => { pressing = false; for (const f of [...waiting]) { waiting.delete(f); f(); } }, wait);
};
addEventListener('pointerdown', (e) => {
  clearTimeout(over);
  pressing = !e.button && !!e.target.closest?.('a, button, input, label, summary, select')?.matches(':not(select)');
}, true);
addEventListener('pointerup', () => ended(400), true);
for (const type of ['click', 'pointercancel', 'contextmenu']) addEventListener(type, () => ended(0), true);
/** draw() at once, or, while something is being pressed, once that is over. */
export const afterPress = (draw) => { if (pressing) waiting.add(draw); else draw(); };

/* ---- kept between visits ----------------------------------------------------- */
const STORE = 'kvot.dose';
export function load() { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; } }
export function save() {
  try { localStorage.setItem(STORE, JSON.stringify(Object.assign({}, ...PARTS.map((p) => p.saved?.())))); } catch { /* storage unavailable */ }
}

/* ---- the status line --------------------------------------------------------- */
export function status(text, kind = '') {
  const s = $('dcStatus');
  s.className = `dc-status${kind ? ` ${kind}` : ''}`;
  s.textContent = text;
}
export function progress(frac) {
  const s = $('dcStatus');
  let bar = s.querySelector('.dc-progress');
  if (frac == null) { bar?.remove(); return; }
  if (!bar) { bar = h('div', { class: 'dc-progress' }, h('div')); s.append(bar); }
  bar.firstChild.style.width = `${Math.round(100 * frac)}%`;
}

/* ---- the title of the browser's tab ------------------------------------------- */
/* While something is calculated it says how far that has come, the batch before anything shorter; where that
   ends with the page out of sight, how it ended, until the page is looked at again. */
const TITLE = document.title, busy = new Map();
export function titleProgress(what, frac, how = 'Done') {
  if (frac == null) busy.delete(what); else busy.set(what, frac);
  const now = busy.get('batch') ?? [...busy.values()][0];
  const said = now != null ? `${Math.floor(100 * now)} %` : document.hidden ? how : '';
  const title = said ? `${said} · ${TITLE}` : TITLE;
  if (document.title !== title) document.title = title;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && !busy.size) document.title = TITLE; });

/* ---- formatting ---------------------------------------------------------- */
export function sci(x, d = 2) {
  if (x == null || !Number.isFinite(x)) return '–';
  if (x === 0) return '0';
  const [m, e] = x.toExponential(d - 1).split('e');
  const ex = Number(e);
  return `${m}E${ex < 0 ? '-' : '+'}${String(Math.abs(ex)).padStart(2, '0')}`;
}
export const percent = (v) => (v >= 99.95 ? '100 %' : v > 99 ? `${v.toFixed(1)} %` : v >= 10 ? `${v.toFixed(0)} %` : v >= 1 ? `${v.toFixed(1)} %` : v >= 0.01 ? `${v.toFixed(2)} %` : '< 0.01 %');
export const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
export const listText = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
/** A ratio to four figures. */
export const sigText = (x) => String(Number(x.toPrecision(4)));
/** A radionuclide's name as the page writes names (cs137 -> Cs-137, tc-99M -> Tc-99m); anything else as it is. */
export const nuclideName = (text) => text.replace(/^([a-z]{1,2})-?(\d+)([a-z]*)$/i, (_, s, a, m) => `${s[0].toUpperCase()}${s.slice(1).toLowerCase()}-${a}${m.toLowerCase()}`);
/** A name as a search compares names: without its case, spaces and hyphens. */
export const nameKey = (s) => String(s).toLowerCase().replace(/[\s-]+/g, '');

/* Times, each as its place wants it: a half-life in a table (four figures,
   the unit's symbol), how long something takes (two figures, in words), a
   time on a chart's axis (three figures, long times in years too), and a
   time since the intake (two figures, "1 day"). */
export function halfLife(T) {
  if (!(T > 0)) return '';
  // Four figures; whole numbers up to a million, then powers of ten.
  const fmt = (v) => (v >= 1e6 ? v.toExponential(3).replace(/e\+?(-?\d+)$/, '·10^$1').replace(/\^(-?\d+)/, (_, e) => [...e].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'['0123456789'.indexOf(c)] ?? '⁻').join('')) : String(Number(v.toPrecision(4))));
  if (T < 1 / 86400) return `${fmt(T * 86400e3)} ms`;
  if (T < 1 / 1440) return `${fmt(T * 86400)} s`;
  if (T < 1 / 24) return `${fmt(T * 1440)} min`;
  if (T < 1) return `${fmt(T * 24)} h`;
  if (T < 365.25) return `${fmt(T)} d`;
  return `${fmt(T / 365.25)} y`;
}
export function durationText(days) {
  const g2 = (x) => Number(x.toPrecision(2)).toLocaleString('en');
  const y = days / 365.25;
  if (days < 1 / 24) return `${g2(days * 1440)} minutes`;
  if (days < 2) return `${g2(days * 24)} hours`;
  if (days < 730) return `${g2(days)} days`;
  if (y >= 1e9) return `${g2(y / 1e9)} billion years`;
  if (y >= 1e6) return `${g2(y / 1e6)} million years`;
  return `${g2(y)} years`;
}
export function timeText(days) {
  const g3 = (x) => String(Number(x.toPrecision(3)));
  if (days < 1 / 24) return `${g3(days * 1440)} minutes`;
  if (days < 1) return `${g3(days * 24)} hours`;
  return days < 365 ? `${g3(days)} days` : `${g3(days)} days (${g3(days / 365.25)} years)`;
}
export function sinceText(days) {
  const g2 = (x) => String(Number(x.toPrecision(2)));
  const [v, unit] = days < 1 / 24 ? [g2(days * 1440), 'minute'] : days < 1 ? [g2(days * 24), 'hour'] : days < 365.25 ? [g2(days), 'day'] : [g2(days / 365.25), 'year'];
  return `${v} ${unit}${v === '1' ? '' : 's'}`;
}

/* Text with superscripts written as Unicode (10⁻² Sv⁻¹) as <sup> -- the
   page's fonts have no superscript minus -- and with subscripts written as
   _x (f_p, w_T) as <sub>. */
const SUP = { '⁻': '−', '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
export const supText = (s) => (typeof s !== 'string' ? [s] : s.split(/([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+|_[A-Za-z]+)/).map((part, i) => (i % 2 === 0 ? part
  : part[0] === '_' ? h('sub', {}, part.slice(1)) : h('sup', {}, [...part].map((c) => SUP[c]).join('')))));
/** A list of notes under a table. */
export const noteList = (items) => h('ul', { class: 'dc-notes' }, items.map((x) => h('li', {}, ...[].concat(x).flatMap(supText))));
/** The unit beside a heading. */
export const unitSpan = (text) => h('span', { class: 'dc-unit' }, ...supText(text));

/* ---- how a result is shown ---------------------------------------------------- */
export const external = (r) => r?.spec?.route === 'external';
/* An age's label: external exposure's youngest phantom is the newborn's. */
export const ageLabel = (age, ext) => (ext && age === 100 ? 'Newborn' : AGE_LABEL[age]);
/** "adult age", "the age of 5 years". */
export const ageWords = (age) => (AGE_LABEL[age] === 'Adult' ? 'adult age' : `the age of ${AGE_LABEL[age]}`);
export const digits = () => Number($('dcDigits').value) || 2;
// Units: PER_TEXT in text given to supText (the page's fonts have no
// superscript minus); rateText where it stays plain, in tips and notes.
export const PER_TEXT = { m3: 'per Bq m⁻³', m2: 'per Bq m⁻²' };
/* Dose rates per second (the reports'), hour or year. */
const RATE = { s: [1, 's'], h: [3600, 'h'], y: [365.25 * 86400, 'y'] };
export const rateOf = () => RATE[$('dcRate').value] || RATE.s;
export const rateUnit = (per) => `Sv ${rateOf()[1]}⁻¹ ${PER_TEXT[per] || ''}`;
export const rateText = (per) => `Sv/${rateOf()[1]} per Bq/m${per === 'm2' ? '²' : '³'}`;
/** External exposure: the nuclide 'alone', or 'with' its progeny in equilibrium. */
export const progenyView = () => checked('dcProgeny', 'alone');
export const geometryLabel = (r) => r.form?.label || r.spec.geometry;

/* ---- files to save ------------------------------------------------------------ */
export function download(blob, name) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
/** Rows of cells as a CSV file (kvot-safe.js writes a cell). */
export const csvLine = (cells) => cells.map(kvotCsvCell).join(',');
export const saveCsv = (lines, name) => download(new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv' }), name);

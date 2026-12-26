/* ==========================================================================
   distributions.html: A REPORT OF THE WORK

   Everything on the page as one document to print, to save as a PDF or to
   send: the title and the notes, the distributions as they are given, the
   charts, the statistics, the fits with their plot, and, when asked for, the
   calculations, the samples and every value of the data. With them the day,
   the version of the page and its address, so that a number can be traced to
   what made it.

   The report is a web page of its own, with nothing fetched from anywhere:
   its charts are drawings inside it, in the light theme's colours whatever
   theme the page has, and the file has the typeface in it too, so that it
   looks the same to whoever it is sent to. The window shows it as it will
   be, prints it from there, and saves the same page as a file.
   ========================================================================== */

import { VERSION } from './version.js';
import { FUNCTIONS, LIGHT, colourKey } from './chart.js';
import { wholeWords, fitWords, describeParams } from './words.js';
import { statsRows } from './statstable.js';
import { svgOf, chartParts, fitParts } from './pictures.js';
import { limitWords } from './limits.js';
import { fmt, download } from './format.js';
import { el } from './dom.js';

/* What a report may have besides the distributions: [key, what it is called, whether it is in from the start]. */
const PARTS = [
  ['charts', 'The charts', true],
  ['stats', 'The statistics', true],
  ['fit', 'The fits', true],
  ['calc', 'The calculations', false],
  ['sample', 'The samples', false],
  ['data', 'Every value of the data', false],
];

/* A drawing is so wide, in pixels, and is made to fit the paper. The charts are so much lower than as a picture by themselves:
   under some notes and a few distributions they are still on the first sheet. */
const WIDTH = 860;
const LOWER = 0.875;
/* A table with a column for each distribution has so many beside each other; more go on under them. */
const BESIDE = 4;
/* At most so many values of one set of data are written out. */
const VALUES_MAX = 5000;
/* So wide a table has room for in its own type, in em. A wider one is set in smaller type, down to so much of it. */
const ROOM = 63;
const SMALLEST = 0.55;

const STYLE = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; background: #fff; color: #161b22; font: 14px/1.5 "IBM Plex Sans", "Helvetica Neue", Helvetica, Arial, sans-serif; }
article { max-width: 54rem; margin: 0 auto; padding: 34px 28px 48px; }
h1 { margin: 0 0 4px; font-size: 25px; line-height: 1.25; }
h2 { margin: 30px 0 8px; font-size: 17px; line-height: 1.3; }
h2::after { content: ''; display: block; margin: 4px 0 0; border-top: 1px solid #dbe0e6; }
h3 { margin: 18px 0 4px; font-size: 14px; }
p { margin: 0 0 8px; }
.of { margin: 0 0 18px; color: #5d6773; font-size: 12px; }
.notes { margin: 0 0 6px; padding: 8px 12px; border-left: 3px solid #dbe0e6; white-space: pre-line; overflow-wrap: anywhere; }
.small { color: #454e59; font-size: 12px; }
table { width: 100%; margin: 4px 0 14px; border-collapse: collapse; font-size: calc(12px * var(--k, 1)); font-variant-numeric: tabular-nums; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
table.few { width: 62%; }
th, td { padding: 4px 8px 4px 0; border-bottom: 1px solid #e6eaee; text-align: right; vertical-align: top; }
thead th { border-bottom: 1px solid #aab3bd; font-weight: 600; vertical-align: bottom; }
tbody th { font-weight: 400; }
/* a number stands in one line, words break where they have to */
td, tbody th { white-space: nowrap; }
th:first-child, td:first-child, th.words, td.words { text-align: left; white-space: normal; }
td.long, th.long { overflow-wrap: anywhere; white-space: normal; }
.stats tbody th { white-space: nowrap; }
.one { white-space: nowrap; }
tbody small { display: block; color: #454e59; font-size: .92em; font-weight: 400; }
tr.group > * { padding-top: 10px; color: #454e59; font-weight: 600; }
tr.first > * { font-weight: 600; }
.dists :is(td, th) { padding-bottom: 8px; }
.dists th { width: 32%; font-weight: 600; }
.dists p { margin: 0 0 3px; }
.wrong { color: #a3260f; }
.key { display: inline-block; width: 18px; margin: 0 6px 0 0; border-top: 3px solid; vertical-align: middle; }
.key.dashed { border-top-style: dashed; }
figure { margin: 6px 0 12px; break-inside: avoid; }
figure svg { display: block; width: 100%; height: auto; }
figcaption { margin: 4px 0 0; color: #454e59; font-size: 12px; }
.values { font: 11px/1.5 "IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace; overflow-wrap: anywhere; }
footer { margin: 34px 0 0; padding: 8px 0 0; border-top: 1px solid #dbe0e6; color: #5d6773; font-size: 11.5px; }
@media screen { .scroll { overflow-x: auto; } }
@media screen and (max-width: 700px) { article { padding: 18px 14px 30px; } table.few { width: 100%; } }
@page { margin: 16mm 15mm; }
@page { @bottom-right { content: counter(page) " / " counter(pages); color: #5d6773; font: 9px "Helvetica Neue", Helvetica, Arial, sans-serif; } }
@media print { body { font-size: 12px; } article { max-width: none; padding: 0; } table { font-size: calc(10.5px * var(--k, 1)); } .small, figcaption { font-size: 10.5px; } h1 { font-size: 22px; } h2 { font-size: 15px; } }
/* Nothing stands by itself at the foot of a sheet. A heading, the top of a table and the name of some rows hold a place
   under themselves that is not to be cut, and what follows stands in it: with too little left of a sheet all of it goes
   to the next. (break-after: avoid would say it shorter, but Safari does not know it.) */
@media print {
  h2, h3, tr.group div { break-inside: avoid; }
  tbody:has(> .group) { break-inside: avoid; }
  h2::after { padding-bottom: var(--keep, 130px); margin-bottom: calc(-1 * var(--keep, 130px)); }
  h3::after, .scroll::before, tr.group div::after { content: ''; display: block; }
  h3::after { height: 80px; margin-bottom: -80px; }
  .scroll::before { height: 56px; margin-bottom: -56px; break-inside: avoid; }
  tr.group div::after { height: 40px; margin-bottom: -40px; }
}
@media print { @supports (-webkit-touch-callout: none) { article { width: 620px; } } }
`;

const list = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);
const count = (n, one, more = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : more}`;

/* The key of a distribution's curve, by its colour and dash. */
function key(slot) {
  const { className } = colourKey(slot, LIGHT);
  const k = el('span', { class: className.includes('dashed') ? 'key dashed' : 'key' });
  k.style.borderTopColor = LIGHT.series[slot % 8];
  return k;
}

const textOf = (v) => (v instanceof Node ? v.textContent : String(v ?? ''));
const longest = (text) => Math.max(0, ...text.split(/\s+/).map((w) => w.length));

/* What part of its own type a table has to be set in to have room: its numbers stand in one line, and words in lines of some length. */
function typeFor(head, rows, isWords) {
  const cells = rows.map((r) => (Array.isArray(r) ? r : r.cells));
  let need = 0;
  for (let j = 0; j < Math.max(...cells.map((c) => c.length)); j++) {
    const chars = isWords(j) ? (t) => Math.min(22, t.length) : (t) => t.length;
    let most = head ? Math.min(22, longest(textOf(head[j]))) : 0;
    for (const c of cells) most = Math.max(most, chars(textOf(c[j])));
    need += 0.56 * most + 0.7;
  }
  return Math.max(SMALLEST, Math.min(1, ROOM / need));
}

/* A table of texts: { head, rows }, a row being its cells, or { cells, class }; words: the columns that are no numbers, besides the first.
   The first of them has what a row is of, or the first column. */
function table({ head, rows, words = [] }, className = '') {
  const isWords = (j) => !j || words.includes(j);
  const [named = 0] = words;
  const cell = (tag) => (v, j) => el(tag === 'td' && j === named ? 'th' : tag, { scope: tag === 'td' && j === named ? 'row' : null, class: [words.includes(j) ? 'words' : '', longest(textOf(v)) > 22 ? 'long' : ''].join(' ').trim() }, v instanceof Node ? v : String(v ?? ''));
  const k = rows.length ? typeFor(head, rows, className.includes('stats') ? () => false : isWords) : 1;
  /* the rows under a name, class: 'group', are a body of their own, which stays together on paper */
  const bodies = [[]];
  for (const r of rows) {
    if (r.class === 'group' && bodies[bodies.length - 1].length) bodies.push([]);
    bodies[bodies.length - 1].push(r);
  }
  return el('div', { class: 'scroll' }, el('table', { class: className, style: k < 1 ? `--k: ${k.toFixed(2)}` : null },
    head ? el('thead', {}, el('tr', {}, ...head.map(cell('th')))) : null,
    ...bodies.map((some) => el('tbody', {}, ...some.map((r) => (Array.isArray(r) ? el('tr', {}, ...r.map(cell('td'))) : el('tr', { class: r.class }, ...r.cells.map(cell('td')))))))));
}

const chunks = (all, n) => Array.from({ length: Math.ceil(all.length / n) }, (_, i) => all.slice(i * n, (i + 1) * n));

/* ---- its parts -------------------------------------------------------------------------- */

function distributions(app, its) {
  return [el('h2', { text: 'The distributions' }), table({
    words: [0, 1],
    rows: its.map((it) => {
      const d = it.dist;
      const params = it.D && it.D.family ? describeParams(it.D, 6) : '';
      return [el('span', {}, key(it.slot), it.name), el('div', {},
        el('p', {}, `${wholeWords(d)}.`),
        it.D ? null : el('p', { class: 'wrong', text: it.pending ? 'It was still being drawn when this was made.' : `It has an error: ${it.error}` }),
        params ? el('p', { class: 'small', text: `Its parameters: ${params}.` }) : null,
        d.kind === 'family' && d.fitInfo ? el('p', { class: 'small', text: fitWords(d, it.D) }) : null,
        d.note.trim() ? el('p', { class: 'small', text: d.note.trim() }) : null)];
    }),
  }, 'dists')];
}

async function charts(app, its) {
  const parts = chartParts(app);
  if (!parts.length) return [];
  const { svg, width, height } = await svgOf(parts.map((p) => ({ ...p, height: LOWER * p.height })), WIDTH);
  const [top, below] = [app.state.chart.top, app.state.chart.bottom].map((fn) => (FUNCTIONS[fn] ? FUNCTIONS[fn].label.toLowerCase() : ''));
  const seen = its.filter((it) => it.visible && it.D);
  const words = `${below ? `Above the ${top} and below it the ${below}` : `The ${top}`} of ${list(seen.map((it) => it.name))}.`;
  /* what the heading keeps under itself is all of the drawing with its words, some 90 letters in a line */
  const keep = `calc(${((100 * height) / width).toFixed(1)}% + ${16 + 17 * Math.ceil(words.length / 90)}px)`;
  return [el('h2', { text: 'The charts', style: `--keep: ${keep}` }), el('figure', {}, svg, el('figcaption', { text: words }))];
}

function statistics(app, its) {
  const settings = app.statsSettings();
  return [el('h2', { text: 'Statistics' }), ...chunks(its, BESIDE).map((some) => table({
    head: ['', ...some.map((it) => el('span', {}, key(it.slot), it.name))],
    rows: statsRows(some, settings).map((r) => (r.group ? { class: 'group', cells: [el('div', { text: r.label }), ...some.map(() => '')] } : [r.label, ...r.values.map(([shown]) => shown)])),
  }, some.length < 2 ? 'stats few' : 'stats'))];
}

async function fits(app) {
  const got = app.fitPanel.report();
  if (!got) return [];
  const { svg } = await svgOf(fitParts(app), WIDTH);
  return [el('h2', { text: got.title }), ...got.words.map((text) => el('p', { text })), table(got.table),
    ...(got.after ? [el('p', { class: 'small', text: got.after })] : []),
    el('figure', {}, svg, el('figcaption', { text: got.caption })),
    ...(got.sure ? [el('h3', { text: 'How sure a fit is' }), el('p', { text: got.sure.words }), ...got.sure.tables.map((t) => table(t))] : [])];
}

function calculations(app) {
  const got = app.calcPanel.report();
  return got.length ? [el('h2', { text: 'Calculations' }), ...got.flatMap((c) => [el('h3', { text: c.title }), table(c.table)])] : [];
}

function samples(app) {
  const got = app.samplePanel.report();
  return got ? [el('h2', { text: 'Samples' }), el('p', { text: got.words }), ...chunks(got.columns, BESIDE).map((some) => table({
    head: ['', ...some.map((c) => el('span', {}, key(c.slot), c.name))], rows: got.labels.map((label, i) => [label, ...some.map((c) => c.cells[i])]),
  }, some.length < 2 ? 'stats few' : 'stats'))] : [];
}

function values(app, its) {
  const sets = its.filter((it) => it.data && it.data.length).map((it) => ({ title: it.name, data: it.data, limits: it.dist.kind === 'family' ? it.dist.limits : null }));
  const own = app.fitPanel.data();
  if (own) sets.unshift({ title: `The data of the fits: ${own.label}`, data: own.values, limits: own.limits });
  if (!sets.length) return [];
  return [el('h2', { text: 'The data' }), ...sets.flatMap(({ title, data, limits }) => [
    el('h3', { text: `${title}: ${count(data.length, 'value')}${limits ? `, and known only as limits ${limitWords(limits, fmt, Infinity)}` : ''}` }),
    el('p', { class: 'values', text: `${Array.from(data.slice(0, VALUES_MAX), String).join('  ')}${data.length > VALUES_MAX ? `  … and ${count(data.length - VALUES_MAX, 'value')} more` : ''}` }),
  ])];
}

/**
 * The report as the text of a web page.
 *
 * @param {Object} app
 * @param {Set<string>} parts   the keys of what it has besides the distributions
 * @param {function(string, boolean): (string|Promise<string>)} [fonts]   given the text of the report and whether it has
 *                              lists of values, the rules for its typeface
 */
export async function reportPage(app, parts, fonts = () => '') {
  const its = app.items();
  const { title, text } = app.state.about;
  const now = new Date();
  const day = now.toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const name = title.trim() || 'Probability distributions';
  /* a part that cannot be made says so, and the rest is there */
  const safely = async (what, make) => { try { return await make(); } catch (e) { return [el('h2', { text: what }), el('p', { class: 'wrong', text: `This part could not be made: ${e.message}.` })]; } };
  const body = [
    ...await safely('The distributions', () => distributions(app, its)),
    ...(parts.has('charts') ? await safely('The charts', () => charts(app, its)) : []),
    ...(parts.has('stats') ? await safely('Statistics', () => statistics(app, its)) : []),
    ...(parts.has('fit') ? await safely('The fits', () => fits(app)) : []),
    ...(parts.has('calc') ? await safely('Calculations', () => calculations(app)) : []),
    ...(parts.has('sample') ? await safely('Samples', () => samples(app)) : []),
    ...(parts.has('data') ? await safely('The data', () => values(app, its)) : []),
  ];
  const article = el('article', {},
    el('h1', { text: name }), el('p', { class: 'of', text: `${count(its.length, 'distribution')} · ${day}` }),
    text.trim() ? el('p', { class: 'notes', text: text.trim() }) : null, ...body,
    el('footer', { text: `Made with Probability Distributions, version ${VERSION}, https://kvotab.se/distributions.html. The parameters, the numbers and how they are worked out are told of in the Help there. Numbers are rounded here; the page has them in full.` }));
  let faces = '';
  try { faces = await fonts(article.textContent, parts.has('data')); } catch (e) { /* the reader's own typeface */ }
  const head = el('head', {}, el('meta', { charset: 'utf-8' }), el('meta', { name: 'viewport', content: 'width=device-width,initial-scale=1' }), el('meta', { name: 'generator', content: `Probability Distributions ${VERSION}` }), el('title', { text: name }), el('style', { text: faces + STYLE }));
  return `<!doctype html>\n<html lang="en">\n${head.outerHTML}\n<body>\n${article.outerHTML}\n</body>\n</html>\n`;
}

/* ---- its typeface ------------------------------------------------------------------------- */

/* The rules of the page's own typeface that a text needs, each with the address of its file: the faces a report has, of
   which IBM's own files hold some letters each. */
function facesFor(text, mono) {
  const letters = [...new Set(text)].map((c) => c.codePointAt(0));
  const holds = (range) => [...range.matchAll(/U\+([0-9a-f]+)(?:-([0-9a-f]+))?/gi)].some(([, a, b]) => letters.some((c) => c >= parseInt(a, 16) && c <= parseInt(b || a, 16)));
  const faces = [];
  for (const sheet of document.styleSheets) {
    let all = [];
    try { all = [...sheet.cssRules]; } catch (e) { continue; }
    for (const r of all) {
      if (!(r instanceof CSSFontFaceRule)) continue;
      const of = (name) => r.style.getPropertyValue(name);
      const isMono = /IBM Plex Mono/.test(of('font-family'));
      if (!/IBM Plex (Sans|Mono)/.test(of('font-family')) || (isMono && !mono) || of('font-style') === 'italic' || !/^(400|600)/.test(of('font-weight')) || (isMono && !/^400/.test(of('font-weight')))) continue;
      const range = of('unicode-range');
      const [, file] = r.cssText.match(/url\(["']?([^"')]+)["']?\)/) || [];
      if (file && (!range || holds(range))) faces.push({ css: r.cssText, file, url: new URL(file, sheet.href || document.baseURI).href });
    }
  }
  return faces;
}

/* For the report while it is shown here: fetched from where the page has them. */
const facesHere = (text, mono) => facesFor(text, mono).map((f) => f.css.replace(f.file, f.url)).join('\n');

/* For the file: whole in it. One that cannot be fetched is left out, and the reader's own typeface stands in. */
async function facesInside(text, mono) {
  const inside = async (f) => {
    const got = await fetch(f.url);
    if (!got.ok) throw new Error(String(got.status));
    const data = await got.blob();
    const url = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsDataURL(new Blob([data], { type: 'font/woff2' })); });
    return f.css.replace(f.file, url);
  };
  const css = (await Promise.allSettled(facesFor(text, mono).map(inside))).filter((r) => r.status === 'fulfilled').map((r) => r.value);
  return css.length ? `/* IBM Plex, copyright IBM Corp., under the SIL Open Font License 1.1 (https://openfontlicense.org) */\n${css.join('\n')}\n` : '';
}

/* ---- its window --------------------------------------------------------------------------- */

export function setupReport(app) {
  const $ = (id) => document.getElementById(id);
  const box = $('dsReport');
  const view = $('dsReportView');
  /* on a phone or a tablet a frame's own print would print the page around it: the report is opened by itself */
  const alone = () => window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  let timer = null;
  let turn = 0;
  let fresh = false;      // whether the report in the frame is of the work as it is

  const chosen = () => new Set([...box.querySelectorAll('[data-part]')].filter((c) => c.checked && !c.disabled).map((c) => c.dataset.part));

  /* What there is to have, of this work. */
  function offer() {
    const there = { charts: app.items().some((it) => it.visible && it.D), stats: true, fit: !!app.fitPanel.report(), calc: app.items().some((it) => it.D), sample: !!app.samplePanel.report(), data: !!app.fitPanel.data() || app.items().some((it) => it.data && it.data.length) };
    const none = { fit: 'none yet', sample: 'none drawn', data: 'none', charts: 'nothing drawn', calc: 'nothing to calculate' };
    const before = new Map([...box.querySelectorAll('[data-part]')].map((c) => [c.dataset.part, c.checked]));
    $('dsReportParts').replaceChildren(...PARTS.map(([part, label, on]) => el('label', { class: 'ds-check' },
      el('input', { type: 'checkbox', 'data-part': part, checked: before.get(part) ?? on, disabled: !there[part], 'data-on-change': 'ds:reportPart' }), `${label}${there[part] ? '' : ` (${none[part]})`}`)));
  }

  async function draw() {
    clearTimeout(timer);
    const me = ++turn;
    fresh = false;
    $('dsReportState').textContent = 'Making the report…';
    try {
      const page = await reportPage(app, chosen(), facesHere);
      if (me !== turn || !box.open) return;
      /* the place one was reading at stays */
      const at = view.contentWindow ? view.contentWindow.scrollY : 0;
      await new Promise((resolve) => { view.addEventListener('load', resolve, { once: true }); view.srcdoc = page; });
      if (me !== turn) return;
      if (at) view.contentWindow.scrollTo(0, at);
      fresh = true;
      $('dsReportState').textContent = '';
    } catch (e) {
      if (me === turn) $('dsReportState').textContent = `The report could not be made: ${e.message}.`;
    }
  }
  function soon() { fresh = false; clearTimeout(timer); timer = setTimeout(draw, 400); }
  const whole = () => reportPage(app, chosen(), facesInside);

  async function print() {
    if (alone()) {
      /* the tab is asked for at the press itself: one that comes later is refused */
      const tab = window.open('', '_blank');
      if (!tab) { app.status('The browser did not let a new tab open. Save the report as a web page, and print that.', 'error'); return; }
      tab.location = URL.createObjectURL(new Blob([await whole()], { type: 'text/html' }));
      return;
    }
    if (!fresh) await draw();
    if (!fresh) return;
    view.contentWindow.focus();
    view.contentWindow.print();
  }

  registerActions({
    'ds:report': () => { app.showAbout(); offer(); box.showModal(); $('dsReportPrint').focus({ preventScroll: true }); draw(); },
    'ds:reportPart': draw,
    'ds:reportPrint': print,
    'ds:reportSave': async () => { download(app.fileName('distribution-report.html', 'report'), await whole(), 'text/html;charset=utf-8'); },
  });
  $('dsReportPrint').textContent = alone() ? 'Open it to print or share' : 'Print or save as PDF';
  box.addEventListener('input', (ev) => { if (ev.target.dataset.about) soon(); });
  box.addEventListener('close', () => { turn++; clearTimeout(timer); });
  /* the browser's own command, while the window is open, is for the report in it */
  document.addEventListener('keydown', (ev) => {
    if (!box.open || !(ev.metaKey || ev.ctrlKey) || ev.altKey || ev.shiftKey || ev.key.toLowerCase() !== 'p') return;
    ev.preventDefault();
    print();
  });
  return {
    /** The report as the text of a web page, with the parts asked for or all of them. */
    page: (parts) => reportPage(app, new Set(parts || PARTS.map(([k]) => k)), facesInside),
    /** The report as it stands in its window, for the browser's own Print of the page around it; null while there is none. */
    sheet() {
      const article = box.open && fresh && view.contentDocument && view.contentDocument.querySelector('article');
      if (!article) return null;
      const sheet = el('div', { class: 'ds-paper-report' });
      /* apart from the page's own styles */
      sheet.attachShadow({ mode: 'open' }).append(el('style', { text: STYLE.replace(/:root|\bbody\b/g, ':host') }), document.importNode(article, true));
      return sheet;
    },
    /** Something has come that was still being worked out, a fit or draws: into the report, if it is open. */
    changed() { if (box.open) { offer(); soon(); } },
  };
}

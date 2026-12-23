/*
  dose_coefficients.html: the Help tab.

  The Help's sections in a column beside its text, the one being read marked
  and what its list items name under it, and the box over the list that looks
  through the text: the places it finds are listed where the sections were,
  each to go to, with the words marked where they stand. What is found, and in
  what order, is help-find.js's; this module reads the Help off the page for it
  and shows what comes back.

  Beside its column the text scrolls by itself; in a narrow window the column
  is over the text, stays at the top, and the page scrolls (the stylesheet
  says which: scroller()).
*/
import { $, h, part, state, count } from './ui-base.js';
import { queryTerms, indexOf, findPlaces, matchRanges, bestRange, snippet, pathLine, leadId } from './help-find.js';

const MARK = 'dc-help-find', MARK_AT = 'dc-help-at';
/* What a place is: the Help's blocks, each found as one. */
const PLACES = 'h2, h3, p, li, tr';
const KIND = { H2: 'heading', H3: 'heading', P: 'text', LI: 'item', TR: 'row' };

let sections = null;     // [{ el, link, leads: [{ el, link }] }], in order; made when the tab is first shown
let reading = null;      // the entry marked as the one being read
let index = null;        // the places as help-find.js has them, made when something is first looked for
let placeEls = [];       // each place's element, by the number the index gives it
let found = { hits: [], total: 0, terms: [] };
let at = -1;             // which of the places listed the search stands at
let spyFrame = 0;

const text = () => $('dcHelpText');
const side = () => $('dcHelpSide');
const scroller = () => (getComputedStyle(text()).overflowY === 'visible' ? document.scrollingElement : text());
/** The y from which the text is seen: its own top, or in a narrow window the foot of the column that stays over it. */
const edge = () => (scroller() === text() ? text().getBoundingClientRect().top : (parseFloat(getComputedStyle(side()).top) || 0) + side().offsetHeight);

/** The bold words a list item begins with, or ''. */
function leadOf(li) {
  for (const n of li.childNodes) {
    if (n.nodeType === Node.TEXT_NODE && !n.data.trim()) continue;
    return n.nodeType === Node.ELEMENT_NODE && n.tagName === 'B' ? n.textContent : '';
  }
  return '';
}

/* The sections, from the text's own headings: a link each, to the heading's
   address, so that the browser's Copy link address gives one that opens the
   page there (helpAt); a press follows it within the page. */
function build() {
  if (sections) return;
  sections = [];
  const link = (el, cls, name) => h('a', { href: `#${el.id}`, class: cls, 'data-on-click': 'dc:helpGo' }, name.replace(/\s+/g, ' ').trim());
  const taken = new Set([...text().querySelectorAll('[id]')].map((e) => e.id));
  for (const el of text().querySelectorAll('h3, li')) {
    if (el.tagName === 'H3') { sections.push({ el, link: link(el, 'dc-toc-section', el.textContent), leads: [] }); continue; }
    const lead = leadOf(el), under = sections[sections.length - 1];
    if (!lead || !under || el.parentElement.closest('li')) continue;
    if (!el.id) el.id = leadId(under.el.id, lead, taken);
    under.leads.push({ el, link: link(el, 'dc-toc-lead', lead) });
  }
  $('dcHelpToc').replaceChildren(...sections.flatMap((s) => [s.link, ...s.leads.map((l) => l.link)]));
}

/** What is at a page's y brought to `under` pixels below where the text is first seen. */
function scrollTo(y, under = 8) {
  scroller().scrollTop += y - edge() - under;
}
const topOf = (el) => el.getBoundingClientRect().top;

/** An entry of a list kept in sight in the list, which is moved no further than it takes. */
function inView(el, box) {
  const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
  if (r.top < b.top + 4) box.scrollTop -= b.top + 4 - r.top;
  else if (r.bottom > b.bottom - 4) box.scrollTop += r.bottom - (b.bottom - 4);
}

/* The entry being read: the last section whose heading has come to the top of
   what is seen, or the list item of it that is there; at the end of the text,
   the last section. */
function spy() {
  if (!sections?.length || state.tab !== 'help') return;
  const top = edge() + 16;
  let cur = null;
  for (const s of sections) { if (topOf(s.el) > top) break; cur = s; }
  const sc = scroller();
  if (sc.scrollTop > 0 && sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2) cur = sections[sections.length - 1];
  const lead = cur?.leads.find((l) => { const r = l.el.getBoundingClientRect(); return r.top <= top && r.bottom > top; }) || null;
  for (const s of sections) for (const l of s.leads) l.link.classList.toggle('open', s === cur);
  const now = lead || cur;
  if (now === reading) return;
  reading?.link.removeAttribute('aria-current');
  reading = now;
  if (!now) return;
  now.link.setAttribute('aria-current', 'true');
  if (!$('dcHelpToc').hidden) inView(now.link, $('dcHelpToc'));
}
/* Once a frame at most, while anything of the page is scrolled. */
function spySoon() {
  if (spyFrame || state.tab !== 'help') return;
  spyFrame = requestAnimationFrame(() => { spyFrame = 0; spy(); });
}

/** Whether the Help has a place of this address. */
export function helpHas(id) {
  if (!/^help-[\w-]+$/.test(id || '')) return false;
  build();
  return !!document.getElementById(id) && text().contains(document.getElementById(id));
}
/** The open Help at a place's address. */
export function helpTo(id) {
  if (!helpHas(id)) return;
  scrollTo(topOf(document.getElementById(id)));
  spy();
}

/* A place's text as the page has it: its text nodes one after another, a blank
   put between two cells of a table's row where the markup has none, and where
   each node's text begins in it, by which a place found in the text is found
   again in the page (rangeIn). */
function readPlace(el) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let raw = '', cell = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const c = node.parentElement.closest('td, th');
    if (c !== cell && raw) raw += ' ';
    cell = c;
    nodes.push({ node, from: raw.length });
    raw += node.data;
  }
  return { raw, nodes };
}
/** Characters from to to of a place's text, as a range over the page; null where the page has not that much. */
function rangeIn(place, from, to) {
  const r = document.createRange();
  let begun = false;
  for (const { node, from: start } of place.nodes) {
    const end = start + node.data.length;
    if (!begun && from < end && from >= start) { r.setStart(node, from - start); begun = true; }
    if (begun && to <= end && to >= start) { r.setEnd(node, to - start); return r; }
  }
  return null;
}
/** Part of an entry's text, as help-find.js gives it, as a range over the page. */
const rangeOf = (e, place, [a, b]) => rangeIn(place, e.at[a], e.at[b - 1] + 1);

function makeIndex() {
  if (index) return;
  const places = [];
  placeEls = [];
  for (const el of text().querySelectorAll(PLACES)) {
    // A place within another -- a paragraph in a list item, a list in a table's cell -- is read with the one it is in.
    if (el.parentElement.closest(PLACES)) continue;
    const tag = el.tagName;
    places.push({ kind: KIND[tag], level: tag[0] === 'H' ? Number(tag[1]) : 0, id: el.id, lead: tag === 'LI' ? leadOf(el) : '', raw: readPlace(el).raw });
    placeEls.push(el);
  }
  index = indexOf(places);
}

/** What is typed in the box looked for, and the places that have it listed where the sections were. */
export function helpSearch() {
  build();
  const q = $('dcHelpFind').value, asked = q.trim() !== '', terms = queryTerms(q);
  $('dcHelpToc').hidden = asked;
  $('dcHelpTocToggle').hidden = asked;
  $('dcHelpHits').hidden = !asked;
  at = -1;
  found = { hits: [], total: 0, terms };
  if (terms.length) { makeIndex(); found = { ...findPlaces(index, terms), terms }; }
  const n = found.total;
  $('dcHelpSaid').textContent = !asked ? '' : !terms.length ? 'Two letters or more are looked for.'
    : !n ? `No place in the Help has ${terms.length > 1 ? 'all of these' : 'this'}.`
    : n > found.hits.length ? `${count(n, 'place')}, the first ${found.hits.length} listed.` : `${count(n, 'place')}.`;
  $('dcHelpHits').replaceChildren(...found.hits.map((e, i) => h('a', { class: e.kind === 'heading' ? 'dc-hit section' : 'dc-hit', href: `#${e.id || 'help-top'}`, 'data-on-click': 'dc:helpHit', 'data-i': i },
    h('span', { class: 'dc-hit-path' }, pathLine(e, 'Dose coefficients')),
    // A section found by its own name is said by that name; any other place by its words, those found marked.
    e.kind === 'heading' && e.level > 2 ? null : h('span', { class: 'dc-hit-text' }, snippet(e, terms).map((p) => (p.found ? h('mark', {}, p.text) : p.text))))));
  $('dcHelpHits').scrollTop = 0;
  if (!asked && reading) inView(reading.link, $('dcHelpToc'));
  mark();
}

/* The words found marked where they stand in the places listed, those of the
   place the search stands at more strongly: the CSS Custom Highlight API,
   ranges over the text, which is left as it is. */
function mark() {
  if (typeof Highlight !== 'function' || !globalThis.CSS?.highlights) return;
  const all = new Highlight(), here = new Highlight();
  found.hits.forEach((e, i) => {
    const place = readPlace(placeEls[e.n]);
    for (const m of matchRanges(e.folded, found.terms)) {
      const r = rangeOf(e, place, m);
      if (r) (i === at ? here : all).add(r);
    }
  });
  here.priority = 1;
  if (all.size) CSS.highlights.set(MARK, all); else CSS.highlights.delete(MARK);
  if (here.size) CSS.highlights.set(MARK_AT, here); else CSS.highlights.delete(MARK_AT);
}

/** The i-th of the places listed, gone to: the words found a fifth of the way down what is seen of the text. */
export function helpHit(i) {
  const e = found.hits[i];
  if (!e) return;
  at = i;
  const el = placeEls[e.n], best = bestRange(e.folded, found.terms), range = best && e.kind !== 'heading' ? rangeOf(e, readPlace(el), best) : null;
  if (range) scrollTo(range.getBoundingClientRect().top, Math.min(110, (innerHeight - edge()) / 5));
  else scrollTo(topOf(el));
  const hits = $('dcHelpHits');
  [...hits.children].forEach((a, k) => { if (k === i) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  if (hits.children[i]) inView(hits.children[i], hits);
  mark();
}
/** The keyboard in the box: Enter goes to the next of the places listed and Shift+Enter to the one before, round the ends; Escape empties it. */
export function helpKey(ev) {
  const n = found.hits.length;
  if (ev.key === 'Enter') {
    ev.preventDefault();
    if (n) helpHit(ev.shiftKey ? (at < 0 ? n - 1 : (at - 1 + n) % n) : (at + 1) % n);
  } else if (ev.key === 'Escape' && $('dcHelpFind').value) {
    ev.preventDefault();
    $('dcHelpFind').value = '';
    helpSearch();
  }
}
/** A section of the list gone to; in a narrow window the list is over the text, and shuts. */
export function helpGo(link) {
  const s = sections.flatMap((x) => [x, ...x.leads]).find((x) => x.link === link);
  if (!s) return;
  helpToc(false);
  scrollTo(topOf(s.el));
  spy();
}
/** The list of sections shown, the one being read in sight in it, or put away, where a narrow window has it behind a button. */
export function helpToc(open = !side().classList.contains('toc-open')) {
  side().classList.toggle('toc-open', open);
  $('dcHelpTocToggle').setAttribute('aria-expanded', String(open));
  if (open && reading) inView(reading.link, $('dcHelpToc'));
}

window.addEventListener('scroll', spySoon, { capture: true, passive: true });
window.addEventListener('resize', spySoon);
part({ tab: 'help', draw() { build(); spy(); } });

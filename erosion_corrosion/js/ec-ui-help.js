/* ==========================================================================
   EROSION_CORROSION.HTML: THE HELP

   The Help's sections in a column beside its text, the one being read marked
   among them, and the box above them that looks for words in the text: the
   places it finds are listed where the sections were, each to go to, with
   the words marked where they stand. What is found, and in what order, is
   rtm/js/rtm-help-find.js's, which other pages' Help uses too. The table of
   parameters is written here, from the engine's catalogue.
   ========================================================================== */
/* global RtmHelpFind, StaticRange, Highlight */
(function (F) {
  'use strict';

  const { $, el, C, M, state } = F;
  const PLACES = 'h2, h3, h4, p, li, tr, pre, figure';
  const KIND = { H2: 'heading', H3: 'heading', H4: 'heading', P: 'text', LI: 'item', TR: 'row', PRE: 'code', FIGURE: 'text' };

  let heads = [];
  let reading = null;
  let places = [];
  let index = null;
  let frame = 0;
  let found = { hits: [], total: 0, terms: [] };
  let at = -1;

  const text = () => $('ecHelpText');
  const within = (ev) => !(ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button);   // not to be opened elsewhere

  /** Every parameter: its names, its default and what it does. */
  function buildHelp() {
    const name = (where, t) => t && el('small', {}, `${where} `, el('code', { text: t }));
    $('ecParamRef').replaceChildren(...M.GROUPS.flatMap((g) => {
      const items = M.PARAMS.filter((d) => d.group === g.id);
      return !items.length ? [] : [el('table', { class: 'ec-ref ec-params' }, el('caption', { text: g.label }),
        el('thead', {}, el('tr', {}, ['Parameter', 'Default', 'What it does'].map((t) => el('th', { scope: 'col', text: t })))),
        el('tbody', {}, items.map((d) => el('tr', {}, el('th', { scope: 'row' }, el('button', { type: 'button', class: 'ec-link', text: d.label, on: { click: () => F.toParam(d.key) } }), name('Excel', d.xl), name('Python', d.py)),
          el('td', { text: C.withUnit(d.key, d.def) }), el('td', { text: d.desc || '' })))))];
    }));
  }

  function build() {
    if (heads.length) return;
    heads = [...text().querySelectorAll('h3[id], h4[id]')].map((h) => ({ h, link: el('a', { href: `#${h.id}`, class: h.tagName === 'H3' ? 'lvl3' : 'lvl4', text: h.textContent.replace(/\s+/g, ' ').trim(), on: { click: (ev) => { if (!within(ev)) return; ev.preventDefault(); openList(false); goTo(h); } } }) }));
    $('ecHelpToc').replaceChildren(...heads.map((q) => q.link));
    text().addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; spy(); }); }, { passive: true });
  }

  function goTo(place, under = 6) {
    text().scrollTop += place.getBoundingClientRect().top - text().getBoundingClientRect().top - under;
    spy();
  }

  /** An entry of a list brought into sight, the list moved no further than it takes. */
  function inView(entry, list) {
    const b = list.getBoundingClientRect();
    const r = entry.getBoundingClientRect();
    if (r.top < b.top + 4) list.scrollTop -= b.top + 4 - r.top; else if (r.bottom > b.bottom - 4) list.scrollTop += r.bottom - b.bottom + 4;
  }

  /** The section being read: the last whose heading has reached the top. */
  function spy() {
    if (!heads.length || state.tab !== 'help') return;
    const t = text();
    const top = t.getBoundingClientRect().top + 14;
    let cur = heads[0];
    for (const q of heads) { if (q.h.getBoundingClientRect().top > top) break; cur = q; }
    if (t.scrollTop > 0 && t.scrollTop + t.clientHeight >= t.scrollHeight - 2) cur = heads[heads.length - 1];
    if (cur === reading) return;
    if (reading) reading.link.removeAttribute('aria-current');
    reading = cur;
    cur.link.setAttribute('aria-current', 'true');
    if (!$('ecHelpToc').hidden) inView(cur.link, $('ecHelpToc'));
  }

  /** The Help open at a place of it, by its name. */
  function helpAt(id) {
    const h = id && $(id);
    if (!h || !text().contains(h)) return;
    F.showTab('help');
    goTo(h);
  }

  /* A place's text as the page has it, with a blank between two cells of a
     row, and where each of its text nodes begins in it. */
  function read(place) {
    const walker = document.createTreeWalker(place, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let raw = '';
    let cell = null;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const c = node.parentElement.closest('td, th');
      if (c !== cell && raw) raw += ' ';
      cell = c;
      nodes.push({ node, from: raw.length });
      raw += node.data;
    }
    return { raw, nodes };
  }

  /** The characters from a to b of a place, as a range that stays as it is
      made: a live one is gone through at every change of the page. */
  function rangeIn(nodes, a, b) {
    let first = null;
    for (const { node, from } of nodes) {
      const end = from + node.data.length;
      if (!first && a >= from && a < end) first = { startContainer: node, startOffset: a - from };
      if (first && b <= end) return new StaticRange({ ...first, endContainer: node, endOffset: b - from });
    }
    return null;
  }

  function search() {
    const q = $('ecHelpFind').value;
    const asked = q.trim() !== '';
    const terms = RtmHelpFind.queryTerms(q);
    if (terms.length && !index) {
      places = [...text().querySelectorAll(PLACES)].filter((p) => !p.parentElement.closest(PLACES));
      index = RtmHelpFind.indexOf(places.map((p) => ({ kind: KIND[p.tagName], level: p.tagName[0] === 'H' ? Number(p.tagName[1]) : 0, id: p.id || '', raw: read(p).raw })));
    }
    found = terms.length ? { ...RtmHelpFind.findPlaces(index, terms), terms } : { hits: [], total: 0, terms };
    at = -1;
    $('ecHelpSide').classList.toggle('asked', asked);
    $('ecHelpToc').hidden = asked;
    $('ecHelpHits').hidden = !asked;
    const n = found.total;
    $('ecHelpSaid').textContent = !asked ? '' : !terms.length ? 'Two letters or more are looked for.' : !n ? `No place in the Help has ${terms.length > 1 ? 'all of these' : 'this'}.`
      : n > found.hits.length ? `${n} places, the first ${found.hits.length} listed.` : `${n} place${n === 1 ? '' : 's'}.`;
    $('ecHelpHits').replaceChildren(...found.hits.map((e, i) => el('a', { href: `#${e.id || ''}`, class: 'ec-help-hit', on: { click: (ev) => { if (!within(ev)) return; ev.preventDefault(); goHit(i); } } },
      el('span', { class: 'ec-help-path', text: RtmHelpFind.pathLine(e, 'Help') }),
      e.kind !== 'heading' && el('span', {}, RtmHelpFind.snippet(e, terms).map((part) => (part.found ? el('mark', { text: part.text }) : part.text))))));
    $('ecHelpHits').scrollTop = 0;
    mark();
  }

  function mark() {
    if (typeof Highlight !== 'function' || !window.CSS || !CSS.highlights) return;
    const all = new Highlight();
    const here = new Highlight();
    found.hits.forEach((e, i) => {
      const { nodes } = read(places[e.n]);
      for (const [a, b] of RtmHelpFind.matchRanges(e.folded, found.terms)) { const r = rangeIn(nodes, e.at[a], e.at[b - 1] + 1); if (r) (i === at ? here : all).add(r); }
    });
    here.priority = 1;
    for (const [name, h] of [['ec-found', all], ['ec-found-here', here]]) if (h.size) CSS.highlights.set(name, h); else CSS.highlights.delete(name);
  }

  function goHit(i) {
    const e = found.hits[i];
    const list = $('ecHelpHits');
    if (!e) return;
    at = i;
    goTo(places[e.n], e.kind === 'heading' ? 6 : Math.min(120, text().clientHeight / 4));
    [...list.children].forEach((a, k) => { if (k === i) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    inView(list.children[i], list);
    mark();
  }

  /** On a narrow screen the sections are listed when they are asked for. */
  function openList(open) {
    $('ecHelpSide').classList.toggle('open', open);
    $('ecHelpList').setAttribute('aria-expanded', String(open));
  }

  $('ecHelpFind').addEventListener('input', search);
  $('ecHelpFind').addEventListener('keydown', (ev) => {
    const n = found.hits.length;
    if (ev.key === 'Enter' && !ev.isComposing && !ev.metaKey && !ev.ctrlKey && n) { ev.preventDefault(); goHit(at < 0 ? (ev.shiftKey ? n - 1 : 0) : (at + (ev.shiftKey ? n - 1 : 1)) % n); }
    if (ev.key === 'Escape' && $('ecHelpFind').value) { ev.preventDefault(); $('ecHelpFind').value = ''; search(); }
  });
  $('ecHelpList').addEventListener('click', () => openList(!$('ecHelpSide').classList.contains('open')));
  text().addEventListener('click', (ev) => {   // a link from one place of the Help to another
    const a = ev.target.closest('a[href^="#"]');
    if (!a || !within(ev)) return;
    ev.preventDefault();
    helpAt(a.getAttribute('href').slice(1));
  });

  Object.assign(F, { buildHelp, helpAt, drawHelp: () => { build(); spy(); } });
}(window.EC));

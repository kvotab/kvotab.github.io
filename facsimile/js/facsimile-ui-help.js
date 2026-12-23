/* ==========================================================================
   FACSIMILE.HTML: THE HELP TAB

   The Help's sections listed in a column beside its text, the one being read
   marked among them, and the box over the list that looks through the text:
   the places it finds are listed where the sections were, each to go to,
   with the words marked where they stand. What is found, and in what order,
   is rtm-help-find.js's, which rtm.html's Help uses too; this file reads the
   Help off the page for it and shows what comes back.
   ========================================================================== */
/* global registerActions, RtmHelpFind */
(function (ui) {
  'use strict';

  const { $ } = ui;

  const MARK = 'fac-help-find', MARK_AT = 'fac-help-at';
  /** What a place is: the Help's blocks, each found as one. */
  const PLACES = 'h2, h3, h4, p, li, tr, pre';
  const KIND = { H2: 'heading', H3: 'heading', H4: 'heading', P: 'text', LI: 'item', TR: 'row', PRE: 'code' };

  let heads = [];           // the sections, in order: [{ el, link }]
  let reading = null;       // the one marked as being read
  let index = null;         // the places as RtmHelpFind has them, made when something is first looked for
  let placeEls = [];        // each place's element, by the number the index gives it
  let found = { hits: [], total: 0, terms: [] };
  let at = -1;              // which of the places listed the search stands at
  let frame = 0;

  const article = () => $('facHelpText');
  const visible = () => !$('pane-help').hidden;

  /**
   * The list of the sections, from the text's own headings: a link each, to
   * the heading's address, so that the browser's Copy link address gives one
   * that opens the page there (atStart). A press goes there within the page.
   */
  function build() {
    if (heads.length) return;
    heads = [...article().querySelectorAll('h3, h4')].map((el) => {
      const a = document.createElement('a');
      a.href = `#${el.id}`;
      a.className = el.tagName === 'H3' ? 'lvl3' : 'lvl4';
      a.textContent = el.textContent.replace(/\s+/g, ' ').trim();
      a.dataset.onClick = 'fac:helpGo';
      return { el, link: a };
    });
    $('facHelpToc').replaceChildren(...heads.map((h) => h.link));
    article().addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; spy(); }); }, { passive: true });
  }

  /** The text moved until a place of it is so far under its top edge. */
  function goTo(el, under = 6) {
    const art = article();
    art.scrollTop += el.getBoundingClientRect().top - art.getBoundingClientRect().top - under;
  }

  /** An entry of a list kept in sight in it, the list moved no further than it takes. */
  function inView(el, box) {
    const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (r.top < b.top + 4) box.scrollTop -= b.top + 4 - r.top;
    else if (r.bottom > b.bottom - 4) box.scrollTop += r.bottom - (b.bottom - 4);
  }

  /** The section being read: the last whose heading has reached the top of what is seen, the first until one has; at the text's end, the last. */
  function spy() {
    if (!heads.length || !visible()) return;
    const art = article();
    const top = art.getBoundingClientRect().top + 14;
    let cur = heads[0];
    for (const h of heads) {
      if (h.el.getBoundingClientRect().top > top) break;
      cur = h;
    }
    if (art.scrollTop > 0 && art.scrollTop + art.clientHeight >= art.scrollHeight - 2) cur = heads[heads.length - 1];
    if (cur === reading) return;
    if (reading) reading.link.removeAttribute('aria-current');
    reading = cur;
    cur.link.setAttribute('aria-current', 'true');
    if (!$('facHelpToc').hidden) inView(cur.link, $('facHelpToc'));
  }

  /** A place of the Help by its name in an address, shown: the Help tab, there. A name that is none of the Help's does nothing. */
  function helpAt(id) {
    const el = document.getElementById(id);
    if (!el || !article().contains(el)) return;
    ui.showTab('help');
    goTo(el);
    spy();
  }

  /*
    A PLACE'S TEXT, AS THE PAGE HAS IT: its text nodes one after another, a
    blank put between two cells of a table's row where the markup has none,
    and where each node's text begins in it, by which what is found in the
    text is found again on the page (rangeIn).
  */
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
  /** Characters from to to of a place's text on the page: a static range, which costs nothing as other parts of the page change. */
  function rangeIn(place, from, to) {
    let first = null;
    for (const { node, from: start } of place.nodes) {
      const end = start + node.data.length;
      if (!first && from < end && from >= start) first = { startContainer: node, startOffset: from - start };
      if (first && to <= end && to >= start) return new StaticRange({ ...first, endContainer: node, endOffset: to - start });
    }
    return null;
  }

  /** Every place of the Help, given to the rules: made once, when something is first looked for. */
  function makeIndex() {
    if (index) return;
    // A place within another -- a paragraph in a list item -- is read with the one it is in.
    placeEls = [...article().querySelectorAll(PLACES)].filter((el) => !el.parentElement.closest(PLACES));
    index = RtmHelpFind.indexOf(placeEls.map((el) => ({
      kind: KIND[el.tagName], level: el.tagName[0] === 'H' ? Number(el.tagName[1]) : 0, id: el.id || '', raw: readPlace(el).raw,
    })));
  }

  const node = (tag, className, ...inside) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    el.append(...inside);
    return el;
  };

  /** What is typed in the box looked for, and the places that have it listed where the sections were. */
  function search() {
    build();
    const q = $('facHelpFind').value;
    const asked = q.trim() !== '';
    const terms = RtmHelpFind.queryTerms(q);
    $('facHelpSide').classList.toggle('asked', asked);
    $('facHelpToc').hidden = asked;
    $('facHelpTocToggle').hidden = asked;
    $('facHelpHits').hidden = !asked;
    at = -1;
    if (asked && terms.length) makeIndex();
    found = asked && terms.length ? { ...RtmHelpFind.findPlaces(index, terms), terms } : { hits: [], total: 0, terms };
    const n = found.total;
    $('facHelpSaid').textContent = !asked ? ''
      : !terms.length ? 'Two letters or more are looked for.'
        : !n ? `No place in the Help has ${terms.length > 1 ? 'all of these' : 'this'}.`
          : n > found.hits.length ? `${n.toLocaleString()} places, the first ${found.hits.length} listed.`
            : `${n} place${n === 1 ? '' : 's'}.`;
    $('facHelpHits').replaceChildren(...found.hits.map((e, i) => {
      const a = node('a', e.kind === 'heading' ? 'fac-help-hit head' : 'fac-help-hit', node('span', 'fac-help-path', RtmHelpFind.pathLine(e, 'Help')));
      a.href = `#${e.id || 'help-about'}`;
      a.dataset.onClick = 'fac:helpHit';
      a.dataset.i = String(i);
      // A section found by its own name is said by that name; any other place by its words, those found marked.
      if (e.kind !== 'heading') {
        a.append(node('span', 'fac-help-snip', ...RtmHelpFind.snippet(e, terms).map((part) => (part.found ? node('mark', '', part.text) : part.text))));
      }
      return a;
    }));
    $('facHelpHits').scrollTop = 0;
    if (!asked && reading) inView(reading.link, $('facHelpToc'));
    mark();
  }

  /** The words found, marked where they stand in the places listed, those of the place gone to more strongly. */
  function mark() {
    if (typeof Highlight !== 'function' || !window.CSS || !CSS.highlights) return;
    const all = new Highlight(), here = new Highlight();
    found.hits.forEach((e, i) => {
      const place = readPlace(placeEls[e.n]);
      for (const [a, b] of RtmHelpFind.matchRanges(e.folded, found.terms)) {
        const r = rangeIn(place, e.at[a], e.at[b - 1] + 1);
        if (r) (i === at ? here : all).add(r);
      }
    });
    here.priority = 1;
    if (all.size) CSS.highlights.set(MARK, all); else CSS.highlights.delete(MARK);
    if (here.size) CSS.highlights.set(MARK_AT, here); else CSS.highlights.delete(MARK_AT);
  }

  /** The i-th of the places listed, gone to, and marked in the list. */
  function goHit(i) {
    const e = found.hits[i];
    if (!e) return;
    at = i;
    goTo(placeEls[e.n], e.kind === 'heading' ? 6 : Math.min(120, article().clientHeight / 4));
    const hits = $('facHelpHits');
    [...hits.children].forEach((a, k) => { if (k === i) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    inView(hits.children[i], hits);
    mark();
  }
  /** The next of the places listed, or the one before, round the ends of the list. */
  function step(by) {
    const n = found.hits.length;
    if (n) goHit(at < 0 ? (by > 0 ? 0 : n - 1) : (at + by + n) % n);
  }

  /** A link followed within the page, unless it is being opened elsewhere: in a new tab, a new window. */
  const within = (ev) => !(ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button);
  const openToc = (open) => {
    $('facHelpSide').classList.toggle('toc-open', open);
    $('facHelpTocToggle').setAttribute('aria-expanded', String(open));
  };

  registerActions({
    'fac:helpGo': (ev, el) => {
      if (!within(ev)) return;
      ev.preventDefault();
      const head = heads.find((h) => h.link === el);
      if (!head) return;
      // In a narrow window the list is over the text: shut again, so that the section is seen.
      openToc(false);
      goTo(head.el);
      spy();
    },
    'fac:helpHit': (ev, el) => { if (!within(ev)) return; ev.preventDefault(); goHit(Number(el.dataset.i)); },
    'fac:helpTyped': () => search(),
    'fac:helpKey': (ev) => {
      if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); step(ev.shiftKey ? -1 : 1); }
      if (ev.key === 'Escape' && $('facHelpFind').value) { ev.preventDefault(); $('facHelpFind').value = ''; search(); }
    },
    'fac:helpToc': () => openToc(!$('facHelpSide').classList.contains('toc-open')),
  });

  ui.TABS.help = () => { build(); spy(); };
  /** The keyboard in the box, on the Help tab. */
  ui.helpFocus = () => {
    ui.showTab('help');
    $('facHelpFind').focus({ preventScroll: true });
    $('facHelpFind').select();
  };

  ui.addTopics({
    'help:search': {
      kicker: 'Help', title: 'Searching the Help',
      lead: 'What is typed is looked for in every paragraph, list item, table row, listing and heading.',
      sections: [
        { heading: 'What is found', list: [
          'Part of a word finds the word; capitals and accents make no difference, and a small digit is a digit: `h2o` finds H₂O',
          'Several words must all be in one place, in any order',
          'Words between double quotes are looked for as they stand: `"relative humidity"`',
        ] },
        { heading: 'Going there', text: 'Press a place in the list, or Enter for the next and Shift+Enter for the one before. Esc empties the box and brings the sections back.' },
      ],
    },
  });

  // An address that names a place of the Help opens the page there, whichever tab was open last.
  const asked = () => { if (location.hash.length > 1) helpAt(location.hash.slice(1)); };
  ui.atStart(asked);
  window.addEventListener('hashchange', asked);
}(window.FacsimileUI));

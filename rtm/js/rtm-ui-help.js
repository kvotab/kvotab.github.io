/* ==========================================================================
   RTM.HTML, THE PAGE: THE HELP TAB

   The Help's sections listed in a column beside its text, the section being
   read marked among them, and the box over the list that looks through the
   text: the places it finds are listed where the sections were, each to go
   to, with the words marked where they stand. What is found, and in what
   order, is rtm-help-find.js's; this file reads the Help off the page for
   it and shows what comes back.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, state, TABS,
    // rtm-ui-panel.js
    showTab,
  } = ui;

  const MARK = 'rtm-help-find';
  const MARK_AT = 'rtm-help-at';
  /** What a place is: the Help's blocks, each found as one. */
  const PLACES = 'h2, h3, h4, p, li, tr, pre';
  const KIND = { H2: 'heading', H3: 'heading', H4: 'heading', P: 'text', LI: 'item', TR: 'row', PRE: 'code' };

  let built = false;
  let heads = [];           // the sections, in order: [{ el, link }]
  let reading = null;       // the section marked as the one being read
  let index = null;         // the places as RtmHelpFind has them, made when something is first looked for
  let placeEls = [];        // each place's element, by the number the index gives it
  let found = { hits: [], total: 0, terms: [] };
  let at = -1;              // which of the places listed the search stands at
  let spyFrame = 0;

  const article = () => $('rtmHelpText');

  /*
    THE SECTIONS, from the text's own headings: a link each, to the heading's
    address -- so that the browser's Copy link address gives one that opens
    the page on that section (helpAt) -- which a press follows within the
    page, the address left as it is.
  */
  function build() {
    if (built) return;
    built = true;
    const frag = document.createDocumentFragment();
    let unnamed = 0;
    for (const el of article().querySelectorAll('h3, h4')) {
      // A heading without a name of its own is given one for the visit: the list has to be able to go to it.
      if (!el.id) { unnamed += 1; el.id = `help-section-${unnamed}`; }
      const a = document.createElement('a');
      a.href = `#${el.id}`;
      a.className = el.tagName === 'H3' ? 'lvl3' : 'lvl4';
      a.textContent = el.textContent.replace(/\s+/g, ' ').trim();
      a.dataset.onClick = 'rtm:helpGo';
      frag.append(a);
      heads.push({ el, link: a });
    }
    $('rtmHelpToc').replaceChildren(frag);
    article().addEventListener('scroll', spySoon, { passive: true });
  }

  /** An element of the text brought to the top of what is seen of it, `under` pixels down. */
  function goTo(el, under = 6) {
    const art = article();
    art.scrollTop += el.getBoundingClientRect().top - art.getBoundingClientRect().top - under;
  }

  /** An entry of a list kept in sight in the list, which is moved no further than it takes. */
  function inView(el, box) {
    const b = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.top < b.top + 4) box.scrollTop -= b.top + 4 - r.top;
    else if (r.bottom > b.bottom - 4) box.scrollTop += r.bottom - (b.bottom - 4);
  }

  /** Once a frame at most, while the text is scrolled. */
  function spySoon() {
    if (spyFrame) return;
    spyFrame = requestAnimationFrame(() => { spyFrame = 0; spy(); });
  }

  /** The section being read: the last whose heading has reached the top of what is seen; at the text's end, the last. */
  function spy() {
    const art = article();
    if (!heads.length || !art || art.offsetParent === null) return;
    const top = art.getBoundingClientRect().top + 14;
    let cur = null;
    for (const h of heads) {
      if (h.el.getBoundingClientRect().top > top) break;
      cur = h;
    }
    if (art.scrollTop > 0 && art.scrollTop + art.clientHeight >= art.scrollHeight - 2) cur = heads[heads.length - 1];
    if (cur === reading) return;
    if (reading) reading.link.removeAttribute('aria-current');
    reading = cur;
    if (!cur) return;
    cur.link.setAttribute('aria-current', 'true');
    if (!$('rtmHelpToc').hidden) inView(cur.link, $('rtmHelpToc'));
  }

  /**
   * A section by its name in an address, shown: the Help tab, at that
   * heading. Whether the name is one of the Help's.
   */
  function helpAt(id) {
    const el = id && /^[\w-]+$/.test(id) ? document.getElementById(id) : null;
    if (!el || !article() || !article().contains(el)) return false;
    if (state.tab !== 'help') showTab('help');
    build();
    goTo(el);
    spy();
    return true;
  }

  /*
    A PLACE'S TEXT, AS THE PAGE HAS IT: its text nodes one after another, a
    blank put between two cells of a table's row where the markup has none
    -- <td>ADVECTION</td><td>The water's speed</td> would otherwise read
    ADVECTIONThe -- and where each node's text begins in it, by which a
    place found in the text is found again in the page (rangeIn).
  */
  function readPlace(el) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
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

  /**
   * Characters from to to of a place's text, as a range over the page; null
   * where the page has not that much. A StaticRange, as the marks in the
   * model text are (rtm-ui-run.js textRange).
   */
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
    const places = [];
    placeEls = [];
    for (const el of article().querySelectorAll(PLACES)) {
      // A place within another -- a paragraph in a list item, a listing in a table's cell -- is read with the one it is in.
      if (el.parentElement.closest(PLACES)) continue;
      const tag = el.tagName;
      places.push({ kind: KIND[tag], level: tag[0] === 'H' ? Number(tag[1]) : 0, id: el.id || '', raw: readPlace(el).raw });
      placeEls.push(el);
    }
    index = RtmHelpFind.indexOf(places);
  }

  /** What is typed in the box looked for, and the places that have it listed where the sections were. */
  function search() {
    build();
    const q = $('rtmHelpFind').value;
    const asked = q.trim() !== '';
    const terms = RtmHelpFind.queryTerms(q);
    $('rtmHelpSide').classList.toggle('asked', asked);
    $('rtmHelpToc').hidden = asked;
    $('rtmHelpTocToggle').hidden = asked;
    $('rtmHelpHits').hidden = !asked;
    at = -1;
    found = { hits: [], total: 0, terms };
    const said = $('rtmHelpSaid');
    if (!asked) {
      said.textContent = '';
      $('rtmHelpHits').replaceChildren();
      mark();
      if (reading) inView(reading.link, $('rtmHelpToc'));
      return;
    }
    if (terms.length) {
      makeIndex();
      found = { ...RtmHelpFind.findPlaces(index, terms), terms };
    }
    const n = found.total;
    if (!terms.length) said.textContent = 'Two letters or more are looked for.';
    else if (!n) said.textContent = terms.length > 1 ? 'No place in the Help has all of these.' : 'No place in the Help has this.';
    else if (n > found.hits.length) said.textContent = `${n.toLocaleString()} places, the first ${found.hits.length} listed.`;
    else said.textContent = `${n} place${n === 1 ? '' : 's'}.`;
    const title = article().querySelector('h2');
    $('rtmHelpHits').replaceChildren(...found.hits.map((e, i) => {
      const a = document.createElement('a');
      a.className = e.kind === 'heading' ? 'rtm-help-hit head' : 'rtm-help-hit';
      a.href = `#${e.id || 'help-top'}`;
      a.dataset.onClick = 'rtm:helpHit';
      a.dataset.i = String(i);
      const path = document.createElement('span');
      path.className = 'rtm-help-path';
      path.textContent = RtmHelpFind.pathLine(e, title ? title.textContent.trim() : 'Help');
      a.append(path);
      // A section found by its own name is said by that name; any other place by its words, those found marked.
      if (e.kind !== 'heading' || e.level < 3) {
        const snip = document.createElement('span');
        snip.className = 'rtm-help-snip';
        for (const part of RtmHelpFind.snippet(e, terms)) {
          if (!part.found) { snip.append(part.text); continue; }
          const m = document.createElement('mark');
          m.textContent = part.text;
          snip.append(m);
        }
        a.append(snip);
      }
      return a;
    }));
    $('rtmHelpHits').scrollTop = 0;
    mark();
  }

  /**
   * The words found, marked where they stand in the places listed -- those of
   * the place the search stands at more strongly -- through the CSS Custom
   * Highlight API: ranges over the text, which is left as it is.
   */
  function mark() {
    if (typeof Highlight !== 'function' || typeof CSS === 'undefined' || !CSS.highlights) return;
    const all = new Highlight();
    const here = new Highlight();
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

  /** The i-th of the places listed, gone to: a quarter of the way down what is seen of the text, and marked in the list. */
  function goHit(i) {
    const e = found.hits[i];
    if (!e) return;
    at = i;
    const art = article();
    goTo(placeEls[e.n], e.kind === 'heading' ? 6 : Math.min(120, art.clientHeight / 4));
    const hits = $('rtmHelpHits');
    [...hits.children].forEach((a, k) => {
      if (k === i) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
    if (hits.children[i]) inView(hits.children[i], hits);
    mark();
  }

  /** The next of the places listed, or the one before, round the ends of the list. */
  function step(by) {
    const n = found.hits.length;
    if (!n) return;
    goHit(at < 0 ? (by > 0 ? 0 : n - 1) : (at + by + n) % n);
  }

  /** The keyboard in the box, on the Help tab. */
  function helpFocus() {
    if (state.tab !== 'help') showTab('help');
    const box = $('rtmHelpFind');
    box.focus({ preventScroll: true });
    box.select();
  }

  /** A link of the page's own followed within the page, unless it is being opened elsewhere: in a new tab, a new window. */
  const here = (ev) => !(ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button);

  // Shown: the sections made of the headings the first time, and the one being read marked.
  TABS.help = { plots: false, show: () => { build(); spy(); } };

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'rtm:helpGo': (ev, el) => {
      if (!here(ev)) return;
      ev.preventDefault();
      const head = heads.find((h) => h.link === el);
      if (!head) return;
      goTo(head.el);
      spy();
      // In a narrow window the list is over the text: shut again, so that the section is seen.
      $('rtmHelpSide').classList.remove('toc-open');
      $('rtmHelpTocToggle').setAttribute('aria-expanded', 'false');
    },
    'rtm:helpHit': (ev, el) => {
      if (!here(ev)) return;
      ev.preventDefault();
      goHit(Number(el.dataset.i));
    },
    'rtm:helpTyped': () => search(),
    'rtm:helpKey': (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        step(ev.shiftKey ? -1 : 1);
      } else if (ev.key === 'Escape' && $('rtmHelpFind').value) {
        ev.preventDefault();
        $('rtmHelpFind').value = '';
        search();
      }
    },
    'rtm:helpToc': () => {
      const open = $('rtmHelpSide').classList.toggle('toc-open');
      $('rtmHelpTocToggle').setAttribute('aria-expanded', String(open));
    },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    helpAt, helpFocus,
  });
}(RtmUI));

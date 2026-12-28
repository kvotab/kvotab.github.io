/* ==========================================================================
   RTM.HTML, THE PAGE: THE HELP TAB

   The Help's parts listed in a column beside its text, the one being read
   open with its sections and the section being read marked, and the box over
   the list that looks through the text and the (i) panels: the places it
   finds are listed where the sections were, each to go to, with the words
   marked where they stand. What is found, and in what order, is
   rtm-help-find.js's; this file reads the Help off the page for it and shows
   what comes back.

   The text itself is rtm.html's. What this file does to it, the first time
   it is shown: the tables that are the page's own data are filled
   (rtm-help-tables.js), and a model text marked data-try gets a button that
   puts it in the page. A link in the text to another section is followed
   within the page, and the way back is offered over the list.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, state, TABS, notice, noNotice,
    // rtm-ui-topics.js
    TOPICS,
    // rtm-ui-panel.js
    showTab,
    // rtm-ui-text.js
    EXAMPLES, takeText,
    // rtm-ui-gallery.js
    openExample,
  } = ui;

  const MARK = 'rtm-help-find';
  const MARK_AT = 'rtm-help-at';
  /** What a place is: the Help's blocks, each found as one. */
  const PLACES = 'h2, h3, h4, p, li, dl > div, tr, pre, figcaption';
  const KIND = { H2: 'heading', H3: 'heading', H4: 'heading', P: 'text', LI: 'item', DIV: 'item', TR: 'row', PRE: 'code', FIGCAPTION: 'text' };

  let built = false;
  let heads = [];           // the parts and their sections, in order: [{ el, link, group }]
  let openGroup = null;     // the part whose sections are listed: { link, list }
  let backs = [];           // where links in the text were followed from, the latest last: [{ el, under, name }]
  let reading = null;       // the section marked as the one being read
  let index = null;         // the places as RtmHelpFind has them, made when something is first looked for
  let placeEls = [];        // each place's element, by the number the index gives it
  let found = { hits: [], total: 0, terms: [] };
  let at = -1;              // which of the places listed the search stands at
  let spyFrame = 0;

  const article = () => $('rtmHelpText');

  /** What a heading reads as. */
  const words = (el) => el.textContent.replace(/\s+/g, ' ').trim();
  /** The Help's level of a heading: 1 its title, 2 a part, 3 and 4 the sections in it. */
  const levelOf = (el) => (el.tagName === 'H2' ? (el.classList.contains('rtm-help-part') ? 2 : 1) : Number(el.tagName[1]));

  /*
    THE CONTENTS, from the text's own headings: the parts, and under each the
    sections in it, a link each, to the heading's address -- so that the
    browser's Copy link address gives one that opens the page on that section
    (helpAt) -- which a press follows within the page, the address left as it
    is. The part being read is open, the others are their names alone.
  */
  function build() {
    if (built) return;
    built = true;
    fill();
    const frag = document.createDocumentFragment();
    let unnamed = 0;
    let group = null;
    for (const el of article().querySelectorAll('h2.rtm-help-part, h3, h4')) {
      // A heading without a name of its own is given one for the visit: the list has to be able to go to it.
      if (!el.id) { unnamed += 1; el.id = `help-section-${unnamed}`; }
      const level = levelOf(el);
      const a = document.createElement('a');
      a.href = `#${el.id}`;
      a.className = `lvl${level}`;
      a.textContent = words(el);
      a.dataset.onClick = 'rtm:helpGo';
      if (level === 2) {
        const list = document.createElement('div');
        list.className = 'rtm-help-list';
        list.hidden = true;
        a.setAttribute('aria-expanded', 'false');
        frag.append(a, list);
        group = { link: a, list };
      } else {
        (group ? group.list : frag).append(a);
      }
      heads.push({ el, link: a, group });
    }
    $('rtmHelpToc').replaceChildren(frag);
    article().addEventListener('scroll', spySoon, { passive: true });
  }

  /** A part's sections shown under its name, and those of the others put away. */
  function openPart(group) {
    if (group === openGroup) return;
    for (const [g, on] of [[openGroup, false], [group, true]]) {
      if (!g) continue;
      g.list.hidden = !on;
      g.link.setAttribute('aria-expanded', String(on));
    }
    openGroup = group;
  }

  /*
    WHAT THE PAGE'S OWN TABLES SAY, put into the text: a setting's unit and
    default in the row it has (data-setting), and the rows of the tables that
    are the solver's settings and the examples (data-help-fill). And a button
    on each whole model text (data-try).
  */
  function fill() {
    const art = article();
    const cell = (content, cls) => {
      const td = document.createElement('td');
      if (cls) td.className = cls;
      td.append(content);
      return td;
    };
    for (const row of art.querySelectorAll('tr[data-setting]')) {
      const f = RtmHelpTables.settingFacts(row.dataset.setting, RtmModel.SETTINGS);
      if (f) row.cells[0].after(cell(f.unit, 'rtm-help-unit'), cell(f.def, 'rtm-help-def'));
    }
    const fillers = {
      solver(body) {
        const keys = [...document.querySelectorAll('#sec-solver [data-info-key^="set:"]')].map((el) => el.dataset.infoKey);
        body.append(...RtmHelpTables.solverRows(keys, TOPICS).map((r) => {
          const tr = document.createElement('tr');
          tr.append(cell(pressed(r.name, 'rtm:helpPanel', { key: r.key })), cell(r.def, 'rtm-help-def'), cell(r.allowed), cell(r.says));
          return tr;
        }));
      },
      examples(body) {
        for (const g of RtmHelpTables.exampleRows(EXAMPLES)) {
          g.items.forEach((e, i) => {
            const tr = document.createElement('tr');
            tr.append(cell(i ? '' : g.group, 'rtm-help-def'), cell(pressed(e.label, 'rtm:helpExample', { id: e.id })), cell(e.card));
            body.append(tr);
          });
        }
      },
    };
    for (const body of art.querySelectorAll('tbody[data-help-fill]')) {
      const f = fillers[body.dataset.helpFill];
      if (f) f(body);
    }
    for (const pre of art.querySelectorAll('pre[data-try]')) {
      const box = document.createElement('div');
      box.className = 'rtm-help-try';
      pre.before(box);
      box.append(pre, pressed('Put it in the page', 'rtm:helpTry', {}, 'rtm-btn secondary small'));
    }
  }

  /** A button in the text. */
  function pressed(word, action, data, cls = 'rtm-more') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = word;
    b.dataset.onClick = action;
    Object.assign(b.dataset, data);
    return b;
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
    openPart(cur ? cur.group : null);
    if (!cur) return;
    cur.link.setAttribute('aria-current', 'true');
    if (!$('rtmHelpToc').hidden) inView(cur.link, $('rtmHelpToc'));
  }

  /* ---------------------------------------------------------------------
     The way back
     --------------------------------------------------------------------- */

  /** Where the reader is, before a link takes them elsewhere: the thing pressed, or the first place in sight, and how far down it stands. */
  function goFrom(el) {
    const top = article().getBoundingClientRect().top;
    const from = el || [...article().children].find((x) => x.getBoundingClientRect().bottom > top + 20);
    if (!from) return;
    backs.push({ el: from, under: from.getBoundingClientRect().top - top, name: reading ? words(reading.el) : 'the beginning' });
    if (backs.length > 50) backs.shift();
    showBack();
  }

  function showBack() {
    const b = $('rtmHelpBack');
    const last = backs[backs.length - 1];
    b.hidden = !last;
    if (last) b.textContent = `← Back to ${last.name}`;
  }

  /** The section a link in the text names, and the way back from it. */
  function follow(link) {
    const el = document.getElementById(link.getAttribute('href').slice(1));
    if (!el || !article().contains(el)) return false;
    goFrom(link);
    goTo(el);
    spy();
    return true;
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
      places.push({ kind: KIND[tag], level: tag[0] === 'H' ? levelOf(el) : 0, id: el.id || '', raw: readPlace(el).raw });
      placeEls.push(el);
    }
    // The (i) panels are places too, each by its title: what is said beside a setting is as much the page's Help as this text.
    for (const [key, t] of Object.entries(TOPICS)) {
      let topic = null;
      try { topic = typeof t === 'function' ? t() : t; } catch (e) { continue; }
      places.push({ kind: 'panel', name: RtmHelpTables.plain(topic.title), key, raw: RtmHelpTables.panelText(topic) });
      placeEls.push(null);
    }
    index = RtmHelpFind.indexOf(places, { title: 1 });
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
    else if (n > found.hits.length) said.textContent = `${n.toLocaleString('en')} places, the first ${found.hits.length} listed.`;
    else said.textContent = `${n} place${n === 1 ? '' : 's'}.`;
    const title = article().querySelector('h2');
    $('rtmHelpHits').replaceChildren(...found.hits.map((e, i) => {
      // A place in the text is gone to by a link, which has an address; a panel is opened by a button.
      const a = document.createElement(e.kind === 'panel' ? 'button' : 'a');
      a.className = e.kind === 'heading' ? 'rtm-help-hit head' : 'rtm-help-hit';
      if (e.kind === 'panel') a.type = 'button'; else a.href = `#${e.id || 'help-top'}`;
      a.dataset.onClick = 'rtm:helpHit';
      a.dataset.i = String(i);
      const path = document.createElement('span');
      path.className = 'rtm-help-path';
      path.textContent = e.kind === 'panel' ? `(i) ${e.path[0]}` : RtmHelpFind.pathLine(e, title ? words(title) : 'Help');
      a.append(path);
      // A section found by its own name is said by that name; any other place by its words, those found marked.
      if (e.kind !== 'heading' || e.level < 2) {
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
      if (!placeEls[e.n]) return;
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

  /** The i-th of the places listed, gone to: a quarter of the way down what is seen of the text, and marked in the list; a panel opened. */
  function goHit(i) {
    const e = found.hits[i];
    if (!e) return;
    at = i;
    const art = article();
    if (e.kind === 'panel') { if (typeof KvotInfo !== 'undefined' && KvotInfo.current() !== e.key) KvotInfo.open(e.key); }
    else goTo(placeEls[e.n], e.kind === 'heading' ? 6 : Math.min(120, art.clientHeight / 4));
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

  /* ---------------------------------------------------------------------
     On paper
     --------------------------------------------------------------------- */
  const PAPER = 'rtm-print-help';
  let onlyPart = false;     // whether the part being read is printed, and not the whole Help
  let wasAt = 0;            // how far down the text stood: a browser may take a column that scrolls back to its top

  /** What is not to be printed marked, while the paper is made: the page about the Help, and the parts but one. */
  function toPaper() {
    if (state.tab !== 'help') return;
    build();
    wasAt = article().scrollTop;
    document.documentElement.classList.add(PAPER);
    let part = null;
    const here = reading ? (reading.group ? reading.group.link : null) : null;
    for (const el of article().children) {
      if (levelOf(el) === 2) part = heads.find((h) => h.el === el);
      el.classList.toggle('rtm-noprint', onlyPart && !!here && (!part || part.link !== here));
    }
  }
  function offPaper() {
    if (!document.documentElement.classList.contains(PAPER)) return;
    document.documentElement.classList.remove(PAPER);
    for (const el of article().querySelectorAll(':scope > .rtm-noprint')) el.classList.remove('rtm-noprint');
    onlyPart = false;
    article().scrollTop = wasAt;
  }
  window.addEventListener('beforeprint', toPaper);
  window.addEventListener('afterprint', offPaper);

  // Shown: the contents made of the headings the first time, and the section being read marked.
  TABS.help = { plots: false, show: () => { build(); noNotice('help'); spy(); } };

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
      // In a narrow window the list is over the text: shut again, so that the section is seen. A part's name leaves it open, on its sections.
      if (levelOf(head.el) === 2) return;
      $('rtmHelpSide').classList.remove('toc-open');
      $('rtmHelpTocToggle').setAttribute('aria-expanded', 'false');
    },
    // Anywhere in the text: a link to another section of it.
    'rtm:helpText': (ev) => {
      const link = ev.target.closest('a[href^="#help-"]');
      if (link && here(ev) && follow(link)) ev.preventDefault();
    },
    'rtm:helpBack': () => {
      const last = backs.pop();
      showBack();
      if (state.tab !== 'help') showTab('help');
      if (!last) return;
      goTo(last.el, last.under);
      spy();
    },
    'rtm:helpPanel': (ev, el) => { if (typeof KvotInfo !== 'undefined') KvotInfo.open(el.dataset.key); },
    'rtm:helpExample': (ev, el) => { openExample(el.dataset.id); },
    // A whole model text of the Help's, put in the page as a file is: the text there put aside, and nothing run.
    'rtm:helpTry': (ev, el) => {
      const pre = el.closest('.rtm-help-try').querySelector('pre');
      const name = pre.dataset.try;
      takeText(`${pre.textContent.replace(/^\n+|\s+$/g, '')}\n`, { opened: { kind: 'help', name }, fileName: `${RtmNames.stem('', name)}.rtm` });
      notice('help', `“${name}”, from the Help, is in the text box.`, { shut: true, buttons: [{ word: 'Run it', action: 'rtm:run' }, { word: 'Back to the Help', action: 'rtm:helpShow' }] });
    },
    'rtm:helpShow': () => showTab('help'),
    'rtm:helpPrint': (ev, el) => {
      onlyPart = el.dataset.what === 'part';
      window.print();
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

/* ==========================================================================
   RTM.HTML, THE PAGE: THE EXAMPLES AND THE READER'S OWN MODELS

   A window over the page with two lists of cards. The examples: each with a
   small picture of what it draws (rtm/scripts/gen-example-pictures.py) and a
   sentence of plain words; one pressed is opened and run. Your models: those
   the reader has given the page to keep, in this browser and nowhere else
   (rtm-library.js); one pressed is opened, as a file is; and after them the
   texts put aside (rtm-ui-text.js), each to be brought back, kept or
   forgotten. And, where nothing has been run yet, a model of one's own to
   begin (rtm-ui-new.js) and some of the examples, in the empty place under
   Against time.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, howMany, afterPress, redraw, ownNumber, state, CHARTS,
    // rtm-ui-libs.js
    asSentence, need,
    // rtm-ui-export.js
    smallPicture, saveBlob,
    // rtm-ui-panel.js
    showTab,
    // rtm-ui-text.js
    EXAMPLES, renderExamples, chooseExample, takeText, openedIs, asideWhen, bringBack, forgetAside, asideAgain, readFiles, leftOut,
  } = ui;

  const PICTURES = 'rtm/images/examples';
  // The pictures' own cache stamp, a new one when they are made again.
  const PICTURES_STAMP = '20261228';
  /** The examples without a picture: what they open on is a table. */
  const NO_PICTURE = new Set(['carbonate']);
  const pictureAt = ({ id }) => (NO_PICTURE.has(id) ? '' : `${PICTURES}/${id}.webp?v=${PICTURES_STAMP}`);
  /** All of them, for the copy of the page that is kept for work without a network (rtm-ui-offline.js). */
  const examplePictures = () => EXAMPLES.map(pictureAt).filter(Boolean);
  /** Those offered where nothing has been run yet, each a different kind of answer, after a new model: a row of them. */
  const FIRST = ['calciterate', 'acidcolumn', 'pourbaix'];

  const store = RtmLibrary.openStore();
  let mine = [];              // the reader's own models, the latest first
  let list = 'examples';      // the list shown
  const looked = { examples: '', mine: '' };   // what is looked for in each
  let renaming = null;        // the model whose name is being typed
  let gone = null;            // what was deleted or forgotten last, while it can be brought back: { model } or { texts }

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  /** A button of the card of `id`; what it does is set where it is made. */
  const button = (cls, text, id) => {
    const b = el('button', cls, text);
    b.type = 'button';
    b.dataset.id = id;
    return b;
  };

  /* ---------------------------------------------------------------------
     The cards
     --------------------------------------------------------------------- */
  /** A card's picture; or, without one, what the text says of itself at a glance. */
  function pictureOf(src, text) {
    const box = el('span', 'rtm-card-pic');
    const facts = () => {
      box.classList.add('facts');
      // The last word stays with the one before it: a time's unit is not left alone on a line.
      box.replaceChildren(...RtmLibrary.factsOf(text).map((t) => el('span', '', t.replace(/ (?=\S+$)/, '\u00a0'))));
    };
    if (!src) { facts(); return box; }
    const img = el('img');
    img.width = 320;
    img.height = 200;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', facts);
    img.src = src;
    box.append(img);
    return box;
  }

  function exampleCard(e) {
    const b = button('rtm-card', '', e.id);
    b.dataset.onClick = 'rtm:galleryExample';
    b.append(pictureOf(pictureAt(e), e.text),
      el('span', 'rtm-card-title', e.label), el('span', 'rtm-card-said', e.card));
    if (e.text === state.text) markOpen(b);
    return b;
  }

  /** The card a model of one's own begins with, before the examples where nothing has been run. */
  function newCard() {
    const b = button('rtm-card', '', '');
    b.dataset.onClick = 'rtm:new';
    b.setAttribute('aria-haspopup', 'dialog');
    const pic = el('span', 'rtm-card-pic rtm-card-new');
    pic.setAttribute('aria-hidden', 'true');
    pic.innerHTML = '<svg viewBox="0 0 160 100"><path d="M52 14h38l18 18v54H52zM90 14v18h18"/>'
      + '<path class="q" d="M62 44h20M62 56h20M62 68h20"/><path class="t" d="M88 44h10M88 56h10M88 68h10"/></svg>';
    b.append(pic, el('span', 'rtm-card-title', 'New model…'),
      el('span', 'rtm-card-said', 'A beaker, a column, a mineral, a crack in rock. A few questions – how long, how fast – and the text is written for you.'));
    return b;
  }

  /** The card of the model that is in the page as it stands. */
  function markOpen(card) {
    card.classList.add('open');
    card.setAttribute('aria-current', 'true');
    card.querySelector('.rtm-card-pic').append(el('span', 'rtm-card-open', 'in the page'));
  }

  function mineCard(m) {
    const card = el('div', 'rtm-card own');
    const open = button('rtm-card-press', '', m.id);
    open.dataset.onClick = 'rtm:mineOpen';
    const about = ui.modelAbout(m.text);
    const first = about.blocks.find((b) => !b.pre);
    const said = about.title && about.title !== m.name ? about.title : first ? first.text : '';
    open.append(pictureOf(m.picture, m.text));
    if (renaming === m.id) {
      const box = el('input', 'rtm-card-name');
      box.type = 'text';
      box.value = m.name;
      box.maxLength = 120;
      box.autocomplete = 'off';
      box.spellcheck = false;
      box.setAttribute('aria-label', 'The model’s name');
      box.dataset.onKeydown = 'rtm:mineNameKey';
      box.dataset.id = m.id;
      // A name typed and left is kept; the window left for another is not the name left.
      box.addEventListener('blur', () => { if (document.hasFocus()) named(m.id, box.value); });
      card.classList.add('naming');
      card.append(open, box);
      if (said) card.append(el('span', 'rtm-card-said', said));
    } else {
      open.append(el('span', 'rtm-card-title', m.name));
      if (said) open.append(el('span', 'rtm-card-said', said));
      card.append(open);
    }
    const foot = el('div', 'rtm-card-foot');
    const [name, file, drop] = ['Rename', 'Save…', 'Delete'].map((text) => {
      const b = button('rtm-more', text, m.id);
      b.setAttribute('aria-label', `${text} ${m.name}`);
      return b;
    });
    name.dataset.onClick = 'rtm:mineRename';
    file.dataset.onClick = 'rtm:mineFile';
    drop.dataset.onClick = 'rtm:mineDelete';
    foot.append(el('span', 'rtm-card-when', asideWhen(m.at)), name, file, drop);
    card.append(foot);
    if (m.text === state.text) markOpen(card);
    return card;
  }

  /** The card of a text put aside: pressed, it is brought back; under it, kept among your models, or forgotten. */
  function earlierCard(x) {
    const i = String(state.aside.indexOf(x));
    const card = el('div', 'rtm-card own earlier');
    const open = button('rtm-card-press', '', i);
    open.dataset.of = ownNumber(x);
    open.dataset.onClick = 'rtm:earlierBack';
    open.append(pictureOf('', x.text), el('span', 'rtm-card-title', x.title));
    const foot = el('div', 'rtm-card-foot');
    const [keepIt, forget] = ['Keep', 'Forget'].map((text) => {
      const b = button('rtm-more', text, i);
      b.setAttribute('aria-label', `${text} ${x.title}`);
      return b;
    });
    keepIt.dataset.onClick = 'rtm:earlierKeep';
    forget.dataset.onClick = 'rtm:earlierForget';
    foot.append(el('span', 'rtm-card-when', `put aside ${asideWhen(x.at)}`), keepIt, forget);
    card.append(open, foot);
    return card;
  }

  /* ---------------------------------------------------------------------
     What is looked for
     --------------------------------------------------------------------- */
  /**
   * Those of `items` that have every word asked for, somewhere in what is
   * said of them or in their text, the ones named by it first: `words` gives
   * an item's in the order they count -- its name, what its card says, what
   * is said of it at length, its text.
   */
  function matching(items, words) {
    // Where there is no box to type in, nothing is looked for.
    const box = $('rtmGalleryFind');
    const terms = box.parentElement.hidden ? [] : RtmHelpFind.queryTerms(box.value);
    if (!terms.length) return { items, asked: false };
    const hits = [];
    items.forEach((item, i) => {
      const places = words(item).map((t) => RtmHelpFind.fold(String(t || '')));
      let weight = 0;
      for (const term of terms) {
        const at = places.findIndex((p) => p.includes(term));
        if (at < 0) return;
        weight += places.length - at;
      }
      hits.push({ item, weight, i });
    });
    return { items: hits.sort((a, b) => b.weight - a.weight || a.i - b.i).map((h) => h.item), asked: true };
  }

  const groups = [...new Set(EXAMPLES.map((e) => e.group))];

  function exampleList() {
    const group = $('rtmGalleryGroup').value;
    const within = group ? EXAMPLES.filter((e) => e.group === group) : EXAMPLES;
    const { items, asked } = matching(within, (e) => [e.label, `${e.card} ${e.group}`, `${e.about} ${e.reference || ''}`, e.text]);
    if (!items.length) return [el('p', 'rtm-gallery-none', 'No example has that in it.')];
    // Looked for: one list, the nearest first. Else each kind under its name, small ones side by side where there is room.
    if (asked) return [cards(items.map(exampleCard))];
    const all = el('div', 'rtm-gallery-parts');
    for (const g of groups) {
      const its = items.filter((e) => e.group === g);
      if (!its.length) continue;
      const part = el('section', 'rtm-gallery-part');
      part.style.setProperty('--n', String(its.length));
      part.append(el('h3', 'rtm-gallery-group', g), cards(its.map(exampleCard)));
      all.append(part);
    }
    return [all];
  }

  function mineList() {
    const { items, asked } = matching(mine, (m) => [m.name, ui.modelAbout(m.text).title, '', m.text]);
    const { items: earlier } = matching(state.aside, (x) => [x.title, '', '', x.text]);
    if (asked && !items.length && !earlier.length) return [el('p', 'rtm-gallery-none', 'None of your models has that in it.')];
    const shown = [];
    if (items.length) shown.push(cards(items.map(mineCard)));
    else if (!asked) {
      shown.push(el('p', 'rtm-gallery-none', 'Nothing here yet. Keep the model that is in the page, or add files of your own: '
        + 'drop them here, several at once, a folder of them or a .zip.'));
    }
    if (earlier.length) shown.push(earlierPart(earlier));
    return shown;
  }

  /** The texts put aside, after your models. */
  function earlierPart(items) {
    const part = el('section', 'rtm-gallery-earlier');
    const head = el('div', 'rtm-gallery-earlier-head');
    const all = button('rtm-more', 'Forget them all', '');
    all.dataset.onClick = 'rtm:earlierForget';
    all.hidden = state.aside.length < 2;
    const more = button('rtm-more', 'Earlier versions…', '');
    more.dataset.onClick = 'rtm:versions';
    head.append(el('h3', 'rtm-gallery-group', 'Your earlier texts'),
      el('span', 'rtm-gallery-about', 'The last five that an example, a file or Reset replaced.'), more, all);
    part.append(head, cards(items.map(earlierCard)));
    return part;
  }

  function cards(els) {
    const box = el('div', 'rtm-cards');
    box.dataset.rows = '';
    box.append(...els);
    return box;
  }

  /** The other list, or the same one with nothing looked for in it: each has its own words in the box. */
  function toList(which, fresh = false) {
    const box = $('rtmGalleryFind');
    looked[list] = box.value;
    if (fresh) looked[which] = '';
    list = which;
    box.value = looked[which];
  }

  /* ---------------------------------------------------------------------
     The window
     --------------------------------------------------------------------- */
  const galleryOpen = () => $('rtmGallery').open;

  /** What the window's line says, and the button after it, by its words, where something can be brought back. */
  function say(text, undo = '') {
    $('rtmGallerySaid').textContent = text;
    $('rtmMineUndo').textContent = undo;
    $('rtmMineUndo').hidden = !undo;
    // The button pressed went with its card: the keyboard goes on from the one that undoes it.
    if (undo && document.activeElement === document.body) $('rtmMineUndo').focus({ preventScroll: true });
  }

  /** The same from another file: what was dropped while the window lies over the page. */
  const gallerySay = (text) => say(text);

  /** What the line says of the list when nothing has just been done. */
  function sayList() {
    if (list === 'examples') { say('Press one to open it and run it. Its text is then on the Model tab, to read and to change.'); return; }
    if (!store.keeps()) {
      say('This browser keeps nothing for the page once it is closed (a private window, it may be): save what you want to keep.');
      return;
    }
    say('They stay in this browser on this computer; nothing is sent anywhere. A browser can clear what a page has stored, '
      + 'so save them all as a file now and then.');
  }

  function render() {
    for (const b of $('rtmGallery').querySelectorAll('[role="tab"]')) {
      const on = b.dataset.list === list;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    redraw($('rtmGalleryMany'), [String(EXAMPLES.length)]);
    redraw($('rtmGalleryMine'), [String(mine.length)]);
    $('rtmGalleryGroup').hidden = list !== 'examples';
    $('rtmMineBar').hidden = list !== 'mine';
    $('rtmGalleryFind').placeholder = list === 'mine' ? 'Find in your models' : 'Find an example: iron, pH, front…';
    $('rtmGalleryFind').parentElement.hidden = list === 'mine' && mine.length + state.aside.length < 2;
    if (list === 'mine') renderKeep();
    redraw($('rtmGalleryBody'), list === 'mine' ? mineList() : exampleList());
    $('rtmGalleryBody').setAttribute('aria-labelledby', list === 'mine' ? 'rtmGalleryTabMine' : 'rtmGalleryTabExamples');
  }

  /**
   * The model in the page, and your models: kept as it stands, there is
   * nothing to do; opened from here and changed, the changes can be saved to
   * it or the text kept as another; else it can be kept.
   */
  const keptAs = (text) => mine.find((m) => m.text === text) || null;
  /** Whether a text is one of your models as it is kept: it can be opened again, and need not be put aside. */
  const isMine = (text) => !!keptAs(text);
  const openedFrom = () => (state.opened && state.opened.mine && mine.find((m) => m.id === state.opened.mine)) || null;
  function renderKeep() {
    const same = keptAs(state.text);
    const from = openedFrom();
    const changed = !same && !!from;
    $('rtmMineSave').hidden = !changed;
    if (changed) redraw($('rtmMineSave'), [`Save the changes to “${short(from.name)}”`]);
    $('rtmMineKeep').disabled = !!same || !state.text.trim();
    redraw($('rtmMineKeep'), [same ? 'The model in the page is here' : changed ? 'Keep it as another' : 'Keep the model in the page']);
    $('rtmMineAll').hidden = !mine.length;
  }
  const short = (name) => (name.length > 32 ? `${name.slice(0, 31)}…` : name);

  /** The window opened on a list: the one asked for, or the one it was left on. */
  function openGallery(which) {
    if (which) toList(which);
    renaming = null;
    gone = null;
    sayList();
    render();
    const box = $('rtmGallery');
    const opens = !box.open;
    if (opens) box.showModal();
    // Ready to be typed in where there is a keyboard; on a phone that would bring one up over half the cards.
    if (opens && window.matchMedia('(pointer: fine)').matches && !$('rtmGalleryFind').parentElement.hidden) $('rtmGalleryFind').focus();
    // Another tab of the page may have kept one since.
    refreshMine();
  }

  function fillGroups() {
    const sel = $('rtmGalleryGroup');
    const option = (value, text) => { const o = el('option', '', text); o.value = value; return o; };
    sel.replaceChildren(option('', 'Every kind'), ...groups.map((g) => option(g, `${g} (${EXAMPLES.filter((e) => e.group === g).length})`)));
  }

  /** Whether what had the keyboard is gone, or on its way out: taken off the page, out of sight, or off. */
  const adrift = () => { const at = document.activeElement; return !at || at === document.body || at.disabled || !at.getClientRects().length; };

  /**
   * After a card has opened something: where what had the keyboard goes with it -- the card itself, where nothing had
   * been run; or, the window shut, the button it was opened by, on another tab -- the keyboard is on the tab now shown.
   */
  function toTab() {
    if (adrift() || $('rtmStart').contains(document.activeElement)) document.querySelector('.rtm-tabs button.active').focus({ preventScroll: true });
  }

  /** An example, from its card: opened and run, and the tab it opens on shown. */
  function openExample(id) {
    const e = EXAMPLES.find((x) => x.id === id);
    if (!e) return;
    $('rtmGallery').close();
    $('rtmExample').value = id;
    chooseExample(id, true);
    showTab((e.view && e.view.tab) || 'time');
  }

  /* ---------------------------------------------------------------------
     Your models
     --------------------------------------------------------------------- */
  /** The models as the browser has them, and everything that names them: the picker, the counts, the window where it is open. */
  async function refreshMine() {
    mine = await store.all();
    state.mine = mine.map(({ id, name }) => ({ id, name }));
    renderExamples();
    startWords();
    if (!galleryOpen()) return;
    if (!store.keeps() && list === 'mine') sayList();
    if (renaming === null) render();
  }

  /** Every one of them, whole, as they are now. */
  async function myModels() {
    await refreshMine();
    return mine;
  }

  const newId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

  /** Models written to the store: whether they went, and where they did not, said why. */
  async function put(models) {
    try {
      await store.put(models);
      ui.askToKeep();
      return true;
    } catch (e) {
      say(e && e.name === 'QuotaExceededError' ? 'There is no room for that in what the browser keeps for the page: save some as files, and delete them here.'
        : `The browser could not keep that: ${(e && e.message) || e}.`);
      return false;
    }
  }

  /** The chart in sight as a small picture; '' where there is none, or none of the text given. */
  async function pictureNow(text) {
    const chart = CHARTS[state.tab];
    const plot = chart && $(chart.plot);
    if (!plot || !plot.offsetHeight || !state.result || !state.ran || state.ran.text !== text) return '';
    try { return (await smallPicture(plot)) || ''; } catch (e) { return ''; }
  }

  /**
   * The model in the page kept: as one more, or its changes saved to the one it was opened from. One more is called as
   * the one it was opened from, with a number, or as its own title says where that is another now. By a key (byKey), the
   * keyboard goes to its card, as there is no more to keep and the button is off.
   */
  async function keep(asNew, byKey) {
    const text = state.text;
    const was = openedFrom();
    // As the browser has it now: another tab with the page may have saved to it since.
    if (was && !asNew) mine = await store.all();
    const from = openedFrom();
    const elsewhere = !!was && !!from && !asNew && from.text !== was.text;
    // What is saved over can be had back.
    if (from && !asNew) ui.keepVersion('saved', from.text);
    const { title } = ui.modelAbout(text);
    const name = from && ui.modelAbout(from.text).title === title ? from.name : title || String(state.modelName || '').replace(/\.[^.]*$/, '');
    const m = !asNew && from ? { ...from, text, at: Date.now(), picture: '' }
      : { id: newId(), name: RtmLibrary.uniqueName(name, mine.map((x) => x.name)), text, at: Date.now(), picture: '' };
    // Another model may be opened while the picture is made and the browser writes: the one kept is then not the one in the page.
    const model = state.modelNumber;
    m.picture = await pictureNow(text);
    if (!(await put([m]))) return;
    if (state.modelNumber === model) openedIs(m.id);
    toList('mine', true);
    await refreshMine();
    if (state.modelNumber === model) $('rtmExample').value = `mine:${m.id}`;
    say(!asNew && from ? `The changes are saved to “${m.name}”.${elsewhere
      ? ' It had been saved to from another tab since it was opened here: that text is under Earlier versions.' : ''}` : `Kept as “${m.name}”.`);
    if (byKey) toRename(m.id);
  }

  /** Files' models kept, all of them: [{ name, text }]; and how many files came with them that are none, or that were too many. */
  async function keepFiles(files, { others = 0, skipped = 0 } = {}) {
    if (!files.length) { say(`No model text among those: one has its species under <SPECIES>.${skipped ? ` ${leftOut(skipped)}` : ''}`); return; }
    const texts = new Set(mine.map((m) => m.text));
    const names = mine.map((m) => m.name);
    const at = Date.now();
    const add = [];
    for (const f of RtmLibrary.inOrder(files)) {
      const text = f.text.replace(/\r\n?/g, '\n');
      if (texts.has(text)) continue;
      texts.add(text);
      const name = RtmLibrary.uniqueName(RtmLibrary.bareName(f.name), names);
      names.push(name);
      // The first of them first: the list has the latest first.
      add.push({ id: newId(), name, text, at: at - add.length, picture: '' });
    }
    toList('mine', true);
    openGallery();
    if (add.length && !(await put(add))) return;
    await refreshMine();
    const had = files.length - add.length;
    say([add.length ? `${howMany(add.length, 'model')} added.` : '',
      had ? `${had === files.length ? (had === 1 ? 'It was' : `All ${had} were`) : `${had} ${had === 1 ? 'was' : 'were'}`} here already.` : '',
      others ? `${howMany(others, 'other file')} left out: no model text.` : '',
      skipped ? leftOut(skipped) : ''].filter(Boolean).join(' '));
  }

  /** The files or the folder chosen under Your models. */
  async function filesChosen(ev) {
    const picked = Array.from(ev.target.files || []);
    ev.target.value = '';
    if (!picked.length) return;
    let read;
    try { read = await readFiles([], picked, false); } catch (e) { say(e.message); return; }
    if (read.work) { ui.openWork(read.work); return; }
    const models = read.files.filter((f) => RtmLibrary.isModel(f.text));
    keepFiles(models, { others: read.files.length - models.length + read.passed + read.refused.length, skipped: read.skipped });
  }

  function openMine(id) {
    const m = mine.find((x) => x.id === id);
    if (!m) return;
    $('rtmGallery').close();
    takeText(m.text, { opened: { kind: 'mine', name: m.name, mine: m.id }, fileName: RtmLibrary.fileNames([m])[0] });
    $('rtmExample').value = `mine:${id}`;
  }

  /** A model's own picture, once it has been run and what it draws is in sight; the one it has stays. */
  function mineDrawn() {
    const from = openedFrom();
    const text = state.ran && state.ran.text;
    if (!from || from.picture || from.text !== text) return;
    setTimeout(async () => {
      const picture = await pictureNow(text);
      const m = mine.find((x) => x.id === from.id);
      if (!picture || !m || m.picture || m.text !== text) return;
      m.picture = picture;
      try { await store.put([m]); } catch (e) { /* no room for it: the card says what the text says */ }
      if (galleryOpen() && list === 'mine' && renaming === null) render();
    }, 1500);
  }

  function rename(id) {
    renaming = id;
    render();
    const box = $('rtmGalleryBody').querySelector('.rtm-card-name');
    if (box) { box.focus(); box.select(); }
  }

  /** The keyboard on a card's Rename, where it went with the field the name was typed in, or the button that kept the model. */
  function toRename(id) {
    const b = [...$('rtmGalleryBody').querySelectorAll('[data-on-click="rtm:mineRename"]')].find((x) => x.dataset.id === id);
    if (b && adrift()) b.focus({ preventScroll: true });
  }

  /**
   * The name typed kept: blank, or as it was, nothing changes. The card is lower without the field: drawn so once no
   * button is down. By a key (byKey), the keyboard goes back to the button that began it.
   */
  async function named(id, value, byKey = false) {
    if (renaming !== id) return;
    renaming = null;
    const m = mine.find((x) => x.id === id);
    const name = String(value).replace(/\s+/g, ' ').trim();
    if (m && name && name !== m.name) {
      const others = mine.filter((x) => x.id !== id).map((x) => x.name);
      if (await put([{ ...m, name: RtmLibrary.uniqueName(name, others) }])) {
        afterPress(async () => { await refreshMine(); if (byKey) toRename(id); });
        return;
      }
    }
    afterPress(() => { render(); if (byKey) toRename(id); });
  }

  async function remove(id) {
    const m = mine.find((x) => x.id === id);
    if (!m) return;
    try { await store.remove([id]); } catch (e) { say(`The browser could not delete it: ${e.message}.`); return; }
    gone = { model: m };
    await refreshMine();
    say(`“${m.name}” is deleted.`, 'Bring it back');
  }

  /** What was deleted or forgotten last, there again. */
  async function bringMineBack() {
    const { model, texts } = gone || {};
    gone = null;
    if (texts) {
      asideAgain(texts);
      render();
      say(texts.length === 1 ? `“${texts[0].title}” is back.` : 'They are back.');
    }
    if (!model || !(await put([model]))) return;
    await refreshMine();
    say(`“${model.name}” is back.`);
  }

  /** A text put aside, in the page again: the gallery shut, and the text shown. */
  function earlierBack(i) {
    $('rtmGallery').close();
    bringBack(i);
    showTab('model');
  }

  /** A text put aside, one of your models from now on; one that is there already stays the one it is. */
  async function earlierKeep(i) {
    const x = state.aside[i];
    if (!x) return;
    const same = keptAs(x.text);
    const m = same || { id: newId(), name: RtmLibrary.uniqueName(x.title, mine.map((y) => y.name)), text: x.text, at: Date.now(), picture: '' };
    if (!same && !(await put([m]))) return;
    forgetAside([x]);
    await refreshMine();
    say(same ? `That is “${m.name}”, which is here already.` : `Kept as “${m.name}”.`);
  }

  /** One of the texts put aside forgotten, or all of them: gone from the browser. */
  function earlierForget(i) {
    const texts = i === '' ? state.aside : state.aside.filter((x, k) => k === Number(i));
    if (!texts.length) return;
    forgetAside(texts);
    gone = { texts };
    render();
    say(texts.length === 1 ? `“${texts[0].title}” is forgotten.` : `The ${texts.length} are forgotten.`,
      texts.length === 1 ? 'Bring it back' : 'Bring them back');
  }

  async function saveOne(id) {
    const m = mine.find((x) => x.id === id);
    if (m) await saveBlob(new Blob([m.text], { type: 'text/plain' }), RtmLibrary.fileNames([m])[0]);
  }

  async function saveAll() {
    let JSZip;
    try { JSZip = await need('jszip'); } catch (e) { say(`${asSentence(e.message)} The models can be saved one at a time meanwhile.`); return; }
    const zip = new JSZip();
    const names = RtmLibrary.fileNames(mine);
    mine.forEach((m, i) => zip.file(names[i], m.text, { date: new Date(m.at) }));
    const saved = await saveBlob(await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', comment: RtmLibrary.ALL_SAVED }),
      'rtm_models.zip');
    if (saved) say(`${howMany(mine.length, 'model')} saved in ${saved.name}. Add files… takes it back, here or on another computer.`);
  }

  /* ---------------------------------------------------------------------
     Nothing run yet
     --------------------------------------------------------------------- */
  /** Under Against time while there is no run: a new model, and some of the examples, to start from. */
  function showStart(on) {
    const box = $('rtmStart');
    box.hidden = !on;
    if (!on || box.querySelector('.rtm-card')) return;
    $('rtmStartCards').replaceChildren(newCard(), ...FIRST.map((id) => EXAMPLES.find((e) => e.id === id)).filter(Boolean).map(exampleCard));
    startWords();
  }

  function startWords() {
    $('rtmStartAll').textContent = `All ${EXAMPLES.length} examples${mine.length ? `, and your ${howMany(mine.length, 'model')}` : ''}…`;
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  function initGallery() {
    fillGroups();
    const box = $('rtmGallery');
    // A press beside the window shuts it, as Escape does.
    box.addEventListener('click', (ev) => { if (ev.target === box) box.close(); });
    // A folder can be chosen where the browser has a chooser for one: not on a phone.
    $('rtmMineFolderButton').hidden = !('webkitdirectory' in HTMLInputElement.prototype) || window.matchMedia('(pointer: coarse)').matches;
    refreshMine();
  }

  registerActions({
    'rtm:gallery': (ev, b) => openGallery(b.dataset.list || ''),
    'rtm:galleryClose': () => $('rtmGallery').close(),
    'rtm:galleryList': (ev, b) => {
      if (b.dataset.list === list) return;
      toList(b.dataset.list);
      renaming = null;
      sayList();
      render();
      $('rtmGalleryBody').scrollTop = 0;
    },
    // The two tabs by the arrow keys, as tabs are gone between.
    'rtm:galleryTabKey': (ev) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ev.key)) return;
      ev.preventDefault();
      const next = $(list === 'examples' ? 'rtmGalleryTabMine' : 'rtmGalleryTabExamples');
      next.click();
      next.focus();
    },
    'rtm:galleryFind': () => { render(); $('rtmGalleryBody').scrollTop = 0; },
    // Esc in the box: what is typed goes, and with nothing typed the window. Safari's own would clear it and never shut the window.
    'rtm:galleryFindKey': (ev, box) => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault();
      if (!box.value) { $('rtmGallery').close(); return; }
      box.value = '';
      render();
      $('rtmGalleryBody').scrollTop = 0;
    },
    // (A click with no count is a key's.)
    'rtm:galleryExample': (ev, b) => { openExample(b.dataset.id); if (!ev.detail) toTab(); },
    'rtm:mineOpen': (ev, b) => { openMine(b.dataset.id); if (!ev.detail) toTab(); },
    'rtm:mineKeep': (ev) => { keep(true, !ev.detail); },
    'rtm:mineSave': (ev) => { keep(false, !ev.detail); },
    'rtm:mineFiles': () => $('rtmMineFile').click(),
    'rtm:mineFolder': () => $('rtmMineFolder').click(),
    'rtm:mineChosen': (ev) => { filesChosen(ev); },
    'rtm:mineRename': (ev, b) => rename(b.dataset.id),
    'rtm:mineNameKey': (ev, box) => {
      if (ev.key === 'Enter') { ev.preventDefault(); named(renaming, box.value, true); }
      // The name as it was, and the window left open.
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); renaming = null; render(); toRename(box.dataset.id); }
    },
    'rtm:mineFile': (ev, b) => { saveOne(b.dataset.id); },
    'rtm:mineDelete': (ev, b) => { remove(b.dataset.id); },
    'rtm:mineUndo': () => { bringMineBack(); },
    'rtm:earlierBack': (ev, b) => { earlierBack(Number(b.dataset.id)); if (!ev.detail) toTab(); },
    'rtm:earlierKeep': (ev, b) => { earlierKeep(Number(b.dataset.id)); },
    'rtm:earlierForget': (ev, b) => { earlierForget(b.dataset.id); },
    'rtm:mineAll': () => { saveAll(); },
  });

  // What the files after this one use of it, and those before it by ui.name.
  Object.assign(ui, {
    examplePictures, openGallery, galleryOpen, gallerySay, openExample, toTab, keepFiles, refreshMine, myModels, openMine, isMine, mineDrawn, showStart, initGallery,
  });
}(RtmUI));

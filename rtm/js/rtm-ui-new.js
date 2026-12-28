/* ==========================================================================
   RTM.HTML, THE PAGE: A MODEL TO BEGIN FROM

   The window "New model". What the model is about is chosen, a few questions
   are answered -- how long the column is, how fast the water goes -- and the
   text they come to stands beside them, written again with every answer. Put
   in the page, it is a model text as any other: the questions are not kept
   with it, and there is no form to go back to.

   What is asked, and the texts, are those of rtm-templates.js. Two more ways
   to begin stand in the same list: a water PHREEQC works out, whose panel is
   opened, and an empty text.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, redraw,
    // rtm-ui-panel.js
    openWindow,
    // rtm-ui-text.js
    takeText, colouredText,
    // rtm-ui-gallery.js
    galleryOpen, toTab,
  } = ui;

  /*
    A drawing of what each is about, 72 by 48: l lines, w water, r rock or
    solid, a and b two substances, c a curve or an arrow in the colour of the
    first (rtm.css .rtm-new-pic).
  */
  const DRAWN = {
    beaker: '<path class="w" d="M20 20h32v18a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4z"/>'
      + '<path class="l" d="M16 8h4v30a4 4 0 0 0 4 4h24a4 4 0 0 0 4-4V8h4"/>'
      + '<circle class="a" cx="28" cy="26" r="2.6"/><circle class="b" cx="42" cy="28" r="2.6"/>'
      + '<circle class="b" cx="31" cy="36" r="2.6"/><circle class="a" cx="45" cy="37" r="2.6"/>',
    column: '<rect class="w" x="14" y="14" width="36" height="20"/><rect class="l" x="14" y="14" width="44" height="20" rx="2"/>'
      + '<path class="l" d="M2 24h9m-3-3 3 3-3 3M61 24h9m-3-3 3 3-3 3"/>'
      + '<circle class="b" cx="20" cy="20" r="2.4"/><circle class="b" cx="25" cy="28" r="2.4"/>'
      + '<circle class="a" cx="33" cy="21" r="2.4"/><circle class="a" cx="40" cy="28" r="2.4"/><circle class="a" cx="46" cy="20" r="2.4"/>',
    mineral: '<path class="w" d="M6 12h60v30H6z"/><path class="l" d="M6 12c5-3 10 3 15 0s10 3 15 0 10 3 15 0 10 3 15 0"/>'
      + '<path class="r" d="M27 42l-6-9 9-8h12l9 8-6 9z"/><path class="l" d="M27 42l-6-9 9-8h12l9 8-6 9zM21 33h30M30 25l6 8 6-8M36 33v9"/>'
      + '<circle class="a" cx="15" cy="26" r="2.2"/><circle class="b" cx="22" cy="19" r="2.2"/><circle class="b" cx="57" cy="27" r="2.2"/>'
      + '<circle class="a" cx="51" cy="19" r="2.2"/>',
    slab: '<rect class="w" x="6" y="8" width="16" height="32"/><rect class="r" x="22" y="8" width="44" height="32"/>'
      + '<path class="l" d="M22 8v32M6 40h60"/><path class="c" d="M6 13h16c5 13 15 21 43 23"/>',
    microbes: '<g class="m"><rect x="10" y="12" width="21" height="9" rx="4.5" transform="rotate(-20 20 16)"/>'
      + '<rect x="37" y="17" width="21" height="9" rx="4.5" transform="rotate(24 47 21)"/>'
      + '<rect x="18" y="31" width="21" height="9" rx="4.5" transform="rotate(6 28 35)"/></g>'
      + '<circle class="b" cx="36" cy="9" r="2"/><circle class="b" cx="62" cy="13" r="2"/><circle class="b" cx="9" cy="28" r="2"/>'
      + '<circle class="b" cx="49" cy="39" r="2"/>',
    crack: '<rect class="r" x="6" y="6" width="60" height="14"/><rect class="w" x="6" y="20" width="60" height="8"/>'
      + '<rect class="r" x="6" y="28" width="60" height="14"/><path class="l" d="M6 20h60M6 28h60M12 24h42m-4-3 4 3-4 3"/>'
      + '<path class="c" d="M24 19v-8m-3 3 3-3 3 3M42 29v8m-3-3 3 3 3-3"/>',
    phreeqc: '<path class="w" d="M36 5c8 11 14 18 14 25a14 14 0 0 1-28 0c0-7 6-14 14-25z"/>'
      + '<path class="l" d="M36 5c8 11 14 18 14 25a14 14 0 0 1-28 0c0-7 6-14 14-25z"/><text x="36" y="35">pH</text>',
    empty: '<path class="l" d="M22 5h20l9 9v29H22zM42 5v9h9M28 21h8M28 27h17M28 33h13"/>',
  };

  /** The ways to begin, in the order they stand: the models of rtm-templates.js, PHREEQC's before the empty text. */
  const PHREEQC = {
    id: 'phreeqc',
    name: 'A water from PHREEQC',
    says: 'A real water: its pH and what is dissolved in it, as a laboratory gives them.',
  };
  const KINDS = RtmTemplates.TEMPLATES.flatMap((t) => (t.id === 'empty' ? [PHREEQC, t] : [t]));

  let kind = KINDS[0].id;
  const answers = {};          // what has been answered, a set for each kind, for as long as the page is open
  const told = new Set();      // the questions whose fault is told: one left with a fault in it, and each that has one once Run was pressed

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const idOf = (key) => `rtmNew-${key}`;
  const given = () => (answers[kind] ||= {});

  /* ---------------------------------------------------------------------
     The list
     --------------------------------------------------------------------- */
  function kindRow(k) {
    const row = el('label', 'rtm-new-kind');
    const radio = el('input');
    radio.type = 'radio';
    radio.name = 'rtmNewKind';
    radio.value = k.id;
    radio.dataset.onChange = 'rtm:newKind';
    const pic = el('span', 'rtm-new-pic');
    pic.setAttribute('aria-hidden', 'true');
    pic.innerHTML = `<svg viewBox="0 0 72 48" width="72" height="48">${DRAWN[k.id]}</svg>`;
    row.append(radio, pic, el('span', 'rtm-new-name', k.name), el('span', 'rtm-new-says', k.says));
    return row;
  }

  /* ---------------------------------------------------------------------
     The questions of the one chosen
     --------------------------------------------------------------------- */
  const option = (value, text, on) => {
    const o = el('option', '', text);
    o.value = value;
    if (on) o.selected = true;
    return o;
  };

  function askRow(ask) {
    const has = given();
    const row = el('div', 'rtm-new-ask');
    const label = el('label', '', ask.label);
    label.htmlFor = idOf(ask.key);
    const said = has[ask.key] ?? ask.def;
    let box;
    if (ask.kind === 'choice') {
      box = el('select');
      box.append(...ask.of.map(([value, text]) => option(value, text, value === said)));
      box.dataset.onChange = 'rtm:newAnswer';
    } else {
      box = el('input', ask.kind);
      box.type = 'text';
      box.value = said;
      box.autocomplete = 'off';
      box.spellcheck = false;
      box.setAttribute('autocapitalize', 'off');
      box.dataset.onInput = 'rtm:newAnswer';
      box.dataset.onChange = 'rtm:newLeft';
      box.dataset.onKeydown = 'rtm:newKey';
    }
    box.id = idOf(ask.key);
    box.dataset.key = ask.key;
    box.setAttribute('aria-describedby', `${idOf(ask.key)}-hint ${idOf(ask.key)}-fault`);
    const answer = el('span', 'rtm-new-answer');
    answer.append(box);
    if (ask.units) {
      const units = el('select', 'unit');
      units.append(...ask.units.map((u) => option(u, u, u === (has[`${ask.key}.unit`] || ask.unit))));
      units.setAttribute('aria-label', `${ask.label}: the unit`);
      units.dataset.key = `${ask.key}.unit`;
      units.dataset.onChange = 'rtm:newAnswer';
      answer.append(units);
    }
    const hint = el('span', 'rtm-new-hint', ask.hint || '');
    hint.id = `${idOf(ask.key)}-hint`;
    const fault = el('span', 'rtm-new-fault');
    fault.id = `${idOf(ask.key)}-fault`;
    row.append(label, answer, hint, fault);
    return row;
  }

  /** The one chosen, shown: its questions and the text they come to; PHREEQC's has neither, and says what it needs. */
  function drawKind() {
    told.clear();
    for (const radio of $('rtmNewKinds').querySelectorAll('input')) radio.checked = radio.value === kind;
    const k = KINDS.find((x) => x.id === kind);
    const from = kind === 'phreeqc';
    $('rtmNewName').textContent = k.name;
    $('rtmNewDraws').textContent = from
      ? 'PHREEQC, the program of the US Geological Survey, runs in this page. It works out what is in the water: which pairs and complexes, '
        + 'its pH, and which minerals it could dissolve or drop. The page then writes the model text from that.'
      : k.draws ? `The first run draws ${k.draws}.` : `${k.says} For whoever knows the language: the line under the text says what each word is.`;
    $('rtmNewAsks').hidden = from || !k.asks.length;
    $('rtmNewAsks').replaceChildren(...(k.asks || []).map(askRow));
    $('rtmNewGives').hidden = from;
    $('rtmNewNeeds').hidden = !from;
    $('rtmNewPut').hidden = from || !k.asks.length;
    redraw($('rtmNewRun'), [from ? 'Open From PHREEQC…' : k.asks.length ? 'Put it in the page and run it' : 'Put it in the page']);
    write();
  }

  /** The text of the answers as they stand, and what is wrong with any of them that has been left. */
  function write() {
    if (kind === 'phreeqc') { $('rtmNewSaid').textContent = ''; return; }
    const { text, faults = [] } = RtmTemplates.make(kind, given());
    for (const ask of RtmTemplates.asksOf(kind)) {
      const wrong = faults.find((f) => f.key === ask.key);
      const box = $(idOf(ask.key));
      if (!wrong) told.delete(ask.key);
      const tell = told.has(ask.key);
      $(`${idOf(ask.key)}-fault`).textContent = tell ? wrong.said : '';
      box.classList.toggle('wrong', tell);
      if (tell) box.setAttribute('aria-invalid', 'true'); else box.removeAttribute('aria-invalid');
    }
    // With an answer that is none the text stays as the last good answers made it, and is seen to be waiting.
    const shown = $('rtmNewText');
    if (text !== undefined) shown.innerHTML = colouredText(text);
    shown.classList.toggle('waits', text === undefined);
    $('rtmNewSaid').textContent = text === undefined ? 'The text waits for an answer it can use.' : '';
  }

  /* ---------------------------------------------------------------------
     The window
     --------------------------------------------------------------------- */
  function openNew(which) {
    const list = $('rtmNewKinds');
    if (!list.querySelector('label')) list.append(...KINDS.map(kindRow));
    if (which && KINDS.some((k) => k.id === which)) kind = which;
    if (galleryOpen()) $('rtmGallery').close();
    openWindow('rtmNew');
    drawKind();
    list.querySelector('input:checked').focus({ preventScroll: true });
  }

  /** Under a narrow window the questions stand after the list: the one chosen is gone to. */
  function toQuestions() {
    const one = $('rtmNewOne');
    if (one.offsetTop > $('rtmNewKinds').offsetTop + 8) one.scrollIntoView({ block: 'start' });
  }

  /** The text put in the page, and run where that is asked; whatever stood there is put aside, as by a file. */
  function put(go, byKey) {
    const box = $('rtmNew');
    if (kind === 'phreeqc') {
      box.close();
      ui.pqOpen();
      return;
    }
    const t = RtmTemplates.TEMPLATES.find((x) => x.id === kind);
    const { text, view, faults } = RtmTemplates.make(kind, given());
    if (faults) {
      for (const f of faults) told.add(f.key);
      write();
      const at = $(idOf(faults[0].key));
      at.focus();
      if (at.select) at.select();
      return;
    }
    box.close();
    const runs = go && t.asks.length > 0;
    takeText(text, {
      opened: { kind: 'new', name: t.name },
      fileName: `${t.id === 'empty' ? 'model' : t.id}.rtm`,
      said: t.asks.length ? `${t.name}, written from your answers. The text below is the model: change any number or line of it, and press Run.` : '',
      view,
      go: runs,
    });
    if (byKey) toTab();
    if (!runs && !byKey) $('rtmText').focus({ preventScroll: true });
  }

  registerActions({
    'rtm:new': (ev, b) => openNew(b.dataset.kind || ''),
    'rtm:newKind': (ev, radio) => { kind = radio.value; drawKind(); toQuestions(); },
    // As it is typed: the text follows; a fault is told when the box is left.
    'rtm:newAnswer': (ev, box) => { given()[box.dataset.key] = box.value; write(); },
    'rtm:newLeft': (ev, box) => { told.add(box.dataset.key); write(); },
    'rtm:newKey': (ev) => { if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); put(true, true); } },
    // (A click with no count is a key's.)
    'rtm:newPut': (ev) => put(false, !ev.detail),
    'rtm:newRun': (ev) => put(true, !ev.detail),
  });
}(RtmUI));

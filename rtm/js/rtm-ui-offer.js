/* ==========================================================================
   RTM.HTML, THE PAGE: WORDS OFFERED WHILE THE MODEL TEXT IS TYPED

   A list at the cursor of what the word begun may become, each with what it
   means or what the text says of it. Which words, rtm-offer.js says; here
   they are shown, and the one chosen is put in as if it were typed.

   THE LIST IS NEVER IN THE WAY OF THE KEYS. Until the reader has gone to a
   word of it with the arrow down, Enter is a new line, the arrow up goes a
   line up, and typing goes on as if there were no list. The tab key takes
   the first word, or the one gone to. Esc, a press elsewhere and any move of
   the cursor put the list away, and it stays away until the next letter.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, state, saveState, textUnit,
    // rtm-ui-edit.js
    typeOver,
  } = ui;

  // What is on offer: { from, to, items }, as rtm-offer.js gives it, the word of it gone to, -1 where none is, and where the cursor was.
  let now = null;
  // A word is being put in: what the text box says of it is not typing.
  let taking = false;
  // The width of a text in the text box's own letters.
  const pen = document.createElement('canvas').getContext('2d');

  function close() {
    if (!now) return;
    now = null;
    $('rtmOffers').hidePopover();
    const ta = $('rtmText');
    ta.removeAttribute('aria-activedescendant');
    ta.removeAttribute('aria-controls');
    $('rtmOffersSaid').textContent = '';
  }

  /** The list by the word begun: under its line, or over it where there is no room under it. False where that line is out of sight. */
  function place() {
    const ta = $('rtmText');
    const box = ta.getBoundingClientRect();
    const st = getComputedStyle(ta);
    const px = (v) => parseFloat(v) || 0;
    const lines = ta.value.slice(0, now.from).split('\n');
    const tab = px(st.tabSize) || 4;
    let line = '';
    for (const ch of lines[lines.length - 1]) line += ch === '\t' ? ' '.repeat(tab - (line.length % tab)) : ch;
    pen.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
    const high = px(st.lineHeight) || 18;
    const x = box.left + px(st.borderLeftWidth) + px(st.paddingLeft) + pen.measureText(line).width - ta.scrollLeft;
    const y = box.top + px(st.borderTopWidth) + px(st.paddingTop) + (lines.length - 1) * high - ta.scrollTop;
    if (y + high < box.top + 2 || y > box.top + ta.clientHeight - 2 || x > box.left + ta.clientWidth) return false;
    // What of the window is in sight: with a phone's keyboard up, less of it than the page thinks.
    const seen = window.visualViewport || { offsetLeft: 0, offsetTop: 0, width: window.innerWidth, height: window.innerHeight };
    const el = $('rtmOffers');
    const [w, h] = [el.offsetWidth, el.offsetHeight];
    const [right, bottom] = [seen.offsetLeft + seen.width - 8, seen.offsetTop + seen.height - 8];
    const over = y + high + 2 + h > bottom && y - 2 - h >= seen.offsetTop;
    el.style.left = `${Math.max(seen.offsetLeft + 8, Math.min(x - 10, right - w))}px`;
    el.style.top = `${over ? y - 2 - h : y + high + 2}px`;
    return true;
  }

  function draw() {
    const u = textUnit();
    const says = (text) => text.replace(/\{unit\}/g, u.symbol).replace(/\{units\}/g, u.plural);
    $('rtmOffersList').replaceChildren(...now.items.map((it, i) => {
      const row = document.createElement('div');
      row.id = `rtmOffer${i}`;
      row.className = 'rtm-offer';
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', 'false');
      row.dataset.n = String(i);
      row.dataset.onClick = 'rtm:offerTake';
      const word = document.createElement('b');
      word.textContent = it.word;
      const what = document.createElement('span');
      what.textContent = says(it.says);
      row.append(word, ' ', what);
      return row;
    }));
  }

  /** What may stand at the cursor, shown; put away where that is nothing. `asked`: the reader has asked for it, and is told of nothing too. */
  function look(asked = false) {
    const ta = $('rtmText');
    const el = $('rtmOffers');
    if (!el.showPopover) return;
    const got = ta.selectionStart === ta.selectionEnd ? RtmOffer.offers(ta.value, ta.selectionStart, asked) : null;
    if (!got) {
      close();
      if (asked) $('rtmOffersSaid').textContent = 'There is nothing to choose from here.';
      return;
    }
    const was = !!now;
    now = { ...got, chosen: -1, at: ta.selectionStart };
    draw();
    if (!was) el.showPopover();
    $('rtmOffersList').scrollTop = 0;
    if (!place()) { close(); return; }
    ta.setAttribute('aria-controls', 'rtmOffersList');
    ta.removeAttribute('aria-activedescendant');
    if (!was) $('rtmOffersSaid').textContent = `${got.items.length === 1 ? 'One word' : `${got.items.length} words`} to choose from: arrow down.`;
  }

  /** To word n of the list, or to none. */
  function go(n) {
    const list = $('rtmOffersList');
    now.chosen = Math.max(-1, Math.min(now.items.length - 1, n));
    [...list.children].forEach((row, i) => row.setAttribute('aria-selected', String(i === now.chosen)));
    const row = list.children[now.chosen];
    if (!row) { $('rtmText').removeAttribute('aria-activedescendant'); list.scrollTop = 0; return; }
    $('rtmText').setAttribute('aria-activedescendant', row.id);
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }

  /** Word n of the list put in for the letters begun, and the cursor where one goes on; what comes next offered, where a few words can. */
  function take(n) {
    const { items, from, to } = now;
    const { puts, back } = items[n];
    const ta = $('rtmText');
    close();
    taking = true;
    try { typeOver(from, to, puts); } finally { taking = false; }
    const end = from + puts.length - back;
    ta.setSelectionRange(end, end);
    if (/=\s*$/.test(puts)) look();
  }

  /** The text box has been typed in: the list follows what is begun. */
  function typed(ev) {
    if (taking) return;
    const letters = ev.inputType === 'insertText' || ev.inputType === 'insertCompositionText';
    if (state.offers && letters && ev.data) look();
    else if (now && /^delete/.test(ev.inputType || '')) look();
    else close();
  }

  function onKey(ev) {
    if (ev.isComposing) return;
    if ((ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.code === 'Space') || (ev.altKey && ev.key === 'Escape')) {
      ev.preventDefault();
      look(true);
      return;
    }
    if (!now || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return;
    if (ev.key === 'ArrowDown') go(now.chosen + 1);
    else if (ev.key === 'ArrowUp' && now.chosen >= 0) go(now.chosen - 1);
    else if (ev.key === 'Tab') take(Math.max(0, now.chosen));
    else if (ev.key === 'Enter' && now.chosen >= 0) take(now.chosen);
    else if (ev.key === 'Escape') close();
    else return;
    ev.preventDefault();
  }

  function initOffers() {
    const ta = $('rtmText');
    ta.setAttribute('aria-autocomplete', 'list');
    ta.addEventListener('input', typed);
    ta.addEventListener('keydown', onKey);
    ta.addEventListener('blur', close);
    // The cursor moved otherwise than by typing.
    const moved = () => { if (now && (ta.selectionStart !== now.at || ta.selectionEnd !== now.at)) close(); };
    for (const type of ['selectionchange', 'mouseup', 'keyup']) ta.addEventListener(type, moved);
    document.addEventListener('selectionchange', moved);
    const follow = () => { if (now && !place()) close(); };
    ta.addEventListener('scroll', follow, { passive: true });
    window.addEventListener('scroll', follow, { passive: true, capture: true });
    window.addEventListener('resize', follow);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', follow);
    // A press on the list leaves the keyboard in the text.
    $('rtmOffers').addEventListener('mousedown', (ev) => ev.preventDefault());
    $('rtmOffersOn').checked = !!state.offers;
  }

  registerActions({
    'rtm:offerTake': (ev, el) => { if (now) take(Number(el.dataset.n)); },
    'rtm:offersToggle': (ev, el) => { state.offers = !!el.checked; saveState(); },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    initOffers,
  });
}(RtmUI));

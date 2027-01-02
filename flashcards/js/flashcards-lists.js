/* ==========================================================================
   GLOSOR - LISTS OF ONE'S OWN

   The pupil's own lists on flashcards.html: writing one, pasting it or
   reading it off a photo of the sheet (flashcards-photo.js reads, this file
   shows how it goes), sharing one, and taking in one that came in a link.

   What is being written is kept while it is written: a phone may throw the
   page away while its owner looks at the school's app. What this file needs
   of the page it gets from init (flashcards.js).
   ========================================================================== */

const FC_LISTS = (() => {
  'use strict';

  const W = FC_WORDS;
  let P = null;
  let $ = null;

  const lists = () => P.store().lists;
  const find = id => lists().find(l => l.id === id);
  const wordCount = n => (n === 1 ? '1 ord' : `${n} ord`);

  /* ── The editor ──────────────────────────────────────────────────────── */

  let editing = null; // the id of the list being edited, or 'new'
  let from = null;    // that list as it was when it was opened
  let asSaved = '';   // what the editor holds of a list that is saved, or of an empty one
  let draftTimer = 0;

  const editorLang = () => document.querySelector('input[name=listlang]:checked')?.value || P.lang();
  const held = () => JSON.stringify([$('fc-list-title').value.trim(), editorLang(), $('fc-list-text').value.trim()]);

  /** Whether the editor holds words that would be lost with it. */
  const dirty = () => editing !== null && !!$('fc-list-text').value.trim() && held() !== asSaved;

  /* What an empty box shows and what is said under it, in the language of the list. */
  const EXAMPLES = {
    en: { dog: 'dog', cat: 'cat', mum: 'mum / mom' },
    es: { dog: 'el perro', cat: 'el gato', mum: 'la mamá / la madre' },
  };

  function showExample() {
    const eg = EXAMPLES[editorLang()] || EXAMPLES.en;
    $('fc-list-text').placeholder = `hund = ${eg.dog}\nkatt = ${eg.cat}\nmamma = ${eg.mum}`;
    $('fc-list-eg-two').textContent = eg.mum;
    $('fc-list-eg-pic').textContent = `hund 🐶 = ${eg.dog}`;
  }

  function fill(name, listLang, text) {
    $('fc-list-title').value = name;
    $('fc-list-text').value = text;
    for (const r of document.querySelectorAll('input[name=listlang]')) r.checked = r.value === listLang;
  }

  /**
   * Open the editor. If it holds words that are not saved it is only shown:
   * they are thrown away by Avbryt, and by nothing else.
   *
   * @param {?string} id - the list to change, or null for a new one
   * @param {string[][]} [words] - what a new one begins with
   */
  function open(id, words) {
    const l = id && find(id);
    const wanted = l ? l.id : 'new';
    if (!dirty()) {
      editing = wanted;
      from = l ? FC_STORE.cleanList(l) : null;
      $('fc-editor-title').textContent = l ? `Ändra ${l.name}` : 'Ny lista';
      fill(l ? l.name : '', l ? l.lang : P.lang(), l ? W.listText(l.words) : '');
      asSaved = held();
      if (words) $('fc-list-text').value = W.listText(words);
      show();
      keepDraft();
    } else if (words || editing !== wanted) {
      notifyUser('Listan du skriver på är inte sparad än. Spara den eller tryck på Avbryt, och försök sedan igen.');
    }
    /* The keyboard of a phone comes up at once, and would stop a gentle scroll half way. */
    const keyboard = matchMedia('(pointer: coarse)').matches;
    $('fc-editor').scrollIntoView({ block: 'start', behavior: keyboard || P.reduceMotion() ? 'auto' : 'smooth' });
    $('fc-list-title').focus({ preventScroll: true });
  }

  function show() {
    $('fc-editor').hidden = false;
    resetPhoto();
    $('fc-photo').hidden = !FC_PHOTO.supported();
    renderStatus();
  }

  const STILL_THERE = ' Det du skriver på är kvar, men inte sparat än.';

  const newButton = () => document.querySelector('.fc-newlist');

  /* Back to the button it was opened with. */
  function cancel() {
    const id = editing;
    close();
    P.focusOn(document.querySelector(`.fc-lists [data-on-click="fc:editList"][data-list="${CSS.escape(id)}"]`) || P.tileOf(id) || newButton());
  }

  function close() {
    editing = from = null;
    $('fc-editor').hidden = true;
    resetPhoto();
    /* The reader holds a hundred megabytes or so; a phone wants them back. */
    FC_PHOTO.release();
    keepDraft();
  }

  /**
   * All that is here has become what a file holds. Words that are not saved stay in the editor: in the same list, if
   * the file has it too, or else in a new one, for a number may be that of quite another list there.
   *
   * @returns {boolean} whether there were any
   */
  function keepWriting() {
    if (!dirty()) { close(); return false; }
    const l = find(editing);
    if (!l || !from || l.lang !== from.lang || l.name !== from.name) {
      editing = 'new';
      from = null;
      asSaved = '';
      $('fc-editor-title').textContent = 'Ny lista (inte sparad än)';
    }
    keepDraft();
    return true;
  }

  /** The list that was being written when the page went away. */
  function restoreDraft() {
    const d = P.store().draft;
    if (!d) return;
    const l = find(d.list);
    editing = l ? l.id : 'new';
    from = l ? d.from || FC_STORE.cleanList(l) : null;
    $('fc-editor-title').textContent = l ? `Ändra ${l.name} (inte sparad än)` : 'Ny lista (inte sparad än)';
    fill(l ? l.name : '', l ? l.lang : d.lang, l ? W.listText(l.words) : '');
    asSaved = held();
    fill(d.name, d.lang, d.text);
    show();
  }

  function keepDraft() {
    clearTimeout(draftTimer);
    const draft = dirty() ? { list: editing === 'new' ? '' : editing, lang: editorLang(), name: $('fc-list-title').value.trim(), text: $('fc-list-text').value, ...(from ? { from } : {}) } : null;
    const store = P.latest();
    if (!draft && !store.draft) return;
    store.draft = draft;
    P.saveStore(true);
  }

  function onTyped() {
    renderStatus();
    clearTimeout(draftTimer);
    draftTimer = setTimeout(keepDraft, 600);
  }

  /** The page has another language. A new list with words in it is meant for that one, then. */
  function langChanged() {
    if (!dirty()) { close(); return; }
    if (editing !== 'new') return;
    for (const r of document.querySelectorAll('input[name=listlang]')) r.checked = r.value === P.lang();
    onTyped();
  }

  const tooLong = ({ over }) => `${wordCount(over.length)} får inte plats, från rad ${over[0]}: en lista har högst ${W.LIMITS.words}. Lägg dem i en lista till.`;

  function renderStatus() {
    showExample();
    const text = $('fc-list-text').value;
    const parsed = W.parseList(text, editorLang());
    const el = $('fc-list-status');
    let status = wordCount(parsed.words.length);
    if (parsed.over.length) status += ` · ${tooLong(parsed)}`;
    if (parsed.errors.length) {
      const e = parsed.errors[0], more = parsed.errors.length - 1;
      status += ` · rad ${e.line} ${e.half ? 'saknar ett av orden' : 'har inget = eller - mellan orden'}: ”${e.text}”`;
      if (more) status += ` (och ${more === 1 ? 'en rad' : `${more} rader`} till)`;
    }
    el.textContent = status;
    el.dataset.tone = parsed.errors.length || parsed.over.length ? 'ova' : '';
    $('fc-list-save').disabled = !parsed.words.length;
    $('fc-list-swap').hidden = !parsed.words.length;
    /* "big, large": the page cannot know whether that is one answer or two. */
    const example = W.commaExample(text);
    $('fc-list-commas').hidden = !example;
    if (example) $('fc-list-commas-text').textContent = `Räcker det att svara med ett av orden i ”${example}”? Då ska det stå snedstreck mellan dem.`;
  }

  /* A change made by the page to what is in the box, as if it was typed. */
  function setText(text) {
    $('fc-list-text').value = text;
    onTyped();
  }

  const tooMany = () => {
    if (lists().length < W.LIMITS.lists) return false;
    notifyUser(`Det går att ha högst ${W.LIMITS.lists} egna listor.`);
    return true;
  };

  /* The list may have become another since it was opened: an answer added in
     a round, a word that somebody in the family has put in on another device.
     What has been done to it here goes with that, and not over it. */
  function together(l, { name, lang, words }) {
    if (!from || typeof FAM_MERGE === 'undefined') return l;
    const both = FAM_MERGE.three({ name: from.name, lang: from.lang, words: from.words }, l, { name, lang, words }, { words: 'list' });
    return FC_STORE.cleanList(both) || l;
  }

  function save() {
    const parsed = W.parseList($('fc-list-text').value, editorLang());
    if (!parsed.words.length) return;
    /* What has no room is not thrown away: it is marked in the box, to be cut out and put in another list. */
    if (parsed.over.length) {
      const box = $('fc-list-text');
      notifyUser(`Listan är inte sparad: ${tooLong(parsed)}`);
      box.focus();
      box.setSelectionRange(box.value.split('\n').slice(0, parsed.over[0] - 1).join('\n').length + 1, box.value.length);
      return;
    }
    const l = { name: W.cut($('fc-list-title').value.trim(), W.LIMITS.name) || 'Min lista', lang: editorLang(), words: parsed.words };
    let list = editing !== 'new' && find(editing);
    if (list) Object.assign(list, together(l, list));
    else {
      if (tooMany()) return;
      list = FC_STORE.addList(P.store(), l, P.today());
    }
    P.saveStore();
    close();
    P.showList(list);
    notifyUser(`Listan ${list.name} är sparad: ${wordCount(list.words.length)}.`, { tone: 'success' });
  }

  function remove(id) {
    const l = find(id);
    if (!l) return;
    const tiles = [...document.querySelectorAll('.fc-own .wk-tile')].map(el => el.dataset.set), at = tiles.indexOf(id);
    P.store().lists = lists().filter(x => x !== l);
    P.saveStore();
    if (editing === id) close();
    P.renderHome();
    P.focusOn(P.tileOf(tiles[at + 1] || tiles[at - 1] || '') || newButton());
    notifyUser(`Listan ${l.name} är borttagen${P.everywhere()}.`, { tone: 'success' });
  }

  /* ── An answer the list did not have ─────────────────────────────────── */

  /* The answer as it would stand in the list, beside the ones that are
     there: [the pair, which side of it, the new text], or null. */
  function withAnswer(c, typed) {
    const l = find(c.topic);
    const pair = l && l.words.find(p => W.cardsFor({ id: l.id, list: true, words: [p] }, l.lang, c.dir)[0].key === c.key);
    const word = W.fieldOf(String(typed).replace(/[|=\t\n]+/g, ' ').replace(/\s+/g, ' ').trim(), c.answerLang);
    if (!pair || !word) return null;
    const side = c.answerLang === 'sv' ? 0 : 1;
    const text = `${pair[side]}|${word}`;
    return text.length <= W.LIMITS.field ? { l, pair, side, text, word } : null;
  }

  const canAdd = (c, typed) => !!withAnswer(c, typed);

  /** Put an answer into the card's list, as right from now on. Gives back the list's name. */
  function addAnswer(c, typed) {
    const a = withAnswer(c, typed);
    if (!a) return '';
    a.pair[a.side] = a.text;
    P.saveStore();
    c.accept.push(...W.alternatives(a.word));
    return a.l.name;
  }

  /* ── What can be done with a list ────────────────────────────────────── */

  /** A row for each list that is chosen: change it, share it, take it away. */
  function rowsHtml(chosen) {
    if (!chosen.length) return '<p class="wk-help">Välj en lista för att öva på den, eller för att ändra, dela eller ta bort den.</p>';
    return `<ul class="fc-lists">${chosen.map(l => `<li>
        <span class="fc-lists-name">${P.esc(l.name)} <span class="fc-lists-n">${wordCount(l.words.length)}</span></span>
        <span class="fc-row">
          <button type="button" class="wk-btn wk-btn-quiet" data-list="${P.esc(l.id)}" data-on-click="fc:editList">Ändra</button>
          <button type="button" class="wk-btn wk-btn-quiet" data-list="${P.esc(l.id)}" data-on-click="fc:shareList">Dela</button>
          <button type="button" class="wk-btn wk-btn-quiet" data-list="${P.esc(l.id)}" data-on-click="fc:deleteList">Ta bort</button>
        </span>
        <div class="fc-share" data-share="${P.esc(l.id)}" hidden></div>
      </li>`).join('')}</ul>`;
  }

  /* ── Sharing one ─────────────────────────────────────────────────────── */

  const shareLink = l => `${location.origin}${location.pathname}#glosor=${W.encodeShare(l)}`;

  /* A code with more squares than this is hard for a phone to read off a screen. */
  const BIGGEST_QR = 25;

  function qrHtml(link, name) {
    let qr = null;
    try {
      qr = CY_QR.encode(link, { level: 'L' });
    } catch (e) {
      qr = null; // longer than any code can hold
    }
    if (!qr || qr.version > BIGGEST_QR) return '<p class="wk-help">Listan är för lång för en QR-kod: skicka länken i stället.</p>';
    return `<div class="fc-qr">${CY_QR.svg(qr, { border: 4, dark: '#000', light: '#fff', label: `QR-kod till listan ${name}` })}</div>
      <p class="wk-help">Eller rikta en annan telefons kamera mot koden. Den som öppnar länken får frågan om att lägga till listan hos sig.</p>`;
  }

  async function share(id) {
    const l = find(id);
    if (!l) return;
    const link = shareLink(l);
    const there = () => document.querySelector(`.fc-share[data-share="${CSS.escape(id)}"]`);
    if (!there().hidden) { there().hidden = true; return; }
    let copied = false;
    try {
      await navigator.clipboard.writeText(link);
      copied = true;
    } catch (e) {
      ignoreFailure('flashcards: copy the link', e);
    }
    const box = there(); // the page may have been drawn anew meanwhile
    if (!box) return;
    box.innerHTML = `<p>${copied ? 'Länken är kopierad – klistra in den där du vill dela listan.' : 'Kopiera länken:'}</p>
      <div class="fc-row"><input type="text" readonly value="${P.esc(link)}" aria-label="Länk till listan ${P.esc(l.name)}">
      ${navigator.share ? `<button type="button" class="wk-btn wk-btn-quiet" data-list="${P.esc(id)}" data-on-click="fc:sendList">Skicka …</button>` : ''}</div>
      ${qrHtml(link, l.name)}`;
    box.hidden = false;
    const input = box.querySelector('input');
    input.addEventListener('focus', () => input.select());
    if (!copied) input.focus({ preventScroll: true });
    box.scrollIntoView({ block: 'nearest', behavior: P.reduceMotion() ? 'auto' : 'smooth' });
  }

  /* The phone's own way of sending something. */
  async function send(id) {
    const l = find(id);
    if (!l) return;
    try {
      await navigator.share({ title: `Glosor: ${l.name}`, url: shareLink(l) });
    } catch (e) {
      if (e.name !== 'AbortError') ignoreFailure('flashcards: send the link', e);
    }
  }

  /* ── One that came in a link ─────────────────────────────────────────── */

  /* Offered at the top of the page, added only on a yes. */
  let offered = null;

  function readShared() {
    /* What stands after the link where it was written - a full stop, a bracket - may have come along. */
    const m = /^#glosor(?:=|%3D)([A-Za-z0-9_-]*)/i.exec(location.hash);
    if (!m) return;
    offered = W.decodeShare(m[1]);
    if (!offered) {
      dismiss();
      notifyUser('Länken innehöll ingen lista som gick att läsa.');
      return;
    }
    $('fc-import-text').textContent = `Någon har delat glosorna ”${offered.name}”: ${wordCount(offered.words.length)} på ${P.langName(offered.lang)}.`;
    $('fc-import-words').innerHTML = offered.words
      .map(([sv, x]) => `<li><span lang="sv">${P.esc(sv.replace(/\|/g, ' / '))}</span> – <b lang="${P.esc(offered.lang)}">${P.esc(x.replace(/\|/g, ' / '))}</b></li>`).join('');
    storeChanged();
    $('fc-import').hidden = false;
    P.scrollToTop();
  }

  /** A list of the offered one's name may be here already: perhaps this is it, corrected. */
  function storeChanged() {
    const mine = offered && sameName();
    const replace = $('fc-import-replace');
    replace.hidden = !mine;
    if (mine) P.disarm(replace, `Byt ut min lista ${mine.name}`);
  }

  const sameWords = l => l.lang === offered.lang && JSON.stringify(l.words) === JSON.stringify(offered.words);
  const sameName = () => lists().find(l => l.lang === offered.lang && l.name === offered.name && !sameWords(l));

  function importOffered() {
    if (!offered) return;
    const same = lists().find(l => l.name === offered.name && sameWords(l));
    if (!same && tooMany()) return;
    const l = same || FC_STORE.addList(P.store(), offered, P.today());
    P.saveStore();
    dismiss();
    P.showList(l);
    notifyUser(same ? `Listan ${l.name} fanns redan.` : `Listan ${l.name} finns nu i Mina glosor.`, { tone: 'success' });
  }

  function replaceMine() {
    const mine = offered && sameName();
    if (!mine) return;
    mine.words = offered.words;
    P.saveStore();
    /* What is being written in it is not lost: it is put together with the new words when it is saved. */
    const writing = editing === mine.id && dirty();
    if (editing === mine.id && !writing) close();
    dismiss();
    P.showList(mine);
    notifyUser(`Listan ${mine.name} är utbytt${P.everywhere()}: ${wordCount(mine.words.length)}.${writing ? STILL_THERE : ''}`, { tone: 'success' });
  }

  function dismiss() {
    offered = null;
    $('fc-import').hidden = true;
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch (e) {
      ignoreFailure('flashcards: clear the link', e);
    }
  }

  /* ── Words from a picture ────────────────────────────────────────────── */

  /*
    A photo of this week's sheet, or a screenshot of it, read by
    flashcards-photo.js into lines for the editor. The lines are added to
    what the box already holds, so a second page adds to the first. Turning
    the picture or reading it again replaces what the last reading added,
    as long as that is still in the box as it was put there.
  */
  const photo = { file: null, url: '', turn: 0, added: '', job: 0, skipped: [] };

  const megabytes = n => (n / 1e6).toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  function photoStatus(text, tone) {
    const el = $('fc-photo-status');
    el.textContent = text;
    el.dataset.tone = tone || '';
  }

  /* A fraction, or -1 for "under way", or null for no bar. */
  function photoProgress(value) {
    const bar = $('fc-photo-progress');
    bar.hidden = value == null;
    if (value == null) return;
    if (value < 0) bar.removeAttribute('value');
    else bar.value = Math.max(0, Math.min(1, value));
  }

  /* 'busy' while reading; 'done' with words found; 'none' without. */
  function photoButtons(state) {
    const at = document.activeElement;
    $('fc-photo-cancel').hidden = state !== 'busy';
    $('fc-photo-turn').hidden = state === 'busy';
    $('fc-photo-again').hidden = state === 'busy';
    /* The one that was pressed is gone: on to the one that has come instead. */
    if (at.hidden && at.closest('#fc-photo-result')) $(state === 'busy' ? 'fc-photo-cancel' : 'fc-photo-again').focus({ preventScroll: true });
  }

  function resetPhoto() {
    photo.job += 1;
    FC_PHOTO.cancel();
    if (photo.url) URL.revokeObjectURL(photo.url);
    Object.assign(photo, { file: null, url: '', turn: 0, added: '', skipped: [] });
    $('fc-photo-result').hidden = true;
    $('fc-photo-img').removeAttribute('src');
    $('fc-photo-zoom').setAttribute('aria-pressed', 'false');
    $('fc-photo-file').value = '';
    $('fc-editor').classList.remove('fc-drop');
  }

  async function showPicture(file, turn) {
    const img = $('fc-photo-img');
    const zoom = $('fc-photo-zoom');
    zoom.hidden = false;
    img.onerror = () => { zoom.hidden = true; };
    let url = '';
    try {
      url = URL.createObjectURL(turn ? await FC_PHOTO.thumbnail(file, turn) : file);
    } catch (e) {
      ignoreFailure('flashcards: show the picture', e);
    }
    if (photo.file !== file) { if (url) URL.revokeObjectURL(url); return; }
    if (photo.url) URL.revokeObjectURL(photo.url);
    photo.url = url;
    if (url) img.src = url;
    else zoom.hidden = true;
  }

  /* What the last reading added, taken out of the box again if unchanged. */
  function takeBackAdded() {
    if (!photo.added) return;
    const box = $('fc-list-text');
    const at = box.value.lastIndexOf(photo.added);
    if (at >= 0) box.value = (box.value.slice(0, at) + box.value.slice(at + photo.added.length)).replace(/\n{3,}/g, '\n\n').trim();
    photo.added = '';
  }

  function addToBox(text) {
    const before = $('fc-list-text').value.replace(/\s+$/, '');
    setText(before ? `${before}\n${text}` : text);
  }

  /**
   * Read a picture into the editor.
   *
   * @param {Blob} file
   * @param {number} turn - degrees clockwise
   * @param {boolean} again - the same picture once more: replace what it added
   */
  async function readPhoto(file, turn, again) {
    if (!file) return;
    if (file.type && !/^image\//.test(file.type)) {
      $('fc-photo-result').hidden = false;
      photoStatus('Det där är ingen bild. Välj ett foto eller en skärmbild av glosorna.', 'ova');
      photoProgress(null);
      photoButtons('none');
      $('fc-photo-turn').hidden = $('fc-photo-again').hidden = true;
      return;
    }
    const job = ++photo.job;
    if (!again) photo.added = '';
    photo.file = file;
    photo.turn = turn;
    $('fc-photo-result').hidden = false;
    $('fc-photo-unsure').hidden = true;
    $('fc-photo-skipped').hidden = true;
    photoButtons('busy');
    photoStatus('Gör bilden klar att läsa …');
    photoProgress(-1);
    showPicture(file, turn);
    const l = editorLang();
    try {
      const res = await FC_PHOTO.read(file, {
        /* Turned or read again by hand: as asked, not turned by the reader. */
        lang: l, turn, upright: !again,
        onProgress: (p) => { if (photo.job === job) photoProgressText(p, l); },
      });
      if (photo.job !== job) return;
      const turned = (res.turn || 0) !== turn;
      if (turned) {
        photo.turn = res.turn;
        showPicture(file, res.turn);
      }
      photoDone(res, again, turned);
    } catch (e) {
      if (photo.job !== job || e.kind === 'cancelled') return;
      photoFailed(e);
    }
  }

  function photoProgressText(p, l) {
    if (p.stage === 'download') {
      /* The same words all the way, so a screen reader says them once; the
         bar shows how far it has come. */
      photoStatus(`Hämtar läsprogrammet, ${megabytes(p.total)} MB – det behövs bara första gången …`);
      photoProgress(p.progress);
    } else if (p.stage === 'start') {
      photoStatus('Startar läsprogrammet …');
      photoProgress(-1);
    } else if (p.stage === 'read') {
      photoStatus(`Läser orden på svenska och ${P.langName(l)} …`);
      photoProgress(p.progress);
    } else if (p.stage === 'again') {
      photoStatus('Tittar en gång till efter ord som saknas …');
      photoProgress(p.progress);
    } else if (p.stage === 'turn') {
      photoStatus('Hittade nästan inga ord – bilden kanske ligger på sidan. Provar att vrida den …');
      photoProgress(p.progress);
    }
  }

  /* How sure the reader was, under which a word is worth a second look. */
  const UNSURE = 75;

  function photoDone(res, again, turned) {
    if (again) takeBackAdded();
    photoProgress(null);
    const n = res.pairs.length;
    let named = '';
    if (n && res.name && !$('fc-list-title').value.trim()) {
      $('fc-list-title').value = res.name;
      named = res.name;
    }
    if (n) {
      const text = FC_PHOTO.toText(res.pairs);
      addToBox(text);
      photo.added = text;
    }
    renderStatus();

    if (!n) {
      photoStatus('Inga glosor gick att läsa i bilden. Ligger den på sidan? Vrid den. Annars: fota närmare, rakt ovanifrån och i bra ljus.', 'ova');
    } else {
      let text = `${n === 1 ? 'Ett ord' : `${n} ord`} från bilden står nu i rutan nedanför. Kolla dem mot bilden och rätta det som blev fel innan du sparar.`;
      if (turned) text += ' Bilden låg på sidan, så den är vriden.';
      if (res.swapped) text += ` ${res.byHeading ? 'Rubrikerna' : 'Orden'} visade att ${P.langName(editorLang())} stod först, så orden är vända: svenska först.`;
      if (named) text += ` Listan heter ${named}.`;
      photoStatus(text);
    }
    photoButtons(n ? 'done' : 'none');

    const unsure = res.pairs.filter(p => p.conf < UNSURE);
    const box = $('fc-photo-unsure');
    box.hidden = !unsure.length;
    box.innerHTML = unsure.length
      ? `<p>Kolla extra noga – de här var svåra att läsa:</p><ul>${unsure.map(p => `<li class="fc-photo-word">${P.esc(p.sv)} = ${P.esc(p.x)}</li>`).join('')}</ul>`
      : '';

    /* Lines that made no pair, short enough to be words: a tap adds one to
       the box, where the = and the other word can be put in. */
    photo.skipped = [...new Set(res.skipped)].filter(t => t.split(' ').length <= 6 && t.length <= 40).slice(0, 12);
    const skipped = $('fc-photo-skipped');
    skipped.hidden = !photo.skipped.length;
    skipped.innerHTML = photo.skipped.length
      ? `<p>Det här blev inga glosor. Tryck på en rad om den ska med, och skriv till det som fattas.</p><ul>${photo.skipped.map((t, i) => `<li><button type="button" class="fc-photo-line" data-i="${i}" data-on-click="fc:photoLine">${P.esc(t)}</button></li>`).join('')}</ul>`
      : '';
  }

  function photoFailed(e) {
    photoProgress(null);
    photoButtons('none');
    const kind = e && e.kind;
    let text;
    if (kind === 'net') text = 'Läsprogrammet gick inte att hämta. Är du ansluten till internet? Försök igen om en stund.';
    else if (kind === 'integrity') text = 'Läsprogrammet som kom var inte det väntade, så det fick inte köras. Försök igen senare.';
    else if (kind === 'picture') text = 'Bilden gick inte att öppna. Välj ett foto i JPG- eller PNG-format, eller ta en skärmbild.';
    else text = 'Bilden gick inte att läsa. Försök igen, eller skriv in orden.';
    if (kind !== 'picture') $('fc-photo-turn').hidden = true;
    photoStatus(text, 'ova');
    if (kind === 'net' || kind === 'picture') ignoreFailure('flashcards: read a picture', e);
    else reportFailure('flashcards: read a picture', e);
  }

  /* A picture pasted while the editor is open, or dropped on it, is read
     like one chosen with the button. Text pastes and drops as text. */
  function watchPictures() {
    const imageOf = files => [...(files || [])].find(f => f && /^image\//.test(f.type));
    const canRead = () => !$('fc-editor').hidden && !$('fc-photo').hidden;
    document.addEventListener('paste', (e) => {
      const data = e.clipboardData;
      if (!canRead() || !data) return;
      const file = imageOf(data.files);
      if (!file || (data.getData('text/plain') || '').trim()) return;
      e.preventDefault();
      readPhoto(file, 0, false);
    });
    const editor = $('fc-editor');
    const withFiles = e => !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
    editor.addEventListener('dragover', (e) => {
      if (!canRead() || !withFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      editor.classList.add('fc-drop');
    });
    editor.addEventListener('dragleave', (e) => {
      if (!editor.contains(e.relatedTarget)) editor.classList.remove('fc-drop');
    });
    editor.addEventListener('drop', (e) => {
      editor.classList.remove('fc-drop');
      if (!canRead() || !withFiles(e)) return;
      e.preventDefault();
      readPhoto(imageOf(e.dataTransfer.files) || e.dataTransfer.files[0], 0, false);
    });
  }

  /* ── A list pasted in ────────────────────────────────────────────────── */

  /* Whether a list stands the other language first, judged as the photo
     reader judges it: by how Swedish each side of its pairs looks. */
  function otherFirst(text, l) {
    const pairs = W.parseList(text).words;
    return pairs.reduce((n, [a, b]) => n + FC_PHOTO.swedishness(a, l) - FC_PHOTO.swedishness(b, l), 0) < 0;
  }

  /* A list pasted into the box comes in as the photo reader would put it
     there: without the numbers of a numbered list, without the heading and
     the instructions above the list, and Swedish first - and the week in
     the heading, if the list has no name yet, names it. The box shows what
     will be saved. */
  function onPaste(e) {
    const text = e.clipboardData && e.clipboardData.getData('text/plain');
    if (!text) return;
    const l = editorLang();
    const pasted = W.pastedList(text);
    const turned = otherFirst(pasted.text, l);
    const clean = turned ? W.swapList(pasted.text) : pasted.text;
    if (clean === text) return;
    e.preventDefault();
    if (pasted.name && !$('fc-list-title').value.trim()) $('fc-list-title').value = pasted.name;
    const box = e.target;
    /* insertText keeps the paste among what can be undone. */
    if (!document.execCommand('insertText', false, clean)) box.setRangeText(clean, box.selectionStart, box.selectionEnd, 'end');
    onTyped();
    if (turned) notifyUser(`${W.LANGS[l].Name} stod först, så orden är vända: svenska först. Blev det fel? Tryck på Byt plats på orden.`);
  }

  /* ── Actions ─────────────────────────────────────────────────────────── */

  function actions() {
    return {
      'fc:newList': () => open(null),
      'fc:editList': (e, el) => open(el.dataset.list),
      'fc:closeEditor': () => cancel(),
      'fc:listTyped': () => onTyped(),
      'fc:saveList': () => save(),
      'fc:shareList': (e, el) => share(el.dataset.list),
      'fc:sendList': (e, el) => send(el.dataset.list),
      'fc:deleteList': (e, el) => { if (P.armed(el, `Tryck igen för att ta bort${P.everywhere()}`)) remove(el.dataset.list); },
      'fc:commas': () => {
        photo.added = photo.added ? W.commasToSlashes(photo.added) : '';
        setText(W.commasToSlashes($('fc-list-text').value));
        $('fc-list-save').focus({ preventScroll: true });
      },
      /* For a list written the other language first, or turned round
         when it should not have been. */
      'fc:swapList': () => {
        /* Line by line, so what the photo reader added is still one block. */
        photo.added = photo.added ? W.swapList(photo.added) : '';
        setText(W.swapList($('fc-list-text').value));
      },
      'fc:photoFile': (e, el) => {
        const file = el.files && el.files[0];
        el.value = '';
        readPhoto(file, 0, false);
      },
      'fc:photoCancel': () => {
        photo.job += 1;
        FC_PHOTO.cancel();
        photoProgress(null);
        photoButtons('none');
        photoStatus('Läsningen avbröts.');
      },
      /* On to the words, which a phone may have its keyboard over. */
      'fc:listTitleKey': (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const box = $('fc-list-text');
        box.scrollIntoView({ block: 'nearest' });
        box.focus({ preventScroll: true });
      },
      'fc:photoZoom': (e, el) => el.setAttribute('aria-pressed', String(el.getAttribute('aria-pressed') !== 'true')),
      'fc:photoTurn': () => { if (photo.file) readPhoto(photo.file, (photo.turn + 90) % 360, true); },
      'fc:photoAgain': () => { if (photo.file) readPhoto(photo.file, photo.turn, true); },
      'fc:photoLine': (e, el) => {
        const line = photo.skipped[Number(el.dataset.i)];
        if (line == null) return;
        addToBox(line);
        el.disabled = true;
        const box = $('fc-list-text');
        box.focus();
        box.setSelectionRange(box.value.length, box.value.length);
      },
      'fc:importYes': () => importOffered(),
      'fc:importReplace': (e, el) => { if (P.armed(el, `Tryck igen för att byta ut ${offered.name}${P.everywhere()}`)) replaceMine(); },
      'fc:importNo': () => { dismiss(); P.focusOn(); },
    };
  }

  function init(page) {
    P = page;
    $ = page.$;
    watchPictures();
    $('fc-list-text').addEventListener('paste', onPaste);
    for (const r of document.querySelectorAll('input[name=listlang]')) r.addEventListener('change', onTyped);
    /* Another app in front may be the last this page gets to know. */
    document.addEventListener('visibilitychange', () => { if (document.hidden && editing) keepDraft(); });
    window.addEventListener('hashchange', readShared);
  }

  return {
    init, actions, open, close, keepWriting, STILL_THERE, dirty, langChanged, storeChanged, restoreDraft, readShared, rowsHtml, canAdd, addAnswer,
    inspect: () => ({ editing, dirty: dirty(), photo: { ...FC_PHOTO.state(), turn: photo.turn, added: photo.added } }),
  };
})();

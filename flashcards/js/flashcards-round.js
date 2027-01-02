/* ==========================================================================
   GLOSOR - A ROUND

   The practice view of flashcards.html, and the summary after it. A round
   goes through its cards once, in shuffled order. A card answered right
   without help goes to Kan, anything else to Öva mer, and that pile is
   offered as the next round until it is empty. A card is answered in one of
   five ways:

     skriv    write the word
     bygg     put its letters in order (a phrase: its words)
     valj     choose among four
     vand     say it, turn the card and judge oneself
     lyssna   hear the word and write it, or what it means

   A round left before its end is kept after every card, and can be gone on
   with from the start of the page. What this file needs of the page it gets
   from init (flashcards.js); how an answer is judged is in
   flashcards-words.js.
   ========================================================================== */

const FC_ROUND = (() => {
  'use strict';

  const W = FC_WORDS;
  let P = null;
  let $ = null;

  /*
    round = {ids, title, cards, pool, pile, asked, i, results, mode, card, phase, further}
      pool     the cards it was chosen from, where that is not all of what is selected
      pile     the cards of the round one began with: "Hela högen igen"
      asked    the words asked since then, whichever way round
      results  per card answered {kan, typed}
      card     the card being asked and what has been done with it
      phase    answer, feedback, judge, moving or done
      further  the same round as it was left on another device meanwhile
  */
  let round = null;
  let advanceTimer = 0;
  let buildTimer = 0;

  const typing = rc => !!rc && (rc.mode === 'skriv' || rc.mode === 'lyssna');
  const wordOf = c => c.key.replace(/\|(?:till|fran)\|/, '|');
  const inPile = kan => round.results.map((r, i) => ({ ...r, c: round.cards[i] })).filter(r => r.kan === kan);

  /* ── Starting, and going on ──────────────────────────────────────────── */

  /**
   * @param {string[]} ids - what is selected
   * @param {Object} [from] - cards: exactly these; or pool: some of these, as
   *   many as the setting says. Without either, from all that is selected.
   *   seen: cards that need not be offered after this round.
   */
  function start(ids, { cards, pool, pile, asked, seen, title } = {}) {
    const all = cards || pool || P.selectedCards(ids);
    if (!all.length) return;
    const chosen = cards ? P.shuffle(cards.slice()) : P.chooseCards(all, P.settings().count);
    begin({
      ids, title: title || P.roundTitle(ids), cards: chosen, pool: pool || null, pile: pile || chosen,
      asked: asked || new Set((seen || []).map(wordOf)), i: 0, results: [],
    });
  }

  function begin(r) {
    stopTimers();
    round = { ...r, mode: P.mode(), card: null, phase: 'idle', pending: '' };
    $('fc-round-title').textContent = round.title;
    for (const pile of ['kan', 'ova']) $(`wk-pile-${pile}`).querySelector('.wk-pile-stack').innerHTML = '';
    P.showView('practice');
    renderPiles();
    showCard();
  }

  /** Go on with a round that was left. False if none of its cards that are left is there any more. */
  function resume(open) {
    const kan = new Set(open.kan), ova = new Map(open.ova);
    const cards = [], results = [];
    open.cards.forEach(([key, topic], at) => {
      const c = P.findCard(key, topic);
      if (!c) return;
      if (at < open.i) results.push({ kan: kan.has(at), typed: ova.get(at) ?? null });
      cards.push(c);
    });
    if (results.length >= cards.length) return false;
    /* What was asked before the round was left is only known by its day. */
    const today = P.selectedCards(open.ids).filter(c => (P.statOf(c.key) || {}).d === P.today());
    begin({ ids: open.ids, title: open.title, cards, pool: null, pile: cards, asked: new Set(today.map(wordOf)), i: results.length, results });
    return true;
  }

  const named = () => round.cards.map(c => [c.key, c.topic]);

  /* The round as it stands after the card just answered, to go on with later. */
  function keep() {
    const n = round.results.length;
    const at = kan => round.results.map((r, i) => (r.kan === kan ? i : -1)).filter(i => i >= 0);
    P.keepOpen(round.further && round.further.i > n ? round.further : n >= round.cards.length ? null : {
      kind: 'round', ids: round.ids, title: round.title, cards: named(),
      i: n, kan: at(true), ova: at(false).map(i => [i, round.results[i].typed]),
    });
  }

  /**
   * What there is to go on with may be another now. If this round has come
   * further on another device, while its card lay on the screen here, it does
   * not go back for what is answered here.
   */
  function openChanged(open) {
    if (round) round.further = open && open.kind === 'round' && JSON.stringify(open.cards) === JSON.stringify(named()) ? open : null;
  }

  function stopTimers() {
    clearTimeout(advanceTimer);
    clearTimeout(buildTimer);
  }

  /** The page is leaving the round. What has been answered is kept already. */
  function leave() {
    stopTimers();
    if (round) P.hush();
    round = null;
  }

  /* ── The piles, and how far the round has come ───────────────────────── */

  function renderPiles() {
    for (const [pile, kan] of [['kan', true], ['ova', false]]) {
      /* The card on its way is counted when it lands. */
      const n = round.results.slice(0, round.i).filter(r => r.kan === kan).length;
      $(`fc-pile-${pile}-n`).textContent = n;
      const stack = $(`wk-pile-${pile}`).querySelector('.wk-pile-stack');
      const want = Math.min(n, 6);
      while (stack.children.length > want) stack.lastChild.remove();
      while (stack.children.length < want) {
        const slip = document.createElement('span');
        slip.style.setProperty('--r', `${(Math.random() * 10 - 5).toFixed(1)}deg`);
        slip.style.setProperty('--y', `${-stack.children.length * 3}px`);
        stack.appendChild(slip);
      }
    }
    renderSteps();
  }

  /* More cards than this, and the steps would be too thin to tell apart. */
  const MOST_STEPS = 40;

  function renderSteps() {
    const { cards, results, i } = round;
    const box = $('fc-steps');
    if (cards.length <= MOST_STEPS) {
      box.innerHTML = cards.map((_, k) => `<i data-state="${results[k] ? (results[k].kan ? 'kan' : 'ova') : k === i ? 'now' : ''}"></i>`).join('');
      return;
    }
    const kan = results.filter(r => r.kan).length, ova = results.length - kan;
    box.innerHTML = [['kan', kan], ['ova', ova], ['', cards.length - kan - ova]]
      .filter(([, n]) => n).map(([state, n]) => `<i data-state="${state}" style="flex-grow: ${n}"></i>`).join('');
  }

  /* ── The card ────────────────────────────────────────────────────────── */

  /* The way this card is asked. Listening is for words only; el or la is
     always a choice between the two; and what has nothing to build - a verb's
     forms, a number in digits - is asked the nearest way that works. */
  function modeFor(c) {
    if (round.mode === 'lyssna' && c.kind !== 'word') return 'skriv';
    if (round.mode === 'bygg' && !W.build(c)) return c.kind === 'forms' ? 'skriv' : 'valj';
    return round.mode;
  }

  /* The three wrong answers come from the same theme, the same way round. */
  function poolFor(c) {
    const t = P.topicById(c.topic);
    return t ? P.cardsOf(t, t.kind ? 'till' : c.dir) : round.cards;
  }

  function askText(c, mode) {
    if (mode === 'lyssna') return c.dir === 'fran' ? 'Skriv vad ordet betyder' : 'Skriv ordet du hör';
    if (c.kind === 'word') return c.dir === 'till' ? `på ${P.langName(c.lang)}` : 'på svenska';
    return c.ask;
  }

  const shownAnswer = c => (c.kind === 'forms' ? c.full : c.kind === 'genus' || c.kind === 'konj' ? c.say : c.answer);

  function turn(side) {
    $('fc-card').dataset.side = side;
    /* A field that keeps the focus is not hidden from a screen reader. */
    const front = $('fc-front');
    front.setAttribute('aria-hidden', String(side !== 'front' && !front.contains(document.activeElement)));
    $('fc-back').setAttribute('aria-hidden', String(side !== 'back'));
  }

  function setFeedback(text, tone) {
    const el = $('fc-feedback');
    el.textContent = text;
    el.dataset.tone = tone || '';
  }

  function setVerdict(html, tone) {
    const el = $('fc-verdict');
    el.innerHTML = html;
    el.dataset.tone = tone || '';
  }

  /* Every size on a card goes with the size of the card, but how much room a
     word takes goes with the word: "los pantalones cortos" is twenty letters
     to build. What does not fit is made smaller a step at a time, down to 60
     per cent with its words whole, and only then is a word broken in two. The
     field stays as it is: an iPhone zooms into letters under 16px. */
  const SHRINKS = '.fc-pic, .fc-prompt, .fc-say-big, .fc-answer, .fc-slots, .wk-verdict';

  /* How far what is on a card goes outside it, or outside its own place there,
     in px. A small text that ends in three dots where there is no room for it
     does not, nor do the tails of letters on lines close together. The places
     to build on have edges, and want a little room under them. */
  function outside(face) {
    const right = face.offsetLeft + face.offsetWidth, foot = face.offsetTop + face.offsetHeight;
    const under = e => (e.id === 'fc-answerbox' && !$('fc-slots').hidden ? 2 : 0);
    const over = (e) => {
      const { textOverflow, fontSize } = getComputedStyle(e);
      return textOverflow === 'ellipsis' ? 0 : Math.max(e.scrollWidth - e.clientWidth - 1, e.matches(SHRINKS) ? e.scrollHeight - e.clientHeight - 1 - parseFloat(fontSize) / 4 : 0);
    };
    return Math.max(0, ...[...face.children].filter(e => e.offsetWidth).map(e => Math.max(face.offsetTop - e.offsetTop, e.offsetTop + e.offsetHeight + under(e) - foot,
      face.offsetLeft - e.offsetLeft, e.offsetLeft + e.offsetWidth - right, over(e))));
  }

  function fit() {
    for (const face of $('fc-card').querySelectorAll('.fc-face')) {
      const parts = [...face.querySelectorAll(SHRINKS)];
      for (const e of parts) e.style.fontSize = '';
      const sizes = parts.map(e => parseFloat(getComputedStyle(e).fontSize));
      const set = ([whole, part]) => {
        face.dataset.whole = String(whole);
        parts.forEach((e, i) => { e.style.fontSize = part === 100 ? '' : `${sizes[i] * part / 100}px`; });
      };
      /* As large as fits; and where nothing does, as large as does not make it worse. */
      let best = null, least = Infinity;
      for (const [whole, end] of [[true, 60], [false, 40]]) for (let part = 100; part >= end && least > 0; part -= 5) {
        set([whole, part]);
        const over = outside(face);
        if (over < least) { least = over; best = [whole, part]; }
      }
      set(best);
    }
    /* The first card may be the first to need its font, and is measured again
       when that has come. (Safari has no loadingdone event.) */
    if (document.fonts.status === 'loading') document.fonts.ready.then(() => { fitAnswers(); if (round) fit(); });
  }

  /* Four answers, and the words of a phrase to build, are as large as leaves
     room for the rest: a card with a quarter of the height, the tip, and three
     lines about the answer. How much they take goes by where their
     lines break and by the order they lie in, so it is measured: as they are,
     then with more of the width, and then smaller a step at a time; the four
     two by two, or if that does not do one over the other. A word is broken in
     two only where none of it helps. */
  const TIGHTER = [[false, 1], [true, 1], [true, 0.94], [true, 0.88], [true, 0.82], [true, 0.76], [true, 0.7], [true, 0.66]]
    .flatMap(step => [[2, ...step], [1, ...step]]);

  function fitAnswers() {
    const rc = round && round.card, four = !!rc && rc.mode === 'valj';
    if (!rc || (!four && !(rc.build && (rc.build.words || rc.build.bits)))) return;
    /* Built, the tiles are gone from beside the card, and answered, the four are still there. */
    if (round.phase !== 'answer' && !(four && round.phase === 'feedback')) return;
    const view = $('fc-practice'), box = $(four ? 'fc-choices' : 'fc-tiles'), side = box.closest('.wk-side');
    const hint = $('fc-hint'), said = $('fc-feedback'), { phase } = view.dataset, asked = !hint.hidden;
    const set = ([whole, beside, long, size]) => {
      box.dataset.whole = String(whole);
      box.dataset.beside = beside;
      box.dataset.long = String(long);
      view.style.setProperty('--fc-fit', size);
    };
    const lay = (as, tip, lines) => {
      view.dataset.phase = as;
      hint.hidden = !tip;
      said.style.minHeight = lines ? `${lines * parseFloat(getComputedStyle(said).lineHeight)}px` : '';
    };
    const lack = (...state) => {
      lay(...state);
      return Math.max(side.scrollHeight - side.clientHeight - 1, view.clientHeight / 4 - $('fc-deck').offsetHeight);
    };
    if (four && !asked) fillHint(rc);
    let best = null, least = Infinity;
    for (const whole of four ? [true, false] : [true]) for (const step of TIGHTER) {
      if (least <= 0) break;
      if (step[0] === 1 && !four) continue;
      set([whole, ...step]);
      /* Before it is answered the tip can be asked for, or a tile be put in its place for one. */
      const over = Math.max(...[...box.children].map(e => e.scrollWidth - e.clientWidth), lack('feedback', false, 3),
        phase === 'answer' ? lack('answer', four, four ? 0 : 3) : 0);
      if (over < least) { least = over; best = [whole, ...step]; }
    }
    set(best);
    lay(phase, asked, 0);
    if (four && !asked) hint.innerHTML = '';
  }

  function showCard() {
    stopTimers();
    if (round.i >= round.cards.length) { finish(); return; }
    const c = round.cards[round.i];
    const mode = modeFor(c);
    const topic = P.topicById(c.topic) || { title: '' };
    const rc = round.card = {
      c, mode, hinted: false, slipped: false, empty: false, typed: '', before: null, mayCount: false, mayAdd: false,
      options: mode === 'valj' ? W.options(c, poolFor(c), Math.random, P.allCards(c)) : null,
      build: null,
    };

    const deck = $('fc-deck');
    deck.style.setProperty('--wk-c', `var(--wk-${topic.color || 'teal'})`);
    $('fc-band-front').textContent = topic.title;
    $('fc-band-back').textContent = topic.title;

    /* The front. */
    $('fc-pic-front').innerHTML = mode === 'lyssna' || c.kind === 'forms' || c.kind === 'konj' ? '' : P.picHtml(c.pic);
    const prompt = $('fc-prompt');
    prompt.dataset.len = mode === 'lyssna' ? '' : P.lengthClass(c.front.text);
    if (mode === 'lyssna') {
      prompt.removeAttribute('lang');
      prompt.innerHTML = '<button type="button" class="fc-say fc-say-big" data-say="listen" data-on-click="fc:say" aria-label="Lyssna igen">🔊</button>';
    } else {
      prompt.lang = c.front.lang;
      const frontSays = c.front.lang !== 'sv' && P.canSpeak(c.lang);
      prompt.innerHTML = `<span class="fc-prompt-text">${P.esc(c.front.text)}</span>`
        + (frontSays ? '<button type="button" class="fc-say" data-say="front" data-on-click="fc:say" aria-label="Lyssna">🔊</button>' : '');
    }
    $('fc-sub').textContent = mode === 'lyssna' ? '' : c.sub || '';
    $('fc-ask').textContent = askText(c, mode);
    const input = $('fc-input');
    input.hidden = !typing(rc);
    input.value = '';
    input.lang = c.answerLang;
    $('fc-q').hidden = mode !== 'vand';

    /* The back. */
    $('fc-pic-back').innerHTML = c.kind === 'forms' || c.kind === 'konj' ? '' : P.picHtml(c.pic);
    const back = $('fc-prompt-back');
    back.lang = c.front.lang;
    back.textContent = c.kind === 'konj' ? `${c.front.text} · ${c.person}` : c.kind === 'genus' ? `${c.front.text} (${c.sub})` : c.front.text;
    const answer = $('fc-answer');
    answer.lang = c.answerLang;
    answer.textContent = shownAnswer(c);
    answer.parentElement.dataset.len = P.lengthClass(shownAnswer(c));
    $('fc-say-back').hidden = !P.canSpeak(c.lang);
    setVerdict('');
    setFeedback('');
    $('fc-hint').hidden = true;
    $('fc-hint').innerHTML = '';

    /* Beside the card: four to choose from, the letters to build with, or the Spanish ones. */
    const choices = $('fc-choices');
    choices.hidden = mode !== 'valj';
    choices.innerHTML = mode === 'valj'
      ? rc.options.map((o, i) => `<button type="button" class="fc-choice" data-i="${i}" lang="${P.esc(c.answerLang)}" data-on-click="fc:choose"><span class="fc-choice-n" aria-hidden="true">${i + 1}</span>${P.esc(o)}</button>`).join('')
      : '';
    choices.dataset.count = rc.options ? rc.options.length : 0;
    setBuild(mode === 'bygg' ? W.build(c) : null);
    P.accentBar($('fc-accents'), 'fc:accent', typing(rc) && c.answerLang === 'es' && c.kind !== 'genus');

    const card = $('fc-card');
    card.classList.add('wk-still');
    turn('front');
    void card.offsetWidth;
    for (const a of card.getAnimations({ subtree: true })) a.cancel();
    card.classList.remove('wk-still');
    move([{ translate: '0 16px', scale: '0.97' }, { translate: '0 0', scale: '1' }], 'front', [0, 1], { duration: 220, easing: 'ease-out' });

    round.phase = 'answer';
    $('fc-round-count').innerHTML = `<span class="fc-count-word">Kort </span>${round.i + 1} av ${round.cards.length}`;
    renderActions();
    renderPiles();
    fitAnswers();
    fit();
    if (typing(rc)) input.focus({ preventScroll: true });
    else if (mode === 'valj') choices.querySelector('button').focus({ preventScroll: true });
    else if (mode === 'bygg') $('fc-tiles').focus({ preventScroll: true });
    else deck.focus({ preventScroll: true });
    if (mode === 'lyssna') setTimeout(() => { if (round && round.card === rc) P.say(c.say, c.lang); }, 250);
  }

  function renderActions() {
    const rc = round.card;
    const button = (cls, action, text, more = '') => `<button type="button" class="wk-btn ${cls}" data-on-click="${action}"${more}>${P.esc(text)}</button>`;
    let html = '';
    if (round.phase === 'answer') {
      html = button('wk-btn-quiet', 'fc:hint', 'Tips', rc.hinted && rc.mode !== 'bygg' ? ' disabled' : '');
      if (typing(rc)) html += button('wk-btn-go', 'fc:submit', rc.empty ? 'Visa svaret' : 'Svara', ' id="fc-submit"');
      else if (rc.mode === 'vand') html += button('wk-btn-go', 'fc:flip', 'Vänd kortet', ' id="fc-flip"');
    } else if (round.phase === 'feedback') {
      if (rc.mayCount) html += button('wk-btn-quiet', 'fc:countRight', 'Räkna som rätt', ' id="fc-count"');
      if (rc.mayAdd) html += button('wk-btn-quiet', 'fc:addAnswer', rc.typed.length <= 20 ? `Lägg till ”${rc.typed}” i listan` : 'Lägg till ditt svar i listan', ' id="fc-add"');
      html += button('wk-btn-go', 'fc:next', round.i + 1 < round.cards.length ? 'Nästa kort →' : 'Se hur det gick →', ' id="fc-next"');
    } else if (round.phase === 'judge') {
      html = button('wk-btn-ova', 'fc:judge', '← Öva mer', ' data-kan="0"')
        + button('wk-btn-kan', 'fc:judge', 'Kan →', ` data-kan="1"${rc.hinted ? ' disabled' : ''}`);
    }
    $('fc-actions').innerHTML = html;
    $('fc-practice').dataset.phase = round.phase;
  }

  /* ── Writing the word ────────────────────────────────────────────────── */

  const NOTHING_WRITTEN = 'Skriv ditt svar först. Vet du inte? Tryck en gång till, så visas det.';

  function submit() {
    const rc = round && round.card;
    if (!rc || round.phase !== 'answer' || !typing(rc)) return;
    const input = $('fc-input');
    const res = P.judge(rc.c, input.value, { heard: rc.mode === 'lyssna' });
    if (res.verdict === 'empty' && !rc.empty) {
      rc.empty = true;
      setFeedback(NOTHING_WRITTEN, 'info');
      renderActions();
      if (!P.reduceMotion()) {
        input.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' },
          { transform: 'translateX(0)' }], { duration: 240 });
      }
      input.focus({ preventScroll: true });
      return;
    }
    rc.typed = input.value.trim();
    settle(res);
  }

  /* Something is being written after all. */
  function onTyped() {
    const rc = round && round.card;
    if (!rc) return;
    const input = $('fc-input');
    if (round.phase !== 'answer') { input.value = rc.typed; return; }
    if (!rc.empty || !input.value) return;
    rc.empty = false;
    setFeedback('');
    renderActions();
  }

  function accentKey(ch) {
    const input = $('fc-input');
    if (!round || round.phase !== 'answer' || input.hidden) return;
    input.setRangeText(ch, input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length, 'end');
    input.focus({ preventScroll: true });
    onTyped();
  }

  /* ── Choosing among four ─────────────────────────────────────────────── */

  const free = { accents: 'valfri', article: 'valfri' };

  function choose(i) {
    if (!round || round.phase !== 'answer' || round.card.mode !== 'valj') return;
    const rc = round.card;
    const picked = rc.options[i];
    if (picked == null) return;
    rc.typed = picked;
    for (const b of $('fc-choices').querySelectorAll('button')) {
      const o = rc.options[Number(b.dataset.i)];
      b.disabled = true;
      if (P.judge(rc.c, o, free).ok) b.dataset.state = 'right';
      else if (Number(b.dataset.i) === i) b.dataset.state = 'wrong';
    }
    settle(P.judge(rc.c, picked, free));
  }

  /* ── Building the word ───────────────────────────────────────────────── */

  /*
    build = what FC_WORDS.build says of the word - its parts, and the pieces
    that go between those given - and with it
      order   the tiles as they lie, by the number of their piece
      placed  per place the tile that is on it, or null
      last    the places in the order they were filled, for Backspace
      typing  the tile that a letter on the keyboard has put, its place, and
              what has been typed of it
      wrong   the places shown to be wrong, until those tiles go back
  */

  function setBuild(b) {
    const slots = $('fc-slots'), tiles = $('fc-tiles');
    slots.hidden = tiles.hidden = !b;
    slots.innerHTML = tiles.innerHTML = '';
    if (!b) return;
    round.card.build = { ...b, order: FC_SPELL.mixed(b.pieces, Math.random), placed: b.pieces.map(() => null), last: [], wrong: [] };
    const { c } = round.card;
    slots.lang = tiles.lang = c.answerLang;
    slots.dataset.words = tiles.dataset.words = String(b.words);
    slots.dataset.bits = String(b.bits);
    tiles.dataset.long = 'false';
    slots.setAttribute('aria-label', b.words ? 'Orden du har lagt' : b.bits ? 'Bitarna du har lagt' : 'Bokstäverna du har lagt');
    /* A word is not broken in two, but one so long that it comes in bits: what stands between two spaces is kept together. */
    const words = [[]];
    for (const p of b.parts) {
      if (typeof p === 'number') { words[words.length - 1].push(`<button type="button" class="fc-slot" data-slot="${p}" data-on-click="fc:slot"></button>`); continue; }
      p.split(/(\s+)/).forEach((bit) => {
        if (/^\s+$/.test(bit)) words.push([]);
        else if (bit) words[words.length - 1].push(`<span class="fc-given">${P.esc(bit)}</span>`);
      });
    }
    /* The longest word has to fit across the card: the places are sized by it. */
    slots.style.setProperty('--n', Math.max(...words.map(w => w.length)));
    slots.innerHTML = words.filter(w => w.length).map(w => `<span class="fc-slotword">${w.join('')}</span>`).join(' ');
    if (b.bits) for (const slot of slots.querySelectorAll('.fc-slot')) slot.style.setProperty('--l', b.pieces[slot.dataset.slot].length);
    tiles.innerHTML = round.card.build.order
      .map(t => `<button type="button" class="fc-tile" data-tile="${t}" data-on-click="fc:tile">${P.esc(b.pieces[t])}</button>`).join('');
    drawBuild();
  }

  function drawBuild() {
    const b = round.card.build;
    for (const slot of $('fc-slots').querySelectorAll('.fc-slot')) {
      const k = Number(slot.dataset.slot), t = b.placed[k];
      slot.textContent = t == null ? '' : b.pieces[t];
      slot.dataset.state = t == null ? 'empty' : b.wrong.includes(k) ? 'wrong' : 'filled';
      slot.setAttribute('aria-label', t == null ? `Plats ${k + 1}, tom` : `Plats ${k + 1}: ${b.pieces[t]}${b.wrong.includes(k) ? ', fel' : ''}`);
    }
    for (const tile of $('fc-tiles').querySelectorAll('.fc-tile')) {
      const used = b.placed.includes(Number(tile.dataset.tile));
      if (used && tile === document.activeElement) $('fc-tiles').focus({ preventScroll: true });
      tile.disabled = used;
    }
    /* A word in its place is as wide as it is long. */
    if (b.words || b.bits) fit();
  }

  const building = () => !!round && round.phase === 'answer' && round.card.mode === 'bygg';

  /* The tiles that were wrong go back to the others. */
  function giveBack() {
    clearTimeout(buildTimer);
    const b = round.card.build;
    if (!b.wrong.length) return;
    for (const k of b.wrong) b.placed[k] = null;
    b.last = b.last.filter(k => !b.wrong.includes(k));
    b.wrong = [];
    drawBuild();
  }

  const samePiece = (b, t, k) => b.pieces[t].toLowerCase() === b.pieces[k].toLowerCase();

  function put(t, place) {
    const b = round.card.build;
    const k = place ?? b.placed.indexOf(null);
    if (k < 0 || t == null || b.placed.includes(t)) return;
    b.placed[k] = t;
    b.last.push(k);
    drawBuild();
    if (!b.placed.includes(null)) checkBuild();
  }

  function pressTile(t) {
    if (!building()) return;
    giveBack();
    put(t);
  }

  function takeBack(k) {
    if (!building()) return;
    giveBack();
    const b = round.card.build;
    const place = k ?? b.last[b.last.length - 1];
    if (place == null || b.placed[place] == null) return;
    b.placed[place] = null;
    b.last = b.last.filter(x => x !== place);
    drawBuild();
  }

  /* A letter on the keyboard is the tile with that letter on it, or of longer
     pieces the one that begins with it. The other letters of such a piece may
     be typed too. They are in place already, or tell that it was another of
     those that begin so: "st" and not "su", "I" and not "in". */
  function typeTile(ch) {
    giveBack();
    const b = round.card.build;
    const key = ch.toLowerCase();
    const plain = t => W.stripAccents(b.pieces[t].toLowerCase());
    const left = () => b.order.filter(t => !b.placed.includes(t));
    const { typing } = b;
    if (typing && typing.place === b.last[b.last.length - 1] && typing.t === b.placed[typing.place]) {
      const was = W.stripAccents(typing.text), is = W.stripAccents(typing.text + key);
      const instead = (t) => { b.placed[typing.place] = typing.t = t; drawBuild(); };
      const goesOn = [typing.t, ...left()].find(t => plain(t).startsWith(is));
      if (goesOn != null) {
        typing.text += key;
        if (goesOn !== typing.t) instead(goesOn);
        return;
      }
      const whole = plain(typing.t) === was ? null : left().find(t => plain(t) === was);
      if (whole != null) instead(whole);
    }
    const t = left().find(x => b.pieces[x].toLowerCase().startsWith(key)) ?? left().find(x => plain(x).startsWith(W.stripAccents(key)));
    if (t == null) return;
    b.typing = { t, place: b.placed.indexOf(null), text: key };
    put(t);
  }

  function checkBuild() {
    const rc = round.card, b = rc.build;
    const text = b.parts.map(p => (typeof p === 'string' ? p : b.pieces[b.placed[p]])).join('');
    const wrong = b.placed.map((t, k) => (samePiece(b, t, k) ? -1 : k)).filter(k => k >= 0);
    if (!wrong.length || P.judge(rc.c, text).ok) {
      rc.typed = text;
      settle({ ok: true, verdict: 'right', best: b.target, note: '' });
      return;
    }
    rc.slipped = true;
    b.wrong = wrong;
    drawBuild();
    setFeedback(wrong.length < b.placed.length ? 'Inte riktigt. Det som är rätt ligger kvar – försök igen.' : 'Inte riktigt – försök igen.', 'ova');
    P.sound('okay');
    buildTimer = setTimeout(() => { if (building()) giveBack(); }, 1000);
  }

  /* The next piece that is not yet right, put in its place. */
  function buildHint() {
    giveBack();
    const rc = round.card, b = rc.build;
    const k = b.placed.findIndex((t, i) => t == null || !samePiece(b, t, i));
    if (k < 0) return;
    const clear = (i) => { b.placed[i] = null; b.last = b.last.filter(x => x !== i); };
    if (b.placed[k] != null) clear(k);
    let t = b.order.find(x => !b.placed.includes(x) && samePiece(b, x, k));
    if (t == null) {
      /* It lies in another place, where it is wrong. */
      const from = b.placed.findIndex((x, i) => x != null && samePiece(b, x, k) && !samePiece(b, x, i));
      t = b.placed[from];
      clear(from);
    }
    setFeedback(`”${b.pieces[t]}” ligger på sin plats.${rc.hinted ? '' : ' Med tipset hamnar ordet i Öva mer-högen den här gången.'}`, 'info');
    rc.hinted = true;
    P.sound('hint');
    put(t, k);
  }

  /* ── The answer is in ────────────────────────────────────────────────── */

  /* A miss beside the right word, with the letters that differ marked. */
  function showMiss(rc, res) {
    const { c } = rc;
    const marks = typing(rc) ? W.compare(c, rc.typed, { ...P.judgeOpts(), heard: rc.mode === 'lyssna' }) : null;
    if (res.verdict === 'empty') setVerdict('');
    else setVerdict(`Du ${rc.mode === 'valj' ? 'valde' : 'skrev'} ${marks ? P.marksHtml(marks.typed) : P.esc(rc.typed)}`, 'ova');
    const shown = shownAnswer(c);
    if (marks && marks.right && shown.endsWith(marks.best)) {
      $('fc-answer').innerHTML = P.esc(shown.slice(0, shown.length - marks.best.length)) + P.marksHtml(marks.right);
    }
  }

  function missText(rc, res) {
    const { c } = rc;
    const heard = rc.mode === 'lyssna';
    const answer = c.kind === 'forms' ? `${c.base} – ${c.answer}` : shownAnswer(c);
    if (res.verdict === 'empty') return W.ended(heard && c.dir === 'fran' ? `Du hörde ${c.say}: ${answer}` : `Det heter ${answer}`);
    if (res.note && res.verdict !== 'other') return `${res.note} Ordet läggs i Öva mer-högen.`;
    const what = !heard ? `det heter ${answer}` : c.dir === 'fran' ? `du hörde ${c.say}: ${answer}` : `ordet du hörde var ${answer}`;
    return W.ended(`Inte riktigt – ${what}`) + (res.note ? ` ${res.note}` : '');
  }

  function settle(res) {
    const rc = round.card;
    const { c } = rc;
    const kan = res.ok && !rc.hinted && !rc.slipped;
    rc.before = P.statOf(c.key) ? { ...P.statOf(c.key) } : null;
    /* A list may lack an answer that is right too; then the pupil says so. */
    rc.mayCount = !res.ok && typing(rc) && !rc.hinted && !!rc.typed;
    answered(kan, res.ok ? null : rc.typed || null);

    if (res.ok) setVerdict('✓ Rätt', kan ? 'kan' : 'ova');
    else showMiss(rc, res);
    let message, wait = 2800;
    if (kan && !res.note) { message = 'Rätt!'; wait = 1100; }
    else if (kan) message = res.note;
    else if (res.ok && rc.hinted) message = 'Rätt! Du tog hjälp av tipset, så ordet läggs i Öva mer-högen den här gången.';
    else if (res.ok) message = 'Nu är det rätt! Ordet läggs i Öva mer-högen den här gången.';
    else { message = missText(rc, res); wait = 0; }
    setFeedback(message, kan ? 'kan' : 'ova');

    turn('back');
    P.sound('flip');
    /* Nearly right - a letter off, an accent or el/la missing - is the softer
       note, like right with the hint: only a wrong word gets the uh-oh. */
    const near = res.ok || ['almost', 'accent', 'article', 'empty'].includes(res.verdict);
    P.sound(kan ? 'right' : near ? 'okay' : 'wrong', 0.16);
    round.phase = 'feedback';
    renderActions();
    renderSteps();
    fit();
    if (P.settings().speak) setTimeout(() => { if (round && round.card === rc) P.say(c.say, c.lang); }, afterChime(P.reduceMotion() ? 0 : 350));
    const flipTime = P.reduceMotion() ? 0 : 450;
    if (wait) advanceTimer = setTimeout(advance, flipTime + wait);
    else focusNext();
  }

  /* On a phone the field keeps the focus, and with it the keyboard, whose
     key goes on to the next card. */
  function focusNext() {
    const input = $('fc-input');
    if (matchMedia('(pointer: coarse)').matches && document.activeElement === input) return;
    $('fc-next').focus({ preventScroll: true });
  }

  /* With the sound effects on, a word is read out once the chime has
     rung, not on top of it. */
  const afterChime = ms => (P.settings().sound ? 650 : ms);

  function answered(kan, typed) {
    P.record(round.card.c.key, kan);
    round.results[round.i] = { kan, typed };
    round.pending = kan ? 'kan' : 'ova';
    keep();
  }

  /* "Räkna som rätt": the word as if it had been right all along. */
  function countRight() {
    const rc = round && round.card;
    if (!rc || round.phase !== 'feedback' || !rc.mayCount) return;
    /* As many times asked as it says by now: another device may have asked too, if one has been long about it. */
    const { n, w } = P.statOf(rc.c.key) || { n: 1, w: 1 };
    P.putStat(rc.c.key, W.nextStat({ ...(rc.before || { n: 0, w: 0, box: 0, d: '' }), n: n - 1, w: w - 1 }, true, P.today()));
    round.results[round.i] = { kan: true, typed: null };
    round.pending = 'kan';
    keep();
    rc.mayCount = false;
    rc.mayAdd = FC_LISTS.canAdd(rc.c, rc.typed);
    setVerdict(`Du skrev ${P.esc(rc.typed)}`, 'kan');
    setFeedback(rc.mayAdd ? 'Räknas som rätt. Ska det vara rätt nästa gång också?' : 'Räknas som rätt.', 'kan');
    P.sound('right');
    renderActions();
    renderSteps();
    focusNext();
  }

  function addAnswer() {
    const rc = round && round.card;
    if (!rc || round.phase !== 'feedback' || !rc.mayAdd) return;
    rc.mayAdd = false;
    const name = FC_LISTS.addAnswer(rc.c, rc.typed);
    setFeedback(name ? `”${rc.typed}” står nu i listan ${name} och är rätt nästa gång också.` : 'Det gick inte att lägga till i listan.', name ? 'kan' : 'ova');
    renderActions();
    focusNext();
  }

  /* ── Judging oneself ─────────────────────────────────────────────────── */

  function flip() {
    if (!round || round.phase !== 'answer' || round.card.mode !== 'vand') return;
    const rc = round.card;
    turn('back');
    round.phase = 'judge';
    if (rc.hinted) setFeedback('Du tog hjälp av tipset, så ordet läggs i Öva mer-högen den här gången.', 'ova');
    else setFeedback('Kunde du? Lägg kortet i rätt hög.');
    renderActions();
    P.sound('flip');
    if (P.settings().speak) setTimeout(() => { if (round && round.card === rc) P.say(rc.c.say, rc.c.lang); }, P.settings().sound ? 250 : 0);
    $('fc-deck').focus({ preventScroll: true });
  }

  function judge(kanSaid) {
    if (!round || round.phase !== 'judge') return;
    const kan = kanSaid && !round.card.hinted;
    answered(kan, null);
    if (kan) P.sound('right');
    advance();
  }

  /* ── On to the next ──────────────────────────────────────────────────── */

  /* The card moves and the side that is up fades. A card that fades itself is
     laid flat by the browser meanwhile, and then shows its front through its
     back. */
  function move(keyframes, side, opacity, timing) {
    if (P.reduceMotion()) return null;
    $(`fc-${side}`).animate({ opacity }, timing);
    return $('fc-card').animate(keyframes, timing);
  }

  function advance() {
    if (!round || (round.phase !== 'feedback' && round.phase !== 'judge')) return;
    stopTimers();
    const r = round;
    r.phase = 'moving';
    renderActions();
    const next = () => {
      if (round !== r || r.phase !== 'moving') return;
      P.sound('land');
      r.i += 1;
      renderPiles();
      showCard();
    };
    if (P.reduceMotion()) { next(); return; }
    const from = $('fc-deck').getBoundingClientRect();
    const to = $(`wk-pile-${r.pending}`).querySelector('.wk-pile-stack').getBoundingClientRect();
    /* No room for the piles above the keyboard of a phone on its side. */
    if (!to.width) { next(); return; }
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const scale = Math.max(0.12, to.width / from.width);
    const fly = move([{ transform: 'rotateY(180deg)' }, { transform: `translate(${dx}px, ${dy}px) rotateY(180deg) scale(${scale})` }],
      'back', [1, 0.35], { duration: 380, easing: 'cubic-bezier(.45,.05,.75,.5)', fill: 'forwards' });
    fly.finished.then(next, next);
  }

  function fillHint(rc) {
    const box = $('fc-hint');
    /* With pictures off, or listening, the picture is part of the hint. */
    const pic = rc.c.kind === 'word' && (!P.settings().pics || rc.mode === 'lyssna') ? P.picHtml(rc.c.pic, true) : '';
    const letters = W.hint(rc.c);
    box.dataset.len = P.lengthClass(letters);
    box.dataset.long = String(letters.length > 80);
    box.innerHTML = `<p class="wk-hint-text fc-hint-letters" lang="${P.esc(rc.c.answerLang)}">${P.esc(letters)}</p>`
      + (pic ? `<p class="fc-hint-pic">${pic}</p>` : '')
      + '<p class="wk-hint-note">Med tipset hamnar ordet i Öva mer-högen den här gången.</p>';
  }

  function showHint() {
    if (!round || round.phase !== 'answer') return;
    const rc = round.card;
    if (rc.mode === 'bygg') { buildHint(); return; }
    if (rc.hinted) return;
    rc.hinted = true;
    fillHint(rc);
    $('fc-hint').hidden = false;
    P.sound('hint');
    renderActions();
    /* The tip is given once, and its button can be pressed no more: on to what answers. */
    const on = typing(rc) ? $('fc-input') : rc.mode === 'valj' ? $('fc-choices').querySelector('button') : $('fc-flip');
    on.focus({ preventScroll: true });
  }

  /* ── After the round ─────────────────────────────────────────────────── */

  /* What is selected and has not been asked since the first round. */
  const rest = r => (r.pool || P.selectedCards(r.ids)).filter(c => !r.asked.has(wordOf(c)));

  function chipHtml(o) {
    if (o.typed == null) return `<li class="wk-chip">${P.esc(P.cardLine(o.c))}</li>`;
    const marks = W.compare(o.c, o.typed, P.judgeOpts());
    return `<li class="wk-chip">${P.esc(P.cardLine(o.c))} <span class="wk-chip-typed">(du svarade ${marks ? P.marksHtml(marks.typed) : P.esc(o.typed)})</span></li>`;
  }

  function finish() {
    stopTimers();
    const r = round;
    r.phase = 'done';
    for (const c of r.cards) r.asked.add(wordOf(c));
    const ova = inPile(false), n = ova.length;
    const more = rest(r).length;
    /* After the last card's tap into its pile. */
    P.sound(n ? 'done' : 'allKan', 0.12);
    $('fc-sum-title').textContent = n ? 'Högen är slut' : 'Alla kort hamnade i Kan-högen!';
    $('fc-sum-kan').textContent = r.cards.length - n;
    $('fc-sum-ova').textContent = n;
    const some = Math.min(more, P.settings().count || more);
    const button = (go, action, text) => `<button type="button" class="wk-btn${go ? ' wk-btn-go' : ''}" data-on-click="${action}">${text}</button>`;
    $('fc-sum-actions').innerHTML = (n ? button(true, 'fc:again', `Öva på ${n === 1 ? 'ordet' : `de ${n} orden`} igen`) : '')
      + (more ? button(!n, 'fc:more-cards', more === 1 ? 'Sista kortet' : some < more ? `Nästa ${some} kort` : `De ${more} kort som är kvar`) : '')
      + button(false, 'fc:repeat', more ? 'Samma kort igen' : 'Hela högen igen')
      + '<button type="button" class="wk-btn wk-btn-quiet" data-on-click="fc:home">Välj andra ord</button>';
    $('fc-sum-list').innerHTML = n ? `<p class="wk-sum-lead">Ord att öva mer på:</p><ul class="wk-chips">${ova.map(chipHtml).join('')}</ul>` : '';
    P.showView('summary');
    $('fc-sum-actions').querySelector('button').focus({ preventScroll: true });
  }

  const goOn = r => ({ pile: r.pile, asked: r.asked, pool: r.pool });
  /* What the round is about; its list may have been taken away meanwhile. */
  const MORE = 'Öva mer · ';
  const base = r => P.roundTitle(r.ids) || r.title.replace(MORE, '');

  function moreCards() {
    const r = round, pool = rest(r);
    if (pool.length) start(r.ids, { asked: r.asked, pool, title: base(r) });
    else P.wordsGone();
  }

  /* ── Keys ────────────────────────────────────────────────────────────── */

  function onKey(e) {
    if (!round || !round.card || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const onButton = e.target && e.target.tagName === 'BUTTON';
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const { phase, card: { mode, hinted } } = round;
    const go = key === 'Enter' || key === ' ';
    let act = null;
    if (phase === 'feedback' && !onButton && go) act = advance;
    else if (phase === 'answer' && mode === 'vand' && !onButton && go) act = flip;
    else if (phase === 'judge' && (key === 'ArrowRight' || key === 'k')) act = () => { if (!hinted) judge(true); };
    else if (phase === 'judge' && (key === 'ArrowLeft' || key === 'ö' || key === 'o')) act = () => judge(false);
    else if (phase === 'answer' && mode === 'valj' && /^[1-4]$/.test(key)) act = () => choose(Number(key) - 1);
    else if (phase === 'answer' && mode === 'bygg' && key === 'Backspace') act = () => takeBack();
    else if (phase === 'answer' && mode === 'bygg' && /^[\p{L}\p{N}]$/u.test(key)) act = () => typeTile(key);
    if (act) { e.preventDefault(); act(); return; }
    /* Typing with the answer out of focus puts the letter in it. */
    const input = $('fc-input');
    if (phase === 'answer' && typing(round.card) && /^\p{L}$/u.test(key) && document.activeElement !== input) input.focus({ preventScroll: true });
  }

  function actions() {
    return {
      'fc:answerKey': (e) => {
        if (e.key !== 'Enter' || e.isComposing) return;
        e.preventDefault();
        if (round && round.phase === 'answer') submit();
        else advance();
      },
      'fc:answerTyped': () => onTyped(),
      'fc:submit': () => submit(),
      'fc:choose': (e, el) => choose(Number(el.dataset.i)),
      'fc:tile': (e, el) => pressTile(Number(el.dataset.tile)),
      'fc:slot': (e, el) => takeBack(Number(el.dataset.slot)),
      'fc:accent': (e, el) => accentKey(el.dataset.char),
      'fc:hint': () => showHint(),
      'fc:flip': () => flip(),
      'fc:tapCard': (e) => {
        if (!round || round.phase !== 'answer' || e.target.closest('button, input')) return;
        if (round.card.mode === 'vand') flip();
        else if (typing(round.card)) $('fc-input').focus({ preventScroll: true });
      },
      /* The front reads out only what the front shows: "ser", not the
         "vosotros sois" of its back, nor the el of "el perro". */
      'fc:say': (e, el) => {
        if (!round || !round.card) return;
        const { c } = round.card;
        P.sayPressed(el.dataset.say === 'front' ? c.front.text : c.say, c.lang);
        if (typing(round.card) && round.phase === 'answer') $('fc-input').focus({ preventScroll: true });
      },
      'fc:judge': (e, el) => judge(el.dataset.kan === '1'),
      'fc:pile': (e, el) => {
        if (!round || round.phase !== 'judge') return;
        if (el.dataset.pile === 'kan' && round.card.hinted) return;
        judge(el.dataset.pile === 'kan');
      },
      'fc:next': () => advance(),
      'fc:countRight': () => countRight(),
      'fc:addAnswer': () => addAnswer(),
      'fc:again': () => { const r = round; start(r.ids, { ...goOn(r), cards: inPile(false).map(o => o.c), title: `${MORE}${base(r)}` }); },
      'fc:more-cards': () => moreCards(),
      'fc:repeat': () => { const r = round; start(r.ids, { ...goOn(r), cards: r.pile, title: base(r) }); },
    };
  }

  function init(page) {
    P = page;
    $ = page.$;
    /* One field lasts the whole round, and keeps the focus while the card is
       turned: a phone closes its keyboard for a field that is locked, left or
       replaced, and does not open it again by itself. So what has been
       answered is held here instead. */
    $('fc-input').addEventListener('beforeinput', (e) => { if (round && round.phase !== 'answer') e.preventDefault(); });
    /* A tip, a keyboard or a turned phone changes the card's size, or only
       that of its place, by which the picture stands over the word or beside it. */
    const sizes = new ResizeObserver(() => { if (round) fit(); });
    for (const e of [$('fc-deck'), $('fc-deck').closest('.wk-deckbox')]) sizes.observe(e);
    /* Another window, other sizes for what answers. That moves the card too,
       which may not be done while its size is being told. */
    new ResizeObserver(() => requestAnimationFrame(fitAnswers)).observe($('fc-practice'));
    /* A key held down answers once: the Enter that answers must not go on to
       the next card as well. */
    document.addEventListener('keydown', (e) => {
      if (!e.repeat || !round || round.phase === 'done' || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }

  const inspect = () => round && {
    phase: round.phase, i: round.i, n: round.cards.length, title: round.title,
    kan: round.results.filter(r => r.kan).length, ova: round.results.filter(r => !r.kan).length,
    keys: round.cards.map(c => c.key), results: round.results.map(r => ({ ...r })), asked: round.asked.size,
    ...(round.card && {
      mode: round.card.mode, key: round.card.c.key, kind: round.card.c.kind, dir: round.card.c.dir, topic: round.card.c.topic,
      answer: round.card.c.kind === 'forms' ? `${round.card.c.past[0]} ${round.card.c.part[0]}` : round.card.c.answer,
      options: round.card.options, front: round.card.c.front.text, say: round.card.c.say,
      build: round.card.build && { pieces: round.card.build.pieces.slice(), order: round.card.build.order.slice(), placed: round.card.build.placed.slice(), wrong: round.card.build.wrong.slice() },
    }),
  };

  return { init, actions, start, resume, leave, openChanged, onKey, inspect };
})();

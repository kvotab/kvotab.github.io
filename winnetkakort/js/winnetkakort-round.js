/* ==========================================================================
   WINNETKAKORT - THE PRACTICE

   A round, card by card, and what is shown when it is over.

   The Winnetka routine, as the page runs it:

     - A round goes through the chosen cards once, in shuffled order.
     - A card answered right, within the time limit and without the hint,
       goes to Kan; anything else to Öva mer.
     - When the round is over, the Öva mer pile is offered as the next round,
       until it is empty.

   A round of one minute goes on with the pile, over and over, until the
   time for answering is used up: the clock runs only while a card is up.

   Every round has a clock of its own, which stands still while the round is
   paused; it pauses by itself when the page is out of sight, so a card is
   never slow because the phone rang.
   ========================================================================== */

const WK_ROUND = (() => {
  'use strict';

  const S = WK_SETS, P = WK_PLAN, D = WK_DRAW;
  const $ = id => document.getElementById(id);
  const esc = kvotEscapeHtml;
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const MINUTE = 60000;
  const FLIP = 450; // the card's turn, as in winnetkakort.css

  let round = null;
  let tickTimer = 0, advanceTimer = 0, minuteTimer = 0;

  const clock = () => round.base + (round.since === null ? 0 : performance.now() - round.since);
  const pile = name => round.done.filter(x => x.kan === (name === 'kan'));
  /* Each card once: in a minute the same one can be missed again. */
  const missed = () => [...new Set(pile('ova').map(x => x.fact))];
  const answerUp = () => !!round && round.phase === 'answer' && !round.paused;
  /* While the card is turning, no press is about what it says: OK tapped twice
     would put it away unseen, and "Vänd kortet" tapped twice in the Kan pile. */
  const turning = () => clock() - round.card.turnedAt < FLIP;

  function stopTimers() {
    clearInterval(tickTimer);
    clearTimeout(advanceTimer);
    clearTimeout(minuteTimer);
  }

  /* ── Starting ────────────────────────────────────────────────────────── */

  function titleOf(ids, kind) {
    const names = ids.map(WK.setOf).filter(Boolean).map(set => set.title); // a pile can have been removed since
    const title = names.length === 1 ? names[0] : names.length === 2 ? names.join(' och ') : `${names.length} högar`;
    return kind === 'igen' ? `Öva mer · ${title}` : title;
  }

  /**
   * Begin a round.
   *
   * @param {string[]} ids - the piles chosen
   * @param {Object} [o]
   * @param {Object[]} [o.facts] - the cards, where they are not all the piles'
   * @param {boolean} [o.again] - they are those just missed, to be gone through again
   */
  function start(ids, { facts = null, again = false } = {}) {
    const all = facts || WK.factsOf(ids);
    if (!all.length) return;
    const count = WK.settings().count;
    const minute = !again && inMinutes(ids);
    /* A pile larger than a round starts with what needs practice most. The
       shuffle first keeps equals in a different order every time. */
    const some = !again && count > 0 && all.length > count;
    const cards = some ? P.mostNeeded(WK.shuffle(all.slice()), WK.record, WK.today()).slice(0, count) : all.slice();
    begin({ ids, kind: minute ? 'minut' : again ? 'igen' : 'hog', cards: WK.shuffle(cards), mode: WK.settings().mode, done: [] });
    /* Where somebody is among the page's piles; one of their own is no step on the way. */
    const last = !facts && ids.find(id => S.setById[id]);
    if (last) WK.profile().last = last;
  }

  /* The day's cards are gone through once, whatever a round is set to. */
  const inMinutes = ids => WK.settings().count === WK_KEEP.MINUTE && !ids.includes(WK.DAY);

  function begin(o) {
    stopTimers();
    round = {
      news: 0, ...o, title: titleOf(o.ids, o.kind), minute: o.kind === 'minut', pack: o.cards.slice(),
      i: o.done.length, respMs: o.done.reduce((sum, x) => sum + x.ms, 0),
      pad: o.mode === 'skriv' && WK.padOn(), // for the whole round, whatever is chosen in another tab
      base: 0, since: performance.now(), paused: false, card: null, phase: 'idle',
    };
    round.base = round.respMs;
    WK_HOME.leave();
    $('wk-round-title').textContent = round.title;
    for (const name of ['kan', 'ova']) $(`wk-pile-${name}`).querySelector('.wk-pile-stack').innerHTML = '';
    WK.showView('practice');
    showPause();
    renderPiles();
    renderNumpad();
    tick();
    tickTimer = setInterval(tick, 250);
    showCard();
  }

  /* The round as it stands, to go on with later the same day: the cards done
     and how they went, and those left. A minute is soon played again; it is
     not kept, and one begun before it is not let go. */
  function snapshot() {
    if (round.minute) return WK.profile().round;
    const left = round.cards.slice(round.i + 1);
    if (!left.length) return null;
    const { kind, ids, mode, news } = round;
    return {
      d: WK.today(), kind, ids, mode, news, left: left.map(f => f.key),
      done: round.done.map(x => [x.fact.key, x.form, x.kan ? 1 : 0, Math.round(x.ms), x.typed || '', x.hinted ? 1 : 0]),
    };
  }

  /** The round left earlier today, if there is one that can be gone on with. */
  function unfinished() {
    const r = WK.profile().round;
    if (!r || r.d !== WK.today() || !r.ids.some(WK.setOf) || !r.left.some(WK.factOf)) return null;
    return { title: titleOf(r.ids, r.kind), left: r.left.filter(WK.factOf).length };
  }

  function goOn() {
    const r = WK.profile().round;
    if (!unfinished()) return;
    /* Each card of the piles is taken once: one's own can have two of the
       same sum, 7 · 8 and 7 · ? = 56, told apart by the form they ask in. */
    const here = WK.factsOf(r.ids);
    const take = (key, form) => {
      const same = here.filter(f => f.key === key);
      const f = same.find(x => x.form0 === form) || same[0];
      if (f) here.splice(here.indexOf(f), 1);
      return f || WK.factOf(key);
    };
    const done = r.done.map(([key, form, kan, ms, typed, hinted]) => ({
      fact: take(key, form), form, kan: !!kan, ok: !typed, ms, typed: typed || null, hinted: !!hinted,
    })).filter(x => x.fact);
    for (const x of done) x.q = S.question(x.fact, x.form);
    const left = r.left.map(key => take(key)).filter(Boolean);
    begin({ ids: r.ids, kind: r.kind, mode: r.mode, news: r.news, done, cards: [...done.map(x => x.fact), ...left] });
  }

  /* ── The bar over the card, and the piles ────────────────────────────── */

  /* The card in hand counts while it is up, and what it took when it is turned. */
  function minuteLeft() {
    const now = round.phase === 'answer' ? clock() - round.card.shownAt : round.phase === 'judge' ? round.card.flipMs : 0;
    return Math.max(0, MINUTE - round.respMs - now);
  }

  function tick() {
    if (!round || round.phase === 'done') return;
    const { minute, cards, done, i } = round;
    $('wk-round-count').textContent = minute ? `${done.filter(x => x.ok).length} rätt` : `Kort ${Math.min(i + 1, cards.length)} av ${cards.length}`;
    $('wk-round-time').textContent = WK.mmss(minute ? Math.ceil(minuteLeft() / 1000) * 1000 : clock());
    $('wk-line').style.width = `${100 * (minute ? 1 - minuteLeft() / MINUTE : done.length / cards.length)}%`;
  }

  function renderPiles() {
    for (const name of ['kan', 'ova']) {
      const n = pile(name).length;
      $(`wk-pile-${name}-n`).textContent = n;
      const stack = $(`wk-pile-${name}`).querySelector('.wk-pile-stack');
      const want = Math.min(n, 6);
      /* Slips are added, never redrawn, so each keeps the angle it landed at. */
      while (stack.children.length > want) stack.lastChild.remove();
      while (stack.children.length < want) {
        const slip = document.createElement('span');
        const k = stack.children.length;
        slip.style.setProperty('--r', `${(Math.random() * 10 - 5).toFixed(1)}deg`);
        slip.style.setProperty('--y', `${-k * 3}px`);
        stack.appendChild(slip);
      }
    }
    $('wk-practice').dataset.phase = round.phase;
  }

  function renderNumpad() {
    const pad = $('wk-numpad');
    pad.hidden = !round.pad;
    if (!round.pad || pad.childElementCount) return;
    const KEYS = [
      ['7', '7'], ['8', '8'], ['9', '9'], ['back', '⌫', 'Sudda'],
      ['4', '4'], ['5', '5'], ['6', '6'], ['minus', '−', 'Minustecken'],
      ['1', '1'], ['2', '2'], ['3', '3'], ['comma', ',', 'Decimalkomma'],
      ['0', '0'], ['ok', 'OK', 'Svara'],
    ];
    pad.innerHTML = KEYS.map(([key, label, name]) =>
      `<button type="button" data-key="${key}" data-on-click="wk:key"${name ? ` aria-label="${name}"` : ''}>${label}</button>`).join('');
    /* The keys must not take the focus from the answer: on a desktop with the
       pad switched on, Enter would otherwise press the last key clicked. */
    pad.addEventListener('pointerdown', e => e.preventDefault());
  }

  function renderActions() {
    const { hinted, tip } = round.card || {};
    /* A card somebody has written themselves may have no tip to give. */
    const tips = round.minute ? '' : `<button type="button" class="wk-btn wk-btn-quiet" data-on-click="wk:hint"${hinted || !tip ? ' disabled' : ''}>Tips</button>`;
    let html = '';
    if (round.phase === 'answer') {
      if (round.mode === 'skriv') html = tips + (round.pad ? '' : '<button type="button" class="wk-btn wk-btn-go" data-on-click="wk:submit">Svara</button>');
      else html = tips + '<button type="button" class="wk-btn wk-btn-go" id="wk-flip" data-on-click="wk:flip">Vänd kortet</button>';
    } else if (round.phase === 'feedback') {
      html = '<button type="button" class="wk-btn wk-btn-go" id="wk-next" data-on-click="wk:next">Nästa kort →</button>';
    } else if (round.phase === 'judge') {
      html = '<button type="button" class="wk-btn wk-btn-ova" data-on-click="wk:judge" data-kan="0">← Öva mer</button>'
        + `<button type="button" class="wk-btn wk-btn-kan" data-on-click="wk:judge" data-kan="1"${hinted ? ' disabled' : ''}>Kan →</button>`;
    }
    $('wk-actions').innerHTML = html;
    $('wk-practice').dataset.phase = round.phase;
  }

  /* ── The card ────────────────────────────────────────────────────────── */

  /* Only the side facing the child is there for a screen reader: the back
     holds the answer. */
  function turn(side) {
    $('wk-card').dataset.side = side;
    $('wk-front').setAttribute('aria-hidden', String(side !== 'front'));
    $('wk-back').setAttribute('aria-hidden', String(side !== 'back'));
  }

  /* What fades is the side that is up, not the card: an opacity on the card
     lays it flat, and when it is turned its front is seen, backwards. */
  function fade(side, from, to, timing) {
    $(`wk-${side}`).animate([{ opacity: from }, { opacity: to }], timing);
  }

  function setFeedback(text, tone) {
    const el = $('wk-feedback');
    el.textContent = text;
    el.dataset.tone = tone || '';
  }

  /**
   * On a phone the key pad is what the child looks away from when the card
   * has turned: the answer, the way to think and the button to go on take its
   * place, in a box as high as the pad and what was over it, so that the card
   * stays where it is. Where the pad is not in a column, nothing needs it.
   */
  function holdSide(on) {
    const side = document.querySelector('.wk-side');
    delete side.dataset.held;
    side.style.removeProperty('--held');
    if (!on || $('wk-numpad').hidden || getComputedStyle(side).display === 'contents') return;
    side.style.setProperty('--held', `${side.getBoundingClientRect().height}px`);
    side.dataset.held = '1';
  }

  function inputHtml(fact) {
    const mode = round.pad ? 'none' : fact.neg ? 'text' : 'decimal';
    return `<input class="wk-blank" id="wk-input" type="text" inputmode="${mode}" autocomplete="off" autocorrect="off"
      autocapitalize="off" spellcheck="false" enterkeyhint="done" aria-label="Ditt svar"
      data-on-input="wk:typed" data-on-keydown="wk:answerKey">`;
  }

  const sizeInput = input => { input.style.width = `${Math.max(2.2, input.value.length + 1)}ch`; };

  function startTimerBar() {
    const bar = $('wk-timer');
    const limit = WK.settings().limit;
    bar.hidden = round.mode !== 'skriv' || !limit;
    bar.classList.remove('run', 'stop');
    if (bar.hidden) return;
    bar.style.setProperty('--wk-limit', `${limit}s`);
    void bar.offsetWidth; // restart the animation
    bar.classList.add('run');
  }

  /* A minute goes round the cards it began with: a new order each time, and
     never the same card twice running. */
  function moreCards() {
    const again = WK.shuffle(round.pack.slice());
    if (again.length > 1 && again[0] === round.cards[round.cards.length - 1]) again.push(again.shift());
    round.cards.push(...again);
  }

  function showCard() {
    clearTimeout(advanceTimer);
    clearTimeout(minuteTimer);
    if (round.minute && round.i >= round.cards.length) moreCards();
    if (round.minute ? round.respMs >= MINUTE : round.i >= round.cards.length) { finish(); return; }
    const fact = round.cards[round.i];
    const settings = WK.settings();
    const form = S.pickForm(fact, settings.form, Math.random);
    const q = S.question(fact, form);
    round.card = { fact, form, q, tip: hintHtml(fact, form), hinted: false, shownAt: 0, turnedAt: 0, flipMs: 0 };
    const set = WK.setOf(fact.set) || { title: '', color: 'accent' }; // removed in another tab
    const typing = round.mode === 'skriv';

    const deck = $('wk-deck'), card = $('wk-card');
    deck.style.setProperty('--wk-c', `var(--wk-${set.color})`);
    $('wk-band-front').textContent = set.title;
    $('wk-band-back').textContent = set.title;
    $('wk-eq').innerHTML = D.eqHtml(q.tokens, () => (typing ? inputHtml(fact) : '<span class="wk-blank wk-blank-q">?</span>'), settings.signs);
    $('wk-note').textContent = q.note || '';
    $('wk-eq-back').innerHTML = D.eqHtml(D.answered(q), () => '', settings.signs);
    $('wk-verdict').textContent = '';
    $('wk-verdict').dataset.tone = '';
    setFeedback('');
    $('wk-hint').hidden = true;
    $('wk-hint').innerHTML = '';
    holdSide(false);

    /* Back to the front without playing the flip backwards. */
    card.classList.add('wk-still');
    turn('front');
    void card.offsetWidth;
    for (const el of [card, $('wk-front'), $('wk-back')]) for (const a of el.getAnimations()) a.cancel();
    card.classList.remove('wk-still');
    /* translate and scale, not transform: transform is the flip, and a card
       turned while it is still arriving must turn. */
    if (!reduceMotion()) {
      const timing = { duration: 220, easing: 'ease-out' };
      card.animate([{ translate: '0 16px', scale: '0.97' }, { translate: '0 0', scale: '1' }], timing);
      fade('front', 0, 1, timing);
    }

    round.phase = 'answer';
    round.card.shownAt = clock();
    renderActions();
    renderPiles();
    startTimerBar();
    tick();
    if (round.minute) startMinute();
    if (typing) sizeInput($('wk-input'));
    focusCard();
  }

  /* Where the keyboard belongs in each part of a card. */
  function focusCard() {
    if (round.paused) return;
    const typing = round.phase === 'answer' && round.mode === 'skriv';
    const el = typing ? $('wk-input') : (round.phase === 'feedback' && $('wk-next')) || $('wk-deck');
    /* In the strip a phone's keyboard leaves of a phone on its side the button
       is out of sight and takes no focus: the keyboard is to go all the same. */
    if (!typing) document.activeElement.blur();
    el.focus({ preventScroll: true });
  }

  function startMinute() {
    clearTimeout(minuteTimer);
    if (round.paused || round.phase !== 'answer') return;
    minuteTimer = setTimeout(() => { if (answerUp()) finish(); }, minuteLeft());
  }

  /* ── Answering ───────────────────────────────────────────────────────── */

  /** The card in hand goes to a pile: noted in the round, and in the records. */
  function put(kan, { ok, ms, typed = null }) {
    const { fact, form, q, hinted } = round.card;
    const before = WK.statusOf(fact.key);
    round.done.push({ fact, form, q, kan, ok, ms, typed, hinted });
    round.respMs += ms;
    round.pending = kan ? 'kan' : 'ova';
    WK.answered(fact.key, kan, ms, () => {
      if (before !== 'kan' && WK.statusOf(fact.key) === 'kan') round.news++;
      return snapshot();
    });
  }

  function submit() {
    if (!answerUp() || round.mode !== 'skriv') return;
    const input = $('wk-input');
    const x = S.parseAnswer(input.value);
    if (x === null) {
      setFeedback(input.value.trim() ? 'Det där är inget tal. Skriv svaret med siffror.' : 'Skriv ditt svar först.', 'info');
      if (!reduceMotion()) {
        input.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' },
          { transform: 'translateX(0)' }], { duration: 240 });
      }
      input.focus({ preventScroll: true });
      return;
    }
    settle(S.sameNumber(x, round.card.q.answer), clock() - round.card.shownAt, input.value.trim());
  }

  function settle(ok, ms, typed) {
    const c = round.card, limit = WK.settings().limit;
    const kan = ok && !c.hinted && (!limit || ms <= limit * 1000);
    clearTimeout(minuteTimer);
    put(kan, { ok, ms, typed: ok ? null : typed });

    $('wk-timer').classList.add('stop');
    $('wk-input').readOnly = true;
    const verdict = $('wk-verdict');
    verdict.textContent = ok ? '✓ Rätt' : `Du skrev ${typed}`;
    verdict.dataset.tone = kan ? 'kan' : 'ova';
    if (!kan) holdSide(true);
    if (kan) setFeedback('Rätt!', 'kan');
    else if (ok && c.hinted) setFeedback('Rätt! Du tog hjälp av tipset, så kortet läggs i Öva mer-högen den här gången.', 'ova');
    else if (ok) setFeedback(`Rätt, men det tog ${WK.oneDecimal(ms)} sekunder. Kortet läggs i Öva mer-högen – nästa gång går det fortare.`, 'ova');
    else setFeedback(`Inte riktigt – rätt svar är ${S.fmtPlain(c.q.answer)}.`, 'ova');

    turn('back');
    c.turnedAt = clock();
    WK_SOUND.play('flip');
    WK_SOUND.play(kan ? 'right' : ok ? 'okay' : 'wrong', 0.16);
    round.phase = 'feedback';
    renderActions();
    tick();
    if (!ok || c.hinted) thinkBox(c.hinted);
    const turned = reduceMotion() ? 0 : FLIP;
    /* A minute is for as many as one has time for: a right answer goes on at once. */
    if (kan || (ok && round.minute)) advanceTimer = setTimeout(advance, turned + (round.minute ? 150 : 650));
    else if (ok) advanceTimer = setTimeout(advance, turned + 2600);
    else focusCard();
  }

  function flip() {
    if (!answerUp() || round.mode !== 'vand') return;
    round.card.turnedAt = clock();
    round.card.flipMs = round.card.turnedAt - round.card.shownAt;
    clearTimeout(minuteTimer);
    turn('back');
    WK_SOUND.play('flip');
    round.phase = 'judge';
    if (round.card.hinted) setFeedback('Du tog hjälp av tipset, så kortet läggs i Öva mer-högen den här gången.', 'ova');
    else setFeedback('Kunde du? Lägg kortet i rätt hög.');
    renderActions();
    focusCard();
  }

  /** What the child says of a card that is turned, by key, button or pile: with the hint it is not known. */
  function judge(kan) {
    if (!round || round.phase !== 'judge' || round.paused || turning() || (kan && round.card.hinted)) return;
    put(kan, { ok: kan, ms: round.card.flipMs });
    if (kan) WK_SOUND.play('right');
    advance();
  }

  /** On to the next card, by a press. One that goes to Öva mer is to be seen first. */
  function onward() {
    if (round && round.phase === 'feedback' && round.pending === 'ova' && turning()) return;
    advance();
  }

  function advance() {
    if (!round || round.paused || (round.phase !== 'feedback' && round.phase !== 'judge')) return;
    clearTimeout(advanceTimer);
    round.phase = 'moving';
    renderActions();
    const mine = round;
    const next = () => {
      if (round !== mine || round.phase !== 'moving') return;
      WK_SOUND.play('land');
      round.i += 1;
      renderPiles();
      showCard();
    };
    if (reduceMotion()) { next(); return; }
    const from = $('wk-deck').getBoundingClientRect();
    const to = $(`wk-pile-${round.pending}`).querySelector('.wk-pile-stack').getBoundingClientRect();
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const scale = Math.max(0.12, to.width / from.width);
    const timing = { duration: round.minute ? 200 : 380, easing: 'cubic-bezier(.45,.05,.75,.5)', fill: 'forwards' };
    const fly = $('wk-card').animate([
      { transform: 'rotateY(180deg)' },
      { transform: `translate(${dx}px, ${dy}px) rotateY(180deg) scale(${scale})` },
    ], timing);
    fade('back', 1, 0.35, timing);
    fly.finished.then(next, next);
  }

  /* ── Hints ───────────────────────────────────────────────────────────── */

  /** The way to think, in words and as a picture; '' for a card without one. */
  function hintHtml(fact, form) {
    const h = S.hint(fact, form);
    return (h.text ? `<p class="wk-hint-text">${esc(D.withSigns(h.text, WK.settings().signs))}</p>` : '') + D.picHtml(h.pic);
  }

  function showHint() {
    if (!answerUp() || round.card.hinted || !round.card.tip || round.minute) return;
    const c = round.card, box = $('wk-hint');
    c.hinted = true;
    box.innerHTML = c.tip + '<p class="wk-hint-note">Med tipset hamnar kortet i Öva mer-högen den här gången.</p>';
    box.hidden = false;
    WK_SOUND.play('hint');
    renderActions();
    focusCard();
  }

  /* After a miss, a way to get there: the hint, now that it costs nothing. */
  function thinkBox(open) {
    const { tip } = round.card, box = $('wk-hint');
    box.innerHTML = (open ? '' : '<p class="wk-hint-head">Så kan du tänka</p>') + tip;
    box.hidden = !tip;
  }

  /* ── The pause ───────────────────────────────────────────────────────── */

  /** Stop the clock and hide the card, or go on. */
  function pause(on) {
    if (!round || round.phase === 'done' || round.paused === on) return;
    if (on) {
      round.base = clock();
      round.since = null;
      clearTimeout(advanceTimer);
      clearTimeout(minuteTimer);
    } else {
      round.since = performance.now();
    }
    round.paused = on;
    showPause();
    if (on) { $('wk-resume').focus({ preventScroll: true }); return; }
    if (round.minute) startMinute();
    /* A right answer was on its way to its pile. */
    const last = round.done[round.done.length - 1];
    if (round.phase === 'feedback' && last.ok) advanceTimer = setTimeout(advance, 400);
    focusCard();
  }

  function showPause() {
    $('wk-practice').dataset.paused = round.paused ? '1' : '';
    $('wk-paused').hidden = !round.paused;
    $('wk-pause').setAttribute('aria-pressed', String(round.paused));
  }

  /* ── After the round ─────────────────────────────────────────────────── */

  const recordText = (isNew, before, noun) => (!isNew ? ` Rekordet är ${before}.`
    : before ? ` Nytt rekord! Förra var ${before}.` : ` Det är ditt ${noun} för den här högen.`);

  /** The time it took and the pile's record, which is set here if it is beaten. */
  function timeText(r) {
    const out = { text: '', isNew: false };
    if (r.mode !== 'skriv' || !r.done.length) return out;
    const p = WK.profile(), id = r.ids[0];
    /* A record is for all of one real pile, first time through; one's own can
       have got other cards since the round was begun. */
    const rec = r.kind !== 'igen' && WK.isReal(id) && WK.sameCards(r.pack, WK.setOf(id).facts);
    const n = r.done.length;
    const mean = n > 1 ? `, i snitt ${WK.oneDecimal(r.respMs / n)} s per kort` : '';
    if (r.minute) {
      const right = r.done.filter(x => x.ok).length, before = p.minute[id];
      out.text = `${n === 1 ? 'Ett' : n} kort${mean}.`;
      if (rec && right) {
        out.isNew = !before || right > before;
        if (out.isNew) p.minute[id] = right;
        out.text += recordText(out.isNew, before, 'rekord på en minut');
      }
      return out;
    }
    out.text = `Tid att svara: ${WK.mmss(r.respMs)}${mean}.`;
    if (rec) {
      const before = p.best[id], clean = r.done.every(x => x.ok && !x.hinted);
      out.isNew = clean && (!before || r.respMs < before);
      if (out.isNew) p.best[id] = Math.round(r.respMs);
      if (out.isNew || before) out.text += recordText(out.isNew, before && WK.mmss(before), 'rekord');
      else out.text += ' Klarar du hela högen rätt på första försöket sparas tiden som rekord.';
    }
    return out;
  }

  /* What is new since the round began: cards that sit now, and how far the pile has come. */
  function newsText(r) {
    const one = r.ids.length === 1 && WK.isReal(r.ids[0]) && WK.setOf(r.ids[0]);
    const news = r.news ? `${r.news === 1 ? 'Ett kort' : `${r.news} kort`} till sitter` : '';
    if (!one) return news && `${news}.`;
    const kan = one.facts.filter(f => WK.statusOf(f.key) === 'kan').length;
    if (kan === one.facts.length) return r.news ? `Nu sitter hela högen: ${one.title}!` : '';
    return news && `${news}: nu kan du ${kan} av ${one.facts.length} i ${one.title}.`;
  }

  /* Why a card is in the Öva mer pile. */
  function whyText(x, r) {
    if (x.typed != null) return `du skrev ${x.typed}`;
    if (x.hinted) return 'med tips';
    return r.mode === 'skriv' ? `${WK.oneDecimal(x.ms)} s` : '';
  }

  function finish() {
    stopTimers();
    round.phase = 'done';
    const r = round, signs = WK.settings().signs;
    const ova = pile('ova'), kan = pile('kan');
    const time = timeText(r);
    WK.save();
    const allKan = r.done.length > 0 && !ova.length;
    /* After the last card's tap into its pile. */
    WK_SOUND.play(time.isNew ? 'record' : allKan ? 'allKan' : 'done', 0.12);

    const right = r.done.filter(x => x.ok).length;
    $('wk-sum-title').textContent = r.minute ? `${right} rätt på en minut` : allKan ? 'Alla kort hamnade i Kan-högen!' : 'Högen är slut';
    $('wk-sum-kan').textContent = kan.length;
    $('wk-sum-ova').textContent = ova.length;
    $('wk-sum-time').textContent = time.text;
    $('wk-sum-new').textContent = newsText(r);
    $('wk-sum-goal').innerHTML = WK_HOME.goalHtml();
    $('wk-sum-list').innerHTML = ova.length
      ? '<p class="wk-sum-lead">Kort att öva mer på:</p><ul class="wk-chips">' + ova.map(x => {
        const why = whyText(x, r);
        return `<li class="wk-chip">${esc(S.plainText(D.answered(x.q), signs))}${why ? ` <span class="wk-chip-typed">(${esc(why)})</span>` : ''}</li>`;
      }).join('') + '</ul>'
      : '';
    $('wk-sum-actions').innerHTML = actionsHtml(r, allKan);
    WK.showView('summary');
    const first = $('wk-sum-actions').querySelector('button');
    if (first) first.focus({ preventScroll: true });
    if ((allKan && r.done.length >= 5) || time.isNew) rain();
  }

  /* What there is to do next, the likeliest first and in colour. */
  function actionsHtml(r, allKan) {
    const button = (action, text, more = '') => ({ action, text, more });
    const list = [], n = missed().length;
    if (n) list.push(button('wk:again', `Öva på ${n === 1 ? 'kortet' : `de ${n} korten`} igen`));
    const done = r.ids.length > 0 && r.ids.every(id => WK.isReal(id) && WK.setOf(id).facts.every(f => WK.statusOf(f.key) === 'kan'));
    const next = allKan && done && WK.nextPile();
    if (next && !r.ids.includes(next)) list.push(button('wk:nextPile', `Nästa hög: ${WK.setOf(next).title} →`, ` data-set="${esc(next)}"`));
    const all = WK.factsOf(r.ids).length, count = WK.settings().count;
    if (r.ids.includes(WK.DAY)) { if (all) list.push(button('wk:repeat', 'Öva lite till')); }
    else list.push(button('wk:repeat', inMinutes(r.ids) ? 'En minut till' : count > 0 && all > count ? 'En omgång till' : 'Hela högen igen'));
    list.push(button('wk:home', 'Välj andra kort'));
    return list.map((b, i) => `<button type="button" class="wk-btn${i === 0 ? ' wk-btn-go' : b.action === 'wk:home' ? ' wk-btn-quiet' : ''}" data-on-click="${b.action}"${b.more}>${esc(b.text)}</button>`).join('');
  }

  /* A shower of the look's own motif, or of small cards, over the summary. */
  function rain() {
    if (reduceMotion()) return;
    const box = $('wk-rain');
    const look = CARD_LOOKS.LOOKS.find(l => l.id === WK.profile().look);
    const motif = look && look.motif;
    const colors = ['green', 'blue', 'yellow', 'red', 'purple', 'teal'];
    const at = (from, to) => (from + Math.random() * (to - from)).toFixed(2);
    box.innerHTML = Array.from({ length: 24 }, (_, i) =>
      `<span class="${motif ? 'wk-drop' : 'wk-drop wk-drop-card'}" style="left:${at(0, 96)}%;--t:${at(1.8, 3.2)}s;--d:${at(0, 0.9)}s;--r:${at(-220, 220)}deg;--wk-c:var(--wk-${colors[i % 6]})">${motif ? esc(motif) : ''}</span>`).join('');
    clearTimeout(box._stop);
    box._stop = setTimeout(() => { box.innerHTML = ''; }, 4400);
  }

  /** Leave the round. What is left of it can be gone on with the same day. */
  function quit() {
    stopTimers();
    round = null;
    if (!$('wk-home').hidden) return;
    WK.showView('home');
    WK_HOME.comeBack();
  }

  /* ── Keys ────────────────────────────────────────────────────────────── */

  function onKey(e) {
    if (!round || $('wk-practice').hidden || e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
    const onButton = e.target && e.target.tagName === 'BUTTON';
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const go = key === 'Enter' || key === ' ';
    const act = run => { e.preventDefault(); run(); };
    if (key === 'Escape' || key === 'p') act(() => pause(!round.paused));
    else if (round.paused) { if (go && !onButton) act(() => pause(false)); }
    else if (round.phase === 'feedback' && !onButton && go) act(onward);
    else if (round.phase === 'answer' && round.mode === 'vand' && !onButton && go) act(flip);
    else if (round.phase === 'judge' && (key === 'ArrowRight' || key === 'k')) act(() => judge(true));
    else if (round.phase === 'judge' && (key === 'ArrowLeft' || key === 'ö' || key === 'o')) act(() => judge(false));
    else if (round.phase === 'answer' && key === 't') act(showHint);
    else if (round.phase === 'answer' && round.mode === 'skriv' && /^[0-9,.\-−]$/.test(key)) {
      /* Typing with the answer box out of focus puts the digit in it. */
      const input = $('wk-input');
      if (input && document.activeElement !== input) input.focus({ preventScroll: true });
    }
  }

  function padKey(key) {
    if (!round || round.paused) return;
    if (!answerUp() || round.mode !== 'skriv') {
      if (key === 'ok' && round.phase === 'feedback') onward();
      return;
    }
    const input = $('wk-input');
    if (key === 'ok') { submit(); return; }
    let v = input.value;
    if (key === 'back') v = v.slice(0, -1);
    else if (key === 'minus') v = v.startsWith('−') || v.startsWith('-') ? v.slice(1) : '−' + v;
    else if (key === 'comma') { if (!/[,.]/.test(v)) v += v ? ',' : '0,'; }
    else if (v.length < 10) v += key;
    input.value = v;
    typed(input);
  }

  /* The answer has changed. With "Kortet vänds av sig självt" the card turns
     when as many digits are written as the answer has; not where it may be
     below zero, since the sign can be put in last. */
  function typed(input) {
    sizeInput(input);
    if ($('wk-feedback').dataset.tone === 'info') setFeedback('');
    if (!WK.settings().direkt || !answerUp() || round.card.fact.neg) return;
    const digits = s => s.replace(/\D/g, '').length;
    if (digits(input.value) >= digits(S.fmtPlain(round.card.q.answer))) submit();
  }

  /* ── The start ───────────────────────────────────────────────────────── */

  function init() {
    registerActions({
      'wk:typed': (e, el) => {
        const clean = el.value.replace(/[^0-9,.\-−\s]/g, '').slice(0, 12);
        if (clean !== el.value) el.value = clean;
        typed(el);
      },
      'wk:answerKey': e => {
        if (e.key !== 'Enter' || !round || round.paused) return;
        e.preventDefault();
        if (round.phase === 'answer') submit();
        else onward();
      },
      'wk:submit': () => submit(),
      'wk:key': (e, el) => padKey(el.dataset.key),
      'wk:hint': () => showHint(),
      'wk:flip': () => flip(),
      'wk:tapCard': () => {
        if (!answerUp()) return;
        if (round.mode === 'vand') flip();
        else $('wk-input').focus({ preventScroll: true });
      },
      'wk:judge': (e, el) => judge(el.dataset.kan === '1'),
      'wk:pile': (e, el) => judge(el.dataset.pile === 'kan'),
      'wk:next': () => onward(),
      'wk:pause': () => { if (round) pause(!round.paused); },
      'wk:quit': () => quit(),
      'wk:again': () => start(round.ids, { again: true, facts: missed() }),
      /* "Mina svåra kort" may be empty by now - that is the point of it - so
         the cards of the round just played are the pile to go through again. */
      'wk:repeat': () => start(round.ids, WK.factsOf(round.ids).length ? {} : { facts: round.pack }),
      'wk:nextPile': (e, el) => start([el.dataset.set]),
      'wk:day': () => start([WK.DAY]),
      'wk:goOn': () => goOn(),
      'wk:home': () => quit(),
    });
    $('wk-deck').setAttribute('data-on-click', 'wk:tapCard');
    $('wk-deck').tabIndex = -1;
    for (const name of ['kan', 'ova']) $(`wk-pile-${name}`).setAttribute('data-on-click', 'wk:pile');
    document.addEventListener('keydown', onKey);
    /* Enter held down is one press, or it would go on past what it brought up. */
    window.addEventListener('keydown', e => {
      if (e.repeat && e.key === 'Enter' && !document.querySelector('dialog[open]')) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
    /* Svara leaves the focus in the field: a phone's own keyboard would go down
       otherwise, and come up again with the next card. */
    $('wk-actions').addEventListener('pointerdown', e => { if (answerUp() && round.mode === 'skriv') e.preventDefault(); });
  }

  const inspect = () => ({
    keys: round && round.cards.map(f => f.key),
    round: round && {
      phase: round.phase, i: round.i, n: round.cards.length, kan: pile('kan').length, ova: pile('ova').length, kind: round.kind, paused: round.paused,
      clock: Math.round(clock()), respMs: Math.round(round.respMs), left: round.minute ? Math.round(minuteLeft()) : null, answer: round.card && round.card.q.answer, form: round.card && round.card.form, key: round.card && round.card.fact.key,
    },
  });

  /** Whether a round is under way: not what is shown after one. */
  const going = () => !!round && round.phase !== 'done';

  return { init, start, unfinished, quit, going, inspect };
})();

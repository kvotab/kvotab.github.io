/* ==========================================================================
   GLOSOR - A TEST

   "Förhör" on flashcards.html: every word chosen on one sheet, with a field
   for each, as the glosförhör at school. Nothing is said about an answer
   until all of it is marked. Marked, it shows the right word beside each
   miss, letter by letter, and offers the missed ones as a round to practise.
   Each answer counts for its word's box as one on a card does.

   Left before it is marked, it is kept with what was written, and can be
   gone on with from the start of the page. What this file needs of the page
   it gets from init (flashcards.js).
   ========================================================================== */

const FC_QUIZ = (() => {
  'use strict';

  /* More than this is no test but a chapter. */
  const MOST = 40;

  let P = null;
  let quiz = null; // {ids, title, of, cards, typed, results, warned}
  let field = 0;   // the field last written in, for the Spanish letters

  const input = i => document.getElementById(`fc-quiz-${i}`);

  /* To a word, with room for the letters under it: Safari does not see to that. */
  function goTo(el) {
    el.scrollIntoView({ block: 'nearest' });
    el.focus();
  }

  const count = (n, one, more) => (n === 1 ? one : `${n} ${more}`);

  function begin(ids, title, cards, typed, of) {
    quiz = { ids, title, of: of || cards.length, cards, typed: typed || cards.map(() => ''), results: null, warned: false };
    field = 0;
    draw();
    P.showView('quiz');
    const first = Math.max(0, quiz.typed.findIndex(t => !t));
    input(first).focus({ preventScroll: true });
    if (first) input(first).scrollIntoView({ block: 'center' });
  }

  /** A new test on these words, or on the ones that are chosen. */
  function start(ids, words) {
    const all = words || P.selectedCards(ids);
    if (!all.length) return;
    begin(ids, P.roundTitle(ids), P.shuffle(P.chooseCards(all, MOST)), null, all.length);
  }

  /** One that was left: the cards it had that are still there, with what was written. False if none of them is. */
  function resume(open, find) {
    const kept = open.cards.map(([key, topic], i) => [find(key, topic), open.typed[i]]).filter(([c]) => c);
    if (!kept.length) return false;
    begin(open.ids, open.title, kept.map(([c]) => c), kept.map(([, t]) => t));
    return true;
  }

  /* ── The sheet ───────────────────────────────────────────────────────── */

  function questionHtml(c) {
    const text = c.kind === 'konj' ? `${c.front.text}: ${c.ask}` : c.front.text;
    const more = c.kind === 'forms' ? `${c.sub} · ${c.ask}` : c.kind === 'word' ? '' : c.sub || '';
    return `<span lang="${P.esc(c.front.lang)}">${P.esc(text)}</span>${more ? ` <small>${P.esc(more)}</small>` : ''}`;
  }

  function rowHtml(c, i) {
    const res = quiz.results && quiz.results[i];
    const marks = res && !res.ok ? FC_WORDS.compare(c, quiz.typed[i], P.judgeOpts()) : null;
    const right = c.kind === 'forms' ? `${c.base} – ${c.answer}` : c.kind === 'genus' || (c.kind === 'konj' && c.dir !== 'plural') ? c.say : c.answer;
    let after = '';
    if (res) {
      const answer = marks && marks.right && marks.best === right ? P.marksHtml(marks.right) : P.esc(right);
      const sign = (mark, said) => `<b><span aria-hidden="true">${mark}</span><span class="wk-visually-hidden">${said}</span></b>`;
      after = res.ok ? `${sign('✓', 'Rätt.')}${res.note ? ` <small>${P.esc(res.note)}</small>` : ''}`
        : `${sign('✗', res.verdict === 'empty' ? 'Inget svar. Rätt svar:' : 'Fel. Rätt svar:')} <span lang="${P.esc(c.answerLang)}">${answer}</span>${res.verdict === 'other' ? ` <small>${P.esc(res.note)}</small>` : ''}`;
    }
    const state = !res ? '' : res.ok ? 'right' : res.verdict === 'empty' ? 'empty' : 'wrong';
    return `<li class="fc-quiz-row"${state ? ` data-state="${state}"` : ''}>
        <label class="fc-quiz-q" for="fc-quiz-${i}">${questionHtml(c)}</label>
        <input type="text" class="fc-quiz-in" id="fc-quiz-${i}" data-i="${i}" lang="${P.esc(c.answerLang)}" value="${P.esc(quiz.typed[i])}"
          autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="next" maxlength="200"
          ${res ? `readonly aria-describedby="fc-quiz-a${i}"` : ''} data-on-input="fc:quizTyped" data-on-change="fc:quizKeep" data-on-keydown="fc:quizKey">
        <span class="fc-quiz-a" id="fc-quiz-a${i}">${after}</span></li>`;
  }

  function draw() {
    const { cards, results, title } = quiz;
    const n = cards.length;
    P.$('fc-quiz-title').textContent = `Förhör · ${title}`;
    P.$('fc-quiz-meta').textContent = quiz.of > n ? `${n} av ${quiz.of} ord` : count(n, '1 ord', 'ord');
    P.$('fc-quiz').dataset.marked = String(!!results);
    P.$('fc-quiz-list').innerHTML = cards.map(rowHtml).join('');
    const right = results ? results.filter(r => r.ok).length : 0;
    P.$('fc-quiz-score').textContent = !results ? 'Skriv alla orden och tryck sedan på Rätta. Enter går till nästa ord.'
      : right === n ? `Alla rätt: ${right} av ${n}!` : `${right} av ${n} rätt`;
    P.accentBar(P.$('fc-quiz-accents'), 'fc:quizAccent', !results && cards.some(c => c.answerLang === 'es' && c.kind !== 'genus'));
    const missed = n - right;
    P.$('fc-quiz-actions').innerHTML = !results
      ? '<button type="button" class="wk-btn wk-btn-go" id="fc-quiz-mark" data-on-click="fc:quizMark">Rätta</button>'
      : (missed ? `<button type="button" class="wk-btn wk-btn-go" id="fc-quiz-practise" data-on-click="fc:quizPractise">Öva på ${missed === 1 ? 'ordet' : `de ${missed} orden`}</button>` : '')
        + '<button type="button" class="wk-btn" data-on-click="fc:quizAgain">Nytt förhör</button>'
        + '<button type="button" class="wk-btn wk-btn-quiet" data-on-click="fc:home">Välj andra ord</button>';
  }

  /* ── Writing, and marking ────────────────────────────────────────────── */

  /* The test as it stands, to go on with later. */
  function keep() {
    if (!quiz || quiz.results) return;
    const any = quiz.typed.some(t => t.trim());
    P.keepOpen(any ? { kind: 'test', ids: quiz.ids, title: quiz.title, cards: quiz.cards.map(c => [c.key, c.topic]), typed: quiz.typed } : null);
  }

  function typed(el) {
    quiz.typed[Number(el.dataset.i)] = el.value;
    if (!quiz.warned) return;
    quiz.warned = false;
    P.$('fc-quiz-mark').textContent = 'Rätta';
    P.$('fc-quiz-score').textContent = 'Skriv alla orden och tryck sedan på Rätta. Enter går till nästa ord.';
  }

  function mark() {
    if (!quiz || quiz.results) return;
    const empty = quiz.typed.filter(t => !t.trim()).length;
    if (empty && !quiz.warned) {
      quiz.warned = true;
      P.$('fc-quiz-score').textContent = `${empty === 1 ? 'Ett ord har' : `${empty} ord har`} inget svar.`;
      P.$('fc-quiz-mark').textContent = 'Rätta ändå';
      goTo(input(quiz.typed.findIndex(t => !t.trim())));
      return;
    }
    quiz.results = quiz.cards.map((c, i) => (quiz.typed[i].trim() ? P.judge(c, quiz.typed[i]) : { ok: false, verdict: 'empty', note: '' }));
    quiz.cards.forEach((c, i) => P.record(c.key, quiz.results[i].ok));
    P.keepOpen(null);
    draw();
    P.scrollToTop();
    P.$('fc-quiz-score').focus({ preventScroll: true });
    P.sound(quiz.results.every(r => r.ok) ? 'allKan' : 'done');
  }

  const missedCards = () => quiz.cards.filter((_, i) => !quiz.results[i].ok);

  /* Enter and the arrows go from word to word; after the last one comes the button. */
  function onKey(e, el) {
    const step = { Enter: 1, ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step || e.isComposing || quiz.results) return;
    e.preventDefault();
    if (e.repeat && e.key === 'Enter') return;
    const next = input(Number(el.dataset.i) + step);
    if (next) goTo(next);
    else if (step > 0) P.$('fc-quiz-mark').focus();
  }

  function accent(ch) {
    const el = input(field);
    if (!el || el.readOnly) return;
    el.setRangeText(ch, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, 'end');
    el.focus();
    typed(el);
  }

  function actions() {
    return {
      'fc:quiz': () => start(P.selectedIds()),
      'fc:quizTyped': (e, el) => typed(el),
      'fc:quizKeep': () => keep(),
      'fc:quizKey': (e, el) => onKey(e, el),
      'fc:quizAccent': (e, el) => accent(el.dataset.char),
      'fc:quizMark': () => mark(),
      'fc:quizAgain': () => start(quiz.ids, quiz.of === quiz.cards.length ? quiz.cards : null),
      'fc:quizPractise': () => P.startRound(quiz.ids, { cards: missedCards(), seen: quiz.cards, title: `Öva mer · ${quiz.title}` }),
    };
  }

  function init(page) {
    P = page;
    P.$('fc-quiz-list').addEventListener('focusin', (e) => { if (e.target.dataset.i) field = Number(e.target.dataset.i); });
    /* Another app in front, or the page thrown away, in the middle of a word. */
    document.addEventListener('visibilitychange', () => { if (document.hidden) keep(); });
  }

  /** The page is leaving the view: what is written is kept. */
  function leave() {
    keep();
    quiz = null;
  }

  return {
    init, actions, start, resume, leave,
    inspect: () => quiz && { title: quiz.title, of: quiz.of, cards: quiz.cards.map(c => ({ key: c.key, front: c.front.text, answer: c.answer, kind: c.kind })), typed: quiz.typed.slice(), results: quiz.results && quiz.results.map(r => r.ok) },
  };
})();

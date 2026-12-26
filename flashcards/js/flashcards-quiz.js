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
  /*
    quiz = {ids, title, of, cards, typed, kept, other, begun, results, warned}
      kept   what was written when the test was last kept
      other  whether something else has been kept in its place since, on
             another device or in another tab
      begun  when it was begun, by which a test is told from others
  */
  let quiz = null;
  let field = 0;   // the field last written in, for the Spanish letters

  const input = i => document.getElementById(`fc-quiz-${i}`);

  /* To a word, with room for the letters under it: Safari does not see to that. */
  function goTo(el) {
    el.scrollIntoView({ block: 'nearest' });
    el.focus();
  }

  const count = (n, one, more) => (n === 1 ? one : `${n} ${more}`);

  function begin(ids, title, cards, { typed = cards.map(() => ''), of = cards.length, begun = Date.now() }) {
    quiz = { ids, title, of, cards, typed, kept: typed.slice(), other: false, begun, results: null, warned: false };
    field = 0;
    draw();
    P.showView('quiz');
    const first = Math.max(0, quiz.typed.findIndex(t => !t));
    input(first).focus({ preventScroll: true });
    if (first) input(first).scrollIntoView({ block: 'center' });
  }

  /** A new test on these words, or on the ones that are chosen. */
  function start(ids, words, title) {
    const all = words || P.selectedCards(ids);
    if (!all.length) return;
    begin(ids, P.roundTitle(ids) || title, P.shuffle(P.chooseCards(all, MOST)), { of: all.length });
  }

  /* The same once more; when the list has been taken away meanwhile, with the words that are on the sheet. */
  function again() {
    const { ids, cards, title, of } = quiz, all = of === cards.length ? cards : P.selectedCards(ids);
    start(ids, all.length ? all : cards, title);
  }

  /** One that was left: the cards it had that are still there, with what was written. False if none of them is. */
  function resume(open, find) {
    const kept = open.cards.map(([key, topic], i) => [find(key, topic), open.typed[i]]).filter(([c]) => c);
    if (!kept.length) return false;
    begin(open.ids, open.title, kept.map(([c]) => c), { typed: kept.map(([, t]) => t), begun: open.begun });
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

  const named = () => quiz.cards.map(c => [c.key, c.topic]);
  const unkept = i => quiz.typed[i].trim() !== quiz.kept[i];

  const anyUnkept = () => quiz.cards.some((_, i) => unkept(i));

  /* The test as it stands, to go on with later. One in which nothing has been written since it was last kept does not take
     the place of what is kept: of what was left before it, or of the same test gone on with on another device. Only as it is
     left does it take that of something else kept meanwhile, for what is written in it is nowhere else. */
  function keep(leaving = false) {
    if (!going()) return;
    const typed = quiz.typed.map(t => t.trim()), empty = !typed.some(Boolean);
    if (quiz.other ? empty || !(leaving || anyUnkept()) : !anyUnkept()) return;
    Object.assign(quiz, { kept: typed, other: false });
    P.keepOpen(empty ? null : { kind: 'test', ids: quiz.ids, title: quiz.title, cards: named(), typed: typed.slice(), begun: quiz.begun });
  }

  /**
   * What is left to go on with may be another now, and there may be more tests that are marked. What has been written in
   * this one on another device, or in another tab, comes on this sheet too, but not over what has been written here and not
   * kept yet. One that has been marked there is put away, and does not count once more.
   */
  function openChanged(open, tests) {
    if (!going()) return;
    quiz.other = !(open && open.kind === 'test' && (open.begun === quiz.begun || JSON.stringify(open.cards) === JSON.stringify(named())));
    if (!quiz.other) {
      /* Card by card: it has fewer there, if a word of the list has been put right in the meantime. */
      const its = new Map(open.cards.map(([key], i) => [key, open.typed[i]]));
      quiz.cards.forEach(({ key }, i) => {
        const t = its.get(key);
        if (t !== undefined && t !== quiz.kept[i] && !unkept(i)) quiz.typed[i] = quiz.kept[i] = input(i).value = t;
      });
    } else if (tests.includes(quiz.begun) && !anyUnkept()) {
      quiz = null;
      P.backHome('Förhöret är redan gjort.');
    }
  }

  /* A press may be the one by which it is found that the test has been marked elsewhere: then there is none here any more. */
  function typed(el) {
    if (!going()) return;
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
    P.testDone(quiz.begun, quiz.kept.some(Boolean) && !quiz.other);
    draw();
    P.scrollToTop();
    P.$('fc-quiz-score').focus({ preventScroll: true });
    P.sound(quiz.results.every(r => r.ok) ? 'allKan' : 'done');
  }

  const missedCards = () => quiz.cards.filter((_, i) => !quiz.results[i].ok);

  /* Enter and the arrows go from word to word; after the last one comes the button. */
  function onKey(e, el) {
    const step = { Enter: 1, ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step || e.isComposing || !going()) return;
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
      'fc:quizAgain': () => again(),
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
    keep(true);
    quiz = null;
  }

  /** Whether a test is being written: not one that is marked. */
  const going = () => !!quiz && !quiz.results;

  return {
    init, actions, start, resume, leave, going, openChanged,
    inspect: () => quiz && { title: quiz.title, of: quiz.of, cards: quiz.cards.map(c => ({ key: c.key, front: c.front.text, answer: c.answer, kind: c.kind })), typed: quiz.typed.slice(), results: quiz.results && quiz.results.map(r => r.ok) },
  };
})();

/* ==========================================================================
   GLOSOR - LOOKING AT THE WORDS FIRST

   "Titta först" on flashcards.html: the words chosen, side by side. A press
   on a row reads it out. One of the two sides can be covered, as one holds a
   hand over a column of a list, and a press shows the word under it. All of
   it can be read out in one go, the Swedish word, a pause to think in, and
   then the other. And the words can be ticked, to practise only those, or to
   make a list of one's own of them.

   What it needs of the page it gets from init (flashcards.js).
   ========================================================================== */

const FC_STUDY = (() => {
  'use strict';

  let P = null;
  let ids = [];
  let title = '';
  let cards = [];
  let cover = '';           // the side that is covered: 'x', 'sv' or ''
  let shown = new Set();    // the rows that are uncovered all the same
  let picking = false;
  let picked = new Set();
  let reading = 0;          // which run of the reading is on, 0 for none
  let runs = 0;

  const list = () => P.$('fc-study-list');
  const row = i => list().querySelector(`.fc-study-row[data-i="${i}"]`);

  /* Swedish first, whichever way the cards ask. Of a verb in six persons each row says which it is: "vara (jag)". */
  function sides(c) {
    if (c.who) return { sv: `${c.sub} (${c.who})`, x: c.say };
    if (c.kind !== 'word') return { sv: c.sub || c.front.text, x: c.kind === 'forms' ? c.full : c.kind === 'konj' && c.dir === 'plural' ? `${c.front.text} – ${c.answer}` : c.say };
    return c.dir === 'till' ? { sv: c.front.text, x: c.answer } : { sv: c.answer, x: c.front.text };
  }

  /* ── The list ────────────────────────────────────────────────────────── */

  function rowHtml(c, i) {
    const { sv, x } = sides(c);
    const esc = P.esc;
    return `<li class="fc-study-row" data-i="${i}">`
      + (picking ? `<label class="fc-study-tick"><input type="checkbox" data-i="${i}" data-on-change="fc:studyTick"${picked.has(i) ? ' checked' : ''} aria-label="Öva på ${esc(sv)}"></label>` : '')
      + `<button type="button" class="fc-study-say" data-i="${i}" data-on-click="fc:studyRow">
          <span class="fc-study-pic" aria-hidden="true">${c.kind === 'word' ? P.picHtml(c.pic) : ''}</span>
          <span class="fc-study-sv" lang="sv">${esc(sv)}</span>
          <span class="fc-study-x" lang="${esc(c.lang)}">${esc(x)}</span>
          ${P.canSpeak(c.lang) ? '<span class="fc-say" aria-hidden="true">🔊</span>' : '<span></span>'}
        </button></li>`;
  }

  /* One row as it is now: which side is under cover, and what a screen reader says of it. */
  function paint(i) {
    const li = row(i);
    if (!li) return;
    const hidden = cover && !shown.has(i) ? cover : '';
    const { sv, x } = sides(cards[i]);
    li.dataset.covered = hidden;
    const button = li.querySelector('.fc-study-say');
    if (hidden) button.setAttribute('aria-label', `${hidden === 'x' ? sv : x}: visa ${hidden === 'x' ? P.langName(cards[i].lang) : 'svenska'}`);
    else button.removeAttribute('aria-label');
  }

  function draw() {
    list().innerHTML = `<ul>${cards.map(rowHtml).join('')}</ul>`;
    cards.forEach((_, i) => paint(i));
    bar();
  }

  /* What is read out of the Swedish side: of "mormor / farmor" and of "han / hon" the first. */
  const aloud = c => (c.who ? `${c.who.split(' / ')[0]}, ${c.sub}` : sides(c).sv.split(' / ')[0]);

  function bar() {
    for (const b of document.querySelectorAll('#fc-study [data-cover]')) b.setAttribute('aria-pressed', String(b.dataset.cover === cover));
    const speaks = cards.some(c => P.canSpeak(c.lang));
    P.$('fc-study-lead').textContent = `Läs orden och säg dem högt. ${speaks ? 'Tryck på ett ord för att höra det. ' : ''}Täck sedan den ena sidan och försök minnas den: ett tryck på raden visar ordet.`;
    const play = P.$('fc-study-play');
    play.hidden = !speaks;
    play.textContent = reading ? '■ Sluta läsa' : '▶ Läs upp alla';
    P.$('fc-study-pick').setAttribute('aria-pressed', String(picking));
    P.$('fc-study-picked').hidden = !picking;
    P.$('fc-study-count').textContent = `${picked.size} av ${cards.length} ord valda`;
    P.$('fc-study-all').textContent = picked.size === cards.length ? 'Välj inga' : 'Välj alla';
    const save = P.$('fc-study-list-btn');
    save.hidden = !cards.some(c => c.kind === 'word');
    save.disabled = !chosen().some(c => c.kind === 'word');
    const start = P.$('fc-study-start');
    start.disabled = picking && !picked.size;
    start.textContent = picking && picked.size < cards.length ? `Öva på ${picked.size === 1 ? 'ordet' : `de ${picked.size} orden`}` : 'Täck orden och börja öva';
  }

  function open() {
    ids = P.selectedIds();
    cards = P.selectedCards(ids);
    if (!cards.length) return;
    cover = '';
    shown = new Set();
    picking = false;
    picked = new Set(cards.map((_, i) => i));
    title = P.roundTitle(ids);
    P.$('fc-study-title').textContent = `Titta på orden · ${title}`;
    draw();
    P.showView('study');
    P.$('fc-study-title').focus({ preventScroll: true });
  }

  /* ── Pressing a row, and covering a side ─────────────────────────────── */

  function press(i) {
    const c = cards[i];
    if (!c) return;
    stop();
    if (cover) {
      if (shown.has(i)) shown.delete(i); else shown.add(i);
      paint(i);
      if (!shown.has(i)) return;
    }
    P.sayPressed(c.say, c.lang);
  }

  function setCover(side) {
    cover = side;
    shown = new Set();
    cards.forEach((_, i) => paint(i));
    bar();
  }

  /* ── Reading all of it out ───────────────────────────────────────────── */

  const wait = ms => new Promise((done) => { setTimeout(done, ms); });
  /* A browser that never says it has finished must not stop the reading. */
  const read = (text, l) => Promise.race([P.speak(text, l), wait(1500 + 160 * text.length)]);

  async function play() {
    if (reading) { stop(); return; }
    const run = ++runs;
    reading = run;
    bar();
    const swedish = P.canSpeak('sv');
    for (let i = 0; i < cards.length && reading === run; i++) {
      const c = cards[i];
      if (!P.canSpeak(c.lang)) continue;
      const li = row(i);
      for (const other of list().querySelectorAll('[data-reading]')) delete other.dataset.reading;
      if (li) { li.dataset.reading = ''; li.scrollIntoView({ block: 'nearest' }); }
      if (swedish) {
        await read(aloud(c), 'sv');
        /* Time to say it oneself first: longer when the words are covered. */
        if (reading === run) await wait(cover ? 2200 : 700);
      }
      if (reading === run) await read(c.say, c.lang);
      if (reading === run) await wait(1100);
    }
    if (reading === run) stop();
  }

  function stop() {
    if (!reading) return;
    reading = 0;
    P.hush();
    for (const li of list().querySelectorAll('[data-reading]')) delete li.dataset.reading;
    bar();
  }

  /* ── Choosing some of the words ──────────────────────────────────────── */

  const chosen = () => (picking ? cards.filter((_, i) => picked.has(i)) : cards);

  function start() {
    stop();
    const some = chosen();
    /* The list may have been taken away while it was looked at: the words are here all the same. */
    const gone = !P.selectedCards(ids).length;
    if (some.length) P.startRound(ids, { ...(gone || some.length < cards.length ? { pool: some } : {}), ...(gone ? { title } : {}) });
  }

  /* The words ticked, as they are written in the editor, each with the picture that its own list gave it. */
  function saveAsList() {
    stop();
    const words = chosen().filter(c => c.kind === 'word').map(c => [c.word.own ? `${c.word.sv} ${c.word.own}` : c.word.sv, c.word[c.lang]]);
    if (!words.length) return;
    P.showView('home');
    P.openEditor(null, words);
  }

  function actions() {
    return {
      'fc:study': () => open(),
      'fc:studyRow': (e, el) => press(Number(el.dataset.i)),
      'fc:studyCover': (e, el) => setCover(el.dataset.cover),
      'fc:studyPlay': () => play(),
      'fc:studyPick': () => { picking = !picking; draw(); },
      'fc:studyTick': (e, el) => {
        const i = Number(el.dataset.i);
        if (el.checked) picked.add(i); else picked.delete(i);
        bar();
      },
      'fc:studyAll': () => {
        picked = new Set(picked.size === cards.length ? [] : cards.map((_, i) => i));
        for (const box of list().querySelectorAll('.fc-study-tick input')) box.checked = picked.has(Number(box.dataset.i));
        bar();
      },
      'fc:studySave': () => saveAsList(),
      'fc:studyStart': () => start(),
    };
  }

  function init(page) {
    P = page;
    /* Scrolled so far that the bar has stopped at the top, over the rows: then it needs a background. */
    new IntersectionObserver(([e]) => {
      P.$('fc-study-bar').dataset.stuck = String(!e.isIntersecting && !!e.rootBounds && e.boundingClientRect.top < e.rootBounds.top);
    }, { root: P.$('fc-scroll') }).observe(P.$('fc-study-top'));
  }

  return { init, actions, stop, reading: () => !!reading, inspect: () => ({ cover, shown: [...shown], picking, picked: picked.size, reading: !!reading }) };
})();

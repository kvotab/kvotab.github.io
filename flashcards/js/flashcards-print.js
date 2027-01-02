/* ==========================================================================
   GLOSOR - ON PAPER

   The words chosen on flashcards.html, printed one of three ways:

     kort    cards to cut out, printed on both sides, 18 on an A4 sheet
     lista   the words in two columns, to fold so that one of them is hidden
     prov    a test to write on, and the answers on a sheet of their own

   Each is laid out in #wk-print, which only paper shows (winnetkakort.css
   and flashcards.css), and then the browser prints it. Without one, the
   browser's own command prints the page as it is. What this file needs of the
   page it gets from init (flashcards.js).
   ========================================================================== */

const FC_PRINT = (() => {
  'use strict';

  let P = null;

  /* What is printed is there until something is pressed, but not at once: an
     iPhone is still reading it when print() has returned, and a second tap is
     not to take the paper away from it. */
  let made = null;
  let since = 0;

  function putAway() {
    if (made) made.remove();
    made = null;
  }

  const pressed = (e) => { if (made && e.timeStamp - since > 5000) putAway(); };

  function printOut(html) {
    putAway();
    made = document.createElement('div');
    made.id = 'wk-print';
    made.setAttribute('aria-hidden', 'true');
    made.innerHTML = html;
    document.body.appendChild(made);
    since = performance.now();
    window.print();
  }

  /* On paper Swedish comes first, whichever way the screen asks. */
  function tillVersion(c) {
    if (c.kind !== 'word' || c.dir === 'till') return c;
    const t = P.topicById(c.topic);
    const key = c.key.replace('|fran|', '|till|');
    return (t && P.cardsOf(t, 'till').find(x => x.key === key)) || c;
  }

  const once = (cards) => {
    const seen = new Set();
    return cards.filter(c => !seen.has(c.key) && seen.add(c.key));
  };

  /* ── Cards ───────────────────────────────────────────────────────────── */

  const PER_SHEET = 18; // 3 × 6 cards of 63 × 44 mm on A4
  const PER_ROW = 3;

  function faceHtml(c, back) {
    const esc = P.esc;
    const t = P.topicById(c.topic) || { title: '', color: 'teal' };
    const band = `<span class="wk-pc-band">${esc(t.title)}</span>`;
    const pic = c.kind === 'word' && c.pic ? (c.pic.startsWith('#')
      ? `<span class="fc-pc-swatch" style="--fc-swatch:${esc(c.pic)}"></span>` : `<span class="fc-pc-emoji">${esc(c.pic)}</span>`) : '';
    const text = back ? (c.kind === 'genus' || c.kind === 'konj' ? c.say : c.answer) : c.kind === 'konj' ? `${c.front.text}: ${c.ask}` : c.front.text;
    const word = `fc-pc-word" data-len="${P.lengthClass(text)}"`;
    const body = back
      ? `<span class="wk-pc-ans ${word} lang="${esc(c.lang)}">${esc(text)}</span>`
        + (c.kind === 'forms' ? `<span class="wk-pc-full">${esc(c.full)}</span>` : '')
      : `${pic}<span class="wk-pc-eq ${word}>${esc(text)}</span>`
        + (c.sub ? `<span class="wk-pc-note">${esc(c.sub)}</span>` : '');
    return `<div class="wk-pc${back ? ' wk-pc-back' : ''}" style="--wk-c: var(--wk-${t.color || 'teal'})">${band}${body}</div>`;
  }

  function cardsHtml(cards) {
    const empty = '<div class="wk-pc wk-pc-empty"></div>';
    const sheets = Math.ceil(cards.length / PER_SHEET);
    let html = '';
    for (let s = 0; s < sheets; s++) {
      const chunk = cards.slice(s * PER_SHEET, (s + 1) * PER_SHEET);
      const fronts = chunk.map(c => faceHtml(c, false));
      const backs = chunk.map(c => faceHtml(c, true));
      while (fronts.length < PER_SHEET) { fronts.push(empty); backs.push(empty); }
      /* Turned over the long edge, a row reads right to left. */
      const mirrored = [];
      for (let r = 0; r < PER_SHEET; r += PER_ROW) mirrored.push(...backs.slice(r, r + PER_ROW).reverse());
      const head = side => `<p class="wk-sheet-head">Glosor · ${side} ${s + 1} av ${sheets}${side === 'framsida'
        ? ' · skriv ut dubbelsidigt och vänd längs långsidan' : ''}</p>`;
      html += `<section class="wk-sheet" data-side="front">${head('framsida')}<div class="wk-sheet-grid">${fronts.join('')}</div></section>`;
      html += `<section class="wk-sheet" data-side="back">${head('baksida')}<div class="wk-sheet-grid">${mirrored.join('')}</div></section>`;
    }
    return html;
  }

  /* ── A list, and a test ──────────────────────────────────────────────── */

  /* Every right answer, not only the one a card shows - but not the same one
     written another way, "i dag" and "idag" or "I'm twelve" and "I'm 12". */
  function different(answers) {
    const seen = new Set(), figures = /\d/.test(answers[0]);
    return answers.filter((a) => {
      const letters = FC_WORDS.normalize(a).replace(/ /g, '');
      return (figures || !/\d/.test(a)) && !seen.has(letters) && seen.add(letters);
    });
  }
  const answersOf = c => (c.kind === 'forms' ? c.full : c.kind === 'konj' && c.dir !== 'plural' ? c.say
    : c.kind === 'genus' ? c.say : c.answer.includes(' / ') ? c.answer : different(c.accept || [c.answer]).join(' / '));
  const questionOf = c => (c.kind === 'konj' ? `${c.front.text}: ${c.ask}` : c.front.text) + (c.kind !== 'word' && c.sub ? ` (${c.sub})` : '');

  function listHtml(cards, title) {
    const esc = P.esc;
    const rows = cards.map((c) => {
      /* A word that is asked from its picture, whichever way is chosen, may have the Swedish on its back. */
      const [sv, x] = c.kind === 'word' && c.dir === 'fran' ? [answersOf(c), c.front.text] : [c.kind === 'word' ? c.front.text : questionOf(c), answersOf(c)];
      return `<tr><td lang="sv">${esc(sv)}</td><td lang="${esc(c.lang)}">${esc(x)}</td></tr>`;
    });
    return `<section class="wk-sheet fc-paper"><h1>${esc(title)}</h1>
      <p class="fc-paper-note">Vik pappret bakåt längs linjen i mitten, så att den ena spalten göms. Skriv det du minns på ett annat papper och vik upp igen för att kolla.</p>
      <table class="fc-paper-list"><thead><tr><th>Svenska</th><th>${esc(P.LANGS[P.lang()].Name)}</th></tr></thead><tbody>${rows.join('')}</tbody></table></section>`;
  }

  function testHtml(cards, title) {
    const esc = P.esc;
    const n = cards.length;
    return `<section class="wk-sheet fc-paper"><h1>Förhör · ${esc(title)}</h1>
      <p class="fc-paper-name"><span>Namn</span><i></i><span>Datum</span><i></i></p>
      <ol class="fc-paper-test">${cards.map(c => `<li><span lang="${esc(c.front.lang)}">${esc(questionOf(c))}</span><i></i></li>`).join('')}</ol>
      <p class="fc-paper-score"><span>Rätt</span><i></i><span>av ${n}</span></p></section>
      <section class="wk-sheet fc-paper"><h1>Facit · ${esc(title)}</h1>
      <ol class="fc-paper-key">${cards.map(c => `<li><span lang="${esc(c.front.lang)}">${esc(questionOf(c))}</span> <b lang="${esc(c.answerLang)}">${esc(answersOf(c))}</b></li>`).join('')}</ol></section>`;
  }

  /* ── Choosing which ──────────────────────────────────────────────────── */

  function ask() {
    const ids = P.selectedIds();
    const n = once(P.selectedCards(ids).map(tillVersion)).length;
    if (!n) return;
    P.$('fc-printbox-what').textContent = `${P.roundTitle(ids)} · ${n} ord`;
    P.$('fc-printbox').showModal();
  }

  function print(kind) {
    P.$('fc-printbox').close();
    const ids = P.selectedIds();
    const chosen = P.selectedCards(ids);
    const cards = once(chosen.map(tillVersion));
    if (!cards.length) return;
    const title = P.roundTitle(ids);
    /* The test asks the way the settings say; its key has the words in the same order. */
    printOut(kind === 'lista' ? listHtml(cards, title) : kind === 'prov' ? testHtml(P.shuffle(chosen.slice()), title) : cardsHtml(cards));
  }

  const actions = () => ({
    'fc:print': () => ask(),
    'fc:printAs': (e, el) => print(el.dataset.print),
    'fc:closePrint': () => P.$('fc-printbox').close(),
  });

  function init(page) {
    P = page;
    for (const kind of ['pointerdown', 'keydown']) document.addEventListener(kind, pressed, true);
  }

  return { init, actions };
})();

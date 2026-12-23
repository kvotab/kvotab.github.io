/* ==========================================================================
   WINNETKAKORT - ON PAPER

   What "Skriv ut" prints, as the HTML of A4 sheets (winnetkakort.css and
   winnetkakort-page.css have their styles):

     cards      to cut out, the question on the front and the answer on the
                back, 18 to a sheet;
     problems   a page of them to write the answers on, with a key;
     diploma    for a pile that is all known.

   No page is touched, so Node can run it (winnetkakort/tests/test-paper.js).
   ========================================================================== */

const WK_PAPER = (() => {
  'use strict';

  const node = typeof WK_SETS === 'undefined';
  const S = node ? require('./winnetkakort-sets.js') : WK_SETS;
  const D = node ? require('./winnetkakort-draw.js') : WK_DRAW;
  const esc = D.esc;

  const questionOf = f => S.question(f, f.kind === 'op' ? f.form0 : 'text');
  const mark = color => `style="--wk-c: var(--wk-${color})"`;

  /* ── Cards to cut out ────────────────────────────────────────────────── */

  const PER_SHEET = 18; // 3 × 6 cards of 63 × 42 mm on A4, a little less high from an iPhone
  const PER_ROW = 3;

  function face(f, back, setOf, signs) {
    const set = setOf(f.set), q = questionOf(f);
    const band = `<span class="wk-pc-band">${esc(set.title)}</span>`;
    const body = back
      ? `<span class="wk-pc-ans">${esc(S.fmtPlain(q.answer))}</span><span class="wk-pc-full">${esc(S.plainText(D.answered(q), signs))}</span>`
      : `<span class="wk-pc-eq">${D.eqHtml(q.tokens, () => '<span class="wk-pc-box"></span>', signs)}</span>`
        + (q.note ? `<span class="wk-pc-note">${esc(q.note)}</span>` : '');
    return `<div class="wk-pc${back ? ' wk-pc-back' : ''}" ${mark(set.color)}>${band}${body}</div>`;
  }

  function cards({ facts, setOf, signs }) {
    const empty = '<div class="wk-pc wk-pc-empty"></div>';
    const sheets = Math.ceil(facts.length / PER_SHEET);
    let html = '';
    for (let s = 0; s < sheets; s++) {
      const chunk = facts.slice(s * PER_SHEET, (s + 1) * PER_SHEET);
      const fronts = chunk.map(f => face(f, false, setOf, signs));
      const backs = chunk.map(f => face(f, true, setOf, signs));
      while (fronts.length < PER_SHEET) { fronts.push(empty); backs.push(empty); }
      /* Turned over the long edge, a row reads right to left. */
      const mirrored = [];
      for (let r = 0; r < PER_SHEET; r += PER_ROW) mirrored.push(...backs.slice(r, r + PER_ROW).reverse());
      const head = side => `<p class="wk-sheet-head">Winnetkakort · ${side} ${s + 1} av ${sheets}${side === 'framsida'
        ? ' · skriv ut dubbelsidigt och vänd längs långsidan' : ''}</p>`;
      html += `<section class="wk-sheet" data-side="front">${head('framsida')}<div class="wk-sheet-grid">${fronts.join('')}</div></section>`;
      html += `<section class="wk-sheet" data-side="back">${head('baksida')}<div class="wk-sheet-grid">${mirrored.join('')}</div></section>`;
    }
    return html;
  }

  /* ── A page of problems ──────────────────────────────────────────────── */

  /* 3 × 16 sums, or 2 × 14 when a question is in words and needs the width. */
  const LAYOUT = Object.freeze({ narrow: { cols: 3, rows: 16 }, wide: { cols: 2, rows: 14 } });
  const isWide = facts => facts.some(f => D.asked(questionOf(f), 'punkt').length > 22);
  const layoutOf = facts => (isWide(facts) ? LAYOUT.wide : LAYOUT.narrow);
  const roomFor = facts => layoutOf(facts).cols * layoutOf(facts).rows;

  /**
   * As many problems as there is room for: every card once, then over again
   * in a new order, and never the same one twice running.
   *
   * @param {Object[]} facts - in the order they matter; those past the room are left out
   * @param {number} room
   * @param {function(Object[]): Object[]} shuffle - shuffles in place
   */
  function fill(facts, room, shuffle) {
    if (facts.length >= room) return shuffle(facts.slice(0, room));
    const out = [];
    while (facts.length && out.length < room) {
      const turn = shuffle(facts.slice());
      if (turn.length > 1 && out.length && out[out.length - 1] === turn[0]) turn.push(turn.shift());
      out.push(...turn);
    }
    return out.slice(0, room);
  }

  function problems({ facts, title, name, signs }) {
    const { cols, rows } = layoutOf(facts);
    const page = key => {
      const items = facts.map(f => {
        const q = questionOf(f);
        const eq = key
          ? D.eqHtml(D.answered(q), () => '', signs)
          : D.eqHtml(q.tokens, () => '<span class="wk-ws-line"></span>', signs);
        return `<li><span class="wk-ws-eq">${eq}</span></li>`;
      }).join('');
      const head = key
        ? `<h2>Facit</h2><p>${esc(title)}</p>`
        : `<h2>${esc(title)}</h2><p class="wk-ws-fields"><span>Namn: <b>${esc(name)}</b></span><span>Datum:</span><span>Rätt: <i></i> av ${facts.length}</span></p>`;
      return `<section class="wk-sheet wk-ws${key ? ' wk-ws-key' : ''}" style="--cols: ${cols}; --rows: ${rows}">
        <div class="wk-ws-head">${head}</div><ol>${items}</ol><p class="wk-ws-foot">Winnetkakort · kvotab.se</p></section>`;
    };
    return page(false) + page(true);
  }

  /* ── A diploma ───────────────────────────────────────────────────────── */

  function diploma({ name, set, cards: n, date, best, motif }) {
    return `<section class="wk-sheet wk-dip" ${mark(set.color)}><div class="wk-dip-frame">
        <p class="wk-dip-kind">Diplom</p>
        ${motif ? `<p class="wk-dip-motif">${esc(motif)}</p>` : ''}
        <h2>${esc(name)}</h2>
        <p class="wk-dip-can">kan</p>
        <p class="wk-dip-pile">${esc(set.title)}</p>
        <p class="wk-dip-how">${n === 1 ? 'Kortet' : `Alla ${n} korten`} sitter – snabbt och rätt.${best ? `<br>Rekord: ${esc(best)}` : ''}</p>
        <div class="wk-dip-foot"><span>${esc(date)}</span><span>Underskrift</span></div>
      </div></section>`;
  }

  return { PER_SHEET, cards, LAYOUT, isWide, roomFor, fill, problems, diploma };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = WK_PAPER;

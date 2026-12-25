/* ==========================================================================
   BOKSTÄVER: ON PAPER

   What has been learned on the glass is to be used on paper, so there are
   sheets to print:

     sheet(chars, opt)   practice: each letter large with its arrows, faint
                         ones to trace, dots to begin at, and empty lines
     poster(set, style)  all the letters of a set with their arrows, on one
                         paper, to put on the wall
     own(text, …)        a text in the writer's own letters

   Everything is SVG, in the same shapes as on the screen, with colours that
   stay when the printer has only black. The browser prints #bk-paper and
   nothing else of the page.
   ========================================================================== */
(function (root) {
  'use strict';

  const GL = root.BK_GLYPHS, D = root.BK_DRAW, SAY = root.BK_SAY;
  const r1 = v => Math.round(v * 10) / 10;

  // How high a small letter is on paper, in mm; an exercise book has some 4.
  const MM = { stor: 9, mellan: 6, liten: 4 };

  /** A letter with the way through it: a wide pale stroke, arrows, and a numbered dot where each stroke begins. */
  function guided(g, at = 0, opt = {}) {
    const lane = (pts, cls, w) => `<path class="${cls}" stroke-width="${w}" d="${D.dOf(pts)}"/>`;
    let out = '';
    g.strokes.forEach(s => { out += lane(s.points, 'pale', s.tap ? 20 : s.dot ? 11 : opt.wide || 22); });
    g.strokes.forEach(s => {
      if (s.dot) return;
      out += lane(s.guide, 'way', 2.6);
      const w = 9.5;
      for (const { x, y, ux, uy } of s.heads) out += `<path class="head" d="M${r1(x + ux * w * 0.55)} ${r1(y + uy * w * 0.55)}L${r1(x - ux * w * 0.55 - uy * w * 0.5)} ${r1(y - uy * w * 0.55 + ux * w * 0.5)}L${r1(x - ux * w * 0.55 + uy * w * 0.5)} ${r1(y - uy * w * 0.55 - ux * w * 0.5)}z"/>`;
    });
    const put = [], n = g.strokes.length, r = (n > 1 ? 9.5 : 7.5) * (opt.dots || 1);
    g.strokes.forEach((s, k) => {
      let q = s.points[0];
      for (let i = 0; i < s.points.length && put.some(p => Math.hypot(p.x - q.x, p.y - q.y) < 2.2 * r); i += 2) q = s.points[i];
      put.push(q);
      out += `<circle class="start" cx="${r1(q.x)}" cy="${r1(q.y)}" r="${r1(r)}"/>` + (n > 1 ? `<text class="num" font-size="${r1(r * 1.37)}" x="${r1(q.x)}" y="${r1(q.y + r * 0.485)}">${k + 1}</text>` : '');
    });
    return `<g transform="translate(${r1(at)} 0)">${out}</g>`;
  }
  /** A letter alone, faint, to write over. */
  const faint = (g, at) => `<g transform="translate(${r1(at)} 0)">${g.strokes.map(s => `<path class="faint" stroke-width="${s.tap ? 12 : 9}" d="${D.dOf(s.points)}"/>`).join('')}</g>`;
  const dotAt = (g, at) => `<circle class="start" cx="${r1(at + g.strokes[0].points[0].x)}" cy="${r1(g.strokes[0].points[0].y)}" r="6"/>`;

  /** The four lines of a writing book from x0 to x1, in units. */
  const lines = (x0, x1) => [[-GL.CAP, 'mid'], [-GL.X, 'mid dash'], [0, 'rule'], [GL.DEEP, 'mid']].map(([y, cls]) => `<path class="${cls}" d="M${r1(x0)} ${y}H${r1(x1)}"/>`).join('');
  const drawing = (w, y0, y1, body) => `<svg class="bk-print" viewBox="0 ${r1(y0)} ${r1(w)} ${r1(y1 - y0)}" aria-hidden="true">${body}</svg>`;

  const WIDE = 186, MODEL = 31;  // mm: a paper that can be written on, and the letter to look at

  /*
    One letter: large with its way on the left, and beside it rows to write
    in: over faint ones, from dots, and with nothing but the lines.
  */
  function block(ch, opt) {
    const g = GL.glyph(ch, opt.style), mm = MM[opt.size] || MM.mellan, fam = SAY.rhythm(g);
    const top = Math.max(GL.CAP + 8, 14 - g.box.y0);
    const w = (WIDE - MODEL - 5) * 100 / mm, step = Math.max(g.body.w + 46, 92), many = Math.floor((w - 20) / step), rows = [];
    const x = k => 14 + k * step - g.body.x0;
    const row = body => `<div class="bk-print-row">${drawing(w, -Math.max(GL.CAP, -g.box.y0) - 8, GL.DEEP + 8, lines(0, w) + body)}</div>`;
    const half = Math.ceil(many / 2);
    rows.push(row(Array.from({ length: many }, (_, k) => (k < half ? faint(g, x(k)) + dotAt(g, x(k)) : dotAt(g, x(k)))).join('')));
    for (let i = 1; i < (opt.rows || (mm > 7 ? 2 : 3)); i++) rows.push(row(i === 1 ? dotAt(g, x(0)) : ''));
    const vw = Math.max(g.box.w + 40, 150);
    return `<section class="bk-print-block"><div class="bk-print-model">${drawing(vw, -top, GL.DEEP + 14, lines(0, vw) + guided(g, vw / 2 - (g.body.x0 + g.body.x1) / 2))}<p>${esc(fam)}</p></div><div class="bk-print-rows">${rows.join('')}</div></section>`;
  }
  const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /** How high above the line a row of letters reaches: some have a ring or dots over a capital. */
  const above = items => Math.min(-GL.CAP - 8, ...items.map(i => (i.g ? i.g.box : i.box).y0 - 10));

  /** Practice for these letters, and lines with words to write after a model. */
  function sheet(chars, opt = {}) {
    const mm = MM[opt.size] || MM.mellan, w = WIDE * 100 / mm;
    const words = (opt.words || []).map(t => {
      const s = D.set(t, { style: opt.style }), body = s.items.map(i => (i.g ? i.g.strokes.map(q => `<path class="ink" stroke-width="${q.tap ? 11 : 8}" transform="translate(${r1(i.x + 14)} 0)" d="${D.dOf(q.points)}"/>`).join('') : '')).join('');
      return `<section class="bk-print-word"><div class="bk-print-row">${drawing(w, above(s.items), GL.DEEP + 8, lines(0, w) + body)}</div><div class="bk-print-row">${drawing(w, -GL.CAP - 8, GL.DEEP + 8, lines(0, w))}</div></section>`;
    }).join('');
    return head('Bokstäver', true) + chars.map(ch => block(ch, opt)).join('') + (words ? `<h2 class="bk-print-h2">Skriv av orden</h2>${words}` : '') + foot('Börja vid den gröna pricken och följ pilarna. Säg orden tyst medan du skriver.');
  }

  /** All the letters of a set on one paper. */
  function poster(set, style) {
    const chars = GL.FAMILIES.filter(f => f.set === set), names = { small: 'Små bokstäver', big: 'Stora bokstäver', figure: 'Siffror' };
    const one = ch => { const g = GL.glyph(ch, style), top = Math.max(GL.CAP + 8, 14 - g.box.y0), vw = 176; return `<figure>${drawing(vw, -Math.max(top, GL.CAP + 52), GL.DEEP + 14, lines(6, vw - 6) + guided(g, vw / 2 - (g.body.x0 + g.body.x1) / 2, { dots: 1.3 }))}</figure>`; };
    return head(names[set], false) + chars.map(f => `<section class="bk-print-family"><h2>${esc(f.name)} <span>${esc(f.text)}</span></h2><div class="bk-print-grid">${f.chars.map(one).join('')}</div></section>`).join('') + foot('Den gröna pricken visar var strecket börjar. Finns det flera är de numrerade i tur och ordning.');
  }

  /** A text in somebody's own letters. `ink` gives the strokes for a letter, or nothing. */
  function own(text, ink, opt = {}) {
    const mm = MM[opt.size] || MM.mellan, w = WIDE * 100 / mm, rows = text.split('\n').flatMap(t => (t.trim() ? D.wrap(t, w - 40, { own: ink, style: opt.style }) : ['']));
    return rows.map(t => {
      const s = D.set(t, { own: ink, style: opt.style });
      return `<div class="bk-print-row">${drawing(w, above(s.items), Math.max(GL.DEEP + 8, ...s.items.map(i => i.box.y1 + 8)), lines(0, w) + s.items.map(i => `<g transform="translate(${r1(i.x + 14)} 0)">${i.g ? i.g.strokes.map(q => `<path class="ink" stroke-width="${q.tap ? 11 : 8}" d="${D.dOf(q.points)}"/>`).join('') : i.runs.map(r => `<path class="ink" stroke-width="8" d="${D.soft(r)}"/>`).join('')}</g>`).join(''))}</div>`;
    }).join('') + foot('');
  }

  const head = (title, line) => `<div class="bk-print-head"><h1>${esc(title)}</h1>${line ? '<p>Skrivet av <span class="bk-print-line"></span> Datum <span class="bk-print-line is-short"></span></p>' : ''}</div>`;
  const foot = text => `<p class="bk-print-foot">${esc(text)}${text ? ' ' : ''}kvotab.se/bokstaver.html</p>`;

  // ── To the printer ───────────────────────────────────────────────────────

  let asked = 0, times = 0;
  /** Puts it where the printer finds it, and asks for the print. */
  function print(html, kind) {
    const box = document.getElementById('bk-paper');
    box.innerHTML = html; box.dataset.kind = kind || '';
    document.documentElement.classList.add('bk-printing');
    asked = performance.now(); times++;
    // A phone and an iPad make the papers after print() has come back: the box stays until something else is done.
    setTimeout(() => window.print(), 80);
  }
  const clear = () => { if (asked && performance.now() - asked > 5000) { asked = 0; document.documentElement.classList.remove('bk-printing'); document.getElementById('bk-paper').textContent = ''; } };
  document.addEventListener('pointerdown', clear, true); document.addEventListener('keydown', clear, true);

  /** Safari on an iPad or a phone asks back from a page's second print on, whichever way it is asked for one: "blockerats från att skriva ut automatiskt". */
  const asksBack = () => times > 0 && typeof navigator.standalone === 'boolean' && navigator.maxTouchPoints > 1;

  root.BK_PAPER = { sheet, poster, own, print, asksBack, guided, drawing, lines, block, MM };
})(window);

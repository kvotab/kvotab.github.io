/* ==========================================================================
   BOKSTÄVER: ON PAPER

   What has been learned on the glass is to be used on paper, so there are
   sheets to print:

     sheet(chars, opt)   practice: each letter large with its arrows, faint
                         ones to trace, dots to begin at, and empty lines
     poster(set, style)  all the letters of a set with their arrows, on one
                         paper, to put on the wall
     own(text, …)        a text in the writer's own letters
     models(list, opt)   lines of text to write after a model
     empty(opt)          nothing but lines
     diploma(opt)        for a whole set that sits, in the writer's own letters
     report(opt)         how it goes, for whoever helps
     dialog(app)         asks which of them, and how large

   Everything is SVG, in the same shapes as on the screen, with colours that
   stay when the printer has only black. The browser prints #bk-paper and
   nothing else of the page.
   ========================================================================== */
(function (root) {
  'use strict';

  const GL = root.BK_GLYPHS, D = root.BK_DRAW, SAY = root.BK_SAY, S = root.BK_STORE, W = root.BK_WORDS;
  const { $, h, button, seg, open, shut } = root.BK_DOM;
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
  const TALL = 255;              // mm: how high a Letter is between its margins; an A4 has some more
  const SITE = 'kvotab.se/bokstaver.html';

  /*
    One letter: large with its way on the left, and beside it rows to write
    in: over faint ones, from dots, and with nothing but the lines. Gives
    { html, high }, how high it is on the paper in mm.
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
    const vw = Math.max(g.box.w + 40, 150), beside = rows.length * (Math.max(GL.CAP, -g.box.y0) + GL.DEEP + 16) * mm / 100 + (rows.length - 1) * 4;
    const high = Math.max(beside, MODEL * (top + GL.DEEP + 14) / vw + 1 + 3.8 * Math.ceil(fam.length / 20)) + 4;
    return { high, html: `<section class="bk-print-block"><div class="bk-print-model">${drawing(vw, -top, GL.DEEP + 14, lines(0, vw) + guided(g, vw / 2 - (g.body.x0 + g.body.x1) / 2))}<p>${esc(fam)}</p></div><div class="bk-print-rows">${rows.join('')}</div></section>` };
  }
  const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /** How high above the line a row of letters reaches: some have a ring or dots over a capital. */
  const above = items => Math.min(-GL.CAP - 8, ...items.map(i => (i.g ? i.g.box : i.box).y0 - 10));

  const bare = w => `<div class="bk-print-row">${drawing(w, -GL.CAP - 8, GL.DEEP + 8, lines(0, w))}</div>`;
  /** A row to write after, and one to write on beneath it. What is too long for the paper is parted between its words; a word that is, is made smaller. */
  function after(t, opt) {
    const most = WIDE * 100 / (MM[opt.size] || MM.mellan);
    return D.wrap(t, most - 28, { style: opt.style }).map(row => {
      const s = D.set(row, { style: opt.style }), w = Math.max(most, s.width + 28);
      return `<section class="bk-print-word"><div class="bk-print-row">${drawing(w, above(s.items), GL.DEEP + 8, lines(0, w) + written(s.items))}</div>${bare(w)}</section>`;
    }).join('');
  }

  /** How high a row of lines is on the paper, in mm. */
  const rowHigh = opt => (GL.CAP + GL.DEEP + 16) * (MM[opt.size] || MM.mellan) / 100;

  /*
    How many words there is room for after letters that are so high: what the
    paper still holds, and if that is hardly any, a paper more of them. So no
    paper has a single word on it.
  */
  function roomFor(highs, opt) {
    const HEAD = 21, TITLE = 16, one = 2 * rowHigh(opt) + 8.5;
    let y = HEAD;
    for (const h of highs) { if (y + h > TALL) y = 0; y += h; }
    const here = Math.max(0, Math.floor((TALL - y - TITLE) / one));
    return Math.min(8, here > 1 ? here : here + Math.floor((TALL - TITLE) / one));
  }

  /** Practice for these letters, and lines to write words after a model: words(n) gives them, as many as there is room for. */
  function sheet(chars, opt = {}) {
    const blocks = chars.map(ch => block(ch, opt)), list = opt.words ? opt.words(roomFor(blocks.map(b => b.high), opt)) : [];
    return head('Bokstäver', true, 'Börja vid den gröna pricken och följ pilarna. Säg orden tyst medan du skriver.') + blocks.map(b => b.html).join('') + (list.length ? `<h2 class="bk-print-h2">Skriv av orden</h2>${list.map(t => after(t, opt)).join('')}` : '');
  }

  /** Words and sentences, each with a row beneath it. */
  const models = (list, opt = {}) => head(opt.title || 'Skriv av', true) + list.map(t => after(t, opt)).join('');

  /** Lines and nothing else, a whole paper of them. */
  function empty(opt = {}) {
    const w = WIDE * 100 / (MM[opt.size] || MM.mellan);
    return head('', true) + `<div class="bk-print-rows">${bare(w).repeat(Math.floor((TALL - 14) / (rowHigh(opt) + 4)))}</div>`;
  }

  /** All the letters of a set on one paper. */
  function poster(set, style) {
    const chars = GL.FAMILIES.filter(f => f.set === set), names = { small: 'Små bokstäver', big: 'Stora bokstäver', figure: 'Siffror' };
    const one = ch => { const g = GL.glyph(ch, style), top = Math.max(GL.CAP + 8, 14 - g.box.y0), vw = 176; return `<figure>${drawing(vw, -Math.max(top, GL.CAP + 52), GL.DEEP + 14, lines(6, vw - 6) + guided(g, vw / 2 - (g.body.x0 + g.body.x1) / 2, { dots: 1.3 }))}</figure>`; };
    return head(names[set], false) + chars.map(f => `<section class="bk-print-family"><h2>${esc(f.name)} <span>${esc(f.text)}</span></h2><div class="bk-print-grid">${f.chars.map(one).join('')}</div></section>`).join('') + '<p class="bk-print-foot">Den gröna pricken visar var strecket börjar. Finns det flera är de numrerade i tur och ordning.</p>';
  }

  /** A text in somebody's own letters. `ink` gives the strokes for a letter, or nothing. */
  function own(text, ink, opt = {}) {
    const mm = MM[opt.size] || MM.mellan, w = WIDE * 100 / mm, rows = text.split('\n').flatMap(t => (t.trim() ? D.wrap(t, w - 40, { own: ink, style: opt.style }) : ['']));
    return rows.map(t => {
      const s = D.set(t, { own: ink, style: opt.style });
      return `<div class="bk-print-row">${drawing(w, above(s.items), Math.max(GL.DEEP + 8, ...s.items.map(i => i.box.y1 + 8)), lines(0, w) + written(s.items))}</div>`;
    }).join('') + `<p class="bk-print-foot">${SITE}</p>`;
  }

  // ── For the wall, and for whoever helps ──────────────────────────────────

  const ALL = { small: 'alla små bokstäver', big: 'alla stora bokstäver', figure: 'alla siffror' };
  /** `ink` gives the strokes for a letter, or nothing; `day` says when, in words. */
  function diploma({ who, set, day, ink, style }) {
    const line = (t, most) => D.wrap(t, most, { own: ink, style }).map(row => {
      const s = D.set(row, { own: ink, style }), x = Math.max(0, (most - s.width) / 2);
      return `<div class="bk-print-row">${drawing(most, above(s.items), Math.max(GL.DEEP + 4, ...s.items.map(i => i.box.y1 + 6)), written(s.items, x))}</div>`;
    }).join('');
    // The name as large as it can be on one row; the figures on one row, too.
    const wide = Math.max(700, D.set(who, { own: ink, style }).width + 40), text = GL.SETS[set].join(' '), most = set === 'figure' ? D.set(text, { own: ink, style }).width + 40 : 1500;
    return `<section class="bk-diploma"><div class="bk-diploma-in"><p class="bk-diploma-over">Diplom</p><div class="bk-diploma-who">${line(who, wide)}</div><p class="bk-diploma-text">kan skriva ${ALL[set]} rätt väg</p><div class="bk-diploma-all">${line(text, most)}</div><div class="bk-diploma-foot"><p><span class="bk-print-line"></span><br>Datum</p><p><span class="bk-print-line"></span><br>Underskrift</p></div><p class="bk-diploma-day">Alla satt i handen ${esc(day)}</p></div></section>`;
  }
  /** Letters set on a line, moved by x: the model's as they are drawn, and somebody's own in ink. */
  const written = (items, x = 14) => items.map(i => `<g transform="translate(${r1(i.x + x)} 0)">${i.g ? i.g.strokes.map(q => `<path class="ink" stroke-width="${q.tap ? 11 : 8}" d="${D.dOf(q.points)}"/>`).join('') : i.runs.map(r => `<path class="ink" stroke-width="8" d="${D.soft(r)}"/>`).join('')}</g>`).join('');

  /** `body` is what the page shows of it, as it stands. */
  const report = ({ title, body }) => `${head(title)}<div class="bk-report">${body}</div>`;

  /*
    What stands over the first paper: a title, where the paper comes from, a
    line for who wrote it, and what there is to say of it. At the end it would
    now and then have been alone on a paper of its own.
  */
  const head = (title, line, say) => `<div class="bk-print-head"><h1>${esc(title)}${title ? ' ' : ''}<small>${SITE}</small></h1>${line ? '<p>Skrivet av <span class="bk-print-line"></span> Datum <span class="bk-print-line is-short"></span></p>' : ''}</div>${say ? `<p class="bk-print-say">${esc(say)}</p>` : ''}`;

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

  // ── What is to be printed ────────────────────────────────────────────────

  const SETS = [['small', 'Små'], ['big', 'Stora'], ['figure', 'Siffror']], SIZES = [['stor', 'Stor'], ['mellan', 'Mellan'], ['liten', 'Liten']];
  /** `picked` are letters that somebody has pointed out already, and `set` the ones that are looked at. */
  function dialog(app, { picked = [], set = 'small' } = {}) {
    const me = app.me(), now = S.todays(me, S.dayOf()), due = [...now.done, ...now.fresh, ...now.review], style = S.styleOf(me);
    const kinds = [
      ...(due.length ? [['today', 'Dagens bokstäver', `${due.join(' ')}, med rader att öva på och ord att skriva av.`]] : []),
      ['own', 'Valda bokstäver', 'De du skriver här, med rader att öva på och ord att skriva av.'],
      ['set', 'Alla bokstäver', 'Varje bokstav med en stor förebild, några att skriva ovanpå och tomma rader.'],
      ...(me.own.length ? [['words', 'Egna ord', 'Orden du har skrivit in, med en rad under vart och ett.']] : []),
      ['empty', 'Tomma rader', 'Ett papper med linjer, för läxan eller vad du vill.'],
      ['poster', 'Affisch', 'Alla bokstäver med pilar på ett papper, att sätta upp på väggen.'],
    ];
    const state = { kind: picked.length ? 'own' : due.length ? 'today' : 'set', size: me.size, set };
    const pick = h('input', { type: 'text', id: 'bk-print-pick', maxlength: 40, autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', 'aria-label': 'Bokstäver att öva på' });
    pick.value = picked.join('');
    const typed = () => [...new Set([...pick.value.normalize('NFC')].filter(c => GL.has(c) && GL.setOf(c) !== 'sign'))];
    const sets = seg('Vilka bokstäver', SETS, state.set, v => { state.set = v; }), sizes = h('div', { class: 'bk-row' }, h('span', { class: 'bk-dim', text: 'Storlek på raderna' }), seg('Storlek på raderna', SIZES, state.size, v => { state.size = v; }));
    const list = h('div', { class: 'bk-kinds', role: 'radiogroup', 'aria-label': 'Vad ska skrivas ut?' }, kinds.map(([id, name, text]) => {
      const box = h('input', { type: 'radio', name: 'bk-print-kind', value: id });
      box.checked = id === state.kind;
      box.addEventListener('change', () => { state.kind = id; draw(); if (id === 'own' && !pick.value) pick.focus(); });
      return h('div', { class: 'bk-kind', 'data-kind': id }, h('label', {}, box, h('span', {}, h('b', { text: name }), h('small', { text }))));
    }));
    /** What more there is to say of a kind stands under it. */
    const draw = () => {
      const at = list.querySelector(`[data-kind="${state.kind}"]`);
      pick.remove(); sets.remove();
      if (state.kind === 'own') at.append(pick); else if (state.kind === 'set' || state.kind === 'poster') at.append(sets);
      sizes.hidden = state.kind === 'poster';
    };
    const go = () => {
      const { kind, size } = state, chars = kind === 'today' ? due : kind === 'own' ? typed() : GL.SETS[state.set];
      if (kind === 'own' && !chars.length) { pick.focus(); return; }
      shut('print');
      if (kind === 'poster') print(poster(state.set, style), kind);
      else if (kind === 'empty') print(empty({ size }), kind);
      else if (kind === 'words') print(models(me.own, { size, style, title: 'Egna ord' }), kind);
      else print(sheet(chars, { size, style, words: kind === 'set' || !chars.some(c => GL.setOf(c) === 'small') ? null : n => { const list = []; while (list.length < n) list.push(W.pick('alla', chars, list, Math.random, 9)); return list; } }), 'sheet');
    };
    $('print-body').replaceChildren(...[
      list, sizes,
      asksBack() ? h('p', { class: 'bk-dim' }, 'Säger surfplattan att sidan har blockerats från att skriva ut? Tryck på ', h('b', { text: 'Tillåt' }), '.') : null,
    ].filter(Boolean));
    $('print-foot').replaceChildren(button({ icon: 'print', label: 'Skriv ut', go: true, act: go }));
    draw(); open('print');
  }

  root.BK_PAPER = { dialog, sheet, poster, own, models, empty, diploma, report, print, asksBack, guided, drawing, lines, block, MM };
})(window);

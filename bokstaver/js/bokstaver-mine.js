/* ==========================================================================
   BOKSTÄVER: ONE'S OWN HANDWRITING

     look       a letter: how it goes, and how somebody wrote it before and
                writes it now, both shown again by the pen
     view       the writer's own alphabet, a text written in it, before and
                now, the minute's results and the inks that have been won

   The letters are the ones the writer has picked out as their finest. Those
   that are still missing are lent from the model, and paler.
   ========================================================================== */
(function (root) {
  'use strict';

  const GL = root.BK_GLYPHS, SAY = root.BK_SAY, P = root.BK_PATH, D = root.BK_DRAW, S = root.BK_STORE, J = root.BK_JUDGE, PAPER = root.BK_PAPER;
  const { $, h, button, seg, open, shut, toast, keepFile } = root.BK_DOM, { FRAME, tick } = root.BK_BOXES;

  // ── A small picture that can move ────────────────────────────────────────

  class Mini {
    constructor(canvas) { this.canvas = canvas; this.run = 0; this.k = Math.min(3, window.devicePixelRatio || 1); }
    fit() {
      const w = Math.round(this.canvas.clientWidth), hh = Math.round(this.canvas.clientHeight), W = Math.round(w * this.k), H = Math.round(hh * this.k);
      if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
      this.w = w; this.h = hh;
      this.c = this.canvas.getContext('2d');
      this.c.setTransform(this.k, 0, 0, this.k, 0, 0); this.c.clearRect(0, 0, w, hh);
      return this.c;
    }
    still(fn) { this.run++; if (this.canvas.clientWidth) fn(this.fit()); }
    /** Frame after frame until fn gives false. Something else played in the same place ends it. */
    play(fn) {
      const mine = ++this.run, t0 = performance.now();
      return new Promise(done => {
        const step = () => {
          if (mine !== this.run || !this.canvas.isConnected || !this.canvas.clientWidth) return done(false);
          if (fn(this.fit(), (performance.now() - t0) / 1000) === false) return done(true);
          requestAnimationFrame(step);
        };
        step();
      });
    }
    /** Where something of this box stands, on lines. */
    frame(box) {
      const top = Math.max(GL.CAP + 12, 12 - box.y0), low = Math.max(GL.DEEP + 12, box.y1 + 12), unit = Math.min((this.w - 24) / Math.max(box.w + 30, 130), (this.h - 8) / (top + low));
      return { base: (this.h - (top + low) * unit) / 2 + top * unit, unit, left: this.w / 2 - (box.x0 + box.x1) / 2 * unit };
    }
  }

  /** The way a letter goes, once. */
  function showWay(mini, g, left) {
    const m = P.film(g, 200);
    return mini.play((ctx, t) => {
      const f = mini.frame(g.box), a = m.at(Math.max(0, t - 0.3)), c = D.palette();
      D.lines(ctx, f, 8, mini.w - 8); D.track(ctx, m.lanes, f, { width: 24 });
      m.lanes.forEach((l, i) => { const upto = i < a.stroke || a.done ? l.pts.length : i === a.stroke && t > 0.3 ? Math.round(a.i) + 1 : 0; if (upto) D.ink(ctx, l.pts, f, c.good, { upto }); });
      D.starts(ctx, g, f, { size: 10 });
      if (!a.done) D.pen(ctx, a, f, { size: 0.62, left });
      return t < m.length + 0.4;
    });
  }
  /** The same letter as somebody wrote it. */
  function showInk(mini, runs, colour, left) {
    const back = D.replay(runs, { least: 1, most: 2.4 }), box = GL.boxOf(runs);
    return mini.play((ctx, t) => {
      const f = mini.frame(box), a = back.at(Math.max(0, t - 0.3));
      D.lines(ctx, f, 8, mini.w - 8);
      runs.forEach((r, i) => { if (i <= a.stroke && t > 0.3) D.ink(ctx, r, f, colour, { upto: i < a.stroke ? undefined : a.upto }); });
      if (!a.done && a.q) D.pen(ctx, { ...a.q, down: a.down }, f, { size: 0.62, left });
      return t < back.length + 0.4;
    });
  }
  const stillInk = (mini, runs, colour) => mini.still(ctx => { const f = mini.frame(GL.boxOf(runs)); D.lines(ctx, f, 8, mini.w - 8); runs.forEach(r => D.ink(ctx, r, f, colour)); });

  // ── A letter looked at ───────────────────────────────────────────────────

  /*
    `list` says which ink there is to look at: [[label, { ink, way }], …].
    `practise` is called if the writer wants to practise the letter.
  */
  function look(me, ch, list, practise) {
    const style = S.styleOf(me), g = GL.glyph(ch, style), body = $('look-body'), wayC = h('canvas', { class: 'bk-mini', role: 'img', 'aria-label': `Så går ${SAY.theOne(ch)}: ${SAY.rhythm(g)}` }), inkC = h('canvas', { class: 'bk-mini', role: 'img', 'aria-label': 'Så skrev du' });
    const way = new Mini(wayC), own = new Mini(inkC), text = h('p', { class: 'bk-look-text', role: 'status' });
    let at = list.length - 1;
    $('look-title').textContent = SAY.cap(SAY.theOne(ch));
    const judged = i => { const runs = S.unpack(list[i][1].ink), v = J.judge(runs, ch, { frame: FRAME, left: me.left, style }); return { runs, v, e: SAY.explain(v), good: v.way === 'right' || v.way === 'almost' }; };
    async function play(i) {
      at = i;
      const { runs, e, good } = judged(i), c = D.palette();
      text.textContent = good ? `${e.head}${e.text ? ' ' + e.text : ''}` : `${e.head}. ${e.text}`;
      text.dataset.kind = good ? 'good' : 'other';
      if (await showInk(own, runs, good ? c.good : c.other, me.left)) showWay(way, g, me.left);
    }
    body.replaceChildren(
      h('div', { class: 'bk-look' },
        list.length ? h('figure', {}, h('figcaption', { text: 'Så skrev du' }), inkC, list.length > 1 ? seg('Vilken', list.map((q, i) => [i, q[0]]), at, i => play(Number(i))) : null) : null,
        h('figure', {}, h('figcaption', { text: 'Så går den' }), wayC, h('p', { class: 'bk-look-beat', text: SAY.rhythm(g) }))),
      list.length ? text : h('p', { class: 'bk-look-text', text: g.tip || '' }),
      h('div', { class: 'bk-dialog-foot' },
        button({ icon: 'again', label: 'Visa igen', act: () => (list.length ? play(at) : showWay(way, g, me.left)) }),
        practise ? button({ icon: 'pen', label: `Öva på ${ch}`, go: true, act: () => { shut('look'); practise(ch); } }) : null));
    open('look');
    if (list.length) { way.still(ctx => { const f = way.frame(g.box); D.lines(ctx, f, 8, way.w - 8); D.track(ctx, P.lanes(g), f, { width: 24 }); D.starts(ctx, g, f, { size: 10 }); }); play(at); } else showWay(way, g, me.left);
  }

  /** What there is to see of a letter, oldest first. */
  function kept(s) {
    const out = [];
    if (s.before) out.push(['Förut', s.before]);
    if (s.after) out.push(['Nu', s.after]);
    if (s.best) out.push([s.after || s.before ? 'Finast' : 'Din finaste', s.best]);
    return out;
  }

  // ── Written in one's own letters ─────────────────────────────────────────

  /** The strokes of a letter as this writer makes it, or null. */
  function mine(me) {
    const known = new Map();
    return ch => {
      if (!known.has(ch)) { const s = S.peek(me, ch), k = s.best || (s.after && s.after.way !== 'none' ? s.after : null) || (s.before && s.before.way !== 'none' ? s.before : null); known.set(ch, k ? S.unpack(k.ink) : null); }
      return known.get(ch);
    };
  }

  /*
    A text laid out for a picture `w` wide: rows of letters, each stroke with
    its place, in the order they are written.
  */
  function lay(text, me, w, size) {
    const own = mine(me), style = S.styleOf(me), edge = w < 500 ? 14 : 28, out = [];
    let unit = size;
    const parts = text.split('\n'), width = t => D.set(t, { own, style }).width, longest = Math.max(...text.split(/\s+/).map(width), 1);
    unit = Math.min(unit, (w - 2 * edge) / (longest + 10));
    const rows = parts.flatMap(t => (t.trim() ? D.wrap(t, (w - 2 * edge) / unit, { own, style }) : [''])), step = (GL.CAP + GL.DEEP + 40) * unit;
    rows.forEach((t, k) => {
      const s = D.set(t, { own, style }), base = 18 + (GL.CAP + 24) * unit + k * step;
      for (const i of s.items) {
        const f = { base, unit, left: edge + i.x * unit };
        if (i.g) for (const q of P.lanes(i.g)) out.push({ f, run: q.pts, lent: true }); else for (const r of i.runs) out.push({ f, run: r, lent: false });
      }
    });
    return { strokes: out, rows: rows.length, unit, height: Math.ceil(36 + rows.length * step), base: k => 18 + (GL.CAP + 24) * unit + k * step, edge, lent: [...new Set([...text].filter(c => GL.has(c) && !own(c)))] };
  }
  function paintText(ctx, l, w, colour, opt = {}) {
    for (let k = 0; k < l.rows; k++) D.lines(ctx, { base: l.base(k), unit: l.unit }, 10, w - 10, { outer: false });
    const upto = opt.upto || { stroke: l.strokes.length, upto: 0 };
    l.strokes.forEach((s, i) => { if (i <= upto.stroke) D.ink(ctx, s.run, s.f, s.lent ? D.palette().guide : colour, { upto: i < upto.stroke ? undefined : upto.upto, width: 9 }); });
  }

  // ── The view ─────────────────────────────────────────────────────────────

  let text = '';
  function view(host, app) {
    const me = app.me(), own = mine(me), style = S.styleOf(me), chars = me.sets.flatMap(k => GL.SETS[k]), colour = () => D.inkOf(me.ink), have = chars.filter(ch => S.peek(me, ch).best).length;
    host.style.setProperty('--ink', D.inkOf(me.ink)[0]);
    const section = (title, sub, ...kids) => h('section', { class: 'bk-card' }, h('h2', { text: title }), sub ? h('p', { class: 'bk-dim', text: sub }) : null, ...kids);

    // The alphabet.
    const tiles = h('div', { class: 'bk-alpha' }, chars.map(ch => {
      const s = S.peek(me, ch), runs = s.best ? own(ch) : null;
      const b = h('button', { type: 'button', class: 'bk-alpha-tile' + (runs ? ' is-own' : ''), 'aria-label': `${SAY.cap(SAY.theOne(ch))}, ${runs ? 'din egen' : 'inte vald än'}`, html: runs ? D.inkSvg(s.best.ink, { wide: 150 }) : D.letterSvg(GL.glyph(ch, style), { wide: 150 }) });
      b.addEventListener('click', () => look(me, ch, kept(s), app.lesson));
      return b;
    }));

    // A text in it.
    const canvas = h('canvas', { class: 'bk-letterpaper', role: 'img', 'aria-label': 'Din text i din egen handstil' }), mini = new Mini(canvas), note = h('p', { class: 'bk-dim bk-small' });
    const field = h('textarea', { id: 'bk-mytext', rows: 2, maxlength: 160, placeholder: 'Skriv något här', 'aria-label': 'Text att skriva med din handstil', spellcheck: 'false', autocapitalize: 'sentences' });
    field.value = text;
    const words = () => field.value.trim() || 'hej';
    const paint = () => {
      const w = canvas.clientWidth;
      if (!w) return;
      const l = lay(words(), me, w, 0.42);
      canvas.style.height = l.height + 'px';
      mini.still(ctx => paintText(ctx, l, w, colour()));
      note.textContent = l.lent.length ? `De bleka bokstäverna (${l.lent.join(' ')}) är lånade av förebilden tills du har gjort egna.` : '';
    };
    field.addEventListener('input', () => { text = field.value; paint(); });
    const play = () => {
      const w = canvas.clientWidth, l = lay(words(), me, w, 0.42), back = D.replay(l.strokes.map(s => s.run.map(q => ({ ...q, x: q.x + (s.f.left / s.f.unit), y: q.y + s.f.base / s.f.unit }))), { least: 1, most: Math.max(3, l.strokes.length * 0.3) });
      mini.play((ctx, t) => {
        const a = back.at(t);
        paintText(ctx, l, w, colour(), { upto: a.done ? undefined : { stroke: a.stroke, upto: a.upto } });
        if (!a.done && a.q) D.pen(ctx, { ...a.q, down: a.down }, { base: 0, left: 0, unit: l.unit }, { size: 0.5, left: me.left });
        return t < back.length + 0.1;
      });
    };
    async function picture() {
      const w = 1400, l = lay(words(), me, w, 0.9), c = document.createElement('canvas'), dark = D.palette();
      c.width = w; c.height = l.height;
      const ctx = c.getContext('2d');
      ctx.fillStyle = dark.paper; ctx.fillRect(0, 0, w, l.height);
      paintText(ctx, l, w, colour());
      const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
      if (blob && await keepFile(blob, 'min-handstil.png')) toast('Bilden är sparad.');
    }

    const parts = [
      section('Min handstil', have ? `${have} av ${chars.length} bokstäver är dina egna. Tryck på en bokstav för att se hur du skrev den.` : 'När du har övat på en bokstav väljer du din finaste, och den hamnar här.', tiles),
      section('Skriv med din handstil', '', field, canvas, note, h('div', { class: 'bk-row' }, button({ icon: 'play', label: 'Spela upp', act: play }), button({ icon: 'image', label: 'Spara som bild', act: picture }), button({ icon: 'print', label: 'Skriv ut', act: () => PAPER.print(PAPER.own(words(), own, { size: 'mellan', style }), 'own') }))),
    ];

    // Before and now.
    const both = chars.filter(ch => S.peek(me, ch).before);
    if (both.length) {
      const moved = both.filter(ch => { const s = S.peek(me, ch); return s.before.way !== 'right' && s.before.way !== 'almost' && s.level >= S.SITS; });
      parts.push(section('Förut och nu', moved.length ? `${moved.length} ${moved.length === 1 ? 'bokstav har' : 'bokstäver har'} bytt väg sedan den första Kollen.` : 'Till vänster från den första Kollen, till höger den senaste.', h('div', { class: 'bk-pairs' }, both.map(ch => {
        const s = S.peek(me, ch), now = s.after && (!s.best || s.after.day > s.best.day) ? s.after : s.best, good = q => q.way === undefined || q.way === 'right' || q.way === 'almost';
        const b = h('button', { type: 'button', class: 'bk-pair', 'aria-label': `${SAY.cap(SAY.theOne(ch))}, förut och nu`, html: `<span class="${good(s.before) ? 'is-good' : 'is-other'}">${D.inkSvg(s.before.ink, { wide: 120 })}</span>${now ? `<span class="${good(now) ? 'is-good' : 'is-other'}">${D.inkSvg(now.ink, { wide: 120 })}</span>` : '<span class="is-none"></span>'}` });
        b.addEventListener('click', () => look(me, ch, kept(s), app.lesson));
        return b;
      })), h('div', { class: 'bk-row' }, button({ icon: 'look', label: 'Gör om Kollen', act: () => app.check() }))));
    }

    // The minute.
    if (me.runs && me.runs.length) parts.push(section('Blixten', `Bästa: ${Math.max(...me.runs.map(r => r[1]))} bokstäver på en minut.`, chart(me.runs)));

    // Inks.
    parts.push(section('Bläck', 'Nya bläck får du av dagar med pennan och av bokstäver som sitter.', inks(me, id => { app.note(w => { w.ink = id; }); app.refresh(); })));

    host.replaceChildren(...parts);
    requestAnimationFrame(paint);
    view.repaint = paint;
  }

  /** The inks: those that are won to choose between, the rest with what it takes. */
  function inks(me, chose) {
    return h('div', { class: 'bk-inks', role: 'radiogroup', 'aria-label': 'Bläck' }, S.inks(me).map(i => {
      const c = D.palette().dark ? i.dark : i.day, look2 = c.length > 1 ? `linear-gradient(100deg, ${c.join(', ')})` : c[0];
      const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(me.ink === i.id), class: 'bk-ink', disabled: !i.open }, h('span', { class: 'bk-ink-drop', style: `background:${look2}` }), h('span', { class: 'bk-ink-text' }, h('b', { text: i.name }), i.open ? null : h('small', { text: i.need })));
      b.addEventListener('click', () => chose(i.id));
      return b;
    }));
  }

  /** The minute's results, one pillar for each time, the latest twenty. */
  function chart(runs) {
    const list = runs.slice(-20), most = Math.max(...list.map(r => r[1]), 1);
    return h('div', { class: 'bk-chart', role: 'img', 'aria-label': `De senaste gångerna: ${list.map(r => r[1]).join(', ')}` }, list.map(([, n]) => h('span', { class: n === most ? 'is-best' : null }, h('b', { text: String(n) }), h('i', { style: `height:${Math.max(4, Math.round(n / most * 84))}px` }))));
  }

  root.BK_MINE = { look, kept, view, inks, chart, lay, Mini, mine, stillInk, showInk, showWay, tick };
})(window);

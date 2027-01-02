/* ==========================================================================
   BOKSTÄVER: LEARNING A LETTER

     learn    how it is written: the pen shows it, and then it is followed
              three times with less and less help. The ink takes only where
              the pen should be next.
     row      six of them by oneself: over a faint one, from the dot, and at
              last from memory with the model covered. Then the finest is
              picked out by the one who wrote them.
     mix      letters that were learned before, in no order, so that every one
              of them has to be brought to mind
     check    the whole alphabet the way somebody writes it, before anything
              is taught and again when a while has passed

   The order is the one that has been found to work: arrows to look at, then
   writing from memory, then looking critically at one's own.
   ========================================================================== */
(function (root) {
  'use strict';

  const GL = root.BK_GLYPHS, SAY = root.BK_SAY, P = root.BK_PATH, D = root.BK_DRAW, S = root.BK_STORE, J = root.BK_JUDGE;
  const { boxes, model, FRAME } = root.BK_BOXES, { h } = root.BK_DOM;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /** The words for the movements of a letter, stroke by stroke. */
  const beats = g => g.strokes.flatMap((q, k) => q.parts.map((p, i) => ({ say: p.say, stroke: k, part: i, lift: k > 0 && i === 0 })));

  // ── Look, and follow ─────────────────────────────────────────────────────

  const ROUNDS = [
    { width: 36, guide: true, numbers: true, head: 'Följ spåret', text: 'Börja vid den gröna pricken och följ pilarna.' },
    { width: 22, guide: false, numbers: true, head: 'Bra! En gång till', text: 'Nu är spåret smalare och pilarna är borta.' },
    { width: 9, guide: false, numbers: false, head: 'Och en gång till', text: 'Bara en tunn linje nu. Säg gärna orden tyst för dig själv.' },
  ];
  const WRONG = {
    start: ['Börja vid den gröna pricken', 'Där börjar strecket varje gång.'],
    turn: ['Åt andra hållet', 'Se vart pilen pekar och börja om vid pricken.'],
    off: ['Utanför spåret', 'Sakta ner lite, och börja om vid pricken.'],
    lift: ['Lyft inte pennan', 'Fortsätt vid pricken, där du släppte.'],
  };

  /*
    The letter as large as the paper lets it be, in the middle. Resolves to how
    many times something went wrong.
  */
  function learn(s, ch, opt = {}) {
    const g = s.glyph(ch), said = beats(g), film = P.film(g, 185), slowly = P.film(g, 85), top = Math.max(GL.CAP + 6, 14 - g.box.y0);
    let round = -1, f = null, way = null, hint = null, faults = 0, all = 0, watching = true, done = null, arrow = false, slow = false, asked = 0, soon = 0;
    const end = new Promise(ok => { done = ok; });

    const pad = s.paper({
      label: `Stor yta där du följer hur ${SAY.called(ch)} skrivs`,
      layout(w, hh) {
        const unit = clamp(Math.min((w - 60) / Math.max(g.box.w + 50, 150), (hh - 36) / (top + GL.DEEP + 14)), 0.5, 2.1), y = (hh - (top + GL.DEEP + 14) * unit) * 0.4;
        f = { base: y + top * unit, unit, left: w / 2 - (g.body.x0 + g.body.x1) / 2 * unit };
        return [{ x: 0, y: 0, w, h: hh, f }];
      },
      paint(ctx, p) {
        const r = ROUNDS[Math.max(round, 0)], c = D.palette(), half = Math.max(g.box.w * 0.5 + 60, 150) * f.unit, x0 = Math.max(16, p.w / 2 - half * 1.5), x1 = Math.min(p.w - 16, p.w / 2 + half * 1.5);
        D.lines(ctx, f, x0, x1);
        const at = way ? way.state : null;
        D.track(ctx, P.lanes(g), f, { width: r.width, done: at && round < 2 ? at : null });
        if (r.guide || arrow) D.guide(ctx, g, f, { strokes: way && !watching ? [at.stroke] : undefined });
        if (watching) D.starts(ctx, g, f, { size: 9 });
        else if (!at.done) {
          const q = way.next(), here = at.i > 0 && q;
          // Every start that is still to come, the present one in green.
          if (r.numbers) g.strokes.forEach((_, k) => { if (k > at.stroke) D.starts(ctx, g, f, { size: 9, only: k, now: at.stroke }); });
          if (at.on) return;
          if (here) { ctx.save(); ctx.fillStyle = c.start; ctx.beginPath(); ctx.arc(f.left + q.x * f.unit, f.base + q.y * f.unit, Math.max(5, 7 * f.unit), 0, Math.PI * 2); ctx.fill(); ctx.restore(); } else D.starts(ctx, g, f, { size: 11, only: at.stroke, now: at.stroke, numbers: r.numbers });
        }
      },
      over(ctx, p) { if (hint) hint(ctx, p); },
      down(cell, q) {
        if (watching) follow(Math.max(round, 0));
        if (!way || way.state.done) return false;
        const was = way.state.stroke, r = way.down(q);
        if (hint) { hint = null; pad.draw(); }
        if (!r.ok) { if (r.why === 'start') wrong('start'); return false; }
        s.word(said.findIndex(b => b.stroke === was));
        // Begun again from its beginning: what stood there of the stroke goes.
        if (way.state.i === 0) cell.strokes = cell.strokes.filter(k => k.k !== was);
        pad.repaint();
        return true;
      },
      move(cell, q, dead) {
        if (dead || !way) return false;
        const r = way.move(q);
        if (!r.ok) { if (r.why) wrong(r.why); return false; }
        const at = way.state, part = way.lanes[at.stroke].part[at.i];
        s.word(said.findIndex(b => b.stroke === at.stroke && b.part === part));
        pad.repaint();
        return true;
      },
      up(cell, run, ok) {
        if (!way) return;
        run.k = way.state.stroke;
        // Off the track, or taken by the system: the dot says where to begin again.
        if (!ok) { way.state.on = false; pad.repaint(); return; }
        const r = way.up();
        if (r.letter) finished(); else if (r.lifted && way.state.i > 3) wrong('lift'); else if (r.lifted) cell.strokes = cell.strokes.filter(k => k !== run);
        pad.repaint();
      },
    });
    s.words(said);

    function wrong(why) {
      if (why !== 'start') { faults++; all++; }
      const [head, text] = WRONG[why];
      s.say(head, text, 'other');
      if (why === 'turn') arrow = true;
      beckon();
      pad.repaint();
      if (faults >= 4 && asked < 2) { asked++; faults = 0; soon = s.after(500, () => watch(true)); }
    }
    /** The dot breathes until the pen comes. */
    function beckon() {
      const t0 = performance.now();
      hint = ctx => { const at = way && way.state; if (!at || at.done || at.on || at.i > 0) return; D.starts(ctx, g, f, { size: 11, only: at.stroke, now: at.stroke, grow: ((performance.now() - t0) / 1100) % 1, numbers: ROUNDS[Math.max(round, 0)].numbers }); };
      const own = hint;
      (function again() { if (hint !== own || s.over || s.pad !== pad) return; pad.draw(); if (performance.now() - t0 < 12000) requestAnimationFrame(again); else { hint = null; pad.draw(); } })();
    }

    /** The pen shows it. */
    async function watch(slower) {
      const m = slower ? slowly : film, before = round;
      s.cancel(soon);
      watching = true; way = null; hint = null; pad.cells[0].strokes = []; pad.paint(); pad.draw();
      s.say(`Så skrivs ${SAY.theOne(ch)}`, g.tip || '');
      s.word(-1);
      buttons();
      const ok = await pad.play((ctx, t) => {
        const a = m.at(t - 0.5), ink = pad.colours;
        m.lanes.forEach((l, i) => { if (i < a.stroke || a.done) D.ink(ctx, l.pts, f, ink); else if (i === a.stroke && t > 0.5) D.ink(ctx, l.pts, f, ink, { upto: Math.round(a.i) + 1 }); });
        if (t < 0.5) D.starts(ctx, g, f, { size: 10, only: 0, now: 0, grow: (t / 0.5) % 1 });
        s.word(a.done ? -1 : said.findIndex(b => b.stroke === a.stroke && b.part === a.part));
        if (!a.done) D.pen(ctx, a, f, { size: clamp(f.unit * 0.85, 0.7, 1.7), left: s.left });
        return t < m.length + 1.5;
      });
      if (ok && watching) follow(Math.max(before, 0));
    }

    /** The pen is the writer's own. */
    function follow(r) {
      s.cancel(soon);
      round = r; watching = false; faults = 0; arrow = false; s.word(-1);
      way = P.follow(g, { wide: root.BK_PAD.hand.pen ? 26 : 32, near: root.BK_PAD.hand.pen ? 32 : 38 });
      pad.cells[0].strokes = [];
      s.say(ROUNDS[r].head, ROUNDS[r].text);
      if (opt.steps) opt.steps((r + 1) / (ROUNDS.length + 1));
      buttons(); pad.paint(); pad.draw(); beckon();
    }

    function finished() {
      const hard = way.faults();
      s.cancel(soon);
      s.word(said.length);
      hint = null;
      const t0 = performance.now(), ends = round === ROUNDS.length - 1;
      s.say(['Bra!', 'Precis så!', 'Handen kan vägen!'][round], '', 'good');
      s.buttons([]);
      // It lights up for a moment.
      hint = ctx => { const a = Math.max(0, 1 - (performance.now() - t0) / 700); ctx.save(); ctx.globalAlpha = a * 0.55; P.lanes(g).forEach(l => D.ink(ctx, l.pts, f, D.palette().good, { width: 26 })); ctx.restore(); };
      (function glow() { if (s.over || s.pad !== pad) return; pad.draw(); if (performance.now() - t0 < 720) requestAnimationFrame(glow); else { hint = null; pad.draw(); } })();
      s.after(ends ? 900 : 780, () => {
        if (ends) return done(all);
        // A round that went badly is made once more before the help goes.
        if (hard > 3 && !follow.again) { follow.again = true; follow(round); s.say('En gång till på samma spår', ROUNDS[round].text); } else follow(round + 1);
      });
    }

    function buttons() {
      s.buttons([
        { icon: watching ? 'again' : 'play', label: watching ? 'Igen' : 'Visa', act: () => watch(slow), title: 'Visa hur bokstaven skrivs' },
        { icon: 'slow', label: 'Långsamt', pressed: slow, act: (e, b) => { slow = !slow; b.setAttribute('aria-pressed', String(slow)); watch(slow); } },
        watching ? { label: 'Nu jag', icon: 'go', after: true, go: true, act: () => { pad.stop(); follow(Math.max(round, 0)); } } : { label: 'Skriv själv', icon: 'go', after: true, act: () => { s.cancel(soon); done(all); } },
      ]);
    }
    watch(false);
    return s.until(end);
  }

  // ── By oneself ───────────────────────────────────────────────────────────

  /*
    Six, with less and less help, and the finest picked out. Gives { right,
    all, items }: how many of those that were written without a model went the
    right way at the first try. That is put down in the store as soon as they
    are written, and the finest as soon as it is pointed at.
  */
  async function row(s, ch, opt = {}) {
    const g = s.glyph(ch);
    s.words(beats(g));
    s.say(`Skriv ${ch} själv`, 'Först ovanpå, sedan från pricken och till sist ur minnet.');
    let run = null;
    s.buttons([{ icon: 'erase', label: 'Sudda', key: 'undo', act: () => run.undo() }]);
    run = boxes(s, [2, 2, 1, 1, 0, 0].map(help => ({ ch, help })), {
      how: 'teach', panel: true, model: true, memory: true, per: 6, label: `Sex rutor att skriva ${ch} i`,
      done: (q, k) => { if (opt.steps) opt.steps((k + 1) / 7); },
    });
    // The two over the faint letter are for warming up.
    const items = await s.until(run.result), own = items.slice(2), right = own.filter(q => q.first).length, all = own.length;
    s.note(me => S.mark(me, ch, right, all, S.dayOf()));
    // The boxes stay: now they are looked at.
    const fit = items.filter(q => q.right && q.n), keep = q => s.note(me => S.keepBest(me, ch, q.ink, q.n.stars, S.dayOf()));
    if (fit.length > 1) await choose(s, run, fit, ch, keep); else if (fit.length) keep(fit[0]);
    return { right, all, items };
  }

  /** Which one came out best? The writer says it first, and the page only then. */
  async function choose(s, run, fit, ch, keep) {
    const pad = run.pad;
    s.say('Vilken blev finast?', 'Peka på den du är mest nöjd med.');
    s.buttons([]);
    const best = fit.slice().sort((a, b) => a.n.worst - b.n.worst)[0];
    let take = null;
    const said = new Promise(ok => { take = ok; });
    pad.opt.over = over(run, pad); pad.opt.down = cell => { const q = run.sheet[cell.index]; if (fit.includes(q)) take(q); return false; };
    // For whoever cannot point: the buttons know them by number.
    s.tools(fit.map(q => ({ label: String(q.i + 1), aria: `Nummer ${q.i + 1}`, cls: 'bk-unseen', act: () => take(q) })));
    pad.draw();
    const q = await s.until(said);
    keep(q);
    s.tools([]);
    q.star = true; pad.draw();
    const tip = SAY.tip(q.n, ch), first = tip ? tip.charAt(0).toLowerCase() + tip.slice(1) : '';
    let text;
    if (q.n.stars === 3) text = 'Rätt höjd, på linjen och fin form. Den sparas i Min handstil.';
    else if (best !== q && best.n.stars > q.n.stars) text = `Den sparas i Min handstil. Titta på nummer ${best.i + 1} också: den står bäst på linjerna.`;
    else text = `Den sparas i Min handstil. Till nästa gång: ${first}`;
    s.say(q === best ? 'Den tycker sidan också är finast!' : 'Bra val!', text, 'good');
    await s.choose([{ label: 'Vidare', icon: 'go', after: true, go: true, value: true }]);
  }
  /** While they are looked at the boxes keep their marks, and the chosen one has a star. */
  function over(run, pad) {
    const { tick } = root.BK_BOXES;
    return ctx => pad.cells.forEach((cell, k) => { const q = run.sheet[k], c = D.palette(), r = clamp(cell.unit * 17, 7, 13); if (!q || q.right === null) return; const x = cell.x + cell.w - r - 5, y = cell.y + r + 5; if (q.star) { ctx.save(); ctx.strokeStyle = c.start; ctx.lineWidth = 3; root.BK_BOXES.rounded(ctx, cell.x + 1.5, cell.y + 1.5, cell.w - 3, cell.h - 3, 10); ctx.stroke(); ctx.restore(); tick(ctx, x, y, r * 1.15, c.start, 'star'); } else tick(ctx, x, y, r, q.right ? c.good : c.other, q.right ? 'right' : 'other'); });
  }

  // ── From memory, in no order ─────────────────────────────────────────────

  /** Each letter so many times, never the same twice running if it can be helped. */
  function shuffle(chars, times, rnd = Math.random) {
    const left = new Map(chars.map(ch => [ch, times])), out = [];
    while (out.length < chars.length * times) {
      const most = Math.max(...left.values());
      let pool = [...left.keys()].filter(ch => left.get(ch) > 0 && ch !== out[out.length - 1]);
      if (!pool.length) pool = [...left.keys()].filter(ch => left.get(ch) > 0);
      // Those with most left come first, or the last ones would all be the same.
      const full = pool.filter(ch => left.get(ch) === most), from = full.length ? full : pool, ch = from[Math.floor(rnd() * from.length)];
      out.push(ch); left.set(ch, left.get(ch) - 1);
    }
    return out;
  }

  /** Gives { ch: { right, all } }, and puts each letter down in the store when it has been written for the last time: whoever leaves in the middle has done those that are done. */
  async function mix(s, chars, opt = {}) {
    const times = opt.times || (chars.length > 3 ? 2 : 3), list = shuffle(chars, times), out = {};
    s.words([]);
    s.say('Minns handen vägen?', 'Skriv bokstaven som står över rutan.');
    let run = null;
    s.buttons([{ icon: 'erase', label: 'Sudda', key: 'undo', act: () => run.undo() }]);
    run = boxes(s, list.map(ch => ({ ch, help: 0, label: true })), {
      how: 'teach', panel: true, panelText: 'Här visas vägen\nom det behövs', per: 6, label: 'Rutor med en bokstav att skriva i var och en',
      done: (q, k) => {
        const o = out[q.ch] || (out[q.ch] = { right: 0, all: 0 });
        o.all++; if (q.first) o.right++;
        if (o.all === times) s.note(me => S.mark(me, q.ch, o.right, o.all, S.dayOf()));
        if (opt.steps) opt.steps((k + 1) / list.length);
      },
    });
    await s.until(run.result);
    return out;
  }

  // ── The first look ───────────────────────────────────────────────────────

  /** The letters of a set written the usual way. found({ ch: { ink, way, kind } }, last) gets those that were written on a sheet, as it is turned. */
  async function check(s, chars, found) {
    s.words([]);
    s.say('Skriv som du brukar', 'Det är inget prov. Skriv i din vanliga fart.');
    let run = null;
    const narrow = window.innerWidth < 600, per = narrow ? 8 : 10, sheets = Math.ceil(chars.length / per);
    const show = full => {
      const at = run ? run.from / per : 0, last = at >= sheets - 1;
      s.buttons([{ icon: 'undo', label: 'Ångra', key: 'undo', act: () => run.undo() }, { label: last ? 'Klar' : 'Nästa', icon: last ? 'check' : 'go', after: true, go: full, act: () => run.turn() }]);
    };
    run = boxes(s, chars.map(ch => ({ ch, label: true })), {
      how: 'quiet', per, room: per, most: 0.62, label: 'Rutor med en bokstav att skriva i var och en', wrote: full => show(full), sheet: from => { s.step(Math.floor(from / per)); s.after(0, () => show(false)); },
      collected: sheet => found(Object.fromEntries(sheet.filter(q => q.v && q.ink && q.ink.length).map(q => [q.ch, { ink: q.ink, way: q.way, kind: q.kind }])), run.from + per >= chars.length),
    });
    await s.until(run.result);
  }

  root.BK_LESSON = { learn, row, mix, check, shuffle, beats };
})(window);

/* ==========================================================================
   BOKSTÄVER: LETTERS IN BOXES

   A sheet of boxes to write letters in, one in each. Everything where
   letters are written one by one is made of it: practising a letter, the
   day's repetition, the first look at how somebody writes, a minute against
   the clock, the answer to a riddle.

     boxes(s, list, opt)   resolves to what was written, box by box

   list   [{ ch, help, label }]: the letter; how much help there is, 2 for a
          faint letter to write over with a dot where each stroke begins, 1
          for a dot where the letter begins, 0 for nothing; and what stands
          above the box, if anything
   opt    how      'teach'  every letter is looked at when it is done; one that
                            went another way is shown again, both ways, and
                            written once more
                   'quiet'  nothing is said while it goes on
                   'fast'   right or not, and straight on to the next
                   'guess'  a letter that is not the one that was asked for is
                            taken away again
          panel    room for the letter as it is written, beside the boxes
          per      how many boxes there are on a sheet at the most
          …        and what is to be called on the way, see below

   When is a letter finished? When the pen has been lifted and what stands
   there is the whole letter: then almost at once. If something is missing
   it waits longer, longest for a dot over an i. Beginning in the next box
   always means that the one before is done.
   ========================================================================== */
(function (root) {
  'use strict';

  const GL = root.BK_GLYPHS, J = root.BK_JUDGE, SAY = root.BK_SAY, P = root.BK_PATH, D = root.BK_DRAW;
  const FRAME = { base: 0, unit: 1, left: 0 }, HEAD = GL.CAP + 12, ROW = HEAD + GL.DEEP + 12;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // ── Where everything stands ──────────────────────────────────────────────

  /*
    n boxes and perhaps a panel on a sheet of w by h. The boxes are as large
    as is good to write in, no larger, and stand at the top: under them there
    is paper for the hand to rest on. The panel stands on the side the hand
    does not cover.
  */
  function grid(w, h, n, o = {}) {
    const edge = w < 500 ? 8 : 18, gap = w < 500 ? 7 : 14, label = o.label ? clamp(h * 0.075, 24, 40) : 0;
    let x = edge, y = edge, W = w - 2 * edge, H = h - 2 * edge - (w < 500 ? 0 : 10), panel = null;
    if (o.panel) {
      if (w > h * 1.08) { const pw = clamp(w * 0.31, 130, 380); panel = { x: o.left ? w - edge - pw : edge, y: edge, w: pw, h: Math.min(H, pw * 1.25) }; W -= pw + gap; if (!o.left) x += pw + gap; }
      else { const ph = clamp(h * 0.31, 110, 330); panel = { x: edge, y: edge, w: W, h: ph }; y += ph + gap; H -= ph + gap; }
    }
    const wide = (o.wide || 90) + 58;
    let best = null;
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols), cw = (W - gap * (cols - 1)) / cols, ch = (H - gap * (rows - 1)) / rows;
      const unit = Math.min(cw / wide, (ch - label) / ROW, o.most || 0.78), worth = unit * (1 - rows * 0.012);
      if (unit > 0 && (!best || worth > best.worth + 1e-6)) best = { cols, rows, cw, unit, worth };
    }
    const { cols, rows, unit } = best, cw = Math.min(best.cw, wide * unit * 1.5), ch = ROW * unit + label, x0 = x + (W - cols * cw - (cols - 1) * gap) / 2;
    const y0 = y + Math.max(0, Math.min(34, (H - rows * ch - (rows - 1) * gap) * 0.25));
    const cells = Array.from({ length: n }, (_, k) => {
      const c = k % cols, r = Math.floor(k / cols), top = y0 + r * (ch + gap);
      return { x: x0 + c * (cw + gap), y: top, w: cw, h: ch, label, unit, base: top + label + HEAD * unit };
    });
    return { cells, panel, unit, label };
  }
  /** Where a letter stands in a box so that it is in the middle of it. */
  const middle = (g, c) => c.x + (c.w - g.body.w * c.unit) / 2 - g.body.x0 * c.unit;

  function rounded(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  /** The frame of a letter in the panel. */
  function panelFrame(g, p) {
    const unit = Math.min((p.w - 40) / Math.max(g.box.w + 20, 120), (p.h - 24) / (Math.max(GL.CAP + 8, 10 - g.box.y0) + GL.DEEP + 12)), top = Math.max(GL.CAP + 8, 10 - g.box.y0);
    return { base: p.y + (p.h - (top + GL.DEEP + 12) * unit) / 2 + top * unit, unit, left: p.x + (p.w - g.body.w * unit) / 2 - g.body.x0 * unit };
  }
  /** The letter as it is written: lines, a wide pale letter, the way through it, and where strokes begin. */
  function model(ctx, g, f, x0, x1, opt = {}) {
    D.lines(ctx, f, x0, x1);
    D.track(ctx, P.lanes(g), f, { width: opt.width || 24 });
    if (opt.guide !== false) D.guide(ctx, g, f);
    if (opt.starts !== false) D.starts(ctx, g, f, { size: opt.size || 10 });
  }

  // ── The mark of a box ────────────────────────────────────────────────────

  function tick(ctx, x, y, r, colour, kind) {
    const c = D.palette();
    ctx.save();
    ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ctx.fillStyle = c.paper; ctx.lineWidth = Math.max(1.8, r * 0.24); ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    if (kind === 'star') {
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, k = r * (i % 2 ? 0.28 : 0.66); ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * k, y + Math.sin(a) * k); }
      ctx.closePath(); ctx.fill();
    } else if (kind === 'right') { ctx.moveTo(x - r * 0.42, y + r * 0.04); ctx.lineTo(x - r * 0.1, y + r * 0.36); ctx.lineTo(x + r * 0.46, y - r * 0.3); ctx.stroke(); } else {
      // Another way: a bend that turns back.
      ctx.moveTo(x - r * 0.4, y - r * 0.2); ctx.lineTo(x + r * 0.12, y - r * 0.2); ctx.arc(x + r * 0.12, y + r * 0.1, r * 0.3, -Math.PI / 2, Math.PI / 2); ctx.lineTo(x - r * 0.2, y + r * 0.4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - r * 0.18, y - r * 0.46); ctx.lineTo(x - r * 0.44, y - r * 0.2); ctx.lineTo(x - r * 0.18, y + r * 0.06); ctx.stroke();
    }
    ctx.restore();
  }

  // ── The boxes ────────────────────────────────────────────────────────────

  const PRAISE = ['Precis så!', 'Snyggt!', 'Där satt den!', 'Fint!', 'Den sitter!'];

  /*
    Called on the way, if they are given:
      opt.done(item, k)      a box is finished
      opt.sheet(from, items) a new sheet of boxes has been laid out
      opt.collected(items)   the sheet has been looked at, as it is turned
      opt.start()            the pen is put down for the first time
    What is given back can be told to stop() at once, by a clock that has run
    out; what is written so far is then the result.
  */
  function boxes(s, list, opt) {
    const how = opt.how || 'teach', per = opt.per || 6, me = s.me, items = list.map((q, i) => ({ ...q, help: q.help || 0, i, g: s.glyph(q.ch), state: 'wait', tries: 0, odd: 0, first: null, right: null, way: '', kind: '', v: null, n: null, ink: null }));
    let from = 0, sheet = [], pad = null, active = -1, timer = 0, busy = false, token = 0, over = false, started = false, resolve = null, praise = Math.floor(Math.random() * PRAISE.length);
    let panel = null, shown = null, flash = null;
    const result = new Promise(ok => { resolve = ok; });

    const finish = () => { if (over) return; over = true; s.cancel(timer); if (pad) pad.stop(); resolve(items); };

    // A sheet of them ---------------------------------------------------------

    function lay() {
      sheet = items.slice(from, from + per); active = -1; shown = null;
      const wide = Math.max(...sheet.map(q => q.g.body.w), 70), label = sheet.some(q => q.label);
      pad = s.paper({
        label: opt.label || 'Rutor att skriva bokstäver i',
        layout: (w, h) => {
          const g = grid(w, h, Math.max(sheet.length, opt.room || 0), { panel: opt.panel, left: s.left, label, wide, most: opt.most });
          panel = g.panel;
          return g.cells.slice(0, sheet.length).map((c, k) => { sheet[k].cell = c; c.ch = sheet[k].ch; c.f = { base: c.base, unit: c.unit, left: middle(sheet[k].g, c) }; return c; });
        },
        paint, over: marks, down, move: () => true, up,
      });
      next();
      if (opt.sheet) opt.sheet(from, sheet, pad);
    }

    function paint(ctx, p) {
      const c = D.palette();
      p.cells.forEach((cell, k) => {
        const q = sheet[k], on = k === active && !busy;
        if (!q) return;
        rounded(ctx, cell.x + 0.5, cell.y + 0.5, cell.w - 1, cell.h - 1, 10);
        ctx.fillStyle = on ? c.paper : c.soft; ctx.fill();
        ctx.lineWidth = on ? 2 : 1; ctx.strokeStyle = on ? c.way : c.mid; ctx.stroke();
        D.lines(ctx, cell.f, cell.x + 7, cell.x + cell.w - 7);
        if (q.label) small(ctx, q, cell);
        if (q.state === 'done') return;
        if (q.help > 1) D.letter(ctx, q.g, cell.f, { colour: c.track, width: 15 });
        if (q.help) D.starts(ctx, q.g, cell.f, { size: 9, only: q.help > 1 ? undefined : 0, numbers: q.help > 1 });
      });
      if (panel) {
        rounded(ctx, panel.x + 0.5, panel.y + 0.5, panel.w - 1, panel.h - 1, 12);
        ctx.fillStyle = c.soft; ctx.fill();
        const q = shown || (opt.model ? sheet[Math.max(active, 0)] : null);
        if (q && !(opt.memory && !shown && q.help === 0)) model(ctx, q.g, panelFrame(q.g, panel), panel.x + 14, panel.x + panel.w - 14);
        else if (opt.memory || opt.panelText) words(ctx, q && opt.memory ? 'Ur minnet' : opt.panelText);
      }
    }
    function words(ctx, t) {
      const c = D.palette(), size = clamp(panel.w * 0.075, 15, 22);
      ctx.save(); ctx.fillStyle = c.muted; ctx.font = `500 ${size}px ${getComputedStyle(document.documentElement).getPropertyValue('--font-sans')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const rows = t.split('\n');
      rows.forEach((r, i) => ctx.fillText(r, panel.x + panel.w / 2, panel.y + panel.h / 2 + (i - (rows.length - 1) / 2) * size * 1.35));
      ctx.restore();
    }
    /** The letter that is asked for, small, above its box. */
    function small(ctx, q, cell) {
      const u = (cell.label - 6) / (GL.CAP + GL.DEEP * 0.9 + 12), b = q.g.box;
      D.letter(ctx, q.g, { base: cell.y + 5 + (GL.CAP + 6) * u, unit: u, left: cell.x + 10 - b.x0 * u }, { colour: D.palette().text, width: 13 });
    }

    /** What lies over the ink: how it went, the one that was picked. */
    function marks(ctx, p) {
      const c = D.palette();
      p.cells.forEach((cell, k) => {
        const q = sheet[k];
        if (!q || q.state !== 'done' || how === 'quiet') return;
        const r = clamp(cell.unit * 17, 7, 13), x = cell.x + cell.w - r - 5, y = cell.y + r + 5;
        if (q.star) tick(ctx, x, y, r, c.start, 'star'); else if (q.right !== null) tick(ctx, x, y, r, q.right ? c.good : c.other, q.right ? 'right' : 'other');
      });
      if (flash) { const { cell, colour, t } = flash, a = 1 - (performance.now() - t) / 420; if (a > 0) { ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = colour; ctx.lineWidth = 4; rounded(ctx, cell.x + 1, cell.y + 1, cell.w - 2, cell.h - 2, 10); ctx.stroke(); ctx.restore(); requestAnimationFrame(() => { if (!over && pad) pad.draw(); }); } else flash = null; }
    }

    // Going on ----------------------------------------------------------------

    /** The box to write in next: the first that is not done. */
    function next() {
      const k = sheet.findIndex(q => q.state !== 'done' && !(how === 'quiet' && full(q)));
      active = k < 0 ? -1 : k;
      if (active >= 0) { shown = null; if (opt.turn) opt.turn(sheet[active], from + active); }
      pad.repaint();
    }
    const full = q => { const c = q.cell && pad.cells[sheet.indexOf(q)]; return !!(c && c.strokes.length); };

    function sheetDone() {
      if (from + per >= items.length) { s.after(how === 'fast' ? 120 : 800, finish); return; }
      s.after(how === 'fast' ? 160 : 700, () => { if (over) return; from += per; lay(); });
    }

    // The pen -----------------------------------------------------------------

    function down(cell) {
      if (over || api.shut) return false;
      const k = cell.index, q = sheet[k];
      if (busy) stopShowing();
      if (!q || q.state === 'done') return false;
      s.cancel(timer);
      if (k !== active) {
        // Beginning in another box means that the one before is done.
        if (active >= 0 && full(sheet[active]) && how !== 'quiet') { settle(active, true); if (busy || over) return false; }
        if (q.state === 'done') return false;
        active = k; pad.repaint();
      }
      if (!started) { started = true; if (opt.start) opt.start(); }
      return true;
    }

    function up(cell, run, ok) {
      if (over) return;
      // A stroke that the system took, or that fell where nothing is to be written: what stands in the box is waited for again.
      if (!ok) { if (!busy) wait(active); return; }
      const k = cell.index, q = sheet[k], ink = cell.strokes.map(r => r.pts);
      if (how === 'quiet') { if (opt.wrote) opt.wrote(items.every((_, i) => i < from || i >= from + per || full(items[i]))); if (whole(q, ink)) { const was = active; next(); if (active < 0) { active = was; pad.repaint(); } } return; }
      wait(k);
    }
    /** Takes what stands in a box as finished, when there has been time to go on with it: `least` ms, or more. */
    function wait(k, least = 0) {
      const q = sheet[k], ink = q ? pad.cells[k].strokes.map(r => r.pts) : [];
      if (how === 'quiet' || !ink.length || q.state === 'done') return;
      const v = q.v = verdict(q, ink), n = q.g.strokes.length;
      let ms;
      if (v.onlyMarks && v.faults.some(f => f.kind === 'lost' && f.mark)) ms = how === 'fast' ? 1300 : 2200;
      else if (v.way === 'none') ms = ink.length < n ? 1700 : 1100;
      else ms = how === 'fast' ? 260 : ink.length < n ? 900 : 480;
      s.cancel(timer);
      timer = s.after(Math.max(ms, least), () => settle(k));
    }

    const verdict = (q, ink) => J.judge(ink, q.ch, { frame: FRAME, left: s.left, style: s.style, rivals: GL.SETS[GL.setOf(q.ch)] });
    /** Whether all of a letter is there, whichever way it was written. */
    const whole = (q, ink) => { const v = verdict(q, ink); return v.way !== 'none' && !(v.onlyMarks && v.faults.some(f => f.mark && f.kind === 'lost')); };

    // How it went -------------------------------------------------------------

    /*
      What stands in a box is taken as finished. `left` says that the pen is on
      its way to another box, so there is nothing more to wait for.
    */
    function settle(k, left) {
      s.cancel(timer);
      const q = sheet[k], cell = pad.cells[k], ink = cell.strokes.map(r => r.pts);
      if (!q || q.state === 'done' || !ink.length) return;
      const v = verdict(q, ink), good = v.way === 'right' || v.way === 'almost', e = how === 'teach' ? SAY.explain(v) : null;
      q.v = v; q.n = v.way === 'none' ? null : J.neat(v, s.hard);
      if (how === 'fast') return done(q, k, good, v, ink);
      if (how === 'guess') {
        if (v.way !== 'none' || v.onlyMarks) return done(q, k, good, v, ink);
        fade(cell); if (opt.wrong) opt.wrong(q, v);
        return;
      }
      if (v.onlyMarks && v.faults.some(f => f.mark)) {
        // A dot that is missing can still be put there; one too many cannot be taken away.
        s.say(e.head, e.text, 'other');
        if (v.faults.some(f => f.mark && f.kind === 'extra')) return fade(cell);
        if (!left) return;
        if (q.first === null) q.first = true;
        return done(q, k, true, v, ink);
      }
      if (v.way === 'none') {
        // Something is missing: it can be filled in. Something else than the letter: again, and that costs nothing.
        s.say(e.head, e.text, 'other');
        if (!left && v.faults.every(f => f.kind !== 'shape' && (f.kind !== 'extra' || f.mark))) return;
        if (++q.odd > 2) { if (q.first === null) q.first = false; s.say('Den tar vi en annan gång', e.text, 'other'); return done(q, k, false, v, ink); }
        if (q.odd > 1) q.help = 2;
        return fade(cell);
      }
      q.tries++;
      if (q.first === null) q.first = good;
      if (good) {
        const tip = v.way === 'almost' ? e.text : q.n && q.n.stars < 3 ? SAY.tip(q.n, q.ch) : '';
        s.say(v.way === 'right' && !tip ? PRAISE[praise++ % PRAISE.length] : 'Rätt väg!', tip, 'good');
        return done(q, k, true, v, ink);
      }
      // Another way, twice after having seen it: enough of it for now.
      if (q.tries > 2) { s.say('Den tar vi en annan gång', e.text, 'other'); return done(q, k, false, v, ink); }
      show(q, k, v, ink);
    }

    function done(q, k, right, v, ink) {
      Object.assign(q, { state: 'done', right, way: v.way, v, ink, kind: v.faults[0] ? v.faults[0].kind : '' });
      if (q.first === null) q.first = right;
      const cell = pad.cells[k];
      if (how === 'fast') { flash = { cell, colour: right ? D.palette().good : D.palette().other, t: performance.now() }; }
      if (opt.done) opt.done(q, from + k);
      next(); pad.draw();
      if (sheet.every(o => o.state === 'done')) sheetDone();
    }
    const fade = cell => { cell.strokes = []; pad.draw(); pad.repaint(); };

    /*
      Another way than the one that is taught: first what was done, then how it
      goes. Putting the pen down ends it.
    */
    async function show(q, k, v, ink) {
      const mine = ++token, e = SAY.explain(v), cell = pad.cells[k], c = D.palette(), back = D.replay(ink, { least: 0.9, most: 2 });
      busy = true; shown = q; pad.paint();
      s.say(e.head, e.text, 'other');
      cell.strokes = [];
      let ok = await pad.play((ctx, t) => {
        const a = back.at(t), f = cell.f;
        ink.forEach((r, i) => { if (i <= a.stroke) D.ink(ctx, r, f, c.other, { upto: i < a.stroke ? undefined : a.upto }); });
        if (!a.done && a.q) D.pen(ctx, { ...a.q, down: a.down }, f, { size: clamp(cell.unit * 0.95, 0.4, 0.8), left: s.left });
        return t < back.length + 0.45;
      });
      if (ok && mine === token && !over) ok = await film(q.g, e.show, () => cell.f, cell.unit);
      if (mine !== token || over || !busy) return;
      stopShowing();
    }
    /** The way it goes, in the box itself and in the panel at the same time. */
    function film(g, part, at, unit) {
      const m = P.film(g, 250), c = D.palette(), wait = part === 'start' ? 0.8 : 0.35;
      // The part it was about is drawn in another colour than the rest.
      const about = part && part !== 'start' ? m.lanes[part.stroke].part.reduce((r, p, i) => (p === part.part ? [Math.min(r[0], i), i] : r), [1e9, -1]) : null;
      return pad.play((ctx, t) => {
        const a = m.at(Math.max(0, t - wait)), draw = f => {
          m.lanes.forEach((l, i) => {
            const upto = i < a.stroke || a.done ? l.pts.length : i === a.stroke && t > wait ? Math.round(a.i) + 1 : 0;
            if (!upto) return;
            D.ink(ctx, l.pts, f, c.good, { upto });
            if (about && i === part.stroke && upto > about[0] + 1) D.ink(ctx, l.pts.slice(about[0], Math.min(upto, about[1] + 1)), f, c.way, { width: 11 });
          });
          D.starts(ctx, g, f, { size: 9, only: a.stroke, now: a.stroke, grow: t < wait ? (t / wait) % 1 : 0, numbers: false });
        };
        const f = at(); draw(f);
        if (panel) draw(panelFrame(g, panel));
        if (!a.done) D.pen(ctx, a, f, { size: clamp(unit * 0.95, 0.4, 0.8), left: s.left });
        return t < wait + m.length + 0.8;
      });
    }
    /** Back to writing, with more help than before. */
    function stopShowing() {
      token++; busy = false;
      const q = sheet[active];
      if (q) q.help = Math.max(q.help, 2);
      pad.repaint(); pad.draw();
    }

    const api = {
      result, items, stop: finish, shut: false,
      get pad() { return pad; }, get sheet() { return sheet; }, get from() { return from; },
      /** Takes back the last stroke; what is done stays done. Is what is left a whole letter it was a stroke too many, and the letter is taken as finished if no more is rubbed out. */
      undo() { if (busy || over) return; s.cancel(timer); const open = pad.cells.filter((c, k) => sheet[k].state !== 'done'), last = Math.max(...open.flatMap(c => c.strokes.map(r => r.no))), c = open.find(o => o.strokes.some(r => r.no === last)); if (!c) return; c.strokes = c.strokes.filter(r => r.no !== last); active = c.index; pad.draw(); pad.repaint(); if (opt.wrote) opt.wrote(false); if (c.strokes.length && whole(sheet[active], c.strokes.map(r => r.pts))) wait(active, 1700); },
      /** The next sheet, or the end, when nobody is in a hurry. */
      turn() { if (over) return; collect(); if (opt.collected) opt.collected(sheet); if (from + per >= items.length) finish(); else { from += per; lay(); } },
      again() { pad.draw(); pad.repaint(); },
    };
    /** Looks at a whole sheet at once. */
    function collect() {
      sheet.forEach((q, k) => { const ink = pad.cells[k].strokes.map(r => r.pts); if (!ink.length) return; const v = verdict(q, ink); Object.assign(q, { state: 'done', v, ink, way: v.way, kind: v.faults[0] ? v.faults[0].kind : '', right: v.way === 'right' || v.way === 'almost', n: J.neat(v, s.hard) }); });
    }
    lay();
    return api;
  }

  root.BK_BOXES = { boxes, grid, middle, panelFrame, model, tick, rounded, FRAME };
})(window);

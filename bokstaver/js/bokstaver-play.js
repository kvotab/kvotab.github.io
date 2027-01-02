/* ==========================================================================
   BOKSTÄVER: WRITING WORDS, A MINUTE AGAINST THE CLOCK, RIDDLES

     word      a word or a sentence on lines, after a model. Every letter is
               looked at for its way, and the row as a whole for what makes
               it easy to read. One thing is said of it, not five.
     blitz     as many letters as there is time for in a minute. Only those
               that go the right way count, so there is nothing to be won by
               being careless.
     riddle    the answer letter by letter
     free      paper with lines, and nothing else

   A letter that has not been practised yet is never held against anybody.
   ========================================================================== */
(function (root) {
  'use strict';

  const GL = root.BK_GLYPHS, SAY = root.BK_SAY, P = root.BK_PATH, D = root.BK_DRAW, S = root.BK_STORE, L = root.BK_LINE, W = root.BK_WORDS;
  const { boxes, tick, FRAME } = root.BK_BOXES, { h } = root.BK_DOM;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // ── Words ────────────────────────────────────────────────────────────────

  // How large a hundredth of a small letter is, in px: a small letter of 10, 7 and 5 mm on an iPad.
  const SIZE = { stor: 0.52, mellan: 0.38, liten: 0.265 };
  const NEEDS = 1.34;            // how much wider than the model somebody may write
  // What is said of a row lies at the lower edge of the paper, where nothing is to be written: in three rows on a narrow phone, in two on a wider.
  const under = w => (w < 404 ? 92 : w < 740 ? 64 : 58);

  /*
    The rows of a text on a sheet: { edge, unit, model, step, list }. A single
    word is made smaller rather than parted; a sentence is parted between its
    words, and made as small as it takes if it does not find room: with a row
    below the edge of the paper nobody could finish it.

    `inked` is for when something stands there already: { list, far }, the rows
    it was written on, and how far along them it reaches. Then they are the
    same rows in every window: with other words on them nothing of what was
    written would belong where it stands.
  */
  function rows(text, w, hh, unit, inked) {
    const edge = w < 500 ? 10 : 26, room = w - 2 * edge;
    for (let u = unit; ; u *= 0.94) {
      const list = inked ? inked.list : D.wrap(text, room / u / NEEDS - 20), widest = Math.max(...list.map(t => D.set(t).width));
      const model = Math.min(room / widest, Math.max(u < 0.17 ? 0 : 0.17, u * (list.length > 1 ? 0.72 : 0.9)));       // no smaller than can be read, while there is room for that
      const step = model * (GL.CAP + GL.DEEP + 26) + u * (GL.CAP + GL.DEEP + 34), far = inked ? inked.far * u + edge + 10 : 0;
      if ((widest * NEEDS * u + 20 * u <= room && far <= w && list.length * step <= hh - 16) || u < 0.03) return { edge, unit: u, model, step, list };
    }
  }

  const WHY = {
    joined: ['Bokstäverna sitter ihop', 'Då går det inte att se vägen för var och en. Lyft pennan mellan bokstäverna.'],
    few: ['Alla bokstäver är inte med än', 'Skriv färdigt, och tryck på Klar.'],
    other: ['Svårt att läsa', 'Skriv en gång till, lite lugnare.'],
  };

  /** What is said of a full stop or a comma that was left out, or ''. */
  function lacking(text, { want, got }) {
    if (got >= want) return '';
    if (text.includes(',')) return `Titta efter ${text.includes('.') ? 'komma och punkt' : 'kommatecknen'}. Något av dem saknas.`;
    return text.endsWith('.') ? 'Meningen slutar med en punkt.' : 'En punkt saknas.';
  }

  /*
    One text to write. Resolves to { letters, measures, pace, page }, where
    page is the ink, row by row. `more` is what the button that goes on says.
  */
  function word(s, text, opt = {}) {
    let pad = null, turn = 0, state = 'write', found = null, timer = 0, sheet = null, finish = null, ghost = !!opt.ghost, looking = false, seen = 0;
    const end = new Promise(ok => { finish = ok; });
    s.words([]);

    /** What is written already, for rows(); null when nothing is. */
    function inked() {
      const all = pad ? [...pad.cells, ...pad.away].flatMap(c => c.strokes) : [];
      if (!all.length && !(pad && pad.active)) return null;
      return { list: sheet.list, far: all.reduce((a, r) => r.pts.reduce((v, q) => Math.max(v, q.x), a), 0) };
    }

    pad = s.paper({
      label: `Rader att skriva på. Texten är: ${text}`,
      layout(w, hh) {
        hh -= under(w);
        sheet = rows(text, w, hh, SIZE[s.me.size] || SIZE.mellan, inked());
        const { edge, unit, model, step, list } = sheet, up = GL.CAP + 14, tall = unit * (GL.CAP + GL.DEEP + 34);
        // A single row leaves room to write it again beneath, up to three times. Where there is room for fewer, the last ones are seen: among them the one that is being written.
        const each = list.length === 1 ? clamp(Math.floor((hh - 8 - model * (GL.CAP + GL.DEEP + 26)) / tall), 1, 3) : 1, first = Math.max(0, turn - each + 1);
        Object.assign(sheet, { each, first });
        const cells = [];
        let y = Math.max(8, Math.min(40, (hh - list.length * step - (each - 1) * tall) * 0.3));
        list.forEach((t, k) => {
          const base = y + model * up;
          y += model * (GL.CAP + GL.DEEP + 26);
          for (let i = first; i < first + each; i++) { cells.push({ key: `${k}/${i}`, x: edge, y, w: w - 2 * edge, h: tall, row: k, turn: i, shut: i !== turn, text: t, modelBase: base, f: { base: y + unit * up, unit, left: edge + 8 } }); y += tall; }
        });
        return cells;
      },
      paint(ctx, p) {
        const c = D.palette(), { edge, model, first } = sheet;
        for (const cell of p.cells) {
          ctx.save(); if (cell.turn > turn) ctx.globalAlpha = 0.4;
          D.lines(ctx, cell.f, cell.x, cell.x + cell.w);
          ctx.restore();
          if (cell.turn === first) D.text(ctx, cell.text, { base: cell.modelBase, unit: model, left: edge + 8 }, { colour: c.text, width: 10, style: s.style });
        }
      },
      over(ctx, p) { if (state === 'show' && found && !looking) marks(ctx, p); },
      down(cell, q) {
        if (state === 'show') { pointed(q, cell); return false; }
        s.cancel(timer);
        return true;
      },
      // A stroke that the system took is waited after as well: what stood there before it may be all of the text.
      up() { if (state !== 'write') return; s.cancel(timer); if (own().some(c => c.strokes.length)) timer = s.after(1800, () => look(false)); },
    });

    const own = () => pad.cells.filter(c => c.turn === turn);
    /** Something has been taken away: with nothing left the rows are laid out for the window there is now. */
    const less = () => { if (inked()) pad.draw(); else pad.fit(true); };

    const ask = () => s.say(opt.head || (sheet.list.length > 1 || text.includes(' ') ? 'Skriv av raderna' : 'Skriv av ordet'), ghost ? 'Bläcket är osynligt tills du är klar. Lita på handen!' : opt.text || 'Skriv i din egen takt. Tryck på Klar när du är färdig.');
    function begin() {
      state = 'write'; found = null; pad.hidden = ghost;
      s.strip();
      ask();
      s.tools([{ icon: 'ghost', aria: 'Osynligt bläck', title: 'Osynligt bläck', pressed: ghost, act: () => { ghost = !ghost; begin(); pad.draw(); } }]);
      s.buttons([{ icon: 'undo', label: 'Ångra', key: 'undo', act: () => { s.cancel(timer); pad.undo(own()); less(); } }, { icon: 'erase', label: 'Sudda', act: () => { s.cancel(timer); own().forEach(c => { c.strokes = []; }); less(); ask(); } }, { icon: 'check', label: 'Klar', go: true, act: () => look(true) }]);
      pad.repaint();
    }

    /*
      Reads what stands there. By itself it says nothing unless the whole text
      is there, and every letter whole: somebody who has written all of a word
      may be on the way back to it with the bar of a t.
    */
    function look(asked) {
      s.cancel(timer);
      if (state !== 'write') return;
      const got = own().map(c => ({ cell: c, r: L.read(c.strokes.map(r => r.pts), c.text, { frame: FRAME, style: s.style, left: s.left, hard: s.hard }) })), bad = got.find(g => !g.r.ok);
      if (!asked && (bad || got.some(g => L.unfinished(g.r)))) return;
      if (bad) {
        const [head, why] = WHY[bad.cell.strokes.length ? bad.r.why : 'few'];
        s.say(head, why, 'other');
        if (bad.cell.strokes.length && bad.r.why === 'other') { bad.cell.strokes = []; less(); }
        return;
      }
      found = got.flatMap(g => g.r.letters.map(l => ({ ...l, cell: g.cell, known: S.peek(s.me, l.char).level > 0, good: l.v.way === 'right' || l.v.way === 'almost' })));
      const m = sum(got.map(g => g.r.measures)), ink = got.flatMap(g => g.cell.strokes.map(r => r.pts)), pace = L.pace(ink, found.length);
      state = 'show'; pad.hidden = false;
      const result = { letters: found, measures: m, pace, page: got.map(g => g.cell.strokes.map(r => r.pts)), lack: lacking(text, got.reduce((a, g) => ({ want: a.want + g.r.stops.want, got: a.got + g.r.stops.got }), { want: 0, got: 0 })) };
      s.note(me => {
        const day = S.dayOf();
        me.words += found.length;
        for (const l of found) if (!l.good && l.v.way === 'other' && S.peek(me, l.char).level > 1) S.slip(me, l.char, day);
        S.practised(me, day);
      });
      tell(result);
      pad.draw();
    }
    /** Several rows are as good as their mean. */
    function sum(list) {
      if (list.length === 1) return list[0];
      const out = {};
      for (const k of Object.keys(list[0])) { const own = list.map(m => m[k]).filter(q => q.value !== null); out[k] = own.length ? { value: own.reduce((a, q) => a + q.value, 0) / own.length, by: own.reduce((a, q) => a + q.by, 0) / own.length } : { value: null, by: 0 }; }
      return out;
    }

    function tell(r) {
      const taught = found.filter(l => l.known), wrong = taught.filter(l => !l.good), n = found.filter(l => l.good).length;
      const tip = L.advice(r.measures);
      let text;
      if (wrong.length) { const e = SAY.explain(wrong[0].v); text = `${SAY.cap(SAY.theOne(wrong[0].char))}: ${e.text}`; } else text = r.lack || tip || (n < found.length ? 'Tryck på en bokstav om du vill se vägen.' : 'Jämnt och fint.');
      s.say(n === found.length ? (r.measures.line.value > 0.75 && !tip && !r.lack ? 'Snyggt! Alla gick rätt väg' : 'Alla gick rätt väg!') : `${n} av ${found.length} gick rätt väg`, text, wrong.length ? 'other' : 'good');
      s.strip(...meters(r));
      s.tools([]);
      s.buttons([{ icon: 'again', label: 'En gång till', act: again }, { icon: 'go', after: true, label: opt.more || 'Nästa', go: true, act: () => finish(r) }]);
    }
    function again() {
      pad.stop();
      if (turn + 1 < sheet.each) turn++; else { turn = 0; pad.clear(); }
      begin(); pad.fit(true);
    }

    /** A dot under every letter: green for the right way, orange for another, pale for one that is not practised yet. */
    function marks(ctx) {
      const c = D.palette();
      for (const l of found) {
        const f = l.cell.f, x = f.left + (l.full.x0 + l.full.x1) / 2 * f.unit, y = f.base + (GL.DEEP + 15) * f.unit, r = clamp(f.unit * 13, 4, 7);
        if (l.good) { ctx.fillStyle = c.good; ctx.beginPath(); ctx.arc(x, y, r * 0.7, 0, Math.PI * 2); ctx.fill(); } else tick(ctx, x, y, r * 1.35, l.known ? c.other : c.guide, 'other');
      }
    }

    /** Pointing at a letter shows how it was written, and how it goes: where it stands now, for the tablet may be turned meanwhile. */
    async function pointed(q, cell) {
      const l = found.filter(o => o.cell === cell).find(o => q.x > o.full.x0 - 12 && q.x < o.full.x1 + 12);
      if (!l) return;
      const mine = ++seen, e = SAY.explain(l.v), runs = l.strokes.map(i => l.cell.strokes[i].pts), back = D.replay(runs, { least: 0.8, most: 1.8 }), c = D.palette(), colour = l.good ? c.good : c.other;
      const tip = l.good ? SAY.tip(l.n, l.char) : '';
      s.say(l.good ? `${SAY.cap(SAY.theOne(l.char))}: rätt väg` : e.head, l.good ? tip || SAY.rhythm(l.v.glyph) : e.text, l.good ? 'good' : 'other');
      // Pale while it is shown. Another may have been pointed at just before, or the same one.
      for (const o of pad.cells) for (const r of o.strokes) delete r.alpha;
      for (const i of l.strokes) l.cell.strokes[i].alpha = 0.18;
      looking = true;
      let ok = await pad.play((ctx, t) => {
        const a = back.at(t), { f } = l.cell;
        runs.forEach((r, i) => { if (i <= a.stroke) D.ink(ctx, r, f, colour, { upto: i < a.stroke ? undefined : a.upto }); });
        if (!a.done && a.q) D.pen(ctx, { ...a.q, down: a.down }, f, { size: 0.45, left: s.left });
        return t < back.length + 0.5;
      });
      if (ok && !l.good) {
        // The way it goes, over what was written and in its size.
        const m = P.film(l.v.glyph, 250), b = l.v.glyph.body;
        ok = await pad.play((ctx, t) => {
          const a = m.at(Math.max(0, t - 0.3)), { f } = l.cell, to = { ...f, left: f.left + ((l.box.x0 + l.box.x1) / 2 - (b.x0 + b.x1) / 2) * f.unit };
          m.lanes.forEach((q2, i) => { const upto = i < a.stroke || a.done ? q2.pts.length : i === a.stroke && t > 0.3 ? Math.round(a.i) + 1 : 0; if (upto) D.ink(ctx, q2.pts, to, c.good, { upto }); });
          D.starts(ctx, l.v.glyph, to, { size: 9, only: a.stroke, numbers: false });
          if (!a.done) D.pen(ctx, a, to, { size: 0.45, left: s.left });
          return t < m.length + 1;
        });
      }
      if (mine !== seen) return;
      for (const i of l.strokes) if (l.cell.strokes[i]) delete l.cell.strokes[i].alpha;
      looking = false; pad.draw();
    }

    begin();
    return s.until(end);
  }

  /** The four things a row is judged by, as three dots each, and the pace. */
  function meters(r) {
    const m = r.measures, list = [['På linjen', m.line], ['Lika höga', m.size], ['Samma lutning', m.lean], ['Jämna mellanrum', m.space]];
    return [
      ...list.filter(q => q[1] && q[1].value !== null).map(([t, q]) => { const n = q.value > 0.74 ? 3 : q.value > 0.42 ? 2 : 1; return h('span', { class: 'bk-meter', 'data-n': n, role: 'img', 'aria-label': `${t}: ${n} av 3` }, h('span', { text: t }), h('b', {}, h('i'), h('i'), h('i'))); }),
      r.pace ? h('span', { class: 'bk-meter is-pace' }, h('span', { text: 'Fart' }), h('b', {}, String(Math.round(r.pace)), h('span', { class: 'bk-meter-more', text: ' bokstäver' }), ' i minuten')) : null,
    ].filter(Boolean);
  }

  /** Words from a theme, one after another, until the writer has had enough. */
  async function words(s, theme) {
    const was = [];
    for (;;) {
      const shaky = Object.entries(s.me.letters).filter(([, q]) => q.level > 0 && q.level < 3).map(e => e[0]);
      const t = theme === 'egna' ? own(s.me, was) : W.pick(theme, shaky, was.slice(-10), Math.random, window.innerWidth < 500 && !theme.endsWith('mening') ? 9 : 99);
      if (!t) return;
      was.push(t);
      await word(s, t);
    }
  }
  /*
    The next of the writer's own; of that, what can be written and read here:
    letters, figures, full stops and commas. One after another, and then round
    again: the one that was written longest ago.
  */
  function own(me, was) {
    const list = [...new Set(me.own.map(t => [...t].map(GL.plain).filter(c => c === ' ' || GL.has(c) || L.STOPS.includes(c)).join('').replace(/\s+/g, ' ').trim()).filter(t => [...t].some(GL.has)))];
    return list.sort((a, b) => was.lastIndexOf(a) - was.lastIndexOf(b))[0];
  }

  // ── A minute ─────────────────────────────────────────────────────────────

  const MINUTE = 60;

  /** Gives { right, all, wrong: the letters that went another way }; what could not be read is in neither. */
  async function blitz(s) {
    const narrow = window.innerWidth < 600, per = narrow ? 12 : 24;
    s.words([]); s.tools([]); s.buttons([]);
    s.say('Så många du hinner på en minut', 'Bara de som går rätt väg räknas. Klockan startar när du sätter ner pennan.');
    let right = 0, all = 0, t0 = 0;
    const wrong = [];
    const run = boxes(s, W.shower(s.me, per * 8).map(ch => ({ ch, label: true })), {
      how: 'fast', per, room: per, most: 0.5, label: 'Rutor med en bokstav att skriva i var och en',
      start: () => { t0 = performance.now(); tickTock(); },
      done: q => { all++; if (q.right) right++; else if (q.way === 'other') wrong.push(q.ch); s.say(`${right}`, all > right ? `${all - right} gick en annan väg eller blev svår att läsa` : 'Rätt väg allihop!'); },
    });
    s.steps = 1;
    function tickTock() {
      const left = MINUTE - (performance.now() - t0) / 1000;
      s.step(0, Math.max(0, left / MINUTE));
      if (left > 0 && !s.over) s.after(200, tickTock); else if (!s.over) {
        // The letter that is being written may be finished.
        run.shut = true; s.after(run.pad.active ? 900 : 250, () => run.stop());
      }
    }
    s.step(0, 1);
    await s.until(run.result);
    return { right, all, wrong };
  }

  // ── Riddles ──────────────────────────────────────────────────────────────

  async function riddle(s, r) {
    let helped = 0, run = null;
    const n = r.answer.length, ask = extra => s.say(r.ask, extra || (n === 1 ? 'Svaret har en enda bokstav.' : `Svaret har ${n} bokstäver. Skriv en i varje ruta.`));
    s.words([]); s.tools([]); ask();
    const buttons = () => s.buttons([{ label: 'Ledtråd', icon: 'eye', act: () => ask(r.hint) }, { label: 'Hjälp med en bokstav', act: () => { const q = run.sheet.find(o => o.state !== 'done'); if (q) { q.help = 2; helped++; run.again(); } } }, { icon: 'erase', label: 'Sudda', key: 'undo', act: () => run.undo() }]);
    buttons();
    run = boxes(s, [...r.answer].map(ch => ({ ch })), { how: 'guess', per: Math.max(n, 1), most: 0.62, label: n === 1 ? 'Ruta för svaret, en bokstav' : `Rutor för svaret, ${n} bokstäver`, wrong: () => ask('Inte den bokstaven, eller så blev den svår att läsa. Prova igen.') });
    const items = await s.until(run.result), other = items.filter(q => !q.right);
    s.note(me => {
      for (const q of other) if (S.peek(me, q.ch).level > 1) S.slip(me, q.ch, S.dayOf());
      S.practised(me, S.dayOf());
    });
    s.say(`Rätt! Svaret är ${r.answer}.`, other.length ? `${other.map(q => q.ch).filter((c, i, a) => a.indexOf(c) === i).join(', ')} gick en annan väg. ${SAY.explain(other[0].v).text}` : 'Och alla bokstäver gick rätt väg.', 'good');
    return { helped, other: other.map(q => q.ch) };
  }

  // ── Paper of one's own ───────────────────────────────────────────────────

  const STEP = GL.CAP + GL.DEEP + 40;   // from one row to the next, in units

  /*
    Rows to write whatever one likes on. Nothing is looked at, and nothing said
    of it. What stands there is given to keep.set() now and then, so that it is
    there the next time (keep.get()), until a new paper is taken; picture() is
    asked for one of it: { w, h, paint(ctx) }, in px. A few strokes make it a
    day with the pen, however the paper is left.
  */
  async function free(s, keep, picture) {
    const unit = SIZE[s.me.size] || SIZE.mellan;
    let timer = 0, made = 0;
    s.words([]); s.tools([]);
    s.say('Skriv vad du vill', 'Det ligger kvar här tills du tar ett nytt papper.');
    const lines = (ctx, f, w, many, edge) => { for (let k = 0; k < many; k++) D.lines(ctx, { ...f, base: f.base + k * STEP * unit }, edge, w - edge); };
    const pad = s.paper({
      label: 'Rader att skriva vad du vill på',
      layout: (w, hh) => { const edge = w < 500 ? 10 : 26, base = 8 + (GL.CAP + 10) * unit; return [{ x: 0, y: 0, w, h: hh, edge, many: Math.max(1, Math.floor((hh - base - GL.DEEP * unit - 6) / (STEP * unit)) + 1), f: { base, unit, left: edge } }]; },
      paint(ctx, p) { const c = p.cells[0]; lines(ctx, c.f, p.w, c.many, c.edge); },
      up: (c, run, ok) => { if (!ok) return; if (++made === 6) s.note(me => S.practised(me, S.dayOf())); later(); },
    });
    const cell = () => pad.cells[0], put = () => { s.cancel(timer); keep.set(cell().strokes); };
    // Numbered anew: what comes from two papers would have the same numbers twice, and Ångra goes by them.
    const lay = strokes => { strokes.forEach((r, i) => { r.no = i + 1; }); cell().strokes = strokes; pad.count = strokes.length; pad.draw(); };
    function later() { s.cancel(timer); timer = s.after(1200, put); buttons(); }
    const own = { id: s.me.id, add(was) { lay([...was, ...cell().strokes]); later(); } };
    function fresh() {
      const was = cell().strokes;
      lay([]); put(); buttons();
      // It may be undone when the paper has been left, and even when it has been taken out again. What was written meanwhile stays too.
      root.BK_DOM.toast('Ett nytt papper.', { label: 'Ångra', act: () => { const now = free.open; if (now && now.id === own.id) now.add(was); else keep.set([...was, ...keep.get()]); } });
    }
    /** All that has been written, on as many rows as it needs. */
    function whole() {
      const c = cell(), far = k => c.strokes.reduce((a, r) => r.pts.reduce((v, q) => Math.max(v, q[k]), a), 0), many = Math.max(1, Math.ceil((far('y') - GL.DEEP) / STEP) + 1), right = far('x');
      const w = Math.max(pad.w, c.f.left + right * unit + c.edge), hh = c.f.base + ((many - 1) * STEP + GL.DEEP) * unit + 16;
      return { w, h: hh, paint(ctx) { lines(ctx, c.f, w, many, c.edge); c.strokes.forEach(r => D.ink(ctx, r.pts, c.f, r.ink ? D.inkOf(r.ink) : pad.colours)); } };
    }
    let end = null;
    const over = new Promise(ok => { end = ok; });
    function buttons() {
      const some = cell().strokes.length > 0;
      if (buttons.some === some) return;
      buttons.some = some;
      s.buttons([{ icon: 'undo', label: 'Ångra', key: 'undo', disabled: !some, act: () => { pad.undo(); later(); } }, { icon: 'page', label: 'Nytt papper', disabled: !some, act: fresh }, { icon: 'image', label: 'Spara som bild', disabled: !some, act: () => picture(whole()) }, { icon: 'check', label: 'Klar', go: true, act: () => end() }]);
    }
    lay(keep.get()); buttons();
    try { free.open = own; await s.until(over); } finally { if (free.open === own) free.open = null; keep.set(pad.cells[0] ? pad.cells[0].strokes : []); }
  }

  root.BK_PLAY = { word, words, own, blitz, riddle, free, meters, lacking, rows, under, SIZE };
})(window);

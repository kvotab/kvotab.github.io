/* ==========================================================================
   BOKSTÄVER: A SURFACE TO WRITE ON

   Two canvases over each other: the lines and the models on the lower one,
   the ink on the upper. The surface is divided into cells, one for each
   letter or one for each line, and a stroke belongs to the cell it was begun
   in even if it runs out of it. What is written is kept in the letters' own
   units, so a tablet can be turned in the middle of a word.

   THE PENCIL. As soon as a pen has touched the page, fingers and palms leave
   no ink: a hand rests on the glass while it writes. Without a pen a finger
   or a mouse writes as well as it can. A palm must not press a button either,
   so a touch that comes while the pen is down, or just after, presses nothing.

   iPadOS has a function of its own for handwriting (Scribble) that holds a
   quick stroke back while it wonders whether it is meant for a text field.
   Refusing the touch events that go with the pencil is what makes it let go;
   touch-action alone does not. For the same reason there is never a text
   field on the screen while there is something to write on.
   ========================================================================== */
(function (root) {
  'use strict';

  const D = root.BK_DRAW;
  const now = () => performance.now();

  // ── The hand that holds the pen ──────────────────────────────────────────

  /*
    What is kept of it until the next time: '1' when a pen has been used here,
    or only a pen is to write; 'any' when somebody has chosen that a finger is
    to write as well, whatever is used.
  */
  const KEY = 'bokstaver.pen';
  const keep = v => { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) { /* a browser that keeps nothing */ } };
  const hand = { pen: false, down: false, last: -1e9, finger: false, always: false };
  try { const was = localStorage.getItem(KEY); hand.pen = was === '1'; hand.finger = hand.always = was === 'any'; } catch (e) { /* the same */ }
  function sawPen() { if (!hand.pen) { hand.pen = true; if (!hand.always) keep('1'); } }
  /** Somebody who has a pencil but wants to use a finger: for once, or `always`. */
  function useFinger(on, always) { hand.finger = on; hand.always = on && !!always; if (on) { hand.pen = false; keep(always ? 'any' : null); } }
  /** Only the pen is to write, whether there has been one or not. */
  function usePen() { useFinger(false); hand.pen = false; sawPen(); }

  /*
    A palm on the glass presses no button: neither one that comes down while
    the pen writes or just after, nor one that lay there before the pen came.
    A click follows when the touch that makes it is lifted, so it is then that
    it is told what it was.

    Where the pen is lifted is another matter than where it wrote: the paper
    may be taken away under it, by a minute that is over, and hears no more of
    it. So the whole page listens. A pen that has not been heard of for five
    seconds is not there either: else a browser that said nothing of its being
    lifted would leave a page that no finger can press.
  */
  const touches = new Map();      // what lies on the glass, and since when; a palm has always been there
  let meant = true;               // what was lifted last was no palm
  const resting = () => now() - hand.last < (hand.down ? 5000 : 350);
  document.addEventListener('pointerdown', e => {
    if (e.pointerType === 'pen') hand.down = false;
    if (e.pointerType !== 'touch') return;
    const palm = hand.pen && resting();
    touches.set(e.pointerId, palm ? -Infinity : now());
    if (palm) e.stopPropagation();
  }, true);
  for (const k of ['pointerup', 'pointercancel']) document.addEventListener(k, e => {
    const since = touches.get(e.pointerId);
    touches.delete(e.pointerId);
    meant = since === undefined || !hand.pen || hand.last <= since;
    if (e.pointerType === 'pen' && hand.down) { hand.down = false; hand.last = now(); }
  }, true);
  document.addEventListener('click', e => {
    // A press by keyboard or by a program has no pointer before it.
    if (e.detail === 0 || meant) return;
    meant = true;
    e.preventDefault(); e.stopPropagation();
  }, true);

  // ── The surface ──────────────────────────────────────────────────────────

  /*
    new Pad(host, {
      label             what it is, for somebody who cannot see it
      layout(w, h)      the cells for that size: [{ x, y, w, h, f }], f being
                        a frame { base, unit, left }; more may be hung on them.
                        Where there may be more of them in one window than in
                        another, `key` says which is which
      paint(ctx, pad)   draws what lies under the ink
      down(cell, q)     the pen comes down; false refuses the ink
      move(cell, q)     it moves; false ends the ink there
      up(cell, run, ok) it is lifted; ok is false if the ink was refused, or
                        the system took the touch before it was a stroke
      ignored()         a finger tried to write where a pen is used
    })
  */
  class Pad {
    constructor(host, opt) {
      this.host = host; this.opt = opt; this.cells = []; this.away = []; this.on = true; this.colours = D.inkOf('bla'); this.inkId = 'bla';
      this.active = null; this.film = null; this.frame = 0; this.w = this.h = 0; this.hidden = false;
      host.classList.add('bk-pad');
      host.textContent = '';
      this.back = document.createElement('canvas'); this.front = document.createElement('canvas');
      this.back.setAttribute('aria-hidden', 'true');
      this.front.setAttribute('role', 'img'); this.front.setAttribute('aria-label', opt.label || 'Skrivyta');
      host.append(this.back, this.front);
      this.b = this.back.getContext('2d'); this.c = this.front.getContext('2d');
      const f = this.front, quiet = { passive: false };
      f.addEventListener('pointerdown', e => this.down(e));
      f.addEventListener('pointermove', e => this.moved(e));
      f.addEventListener('pointerup', e => this.lifted(e, false));
      f.addEventListener('pointercancel', e => this.lifted(e, true));
      f.addEventListener('lostpointercapture', e => this.lifted(e, false));
      // Without these Scribble swallows quick strokes, and the page may scroll or be enlarged.
      for (const k of ['touchstart', 'touchmove', 'touchend']) f.addEventListener(k, e => { if (e.cancelable) e.preventDefault(); }, quiet);
      f.addEventListener('contextmenu', e => e.preventDefault());
      f.addEventListener('gesturestart', e => e.preventDefault());
      this.watch = new ResizeObserver(() => this.fit());
      this.watch.observe(host);
      this.fit();
    }

    /*
      As large as the room there is, sharp on every screen. A cell is the same
      one in every window, with its ink; one that there is no room for now is
      put away until there is.
    */
    fit(force) {
      const w = Math.round(this.host.clientWidth), h = Math.round(this.host.clientHeight), k = Math.min(3, window.devicePixelRatio || 1);
      if (!w || !h || (!force && w === this.w && h === this.h && k === this.k)) return;
      this.w = w; this.h = h; this.k = k;
      for (const c of [this.back, this.front]) { c.width = Math.round(w * k); c.height = Math.round(h * k); }
      const was = new Map([...this.cells, ...this.away].map(c => [c.key, c]));
      this.cells = this.opt.layout(w, h).map((c, i) => {
        const key = c.key === undefined ? i : c.key, own = was.get(key) || { strokes: [] };
        was.delete(key);
        return Object.assign(own, c, { index: i, key });
      });
      this.away = [...was.values()];
      this.paint(); this.draw();
    }
    /** New cells: what was written is gone. */
    renew() { this.stop(); this.cells = []; this.away = []; this.active = null; this.w = 0; this.fit(true); }

    /** Paints what lies under the ink again before the next frame is shown, however often it is asked for. */
    repaint() { if (!this.due) { this.due = true; requestAnimationFrame(() => { this.due = false; if (this.on) this.paint(); }); } }
    paint() {
      const c = this.b;
      c.setTransform(this.k, 0, 0, this.k, 0, 0); c.clearRect(0, 0, this.w, this.h);
      if (this.w) this.opt.paint(c, this);
    }

    /** All the ink again, and what lies over it. */
    draw(t) {
      const c = this.c;
      c.setTransform(this.k, 0, 0, this.k, 0, 0); c.clearRect(0, 0, this.w, this.h);
      if (!this.hidden) for (const cell of this.cells) for (const s of cell.strokes) if (!s.gone) D.ink(c, s.pts, cell.f, s.colours || (s.ink ? D.inkOf(s.ink) : this.colours), { alpha: s.alpha === undefined ? cell.alpha : s.alpha, width: this.opt.width });
      const a = this.active;
      if (a && a.run.length && !a.dead && !this.hidden) D.ink(c, a.run, a.cell.f, this.colours, { width: this.opt.width });
      if (this.opt.over) this.opt.over(c, this, t);
    }
    setInk(id) { this.inkId = id; this.colours = D.inkOf(id); this.draw(); }
    clear(cell) { for (const c of cell ? [cell] : [...this.cells, ...this.away]) c.strokes = []; this.draw(); }
    /** Takes the last stroke back, wherever it was written, or in those cells. */
    undo(cells = this.cells) {
      let last = null;
      for (const c of cells) for (const s of c.strokes) if (!last || s.no > last.s.no) last = { c, s };
      if (!last) return null;
      last.c.strokes.splice(last.c.strokes.indexOf(last.s), 1);
      this.draw();
      return last.c;
    }

    // ── Moving pictures ───────────────────────────────────────────────────

    /*
      Calls fn(ctx, seconds) for every frame, over the ink, until it gives
      false. Resolves to true if it came to its end, false if it was stopped,
      which putting the pen down does.
    */
    play(fn) {
      this.stop();
      return new Promise(done => {
        const film = { done, fn, t0: now() };
        this.film = film;
        const step = () => {
          if (this.film !== film) return;
          this.draw();
          this.c.save();
          const more = fn(this.c, (now() - film.t0) / 1000);
          this.c.restore();
          if (more === false) { this.film = null; done(true); } else this.frame = requestAnimationFrame(step);
        };
        step();
      });
    }
    stop() { if (!this.film) return; const f = this.film; this.film = null; cancelAnimationFrame(this.frame); this.draw(); f.done(false); }

    // ── The pen ───────────────────────────────────────────────────────────

    at(e) { return { px: e.clientX - this.box.left, py: e.clientY - this.box.top }; }
    /** The cell a point belongs to: the one it is in, or the nearest within reach. */
    hit(px, py) {
      let best = null, least = 46;
      for (const c of this.cells) {
        const dx = Math.max(c.x - px, 0, px - c.x - c.w), dy = Math.max(c.y - py, 0, py - c.y - c.h), d = Math.hypot(dx, dy);
        if (d < least && !c.shut) { least = d; best = c; }
      }
      return best;
    }
    point(cell, e) {
      const { px, py } = this.at(e), f = cell.f, a = this.active;
      let p = e.pointerType === 'pen' && e.pressure > 0 ? Math.min(1, e.pressure * 1.15) : 0.5;
      if (a && a.run.length) p = a.run[a.run.length - 1].p * 0.6 + p * 0.4;
      return { x: (px - f.left) / f.unit, y: (py - f.base) / f.unit, t: e.timeStamp || now(), p };
    }

    down(e) {
      if (e.pointerType === 'pen') { sawPen(); hand.down = true; hand.last = now(); }
      if (!this.on || (e.pointerType === 'mouse' && e.button !== 0) || !e.isPrimary && e.pointerType === 'touch') return;
      if (e.pointerType === 'touch' && hand.pen && !hand.finger) { if (this.opt.ignored && !resting()) this.opt.ignored(); return; }
      if (this.active) {
        // The pen comes after the hand: what the hand drew was not meant.
        if (e.pointerType === 'pen' && this.active.type === 'touch') this.active = null; else return;
      }
      if (e.cancelable) e.preventDefault();
      this.box = this.front.getBoundingClientRect();
      const { px, py } = this.at(e), cell = this.hit(px, py);
      if (!cell) return;
      this.stop();
      try { this.front.setPointerCapture(e.pointerId); } catch (x) { /* it is gone already */ }
      const a = this.active = { id: e.pointerId, type: e.pointerType, cell, run: [], dead: false };
      const q = this.point(cell, e);
      a.run.push(q);
      if (this.opt.down && this.opt.down(cell, q, e) === false) a.dead = true;
      if (this.active !== a) return;
      if (!a.dead && !this.hidden) D.ink(this.c, a.run, cell.f, this.colours, { width: this.opt.width });
    }

    moved(e) {
      const a = this.active;
      if (!a || e.pointerId !== a.id) return;
      // Only while it writes: a pencil that hovers over the glass is seen as well, by a newer iPad.
      if (e.pointerType === 'pen') hand.last = now();
      if (e.cancelable) e.preventDefault();
      // Everything the pencil felt since the last frame, where the browser tells: four points for every one otherwise.
      let list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
      if (!list || !list.length) list = [e];
      const from = a.run.length;
      for (const m of list) {
        const q = this.point(a.cell, m), o = a.run[a.run.length - 1];
        if (Math.hypot(q.x - o.x, q.y - o.y) * a.cell.f.unit < 0.6) continue;
        a.run.push(q);
        if (this.opt.move && this.opt.move(a.cell, q, a.dead) === false && !a.dead) { a.dead = true; a.cut = a.run.length; if (this.active === a) this.draw(); break; }
        if (this.active !== a) return;
      }
      if (!a.dead && !this.hidden && a.run.length > from) D.ink(this.c, a.run, a.cell.f, this.colours, { from: Math.max(1, from), width: this.opt.width });
    }

    lifted(e, broken) {
      const a = this.active;
      if (!a || e.pointerId !== a.id) return;
      this.active = null;
      const long = a.run.reduce((s, q, i) => (i ? s + Math.hypot(q.x - a.run[i - 1].x, q.y - a.run[i - 1].y) : 0), 0);
      // Taken by the system in the middle of a touch: a palm, or the edge of the screen being pulled.
      if (broken && long * a.cell.f.unit < 14) a.dead = true;
      const stroke = { pts: a.run, ink: this.inkId, no: ++this.count || (this.count = 1) };
      if (!a.dead) a.cell.strokes.push(stroke);
      if (this.opt.up) this.opt.up(a.cell, stroke, !a.dead);
      this.draw();
    }

    end() { this.stop(); this.watch.disconnect(); this.on = false; this.host.textContent = ''; }
  }

  root.BK_PAD = { Pad, hand, useFinger, usePen, resting };
})(window);

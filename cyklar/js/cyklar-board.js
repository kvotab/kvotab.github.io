/* ==========================================================================
   UTE OCH CYKLAR - THE PICTURE (cyklar-board.js)

   Draws strokes on a canvas, and takes a finger's or a mouse's strokes on
   a phone's board. A stroke is a flat list of points [x0, y0, x1, y1, ...]
   on a board of SIDE x SIDE units, whatever the canvas's size.

     CY_BOARD.fit(canvas, cssSize)         size a canvas for the screen
     CY_BOARD.paint(canvas, strokes, colourOf, opts)
     CY_BOARD.thin(lines, most)            lines with fewer points, looking
                                           the same: `most` in all
     new CY_BOARD.View(canvas, opts)       a picture to look at again: one
                                           player's lines alone, or drawn
                                           once more, line by line
     new CY_BOARD.Pad(canvas, opts)        strokes from a finger or a mouse,
                                           with the ink worked out as the
                                           rules work it out (cyklar-game.js)
   ========================================================================== */

const CY_BOARD = (() => {
  'use strict';

  const SIDE = 1000;
  const WIDTH = 14;   // a stroke's width, in board units
  const DOT = 12;     // what starting a stroke costs (the rules' DOT),
  const LEAST = 1;    // and the ink that is none (their LEAST)
  const FAINT = 0.15; // how strong a line is that is there but not looked at
  const LIFT = 110;   // drawn again: what moving to the next line takes, as units of a line
  const SPEED = 0.9;  // and how fast it goes, in units a millisecond,
  const LEAST_MS = 2500;  // but the whole picture in this time at the least
  const MOST_MS = 13000;  // and in this at the most

  function fit(canvas, cssW, cssH) {
    const h = cssH == null ? cssW : cssH;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(cssW * dpr));
    const hh = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== w || canvas.height !== hh) {
      canvas.width = w;
      canvas.height = hh;
    }
    canvas.style.width = cssW + 'px';
    canvas.style.height = h + 'px';
    return dpr;
  }

  // A smooth line through the points: straight to the first midpoint, then
  // quadratic curves with the points as control points.
  function trace(ctx, pts, k) {
    const n = pts.length / 2;
    ctx.beginPath();
    ctx.moveTo(pts[0] * k, pts[1] * k);
    if (n === 1) {
      ctx.lineTo(pts[0] * k + 0.01, pts[1] * k);
      return;
    }
    if (n === 2) {
      ctx.lineTo(pts[2] * k, pts[3] * k);
      return;
    }
    for (let i = 1; i < n - 1; i++) {
      const x = pts[2 * i];
      const y = pts[2 * i + 1];
      const mx = (x + pts[2 * i + 2]) / 2;
      const my = (y + pts[2 * i + 3]) / 2;
      ctx.quadraticCurveTo(x * k, y * k, mx * k, my * k);
    }
    ctx.lineTo(pts[2 * n - 2] * k, pts[2 * n - 1] * k);
  }

  // strokes: [{id, pts}] or [pts]; colourOf(id) gives a stroke's colour, and
  // opts.alpha(stroke, k) how strong it is, where not all are the same.
  function paint(canvas, strokes, colourOf, opts) {
    const o = opts || {};
    const ctx = canvas.getContext('2d');
    const k = canvas.width / SIDE;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (o.clear !== false) {
      ctx.fillStyle = o.paper || '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = (o.width || WIDTH) * k;
    (strokes || []).forEach((s, n) => {
      const pts = Array.isArray(s) ? s : s.pts;
      if (!pts || pts.length < 2) return;
      ctx.strokeStyle = Array.isArray(s) ? (o.colour || '#222') : (colourOf ? colourOf(s.id) : '#222');
      ctx.globalAlpha = o.alpha ? o.alpha(s, n) : 1;
      trace(ctx, pts, k);
      ctx.stroke();
    });
    ctx.restore();
  }

  function inkOf(pts) {
    let d = DOT;
    for (let i = 2; i + 1 < pts.length; i += 2) d += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    return d;
  }

  // Lines (flat lists of points) with `most` points in all: nothing of them
  // is cut off, but points close to the last one are left out, where need be
  // ever farther from it. Each line keeps its two ends. (A line is drawn
  // smooth between its points, so those left out are not missed; and they go
  // evenly, as a corner with nothing near it would be rounded off.)
  function thin(lines, most) {
    const count = (list) => list.reduce((n, pts) => n + pts.length / 2, 0);
    let out = lines;
    for (let gap = 4; count(out) > most && gap < 2 * SIDE; gap *= 1.25) {
      out = lines.map((pts) => {
        const end = pts.length - 2;
        const kept = [pts[0], pts[1]];
        for (let i = 2; i < end; i += 2) {
          if (Math.hypot(pts[i] - kept[kept.length - 2], pts[i + 1] - kept[kept.length - 1]) >= gap) kept.push(pts[i], pts[i + 1]);
        }
        if (end > 0) kept.push(pts[end], pts[end + 1]);
        return kept;
      });
    }
    return out;
  }

  /* ── A picture looked at again ───────────────────────────────────────── */

  // The beginning of a line, `len` units of it.
  function beginning(pts, len) {
    const out = [pts[0], pts[1]];
    let left = len;
    for (let i = 2; i + 1 < pts.length; i += 2) {
      const d = Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
      if (d >= left) {
        const f = d ? left / d : 0;
        out.push(pts[i - 2] + (pts[i] - pts[i - 2]) * f, pts[i - 1] + (pts[i + 1] - pts[i - 1]) * f);
        return out;
      }
      out.push(pts[i], pts[i + 1]);
      left -= d;
    }
    return out;
  }

  const lengthOf = (pts) => inkOf(pts) - DOT;
  const wayOf = (strokes) => strokes.reduce((a, s) => a + LIFT + lengthOf(s.pts), 0);

  // A picture drawn once more takes this long (ms).
  function againMs(strokes) {
    return Math.max(LEAST_MS, Math.min(MOST_MS, wayOf(strokes) / SPEED));
  }

  // How far it has come when the share `f` of that time has gone: the lines
  // before `at` are drawn, and of line `at` the points `pts`, at an even
  // speed. At the end `at` is the number of lines.
  function drawnAt(strokes, f) {
    if (f >= 1) return { at: strokes.length, pts: null };
    let left = wayOf(strokes) * Math.max(0, f);
    for (let at = 0; at < strokes.length; at++) {
      const d = lengthOf(strokes[at].pts);
      if (left < LIFT + d) return { at, pts: left < LIFT ? null : beginning(strokes[at].pts, left - LIFT) };
      left -= LIFT + d;
    }
    return { at: strokes.length, pts: null };
  }

  // opts: strokes() -> [{id, pts}] and colourOf(id), as for paint;
  // onWho(id): whose line is being drawn, null when that is over.
  // light(id) has one player's lines stand out (null: all of them again),
  // again() draws the picture once more; what is not looked at stays in
  // sight, faint. paint() after anything else that changed.
  class View {
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.o = opts;
      this.lit = null;
      this.run = null;     // {from: when it began, ms, frame}
      this.who = null;
    }

    get running() { return !!this.run; }

    light(id) {
      this.halt();
      this.lit = id;
      this.paint();
    }

    again() {
      this.halt();
      this.lit = null;
      const strokes = this.o.strokes();
      if (!strokes.length) return;
      this.run = { from: performance.now(), ms: againMs(strokes), frame: 0 };
      const step = () => {
        if (!this.run) return;
        if (performance.now() - this.run.from >= this.run.ms) this.halt();
        else this.run.frame = requestAnimationFrame(step);
        this.paint();
      };
      step();
    }

    // The picture as it is again, all of it.
    reset() {
      this.halt();
      this.lit = null;
      this.paint();
    }

    halt() {
      if (this.run) cancelAnimationFrame(this.run.frame);
      this.run = null;
      this.tell(null);
    }

    tell(id) {
      if (id === this.who) return;
      this.who = id;
      if (this.o.onWho) this.o.onWho(id);
    }

    paint() {
      const strokes = this.o.strokes();
      const { canvas, lit } = this;
      if (!this.run) {
        paint(canvas, strokes, this.o.colourOf, lit == null ? null : { alpha: (s) => (s.id === lit ? 1 : FAINT) });
        return;
      }
      const { at, pts } = drawnAt(strokes, (performance.now() - this.run.from) / this.run.ms);
      paint(canvas, strokes, this.o.colourOf, { alpha: (s, n) => (n < at ? 1 : FAINT) });
      if (pts) paint(canvas, [{ id: strokes[at].id, pts }], this.o.colourOf, { clear: false });
      this.tell(at < strokes.length ? strokes[at].id : null);
    }
  }

  /* ── A pad: strokes from a finger or a mouse ─────────────────────────── */

  // The ink is reckoned as in the rules, which have only the points to go by:
  // the last one of a line that the ink ends in stands on the nearest whole
  // unit, and may be most of a unit short. Hence LEAST.
  const orNone = (ink) => (ink < LEAST ? 0 : ink);

  // opts: canDraw() -> bool; ink() -> units left (Infinity for none);
  // onBegin(x, y), onMove(flat), onEnd(); onInk(left) after every change.
  // Points go out in batches every `every` ms while the finger moves.
  class Pad {
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.o = opts || {};
      this.pointer = null;
      this.cur = null;      // the stroke being drawn: its flat points
      this.left = 0;        // ink left during the stroke
      this.queue = [];
      this.every = this.o.every || 40;
      this.timer = null;
      const on = (t, f) => canvas.addEventListener(t, f, { passive: false });
      on('pointerdown', (e) => this.down(e));
      on('pointermove', (e) => this.move(e));
      on('pointerup', (e) => this.up(e));
      on('pointercancel', (e) => this.up(e));
      on('lostpointercapture', (e) => this.up(e));
      // iOS: no scrolling or zooming from the board, ever
      on('touchstart', (e) => e.preventDefault());
      on('touchmove', (e) => e.preventDefault());
      on('contextmenu', (e) => e.preventDefault());
    }

    at(e) {
      const r = this.canvas.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * SIDE;
      const y = ((e.clientY - r.top) / r.height) * SIDE;
      return [Math.max(0, Math.min(SIDE, Math.round(x))), Math.max(0, Math.min(SIDE, Math.round(y)))];
    }

    down(e) {
      e.preventDefault();
      if (this.pointer !== null || !e.isPrimary) return;
      if (this.o.canDraw && !this.o.canDraw()) return;
      const ink = this.o.ink ? this.o.ink() : Infinity;
      if (ink <= 0) { if (this.o.onEmpty) this.o.onEmpty(); return; }
      this.pointer = e.pointerId;
      try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* not capturable */ }
      const [x, y] = this.at(e);
      this.cur = [x, y];
      this.left = orNone(ink - DOT);
      if (this.o.onBegin) this.o.onBegin(x, y, this.cur);
      if (this.o.onInk) this.o.onInk(this.left);
    }

    move(e) {
      if (e.pointerId !== this.pointer || !this.cur) return;
      e.preventDefault();
      const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of (list.length ? list : [e])) {
        if (this.left <= 0) break;
        let [x, y] = this.at(ev);
        const px = this.cur[this.cur.length - 2];
        const py = this.cur[this.cur.length - 1];
        const d = Math.hypot(x - px, y - py);
        if (d < 3) continue; // a tremble, not a line
        if (d > this.left) {
          const f = this.left / d;
          x = Math.round(px + (x - px) * f);
          y = Math.round(py + (y - py) * f);
          this.left = 0;
        } else this.left = orNone(this.left - d);
        this.cur.push(x, y);
        this.queue.push(x, y);
      }
      if (this.o.onInk) this.o.onInk(this.left);
      if (this.o.onDraw) this.o.onDraw(this.cur);
      if (!this.timer && this.queue.length) this.timer = setTimeout(() => this.flush(), this.every);
    }

    flush() {
      clearTimeout(this.timer);
      this.timer = null;
      if (!this.queue.length) return;
      const q = this.queue;
      this.queue = [];
      if (this.o.onMove) this.o.onMove(q);
    }

    up(e) {
      if (e.pointerId !== this.pointer) return;
      this.pointer = null;
      this.flush();
      const s = this.cur;
      this.cur = null;
      if (s && this.o.onEnd) this.o.onEnd(s);
    }

    // drop a stroke in progress (the turn ended under the finger)
    cancel() {
      this.flush();
      this.pointer = null;
      this.cur = null;
    }
  }

  return { SIDE, WIDTH, DOT, FAINT, fit, paint, trace, thin, inkOf, againMs, drawnAt, View, Pad };
})();

if (typeof module !== 'undefined') module.exports = CY_BOARD;

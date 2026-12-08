/* ==========================================================================
   UTE OCH CYKLAR - THE PICTURE (cyklar-board.js)

   Draws strokes on a canvas, and takes a finger's or a mouse's strokes on
   a phone's board. A stroke is a flat list of points [x0, y0, x1, y1, ...]
   on a board of SIDE x SIDE units, whatever the canvas's size.

     CY_BOARD.fit(canvas, cssSize)         size a canvas for the screen
     CY_BOARD.paint(canvas, strokes, colourOf, opts)
     new CY_BOARD.Pad(canvas, opts)        strokes from a finger or a mouse,
                                           with the ink worked out as the
                                           rules work it out (cyklar-game.js)
   ========================================================================== */

const CY_BOARD = (() => {
  'use strict';

  const SIDE = 1000;
  const WIDTH = 14;   // a stroke's width, in board units
  const DOT = 12;     // what starting a stroke costs (the rules' DOT)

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

  // strokes: [{id, pts}] or [pts]; colourOf(id) gives a stroke's colour.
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
    for (const s of strokes || []) {
      const pts = Array.isArray(s) ? s : s.pts;
      if (!pts || pts.length < 2) continue;
      ctx.strokeStyle = Array.isArray(s) ? (o.colour || '#222') : (colourOf ? colourOf(s.id) : '#222');
      ctx.globalAlpha = o.dim && !Array.isArray(s) && o.dim(s) ? 0.28 : 1;
      trace(ctx, pts, k);
      ctx.stroke();
    }
    ctx.restore();
  }

  function inkOf(pts) {
    let d = DOT;
    for (let i = 2; i + 1 < pts.length; i += 2) d += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    return d;
  }

  /* ── A pad: strokes from a finger or a mouse ─────────────────────────── */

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
      this.left = Math.max(0, ink - DOT);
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
        } else this.left -= d;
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

  return { SIDE, WIDTH, DOT, fit, paint, trace, inkOf, Pad };
})();

if (typeof module !== 'undefined') module.exports = CY_BOARD;

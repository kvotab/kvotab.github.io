/* ==========================================================================
   BOKSTÄVER: ALONG THE PATH OF A LETTER

   Two things that go along a letter's path from its beginning to its end:

     film()      the pen that shows how it is written: where it is after so
                 many seconds, slower round the bends, with a pause where it
                 is lifted
     follow()    the child's own pen on the track: does it begin at the dot,
                 does it go the right way, has it come to the end

   follow() is what makes tracing worth anything. A letter that is only
   painted over can be painted over in any order; here the ink takes only
   where the pen should be next, so the way is what is practised. It is
   generous with where on the track the pen is, and strict about which way it
   goes.

   Lengths are in the letters' units: a small letter is 100 high.
   Pure: no page, no browser. Node runs it in tests/test-path.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const J = typeof module !== 'undefined' && module.exports ? require('./bokstaver-judge.js') : root.BK_JUDGE;
  const STEP = 4, hyp = Math.hypot;

  /** The strokes of a letter in even steps: { pts, part, dot, tap, stroke, length }; dot for what stands above a letter, tap for a mere dot. */
  function lanes(g) {
    return g.strokes.map(s => {
      if (s.tap) return { pts: [{ ...s.points[0] }], part: [0], dot: true, tap: true, stroke: s, length: 0 };
      const pts = [], part = [];
      s.parts.forEach((p, k) => {
        const run = J.even(s.points.slice(p.from, p.to + 1), STEP);
        // Where one part ends the next begins: that point is not needed twice.
        run.forEach((q, i) => { if (i || !k) { pts.push({ x: q.x, y: q.y }); part.push(k); } });
      });
      // The ring of an å is too small to follow: it is shown, but anything drawn there will do.
      return { pts, part, dot: s.dot, tap: false, stroke: s, length: (pts.length - 1) * STEP };
    });
  }

  // ── The film ─────────────────────────────────────────────────────────────

  /*
    How the pen moves when a letter is shown. `speed` is in units a second;
    a small a is some 400 units long. Bends are taken at a little more than
    half that, turns are begun gently, and a lift takes a moment, as it does
    in a hand.

    Gives { length, at(t), parts }: at(t) is { stroke, i, x, y, down, part, done },
    where i is how far into the stroke's points the pen has come; parts says
    when every movement begins, for the words that are said to it.
  */
  function film(g, speed = 230) {
    const way = lanes(g), keys = [], parts = [];
    let t = 0;
    way.forEach((s, k) => {
      if (k) {
        // Through the air to where the next stroke begins.
        const a = way[k - 1].pts[way[k - 1].pts.length - 1], b = s.pts[0], air = 0.22 + hyp(b.x - a.x, b.y - a.y) / (speed * 2.6);
        keys.push({ t, k: k - 1, i: way[k - 1].pts.length - 1, down: false });
        t += air;
      }
      keys.push({ t, k, i: 0, down: true });
      if (s.tap) { parts.push({ t, stroke: k, part: 0, say: s.stroke.parts[0].say }); t += 0.3; keys.push({ t, k, i: 0, down: true }); return; }
      let part = -1;
      for (let i = 1; i < s.pts.length; i++) {
        if (s.part[i] !== part) { part = s.part[i]; parts.push({ t, stroke: k, part, say: s.stroke.parts[part].say }); if (i > 1) t += 0.09; }
        const o = s.pts[Math.max(0, i - 3)], q = s.pts[i], n = s.pts[Math.min(s.pts.length - 1, i + 3)];
        const ax = q.x - o.x, ay = q.y - o.y, bx = n.x - q.x, by = n.y - q.y, m = hyp(ax, ay) * hyp(bx, by);
        const bend = m > 0 ? 1 - Math.max(-1, Math.min(1, (ax * bx + ay * by) / m)) : 0;
        t += (STEP / speed) * (1 + Math.min(1.1, bend * 1.6));
        keys.push({ t, k, i, down: true });
      }
    });
    const length = t;
    const at = now => {
      if (now >= length) { const s = way[way.length - 1], q = s.pts[s.pts.length - 1]; return { stroke: way.length - 1, i: s.pts.length - 1, x: q.x, y: q.y, down: false, part: s.part[s.part.length - 1], done: true }; }
      let lo = 0, hi = keys.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (keys[m].t <= now) lo = m; else hi = m; }
      const a = keys[lo], b = keys[hi], f = b.t > a.t ? Math.max(0, Math.min(1, (now - a.t) / (b.t - a.t))) : 0;
      const p = way[a.k].pts[a.i], q = way[b.k].pts[b.i];
      const lift = a.down ? 0 : Math.sin(f * Math.PI) * 16;
      return { stroke: a.k, i: a.down && a.k === b.k ? a.i + (b.i - a.i) * f : a.i, x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f - lift, down: a.down, part: way[a.k].part[a.i], done: false };
    };
    return { length, at, parts, lanes: way };
  }

  // ── The child's pen on the track ─────────────────────────────────────────

  /*
    follow(g, { wide }): `wide` is how far from the middle of the track the pen
    may be; a finger needs more than a pen.

      down(q)   the pen is put down: { ok } or { ok: false, why: 'start' }
      move(q)   it moves: { ok } or { ok: false, why: 'turn' | 'off' }, once;
                after that the ink does not take until it is put down again
      up()      it is lifted: { stroke: true } if a stroke was finished,
                { letter: true } if that was the last one, { lifted: true } if
                it was lifted on the way
      state     { stroke, i, on, done }, and counts of what went wrong

    A stroke that was broken off goes on where it was broken off, or from its
    beginning, whichever the pen is put down at.
  */
  function follow(g, opt = {}) {
    const way = lanes(g), wide = opt.wide || 26, near = opt.near || 32;
    const st = { stroke: 0, i: 0, on: false, done: false, starts: 0, turns: 0, offs: 0, lifts: 0 };
    let last = null, back = 0, over = false, fork = false;
    const dist = (q, p) => hyp(q.x - p.x, q.y - p.y);

    function down(q) {
      if (st.done) return { ok: false, why: 'done' };
      const s = way[st.stroke];
      last = q; back = 0; over = false; fork = false;
      if (s.dot) { st.on = dist(q, s.pts[0]) <= near + 8; if (!st.on) st.starts++; return st.on ? { ok: true } : { ok: false, why: 'start' }; }
      // Where the stroke passes its own beginning, as an n does, the first movement says whether it goes on or begins again.
      if (st.i > 0 && dist(q, s.pts[st.i]) <= near) { fork = dist(q, s.pts[0]) <= near; st.on = true; return { ok: true }; }
      if (dist(q, s.pts[0]) <= near) { st.i = 0; st.on = true; return { ok: true }; }
      st.on = false; st.starts++;
      return { ok: false, why: 'start' };
    }

    /** One small step of the pen. */
    function step(q, ux, uy) {
      const s = way[st.stroke], n = s.pts.length;
      if (over) return null;
      const goes = i => { const a = s.pts[Math.max(0, i - 1)], b = s.pts[Math.min(n - 1, i + 1)]; return (ux * (b.x - a.x) + uy * (b.y - a.y)) / (hyp(b.x - a.x, b.y - a.y) || 1); };
      if (fork) { if (goes(0) > goes(st.i) + 0.3) st.i = 0; fork = false; }
      let best = -1, least = Infinity;
      for (let j = Math.max(0, st.i - 1); j <= Math.min(n - 1, st.i + 15); j++) {
        const c = dist(q, s.pts[j]) + (j - st.i) * STEP * 0.24 + (1 - goes(j)) * 9;
        if (c < least) { least = c; best = j; }
      }
      const d = dist(q, s.pts[best]);
      if (d > wide) {
        // Past the end of the stroke: it is finished, and the rest is a flourish.
        if (st.i >= n - 1 - 16 / STEP) { st.i = n - 1; over = true; return null; }
        return 'off';
      }
      // Which way, seen from the track where the pen is now.
      const at = s.pts[st.i], forth = goes(st.i), len = STEP * 0.75;
      if (best > st.i) { st.i = best; back = 0; } else if (forth < -0.3 && st.i < n - 3) back += len; else if (forth > 0.3) back = Math.max(0, back - len);
      if (back > 20 && dist(q, at) > 12) return 'turn';
      return null;
    }

    function move(q) {
      if (!st.on || !last) return { ok: false };
      if (way[st.stroke].dot) { last = q; return { ok: true }; }
      const d = dist(q, last), k = Math.ceil(d / (STEP * 0.75));
      for (let j = 1; j <= k; j++) {
        const p = { x: last.x + (q.x - last.x) * j / k, y: last.y + (q.y - last.y) * j / k };
        const why = step(p, (q.x - last.x) / d, (q.y - last.y) / d);
        if (why) { st.on = false; st[why === 'turn' ? 'turns' : 'offs']++; return { ok: false, why }; }
      }
      if (k) last = q;
      return { ok: true };
    }

    function up() {
      if (!st.on) return {};
      st.on = false;
      const s = way[st.stroke], left = (s.pts.length - 1 - st.i) * STEP;
      if (s.dot || left <= Math.min(26, Math.max(15, s.length * 0.34))) {
        st.stroke++; st.i = 0;
        if (st.stroke >= way.length) { st.done = true; st.stroke = way.length - 1; st.i = way[st.stroke].pts.length - 1; return { stroke: true, letter: true }; }
        return { stroke: true };
      }
      // A mere touch at the start is no attempt that was broken off.
      if (st.i * STEP > 12) st.lifts++;
      return { lifted: true };
    }

    /** Where the pen should be put down next. */
    const next = () => (st.done ? null : way[st.stroke].pts[st.i]);
    return { state: st, lanes: way, down, move, up, next, faults: () => st.starts + st.turns + st.offs + st.lifts };
  }

  const api = { film, follow, lanes, STEP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BK_PATH = api;
})(typeof window !== 'undefined' ? window : globalThis);

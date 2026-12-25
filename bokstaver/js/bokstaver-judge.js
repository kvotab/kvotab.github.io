/* ==========================================================================
   BOKSTÄVER: WHICH WAY A LETTER WAS WRITTEN

   A letter can look right and be written in a way that will never be quick:
   an o drawn clockwise, an a put together of a ring and a stick, an n that
   begins at the bottom. The picture does not show it, the pen's path does.
   This file is given the path and says how the letter was made.

   HOW. The letter's own path (bokstaver-glyphs.js) and the pen's are both cut
   into steps of the same length. Every step of the pen is then laid against
   the place on the letter it most likely draws, and the direction it draws it
   in, forwards or backwards: the cheapest way through all of them together
   (Viterbi), where it costs little to go on along the letter, a good deal to
   jump to another place in it without lifting the pen, and next to nothing
   when the pen was lifted. What comes out is read off as facts: where the
   pen began, which parts it went through backwards, in what order it took
   them, where it was lifted, what is missing and what does not belong.

   The size, the place and the lean of what was written are taken out first
   (fit), so a small crooked a is judged for its way as well as a large
   straight one. How it stands on the line is another question, and has an
   answer of its own (neat).

   Lengths are in the letters' units: a small letter is 100 high.

   Pure: no page, no browser. Node runs it in tests/test-judge.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const GL = typeof module !== 'undefined' && module.exports ? require('./bokstaver-glyphs.js') : root.BK_GLYPHS;

  const STEP = 5;            // the length of a step
  const NEAR = 24;           // ink further than this from the letter does not belong to it
  const START = 34;          // how far from its place a letter may begin
  const LONG = 26;           // a part shorter than this is not blamed for its direction

  // ── The ink ──────────────────────────────────────────────────────────────

  const boxOf = GL.boxOf;
  const hyp = Math.hypot;

  function lengthOf(pts) {
    let s = 0;
    for (let i = 1; i < pts.length; i++) s += hyp(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    return s;
  }

  /** The same line in steps of equal length, its first and last point kept. */
  function even(pts, step) {
    if (pts.length < 2) return pts.slice();
    step = Math.max(step, lengthOf(pts) / 4000);
    const out = [pts[0]];
    let left = step, a = pts[0];
    for (let i = 1; i < pts.length; i++) {
      const b = pts[i];
      let d = hyp(b.x - a.x, b.y - a.y);
      while (d >= left) {
        const f = left / d;
        a = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
        out.push(a);
        d -= left; left = step;
      }
      left -= d; a = b;
    }
    const last = pts[pts.length - 1], end = out[out.length - 1];
    if (hyp(last.x - end.x, last.y - end.y) > step * 0.35) out.push({ x: last.x, y: last.y });
    return out;
  }

  /*
    A stroke as it was meant: without the shake of the hand, and without the
    little hook a pen leaves as it lands or is lifted.
  */
  function calm(pts) {
    let run = even(pts, STEP * 0.6);
    if (run.length > 4) {
      run = run.map((q, i) => {
        if (i === 0 || i === run.length - 1) return q;
        const a = run[i - 1], b = run[i + 1];
        return { x: (a.x + 2 * q.x + b.x) / 4, y: (a.y + 2 * q.y + b.y) / 4 };
      });
    }
    return unhook(unhook(even(run, STEP)).reverse()).reverse();
  }
  function unhook(run) {
    for (let i = 1; i <= 2 && run.length > i + 6; i++) {
      const a = run[0], b = run[i], c = run[i + 3];
      const ux = b.x - a.x, uy = b.y - a.y, vx = c.x - b.x, vy = c.y - b.y;
      if (ux * vx + uy * vy < -0.35 * hyp(ux, uy) * hyp(vx, vy)) return run.slice(i);
    }
    return run;
  }

  /*
    The strokes of a letter sorted into its body and its marks (the dots, the
    ring). A mark is small and stands clear above the rest. A letter that has
    none (`dotted` false) keeps everything but a real dot in its body: the roof
    of a T is above the rest too.
  */
  function sort(ink, dotted) {
    const all = ink.map((pts, index) => {
      const box = boxOf([pts]);
      return { pts, index, box, size: Math.max(box.w, box.h), length: lengthOf(pts) };
    });
    if (!all.length) return { body: [], marks: [], specks: [] };
    const tall = Math.max(...all.map(s => s.size)), most = tall * (dotted ? 0.5 : 0.16);
    const rest = boxOf(all.filter(s => s.size > most).map(s => s.pts));
    const body = [], marks = [], specks = [];
    for (const s of all) {
      if (s.size <= most && s.box.y1 < rest.y0 + rest.h * 0.12) marks.push(s);
      // A touch of the pen that left no line is no part of any letter.
      else if (s.length < tall * 0.05 && all.length > 1) specks.push(s);
      else body.push(s);
    }
    // Nothing but dots: then they are what was written.
    if (!body.length) return { body: all, marks: [], specks: [] };
    return { body, marks, specks };
  }

  // ── The letter as steps ──────────────────────────────────────────────────

  /*
    Nobody's letters have quite the proportions of the model: the arch of an h
    reaches half way up its stem with one, two thirds with another, and tails
    are of every length. So a letter with something above its body, or below
    the line, is tried in a few proportions: [the height of the body, the
    length of the tail] against the model's.
  */
  const LOFT = [[1, 1], [0.72, 1], [1.26, 1]], TAIL = [[1, 1], [1, 1.7], [1, 2.6]], ASIS = [[1, 1]];
  const waysOf = (ch, box) => ('bdfhkt'.includes(ch) ? LOFT : box.y1 > 30 && box.y0 < -60 && 'gjpqy'.includes(ch) ? TAIL : ASIS);

  const ready = new WeakMap();

  /*
    The body of a letter in steps: where each is, which way it goes, which
    stroke and which part it belongs to. `back` marks the parts that go over
    another part's line the other way, as up the stem of an n: they leave no
    ink of their own, so nobody can be told that they are missing.
  */
  function steps(form, way = ASIS[0], grain = 1) {
    let kept = ready.get(form);
    if (!kept) ready.set(form, kept = new Map());
    const key = way.join() + ',' + grain;
    if (kept.has(key)) return kept.get(key);
    const [r, q] = way, step = STEP * grain;
    const bend = r === 1 && q === 1 ? pts => pts
      : pts => pts.map(p => ({ x: p.x, y: p.y > 0 ? p.y * q : p.y >= -GL.X ? p.y * r : -GL.X * r + (p.y + GL.X) * (GL.CAP - GL.X * r) / (GL.CAP - GL.X) }));
    const x = [], y = [], ux = [], uy = [], stroke = [], part = [], parts = [], strokes = [];
    form.strokes.forEach((s, si) => {
      if (s.dot) return;
      const own = { index: si, from: x.length, closed: s.closed, bar: s.bar, parts: [] };
      s.parts.forEach(q => {
        const run = even(bend(s.points.slice(q.from, q.to + 1)), step);
        const at = parts.length, from = x.length;
        for (let i = 0; i < run.length; i++) {
          // The point where one part ends and the next begins stands once for each.
          const a = run[Math.max(0, i - 1)], b = run[Math.min(run.length - 1, i + 1)], d = hyp(b.x - a.x, b.y - a.y) || 1;
          x.push(run[i].x); y.push(run[i].y); ux.push((b.x - a.x) / d); uy.push((b.y - a.y) / d);
          stroke.push(strokes.length); part.push(at);
        }
        const p = { name: q.name, say: q.say, bar: q.bar || s.bar, from, to: x.length - 1, stroke: strokes.length, at, length: (run.length - 1) * step, back: false };
        parts.push(p); own.parts.push(p);
      });
      own.to = x.length - 1;
      strokes.push(own);
    });
    const n = x.length;
    for (const p of parts) {
      let over = 0;
      for (let i = p.from; i <= p.to; i++) {
        for (let j = 0; j < n; j++) {
          if (part[j] === p.at || Math.abs(x[i] - x[j]) > 7 || Math.abs(y[i] - y[j]) > 7) continue;
          if (ux[i] * ux[j] + uy[i] * uy[j] < -0.85) { over++; break; }
        }
      }
      p.back = over / (p.to - p.from + 1) > 0.75 && p.length < 170;
    }
    // Of two parts over each other the shorter is the way back, or the later if they are as long; the other one has the ink.
    const over = parts.filter(p => p.back);
    for (const p of over) if (over.some(q => q !== p && Math.abs(q.at - p.at) === 1 && (q.length < p.length - 9 || (q.length < p.length + 9 && q.at > p.at)))) p.back = false;
    const out = {
      n, x: Float64Array.from(x), y: Float64Array.from(y), ux: Float64Array.from(ux), uy: Float64Array.from(uy),
      stroke: Int16Array.from(stroke), part: Int16Array.from(part), parts, strokes, grain, way,
      box: boxOf([x.map((v, i) => ({ x: v, y: y[i] }))]), length: parts.reduce((sum, p) => sum + p.length, 0),
    };
    kept.set(key, out);
    return out;
  }

  // ── Laying the pen's path on the letter ──────────────────────────────────

  /** The pen's steps in a row: where, which way, and which stroke. */
  function chain(strokes, grain = 1) {
    const x = [], y = [], ux = [], uy = [], stroke = [];
    strokes.forEach((run, si) => {
      if (grain > 1 && run.length > 2) run = run.filter((q, i) => i % grain === 0 || i === run.length - 1);
      for (let i = 0; i < run.length; i++) {
        const a = run[Math.max(0, i - 1)], b = run[Math.min(run.length - 1, i + 1)], d = hyp(b.x - a.x, b.y - a.y) || 1;
        x.push(run[i].x); y.push(run[i].y); ux.push((b.x - a.x) / d); uy.push((b.y - a.y) / d); stroke.push(si);
      }
    });
    return { n: x.length, x, y, ux, uy, stroke };
  }

  const PACE = [0.2, 0, 0.12, 0.4];     // standing still, a step, two steps, three
  const JUMP = 5, JUMP_LIFTED = 0.7, TURN = 3.2;
  const FAR = 5;                         // the most a step can cost by being far away
  // The k-th step on the way in to the letter, and out of it: as far as from the line up to the top, and as a small tail.
  const BEFORE = k => (k < 8 ? 0.6 : k < 26 ? 1.3 : 4), BEHIND = k => (k < 8 ? 0.6 : k < 15 ? 1.3 : 4);

  /*
    The cheapest way of laying the pen's steps U on the letter's steps M. A
    state is a step of the letter and a direction; 2 * i is forwards, 2 * i + 1
    backwards. Two more are no place on the letter: IN, a line on the way to
    where the letter begins, and OUT, the little tail many leave after it, both
    of them habits from joined writing. Gives the state of every step of the
    pen, and what it cost.
  */
  function lay(U, M) {
    const N = M.n * 2, IN = N, OUT = N + 1, S = N + 2, T = U.n, G = M.grain, prev = M.prev || (M.prev = before4(M));
    const from = new Int32Array(T * S), { x, y, ux, uy } = M;
    let was = new Float64Array(S), now = new Float64Array(S);
    const cost = (t, s) => {
      const i = s >> 1, dx = U.x[t] - x[i], dy = U.y[t] - y[i], d = (dx * dx + dy * dy) / 390, turn = U.ux[t] * ux[i] + U.uy[t] * uy[i];
      return G * ((d < FAR ? d : FAR) + (s & 1 ? 0.06 + 0.85 * (1 + turn) : 0.85 * (1 - turn)));
    };
    const pays = f => k => (G === 1 ? f(k) : f(2 * k) + f(2 * k + 1)), before = pays(BEFORE), behind = pays(BEHIND);
    for (let s = 0; s < N; s++) { was[s] = cost(0, s); from[s] = -1; }
    was[IN] = before(0); was[OUT] = Infinity; from[IN] = from[OUT] = -1;
    // A tail goes on until the pen is lifted, so what it costs is known where it begins.
    const rest = new Int32Array(T);
    for (let t = T - 2; t >= 0; t--) rest[t] = U.stroke[t + 1] === U.stroke[t] ? rest[t + 1] + 1 : 0;
    const tail = k => { let c = 0.5; for (let i = 0; i <= k; i++) c += behind(i); return c; };
    const head = 2 * (M.strokes[0].from + 3), p1 = PACE[1] * G, p0 = PACE[0] * G, p2 = PACE[2] * G, p3 = PACE[3] * G;
    for (let t = 1; t < T; t++) {
      // The way in is left only for the beginning of the letter, in the same stroke.
      let best = 0;
      for (let s = 1; s < S; s++) if (s !== IN && was[s] < was[best]) best = s;
      const lifted = U.stroke[t] !== U.stroke[t - 1], row = t * S;
      const jump = was[best] + (lifted ? JUMP_LIFTED : JUMP), turn = lifted ? JUMP_LIFTED : TURN, enter = was[IN] + 0.5;
      const px = U.x[t], py = U.y[t], vx = U.ux[t], vy = U.uy[t];
      for (let s = 0; s < N; s++) {
        let c = jump, f = best, v = was[s] + p0, q = prev[3 * s];
        if (v < c) { c = v; f = s; }
        if (q >= 0) {
          v = was[q] + p1; if (v < c) { c = v; f = q; }
          q = prev[3 * s + 1];
          if (q >= 0) {
            v = was[q] + p2; if (v < c) { c = v; f = q; }
            q = prev[3 * s + 2];
            if (q >= 0) { v = was[q] + p3; if (v < c) { c = v; f = q; } }
          }
        }
        v = was[s ^ 1] + turn; if (v < c) { c = v; f = s ^ 1; }
        if (enter < c && s <= head && !(s & 1)) { c = enter; f = IN; }
        const i = s >> 1, dx = px - x[i], dy = py - y[i], d = (dx * dx + dy * dy) / 390, w = vx * ux[i] + vy * uy[i];
        now[s] = c + G * ((d < FAR ? d : FAR) + (s & 1 ? 0.06 + 0.85 * (1 + w) : 0.85 * (1 - w)));
        from[row + s] = f;
      }
      now[IN] = lifted ? Infinity : was[IN] + before(t); from[row + IN] = IN;
      let c = lifted ? Infinity : was[OUT], f = OUT;
      if (!lifted) {
        const pay = tail(rest[t]);
        for (const e of M.strokes) for (let i = Math.max(e.from, e.to - 4); i <= e.to; i++) if (was[2 * i] + pay < c) { c = was[2 * i] + pay; f = 2 * i; }
      }
      now[OUT] = c; from[row + OUT] = f;
      [was, now] = [now, was];
    }
    let s = 0;
    for (let i = 1; i < S; i++) if (was[i] < was[s]) s = i;
    const total = was[s], state = new Int32Array(T);
    for (let t = T - 1; t >= 0; t--) { state[t] = s < IN ? s : s === IN ? -1 : -2; s = from[t * S + s]; }
    return { state, cost: total / (T * G) };
  }

  /*
    From which states a step of the pen may come to a state, one, two and three
    steps back the way it goes; -1 where the stroke begins. A ring goes round
    and round.
  */
  function before4(M) {
    const out = new Int32Array(M.n * 6).fill(-1);
    for (let i = 0; i < M.n; i++) {
      const e = M.strokes[M.stroke[i]], round = e.closed && e.parts.length <= 2, n = e.to - e.from + 1;
      for (let back = 0; back < 2; back++) {
        for (let k = 1; k <= 3; k++) {
          let j = i + (back ? k : -k);
          if (j < e.from || j > e.to) { if (!round) break; j = e.from + (((j - e.from) % n) + n) % n; }
          out[3 * (2 * i + back) + k - 1] = 2 * j + back;
        }
      }
    }
    return out;
  }

  // ── The size, the place and the lean ─────────────────────────────────────

  const IDENTITY = { a: 1, b: 0, c: 0, f: 0, g: 1, h: 0 };
  const move = (m, q) => ({ x: m.a * q.x + m.b * q.y + m.c, y: m.f * q.x + m.g * q.y + m.h });
  const after = (m, k) => ({          // first m, then k
    a: k.a * m.a + k.b * m.f, b: k.a * m.b + k.b * m.g, c: k.a * m.c + k.b * m.h + k.c,
    f: k.f * m.a + k.g * m.f, g: k.f * m.b + k.g * m.g, h: k.f * m.c + k.g * m.h + k.h,
  });

  /*
    A first guess: the box around the pen's path laid on the box around the
    letter. A letter that is all height, like an l, says nothing of its width,
    and a box can be led astray by what is missing (a t without its crossbar),
    so the two ways are never stretched very differently.
  */
  function byBox(box, target, loose) {
    let sy = target.h / Math.max(box.h, 1e-6), sx = target.w / Math.max(box.w, 1e-6);
    if (target.w < 30 || box.w < 1e-6) sx = sy;
    if (target.h < 30) sy = sx;
    const r = sx / sy, most = loose ? 1.75 : 1.25;
    if (r > most) sx = sy * most; else if (r < 1 / most) sx = sy / most;
    return { a: sx, b: 0, c: (target.x0 + target.x1) / 2 - sx * (box.x0 + box.x1) / 2, f: 0, g: sy, h: (target.y0 + target.y1) / 2 - sy * (box.y0 + box.y1) / 2 };
  }

  /** The small change of size, place and lean that lays the pairs closest, held back so that it stays small. */
  function mend(U, M, state) {
    // x' = x + (p x + q y + r); y' = y + (s x + t y + u), each by its own least squares.
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0];
    let n = 0;
    for (let t = 0; t < U.n; t++) {
      if (state[t] < 0) continue;
      const i = state[t] >> 1, dx = M.x[i] - U.x[t], dy = M.y[i] - U.y[t];
      if (dx * dx + dy * dy > 45 * 45) continue;
      const v = [U.x[t] - 45, U.y[t] + 60, 1];
      for (let j = 0; j < 3; j++) { for (let k = 0; k < 3; k++) A[j][k] += v[j] * v[k]; bx[j] += v[j] * dx; by[j] += v[j] * dy; }
      n++;
    }
    if (n < 6) return IDENTITY;
    const hold = n * 260;
    const solve = (b, hx, hy) => {
      const m = A.map((r, i) => [...r, b[i]]);
      m[0][0] += hx; m[1][1] += hy; m[2][2] += n * 0.02;
      for (let i = 0; i < 3; i++) {
        let p = i;
        for (let j = i + 1; j < 3; j++) if (Math.abs(m[j][i]) > Math.abs(m[p][i])) p = j;
        [m[i], m[p]] = [m[p], m[i]];
        if (Math.abs(m[i][i]) < 1e-9) return [0, 0, 0];
        for (let j = 0; j < 3; j++) if (j !== i) { const f = m[j][i] / m[i][i]; for (let k = i; k < 4; k++) m[j][k] -= f * m[i][k]; }
      }
      return [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]];
    };
    const [p, q, r] = solve(bx, hold, hold), [s, t, u] = solve(by, hold * 4, hold);
    return { a: 1 + p, b: q, c: r - 45 * p + 60 * q, f: s, g: 1 + t, h: u - 45 * s + 60 * t };
  }

  /*
    The letter bent a little after the hand: every step of it is moved towards
    the ink that was laid on it and on its neighbours. A leg that spreads, or a
    bowl that is too small, is still that leg and that bowl; how far it is from
    the model is measured against the letter as it was before.
  */
  function flex(U, M, state) {
    const n = M.n, sx = new Float64Array(n), sy = new Float64Array(n), w = new Float64Array(n);
    for (let t = 0; t < U.n; t++) {
      if (state[t] < 0) continue;
      const i = state[t] >> 1, dx = U.x[t] - M.x[i], dy = U.y[t] - M.y[i];
      if (dx * dx + dy * dy > 70 * 70) continue;
      sx[i] += dx; sy[i] += dy; w[i]++;
    }
    const x = new Float64Array(n), y = new Float64Array(n), ux = new Float64Array(n), uy = new Float64Array(n);
    for (const e of M.strokes) {
      for (let i = e.from; i <= e.to; i++) {
        let a = 0, b = 0, c = 0.7;
        for (let j = Math.max(e.from, i - 9); j <= Math.min(e.to, i + 9); j++) { const k = BELL[Math.abs(i - j)]; a += k * sx[j]; b += k * sy[j]; c += k * w[j]; }
        x[i] = M.x[i] + a / c; y[i] = M.y[i] + b / c;
      }
      for (let i = e.from; i <= e.to; i++) {
        const j = Math.max(e.from, i - 1), k = Math.min(e.to, i + 1);
        // At a turn the way in and the way out are two directions: each step keeps to its own part.
        const a = M.part[j] === M.part[i] ? j : i, b = M.part[k] === M.part[i] ? k : i, d = hyp(x[b] - x[a], y[b] - y[a]);
        if (d > 1.5) { ux[i] = (x[b] - x[a]) / d; uy[i] = (y[b] - y[a]) / d; } else { ux[i] = M.ux[i]; uy[i] = M.uy[i]; }
      }
    }
    return { ...M, x, y, ux, uy, plain: M.plain || M };
  }
  const BELL = Array.from({ length: 10 }, (v, i) => Math.exp(-i * i / 32));

  // ── One way of writing it, against what was written ──────────────────────

  /*
    What it costs to squeeze or stretch the pen's path, and to lean it, before
    it is laid on the letter. With a letter that is nothing but height, like an
    i, nearly nothing is allowed: anything squeezed enough is an i.
  */
  function squeeze(m, M, frame) {
    const k = Math.log(Math.max(m.a, 1e-6) / Math.max(m.g, 1e-6)), lean = m.b / m.g;
    let c = (M.box.w < 30 ? 4 : 0.8) * k * k + 1.5 * lean * lean;
    // Between lines that are known, a letter has nearly the size it should have, and stands nearly where it should.
    if (frame) { const size = Math.log(Math.max(m.g, 1e-6)); c += 1.2 * size * size + Math.min(1, (m.h / 70) ** 2 * 0.8); }
    return c;
  }

  /** How much of the letter no step of the pen was laid on. */
  function bare(state, M) {
    const seen = new Uint8Array(M.n);
    for (const s of state) if (s >= 0) for (let j = Math.max(0, (s >> 1) - 2); j <= Math.min(M.n - 1, (s >> 1) + 2); j++) seen[j] = 1;
    let n = 0, all = 0;
    for (const p of M.parts) if (!p.back) for (let i = p.from; i <= p.to; i++) { all++; if (!seen[i]) n++; }
    return n / Math.max(all, 1);
  }

  /*
    The ink without the line on the way in, or without the tail on the way out:
    what comes before the first top of it, and after the last time it stands on
    the ground. For a first guess of the size only, so it matters little that
    it takes too much from some letters: the best guess is the one that counts.
  */
  function trimmed(body, head, tail) {
    const out = body.slice(), box = boxOf(body), slack = box.h * 0.12;
    if (tail) {
      const run = out[out.length - 1], low = Math.max(...run.map(q => q.y));
      let i = run.length - 1;
      while (i > 0 && run[i].y < low - slack * 0.4) i--;
      if (i > run.length * 0.4 && i < run.length - 1 && run[run.length - 1].x > run[i].x) out[out.length - 1] = run.slice(0, i + 1); else if (!head) return null;
    }
    if (head) {
      const run = out[0];
      let i = 0;
      while (i < run.length - 1 && run[i + 1].y <= run[i].y + 1e-9) i++;
      if (run[0].y - run[i].y > slack && i < run.length * 0.6) out[0] = run.slice(i); else return null;
    }
    return out;
  }

  /*
    The pen's path laid on the forms of a letter as well as it will go. Every
    form is tried in its proportions from several first guesses of the size,
    in long steps, which is quick; the best two of each form are then mended in
    short ones, unless another form is far better already.
  */
  function matches(body, forms, ch, frame) {
    const box = boxOf(body), cuts = [body];
    for (const [h, t] of [[0, 1], [1, 0], [1, 1]]) { const c = trimmed(body, h, t); if (c) cuts.push(c); }
    const boxes = cuts.map(boxOf);
    const lines = m => body.map(run => calm(run.map(q => move(m, q))));
    const lengths = body.reduce((sum, run) => sum + lengthOf(run), 0);
    const on = (m, form, way, grain) => {
      const M = steps(form, way, grain);
      // A line with no height would be blown up without end to be as high as a letter.
      if (!(lengths * Math.max(m.a, m.g) < 3 * M.length + 600)) return null;
      const U = chain(lines(m), grain);
      if (!U.n) return null;
      const L = lay(U, M);
      return { m, U, L, M, form, way, score: L.cost + 4 * bare(L.state, M) + squeeze(m, M, frame) };
    };
    const rough = [];
    forms.forEach((form, which) => {
      const own = [];
      for (const way of waysOf(ch, form.box)) {
        const target = steps(form, way, 2).box;
        const tries = boxes.map(b => byBox(b, target, true));
        tries.push(byBox(box, target, false));
        if (frame) tries.push({ a: 1, b: 0, c: (target.x0 + target.x1) / 2 - (box.x0 + box.x1) / 2, f: 0, g: 1, h: 0 });
        for (const m of tries) { const one = on(m, form, way, 2); if (one) own.push(Object.assign(one, { which })); }
      }
      own.sort((a, b) => a.score - b.score);
      rough.push(...own.slice(0, 2));
    });
    if (!rough.length) return [];
    const least = Math.min(...rough.map(q => q.score)), out = [];
    for (const r of rough) {
      if (r.score > least + 0.9) continue;
      let one = on(r.m, r.form, r.way, 1);
      if (!one) continue;
      one.which = r.which;
      for (let round = 0; round < 3; round++) {
        const m = after(one.m, mend(one.U, one.M, one.L.state)), k = m.a / m.g;
        // A letter stretched out of all proportion is another letter.
        if (!(m.a > 0 && m.g > 0) || k > 2.1 || k < 0.48 || Math.abs(m.b) > 0.75 * m.g) break;
        const two = on(m, r.form, r.way, 1);
        if (!two || two.score > one.score - 0.004) break;
        one = Object.assign(two, { which: r.which });
      }
      for (let round = 0; round < 2; round++) {
        const M = flex(one.U, one.M, one.L.state), L = lay(one.U, M);
        one = { ...one, M, L };
      }
      out.push(one);
    }
    return out;
  }

  /*
    What the laying says, as facts. The steps of the pen are gathered into
    runs, each a stretch of the letter gone through one way without a break.
  */
  function read(found) {
    const { U, L, M } = found;
    const runs = [];
    let before = 0, behind = 0;
    for (let t = 0; t < U.n; t++) {
      if (L.state[t] === -1) before++;
      if (L.state[t] === -2) behind++;
      if (L.state[t] < 0) continue;
      const i = L.state[t] >> 1, back = L.state[t] & 1, r = runs[runs.length - 1];
      const dx = U.x[t] - M.x[i], dy = U.y[t] - M.y[i], off = Math.sqrt(dx * dx + dy * dy);
      const on = r && r.back === back && r.stroke === U.stroke[t] && Math.abs(i - r.last) <= 3 && M.stroke[i] === M.stroke[r.last];
      if (on) { r.last = i; r.t1 = t; r.n++; r.off += off; } else runs.push({ back, stroke: U.stroke[t], first: i, last: i, t0: t, t1: t, n: 1, off });
    }
    const near = new Uint8Array(M.n), inked = new Uint8Array(M.n), along = new Uint8Array(M.n), against = new Uint8Array(M.n), when = new Float64Array(M.n).fill(-1);
    const P = M.plain || M;
    let sum = 0, bent = 0, stray = 0, n = 0;
    for (let t = 0; t < U.n; t++) {
      if (L.state[t] < 0) continue;
      const i = L.state[t] >> 1, dx = U.x[t] - M.x[i], dy = U.y[t] - M.y[i], d = Math.sqrt(dx * dx + dy * dy);
      n++;
      sum += (U.x[t] - P.x[i]) ** 2 + (U.y[t] - P.y[i]) ** 2;
      bent += d * d;
      if (d > NEAR) stray++;
      if (d > NEAR * 1.6) continue;
      for (let j = Math.max(0, i - 2); j <= Math.min(M.n - 1, i + 2); j++) {
        if (M.part[j] !== M.part[i]) continue;
        near[j] = 1;
        if (when[j] < 0) when[j] = t;
      }
    }
    // Which way the ink goes near a place on the letter, whatever part it was laid on: the way up a stem lies on the way down.
    for (let i = 0; i < M.n; i++) {
      for (let t = 0; t < U.n; t++) {
        const dx = U.x[t] - M.x[i], dy = U.y[t] - M.y[i];
        if (dx * dx + dy * dy > NEAR * NEAR * 0.8) continue;
        const c = U.ux[t] * M.ux[i] + U.uy[t] * M.uy[i];
        if (c > 0.45) along[i] = 1; else if (c < -0.45) against[i] = 1;
        if (c > 0.35 || c < -0.35) inked[i] = 1;
      }
    }
    const share = (list, p) => { let k = 0; for (let i = p.from; i <= p.to; i++) k += list[i]; return k / (p.to - p.from + 1); };
    const parts = M.parts.map(p => {
      const times = [];
      for (let i = p.from; i <= p.to; i++) if (when[i] >= 0) times.push(when[i]);
      // Laid on the way back that lies over it: then the time is when the pen went there the right way.
      if (!p.back && share(near, p) < 0.4 && share(along, p) > 0.4) {
        times.length = 0;
        for (let t = 0; t < U.n; t++) for (let i = p.from; i <= p.to; i += 3) if ((U.x[t] - M.x[i]) ** 2 + (U.y[t] - M.y[i]) ** 2 < NEAR * NEAR * 0.8 && U.ux[t] * M.ux[i] + U.uy[t] * M.uy[i] > 0.7) { times.push(t); break; }
      }
      times.sort((a, b) => a - b);
      return { ...p, forth: share(along, p), wrong: share(against, p), ink: share(inked, p), near: share(near, p), at: p.at, time: times.length ? times[times.length >> 2] : -1 };
    });
    // The same way over the same place, in another run: written over once more.
    const taken = new Int16Array(M.n * 2).fill(-1);
    let again = 0;
    runs.forEach((r, at) => {
      for (let t = r.t0; t <= r.t1; t++) {
        const q = L.state[t];
        if (q < 0) continue;
        if (taken[q] >= 0 && taken[q] !== at) again++; else taken[q] = at;
      }
    });
    let breaks = 0;
    for (let i = 1; i < runs.length; i++) if (runs[i].stroke === runs[i - 1].stroke && runs[i].n > 3 && runs[i - 1].n > 3 && (runs[i].back || runs[i - 1].back || Math.abs(runs[i].first - runs[i - 1].last) > 8)) breaks++;
    return { runs, parts, breaks, much: (n * STEP) / P.length, again: again / Math.max(n, 1), rms: Math.sqrt(sum / Math.max(n, 1)), bent: Math.sqrt(bent / Math.max(n, 1)), stray: stray / Math.max(n, 1), before: before * STEP, behind: behind * STEP, cost: L.cost };
  }

  // ── The verdict on one form ──────────────────────────────────────────────

  /*
    What is wrong, most telling first. A fault has a kind, how much it weighs
    and what it is about:

      start   the pen began somewhere else
      turn    a part was drawn the other way
      order   a part was taken before one that comes first
      lift    the pen was lifted in the middle of a stroke
      bar     a crossbar drawn from the right (nothing wrong for somebody
              left-handed)
      bars    a crossbar, or the roof of a 5, before what comes first; in
              what order the bars of an E come does not matter at all
      marks   the dots or the ring before the rest
      lost    a part, or a dot, is not there
      extra   there is a line, or a dot, too many
      shape   it does not look like the letter

    The first three are another way of writing the letter; lift, bar, bars and
    marks are small things about the right way.
  */
  function faults(found, facts, sorted, form, opt) {
    const { U, L, M } = found, { parts, runs } = facts;
    const out = [];
    const add = (kind, weight, more) => out.push(Object.assign({ kind, weight }, more));

    // Parts that are not there. The way back up a stem leaves no ink of its own.
    for (const p of parts) if (!p.back && p.length >= 14 && Math.max(p.ink, p.near) < 0.45) add('lost', 6, { part: p });

    // Backwards. A bar is a small matter, and none at all with the left hand.
    let turned = 0;
    for (const p of parts) {
      if (p.back || p.length < LONG || p.wrong < 0.5 || p.forth > 0.4) continue;
      if (p.bar) { if (!opt.left) add('bar', 1, { part: p }); continue; }
      add('turn', 5, { part: p }); turned++;
    }

    // Where it began. A ring may begin a little to either side: what counts is that it is up there.
    let t0 = 0;
    while (t0 < U.n - 1 && L.state[t0] < 0) t0++;
    const i0 = L.state[t0] >> 1, s0 = M.strokes[0], p0 = s0.parts[0], from = { x: U.x[0], y: U.y[0] }, at = { x: M.x[0], y: M.y[0] };
    const off = hyp(from.x - at.x, from.y - at.y);
    let began;
    if (facts.before > START) began = false;
    else if (s0.closed && s0.parts.length <= 2) {
      const n = s0.to - s0.from + 1, turn = ((i0 - s0.from) / n + 1) % 1;
      const gone = Math.min(turn, 1 - turn);
      began = M.stroke[i0] === 0 && (gone < 0.24 || off < START) && from.y < (M.box.y0 + M.box.y1) / 2;
    } else {
      const along = (i0 - s0.from) * STEP, bent = hyp(M.x[p0.to] - M.x[p0.from], M.y[p0.to] - M.y[p0.from]) < p0.length * 0.8;
      began = off < START || (M.stroke[i0] === 0 && !(L.state[t0] & 1) && along < (bent ? 48 : 58) && along < p0.length * (bent ? 0.5 : 0.4) && off < 66);
    }

    // The order the parts came in.
    const seen = parts.filter(p => !p.back && p.length >= 14 && p.time >= 0 && Math.max(p.near, p.forth) > 0.4);
    let swapped = null, early = null;
    for (let i = 0; i < seen.length; i++) {
      for (let j = i + 1; j < seen.length; j++) {
        const a = seen[i], b = seen[j];
        if (b.time >= a.time - 1 || (a.bar && b.bar)) continue;
        if (a.bar || b.bar) early = early || [a, b]; else swapped = swapped || [a, b];
      }
    }
    // `same`: without lifting the pen in between, so that it is the letter that was made backwards.
    if (swapped) add('order', 5, { first: swapped[0], then: swapped[1], same: U.stroke[swapped[0].time] === U.stroke[swapped[1].time] });
    else if (early) add('bars', 1.2, { first: early[0], then: early[1] });
    if (!began && !(early && !swapped && M.parts[M.part[i0]].bar)) add('start', swapped || turned ? 4 : 5, { from, at, off });

    // Lifted where the pen should have gone on: two strokes of the pen on one stroke of the letter.
    const main = runs.filter(r => r.n * STEP >= 14 && r.off / r.n < NEAR);
    let lifts = 0;
    for (let i = 1; i < main.length; i++) {
      const a = main[i - 1], b = main[i];
      if (a.stroke === b.stroke || M.stroke[a.last] !== M.stroke[b.first]) continue;
      if (lifts++ < 1) add('lift', 1.5, { part: M.parts[M.part[a.last]], next: M.parts[M.part[b.first]] });
    }

    // The dots and the ring.
    const want = form.strokes.filter(s => s.dot).length, have = sorted.marks.length;
    if (have < want) add('lost', 4, { mark: true, missing: want - have, want });
    if (have > want) add('extra', 4, { mark: true });
    if (want && have) {
      const lastBody = Math.max(...sorted.body.map(s => s.index)), firstMark = Math.min(...sorted.marks.map(s => s.index));
      if (firstMark < lastBody) add('marks', 1, { want });
    }

    // Ink that does not belong, or that went over the letter once more than it should.
    if (facts.stray > 0.16) add('extra', 3 + 6 * facts.stray, {});
    else if (facts.again > 0.22 || facts.much > (began ? 1.6 : 2.3) || (began && facts.much > 1.35 && facts.breaks > 3)) add('extra', 4, {});
    if (facts.much < 0.5) add('shape', 5, {});
    if (facts.rms > opt.loose || found.score > opt.unlike) add('shape', 4 + Math.max(0, facts.rms - opt.loose) / 4 + Math.max(0, found.score - opt.unlike), {});
    return out;
  }

  /** The ink in the letters' own units, if the lines it stands between are known. */
  const onLines = (ink, f) => ink.filter(s => s && s.length).map(s => s.map(q => (f ? { x: (q.x - (f.left || 0)) / f.unit, y: (q.y - f.base) / f.unit } : { x: q.x, y: q.y })));

  /** How well some ink fits each of some letters, on the scale of `score`: small is good. The dots are counted. */
  function look(ink, letters, opt = {}) {
    const own = onLines(ink, opt.frame), out = {};
    if (!own.length) return out;
    const kinds = [sort(own, false), sort(own, true)];
    for (const ch of letters) {
      const g = GL.glyph(ch, opt.style || GL.PLAIN);
      if (!g) continue;
      const dots = g.strokes.filter(s => s.dot).length, sorted = kinds[dots ? 1 : 0];
      const found = matches(sorted.body.map(s => s.pts), [g, ...g.also], ch, opt.frame);
      out[ch] = Math.min(9, ...found.map(q => q.score)) + (dots === sorted.marks.length ? 0 : 0.8);
    }
    return out;
  }

  // Another letter that fits this much better is the one that was written. Of 893 letters by grown-ups in the UJI
  // collection, written the right way and judged without any lines to go by, one in fifty would be turned down for it.
  const RIVAL = 0.4;

  const WAY = new Set(['start', 'turn', 'order']);
  const SMALL_FAULT = new Set(['lift', 'bar', 'bars', 'marks']);
  const NOT_IT = new Set(['shape', 'lost', 'extra']);

  /*
    How a letter was written.

      ink     the strokes, each a list of { x, y } (and t, which is not needed
              here), y growing downwards
      ch      the letter it was meant to be
      opt     frame: { base, unit, left } the line it stands on, the size of a
              unit and where the letter's room begins, in the ink's own
              measure; without it nothing is assumed of the size
              left: written with the left hand
              style: the style it is taught in
              loose, unlike: how far, on the whole, the ink may be from the
              letter, and how badly it may fit it
              rivals: other letters it is held up against (or scores, what
              look() says of them): with one of them fitting far better, it
              is not the letter that was asked for

    Gives { way, faults, rms, form, ... }. `way` is 'right', 'almost' (the right
    way, with a small thing to mend), 'other' (another way) or 'none' (not this
    letter, as far as can be seen). The faults are said in words by
    bokstaver-say.js.
  */
  function judge(ink, ch, opt = {}) {
    const g = GL.glyph(ch, opt.style || GL.PLAIN);
    if (!g) return null;
    const o = { loose: 21, unlike: 2, left: false, ...opt };
    const f = o.frame;
    const own = onLines(ink, f);
    if (!own.length) return { way: 'none', faults: [{ kind: 'shape', weight: 9 }], rms: 99, char: ch };
    const sorted = sort(own, g.strokes.some(s => s.dot));
    let best = null;
    const tried = [];
    for (const found of matches(sorted.body.map(q => q.pts), [g, ...g.also], ch, f)) {
      const facts = read(found), list = faults(found, facts, sorted, found.form, o);
      // The way that is taught is preferred while another is no better.
      const weight = list.reduce((sum, q) => sum + q.weight, 0) + facts.rms / 12 + facts.stray * 6 + (found.which ? 0.35 : 0);
      const one = { weight, list, facts, found, form: found.form, which: found.which };
      if (o.all) tried.push(one);
      if (!best || weight < best.weight) best = one;
    }
    if (!best) return { way: 'none', faults: [{ kind: 'shape', weight: 9 }], rms: 99, char: ch };
    // A t whose bar is still to come is a t that is not finished, however much it looks like an l.
    const missing = best.list.filter(q => NOT_IT.has(q.kind)), begun = missing.length > 0 && missing.every(q => q.kind === 'lost' && !q.mark);
    const mine = best.found.score;
    if (mine > 0.25 && !begun && (o.scores || o.rivals)) {
      const scores = o.scores || look(ink, o.rivals, opt);
      let rival = null;
      for (const r of Object.keys(scores)) {
        if (r !== ch && r.toLowerCase() !== ch.toLowerCase() && scores[r] < RIVAL * mine && scores[r] < mine - 0.15 && (!rival || scores[r] < scores[rival])) rival = r;
      }
      if (rival) best.list.push({ kind: 'shape', weight: 6, looks: rival });
    }
    const list = best.list.sort((a, b) => b.weight - a.weight);
    const has = set => list.some(q => set.has(q.kind));
    const way = has(NOT_IT) ? 'none' : has(WAY) ? 'other' : has(SMALL_FAULT) ? 'almost' : 'right';
    return {
      way, char: ch, faults: list, rms: best.facts.rms, stray: best.facts.stray, which: best.which, form: best.form, glyph: g,
      parts: best.facts.parts, runs: best.facts.runs, fit: best.found.m, zones: best.found.way, weight: best.weight, sorted, ink: own, laid: best.found, tried,
      // The small matter of a missing dot does not make the way unknown: it is told apart from a letter that is another one.
      onlyMarks: list.length > 0 && list.every(q => q.mark || SMALL_FAULT.has(q.kind)),
    };
  }

  // ── How it stands on the line ────────────────────────────────────────────

  /*
    Not the way it was written but how it came out: does it stand on the line,
    is it as high as it should be, does it lean as the others do, is the bowl
    closed. Needs the lines (opt.frame in judge). Gives the stars, 1 to 3, and
    everything that could be better, worst first, each with how bad it is: 1 is
    where it begins to show, 2 where anybody sees it.

    `hard` is for somebody who wants it stricter than that, below 1 for
    somebody who has just begun.
  */
  function neat(v, hard = 1) {
    if (!v || !v.laid || !v.form) return null;
    const m = v.fit, target = steps(v.form).box, box = boxOf(v.sorted.body.map(s => s.pts)), list = [];
    const add = (kind, bad, by) => { if (bad * hard >= 0.5) list.push({ kind, bad: bad * hard, by }); };
    // Where the letter's own baseline came to stand; with a tail the lowest ink says nothing of it.
    const mid = (box.x0 + box.x1) / 2, foot = target.y1 > 20 ? (0 - m.h - m.f * mid) / m.g : box.y1 - target.y1;
    const top = box.y0 - target.y0, size = (box.h || 1) / target.h;
    add(foot > 0 ? 'low' : 'high', Math.abs(foot) / 13, foot);
    if (target.y1 > 20 && box.y1 < target.y1 - 26) add('tail', (target.y1 - 26 - box.y1) / 16 + 0.8, box.y1);
    if (top > 0) add('small', top / 19, top); else add('tall', -top / 19, top);
    if (target.w >= 40) { const wide = Math.log((box.w / target.w) / size); add(wide > 0 ? 'wide' : 'narrow', Math.abs(wide) / 0.32, wide); }
    if (target.h >= 60) { const lean = m.b / m.a; add(lean > 0 ? 'leanright' : 'leanleft', Math.abs(lean) / 0.17, lean); }
    const gap = gapOf(v);
    if (gap !== null) add('open', gap / 17, gap);
    add('shape', (v.rms - 3) / 8, v.rms);
    list.sort((a, b) => b.bad - a.bad);
    const worst = list.length ? list[0].bad : 0;
    return { stars: worst < 1 ? 3 : worst < 1.9 ? 2 : 1, worst, list, foot, top, size, box };
  }

  /*
    How far a bowl is from being closed, or null if the letter has none: from
    where the pen began to the nearest it came again once it had gone round.
  */
  function gapOf(v) {
    const { U, L, M } = v.laid, s0 = M.strokes[0], p0 = s0.parts[0];
    if (p0.name !== 'rundeln') return null;
    const P = M.plain || M, x = U.x[0], y = U.y[0];
    // What the model itself leaves open there.
    let own = Infinity, least = Infinity;
    for (let i = p0.from + Math.floor((p0.to - p0.from) * 0.6); i <= s0.to; i++) own = Math.min(own, hyp(P.x[i] - P.x[0], P.y[i] - P.y[0]));
    let gone = false;
    for (let t = 1; t < U.n; t++) {
      const i = L.state[t] >> 1;
      if (L.state[t] >= 0 && i > p0.from + (p0.to - p0.from) * 0.6) gone = true;
      if (gone) least = Math.min(least, hyp(U.x[t] - x, U.y[t] - y));
    }
    return gone ? Math.max(0, least - own - 6) : null;
  }

  const api = { judge, look, neat, sort, steps, even, calm, lengthOf, move, STEP, WAY, SMALL_FAULT, NOT_IT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BK_JUDGE = api;
})(typeof window !== 'undefined' ? window : globalThis);

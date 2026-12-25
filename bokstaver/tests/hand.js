/* ==========================================================================
   A HAND FOR THE TESTS

   Writes the letters of bokstaver-glyphs.js as a hand would: larger or
   smaller, leaning, a little beside the lines, trembling, with corners cut.
   Everything comes from a seed, so a test that fails fails again.
   ========================================================================== */
'use strict';

const GL = require('../js/bokstaver-glyphs.js');

function random(seed) {
  let s = seed >>> 0 || 1;
  const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  next.of = (a, b) => a + (b - a) * next();
  return next;
}

/** The strokes of a form as lists of points, each { x, y }: what a perfect hand would write. */
const plain = form => form.strokes.map(s => s.points.map(q => ({ x: q.x, y: q.y })));

/*
  The strokes as this hand writes them, on a line at `base` with a small
  letter `unit` * 100 high. `calm` is 0 for a trembling hand and 1 for a
  steady one.
*/
function write(strokes, rnd, opt = {}) {
  const calm = opt.calm || 0, unit = opt.unit || 1.3, base = opt.base || 400, left = opt.left || 80, k = 1 - calm;
  const sx = 1 + k * rnd.of(-0.2, 0.25), sy = 1 + k * rnd.of(-0.18, 0.22), lean = k * rnd.of(-0.1, 0.22), turn = k * rnd.of(-0.06, 0.06);
  const dx = k * rnd.of(-14, 14), dy = k * rnd.of(-9, 9), c = Math.cos(turn), s = Math.sin(turn);
  // A slow tremble: a few waves, each of its own length.
  const waves = [0, 1, 2].map(() => ({ a: k * rnd.of(1, 3.2), b: k * rnd.of(1, 3.2), w: rnd.of(28, 120), p: rnd.of(0, 6.3), q: rnd.of(0, 6.3) }));
  let at = 0, clock = 0;
  return strokes.map(run => {
    const off = [k * rnd.of(-3, 3), k * rnd.of(-3, 3)];
    const long = GLlength(run), out = [];
    // The pen gives a point about every 3 units, more where it goes slowly.
    const step = 3.2;
    let gone = 0, i = 1, a = run[0];
    const put = q => {
      let x = q.x * sx + off[0], y = q.y * sy + off[1];
      for (const w of waves) { x += w.a * Math.sin((at + gone) / w.w * 6.28 + w.p); y += w.b * Math.sin((at + gone) / w.w * 6.28 + w.q); }
      x -= lean * y;
      const X = c * x - s * y + dx, Y = s * x + c * y + dy;
      out.push({ x: left + X * unit, y: base + Y * unit, t: clock });
      clock += 9;
    };
    put(a);
    if (long < 4) { put({ x: a.x + 1.5, y: a.y + 1 }); } else {
      let need = step;
      while (i < run.length) {
        const b = run[i], d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d < need) { need -= d; a = b; i++; continue; }
        a = { x: a.x + (b.x - a.x) * need / d, y: a.y + (b.y - a.y) * need / d };
        gone += step; need = step;
        put(a);
      }
      put(run[run.length - 1]);
    }
    at += gone + 40; clock += 180;
    // Corners are cut by a quick hand.
    const cut = calm ? 0 : 2;
    let soft = out;
    for (let r = 0; r < cut; r++) soft = soft.map((q, j) => (j && j < soft.length - 1 ? { x: (soft[j - 1].x + 2 * q.x + soft[j + 1].x) / 4, y: (soft[j - 1].y + 2 * q.y + soft[j + 1].y) / 4, t: q.t } : q));
    return soft;
  });
}
function GLlength(run) { let s = 0; for (let i = 1; i < run.length; i++) s += Math.hypot(run[i].x - run[i - 1].x, run[i].y - run[i - 1].y); return s; }

const frame = (opt = {}) => ({ base: opt.base || 400, unit: opt.unit || 1.3, left: opt.left || 80 });

module.exports = { random, plain, write, frame, GL };

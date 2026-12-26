/* ==========================================================================
   GRÖNSAKSLANDET: FRUIT, BERRIES, NUTS AND SEEDS, PAINTED

   Sixty-six pictures more, made as those of gronsaker-art.js are, and put
   beside them in GR_ART. They are in a file of their own only because two are
   easier to find one's way in than one of twice the length.

     A[id].draw()   the picture
     A[id].face     [x, y, size]: where two eyes and a smile are laid

   A nut or a seed is small and brown, whichever it is: what tells it from its
   likes, the shell, the kernel, the flower, the burr, is in the picture too.

   Pure. tests/test-art.js looks at how they are written, the part "drawings"
   of tests/test-ui.py at what is seen.
   ========================================================================== */
(function (root) {
  'use strict';

  const B = typeof module !== 'undefined' && module.exports ? require('./gronsaker-brush.js') : root.GR_BRUSH;
  const { C, tone, P, r1, oval, leafShape, frill, solid, flat, line, glint, dots, leaf, ball, put } = B;
  const A = {};

  // ══ Fruit with a core or a stone, citrus fruit, grapes and bananas ═══════
  {
    // ── Tones that C does not have ───────────────────────────────────────────
    const APPLE = ['#dd3239', '#a81d3a', '#f4735f'];      // the apple's red: cooler than the tomato's
    const CHEEK = ['#e3cf55', '#f0a14a'];                 // its yellow-green cheek, and where that goes over into the red
    const PEAR = ['#cfd052', '#9da531', '#eef0a0'];       // the pear's green-yellow
    const RUSSET = ['#dcc24f', '#e3b04c'];                // the blush on the pear: its edge and its middle
    const PLUM = ['#584a9c', '#372a6c', '#9a93d4'];       // the plum's blue-violet, its shadow, its bloom
    const PRUNE = ['#5f3854', '#351c36', '#ad84a4'];      // the prunes: the plum's violet gone dark and brown
    const FLESH = ['#f9b43c', '#e8912a', '#ffd77c'];      // the amber flesh of plum and apricot
    const PEACH = ['#ffc368', '#fb9a6a', '#f0716f'];      // the peach from its yellow side to its rose one
    const NECT = ['#cc2740', '#8f1737', '#f5a63c'];       // the nectarine's deep red, and its yellow
    const APRI = ['#fdab4a', '#e58128', '#f57f4e'];       // the apricot, its shadow and its blush
    const STONE = ['#a86c3d', '#7b4826', '#d29a66'];      // the stones
    const CLEM = ['#f9762b', '#d75316', '#ffae6b'];       // the clementine: redder than the orange
    const LEMON = ['#fcdc3a', '#e3b51f', '#fff3a0'];      // the lemon: no orange in it
    const PITH = ['#fff6dc', '#ecd9a8'];                  // the white of all citrus fruit
    const LIME = ['#6cb83c', '#448c35', '#a9db6c'];       // the lime's skin
    const GRAPEF = ['#fbc552', '#e59a3a', '#f79c6c'];     // the grapefruit's rind and its blush
    const RUBY = ['#ee5f62', '#d23f50', '#ff9a90'];       // its segments
    const POM = ['#dcdc6c', '#b3b745', '#f2f2ae'];        // the pomelo's skin
    const GRAPE = ['#bcd256', '#86a336', '#dcea8c'];      // the grapes
    const RAISIN = ['#75423c', '#4b2730', '#a56c5f'];     // the raisins: brown with some of the grape's red left in it
    const BOX = ['#4a93c4', '#2f6c9c', '#8fc4e4'];        // the box that they come in
    const BANAN = ['#fdd23e', '#e2a322', '#ffe988'];      // the bananas
    const KAKI = ['#f4661f', '#c94412', '#ffa04f'];       // the persimmon: redder than the pumpkin
    const COLLAR = ['#b5a55c', '#85763c', '#d6ca8e'];     // its dry collar

    // ── Helpers ──────────────────────────────────────────────────────────────
    const rad = a => a * Math.PI / 180;
    /** A path written as short as it can be: in steps from where it is, '-.5 3-2', and without letters that say the same again. */
    function brief(d) {
      const NEED = { M: 2, L: 2, Q: 4, C: 6, S: 4, A: 7, H: 1, V: 1 };
      let at = [0, 0], from = at, out = '', was = '';
      for (const [, c, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
        const U = c.toUpperCase(), v = (rest.match(/-?\d*\.?\d+/g) || []).map(Number);
        if (U === 'Z') { out += 'z'; at = from; was = ''; continue; }
        for (let i = 0; i < v.length; i += NEED[U]) {
          const axis = j => (U === 'H' ? 0 : U === 'V' ? 1 : U === 'A' ? (j < 5 ? -1 : j - 5) : j % 2);
          const step = v.slice(i, i + NEED[U]).map((n, j) => r1(n - (c === U && axis(j) >= 0 ? at[axis(j)] : 0)));
          const w = step.map((n, j) => { const t = String(n).replace(/^(-?)0\./, '$1.'); return j && t[0] !== '-' ? ' ' + t : t; }).join('');
          const l = out ? U.toLowerCase() : 'M';
          out += (l !== was || l === 'm' ? l : w[0] === '-' ? '' : ' ') + w; was = l;
          at = U === 'H' ? [at[0] + step[0], at[1]] : U === 'V' ? [at[0], at[1] + step[0]] : [at[0] + step[step.length - 2], at[1] + step[step.length - 1]];
          if (U === 'M') from = at;
        }
      }
      return out;
    }
    /** A soft outline through points [x, y, corner?]; `open`: a line that is not closed. */
    function soft(p, open) {
      const n = p.length, q = i => (open ? p[Math.max(0, Math.min(n - 1, i))] : p[(i + n) % n]);
      const arm = (i, s) => { const a = q(i), b = q(i - 1), c = q(i + 1); return a[2] ? P(a[0], a[1]) : P(a[0] + s * (c[0] - b[0]) / 6, a[1] + s * (c[1] - b[1]) / 6); };
      let d = `M${P(p[0][0], p[0][1])}`;
      // a curve that goes on the way the last one came needs only its second arm: S
      for (let i = 1; i <= (open ? n - 1 : n); i++) d += `${i > 1 && !q(i - 1)[2] ? 'S' : `C${arm(i - 1, 1)} `}${arm(i, -1)} ${P(q(i)[0], q(i)[1])}`;
      return d + (open ? '' : 'Z');
    }
    /** Points laid somewhere else: turned, scaled and moved. */
    const lay = (p, x, y, turn = 0, k = 1) => p.map(([u, v, c]) => [x + k * (u * Math.cos(rad(turn)) - v * Math.sin(rad(turn))), y + k * (u * Math.sin(rad(turn)) + v * Math.cos(rad(turn))), c]);
    /** A body whose skin has more than one colour: the paint first, then one clear shadow over all of it. */
    const skin = (d, colour, paint, shade, o = {}) => solid(d, [colour, colour], { off: [0, 0], inside: paint
      + flat(`M-40 -40H160V160H-40Z${d}`, shade, ` fill-rule="evenodd" opacity="${o.o || 0.4}" transform="translate(${(o.off || [-6, -5]).join(' ')})"`) + (o.over || '') });
    /** The point t of the way along a bent rib [x0, y0, bend x, bend y, x1, y1], and s to its right. */
    const along = ([a, b, c, d, e, f]) => (t, s = 0) => {
      const u = 1 - t, dx = u * (c - a) + t * (e - c), dy = u * (d - b) + t * (f - d), m = Math.hypot(dx, dy) || 1;
      return [u * u * a + 2 * u * t * c + t * t * e - dy / m * s, u * u * b + 2 * u * t * d + t * t * f + dx / m * s];
    };
    /** A leaf along a bent rib, w wide to each side at its widest, with a stalk before it (from 0 to `from`) and side veins. */
    function blad(rib, w, t, o = {}) {
      const q = along(rib), f = o.from || 0, g = u => f + (1 - f) * u, c = B.tone(t);
      const half = k => [[0.12, 0.5], [0.3, 0.92], [0.5, 1], [0.7, 0.8], [0.87, 0.42]].map(([u, v]) => q(g(u), k * w * v));
      const vein = [0.2, 0.42, 0.62].map(u => [1, -1].map(k => `M${P(...q(g(u)))}Q${P(...q(g(u + 0.12), k * w * 0.3))} ${P(...q(g(u + 0.2), k * w * 0.62))}`).join('')).join('');
      return (f ? line(`M${P(...q(0))}L${P(...q(f + 0.05))}`, o.stalk || c[1], 2.8) : '')
        + solid(soft([[...q(f), 1], ...half(-1), [...q(1), 1], ...half(1).reverse()]), t, { off: o.off || [-2.4, -2], inside: o.bare ? '' : line(vein, c[2], 1, ' opacity=".6"') })
        + line(soft([0, 0.3, 0.6, 0.9].map(u => q(g(u))), true), c[2], 1.5);
    }
    /** Where the walls between the n segments of a citrus fruit stand, in radians: a little unevenly. */
    const walls = (n, from = 0) => Array.from({ length: n + 1 }, (_, i) => rad(from + 360 / n * (i % n + [0, 0.09, -0.07, 0.05, -0.1][i % n % 5]) + (i === n ? 360 : 0)));
    /** The segments of a citrus fruit that is cut across: n of them, in a round of r. `some`: how many of them, where only a wedge is seen. */
    function segments(cx, cy, r, n, { from, gap = 1.6, core = 0.12, some = n } = {}) {
      const at = (a, m, s) => P(cx + m * Math.cos(a) - s * Math.sin(a), cy + m * Math.sin(a) + s * Math.cos(a)), w = walls(n, from);
      return w.slice(0, some).map((a, i) => {
        const b = w[i + 1], g = gap / 2, m = (a + b) / 2, e = (b - a) * 0.28;
        return `M${at(m, r * core + gap, 0)}L${at(a, r * 0.8, g)}Q${at(a, r * 0.98, g)} ${at(a + e, r, 0)}Q${at(m, r * 1.05, 0)} ${at(b - e, r, 0)}Q${at(b, r * 0.98, -g)} ${at(b, r * 0.8, -g)}Z`;
      }).join('');
    }
    /** The juice in them: two or three short strokes in each, pointing at the middle. */
    const juice = (cx, cy, r, n, { from, some = n } = {}) => { const w = walls(n, from); return w.slice(0, some).map((a, i) => [[0.32, 0.66, 0.8], [0.66, 0.74, 0.88], [0.5, 0.42, 0.54]].slice(0, i % 3 ? 3 : 2).map(([u, p, q]) => {
      const b = a + (w[i + 1] - a) * (i % 2 ? u : 1 - u), c = Math.cos(b), z = Math.sin(b);
      return `M${P(cx + r * p * c, cy + r * p * z)}L${P(cx + r * q * c, cy + r * q * z)}`;
    }).join('')).join(''); };
    /** Pores, strewn over an oval: the points where a line of no length is drawn. */
    const pores = (cx, cy, rx, ry, n, skip = () => false) => Array.from({ length: n }, (_, i) => {
      const m = Math.sqrt((i + 0.6) / n), a = i * 2.39996 + Math.sin(i * 7.3) * 0.25;
      return [cx + rx * m * Math.cos(a), cy + ry * m * Math.sin(a)];
    }).filter(([x, y]) => !skip(x, y)).map(([x, y]) => `M${P(x, y)}h.1`).join('');
    /** A band along a bent middle line [[x, y, half its width], …], from s0 to s1 of its width (-1 its left edge, 1 its right). */
    function band(p, s0 = -1, s1 = 1) {
      const side = s => p.map(([x, y, w], i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy); return [x - dy / m * w * s, y + dx / m * w * s, i === 0 || i === p.length - 1 ? 1 : 0]; });
      return soft([...side(s0), ...side(s1).reverse()]);
    }

    // ── Fruit with a core ────────────────────────────────────────────────────
    A.apple = { face: [54, 62, 1.15], draw: () => {
      const d = soft([[50, 31], [57, 26.5], [67, 23.5], [79, 25.5], [89.5, 34.5], [94, 48.5], [92, 64], [85.5, 78.5], [76, 89.5], [65, 95.5], [56.5, 95], [50, 92.5], [43.5, 95], [35, 95.5], [24, 89.5], [14.5, 78.5], [8, 64], [6, 48.5], [10.5, 34.5], [21, 25.5], [33, 23.5], [43, 26.5]]);
      // fine streaks from the hollow towards the foot, bent as the fruit is: u says on which side (-1 the left edge, 1 the right)
      const streaks = l => l.map(([u, t0, t1, w]) => band([[t0, 0], [(t0 + t1) / 2, w], [t1, 0]].map(([t, v]) => [50 + u * 44 * Math.sin(Math.PI * (0.16 + 0.72 * t)), 28 + 66 * t, v]))).join('');
      return skin(d, APPLE[0],
        flat(soft([[22, 18], [25, 32], [23.5, 46], [24, 60], [28, 73], [35, 85], [43, 100], [-9, 100], [-9, 18]]), CHEEK[1]) + flat(soft([[12, 18], [17.5, 33], [17, 47], [18, 61], [22, 74], [29, 86], [36, 100], [-9, 100], [-9, 18]]), CHEEK[0])
        + flat(streaks([[-0.44, 0.1, 0.42, 0.8], [-0.2, 0.13, 0.5, 0.8], [0.06, 0.14, 0.4, 0.7], [0.3, 0.12, 0.54, 0.8], [0.54, 0.08, 0.4, 0.8]]), APPLE[2], ' opacity=".75"'),
        '#8a0f34', { off: [-7, -6], o: 0.42, over: flat(soft([[27, 16, 1], [36, 30], [50, 37], [64, 30], [73, 16, 1]]), '#9c1c36') + flat(soft([[36, 16, 1], [42, 28], [50.6, 32.5], [59, 27.5], [65, 16, 1]]), '#74152f') })
        + glint('M17 43c1-6 4-10 9-12', 6.4, 0.55)
        + solid('M48.6 33C50 24 49 15 45 8Q48 4.6 52 4.6C56 13 56 23 53.5 33.5Q51 35 48.6 33Z', 'brown', { off: [-1.8, 0] })
        + blad([53.5, 20, 64, 6.6, 91, 7], 9.2, 'leaf');
    } };
    A.paron = { face: [42, 67, 1.05], draw: () => {
      const on = p => soft(lay(p, 47, 54, 13)), d = on([[2, -47], [10, -46], [15, -39], [16.5, -29], [19, -18], [25, -8], [32, 3], [35, 16], [32, 30], [23, 40], [11, 44], [3, 42.6], [-6, 45], [-18, 42], [-29, 33], [-34, 19], [-32, 4], [-24, -8], [-16, -19], [-13, -30], [-10, -41]]);
      return skin(d, PEAR[0],
        flat(on([[17, -46], [9, -26], [6, -8], [3, 10], [4, 26], [11, 40], [22, 50], [52, 40], [52, -20]]), RUSSET[0]) + flat(on([[24, -30], [17, -14], [14, 2], [13, 18], [17, 32], [26, 44], [52, 36], [50, -10]]), RUSSET[1])
        + line(pores(42, 66, 30, 26, 34, (x, y) => x < 28 && y < 62) + 'M55 22h.1M52 32h.1M60 34h.1M50 41h.1M58 45h.1', '#8f8a2c', 1.5, ' opacity=".6"'),
        '#8a6a10', { off: [-6, -4], o: 0.34 })
        + glint('M20 66c1-7 5-12 10-16', 6, 0.55)
        + solid('M57 13C60 8 63 5 67 3L71 7C67 9 64 12 62 16Z', 'brown', { off: [-1, -1] })
        + blad([66, 8, 80, 7, 93, 30], 8.6, 'leaf');
    } };

    // ── Fruit with a stone ───────────────────────────────────────────────────
    A.plommon = { face: [63.5, 47, 0.8], draw: () => {
      const d = soft(lay([[0, -39], [14, -37], [26, -27], [32, -11], [32, 7], [25, 25], [13, 36], [0, 39], [-14, 36], [-26, 25], [-32, 7], [-32, -11], [-25, -27], [-13, -37]], 61, 50, -12));
      return blad([52, 13.6, 38, 5, 11, 16], 9, 'leaf')
        + skin(d, PLUM[0], flat(soft([[33, 32], [40, 20], [53, 15], [58, 22], [51, 32], [46, 46], [41, 58], [32, 52]]), PLUM[2], ' opacity=".55"'), PLUM[1], { off: [-6, -5], o: 0.85, over: flat(band([[53, 9, 1], [68, 19, 1.6], [78, 36, 1.5], [80, 54, 1.1], [76, 72, 0.3]]), PLUM[1]) })
        + line('M54 14C53 9 54 6 57 3.5', C.brown[1], 3.6)
        + solid(oval(31, 71, 27.5, 24, 20), PLUM, { off: [-1.5, -1.5] }) + flat(oval(30.2, 70.2, 24.5, 21, 20), FLESH[0]) + flat(oval(29.6, 69.2, 20.4, 17, 20), FLESH[2])
        + flat(oval(31, 71, 15, 10.5, 30), FLESH[1]) + solid(B.leafShape(43.6, 78.6, 17, 62, 14.6, 0.45), STONE, { off: [-2, -2.2], inside: line('M43 78.6Q27 77 18 63', STONE[1], 1.3) + line('M23 66Q29 64 34 68', STONE[2], 2) });
    } };
    A.katrinplommon = { face: [39, 70, 0.84], draw: () => {
      // a plum that has shrunk: the same skin round less of it, in folds from the stalk to the tip. [middle, half its length and height, turn, 1 or -1: the other way round, how many of the folds are seen]
      const OUT = [[-1, 0.04], [-0.93, -0.34], [-0.7, -0.6], [-0.52, -0.84], [-0.16, -0.9], [0.1, -1.02], [0.48, -0.9], [0.68, -0.66], [0.92, -0.42], [1, 0], [0.9, 0.36], [0.72, 0.72], [0.36, 0.84], [0.06, 1], [-0.34, 0.92], [-0.62, 0.86], [-0.84, 0.5]];
      const FOLDS = [[[-0.92, -0.1, 0], [-0.62, -0.42, 1.2], [-0.2, -0.56, 1.6], [0.3, -0.6, 1.3], [0.74, -0.44, 0]], [[-0.8, 0.42, 0], [-0.44, 0.68, 1.4], [0, 0.6, 1.3], [0.42, 0.68, 1.5], [0.86, 0.34, 0]], [[-1, 0.1, 0.8], [-0.76, 0.12, 1.4], [-0.5, 0.02, 0]], [[0.5, 0.04, 0], [0.74, -0.06, 1.4], [1, 0.02, 0.8]], [[-0.1, -0.58, 0], [0.16, -0.78, 1.2], [0.52, -0.78, 0]], [[0.3, 0.7, 0], [0.5, 0.42, 1], [0.8, 0.24, 0]]];
      const prune = ([x, y, w, h, a, m, some]) => {
        const on = (p, v = 0) => lay(p.map(q => [q[0] * w * m, (q[1] + v) * h]), x, y, a), folds = v => brief(FOLDS.slice(0, some).map(f => band(on(f, v).map((q, i) => [q[0], q[1], f[i][2] * w / 26]))).join(''));
        const shine = (...p) => soft(lay(p.map(q => [q[0] * w, q[1] * h]), x, y, a), true);
        return solid(brief(soft(on(OUT))), PRUNE, { off: [-w * 0.1, -h * 0.16], inside: flat(folds(0.13), PRUNE[2]) + flat(folds(0), PRUNE[1]) })
          + glint(shine([-0.74, -0.38], [-0.58, -0.6], [-0.36, -0.74]) + (some > 4 ? shine([-0.16, -0.76], [-0.08, -0.79]) : ''), w * 0.085, 0.5);
      };
      const d = brief(soft(lay([[0, -27], [10, -25.6], [18, -18.6], [22, -7.6], [22, 5], [17, 17], [9, 25], [0, 27], [-10, 25], [-18, 17], [-22, 5], [-22, -7.6], [-17, -18.6], [-9, -25.6]], 66, 37, 10)));
      return blad([63, 13, 48, 4, 22, 15], 8.4, 'leaf')
        + skin(d, PLUM[0], flat(soft([[45, 31], [50, 18], [60, 14], [64, 19], [58, 29], [55, 43], [52, 53], [44, 47]]), PLUM[2], ' opacity=".55"'), PLUM[1], { off: [-4.4, -3.8], o: 0.85, over: flat(band([[70, 9, 0.8], [78, 18, 1.2], [82, 33, 1.1], [80, 49, 0.8], [75, 63, 0.2]]), PLUM[1]) })
        + line('M68 14C68 10 70 7 73 5', C.brown[1], 3.2)
        + [[18, 46, 14, 10.4, -28, 1, 3], [80, 78, 18.6, 15.6, 22, -1, 5], [38, 70, 34, 24, -7, 1, 6]].map(prune).join('');
    } };
    A.persika = { face: [38, 62, 1.15], draw: () => {
      const d = soft([[57, 22], [67, 17.5], [80, 21], [90.5, 32], [95.5, 48], [93.5, 65], [84, 81], [70, 92], [54, 96], [37, 94.5], [20.5, 86], [9.5, 72], [5, 55], [8, 38], [18.5, 25], [33, 18], [47, 17.5]]);
      return blad([54, 22, 30, 12, 6, 19], 5.8, 'deep', { bare: 1 })
        + skin(d, PEACH[0],
          flat(soft([[27, 10], [35, 25], [41, 41], [41, 58], [35, 74], [24, 87], [16, 104], [110, 104], [110, 10]]), PEACH[1]) + flat(soft([[45, 10], [52, 26], [57, 43], [56, 60], [49, 76], [38, 89], [31, 104], [110, 104], [110, 10]]), PEACH[2])
          + flat(oval(27, 41, 13, 9, -48), '#fff', ' opacity=".28"'),
          '#b0304f', { off: [-6, -5], o: 0.28, over: flat(band([[57, 18, 1.6], [64.5, 29, 2], [69, 45, 1.7], [68, 61, 1.1], [62, 75, 0.2]]), '#cb4a5f') })
        + solid('M54 26C53 19 54 13 57 8L62 10C60 15 59 20 60 26Q57 28 54 26Z', 'brown', { off: [-1, 0] })
        + blad([59, 16, 74, 1, 97, 15], 7, 'leaf', { bare: 1 });
    } };
    A.nektarin = { face: [33, 42, 0.85], draw: () => {
      const d = soft([[46, 11.5], [57, 8.5], [70, 13.5], [79, 26], [81, 42], [76, 58], [65, 70], [48, 76.5], [30, 74.5], [14.5, 65.5], [5.5, 50], [4.5, 34], [11.5, 20], [24, 11], [37, 9]]);
      return skin(d, NECT[0], flat(soft([[0, 40], [11, 42], [20, 48], [25, 57], [31, 64], [32, 76], [10, 80], [-4, 60]]), '#e45a3a') + flat(soft([[0, 47], [9, 48], [15, 53], [19, 61], [24, 67], [22, 78], [4, 78], [-6, 60]]), NECT[2]),
        '#7a0f30', { off: [-6, -5], o: 0.42, over: flat(band([[45, 10, 1.2], [54, 21, 1.7], [58.5, 37, 1.5], [56, 54, 0.9], [51, 64, 0.2]]), '#8f1737') })
        + solid('M43 17C42 12 43 7 46 3L51 5C49 9 48 13 49 18Q46 19.6 43 17Z', 'brown', { off: [-1, 0] })
        + glint('M14 35c1-8 5-13 11-16', 6, 0.7)
        + solid(oval(67, 68, 29.5, 27, -16), NECT, { off: [-1.6, -1.6] }) + flat(oval(66, 67, 26.6, 24, -16), '#fdc84a') + flat(oval(65.4, 66, 22, 19.4, -16), C.yellow[2])
        + flat(soft(Array.from({ length: 26 }, (_, i) => { const a = i * Math.PI / 13, m = i % 2 ? 13.6 : [16.2, 17.4, 15.8, 16.8][(i >> 1) % 4]; return [66 + m * Math.cos(a), 67 + m * 0.98 * Math.sin(a)]; })), '#e2433f') + solid(soft(lay([[0, -14, 1], [7, -9], [10, 0], [7, 9], [0, 13], [-7, 9], [-10, 0], [-7, -9]], 66.5, 67.5, 22)), STONE, { off: [-2.4, -2], inside: line('M64 58Q60 66 62 75M69 58Q65 68 67 78M74 62Q70 68 72 74', STONE[1], 1.6) });
    } };
    A.aprikos = { face: [34, 38, 0.9], draw: () => {
      const half = (x, y, rx, ry, t) => solid(oval(x, y, rx, ry, t), APRI, { off: [-1.6, -1.8] }) + flat(oval(x - 0.8, y - 0.8, rx - 2.4, ry - 2.4, t), FLESH[0]) + flat(oval(x - 1.4, y - 1.6, rx - 6, ry - 5.4, t), FLESH[2]);
      return blad([47, 14, 62, 5, 87, 16], 9.4, 'leaf')
        + skin(soft([[45, 14], [55, 11.5], [66, 17], [73, 29], [73.5, 43], [68, 57], [56, 67], [41, 70.5], [25, 67.5], [12, 58], [5, 44], [6.5, 29], [15, 17], [27, 10.5], [37, 11]]), APRI[0],
          flat(soft([[54, 0], [55, 16], [60, 30], [59, 46], [52, 60], [44, 80], [90, 80], [90, 0]]), APRI[2]), '#c4501c', { off: [-5, -4], o: 0.36, over: flat(band([[45, 11, 1.2], [52, 21, 1.6], [55.5, 36, 1.4], [53, 52, 0.9], [47, 63, 0.2]]), '#dc6a30') })
        + glint('M14 38c1-8 5-13 11-16', 5.4, 0.4) + line('M45 15C45 11 46 8 48 5.5', C.brown[1], 3.4)
        + half(76, 55, 21, 20, 14) + flat(oval(75, 54, 9.6, 8, 14), FLESH[1]) + flat(oval(76.2, 55.4, 7.6, 6, 14), FLESH[0])
        + half(52, 75, 27, 21.5, -8) + flat(oval(51, 74, 15.6, 11.6, -14), FLESH[1])
        + solid(soft(lay([[-14, 0.6], [-8, -7.4], [2, -9.4], [10, -6], [15, 0, 1], [10, 6.4], [1, 9.2], [-8, 7.6]], 51, 73.6, -14)), STONE, { off: [-2, -2.2], inside: line('M37 80Q51 81 66 69', STONE[1], 1.4) + line('M43 71Q48 67 54 67', STONE[2], 2.4) });
    } };

    // ── Citrus fruit ─────────────────────────────────────────────────────────
    /** Cut across: the rind, the white, the segments, their juice. */
    const cut = (x, y, r, rind, pulp, n, o = {}) => solid(oval(x, y, r), rind, { off: [-1.4, -1.6] }) + flat(oval(x - 0.6, y - 0.6, r * 0.9), PITH[0])
      + flat(segments(x - 0.6, y - 0.6, r * 0.8, n, o), pulp[0]) + line(juice(x - 0.6, y - 0.6, r * 0.8, n, o), pulp[2], 1.4);
    A.apelsin = { face: [34, 43, 0.82], draw: () => put(blad([44, 17, 62, 3, 88, 12], 9.5, 'deep')
      + solid(oval(40, 47, 36, 35.5), 'orange', { off: [-6, -5], inside: line(pores(38, 45, 32, 31, 40), C.orange[1], 1.5, ' opacity=".75"') })
      + flat(oval(43.5, 18, 7.4, 4.8), C.orange[1]) + solid(soft([[43, 11.6, 1], [44.6, 15.4], [50, 14.6, 1], [46.8, 18], [49, 22.4, 1], [44, 20.6], [40, 24, 1], [40.4, 19.4], [35.6, 17.4, 1], [40.4, 15.6]]), 'leaf', { off: [-0.8, -1] }) + flat(oval(43.6, 17.8, 1.7, 1.4), C.tan[0])
      + glint('M13 45c1-8 5-13 11-17', 6)
      + cut(67, 67, 28, C.orange, ['#fb9a2c', '', '#ffc877'], 10, { from: 8 }), 0, 1.8) };
    A.clementin = { face: [28, 30, 0.8], draw: () => {
      // the peel, opened like a flower and seen aslant: its white inside up, its orange outside along the edge
      const petals = (k, g) => oval(57.6, 72, 25 * k, 15.6 * k) + [[-5, 0.99], [46, 1.04], [95, 1], [143, 1.06], [189, 1], [231, 1], [313, 0.98]].map(([a, l]) => {
        const at = (b, m) => [57.6 + 41 * m * l * Math.cos(rad(a + b)), 72 + 25.4 * m * l * Math.sin(rad(a + b))];
        return soft([[57.6, 72, 1], at(-23 * g, 0.56), at(-17 * g, 0.84 * k), at(-1, k), at(16 * g, 0.86 * k), at(23 * g, 0.56)]);
      }).join('');
      return blad([33, 13, 50, 6, 74, 13], 8.4, 'leaf')
        + solid(soft([[32, 11], [45, 10], [56, 16], [62, 28], [59, 42], [47, 52], [32, 54.5], [16, 51.5], [5, 42], [2.5, 29], [8, 17], [19, 10.5]]), CLEM, { off: [-5, -4], inside: line(pores(29, 31, 27, 20, 18), CLEM[1], 1.4, ' opacity=".6"') }) + glint('M9.5 30c1-6 4-10 9-12', 5)
        + line('M31.6 13L33 8.6', C.leaf[1], 4)
        + flat(petals(1, 1), CLEM[0]) + flat(petals(0.88, 0.8), PITH[0], ' transform="translate(0 -.8)"') + flat(oval(60, 76, 24.5, 11), PITH[1])
        + solid(B.frill(57.8, 59, 23.6, 21.6, 9, 1.3, 8), ['#ff9c42', '#e8742a'], { off: [-3.6, -3.2], inside:
          line(Array.from({ length: 9 }, (_, i) => { const a = rad(8 + i * 40); return `M57 48.6Q${P(57 + 17 * Math.cos(a), 49.6 + 8.4 * Math.sin(a))} ${P(57.8 + 25 * Math.cos(a), 59 + 23 * Math.sin(a))}`; }).join(''), PITH[0], 1.7) + flat(oval(57, 48.6, 3.4, 2.4), PITH[0]) });
    } };
    A.citron = { face: [44, 42, 0.95], draw: () => {
      const d = soft(lay([[-46, 0], [-43.5, -5], [-38, -9], [-30, -18.5], [-17, -26], [0, -28.5], [17, -26], [30, -18.5], [38, -10], [44, -7], [49.5, -4.5], [52, 0], [49.5, 4.5], [44, 7], [38, 10], [30, 18.5], [17, 26], [0, 28.5], [-17, 26], [-30, 18.5], [-38, 9], [-43.5, 5]], 47, 42, -28));
      return blad([12, 62, 1.4, 78, 27, 95], 9, 'deep')
        + solid(d, LEMON, { off: [-5, -5], inside: line(pores(45, 40, 30, 22, 34), LEMON[1], 1.5, ' opacity=".8"') }) + glint('M20 43c3-8 9-14 16-17', 6, 0.7)
        + cut(70, 71, 25, LEMON, ['#fbe154', '', '#fff6b4'], 9, { from: 12 });
    } };
    A.lime = { face: [40, 36, 0.95], draw: () => {
      const d = soft(lay([[-42, 0], [-40, -4.4], [-34, -9], [-25, -20], [-10, -28], [7, -29], [22, -23], [33, -12], [37, 0], [33, 12], [22, 23], [7, 29], [-10, 28], [-25, 20], [-34, 9], [-40, 4.4]], 43, 35, 20));
      return solid(d, LIME, { off: [-5, -5], inside: line(pores(42, 34, 29, 23, 28), LIME[1], 1.4, ' opacity=".55"') }) + glint('M20 27c3-6 7-10 13-12', 6)
        + solid('M1.4 64.4A27.6 27.6 0 0 0 54.2 80.6Z', LIME, { off: [-1, -2.4] }) + flat('M4 64.8A24.6 24.6 0 0 0 51 79.2Z', PITH[0]) + flat(segments(27.6, 72.9, 20.6, 11, { from: 17, some: 5.5 }), '#c9e27c')
        + cut(71, 66, 27, LIME, ['#c9e27c', '', '#eef8c2'], 9, { from: 4 });
    } };
    A.grapefrukt = { face: [66, 23, 0.72], draw: () => {
      return skin(oval(63, 37, 34, 33), GRAPEF[0], flat(soft([[88, 0], [82, 14], [79, 30], [80, 46], [84, 60], [92, 74], [120, 60], [120, 10]]), GRAPEF[2]) + line(pores(62, 36, 30, 29, 34), GRAPEF[1], 1.4, ' opacity=".6"'), '#d2602a', { off: [-6, -5], o: 0.4 })
        + cut(42, 60, 38, GRAPEF, RUBY, 11, { from: 5, gap: 1.8 });
    } };
    A.pomelo = { face: [37, 44, 0.95], draw: () => {
      const wide = t => 43 * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * (0.8 + 0.32 * t), T = [0, 0.03, 0.1, 0.22, 0.38, 0.55, 0.72, 0.86, 0.96, 1], y = t => 10 + 84 * t;
      // the red net it is sold in: threads that wind round it from the knot, one half to the left and the other to the right
      const thread = (a, k) => { const p = []; for (let t = 0; t < 1; t += 0.14) { const b = a + k * 78 * t; if (Math.abs(b) < 96) p.push([46 + wide(t) * Math.sin(rad(Math.max(-90, Math.min(90, b)))), y(t)]); } return p.length > 2 ? soft(p, true) : ''; };
      return solid(soft([...T.slice(1).map(t => [46 + wide(t), y(t)]), ...T.slice(0, -1).reverse().map(t => [46 - wide(t), y(t)])]), POM, { off: [-7, -5], inside: glint('M13 50c2-8 5-13 10-19', 5.5, 0.6) + line([-150, -114, -78, -42, -6, 30, 66].map(a => thread(a, 1) + thread(-a, -1)).join(''), C.red[0], 1.4) })
        + solid('M38 2C42 5 43.4 7 43.4 12H49.6C49.6 7 51 5 56 3L51.4 .6L47 4L43 0Z', 'red', { off: [-1, 0] })
        + solid('M29 60C29 82 46 98 64.5 98C83 98 99 82 99 60Z', POM, { off: [-1, -2.4] }) + flat('M31.6 58.6C32.4 79 47.6 94 64 94C80.6 94 95.4 79 96.2 58.6Z', PITH[0])
        + flat(segments(64, 59, 23, 12, { from: 0, some: 6 }), '#f6dc7c') + line(juice(64, 59, 23, 12, { from: 0, some: 6 }), '#fff6d0', 1.4);
    } };

    // ── Grapes, bananas, persimmon ───────────────────────────────────────────
    A.vindruvor = { face: [57, 58, 0.8], draw: () => {
      // from the top downwards, so that each grape lies on the ones above it and keeps its light
      const rows = [[[45, 35, 9], [62, 33, 9.4], [79, 36, 8.8]], [[36, 46, 9], [54, 46, 9.6], [71.4, 46.5, 9.2], [88, 48, 8.6]], [[25, 56, 8.8], [44, 58, 9.6], [62.6, 59, 9.8], [80, 60, 9]], [[34, 69, 9], [53, 71, 9.6], [71, 72, 8.8]], [[44, 82, 9], [61.6, 83, 8.6]], [[53, 92.4, 6.8]]];
      const all = (l, k, u = 0, v = u) => l.map(([x, y, r]) => oval(x + u, y + v, r * k, r * k * 1.06)).join('');
      const on = p => lay(p, 41, 24, -84, 0.92), side = [[3, 6], [9, 8.4, 1], [12, 4.6], [18, 3, 1], [17.6, -3], [14, -7.6, 1], [20, -10, 1], [20.6, -15.6], [23, -22, 1], [16.4, -21.6], [12, -25, 1], [10.4, -21, 1], [9.6, -28, 1], [5.4, -30.6]];
      const rib = p => 'M41 24' + p.map(q => `L${P(...on([q])[0])}`).join('M41 24');
      return line('M60 34C61 26 60 16 63 7M60 23C68 24 75 26 79 31M60 24C54 26 50 28 47 32', C.brown[0], 3.4) + line('M55 4.4L71 7.6', C.brown[1], 5.4)
        + line('M61 16C70 6 88 5 93 14C95 22 85 25 83 18C83 14 88 13 89 16', C.leaf[0], 2)
        + flat(soft([[42, 32], [80, 34], [84, 56], [68, 76], [54, 90], [38, 74], [28, 56]]), '#6f9030')
        + rows.map(l => flat(all(l, 1), GRAPE[1]) + flat(all(l, 0.9, -0.8), GRAPE[0]) + flat(all(l, 0.5, 1.5, 2.2), GRAPE[2])).join('')
        + glint(rows.flat().map(([x, y, r]) => `M${P(x - r * 0.48, y - r * 0.3)}l${P(r * 0.22, -r * 0.24)}`).join(''), 2.8, 0.75)
        + line('M61 15C55 13 48 17 41 24', C.leaf[1], 2.6)
        + solid(soft(on([[0, 0, 1], ...side, [0, -38, 1], ...side.map(([x, y, c]) => [-x * 0.96, y + 1, c]).reverse()])), 'leaf', { off: [-2.2, -2.2], inside: line(rib([[0, -32], [18.6, -17.6], [-17.8, -16.6], [12, 1], [-11.4, 2]]), C.leaf[2], 1.5) });
    } };
    A.russin = { face: [36, 74, 0.66], draw: () => {
      // a raisin: a grape that has shrunk, so that its skin lies in folds. [middle, half its width and height, turn, how many of the folds are seen]
      const OUT = [[-1, 0.08], [-0.78, -0.62], [-0.36, -0.82], [0, -1], [0.42, -0.86], [0.84, -0.6], [1, 0], [0.8, 0.56], [0.36, 0.8], [0, 1], [-0.44, 0.84], [-0.86, 0.6]];
      const FOLDS = [[[-0.58, -0.4], [-0.2, -0.64], [0.2, -0.56], [0.62, -0.6]], [[-0.42, 0.7], [-0.08, 0.6], [0.3, 0.72], [0.62, 0.5]], [[-0.94, 0.06], [-0.7, -0.08], [-0.46, 0.02]], [[0.5, -0.2], [0.74, -0.12], [0.96, -0.2]], [[-0.78, 0.44], [-0.54, 0.32], [-0.3, 0.38]], [[0.32, 0.3], [0.56, 0.18], [0.82, 0.24]]];
      const raisin = ([x, y, w, h, a, some]) => {
        const on = (p, v = 0) => lay(p.map(q => [q[0] * w, (q[1] + v) * h]), x, y, a), folds = v => brief(FOLDS.slice(0, some).map(f => soft(on(f, v), true)).join(''));
        return solid(brief(soft(on(OUT))), RAISIN, { off: [-w * 0.13, -h * 0.17], inside: line(folds(0.12), RAISIN[2], w * 0.07) + line(folds(0), RAISIN[1], w * 0.08) }) + glint(soft(on([[-0.52, -0.6], [-0.3, -0.74]]), true), w * 0.13, 0.5);
      };
      // The box stands open behind them, with a bunch of grapes on its front.
      const box = p => lay(p, 60, 34, 9), heap = [[45, 11, 9.4, 7], [81, 16, 9, 7], [63, 11, 11, 8]].map(q => oval(...q, 9));
      return flat(heap.join(''), RAISIN[1]) + flat(heap.map((_, i) => oval([44, 80, 61.6][i], [10, 15, 9.8][i], [8, 7.6, 9.6][i], [5.6, 5.6, 6.6][i], 9)).join(''), RAISIN[0]) + line('M39 10L44 7.6L49 10M56 10L62 7L68 11M76 15L81 12.6L85 16', RAISIN[2], 1.3)
        + solid(soft(box([[-26, -20, 1], [26, -20, 1], [26, 48, 1], [-26, 48, 1]])), BOX, { off: [-4, -3], inside: flat(soft(box([[-30, -24, 1], [30, -24, 1], [30, -13, 1], [-30, -13, 1]])), BOX[2])
          + flat(box([[-10, 0], [0, 0], [10, 0], [-5, 8.6], [5, 8.6], [0, 17]]).map(([x, y]) => oval(x, y, 5.4)).join(''), GRAPE[2]) + flat(B.leafShape(63, 27, 76, 22, 7), C.pale[1]) })
        + [[81, 65, 14.4, 10.8, -18, 4], [15, 59, 11.4, 9, 20, 4], [68, 87, 14, 10.6, 8, 4], [36, 75, 23, 18, -8, 6], [91, 86, 8, 7, 30, 2]].map(raisin).join('');
    } };
    A.banan = { face: [43, 57, 0.6], draw: () => {
      // each along its bent middle line [x, y, half its width]: the side in the shade, the broad one, the one in the light; green at the stalk
      const one = p => {
        const [y, z] = p.slice(-2), [a, b, c] = p;
        return flat(band(p, -1, -0.2), BANAN[1]) + flat(band(p, 0.5, 1), BANAN[2]) + flat(band(p, -0.28, 0.56), BANAN[0])
          + flat(band([[a[0], a[1], 5], [b[0], b[1], 3.6], [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2, 0]]), C.pale[0])
          + flat(band([[(y[0] + 3 * z[0]) / 4, (y[1] + 3 * z[1]) / 4, z[2] * 1.25], z]), C.dark[0]);
      };
      return one([[60, 9, 4], [46, 17, 5.6], [29, 29, 9.6], [16, 46, 11.6], [12, 64, 10.6], [16, 79, 7], [22, 89, 2.8]])
        + one([[67, 9, 4], [68, 21, 5.6], [69, 36, 9.6], [73, 52, 11.4], [80, 66, 10], [89, 77, 6.4], [97, 84, 2.8]])
        + one([[63, 9, 4.4], [57, 21, 6], [46, 36, 10.4], [41, 54, 12.6], [44, 72, 11.6], [53, 86, 7.4], [62, 96, 3]])
        + solid(soft([[55, 13], [56, 7], [57, 2.5, 1], [69, 2.5, 1], [71, 7], [72, 13], [68, 16], [60, 16]]), 'pale', { off: [-2.4, 0] }) + flat(oval(63, 3.2, 6, 2), C.brown[0]);
    } };
    A.kaki = { face: [30, 65, 0.8], draw: () => {
      const d = soft([[44, 12], [60, 11.5], [76, 16.5], [88, 28], [92.5, 45], [88, 62], [75, 74.5], [56, 80.5], [38, 81], [19.5, 76.5], [7.5, 64.5], [3, 48], [6.5, 31], [16.5, 18.5], [30, 13]]);
      // the collar: four broad, dry, wavy lobes, seen aslant; they lie flat on the fruit
      const lobe = (a, m) => [48 + 33 * m * Math.cos(rad(a)), 33 + 18.5 * m * Math.sin(rad(a))], four = [[8, 1], [97, 1.06], [187, 1], [276, 0.9]];
      const collar = soft(four.flatMap(([a, m]) => [lobe(a - 34, 0.86 * m), lobe(a - 20, 1.02 * m), lobe(a - 6, 0.98 * m), lobe(a + 8, 1.08 * m), lobe(a + 24, 0.98 * m), lobe(a + 35, 0.82 * m), [...lobe(a + 45, 0.56), 1]]));
      const vein = four.map(([a, m]) => [-17, 1, 18].map(b => `M${P(...lobe(a + b * 0.8, 0.42))}L${P(...lobe(a + b, (b === 1 ? 0.84 : 0.72) * m))}`).join('')).join('');
      const star = Array.from({ length: 8 }, (_, i) => { const a = rad(i * 45 + 12), c = Math.cos(a), z = Math.sin(a); return B.leafShape(71 + 3.4 * c, 73.4 + 3.2 * z, 71 + 18 * c, 73.4 + 17 * z, 8.6, 0.62); }).join('');
      return solid(d, KAKI, { off: [-6, -6], inside: flat(collar, KAKI[1], ' transform="translate(2 3)"') })
        + glint('M10 52c0-7 2-11 5-14', 5.5, 0.7)
        + solid(collar, COLLAR, { off: [-1.4, -1.8], inside: line(vein, COLLAR[1], 1.1, ' opacity=".8"') }) + solid(oval(48, 31.6, 8, 5), COLLAR, { off: [-1, -1.6] }) + solid('M45 31V23Q48 21.4 51 23V31Q48 33 45 31Z', 'brown', { off: [-1.8, 0] })
        + solid(oval(72, 74, 25, 23.5), KAKI, { off: [-1.6, -1.8] }) + flat(oval(71.2, 73.2, 22, 20.5), '#ff9a35') + flat(star, '#ffd894') + line(star, '#f07d26', 0.9) + flat(oval(71, 73.4, 3.6), PITH[0]);
    } };

    // Every path up to here is written short, whoever made it.
    for (const a of Object.values(A)) { const draw = a.draw; a.draw = () => draw().replace(/ d="([^"]+)"/g, (_, d) => ` d="${brief(d)}"`); }
  }

  // ══ Melons, and fruit from warmer countries ══════════════════════════════
  {
    // ── Tones that C does not have ───────────────────────────────────────────
    const MELON = ['#ee4b4b', '#cf3440', '#ff8f80'];    // the watermelon's flesh, pinker than a tomato
    const CANARY = ['#fcd236', '#e3a81c', '#ffee9e'];   // the honeydew's skin
    const DEW = ['#ebf2b8', '#c9d78a', '#f8fadc'];      // its greenish white flesh
    const NET = ['#c8b85c', '#9c9140', '#f6ecca'];      // the netted melon: ochre green, and the cork of its net
    const CANTA = ['#fb9a48', '#e47a2b', '#ffc48a'];    // its flesh
    const FUZZ = ['#a3764a', '#785231', '#cda577'];     // the kiwi's skin, light enough for the soil
    const KIWI = ['#8dc63c', '#6ba52b', '#d2ec8c'];     // its flesh
    const MANGO = ['#f0693a', '#cc4630', '#ffa878'];    // the mango's sunny cheek
    const CUBE = ['#ffbe37', '#ea8d1c', '#ffdf83'];     // its flesh
    const PINE = ['#eba93a', '#cd882a', '#ffd67c'];     // the pineapple's rind
    const SEAM = '#a9641f';                             // the seams of the rind, and its eyes
    const BLADE = ['#3f8f73', '#296352', '#7dbd9d'];    // its stiff blue-green leaves
    const RUBY = ['#d4204f', '#8f1238', '#ff9db2'];     // the pomegranate's seeds
    const FIG = ['#69407f', '#452757', '#a583bb'];      // the fig's skin
    const NECK = '#9cb558';                             // the green of its neck
    const ROSE = ['#dd5468', '#b93650', '#f7a5a2'];     // its inside
    const DATE = ['#a65a26', '#733814', '#e39a56'];     // the dates
    const STONE = ['#cf9d68', '#8a5a30', '#edc798'];     // the stone of a date
    const PASSION = ['#67345f', '#441f41', '#a56f9b'];  // the passion fruit's skin
    const PAPAYA = ['#fb8a56', '#e2663a', '#ffb98e'];   // the papaya's flesh
    const LITCHI = ['#dd5268', '#ad2f4b', '#f79aa1'];   // the lychee's shell
    const PEELED = ['#fbf2ec', '#e2c9c6', '#ffffff'];   // its glassy white flesh
    const SEED = ['#7a3d22', '#4f2517'];                // and its shining stone
    const PALEHUSK = ['#f8e3b2', '#dcb670', '#fff3d3']; // the inside of an opened husk
    const TWIG = ['#e8ae3c', '#c07f1e', '#ffd98a'];     // the golden twig that dates hang on
    const HUSK = ['#ecc987', '#c99a55', '#fbe7bb'];     // the physalis's dry husk
    const DRAGON = ['#ec4b8b', '#c02a6c', '#ff9cc0'];   // the dragon fruit
    const STAR = ['#f7d03c', '#d9a01f', '#fdeb93'];     // the star fruit
    const PIP = '#2f2422';                              // black seeds

    // ── What several of them need ────────────────────────────────────────────
    /**
     * The same path written short: relative steps, a smooth curve as S where it goes on as the last one pointed, and
     * steps of a half in what is large, of a fifth in what is small. What is written in relative steps already stays as it is.
     */
    const tight = d => (/[a-y]/.test(d) ? d : d.match(/M[^M]*/g).map(part => {
      const n = part.match(/-?[\d.]+/g).map(Number), size = Math.max(...n) - Math.min(...n), wide = size > 44 && !part.includes('A') ? 2 : 5, r = v => Math.round(v * wide) / wide;
      const num = v => String(Math.round(v * 10) / 10).replace(/^(-?)0\./, '$1.'), row = a => a.map(num).reduce((t, v) => t + (t && v[0] !== '-' ? ' ' : '') + v, '');
      let x = 0, y = 0, px = 0, py = 0, was = '', out = '';
      for (const [, c, a] of part.matchAll(/([MLCQAZ])([^MLCQAZ]*)/g)) {
        if (c === 'Z') { out += 'z'; continue; }
        const v = (a.match(/-?[\d.]+/g) || []).map(Number), to = v.slice(-2).map(r);
        let k = c.toLowerCase(), w;
        if (c === 'M') { out += 'M' + row(to); [x, y] = [px, py] = to; was = ''; continue; }
        if (c === 'A') w = [...v.slice(0, 5), to[0] - x, to[1] - y];
        else w = [...v.slice(0, -2).map((q, i) => r(q) - (i % 2 ? y : x)), to[0] - x, to[1] - y];
        if (c === 'C' && Math.abs(w[0] - (x - px)) + Math.abs(w[1] - (y - py)) < 1.05 && (px !== x || py !== y)) { k = 's'; px = x + w[2]; py = y + w[3]; w = w.slice(2); }
        else if (c === 'C') { px = x + w[2]; py = y + w[3]; } else { px = to[0]; py = to[1]; }
        const t = row(w); out += (k === was ? (t[0] === '-' ? '' : ' ') : k) + t; was = k; [x, y] = to;
      }
      return out;
    }).join(''));
    const solid = (d, t, o) => B.solid(tight(d), t, o), flat = (d, c, more) => B.flat(tight(d), c, more), line = (d, c, w, more) => B.line(tight(d), c, w, more);
    const ball = (x, y, k, t, o) => solid(oval(x, y, k), t, o);
    /** Round marks of one size: [[x, y], …], and how wide they are. */
    const spots = (list, colour, w, more) => line(list.map(([x, y]) => `M${P(x, y)}h.1`).join(''), colour, w, more);
    const rad = a => a * Math.PI / 180;
    /** The same number between 0 and 1 every time for the same n: life's unevenness. */
    const odd = n => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
    /** A smooth outline through points; a third number 1 makes a corner. open: a line, not a body. */
    const soft = (p, open) => {
      const n = p.length, g = i => (open ? p[Math.max(0, Math.min(n - 1, i))] : p[(i + n) % n]);
      let d = `M${P(p[0][0], p[0][1])}`;
      for (let i = 0; i < (open ? n - 1 : n); i++) {
        const a = g(i - 1), b = g(i), c = g(i + 1), e = g(i + 2), k = b[2] ? 0 : 1 / 6, m = c[2] ? 0 : 1 / 6;
        d += `C${P(b[0] + (c[0] - a[0]) * k, b[1] + (c[1] - a[1]) * k)} ${P(c[0] - (e[0] - b[0]) * m, c[1] - (e[1] - b[1]) * m)} ${P(c[0], c[1])}`;
      }
      return d + (open ? '' : 'Z');
    };
    /** A straight-sided shape through points. */
    const poly = p => `M${p.map(q => P(q[0], q[1])).join('L')}Z`;
    /** Points moved, turned and scaled, so that the light still comes from the same side. */
    const at = (p, x, y, turn = 0, k = 1, ky = k) => { const c = Math.cos(rad(turn)), s = Math.sin(rad(turn)); return p.map(q => [x + q[0] * k * c - q[1] * ky * s, y + q[0] * k * s + q[1] * ky * c, q[2]]); };
    /** A body of several colours: they lie under the shadow, which is the outline without the outline moved. */
    const blushed = (pts, t, patches, dark, off = [-5, -4]) => solid(soft(pts), t, { off: [0, 0], inside: patches
      + flat('M-20 -20L120 -20L120 120L-20 120Z' + soft(at(pts, off[0], off[1])), dark, ' fill-rule="evenodd" opacity=".3"') });
    /** A place on a round body: longitude, latitude, how far its pole leans to us, how it is turned. The third number is how near it is. */
    const globe = (cx, cy, rx, ry, tilt = 0, turn = 0) => (lon, lat) => {
      const x = Math.cos(rad(lat)) * Math.sin(rad(lon)), y = Math.sin(rad(lat)), z = Math.cos(rad(lat)) * Math.cos(rad(lon));
      const v = y * Math.cos(rad(tilt)) - z * Math.sin(rad(tilt)), w = y * Math.sin(rad(tilt)) + z * Math.cos(rad(tilt));
      const [q] = at([[x * rx, -v * ry]], cx, cy, turn);
      return [q[0], q[1], w];
    };
    /** Seeds: [x, y, where the point looks, size]: each a loop that leaves its point and comes back to it. w: how thick. */
    const pips = (list, w = 1) => list.map(([x, y, a, k]) => { const [t, l, m] = at([[1.2, 0], [-1.7, 2.5 * w], [-1.7, -2.5 * w]], x, y, a, k), v = q => P(q[0] - t[0], q[1] - t[1]); return `M${P(t[0], t[1])}c${v(l)} ${v(m)} 0 0`; }).join('');
    /** A blade that bends: its foot, the bend, its tip. */
    const blade = (x0, y0, bx, by, x1, y1, w) => {
      const m = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / m * w / 2, ny = (x1 - x0) / m * w / 2;
      return `M${P(x0 + nx * .8, y0 + ny * .8)}Q${P(bx + nx * 1.5, by + ny * 1.5)} ${P(x1, y1)}Q${P(bx - nx * 1.5, by - ny * 1.5)} ${P(x0 - nx * .8, y0 - ny * .8)}Z`;
    };
    /** A fold: as a blade, but pointed at both its ends. */
    const leafBend = (x0, y0, bx, by, x1, y1, w) => { const m = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / m * w, ny = (x1 - x0) / m * w; return `M${P(x0, y0)}Q${P(bx + nx * .7, by + ny * .7)} ${P(x1, y1)}Q${P(bx - nx * .7, by - ny * .7)} ${P(x0, y0)}Z`; };

    // ── Melons ───────────────────────────────────────────────────────────────
    A.vattenmelon = { face: [44, 71, .7], draw: () => {
      const g = globe(60, 40, 37, 36, 24, 14), lat = [80, 62, 45, 28, 10, -9, -28, -48], pt = (l, b) => P(...g(l, b));
      // a stripe swells and narrows on its way down in soft waves, and its two sides do not do it at the same height
      const stripe = (lon, i) => {
        const edge = k => lat.map((b, j) => [lon + k * (j ? 6.4 + ((j + (k > 0 ? i : 0)) % 2 ? 3 : -2.6) + odd(i * 9 + j + k) * 1.4 : 2), b]);
        const wave = q => q.slice(1).map(([l, b], j) => { const m = (b + q[j][1]) / 2; return `C${pt(q[j][0], m)} ${pt(l, m)} ${pt(l, b)}`; }).join(''), a = edge(-1), z = edge(1).reverse();
        return `M${pt(...a[0])}${wave(a)}L${pt(...z[0])}${wave(z)}Z`; };
      const half = (r, c = 1.5) => { const q = at([[-r, 0], [-r + c, -c], [r - c, -c], [r, 0]], 43, 57, -11); return `M${P(...q[0])}Q${P(...at([[-r, -c]], 43, 57, -11)[0])} ${P(...q[1])}L${P(...q[2])}Q${P(...at([[r, -c]], 43, 57, -11)[0])} ${P(...q[3])}A${r} ${r} 0 0 1 ${P(...q[0])}Z`; };
      const s = [[14, 24], [38, 27], [62, 27.6], [87, 29], [111, 27.6], [136, 27], [163, 25], [9, 14.5], [170, 15], [52, 13.5], [128, 13.5]].map(([a, r]) => [43 + r * Math.cos(rad(a - 11)), 57 + r * Math.sin(rad(a - 11)), a + 169, 2.4]);
      return line('M69 9C69 6 71 4 75 3.6', C.leaf[1], 3.2)
        + solid(oval(60, 40, 37, 36, 14), 'leaf', { off: [-5, -4], inside: flat([-88, -56, -26, 4, 34, 64].map(stripe).join(''), C.deep[1]) })
        + glint('M33 27c2-5 5-9 9-11', 4.5)
        + flat(half(41), C.deep[1], ' transform="translate(.6 .8)"') + flat(half(40), C.deep[0]) + flat(half(37.4), C.lime[0]) + flat(half(35.4), C.white[0])
        + solid(half(32.6), MELON, { off: [-3.5, -3] }) + flat(pips(s), PIP); } };

    A.honungsmelon = { face: [40, 34, 1], draw: () => {
      const rib = b => soft([-88, -62, -32, 0, 32, 62, 88].map(l => at([[42.5 * Math.sin(rad(l)), -32 * b * Math.cos(rad(l))]], 45, 36, -20)[0]), 1);
      // the wedge stands on its rind; its upper edge dips where the seeds lie
      const w = p => soft(at(p, 57, 62.8, -14)), arc = (rx, ry, y = 0) => [[-rx, -5 + y], [-rx * .87, ry * .42], [-rx * .56, ry * .82], [0, ry], [rx * .56, ry * .82], [rx * .87, ry * .42], [rx, -5 + y]];
      const top = [[38, -9], [27, -7], [17, -2], [0, 1.5], [-17, -2], [-27, -7], [-37, -9]], slice = (rx, ry) => w([...arc(rx, ry), ...top.map(([x, y]) => [x * rx / 40, y])]);
      const row = [[-22, 0, 60], [-16.4, 5.4, 40], [-10.6, 3, 100], [-5.6, 9.4, 75], [0, 5, 95], [5.6, 9.6, 110], [10.8, 3.6, 84], [16.6, 5.4, 130], [22.6, .2, 115]].map(([x, y, a]) => [...at([[x, y]], 57, 62.8, -14)[0], a - 13]);
      return line('M84 20C87 17.6 88.6 15.6 89 13', C.tan[1], 4.4)
        + solid(oval(45, 36, 43.6, 32, -20), CANARY, { off: [-6, -5], inside: line([-.74, -.36, .04, .44, .8].map(rib).join(''), CANARY[1], 1.6, ' opacity=".55"') })
        + glint('M10 37c2-8 7-13 13-16', 5.5, .6)
        + solid(slice(42, 33.4), CANARY, { off: [-1.6, -2.4] }) + flat(slice(39.6, 29), DEW[1]) + flat(slice(38.8, 26.6), DEW[0])
        + flat(w([[-28, -6], [-25, 5], [-14, 12.4], [0, 14.6], [14, 12.4], [25, 5], [28, -6], [17, -2], [0, 1.5], [-17, -2]]), DEW[1])
        + flat(pips(row.map(([x, y, a]) => [x + .7, y + .8, a, 3.1])), '#a9b464') + flat(pips(row.map(([x, y, a]) => [x, y, a, 3])), C.straw[2]); } };

    A.natmelon = { face: [30, 37, .8], draw: () => {
      const g = globe(41, 41, 38, 37, 6, 14), pt = (i, j) => g(i * 21 + (j % 2 ? 10.5 : 0) + odd(i * 7 + j * 3) * 6 - 3, 79 - j * 12 + odd(i * 5 + j * 11) * 4 - 2);
      let net = '';
      for (let j = 0; j < 13; j++) { let on = 0; for (let i = -9; i < 10; i++) { const q = i & 1 ? pt((i + (j % 2 ? 1 : -1)) / 2, j + 1) : pt(i / 2, j); if (q[2] > -.1 && !(q[0] > 48 && q[1] > 50)) { net += (on ? 'L' : 'M') + P(q[0], q[1]); on = 1; } else on = 0; } }
      const ribs = [-62, -30, 2, 34, 64].map(l => { const e = k => [84, 50, 10, -30, -70].map(b => g(l + k, b)); return soft([...e(-4), ...e(4).reverse()]); }).join('');
      // the seeds sit in three double rows round the hollow
      const pip = d => pips([[8, 13], [31, 13.6], [54, 12.8], [96, 13.2], [120, 13.6], [143, 12.6], [160, 7.4], [186, 13], [208, 13.6], [232, 12.8], [254, 7], [276, 13.2], [299, 13.6], [324, 12.8], [28, 6.4], [342, 7], [112, 6.6]].map(([a, r], i) => [66 + d + r * 1.03 * Math.cos(rad(a)), 67 + d + r * Math.sin(rad(a)), a + 180 + odd(i) * 30 - 15, 2.7]));
      return line('M49 6.5C49 4.5 50 3 52 2.6', C.tan[1], 4)
        + solid(oval(41, 41, 38, 37), NET, { off: [-6, -5], inside: flat(ribs, NET[1], ' opacity=".6"') + line(net, NET[2], 1.3) })
        + glint('M12 33c2-8 7-14 13-17', 4.5, .45)
        + ball(66, 67, 30.5, NET, { off: [-1.6, -1.6] }) + flat(oval(65.6, 66.6, 28), C.lime[0]) + solid(oval(65.6, 66.6, 26.4), CANTA, { off: [-2.5, -2.2] })
        + flat(frill(66, 67, 17, 16.6, 9, 1), CANTA[1]) + flat(frill(66.4, 67.4, 9, 8.6, 6, 1, 20), '#c65f1f')
        + flat(pip(.7), '#b9591c') + flat(pip(0), C.straw[2]); } };

    A.kiwi = { face: [68, 33, .85], draw: () => {
      const hair = [];
      for (let i = 0; i < 60; i++) { const a = i * 137.5, r = Math.sqrt((i + .5) / 60) * .96, [[x, y]] = at([[37 * r * Math.cos(rad(a)), 30.5 * r * Math.sin(rad(a))]], 60, 38, 22); hair.push([x, y, 20 + odd(i) * 36 - 18]); }
      for (let i = 0; i < 36; i++) { const a = i * 10 + odd(i) * 8, [[x, y]] = at([[37.4 * Math.cos(rad(a)), 30.8 * Math.sin(rad(a))]], 60, 38, 22); hair.push([x - Math.cos(rad(a + 40)), y - Math.sin(rad(a + 40)), a + 22 + 30]); }
      const h = (k, o) => hair.filter((_, i) => i % 3 === k).map(([x, y, a]) => `M${P(x, y)}l${P(2.6 * Math.cos(rad(a)), 2.6 * Math.sin(rad(a)))}`).join('');
      const p = (a, r) => at([[31 * r * Math.cos(rad(a)), 28.5 * r * Math.sin(rad(a))]], 35, 67, 12)[0];
      const n = 26, rays = Array.from({ length: n }, (_, i) => { const a = i * 360 / n, q = [p(a - 1.4, .3), p(a - 2.6, .82 - odd(i) * .1), p(a + 2.6, .82 - odd(i) * .1), p(a + 1.4, .3)]; return poly(q); }).join('');
      const s = Array.from({ length: n }, (_, i) => { const a = (i + .5) * 360 / n, q = p(a, .5 + (i % 2) * .09 + odd(i + 4) * .04), o = p(a, 0); return [q[0], q[1], Math.atan2(o[1] - q[1], o[0] - q[0]) * 180 / Math.PI, 1.75]; });
      return solid(oval(60, 38, 37, 30.5, 22), FUZZ, { off: [-6, -5] })
        + line(h(0) + h(2), FUZZ[1], .9) + line(h(1), FUZZ[2], .9)
        + solid(oval(35, 67, 31, 28.5, 12), FUZZ, { off: [-1.6, -1.6] })
        + flat(oval(34.8, 66.8, 28.8, 26.4, 12), KIWI[1]) + flat(oval(34.4, 66.4, 27.8, 25.4, 12), KIWI[0])
        + flat(rays, KIWI[2], ' opacity=".8"') + flat(oval(35, 67, 11.4, 9.2, 12), KIWI[2]) + flat(oval(35, 67, 8.6, 6.4, 12), C.white[0])
        + flat(pips(s), PIP); } };

    A.mango = { face: [35, 37, .95], draw: () => {
      const m = [[4, 42], [7, 25], [19, 12], [37, 6], [56, 8], [73, 16], [86, 28], [92, 42], [88, 54], [76, 60], [62, 66], [44, 73], [24, 71], [9, 60]];
      // the cheek turned out: cubes that stand out from a dome, painted row by row from the back; [latitude, its longitudes, half as wide, half as high]
      const g = globe(65, 76, 27, 25, 30, -5), out = (p, k) => [65 + (p[0] - 65) * k, 76 + (p[1] - 76) * k], face = (l, b, a, c, k) => [[-a, c], [a, c], [a, -c], [-a, -c]].map(([u, v]) => out(g(l + u, b + v), k));
      const hull = p => { p = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]); const side = q => { const h = []; for (const c of q) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (c[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (c[0] - h[h.length - 2][0]) <= 0) h.pop(); h.push(c); } return h.slice(0, -1); }; return [...side(p), ...side([...p].reverse())]; };
      const rows = [[68, [-60, -2, 56], 21, 8], [40, [-74, -38, -1, 36, 72], 13.5, 9], [10, [-66, -33, 0, 33, 66], 12.4, 10]], join = c => ` stroke="${c}" stroke-width="1.6" stroke-linejoin="round"`;
      return line('M24 12C23 8.6 24 6 26 4.4', C.wood[1], 3.8)
        + blushed(m, MANGO, flat(soft([[108, 2], [84, 17], [70, 37], [44, 50], [22, 51], [-6, 62], [10, 100], [108, 90]]), '#f78f36') + flat(soft([[108, 14], [92, 26], [79, 45], [52, 60], [26, 62], [-2, 76], [20, 100], [108, 90]]), C.yellow[0]) + flat(soft([[108, 30], [92, 40], [84, 52], [70, 62], [60, 80], [108, 90]]), '#c3cf57'), '#8a2a1c', [-5, -5])
        + glint('M12 37c2-8 7-14 14-17', 5.5, .5)
        + solid(soft([[30, 74], [32, 86], [45, 95], [64, 98], [83, 95], [96, 85], [98.6, 71], [80, 78], [48, 80]]), MANGO, { off: [-3, -2.5] })
        + flat(soft([[33, 75], [38, 62], [50, 54], [66, 51], [82, 54], [93, 62], [96.6, 73], [89, 84], [78, 88], [62, 90], [46, 88], [36, 83]]), '#d9741a')
        + rows.map(([b, ls, a, c]) => flat(ls.map(l => poly(hull([...face(l, b, a, c, .96), ...face(l, b, a, c, 1.22)]))).join(''), CUBE[1], join(CUBE[1])) + flat(ls.map(l => poly(face(l, b, a, c, 1.22))).join(''), CUBE[0], join(CUBE[0]))
          + line(ls.map(l => face(l, b, a * .7, c * .66, 1.22)).map(u => `M${P(...u[3])}L${P(...u[0])}L${P(...u[1])}`).join(''), CUBE[2], 1.5)).join(''); } };

    A.ananas = { face: [48, 66, .9], draw: () => {
      const R = t => 33.5 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.3)), 1 / 2.2), H = 32.5;
      const s = (l, t) => [50 + R(t) * Math.sin(rad(l)), 65 + H * t + 5 * Math.cos(rad(l)) * (1 - Math.abs(t)) - 2];
      // the seams run round it both ways, and in every diamond between them is an eye under a pale edge
      const seam = k => [-4, -3, -2, -1, 0, 1, 2, 3].map(i => soft([-.98, -.5, 0, .5, .98].map(t => [i * 38 + 19 + k * t / .182 * 19, t]).filter(([l]) => l > -125 && l < 125).map(([l, t]) => s(Math.max(-90, Math.min(90, l)), Math.max(-1, Math.min(1, t)))), 1)).join('');
      const eyes = []; for (let j = -4; j <= 4; j++) for (let i = -2; i <= 2; i++) { const l = i * 38 + (j % 2 ? 19 : 0); if (Math.abs(l) < 77) eyes.push([...s(l, j * .182), Math.cos(rad(l))]); }
      const eye = (d, w, h) => eyes.map(([x, y, c]) => `M${P(x - w * c, y + d + h)}l${P(w * c, -h)} ${P(w * c, h)}`).join('');
      const body = soft([-1, -.93, -.75, -.4, 0, .4, .75, .93, 1].flatMap(t => [[50 - R(t), 65 + H * t]]).concat([.93, .75, .4, 0, -.4, -.75, -.93].map(t => [50 + R(t), 65 + H * t])));
      const back = [[42, 37, 30, 33, 19, 37, 8], [58, 37, 70, 33, 81, 37, 8], [44, 36, 32, 27, 20, 22, 9], [56, 36, 68, 27, 80, 21, 9], [46, 34, 37, 18, 29, 7, 9], [54, 34, 63, 18, 71, 7, 9], [50, 34, 50, 16, 50, 0, 10]];
      const front = [[45, 40, 35, 37, 27, 41, 8], [55, 40, 65, 37, 73, 41, 8], [46, 39, 38, 30, 29, 27, 9], [54, 39, 62, 30, 71, 27, 9], [47, 39, 43, 26, 38, 16, 9], [53, 39, 57, 26, 62, 15, 9], [50, 40, 50, 30, 51, 19, 10]];
      return put([[back[0], back[1], back[4], back[5]], [back[2], back[3], back[6]], [front[0], front[1], front[4], front[5]], [front[2], front[3], front[6]]].map(l => solid(l.map(([a, b, c, d, e, f, w]) => blade(50 + (a - 50) * 1.2, b, 50 + (c - 50) * 1.2, d, 50 + (e - 50) * 1.2, f, w * 1.2)).join(''), BLADE, { off: [-1.6, -.6] })).join('') + line('M46 31L40.4 20M50 32L50.6 23M54 31L59.4 20M41 33L33 28.6M59 33L67 28.6', BLADE[2], 1.2)
        + solid(body, PINE, { off: [-7, -4], inside: line(seam(1) + seam(-1), SEAM, 1.2) + flat(eyes.map(([x, y, c]) => `M${P(x - 4.4 * c - .5, y - .4)}l${P(4.4 * c, -3.4)} ${P(4.4 * c, 3.4)} ${P(-4.4 * c, 3.4)}z`).join(''), PINE[2], ' opacity=".75"') + line(eye(-.4, 1.7, 1.7), SEAM, 1.6) }), 3.7, -2, 4); } };

    A.granatapple = { face: [25, 56, .72], draw: () => {
      const b = [[20, 28], [30, 23.4], [34, 17], [42, 15.6], [50, 16.6], [55, 22], [66, 25], [78, 33], [87, 48], [87, 65], [78, 80], [62, 91], [44, 93], [24, 87], [9, 73], [4, 55], [10, 37]];
      // where the peel is broken away: its torn edge, and three chambers of seeds between pale skins
      const torn = [[50, 36], [57, 33.4], [63, 36.4], [71, 35], [77, 41.6], [82, 45], [81.4, 55], [84, 63], [78.6, 71], [76, 79], [67, 80.6], [59, 85], [52, 79.4], [45, 76], [44, 67], [40, 59], [44.4, 51], [44, 42]];
      const rooms = [[[50.4, 39.4], [60, 38.6], [63.4, 45], [61, 54], [59, 60], [51, 62], [45.6, 59], [48, 50]], [[68, 40], [75, 44], [78.6, 52], [80, 62], [74, 64.6], [64.4, 60], [65.6, 52]], [[48.4, 67], [60, 64.4], [72, 69], [74, 73.6], [66, 77], [58, 80.6], [50, 75]]];
      const inside = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
      const q = []; for (let j = 0; j < 9; j++) for (let i = 0; i < 8; i++) { const x = 43 + i * 5.9 + (j % 2) * 2.9 + odd(i * 3 + j * 17) - .5, y = 40 + j * 5 + odd(i * 11 + j) - .5; if (rooms.some(r => inside(x, y, r))) q.push([x, y, 60 + odd(i + j * 9) * 60]); }
      const more = [[78, 92, 20], [90, 85, -40], [91, 94.6, 70]], grain = (l, dx, w, colour) => line(l.map(([x, y, a]) => `M${P(x + dx - .8 * Math.cos(rad(a)), y + dx - .8 * Math.sin(rad(a)))}l${P(1.6 * Math.cos(rad(a)), 1.6 * Math.sin(rad(a)))}`).join(''), colour, w);
      return solid('M29 27C33 21 32 13 27 5C32 6 35 8 37 11C38 7 40 4 43 2C45 5 46 8 47 11C50 8 54 6 59 6C54 13 53 21 56 27C48 33 37 33 29 27Z', 'crimson', { off: [-2.5, -2], inside: flat('M35 28C38 20 37 15 37 11C42 14 43 14 47 11C46 17 47 22 49 28Z', C.crimson[1], ' opacity=".55"') })
        + solid(soft(b), 'crimson', { off: [-6, -5], inside: flat(soft([[4, 44], [18, 30], [32, 28], [20, 44], [16, 66], [24, 84], [8, 80]]), C.red[0], ' opacity=".55"') })
        + glint('M13 49c1-7 5-13 10-16', 5)
        + flat(soft(torn), C.straw[1]) + flat(soft(torn), C.white[0], ' transform="translate(-.9 -.9)"') + flat(rooms.map(r => soft(r)).join(''), RUBY[1], ` stroke="${RUBY[1]}" stroke-width="3.6" stroke-linejoin="round"`)
        + grain(q, 0, 5.2, RUBY[0]) + spots(q.map(([x, y]) => [x - 1, y - 1]), RUBY[2], 1.9)
        + grain(more, 0, 8.4, RUBY[1]) + grain(more, -.6, 7, RUBY[0]) + spots(more.map(([x, y]) => [x - 1.9, y - 1.9]), RUBY[2], 2.8); } };

    A.fikon = { face: [26.5, 63, .68], draw: () => {
      const f = [[-4, -46, 1], [4, -46, 1], [6, -34], [14, -21], [27, -4], [33, 16], [26, 34], [10, 42], [-10, 42], [-26, 34], [-33, 16], [-27, -4], [-14, -21], [-6, -34]];
      const w = at(f, 37, 50, -8, 1.02), h = at(f, 69, 61, 14, .84), scale = (k, dy = 0) => at(f, 69 - dy * .24, 61 + dy, 14, .84 * k);
      const rib = u => soft(at([[u * .5, -14], [u * .86, 0], [u, 18], [u * .8, 36]], 37, 50, -8, 1.02), 1);
      const s = []; for (let i = 0; i < 54; i++) { const a = i * 137.5, r = Math.sqrt((i + 4) / 62) * .92; const [[x, y]] = at([[21 * r * Math.cos(rad(a)), 13 + (Math.sin(rad(a)) < 0 ? 30 : 21) * r * Math.sin(rad(a))]], 69, 61, 14, .84); s.push([x, y, a, .8]); }
      return line('M31.6 6L31 3.4M81.4 23.4L82.2 21', C.brown[0], 5) + solid(soft(w), FIG, { inside: flat(soft(at([[-14, -52], [14, -52], [12, -33], [5, -29], [0, -31], [-5, -28], [-12, -33]], 37, 50, -8, 1.02)), NECK) + flat([[-10, -8], [-6, -18], [-2.6, 2], [1.4, -14], [5, -4], [9, -16], [12.6, -6]].map(([u, e]) => soft(at([[u * .5, -36, 1], [u * .9 - 1, e - 9], [u * 1.35, e, 1], [u * .9 + 1.6, e - 9]], 37, 50, -8, 1.02))).join(''), NECK) + line([-14, 5, 25].map(rib).join(''), FIG[2], 1.2, ' opacity=".55"') })
        + glint('M12 60c0-7 3-13 7-17', 5, .4)
        + solid(soft(h), FIG, { off: [-1.6, -1.4], inside: flat(soft(at([[-14, -50], [14, -50], [12, -30], [-12, -30]], 69, 61, 14, .84)), NECK) })
        + flat(soft(scale(.91, .4)), C.white[0]) + flat(soft(at([[0, -27], [8, -17], [19, 0], [23, 16], [17, 29], [0, 34], [-17, 29], [-23, 16], [-19, 0], [-8, -17]], 69, 61, 14, .84)), ROSE[2])
        + flat(soft(at([[0, -21], [7, -12], [16, 2], [19.5, 16], [14, 26], [0, 30], [-14, 26], [-19.5, 16], [-16, 2], [-7, -12]], 69, 61, 14, .84)), ROSE[0]) + flat(soft(at([[0, 0], [5, 9], [3, 20], [-3, 20], [-5, 9]], 69, 61, 14, .84)), ROSE[1])
        + flat(pips(s), C.straw[2]); } };

    A.dadlar = { face: [22.5, 52, .55], draw: () => {
      const d = [[0, -23], [7, -21.4], [12, -11], [13, 4], [9.6, 18], [0, 24], [-9.6, 18], [-13, 4], [-12, -11], [-7, -21.4]];
      const date = (x, y, a, k) => { const e = p => soft(at(p, x, y, a, k), 1);
        return solid(soft(at(d, x, y, a, k)), DATE, { off: [-4, -3], inside: line([[[4, -18], [6, -6], [5, 8], [6, 17]], [[-3, -16], [-2, -8], [-4, 2]], [[-1, 6], [0, 13], [-2, 20]], [[9.5, -10], [10, 0], [9, 9]]].map(e).join(''), DATE[1], 1.5) })
          + line(e([[-8, -11], [-9, -3], [-8.6, 5]]), DATE[2], 3.2) + line(e([[1, -10], [1.6, -2]]), DATE[2], 1.8)
          + solid(soft(at([[-4.6, -21], [-2.6, -24.6], [2.6, -24.6], [4.6, -21], [2, -19.4], [0, -20.6], [-2, -19.4]], x, y, a, k)), HUSK, { off: [-.8, -.8] }); };
      // the palm leaf: a rib, and on both sides of it narrow blades that point forward
      const r = [[5, 78], [8, 4], [95, 9]], b = (t, i) => (1 - t) * (1 - t) * r[0][i] + 2 * t * (1 - t) * r[1][i] + t * t * r[2][i], blades = k => { let s = ''; for (let i = k > 0 ? 6 : 1; i < 12; i++) { const t = .16 + i * .07, x = b(t, 0), y = b(t, 1), a = Math.atan2(b(t + .02, 1) - y, b(t + .02, 0) - x) + k * .62, l = 27 - Math.abs(t - .5) * 22 + odd(i) * 2; s += leafShape(x, y, Math.max(1, x + l * Math.cos(a)), Math.max(1, y + l * Math.sin(a)), 5, .5); } return s; };
      const half = (k, ky) => soft(at(d, 52, 80, 80, 1.16 * k, 1.24 * ky));
      return flat(blades(1), C.deep[0]) + flat(blades(-1), C.leaf[0]) + line('M9 48C13 24 38 9 93 9', C.leaf[2], 1.6)
        + line('M58 2C55 7 52 11 50 16M50 15C44 16 39 17 35.4 22M50 15C57 14 62 17 65 23M50 15L50.4 21', TWIG[1], 3.4) + line('M57.4 2C54.4 7 51.4 11 49.4 15M49.4 14.6C43.4 15.6 38.4 16.6 34.8 21.6M49.4 14.6C56.4 13.6 61.4 16.6 64.4 22.4M49.4 14.6L49.8 20', TWIG[0], 2)
        + date(52, 45, -4, 1.12) + date(78, 49, -27, 1.2) + date(24, 49, 21, 1.22)
        + solid(half(1, 1), DATE, { off: [-1.6, -2] }) + flat(half(.87, .91), '#e6a45c') + flat(leafShape(28.6, 85.6, 77.4, 75.4, 17, .46), '#b0622a')
        + solid(leafShape(33, 84.4, 73, 76.4, 10.6, .44), STONE, { off: [-1.4, -1.6], inside: line('M38 82L66 76.6', STONE[1], 1.3) }); } };

    A.passionsfrukt = { face: [31, 35, .85], draw: () => {
      // the half is a cup that leans towards us: an oval opening, and below it the outside
      const s = []; for (let i = 0; i < 17; i++) { const a = i * 137.5 + 20, r = Math.sqrt((i + .6) / 17) * .84; s.push([62 + 23.5 * r * Math.cos(rad(a)), 64 + 17 * r * Math.sin(rad(a)), a + 180, 2.8]); }
      const o = (rx, ry, d = 0) => oval(62 - d, 64 - d, rx, ry, -6);
      // the wrinkles: shallow folds that follow the roundness, each with a lighter lip
      const folds = [[42, 8, 26, 9, 21, 21, 2.6], [46, 8, 42, 14, 44, 22, 2.6], [51, 9, 60, 17, 60, 32, 2.6], [8, 46, 9, 60, 21, 65, 2.8], [34, 13, 30, 18, 31, 24, 2]];
      return line('M46 9C47 6 50 4 53 3.6', C.wood[1], 3.6)
        + solid(oval(37, 39, 33.5, 33), PASSION, { off: [-6, -5], inside: flat(folds.map(f => leafBend(f[0] - .4, f[1] + 1.2, f[2] - .4, f[3] + 1.2, f[4] - .4, f[5] + 1.2, f[6])).join(''), PASSION[2], ' opacity=".55"') + flat(folds.map(f => leafBend(...f)).join(''), PASSION[1]) })
        + glint('M12 41c0-6 2-10 5-13', 4.6, .42)
        + solid('M27.6 67.6C28.4 85 42 97 62 97C82 97 96 81 96.4 60.4C80 40 40 44 27.6 67.6Z', PASSION, { off: [-5, -3] })
        + flat(o(34.6, 26.2), PASSION[2]) + flat(o(33, 24.8, .2), '#f3d9dc') + flat(o(30.6, 22.8, .3), C.white[0]) + flat(frill(62, 64.2, 25.6, 18.6, 12, 1.2), C.amber[1]) + flat(frill(61.8, 64.6, 24.6, 17.4, 12, 1.2), C.yellow[0])
        + spots(s, C.amber[0], 7.6, ' opacity=".6"') + flat(pips(s), PIP) + spots(s.map(([x, y]) => [x - 1.7, y - 1.5]), '#fff', 1.4, ' opacity=".9"'); } };

    A.papaya = { face: [19, 51, .55], draw: () => {
      const p = [[0, -50], [9, -47], [14, -36], [18, -20], [26, -2], [30, 16], [27, 34], [15, 46], [0, 50], [-15, 46], [-27, 34], [-30, 16], [-26, -2], [-18, -20], [-14, -36], [-9, -47]];
      const w = at(p, 40.6, 41, 38, .92), h = q => soft(at(q, 61.6, 57.6, 44, .92));
      const hol = [[0, -26], [6, -14], [13, 2], [16, 16], [11, 29], [0, 34], [-11, 29], [-16, 16], [-13, 2], [-6, -14]], s = [];
      for (let i = 0; i < 34; i++) { const a = i * 137.5, r = Math.sqrt((i + .5) / 34) * .86, y = Math.sin(rad(a)) * r; s.push([...at([[(y < 0 ? 15 + 7 * y : 14) * Math.cos(rad(a)) * r, 11 + (y < 0 ? 34 : 22) * y]], 61.6, 57.6, 44, .92)[0], 2.8]); }
      return blushed(w, C.leaf, flat(soft([[-10, 14], [26, 5], [50, 11], [66, 30], [66, 70], [20, 100], [-10, 80]]), '#7cbf58') + flat(soft([[-10, 24], [18, 15], [42, 23], [58, 42], [54, 76], [16, 100], [-10, 80]]), C.pale[0]) + flat(soft([[-10, 32], [14, 28], [34, 28], [48, 44], [40, 70], [10, 100], [-10, 80]]), C.yellow[0]), '#3b5a1c')
        + glint('M16 42c2-5 5-9 10-12', 4.6, .6)
        + solid(h(p), C.leaf, { off: [-1.6, -1.8] }) + flat(h(p.map(([x, y]) => [x * .93, y * .955])), C.yellow[0]) + flat(h(p.map(([x, y]) => [x * .87, y * .92])), PAPAYA[0])
        + flat(h(hol.map(([x, y]) => [x * 1.16, y * 1.1 - .6])), PAPAYA[2]) + flat(h(hol), PAPAYA[1])
        + spots(s, PIP, 3.4) + spots(s.map(([x, y]) => [x - .6, y - .6]), '#fff', 1.1, ' opacity=".75"'); } };

    A.litchi = { face: [25, 57, .84], draw: () => {
      // the shell: small scales that meet in darker seams, with a blunt point on each
      const shell = (cx, cy, k, turn, d, from = -99) => { const g = globe(cx, cy, k * .98, k * .98, 20, turn), scales = [], tip = [];
        for (let j = 0; j < 7; j++) { const b = 80 - j * 23, n = Math.max(4, Math.round(13 * Math.cos(rad(b)))); for (let i = 0; i < n; i++) { const l = (i + (j % 2) / 2) * 360 / n + odd(i * 7 + j * 3 + cx) * 3 - (((i + (j % 2) / 2) * 360 / n) > 180 ? 360 : 0), c = g(l, b); if (c[2] < .1 || c[1] < from + 2) continue;
          const w = 180 / n * .84; scales.push(poly([[-w, 6], [0, 12.6], [w, 6], [w, -6], [0, -12.6], [-w, -6]].map(([u, v]) => g(l + u, b + v)))); if (c[2] > .2) tip.push([c[0] + .4, c[1] + .4]); } }
        return solid(d || frill(cx, cy, k - .3, k - .3, 26, 1, turn), [LITCHI[2], LITCHI[1]], { off: [-k * .17, -k * .14], inside: flat(scales.join(''), LITCHI[0], ` stroke="${LITCHI[0]}" stroke-width=".5" stroke-linejoin="round"`) + spots(tip, LITCHI[1], k * .11)
          + flat('M-9 -9L109 -9L109 109L-9 109Z' + oval(cx - k * .17, cy - k * .15, k), LITCHI[1], ' fill-rule="evenodd" opacity=".6"') }); };
      const [x, y, k] = [59, 73, 25], cup = soft([[-1, -.02, 1], [-.8, .22], [-.62, .1, 1], [-.38, .4], [-.1, .2, 1], [.14, .42], [.42, .1, 1], [.7, .18], [.97, -.14, 1], [1, .2], [.76, .69], [.3, .97], [-.28, .98], [-.75, .7], [-.99, .24]].map(([a, b, c]) => [x + a * k, y + b * k, c]));
      return line('M36 3C39 8 43 12 46 16C38 20 31 27 28 38M45 15C55 14 65 16 71 23', C.brown[0], 3.2)
        + leaf(45, 14, 92, 7, 15, 'deep') + leaf(43, 14, 4, 20, 14, 'leaf')
        + shell(73, 41, 22, 12) + shell(26, 56, 24, -10)
        + solid(oval(x, y - .4, k - 1), PEELED, { off: [-5, -4], inside: flat(oval(x + 3, y - 4.4, 11.4, 14.6, 12), PEELED[1]) + flat(oval(x + 3.6, y - 3.6, 9.4, 12.6, 12), SEED[1]) + flat(oval(x + 2.6, y - 4.6, 8, 11.2, 12), SEED[0]) }) + glint(`M${x - 17.6} ${y - 7}c1-6 4-10 8.6-12.4`, 4.4, .95) + glint(`M${x - 2} ${y - 8}c.6-2.6 1.8-4.4 3.6-5.6`, 2.8, .55)
        + shell(x, y, k, 4, cup, y); } };

    A.physalis = { face: [62, 74, .8], draw: () => {
      // the husk's five leaves, folded up and out behind the berry: [where it points, how long, how wide]; veins in each
      const lobes = [[6, 34, 23], [172, 38, 24], [-37, 42, 28], [-146, 42, 28], [-92, 42, 30]];
      const lobe = ([a, l, w]) => { const q = u => at(u, 62, 65, a, 1);
        return solid(soft(q([[0, -w * .3], [l * .34, -w * .5], [l * .64, -w * .36], [l, 0, 1], [l * .66, w * .36], [l * .34, w * .5], [0, w * .3]])), PALEHUSK, { off: [-2, -2], inside:
          line(soft(q([[8, 0], [l * .6, .6], [l - 1, 0]]), 1) + [-1, 1].map(k => soft(q([[8, k * w * .2], [l * .5, k * w * .28], [l * .84, k * w * .1]]), 1)).join(''), PALEHUSK[1], 1.2) }); };
      const lamp = u => at(u, 26, 33, 12, 1.06), body = [[0, -24], [9, -23], [19, -13], [23, 1], [18.5, 12], [10, 22], [0, 31, 1], [-10, 22], [-18.5, 12], [-23, 1], [-19, -13], [-9, -23]];
      const rib = k => soft(lamp([[k * 3, -23], [k * 15, -12], [k * 18, 2], [k * 10, 16], [0, 30]]), 1);
      return line('M30.6 11C32 5 37 2.6 43 3.6', C.sage[1], 3.2)
        + solid(soft(lamp(body)), HUSK, { off: [-4, -3], inside: flat(soft(lamp([[2, -9], [12, 0], [10, 11], [0, 17], [-10, 11], [-11, 0]])), C.orange[0], ' opacity=".32"')
          + line([-1, -.36, .36, 1].map(rib).join('') + [[[-16, -8], [-11, -4], [-6, -6]], [[-6, 0], [0, 3], [6, 0]], [[6, -8], [11, -5], [16, -8]], [[-17, 7], [-11, 9], [-5, 12]], [[5, 11], [10, 8], [17, 7]]].map(u => soft(lamp(u), 1)).join(''), HUSK[1], 1.3) })
        + flat(soft(lamp([[-6, -22.6], [0, -25], [6, -22.6], [2.6, -20], [0, -15, 1], [-2.6, -20]])), HUSK[1])
        + lobes.map(lobe).join('') + ball(62, 74, 22, C.orange, { off: [-4.5, -4] }) + glint('M46.5 71c1-5 4-8 8-10', 4.6, .65); } };

    A.drakfrukt = { face: [31.5, 52, .75], draw: () => {
      // flaps with green tips: [where each sits, its bend, its tip, how wide]; one that lies on the body begins in a point, so that it grows out of the skin
      const tips = l => flat(l.map(([x, y, w]) => oval(x, y, w * .74)).join(''), C.pale[0]) + flat(l.map(([x, y, w]) => oval(x, y, w * .54)).join(''), C.leaf[0]);
      const flaps = (l, d) => solid(l.map(f => d(...f)).join(''), DRAGON, { off: [-1.8, -1.2], inside: tips(l.map(f => f.slice(-3))) });
      const back = [[28, 24, 19, 14, 9, 8, 13], [44, 20, 50, 9, 62, 3, 13], [36, 22, 34, 11, 35, 1.6, 14], [14, 44, 4.6, 38, 1.8, 26, 12], [58, 36, 69, 31, 75, 18, 13], [11, 62, 4, 60, 2, 49.6, 11], [18, 76, 10, 78, 2.6, 71.6, 11]];
      const front = [[27, 45, 16, 22, 14], [48, 42, 54, 20, 14], [29, 81, 15, 62, 13], [38, 38, 33, 15, 14]];
      const w = [[36, 14], [50, 18], [61, 32], [64, 50], [58, 70], [44, 82], [28, 82], [14, 70], [9, 51], [13, 32], [23, 18]];
      const o = k => oval(67, 68, 25.5 * k, 29 * k, 18), s = [];
      for (let i = 0; i < 64; i++) { const a = i * 137.5, r = Math.sqrt((i + .5) / 64) * .75; s.push([...at([[25.5 * r * Math.cos(rad(a)) + odd(i) * 1.6 - .8, 29 * r * Math.sin(rad(a)) + odd(i + 9) * 1.6 - .8]], 66.6, 67.6, 18)[0], 1]); }
      return flaps([back[0], back[1], back[5]], blade) + flaps([back[2], back[3], back[4], back[6]], blade) + solid(soft(w), DRAGON, { off: [-6, -5] }) + flaps(front, (a, b, x, y, w) => leafShape(a, b, x, y, w, .5)) + glint('M16 52c0-6 1-9 3-12', 4.4, .45)
        + flaps([[88, 54, 94, 50, 95, 42, 10], [90, 78, 97, 76, 99, 68, 9], [50, 88, 44, 90, 38, 87, 9]], blade)
        + solid(o(1), DRAGON, { off: [-1.5, -1.5] }) + flat(o(.9), DRAGON[2]) + solid(o(.85), C.white, { off: [-2, -2] }) + spots(s.filter((_, i) => i % 3), PIP, 2.1) + spots(s.filter((_, i) => i % 3 < 1), PIP, 1.6); } };

    A.stjarnfrukt = { face: [49, 31.4, .62], draw: () => {
      // the whole one: three of its five ridges are seen, and at the ends they stand out past the grooves
      const q = p => at(p, 51, 33.4, -22, .98), g1 = [[45, -5], [24, -9], [0, -10.5], [-24, -9.5], [-44, -5]], ridge = [[48, 1], [24, 4], [0, 5], [-24, 3.6], [-48, 0]], g2 = [[45, 5.6], [24, 12.4], [0, 14], [-24, 11.6], [-44, 4.6]];
      const over = [[45, -5, 1], [46, -11], [38, -20], [20, -25], [-4, -26], [-26, -22], [-41, -14], [-45, -8], [-44, -5, 1]], under = [[-44, 4.6, 1], [-46, 9], [-39, 17], [-22, 24], [2, 27], [24, 25], [40, 17], [47, 10], [45, 5.6, 1]];
      const out = soft(q([...over, [-46, -3.4], [-49, 0], [-46, 3.2], ...under, [47, 4.4], [49.4, .6], [47, -3.4]])), band = (a, b, c) => flat(soft(q([...a, ...[...b].reverse()])), c);
      const star = (x, y, r, turn) => { const o = (k, dx = 0) => soft(Array.from({ length: 5 }, (_, i) => { const p = (a, m) => [x + dx + r * m * k * Math.cos(rad(a)), y + dx + r * m * k * Math.sin(rad(a))], a = turn + i * 72; return [p(a - 7, .98), p(a + 7, .98), [...p(a + 36, .5), 1]]; }).flat());
        const five = f => [0, 1, 2, 3, 4].map(i => f(rad(turn + i * 72), i)), s = five((a, i) => [x + r * .27 * Math.cos(a), y + r * .27 * Math.sin(a), turn + i * 72 + 180, r * .1]);
        return solid(o(1), STAR, { off: [-1.8, -1.6] }) + flat(o(.84, -.5), STAR[2]) + line(five(a => `M${P(x + r * .42 * Math.cos(a), y + r * .42 * Math.sin(a))}L${P(x + r * .74 * Math.cos(a), y + r * .74 * Math.sin(a))}`).join(''), C.white[2], 1.8) + flat(o(.42, -.3), C.white[0]) + flat(pips(s), C.brown[0]); };
      return solid(out, STAR, { off: [-2.4, -3], inside: band([[45, -5], [24, -13.5], [0, -16], [-24, -14], [-44, -5]], g1, STAR[1]) + band(g1, ridge, STAR[2]) + band(ridge, g2, '#e5b02a') + band(g2, [[45, 5.6], [24, 16], [0, 18.4], [-24, 15.4], [-44, 4.6]], '#c98f1a') + line(soft(q(ridge), 1), C.lime[1], 1.3) + line(soft(q(over.slice(1, -1)), 1), C.lime[1], 2) })
        + glint(tight(soft(q([[-31, -18], [-20, -21], [-7, -22]]), 1)), 3.2, .55)
        + star(70, 77, 22.5, -70) + star(29.6, 70, 28, -102); } };
  }

  // ══ Berries ══════════════════════════════════════════════════════════════
  // As they are picked in Sweden.
  {
    // ── Tones that C does not have ─────────────────────────────────────────────
    const RASP = ['#e2496f', '#a92250', '#ffb3c4', '#d03a63'];      // a raspberry: matt, between red and pink; the last one for its shaded side
    const HOLLOW = ['#b52d58', '#8c1c43', '#f58ba5'];               // the hollow a raspberry has when it is picked
    const BRAMBLE = ['#5b3474', '#2b1840', '#c9aee0', '#47285f'];   // a blackberry: black-violet, light enough for the dark tile
    const UNRIPE = ['#d8414b', '#982337', '#ffb1a6', '#c13244'];    // one that is still red
    const BILB = ['#43528c', '#273159', '#7d92c6', '#5b6fa9'];                 // a bilberry; the last one is its bloom
    const LING = ['#e2332f', '#a81a2b', '#ff8f7a'];                 // a lingonberry: the clearest red there is
    const CRAN = ['#b5243d', '#7d1430', '#e8687a'];                 // a cranberry: deeper than crimson
    const MOSS = ['#b5d27a', '#88ad55', '#dcedaa'];                 // the pale moss of the bog
    const CLOUD = ['#f9a030', '#d9701c', '#ffdc96', '#f28c25'];     // a cloudberry
    const CHERRY = ['#b41e36', '#7a1029', '#ec6d78'];               // a dark red cherry
    const BLACK = ['#3f3850', '#1e1a2a', '#948ab0'];                // a black currant, light enough for the dark tile
    const RUBY = ['#ee3a37', '#b41b2f', '#ffa18e'];                 // a red currant, with the light coming through it
    const GOOSE = ['#c2d765', '#8fae42', '#f0f7bd'];                // a gooseberry
    const SEAB = ['#fb962a', '#d9661a', '#ffd394'];                 // a sea buckthorn berry
    const SILVER = ['#8fb596', '#648f74', '#c9dfc6'];               // the sea buckthorn's narrow leaves
    const ARON = ['#4b3768', '#251a38', '#a896c8'];                 // chokeberries
    const HIP = ['#ee5029', '#b92f22', '#ffa27a'];                  // a rose hip
    const STEM = ['#8fb04c', '#67883a'];                            // a green twig

    // ── Points ─────────────────────────────────────────────────────────────────
    const rad = a => a * Math.PI / 180, cos = a => Math.cos(rad(a)), sin = a => Math.sin(rad(a));
    /** In half units: near enough for the teeth of a leaf, and short. */
    const near = a => row(a.map(v => Math.round(v * 2) / 2));
    /** Numbers in a row, as short as they can be written. */
    const row = a => a.map(v => String(r1(v) || 0).replace(/^(-?)0\./, '$1.')).reduce((s, v) => s + (s && v[0] !== '-' ? ' ' : '') + v, '');
    /** A point of a thing that is turned, scaled and moved to x y. */
    const spot = (x, y, turn = 0, k = 1) => (u, v) => [x + k * (u * cos(turn) - v * sin(turn)), y + k * (u * sin(turn) + v * cos(turn))];
    /** The offset of a solid that is turned by put(), so that its light still comes from the upper left. */
    const lit = (turn, x, y) => ({ off: [r1(x * cos(turn) + y * sin(turn)), r1(y * cos(turn) - x * sin(turn))] });
    /** Along a bent rib [x0, y0, bend x, bend y, tip x, tip y]: t of the way, s to the right of it. */
    const on = ([a, b, c, d, e, f]) => (t, s = 0) => {
      const u = 1 - t, dx = u * (c - a) + t * (e - c), dy = u * (d - b) + t * (f - d), m = Math.hypot(dx, dy) || 1;
      return [u * u * a + 2 * u * t * c + t * t * e - dy / m * s, u * u * b + 2 * u * t * d + t * t * f + dx / m * s];
    };
    /** A round in steps. */
    const disc = (x, y, r) => `M${row([x - r, y])}a${row([r, r])} 0 1 0 ${row([2 * r, 0])} ${row([r, r])} 0 1 0 ${row([-2 * r, 0])}z`;
    /** Rounds of one size, each a stroke without length: short to write when there are many. */
    const beads = (l, colour, w, more) => line(l.map(([x, y]) => `M${row([x, y])}h.01`).join(''), colour, w, more);

    /** The same outline, of M, L, Q, C and z, written in steps, which is shorter. */
    function steps(d, unit = 2) {
      let x = 0, y = 0;
      return d.replace(/([MLQC])([^MLQCz]*)/g, (_, c, nums) => {
        const n = nums.match(/-?[\d.]+/g).map(v => Math.round(v * unit) / unit), out = n.map((v, i) => (c === 'M' ? v : v - (i % 2 ? y : x)));
        [x, y] = n.slice(-2);
        return (c === 'M' ? c : c.toLowerCase()) + row(out);
      });
    }

    // ── Leaves ─────────────────────────────────────────────────────────────────
    /** A toothed leaf along a bent rib, folded a little at it: the half that is turned to the light, and the other. o: n teeth a side, deep, where it is widest, how many veins. */
    function blade(s, w, t, o = {}) {
      const { n = 7, deep = 1.6, wide = .42, fill = .8, veins = 4, rib = 1.5 } = o, c = tone(t), q = on(s), k = Math.log(.5) / Math.log(wide);
      const f = v => w / 2 * Math.max(0, Math.sin(Math.PI * v ** k)) ** fill * (1 - Math.max(0, v - .6) ** 2 * 3.2);
      const half = side => { const l = [[0, q(0)]];
        for (let i = 1; i <= n; i++) { const e = i / (n + 1), m = (i - .55) / (n + 1); l.push([q(m, side * (f(m) + deep)), q(e + .035, side * (f(e) + deep))], [0, q(e, side * f(e))]); }
        l.push([q((n + .5) / (n + 1), side * f((n + .5) / (n + 1))), q(1)]); return l; };
      const fwd = l => l.map(([m, p], i) => (i ? (m ? `Q${near(m)} ${near(p)}` : `L${near(p)}`) : '')).join('');
      const back = l => l.map(([m], i) => (i ? (m ? `Q${near(m)} ${near(l[i - 1][1])}` : `L${near(l[i - 1][1])}`) : '')).reverse().join('');
      const [ux, uy] = [q(.4, 1)[0] - q(.4)[0], q(.4, 1)[1] - q(.4)[1]], side = ux * -.6 + uy * -.8 > 0 ? 1 : -1, l = half(side), start = `M${near(q(0))}`;
      const v = [...Array(veins)].map((_, i) => { const a = .1 + i * .62 / veins; return [1, -1].map(z => `M${near(q(a))}Q${near([...q(a + .1, z * f(a + .1) * .3), ...q(a + .2, z * f(a + .2) * .76)])}`).join(''); }).join('');
      return flat(steps(start + fwd(l) + back(half(-side))) + 'z', c[1]) + flat(steps(start + fwd(l) + `Q${near([s[2], s[3], s[0], s[1]])}`) + 'z', c[0])
        + line(`${start}Q${near([...q(.45).map((p, i) => 2 * p - (q(0)[i] + q(.9)[i]) / 2), ...q(.9)])}`, o.veinColour || c[2], rib) + (veins ? line(steps(v), o.veinColour || c[2], rib * .6, ' opacity=".8"') : '');
    }
    /** A leaf with lobes like the fingers of a hand, from its stalk at x y. lobes: [angle from straight on, length], from left to right. */
    function palm(x, y, turn, R, lobes, t, o = {}) {
      const { sinus = .62, teeth = 3, deep = .05, side = 34, round = 1.5, foot = .4, pleat = 0, off = [-2.5, -2] } = o, c = tone(t), n = lobes.length;
      const p = (a, r) => [x + R * r * cos(a + turn - 90), y + R * r * sin(a + turn - 90)], last = lobes[n - 1];
      const gap = [[lobes[0][0] - side, foot], ...lobes.slice(1).map(([a, l], i) => [(a + lobes[i][0]) / 2, sinus * Math.min(l, lobes[i][1])]), [last[0] + side, foot]];
      let d = `M${near([x, y])}L${near(p(...gap[0]))}`, folds = '', v = '';
      lobes.forEach(([a, l], i) => {
        const [[g0, s0], [g1, s1]] = [gap[i], gap[i + 1]], up = u => [g0 + (a - g0) * u, s0 + (l - s0) * (1 - (1 - u) ** round)], dn = u => [g1 + (a - g1) * u, s1 + (l - s1) * (1 - (1 - u) ** round)];
        const more = ([b, r], z = deep) => p(b, r + z);
        for (let j = 1; j <= teeth; j++) d += `Q${near([...more(up((j - .6) / teeth), deep * 1.2), ...more(up(j / teeth))])}` + (j < teeth ? `L${near(p(...up((j + .1) / teeth)))}` : '');
        for (let j = teeth - 1; j >= 0; j--) d += (j < teeth - 1 ? `L${near(more(dn((j + 1) / teeth)))}` : '') + `Q${near([...more(dn((j + .6) / teeth), deep * 1.2), ...p(...dn((j + .1 * (j > 0)) / teeth))])}`;
        folds += `M${near([x, y])}L${near(p(a, l + .1))}L${near(p(g1, 1.1 * l))}L${near(p(g1, s1))}z`;
        v += `M${near([x, y])}L${near(p(a, l * .88))}` + (o.plain ? '' : `M${near(p(a, l * .42))}L${near(p(a - 13, l * .66))}M${near(p(a, l * .42))}L${near(p(a + 13, l * .66))}`);
      });
      d = steps(d) + 'z';
      return (pleat ? solid(d, t, { off, inside: flat(steps(folds), c[1], ` opacity="${pleat}"`) }) : flat(d, c[1]) + flat(d, c[0], ` transform="translate(${off.join(' ')})"`)) + line(steps(v), o.veinColour || c[2], o.rib || 1.4, ' opacity=".85"');
    }

    // ── Berries ────────────────────────────────────────────────────────────────
    /** Berries that do not hide one another: shadow, body, and the light on each. l: [x, y, r]. */
    const round = (l, t, k = .16) => flat(l.map(([x, y, r]) => disc(x, y, r)).join(''), t[1]) + flat(l.map(([x, y, r]) => disc(x - r * k * .6, y - r * k * .55, r * (1 - k * .8))).join(''), t[0]);
    /** A short bent light on the upper left of each. */
    const shine = (l, w = 2.6, o = .5, k = .58) => glint(l.map(([x, y, r]) => `M${row([x - r * k, y - r * k * .25])}q${row([r * .08, -r * .28, r * .32, -r * .4])}`).join(''), w, o);
    /** The drupelets of a berry, close together as in a comb: how many there are in each row from the top, `gap` from one to the next, a little uneven. */
    const packed = (rows, gap, to) => rows.flatMap((n, j) => [...Array(n)].map((_, i) => to((i - (n - 1) / 2) * gap + .7 * Math.sin(i * 5 + j * 3), (j - (rows.length - 1) / 2) * gap * .86 + .7 * Math.cos(i * 4 + j * 5))));
    /** A berry of drupelets, each w wide; those away from the light a little darker, with a small light on each. o.core: what is behind them. */
    function drupes(l, t, w, o = {}) {
      const m = [0, 1].map(i => l.reduce((s, p) => s + p[i], 0) / l.length), dim = p => (p[0] - m[0]) * .8 + (p[1] - m[1]) * .7 > (o.dim || w * .8), up = (p, k = .07) => [p[0] - w * k, p[1] - w * k];
      return (o.core ? flat(o.core, t[1]) : '') + beads(l, t[1], w * 1.16) + beads(l.filter(p => !dim(p)).map(p => up(p)), t[0], w * .9) + beads(l.filter(dim).map(p => up(p)), t[3], w * .88)
        + beads(l.map(p => up(p, .24)), t[2], w * (o.light || .24), ` opacity="${o.clear || .75}"`);
    }
    /** Small hooked thorns on a bent twig: [t, side]. */
    const thorns = (s, l, colour, h = 4.5, w = 1.8) => { const q = on(s); return flat(l.map(([t, k]) => `M${row(q(t - .025, 0))}L${row(q(t - .012, k * (h + w)))}L${row(q(t + .035, 0))}z`).join(''), colour); };
    const way = ([a, b, c, d, e, f]) => `M${row([a, b])}Q${row([c, d, e, f])}`;

    /** What is left of the flower on a berry: a star with five points. */
    const star = (x, y, r, a = 0) => [...Array(10)].map((_, i) => { const k = i % 2 ? r * .5 : r; return (i ? 'L' : 'M') + row([x + k * cos(a + i * 36), y + k * sin(a + i * 36)]); }).join('') + 'z';

    // ── Strawberries ───────────────────────────────────────────────────────────
    const HEART = 'M0-29C12-36 33-31 33-11C33 11 15 30 5 38C2 40.5-2 40.5-5 38C-16 30-34 11-33-11C-33-31-12-36 0-29Z';
    /** One of them; k: how large. */
    function strawberry(x, y, turn, k) {
      const seeds = [[-9, -9], [6, -10], [21, -15], [-26, 2], [-13, 5], [2, 5], [16, 3], [27, -3], [-18, 15], [-5, 19], [9, 17], [21, 13], [-10, 28], [3, 30], [12, 27]].map(([u, v]) => `M${u} ${v}l${row([-u / 50, 2.4])}`).join('');
      const cap = [[-30, -19], [-18, -7], [-1, -2], [17, -9], [30, -22], [17, -39], [-15, -40]].map(([u, v]) => leafShape(0, -31, u, v, 9.5, .5)).join('');
      return put(line('M0-31Q1-40 7-45', C.leaf[1], 4.5) + solid(HEART, 'red', { ...lit(turn, -6, -5), inside: line(seeds, C.red[1], 5) }) + line(seeds, C.yellow[2], 2.6)
        + solid(cap, 'leaf', { ...lit(turn, -1.5, -1.5), inside: line('M-6-28L-20-21M-4-25L-12-14M0-25L-1-12M5-26L12-15M7-29L20-23', C.leaf[2], 1.4) }), x, y, turn, k);
    }
    A.jordgubbar = { face: [37, 60, .9], draw: () => {
      const petals = [0, 72, 144, 216, 288].map(a => { const [x, y] = spot(78, 23, a)(0, -10.5); return [x, y, 8.6]; });
      return flat(petals.map(([x, y, r]) => disc(x, y, r)).join(''), C.white[1]) + flat(petals.map(([x, y, r]) => disc(x - .8, y - .8, r - 1)).join(''), C.white[2]) + line([36, 108, 180, 252, 324].map(a => { const p = spot(78, 23, a); return `M${row(p(0, -8))}L${row(p(0, -13))}`; }).join(''), C.white[1], 1.3) + ball(78, 23, 6, 'yellow') + beads([[75, 22], [78, 19.5], [81, 22], [79.5, 25.5], [76, 25.5]], C.amber[1], 1.4)
        + strawberry(38, 54, 10, 1.1) + glint('M9 45c0-6 2-10 6-13', 5) + strawberry(75, 73, -16, .62) + glint('M58 71c-1-3 0-6 2-8', 3.4); } };

    const FRAISE = 'M0-12C10-14 14-6 11.5 2C9 10 4 17 0 17C-4 17-9 10-11.5 2C-14-6-10-14 0-12Z';   // a wild strawberry without its sepals
    A.smultron = { face: [35, 58, .52], draw: () => {
      const s = [11, 98, 28, 50, 82, 14], q = on(s);
      const seeds = steps([[-5, -7.5], [4, -8], [-9, -1.5], [-.5, -1.5], [8, -2], [-5, 4.5], [4, 4.5], [-.5, 11]].map(([m, n]) => `M${m} ${n}L${m} ${n + 1.5}`).join(''));
      // the berries, [t, size, turn], from the top; each has the shadow of the next one, that lies over its tip
      const on5 = [[.8, .8, 12], [.63, .88, -12], [.455, .93, 12], [.28, .91, -12], [.115, .82, 10]].map(([t, k, a]) => { const [x, y] = q(t, a / 7), [u, v] = q(t + .02, a / 7); return [x, y, Math.atan2(v - y, u - x) * 180 / Math.PI + 90 + a, k]; });
      const one = ([x, y, turn, k], i) => { const [X, Y, T, K] = on5[i + 1] || [], p = X && spot(0, 0, -turn, 1 / k)(X - x, Y - y);
        return put(solid(FRAISE, 'red', { ...lit(turn, -3, -2.5), inside: line(seeds, C.red[1], 4.6) + line(seeds, C.yellow[2], 2.6) + (p ? put(line(FRAISE, '#96222e', 4), ...p, T - turn, r1(K / k * 10) / 10) : '') }), x, y, turn, k); };
      const ear = steps([.88, .93, .98, 1.03].flatMap((t, i) => [1, -1].map(k => leafShape(...q(t, k * .6), ...q(t + .1, k * (8.5 - i * 1.3)), 3.2, .5))).join('') + leafShape(...q(1.05), 99, 3, 3)), l = (...r) => blade(r, 21, 'leaf', { n: 6, deep: 2, wide: .56, veins: 3 });
      const petals = [0, 72, 144, 216, 288].map(a => { const [x, y] = spot(18, 24, a + 10)(0, -7); return [x, y, 6]; });
      return line('M12 97Q8 60 17 30', C.leaf[1], 2.2) + line('M13 97Q36 98 57 80', C.leaf[1], 2.6) + l(57, 80, 57, 64, 73, 48) + l(57, 80, 72, 90, 92, 89) + l(57, 80, 74, 76, 97, 60)
        + flat(petals.map(p => disc(...p)).join(''), C.white[1]) + flat(petals.map(([x, y, r]) => disc(x - .6, y - .6, r - .8)).join(''), C.white[2]) + ball(18, 24, 4.4, 'yellow')
        + line(way(s), C.pale[1], 2.6) + solid(ear, 'straw', { off: [-.8, -.8] })
        + on5.map(one).join(''); } };

    // ── Raspberries, blackberries ──────────────────────────────────────────────
    A.hallon = { face: [66, 50, .8], draw: () => {
      const lying = spot(32, 70), top = spot(68, 47, 14);
      return blade([48, 34, 28, 34, 3, 17], 33, 'leaf', { n: 8, deep: 2.2 }) + blade([50, 32, 52, 16, 36, 3], 21, 'deep', { n: 7, deep: 2 }) + line('M76 17Q79 9 86 4', C.leaf[1], 3.8)
        + drupes(packed([3, 4, 5, 4, 5, 4, 3], 11.4, spot(68, 50, 14)), RASP, 12.4, { core: oval(68, 50, 23, 29, 14) })
        + solid(steps([[-19, 6], [-12, 13], [0, 14], [11, 12], [18, 4]].map(([u, v]) => leafShape(...top(0, -33), ...top(u, v - 33), 6.4)).join('')), 'leaf', { off: [-1, -1] })
        + drupes([...Array(13)].map((_, i) => lying(23.6 * cos(i * 27.7), 21 * sin(i * 27.7))), RASP, 12.2) + flat(oval(32, 70, 18.5, 16), HOLLOW[1]) + flat(oval(33.5, 72.5, 15, 12), HOLLOW[0]) + flat(oval(35, 75.5, 10, 7), RASP[0]); } };

    A.bjornbar = { face: [31.7, 65.1, 0.78], draw: () => {
      const s = [2, 25, 40, 0, 98, 11];
      const cap = (x, y, k, turn) => { const p = spot(x, y, turn, k); return solid(steps([[-19, 4], [-12, 12], [0, 14], [12, 12], [19, 4]].map(([u, v]) => leafShape(x, y, ...p(u, v), 8 * k)).join('')), 'leaf', { off: [-1, -1] }); };
      // a berry of drupelets under its sepals; h: from its middle up to them
      const one = (x, y, gap, turn, t, rows, h, k) => drupes(packed(rows, gap, spot(x, y, turn)), t, gap * 1.1, { core: oval(x, y, gap * 1.6, gap * (rows.length - 1) * .43, turn), light: .27, clear: .9 }) + cap(...spot(x, y, turn)(0, -h), k, turn);
      return put(blade([55, 10, 48, 30, 57, 60], 33, 'leaf', { n: 8, deep: 2 }) + blade([30, 11, 18, 0, 3, 7], 13, 'deep', { n: 6, deep: 1.3, veins: 3 }) + line('M27 12Q34 16 32 30M70 7Q78 24 75 50M84 8Q90 12 88 18', C.leaf[1], 3) + thorns(s, [[.1, 1], [.17, -1], [.42, 1], [.5, -1], [.66, -1], [.77, 1], [.93, -1]], C.rust[1], 5) + line(way(s), STEM[1], 4.6) + line(way(s), STEM[0], 2)
        + one(86, 34, 6.4, -10, UNRIPE, [2, 3, 4, 3, 2], 14, .55) + one(75, 72, 9, -7, BRAMBLE, [3, 4, 5, 4, 3], 21, .74) + one(31, 62, 9.8, 5, BRAMBLE, [3, 4, 5, 6, 5, 4, 3], 31, .94), 1.6, 4, 0, 0.97); } };

    // ── Bilberries, lingonberries, cranberries ─────────────────────────────────
    A.blabar = { face: [39.4, 58.4, 0.74], draw: () => {
      // bilberries seen from a side or from the foot, where the round hollow crown is, u v from the middle: a pale rim round a dark hollow
      const some = b => round(b, BILB, .22) + flat(b.map(([x, y, r]) => oval(x - r * .4, y - r * .42, r * .44, r * .28, -45)).join(''), BILB[3])
        + flat(steps(b.map(([x, y, r, u, v]) => B.frill(x + u, y + v, r * .42, r * .32, 5, r * .07, x)).join(''), 10), BILB[2]) + flat(b.map(([x, y, r, u, v]) => oval(x + u + r * .04, y + v + r * .04, r * .28, r * .2)).join(''), BILB[1]);
      const l = (...s) => blade(s.slice(0, 6), s[6], 'pale', { n: 8, deep: .9, veins: 3, rib: 1.3 });
      return put(line('M32 98Q50 80 52 54T64 4M52 58Q30 52 18 32M56 34Q72 34 86 22M44 82Q62 84 72 92M37 92Q24 90 18 84', STEM[1], 3) + l(61, 19, 46, 16, 28, 4, 19) + l(63, 8, 76, 1, 93, 13, 15) + l(82, 25, 94, 32, 98, 52, 18) + l(20, 36, 2, 34, 4, 10, 18) + l(20, 85, 8, 84, 3, 66, 17) + l(68, 90, 82, 98, 97, 86, 18)
        + some([[17, 53, 13.5, -5, 4], [45, 31, 14, -5, -1], [75, 41, 16, 5, 4], [68, 72, 16, 4, 6]]) + some([[38, 66, 20, -1, 11.5]]), 4.4, 4.1, 0, 0.92); } };

    A.lingon = { face: [35.1, 54.7, 0.58], draw: () => {
      const s = [72, 98, 86, 26, 40, 13], q = on(s);
      const l = [[.05, -1, 20, .1], [.1, 1, 23, .12], [.24, -1, 14, .16, 'leaf'], [.32, 1, 20, .2], [.52, 1, 21, .15, 'leaf'], [.7, 1, 21, .12], [.86, 1, 17, .1]];
      const some = b => round(b, LING) + shine(b, 2.8, .6), feet = b => flat(b.map(([x, y, r]) => star(x + (x - 35) * .1, y + r * .55, r * .3, x)).join(''), LING[1]);
      const back = [[45, 32, 11.5], [13, 52, 11], [58, 52, 11.5], [24, 74, 11.5]], mid = [[23, 34, 11], [48, 71, 12], [36, 88, 10]];
      return put(l.map(([t, k, m, d, c]) => leaf(...q(t), ...q(t + d, k * m), 14.5, c || 'deep', { at: .64, rib: .82 })).join('') + leaf(42, 13, 17, 9, 13.5, 'leaf', { at: .64, rib: .82 }) + line(way(s), C.brown[0], 3.8) + line('M41 13Q34 18 34 44M35 22L25 28M35 22L44 28', C.crimson[0], 2.4)
        + some(back) + feet(back.slice(1)) + some(mid) + feet(mid.slice(1)) + some([[35, 53, 13]]), 1.2, 2.3, 0, 0.97); } };

    A.tranbar = { face: [25.6, 50, .66], draw: () => {
      // a thread-thin shoot with its tiny narrow leaves in pairs
      const shoot = (s, ts) => { const q = on(s); return line(way(s), C.rust[1], 1.8) + flat(steps(ts.flatMap(t => [1, -1].map(k => leafShape(...q(t), ...q(t + .09, k * 9), 5))).join('') + leafShape(...q(.98), ...q(1.12), 4.5)), C.deep[0]); };
      // the heads of the moss: soft stars, close together
      const heads = (l, c = MOSS) => { const d = z => steps(l.map(([x, y, r]) => B.frill(x - z, y - z, r - z, r * .78 - z, 11, 2.4, x)).join('')); return flat(d(0), c[1]) + flat(d(1.3), c[0]) + line(steps(l.map(([x, y, r]) => [0, 60, 120].map(a => `M${near([x - 1 + r * .5 * cos(a + x), y - 1 + r * .38 * sin(a + x)])}L${near([x - 1 - r * .5 * cos(a + x), y - 1 - r * .38 * sin(a + x)])}`).join('')).join('')), c[2], 1.6); };
      // a berry, a little longer than wide, with what is left of the flower at its foot
      const some = l => l.map(([x, y, r, a]) => solid(oval(x, y, r * 1.12, r, a), CRAN, { off: [-r * .17, -r * .14] })).join('') + glint(l.map(([x, y, r]) => `M${row([x - r * .66, y - r * .12])}q${row([r * .06, -r * .3, r * .38, -r * .46])}`).join(''), 3, .55);
      return put(line('M50 66Q44 14 24 38M50 62Q56 20 73 40M52 70Q74 48 88 60', C.rust[1], 1.8) + shoot([50, 78, 57, 36, 46, 5], [.5, .63, .76, .89]) + shoot([15, 78, 6, 52, 13, 28], [.4, .58, .76, .92]) + shoot([80, 78, 95, 52, 87, 23], [.42, .58, .74, .9])
        + heads([[10, 77, 8.6], [27, 74, 9.4], [45, 76, 9.6], [63, 74, 9.4], [79, 76, 9.4], [92, 79, 7.6]]) + some([[73, 50, 13.4, 60], [25, 50, 16.4, 80]])
        + heads([[16, 87, 9.6], [35, 88, 10], [88, 88, 9.4]]) + some([[80, 74, 11.6, 20], [47, 71, 14, 30]]) + heads([[53, 90, 8.4], [70, 89, 9.6]]), 2, 3.6, 0, .95); } };

    // ── Cloudberry ─────────────────────────────────────────────────────────────
    A.hjortron = { face: [50, 32, .85], draw: () => {
      const l = packed([2, 3, 4, 3], 14.8, spot(50, 31));
      return `<g transform="translate(0 21.4)scale(1 .68)">${palm(50, 66, 180, 41, [[-116, 1.12], [-60, 1.06], [0, 1], [60, 1.06], [116, 1.12]], 'leaf', { pleat: .4, teeth: 5, sinus: .84, foot: .8, side: 30, deep: .055, round: 1.8 })}</g>`
        + line('M50 70Q51 62 50 52', C.rust[0], 4.4) + solid([[-27, 9], [-15, 16], [14, 16], [27, 8]].map(([u, v]) => leafShape(50, 52, 50 + u, 52 + v, 10, .5)).join(''), 'lime', { off: [-1.2, -1.2] })
        + drupes(l, CLOUD, 16.8, { light: .22, core: oval(50, 30, 22, 18) }) + beads(l.map(([x, y]) => [x + 2.2, y + 2.2]), '#ffbf5c', 5, ' opacity=".6"'); } };

    // ── Cherries ───────────────────────────────────────────────────────────────
    A.korsbar = { face: [33, 74.8, 0.95], draw: () => {
      const one = (x, y, k, turn) => put(solid('M0-17C8-23 23-19 23-3C23 12 11 21 0 21C-11 21-23 12-23-3C-23-19-8-23 0-17Z', CHERRY, lit(turn, -4.5, -4)) + line('M-6-15.5Q0-12.5 6-15.5', CHERRY[1], 2.4), x, y, turn, k);
      return put(blade([56, 9, 78, 6, 97, 34], 27, 'leaf', { n: 10, deep: 1.5, veins: 5 }) + one(56, 50, .8, -4) + one(33, 72, 1.08, 5) + one(76, 74, .98, -8)
        + line('M54 8Q36 28 34 56M55 8Q60 24 56 38M56 8Q76 32 75 59', C.leaf[1], 3) + line('M50 8L61 7', C.brown[1], 6) + glint('M15 68c0-6 3-11 8-13M59 71c0-5 2-9 6-11M42 47c1-4 2-6 5-7', 4.5, .55), 0, 3.8, 0, 1); } };

    // ── Currants ───────────────────────────────────────────────────────────────
    const HAND = [[-100, .72], [-48, .95], [0, 1.05], [48, .95], [100, .72]];
    A.svartavinbar = { face: [63.7, 45.3, 0.69], draw: () => {
      const rests = l => flat(l.map(([x, y, r]) => { const a = y + r * .92; return `M${row([x - 2, a - 1])}L${row([x - 3.4, a + 5.5])}L${row([x - .6, a + 3.6])}L${row([x + 1, a + 6])}L${row([x + 3.4, a + 4.6])}L${row([x + 2, a - 1])}z`; }).join(''), C.tan[1]);
      const one = l => rests(l) + round(l, BLACK, .2) + shine(l, 3.2, .55);
      return put(palm(52, 38, -106, 43, HAND, 'leaf', { sinus: .66, teeth: 4, deep: .045 }) + line('M52 38Q46 20 56 8', C.leaf[1], 2.8) + line('M66 7Q76 44 62 90M69 20L80 24M70 34L52 28M70 40L86 46M69 54L48 54M67 64L78 70M66 70L54 74', STEM[1], 2.4) + line('M46 10Q66 8 88 2', C.brown[1], 5.4) + line('M46 9.4Q66 7.4 87 1.8', C.brown[2], 1.8)
        + one([[61, 88, 7]]) + one([[51, 75, 9.5], [75, 71, 10]]) + one([[43, 54, 10.5], [86, 48, 11.5]]) + one([[80, 24, 12.5], [54, 25, 11.5]]) + one([[64, 45, 13.5]]), 1, 1.2, 0, 0.98); } };

    A.rodavinbar = { face: [33, 31, .6], draw: () => {
      const lines = l => line(steps(l.map(([x, y, r]) => (r > 8 ? [-.55, 0, .5] : [-.35, .35]).map(k => `M${row([x, y - r * .8])}Q${row([x + r * k * 1.7, y, x, y + r * .8])}`).join('')).join(''), 10), RUBY[2], 1.1, ' opacity=".7"');
      const one = l => flat(l.map(([x, y, r]) => disc(x, y + r, 1.7)).join(''), C.brown[1]) + round(l, RUBY, .2) + lines(l) + shine(l, 2.8, .7);
      const a = [48, 7, 26, 34, 30, 96], b = [54, 7, 74, 36, 66, 82];
      return palm(66, 27, 118, 32, HAND, 'leaf', { sinus: .64, teeth: 4, deep: .045 }) + line('M66 27Q62 14 54 7', C.leaf[1], 2.6) + line(way(a) + way(b), STEM[1], 2.4) + line('M40 7Q50 3 62 6', C.brown[1], 5.6)
        + one([[31, 92, 5.4], [36, 76, 7.6], [38, 60, 9], [39, 41, 9.4], [66, 83, 5.6], [60, 68, 7.6], [59, 50, 8.8], [57, 29, 9]]) + one([[25, 83, 6.8], [21, 67, 8.6], [19, 48, 9.8], [73, 74, 6.8], [76, 57, 8.6], [72, 39, 10]]) + one([[31, 29, 11.5]]); } };

    // ── Gooseberries ───────────────────────────────────────────────────────────
    A.krusbar = { face: [41.3, 60.2, 0.87], draw: () => {
      const s = [9, 98, -2, 14, 94, 7];
      const one = (x, y, k, turn) => put(flat('M-2.5 24L-4 32L-1 30L.5 33.5L2 30L4.5 31.5L2.5 24Z', C.brown[0]) + solid(oval(0, 0, 20.5, 25), GOOSE, { ...lit(turn, -4.5, -4), inside: line([-33, -18, -2, 14, 29].map(v => `M0-25Q${v} 0 0 25`).join(''), GOOSE[2], 1.3, ' opacity=".9"') }), x, y, turn, k);
      return put(palm(62, 25, 128, 35, HAND, 'leaf', { teeth: 3, sinus: .62 }) + line('M62 25Q56 22 53 15', C.leaf[1], 2.6) + thorns(s, [[.1, 1], [.2, -1], [.34, 1], [.46, -1], [.6, 1], [.74, -1], [.86, 1]], C.rust[1], 5.5, 1.6) + line(way(s), C.brown[1], 5) + line(way(s), C.brown[2], 1.6) + line('M36 24Q42 26 42 36M82 9Q88 28 79 48', C.leaf[1], 2.8)
        + one(78, 69, .9, -7) + one(41, 61, 1.18, 6) + glint('M23 57c0-7 3-12 7-16M66 65c0-4 1-7 4-10', 4.2, .6), 1.5, 2, 0, 0.97); } };

    // ── Sea buckthorn ──────────────────────────────────────────────────────────
    A.havtorn = { face: [50, 55.9, 0.54], draw: () => {
      const s = [32, 98, 44, 50, 62, 3], q = on(s), l = [[.08, -1, 32], [.17, 1, 46], [.27, -1, 40], [.35, 1, 50], [.45, -1, 44], [.53, 1, 46], [.62, -1, 41], [.71, 1, 40], [.79, -1, 29]];
      const some = b => flat(b.map(([x, y, a, k = 1]) => oval(x, y, 8.6 * k, 10 * k, a)).join(''), SEAB[1]) + flat(b.map(([x, y, a, k = 1]) => oval(x - 1, y - 1, 7.5 * k, 8.9 * k, a)).join(''), SEAB[0]) + shine(b.map(([x, y, , k = 1]) => [x, y, 9 * k]), 2.4, .55);
      return put(l.map(([t, k, m], i) => leaf(...q(t), ...q(t + .13 + i % 4 * .025, k * m), 8.5, i % 3 ? SILVER : 'sage')).join('') + line(way(s), C.brown[1], 4.6)
        + some([[31, 78, 20], [51, 79, -20], [33, 58, 10], [66, 62, -30], [42, 40, 20], [71, 43, -20], [51, 21, 10], [69, 24, -20]]) + some([[41, 71, 0], [59, 71, 10], [57, 37, 0], [61, 11, 0], [40, 87, 30]]) + some([[50, 56, 0, 1.4]]) + beads([[29, 85], [53, 86], [69, 69], [74, 50], [71, 31], [57, 45]], C.brown[1], 1.8), 1, 1, 0, 0.98); } };

    // ── Chokeberries ───────────────────────────────────────────────────────────
    A.aronia = { face: [44.1, 52.7, 0.69], draw: () => {
      const l = [[[35, 14, 10], [58, 12, 10.5], [79, 21, 10.5]], [[16, 31, 10.5], [90, 41, 10], [48, 32, 11.5]], [[10, 53, 10], [30, 42, 11], [70, 38, 12]], [[24, 65, 10], [64, 60, 11.5]], [[44, 53, 13.5]]];
      const crown = b => flat(b.map(([x, y, r]) => { const u = x - 48, v = Math.max(8, y - 40), m = Math.hypot(u, v) || 1; return star(x + u / m * r * .45, y + v / m * r * .45, r * .3, x); }).join(''), ARON[1]);
      return put(blade([58, 88, 84, 92, 98, 58], 28, 'deep', { n: 12, deep: .6, veins: 5 }) + blade([57, 91, 32, 84, 5, 89], 17, 'red', { n: 11, deep: .6, veins: 5 })
        + line(l.flat().map(([x, y]) => `M56 88Q${row([54 + (x - 54) * .3, y + 24, x, y])}`).join(''), C.crimson[0], 2.2) + line('M61 98Q58 94 56 87', C.brown[1], 5) + l.map((b, i) => round(b, ARON, .2) + (i < 4 ? crown(b) : '') + shine(b, 2.8, .55)).join(''), 1, 0.8, 0, 0.98); } };

    // ── Rose hips ──────────────────────────────────────────────────────────────
    A.nypon = { face: [28.7, 57.6, 0.73], draw: () => {
      const s = [97, 3, 66, 3, 44, 16];
      const one = (x, y, k, turn) => put(solid([[-11, 35], [-6, 40], [0, 41], [6, 40], [11, 34]].map(([u, v]) => leafShape(0, 26, u, v, 4.4, .35)).join(''), C.brown, { off: [-.8, -.8] }) + solid('M0-26C6-26 9-21 13-14C19-4 21 7 15 16C11 22 6 23 5 28C2 30-2 30-5 28C-6 23-11 22-15 16C-21 7-19-4-13-14C-9-21-6-26 0-26Z', HIP, lit(turn, -4, -3)), x, y, turn, k);
      const m = [78, 5, 74, 34, 83, 76], q = on(m), leaflet = (t, k, len) => blade([...q(t), ...q(t, k * len * .5), ...q(t + .08, k * len)], 17, 'leaf', { n: 6, deep: 1, veins: 3, rib: 1.2 });
      return put(line(way(m), C.leaf[1], 2.4) + leaflet(.36, 1, 19) + leaflet(.36, -1, 21) + leaflet(.7, 1, 19) + leaflet(.7, -1, 17) + blade([83, 74, 86, 86, 84, 98], 17, 'leaf', { n: 6, deep: 1, veins: 3, rib: 1.2 })
        + thorns(s, [[.14, -1], [.4, 1], [.62, -1], [.84, 1]], C.rust[1], 5) + line(way(s), C.leaf[1], 4) + line('M44 16Q34 22 33 34M53 11.3Q60 22 57 38', C.leaf[1], 3.4) + one(57, 60, .88, -9) + one(29, 56.5, 1.08, 8) + glint('M14.5 54c0-7 3-11 7-15M48 55c0-4 1.5-7 3-9', 4, .5), 0.6, 2.3, 0, 0.97); } };
  }

  // ══ Nuts, and the larger seeds ═══════════════════════════════════════════
  {
    // ── Tones: every nut has its own brown ───────────────────────────────────

    const ALMOND = ['#bd7438', '#94522a', '#dfa366'];     // the skin of an almond
    const PITTED = ['#e0b77c', '#ba8850', '#f3d6a4'];     // an almond's shell, a peanut's, the whole walnut's light parts
    const HAZEL = ['#c98343', '#a05f2c', '#e9b277'];      // a hazelnut
    const HUSK = ['#a9c95c', '#7fa33f', '#d3e698'];       // the frilly green round a hazelnut
    const WALNUT = ['#c99a5e', '#9c6f3c', '#e6c48e'];     // a walnut's shell
    const KERNEL = ['#e8b765', '#bb8038', '#f8dc9f'];     // what is in it
    const CASHEW = ['#f3dba6', '#d3aa67', '#fff3d2'];     // cashews, roasted a little
    const TOASTED = ['#e6bd78', '#bd8b48', '#f8dfad'];   // one that lies behind, more toasted
    const PEANUT = ['#b04a2c', '#83301f', '#dd8560'];     // the red-brown skin of a peanut
    const PISTACHIO = ['#a9c64a', '#7d9c30', '#d5e687'];  // the green of a pistachio
    const SHELL = ['#f0dfba', '#cfb181', '#fff6de'];      // its shell
    const VIOLET = ['#9b5470', '#74384f', '#c98aa0'];     // the skin that is left on it
    const PECAN = ['#b3632f', '#7d3c1c', '#e0a468'];      // a pecan out of its shell
    const PECAN_SHELL = ['#c78a5a', '#9c6239', '#e8ba8c']; // and in it
    const BRAZIL = ['#91705a', '#5d4437', '#c0a088'];     // the rough shell of a Brazil nut
    const IVORY = ['#f6e8c6', '#d8bd8a', '#fffaea'];      // white nuts
    const MACADAMIA = ['#94502a', '#67331b', '#cc8a5c'];  // a macadamia's shining shell
    const CONE = ['#a86f43', '#74452a', '#d5a171'];       // the scales of a pine cone
    const CHESTNUT = ['#74331c', '#4b1e14', '#b56a42'];   // a chestnut
    const BURR = ['#b8c445', '#8a9a30', '#dfe68a'];       // its spiny coat
    const COCONUT = ['#8f5f3c', '#653f27', '#b98a60'];    // a coconut's hair
    const BLACK = ['#3a3335', '#231e22', '#6d6264'];      // stripes, and black sesame
    const INK = ['#504649', '#262023', '#857a7c'];        // black sesame
    const RUSSET = ['#8a3f20', '#5b2616', '#c47a4c'];     // the chestnut in the light: redder than the one behind it
    const PEPITA = ['#557f3c', '#38592d', '#9dbf6c'];     // a shelled pumpkin seed
    const DISH = ['#d9573f', '#a93a30', '#f08e72'];       // the bowl of sesame
    const SESAME = ['#f8ecca', '#c9a562', '#fffaea'];     // pale sesame, its shadow deep enough to part one seed from the next

    const BLOSSOM = ['#fdeaee', '#efb9c9', '#ffffff'];    // the flower of an almond tree
    const SKIN = '#8f5b38';                               // brown skin that is left on a Brazil nut
    const HULLED = ['#d9ceb2', '#b3a584', '#f1ead6'];     // a shelled sunflower seed

    // ── Outlines through points ──────────────────────────────────────────────

    /** Numbers written as short as they can be: no spaces before a minus, no zero before a point. */
    const row = a => a.map(v => String(Math.round(v * 10) / 10 || 0).replace(/^(-?)0\./, '$1.')).reduce((s, v) => s + (s && v[0] !== '-' ? ' ' : '') + v, '');
    /** A soft outline through the points [x, y, 1 if it is a corner], written in steps; open: a line and not a body. */
    function soft(p, open) {
      const n = p.length, q = i => (open ? p[Math.max(0, Math.min(n - 1, i))] : p[(i + n) % n]), r = v => Math.round(v * 10) / 10;
      const arm = (i, s) => { const a = q(i), b = q(i + s), c = q(i - s); return a[2] ? [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3] : [a[0] + (b[0] - c[0]) / 6, a[1] + (b[1] - c[1]) / 6]; };
      let [x, y] = p[0].map(r), d = 'M' + row([x, y]), was = '';
      for (let i = 0; i < (open ? n - 1 : n); i++) {
        const e = q(i + 1).map(r), c = i && !q(i)[2] ? 's' : 'c', v = [...(c === 's' ? [] : arm(i, 1)), ...arm(i + 1, -1), e[0], e[1]].map((z, j) => z - (j % 2 ? y : x)), t = row(v);
        d += c === was ? (t[0] === '-' ? t : ' ' + t) : c + t; was = c; [x, y] = e;
      }
      return d + (open ? '' : 'z');
    }
    /**
     * A body through points, with its shadow: the outline in the darker tone, and over it the same points in its own colour,
     * those on the right and the lower side drawn in by `off`. The light keeps its place however the thing is turned.
     */
    function body(p, t, off = [-3, -2.6]) {
      const n = p.length, m = Math.hypot(...off), area = p.reduce((s, a, i) => s + a[0] * p[(i + 1) % n][1] - p[(i + 1) % n][0] * a[1], 0) > 0 ? 1 : -1;
      const lit = p.map((a, i) => { const b = p[(i + n - 1) % n], c = p[(i + 1) % n], vx = c[0] - b[0], vy = c[1] - b[1], l = Math.hypot(vx, vy) || 1, f = -(vy * off[0] - vx * off[1]) / l / m * area, k = f > 0 ? f : f * .25 / m; return [a[0] + off[0] * k, a[1] + off[1] * k, a[2]]; });
      return flat(soft(p), B.tone(t)[1]) + flat(soft(lit), B.tone(t)[0]);
    }
    /** Points somewhere else: turned by some degrees and scaled round (0, 0), and moved to (x, y). */
    const at = (p, x, y, turn = 0, k = 1, kx = k) => { const a = turn * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return p.map(([u, v, e]) => [x + u * kx * c - v * k * s, y + u * kx * s + v * k * c, e]); };
    /** Both sides of a thing of which the right one is given, from its top to its foot. */
    const both = p => [...p, ...p.filter(q => q[0] > 0).reverse().map(([x, y, e]) => [-x, y, e])];
    /** A furrow from the first point to the last, bent by the middle one: thin at its ends, w thick between them. */
    function furrow([a, b, c], w = 1) {
      const m = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx = -(c[1] - a[1]) / m * w, ny = (c[0] - a[0]) / m * w;
      return `M${row(a.slice(0, 2))}q${row([b[0] + nx - a[0], b[1] + ny - a[1], c[0] - a[0], c[1] - a[1]])}q${row([b[0] - nx - c[0], b[1] - ny - c[1], a[0] - c[0], a[1] - c[1]])}z`;
    }
    /** A whole picture made a little smaller round its middle, and moved, so that it keeps inside the square. */
    const fit = (s, k, dx = 0, dy = 0) => put(s, 50 - 50 * k + dx, 50 - 50 * k + dy, 0, k);
    /** A body along a bent line of [x, y, half its width there], with a round end at both sides. */
    function bent(l) {
      const n = l.length, dir = i => { const a = l[Math.max(0, i - 1)], b = l[Math.min(n - 1, i + 1)], m = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / m, (b[1] - a[1]) / m]; };
      const side = s => l.map(([x, y, w], i) => { const [u, v] = dir(i); return [x + s * v * w, y - s * u * w]; }), cap = (i, s) => { const [x, y, w] = l[i], [u, v] = dir(i); return [x + s * u * w, y + s * v * w]; };
      return [...side(1), cap(n - 1, 1), ...side(-1).reverse(), cap(0, -1)];
    }
    /** A body whose marks are cut at its edge: the outline again, for what runs over it. */
    const cut = (p, t, off, inside) => solid(soft(p), t, { off, inside });
    /** Fine marks, each from its first point to its last, drawn towards the middle one. */
    const marks = (l, colour, w, more) => line(l.map(([a, b, c]) => `M${row(a.slice(0, 2))}q${row([b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]])}`).join(''), colour, w, more);
    /** A leaf with teeth, from its stalk to its tip: n teeth on a side, w wide. */
    function toothed(x0, y0, x1, y1, w, n, deep = 1.6) {
      const m = Math.hypot(x1 - x0, y1 - y0), side = s => Array.from({ length: n * 2 - 1 }, (_, i) => { const t = (i + 1) / (n * 2), f = Math.pow(Math.sin(Math.PI * Math.pow(t, .8)), .62) * w / 2; return [s * (f + (i % 2 ? -deep * .5 : deep * .6)), -t * m - (i % 2 ? 0 : deep), i % 2 ? 0 : 1]; });
      return at([[0, 0, 1], ...side(1), [0, -m, 1], ...side(-1).reverse()], x0, y0, Math.atan2(x1 - x0, y0 - y1) * 180 / Math.PI);
    }

    // ── Almonds ──────────────────────────────────────────────────────────────

    const almond = both([[0, -29, 1], [9, -17], [16, -1], [14.6, 16], [7, 25], [0, 26.5]]);
    const nut = (x, y, t, k) => body(at(almond, x, y, t, k), ALMOND, [-3.4, -2.8])
      + marks([[-.7, -6, 14], [-.42, -17, 6], [-.16, -10, 21], [.14, -20, 15], [.42, -11, 20], [.72, -5, 11]].map(([s, a, b]) => at([[s * 14 * (1 - Math.abs(a) / 38), a], [s * 20, (a + b) / 2], [s * 15 * (1 - b / 60), b]], x, y, t, k)), ALMOND[1], 1.2);

    A.mandel = { face: [30, 67, .74], draw: () => {
      const S = (k, kx) => at(almond, 67, 36, 24, k, kx), petals = [0, 1, 2, 3, 4].map(i => body(at([[0, 0, 1], [7, -5], [9, -12.4], [4.6, -18], [0, -15.6, 1], [-4.6, -18], [-9, -12.4], [-7, -5]], 21, 21, i * 72 + 8, 1.04), BLOSSOM, [-1.6, -1.4])).join('');
      return leaf(28, 22, 49, 3.4, 13, 'leaf') + petals + flat(oval(20.6, 20.6, 4.2), C.pink[0]) + dots([[17, 13.6], [25, 14], [28, 20.6], [24, 27], [16, 26.6], [13, 19.6]].map(q => [...q, 1.1]), C.amber[0])
        + cut(S(1.24, 1.44), PITTED, [-3, -2.6], dots([[86, 19], [87, 31], [83, 43], [76, 53], [66, 61], [54, 61.6], [47.6, 54], [47.6, 42], [52, 30], [59, 20], [68, 12], [78, 8.6]].map(([x, y], i) => [x, y, i % 2 ? 1.1 : 1.4]), PITTED[1]))
        + flat(soft(S(1.03, 1.12)), '#a06d3a') + nut(66.6, 37.4, 24, .92)
        + nut(68, 80, 82, 1.02) + nut(30, 66, -14, 1.16) + glint('M18.4 65c0-6 1.2-11 3-15', 3.8, .4) + glint('M52 74.6c5-2.4 9-3 13-3', 3, .35);
    } };

    // ── Hazelnuts ────────────────────────────────────────────────────────────

    const hazel = both([[0, -20, 1], [4.6, -16], [12.6, -10], [16.6, 0], [14.6, 10.6], [7.6, 16], [0, 17]]);
    const stripes = (x, y, t, k) => marks([-.8, -.4, .1, .5].map(s => at([[s * 7, -13], [s * 22, -2], [s * 14, 12]], x, y, t, k)), HAZEL[1], 1.1, ' opacity=".6"');
    const husk = [[0, 22], [-13, 18], [-20, 6], [-23, -6], [-27, -18, 1], [-20, -14], [-16.4, -7, 1], [-17, -18], [-13, -30, 1], [-8, -20], [-5, -8, 1], [-3, -20], [3, -29, 1], [6, -18], [8, -7, 1], [12, -17], [19, -26, 1], [18, -14], [19, -7, 1], [23, -11], [28, -14, 1], [24, -2], [20, 8], [13, 18]];
    /** A nut in its green husk, hanging from (x, y): the tip points down when t is 180. */
    function hanging(x, y, t) {
      const [q] = at([[0, -15]], x, y, t);
      return body(at(hazel, q[0], q[1], t, 1.12), HAZEL, [-3, -2.6]) + stripes(q[0], q[1], t, 1.12)
        + body(at(husk, x, y, t, .98), HUSK, [-2.2, -2]) + marks([[-22, -7], [-13, -20], [1, -19], [14, -17], [23, -5]].map(([u, v]) => at([[u * .2, 18], [u * 1.02, 8], [u, v]], x, y, t, .98)), HUSK[2], 1.2);
    }
    A.hasselnotter = { face: [50, 76, .85], draw: () =>
      fit(body(toothed(47, 16, 97, 25, 36, 7, 2.2), 'leaf', [-2.4, -2]) + marks([[[47, 16], [70, 19.6], [92, 24]], [[59, 18], [66, 13], [70, 7]], [[73, 20], [79, 15], [84, 12]], [[62, 17], [68, 24], [72, 32]], [[78, 21], [83, 26], [87, 31]]], C.leaf[2], 1.5)
      + line('M45 4C47 12 44 17 36 21M46 13C52 18 58 20 64 23', C.brown[0], 3.2)
      + hanging(70.6, 31, 153) + hanging(29.6, 30.6, 202)
      + cut(at(hazel, 50, 75, 8, 1.3), HAZEL, [-4, -3.4], stripes(50, 75, 8, 1.3) + flat(soft(at([[-18, 9.4, 1], [0, 6.6], [18, 9.4, 1], [14, 20], [-14, 20]], 50, 75, 8, 1.3)), C.cream[1]) + flat(soft(at([[-20, 9.4, 1], [-2, 6.4], [13, 8.4, 1], [9, 13.6], [-3, 15], [-16, 14]], 50, 75, 8, 1.3)), C.cream[0]) + marks([at([[-18, 9.4], [0, 4.4], [18, 9.4]], 50, 75, 8, 1.3)], HAZEL[2], 1.6))
      + glint('M34 74c0-5 2-8.6 5-11', 4, .45), .95, -.4, .6) };

    // ── Walnuts ──────────────────────────────────────────────────────────────

    A.valnotter = { face: [27, 41, .85], draw: () => {
      const whole = [[43, 2], [55, 4.4], [67, 13], [74, 26], [74, 42], [67, 57], [54, 67], [39, 70], [23, 66], [11, 56], [5, 42], [6, 26], [14, 13], [28, 5]];
      const rim = [[69, 37], [81, 39], [92, 47], [97.4, 60], [96, 76], [87, 89], [73, 96], [58, 94], [46, 86], [39, 73], [41, 57], [52, 43]];
      const lobe = [[1.6, -19], [6, -23], [12, -22], [15, -17, 1], [21, -15], [23, -7], [20.4, -3.6, 1], [25, 2], [23, 9], [18.8, 9.6, 1], [18.6, 16], [12, 20], [9.6, 17.6, 1], [6, 22], [2, 19], [3, 10], [1, 0], [2.6, -9]];
      const folds = [[[15, -17], [13, -10], [7, -13]], [[20.4, -3.6], [14, -7], [9, -1]], [[18.8, 9.6], [14, 4], [7, 9]], [[9.6, 17.6], [8, 13], [13, 12]]];
      const K = (p, s) => at(p.map(([x, y, e]) => [s * x, s > 0 ? y : y * .96 + .6, e]), 68.4, 67, 14, 1.08), scale = k => at(rim, 68.6 * (1 - k), 67 * (1 - k), 0, k);
      return cut(whole, WALNUT, [-5, -4],
        line('M38 7C31 11 31 16 25 18M37 19C31 20 32 27 26 29C22 31 23 35 18 37M44 24C41 28 44 32 40 36C36 39 39 44 34 47M16 17C12 21 15 25 10 28M9 38C14 41 11 46 16 49C20 51 18 56 23 58M45 45C40 48 43 54 37 57C33 59 35 63 31 65M28 52L31 47M62 17C66 20 63 24 68 27M61 32C66 34 63 39 67 42M58 50L63 53', WALNUT[1], 1.9)
        + flat('M42 0C52 14 55 30 53 44C52 54 47 64 39 72H49C56 62 60 52 60 41C60 27 55 12 47 0z', WALNUT[1]) + flat('M41 0C50 14 53 30 51 44C50 54 45 64 38 72H43.6C51 62 55 52 55.4 41C55.6 27 51 12 45 0z', WALNUT[2]))
        + glint('M12.6 34c.6-7 3.4-12.4 7.6-15.6', 4, .4)
        + body(rim, WALNUT, [-2.4, -2.2]) + flat(soft(scale(.88)), WALNUT[2]) + flat(soft(scale(.81)), '#8a5c30')
        + body(K(lobe, 1), KERNEL, [-1.8, -1.6]) + body(K(lobe, -1), KERNEL, [-1.8, -1.6]) + marks([1, -1].flatMap(v => folds.map(f => K(f, v))), KERNEL[1], 2);
    } };

    // ── Cashews ──────────────────────────────────────────────────────────────

    // Bent like a comma: a fat end, a thick back and a slim end, and only a notch between them
    const back = [[-14, 14, 8.6], [-17.4, 4.4, 11], [-13, -6, 12.8], [-1, -11, 13.6], [11.4, -7, 11.8], [17.4, 2, 9.2], [17.4, 10, 6.6]];
    /** s: 1 bent one way, -1 the other. */
    const cashew = (x, y, t, k, s = 1, tone = CASHEW) => {
      const T = p => at(p.map(([u, v]) => [s * u, v]), x, y, t, k), seam = T([[20.6, 8], [20, -.6], [12.8, -9.6], [1, -13.8], [-10, -11]]);
      return body(T(bent(back)), tone, [-3.6, -3]) + line(soft(seam, 1), tone[1], 1.7);
    };

    A.cashewnotter = { face: [42, 21, .66], draw: () =>
      fit(leaf(62, 30, 98, 8, 21, 'deep') + leaf(66, 36, 99, 36, 16, 'leaf')
      + cashew(21, 73, -108, 1, 1, TOASTED) + cashew(39, 30, 6, 1.32) + cashew(65, 71, 176, 1.26, -1)
      + glint('M9.4 34c0-6.4 2.4-11.6 6.6-15', 4.2, .85) + glint('M36.4 70c-.6-3.6 0-6.8 1.4-9.4', 3.8, .85), .94, 1.8, .4) };

    // ── Peanuts ──────────────────────────────────────────────────────────────

    const pod = [[0, -37], [9, -35], [16, -27], [16.6, -16], [12.6, -4], [15, 7], [20, 17], [19, 29], [11, 37], [0, 39], [-11, 37], [-19, 29], [-20, 17], [-15, 7], [-12.6, -4], [-16.6, -16], [-16, -27], [-9, -35]];
    A.jordnotter = { face: [27.4, 65, .66], draw: () => {
      const W = p => at(p, 34, 48, 18, 1.18), H = (p, k = 1) => at(p, 71, 60, 24, 1.02 * k), wide = y => 14 + 4 * Math.sin((y - 4) / 12);
      const pits = [-30, -21, -12, -3, 6, 15, 24, 32].flatMap((y, j) => (j % 2 ? [-.7, -.24, .26, .72] : [-.48, .02, .5]).map(s => [s * wide(y) * (Math.abs(y) > 28 ? .85 : 1), y - s * s * 3]));
      const [[ax, ay], [bx, by]] = H([[0, -18], [0, 18]]);
      return line('M46 8Q48 4 51.6 3', PITTED[1], 4) + body(W(pod), PITTED, [-4, -3.4])
        + line(W(pits).map(([x, y]) => `M${row([x, y])}l-1 3`).join(''), PITTED[1], 3.7) + line([-.94, -.02, .92].map(s => soft(W([-32, -16, -4, 10, 22, 33].map(y => [s * wide(y) * (Math.abs(y) > 30 ? .7 : 1) + 3 * (1 - Math.abs(s)), y])), 1)).join(''), PITTED[2], 1.2, ' opacity=".7"')
        + body(H(pod), PITTED, [-2, -2]) + flat(soft(H(pod.map(([x, y]) => [x * .84, y * .9]))), PITTED[2]) + flat(soft(H(pod.map(([x, y]) => [x * .75, y * .85]))), C.cream[1])
        + ball(ax, ay, 11.6, PEANUT, { off: [-2.6, -2.2] }) + solid(oval(bx, by, 13, 14.4, 24), PEANUT, { off: [-3, -2.6] })
        + glint(`M${row([ax - 6, ay])}c.2-3 1.6-5 3.6-6.4M${row([bx - 7.6, by])}c.2-3.6 1.8-6 4.4-7.6`, 2.8, .5);
    } };

    // ── Pistachios ───────────────────────────────────────────────────────────

    const valve = [[1, 28], [-10, 25], [-18, 14], [-20, 0], [-17.4, -15], [-10.6, -25.6], [-7.4, -25], [-8, -15], [-7, -3], [-3.6, 9], [1, 17]], green = both([[0, -21], [8, -16], [12, -4], [10, 10], [0, 22]]);
    const kernel = (x, y, t, k, skin) => cut(at(green, x, y, t, k), PISTACHIO, [-2.6, -2.2], flat(soft(at(skin, x, y, t, k)), VIOLET[0]) + marks([at([[-5, -13], [-8, -3], [-5, 7]], x, y, t, k)], PISTACHIO[2], 1.8));
    function pistachio(x, y, t, k) {
      const T = p => at(p, x, y, t, k);
      return flat(soft(T([[0, 24], [-14, 10], [-13, -12], [-9, -23], [0, -14], [9, -23], [13, -12], [14, 10]])), '#93704e')
        + kernel(...T([[0, -1]])[0].slice(0, 2), t, k, [[3, -26], [18, -20], [16, 20], [3, 20], [6, 4], [5, -10]])
        + body(T(valve.map(([u, v, e]) => [1 - u, v, e])), SHELL, [-2.8, -2.4]) + body(T(valve), SHELL, [-2.8, -2.4]);
    }
    A.pistagenotter = { face: [32, 82, .55], draw: () =>
      pistachio(70, 33, 38, 1.1) + pistachio(31, 53, -14, 1.5)
      + kernel(77, 80, 68, 1.02, [[-18, -24], [-6, -24], [-5, -8], [-7, 6], [-3, 24], [-18, 20]])
      + glint('M7.6 58c-1.4-7-1-13 .8-18.6', 3.8, .8) };

    // ── Pecans ───────────────────────────────────────────────────────────────

    function pecan(x, y, t, k) {
      const T = p => at(p, x, y, t, k), side = [[-1, -26], [3, -31], [9.6, -30], [14.6, -24], [16, -16], [15, -12, 1], [18, -6], [18.4, 2], [17, 6.4, 1], [18, 13], [15.4, 22], [10, 29], [3.6, 31], [-1, 27]];
      const other = p => p.map(([u, v, e]) => [-u, v * .98 + .8, e]), two = l => [...l, ...l.map(other)].map(T);
      return body(T(side), PECAN, [-2.6, -2.2]) + body(T(other(side)), PECAN, [-2.6, -2.2])
        + flat(two([[[7, -24.6], [13, 0], [7.4, 24]]]).map(f => furrow(f, 1.7)).join('') + furrow(T([[0, -27], [0, 0], [0, 28]]), 5.4), PECAN[1]) + marks(two([[[15, -12], [12.6, -11.6], [11, -9]], [[17, 6.4], [14, 7], [12, 9.6]], [[4.4, -14], [7, -13.6], [9.4, -15]], [[5, 4], [7.6, 4.4], [10, 2.6]], [[4, 17], [6.4, 17.6], [8.6, 16.4]]]), PECAN[1], 1.5)
        + marks([[[-6, -26], [-11, -25], [-13, -18]], [[-15.4, -4], [-15.8, 0], [-15, 4]], [[4, -26], [8.6, -27], [11.6, -23]], [[3.6, -8], [5, -2], [4.4, 1]]].map(T), PECAN[2], 1.9);
    }
    A.pekannotter = { face: [66, 40, .72], draw: () => {
      const shell = both([[0, -39, 1], [5, -31], [14, -17], [18, 0], [15, 18], [6, 32], [0, 38, 1]]), T = p => at(p, 67, 40, 24, 1.06);
      return cut(T(shell), PECAN_SHELL, [-4.4, -3.6], flat([[[-1, -38], [-7, -26], [-9, -10]], [[1, -38], [2, -26], [0, -14]], [[2, -36], [11, -24], [13, -8]], [[-14, -8], [-17, 2], [-14, 12]], [[13, 6], [13, 20], [4, 34]], [[-5, -22], [-6, -14], [-4, -6]]].map(f => furrow(T(f), 2.2)).join(''), PECAN[1]))
        + glint('M52 42c0-8 3-14 7-19', 4, .4) + pecan(25, 52, -12, 1.24) + pecan(66, 75.4, 66, 1.02);
    } };

    // ── Brazil nuts ──────────────────────────────────────────────────────────

    // Three-sided, like a segment of an orange: a round back, and from end to end a blunt ridge between the side in the light and the side in the shade
    const wedge = [[-37, 8], [-34, -3], [-24, -14], [-9, -20], [7, -20.6], [22, -16], [34, -5], [37.6, 8], [32, 14.4], [18, 17], [0, 18.4], [-18, 17], [-32, 14]];
    const under = [[-39, 9, 1], [-20, 1], [2, -3], [23, .6], [39, 9, 1], [35, 18], [18, 22], [0, 23], [-18, 22], [-35, 18]];
    /** s: -1 with the ridge the other way up. */
    function brazil(x, y, t, k, s = 1) {
      const T = p => at(p.map(([u, v, e]) => [u, v * s, e]), x, y, t, k), M = l => l.map(T);
      return cut(T(wedge), BRAZIL, [-2.8, -2.6], flat(soft(T(under)), '#745445')
        + marks(M([[[-31, -1], [-22, -9], [-13, -11]], [[-6, -15], [5, -16], [13, -13]], [[-17, -5], [-9, -9], [0, -9.6]], [[8, -8], [18, -7], [26, -2]], [[20, -12], [25, -9], [29, -5]]]), BRAZIL[1], 1.8)
        + marks(M([[[-26, 9], [-17, 5], [-8, 4.6]], [[4, 3], [15, 4], [23, 8]], [[-13, 11], [0, 9], [11, 11.6]]]), BRAZIL[1], 1.8)
        + line(soft(T([[-35, 6.6], [-19, .4], [2, -3.4], [22, 0], [35.6, 6.6]]), 1), BRAZIL[2], 2.4));
    }
    A.paranotter = { face: [61, 77, .72], draw: () => {
      const T = p => at(p, 60, 77, -8, 1.06, 1.1);
      return fit(brazil(73, 27, 36, .84, -1) + brazil(52, 40, -34, .96) + brazil(24, 49, -80, 1.12)
        + cut(T([[-34, 8], [-31, -4], [-20, -13], [-5, -17.6], [12, -16.4], [26, -9], [34.6, 4], [30, 13.6], [16, 18], [-6, 18.6], [-26, 15.6]]), IVORY, [-4, -3.6],
          flat([[[-36, 7], [-20, -16], [6, -17.4]], [[16, -17], [29, -10], [36, 6]], [[-27, 15], [-6, 14.4], [20, 18]]].map(f => furrow(T(f), 5)).join(''), SKIN) + marks([[[-27, 6], [-10, -2.4], [8, -3.4]], [[14, -2.6], [22, -1], [27, 4]]].map(T), IVORY[1], 2)), .96, -1.4, .2);
    } };

    // ── Macadamias ───────────────────────────────────────────────────────────

    A.macadamianotter = { face: [33, 39, 1], draw: () => {
      // where the shell is broken out: an edge with a few blunt corners, and the shell's thickness round it
      const hole = [[50, 53], [56, 45, 1], [64, 44], [72, 41.4, 1], [80, 47], [86, 55, 1], [85, 64], [82, 74, 1], [72, 77], [63, 78, 1], [54, 72], [48, 63, 1]], H = k => soft(at(hole, 67 * (1 - k), 60 * (1 - k), 0, k));
      return leaf(56, 24, 97, 5, 20, 'deep') + leaf(58, 30, 98, 33, 16, 'leaf')
        + ball(34, 37, 32.6, MACADAMIA, { off: [-6, -5], inside: dots([[20, 56], [29, 60], [53, 42], [43, 22], [52, 28], [25, 16], [38, 62]].map(q => [...q, .9]), MACADAMIA[2]) + flat(oval(44, 10.6, 4, 2.4, 18), MACADAMIA[2]) })
        + glint('M9.6 37c0-9 5-16 12-20', 6, .5)
        + ball(68, 65, 30, MACADAMIA, { off: [-4.6, -4], inside: flat(H(1.12), MACADAMIA[1]) }) + flat(H(1.06), C.tan[2]) + flat(H(.9), MACADAMIA[1])
        + ball(66, 61, 16.6, IVORY, { off: [-3, -2.6] }) + glint('M55.6 59c.4-4 2.4-6.6 5.4-8.4', 3.4, .95) + glint('M41.4 72c1.6 6 4.6 10.6 9 14', 3.8, .35)
        + ball(21, 81, 14.6, IVORY, { off: [-3, -2.6] }) + glint('M11.6 79c.4-3.6 2.2-6 4.8-7.4', 3.2, .95);
    } };

    // ── Pine nuts ────────────────────────────────────────────────────────────

    A.pinjenotter = { face: [41, 34, .85], draw: () => {
      // the cone leans a little; its scales stand open, the lower before the upper, each with a pale lip where the light falls
      const lean = p => at(p, 42, 38, -14, 1.04), dark = '#5f3722';
      const scale = [[-8, 8], [-11, -2], [0, -10.8], [11, -2], [8, 8]];
      const rows = [[-31, [0], .74], [-25, [-9, 9], .84], [-15.6, [-18, 0, 18], .98], [-5, [-27, -9.4, 9.4, 27], 1.06], [6, [-32, -18.6, 0, 18.6, 32], 1.08], [17, [-27, -9.6, 9.6, 27], 1.08], [27, [-18, 0, 18], 1.04], [34.6, [-7.6, 7.6], .92]];
      const pine = [[0, -18, 1], [3.6, -10], [6, 0], [5.4, 8.6], [0, 12.6], [-5.4, 8.6], [-6, 0], [-3.6, -10]];
      const pinenut = (x, y, t, k) => cut(at(pine, x, y, t, k), IVORY, [-2.2, -2], flat(oval(...at([[0, -18]], x, y, t, k)[0].slice(0, 2), 4.6), C.tan[0]));
      return fit(line('M70 40L99 12M71 44L99 27M66 36L88 3', C.leaf[1], 2.4) + line('M68 38L95 6M71 42L98 20M71 47L98 35M64 34L79 3', C.leaf[0], 2.2)
        + flat(soft(lean([[0, -30], [16, -22], [30, -4], [32, 10], [22, 30], [0, 39], [-22, 30], [-32, 10], [-30, -4], [-16, -22]])), dark)
        + rows.map(([y, xs, k]) => {
          const T = p => xs.map(x => { const [[a, b]] = lean([[x, y + Math.abs(x) * .1]]); return at(p, a, b, x * 1.1 - 14, k); });
          return flat(T(scale).map(p => soft(p)).join(''), CONE[0], ` stroke="${dark}" stroke-width="1.1"`) + marks(T([[-5, -3.6], [0, -8], [5, -3.6]]), CONE[2], 2.5);
        }).join('')
        + pinenut(87, 64, 24, 1.06) + pinenut(66, 73, -40, 1.12) + pinenut(20, 86, 66, 1.22) + pinenut(83, 88, -76, 1.22) + pinenut(49, 84, 14, 1.24), .975, .2, 1.1);
    } };

    // ── Chestnuts ────────────────────────────────────────────────────────────

    const chest = both([[0, -21, 1], [3, -17], [13, -13], [21, -2], [21, 9], [12, 16.4], [0, 17.4]]);
    function chestnut(x, y, t, k, tone, scar = '') {
      const T = p => at(p, x, y, t, k);
      return flat(soft(T([[-2.4, -17], [-2.6, -23, 1], [-.9, -21.6, 1], [0, -24.4, 1], [1, -21.6, 1], [2.6, -23, 1], [2.4, -17]])), C.tan[0])
        + cut(T(chest), tone, [-3.6, -3], (scar && flat(soft(T([[-23, 11.4, 1], [-8, 7.6], [8, 7.6], [23, 11.4, 1], [16, 23], [-16, 23]])), C.tan[1]) + flat(soft(T([[-24, 10.4, 1], [-9, 6.8], [7, 6.8], [19.4, 9, 1], [15, 14.6], [-2, 15.8], [-16, 16]])), C.tan[0])) + marks([[[-1.6, -16], [-9, -9], [-11, 2]], [[1.6, -16], [9, -9], [11, 2]]].map(T), CHESTNUT[2], 1.1, ' opacity=".55"'));
    }
    A.kastanjer = { face: [65, 77, .85], draw: () => {
      const spines = (n, r0, r1, g) => Array.from({ length: n * 2 }, (_, i) => { const a = (i * 180 / n + g + (i % 2 ? 0 : [0, 3, -2][i / 2 % 3])) * Math.PI / 180, r = i % 2 ? r0 : r1 - [0, 4, 1, 5, 2][i / 2 % 5]; return `${i ? '' : 'M'}${row([43 + r * 1.02 * Math.cos(a), 42 + r * Math.sin(a)])}${i ? ' ' : 'L'}`; }).join('') + 'z';
      // it has burst in four flaps, so that the opening has four corners
      const open = [[13, 23, 1], [25, 20], [38, 14, 1], [53, 16], [70, 18, 1], [71, 31], [77, 46, 1], [68, 58], [58, 70, 1], [40, 68], [22, 66, 1], [18, 53], [9, 42, 1], [14, 33]], lie = k => soft(at(open, 43 * (1 - k), 42 * (1 - k), 0, k));
      return fit(flat(spines(30, 33, 43, 5), BURR[1]) + flat(spines(30, 32, 42, 11), BURR[0]) + flat(lie(1.02), BURR[1]) + flat(lie(.97), BURR[2]) + solid(lie(.87), C.cream, { off: [3, 2.6] })
        + chestnut(58, 39, 16, .98, CHESTNUT) + chestnut(31, 44, -12, 1.08, RUSSET) + glint('M14.6 43c.8-4.6 3-7.6 6.4-9.2', 3.4, .5) + glint('M53 28c2-1.4 4-2 6-2', 2.6, .4)
        + chestnut(66, 75, 8, 1.28, RUSSET, 1) + glint('M45.4 74c.8-6 4.4-10 9.4-12', 4.4, .5), 1, 3.4, .8);
    } };

    // ── Coconut ──────────────────────────────────────────────────────────────

    A.kokos = { face: [26, 55, .75], draw: () => {
      // hair that lies one way round, in tufts of unlike length
      const shag = (x, y, r, n, h) => 'M' + Array.from({ length: n * 2 }, (_, i) => { const j = i >> 1, a = (i + (i % 2 ? 0 : [.3, -.2, .5, 0, .2][j % 5])) * Math.PI / n, q = i % 2 ? r + [0, .6, -.4][j % 3] : r + h * [1, .3, .6, .2, .8, .3, .5, .1][j * 3 % 8]; return row([x + q * Math.cos(a + (i % 2 ? 0 : .07)), y + q * Math.sin(a + (i % 2 ? 0 : .07))]) + (i ? ' ' : 'L'); }).join('') + 'z';
      const hair = (l, c, w) => marks(l.map(([r, a, b]) => [[a], [(a + b) / 2, 1 / Math.cos((b - a) * Math.PI / 360)], [b]].map(([t, k = 1]) => [38 + r * k * Math.cos(t * Math.PI / 180), 39 + r * k * Math.sin(t * Math.PI / 180)])), c, w);
      return solid(shag(39, 39, 35.4, 46, 3.4), COCONUT, { off: [-5, -4], inside:
          hair([[31, 100, 140], [31, 160, 196], [27, 118, 150], [25, 166, 200], [30, 300, 336], [26, 330, 360], [21, 100, 140], [20, 160, 190], [31, 212, 240], [32, 20, 40], [15, 96, 130], [33, 262, 284]], COCONUT[1], 1.7) + hair([[34, 130, 160], [33.6, 196, 220], [29, 140, 168], [23, 134, 162], [29, 206, 230], [32, 312, 330], [18, 110, 146], [31, 246, 264], [24, 96, 116], [27, 340, 356]], COCONUT[2], 1.5) })
        + flat(oval(30, 25, 5.4, 4.6, -30) + oval(46, 20, 5.4, 4.6, 14) + oval(42.4, 34, 5.2, 4.8), '#3f2519') + line('M27 23.4q1-1.8 3-2M43 18.4q1-1.8 3-2M39.4 32.4q1-1.8 3-2', COCONUT[0], 1.2)
        + solid(shag(66, 66, 30, 40, 2.8), COCONUT, { off: [-2.4, -2] }) + flat(oval(65.8, 65.8, 28), '#5a3521') + flat(oval(65.6, 65.6, 26.2), C.white[1]) + flat(oval(64.8, 64.6, 25.2), '#fffdf6')
        + flat(oval(65.2, 65.4, 16), '#d3c39c') + flat(oval(66.9, 67.4, 13.4), '#eee4c8');
    } };

    // ── Sunflower seeds ──────────────────────────────────────────────────────

    const kern = both([[0, -21, 1], [6, -11], [11, 4], [7, 15.4], [0, 18]]);
    const striped = (x, y, t, k) => { const T = p => at(p, x, y, t, k); return cut(T(kern), C.white, [-2, -1.8], flat([-1, -.5, 0, .5, 1].map((s, i) => furrow(T([[s, -20], [s * 14, 0], [s * 4.6, 18]]), i % 2 ? 2.6 : 3.4)).join(''), BLACK[0])); };
    A.solrosfron = { face: [41, 39, .74], draw: () => {
      const M = [41, 39], ring = (n, r, w, g, r0 = 17) => Array.from({ length: n }, (_, i) => { const a = (g + i * 360 / n + [0, 3, -2][i % 3]) * Math.PI / 180, l = r - [0, 2.4, .8, 3.4][i % 4], q = (u, v) => [M[0] + u * Math.sin(a) + v * Math.cos(a), M[1] - u * Math.cos(a) + v * Math.sin(a)]; return soft([q(r0, -w * .6), q((r0 + l) / 2 + 1, -w), [...q(l, 0), 1], q((r0 + l) / 2 + 1, w), q(r0, w * .6)]); }).join('');
      // the seeds in a sunflower stand in spirals: every one a golden angle further than the last
      const disc = Array.from({ length: 34 }, (_, i) => { const a = i * 2.39996, r = 3.55 * Math.sqrt(i + .6); return `M${row([M[0] - .6 + r * Math.cos(a), M[1] - .6 + r * Math.sin(a)])}h.1`; });
      return fit(leaf(22, 56, 3, 84, 20, 'leaf') + flat(ring(15, 38.6, 5.4, 12), C.yellow[1]) + flat(ring(15, 38.4, 5, 0), C.yellow[0])
        + ball(...M, 23, 'soil', { off: [-3.4, -2.8] }) + line(disc.slice(0, 9).join(''), C.leaf[2], 2) + line(disc.slice(9).join(''), C.amber[1], 2.7)
        + striped(85, 50, 30, 1.06) + body(at(kern, 23, 88, -98, .9), HULLED, [-2, -1.8]) + striped(47, 76, -34, 1.16) + striped(83, 80, 58, 1.12) + striped(65, 73, 6, 1.36), .97, -1.6, 1);
    } };

    // ── Pumpkin seeds ────────────────────────────────────────────────────────

    const pip = both([[0, -20, 1], [6, -11], [11.8, 4], [8, 15.6], [0, 18.4]]);
    const seed = (x, y, t, k, c) => body(at(pip, x, y, t, k), c, [-2.4, -2.2]) + line(soft(at(pip, x - .6, y - .4, t, k * .72)), c === PEPITA ? c[2] : c[1], 1.4);
    A.pumpafron = { face: [38, 74, .6], draw: () => {
      // half a pumpkin, leaning, with the cut towards us, for the seeds to lie before
      const N = p => at(p, 44, 40, -10, 1), half = [[0, -26], [10, -33], [23, -32], [34, -23], [40, -8], [38, 10], [29, 25], [13, 32], [-13, 32], [-29, 25], [-38, 10], [-40, -8], [-34, -23], [-23, -32], [-10, -33]], hollow = [[0, -15], [10, -19], [21, -13], [25, 0], [20, 13], [8, 19], [-8, 19], [-20, 13], [-25, 0], [-21, -13], [-10, -19]];
      const small = [[-12, -7, -30], [1, -9, 14], [12, -5, 48], [-15, 5, -74]];
      return fit(body(N([[-6, -25], [-4, -34], [-9, -40], [-3, -44], [5, -42], [6, -34], [8, -25]]), 'leaf', [-2.4, -1]) + body(N(half), 'orange', [-3.4, -3]) + flat(soft(at(N(half), 44 * .13, 40 * .13, 0, .87)), C.amber[2]) + flat(soft(N(hollow)), C.orange[0])
        + marks([[[-20, -8], [-10, 0], [-14, 12]], [[-6, -15], [-3, -4], [-7, 8]], [[7, -15], [6, -6], [9, 6]], [[20, -8], [12, 0], [14, 10]]].map(N), C.amber[2], 1.6)
        + small.map(([x, y, t]) => { const [[a, b]] = N([[x, y]]); return body(at(pip, a, b, t - 10, .42), C.white, [-1.4, -1.2]); }).join('')
        + seed(86, 52, 34, 1.12, C.white) + seed(14, 78, -52, 1.12, C.white) + seed(61, 58, 14, 1.12, PEPITA) + seed(81, 81, 62, 1.14, PEPITA) + seed(38, 72, -22, 1.3, PEPITA) + seed(62, 79, 20, 1.2, PEPITA), .945, 1.6, 1.2);
    } };

    // ── Sesame ───────────────────────────────────────────────────────────────

    /** Many seeds, [x, y, turn], in one path: each a drop in one stroke, that begins and ends at its point. */
    const grains = (l, k, d = 0) => l.map(([x, y, t]) => { const [[a, b], p, q] = at([[0, -8.4], [12.8, 10.8], [-12.8, 10.8]], x + d, y + d, t, k); return `M${row([a, b])}c${row([p[0] - a, p[1] - b, q[0] - a, q[1] - b, 0, 0])}z`; }).join('');
    /** The same with their shadows. */
    const strewn = (l, k, t) => flat(grains(l, k), t[1]) + flat(grains(l, k * .84, -.6), t[0]);
    A.sesamfron = { face: [46, 72, .9], draw: () => {
      // pale ones and black ones, each on their side of the bowl, and the border between them runs crooked
      const pale = [], black = [];
      for (let j = 0; j < 7; j++) for (let i = 0; i < 11; i++) {
        const y = 15.6 + j * 6.2, x = 7 + i * 8 + (j % 2) * 4 + Math.sin(i * 5 + j * 3), edge = 54 + 4 * Math.sin(j * 2.2);
        if (((x - 46) / 38) ** 2 + ((y - 53) / 40) ** 2 < 1) (x < edge ? pale : black).push([x, y + Math.cos(i * 4 + j), (i * 67 + j * 101) % 180 - 90]);
      }
      return fit(flat(oval(46, 46, 44, 14), DISH[2]) + flat(oval(46, 46.6, 40, 11.4), DISH[1])
        + flat('M50 12L62 13 76 26 84 42 70 56H50z', INK[1]) + flat('M13 45L20 29 36 14 50 16 57 28 54 38 58 56H26z', SESAME[1])
        + strewn(black, .86, INK) + strewn(pale, .86, SESAME)
        + solid('M32 85L34 92.6Q46 95.6 58 92.6L60 85z', DISH, { off: [-3, -1] }) + solid('M2 46A44 14 0 0 0 90 46C90 68 76 90 57 90H35C16 90 2 68 2 46z', DISH, { off: [-5, -5] }) + flat('M2 46A44 14 0 0 0 90 46H86A40 11.4 0 0 1 6 46z', DISH[2]) + glint('M9.4 61c2 6.6 4.8 11.6 9 15.6', 4.6, .4)
        + strewn([[92, 77, 14], [68, 91, -60], [92.4, 90, 80]], 1.1, SESAME) + strewn([[80, 90, 70], [86, 96, 110]], 1.1, INK), .985, -1, -.6);
    } };
  }

  // ══ Small seeds ══════════════════════════════════════════════════════════
  // They lie in a heap in front, and with them stands what tells whose they are: the
  // blue flower, the glass of pudding, the wooden scoop, the capsule they fall from.
  {
    // ── Tones that C does not have ───────────────────────────────────────────

    const FLAX = ['#74aeee', '#4377c9', '#c6e0fb'];       // the flower of flax: bluer than sky
    const VEIN = '#5590de';                               // the fine veins on its petals
    const LINSEED = ['#a8482a', '#6d2718', '#f0a07a'];    // brown linseed
    const LIGHTER = ['#bd5a34', '#7d301c', '#f7b08c'];    // one that is lighter, so that they part in the heap
    const GOLDEN = ['#e6a93f', '#b37223', '#fde2a2'];     // golden linseed
    const CHIA = ['#bdb4aa', '#7d7478', '#423a42'];       // most chia seeds: the ground, its shadow, the dark marbling on it
    const CHIA_DARK = ['#6a6067', '#39323a', '#b9aea8'];  // a dark one, marbled with light
    const CHIA_WHITE = ['#f4ecdd', '#bfb2a0', '#8f8580']; // a white one: there are some in every bag
    const GLASS = ['#d3e8ea', '#a5c8ce', '#f2fafa'];      // the glass round the pudding
    const JELLY = '#ded4c2';                              // the pale ring of jelly round a seed that has swelled
    const HEART = ['#faf2d2', '#cbc283', '#e6e8ab'];      // a shelled hemp seed: cream, its shadow greenish, and those that are greener
    const HULL = ['#b8ab86', '#776a4a', '#66553a'];       // the shell of a whole one, and the dark marbling on it
    const HOLLOW = ['#b57c47', '#8f5c30'];                // the inside of the scoop
    const CAPSULE = ['#cfc98d', '#9a9860', '#efeabf'];    // a dry poppy head, between straw and green
    const RIB = '#b3ad73';                                // its ribs
    const POPPY = ['#ea4a3c', '#b72a33'];                 // the flower
    const BLUE = ['#525d87', '#2d3456', '#7c88b2'];       // poppy seeds: blue-black, light enough for the dark tile

    // ── Outlines through points ──────────────────────────────────────────────

    /** Numbers written as short as they can be: no spaces before a minus, no zero before a point. */
    const row = a => a.map(v => String(Math.round(v * 10) / 10 || 0).replace(/^(-?)0\./, '$1.')).reduce((s, v) => s + (s && v[0] !== '-' ? ' ' : '') + v, '');
    /** A soft outline through the points [x, y, 1 if it is a corner], written in steps. */
    function soft(p) {
      const n = p.length, q = i => p[(i + n) % n], r = v => Math.round(v * 10) / 10;
      const arm = (i, s) => { const a = q(i), b = q(i + s), c = q(i - s); return a[2] ? [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3] : [a[0] + (b[0] - c[0]) / 6, a[1] + (b[1] - c[1]) / 6]; };
      let [x, y] = p[0].map(r), d = 'M' + row([x, y]), was = '';
      for (let i = 0; i < n; i++) {
        const e = q(i + 1).map(r), c = i && !q(i)[2] ? 's' : 'c', v = [...(c === 's' ? [] : arm(i, 1)), ...arm(i + 1, -1), e[0], e[1]].map((z, j) => z - (j % 2 ? y : x)), t = row(v);
        d += c === was ? (t[0] === '-' ? t : ' ' + t) : c + t; was = c; [x, y] = e;
      }
      return d + 'z';
    }
    /**
     * A body through points, with its shadow: the outline in the darker tone, and over it the same points in its own colour,
     * those on the right and the lower side drawn in by `off`. The light keeps its place however the thing is turned.
     */
    function body(p, t, off = [-2.4, -2.2]) {
      const n = p.length, m = Math.hypot(...off), area = p.reduce((s, a, i) => s + a[0] * p[(i + 1) % n][1] - p[(i + 1) % n][0] * a[1], 0) > 0 ? 1 : -1;
      const lit = p.map((a, i) => { const b = p[(i + n - 1) % n], c = p[(i + 1) % n], vx = c[0] - b[0], vy = c[1] - b[1], l = Math.hypot(vx, vy) || 1, f = -(vy * off[0] - vx * off[1]) / l / m * area, k = f > 0 ? f : -f * .2 / m; return [a[0] + off[0] * k, a[1] + off[1] * k, a[2]]; });
      return flat(soft(p), B.tone(t)[1]) + flat(soft(lit), B.tone(t)[0]);
    }
    /** Points somewhere else: turned by some degrees and scaled round (0, 0), and moved to (x, y). */
    const at = (p, x, y, turn = 0, k = 1, kx = k) => { const a = turn * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return p.map(([u, v, e]) => [x + u * kx * c - v * k * s, y + u * kx * s + v * k * c, e]); };
    /** Fine marks, each from its first point to its last, drawn towards the middle one; two points: straight. */
    const marks = l => l.map(p => { const [a, b, c] = p; return `M${row(a.slice(0, 2))}${c ? `q${row([b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]])}` : `l${row([b[0] - a[0], b[1] - a[1]])}`}`; }).join('');
    /** A narrow leaf from the first point to the last, bent by the middle one, w wide. */
    function blade([a, b, c], w) {
      const m = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx = -(c[1] - a[1]) / m * w, ny = (c[0] - a[0]) / m * w;
      return `M${row(a)}q${row([b[0] + nx - a[0], b[1] + ny - a[1], c[0] - a[0], c[1] - a[1]])}q${row([b[0] - nx - c[0], b[1] - ny - c[1], a[0] - c[0], a[1] - c[1]])}z`;
    }
    /** Round spots, all of one width: [[x, y], …]. */
    const spots = (l, colour, w) => line(l.map(([x, y]) => `M${row([x, y])}h0`).join(''), colour, w);

    /** A drop in one stroke, its middle at (x, y): turn 0 has its point to the left. */
    const tear = (x, y, turn, long, wide) => { const [m, a, b] = at([[-long * .54, 0], [long * 4 / 3, -wide * 1.73], [long * 4 / 3, wide * 1.73]], 0, 0, turn); return `M${row([x + m[0], y + m[1]])}c${row([a[0], a[1], b[0], b[1], 0, 0])}z`; };
    /** A layer of drops of one size, none over another: [x, y, turn]; the shadow, and over it the seed. */
    const drops = (l, t, long, wide, k = .87, d = .6) => flat(l.map(([x, y, a]) => tear(x, y, a, long, wide)).join(''), t[1]) + flat(l.map(([x, y, a]) => tear(x - d, y - d, a, long * k, wide * k)).join(''), t[0]);

    // ── Linseed ──────────────────────────────────────────────────────────────

    /** The light on flat glossy seeds: a line along the side that is turned to it. */
    const gloss = (l, t) => line(marks(l.map(([x, y, a]) => { const r = a * Math.PI / 180, s = Math.cos(r) + Math.sin(-r) > 0 ? -1 : 1; return at([[-2.6, s * 1], [.6, s * 2.5], [3.4, s * 1.6]], x - .5, y - .5, a); })), t[2], 1.4);
    const linseed = (l, t) => drops(l, t, 16, 9.4) + gloss(l, t);
    // a broad petal from its narrow foot, its edge a little uneven
    const PETAL = [[0, 1, 1], [7.4, -11.4], [14.6, -21.6], [10, -29.4], [1.6, -28.6], [-7, -30], [-14.2, -22.6], [-7.4, -11.4]];
    /** A flower of flax: five broad petals with fine veins, and in the middle a pale star with five stamens (low: how much is left of its height, seen from the side). */
    const flax = (x, y, k, turn, low = 1) => {
      const lie = (p, i, j = k) => at(p, 0, 0, turn + i * 72, j).map(([u, v, e]) => [x + u, y + v * low, e]), all = [0, 1, 2, 3, 4];
      return spots([[x, y]], FLAX[1], 42 * k) + flat(all.map(i => soft(lie(PETAL, i, k * 1.03).map(([u, v, e]) => [u + 1.3, v + 1.3, e]))).join(''), FLAX[1]) + flat(all.map(i => soft(lie(PETAL.map(([u, v, e]) => [u * .89, v, e]), i))).join(''), FLAX[0])
        + line(marks(all.flatMap(i => [[[0, -7], [0, -24]], [[1.6, -8], [3, -15], [6.4, -23]], [[-1.6, -8], [-3, -15], [-6.4, -23]]].map(l => lie(l, i)))), VEIN, .7)
        + line(marks(all.map(i => lie([[0, 0], [0, -6.4]], i))), FLAX[2], 3.6 * k) + line(marks(all.map(i => lie([[0, 0], [3.4, -4.7]], i))), C.yellow[0], 1.5) + spots(all.map(i => lie([[3.9, -5.4]], i)[0]), '#3c5fae', 2) + spots([[x, y]], C.yellow[2], 4 * k);
    };
    A.linfron = { face: [30, 30.6, .8], draw: () => {
      const leaves = [[[46, 74], [36, 70], [24, 58]], [[50, 66], [57, 60], [61, 47]], [[68, 68], [79, 68], [91, 61]], [[69, 53], [64, 51], [60, 42]]].map(p => blade(p, 4)).join('');
      return line('M44 72Q41 54 30 30M52.6 72Q53.6 44 56 12M60 74Q68 58 77 26M62 74Q82 70 88 54', C.leaf[1], 1.9) + flat(leaves, C.leaf[0])
        // a bud, and the capsule that the seeds come from: round, with a point, in its small green cup
        + body([[57, 1, 1], [60.6, 7], [58.4, 13], [54.4, 13], [53, 7]], FLAX, [-1.4, -1.2]) + flat('M52.6 9Q51.4 15.4 55.6 17Q60.4 16.4 60.6 9.6L56.8 13z', C.leaf[0])
        + body([[91.6, 41, 1], [95, 47], [93.6, 54.6], [87, 57.4], [81.6, 53], [83, 45.6]], C.tan, [-2, -1.8]) + line('M90 44Q86 49 86.6 55M91.2 45Q92 50 89.6 55', C.tan[1], .9) + flat('M81.2 50Q80.6 58.6 86.6 60Q93.6 59 94.6 52.4L90.6 55 87.6 52.6 84.6 55z', C.leaf[0])
        + flax(78.4, 23, .64, 16, .92) + flax(29.6, 30.6, .92, -8)
        + linseed([[27, 73, 165], [42, 70, -25], [56, 67.6, 75], [70, 72, 28]], LINSEED) + linseed([[16, 80, 130], [82, 78, 210], [48.6, 75.6, 20]], LIGHTER)
        + linseed([[33, 80.6, 20], [62.6, 78, -35], [91, 86.6, 60]], LINSEED) + linseed([[46, 82, 285], [76, 82, -10]], LIGHTER) + linseed([[23, 87, -12], [68, 86, 70]], GOLDEN)
        + linseed([[39, 89.6, 150], [55, 87.4, 15], [82, 89.6, -20], [10.4, 91, 20]], LINSEED) + linseed([[29, 94, 8], [68, 94.6, 190]], LIGHTER) + linseed([[49, 95, 170]], GOLDEN);
    } };

    // ── Chia ─────────────────────────────────────────────────────────────────

    // the marbling on a chia seed: three ways that it runs, in fine lines and specks
    const MARBLE = [[[[-5, 0], [-2, -2.6], [.4, -.4]], [[.4, -.4], [2, 1.6], [5, .4]], [[-1.6, 2.6], [.6, 1.2]], [[2, -2.8], [3.4, -1.8]]],
      [[[-4, 1.8], [-2.4, -.6], [-3, -2]], [[-.8, -3], [.8, 0], [-.4, 3]], [[2.6, 2.2], [2.6, -.4], [4.6, -1.4]]],
      [[[-4.6, -1], [-1.4, -.6], [-.6, 2.6]], [[-1.4, -2.8], [1.6, -2], [2, .6]], [[2, .6], [3.4, 2], [2.6, 2.6]], [[4.4, -.8], [4.8, 0]]]];
    /** Chia seeds of one tone, none over another: [x, y, turn]. */
    const chiaseeds = (l, t) => { const eggs = (k, d) => l.map(([x, y, a]) => oval(x - d, y - d, 7.3 * k, 5 * k, a)).join('');
      return flat(eggs(1, 0), t[1]) + flat(eggs(.88, .6), t[0]) + line(marks(l.flatMap(([x, y, a], i) => MARBLE[i % 3].map(m => at(m, x - .4, y - .4, a)))), t[2], .9) + spots(l.flatMap(([x, y, a]) => at([[-3.4, -1.9], [3.6, 2.6], [.4, 3.2], [4.8, -2]], x - .4, y - .4, a)), t[2], 1); };
    /** A leaf of mint: broad, with a rib and veins that part from it in pairs. */
    const mint = (x0, y0, x1, y1, t) => leaf(x0, y0, x1, y1, 15, t, { at: .5, ribWidth: 1.4 }) + line(marks([.24, .42, .6].flatMap(k => [1, -1].map(s => { const [vx, vy] = [x1 - x0, y1 - y0], p = (a, b) => [x0 + vx * a - vy * b, y0 + vy * a + vx * b]; return [p(k, 0), p(k + .16, s * .15)]; }))), B.tone(t)[2], 1, ' opacity=".7"');
    A.chiafron = { face: [36, 59, .9], draw: () => {
      // the seeds in the pudding, the larger ones nearer
      const big = [[21, 43.6], [29, 51], [36, 45], [46, 50], [58, 45.4], [67, 50], [22.6, 66], [54, 62], [64, 60], [29, 73], [44, 74.6], [36, 82], [23, 80], [56, 73]], small = [[28.6, 42.6], [15, 40], [42, 42.4], [53, 41.6], [64, 41], [72, 41], [21.6, 55], [37.4, 53.4], [53, 55], [61, 53], [28.4, 59], [44.6, 59], [37, 65.4], [35.4, 74], [49, 67], [45, 84], [29, 86], [20, 73], [51, 83]];
      return solid('M6 30C6 26 80 26 80 30L72 88Q71 95 63 95H23Q15 95 14 88z', GLASS, { off: [-2.4, -1] })
        + solid('M9 32H77L70 84Q69 89 63 89H23Q17 89 16 84z', C.white, { off: [-4, -1.6] }) + spots(big, JELLY, 6.4) + line(big.map(([x, y], i) => `M${row([x - .5, y])}l1${i % 2 ? '-.8' : ' .8'}`).join(''), CHIA[2], 3.3) + spots(small, CHIA[2], 2.2)
        + flat(oval(43, 30.4, 37, 8), GLASS[1]) + flat(oval(43, 30, 36, 7), GLASS[2]) + flat(oval(43, 31, 33, 5.8), C.white[0]) + flat(oval(42, 33.4, 23, 2.8), C.white[1]) + spots([[14, 31], [70, 32], [66, 28.4]], CHIA[2], 2.4)
        + mint(42, 29, 15, 15, 'deep') + mint(44, 28, 74, 13, 'leaf') + mint(43, 29, 43, 2, 'leaf')
        + glint('M12.6 44L17.6 78', 3, .8)
        + chiaseeds([[72, 66, -30], [85, 70.6, 40], [61, 75, 60]], CHIA_DARK) + chiaseeds([[74, 75.4, 10], [90, 80, 75], [53, 84, -30]], CHIA) + chiaseeds([[64.4, 84, 0], [80.6, 83, -40]], CHIA_WHITE)
        + chiaseeds([[46, 92, 20], [72.6, 90, 30], [88, 91.6, -15]], CHIA) + chiaseeds([[59.4, 93, -12], [80, 94, 5], [9, 91.6, -25]], CHIA_DARK);
    } };

    // ── Hemp ─────────────────────────────────────────────────────────────────

    // a whole one: round, a little pointed at one end, with a seam round it
    const SHELL = [[.6, -11.6], [7.4, -7], [9, 2], [4.6, 8.8], [-4.4, 8.8], [-9, 2], [-7.2, -7]];
    // the marbling on the shell: broad and narrow patches that leave a fine pale net between them
    const PATCH = [[[-4, -5.6], [-4.8, -4.4], [-5, -3]], [[-1, -8.2], [-.6, -6.4], [-1.4, -4.6]], [[2.8, -6.6], [3, -5], [2.4, -4]], [[5.4, -3.4], [5.8, -2], [5.4, -.6]], [[-1.8, -1.6], [-1.6, 0], [-2.6, 1.4]], [[1.8, -1.4], [2.6, .4], [2, 1.8]], [[-5.8, .4], [-5.6, 2], [-4.6, 3.2]], [[-1.2, 4.4], [-.4, 5.6], [.6, 5.8]], [[5.4, 2.4], [5, 4], [3.8, 5]]], SPECK = [[-7, -1.6], [.6, -2.8], [-3.8, 6], [1.2, 3.8], [-.6, 1.8], [3.6, -8], [2.4, 7.8], [-2.6, 8]];
    const hempseed = (x, y, turn, k, m = 1) => body(at(SHELL, x, y, turn, k), HULL, [-2.2, -2]) + line(marks(PATCH.map(l => at(l, x - .7, y - .7, turn, k, k * m))), HULL[2], 2.5 * k) + spots(at(SPECK, x - .7, y - .7, turn, k, k * m), HULL[2], 1.5 * k) + glint(`M${row([x - 6.2 * k, y - 1])}q.4-3.4 2.8-5`, 2.2, .7);
    /** Shelled ones: small flat drops, on the cream ones the groove at the point. */
    const hearts = (l, green = 0) => drops(l, [HEART[green ? 2 : 0], HEART[1]], 9.8, 7, .87, .5) + (green ? '' : line(marks(l.map(([x, y, a]) => at([[-3.6, 0], [-1.2, 0]], x - .5, y - .5, a))), HEART[1], .8));
    // the shelled ones run from the scoop into a heap: what the ground under them is, and where they lie, in layers
    const HILL = 'M29 35L46 29L56 36L62 49L53 61L55 72L58 84L56 92L44 95L24 95L9 92L6 86L12 76L19 62L23 52z';
    const HEAP = [
      [[56, 84.5, 250], [53.5, 53, 260], [34, 93, 230], [34, 50.5, 80], [40, 40, 20], [15, 76, 170], [17, 92, 230], [34.5, 81, 260], [41, 70.5, 200], [46, 58.5, 150], [43, 93, 30], [27, 60, 270], [24, 81, 110], [50, 72.5, 80], [19.5, 65.5, 50], [25, 50, 230], [28.5, 38, 30], [29, 70.5, 100], [55, 42.5, 30], [9.5, 88, 80], [47.5, 31, 210]],
      [[15.5, 82, 180], [31.5, 75, 140], [46.5, 42.5, 130], [33, 65.5, 290], [60, 48, 350], [49.5, 86.5, 100], [15, 70, 40], [26.5, 90.5, 0], [45.5, 64, 100], [20, 60, 270], [28.5, 55, 170], [35, 33, 260], [38, 45, 340], [44.5, 53, 300], [37.5, 86.5, 220], [27.5, 43, 250], [53, 34.5, 300], [45.5, 78, 40], [55.5, 74, 0]],
      [[35, 70.5, 20], [46.5, 37, 230], [53.5, 91.5, 330], [26.5, 66, 140], [53.5, 79, 350], [33, 42, 330], [33, 58, 260], [54, 47.5, 270], [29.5, 84.5, 290], [51, 60.5, 100], [22, 55, 210], [43.5, 87, 100], [9, 82.5, 120]],
      [[38.5, 54.5, 60], [21.5, 73, 220], [47, 48.5, 90], [21, 86, 30], [41, 32, 250], [40.5, 81, 110], [51, 66, 320]],
      [[38.5, 61, 110], [39, 75.5, 50]]];
    A.hampafron = { face: [64.6, 27.6, .55], draw: () => {
      // the scoop from above, its mouth to the lower left, and the thickness of its side
      const lie = p => at(p, 42, 45, -40), side = lie([[-3, -24, 1], [27, -24], [38, -18], [43.4, -6.4], [60, -5.4], [65.6, 0], [60, 6.4], [43.4, 7.4], [38, 19], [27, 25], [-3, 25, 1], [-1, 0]]);
      return flat(soft(side.map(([u, v, e]) => [u + 1, v + 5, e])), C.wood[1]) + flat(soft(side), C.wood[0]) + line(marks([lie([[49, -2], [60, -1.6]])]), C.wood[2], 2.4)
        + flat(soft(lie([[-4, -19, 1], [25, -19], [34, -13], [37, 1], [33, 15], [25, 20], [-4, 20, 1]])), HOLLOW[1]) + flat(soft(lie([[-4, -15, 1], [25, -15], [33, -9], [35.4, 2], [32.4, 15], [25, 20], [-4, 20, 1]])), HOLLOW[0])
        + flat(HILL, HEART[1]) + HEAP.map((l, i) => hearts(l, i % 3 === 1)).join('')
        + hempseed(62, 88.4, -24, 1.04) + hempseed(89.6, 87.6, 48, 1, -1) + hempseed(76, 77.6, 10, 1.08);
    } };

    // ── Poppy ────────────────────────────────────────────────────────────────

    const FAN = [[0, 0, 1], [20, -13], [18.6, -24], [6, -26.4], [-5, -28.6], [-18, -24.6], [-21, -13]];
    /** The flower of a poppy: four broad crumpled petals, two over two, dark at the foot, round a green middle with its ring of stamens. */
    const poppy = (x, y, k, turn) => { const all = [0, 180, 90, 270], by = l => marks(all.flatMap(a => l.map(p => at(p, x, y, turn + a, k)))), cast = l => flat(l.map(a => soft(at(FAN, x, y, turn + a, k * .97, k * 1.1))).join(''), POPPY[1]);
      return body(at(FAN, x, y, turn, k), POPPY) + body(at(FAN, x, y, turn + 180, k), POPPY) + cast([90, 270]) + [90, 270].map(a => body(at(FAN, x, y, turn + a, k), POPPY)).join('') + line(by([[[2, -14], [5, -22]], [[-4, -14], [-8, -21]], [[8, -12], [13, -18]]]), POPPY[1], 1) + line(by([[[0, -4], [0, -9]]]), C.dark[1], 9)
        + spots([...Array(12)].map((_, i) => [x + 12.6 * k * Math.cos(i * .524 + .2), y + 12.6 * k * Math.sin(i * .524 + .2)]), C.dark[1], 2.2) + flat(oval(x, y, 6), C.pale[1]) + flat(oval(x - .6, y - .6, 5.3), C.pale[0]) + line(marks([0, 60, 120].map(a => at([[-4, 0], [4, 0]], x, y, a, k))), C.pale[1], 1.1); };
    const POD = [[0, -17], [9, -16.4], [17.6, -10], [20.6, 1], [16, 13], [5, 21], [5.4, 24.4], [3.4, 27], [-3.4, 27], [-5.4, 24.4], [-5, 21], [-16, 13], [-20.6, 1], [-17.6, -10], [-9, -16.4]];
    /** The crown: a flat lid with a scalloped edge, one scallop to a ray. */
    const crown = (k, y) => Array.from({ length: 20 }, (_, i) => { const a = i * Math.PI / 10, r = k * (i % 2 ? .95 : 1.05); return [16 * r * Math.cos(a), y + 5.4 * r * Math.sin(a)]; });
    /** Poppy seeds, tiny, dull and a little bent, with pits: [x, y], each turned its own way. */
    const grains = l => { const some = (d, k) => l.map(([x, y], i) => { const a = i * 2.4; return `M${row([x - d - k * Math.cos(a), y - d - k * Math.sin(a)])}l${row([2 * k * Math.cos(a), 2 * k * Math.sin(a)])}`; }).join(''); return line(some(0, .6), BLUE[1], 3.8) + line(some(.4, .5), BLUE[0], 2.8) + spots(l.map(([x, y]) => [x - .9, y - .9]), BLUE[2], 1); };
    // the little heap, dark between the seeds, and these in layers
    const MOUND = 'M76 73Q83 77 87 84T96 95Q72 97 46 95Q52 88 60 82T76 73z';
    const FALLEN = [
      [[79, 73], [69, 74.5], [63, 79], [70.5, 79], [85, 77], [87, 83], [74, 84], [77.5, 77], [82.5, 81], [67, 84.5], [60, 85.5], [52, 86.5], [69.5, 90.5], [87, 91], [94.5, 87], [59.5, 90.5], [55, 94], [94, 94.5], [79.5, 89], [42.5, 95.5], [79.5, 95], [70, 95], [62, 95.5], [47, 92], [74.5, 94]],
      [[75, 74], [82, 75.5], [74.5, 80], [60.5, 82], [66, 77], [70.5, 85.5], [88, 79.5], [83, 85], [56, 86], [64.5, 87.5], [50, 90], [91.5, 84.5], [77, 85.5], [91.5, 91.5], [97, 93], [58.5, 94], [83, 92], [50.5, 94.5], [66, 95]],
      [[78, 81.5], [65.5, 81.5], [54, 90], [66, 91.5], [90, 88], [84.5, 88.5], [75.5, 89.5], [89.5, 94.5]],
      [[85.5, 94.5]]];
    A.vallmofron = { face: [59, 42, .75], draw: () => {
      const pod = p => at(p, 61, 41, 58, 1.16), star = [...Array(10)].map((_, i) => i * Math.PI / 5);
      return line('M27 44Q24 70 11 96', C.leaf[1], 2.8) + flat(oval(11, 96, 1.4, 1, -20), C.leaf[2]) + poppy(28, 28, .98, 8)
        + line('M35 57C27 64 31 80 26 95.6', CAPSULE[1], 4.4) + line('M34.6 56.6C26 63.6 30 80 25.2 95.4', CAPSULE[0], 2.4) + flat(oval(25.6, 95.4, 2.2, 1.5, -10), CAPSULE[2])
        + body(pod(POD), CAPSULE, [-3.6, -4.2]) + line(marks([[[-5, -16], [-19, 2], [-3, 21]], [[4, -16], [6, 2], [1, 21]], [[-.6, -16], [-6, 2], [-1, 21]], [[10, -14], [19, 3], [3, 21]]].map(pod)), RIB, 1.2)
        + flat(pod([[-12, -13.4], [-4.4, -11.6], [4.4, -11.6], [12, -13.4]]).map(([x, y]) => oval(x, y, 2.5, 1.9, 58)).join(''), C.dark[0])
        + flat(soft(pod(crown(1, -18.4))), CAPSULE[1]) + flat(soft(pod(crown(.98, -20.6))), CAPSULE[2]) + line(marks(star.map(a => pod([[0, -20.6], [13 * Math.cos(a), -20.6 + 4.2 * Math.sin(a)]]))), CAPSULE[1], 1)
        + grains([[82, 47.4], [80.4, 53], [83, 57.6], [79, 62], [81.6, 67]]) + flat(MOUND, BLUE[1]) + FALLEN.map(grains).join('');
    } };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = A;
  root.GR_ART = { ...root.GR_ART, ...A };
})(typeof window !== 'undefined' ? window : globalThis);

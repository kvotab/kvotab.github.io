/* ==========================================================================
   GRÖNSAKSLANDET: WHAT STANDS IN THE GARDEN

   The fifteen things that come as the family eats (THINGS in gronsaker-game.js),
   the wheelbarrow of the week, the basket of a dish and the wreath of whoever
   has reached the goal. Each stands with its foot on y = 98; the balloon floats
   and the butterflies fly.

   The butterflies are together in one picture and apart in the garden.

   draw() gives { back, turning, hub, front }: back is painted first, turning
   goes round the point hub, front lies over both. Most have only a back.
   ========================================================================== */
(function (root) {
  'use strict';

  const B = typeof module !== 'undefined' && module.exports ? require('./gronsaker-brush.js') : root.GR_BRUSH;
  const { C, tone, P, r1, oval, leafShape, frill, drop, solid, flat, line, glint, dots, leaf, ball, put } = B;
  const A = {};

  // ── Tones that C has not ─────────────────────────────────────────────────
  const ENAMEL = ['#3f7fc0', '#2a5c98', '#a5cdee'];  // blue enamel: the watering can and the wheelbarrow
  const BARN = ['#b0402f', '#852c25', '#d3705a'];   // the red paint of Swedish barns
  const STRAW = ['#f3bf52', '#d6963a', '#fce09a'];   // straw in the sun: the beehive
  const SKIN = ['#f3b590', '#db8f69', '#ffdcc3'];    // skin: the gnome's nose and hands
  const BEARD = ['#eceeea', '#c0c9cc', '#ffffff'];  // a grey-white beard
  const WOOL = ['#71839b', '#53637c', '#a6b4c5']; // homespun cloth, grey as a gnome's
  const GLASS = ['#d3edf0', '#aad5dd', '#e9f8f8'];   // panes of glass

  // ── Helpers ──────────────────────────────────────────────────────────────
  const shift = (x, y) => ` transform="translate(${r1(x)} ${r1(y)})"`;
  /** A rod, a handle, a rope: a thick line with its shadow on the right and below. */
  const rod = (d, t, w) => line(d, tone(t)[1], w) + line(d, tone(t)[0], r1(w * .66), shift(-w * .13, -w * .13));
  /** Leaning on its foot. */
  const lean = (s, a) => `<g transform="rotate(${a} 50 98)">${s}</g>`;
  /** The same outline on both sides of the middle. For paths of absolute M, L, C and Z only. */
  const pair = d => { let i = 0; return d + d.replace(/-?\d*\.?\d+/g, v => (i++ % 2 ? v : r1(100 - v))); };
  /** Round marks, all w wide, in the shortest writing: [[x, y], …]. */
  const marks = (l, colour, w) => l.length < 3 ? dots(l.map(([x, y]) => [x, y, w / 2]), colour) : line(l.map(p => `M${P(...p)}h.1`).join(''), colour, w);
  /** Small round things, hands, hubs, stones: [[x, y, r, ry], …]. Shorter than ball(), for they cut nothing. k: how thick the shadow is. */
  const beads = (l, t, k = .08) => flat(l.map(([x, y, r, q = r]) => oval(x, y, r, q)).join(''), tone(t)[1]) + flat(l.map(([x, y, r, q = r]) => oval(x - r * k, y - q * k, r - r * k, q - q * k)).join(''), tone(t)[0]);
  const bead = (x, y, r, t) => beads([[x, y, r]], t);
  /** A thin thing with its shadow outside it, to the right and below: a leaf, a cloth. */
  const shaded = (d, t, x = 1.6, y = 1.4) => flat(d, tone(t)[1], shift(x, y)) + flat(d, tone(t)[0]);
  /** Pointed petals round a middle, as one outline: n of them, from r to R. */
  const petals = (cx, cy, r, R, n, turn = 0, fat = .75) => {
    const h = Math.PI / n, m = r + (R - r) * .6, t = turn * Math.PI / 180, at = (a, k) => [cx + k * Math.cos(a), cy + k * Math.sin(a)];
    let p = at(t - h, r).map(r1), d = [];
    const go = (c, e) => { const v = [c[0] - p[0], c[1] - p[1], e[0] - p[0], e[1] - p[1]].map(r1); p = [p[0] + v[2], p[1] + v[3]]; d.push(...v); };
    const start = `M${p.join(' ')}q`;
    for (let i = 0; i < n; i++) { const a = t + i * 2 * h; go(at(a - h * fat, m), at(a, R)); go(at(a + h * fat, m), at(a + h, r)); }
    return start + d.join(' ').replace(/ -/g, '-').replace(/(^|[ -])0\./g, '$1.') + 'Z';
  };
  /** Straight sides with the corners rounded: [[x, y, r], …]. */
  const soft = (pts, r = 2) => {
    const n = pts.length, to = (a, b, k) => { const m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = Math.min(k / m, .5); return P(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); };
    return 'M' + pts.map((p, i) => { const k = p[2] === undefined ? r : p[2]; return `${to(p, pts[(i + n - 1) % n], k)}Q${P(p[0], p[1])} ${to(p, pts[(i + 1) % n], k)}`; }).join('L') + 'Z';
  };

  // ── Watering can ─────────────────────────────────────────────────────────
  A.vattenkanna = { draw: () => ({ back:
    rod('M50 50C45 20 77 8 90 28C99 45 95 67 84 80', ENAMEL, 6.4)
    + line('M27 60L46 55', ENAMEL[1], 2.8)
    + solid('M46 93C30 86 20 66 14 43L21 39C27 54 36 66 47 70Z', ENAMEL, { off: [-3, -2] })
    + solid('M14.4 42.8L2.6 37L23.6 26L21.6 39.2Z', ENAMEL, { off: [-3, -1] })
    + flat(oval(13, 31.4, 11.8, 4.2, -27), ENAMEL[2]) + marks([[5.4, 35.3], [9.2, 33.3], [13, 31.4], [16.8, 29.5], [20.6, 27.5], [8.6, 31.4], [12.4, 29.4], [16.2, 27.4], [10, 35.4], [13.8, 33.4], [17.6, 31.4]], ENAMEL[1], 1.7)
    + solid('M43 50C43 66 41 80 40 92C40 99.8 86 99.8 86 92C85 80 83 66 83 50Z', ENAMEL, { off: [-7, -3], inside: line('M40 88C48 94 78 94 86 88', ENAMEL[2], 2.2) })
    + flat(oval(63, 50, 20, 5.8), ENAMEL[1]) + flat('M58 44.4C48 45 43 47.4 43 50S48 55 58 55.6C53 52.6 53 47.4 58 44.4Z', ENAMEL[0]) + line(oval(63, 50, 20, 5.8), C.white[0], 2.4)
    + glint('M49 62C48 70 48 76 47 82', 5)
    + flat(frill(67, 74, 6.6, 6.6, 6, 2.4), C.white[0]) + dots([[67, 74, 3]], C.yellow[0])
    + solid('M6 47C9.5 52.5 10.4 54.6 10.4 57A4.4 4.4 0 1 1 1.6 57C1.6 54.6 2.5 52.5 6 47Z', 'sky', { off: [-1.4, -1] }) }) };

  // ── Scarecrow ────────────────────────────────────────────────────────────
  A.fagelskramma = { draw: () => ({ back:
    rod('M50 82V95', 'brown', 6)
    + line('M10 47L3 42M10 50L2 50M10 53L3 58M90 57L97.5 53M90 60L98 61M89 63L96 68M36 86L34 93M43 87L42 94M57 87L58 94M64 86L66 93', C.yellow[1], 3)
    + solid('M39 43L12 40C9 40 8 42 8 45V57L32 62L30 86C40 90 60 90 70 86L67 64L90 68L93 54C93 52 92 50.6 90 50L61 43C56 40 44 40 39 43Z', 'rust', { off: [-4, -4], inside: line('M50 50V90', C.rust[1], 2) + flat('M27 57V62L34 64Z', C.rust[1]) })
    + flat('M15 44L25 45L24 55L14 54ZM55 70L65 69L66 80L56 81Z', C.amber[0]) + line('M17 47l5 5M22 47l-5 4M58 73l5 5M63 72l-4 6', C.brown[1], 1.4)
    + marks([[45.5, 63], [45.5, 74]], C.dark[1], 3.6)
    + line('M37 24L33 33M40 27L37 36M63 24L67 33M60 27L63 36', C.yellow[1], 3)
    + ball(50, 30, 13.5, [C.tan[2], C.tan[0]])
    + line('M44.6 28v1.6M55.4 28v1.6', C.dark[1], 3.8) + line('M44 35C47 39.5 53 39.5 56 35', C.dark[1], 1.8) + flat(oval(40.6, 34.6, 2.6, 1.7) + oval(59.4, 34.6, 2.6, 1.7), C.pink[0], ' opacity=".6"')
    + shaded('M36 42C42 46.5 58 46.5 63 42L61 48.6C57 51 54 51.6 51.6 50.6L47.4 60.6L41 57L45 50C42 50 39 49 37 48Z', 'leaf', 1.4, 1.6)
    + put(solid('M-12 1C-13 -10 -8 -17 0 -16C8 -17 13 -10 12 1Z', 'yellow', { off: [-4, 0], inside: line('M-14 -3C-6 0 6 0 14 -3', C.red[0], 4) })
      + solid('M-25 0C-20 -4 20 -4 25 0C24 6 12 7 0 7S-24 6 -25 0Z', 'yellow', { off: [-2, -3] }) + line('M-20 3l5 .8M-8 1l5 .4M6 2l5 -.3', C.yellow[1], 1.4), 50, 19, -7)
    + line('M80 47V50M84 48V51', C.dark[0], 1.4)
    + solid('M71 34C71 28 79 27 82 31C86 35 91 36 96 33C94 40 90 47 82 47.4C75 47.6 70 42 71 34Z', 'brown', { off: [-2, -2], inside: flat('M75 50C77 43 84 41 90 46L86 50Z', C.cream[0]) }) + flat('M71 34C72 31 77 32 78 36C79 41 78 44 76.6 46C72 43 70 39 71 34Z', C.orange[0])
    + flat('M71.4 32L66.6 34.4L71 36Z', C.dark[1]) + marks([[75.4, 32.4]], C.dark[1], 2.4) }) };

  // ── Butterfly: every wing is a twig of leaves ────────────────────────────
  /** Seen from above, its head up. wing: a tone; patch and vein: what is in the wings; spot: the marks along their edge. */
  const butterfly = (wing, patch, vein, spot) =>
    solid(pair('M52 46C57 28 71 11 87 9C95 8.4 96 16 94 22C92 32 89 41 83 45C74 51 61 51 53 50Z'), wing, { off: [-2, -2] })
    + solid(pair('M53 49C62 47 81 49 86 57C89 64 85 71 81 75C80 79 82 87 79 90C75 91 73 87 72 82C66 80 58 71 53 57Z'), wing, { off: [-2, -2] })
    + flat(pair(leafShape(60, 37.5, 86, 14, 7, .6) + leafShape(62, 41.8, 88.4, 27.4, 7, .6) + leafShape(62, 46, 83, 40.6, 6, .6) + leafShape(60, 52.4, 81.6, 57.4, 6.6, .6) + leafShape(60, 56.6, 77, 70.4, 6.6, .6) + leafShape(57.4, 60, 66.4, 76.4, 5.6, .6)), patch)
    + line(pair('M60 37.5L78 21.3M62 41.8L80.4 31.8M62 46L77 42.1M60 52.4L75 55.8M60 56.6L72 66.3M57.4 60L63.6 71.4'), vein, 1.3)
    + marks([[90.4, 17.4], [88, 36], [83, 64.4], [73.4, 77.4], [9.6, 17.4], [12, 36], [17, 64.4], [26.6, 77.4]], spot, 3)
    + line(pair('M51 34C53 24 57 18 63 15'), C.dark[1], 1.8) + dots([[37, 15, 1.8], [63, 15, 1.8]], C.dark[1]) + dots([[50, 34, 4]], C.dark[0])
    + solid('M50 37C55 37 55 44 54 49C55 58 53 70 50 76C47 70 45 58 46 49C45 44 45 37 50 37Z', 'dark', { off: [-1.6, -1], inside: line('M46 54H54M46 60H54M46.5 66H54', C.dark[2], 1.4) });
  /** One of the three, k times as large, leaning, with its middle at x y. */
  const one = (i, x, y, a, k = 1) => put(put([() => butterfly('plum', C.amber[2], C.amber[0], C.pink[2]), () => butterfly('amber', C.yellow[2], C.rust[0], C.dark[0]), () => butterfly('sky', C.sky[2], C.white[2], C.night[0])][i](), -50 * k, -50 * k, 0, k), x, y, a);
  A.fjaril = { draw: () => ({ back: one(2, 69, 24, 16, .5) + one(1, 74, 74, 24, .48) + one(0, 33, 50, -14, .66) }) };
  A.fjaril1 = { draw: () => ({ back: one(0, 52.4, 53, -10) }) };
  A.fjaril2 = { draw: () => ({ back: one(1, 50, 52, 12) }) };
  A.fjaril3 = { draw: () => ({ back: one(2, 50, 52, -6) }) };

  // ── Beehive ──────────────────────────────────────────────────────────────
  const bee = (x, y, a) => put(flat(oval(-1, -7, 3, 5, -24) + oval(4, -6.4, 2.6, 4.4, 24), '#fff', ' opacity=".9"')
    + solid(oval(0, 0, 7.6, 5.4), 'yellow', { off: [-1.2, -1.4], inside: line('M-1 -7C.6 -2 .6 2 -1 7M4 -7C5.4 -2 5.4 2 4 7', C.dark[1], 2.4) }) + marks([[-4.8, -.8]], C.dark[1], 2.2), x, y, a);
  A.bikupa = { draw: () => {
    const r = [[14, 10], [23, 20], [32, 27], [41, 32], [50, 35], [59, 36.6], [68, 37], [77, 36]];
    let a = `M${P(50 - 10, 14)}C42 9 58 9 60 14`, b = '', v = '', s = '';
    for (let i = 1; i < r.length; i++) {
      const [y, w] = r[i], u = Math.max(w, r[i - 1][1]) + 4;
      a += `Q${P(50 + u, y - 5)} ${P(50 + w, y)}`; b = `Q${P(50 - u, y - 5)} ${P(50 - r[i - 1][1], r[i - 1][0])}` + b;
      if (i < r.length - 1) v += `M${P(50 - w, y)}Q${P(50, y + 7)} ${P(50 + w, y)}`;
      for (let k = -3; k <= 3; k++) { const x = (k + (i % 2) / 2) * 11; if (Math.abs(x) < w - 5) s += `M${P(50 + x, y - 6 + (1 - x * x / w / w) * 3.4)}l2 3`; }
    }
    return { back: line('M46 12C44 5 56 5 54 12', STRAW[1], 3)
      + rod('M26 82L22 95M74 82L78 95', 'brown', 6)
      + solid(a + 'H14' + b + 'Z', STRAW, { off: [-7, -2], inside: line(v, STRAW[1], 2.2) + line(s, STRAW[1], 1.4, ' opacity=".7"') })
      + flat('M41 78C41 61 59 61 59 78Z', C.dark[1])
      + solid(soft([[8, 77], [92, 77], [92, 84], [8, 84]]), 'wood', { off: [-2, -2.4] })
      + bee(15, 25, 10) + bee(86, 40, -16) };
  } };

  // ── Three sunflowers ─────────────────────────────────────────────────────
  const bloom = (x, y, r, n, a) => flat(petals(x, y, r * .62, r, n, a + 180 / n), C.amber[1]) + flat(petals(x, y, r * .55, r * .98, n, a), C.yellow[0]);
  const seeds = (x, y, r) => [[0, 1], [.2, 6], [.37, 11]].flatMap(([q, k]) => [...Array(k)].map((_, i) => [x - r * .04 + r * q * Math.cos((i + q) * 2 * Math.PI / k), y - r * .04 + r * q * Math.sin((i + q) * 2 * Math.PI / k)]));
  A.solrosor = { draw: () => ({ back:
    line('M49 28C52 52 48 74 50 94M21 48C22 66 31 80 42 94M80 58C80 74 70 84 58 94', C.leaf[1], 4.6)
    + shaded(leafShape(50, 74, 33, 58, 14) + leafShape(50, 64, 66, 47, 14) + leafShape(28, 76, 8, 78, 12) + leafShape(74.6, 78.6, 94, 81, 12), 'leaf')
    + line('M50 74L38 62.6M50 64L62 52M28 76L14 77.4M74.6 78.6L90 80.6', C.leaf[2], 1.6, ' opacity=".75"')
    + solid('M28 98C30 90 40 88 50 88C60 88 71 90 73 98Z', 'soil', { off: [-4, 0] })
    + bloom(80, 56, 16, 11, 8) + bloom(21, 46, 18, 12, 0) + bloom(49, 25, 23, 13, 5)
    + beads([[80, 56, 8], [21, 46, 9], [49, 25, 11.5]], 'brown') + marks([...seeds(80, 56, 16), ...seeds(21, 46, 18), ...seeds(49, 25, 23)], C.brown[1], 1.6) }) };

  // ── Pond ─────────────────────────────────────────────────────────────────
  A.damm = { draw: () => ({ back:
    line('M84 76C85 58 83 42 84 26M92 76C93 62 91 50 92 40M78 76C77 64 74 54 69 48', C.leaf[1], 2.8)
    + rod('M84 21V33M92 37V46', 'brown', 6)
    + beads([[13, 74, 7, 6], [27, 70, 6, 5], [88, 73, 7.4, 6]], 'stone', .14)
    + solid(oval(50, 82, 46, 14), 'sky', { off: [-3, 3], inside: line('M22 89h9M42 92h12M66 77h9', C.sky[2], 1.8) })
    + solid('M17 66C17 58 26 56 35 57C45 53 55 55 62 59L71 54C72 63 67 74 58 77C48 80 34 80 26 78C20 76 17 72 17 66Z', [C.stone[2], C.stone[0]], { off: [-2, -3], inside: flat('M10 50H32C38 58 39 70 33 84H10Z', C.brown[0]) + flat('M60 50C62 61 59 70 53 82H62C69 72 70 62 67 50Z', C.dark[0]) })
    + solid('M37 65C43 59 54 60 61 63.6C56 72 46 75 40 71Z', 'stone', { off: [-2, -2] }) + line('M49 70.4L56 66.6', ENAMEL[0], 3) + line('M62 59C60.6 54 65 51.6 67.4 54', C.dark[0], 2)
    + solid('M17.6 60C18 56 16.6 54 16.6 48C16.6 37 34.6 37 34.6 48C34.6 53 35 55 36.4 58C31 64 22 65 17.6 60Z', 'deep', { off: [-2.4, -2], inside: flat('M12 58.6C22 62.4 30 61.4 40 56.6V70H12Z', C.brown[0]) + line('M14 57.6C23 61.4 31 60.6 40 55.6', C.white[0], 2.6) })
    + solid('M18 45C12 47 9 48 8 50.6C10 54 16 54 19 51.6Z', 'yellow', { off: [-1, -1.6] }) + marks([[23, 46]], C.dark[1], 3) + marks([[22.4, 45.4]], '#fff', 1)
    + line('M14 78C26 83 56 83 68 77', C.sky[2], 2)
    + flat(oval(74, 86, 11, 4) + oval(58, 91, 6, 2.4), C.leaf[0]) + flat(petals(74, 82, 3, 8.6, 7, -90), C.pink[2]) + dots([[74, 82, 2.4]], C.yellow[0])
    + beads([[9, 86, 7.4, 7], [22.6, 92, 7, 5.8], [90, 86, 8, 7.4], [79, 93.6, 5, 4.2], [37, 94.8, 4, 3]], 'stone', .14) }) };

  // ── Gnome ────────────────────────────────────────────────────────────────
  A.tomte = { draw: () => ({ back:
    shaded(oval(35.4, 91.8, 10.4, 4.6, 8) + oval(63.4, 91.8, 10.4, 4.6, -8), 'wood', 1.2, 1.5)
    + solid('M50 42C70 42 80 60 78 86C78 93 22 93 22 86C20 60 30 42 50 42Z', WOOL, { off: [-5, -3] })
    + line('M30 57C22 62 18 70 19.6 79', WOOL[1], 12) + line('M29.4 56.4C21.4 61.4 17.4 69.4 19 78.4', WOOL[0], 10)
    + line('M70 57C78 62 81 68 80.6 74', WOOL[1], 12) + line('M69.4 56.4C77 61.4 80 67.4 79.6 73.4', WOOL[0], 10)
    + solid('M29 45C24 58 27 70 35 76C36 82 42 82 44 86C46 89 54 89 56 86C58 82 64 82 65 76C73 70 76 58 71 45Z', BEARD, { off: [-4, -2.6], inside: line('M39 65C38 70 40 74 42 78M61 65C62 70 60 74 58 78M50 66V82', BEARD[1], 2) })
    + solid('M50 54C42 51 34 55 29 62C37 66 46 64 50 58C54 64 63 66 71 62C66 55 58 51 50 54Z', BEARD, { off: [-1.4, -1.8] })
    + solid('M18 47C27 38 30 21 43 10C54 1 71 2 80 13C84 18 86 24 84 29C80 25 74 23 68 24C71 33 76 40 82 46C70 54 30 55 18 47Z', 'red', { off: [-6, -3], inside: line('M68 24C62 23 58 19 57 14', C.red[1], 2.6) })
    + ball(50, 54, 7.4, SKIN)
    + put(line('M0 -17C-3 -23 -5 -25 -8 -26M0 -17V-29M0 -17C4 -22 6 -24 9 -24', C.leaf[1], 3.2) + solid(drop(0, -19, 7.6, 22, .2), 'orange', { off: [-2.6, -1], inside: line('M-9 -9h6M9 -1H3M-6 5h4', C.orange[1], 1.4) }), 84, 75, 12)
    + bead(80, 79, 5.6, SKIN) + bead(19.6, 82, 5.6, SKIN) }) };

  // ── Pinwheel: outside in the colours of what they ate, inside white with dots ──
  const vanes = [[0, 'red'], [90, 'amber'], [180, 'leaf'], [270, 'purple']];
  const vane = ([a, t]) => put(flat('M0 0L-25.4 -25.6Q-27 -28 -24 -28H4L8 -14Z', C[t][0]) + flat('M0 0L-4 -28H2C1 -20 3 -10 0 0Z', C[t][1]), 0, 0, a);
  const fold = ([a, t]) => put(flat('M0 0C-1 -10 -1 -20 0 -28C12 -29 21 -22 17 -13.6C13 -8 6 -3 0 0Z', C.white[1])
    + flat('M0 0C-1 -10 -1 -20 0 -28C10 -29 17.4 -24 14.6 -16.4C11 -10 5 -4 0 0Z', C.white[0]) + marks([[6.4, -21.6], [10.4, -17], [4.6, -13.4]], C[t][0], 3.2), 0, 0, a);
  A.vindsnurra = { draw: () => ({ back: rod('M50 40L53 95', 'wood', 5.6) + leaf(53, 92, 39, 82, 9) + leaf(53, 88, 66, 79, 8),
    turning: put(vanes.map(vane).join('') + vanes.map(fold).join(''), 50, 40), hub: [50, 40],
    front: ball(50, 40, 4.4, 'yellow') }) };

  // ── Birdhouse with a blue tit ────────────────────────────────────────────
  A.fagelholk = { draw: () => ({ back: lean(
    rod('M50 74V94', 'brown', 8)
    + solid(soft([[26, 32, 0], [50, 13, 0], [74, 32, 0], [72, 79], [28, 79]]), 'wood', { off: [-5, -3], inside: line('M34 24L35 79M66 24L65 79', C.wood[1], 1.4) })
    + marks([[50, 47]], C.wood[2], 32) + marks([[50, 47]], C.dark[1], 28)
    + put(solid('M-9 3C-14 12 -8 20 1 20C9 20 14 12 12 3Z', 'yellow', { off: [-2.6, -2] })
      + solid('M-12.6 1C-12.6 -7 -7 -13 1 -13C9 -13 13 -7 13 0C13 7 8 12 1 12C-6 12 -12 8 -12.6 1Z', 'white', { off: [-1.6, -1.6], inside: flat('M-14 -3C-7 -9 6 -9 15 -4V-16H-14Z', ENAMEL[0]) + line('M-13 1.8C-7 -1 4 -1.6 14 -.2', C.night[1], 1.5) + line('M13.4 -1C13 6 7 11 0 11C-6 11 -10.4 7.6 -12.4 3', C.night[1], 2.4) })
      + marks([[-4.2, -.4]], C.night[1], 6.4) + marks([[-5.2, -1.5]], '#fff', 2.3) + flat('M-11.6 -1L-16 2Q-14 4 -11.6 4Z', C.dark[0]), 47, 46.4, 4)
    + solid(soft([[50, 5], [85, 33], [79, 41], [50, 18.6], [21, 41], [15, 33]]), 'deep', { off: [-2, -3] }), 3) }) };

  // ── Greenhouse ───────────────────────────────────────────────────────────
  A.vaxthus = { draw: () => {
    const greens = [[50, 71, 56, 64], [55, 64, 50, 56], [63, 74, 58, 66], [62, 61, 68, 55], [69, 72, 75, 66], [76, 62, 72, 54], [80, 72, 85, 64], [88, 66, 93, 59], [91, 78, 87, 70], [51, 86, 56, 79], [63, 88, 58, 81], [66, 84, 71, 77], [79, 87, 74, 80], [82, 85, 87, 79], [8, 86, 13, 78], [43, 82, 38, 75]];
    return { back:
      solid('M5 92V50L25 24H75L95 50V92Z', GLASS, { off: [0, 0], inside: flat('M25 24H75L95 50H45Z', GLASS[2]) + flat('M45 50H100V92H45Z', GLASS[1])
        + flat('M45 92V66C47 57 50 57 52 63C53 52 60 50 62 60C65 53 69 53 71 61C73 49 80 49 82 60C85 53 89 54 90 62C92 58 95 58 96 62V92ZM4 92V76C7 68 11 70 13 76H36C38 66 42 66 45 72V92Z', C.deep[0])
        + flat(greens.map(([a, b, c, d]) => leafShape(a, b, c, d, 5.4)).join(''), C.leaf[0]) + marks([[53, 76], [65, 68], [71, 80], [85, 73], [77, 70], [60, 83], [91, 84], [41, 83]], C.red[0], 5) })
      + line('M37.5 24L57.5 50M50 24L70 50M62.5 24L82.5 50M57.5 50V90M70 50V90M82.5 50V90M45 70H95M25 24V50M5 50H45M5 70H45', C.white[0], 1.8)
      + glint('M34 30L41 42M74 31L81 41', 2.6, .8)
      + line('M75 24L95 50V90', C.white[1], 3.4) + line('M45 50H95', C.white[1], 2.6) + line('M5 90V50L25 24H75M25 24L45 50V90', C.white[0], 3.4)
      + flat('M3 89H46V98H3Z', C.rust[0]) + flat('M46 89H97V98H46Z', C.rust[1])
      + line('M3 93.4H97M12 89V93M41 89V93M57 89V93M69 89V93M81 89V93M7 94V97.4M51 94V97.4M63 94V97.4M75 94V97.4M88 94V97.4', C.rust[2], .9, ' opacity=".5"')
      + flat('M15 55H35V98H15Z', C.white[0]) + flat('M18 58H32V74H18ZM18 77H32V94H18Z', GLASS[1]) + marks([[32.6, 75.6]], C.brown[1], 2.4) + glint('M21 68L28 60', 2.6, .8) };
  } };

  // ── Windmill ─────────────────────────────────────────────────────────────
  const sail = a => put(line('M0 0V-35', C.brown[1], 2.2) + flat('M1 -11H8.6V-34.4H1Z', C.white[0]) + line('M1.6 -16.8H8M1.6 -22.7H8M1.6 -28.6H8M4.8 -11.6V-33.8', C.wood[0], 1), 0, 0, a);
  A.vaderkvarn = { draw: () => ({ back:
    rod('M50 78V95M36 78L26 95M64 78L74 95M31 88H69', 'brown', 5.4)
    + solid('M30 30L50 13L70 30L74 82H26Z', BARN, { off: [0, 0], inside: line('M38 20L36.6 82M44 14L43.4 82M50 13V82M56 14L56.6 82M62 20L63.4 82', BARN[1], 1) + flat('M62 10H80V84H20V78H67.6Z', BARN[1]) + line('M29.6 26L25.6 82', C.white[0], 9) + line('M70.4 26L74.4 82', C.white[1], 9) })
    + solid('M42 59H58V75H42Z', 'white', { off: [-1, -1] }) + flat('M44.4 61.4H49V66H44.4ZM51 61.4H55.6V66H51ZM44.4 68H49V72.6H44.4ZM51 68H55.6V72.6H51Z', C.night[0])
    + solid(soft([[50, 5], [81, 31], [76, 37.6], [50, 16], [24, 37.6], [19, 31]]), 'dark', { off: [-2, -2.6] }),
    turning: put([45, 135, 225, 315].map(sail).join(''), 50, 38), hub: [50, 38],
    front: bead(50, 38, 4.4, 'wood') }) };

  // ── Balloon that is a tomato ─────────────────────────────────────────────
  A.ballong = { draw: () => ({ back:
    line('M43 77L40 87M57 77L60 87M50 77V87', C.brown[1], 1.6)
    + solid('M50 13C64 4 94 9 94 39C94 62 70 75 50 75S6 62 6 39C6 9 36 4 50 13Z', 'red', { off: [-7, -6], inside: line('M40 11C18 26 23 58 44 76M60 11C82 26 77 58 56 76', C.red[1], 2.6, ' opacity=".55"') })
    + glint('M16 41C15 31 19 24 26 19', 6.4)
    + solid('M39 73C46 75 54 75 61 73L58 79H42Z', 'crimson', { off: [-2, -1] })
    + solid('M38 86H62L59.6 95C59 98.6 41 98.6 40.4 95Z', 'tan', { off: [-3, -2], inside: line('M42 90h3M48.5 90h3M55 90h3M45 93.8h3M52 93.8h3', C.tan[1], 1.6) }) + line('M38.6 86H61.4', C.brown[0], 3)
    + line('M50 12C50 8 52 5 56 3', C.leaf[1], 4.6)
    + solid('M50 12C56 6 67 6 75 10C70 15 64 17 58 17C64 21 67 27 67 33C60 31 54 26 50 20C46 26 40 31 33 33C33 27 36 21 42 17C36 17 30 15 25 10C33 6 44 6 50 12Z', 'leaf', { off: [-2, -2] }) }) };

  // ── A bush of currants, an old apple tree and a jay ───────────────────────
  {
    const JAY = ['#d39c86', '#ad7360', '#eccab8'];     // the pinkish brown of a jay, and its pale crown
    const COAL = ['#34364a', '#20212f', '#6a7090'];    // feathers that are black, seen at night too
    const HAZEL = ['#c1702f', '#8c481d', '#eebd84'];   // the shell of a hazelnut
    const JAYBLUE = ['#3b9be6', '#2673bd', '#a9dbfb']; // the patch on its wing

    /** The same outline elsewhere, turned and scaled. For paths of absolute M, L, C, Q and Z only. */
    const at = (d, x, y, turn = 0, k = 1) => {
      const a = turn * Math.PI / 180, c = Math.cos(a) * k, s = Math.sin(a) * k;
      return d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, u, v) => P(x + u * c - v * s, y + u * s + v * c));
    };
    /** The same path in fewer characters: every step from where the last one ended. For absolute M, L, C, Q and Z only. */
    const tight = d => {
      let p = [0, 0], from = p;
      return d.replace(/([MLCQZ])([^MLCQZ]*)/g, (_, c, v) => {
        if (c === 'Z') { p = from; return 'Z'; }
        const n = (v.match(/-?[\d.]+/g) || []).map(Number), size = { M: 2, L: 2, Q: 4, C: 6 }[c], out = [];
        if (c === 'M') { p = from = n; return `M${n.join(' ')}`; }
        for (let i = 0; i < n.length; i += size) { for (let k = 0; k < size; k++) out.push(r1(n[i + k] - p[k % 2])); p = [n[i + size - 2], n[i + size - 1]]; }
        return c.toLowerCase() + out.join(' ').replace(/ -/g, '-').replace(/(^|[ -])0\./g, '$1.');
      });
    };

    // ── Currant bush ─────────────────────────────────────────────────────────
    /** A currant leaf from its stalk at 0 0 up to its tip, 20 long: blunt lobes with round teeth. And its veins. */
    const LOBED = 'M0 0Q-5 6 -8.6 1.6Q-14 1 -11.4 -4Q-17 -7 -13.4 -11Q-11.6 -15 -7.6 -12.4Q-9.6 -17.4 -4.6 -18.2Q0 -23 4.6 -18.2Q9.6 -17.4 7.6 -12.4Q11.6 -15 13.4 -11Q17 -7 11.4 -4Q14 1 8.6 1.6Q5 6 0 0Z';
    const VEINS = 'M0 -1L0 -14M0 -2L-8.4 -7.6M0 -2L8.4 -7.6';
    /** Many of them in one tone: [[x, y, turn, k], …]. Written in whole quarters of a unit, which is shorter. */
    const foliage = (l, t, vein) => {
      const all = d => tight(l.map(([x, y, turn, k]) => at(d, x * 4, y * 4, turn, k * 4)).join('').replace(/-?[\d.]+/g, v => Math.round(v))), d = all(LOBED);
      return put(flat(d, tone(t)[1], shift(5, 6)) + flat(d, tone(t)[0]) + line(all(VEINS), vein, 4.4), 0, 0, 0, .25);
    };
    /** A string of currants hanging from x y, smaller towards its end: [x, y, how wide], … k: which way it swings. */
    const string = (x, y, k = 0, n = 8) => [[-3.3, 3, 7.4], [3.3, 4.6, 7.4], [-3, 9.4, 7.4], [3, 11, 6.4], [-2.5, 15, 6.4], [2.4, 16.6, 6.4], [-.6, 20.6, 5.2], [.6, 25, 5.2]].slice(8 - n).map(([u, v, w]) => [x + u + k * v, y + v - (n < 8 ? 3 : 0), w]);
    const berries = (l, t) => {
      const each = (list, colour, d, k) => list.map(w => line(l.filter(q => q[2] === w || !w).map(q => `M${Math.round((q[0] - d) * 4)} ${Math.round((q[1] - d) * 4)}h1`).join(''), colour, r1(w * k * 4 || 7))).join(''), all = [7.4, 6.4, 5.2];
      return put(each(all, tone(t)[1], 0, 1) + each(all, tone(t)[0], .5, .82) + each([0], tone(t)[2], 1.4), 0, 0, 0, .25);
    };
    A.barbuske = { draw: () => ({ back:
      rod('M36 95C34 86 28 80 21 70M45 94C44 84 42 78 38 66M54 94C54 84 58 76 62 66M63 95C66 87 72 80 80 70', 'brown', 4.4)
      + solid('M27 98C29 91 40 89.4 50 89.4C60 89.4 71 91 74 98Z', 'soil', { off: [-3, 1] })
      + solid('M14 73C5 69 5 56 11 50C8 38 17 27 27 26C33 15 44 12 53 17C62 11 74 17 77 27C87 30 93 41 89 51C95 59 92 72 82 75C75 81 63 80 57 76C47 82 35 81 30 77C24 79 18 78 14 73Z', 'deep', { off: [-3, -3] })
      + foliage([[17.6, 41, -58, .76], [27, 27, -34, .78], [42, 20, -12, .78], [59, 20, 10, .8], [74, 28, 34, .82], [82, 44, 62, .76], [82, 63, 98, .72], [16, 63, -98, .72], [76, 74, 128, .56]], 'deep', C.deep[2])
      + berries([...string(36, 27, -.04, 7), ...string(62, 27, .03, 7), ...string(20, 45, -.08), ...string(49, 41, 0), ...string(79, 45, .07), ...string(35, 57, -.03, 6), ...string(64, 57, .04, 6)], 'red')
      + foliage([[37, 32, -14, .72], [61, 32, 10, .76], [21, 49, -24, .76], [49, 45, 2, .74], [79, 49, 22, .78], [34, 63, -10, .58], [65, 63, 12, .58]], 'leaf', C.leaf[2])
    }) };

    // ── Apple tree ───────────────────────────────────────────────────────────
    /** The leaves that the top of the ladder has gone in among. */
    const CLUMP = 'M61.6 43C60.6 36 67 32.6 72 35C76 30.6 86 32 87 38.6C88 43.6 84 47 80.6 45.6C79 49.6 73.6 50.4 71.4 47.6C67.6 50.4 62 48.4 61.6 43Z';
    A.appeltrad = { draw: () => {
      const apples = [[17, 38, 5.6, -10], [31, 20, 5.2, 12], [54, 13.6, 5.6, -8], [80, 24, 5.4, 14], [47, 36, 6, 6], [28, 54, 5.8, -12], [57, 53, 5.4, 10], [90, 43.6, 5, -6]], fallen = [[11.6, 91.6, 5.6, -24], [26, 93, 5.2, 30]];
      const all = [...apples, ...fallen];
      const lit = [[10, 46, 14, 51], [23, 32, 26, 26], [33, 42, 39, 44], [23, 45, 21, 50], [45, 22, 42, 17], [62, 21, 67, 17], [60, 30, 65, 33], [70, 28, 75, 30], [38, 30, 41, 25]];
      const dim = [[10, 56, 8, 50], [38, 60, 43, 57], [44, 47, 49, 49], [40, 11, 35, 11], [84, 15, 88, 21], [92, 34, 93, 28], [18, 60, 23, 60]];
      const edge = [[9, 34, 3, 29], [9, 34, 3, 37], [22, 25, 15, 18], [22, 24, 21, 14], [48, 10, 44, 3], [49, 10, 52, 3], [76, 13, 78, 4], [77, 14, 86, 9], [93, 34, 97, 27], [93, 35, 98, 38], [12, 58, 5, 63], [13, 59, 11, 67], [90, 53, 96, 57], [89, 54, 91, 62]];
      const over = [[17, 32.6, 22, 36], [54, 8.4, 48, 11], [84, 19.6, 85, 25], [24, 49, 23, 55], [61.6, 49, 62, 55], [43, 31, 42, 37]];
      const many = (l, w) => tight(l.map(([a, b, c, d]) => leafShape(a, b, a + (c - a) * 1.25, b + (d - b) * 1.25, w)).join(''));
      return { back:
        flat(oval(48, 57, 25, 12), C.deep[1])
        + solid('M30 97.6C36 93 40 86 37 78C33 69 26 63 19 58L24 53C32 57 39 62 44 67C45 60 44 54 43 46H50C50 53 51 58 54 63C60 59 67 54 73 46L79 50C73 60 63 66 58 74C54 82 58 92 67 97C68 98.6 60 98.4 55 96.4C51 98.8 47 98.8 43 96.6C38 98.8 30 99 30 97.6Z', 'brown', { off: [-4, 0], inside: flat('M34 56H60L55 67H34Z', C.brown[0]) + line('M43 92C46 86 46 81 43 75', C.brown[1], 1.8) + flat(oval(49.6, 74, 2.6, 3.8, 8), C.brown[1]) })
        + flat(many(edge.slice(0, 7), 5.6), C.deep[0]) + flat(many(edge.slice(7), 5.6), C.deep[1])
        + solid('M14 62C4 62 1 50 6 43C1 33 8 22 19 23C21 10 36 5 45 10C54 1 71 3 76 13C88 12 97 23 94 33C99 41 96 55 87 57C82 64 71 63 67 57C61 63 51 62 47 57C40 65 28 68 24 62C21 64 17 64 14 62Z', 'deep', { off: [-4, -4] })
        + flat('M10 48C6 40 10 30 19 30C20 22 30 19 36 24C42 26 43 35 38 40C37 48 28 52 22 48C18 51 13 51 10 48ZM42 24C40 15 50 9 57 12C63 7 73 10 73 18C80 21 79 31 72 32C68 38 58 38 54 33C47 35 42 30 42 24Z', C.leaf[0])
        + flat(many(lit, 4), C.leaf[2]) + flat(many(dim, 4), C.deep[2])
        + line('M78.4 88H89.4M76.2 78H87.2M74 68H85M71.8 58H82.8M69.6 48H80.6', C.wood[1], 2.4) + rod('M80.6 97L68.4 42M91.6 96.4L79.4 41', 'wood', 3.4)
        + flat(CLUMP, C.leaf[1], shift(.6, 1.8)) + flat(CLUMP, C.leaf[0]) + flat(many([[70, 43, 67, 38], [79, 41, 83.6, 37]], 4), C.leaf[2])
        + solid(all.map(([x, y, r]) => oval(x, y, r, r * .95)).join(''), 'red', { off: [-1.6, -1.4] }) + line(all.map(([x, y, r, a]) => `M${P(x, y - r * .75)}l${P(a / 10, -2.6)}`).join(''), C.brown[1], 1.3) + marks(all.map(([x, y]) => [x - 2.4, y - 1.4]), C.red[2], 2.2)
        + flat(many(over, 4.6), C.leaf[0])
        + line('M5 98L3.6 93.6M8 98L8.6 95M31 98L29.6 94M34 98L35 92.6M63 98L62 94M66 98L68.4 92.8M77.6 98L76.4 94.4M82 98L83.4 94M89 98L88 94.4M93 98L95 93.6', C.leaf[1], 1.8) };
    } };

    // ── Jay ──────────────────────────────────────────────────────────────────
    /** A hazelnut, its point down. */
    const NUT = 'M-6.6 -1C-6.6 -8 6.6 -8 6.6 -1C6.6 3 4.4 5.4 1.6 6.4Q.6 6.8 0 8.2Q-.6 6.8 -1.6 6.4C-4.4 5.4 -6.6 3 -6.6 -1Z';
    /** The feathers over the shoulder. */
    const COVERTS = 'M39 50C39 41 49 35.6 60 38C67 39.8 72.6 44 76 50.4Q76.8 52.6 74.6 52C69 50.6 64.6 51.2 59.6 53.6C53 58 42 59 39 50Z';
    A.notskrika = { draw: () => ({ back:
      solid('M20 95C19 88 28 85.6 38 86C50 83.4 68 84 76 88C82 90.4 83 94 81 96C74 99 28 99 20 95Z', 'stone', { off: [-3, -3] })
      + solid('M20.2 95C18.6 88 28 85.6 37 85.8C40.6 85.8 41 88.6 38.4 89C36.6 89.4 37 91.6 34 91.8C31.6 91.8 32 94 29 94.2C26.6 94.2 26.6 97 24 97Q21 96.6 20.2 95Z', 'leaf', { off: [-1, -1.4] })
      + solid('M78 56L95 74.6C98 78 97.6 82 94.6 84C92 86.6 88.6 86.6 86 84L68 68Z', COAL, { off: [-1.6, -2.2], inside: line('M80 64L95 81M74 67L90 84.6', COAL[2], 1.2) })
      + line('M46 78L44.6 87M58.6 78L59.4 87', JAY[1], 2.8) + line('M44.6 87L38.6 87.6M44.6 87L41 90M44.6 87L49 88.6M59.4 87L53.8 88M59.4 87L56.8 90.2M59.4 87L64 88.6', JAY[1], 2.2)
      + solid('M39 70H53C53 77 50.6 80 48.6 82Q46 84 43.6 82C41.6 80 40 77 39 70ZM52 70H66C66 77.6 63.4 80.6 61.4 82.4Q59 84 57 82C54.4 80 52.6 77 52 70Z', JAY, { off: [-2.4, -2] })
      + solid('M24.6 21C26 13.6 32 8 39.4 7.4C45 7 50 8.4 53 11.6C55 13.6 54.6 18 56 22.6C58 28 62 32.4 67 35.4C76 41 84 48 88 58C88 66 82 73 74 76C64 80 52 80 43.6 75.4C32 69.4 26 60 25.6 50C25.4 44 27 40 26 35C25 31 23.8 26 24.6 21Z', JAY, { off: [-2.6, -3.4], inside:
        flat('M48 10L64 30L84 48L72 52L46 30Z', JAY[0]) + flat('M83 43C78.6 44.6 75.6 47.4 74.6 52L86 72H94V44Z', C.white[0])
        + flat('M20 34H32L34.6 46C31 50.4 25.6 50.6 22 47Z', C.white[0])
        + flat('M20 21C28 21.6 32 16.6 38 15.4C45 14 51 16.4 57.6 25L62 12L46 0H20Z', JAY[2]) + line('M28.6 18.4L30.4 15M32.6 14.2L34.8 11M36.6 14.6L38.6 11.4M40.6 11.4L43 8.8M44.6 13.6L46.8 10.8M49 15.6L51 12.8', COAL[0], 1.4) })
      + flat('M25 31C30.4 30.4 35 33.4 36.4 38.4C37.4 43 34.6 47 31.2 46.4C29.6 42 25 38 25 31Z', COAL[0])
      + flat('M27 27L15 29L14.6 36L27 32Z', C.beet[1])
      + solid(at(NUT, 9.8, 34.2, 58, 1.04), HAZEL, { off: [-1, -1.8], inside: flat(at('M-8 -3.4Q0 -1 8 -3.4L8 -9L-8 -9Z', 9.8, 34.2, 58, 1.04), HAZEL[2]) + line(at('M-2.6 .4L-1.8 3.6M1.4 .8L1 4.4', 9.8, 34.2, 58, 1.04), HAZEL[1], .9) })
      + flat('M27.6 28.6C21.6 30.6 16.8 34 13 38.6C18 38.6 24 36.8 28.6 33.4Z', COAL[1])
      + flat('M27.4 20.6C20.4 21 14 23.8 9.8 29.4C15 28.2 21 28.6 27.6 29.6Q29 25 27.4 20.6Z', COAL[0]) + line('M25 23.8C21 24 18 24.8 15.6 26.4', COAL[2], 1.3)
      + solid('M41 53C46 45 62 42 71 47C79 53 86 65 90 76.6C80 77.6 66 76.4 56 72C48 68.6 42 62 41 53Z', COAL, { off: [-.8, -1.6], inside:
        line('M67 69.4L85 74.6M73 65.6L84.6 71', COAL[2], 1.2)
        + flat('M60 48C68 47 77 53 80.6 64.6C75 62.6 69 63.4 64.6 66.6Z', C.white[0])
        + flat('M40 50H60C60.6 56 61.8 61.6 64 66.8C58 71.6 46 68 41 58Z', JAYBLUE[0]) + line('M46.6 56C47.6 60 49 63 51 67M52 56C53 60 54.6 64 56.6 69M57.6 54C58.6 59 60 63 62 68', COAL[1], 1.7) + line('M49.2 57C50 60 51.2 62.6 52.8 65.4M54.6 56C55.4 60 56.8 63.4 58.4 66.6', JAYBLUE[2], 1.1) })
      + flat(COVERTS, JAY[1], shift(.2, 1.8)) + flat(COVERTS, JAY[0])
      + marks([[35, 23.4]], C.sky[2], 6.8) + marks([[34.6, 23.4]], COAL[1], 4.2) + marks([[33.6, 22.4]], '#fff', 1.4)
      + line('M18 98L16 93M22 98L22.6 94.6M76 98L75 94.4M80 98L82 92.6M84 98L87 94', C.leaf[1], 1.8) }) };
  }

  // ── Wheelbarrow ──────────────────────────────────────────────────────────
  A.skottkarra = { draw: () => ({
    back: flat('M13 48L20 40H73L80 48Z', ENAMEL[1]) + rod('M13 48L20 40H73L80 48', ENAMEL, 4),
    front: line('M57 72L63 95.6H70L74 66', C.stone[1], 4.4) + line('M56.6 71.6L62.6 95M73.4 65.6L69.6 95', C.stone[0], 2.4)
      + solid('M13 48H80L70 66C69 68 67 69.4 64.6 70L34 78C30 79 27 77 25.8 74Z', ENAMEL, { off: [-5, -4] }) + glint('M22 55C24 61 26 65 28 69', 4.6)
      + rod('M13 48H80', ENAMEL, 5)
      + bead(20, 84, 13.8, 'dark') + dots([[19, 83, 8.6]], C.stone[2]) + line('M19 75V91M11 83H27', C.stone[1], 2)
      + rod('M20 84L95 60', 'wood', 5.6) + rod('M87 62.6L95 60', 'red', 6.6) + bead(20, 84, 4.4, 'red') }) };

  // ── Midsummer wreath ─────────────────────────────────────────────────────
  A.krans = { draw: () => ({ back:
    line('M24 57C30 46 40 44 50 44C60 44 70 46 76 57', C.leaf[1], 5)
    + solid(leafShape(28, 58, 20, 49, 7) + leafShape(32, 51, 27, 40.6, 7.4) + leafShape(43, 47, 36, 39, 7.4) + leafShape(51, 46, 52, 38.4, 7) + leafShape(60, 46, 66, 39, 7.4) + leafShape(69, 51, 75.6, 42.4, 7.4) + leafShape(73, 57, 80, 51, 6.6), 'leaf', { off: [-1, -1] })
    + flat(petals(35, 50, 2.6, 6.4, 8, 0, .9) + petals(66.6, 50.6, 2.6, 6.4, 8, 20, .9), ENAMEL[0]) + marks([[35, 50], [66.6, 50.6]], C.plum[0], 3.2)
    + flat(petals(26, 56, 2.6, 5.8, 5, -90, 1.2) + petals(57.4, 46.4, 2.6, 6, 5, -70, 1.2), C.pink[0]) + marks([[26, 56], [57.4, 46.4]], C.yellow[0], 3.6)
    + flat(frill(45.6, 47, 5.4, 5.4, 9, 1.8) + frill(74.4, 56, 4.8, 4.8, 9, 1.6), C.white[0]) + marks([[45.6, 47], [74.4, 56], [30.6, 54.4], [51.6, 42.6], [62, 44.4], [40.4, 44.6], [69.8, 55.4]], C.yellow[0], 4) }) };

  // ── Basket ───────────────────────────────────────────────────────────────
  A.korg = { draw: () => {
    let v = ''; for (let r = 0; r < 6; r++) for (let c = 0; c < 8; c++) v += `M${r1(17 + c * 9 + (r % 2) * 4.5)} ${58 + r * 7}h4`;
    return { back: rod('M21 45C15 -6 85 -6 79 45', 'wood', 6) + flat('M19 46C28 38 72 38 81 46C72 53 28 53 19 46Z', C.brown[1]),
      front: solid('M19 46C32 53 68 53 81 46L76 91C74 99.8 26 99.8 24 91Z', 'tan', { off: [0, 0], inside: line(v, C.tan[2], 4.6) + flat('M75 46L70 88C67 95 40 97 24 93V101H80L84 44Z', C.brown[1], ' opacity=".32"') })
        + rod('M19 46C32 53 68 53 81 46', 'wood', 6) + line('M23 46.6l2.6 2.4M31 48.7l2.6 2.4M39 50l2.6 2.4M47 50.5l2.6 2.4M55 50.2l2.6 2.4M63 49.2l2.6 2.4M71 47.4l2.6 2.4', C.wood[1], 1.4) }; } };

  if (typeof module !== 'undefined' && module.exports) module.exports = A;
  root.GR_GARDEN = A;
})(typeof window !== 'undefined' ? window : globalThis);

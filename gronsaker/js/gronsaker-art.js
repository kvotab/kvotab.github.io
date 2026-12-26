/* ==========================================================================
   GRÖNSAKSLANDET: THE VEGETABLES, PAINTED

   Seventy-two pictures, each a string of SVG in a square of 100 by 100, with
   the brush of gronsaker-brush.js; fruit, berries, nuts and seeds are in
   gronsaker-art-fruit.js. A vegetable stands as it grows or lies as it does in
   the shop, and it has to be known at the size of a thumbnail, without its name
   and among its likes: a yellow beet from a yellow onion, a savoy cabbage from
   a white one.

     A[id].draw()   the picture
     A[id].face     [x, y, size]: where two eyes and a smile are laid when
                    somebody has eaten it; on its largest body, over nothing
                    that makes it known

   They were painted a kind at a time, and each kind has its own tones and its
   own helpers beside it. A tone is [its own, its shadow, its light].

   Pure. tests/test-art.js looks at how they are written, the part "drawings"
   of tests/test-ui.py at what is seen.
   ========================================================================== */
(function (root) {
  'use strict';

  const B = typeof module !== 'undefined' && module.exports ? require('./gronsaker-brush.js') : root.GR_BRUSH;
  const { C, tone, P, r1, oval, solid, flat, line, glint, dots, leaf, ball, put } = B;
  const A = {};

  // ══ The first ones ═══════════════════════════════════════════════════════
  // They settled how the others look.
  {
    A.tomat = { face: [50, 62, 1.15], draw: () =>
      solid('M50 27C66 16 93 25 93 57C93 80 75 94 50 94C25 94 7 80 7 57C7 25 34 16 50 27Z', 'red', { off: [-7, -6] })
      + glint('M19 52c1-8 5-14 11-17', 6.5)
      + line('M50 28C50 20 53 14 58 10', C.leaf[1], 5)
      + solid('M50 26C56 20 66 19 74 23C69 28 63 31 58 31C64 35 67 41 67 47C60 45 54 40 50 34C46 40 40 45 33 47C33 41 36 35 42 31C37 31 31 28 26 23C34 19 44 20 50 26Z', 'leaf', { off: [-2, -2] }) };
    A.aubergine = { face: [47, 62, 1.1], draw: () =>
      solid('M58 24C70 28 80 44 80 62C80 84 64 96 46 96C28 96 14 84 16 66C18 48 36 44 42 28C46 22 52 21 58 24Z', 'plum', { off: [-7, -4] })
      + glint('M25 68c1-9 7-14 14-20', 6, .4)
      + line('M57 18C60 12 64 8 70 6', C.leaf[1], 6.5)
      + solid('M40 34C36 24 44 14 56 15C68 16 76 26 74 40C70 38 67 35 65 32C63 37 60 41 56 44C53 39 51 36 50 32C47 34 44 35 40 34Z', 'leaf', { off: [-3, -3] }) };
    A.champinjoner = { face: [40, 66, .9], draw: () =>
      put(solid('M-9 0C-8 14 -10 24 -12 30C-12 36 12 36 12 30C10 24 8 14 9 0Z', 'white', { off: [-4, -1] }) + solid('M-26 2C-28 -20 -12 -30 0 -30C12 -30 28 -20 26 2C20 8 -20 8 -26 2Z', 'cream', { off: [-4, -4] }) + glint('M-17 -8c1-6 5-10 10-12', 4.5, .7), 70, 56, 10, .86)
      + solid('M29 58C31 72 28 82 25 90C25 97 55 97 55 90C52 82 49 72 51 58Z', 'white', { off: [-5, -1] })
      + flat('M10 57C16 70 64 70 70 57Z', C.tan[1]) + line('M18 61l5 3M28 62l3 5M40 62v6M52 62l-3 5M62 61l-5 3', C.brown[1], 1.4)
      + solid('M8 56C4 28 24 14 40 14C56 14 76 28 72 56C62 63 18 63 8 56Z', 'white', { off: [-6, -5] }) + glint('M20 41c2-8 7-13 13-15', 5.5, .9) };
  }

  // ══ Roots and onions ═════════════════════════════════════════════════════
  {
    // ── Tones that C does not have ───────────────────────────────────────────
    const ROSY = ['#b9588f', '#8f3b70', '#e09cc4'];     // the turnip's shoulders, between pink and purple
    const RADISH = ['#e63e62', '#b8274d', '#ff9db0'];   // between red and pink: the radish
    const ROUGH = ['#dcc08c', '#b3925c', '#f3e2b9'];    // the celeriac's rough skin, between cream and tan
    const SKIN = ['#de9640', '#b46c27', '#f7cb8b'];     // the yellow onion's dry skin
    const BARK = ['#5b473f', '#3b2c28', '#9b8174'];     // the scorzonera's black bark, light enough to be seen on the dark tile
    const SWEET = ['#c4574a', '#983b3f', '#ec9583'];    // the sweet potato's red skin

    // ── What several of them need ────────────────────────────────────────────
    /** A point in whole numbers: near enough for the edge of a leaf, and short. */
    const I = (x, y) => `${Math.round(x)} ${Math.round(y)}`;
    /** A point in half units, for what is thinner than a leaf. */
    const H = (x, y) => `${Math.round(x * 2) / 2} ${Math.round(y * 2) / 2}`;
    /** A patch of another colour on a solid: all of it in the shadow's tone, and `lit`, as far as the light comes round, in its own. For `inside`. */
    const patch = (all, lit, t) => flat(all, tone(t)[1]) + flat(lit, tone(t)[0]);
    /** An outline of points "x y" turned by some degrees, scaled, and moved to x y: so that several things can be one solid, all in the same light. */
    function moved(d, x, y, turn = 0, k = 1) {
      const c = k * Math.cos(turn * Math.PI / 180), z = k * Math.sin(turn * Math.PI / 180);
      return d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, u, v) => H(x + u * c - v * z, y + u * z + v * c));
    }
    /** A point on a bent rib [x0, y0, bend x, bend y, tip x, tip y], s to the side of it. */
    function xy([x0, y0, cx, cy, x1, y1], t, s = 0) {
      const u = 1 - t, dx = u * (cx - x0) + t * (x1 - cx), dy = u * (cy - y0) + t * (y1 - cy), m = Math.hypot(dx, dy) || 1;
      return [u * u * x0 + 2 * u * t * cx + t * t * x1 - dy / m * s, u * u * y0 + 2 * u * t * cy + t * t * y1 + dx / m * s];
    }
    /** The bend that takes a curve from a to b through m. */
    const bend = (a, m, b, as = P) => as(2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2);
    /** The rib itself, from a to b (0 the stalk's foot, 1 the tip). */
    const rib = (s, a, b) => `M${I(...xy(s, a))}Q${bend(xy(s, a), xy(s, (a + b) / 2), xy(s, b), I)} ${I(...xy(s, b))}`;
    /** The outline of a leaf with a wavy edge along a bent rib: it begins at `from`, is w wide, widest at `wide`, with n waves a side. */
    function waved(s, w, { from = 0.3, wide = 0.42, n = 3, deep = 0.2 } = {}) {
      const k = Math.log(0.5) / Math.log(wide), f = t => w / 2 * Math.sin(Math.PI * t ** k) ** 0.75;
      const q = (t, side) => I(...xy(s, from + (1 - from) * t, side)), notch = t => f(t) * (1 - deep * 0.6);
      let a = `M${q(0, 0)}`, b = '';
      for (let i = 1; i <= n; i++) {
        const m = (i - 0.5) / n, e = i / n;
        a += `Q${q(m, f(m) * (1.12 + deep))} ${i < n ? q(e, notch(e)) : q(1, 0)}`;
        b = `Q${q(m, -f(m) * (1.12 + deep))} ${i > 1 ? q(e - 1 / n, -notch(e - 1 / n)) : q(0, 0)}` + b;
      }
      return a + b + 'Z';
    }
    /** Leaves of one tone, each along its own rib, with stalks, ribs and side ribs in one colour. They must not lie over one another. */
    function blades(ribs, w, t, colour, o = {}) {
      const from = o.from === undefined ? 0.3 : o.from, L = 1 - from, all = f => ribs.map(f).join('');
      return solid(all(s => waved(s, w, { ...o, from })), t, { off: [-2.6, -2], inside: line(all(s => rib(s, from, 0.9)
          + (o.side || [0.28, 0.55]).map(x => `M${I(...xy(s, from + L * (x + 0.2), w * 0.27))}L${I(...xy(s, from + L * x))}L${I(...xy(s, from + L * (x + 0.2), -w * 0.27))}`).join('')), colour, 1.7) })
        + (o.stalk === 0 ? '' : line(all(s => rib(s, 0, from + L * 0.22)), colour, o.stalk || 3.8));
    }
    /** A lens from one point to another: a leaflet. */
    function lens(x0, y0, x1, y1, w) {
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, m = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / m * w, ny = (x1 - x0) / m * w;
      return `M${I(x0, y0)}Q${I(mx + nx, my + ny)} ${I(x1, y1)}Q${I(mx - nx, my - ny)} ${I(x0, y0)}Z`;
    }
    /** A strap of a leaf along a bent rib: how wide at its foot, its middle and its end, and how far the point goes beyond. */
    function strap(s, [w, m, v], tip = 4) {
      const e = k => [0, 0.5, 1].map((t, i) => xy(s, t, k * [w, m, v][i] / 2)), a = e(1), b = e(-1), [x, y] = xy(s, 1), [u, z] = xy(s, 0.9), l = Math.hypot(x - u, y - z);
      return `M${H(...a[0])}Q${bend(...a, H)} ${H(...a[2])}L${H(x + (x - u) / l * tip, y + (y - z) / l * tip)}L${H(...b[2])}Q${bend(...b, H)} ${H(...b[0])}Z`;
    }
    /** The thin end of a root: it leaves a ball (its middle, its radius) along the ball's own edge, towards `a` degrees, and ends `len` beyond it, `side` to the side. f: how broad its root is on the ball. */
    function tail(x, y, r, a, len, side = 0, f = 0.6) {
      const c = Math.cos(a * Math.PI / 180), z = Math.sin(a * Math.PI / 180), p = (d, s) => P(x + d * c - s * z, y + d * z + s * c), g = Math.sqrt(1 - f * f), h = r * (g + f * f / 1.5 / g);
      return `M${p(r * g, r * f)}Q${p(h, r * f / 3)} ${p(r + len * 0.4, 1.6)}Q${p(r + len * 0.75, 0.6 + side * 0.3)} ${p(r + len, side)}Q${p(r + len * 0.65, side * 0.2 - 1)} ${p(r + len * 0.36, -1.6)}Q${p(h, -r * f / 3)} ${p(r * g, -r * f)}Z`;
    }

    // ── The pictures ─────────────────────────────────────────────────────────
    A.kalrot = { face: [50, 70, 1.1], draw: () => {
      const edge = 'C76 54 72 59 64 56C57 53 52 50 45 54C38 58 34 53 27 53C19 53 17 60 9 57L0 54Z', top = 'M0 0H100V52C95 57 89 48 82 51' + edge;
      return line('M33 91c-3 1 -5 3 -6 6M68 90c3 1 4 3 5 6M41 92l-2 5', C.straw[1], 1.8)
        + blades([[45, 25, 39, 11, 14, 15], [56, 25, 60, 10, 87, 11]], 19, 'sage', C.sage[2], { from: 0.34, deep: 0.35, stalk: 4.6 })
        + solid('M46 25L43 6C46 4 52 4 54 6L55 25Z', 'sage', { off: [-2.4, -1] }) + flat(oval(48.6, 6, 5, 1.9), C.lime[2])
        + solid('M50 29C68 25 91 36 91 60C91 77 75 89 60 92C56 93 54 95 52 98C48 95 45 93 40 92C25 89 9 77 9 60C9 36 32 25 50 29Z', 'straw', { off: [-6.5, -5], inside:
          flat(top, C.purple[2], ' transform="translate(0 4)" opacity=".5"') + patch(top, 'M0 0H44V24C62 20 82 30 84.5 50.2L82 51' + edge, 'purple') + line('M27 38C38 44 62 44 73 38', C.purple[1], 1.8, ' opacity=".7"') })
        + solid('M36 34C38 29 39 25 40 21C45 24 55 24 60 21C61 25 62 29 64 34C58 39 42 39 36 34Z', 'sage', { off: [-3, -1.5], inside: line('M38 27C45 31 55 31 62 27M37 31C44 35 56 35 63 31', C.sage[1], 1.8) })
        + glint('M18 50c2 -5 5 -8 10 -10', 5.5);
    } };
    A.rodbeta = { face: [49, 64, 1.1], draw: () =>
      blades([[47, 45, 40, 28, 13, 20], [54, 45, 62, 26, 86, 12]], 24, 'leaf', C.crimson[0]) + blades([[50, 46, 45, 27, 48, 2]], 25, 'deep', C.crimson[0])
      + flat(tail(51, 62, 26, 86, 11, -5), C.beet[1])
      + solid('M50 43C60 37 81 43 81 63C81 79 66 88.5 50 88.5C34 88.5 19 79 19 63C19 43 40 37 50 43Z', 'beet', { off: [-6, -5], inside: line('M37 45C44 50 56 50 63 45', C.beet[1], 1.8) })
      + glint('M27 60c1 -6 4 -9 8 -11', 5.5, 0.4) };
    A.polkabeta = { face: [29, 50, 0.8], draw: () => {
      const side = [[34, 33, 28, 18, 9, 13], [42, 33, 48, 16, 67, 9]], mid = [[38, 33, 34, 16, 37, 3]];
      return blades(side, 18, 'leaf', C.pink[0], { stalk: 0 }) + blades(mid, 17, 'deep', C.pink[0], { stalk: 0 }) + line([...side, ...mid].map(s => rib(s, 0, 0.45)).join(''), C.pink[0], 3.4)
        + flat(tail(38, 54, 25.5, 102, 18, 6, 0.42), C.crimson[1])
        + solid('M38 31C48 26 67 34 67 54C67 70 54 80 38 80C21 80 8 70 8 54C8 34 28 26 38 31Z', 'crimson', { off: [-5, -4], inside: line('M27 33C34 37 43 37 50 33', C.crimson[1], 1.8) + flat(oval(67, 70, 28), C.crimson[1]) })
        + glint('M15 47c1 -5 4 -8 8 -10', 4.6)
        + ball(68, 71, 27, 'crimson', { off: [-2.5, -2.5] }) + flat(oval(67, 70, 24), C.white[0]) + line(oval(67, 70, 17.4, 17), C.pink[0], 4.2) + line(oval(67.4, 69.7, 9.2, 8.9), C.pink[0], 3.9) + flat(oval(67.7, 69.6, 3.4), C.pink[0]);
    } };
    A.radisa = { face: [50, 66, 0.82], draw: () => {
      const s = [[48, 44, 38, 30, 6, 31], [52, 44, 62, 28, 94, 27], [49, 44, 43, 24, 31, 4], [51, 44, 57, 22, 68, 3]];
      const tip = 'M-14.5 9Q-9 6 -5 11Q3 6 7 10Q11 8 14.5 9Q10 16 3 19Q1 24 6 32Q-2 27 -3 19Q-10 16 -14.5 9Z';
      return blades(s, 21, 'leaf', C.pale[0], { wide: 0.6, stalk: 0, deep: 0.34, from: 0.4, n: 2 })
        + line(s.map(q => rib(q, 0, 0.52)).join('') + 'M36 54L50 42L64 54M50 42V58', C.pale[0], 3.4)
        + solid(oval(24, 62, 14) + oval(76, 63, 14), RADISH, { off: [-3, -2.4] }) + ball(50, 66, 17, RADISH, { off: [-3.4, -2.6] })
        + solid(moved(tip, 24, 62, 28, 0.83) + moved(tip, 76, 63, -26, 0.83) + moved(tip, 50, 66), 'white', { off: [-1.4, -2] })
        + glint('M39 64c0 -5 3 -8 6 -9M15 60c0 -4 2 -6 5 -7M67 60c0 -4 2 -6 4 -7', 3.4)
        + line('M45 44Q50 46 55 44', C.red[0], 4);
    } };
    A.rotselleri = { face: [50, 55, 1.1], draw: () =>
      line('M24 84c-4 2 -6 4 -7 8M36 90c-1 3 -4 4 -4 7M48 92c1 2 -1 3 0 6M62 91c1 3 4 4 5 6M76 86c4 2 6 4 8 7', ROUGH[1], 2.2)
      + solid('M36 32C38 22 37 14 37 6H47C47 14 48 22 51 32C54 22 54 14 54 7H64C64 14 63 22 64 32Z', 'pale', { off: [-2.6, 0], inside: line('M41 6L42 32M58 7L57 32', C.pale[1], 1.4) })
      + solid('M24 40C27 32 25 25 20 17L30 12C36 20 41 28 44 36C46 28 46 24 46 18H56C56 24 56 28 57 36C61 28 64 21 69 13L79 18C75 25 74 32 77 40Z', 'pale', { off: [-2.6, 0], inside: line('M24 15C30 22 33 28 35 37M50 18V34M74 15C69 22 67 28 66 37', C.pale[1], 1.4) })
      + flat(oval(42, 6, 5, 2.2) + oval(59, 7, 5, 2.2) + oval(25, 14.5, 5.6, 2.4, -26) + oval(51, 18, 5, 2.2) + oval(74, 15.5, 5.6, 2.4, 26), C.lime[2])
      + line('M39 5.8Q42 7.6 45 5.8M56 6.8Q59 8.6 62 6.8M48 17.8Q51 19.6 54 17.8M22 15.6Q26 15.6 28 12.6M71 13.8Q73 16.8 77 16.6', C.pale[0], 1.2)
      + solid('M50 28C62 24 74 27 82 36C89 43 92 52 90 60C96 65 94 74 87 76C87 84 79 89 72 86C68 93 57 94 52 89C46 95 35 94 31 88C24 91 16 86 15 78C7 75 5 66 10 61C8 52 11 43 18 36C26 27 38 24 50 28Z', ROUGH, { off: [-6, -5], inside:
        line('M36 34c5 2 9 2 13 2M56 36c4 0 7 -1 9 -2M29 47h5M69 45h7M79 56h6M90 60c-4 0 -7 2 -8 5M87 76c-4 -2 -7 -1 -9 1M72 86c-1 -4 -4 -6 -8 -5M52 89c0 -4 -2 -6 -5 -8M31 88c0 -4 3 -6 7 -6M15 78c3 -3 6 -3 9 -1M10 61c4 0 6 2 7 5M83 49h.1M80 67h.1M63 42h.1', ROUGH[1], 2) })
      + line('M27 69h.1M73 71h.1M58 81h.1M39 75h.1', ROUGH[1], 6.6) + line('M26.6 68.6h.1M72.6 70.6h.1M57.6 80.6h.1M38.6 74.6h.1', ROUGH[2], 4)
      + line('M18 54c0 -3 1 -5 2 -7M25 41c2 -2 3 -3 5 -4', ROUGH[2], 4) };
    A.majrova = { face: [50, 72, 1], draw: () => {
      const o = { deep: 0.32, wide: 0.55 }, edge = 'C77 57 76 63 68 61C61 59 56 55 49 58C42 61 37 60 31 57C25 54 20 62 13 61L0 58Z';
      return blades([[46, 48, 40, 28, 14, 21], [54, 48, 62, 28, 88, 17]], 23, 'leaf', C.lime[0], o) + blades([[50, 48, 46, 27, 48, 2]], 24, 'pale', C.lime[2], o)
        + solid('M50 45C67 40 94 46 94 64C94 79 74 85 58 88C54 90 54 93 57 98.5C49 97 46 93 42 88C26 85 6 79 6 64C6 46 33 40 50 45Z', 'white', { off: [-6.5, -4.5], inside:
          patch('M0 0H100V58C96 64 90 57 84 57' + edge, 'M0 0H44V40.5C61 35.5 85 40 87.3 57.4L84 57' + edge, ROSY) + line('M34 48C42 53 58 53 66 48', ROSY[1], 1.8, ' opacity=".7"') })
        + glint('M15 59c2 -5 6 -7 11 -8', 5);
    } };
    A.svartrot = { face: [55, 76, 0.62], draw: () => {
      const tuft = (x, y) => lens(x, y, x + 6, y - 9, 3) + lens(x, y, x + 11, y - 4, 3) + lens(x, y, x + 10, y + 2, 3), peeled = 'M29 84.5L33.9 81.7C46 74.7 58.2 67 69.7 60.5L71.7 64.2L60.6 75.2L74.3 72.3L';
      const slice = (x, y) => flat(oval(x, y, 7.5), BARK[1]) + flat(oval(x - 0.6, y - 0.6, 5.6), C.white[0]) + line(oval(x - 0.6, y - 0.6, 2.8), C.white[1], 1);
      return solid(tuft(74, 13) + tuft(85, 36) + tuft(86, 64), 'pale', { off: [-0.8, -1.2] })
        + solid('M3 45C14 41 22 34 34 28C46 22 56 14 67 8C74 5 80 13 75 19C63 26 52 32 38 38C27 43 14 47 3 45ZM2 72C14 69 24 62 36 55C50 47 64 38 77 31C85 28 92 37 86 43C73 50 60 57 44 64C30 70 14 75 2 72ZM2 95C16 92 25 87 34 82C48 74 62 65 75 58C82 55 89 59 89 67C89 73 85 76 80 78C66 84 52 89 38 92.5C26 96 12 97 2 95Z', BARK, { off: [-2, -3.4], inside:
          line('M27 35C33 32 39 29 44 26M51 22L66 13M29 62C38 57 45 53 53 48M60 44L76 36M34 34l2 2M57 23l2 3M40 60l2 2M68 44l2 3', BARK[2], 2) })
        + flat(peeled + '73 81.3C61.3 86 49.7 89.9 38.1 92.8L33.2 90.7L46.4 81.9Z', C.white[1]) + flat(peeled + '73.7 76.4C60.5 81.9 48 86 36.3 88.7L46.4 81.9Z', C.white[0])
        + slice(86, 87) + slice(76, 90.5);
    } };
    A.sotpotatis = { face: [38.5, 39.5, 0.9], draw: () =>
      solid('M3 60C8 54 9 46 16 38C27 24 48 11 66 11C78 11 85 15 95 11C92 21 91 33 80 43C67 55 45 66 28 65C18 64 12 60 3 60Z', SWEET, { off: [-4, -6], inside: line('M47 25c3 1 5 1 7 0M64 18c3 2 6 2 9 1M71 34c3 1 6 0 8 -2M82 21c2 1 3 1 5 0', SWEET[1], 2) })
      + glint('M24 36c5 -6 11 -11 18 -14', 4.6)
      + solid('M50 52C66 48 86 58 97 85C82 94 62 98 48 94Z', SWEET, { off: [-3, -5], inside: line('M74 62c3 1 6 3 8 6M80 78c3 0 6 -1 8 -2', SWEET[1], 2) })
      + solid(oval(48, 73, 17, 21.5, 8), 'orange', { off: [-1.5, -1.5] }) + line(oval(47, 72, 12.5, 16.5, 8), C.orange[2], 1.8) + line('M44 66v3M50 72v3M45 78v2', C.orange[1], 1.8) };
    A.gullok = { face: [35.5, 62, 1], draw: () => {
      const half = 'M77 51C79 59 98 62 98 77C97 90 87 95 77 95C67 95 57 90 56 77C56 62 75 59 77 51Z';
      return line('M33 90l-4 5M39 91l-1 6M45 91l2 6M51 90l4 4M73 94l-1 4M78 94l1 4', C.tan[1], 1.8)
        + solid('M33 4C37 9 40 5 43 2C44 7 48 6 51 4C47 13 49 22 56 29C68 38 81 47 81 64C81 81 63 92 43 92C23 92 5 81 5 64C5 47 20 39 31 30C38 24 39 14 33 4Z', SKIN, { off: [-6, -4], inside:
          line('M40 12C39 32 22 42 21 64C21 78 29 87 37 92M45 12C47 32 65 42 66 64C66 78 57 87 49 92M42.5 18C41 40 40 70 43 92', SKIN[1], 1.8, ' opacity=".7"') + flat(half, SKIN[1], ' transform="translate(-2.5 -1)"') })
        + glint('M13 61c1 -8 5 -13 11 -17', 5)
        + solid(half, SKIN, { off: [-2, -2] })
        + flat('M77 57C80 64 95 66 95 77C94 87 86 92 77 92C68 92 60 87 59 77C59 66 74 64 77 57Z', C.white[0]) + line('M77 63C69 68 64 70 64 77C64 85 70 88.5 77 88.5C84 88.5 90 85 90 77C90 70 85 68 77 63M77 69C72 73 69 75 69 78.5C69 82.5 73 84.5 77 84.5C81 84.5 85 82.5 85 78.5C85 75 82 73 77 69', C.straw[1], 1.6) + flat('M77 74C75 76 73.5 77 73.5 79C73.5 81 75 81.5 77 81.5C79 81.5 80.5 81 80.5 79C80.5 77 79 76 77 74Z', C.lime[0]); } };
    A.salladslok = { face: [30, 74.2, 0.6], draw: () => {
      const side = 'M-3.7 -2C-3.7 10 -4 17 -7 23C-11 31 -6 37 0 37C6 37 11 31 7 23C4 17 3.7 10 3.7 -2Z', off = [-2.6, 0], pale = flat('M-20 -6H20V7C8 12 -8 12 -20 7Z', C.pale[0]);
      return put(solid(strap([-10, 2, -14, -26, -30, -40], [6, 7, 3]) + strap([-2, 2, -4, -30, -8, -56], [6, 7, 3]) + strap([10, 2, 17, -24, 31, -32], [6, 7, 3]), 'deep', { off: [-2, 0] })
        + solid(strap([-6, 2, -10, -28, -20, -50], [6, 7, 3]) + strap([3, 2, 4, -30, 5, -60], [6, 7, 3]) + strap([7, 2, 12, -28, 20, -48], [6, 7, 3]), 'leaf', { off: [-2, 0] })
        + line('M-26 31L-30 35M-22 34L-23 39M-3 39L-4 45M3 39L4 45M22 34L23 39M26 31L30 35', C.tan[0], 1.5)
        + solid(moved(side, -8.5, 0, 26) + moved(side, 8.5, 0, -26), 'white', { off, inside: pale })
        + solid('M-4.2 -2C-4.2 8 -5 14 -9 19C-18 30 -10.5 41 0 41C10.5 41 18 30 9 19C5 14 4.2 8 4.2 -2Z', 'white', { off, inside: pale })
        + solid('M-13 -4H13V4H-13Z', 'red', { off: [-2, -1] }), 48, 53, 40, 0.94);
    } };
    A.ramslok = { face: [26, 47, 0.72], draw: () => {
      const star = (x, y, r, a) => { let d = ''; for (let i = 0; i < 12; i++) { const b = (a + i * 30) * Math.PI / 180, k = i % 2 ? r * 0.42 : r; d += (i ? 'L' : 'M') + H(x + k * Math.cos(b), y + k * Math.sin(b)); } return d + 'Z'; };
      const s = [[61, 10, 8, 0], [47, 17, 7.5, 20], [75, 16, 8, 10], [61, 24, 8.5, 30], [80, 30, 7.5, 0], [48, 33, 7.5, 15], [68, 37, 7, 40]], d = s.map(q => star(...q)).join('');
      return line('M52 95L56 73M50 95C62 89 70 83 74 75M50 95C44 89 40 83 38 77', C.leaf[1], 4)
        + solid('M56 81C36 62 40 24 61 9C82 24 79 62 56 81Z', 'deep', { off: [-4, -2] })
        + solid('M69 81C64 61 78 45 97 39C99 59 88 77 69 81Z', 'leaf', { off: [-3, -2], inside: line('M71 78C76 65 84 53 94 43', C.leaf[2], 1.6) })
        + solid('M41 82C12 71 0 37 10 7C34 17 50 49 41 82Z', 'leaf', { off: [-4, -2], inside: line('M40 79C30 57 18 33 12 13', C.leaf[2], 1.6) + line('M32 73C18 57 11 37 11 19M42 69C38 49 28 31 17 18', C.leaf[2], 1.2, ' opacity=".5"') })
        + line('M50 96C54 75 58 54 61 34', C.pale[0], 3.4)
        + line(s.map(([x, y]) => `M61 38L${x} ${y}`).join(''), C.pale[0], 1.4)
        + flat(d, C.white[1], ' transform="translate(1 1)"') + flat(d, C.white[2]) + line(s.map(([x, y]) => `M${x} ${y}h.1`).join(''), C.pale[1], 3.4);
    } };
  }

  // ══ More roots and onions ════════════════════════════════════════════════
  {
    // ── Tones that C does not have ───────────────────────────────────────────
    const WINE = ['#9f3066', '#731f49'];                // the red onion's skin: wine, between crimson and purple
    const DRY = ['#e0b196', '#bd8674'];                 // the dry paper of its neck
    const LAYER = ['#fdf5f2', '#efcadb', '#a53c76'];    // its layers cut through: the white, the blush, the ring between two
    const FROND = ['#3f934a', '#2c7342', '#7fc06d'];    // the carrot's outer fronds: between leaf and deep, to be seen on the dark tile too
    const GOLD = ['#fcc63c', '#e4992b'];                // a golden beet: yellow with a warmer shadow, never orange
    const SUNNY = ['#ffd552', '#ffeeb0'];               // its flesh, and the paler rings in it
    const STALK = ['#ffe07a', '#e9b33a'];               // its stalks and veins, paler than the root, or they would melt into it
    const MAUVE = ['#b8707f', '#8a4a5f'], BROWN = ['#d3a287', '#a8775f'];   // Jerusalem artichokes, a red one and a brown one, rosier than ginger is
    const CRISP = ['#fcf6e4', '#e9dcb8'];               // the flesh of one
    const DISC = ['#b9772c', '#8d551f', '#e2a650'];     // the middle of its flower
    const ROOT = ['#f0d9a4', '#cda76b'], RING = '#c29a58', HOLLOW = '#a37d44';   // the parsnip: a deeper cream than cream, to be seen on a cream tile; its rings, the hollow at its crown
    const PAPER = ['#ece0e7', '#c0a9c1'], VEIN = '#b08fb5';   // the garlic's skin, lilac enough to be seen on the pale tile, and the veins in it
    const CLOVE = ['#fdf9f1', '#d3c3d4', '#f3e9f0'];    // a clove of it; the last one for the loose clove, which still has its skin
    const SHAFT = ['#fbf6e8', '#d6caa2'];               // the leek's white, its shadow deeper than white's: so it is seen on a pale tile
    const GREENING = [['#eef4cf', '#cfcf9f'], ['#d8eba3', '#b5c77d'], ['#b5dc84', '#8fb863']];   // the steps from its white to its green, each in the light and in the shadow
    const LEEK = [['#66ab8a', '#3f856c'], ['#4f9678', '#2f6b57'], ['#3f8268', '#275848'], ['#9fd0ae', '#7cb793']];   // its blue-green leaves, from the front one inwards, and the under side of one

    // ── What several of them need ────────────────────────────────────────────
    /** Numbers side by side, written as short as they can be. */
    const row = a => a.map(v => String(Math.round(v * 10) / 10).replace(/^(-?)0\./, '$1.')).reduce((s, v) => s + (s && v[0] !== '-' ? ' ' : '') + v, '');
    /** An ellipse round x y, a and b its half axes: the brush's oval(), written shorter. */
    const disc = (x, y, a, b = a) => { const h = row([a, b]) + ' 0 1 0 '; return `M${row([x - a, y])}a${h + row([2 * a, 0])} ${h + row([-2 * a, 0])}z`; };
    /**
     * A soft outline through points [x, y]; a third number makes a corner of one. `open`: a line, from the first to the last.
     * It is written in curves that go on the way the last one pointed: two numbers for a point, where others need six.
     */
    function soft(points, open) {
      const r = v => Math.round(v * 10) / 10, corner = points.findIndex(p => p[2]);
      const p = open || corner < 0 ? points : [...points.slice(corner), ...points.slice(0, corner + 1)];
      let d = '', x = 0, y = 0, was = '';
      const to = (c, ...v) => { const n = row(v.map((z, i) => r(z - (i % 2 ? y : x)))); d += c !== was ? c + n : n[0] === '-' ? n : ' ' + n; was = c; [x, y] = v.slice(-2).map(r); };
      // a smooth piece through the points q, from a to b; without them a ring
      const piece = (q, a, b) => {
        const m = q.length, off = (e, c) => [2 * e[0] - c[0], 2 * e[1] - c[1]], by = (c, i) => (i < 0 ? (a ? off(a, c[0]) : c[m - 1]) : i === m ? (b ? off(b, c[i - 1]) : c[0]) : c[i]);
        let c = q;
        for (let k = 0; k < 30; k++) c = q.map((v, i) => [0, 1].map(j => (8 * v[j] - by(c, i - 1)[j] - by(c, i + 1)[j]) / 6));
        const half = (s, t) => [(s[0] + t[0]) / 2, (s[1] + t[1]) / 2].map(r), end = (b || half(c[m - 1], c[0])).slice(0, 2);
        if (!a) { [x, y] = end; d = 'M' + row(end); }
        for (let i = 0, k = c[0].map(r); i < m; i++) { const e = i < m - 1 ? half(k, c[i + 1]) : end; to(...(i ? ['t'] : ['q', ...k]), ...e); k = off(e, k); }
      };
      if (corner < 0 && !open) piece(p);
      else {
        [x, y] = p[0].map(r); d = 'M' + row([x, y]);
        for (let i = 0, j; i < p.length - 1; i = j) { j = i + 1; while (j < p.length - 1 && !p[j][2]) j++; if (j > i + 1) piece(p.slice(i + 1, j), p[i], p[j]); else to('l', p[j][0], p[j][1]); }
      }
      return d + (open ? '' : 'z');
    }
    /** A stroke that swells and tapers, through points [x, y, half its width there]; no width at an end makes a tip of it. */
    function ribbon(p) {
      const n = p.length, edge = k => p.map(([x, y, w], i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], m = k * w / Math.hypot(b[0] - a[0], b[1] - a[1]); return w ? [x - (b[1] - a[1]) * m, y + (b[0] - a[0]) * m] : k > 0 && [x, y, 1]; }).filter(Boolean);
      return soft([...edge(1), ...edge(-1).reverse()]);
    }
    /** A vein or a crease along a bent line [x0, y0, bend x, bend y, x1, y1]: a point at both ends, w half as wide in the middle. */
    const crease = ([x0, y0, cx, cy, x1, y1], w) => { const m = 2 * w / Math.hypot(x1 - x0, y1 - y0), a = (y1 - y0) * m, b = (x0 - x1) * m; return `M${row([x0, y0])}Q${row([cx + a, cy + b, x1, y1])}Q${row([cx - a, cy - b, x0, y0])}z`; };
    /** A body whose light is laid by hand: its outline, how far the light goes round it, its tone, and what lies on it. */
    const body = (d, lit, t, inside = '') => solid(d, [t[1], t[1]], { off: [0, 0], inside: flat(lit, t[0]) + inside });
    /** Points turned by some degrees, scaled, and moved to x y: the thing leans, the light does not. */
    const lay = (p, x, y, turn, k = 1) => { const c = k * Math.cos(turn * Math.PI / 180), s = k * Math.sin(turn * Math.PI / 180); return p.map(([u, v, ...more]) => [x + u * c - v * s, y + u * s + v * c, ...more]); };
    /** Along a bent rib [x0, y0, bend x, bend y, tip x, tip y]: the point t of the way and s to the right of it; with `dir` its direction there. */
    const on = ([x0, y0, cx, cy, x1, y1]) => (t, s = 0, dir) => {
      const u = 1 - t, dx = u * (cx - x0) + t * (x1 - cx), dy = u * (cy - y0) + t * (y1 - cy), m = Math.hypot(dx, dy) || 1;
      return dir ? Math.atan2(dy, dx) : [u * u * x0 + 2 * u * t * cx + t * t * x1 - dy / m * s, u * u * y0 + 2 * u * t * cy + t * t * y1 + dx / m * s];
    };

    // ── The pictures ─────────────────────────────────────────────────────────
    A.rodlok = { face: [72.6, 57, .84], draw: () => {
      // the lower half of another, standing on its root with the cut upwards; the cut leans a little
      const half = 'M4.3 62.4a25.4 17.2 5 0 1 50.6 4.4C55 83 44 94.4 30.4 94.4C16 94.4 3.6 82 4.3 62.4z', rings = (l, c, w) => line(l.map(([a, b, x, y]) => disc(x, y, a, b)).join(''), c, w);
      // the dry neck: three wisps, and four points of skin down over the shoulders; its right side is in the shade
      const right = [[70, 5, 1], [69, 8.2], [68.4, 11, 1], [71.8, 10.8], [75.2, 12.8, 1], [70.6, 13.4], [68.6, 15.2], [68.5, 17.8], [70.4, 21], [75.6, 25], [83.6, 30.8, 1], [76.6, 28.6], [70.6, 27, 1]];
      const neck = [[43.6, 32.2, 1], [51, 25.6], [56.6, 20.8], [59.3, 16.4], [60, 12.6], [59.6, 9.2, 1], [62, 10.2], [63.4, 11.6, 1], [65.2, 7.8], ...right, [70, 31.6], [67, 38, 1], [64, 32], [62.2, 27, 1], [60, 30.6], [55, 35.4, 1], [55.6, 30.6], [55.6, 26.8, 1], [50, 28.6]];
      return line('M53.6 87c-.8 3-3.6 3.8-4.6 7.4M61 88.4c0 2.8-1 4.8-.8 7.6M68.4 88.2c.8 2.6 2.6 4 2.8 7M75 86c1.6 2.2 4.4 3 5.4 5.6', C.tan[0], 1.6)
        + body(soft([[63, 18.6], [73, 22.6], [84.4, 30.4], [93, 42], [96, 55.6], [92.6, 70.6], [82, 83], [63, 88.8], [44, 83], [33.4, 70.6], [30, 55.6], [33, 42], [41.6, 30.4], [53, 22.6]]),
          soft([[60, 12], [73, 20], [82.6, 29.6], [89, 41.6], [90.4, 54.6], [86.6, 67.6], [77, 78.2], [60, 83.6], [40, 80], [26, 60], [40, 20]]), WINE,
          flat(crease([57, 26, 47, 50, 50, 76], .9) + crease([62.4, 26, 65.6, 54, 63, 90], 1.1) + crease([69.6, 25, 93, 56, 66, 90], 1.3), WINE[1], ' opacity=".75"')
          + flat(half, WINE[1], ' transform="translate(2.6 -1.4)"'))
        + flat(soft(neck), DRY[0]) + flat(soft([...right.slice(2), [69.4, 24.8], [66.6, 21.4], [65.2, 17.2], [66, 13.8]]), DRY[1]) + line('M63 13Q62.6 17.4 60.6 21.4', DRY[1], 1)
        + glint('M39.4 41c1.4-3 3.2-5 5.8-6.8', 4.4)
        + line('M23.6 92.6c-.8 2-3 2.4-3.8 4.6M29.6 93.4c0 1.6-.8 2.8-.6 4.6M36 92.8c.8 1.8 2.6 2.4 3 4.4', C.tan[0], 1.6)
        + body(half, 'M0 50H60V66.8C52 72 49 78 44 83C38 89.4 30 91 22 90C14 89 8 86 0 86z', WINE)
        + put(flat(disc(0, 0, 25.4, 17.2), WINE[0]) + flat(disc(0, 0, 23.2, 15.1), LAYER[0]) + rings([[16, 10.2, 0, 0], [8.8, 5.2, -.3, .2]], LAYER[1], 3) + rings([[18, 11.8, 0, 0], [10.8, 6.8, -.2, .1], [4.2, 2.3, -.4, .2]], LAYER[2], 1.9), 29.6, 64.6, 5);
    } };
    A.morot = { face: [49, 58.4, .84], draw: () => {
      // A small plume from p in the direction a, l long, w half as wide, its edge in pointed lobes; `arch`: how far it bends
      const plume = (p, a, l, w, arch) => { const e = [[.34, .92], [.42, .42, 1], [.72, .74], [.76, .32, 1]]; return soft(lay([[0, 0, 1], ...e, [1, 0], ...e.reverse().map(([u, v, c]) => [u, -v, c])].map(([u, v, c]) => [l * u, w * v + arch * u * u * l, c]), ...p, a * 180 / Math.PI)); };
      // A leaf: four pairs of plumes, the lowest the longest, and one at the tip; the row that is turned from the light is darker,
      // and those on the inner side of the bend are slimmer, for they have less room. from: where they begin; r: how long that darker row is
      const leaf = (s, w, t, from, r = 1) => {
        const q = on(s), bend = Math.sign((s[2] - s[0]) * (s[5] - s[3]) - (s[3] - s[1]) * (s[4] - s[2]));
        const plumes = k => [0, 1, 2, 3].map(i => { const u = (i + (k > 0 ? .12 : 0)) / 4, x = from + (.9 - from) * u, l = w * (1 - .6 * u ** 1.2) * (k > 0 ? r : 1); return plume(q(x), q(x, 0, 1) + k * (1.12 - .52 * u), l, l * (k === bend ? .2 : .24) + .3, -k * .14); }).join('');
        return flat(plumes(1), tone(t)[1]) + flat(plumes(-1) + plume(q(.85), q(.97, 0, 1), .16 * Math.hypot(s[4] - s[0], s[5] - s[1]), 2.4, 0), tone(t)[0]) + flat(ribbon([[...q(0), 1.2], [...q(.35), 1], [...q(.65), .7], [...q(.92), .3]]), tone(t)[2]);
      };
      const lie = p => lay(p, 57.3, 42.7, 30, .97), marks = [[[-19.4, 17.6], [-16.4, 20.4], [-13.4, 21.2]], [[-16, 32], [-12, 34.6], [-8, 35]], [[-12, 45], [-9, 46.8], [-6, 47]], [[11, 26.6], [7, 28.2], [3.4, 28.2]], [[5.4, 39.6], [2.6, 40.6], [0, 40.6]]];
      return body(soft(lie([[0, -3], [8, -2.6], [14.4, -.2], [18.8, 5], [19.4, 12], [18, 20], [14.4, 31], [9.4, 42.4], [3.6, 53], [-1.8, 61], [-8, 70, 1], [-7.2, 63], [-8.2, 55.4], [-10.6, 46], [-13.8, 34], [-17, 22.6], [-19, 12], [-18, 4], [-14, -.4], [-8, -2.6]])),
        soft(lie([[1, -5], [8, -3], [13, .4], [15, 6], [14.2, 13], [12, 21], [8.6, 31], [4, 42], [-1, 52.4], [-4.8, 60.6], [-7.9, 69.4, 1], [-26, 60, 1], [-26, -8, 1]])), C.orange, line(marks.map(m => soft(lie(m), 1)).join(''), C.orange[1], 1.6))
        + glint(soft(lie([[-12.4, 3.6], [-14.4, 8.4], [-13.8, 13]]), 1), 5)
        + flat(soft(lie([[-7, 1.4], [-4, -.9], [4, -.9], [7, 1.4], [4, 3.6], [-4, 3.6]])), C.orange[1])
        + leaf([55.4, 42.8, 49.4, 25.2, 29.8, 5.8], 14.5, FROND, .32) + leaf([59.4, 44.6, 75.8, 36.8, 96.8, 37.2], 15, FROND, .34) + leaf([57.6, 44, 62.4, 21.2, 74.4, 2.8], 18, 'leaf', .36, .8);
    } };
    A.palsternacka = { face: [42, 51, .7], draw: () => {
      // Each is drawn upright, its crown at 0 and its tail at 90, and then laid aslant. A ring in its skin, as one sees it from the crown: at the height y, from a to b
      const ring = ([y, a, b, w = .8]) => { const at = x => y + 4.4 * Math.sqrt(Math.max(0, 1 - (x / 20) ** 2)), m = (a + b) / 2; return crease([a, at(a), m, 2 * at(m) - (at(a) + at(b)) / 2, b, at(b)], w); };
      // Stalks cut short, thick and thin, each bent a little outwards: [foot, degrees from upright, length, half its width]; a, b: how far it goes to its left and to its right. Their feet are broad and grow together
      const stalk = ([x, lean, n, w], a = w, b = w) => soft(lay([[-.8 * a, -n, 1], [.8 * b, -n - .4 * w, 1], [.85 * b - lean / 50, -.5 * n], [1.5 * b, 0], [0, 1.4 * w], [-1.5 * a, 0], [-.85 * a - lean / 50, -.5 * n]], x, 1.6, lean));
      const ends = l => l.map(([x, lean, n, w]) => soft(lay([[-.84, .02], [0, -.68], [.84, -.42], [0, .28]].map(([u, v]) => [w * u, w * v - n]), x, 1.6, lean))).join('');
      const one = (rings, back, front, x, y, turn, k) => put(body(soft([[-8, -1.4], [-14.5, 1.4], [-18.6, 8], [-18, 17], [-15, 27], [-11.4, 38], [-8.6, 49], [-6, 60], [-3.3, 70.5], [.3, 80.6], [5.6, 91, 1], [4.9, 80.6], [5.1, 70.5], [6.4, 60], [8.6, 50], [11.4, 40], [14.6, 29], [17.6, 18], [18.6, 9], [14.8, 1.6], [8, -1.4], [0, -2]]),
        soft([[5.5, 90.4, 1], [2.7, 80.6], [1.8, 70.5], [2.5, 60], [4.4, 49.5], [7, 39], [10, 28], [12.8, 17.6], [13.4, 9.4], [11.2, 3.2], [6.6, -.6], [2, -4, 1], [-26, -4, 1], [-26, 60, 1]]), ROOT, flat(rings.map(ring).join(''), RING))
        + flat(disc(0, 1.2, 9.6, 3.2), HOLLOW) + flat([...back, ...front].map(p => stalk(p)).join(''), C.pale[1]) + flat(ends(back), C.pale[0]) + flat(front.map(p => (p[1] + turn < -51 ? stalk(p, .1 * p[3]) : stalk(p, p[3], .1 * p[3]))).join(''), C.pale[0]) + flat(ends(front), C.pale[2]), x, y, turn, k);
      return one([[5.4, -8, 12.6], [12, -13, 7], [18.6, 0, 11.4], [30, -17, -7], [43, -14, -4.6], [57, -9, -2]], [[-4.4, -40, 9, 1.4], [-1, -11, 13, 1.4], [4.6, 32, 9.2, 1.3]], [[-2.6, -25, 6.2, 1.8], [.8, 2, 7.6, 1.7], [3.6, 16, 11.6, 1.6]], 62.4, 16.6, -19, .92)
        + one([[4.6, -19, 9], [10.6, -20, 13, 1], [17.6, -20, -1, .9], [34, -16, -6], [47, -14.6, -5]], [[-4.8, -45, 9.4, 1.5], [-1.4, -16, 14.2, 1.5], [4.8, 33, 11, 1.3]], [[-2.8, -31, 7, 1.9], [.6, -4, 9, 1.8], [3.6, 14, 13.8, 1.7]], 24, 24.6, -34, 1.01);
    } };
    A.gulbeta = { face: [65.6, 67.4, .9], draw: () => {
      // A leaf: its bent rib, and how wide it is. It runs down into its stalk at a fifth of the way, and its edge goes in and out in small waves
      const L = [[60.6, 51, 50, 25, 12, 7], 19], M = [[64.4, 51, 60.4, 26, 66, 2.4], 18.6], R = [[68, 51, 80, 31, 98.6, 18], 18.4], up = t => .2 + .8 * t;
      const blade = ([s, w]) => { const e = k => [.34, .72, .93, 1, .97, .87, .71, .49, .23].map((v, i) => on(s)(up(.08 + .106 * i), k * w / 2 * v * (1 + (i % 2 ? k : -k) * .075))); return soft([[...on(s)(.17), 1], ...e(1), [s[4], s[5], 1], ...e(-1).reverse()]); };
      const veins = ([s, w]) => [[.2, .52], [.24, -.62], [.38, .48], [.42, -.58], [.56, .32], [.6, -.42]].map(([t, v]) => { const [p, m, q] = [[-.02, 0], [.08, .27], [.19, .54]].map(([a, b]) => on(s)(up(t + a), v * w * b)); return crease([...p, 2 * m[0] - (p[0] + q[0]) / 2, 2 * m[1] - (p[1] + q[1]) / 2, ...q], .7); }).join('');
      // stalk and rib in one, from the foot to a fine point; x: as far to the right
      const rib = ([[a, b, c, ...tip]], x = 0) => ribbon([[-.04, 2.6], [.2, 2], [.45, 1.3], [.7, .8], [.93, .4]].map(([t, w]) => [...on([a + x, b, c + x, ...tip])(t), w]));
      const slice = (x, y, k) => put(flat(disc(0, 0, 17.5, 17.5 * k), GOLD[0]) + flat(disc(0, 0, 15.5, 15.5 * k), SUNNY[0]) + flat([12, 9.5, 5.5, 2.5].map(r => disc(0, 0, r, r * k)).join(''), SUNNY[1], ' fill-rule="evenodd"'), x, y);
      return solid(blade(L) + blade(R), 'deep', { off: [-1, -2.7] }) + solid(blade(M), 'leaf', { off: [-2.4, -2] }) + flat([L, M, R].map(veins).join(''), STALK[0])
        + flat(rib(L, .8) + rib(R, .8), STALK[1]) + flat(rib(L) + rib(R), STALK[0]) + flat(rib(M, .8), STALK[1]) + flat(rib(M), STALK[0])
        + body(soft([[64, 48.6], [73.8, 46.8], [85, 52.7], [90.1, 63.5], [87.8, 75], [80, 83.6], [71, 88], [67.7, 91.8], [69.4, 98.4, 1], [63.2, 95.2], [60.4, 90.5], [55.8, 87.7], [46.3, 83], [38.9, 74.3], [37, 63.5], [42.2, 52.7], [53.4, 46.8]]),
          soft([[67.2, 97.4, 1], [64.5, 93.2], [63.6, 89], [66, 84.9], [74.2, 80.6], [81.8, 72.8], [85, 62.6], [82.6, 52.7], [74.8, 44.3], [63.6, 41.5], [32, 41.5, 1], [32, 99.2, 1]]), GOLD, flat(disc(28.8, 68, 18.6), GOLD[1]))
        + line('M56.4 51.8Q64.4 55.8 72.4 51.8', GOLD[1], 1.6) + glint('M49.2 60c.5-2.4 1.6-4.2 3.5-5.5', 4.2, .6)
        + flat(disc(26.5, 71.8, 17.5), GOLD[1]) + slice(25, 69.5, 1) + flat('M4.5 84v4.5a17.5 7.9 0 0 0 35 0v-4.5z', GOLD[1]) + slice(22, 84, .45);
    } };
    A.jordartskocka = { face: [33, 76.6, .85], draw: () => {
      // its flower, a small sunflower: the petals in one outline, from notch to tip to notch
      const N = 13, at = (i, r, c) => { const a = (i * 360 / N + 4) * Math.PI / 180; return [27.5 + r * Math.cos(a), 28 + r * Math.sin(a), c]; }, petals = Array.from({ length: N }, (_, i) => [i + [0, .13, -.1, .07][i % 4], 22.2 - [0, 1.6, .6, 2.2, 1][i % 5]]);
      const cut = soft([[60, 85], [58, 77], [60, 69], [67, 64], [75, 63], [81, 59], [89, 61], [94, 68], [96.5, 77], [94, 87], [86, 94], [75, 96], [65, 93]]), inner = k => ` transform="translate(${row([77 - 77 * k, 78 - 78 * k])}) scale(${k})"`;
      return solid('M34 26Q43 9 61 8Q54 24 34 26z', 'leaf', { off: [-2.4, -2] }) + flat(crease([36, 24.6, 47.6, 16.4, 57.4, 10.2], .75), C.leaf[2])
        + solid(soft(petals.flatMap(([i, l], n) => [at(n - .5, 8.5, 1), at(i - .3, 15.3), at(i, l, 1), at(i + .3, 15.3)])), 'yellow', { off: [-1, -.8] })
        + flat(petals.map(([i, l]) => soft([at(i - .16, 5, 1), at(i, l - 5.4, 1), at(i + .16, 5, 1)])).join(''), C.yellow[1]) + solid(disc(27.5, 28, 5.4), DISC, { off: [-1.3, -1.1] }) + line('M25.7 26.2h.1M28.4 25.5h.1M27.1 28.5h.1M24.4 28.7h.1M29.7 28.2h.1M28 30.7h.1', DISC[2], 1.5)
        // the brown one behind, its blunt snout up to the right with rings round it
        + body(soft([[36, 64], [40, 53], [45, 45], [52, 40], [59, 38], [65, 33], [73, 27.6], [82, 26.4], [89.6, 30.6], [93, 38], [91, 46], [92, 54], [88, 66], [76, 76], [60, 80], [42, 76]]),
          soft([[34, 60], [38, 51], [45, 43], [52, 38.4], [59, 36.4], [65, 31.4], [73, 25.6], [81.6, 25.6], [87, 31], [88.6, 38.4], [86.4, 46], [86, 53], [80, 62], [70, 68], [56, 74], [42, 76]]), BROWN,
          flat(crease([73.6, 27.4, 74, 39.6, 88.6, 44.6], 1) + crease([65, 33, 65.4, 47.4, 84, 55.4], 1.1) + crease([46, 44.4, 48, 53.8, 59, 55], .8) + cut, BROWN[1], ' transform="translate(-.6 -2)"'))
        + body(soft([[10, 93], [4, 86], [2.5, 75], [5, 65], [12, 58], [19, 54.4], [24, 48.6], [31, 44.6], [38.6, 45.4], [44.4, 50.4], [47, 57.6], [55, 61], [63, 67.5], [67, 78], [63, 88], [53, 93.5], [41, 92.5], [31, 95.5], [19, 95.8]]),
          soft([[8, 88], [0, 80], [0, 66], [12, 55], [20, 53], [25, 46], [32, 42], [38, 43.6], [41.4, 49], [41, 55.4], [40.6, 60], [48, 61.6], [54.4, 67.4], [56.4, 76], [53.6, 84], [47, 88.8], [38, 88.4], [28, 91], [17, 91.4]]), MAUVE,
          flat(crease([20.4, 53, 30, 67.4, 47, 56], 1.1) + crease([9.4, 59.6, 18, 74, 7, 91], 1), MAUVE[1]))
        + solid(cut, MAUVE, { off: [-1.8, -1.8] }) + flat(cut, CRISP[0], inner(.86)) + line(cut, CRISP[1], 2.6, inner(.58))
        + glint('M17.4 63.4c1.6-1.4 3.4-2.2 5.6-2.6', 3.8);
    } };
    A.vitlok = { face: [46, 67, .8], draw: () => {
      const clove = (d, l) => flat(soft(d), CLOVE[1]) + flat(soft(l), CLOVE[0]);
      const loose = soft([[91.6, 55, 1], [96, 65], [96, 77], [91, 88], [82, 95], [72, 96], [64.6, 93], [61.6, 87], [64.4, 81.4], [72, 77], [80, 70.4], [86.4, 62]]);
      return line('M39 91c-.8 2.6-3.6 3-4.4 6M44.6 92c0 2.6-1.2 3.6-1 6M50 92c.4 2.4 2 3.6 2 6M55.4 91c1.4 2 4 2.6 5 5', C.tan[0], 1.6)
        + body(soft([[43.6, 8, 1], [44.2, 14], [42.6, 21], [36.6, 28], [26, 36], [14.4, 47.4], [7.6, 60.6], [8, 74], [15.4, 84.6], [27.6, 90.6], [47, 93], [66.4, 90.6], [78.6, 84.6], [86, 74], [86.4, 60.6], [79.6, 47.4], [68, 36], [57.6, 28], [52, 21], [51.6, 14], [55.6, 6.4, 1], [51.6, 7.4], [49.6, 3.4, 1], [47, 6.4]]),
          soft([[51, 0, 1], [49, 8], [48.4, 15], [48.8, 22], [53, 29], [63, 37], [74.4, 48.4], [81, 61], [80, 72.4], [72.4, 81.4], [60, 87], [0, 90, 1], [0, 0, 1]]), PAPER,
          flat(crease([42.6, 25.4, 11, 47, 12.8, 73], .7) + crease([40.4, 30.4, 22.4, 44, 17.2, 59], .55) + crease([54.4, 27.6, 75, 41, 83.2, 60], .6), VEIN, ' opacity=".7"')
          // three cloves, each from a point under the neck, with the skin between them; one shade under them all
          + clove([[37.4, 37, 1], [41.6, 48], [40, 70], [44, 96], [34, 95], [23.4, 86], [17, 73], [18.4, 59], [26.6, 47]], [[37.4, 37, 1], [36, 45.4], [30.8, 54.4], [26.8, 66], [29, 79], [37, 92], [30, 93], [20.6, 84], [16.6, 72], [18, 59], [26.3, 46.7]])
          + clove([[56.6, 37, 1], [67.4, 47], [75.6, 59], [77, 73], [70.6, 86], [60, 95], [50, 96], [54, 70], [52.4, 48]], [[56.6, 37, 1], [64, 47], [71.6, 59], [72.6, 71.6], [66.6, 82.6], [57, 90], [50, 96], [54, 70], [52.4, 48]])
          + clove([[47, 31, 1], [53.6, 42.4], [61.4, 54], [64, 67], [60.4, 81], [52, 94], [42, 94], [33.6, 81], [30, 67], [32.6, 54], [40.4, 42.4]], [[47, 31, 1], [50, 42], [57, 54], [59.4, 66], [56.4, 78], [48.4, 88.4], [40.4, 91], [33.6, 81], [30, 67], [32.6, 54], [40.4, 42.4]])
          + flat(soft([[2, 73.4, 1], [8, 78.6], [16, 83.4], [27, 87.2], [40, 88.4], [52, 86.6], [61, 82.6], [70, 79], [92, 74, 1], [92, 98, 1], [2, 98, 1]]), CLOVE[1]) + flat(loose, PAPER[1], ' transform="translate(-2.4 -1.6)"'))
        + body(loose, soft([[92, 50, 1], [92.4, 62], [91.4, 74], [86.6, 84], [78, 90.4], [69, 91.4], [56, 90, 1], [56, 60, 1]]), [CLOVE[2], PAPER[1]], flat(soft([[91, 55, 1], [88.6, 68], [82, 78], [72, 85.6], [61, 88, 1], [72, 90], [82, 84], [89.4, 73]]), '#dccbdc'))
        + glint('M69.4 82.4c5-2.6 9-6 12.4-10.4', 3, .8);
    } };
    A.purjolok = { face: [23, 75, .58], draw: () => {
      // It is drawn upright, its root at 0, and then laid aslant. A leaf is a strap along a bent rib, folded down its middle: one half is lit
      const end = (x, y) => [x, y, 1], tip = s => end(s[4], s[5]), edge = (s, w) => [[.12, 1], [.37, .95], [.6, .82], [.79, .57], [.92, .28]].map(([t, v]) => on(s)(t, v * w));
      const strap = (s, w, [own, shade]) => flat(soft([end(-w, s[1] + 5), ...edge(s, -w), tip(s), ...edge(s, w).reverse(), end(w, s[1] + 5)]), shade) + flat(soft([end(-w - .3, s[1] + 5), ...edge(s, -w - .3), tip(s), ...edge(s, 0).reverse(), end(0, s[1] + 5)]), own);
      // the leaf that is folded over: its crease, what goes before it, and the under side hanging from it
      const a = end(17, -83), b = end(33.6, -79.6), mid = end(25.3, -81.3), up = [end(-8, -44), [-6.6, -58], [-2, -69], [6, -77.4], a], fall = [end(45, -44), [35.6, -58], [26.4, -70.6]];
      // the shaft goes from white to green in soft steps, all with the same arched top; 0: in the light, 1: in the shade
      const top = 'c5.8-11.3 14.6-12.2 20.4-1.6', green = k => [0, 1].map(i => flat(`M-10.2 ${row([-19.6 - 8.6 * i])}${top}l9 14V-80H-60V9z`, GREENING[i][k])).join('');
      return put(strap([0, -72, 0, -94, 4, -117], 6, LEEK[1]) + strap([0, -65, 1, -86, 20.6, -106], 7.6, LEEK[2]) + strap([0, -58, 0, -84, -16, -109], 8.2, LEEK[0])
        + flat(soft([...up, b, [26.4, -73.6], [18.9, -67.3], [13.4, -61.4], [10.6, -54], end(9.8, -44)]), LEEK[1][1]) + flat(soft([...up, mid, [15, -75], [6.4, -66.6], [2, -55], end(0, -44)]), LEEK[1][0])
        + flat(soft([a, b, [40.4, -71.5], [45.2, -62.6], [46.6, -54], ...fall]), LEEK[3][1]) + flat(soft([a, mid, [32, -73], [37.6, -64.6], [41.8, -55.4], ...fall]), LEEK[3][0])
        + strap([0, -46, 0, -75, -34, -97], 9.7, LEEK[0]) + flat(`M10.2-30H-10.2V-46.8${top}z`, GREENING[2][1]) + flat('M-10.2-30V-46.8C-7.3-52.5-3.7-55.5 0-55.8C.5-52.2 1.9-43.5 3-36V-30z', GREENING[2][0])
        + line('M-6.4 0c-1.4 3.6-4.4 4-5.6 8M-4.6 1c-.6 4-2.8 5.4-2.6 10M-2.8 1.6c-.6 4 1 6 0 9.4M-.6 1.6c.6 4-.6 7 .4 11M1.6 1.4c0 4 1.6 6 1 10M4 1c.8 4 .2 6 2.2 9.6M6.2 0c1 3.6 3.6 4.6 4.6 8', C.tan[0], 1.4) + flat('M-7.4-1h14.8q.4 3.4-7.4 3.4t-7.4-3.4z', C.tan[2])
        + solid(soft([[10.2, -38.4], [10.2, -30], [10.4, -20], [11.1, -8], [10.5, -1.8], [5.6, 1], [-5.6, 1], [-10.5, -1.8], [-11.1, -8], [-10.4, -20], [-10.2, -30], [-10.2, -36.8]], 1) + top + 'z', [SHAFT[1], SHAFT[1]], { off: [0, 0], inside: green(1)
          + solid(soft([end(4.2, 8), [4.4, -16], [3, -36], [.4, -52], end(-.6, -62), end(-14, -62), end(-14, 8)]), [SHAFT[0], SHAFT[0]], { off: [0, 0], inside: green(0) }) }), 15.4, 85.6, 45, .9);
    } };
  }

  // ══ Cabbages and heads ═══════════════════════════════════════════════════
  {
    // ── Tones that are not in the palette ────────────────────────────────────
    const HEART = ['#dcebae', '#b4d07c', '#f8fce4']; // the hard ball of a white cabbage: paler than `pale`, greener than `cream`
    const CURD = ['#f8eed6', '#dccfae', '#ffffff']; // the shaded side of a cauliflower's curd, between `white` and `cream`
    const ROMAN = ['#c0e06a', '#8fbd4c', '#e8f6b2']; // romanesco: brighter than `lime`
    const OUTER = ['#78bd55', '#56a845', '#93cf6a']; // the outermost leaf of a Brussels sprout, between `leaf` and its light
    const BLACK = ['#356b57', '#1d4338', '#5f9a84']; // the front leaf of the black kale, lighter than `ink` so that a face is seen on it
    const WINE = ['#a32a4a', '#741a38', '#d66a84']; // radicchio: wine, between `crimson` and `beet`

    // ── Paths written short ──────────────────────────────────────────────────
    const num = v => String(v).replace(/^(-?)0\./, '$1.');
    /** A path in steps of `even`: its start, then the points of its curves (k: l, q or c), each counted from the last. */
    function steps(k, pts, end = 'z', even = .5) {
      const q = pts.map(p => p.map(v => Math.round(v / even) * even)), per = { l: 1, q: 2, c: 3 }[k];
      let [x, y] = q[0], d = `M${num(x)} ${num(y)}${k}`, first = true;
      for (let i = 1; i < q.length; i += per) {
        for (let j = i; j < i + per; j++) for (const v of [q[j][0] - x, q[j][1] - y]) {
          const s = num(v); d += (first || s[0] === '-' ? '' : ' ') + s; first = false;
        }
        [x, y] = q[i + per - 1];
      }
      return d + end;
    }
    /** A circle, shorter than oval() writes it. */
    const ring = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0 ${r} ${r} 0 1 0-${2 * r} 0z`;
    /** The same path somewhere else: all but its M's are counted from the last point. */
    const shifted = (d, dx, dy) => d.replace(/M(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `M${num(+x + dx)} ${num(+y + dy)}`);
    /** The light and the shadow of solid() in two flat layers, not cut at the edge: for what there are many of. */
    const plain = (d, t, dx = -2.5, dy = -2) => flat(d, tone(t)[1]) + flat(shifted(d, dx, dy), tone(t)[0]);
    /** The whole picture leaning by some degrees and k times as large, its point (50, 52) laid at (x, y). */
    const leaning = (s, turn, k = 1, x = 50, y = 52) => { const a = turn * Math.PI / 180; return put(s, x - k * (50 * Math.cos(a) - 52 * Math.sin(a)), y - k * (50 * Math.sin(a) + 52 * Math.cos(a)), turn, k); };

    // ── Leaves ───────────────────────────────────────────────────────────────
    // A leaf bends along a middle line m: its foot, a point it is drawn towards, its tip.
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const on = ([a, c, b], t) => mix(mix(a, c, t), mix(c, b, t), t);
    const heading = ([a, c, b], t) => { const [x, y] = mix([c[0] - a[0], c[1] - a[1]], [b[0] - c[0], b[1] - c[1]], t), l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    /** The point beside the middle line: s to the right of it, seen from the foot. */
    const beside = (m, t, s) => { const [x, y] = on(m, t), [dx, dy] = heading(m, t); return [x - dy * s, y + dx * s]; };
    /** The middle line from the share t of its way and on: where the blade begins on a stalk. */
    const onward = (m, t) => [on(m, t), mix(m[1], m[2], t), m[2]];
    /**
     * The edge of a leaf as points close together, up the left side, over the tip and down the right: w from the middle
     * line, widest at o.wide, the fuller the smaller o.fill, with lobes of the share o.lobes.
     */
    function edge(m, w, o = {}) {
      const N = 60, v = [], h = [], k = Math.log(.5) / Math.log(o.wide || .55);
      for (let i = 0; i <= N; i++) {
        const t = (1 - Math.cos(Math.PI * i / N)) / 2, r = w * Math.max(0, Math.sin(Math.PI * t ** k)) ** (o.fill || .6) * (1 + (o.lobes || 0) * Math.sin(t * 22));
        v.push(beside(m, t, -r)); h.push(beside(m, t, r));
      }
      return v.concat(h.reverse().slice(1));
    }
    /** An edge through a few points, closed and smooth. */
    function through(pts) {
      const n = pts.length, out = [];
      for (let i = 0; i < n; i++) {
        const [a, b, c, d] = [0, 1, 2, 3].map(k => pts[(i + k - 1 + n) % n]);
        for (let j = 0; j < 14; j++) { const t = j / 14; out.push([0, 1].map(k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3))); }
      }
      return out.concat([pts[0]]);
    }
    /** Shares an edge in n stretches, none quite as long as the next; gives the point `d` outside it at the share i of them. */
    function shared(e, n, phase) {
      const L = [0], J = [0, .16, -.14, .08, -.18, .12, -.06, .2, -.1]; let area = 0;
      for (let i = 1; i < e.length; i++) { L.push(L[i - 1] + Math.hypot(e[i][0] - e[i - 1][0], e[i][1] - e[i - 1][1])); area += e[i - 1][0] * e[i][1] - e[i][0] * e[i - 1][1]; }
      const whole = L[L.length - 1], out = area > 0 ? 1 : -1, s = i => (i <= 0 ? 0 : i >= n ? whole : whole * (i + J[(i + phase) % 9]) / n);
      return (i, d) => {
        const f = Math.floor(i), z = s(f) + (s(f + 1) - s(f)) * (i - f); let j = 1; while (j < L.length - 1 && L[j] < z) j++;
        const k = L[j] - L[j - 1] || 1, p = mix(e[j - 1], e[j], (z - L[j - 1]) / k);
        return [p[0] + out * d * (e[j][1] - e[j - 1][1]) / k, p[1] - out * d * (e[j][0] - e[j - 1][0]) / k];
      };
    }
    /** Waves along an edge: n of them, `depth` from the notch to the crown. */
    function waves(e, n, depth, phase = 0) {
      const D = [1, .82, 1.14, .9, 1.08, .78, 1.1, .94], q = shared(e, n, phase), p = [q(0, -depth / 2)];
      for (let i = 0; i < n; i++) p.push(q(i + .5, depth * D[(i + phase) % 8] * 1.5), q(i + 1, -depth / 2));
      return steps('q', p, 'z', 1);
    }
    /** A rib along the middle line, w0 wide at the foot and w1 at its end; `bulge` is how far its foot bulges. */
    function midrib([a, c, b], w0, w1 = 1, upto = .94, bulge = 0) {
      const m = [a, mix(a, c, upto), on([a, c, b], upto)], h = (w0 + w1) / 4, [dx, dy] = heading(m, .5), middle = s => [m[1][0] - dy * s, m[1][1] + dx * s];
      return steps('q', [beside(m, 0, -w0 / 2), middle(-h), beside(m, 1, -w1 / 2), beside(m, 1.02, 0), beside(m, 1, w1 / 2), middle(h), beside(m, 0, w0 / 2)].concat(bulge ? [beside(m, 0, 0).map((v, i) => v - 2 * bulge * heading(m, 0)[i]), beside(m, 0, -w0 / 2)] : []));
    }
    // A side vein leaves the middle line at t (below nought: to the left), goes `forth` along it and w out, less towards the tip.
    const vein = (m, k, w, forth) => { const t = Math.abs(k), v = Math.sign(k) * w * (1 - .4 * t); return [on(m, t), beside(m, t + forth * .35, v * .6), beside(m, t + forth, v)]; };
    /** Side veins, for line(). */
    const veins = (m, ts, w, forth = .2) => ts.map(k => steps('q', vein(m, k, w, forth), '', 1)).join('');

    // ── The pictures ─────────────────────────────────────────────────────────
    A.blomkal = { face: [49.5, 47.5, .85], draw: () => {
      // the domes of the curd are painted from the lower right to the upper left, so that each keeps its own shadow
      const domes = (t, l) => plain(l.map(([x, y]) => ring(x, y, 11)).join(''), t, -2.5, -2.5), o = { wide: .62 };
      const behind = [[[46, 90], [8, 62], [18, 14]], [[54, 90], [94, 60], [83, 18]]], forth = [[[51, 97], [16, 93], [9, 48]], [[49, 97], [86, 93], [92, 51]]], m = [[50, 97], [47, 84], [51, 64]];
      return leaning(behind.map((l, i) => plain(waves(edge(l, 13, o), 8, 2.4, i + 2), 'deep')).join('') + flat(midrib(behind[0], 5) + midrib(behind[1], 5), C.leaf[2]) + flat('M26 56h50L58 98H42z', C.deep[1])
        + domes(CURD, [[78, 58], [68, 66], [81, 44], [31, 65]]) + domes('white', [[67, 43], [74, 30], [20, 55]]) + domes('white', [[54, 32], [63, 20], [36, 46]]) + domes('white', [[49, 17], [22, 40], [33, 28]]) + solid(ring(50, 48, 17), 'white', { off: [-3, -3] })
        + forth.map((l, i) => plain(waves(edge(l, 14, o), 10, 2.4, i * 4), 'leaf')).join('') + line(forth.map(l => veins(l, [-.4, .44, -.62, .66], 9)).join(''), C.leaf[2], 1.6) + flat(midrib(forth[0], 7) + midrib(forth[1], 7), C.lime[2])
        + plain(waves(edge(m, 14, { fill: .55 }), 9, 2.2, 3), 'pale') + flat(midrib(m, 14, 1.2, .94, 1.5), C.lime[2]), 0, .92, 50.8, 51.5);
    } };
    A.vitkal = { face: [54, 48, 1.05], draw: () => {
      const v = [[49, 92], [14, 84], [8, 42]], h = [[51, 92], [84, 90], [93, 53]], m = [[46, 92], [26, 56], [42, 12]], o = { wide: .62 };
      return leaning(solid(waves(edge(v, 17, o), 12, 2), 'sage', { off: [-3, -3] }) + solid(waves(edge(h, 15, o), 11, 2, 4), 'sage', { off: [-3, -3] })
        + line(veins(v, [-.4, -.56, -.72], 12, .15) + veins(h, [.42, .58, .74], 11, .15), C.sage[2], 1.6) + flat(midrib(v, 7) + midrib(h, 7), HEART[0]) + flat('M40 84V88C40 99 61 99 61 88V84z', HEART[2])
        + solid('M51 9C74 8 91 24 91 47C91 70 74 87 51 87C28 87 11 70 11 47C11 25 28 10 51 9Z', HEART, { off: [-5, -4], inside:
          flat('M60 0C80 26 84 60 66 95L100 95V0Z', HEART[1], ' opacity=".5"') + line('M72 88C82 74 86 58 82 38M81.5 68C85 62 87 55 88 47', HEART[2], 2.2) + flat(midrib(m, 9, 1.4, 1), HEART[2]) + line(veins(m, [-.12, .16, -.34, .4, -.56, .62], 27, .3), HEART[2], 2.4) })
        + glint('M20 40c1-8 5-14 11-18', 5, .7), 0, .94, 50.8, 51.5);
    } };
    A.rodkal = { face: [30.5, 35.5, .95], draw: () =>
      solid('M40 5C61 3 78 19 77 41C76 63 61 77 40 77C20 77 4 62 4 41C4 21 19 7 40 5Z', 'plum', { off: [-5, -4], inside: line('M66 74C44 70 24 59 14 43M66 74C48 56 34 36 36 10M66 74C66 50 64 28 54 10M43 65C34 66 25 65 17 60M39 44C32 40 26 34 23 26M46 32C48 26 49 20 48 14', C.plum[2], 2, ' opacity=".85"') })
      + glint('M12 34c2-9 7-14 13-18', 5, .4)
      + ball(66, 66, 30, 'plum', { off: [-2, -2] }) + flat(ring(65, 65, 27), C.white[0])
      + line('M53 87C41 80 38 63 47 51C56 41 75 40 84 50C92 60 90 79 78 87', C.purple[0], 4) + line('M55 80C48 74 45 64 50 60C54 57 50 52 57 49C62 47 64 51 68 48C75 45 82 53 80 60C78 65 83 68 80 74C79 78 77 80 75 81', C.purple[0], 3.6)
      + line('M59 74C54 70 54 64 58 62C62 60 59 56 64 56C69 55 70 59 72 61C75 64 74 70 71 73', C.purple[0], 3.2) + flat('M59 91C62 86 63 78 63 68Q65 64 67 68C67 78 69 86 72 91Z', C.white[0]) };
    A.svartkal = { face: [49, 41, .7], draw: () => {
      const l = [[[[41, 97], [36, 62], [8, 38]], 8], [[[59, 97], [64, 62], [93, 35]], 8], [[[45, 97], [42, 56], [26, 12]], 9], [[[55, 97], [59, 56], [74, 10]], 9], [[[50, 97], [48, 60], [50, 5]], 12]];
      return l.map(([m, w], j) => {
        // blisters on both sides of the rib, by turns near it and near the edge
        const f = onward(m, .2), blisters = [.2, .31, .42, .53, .64, .75].flatMap((t, i) => [-1, 1].map(s => { const [x, y] = beside(f, t, s * w * ((i + (s > 0)) % 2 ? .36 : .62)), [dx, dy] = heading(f, t); return steps('l', [[x, y], [x + dx * 2, y + dy * 2]], ''); })).join('');
        return plain(waves(edge(f, w, { wide: .6, fill: .5 }), 14, 1.8, j), j < 4 ? 'ink' : BLACK) + line(blisters, (j < 4 ? C.ink : BLACK)[2], 3) + flat(midrib(m, 4.8), C.lime[0]);
      }).join('') + line('M43.5 96L41 84M47.5 96L46 82M52.5 96L53 82M56.5 96L58 84', C.lime[1], 1.2);
    } };
    A.brysselkal = { face: [33, 62, 1], draw: () => {
      const whole = (x, y, k, v, more = '') => put(flat(oval(0, 28, 8, 4), C.straw[2]) + solid('M0-28C17-28 29-16 29 1C29 18 16 28 0 28C-16 28-29 18-29 1C-29-16-17-28 0-28Z', 'leaf', { off: [-3, -2.5], inside:
        flat('M-14-30C10-24 20-2 8 30H-40V-30Z', OUTER[2]) + flat('M-12-34C4-24 12 0 2 30H-40V-34Z', OUTER[0]) + line(`M0 30C-6 12-12-4-14-20M-3 20C-12 16-20 8-23-2M-8 4C-4-2-2-8-2-14${more}`, C.lime[0], 2.2) }), x, y, v, k);
      return whole(64, 31, .84, 26, 'M12 24C20 16 24 4 22-8') + whole(34, 62, 1, -8)
        + ball(74, 70, 23, 'leaf', { off: [-2, -2] }) + flat(ring(73, 69, 20), C.lime[2]) + line('M65 86C55 80 54 64 63 57C73 50 88 55 90 67C91 76 87 83 81 87M68 83C61 77 61 67 68 63C76 59 84 64 84 71C84 76 82 80 79 82', C.pale[0], 3) + line('M73 90V72M73 78L68 72M73 80L78 73', C.white[2], 4);
    } };
    A.spetskal = { face: [54, 66, 1], draw: () => {
      const v = [[50, 95], [16, 92], [7, 38]], m = [[48, 98], [32, 62], [59, 9]];
      return leaning(solid(waves(edge(v, 15, { wide: .62 }), 12, 2.2), 'leaf', { off: [-3, -3] }) + line(veins(v, [-.4, .48, -.58, .66], 10), C.leaf[2], 1.6) + flat(midrib(v, 7), C.lime[2]) + flat('M42 91C44 102 66 103 78 90z', C.lime[2])
        + solid('M61 4C68 12 91 40 91 65C91 85 77 95 57 95C38 95 25 84 25 66C25 42 49 14 61 4Z', 'pale', { off: [-4, -3], inside:
          flat('M61 0C81 32 80 68 60 98H100V0Z', C.pale[1], ' opacity=".55"') + line('M68 93C80 78 84 58 76 36M78.5 73C83 69 86 64 87 57M80.5 58C83 54 84 51 84 46', C.lime[0], 2) + flat(midrib(m, 9, 1, 1), C.lime[2]) + line(veins(m, [-.16, .16, -.36, .36, .56], 26, .28), C.lime[2], 2.3) })
        + glint('M34 56c2-9 6-15 10-21', 5), 0, .98, 53, 50.5);
    } };
    A.kalrabbi = { face: [50.5, 71, 1], draw: () => {
      // two leaves behind the globe, three that clasp it with a broad foot
      const l = [[[40, 48], [36, 24], [25, 7]], [[62, 48], [69, 27], [81, 12]], [[28, 55], [8, 49], [12, 23]], [[73, 58], [90, 57], [89, 31]], [[50, 49], [54, 26], [51, 3]]];
      return leaning(l.map((m, i) => plain(waves(edge(onward(m, .45), i < 4 ? 8.5 : 9.5, { fill: .55 }), 10, 2, i), i < 2 ? 'deep' : 'leaf', -2, -1.6)).join('') + line(l.map(m => veins(onward(m, .45), [-.3, .34, -.56, .6], 7, .18)).join(''), C.leaf[2], 1.4)
        + flat(l.slice(0, 2).map(m => midrib(m, 5.5)).join(''), C.pale[0]) + line('M50 92v5', C.pale[1], 5) + solid('M50 40C70 40 80 52 80 68C80 84 68 94 50 94C32 94 20 84 20 68C20 52 30 40 50 40Z', 'pale')
        + flat(l.slice(2).map(m => midrib(m, 7, 1, .94, 2)).join(''), C.pale[2]) + glint('M26 78c0-6 1-9 4-13', 5), 0, .96, 50.8, 52);
    } };
    A.pakchoi = { face: [48, 80, .8], draw: () => {
      const b = [[[42, 50], [38, 30], [35, 5]], [[58, 50], [62, 30], [67, 5]], [[32, 54], [24, 40], [11, 15]], [[68, 54], [77, 40], [90, 17]], [[50, 56], [49, 36], [51, 12]]], middle = 'M50 98C37 98 32 91 33 81C34 69 45 63 46 48L50 24L54 48C56 63 67 69 67 81C68 91 63 98 50 98Z';
      return leaning(b.map((l, i) => plain(waves(edge(l, i < 2 ? 12 : 14, { fill: .55 }), 9, 1.2, i), 'deep')).join('') + line([[[33, 48], [21, 30], [15, 18]], [[69, 48], [80, 30], [86, 20]], [[50, 50], [50, 34], [51, 15]]].map(l => steps('q', l, '') + veins(l, [-.3, .36, -.56, .6], 8.5)).join(''), C.deep[2], 1.6)
        + solid('M47 96C30 98 20 90 20 77C20 66 31 60 28 46L20 26L35 44C40 56 50 66 50 80Z', 'white', { off: [-3, -2] }) + solid('M53 96C70 98 80 90 80 77C80 66 69 60 72 46L81 28L65 44C60 56 50 66 50 80Z', 'white', { off: [-3, -2] })
        + line('M48 50C44 64 34 70 33 81C32.5 89 37 93 43 95', C.white[1], 3.4) + solid(middle, 'white', { off: [-4, -2] }) + line('M44 72C46 67 48 64 48 58M56 72C54 67 52 64 52 58', C.white[1], 1.6), 5, .97, 50, 51.5);
    } };
    A.romanesco = { face: [50, 55, .9], draw: () => {
      // a bud is a cone in steps, leaning a little out from the middle of the head: its side in shadow, the one that the light falls on, a glint on two steps
      const laid = (pts, end) => ([x, y, w, h]) => { const v = Math.atan2(x - 50, 118 - y) * .6, s = Math.sin(v), c = Math.cos(v); return steps('q', pts.map(([a, b]) => [x + a * w * c - b * h * s, y + a * w * s + b * h * c]), end); };
      const peak = [0, -1.15], shaded = laid([peak, [.42, -.84], [.46, -.54], [.88, -.5], [.78, -.24], [1.2, -.18], [1, .1], [.4, .6], [-.5, .3]]);
      const light = laid([[-1, .1], [-1.2, -.18], [-.78, -.24], [-.88, -.5], [-.46, -.54], [-.42, -.84], peak, [.02, -.8], [.12, -.52], [-.06, -.48], [.3, -.2], [0, -.12], [.4, .32], [-.5, .42], [-1, .1]]);
      const blank = k => laid([[-.5, -.3], [-.4, -.42], [-.2, -.4]], '')(k) + laid([[-.7, .06], [-.6, -.08], [-.36, -.06]], '')(k);
      const row = [[[50, 23.5, 10, 16]], [[38, 36.5, 12, 17], [61, 38.5, 12, 17]], [[26, 51, 12.5, 17], [49.5, 54, 13.5, 19], [73, 54, 12.5, 17]], [[38, 70.5, 13.5, 18], [61.5, 72.5, 13.5, 18], [83, 69.5, 12, 16], [17, 67.5, 12, 16]], [[50, 88, 14, 19]]];
      const m = [[[52, 93], [20, 95], [7, 64]], [[48, 93], [82, 94], [94, 68]]];
      return flat('M49 20L57 29 71 45 84 70 66 92H34L15 70 18 56 24 48z', C.leaf[1]) + row.map(r => flat(r.map(shaded).join(''), ROMAN[1]) + flat(r.map(light).join(''), ROMAN[0])).join('') + line(row.flat().filter(k => k[0] > 20).map(blank).join(''), ROMAN[2], 1.7)
        + m.map((l, i) => plain(waves(edge(l, 10.5, { wide: .6 }), 10, 2.4, i), 'leaf')).join('') + line(veins(m[0], [-.42, .5, -.64, .7], 8) + veins(m[1], [-.5, .42, -.7, .64], 8), C.leaf[2], 1.6) + flat(midrib(m[0], 6, 1, .94, 1) + midrib(m[1], 6, 1, .94, 1), C.lime[2]);
    } };
    A.rosesallad = { face: [51, 52, .85], draw: () => {
      const m = [[52, 97], [26, 66], [32, 16]], h = [[56, 97], [92, 72], [76, 20]], outer = [[42, 91], [90, 100], [95, 61]];
      return leaning(solid(waves(edge(outer, 13, { wide: .66 }), 11, 2.4), 'beet', { off: [-3, -3] })
        + solid(waves(through([[50, 7], [72, 12], [87, 28], [91, 50], [82, 74], [64, 90], [44, 92], [20, 82], [7, 60], [9, 34], [26, 14]]), 18, 1.6), WINE, { off: [-4, -4], inside:
          flat('M40 0C70 14 82 52 60 100H100V0Z', WINE[1]) + line(veins(h, [.2, -.3, .42, -.5, .62], 15), C.white[0], 2.2) + flat(midrib(h, 10, 1.4), C.white[0])
          + flat(waves(through([[38, -4], [58, 10], [70, 34], [71, 60], [62, 84], [50, 100], [10, 104], [-10, 70], [-6, 26], [12, 4]]), 17, 3), WINE[0]) + line(veins(m, [.18, -.31, .37, -.51, .57, -.71], 28, .24), C.white[0], 2.8) + flat(midrib(m, 15, 1.6, 1), C.white[0]) })
        + flat(midrib(outer, 10, 1.4, .94, 2), C.white[0]) + glint('M14 46c1-8 4-13 9-18', 5, .35), 0, .95, 48.5, 51);
    } };
  }

  // ══ More cabbages and heads ══════════════════════════════════════════════
  {
    // ── Tones that are not in the palette ────────────────────────────────────
    const OUTER = ['#78bd55', '#469643', '#93cf6a']; // between `leaf` and `pale`: leaves that are neither inside nor outside
    const TENDER = ['#8dc85f', '#5f9f49', '#bfe08e']; // the side leaves of a lettuce, one step lighter than that
    const FRESH = ['#66b34e', '#469643', '#93cf6a']; // the back leaves of a lettuce, one step darker
    const LAYER = ['#b5da72', '#a8d36a', '#c9e27c']; // between `pale` and `lime`: what is seen between the leaves of a cut iceberg lettuce, and the side leaves of a Chinese cabbage
    const PALE = ['#dff0a6', '#b2d268', '#f6fad6']; // the innermost leaf of a Chinese cabbage: paler than `lime`
    const WHITE = ['#fbf8ea', '#d3dab0', '#ffffff']; // the ribs of a Chinese cabbage: `white` with a greener shadow
    const CORE = ['#f8f6dc', '#dcdcae', '#ffffff']; // the core and the ribs of a cut iceberg lettuce: a cream with some green in it
    const FLORET = ['#378a4f', '#1f5f3c', '#5aa86a']; // the florets of broccoli that are nearer to us, one step lighter than `deep`
    const KALE = ['#3f9450', '#256b42', '#93cf6a']; // inside the frill of a kale, one step lighter than that, and the same further back
    const COS = ['#4ba052', '#2f7d4a', '#93cf6a']; // the side leaves of a romaine, one step lighter still, just under `leaf`

    // ── Paths written short ──────────────────────────────────────────────────
    const num = v => String(v).replace(/^(-?)0\./, '$1.');
    const row = a => a.reduce((s, v) => { const t = num(v); return s + (s && t[0] !== '-' ? ' ' : '') + t; }, '');
    /** A smooth outline drawn towards the points p: they pull it, it does not reach them, and the same point twice is a corner. */
    function soft(p) {
      const r = v => Math.round(v * 2) / 2, n = p.length, middle = (a, b) => [r((a[0] + b[0]) / 2), r((a[1] + b[1]) / 2)];
      const start = middle(p[0], p[1]); let q = start, c = p[1].map(r), d = `M${row(q)}q${row([c[0] - q[0], c[1] - q[1]])}`;
      for (let i = 1; i <= n; i++) {
        const e = i < n ? middle(c, p[(i + 1) % n]) : start, s = row([e[0] - q[0], e[1] - q[1]]);
        d += i === 2 ? 't' + s : (s[0] === '-' ? '' : ' ') + s;
        c = [2 * e[0] - c[0], 2 * e[1] - c[1]]; q = e;
      }
      return d + 'z';
    }
    /** Several of them in one. */
    const outline = (...p) => p.map(soft).join('');

    // ── Ways and edges ───────────────────────────────────────────────────────
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    /** Points close together along a smooth way through a few; round: all the way round. */
    function along(p, round) {
      const n = p.length, out = [], P = i => (round ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
      for (let i = 0; i < (round ? n : n - 1); i++) {
        const [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
        for (let j = 0; j < 12; j++) { const t = j / 12; out.push([0, 1].map(k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3))); }
      }
      return out.concat([P(round ? 0 : n - 1)]);
    }
    /** The point at the share t of a way through points close together, d outside it (the way goes clockwise). */
    function onward(e) {
      const L = [0]; for (let i = 1; i < e.length; i++) L.push(L[i - 1] + dist(e[i], e[i - 1]));
      return (t, d = 0) => { const z = Math.max(0, Math.min(1, t)) * L[L.length - 1]; let j = 1; while (j < L.length - 1 && L[j] < z) j++; const a = e[j - 1], b = e[j], k = L[j] - L[j - 1] || 1, [x, y] = mix(a, b, (z - L[j - 1]) / k); return [x + d * (b[1] - a[1]) / k, y - d * (b[0] - a[0]) / k]; };
    }
    const SIZES = [1, .62, 1.2, .8, 1.05, .55, 1.25, .75, .95, .6, 1.15];
    /** n waves of uneven length, none like the next: [where it begins, where it ends, its size]; the smaller `spread`, the more even. */
    function waves(n, phase, spread = 1) { const s = [...Array(n)].map((_, i) => SIZES[(i + phase) % 11] ** spread), whole = s.reduce((a, b) => a + b); let a = 0; return s.map(v => { const r = [a, a + v / whole, v]; a = r[1]; return r; }); }
    /**
     * A soft ruffle along a way through the points g: n waves, `depth` high, the long ones higher. Gives points for soft().
     * o.inner: the same waves that far inside the edge, with o.folds deeper hollows, so that what is left outside them is
     * folds; o.round: all the way round; o.pointed: pointed waves, in fewer steps.
     */
    function ruffle(g, n, depth, phase = 0, { inner = 0, folds = 0, round, pointed } = {}) {
      const f = onward(along(g, round)), out = [];
      waves(n, phase, .6).forEach(([a, b, s], i) => { const h = depth * s ** 1.6 - inner; for (const t of pointed ? [.5] : [.3, .7]) out.push(f(a + (b - a) * t, pointed ? h * 1.3 : h)); if (i < n - 1 || round) out.push(f(b, -depth * .8 - inner - folds * SIZES[(i * 3 + phase) % 11])); });
      return out;
    }
    /**
     * Leaves with a ruffled edge, for a head. l: by name, the way of the ruffle (clockwise), the points that close the leaf
     * at its foot, how many waves, where in their row they begin. Gives the points of the outline by its name, and with
     * `inner` those of the paler inside of the leaf, whose edge dips deeper in every hollow.
     */
    const leaves = (l, depth, folds) => (k, inner = 0) => { const [g, end, n, phase] = l[k]; return [...ruffle(g, n, depth, phase, { inner, folds: inner && folds }), ...end]; };
    /** Small round curls with a cleft between them along the points e: a frill, or the knobs of a floret. */
    function knobs(e, n, depth, phase = 0, end = 'z') {
      const f = onward(e), r = v => Math.round(v); let q = f(0).map(r), d = `M${row(q)}q`;
      waves(n, phase).forEach(([a, b, s], i) => { const c = f((a + b) / 2, depth * 2 * s).map(r), p = f(b).map(r), t = row([c[0] - q[0], c[1] - q[1], p[0] - q[0], p[1] - q[1]]); d += (i && t[0] !== '-' ? ' ' : '') + t; q = p; });
      return d + end;
    }

    // ── The shadow beside an edge ────────────────────────────────────────────
    /**
     * The shadow beside an outline by its points (clockwise): it grows out to the right and below, and nothing of it shows
     * in the folds at the upper left. Only that side of the outline; the rest of it is hidden under what throws it. Which
     * way an edge looks is measured over a whole wave of a ruffle, that is two or three points, where they lie close together.
     */
    function shaded(p, dx = 3, dy = 2.4) {
      const n = p.length, away = (i, s) => p[(i + s * ([3, 2].find(j => dist(p[i], p[(i + s * j + n) % n]) < 17) || 1) + n) % n];
      const k = p.map((_, i) => { const a = away(i, -1), b = away(i, 1); return Math.max(0, 1.4 * ((b[1] - a[1]) * dx - (b[0] - a[0]) * dy) / (dist(a, b) * Math.hypot(dx, dy) || 1) - .4); });
      const q = p.map(([x, y], i) => [x + dx * k[i], y + dy * k[i]]), hidden = k.map((v, i) => (v ? -1 : i)).filter(i => i >= 0);
      let first = 0, longest = 0; hidden.forEach((i, j) => { const l = (hidden[(j + 1) % hidden.length] - i + n) % n || n; if (l > longest) { longest = l; first = i; } });
      return [...[...Array(longest + 1)].map((_, i) => q[(first + i) % n]), [0, 1].map(z => p.reduce((v, c) => v + c[z] / n, 0))];
    }
    /** Outlines by their points in one tone, each with that shadow but for those in `without`. */
    const body = (t, p, dx, dy, without = []) => flat(outline(...p.map(q => shaded(q, dx, dy))), tone(t)[1]) + flat(outline(...p, ...without), tone(t)[0]);

    // ── Ribs and veins ───────────────────────────────────────────────────────
    // A rib is [its foot, a point it is drawn towards, its tip].
    const on = ([a, c, b], t) => mix(mix(a, c, t), mix(c, b, t), t);
    /** The point beside the rib: s to the right of it, seen from the foot. */
    const beside = (m, t, s) => { const [x, y] = on(m, t), d = mix([m[1][0] - m[0][0], m[1][1] - m[0][1]], [m[2][0] - m[1][0], m[2][1] - m[1][1]], t), l = Math.hypot(...d) || 1; return [x - d[1] / l * s, y + d[0] / l * s]; };
    /** The rib itself, or a vein: w wide at its foot, k the pull on its sides, and out in a point. */
    function midrib([a, c, b], w, k = .134 * w + .4) {
      const aside = (p, q, r, s) => { const l = dist(q, r) || 1; return [p[0] - (r[1] - q[1]) / l * s, p[1] + (r[0] - q[0]) / l * s].map(v => Math.round(v * 2) / 2); };
      const [[e, f], [z, y]] = [-1, 1].map(s => [aside(a, a, c, s * w / 2), aside(c, a, b, s * k)]), t = aside(b, a, b, 0), d = (o, ...q) => row(q.flatMap(v => [v[0] - o[0], v[1] - o[1]]));
      return `M${row(e)}q${d(e, f, t)}q${d(t, y, z)}z`;
    }
    const vein = (m, w = 2) => midrib(m, w, w * .6);
    /** Side veins: each leaves the rib m at |t| (below nought: to the left), goes `forth` along it and w out, less towards the tip. */
    const veins = (m, ts, w, broad = 2.4, forth = .24) => ts.map(k => { const t = Math.abs(k), v = Math.sign(k) * w * (1.15 - .5 * t); return vein([beside(m, t, (t - 1) * Math.sign(k) * .7), beside(m, t + forth * .4, v * .62), beside(m, t + forth, v)], broad * (1.1 - .4 * t)); }).join('');

    // ── The pictures ─────────────────────────────────────────────────────────
    A.gronsallad = { face: [42, 60, .9], draw: () => {
      // two leaves behind, the heart, one at each side, the one in front: each a step lighter than the one behind it
      const b = leaves({ b1: [[[11, 48], [11, 31], [21, 17], [35, 11], [48, 19]], [[50, 60], [40, 80]], 6, 1], b2: [[[43, 18], [54, 8], [69, 6], [82, 14], [90, 28], [90, 44]], [[70, 70], [48, 60]], 7, 4],
        h: [[[31, 46], [34, 29], [45, 20], [58, 21], [66, 31], [68, 46]], [[60, 70], [42, 70]], 6, 5], s1: [[[34, 86], [19, 78], [8.5, 66], [5, 53], [9, 40], [19, 33], [33, 34]], [[46, 50], [50, 88], [45, 90]], 8, 2],
        s2: [[[58, 42], [67, 32], [80, 30], [90, 40], [93.5, 54], [88, 68], [77, 79], [63, 88]], [[55, 93], [49, 90], [48, 56]], 9, 6], m: [[[27, 77], [18, 62], [18, 46], [28, 35], [43, 32], [57, 36], [66, 47], [67, 61], [61, 77]], [[54, 90], [35, 88]], 12, 3] }, 2.1, 3.4);
      const M1 = [[46.5, 93], [28, 84], [13, 61]], M2 = [[51.5, 93], [67, 76], [82, 51]], M = [[48.3, 89.5], [42, 71], [43, 43]];
      return flat(outline(b('b1'), b('b2')), C.leaf[1]) + flat(outline(b('b1', 3.2), b('b2', 3.2)), C.leaf[0]) + body([C.lime[0], C.leaf[1]], [b('h')], 2.4, 2.4) + flat(outline(b('h', 3)), C.lime[2])
        + body(FRESH, [b('s2')], 3, 2.4, [b('s1')]) + flat(outline(b('s1', 3.6), b('s2', 3.6)), OUTER[0]) + flat(veins(M1, [-.36], 3) + veins(M1, [-.57], 4.6) + veins(M2, [.31, .58], 10), C.pale[0])
        // the leaf in front, and the ribs that go together in the foot, which is darker below and at the right
        + body('pale', [b('m')], 3.4, 2.6) + flat(outline(b('m', 3.4)), C.lime[0]) + flat('M13 61Q27 78 46 87H52Q66 73 82 51Q68 77 55 93.5C52.5 96.7 47.5 97.5 43 94.5Q24 82 13 61z', C.lime[0])
        + flat('M13 61Q27 78 46 87H52Q66 73 82 51Q67 74 53.5 90C51.5 92.5 48.5 93.5 44 92.2Q26 80.5 13 61z' + veins(M, [.23, -.34, .42, -.55, .62], 17, 2.4, .34) + midrib(M, 10.5), C.lime[2]);
    } };
    A.isbergssallad = { face: [61, 30, .8], draw: () => {
      // the head behind: two leaves and the one in front, whose rib goes down behind the half
      const b = leaves({ y: [[[37, 26], [41, 12], [51, 4.5], [63, 3], [76, 6], [87.5, 16], [93.5, 31], [93, 48], [86.5, 63], [77, 74], [65, 80]], [[56, 80], [40, 60]], 13, 10], m: [[[38, 30], [40, 17], [47, 8], [58, 5], [71, 8], [82, 19], [88, 34], [86.5, 50], [80, 64], [71, 74], [61, 79]], [[52, 78], [38, 50]], 13, 8],
        f: [[[29, 50], [30, 34], [37, 20], [48, 10], [60, 8], [72, 16], [79.5, 29], [81.5, 45], [77.5, 60], [70, 71], [61, 77]], [[52, 80], [34, 66]], 14, 8] }, 2, 2.6);
      const M = [[56, 84], [71, 50], [57, 10]];
      // the half: its leaves grow out of the core on both sides and close over it. [where one passes the core, its radius] and the way round it from there
      const spot = (yb, r, R, v) => [33 + Math.sin(v) * r, yb - R - Math.cos(v) * r];
      // a hollow between two leaves: thick and thin, and out in a point beside the core at both ends
      const hollow = ([yb, R, w, n, phase]) => {
        const p = [], q = [], upto = 2.66, tip = s => spot(yb, R, R, upto * s);
        waves(n, phase, .7).forEach(([a, b, s], j) => { for (const [t, h] of [[.12, -.5], [.5, 1.1 * s]]) { const u = a + (b - a) * t, k = Math.sin(Math.PI * u) ** .6; p.push(spot(yb, R + 2 * k * h, R, upto * (2 * u - 1))); const z = Math.min(1, u + .3 / n), l = Math.sin(Math.PI * z) ** .7; if (z < .97) q.push(spot(yb, R + 1.6 * l * h - 1.15 * w * l * SIZES[(j * 3 + phase) % 11], R, upto * (2 * z - 1))); } });
        return soft([tip(-1), tip(-1), ...p.slice(1), tip(1), tip(1), ...q.reverse()]);
      };
      // the rib of a leaf that is cut along: out from the core, thinner and thinner
      const arm = ([yb, R, w, upto]) => [-1, 1].map(s => { const a = [], b = []; for (let i = 0; i <= 5; i++) { const t = i / 5, v = s * (3.05 - (3.05 - upto) * t), h = w / 2 * (1 - t) ** .7; a.push(spot(yb, R + h, R, v)); b.push(spot(yb, R - h, R, v)); } return soft([a[0], ...a.slice(0, -1), spot(yb, R, R, s * upto), spot(yb, R, R, s * upto), ...b.slice(0, -1).reverse(), b[0]]); }).join('');
      const ring = (x, y, r, n, depth, phase) => ruffle([...Array(9)].map((_, i) => { const a = i / 9 * 2 * Math.PI, q = r * (1 + .03 * Math.sin(i * 2.6 + r)); return [x + q * Math.cos(a), y + q * Math.sin(a)]; }), n, depth, phase, { round: 1, pointed: 1 });
      // what is seen of the outermost leaf inside the edge: with waves over the top, without them where its rib lies
      const flesh = [...ruffle([-2, -1.5, -1, -.5, 0, .5, 1, 1.5, 2].map(v => spot(91.8, 27.6, 26.6, v)), 11, .8, 1, { pointed: 1 }), ...[2.3, 2.7, 3.14, -2.7, -2.3].map(v => spot(91.8, 26.9, 26.6, v))];
      const G = [[90, 24.6, 2.9, 14, 4], [88, 19.8, 2.8, 12, 1], [86, 15.4, 2.6, 11, 7], [83.5, 11, 2.3, 9, 2], [81, 6.8, 1.7, 5, 5]];
      return body('leaf', [b('y')], 2.6, 2) + body(OUTER, [b('m')], 2.6, 2) + flat(outline(b('m', 3)), TENDER[0]) + body('pale', [b('f')], 2.6, 2) + flat(outline(b('f', 3)), C.lime[0]) + flat(veins(M, [.32, .47, .62, -.62], 18, 2.6, .26) + midrib(M, 7), C.lime[2])
        + body(OUTER, [ring(33.5, 63.5, 31, 15, 1.4, 2)], 3, 2.4) + flat(soft(flesh), C.lime[2])
        + flat([[91.8, 26.6, 4.4, 1.7], [89, 21.2, 4, 1.75], [86.6, 16.6, 3.6, 1.8], [84.2, 12.4, 2.8, 1.9]].map(arm).join(''), CORE[0])
        + flat(hollow(G[0]), LAYER[1]) + flat(G.slice(1, 3).map(hollow).join(''), LAYER[0]) + flat(G.slice(3).map(hollow).join('') + 'M30 78C28.8 73.5 30.5 71 33 71C35.8 71 37 74 35.8 78C35.4 75.4 34.4 74 32.9 74C31.4 74 30.5 75.5 30 78z', LAYER[2])
        + flat('M26 91.5C29 88 30 85 30.7 81.5C31.3 77.5 34.7 77.5 35.3 81.5C36 85 37 88 40 91.5C39 93 38.6 94.5 38.5 96C36 97.8 30 97.8 27.5 96C27.4 94.5 27 93 26 91.5z', CORE[0]) + flat('M39.1 93.3C38.7 94.2 38.6 95.1 38.5 96C36 97.8 30 97.8 27.5 96L27.4 94.8C31 96 36 95.7 39.1 93.3z', CORE[1]);
    } };
    A.savojkal = { face: [44, 52, .85], draw: () => {
      // two of the outer leaves
      const b = leaves({ v: [[[40, 93], [26, 94], [12.5, 85], [5.5, 69], [5, 53], [9.5, 39], [17, 27], [28, 20]], [[40, 30], [54, 88]], 10, 3], h: [[[40, 18], [50, 8], [65, 4.5], [79.5, 8.5], [89.5, 21], [93.5, 40], [92, 62], [85, 80], [72, 92]], [[52, 90], [50, 40]], 12, 3] }, 2, 3);
      // the leaf in front and the one behind it, by points all the way round, and the rib m of the one in front; the rib is 2 * thick wide at its foot
      const m = [[45, 92.5], [36, 56], [49, 15]], thick = 4, inside = [[46, 95.5], [30, 92], [18, 81], [12, 63], [13, 43], [21, 27], [34, 16], [49, 12.5], [64, 16], [74, 27], [79.5, 43], [79, 60], [73, 76], [61, 90]], rear = [[56, 94], [62, 50], [60, 13], [71, 15], [81.5, 25], [88.5, 40], [89.5, 56], [84.5, 73], [74, 86]];
      const wavy = (p, n, phase) => ruffle(p, n, 1.2, phase, { round: 1, pointed: 1 });
      // its blisters, by their size: each a small shape drawn round with a broad brush, and once more thinner and lighter up to the left
      const bumps = (d, w, [dark, light]) => line(d, dark, w) + line(d, light, w - 1.5, ' transform="translate(-.5 -.5)"');
      // side veins, from under the rib or the leaf in front and out
      const out = [[[20, 62], [11.5, 59], [7.5, 50.5]], [[20, 75], [12.5, 73], [8, 64.5]], [[26, 86], [18, 84.5], [12.5, 77]], [[68, 20], [75, 16], [76, 10.5]], [[80, 31], [86.5, 25.5], [87.5, 18.5]], [[85, 45], [91, 41.5], [92, 34.5]]];
      const lateral = [[[[43, 81.5], [33.5, 87], [24, 87]], 2.4], [[[41.5, 69.5], [28, 73.5], [14.5, 68]], 2.2], [[[41.5, 57], [28, 57.5], [14.5, 47]], 2], [[[42.5, 44.5], [32.5, 41], [23, 28.5]], 1.8], [[[44.5, 32], [40.5, 26.5], [36, 17]], 1.6], [[[42.5, 79], [54.5, 85], [67, 83]], 2.4], [[[41.5, 66.5], [59, 72], [77, 65]], 2.1], [[[41.5, 53.5], [60, 56], [78, 46]], 1.9], [[[43, 41], [57, 38.5], [71.5, 27]], 1.7], [[[46, 28.4], [52.8, 24.2], [60, 16.5]], 1.5]];
      return body('deep', [b('v'), b('h')], 2.2, 1.8) + flat(outline(b('v', 3), b('h', 3)), KALE[0]) + flat(out.map(q => vein(q, 2.2)).join(''), C.deep[2])
        + body([C.leaf[2], C.deep[1]], [wavy(rear, 12, 2)], 1.6, 1.4) + bumps('M84 61.5h1M86 40.5v1.5M81 31l.5-2 1 1.5zM66.5 16l-.5-.5M76.5 79.5l-1.5 1.5M79 74.5l-.5 2M84 45v1.5M87 48l-.5 1M84.5 57.5h-1M72.5 83.5l-1.5 1.5M78 28v.5M82.5 39v.5', 3, [C.leaf[1], C.leaf[0]]) + bumps('M73.5 21l-.5 1M84.5 35h-2.5M86 53.5l-1.5-.5M77.5 24h.5M70 18h0M83.5 65.5h-.5M81 70v1', 4, [C.leaf[1], C.leaf[0]])
        + body([C.pale[0], C.deep[1]], [wavy(inside, 17, 1)], 2.6, 2.2)
        + [
          [3, [C.leaf[1], FRESH[0]], 'M35 91.5l1 .5M39.5 93h0M27.5 88.5h.5M21 32l1-1.5 1 1zM18.5 36l.5 1.5-1.5 1zM40.5 15.5h1.5M39 18.5l.5 1M43.5 24.2v.8M46 14.5l-.5 1.5M56 86h-1.5M60 86.5l1 1-2 .5zM48 83.5l.5 .5M63.5 85.5h0M72 68.5l1.5 0-.5 1zM75 38l.5 2M70 24.5l-2-1.5M66 20.5l-1-.5M67.5 27l-1.5 1.5M62 17l-1 1.5M55.5 18.5l.5-.5M51 14.5l1.5 2.5-1.5 0zM55.5 14.5h-.5M70 32.5h0'],
          [4, [OUTER[1], OUTER[0]], 'M32 89h-.5M37 87.5h.5M18.5 76l1.5 1-1 .5zM27 83.5l2 .5-2.5 .5zM17 71.5h-.5M29.5 73.5l1.5 .5M22.5 72.5l2 .5-1 1zM21.5 81.5l1 0 0 1zM35.5 75.5v1.5M16 51l-1.5-.5M16.5 61l1 1-3 0zM14.5 55.5l1.5 .5-1.5 .5zM16 67h1M19.5 46.5l.5 2-2-1zM24.5 35l-.5 1-1.5-.5zM15.5 42.5v.5M36.5 33l3 1-3.5 .5zM35 24.5l1.5-.5-2.5 2.5zM37 39l2 0-.5 1.5zM35 18.5l-1 .5M29.5 23.5l1.5-1-.5 1.5zM38 28.5l1-1 1 2zM43.5 20v.5M51 87.5l-.5 .5M55.5 90.5l-1 .5M50 92.5h0M70 77l-1 1-2-2zM64 81l1-.5 1 .5zM77 49.5h.5M69.5 65l2-2 1 1zM75.5 54.5h1.5M75 44l2 .5-2 1zM74 33.5v1M63.5 24l-1 1M48.5 35.5l1 1.5-1.5 .5zM58.5 21.5l-1 1M52 21.5h-1'],
          [5.1, [C.leaf[0], TENDER[0]], 'M26.5 78l.5 .5M36.5 82.5h-2.5M35 67.5v1M21 55.5l1-.5-1 3.5zM22 64.5l1 0-.5 2.5zM29 66.5l-.5 2M27.5 57.5l1.5 .5-1.5 2zM25.5 45.5l1 .5-1.5 .5zM28 38.5l1 1.5-1.5-.5zM27.5 51.5h1.5M22 41l-1 .5M29.5 31.5l1.5-1 0 2zM26 26.5l-1 .5M69 71.5l-1-.5M53 72.5l-5-1M61.5 71.5h1M55 79.5v1M60 77l.5 .5M48 78l1.5 0-1 1.5zM75 59.5l1 .5M68.5 53.5l2-1 0 1.5zM48 44l1 1.5-1.5 3zM68 45l1.5 .5 0 1-1 .5zM71 38.5v1.5M55.5 33.5l-1 .5M61 30l-.5 1M54.5 27l1 .5M49.5 29.5v1'],
          [6.4, [C.leaf[0], C.leaf[2]], 'M34.5 60.5v.5M35.5 52.5v1.5M36 45.5l-1.5-.5M57 56.5l2.5 0-.5 1.5-1.5 .5zM61.5 65h-1.5M50.5 65.5l2-.5M48 57.5l2 .5-2 1zM66.5 60l-.5-.5M54.5 49.5v.5M61.5 46l.5 2.5M56.5 40.5l-1 1.5-1.5-.5zM63 37l2-1-1 2.5z'],
        ].map(([w, t, d]) => bumps(d, w, t)).join('')
        + flat(lateral.map(([q, w]) => midrib(q, w, w * .6)).join('') + midrib(m, 2 * thick, 1.6) + 'M47 88L49 91.5C49.9 94.4 47.3 95.6 45.2 95.9C43.2 96.2 41.4 95.7 41 93.5z', C.lime[2]);
    } };
    A.salladskal = { face: [48.5, 82, .85], draw: () => {
      // the top, one leaf at each side with its rib, the one in front
      const b = leaves({ t: [[[33, 34], [31, 18], [40, 6], [54, 3], [66, 9], [72, 24]], [[60, 60], [40, 60]], 7, 2], v: [[[29, 91], [20, 73], [16, 51], [19, 31], [28, 17], [39, 15], [48, 28]], [[52, 60], [46, 92], [38, 95]], 11, 7],
        h: [[[52, 28], [60, 14], [71, 13], [80, 26], [84, 44], [83, 62], [73, 88]], [[62, 95], [56, 90], [50, 60]], 11, 4], m: [[[32, 78], [27, 62], [27, 44], [34, 28], [47, 20], [60, 25], [69, 40], [71, 57], [66, 76]], [[60, 92], [40, 92]], 13, 3] }, 1.8, 2.6);
      // the broad flat rib in front: [half its width, how far up, how wide its shadow], from the foot to its tip
      const stem = [[9.5, 95, 0], [16, 91, 3], [17.8, 81, 3], [14, 68.5, 2.4], [8, 57, 1.6], [3.8, 43, .8], [0, 25, 0]];
      const rib = k => soft([...stem.map(([w, y]) => [49 - w + k, y - k * (y > 90)]), ...stem.map(([w, y, s]) => [49 + w + k * s, y]).reverse()]);
      const Lv = [[36, 92], [25, 66], [25.5, 28]], Lh = [[62, 92], [75, 64], [74, 23]], Lm = [[48, 92], [47, 60], [49, 25]];
      return body(TENDER, [b('t')]) + flat(outline(b('t', 3)), C.pale[0]) + body(TENDER, [b('v'), b('h')]) + flat(outline(b('v', 3), b('h', 3)), LAYER[0]) + flat(veins(Lv, [-.36, .4, -.52, .56, -.68], 6.5, 2, .2) + veins(Lh, [-.36, .4, -.52, .56, .7], 8, 2, .2), WHITE[0])
        // the ribs of the two at the sides go together in the foot, which is darker at the right and below
        + flat('M25 27Q21 62 25 80Q29.5 97.5 49.5 97.5Q71.5 97.5 76 80Q79.5 60 74.5 21Q70 60 58 84H42Q29 62 25 27z', WHITE[1]) + flat('M25 27Q21 62 25 79Q29.5 95.5 49 95.5Q69 95.5 73.5 78Q77 58 74.5 21Q70 60 58 84H42Q29 62 25 27z', WHITE[0])
        + body('lime', [b('m')], 3.6, 2.6) + flat(outline(b('m', 3)), PALE[0]) + flat(veins(Lm, [-.26, .28, -.4, .43, -.56, .59, -.72, .75], 19, 3.4, .22), WHITE[0]) + flat(rib(1), WHITE[1]) + flat(rib(0), WHITE[0]) + flat('M39.5 91Q31.5 77 43 62Q35.5 77 39.5 91zM59 92Q65.5 77 55 61Q62 77 59 92z', WHITE[1]);
    } };
    A.romansallad = { face: [50.5, 62, .66], draw: () => {
      // the heart, two leaves that hold it, one at each side, the one in front; all of them narrow towards the foot
      const b = leaves({ j: [[[37, 44], [36, 24], [42, 10], [51, 4], [60, 9], [65, 25], [64, 46]], [[56, 80], [44, 80]], 9, 2], b1: [[[22, 50], [20, 31], [25, 16], [33, 8], [42, 15], [46, 32]], [[50, 80], [38, 80]], 7, 0], b2: [[[54, 32], [58, 14], [67, 6], [76, 13], [81, 29], [79, 48]], [[62, 80], [50, 80]], 7, 2],
        v: [[[31, 82], [22, 68], [17, 50], [17.5, 34], [21.5, 23], [28, 19.5], [34.5, 23], [39.5, 34], [42, 46]], [[50, 80], [48, 91], [39, 90]], 11, 1], h: [[[57, 46], [60.5, 33], [65.5, 22.5], [72.5, 18.5], [79.5, 22.5], [83.5, 34], [84.5, 49], [80, 67], [71, 82]], [[62, 90], [52, 91], [51, 80]], 11, 8], m: [[[37, 78], [32, 63], [34, 47], [44, 34], [57, 38], [66, 52], [66, 67], [61, 80]], [[54, 91], [46, 91]], 11, 9] }, 1.6, 2.3);
      const Lv = [[41.5, 92], [30, 72], [28, 30]], Lh = [[59.5, 92], [70, 72], [74.5, 29]], Lm = [[50.4, 93.2], [48.5, 71], [52, 42]], Lj = [[49.8, 60], [49.4, 34], [51, 11]];
      return body('pale', [b('j')], 2, 2) + flat(outline(b('j', 2.8)), C.lime[0]) + flat(midrib(Lj, 4.4), C.lime[2]) + body('deep', [b('b1')], 2.6, 2, [b('b2')]) + flat(outline(b('b1', 2.8), b('b2', 2.8)), FLORET[0])
        + body([KALE[0], C.deep[1]], [b('h')], 3, 2.4, [b('v')]) + flat(outline(b('v', 2.8), b('h', 2.8)), COS[0]) + flat(veins(Lv, [-.32, -.48, -.64, .66], 9.5, 2) + veins(Lh, [.36, .52, -.64, .68], 9.5, 2), C.leaf[2])
        // the ribs of the two at the sides go together in the foot, which is darker at the right and below
        + flat('M27.5 28Q26 70 39 90Q43.5 98 50.5 98Q57.5 98 62 90Q75 70 75.5 27Q67 70 55 88H46Q33 70 27.5 28z', C.lime[0]) + flat('M27.5 28Q26.5 69 40 88.5Q44 95.8 50 95.8Q56 95.8 60 89Q73.5 69 75.5 27Q67 70 55 88H46Q33 70 27.5 28z', C.lime[2])
        + body(OUTER, [b('m')]) + flat(outline(b('m', 3)), TENDER[0]) + flat(veins(Lm, [-.32, .36, -.5, .54, -.68], 14.5, 2.8) + midrib(Lm, 12), C.lime[2]);
    } };
    A.gronkal = { face: [48.5, 42, .8], draw: () => {
      // five leaves, two of them behind. Of each: its blade as a rib, half its width, where in their row its curls begin; and its stalk, that far down
      const blades = [[[[44.9, 71.5], [35, 38], [23, 11]], 12, 0], [[[54.9, 71.5], [63, 37.5], [75, 8]], 12, .2], [[[42.6, 79.2], [36, 56.5], [10, 36]], 14, .4], [[[57.6, 79.2], [66, 54], [90, 31]], 14, .2], [[[49.5, 78.1], [48.1, 42.4], [48.5, 5]], 16, .6]];
      const stalks = [[], [], [[43.5, 88], [40, 60], [12, 38], 41.5, 95], [[56.5, 88], [61, 58], [88, 33], 58.5, 95.5], [[50, 88], [48, 48], [48.5, 9], 50, 97]];
      // the way round a blade, from the share a of its rib to the share z and back on the other side: points close together at the tip and the foot
      const around = ([m, w, phase], less, a = 0, z = 1) => {
        const side = s => [...Array(41)].map((_, k) => { const t = (1 - Math.cos(Math.PI * (k + .5) / 41)) / 2, u = a + (z - a) * t; return beside(m, u, s * (w - less) * Math.sin(Math.PI * t ** 1.3) ** (t < .5 ? .7 : .5) * (1 + .2 * Math.sin(u * 27 + phase + (s > 0 ? 1.9 : 0)))); });
        return [...side(-1), ...side(1).reverse()];
      };
      // n tight curls along the points e, each leaning over the next, h high
      const frizz = (e, n, h, phase = 0, end = 'z') => {
        const f = onward(e), r = p => p.map(Math.round); let q = r(f(0)), d = `M${row(q)}c`;
        waves(n, phase, .8).forEach(([a, b, s], i) => {
          const w = b - a, k = h * 1.7 * s ** .6, t = row([f(a - w * .06, k), f(b + w * .16, k), f(b, -h * (.5 + .6 * SIZES[(i * 3 + phase) % 11]))].flatMap((p, j) => { const g = r(p).map((v, z) => v - q[z]); if (j === 2) q = r(p); return g; }));
          d += (i && t[0] !== '-' ? ' ' : '') + t;
        });
        return d + end;
      };
      const curls = (i, less, n, h, phase, a, z) => frizz(around(blades[i], less, a, z), n, h, phase);
      const shadow = i => { const q = shaded(around(blades[i], 0), 2.4, 2), c = q.pop(); return frizz(q, 13, 3, i * 3 + 7, `L${row(c.map(Math.round))}z`); };
      const lateral = [[], [], [-.27, -.44, -.62, .62], [.27, .44, .62, -.62], [-.26, .2, -.44, .38, -.61, .56]];
      return flat('M42 86h16v6a3.5 2 0 0 1-7 0h-2a3.5 2 0 0 1-7 0z', C.pale[1]) + flat(curls(0, 0, 14, 3, 1, .4) + curls(1, 0, 14, 3, 4, .4) + 'M24 27L48 13 60 11 66 16 79 26 70 60 66 74 60 81 58 86H42L41.5 81 34 73 30 60 18 32.5z', C.deep[1]) + flat(curls(0, 4.2, 10, 2.6, 3, .45, .93) + curls(1, 4.2, 10, 2.6, 6, .45, .93), KALE[1])
        // a leaf at each side and the one in the middle: three rows of curls, each inside the one before and lighter, and the stalk that goes up into its rib
        + [2, 3, 4].map(i => { const [a, c, b, X, Y] = stalks[i], x = a[0]; return flat(shadow(i), C.deep[1]) + flat(curls(i, 0, 32, 2.8, i * 3 + 10), C.deep[0]) + flat(curls(i, 4.2, 26, 2.6, i * 3 + 6, .05, .95), KALE[0]) + flat(curls(i, 8.2, 18, 2, i * 3 + 3, .1, .88), C.leaf[0]) + flat(veins(blades[i][0], lateral[i], 9, 1.6, .16), C.leaf[2]) + flat(midrib([a, c, b], 6.6) + `M${x - 3.3} 88L${X - 3.3} ${Y}a3.3 2 0 0 0 6.6 0L${x + 3.3} 88z`, C.lime[0]); }).join('')
        + flat(stalks.slice(2).map(([, , , x, y]) => oval(x, y, 2.7, 1.3)).join(''), C.lime[2])
        + solid('M40 82.5C46 85.5 54 85.5 60 82.5Q61 82 61 83L60.7 87Q60.6 88 60 88.4C54 91.3 46 91.3 40 88.4Q39.4 88 39.3 87L39 83Q39 82 40 82.5z', 'straw', { off: [-1.6, -1.6] });
    } };
    A.broccoli = { face: [50, 78.5, .62], draw: () => {
      // the florets, the ones in front last: [middle, radius, from which angle to which its knobs are seen]
      const florets = [[[29, 24, 14.2, 110, 360], [67.5, 23, 14.7, 170, 430]], [[48, 17.5, 14.7, 90, 450], [15.5, 41, 13.7, 60, 330], [80.5, 41, 13.2, 190, 480]], [[33, 40, 14.7, 40, 340], [63.5, 40, 15.2, 190, 480]], [[48, 45, 14.7, 0, 360]]];
      const arc = ([x, y, r, a, b]) => [...Array(21)].map((_, k) => { const v = (a + (b - a) * k / 20) * Math.PI / 180; return [x + (r - .9) * Math.cos(v), y + (r - .9) * Math.sin(v)]; });
      const dark = (f, i, j) => { const s = shaded(arc(f)), c = s.pop(); return knobs(s, 7, 1.6, i * 2 + j * 3 + 10, 'L' + row(c.map(Math.round)) + 'z'); };
      const light = ([x, y, r], i, j) => knobs(arc([x - r * .17, y - r * .19, r * .72, 0, 360]), 9, 1.2, i * 2 + j);
      const TONES = [[C.deep[0], FLORET[0]], [C.deep[0], FLORET[0]], [FLORET[0], KALE[0]], [KALE[0], COS[0]]];
      // the buds, in a spiral on every floret out from the middle of its light, as they sit on a real one: [x, y, which of the 22]; none where a floret in front lies, or its shadow
      const buds = florets.flat().flatMap(([x, y, r], i, all) => [...Array(22)].map((_, k) => {
        const v = k * 2.4 + i * 3.1, q = r * .68 * Math.sin(1.25 * Math.sqrt((k + .5) / 22));
        return [x - r * .15 + q * Math.cos(v), y - r * .17 + q * Math.sin(v), k].map(z => Math.round(z * 2) / 2);
      }).filter(p => all.slice(i + 1).every(([u, w, s]) => dist(p, [u, w]) > s + 1.5 && dist(p, [u + 2.2, w + 1.8]) > s + .6)));
      const specks = (from, to) => { let q = [0, 0]; return buds.filter(p => p[2] >= from && p[2] < to).map((p, i) => { const d = `${i ? 'm' : 'M'}${row([p[0] - q[0], p[1] - q[1]])}h0`; q = p; return d; }).join(''); };
      return solid('M39 97C37 96.5 36.5 95.5 36.8 93.5C37.8 88 38 83 36.5 78.5C34.5 72 28 68 23 63C19 59 18 54 19 50H81C82 54 81 59 77 63C72 68 65.5 72 63.5 78.5C62 83 62.2 88 63.2 93.5C63.5 95.5 63 96.5 61 97C55 98.5 45 98.5 39 97z', 'pale', { off: [-3, -1.5],
        // the shade of the crown, and two creases where the branches part
        inside: flat('M90 48V54Q85 60 79 58Q73 63 66 59Q61 64 56 63Q49 68 43 63Q39 64 34 60Q26 64 21 58Q13 61 8 56V48z' + vein([[35, 58], [41, 65], [43, 78]], 3) + vein([[64, 58], [59, 65], [57.5, 77]], 3), C.pale[1]) + line('M41 92.5C41.5 86 41 81 39 76.5', C.lime[0], 2.4) })
        + flat('M30 20H68L82 46 66 54H32L14 46z', C.deep[1]) + florets.map((g, j) => flat(g.map((f, i) => dark(f, i, j)).join(''), C.deep[1]) + flat(g.map((f, i) => knobs(arc(f), Math.round((f[4] - f[3]) / 30), 1.6, i * 3 + j * 2)).join(''), TONES[j][0]) + flat(g.map((f, i) => light(f, i, j)).join(''), TONES[j][1])).join('')
        // the buds: those in the middle of the light are bigger and paler
        + line(specks(0, 6), OUTER[0], 2.3) + line(specks(6, 13), OUTER[0], 1.8) + line(specks(13, 22), C.leaf[0], 1.3);
    } };
  }

  // ══ Leaves, stalks and mushrooms ═════════════════════════════════════════
  {
    // ── Tones the brush does not have ────────────────────────────────────────
    const SHELL = ['#f4cfa6', '#d8a274', '#fff0dc'];    // a brown hen's egg
    const ROSE = ['#ffd3dc', '#f0a3b6', '#fff0f3'];     // the pink-white stalk of a chard
    const SPEAR = ['#86c05a', '#5b9c45', '#bfe08e'];    // an asparagus spear: between leaf and pale
    const VIOLET = ['#8a739c', '#6b567d', '#b19fc0'];   // the tinge on the tips of asparagus and artichoke
    const FENNEL = ['#f3f7e0', '#c0d596', '#ffffff'];   // the white-green of a fennel bulb
    // An artichoke's greens, from the heart of the bud to its outermost scale: greyer than leaf, lighter row by row
    const BUD = [['#4c8a53', '#376f43', '#7bb57f'], ['#5d9d5f', '#447f4d', '#8cc48a'], ['#70ad6b', '#528d58', '#9dd094'], ['#83ba77', '#5f9961', '#aed9a0'], ['#94c683', '#6aa267', '#bce2ab'], ['#a8d496', '#7cb273', '#cbebbb']];

    // ── Tools ────────────────────────────────────────────────────────────────
    const num = v => String(Math.round(v * 10) / 10).replace(/^(-?)0\./, '$1.');
    const row = a => a.map(num).reduce((s, v) => s + (s && v[0] !== '-' ? ' ' : '') + v, '');
    /** An outline written short, in relative steps: 2 numbers a line, 4 a quadratic and 6 a cubic curve, 5 ([rx, ry, turn, x, y]) the long way round an ellipse; g: how many steps a unit is cut in. */
    function way(from, steps, close = 'z', g = 2) {
      const r = v => Math.round(v * g) / g;
      let x = r(from[0]), y = r(from[1]), d = 'M' + row([x, y]), was = '';
      for (const s of steps) {
        const e = s.slice(-2), to = [r(e[0] - x), r(e[1] - y)], arc = s.length === 5, c = arc ? 'a' : '_lqc'[s.length / 2];
        const n = arc ? row([r(s[0]), r(s[1]), Math.round(s[2]), 1, 1, ...to]) : row(s.map((v, i) => r(v - (i % 2 ? y : x))));
        d += c !== was ? c + n : n[0] === '-' ? n : ' ' + n;
        was = c; x += to[0]; y += to[1];
      }
      return d + close;
    }
    /** Numbers drawn round (0, 0), taken to (cx, cy), turned and scaled. */
    const place = (cx, cy, turn = 0, k = 1) => {
      const a = turn * Math.PI / 180, c = Math.cos(a) * k, s = Math.sin(a) * k;
      return (...v) => v.map((_, i) => i % 2 ? cy + v[i - 1] * s + v[i] * c : cx + v[i] * c - v[i + 1] * s);
    };
    /** A line to build along: (t, s) is t of the way from the foot to the tip and s to the right of it; bend: how far its middle goes aside. */
    const axis = (x0, y0, x1, y1, bend = 0) => {
      const vx = x1 - x0, vy = y1 - y0, m = Math.hypot(vx, vy), nx = -vy / m, ny = vx / m;
      return (t, s = 0) => { const b = s + bend * 4 * t * (1 - t); return [x0 + vx * t + nx * b, y0 + vy * t + ny * b]; };
    };
    /** A round with a ruffled edge, no two waves alike; egg: how much broader it is towards its foot, turn: where its top points. */
    function ruffle(cx, cy, rx, ry, waves, amp, turn = 0, egg = 0, seed = 1) {
      const q = place(cx, cy, turn), at = (a, k) => { const y = -Math.cos(a) * (ry + k); return q(Math.sin(a) * (rx + k) * (1 + egg * y / ry), y); };
      const cut = i => (i + .2 * Math.sin(i * 2.4 + seed) + .5) * 2 * Math.PI / waves, s = [];
      for (let i = 0; i < waves; i++) s.push([...at((cut(i) + cut(i + 1)) / 2, amp * (1.7 + .5 * Math.sin(i * 1.7 + seed))), ...at(cut(i + 1), -amp * .4)]);
      return way(at(cut(0), -amp * .4), s, 'z', 1);
    }
    /** Several strokes in one: [[from, curve, …], …] through q. */
    const strokes = (q, l) => l.map(([m, ...c]) => way(q(...m), c.map(v => q(...v)), '')).join('');
    /** An outline of rounded teeth: hollow, tip, hollow, tip, … hollow. */
    const teeth = (q, l, close = 'z') => { const s = [];
      for (let i = 0; i + 2 < l.length; i += 2) { const [a, t, b] = [l[i], l[i + 1], l[i + 2]]; s.push(q(2 * t[0] - (a[0] + b[0]) / 2, 2 * t[1] - (a[1] + b[1]) / 2, ...b)); }
      return way(q(...l[0]), s, close, 1); };
    /** A sprig of threads that fork, of dill or fennel: n pairs along q, never quite opposite, the lowest reaching l aside. */
    const threads = (q, n, l) => { let d = way(q(0), [[...q(.5), ...q(1)]], '');
      for (let i = 0; i < n; i++) for (const k of [-1, 1]) { const t = .26 + (i + (k > 0 ? .4 : 0)) * .68 / n, s = k * l * (1 - .7 * i / n);
        d += way(q(t), [[...q(t + .03, s * .6), ...q(t + .16, s)]], '') + way(q(t + .045, s * .5), [q(t + .19, s * .48)], '') + way(q(t + .08, s * .78), [q(t + .09, s * 1.2)], ''); } return d; };

    // ── The pictures ─────────────────────────────────────────────────────────
    A.mangold = { face: [48, 30, .9], draw: () => {
      // One leaf: its stalk's foot, the middle of its blade, how far it leans, its size; the veins stand where the face leaves room
      const one = (x, cx, cy, turn, k, tone, stem, seed, h) => { const q = place(cx, cy, turn, k), t = C[stem] || stem, y = 97, w = 4.8 * k;
        return solid(ruffle(cx, cy, 21 * k, 30 * k, 12, 3 * k, turn, .14, seed), tone, { off: [-3.6, -3] })
          + line(strokes(q, h.flatMap(([v, l, m = l]) => [[[0, v], [l * .55, v - 5, l, v - 13]], [[0, v - 3], [-m * .55, v - 8, -m, v - 16]]].slice(0, m ? 2 : 1))), t[0], 2.1 * k)
          + solid(way([x - w, y], [[x + w, y], [...q(3.6, 24), ...q(2.2, -2), ...q(0, -25)], [...q(-2.2, -2), ...q(-3.6, 24), x - w, y]]), stem, { off: [-1.8, -.6] }); };
      return one(38, 21, 43, -18, .82, 'deep', 'yellow', 5, [[20, 13], [8, 13], [-5, 9]]) + one(64, 78, 35, 14, .9, 'deep', ROSE, 2, [[20, 13, 0], [8, 13], [-5, 9]]) + one(51, 48, 35, -3, 1, 'leaf', 'red', 4, [[21, 14], [11, 15], [-10, 8]]); } };
    A.krasse = { face: [50, 79, 1.05], draw: () => {
      // A cress leaf: three small spoons from one point
      const cress = (x, y, r, turn = 0) => `M${row([x, y])}` + [-64, 0, 64].map(a => { const q = place(0, 0, a + turn, a ? r * .92 : r); return 'c' + row([...q(-.85, -1.35), ...q(.85, -1.35)]) + ' 0 0'; }).join('');
      const back = [[13, 39], [18, 28], [27, 19], [39, 13], [52, 11.5], [65, 14], [76, 21], [84, 31], [88, 41]], mid = [[21, 46], [26, 35], [36, 27], [46, 23], [58, 23], [68, 29], [76, 38], [81, 48]], front = [[30, 47], [37, 38], [48, 34], [59, 36], [68, 43], [72, 50]];
      const stems = l => l.map(([x, y]) => `M${row([50 + (x - 50) * .68, 66])}Q${row([50 + (x - 50) * .8, 50])} ${row([x, y])}`).join('');
      const heads = (l, r) => l.map(([x, y], i) => cress(x, y, r, (x - 50) * .7 + (i % 2 ? 9 : -7))).join('');
      return flat('M22 66C14 48 24 34 50 32C76 34 86 48 78 66Z', C.deep[1]) + line(stems(back), C.pale[1], 1.6) + flat(heads(back, 9.6), C.deep[0])
        + line(stems(mid), C.lime[0], 1.8) + flat(heads(mid, 9.8), C.leaf[0]) + line(stems(front), C.lime[2], 2.2) + flat(heads(front, 10), C.pale[0])
        + solid('M18 58L24 65 32 57 42 67 51 58 58 65 68 55 75 66 82 59C85 81 70 97 50 97C30 97 15 81 18 59Z', SHELL, { off: [-5, -3] }) + glint('M24.5 74c1 6 3 9 6 12', 4.5, .6); } };
    A.sparris = { face: [50, 83, .9], draw: () => {
      const lie = ([x0, y0, x1, y1, w]) => { const h = Math.hypot(x1 - x0, y1 - y0); return [h, w / 2, place(x0, y0, Math.atan2(x1 - x0, y0 - y1) * 180 / Math.PI)]; };
      const spears = l => solid(l.map(s => { const [h, v, q] = lie(s); return way(q(-v, 0), [q(-v * .9, 24 - h), q(-v * 1.25, 13 - h, -v * .75, 5 - h, 0, -h), q(v * .75, 5 - h, v * 1.25, 13 - h, v * .9, 24 - h), q(v, 0), q(0, 3, -v, 0)]); }).join(''), SPEAR, { off: [-2.6, -.5] });
      // The scales, close together at the tip and far apart below: [aside, below the tip, half the width, height]
      const scales = (l, list) => l.map(s => { const [h, v, q] = lie(s); return list.map(([x, y, w, k]) => way(q((x - w) * v, y - h), [q((x - w) * v, y - h - k * .7, x * v, y - h - k), q((x + w) * v, y - h - k * .7, (x + w) * v, y - h), q(x * v, y - h + k * .3, (x - w) * v, y - h)])).join(''); }).join('');
      const marks = l => flat(scales(l, [[-.5, 15, .5, 8], [.5, 15.5, .5, 8], [-.3, 37, .45, 10]]), C.leaf[1]) + flat(scales(l, [[0, 9, .5, 8.5], [0, 21, .55, 9]]), VIOLET[0]);
      const back = [[38, 92, 33, 11, 13], [63, 92, 69, 9, 13], [50, 92, 51, 3.5, 13.5]], front = [[30, 95, 19, 25, 13], [57, 97, 61, 20, 14], [43.5, 97, 41, 18, 14], [70, 95, 82, 26, 13]];
      return spears(back) + marks(back) + spears(front.slice(0, 2)) + spears(front.slice(2)) + marks(front)
        + solid('M21 62C38 67 62 67 79 62L78 70C62 75 38 75 22 70Z', 'straw', { off: [-2, -2] }); } };
    A.selleri = { face: [46.7, 73.5, .88], draw: () => {
      // A leaflet, its foot at (x, y): a wedge whose broad end has rounded teeth
      const leaflet = (x, y, k, turn) => { const q = place(x, y, turn, k), r = [[7, -8], [15, -11], [11, -15], [16, -21], [9.5, -21.5], [9, -29], [4, -27]]; return teeth(q, [...r, [0, -33], ...r.slice().reverse().map(([a, b]) => [-a, b])], 'Q' + row(q(-5, -2.5, 0, 0)) + ' ' + row(q(5, -2.5, 7, -8)) + 'z'); };
      const head = line('M44 58C44 42 41 32 38 24M56 58C56 42 59 32 62 24', C.pale[1], 6)
        + solid(leaflet(39, 31, .85, -8) + leaflet(61, 31, .85, 8), 'deep', { off: [-2.5, -2.5] })
        + solid('M44 97C30 93 28 80 31 64C33 50 30 40 21 32L26 28C39 37 44 47 45 60ZM56 97C70 93 72 80 69 64C67 50 70 40 79 32L74 28C61 37 56 47 55 60Z', 'pale', { off: [-3.5, -1] })
        + solid('M39 95C36 78 42 58 42 34H58C58 58 64 78 61 95C56 99 44 99 39 95Z', 'lime', { off: [-4, -1] })
        + line('M37 91C32 82 36 68 38 56C38 46 33 38 25 31M63 91C68 82 64 68 62 56C62 46 67 38 75 31M44.5 95C42.5 76 46.5 56 47 36M55.5 95C57.5 76 53.5 56 53 36M50 96V36', C.pale[1], 1.8, ' opacity=".85"')
        + solid(leaflet(26, 37, .88, -50) + leaflet(26, 34, .85, -16) + leaflet(74, 37, .88, 50) + leaflet(74, 34, .85, 16) + leaflet(50, 43, 1.05, 2), 'leaf', { off: [-2.5, -2.5] })
        + line('M50 40L51 22M23 35L10 24M25 30L20 15M77 35L90 24M75 30L80 15', C.leaf[2], 1.6, ' opacity=".8"');
      return put(put(head, -50, -52), 49, 52, 6, .97); } };
    A.fankal = { face: [36, 72, .95], draw: () =>
      line(threads(axis(50, 53, 55, 6, 2), 6, 13), C.leaf[1], 1.7) + line(threads(axis(48, 53, 34, 7, -6), 6, 13) + threads(axis(52, 53, 68, 10, 4), 5, 11), C.leaf[0], 1.7)
      + solid('M44 60L45 37H56L57 60Z', 'pale', { off: [-3, 0] }) + flat(oval(50.5, 37, 5.6, 2.4), C.lime[2])
      + solid('M50 96C30 98 40 60 58 47L75 18L87 24L75 47C84 53 92 59 91 71C90 88 68 98 50 96Z', FENNEL, { off: [-4.5, -3], inside: flat('M54 53L70 12L93 22L78 45C72 41 62 45 54 53Z', C.pale[0]) + line('M54 92C74 88 84 70 72 51L81 30M50 90C62 80 66 64 64 51', C.pale[1], 1.8, ' opacity=".7"') }) + flat(oval(81, 21, 6.6, 2.9, 27), C.lime[2])
      + solid('M52 96C28 98 8 88 9 70C10 58 17 52 25 47L12.5 35L23.5 27L43 46C52 57 64 78 52 96Z', FENNEL, { off: [-4.5, -3], inside: flat('M22 49L4 32L24 22L46 49C38 43 30 43 22 49Z', C.pale[0]) + line('M46 92C24 86 14 68 30 50L20 36M50 90C36 78 32 62 38 51', C.pale[1], 1.8, ' opacity=".7"') }) + flat(oval(18, 31, 6.8, 3, -33), C.lime[2]) };
    A.kronartskocka = { face: [53, 72, .75], draw: () => {
      // Rows of scales from the heart of the bud outwards and down, each lying over the one before: [x, foot, width, height, lean], …
      const rows = [
        [[42, 36, 22, 30, 4], [58, 36, 22, 30, -4]],
        [[29, 48, 25, 31, 0], [71, 48, 25, 31, 0], [50, 58, 26, 44, 0]],
        [[20, 62, 22, 31, -9], [38, 62, 27, 33, -2], [62, 62, 27, 33, 2], [80, 62, 22, 31, 9]],
        [[19, 77, 23, 31, -20], [32, 78, 27, 33, -8], [68, 78, 27, 33, 8], [81, 77, 23, 31, 20]],
        [[30, 87, 25, 25, -24], [70, 87, 25, 25, 24]],
        [[50, 88, 34, 36, 0]]];
      const lean = (x, y, a) => place(...place(50, 52, -9)(x - 50, y - 52), a - 9), bract = ([x, y, w, h, a]) => { const q = lean(x, y, a); return way(q(0, h * .08), [q(-w * .74, h * .1, -w * .6, -h * .7, 0, -h), q(w * .6, -h * .7, w * .74, h * .1, 0, h * .08)], 'z', 1); };
      const tip = ([x, y, w, h, a]) => { const q = lean(x, y, a); return way(q(-w * .36, -h * .82), [q(0, -h * 1.12), q(w * .36, -h * .82), q(0, -h * .9, -w * .36, -h * .82)]); };
      return solid('M46 82L60 80L65 96C61 99 54 100 50 98Z', 'pale', { off: [-4, -1] })
        + rows.map((r, i) => solid(r.map(bract).join(''), BUD[i], { off: [-2.8, -2.2], inside: i ? flat(r.map(tip).join(''), VIOLET[0], ' opacity=".8"') : '' })).join(''); } };
    A.kantareller = { face: [38, 73, .73], draw: () => {
      // A funnel with ridges that run down and fork, and the wavy brim with its hollow
      const one = (x, y, k, turn) => { const q = place(x, y, turn, k);
        return solid(way(q(-32, -56), [q(-27, -38, -15, -31, -14, -8), q(-13, 0, -14, 4, -12, 6), q(-5, 9, 5, 9, 12, 6), q(14, 4, 13, 0, 14, -8), q(15, -31, 27, -38, 32, -56)]), 'amber', { off: [-5 * k, -1] })
          + line(strokes(q, [[[-25, -50], [-13, -36, -11, -13]], [[-15, -48], [-9, -36, -7, -23]], [[-5, -47], [-2, -36, -2, -21]], [[6, -47], [3, -36, 3, -25]], [[15, -48], [9, -36, 7, -17]], [[24, -50], [13, -38, 11, -22]], [[-19, -49], [-17, -44, -15, -39]], [[1, -47], [1, -42, -1, -37]], [[20, -49], [17, -44, 14.5, -40]]]), C.amber[1], 1.9 * k)
          + solid(way(q(-33, -56), [q(-35, -64, -28, -64, -24, -67), q(-18, -73, -12, -69, -7, -71), q(0, -75, 7, -69, 12, -70), q(19, -73, 24, -67, 28, -64), q(35, -62, 35, -55, 30, -53), q(24, -49, 20, -52, 14, -48), q(7, -44, 2, -49, -4, -47), q(-12, -45, -16, -51, -22, -50), q(-28, -49, -32, -51, -33, -56)]), 'yellow', { off: [-2 * k, -2.5 * k] })
          + flat(way(q(-19, -59), [q(-10, -65, 10, -65, 19, -59), q(10, -53, -10, -53, -19, -59)]), C.amber[0]); };
      return one(73.5, 91.5, .6, 9) + one(38, 89, 1.02, -3); } };
    A.orter = { face: [50, 82, .95], draw: () =>
      line(threads(axis(48, 62, 45, 6, -2), 6, 17) + threads(axis(56, 62, 65, 22, 2), 4, 12), C.leaf[2], 1.6)
      + line('M34 62C32 46 28 34 24 24M66 62C68 48 72 40 74 30M70 62C74 54 80 52 86 50', C.leaf[1], 3)
      + solid([[24, 30, 7, 20], [25, 28, 39, 15], [28, 48, 6, 44], [30, 47, 47, 36]].map(l => { const q = axis(...l); return way(q(0), [[...q(.2, 10.5), ...q(.72, 10.5), ...q(1)], [...q(.72, -10.5), ...q(.2, -10.5), ...q(0)]]); }).join(''), 'leaf', { off: [-3, -2.4] }) + line('M24 30L10.4 22M25 28L36.2 17.6M28 48L10.4 44.8M30 47L43.6 38.2', C.leaf[2], 1.6)
      + solid(ruffle(74, 29, 14, 12, 9, 2.6, 0, 0, 1), 'deep', { off: [-2.5, -2.5] }) + solid(ruffle(86, 46, 10, 10, 8, 2.4, 0, 0, 3), 'deep', { off: [-2.5, -2.5] }) + solid(ruffle(68, 48, 12, 11, 9, 2.4, 0, 0, 5), 'deep', { off: [-2.5, -2.5] })
      + line('M65 27c0-4 3-6 6-6M73 31c-1-4 2-7 6-6M79 45c0-3 2-5 5-5M86 50c0-3 2-4 4-4M61 46c0-3 2-5 5-5M68 51c-1-3 1-5 4-5', C.deep[2], 1.8)
      + solid('M27 66H73L68 94C68 98 32 98 32 94Z', 'rust', { off: [-5, -1] }) + flat('M28 70H72L71 75H29Z', C.rust[1]) + solid('M24 58H76C79 58 79 70 76 70H24C21 70 21 58 24 58Z', 'rust', { off: [-3, -2] }) };
  }

  // ══ More leaves, and what grows from a seed ══════════════════════════════
  {
    // ── Tones the brush does not have ────────────────────────────────────────
    const MID = ['#3f9350', '#2a7041', '#8ccb82'];      // between deep and leaf: a nettle's middle leaves, the outer ones of rocket, the spinach leaf in front
    const BACK = ['#276f47', '#1f5f3c', '#458c5f'];     // the spinach leaves behind
    const CROWN = ['#efb0b3', '#cd8389'];               // where spinach goes over into its root: a pale pink
    const STEM = ['#fdfbf0', '#a9b77a'], DEEP = ['#d5deb5', '#adba81'];   // a bean sprout's stem and its shade, and those further down in the heap
    const SEED = ['#e2dc55', '#a5a532', '#c8c545'];     // its two seed leaves, between lime and yellow: the one in front, their shade, the one behind
    const LENTIL = ['#e6935a', '#9fab58', '#a5724d'];   // lentils: a soft salmon red, green and brown
    const UNDER = ['#c4703f', '#808b45', '#83573a'];    // the same further down
    const HEAP = ['#a5532a', '#83401f'];                // the shade on them and the shade between them
    const CHICK = ['#eec98a', '#bd8a47'];               // a chickpea, between straw and tan
    const FAR = ['#e0b671', '#ad7a3b'];                 // those further back in the bowl
    const BOWL = ['#4f9a94', '#36746f', '#8cc7c0'];     // their bowl: sea green
    const STALK = ['#d8405c', '#a92748', '#f28f9f'];    // a stalk of rhubarb, between crimson and pink
    const CUT = '#f3c3c8';                              // and where it is cut

    // ── Tools ────────────────────────────────────────────────────────────────
    const num = v => String(Math.round(v * 10) / 10).replace(/^(-?)0\./, '$1.');
    const row = a => a.map(num).reduce((s, v) => s + (s && v[0] !== '-' ? ' ' : '') + v, '');
    /** An outline written short, in relative steps: 2 numbers a line, 4 a quadratic and 6 a cubic curve, 5 ([rx, ry, turn, x, y]) the long way round an ellipse; g: how many steps a unit is cut in. */
    function way(from, steps, close = 'z', g = 2) {
      const r = v => Math.round(v * g) / g;
      let x = r(from[0]), y = r(from[1]), d = 'M' + row([x, y]), was = '';
      for (const s of steps) {
        const e = s.slice(-2), to = [r(e[0] - x), r(e[1] - y)], arc = s.length === 5, c = arc ? 'a' : '_lqc'[s.length / 2];
        const n = arc ? row([r(s[0]), r(s[1]), Math.round(s[2]), 1, 1, ...to]) : row(s.map((v, i) => r(v - (i % 2 ? y : x))));
        d += c !== was ? c + n : n[0] === '-' ? n : ' ' + n;
        was = c; x += to[0]; y += to[1];
      }
      return d + close;
    }
    /** An ellipse written short: from its highest point all the way round to it again. */
    const egg = (cx, cy, rx, ry, turn) => { const h = v => Math.round(v * 2) / 2, a = turn * Math.PI / 180, u = h(rx), v = h(ry), y = Math.hypot(u * Math.sin(a), v * Math.cos(a)); return `M${row([h(cx - (u * u - v * v) * Math.sin(a) * Math.cos(a) / y), h(cy - y)])}a${row([u, v, Math.round(turn / 5) * 5])} 1 0 .1 0z`; };
    /** Numbers drawn round (0, 0), taken to (cx, cy), turned and scaled. */
    const place = (cx, cy, turn = 0, k = 1) => {
      const a = turn * Math.PI / 180, c = Math.cos(a) * k, s = Math.sin(a) * k;
      return (...v) => v.map((_, i) => i % 2 ? cy + v[i - 1] * s + v[i] * c : cx + v[i] * c - v[i + 1] * s);
    };
    /** A bent rib as six numbers, its foot, where it is drawn towards, its tip: gives the point t of the way along it and s to the right of it. */
    const rib = ([x0, y0, cx, cy, x1, y1]) => (t, s = 0) => {
      const u = 1 - t, dx = u * (cx - x0) + t * (x1 - cx), dy = u * (cy - y0) + t * (y1 - cy), m = Math.hypot(dx, dy) || 1;
      return [u * u * x0 + 2 * u * t * cx + t * t * x1 - dy / m * s, u * u * y0 + 2 * u * t * cy + t * t * y1 + dx / m * s];
    };
    /** The one quadratic step from a through m to b. */
    const through = (a, m, b) => [2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2, ...b];
    /** A piece of a rib as a line, from a to b, s to the side of it. */
    const along = (q, a, b, s = 0) => way(q(a, s), [through(q(a, s), q((a + b) / 2, s), q(b, s))], '', 5);
    /** One side vein: it parts from the rib at a, a little to its own side of it, and ends at t, s to the side. */
    const twig = (q, a, t, s) => { const o = q(a, Math.sign(s) * .5), e = q(t, s); return way(o, [through(o, q(a + (t - a) * .4, s * .53), e)], '', 5); };
    /** A rib that thins out: from a, where it is w wide to each side, to b, where it ends in a point; m: how much of the width is left half way. */
    const spear = (q, a, b, w, m = .5) => { const h = (a + b) / 2, k = w * m; return way(q(a, -w), [through(q(a, -w), q(h, -k), q(b)), through(q(b), q(h, k), q(a, w))], 'z', 5); };
    /** Steps taken the other way round: from their end back to `from`. */
    const back = (from, steps) => { const e = [from, ...steps.map(s => s.slice(-2))]; return steps.map((s, i) => [...(s.length === 6 ? [s[2], s[3], s[0], s[1]] : s.slice(0, -2)), ...e[i]]).reverse(); };
    /** A smooth outline along a rib, w wide to each side: points [t, s, which way it goes on there: dt, ds, and how much of that counts after the point and before it]; one without a way is a corner. */
    const smooth = (q, w, l, g) => { const E = 1e-3, p = v => q(v[0], v[1] * w);
      const h = (v, k) => { const a = p(v), b = v.length > 2 ? p([v[0] + v[2] * E, v[1] + v[3] * E]) : a; return [a[0] + (b[0] - a[0]) / E * k, a[1] + (b[1] - a[1]) / E * k]; };
      return way(p(l[0]), l.map((a, i) => { const b = l[(i + 1) % l.length]; return [...h(a, a[4] || 1), ...h(b, -(b[5] || 1)), ...p(b)]; }), 'z', g); };

    // ── The pictures ─────────────────────────────────────────────────────────
    A.nasslor = { face: [25.5, 36, .62], draw: () => {
      // Half a leaf, from its midrib to its teeth: the hollows between the teeth, along the leaf and out from its rib, on the light half and on the dark; FEW are those of a young leaf
      const OUT = [[.14, 1], [.3, .96], [.46, .81], [.6, .6], [.73, .38], [.85, .18]], IN = [[.32, .95], [.5, .74], [.67, .47], [.82, .22]], FEW = [[.24, .98], [.44, .8], [.63, .52], [.8, .23]];
      // A leaf: [its rib, half its width, how long its teeth are, which side is in the light, and for a young one which of its veins are to be seen: the inner (1) or the outer (2)]. The dark half reaches a little in under the light one, so that no seam shows
      const half = ([r, w, d, , young], k, dark) => { const q = rib(r), e = young ? FEW : dark ? IN : OUT, f = dark ? .04 : .034;
        return way(q(0), [[...q(-.13, k * w * .2), ...q(-.13, k * w * 1.03), ...q(e[0][0] + f * .3, k * (w * e[0][1] + d * .75))], q(e[0][0], k * w * e[0][1]), ...e.slice(1).flatMap(([t, v], j) => { const [a, b] = e[j]; return [[...q(a + (t - a) * .62, k * (w * (b * .4 + v * .6) + d * 1.1)), ...q(t + f, k * (w * v + d))], q(t, k * w * v)]; }), q(1), through(q(1), q(.5, dark ? -k * 1.6 : 0), q(0))]); };
      // its side veins on both halves: from, to, how far out
      const UP = [[.04, .27, .7], [.2, .43, .66], [.37, .58, .5]], LOW = [[.08, .3, .55], [.27, .47, .42], [.45, .61, .26]];
      const veins = ([r, w, , k, young]) => { const q = rib(r), l = (v, s) => v.slice(...(young ? [young - 1, young + 1] : [0])).map(([a, t, o]) => twig(q, a, t, s * w * o)).join(''); return l(UP, k) + l(LOW, -k); };
      // a pair of leaves; st: from the stem to each leaf's foot, for the light on the stalk runs on as the midrib, and that thins out right to the tip
      const pair = (l, t, v, st = '') => { const all = f => l.map(f).join(''); return flat(all(x => half(x, -x[3], 1)), tone(t)[1]) + flat(all(x => half(x, x[3])), tone(t)[0]) + line(st + all(veins), tone(t)[2], v) + flat(all(([r]) => spear(rib(r), 0, 1, v / 2, .75)), tone(t)[2]); };
      const strings = (c, w, more = '') => line('M48 42Q42 43 40.5 58M48.5 43Q45 46 45.5 55M52.5 41Q58 42 59 57M52 43Q55.5 46 55 53M49 74Q43.5 75 42 91M49.5 75Q46.5 79 47 88M53.5 73Q59 74 60.5 89M53 74Q56.5 78 56 86', c, w, ` stroke-dasharray="0 1.9"${more}`);
      return line('M50 78Q47 70 41 69M50 76Q54 67.5 60 67M50 46Q47 39 43 38M50 44Q53 36.5 58 36', C.leaf[1], 3.6)
        + pair([[[41, 69, 23, 63, 3, 89], 14, 2.7, 1], [[60, 67, 78, 60, 97, 85], 14, 2.7, -1]], 'deep', 1.6, 'M50 74Q47 69.5 41 69M51 72Q54.5 67 60 67')
        + pair([[[43, 38, 26, 31, 6, 48], 12.5, 2.5, 1], [[58, 36, 74, 28, 94, 42], 12.5, 2.5, -1]], MID, 1.5, 'M50 42Q47.5 38.5 43 38M51 40Q53.5 36 58 36')
        // the stinging hairs, the flowers that hang in strings from every joint, and the stem
        + line([...Array(32)].map((_, i) => { const q = rib([54.6, 95, 48.6, 62, 51, 20]), k = i % 2 ? 1 : -1, t = .04 + i * .029; return way(q(t, k), [q(t + .02, k * (3.4 + i % 3 * .6))], ''); }).join(''), C.leaf[1], .5)
        + strings(C.leaf[1], 3) + strings(C.lime[0], 2, ' transform="translate(-.3 -.4)"') + line('M55 97C49 80 52 50 50 17', C.leaf[1], 4) + line('M54 96C48.5 80 51 50 49.5 18', C.leaf[2], 1.4)
        + pair([[[49, 19, 41, 9, 25, 12], 6.8, 1.8, 1, 2], [[51, 18.5, 60, 7, 76, 9], 6.8, 1.8, -1, 2]], 'leaf', 1.2) + pair([[[49.7, 21, 49, 12, 50.5, 1.5], 5.4, 1.6, -1, 1]], 'pale', 1.3); } };
    A.groddar = { face: [48, 68, .6], draw: () => {
      // A sprout: its head x y, two bends, the end of its stem, a bend, the tip of its root. In layers from the back
      const heap = [[[25, 65.5, 37.5, 49.5, 62, 56, 74.5, 41.5, 78.5, 37, 83, 33.5], [34, 82.5, 52.5, 78, 64, 59.5, 81, 53.5, 87, 51.5, 91, 44], [73, 30.5, 55.5, 29, 45, 50.5, 27, 47.5, 20, 46, 14, 42]],
        [[80, 48.5, 64.5, 53.5, 51.5, 65.5, 36, 70, 31, 71.5, 26.5, 77], [54.5, 23, 48.5, 39, 28, 37, 18.5, 47.5, 14.5, 52.5, 7, 54.5]],
        [[71.5, 74.5, 52.5, 73.5, 38.5, 55.5, 20, 54, 14, 53.5, 8.5, 51], [41, 26.5, 57.5, 34, 66.5, 53.5, 84.5, 58.5, 91, 60.5, 95.5, 68]],
        [[10.6, 51, 31, 52.5, 36.5, 77.5, 55.5, 82, 61, 83.5, 66.5, 87], [89.5, 66, 74, 65, 60, 56.5, 46.5, 52, 40.5, 50, 36, 43.5]], [[21.5, 29.5, 34, 41, 52.5, 40.5, 66, 48.5, 71, 51.5, 74, 59.5]]];
      const deep = [[63.5, 72, 48, 69.5, 30.5, 76.5, 16.5, 69, 11.5, 66.5, 8, 61], [30, 58, 40.5, 46, 60, 48, 69.5, 36, 74.5, 30, 80.5, 25], [21, 66.5, 39.5, 70, 59.5, 70, 77.5, 71.5, 85, 72.5, 93, 70.5], [68, 61, 52.5, 57, 35.5, 64.5, 20, 60, 14.5, 58.5, 7, 63.5]];
      // up one side, round the tip of the root and down the other; w: half as wide as the stem, d: how far it is moved
      const stem = (p, w, d) => { const Q = [0, 2, 4, 6, 8, 10].map(i => [p[i] + d, p[i + 1] + d]), n = [[0, 1], [0, 2], [1, 3], [2, 4], [3, 5]].map(([i, j]) => { const u = Q[j][0] - Q[i][0], v = Q[j][1] - Q[i][1], h = Math.hypot(u, v); return [-v / h * w, u / h * w]; });
        const at = (i, k) => [Q[i][0] + n[i][0] * k, Q[i][1] + n[i][1] * k], thin = .5 - .62 * Math.hypot(Q[4][0] - Q[3][0], Q[4][1] - Q[3][1]) / Math.hypot(Q[3][0] - Q[2][0], Q[3][1] - Q[2][1]), side = k => [at(0, .7 * k), at(1, 1.12 * k), at(2, 1.12 * k), at(3, .5 * k), at(4, thin * k)], [a, b, c, e, f] = side(1), [a2, b2, c2, e2, f2] = side(-1);
        return way(a, [[...b, ...c, ...e], [...f, ...Q[5]], [...f2, ...e2], [...c2, ...b2, ...a2]]); };
      const lay = (l, t) => flat(l.map(p => stem(p, 3.8, 0)).join(''), t[1]) + flat(l.map(p => stem(p, 3.04, -.4)).join(''), t[0]);
      // the seed leaves: one of each pair turned aside from the other
      const seeds = (turn, k, d) => heap.flat().map(p => { const a = Math.atan2(p[1] - p[3], p[0] - p[2]) * 180 / Math.PI + turn * (p[0] < p[2] ? 1 : -1); return egg(...place(p[0] + d, p[1] + d, a)(2.6, 0), 5.5 * k, 3.9 * k, a); }).join('');
      // a pale shade where the heap would let the ground through, the sprouts further down, the others from the back, and all their seed leaves
      return flat('M59.5 36.5 67.5 32.5 71 32.5 63 40ZM45 37 49 34.5 50 36 46.5 38.5ZM58 53.5 62 52 65 52 60.5 54.5ZM44 57.5 50.5 55.5 53 57 50 57.5ZM53 65.5 58.5 62.5 61 62.5 55.5 67ZM36 64 40 64 42 66 38 66Z', DEEP[0]) + lay(deep, DEEP) + heap.map(l => lay(l, STEM)).join('') + flat(seeds(26, 1, 0) + seeds(-14, 1, 0), SEED[1]) + flat(seeds(26, .82, -.5), SEED[2]) + flat(seeds(-14, .84, -.5), SEED[0]); } };
    A.linser = { face: [22.8, 56, .6], draw: () => {
      // Lentils are flat: [x, y, how it is seen: 0 from above, 1 tilted, 2 from the side, its turn]. In layers from below, and in each the red, the green and the brown
      const low = [[[60, 72, 0, -80], [60, 41, 0, -25], [68.5, 54, 0, -50], [68, 76, 0, -25], [90, 72, 0, 35], [49, 57.5, 0, 75], [48, 31.5, 0, 75], [76.5, 66.5, 0, 20], [40, 46, 0, -40], [66, 46.5, 0, 45], [39.5, 31, 0, 40], [60.5, 57, 1, 35], [47, 41.5, 0, -65], [77, 54.5, 1, 20], [82.5, 61, 0, 60], [82, 73, 0, -75], [54.5, 69, 0, 80], [86, 80, 1, -20], [75.5, 80.5, 0, 0], [70, 61.5, 1, 30]], [[55, 63, 0, 0], [53.5, 47, 0, -10], [52, 75, 1, -25]], [[66.5, 66, 0, -45]]];
      const lit = [[[[43.5, 26.5, 1, -10], [84.5, 77, 1, 20], [75, 73, 0, 65], [63.5, 61.5, 1, -90], [52, 38, 0, -55], [74.5, 59, 1, 25], [86, 65.5, 0, -30]], [[67.5, 43, 2, 50], [49.5, 70, 1, 55], [46, 50.5, 0, -90]], [[58.5, 80, 0, 25], [42, 37.5, 1, 70], [61, 51, 1, 30]]],
        [[[51.5, 81, 0, 20], [35.5, 40, 0, 65], [81.5, 57.5, 1, 40], [65, 82.5, 0, 25], [45.5, 64.5, 0, 85], [70.5, 68, 2, -70], [82, 71, 2, -15], [55.5, 55, 0, -75], [46, 44, 2, 55], [38.5, 85.5, 1, 10]], [[91.5, 78, 1, 20], [35.5, 30, 1, -90], [58, 34.5, 1, 35], [27.5, 84, 2, -10]], [[40.5, 55, 1, 75], [74, 48.5, 1, 65], [78, 80, 1, 30]]]];
      const R = [3.9, 2.9], disc = ([x, y, s, a], k = 1, d = 0) => { if (s < 2) return egg(x + d, y + d, 4.7 * k, R[s] * k, a); const p = place(x + d, y + d, a, k); return way(p(-5, 0), [p(-3.2, -2.7, 3.2, -2.7, 5, 0), p(3.2, 2.7, -3.2, 2.7, -5, 0)], 'z', 5); };
      // the light on them: at the upper left, and along those that are seen from the side
      const shine = ([x, y, s, a]) => { const p = place(x - .5, y - .5, a); if (s > 1) return way(p(-2.2, -.2), [p(1.4, -.3)], '', 5); const b = (225 - a) * Math.PI / 180, e = v => p(2.6 * Math.cos(b + v), R[s] * .56 * Math.sin(b + v)); return way(e(-.45), [through(e(-.45), e(0), e(.45))], '', 5); };
      const set = (l, k, d) => l.map(v => disc(v, k, d)).join('');
      const lay = l => flat(set(l.flat()), HEAP[0]) + l.map((s, i) => flat(set(s, .87, -.4), LENTIL[i])).join('') + line(l.flat().map(shine).join(''), '#fff', 1, ' opacity=".42"');
      // a bowl that has tipped over on its side, half a ball on a low foot, and out of it they run
      const q = place(40, 45.5, 70);
      return solid(way(q(-10.5, 27), [q(-10, 34.5), [...q(-8.5, 36.5), ...q(0, 36.5)], [...q(8.5, 36.5), ...q(10, 34.5)], q(10.5, 27)]), 'sky', { off: [-1.4, -2] }) + solid(`M${row(q(-31.5, 0))}A31.5 31.5 0 0 0 ${row(q(31.5, 0))}Z`, 'sky', { off: [-1, -5] }) + glint('M15 36.5c1.3-5.6 3.8-9.2 7.2-12.2', 4, .5)
        + flat(oval(40, 45.5, 31.5, 11.5, 70), C.sky[2]) + flat(oval(40.6, 45.3, 29, 9.4, 70), C.sky[1])
        + flat('M39.5 28L45.5 28 48.5 31 52.5 35 57.5 37 64.5 41 71.5 47 77.5 55 91.5 75 81.5 80 70.5 79 63.5 80 52.5 78 45.5 64 48.5 58 46.5 51 40.5 55 39.5 46 46.5 42 41.5 38Z', HEAP[1]) + low.map((l, i) => flat(set(l, .95), UNDER[i], ` stroke="${HEAP[1]}" stroke-width=".7"`)).join('') + lit.map(lay).join(''); } };
    A.spenat = { face: [49, 37, .85], draw: () => {
      // One rib from the root to the tip: a stalk, and from f of the way a blade, w wide to each side, with ears at its foot; a and b: how full its left and its right side is
      const blade = ([r, w, f, a = .25, b = .25]) => smooth(rib(r), w, [[0, 0], [-.15, -.56, .02, -.18, 1, .7], [.15, -1, a, 0, 1, .17 / a], [1, 0, 0, .36], [.13, 1, -b, 0, .17 / b], [-.16, .56, -.02, -.18, .7, 1]].map(([t, s, u, v, ...k]) => u === undefined ? [f + (1 - f) * t, s] : [f + (1 - f) * t, s, u * (1 - f), v, ...k]));
      const veins = ([r, w, f]) => { const q = rib(r), g = t => f + (1 - f) * t; return [[.02, .22, .66], [.24, .45, .6], [.46, .67, .44]].map(([a, t, s]) => twig(q, g(a), g(t), -w * s) + twig(q, g(a + .04), g(t + .03), w * s)).join(''); };
      const all = (l, f) => l.map(f).join(''), stalk = l => line(all(l, ([r, , f]) => along(rib(r), .05, f, .5)), C.leaf[1], 4.8);
      // the stalk's light runs on as the midrib, right into the tip
      const ribs = l => flat(all(l, ([r]) => spear(rib(r), 0, .95, 2)), C.pale[0]);
      const mid = [[50, 88, 53, 46, 46.5, 3], 22.5, .33], side = [[[48.5, 88, 40, 58, 4, 32], 18, .4, .36, .25], [[51.5, 88, 61, 55, 95.5, 26], 18.5, .42, .25, .34]], behind = [[[49, 88, 47, 50, 22, 11], 14, .5], [[51, 88, 56, 50, 74, 9], 14, .5]];
      return solid(all(behind, blade), BACK, { off: [-3, -2.6] }) + line(all(behind, ([r, w, f], i) => along(rib(r), f, .9) + twig(rib(r), .73, .835, (i ? w : -w) * .44)), BACK[2], 1.5)
        + stalk(side) + solid(all(side, blade), 'deep', { off: [-3.6, -3], inside: flat(blade(mid), C.deep[1], ' transform="translate(-2.4 .3)"') }) + line(all(side, veins), C.leaf[0], 1.6) + ribs(side)
        + stalk([mid]) + solid(blade(mid), MID, { off: [-4.4, -3.4] }) + line(veins(mid), C.leaf[2], 1.8) + ribs([mid])
        + line('M49 92.5q-2 1-3.3 .6M51.5 93.5q1.6 1.2 3 .8', CROWN[1], .8) + flat('M45 85Q46 82.8 47.8 84.5Q50 81.8 52.2 84.5Q54.2 82.8 55.5 85C55.5 89.5 53 90.5 52 93.5C51.5 95.5 51.3 97 50.5 98.3C49.8 97 49.9 95.5 49.5 94C48.8 91 45.2 90 45 85Z', CROWN[1]) + flat('M45 85Q46 82.8 47.8 84.5Q50 81.8 52.2 84.5Q52.9 83.9 53.5 83.9C53.7 88.5 51.3 90 50.7 93.5C50.4 95.5 50.5 96.5 50.3 98C49.8 97 49.9 95.5 49.5 94C48.8 91 45.2 90 45 85Z', CROWN[0]); } };
    A.ruccola = { face: [56, 18.5, .6], draw: () => {
      // One side of a leaf as a leaning wave: hollow, lobe, hollow, lobe …, and the long lobe at the end; the other side has its lobes a little higher
      const wave = l => [[0, .1, .03, 0], ...l.map(([t, s], i) => [t, s, i > 5 ? i > 6 ? .07 : .04 : i % 2 ? .018 : i ? .035 : .06, i < 6 && i % 2 ? -.05 : 0])];
      const LOW = wave([[.22, .12], [.35, .62], [.36, .18], [.5, .92], [.51, .22], [.645, 1], [.655, .29], [.8, .72]]), HIGH = wave([[.26, .12], [.4, .52], [.41, .19], [.55, .92], [.56, .24], [.7, .92], [.71, .31], [.84, .66]]);
      // and all of it: up the left side a, over the tip, and down the right side b
      const up = a => [...a.map(([t, s, u, v]) => [t, -s, u, -v]), [1, 0, 0, .16]], down = b => b.map(([t, s, u, v]) => [t, s, -u, v]).reverse();
      const one = (r, w, t, v, a = LOW, b = HIGH) => { const q = rib(r), vein = (l, k) => [2, 4, 6].map(i => { const [t, s] = l[i], e = q(t - .015, k * w * s * .74); return way(e, [through(e, q(t - .05, k * w * s * .4), q(t - .13, k * .1))], '', 5); }).join('');
        // the left half lies in the light, and most of the long lobe
        return flat(smooth(q, w, [...up(a), ...down(b)], 5), tone(t)[1]) + flat(smooth(q, w, [...up(a), [.83, .42, -.07, 0], [.63, .03, -.08, -.02], [.3, .03, -.1, 0], [-.022, .02, 0, -.055, 1, .01]], 5), tone(t)[0]) + line(along(q, .015, .92) + vein(a, -1) + vein(b, 1), v, 1.2); };
      return one([49.5, 93.5, 67, 80.5, 95.5, 52], 11.5, MID, MID[2]) + one([43.5, 95, 32, 71, 4.5, 34], 13.5, MID, MID[2], HIGH, LOW) + one([49, 96.5, 51.5, 52, 59, 2], 18, 'leaf', C.pale[2]); } };
    A.kikarter = { face: [50, 78.5, .85], draw: () => {
      // Round, with a small blunt beak at the top and a furrow down from it: [x, y, radius, turn], a row at a time from the back
      const rows = [[[51, 14.5, 9.8, 8]], [[35.5, 22, 10, -40], [66, 22.5, 10, 38]], [[25.5, 35.5, 10, -20], [50.5, 31.5, 10.4, -10], [75, 36, 10, 60]], [[20, 49, 9.6, -66], [39, 45.5, 10.4, 32], [61, 45.5, 10.4, -34], [80.5, 49, 9.6, 42]], [[30, 58.5, 10.3, -26], [50.5, 60, 10.4, 10], [71, 58.3, 10.3, 46], [89.6, 88.2, 8.7, 28]]];
      const peas = (l, k = 1, d = 0) => l.map(([x, y, r, a]) => { const m = r / 18 * k, q = place(x + d, y + d, a, m); return way(q(-6.5, -21), [q(-3, -22.5, 0, -19, 5, -17.3), [18.4 * m, 17.4 * m, a, ...q(-11, -14.4)], q(-9, -16, -9.5, -20, -6.5, -21)], 'z', 5); }).join('');
      const furrows = l => l.map(([x, y, r, a]) => { const q = place(x, y, a, r / 18); return way(q(-5, -16.5), [q(2, -12, 3.5, -4, .5, 4)], ''); }).join('');
      const heap = (l, t) => flat(peas(l), t[1]) + flat(peas(l, .89, -.72), t[0]) + line(furrows(l), t[1], 1.4);
      // the far half of the rim and the hollow, the heap, and before it the bowl with the near half of its rim
      return flat(oval(50, 55, 44, 13), BOWL[2]) + flat(oval(50, 55.8, 40, 10.6), BOWL[1]) + flat('M51 14L66 22 76 36 81 50 72 64 61 67H40L28 64 19 50 25 36 35 22Z', FAR[1]) + rows.map((l, i) => heap(l, i < 3 ? FAR : CHICK)).join('')
        + solid('M35 85L37 93C42 95 58 95 63 93L65 85Z', BOWL, { off: [-4, -1] }) + solid('M6 55A44 13 0 0 0 94 55C94 78 79 91 61 91H39C21 91 6 78 6 55Z', BOWL, { off: [-5, -5.6] }) + flat('M6 55A44 13 0 0 0 94 55H90A40 10.6 0 0 1 10 55Z', BOWL[2]) + glint('M12.8 66.5c1.6 4.5 3.9 8 7 10.7', 4.5, .4); } };
    A.rabarber = { face: [45, 24, .85], draw: () => {
      // The hollows in the edge of a leaf from its foot to its tip, how far along and how far out, and how far the wave after each swells
      const HOLES = [[0, .1, .12], [-.1, .78, .2], [.14, .97, .19], [.39, .87, .2], [.62, .6, .18], [.83, .29, .08]];
      const edge = (q, w, turn) => HOLES.map(([t, s, m], i) => { const [u, v] = HOLES[i + 1] || [1, 0], e = i && i < 5 ? HOLES[1 + (i + turn) % 4][2] * 1.15 : m; return [...q((t + u) / 2 + (i ? .015 : -.2), w * ((s + v) / 2 + e)), ...q(u, w * v)]; });
      // [one rib from where the stalk is cut to the tip of its leaf, where on it the leaf begins, half the leaf's width]
      const all = [[[5, 78, 48, 54, 52, 3], .55, 20], [[10.5, 86.5, 47, 57.5, 94, 13], .59, 17], [[17.8, 93.5, 50, 57, 97, 60], .56, 18]], W = 4.9;
      const blade = ([r, f, w], t, n = 0) => { const p = rib(r), q = (u, s) => p(f + (1 - f) * u, s); return solid(way(q(-.07, -w * .1), [...edge(q, -w, 4), ...back(q(-.07, w * .1), edge(q, w, 1))]), t, { off: [-3, -2.6] })
        + line([[-.02, -.03, .62], [0, .3, .72], [.24, .58, .52], [.46, .77, .3]].slice(n).map(([a, u, s]) => twig(q, a, u, -w * s) + twig(q, a, u + .02, w * s)).join(''), C.pink[0], 1.7); };
      // the stalk, round where it is cut, narrows into its leaf, and the light along it goes on as the midrib
      const stalk = ([r, f]) => { const q = rib(r), g = f + (1 - f) * .36, body = k => { const e = .3 * Math.sqrt((1 + k / W) / 2); return smooth(q, 1, [[0, -W, f * .2, 0, 1, e], [f * .7, -W * .96, f * .25, W * .1], [g, 0], [f * .7, k * .96, -f * .25, k * .1], [0, k, -f * .2, 0, e, 1]], 5); };
        return flat(body(W), STALK[1]) + flat(body(W * .35), STALK[0]) + flat(smooth(q, 1, [[.07, -W * .45], [f, -1.5, .2, 0], [.97, 0], [f, 1.5, -.2, 0]], 5), STALK[2])
          + flat(oval(r[0], r[1], W * .8, 1.6, Math.atan2(r[3] - r[1], r[2] - r[0]) * 180 / Math.PI + 90), CUT); };
      // the band goes over all three, from the outer edge of the first to that of the last
      const over = t => all.map(([r], i) => rib(r)(t + (i === 1 ? .03 : 0), (i - 1) * W)), [a, b, c] = over(.24), [h, , j] = over(.278), [d, e, g] = over(.315);
      return blade(all[1], 'deep', 2) + blade(all[2], 'leaf') + blade(all[0], 'leaf') + stalk(all[2]) + stalk(all[1]) + stalk(all[0]) + solid(way(a, [through(a, b, c), through(c, j, g), through(g, e, d), through(d, h, a)], 'z', 5), 'straw', { off: [-.8, -.8] }); } };
  }

  // ══ Fruits and beans ═════════════════════════════════════════════════════
  {
    // ── Tones that C has not ─────────────────────────────────────────────────
    const OLIVE = ['#a9b448', '#828f35', '#d5dc88'];     // a green olive: more yellow and duller than leaf, pale and lime
    const KIDNEY = ['#a62d3b', '#6f1a2b', '#dd7a7c'];    // a kidney bean: browner than beet, deeper than crimson
    const KIDNEY2 = ['#8b2233', '#571224', '#c0606a'];   // the same, further back in the heap
    const SOY = ['#74ba4b', '#4c9443', '#b8e48e'];       // a soya pod, and the green bean in front: between leaf and pale
    const JET = ['#3b3542', '#211d29', '#857d92'];       // a black bean: black, where dark is brown and night is blue

    // ── Helpers ──────────────────────────────────────────────────────────────
    const rad = a => a * Math.PI / 180, cos = a => Math.cos(rad(a)), sin = a => Math.sin(rad(a));
    /** o for solid(): the light still from the upper left, in something that put() turns. */
    const lit = (turn, x = -5, y = -4, more) => ({ off: [r1(x * cos(turn) + y * sin(turn)), r1(y * cos(turn) - x * sin(turn))], ...more });
    /** An outline moved, turned and scaled by its numbers. */
    const at = (d, x, y, turn = 0, k = 1) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, u, v) =>
      P(x + (u * cos(turn) - v * sin(turn)) * k, y + (u * sin(turn) + v * cos(turn)) * k));
    /** A smooth outline round a row of [x, y, half the thickness]. */
    function pod(row) {
      const n = row.length, L = [], R = [];
      row.forEach(([x, y, w], i) => {
        const a = row[Math.max(0, i - 1)], b = row[Math.min(n - 1, i + 1)], m = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const nx = -(b[1] - a[1]) / m * w, ny = (b[0] - a[0]) / m * w;
        L.push([x + nx, y + ny]); if (w > .5) R.unshift([x - nx, y - ny]);
      });
      const p = [...L, ...R], N = p.length, q = i => p[(i + N) % N];
      const to = (i, s) => P(q(i)[0] + s * (q(i + 1)[0] - q(i - 1)[0]) / 6, q(i)[1] + s * (q(i + 1)[1] - q(i - 1)[1]) / 6);
      let d = `M${P(...p[0])}C${to(0, 1)} ${to(1, -1)} ${P(...p[1])}`;
      for (let i = 2; i <= N; i++) d += `S${to(i, -1)} ${P(...q(i))}`;
      return d + 'Z';
    }
    /** Beans that do not lie on each other, the same way: [x, y, turn, k]; a and b are half their length and height.
        f: 1 leaves a thread of shadow all round, which parts beans in a heap; 1.3 none on the lit side, for those that lie free. */
    function beans(d, a, b, t, list, f = 1, s = .87) {
      const small = ([x, y, turn = 0, k = 1]) => {
        const u = -.78 * cos(turn) - .62 * sin(turn), v = .78 * sin(turn) - .62 * cos(turn), m = Math.hypot(a * u, b * v) / k;
        const g = (1 - s) * f / m, p = a * a * u * g, q = b * b * v * g;
        return at(d, x + p * cos(turn) - q * sin(turn), y + p * sin(turn) + q * cos(turn), turn, k * s);
      };
      return flat(list.map(w => at(d, ...w)).join(''), tone(t)[1]) + flat(list.map(small).join(''), tone(t)[0]);
    }
    /** What swells under a skin, in something turned: a crescent of shadow and a paler spot each. [x, y, r, where the crescent begins]. */
    function bulges(list, t, turn = 0, w = .55) {
      const on = (x, y, r, a) => P(x + r * cos(a - turn), y + r * sin(a - turn));
      return flat(list.map(([x, y, r, a = -30]) => `M${on(x, y, r, a)}A${r} ${r} 0 0 1 ${on(x, y, r, 115)}A${r1(r * 1.35)} ${r1(r * 1.35)} 0 0 0 ${on(x, y, r, a)}Z`).join(''), tone(t)[1])
        + flat(list.map(([x, y, r]) => oval(...on(x, y, r * .34, 218).split(' ').map(Number), r * .46, r * .32, -38 - turn)).join(''), tone(t)[2], ` opacity="${w}"`);
    }

    // ── Peppers ──────────────────────────────────────────────────────────────
    A.gulpaprika = { face: [50, 60, 1], draw: () =>
      put(flat('M-22 -28C-20 -43 22 -43 24 -28Z', C.yellow[1])
        + solid('M8 -28C14 -38 32 -39 39 -24C46 -7 39 16 31 31C27 39 18 41 11 36Z', 'yellow', lit(13, -6, -3))
        + solid('M-13 -24C-7 -34 18 -34 24 -19C29 0 26 22 18 36C13 45 -9 46 -15 38C-24 23 -24 0 -13 -24Z', 'yellow', lit(13, -4.5, -3))
        + solid('M-4 -27C-12 -39 -33 -38 -39 -24C-46 -7 -41 14 -34 29C-30 38 -21 42 -14 38C-24 20 -23 -6 -4 -27Z', 'yellow', lit(13, -4, -1.5))
        + solid('M-17 -28C-12 -33 -7 -32 -5 -35C-4 -41 -3 -46 1 -50C5 -54 14 -51 13 -47C8 -42 6 -38 7 -34C9 -32 14 -33 18 -28C13 -25 9 -26 6 -21C2 -18 -4 -18 -7 -21C-10 -26 -13 -24 -17 -28Z', 'leaf', lit(13, -2.5, -2))
        + glint('M-33 0C-35 -9 -34 -18 -30 -24', 5, .6), 48, 56, 13, .97) };
    A.gronpaprika = { face: [27, 51, .82], draw: () => {
      const pit = [C.pale[0], C.pale[1]];
      return put(solid('M-5 -24C-4 -33 -6 -38 -9 -44C-8 -49 2 -50 3 -47C5 -39 5 -32 6 -24Z', 'leaf', lit(-9, -3, -1))
          + solid('M2 -26C10 -35 27 -36 34 -24C41 -10 35 18 27 32C22 41 9 42 2 35C-5 42 -22 41 -27 32C-35 18 -41 -10 -34 -24C-27 -36 -6 -35 2 -26Z', 'deep', lit(-9, -6, -4, { inside: flat('M2 -27C12 -8 12 18 2 36C6 18 6 -8 2 -27Z', C.deep[1]) }))
          + glint('M-28 -4C-29 -12 -28 -18 -25 -22', 5), 39, 49, -9, .94)
        + put(solid('M-5 -22L-5 -37C-3 -39 3 -39 5 -37L5 -22Z', 'leaf', lit(9, -2, -1))
          + solid('M0 -24C7 -32 21 -32 26 -21C31 -8 26 12 20 24C16 32 5 33 0 28C-5 33 -16 32 -20 24C-26 12 -31 -8 -26 -21C-21 -32 -7 -32 0 -24Z', 'deep', lit(9, -2, -2))
          + flat('M0 -20C7 -28 19 -28 23 -19C27 -8 23 10 17 21C14 28 5 29 0 24C-5 29 -14 28 -17 21C-23 10 -27 -8 -23 -19C-19 -28 -7 -28 0 -20Z', C.lime[2])
          + solid('M-5 -14C-8 -23 -17 -23 -20 -16C-23 -6 -19 9 -14 18C-11 24 -5 23 -4 18C-3 6 -3 -4 -5 -14Z', pit, lit(9, 2, 2))
          + solid('M5 -14C8 -23 17 -23 20 -16C23 -6 19 9 14 18C11 24 5 23 4 18C3 6 3 -4 5 -14Z', pit, lit(9, 2, 2))
          + flat('M-8 -17C-4 -21 4 -21 8 -17C10 -10 5 -3 0 0C-5 -3 -10 -10 -8 -17Z', C.white[0])
          + dots([[-7, -13, 2], [-7, -7, 2], [-3, -2, 2], [3, -2, 2], [7, -7, 2], [7, -13, 2], [0, -9, 2]], C.straw[0]), 68, 65, 9, .94); } };

    // ── Courgette, avocado, pumpkin ──────────────────────────────────────────
    A.zucchini = { face: [59, 57, .75], draw: () => {
      const l = (x, y, more) => lit(-45, x, y, more);
      return put(solid('M-9 80C-7 86 -6 90 -9 96L0 101L9 96C6 90 7 86 9 80Z', 'pale', l(-3, -1, { inside: line('M-5 92L-3 84M5 92L3 84', C.pale[1], 1.4) }))
        + flat('M-9 96L-5 92L5 92L9 96L0 100Z', C.lime[2])
        + solid('M-15 0C-19 24 -19 56 -16 74C-14 82 -9 85 0 85C9 85 14 82 16 74C19 56 19 24 15 0C11 -7 -11 -7 -15 0Z', 'deep', l(-6, -3, { inside:
          line('M-9 6C-12 24 -12 54 -9 80M-3 2C-4 20 -4 54 -3 82M4 4C5 20 5 54 4 82M10 6C13 24 13 54 11 78', C.pale[0], 1.5, ' stroke-dasharray="0 6 1.5 11 0 4 0 9"') }))
        + glint('M-10.5 6C-12 10 -13 15 -13.2 19.5', 4)
        + flat('M-3 -14C-15 -22 -21 -33 -20 -46C-9 -42 -2 -34 0 -24C2 -34 9 -42 20 -46C21 -33 15 -22 3 -14Z', C.amber[0])
        + line('M-6 -22L-16 -38M6 -22L16 -38', C.amber[1], 1.6)
        + solid('M-7 0C-16 -4 -21 -11 -22 -19C-24 -25 -29 -29 -35 -31C-27 -36 -17 -34 -11 -27C-10 -36 -6 -43 0 -48C6 -43 10 -36 11 -27C17 -34 27 -36 35 -31C29 -29 24 -25 22 -19C21 -11 16 -4 7 0Z', 'yellow', l(-3, -2))
        + line('M0 -5L0 -39M-4 -5C-10 -13 -15 -23 -27 -30M4 -5C10 -13 15 -23 27 -30', C.amber[0], 1.8)
        + solid('M-12 -1C-9 -6 9 -6 12 -1C9 4 -9 4 -12 -1Z', 'pale', l(-1.5, -1)), 38, 39, -45, .78); } };
    A.avokado = { face: [37, 38, .85], draw: () => {
      const pear = 'M0 -46C10 -46 15 -38 17 -26C19 -14 31 -4 31 14C31 32 17 43 0 43C-17 43 -31 32 -31 14C-31 -4 -19 -14 -17 -26C-15 -38 -10 -46 0 -46Z';
      return line('M83 14l3 -6', C.wood[1], 5)
        + solid(at(pear, 67, 50, 24, .9), 'ink', { off: [-6, -4], inside: dots([[72, 20], [80, 26], [80, 38], [84, 52], [76, 60], [80, 70], [70, 82], [74, 74], [88, 34], [66, 24]].map(([x, y]) => [x, y, 1.3]), C.ink[2]) })
        + solid(at(pear, 37, 54, -6), 'ink', { off: [-2, -2] })
        + flat(at(pear, 37, 54, -6, .91), C.pale[0]) + flat(at(pear, 37.2, 54.4, -6, .82), C.lime[0]) + flat(at(pear, 37.4, 55, -6, .68), C.lime[2]) + flat(at(pear, 37.6, 55.6, -6, .56), C.yellow[2], ' opacity=".5"')
        + flat(oval(39, 71, 16.5), C.lime[1])
        + ball(39, 70.5, 15, 'brown', { off: [-4, -3.5] })
        + glint('M29 68c1-4 4-7 8-8', 4); } };
    A.pumpa = { face: [50, 64, 1.1], draw: () =>
      line('M42 14C36 23 28 29 20 27C12 24 13 13 21 13C27 14 27 21 22 21', C.leaf[0], 2.4)
      + line('M42 13C50 18 57 20 66 19', C.leaf[1], 4.5)
      + solid(at('M0 0C-5 -4 -4 -12 3 -16C5 -14 8 -13 10 -13C12 -16 16 -17 19 -16C19 -12 21 -9 24 -8C28 -8 31 -5 33 -1C30 1 28 4 26 8C25 11 22 14 19 15C16 14 13 13 11 13C8 15 5 15 2 14C-4 10 -4 4 0 0Z', 65, 19, -6), 'leaf', { off: [-2.5, -2.5], inside: line('M64 19L91 16M71 18L81 6M72 18L83 28', C.leaf[2], 1.6) })
      + solid('M50 37C54 31 66 29 72 34C84 32 96 45 96 63C96 81 86 93 74 93C68 98 56 98 50 95C44 98 32 98 26 93C14 93 4 81 4 63C4 45 16 32 28 34C34 29 46 31 50 37Z', 'orange', { off: [-6, -4], inside:
        flat('M29 34C11 44 11 83 27 94C15 81 16 45 29 34ZM43 34C28 45 27 85 42 97C32 83 33 47 43 34ZM57 34C72 45 73 85 58 97C67 83 66 47 57 34ZM71 34C89 44 89 83 73 94C84 81 83 45 71 34Z', C.orange[1]) })
      + glint('M20 59c0-7 3-12 6-15', 5.5)
      + solid('M40 39C43 31 42 23 37 15C39 10 47 8 50 11C54 20 55 30 60 39C54 43 46 43 40 39Z', 'deep', { off: [-3, -2], inside: line('M45 13C49 23 49 31 49 43', C.deep[2], 2) }) };
    A.chili = { face: [43, 74, .66], draw: () =>
      line('M74 15C74 10 78 7 84 7M18 25C16 17 18 11 23 8', C.leaf[1], 4.5)
      + solid(pod([[74, 20, 7], [73, 40, 9.5], [61, 62, 8.5], [40, 82, 5.5], [21, 91, 3], [5, 89, .3]]), 'crimson', { off: [-4, -2] })
      + solid('M65 24C64 17 69 13 74 13C80 13 84 18 83 24C81 28 79 25 77 27C75 29 73 29 71 27C69 25 67 28 65 24Z', 'leaf', { off: [-2, -1.5] })
      + solid(pod([[18, 30, 8], [22, 49, 11], [35, 68, 11.5], [55, 80, 10], [76, 81, 6], [96, 66, .3]]), 'red', { off: [-4, -3.5] })
      + glint('M17 44C18 52 22 59 27 65M69 30C69 39 66 45 62 51', 3.4)
      + solid('M8 35C7 27 12 22 18 22C25 22 29 27 28 34C26 38 24 35 21 38C19 40 17 40 15 38C12 36 10 39 8 35Z', 'leaf', { off: [-2, -2] }) };
    A.oliver = { face: [50, 76, .75], draw: () =>
      [[56, 14, 18, 13, 10, 'sage'], [55, 16, 94, 21, 10, 'ink'], [51, 31, 7, 41, 11, 'ink'], [51, 31, 94, 43, 11, 'sage']].map(l => leaf(...l)).join('')
      + line('M63 4C54 16 50 32 50 60M51.5 35C43 39 36 44 32 50M51.5 35C58 38 65 43 69 50', C.brown[0], 3)
      + solid(oval(30, 63, 14, 17, 12), OLIVE, { off: [-3.5, -3] })
      + solid(oval(71, 64, 14, 17, -12), 'plum', { off: [-3.5, -3] })
      + solid(oval(50, 76, 16.5, 20, 0), OLIVE, { off: [-4, -3.5] })
      + glint('M21 61c0-4 2-7 4-9M66 58c1-3 2-4 4-5M39 72c0-5 2-8 4-10', 3.6) };

    // ── Pods ─────────────────────────────────────────────────────────────────
    A.edamame = { face: [52, 31, .62], draw: () => {
      const three = 'M-43 1C-42 -18 -16 -19 -13 -9C-9 -20 12 -20 16 -9C21 -17 33 -14 48 -6C40 13 22 17 16 9C12 20 -9 20 -13 9C-16 19 -42 18 -43 1Z';
      const down = flat(three, 'none', ` stroke="${SOY[0]}" stroke-width="3" stroke-dasharray=".5 1.2 .7 1.7 .5 .9 .6 1.5 .8 1.1"`);
      const one = (x, y, turn, inside, more = '') => put(line('M-42 0C-46 0 -49 -2 -50 -6', SOY[1], 3.6) + down + solid(three, SOY, lit(turn, -2, -2.5, { inside })) + more, x, y, turn, .96);
      return one(51, 31, -10, bulges([[-29, -1, 17], [0, -1, 18], [28, -2, 14.5, 25]], SOY, -10, .75))
        + one(51, 71, 12, flat('M-38 0C-34 -11 -22 -11 -13 -6C-6 -12 8 -13 16 -6C22 -11 32 -10 41 -5C35 7 23 9 16 6C8 11 -6 11 -13 6C-22 11 -35 9 -38 0Z', SOY[1]),
          solid(oval(-26, 0, 10.5, 9), 'lime', lit(12, -2.5, -2)) + solid(oval(1, 0, 12, 10), 'lime', lit(12, -2.5, -2)) + solid(oval(27, -1, 10, 8.5), 'lime', lit(12, -2.5, -2))); } };
    A.bondbonor = { face: [49, 60.5, .62], draw: () => {
      const l = (x, y) => lit(-18, x, y), broad = 'M-12 0C-12 -12 3 -11 8 -8C14 -4 13 9 1 9.5C-8 10 -12 6 -12 0Z';
      const eyes = list => line(list.map(([x, y, t = 0, k = 1]) => at('M-9.5 -5C-10.5 -2 -10.5 1 -9 4', x, y, t, k)).join(''), C.leaf[1], 1.8);
      const row = [[-31, -4, -8, .9], [-11, -5, 6, .98], [10, -5, -4, .98], [30, -6, 8, .86]], loose = [[86, 76, 24, .92], [64, 88, -16, .96]];
      return put(line('M-46 5C-51 6 -54 9 -55 14', C.leaf[1], 5.5)
          + solid('M-48 3C-49 -9 -40 -19 -28 -21C-10 -24 12 -25 30 -22C40 -20 47 -15 51 -12C53 -13 55 -15 56 -18C58 7 40 25 4 26C-10 27 -20 27 -29 25C-41 22 -47 14 -48 3Z', 'leaf', l(-4, -4))
          + solid('M-43 -1C-42 -10 -36 -15 -26 -17C-8 -20 12 -21 28 -18C38 -16 44 -11 47 -7C43 5 28 10 2 10C-10 10 -18 10 -27 9C-37 8 -42 5 -43 -1Z', C.white, { ...l(1, 1), inside: flat(row.map(([x, y, , k]) => oval(x - 1.5, y - 1, 14 * k, 12 * k)).join(''), C.white[1]) })
          + beans(broad, 12, 9.5, 'lime', row) + eyes(row), 50, 45, -18, .96)
        + beans(broad, 12, 9.5, 'lime', loose, 1.3) + eyes(loose); } };

    // ── Dried beans: a heap, a spoon, a bowl, a sack ─────────────────────────
    const kidney = 'M0 -5C7 -9 17 -8 16 2C15 12 -15 12 -16 2C-17 -8 -7 -9 0 -5Z';
    const egg = 'M0 -7.2C5.5 -9.6 14 -9.8 14 0C14 12 -14 12 -14 0C-14 -9.8 -5.5 -9.6 0 -7.2Z';
    /** The scar where a bean sat in its pod: v below (above) the middle of each. */
    const scars = (list, v, rx, ry, c) => flat(list.map(([x, y, t = 0, k = 1]) => oval(x - v * sin(t) * k, y + v * cos(t) * k, rx * k, ry * k, t)).join(''), c);
    A.kidneybonor = { face: [50, 77, .85], draw: () => {
      const b = (t, list) => beans(kidney, 16, 9, t, list), top = [[36, 31, -18], [66, 30, 16]], big = [50, 76, 0, 1.28],
        back = [[20, 48, -34], [51, 44, 4], [82, 49, 32]], sides = [[14, 68, -44, .9], [87, 69, 46, .9]], front = [[34, 58, -10, 1.02], [68, 58, 14, 1.02]], foot = [[22, 80, 10, 1.04], [80, 80, -12, 1.04]];
      return flat('M34 30L68 29L84 60L86 80L14 80L16 56Z', KIDNEY2[1])
        + b(KIDNEY2, top) + b(KIDNEY2, back) + b(KIDNEY2, sides) + b(KIDNEY, front) + b(KIDNEY, foot) + b(KIDNEY, [big])
        + scars([...top, back[1], ...front, ...foot, big], -2.8, 2.8, 1.2, C.white[1])
        + glint('M23 56l4 -2M57 53l4 1M11 76l4 0M35 72l3 -2M25 31l4 -2', 2.8, .45); } };
    A.svartabonor = { face: [50, 72, 1], draw: () => {
      const b = list => beans(egg, 14, 9, JET, list, 1.15), back = [[31, 29, -26, .74], [51, 23, 6, .74], [70, 29, 28, .74]],
        mid = [[42, 36, -8, .74], [62, 37, 20, .74], [20, 40, 14, .74], [80, 41, -16, .74]], front = [[31, 47, 8, .74], [52, 49, -8, .74], [71, 46, 8, .74]];
      return solid('M32 82L35 91C40 93 60 93 65 91L68 82Z', 'white', { off: [-5, -1] })
        + flat(oval(50, 40, 45, 18), C.white[0]) + flat(oval(50, 41, 40, 14.5), C.white[1])
        + b(back) + b(mid) + b(front) + scars([...back, ...mid.slice(0, 2), ...front], -4, 2.8, 1.3, C.white[0])
        + solid('M5 41C16 61 84 61 95 41C95 66 83 88 62 88L38 88C17 88 5 66 5 41Z', 'white', { off: [-6, -4], inside: flat('M4 40L20 54V62H4Z', C.white[0]) + line('M5 50C26 69 74 69 95 50', C.sky[0], 3.6) }); } };
  }

  // ══ More fruits and beans ════════════════════════════════════════════════
  {
    // ── Tones that C has not ─────────────────────────────────────────────────
    const POD = ['#74ba4b', '#4c9443', '#b8e48e'];       // a green bean in the light, a pea's calyx: between leaf and pale (SOY in frukt.js)
    const SEEN = '#8ac861';                              // the seeds that show faintly through a green bean
    const PEA = ['#a6d863', '#6fa843'];                  // a shelled pea: fresher than pale
    const SNAP = ['#93cb5d', '#64a145', '#bfe58a'];      // a sugar snap's skin: a little deeper than pale, so that the peas under it shine through
    const SNAP2 = ['#80ba52', '#568f41', '#aad877'];     // the one that lies behind it
    const CHESTNUT = ['#b96b37', '#8d451f', '#e6a673'];  // a brown bean: between rust and brown, and light enough to be seen on soil
    const NAVY = ['#fdf8ea', '#c5ad7c'];                 // a white bean: white, with a shadow deep enough for the pale tile
    const SEED = '#fbfdec';                              // the seeds in a slice of cucumber

    // ── Helpers ──────────────────────────────────────────────────────────────
    const rad = a => a * Math.PI / 180, cos = a => Math.cos(rad(a)), sin = a => Math.sin(rad(a));
    /** Numbers in a row, as short as they can be written. */
    const short = a => a.map(v => String(r1(v) || 0).replace(/^(-?)0\./, '$1.')).reduce((s, v) => s + (s && v[0] !== '-' ? ' ' : '') + v, '');
    /** A closed path through absolute points, the first and then three for each cubic curve, written in steps; the long handles need no decimals. */
    function curve(p) {
      let [x, y] = p[0].map(r1), n = []; const d = `M${short([x, y])}c`, far = v => (Math.abs(v) > 9 ? Math.round(v) : v);
      for (let i = 1; i < p.length; i += 3) { for (const a of p.slice(i, i + 2)) n.push(far(a[0] - x), far(a[1] - y)); const [ex, ey] = p[i + 2].map(r1); n.push(ex - x, ey - y); [x, y] = [ex, ey]; }
      return d + short(n) + 'z';
    }
    /** A smooth closed curve through [x, y, how long its handles are], in steps. */
    function through(p) {
      const N = p.length, q = i => p[(i + N) % N], to = (i, k) => [0, 1].map(j => q(i)[j] + k * (q(i)[2] || 1) * (q(i + 1)[j] - q(i - 1)[j]) / 6);
      let [x, y] = p[0].slice(0, 2).map(r1), d = `M${short([x, y])}`;
      for (let i = 1; i <= N; i++) {
        const [ex, ey] = q(i).slice(0, 2).map(r1), a = to(i - 1, 1), b = to(i, -1);
        d += (i > 1 ? 's' : 'c') + short([...(i > 1 ? [] : [a[0] - x, a[1] - y]), b[0] - x, b[1] - y, ex - x, ey - y]); x = ex; y = ey;
      }
      return d + 'z';
    }
    /** A bent line to build along, from the eight numbers of a cubic curve: (t, s) is t of the way, and s to the right of it as one goes. */
    const axis = (a, b, c, d, e, f, g, h) => (t, s = 0) => {
      const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t], l = [u * u, 2 * u * t, t * t];
      const dx = l[0] * (c - a) + l[1] * (e - c) + l[2] * (g - e), dy = l[0] * (d - b) + l[1] * (f - d) + l[2] * (h - f), m = Math.hypot(dx, dy) || 1;
      return [k[0] * a + k[1] * c + k[2] * e + k[3] * g - dy / m * s, k[0] * b + k[1] * d + k[2] * f + k[3] * h + dx / m * s];
    };
    /** An ellipse in steps. Its radii are only a proportion, so that both halves fit the same two points whatever is rounded. */
    function round(x, y, rx, ry = rx, turn = 0) {
      const a = r1(rx * cos(turn)), b = r1(rx * sin(turn)), k = `1 ${String(Math.round(ry / rx * 100) / 100).replace(/^0/, '')} ${Math.round(turn)} 1 1`;
      return `M${short([x - a, y - b])}a${k} ${short([2 * a, 2 * b])} ${k} ${short([-2 * a, -2 * b])}z`;
    }
    /** Beans, each a short bent stroke with round ends: [x, y, how far it is turned, 1: it shows its back, and is bent less]. Those of one list do not touch each other. k: how large. */
    const scatter = (l, t, k = 1) => { const d = l.map(([x, y, a, back]) => { const u = 4.1 * k * cos(a), v = 4.1 * k * sin(a), b = (back ? .8 : 2.1) * k; return `M${short([x - u, y - v])}q${short([u - b * sin(a), v + b * cos(a), 2 * u, 2 * v])}`; }).join('');
      return line(d, t[1], r1(11.6 * k)) + line(d, t[0], r1(11.6 * k - 2), ` transform="translate(${r1(-.65 * k)} ${r1(-.55 * k)})"`); };
    /** The mark each of them has in its hollow, where it sat in the pod. */
    const scars = (l, colour, w = 1.4, k = 1) => line(l.filter(b => !b[3]).map(([x, y, v]) => `M${short([x - .6 + 2.2 * k * sin(v) - .5 * cos(v), y - .5 - 2.2 * k * cos(v) - .5 * sin(v)])}l${short([cos(v), sin(v)])}`).join(''), colour, w);

    // ── Peas in an open pod ──────────────────────────────────────────────────
    A.arter = { face: [58, 74.7, .72], draw: () => {
      const peas = [[29.6, 45.6, 5], [38, 54.4, 7.1], [51.4, 61.4, 8.4], [67.6, 61.8, 8.2], [80.6, 57.4, 6.1], [89.3, 52.9, 3.7], [13, 77, 8.4], [28.5, 90.5, 7.6], [89.5, 88.5, 7.8]];
      // the edge of the half in front, from the beak back to the stalk; the half behind meets it at both ends
      const lip = 'C95.5 46.5 93 49.5 90.5 53.5C84 63 73 68.6 60 68.5C38 68 23 50 18 32', stalk = 'M16 27C16 19 13 12 7 8';
      // the tendril: over to the right, and then round and round, closer and thinner
      const wind = [[15, 14.5], [28, 7.2], [42.5, 3.4], ...Array.from({ length: 13 }, (_, i) => [60.5 + 17 * .86 ** i * cos(40 * i - 100), 20 + 17 * .86 ** i * sin(40 * i - 100)])];
      const side = k => wind.map(([x, y], i) => { const [a, b] = wind[i - 1] || [x, y], [c, d] = wind[i + 1] || [x, y], w = k * (1.5 - i * .07) / Math.hypot(c - a, d - b); return [x + (b - d) * w, y + (c - a) * w, 1.1]; });
      return flat(through([...side(1), ...side(-1).reverse()]), POD[0]) + line(stalk, POD[1], 5.4) + line(stalk, POD[0], 3.2, ' transform="translate(-1.1 -.2)"')
        + flat('M98.5 45.5C88 51.5 74 55 60 51.5C45 47.5 31 36 20 25L12 34C22 54 38 71 60 71C80 71 92 60 98.5 45.5Z', C.leaf[0]) + flat('M95.5 48C86 54 73 58 59.5 54.8C44 51 30 39.5 19 28L13 36C22 54 38 71 60 71C78 71 89 62 95.5 48Z', C.deep[1])
        + flat(peas.map(p => round(...p)).join(''), PEA[1]) + flat(peas.map(([x, y, r]) => round(x - r * .12, y - r * .09, r * .85)).join(''), PEA[0])
        + glint(peas.map(([x, y, r]) => `M${short([x - r * .52, y - r * .08])}q${short([r * .04, -r * .34, r * .38, -r * .42])}`).join(''), 2.2, .75)
        + flat('M9.5 31C10 52 22.5 71 40 79.8C55 87 71.5 86 81.5 77.5C89.5 70.5 93.5 61.5 95 53C95.5 50 96.7 47.5 98.5 45.5' + lip + 'Z', C.leaf[1]) + flat('M9.5 31C10 52 21.5 69 37 76.4C51 83 67 82 77.5 73.5C85.5 66.5 90 58 92.5 51.5C94 48.5 96 46.5 98.5 45.5' + lip + 'Z', C.leaf[0])
        + flat('M98.5 45.5' + lip + 'C22.5 51.5 37 70.3 60 70.4C74.5 70.5 86 64.5 92.3 54.7C94 51.5 96 47.5 98.5 45.5Z', C.leaf[2])
        + flat('M9.3 33Q8.5 22 18 20.5Q28 21 34 39Q29.5 34.5 25 34.5Q25 41 21.5 48Q19.5 40 16 35.5Q15 39 12.8 42.5Q10 38 9.3 33Z', POD[0]) + flat('M19 20.6Q28 21.5 34 39Q29.5 34.5 25 34.5Q25 41 21.5 48Q22.5 40 22 32.5Q26 31 30 33.5Q26 25 19 20.6Z', POD[1]); } };

    // ── The red pepper, from a little above: four shoulders round the hollow ─
    A.rodpaprika = { face: [42, 71, .95], draw: () => {
      const front = 'M43 37C33 33 20 41 18 56C16 70 22 84 30 92C36 98 52 100 60 95C68 90 68 78 65 68C61 56 53 47 49 39C47 37.5 45 37 43 37Z', right = 'M47 38C50 28 60 24 70 27C82 30 90 42 90 57C90 71 85 82 78 88C73 92 64 91 60 86L52 60Z';
      // the shadow a lobe throws on the one behind it
      const on = (d, x, y) => ({ inside: flat(d, C.red[1], ` transform="translate(${x} ${y})"`) });
      return solid('M44 26C43 19 49 14 57 14C67 14 75.5 20 77 33L50 46Z', 'red', { off: [-4, -3], ...on(right, -.8, -2.6) })
        + solid('M46 28C40 20 27 20 19 27C10 35 8 49 11.5 61C13.5 69 18 77 23 79L46 60Z', 'red', { off: [-4, -3], ...on(front, -2.6, -1) })
        + solid(right, 'red', on(front, 2, -1.5)) + solid(front, 'red')
        + flat('M28 35.5C28 29 38 26 46 26.5C54 26 62 29 62.5 34C62 40 55 44.5 46 45C36 45 28 42 28 35.5Z', C.red[1])
        + solid('M30 33C34 30 38 31.5 40 28.5C41.5 22 38 15.6 32.9 9.8L41.1 3.4C46.5 10 49.5 17 50.5 24C51.5 28.5 57 28.5 61 31C58 33 57 35 57.5 38.5C53.5 37.5 50 39 47 43C44 39.5 40 38 35 40C35.5 37 33.3 35.8 30 33Z', 'leaf', { off: [-2.5, -2] })
        + flat(round(37, 6.6, 5.2, 2.9, -38), C.pale[0]) + glint('M24.5 62C24 55 26.5 49.5 31 46', 5, .6); } };

    // ── The cucumber ─────────────────────────────────────────────────────────
    A.gurka = { face: [50.5, 42, .7], draw: () => {
      // what one sees where it is cut: three chambers of seeds, each seed a drop that points inwards, and pale walls between them; r: half the cucumber's thickness
      const cut = (u, v, r, g) => { const p = (a, s, t) => [u + s * r * cos(a) - t * r * sin(a), v + s * r * sin(a) + t * r * cos(a)];
        const seed = a => { const [x0, y0] = p(a, .24, 0).map(r1), to = (...q) => q.flatMap(([i, j]) => [i - x0, j - y0]), [x1, y1] = p(a, .53, 0).map(r1); return `M${short([x0, y0])}c${short(to(p(a, .34, .1), p(a, .53, .1), [x1, y1]))}s${short([...p(a, .34, -.1), x0, y0].map((n, i) => n - (i % 2 ? y1 : x1)))}z`; };
        return flat(round(u, v, r - 2.4), C.lime[2]) + flat(round(u, v, r * .63), C.lime[0])
          + line([60, 180, 300].map(a => `M${short([u, v])}l${short([r * .64 * cos(a + g), r * .64 * sin(a + g)])}`).join(''), C.lime[2], r1(r * .09)) + flat([-27, 0, 27, 93, 120, 147, 213, 240, 267].map(a => seed(a + g)).join(''), SEED); };
      const slice = (x, y, r, g) => flat(round(x, y, r), C.deep[1]) + flat(round(x - .8, y - .8, r - 1), C.deep[0]) + cut(x - .8, y - .8, r, g);
      const stripe = ([x0, y0, cx, cy, x1, y1]) => `M${P(x0, y0)}Q${P(cx, cy - 1.9)} ${P(x1, y1)}Q${P(cx, cy + 1.9)} ${P(x0, y0)}Z`;
      return put(flat('M90 -7.4C95 -5.6 97 -5.4 102 -6.6Q103.6 -3.6 102.8 -.4C98 -.6 95 .2 90 2.6Z', C.pale[1]) + flat(round(102.4, -3.5, 3.1, 1.3, 82), C.pale[0])
        + flat('M0 -12.5A7 12.5 0 0 0 0 12.5C24 12.5 48 12.5 68 9.5C80 7.8 85 3.6 91 2.4C96.5 1.2 97 -6 91.5 -7.8C86 -9.4 80 -14 68 -14.5C48 -15.3 24 -12.5 0 -12.5Z', C.deep[1])
        + flat('M0 -12.5A7 12.5 0 0 0 -5.5 7.7L0 6.4C24 6.8 48 6.4 67 3.7C79 1.9 85 -.6 90.5 -1.6C93 -2.1 94.3 -3.6 94.5 -5.6C93.8 -6.8 92.8 -7.4 91.5 -7.8C86 -9.4 80 -14 68 -14.5C48 -15.3 24 -12.5 0 -12.5Z', C.deep[0])
        + flat([[4, -5.2, 46, -10.4, 84, -6.8], [7, -.4, 46, -4.8, 86, -4.3], [4, 4.2, 40, 2.2, 78, -.8]].map(stripe).join(''), C.leaf[0]) + glint('M14 -9.4C24 -10 34 -11.2 44 -11.7', 2.6, .4)
        + `<g transform="translate(-.3 0) scale(.53 1)">${cut(0, 0, 13.3, 16)}</g>`, 15.5, 72, -39)
        + slice(81, 66, 14.4, 12) + slice(60.5, 80, 16.4, -8); } };

    // ── Sweet corn ───────────────────────────────────────────────────────────
    /**
     * The kernels of a cob whose foot is at (0, 0) and which stands upwards, seen a little from above. Seven rows of them
     * face us; along each they lie on the skin of the cob, so that they draw together at its sides and grow small at its tip.
     * In short strokes with round ends: { how thick: a path }, and the glints of those that face the light.
     */
    function kernels(high, wide, top, step) {
      const out = {}, N = 300, p = []; let s = 0, shine = '';
      for (let i = 0; i <= N; i++) { const t = i / N * Math.PI / 2, q = [wide * Math.sin(t), top * (1 - Math.cos(t))]; if (i) s += Math.hypot(q[0] - p[i - 1][1], q[1] - p[i - 1][2]); p.push([s, ...q]); }
      const skin = u => u >= s ? [0, wide, top + u - s] : p.find(q => q[0] >= u);
      for (let c = -3; c <= 3; c++) for (let j = 0, u = c % 2 ? .4 : 2.1; j < 14; j++) {
        // from where it begins to where it ends along the row; then its middle, how wide and how high it is seen, and how it leans
        const [, r0, y0] = skin(u), st = step * (.42 + .58 * Math.min(1, r0 / wide + .12)), [, r1, y1] = skin(u += st), r = (r0 + r1) / 2, v = c * 25.7, e = sin(v - 12.85), f = sin(v + 12.85);
        const x = r * (e + f) / 2, z = (y0 + y1) / 2 - high + 3.6 * cos(v) * r / wide, w = r * (f - e) - .7, h = Math.min(st, y1 - y0 + .22 * st) - .7, lean = (r1 - r0) * (e + f) / 2 / (y1 - y0);
        if (r < 4 || w < .7 || z > -5 - 1.45 * Math.abs(x)) continue;
        const k = [6, 4.8, 3.5, 2.2].find(q => q <= Math.min(w, h) + .5) || 1.4, l = Math.max(.1, Math.max(w, h) - k);
        out[k] = (out[k] || '') + (w > h ? `M${short([x - l / 2, z])}h${short([l])}` : `M${short([x - lean * l / 2, z - l / 2])}${Math.abs(lean * l) < .15 ? 'v' + short([l]) : 'l' + short([lean * l, l])}`);
        if (c > -3 && c < 1 && r > 9) shine += `M${short([x - w * .22 - lean * h * .22, z - h * .22])}h${short([w * .28])}`;
      }
      return [out, shine];
    }
    A.majs = { face: [52.4, 42, .9], draw: () => {
      const [K, shine] = kernels(82, 17.5, 28, 6.8);
      return line('M50 13C48 6 43.5 3.5 39.5 5.5C36 7.5 36.5 11 32 12M50 13C47 8.5 43.5 8 41 10.5C39 12.5 39 16 36 17.5M50.5 13C50 7 46.5 3.5 43 2.5M51 13C50 6 53 2 58.5 2.5C65 3.5 65 9 70.5 9.5M51 13C52 7.5 56 5 60.5 6.5C65.5 8.5 64 13 69 14.5M52 13C54 9.5 58.5 9 62 12C64.5 14.5 64 18 67.5 19.5M51 13C50 7 50.5 4 53 1.5M51 13C49.5 8 48.5 5.5 48 1.5', C.straw[1], 1)
        + flat('M62 88C80 76 89 50 85 24C73 36 66 52 62 70ZM38 80C27 68 20 48 22 28C31 36 37 50 38 64Z', C.deep[0])
        + put(flat('M-17.5 -54C-17.5 -70 -9.5 -82 0 -82S17.5 -70 17.5 -54V-27L9 -2H-9L-17.5 -27Z', C.amber[0]) + Object.keys(K).map(w => line(K[w], C.yellow[0], +w)).join('') + line(shine, C.yellow[2], 1.6)
          + flat('M5.5 -80.6C12.4 -77 17.5 -66.8 17.5 -54V-27L9 -2H3C14 -32 17 -64 5.5 -80.6Z', C.amber[1], ' opacity=".45"'), 50, 94, 3)
        + flat('M46 93L46.5 98.5Q51 99.5 55.5 98.5L56 93Z', C.pale[1])
        + flat('M50 96C68 97 82 85 87 69C89.6 60.7 92 52 97 45C85 45 75 52 69 62C61 73 56 84 51 93Z', C.leaf[1]) + flat('M51 93C56 84 61 73 69 62C75 52 85 45 97 45C89 50 86.5 57 84 66C79 82 67 92 51 93Z', C.leaf[0])
        + flat('M52 97C32 97 18 82 15 63C13.4 53 12 45 8 38C20 42 29 51 35 62C41 73 48 83 55 91C56 95 55 97 52 97Z', C.leaf[1]) + flat('M8 38C12 45 13.4 53 15 63C18 81 30 94 49 94Q54.5 94 51.5 90C45 81.5 38 71.5 32.5 61.5C26.5 51 19 43.5 8 38Z', C.leaf[0])
        + line('M50 91C36 76 25 59 13 44M48 91.5C35 85 23 73 18.5 57M57 90C65 73 76 58 91 48.5M60 90C71 83 79 72 84 60', C.leaf[2], 1.4); } };

    // ── Haricots verts ───────────────────────────────────────────────────────
    A.gronabonor = { face: [61.5, 35.9, .7], draw: () => {
      // the bundle in a frame laid along it, its stalk ends to the right, turned and moved as a whole
      const T = -46, W = 4.8, on = (x, y) => [46 + x * cos(T) - y * sin(T), 52.4 + x * sin(T) + y * cos(T)], p = (...n) => n.flatMap((v, i) => i % 2 ? [] : P(...on(v, n[i + 1]))).join(' ');
      // [where the stalk is, where the tip is, how far to the side the tip bends, how long the stalk is and how far it bends]; the string draws them all together in the middle
      const bean = ([x1, y1, x0, y0]) => axis(...on(x1, y1), ...on(x1 * .6 + x0 * .4, y1 * .4), ...on(x1 * .4 + x0 * .6, y0 * .4), ...on(x0, y0));
      // the same with its thickness: [the line it follows, how far its tip bends, where it begins to narrow, how thick]
      const at = ([q, h, , w = W], t, r, k = 0, b = 0) => { const s = r * w + b * h, o = q(t, s), a = q(t - .01, s), c = q(t + .01, s); return [0, 1].map(i => o[i] + (c[i] - a[i]) * 50 * k); };
      // one side of it, from its stalk to where it narrows; r: how far out, e: how far in from the ends
      const side = (b, r, e, m = b[2] || .86) => [at(b, e, 0), at(b, e, r * 1.3), at(b, m, r, .36 - m), at(b, m, r)];
      const tip = (b, r, m = b[2] || .86) => [at(b, m, r, .6 - .6 * m), at(b, 1 - (1 - m) * .27, r * .15, 0, .2)];
      const beans = (l, t) => [[1, -1, 0, 1], [1.02, -.46, .004, 0]].map(([u, v, e, i]) => flat(l.map(b => curve([...side(b, u, e), ...tip(b, u), at(b, 1 - e * .7, 0, 0, 1), ...tip(b, v).reverse(), ...side(b, v, e).reverse()])).join(''), tone(t)[i])).join('');
      // the seeds, faintly, along the middle of the lit side
      const seeds = (l, m) => l.flatMap(b => m.map(t => { const [x, y, u, v] = [t, t + .015].flatMap(t => { const [c, d] = [1.02, -.46].map(r => axis(...side(b, r, .004).flat())(t)); return [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2]; }); return `M${short([x, y])}l${short([u - x, v - y])}`; })).join('');
      const deep = [[46, -16.5, -43, -13, 2, 4, 1], [42, 17, -45, 14, -2, 6, -1]], leaf = [[38.5, -25, -40.5, -19.5, 3, 5.4, 1.8], [47, 8, -48, 7, -2, 4.5, 1]], pod = [[49, -8, -47, -6.5, 2, 5, -1.5], [37, 25, -41, 21, -3, 5, 1.5]];
      const [D, L, S] = [deep, leaf, pod].map(l => l.map(b => [bean(b), b[4]])), loose = [[axis(95, 62, 94, 82, 75, 96, 48, 94), 2.5, .78, 4.3]], K = p(-2.4, 1.5), five = [.43, .52, .6, .89, .945];
      return line([...deep, ...leaf, ...pod].map(([x, y, , , , l, b]) => { const k = y / x * .8, [u, v] = on(x - 2, y - 2 * k), [s, t] = on(x + l * .6, y + l * k * .6), [e, f] = on(x + l, y + l * k + b); return `M${short([u, v])}Q${short([s, t, e, f])}`; }).join('') + 'M95 64Q95 59 97.5 56.5', C.pale[1], 2)
        + beans(D, 'deep') + beans(L, 'leaf') + line(seeds(L, five), '#69b456', 3.6) + beans([...S, ...loose], POD) + line(seeds(S, five) + seeds(loose, [.44, .56, .67, .77]), SEEN, 3.6)
        + solid(`M${p(3.2, -18)}Q${p(-1.6, 0, 3.2, 17.6)}L${p(-3.8, 17.6)}Q${p(-8.6, 0, -3.8, -18)}Z`, 'straw', { off: [-.6, -1.4], inside: line(`M${p(1, -19)}Q${p(-3.8, 0, 1, 19)}M${p(-1.4, -19)}Q${p(-6.2, 0, -1.4, 19)}`, C.straw[1], .9) })
        + line(`M${K}C${p(4, 5, 6, 9, 5, 14)}M${K}C${p(-8, 4, -10, 8, -13, 10)}`, C.straw[1], 2)
        + line(`M${K}C${p(7, -2, 14, -6, 12, 1)}C${p(10, 6.5, 3, 5.5)} ${K}C${p(-8, -3, -15.6, -7, -14.6, -.5)}C${p(-13.9, 4, -8, 4.5)} ${K}`, C.straw[0], 2) + flat(round(...on(-2.4, 1.5), 2.4), C.straw[1]); } };

    // ── Brown beans in a sack ────────────────────────────────────────────────
    A.brunabonor = { face: [45, 75, 1], draw: () => {
      const heap = [[[40, 17, -20], [62, 26.5, 34], [40, 34.5, 8, 1], [61.5, 43, -10]], [[55, 17.5, 16, 1], [32, 26, -36, 1], [54.5, 35, -6], [32, 43.5, 12]], [[47.5, 25.5, 6], [25, 36, -40], [69, 36, 44, 1], [47, 43.5, -8, 1]]], loose = [[73.2, 92.5, -8], [89.2, 92.3, 8, 1], [13, 92, 14]], sack = [C.tan[2], C.tan[0]];
      return flat('M22 42C24 28 34 14 47 13C57 13.5 66 26 72 42C64 54 30 54 22 42Z', '#74361a') + heap.map(l => scatter(l, CHESTNUT, .87)).join('')
        + flat('M17 46C12 56 5.5 69 7 83C8 92 14 94.5 23 95C38 96 56 96 68 95C77 94.5 83 92 84 84C85.5 70 80 57 75 46C62 55 31 55 17 46Z', sack[1]) + flat('M17 46C11.7 56 5.2 69 6.7 82.5C7.2 87 9 91 19 91C33 92 50 92 62 91C71 90.5 77.5 88 78.5 79C79.5 67 75 55 70 46C60 55 31 55 17 46Z', sack[0])
        + flat('M25 52Q22 63 18 72Q25.5 65 28.5 52ZM35 53Q35 62 32.5 69Q37.5 63 38 53ZM67 52Q69 63 72.5 71Q69.5 60 69.5 51Z', sack[1])
        + flat('M10 40.5C10 49.5 25 57 46 57C67 57 81.5 49 81.5 40C81.5 34 76 33.5 74 37.5C70 44 58 48 46 48C34 48 22.5 44 18.5 37.5C16.5 33.5 10 34.5 10 40.5Z', sack[1]) + flat('M9.7 40.5C10 48 25 54.8 45 54.8C63 54.8 78 48 79.4 39.5C79.5 36.5 78 34.8 76 34.8C75 35.2 74.5 36.5 74 37.5C70 44 58 48 46 48C34 48 22.5 44 18.5 37.5C16.5 33.5 9.5 34 9.7 40.5Z', sack[0])
        + scatter(loose, CHESTNUT, .87) + scars([...heap.flat(), ...loose], C.straw[2], 1.5, .87)
        // a shine on those that show their backs
        + line([...heap.flat(), ...loose].filter(b => b[3]).map(([x, y]) => `M${short([x - 3.6, y - .8])}q.3-1.6 2.1-2.1`).join(''), CHESTNUT[2], 1.5); } };

    // ── White beans in a wooden spoon ────────────────────────────────────────
    A.vitabonor = { face: [73.1, 84.4, .6], draw: () => {
      // seen from above, so that any may lie on any other: the deepest are in the shade of the rest
      const under = [[47.5, 44, -15, 1], [28.5, 59.5, 12, 1]], front = [[73, 83.5, -6]];
      const heap = [[[27, 35, -40], [58, 45, 58], [27.5, 69, 22, 1]], [[45.8, 31.5, 10, 1], [17.5, 53, -72], [48.5, 64.5, -44, 1], [87.6, 75.6, -34, 1]], [[34.8, 46.5, -12], [44.5, 88.8, 10]], [[40.5, 57, 16]]];
      return solid('M7 42C14 29 28 21.5 43 22C52 22.3 58 22.8 62.5 19.5L85.4 4.2A6 6 0 0 1 92.6 14L73.5 29C70 32.5 70 37 69.5 43C68.5 61 56 81.5 34 83C10 84.5 -4 62 7 42Z', 'wood', { off: [-3, -3] }) + line('M71 20.5L85 10.5', C.wood[2], 2.4)
        + flat(round(36, 52, 30, 25.5, -42), C.brown[1]) + flat('M58.7 32.3A30 25.5 -42 0 1 15.7 74A30 25.5 -42 0 1 58.7 32.3Z', C.brown[0]) + flat('M31 32H50L56 52L46 71L36 70L22 56Z', C.cream[1])
        + scatter(under, [C.cream[0], NAVY[1]], 1.24) + heap.map(l => scatter(l, NAVY, 1.24)).join('') + scatter(front, NAVY, 1.34) + scars(heap.flat(), C.cream[1], 1.6, 1.24) + scars(front, C.cream[1], 1.6, 1.34); } };

    // ── Sugar snaps ──────────────────────────────────────────────────────────
    A.sockerarter = { face: [24.5, 57, .7], draw: () => {
      // from the neck to the beak along the seam, which is nearly straight; the belly, to the left of it, swells over the peas. [how far along, how thick, how long the handles are]
      const belly = [[0, 9, .5], [.055, 14.2], [.115, 18.8, 1.1], [.195, 23.2, 1.2], [.3, 25.8], [.41, 27.4, 1.2], [.495, 27, .9], [.575, 27.8, 1.2], [.65, 26.8, .9], [.725, 26.4, 1.2], [.785, 24.2, .9], [.845, 21.6, 1.1], [.9, 16.6], [.945, 9.8], [.98, 3, .8]];
      const one = (q, k, t) => { const seam = [[...q(0, 1), .01], ...[.1, .3, .5, .7, .87].map(t => q(t, -1.8 * Math.sin(Math.PI * t))), [...q(1, 0), .01]];
        const peas = [.225, .41, .575, .722, .84].map((t, i) => [...q(t, k * [13.3, 14.6, 15, 14.3, 11.8][i]), k * [5.6, 6.6, 6.9, 6.4, 5][i]]);
        return flat(through([...seam, ...belly.map(([t, s, h]) => [...q(t, s * k), h || 1]).reverse()]), t[0]) + flat(through([...seam, ...[.9, .7, .5, .3, .1].map(t => q(t, 3 - 1.8 * Math.sin(Math.PI * t)))]), t[1])
          + flat(peas.map(p => round(...p)).join(''), t[3]) + flat(peas.map(([x, y, r]) => round(x - r * .1, y - r * .09, r * .86)).join(''), t[4])
          + line(peas.map(([x, y, r]) => `M${short([x - r * .46, y - r * .24])}l1.3-1.1`).join(''), t[2], 3.2); };
      const calyx = (x, y, turn) => put(flat('M0 -4C4.5 -4 7 -1.5 7.5 2Q8 5 9.5 8Q6.5 7.5 4.5 5.5Q3.5 9 .5 12Q-2.5 9 -3.5 5.5Q-5.5 7.5 -9 8Q-7.8 5 -7.5 2C-7 -1.5 -4.5 -4 0 -4Z', C.leaf[0]) + flat('M2 -3.8C5 -3.4 7 -1.5 7.5 2Q8 5 9.5 8Q6.5 7.5 4.5 5.5Q3.5 9 .5 12Q2 8.5 2 4Q4 4 5.5 5Q5 0 2 -3.8Z', C.leaf[1]), x, y, turn);
      // a pair on one stalk, as they grow
      return line('M57 2.5C55 7.5 52 9.5 48 11C44 12.5 41 14.5 40 19M52 9.1C58 9.1 60.5 12 61 18', C.leaf[1], 3.4)
        + one(axis(64, 17, 79, 32, 78, 62, 95.5, 83), 1, [...SNAP2, '#72ac4a', '#8bc45b']) + calyx(60, 20.5, -16)
        + one(axis(43.5, 17, 52, 38, 31, 68, 31.5, 98), 1.03, [...SNAP, '#84c053', '#9ed468']) + calyx(38.8, 20.5, 9); } };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = A;
  root.GR_ART = A;
})(typeof window !== 'undefined' ? window : globalThis);

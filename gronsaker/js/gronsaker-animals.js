/* ==========================================================================
   GRÖNSAKSLANDET: THE ANIMALS

   Twelve heads, one for each in the family to choose as their own: a badge from
   28 px, and a head that looks up over the edge of a raised bed, blinks, and
   opens its mouth to be fed. Seen from the front in the square of 100 by 100,
   and inside the circle of radius 50 as well, for a badge is round.

   draw() gives the parts apart, so that the page can let it blink and eat:
     head    ears, head, cheeks, muzzle and nose
     eyes    the eyes open          shut   the same eyes shut
     mouth   the mouth closed       open   wide open, in the same place
     over    what lies over everything

   wreath: where the middle, (50, 50), of the wreath's own square goes, and its
   size (1 = 60 wide). The wreath is an arch, and stands among the things of
   gronsaker-garden.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const B = typeof module !== 'undefined' && module.exports ? require('./gronsaker-brush.js') : root.GR_BRUSH;
  const { C, tone, P, r1, oval, leafShape, solid, flat, line, glint, dots, leaf } = B;
  const A = {};

  // New tones, [its own, its shadow, its light], where nothing in C will do.
  const PIG = ['#f9b0bc', '#e88a9f', '#ffd9de'];      // a pig's skin: C.pink is a radish's
  const SNOUT = ['#f58ea4', '#d96a86', '#ffb9c6'];    // the disc of its snout
  const ELK = ['#8c6852', '#6a4b3b', '#b39179'];      // a moose: greyer than the bear, and light enough for the dark tile
  const SOFT = ['#d3b99f', '#b0937a', '#ecdccb'];     // its soft muzzle
  const OWL = ['#5f7199', '#445477', '#97a7ca'];      // an owl: C.night, lifted so that it is seen on the dark tile
  const PLUME = ['#97a7ca', '#7889b0', '#c4cfe6'];    // its brows
  const EWE = ['#e6c7a3', '#c7a07a', '#f5e2c8'];      // a sheep's bare face
  const EARS = ['#855634', '#603a21', '#a97850'];     // a dog's ears: C.soil is lost on the dark tile
  const TUFT = [C.brown[0], EARS[1], C.brown[2]];     // a squirrel's: its light side shows on the dark tile, its dark one on the pale
  const TABBY = ['#7d8990', '#65717a', '#949da3'];    // a cat's stripes, on C.stone
  const NOSE = [C.tan[2], C.tan[0], C.cream[0]];      // a hedgehog's snout
  const DOWN = ['#ffffff', C.white[1], '#ffffff'];    // the whitest hair, on what is white already
  const GAP = ['#7a2440', '#4a142b', '#a8395c'];      // the inside of a mouth
  const INK = '#2a2230', BLUSH = '#ff7d8c';           // eyes and mouths, and cheeks, as in the faces of the vegetables

  // ── Hands for two sides ──────────────────────────────────────────────────
  /** The same outline in a mirror. For paths of absolute M, L, C, Q and Z only. */
  const mir = d => { let i = 0; return d.replace(/-?\d*\.?\d+/g, v => (i++ % 2 ? v : r1(100 - v))); };
  const both = d => d + mir(d);
  /** The head on one side. */
  const lean = (a, s) => `<g transform="rotate(${a} 50 62)">${s}</g>`;
  const pair = (x, y, rx, ry, turn = 0) => oval(x, y, rx, ry, turn) + oval(100 - x, y, rx, ry, -turn);
  /** Many rounds in one outline: [[x, y, r], …]. */
  const cloud = list => list.map(([x, y, r]) => oval(x, y, r)).join('');
  const cheeks = (x, y, rx = 5.5, ry = 3.6) => flat(pair(x, y, rx, ry), BLUSH, ' opacity=".5"');

  // ── Eyes ─────────────────────────────────────────────────────────────────
  // Both glints sit at the upper left, for the light is one.
  const glints = (x, y, dx, dy, r) => flat(oval(x - dx, y - dy, r) + oval(100 - x - dx, y - dy, r), '#fff');
  /** A pair of open eyes, dark with a glint; x, y is the left one's middle. */
  const eyes = (x, y, rx, ry, turn = 0) => flat(pair(x, y, rx, ry, turn), INK) + glints(x, y, rx * 0.3, ry * 0.38, rx * 0.37);
  /** A heavy lid over the upper part of such a pair: its edge at the outer and at the inner corner, counted from the middle. */
  function lids(x, y, rx, ry, out, inn, colour, sag = 1) {
    const X = rx + 1.1, Y = ry + 1, mid = P(x, y + (out + inn) / 2 + sag * 2), edge = `M${P(x - X, y + out)}Q${mid} ${P(x + X, y + inn)}`;
    return flat(both(`${edge}C${P(x + X * 0.94, y - Y * 1.2)} ${P(x - X * 0.94, y - Y * 1.2)} ${P(x - X, y + out)}Z`), colour) + line(both(edge), INK, 2.2);
  }
  /** The same eyes shut. */
  const shut = (x, y, w, h = w) => line(both(`M${P(x - w, y)}Q${P(x, y + h)} ${P(x + w, y)}`), INK, 2.8);

  // ── Mouths ───────────────────────────────────────────────────────────────
  /**
   * A mouth wide open. x, y: the middle and the height of the corners; w half its width, h its depth; jaw: the tone of the
   * lower jaw. o.lobe: how far the two halves of the upper lip hang down, or o.sag: a lip in one piece, and how far that
   * hangs. o.chin: how thick the jaw is. o.teeth. o.tongue: one that hangs out, instead of the usual one. o.nose: from
   * where a line runs down to the lip. o.hide: [[x, y, rx, ry], …], where the ends of the closed mouth would look out
   * round this one, painted over in the colour of the muzzle.
   */
  function gape(x, y, w, h, jaw, o = {}) {
    const lobe = o.lobe === undefined ? 3 : o.lobe, chin = o.chin || 4;
    const lip = o.sag ? `Q${P(x, y + o.sag * 2)} ${P(x + w, y)}` : `Q${P(x - w / 2, y + lobe * 2)} ${P(x, y + lobe * 0.3)}Q${P(x + w / 2, y + lobe * 2)} ${P(x + w, y)}`;
    const top = `M${P(x - w, y)}${lip}`;
    const bowl = (a, b, H) => `C${P(x + w * a, y + H * 0.6)} ${P(x + w * b, y + H)} ${P(x, y + H)}C${P(x - w * b, y + H)} ${P(x - w * a, y + H * 0.6)} ${P(x - w, y)}Z`;
    return (o.hide ? flat(o.hide.map(a => oval(...a)).join(''), tone(jaw)[0]) : '')
      + (o.nose ? line(`M${P(x, o.nose)}V${r1(y + lobe * 0.3 + 0.6)}`, INK, 2.4) : '')
      + (jaw ? solid(top + bowl(1.24, 0.76, h + chin), jaw, { off: [-1.6, -2] }) : '')
      + solid(top + bowl(1.08, 0.66, h), GAP, { off: [1.8, 2.8], inside:
        (o.tongue ? '' : solid(oval(x + 0.4, y + h + 1.5, w * 0.7, h * 0.5), 'pink', { off: [-1.4, 1.2] }) + line(`M${P(x, y + h * 0.8)}V${r1(y + h)}`, C.pink[1], 1.6)) + (o.teeth || '') })
      + (o.tongue || '');
  }
  /** The ends of a closed mouth, both sides. */
  const ends = (x, y, rx, ry) => [[x, y, rx, ry], [100 - x, y, rx, ry]];
  /** Two front teeth, from y and h long. */
  const buck = (x, y, h) => flat(`M${P(x - 5, y)}H${r1(x + 5)}V${r1(y + h - 2)}C${P(x + 5, y + h + 0.6)} ${P(x - 5, y + h + 0.6)} ${P(x - 5, y + h - 2)}Z`, '#fff') + line(`M${P(x, y + 1)}V${r1(y + h - 0.6)}`, C.white[1], 1.1);
  // Eager: big eyes, both teeth out, one ear that will not stand.
  A.kanin = { wreath: [50, 34, 0.95], draw: () => ({
    head:
      solid('M55 44C53 28 56 16 63 12C70 10 76 16 77 24C77.5 33 75 41 71 47Z', 'white', { off: [-3, -1] }) + flat('M60 42C58.6 31 59.8 20.6 62 14.6C70 19 71.6 30 68 42Z', C.pink[2])
      + solid('M59 16C63 8 74 7 81 13C88 19 91 28 89 35C87.5 39.5 83 39.5 79 37C73 33 68 27 65 21.5C63 18.5 60.5 18 59 16Z', 'white', { off: [-1.8, -4] })
      + solid('M30 46C20 32 20 12 31 5.5C42 4 48 22 45 44Z', 'white', { off: [-3.6, -1] }) + flat('M34 43C27.5 31 27 17 32 11.5C38 13 42 27 40.5 42Z', C.pink[2])
      + solid('M50 31C64 31 74 37.5 78.5 49C85.4 55.6 88.6 63.4 87 71.6C84.4 85 67.6 93 50 93C32.4 93 15.6 85 13 71.6C11.4 63.4 14.6 55.6 21.5 49C26 37.5 36 31 50 31Z', 'white', { off: [-5.5, -4.5] })
      + cheeks(22, 71)
      + solid('M50 67C58 64 68 67 68 75.5C68 82.5 57 85 50 82C43 85 32 82.5 32 75.5C32 67 42 64 50 67Z', DOWN, { off: [-2.4, -2.6] })
      + dots([[37.2, 72.2, 0.9], [34.4, 74, 0.9], [34.2, 77.4, 0.9], [62.8, 72.2, 0.9], [65.6, 74, 0.9], [65.8, 77.4, 0.9]], C.tan[0], ' opacity=".7"')
      + solid('M43.5 65C43.5 61 56.5 61 56.5 65C56.5 68.5 52.5 71 50 71C47.5 71 43.5 68.5 43.5 65Z', 'pink', { off: [-1.5, -1.3] }),
    eyes: eyes(33, 56, 5.8, 7.2) + line('M27 43.5C29 41 32 40.5 34.5 41.5M65.5 41.5C68 40.5 71 41 73 43.5', C.white[1], 2.6),
    shut: shut(33, 56, 5.8, 7.4),
    mouth: flat('M41.8 80H58.2C58.6 91.8 41.4 91.8 41.8 80Z', C.white[1]) + buck(50, 79.6, 8.4) + line('M50 71V76M40 76.5C42 82 48.5 82 50 76.5C51.5 82 58 82 60 76.5', INK, 2.4),
    open: gape(50, 75, 13.5, 17, DOWN, { nose: 71, hide: ends(41, 76.9, 3, 2.2), teeth: buck(50, 75, 9.5) }),
    over: '',
  }) };
  // Sly: laughing eyes, one brow up, the smile on one side only.
  A.rav = { wreath: [50, 33, 0.95], draw: () => ({
    head:
      solid(both('M18 55C10.5 38 12.5 22 19.5 12.5C30 16.5 39.5 25.5 43.5 38Z'), 'orange', { off: [-3, -2.4] }) + flat(both('M21 47C17 35 17.5 26 21 19.5C27.5 23.5 33.5 29.5 37 37Z'), C.dark[0])
      + flat(both('M20 53C20 47 21.4 41.6 24.4 37C25.4 39.6 27 40.6 29 40.2C29.2 36.4 30.8 33 34 30.4L40 40L30 54Z'), C.cream[0])
      + solid('M50 33C63 33 73 37.5 79.5 47.5C83.5 54 88 59.5 93.5 63.5C90 67.5 87 69.5 84 70C85.5 73 86.5 75.5 87 78.5C82.5 78.5 78.5 79.5 75 81.5C68 89 58.5 94 50 94C41.5 94 32 89 25 81.5C21.5 79.5 17.5 78.5 13 78.5C13.5 75.5 14.5 73 16 70C13 69.5 10 67.5 6.5 63.5C12 59.5 16.5 54 20.5 47.5C27 37.5 37 33 50 33Z', 'white', { off: [-5, -4] })
      + solid('M50 33C63 33 73 37.5 79.5 47.5C83.5 54 88 59.5 93.5 63.5C83 61.5 70 62 63 68C59 73 57 76 50 76C43 76 41 73 37 68C30 62 17 61.5 6.5 63.5C12 59.5 16.5 54 20.5 47.5C27 37.5 37 33 50 33Z', 'orange', { off: [-4, -3] })
      + solid('M41.5 70.5C41.5 66 58.5 66 58.5 70.5C58.5 75.5 53 78.5 50 78.5C47 78.5 41.5 75.5 41.5 70.5Z', 'dark', { off: [-1.8, -1.6] }) + glint('M45.5 70C46 69 47 68.6 48.4 68.6', 1.8, 0.5),
    eyes: flat(both('M25.6 56C25 49.4 28.6 46.6 33 47C38 47.4 41.4 52 41 59.4C36.4 56 31 54.8 25.6 56Z'), INK) + glints(33, 51.4, 1.4, 0.4, 2)
      + line('M27.6 43.8C30.4 42 34 42.2 37 44.4M59.6 42.4C61.6 39.4 65.4 38.4 69 40.4', C.orange[1], 2.8),
    shut: shut(33, 55, 6, 6.4) + line('M27.6 45C30.4 43.2 34 43.4 37 45.6M60 44.4C62.2 41.8 65.8 41 69.2 42.6', C.orange[1], 2.8),
    mouth: line('M50 78V81.5C53 87.4 62 86.8 65 80.4M50 81.5C48 84.6 44.5 85.6 41 84.4M62.8 79C64.4 78.6 66 79.3 66.8 80.7', INK, 2.4),
    open: gape(51.6, 78.2, 16, 15.4, 'white', { chin: 3.4, hide: [[64, 79.2, 3.4, 2]], teeth: flat('M41.6 78L44.2 87.4L46.8 78ZM56 78L58.8 87.4L61.2 78Z', '#fff') }),
    over: '',
  }) };
  // Calm: small kind eyes, and hair that stands up after the winter's sleep.
  A.bjorn = { wreath: [50, 30, 0.95], draw: () => ({
    head:
      solid(pair(21, 31, 13.5, 13), 'brown', { off: [-3, -2.4] }) + flat(pair(22.5, 33, 7.5, 7), C.soil[0])
      + solid('M42 30C41 24 43.4 18.6 49 15C49 17.6 49.6 19.6 50.8 21C52 18 54.4 15.8 58 14.4C57.6 17.6 58 20 59.2 21.8C60.6 20.6 62.4 20 64.8 20C64 24.4 62 28 59 31Z', 'brown', { off: [-1.8, -0.8] })
      + solid('M50 25C67 25 80 32 86 46C91 57 92.6 68 87 77C80 88 65 93 50 93C35 93 20 88 13 77C7.4 68 9 57 14 46C20 32 33 25 50 25Z', 'brown', { off: [-6, -4.5] }) + flat(oval(49.4, 25.6, 6.6, 1.4), C.brown[0])
      + solid('M50 56C63 56 72.5 63 72.5 73C72.5 83 62 89 50 89C38 89 27.5 83 27.5 73C27.5 63 37 56 50 56Z', 'tan', { off: [-4, -3] })
      + solid('M50 57C57.5 57 62.5 59 62.5 63.5C62.5 69.5 55 73.5 50 73.5C45 73.5 37.5 69.5 37.5 63.5C37.5 59 42.5 57 50 57Z', 'dark', { off: [-2.2, -2] }) + glint('M42.6 62.4C43.6 60.8 45.6 60.2 48 60.2', 2.4, 0.5),
    eyes: eyes(33, 50, 5.1, 6.1) + line('M26.5 40.5C29 38 32.5 37.5 36 38.5M64 38.5C67.5 37.5 71 38 73.5 40.5', C.brown[1], 3.2),
    shut: shut(33, 50, 5, 6) + line('M26.5 41.5C29 39 32.5 38.5 36 39.5M64 39.5C67.5 38.5 71 39 73.5 41.5', C.brown[1], 3.2),
    mouth: line('M50 73V77M39.5 76.5C41.5 83.5 49 83.5 50 77C51 83.5 58.5 83.5 60.5 76.5', INK, 2.4),
    open: gape(50, 74.5, 15.5, 17.5, 'tan', { lobe: 3.4, nose: 73, hide: ends(40.6, 77, 3, 2.2) }),
    over: '',
  }) };
  /** Spines round (cx, cy) from the angle a0 to a1, uneven as they are. */
  function spines(cx, cy, r, R, a0, a1, n) {
    const un = [0, 2.4, 0.6, 3, 1.2, 0.2, 2.6, 1];
    let d = '';
    for (let i = 0; i <= n * 2; i++) { const a = (a0 + (a1 - a0) * i / (n * 2)) * Math.PI / 180, k = i % 2 ? R - un[(i >> 1) % 8] : r; d += (i ? 'L' : 'M') + Math.round(cx + k * Math.cos(a)) + ' ' + Math.round(cy + k * Math.sin(a)); }
    return d + 'Z';
  }
  /** Their pale tips: short strokes on a ring, n of them. */
  const tips = (cx, cy, r, R, a0, a1, n) => { let d = ''; for (let i = 0; i < n; i++) { const a = (a0 + (a1 - a0) * i / (n - 1)) * Math.PI / 180; d += `M${P(cx + r * Math.cos(a), cy + r * Math.sin(a))}l${P((R - r) * Math.cos(a), (R - r) * Math.sin(a))}`; } return d; };
  // Shy: brows that ask, a very small mouth, and a leaf it has not noticed.
  A.igelkott = { wreath: [50, 32, 0.95], draw: () => ({
    head:
      solid(spines(50, 53, 38, 48.5, 150, 390, 16), 'brown', { off: [-2, -2] })
      + flat(spines(50, 55, 33, 42.5, 143, 397, 15), C.dark[0])
      + line(tips(50, 55, 31, 35.5, 196, 344, 10) + tips(50, 57, 22, 27, 232, 308, 5), C.tan[2], 2.4, ' opacity=".85"')
      + leaf(69, 28, 85, 15, 11, 'amber')
      + solid(pair(20, 48, 8.4, 9), 'tan', { off: [-2, -2] }) + flat(pair(21, 49, 4.6, 5), C.tan[1])
      + solid('M50 48C55.5 39.5 67 36.5 75 43C85 52.5 85.5 68 77.5 79C70.5 88 61 93 50 93C39 93 29.5 88 22.5 79C14.5 68 15 52.5 25 43C33 36.5 44.5 39.5 50 48Z', 'cream', { off: [-4.5, -5] })
      + cheeks(25, 71)
      + solid('M50 57C57 57 63.5 64 63.5 72C63.5 79.5 57.5 83 50 83C42.5 83 36.5 79.5 36.5 72C36.5 64 43 57 50 57Z', NOSE, { off: [-3, -2.6] })
      + solid(oval(50, 65, 7.6, 6.2), 'dark', { off: [-2, -1.8] }) + glint('M46 63.2C46.6 62 48 61.4 49.4 61.4', 2.2, 0.55),
    eyes: eyes(33, 57, 5.3, 6.6) + line(both('M27 48.5C28.5 46.5 31 45 34 44.6'), C.tan[1], 2.6),
    shut: shut(33, 57, 5, 6) + line(both('M27 49.5C28.5 47.5 31 46 34 45.6'), C.tan[1], 2.6),
    mouth: line('M44.4 77C46.4 81 53.6 81 55.6 77', INK, 2.4),
    open: gape(50, 75, 11, 15, NOSE, { lobe: 0.6 }),
    over: '',
  }) };
  // Good-natured, and not quick: small eyes far up, a smile that has slipped, and front teeth in the lower jaw only.
  A.alg = { wreath: [50, 33, 0.8], draw: () => {
    const horn = 'M42 38Q28 44 15 41Q6 39 5 31Q10 32.6 14 30Q9.4 26.6 10.6 21Q15.4 25.4 20 23Q16.4 18.4 18.6 13Q23 18.4 27 17Q25.6 12 29.4 7.4Q31.4 12.6 36 14.6Q40 23 47 30Z';
    return {
      head:
        solid(both(horn), 'tan', { off: [-2.6, -2.6] }) + line(both('M38 34C31 32 23 32 16 34.5M37 30C32 27 28 24.5 24.5 23.5'), C.tan[1], 2, ' opacity=".55"')
        + solid(both(leafShape(37, 45, 9.5, 53, 14)), ELK, { off: [-2, -2] }) + flat(both(leafShape(33, 47, 14, 52.4, 6.4)), ELK[1])
        + solid('M46 88C45 94 47 98.5 50 98.8C53 98.5 55 94 54 88Z', ELK, { off: [-2, -1] })
        + solid('M50 27C59 27 66 31 68 38.5C69.5 46 71 53 74 60C80 68 81 78 75 85C68 91 59 92.5 50 92.5C41 92.5 32 91 25 85C19 78 20 68 26 60C29 53 30.5 46 32 38.5C34 31 41 27 50 27Z', ELK, { off: [-5, -3.5] })
        + flat('M38.6 31C41 25 46 23.4 50 25.6C54 23.4 59 25 61.4 31C59.6 34.4 57.6 36.6 55 38.4C54.8 36.4 54 35 52.6 34.2C52 38 50.4 41 47.6 43.4C47.4 40 46.4 37.4 44.6 35.4C44 36.4 43.4 37.4 42.8 38.8C40.8 36.6 39.4 34 38.6 31Z', ELK[1])
        + solid('M50 60C61 60 71.5 61.5 76.5 69C80.5 76 78.5 84.5 72 88.5C65 92.8 57 93.4 50 93.4C43 93.4 35 92.8 28 88.5C21.5 84.5 19.5 76 23.5 69C28.5 61.5 39 60 50 60Z', SOFT, { off: [-5, -4] })
        + flat(both('M33 72.5C34 67 42.5 66 44 71.5C44 75.6 37 78 33 72.5Z'), ELK[1]),
      eyes: eyes(37, 49, 5.2, 6.7) + line(both('M33 42.4C35 39.4 40 38.8 43.2 41.8'), ELK[1], 2.6),
      shut: shut(37.6, 50, 5, 6),
      mouth: line('M32.4 81.4C40 89 57 89.2 66.4 80.2M64.2 78.8C65.8 78.4 67.6 79.1 68.3 80.4', INK, 2.5),
      open: gape(50, 78, 19, 15, SOFT, { lobe: 1.5, chin: 4.5, hide: [[32.6, 80.8, 2.4, 2.2], [65.8, 78.6, 3.4, 2]], teeth: flat('M43.4 95V89C43.4 86.6 49.5 86.6 49.5 89V95ZM50.5 95V89C50.5 86.6 56.6 86.6 56.6 89V95Z', '#fff') }),
      over: '',
    };
  } };
  // Pleased with itself: the lids half down.
  A.katt = { wreath: [50, 31, 0.95], draw: () => ({
    head:
      solid(both('M17 56C11 40 13 22 19.5 12.5C29 16 38 24.5 44 36Z'), 'stone', { off: [-3, -2] }) + flat(both('M21 45C17.5 34 18.5 25.5 21.5 20C27.5 23.5 33 29 37 36Z'), C.pink[2])
      + solid('M50 30C61 30 72 32.5 78.5 40C85.5 47.6 88 56 88.4 64C89.4 68.6 90.8 72.4 92.6 75.4C89.4 76.4 86.4 76.2 83.6 75C77 87.6 63 92.5 50 92.5C37 92.5 23 87.6 16.4 75C13.6 76.2 10.6 76.4 7.4 75.4C9.2 72.4 10.6 68.6 11.6 64C12 56 14.5 47.6 21.5 40C28 32.5 39 30 50 30Z', 'stone', { off: [-5, -4], inside:
        flat('M47.4 29H52.6L51.2 44C51 46 49 46 48.8 44Z' + both('M37 31L42 29.5L45.4 41C45.6 42.8 44 43.2 43.2 41.8ZM9 57L24.5 60.6C25.6 61.2 25.6 62.4 24.4 62.4L9 62.6Z'), TABBY[0]) })
      + solid('M50 61C54 60.5 67 61 69 71.5C70 82.5 60.5 88.5 50 88.5C39.5 88.5 30 82.5 31 71.5C33 61 46 60.5 50 61Z', 'white', { off: [-3.4, -3] })
      + solid('M43.8 66.4C43.8 63.4 56.2 63.4 56.2 66.4C56.2 69.4 52.4 72 50 72C47.6 72 43.8 69.4 43.8 66.4Z', 'pink', { off: [-1.4, -1.2] }),
    eyes: flat(pair(32, 54, 7.6, 8), C.lime[0]) + flat(pair(32.6, 54.4, 5, 7.4), INK) + glints(32, 57, 1.2, 0, 1.9) + lids(32, 54, 7.6, 8, 0.4, -1.8, C.stone[2], 0.3),
    shut: shut(32, 55, 7, 7),
    mouth: line('M50 72V75M39.5 74.5C41 81.5 49 81.5 50 75C51 81.5 59 81.5 60.5 74.5', INK, 2.4),
    open: gape(50, 74, 13, 15.5, 'white', { nose: 72, hide: ends(40.6, 75.2, 3, 2.2), teeth: flat('M41.6 74L43.6 84L46.2 74ZM53.8 74L56.4 84L58.4 74Z', '#fff') }),
    over: line('M30 73.5L11 69.5M30.5 78L12 79.5M70 73.5L89 69.5M69.5 78L88 79.5', '#fff', 1.5, ' opacity=".9"'),
  }) };
  // Ready for anything: listens with its head on one side, and has forgotten its tongue.
  A.hund = { wreath: [46.5, 25, 0.85], draw: () => { const a = -6; return {
    head: lean(a,
      solid('M50 23C66 23 76 31 79 46C82 56 81 64 78 72C74 87 62 93 50 93C38 93 26 87 22 72C19 64 18 56 21 46C24 31 34 23 50 23Z', 'wood', { off: [-5, -4] })
      + solid('M50 23C54 23 55 28 55 36C55 46 58 52 66 58C74 64 76 74 71 82C66 90 58 93 50 93C42 93 34 90 29 82C24 74 26 64 34 58C42 52 45 46 45 36C45 28 46 23 50 23Z', 'white', { off: [-4, -3] })
      + solid('M32.5 29C29.5 23.5 21 24 14 31C7 38 5 52 6 64C7 74 11 81 17 81C25 81 28.6 68 29 56C29.5 46 35 38 32.5 29Z', EARS, { off: [-4, -3] })
      + solid('M67.5 28C70 21 80 19.5 87 27C94 35 96 49 94.5 61C93 71 89 76.4 83.5 75.6C76 74.4 72 63 70.8 53C69.8 44 65 37 67.5 28Z', EARS, { off: [-4, -3] })
      + dots([[34.6, 72.4, 1], [38, 74.8, 1], [65.4, 72.4, 1], [62, 74.8, 1]], C.tan[0])
      + solid('M50 60C57.5 60 62.5 62 62.5 66.5C62.5 72.5 55 76.5 50 76.5C45 76.5 37.5 72.5 37.5 66.5C37.5 62 42.5 60 50 60Z', 'dark', { off: [-2.2, -2] }) + glint('M42.6 65.2C43.6 63.6 45.6 63 48 63', 2.4, 0.5)),
    eyes: lean(a, eyes(36, 49.5, 5.4, 6.8) + flat(oval(35.5, 37.4, 4.4, 2.6, -14) + oval(64.4, 35.4, 4.4, 2.6, 18), C.wood[2])),
    shut: lean(a, shut(36, 50, 5.4, 6.4) + flat(oval(35.5, 39.4, 4.4, 2.6, -8) + oval(64.4, 38, 4.4, 2.6, 12), C.wood[2])),
    mouth: lean(a, solid('M52.2 83.2L56 84.4L61 81.6V88.5C61 94 52.2 94 52.2 88.5Z', 'pink', { off: [-1.6, -1.2] }) + line('M56.8 84V88.6', C.pink[1], 1.4) + line('M50 76V80M37.5 78.5C40 86 48.5 86 50 80C51.5 86 60 86 62.5 78.5', INK, 2.4)),
    open: lean(a, gape(50, 77.4, 15, 15.5, 'white', { lobe: 3.4, nose: 76, hide: ends(38.8, 79, 3.2, 2.4), tongue: flat('M40.4 90.2C41 85.4 47 83.6 52 83.8C58 84 62 86.6 62 91V93.2C62 97 59.4 98.6 55.9 98.6C52.4 98.6 49.8 97 49.6 93.4C49.5 92.8 49.1 92.6 48.4 92.6C45.4 92.5 42.6 91.8 40.4 90.2Z', C.pink[0])
        + flat('M57.4 84.6C60.4 85.8 62 88 62 91V93.2C62 97 59.4 98.6 55.9 98.6C53 98.6 50.8 97.5 50 95.2C51.2 96.6 52.8 97.1 54.6 97.1C58.2 97.1 60.2 95.4 60.2 91.8V89.8C60.2 87.6 59.2 85.8 57.4 84.6ZM54.7 88.6C54.7 87.5 56.3 87.5 56.3 88.6V93.4C56.3 94.5 54.7 94.5 54.7 93.4Z', C.pink[1]) })),
    over: '',
  }; } };
  // Jolly, and always hungry: one ear up and one down.
  A.gris = { wreath: [50, 31, 0.95], draw: () => ({
    head:
      solid('M22 52C13 40 10.5 27 15 16.5C26 17 37 24 43 36Z', PIG, { off: [-3, -2.5] }) + flat('M23 45C18 36 17 28 18.8 22.5C25.5 24.4 32 29 36.5 36Z', PIG[1])
      + solid('M50 27C64 27 76 33 81.5 44.5C86.5 53 92 61.5 90 72.5C87 87 69 93 50 93C31 93 13 87 10 72.5C8 61.5 13.5 53 18.5 44.5C24 33 36 27 50 27Z', PIG, { off: [-6, -4.5] })
      + solid('M58 33C63 22 76 15.5 84 19.5C91.5 24.5 93.5 37 88.5 49C87.6 51 85.6 51 84 50C76 46.6 64.6 39.6 58 33Z', PIG, { off: [-3.4, -3.4] })
      + cheeks(20, 67)
      + solid(oval(50, 64, 18.5, 13), SNOUT, { off: [-3, -3] }) + flat(pair(43.4, 64, 3, 4.8, 6), C.beet[0]) + glint('M36.4 60.4C37.4 57.4 39.6 55.8 42.8 55', 2.8, 0.55),
    eyes: eyes(29, 48, 5.3, 6.6),
    shut: shut(29, 48.5, 5.2, 6),
    mouth: line('M32 79.5C38 89.5 62 89.5 68 79.5M29.8 79.8C30.8 78.4 32.4 77.8 34 78.2M66 78.2C67.6 77.8 69.2 78.4 70.2 79.8', INK, 2.5),
    open: gape(50, 76.4, 18, 17, PIG, { sag: 2.6, hide: ends(31.6, 79, 3.4, 2.8) }),
    over: '',
  }) };
  // Nothing worries it: a mouth as wide as its head.
  A.groda = { wreath: [50, 39.5, 0.46], draw: () => ({
    head:
      solid(pair(26, 33, 17), 'leaf', { off: [-3, -2.5] })
      + solid('M50 38C74 38 93.5 48.5 94.5 63.5C95.5 80 76 92 50 92C24 92 4.5 80 5.5 63.5C6.5 48.5 26 38 50 38Z', 'pale', { off: [-6, -4] })
      + solid('M50 38C74 38 93.5 48.5 94.5 63.5C80 76 66 79 50 79C34 79 20 76 5.5 63.5C6.5 48.5 26 38 50 38Z', 'leaf', { off: [-5, -2] })
      + dots([[41, 45, 2.8], [50.5, 42.6, 2], [58.6, 45.6, 2.4], [84, 55, 2.4], [16, 54, 2.8], [21.6, 58.4, 1.6]], C.leaf[1], ' opacity=".75"')
      + flat(pair(45, 57, 1.4, 1.9, 20), C.leaf[1])
      + flat(pair(21, 65, 5, 3), C.pale[0], ' opacity=".8"'),
    eyes: solid(pair(26, 32.4, 11.6), 'sun', { off: [-1.8, -1.6] }) + flat(pair(26.6, 32.6, 8, 7.4), INK) + flat(oval(23.8, 29.6, 2.7) + oval(70.8, 29.6, 2.7), '#fff'),
    shut: flat(pair(26, 32.4, 11.6), C.leaf[2]) + line(both('M15.4 34.4Q26 45 36.6 34.4'), INK, 2.8),
    mouth: line('M15.4 63.6C29 80.6 71 80.6 84.6 63.6M13.6 64C14.2 62.6 15.6 61.8 17.4 62M82.6 62C84.4 61.8 85.8 62.6 86.4 64', INK, 2.8),
    open: gape(50, 59.6, 38.4, 29.2, null, { sag: 3 }),
    over: '',
  }) };
  // Wise, and surprised at how little the others know.
  A.uggla = { wreath: [50, 27, 0.75], draw: () => ({
    head:
      solid('M20 11C27 19 37 25 50 26C63 25 73 19 80 11C87 24 92 41 92 58C92 80 72 94 50 94C28 94 8 80 8 58C8 41 13 24 20 11Z', OWL, { off: [-5.5, -4] })
      + line('M29 82C31 86 35.5 86 37.5 82M37.5 82C39.5 86 44 86 46 82M54 82C56 86 60.5 86 62.5 82M62.5 82C64.5 86 69 86 71 82M41.5 88C43.5 91 48 91 50 88C52 91 56.5 91 58.5 88', PLUME[0], 2.2)
      + flat(pair(30.5, 56, 22.4, 22.6), OWL[1])
      + solid(pair(30.5, 56, 19.6, 20), 'cream', { off: [-3, -3] }) + flat(oval(48.4, 55, 5, 8), C.cream[0])
      + solid('M50 63C48 52 41 42 27 36.6C23 29 21 20 20.4 12.6C30 24 43 31 50 42C57 31 70 24 79.6 12.6C79 20 77 29 73 36.6C59 42 52 52 50 63Z', PLUME, { off: [-1.5, -2.6] }),
    eyes: solid(pair(32, 55, 12.6), 'amber', { off: [-2, -1.8] }) + eyes(32.5, 55, 8.4, 9),
    shut: solid(pair(32, 55, 12.6), OWL, { off: [0, 0] }) + shut(32, 56, 8.6, 9),
    mouth: solid('M42.4 62C44 57.6 56 57.6 57.6 62C58 70 53 76.4 50 80.4C47 76.4 42 70 42.4 62Z', 'orange', { off: [-2.6, -2] }) + glint('M46.6 62.4C46.4 64.6 46.8 66.6 47.6 68.4', 1.8, 0.45),
    open: solid('M50 57.6C42 57.6 38.4 61.6 38.8 67C39.6 79.6 44.4 93 50 93C55.6 93 60.4 79.6 61.2 67C61.6 61.6 58 57.6 50 57.6Z', 'orange', { off: [-2, -2] })
      + solid('M50 60.6C44.6 60.6 41.4 63.6 41.8 68C42.6 78.4 46 88.8 50 88.8C54 88.8 57.4 78.4 58.2 68C58.6 63.6 55.4 60.6 50 60.6Z', GAP, { off: [1.6, 2], inside: solid(oval(50.4, 88.4, 5.4, 8.6), 'pink', { off: [-1.4, 1] }) })
      + solid('M42.8 60C44.4 55.4 55.6 55.4 57.2 60C57.6 67 53 72 50 76C47 72 42.4 67 42.8 60Z', 'orange', { off: [-2.6, -2] }) + glint('M46.8 60.4C46.6 62.6 47 64.4 47.8 66', 1.8, 0.45),
    over: '',
  }) };
  // Has heard something; cheeks full of nuts.
  A.ekorre = { wreath: [50, 33, 0.85], draw: () => ({
    head:
      solid(both('M27 34C22 28 20.6 20 22.4 12.6Q23.4 15 24.8 16.4Q24.6 10 28.2 5.6Q28.8 10 30.2 14Q31.2 12 32.8 10.2Q35.4 19 36 32Z'), TUFT, { off: [-3, -0.6] })
      + solid(both('M26 52C20 40 21 27.4 28 18.6C37 24 45 33 46 44Z'), 'rust', { off: [-3, -2] }) + flat(both('M29.6 46C25.4 38 25.8 31 29 25.6C34.6 29.6 38.6 35 39.6 41Z'), C.rust[1])
      + solid('M50 32C62 32 71 37 75.6 46.4C77 50 79 52.4 81.6 54.4C89 60 91 69 87.6 77C83 88 67 93 50 93C33 93 17 88 12.4 77C9 69 11 60 18.4 54.4C21 52.4 23 50 24.4 46.4C29 37 38 32 50 32Z', 'rust', { off: [-5.5, -4.5] })
      + solid('M50 64C56 59 68.5 59.4 74 66.4C79.6 75.6 69 93 50 93C31 93 20.4 75.6 26 66.4C31.5 59.4 44 59 50 64Z', 'white', { off: [-3.6, -3] })
      + line('M29.6 71C27.4 74 27.4 78 29.6 81', C.white[1], 2.2) + flat(pair(32.6, 55, 8.4, 9.6, 12), C.cream[0])
      + solid('M44.6 66C44.6 62.8 55.4 62.8 55.4 66C55.4 69.4 52.2 71.4 50 71.4C47.8 71.4 44.6 69.4 44.6 66Z', 'dark', { off: [-1.4, -1.2] }) + glint('M47.4 65.4C47.8 64.7 48.6 64.4 49.4 64.4', 1.4, 0.5),
    eyes: eyes(33, 55, 5.8, 7.2),
    shut: shut(33, 55, 5.6, 6.8),
    mouth: line('M50 71V76M41.6 75.4C43 81.4 49 81.4 50 76.4C51 81.4 57 81.4 58.4 75.4', INK, 2.4),
    open: gape(50, 75, 12.6, 16, 'white', { lobe: 2.6, nose: 71, hide: ends(42.6, 76.2, 3, 2.2), teeth: buck(50, 75, 9) }),
    over: '',
  }) };
  // Dreaming: mild eyes under a crown of wool.
  A.far = { wreath: [50, 27, 0.95], draw: () => ({
    head:
      solid(cloud([[50, 26, 17], [30, 30, 14], [70, 30, 14], [18, 43, 12], [82, 43, 12], [19, 61, 13], [81, 61, 13], [28, 75, 12], [72, 75, 12]]), 'white', { off: [-3, -3.4] })
      + line('M22 43C18 44 14.6 40 17 36.4C19 34 22.4 35 22.6 37.6M78.4 42.6C82.4 43 84.8 39 82.4 36C80.6 34.2 77.8 35 77.6 37.4M22 75C18 76.4 15 73 16.4 69.6C18 67 21 67.6 21.6 70M76.4 75C80.4 75.6 82.6 72 80.6 69', C.white[1], 2.6)
      + solid(both(leafShape(33, 49, 7.5, 59, 14)), EWE, { off: [-2, -2.2] })
      + solid('M50 32C64 32 72.5 40 72.5 53C72.5 64 69 72 66 80C63 90 57 94 50 94C43 94 37 90 34 80C31 72 27.5 64 27.5 53C27.5 40 36 32 50 32Z', EWE, { off: [-4.5, -3.5] })
      + solid(cloud([[31, 33, 8.6], [40, 27, 10], [58, 26, 12], [69, 34, 8.6], [43, 35, 8.4], [56, 36, 8.6]]), 'white', { off: [-2.6, -3] })
      + line('M38 32.6C33.6 33 31.6 28.6 34.4 26C37 24 40 26 39.4 28.6M55 26.4C51 27 48.6 22.8 51.4 20C54 18 57 20 56.4 22.6M66 33C70 32.4 70.6 28 67.6 26.4', C.white[1], 2.4)
      + cheeks(35, 68, 4.8, 3.2),
    eyes: flat(both('M32.4 55.6C33 51.4 37.4 48.8 41 49.2C43.6 49.6 44.2 52.6 43.8 55.8C43.2 60 41 62.2 38.2 62.2C34.8 62.2 32 59.6 32.4 55.6Z'), INK) + glints(38, 55, 1.4, 0.6, 2.1) + line(both('M31.6 49.4C34 46.2 38.8 44.8 43.2 46.2'), EWE[1], 2.4),
    shut: shut(38, 55.6, 5.4, 6.4),
    mouth: line('M43.6 71C46 72 49 73.6 50 76.6C51 73.6 54 72 56.4 71M50 76.6V79.6M42 79.4C44 85 49.2 85 50 79.6C50.8 85 56 85 58 79.4', INK, 2.3),
    open: line('M43.6 71C46 72 49 73.6 50 76.6C51 73.6 54 72 56.4 71', INK, 2.3) + gape(50, 78, 11, 14, EWE, { chin: 3.4, nose: 76.6, hide: ends(43, 79.8, 2.9, 2) }),
    over: '',
  }) };

  if (typeof module !== 'undefined' && module.exports) module.exports = A;
  root.GR_ANIMALS = A;
})(typeof window !== 'undefined' ? window : globalThis);

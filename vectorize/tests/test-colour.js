#!/usr/bin/env node
/* vectorize.html's tracing in colours, in Node: vectorize-colour.js as the
   worker runs it, against pictures drawn in the test, whose true shapes and
   colours are therefore known.

       node vectorize/tests/test-colour.js

   Exit status 0 when every check passes. */
'use strict';

const path = require('path');
const V = require(path.join(__dirname, '../js/vectorize-trace.js'));
const { image, parse, samples, rasterise, rng, colourImage, chromaBleed, jpeg, noise, soft, inside, overlap } = require('./pictures.js');
const C = V.colour;

let checks = 0;
const failures = [];
function check(label, ok, detail) {
  checks++;
  if (!ok) failures.push(label);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${detail === undefined ? '' : ': ' + detail}`);
}

const BASE = {
  colour: true, colours: 0, detail: 2, smooth: 0.5, faint: 0, threshold: 0.5, specks: 4, tolerance: 0.25, corners: 30,
  even: false, ops: [], paints: [],
};

/* A runner with a picture given: go(params, wantPreview) is the result, with
   the stages it went through. */
function open(im) {
  const posts = [], run = V.makeRunner(m => posts.push(m));
  run({ type: 'source', width: im.width, height: im.height, buffer: im.rgba.slice().buffer });
  let id = 0;
  return (p, wantPreview) => {
    posts.length = 0;
    run({ type: 'run', id: ++id, maxWork: 10e6, wantPreview: !!wantPreview, params: Object.assign({}, BASE, p) });
    const r = posts.find(m => m.type === 'result');
    r.stages = posts.filter(m => m.type === 'progress').map(m => m.stage);
    return r;
  };
}

const layerD = (r, l) => r.d.slice(r.cuts[l.from], r.cuts[l.to]);
const pieceD = (r, k) => r.d.slice(r.cuts[k], r.cuts[k + 1]);
const near = (a, b, by) => a.every((v, i) => Math.abs(v - b[i]) <= by);
const layerOf = (r, rgb, by = 6) => r.layers.find(l => l.of !== 'lines' && near(l.of, rgb, by));
const rgbOf = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const colours = (r) => r.palette.filter(p => p.of !== 'lines');
const listed = (r) => colours(r).map(p => p.of.join(' ')).join(', ');
const filled = (d, w, h) => rasterise(d, w, h).reduce((a, b) => a + b, 0);

/* What the drawing shows at each pixel's middle: the colour of the topmost
   layer there, as a number of the layer, or -1 where there is nothing. */
function shows(r, w, h) {
  const out = new Int16Array(w * h).fill(-1);
  r.layers.forEach((l, j) => { const m = rasterise(layerD(r, l), w, h); for (let i = 0; i < out.length; i++) if (m[i]) out[i] = j; });
  return out;
}

/* How much of the picture is shown in its true colour (truth(x, y) at each
   pixel's middle), and how many pixels have nothing. */
function fidelity(r, w, h, truth) {
  const s = shows(r, w, h);
  let right = 0, bare = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = s[y * w + x];
    if (j < 0) { bare++; continue; }
    if (near(rgbOf(r.layers[j].color), truth(x + 0.5, y + 0.5), 12)) right++;
  }
  return { right: right / (w * h), bare };
}

const WHITE = [255, 255, 255], RED = [214, 48, 40], BLUE = [38, 92, 200], YELLOW = [250, 206, 40], GREEN = [60, 160, 70], INK = [18, 18, 18];
INK.black = true;

// ── Flat colours ─────────────────────────────────────────────────────────────
{
  const W = 200, H = 140;
  const at = (x, y) => {
    if (Math.hypot(x - 60, y - 60) <= 32) return RED;
    if (x > 110 && x < 180.3 && y > 25 && y < 80) return BLUE;
    const d = Math.hypot(x - 145, y - 108);
    if (d <= 24 && d >= 12) return YELLOW;
    return WHITE;
  };
  const im = colourImage(W, H, at), go = open(im), r = go({}, true);
  check('flat: the four colours, each as it is', colours(r).length === 4 && [WHITE, RED, BLUE, YELLOW].every(c => colours(r).some(p => near(p.of, c, 3))),
    colours(r).map(p => p.of.join(' ')).join(', '));
  check('flat: no black lines where there are none', !r.palette.some(p => p.of === 'lines') && !r.layers.some(l => l.of === 'lines'));
  const share = (c) => { let n = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (at(x + 0.5, y + 0.5) === c) n++; return n / (W * H); };
  check('flat: each colour\'s share of the picture is right within 1 %',
    [WHITE, RED, BLUE, YELLOW].every(c => Math.abs(colours(r).find(p => near(p.of, c, 3)).share - share(c)) < 0.01));
  check('flat: the largest colour is at the bottom, and so on up',
    r.layers.map(l => colours(r).findIndex(p => p.of.join() === l.of.join())).every((v, i) => v === i) && near(r.layers[0].of, WHITE, 3));
  check('flat: the palette says which colour is the paper', colours(r).filter(p => p.paper).length === 1 && near(colours(r).find(p => p.paper).of, WHITE, 3));
  const f = fidelity(r, W, H, at);
  check('flat: over 99 % of the picture shows its true colour, and no gap shows between two', f.right > 0.99 && f.bare === 0, `${(100 * f.right).toFixed(2)} %, ${f.bare} px bare`);
  const rad = samples(parse(layerD(r, layerOf(r, RED)))).map(([x, y]) => Math.hypot(x - 60, y - 60));
  check('flat: the disc is round and its own size (within 0.35 px)', Math.max(...rad.map(v => Math.abs(v - 32))) < 0.35, Math.max(...rad.map(v => Math.abs(v - 32))).toFixed(3));
  const blue = samples(parse(layerD(r, layerOf(r, BLUE)))).filter(p => p[1] > 40 && p[1] < 65 && p[0] > 150).map(p => p[0]);
  check('flat: an edge a third of the way into a pixel is found there (within 0.12 px of 180.3)', blue.length > 10 && blue.every(x => Math.abs(x - 180.3) < 0.12), `${Math.min(...blue).toFixed(2)} to ${Math.max(...blue).toFixed(2)}`);
  const ring = layerD(r, layerOf(r, YELLOW));
  check('flat: a ring has its hole', parse(ring).length === 2 && !inside(ring, 145, 108) && inside(ring, 145, 90));
  // What lies at the bottom runs along the picture's edge, corners and all.
  const paper = parse(pieceD(r, r.layers[0].from)), ends = paper[0].map(c => [c[6], c[7]]);
  check('flat: the paper ends at the picture\'s own edge, with its corners sharp',
    [[0, 0], [W, 0], [W, H], [0, H]].every(q => ends.some(e => Math.hypot(e[0] - q[0], e[1] - q[1]) < 0.01)) &&
    samples([paper[0]]).every(p => p[0] > -0.01 && p[1] > -0.01 && p[0] < W + 0.01 && p[1] < H + 0.01));
  const pv = r.preview, px = (x, y) => [...pv.data.subarray(4 * (y * pv.width + x), 4 * (y * pv.width + x) + 4)];
  check('flat: the map as a picture has the colours in their places', pv.width === W && pv.height === H && near(px(60, 60), RED.concat(255), 4) && near(px(5, 5), WHITE.concat(255), 4) && near(px(145, 90), YELLOW.concat(255), 4));
  check('flat: each piece has its slice of the path, its box and its seed', r.cuts.length === r.n + 1 && r.boxes.length === 4 * r.n && r.seeds.length === 2 * r.n && r.cuts[r.n] === r.d.length);

  // As a JPEG keeps it, with the colour smeared over 2 × 2 pixels, and noisy.
  const bled = open(chromaBleed(im))({});
  const fb = fidelity(bled, W, H, at);
  check('JPEG: colour smeared over 2 × 2 pixels makes no colour of its own', colours(bled).length === 4 && fb.right > 0.985 && fb.bare === 0, `${colours(bled).length} colours, ${(100 * fb.right).toFixed(2)} %`);
  const noisy = { width: W, height: H, rgba: im.rgba.slice() }, dice = rng(5);
  for (let i = 0; i < noisy.rgba.length; i++) if (i % 4 !== 3) noisy.rgba[i] += Math.round((dice() * 2 - 1) * 9);
  const rn = open(noisy)({}), fn = fidelity(rn, W, H, at);
  check('noise: of up to 9 levels in each channel, it is still four colours', colours(rn).length === 4 && fn.right > 0.985 && fn.bare === 0, `${colours(rn).length} colours, ${(100 * fn.right).toFixed(2)} %, ${rn.n} pieces`);
  for (const [what, q] of [['noise: a camera\'s, of 14 levels', noise(im, 14, 5)], ['soft: out of focus, with edges 7 px wide', soft(im, 5)]]) {
    const u = open(q)({});
    check(`${what}, makes no colour and no piece of its own`, colours(u).length === 4 && u.n === 5, `${colours(u).length} colours, ${u.n} pieces`);
  }
  const two = open(noise(colourImage(160, 80, (x) => (x < 80 ? [200, 170, 120] : [200, 190, 150]), 1), 6, 5))({});
  check('noise: and two shades it nearly hides are told apart', colours(two).length === 2 && two.n === 2, listed(two));
  const seed = (c) => { const k = layerOf(r, c).from; return [r.seeds[2 * k], r.seeds[2 * k + 1]]; }, [sx, sy] = seed(RED), [bx, by] = seed(BLUE);
  check('flat: a piece\'s seed lies deep in it: a disc\'s near its middle, a box\'s midway between its long sides', Math.hypot(sx - 60, sy - 60) < 3 && Math.abs(by - 52.5) < 2 && bx > 135 && bx < 155, `${sx},${sy} and ${bx},${by}`);
}

// ── A field worked out in squares ────────────────────────────────────────────
{
  // The outline of a large shape runs through several of the squares of 64
  // pixels it is worked out in, and shows nowhere that it does.
  const W = 260, H = 220, r = open(colourImage(W, H, (x, y) => (Math.hypot(x - 130, y - 110) <= 90 ? RED : WHITE)))({ smooth: 2 });
  const off = samples(parse(layerD(r, layerOf(r, RED)))).map(([x, y]) => Math.abs(Math.hypot(x - 130, y - 110) - 90));
  check('squares: a disc across several is round, much smoothed as it is (within 0.25 px)', Math.max(...off) < 0.25, Math.max(...off).toFixed(3));
  const e = open(colourImage(192, 100, (x) => (x < 64 ? RED : WHITE), 1))({ smooth: 1 });
  const xs = samples(parse(layerD(e, layerOf(e, RED)))).filter(p => p[0] > 40 && p[1] > 10 && p[1] < 90).map(p => p[0]);
  check('squares: an edge where two of them meet is straight, and there (within 0.1 px)', xs.length > 10 && xs.every(x => Math.abs(x - 64) < 0.1), `${Math.min(...xs).toFixed(3)} to ${Math.max(...xs).toFixed(3)}`);
}

// ── Black lines over colours ─────────────────────────────────────────────────
{
  const W = 220, H = 150;
  const NAVY = [28, 40, 96], BROWN = [92, 44, 30];
  // A house: a red wall and a brown roof that meet under a black line, on
  // blue sky and green grass that meet with no line between.
  const at = (x, y) => {
    const wall = x > 60 && x < 150 && y > 70 && y < 120, onWall = wall && (x < 63 || x > 147 || y < 73 || y > 117);
    const roof = y > 30 && y < 70 && Math.abs(x - 105) < (y - 30) * 1.3 + 4;
    if (onWall) return INK;
    if (wall) return RED;
    if (roof) return Math.abs(x - 105) > (y - 30) * 1.3 + 0.5 || y > 68.5 ? INK : BROWN;
    if (Math.hypot(x - 185, y - 35) <= 14) return NAVY;
    return y < 100 ? [150, 205, 245] : GREEN;
  };
  const im = chromaBleed(colourImage(W, H, at)), go = open(im), r = go({});
  check('lines: the black lines are one layer, on top of the colours', r.layers[r.layers.length - 1].of === 'lines' && r.layers.filter(l => l.of === 'lines').length === 1);
  check('lines: the colours are the six there are', colours(r).length === 6 && [RED, BROWN, NAVY, GREEN, [150, 205, 245]].every(c => colours(r).some(p => near(p.of, c, 8))) || colours(r).length === 5 && [RED, BROWN, NAVY, GREEN, [150, 205, 245]].every(c => colours(r).some(p => near(p.of, c, 8))),
    colours(r).map(p => p.of.join(' ')).join(', '));
  const lines = rasterise(layerD(r, r.layers[r.layers.length - 1]), W, H), truth = new Uint8Array(W * H);
  for (let i = 0; i < truth.length; i++) truth[i] = im.truth[i] > 0.5 ? 1 : 0;
  check('lines: and lie where they were drawn (overlap over 0.85)', overlap(lines, truth) > 0.85, overlap(lines, truth).toFixed(3));
  check('lines: the dark navy disc is a colour, not black', !lines[35 * W + 185] && layerOf(r, NAVY, 10) !== undefined);
  // What each covers: of the picture, and of what is seen of it.
  {
    const all = r.palette.reduce((a, p) => a + p.share, 0), last = r.palette[r.palette.length - 1];
    const seen = (test) => { let n = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (test(at(x + 0.5, y + 0.5))) n++; return n / (W * H); };
    const of = (c) => (r.palette.find(p => p.of !== 'lines' && near(p.of, c, 10)) || {}).share || 0;
    check('lines: the shares of the colours and the lines add up to the whole', Math.abs(all - 1) < 1e-6, all.toFixed(6));
    check('lines: the black lines have the share they cover', last.of === 'lines' && Math.abs(last.share - seen(c => c === INK)) < 0.012, `${last.share.toFixed(4)} for ${seen(c => c === INK).toFixed(4)}`);
    check('lines: and a colour what is seen of it beside them', [RED, BROWN, NAVY, GREEN].every(c => Math.abs(of(c) - seen(q => q === c)) < 0.012),
      [RED, BROWN, NAVY, GREEN].map(c => `${of(c).toFixed(4)} for ${seen(q => q === c).toFixed(4)}`).join(', '));
  }
  // Without them, the colours meet under where they were.
  const bare = go({ paints: [{ from: 'lines', to: null }] }), s = shows(bare, W, H);
  check('lines: left out, no gap shows where they ran', !bare.layers.some(l => l.of === 'lines') && !s.includes(-1), `${[...s].filter(v => v < 0).length} px bare`);
  const under = bare.layers[s[72 * W + 100]];
  check('lines: under the line between them lies the wall or the roof', near(rgbOf(under.color), RED, 8) || near(rgbOf(under.color), BROWN, 8), under.color);
  check('lines: how wide the lines are', r.stroke > 2 && r.stroke < 4.5, r.stroke.toFixed(2));
  const wide = go({ threshold: 0.3 }), thin = go({ threshold: 0.75 });
  const area = (q) => rasterise(layerD(q, q.layers[q.layers.length - 1]), W, H).reduce((a, b) => a + b, 0);
  check('lines: Line weight makes them bolder and thinner', area(wide) > area(r) && area(thin) < area(r), `${area(thin)} < ${area(r)} < ${area(wide)} px`);

  // What a black line shades is a grey, and here is a part in that very grey.
  const ring = open(colourImage(140, 90, (x, y) => (Math.abs(Math.hypot(x - 45, y - 45) - 28) <= 1.5 ? INK : x > 90 && x < 130 && y > 15 && y < 75 ? [150, 150, 152] : WHITE)))({});
  check('lines: the shade beside a black line is no part in the grey it is like', colours(ring).length === 2 && ring.n === 3, `${ring.n} pieces, ${listed(ring)}`);
  // A bar too wide for the colours beside it to meet under it.
  const bar = open(colourImage(160, 90, (x) => (x > 60 && x < 84 ? INK : x < 72 ? RED : BLUE))), without = bar({ paints: [{ from: 'lines', to: null }] });
  check('lines: a bar 24 px wide left out, what was beside it closes over', !without.layers.some(l => l.of === 'lines') && !shows(without, 160, 90).includes(-1), `${[...shows(without, 160, 90)].filter(v => v < 0).length} px bare`);
  const out = bar({ ops: [{ id: 1, remove: [72, 45] }] });
  check('lines: and so it does over a bar taken out by hand', !out.layers.some(l => l.of === 'lines') && out.n === 2 && !shows(out, 160, 90).includes(-1), `${[...shows(out, 160, 90)].filter(v => v < 0).length} px bare`);
  const pv = bar({}, true).preview, mid = [...pv.data.subarray(4 * (45 * 160 + 72), 4 * (45 * 160 + 72) + 4)];
  check('lines: the map as a picture has them on top', near(mid, INK.concat(255), 3), mid.join(' '));
}

// ── Where two colours meet in a JPEG ─────────────────────────────────────────
{
  // A disc in one strong colour on another, as a JPEG of quality q keeps them.
  // It smears the colours but not the brightness, so between orange and dark
  // blue there are pixels nearly black; and a line drawn there is black still.
  const disc = (a, b, r, q, o = {}) => jpeg(colourImage(o.size || 96, o.size || 96, (x, y) => {
    const [cx, cy] = o.at || [48, 47], e = Math.hypot(x - cx, y - cy) - r;
    return o.line && Math.abs(e) < o.line / 2 ? o.ink : e < 0 ? b : o.third && x > cx ? o.third : a;
  }, o.ss || 4), q);
  const black = (im) => { const r = open(im)({}), l = r.layers.find(l => l.of === 'lines'); return l ? filled(layerD(r, l), im.width, im.height) : 0; };
  const edges = [
    ['orange and dark blue', disc([250, 180, 5], [0, 60, 120], 32, 70)],
    ['the same, with one black pixel in 51', disc([239, 156, 2], [21, 67, 133], 31.3, 73, { size: 112, at: [59.5, 51.2], ss: 3 })],
    ['yellow and violet', disc([255, 175, 45], [70, 25, 150], 33, 65)],
    ['lilac and dark green', disc([175, 165, 220], [40, 80, 20], 30, 45)],
  ].map(([what, im]) => [what, black(im)]);
  check('JPEG: the edge between two strong colours is no black line', edges.every(e => e[1] === 0), edges.map(e => `${e[0]} ${e[1]} px`).join(', '));
  const lines = [
    ['black, between dark red and blue', [105, 40, 25], [5, 20, 205], 27, 45, { line: 1.7, ink: [0, 0, 0] }],
    ['dark grey, between two violets', [90, 0, 240], [50, 20, 140], 33, 55, { line: 2.3, ink: [30, 30, 30] }],
    ['between dark blue and dark brown', [5, 30, 95], [70, 35, 25], 30, 60, { line: 2.2, ink: [20, 20, 20] }],
    ['between dark green, dark violet and white', [5, 50, 40], [90, 5, 85], 28, 45, { line: 1.7, ink: [35, 35, 35], third: WHITE }],
    ['grey, between two dark reds and white', [135, 0, 55], [120, 20, 25], 31, 90, { line: 3, ink: [40, 40, 40], third: WHITE }],
  ].map(([what, a, b, r, q, o]) => [what, black(disc(a, b, r, q, o)) / (2 * Math.PI * r * o.line)]);
  check('JPEG: and a black line there, or beside a third colour, is one (over 0.6 of it)', lines.every(e => e[1] > 0.6), lines.map(e => `${e[0]} ${e[1].toFixed(2)}`).join(', '));

  // A line under a pixel wide is nowhere quite black, but no two colours make it.
  const hairs = [[WHITE, [135, 235, 165], 37, 65], [[85, 110, 180], [85, 110, 180], 34, 0]].map(([a, b, r, q]) => {
    const im = colourImage(96, 96, (x, y) => { const e = Math.hypot(x - 48, y - 47) - r; return Math.abs(e) < 0.4 ? [40, 40, 40] : e < 0 ? b : a; });
    const g = open(q ? jpeg(im, q) : im)({}), l = g.layers.find(q => q.of === 'lines');
    let on = 0;
    if (l) { const m = rasterise(layerD(g, l), 96, 96); for (let t = 0; t < 200; t++) { const x = 48 + r * Math.cos(t * Math.PI / 100), y = 47 + r * Math.sin(t * Math.PI / 100); if ([-0.7, 0, 0.7].some(u => [-0.7, 0, 0.7].some(v => m[Math.floor(y + v) * 96 + Math.floor(x + u)]))) on++; } }
    return on / 200;
  });
  check('JPEG: a black line 0.8 px wide on colours is black nearly all along', hairs.every(v => v > 0.9), hairs.map(v => v.toFixed(2)).join(', '));
  // Thin black strokes, not so black as a thick one, beside a part in a colour nearly black.
  const night = open(jpeg(colourImage(120, 80, (x, y) => (Math.abs(Math.hypot(x - 28, y - 30) - 18) < 2 || y > 55 && y < 72 && x > 10 && x < 110 && x % 14 < 2.2 ? [13, 13, 13] : x > 60 && x < 110 && y > 10 && y < 45 ? [24, 21, 45] : WHITE)), 75))({});
  const nl = night.layers.find(q => q.of === 'lines');
  check('JPEG: thin black strokes stay black beside a colour that is nearly black, and it a colour', !!nl && nl.to - nl.from === 8 && !!layerOf(night, [24, 21, 45], 10), night.layers.map(l => `${l.of === 'lines' ? 'lines ' : ''}${l.color} (${l.to - l.from})`).join(', '));

  // The shades between a black line and the colours it crosses are no colours.
  const crossed = [[[95, 200, 65], [20, 255, 250], 40, 2.3], [[225, 150, 150], [195, 180, 60], 45, 2.3], [[235, 20, 230], [165, 155, 80], 40, 2.2]].map(([a, b, q, lw]) =>
    open(jpeg(colourImage(96, 80, (x, y) => (Math.abs((x + y / 3) % 28 - 12) < lw / 2 ? [15, 15, 15] : y < 40 ? a : b)), q))({}));
  check('JPEG: two colours that black lines cross are two', crossed.every(r => colours(r).length === 2 && r.layers.some(l => l.of === 'lines')), crossed.map(listed).join(' | '));
  // Outlines with a felt pen, wide where they meet and no blacker than this.
  const PEN = Object.assign([48, 48, 57], { black: true }), felt = colourImage(240, 160, (x, y) => { const a = Math.hypot(x - 80, y - 80) - 50, b = Math.max(Math.abs(x - 160) - 50, Math.abs(y - 80) - 40); return Math.abs(a) < 6 || Math.abs(b) < 6 ? PEN : a < 0 ? RED : b < 0 ? BLUE : WHITE; }, 2);
  const penned = open(felt)({ colour: true });
  check('felt pen: thick outlines are the black lines all over, and there is no second black among the colours', colours(penned).length === 3 && penned.palette.some(p => p.of === 'lines'), listed(penned));

  // Grey lettering, whose strokes a JPEG makes darker in places than they are.
  const text = (g, lw, q) => colourImage(110, 70, (x, y) => (y > 14 && y < 56 && x > 8 && x < 102 && ((x - 8) % 11 < lw || Math.abs(y - 35) < lw / 2) ? g : WHITE));
  const greys = [noise(chromaBleed(text([89, 90, 83], 2)), 5, 5), jpeg(text([100, 104, 100], 2), 75), noise(jpeg(text([92, 89, 85], 2.2), 75), 2, 5)].map(im => open(im)({}));
  check('JPEG: thin grey lettering is grey, not black', greys.every(r => colours(r).length === 2 && !r.layers.some(l => l.of === 'lines')), greys.map(r => r.layers.map(l => (l.of === 'lines' ? 'lines ' : '') + l.color).join(' ')).join(' | '));
}

// ── Thin lines in colours, as felt pens draw ─────────────────────────────────
{
  const W = 200, H = 120, pens = [[210, 40, 50], [40, 80, 200], [30, 150, 70], [150, 60, 170]];
  const wave = (k) => (x) => 20 + 25 * k + 7 * Math.sin(x / 14 + k);
  const at = (x, y) => { for (let k = 0; k < 4; k++) if (x > 12 && x < 188 && Math.abs(y - wave(k)(x)) <= 0.9) return pens[k]; return WHITE; };
  const r = open(chromaBleed(colourImage(W, H, at)))({ specks: 6 });
  const hue = (c) => { const [, a, b] = C.oklab(c[0], c[1], c[2]); return Math.atan2(b, a); };
  const found = pens.map(p => r.layers.filter(l => l.of !== 'lines' && !near(l.of, WHITE, 8)).find(l => Math.abs(Math.atan2(Math.sin(hue(l.of) - hue(p)), Math.cos(hue(l.of) - hue(p)))) < 0.35));
  check('pens: four lines 1.8 px wide are four colours on white, none black', found.every(Boolean) && new Set(found).size === 4 && colours(r).length === 5 && !r.layers.some(l => l.of === 'lines'),
    r.layers.map(l => l.color).join(' '));
  check('pens: and each is one unbroken piece', found.every(l => l && l.to - l.from === 1), found.map(l => (l ? l.to - l.from : '-')).join(' '));
  const width = (l, k) => { const m = rasterise(layerD(r, l), W, H); let n = 0; for (let y = 0; y < H; y++) for (let x = 50; x < 150; x++) n += m[y * W + x]; let len = 0; for (let x = 50; x < 150; x += 0.1) len += Math.hypot(0.1, wave(k)(x + 0.1) - wave(k)(x)); return n / len; };
  const w = found.map((l, k) => (l ? width(l, k) : 0));
  check('pens: as wide as drawn (within 0.6 px of 1.8)', w.every(v => Math.abs(v - 1.8) < 0.6), w.map(v => v.toFixed(2)).join(' '));
}

// ── Lines about a pixel wide ─────────────────────────────────────────────────
{
  // Three waves, each in its own colour. With hardly a pixel that is all in
  // the line's colour, that colour is known by the mixtures it is in.
  const W = 120, H = 80, three = [RED, BLUE, GREEN], wave = (k, x) => 15 + 18 * k + 5 * Math.sin(x / 11 + k);
  const drawn = (lw) => colourImage(W, H, (x, y) => three[[0, 1, 2].find(k => Math.abs(y - wave(k, x)) <= lw / 2)] || WHITE);
  const hue = (c) => { const [, a, b] = C.oklab(c[0], c[1], c[2]); return Math.atan2(b, a); }, apart = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const mine = (r) => three.map(c => colours(r).filter(p => !near(p.of, WHITE, 8) && apart(hue(p.of), hue(c)) < 0.4));
  const tell = (r) => `${r.n} pieces, ${colours(r).map(p => `${p.of.join(' ')} ${(100 * p.share).toFixed(1)} %`).join(', ')}`;
  for (const [what, im] of [['0.7 px wide', drawn(0.7)], ['0.7 px wide, as a JPEG smears them', chromaBleed(drawn(0.7))], ['0.9 px wide', drawn(0.9)], ['1.2 px wide', drawn(1.2)], ['1 px wide, in a JPEG', jpeg(drawn(1), 85)], ['2 px wide, in a JPEG', jpeg(drawn(2), 75)]]) {
    const r = open(im)({}), own = mine(r);
    check(`thin: three lines in three colours, ${what}, have each its own`, colours(r).length === 4 && own.every(p => p.length === 1), tell(r));
    if (!/0.7/.test(what)) check(`thin: and each is one piece, ${what}`, r.n === 4 && own.every(p => p.length && r.layers.some(l => l.of === p[0].of && l.to - l.from === 1) || p.length), `${r.n - 1} pieces`);
  }
  const r = open(drawn(1.2))({}), own = mine(r).map(p => p[0]);
  check('thin: at 1.2 px the colour is the line\'s own (within 8 levels), not that of its paler edges', own.every((p, k) => p && near(p.of, three[k], 8)), tell(r));
  const share = three.map((c, k) => { let n = 0; for (let x = 0; x < W; x += 0.05) n += 1.2 * Math.hypot(1, 5 / 11 * Math.cos(x / 11 + k)) * 0.05; return n / (W * H); });
  check('thin: and its share is what the line covers, not the pixels it touches (within a tenth)', own.every((p, k) => p && Math.abs(p.share / share[k] - 1) < 0.1), own.map((p, k) => `${p ? (100 * p.share).toFixed(2) : '-'} for ${(100 * share[k]).toFixed(2)} %`).join(', '));
  // Thinner than half a pixel in places, a line keeps to its colour all along.
  const lone = [[[90, 45, 170], 0.9, 12], [[20, 195, 20], 0.6, 17], [[115, 30, 20], 0.9, 4]].map(([c, lw, specks]) => open(colourImage(120, 60, (x, y) => (Math.abs(y - wave(0, x)) <= lw / 2 || Math.hypot(x - 90, y - 45) < 9 ? c : WHITE)))({ specks }));
  check('thin: one in the colour of a disc is one piece with no gaps', lone.every(r => colours(r).length === 2 && r.n === 3), lone.map(tell).join(' | '));
  // In a colour near that of a large part of the picture, it is counted less than flat ground.
  const beside = open(jpeg(colourImage(120, 80, (x, y) => (Math.abs(y - wave(0, x)) <= 0.8 ? [105, 105, 65] : y > 44 && x > 20 && x < 100 ? [120, 100, 45] : WHITE)), 60))({});
  check('thin: one in a shade near a fill\'s adds one colour, not two', colours(beside).length === 3, tell(beside));
}

// ── Parts too small to keep ──────────────────────────────────────────────────
{
  const dots = (r) => colourImage(160, 120, (x, y) => (x > 90 ? (y > 20 && y < 100 && x < 150 ? BLUE : WHITE) : Math.hypot(x % 24 - 12, y % 24 - 12) <= r ? RED : WHITE));
  const go = open(dots(2.8)), all = go({ specks: 4 }), none = go({ specks: 40 }), fresh = open(dots(2.8))({ specks: 40 });
  check('specks: dots smaller than the limit go, their colour with them, and leave no hole', layerOf(all, RED) && colours(none).length === 2 && none.n === 2 && !shows(none, 160, 120).includes(-1), `${all.n} pieces, then ${none.n}, ${[...shows(none, 160, 120)].filter(v => v < 0).length} px bare`);
  check('specks: with another limit all is as if it had been that from the start', none.d === fresh.d && listed(none) === listed(fresh));
  // A hundred pieces of one size, each somewhere else within its pixels, under a limit of 8 px2: 9 px2 as squares, 6.4 as dashes thinner than a pixel.
  const left = (wide, high) => open(colourImage(200, 140, (x, y) => { if (y > 120) return x < 100 ? RED : BLUE; const i = Math.floor(x / 20), j = Math.floor(y / 12), u = x - 20.13 * i - 3, v = y - 12.11 * j - 5; return u >= 0 && u < wide && v >= 0 && v < high ? RED : WHITE; }))({ specks: 8 }).n - 3;
  const large = left(3, 3), slight = left(8, 0.8);
  check('specks: a part is as large as it is, not as the pixels it touches or fills', large === 100 && slight < 25, `${large} of 100 larger ones left, ${slight} smaller`);
  const grainy = open(noise(colourImage(160, 80, (x) => (x < 80 ? [235, 225, 205] : [205, 215, 225]), 1), 9, 5))({});
  check('specks: noise between two pale colours leaves none of one in the other', colours(grainy).length === 2 && grainy.n === 2, `${grainy.n} pieces`);
}

// ── Dark parts that are no black line ────────────────────────────────────────
{
  const W = 160, H = 110, PINE = [24, 62, 34], GREY = [96, 98, 104];
  // A dark green leaf that narrows to a tip, thin grey lettering, and one
  // black line.
  const at = (x, y) => {
    if (y > 84 && y < 87 && x > 10 && x < 150) return INK;
    if (x > 15 && x < 90 && Math.abs(y - 40) < (90 - x) * 0.3) return PINE;
    if (x > 105 && x < 145 && y > 20 && y < 60 && (Math.abs((x - 105) % 10 - 1) < 0.8)) return GREY;
    return WHITE;
  };
  const r = open(chromaBleed(colourImage(W, H, at)))({});
  const line = r.layers.find(l => l.of === 'lines');
  check('dark: the tip of a dark green leaf is green, and thin grey lettering grey', line && line.to - line.from === 1 && inside(layerD(r, line), 80, 85.5) && layerOf(r, PINE, 14) && inside(layerD(r, layerOf(r, PINE, 14)), 84, 40),
    r.layers.map(l => `${l.of === 'lines' ? 'lines ' : ''}${l.color} (${l.to - l.from})`).join(', '));
}

// ── Nothing where the picture is transparent ─────────────────────────────────
{
  const W = 90, H = 90, im = image(W, H, () => true, 1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let k = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (Math.hypot(x + (i + 0.5) / 4 - 45, y + (j + 0.5) / 4 - 45) <= 30) k++;
    const o = 4 * (y * W + x);
    im.rgba[o] = 40; im.rgba[o + 1] = 90; im.rgba[o + 2] = 200; im.rgba[o + 3] = Math.round(255 * k / 16);
  }
  const r = open(im)({}), rad = samples(parse(r.d)).map(([x, y]) => Math.hypot(x - 45, y - 45));
  check('transparent: a disc on nothing is one shape in its colour, with no paper under it', r.n === 1 && r.layers.length === 1 && near(r.layers[0].of, [40, 90, 200], 3) && !colours(r).some(p => p.paper), r.layers.map(l => l.color).join(' '));
  check('transparent: its soft edge is where half of it is there (within 0.3 px)', Math.max(...rad.map(v => Math.abs(v - 30))) < 0.3, Math.max(...rad.map(v => Math.abs(v - 30))).toFixed(3));
}

// ── How many colours ─────────────────────────────────────────────────────────
{
  const W = 240, H = 60, six = [[220, 50, 45], [235, 110, 60], [250, 200, 60], [70, 160, 80], [50, 110, 200], [120, 70, 170]];
  const go = open(colourImage(W, H, (x) => six[Math.min(5, Math.floor(x / 40))], 2));
  const at = [0, 6, 5, 4, 3, 2].map(k => colours(go({ colours: k })).map(p => p.of));
  check('count: as many as there are to see, or as many as asked for', at.map(p => p.length).join(' ') === '6 6 5 4 3 2', at.map(p => p.length).join(' '));
  const kept = at.slice(2).map((p, i) => p.filter(c => at[i + 1].some(q => near(c, q, 0))).length);
  check('count: one colour fewer is two of them made one, the others as they were', kept.every((n, i) => n === at[i + 2].length - 1), kept.join(' '));
  check('count: and no more than there are', colours(go({ colours: 12 })).length === 6);
  check('count: with no colour that has most of the picture\'s edge there is no paper', colours(go({})).every(p => !p.paper));
  // Two small parts farther apart in colour than two large ones: made one, they lose less.
  const pairs = open(colourImage(180, 60, (x, y) => (Math.hypot(x - 20, y - 20) <= 7 ? [230, 120, 60] : Math.hypot(x - 45, y - 20) <= 7 ? [215, 85, 60] : x >= 125 ? [90, 170, 190] : x > 70 ? [90, 150, 210] : WHITE)))({ colours: 4 });
  check('count: of two pairs, that goes together which has less of the picture', [WHITE, [90, 170, 190], [90, 150, 210]].every(c => colours(pairs).some(p => near(p.of, c, 4))), listed(pairs));
  // A sky from dark to light and from blue to green: as many shades as asked for.
  const sky = open(colourImage(W, 120, (x, y) => [60 + y, 110 + y, 230 - 0.4 * x], 1));
  const n = [0, 4, 12, 20].map(k => colours(sky({ colours: k })).length);
  check('count: more shades of one are given where they are asked for', n[0] < 12 && n[1] === 4 && n[2] === 12 && n[3] === 20, n.join(' '));
}

// ── Edits on the map ─────────────────────────────────────────────────────────
{
  const W = 200, H = 130;
  // A yellow disc on a red box, both on white; a green box half against a
  // blue one; and a black line over the red.
  const at = (x, y) => {
    if (x > 20 && x < 100 && y > 95.5 && y < 99.5) return INK;
    if (Math.hypot(x - 60, y - 55) <= 16) return YELLOW;
    if (x > 20 && x < 100 && y > 20 && y < 110) return RED;
    if (x > 120 && x < 150 && y > 30 && y < 90) return GREEN;
    if (x >= 150 && x < 180 && y > 30 && y < 90) return BLUE;
    return WHITE;
  };
  const go = open(colourImage(W, H, at)), r0 = go({});
  let id = 0;
  const op = (o) => Object.assign({ id: ++id }, o);
  const shown = (r, x, y) => { let c = null; for (const l of r.layers) if (inside(layerD(r, l), x, y)) c = l.color; return c; };
  const is = (c, rgb) => !!c && near(rgbOf(c), rgb, 8);

  // Every piece is found again by its seed, and by it alone goes.
  const own = [], gone = [];
  for (const l of r0.layers) for (let k = l.from; k < l.to; k++) {
    const x = r0.seeds[2 * k], y = r0.seeds[2 * k + 1];
    own.push(inside(pieceD(r0, k), x, y));
    if (l === r0.layers[0]) continue;
    const r = go({ ops: [op({ remove: [x, y] })] });
    gone.push(r.n === r0.n - 1 && !is(shown(r, x, y), rgbOf(l.color)));
  }
  check('edits: each piece\'s seed lies in the piece', own.length === r0.n && own.every(Boolean), `${own.filter(Boolean).length} of ${r0.n}`);
  check('edits: taken out by its seed, that piece goes and no other', gone.length === r0.n - 1 && gone.every(Boolean), gone.join(' '));

  const disc = go({ ops: [op({ remove: [60, 55] })] });
  check('edits: what lay round a part taken out closes over it', is(shown(disc, 60, 55), RED) && parse(layerD(disc, layerOf(disc, RED))).length === 1);
  const green = go({ ops: [op({ remove: [135, 60] })] });
  check('edits: with two neighbours, each comes in from its own side', is(shown(green, 146, 60), BLUE) && is(shown(green, 123, 60), WHITE) && !shows(green, W, H).includes(-1));
  const paper = go({ ops: [op({ remove: [5, 5] })] });
  check('edits: the paper taken out leaves nothing', shown(paper, 5, 5) === null && shown(paper, 190, 120) === null && is(shown(paper, 60, 30), RED));
  const line = go({ ops: [op({ remove: [60, 97.5] })] });
  check('edits: the black line taken out, the red is whole under it', !line.layers.some(l => l.of === 'lines') && is(shown(line, 60, 97.5), RED));

  const beneath = go({ ops: [op({ remove: [60, 97.5], of: 'colours' })] }), only = go({ ops: [op({ remove: [60, 55], of: 'lines' })] });
  check('edits: told which it is, the red goes from under the black line and the line stays', is(shown(beneath, 60, 97.5), INK) && !is(shown(beneath, 60, 30), RED) && beneath.layers.some(l => l.of === 'lines'));
  check('edits: and a black line where there is none is nothing to take out', only.d === r0.d);

  const rub = go({ ops: [op({ erase: { r: 6, pts: [40, 97, 40, 30] } })] });
  check('edits: what is erased is paper, black lines and all', is(shown(rub, 40, 60), WHITE) && is(shown(rub, 40, 97.5), WHITE) && is(shown(rub, 60, 30), RED));
  const pen = go({ ops: [op({ draw: { r: 5, pts: [30, 97.5, 90, 97.5], paint: BLUE } })] });
  check('edits: a stroke in a colour goes under the black lines', is(shown(pen, 60, 97.5), INK) && is(shown(pen, 60, 94.5), BLUE) && is(shown(pen, 60, 101), BLUE));
  const black = go({ ops: [op({ draw: { r: 3, pts: [125, 60, 175, 60], paint: 'lines' } })] });
  check('edits: and a stroke in the black lines on top', is(shown(black, 135, 60), INK) && is(shown(black, 165, 60), INK) && black.layers[black.layers.length - 1].to - black.layers[black.layers.length - 1].from === 2);
  const mended = go({ ops: [op({ erase: { r: 3, pts: [60, 90, 60, 105] } }), op({ draw: { r: 2, pts: [50, 97.5, 70, 97.5], paint: 'lines' } })] });
  check('edits: a gap rubbed in the line and drawn over is one line again', mended.layers[mended.layers.length - 1].to - mended.layers[mended.layers.length - 1].from === 1 && is(shown(mended, 60, 97.5), INK));

  const all = [op({ remove: [60, 55] }), op({ erase: { r: 5, pts: [135, 25, 135, 95] } }), op({ draw: { r: 4, pts: [25, 40, 95, 40], paint: YELLOW } }), op({ remove: [60, 97.5] }), op({ remove: [30, 40] }), op({ draw: { r: 3, pts: [110, 10, 110, 120], paint: 'lines' } })];
  let last = null;
  for (let i = 1; i <= all.length; i++) last = go({ ops: all.slice(0, i) });
  const once = open(colourImage(W, H, at))({ ops: all });
  check('edits: made one by one or all at once, they give the same drawing', last.d === once.d && last.layers.map(l => l.color).join() === once.layers.map(l => l.color).join());
  check('edits: the result says which edit it goes as far as', once.ops === all[all.length - 1].id && r0.ops === 0);
  check('edits: taken back, the drawing is as it was', go({ ops: [] }).d === r0.d);
  const again = go({ ops: [op({ remove: [60, 55] })] });
  check('edits: only the colours an edit touches are traced again', again.stages.filter(s => /^Tracing/.test(s)).length === 1, again.stages.join(' > '));
}

// ── The colours changed ──────────────────────────────────────────────────────
{
  const W = 150, H = 80, SKY = [120, 180, 240], SEA = [90, 150, 225];
  const at = (x, y) => (Math.hypot(x - 30, y - 40) <= 18 ? RED : y > 50 ? SEA : x > 70 && y > 20 && y < 60 ? GREEN : SKY);
  const go = open(colourImage(W, H, at)), r0 = go({});
  const red = go({ paints: [{ from: RED, to: [10, 200, 190] }] });
  check('paints: a colour changed is shown in the new one, and its shape is the same', red.layers.some(l => l.color === '#0ac8be') && red.d === r0.d && red.palette.find(p => near(p.of, RED, 3)).show.join() === '10,200,190');
  const off = go({ paints: [{ from: [RED[0] + 5, RED[1] - 4, RED[2] + 5], to: [10, 200, 190] }] });
  check('paints: it is found by the colour nearest to it', off.layers.some(l => l.color === '#0ac8be'));
  check('paints: but not by another colour', go({ paints: [{ from: [255, 0, 255], to: [10, 200, 190] }] }).layers.every((l, i) => l.color === r0.layers[i].color));
  const one = go({ paints: [{ from: SEA, to: colours(r0).find(p => near(p.of, SKY, 3)).of }] }), both = one.layers.filter(l => near(rgbOf(l.color), SKY, 3));
  check('paints: two colours shown the same are one shape', one.layers.length === r0.layers.length - 1 && both.length === 1 && both[0].to - both[0].from === 1 && [45, 50, 55].every(y => inside(layerD(one, both[0]), 60, y)));
  const none = go({ paints: [{ from: RED, to: null }] });
  check('paints: a colour left out leaves nothing', none.layers.length === r0.layers.length - 1 && !none.layers.some(l => inside(layerD(none, l), 30, 40)) && none.palette.find(p => near(p.of, RED, 3)).show === null);
  check('paints: every colour left out is an empty drawing', go({ paints: colours(r0).map(p => ({ from: p.of, to: null })) }).n === 0);
  check('paints: as it was, the drawing is as before', go({}).d === r0.d);
  const two = go({ paints: [{ from: [255, 0, 255], to: [1, 2, 3] }, { from: GREEN, to: null }, { from: RED, to: [10, 200, 190] }] });
  check('paints: the palette says which of them each colour has', [[RED, 2], [GREEN, 1], [SKY, -1], [SEA, -1]].every(([c, j]) => two.palette.find(p => near(p.of, c, 3)).paint === j), two.palette.map(p => p.paint).join());
  const twice = go({ paints: [{ from: RED, to: [1, 200, 3] }, { from: [212, 50, 42], to: [200, 0, 200] }] });
  check('paints: of two for one colour the first holds', twice.layers.some(l => l.color === '#01c803') && !twice.layers.some(l => l.color === '#c800c8') && twice.palette.find(p => near(p.of, RED, 3)).paint === 0, twice.layers.map(l => l.color).join(' '));
  const dark = go({ ops: [{ id: 1, draw: { r: 4, pts: [90, 40, 130, 40], paint: 'lines' } }] }), top = dark.layers.filter(l => inside(layerD(dark, l), 110, 40)).pop();
  check('edits: a stroke in the black lines of a picture that has none is in the colour nearest to black', !!top && near(top.of, GREEN, 3) === false && colours(dark).some(p => near(p.of, top.of, 1)), top ? top.color : 'nothing there');
}

// ── A picture too large to work on whole ─────────────────────────────────────
{
  const W = 2600, H = 1800, im = { width: W, height: H, rgba: new Uint8ClampedArray(4 * W * H) };
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    const c = (x > 2300 && x < 2420 && y > 1600 && y < 1700) ? BLUE : WHITE, k = Math.max(0, Math.min(1, 800.5 - Math.hypot(x + 0.5 - 1300, y + 0.5 - 900)));
    for (let i = 0; i < 3; i++) im.rgba[o + i] = Math.round(c[i] + k * (RED[i] - c[i]));
    im.rgba[o + 3] = 255;
  }
  // The work it takes, by the processor's own clock: on a busy computer the wall's says little.
  const t = process.cpuUsage(), r = open(im)({}), used = process.cpuUsage(t), took = (used.user + used.system) / 1000;
  const rad = samples(parse(layerD(r, layerOf(r, RED)))).map(([x, y]) => Math.hypot(x - 1300, y - 900));
  check('large: 4.7 megapixels are worked on smaller, and drawn in their own pixels (within 0.6 px)', colours(r).length === 3 && r.scale < 2 && Math.max(...rad.map(v => Math.abs(v - 800))) < 0.6, `${Math.max(...rad.map(v => Math.abs(v - 800))).toFixed(3)} px off, scale ${r.scale.toFixed(2)}`);
  const lie = []; for (let k = 0; k < r.n; k++) lie.push(inside(pieceD(r, k), r.seeds[2 * k], r.seeds[2 * k + 1]));
  check('large: and each piece\'s seed is where it lies in the picture itself', lie.length === 3 && lie.every(Boolean), lie.join(' '));
  check('large: in under 15 s of work', took < 15000, `${(took / 1000).toFixed(1)} s`);
}

// ── Very many shapes ───────────────────────────────────────────────────────
{
  // A picture printed in dots: more of them than a call can have arguments.
  const im = colourImage(1600, 1600, (x, y) => (Math.floor(x) % 4 < 2 && Math.floor(y) % 4 < 2 ? RED : WHITE), 1);
  const r = open(im)({ specks: 0, smooth: 0 }), dots = layerOf(r, RED);
  check('160,000 dots: each is a shape', !!dots && dots.to - dots.from === 160000, r.layers.map(l => `${l.color} ${l.to - l.from}`).join(', '));
}

// ── What kind of picture ─────────────────────────────────────────────────────
{
  const look = (im, of) => { const posts = [], run = V.makeRunner(m => posts.push(m)); run({ type: 'source', width: im.width, height: im.height, buffer: im.rgba.slice().buffer }); run({ type: 'look', id: 7, of }); return posts[0]; };
  const drawing = image(300, 200, (x, y) => Math.abs(Math.hypot(x - 150, y - 100) - 60) < 1.5 || Math.abs(y - 180) < 1.5);
  const a = look(drawing);
  check('look: a line drawing has no colour, is not dark, and its light is even', a.type === 'look' && a.id === 7 && a.colour < 0.01 && a.lines > 0.005 && !a.dark && !a.uneven.paper, JSON.stringify(a));
  const b = look(colourImage(300, 200, (x, y) => (Math.hypot(x - 150, y - 100) < 50 ? RED : y > 150 ? GREEN : WHITE), 2));
  check('look: a coloured picture has colour, and no black lines', b.colour > 0.2 && b.lines === 0 && !b.dark, JSON.stringify(b));
  // The same drawing in the yellow light of a lamp.
  const lamp = look({ width: 300, height: 200, rgba: drawing.rgba.map((v, i) => v * [1, 0.91, 0.7, 1][i % 4]) });
  check('look: paper in the light of a lamp is no colour', lamp.colour < 0.01 && lamp.lines > 0.005 && !lamp.dark, JSON.stringify(lamp));
  const chalk = { width: 300, height: 200, rgba: drawing.rgba.map((v, i) => (i % 4 === 3 ? 255 : 30 + (255 - v) * 0.85)) };
  const c = look(chalk);
  check('look: light lines on a dark ground are told by their dark ground', c.dark && c.colour < 0.01, JSON.stringify(c));
  // The drawing on a sheet that lies on a table.
  const on = (table) => { const out = new Uint8ClampedArray(4 * 640 * 400); for (let y = 0, o = 0; y < 400; y++) for (let x = 0; x < 640; x++, o += 4) { const u = x - 170, v = y - 100, q = u >= 0 && v >= 0 && u < 300 && v < 200; for (let k = 0; k < 3; k++) out[o + k] = q ? drawing.rgba[4 * (v * 300 + u) + k] : table[k]; out[o + 3] = 255; } return { width: 640, height: 400, rgba: out }; };
  const wood = on([150, 105, 66]), slate = on([40, 44, 52]), alone = look(wood, drawing);
  check('look: a sheet on a table, given by itself, is judged by itself: no colour, not dark', look(wood).colour > 0.5 && look(slate).dark && alone.colour < 0.01 && alone.lines === a.lines && !look(slate, drawing).dark, JSON.stringify([look(wood), look(slate), alone]));
}

console.log(`\n${checks - failures.length}/${checks} checks passed`);
if (failures.length) { console.log('Failed:\n  ' + failures.join('\n  ')); process.exitCode = 1; }

#!/usr/bin/env node
/* vectorize.html's evening out of the light, in Node: vectorize-light.js on
   drawings lit unevenly by the test, whose lines and whose light are
   therefore known.

       node vectorize/tests/test-light.js

   Exit status 0 when every check passes. */
'use strict';

const path = require('path');
const V = require(path.join(__dirname, '../js/vectorize-trace.js'));
const { image, rasterise, rng, colourImage, overlap } = require('./pictures.js');
const L = V.light;

let checks = 0;
const failures = [];
function check(label, ok, detail) {
  checks++;
  if (!ok) failures.push(label);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${detail === undefined ? '' : ': ' + detail}`);
}

const W = 420, H = 300;

/* A drawing: rings, a wave and a box in black, a line in grey pencil. */
const INK = (x, y) => Math.abs(Math.hypot(x - 90, y - 90) - 45) < 1.6 || Math.abs(Math.hypot(x - 330, y - 200) - 60) < 1.6 ||
  Math.abs(y - 240 - 14 * Math.sin(x / 22)) < 1.6 || (x > 200 && x < 280 && y > 40 && y < 110 && !(x > 203 && x < 277 && y > 43 && y < 107));
const PENCIL = (x, y) => Math.abs(y - 160 - 10 * Math.cos(x / 30)) < 1.1 && x > 20 && x < 400;
const plain = (ss = 3) => {
  const a = image(W, H, INK, ss, 20), b = image(W, H, PENCIL, ss, 140);
  for (let i = 0; i < a.rgba.length; i++) if (i % 4 !== 3) a.rgba[i] = Math.min(a.rgba[i], b.rgba[i]);
  return a;
};

/* The picture in a light falling off to the lower right, with the shadow of
   something straight across a corner, soft over about 20 px. */
const lightAt = (x, y) => {
  const fall = 1 - 0.38 * (x / W) - 0.18 * (y / H), d = (x - 0.55 * W) * 0.8 + (y - 0.45 * H) * 0.6;
  return fall * (1 - 0.38 / (1 + Math.exp(-d / 5)));
};
function lit(im, light, tint = [1, 1, 1], noise = 0, seed = 3) {
  const out = im.rgba.slice(), r = rng(seed);
  for (let y = 0, o = 0; y < im.height; y++) for (let x = 0; x < im.width; x++, o += 4) {
    const k = light(x, y);
    for (let c = 0; c < 3; c++) out[o + c] = out[o + c] * k * tint[c] + (r() * 2 - 1) * noise;
  }
  return Object.assign({}, im, { rgba: out });
}
const masks = (im) => { const m = new Uint8Array(im.width * im.height); for (let i = 0; i < m.length; i++) m[i] = im.rgba[4 * i] < 150 ? 1 : 0; return m; };

const BASE = { detail: 2, smooth: 0.5, faint: 0, invert: false, black: false, threshold: 0.5, specks: 4, tolerance: 0.3, corners: 15, even: false, colour: false, colours: 0, ops: [], paints: [] };
function open(im) {
  const posts = [], run = V.makeRunner(m => posts.push(m));
  run({ type: 'source', width: im.width, height: im.height, buffer: im.rgba.slice().buffer });
  let id = 0;
  return (p) => {
    posts.length = 0;
    run({ type: 'run', id: ++id, maxWork: 10e6, params: Object.assign({}, BASE, p) });
    const r = posts.find(m => m.type === 'result');
    r.stages = posts.filter(m => m.type === 'progress').map(m => m.stage);
    return r;
  };
}

// ── The paper made white, and the ink left as dark as it is ──────────────────
{
  const im = plain(), photo = lit(im, lightAt, [1, 1, 1], 3), p = L.paperOf(photo, false), out = L.evenOut(photo, p, false);
  let worst = 255, sum = 0, n = 0;
  for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) {
    // Paper, well away from any line.
    let clear = true;
    for (let v = -4; v <= 4 && clear; v += 2) for (let u = -4; u <= 4; u += 2) if (im.rgba[4 * ((y + v) * W + x + u)] < 250) { clear = false; break; }
    if (!clear) continue;
    const v = out.rgba[4 * (y * W + x)];
    worst = Math.min(worst, v); sum += v; n++;
  }
  check('paper: white all over (no less than 232, and 250 in the mean), where the photograph has 86 to 255', worst >= 232 && sum / n > 250, `${worst}, mean ${(sum / n).toFixed(1)}`);
  const share = (img, k) => { let a = 0, m = 0; for (let i = 0; i < W * H; i++) if (im.rgba[4 * i] <= k) { a += img.rgba[4 * i]; m++; } return a / m; };
  check('ink: black lines stay as dark against their paper as they were drawn', Math.abs(share(out, 22) - 20) < 12, share(out, 22).toFixed(1));
  check('light: a photograph with a shadow across it is told to be unevenly lit', L.shadeOf(photo, p).uneven, JSON.stringify(L.shadeOf(photo, p)));

  // Traced: one line weight for the light and the shade.
  const go = open(photo), truth = rasterise(open(im)({}).d, W, H);
  const raw = overlap(rasterise(go({}).d, W, H), truth), even = go({ even: true }), ov = overlap(rasterise(even.d, W, H), truth);
  check('traced: with its light evened out it is the drawing itself (overlap over 0.93), and without it is not', ov > 0.93 && raw < 0.4, `${ov.toFixed(3)} against ${raw.toFixed(3)}`);
  check('traced: the light is evened out once, not with every change', even.stages[0] === 'Evening out the light' && !go({ even: true, threshold: 0.45 }).stages.includes('Evening out the light') && !go({ even: true, black: true }).stages.includes('Evening out the light'));
  check('traced: and as the picture is where that is asked for again', overlap(rasterise(go({}).d, W, H), truth) === raw);
  const black = go({ even: true, black: true }), both = im.rgba.filter((v, i) => i % 4 === 0).map(v => (v < 100 ? 1 : 0));
  check('traced: black lines only, the pencil line left out', overlap(rasterise(black.d, W, H), both) > 0.8, overlap(rasterise(black.d, W, H), both).toFixed(3));
}

// ── The grain of paper in the shade is no line ───────────────────────────────
{
  const photo = lit(plain(), lightAt, [1, 1, 1], 11), r = open(photo)({ even: true, faint: 70, smooth: 0.7 });
  check('grain: brightened with the paper in the shade, it is not brought up as faint lines are', r.n <= 9, `${r.n} pieces`);
  const deep = lit(plain(), (x) => (x > W / 2 ? 0.34 : 1), [1, 1, 1], 11), d = open(deep)({ even: true, faint: 70, smooth: 0.7 });
  check('grain: nor in a deep shade', d.n <= 14, `${d.n} pieces`);
}

// ── The light's own tint ─────────────────────────────────────────────────────
{
  const LAMP = [1, 0.85, 0.62], WINDOW = [0.78, 0.9, 1], mix = (s) => LAMP.map((v, i) => v + (WINDOW[i] - v) * s), faint = { faint: 70, smooth: 0.7 };
  // A drawing on paper of a colour, its ink as dark as it was, in a light with a tint that falls off.
  const by = (im, tint, paper = [255, 255, 255]) => {
    const out = im.rgba.slice(), r = rng(9);
    for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) { const t = tint(x, y), k = 1 - 0.35 * (x / W) - 0.1 * (y / H); for (let c = 0; c < 3; c++) out[o + c] = Math.min(im.rgba[o + c], paper[c]) * k * t[c] + (r() * 2 - 1) * 3; }
    return Object.assign({}, im, { rgba: out });
  };
  const traced = (im, p) => rasterise(open(im)(Object.assign({}, faint, p)).d, W, H), near = (name, im, photo, p) => [name, overlap(traced(photo, Object.assign({ even: true }, p)), traced(im, p))];
  const im = plain(), ink = image(W, H, INK, 3, 20), say = (a) => a.map(([k, ov]) => `${k} ${ov.toFixed(2)}`).join(', ');
  const lights = [['a lamp', () => LAMP], ['a window', () => WINDOW], ['both', (x) => mix(1 / (1 + Math.exp(-(x - W / 2) / 40)))]].map(([k, tint]) => near(k, im, by(im, tint)));
  check('tint: by a lamp, by a window and by both at once the drawing is what it is in white light, its pencil line too (overlap over 0.9)', lights.every(q => q[1] > 0.9), say(lights));
  const papers = [['brown paper', [190, 150, 105]], ['a yellow pad', [255, 240, 150]], ['a red card', [205, 45, 40]]].map(([k, c]) => [k, by(ink, () => [1, 1, 1], c)]);
  const lifted = papers.map(([k, photo]) => near(k, ink, photo)), asIs = papers.map(([k, photo]) => near(k, ink, photo, { faint: 0 }));
  check('tint: and on a paper with a colour of its own it is the ink alone, with faint lines lifted and without', lifted.every(q => q[1] > 0.8) && asIs.every(q => q[1] > 0.6), `${say(lifted)}; ${say(asIs)}`);
  // A page by the lamp in a white border: all but the border's own edge.
  const page = by(ink, () => LAMP), inside = (m) => m.map((v, i) => { const x = i % W, y = (i - x) / W; return x > 56 && y > 56 && x < W - 56 && y < H - 56 ? v : 0; });
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) if (x < 40 || y < 40 || x >= W - 40 || y >= H - 40) page.rgba.fill(255, o, o + 3);
  const framed = overlap(inside(traced(page, { even: true })), inside(traced(ink, {})));
  check('tint: a page by a lamp with a white border round it is no black page', framed > 0.85, framed.toFixed(2));
  // A pale blue square, wider than the closings reach over but a small part of the picture, is something drawn.
  const square = (x, y) => x > 172 && x < 242 && y > 115 && y < 185, blue = by(colourImage(W, H, (x, y) => (square(x, y) ? [190, 220, 240] : [255, 255, 255]), 1), () => [1, 0.95, 0.86]);
  const drawn = overlap(traced(blue, { even: true }), Uint8Array.from({ length: W * H }, (v, i) => (square(i % W, Math.floor(i / W)) ? 1 : 0)));
  check('tint: in ink a small area in a pale colour is drawn and no paper', drawn > 0.9, drawn.toFixed(2));
  const across = by(im, (x) => mix(x / W)), sides = L.evenOut(across, L.paperOf(across, false), true).rgba, at = [[12, 12], [408, 12], [12, 288], [408, 288], [210, 20]].map(([x, y]) => [...sides.subarray(4 * (y * W + x), 4 * (y * W + x) + 3)]);
  check('tint: in colour the paper is white from the lamp to the window', at.every(c => c.every(v => v > 246)), at.map(c => c.join(' ')).join(', '));
}

// ── A sheet photographed on a table ──────────────────────────────────────────
{
  // The sheet is a third of the picture: the tone most of it has is the table's.
  const im = plain(), BW = 760, BH = 500, X0 = 170, Y0 = 110, big = { width: BW, height: BH, rgba: new Uint8ClampedArray(4 * BW * BH) };
  const own = (mask) => { const m = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) m[y * W + x] = mask[(y + Y0) * BW + x + X0]; return m; };
  const pencil = masks(image(W, H, PENCIL)), truth = masks(image(W, H, (x, y) => INK(x, y) || PENCIL(x, y))), got = [];
  for (const [name, table] of [['cloth', [40, 46, 60]], ['dark wood', [100, 66, 46]], ['pale wood', [196, 190, 176]]]) for (const light of [() => 1, (x, y) => 1 - 0.3 * (x / BW) - 0.1 * (y / BH)]) {
    for (let y = 0, o = 0; y < BH; y++) for (let x = 0; x < BW; x++, o += 4) {
      const u = x - X0, v = y - Y0, on = u >= 0 && v >= 0 && u < W && v < H;
      for (let c = 0; c < 3; c++) big.rgba[o + c] = (on ? im.rgba[4 * (v * W + u) + c] : table[c]) * light(x, y);
      big.rgba[o + 3] = 255;
    }
    const r = open(lit(big, () => 1, [1, 1, 1], 3))({ even: true, faint: 70, smooth: 0.7 });
    const mask = own(rasterise(r.d, BW, BH));
    got.push([`${name}${light(BW, 0) < 1 ? ', lit from one side' : ''}`, overlap(mask, truth), pencil.reduce((a, v, i) => a + (v & mask[i]), 0) / pencil.reduce((a, v) => a + v, 0), r.n]);
  }
  check('on a table: evened out, the drawing is there on any table (overlap over 0.8), and all of its pencil line', got.every(([, ov, line]) => ov > 0.8 && line > 0.9), got.map(([k, ov, line]) => `${k} ${ov.toFixed(2)}, ${Math.round(100 * line)} %`).join('; '));
  check('on a table: and the table is no heap of specks', got.every(q => q[3] < 20), got.map(q => q[3]).join(' '));
  // In colour, on a table larger than the sheet and paler than a drawing's: the light is read off the sheet.
  for (let y = 0, o = 0; y < BH; y++) for (let x = 0; x < BW; x++, o += 4) { const on = x >= X0 && y >= Y0 && x < X0 + W && y < Y0 + H; for (let c = 0; c < 3; c++) big.rgba[o + c] = (on ? [250, 249, 246] : [205, 188, 158])[c]; }
  const table = L.evenOut(big, L.paperOf(big, false), true).rgba, on = (x, y) => [...table.subarray(4 * (y * BW + x), 4 * (y * BW + x) + 3)];
  check('on a table: its white is the sheet\'s, not the table\'s, however much there is of that', on(X0 + 200, Y0 + 150).every(v => v > 252) && on(40, 40)[2] < 215, `${on(X0 + 200, Y0 + 150).join(' ')}, the table ${on(40, 40).join(' ')}`);
}

// ── What is lit evenly is left alone ─────────────────────────────────────────
{
  const im = plain(), p = L.paperOf(im, false), out = L.evenOut(im, p, false);
  let most = 0;
  for (let i = 0; i < out.rgba.length; i++) most = Math.max(most, Math.abs(out.rgba[i] - im.rgba[i]));
  check('even light: the picture is as it was, to within 6 levels', most <= 6, `${most}`);
  const told = (q) => L.shadeOf(q, L.paperOf(q, false));
  check('even light: it is not told to be uneven', !told(im).uneven);
  const spot = lit(im, (x, y) => 1 - 0.4 * Math.exp(-((x - 40) ** 2 + (y - 40) ** 2) / 1250));
  check('even light: nor where a small part of it is in the shade', !told(spot).uneven && told(spot).share > 0.005, JSON.stringify(told(spot)));
  const half = colourImage(W, H, (x) => (x > W / 2 ? [130, 120, 90] : [255, 255, 255]), 2);
  check('even light: nor is a white area beside a dull one, whose edge is sharp', !told(half).uneven, JSON.stringify(told(half)));
  const black = image(120, 80, () => true, 1), q = L.evenOut(black, L.paperOf(black, false), false);
  check('even light: a wholly black picture stays black', Math.max(...q.rgba.filter((v, i) => i % 4 !== 3)) < 8, String(Math.max(...q.rgba.filter((v, i) => i % 4 !== 3))));
  const glass = image(60, 40, (x) => x > 20, 1);
  for (let i = 0; i < 60 * 40; i++) glass.rgba[4 * i + 3] = i % 60 < 30 ? 0 : 128;
  const through = [false, true].map(colour => L.evenOut(glass, L.paperOf(glass, false), colour).rgba);
  check('even light: what is transparent in the picture is so after', through.every(q => q.every((v, i) => i % 4 !== 3 || v === glass.rgba[i])));
  const one = image(1, 1, () => false, 1);
  check('even light: a picture of one pixel is evened out like any other', L.evenOut(one, L.paperOf(one, false), false).rgba.length === 4);
}

// ── Large dark areas are no paper in the shade ───────────────────────────────
{
  const im = image(W, H, (x, y) => (x > 60 && x < 190 && y > 60 && y < 200) || Math.abs(Math.hypot(x - 310, y - 150) - 60) < 2, 3, 30);
  const photo = lit(im, (x, y) => 1 - 0.3 * (x / W) - 0.2 * (y / H)), r = open(photo)({ even: true });
  const ov = overlap(rasterise(r.d, W, H), masks(im));
  check('dark areas: a black box 130 by 140 px is black all through', ov > 0.95, ov.toFixed(3));
  // Wider than the lines the paper is told apart from, and lighter than black.
  const grey = image(W, H, (x, y) => (x > 60 && x < 100 && y > 60 && y < 130) || (x > 300 && x < 340 && y > 150 && y < 230), 3, 50);
  const g = open(lit(grey, (x, y) => 1 - 0.3 * (x / W) - 0.2 * (y / H)))({ even: true }), og = overlap(rasterise(g.d, W, H), masks(grey));
  check('dark areas: a dark grey box 40 px wide is no paper in the shade', g.n === 2 && og > 0.95, `${g.n} pieces, ${og.toFixed(3)}`);
}

// ── Light lines on a dark ground ─────────────────────────────────────────────
{
  const draw = plain(), board = { width: W, height: H, rgba: draw.rgba.slice() };
  // Chalk on a board that a window lights from the left.
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    const ground = 30 + 110 * Math.exp(-x / 130), v = ground + (235 - ground) * (1 - draw.rgba[o] / 255);
    board.rgba[o] = board.rgba[o + 1] = board.rgba[o + 2] = v;
  }
  const go = open(board), truth = rasterise(open(draw)({}).d, W, H), a = go({ invert: true, threshold: 0.35 }), b = go({ invert: true, even: true });
  const ob = overlap(rasterise(b.d, W, H), truth);
  check('dark ground: chalk on a board lit from one side is the drawing itself (overlap over 0.85)', ob > 0.85, `${ob.toFixed(3)}, as it is ${overlap(rasterise(a.d, W, H), truth).toFixed(3)}`);
  const posts = [], run = V.makeRunner(m => posts.push(m));
  run({ type: 'source', width: W, height: H, buffer: board.rgba.slice().buffer });
  run({ type: 'look', id: 1 });
  check('dark ground: its light is told to be uneven for a dark ground', posts[0].uneven.ground, JSON.stringify(posts[0]));
}

// ── In colour ────────────────────────────────────────────────────────────────
{
  const RED = [205, 50, 45], BLUE = [40, 90, 195];
  const im = colourImage(W, H, (x, y) => (Math.hypot(x - 110, y - 110) <= 40 ? RED : x > 240 && x < 340 && y > 130 && y < 210 ? BLUE : [252, 252, 252]), 3);
  // By a lamp, its light yellow and falling off.
  const photo = lit(im, (x, y) => 1 - 0.35 * (x / W) - 0.15 * (y / H), [1, 0.93, 0.76], 2);
  const tintAt = (im, x, y) => L.tintOver(im, L.paperOf(im, false))(y).map(row => row[x]), tint = [[20, 20], [210, 150], [400, 280]].map(([x, y]) => tintAt(photo, x, y));
  check('colour: the lamp\'s own tint is found on the paper, wherever it is asked for', tint.every(t => [1, 0.93, 0.76].every((v, i) => Math.abs(t[i] - v) < 0.03)), tint.map(t => t.map(v => v.toFixed(3)).join(' ')).join(', '));
  const r = open(photo)({ colour: true, even: true, corners: 30 });
  const pal = r.palette.filter(q => q.of !== 'lines').map(q => q.of);
  check('colour: evened out, it is a red disc and a blue box on white paper', pal.length === 3 && pal[0].every(v => v > 246) && pal.some(c => c.every((v, i) => Math.abs(v - RED[i]) < 16)) && pal.some(c => c.every((v, i) => Math.abs(v - BLUE[i]) < 22)), pal.map(c => c.join(' ')).join(', '));
  const wide = open(lit(colourImage(W, H, (x, y) => (x > 60 && x < 380 && y > 60 && y < 240 ? BLUE : [252, 252, 252]), 1), (x, y) => 1 - 0.35 * (x / W) - 0.15 * (y / H)))({ colour: true, even: true });
  const blue = wide.palette.filter(q => q.of !== 'lines').map(q => q.of);
  check('colour: an area three quarters as wide as the picture is one colour, and its own', blue.length === 2 && blue.some(c => c.every((v, i) => Math.abs(v - BLUE[i]) < 16)), blue.map(c => c.join(' ')).join(', '));
  const PALE = [190, 220, 240], pale = colourImage(W, H, (x, y) => (Math.hypot(x - 210, y - 150) <= 70 ? PALE : [252, 252, 252]), 2);
  const seen = open(lit(pale, (x, y) => 1 - 0.3 * (x / W) - 0.15 * (y / H), [1, 0.94, 0.8], 2))({ colour: true, even: true }).palette.map(q => q.of);
  check('colour: a pale blue in a yellow light is the pale blue it was drawn in, and no paper', seen.length === 2 && seen[1].every((v, i) => Math.abs(v - PALE[i] * 255 / 252) < 14), seen.map(c => c.join(' ')).join(', '));
  const slope = lit(colourImage(W, H, (x, y) => (x > 190 && x < 238 && y > 60 && y < 240 ? BLUE : [252, 252, 252]), 1), (x) => 1 - 0.6 * (x / W));
  const flat = L.evenOut(slope, L.paperOf(slope, false), true).rgba, across = [195, 214, 233].map(x => [...flat.subarray(4 * (150 * W + x), 4 * (150 * W + x) + 3)]);
  check('colour: under a colour the light falls as it does round about, and the colour is the same from end to end', across.every(c => c.every((v, i) => Math.abs(v - across[1][i]) < 6 && Math.abs(v - 1.03 * BLUE[i]) < 8)), across.map(c => c.join(' ')).join(', '));
  // The lamp lights one side, and the sky the shade it leaves.
  const two = Object.assign({}, im, { rgba: im.rgba.slice() });
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    const s = 1 / (1 + Math.exp(-(x - 0.62 * W) / 24));
    for (let c = 0; c < 3; c++) two.rgba[o + c] *= (1 - s) * [1, 0.95, 0.87][c] + s * 0.6 * [0.95, 0.95, 0.96][c];
  }
  const both = open(lit(two, () => 1, [1, 1, 1], 3))({ colour: true, even: true });
  check('colour: where the shade has a tint of its own the paper is still one white', both.palette.filter(q => q.of !== 'lines').length === 3, both.palette.map(q => (q.of === 'lines' ? q.of : q.of.join(' ')) + ' ' + q.share.toFixed(4)).join(', '));
  // Two pale colours much the same are put together as one, but not with the paper.
  const SKIN = [255, 225, 200], CREAM = [250, 240, 205], pair = colourImage(W, H, (x, y) => (Math.hypot(x - 110, y - 150) <= 55 ? SKIN : Math.hypot(x - 310, y - 150) <= 72 ? CREAM : [252, 252, 252]), 2);
  const soft = open(lit(pair, (x, y) => 1 - 0.3 * (x / W) - 0.1 * (y / H), [1, 0.94, 0.8], 3))({ colour: true, even: true }).palette, discs = Math.PI * (55 * 55 + 72 * 72) / (W * H);
  const notWhite = soft.filter(q => q.of !== 'lines' && q.of[2] < 240).reduce((a, q) => a + q.share, 0);
  check('colour: skin and cream are not lost in the white of the paper', notWhite > 0.9 * discs && notWhite < 1.1 * discs, soft.map(q => (q.of === 'lines' ? q.of : q.of.join(' ')) + ' ' + q.share.toFixed(3)).join(', ') + ` of ${discs.toFixed(3)}`);
  // Three discs with an outline, by the lamp and the window, and across them a shadow that only the lamp throws.
  const ring = (x, y, u, v, r) => Math.abs(Math.hypot(x - u, y - v) - r) < 1.6, YELLOW = [250, 205, 50];
  const three = colourImage(W, H, (x, y) => (ring(x, y, 80, 170, 45) || ring(x, y, 210, 130, 48) || ring(x, y, 340, 190, 45) ? [35, 35, 35] : Math.hypot(x - 80, y - 170) < 45 ? RED : Math.hypot(x - 210, y - 130) < 48 ? BLUE : Math.hypot(x - 340, y - 190) < 45 ? YELLOW : [252, 252, 252]), 2);
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    const t = 0.5 + ((x - W / 2) * Math.cos(1) + (y - H / 2) * Math.sin(1)) / 490, s = 1 - 0.85 / (1 + Math.exp(-((x - W / 2) * Math.cos(0.4) + (y - H / 2) * Math.sin(0.4) - 20) / 22));
    for (let c = 0; c < 3; c++) three.rgba[o + c] *= Math.min(1, 0.8 * (1 - 0.8 * t) * s * [1, 0.93, 0.76][c] + 0.8 * (0.2 + 0.8 * t) * [0.9, 0.94, 1][c]);
  }
  const shaded = open(lit(three, () => 1, [1, 1, 1], 3))({ colour: true, even: true, faint: 0 }).palette.map(q => (q.of === 'lines' ? q.of : q.of.join(' ')) + ' ' + q.share.toFixed(4));
  check('colour: what is left of the edge of a shadow is no second white', shaded.length === 5, shaded.join(', '));
  // The window's light on a corner of something, brighter than the paper by the lamp.
  const glint = Object.assign({}, photo, { rgba: photo.rgba.slice() });
  for (let y = 20; y < 44; y++) for (let x = 380; x < 404; x++) glint.rgba.set([248, 253, 255], 4 * (y * W + x));
  const by = L.evenOut(glint, L.paperOf(glint, false), true).rgba, plainAt = [[20, 20], [210, 60], [400, 280]].map(([x, y]) => [...by.subarray(4 * (y * W + x), 4 * (y * W + x) + 3)]);
  check('colour: a small thing brighter than the paper is not what the light is read from', plainAt.every(c => c.every(v => v > 248)), plainAt.map(c => c.join(' ')).join(', '));
  // A thick bar from edge to edge: beyond it the light goes on changing.
  const bar = colourImage(W, H, (x) => (Math.abs(x - 200) < 20 ? RED : [252, 252, 252]), 1), past = Object.assign({}, bar, { rgba: bar.rgba.slice() });
  for (let i = 0, o = 0; i < W * H; i++, o += 4) for (let c = 0; c < 3; c++) past.rgba[o + c] *= [1, 0.95, 0.88][c] + ([0.92, 0.95, 1][c] - [1, 0.95, 0.88][c]) * ((i % W) / W);
  const beyond = L.evenOut(past, L.paperOf(past, false), true).rgba, ends = [10, 410].map(x => [...beyond.subarray(4 * (150 * W + x), 4 * (150 * W + x) + 3)]);
  check('colour: beyond a thick bar the light is followed on, and the paper white on either side', ends.every(c => c.every(v => v > 250)), ends.map(c => c.join(' ')).join(', '));
  const full = colourImage(W, H, (x, y) => (y > 150 ? [70, 160, 70] : [90, 160, 235]), 1), left = L.evenOut(full, L.paperOf(full, false), true);
  check('colour: with no paper in sight the picture is left as it is', [0, 4 * (200 * W + 9)].every(o => [0, 1, 2].every(c => Math.abs(left.rgba[o + c] - full.rgba[o + c]) < 8)), [...left.rgba.subarray(0, 3)].join(' '));
  const sky = colourImage(W, H, (x, y) => (y > 200 ? [90, 170, 80] : [140, 190, 240]), 1);
  check('colour: a blue sky is not taken for paper in a blue light', tintAt(sky, 200, 100).every(v => v > 0.98), tintAt(sky, 200, 100).map(v => v.toFixed(2)).join(' '));
}

// ── A drawing coloured in, its outlines black ───────────────────────────────
{
  /* A house, a tree and grass from side to side, all in outlines 8 px wide;
     the wall and the grass are wider than any closing reaches over. */
  const PAPER = [246, 243, 234], BLACK = [45, 45, 52], WALL = [235, 225, 150], ROOF = [205, 50, 45], GRASS = [150, 200, 90], TREE = [60, 150, 70];
  const at = (x, y) => {
    const tree = Math.hypot(x - 350, y - 130) - 42, wall = Math.max(Math.abs(x - 170) - 75, Math.abs(y - 165) - 55), roof = Math.max((Math.abs(x - 170) - 90 * (y - 40) / 70) * 0.6, y - 110, 40 - y), grass = Math.max(Math.abs(x - 210) - 195, Math.abs(y - 250) - 30);
    if ([tree, wall, roof, grass].some(d => Math.abs(d) < 4)) return BLACK;
    return tree < 0 ? TREE : wall < 0 ? WALL : roof < 0 ? ROOF : grass < 0 ? GRASS : PAPER;
  };
  const drawn = colourImage(W, H, at, 2), shadow = (x, y) => (1 - 0.2 * x / W) * (1 - 0.4 / (1 + Math.exp(-(x + 0.3 * y - 330) / 14)));
  const told = (im) => L.shadeOf(im, L.paperOf(im, false)), even = lit(drawn, () => 1, [1, 0.9, 0.7], 3), photo = lit(drawn, shadow, [1, 0.9, 0.7], 3);
  check('coloured in: a shadow over it is told to be uneven light, whatever its colours; in an even light it is not', told(photo).uneven && !told(even).uneven, JSON.stringify([told(photo), told(even)]));
  // Every square of 8 by 8 in one colour, against that colour on white paper.
  const off = (out, drawn, at) => {
    let worst = 0, where = '';
    for (let y = 0; y + 8 <= H; y += 4) for (let x = 0; x + 8 <= W; x += 4) {
      const c = at(x + 4, y + 4), m = [0, 0, 0];
      let one = c !== BLACK;
      for (let j = 0; j < 8 && one; j++) for (let i = 0; i < 8 && one; i++) { const o = 4 * ((y + j) * W + x + i); for (let k = 0; k < 3; k++) { if (Math.abs(drawn.rgba[o + k] - c[k]) > 1) one = false; m[k] += out.rgba[o + k] / 64; } }
      if (!one) continue;
      const d = Math.max(...m.map((v, k) => Math.abs(v - Math.min(255, 1.02 * 255 * c[k] / PAPER[k]))));
      if (d > worst) { worst = d; where = `${m.map(Math.round).join(' ')} at ${x}, ${y}`; }
    }
    return [worst, where];
  };
  const out = L.evenOut(photo, L.paperOf(photo, false), true), [worst, where] = off(out, drawn, at);
  check('coloured in: each colour is the same from end to end, close up to its black outline too', worst < 24, `${worst.toFixed(1)} off at most, ${where}`);
  const line = [[95, 170], [245, 170], [170, 110], [40, 220], [300, 220], [350, 88], [392, 130]].map(([x, y]) => Math.max(...out.rgba.subarray(4 * (y * W + x), 4 * (y * W + x) + 3)));
  check('coloured in: and the outlines are as black as they were drawn', line.every(v => v < 72), line.join(' '));
  const strong = open(lit(drawn, shadow, [1, 0.86, 0.6], 3))({ colour: true, even: true, corners: 30 }).palette;
  check('coloured in: by a lamp that takes four tenths of the blue it is five colours and black lines', strong.length === 6 && strong[0].of.every(v => v > 250) && strong[5].of === 'lines', strong.map(q => (q.of === 'lines' ? q.of : q.of.join(' '))).join(', '));
  /* Filled in from side to side, with little paper to tell the light by: only
     in gaps between the patches, or none on one side but the black between
     them; and with stripes in grey, which are no paper, near a gap or far from
     all paper. */
  const INKS = [[205, 50, 45], [40, 90, 195], [60, 150, 70], [250, 205, 50], [240, 130, 170], [130, 80, 160], [150, 200, 90], [120, 75, 45]], GREY = [205, 203, 198], DARK = [140, 139, 136];
  const patch = (x, y) => { const i = Math.floor(x / 60), j = Math.floor(y / 50); return { ink: INKS[(3 * i + 5 * j) % 8], edge: Math.min(x - 60 * i, 60 * i + 60 - x, y - 50 * j, 50 * j + 50 - y) }; };
  const inside = (x, y) => x > 30 && x < 390 && y > 25 && y < 275;
  for (const [name, of] of [
    ['paper only in gaps between patches in black outlines', (x, y) => { const q = patch(x, y); return q.edge < 6 ? PAPER : q.edge < 11 ? BLACK : q.ink; }],
    ['and to the right no paper but at the edges', (x, y) => { const q = patch(x, y); return q.edge > (x < 240 ? 6 : 5) ? q.ink : x < 240 || Math.min(y, H - y, W - x) < 5 ? PAPER : BLACK; }],
    ['a stripe in light grey near a gap', (x, y) => (!inside(x, y) ? PAPER : x < 170 ? INKS[0] : x < 179 ? GREY : x < 193 ? INKS[1] : x < 203 ? PAPER : INKS[2])],
    ['a stripe in grey far from all paper', (x, y) => (!inside(x, y) ? PAPER : x < 200 ? INKS[0] : x < 212 ? DARK : INKS[1])],
  ]) {
    const full = colourImage(W, H, of, 2), dim = lit(full, (x) => 0.55 + 0.45 * x / W, [1, 0.92, 0.75], 3), done = L.evenOut(dim, L.paperOf(dim, false), true);
    const [far, where] = off(done, full, (x, y) => (of(x, y) === GREY || of(x, y) === DARK ? BLACK : of(x, y)));
    check(`filled in, ${name}: each colour is the same from end to end`, done !== dim && far < 15, `${far.toFixed(1)} off at most, ${where}`);
  }
  // Coloured all over, but for a white sun and a grey cloud: no paper, and no telling how that is lit.
  const dusk = colourImage(W, H, (x, y) => (Math.hypot(x - 90, y - 90) < 36 ? [252, 252, 250] : Math.hypot((x - 310) / 2.2, y - 80) < 24 ? [168, 168, 170] : y > 210 ? [40, 90, 150] : [250, 170, 60]), 1);
  check('coloured all over, with a white sun and a grey cloud: that is not told to be uneven light', !told(dusk).uneven, JSON.stringify(told(dusk)));
  // A white sheet on a pale table: its own edges are sharp, the shadow's is not.
  const pale = colourImage(W, H, (x, y) => (x > 110 && x < 330 && y > 50 && y < 260 ? (Math.abs(Math.hypot(x - 220, y - 150) - 50) < 1.5 ? BLACK : PAPER) : [196, 190, 176]), 1);
  const dim = lit(pale, (x, y) => 1 - 0.5 / (1 + Math.exp(-(x + 0.5 * y - 300) / 22)), [1, 0.95, 0.85], 3), flat = lit(pale, () => 1, [1, 0.95, 0.85], 3);
  check('a white sheet on a pale table: a shadow over both is told, their own difference is not', told(dim).uneven && !told(flat).uneven, JSON.stringify([told(dim), told(flat)]));
}

console.log(`\n${checks - failures.length}/${checks} checks passed`);
if (failures.length) { console.log('Failed:\n  ' + failures.join('\n  ')); process.exitCode = 1; }

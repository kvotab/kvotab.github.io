#!/usr/bin/env node
/* vectorize.html's crop, turn and straighten, in Node: vectorize-frame.js
   against sheets of paper that the test photographs itself, with a camera
   whose place and lens are therefore known.

       node vectorize/tests/test-frame.js

   Exit status 0 when every check passes. */
'use strict';

const path = require('path');
const F = require(path.join(__dirname, '../js/vectorize-frame.js'));

let checks = 0;
const failures = [];
function check(label, ok, detail) {
  checks++;
  if (!ok) failures.push(label);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${detail === undefined ? '' : ': ' + detail}`);
}
const close = (a, b, by = 1e-6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= by);

// ── Quarter turns and mirror images ──────────────────────────────────────────
{
  const q = F.whole(40, 30);
  check('turns: four to the right come round, and one to the left takes one to the right back',
    close(F.turnRight(F.turnRight(F.turnRight(F.turnRight(q)))), q) && close(F.turnLeft(F.turnRight(q)), q) && close(F.mirror(F.mirror(q)), q));
  const all = [];
  for (const flip of [false, true]) for (let turn = 0; turn < 4; turn++) {
    const p = F.place([5, 4, 25, 20], { turn, flip }), lie = F.lieOf(p);
    all.push(lie.turn === turn && lie.flip === flip && F.isBox(p) && close(F.boxOf(p), p));
  }
  check('turns: a box says which way it lies, in all eight ways', all.every(Boolean), all.join(' '));
  check('turns: the whole picture is told from a part of it and from itself turned', F.isWhole(q, 40, 30) && F.isWhole(null, 40, 30) && !F.isWhole(F.turnRight(q), 40, 30) && !F.isWhole(F.place([0, 0, 39, 30], { turn: 0, flip: false }), 40, 30));

  // A 3 by 2 picture, its pixels numbered.
  const W = 3, H = 2, rgba = new Uint8ClampedArray(4 * W * H);
  for (let i = 0; i < 6; i++) { rgba[4 * i] = 10 * (i + 1); rgba[4 * i + 3] = 255; }
  const px = (f) => { const s = F.sizeOf(f, W, H), o = F.warp(rgba, W, H, f, s.w, s.h); return s.w + 'x' + s.h + ' ' + [...o].filter((v, i) => i % 4 === 0).map(v => v / 10).join(''); };
  const w = F.whole(W, H);
  check('turns: the picture itself, pixel for pixel: as it is, turned right, left, over, and mirrored',
    px(w) === '3x2 123456' && px(F.turnRight(w)) === '2x3 415263' && px(F.turnLeft(w)) === '2x3 362514' && px(F.turnRight(F.turnRight(w))) === '3x2 654321' && px(F.mirror(w)) === '3x2 321654',
    [w, F.turnRight(w), F.turnLeft(w), F.mirror(w)].map(px).join(', '));
  check('crop: a part of it, pixel for pixel', px(F.place([1, 0, 3, 2], { turn: 0, flip: false })) === '2x2 2356', px(F.place([1, 0, 3, 2], { turn: 0, flip: false })));
}

// ── The map, there and back ──────────────────────────────────────────────────
{
  const q = [120, 80, 900, 40, 1010, 700, 60, 640], w = 800, h = 560, m = F.mapOf(q, w, h), n = F.inverse(m);
  check('map: the result\'s corners go to the frame\'s', [[0, 0], [w, 0], [w, h], [0, h]].every((p, i) => close(F.go(m, p[0], p[1]), [q[2 * i], q[2 * i + 1]], 1e-6)));
  const pts = [[10, 20], [400, 280], [790, 550], [3, 555]];
  check('map: and back', pts.every(p => close(F.go(n, ...F.go(m, p[0], p[1])), p, 1e-6)));
  const line = [0, 0.25, 0.5, 1].map(t => F.go(m, 100 + 500 * t, 50 + 400 * t)), turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  check('map: a straight line stays straight', Math.abs(turn(line[0], line[1], line[3])) < 1e-6 && Math.abs(turn(line[0], line[2], line[3])) < 1e-6);
  const at = [300, 200], d = 0.001, p0 = F.go(m, at[0], at[1]), px = F.go(m, at[0] + d, at[1]), py = F.go(m, at[0], at[1] + d);
  const area = Math.abs((px[0] - p0[0]) * (py[1] - p0[1]) - (px[1] - p0[1]) * (py[0] - p0[0])) / (d * d);
  check('map: how much longer a short length becomes, both ways', Math.abs(F.scaleAt(m, ...at) - Math.sqrt(area)) < 1e-4 && Math.abs(F.scaleAt(m, ...at) * F.scaleAt(n, ...p0) - 1) < 1e-6, F.scaleAt(m, ...at).toFixed(4));
  // A frame so steep that a part of the picture lies beyond its horizon.
  const steep = F.inverse(F.mapOf([400, 100, 500, 100, 900, 700, 0, 700], 300, 600));
  check('map: what lies beyond the horizon goes far away, and not to the wrong side', F.go(steep, 450, 20)[1] < -1e6 && F.go(steep, 450, 650)[1] > 0);

  const edits = [{ id: 1, remove: [300, 200], of: 'lines' }, { id: 2, erase: { r: 5, pts: [100, 100, 300, 250] } }, { id: 3, draw: { r: 4, pts: [500, 500], paint: 'lines' } }];
  const there = edits.map(op => F.mapEdit(op, m)), back = there.map(op => F.mapEdit(op, n));
  check('map: an edit goes through it with its place, its width and what it was', close(there[0].remove, F.go(m, 300, 200)) && there[0].of === 'lines' && Math.abs(there[1].erase.r - 5 * F.scaleAt(m, 100, 100)) < 1e-9 && there[2].draw.paint === 'lines' && close(there[2].draw.pts, F.go(m, 500, 500)) && Math.abs(there[2].draw.r - 4 * F.scaleAt(m, 500, 500)) < 1e-9 && there[2].id === 3);
  check('map: and comes back as it was, the first itself unchanged', close(back[1].erase.pts, [100, 100, 300, 250], 1e-6) && Math.abs(back[1].erase.r - 5) < 1e-6 && close(back[2].draw.pts, [500, 500], 1e-6) && edits[1].erase.r === 5 && edits[0].remove[0] === 300);
}

// ── A sheet photographed at an angle ─────────────────────────────────────────
/* A camera's picture W by H of a sheet w by h: the lens f, the sheet turned
   by rx, ry and rz and as far off as z. */
const shoot = (w, h, W, H, f, rx, ry, rz, z) => {
  const out = [];
  for (const [X, Y] of [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]) {
    let x = X * Math.cos(rz) - Y * Math.sin(rz), y = X * Math.sin(rz) + Y * Math.cos(rz), q = 0;
    [y, q] = [y * Math.cos(rx) - q * Math.sin(rx), y * Math.sin(rx) + q * Math.cos(rx)];
    [x, q] = [x * Math.cos(ry) + q * Math.sin(ry), -x * Math.sin(ry) + q * Math.cos(ry)];
    out.push(W / 2 + f * x / (q + z), H / 2 + f * y / (q + z));
  }
  return out;
};
{
  const W = 1600, H = 1200, A4 = 210 / 297;
  const cases = [[0.5, 0, 0], [0.35, 0.3, 0.1], [-0.4, 0.2, -0.2], [0.05, 0.02, 0.02], [0, 0.45, 0], [0, 0, 0.3]];
  const got = cases.map(([rx, ry, rz]) => F.ratioOf(shoot(210, 297, W, H, 0.8 * W, rx, ry, rz, 420), W, H));
  check('angle: a sheet of A4 is as wide to its height as it is, from six places (within 2 %)', got.every(r => Math.abs(r / A4 - 1) < 0.02), got.map(r => (r / A4).toFixed(3)).join(' '));
  const wide = F.ratioOf(shoot(297, 210, W, H, 2 * W, 0.5, 0.35, 0, 1000), W, H);
  check('angle: and through a longer lens, which the frame tells', Math.abs(wide * A4 - 1) < 0.01, (wide * A4).toFixed(3));

  // A disc on the sheet, photographed, and the photograph straightened.
  const sheet = [200, 280], cam = shoot(sheet[0], sheet[1], W, H, 0.8 * W, 0.45, -0.3, 0.15, 400), toCam = F.mapOf(cam, sheet[0], sheet[1]), toSheet = F.inverse(toCam);
  const photo = new Uint8ClampedArray(4 * W * H);
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    let v = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const p = F.go(toSheet, x + 0.25 + i / 2, y + 0.25 + j / 2); v += p[0] < 0 || p[1] < 0 || p[0] > sheet[0] || p[1] > sheet[1] ? 90 : Math.hypot(p[0] - 120, p[1] - 90) < 60 ? 20 : 250; }
    photo[o] = photo[o + 1] = photo[o + 2] = v / 4; photo[o + 3] = 255;
  }
  const s = F.sizeOf(cam, W, H), flat = F.warp(photo, W, H, cam, s.w, s.h), k = s.w / sheet[0];
  check('straightened: the sheet has its own proportions (within 1 %), and no fewer pixels than its longest sides', Math.abs(s.w / s.h / (sheet[0] / sheet[1]) - 1) < 0.01 && s.w >= Math.hypot(cam[2] - cam[0], cam[3] - cam[1]) - 1 && s.h >= Math.hypot(cam[6] - cam[0], cam[7] - cam[1]) - 1, `${s.w} × ${s.h}`);
  let far = 0, n = 0;
  for (let y = 1; y < s.h - 1; y++) for (let x = 1; x < s.w - 1; x++) {
    const o = 4 * (y * s.w + x);
    if ((flat[o] < 135) === (flat[o + 4] < 135)) continue;
    const r = Math.hypot((x + 1) / k - 120, (y + 0.5) / k - 90) * k;
    n++; far = Math.max(far, Math.abs(r - 60 * k));
  }
  check('straightened: the disc on it is round (within 2 px in ' + Math.round(120 * k) + ')', n > 200 && far < 2, far.toFixed(2));
  check('straightened: and the table is outside it', [0, 4 * (s.w - 1), 4 * s.w * (s.h - 1), 4 * (s.w * s.h - 1)].every(o => flat[o] > 150));
}

// ── The sheet found in the photograph ────────────────────────────────────────
{
  const W = 800, H = 600;
  /* A photograph of a sheet at cam, on table(x, y): lines on it, among them a
     frame drawn near its edge; light that falls off to one side, a shadow
     over a corner of it, and the camera's noise. */
  const photograph = (cam, w, h, table, light) => {
    const m = F.inverse(F.mapOf(cam, w, h)), out = new Uint8ClampedArray(4 * W * H);
    let r = 11;
    for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
      const c = [0, 0, 0];
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const X = x + 0.25 + i / 2, Y = y + 0.25 + j / 2, [u, v] = F.go(m, X, Y);
        const on = u >= 0 && v >= 0 && u <= w && v <= h;
        const line = on && (Math.abs(Math.hypot(u - w / 2, v - h / 2) - w / 4) < 1 || (Math.min(u, v, w - u, h - v) > 6 && Math.min(u, v, w - u, h - v) < 7.5));
        const p = on ? (line ? [50, 50, 60] : [246, 243, 234]) : table(X, Y);
        for (let k = 0; k < 3; k++) c[k] += p[k] / 4;
      }
      r = (r * 16807) % 2147483647;
      const s = light(x, y), n = (r % 1000) / 1000 * 8 - 4;
      for (let k = 0; k < 3; k++) out[o + k] = c[k] * s + n;
      out[o + 3] = 255;
    }
    return out;
  };
  const wood = (x, y) => { const g = 12 * Math.sin(x / 9 + 3 * Math.sin(y / 70)); return [150 + g, 105 + g, 66 + g]; };
  const cloth = () => [40, 46, 60], pale = () => [196, 190, 176];
  const even = () => 1, falls = (x, y) => 1 - 0.45 * (x / W) - 0.15 * (y / H), shadow = (x, y) => falls(x, y) * (0.72 + 0.28 / (1 + Math.exp((x + y - 850) / 30)));
  const cases = {
    'on wood': [shoot(210, 297, W, H, 0.8 * W, 0.4, 0.2, 0.1, 420), 210, 297, wood, even],
    'in light from one side': [shoot(297, 210, W, H, 0.8 * W, 0.3, -0.25, -0.08, 400), 297, 210, wood, falls],
    'with a shadow over a corner': [shoot(297, 210, W, H, 0.8 * W, -0.35, 0.1, 0.06, 390), 297, 210, cloth, shadow],
    'turned well round': [shoot(210, 297, W, H, 0.8 * W, 0.2, 0.2, 0.6, 520), 210, 297, cloth, even],
    'on a pale table': [shoot(210, 297, W, H, 0.8 * W, 0.3, 0.1, -0.1, 420), 210, 297, pale, even],
  };
  const far = {};
  for (const [name, [cam, w, h, table, light]] of Object.entries(cases)) {
    const q = F.sheetIn(photograph(cam, w, h, table, light), W, H);
    far[name] = q ? Math.max(...[0, 1, 2, 3].map(i => Math.min(...[0, 1, 2, 3].map(j => Math.hypot(q[2 * i] - cam[2 * j], q[2 * i + 1] - cam[2 * j + 1]))))) : Infinity;
    if (name === 'on wood') check('sheet: its corners go round to the right from the upper left', !!q && [0, 1, 2, 3].every(i => Math.hypot(q[2 * i] - cam[2 * i], q[2 * i + 1] - cam[2 * i + 1]) < 4), q && q.map(v => v.toFixed(0)).join(' '));
  }
  check('sheet: its four corners are found, each within 3 px of 800', Object.values(far).every(v => v < 3), Object.entries(far).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '));

  // Where there is no such thing.
  const flat = (at) => { const out = new Uint8ClampedArray(4 * W * H); for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) { const c = at(x, y); out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255; } return out; };
  // A card with its four corners at ASKEW, on dark.
  const ASKEW = [150, 90, 640, 130, 610, 520, 120, 470];
  const card = (colour) => flat((x, y) => ([0, 2, 4, 6].every(i => { const a = ASKEW[i], b = ASKEW[i + 1], c = ASKEW[(i + 2) % 8], d = ASKEW[(i + 3) % 8]; return (c - a) * (y + 0.5 - b) - (d - b) * (x + 0.5 - a) > 0; }) ? colour : [60, 45, 40]));
  const none = {
    'a light sky over a dark line': flat((x, y) => { const e = y - 330; return e < 0 ? [235, 236, 238] : e < 4 ? [20, 20, 20] : [120, 122, 118]; }),
    'a card in blue': card([150, 200, 245]),
    'a card hardly lighter than the table': card([86, 71, 66]),
    'a drawing on white': flat((x, y) => (Math.abs(Math.hypot(x - 400, y - 300) - 200) < 3 ? [20, 20, 20] : [255, 255, 255])),
    'a sheet that fills the picture, in falling light': flat((x, y) => { const s = falls(x, y); return [246 * s, 243 * s, 234 * s]; }),
    'a pale disc on dark': flat((x, y) => (Math.hypot(x - 400, y - 300) < 220 ? [240, 240, 235] : [50, 60, 50])),
    'an eight-sided sign on dark': flat((x, y) => { const u = Math.abs(x + 0.5 - 400), v = Math.abs(y + 0.5 - 300); return Math.max(u, v, (u + v) / Math.SQRT2) < 230 ? [240, 240, 235] : [50, 60, 50]; }),
    'a white frame round something dark': flat((x, y) => { const m = Math.max(Math.abs(x + 0.5 - 400) / 300, Math.abs(y + 0.5 - 300) / 225); return m > 0.82 && m < 1 ? [240, 240, 235] : [50, 60, 50]; }),
    'a small light on dark': flat((x, y) => (x > 300 && x < 420 && y > 200 && y < 320 ? [240, 240, 235] : [50, 60, 50])),
    'one colour': flat(() => [90, 120, 200]),
  };
  const taken = Object.entries(none).filter(([, im]) => F.sheetIn(im, W, H)).map(([k]) => k);
  check('sheet: and none in a picture that has none', !taken.length, taken.join(', '));
  const off = (q) => (q ? Math.max(...q.map((v, i) => Math.abs(v - ASKEW[i]))) : NaN);
  const white = off(F.sheetIn(card([246, 244, 236]), W, H)), lamp = off(F.sheetIn(card([255, 214, 150]), W, H));
  // A thumb on an edge of it, a note stuck to one, a magnet: they hide a third
  // of the edge, or stick out from it.
  const on = (x, y) => [0, 2, 4, 6].every(i => { const a = ASKEW[i], b = ASKEW[i + 1], c = ASKEW[(i + 2) % 8], d = ASKEW[(i + 3) % 8]; return (c - a) * (y + 0.5 - b) - (d - b) * (x + 0.5 - a) > 0; });
  const right = (y) => 640 - (y - 130) / 13, PAPER = [246, 244, 236], TABLE = [60, 45, 40], things = {
    'a note': (x, y) => (x > 560 && x < right(y) + 9 && Math.abs(y - 325) < 65 ? PAPER : null),
    'a dark thumb': (x, y) => (x > right(y) - 12 && Math.abs(y - 325) < 70 ? TABLE : null),
    'a hand': (x, y) => (((x - 100) / 90) ** 2 + ((y - 300) / 80) ** 2 < 1 ? [222, 172, 142] : null),
    'two magnets': (x, y) => (Math.hypot(x - 250, y - 100) < 24 || Math.hypot(x - 540, y - 122) < 24 ? [200, 40, 40] : null),
  };
  const held = Object.entries(things).map(([k, at]) => [k, off(F.sheetIn(flat((x, y) => at(x, y) || (on(x, y) ? PAPER : TABLE)), W, H))]);
  check('sheet: with something over an edge, its corners are where they were (within 2 px)', held.every(([, v]) => v < 2), held.map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '));
  check('sheet: found on white paper, and in the warm light of a lamp', white < 3 && lamp < 3, `${white.toFixed(1)}, ${lamp.toFixed(1)}`);
  const cut = F.sheetIn(flat((x, y) => (x > 250.5 && y > 100.5 && y < 500.5 ? [245, 244, 238] : wood(x, y))), W, H);
  check('sheet: one that runs out of the picture ends at its edge', !!cut && [250, 100, W, 100, W, 500, 250, 500].every((v, i) => Math.abs(cut[i] - v) < 3), cut && cut.map(v => v.toFixed(1)).join(' '));
}

// ── What a frame may be ──────────────────────────────────────────────────────
{
  check('frames: a sheet of paper, lying any way', F.isGood([0, 0, 90, 10, 80, 100, 5, 95]) && F.isGood(F.mirror([0, 0, 90, 10, 80, 100, 5, 95])));
  check('frames: not one with a corner turned in, crossed over, or with no width', !F.isGood([0, 0, 90, 10, 20, 20, 5, 95]) && !F.isGood([0, 0, 90, 90, 90, 0, 0, 90]) && !F.isGood([0, 0, 2, 0, 2, 90, 0, 90]) && !F.isGood([0, 0, 50, 50, 100, 100, 0, 90]));
  const big = F.sizeOf([0, 0, 5000, 0, 5000, 4000, 0, 4000], 5000, 4000, 4e6);
  check('frames: a result of more pixels than there may be is made smaller, in proportion', big.w * big.h <= 4.01e6 && Math.abs(big.w / big.h - 1.25) < 0.01, `${big.w} × ${big.h}`);
  // A soft edge against nothing keeps its colour.
  const im = new Uint8ClampedArray([200, 40, 30, 255, 0, 0, 0, 0]), out = F.warp(im, 2, 1, [0, 0, 2, 0, 2, 1, 0, 1], 4, 1);
  check('frames: an edge against nothing keeps its colour', [0, 1, 2].every(x => out[4 * x] === 200 && out[4 * x + 1] === 40) && out[4 * 1 + 3] > out[4 * 2 + 3] && out[4 * 3 + 3] === 0, [...out].join(' '));
}

console.log(`\n${checks - failures.length}/${checks} checks passed`);
if (failures.length) { console.log('Failed:\n  ' + failures.join('\n  ')); process.exitCode = 1; }

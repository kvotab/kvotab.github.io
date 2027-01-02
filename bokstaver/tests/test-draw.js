/*
  Letters side by side: the word that is copied, the rows on a sheet, and what
  somebody has written put together to words. None may run into another, and
  none may stand adrift, as the letter after an f or an r did.
  Run: node bokstaver/tests/test-draw.js
*/
'use strict';
const assert = require('node:assert');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const H = require('./hand.js');
const L = require('../js/bokstaver-line.js');
const S = require('../js/bokstaver-store.js');
const W = require('../js/bokstaver-words.js');
const GL = H.GL;
let checks = 0;
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more === undefined ? '' : ': ' + more)); };
const same = (what, a, b) => { checks++; assert.deepStrictEqual(a, b, what); };

// It is a page's script, and wants a window; nothing is drawn here.
const win = { BK_GLYPHS: GL, BK_STORE: S };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'bokstaver-draw.js'), 'utf8'), Object.assign(win, { window: win }));
const D = win.BK_DRAW;

// ── Measured here, and not by the page's own code ───────────────────────────

/** How far to the left and to the right some ink reaches at a height. */
function at(lists, y) {
  let x0 = Infinity, x1 = -Infinity;
  for (const run of lists) for (let i = 0; i + 1 < run.length; i++) {
    const p = run[i], q = run[i + 1];
    if ((p.y - y) * (q.y - y) > 0) continue;
    for (const x of p.y === q.y ? [p.x, q.x] : [p.x + (q.x - p.x) * (y - p.y) / (q.y - p.y)]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  }
  return { x0, x1 };
}
/** The white between two letters over the height of a small one, in the mean; where there is nothing for long it counts as 90. */
function white(a, b) {
  let sum = 0, n = 0;
  for (let y = -GL.X; y <= 0; y += 2.5) { sum += Math.min(90, at(b, y).x0 - at(a, y).x1); n++; }
  return sum / n;
}
const off = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0; return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
/** How near the ink of one comes to the ink of the other. */
function near(a, b) {
  let least = Infinity;
  for (const [one, other] of [[a, b], [b, a]]) for (const r of other) {
    const box = GL.boxOf([r]), far = p => Math.hypot(Math.max(0, box.x0 - p.x, p.x - box.x1), Math.max(0, box.y0 - p.y, p.y - box.y1));
    for (const run of one) for (const p of run) {
      if (far(p) >= least) continue;
      if (r.length === 1) least = Math.min(least, off(p, r[0], r[0]));
      for (let i = 0; i + 1 < r.length; i++) if (Math.abs(r[i].x - p.x) < least + 12 && Math.abs(r[i].y - p.y) < least + 12) least = Math.min(least, off(p, r[i], r[i + 1]));
    }
  }
  return least;
}
const inkOf = i => (i.runs || i.g.strokes.map(s => s.points)).map(r => r.map(q => ({ x: q.x + i.x, y: q.y })));
/** The room between what reaches furthest of two letters, on the line and above it. */
const room = (a, b) => { const on = i => GL.standing(GL.storeys(inkOf(i))); return on(b).x0 - on(a).x1; };
/** The same under the line, where two tails may be beside each other, as in gj; null where they are not two. */
const under = (a, b) => { const [p, q] = [a, b].map(i => GL.storeys(inkOf(i))[2]); return p && q ? q.x0 - p.x1 : null; };

const STYLES = [{ slant: 0, hook: false }, { slant: 0, hook: true }, { slant: 0.09, hook: false }, { slant: 0.09, hook: true }], name = s => `${s.slant ? 'slanting' : 'upright'}${s.hook ? ', with hooks' : ''}`;
const ALL = [...GL.SETS.small, ...GL.SETS.big, ...GL.SETS.figure], CLEAR = 24, EVEN = 50, NEARLY = 4;      // the page goes by rows, so it is not to the unit

// ── Every letter before every small one, in the two styles that differ most ─
for (const style of [STYLES[0], STYLES[3]]) for (const a of ALL) for (const b of GL.SETS.small) {
  const [p, q] = D.set(a + b, { style }).items, ink = [inkOf(p), inkOf(q)], gap = near(...ink), far = room(p, q), low = under(p, q), two = low !== null, what = `${a}${b}, ${name(style)}`;
  ok(`${what}: neither is in the other's way`, gap > (two ? 11.9 : CLEAR - NEARLY), gap.toFixed(1));
  ok(`${what}: and they are not further apart than letters are`, far < CLEAR + 0.01 || (two && low < 12.01), far.toFixed(1));
  // As near as ink allows, or evenly white.
  const open = white(...ink);
  ok(`${what}: nor does the second stand adrift`, open < EVEN + NEARLY || gap < CLEAR + NEARLY || (two && low < 12.01), `white ${open.toFixed(0)}, ink ${gap.toFixed(0)} away`);
}

// ── The ones that stood adrift ──────────────────────────────────────────────
for (const style of STYLES) {
  const pair = t => D.set(t, { style }).items, open = t => white(...pair(t).map(inkOf)), moved = t => CLEAR - room(...pair(t)), plain = ['on', 'an', 'nu', 'il', 'ba', 'ha', 'oc', 'pa', 'du'].map(open), most = Math.max(...plain);
  for (const t of ['fö', 'få', 'fä', 'fa', 'fe', 'fo']) ok(`${t}, ${name(style)}: as white as between other letters`, open(t) < most + 12 && moved(t) > 8, `${open(t).toFixed(0)}, others ${Math.min(...plain).toFixed(0)}-${most.toFixed(0)}; moved ${moved(t).toFixed(0)}`);
  for (const t of ['rä', 'ra', 're', 'ro', 'rå', 'rö']) ok(`${t}, ${name(style)}: closer than what reaches furthest allows`, moved(t) > 5, moved(t).toFixed(1));
  // An r and an n are no m; and what stood well stands where it did, or nearly: two that lean have a little more white between them than their boxes say.
  for (const t of ['rn', 'rm', 'on', 'nu', 'il', 'll', 'an', 'hu', 'mi']) ok(`${t}, ${name(style)}: as it was`, moved(t) > -0.01 && moved(t) < (style.slant ? 12 : 3), moved(t).toFixed(1));
}

// ── Capitals, figures and signs stand as they did ───────────────────────────
for (const style of STYLES) for (const a of [...ALL, '.', ',', '?', '!']) for (const b of [...GL.SETS.big, ...GL.SETS.figure, '.', ',', '?', '!']) {
  const [p, q] = D.set(a + b, { style }).items, far = q.x - p.x, [l, r] = [p, q].map(i => GL.standing(i.g.storeys)), [t, u] = [p, q].map(i => i.g.storeys[2]);
  ok(`${a}${b}, ${name(style)}: apart as they were`, Math.abs(far - Math.max(l.x1 + CLEAR - r.x0, t && u ? t.x1 + 12 - u.x0 : -Infinity)) < 1e-9, far.toFixed(2));
}

// ── Somebody's own letters, which are no model's ────────────────────────────
{
  const rnd = H.random(77), ink = {};
  for (const ch of GL.SETS.small) ink[ch] = H.write(H.plain(GL.glyph(ch)), rnd, { unit: 1, base: 400, left: 80, calm: 0.4 }).map(r => r.map(q => ({ x: q.x - 80, y: q.y - 400 })));
  const own = ch => ink[ch] || null, anew = ch => (ink[ch] ? ink[ch].map(r => r.map(q => ({ ...q }))) : null);
  for (const a of GL.SETS.small) for (const b of GL.SETS.small) {
    const [p, q] = D.set(a + b, { own }).items, pair = [inkOf(p), inkOf(q)], gap = near(...pair), open = white(...pair);
    ok(`${a}${b} as somebody writes them: neither in the way nor adrift`, gap > (under(p, q) !== null ? 11.9 : CLEAR - 2 * NEARLY) && (open < EVEN + 2 * NEARLY || gap < CLEAR + 2 * NEARLY || (under(p, q) !== null && under(p, q) < 12.01)), `white ${open.toFixed(0)}, ink ${gap.toFixed(0)} away`);
  }
  const where = o => D.set('Fågeln får frö', { own: o }).items.map(i => i.x);
  same('the same however often they are fetched, and with the model for a letter that is not written yet', where(anew), where(own));
}

// ── A word, and words ───────────────────────────────────────────────────────
{
  const s = D.set('för fåret'), last = s.items[s.items.length - 1], x = s.items.map(i => i.x);
  ok('one after another', x.every((v, i) => !i || v > x[i - 1]), x);
  ok('the first begins at nothing', Math.abs(s.items[0].x + s.items[0].box.x0) < 1e-9);
  ok('and it is as wide as it reaches', Math.abs(s.width - last.x - last.box.x1) < 1e-9);
  same('the same once more', D.set('för fåret').items.map(i => i.x), x);
  ok('a space between words is clearly more than between letters', GL.SETS.small.every(a => GL.SETS.small.every(b => { const [p, q] = D.set(`${a} ${b}`).items, [o, r] = D.set(a + b).items; return Math.abs((q.x - p.x) - (r.x - o.x) - 58) < 1e-9; })));
  ok('a text finds room on its rows', D.wrap('farfar får frukost före frågorna', 900).every((t, i, all) => all.length > 1 && D.set(t).width <= 900));
}

// ── Whoever copies it just as it stands has done it well ────────────────────
{
  const all = [...new Set(W.THEMES.flatMap(t => t.words))].filter(w => /[frtkv]/i.test(w) && w.replace(/ /g, '').length > 2), some = all.filter((w, i) => i % Math.ceil(all.length / 24) === 0);
  ok('words enough', some.length > 15, some.length);
  for (const text of [...some, 'förbi', 'fråga', 'varför', 'kaffe', 'räv', 'kärra', 'Fågel', 'Tage']) {
    const ink = D.set(text).items.flatMap(i => inkOf(i).map(r => r.map((q, m) => ({ ...q, t: m * 9 })))), r = L.read(ink, text, { frame: { base: 0, unit: 1, left: 0 } });
    ok(`"${text}" is read`, r.ok && r.letters.every(l => l.v.way === 'right' || l.v.way === 'almost'), r.ok ? r.letters.map(l => l.char + ':' + l.v.way).join(' ') : r.why);
    const m = r.measures;
    ok(`"${text}": even as it stands, and nothing to say of it`, (m.space.value === null || m.space.value > 0.74) && (m.words.value === null || m.words.value > 0.74) && L.advice(m) === '', JSON.stringify(m));
  }
}

console.log(`${checks} checks: no letter is in another's way, and none is adrift`);

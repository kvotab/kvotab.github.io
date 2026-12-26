/*
  The drawings as they are written: is there one of each, and is every one of
  them a sound piece of SVG? What is seen of them is looked at in a browser, by
  the part "drawings" of test-ui.py.
  Run: node gronsaker/tests/test-art.js
*/
'use strict';
const assert = require('node:assert');
const B = require('../js/gronsaker-brush.js');
const V = require('../js/gronsaker-veg.js');
const G = require('../js/gronsaker-game.js');
const GREEN = require('../js/gronsaker-art.js'), SWEET = require('../js/gronsaker-art-fruit.js');
const ANIMALS = require('../js/gronsaker-animals.js');
const GARDEN = require('../js/gronsaker-garden.js');
let checks = 0;
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more ? ': ' + more : '')); };
const same = (what, a, b) => { checks++; assert.deepStrictEqual(a, b, what); };

// ── One of each ────────────────────────────────────────────────────────────

const sorted = a => [...a].sort(), ART = { ...GREEN, ...SWEET };
same('a drawing for every vegetable, and none for another', sorted(Object.keys(GREEN)), sorted(V.VEG.filter(v => v.kind === 'gront').map(v => v.id)));
same('and in the second file one for every fruit, berry, nut and seed', sorted(Object.keys(SWEET)), sorted(V.VEG.filter(v => v.kind !== 'gront').map(v => v.id)));
// What families have in their browsers names the animals by these.
same('the twelve animals', sorted(Object.keys(ANIMALS)), sorted('kanin rav bjorn igelkott alg katt hund gris groda uggla ekorre far'.split(' ')));
same('what the garden gets, and what stands elsewhere', sorted(Object.keys(GARDEN)), sorted([...G.THINGS.map(t => t.id), 'fjaril1', 'fjaril2', 'fjaril3', 'skottkarra', 'korg', 'krans']));

// ── A sound piece of SVG ───────────────────────────────────────────────────

const TAKES = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
/** What is wrong with an outline, or nothing. */
function outline(d) {
  if (!/^M/.test(d)) return 'does not begin with M: ' + d.slice(0, 30);
  if (/[^MLHVCSQTAZmlhvcsqtaz0-9 .,+-]/.test(d)) return 'something odd in ' + d.slice(0, 60);
  for (const [, letter, rest] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const n = (rest.match(NUMBER) || []).length, take = TAKES[letter.toUpperCase()];
    if (take ? !n || n % take : n) return `${letter} with ${n} numbers: ${letter}${rest.slice(0, 40)}`;
    if (rest.replace(NUMBER, '').replace(/[\s,]/g, '')) return `not numbers: ${letter}${rest.slice(0, 40)}`;
  }
  return '';
}
const GIVEN = { path: ['d', 'fill', 'fill-rule', 'transform', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity'], g: ['transform', 'clip-path'], clipPath: ['id'] };
const COLOUR = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|none)$/i, MOVE = /^(translate|rotate|scale)\(-?[\d.]+(?: -?[\d.]+){0,2}\)(?: ?(translate|rotate|scale)\(-?[\d.]+(?: -?[\d.]+){0,2}\))*$/;

/** Reads a drawing tag by tag; gives its ids, or says what is wrong. */
function look(name, s) {
  ok(name + ': nothing that was never worked out', !/NaN|undefined|Infinity|null|\[object/.test(s), (s.match(/.{30}(NaN|undefined|Infinity|null|\[object).{20}/) || [''])[0]);
  const open = [], ids = [], used = [];
  let at = 0, elements = 0;
  for (const m of s.matchAll(/<(\/?)([A-Za-z]+)((?: [a-z-]+="[^"<>]*")*)(\/?)>/g)) {
    if (m.index !== at) assert.fail(`${name}: loose text: ${s.slice(at, m.index).slice(0, 60)}`);
    at = m.index + m[0].length;
    const [, end, tag, given, alone] = m;
    if (end) { if (open.pop() !== tag) assert.fail(`${name}: </${tag}> closes something else`); continue; }
    if (!GIVEN[tag]) assert.fail(`${name}: <${tag}> has no business in a drawing`);
    elements++;
    if (!alone) open.push(tag);
    const has = {};
    for (const [, k, v] of given.matchAll(/ ([a-z-]+)="([^"]*)"/g)) {
      if (!GIVEN[tag].includes(k)) assert.fail(`${name}: ${k} on <${tag}>`);
      if (k in has) assert.fail(`${name}: ${k} twice on <${tag}>`);
      has[k] = v;
      const bad = k === 'd' ? outline(v) : k === 'fill' || k === 'stroke' ? !COLOUR.test(v) && v : k === 'transform' ? !MOVE.test(v) && v : k === 'opacity' ? !(Number(v) > 0 && Number(v) < 1) && v
        : k === 'stroke-width' ? !(Number(v) >= 0.5 && Number(v) <= 40) && v : k === 'stroke-dasharray' ? !/^[\d.]+(?: [\d.]+)*$/.test(v) && v: k === 'id' ? (ids.push(v), '') : k === 'clip-path' ? (used.push((v.match(/^url\(#([a-z0-9-]+)\)$/) || [])[1]), '') : '';
      if (bad) assert.fail(`${name}: ${k}: ${bad}`);
    }
    if (tag === 'path' && !has.d) assert.fail(name + ': a path without an outline');
  }
  checks++;
  same(name + ': all of it is drawing, and what is opened is closed', [s.length - at, open], [0, []]);
  same(name + ': what cuts is there, and is used', sorted(used), sorted(ids));
  ok(name + ': an id is there once', new Set(ids).size === ids.length);
  return { ids, elements };
}
/** Painted twice, the same twice; and under two names on one page the two leave each other alone. */
function twice(name, draw) {
  const text = d => (typeof d === 'string' ? d : JSON.stringify(d)), a = text(B.paint('one', draw)), b = text(B.paint('one', draw)), c = text(B.paint('two', draw));
  ok(name + ': the same every time', a === b);
  ok(name + ': no id without its name', c === a.replaceAll('gp-one-', 'gp-two-') && !/id="(?!gp-one-)/.test(a.replace(/\\"/g, '"')));
}

let largest = 0;
for (const [id, a] of Object.entries(ART)) {
  const s = B.paint(id, a.draw), { elements } = look(id, s);
  twice(id, a.draw);
  largest = Math.max(largest, s.length);
  ok(id + ': light enough for a page with a hundred of them', s.length < 11000 && elements < 90, `${s.length} letters, ${elements} elements`);
  ok(id + ': a picture, not a blot', elements >= 6, String(elements));
  const [x, y, k] = a.face;
  ok(id + ': a face, inside it and to be seen', a.face.length === 3 && k >= 0.4 && k <= 1.3 && x - 14 * k > 0 && x + 14 * k < 100 && y - 6 * k > 0 && y + 9 * k < 100, String(a.face));
}
const all = Object.entries(ART).map(([id, a]) => B.paint('x', a.draw));
ok('no two are the same', new Set(all).size === all.length);

// ── The animals ────────────────────────────────────────────────────────────

for (const [id, a] of Object.entries(ANIMALS)) {
  const d = B.paint(id, a.draw);
  same(id + ': its parts', sorted(Object.keys(d)), ['eyes', 'head', 'mouth', 'open', 'over', 'shut']);
  look(id, d.head + d.eyes + d.shut + d.mouth + d.open + d.over);
  twice(id, a.draw);
  for (const part of ['head', 'eyes', 'shut', 'mouth', 'open']) ok(`${id}: has ${part}`, d[part].length > 40);
  ok(id + ': it blinks, and it opens its mouth', d.eyes !== d.shut && d.mouth !== d.open);
  const [x, y, k] = a.wreath;
  ok(id + ': the wreath sits on its head', a.wreath.length === 3 && x > 40 && x < 60 && y > 15 && y < 50 && k > 0.4 && k <= 1, String(a.wreath));
}

// ── The garden ─────────────────────────────────────────────────────────────

for (const [id, a] of Object.entries(GARDEN)) {
  const d = B.paint(id, a.draw);
  ok(id + ': nothing but its parts', Object.keys(d).every(k => ['back', 'turning', 'hub', 'front'].includes(k)), Object.keys(d).join(' '));
  look(id, d.back + (d.turning || '') + (d.front || ''));
  twice(id, a.draw);
  ok(id + ': what turns has something to turn round', !d.turning || (d.hub.length === 2 && d.hub.every(v => v > 0 && v < 100)));
}
same('two of them turn', sorted(Object.keys(GARDEN).filter(id => GARDEN[id].draw().turning)), ['vaderkvarn', 'vindsnurra']);

// ── The brush ──────────────────────────────────────────────────────────────

for (const [name, d] of [['oval', B.oval(50, 50, 20, 10, 30)], ['leafShape', B.leafShape(50, 90, 20, 10, 12)], ['frill', B.frill(50, 50, 30, 20, 9, 4)], ['drop', B.drop(50, 20, 18, 95)]]) {
  ok('the brush: ' + name, outline(d) === '', outline(d));
}
const inner = B.paint('outer', () => B.solid('M0 0H9V9Z', 'red') + B.paint('inner', () => B.solid('M0 0H9V9Z', 'red')) + B.solid('M0 0H9V9Z', 'red'));
same('a picture within a picture keeps its own ids', [...inner.matchAll(/ id="([^"]+)"/g)].map(m => m[1]), ['gp-outer-1', 'gp-inner-1', 'gp-outer-2']);
for (const [name, t] of Object.entries(B.C)) ok('a colour, its shadow and its light: ' + name, t.length === 3 && t.every(c => /^#[0-9a-f]{6}$/.test(c)));

console.log(`ok ${checks} checks; the largest drawing has ${largest} letters`);

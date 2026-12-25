/*
  The letters themselves: every one is there, drawn between its lines, begun
  where it should be, and made of parts that hang together.
  Run: node bokstaver/tests/test-glyphs.js
*/
'use strict';
const assert = require('node:assert');
const GL = require('../js/bokstaver-glyphs.js');
let checks = 0;
const ok = (what, cond) => { checks++; assert.ok(cond, what); };
const same = (what, a, b) => { checks++; assert.deepStrictEqual(a, b, what); };

const small = 'abcdefghijklmnopqrstuvwxyzåäö', big = small.toUpperCase(), figures = '0123456789';
same('the small letters are the Swedish alphabet', [...GL.SETS.small].sort().join(''), [...small].sort().join(''));
same('the capitals are the Swedish alphabet', [...GL.SETS.big].sort().join(''), [...big].sort().join(''));
same('the figures are ten', [...GL.SETS.figure].sort().join(''), figures);

const styles = [{ slant: 0, hook: false }, { slant: 0.09, hook: true }];
for (const ch of small + big + figures) {
  for (const style of styles) {
    const g = GL.glyph(ch, style), name = `${ch} (${style.hook ? 'slanting' : 'upright'})`;
    ok(`${name} is there`, g && g.strokes.length > 0);
    ok(`${name} has advice`, g.tip && /[.!]$/.test(g.tip));
    for (const f of [g, ...g.also]) {
      f.strokes.forEach((s, i) => {
        ok(`${name}: stroke ${i} has points`, s.points.length >= 1);
        ok(`${name}: every number in stroke ${i} is one`, s.points.every(q => Number.isFinite(q.x) && Number.isFinite(q.y)) && s.guide.every(q => Number.isFinite(q.x) && Number.isFinite(q.y)));
        // The parts follow each other without a gap and cover the stroke.
        same(`${name}: stroke ${i} begins with its first part`, s.parts[0].from, 0);
        same(`${name}: stroke ${i} ends with its last part`, s.parts[s.parts.length - 1].to, s.points.length - 1);
        for (let k = 1; k < s.parts.length; k++) same(`${name}: part ${k} of stroke ${i} goes on where the one before ended`, s.parts[k].from, s.parts[k - 1].to);
        for (const p of s.parts) ok(`${name}: a part has a word and a name`, p.say && p.name);
        // No step in a stroke is long: the path is drawn point by point.
        for (let k = 1; k < s.points.length; k++) if (Math.hypot(s.points[k].x - s.points[k - 1].x, s.points[k].y - s.points[k - 1].y) > 14) ok(`${name}: a leap in stroke ${i}`, false);
      });
    }
    // Between the lines: nothing above the top one or below the lowest.
    ok(`${name} stands on the line`, g.body.y1 > -14 && g.body.y1 < GL.DEEP + 6);
    ok(`${name} is no higher than the top line`, g.body.y0 > -GL.CAP - 6);
    ok(`${name} fills its height`, g.body.y0 < -88);
    ok(`${name} begins at the left of its room`, g.box.x0 > -30 && g.box.x1 < 190);
  }
}

// Where the pen begins: everything from above, but e, whose bar comes first, and the bowls, which begin at their right shoulder.
for (const ch of small + big + figures) {
  const g = GL.glyph(ch), s = g.strokes[0].points[0], high = (s.y - g.body.y0) / g.body.h;
  if (ch === 'e') ok('e begins at the left end of its bar', s.x < 20 && high > 0.3 && high < 0.7);
  else if (ch === 'd') ok('d begins at the shoulder of its bowl', s.x > 60 && s.y < -70);
  else ok(`${ch} begins at the top`, high < 0.3);
}
// The bowls of c, o, a, d, g, q, e go anticlockwise: from the start to the left.
for (const ch of 'coadgqåäöCOGQÖS609') { const p = GL.glyph(ch).strokes[0].points; ok(`${ch} sets out to the left`, p[6].x < p[0].x); }
// Straight stems go down.
for (const ch of 'lihknmrtbpLITEFHDPBRKNMU') { const p = GL.glyph(ch).strokes[0].points; ok(`${ch} begins downwards`, p[4].y > p[0].y); }

// The storeys: what is written above the middle line and what below the ground.
const loft = [...small].filter(c => GL.reach(c).top === 'loft').join(''), low = [...small].filter(c => GL.reach(c).low).join('');
same('the tall small letters', loft, 'bdfhklt');
same('the letters with tails', low, 'gjpqy');
ok('all capitals and figures are tall', [...big + figures].every(c => GL.reach(c).top === 'loft'));

// Crossbars may be drawn from the right by a left hand, and only crossbars.
for (const ch of 'tfAHEFT') ok(`${ch} has a crossbar`, GL.glyph(ch).strokes.some(s => s.bar));
for (const ch of 'aoxszvwLZ') ok(`${ch} has no crossbar`, !GL.glyph(ch).strokes.some(s => s.bar && !s.dot));

// Every letter in one family, and only one.
for (const [set, all] of [['small', small], ['big', big], ['figure', figures]]) {
  const fam = GL.FAMILIES.filter(f => f.set === set).flatMap(f => f.chars);
  same(`every one of ${set} is in one family`, fam.slice().sort().join(''), [...all].sort().join(''));
}
ok('what cannot be written is not there', !GL.has('ß') && !GL.has(' ') && GL.glyph('ß') === null);
ok('signs can be drawn', '.,!-?'.split('').every(c => GL.sign(c)));
console.log(`${checks} checks: the letters are in order`);

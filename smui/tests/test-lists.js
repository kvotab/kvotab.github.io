#!/usr/bin/env node
/* The lists whose items are selected together, outside the browser: what a
   click and a key do to the selection and to where the keyboard is, and items
   moved a place up or down (SM.util.listClick, listKeys and shifted in
   smui/js/smui-util.js).

       node smui/tests/test-lists.js

   Exit status 0 when every check passes. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const js = (f) => path.join(__dirname, '..', 'js', f);
const ctx = vm.createContext({ console, performance, setTimeout, clearTimeout });
ctx.self = ctx;
vm.runInContext(fs.readFileSync(js('smui-util.js'), 'utf8'), ctx, { filename: 'smui-util.js' });
const { listClick, listKeys, shifted } = ctx.SM.util;

let bad = 0, n = 0;
function check(what, got, want) {
  n++;
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a !== b) { bad++; console.log(`FAIL  ${what}: ${a} (expected ${b})`); } else console.log(`ok    ${what}`);
}

const IDS = [...'abcdefgh'];
// a list under the keys and the clicks: 'Down', '+Down' with shift, '^Down' with ctrl, 'c:x' a click on x
function walk(...steps) {
  const sel = new Set(), mark = { anchor: null, at: null }, out = [];
  for (const s of steps) {
    const shiftKey = s.includes('+'), ctrlKey = s.includes('^'), k = s.replace(/[+^]/g, '');
    let did = true;
    if (k.startsWith('c:')) listClick({ shiftKey, ctrlKey }, k.slice(2), IDS, sel, mark);
    else did = listKeys({ key: ({ Down: 'ArrowDown', Up: 'ArrowUp', Space: ' ' })[k] || k, shiftKey, ctrlKey }, IDS, sel, mark, 3);
    out.push(`${IDS.filter((x) => sel.has(x)).join('')}@${mark.at}${did ? '' : ' (not taken)'}`);
  }
  return out;
}

check('the arrows go to an item and select it, no further than the ends', walk('Down', 'Down', 'Up', 'Up'), ['a@a', 'b@b', 'a@a', 'a@a']);
check('up into a list nobody has been in: the last item', walk('Up'), ['h@h']);
check('Home, End, a page down and up', walk('PageDown', 'PageDown', 'End', 'PageDown', 'PageUp', 'Home'), ['c@c', 'f@f', 'h@h', 'h@h', 'e@e', 'a@a']);
check('with shift, from where the range began, longer and shorter and across it', walk('c:d', '+Down', '+Down', '+Up', '+Up', '+Up', '+Home', '+End'), ['d@d', 'de@e', 'def@f', 'de@e', 'd@d', 'cd@c', 'abcd@a', 'defgh@h']);
check('with ctrl it goes and selects nothing; Space adds and takes away', walk('c:b', '^Down', '^Down', 'Space', '^Up', 'Space', 'Space'), ['b@b', 'b@c', 'b@d', 'bd@d', 'bd@c', 'bcd@c', 'bd@c']);
check('... and a range goes on from there', walk('c:b', '^Down', '^Down', 'Space', '+Down'), ['b@b', 'b@c', 'b@d', 'bd@d', 'de@e']);
check('ctrl+A', walk('c:b', '^a', 'Down'), ['b@b', 'abcdefgh@b', 'c@c']);
check('other keys are not the list\'s', walk('c:b', 'x', 'Enter', 'Tab', 'Escape', 'a'), ['b@b', 'b@b (not taken)', 'b@b (not taken)', 'b@b (not taken)', 'b@b (not taken)', 'b@b (not taken)']);
check('a click after the keys, and the keys after a click', walk('Down', 'Down', '+c:e', 'Down', '^c:a', 'Down'), ['a@a', 'b@b', 'bcde@e', 'f@f', 'af@a', 'b@b']);
check('an item that has gone from the list: from the start', (() => { const sel = new Set(['z']), mark = { anchor: 'z', at: 'z' }; listKeys({ key: 'ArrowDown', shiftKey: true }, IDS, sel, mark); return [[...sel], mark.at, mark.anchor]; })(), [['a'], 'a', 'a']);
check('an empty list takes no key', listKeys({ key: 'ArrowDown' }, [], new Set(), {}), false);
check('with alt a key is not the list\'s', listKeys({ key: 'ArrowDown', altKey: true }, IDS, new Set(), {}), false);

const mv = (which, by, list = 'abcdefg') => shifted([...list], (x) => which.includes(x), by).join('');
check('one item, a place down and up', [mv('c', 1), mv('c', -1)], ['abdcefg', 'acbdefg']);
check('two beside each other', [mv('cd', 1), mv('cd', -1)], ['abecdfg', 'acdbefg']);
check('some apart: together, past the item beside them, in their order', [mv('ae', 1), mv('ce', -1), mv('ce', 1)], ['bcdfaeg', 'acebdfg', 'abdfceg']);
check('at an end: as they were', [mv('fg', 1), mv('ab', -1), mv('abcdefg', 1), mv('', 1)], ['abcdefg', 'abcdefg', 'abcdefg', 'abcdefg']);
check('one of several at an end: the others come to it', [mv('ac', -1), mv('eg', 1)], ['acbdefg', 'abcdfeg']);
// every choice of items: the same items, the chosen together after a move that moved them, in their order
{
  let wrong = 0;
  for (let m = 0; m < 128; m++) {
    const on = [...'abcdefg'].filter((_, i) => m & (1 << i)).join('');
    for (const by of [-1, 1]) {
      const r = mv(on, by);
      if ([...r].sort().join('') !== 'abcdefg' || (on && !r.includes(on)) || [...r].filter((x) => !on.includes(x)).join('') !== [...'abcdefg'].filter((x) => !on.includes(x)).join('')) wrong++;
    }
  }
  check('all 256 cases: nothing lost, the moved ones together, the others in their order', wrong, 0);
}

console.log(`\n${n - bad} of ${n} checks passed`);
process.exitCode = bad ? 1 : 0;

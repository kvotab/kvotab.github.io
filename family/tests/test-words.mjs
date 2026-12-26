#!/usr/bin/env node
/* The family link's words (family/js/family-words.js), in Node:

       node family/tests/test-words.mjs

   Swedish and English have the same words with the same things to fill in,
   and every word is used: by family.js, or by family.js through a name it
   puts together. Exit status is 0 when every check passes. */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const W = createRequire(import.meta.url)('../js/family-words.js');
const code = readFileSync(new URL('../js/family.js', import.meta.url), 'utf8');

let good = 0, bad = 0;
const check = (what, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) good++; else { bad++; console.log(`FAILED  ${what}\n        got  ${JSON.stringify(got)}\n        want ${JSON.stringify(want)}`); } };
const names = Object.keys(W.sv), gaps = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();

check('two languages', Object.keys(W), ['sv', 'en']);
check('the same words in the same order', Object.keys(W.en), names);
for (const k of names) {
  check(`${k}: the same things to fill in`, gaps(W.en[k] || ''), gaps(W.sv[k]));
  for (const l of ['sv', 'en']) check(`${l}.${k}: a text, trimmed, with real signs`, [typeof W[l][k], W[l][k].trim() === W[l][k], W[l][k].length > 0, /\.\.\.|  |--| - /.test(W[l][k])], ['string', true, true, false]);
}
// A word is asked for by its name in quotes, and nothing else is.
const quoted = new Set([...code.matchAll(/'(\w+)'/g)].map(m => m[1]));
check('every word is used', names.filter(k => !quoted.has(k)), []);
const asked = [...code.matchAll(/say\('(\w+)'/g)].map(m => m[1]);
check('every word that is asked for is there', asked.filter(k => !names.includes(k)), []);
// What is filled in is what the text has a place for.
for (const [, k, given] of code.matchAll(/say\('(\w+)', \{([^}]*)\}\)/g)) check(`${k}: is given what it needs`, gaps(W.sv[k] || '').filter(g => !new RegExp(`(^|[ ,])${g}(:|,| |$)`).test(given)), []);
check('texts with something to fill in are given it', names.filter(k => gaps(W.sv[k]).length && !new RegExp(`say\\('${k}', \\{`).test(code)), []);

console.log(`${good} of ${good + bad} checks passed (${names.length} words in two languages)`);
process.exitCode = bad ? 1 : 0;

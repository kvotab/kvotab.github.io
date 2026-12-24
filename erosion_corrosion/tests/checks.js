/* What test-files.js and test-rules.js have in common: counting the checks,
   saying what failed, and running the parts that are asked for by name. */
'use strict';

const args = process.argv.slice(2);
const verbose = args.includes('--verbose');
const only = args.filter((a) => !a.startsWith('--'));
let checks = 0;
const failures = [];

function check(label, ok, detail) {
  checks++;
  const good = ok === true;
  if (!good || verbose) console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${detail !== undefined && detail !== '' ? `: ${detail}` : ''}`);
  if (!good) failures.push(label);
}

const isList = (x) => Array.isArray(x) || ArrayBuffer.isView(x);
/** The same, number for number: NaN is NaN, and a number is within 1e-13 of it. */
function alike(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return Object.is(a, b) || a === b || (Number.isFinite(b) && Math.abs(a - b) <= 1e-13 * Math.abs(b));
  if (isList(a) && isList(b)) return a.length === b.length && Array.from(a).every((x, i) => alike(x, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object') { const A = Object.keys(a); return A.length === Object.keys(b).length && A.every((k) => alike(a[k], b[k])); }
  return a === b;
}
const show = (v) => (typeof v === 'number' || v === undefined ? String(v) : JSON.stringify(v, (k, x) => (typeof x === 'number' && !Number.isFinite(x) ? String(x) : ArrayBuffer.isView(x) ? Array.from(x) : x)));
function same(label, got, want) { const ok = alike(got, want); check(label, ok, ok ? '' : `${show(got)}, expected ${show(want)}`); }
function near(label, got, want, rtol) { check(label, Math.abs(got - want) <= rtol * Math.abs(want), `${got} vs ${want} (allowed ${rtol})`); }
/** A text that has each of the words given. */
function says(label, text, ...words) { const without = words.filter((w) => !(w instanceof RegExp ? w.test(text) : String(text).includes(w))); check(label, !without.length, without.length ? `no ${without.map((w) => `“${w}”`).join(', ')} in “${text}”` : ''); }

/** What a call refuses with, or '(nothing)'. */
function refusal(f) { try { f(); return '(nothing)'; } catch (e) { return e.message; } }
async function refused(f) { try { await f(); return '(nothing)'; } catch (e) { return e.message; } }

/** Run the parts named on the command line, or all of them. */
async function run(parts) {
  for (const name of only.length ? only : Object.keys(parts)) {
    if (!parts[name]) { console.log(`No part called ${name}. There are: ${Object.keys(parts).join(', ')}`); process.exitCode = 2; return; }
    const before = checks;
    const bad = failures.length;
    if (verbose) console.log(`\n--- ${name} ---`);
    try { await parts[name](); } catch (e) { check(`${name} went to its end`, false, e.stack.split('\n').slice(0, 3).join(' ')); }
    console.log(`${name}: ${checks - before - (failures.length - bad)} of ${checks - before}`);
  }
  console.log(`\n${checks - failures.length} of ${checks} checks passed${failures.length ? `; FAILED: ${failures.join('; ')}` : ''}.`);
  process.exitCode = failures.length ? 1 : 0;
}

module.exports = { check, same, near, says, refusal, refused, run };

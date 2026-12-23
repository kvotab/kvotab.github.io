/* What the Node tests of inkomstdeklaration.html count with. */
'use strict';

let checks = 0;
const failures = [];

function report(ok, label, why) {
  checks++;
  if (ok) return;
  failures.push(label);
  console.log(`FAIL  ${label}: ${why}`);
}

/** One thing against what it should be. Maps are compared as objects. */
function check(label, got, want = true) {
  const text = (v) => JSON.stringify(v, (k, x) => (x instanceof Map ? Object.fromEntries(x) : x));
  report(text(got) === text(want), label, `${text(got)} (expected ${text(want)})`);
}

/** The same thing of many: fn says what is wrong with one, or nothing. */
function every(label, items, fn) {
  const all = [...items];
  const wrong = all.map(fn).filter(Boolean);
  report(all.length > 0 && !wrong.length, label, all.length ? `${wrong.length} of ${all.length}, the first: ${wrong[0]}` : 'nothing to try');
}

/** What a function throws, or '' when it does not. */
function thrown(fn) {
  try { fn(); return ''; } catch (e) { return e.message; }
}

function done() {
  console.log(`${checks - failures.length} of ${checks} checks passed.`);
  process.exitCode = failures.length ? 1 : 0;
}

module.exports = { check, every, thrown, done };

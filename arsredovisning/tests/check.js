/* What the Node tests of arsredovisning.html say and count their checks with. */
'use strict';

const verbose = process.argv.includes('--verbose');
let checks = 0;
const failures = [];

function check(label, ok, detail) {
  checks += 1;
  const good = ok === true;
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${detail !== undefined && (verbose || !good) ? `: ${detail}` : ''}`);
  if (!good) failures.push(label);
}

/** A value as text, a Map as its pairs. */
const text = (value) => JSON.stringify(value, (key, v) => (v && typeof v === 'object' && typeof v.entries === 'function' && !Array.isArray(v)
  ? [...v.entries()] : v));
const same = (label, got, want) => check(label, text(got) === text(want), `${text(got)}${text(got) === text(want) ? '' : `, expected ${text(want)}`}`);
const section = (name) => console.log(`\n--- ${name} ---`);

/* A minus and hard spaces as the page writes them, to those on a keyboard. */
const plain = (s) => String(s).replace(/\u2212/g, '-').replace(/[\u00a0\u202f]/g, ' ');

/** The last lines, and the exit status. */
function done() {
  console.log(`\n${checks - failures.length} of ${checks} checks passed`);
  if (failures.length) console.log(`failed: ${failures.join('; ')}`);
  process.exitCode = failures.length ? 1 : 0;
}

module.exports = { check, same, section, text, plain, done };

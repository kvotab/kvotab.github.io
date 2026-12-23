/* What the tests that run in Node share: proj.html's own scripts loaded into a
   context of their own, and the counting of checks. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '../..');

/* Scripts, by their paths from the repository's root, in a context that has
   what extra gives it. One given importScripts is a worker's: there the
   global object is self. */
function load(files, extra) {
	const ctx = Object.assign({ console }, extra || {});
	vm.createContext(ctx);
	if (ctx.importScripts) ctx.self = ctx;
	for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
	return ctx;
}

let checks = 0;
const failures = [];

function check(label, ok, detail) {
	checks++;
	if (!ok) {
		failures.push(label);
		detail = detail === undefined ? '' : String(detail);
		if (detail.length > 600) detail = detail.slice(0, 600) + ' ...';
		console.log('FAIL  ' + label + (detail ? ': ' + detail : ''));
	}
}
function near(label, got, want, tolerance) {
	check(label, Math.abs(got - want) <= tolerance, got + ', expected ' + want + ' within ' + tolerance);
}
function same(label, got, want) {
	check(label, JSON.stringify(got) === JSON.stringify(want),
		JSON.stringify(got) + ', expected ' + JSON.stringify(want));
}

/* Said last. Not process.exit(): on macOS a pipe is written asynchronously,
   and exiting at once can lose the end of a long report. */
function done() {
	console.log(checks + ' checks, ' + failures.length + ' failed');
	process.exitCode = failures.length ? 1 : 0;
}

module.exports = { ROOT, load, check, near, same, done };

/* What the Node tests of tangent.html share: check(), and parts, which are
   run in a few processes at once:

     const { check, part, run } = require('./harness.js');
     part('walls', () => { check('a ship bounces', got, want); });
     run(__filename, [['computers'], ['games']]);

   run() is the last line of a test file. With names of parts on the command
   line it runs those, here; with none it runs them all, each lot it is given
   in a process of its own and what is in no lot in one more, and adds up. */
'use strict';

const { spawn } = require('child_process');

let checks = 0;
const failures = [];
const parts = [];

function check(label, got, want) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failures.push(label);
}
const near = (a, b, tol) => Math.abs(a - b) <= (tol == null ? 1e-9 : tol);
const part = (name, go) => { parts.push({ name, go }); };

function say(n, of, failed) {
  console.log(`\n${n}/${of} checks passed`);
  if (failed.length) { console.log('failed:\n  ' + failed.join('\n  ')); process.exitCode = 1; }
}

/* These parts, here. One that stops short counts as a failure, and the rest
   still run. */
async function here(names) {
  for (const p of parts) {
    if (!names.includes(p.name)) continue;
    try { await p.go(); } catch (e) { console.log(e.stack); check(`${p.name} ran to its end`, String(e), null); }
  }
  say(checks - failures.length, checks, failures);
}

/* A lot in a process of its own: what it said. */
function apart(file, names) {
  return new Promise(done => {
    const child = spawn(process.execPath, [file, ...names], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.on('close', () => done({ names, out }));
  });
}

async function run(file, lots) {
  const asked = process.argv.slice(2), known = parts.map(p => p.name);
  const strange = asked.concat((lots || []).flat()).filter(n => !known.includes(n));
  if (strange.length) { console.log(`no such part: ${strange.join(' ')} (there are ${known.join(' ')})`); process.exitCode = 2; return; }
  if (asked.length || !lots || !lots.length) { await here(asked.length ? asked : known); return; }
  const rest = known.filter(n => !lots.flat().includes(n));
  const runs = await Promise.all(lots.concat(rest.length ? [rest] : []).map(names => apart(file, names)));
  let n = 0, of = 0;
  const failed = [];
  for (const r of runs) {
    const sum = /\n(\d+)\/(\d+) checks passed\n/.exec(r.out);
    process.stdout.write(r.out.replace(/\n\d+\/\d+ checks passed\n[\s\S]*$/, ''));
    if (!sum) { failed.push(`${r.names.join(' ')}: stopped before its end`); of++; continue; }
    n += Number(sum[1]);
    of += Number(sum[2]);
    const list = /\nfailed:\n([\s\S]*)$/.exec(r.out);
    if (list) failed.push(...list[1].trim().split('\n').map(s => s.trim()));
  }
  say(n, of, failed);
}

module.exports = { check, near, part, run };

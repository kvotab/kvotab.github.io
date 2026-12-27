#!/usr/bin/env node
/*
  The monthly check for new ENSDF releases: does it tell what is new, once,
  and does it fail aloud when it cannot know?

      node resources/tests/site/test-ensdf-releases.js

    1. ensdf/scripts/gen-ensdf-archive.mjs --check, on indexes made here from
       the site's own list: the same, a release more, one with other files,
       one gone, things that are no release, and indexes that are none
    2. the shell of .github/workflows/ensdf-releases.yml, taken from the file
       and run by bash as GitHub runs it, with a stand-in for `gh`: an issue
       for what is new, none for what is the same or told already, and a
       failed run, without an issue, when NNDC does not answer
    3. the workflow's times and permissions

  Everything is done in a folder of its own, and nothing is asked of NNDC or
  GitHub. Needs bash and jq for part 2. Exit status 0 when every check passes.
*/
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const WORKFLOW = path.join(ROOT, '.github', 'workflows', 'ensdf-releases.yml');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ensdf-releases-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
const FILES = ['ensdf/scripts/gen-ensdf-archive.mjs', 'ensdf/data/nndc.js', 'ensdf/data/releases.js'];
for (const f of FILES) {
  fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
}
const LIST = path.join(dir, 'ensdf/data/nndc.js');
const listAsWas = fs.readFileSync(LIST, 'utf8');

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? '  ok ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failures.push(label);
}

/* NNDC's index as it would be if it held what the site's list has; `change` gets it by year. */
const read = (f) => { let got; new Function('KVOT_ENSDF_DATA', fs.readFileSync(path.join(dir, f), 'utf8'))((db, kind, value) => { got = value; }); return got; };
const listed = read('ensdf/data/nndc.js').releases;
const newest = read('ensdf/data/releases.js')[0];
function indexWith(change = () => {}) {
  const years = new Map();
  for (const r of listed) for (const f of r.files) {
    const [folder, name] = f.split('/');
    const year = 2000 + Number(folder.slice(4));
    if (!years.has(year)) years.set(year, []);
    years.get(year).push(name);
  }
  change(years);
  const file = path.join(dir, 'index.json');
  fs.writeFileSync(file, JSON.stringify({ distributions: [...years].map(([year, files]) => ({ year, files })) }));
  return file;
}
const script = (...args) => spawnSync(process.execPath, [path.join(dir, FILES[0]), ...args], { encoding: 'utf8' });
const compare = (change) => { const r = script('--check', indexWith(change)); return [r.status, r.stdout.trim()]; };
const link = (year, name) => `[${name}](https://www.nndc.bnl.gov/ensdfarchivals/distributions/dist${year}/${name})`;

/* ---------------------------------------------------------------- 1 */
check('the same as the site: said in a line, status 0', compare(), [0, `The site has what NNDC has: ${listed.length} releases, the newest ${listed[0].label}.`]);
const NEW = [3, `The newest release at NNDC is ENSDF 2090-02-03; the newest on the site is ${newest.label}.\n\nAt NNDC and not in the site's list of the archive:\n\n- ENSDF 2090-02-03: ${link(90, 'ensdf_900203.zip')}`];
check('a release more: named, with a link to its file, status 3', compare((y) => y.set(2090, ['ensdf_900203.zip'])), NEW);
check('an old release more is told too, and is not called the newest', compare((y) => y.get(2012).push('ensdf_120203.zip')),
  [3, `At NNDC and not in the site's list of the archive:\n\n- ENSDF 2012-02-03: ${link(12, 'ensdf_120203.zip')}`]);
const parted = listed.find((r) => r.missing && r.missing[0] === '1-99');
const lacking = parted.files[0].split('/')[1].replace(/\d{3}(?=\.zip$)/, '099');
check('a part that was missing and has come', compare((y) => y.get(2000 + Number(parted.id.slice(0, 2))).push(lacking)),
  [3, `In the list with other files than NNDC has now:\n\n- ${parted.label}: ${[lacking, ...parted.files.map((f) => f.split('/')[1])].map((n) => link(parted.id.slice(0, 2), n)).join(', ')}`]);
check('a release that NNDC has taken away', compare((y) => y.set(2026, y.get(2026).filter((n) => n !== 'ensdf_261001.zip'))), [3, 'In the list and no longer at NNDC:\n\n- ENSDF 2026-10-01']);
check('changes only, XUNDL, loose files and a month that is none are no releases',
  compare((y) => y.set(2090, ['ensdf_900203_upd.zip', 'xundl_900203.zip', 'ensdf_900203.upd', 'A_900203.zip', 'ensdf_901403.zip']))[0], 0);
fs.writeFileSync(LIST, listAsWas.replace('"releases":[\n', '"releases":[\n{"id":"900203","label":"ENSDF 2090-02-03","files":["dist90/ensdf_900203.zip"]},\n'));
check('a release that is in the list, and whose data the site has not, is told all the same',
  compare((y) => y.set(2090, ['ensdf_900203.zip'])), [3, NEW[1].split('\n')[0]]);
fs.writeFileSync(LIST, listAsWas);

const spoilt = { 'no release in it': '{"distributions":[]}', 'another shape': '{"years":{"2026":["ensdf_261207.zip"]}}', 'a page in its place': '<!doctype html><title>Down for maintenance</title>', 'nothing': '' };
for (const [what, text] of Object.entries(spoilt)) {
  const file = path.join(dir, 'spoilt.json');
  fs.writeFileSync(file, text);
  const seen = script('--check', file), made = script(file);
  check(`an index with ${what}: status 1 and nothing said of the site, and the list is not written over`,
    [seen.status, seen.stdout, made.status, fs.readFileSync(LIST, 'utf8') === listAsWas], [1, '', 1, true]);
}
check('--check has written nothing', FILES.map((f) => fs.readFileSync(path.join(dir, f), 'utf8') === fs.readFileSync(path.join(ROOT, f), 'utf8')), [true, true, true]);

/* ---------------------------------------------------------------- 2 */
const flow = fs.readFileSync(WORKFLOW, 'utf8');
const [, indent, body] = /^( +)run: \|\n((?:\1 {2}.*\n|\n)+)/m.exec(flow);
const shell = path.join(dir, 'step.sh');
fs.writeFileSync(shell, body.replace(new RegExp(`^${indent}  `, 'gm'), ''));

const bin = path.join(dir, 'bin');
fs.mkdirSync(bin);
const stand = (name, text) => fs.writeFileSync(path.join(bin, name), `#!/bin/bash\n${text}`, { mode: 0o755 });
/* node: the real one, given the index made here for NNDC's; the first $DOWN calls fail as when NNDC does not answer */
stand('node', `echo x >> "$BOX/tries"; if [ "$(wc -l < "$BOX/tries")" -le "\${DOWN:-0}" ]; then echo "fetch failed" >&2; exit 1; fi\nexec "${process.execPath}" "$@" "$INDEX"\n`);
/* gh: a list of issues in a file, filtered by the real jq, and new ones put into it */
stand('gh', `echo "$*" >> "$BOX/asked"
case "$1 $2" in
  "issue list") [ -z "$GH_DOWN" ] || { echo "HTTP 502" >&2; exit 1; }
    while [ $# -gt 0 ]; do [ "$1" = --jq ] && filter=$2; shift; done; jq -r "$filter" "$BOX/issues.json";;
  "issue create")
    while [ $# -gt 0 ]; do case "$1" in --title) title=$2;; --assignee) who=$2;; --body-file) file=$2;; esac; shift; done
    jq --arg t "$title" --arg w "$who" --rawfile b "$file" '. + [{number: (length + 1), title: $t, who: $w, body: $b}]' "$BOX/issues.json" > "$BOX/n" && mv "$BOX/n" "$BOX/issues.json";;
  *) exit 9;;
esac
`);
let boxes = 0;
function box() { const b = path.join(dir, `box${++boxes}`); fs.mkdirSync(b); fs.writeFileSync(path.join(b, 'issues.json'), '[]'); return b; }
function month(b, change, env = {}) {
  for (const f of ['tries', 'asked']) fs.rmSync(path.join(b, f), { force: true });
  const r = spawnSync('bash', ['-e', shell], { cwd: dir, encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, BOX: b, INDEX: indexWith(change), PAUSE: '0', OWNER: 'the-owner', HOW: 'https://example.org/how', GITHUB_STEP_SUMMARY: path.join(b, 'summary'), ...env } });
  const lines = (f) => (fs.existsSync(path.join(b, f)) ? fs.readFileSync(path.join(b, f), 'utf8').trim().split('\n') : []);
  return { status: r.status, out: r.stdout + r.stderr, tries: lines('tries').length, asked: lines('asked').length, issues: JSON.parse(fs.readFileSync(path.join(b, 'issues.json'), 'utf8')), summary: lines('summary') };
}
const one = (y) => y.set(2090, ['ensdf_900203.zip']);
const two = (y) => y.set(2090, ['ensdf_900203.zip', 'ensdf_900302.zip']);
const b = box();
let r = month(b);
check('a month with nothing new: the run is well, says so in its summary and asks nothing of GitHub', [r.status, r.tries, r.asked, r.issues.length, r.summary[0].startsWith('The site has what NNDC has')], [0, 1, 0, 0, true]);
r = month(b, one);
check('a new release: one issue, to the owner', [r.status, r.issues.map((i) => [i.title, i.who])], [0, [["ENSDF: NNDC's archive has something new", 'the-owner']]]);
check('... that says what is new and leads to how it is put in', [r.issues[0].body.startsWith(`${NEW[1]}\n\n[How a release is put in](https://example.org/how)\n`), /<!-- ensdf-check:[0-9a-f]{16} -->\n$/.test(r.issues[0].body)], [true, true]);
r = month(b, one);
check('the month after, with the same still to do: no second issue', [r.status, r.issues.length, /Told already, in issue 1/.test(r.out)], [0, 1, true]);
r = month(b, two);
check('... and with one more: an issue that has both', [r.status, r.issues.length, ['2090-02-03', '2090-03-02'].map((d) => r.issues[1].body.includes(d))], [0, 2, [true, true]]);
r = month(box(), one, { DOWN: '2' });
check('NNDC answers at the third try: as if at the first', [r.status, r.tries, r.issues.length], [0, 3, 1]);
r = month(box(), one, { DOWN: '3' });
check('NNDC does not answer: the run fails and says why, with no issue', [r.status, r.tries, r.issues.length, r.out.includes("::error::NNDC's archive could not be read")], [1, 3, 0, true]);
r = month(box(), one, { GH_DOWN: '1' });
check('GitHub does not tell which issues there are: the run fails, and none is made twice for it', [r.status !== 0, r.issues.length], [true, 0]);

/* ---------------------------------------------------------------- 3 */
const crons = [...flow.matchAll(/cron: '([^']+)'/g)].map((m) => m[1].split(' '));
const days = listed.filter((x) => x.id.length === 6 && Number(x.id.slice(0, 2)) >= 22).map((x) => Number(x.id.slice(4)));
check('once a month, on a day after those on which releases have been dated since 2022', [crons.length, crons[0].slice(3), Number(crons[0][2]) > Math.max(...days), Number(crons[0][2]) <= 28], [1, ['*', '*'], true, true]);
check('it may read the files and write issues, and no more', /^permissions:\n((?: {2}.*\n)+)/m.exec(flow)[1].trim().split(/\n */), ['contents: read', 'issues: write']);
check('what it uses of others is held to one commit', [...flow.matchAll(/uses: (\S+)/g)].map((m) => /@[0-9a-f]{40}$/.test(m[1])), [true]);
check('it takes the files that the script reads', FILES.map((f) => flow.includes(`            /${f}\n`)), [true, true, true]);

console.log(`\n${checks - failures.length} of ${checks} checks pass`);
if (failures.length) { console.log(`FAILED:\n  ${failures.join('\n  ')}`); process.exitCode = 1; }

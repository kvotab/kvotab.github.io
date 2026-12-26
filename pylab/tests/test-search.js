#!/usr/bin/env node
/* The desktop's search (pylab-search.js), the guide (pylab-guide.js) and the search in all of Help (pylab-help.js), what of
   them needs no browser, in Node (no packages):

   - match: how a text answers what is typed (its start, the start of a word, words in any order, the first letters of its
     words, inside a word), and the letters shown as found; rank: the best first, by name before by what it does;
   - the guide: its subjects are whole, its links lead somewhere, what it calls a function is one, its keys are the page's;
   - what is asked in everyday words finds the function it is about, also in other words, and names spelt wrong are guessed.

       node pylab/tests/test-search.js

   Exit status 0 when every check passes. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
let n = 0;
const failed = [];
function check(label, got, want = true) {
  n += 1;
  const a = JSON.stringify(got), b = JSON.stringify(want);
  console.log(`${a === b ? 'ok  ' : 'FAIL'}  ${label}${a === b ? '' : `: ${a} (expected ${b})`}`);
  if (a !== b) failed.push(label);
}

/* The scripts as the page has them, with a stand-in for what they ask of it. mac: the names of the keys. */
function load(mac) {
  const kept = new Map();
  const g = { console, Promise, URL, setTimeout, document: { documentElement: { dataset: {} } },
    fetch: async (url) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(ROOT, url.replace(/\?.*$/, '')), 'utf8')) }) };
  g.window = g;
  // (el: enough of an element to read its text)
  const el = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat(), get textContent() { return this.kids.map((k) => (k && k.textContent !== undefined ? k.textContent : String(k ?? ''))).join(''); } });
  // (what the engine says of a function in a line, for a few)
  const lines = { movmean: 'The mean over a moving window.', std: 'The standard deviation.', delete: 'Delete files or graphics objects.' };
  g.PL = { engine: { state: 'ready', call: async () => lines }, util: { el, icon: () => el('svg'), isMac: mac, modName: mac ? '⌘' : 'Ctrl+', store: { get: (k, d) => (kept.has(k) ? kept.get(k) : d), set: (k, v) => kept.set(k, v) } } };
  vm.createContext(g);
  for (const f of ['guide', 'help', 'search']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'pylab', 'js', `pylab-${f}.js`), 'utf8'), g, { filename: `pylab-${f}.js` });
  return g.PL;
}

async function main() {
  const PL = load(true);
  const { match, rank, kindOf } = PL.search;

  /* ---- match ---- */
  // the letters found, in brackets
  const shown = (q, t) => { const m = match(q, t); if (!m) return null; let out = '', at = 0; for (const [a, b] of m.marks) { out += `${t.slice(at, a)}[${t.slice(a, b)}]`; at = b; } return out + t.slice(at); };
  check('match: the whole of it', shown('find files', 'Find Files'), '[Find Files]');
  check('match: its start', shown('fin', 'Find Files'), '[Fin]d Files');
  check('match: the start of a word', shown('fil', 'Find Files'), 'Find [Fil]es');
  check('match: a word after a capital, a figure and a dot', [shown('res', 'plotResiduals'), shown('3', 'plot3'), shown('m', 'run.m')], ['plot[Res]iduals', 'plot[3]', 'run.[m]']);
  check('match: words in any order', shown('files fi', 'Find Files'), '[Fi]nd [Files]');
  check('match: the first letters of its words', [shown('rs', 'Run Section'), shown('of', 'Open a File'), shown('af', 'Open a File'), shown('swv', 'Save Workspace Variables')], ['[R]un [S]ection', null, 'Open [a] [F]ile', '[S]ave [W]orkspace [V]ariables']);
  check('match: inside a word from three letters on', [shown('tio', 'Run Section'), shown('io', 'Run Section')], ['Run Sec[tio]n', null]);
  check('match: nothing typed, nothing found', [match('', 'x'), match('  ', 'x'), match('q', 'Run')], [null, null, null]);
  check('match: letters with marks on them', shown('öv', 'Kör övning'), 'Kör [öv]ning');
  const s = (q, t) => match(q, t).score;
  check('match: the better the answer the more it counts', s('run', 'run') > s('run', 'runs') && s('run', 'runs') > s('run', 'to run') && s('run', 'to run') > s('run', 'Remove Unused Names') && s('run', 'Remove Unused Names') > s('run', 'overrun'));
  check('rank: by name before by what it does, ties as they stand', rank('run', [{ label: 'A', detail: 'Run it' }, { label: 'Rerun' }, { label: 'Run B' }, { label: 'Run C' }, { label: 'none' }]).map((r) => r.it.label), ['Run B', 'Run C', 'Rerun', 'A']);
  check('rank: what is used counts more', rank('plo', [{ label: 'plota' }, { label: 'plotb', bias: 30 }]).map((r) => r.it.label), ['plotb', 'plota']);
  check('kindOf: by the ending', ['a.m', 'a.MAT', 'b/c.csv', 'x.jpeg', '.hidden', 'Makefile', 'a.xyz'].map(kindOf), ['mfile', 'mat', 'text', 'image', 'other', 'other', 'other']);

  /* ---- the files opened last ---- */
  const { recent } = PL;
  for (const p of ['/a.m', '/d/b.m', '/d/c.m', '/a.m']) recent.note(p);
  check('recent: the last one first, each once', recent.list().map((r) => r.p), ['/a.m', '/d/c.m', '/d/b.m']);
  recent.moved('/d', '/e');
  check('recent: a folder renamed', recent.list().map((r) => r.p), ['/a.m', '/e/c.m', '/e/b.m']);
  recent.forget('/e');
  check('recent: a folder deleted', recent.list().map((r) => r.p), ['/a.m']);
  for (let i = 0; i < 40; i++) recent.note(`/${i}.m`);
  check('recent: no more than twenty', [recent.list().length, recent.list()[0].p], [20, '/39.m']);

  /* ---- the guide ---- */
  const src = fs.readFileSync(path.join(ROOT, 'pylab', 'js', 'pylab-help.js'), 'utf8');
  const known = new Set([...src.slice(src.indexOf('const CATEGORIES'), src.indexOf('class HelpView')).matchAll(/\['[^']+', '([^']+)'\]/g)].flatMap((m) => m[1].split(' ')));
  for (const mac of [true, false]) {
    const all = load(mac).guide(), keys = all.map((t) => t.key), on = mac ? 'a Mac' : 'others';
    const texts = all.flatMap((t) => t.body.flatMap((b) => (typeof b === 'string' ? [b] : b.ul ? b.ul : b.keys ? b.keys.flat() : b.ex ? [b.ex.title, b.ex.intro, b.ex.after] : [b.h]))).filter((x) => x !== undefined);
    check(`guide, ${on}: every subject has a name, what it is about and something to say`, all.filter((t) => !/^\w+$/.test(t.key) || !t.title || !t.about || /\.$/.test(t.about) || t.body.length < 1).map((t) => t.key), []);
    check(`guide, ${on}: no two of one name`, new Set(keys).size === keys.length && new Set(all.map((t) => t.title)).size === keys.length);
    check(`guide, ${on}: only blocks the page can draw`, all.flatMap((t) => t.body.filter((b) => typeof b !== 'string' && !(b.h || b.ul || b.keys || (b.ex && b.ex.title && b.ex.code))).map(() => t.key)), []);
    check(`guide, ${on}: every link leads to a subject`, texts.flatMap((x) => [...x.matchAll(/\]\(topic:(\w+)\)/g)].map((m) => m[1])).filter((k) => !keys.includes(k)), []);
    check(`guide, ${on}: backticks come in pairs, brackets are no broken links`, texts.filter((x) => (x.match(/`/g) || []).length % 2 || /\]\((?!topic:\w+\))/.test(x)), []);
    // a word in backticks is a function, a word of the language or an example's variable: a function misspelt would be none
    const words = new Set(texts.flatMap((x) => [...x.matchAll(/`([A-Za-z]\w*)`/g)].map((m) => m[1])));
    check(`guide, ${on}: what stands as code is a function`, [...words].filter((w) => !known.has(w) && !['rs'].includes(w)), []);
    check(`guide, ${on}: the keys are this computer's`, texts.filter((x) => (mac ? /Ctrl\+(?!C\b|Space|Shift\+Space)/ : /⌘|⇧|⌥/).test(x)), []);
    check(`guide, ${on}: no history of the page, no other product by name`, texts.filter((x) => /\b(now also|new in|no longer|since version|Ecolego|Octave|MathWorks)\b/i.test(x)), []);
  }

  /* ---- all of Help searched ---- */
  const first = async (q, k = 3) => (await PL.helpFind.all(q)).pages.slice(0, k).map((p) => p.names[0]);
  check('find: a function by its name comes first', await first('linspace', 1), ['linspace']);
  check('find: by the start of a name', (await first('linsp', 1)), ['linspace']);
  check('find: by what it does', (await first('random integers', 1)), ['randi']);
  check('find: by a word on its page', (await first('trapezoidal rule', 1)), ['trapz']);
  check('find: by a word of an example', (await PL.helpFind.all('yyaxis')).pages.some((p) => p.names[0] !== 'yyaxis' && /yyaxis/.test(p.text)));
  check('find: in other words (average: mean)', (await first('moving average', 4)).includes('movmean'));
  const files = await PL.helpFind.all('deleted file');
  check('find: a place in the guide, by its heading', [files.topics[0].t.key, files.topics[0].head], ['files', 'Deleted files']);
  check('find: one function of a page that has several, by what is said of it', (await PL.helpFind.all('delete files')).pages.slice(0, 1).map((p) => [p.names.includes('movefile'), p.names[0], p.summary]), [[true, 'delete', 'Delete files or graphics objects.']]);
  const none = await PL.helpFind.all('zzzq');
  check('find: nothing', [none.pages.length, none.topics.length], [0, 0]);
  check('find: every word has to be there', (await PL.helpFind.all('linspace zzzq')).pages.length, 0);
  check('find: signs of a pattern are only signs', (await PL.helpFind.all('a.*(b')).pages.length, 0);
  check('near: a letter left out, two that changed places, one too many', ['linspce', 'polt', 'meann'].map((q) => PL.helpFind.near(q)[0]), ['linspace', 'plot', 'mean']);
  check('near: nothing for words that are far from any', PL.helpFind.near('qwertyuiop'), []);

  console.log(`\n${n - failed.length} of ${n} checks passed`);
  if (failed.length) console.log(`failed:\n  ${failed.join('\n  ')}`);
  process.exitCode = failed.length ? 1 : 0;
}

main();

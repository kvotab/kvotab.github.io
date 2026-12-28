#!/usr/bin/env node
/*
  rtm-words.js: what each word of a model text means, for the line under the
  text when the cursor is on it.

  Two things are held to here. No word the model reads is without its
  sentence: the sections and settings are rtm-model.js's own tables, the
  words a species line may carry are read out of its source, and the colouring
  takes its words from the same table, so that a word cannot be coloured and
  not explained. And what stands at a place of the text is taken for a word
  only where the model would read it as one: the g of CO2(g), the A of [A] and
  a species that is called k are not.

    node rtm/tests/test-words.js
*/
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const HERE = path.join(__dirname, '..');
const M = require(path.join(HERE, 'js/rtm-model.js'));
const W = require(path.join(HERE, 'js/rtm-words.js'));
const SOURCE = fs.readFileSync(path.join(HERE, 'js/rtm-model.js'), 'utf8');
const PAGE = fs.readFileSync(path.join(HERE, '..', 'rtm.html'), 'utf8');

let checks = 0;
let failed = 0;
function check(label, got, want = true) {
  checks += 1;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed += 1;
  console.log(`  ${ok ? 'ok ' : 'FAIL'} ${label}${ok ? '' : `\n         got  ${JSON.stringify(got)}\n         want ${JSON.stringify(want)}`}`);
}

/** Every entry of the table: [where, sentence, help]. */
function entries() {
  const out = [];
  const put = (where, e) => {
    out.push([where, e[0], e[1]]);
    for (const [v, says] of Object.entries(e[2] || {})) out.push([`${where} = ${v}`, says, e[1]]);
  };
  for (const [k, e] of Object.entries(W.SECTIONS)) put(`<${k}>`, e);
  for (const [k, e] of Object.entries(W.SETTINGS)) put(k, e);
  for (const table of ['WORDS', 'KEYS', 'READS', 'PLACES']) {
    for (const [sec, words] of Object.entries(W[table])) for (const [k, e] of Object.entries(words)) put(`${table} ${sec} ${k}`, e);
  }
  for (const [k, e] of Object.entries(W.FUNCTIONS)) put(`${k}( )`, e);
  return out;
}

console.log('every word has its sentence');
{
  check('every section of the model, and <TABLE>', Object.keys(W.SECTIONS).sort(), [...M.SECTIONS, 'TABLE'].sort());
  check('every setting', Object.keys(W.SETTINGS).sort(), Object.keys(M.SETTINGS).sort());
  // The words a setting may take, but for units, whose names say what they are.
  const unsaid = [];
  for (const [name, spec] of Object.entries(M.SETTINGS)) {
    if (['TIME_UNIT', 'CONC_UNIT'].includes(name)) continue;
    const of = W.SETTINGS[name][2] || {};
    const words = [...(spec.of || []), ...Object.keys(spec.words || {}), ...(spec.kind === 'flag' ? ['0', '1', 'yes', 'no'] : [])];
    for (const w of words) if (of[w] === undefined && of[W.SAME[w]] === undefined && !(name === 'LEFT' && w === 'semi-infinite')) unsaid.push(`${name} = ${w}`);
    for (const w of Object.keys(of)) if (!words.includes(w)) unsaid.push(`${name} = ${w}, which the model does not take`);
  }
  check('every word a setting may take, and none it may not', unsaid, []);

  // A species' line, as readSpecies reads it: the keys it compares with, the words it looks for.
  const reader = SOURCE.slice(SOURCE.indexOf('  function readSpecies'), SOURCE.indexOf('  function readSpecies') + 30000);
  const body = reader.slice(0, reader.indexOf('\n  function ', 40));
  const keys = new Set([...body.matchAll(/key === '([a-z0-9_]+)'/g)].map((m) => m[1]));
  const words = new Set([...body.matchAll(/\/\^\(?([a-z_|]+)\)?\$\/i\.test\(part\)/g)].flatMap((m) => m[1].split('|')));
  check('the model\'s reader of a species\' line was found', [keys.size > 20, words.size > 12], [true, true]);
  check('every key a species may carry', [...keys].filter((k) => !W.KEYS.SPECIES[k]).concat(Object.keys(W.KEYS.SPECIES).filter((k) => !keys.has(k))), []);
  check('every word a species may carry', [...words].filter((k) => !W.WORDS.SPECIES[k]).concat(Object.keys(W.WORDS.SPECIES).filter((k) => !words.has(k))), []);
}

console.log('\nthe sentences');
{
  const all = entries();
  check(`none is empty, ends in a stop or is longer than a line and a half (${all.length} of them)`, all.filter(([, s]) => !s || /[.:;,]$/.test(s) || s.length > 125).map(([w, s]) => `${w}: ${s.length}`), []);
  check('each begins in lower case, but where a name does', all.filter(([, s]) => /^[A-Z]/.test(s) && !/^(Debye|Drummond)/.test(s)).map(([w]) => w), []);
  check('each points to a heading of the Help', all.filter(([, , h]) => !new RegExp(`<h[34] id="${h}"`).test(PAGE)).map(([w, , h]) => `${w}: ${h}`), []);
  const names = new Set(Object.keys(M.SETTINGS));
  const said = all.flatMap(([w, s]) => (s.match(/\b[A-Z][A-Z]+(?:_[A-Z]+)*\b/g) || []).filter((n) => !names.has(n) && !['SI', 'SR', 'NDF', 'BDF', 'SIT', 'PITZER', 'LLNL', 'EQUILIBRIUM', 'VOLUMES', 'THETA', 'PHREEQC', 'FARFCOMP', 'FACES'].includes(n)).map((n) => `${w}: ${n}`));
  check('a setting named in one is a setting', said, []);
}

/** What stands at the | of a text with one in it. */
function at(text) {
  const i = text.indexOf('|');
  return W.wordAt(text.slice(0, i) + text.slice(i + 1), i, i);
}
const brief = (x) => x && [x.kind, x.name];

console.log('\nwhat stands at the cursor');
{
  const S = (line) => `<SETTINGS>\n${line}\n`;
  check('a setting, wherever on its line', [S('|GRID = log'), S('GR|ID = log'), S('GRID = l|og'), S('  GRID = log  |')].map((t) => brief(at(t))), new Array(4).fill(['setting', 'GRID']));
  check('  with the value it has', at(S('GRID = log|')).value.word, 'log');
  check('  and the others it might have', at(S('GRID = log|')).value.others, ['linear', 'powerlaw', 'faces']);
  const t = S('LEFT   = cauchy   # an inlet');
  const v = W.wordAt(t, 14, 14).value;
  check('  where in the text the value stands', t.slice(v.start, v.end), 'cauchy');
  check('a value by another name is explained as what it is', v.says, W.SETTINGS.LEFT[2].robin);
  check('a flag by its number and by its word', [at(S('ADVECTION = 1|')).value.says, at(S('ADVECTION = yes|')).value.says], ['it does', 'it does']);
  check('a number, a unit: the setting alone', [at(S('TEND = 3|0 d')).value, at(S('TIME_UNIT = da|y')).value], [null, null]);
  check('no setting, no answer', at(S('NOTHING = |3')), null);
  check('a comment has none', at(S('GRID = log   # the GR|ID')), null);
  check('a section', [brief(at('<SPE|CIES>\nA 1\n')), brief(at('|<SPECIES>\nA 1\n')), brief(at('A\n<TA|BLE dose log>\n'))], [['section', '<SPECIES>'], ['section', '<SPECIES>'], ['section', '<TABLE>']]);
  check('a table\'s word, and not its name', [brief(at('<TABLE dose l|og>\n')), at('<TABLE do|se log>\n')], [['word', 'log'], null]);
  const P = (line) => `<SPECIES>\n${line}\n`;
  check('a word on a species\' line', brief(at(P('Calcite 0.1 min|eral dissolve_only'))), ['word', 'mineral']);
  check('  but not its name, whatever that is', at(P('ga|s 0.1')), null);
  check('a key, with a space before its = or not', [brief(at(P('A 1 D|=1e-9'))), brief(at(P('A 1 |left = 2')))], [['key', 'D'], ['key', 'left']]);
  check('  the caret on the number it is given, too', [brief(at(P('A 1 D=1e-|9'))), brief(at(P('A 1 D = |1e-9'))), brief(at(P('A 1 D=1e-9| z=2')))], [['key', 'D'], ['key', 'D'], ['key', 'D']]);
  const d = W.wordAt(P('A 1 D = 1e-9'), 15, 15);
  check('  and where that number begins', P('A 1 D = 1e-9').slice(d.valueAt), '1e-9\n');
  check('the number a line begins with is on no key', at(P('A 1|.5 D=1e-9')), null);
  check('the g of CO2(g) and the e of e- are no words', [at(P('CO2(|g) 1 gas')), at(P('e|- electron'))], [null, null]);
  const R = (line) => `<REACTIONS>\n${line}\n`;
  check('a reaction\'s constant, where it is given', brief(at(R('A => B, k| = 2'))), ['key', 'k']);
  check('  and not where the law reads it', at(R('A => B, r = q*[A]*k|, k = 2, q = 1')), null);
  check('a function, SI( ) in capitals', [brief(at(R('A => B, r = e|xp(-1/TK)*[A]'))), brief(at(R('A => B, r = 1 - S|I(Calcite)'))), at(R('A => B, r = 1 - s|i(Calcite)'))], [['function', 'exp( )'], ['function', 'SI( )'], null]);
  check('what a law reads', [brief(at(R('A => B, r = exp(-1/T|K)'))), brief(at(R('A => B, r = 0.5*I|'))), brief(at(R('=> B, r = dose(t|)')))], [['read', 'TK'], ['read', 'I'], ['read', 't']]);
  check('  not a species that is called so, in brackets or in the equation', [at(R('A => B, r = [t|]')), at(R('t| => B, k = 1')), at(R('A => I|-, r = 2*[A]'))], [null, null, null]);
  check('the cell\'s own numbers in a parameter', [brief(at('<PARAMETERS>\nq all 2*x|\n')), brief(at('<PARAMETERS>\nq all w|/2\n')), brief(at('<PARAMETERS>\nq all i|+1\n'))], [['read', 'x'], ['read', 'w'], ['read', 'i']]);
  check('  i is the cell there, I the ionic strength in a law', [at('<PARAMETERS>\nq all i|\n').says, at(R('A => B, r = I|')).says], ['the number of the cell, from 0', 'how salt the water is: its ionic strength']);
  check('cells given in metres: a part of the column, and one place in it', [brief(at('<PARAMETERS>\npor 0-0.3|5m 0.4\n')), brief(at('<INITIAL>\nA |1e-3-0.35m 2\n')), brief(at('<INITIAL>\nA 0.2m| 2 fixed\n'))], [['word', '0-0.35m'], ['word', '1e-3-0.35m'], ['word', '0.2m']]);
  check('  not cells by their numbers, nor the value after them', [at('<PARAMETERS>\npor 0-|9 0.4\n'), at('<PARAMETERS>\npor 0-0.35m 0.|4\n')], [null, null]);
  check('a relation\'s log K, and a phase\'s', [at('<EQUILIBRIUM>\nA <=> B, lo|gK = 2\n').says === at('<PHASES>\nA <=> B, lo|gK = 2\n').says, brief(at('<PHASES>\nA <=> B, lo|gK = 2\n'))], [false, ['key', 'logK']]);
  check('the section is that of the heading above, comments and blank lines between', brief(at('<SPECIES>\nA 1\n\n# <REACTIONS> is below\n<REACTIONS>   # here\n\n\nA => B, k| = 2\n')), ['key', 'k']);
  check('a selection that is the word, and one that is more', [brief(W.wordAt('<SPECIES>\nA 1 fixed\n', 14, 19)), W.wordAt('<SPECIES>\nA 1 fixed\n', 12, 19)], [['word', 'fixed'], null]);
}

console.log('\nin the built-in model and the examples');
{
  const box = {};
  vm.createContext(box);
  vm.runInContext(`${fs.readFileSync(path.join(HERE, 'js/rtm-default.js'), 'utf8')};this.D = RTM_DEFAULT_MODEL;`, box);
  vm.runInContext(`${fs.readFileSync(path.join(HERE, 'js/rtm-examples.js'), 'utf8')};this.E = typeof RTM_EXAMPLES !== 'undefined' ? RTM_EXAMPLES : window.RTM_EXAMPLES;`, Object.assign(box, { window: {} }));
  const texts = [['built-in', box.D], ...box.E.map((e) => [e.id, e.text])];
  // Every setting's line, every heading, every key=value of a species, has its words.
  const dumb = [];
  let words = 0;
  for (const [id, text] of texts) {
    let pos = 0;
    let section = '';
    for (const line of text.split('\n')) {
      const code = line.replace(/(^|\s)#.*$/, '$1');
      const head = /^\s*<\s*([A-Za-z_]+)/.exec(code);
      if (head) section = head[1].toUpperCase();
      const spots = head ? [head[0].length] : [];
      if (!head && section === 'SETTINGS' && code.trim()) spots.push(code.length - code.trimStart().length);
      if (!head && ['SPECIES', 'EQUILIBRIUM', 'PHASES'].includes(section)) for (const m of code.matchAll(/([A-Za-z_][A-Za-z0-9_]*)\s*=(?![>=])/g)) spots.push(m.index);
      if (!head && section === 'SPECIES') for (const m of code.matchAll(/\s([a-z_]{3,})(?=\s|$)/g)) spots.push(m.index + 1);
      for (const at0 of spots) {
        words += 1;
        if (!W.wordAt(text, pos + at0, pos + at0)) dumb.push(`${id}: ${line.trim().slice(0, 60)} (at ${at0})`);
      }
      pos += line.length + 1;
    }
  }
  check(`each of their settings, headings, keys and words is explained (${words} of them in ${texts.length} texts)`, dumb.slice(0, 8), []);
}

console.log(`\n${checks - failed} of ${checks} checks passed`);
process.exitCode = failed ? 1 : 0;

#!/usr/bin/env node
/* What is offered while a model text is typed (rtm/js/rtm-offer.js): which words may stand where the cursor is, in every
   section, and what is put in for the letters begun. Every word that the examples use and the page can know is typed again
   by its first letters, and has to be offered.

       node rtm/tests/test-offer.js [-v]
*/
'use strict';

const path = require('path');

const root = path.join(__dirname, '..', '..');
const load = (file) => require(path.join(root, 'rtm/js', file));
const RtmModel = load('rtm-model.js');
const RtmWords = load('rtm-words.js');
const RtmOffer = load('rtm-offer.js');
const { RTM_EXAMPLES } = load('rtm-examples.js');

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}

const MODEL = `## A dye
<SETTINGS>
MODE = batch
TEND = 10

<SPECIES>
A       1
Ca+2    1e-3   D=1e-9     # what the rock gives
CO3-2   2e-3
HCO3-   0
Calcite 0.1  mineral

<PARAMETERS>
kdoc = 0.05    # measured
pores  all  1

<TABLE release>
t   x
0   1

`;
/** What is offered at the | in a text. */
function at(text, asked = false) {
  const p = text.indexOf('|');
  const s = text.slice(0, p) + text.slice(p + 1);
  const got = RtmOffer.offers(s, p, asked);
  return got && { ...got, s, p };
}
const words = (text, asked) => { const o = at(text, asked); return o && o.items.map((it) => it.word); };
/** The text once a word that is offered has been put in, the cursor as |. */
function put(text, word, asked = false) {
  const o = at(text, asked);
  const it = o && o.items.find((x) => x.word === word);
  if (!it) return `(${word} is not offered: ${o ? o.items.map((x) => x.word) : 'nothing is'})`;
  const done = o.s.slice(0, o.from) + it.puts;
  const cut = done.length - it.back;
  const line = (done + o.s.slice(o.to));
  const from = line.lastIndexOf('\n', cut - 1) + 1;
  const to = line.indexOf('\n', cut);
  return `${line.slice(from, cut)}|${line.slice(cut, to < 0 ? undefined : to)}`;
}
const inside = (section, line) => `${MODEL}<${section}>\n${line}`;
const settings = (line) => `<SETTINGS>\n${line}`;

console.log('\n--- the headings ---');
check('after a <, every section', [words('<|').length, words('<|')[0], words(`${MODEL}<|`).slice(0, 3)], [18, '<SETTINGS>', ['<REACTIONS>', '<INITIAL>', '<INFLOW>']]);
check('  those the text has already last, but for a table, of which there may be many', [words(`${MODEL}<|`).indexOf('<TABLE>') < words(`${MODEL}<|`).indexOf('<SETTINGS>'), words(`${MODEL}<|`).slice(-3)], [true, ['<SETTINGS>', '<SPECIES>', '<PARAMETERS>']]);
check('begun, it is ended whole; of a table the cursor is where its name goes', [put('<SP|', '<SPECIES>'), put('<re|', '<REACTIONS>'), put('<TA|>', '<TABLE>')], ['<SPECIES>|', '<REACTIONS>|', '<TABLE |>']);
check('  also without the <, before the first of them; and where it is whole already nothing is offered', [put('SPEC|', '<SPECIES>'), words('SP|'), words('<SPECIES>|'), words('<SPECIES|>')], ['<SPECIES>|', null, null, null]);

console.log('\n--- a setting and its value ---');
check('a setting by its first letters, in capitals or not, with its = and what it means', [words(settings('te|')), put(settings('te|'), 'TEND'), at(settings('te|')).items[0].says], [['TEND', 'TEMPERATURE'], 'TEND = |', RtmWords.SETTINGS.TEND[0]]);
check('  or by a later part of its name; and one that the text gives already is not offered again', [words(settings('depth|')), words(`${settings('TEND = 3')}\nTE|`), words(settings('TE| = 3'))], [['MATRIX_DEPTH'], ['TEMPERATURE'], ['TEND', 'TEMPERATURE']]);
check('  the = that stands there is not written twice', put(settings('TE| = 3'), 'TEMPERATURE'), 'TEMPERATURE| = 3');
check('its value: at once after the =, where it is one of a few words', [words(settings('MODE = |')), words(settings('MODE=|')), put(settings('GEOMETRY = c|'), 'cylinder'), words(settings('TEND = |')), words(settings('MODE = batch|'))], [['batch', 'transport'], ['batch', 'transport'], 'GEOMETRY = cylinder|', null, null]);
check('  a value that is there is let be, and changed when one asks', [words(settings('MODE = | batch')), put(settings('MODE = | batch'), 'transport', true)], [null, 'MODE = transport|']);
check('  units, solvers, and a porosity given by cell', [words(settings('TIME_UNIT = |')), words(settings('CONC_UNIT = |')), words(settings('METHOD = r|')), words(MODEL.replace('TEND = 10', 'POROSITY = p|'))], [['second', 'minute', 'hour', 'day', 'year'], ['mol/L', 'mol/kgw'], ['ros23', 'radauiia5', 'rodas5p'], ['pores']]);
{
  // Every value that is offered is one that the model reads.
  const wrong = [];
  for (const name of Object.keys(RtmWords.SETTINGS)) {
    for (const word of words(settings(`${name} = |`)) || []) {
      try { RtmModel.compile(`<SETTINGS>\n${name} = ${word}\n<SPECIES>\nA 1\n`); } catch (e) { if (/is not one of|expects|must be one|not a/.test(e.message)) wrong.push(`${name} = ${word}: ${e.message}`); }
    }
  }
  check('  and each that is offered is one that the model reads', wrong, []);
}
check('when one asks, on an empty line, all that is not given yet', [words(settings('|')), words(settings('|'), true).length, Object.keys(RtmWords.SETTINGS).length], [null, Object.keys(RtmWords.SETTINGS).length, Object.keys(RtmWords.SETTINGS).length]);

console.log('\n--- an equation, and its rate ---');
check('the text’s own species, by their first letters, whatever stands before them', [words(inside('REACTIONS', 'C|')), words(inside('REACTIONS', 'A + 2H|')), put(inside('REACTIONS', 'A + 2 HC|'), 'HCO3-'), put(inside('REACTIONS', 'A + 2HC|'), 'HCO3-'), words(inside('EQUILIBRIUM', 'A <=> c|')), words(inside('PHASES', 'Gypsum <=> C|'))],
  [['Ca+2', 'CO3-2', 'Calcite'], ['HCO3-', 'H2O'], 'A + 2 HCO3-|', 'A + 2HCO3-|', ['Ca+2', 'CO3-2', 'Calcite'], ['Ca+2', 'CO3-2', 'Calcite']]);
check('  each with what the text says of it: its remark, or what stands after its name', at(inside('REACTIONS', 'C|')).items.map((it) => it.says), ['what the rock gives', '2e-3', '0.1 mineral']);
check('  and those of other equations that are not listed yet', [words(`${inside('REACTIONS', 'A => Xe, k = 1')}\nX|`), at(`${inside('REACTIONS', 'A => Xe, k = 1')}\nX|`).items[0].says], [['Xe'], 'in an equation, and not listed in <SPECIES> yet']);
check('  not a phase’s own name, which is new, nor in the middle of a name', [words(inside('PHASES', 'C|')), words(inside('REACTIONS', 'Ca|+2 => A')), words(inside('REACTIONS', 'C|a+2 => A'))], [null, null, null]);
check('after its comma, what the line may say', [put(inside('REACTIONS', 'A => , k|'), 'kf'), put(inside('EQUILIBRIUM', 'A <=> Calcite, l|'), 'logK'), put(inside('EQUILIBRIUM', 'A <=> Calcite, logK = 3, d|'), 'dH'), words(inside('REACTIONS', 'A => , |')), words(inside('REACTIONS', 'A => , k = 1, |'), true)],
  ['A => , kf = |', 'A <=> Calcite, logK = |', 'A <=> Calcite, logK = 3, dH = |', null, ['kf', 'kb', 'r', 'rb', 'on']]);
check('in a rate: a species in its brackets, which are closed; a parameter, a table, a function, the clock', [words(inside('REACTIONS', 'A => , r = [|')), put(inside('REACTIONS', 'A => , r = 2*[H|'), 'HCO3-'), put(inside('REACTIONS', 'A => , r = 2*[H|]'), 'HCO3-'), put(inside('REACTIONS', 'A => , r = kd|'), 'kdoc'), put(inside('REACTIONS', 'A => , r = kdoc*rel|'), 'release'), put(inside('REACTIONS', 'A => , r = kdoc*ex|'), 'exp'), words(inside('REACTIONS', 'A => , r = kdoc*T|'))],
  [['A', 'Ca+2', 'CO3-2', 'HCO3-', 'Calcite'], 'A => , r = 2*[HCO3-]|', 'A => , r = 2*[HCO3-|]', 'A => , r = kdoc|', 'A => , r = kdoc*release(|', 'A => , r = kdoc*exp(|', ['TK', 'TC', 't']]);
check('  what the rate counts, one of two words', words(inside('REACTIONS', 'A => , k = 1, on = |')), ['water', 'inventory']);
check('  no names in what is a number: a logK', [words(inside('EQUILIBRIUM', 'A <=> Calcite, logK = k|')), words(inside('PHASES', 'Gypsum <=> Ca+2, logK = k|'))], [null, null]);

console.log('\n--- the other sections ---');
const species = (line, mode = 'batch') => `${MODEL.replace('batch', mode).replace('Calcite 0.1  mineral', line)}`;
check('a species’ line: what it may say, those of a column first where there is one', [words(species('Calcite 0.1 m|')), put(species('Calcite 0.1 m|'), 'mass'), words(species('B 0 |'), true).slice(0, 2), words(species('B 0 |', 'transport'), true).slice(0, 4), words(species('B 0 D=1 l|', 'transport')), words(species('B 0 D=1 d|', 'transport'))],
  [['mineral', 'mass'], 'Calcite 0.1 mass=|', ['fixed', 'immobile'], ['D', 'left', 'right', 'fixed'], ['left'], ['dissolve_only', 'drummond', 'Dm', 'De', 'dz0', 'dz1', 'dz2']]);
check('  a number by a parameter’s name, and the mineral that places go with', [words(species('B 0 D=k|')), words(species('Hfo surface per=|'))], [['kdoc'], ['A', 'Ca+2', 'CO3-2', 'HCO3-', 'Hfo']]);
check('  its name, where an equation has one that is not listed', [words(`${inside('REACTIONS', 'A => CaCO3, k = 1')}\n<SPECIES>\nC|`), words(`${inside('REACTIONS', 'A => CaCO3, k = 1')}\n<SPECIES>\n|`), words(species('C|'))], [['CaCO3'], null, null]);
check('an output: names in brackets, then its unit', [words(inside('OUTPUT', 'al|')), put(inside('OUTPUT', 'alk = 2*[C|'), 'CO3-2'), words(inside('OUTPUT', 'alk = max([A], k|')), put(inside('OUTPUT', 'alk = 2*[A], u|'), 'unit'), words(inside('OUTPUT', 'alk = 2*[A], unit = m|'))], [null, 'alk = 2*[CO3-2]|', ['kdoc'], 'alk = 2*[A], unit = |', null]);
const outputs = inside('OUTPUT', 'calcium = 40*[Ca+2], unit = g/L\n<DATA>\n');
check('what was measured: its first word, then what each column is', [words(inside('DATA', 't|')), words(inside('DATA', '|'), true), words(`${outputs}time  c|`), put(`${outputs}time  A  s|`, 'sd'), words(`${outputs}time  A  a|`), words(`${outputs}sys(Ca)  A  p|`), words(`${outputs}time  A\n1  |`, true)],
  [['time'], ['time', 'distance', 'radius', 'depth', 'pH', 'pe', 'Eh'], ['Ca+2', 'CO3-2', 'Calcite', 'calcium', 'cell'], 'time  A  sd(|', ['at'], ['pH', 'pe', 'pH'], null]);
check('an inflow: its times, then a species a line', [words(inside('INFLOW', '|'), true), words(inside('INFLOW', 't  5\nC|')), words(inside('INFLOW', 't  5\nCa+2  0  C|'))], [['t'], ['Ca+2', 'CO3-2', 'Calcite'], null]);
check('the start by cell, and a parameter by cell or by a formula', [words(inside('INITIAL', 'H|')), words(inside('INITIAL', 'Ca+2 a|')), words(inside('INITIAL', 'Ca+2 all 1 f|')), words(inside('PARAMETERS', 'k|')), words(inside('PARAMETERS', 'q m|')), words(inside('PARAMETERS', 'q = 2*k|'))],
  [['HCO3-'], ['all', 'abs'], ['fixed'], null, ['matrix', 'min', 'max'], ['kdoc']]);
check('an activity model: its own words, and the species', [words(inside('PITZER', 'b|')), words(inside('SIT', 'Ca+2  c|')), words(inside('CONDUCTANCE', 'Ca+2 g|'))], [['b0', 'b1', 'b2'], ['CO3-2', 'Calcite'], ['gfw']]);
check('nothing in a comment, in the middle of a word, in a table’s numbers', [words(settings('# TE|')), words(settings('TEND = 1  # MO|')), words(settings('TE|ND = 3')), words(settings('T|END = 3'), true), words(`${MODEL}<TABLE x>\nt  C|`)], [null, null, null, null, null]);
check('nothing goes wrong at the ends of a text, in an empty one or on a line of its own', [words('|'), words('|', true).length, words(`${MODEL}|`), words(`|${MODEL}`)], [null, 18, null, null]);

console.log('\n--- every word of the language, and every name of the examples ---');
{
  // Each key and word of each section is offered in it to one who asks, spelled as the model has it.
  const line = { SPECIES: 'B 0 |', REACTIONS: 'A => , |', EQUILIBRIUM: 'A <=> Calcite, |', PHASES: 'Gypsum <=> A, |', OUTPUT: 'q = 2, |', DATA: 'sys(Ca)  |', INITIAL: 'A |', PARAMETERS: 'q |' };
  const missing = [];
  for (const [table, kind] of [[RtmWords.KEYS, 'a key'], [RtmWords.WORDS, 'a word']]) {
    for (const [section, of] of Object.entries(table)) {
      if (section === 'TABLE' || (section === 'REACTIONS' && kind === 'a word') || section === 'INFLOW') continue;
      const first = section === 'DATA' && kind === 'a word';
      const got = new Set((words(inside(section, first ? '|' : line[section] || 'Ca+2 |'), true) || []).map((w) => w.toLowerCase()));
      const more = new Set((words(inside(section, '|'), true) || []).map((w) => w.toLowerCase()));
      for (const w of Object.keys(of)) if (!got.has(w) && !more.has(w)) missing.push(`${section}: ${w}`);
    }
  }
  check('each word that means something in a section is offered there', missing, []);
  const own = words(species('B 0 |'), true).filter((w) => RtmWords.KEYS.SPECIES[w.toLowerCase()] && w !== 'vm');
  check('  a species’ keys spelled as the model spells them', own.filter((w) => !RtmModel.SPECIES_KEYS.includes(w)), []);
  // Every word of the examples that the page can know, begun by one letter and by two.
  const missed = [];
  let tried = 0;
  for (const [id, { text }] of Object.entries(RTM_EXAMPLES)) {
    if (text.split('\n').length > 400) continue;
    const { species: s, parameters, tables } = RtmModel.namesOf(text);
    let from = 0;
    for (const l of RtmModel.textLines(text)) {
      const start = from;
      from += l.raw.length + 1;
      if (l.header || !l.section || l.section === 'TABLE') continue;
      for (const m of l.code.matchAll(/[A-Za-z][A-Za-z0-9_()+-]*/g)) {
        const [word] = m;
        const low = word.toLowerCase();
        const known = s.has(word) || parameters.has(word) || tables.has(word) || (RtmWords.KEYS[l.section] || {})[low] || (RtmWords.WORDS[l.section] || {})[low] || (l.section === 'SETTINGS' && RtmWords.SETTINGS[word.toUpperCase()]);
        const first = !l.code.slice(0, m.index).trim();
        if (!known || (first && ['SPECIES', 'PARAMETERS', 'PHASES'].includes(l.section))) continue;
        for (const k of [1, 2]) {
          if (word.length <= k) continue;
          tried += 1;
          const p = start + m.index + k;
          const o = RtmOffer.offers(text.slice(0, p) + text.slice(start + m.index + word.length), p);
          const it = o && o.items.find((x) => x.word.toLowerCase() === low);
          if (!it || o.from !== p - k) missed.push(`${id}, line ${l.line}: ${word.slice(0, k)} for ${word}`);
        }
      }
    }
  }
  check('each word of the examples that the page can know is offered by its first letter, and by its first two', [missed.slice(0, 8), tried > 3000], [[], true]);
}

console.log(failures.length ? `\n${failures.length} of ${checks} checks FAILED\n  ${failures.join('\n  ')}` : `\n${checks} of ${checks} checks passed`);
process.exitCode = failures.length ? 1 : 0;

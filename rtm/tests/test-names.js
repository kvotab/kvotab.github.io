#!/usr/bin/env node
/* What a file that is saved is called, and how the columns in it are headed (rtm/js/rtm-names.js): one manner of writing,
   whatever the model, the species and the tab are called, and never a name that a computer refuses.

       node rtm/tests/test-names.js [-v]
*/
'use strict';

const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const { MOST, part, stem, file, withUnit, bare, head, corner } = require(path.join(ROOT, 'rtm/js/rtm-names.js'));
const RtmModel = require(path.join(ROOT, 'rtm/js/rtm-model.js'));
const { RTM_EXAMPLES } = require(path.join(ROOT, 'rtm/js/rtm-examples.js'));

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}

/** Whether a name is one that Windows, macOS and Linux all take, as it is and with an ending. Written from their own rules, not from the page's. */
function taken(name) {
  // eslint-disable-next-line no-control-regex
  return name.length > 0 && !/[\\/:*?"<>|\u0000-\u001f]/.test(name) && !/[. ]$/.test(name) && !/^\./.test(name) && !/^-/.test(name)
    && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) && new TextEncoder().encode(`${name}.xlsx`).length <= 255;
}
const long = (name) => Array.from(name).length;

console.log('\n--- what a file is of ---');
check('the file that was opened, without the folders it is in and what it ends in', ['acidcolumn.rtm', 'My water.rtm', 'C:\\models\\Zinc at pH 7.txt', '/home/a/b/salt.PQI'].map((f) => stem(f, 'Another title')),
  ['acidcolumn', 'my_water', 'zinc_at_ph_7', 'salt']);
check('a full stop in its name is not where it ends', ['model v1.2.rtm', 'run 3. with calcite', 'a.b'].map((f) => stem(f)), ['model_v1.2', 'run_3._with_calcite', 'a']);
check('with none, the title, its first words and never half a word', [stem('', 'Calcite dissolving in acid'), stem(null, 'Water radiolysis and uranium dissolution at a spent-fuel surface')],
  ['calcite_dissolving_in_acid', 'water_radiolysis_and_uranium_dissolution']);
check('with neither, the page', [stem('', ''), stem(null, null), stem('   .rtm', ' ?? '), stem()], ['rtm', 'rtm', 'rtm', 'rtm']);
check('letters of any language stay, and an accent typed as a mark of its own is the letter', [stem('Bränsle och vatten.rtm'), stem('Bra\u0308nsle.rtm'), stem('水の化学.rtm')], ['bränsle_och_vatten', 'bränsle', '水の化学']);
check('nor does one begin with what a command line takes for an option', [stem('--help.rtm'), stem('-1 to 5.rtm')], ['help', '1_to_5']);

console.log('\n--- the whole of a name ---');
check('what it is of, the tab, what is drawn there', [file('acidcolumn', ['time', 'cell0']), file('mywater', ['map', 'pH'])], ['acidcolumn_time_cell0', 'mywater_map_pH']);
check('a species keeps its letters, since Co is not CO; its sign stays', [file('a', ['distance', 'Co+2']), file('a', ['distance', 'CO']), file('a', ['distance', 'CO3-2'])], ['a_distance_Co+2', 'a_distance_CO', 'a_distance_CO3-2']);
check('brackets, blanks and signs are one _', [file('x', ['distance', 'SI(UO2:2H2O(am))']), file('x', ['time', 'the left-hand end']), file('x', ['a  *  b', '<c>'])],
  ['x_distance_SI_UO2_2H2O_am', 'x_time_the_left-hand_end', 'x_a_b_c']);
check('what is empty leaves nothing behind it', [file('ab', ['time', '', '']), file('ab', []), file('ab', [null, undefined, 'map'])], ['ab_time', 'ab', 'ab_map']);
check('the last word stands last', [file('acidcolumn', ['time', 'cell0'], 'part'), file('acidcolumn', [], 'part')], ['acidcolumn_time_cell0_part', 'acidcolumn_part']);
check('never one of the names by which Windows calls its devices', [file('con'), file('NUL'), file('com1'), file('aux.old'), file('con', ['time']), file('console')],
  ['rtm_con', 'rtm_NUL', 'rtm_com1', 'rtm_aux.old', 'con_time', 'console']);
{
  const words = 'the uptake of zinc by a hydrous ferric oxide in a column of sand with a layer of clay under it and an outlet';
  const of = stem(`${words}.rtm`);
  const got = [file(of, ['time', 'cell0'], 'part'), file(of, [words, words], 'part'), file('a', [words, words]), file(of), file('å'.repeat(120), ['ä'.repeat(120)], 'part')];
  check(`none is longer than ${MOST} characters`, got.map((n) => long(n) <= MOST), got.map(() => true));
  check('and what is cut first is what it is of, then what is drawn, never the last word', [got[0].endsWith('_time_cell0_part'), got[0].startsWith('the_uptake_of_zinc'), got[1].endsWith('_part'), got[4].endsWith('_part')],
    [true, true, true, true]);
  check('between two words where there are any', [got[0], got[3]].map((n) => n.replace(/_time_cell0_part$/, '').split('_').every((w) => words.split(' ').includes(w))), [true, true]);
}

console.log('\n--- every name there may be is one that a computer takes ---');
{
  // Made at random of what texts have in them, by a generator of its own, so that a failure comes again.
  let seed = 12345;
  const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const signs = ['a', 'B', 'å', '水', '1', '.', ' ', '-', '+', '/', '\\', ':', '*', '?', '"', '<', '>', '|', '\u0000', '\n', '\u202e', '😀', 'e\u0301', '_', '(', ')', 'con', 'nul', '..', '.rtm', 'NaCl'];
  const word = () => Array.from({ length: random(14) }, () => signs[random(signs.length)]).join('');
  const bad = [];
  for (let k = 0; k < 20000; k += 1) {
    const [name, title, one, two] = [word(), word(), word(), word()];
    const made = file(stem(name, title), ['time', one, two], random(2) ? 'part' : '');
    if (!taken(made) || long(made) > MOST || /__/.test(made)) bad.push([name, title, one, two, made]);
  }
  check('of 20,000 names made at random', bad.slice(0, 3), []);
}
{
  // Of every example, every species and quantity on the map: a name of its own each, but for a pair that is told apart by signs alone.
  const off = [];
  for (const e of RTM_EXAMPLES) {
    const m = RtmModel.compile(e.text);
    const keys = [...new Set([...m.speciesNames, ...(m.quantities || []).map((q) => q.key)])];
    const names = keys.map((k) => file(stem(`${e.id}.rtm`), ['map', k]));
    if (!names.every(taken) || !names.every((n) => long(n) <= MOST)) off.push([e.id, 'refused']);
    const species = m.speciesNames.map((k) => file(e.id, ['map', k]));
    if (new Set(species).size !== new Set(m.speciesNames).size) off.push([e.id, species.filter((n, i) => species.indexOf(n) !== i)]);
  }
  check(`of every species and quantity of the ${RTM_EXAMPLES.length} examples; and no two species of one share a name`, off, []);
}

console.log('\n--- how a column is headed ---');
check('the thing, its unit, where and when, in that order', [head('Ca+2', 'mol/kgw', 'cell 0 (0.0025 m)'), head('H+', 'mol/kgw', '', '8.02 h'), head('SI(Calcite)', '', 'cell 0 (0.0025 m)', '8.02 h'), head('pH')],
  ['Ca+2 (mol/kgw) at cell 0 (0.0025 m)', 'H+ (mol/kgw) at 8.02 h', 'SI(Calcite) at cell 0 (0.0025 m), 8.02 h', 'pH']);
check('  and left out where the numbers have it', [bare('Eh (V)', 'V'), bare('Ca, dissolved', 'mg/kgw'), bare('A', ''), bare('share (kg/m3)', 'g/m3')], ['Eh', 'Ca, dissolved', 'A', 'share (kg/m3)']);
check('a unit is said once', [withUnit('Eh (V)', 'V'), withUnit('time (h)', 'h'), withUnit('A', ''), withUnit('Ca, dissolved', 'mg/kgw')], ['Eh (V)', 'time (h)', 'A', 'Ca, dissolved (mg/kgw)']);
check('and what a number is times stands without brackets', head('A', '× 10³', 'cell 2'), 'A × 10³ at cell 2');
check('a table over two things says which is which', corner('pH', 'distance (m)', 'time (h)'), 'pH: distance (m) down, time (h) across');

check('a part of a name alone', ['Ca+2', ' a  b ', '(aq)', '...', 'x/y'].map(part), ['Ca+2', 'a_b', 'aq', '', 'x_y']);

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) { console.log(`FAILED: ${failures.join('; ')}`); process.exitCode = 1; }

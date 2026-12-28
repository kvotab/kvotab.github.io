#!/usr/bin/env node
/* The waters of a table, by name and in order (rtm/js/rtm-pqwaters.js): which column says what each water is called, how a
   name is said, and a list put in order by a value of each. The first table is the Help's own, twelve made-up wells, read
   out of rtm.html.

       node rtm/tests/test-pqwaters.js [-v]
*/
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const { nameColumn, candidates, columnOf, nameOf, inOrder, NONE } = require(path.join(root, 'rtm/js/rtm-pqwaters.js'));

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}
/** A table out of lines of text, its cells apart by commas. */
const table = (text) => {
  const [columns, ...rows] = text.trim().split('\n').map((l) => l.split(',').map((x) => x.trim()));
  return { columns, rows };
};
/** The heading of the column a table's waters are named by, null where there is none. */
const by = (text) => { const { columns, rows } = table(text); const k = nameColumn(columns, rows); return k < 0 ? null : columns[k]; };

console.log('--- which column has the names ---');
{
  const page = fs.readFileSync(path.join(root, 'rtm.html'), 'utf8');
  const wells = /<pre data-table="wells">([\s\S]*?)<\/pre>/.exec(page)[1];
  const t = table(wells);
  check('the Help\'s twelve wells are named by their first column', [t.rows.length, by(wells), candidates(t.columns, t.rows)], [12, 'name', [0]]);
}
check('numbers alone: none', by('pH,Na,Cl\n7,1,1\n8,2,2\n7.5,3,3'), null);
check('  nor a table without rows, nor one without columns', [nameColumn(['name', 'pH'], []), nameColumn([], [])], [-1, -1]);
check('called a name, whatever its case, where it stands and what is in it', [
  by('pH,Na,WELL\n7,1,a\n8,2,a\n7,3,b'), by('pH,Sample ID,Na\n7,1041,1\n8,1042,2'), by('pH,Borehole,Na\n7,KFM01A,1\n8,KFM01A,2'),
  by('Provnummer,pH\n12,7\n14,8'), by('pH,Borrhål\n7,B1\n8,B2'), by('pH,Prov nr\n7,31\n8,32'), by('IDCODE,SECUP\nKFM01A,110\nKFM01A,176')],
['WELL', 'Sample ID', 'Borehole', 'Provnummer', 'Borrhål', 'Prov nr', 'IDCODE']);
check('  of several such, the one that tells most rows apart: the sample, not the borehole it is from', [
  by('Borehole,Sample no,pH\nA,101,7\nA,102,7\nB,103,8'), by('Site,Well,pH\nNorth,n1,7\nNorth,n2,7\nSouth,s1,8'), by('Well,Sample,pH\na,b,7\nc,d,8')],
['Sample no', 'Well', 'Well']);
check('  but not one that counts the rows over again, nor one of measured numbers, nor "No" alone', [
  by('id,pH\n1,7\n2,8\n3,9'), by('water,pH\n0.35,7\n0.41,8'), by('No,pH\n12,7\n15,8'), by('point,pH\n1.5,7\n2.5,8')], [null, null, null, null]);
check('else the first of words, nearly all of them different', [
  by('pH,Which,Remark\n7,Upper spring,clear\n8,Lower spring,clear\n7,Old mine,red'), by('Type,Where,pH\nNaCl,east,7\nNaCl,west,7\nCaCl,south,8')],
['Which', 'Where']);
check('  kinds of water are no names, but can be chosen', (() => {
  const { columns, rows } = table('Type,pH\nNa-Cl,7\nNa-Cl,7\nCa-HCO3,8\nNa-Cl,8');
  return [nameColumn(columns, rows), candidates(columns, rows)];
})(), [-1, [0]]);
check('what stands for nothing measured, what lies under what can be measured, and a date, are no words', [
  by('F,pH\n<0.1,7\n< 0.2,8\n0.4,7'), by('F,pH\nn.d.,7\n-,8\nb.d.l.,7'), by('Taken,pH\n2024-05-01,7\n2024-05-02 10:30,8\n2024-06-01T08:00:00,9'),
  by('F,pH\n"0,1",7\n1 200,8'), by('F,pH\n<DL,7\n<DL,8')], [null, null, null, null, null]);
check('  and an empty cell or two does not hide a column of names', by('Which,pH\nUpper,7\n,7\nLower,8\nMine,8\nPond,9'), 'Which');

console.log('--- the one to go by ---');
{
  const { columns, rows } = table('Well,Type,pH\nn1,Na-Cl,7\nn2,Ca-HCO3,8');
  check('as chosen; the row\'s number alone; as can be told where nothing is chosen, or another table\'s column was',
    [columnOf(columns, rows, 'Type'), columnOf(columns, rows, 'pH'), columnOf(columns, rows, NONE), columnOf(columns, rows, ''), columnOf(columns, rows, undefined), columnOf(columns, rows, 'Depth')],
    [1, 2, -1, 0, 0, 0]);
}

console.log('--- a name as it is said ---');
{
  const columns = ['Sample', 'pH'];
  check('a text as it is; a number with its heading; nothing where there is none', [
    nameOf(columns, 0, ['Hill 2', '7']), nameOf(columns, 0, ['1041', '7']), nameOf(columns, 0, [1041, 7]), nameOf(columns, 0, ['', '7']), nameOf(columns, 0, ['n.d.', '7']),
    nameOf(columns, -1, ['Hill 2', '7']), nameOf(columns, 0, undefined)], ['Hill 2', 'Sample 1041', 'Sample 1041', '', '', '', '']);
  check('  on one line, and no longer than is read at a glance', [nameOf(columns, 0, ['  Upper\n  spring ']), nameOf(columns, 0, ['a long name '.repeat(9)]).length <= 60,
    nameOf(columns, 0, ['a long name '.repeat(9)]).endsWith('…')], ['Upper spring', true, true]);
}

console.log('--- a list in order ---');
{
  const list = [{ n: 'a', x: 3 }, { n: 'b', x: null }, { n: 'c', x: -1 }, { n: 'd', x: 3 }, { n: 'e', x: NaN }, { n: 'f', x: 0 }];
  const names = (l) => l.map((o) => o.n).join('');
  check('the least first, and the greatest: what has no number last both ways, the same ones as they stood',
    [names(inOrder(list, (o) => o.x)), names(inOrder(list, (o) => o.x, true)), names(list)], ['cfadbe', 'adfcbe', 'abcdef']);
  check('  names as a reader counts them, "Hill 2" before "Hill 10"', inOrder(['Hill 10', 'hill 2', '', 'Hill 1'], (x) => x), ['Hill 1', 'hill 2', 'Hill 10', '']);
  const many = Array.from({ length: 200000 }, (_, i) => (i * 7919) % 200003);
  const done = inOrder(many, (x) => x);
  check('  and two hundred thousand of them', done.every((x, i) => i === 0 || done[i - 1] <= x) && done.length === many.length);
}

console.log(failures.length ? `\n${failures.length} of ${checks} checks FAILED` : `\nall ${checks} checks passed`);
// Not process.exit(): output still on its way to a pipe would be cut.
process.exitCode = failures.length ? 1 : 0;

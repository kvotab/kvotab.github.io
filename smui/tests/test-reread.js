#!/usr/bin/env node
/* A table's file read again (SM.Table's mergeOf and takeFrom in
   smui/js/smui-table.js, behind Read the File Again…, smui-import.js),
   outside the browser: smui-util.js, smui-table.js, smui-readtext.js,
   smui-io.js and smui-formula.js run in a node vm context, as the page
   loads them.

   Checked: the cells become the new reading's and the columns stay the same
   columns; what was set on a column since the first reading (its name, data
   type, modeling type, format, value order, labels, missing value codes,
   limits, role, notes) stays where the column is read as it was, and goes
   where it is read as something else; formulas are computed from the new
   cells, and go with a column they use; row states and columns filled by
   hand stay when the rows that were there are the same, and go when they are
   not; the order of the columns; names that meet; notes that were changed;
   Undo; and what is said to be the table's own.

       node smui/tests/test-reread.js

   Exit status 0 when every check passes. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JS = path.join(__dirname, '..', 'js');
const sandbox = { console, TextDecoder };
sandbox.self = sandbox;
vm.createContext(sandbox);
for (const f of ['smui-util.js', 'smui-table.js', 'smui-readtext.js', 'smui-io.js', 'smui-formula.js']) {
  vm.runInContext(fs.readFileSync(path.join(JS, f), 'utf8'), sandbox, { filename: f });
}
const SM = sandbox.SM;

let n = 0;
const failed = [];
function check(label, got, want = true) {
  n++;
  const a = JSON.stringify(got), b = JSON.stringify(want);
  const ok = a === b;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${a} (expected ${b})`}`);
  if (!ok) failed.push(label);
}

const read = (text, opts = {}) => SM.io.tableFromText(text, 'log', opts);
const cols = (t) => Object.fromEntries(t.columns.map((c) => [c.name, [...c.values]]));
const ids = (t) => t.columns.map((c) => c.id);
const LOG = 'time,level,site\n1,4.5,north\n2,4.7,south\n3,4.4,north\n';
const MORE = `${LOG}4,5.1,west\n5,5.0,north\n`;

/* ---- times of day: the format that they are read with ------------------------------- */
{
  const t = read('t,x\n08:30,1\n09:00,2\n'), u = read('t,x\n08:30,1\n09:00,2\n');
  u.col('t').format = { kind: 'time', digits: 1 };
  const next = 't,x\n08:30,1\n09:00:15,2\n';
  t.takeFrom(read(next));
  u.takeFrom(read(next));
  check('times that have seconds now show them, unless another format was set', [cols(t).t, t.col('t').format, u.col('t').format], [[30600, 32415], { kind: 'time', digits: 0 }, { kind: 'time', digits: 1 }]);
}

/* ---- the cells, and the columns they stand in ------------------------------------ */
{
  const t = read(LOG), was = ids(t);
  const m = t.takeFrom(read(MORE));
  check('the cells are the new reading\'s', cols(t), { time: [1, 2, 3, 4, 5], level: [4.5, 4.7, 4.4, 5.1, 5], site: ['north', 'south', 'north', 'west', 'north'] });
  check('the columns are the columns they were', ids(t), was);
  check('five rows, whose states are none', [t.nrows, t.state.length, t.color.length, [...t.state]], [5, 5, 5, [0, 0, 0, 0, 0]]);
  check('nothing of the table\'s own is in it', [m.own, m.gone, m.grown], [false, [], true]);
  t.takeFrom(read('time,level\n7,1\n'));
  check('fewer columns and rows: site goes', cols(t), { time: [7], level: [1] });
}

/* ---- what was set on a column ------------------------------------------------------ */
{
  const t = read(LOG);
  t.renameColumn('level', 'Water level');
  const c = t.col('Water level');
  c.format = { kind: 'fixed', digits: 1 };
  c.specLimits = { lsl: 4, target: null, usl: 5 };
  c.notes = 'above the weir';
  t.setType('time', { modelingType: 'ordinal' });
  t.setValueLabels('site', { north: 'Norr', south: 'Söder' });
  t.col('site').valueOrder = ['south', 'north'];
  t.col('site').role = 'label';
  t.setMissingCodes('time', [4]);
  const id = c.id;
  const m = t.takeFrom(read(MORE));
  const w = t.col('Water level');
  check('a renamed column keeps its name, and is the same column', [t.columns.map((x) => x.name), w.id === id], [['time', 'Water level', 'site'], true]);
  check('... its format, limits and notes', [w.format, w.specLimits, w.notes], [{ kind: 'fixed', digits: 1 }, { lsl: 4, target: null, usl: 5 }, 'above the weir']);
  check('... and the new cells', [...w.values], [4.5, 4.7, 4.4, 5.1, 5]);
  check('modeling type, labels, value order and role stay', [t.col('time').modelingType, { ...t.col('site').valueLabels }, t.levels('site'), t.col('site').role], ['ordinal', { north: 'Norr', south: 'Söder' }, ['south', 'north', 'west'], 'label']);
  check('a missing value code is one in the new cells too', [[...t.col('time').values], t.stored(3, 'time')], [[1, 2, 3, null, 5], 4]);
  check('that is the table\'s own work', m.own, true);
  // and once more: the names it was read under are still known
  t.takeFrom(read(LOG));
  check('read a third time, the renamed column is found again', [t.columns.map((x) => x.name), t.col('Water level').id === id, t.nrows], [['time', 'Water level', 'site'], true, 3]);
}
{
  const t = read('id,x\n101,1\n102,2\n');
  t.setType('id', { dataType: 'character' });
  t.takeFrom(read('id,x\n101,1\n102,2\n103,3\n'));
  check('a data type that was changed is changed in the new cells', [t.col('id').dataType, t.col('id').modelingType, t.col('id').values], ['character', 'nominal', ['101', '102', '103']]);
}
{
  // the first reading left the dates text; the second reads them
  const text = 'when,x\n01/02/2025,1\n03/04/2025,2\n';
  const t = read(text);
  t.setValueLabels('when', { '01/02/2025': 'start' });
  t.setType('x', { modelingType: 'nominal' });
  const was = ids(t), m0 = t.mergeOf(read(text, { dates: 'dmy' }));
  check('mergeOf changes nothing', [t.col('when').dataType, t.col('when').values, m0.columns.map((c) => c.dataType)], ['character', ['01/02/2025', '03/04/2025'], ['numeric', 'numeric']]);
  t.takeFrom(read(text, { dates: 'dmy' }));
  check('read as something else, a column is what the new reading makes of it', [t.col('when').format, t.col('when').modelingType, t.col('when').valueLabels, t.col('when').values[0]], [{ kind: 'date' }, 'continuous', null, Date.UTC(2025, 1, 1)]);
  check('... the others keep what was set on them, and all are the same columns', [t.col('x').modelingType, ids(t)], ['nominal', was]);
}

/* ---- formulas ------------------------------------------------------------------------- */
{
  const t = read(LOG);
  const f = t.addColumn({ name: 'cm', dataType: 'numeric', values: [] }), g = t.addColumn({ name: 'more', dataType: 'numeric', values: [] }), k = t.addColumn({ name: 'north', dataType: 'numeric', values: [] });
  SM.formula.apply(t, f, ':level * 100');
  SM.formula.apply(t, g, ':cm + :time');
  SM.formula.apply(t, k, 'If(:site == "north", 1, 0)');
  t.moveColumns(['cm'], t.columns[1]);
  t.renameColumn('level', 'h');
  const m = t.takeFrom(read(MORE));
  const r = SM.formula.recalc(t);
  check('columns with a formula are computed from the new cells', [t.col('cm').values.map(Math.round), t.col('more').values.map(Math.round), t.col('north').values, r.errors.length], [[450, 470, 440, 510, 500], [451, 472, 443, 514, 505], [1, 0, 1, 0, 1], 0]);
  check('... and stand where they stood', t.columns.map((c) => c.name), ['time', 'cm', 'h', 'site', 'more', 'north']);
  check('... with the name the column has now', t.col('cm').formula.expr, ':h * 100');
  check('they are the table\'s own', [m.own, m.gone], [true, []]);
  const m2 = t.mergeOf(read('time,site\n1,north\n'));
  check('a formula goes with the column it uses, and so does one that uses that one', [m2.gone, m2.columns.map((c) => c.name)], [['cm', 'h', 'more'], ['time', 'site', 'north']]);
}
{
  const t = read(LOG);
  SM.formula.apply(t, t.col('level'), ':time * 2');
  t.takeFrom(read(MORE));
  SM.formula.recalc(t);
  check('a formula written into a column of the file stands', [t.columns.map((c) => c.name), t.col('level').values, !!t.col('level').formula], [['time', 'level', 'site'], [2, 4, 6, 8, 10], true]);
  t.takeFrom(read(MORE));
  check('... the next time too, and the column does not come twice', t.columns.map((c) => c.name), ['time', 'level', 'site']);
}

/* ---- rows ------------------------------------------------------------------------------- */
{
  const mark = (t) => { t.setState([1], 'excluded', true); t.setColor([0, 2], 3); t.setMarker([2], 1); t.addColumn({ name: 'mine', dataType: 'character', values: ['a', 'b', 'c'] }); return t; };
  const t = mark(read(LOG));
  const m = t.takeFrom(read(MORE));
  check('the rows that were there are the same: their states stay', [[...t.state], [...t.color], [...t.marker], m.grown], [[0, 2, 0, 0, 0], [3, -1, 3, -1, -1], [-1, -1, 1, -1, -1], true]);
  check('... and so does a column filled by hand, empty in the new rows', t.col('mine').values, ['a', 'b', 'c', null, null]);
  const u = mark(read(LOG));
  const mu = u.takeFrom(read(MORE.replace('2,4.7', '2,4.8')));
  check('a cell has changed: states and hand-made columns go, and that is said', [[...u.state], [...u.color], u.columns.map((c) => c.name), mu.gone, mu.grown], [[0, 0, 0, 0, 0], [-1, -1, -1, -1, -1], ['time', 'level', 'site'], ['mine'], false]);
  const v = mark(read(LOG));
  check('fewer rows than there were are not the same', v.mergeOf(read('time,level,site\n1,4.5,north\n')).grown, false);
  const s = mark(read(LOG));
  s.sortBy([{ col: 'level' }]);
  check('nor are rows that were sorted', s.mergeOf(read(MORE)).grown, false);
  const e = mark(read(LOG));
  e.setCell(0, 'level', 9);
  check('nor when a cell was typed over: it is the file\'s again', (() => { const x = e.takeFrom(read(MORE)); return [x.grown, e.col('level').values[0]]; })(), [false, 4.5]);
  const miss = read('a,b\n1,\n2,x\n,y\n');
  miss.setState([0], 'labeled', true);
  check('missing cells are alike', miss.mergeOf(read('a,b\n1,\n2,x\n,y\n4,z\n')).grown, true);
}

/* ---- the order of the columns, and names that meet ------------------------------------------- */
{
  const t = read(LOG);
  t.moveColumns(['site'], t.columns[0]);
  const m = t.takeFrom(read('time,depth,level,site,remark\n1,9,4.5,north,\n2,9,4.7,south,ice\n3,9,4.4,north,\n'));
  check('columns that were moved stay where they are; a new one comes after the one it follows in the file', t.columns.map((c) => c.name), ['site', 'remark', 'time', 'depth', 'level']);
  check('the order is the table\'s own', m.own, true);
  const u = read(LOG);
  u.renameColumn('level', 'depth');
  u.takeFrom(read('time,depth,level,site\n1,9,4.5,north\n'));
  check('a new column whose name has been given to another gets a number', cols(u), { time: [1], 'depth 2': [9], depth: [4.5], site: ['north'] });
  const w = read('a,b\n1,2\n');
  w.renameColumn('a', 'x'); w.renameColumn('b', 'a'); w.renameColumn('x', 'b');
  w.takeFrom(read('a,b\n1,2\n3,4\n'));
  check('two names that changed places', cols(w), { b: [1, 3], a: [2, 4] });
  const d = read(LOG);
  d.removeColumn('level');
  d.takeFrom(read(MORE));
  check('a column deleted since comes back, in its place', d.columns.map((c) => c.name), ['time', 'level', 'site']);
}

/* ---- notes, source, scripts, Undo --------------------------------------------------------------- */
{
  const TITLED = 'Station 4\n\n';
  const t = read(TITLED + LOG);
  t.name = 'Weir'; t.scripts = [{ name: 's', kind: 'jsl', jsl: 'x' }];
  const snap = t.snapshot(), first = t.origin;
  check('the lines above are the notes', t.notes, 'Station 4');
  const m = t.takeFrom(read(`Station 5\n\n${MORE}`));
  check('notes nobody changed are the new file\'s; name and scripts stay', [t.notes, t.name, t.scripts.length, m.own], ['Station 5', 'Weir', 1, false]);
  t.notes = 'mine';
  t.takeFrom(read(`Station 6\n\n${MORE}`));
  check('notes that were changed stay', t.notes, 'mine');
  t.takeFrom(read(`Station 7\n\n${MORE}`));
  check('... the next time too', t.notes, 'mine');
  t.restore(snap);
  check('Undo takes back the cells, the notes and how the table was read', [t.nrows, t.notes, t.origin === first], [3, 'Station 4', true]);
  check('nothing of how it was read is saved with the table', Object.keys(t.toJSON()).includes('origin'), false);
}

console.log(`\n${n - failed.length} of ${n} checks passed`);
if (failed.length) console.log(`failed:\n  ${failed.join('\n  ')}`);
process.exitCode = failed.length ? 1 : 0;

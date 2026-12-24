/*
  What the page makes of the rows it has read, run in Node: the words and the
  numbers (skb_qa_summary/js/skb-qa-base.js), the parameters, the exports
  traced and compared, the checks, the input sets and cases (skb-qa-model.js),
  and what differs between two states of it all (skb-qa-compare.js).

      node skb_qa_summary/tests/test-model.mjs

  The page's scripts share their top-level names, and so they do here: they
  are run as scripts of this process, one after another, and asked for what
  they hold. Each folder is written below as rows and given to QcSheet, as
  both of the page's readers do. Exit status is 0 when every check passes.
*/
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as toml from '../../vendors/js/smol-toml-1.9.0/index.js';
import * as rules from '../js/skb-qa-config.mjs';

for (const name of ['sheet', 'base', 'model', 'compare']) {
  const url = new URL(`../js/skb-qa-${name}.js`, import.meta.url);
  vm.runInThisContext(readFileSync(url, 'utf8'), { filename: url.pathname });
}
const at = (code) => vm.runInThisContext(code);
const names = 'statusLabel likelyStatus isApproved sameValue showValue unitKey sameUnit sameDistribution usedDistText asRow parameterIndex rebuildAll checksOf summaryOf sortValue setMembers caseMembers caseSource casesBySet knownSets'
  + ' exportedValue statusCounts comparePoints differences compareSides factsOf snapshotOf readSnapshot baselineOf changesSince statusMoves CHANGES setSide rawOf compareInputs compareSettings workbookSide CHECKS CHECK_BIT ATTENTION_BITS comparePaths normalize pct';
const P = Object.fromEntries(names.split(' ').map((n) => [n, at(n)]));

let failed = 0;
function check(ok, what, detail) {
  console.log(`${ok ? 'ok   ' : 'FAIL '} ${what}${ok ? '' : `\n      ${JSON.stringify(detail)?.slice(0, 1500)}`}`);
  if (!ok) failed++;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---- A folder, read as the page reads it ------------------------------------------------------- */
/* { path: { sheet: [header, row, …] } } and { path: TOML text } → the page's state, worked out. */
function load(books, texts = {}) {
  const state = { records: [], exports: [], validSheets: [], sheetInfo: new Map(), loadedFiles: [] };
  for (const [path, sheets] of Object.entries(books)) {
    const name = path.split('/').pop(), folder = path.split('/').slice(0, -1).join('/'), found = [];
    state.loadedFiles.push(path);
    for (const [sheet, lines] of Object.entries(sheets)) {
      const took = globalThis.QcSheet.takeSheet({ path, name, folder }, sheet, lines[0], state.records, found);
      if (took.row) lines.slice(1).forEach((cells, k) => took.row(k + 2, cells, () => cells));
      took.done();
      if (took.info.kind === 'qc') { state.validSheets.push(`${path}|||${sheet}`); state.sheetInfo.set(`${path}|||${sheet}`, took.info); }
    }
    for (const e of found) state.exports.push({ ...e, path, folder, name, set: name.replace(/\.[^.]+$/, '') });
  }
  state.loadedFiles.sort(P.comparePaths);
  state.records.sort((a, b) => P.comparePaths(a.path, b.path));
  state.tomls = Object.entries(texts).map(([path, text]) => ({ path, folder: path.split('/').slice(0, -1).join('/'), name: path.split('/').pop(), data: toml.parse(text), error: null }));
  globalThis.given = state;
  globalThis.givenLib = { toml, model: rules };
  at('lib = givenLib; rows = given.records.map(asRow); validSheets = given.validSheets; sheetInfo = given.sheetInfo; loadedFiles = given.loadedFiles; exportFiles = given.exports; tomlFiles = given.tomls; cases = null; snapshot = null; lastReading = null; rebuildAll();');
  return { rows: at('rows'), model: at('model'), exports: at('exportFiles'), cases: at('cases') };
}
const param = (id, path = null) => at('model').params.find((e) => e.id === id && (path === null || e.path === path));

/* ---- Words and numbers ---------------------------------------------------------------------------- */
check(same(['ok-fsar', ' In  Review ', 'OK FSAR', '', null, 'Done'].map(P.statusLabel), ['OK-FSAR', 'In review', 'OK FSAR', '(Blank)', '(Blank)', 'Done']),
  'a status is told whatever its case and spaces; any other word is kept as it is written');
check(same(['OK FSAR', 'okpsar', 'prelim', 'PRELIMINARY.', 'ok', 'Done'].map((s) => P.likelyStatus(s) ?? null), ['OK-FSAR', 'OK-PSAR', 'Preliminary', 'Preliminary', null, null]) && !P.isApproved('OK FSAR') && P.isApproved('ok-upsar'),
  'a word outside the list is matched with the one it was most likely meant as, and is not approved for that');
const pairs = [[0.1 + 0.2, 0.3, true], [1, '1', true], ['1e-3', 0.001, true], [1, 1 + 5e-13, true], [1, 1 + 1e-11, false], [true, 1, true], ['TRUE', '1', true], [false, 0, true], [true, 0, false],
  ["b'DSI'", 'DSI', true], ['a', 'A', false], ['', null, true], [0, '', false], [0, null, false], ['text ', 'text', true], [NaN, 3, false]];
check(pairs.every(([a, b, want]) => P.sameValue(a, b) === want && P.sameValue(b, a) === want), 'two readings of a value are the same to twelve digits; TRUE is 1, and an empty cell is not zero',
  pairs.filter(([a, b, want]) => P.sameValue(a, b) !== want || P.sameValue(b, a) !== want));
check(same([0.1 + 0.2, 2.17846342202765e-5, 1e-4, -3.5e-12, 48000, 0, true, null, ' x '].map(P.showValue), ['0.3', '2.17846342202765e-5', '0.0001', '-3.5e-12', '48000', '0', 'TRUE', '', 'x']),
  'a number is shown in full, a very small one with its power of ten');
const alike = [['m3/kg', 'm^3 kg^-1', 'kg-1 m3', 'm³/kg', 'm3 kg-1', 'm^(3) / kg'], ['m/yr', 'm/a', 'm per year', 'm y^-1', 'm yr−1'], ['', '-', 'unitless', '–'], ['kgC/kgDW', 'kg C kg DW^-1'], ['1/s', 's^-1', 'sec-1']];
check(alike.every((list) => list.every((u) => P.sameUnit(u, list[0]))), 'a unit is one, whatever way it is written', alike.map((l) => l.map(P.unitKey)));
const other = [['m3/kg', 'm2/kg'], ['kg/m3', 'm3/kg'], ['mm', 'm'], ['kgC/kgDW', 'kgDW/kgC'], ['m/s', 'm/yr'], ['Bq', '']];
check(other.every(([a, b]) => !P.sameUnit(a, b)), 'and another is another', other.map((l) => l.map(P.unitKey)));

check(same([[0, 5], [1, 5000], [1, 30], [1, 3], [4999, 5000], [5, 5], [0, 0]].map(([a, b]) => P.pct(a, b)), ['0 %', '< 0.1 %', '3.3 %', '33 %', '> 99.9 %', '100 %', '0 %']),
  'a share is never rounded to nothing, nor to all of it', [[0, 5], [1, 5000], [1, 30], [1, 3], [4999, 5000], [5, 5], [0, 0]].map(([a, b]) => P.pct(a, b)));
{ const sorted = ['b/x10.xlsx', 'b/x9.xlsx', 'a10/x.xlsx', 'a9/x.xlsx', 'b/x9/y.xlsx', 'b c/x.xlsx', 'b/x.xlsx'].sort(P.comparePaths);
  check(same(sorted, ['a9/x.xlsx', 'a10/x.xlsx', 'b/x.xlsx', 'b/x9/y.xlsx', 'b/x9.xlsx', 'b/x10.xlsx', 'b c/x.xlsx']), 'paths are in order folder by folder, and the numbers in them as numbers', sorted); }

/* ---- Parameters -------------------------------------------------------------------------------------- */
const HEAD = ['ID', 'Time', 'Value', 'Unit', 'Type', 'GM', 'GSD', 'Min', 'Max', 'Reference', 'QC reviewer', 'QC comment', 'QC status'];
/* A row: its ID, value, reviewer and status, and what else is said of it. */
const line = (id, value, who, status, { time = null, unit = 'm', type = 'const', gm = null, gsd = null, min = null, max = null, ref = 'Report 1', comment = '' } = {}) => [id, time, value, unit, type, gm, gsd, min, max, ref, who, comment, status];
load({
  'd/excel/a.xlsx': { s: [HEAD, line('one', 1, 'A', 'OK-PSAR'), line('two', 1, 'A', 'OK-PSAR', { time: 0 }), line('two', 2, 'A', 'OK-FSAR', { time: 10 }),
    line('mixed', 1, 'A', 'OK-PSAR', { time: 0 }), line('mixed', 2, 'B', 'In review', { time: 10 }), line('open', 1, '', ''), line('odd', 1, 'A', 'OK PSAR'), line('part', 1, 'A', 'Preliminary', { time: 0 }), line('part', 1, '', 'Preliminary', { time: 1 }),
    line('half', 1, 'A', 'OK-PSAR', { time: 0 }), line('half', 1, 'A', '', { time: 1 }), line('', 1, 'A', 'In review'), line('', null, '', '')] },
  'd/excel/b.xlsx': { s: [HEAD, line('One', 5, 'B', 'Preliminary')] },
});
const said = (id) => { const e = param(id); return [e.status, e.approved, e.why]; };
check(at('model').params.length === 8 && said('one')[1] && param('One').path === 'd/excel/b.xlsx' && at('model').byParamId.get('one').length === 2, 'a parameter is an ID in a workbook, whatever its case');
check(same(said('two'), ['Mixed', true, ['rows disagree on status']]), 'approved in two ways, a parameter is approved, and Mixed', said('two'));
check(same(said('half'), ['Mixed', false, ['rows disagree on status']]), 'with one row that has no status it is not', said('half'));
check(at('rows').length === 13 && at('rows').filter((r) => !r.id).length === 1 && at('rows').every((r, i) => (at('model').paramOf[i] === -1) === !r.id), 'a row with a review and no ID is a data point and no parameter, and one with neither is no row', at('rows').map((r) => r.id));
check(same(said('mixed'), ['Mixed', false, ['rows disagree on status', '2 reviewers']]) && same(said('open'), ['(Blank)', false, ['no status', 'no reviewer']])
  && same(said('odd'), ['OK PSAR', false, ['status “OK PSAR” is not one of the list: OK-PSAR?']]) && same(said('part'), ['Preliminary', false, ['rows without a reviewer']]),
  'what keeps the review of a parameter from being told is said', [said('mixed'), said('open'), said('odd'), said('part')]);
check(same(P.statusCounts(at('model').params), [['OK-PSAR', 1], ['Preliminary', 2], ['OK PSAR', 1], ['Mixed', 3], ['(Blank)', 1]]), 'the statuses are counted from done to not started, then what is not one of them', P.statusCounts(at('model').params));
{ const s = P.summaryOf(param('mixed')); check(s.series && s.n === 2 && s.lo === 1 && s.hi === 2 && s.from === 0 && s.to === 10 && !s.same && P.sortValue(param('mixed')) === 2, 'a time series is summed up by what it runs over', s); }

{
  /* The headings some workbooks have for what others call otherwise; what has no name here keeps its own. */
  const { rows } = load({ 'd/excel/a.xlsx': { s: [['ID', 'Value', 'Units', 'Informaion', 'Ref', 'Comments', 'Checked by', 'QA reviewer', 'QA comment', 'QA status'], ['p', 1, 'm', 'about it', 'Report 1', 'a note', 'X', 'A', 'late', 'ok-psar']] } }), r = rows[0];
  check(same([r.unit, r.information, r.reference, r.note, r.who, r.comment, r.label, r.rest], ['m', 'about it', 'Report 1', 'a note', 'A', 'late', 'OK-PSAR', ['X']]), 'a column is known by any of the headings it is given', r);
}

/* ---- Exports: traced, and compared with what stands there now -------------------------------------------- */
const EXPORT = ['id', 'time', 'value', 'unit', 'type', 'mean', 'std', 'gm', 'gsd', 'min', 'max', 'trmin', 'trmax', 'linked_file', 'file', 'sheet', 'row'];
const out = (id, value, row, { time = null, unit = 'm', type = 'const', gm = null, gsd = null, min = null, max = null, trmin = null, trmax = null, file = '/else/where/excel/a.xlsx', sheet = 's', linked = '../x/a_v1.h5' } = {}) =>
  [id, time, value, unit, type, null, null, gm, gsd, min, max, trmin, trmax, linked, file, sheet, row];
const series = (id, values, who, status) => values.map((v, k) => line(id, v, who, status, { time: 100 * k }));
const moved = (id, values, by, from = 2) => values.map((v, k) => out(`s.${id}`, v + by, from + k, { time: 100 * k }));
{
  const source = { s: [HEAD, line('a..b', 3, 'A', 'OK-PSAR'), ...series('ts', [1, 2, 3, 4], 'A', 'Preliminary'), line('twice', 7, 'A', 'OK-PSAR'), line('twice', 8, 'A', 'OK-PSAR'),
    line('dist', 0.5, 'A', 'OK-PSAR', { type: 'logn', gm: 0.5, gsd: 2.5, min: 0.1, max: 3 }), line('flag', true, 'A', 'OK-PSAR', { unit: '' }), line('m3', 1, 'A', 'OK-PSAR', { unit: 'm3/kg' }),
    line('even', 2, 'A', 'OK-PSAR', { type: 'unif', gm: 1.7, min: 1, max: 3 }), line('named', 2, 'A', 'OK-PSAR', { type: 'triang' })] };
  const good = [out('s.a.b', 3, 2), out('s.ts', 1, 1, { time: 0 }), out('s.ts', 2, 2, { time: 100 }), out('s.ts', 3, 3, { time: 200 }), out('s.ts', 4, 4, { time: 300 }), out('s.twice', 7, 7), out('s.dist', 0.5, 9, { type: 'logn', gm: 0.5, gsd: 2.5, trmin: 0.1, trmax: 3 }),
    out('s.flag', 1, 10, { unit: '' }), out('s.m3', 1, 11, { unit: 'm^3 kg^-1' }), out('s.even', 2, 12, { type: 'unif', min: 1, max: 3 }), out('s.named', 2, 13, { type: 'triang' })];
  const { exports: [e], rows } = load({ 'd/excel/a.xlsx': source, 'd/qc/base.xlsx': { Data: [EXPORT, ...good] } });
  const t = e.trace;
  check(t.traced === 11 && t.changed === 0 && t.units === 0 && t.shifted === 0 && !e.stale && same([...e.rowIdx].map((i) => rows[i].row), [2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13]),
    'an export of the same values agrees: by its ID after the sheet\'s name, along a time series, by the row named, with TRUE as 1, the unit written otherwise, and only the workbook saying what its distribution does not use', [t, [...e.rowIdx].map((i) => rows[i].row)]);

  const now = (change) => load({ 'd/excel/a.xlsx': source, 'd/qc/base.xlsx': { Data: [EXPORT, ...change(good.map((r) => [...r]))] } }).exports[0];
  const says = (x) => x.trace.sources[0].changes.map((c) => [x.idTable[x.trace.sources[0].src.id[c.j]], c.what]);
  let x = now((g) => { g[0][2] = 4; g[3][2] = 30; return g; });
  check(x.stale && x.trace.changed === 2 && same(says(x), [['s.a.b', 'value'], ['s.ts', 'value']]) && x.trace.sources[0].changes[0].from === 4 && x.trace.sources[0].changes[0].to === 3, 'a value that differs from its row, or one time point of a series, makes the export out of date', says(x));
  x = now((g) => { g[6][8] = 3; return g; });
  check(x.stale && same(says(x), [['s.dist', 'distribution']]), 'a distribution that differs does too', says(x));
  x = now((g) => { g[6][12] = null; return g; });
  check(x.stale && same(says(x), [['s.dist', 'distribution']]), 'and so does one that has lost its truncation', says(x));
  x = now((g) => { g[0][4] = 'triang'; g[10][4] = 'const'; return g; });
  check(x.stale && same(says(x), [['s.a.b', 'distribution'], ['s.named', 'distribution']]), 'and one whose type alone is another, whichever of the two names it', says(x));
  x = now((g) => { g[2][1] = 150; return g; });
  check(x.stale && same(says(x), [['s.ts', 'time']]), 'and a time point at another time', says(x));
  x = now((g) => { g[8][3] = 'm2/kg'; return g; });
  check(!x.stale && x.trace.units === 1 && x.trace.changed === 0, 'a unit that is another is counted, and does not make it out of date by itself', x.trace);
  x = now((g) => g.map((r) => (r[1] == null ? r : r.with(1, r[1] + 500))));
  check(!x.stale && x.trace.shifted === 4 && x.trace.changed === 0 && same(x.trace.sources[0].shifts.map((s) => [s.what, s.by, s.n]), [['time', 500, 4]]), 'a whole series moved by one amount is no difference, and is told as moved', x.trace.sources[0].shifts);
  x = now((g) => g.map((r) => (r[1] == null ? r : r.with(2, r[2] + 10))));
  check(!x.stale && x.trace.shifted === 4, 'nor is one whose values are moved by one amount', x.trace);
  x = now((g) => { g[0][2] += 10; g[1][2] += 10; g[5][2] += 9; return g; });
  check(x.stale && x.trace.changed === 3 && x.trace.shifted === 0, 'but three differences of two amounts are three differences', x.trace);
  {
    const long = [1, 2, 3, 4, 5, 6, 7, 8], by = [10, 10, 10, 1, 2, 3, 4, 5];
    const { exports: [m] } = load({ 'd/excel/a.xlsx': { s: [HEAD, ...series('ts', long, 'A', 'Preliminary')] }, 'd/qc/base.xlsx': { Data: [EXPORT, ...long.map((v, k) => out('s.ts', v + by[k], 2 + k, { time: 100 * k }))] } });
    check(m.stale && m.trace.changed === 8 && m.trace.shifted === 0, 'and three alike among eight that differ are chance, not a series moved', m.trace);
  }
  x = now((g) => { g.push(out('s.gone', 1, 50), out('s.x', 1, 2, { sheet: 'other' }), out('s.y', 1, 2, { file: '/else/excel/lost.xlsx' })); return g; });
  check(x.stale && x.trace.notFound === 1 && x.trace.noQc === 1 && x.trace.missing === 1, 'a row no longer there, a sheet without the QC columns and a workbook not read are told apart', x.trace);
}
{
  /* Which of two workbooks of one name a source is: by the path under excel. */
  const one = (who) => ({ s: [HEAD, line('p', 1, who, 'OK-PSAR')] });
  const from = (file) => ({ 'd/qc/base.xlsx': { Data: [EXPORT, out('s.p', 1, 2, { file })] } }), Y = '/Users/me/data/excel/y/a.xlsx';
  const { exports: [e], rows } = load({ 'd/excel/x/a.xlsx': one('X'), 'd/excel/y/a.xlsx': one('Y'), 'd/other/excel/y/a.xlsx': one('Z'), 'q/y/a.xlsx': one('W'), ...from(Y) });
  check(rows[e.rowIdx[0]].who === 'Y', 'a source is the workbook with its path under the folder called excel, the nearest of several', rows[e.rowIdx[0]]?.path);
  const lost = load({ 'd/excel/x/a.xlsx': one('X'), ...from(Y) }).exports[0];
  check(lost.trace.missing === 1 && lost.stale, 'one of the same name in another folder is not it', lost.trace);
  const alone = load(from(Y)).exports[0];
  check(alone.trace.missing === 1 && !alone.stale, 'and where no workbook was read, nothing is told of an export', alone.trace);
}
{
  /* Raw data by delivery: by the file's path, and by raw_path in data.toml where the export names no file. */
  const register = { 'd/excel/reg.xlsx': { register: [HEAD, line('HYDRO.run4', 1, 'A', 'OK-PSAR'), line('WELL.fractions.xlsx', 1, 'B', 'In review')] } };
  const raw = [out('f.q', 1, null, { file: '/Volumes/raw/HYDRO/run4/flow.csv', sheet: '' }), out('f.w', 2, null, { file: '/Volumes/raw/WELL/fractions.xlsx', sheet: 'Sheet1' }), out('f.n', 3, null, { file: '', linked: '../h/run4_v2.h5' }), out('f.n2', 3, null, { file: '', linked: '../h/run4_v2.h5' }),
    out('f.c', 1, null, { file: '/Volumes/raw/HYDRO/run4.csv', sheet: '', linked: '' }), out('f.u', 4, null, { file: '/Volumes/raw/OTHER/x.csv', sheet: '' }), out('f.m', 4, null, { file: '', linked: '../h/run9_v2.h5' })];
  const texts = { 'd/config/link.toml': '[base]\nfiles = ["run4", "run9"]\n', 'd/config/data.toml': '[run4]\npath = "flow"\nraw_path = "HYDRO"\n[run9]\npath = "flow"\nraw_path = "HYDRO"\n' };
  const { exports: [e], rows } = load({ ...register, 'd/qc/base.xlsx': { Data: [EXPORT, ...raw] } }, texts), t = e.trace;
  const found = t.sources.map((s) => [s.file, s.delivered, s.deliveries.map((d) => [d.id, d.at ? rows[d.at[0]].who : null])]);
  check(t.delivered === 5 && t.raw === 1 && t.none === 1 && !e.stale && same(found, [['/Volumes/raw/HYDRO/run4/flow.csv', 1, [['HYDRO.run4', 'A']]], ['/Volumes/raw/WELL/fractions.xlsx', 1, [['WELL.fractions.xlsx', 'B']]],
    ['', 2, [['HYDRO.run4', 'A'], ['HYDRO.run9', null]]], ['/Volumes/raw/HYDRO/run4.csv', 1, [['HYDRO.run4', 'A']]], ['/Volumes/raw/OTHER/x.csv', 0, []]]), 'a value from raw data has the QC row of its delivery, by the file\'s path or by data.toml, and one without says which it looked for', found);
}

/* ---- What deserves a look ---------------------------------------------------------------------------------- */
{
  load({
    'd/excel/a.xlsx': { s: [HEAD, line('noref', 1, 'Anna', 'OK-PSAR', { ref: '' }), line('novalue', null, 'Anna', 'Preliminary'), line('above', 5, 'Anna', 'Preliminary', { type: 'triang', min: 1, max: 4 }), line('minmax', 5, 'Anna', 'Preliminary', { type: 'unif', min: 6, max: 4 }),
      line('gsd', 1, 'Anna', 'Preliminary', { type: 'logn', gm: 1, gsd: 0.5 }), line('double', 1, 'Anna', 'Preliminary'), line('double', 2, 'Anna', 'Preliminary'), line('again', 1, 'Anna', 'Preliminary', { time: 5 }), line('again', 2, 'Anna', 'Preliminary', { time: 5 }),
      line('done', 1, 'Anna', 'Preliminary', { unit: 'm3/kg' }), line('notdone', 1, 'Anna', 'Preliminary'), line('spelled', 1, 'anna', 'Preliminary'), line('fine', 3, 'Anna', 'OK-PSAR', { type: 'triang', min: 3, max: 4 })] },
    'd/excel/b.xlsx': { s: [HEAD, line('done', 1, 'Anna', 'OK-UPSAR', { unit: 'm^3 kg^-1' }), line('notdone', 2, 'Anna', 'OK-UPSAR')] },
    'd/excel/c.xlsx': { s: [['ID', 'QC reviewer', 'QC comment', 'QC status'], ['bare', 'Anna', '', 'OK-PSAR']] },
  });
  const { bits, notes } = P.checksOf(), under = Object.fromEntries(P.CHECKS.map((c) => [c.key, at('model').params.filter((e) => bits[e.p] & P.CHECK_BIT[c.key]).map((e) => `${e.id}${e.file[0]}`)]));
  check(same(under, { disagree: [], nostatus: [], unknown: [], reviewers: [], noreviewer: [], partreviewer: [], noref: ['norefa'], novalue: ['novaluea'], range: ['abovea', 'minmaxa', 'gsda'], twice: ['doublea', 'againa'], elsewhere: ['donea'], spelling: ['spelleda'] }),
    'each check finds what it is about and nothing else: a sheet without a column is not blamed for it', under);
  const says = (id) => notes.get(param(id, 'd/excel/a.xlsx').p);
  check(same([says('above'), says('minmax'), says('gsd'), says('double'), says('again'), says('done'), says('spelled')], [['value 5 is above max 4'], ['min 6 is above max 4'], ['GSD 0.5 of a lognormal distribution is not above 1'],
    ['on 2 rows, without a time to tell them apart'], ['1 time point given again'], ['OK-UPSAR with the same value in b.xlsx'], ['reviewer “anna”, elsewhere “Anna”']]), 'and says what', ['above', 'minmax', 'gsd', 'double', 'again', 'done', 'spelled'].map(says));
  load({ 'd/excel/a.xlsx': { s: [HEAD, line('blank', 1, 'A', ''), line('odd', 1, 'A', 'Done'), line('who', 1, '', 'Preliminary'), line('two', 1, 'A', 'OK-PSAR', { time: 0 }), line('two', 1, 'B', 'Preliminary', { time: 1 }), line('part', 1, 'A', 'OK-PSAR', { time: 0 }), line('part', 1, '', 'OK-PSAR', { time: 1 })] } });
  const b = P.checksOf().bits, of = (id) => P.CHECKS.filter((c) => b[param(id).p] & P.CHECK_BIT[c.key]).map((c) => c.key);
  check(same(['blank', 'odd', 'who', 'two', 'part'].map(of), [['nostatus'], ['unknown'], ['noreviewer'], ['disagree', 'reviewers'], ['partreviewer']]) && at('model').params.every((e) => !!(b[e.p] & P.ATTENTION_BITS) === e.flagged),
    'what needs attention is what the parameter says of itself', ['blank', 'odd', 'who', 'two', 'part'].map(of));
}

/* ---- Input sets and cases ------------------------------------------------------------------------------------- */
const CONFIG = {
  'd/config/link.toml': '[base]\nfiles = ["near", "run4"]\n[dry]\ninit_file = "base"\nadd = ["neardry"]\n',
  'd/config/data.toml': '[near]\npath = "base_case"\n[neardry]\npath = "dry"\n[run4]\npath = "flow"\nraw_path = "HYDRO"\n',
  'd/config/CC1.toml': 'info = "one"\nparameter_files = "base.h5"\nn = 10\n[solver]\ntol = 1e-6\n', 'd/config/CC2.toml': 'info = "two"\nparameter_files = "dry.h5"\nn = 10\n[solver]\ntol = 1e-8\nmore = true\n',
};
const NEAR = { 'd/excel/base_case/near.xlsx': { near: [HEAD, line('x', 1, 'A', 'OK-PSAR'), line('y', 2, 'A', 'Preliminary')] }, 'd/excel/dry/neardry.xlsx': { near: [HEAD, line('y', 3, 'B', 'In review')] }, 'd/excel/reg.xlsx': { register: [HEAD, line('HYDRO.run4', 1, 'C', 'OK-PSAR')] } };
const nearFile = (path) => ({ file: `/z/excel/${path}`, sheet: 'near', linked: '../n/near_v1.h5' });
const EXPORTS = {
  'd/qc/base.xlsx': { Data: [EXPORT, out('near.x', 1, 2, nearFile('base_case/near.xlsx')), out('near.y', 2, 3, nearFile('base_case/near.xlsx')), out('run4.q', 1, null, { file: '/raw/HYDRO/run4.csv', sheet: '', linked: '../f/run4_v1.h5' })] },
  'd/qc/dry.xlsx': { Data: [EXPORT, out('near.x', 1, 2, nearFile('base_case/near.xlsx')), out('near.y', 3, 2, nearFile('dry/neardry.xlsx')), out('run4.q', 1, null, { file: '/raw/HYDRO/run4.csv', sheet: '', linked: '../f/run4_v1.h5' }), out('run4.r', 1, null, { file: '/raw/HYDRO/run4.csv', sheet: '', linked: '../f/run4_v1.h5' })] },
};
{
  const { rows, cases } = load(NEAR, CONFIG), of = (set) => [...set].map((i) => `${rows[i].file}:${rows[i].id}`).sort();
  check(same(of(P.setMembers('base')), ['near.xlsx:x', 'near.xlsx:y', 'reg.xlsx:HYDRO.run4']) && same(of(P.setMembers('dry')), ['near.xlsx:x', 'near.xlsx:y', 'neardry.xlsx:y', 'reg.xlsx:HYDRO.run4']),
    'without an export an input set has the sheets of its data files, and the register\'s rows of its raw data', [of(P.setMembers('base')), of(P.setMembers('dry'))]);
  check(cases.list.length === 2 && same(cases.list.map(P.caseSource), ['toml', 'toml']) && same([...P.casesBySet()], [['base', ['CC1']], ['dry', ['CC2']]]), 'a case has those of the sets it reads');
}
{
  const { rows, cases } = load({ ...NEAR, ...EXPORTS }, CONFIG), of = (set) => [...set].map((i) => `${rows[i].file}:${rows[i].id}`).sort();
  check(same(of(P.setMembers('dry')), ['near.xlsx:x', 'neardry.xlsx:y', 'reg.xlsx:HYDRO.run4']) && same(of(P.caseMembers(cases.list[1])), of(P.setMembers('dry'))) && same(cases.list.map(P.caseSource), ['export', 'export']),
    'with its export, exactly the rows that is traced to: what the set overrides is not among them', of(P.setMembers('dry')));
  check(same(P.knownSets().map((s) => [s.name, s.exports.length, s.link]), [['base', 1, true], ['dry', 1, true]]), 'a set is known once, by its export and by link.toml');

  /* ---- Two sets, two cases, two workbooks ---- */
  const r = P.compareInputs(['base'], ['dry']);
  check(r.same.length === 1 && r.lines.length === 1 && r.lines[0].id === 'near.y' && same(r.lines[0].diffs.map((d) => [d.what, d.from, d.to]), [['value', '2', '3'], ['source', 'd/excel/base_case/near.xlsx', 'd/excel/dry/neardry.xlsx'], ['status', 'Preliminary', 'In review'], ['reviewer', 'A', 'B']]),
    'two input sets differ where one takes another workbook\'s value, and it is said which', r.lines.map((x) => [x.id, x.diffs]));
  check(same(r.raw, [{ name: 'HYDRO.run4', a: 1, b: 2 }]) && same(r.files, { a: [], b: ['neardry'] }), 'with the raw data and the data files that one has and the other has not', [r.raw, r.files]);
  check(same(P.compareSettings(cases.list[0], cases.list[1]), [{ key: 'parameter_files', a: 'base.h5', b: 'dry.h5' }, { key: 'solver.tol', a: '0.000001', b: '1e-8' }, { key: 'solver.more', a: null, b: 'true' }]), 'two cases by their settings too', P.compareSettings(cases.list[0], cases.list[1]));
  const w = P.compareSides(P.workbookSide('d/excel/base_case/near.xlsx'), P.workbookSide('d/excel/dry/neardry.xlsx'));
  check(same(w.lines.map((x) => [x.id, x.only, x.diffs.map((d) => d.what)]), [['x', 'a', []], ['y', '', ['value', 'status', 'reviewer']]]), 'two workbooks ID by ID', w.lines);
}

{
  /* Cases of more than one parameter file: one set of two has an export, and one file is read for two domains. */
  const more = { ...CONFIG, 'd/config/link.toml': `${CONFIG['d/config/link.toml']}[wet]\nfiles = ["near"]\n`,
    'd/config/CC3.toml': 'info = "three"\n[nearfield]\nparameter_files = "base.h5"\n[farfield]\nparameter_files = "wet.h5"\n', 'd/config/CC4.toml': 'info = "four"\n[nearfield]\nparameter_files = "base.h5"\n[farfield]\nparameter_files = "base.h5"\n' };
  const { cases } = load({ ...NEAR, ...EXPORTS }, more), by = P.casesBySet();
  check(same(cases.list.map((c) => [c.name, P.caseSource(c)]), [['CC1', 'export'], ['CC2', 'export'], ['CC3', 'toml'], ['CC4', 'export']]), 'a case is counted from exports only when all of its sets have one', cases.list.map((c) => [c.name, P.caseSource(c)]));
  check(same([by.get('base'), by.get('wet')], [['CC1', 'CC3', 'CC4'], ['CC3']]), 'and is named once for a set it reads twice', [...by]);
}
{
  /* Two sets with a time series that differs at one time. */
  const sheet = (vs, who) => ({ s: [HEAD, ...series('ts', vs, who, 'Preliminary')] }), made = (dir, vs) => ({ Data: [EXPORT, ...vs.map((v, k) => out('s.ts', v, 2 + k, { time: 100 * k, file: `/z/excel/${dir}/a.xlsx` }))] });
  load({ 'd/excel/one/a.xlsx': sheet([1, 2, 3], 'A'), 'd/excel/two/a.xlsx': sheet([1, 5, 3], 'A'), 'd/qc/one.xlsx': made('one', [1, 2, 3]), 'd/qc/two.xlsx': made('two', [1, 5, 3]) });
  const [x] = P.compareInputs(['one'], ['two']).lines;
  check(x?.diffs[0].note === '1 of 3 time points differs, at 100: 2 → 5', 'a time series of two sets is compared by its times', x?.diffs);
}

/* ---- What differs between two values ------------------------------------------------------------------------------ */
{
  const c = P.comparePoints;
  check(c([['', 1]], [['', 1]]) === null && same([c([['', 1]], [['', 2]]).from, c([['', 1]], [['', 2]]).to], ['1', '2']) && c([['', '']], [['', 3]]).from === '(blank)', 'one value against another');
  check(c([[0, 1], [10, 2]], [[10, 2], [0, 1]]) === null, 'a series is paired by its times, in whatever order they stand');
  check(c([[0, 1], [10, 2], [20, 3]], [[0, 1], [10, 5], [30, 3]]).note === '1 of 3 time points differs, at 10: 2 → 5; 1 time point gone; 1 time point added', 'and says what changed, went and came', c([[0, 1], [10, 2], [20, 3]], [[0, 1], [10, 5], [30, 3]]).note);
  check(c([[5, 1], [5, 2]], [[5, 9], [5, 2]])?.note === '1 of 2 time points differs, at 5: 1 → 9', 'a time given twice is two points', c([[5, 1], [5, 2]], [[5, 9], [5, 2]]));
  load({ 'd/excel/a.xlsx': { s: [HEAD, line('p', 1, 'A', 'OK-PSAR', { time: 0, type: 'unif', min: 1, max: 2 }), line('p', 1, 'A', 'OK-PSAR', { time: 1, type: '' })] } });
  check(same(P.factsOf(param('p')).dists, ['uniform: min 1, max 2']), 'a row that names no distribution says nothing against the one of the others', P.factsOf(param('p')).dists);
}

/* ---- Earlier states --------------------------------------------------------------------------------------------------- */
{
  const before = [line('kept', 1, 'A', 'OK-PSAR'), line('slipped', 1, 'A', 'OK-PSAR'), line('moved', 1, 'A', 'Preliminary'), line('gone', 1, 'A', 'Preliminary'), line('ref', 1, 'A', 'OK-PSAR', { ref: 'old' }), line('tiny', 0.1 + 0.2, 'A', 'OK-PSAR'), ...series('ts', [1, 2, 3], 'A', 'In review'),
    line('late', 1, 'A', 'Preliminary'), line('both', 1, 'A', 'OK-PSAR', { time: 0 }), line('both', 2, 'A', 'In review', { time: 10 })];
  const after = [line('kept', 1, 'A', 'OK-PSAR'), line('slipped', 2, 'A', 'OK-PSAR'), line('moved', 1, 'B', 'OK-PSAR'), line('new', 1, 'A', 'Preliminary'), line('ref', 1, 'A', 'OK-PSAR', { ref: 'new' }), line('tiny', 0.3, 'A', 'OK-PSAR'), ...series('ts', [1, 2, 4], 'A', 'In review'),
    line('late', 2, 'A', 'OK-PSAR'), line('both', 1, 'A', 'OK-PSAR', { time: 0 }), line('both', 2, 'A', 'In review', { time: 10 })];
  load({ 'd/excel/a.xlsx': { s: [HEAD, ...before] }, 'd/excel/other.xlsx': { s: [HEAD, line('far', 1, 'A', 'OK-PSAR')] } });
  const file = JSON.parse(JSON.stringify(P.snapshotOf(at('model').params, new Date(Date.UTC(2026, 0, 2, 3, 4)))));
  const base = P.readSnapshot(file, 'snap.json');
  check(file.version === 3 && base.count === 10 && base.saved.toISOString() === '2026-01-02T03:04:00.000Z' && [...base.params.values()].every((f) => P.differences(f, P.factsOf(at('model').whole.get(f.key))).length === 0) && P.changesSince(base).lines.length === 0,
    'a snapshot written and read back is what was saved', [base.count, P.changesSince(base).lines]);

  load({ 'd/excel/a.xlsx': { s: [HEAD, ...after] } });
  let ch = P.changesSince(base);
  const told = Object.fromEntries(ch.lines.map((x) => [x.id, x.only || x.diffs.map((d) => d.what).join()]));
  check(same(told, { gone: 'a', late: 'value,status', moved: 'status,reviewer', new: 'b', ref: 'reference', slipped: 'value', ts: 'value' }) && ch.same.length === 3 && ch.notRead === 1, 'what changed since it is told, and a parameter of a workbook not read here is not gone', [told, ch.same, ch.notRead]);
  check(same(ch.lines.filter((x) => x.slipped).map((x) => x.id), ['slipped']) && same(P.statusMoves(ch.lines), [['Preliminary', 'OK-PSAR', 2]]) && same(P.CHANGES.map((c) => ch.lines.filter(c.is).length), [1, 3, 2, 1, 0, 1, 1]),
    'approved then and now with another value is told apart, the moves between statuses are counted, and the filter has each kind', P.CHANGES.map((c) => ch.lines.filter(c.is).length));

  /* The same folder added from higher up or lower down, and under other names above it. */
  load({ 'excel/a.xlsx': { s: [HEAD, ...after] } });
  ch = P.changesSince(base);
  check(ch.lines.length === 7 && ch.same.length === 3, 'a folder added from lower down is the same folder', [ch.lines.map((x) => [x.id, x.only]), ch.same.length]);
  load({ 'e/excel/a.xlsx': { s: [HEAD, ...after] } });
  ch = P.changesSince(base);
  check(ch.notRead === 10 && ch.lines.every((x) => x.only === 'b'), 'another folder is another', [ch.lines.length, ch.notRead]);
  /* Two folders of the snapshot end as the one read here does: which of them it was cannot be told. */
  const kept = [line('kept', 1, 'A', 'OK-PSAR')];
  load({ 'x/excel/a.xlsx': { s: [HEAD, ...kept] }, 'y/excel/a.xlsx': { s: [HEAD, ...kept] } });
  const twins = P.readSnapshot(JSON.parse(JSON.stringify(P.snapshotOf(at('model').params))));
  load({ 'excel/a.xlsx': { s: [HEAD, ...kept] } });
  ch = P.changesSince(twins);
  check(ch.same.length === 0 && ch.lines.some((x) => x.only === 'b'), 'where two of its folders may be the one read here, neither is taken for it', [ch.same.length, ch.lines.map((x) => [x.key, x.only])]);
  /* The state before a reading knows only the files that were replaced. */
  load({ 'd/excel/a.xlsx': { s: [HEAD, ...before] } });
  const reading = P.baselineOf(at('model').params.map(P.factsOf), { name: 'before', saved: null, kind: 'reading', only: new Set(['d/excel/a.xlsx']) });
  load({ 'd/excel/a.xlsx': { s: [HEAD, ...before] }, 'd/excel/b.xlsx': { s: [HEAD, line('far', 1, 'A', 'OK-PSAR')] } });
  ch = P.changesSince(reading);
  check(ch.lines.length === 0 && ch.same.length === 9, 'the state before a reading says nothing of the files that were not in it', ch.lines.map((x) => [x.id, x.only]));

  /* The snapshots of older versions of the page. */
  load({ 'd/excel/a.xlsx': { s: [HEAD, ...after] } });
  const v2 = P.readSnapshot({ kind: 'skb-qc-snapshot', version: 2, saved: '2025-05-01T10:00:00Z', params: { 'd/excel/a.xlsx\u0000kept': { path: 'd/excel/a.xlsx', id: 'kept', status: 'In review', reviewers: ['A'] }, 'd/excel/a.xlsx\u0000slipped': { path: 'd/excel/a.xlsx', id: 'slipped', status: 'OK-PSAR', reviewers: ['A'] } } });
  ch = P.changesSince(v2);
  check(v2.version === 2 && same(ch.lines.filter((x) => !x.only).map((x) => [x.id, x.diffs.map((d) => d.what)]), [['kept', ['status']]]) && ch.same.length === 1, 'one of version 2 is compared by status and reviewer', ch.lines.filter((x) => !x.only));
  const v1 = P.readSnapshot({ kind: 'skb-qc-snapshot', saved: 'not a date', params: { kept: { status: 'OK-PSAR', reviewers: ['A'] } } });
  check(v1.version === 1 && v1.saved === null && P.changesSince(v1).same.length === 1, 'and one of version 1 by its IDs');
  /* Letters written as a letter and a mark, as a Mac's programs write them in names. */
  load({ 'Säkerhet/sjö.xlsx': { 'Blad å': [HEAD, ...after.map(([id, ...rest]) => [`${id} å`, ...rest])] } });
  const apart = JSON.parse(JSON.stringify(P.snapshotOf(at('model').params)).normalize('NFD')), old = { kind: 'skb-qc-snapshot', version: 2, params: Object.fromEntries(at('model').params.map((e) => [e.key.normalize('NFD'), { path: e.path.normalize('NFD'), id: e.id.normalize('NFD'), status: e.status, reviewers: [...e.reviewers] }])) };
  check(at('model').params.length > 0 && apart.workbooks[0].path !== 'Säkerhet/sjö.xlsx' && [apart, old].every((s) => { const c = P.changesSince(P.readSnapshot(s)); return !c.lines.length && !c.notRead && P.readSnapshot(s).params.has(at('model').params[0].key); }), 'a snapshot with its letters written the other way is of the same parameters', [P.changesSince(P.readSnapshot(apart)).lines.length, P.changesSince(P.readSnapshot(old)).lines.length]);
  const refused = [null, {}, { kind: 'other' }, { kind: 'skb-qc-snapshot' }, { kind: 'skb-qc-snapshot', params: [] }].map((x) => { try { P.readSnapshot(x); return ''; } catch (e) { return e.message; } });
  check(same(refused, ['it is not a snapshot saved by this page', 'it is not a snapshot saved by this page', 'it is not a snapshot saved by this page', 'it holds no parameters', '']), 'what is not one is refused', refused);
  const hostile = P.readSnapshot({ kind: 'skb-qc-snapshot', version: 3, words: 'x', workbooks: [null, { path: 5, parameters: [null, [], ['id', 'x', null, {}, 99, 7, [1], { t: 'a', v: null }], ['__proto__', [0], [0], [], 0, [], [], 3]] }] });
  check(hostile.count === 2 && Object.prototype.toString.call({}) === '[object Object]' && ({}).polluted === undefined, 'a file that only looks like one breaks nothing', hostile.count);
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exitCode = failed ? 1 : 0;

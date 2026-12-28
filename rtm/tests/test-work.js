#!/usr/bin/env node
/* All of the work as one file (rtm/js/rtm-work.js): that what is put in it comes out as it was, through the .zip it is; that
   a file that is damaged, or somebody else's making, gives nothing but what it should; and what is taken of one where there
   is something already. A run of every example of the page goes the same way, by the page's own worker: a thing more in
   what a run gives, and the format has to know of it.

       node rtm/tests/test-work.js [-v]
*/
'use strict';

const path = require('path');

const at = (...p) => path.join(__dirname, '..', '..', ...p);
const RtmWork = require(at('rtm/js/rtm-work.js'));
const RtmStore = require(at('rtm/js/rtm-store.js'));
const RtmPqBatch = require(at('rtm/js/rtm-pqbatch.js'));
const RtmDatabases = require(at('rtm/js/rtm-databases.js'));
const JSZip = require(at('vendors/js/jszip-3.10.1.min.js'));

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
/** A value as text, with the numbers that JSON has no word for. */
const said = (v) => JSON.stringify(v, (k, x) => (typeof x === 'number' && (!Number.isFinite(x) || Object.is(x, -0)) ? `#${Object.is(x, -0) ? '-0' : x}`
  : x === undefined ? '#undefined' : ArrayBuffer.isView(x) ? { [x.constructor.name]: Array.from(x, (y) => (Object.is(y, -0) ? '#-0' : Number.isFinite(y) ? y : `#${y}`)) } : x));
function check(label, got, want = true) {
  checks += 1;
  const good = said(got) === said(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${String(said(got)).slice(0, 700)}${good ? '' : ` (expected ${String(said(want)).slice(0, 700)})`}` : ''}`);
  if (!good) failures.push(label);
}
const refusal = (work) => { try { work(); return ''; } catch (e) { return e.message; } };

const NOW = Date.UTC(2026, 11, 28, 13, 5);
const HOUR = 3600e3;
const TEXT = '## Glass\n<SETTINGS>\nMODE = batch\nTEND = 10\n\n<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = 0.3   # å, µ and 𝑥\n';
const SOLVER = { method: 'ndf', bdf: false, rtol: 1e-6, atol: 1e-20, matrix: 'auto', norm: 'max', jacobianMode: 'analytic', nonNegative: true, from: { method: '', rtol: 'text', atol: 'panel' } };
/** A run of two species in one cell, with what a run has that JSON has not. */
function run(id, ago, name = '') {
  const t = Float64Array.of(0, 1 / 3, 5e-324, 10).sort();
  return { id, at: NOW - ago, name, file: 'glass.rtm', text: `${TEXT}# ${id}\n`, solver: SOLVER, ms: 12.5, result: {
    type: 'result', id: 7, runKey: 'abc-1', t, states: Float64Array.of(1, 0, 0.9, 0.1, -0, 1e-300, 0.05, 0.95), between: Uint8Array.of(0, 1, 0, 0), temps: null, besides: null, n: 4, width: 2,
    stats: { nsteps: 12, lu: 'dense', consistentStart: null, fill: NaN }, heldDrift: 0, asHeld: [{ name: 'A', kind: 'mineral', worst: Infinity }], events: [{ t: 2, what: 'A gone' }], seconds: 0.01,
    account: { nothing: [], sums: 1, worst: { name: 'A + B', of: ['A', 'B'], share: 1e-16, open: false }, filled: null },
    model: { species: ['A', 'B'], nspecies: 2, cells: 1, fracture: 1, stride: 1, states: 2, warnings: ['made of the text again'], quantities: [] } } };
}
const table = { name: 'waters.csv', columns: ['id', 'pH'], rows: [['KFM01', 7.1], ['KFM02', null], ['KFM03']] };
const batch = { head: ['pH', 'si_Calcite'], names: ['pH'], table: 'waters.csv', sheet: null, asked: 3, solids: null, groups: null, uncertain: null, draws: null, seed: null, stopped: false, seconds: 1.5,
  version: '3.8.6', database: 'phreeqc.dat', sum: '', text: 'SOLUTION 1\n pH {pH}\nEND\n', rowsSpec: '', random: false, settings: { text: 'SOLUTION 1', rows: '' }, at: NOW - 100, lacks: false,
  told: { list: [{ said: 'something', times: 2, first: 1 }], retried: null }, source: table,
  runs: [{ row: 0, draw: null, drawn: null, solid: null, values: [7.1, 0.2], said: null }, { row: 1, draw: null, drawn: null, solid: null, values: null, said: 'no pH' }] };

const WORK = () => ({
  at: NOW, build: '20261228', title: 'Glass',
  now: { text: TEXT, file: 'glass.rtm', settings: {
    page: { text: TEXT, solver: { method: '', rtol: '1e-7' }, picked: ['A'], tab: 'time', toldSevenDays: true, sideWidth: 400, life: 'x', keptAt: 3 },
    opened: { text: 'as it was\n', kind: 'mine', name: 'Glass', at: NOW - HOUR, origins: null, mine: 'm1', life: 'x', keptAt: 3 },
    phreeqc: { water: 'SOLUTION 1\n', db: 'thermo.dat' }, formulas: 'off' } },
  run: run('last', 10),
  kept: [run('beside-1', 5 * HOUR, 'More: clay / sand'), run('beside-2', 3 * HOUR)],
  models: [{ id: 'm1', name: 'Glass', text: TEXT, at: NOW - 9, picture: 'data:image/png;base64,AAAA' }, { id: 'm2', name: 'Glass?', text: '<SPECIES>\nC 1\n', at: NOW - 99, picture: '' }],
  versions: Array.from({ length: 12 }, (_, i) => ({ id: `v${i}`, at: NOW - i * HOUR, title: 'Glass', text: `${TEXT}# ${i}\n`, why: 'run', change: i ? '1 line changed' : '' })),
  aside: [{ text: '<SPECIES>\nold 1\n', title: 'Old', at: NOW - 5, opened: { text: 'x', kind: 'file', name: 'reaction.in', at: 5, origins: [{ file: 'reaction.in', line: 4, at: 9 }], mine: null } }],
  batch: { at: NOW - 50, packed: RtmPqBatch.pack(table, batch) },
  databases: [{ name: 'thermo.dat', date: NOW - 7, bytes: new TextEncoder().encode('SOLUTION_MASTER_SPECIES\n') }, { name: 'THERMO.dat', date: null, bytes: Uint8Array.of(1, 2, 255) }],
});

/** Its files through a .zip, as the page saves and reads them. */
async function through(files, { harm = null } = {}) {
  const zip = new JSZip();
  for (const { path: name, data, date } of files) zip.file(name, data, { date: new Date(date) });
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', comment: RtmWork.SAYS });
  if (harm) harm(bytes);
  const back = await JSZip.loadAsync(bytes);
  const got = new Map();
  for (const f of Object.values(back.files)) if (!f.dir) got.set(f.name, await f.async('uint8array'));
  return { got, comment: back.comment, crc: (name) => back.files[name]._data.crc32 >>> 0 };
}
const headOf = (got) => RtmWork.readHead(new TextDecoder().decode(got.get(RtmWork.HEAD)));

(async () => {
  console.log('\n--- a value as JSON and bytes ---');
  {
    const v = { a: Float64Array.of(1, -0, NaN, 5e-324), b: [Uint8Array.of(1, 2, 3), Int32Array.of(-7), new Float32Array(0)], c: -0, d: [NaN, Infinity, -Infinity, undefined, null, 0.1], e: undefined, f: 'å\u0000"', $: 1, $$x: { $: 'number' }, g: {}, h: [], i: true };
    const { json, bytes } = RtmWork.freeze(v);
    check('all that JSON has no word for comes back as it was', RtmWork.thaw(json, bytes), v);
    check('  and is JSON on the way, the rows of numbers beside it', [typeof JSON.parse(json), bytes.length], ['object', 32 + 8 + 8]);
    const back = RtmWork.thaw(json, bytes);
    check('  each row has bytes of its own', [back.a.buffer.byteLength, back.b[0].buffer.byteLength], [32, 3]);
    const part = new Float64Array([9, 8, 7, 6]).subarray(1, 3);
    const p = RtmWork.freeze(part);
    check('  a part of a longer row is that part', [RtmWork.thaw(p.json, p.bytes), p.bytes.length], [Float64Array.of(8, 7), 16]);
    check('what has no place in a file is refused as it is made', [new Map(), new Date(0), new ArrayBuffer(3), 1n, () => 1].map((x) => refusal(() => RtmWork.freeze({ x }))).every((why) => /has no place/.test(why)));
    const made = (o) => refusal(() => RtmWork.thaw(JSON.stringify(o), new Uint8Array(16)));
    check('numbers that are not there are not made up', [made({ $: 'Float64Array', at: 0, many: 2 }), made({ $: 'Float64Array', at: 8, many: 2 }), made({ $: 'Float64Array', at: -8, many: 1 }), made({ $: 'Float64Array', at: 0, many: 1e12 }),
      made({ $: 'constructor', at: 0, many: 1 }), made({ $: 'Array', at: 0, many: 1 })], ['', ...Array(5).fill('the numbers of it are not all there')]);
    const odd = RtmWork.thaw('{"__proto__": {"polluted": 1}, "a": 1}', new Uint8Array(0));
    check('a name that is JavaScript\'s own is let go', [Object.keys(odd), odd.polluted, {}.polluted], [['a'], undefined, undefined]);
  }

  console.log('\n--- the whole of it, and back ---');
  const work = WORK();
  const packed = RtmWork.pack(work);
  const { got, comment, crc } = await through(packed);
  const head = headOf(got);
  {
    const names = packed.map((f) => f.path);
    check('what a person looks for in it is there by its name', names, ['READ ME.txt', 'work.json', 'model.rtm', 'settings.json', 'runs/last.rtm', 'runs/last.json', 'runs/last.bin', 'runs/1 More clay sand.rtm', 'runs/1 More clay sand.json',
      'runs/1 More clay sand.bin', 'runs/2 kept 2026-12-28.rtm', 'runs/2 kept 2026-12-28.json', 'runs/2 kept 2026-12-28.bin', 'models/1 Glass.rtm', 'models/2 Glass 2.rtm',
      ...Array.from({ length: 12 }, (_, i) => names.find((x) => x.startsWith(`versions/${String(i + 1).padStart(2, '0')} 2026-12-28`))), 'put aside/1 Old.rtm', 'batch.json', 'batch.bin', 'databases/thermo.dat', 'databases/2/THERMO.dat']);
    check('  each once, whatever a disk makes of capitals', new Set(names.map((n) => n.toLowerCase())).size, names.length);
    check('a text is in it as it is', new TextDecoder().decode(got.get('model.rtm')), TEXT);
    const readme = new TextDecoder().decode(got.get('READ ME.txt'));
    check('its READ ME names each folder there is, and what opens it', [[...new Set(names.filter((n) => n.includes('/')).map((n) => n.split('/')[0]))].filter((f) => !new RegExp(`^  ${f}  `, 'm').test(readme)), /kvotab\.se\/rtm\.html/.test(readme), readme.includes(RtmWork.EXT)], [[], true, true]);
    check('it is known by its comment, and by its name', [RtmWork.isOne(comment), RtmWork.isOne('Reactive Transport: your models, as they stood'), ['a.rtmwork', 'B.RTMWORK', 'a.rtm', 'rtmwork', 'a.zip'].map(RtmWork.isNamed)], [true, false, [true, true, false, false, false]]);
    check('the sum of each file is the .zip\'s', [...got].filter(([name, bytes]) => RtmWork.crcOf(bytes) !== crc(name)).map(([name]) => name), []);
  }
  const all = RtmWork.unpack(head, got, RtmWork.PARTS);
  {
    check('nothing of it is lost', [all.lost, all.spare], [[], []]);
    check('the text and the name of its file', [all.now.text, all.now.file], [TEXT, 'glass.rtm']);
    const { page, opened, phreeqc, formulas } = all.now.settings;
    check('the settings, but not what is of the window, the visit or has been said once', page, { solver: { method: '', rtol: '1e-7' }, picked: ['A'], tab: 'time' });
    check('  what the text is compared with, PHREEQC\'s, the formulas', [opened, phreeqc, formulas], [{ text: 'as it was\n', kind: 'mine', name: 'Glass', at: NOW - HOUR, origins: null, mine: 'm1' }, { water: 'SOLUTION 1\n', db: 'thermo.dat' }, 'off']);
    const { model, type, id, runKey, ...result } = work.run.result;
    check('the last run, every number of it, and no model', [all.run.result, all.run.text, all.run.solver, all.run.ms, all.run.at], [Object.fromEntries(Object.keys(all.run.result).map((k) => [k, result[k]])), work.run.text, SOLVER, 12.5, NOW - 10]);
    check('  nothing of it is left out but that and what the page knows it by', Object.keys(result).filter((k) => !(k in all.run.result)), []);
    check('  and the shape its model has to have', [all.run.shape, RtmWork.sameShape(model, all.run.shape), RtmWork.sameShape({ ...model, cells: 2 }, all.run.shape), RtmWork.sameShape({ ...model, species: ['B', 'A'] }, all.run.shape)],
      [{ fracture: 1, stride: 1, cells: 1, nspecies: 2, species: ['A', 'B'] }, true, false, false]);
    check('the kept runs, by what they are called and when', all.kept.map((k) => [k.id, k.name, k.at, k.file, k.result.n]), [['beside-1', 'More: clay / sand', NOW - 5 * HOUR, 'glass.rtm', 4], ['beside-2', '', NOW - 3 * HOUR, 'glass.rtm', 4]]);
    check('the models', all.models, work.models.map(({ id: own, name, at: when, picture, text }) => ({ id: own, name, at: when, picture, text })));
    check('the earlier versions', all.versions, work.versions.map(({ id: own, at: when, title, why, change, text }) => ({ id: own, at: when, title, why, change, text })));
    check('the texts put aside, with what each was opened as', all.aside.map((x) => [x.title, x.text, x.at, x.opened]), work.aside.map((x) => [x.title, x.text, x.at, x.opened]));
    const b = RtmPqBatch.unpack(all.batch.packed);
    check('the batch, its table and what came of it', [b.table, b.result.runs, b.result.told, b.result.source === b.table, all.batch.at], [table, batch.runs, batch.told, true, NOW - 50]);
    check('the databases, byte by byte', all.databases, work.databases);
  }
  {
    const some = RtmWork.unpack(head, new Map([...got].filter(([name]) => RtmWork.files(head, ['models', 'versions']).includes(name))), ['models', 'versions']);
    check('a part of it asked for is that part, and nothing else need be read', [some.lost, some.models.length, some.versions.length, some.aside.length, some.now, some.run, some.kept, some.batch, some.databases], [[], 2, 12, 1, null, null, [], null, []]);
    check('  how much there is of each is known before it is read', RtmWork.PARTS.map((p) => RtmWork.things(head, p).length), [1, 1, 2, 13, 2, 1, 2]);
    check('  and how many bytes', [RtmWork.sizeOf(head, 'databases'), RtmWork.sizeOf(head, 'run') > 100, RtmWork.sizeOf(head, 'models')], [27, true, TEXT.length + '<SPECIES>\nC 1\n'.length]);
    const bare = await through(RtmWork.pack({ at: NOW, build: 'x', title: '', now: work.now }));
    const h = headOf(bare.got);
    check('one with the text and the settings alone', [Object.keys(Object.fromEntries(bare.got)), RtmWork.PARTS.filter((p) => RtmWork.things(h, p).length), RtmWork.unpack(h, bare.got, RtmWork.PARTS).lost], [['READ ME.txt', 'work.json', 'model.rtm', 'settings.json'], ['now'], []]);
  }

  console.log('\n--- damaged, or somebody else\'s making ---');
  {
    const why = (text) => refusal(() => RtmWork.readHead(text));
    check('what is none of ours is refused in words', [why('{'), why('[]'), why('{"format":"other","version":1}'), why('null'), why(JSON.stringify({ format: 'kvot-rtm-work', version: 2 }))],
      ['it is damaged: what there is in it cannot be read', ...Array(3).fill('it is no file of work from this page'), 'it was saved by a later version of the page: load the page again to have that, and open it then']);
    check('  what is wrongly listed is not there', (() => { const h = RtmWork.readHead(JSON.stringify({ format: 'kvot-rtm-work', version: 1, now: { size: 'x' }, run: 3, kept: [null, { id: 1 }], models: 'all', versions: [{ size: 1, at: -1, text: 'a' }], databases: [{ name: '', file: 'x', size: 1 }] }));
      return RtmWork.PARTS.map((p) => RtmWork.things(h, p).length); })(), [0, 0, 0, 0, 0, 0, 0]);
    const h = RtmWork.readHead(JSON.stringify({ ...JSON.parse(new TextDecoder().decode(got.get('work.json'))), models: [{ size: 1, name: 'x', text: 'models/1 Glass.rtm', picture: 'data:image/png;base64,A" onerror="x' }, { size: 1, name: 'y', text: 't', picture: 'https://x.test/a.png' }] }));
    check('  a picture is a picture, and from nowhere else', h.models.map((m) => m.picture), ['', '']);
    const without = (name) => new Map([...got].filter(([n]) => n !== name));
    const u = RtmWork.unpack(head, without('runs/last.bin'), RtmWork.PARTS);
    check('a run whose numbers are gone: it is told, its text is there, and so is all the rest', [u.lost, u.spare, u.run, u.kept.length, u.versions.length], [[{ what: 'run', why: 'it is not in the file' }], [{ at: work.run.at, text: work.run.text }], null, 2, 12]);
  }
  {
    /** The last run with something done to what is written of it: why it is refused. */
    const spoilt = (change) => {
      const { json, bytes } = RtmWork.freeze(change({ solver: SOLVER, result: { ...all.run.result, shape: all.run.shape } }));
      const { lost } = RtmWork.unpack(head, new Map(got).set('runs/last.json', new TextEncoder().encode(json)).set('runs/last.bin', bytes), ['run']);
      return lost.length ? lost[0].why : 'taken';
    };
    const result = (more) => (v) => ({ ...v, result: { ...v.result, ...more } });
    check('a run as it is, is taken', spoilt((v) => v), 'taken');
    check('a text where a number is: refused, for the page writes a number as it stands', [spoilt(result({ stats: { nsteps: '<img src=x onerror=alert(1)>' } })), spoilt(result({ seconds: '1' })), spoilt(result({ events: [{ t: '<b>', what: 'x' }] })),
      spoilt(result({ asHeld: [{ name: 'A', worst: ['<b>'] }] })), spoilt(result({ account: { nothing: [], sums: 1, worst: { name: 'x', share: '<b>' } } })), spoilt((v) => ({ ...v, solver: { ...SOLVER, rtol: '<b>' } }))],
    ['its “nsteps” is no number', 'its “seconds” is no number', 'its “t” is no number', 'its “worst” is no number', 'its “share” is no number', 'a setting of it is no number']);
    check('  a text where one is is one', spoilt(result({ events: [{ t: 1, what: 'A < B' }], stats: { lu: 'sparse' } })), 'taken');
    check('numbers that do not fit the model, or are not in order', [spoilt(result({ n: 3 })), spoilt(result({ width: 3 })), spoilt(result({ t: Float64Array.of(0, 2, 1, 3) })), spoilt(result({ t: Float64Array.of(0, 1, NaN, 3) })), spoilt(result({ t: [0, 1, 2, 3] })),
      spoilt(result({ between: Uint8Array.of(1) })), spoilt(result({ shape: null })), spoilt(result({ shape: { ...all.run.shape, species: ['A', 3] } })), spoilt((v) => ({ ...v, result: null })), spoilt((v) => ({ ...v, solver: 'x' }))],
    [...Array(2).fill('its numbers are not all there'), ...Array(2).fill('its times are not in order'), ...Array(2).fill('its numbers are not all there'), ...Array(2).fill('it does not say what it is of'), 'there is nothing of it', 'its settings are missing']);
    check('  where a setting is from is one of the places there are', (() => { const f = RtmWork.freeze({ solver: { ...SOLVER, from: { method: '<b>', rtol: 'text' } }, result: { ...all.run.result, shape: all.run.shape } });
      return RtmWork.unpack(head, new Map(got).set('runs/last.json', new TextEncoder().encode(f.json)).set('runs/last.bin', f.bytes), ['run']).run.solver.from; })(), { method: '', rtol: 'text', atol: '' });
  }
  {
    const spoilt = (change) => {
      const p = structuredClone(RtmPqBatch.pack(table, batch));
      change(p);
      const { json, bytes } = RtmWork.freeze(p);
      const { lost } = RtmWork.unpack(head, new Map(got).set('batch.json', new TextEncoder().encode(json)).set('batch.bin', bytes), ['batch']);
      return lost.length ? lost[0].why : 'taken';
    };
    check('a batch as it is, is taken; and with values drawn, solids and groups', [spoilt(() => {}), spoilt((p) => Object.assign(p.result.rest, { uncertain: [{ name: 'dU', dist: 'normal', x: [0, 1] }], solids: ['Barite'], groups: [{ el: 'Ba', col: 'Ba(mol/kgw)', solids: ['Barite'] }], draws: 3, seed: 1 }))], ['taken', 'taken']);
    check('one that is not what it should be is not', [spoilt((p) => { p.result.rest.asked = '<b>'; }), spoilt((p) => { p.result.rest.told.list[0].times = '<b>'; }), spoilt((p) => { p.result.rest.uncertain = [{ name: 'a', dist: 'normal', x: ['<b>'] }]; }),
      spoilt((p) => { p.result.rest.random = 'yes'; }), spoilt((p) => { p.result.rest.settings = { rows: 5 }; }), spoilt((p) => { p.table.rows.many = 1e9; }), spoilt((p) => { p.table.columns = [3]; }), spoilt((p) => { p.result.runs.row = [0, 1]; }), spoilt((p) => { p.table = null; p.result = null; })],
    ['its “asked” is not what it should be', 'its “times” is not what it should be', 'its “x” is not what it should be', 'its “random” is not what it should be', 'its “rows” is not what it should be', ...Array(2).fill('its table is not all there'), 'what came of it is not all there', 'there is nothing of it']);
  }

  console.log('\n--- a run of every example ---');
  {
    for (const [name, ...file] of [['FacsimileModel', 'facsimile/js/facsimile-model.js'], ['FacsimileODE', 'resources/js/facsimile-solver.js'], ['RtmModel', 'rtm/js/rtm-model.js'],
      ['FacsimileOdeJulia', 'facsimile/js/facsimile-ode-julia.js'], ['RtmAccount', 'rtm/js/rtm-account.js'],
      ['RtmEdit', 'rtm/js/rtm-edit.js'], ['RtmChecks', 'rtm/js/rtm-checks.js'], ['RtmProblems', 'rtm/js/rtm-problems.js']]) global[name] = require(at(...file));
    const { handleRtmMessage } = require(at('rtm/js/rtm-worker.js'));
    const { RTM_EXAMPLES } = require(at('rtm/js/rtm-examples.js'));
    const solver = { method: 'ndf', rtol: 1e-3, atol: 1e-12, matrix: 'auto', norm: 'max', maxOrder: 5, minOrder: 1, hmax: 0, h0: 0, kappa: 1e-3, maxJacAge: 20, belowTolRun: 5, stagnationTol: 0.5,
      maxSteps: 40, maxPoints: 40, nonNegative: true, autoAtol: false, smoothEst: true, from: { method: '', rtol: '', atol: '' } };
    const ask = (message) => { let last = null; handleRtmMessage({ id: 1, ...message }, (m) => { if (m.type !== 'progress') last = m; }); return last; };
    // (Rows of numbers by the sum of their bytes; a thing that a run is without is had back as none, or as an empty list.)
    const sums = (v) => (ArrayBuffer.isView(v) ? [v.constructor.name, v.length, RtmWork.crcOf(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))] : v);
    const isThere = (v) => v !== undefined && v !== null && !(Array.isArray(v) && !v.length);
    const bare = ({ model, type, id, runKey, ...rest }) => said(Object.fromEntries(Object.entries(rest).filter(([, v]) => isThere(v)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([what, v]) => [what, sums(v)])));
    const otherwise = [];
    for (const { id, text } of RTM_EXAMPLES) {
      const reply = ask({ type: 'run', text, solver });
      // (Stopped after so many steps, most of them: what there is of a run is kept as any other.)
      const result = reply.type === 'result' ? reply : reply.partial;
      const packed = RtmWork.pack({ at: NOW, run: { at: NOW, text, solver, ms: 1, result } });
      const got = new Map(packed.map((f) => [f.path, typeof f.data === 'string' ? new TextEncoder().encode(f.data) : f.data]));
      const { run: back, lost } = RtmWork.unpack(RtmWork.readHead(packed.find((f) => f.path === RtmWork.HEAD).data), got, ['run']);
      if (!back || bare(back.result) !== bare(result) || !RtmWork.sameShape(ask({ type: 'compile', text }).model, back.shape)) otherwise.push([id, lost]);
    }
    check(`each of the ${RTM_EXAMPLES.length}, its numbers and what is said of them, is had back as it was, and with it the model that its text makes`, [RTM_EXAMPLES.length > 40, otherwise], [true, []]);
  }

  console.log('\n--- beside what is here ---');
  {
    let made = 0;
    const newId = () => `new${++made}`;
    const here = [{ id: 'm1', name: 'glass', text: 'changed since', at: 1 }, { id: 'h2', name: 'Other', text: '<SPECIES>\nC 1\n', at: 2 }];
    const { add, ids } = RtmWork.modelsToAdd(here, [...WORK().models, { id: 'm3', name: 'Third', text: TEXT, at: 3, picture: '' }], newId);
    check('a model here already is not there twice; one by a name that is taken has a number; one whose id is another\'s has its own', [add.map((m) => [m.id, m.name, m.text === TEXT]), [...ids]], [[['new1', 'Glass 2', true]], [['m1', 'new1'], ['m2', 'h2'], ['m3', 'new1']]]);
    check('  into an empty page they come as they were', RtmWork.modelsToAdd([], WORK().models, newId).add.map((m) => [m.id, m.name, m.at]), WORK().models.map((m) => [m.id, m.name, m.at]));
    const bytes = (x) => new TextEncoder().encode(x);
    const listed = [{ name: 'thermo.dat', sum: RtmDatabases.sumOf(bytes('one')) }, { name: 'mine.dat', sum: RtmDatabases.sumOf(bytes('two')) }];
    const d = RtmWork.databasesToAdd(listed, [{ name: 'thermo.dat', date: 5, bytes: bytes('other') }, { name: 'mine.dat', date: 5, bytes: bytes('two') }, { name: 'copy.dat', date: 5, bytes: bytes('one') }, { name: 'plain', date: null, bytes: bytes('p') }]);
    check('a database of the same name and other bytes has a number; the same bytes are there once', [d.add.map((x) => x.name), [...d.names]], [['thermo 2.dat', 'plain'], [['thermo.dat', 'thermo 2.dat'], ['mine.dat', 'mine.dat'], ['copy.dat', 'thermo.dat'], ['plain', 'plain']]]);
    const runs = (...list) => list.map(([id, when]) => ({ id, at: when }));
    const r = RtmWork.runsToAdd(runs(['a', 1], ['b', 2]), runs(['c', 5], ['a', 1], ['d', 9], ['e', 7]), 4);
    check('of the runs the latest that there is room for, none here going for them', [r.add.map((k) => k.id), r.left.map((k) => k.id), r.same], [['d', 'e'], ['c'], 1]);
    check('  none where there is none', RtmWork.runsToAdd(runs(['a', 1], ['b', 2]), runs(['c', 5]), 2), { add: [], left: runs(['c', 5]), same: 0 });
    const texts = (...list) => list.map(([text, when]) => ({ text, at: when }));
    check('texts put aside in the same way, each once', RtmWork.asideToAdd(texts(['x', 9]), texts(['x', 1], ['y', 2], ['z', 8], ['y', 1]), 3).map((x) => x.text), ['z', 'y']);
  }
  {
    check('each of the settings\' keys is one that Forget everything knows of', Object.values(RtmWork.KEYS).filter((k) => !RtmStore.KEYS.test(k)), []);
  }

  console.log(`\n${checks - failures.length} of ${checks} checks passed`);
  if (failures.length) { console.log(`failed: ${failures.join('; ')}`); process.exitCode = 1; }
})();

/* ==========================================================================
   SKB QC SUMMARY: an invented example

   A small data folder, made up from end to end: four source workbooks, the
   exports of two input sets and the configuration of three cases, written as
   real files in memory and read as any others are. It has something of all
   that the page looks for, and two earlier states to compare with.
   ========================================================================== */
'use strict';
/* eslint-disable no-unused-vars */

/* ---- Workbooks in memory ------------------------------------------------------------------- */
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (bytes) => { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/* A ZIP file of texts, stored as they are: [[name, text], …]. */
function zipOf(files) {
  const enc = new TextEncoder(), parts = [], list = [];
  let at = 0;
  const numbers = (spec) => { const out = new Uint8Array(spec.reduce((n, [size]) => n + size, 0)), view = new DataView(out.buffer); let k = 0; for (const [size, v] of spec) { if (size === 2) view.setUint16(k, v, true); else view.setUint32(k, v, true); k += size; } return out; };
  const add = (bytes) => { parts.push(bytes); at += bytes.length; };
  for (const [name, text] of files) {
    const n = enc.encode(name), data = enc.encode(text), crc = crc32(data), from = at;
    const common = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x5921], [4, crc], [4, data.length], [4, data.length], [2, n.length], [2, 0]];
    add(numbers([[4, 0x04034b50], ...common])); add(n); add(data);
    list.push([n, numbers([[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, from]])]);
  }
  const from = at;
  for (const [n, head] of list) { add(head); add(n); }
  const size = at - from;
  add(numbers([[4, 0x06054b50], [2, 0], [2, 0], [2, list.length], [2, list.length], [4, size], [4, from], [2, 0]]));
  return new Blob(parts, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
/* A workbook of sheets, { name: [row, …] }, a row an array of numbers, texts and null. */
function bookOf(sheets) {
  const names = Object.keys(sheets), head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', pack = 'http://schemas.openxmlformats.org/package/2006';
  const letter = (c) => (c < 26 ? '' : String.fromCharCode(64 + Math.floor(c / 26))) + String.fromCharCode(65 + (c % 26));
  const cell = (v, r, c) => (v == null || v === '' ? '' : typeof v === 'number' ? `<c r="${letter(c)}${r}"><v>${v}</v></c>` : `<c r="${letter(c)}${r}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`);
  return zipOf([
    ['[Content_Types].xml', `${head}<Types xmlns="${pack}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${names.map((_, k) => `<Override PartName="/xl/worksheets/sheet${k + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${head}<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${head}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${names.map((n, k) => `<sheet name="${esc(n)}" sheetId="${k + 1}" r:id="rId${k + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${head}<Relationships xmlns="${pack}/relationships">${names.map((_, k) => `<Relationship Id="rId${k + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${k + 1}.xml"/>`).join('')}</Relationships>`],
    ...names.map((n, k) => [`xl/worksheets/sheet${k + 1}.xml`, `${head}<worksheet xmlns="${main}"><sheetData>${sheets[n].map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r + 1, c)).join('')}</row>`).join('')}</sheetData></worksheet>`]),
  ]);
}

/* ---- The data ------------------------------------------------------------------------------------ */
const EXAMPLE = 'Example';
const EXAMPLE_HEAD = ['ID', 'Group', 'Information', 'Time', 'Value', 'Unit', 'Type', 'GM', 'GSD', 'Min', 'Max', 'Reference', 'QC reviewer', 'QC comment', 'QC status'];
/*
  The rows of a sheet from what is said of each parameter: [id, information,
  value or series, unit, spread, reference, reviewer, status, comment]. A
  series is [[time, value], …]; a spread is ['logn', GSD] or a type with its
  min and max; a status may be a list, one a row.
*/
function exampleRows(list) {
  const out = [EXAMPLE_HEAD];
  for (const [id, information, value, unit, spread, reference, reviewer, status, comment = ''] of list) {
    const points = Array.isArray(value) ? value : [[null, value]];
    points.forEach(([t, v], k) => {
      const dist = !spread ? ['const', null, null, null, null] : spread[0] === 'logn' ? ['logn', v, spread[1], Number((v / spread[1] ** 3).toPrecision(3)), Number((v * spread[1] ** 3).toPrecision(3))] : [spread[0], null, null, spread[1], spread[2]];
      out.push([id, id.split('.')[0], information, t, v, unit, ...dist, reference, Array.isArray(reviewer) ? reviewer[k] : reviewer, comment, Array.isArray(status) ? status[k] : status]);
    });
  }
  return out;
}
const EXAMPLE_TIMES = [0, 500, 1000, 3000, 5000, 10000, 20000, 50000, 100000];
const exampleSeries = (values) => EXAMPLE_TIMES.map((t, k) => [t, values[k]]);
function exampleBooks() {
  const P = 'Preliminary', R = 'In review', OK = 'OK-PSAR', UP = 'OK-UPSAR', design = 'Design report 3, Table 2-1', data = 'Data report 7, Section 4.2';
  const kd = { C: 5e-3, Cl: 1e-5, Ni: 0.04, Sr: 2e-3, Cs: 1.5e-3, Ra: 0.06, U: 1.2 }, soil = { C: 0.01, Cl: 3e-4, Ni: 0.3, Sr: 0.02, Cs: 1.1, Ra: 2.5, U: 0.7 };
  const flow = exampleSeries([12, 14, 21, 38, 52, 55, 58, 58, 60]), geometry = (dry) => [
    ['vault.volume', 'Volume of the vault', 48000, 'm3', null, design, 'Alm', UP],
    ['vault.length', 'Length of the vault', 160, 'm', null, design, 'Alm', UP],
    ['vault.concrete.porosity', 'Porosity of the concrete', 0.11, '-', ['triang', 0.09, 0.14], data, 'Alm', OK],
    ['vault.concrete.density', 'Dry density of the concrete', dry ? 2350 : 2350, 'kg/m3', null, data, 'Alm', dry ? P : OK],
    ['vault.concrete.De', 'Effective diffusivity of the concrete', dry ? 1.2e-12 : 3.5e-12, 'm2/s', ['logu', 1e-12, 1e-11], data, 'Berg', dry ? R : OK],
    ['vault.flow', 'Water flow through the vault', dry ? exampleSeries([4, 4.5, 6, 11, 15, 16, 17, 17, 18]) : flow, 'm3/yr', null, 'Flow model, run 1', 'Berg', dry ? P : EXAMPLE_TIMES.map((_, k) => (k < 6 ? OK : R)), dry ? '' : 'late times to be looked at again'],
  ];
  const nearfield = [
    ...geometry(false),
    ['silo.height', 'Inner height of the silo', 50, 'm', null, design, 'Alm', UP], ['silo.diameter', 'Inner diameter of the silo', 26, 'm', null, design, 'Alm', UP],
    ['silo.bentonite.porosity', 'Porosity of the bentonite', 0.43, '-', ['triang', 0.45, 0.61], data, 'Alm', R, 'check the range'],
    ['silo.bentonite.De', 'Effective diffusivity of the bentonite', 1.4e-10, 'm2/s', ['logu', 7e-11, 3e-10], '', 'Berg', OK],
    ['silo.flow', 'Water flow through the silo', exampleSeries([0.4, 0.4, 0.5, 0.9, 1.4, 1.5, 1.6, 1.6, 1.7]), 'm3/yr', null, 'Flow model, run 1', 'Berg', OK],
    ...Object.entries(kd).map(([el, v], k) => [`concrete.Kd.${el}`, `Sorption of ${el} in concrete`, v, 'm3/kg', ['logn', 2.5], `Sorption review, Table ${k + 3}`, k === 4 ? 'berg' : 'Berg', k < 3 ? OK : k < 5 ? R : P, k === 3 ? 'one laboratory only' : '']),
    ['waste.steel.corrosion', 'Corrosion rate of steel', 5e-8, 'm/yr', ['logu', 1e-8, 1e-6], data, '', P],
    ['waste.activity.release', 'Share released at once', 0.05, '-', ['unif', 0, 0.1], data, 'Ceder', ''],
  ];
  const biosphere = {
    soil: [
      ['soil.density', 'Dry density of the soil', 1400, 'kg/m3', null, 'Site report 12', 'Ceder', OK], ['soil.porosity', 'Porosity of the soil', 0.4, '-', ['triang', 0.3, 0.5], 'Site report 12', 'Ceder', OK], ['soil.depth', 'Depth of the soil that is ploughed', 0.25, 'm', null, 'Site report 12', 'Ceder', 'OK PSAR'],
      ...Object.entries(soil).map(([el, v], k) => [`soil.Kd.${el}`, `Sorption of ${el} in soil`, v, 'm3/kg', ['logn', 3], 'Site report 14', 'Ceder', k % 3 === 2 ? R : k === 0 ? P : OK]),
    ],
    water: [
      ['lake.area', 'Area of the lake', exampleSeries([1.9e6, 1.8e6, 1.6e6, 9e5, 2.4e5, 5e4, 0, 0, 0]), 'm2', null, 'Landscape model, run 2', EXAMPLE_TIMES.map((_, k) => (k < 5 ? 'Ceder' : 'Alm')), R], ['lake.depth', 'Mean depth of the lake', exampleSeries([3.1, 3, 2.8, 1.9, 1.1, 0.6, 0, 0, 0]), 'm', null, 'Landscape model, run 2', 'Ceder', P],
      ['lake.runoff', 'Runoff to the lake', 0.18, 'm/yr', ['norm', 0.12, 0.24], 'Site report 9', 'Ceder', OK], ['fish.intake', 'Fish eaten in a year', 24, 'kg/yr', null, 'Dose report 2', 'Ceder', P],
    ],
  };
  const raw = [['FLOW.run1', 'Flows of the base case', 1, '-', null, 'Delivery of run 1', 'Berg', OK]];
  return { nearfield, dry: geometry(true), biosphere, raw };
}
/* The export of an input set: a line for each value, with where it was read from. */
function exampleExport(sources, extra) {
  const head = ['id', 'time', 'value', 'unit', 'type', 'mean', 'std', 'gm', 'gsd', 'min', 'max', 'linked_file', 'file', 'sheet', 'row'], out = [head];
  for (const { file, linkedFile, sheet, rows: list, change = {}, move = {} } of sources) {
    let shown = 0;
    list.slice(1).forEach((r, k) => {
      const [id, , , t, v, unit, type, gm, gsd, min, max] = r;
      out.push([`${sheet}.${id}`, t == null ? null : t + (move[id] || 0), change[id] !== undefined && !shown++ ? change[id] : v, unit, type, null, null, gm, gsd, min, max, linkedFile, file, sheet, k + 2]);
    });
  }
  return [...out, ...extra];
}
function exampleFiles() {
  const b = exampleBooks(), src = (path) => `/data/example/excel/${path}`;
  const near = exampleRows(b.nearfield), dry = exampleRows(b.dry), soil = exampleRows(b.biosphere.soil), water = exampleRows(b.biosphere.water), raw = exampleRows(b.raw);
  const bio = [{ file: src('base_case/biosphere.xlsx'), linkedFile: 'biosphere_v2.h5', sheet: 'soil', rows: soil }, { file: src('base_case/biosphere.xlsx'), linkedFile: 'biosphere_v2.h5', sheet: 'water', rows: water }];
  const delivery = (run) => EXAMPLE_TIMES.map((t, k) => [`flow.wall_${k + 1}`, null, Number((0.02 * (k + 1)).toPrecision(3)), 'm3/yr', 'raw', null, null, null, null, null, null, `${run}_v1.h5`, `/data/example/raw/FLOW/${run}.csv`, null, null]);
  const overridden = new Set(b.dry.map(([id]) => id)), rest = [EXAMPLE_HEAD, ...near.slice(1).filter((r) => !overridden.has(r[0]))];
  const texts = {
    'config/link.toml': "info = 'which data files each input set is built from'\n[base]\n    files = ['nearfield', 'biosphere', 'run1']\n[dry]\n    init_file = 'base'\n    skip = ['run1']\n    add = ['nearfield_dry', 'run2']\n",
    'config/data.toml': "[nearfield]\n    path = 'base_case'\n[biosphere]\n    path = 'base_case'\n[nearfield_dry]\n    path = 'dry'\n[run1]\n    path = 'flow'\n    raw_path = 'FLOW'\n[run2]\n    path = 'flow'\n    raw_path = 'FLOW'\n",
    'config/CC01.toml': "info = 'The base case: the vault and the silo with the flows of run 1.'\nrepositories = ['vault', 'silo']\nradionuclides = ['C-14', 'Cl-36', 'Ni-59', 'Cs-135', 'Ra-226', 'U-238']\nparameter_files = 'base.h5'\nn_iter = 1000\n[solver]\nt_end = 100000\ntolerance = 1e-6\n",
    'config/CC02.toml': "info = 'A drier climate, with a tenth of the <b>water flow</b>.'\nrepositories = ['vault', 'silo']\nradionuclides = ['C-14', 'Cl-36', 'Ni-59', 'Cs-135', 'Ra-226', 'U-238']\nparameter_files = 'dry.h5'\nn_iter = 1000\n[solver]\nt_end = 100000\ntolerance = 1e-6\n",
    'config/CC03.toml': "info = 'The base case for the silo alone, with fewer realisations.'\nrepositories = ['silo']\nradionuclides = ['C-14', 'Ni-59']\nparameter_files = 'base.h5'\nbase_cc = 'CC01'\nn_iter = 200\n[solver]\nt_end = 100000\ntolerance = 1e-8\n",
  };
  const books = {
    'excel/base_case/nearfield.xlsx': { nearfield: near }, 'excel/base_case/biosphere.xlsx': { soil, water }, 'excel/dry/nearfield_dry.xlsx': { nearfield: dry }, 'excel/deliveries.xlsx': { deliveries: raw },
    'excel/notes.xlsx': { 'Read me': [['Topic', 'Text'], ['Invented', 'This folder is made up: nothing in it is anybody’s data.']] },
    'qc/base.xlsx': { Data: exampleExport([{ file: src('base_case/nearfield.xlsx'), linkedFile: 'nearfield_v4.h5', sheet: 'nearfield', rows: near }, ...bio], delivery('run1')) },
    /* Made before two of the values were changed, and with the flow moved by five hundred years. */
    'qc/dry.xlsx': { Data: exampleExport([{ file: src('base_case/nearfield.xlsx'), linkedFile: 'nearfield_v4.h5', sheet: 'nearfield', rows: rest, change: { 'concrete.Kd.Ni': 0.03 } }, { file: src('dry/nearfield_dry.xlsx'), linkedFile: 'nearfield_dry_v1.h5', sheet: 'nearfield', rows: dry, change: { 'vault.concrete.De': 2e-12 }, move: { 'vault.flow': 500 } }, ...bio], delivery('run2')) },
  };
  const got = nothingYet(), when = Date.UTC(2026, 0, 15, 9), put = (list, data, path) => list.push(item(new File([data], nameOf(path), { lastModified: when }), `${EXAMPLE}/${path}`));
  for (const [path, sheets] of Object.entries(books)) put(got.list, bookOf(sheets), path);
  for (const [path, text] of Object.entries(texts)) put(got.tomls, text, path);
  got.roots = [{ name: EXAMPLE, folder: true, handle: null, entry: null, example: true }];
  got.example = true;
  return got;
}
/* The review as it could have stood one and two months ago: fewer approved, one value another. */
function exampleStates() {
  const back = (days, less) => baselineOf(model.params.map((e, k) => {
    const f = { ...factsOf(e) };
    if (f.approved && (k * 7) % 10 < less) { const label = (k * 3) % 5 < 2 ? 'In review' : 'Preliminary'; Object.assign(f, { labels: [label], status: label, approved: false }); }
    if (e.id === 'silo.height') Object.assign(f, { points: [['', 48]], labels: ['OK-UPSAR'], status: 'OK-UPSAR', approved: true });
    if (e.id === 'silo.flow') f.points = f.points.map(([t, v]) => [t, t >= 5000 ? Number((v * 0.8).toPrecision(3)) : v]);
    return f;
  }), { name: `Example, ${days} days ago`, saved: new Date(Date.now() - days * 86400000) });
  snapshots = [back(60, 8), back(28, 4)];
  snapshot = snapshots[1];
}
const isExample = () => places.has(EXAMPLE) && !!places.get(EXAMPLE).example;
function openExample() {
  enqueue(async () => exampleFiles());
  queue = queue.then(() => {
    if (!model || !isExample()) return;
    exampleStates();
    rerender();
    showStatus('This is an invented example. Clear all takes it away, and so does adding files of your own.');
  });
}

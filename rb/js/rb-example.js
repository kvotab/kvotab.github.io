/* ==========================================================================
   RB EXAMPLE - two made-up runs to try the page with

   Nothing here is anybody's data. The numbers are worked out by the few
   lines below, from pulses that rise and die away, and the files say so
   themselves. They have what the page has a use for: doses over time with
   the realisations of each, releases, parameters with a distribution,
   measurements down a borehole, a matrix -- and a second run that is almost
   the first, for the trees put together and for the comparison.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

const EXAMPLE_FILES = [
  { name: 'example-1.h5', detail: 'Doses and releases over time with 40 realisations, parameters, measurements in a borehole' },
  { name: 'example-2.h5', detail: 'Another run of the same, with a slower release: to put the two trees together, or compare the files' },
];

const EXAMPLE_NOTE = 'Made-up numbers to try the Data Browser with. They describe nothing real.';

/** Name, greatest dose rate (Sv/year), when it is reached (years), and how fast it rises and dies away (powers of the time). */
const EXAMPLE_NUCLIDES = [
  ['C-14', 2e-7, 3e3, 2.2, 1.6],
  ['Cl-36', 6e-8, 2e4, 1.5, 0.8],
  ['I-129', 5e-8, 3e4, 1.4, 0.5],
  ['Mo-93', 9e-8, 8e3, 2.8, 2.1],
  ['Ni-59', 3e-8, 6e4, 2.5, 1.2],
  ['Ra-226', 1.5e-7, 2e5, 2.0, 0.7],
  ['Se-79', 2.5e-8, 1e5, 1.8, 1.0],
];

/** Numbers from 0 to 1 that look drawn by chance, the same each time from one seed (mulberry32). */
function exampleChance(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, normal: () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()) };
}

/**
 * One of the made-up runs, as the bytes of an HDF5 file.
 *
 * @param {string} name - Of EXAMPLE_FILES
 * @returns {Promise<ArrayBuffer>}
 */
async function exampleBytes(name) {
  await waitForH5Wasm();
  const { FS, File } = window.h5wasm;
  const second = name === EXAMPLE_FILES[1].name;
  const chance = exampleChance(17);
  const TIMES = 90;
  const RUNS = 40;
  const time = Float64Array.from({ length: TIMES }, (_, i) => Number((10 ** (1 + 5 * i / (TIMES - 1))).toPrecision(4)));
  const pulse = (t, height, at, rise, fall) => 2 * height / ((at / t) ** rise + (t / at) ** fall);
  // The second run: a slower release, and one nuclide for another
  const nuclides = EXAMPLE_NUCLIDES.filter(([nuclide]) => nuclide !== (second ? 'Ni-59' : 'Mo-93'))
    .map(([nuclide, height, at, rise, fall]) => [nuclide, height * (second ? 0.5 : 1), at * (second ? 1.8 : 1), rise, fall]);

  const path = `/example_${Date.now()}_${Math.random().toString(36).slice(2, 11)}.h5`;
  const f = new File(path, 'w');
  try {
    const put = (into, at, data, attrs = {}, shape = [data.length]) => {
      rbSetAttrs(into.create_dataset({ name: at, data, shape, dtype: '<d' }), attrs);
    };
    rbSetAttrs(f, { title: `Example, run ${second ? 2 : 1}`, description: EXAMPLE_NOTE, n_iter: RUNS });
    put(f, 'time', time, { unit: 'years' });

    const series = { time_dependent: 1, IndexLists: ['Radionuclides'] };
    const dose = f.create_group('dose');
    for (const [object, share, later] of [['lake', 1, 1], ['mire', 0.4, 1.5]]) {
      const group = dose.create_group(object);
      rbSetAttrs(group, { ...series, unit: 'Sv/year', information: `Dose rate from the ${object}` });
      for (const [nuclide, height, at, rise, fall] of nuclides) {
        const values = new Float64Array(TIMES * RUNS);
        for (let run = 0; run < RUNS; run++) {
          const own = height * share * Math.exp(0.6 * chance.normal());
          const when = at * later * Math.exp(0.3 * chance.normal());
          for (let i = 0; i < TIMES; i++) values[i * RUNS + run] = pulse(time[i], own, when, rise, fall);
        }
        put(group, nuclide, values, { unit: 'Sv/year', probabilistic: 1 }, [TIMES, RUNS]);
      }
    }
    const release = f.create_group('release').create_group('rock');
    rbSetAttrs(release, { ...series, unit: 'Bq/year', information: 'Release from the rock' });
    for (const [nuclide, height, at, rise, fall] of nuclides) {
      put(release, nuclide, time.map(t => pulse(t, height * 4e12, at * 0.7, rise, fall)), { unit: 'Bq/year' });
    }

    const parameters = f.create_group('parameters');
    const drawn = (at, value, unit, pdf) => rbSetAttrs(
      parameters.create_dataset({ name: at, data: Float64Array.of(value), shape: [1], dtype: '<d' }), { unit, pdf: JSON.stringify(pdf) });
    drawn('sorption', second ? 0.2 : 0.08, 'm3/kg', { type: 'logn', gm: second ? 0.2 : 0.08, gsd: 2.2 });
    drawn('porosity', 0.35, 'm3/m3', { type: 'triang', a: 0.2, b: 0.5, m: 0.35 });
    drawn('flow', 0.004, 'm/year', { type: 'logu', a: 0.001, b: 0.02 });

    const borehole = f.create_group('borehole');
    rbSetAttrs(borehole, { information: 'Measurements down a borehole, by depth: X axis, over the chart of one of them, sets it against the depth' });
    const depth = Float64Array.from({ length: 80 }, (_, i) => 5 + 10 * i);
    put(borehole, 'depth', depth, { unit: 'm' });
    put(borehole, 'salinity', depth.map(d => 0.2 + 12 / (1 + Math.exp((420 - d) / 60)) + 0.25 * chance.normal()), { unit: 'g/l' });
    put(borehole, 'temperature', depth.map(d => 6.5 + 0.0145 * d + 0.08 * chance.normal()), { unit: 'degrees C' });
    const [rows, columns] = [48, 72];
    put(borehole, 'wall', Float64Array.from({ length: rows * columns }, (_, k) => {
      const [x, y] = [(k % columns) / columns, Math.floor(k / columns) / rows];
      return Math.exp(-(((y - 0.3 - 0.35 * x) / 0.05) ** 2)) + 0.6 * Math.exp(-(((y - 0.85 + 0.25 * x) / 0.08) ** 2)) + 0.08 * chance.next();
    }), { information: 'A matrix: two fractures across the wall' }, [rows, columns]);
  } finally {
    f.close();
  }
  try {
    return FS.readFile(path).slice().buffer;
  } finally {
    FS.unlink(path);
  }
}

/** Open one of the made-up runs. */
async function openMadeFile(name, context) {
  await ingestHdf5Buffer(name, await exampleBytes(name), context);
  fileCameFrom({ name, as: name, made: true }, [name]);
}

/**
 * Open the made-up runs, with a chart of the first to begin with.
 *
 * @param {string[]} [names]
 * @returns {Promise<void>}
 */
async function openExample(names = EXAMPLE_FILES.map(({ name }) => name)) {
  const before = selectionNow();
  setFileLoadProgress(null, 'Making the example…');
  try {
    for (const name of names) await openMadeFile(name, 'openExample');
    await showOpenedFiles();
  } catch (err) {
    hideFileLoadTicker();
    reportFailure('openExample', err, { userMessage: 'The example could not be made.' });
    return;
  }
  if (!nothingChosenSince(before)) return;
  putSelection({ mode: 'group', items: [{ path: '/dose/lake', fileKey: isIntersectMode() || isUnionMode() ? null : names[0] }] });
  await revealSelection();
}

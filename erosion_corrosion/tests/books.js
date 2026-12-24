/* Workbooks of results, for the tests: a run of the page's own engine, laid
   out as the Python port, the Excel model and the page of 2026-10 do it. The
   labels are theirs. Each gives the sheets as [[name, rows], ...], which
   workbook() of zip.js makes a file of. */
'use strict';

const YEAR = 31536000;
const yes = (x) => (x ? 'TRUE' : 'FALSE');
const text = (v) => (typeof v === 'boolean' ? yes(v) : v);
/** A time or a count that there is none of is 1E+99 in both models. */
const num = (x) => (x === null || Number.isNaN(x) || x === Infinity ? 1e99 : x);
const lim = (run) => run.kase.params.tFailFilteringLim.toLocaleString('en');

/** The settings by the labels that both models print them with, [label of the port, label of the Excel model, key]. */
const BASIC = [
  ['FPC filtering', 'FPC filtering?', 'fpcFiltering'], ['EFPC filtering', 'EFPC filtering?', 'efpcFiltering'], ['Number of EFPC holes', 'Number of EFPC holes?', 'efpcNumber'],
  ['Fracture length filtering', 'Fracture length filtering?', 'fracLenFiltering'], ['Fracture length filtering limit [m]', 'Fracture length filtering limit [m]', 'fracLenFilteringLim'],
  ['Fail time filtering', 'Fail time filtering?', 'tFailFiltering'], ['tFail filtering limit [years]', 'tFail filtering limit [years]', 'tFailFilteringLim'],
  ['OKFlag filtering', 'OKFlag filtering?', 'okFlagFiltering'], ['Filtering of high inflow holes', 'Filtering of high inflow holes?', 'highFlowFiltering'],
  ['Filtering of holes with high Darcy flow', 'Filtering of holes with high Darcy flow?', 'highDarcyFiltering'], ['Darcy flow filter limit [m/yr]', 'Darcy flow filter limit [m/yr]', 'darcyFilterLim'],
  ['Transmissivity filtering', 'Transmissivity filtering?', 'transFiltering'], ['T filter limit [m2/s]', 'T filter limit [m2/s]', 'transFilteringLim'],
  ['Minimum fracture length for transmissivity filtering [m]', 'Minimum fracture length for transmissivity filtering [m]?', 'minFlenT'],
  ['Pessimistic fracture aperture', 'Pessimistic fracture aperture?', 'pessAperture'], ['Initial advection', 'Initial advection?', 'initialAdvection'],
  ['Flow averaging', 'Flow averaging?', 'averageFlow'], ['Averaging factor', 'Averaging factor', 'averageFlowFactor'],
  ['Pessimistic corrosion geometry', 'Pessimistic corrosion geometry?', 'pessCorrGeo'], ['Buffer Model', 'Buffer Model (OldKTH, NewKTH, Sediment)?', 'buffModel'],
  ['Force RRSS to rDepHole + 5 cm', 'Force RRSS to rDepHole + 5 cm?', 'forceRrss'], ['Use effective DRcIon over temperate and glacial', 'Use effective DRcIon over temperate and glacial?', 'effectiveDR'],
];
/** The rest of them by the names the Excel model has for them, with what its value is of ours. */
const NAMED = [
  ['AdvConst [kg/(m·yr)]', 'advConst'], ['MBuffAdv [kg]', 'mBuffAdv'], ['ftDilute [-]', 'fTDilute'], ['rCan', 'rCan'], ['rDepHole', 'rDepHole'], ['DWater', 'dWater'], ['w', 'w'], ['dCan', 'dCan'],
  ['FlowConcFact', 'flowConcFact'], ['fHS', 'fHS'], ['MoMassCu', 'moMassCu'], ['RhoCu', 'rhoCu'], ['BufferConcentrationFactor', 'bufferConcFact'], ['FixedSulphideConcentration', 'fixedSulphideConc'],
  ['WZone', 'wZone'], ['Dp', 'dP', YEAR], ['LZone', 'lZone'], ['epsZone', 'epsZone'], ['DZone', 'dZone'], ['DeSulphide', 'dSulphide', YEAR],
  ['cion', 'cIon'], ['Di', 'dI'], ['Phi_i', 'phiI'], ['Phi_R', 'phiR'], ['Rho_s', 'rhoS'], ['magg', 'muAgg'], ['ragg', 'rhoAgg'], ['rw', 'rhoW'], ['g', 'g'], ['J_Exp', 'jExp'], ['alpha', 'alphaDeg', Math.PI / 180],
  ['Fraction of dilute conditions with temperate', 'fracTemp'], ['Fraction of dilute conditions with glacial', 'fracGlac'], ['cIon temperate', 'cIonTemp'], ['cIon glacial', 'cIonGlac'],
];

/**
 * As the port writes them.
 * @param {object} [o]
 *   parameters  the sheet of all settings, which the later versions have
 *   more        rows put to its settings: [name, value]
 *   path        what stands before the name of a hydro file
 *   ids         the port's own numbers for holes, by their IDs
 */
function python(run, { parameters = true, more = [], path = '', ids = (id) => id } = {}) {
  const p = run.kase.params;
  const L = lim(run);
  const series = run.sulphide.name;
  const from = (run.kase.hs.table === 'file' && run.kase.hs.file.from) || 'Sulphide.xlsx';
  const head = [['Parameter', 'Value'], ['Hydro data file', path + run.names[0]], ['Sulfide data file', `X:\\chemistry\\${from}`], ['Sulfide distribution', series]];
  const out = [['Case Settings', [...head, ...BASIC.map(([label, , key]) => [label, text(p[key])]), ...(parameters ? [] : more)]]];
  out.push(['Failure Data', [['Index', 'ID', 'DFN', 'tFail', 'F', 'tw', 'q', '', 'Parameter', 'Value'],
    ...run.out.table.map((r, i) => [r.index, ids(r.id), r.dfn, r.tFail, r.f, r.tw, r.q, ...(i ? [] : ['', 'Hydro data file', run.names[0]])])]]);
  if (parameters) {
    const known = run.model.PARAMS.filter((d) => /^[a-z]\w*$/.test(d.py)).map((d) => [d.py, text(p[d.key]), `[${d.unit || '-'}]`, d.desc || '']);
    out.push(['Parameters', [['Run Date and Time', '2026-01-02 03:04:05'], ['Parameter', 'Value', '[Unit]', 'Description'], ['Case settings'], ['hs_file_name', `X:\\chemistry\\${from}`, '[String]'], ['hydro_file_name', path + run.names[0], '[String]'],
      ['hs_tab_name', 'HS_CDF', '[String]'], ['hs_series_name', series, '[String]'], ...known, ['x0', 12.5, '[m]'], ...more]]);
  }
  run.out.results.forEach(({ key }, j) => out.push([`Out r${j + 1}`, [
    ['Parameter', 'Value'], ['Hydro data file', path + run.names[j]], ['Sulfide distribution', series],
    [`Mean number of failed canisters at ${L} years post-closure`, key.meanFailed], [`Mean number of failed canisters at ${L} years post-closure, corrected`, key.meanFailedCorrected],
    [`Number of failed canisters at ${L} years post-closure for highest sulphide concentration`, key.nFailedHighestHs], ['Mean number of failed canisters at 100,000 years post-closure, corrected', key.meanFailed1e5Corrected],
    ['Earliest failure time', num(key.earliestFailure)], ['Total number of positions', key.nTot], ['Number of rejected positions', key.nReject],
    [`Number of advective positions at ${L} years post-closure`, key.nAdvAtLim], ['Number of advective positions at 100,000 years post-closure', key.nAdv1e5], ['Earliest advective time', num(key.earliestAdvection)], ['Any edge positions?', key.anyEdge ? 'yes' : 'no'],
  ]]));
  return out;
}

/** As the Excel model does it: a sheet a realisation, its failure table to the left and all else beside it. `other(j)` gives a realisation's parameters where they are not the run's. */
function excel(run, { other = () => run.kase.params, book = '' } = {}) {
  const L = lim(run);
  const sheets = run.out.results.map(({ key }, j) => {
    const p = other(j);
    const side = [
      [], ['Additional output data'], [`Mean number of failed canisters at ${L} years`, key.meanFailed], [`Mean number of failed canisters at ${L} years, corrected`, key.meanFailedCorrected],
      [`Number of failed canisters at ${L} years for highest sulphide concentration`, key.nFailedHighestHs], ['Mean number of failed canisters at 100,000 years, corrected', key.meanFailed1e5Corrected],
      ['Earliest failure time [y]', num(key.earliestFailure)], ['Total number of positions', key.nTot], ['Number of rejected positions', key.nReject], [`Number of advective positions at ${L} years`, key.nAdvAtLim],
      ['Number of advective positions at 100,000 years', key.nAdv1e5], ['Earliest advective time [y]', num(key.earliestAdvection)], ['Any edge positions?', key.anyEdge ? 'Yes' : 'No'], [], ['Date and time', 44000.5], [], ['Basic case settings'],
      ['Model file name?', 'ErosionCorrosionModel.xlsm'], ['Hydro data (file and) worksheet name?', book ? `[${run.names[j]}]${book}` : run.names[j]], ['HSTabName (HSForsmark, HSLaxemar, HSGeneric or HSTest)', run.sulphide.name],
      ['Multiple case mode?', 'FALSE'], ...BASIC.map(([, label, k]) => [label, text(p[k])]), [], ['Data for the models'], ...NAMED.map(([label, k, factor = 1]) => [label, p[k] * factor, 'What it is']), ['SecpYr', YEAR, 'Seconds per year'],
      ['qLim', key.qLim, 'Worked out from the others'],
    ];
    const left = [['Input to transport calculations'], ['', '', '', 'F', 'tw', 'q'], ['Index', 'IDProb', 'tFailProb', 'FProb', 'twProb', 'qProb'], ...run.out.table.filter((r) => r.dfn === j + 1).map((r) => [r.index, r.id, r.tFail, r.f, r.tw, r.q]), [99, '#N/A', 1e99, '#N/A', '#N/A', '#N/A']];
    const rows = Array.from({ length: Math.max(left.length, side.length) }, (_, i) => { const a = left[i] || []; return [...a, ...Array(7 - a.length).fill(''), ...(side[i] || [])]; });
    return [`Blad${j + 5}`, rows];
  });
  // a sheet that puts them together, with the same title and no outputs of its own, and one without the title
  return [['Output Results', [['Hydro data'], ['Results']]], ['Sum', [['Input to transport calculations', '', '', '', '', '', '', '', 'NRej', '', 7]]],
    ['Compare', [['Case 1', '', '', '', '', '', '', 'Total number of positions', 6916]]], ...sheets];
}

/** As this page did it at first. */
function before(run) {
  const { results, summary, table } = run.out;
  const L = lim(run);
  const cell = (x) => (x === null || Number.isNaN(x) ? '' : typeof x === 'boolean' ? (x ? 'yes' : 'no') : x);
  const ROWS = [['meanFailed', `Mean number of failed canisters at ${L} years`], ['meanFailedCorrected', `Mean number of failed canisters at ${L} years, corrected`], ['nFailedHighestHs', `Failed canisters at ${L} years at the highest sulphide concentration`],
    ['meanFailed1e5Corrected', 'Mean number of failed canisters at 100,000 years, corrected'], ['earliestFailure', 'Earliest failure time (years)'], ['nTot', 'Total number of positions'], ['nReject', 'Rejected positions'],
    ['nAdvAtLim', `Advective positions at ${L} years`], ['nAdv1e5', 'Advective positions at 100,000 years'], ['earliestAdvection', 'Earliest advective time (years)'], ['hsMax', 'Highest sulphide concentration (M)']];
  return [
    ['Case Settings', [['Parameter', 'Value', 'Unit', 'Workbook name', 'Python name', 'Default', 'Description'], ['Hydro data', run.names.join('; ')], ['Sulphide distribution', run.kase.hs.table, '', 'HSTabName'],
      ...run.model.PARAMS.map((d) => [d.label, run.kase.params[d.key], d.unit || '', d.xl || '', d.py || '', d.def])]],
    ['Key Outputs', [['Quantity', ...results.map((_, j) => `r${j + 1}`), ...(results.length > 1 ? ['min', 'mean', 'max'] : [])],
      ...ROWS.map(([k, label]) => [label, ...results.map((r) => cell(r.key[k])), ...(results.length > 1 ? ['min', 'mean', 'max'].map((w) => (summary[k] ? cell(summary[k][w]) : '')) : [])])]],
    ['Failure Data', [['Index', 'Realisation', 'IDProb', 'tFailProb', 'FProb', 'twProb', 'qProb'], ...table.map((r) => [r.index, r.dfn, r.id, r.tFail, cell(r.f), cell(r.tw), r.q])]],
    ['HSData', [['[HS-] (mol/L), descending'], ...Array.from(results[0].hs, (x) => [x])]],
  ];
}

module.exports = { python, excel, before };

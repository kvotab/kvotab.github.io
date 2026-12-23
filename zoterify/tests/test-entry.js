#!/usr/bin/env node
/* zoterify-entry.js: a reference-list entry taken apart, and the file made of it.

   Entries written out here, in the forms real lists have, each with the
   parts it must give; then the CSL-JSON that Zotero imports.

       node zoterify/tests/test-entry.js

   How often real entries are read right was measured against a library and
   is described in README.md.

   Exit status is 0 when every check passes. */
'use strict';

const E = require('../js/zoterify-entry.js');

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a !== b) failures.push(`${label}\n     got  ${a}\n     want ${b}`);
}
/** An entry's parts, its authors written "Family, Given". */
function parts(text, abbrev) {
  const e = E.read(text, abbrev);
  if (!e) return null;
  const who = (list) => list.map((n) => (n.literal ? n.literal : `${n.family}, ${n.given}`));
  const out = Object.assign({}, e, { authors: who(e.authors) });
  if (e.editors) out.editors = who(e.editors);
  if (!out.letter) delete out.letter;
  return out;
}

const SKB = 'Svensk Kärnbränslehantering AB';
const CASES = [
  ['a report of SKB\'s, with a title of two sentences',
    'Öhman J, Follin S, Odén M, 2014. SR-PSU Hydrogeological modelling. TD11 – Temperate climate conditions. SKB P-14-04, Svensk Kärnbränslehantering AB.',
    { authors: ['Öhman, J.', 'Follin, S.', 'Odén, M.'], year: '2014', type: 'report', title: 'SR-PSU Hydrogeological modelling. TD11 – Temperate climate conditions', number: 'SKB P-14-04', publisher: SKB }],
  ['... a memo, with its version, in Swedish',
    'Smith J, Berg K-E, 2018b. Uppdaterad analys. SKBdoc 1686798 ver 1.0, Svensk Kärnbränslehantering AB. (In Swedish.)',
    { authors: ['Smith, J.', 'Berg, K.-E.'], year: '2018', letter: 'b', type: 'report', title: 'Uppdaterad analys', number: 'SKBdoc 1686798 ver 1.0', publisher: SKB }],
  ['... an old one of KBS', 'Bergman R, Evans S, 1979. Dose from groundwater-borne elements. KBS TR 100, Svensk Kärnbränsleförsörjning AB.',
    { authors: ['Bergman, R.', 'Evans, S.'], year: '1979', type: 'report', title: 'Dose from groundwater-borne elements', number: 'KBS TR 100', publisher: 'Svensk Kärnbränsleförsörjning AB' }],
  ['... its title about another report', 'Smith J, 2012. Comments on SKB TR-11-01. SKB R-12-05, Svensk Kärnbränslehantering AB.',
    { authors: ['Smith, J.'], year: '2012', type: 'report', title: 'Comments on SKB TR-11-01', number: 'SKB R-12-05', publisher: SKB }],
  ['... with nothing after its number', 'Smith J, 2012. Clay in rock. SKB R-12-05.', { authors: ['Smith, J.'], year: '2012', type: 'report', title: 'Clay in rock', number: 'SKB R-12-05', publisher: SKB }],
  ['entered under its number, with the year after it', 'SKB R-08-130. SKB 2008. Safety analysis SFR 1. Long-term safety. Svensk Kärnbränslehantering AB.',
    { authors: ['SKB'], year: '2008', type: 'report', title: 'Safety analysis SFR 1. Long-term safety', number: 'SKB R-08-130', publisher: SKB }],
  ['... with the year only in the number', 'SKB R-09-20. Site descriptive modelling. Svensk Kärnbränslehantering AB.',
    { authors: ['SKB'], year: '2009', type: 'report', title: 'Site descriptive modelling', number: 'SKB R-09-20', publisher: SKB }],
  ['... without a year', 'SKBdoc 1256019 ver 1.0, Hydrogeological model data and results – Forsmark.',
    { authors: ['SKB'], year: '', type: 'report', title: 'Hydrogeological model data and results – Forsmark', number: 'SKBdoc 1256019 ver 1.0', publisher: SKB }],
  ['with its number before the title', 'Lind M, 2024. R-24-07 Baseline Forsmark - Geology. Updating of models, Stockholm: Svensk Kärnbränslehantering AB.',
    { authors: ['Lind, M.'], year: '2024', type: 'report', title: 'Baseline Forsmark - Geology. Updating of models', number: 'R-24-07', publisher: SKB, place: 'Stockholm' }],
  ['a report of another organisation', 'Holm L, Berg K, 2021. Modeling permafrost evolution for the next 120 000 years. Posiva Working Report 2021-14, Posiva Oy, Finland.',
    { authors: ['Holm, L.', 'Berg, K.'], year: '2021', type: 'report', title: 'Modeling permafrost evolution for the next 120 000 years', number: 'Posiva Working Report 2021-14', publisher: 'Posiva Oy, Finland' }],
  ['... with the place before the publisher', 'Bernard, S.R., Struxness, E.G., 1957. A study of excretion. An Interim Report. ORNL 2304. Tennessee: Oak Ridge National Laboratory.',
    { authors: ['Bernard, S. R.', 'Struxness, E. G.'], year: '1957', type: 'report', title: 'A study of excretion. An Interim Report', number: 'ORNL 2304', publisher: 'Oak Ridge National Laboratory', place: 'Tennessee' }],
  ['under an abbreviated name: by the one who published it',
    'Data report, 2010. Data report for the safety assessment SR-Site. SKB TR-10-52, Svensk Kärnbränslehantering AB.',
    { authors: ['SKB'], year: '2010', type: 'report', title: 'Data report for the safety assessment SR-Site', number: 'SKB TR-10-52', publisher: SKB }, 'Data report'],
  ['an article', 'Elmgren R, 1989. Man’s impact on the ecosystem of the Baltic Sea: Energy flows today and at the turn of the century. Ambio 18, 326–332.',
    { authors: ['Elmgren, R.'], year: '1989', type: 'article', title: 'Man’s impact on the ecosystem of the Baltic Sea: Energy flows today and at the turn of the century', container: 'Ambio', volume: '18', pages: '326–332' }],
  ['... with full stops in the title and in the journal', 'Donoghue, J.K., Dyson, E.D., Hislop, J.S., et al., 1972. Human exposure to natural uranium. A case history and some results. Br. J. Ind. Med. 29(1). 81–89.',
    { authors: ['Donoghue, J. K.', 'Dyson, E. D.', 'Hislop, J. S.'], year: '1972', type: 'article', title: 'Human exposure to natural uranium. A case history and some results', container: 'Br. J. Ind. Med.', volume: '29', issue: '1', pages: '81–89' }],
  ['... by APA', 'Pintado, X., Ledesma, A., & Lloret, A. (2002). Backanalysis of bentonite properties from laboratory tests. Engineering Geology, 64(2-3), 91-115. https://doi.org/10.1016/S0013-7952(01)00110-7',
    { authors: ['Pintado, X.', 'Ledesma, A.', 'Lloret, A.'], year: '2002', type: 'article', title: 'Backanalysis of bentonite properties from laboratory tests', container: 'Engineering Geology', volume: '64', issue: '2-3', pages: '91-115', doi: '10.1016/S0013-7952(01)00110-7' }],
  ['... a journal in small letters, told by the pages', 'Lind M, 2012. Long-term evidence of saturation. Engineering geology, 149, 57-69.',
    { authors: ['Lind, M.'], year: '2012', type: 'article', title: 'Long-term evidence of saturation', container: 'Engineering geology', volume: '149', pages: '57-69' }],
  ['... a title that is a question, and "The U.S." in it', 'Lind M, 2012. What does the U.S. Registry say? Health Phys. 22(6) 621–626.',
    { authors: ['Lind, M.'], year: '2012', type: 'article', title: 'What does the U.S. Registry say?', container: 'Health Phys.', volume: '22', issue: '6', pages: '621–626' }],
  ['... two sentences and a journal of one word', 'Lind M, 2012. Clay in rock. Some notes on it. Ambio 18, 3–4.',
    { authors: ['Lind, M.'], year: '2012', type: 'article', title: 'Clay in rock. Some notes on it', container: 'Ambio', volume: '18', pages: '3–4' }],
  ['a chapter', 'Durbin, P.W., 1972. Plutonium in humans: A new look at the old data. In: Stover BJ and Jee WSS (eds) Radiobiology of plutonium. Salt Lake City: J. W. Press, pp. 469–530.',
    { authors: ['Durbin, P. W.'], year: '1972', type: 'chapter', title: 'Plutonium in humans: A new look at the old data', container: 'Radiobiology of plutonium', publisher: 'J. W. Press', place: 'Salt Lake City', pages: '469–530', editors: ['Stover, B. J.', 'Jee, W. S. S.'] }],
  ['a paper of a meeting', 'Spencer H, 1968. Metabolism of some radioisotopes. In: Proceedings of a symposium on isotopes, Richland, 1968, pp. 489–520. Excerpta Foundation.',
    { authors: ['Spencer, H.'], year: '1968', type: 'paper', title: 'Metabolism of some radioisotopes', container: 'Proceedings of a symposium on isotopes, Richland, 1968', publisher: 'Excerpta Foundation', pages: '489–520' }],
  ['a book', 'Holzbecher E, 2007. Environmental modelling: using Matlab. Berlin: Springer.',
    { authors: ['Holzbecher, E.'], year: '2007', type: 'book', title: 'Environmental modelling: using Matlab', publisher: 'Springer', place: 'Berlin' }],
  ['by two organisations', 'NEA, OECD, 2012. The safety case in review. Paris: OECD Publishing.',
    { authors: ['NEA', 'OECD'], year: '2012', type: 'book', title: 'The safety case in review', publisher: 'OECD Publishing', place: 'Paris' }],
  ['by an organisation, with nothing to tell what it is', 'MDH Engineered Solutions Corp. (2003). Evaluation of models of salt in soil. Science and Standards Branch, Alberta Environment.',
    { authors: ['MDH Engineered Solutions Corp'], year: '2003', type: 'document', title: 'Evaluation of models of salt in soil', publisher: 'Science and Standards Branch, Alberta Environment' }],
  ['... "No. 15" in the title', 'Lind M, 2012. Results of test No. 15 in the rock. University of Lund.',
    { authors: ['Lind, M.'], year: '2012', type: 'document', title: 'Results of test No. 15 in the rock', publisher: 'University of Lund' }],
  ['numbered, with an address', '[12] van der Berg K, 2019. A page about clay. https://example.org/clay.',
    { authors: ['van der Berg, K.'], year: '2019', type: 'document', title: 'A page about clay', url: 'https://example.org/clay' }],
  ['not yet printed', 'Berg K, Holm L, 2022, in prep. Application of a model to transport in bedrock.',
    { authors: ['Berg, K.', 'Holm, L.'], year: '2022', type: 'document', title: 'Application of a model to transport in bedrock' }],
  ['a given name with an initial', 'Lloyd, Ray D., Jee, W.S.S., 1972. Americium in beagles. Health Phys. 22, 1–9.',
    { authors: ['Lloyd, Ray D.', 'Jee, W. S. S.'], year: '1972', type: 'article', title: 'Americium in beagles', container: 'Health Phys.', volume: '22', pages: '1–9' }],
];
const sorted = (o) => o && Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
for (const [label, text, want, abbrev] of CASES) check(label, sorted(parts(text, abbrev)), sorted(want));

check('no title, no item', [E.read('Smith J, 2020.'), E.read('Smith J, 2020. 12, 3–4.'), E.read('')], [null, null, null]);

check('a DOI: without what follows it, with the brackets that are its own',
  ['See https://doi.org/10.1000/xyz.12.', '(doi:10.1000/abc)', 'doi: 10.1016/S0013-7952(01)00110-7, accessed', '(doi:10.1000/abc(01).)', 'none here 10.5'].map(E.doiOf),
  ['10.1000/xyz.12', '10.1000/abc', '10.1016/S0013-7952(01)00110-7', '10.1000/abc(01)', '']);

/* ---- the file for Zotero ------------------------------------------------------ */
{
  const file = E.importFile([
    { text: 'Elmgren R, 1989. Man’s impact on the Baltic Sea. Ambio 18(2), 326–332. doi:10.1000/ambio.1' },
    { text: 'Smith J, 2020.' },
    { text: 'Data report, 2010. Data for the assessment. SKB TR-10-52, Svensk Kärnbränslehantering AB.', abbrev: 'Data report' },
    { text: 'Durbin, P.W., 1972. Plutonium in humans. In: Stover BJ (ed) Radiobiology. Berlin: Springer, pp. 469–530.' },
  ]);
  check('each entry an item of CSL-JSON, with Zotero\'s names for its parts', JSON.parse(file.json), [
    { id: 'zoterify-1', type: 'article-journal', title: 'Man’s impact on the Baltic Sea', author: [{ family: 'Elmgren', given: 'R.' }], issued: { 'date-parts': [[1989]] }, 'container-title': 'Ambio', volume: '18', issue: '2', page: '326-332', DOI: '10.1000/ambio.1' },
    { id: 'zoterify-3', type: 'report', title: 'Data for the assessment', author: [{ literal: 'SKB' }], issued: { 'date-parts': [[2010]] }, number: 'SKB TR-10-52', publisher: SKB },
    { id: 'zoterify-4', type: 'chapter', title: 'Plutonium in humans', author: [{ family: 'Durbin', given: 'P. W.' }], editor: [{ family: 'Stover', given: 'B. J.' }], issued: { 'date-parts': [[1972]] }, 'container-title': 'Radiobiology', page: '469-530', publisher: 'Springer', 'publisher-place': 'Berlin' }]);
  check('... and those without a title told', file.unread.map((e) => e.text), ['Smith J, 2020.']);
}

console.log(`${CASES.length} entries: ${checks} checks`);
if (failures.length) {
  console.log(`${failures.length} FAILED:`);
  for (const f of failures) console.log(`  ${f}`);
  process.exitCode = 1; // not process.exit(): it can cut the output short in a pipe
} else {
  console.log('all passed');
}

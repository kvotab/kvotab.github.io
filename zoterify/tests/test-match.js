#!/usr/bin/env node
/* zoterify-match.js: similarity, and what a reference is matched to.

   A small library written out here, and references as the parser returns
   them, with the result each must get -- matched, ambiguous, year,
   possible, none -- and the item.

       node zoterify/tests/test-match.js

   The thresholds themselves were calibrated on 758 references whose true
   items are known; that evaluation needs documents that are not part of
   the site and is described in README.md.

   Exit status is 0 when every check passes. */
'use strict';

const M = require('../js/zoterify-match.js');
const P = require('../js/zoterify-parse.js');

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a !== b) failures.push(`${label}\n     got  ${a}\n     want ${b}`);
}

/* ---- Jaro–Winkler, against the values in Winkler's papers ---------------- */
const jw = (a, b) => Math.round(M.jaroWinkler(a, b) * 1000) / 1000;
check('MARTHA / MARHTA', jw('MARTHA', 'MARHTA'), 0.961);
check('DWAYNE / DUANE', jw('DWAYNE', 'DUANE'), 0.84);
check('DIXON / DICKSONX', jw('DIXON', 'DICKSONX'), 0.813);
check('identical', M.jaroWinkler('smith', 'smith'), 1);
check('nothing in common', M.jaroWinkler('abc', 'xyz'), 0);
check('an organisation with and without "AB"', M.nameSimilarity('svensk karnbranslehantering ab', 'svensk karnbranslehantering'), 0.97);

/* ---- the library ------------------------------------------------------------ */
let id = 0;
const item = (key, authors, year, title, extra = {}) => Object.assign({ key, itemId: ++id, libraryId: 1, authors, editors: [], year, title, uri: `u/${key}`, csl: {} }, extra);
const LIB = [
  item('SMITH20', ['Smith'], '2020', 'Buffer erosion in dilute groundwater'),
  item('SMYTH20', ['Smyth'], '2020', 'Something else entirely'),
  item('JONES20A', ['Jones'], '2020', 'Sulphide transport in fractured rock'),
  item('JONES20B', ['Jones'], '2020', 'Copper corrosion under reducing conditions'),
  item('BROWN19', ['Brown', 'Green'], '2019', 'Groundwater flow at Forsmark'),
  item('OHMAN14', ['Öhman', 'Odén', 'Vidstrand'], '2014', 'Hydrogeological modelling of SFR'),
  item('IPCC22', ['Intergovernmental Panel on Climate Change'], '2022', 'Climate change 2022: impacts'),
  item('SKB10', ['SKB'], '2010', 'Long-term safety for the final repository'),
  item('BERG19', ['van der Berg'], '2019', 'Particles in names'),
  item('ANON', ['Anonymous'], '', 'An undated leaflet'),
  item('EDIT05', [], '2005', 'An edited volume', { editors: ['Eriksson'] }),
];
const ref = (authors, yearKey, extra = {}) => Object.assign({ authors, aliases: [], etAl: false, yearKey, letter: '', num: null, entry: null }, extra);
const result = (m, r) => { const x = m.match(r); return [x.status, x.item ? x.item.key : null, x.candidates.map((c) => c.item.key)]; };

const balanced = M.createMatcher(LIB, { level: 'balanced', yearTolerance: 1 });
check('an exact name and year', result(balanced, ref(['Smith'], '2020')), ['matched', 'SMITH20', ['SMITH20']]);
check('accents do not matter', result(balanced, ref(['Ohman'], '2014', { etAl: true })), ['matched', 'OHMAN14', ['OHMAN14']]);
check('particles do not matter', result(balanced, ref(['Berg'], '2019')), ['matched', 'BERG19', ['BERG19']]);
check('two authors', result(balanced, ref(['Brown', 'Green'], '2019')), ['matched', 'BROWN19', ['BROWN19']]);
check('one of two authors cited, or "et al." for two: offered, for it may be another work of the year', [result(balanced, ref(['Brown'], '2019')), result(balanced, ref(['Brown'], '2019', { etAl: true }))], Array(2).fill(['possible', null, ['BROWN19']]));
check('an editor stands in for authors', result(balanced, ref(['Eriksson'], '2005')), ['matched', 'EDIT05', ['EDIT05']]);
check('an acronym for an organisation', result(balanced, ref(['IPCC'], '2022')), ['matched', 'IPCC22', ['IPCC22']]);
check('an organisation with its acronym given', result(balanced, ref(['Intergovernmental Panel on Climate Change'], '2022', { aliases: ['IPCC'] })), ['matched', 'IPCC22', ['IPCC22']]);
check('two items fit: ambiguous', result(balanced, ref(['Jones'], '2020')), ['ambiguous', 'JONES20A', ['JONES20A', 'JONES20B']]);
check('... of two titles, they are not said to be one work', balanced.match(ref(['Jones'], '2020')).note || '', '');
check('the reference list entry names one: matched to it',
  result(balanced, ref(['Jones'], '2020', { entry: { authors: ['Jones'], text: 'Jones A, 2020. Copper corrosion under reducing conditions. Corrosion Science 5.' } })),
  ['matched', 'JONES20B', ['JONES20B', 'JONES20A']]);
check('... and says so', balanced.match(ref(['Jones'], '2020', { entry: { authors: ['Jones'], text: 'Jones A, 2020. Copper corrosion under reducing conditions.' } })).entryConfirmed, true);
check('a year off: offered', result(balanced, ref(['Smith'], '2021')), ['year', 'SMITH20', ['SMITH20']]);
check('two years off, with tolerance 1: looser fits, near names too', result(balanced, ref(['Smith'], '2022')), ['possible', null, ['SMITH20', 'SMYTH20']]);
check('a year off, with tolerance 0: looser fits', result(M.createMatcher(LIB, { yearTolerance: 0 }), ref(['Smith'], '2021')), ['possible', null, ['SMITH20', 'SMYTH20']]);
check('"n.d." fits an undated item', result(balanced, ref(['Anonymous'], 'nd')), ['matched', 'ANON', ['ANON']]);
check('"et al." does not fit a single author', result(balanced, ref(['Smith'], '2020', { etAl: true })), ['none', null, []]);
check('nothing near', result(balanced, ref(['Zzyzx'], '1999')), ['none', null, []]);
check('a numbered reference, through its entry',
  result(balanced, ref([], '', { num: 3, entry: { authors: ['Brown', 'Green'], yearKey: '2019', letter: '', text: '3. Brown P, Green Q. Groundwater flow at Forsmark. 2019.' } })),
  ['matched', 'BROWN19', ['BROWN19']]);
check('a numbered reference without an entry', result(balanced, ref([], '', { num: 4 })), ['none', null, []]);

// Smyth is 0.89 like Smith: a fit when lenient, not when balanced -- and
// either way Smith, the exact name, wins.
const lenient = M.createMatcher(LIB, { level: 'lenient' });
check('lenient also lets Smyth fit, but Smith is clearly best', result(lenient, ref(['Smith'], '2020')), ['matched', 'SMITH20', ['SMITH20', 'SMYTH20']]);
check('balanced does not count Smyth as a fit for Smith', result(balanced, ref(['Smith'], '2020'))[2], ['SMITH20']);
check('"Smath" (0.89 like Smith) is a fit when lenient', result(lenient, ref(['Smath'], '2020'))[0], 'ambiguous');
check('... only possible when strict', result(M.createMatcher(LIB, { level: 'strict' }), ref(['Smath'], '2020'))[0], 'possible');

/* ---- with the parser -------------------------------------------------------- */
{
  const doc = P.parseDocument([
    { text: 'Erosion (Smith, 2020; Öhman et al. 2014) and as Brown and Green (2019, p. 4) showed.', story: 'body' },
  ]);
  check('parsed references match as they should', doc.refs.map((r) => balanced.match(r)).map((x) => [x.ref.label, x.status, x.item && x.item.key]),
    [['Smith 2020', 'matched', 'SMITH20'], ['Öhman et al. 2014', 'matched', 'OHMAN14'], ['Brown & Green 2019', 'matched', 'BROWN19']]);
}

/* ---- SKB's report numbers, designations and abbreviated names ---------------- */
const SKB_ = { publisher: 'Svensk Kärnbränslehantering AB' };
const LIB2 = [
  item('SR11', ['SKB'], '2011', 'Long-term safety for the final repository for spent nuclear fuel at Forsmark', { csl: { number: 'SKB TR-11-01' } }),
  item('R1105', ['SKB'], '2011', 'Groundwater chemistry at the repository depth', { csl: Object.assign({ number: 'R-11-05' }, SKB_) }),
  item('SKBX11', ['SKB'], '2011', 'A report of 2011 entered without its number'),
  item('DATA10', ['SKB'], '2010', 'Data report for the safety assessment SR-Site', { csl: { number: 'SKB TR-10-52' } }),
  item('CLIM10', ['SKB'], '2010', 'Climate and climate-related issues for the safety assessment SR-Site'),
  item('POS12', ['Posiva'], '2012', 'Olkiluoto site description', { csl: { number: 'Posiva TR-12-01' } }),
  item('SSM0821', ['Strålsäkerhetsmyndigheten'], '2008', 'Strålsäkerhetsmyndighetens föreskrifter om säkerhet i kärntekniska anläggningar', { csl: { number: 'SSMFS 2008:21' } }),
  item('SSMFS12', ['SSMFS'], '2008', 'Föreskrifter om fysiskt skydd av kärntekniska anläggningar', { csl: { number: 'SSMFS 2008:12' } }),
  item('SKIFS95', ['SKI'], '1995', 'SKIFS 1995:1 Statens kärnkraftinspektions föreskrifter'),
  item('SKI0812', ['Smith'], '2008', 'Review of canister corrosion', { csl: { number: 'SKI Report 2008:12' } }),
  item('VALLC01', ['Vallery'], '2001', 'Clay in columns', { csl: { author: [{ family: 'Vallery', given: 'Claire' }] } }),
  item('VALLM01', ['Vallery'], '2001', 'Clay in mixtures', { csl: { author: [{ family: 'Vallery', given: 'Marc' }] } }),
  item('MEMO19', ['Andersson'], '2019', 'Buffer density after installation. SKBdoc 1175208 ver 5.0'),
];
{
  const skb = M.createMatcher(LIB2, { level: 'balanced', yearTolerance: 1 });
  const first = (text) => P.findInParagraph(text)[0].refs[0];
  const how = (r) => { const x = skb.match(r); return [x.status, x.item ? x.item.key : null, x.candidates.map((c) => c.item.key)]; };
  check('a report number names its item', how(first('(SKB TR-11-01)')), ['matched', 'SR11', ['SR11']]);
  check('... and says how', skb.match(first('(SKB TR-11-01)')).by, 'report');
  check('... in running text too', how(first('Data are given in SKB TR-11-01 here.')), ['matched', 'SR11', ['SR11']]);
  check('... without "SKB" in the field when SKB published it', how(first('(SKB R-11-05)')), ['matched', 'R1105', ['R1105']]);
  check('SKB 2011 alone could be any of three', how(first('(SKB 2011)')), ['ambiguous', 'SR11', ['SR11', 'R1105', 'SKBX11']]);
  check('a number no item has: only an item without a number is offered, not other SKB reports of 2011',
    how(first('(SKB TR-11-09)')), ['possible', null, ['SKBX11']]);
  check('... with a note saying so', skb.match(first('(SKB TR-11-09)')).note, 'No item in the library has the number TR-11-09; items by the same name and year are only offered.');
  check('... and nothing for looking a little like it: an item of another year, or of any where the number tells none',
    [how(first('(SKB TR-05-11)')), how(first('(SKBdoc 1282959)')), skb.match(first('(SKBdoc 1282959)')).note], [['none', null, []], ['none', null, []], 'No item in the library has the number SKBdoc 1282959.']);
  check('... nor one just out, which only a work in press may be', M.createMatcher([...LIB2, item('NEW', ['SKB'], String(new Date().getFullYear()), 'A report just out')], { all: true, byTitle: true }).match(first('(SKBdoc 1282959)')).candidates, []);
  check('another organisation\'s report of the same number is not SKB\'s', how(first('(SKB TR-12-01)'))[1], null);
  check('a designation names its item', how(first('(SSMFS 2008:21)')), ['matched', 'SSM0821', ['SSM0821']]);
  check('... also written "SSMFS (2008:21)"', how(first('as in SSMFS (2008:21).')), ['matched', 'SSM0821', ['SSM0821']]);
  check('another regulation of the same year is not taken for it', how(first('(SSMFS 2008:37)')), ['none', null, []]);
  check('a designation in an item\'s title', how(first('(SKIFS 1995:1)')), ['matched', 'SKIFS95', ['SKIFS95']]);
  check('"SKI 2008:12" is "SKI Report 2008:12"', how(first('(SKI 2008:12)')), ['matched', 'SKI0812', ['SKI0812']]);
  check('an SKBdoc number in a title', how(first('(SKBdoc 1175208)')), ['matched', 'MEMO19', ['MEMO19']]);
  check('two authors of one surname, told apart by initial', [how(first('Vallery C (2001) found.'))[1], how(first('Vallery M (2001) found.'))[1]], ['VALLC01', 'VALLM01']);
  check('... and without it, a choice', how(first('Vallery (2001) found.'))[0], 'ambiguous');

  const doc = P.parseDocument([
    'Rates (Data report, Section 2) and climate (Climate report), and the safety case (SKB 2011).',
    'References', 'References with abbreviated names',
    'Data report, 2010. Data report for the safety assessment SR-Site. SKB TR-10-52, Svensk Kärnbränslehantering AB.',
    'Climate report, 2010. Climate and climate-related issues for the safety assessment SR-Site. Svensk Kärnbränslehantering AB.',
    'Other references',
    'SKB, 2011. Long-term safety for the final repository for spent nuclear fuel at Forsmark. SKB TR-11-01, Svensk Kärnbränslehantering AB.',
  ].map((text) => ({ text, story: 'body' })));
  check('abbreviated names by their entry\'s report number or title; SKB 2011 by its entry\'s number',
    doc.refs.map((r) => { const x = skb.match(r); return [r.label, x.status, x.item && x.item.key, x.by || (x.entryConfirmed ? 'title' : '')]; }),
    [['Data report', 'matched', 'DATA10', 'report'], ['Climate report', 'matched', 'CLIM10', 'title'], ['SKB 2011', 'matched', 'SR11', 'report']]);

  const odd = P.parseDocument(['Chemistry (Jones 2011) was measured.', 'References',
    'Jones A, 2011. Groundwater chemistry at the repository depth. SKB R-11-05, Svensk Kärnbränslehantering AB.',
    'Brown P, 2018. Groundwater flow at Forsmark.', 'Smith J, 2020. Buffer erosion.'].map((text) => ({ text, story: 'body' })));
  const x = skb.match(odd.refs[0]);
  check('an entry\'s number is not taken for an item by other authors', [x.status, x.item && x.item.key], ['none', null]);
  check('... and the page says why', /other authors or another year/u.test(x.note || ''), true);
}

/* ---- names from the user's list ----------------------------------------------- */
{
  const lib = [...LIB2, item('ABCD2345', ['Nobody'], '2015', 'A memo found by its key', { uri: 'http://zotero.org/users/1/items/ABCD2345' })];
  const skb = M.createMatcher(lib, { level: 'balanced', yearTolerance: 1 });
  const matched = (list, texts = 'As the Data report shows.') => {
    const paras = [].concat(texts).map((text) => ({ text, story: 'body' }));
    return skb.match(P.parseDocument(paras, { names: P.readNameList(list).names }).refs[0]);
  };
  const named = (list, text) => { const x = matched(list, text); return [x.status, x.item ? x.item.key : null, x.candidates.map((c) => c.item.key), x.by || '']; };
  check('a listed name, by its report number', named('Data report: SKB TR-10-52'), ['matched', 'DATA10', ['DATA10'], 'report']);
  check('... another organisation\'s number when the list gives it', named('Data report: Posiva TR-12-01'), ['matched', 'POS12', ['POS12'], 'report']);
  check('... or gives no organisation', named('Data report: TR-12-01')[1], 'POS12');
  check('... but not when the list says it is SKB\'s', named('Data report: SKB TR-12-01'), ['none', null, [], '']);
  check('by designation', named('Data report: SSMFS 2008:21'), ['matched', 'SSM0821', ['SSM0821'], 'designation']);
  check('by item key', named('Data report: ABCD2345'), ['matched', 'ABCD2345', ['ABCD2345'], 'key']);
  check('... or the item\'s URI', named('Data report: http://zotero.org/users/1/items/ABCD2345')[1], 'ABCD2345');
  check('... not an item of another library', named('Data report: http://zotero.org/groups/9/items/ABCD2345')[0], 'none');
  check('by author and year, as a citation would be', named('Data report: SKB 2011'), ['ambiguous', 'SR11', ['SR11', 'R1105', 'SKBX11'], '']);
  check('by title words', named('Data report: climate-related issues SR-Site'), ['matched', 'CLIM10', ['CLIM10'], 'words']);
  check('in a parenthesis, with its locator', [named('Data report: SKB TR-10-52', 'Rates (Data report, Section 2).')[1], matched('Data report: SKB TR-10-52', 'Rates (Data report, Section 2).').ref.locator], ['DATA10', '2']);
  check('a number no item has: not found, and the note says what the list gave',
    [named('Data report: SKB TR-10-99')[0], matched('Data report: SKB TR-10-99').note],
    ['none', 'No item in the library has the report number TR-10-99, which your list gives for “Data report”.']);
  check('the list comes before the reference list\'s entry',
    named('Data report: SKB TR-11-01', ['As the Data report shows.', 'References with abbreviated names',
      'Data report, 2010. Data report for the safety assessment SR-Site. SKB TR-10-52, Svensk Kärnbränslehantering AB.',
      'Climate report, 2010. Climate and climate-related issues for the safety assessment SR-Site. Svensk Kärnbränslehantering AB.',
      'Other references', 'Smith J, 2020. Buffer erosion.'])[1], 'SR11');
}

/* ---- the title in the reference list (byTitle), and every candidate (all) --------- */
{
  const lib = [
    item('HURST69', ['Hurst', 'Clark', 'Brauer'], '1969', 'The skin effect in producing wells'),
    item('CHEN11', ['Chen', 'Brouwers'], '2011', 'A method for predicting the alkali concentrations in pore solution'),
    item('NILS15', ['Nilsson'], '2015', 'Bentonite swelling pressure in saline water'),
    item('NILS15B', ['Nilsson'], '2015', 'Copper corrosion by sulphide in repository groundwater'),
    item('PAQUET15', ['Paquet', 'Etherington', 'Bailey'], '2015', 'ICRP Publication 130: Occupational Intakes of Radionuclides: Part 1'),
    item('IAEA96', [], '1996', 'International basic safety standards for protection against ionizing radiation'),
    item('OHM1404', ['Öhman', 'Follin', 'Odén'], '2014', 'SR-PSU Hydrogeological modelling. TD11 – Temperate climate conditions', { csl: Object.assign({ number: 'P-14-04' }, SKB_) }),
    item('OHM1405', ['Öhman', 'Vidstrand'], '2014', 'SR-PSU Bedrock hydrogeology. TD12 – Water-supply wells in rock', { csl: Object.assign({ number: 'P-14-05' }, SKB_) }),
    item('LUND12', ['Lund'], '2012', 'Diffusion of helium through bentonite'),
    item('LUND13', ['Lund'], '2013', 'Swelling of montmorillonite under load in dilute water'),
    ...Array.from({ length: 12 }, (_, k) => item(`BERG${k}`, ['Bergman'], String(2001 + k), `Work number ${'abcdefghijkl'[k]} on the chemistry of deep groundwater`)),
    item('TWICE1', ['Holm'], '2010', 'One and the same work on copper'),
    item('TWICE2', ['Holm'], '2010', 'One and the same work on copper'),
  ];
  const wide = M.createMatcher(lib, { level: 'balanced', yearTolerance: 1, all: true, byTitle: true });
  const plain = M.createMatcher(lib, { level: 'balanced', yearTolerance: 1 });
  const list = ['References', 'Hursh J, Neuman W, Toribara T, 1969. Oral ingestion of uranium by man. Health Physics 17.', 'Chen J, Lariviere D, Timmins R, 2011. Estimation of uranium GI absorption fractions for children and adults.',
    'Nilsson M, 2015. Copper corrosion by sulphide in repository groundwater. Corrosion Science.', 'ICRP, 2015. Occupational Intakes of Radionuclides: Part 1. ICRP Publication 130.',
    'IAEA, 1996. International basic safety standards for protection against ionizing radiation. Vienna.', 'Öhman J, Follin S, Odén M, 2014. SR-PSU Hydrogeological modelling. TD11 – Temperate climate conditions. SKB P-14-04, Svensk Kärnbränslehantering AB.',
    'Öhman J, Vidstrand P, 2014. SR-PSU Bedrock hydrogeology. TD12 – Water-supply wells in rock. SKB P-14-05, Svensk Kärnbränslehantering AB.',
    'Lund A, 2011. Colloid transport in fractures of crystalline rock. Journal of Hydrology.', 'Lund A, 2013. Diffusion of helium through bentonite. Clays.', 'Holm L, 2010. One and the same work on copper.'];
  const refsIn = (text, entries = list) => P.parseDocument([text, ...entries].map((t) => ({ text: t, story: 'body' }))).refs;
  const seen = (m, text, entries) => refsIn(text, entries).map((r) => m.match(r)).map((x) => [x.status, x.item ? x.item.key : null, x.candidates.map((c) => c.item.key)]);
  const says = (text) => refsIn(text).map((r) => wide.match(r).note || '');
  check('without the option an item of another title is linked, by its name and year', seen(plain, 'Uranium (Hursh et al. 1969).'), [['matched', 'HURST69', ['HURST69']]]);
  check('with it, it is only offered; and not even that if it has two authors where the citation has "et al."', seen(wide, 'Uranium (Hursh et al. 1969; Chen et al. 2011).'), [['possible', null, ['HURST69']], ['none', null, []]]);
  check('... with a note that says why', says('Uranium (Hursh et al. 1969).'), ['The authors and the year fit an item, but the title in the reference list is another.']);
  check('... and linked where there is no entry to go by', seen(wide, 'Uranium (Hursh et al. 1969).', []), [['matched', 'HURST69', ['HURST69']]]);
  check('the right title of two still links', seen(wide, 'Corrosion (Nilsson 2015).'), [['matched', 'NILS15B', ['NILS15B', 'NILS15']]]);
  check('a work under another first name, or under none, is found by its title and offered first',
    refsIn('Doses (ICRP 2015; IAEA 1996).').map((r) => { const x = wide.match(r); return [x.status, x.candidates[0].item.key, x.candidates[0].by, x.note]; }),
    [['possible', 'PAQUET15', 'title', 'Its title in the reference list is that of an item under another name or year.'],
      ['possible', 'IAEA96', 'title', 'Its title in the reference list is that of an item under another name or year.']]);
  check('... and under another year', seen(wide, 'Helium (Lund 2013).'), [['possible', null, ['LUND12', 'LUND13']]]);
  check('items that fit loosely and have another title are near it, not offers for it',
    refsIn('Colloids (Lund 2011).').map((r) => { const x = wide.match(r); return [x.status, x.candidates.length, x.near.map((c) => c.item.key)]; }), [['none', 0, ['LUND12']]]);
  // The entries of one citation, its list otherwise of no use to it.
  const others = ['Holm L, 2010. One and the same work on copper.', 'Bergman L, 2003. Work number c on the chemistry of deep groundwater.'];
  const one = (text, ...entries) => { const x = wide.match(refsIn(text, ['References', ...entries, ...others])[0]); return [x.status, x.item ? x.item.key : null, x.candidates.map((c) => c.item.key), x.note || '']; };
  const ANOTHER = 'The authors and the year fit an item, but the title in the reference list is another.';
  check('one word of five in common is still another title', one('(Lund 2013)', 'Lund A, 2013. Filtration of dilute suspensions by crystalline rock.'), ['possible', null, ['LUND13'], ANOTHER]);
  check('... an entry of hardly a word says nothing of the title', one('(Lund 2013)', 'Lund A, 2013. In press.'), ['matched', 'LUND13', ['LUND13'], '']);
  check('several items of which none has the title: a choice that says so', one('(Nilsson 2015)', 'Nilsson M, 2015. Colloid transport in fractures of crystalline rock. Journal of Hydrology.'),
    ['ambiguous', 'NILS15', ['NILS15', 'NILS15B'], 'None of the items has the title that the reference list gives.']);
  check('a title in the library under neither the name nor the year is not offered, nor is half a title',
    [one('(Smith 1999)', 'Smith J, 1999. Diffusion of helium through bentonite. Clays.'), one('(Smith 2012)', 'Smith J, 2012. Diffusion of radon through concrete. Building Research.')], [['none', null, [], ''], ['none', null, [], '']]);
  check('what the title says and what the number says are both told', one('(Hursh et al. 1969)', 'Hursh J, Neuman W, Toribara T, 1969. Oral ingestion of uranium by man. SKB TR-69-01, Svensk Kärnbränslehantering AB.'),
    ['possible', null, ['HURST69'], `${ANOTHER} No item in the library has the number TR-69-01 that the reference list gives.`]);
  check('a citation by a number that no item has is offered the item with the title its entry gives',
    one('(SKB TR-12-30)', 'Smith J, 2012. Diffusion of helium through bentonite. SKB TR-12-30, Svensk Kärnbränslehantering AB.'),
    ['possible', null, ['LUND12'], 'No item in the library has the number TR-12-30, but one has the title that the reference list gives.']);
  const deep = M.createMatcher([item('DEEP1', ['Norden'], '2010', 'Copper in deep groundwater at Forsmark'), item('DEEP2', ['Holm'], '2010', 'Copper in deep groundwater')], { level: 'balanced', yearTolerance: 1, all: true, byTitle: true });
  check('of two such titles the one with a name and the year of the entry comes first', seen(deep, '(Berg & Holm 2010)', ['References', 'Berg A, Holm B, 2010. Copper in deep groundwater at Forsmark. Report.', ...others]), [['possible', null, ['DEEP2', 'DEEP1']]]);
  check('one work twice in the library: a choice that says so', [seen(wide, '(Holm 2010)'), says('(Holm 2010)')], [[['ambiguous', 'TWICE1', ['TWICE1', 'TWICE2']]], ['One work, which the library has more than once.']]);
  check('a citation that two entries fit is not linked: what each leads to is offered', [seen(wide, 'Flow (Öhman 2014).'), says('Flow (Öhman 2014).')],
    [[['ambiguous', 'OHM1404', ['OHM1404', 'OHM1405']]], ['The reference list has 2 works that this may be.']]);
  check('... but by its co-authors it is one of them', seen(wide, 'Flow (Öhman & Vidstrand 2014; Öhman et al. 2014).'), [['matched', 'OHM1405', ['OHM1405']], ['matched', 'OHM1404', ['OHM1404']]]);
  check('... and where only one of the two is in the library, that is offered and not linked', seen(wide, 'Sorption (Lund 2012).', ['References', 'Lund A, 2012. Diffusion of helium through bentonite.',
    'Lund A, 2012. Colloid transport in fractures of crystalline rock.', 'Holm L, 2010. One and the same work on copper.']), [['ambiguous', 'LUND12', ['LUND12']]]);
  const HELIUM = 'Lund A, 2012. Diffusion of helium through bentonite. Report of the University of Lund, Sweden.';
  check('... two entries that lead to one item are linked to it where it has the title of both', one('(Lund 2012)', HELIUM, 'Lund A, 2012. Diffusion of helium through bentonite. Clays and Clay Minerals, Boulder.'), ['matched', 'LUND12', ['LUND12'], '']);
  const DATA = 'Data report for the safety assessment SR-Site';
  check('... or where it has the number of one and the title of the other', P.parseDocument(['(SKB 2010)', 'References', `SKB, 2010. ${DATA}. SKB TR-10-52, Svensk Kärnbränslehantering AB.`, `SKB, 2010. ${DATA}. Main volume, with every appendix, figure and table, printed at Stockholm in two colours.`, ...others]
    .map((text) => ({ text, story: 'body' }))).refs.map((r) => { const x = M.createMatcher(LIB2, { all: true, byTitle: true }).match(r); return [r.entries.length, x.status, x.item.key]; }), [[2, 'matched', 'DATA10']]);
  check('... and where it has half of the title of one, it is offered', one('(Lund 2012)', HELIUM, 'Lund A, 2012. Diffusion of radon through concrete walls. Building Research.'),
    ['ambiguous', 'LUND12', ['LUND12'], 'The reference list has 2 works that this may be.']);
  check('... with what the other entry may be', one('(Lund 2012)', HELIUM, 'Lund A, Nilsson M, 2012. Copper corrosion by sulphide in repository groundwater.', 'Lund A, 2012. Copper corrosion by sulphide in repository groundwater. With Nilsson, M.')[2], ['LUND12', 'NILS15B']);
  // Two works of the same authors and year on the same subject: the entry has one's title word for word.
  const pair = [
    item('ISA1', ['Loon', 'Glaus', 'Stall'], '1997', 'Sorption of isosaccharinic acid. A cellulose degradation product, on cement'),
    item('ISA2', ['Loon', 'Glaus', 'Stall'], '1997', 'Alkaline degradation of cellulose: concentration of isosaccharinic acid in cement'),
    item('SITE1', ['Norden'], '2008', 'Site investigation'),
    item('SITE2', ['Norden'], '2008', 'Groundwater flow in the rock at Forsmark'),
    item('LONG1', ['Omberg'], '2009', 'Water flow in a deep borehole at Laxemar'),
    item('LONG2', ['Omberg'], '2009', 'Water flow in a deep borehole at Laxemar, with the results of 2008'),
  ];
  const [asked, linked] = [{ all: true }, { all: true, byTitle: true }].map((o) => M.createMatcher(pair, Object.assign({ level: 'balanced', yearTolerance: 1 }, o)));
  const isa = ['References', 'van Loon L R, Glaus M A, Stall S, 1997. Sorption of isosaccharinic acid, a cellulose degradation product, on cement. Environmental Science 31.',
    'Norden S, 2008. Site investigation of groundwater flow in the rock at Laxemar and Forsmark. Report.', 'Omberg A, 2009. Water flow in a deep borehole at Laxemar, with the results of 2008. Report.'];
  check('of two on one subject, without the option: a choice', seen(asked, '(Loon et al. 1997)', isa), [['ambiguous', 'ISA1', ['ISA1', 'ISA2']]]);
  check('... with it, the one whose title the entry has word for word', seen(linked, '(Loon et al. 1997)', isa), [['matched', 'ISA1', ['ISA1', 'ISA2']]]);
  check('... a title of a few words does not settle it: it may be the beginning of another', seen(linked, '(Norden 2008)', isa)[0][0], 'ambiguous');
  check('... of a title and a longer one that begins with it, the longer', seen(linked, '(Omberg 2009)', isa)[0].slice(0, 2), ['matched', 'LONG2']);
  check('... one work entered twice is still a choice', seen(wide, '(Holm 2010)')[0][0], 'ambiguous');

  // "Lund, Berg, et al. 2015": the co-author is named to tell it from another of Lund's.
  const lunds = M.createMatcher([item('LB15', ['Lund', 'Berg', 'Holm'], '2015', 'Thorium in urine'), item('LN15', ['Lund', 'Norden', 'Lind'], '2015', 'Uranium in urine')], { level: 'balanced', yearTolerance: 1, all: true, byTitle: true });
  check('a co-author named before "et al." tells two works apart in the library too', ['(Lund, Berg, et al. 2015)', '(Lund, Norden, et al. 2015)', '(Lund et al. 2015)'].map((t) => seen(lunds, t, [])[0].slice(0, 2)),
    [['matched', 'LB15'], ['matched', 'LN15'], ['ambiguous', 'LB15']]);

  check('the first few candidates, or all of them', [plain, wide].map((m) => m.match(refsIn('(Bergman 1980)', [])[0]).candidates.length), [5, 12]);
  check('a given name in front tells namesakes apart as one after does', [P.findInParagraph('(C. Vallery 2001)'), P.findInParagraph('(Marc Q. Vallery 2001)')]
    .map((g) => M.createMatcher(LIB2).match(g[0].refs[0]).item.key), ['VALLC01', 'VALLM01']);
}

/* ---- by number, where the entry does not begin with surnames ------------------ */
{
  const lib = [
    item('CU20', ['Smith', 'Jones'], '2020', 'Corrosion of copper in sulphide water'),
    item('CU20B', ['Smith', 'Jones'], '2020', 'Corrosion of iron in rock'),
    item('WHO17', ['World Health Organization'], '2017', 'Guidelines for drinking-water quality'),
    item('WHO11', ['World Health Organization'], '2011', 'Guidelines for drinking-water quality'),
    item('CHAP', ['Berg'], '2019', 'Copper as a metal of canisters'), item('BOOK', ['Lind'], '2019', 'Copper as a metal'),
  ];
  const of = (entry, options) => {
    const parsed = P.parseDocument(['Copper corrodes [1].', 'References', `[1] ${entry}`, '[2] Alm A. Tin in air. Cell. 2016;6:3-7.', '[3] Ek E. Zinc in the sea. Nature. 2017;5:2-8.'].map((text) => ({ text, story: 'body', level: null })));
    const r = M.createMatcher(lib, { level: 'balanced', yearTolerance: 1, all: true, byTitle: true, ...options }).match(parsed.refs[0]);
    return [r.status, r.item ? r.item.key : null];
  };
  check('initials in front of the names, as the IEEE, Science and Elsevier have them', [
    of('J. Smith and A. B. Jones, “Corrosion of copper in sulphide water,” J. Nucl. Mater., vol. 12, no. 3, pp. 45–56, Mar. 2020.'),
    of('J. Smith, A. B. Jones, Corrosion of iron in rock. Science 12, 45–56 (2020).'),
    of('J. Smith, A.B. Jones, Corrosion of copper in sulphide water, J. Nucl. Mater. 12 (2020) 45–56.')], [['matched', 'CU20'], ['matched', 'CU20B'], ['matched', 'CU20']]);
  check('an entry that begins with an organisation, by its title, the name in it and the year', [
    of('World Health Organization. Guidelines for drinking-water quality. Geneva: WHO; 2017.'), of('World Health Organization. Guidelines for drinking-water quality. Geneva: WHO; 2011.')], [['matched', 'WHO17'], ['matched', 'WHO11']]);
  check('... of another year it is only offered', of('World Health Organization. Guidelines for drinking-water quality. Geneva: WHO; 1996.')[0], 'possible');
  check('... of a title within another\'s the longer is meant', of('Bergs förlag. Berg and Lind on copper as a metal of canisters. Uppsala; 2019.'), ['matched', 'CHAP']);
  check('... and without the option none is linked', of('World Health Organization. Guidelines for drinking-water quality. Geneva: WHO; 2017.', { byTitle: false })[0], 'none');
}

/* ---- names written in more than one way ------------------------------------------ */
{
  const people = (...names) => ({ csl: { author: names.map(([family, given]) => ({ family, given })) } });
  const offices = (...names) => ({ csl: { author: names.map((literal) => ({ literal })) } });
  const lib = [
    item('NEA12', ['OECD', 'NEA'], '2012', 'Thermochemistry of uranium in groundwater', offices('OECD', 'NEA')),
    item('OECD12', ['OECD'], '2012', 'Economic outlook of the member states', offices('OECD')),
    item('BOTH08', ['SKI/SSI'], '2008', 'Review of the research programme for disposal', offices('SKI/SSI')),
    item('USGS10', ['U.S. Geological Survey'], '2010', 'Mineral commodity summaries', offices('U.S. Geological Survey')),
    item('EPA05', ['Environmental Protection Agency (U.S.)'], '2005', 'Guidelines for risk assessment', offices('Environmental Protection Agency (U.S.)')),
    item('DOE11', ['Department of Energy'], '2011', 'Waste form degradation', offices('Department of Energy')),
    item('TDOE02', ['Doe'], '2002', 'Generalized radial flow in fractures of rock', people(['Doe', 'Thomas'])),
    item('FREUD53', ['Freud'], '1953', 'The title of a work', people(['Freud', 'S'])),
    item('POINT95', ['La Pointe', 'Berg', 'Lund'], '1995', 'Discrete fractures in a model', people(['La Pointe', 'P'], ['Berg', 'A'], ['Lund', 'B'])),
    item('EIJK10', ['van Eijk'], '2010', 'Scaling of a model', people(['van Eijk', 'C'])),
    item('SGU10', ['Sveriges geologiska undersökning'], '2010', 'Regolith of the area', { csl: { author: [{ family: 'Sveriges geologiska undersökning' }] } }),
    item('OHARA05', ['O´Hara'], '2005', 'Sulphide in a borehole', people(['O´Hara', 'J'])),
    item('TWO10', ['Smith', 'Jones'], '2010', 'A work of two', people(['Smith', 'J'], ['Jones', 'A'])),
  ];
  const m = M.createMatcher(lib, { level: 'balanced', yearTolerance: 1, all: true, byTitle: true });
  const look = (text, entry) => P.parseDocument([text, ...(entry ? ['References', entry, 'Holm L, 2016. A title.', 'Lind M, 2015. A title.'] : [])].map((t) => ({ text: t, story: 'body' })), { library: m })
    .refs.map((r) => m.match(r)).map((x) => [x.status, x.item ? x.item.key : null, x.candidates.map((c) => c.item.key).join()])[0];
  const keys = (...texts) => texts.map((t) => look(t)[1]);
  check('a name with a slash is an item by both of its parts, in either order', keys('(OECD/NEA 2012)', '(NEA/OECD 2012)', '(SKI/SSI 2008)', '(SSI/SKI 2008)'), ['NEA12', 'NEA12', 'BOTH08', 'BOTH08']);
  check('an apostrophe is one whatever was typed for it, here or in the library', keys("(O'Hara 2005)", '(O´Hara 2005)', '(O’Hara 2005)', '(O`Hara 2005)', '(Ohara 2005)'), Array(5).fill('OHARA05'));
  check('... and one of them alone, or with another, is only offered it', [look('(SKI 2008)'), look('(OECD/IEA 2012)')], [['possible', null, 'BOTH08'], ['possible', null, 'OECD12']]);
  check('... unless the reference list has its title', look('(SKI 2008)', 'SKI, 2008. Review of the research programme for disposal. Report.'), ['matched', 'BOTH08', 'BOTH08']);
  check('a state\'s office by any of its names', keys('(USGS 2010)', '(U.S. Geological Survey 2010)', '(US Geological Survey 2010)', '(United States Geological Survey 2010)', '(EPA 2005)', '(U.S. EPA 2005)', '(US EPA 2005)', '(USEPA 2005)',
    '(U.S. Environmental Protection Agency 2005)', '(U.S. Environmental Protection Agency (EPA) 2005)', '(DOE 2011)', '(US DOE 2011)'),
  [...Array(4).fill('USGS10'), ...Array(6).fill('EPA05'), 'DOE11', 'DOE11']);
  check('an acronym is not linked to a person whose name has its letters, only offered the work', [look('(DOE 2002)'), look('(Doe 2002)')], [['possible', null, 'DOE11,TDOE02'], ['matched', 'TDOE02', 'TDOE02']]);
  check('... unless the reference list has its title', look('(DOE 2002)', 'DOE, 2002. Generalized radial flow in fractures of rock. Report.')[1], 'TDOE02');
  check('... nor by the acronym that is written after an organisation\'s name', look('(Directorate of Education (DOE) 2002)')[1], null);
  check('of two years in one reference, either may be the item\'s', [look('(Freud 1900/1953)')[1], look('(Freud 1900/1954)')[0]], ['FREUD53', 'year']);
  check('a particle in one word with the name, in capitals, or left out', keys('(La Pointe et al. 1995)', '(LaPointe et al. 1995)', '(Pointe et al. 1995)', '(vanEijk 2010)', '(Eijk 2010)'), ['POINT95', 'POINT95', 'POINT95', 'EIJK10', 'EIJK10']);
  check('the organisations of a library, which the finder is given, are those of two words or more', m.organisations,
    ['U.S. Geological Survey', 'Environmental Protection Agency (U.S.)', 'Department of Energy', 'Sveriges geologiska undersökning']);
  check('... and it is asked whether it has a work by just these authors and of this year', ['(Smith & Jones 2010)', '(Smith 2010)', '(Smith et al. 2010)', '(La Pointe et al. 1995)', '(USGS 2010)', '(Doe 2002)', '(Freud 1900/1953)',
    '(Smith & Jones 2011)', '(Smith & Berg 2010)', '(Smith, Jones & Berg 2010)', '(DOE 2002)', '(SKB TR-11-01)'].map((t) => m.knows(P.findInParagraph(t)[0].refs[0])), [...Array(7).fill(true), ...Array(5).fill(false)]);
}

/* ---- what is linked without asking: whose names are like the cited ones', and how many --------- */
{
  const by = (key, year, title, ...names) => item(key, names, year, title, { csl: { author: names.map((family) => ({ family, given: 'X' })) } });
  const lib = [
    by('BERG19', '2019', 'Monitoring of water in boreholes', 'Berg', 'Lind', 'Dahl'), by('BERGLUND17', '2017', 'Peat in the county', 'Berglund', 'Dahl', 'Ek'), by('HOLMEN11', '2011', 'Flow in the rock', 'Holmén'),
    by('PETERSSON12', '2012', 'Stress in the rock', 'Petersson'), by('PERSSON08', '2008', 'Soil in the county', 'Persson'), by('PAIR09', '2009', 'Water in the rock', 'Andersson', 'Persson'),
    by('THREE10', '2010', 'Heat in the rock', 'Öhman', 'Follin', 'Odén'), by('TWO18', '2018', 'Sealing of the tunnels', 'Jones', 'Marsh'), by('NOREN13', '2013', 'Salt in the rock', 'Norén'), by('NORIN05', '2005', 'Safety of the whole', 'Norin'),
    by('LARGE', '2014', 'Chemistry of the water', 'Gustafsson', 'Kyziol-Komosinska'), by('SECOND15', '2015', 'Clay in the rock', 'Lind', 'Petersson', 'Ek'),
  ];
  const [balance, free, tight] = ['balanced', 'lenient', 'strict'].map((level) => M.createMatcher(lib, { level, yearTolerance: 1, all: true, byTitle: true }));
  const look = (m, ...texts) => texts.map((text) => { const x = m.match(P.findInParagraph(text)[0].refs[0]); return x.item ? `${x.status} ${x.item.key}` : `${x.status} ${x.candidates.map((c) => c.item.key).join()}`.trim(); });
  check('a name that begins with another is somebody else\'s, as is one of two letters more; offered is first what is by one of that name',
    look(balance, '(Berglund et al. 2019)', '(Holm 2011)', '(Persson 2012)'), ['possible BERGLUND17,BERG19', 'possible HOLMEN11', 'possible PERSSON08,PETERSSON12']);
  check('a slip of the pen is not: a letter more, less or another, or two that changed places', look(balance, '(Peterson 2012)', '(Peterssson 2012)', '(Pettersson 2012)', '(Petresson 2012)', '(Holmèn 2011)', '(Holmén 2011)', '(Andersson & Person 2009)'),
    ['matched PETERSSON12', 'matched PETERSSON12', 'matched PETERSSON12', 'matched PETERSSON12', 'matched HOLMEN11', 'matched HOLMEN11', 'matched PAIR09']);
  check('... unless the library has somebody called so', look(balance, '(Norin 2013)', '(Norén 2013)'), ['possible NORIN05,NOREN13', 'matched NOREN13']);
  check('a co-author of another name makes it another work, however common the first', look(balance, '(Andersson & Nilsson 2009)', '(Andersson & Persson 2009)', '(Öhman, Follin & Odén 2010)', '(Öhman, Follin & Vidstrand 2010)', '(Öhman, Berg, et al. 2010)', '(Öhman, Follin, et al. 2010)'),
    ['possible PAIR09', 'matched PAIR09', 'matched THREE10', 'possible THREE10', 'none', 'matched THREE10']);
  check('... before "et al." as well, and one that is nearly of the name', look(balance, '(Lind, Petersson, et al. 2015)', '(Lind, Peterson, et al. 2015)', '(Lind, Persson, et al. 2015)'), ['matched SECOND15', 'matched SECOND15', 'possible SECOND15']);
  check('so does another number of them', look(balance, '(Jones et al. 2018)', '(Jones 2018)', '(Jones & Marsh 2018)', '(Öhman & Follin 2010)', '(Öhman 2010)', '(Öhman et al. 2010)', '(Jones X 2018)'),
    ['possible TWO18', 'possible TWO18', 'matched TWO18', 'possible THREE10', 'possible THREE10', 'matched THREE10', 'possible TWO18']);
  check('lenient links these too, but not one name for a longer one', look(free, '(Norin 2013)', '(Jones et al. 2018)', '(Öhman 2010)', '(Berglund et al. 2019)', '(Holm 2011)'), ['matched NOREN13', 'matched TWO18', 'matched THREE10', 'possible BERGLUND17,BERG19', 'possible HOLMEN11']);
  check('strict is no laxer than balanced', look(tight, '(Peterson 2012)', '(Jones et al. 2018)', '(Jones 2018)', '(Persson 2012)', '(Jones & Marsh 2018)'), ['matched PETERSSON12', 'possible TWO18', 'possible TWO18', 'possible PERSSON08,PETERSSON12', 'matched TWO18']);
  const listed = (text, entry) => { const [r] = P.parseDocument([text, 'References', entry, 'Lund M, 2001. Something else. Report.', 'Ek N, 2002. Another thing. Report.'].map((t) => ({ text: t, story: 'body' })), { library: balance }).refs; const x = balance.match(r); return `${x.status} ${x.item ? x.item.key : x.candidates.map((c) => c.item.key).join()}`.trim(); };
  check('the title in the reference list settles all of it', [listed('(Jones et al. 2018)', 'Jones S, Marsh N, 2018. Sealing of the tunnels. Report.'), listed('(Öhman 2010)', 'Öhman J, 2010. Heat in the rock. Report.'), listed('(Holm 2011)', 'Holm A, 2011. Flow in the rock. Report.')],
    ['matched TWO18', 'matched THREE10', 'matched HOLMEN11']);
}

/* ---- what the entry says of the title ------------------------------------------- */
{
  const lib = [
    item('ACT12', ['SKB'], '2013', 'Activities 2012'),
    item('LAB01', ['Malm', 'Holm', 'Dahl'], '2007', 'Characterization of iron in cooling water systems, used filters and sludge', { csl: { number: 'Report 01/07' } }),
    item('SHORT', ['Kvist', 'Ek'], '2008', 'Growth of trees, moss and lichen on the island, with the bays and the inlets around it'),
    item('EDITION', ['Golub', 'Loan'], '1996', 'Matrix computations. 3rd edition'),
    item('WORD', ['Norén'], '2010', 'Geology'),
    item('WORDS', ['Norén'], '2010', 'Geology of the rock'),
    item('MAIN', ['SKB'], '2016', 'Final storage. Main report of the safety analysis'),
    item('NUMBER', ['Borgman', 'Ek', 'Dahl'], '1977', 'Värme och flöde i lera, sand och grus, buffer', { csl: { number: 'KBS TR 99' } }),
    item('BOOK', [], '2006', 'Weather and climate of the coast. A first description', { csl: Object.assign({ number: 'R-06-91' }, SKB_) }),
  ];
  const m = M.createMatcher(lib, { level: 'balanced', yearTolerance: 1, all: true, byTitle: true });
  const look = (text, entry) => { const [r] = P.parseDocument([text, 'References', entry, 'Lund M, 2001. Something else. Report.', 'Ek N, 2002. Another thing. Report.'].map((t) => ({ text: t, story: 'body' }))).refs; const x = m.match(r); return `${x.status} ${x.candidates.map((c) => c.item.key).join()}`.trim(); };
  check('a title of one word is looked for in the entry too', [look('(SKB 2013b)', 'SKB, 2013b. Svar till myndigheten om ventilation och brandskydd i tunnlar.'), look('(SKB 2013)', 'SKB, 2013. Activities 2012.')], ['possible ACT12', 'matched ACT12']);
  check('... and that it is there says nothing: it may begin a longer one', look('(Norén 2010)', 'Norén J, 2010. Geology of the rock. Report.'), 'matched WORDS,WORD');
  check('a title half of whose words are in the entry is another where the entry\'s own is, unless the number is there',
    [look('(Malm et al. 2007)', 'Malm Å, Holm K, Dahl P, 2007. Measurement of iron in cooling water from the plant and estimation of the amount in used sand trap filters. Report 02/07.'),
      look('(Malm et al. 2007)', 'Malm Å, Holm K, Dahl P, 2007. Measurement of iron in cooling water from the plant and estimation of the amount in used sand trap filters. Report 01/07.')],
    ['possible LAB01', 'matched LAB01']);
  check('... and the same where it is cut short, or has a series or an edition after it', [look('(Kvist & Ek 2008)', 'Kvist L, Ek C, 2008. Growth of trees, moss and lichen'), look('(Golub & Loan 1996)', 'Golub G, Loan C, 1996. Matrix Computations (Studies in the Mathematical Sciences of the Press), 694 pp.')], ['matched SHORT', 'matched EDITION']);
  check('... but no more than three words are taken for a whole title', look('(SKB 2016)', 'SKB, 2016. Yearly programme summary. Main report. Final storage.'), 'matched MAIN');
  check('a number in the entry tells a work whose title it has in another language', look('(Borgman et al. 1977)', 'Borgman R, Ek U, Dahl S, 1977. Heat and flow in a buffer of clay. KBS TR 99.'), 'matched NUMBER');
  check('a chapter is not the book it is in, though the entry has the title and the number of that', look('(Ekholm 2006)', 'Ekholm A, 2006. Winds over the bay. Chapter 3.5. In: Lind T (ed). Weather and climate of the coast. A first description. SKB R-06-91, Svensk Kärnbränslehantering AB.'), 'possible BOOK');
}

/* ---- a report number, and the authors named beside it ---------------------------- */
{
  const report = (key, number, year, title, ...people) => item(key, people.map(([family]) => family), year, title, { csl: Object.assign({ number, author: people.map(([family, given]) => (given ? { family, given } : { literal: family })) }, SKB_) });
  const lib = [
    report('EDB14', 'R-13-36', '2014', 'Decommissioning of a plant', ['Edberg', 'N'], ['Anttila', 'Å'], ['Oliver', 'L']),
    report('SANDELL13', 'R-13-46', '2013', 'Radionuclides in a lake', ['Sandell', 'P'], ['Nordén', 'S'], ['Keller', 'S']),
    report('CRAWL16', 'P-16-09', '2016', 'Sorption in the rock', ['Crawley', 'J']),
    report('PROC10', 'TR-10-48', '2010', 'Processes in the rock', ['SKB']),
    report('NOBODY10', 'TR-10-05', '2010', 'The landscape'),
    item('SMITHJ', ['Smith'], '2010', 'Water in clay', { csl: { author: [{ family: 'Smith', given: 'John Alan' }] } }),
    item('SMITHK', ['Smith'], '2010', 'Gas in clay', { csl: { author: [{ family: 'Smith', given: 'Karen' }] } }),
    item('FORSM10', ['Forsmark'], '2010', 'Tests in a tunnel', { csl: { author: [{ family: 'Forsmark', given: 'T' }] } }),
    item('CHAPIN02', ['Chapin'], '2002', 'The ecology of soils', { csl: { author: [{ family: 'Chapin', given: 'F. S.' }] } }),
    item('GEO10', ['Geosigma'], '2010', 'Drilling of a borehole', { csl: { author: [{ literal: 'Geosigma' }] } }),
  ];
  const m = M.createMatcher(lib, { level: 'balanced', yearTolerance: 1, all: true, byTitle: true });
  const all = (text) => P.parseDocument([{ text, story: 'body' }], { library: m }).refs.map((r) => m.match(r));
  const look = (text) => { const [x] = all(text); return [x.status, x.item ? x.item.key : null, x.candidates.map((c) => c.item.key).join()]; };
  check('of an author and a number that is another\'s report, one is a slip: both are offered, first what fits the name and the year', look('(Sandell et al. 2013, R-13-36)'), ['ambiguous', 'SANDELL13', 'SANDELL13,EDB14']);
  check('... with a note that says why', all('(Sandell et al. 2013 #R-13-36)')[0].note, 'The item with the number R-13-36 is by other authors than the citation names.');
  check('... and first the number\'s where nothing fits both', [look('(Crawley in prep. #R-13-36)'), look('(Berg 2010, TR-10-48)')], [['possible', null, 'EDB14,CRAWL16'], ['possible', null, 'PROC10']]);
  check('the number decides where the author is one of the item\'s, SKB, whose reports they are, or nobody in the library',
    ['(Edberg et al. 2014, R-13-36)', '(Anttila et al. 2014, R-13-36)', '(SKB 2014, R-13-36)', '(Svensk Kärnbränslehantering AB 2014, R-13-36)', '(Berg 2010, TR-10-05)'].map((t) => look(t).slice(0, 2).join()), [...Array(4).fill('matched,EDB14'), 'matched,NOBODY10']);
  check('... and where what stands before it has no year, and may be any name', [look('as in SR-Site (TR-10-48) here'), look('(SR-Site, TR-10-48)')].map(([s, k]) => `${s},${k}`), Array(2).fill('matched,PROC10'));
  check('initials in capitals after a name tell namesakes apart', ['(Smith JA 2010)', '(Smith KB 2010)', '(Smith 2010)'].map((t) => look(t).slice(0, 2)), [['matched', 'SMITHJ'], ['matched', 'SMITHK'], ['ambiguous', 'SMITHJ']]);
  check('... and an authority from a person of the place\'s name, but nobody by the number after it, nor a company', ['in Forsmark SSM (2010) said', '(Chapin III 2002)', '(Geosigma AB 2010)'].map((t) => look(t)[1]), [null, 'CHAPIN02', 'GEO10']);
}

/* ---- one work in several libraries --------------------------------------------- */
{
  const twice = [item('MINE', ['Smith'], '2020', 'Buffer erosion'), item('GROUP', ['Smith'], '2020', 'Buffer erosion', { libraryId: 2 }), item('OTHER', ['Jones'], '2020', 'Copper'), item('OTHER2', ['Jones'], '2020', 'Iron', { libraryId: 2 })];
  const [ask, group, none] = [undefined, 2, 7].map((prefer) => M.createMatcher(twice, { level: 'balanced', yearTolerance: 1, all: true, byTitle: true, prefer }));
  check('a work in two libraries is a choice, which is said', [result(ask, ref(['Smith'], '2020')), ask.match(ref(['Smith'], '2020')).note], [['ambiguous', 'MINE', ['MINE', 'GROUP']], 'One work, which the library has more than once.']);
  check('... unless one library goes first; the other is still offered', [result(group, ref(['Smith'], '2020')), group.match(ref(['Smith'], '2020')).preferred], [['matched', 'GROUP', ['GROUP', 'MINE']], true]);
  check('... one that does not have it is no help', result(none, ref(['Smith'], '2020'))[0], 'ambiguous');
  check('two works are a choice whichever goes first', result(group, ref(['Jones'], '2020'))[0], 'ambiguous');
}

/* ---- picking by hand -------------------------------------------------------- */
check('by report number', M.searchLibrary(LIB2, 'TR-11-01').map((i) => i.key), ['SR11']);
check('by author and title words', M.searchLibrary(LIB, 'jones copper').map((i) => i.key), ['JONES20B']);
check('with accents or without', M.searchLibrary(LIB, 'ohman sfr').map((i) => i.key), ['OHMAN14']);
check('by year', M.searchLibrary(LIB, 'smith 2020').map((i) => i.key), ['SMITH20']);
check('every word must be found', M.searchLibrary(LIB, 'jones nothing'), []);
check('as many as asked for', [M.searchLibrary(LIB, 'in', 2).length, M.searchLibrary(LIB, 'in', Infinity).length], [2, 8]);
check('... eight unasked', M.searchLibrary(Array.from({ length: 12 }, (_, k) => item(`M${k}`, ['Lind'], '2001', 'Ice')), 'lind').length, 8);
check('by the number of any organisation', ['posiva 12-01', 'report 2008:12'].map((q) => M.searchLibrary(LIB2, q).map((i) => i.key)), [['POS12'], ['SKI0812']]);
check('authors before titles', M.searchLibrary([item('ICE', ['Lind'], '2001', 'The berg of ice'), item('BERG', ['Berg'], '2001', 'Lakes')], 'berg').map((i) => i.key), ['BERG', 'ICE']);

console.log(`${checks} checks`);
if (failures.length) {
  console.log(`${failures.length} FAILED:`);
  for (const f of failures) console.log(`  ${f}`);
  process.exitCode = 1; // not process.exit(): it can cut the output short in a pipe
} else {
  console.log('all passed');
}

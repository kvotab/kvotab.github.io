#!/usr/bin/env node
/* zoterify-numbers.js, and what zoterify-parse.js makes of it: raised numbers
   and numbers in round brackets that cite, those that do not, and how the
   way a document cites is found out.

   In the paragraphs here «3» is raised type.

       node zoterify/tests/test-numbers.js

   Exit status is 0 when every check passes. */
'use strict';

const N = require('../js/zoterify-numbers.js');
const P = require('../js/zoterify-parse.js');

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a !== b) failures.push(`${label}\n     got  ${a}\n     want ${b}`);
}

/** A paragraph as zoterify-docx.js gives it; « » around what is raised. */
function para(marked, more) {
  const raised = [];
  let text = '';
  for (const part of marked.split(/(«[^»]*»)/u)) {
    if (part.startsWith('«')) raised.push([text.length, text.length + part.length - 2]);
    text += part.startsWith('«') ? part.slice(1, -1) : part;
  }
  return Object.assign({ text, raised, story: 'body', level: null, number: null, cell: false, bold: [], fixed: [] }, more);
}
/** The marks of a paragraph as "1,2", "35!power". */
const told = (p, marks) => (marks || []).map((m) => p.text.slice(m.start, m.end) + (m.why ? `!${m.why}` : '')).join(' ');

/* ---- one raised number ------------------------------------------------------- */
const RAISED = [
  // cites
  ['Copper corrodes.«3» More follows.', '3'], ['Copper«1,2» is', '1,2'], ['See«4–6».', '4–6'], ['See«1–400».', ''], ['Copper«1», «2» is', '1, 2'], ['Copper«1,»«2» is', '1,2'],
  ['Copper«1», and iron«2»', '1 2'], ['copper« 3» is', '3'], ['copper«3 » is', '3'], ['typed as they are³ and ⁴,⁵ here', '³ ⁴,⁵'], ['as shown⁴⁻⁶', '⁴⁻⁶'],
  ['measured in 2019«3» by', '3'], ['by 35%«3» or', '3'], ['the 5th«7», and', '7'], ['for 3 h«2» at', '2'], ['at 293 K«4» it', '4'], ['vitamin D«3» is', '3'],
  ['of Type A«2» only', '2'], ['(Figure 2)«3» shows', '3'], ['“so”«12»', '12'], ['a total of 35«3,4» of', '3,4'], ['in 3D«2» as', '2'],
  // does not
  ['10«3» Bq', ''], ['10«3–4» Bq', ''], ['1.5·10«12» atoms', ''], ['5 m«2» of', ''], ['500 mm«3», or', ''], ['10 g/cm«3»', ''], ['kg/s«2»', ''], ['3 in«2»', ''], ['m⁻² s⁻¹', ''],
  ['«14»C and «3»H decay', ''], ['«1» Uppsala University', ''], ['Ca«2+» and SO«2–»', ''], ['the 1«st» of', ''], ['a«b» c', ''], ['one\t«2» of the margin', ''],
  ['x«0» and x«007»', ''], ['at«5-2» s', ''],
  // may or may not
  ['R«2» = 0.98', '2!power'], ['σ«2» is', '2!power'], ['35«3» of', '3!power'], ['(x + y)«2» is', '2!power'], ['(a)«2»', '2!power'], ['W/m«2»K«4»', '4!power'], ['the time t«12» is', '12!power'],
  ['much later«60» and', '60!number'], ['later«2, 61»', '2, 61!number'],
];
for (const [marked, want] of RAISED) {
  const p = para(marked);
  check(`raised: ${marked}`, told(p, N.raised([p], { skip: new Set(), last: () => 50 }).get(0)), want);
}
{
  const p = para('Copper«3» and«61»');
  check('without a list no number is too high', told(p, N.raised([p], { skip: new Set(), last: () => Infinity }).get(0)), '3 61');
  check('not in a heading, in what is left out, nor in the result of a field', [
    N.raised([para('Copper«3»', { level: 0 })], { skip: new Set(), last: () => 9 }).size,
    N.raised([p], { skip: new Set([0]), last: () => 9 }).size,
    told(p, N.raised([Object.assign({}, p, { fixed: [[6, 7]] })], { skip: new Set(), last: () => 99 }).get(0))], [0, 0, '61']);
  check('the place of each number, that of the range for each in it', N.raised([para('Copper«2, 4–6» is')], { skip: new Set(), last: () => 9 }).get(0)[0].nums,
    [[2, [6, 7]], [4, [9, 12]], [5, [9, 12]], [6, [9, 12]]]);
}

/* ---- the notes and the authors of the document's own ------------------------------ */
const all = (paras, last = 50) => { const m = N.raised(paras, { skip: new Set(), last: () => last }); return paras.map((p, i) => told(p, m.get(i))); };
check('the mark of a note under a table is the note\'s, in the table and in its caption, and that of the text above is not', all([
  para('Copper corrodes.«1» So does iron.«2»'), para('Table 1. Rates measured.«1»'), para('Copper', { cell: true }), para('0.3«1»', { cell: true }), para('Iron«2»', { cell: true }), para('0.9', { cell: true }),
  para('«1» Measured at 25 °C.'), para('Zinc corrodes.«1»')]),
['1 2', '', '', '', '2', '', '', '1']);
check('... of a note under a text, in the paragraph nearest above', all([para('One.«1» Two.«2»'), para('Three.«1»'), para('Four.'), para('«1» See the appendix.'), para('«2» See the table.')]), ['1', '', '', '', '']);
check('... but not past a heading, nor in another story', [
  all([para('One.«1»'), para('Methods', { level: 0 }), para('«1» See the appendix.')]),
  all([para('One.«1»'), para('«1» A note of a footnote.', { story: 'footnote' })])], [['1', '', ''], ['1', '']]);
const LONG = 'The rate of corrosion was measured in the laboratory for two years at four temperatures, in water with sulphide and in water without it, as others have done before.';
check('the authors\' own marks, before the text begins', all([para('Copper in water'), para('Anna Alm«1», Bo Berg«2» and Carl Dahl«1,2»'), para('«1» Uppsala University'), para('«2» Kungliga Tekniska högskolan'), para(`${LONG}«1»`), para('Iron«2»')]),
  ['', '', '', '', '1', '2']);
check('... with no notes to them', all([para('Copper in water'), para('Anna Alm«1», Bo Berg«2»'), para('Uppsala University'), para(`${LONG}«1»`)]), ['', '', '', '1']);
check('... where no line of text is that long, a short text is one with its citation', all([para('Copper corrodes in water.«1»'), para('Iron does too«2»')]), ['1', '2']);

/* ---- numbers in round brackets ----------------------------------------------------- */
const round = (text, more = {}) => {
  const groups = Array.from(text.matchAll(/\((\d[\d ,;–-]*)\)/gu), (m) => ({ start: m.index, end: m.index + m[0].length, nums: N.numbersIn(m[1], m.index + 1) })).filter((g) => g.nums);
  return told({ text }, N.round(text, groups, { cell: false, last: 20, ...more }));
};
const ROUND = [
  ['Copper corrodes (3). More', '(3)'], ['Copper (1, 2) and iron (4–6)', '(1, 2) (4–6)'], ['Measured in 2019 (3) by', '(3)'], ['by 35% (3)', '(3)'], ['Alm et al. (12) found', '(12)'], ['the method (3) is', '(3)'], ['as others (1), (2) say', '(1) (2)'],
  // the number of something else
  ['Eq. (3) gives', ''], ['Equations (3) and (4), and (5) too (6)', '(6)'], ['Ekvation (3) ger', ''], ['see Table (3)', ''], ['in step (2) of', ''], ['In our Model (2) the', ''], ['Eqs. (3)–(5) give', ''], ['Reactions (1), (2) and (3) are', ''],
  // one of a sentence's parts, of a list, of an equation
  ['Three things: (1) copper, (2) iron and (3) zinc', ''], ['Two things: (1) copper and (2) iron', ''], ['(1) First, copper is weighed.', ''], ['E = mc\t(3)', ''], ['E = mc  (3)', ''], ['We (1) weigh it, and (2) burn it', '(1) (2)'],
  // a count, a function, a volume
  ['ten (10) canisters', ''], ['tre (3) kapslar', ''], ['this one (2) is', '(2)'], ['f(2) = 1', ''], ['Nature 12(3)', ''], ['(2)H', ''], ['12 (3) of', '(3)!count'],
  // too high
  ['copper (22) is', '(22)!number'], ['copper (100) is', ''],
];
for (const [text, want] of ROUND) check(`round: ${text}`, round(text), want);
check('alone in a cell it may be the source of the row, after a number there it is a count', [round('(3)', { cell: true }), round('(3).', { cell: true }), round('12 (3)', { cell: true }), round('Alm (3)', { cell: true })], ['(3)!alone', '(3)!alone', '', '(3)']);

/* ---- the number of an entry --------------------------------------------------------- */
check('the number an entry begins with', ['«1»Smith J, 2020.', '«12» Smith J, 2020.', '(3) Smith, J.; Jones, A.', '4\tSmith J, 2020.', '5 van der Berg K.', '3.2 Results', '«a» Smith', '2020 Smith', 'Smith J.'].map((t) => { const e = N.listNumber(para(t)); return e && [e.num, e.rest.slice(0, 5)]; }),
  [[1, 'Smith'], [12, 'Smith'], [3, 'Smith'], [4, 'Smith'], [5, 'van d'], null, null, null, null]);

/* ---- a document in one of the ways -------------------------------------------------- */
const LIST = ['Alm A, Berg B. Corrosion of copper in water. J Nucl Mater. 2020;12:45-56.', 'Dahl C. Iron in rock. Science. 2018;4:1-9.', 'Ek D, Fors E. Zinc in the sea. Nature. 2017;5:2-8.', 'Gran F. Tin in air. Cell. 2016;6:3-7.'];
const listed = (form) => [para('References', { level: 0 }), ...LIST.map((t, k) => para(form.replace('n', String(k + 1)) + t))];
const parsed = (texts, form = 'n. ', options = {}) => P.parseDocument([...texts.map((t) => (typeof t === 'string' ? para(t) : t)), ...listed(form)], { numbers: 'auto', ...options });
const brief = (r) => [r.style, r.groups.map((g) => `${g.text}→${g.refs.map((x) => (x.entry ? x.entry.authors[0] : '?')).join('+')}`).join(' ')];
const SQUARE = ['Copper corrodes [1, 3], as iron does [2].', 'Tin does not [4].'];
const UP = ['Copper corrodes«1,3», as iron does.«2»', 'Tin does not«4», at 5 m«2» and R«2» = 1.'];
const RIGHT = ['Copper corrodes (1, 3), as iron does (2).', 'Tin does not (4).'];
check('each way is found out by the list', [brief(parsed(SQUARE)), brief(parsed(UP)), brief(parsed(RIGHT))],
  [['square', '[1, 3]→Alm+Ek [2]→Dahl [4]→Gran'], ['raised', '1,3→Alm+Ek 2→Dahl 4→Gran'], ['round', '(1, 3)→Alm+Ek (2)→Dahl (4)→Gran']]);
check('... with the list numbered in any way', ['«n»', '«n» ', '(n) ', 'n\t', 'n ', '[n] ', 'n) '].map((form) => parsed(UP, form).lists[0].entries.map((e) => e.num).join('')), Array(7).fill('1234'));
check('... and what is not taken is known', [parsed(SQUARE).besides, parsed(UP).besides], [{ raised: 0, round: 0 }, { square: 0, round: 0 }]);
check('what may be a power is put aside, and is a citation when the user says so', [parsed(UP).aside.map((x) => [x.why, x.text, x.para]), brief(parsed(UP, 'n. ', { cited: new Set(['#2']) }))],
  [[['power', '2', 1]], ['raised', '1,3→Alm+Ek 2→Dahl 4→Gran 2→Dahl']]);
check('what the user says is none is put aside everywhere', brief(parsed(UP, 'n. ', { aside: new Set(['#2']) })), ['raised', '1,3→Alm+Ek 4→Gran']);
check('the user\'s own word for it', [brief(parsed(UP, 'n. ', { numbers: 'round' })), brief(parsed(SQUARE, 'n. ', { numbers: 'none' })), brief(parsed(SQUARE, 'n. ', { numbers: undefined }))], [['round', ''], ['none', ''], ['square', '[1, 3]→Alm+Ek [2]→Dahl [4]→Gran']]);
check('... what the others would cite is told', [parsed(UP, 'n. ', { numbers: 'round' }).besides, parsed(SQUARE, 'n. ', { numbers: 'none' }).besides], [{ square: 0, raised: 4 }, { square: 4, raised: 0, round: 0 }]);
check('a document that cites by name does so still, with a raised number or two in it', brief(parsed(['Copper corrodes (Alm & Berg 2020; Dahl 2018).', 'Zinc does«1» and tin«4».'])), ['square', '(Alm & Berg 2020; Dahl 2018)→Alm+Dahl']);
check('... and by both ways when most of the list is cited by number', brief(parsed(['Copper corrodes«1», iron«2», and zinc«3». So say Dahl (2018).'])), ['raised', '1→Alm 2→Dahl 3→Ek (2018)→Dahl']);
check('few numbers are taken where nothing else is a citation, and not where others are Zotero\'s', [brief(parsed(['Copper«1» and iron«2».'])), brief(P.parseDocument([para('Copper«1» and iron«2».'), ...listed('n. '), ...Array.from('56789', (n) => para(`${n}. Hult H. Lead number ${n} in soil. Soil. 2011;1:1.`))], { numbers: 'auto', coded: true }))],
  [['raised', '1→Alm 2→Dahl'], ['square', '']]);
check('without a numbered list there is nothing to tell by', brief(P.parseDocument([para('Copper«1» and iron«2».')], { numbers: 'auto' })), ['square', '']);
check('... unless the user does', brief(P.parseDocument([para('Copper«1» and iron«2», as sample [440] shows.')], { numbers: 'raised' })), ['raised', '1→? 2→?']);
check('a number that is said to cite takes its brackets with it, wherever in them it stands', [undefined, new Set(['#44'])].map((cited) => brief(parsed(['Copper [44, 45], iron [45, 44].'], 'n. ', { numbers: 'square', cited }))), [['square', ''], ['square', '[44, 45]→?+? [45, 44]→?+?']]);
{
  const own = parsed([para('Copper corrodes«1,3», as iron does.«2»'), para('Rates«1»', { cell: true }), para('0.3«4»', { cell: true }), para('«1» At 25 °C.')]);
  check('a table with a note of its own in such a document', brief(own), ['raised', '1,3→Alm+Ek 2→Dahl']);
  const inside = parsed(['Copper corrodes«1,3» (Dahl«2» 2018).', 'Tin«4».']);
  check('no number within another citation', inside.groups.every((g, k) => !k || g.para !== inside.groups[k - 1].para || g.start >= inside.groups[k - 1].end), true);
}

/* ---- a locator beside the number ------------------------------------------------------ */
const locators = (text, options) => parsed([text], 'n. ', options).refs.map((r) => [r.num, r.locatorLabel, r.locator]);
check('a page, a section, a chapter beside a number', [locators('Copper [1, p. 12; 2, Section 3.1].'), locators('Copper [3, s. 4–6], [4: kap. 2].')],
  [[[1, 'page', '12'], [2, 'section', '3.1']], [[3, 'page', '4–6'], [4, 'chapter', '2']]]);
check('... two numbers are two works', locators('Copper [1, 2].'), [[1, '', ''], [2, '', '']]);
check('... in round brackets too', locators('Copper (1, p. 12) and iron (2, 3).', { numbers: 'round' }), [[1, 'page', '12'], [2, '', ''], [3, '', '']]);
check('... and other words are none', locators('Copper [1, and others].'), []);

console.log(`${checks} checks`);
if (failures.length) {
  console.log(`${failures.length} FAILED:\n  ${failures.join('\n  ')}`);
  process.exitCode = 1;
} else {
  console.log('all passed');
}

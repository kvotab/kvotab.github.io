#!/usr/bin/env node
/* zoterify-choices.js: what a decision does, when it still holds, the way
   back from it, and which kept decisions are for a document.

       node zoterify/tests/test-choices.js

   Exit status is 0 when every check passes. */
'use strict';

const C = require('../js/zoterify-choices.js');

let checks = 0;
const failures = [];
function check(label, got, want) {
  checks++;
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a !== b) failures.push(`${label}\n     got  ${a}\n     want ${b}`);
}

/* A library of four items, and what the matcher says of some references. */
const item = (id) => ({ uri: `u/${id}`, title: id });
const [A, B, D, E] = ['a', 'b', 'd', 'e'].map(item);
const byUri = new Map([A, B, D, E].map((it) => [it.uri, it]));
const result = (status, linked, ...offered) => ({ status, item: linked, candidates: offered.map((it) => ({ item: it })) });
const MATCHED = result('matched', A, A, B);
const CHOOSE = result('ambiguous', A, A, B);
const NONE = result('none', null);
const brief = (s) => [s.status, s.item ? s.item.title : null, ...(s.lost ? ['lost'] : []), ...(s.again ? ['again'] : [])];
const settle = (r, d) => brief(C.settle(r, d, byUri));

check('without a decision: what the matcher found', [settle(MATCHED, null), settle(CHOOSE, null), settle(NONE, null)],
  [['matched', 'a'], ['ambiguous', null], ['none', null]]);
check('the items of a result: those offered, and the one linked', [C.urisOf(MATCHED), C.urisOf(result('matched', D, A))], [['u/a', 'u/b'], ['u/a', 'u/d']]);
check('an item chosen or picked is the one linked, over a match too', [
  settle(CHOOSE, { how: 'chosen', uri: 'u/b' }), settle(NONE, { how: 'picked', uri: 'u/e' }), settle(MATCHED, { how: 'picked', uri: 'u/d' })],
[['chosen', 'b'], ['picked', 'e'], ['picked', 'd']]);
check('... unless the library in use does not have it', settle(MATCHED, { how: 'picked', uri: 'u/gone' }), ['matched', 'a', 'lost']);
check('a decision against the items there are', [
  settle(CHOOSE, { how: 'dismissed', against: ['u/a', 'u/b'] }), settle(MATCHED, { how: 'unlinked', uri: 'u/a', against: ['u/a', 'u/b'] }), settle(NONE, { how: 'left', against: [] })],
[['dismissed', null], ['unlinked', null], ['left', null]]);
check('... holds with fewer of them', settle(result('possible', null, B), { how: 'dismissed', against: ['u/a', 'u/b'] }), ['dismissed', null]);
check('... and not against one that was not there', [
  settle(result('ambiguous', A, A, B, D), { how: 'dismissed', against: ['u/a', 'u/b'] }),
  settle(result('matched', D, D), { how: 'left', against: [] }),
  settle(result('matched', B, B, D), { how: 'unlinked', uri: 'u/a', against: ['u/a', 'u/b'] })],
[['ambiguous', null, 'again'], ['matched', 'd', 'again'], ['matched', 'b', 'again']]);

/* ---- the book of a document -------------------------------------------------- */
{
  const book = C.createBook();
  book.decide({ key: 'x', how: 'chosen', uri: 'u/b', label: 'X 2020' }, 5);
  check('a decision is there', [book.of('x'), book.of('y'), book.size], [{ key: 'x', how: 'chosen', label: 'X 2020', when: 5, uri: 'u/b' }, null, 1]);
  book.decide({ key: 'x', how: 'left', label: 'X 2020', against: ['u/b'] }, 6);
  check('... one for a reference: the later one', [book.of('x').how, book.size], ['left', 1]);
  book.decide({ key: 'x', how: 'cited', label: 'X 2020' }, 7);
  check('whether it is a citation is a decision of its own', [book.of('x').how, book.reads('x'), book.keysRead('cited'), book.keysRead('aside'), book.size], ['left', 'cited', ['x'], [], 2]);
  check('the last one, to undo: of the text', [book.last().how, book.last().label, book.last().ofText], ['cited', 'X 2020', true]);
  check('each is taken back in turn', [book.undo().how, book.reads('x'), book.undo().how, book.of('x').how, book.undo().how, book.of('x'), book.undo(), book.size], ['cited', null, 'left', 'chosen', 'chosen', null, null, 0]);
  book.decide({ key: 'x', how: 'dismissed', label: 'X', against: ['u/a'] });
  check('one withdrawn, and that undone', [book.withdraw('x'), book.of('x'), book.last().ofText, book.undo().how, book.of('x').how, book.withdraw('none')], [1, null, false, 'withdrawn', 'dismissed', 0]);
  book.decide({ key: 'z', how: 'aside', label: 'Z' });
  check('... of the text, the other stays', [book.withdraw('z', 'text'), book.reads('z'), book.of('x').how], [1, null, 'dismissed']);
  let refused = 0;
  for (const bad of [{ key: 'x', how: 'chosen' }, { key: '', how: 'left' }, { key: 'x', how: 'guessed', uri: 'u/a' }]) {
    try { book.decide(bad); } catch (e) { refused++; }
  }
  check('what is no decision is refused', refused, 3);
}
{
  const kept = [{ key: 'x', how: 'chosen', uri: 'u/a', label: 'X' }, { key: 'y', how: 'left', against: ['u/a', 5], label: 'Y' }, { key: 'z', how: 'aside', label: 'Z' }, { key: 'q', how: 'picked' }, null];
  const book = C.createBook(kept);
  check('kept ones are read, those that are none left out', [book.entries().map((e) => [e.key, e.how]), book.of('y').against, book.last()], [[['x', 'chosen'], ['y', 'left'], ['z', 'aside']], ['u/a'], null]);
  const other = C.createBook([{ key: 'x', how: 'picked', uri: 'u/b', label: 'X' }]);
  check('several taken over in one step, over none there is', [other.take(kept.slice(0, 3), 'before'), other.of('x').uri, other.of('y').how, other.reads('z'), other.last().keys], [2, 'u/b', 'left', 'aside', ['y', 'z']]);
  other.undo();
  check('... and taken back in one', [other.size, other.of('x').uri], [1, 'u/b']);
  const twice = C.createBook();
  twice.take([{ key: 'w', how: 'left', against: [], label: 'W' }, { key: 'w', how: 'chosen', uri: 'u/a', label: 'W' }], 'before');
  check('... also where two of them are about one reference', [twice.of('w').how, twice.undo().how, twice.of('w'), twice.size], ['chosen', 'kept', null, 0]);
  check('none to take: no step', [other.take([kept[0]], 'before'), other.last()], [0, null]);
  book.decide({ key: 'seen0', how: 'seen', uri: 'u0', label: 'Looked at' }, 1);
  check('all withdrawn at once, the links looked at with them, and given back', [book.clear('all'), book.size, book.looked, book.last().ofText, book.undo().label, book.size, book.looked], [4, 0, 0, true, 'all', 3, 1]);
  book.undo();
}

/* ---- forward again, several at once, and links looked at ------------------------ */
{
  const book = C.createBook();
  book.decide({ key: 'x', how: 'chosen', uri: 'u/b', label: 'X' }, 1);
  book.decide({ key: 'x', how: 'left', label: 'X', against: ['u/b'] }, 2);
  book.undo();
  check('a step taken back can be made again', [book.next().how, book.redo().how, book.of('x').how, book.next(), book.redo(), book.undo().how, book.of('x').how], ['left', 'left', 'left', null, null, 'left', 'chosen']);
  book.decide({ key: 'y', how: 'left', label: 'Y', against: [] }, 3);
  check('... but not after another decision', [book.next(), book.redo()], [null, null]);
  check('several decided as one', [book.decideAll([{ key: 'p', how: 'left', label: 'P', against: [] }, { key: 'q', how: 'left', label: 'Q', against: [] }], '2 references'), book.last().label, book.last().keys, book.size], [2, '2 references', ['p', 'q'], 4]);
  check('... and taken back as one, and made again', [book.undo().keys, book.size, book.redo().keys, book.size], [['p', 'q'], 2, ['p', 'q'], 4]);
  check('... one by its own name, none is no step', [book.decideAll([{ key: 'r', how: 'left', label: 'R', against: [] }], '1 reference'), book.last().label, book.decideAll([], 'none'), book.last().label], [1, 'R', 0, 'R']);

  const links = C.createBook([{ key: 'x', how: 'chosen', uri: 'u/b', label: 'X' }]);
  links.decideAll([{ key: 'x', how: 'seen', uri: 'u/b', label: 'X' }, { key: 'y', how: 'seen', uri: 'u/a', label: 'Y' }], '2 links');
  check('a link looked at is so while it goes to that item', [links.isSeen('x', 'u/b'), links.isSeen('x', 'u/a'), links.isSeen('z', 'u/a')], [true, false, false]);
  check('... which is no decision, and is kept with them', [links.size, links.looked, links.of('x').how, links.last().ofText, links.entries().map((e) => [e.key, e.how])], [1, 2, 'chosen', false, [['x', 'chosen'], ['x', 'seen'], ['y', 'seen']]]);
  check('... the marks taken off, and put back', [links.unsee(['x', 'z'], '2 links'), links.last().label, links.looked, links.undo().how, links.looked, links.unsee(['z'], 'none')], [1, 'X', 1, 'unseen', 2, 0]);
  check('... a mark without its item is none', C.createBook([{ key: 'x', how: 'seen' }]).looked, 0);
  check('... and is of use in another document where the link is the same', C.useful([
    { key: 'x', how: 'chosen', uri: 'u/b' }, { key: 'x', how: 'seen', uri: 'u/b' }, { key: 'y', how: 'seen', uri: 'u/a' }, { key: 'y', how: 'seen', uri: 'u/b' }, { key: 'n', how: 'seen', uri: 'u/a' }],
  new Map([['x', CHOOSE], ['y', MATCHED], ['n', NONE]]), new Set(), byUri).map((e) => `${e.key} ${e.how} ${e.uri}`), ['x chosen u/b', 'x seen u/b', 'y seen u/a']);
}

/* ---- a file of decisions ------------------------------------------------------- */
{
  const book = C.createBook([{ key: 'x', how: 'chosen', uri: 'u/b', label: 'X 2020' }, { key: 'z', how: 'aside', label: 'Z' }, { key: 'y', how: 'seen', uri: 'u/a', label: 'Y' }]);
  const text = C.toFile({ name: 'Rapport å.docx', entries: book.entries(), names: 'Data report: SKB TR-10-52' }, new Date('2026-05-04T03:02:01Z'));
  const back = C.fromFile(`\ufeff${text}`);
  check('decisions written to a file and read back', [back.name, back.saved.toISOString(), back.names, back.entries], ['Rapport å.docx', '2026-05-04T03:02:01.000Z', 'Data report: SKB TR-10-52', book.entries()]);
  check('... what is none in it is left out', C.fromFile(JSON.stringify({ format: 'zoterify-decisions', decisions: [{ key: 'x', how: 'chosen' }, 5, { key: 'q', how: 'left' }] })), { name: '', saved: null, names: '', entries: [{ key: 'q', how: 'left', label: '', when: 0, against: [] }] });
  check('... and another file is no such file', [C.fromFile('{"format":"else","decisions":[]}'), C.fromFile('hello'), C.fromFile('null'), C.fromFile('{"format":"zoterify-decisions"}')], [null, null, null, null]);
}

/* ---- decisions kept, and the document they are for ---------------------------- */
{
  const results = new Map([['x', CHOOSE], ['y', MATCHED], ['n', NONE]]);
  const aside = new Set(['p']);
  const pick = (key, how, uri, more) => Object.assign({ key, how, uri, label: key }, more);
  const some = [
    pick('x', 'chosen', 'u/b'), // of use
    pick('y', 'chosen', 'u/a'), // what was matched anyway
    pick('y', 'unlinked', 'u/a', { against: ['u/a', 'u/b'] }), // of use
    pick('n', 'picked', 'u/gone'), // not in this library
    pick('elsewhere', 'picked', 'u/a'), // not cited here
    pick('p', 'cited'), pick('n', 'cited'), // of use where it was put aside
    pick('n', 'aside'), pick('p', 'aside'), // of use where it was read as a citation
  ];
  check('of kept decisions, those that make a difference here', C.useful(some, results, aside, byUri).map((e) => `${e.key} ${e.how}`),
    ['x chosen', 'y unlinked', 'p cited', 'n aside']);
  const doc = (name, when, ...entries) => ({ name, when, entries });
  const pickFor = (kept, name) => { const r = C.forDocument(kept, name, results, aside, byUri); return r && [r.doc.name, r.same, r.entries.length]; };
  const same = doc('report.docx', 1, pick('x', 'chosen', 'u/b'), pick('gone', 'picked', 'u/a'));
  check('those of the same document are used, half of them about what is here', pickFor([doc('other.docx', 9, some[0], some[2]), same], 'report.docx'), ['report.docx', true, 2]);
  check('... with fewer it is another document of that name', pickFor([doc('report.docx', 1, pick('gone', 'picked', 'u/a'), pick('gone2', 'picked', 'u/a'), some[0])], 'report.docx'), ['report.docx', false, 1]);
  check('of other documents, the one with the most of use', pickFor([doc('a.docx', 9, some[0]), doc('b.docx', 1, some[0], some[2]), doc('c.docx', 5, some[1])], 'report.docx'), ['b.docx', false, 2]);
  check('... the later of two alike', pickFor([doc('a.docx', 1, some[0]), doc('b.docx', 2, some[0])], 'report.docx'), ['b.docx', false, 1]);
  check('none of use: none', [pickFor([doc('a.docx', 1, some[1], some[4])], 'report.docx'), pickFor([], 'report.docx'), pickFor([doc('report.docx', 1)], 'report.docx')], [null, null, null]);
}

console.log(`${checks} checks`);
if (failures.length) {
  console.log(`${failures.length} FAILED:`);
  for (const f of failures) console.log(`  ${f}`);
  process.exitCode = 1; // not process.exit(): it can cut the output short in a pipe
} else {
  console.log('all passed');
}

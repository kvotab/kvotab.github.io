#!/usr/bin/env node
/*
  What flashcards.html keeps in the browser, without a page: storage that has
  been edited, cut short or written before the days were counted comes in
  whole or not at all, field by field; the days practised are counted; the
  copy in a file comes back as it was, and joins what another computer has
  without losing anything there; and what the family link keeps in the store
  stays there.

      node flashcards/tests/test-store.js

  Exit status 0 when every check passes.
*/
'use strict';
const path = require('path');
const T = require(path.join(__dirname, '../js/flashcards-store.js'));

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failures.push(label);
}

const fact = (n, w, box, d, s) => ({ n, w, box, d, ...(s ? { s } : {}) });
const person = (name, rest = {}) => ({ name, settings: {}, facts: {}, days: {}, ...rest });
const stored = (profiles, rest = {}) => ({ v: 1, current: Object.keys(profiles)[0], profiles, lists: [], ...rest });
const clean = raw => T.clean(raw);
const again = store => JSON.parse(JSON.stringify(store));

// --- nothing there, or nonsense ---------------------------------------------------------
const fresh = clean(null);
check('nothing kept: one person, no lists, the settings as they start', [Object.keys(fresh.profiles), fresh.current, fresh.profiles.p1.name, fresh.lists, fresh.draft, fresh.profiles.p1.settings.mode],
  [['p1'], 'p1', 'Jag', [], null, 'skriv']);
check('nonsense is as nothing', ['x', 7, [], { profiles: 'x' }, { profiles: { evil: person('x') } }].map(raw => JSON.stringify(clean(raw)) === JSON.stringify(fresh)), Array(5).fill(true));
check('what is kept comes in as it is', (() => {
  const raw = stored({
    p1: person('Kim', { settings: { ...T.DEFAULTS, mode: 'bygg', look: 'rymden', voiceEn: 'Daniel', voiceEs: 'com.apple.voice.compact.es-MX.Paulina' }, facts: { 'en|till|dog|hund': fact(5, 1, 3, '2026-12-01', 2) }, days: { '2026-12-01': 12 }, open: null }),
  }, { lists: [{ id: 'l1', name: 'Vecka 48', lang: 'en', words: [['hund', 'dog']] }], draft: { list: 'l1', lang: 'en', name: 'Vecka 48', text: 'hund = dog' } });
  return JSON.stringify(again(clean(raw))) === JSON.stringify(raw);
})(), true);
const odd = clean(stored({
  p1: person('  Kim  ', { settings: { mode: 'trolla', count: '20', lang: 'fr', dir: 'fran', pics: 'nej', voiceEs: 7, look: 5 } }), p2: 'x', p3: person(''), __proto__x: person('y'),
}, { current: 'p9' }));
check('a setting with a value it cannot have is as it starts, the others are kept', ['mode', 'count', 'lang', 'dir', 'pics', 'voiceEs', 'look'].map(k => odd.profiles.p1.settings[k]),
  ['skriv', 20, 'en', 'fran', true, '', 'kvot']);
check('people: trimmed, named, and no more than people', [Object.keys(odd.profiles), odd.profiles.p1.name, odd.profiles.p3.name, odd.current], [['p1', 'p3'], 'Kim', 'Jag', 'p1']);
check('whoever was practising last is the one practising now, here and in a file', (() => {
  const two = clean(stored({ p1: person('Kim'), p2: person('Robin') }, { current: 'p2' }));
  return [two.current, T.readBackup(T.backup(two, '2026-12-22')).store.current, clean(stored({ p1: person('Kim'), p2: person('Robin') }, { current: 2 })).current];
})(), ['p2', 'p2', 'p1']);
check('a name is not longer than its field', clean(stored({ p1: person('x'.repeat(50)) })).profiles.p1.name.length, 30);
check('the maps have no prototype: a word called constructor is only a word', (() => {
  const s = clean(stored({ p1: person('x', { facts: { constructor: fact(1, 0, 3, '2026-12-01') } }) }));
  return [Object.keys(s.profiles.p1.facts), 'toString' in s.profiles.p1.facts, 'toString' in s.profiles];
})(), [['constructor'], false, false]);

// --- the words --------------------------------------------------------------------------
const facts = clean(stored({ p1: person('x', { facts: {
  nothing: null, many: fact(Infinity, 0, 1, '2026-12-01'), '': fact(1, 0, 1, '2026-12-01'), some: fact(2, 1.9, 1, '2026-12-01'),
  good: fact(3, 1, 2, '2026-12-01'), box: fact(3, 1, 9, '2026-12-01'), day: fact(3, 1, 3, '2026-13-41'), never: fact(0, 0, 0, ''), text: 'x', half: { n: 2.7, w: -3, box: 3, d: '2026-12-01', s: 7 }, long: fact(2, 0, 3, '2026-12-01', 1), early: fact(2, 0, 2, '2026-12-01', 1), [`k${'x'.repeat(400)}`]: fact(1, 0, 1, '2026-12-01'),
} }) })).profiles.p1.facts;
check('a word asked is kept, with a box there is and a day there was', Object.entries(facts).map(([k, f]) => [k, f.n, f.w, f.box, f.d, f.s || 0]),
  [['some', 2, 1, 1, '2026-12-01', 0], ['good', 3, 1, 2, '2026-12-01', 0], ['box', 3, 1, 1, '2026-12-01', 0], ['day', 3, 1, 3, '', 0], ['half', 2, 0, 3, '2026-12-01', 0], ['long', 2, 0, 3, '2026-12-01', 1], ['early', 2, 0, 2, '2026-12-01', 0]]);

// --- the days ------------------------------------------------------------------------------
check('days are days, and counts are counts', { ...clean(stored({ p1: person('x', { days: { '2026-12-01': 5, '2026-12-02': '7', '2026-12-03': -1, '2026-12-04': 'x', '2026-12-07': { valueOf: 1, toString: 1 }, '2026-12-05': 0, '2026-12-06': 2.7, igår: 3, '2026-02-31x': 2 } }) })).profiles.p1.days }, { '2026-12-01': 5, '2026-12-02': 7, '2026-12-06': 2 });
const before = clean(stored({ p1: { name: 'x', settings: {}, facts: { a: fact(3, 0, 3, '2026-12-01'), b: fact(1, 0, 3, '2026-12-01'), c: fact(1, 0, 3, '2026-11-30'), d: fact(1, 0, 3, '') } } }));
check('kept since before the days were counted, the words\' own days are counted', { ...before.profiles.p1.days }, { '2026-12-01': 2, '2026-11-30': 1 });
const long = T.newProfile('x');
for (let i = 0; i < 450; i++) T.countDay(long, new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10));
check('a year and a little is kept, the oldest go first', [Object.keys(long.days).length, Object.keys(long.days).sort()[0]], [400, '2025-02-20']);
T.countDay(long, '2026-03-26', 3);
check('a card more is a card more', long.days['2026-03-26'], 4);
const kim = Object.assign(T.newProfile('Kim'), { days: { '2026-12-22': 4, '2026-12-21': 10, '2026-12-20': 1, '2026-12-18': 30, '2026-12-10': 9 } });
check('the last seven days, today last', T.lastDays(kim, '2026-12-22').map(d => [d.day.slice(8), d.n]), [['16', 0], ['17', 0], ['18', 30], ['19', 0], ['20', 1], ['21', 10], ['22', 4]]);
check('three days in a row; tomorrow still three, before the first card; the day after that none', ['2026-12-22', '2026-12-23', '2026-12-24'].map(day => T.inARow(kim, day)), [3, 3, 0]);
check('a week across New Year, and one across the change to summer time', [T.lastDays(kim, '2027-01-02')[0].day, T.lastDays(kim, '2026-03-31').map(d => d.day.slice(5)).join(' ')],
  ['2026-12-27', '03-25 03-26 03-27 03-28 03-29 03-30 03-31']);

// --- a round left before its end ----------------------------------------------------------------
const round = { kind: 'round', lang: 'en', day: '2026-12-22', title: 'Djur', cards: [['a', 't1'], ['b', 't1'], ['c', 't2']], ids: ['t1', 't2'], i: 2, kan: [0], ova: [[1, 'katt']] };
const open = change => clean(stored({ p1: person('x', { open: { ...round, ...change } }) })).profiles.p1.open;
check('a round is kept as it was', open({}), round);
check('a round that does not add up is dropped: past its end, a card sorted twice, one not sorted, one not asked yet, a pair of one, no cards, no such day, no such language', [
  { i: 3 }, { i: 1 }, { ova: [[0, null]] }, { ova: [] }, { kan: [2] }, { cards: [['a']] }, { cards: [] }, { day: 'i dag' }, { lang: 'fr' }, { lang: 'constructor' }, { kind: 'x' },
].map(open), Array(11).fill(null));
check('nor is one of the wrong kind of things: text for a list, a number for a word, half a card, an object for a pair', [
  { kan: 'x' }, { ova: 'x' }, { i: 1.5 }, { i: '2' }, { i: -1 }, { cards: 'abc' }, { cards: ['ab', 'cd', 'ef'] }, { cards: [['a', 5], ['b', 't1'], ['c', 't2']] }, { cards: [['', 't1'], ['b', 't1'], ['c', 't2']] },
  { cards: Array.from({ length: 1001 }, (_, i) => [`k${i}`, 't1']) }, { cards: [['a', 't1', 'x'], ['b', 't1'], ['c', 't2']] }, { ova: [{ 0: 1, 1: 'katt' }] }, { ova: [null] },
].map(open), Array(13).fill(null));
check('of its themes those that can be one', open({ ids: ['t1', 7, 'x'.repeat(60), 't2'] }).ids, ['t1', 't2']);
check('an answer that is no text is one turned without an answer', open({ ova: [[1, 7]] }).ova, [[1, null]]);
const test = { kind: 'test', lang: 'es', day: '2026-12-22', title: 'Djur', cards: [['a', 't1'], ['b', 't1']], ids: ['t1'], typed: ['el perro', ''] };
check('a test is kept with what was written', open({ ...test, i: undefined, kan: undefined, ova: undefined }), { kind: 'test', lang: 'es', day: '2026-12-22', title: 'Djur', cards: test.cards, ids: ['t1'], typed: ['el perro', ''] });
check('and one with too little written has the rest empty', open({ ...test, typed: ['x'] }).typed, ['x', '']);
check('and with when it was begun, if that is a time', [1766670000000, 'x', -1, 0.5, 1e15, null, [5]].map(begun => open({ ...test, begun }).begun), [1766670000000, ...Array(6).fill(undefined)]);
const marked = (tests, more = {}) => clean(stored({ p1: person('x', { tests, ...more }) })).profiles.p1.tests;
check('when the tests that were marked last were begun, and nothing where there is none', [marked([5, 'x', null, 7, -1, [9], { valueOf: 1 }]), marked([]), marked('57'), marked({ 0: 5 }), 'tests' in clean(null).profiles.p1], [[5, 7], undefined, undefined, undefined, false]);
check('one that has been written in since is left, and not done', [marked([5, 7], { open: { ...test, begun: 7 } }), marked([7], { open: { ...test, begun: 7 } }), marked([5, 7], { open: { ...round, begun: 7 } })], [[5], undefined, [5, 7]]);
check('of the tests the last ten', (() => {
  const p = T.newProfile('x');
  for (let i = 1; i <= 12; i++) T.countTest(p, i);
  return [p.tests, marked(Array.from({ length: 12 }, (_, i) => i + 1))];
})(), Array(2).fill([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]));

// --- a list not saved yet ---------------------------------------------------------------------------
const draft = d => clean(stored({ p1: person('x') }, { draft: d })).draft;
check('a list being written is kept', draft({ list: '', lang: 'en', name: ' Vecka 51 ', text: 'snö = snow\n' }), { list: '', lang: 'en', name: 'Vecka 51', text: 'snö = snow\n' });
check('but not an empty one, nor one of no language', [draft({ lang: 'en', text: '  \n' }), draft({ lang: 'fr', text: 'x' }), draft({ lang: 'constructor', text: 'x' }), draft('x')], Array(4).fill(null));
check('a list it cannot belong to is a new one', draft({ list: '../x', lang: 'en', name: 'x', text: 'y' }).list, '');

// --- lists -----------------------------------------------------------------------------------------------
const lists = clean(stored({ p1: person('x') }, { lists: [
  { id: 'l1', name: '', lang: 'en', words: [['hund', 'dog'], ['x'], [1, 2], [' ', 'y']] }, { id: 'l1', name: 'igen', lang: 'en', words: [['a', 'b']] },
  { id: 'l2', name: 'tom', lang: 'en', words: [] }, { id: 'x3', name: 'x', lang: 'en', words: [['a', 'b']] }, { id: 'l4', name: 'fr', lang: 'fr', words: [['a', 'b']] }, { id: 'l5', name: 'x', lang: 'constructor', words: [['a', 'b']] }, null,
  { id: ['l6'], name: 'x', lang: 'en', words: [['a', 'b']] }, { id: { toString: 1, valueOf: 1 }, name: 'x', lang: 'en', words: [['a', 'b']] },
] })).lists;
check('a list has a number of its own, a language and words', lists, [{ id: 'l1', name: 'Min lista', lang: 'en', words: [['hund', 'dog']] }]);
check('the next numbers', [T.nextProfileId(stored({ p1: 1, p7: 1 })), T.nextListId({ lists: [{ id: 'l3' }, { id: 'l12' }] }), T.nextListId({ lists: [] })], ['p8', 'l13', 'l1']);
check('a new list comes last, with the day it is made, and no day before that of the last one: some clock may have been ahead then', (() => {
  const store = { lists: [{ id: 'l1' }, { id: 'l2', day: '2026-12-14' }] };
  for (const day of ['2026-12-20', '2027-12-25', '2026-12-26']) T.addList(store, { name: day, lang: 'en', words: [['a', 'b']] }, day);
  return store.lists.slice(2).map(l => [l.id, l.name, l.day]);
})(), [['l3', '2026-12-20', '2026-12-20'], ['l4', '2027-12-25', '2027-12-25'], ['l5', '2026-12-26', '2027-12-25']]);

// --- the copy in a file --------------------------------------------------------------------------------------
const here = clean(stored({
  p1: person('Kim', { settings: { ...T.DEFAULTS, mode: 'bygg' }, facts: { a: fact(5, 1, 3, '2026-12-10', 1), b: fact(2, 2, 1, '2026-12-01'), c: fact(4, 0, 3, '2026-12-05') }, days: { '2026-12-10': 5, '2026-12-01': 7 }, open: round }),
}, { lists: [{ id: 'l1', name: 'Vecka 48', lang: 'en', words: [['hund', 'dog']] }], draft: { list: '', lang: 'en', name: 'x', text: 'y = z' } }));
const file = T.backup(here, '2026-12-22');
const back = T.readBackup(file);
check('a file comes back as it was, but for the round in progress and the list not saved', [back.saved, again(back.store)],
  ['2026-12-22', again({ ...again(here), draft: null, profiles: { p1: { ...again(here.profiles.p1), open: null } } })]);
check('who is in it', T.people(back.store), [{ name: 'Kim', words: 3 }]);
check('what it is, and which kind of it, is written in it', (f => [f.glosor, f.store.v])(JSON.parse(file)), [1, 1]);
check('a round in progress and a list not saved in it, from wherever, are not taken over', (() => {
  const f = JSON.parse(file);
  f.store.profiles.p1.open = round;
  f.store.draft = { list: '', lang: 'en', name: 'x', text: 'y = z' };
  const { store } = T.readBackup(JSON.stringify(f));
  return [store.profiles.p1.open, store.draft];
})(), [null, null]);
check('a file saved by another program with a mark at its start is read', T.readBackup(`\uFEFF${file}`).saved, '2026-12-22');
check('another file is no copy: text, other JSON, one without people', ['hund = dog', '[1,2]', '{"glosor":1}', '{"winnetkakort":1,"store":{"profiles":{}}}', 'null', ''].map(T.readBackup), Array(6).fill(null));

const there = clean(stored({
  p1: person('  KIM ', { settings: { ...T.DEFAULTS, mode: 'vand' }, facts: { a: fact(9, 0, 3, '2026-12-02'), b: fact(3, 2, 2, '2026-12-03'), c: fact(6, 1, 2, '2026-12-05'), d: fact(1, 0, 3, '2026-12-04') }, days: { '2026-12-10': 3, '2026-12-04': 2 } }),
  p2: person('Robin', { facts: { a: fact(1, 0, 3, '2026-12-01') }, days: { '2026-12-01': 1 }, settings: { ...T.DEFAULTS, look: 'dino' } }),
}, { lists: [{ id: 'l1', name: 'Vecka 48', lang: 'en', words: [['katt', 'cat']] }, { id: 'l2', name: 'Samma', lang: 'en', words: [['hund', 'dog']] }, { id: 'l3', name: 'Vecka 48', lang: 'es', words: [['hund', 'el perro']] }] }));
const both = T.merge(here, there);
const k = both.store.profiles.p1;
check('put together: the same person by name, whichever way it is written', [Object.values(both.store.profiles).map(p => p.name), both.people], [['Kim', 'Robin'], 1]);
check('each word as whoever asked it last has it; on the same day, whoever asked it more', ['a', 'b', 'c', 'd'].map(w => k.facts[w].n), [5, 3, 6, 1]);
check('each day with the most cards of the two', { ...k.days }, { '2026-12-01': 7, '2026-12-10': 5, '2026-12-04': 2 });
check('settings and the round in progress stay as they are here', [k.settings.mode, k.open && k.open.title], ['bygg', 'Djur']);
check('somebody new comes with their settings', both.store.profiles.p2.settings.look, 'dino');
check('lists: one that is here already is not doubled, a name that is taken gets (kopia), but not in another language',
  [both.lists, both.store.lists.map(l => `${l.id} ${l.name} ${l.lang}`)], [2, ['l1 Vecka 48 en', 'l2 Vecka 48 (kopia) en', 'l3 Vecka 48 es']]);
check('what is here is not touched, nor is the copy', [here.lists.length, here.profiles.p1.facts.a.n, there.lists.length, Object.keys(here.profiles).length], [1, 5, 3, 1]);
const sorted = x => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(key => [key, sorted(x[key])])) : x);
const twice = T.merge(both.store, there);
check('put together twice is as once', [twice.people, twice.lists, JSON.stringify(sorted(again(twice.store))) === JSON.stringify(sorted(again(both.store)))], [0, 0, true]);
const many = n => clean(stored({ p1: person('x') }, { lists: Array.from({ length: n }, (_, i) => ({ id: `l${i + 1}`, name: `L${i}`, lang: 'en', words: [[`ord${i}`, 'x']] })) }));
const full = many(200);
const over = T.merge(full, there);
const evenly = T.merge(clean(stored({ p1: person('Kim', { facts: { a: fact(4, 0, 3, '2026-12-05') } }) }, { lists: [{ id: 'l1', name: 'Vecka 47', lang: 'en', words: [['a', 'b']] }, { id: 'l2', name: 'Vecka 48', lang: 'en', words: [['c', 'd']] }] })),
  clean(stored({ p1: person('Kim', { facts: { a: fact(4, 2, 1, '2026-12-05') } }) }, { lists: [{ id: 'l1', name: 'vecka 47', lang: 'en', words: [['e', 'f']] }] })));
check('a word asked as often and on the same day in both stays as it is here; a name taken by one of several lists is taken',
  [evenly.store.profiles.p1.facts.a.box, evenly.store.lists.map(l => l.name)], [3, ['Vecka 47', 'Vecka 48', 'vecka 47 (kopia)']]);
check('no more than two hundred lists, and how many had no room is said', [over.store.lists.length, over.lists, over.left], [200, 0, 3]);
check('of more than that the ones written last are kept', (l => [l.length, l[0].id, l[199].id])(many(203).lists), [200, 'l4', 'l203']);
const longName = T.merge(clean(stored({ p1: person('x') }, { lists: [{ id: 'l1', name: 'x'.repeat(40), lang: 'en', words: [['a', 'b']] }] })), clean(stored({ p1: person('x') }, { lists: [{ id: 'l1', name: 'x'.repeat(40), lang: 'en', words: [['c', 'd']] }] })));
const named = (name, ...pair) => clean(stored({ p1: person('x') }, { lists: [{ id: 'l1', name, lang: 'en', words: [pair] }] }));
const PICTURED = ['👨‍👩‍👧‍👦', '🇸🇪', '👍🏽', '🐶'].map(pic => Array.from({ length: 14 }, (_, i) => `${'x'.repeat(20 + i)}${pic}`.padEnd(40, 'y')).map(name => [name, T.merge(named(name, 'a', 'b'), named(name, 'c', 'd')).store.lists[1].name, pic]));
check('and no name loses half of a picture to it', PICTURED.flat().filter(([name, copy, pic]) => !copy.endsWith(' (kopia)') || copy.length > 40 || ![copy.slice(0, -8).includes(pic), /^x+$/.test(copy.slice(0, -8))].includes(true)), []);
check('a Spanish list kept with an ending for an answer has the word instead, whoever had it and however often it is read',
  (s => [s.lists.map(l => l.words[0][1]), JSON.stringify(clean(JSON.parse(JSON.stringify(s)))) === JSON.stringify(s)])(clean(stored({ p1: person('x') }, { lists: [{ id: 'l1', name: 'a', lang: 'es', words: [['barn', 'niño|a']] }, { id: 'l2', name: 'b', lang: 'en', words: [['en', 'one|a']] }] }))),
  [['niño|niña', 'one|a'], true]);
check('a long name still has room for (kopia)', [longName.store.lists[1].name.length, longName.store.lists[1].name.endsWith(' (kopia)')], [40, true]);

// --- shared with the family's other devices --------------------------------------------------------------------
const word = [['hund', 'dog']];
const shared = stored({ p1: person('Kim') }, { mark: 'who.device.x', news: ['l1', 'l9', 7], lists: [{ id: 'l1', name: 'Vecka 51', lang: 'en', words: word, day: '2026-12-14' }, { id: 'l2', name: 'Vecka 52', lang: 'en', words: [['katt', 'cat']], day: 'i dag' }] });
const link = clean(shared);
check('a store that is shared keeps its mark, which of its lists are news, and the day each was made', [link.mark, link.news, link.lists.map(l => l.day || '')], ['who.device.x', ['l1'], ['2026-12-14', '']]);
check('a store that is not has none of it', ['mark', 'news'].filter(k => k in fresh || k in clean({ ...shared, mark: undefined, news: [] })), []);
check('a mark is a text, and not a long one', [7, '', {}, 'x'.repeat(81)].filter(mark => 'mark' in clean({ ...shared, mark })), []);
check('a file has no mark and no news', ['mark', 'news'].filter(k => k in JSON.parse(T.backup(link, '2026-12-25')).store), []);
check('nor are they taken from one', ['mark', 'news'].filter(k => k in T.readBackup(JSON.stringify({ glosor: 1, store: shared })).store), []);
const put = T.merge(link, clean(stored({ p1: person('Kim'), p2: person('Robin') }, { lists: [{ id: 'l1', name: 'Vecka 50', lang: 'en', words: [['ko', 'cow']], day: '2026-12-07' }] }))).store;
check('put together with a file it is not the store that was shared; what was here is not touched', ['mark' in put, link.mark], [false, 'who.device.x']);
check('a list from a file keeps its day', put.lists.map(l => l.day || ''), ['2026-12-14', '', '2026-12-07']);
check('somebody and something added to a store that is shared get numbers that nobody has had', [Object.keys(put.profiles)[1], put.lists[2].id, T.nextProfileId(link), T.nextListId(link)].map(id => /^[pl][1-9]\d{5}$/.test(id)), Array(4).fill(true));
check('nor the number that somebody has here, whatever chance says', (() => {
  const { random } = Math, drawn = [0.5, 0.5, 0.25];
  Math.random = () => drawn.shift();
  const one = T.nextListId(link), other = T.nextListId({ ...link, lists: [...link.lists, { id: one }] });
  Math.random = random;
  return [one, other];
})(), ['l550000', 'l325000']);
check('and no number has more than six figures', [T.nextListId({ lists: [{ id: 'l999998' }] }), T.nextListId({ lists: [{ id: 'l999999' }] }).length], ['l999999', 7]);

const from = { name: 'Vecka 51', lang: 'en', words: word };
check('a list that is being changed is kept as it was too', draft({ list: 'l1', lang: 'en', name: 'x', text: 'y', from: { ...from, id: 'l1' } }).from, from);
check('but not with a new list, nor when it is no list', [draft({ list: '', lang: 'en', text: 'y', from }), draft({ list: 'l1', lang: 'en', text: 'y', from: { words: [] } })].filter(d => 'from' in d), []);

const twiceSame = (text, n) => { const name = clean(stored({ p1: person(text) })).profiles.p1.name; return [name.length <= n, clean(stored({ p1: person(name) })).profiles.p1.name === name, name.trim() === name, /[\ud800-\udbff]$/.test(name)]; };
check('a text that is cut at a space, or in the middle of an emoji, is whole and the same when it is looked at again', [`${'x'.repeat(29)} y`, `${'x'.repeat(29)}\u{1F600}`].map(s => twiceSame(s, 30)), Array(2).fill([true, true, true, false]));
check('no word is missed more often than it is asked', clean(stored({ p1: person('x', { facts: { a: fact(2, 5, 1, '2026-12-01') } }) })).profiles.p1.facts.a.w, 2);

check('an answer that is empty goes, and a pair with nothing left on one side',
  clean(stored({ p1: person('Kim') }, { lists: [{ id: 'l1', name: 'V 1', lang: 'en', words: [['mamma', '|mom'], ['pappa | far', 'dad||father'], ['hund', '|'], [' ', 'cat'], ['ko', 7], ['get', 'goat']] }] })).lists[0].words,
  [['mamma', 'mom'], ['pappa|far', 'dad|father'], ['get', 'goat']]);
check('and pairs that go take no room from those that stay',
  T.cleanList({ name: 'V 1', lang: 'en', words: [...Array.from({ length: 5 }, () => ['tom', '|']), ...Array.from({ length: 205 }, (_, i) => [`ord ${i}`, `word ${i}`])] }).words.map(w => w[0]).filter((_, i) => i % 199 === 0), ['ord 0', 'ord 199']);

console.log(`\n${checks - failures.length} of ${checks} checks passed.`);
process.exitCode = failures.length ? 1 : 0;

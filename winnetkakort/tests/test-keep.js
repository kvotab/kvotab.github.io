/* node winnetkakort/tests/test-keep.js - what is kept in the browser and in
   the file: read and checked, moved from the older form, and put together. */
'use strict';

const K = require('../js/winnetkakort-keep.js');
const O = require('../js/winnetkakort-own.js');

let failed = 0, count = 0;
function check(label, got, want) {
  count++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failed++;
}
const plain = x => JSON.parse(JSON.stringify(x));

/* ── Storage ──────────────────────────────────────────────────────────── */

const FRESH = { v: 1, current: 'p1', profiles: { p1: { name: 'Jag', look: 'kvot', settings: { ...K.DEFAULTS }, facts: {}, best: {}, minute: {}, days: {}, folded: [], last: '', round: null } }, own: [] };
check('nothing stored, or anything but a store: one person, nothing practised', [null, undefined, 7, 'x', [], {}, { profiles: [] }, { profiles: { x1: {} } }].map(raw => plain(K.clean(raw))), Array(8).fill(FRESH));
check('every standard setting is one there is to choose', Object.keys(K.DEFAULTS).filter(k => !K.CHOICES[k] || !K.CHOICES[k].includes(K.DEFAULTS[k])), []);
check('and there is a choice for no other', Object.keys(K.CHOICES).filter(k => !(k in K.DEFAULTS)), []);

/* As the page kept it when there was one set of settings for everybody. */
const OLD = {
  v: 1, current: 'p2', settings: { mode: 'vand', limit: 8, count: 10, form: 'saknat', signs: 'kryss', pad: 'av', sound: true },
  profiles: {
    p1: { name: 'Anna', look: 'rymden', facts: { 'mul:7:8': { n: 5, w: 2, s: 3, t: 2100, d: '2026-10-01' } }, best: { t7: 41000 } },
    p2: { name: 'Bo', facts: {}, best: {} },
  },
};
{
  const s = plain(K.clean(OLD));
  check('from the older form: the people, their looks, records and best times', [s.current, s.profiles.p1.name, s.profiles.p1.look, s.profiles.p1.best, s.profiles.p2.look], ['p2', 'Anna', 'rymden', { t7: 41000 }, 'kvot']);
  check('and the settings they shared are now each their own', [s.profiles.p1.settings, s.profiles.p2.settings, 'settings' in s], [{ ...K.DEFAULTS, ...OLD.settings }, { ...K.DEFAULTS, ...OLD.settings }, false]);
  check('a card known then is on the first step', s.profiles.p1.facts['mul:7:8'], { n: 5, w: 2, s: 3, t: 2100, d: '2026-10-01', b: 1 });
  check('read again it is the same', plain(K.clean(s)), s);
}
{
  const s = K.clean({ profiles: { p1: { settings: { limit: 3 } }, p2: {} }, settings: { limit: 12, count: 7, mode: 'tyst' } });
  check('whoever has settings keeps them; a value there is not is the standard one', [s.profiles.p1.settings.limit, s.profiles.p2.settings.limit, s.profiles.p2.settings.count, s.profiles.p2.settings.mode], [3, 12, 20, 'skriv']);
}
{
  const s = plain(K.clean({
    current: 'p9',
    profiles: {
      p1: {
        name: '  Eva   Lena  ' + 'x'.repeat(40), look: '<b>', folded: ['ganger', 7, '../x', 'mer'], last: 'e2',
        facts: { ok: { n: 2.9, w: -3, s: '2', t: 'x', d: 'i går', b: 77 }, a: null, b: { n: 0 }, c: { n: 'många' }, ['k'.repeat(300)]: { n: 1 } },
        best: { t7: 1000, t8: -5, t9: 'x' }, minute: { t7: 12.7, t8: 0 },
        days: { '2026-12-22': { n: 5, k: 9, t: 1000 }, '2026-02-30': { n: 5 }, '2026-12-21': { n: 0 }, x: 4 },
      },
      pX: { name: 'nej' }, p2: 'nej', p1234567: { name: 'nej' },
    },
    own: [{ id: 'e1', name: '', text: '7·8' }, { id: 'e1', name: 'igen', text: '1+1' }, { id: 'x', text: '1+1' }, { id: 'e2', text: 5 }, { id: 'e3', name: 'Lång', text: 'x'.repeat(O.LIMITS.text + 1) }, null],
  }));
  check('everything is checked field by field', s, {
    v: 1, current: 'p1',
    profiles: { p1: { ...FRESH.profiles.p1, name: ('Eva Lena ' + 'x'.repeat(40)).slice(0, 30), facts: { ok: { n: 2, w: 0, s: 2, t: 0, d: '', b: 4 } }, best: { t7: 1000 }, minute: { t7: 12 }, days: { '2026-12-22': { n: 5, k: 5, t: 1000 } }, folded: ['ganger', 'mer'], last: 'e2' } },
    own: [{ id: 'e1', name: 'Min hög', text: '7·8' }],
  });
}
check('the maps have no prototype to run into', ['facts', 'best', 'minute', 'days'].map(k => K.clean(JSON.parse('{"profiles":{"p1":{"facts":{"__proto__":{"n":1}}}}}')).profiles.p1[k]).map(m => Object.getPrototypeOf(m)), [null, null, null, null]);

check('a name that is cut at a space is the same when it is looked at again', (n => [n, K.tidy(n)])(K.tidy(`${'x'.repeat(K.NAME - 1)} y`)), Array(2).fill('x'.repeat(K.NAME - 1)));

const piles = (n, from = 1) => Array.from({ length: n }, (_, i) => ({ id: `e${i + from}`, name: `Hög ${i + from}`, text: '7·8' }));
check('no more piles than there is room for', K.clean({ own: piles(45) }).own.length, O.LIMITS.piles);

const ROUND = { d: '2026-12-22', kind: 'igen', ids: ['t7'], mode: 'skriv', news: 2, done: [['mul:7:8', 'c', 1, 2100, '', 0], ['mul:6:8', 'b', 0, 6100, '9', 1]], left: ['mul:3:8'] };
{
  const odd = { toString: 1, valueOf: 1 }; // what can be made neither a text nor a number of
  const raw = JSON.stringify({ name: 'Eva', facts: { x: { n: 3, w: odd, s: [odd], t: odd, d: odd, b: odd } }, days: { '2026-12-22': { n: 5, k: odd, t: [odd] } }, round: { d: '2026-12-22', ids: [odd], news: odd, done: [['mul:7:8', 'c', 1, odd, odd, odd]], left: ['mul:3:8'] } });
  const file = K.fromFile(JSON.stringify({ file: 'winnetkakort', people: [JSON.parse(raw)], own: [{ id: odd, name: odd, text: '1+1' }] })), p = plain(K.clean({ profiles: { p1: JSON.parse(raw) } }).profiles.p1);
  check('something else where a number should be is none, and stops nobody', [plain(file.people[0].facts), file.own, p.facts, p.days, p.round.done, p.round.news], [{ x: { n: 3, w: 0, s: 0, t: 0, d: '', b: 0 } }, [], { x: { n: 3, w: 0, s: 0, t: 0, d: '', b: 0 } }, { '2026-12-22': { n: 5, k: 0, t: 0 } }, [['mul:7:8', 'c', 1, 0, '', 1]], 0]);
}
const roundOf = r => plain(K.clean({ profiles: { p1: { round: r } } }).profiles.p1.round);
check('a round left before its end is kept', roundOf(ROUND), ROUND);
check('and one that does not say how much was new has nothing new', roundOf({ ...ROUND, news: 'x' }).news, 0);
check('one that is finished, not begun or not a round is not', [{ ...ROUND, left: [] }, { ...ROUND, done: [] }, { ...ROUND, d: 'x' }, { ...ROUND, ids: 't7' }, 'x', { ...ROUND, done: [['a'], 'b', [1, 'c']] }].map(roundOf), Array(6).fill(null));

/* ── The file ─────────────────────────────────────────────────────────── */

const st = (n, d, more = {}) => ({ n, w: 0, s: n, t: 2000, d, b: 1, ...more });
const store = (people, own = [], current = 'p1') => K.clean({ current, own, profiles: Object.fromEntries(people.map((p, i) => [`p${i + 1}`, p])) });
{
  const s = store([{ name: 'Anna', look: 'havet', settings: { limit: 8 }, facts: { 'mul:7:8': st(3, '2026-12-20') }, best: { t7: 30000, e1: 9000 }, minute: { t7: 14 }, days: { '2026-12-20': { n: 30, k: 20, t: 1 } }, last: 'e1', round: ROUND }], [{ id: 'e1', name: 'Läxa', text: '7·8' }]);
  const text = K.toFile(s, '2026-12-22');
  const file = K.fromFile(text);
  check('a file says what it is and when it was saved', [JSON.parse(text).file, file.saved], ['winnetkakort', '2026-12-22']);
  check('it holds all but a round half done and what is folded', [Object.keys(JSON.parse(text).people[0]).sort(), file.people[0].round], [['best', 'days', 'facts', 'last', 'look', 'minute', 'name', 'settings'], null]);
  check('a round somebody has put into a file is not begun here', K.fromFile(JSON.stringify({ file: 'winnetkakort', people: [{ name: 'Anna', round: ROUND }] })).people[0].round, null);

  const there = store([{ name: 'Jag' }]);
  const said = K.merge(there, file);
  check('in a browser nobody has used the nameless one gives way', [said, Object.values(there.profiles).map(p => p.name), there.profiles[there.current].name], [{ added: ['Anna'], updated: [], same: [], own: 1 }, ['Anna'], 'Anna']);
  const p = there.profiles[there.current];
  check('and everything has come along', plain([p.look, p.settings.limit, p.facts, p.best, p.minute, p.days, p.last, there.own]), plain([s.profiles.p1.look, 8, s.profiles.p1.facts, s.profiles.p1.best, s.profiles.p1.minute, s.profiles.p1.days, 'e1', s.own]));
  const once = JSON.stringify(there);
  check('and it is not the store that the family link knows', (s => { s.mark = 'm'; K.merge(s, file); return 'mark' in s; })(store([{ name: 'Bo' }])), false);
  check('read twice, nothing is new', [K.merge(there, K.fromFile(text)), JSON.stringify(there) === once], [{ added: [], updated: [], same: ['Anna'], own: 0 }, true]);
}
{
  const a = store([{ name: 'Anna', look: 'havet', settings: { limit: 8 }, facts: { x: st(3, '2026-12-20'), y: st(9, '2026-12-01'), z: st(2, '2026-12-05') }, best: { t7: 30000, t8: 5000 }, minute: { t7: 14 }, days: { '2026-12-20': { n: 30, k: 20, t: 1 } } }]);
  const b = K.fromFile(K.toFile(store([{ name: 'anna', look: 'natt', facts: { x: st(1, '2026-12-19'), y: st(1, '2026-12-21', { w: 1, s: 0, b: 0 }), z: st(4, '2026-12-05'), ny: st(1, '2026-12-01') }, best: { t7: 20000, t8: 9000, t9: 1 }, minute: { t7: 11, t9: 5 }, days: { '2026-12-20': { n: 12, k: 1, t: 1 }, '2026-12-19': { n: 4, k: 1, t: 1 } } }]), '2026-12-22'));
  const said = K.merge(a, b), p = a.profiles.p1;
  check('the same name is the same person, capitals or not', [said, Object.keys(a.profiles)], [{ added: [], updated: ['Anna'], same: [], own: 0 }, ['p1']]);
  check('of two records the one answered last counts, on the same day the one answered more', [p.facts.x.n, p.facts.y.n, p.facts.z.n, p.facts.ny.n], [3, 1, 4, 1]);
  check('the better of two bests, the larger of two days', plain([p.best, p.minute, p.days['2026-12-20'].n, p.days['2026-12-19'].n]), [{ t7: 20000, t8: 5000, t9: 1 }, { t7: 14, t9: 5 }, 30, 4]);
  check('and the settings and the look here stay', [p.look, p.settings.limit], ['havet', 8]);
}
{
  const file = K.fromFile(K.toFile(store([{ name: 'Anna', last: 't3' }]), '2026-12-22'));
  const lasts = ['t7', ''].map(last => { const s = store([{ name: 'Anna', last }]); K.merge(s, file); return s.profiles.p1.last; });
  check('where one was here goes before where one was there', lasts, ['t7', 't3']);
  const full = store([{ name: 'Anna' }], piles(39));
  const said = K.merge(full, K.fromFile(K.toFile(store([{ name: 'Anna', best: { e41: 5000, e42: 6000 } }], [...piles(2, 41)]), '2026-12-22')));
  check('piles from a file are taken while there is room, and a best only with its pile', [said.own, full.own.length, plain(full.profiles.p1.best)], [1, O.LIMITS.piles, { e41: 5000 }]);
}
{
  const a = store([{ name: 'Bo', facts: { x: st(1, '2026-12-01') } }], [{ id: 'e1', name: 'Min', text: '1+1' }, { id: 'e2', name: 'Delad', text: '2+2' }]);
  const file = K.fromFile(K.toFile(store([{ name: 'Cia', best: { e1: 7000, e2: 8000 }, minute: { e1: 3 }, last: 'e1' }], [{ id: 'e1', name: 'Hennes', text: '3+3' }, { id: 'e2', name: 'Delad', text: '2+2' }]), '2026-12-22'));
  K.merge(a, file);
  const c = Object.values(a.profiles).find(p => p.name === 'Cia');
  check('a pile whose id is taken gets another, and one that is here already is not doubled', a.own.map(o => [o.id, o.name]), [['e1', 'Min'], ['e2', 'Delad'], ['e3', 'Hennes']]);
  check("and her bests follow the piles", plain([c.best, c.minute, c.last]), [{ e3: 7000, e2: 8000 }, { e3: 3 }, 'e3']);
  check('somebody who has practised stays, named or not', Object.values(a.profiles).map(p => p.name), ['Bo', 'Cia']);
}
check('a person given no name who has practised is kept beside the new one', (() => {
  const a = store([{ facts: { x: st(1, '2026-12-01') } }]);
  K.merge(a, K.fromFile(K.toFile(store([{ name: 'Dan', facts: { y: st(1, '2026-12-01') } }]), '2026-12-22')));
  return [Object.values(a.profiles).map(p => p.name), a.current];
})(), [['Jag', 'Dan'], 'p1']);
check('another file is no progress', ['', 'hej', '{}', '[]', 'null', '{"file":"winnetkakort"}', '{"file":"glosor","people":[]}'].map(K.fromFile), Array(7).fill(null));
check('and one with rubbish in it is read for what is right', plain(K.fromFile('{"file":"winnetkakort","people":[7,null,{"name":"Eva","facts":{"x":{"n":"y"},"z":{"n":1,"s":1,"d":"2026-01-01"}}}],"own":[4]}').people.map(p => [p.name, p.facts])), [['Eva', { z: { n: 1, w: 0, s: 1, t: 0, d: '2026-01-01', b: 1 } }]]);
{
  const s = store([{ name: 'Anna', best: { e1: 9000, t7: 30000 }, minute: { e1: 14 } }, { name: 'Bo', best: { e2: 1 }, minute: { e1: 3, t7: 9 } }]);
  K.forgetBest(s, 'e1');
  check("a pile's bests are forgotten for everybody, and no other's", plain(Object.values(s.profiles).map(p => [p.best, p.minute])), [[{ t7: 30000 }, {}], [{ e2: 1 }, { t7: 9 }]]);
}
{
  const own = ['e1', 'e2', 'e3'].map(id => ({ id, name: id, text: '7 · 8' }));
  const round = ids => ({ d: '2026-12-22', kind: 'hog', ids, mode: 'skriv', news: 0, done: [['mul:7:8', 'c', 1, 900, '', 0]], left: ['mul:6:8'] });
  const s = store([{ name: 'Anna', best: { e2: 9000, e3: 7000 }, facts: { 'mul:7:8': { n: 1, w: 0, s: 1, t: 900, d: '2026-12-22', b: 1 } }, round: round(['e2']) }, { name: 'Bo', round: round(['t7', 'e2', 'e3']) }, { name: 'Cia' }]);
  s.own = own.slice();
  const gone = K.dropPile(s, 'e2');
  check('a pile is removed and given back, with its bests and not what was learnt', [plain(gone), s.own.map(o => o.id), ...Object.values(s.profiles).slice(0, 1).map(p => [plain(p.best), Object.keys(p.facts)])], [own[1], ['e1', 'e3'], [{ e3: 7000 }, ['mul:7:8']]]);
  check('no round that is left goes on naming it', Object.values(s.profiles).map(p => p.round && p.round.ids), [[], ['t7', 'e3'], null]);
  check('one that is not there takes nothing with it', [K.dropPile(s, 'e9'), s.own.length, plain(Object.values(s.profiles)[0].best)], [null, 2, { e3: 7000 }]);
}
check('the next free id', [K.nextId('p', []), K.nextId('p', ['p1', 'p7']), K.nextId('e', ['e2'])], ['p1', 'p8', 'e3']);

console.log(`\n${count - failed} of ${count} checks passed`);
process.exitCode = failed ? 1 : 0;

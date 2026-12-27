/*
  The copies that the page keeps of what is remembered: which of them stay, that
  none of them can upset the page, and that a browser without a place for them
  is no worse off. What a browser has for it (caches) is a stand-in here.
  Run: node gronsaker/tests/test-safe.js
*/
'use strict';
const assert = require('node:assert');
globalThis.location = { href: 'https://example.org/gronsaker.html' };
const S = require('../js/gronsaker-store.js');
const K = require('../js/gronsaker-safe.js');
let checks = 0;
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more ? ': ' + more : '')); };
const same = (what, a, b) => { checks++; assert.deepStrictEqual(a, b, what); };

// ── Which of them stay ──────────────────────────────────────────────────────
{
  const DAY = 86400000, at = key => S.dateOf(key).getTime(), after = (names, now) => { const out = K.spare(names, now); return names.filter(n => !out.includes(n)); };
  // A copy every morning for half a year.
  let names = [];
  for (let d = '2026-07-01'; d <= '2026-12-27'; d = S.plus(d, 1)) {
    names = after([...names, 'dag-' + d], at(d));
    const days = names.map(n => n.slice(4)).sort().reverse(), n = days.length, newest = Array.from({ length: Math.min(7, n) }, (_, i) => S.plus(d, -i));
    same('the last seven mornings are there, whatever the weekday', days.slice(0, 7), d < '2026-07-07' ? days : newest);
    ok('and no more than eight before them', n <= 15, String(n));
    if (d < '2026-09-07') continue;
    const weeks = new Set(days.map(x => S.week(x).key)), wanted = Array.from({ length: 9 }, (_, i) => S.week(S.plus(d, -7 * i)).key);
    ok('there is one from each of the last nine weeks', wanted.every(w => weeks.has(w)), `${d}: ${[...weeks]}`);
    ok('of a week that has gone it is the last one', days.slice(7).every(x => S.weekday(x) === 6), days.join());
  }
  // Somebody who opens the page now and then has the last seven of the times they did, however long ago.
  let some = [];
  for (let d = '2026-01-05'; d <= '2026-12-27'; d = S.plus(d, 23)) some = after([...some, 'dag-' + d], at(d));
  same('for whoever is there every third week it is fifteen times', some.length, 15);
  same('and the order they are given in says nothing', after([...some].reverse(), at('2026-12-27')).sort(), [...some].sort());

  const now = at('2026-12-27'), before = n => 'fore-' + (now - n * DAY);
  same('of those from before something was done, the last five', after([0, 1, 2, 3, 4, 5, 6].map(before), now), [0, 1, 2, 3, 4].map(before));
  same('and none that is more than a month old', after([1, 29, 31, 400].map(before), now), [before(1), before(29)]);
  same('a day\'s copy does not grow old by itself', after(['dag-2020-02-02'], now), ['dag-2020-02-02']);
  same('what is not a copy does not stay', K.spare(['dag-2026-13-01', 'dag-', 'fore-12', 'x', 'dag-2026-12-27'], now), ['dag-2026-13-01', 'dag-', 'fore-12', 'x']);
  same('where there is no garden any longer all of them go after a month', K.old(['dag-2026-12-20', 'dag-2026-11-01', before(3), before(31), 'x'], now), ['dag-2026-11-01', before(31), 'x']);
}

// ── Kept and read again ─────────────────────────────────────────────────────
/** A browser's place for copies, as far as the page uses it. o.slow: it never answers; o.full: it takes nothing more. */
function place(o = {}) {
  const boxes = new Map(), never = new Promise(() => {}), say = v => (o.slow ? never : Promise.resolve(v));
  const box = () => { const all = new Map(); return { all, keys: () => say([...all.keys()].map(url => ({ url }))), match: url => say(all.has(url) ? all.get(url).clone() : undefined), put: (url, r) => (o.full ? Promise.reject(new Error('QuotaExceededError')) : (all.set(url, r), say())), delete: url => say(all.delete(url)) }; };
  return { boxes, open: name => { if (!boxes.has(name)) boxes.set(name, box()); return say(boxes.get(name)); }, delete: name => say(boxes.delete(name)) };
}
const family = (...names) => { const a = S.fresh(); a.family = names.map((name, i) => ({ id: 'm' + i, name, animal: 'rav', goal: 5 })); return a; };
const text = (a, day, id = 'gurka') => { const b = JSON.parse(JSON.stringify(a)); S.put(b, day, b.family[0].id, id); return JSON.stringify(b); };

async function kept() {
  const a = family('Elsa', 'Nils');
  globalThis.caches = place();
  same('at first there are none', [await K.list(), await K.some(), await K.able()], [[], false, true]);
  same('the first of a day is kept', await K.daily(text(a, '2026-12-24'), '2026-12-25'), true);
  same('and no other takes its place that day', await K.daily(text(a, '2026-12-24', 'morot'), '2026-12-25'), false);
  same('another day has one of its own', await K.daily(text(a, '2026-12-25'), '2026-12-26'), true);
  same('two in the same moment are two', await Promise.all([K.before(text(a, '2026-12-26'), 'Innan Nils togs bort'), K.before(text(a, '2026-12-26'), 'Innan "Elsa" togs bort')]), [true, true]);
  const list = await K.list();
  same('all of them are there', [list.length, await K.some()], [4, true]);
  ok('the latest first', list.every((c, i) => !i || list[i - 1].at >= c.at));
  same('with why they were made', list.map(c => c.why).sort(), ['', '', 'Innan "Elsa" togs bort', 'Innan Nils togs bort']);
  same('those of a day with the day', list.map(c => c.day).filter(Boolean).sort(), ['2026-12-25', '2026-12-26']);
  same('and what was in them', list.find(c => c.day === '2026-12-25').all, S.sound(JSON.parse(text(a, '2026-12-24'))));

  // Whatever has come to lie there.
  const box = caches.boxes.get(K.NAME), at = name => `https://example.org/gronsaker/kopior/${name}.json`;
  ok('they lie under an address of the page\'s own', [...box.all.keys()].every(u => u.startsWith('https://example.org/gronsaker/kopior/')), [...box.all.keys()].join());
  for (const [name, body] of [['dag-2026-12-01', '{"at":1,"all":'], ['dag-2026-12-02', '[]'], ['dag-2026-12-03', '{"at":1,"why":"dag","all":{}}'], ['dag-2026-12-04', 'null'], ['fore-1766000000000', '{"at":"x","why":{"a":1},"all":{"family":7,"days":[]}}']]) box.all.set(at(name), new Response(body));
  same('what cannot be read is not in the list, and stops nothing', (await K.list()).length, 4);
  box.all.set(at('dag-2026-12-05'), new Response(JSON.stringify({ at: 'x', why: 'dag', all: { family: [{ id: 'm1', name: '<b>Elsa</b>', animal: 'drake' }, { id: '__proto__', name: 'X' }], days: { '2026-12-01': { m1: ['gurka', 7] } } } })));
  const odd = (await K.list()).find(c => c.day === '2026-12-05');
  same('what is odd in one is made into something the page can trust', [odd.at, odd.all.family.length, odd.all.days], [S.dateOf('2026-12-05').getTime(), 1, { '2026-12-01': { m1: ['gurka'] } }]);

  await K.fade();
  ok('those of this month stay where the garden has been emptied', (await K.list()).length > 0);
  same('all of them gone when somebody says so', [await K.clear(), await K.some(), await K.list()], [true, false, []]);
}

async function without() {
  const a = text(family('Elsa'), '2026-12-24');
  delete globalThis.caches;
  same('a browser that has no place for copies', [await K.daily(a, '2026-12-25'), await K.before(a, 'x'), await K.list(), await K.some(), await K.able(), await K.clear(), await K.fade()], [false, false, [], false, false, false, false]);
  globalThis.caches = { open: () => Promise.reject(new Error('SecurityError')), delete: () => Promise.reject(new Error('SecurityError')) };
  same('one that will not have it', [await K.daily(a, '2026-12-25'), await K.before(a, 'x'), await K.list(), await K.some(), await K.able(), await K.clear(), await K.fade()], [false, false, [], false, false, false, false]);
  globalThis.caches = place({ full: true });
  same('one that is full', [await K.daily(a, '2026-12-25'), await K.before(a, 'x'), await K.list(), await K.able()], [false, false, [], true]);
  // One that does not answer is given up after a while. (Nobody waits for that here: the clock is another.)
  const real = globalThis.setTimeout, asked = [];
  globalThis.setTimeout = (f, ms) => { asked.push(ms); return real(f, 5); };
  globalThis.caches = place({ slow: true });
  same('one that never answers', [await K.daily(a, '2026-12-25'), await K.before(a, 'x'), await K.list(), await K.some(), await K.able(), await K.clear(), await K.fade()], [false, false, [], false, false, false, false]);
  globalThis.setTimeout = real;
  same('is waited for no more than five seconds', [...new Set(asked)], [5000]);
}

// ── A text that cannot be read ──────────────────────────────────────────────
function aside() {
  /** A storage with room for so many letters. */
  const store = (room, begin = {}) => { const m = new Map(Object.entries(begin)); return { m, getItem: k => (m.has(k) ? m.get(k) : null), removeItem: k => { m.delete(k); }, setItem(k, v) { let n = v.length; for (const [x, y] of m) if (x !== k) n += y.length; if (n > room) throw new Error('QuotaExceededError'); m.set(k, v); } }; };
  const bad = '{"v":1,"family":[{"id":"m1"', all = s => Object.fromEntries(s.m);
  const roomy = store(1000, { [S.KEY]: bad }), tight = store(40, { [S.KEY]: bad }), shut = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } };
  same('it is put beside, as it was', [K.aside.put(roomy, bad, S.KEY), all(roomy)], [true, { [S.KEY]: bad, [K.ASIDE]: bad }]);
  same('where there is no room for two it is moved', [K.aside.put(tight, bad, S.KEY), all(tight)], [true, { [K.ASIDE]: bad }]);
  const none = store(1000, { [S.KEY]: bad }), set = none.setItem;
  none.setItem = (k, v) => { if (k === K.ASIDE) throw new Error('no'); set(k, v); };
  same('and where it cannot be moved either it stays where it was', [K.aside.put(none, bad, S.KEY), all(none)], [false, { [S.KEY]: bad }]);
  same('a storage that allows nothing upsets nobody', [K.aside.put(shut, bad, S.KEY), K.aside.get(shut), K.aside.drop(shut)], [false, '', undefined]);
  same('it can be had again, and taken away', [K.aside.get(roomy), K.aside.drop(roomy), K.aside.get(roomy), all(roomy)], [bad, undefined, '', { [S.KEY]: bad }]);
}

(async () => {
  aside(); await kept(); await without();
  console.log(`ok: ${checks} checks`);
})().catch(e => { console.error(e); process.exitCode = 1; });

/*
  What a family's devices share of the store, and what becomes of it when two
  of them have done something at the same time: nothing goes by itself, and
  nothing is counted twice.
  Run: node bokstaver/tests/test-family.js            (family/ has to be there)
       node bokstaver/tests/test-family.js 300 7      more rounds, another seed
*/
'use strict';
const S = require('../js/bokstaver-store.js');
const F = require('../js/bokstaver-family.js');
const M = require('../../family/js/family-merge.js');
const SYNC = require('../../family/js/family-sync.js');
const tryPart = require('../../family/tests/adapter.js');

let checks = 0, failed = 0;
const sorted = x => (Array.isArray(x) ? x.map(sorted) : M.isObject(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, sorted(x[k])])) : x);
/** The order of the names in an object says nothing: it is another one after a load. */
function same(what, got, want) {
  checks++;
  const [a, b] = [got, want].map(x => JSON.stringify(sorted(x)));
  if (a === b) return;
  failed++; console.log(`FAIL  ${what}: ${String(a).slice(0, 400)} (expected ${String(b).slice(0, 400)})`);
}
const plain = x => JSON.parse(JSON.stringify(x)), range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const DAY = S.dayOf();

// ── Pages with nothing drawn, and a family of them ──────────────────────────

/** A page: what it keeps is read again each time, as after a load. */
function page(who = [], me = '') {
  const here = { store: S.fresh(), me, busy: false }, kept = s => S.read(S.save({ setItem() {} }, s));
  here.part = F.part({ store: () => here.store, take: s => { here.store = kept(s); }, save: () => { here.store = kept(here.store); }, busy: () => here.busy, me: () => here.me });
  for (const w of [].concat(who)) add(here, w);
  return here;
}
function add(here, who, more = {}) { const w = Object.assign(S.writer(who), more); here.store.writers.push(w); here.store.now = w.id; return w; }
const get = (here, who = 'Kim') => here.store.writers.find(w => S.sameName(w.who, who));
const names = here => here.store.writers.map(w => w.who);
const chosen = here => (here.store.writers.find(w => w.id === here.store.now) || { who: here.store.now }).who;
const drop = (here, who) => { here.store.writers = here.store.writers.filter(w => w !== get(here, who)); if (!here.store.writers.some(w => w.id === here.store.now)) here.store.now = here.store.writers.length ? here.store.writers[0].id : null; };
/** A stroke that can be told from the others. */
const ink = n => [[{ x: n, y: 0, t: 0, p: 0.5 }, { x: n, y: 90, t: 300, p: 0.5 }]];
const looked = (w, ch, n, way, day) => S.checked(w, { [ch]: { ink: ink(n), way, kind: 'turn' } }, day);
const sentence = (w, day, right = 30, pace = 40) => S.wroteSame(w, { pace, right, all: 40, even: [80, 70, 60, 50], page: [ink(day % 97), ink(right)] }, day);
const seen = q => (q ? [q.ink[0][0], q.day - DAY] : null);
const letter = (here, ch = 'a', who = 'Kim') => { const { level, due, last, good, bad } = S.peek(get(here, who), ch); return [level, due - DAY, last - DAY, good, bad]; };

function family() {
  const server = { ver: 0, box: null, days: {} };
  let n = 0;
  const newId = () => `id${9999 - ++n}`; // each before the last one, so that the order of ids is not the order of things
  const at = here => {
    here.kept ||= new Map(); here.device ||= newId();
    return {
      device: here.device, newId,
      net: {
        get: async (box, not) => (server.ver && server.ver !== not ? { ver: server.ver, box: plain(server.box) } : { ver: server.ver }),
        put: async (box, ver, it) => { if (ver !== server.ver) return { ok: false, ver: server.ver, box: plain(server.box) }; server.ver = ver + 1; server.box = plain(it); return { ok: true, ver: server.ver }; },
        day: async (box, day) => [server.days[day] || []].flat(),
      },
      keep: { get: async b => here.kept.get(b) || null, put: async (b, it) => { here.kept.set(b, plain(it)); } },
    };
  };
  return {
    server,
    /** Brings each of them in step, one after another, as family.js does. */
    async sync(...pages) { for (const here of pages) { here.part.before(); here.said = await SYNC.run('bokstaver', here.part, at(here)); } },
    save(day) { server.days[day] = plain(server.box); },
    back: (here, day) => SYNC.bringBack('bokstaver', here.part, at(here), day),
  };
}
/** Two devices where Kim writes, in step; `before` has been done on the first of them. */
async function two(before = () => {}) {
  const f = family(), a = page('Kim'), b = page();
  before(get(a));
  await f.sync(a, b);
  b.store.now = get(b).id;
  return { f, a, b, both: async (doA, doB) => { doA(get(a)); doB(get(b)); await f.sync(a, b, a); } };
}
const shown = w => { const { id, size, ...rest } = w; return rest; };

(async () => {
  // ── What goes to the others, and what stays ───────────────────────────────
  {
    const f = family(), a = page(), b = page(), w = add(a, 'Kim', { left: true, slant: true, hook: true, size: 'stor', ink: 'korall', sets: ['small', 'big'], own: ['Pontus', 'på taket'] });
    looked(w, 'a', 1, 'other', DAY - 9); S.mark(w, 'a', 6, 6, DAY - 8); S.keepBest(w, 'a', ink(2), 3, DAY - 8); looked(w, 'a', 3, 'right', DAY - 1); S.ran(w, 14, DAY - 1); w.words = 55;
    S.practised(w, DAY - 5); add(a, 'Lo'); Object.assign(w, { dose: 'mycket', hard: 'noga', sat: { figure: DAY - 3 } }); S.begin(w, DAY); sentence(w, DAY - 20); sentence(w, DAY - 2, 33);
    await f.sync(a, b);
    same('all that a child has done is on the other device', shown(get(b)), shown(get(a)));
    same('the pass, the sentence and the diploma, too', [get(b).pass.day, get(b).same.map(q => [q.day - DAY, q.right, q.page.length]), get(b).sat, get(b).dose, get(b).hard], [DAY, [[-20, 30, 2], [-2, 33, 2]], { figure: DAY - 3 }, 'mycket', 'noga']);
    same('and so is the other child', names(b), ['Kim', 'Lo']);
    same('nobody is chosen there without having said so', b.store.now, null);
    same('how large the rows are, who writes and the mark are the device\'s own', [get(b).size, /"(size|now|mark)"/.test(JSON.stringify(f.server.box.data)), get(a).size], ['mellan', false, 'stor']);
    get(b).size = 'liten';
    S.mark(get(a), 'o', 6, 6, DAY);
    await f.sync(a, b, a);
    same('and stay when something comes', [get(a).size, get(b).size, letter(b, 'o')], ['stor', 'liten', [1, 1, 0, 6, 0]]);
    const was = [plain(a.store), plain(b.store)];
    await f.sync(a, b, a);
    same('the second time nothing happens', [a.said, b.said, [a.store, b.store]], ['even', 'even', was]);
    a.store = S.read(JSON.stringify(sorted(a.store)));
    await f.sync(a);
    same('nor when the names have come in another order', a.said, 'even');
    same('a file does not say that it is shared', [typeof a.store.mark, 'mark' in JSON.parse(S.toFile(a.store)), S.fromFile(S.toFile(a.store)).all.mark], ['string', false, undefined]);
  }

  // ── Who writes on the device ──────────────────────────────────────────────
  {
    const f = family(), a = page(['Lo', 'Kim']), b = page([], 'kim'), c = page([], 'Pappa'), d = page();
    await f.sync(a, b, c, d);
    same('whoever has said that they use the device is chosen, and nobody for the others', [b, c, d].map(chosen), ['Kim', null, null]);
    d.me = 'Lo'; d.busy = true;
    await f.sync(d);
    same('not under anybody\'s hands', chosen(d), null);
    d.busy = false;
    await f.sync(d);
    same('but also when they say so later', chosen(d), 'Lo');
    d.me = 'Kim';
    await f.sync(d);
    same('one who is chosen stays', chosen(d), 'Lo');
    drop(a, 'Lo');
    await f.sync(a, d, b);
    same('when the one who writes here is taken away nobody takes their place', [d.store.now, names(d), chosen(b)], ['', ['Kim'], 'Kim']);
    await f.sync(d);
    same('not by itself either, for it has to be said', [d.said, d.store.now], ['even', '']);
    drop(a, 'Kim');
    await f.sync(a, d, b);
    same('with nobody left it begins anew', [d.store.now, names(d), b.store.now], [null, [], null]);
  }

  // ── The same child ────────────────────────────────────────────────────────
  {
    const f = family(), a = page('Kim'), b = page(['kim ', 'Bo']);
    S.mark(get(a), 'a', 6, 6, DAY); S.mark(get(b), 'o', 6, 6, DAY);
    await f.sync(a, b, a);
    same('the same name is the same child, on each device with an id of its own', [names(a), names(b), Object.keys(get(a).letters).sort(), get(a).id !== get(b).id], [['Kim', 'Bo'], ['Kim', 'Bo'], ['a', 'o'], true]);
    const lo = add(a, 'Lo'), other = add(b, 'Lo');
    S.mark(lo, 'c', 6, 6, DAY); S.mark(other, 'd', 6, 6, DAY);
    await f.sync(a, b, a);
    same('one that both have made since they met, too', [names(a), names(b), Object.keys(get(b, 'Lo').letters).sort()], [['Kim', 'Bo', 'Lo'], ['Kim', 'Bo', 'Lo'], ['c', 'd']]);
    const c = page();
    for (const box of [{ writers: { x: null, y: { who: 7 }, z: 'Kim' } }, { writers: 'Kim' }, {}, undefined]) c.part.meet(a.store, box, SYNC.Ids({}, () => 'n'));
  }

  // ── Both have done something ──────────────────────────────────────────────
  {
    const start = w => { S.mark(w, 'a', 6, 6, DAY - 9); S.mark(w, 'a', 3, 3, DAY - 8); S.mark(w, 'a', 3, 3, DAY - 6); w.words = 100; }; // it sits: 3, back in four days
    let t = await two(start);
    await t.both(w => S.mark(w, 'c', 6, 6, DAY), w => S.mark(w, 'd', 2, 6, DAY));
    same('each its own letter: both', [letter(t.a, 'c'), letter(t.a, 'd'), letter(t.b, 'c')], [[1, 1, 0, 6, 0], [0, 1, 0, 2, 4], [1, 1, 0, 6, 0]]);

    t = await two(start);
    await t.both(w => S.mark(w, 'a', 3, 3, DAY - 2), w => S.mark(w, 'a', 1, 3, DAY));
    same('the same letter: the later practice says how it sits, and all are counted', [letter(t.a), letter(t.b)], range(2, () => [1, 1, 0, 12 + 3 + 1, 2]));

    t = await two(start);
    await t.both(w => S.mark(w, 'a', 3, 3, DAY), w => S.mark(w, 'a', 1, 3, DAY));
    same('on the same day: what brings it back sooner', [letter(t.a), letter(t.b)], range(2, () => [1, 1, 0, 16, 2]));
    t = await two(start);
    await t.both(w => S.mark(w, 'a', 1, 3, DAY), w => S.mark(w, 'a', 3, 3, DAY));
    same('whichever of them it was', [letter(t.a), letter(t.b)], range(2, () => [1, 1, 0, 16, 2]));

    t = await two(start);
    await t.both(w => S.mark(w, 'a', 3, 3, DAY - 1), w => S.slip(w, 'a', DAY));
    same('practised here, and gone another way in a word there: it falls from where it has come', [letter(t.a), letter(t.b)], range(2, () => [3, 1 - 3, -1, 15, 1]));
    t = await two(start);
    await t.both(w => S.slip(w, 'a', DAY - 5), w => S.slip(w, 'a', DAY - 5));
    same('gone another way on both: it falls twice, as it would on one', [letter(t.a), letter(t.b)], range(2, () => [1, -4, -6, 12, 2]));
    t = await two(w => { S.mark(w, 'a', 6, 6, DAY - 9); S.mark(w, 'a', 3, 3, DAY - 8); });
    await t.both(w => S.slip(w, 'a', DAY), w => S.slip(w, 'a', DAY));
    same('but never so far that it is new again', letter(t.b), [1, -6, -8, 9, 2]);
    t = await two(start);
    await t.both(w => looked(w, 'a', 1, 'other', DAY), w => S.mark(w, 'a', 3, 3, DAY));
    same('nor is it learned when Kollen says otherwise on the other device', [letter(t.a), letter(t.b)], range(2, () => [2, 0, 0, 15, 0]));

    t = await two(start);
    await t.both(w => { w.words += 7; }, w => { w.words += 5; });
    same('the letters that have been written are counted together', [get(t.a).words, get(t.b).words], [112, 112]);
  }
  {
    // A pass that is begun on one device goes on where it is, on the other.
    const start = w => { for (const ch of 'aco') S.mark(w, ch, 3, 3, DAY - 1); S.begin(w, DAY); }, left = x => { const p = S.todays(get(x), DAY); return [p.review.join(''), p.fresh.join(''), p.word, p.over]; };
    let t = await two(start);
    same('the same pass on both', [left(t.a), left(t.b)], range(2, () => ['aoc', 'dg', true, false]));
    await t.both(w => { S.mark(w, 'a', 3, 3, DAY); S.mark(w, 'd', 6, 6, DAY); }, w => S.mark(w, 'o', 1, 3, DAY));
    same('what either has practised is practised', [left(t.a), left(t.b)], range(2, () => ['c', 'g', true, false]));
    await t.both(w => { S.mark(w, 'c', 3, 3, DAY); S.mark(w, 'g', 3, 6, DAY); S.wordDone(w, DAY); }, () => {});
    same('and over on one is over on both', [left(t.a), left(t.b)], range(2, () => ['', '', false, true]));
    await t.both(w => S.begin(w, DAY), () => {});
    same('one more on the one is the same one on the other', [left(t.b)[1], get(t.b).pass.round], ['qe', 2]);
    t = await two();
    await t.both(w => S.begin(w, DAY), w => { w.dose = 'lite'; S.begin(w, DAY); });
    same('two begun at the same time are one', get(t.a).pass, get(t.b).pass);
    await t.f.sync(t.b, t.a, t.b);
    same('and nothing goes to and fro', [t.a.said, t.b.said], ['even', 'even']);
  }
  {
    // The same sentence, now and then.
    const t = await two(w => sentence(w, DAY - 30)), days = x => get(x).same.map(q => [q.day - DAY, q.right, !!q.page]);
    await t.both(w => { sentence(w, DAY - 14, 31); sentence(w, DAY, 32); }, w => { sentence(w, DAY - 7, 35); sentence(w, DAY, 34); });
    same('every day of both, and of the same day the one that went better, with the ink of the first and of the last two', [days(t.a), days(t.b)], range(2, () => [[-30, 30, true], [-14, 31, false], [-7, 35, true], [0, 34, true]]));
    await t.f.sync(t.b, t.a, t.b);
    same('and nothing goes to and fro', [t.a.said, t.b.said], ['even', 'even']);
    await t.both(w => { w.sat = { small: DAY - 1 }; }, w => { w.sat = { small: DAY - 4, big: DAY }; });
    same('a set has sat since the first of the two days', [get(t.a).sat, get(t.b).sat], range(2, () => ({ small: DAY - 4, big: DAY })));
  }
  {
    // A device where the page is older than all this: it cannot hold it, and takes nothing away.
    const f = family(), a = page('Kim'), old = page('Kim'), cut = w => { const { dose, hard, pass, same: list, sat, ...rest } = w; return rest; }, { out, into } = old.part;
    old.part = Object.assign(old.part, { out: (store, ids) => { const box = out(store, ids); return { ...box, writers: Object.fromEntries(Object.entries(box.writers).map(([id, w]) => [id, cut(w)])) }; }, into: (box, store, ids) => { const got = into({ ...box, writers: Object.fromEntries(Object.entries(box.writers).map(([id, w]) => [id, cut(w)])) }, store, ids); return got; } });
    const w = get(a);
    Object.assign(w, { dose: 'lite', hard: 'snall', sat: { figure: 9 } }); S.begin(w, DAY); sentence(w, DAY - 3);
    const was = plain(shown(w));
    await f.sync(a, old, a);
    S.mark(get(old), 'x', 6, 6, DAY); get(old).slant = true;
    await f.sync(old, a, old, a);
    same('what an older page does not know is still there', [cut(shown(get(a))).slant, letter(a, 'x')[0], Object.fromEntries(['dose', 'hard', 'pass', 'same', 'sat'].map(k => [k, get(a)[k]]))], [true, 1, Object.fromEntries(['dose', 'hard', 'pass', 'same', 'sat'].map(k => [k, was[k]]))]);
    same('and nothing goes to and fro', [a.said, old.said], ['even', 'even']);
  }
  {
    // The finest is the child's own choice.
    const t = await two(w => S.keepBest(w, 'a', ink(1), 2, DAY - 5));
    await t.both(w => S.keepBest(w, 'a', ink(2), 3, DAY - 2), w => S.keepBest(w, 'a', ink(3), 1, DAY - 1));
    same('the finest: the one that was picked out last, not the one with most stars', [t.a, t.b].map(x => seen(S.peek(get(x), 'a').best)), [[3, -1], [3, -1]]);
    await t.both(w => S.keepBest(w, 'a', ink(6), 1, DAY), w => S.keepBest(w, 'a', ink(7), 3, DAY - 1));
    same('whichever device it was', [t.a, t.b].map(x => seen(S.peek(get(x), 'a').best)), [[6, 0], [6, 0]]);
    await t.both(w => S.keepBest(w, 'a', ink(4), 3, DAY), w => S.keepBest(w, 'a', ink(5), 3, DAY));
    same('two on the same day: one of them, the same on both', [t.a, t.b].map(x => seen(S.peek(get(x), 'a').best)), [[5, 0], [5, 0]]);
  }
  {
    // The looks: how it was written first, and how it is written now.
    let t = await two();
    await t.both(w => looked(w, 'a', 1, 'other', DAY - 3), w => looked(w, 'a', 2, 'other', DAY - 7));
    const looks = x => { const s = S.peek(get(x), 'a'); return [seen(s.before), seen(s.after)]; };
    same('two first looks: the earlier one is the first, and the other the later', [looks(t.a), looks(t.b)], range(2, () => [[2, -7], [1, -3]]));
    await t.both(w => looked(w, 'a', 3, 'right', DAY - 1), w => looked(w, 'a', 4, 'right', DAY - 2));
    same('two later ones: the last of them, and the first stays', [looks(t.a), looks(t.b)], range(2, () => [[2, -7], [3, -1]]));
    same('Kollen was made on the first day', get(t.b).checked - DAY, -7);
    t = await two();
    await t.both(w => looked(w, 'a', 1, 'other', DAY), w => looked(w, 'a', 1, 'other', DAY));
    same('the same look twice is one', looks(t.a), [[1, 0], null]);
  }
  {
    // Days, and what the page itself cuts away.
    const t = await two(w => { for (let d = 400; d > 0; d--) S.practised(w, DAY - d); });
    await t.both(w => S.practised(w, DAY), w => { S.practised(w, DAY); S.practised(w, DAY - 450); });
    same('no more than four hundred days, each once, in order, and the same ones', [t.a, t.b].map(x => { const { days } = get(x); return [days.length, days[0] - DAY, days[399] - DAY, days.every((d, i) => !i || d > days[i - 1])]; }), range(2, () => [400, -399, 0, true]));
    await t.f.sync(t.b, t.a, t.b);
    same('and nothing goes to and fro', [t.a.said, t.b.said], ['even', 'even']);
  }
  {
    // The minutes against the clock have no names.
    let t = await two(w => { S.ran(w, 10, DAY - 3); S.ran(w, 12, DAY - 1); });
    const runs = x => get(x).runs.map(([d, n]) => [d - DAY, n]);
    await t.both(w => { S.ran(w, 14, DAY); S.ran(w, 9, DAY); }, w => { S.ran(w, 14, DAY); });
    same('two minutes with the same number on two devices are two', runs(t.a).filter(r => r[1] === 14).length, 2);
    same('those that both had are not doubled, and they stand day by day', runs(t.a), [[-3, 10], [-1, 12], [0, 14], [0, 9], [0, 14]]);
    same('the same on both', runs(t.a), runs(t.b));
    await t.f.sync(t.b, t.a);
    same('and they stay as many', [runs(t.b).length, t.a.said], [5, 'even']);
    t = await two();
    await t.both(w => S.ran(w, 13, DAY - 1), w => S.ran(w, 13, DAY - 1));
    same('also when the two devices have come to the very same', runs(t.b), [[-1, 13], [-1, 13]]);
    await t.both(w => S.ran(w, 17, DAY), w => S.ran(w, 11, DAY - 1));
    same('day by day, whichever came first to the family', runs(t.a), [[-1, 13], [-1, 13], [-1, 11], [0, 17]]);
    t = await two(w => { S.ran(w, 40, DAY - 99); for (let i = 0; i < 59; i++) S.ran(w, 20, DAY - 60 + i); });
    await t.both(w => { S.ran(w, 21, DAY); S.ran(w, 22, DAY); }, w => S.ran(w, 23, DAY));
    same('sixty of them, and the best one of all is never cut away', [t.a, t.b].map(x => [runs(x).length, runs(x)[0], runs(x)[1], runs(x).slice(-3).map(r => r[1]).sort()]), range(2, () => [60, [-99, 40], [-57, 20], [21, 22, 23]]));
    await t.f.sync(t.b, t.a, t.b);
    same('and then nothing goes to and fro', [t.a.said, t.b.said], ['even', 'even']);
  }
  {
    // A parent puts in words by the computer, a child on the tablet.
    const t = await two(w => { w.own = ['hund', 'katt']; });
    await t.both(w => { w.own = ['hund', 'glosor', 'katt', 'skolan']; }, w => { w.own = ['katt', 'min cykel']; });
    same('what both have put in is there, what one has taken out is not, in order', [get(t.a).own, get(t.b).own], range(2, () => ['glosor', 'katt', 'min cykel', 'skolan']));
    await t.both(w => { w.own = range(130, i => `a${i}`); }, w => { w.own = range(130, i => `b${i}`); });
    await t.f.sync(t.b, t.a);
    same('no more than there is room for, the same on both, and it stands still', [get(t.a).own.length, M.same(get(t.a).own, get(t.b).own), t.a.said, t.b.said], [200, true, 'even', 'even']);
  }
  {
    // What has been chosen, and won.
    const t = await two(w => { w.ink = 'gron'; });
    await t.both(w => { w.slant = true; w.sets = ['small', 'big']; }, w => { w.hook = true; w.ink = 'lila'; });
    same('what one of them has chosen is chosen on both', [t.a, t.b].map(x => { const w = get(x); return [w.slant, w.hook, w.ink, w.sets]; }), range(2, () => [true, true, 'lila', ['small', 'big']]));
    await t.both(w => { for (const ch of 'aocdg') for (const d of [9, 8, 6]) S.mark(w, ch, 3, 3, DAY - d); }, w => { for (const d of [9, 8]) S.practised(w, DAY - d); });
    same('an ink that is won on one device is won on the other', S.inks(get(t.b)).filter(i => i.open).map(i => i.id), ['bla', 'grafit', 'gron', 'korall', 'hav']);
    await t.both(() => {}, w => { for (const ch of 'aocdg') S.slip(w, ch, DAY); });
    same('and stays so when the letters fall', [S.learnedAll(get(t.a)), S.inks(get(t.a)).find(i => i.id === 'hav').open], [0, true]);
  }

  // ── The first time two meet ───────────────────────────────────────────────
  {
    const f = family(), a = page('Kim'), b = page('Kim'), old = get(a), used = get(b);
    for (const w of [old, used]) { for (const d of [9, 8, 6]) S.mark(w, 'a', 3, 3, DAY - d); S.ran(w, 11, DAY - 6); w.words = 40; } // the one was filled from a file of the other
    S.mark(old, 'a', 1, 3, DAY - 1); S.mark(used, 'o', 6, 6, DAY); used.words = 60; Object.assign(used, { slant: true, ink: 'guld', sets: ['small', 'figure'], left: true });
    await f.sync(a, b, a);
    same('nothing is counted twice', [a, b].map(x => [letter(x), get(x).words, get(x).runs.length, get(x).days.length]), range(2, () => [[3, -2, -6, 10, 2], 60, 1, 5]));
    same('a letter keeps the best that either of them has', letter(b)[0], 3);
    same('and one who has not chosen anything undoes nothing', [a, b].map(x => { const w = get(x); return [w.slant, w.hook, w.ink, w.sets]; }), range(2, () => [true, false, 'guld', ['small', 'figure']]));
    const c = page('Kim');
    Object.assign(get(c), { ink: 'korall', hook: true, left: true });
    await f.sync(c, a);
    same('but where both have chosen the family\'s holds', [get(c).ink, get(c).hook, get(c).left, get(a).ink], ['guld', true, false, 'guld']);
  }

  // ── A clock that has been ahead ───────────────────────────────────────────
  {
    const late = DAY + 400;
    let t = await two(w => { S.mark(w, 'a', 6, 6, DAY - 9); });
    await t.both(w => { S.mark(w, 'a', 6, 6, late); S.keepBest(w, 'a', ink(8), 3, late); looked(w, 'a', 8, 'right', late); S.ran(w, 8, late); }, w => { S.mark(w, 'a', 2, 6, DAY); S.keepBest(w, 'a', ink(9), 1, DAY); looked(w, 'a', 9, 'right', DAY); looked(w, 'a', 7, 'right', DAY); S.ran(w, 9, DAY); });
    const s = S.peek(get(t.a), 'a');
    same('a day that has not come says nothing about what was done last', [letter(t.a).slice(0, 3), seen(s.best), seen(s.before), seen(s.after), get(t.a).runs.map(r => r[1])], [[1, 1, 0], [9, 0], [9, 0], [7, 0], [8, 9]]);
    same('on both devices', [t.a, t.b].map(x => shown(get(x)))[0], shown(get(t.b)));
    t = await two();
    await t.both(w => S.mark(w, 'a', 6, 6, late), () => {});
    same('what was practised then is practised again now, and not in a year', S.plan(get(t.b), DAY).review, ['a']);
  }

  // ── Taken away ────────────────────────────────────────────────────────────
  {
    const f = family(), a = page(['Kim', 'Lo']), b = page();
    S.mark(get(a), 'a', 6, 6, DAY - 1); S.mark(get(a, 'Lo'), 'o', 6, 6, DAY - 1);
    await f.sync(a, b);
    drop(a, 'Lo');
    await f.sync(a, b);
    same('somebody who is taken away on one device is gone on the other', [names(b), names(a)], [['Kim'], ['Kim']]);
    add(a, 'Lo'); // the same name, another child
    await f.sync(a, b);
    same('and one who comes after has none of what the first had done', [names(b), Object.keys(get(b, 'Lo').letters)], [['Kim', 'Lo'], []]);
    drop(a, 'Kim'); S.mark(get(b), 'c', 6, 6, DAY);
    await f.sync(a, b, a);
    same('but not one who has gone on writing on the other', [names(a), Object.keys(get(a).letters).sort()], [['Lo', 'Kim'], ['a', 'c']]);
    get(a).own = ['nytt'];
    await f.sync(a);
    drop(b, 'Kim');
    await f.sync(b, a);
    same('and what had not come yet when they were taken away does not go either', [names(b), get(a).own], [['Lo', 'Kim'], ['nytt']]);
  }
  {
    // A store that is another one than last time: nothing in it is taken for taken away.
    const f = family(), a = page(['Kim', 'Lo']), b = page();
    S.mark(get(a), 'a', 6, 6, DAY); get(a).words = 30;
    await f.sync(a, b);
    a.store = S.fresh();
    await f.sync(a, b);
    same('a browser that has forgotten everything gets it back', [names(a), letter(a), names(b), a.store.now], [['Kim', 'Lo'], [1, 1, 0, 6, 0], ['Kim', 'Lo'], null]);
    a.store = S.read(JSON.stringify({ ...plain(a.store), writers: [plain(get(a))], mark: undefined })); // an older copy of the page has written it
    await f.sync(a, b);
    same('nor does a store without a mark take anybody away', [names(a), names(b)], [['Kim', 'Lo'], ['Kim', 'Lo']]);
    // A file from the other device, where Kim has another id.
    get(b).words += 20; S.mark(get(b), 'o', 6, 6, DAY); S.ran(get(b), 12, DAY);
    const file = S.fromFile(S.toFile(b.store)).all;
    await f.sync(b);
    a.store = S.merge(a.store, file);
    same('a file from another device makes nobody twice', [names(a), a.store.mark, get(a).words, letter(a, 'o')], [['Kim', 'Lo'], undefined, 50, [1, 1, 0, 6, 0]]);
    await f.sync(a, b, a);
    same('and what is in it already is not counted once more', [a, b].map(x => [names(x), get(x).words, letter(x, 'o'), get(x).runs.length]), range(2, () => [['Kim', 'Lo'], 50, [1, 1, 0, 6, 0], 1]));
  }

  // ── More than there is room for ───────────────────────────────────────────
  {
    const f = family(), a = page(range(8, i => `a${i}`)), b = page(range(8, i => `b${i}`)), c = page();
    S.mark(get(b, 'b7'), 'a', 6, 6, DAY);
    await f.sync(a, b, c, a, b, c, a);
    same('twelve on each device, and nobody is gone from their own', [names(a), names(b), names(c)].map(n => n.join(' ')), ['a0 a1 a2 a3 a4 a5 a6 a7 b0 b1 b2 b3', 'a0 a1 a2 a3 b0 b1 b2 b3 b4 b5 b6 b7', 'a0 a1 a2 a3 a4 a5 a6 a7 b0 b1 b2 b3']);
    same('the family has all of them, and nothing goes to and fro', [Object.keys(f.server.box.data.writers).length, a.said, b.said, c.said, letter(b, 'a', 'b7')], [16, 'even', 'even', 'even', [1, 1, 0, 6, 0]]);
    for (const who of ['a0', 'a1', 'a2']) drop(a, who);
    await f.sync(a, b, c, a);
    same('when some go the others come', [names(a).length, names(b).length, names(c).length, Object.keys(f.server.box.data.writers).length], [12, 12, 12, 13]);
    const full = { ...S.fresh(), writers: range(13, i => S.writer(`w${i}`)), now: null };
    same('and one too many, who was taken away while writing, is not lost at the next load', S.read(JSON.stringify(full)).writers.length, 13);
  }
  {
    // An earlier day.
    const f = family(), a = page(['Kim', 'Lo'], 'Kim'), b = page();
    S.mark(get(a, 'Lo'), 'a', 6, 6, DAY - 3); get(a, 'Lo').own = ['gammalt'];
    await f.sync(a, b); f.save('igår');
    drop(a, 'Lo'); S.mark(get(a), 'o', 6, 6, DAY); get(a).ink = 'grafit';
    await f.sync(a, b);
    same('somebody who was taken away by mistake comes back with all they had', [await f.back(a, 'igår'), names(a), letter(a, 'a', 'Lo'), get(a, 'Lo').own], [true, ['Kim', 'Lo'], [1, -2, -3, 6, 0], ['gammalt']]);
    same('and what is there now does not go for it', [letter(a, 'o'), get(a).ink, chosen(a)], [[1, 1, 0, 6, 0], 'grafit', 'Kim']);
    await f.sync(a, b);
    same('on the other device too', [names(b), letter(b, 'a', 'Lo')], [['Kim', 'Lo'], [1, -2, -3, 6, 0]]);
    drop(a, 'Lo');
    for (let i = 0; i < 11; i++) add(a, `n${i}`);
    await f.sync(a);
    const was = plain(a.store);
    same('where there is no room for them it says so, and nobody goes', [await f.back(a, 'igår'), a.store], ['full', was]);
    drop(a, 'n3');
    await f.sync(a);
    same('until there is', [await f.back(a, 'igår'), names(a).length, names(a).includes('Lo')], [true, 12, true]);
    // What is there now stays, also where the earlier day had something else.
    const g = family(), c = page('Kim');
    for (const d of [9, 8, 6]) S.mark(get(c), 'a', 3, 3, DAY - d);
    S.keepBest(get(c), 'a', ink(1), 3, DAY); Object.assign(get(c), { slant: true, own: ['ett'] });
    await g.sync(c); g.save(1);
    S.mark(get(c), 'a', 1, 3, DAY); S.keepBest(get(c), 'a', ink(2), 1, DAY - 1); Object.assign(get(c), { slant: false, own: ['två'] }); // by a clock that has been put right
    await g.sync(c);
    same('a letter, a choice and a finest one stay as they are now; the words come back after those there are', [await g.back(c, 1), letter(c).slice(0, 3), get(c).slant, seen(S.peek(get(c), 'a').best), get(c).own], [true, [1, 1, 0], false, [2, -1], ['två', 'ett']]);
  }

  // ── What a round has to look at ───────────────────────────────────────────
  {
    // All there is, many times, also while somebody writes. No stroke is to be late for it, so ink is one text and not thousands of numbers.
    const here = page('Kim'), kim = get(here), long = [range(300, i => ({ x: i * 7 % 90, y: i * 11 % 170, t: i * 10, p: 0.5 }))];
    for (const d of [30, 20, 10, 0]) sentence(kim, DAY - d);
    for (const ch of 'abcdefghijklmnopqrstuvwxyz') { looked(kim, ch, 1, 'other', DAY - 9); S.checked(kim, { [ch]: { ink: long, way: 'right' } }, DAY - 2); S.keepBest(kim, ch, long, 3, DAY); }
    const things = x => (M.isObject(x) || Array.isArray(x) ? Object.values(x).reduce((n, y) => n + things(y), 1) : 1), out = store => here.part.out(store, SYNC.Ids({}, () => 'n')), box = out(here.store);
    same('ink is one thing in a box, and not one for each number', [things(here.store) > 10000, things(box) < 500], [true, true]);
    same('and the same text before it has been kept as after', out(S.read(JSON.stringify(here.store))), box);
  }

  // ── A box that is not as it should be ─────────────────────────────────────
  {
    const here = page('Kim').part, ids = () => SYNC.Ids({}, () => 'n');
    for (const box of [{}, { writers: 'x', order: 7 }, { writers: { a: null, b: { who: 7 }, c: { who: '  ' }, __proto__: { who: 'P' } }, order: ['__proto__', 'constructor', null, 'b'] }]) same('nobody is made of what is nobody', here.into(box, here.store(), ids()).writers, []);
    const got = here.into({ writers: { x: { who: '<b>Eva</b>', letters: { constructor: { plan: { level: 5 } }, a: { plan: 'x', good: '7', looks: [1], best: { ink: [[1, 2, 3, 4]] } }, o: { plan: { level: 1e99, due: -4, last: NaN }, good: 3, looks: { before: '{"ink":[[1,2,3]]}', after: 'null' }, best: '{"ink":' } }, days: 'x', runs: { a: 1 }, own: [7, 'bra'], ink: 'evil', sets: [], won: ['evil', 'guld', 'gron'], words: Infinity, dose: 'x', hard: { a: 1 }, pass: 'x', same: { 1: '{', 2: 'null', 3: 7, 4: '{"day":4,"all":2}' }, sat: [3] } }, order: ['x'] }, here.store(), ids()).writers[0];
    same('and what can be used of somebody is, as the page would have it', [got.who, sorted(got.letters), got.days, got.runs, got.own, got.ink, got.sets, got.won, got.words, got.dose, got.hard, got.pass, got.same.map(q => q.day), got.sat], ['<b>Eva</b>', { a: S.peek({ letters: {} }, 'a'), o: { level: 6, due: 0, last: 0, good: 3, bad: 0 } }, [], [], ['bra'], 'bla', ['small'], ['gron', 'guld'], 0, 'lagom', 'lagom', null, [4], {}]);
  }

  // ── Anything, in any order ────────────────────────────────────────────────
  const WHO = ['Kim', 'Lo', 'Bo'], CHARS = 'aocdg', any = (list, rnd) => list[Math.floor(rnd() * list.length)], some = (here, rnd) => any(here.store.writers, rnd), whole = (rnd, n) => Math.floor(rnd() * n);
  let n = 0;
  const adds = [
    (here, rnd) => { const who = any(WHO, rnd); if (!get(here, who)) add(here, who); },
    (here, rnd) => { const w = some(here, rnd), all = any([3, 6], rnd); if (w) S.mark(w, any([...CHARS], rnd), whole(rnd, all + 1), all, DAY - whole(rnd, 12)); },
    (here, rnd) => { const w = some(here, rnd); if (w) S.slip(w, any([...CHARS], rnd), DAY - whole(rnd, 3)); },
    (here, rnd) => { const w = some(here, rnd); if (w) looked(w, any([...CHARS], rnd), ++n, any(['right', 'other', 'none'], rnd), DAY - whole(rnd, 12)); },
    (here, rnd) => { const w = some(here, rnd); if (w) S.keepBest(w, any([...CHARS], rnd), ink(++n), 1 + whole(rnd, 3), DAY - whole(rnd, 5)); },
    (here, rnd) => { const w = some(here, rnd); if (w) S.ran(w, 10 + whole(rnd, 4), DAY - whole(rnd, 3)); },
    (here, rnd) => { const w = some(here, rnd); if (w) { w.words += whole(rnd, 9); S.practised(w, DAY - whole(rnd, 30)); } },
    (here, rnd) => { const w = some(here, rnd); if (w) w.own.splice(whole(rnd, w.own.length + 1), 0, `ord ${++n}`); },
    (here, rnd) => { const w = some(here, rnd); if (w) S.mark(w, any([...CHARS], rnd), 3, 3, DAY + 1 + whole(rnd, 300)); }, // with the clock wrong
    (here, rnd) => { const w = some(here, rnd); if (w) S.begin(w, DAY - whole(rnd, 2)); },
    (here, rnd) => { const w = some(here, rnd); if (w) S.wordDone(w, DAY - whole(rnd, 2)); },
    (here, rnd) => { const w = some(here, rnd); if (w) sentence(w, DAY - whole(rnd, 40), whole(rnd, 41), 20 + whole(rnd, 9)); },
    (here, rnd) => { const w = some(here, rnd), set = any(['small', 'figure'], rnd); if (w) w.sat[set] = Math.min(w.sat[set] || Infinity, DAY - whole(rnd, 9)); },
  ];
  await tryPart({
    page, check: same, rounds: Number(process.argv[2]) || 60, seed: Number(process.argv[3]) || 1, adds,
    acts: [
      (here, rnd) => { const w = some(here, rnd); if (w) drop(here, w.who); },
      (here, rnd) => { const w = some(here, rnd); if (w) w.own.splice(whole(rnd, 5), 2); },
      (here, rnd) => { const w = some(here, rnd); if (w) Object.assign(w, any([{ slant: true }, { slant: false }, { hook: true }, { left: true }, { ink: 'guld' }, { ink: 'bla' }, { sets: ['small', 'big'] }, { sets: ['figure'] }, { size: 'stor' }, { dose: 'lite' }, { dose: 'lagom' }, { hard: 'noga' }], rnd)); },
    ],
    things: box => Object.values(box.writers).flatMap(w => [
      ...w.days.map(d => `day ${d}`), ...w.own, ...w.won, ...Object.keys(w.same).map(day => `sentence ${day}`), ...Object.keys(w.sat).map(set => `diploma ${set}`), ...Object.entries(w.letters).flatMap(([ch, q]) => [ch, ...(q.best ? [`${ch} finest`] : []), ...(q.looks ? [`${ch} first`] : [])]),
      ...[...S.tally(w.runs)].flatMap(([run, times]) => range(times, i => `minute ${run} no ${i}`)),
    ].map(what => `${w.who.toLowerCase()}: ${what}`)),
  });

  console.log(failed ? `${failed} of ${checks} checks are not as they should be` : `${checks} checks: what one device has, the others get, and nothing goes`);
  process.exitCode = failed ? 1 : 0;
})();

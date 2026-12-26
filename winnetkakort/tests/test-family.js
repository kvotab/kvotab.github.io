/* node winnetkakort/tests/test-family.js - what a family's devices share of
   the store, and how two of them are put together. */
'use strict';

const K = require('../js/winnetkakort-keep.js');
const P = require('../js/winnetkakort-plan.js');
const F = require('../js/winnetkakort-family.js');
const M = require('../../family/js/family-merge.js');
const SYNC = require('../../family/js/family-sync.js');
const tryPart = require('../../family/tests/adapter.js');

let failed = 0, count = 0;
function check(label, got, want) {
  count++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failed++;
}
const plain = x => JSON.parse(JSON.stringify(x));

/* ── A page with nothing drawn ────────────────────────────────────────── */

function page(store = null, me = '') {
  const here = { store: K.clean(store), me, busy: false };
  here.part = F.part({ store: () => here.store, take: s => { here.store = K.clean(plain(s)); }, save: () => { here.store = K.clean(plain(here.store)); }, busy: () => here.busy, me: () => here.me });
  return here;
}
const people = here => Object.values(here.store.profiles);
const who = here => here.store.profiles[here.store.current];
const named = (here, name) => people(here).find(p => p.name === name);

/* What somebody does, as the page does it. */
const DAY = '2026-12-25';
const card = (p, key, kan = true, ms = 1500, day = DAY) => { p.facts[key] = P.nextRecord(p.facts[key], kan, ms, day); P.countCard(p.days, day, kan, ms); };
const add = (here, name) => { const id = K.nextId('p', Object.keys(here.store.profiles), !!here.store.mark); here.store.profiles[id] = K.newProfile(name); here.store.current = id; return id; };
const pile = (here, name, text) => { const id = K.nextId('e', here.store.own.map(o => o.id), !!here.store.mark); here.store.own.push({ id, name, text }); return id; };

/* A family of such pages: sync() brings one in step, as family.js does, and back() gives it what the family had at then(). */
function family() {
  const server = { ver: 0, box: null, then: null };
  let n = 0;
  const newId = () => `id${9999 - ++n}`; // each before the last one, so that the order of ids is not the order of things
  const at = here => {
    here.kept ||= new Map(); here.device ||= newId();
    const net = {
      get: async (box, not) => (server.ver && server.ver !== not ? { ver: server.ver, box: plain(server.box) } : { ver: server.ver }),
      put: async (box, ver, it, less) => { if (ver !== server.ver) return { ok: false, ver: server.ver, box: plain(server.box) }; server.ver = ver + 1; server.box = plain(it); server.less = less; return { ok: true, ver: server.ver }; },
      day: async () => [plain(server.then)],
    };
    return { device: here.device, newId, net, keep: { get: async b => here.kept.get(b) || null, put: async (b, it) => { here.kept.set(b, plain(it)); } } };
  };
  return {
    server,
    then() { server.then = plain(server.box); },
    back: here => SYNC.bringBack('winnetkakort', here.part, at(here), 'then'),
    async sync(...pages) {
      for (const here of pages) {
        here.part.before();
        here.said = await SYNC.run('winnetkakort', here.part, at(here));
      }
    },
  };
}

(async () => {
  /* ── What goes and what stays ───────────────────────────────────────── */
  {
    const f = family(), a = page(), b = page();
    a.store = K.clean({
      current: 'p1', own: [{ id: 'e1', name: 'Läxa', text: '7 · 8' }],
      profiles: {
        p1: { name: 'Kim', look: 'havet', settings: { limit: 8, sound: true, pad: 'av' }, facts: { 'mul:7:8': { n: 3, w: 1, s: 2, t: 900, d: DAY, b: 1 } }, best: { t7: 30000, e1: 4000, e9: 1 }, minute: { e1: 9 }, days: { [DAY]: { n: 12, k: 9, t: 20000 } }, folded: ['mer'], last: 't7', round: { d: DAY, kind: 'hog', ids: ['e1', 't7'], mode: 'skriv', news: 1, done: [['mul:7:8', 'c', 1, 900, '', 0]], left: ['mul:7:9'] } },
        p2: { name: 'Eva' },
      },
    });
    await f.sync(a, b);
    const kim = named(b, 'Kim'), e = b.store.own[0].id;
    check('everybody and their piles are on the other device', [people(b).map(p => p.name), b.store.own.map(o => [o.name, o.text])], [['Kim', 'Eva', 'Jag'], [['Läxa', '7 · 8']]]);
    check('with their cards, days, bests, look and settings', plain([kim.facts, kim.days, kim.best, kim.minute, kim.look, kim.settings.limit, kim.last]), [{ 'mul:7:8': { n: 3, w: 1, s: 2, t: 900, d: DAY, b: 1 } }, { [DAY]: { n: 12, k: 9, t: 20000 } }, { t7: 30000, [e]: 4000 }, { [e]: 9 }, 'havet', 8, 't7']);
    check('and the round that was left, with the piles as they are called there', plain([kim.round.ids, kim.round.left]), [[e, 't7'], ['mul:7:9']]);
    check('the sounds, the keypad and the closed groups are each device\'s own', plain([kim.settings.sound, kim.settings.pad, kim.folded]), [false, 'auto', []]);
    check('nor is any of them sent', [/sound|pad|folded|current|mark/.test(JSON.stringify(f.server.box.data)), /"e\d/.test(JSON.stringify(f.server.box.data))], [false, false]);
    check('and the file does not say that the store is shared', [typeof a.store.mark, 'mark' in JSON.parse(K.toFile(a.store, DAY))], ['string', false]);
    Object.assign(kim.settings, { sound: true, pad: 'pa' }); kim.folded = ['ganger'];
    card(named(a, 'Kim'), 'x');
    await f.sync(a, b);
    check('and what is the device\'s own stays when something comes', plain([Object.keys(named(b, 'Kim').facts).length, named(b, 'Kim').settings.sound, named(b, 'Kim').settings.pad, named(b, 'Kim').folded]), [2, true, 'pa', ['ganger']]);
    check('nothing changes the second time', await (async () => { const was = JSON.stringify([a.store.profiles, b.store.profiles]); await f.sync(a, b, a); return [a.said, b.said, JSON.stringify([a.store.profiles, b.store.profiles]) === was]; })(), ['even', 'even', true]);
  }

  /* ── Whoever uses the device ────────────────────────────────────────── */
  {
    const f = family(), a = page(null, 'Pappa'), b = page(null, 'Kim'), c = page();
    card(who(b), 'mul:7:8');
    await f.sync(b, a, c);
    check('"Jag" is whoever uses the device', [who(b).name, who(a).name], ['Kim', 'Pappa']);
    check('somebody who has not practised is on no other device', [people(a).map(p => p.name).sort(), people(b).map(p => p.name)], [['Kim', 'Pappa'], ['Kim']]);
    check('nobody practises for somebody else by mistake', [who(a).name, who(c).name, people(c).map(p => p.name).sort()], ['Pappa', 'Jag', ['Jag', 'Kim']]);
    const told = [c.part.nameless()];
    card(who(a), 'mul:2:3');
    card(who(c), 'mul:3:3');
    told.push(c.part.nameless());
    await f.sync(a, b, c);
    check('when they have, they are', people(b).map(p => p.name).sort(), ['Kim', 'Pappa']);
    check('"Jag" that nobody has said who it is stays where it is, with what it has done', [people(c).map(p => p.name).sort(), Object.keys(named(c, 'Jag').facts), JSON.stringify(f.server.box).includes('"Jag"')], [['Jag', 'Kim', 'Pappa'], ['mul:3:3'], false]);
    c.store.current = Object.keys(c.store.profiles).find(id => c.store.profiles[id].name === 'Kim');
    card(who(a), 'mul:2:4');
    await f.sync(a, c);
    check('... though it is not the one who is chosen', people(c).map(p => p.name).sort(), ['Jag', 'Kim', 'Pappa']);
    c.me = 'Eva';
    await f.sync(c, a);
    c.store.current = Object.keys(c.store.profiles).find(id => c.store.profiles[id].name === 'Eva') || c.store.current;
    check('until somebody does', [who(c).name, Object.keys(named(a, 'Eva').facts)], ['Eva', ['mul:3:3']]);
    check('the dialog speaks of "Jag" where somebody has practised as that, and nowhere else', [...told, c.part.nameless()], [false, true, false]);
    const d = page(null, 'Pappa');
    await f.sync(d);
    check('on a second device of the same person\'s they are there at once', [who(d).name, Object.keys(who(d).facts), people(d).length], ['Pappa', ['mul:2:3', 'mul:2:4'], 3]);
    const e = page({ current: 'p1', profiles: { p1: { facts: { q: { n: 1, s: 1, d: DAY } } }, p2: { name: 'Kim' } } }, 'Kim');
    await f.sync(e);
    check('nobody gets a name that somebody here has', people(e).map(p => p.name).sort(), ['Eva', 'Jag', 'Kim', 'Pappa']);
  }
  {
    const f = family(), a = page(), b = page();
    a.store.profiles.p1.name = 'Kim'; card(a.store.profiles.p1, 'x');
    b.store.profiles.p1.name = 'kim'; card(b.store.profiles.p1, 'y'); add(b, 'Bo'); card(who(b), 'z');
    await f.sync(a, b, a);
    check('the same name is the same person, another is another, though all are number one', [people(a).map(p => [p.name, Object.keys(p.facts).sort()]), people(b).length], [[['Kim', ['x', 'y']], ['Bo', ['z']]], 2]);
  }
  {
    // What nobody has touched does not undo what somebody has chosen, whichever of the two comes first.
    const f = family(), a = page(null, 'Kim'), b = page(null, 'Kim'), c = page(null, 'Kim');
    for (const x of [a, b, c]) card(who(x), 'x');
    who(b).settings.limit = 8; who(b).look = 'havet';
    who(c).settings.limit = 3; who(c).settings.signs = 'kryss'; who(c).look = 'natt';
    await f.sync(a, b, c, a, b);
    check('what is chosen on one device stands when it meets one where nobody has chosen; of two choices the family\'s', [a, b, c].map(x => [who(x).settings.limit, who(x).settings.signs, who(x).look].join()), Array(3).fill('8,kryss,havet'));
  }
  {
    // A box that holds what is no person and no pile: nobody is stopped by it.
    const f = family(), a = page(null, 'Kim'), b = page(null, 'Eva');
    card(who(a), 'x'); pile(a, 'Läxa', '7 · 8');
    await f.sync(a);
    const odd = { toString: 1, valueOf: 1 };
    Object.assign(f.server.box.data.people, { q1: null, q2: { name: odd, facts: {} }, q3: 'Bo', q4: { name: '  ' } });
    Object.assign(f.server.box.data.piles, { q5: null, q6: { name: odd, text: '1 + 1' }, q7: { name: 'Hög', text: odd } });
    card(who(b), 'y'); pile(b, 'Läxa', '7 · 8'); pile(b, 'Egen', '2 + 2');
    const said = await f.sync(b, a).catch(e => e.message);
    check('nobody is stopped by what is no person or no pile', [said, people(b).map(p => p.name).sort(), Object.keys(named(a, 'Eva').facts), b.store.own.map(o => o.name).sort()], [undefined, ['Eva', 'Kim'], ['y'], ['Egen', 'Läxa', 'Min hög']]);
  }
  {
    const f = family(), a = page(null, 'Kim'), b = page(null, 'Eva');
    card(who(a), 'x');
    for (let i = 0; i < 120; i++) { const id = K.nextId('p', Object.keys(a.store.profiles)); a.store.profiles[id] = K.newProfile(`Elev ${i}`); card(a.store.profiles[id], 'x'); }
    await f.sync(a, b, a);
    check('however many practise on a device, nobody goes when another joins', [people(a).length, people(b).length], [121, 122]);
  }

  /* ── A round that was left ──────────────────────────────────────────── */
  {
    const round = (done, more = {}) => ({ d: DAY, kind: 'hog', ids: ['t7'], mode: 'skriv', news: 1, done: Array.from({ length: done }, (_, i) => [`mul:7:${i}`, 'c', 1, 900, '', 0]), left: ['mul:7:9'], ...more });
    const of = (...pages) => pages.map(x => (r => r && [r.d, r.done.length])(who(x).round));
    const f = family(), a = page(null, 'Kim'), b = page(null, 'Kim');
    card(who(a), 'x'); card(who(b), 'x');
    who(b).round = round(1);
    await f.sync(a, b, a);
    check('a round that was left is there when the device has joined, and on the others', of(a, b), Array(2).fill([DAY, 1]));
    f.then(); who(a).round = null;
    await f.sync(a, b);
    check('when it is done it is offered nowhere', of(a, b), [null, null]);
    check('... which is no loss, and an earlier day does not bring it back', [f.server.less, await f.back(a), ...of(a)], [0, false, null]);
    who(a).round = round(2); who(b).round = round(3);
    await f.sync(a, b, a);
    check('of two rounds of one day the one that had come further', of(a, b), Array(2).fill([DAY, 3]));
    who(a).round = round(9, { d: '2026-12-26' }); who(b).round = round(1, { d: '2026-12-27' });
    await f.sync(b, a, b);
    check('of two days the later one, which is the one that can be gone on with', of(a, b), Array(2).fill(['2026-12-27', 1]));
    who(a).round = round(4, { d: 7 }); f.server.box.data.people[Object.keys(f.server.box.data.people)[0]].round = 'x'; f.server.ver++;
    a.store = K.clean(plain(a.store));
    await f.sync(a, b);
    check('nor is anybody stopped by what is no round', of(a, b), [null, null]);
  }

  /* ── Two at the same time ───────────────────────────────────────────── */
  {
    const f = family(), a = page(null, 'Kim'), b = page(null, 'Kim');
    card(who(a), 'mul:7:8');
    await f.sync(a, b);
    card(who(a), 'mul:7:8', true, 1000); card(who(a), 'mul:2:2');
    card(who(b), 'mul:7:8', false, 7000, '2026-12-26'); card(who(b), 'mul:3:3');
    who(a).best.t7 = 20000; who(b).best.t7 = 15000; who(a).minute.t7 = 20; who(b).minute.t7 = 12;
    await f.sync(a, b, a);
    check('one card on two devices: the last answer, and all of them counted', plain([who(a).facts['mul:7:8'], who(b).facts['mul:7:8']]), Array(2).fill({ n: 3, w: 1, s: 0, t: 7000, d: '2026-12-26', b: 0 }));
    check('a day on two devices is added up', plain([who(a).days[DAY], who(b).days[DAY]]), Array(2).fill({ n: 4, k: 4, t: 5500 }));
    check('the better best counts', plain([who(a).best.t7, who(b).minute.t7]), [15000, 20]);
    card(who(a), 'mul:9:9', false, 5000); card(who(a), 'mul:9:9', true, 1200); card(who(b), 'mul:9:9', true, 1200); card(who(a), 'mul:9:8', true, 800); card(who(b), 'mul:9:8', true, 800);
    await f.sync(a, b, a);
    check('a card that is new on both since they met is counted on both, though they did the same', plain([a, b].map(x => ['mul:9:9', 'mul:9:8'].map(k => [who(x).facts[k].n, who(x).facts[k].w]))), Array(2).fill([[3, 1], [2, 0]]));
    const c = page(null, 'Kim');
    c.store = K.clean(plain(a.store)); delete c.store.mark;
    await f.sync(c, a);
    check('but what one device has from a file of the other\'s is not counted twice', plain([c, a].map(x => [who(x).facts['mul:9:9'].n, who(x).days[DAY].n])), Array(2).fill([3, 9]));
  }
  {
    const f = family(), a = page(null, 'Pappa'), b = page(null, 'Kim');
    const id = pile(a, 'Glosor', '1 + 1\n2 + 2');
    await f.sync(a, b);
    a.store.own.find(o => o.id === id).text = '1 + 1\n2 + 2\n3 + 3';
    b.store.own[0].text = '1 + 1\n9 + 9\n2 + 2'; b.store.own[0].name = 'Läxa';
    await f.sync(a, b, a);
    check('two who write in one pile: the lines of both', plain([a.store.own[0], b.store.own[0]].map(o => [o.name, o.text])), Array(2).fill(['Läxa', '1 + 1\n9 + 9\n2 + 2\n3 + 3']));
    a.store.own[0].text = 'Hur många ben har en spindel? = 6';
    await f.sync(a, b);
    a.store.own[0].text = 'Hur många ben har en spindel? = 8'; b.store.own[0].text += '\n4 + 4';
    await f.sync(a, b, a);
    check('a line that one puts right while the other writes on', [a, b].map(x => x.store.own[0].text.split('\n').sort()), Array(2).fill(['4 + 4', 'Hur många ben har en spindel? = 8']));
    for (const [here, letter] of [[a, 'a'], [b, 'b']]) for (const i of [1, 2, 3]) pile(here, letter + i, `${i} + 1`);
    await f.sync(a, b, a);
    check('two who add piles: each one\'s in the order they were written', plain([a, b].map(x => x.store.own.map(o => o.name).join(' '))), Array(2).fill('Läxa b1 b2 b3 a1 a2 a3'));
    const c = page(null, 'Bo');
    pile(c, 'a1', '1 + 1'); pile(c, 'a1', '5 + 5');
    await f.sync(c);
    check('the same pile on a new device is the same pile, and another of the same name is another', plain(c.store.own.filter(o => o.name === 'a1').map(o => o.text)), ['1 + 1', '5 + 5']);
  }

  /* ── Taken away ─────────────────────────────────────────────────────── */
  {
    const f = family(), a = page(null, 'Kim'), b = page(null, 'Pappa');
    card(who(a), 'x'); add(a, 'Bo'); card(who(a), 'y'); a.store.current = Object.keys(a.store.profiles)[0];
    const e = pile(a, 'Läxa', '7 · 8'); who(a).best[e] = 5000;
    await f.sync(a, b);
    const bo = Object.keys(b.store.profiles).find(id => b.store.profiles[id].name === 'Bo');
    delete b.store.profiles[bo];
    const cia = add(b, 'Cia');
    K.dropPile(b.store, b.store.own[0].id);
    const e2 = pile(b, 'Ny', '1 + 1');
    await f.sync(b, a);
    check('somebody who is removed goes everywhere, and a new one is not taken for them', [people(a).map(p => p.name), cia !== bo, Object.keys(named(a, 'Cia').facts)], [['Kim', 'Cia'], true, []]);
    check('so does a pile, with its bests, and the next is not taken for it', plain([a.store.own.map(o => o.name), who(a).best, e2 !== e]), [['Ny'], {}, true]);
    // Starting over: the person stays, and all they had done goes.
    const p = who(a);
    a.store.profiles[a.store.current] = { ...K.newProfile(p.name, p.settings), look: p.look };
    await f.sync(a, b);
    check('starting over goes for all devices', plain([named(b, 'Kim').facts, named(b, 'Kim').days]), [{}, {}]);
    // The last one is taken away from elsewhere.
    for (const id of Object.keys(b.store.profiles)) if (b.store.profiles[id].name !== 'Pappa') delete b.store.profiles[id];
    await f.sync(b, a, b, a);
    check('when everybody is removed the page has whoever uses it', [people(a).map(x => x.name), Object.keys(who(a).facts), Object.keys(f.server.box.data.people)], [['Kim'], [], []]);
  }
  {
    // A store that is not the one that was shared: nothing in it is taken for removed.
    const f = family(), a = page(null, 'Kim'), b = page(null, 'Pappa');
    card(who(a), 'x'); pile(a, 'Läxa', '7 · 8');
    await f.sync(a, b);
    a.store = K.clean(null);
    await f.sync(a, b);
    check('a browser that has forgotten all gets it back', [Object.keys(who(a).facts), a.store.own.length, people(a).map(p => p.name), people(b).map(p => p.name).sort()], [['x'], 1, ['Kim'], ['Kim', 'Pappa']]);
    const file = K.fromFile(K.toFile(K.clean({ profiles: { p1: { name: 'Bo', facts: { q: { n: 1, s: 1, d: DAY } } } }, own: [{ id: 'e1', name: 'Fil', text: '1 + 1' }] }), DAY));
    K.merge(a.store, file);
    await f.sync(a, b);
    check('what is read from a file is added for all, and takes nothing away', [people(b).map(p => p.name).sort(), b.store.own.map(o => o.name).sort()], [['Bo', 'Kim', 'Pappa'], ['Fil', 'Läxa']]);
    const gone = b.store.own.find(o => o.name === 'Fil').id;
    K.dropPile(b.store, gone);
    await f.sync(b);
    K.merge(b.store, K.fromFile(K.toFile(K.clean({ own: [{ id: gone, name: 'En annan', text: '3 + 3' }] }), DAY)));
    await f.sync(b, a);
    check('nor is one from a file taken for one that is gone', [a, b].map(x => x.store.own.map(o => `${o.name}: ${o.text}`).sort()), Array(2).fill(['En annan: 3 + 3', 'Läxa: 7 · 8']));
    // The file is another of the family's devices': what is in it is known to the family already.
    for (let i = 0; i < 4; i++) card(named(a, 'Kim'), 'x', i > 0, 1500, '2026-12-26');
    const theirs = K.fromFile(K.toFile(a.store, DAY));
    await f.sync(a);
    K.merge(b.store, theirs);
    await f.sync(b, a);
    check('what the family knows already is not counted once more', plain([a, b].map(x => [named(x, 'Kim').facts.x.n, named(x, 'Kim').facts.x.w, named(x, 'Kim').days['2026-12-26'].n])), Array(2).fill([5, 1, 4]));
    check('numbers that nobody has had', [...Object.keys(a.store.profiles), ...a.store.own.map(o => o.id)].filter(id => !/^[pe]\d{1,6}$/.test(id)), []);
  }
  {
    // More piles than there is room for: the same ones on each device, and none is lost.
    const f = family(), a = page(null, 'Kim'), b = page(null, 'Bo');
    for (let i = 0; i < 25; i++) { pile(a, `a${i}`, '1 + 1'); pile(b, `b${i}`, '2 + 2'); }
    await f.sync(a, b, a, b);
    check('forty piles fit', [a.store.own.length, b.store.own.length, a.store.own.map(o => o.name).join() === b.store.own.map(o => o.name).join(), Object.keys(f.server.box.data.piles).length], [40, 40, true, 50]);
    for (let i = 0; i < 12; i++) K.dropPile(a.store, a.store.own[0].id);
    await f.sync(a, b, a);
    check('and when some go the others come', [a.store.own.length, Object.keys(f.server.box.data.piles).length], [38, 38]);
  }

  /* ── An earlier day ─────────────────────────────────────────────────── */
  {
    const f = family(), a = page(null, 'Kim'), b = page(null, 'Pappa');
    card(who(a), 'x', true, 1500, '2026-12-26'); card(who(a), 'x', true, 1500, '2026-12-26');
    const e = pile(a, 'Djur', 'Hur många ben har en spindel? = 6\nHur många ben har en myra? = 6\n7 · 8\n9 · ? = 63'); pile(a, 'Bort', '1 + 1');
    who(a).settings.limit = 8;
    await f.sync(a, b);
    f.then();
    a.store.own.find(o => o.id === e).text = 'Hur många ben har en spindel? = 8\n9 · ? = 72'; K.dropPile(a.store, a.store.own.find(o => o.name === 'Bort').id);
    who(a).facts.x = P.nextRecord(null, false, 9000, '2026-12-26'); who(a).settings.limit = 12;
    await f.sync(a, b);
    check('an earlier day brings back what has been taken away since', [await f.back(a), a.store.own.map(o => o.name)], [true, ['Djur', 'Bort']]);
    check('but not a line that has been put right since, beside the right one', a.store.own[0].text.split('\n'), ['Hur många ben har en spindel? = 8', '9 · ? = 72', 'Hur många ben har en myra? = 6', '7 · 8', '9 · ? = 63']);
    check('and what is here now stands as it is', plain([who(a).facts.x, who(a).settings.limit]), [{ ...plain(P.nextRecord(null, false, 9000, '2026-12-26')), n: 2 }, 12]);
    await f.sync(a, b);
    check('for all devices', [b.store.own.map(o => [o.name, o.text.split('\n').length]), await f.back(b)], [[['Djur', 5], ['Bort', 1]], false]);
  }

  /* ── Anything, in any order ─────────────────────────────────────────── */
  const names = ['Kim', 'Eva', 'Bo'], any = (list, rnd) => list[Math.floor(rnd() * list.length)];
  let n = 0;
  const mine = here => people(here).filter(p => p.name !== 'Jag');
  await tryPart({
    page: () => page({ profiles: { p1: { name: 'Kim' } } }), check, rounds: Number(process.argv[2]) || 60, seed: Number(process.argv[3]) || 1,
    adds: [
      (here, rnd) => { const p = any(mine(here), rnd); if (p) card(p, `k${++n}`, rnd() < 0.7, 500 + Math.floor(rnd() * 9000), `2026-12-${10 + Math.floor(rnd() * 15)}`); },
      (here, rnd) => { const p = any(mine(here), rnd); if (p) card(p, any(['a', 'b', 'c'], rnd), rnd() < 0.7, 900, `2026-12-${10 + Math.floor(rnd() * 15)}`); },
      (here, rnd) => { const name = any(names, rnd); if (!named(here, name)) add(here, name); },
      (here) => { pile(here, `Hög ${++n}`, `${n} + 1`); },
      (here, rnd) => { const o = any(here.store.own, rnd), p = any(mine(here), rnd); if (o && p) p.best[o.id] = 1000 + Math.floor(rnd() * 9000); },
      (here, rnd) => { const p = any(mine(here), rnd); if (p) { p.settings.limit = any(K.CHOICES.limit, rnd); p.settings.sound = rnd() < 0.5; p.look = any(['havet', 'natt', 'rymden'], rnd); } },
      (here, rnd) => { const p = any(mine(here), rnd), o = any(here.store.own, rnd); if (p) p.round = { d: DAY, kind: 'hog', ids: ['t7', ...(o ? [o.id] : [])], mode: 'skriv', news: 0, done: [['mul:7:8', 'c', 1, 900, '', 0]], left: [`l${++n}`] }; },
    ],
    acts: [
      (here, rnd) => { const ids = Object.keys(here.store.profiles); if (ids.length > 1) { delete here.store.profiles[any(ids, rnd)]; here.store.current = Object.keys(here.store.profiles)[0]; } },
      (here, rnd) => { const o = any(here.store.own, rnd); if (o) K.dropPile(here.store, o.id); },
      (here, rnd) => { const o = any(here.store.own, rnd); if (o) { o.text += `\n${++n} + 2`; if (rnd() < 0.3) o.name = `Namn ${n}`; } },
      (here, rnd) => { const id = any(Object.keys(here.store.profiles), rnd), p = here.store.profiles[id]; here.store.profiles[id] = K.newProfile(p.name, p.settings); },
    ],
    things: box => [...Object.values(box.people).flatMap(p => Object.keys(p.facts).map(k => `${p.name} ${k}`)), ...Object.values(box.piles).map(o => o.name)],
  });

  console.log(`\n${count - failed} of ${count} checks passed`);
  process.exitCode = failed ? 1 : 0;
})();

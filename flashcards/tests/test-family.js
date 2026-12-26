/* node flashcards/tests/test-family.js - what a family's devices share of the
   store, and how two of them are put together.
   test-family.js 200 7 tries 200 rounds at random, from the seed 7. */
'use strict';

const W = require('../js/flashcards-words.js');
const S = require('../js/flashcards-store.js');
const F = require('../js/flashcards-family.js');
const SYNC = require('../../family/js/family-sync.js');
const tryPart = require('../../family/tests/adapter.js');

let failed = 0, count = 0;
function check(label, got, want = true) {
  count++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failed++;
}
const plain = x => JSON.parse(JSON.stringify(x));

/* ── A page with nothing drawn ────────────────────────────────────────── */

/* What it keeps goes through the page's own check each time, as it does in a browser. */
function page(store = null, me = '') {
  const here = { store: S.clean(store), me, busy: false, kept: '', takes: 0 };
  const keep = (s) => { here.store = S.clean(plain(s)); here.kept = JSON.stringify(here.store); };
  here.save = () => keep(here.store);
  here.part = F.part({ store: () => here.store, take: (s, back) => { here.back = back; here.takes++; keep(s); }, save: here.save, busy: () => here.busy, me: () => here.me });
  return here;
}
const people = here => Object.values(here.store.profiles);
const who = here => here.store.profiles[here.store.current];
const named = (here, name) => people(here).find(p => p.name === name);
const names = here => people(here).map(p => p.name).sort();
const lists = here => here.store.lists.map(l => l.name);
const listed = (here, name) => here.store.lists.find(l => l.name === name);
const words = l => l.words.map(w => w.join('=')).join(' ');

/* What somebody does, as the page does it. */
const [DAY, NEXT, AFTER] = ['2026-12-25', '2026-12-26', '2026-12-27'];
const word = (p, key, kan = true, day = DAY) => { p.facts[key] = W.nextStat(p.facts[key], kan, day); S.countDay(p, day); };
const add = (here, name) => { const id = S.nextProfileId(here.store); here.store.profiles[id] = S.newProfile(name); here.store.current = id; return id; };
const write = (here, name, text, more = {}) => { const id = S.nextListId(here.store); here.store.lists.push(plain({ id, name, lang: 'en', words: text.split(' ').map(w => w.split('=')), day: DAY, ...more })); return id; };
const drop = (here, name) => { here.store.lists = here.store.lists.filter(l => l.name !== name); };
const anew = (here, name) => Object.assign(named(here, name), { facts: {}, days: {}, open: null });
const leave = (here, name, open) => { named(here, name).open = { lang: 'en', day: DAY, title: 'Djur', ids: ['djur'], ...open }; };
const round = (cards, i, more = {}) => ({ kind: 'round', cards, i, kan: Array.from({ length: i }, (_, k) => k), ova: [], ...more });
const quiz = (cards, typed, more = {}) => ({ kind: 'test', cards, typed, ...more });
const left = p => p.open && [p.open.kind, p.open.i === undefined ? p.open.typed.join() : p.open.i, p.open.cards.map(c => c[1]).join()];

let unkept = 0; // how often a page knew something that it had not kept

/* A family of such pages: sync() brings each in step, as family.js does, and
   back() what there was on an earlier day (then). */
function family() {
  const server = { ver: 0, box: null, then: null };
  let n = 0;
  const newId = () => `id${9999 - ++n}`; // each before the last one, so that the order of ids is not the order of things
  const at = (here) => {
    here.known ||= new Map(); here.device ||= newId();
    const net = {
      get: async (box, not) => (server.ver && server.ver !== not ? { ver: server.ver, box: plain(server.box) } : { ver: server.ver }),
      put: async (box, ver, it, less) => { if (ver !== server.ver) return { ok: false, ver: server.ver, box: plain(server.box) }; server.ver = ver + 1; server.box = plain(it); server.less = less; return { ok: true, ver: server.ver }; },
      day: async () => [plain(server.then)],
    };
    return { device: here.device, newId, net, keep: { get: async b => here.known.get(b) || null, put: async (b, it) => { here.known.set(b, plain(it)); } } };
  };
  const f = {
    server,
    async sync(...pages) {
      for (const here of pages) {
        here.save();
        here.part.before();
        here.said = await SYNC.run('flashcards', here.part, at(here));
        if (JSON.stringify(here.store) !== here.kept) unkept++;
      }
    },
    back: here => SYNC.bringBack('flashcards', here.part, at(here), 1),
    /* How many times round until nobody has anything more to send or to take in. */
    async rest(...pages) {
      for (let i = 0; i < 6; i++) {
        const { ver } = server;
        await f.sync(...pages);
        if (server.ver === ver && pages.every(p => p.said === 'even')) return i;
      }
      return 'never';
    },
  };
  return f;
}
/* Two devices that have met, with Kim on both. */
async function two(store = null) {
  const f = family(), a = page(store, 'Kim'), b = page(null, 'Eva');
  word(who(a), 'x', true, '2026-12-01');
  await f.sync(a, b);
  return [f, a, b];
}

(async () => {
  /* ── What goes and what stays ───────────────────────────────────────── */
  {
    const facts = { 'en|till|dog|hund': { n: 5, w: 0, box: 3, d: DAY, s: 2 }, 'en|fran|a / b|"å"': { n: 2, w: 1, box: 2, d: '2026-12-20' }, constructor: { n: 3, w: 3, box: 1, d: DAY } };
    const settings = { lang: 'es', dir: 'blandat', mode: 'bygg', count: 10, pics: false, speak: false, accents: 'krav', article: 'krav', sound: true, look: 'havet', voiceEn: 'Daniel', voiceEs: 'Paulina' };
    const f = family(), a = page({
      current: 'p1', draft: { list: 'l1', lang: 'en', name: 'Vecka 51', text: 'hund = hound' },
      lists: [{ id: 'l1', name: 'Vecka 51', lang: 'en', words: [['hund', 'dog'], ['katt', 'cat']], day: '2026-12-14' }, { id: 'l2', name: 'Djur', lang: 'es', words: [['hund', 'el perro']] }],
      profiles: { p1: { name: 'Kim', settings, facts, days: { [DAY]: 12 }, open: { lang: 'en', day: DAY, title: 'Vecka 51 och Djur', ids: ['l1', 'djur'], ...round([['k1', 'l1'], ['k2', 'djur']], 1) } }, p2: { name: 'Eva' } },
    }), b = page();
    await f.sync(a, b);
    const kim = named(b, 'Kim'), box = f.server.box.data;
    check('everybody and the lists are on the other device', [names(b), b.store.lists.map(({ id, ...l }) => l)],
      [['Eva', 'Jag', 'Kim'], [{ name: 'Djur', lang: 'es', words: [['hund', 'el perro']] }, { name: 'Vecka 51', lang: 'en', words: [['hund', 'dog'], ['katt', 'cat']], day: '2026-12-14' }]]);
    check('with all they know, letter for letter, and the days', plain([kim.facts, kim.days]), [facts, { [DAY]: 12 }]);
    check('and with how they practise', ['dir', 'mode', 'count', 'pics', 'accents', 'article', 'look'].map(k => kim.settings[k]), ['blandat', 'bygg', 10, false, 'krav', 'krav', 'havet']);
    check('the round that was left is there, and says the list as it is called there', [left(kim), kim.open.ids], [['round', 1, `${listed(b, 'Vecka 51').id},djur`], [listed(b, 'Vecka 51').id, 'djur']]);
    check('the language, the sounds and the voices are each device\'s own', ['lang', 'speak', 'sound', 'voiceEn', 'voiceEs'].map(k => [settings[k], kim.settings[k], named(a, 'Kim').settings[k]]), [['es', 'en', 'es'], [false, true, false], [true, false, true], ['Daniel', '', 'Daniel'], ['Paulina', '', 'Paulina']]);
    check('nor are they sent, or anything else of the device\'s', [Object.keys(Object.values(box.people)[0]).sort().join(), Object.keys(Object.values(box.people)[0].settings).sort().join(), Object.keys(box).sort().join(), /hound|"[pl]\d+"|mark/.test(JSON.stringify(box))],
      ['days,facts,name,open,settings', 'accents,article,count,dir,look,mode,pics', 'lists,order,people', false]);
    check('and somebody with nothing left has nothing to say of it', Object.values(box.people).map(p => 'open' in p), [true, false]);
    Object.assign(kim.settings, { lang: 'es', sound: true, voiceEs: 'Monica' });
    b.store.draft = { list: '', lang: 'es', name: 'Hemma', text: 'ko = la vaca' };
    b.store.news = [b.store.lists[0].id];
    word(named(a, 'Kim'), 'new');
    await f.sync(a, b);
    check('what is the device\'s own stays when something comes', [Object.keys(named(b, 'Kim').facts).length, ...['lang', 'sound', 'voiceEs'].map(k => named(b, 'Kim').settings[k]), b.store.draft.name, b.store.news.length, who(b).name], [4, 'es', true, 'Monica', 'Hemma', 1, 'Jag']);
    check('nothing changes the second time', await (async () => { const was = JSON.stringify([a.store, b.store]); await f.sync(a, b, a); return [a.said, b.said, JSON.stringify([a.store, b.store]) === was]; })(), ['even', 'even', true]);
    check('no theme of the page can be taken for a list', ['en', 'es'].flatMap(l => W.topicsFor(l).flatMap(g => g.topics.map(t => t.id))).filter(id => /^l(:|\d+$)/.test(id)), []);
  }

  /* ── Whoever uses the device ────────────────────────────────────────── */
  {
    const f = family(), a = page(null, 'Pappa'), b = page(null, 'Kim'), c = page();
    word(who(b), 'x');
    await f.sync(b, a, c);
    check('"Jag" is whoever uses the device', [who(b).name, who(a).name], ['Kim', 'Pappa']);
    check('somebody who has not practised is on no other device', [names(a), names(b)], [['Kim', 'Pappa'], ['Kim']]);
    check('nobody practises for somebody else by mistake', [who(a).name, who(c).name, names(c)], ['Pappa', 'Jag', ['Jag', 'Kim']]);
    const told = [c.part.nameless()];
    word(who(a), 'y');
    word(who(c), 'z');
    told.push(c.part.nameless());
    await f.sync(a, b, c);
    check('when they have, they are', names(b), ['Kim', 'Pappa']);
    check('"Jag" that nobody has said who it is stays where it is, with what it has done', [names(c), Object.keys(named(c, 'Jag').facts), JSON.stringify(f.server.box).includes('"Jag"')], [['Jag', 'Kim', 'Pappa'], ['z'], false]);
    c.store.current = Object.keys(c.store.profiles).find(id => c.store.profiles[id].name === 'Kim');
    word(who(a), 'y2');
    await f.sync(a, c);
    check('... though it is not the one who is chosen', names(c), ['Jag', 'Kim', 'Pappa']);
    const cc = page();
    await f.sync(cc);
    cc.store.current = Object.keys(cc.store.profiles).find(id => cc.store.profiles[id].name === 'Kim');
    word(who(a), 'y3');
    await f.sync(a, cc);
    check('one who has done nothing is not there any more when somebody else has been chosen', names(cc), ['Kim', 'Pappa']);
    c.me = 'Eva';
    await f.sync(c, a);
    check('until somebody does', [names(c), Object.keys(named(a, 'Eva').facts)], [['Eva', 'Kim', 'Pappa'], ['z']]);
    check('the dialog speaks of "Jag" where somebody has practised as that, and nowhere else', [...told, c.part.nameless()], [false, true, false]);
    const d = page(null, 'Pappa');
    await f.sync(d);
    check('on a second device of the same person\'s they are there at once', [who(d).name, Object.keys(who(d).facts), people(d).length], ['Pappa', ['y', 'y2', 'y3'], 3]);
    const e = page({ current: 'p1', profiles: { p1: { facts: { q: { n: 1, w: 0, box: 3, d: DAY } } }, p2: { name: 'Kim' } } }, 'Kim');
    await f.sync(e);
    check('nobody gets a name that somebody here has', names(e), ['Eva', 'Jag', 'Kim', 'Pappa']);
    const g = page(null, 'Mamma');
    g.busy = true;
    await f.sync(g);
    check('in the middle of something they get their name, and nothing else is changed', [names(g), g.said, g.takes], [['Mamma'], 'waiting', 0]);
    /* Somebody the family knows calls themselves that. */
    named(a, 'Kim').name = 'Jag';
    const h = page();
    word(who(h), 'hers');
    await f.sync(a, h);
    check('two that nobody has a name for are not taken for one', people(h).filter(p => p.name === 'Jag').map(p => Object.keys(p.facts).join()).sort(), ['hers', 'x']);
  }

  /* ── The first time two meet ────────────────────────────────────────── */
  {
    const f = family(), a = page(null, 'Pappa'), b = page();
    a.store.profiles.p1.name = 'Kim'; word(named(a, 'Kim'), 'x'); word(named(a, 'Kim'), 'both', false);
    b.store.profiles.p1.name = ' kim'; word(b.store.profiles.p1, 'y'); for (const day of [DAY, NEXT]) word(b.store.profiles.p1, 'both', true, day);
    Object.assign(named(a, 'Kim').settings, { look: 'havet', dir: 'fran' });
    Object.assign(b.store.profiles.p1.settings, { look: 'rymden', mode: 'bygg', count: 0, pics: false });
    add(b, 'Bo'); word(who(b), 'z');
    write(a, 'Vecka 51', 'hund=dog katt=cat', { day: '2026-12-14' }); write(a, 'Djur', 'ko=cow');
    write(b, 'Läxa', 'hund=dog katt=cat', { day: undefined }); write(b, 'Djur', 'ko=cow gris=pig'); write(b, 'Djur', 'ko=cow', { lang: 'es' });
    await f.sync(a, b, a);
    const kim = named(a, 'Kim');
    check('the same name is the same person, another is another, though all are number one', [names(a), Object.keys(kim.facts).sort(), names(b)], [['Bo', 'Kim'], ['both', 'x', 'y'], ['Bo', 'Kim']]);
    check('a word that both have practised is as whoever asked it last has it; nothing is added up, for the one may have it from a file of the other', [plain(kim.facts.both), plain(kim.days)], [{ n: 2, w: 1, box: 3, d: NEXT }, { [DAY]: 2, [NEXT]: 1 }]);
    check('what somebody has chosen is not undone by what nobody has touched, on either side; else it is as the family has it', [a, b].map(x => ['look', 'dir', 'mode', 'count', 'pics', 'accents'].map(k => named(x, 'Kim').settings[k])), Array(2).fill(['havet', 'fran', 'bygg', 0, false, 'valfri']));
    check('the same words in the same language are the same list, by the family\'s name; a list with one word more is another, and so is one in another language', [a, b].map(x => x.store.lists.map(l => `${l.name} ${l.lang} ${words(l)}`).sort()), Array(2).fill(['Djur en ko=cow', 'Djur en ko=cow gris=pig', 'Djur es ko=cow', 'Vecka 51 en hund=dog katt=cat']));
    check('and the day it was made comes along', listed(b, 'Vecka 51').day, '2026-12-14');
    check('the two are at rest after that', await f.rest(a, b), 0);
    const c = page(plain({ ...a.store, mark: undefined }), 'Mamma');
    await f.sync(c, a);
    check('nothing is counted twice when a device has it all from a file', [plain(named(a, 'Kim').facts.both), plain(named(c, 'Kim').days), a.store.lists.length, c.store.lists.length], [{ n: 2, w: 1, box: 3, d: NEXT }, { [DAY]: 2, [NEXT]: 1 }, 4, 4]);
  }

  /* ── Two at the same time ───────────────────────────────────────────── */
  {
    const [f, a, b] = await two();
    for (const day of ['2026-12-02', '2026-12-10']) for (const key of ['known', 'down']) word(named(a, 'Kim'), key, true, day);
    await f.sync(a, b);
    word(named(a, 'Kim'), 'known', true, '2026-12-18');
    word(named(a, 'Kim'), 'down', true); word(named(b, 'Kim'), 'down', false, NEXT);
    word(named(a, 'Kim'), 'up', false); word(named(b, 'Kim'), 'up', false); word(named(b, 'Kim'), 'up', true, NEXT);
    word(named(a, 'Kim'), 'first', true); word(named(b, 'Kim'), 'first', true);
    word(named(a, 'Kim'), 'later', false, NEXT); word(named(b, 'Kim'), 'later', true);
    await f.sync(a, b, a);
    const facts = key => [a, b].map(x => plain(named(x, 'Kim').facts[key]));
    check('a word goes down a box when the last answer was wrong, whatever was known before; all the answers are counted', facts('down'), Array(2).fill({ n: 4, w: 1, box: 1, d: NEXT }));
    check('and up when it was right', facts('up'), Array(2).fill({ n: 3, w: 2, box: 2, d: NEXT }));
    check('whichever of the two shares first', facts('later'), Array(2).fill({ n: 2, w: 1, box: 1, d: NEXT }));
    check('a word that was new to both and right on both has been asked twice and never missed', facts('first'), Array(2).fill({ n: 2, w: 0, box: 3, d: DAY }));
    check('one that only one of them has practised is as that one has it, with how long it waits', facts('known'), Array(2).fill({ n: 3, w: 0, box: 3, d: '2026-12-18', s: 1 }));
    word(named(b, 'Kim'), 'known', true, AFTER);
    await f.sync(b, a);
    check('never missed is never missed, so it stays in the third box, and still waits as long', facts('known'), Array(2).fill({ n: 4, w: 0, box: 3, d: AFTER, s: 1 }));
    check('the cards of a day are added up', [a, b].map(x => plain(named(x, 'Kim').days)), Array(2).fill({ '2026-12-01': 1, '2026-12-02': 2, '2026-12-10': 2, '2026-12-18': 1, [DAY]: 6, [NEXT]: 3, [AFTER]: 1 }));
    named(a, 'Kim').settings.mode = 'vand'; named(b, 'Kim').settings.count = 30; named(b, 'Kim').name = 'Kim L';
    await f.sync(a, b, a);
    check('one changes one setting, the other another and the name: all three are changed', [a, b].map(x => (p => [p.settings.mode, p.settings.count])(named(x, 'Kim L'))), Array(2).fill(['vand', 30]));
    named(a, 'Kim L').settings.mode = 'skriv';
    await f.sync(a, b);
    check('back to what it was from the beginning is a choice too', named(b, 'Kim L').settings.mode, 'skriv');
  }
  {
    const [f, a, b] = await two();
    await f.sync(a);
    for (const x of [a, b]) word(named(x, 'Kim'), 'x', true, NEXT);
    await f.sync(a, b, a);
    check('two who have done just the same have done it twice', [a, b].map(x => (p => [p.facts.x.n, p.days[NEXT]])(named(x, 'Kim'))), Array(2).fill([3, 2]));
    add(a, 'Bo'); word(who(a), 'y'); for (const name of ['Dan', 'Fia']) { add(a, name); word(who(a), 'z'); }
    add(b, 'Cia'); word(who(b), 'z'); add(b, 'Bo'); word(who(b), 'y');
    await f.sync(a, b, a);
    check('somebody who is new to both, by the same name: one, with the days of both', [a, b].map(x => (p => [names(x).filter(n => n === 'Bo').length, p.facts.y.n, plain(p.days)])(named(x, 'Bo'))), Array(2).fill([1, 2, { [DAY]: 2 }]));
    check('and all are in one order, as they were added', [a, b].map(x => people(x).map(p => p.name).filter(n => n !== 'Eva').join()), Array(2).fill('Kim,Cia,Bo,Dan,Fia'));
  }
  {
    const [f, a, b] = await two();
    write(a, 'Vecka 52', 'hund=dog katt=cat ko=cow');
    await f.sync(a, b);
    /* A parent puts words in, takes one out and gives it another name; a child adds an answer in a round. */
    Object.assign(listed(a, 'Vecka 52'), { name: 'Djur v 52', words: [['hund', 'dog'], ['gris', 'pig'], ['katt', 'cat'], ['häst', 'horse']] });
    listed(b, 'Vecka 52').words[1] = ['katt', 'cat / kitty'];
    await f.sync(a, b, a);
    check('two who change one list: what either has done is in it', [a, b].map(x => words(listed(x, 'Djur v 52'))), Array(2).fill('hund=dog katt=cat / kitty gris=pig häst=horse'));
    listed(a, 'Djur v 52').words = [['hund', 'dog']];
    listed(b, 'Djur v 52').words = [['gris', 'pig']];
    await f.sync(a, b, a);
    check('two who leave one word each, not the same: a list always has a word', [a, b].map(x => words(listed(x, 'Djur v 52'))), Array(2).fill('gris=pig'));
    write(a, 'Samma', 'a=b c=d'); write(b, 'Samma', 'a=b c=d'); write(b, 'Samma', 'a=b');
    await f.sync(a, b, a);
    check('one list written on both, from the same link, is one; another with the same name is another', [a, b].map(x => x.store.lists.filter(l => l.name === 'Samma').map(words)), Array(2).fill(['a=b c=d', 'a=b']));
    check('and they are at rest', await f.rest(a, b), 0);
  }

  {
    /* The clock of one of them has been a year ahead. */
    const [f, a, b] = await two(), LATE = '2027-12-24';
    for (const key of ['x', 'y']) word(named(a, 'Kim'), key, true, LATE);
    await f.sync(a, b);
    check('what was answered on a day that has not come is asked for today, and that day is none in a row', [['x', 'y'].map(key => W.isDue(named(b, 'Kim').facts[key], DAY)), S.inARow(named(b, 'Kim'), DAY)], [[true, true], 0]);
    word(named(b, 'Kim'), 'x', false); word(named(a, 'Kim'), 'y', false);
    await f.sync(b, a, b);
    check('the next answer is the last one, wherever it is given', [a, b].map(x => ['x', 'y'].map(key => (({ d, box }) => [d, box])(named(x, 'Kim').facts[key]))), Array(2).fill([[DAY, 1], [DAY, 1]]));
    const wrote = (here, name, day) => S.addList(here.store, { name, lang: 'en', words: [[name, 'x']] }, day);
    for (const name of ['Ett', 'Två']) wrote(a, name, LATE);
    await f.sync(a, b);
    wrote(b, 'Vecka 1', NEXT);
    await f.sync(b, a, b);
    check('nor is a list from such a day the newest for ever: one that is written after it comes after it, on both', [a, b].map(x => lists(x).join()), Array(2).fill('Ett,Två,Vecka 1'));
  }

  /* ── The newest first ───────────────────────────────────────────────── */
  for (const joins of ['the computer', 'the tablet']) {
    /* Lists that say no day are from before the page noted it. */
    const f = family(), computer = page(null, 'Pappa'), tablet = page(null, 'Kim');
    for (const n of [48, 49]) write(tablet, `Vecka ${n}`, `t${n}=x`, { day: undefined });
    write(computer, 'Gammal', 'g=x', { day: undefined });
    write(computer, 'Vecka 52', 'ny=new'); write(tablet, 'Vecka 51', 't51=x', { day: '2026-12-14' });
    await (joins === 'the computer' ? f.sync(tablet, computer, tablet) : f.sync(computer, tablet, computer));
    check(`the list made last is last in the store, first on the page, on both, when ${joins} joins`, [tablet, computer].map(x => lists(x).slice(-2).join()), Array(2).fill('Vecka 51,Vecka 52'));
    check('and the others are there', lists(tablet).slice(0, -2).sort().join(), 'Gammal,Vecka 48,Vecka 49');
    for (const n of [1, 2]) write(tablet, `Egen ${n}`, `e${n}=x`); for (const n of [1, 2, 3]) write(computer, `Fler ${n}`, `f${n}=x`, { day: n < 3 ? DAY : NEXT });
    await f.sync(tablet, computer, tablet);
    check('one that comes is after those that are older, and those of one day as they were written', [tablet, computer].map(x => lists(x).slice(-6).join()), Array(2).fill('Vecka 52,Fler 1,Fler 2,Egen 1,Egen 2,Fler 3'));
  }

  /* ── What was left before its end ───────────────────────────────────── */
  {
    const [f, a, b] = await two();
    const deck = [['k1', 'djur'], ['k2', 'djur'], ['k3', 'djur']];
    const both = () => [a, b].map(x => left(named(x, 'Kim')));
    leave(a, 'Kim', round(deck, 1));
    await f.sync(a, b);
    leave(b, 'Kim', round(deck, 2));
    await f.sync(b, a);
    check('a round that is gone on with elsewhere is as far as it has come', both(), Array(2).fill(['round', 2, 'djur,djur,djur']));
    named(a, 'Kim').open = null;
    await f.sync(a, b);
    check('when it is done it is offered nowhere', both(), [null, null]);
    leave(a, 'Kim', quiz(deck, ['el perro', '', ''])); leave(b, 'Kim', round(deck, 1));
    await f.sync(a, b, a);
    check('of two left on one day the test with words written in it: they are nowhere else', both(), Array(2).fill(['test', 'el perro,,', 'djur,djur,djur']));
    leave(a, 'Kim', quiz(deck.slice(1), ['x', ''])); leave(b, 'Kim', quiz(deck, ['x', 'y', '']));
    await f.sync(a, b, a);
    check('of two tests the one with more words', both(), Array(2).fill(['test', 'x,y,', 'djur,djur,djur']));
    leave(a, 'Kim', quiz(deck, ['x', 'y', 'z'])); leave(b, 'Kim', round(deck, 1, { day: NEXT }));
    await f.sync(a, b, a);
    check('of two days the later', both(), Array(2).fill(['round', 1, 'djur,djur,djur']));
    named(a, 'Kim').open = null; leave(b, 'Kim', round(deck, 2, { day: NEXT }));
    await f.sync(a, b, a);
    check('given up on one while it goes on on the other: it goes on', both(), Array(2).fill(['round', 2, 'djur,djur,djur']));
    /* The same one on both, and neither hears of the other. */
    for (const [first, then] of [[a, b], [b, a]]) {
      leave(first, 'Kim', quiz(deck, ['x', 'y', '']));
      await f.sync(first, then);
      leave(first, 'Kim', quiz(deck, ['', 'yy', ''], { day: NEXT })); leave(then, 'Kim', quiz(deck, ['x', 'y', 'z']));
      await f.sync(first, then, first);
      check('of the same test what is written on either, and not what has been taken out', [both(), named(then, 'Kim').open.day], [Array(2).fill(['test', ',yy,z', 'djur,djur,djur']), NEXT]);
      leave(first, 'Kim', quiz(deck, ['a', 'yy', 'z'])); leave(then, 'Kim', quiz(deck, ['b', 'yy', 'z']));
      await f.sync(first, then, first);
      check('where each has written something else it is one of the two, and the same on both', [new Set(both().map(String)).size, /^test,[ab],yy,z,/.test(both()[0])], [1, true]);
      leave(first, 'Kim', round(deck, 1));
      await f.sync(first, then);
      leave(first, 'Kim', round(deck, 2)); leave(then, 'Kim', round(deck, 0, { day: NEXT }));
      await f.sync(first, then, first);
      check('and the same round is where it has come furthest', both(), Array(2).fill(['round', 2, 'djur,djur,djur']));
      named(first, 'Kim').open = null;
      await f.sync(first, then);
    }
    /* A test that is marked is known for done on the other device, where its sheet may lie. */
    const mark = (here, begun) => { S.countTest(named(here, 'Kim'), begun); named(here, 'Kim').open = null; };
    const done = () => [a, b].map(x => [named(x, 'Kim').tests, !!named(x, 'Kim').open]);
    leave(a, 'Kim', quiz(deck, ['x', '', ''], { begun: 1 }));
    await f.sync(a, b);
    mark(b, 1);
    await f.sync(b, a);
    check('a test marked on one is known for done on both', done(), Array(2).fill([[1], false]));
    mark(a, 2); mark(b, 3);
    await f.sync(a, b, a);
    check('and so are those that each has marked by itself', done().map(([tests]) => tests.slice().sort().join()), ['1,2,3', '1,2,3']);
    leave(a, 'Kim', quiz(deck, ['x', '', ''], { begun: 4 }));
    await f.sync(a, b);
    mark(b, 4); leave(a, 'Kim', quiz(deck, ['x', 'y', ''], { begun: 4 }));
    await f.sync(b, a, b);
    check('one that somebody has written in while it was marked elsewhere is not done, but left', [done().map(([tests, open]) => [tests.includes(4), open]), both()[1]], [Array(2).fill([false, true]), ['test', 'x,y,', 'djur,djur,djur']]);
    check('and that is the end of it', await f.rest(a, b), 0);
    /* A word of the list has been put right before it was gone on with on the other device: there it is not on the sheet. */
    for (const [first, then] of [[a, b], [b, a]]) {
      leave(a, 'Kim', quiz(deck, ['x', '', ''], { begun: 5 }));
      await f.sync(a, b);
      leave(a, 'Kim', quiz(deck, ['x', 'y', ''], { begun: 5 })); leave(b, 'Kim', quiz(deck.slice(1), ['', 'z'], { begun: 5 }));
      await f.sync(first, then, first);
      check('a test that has a word less on the other device is the same one: what is written on either is on both', both(), Array(2).fill(then === b ? ['test', 'y,z', 'djur,djur'] : ['test', 'x,y,z', 'djur,djur,djur']));
    }
    leave(a, 'Kim', quiz(deck, ['', 'y', 'z']));
    await f.sync(a, b);
    const c = page({ profiles: { p1: { name: 'Kim', facts: { q: { n: 1, w: 0, box: 3, d: DAY } }, open: { lang: 'en', day: AFTER, title: 'x', ids: ['djur'], ...quiz(deck, ['x']) } } } });
    await f.sync(c, a);
    check('what a device had left before it joined is not lost for its being the one that joins', [left(named(c, 'Kim')), left(named(a, 'Kim'))], Array(2).fill(['test', 'x,y,z', 'djur,djur,djur']));
  }
  {
    const [f, a, b] = await two();
    const [one, other] = [write(a, 'En', 'a=b'), write(a, 'Två', 'c=d')];
    leave(a, 'Kim', round([['k0', one], ['k1', one], ['k2', other], ['k3', 'djur']], 1, { ids: [one, other, 'djur'] }));
    add(a, 'Bo'); word(who(a), 'x'); leave(a, 'Bo', quiz([['k1', one]], ['b'], { ids: [one] }));
    await f.sync(a, b);
    drop(b, 'En');
    await f.sync(b);
    const sent = Object.values(f.server.box.data.people);
    check('of a round whose list has been taken away the rest is sent, and no list by its number here', [sent.map(p => (p.open ? p.open.cards.map(c => c[1].slice(0, 2)).join() : '')).sort(), /"l\d+"/.test(JSON.stringify(sent)), sent.flatMap(p => (p.open ? p.open.ids : [])).includes('l:')], [['', 'l:,l:,l:,dj'], false, false]);
    await f.sync(a, b);
    check('a round whose list has been taken away is without it, and one with nothing else left is gone', [left(named(a, 'Kim')), named(a, 'Kim').open.ids, left(named(a, 'Bo'))], [['round', 1, `l:,l:,${other},djur`], [other, 'djur'], null]);
    check('and that is the end of it', await f.rest(a, b), 0);
    leave(b, 'Kim', round([['k3', 'djur'], ['k2', listed(b, 'Två').id]], 1));
    await f.sync(b, a);
    drop(b, 'Två');
    await f.sync(b, a);
    check('nor is there anything to go on with where all that is there has been asked', named(a, 'Kim').open, null);
    const its = write(a, 'Tre', 'e=f');
    await f.sync(a, b);
    drop(b, 'Tre'); leave(a, 'Kim', round([['k1', its]], 0));
    await f.sync(b, a, b);
    check('or where the list was taken away on one while the round was left on the other', [a, b].map(x => [named(x, 'Kim').open, lists(x)]), Array(2).fill([null, []]));
  }

  /* ── Taken away ─────────────────────────────────────────────────────── */
  {
    const f = family(), a = page(null, 'Kim'), b = page(null, 'Pappa');
    word(who(a), 'x');
    const kim = a.store.current, bo = add(a, 'Bo'), was = write(a, 'Läxa', 'a=b');
    word(who(a), 'y');
    a.store.current = kim;
    await f.sync(a, b);
    delete a.store.profiles[bo];
    drop(a, 'Läxa');
    const cia = add(a, 'Cia'), ny = write(a, 'Ny', 'c=d');
    await f.sync(a, b);
    check('somebody who is removed goes everywhere, and a new one is not taken for them', [names(b), cia !== bo, Object.keys(named(b, 'Cia').facts)], [['Cia', 'Kim', 'Pappa'], true, []]);
    check('so does a list, and the next is not taken for it', [lists(b), ny !== was], [['Ny'], true]);
    check('what comes gets a number that nothing has had here', [listed(b, 'Ny').id, Object.keys(b.store.profiles).find(id => b.store.profiles[id].name === 'Cia')].map(id => /^[pl]\d{6}$/.test(id)), [true, true]);
    anew(a, 'Kim');
    await f.sync(a, b);
    check('starting over goes for all devices', plain([named(b, 'Kim').facts, named(b, 'Kim').days]), [{}, {}]);
    word(named(a, 'Kim'), 'x', false); word(named(b, 'Kim'), 'x', false);
    await f.sync(a, b, a);
    check('and what is done after that counts from there', [a, b].map(x => plain(named(x, 'Kim').facts)), Array(2).fill({ x: { n: 2, w: 2, box: 1, d: DAY } }));
    for (const id of Object.keys(b.store.profiles)) if (b.store.profiles[id].name !== 'Pappa') delete b.store.profiles[id];
    await f.sync(b, a);
    check('when everybody is removed the page has whoever uses it', [names(a), Object.keys(who(a).facts)], [['Kim'], []]);
    await f.sync(b, a);
    check('and the family nobody, until they practise', Object.keys(f.server.box.data.people), []);
  }
  {
    const f = family(), a = page(null, 'Kim'), b = page(), { random } = Math;
    word(who(a), 'x'); add(a, 'Bo'); word(who(a), 'y'); write(a, 'En', 'a=b'); write(a, 'Två', 'c=d');
    await f.sync(a);
    let n = 0;
    Math.random = () => (n++ % 4 < 3 ? 0.5 : random());
    await f.sync(b);
    Math.random = random;
    check('chance gives nobody the number of somebody else', [names(b), lists(b).sort()], [['Bo', 'Jag', 'Kim'], ['En', 'Två']]);
  }
  {
    const [f, a, b] = await two();
    const id = write(a, 'Läxa', 'a=b c=d');
    await f.sync(a, b);
    const its = listed(b, 'Läxa').id;
    b.store.draft = { list: its, lang: 'en', name: 'Läxa', text: 'a = b\nc = e' };
    write(a, 'Ny', 'e=f');
    await f.sync(a, b);
    check('a list being changed is still the draft of that list when something comes', [b.store.draft.list === its, its !== id], [true, true]);
    drop(a, 'Läxa');
    await f.sync(a, b);
    check('when the list has been taken away it is one of a new list, with every word', [b.store.draft.list, b.store.draft.text], ['', 'a = b\nc = e']);
    /* Kim starts over on one device, and goes on practising on the other before that one has heard of it. */
    word(named(a, 'Kim'), 'old');
    await f.sync(a, b);
    anew(a, 'Kim'); word(named(b, 'Kim'), 'late', true, NEXT);
    await f.sync(a, b, a);
    check('what is done on one while somebody starts over on the other is kept', [a, b].map(x => [Object.keys(named(x, 'Kim').facts), plain(named(x, 'Kim').days)]), Array(2).fill([['late'], { [NEXT]: 1 }]));
  }

  /* ── A store that is not the one that was shared ────────────────────── */
  {
    const f = family(), a = page(null, 'Kim'), b = page(null, 'Pappa');
    word(who(a), 'x'); write(a, 'Läxa', 'a=b');
    await f.sync(a, b);
    a.store = S.clean(null);
    await f.sync(a, b);
    check('a browser that has forgotten all gets it back', [Object.keys(who(a).facts), lists(a), names(a), names(b)], [['x'], ['Läxa'], ['Kim'], ['Kim', 'Pappa']]);
    const file = (store) => S.readBackup(S.backup(S.clean(store), DAY)).store;
    a.store = S.merge(a.store, file({ profiles: { p1: { name: 'Bo', facts: { q: { n: 1, w: 0, box: 3, d: DAY } } } }, lists: [{ id: 'l1', name: 'Fil', lang: 'en', words: [['c', 'd']] }] })).store;
    await f.sync(a, b);
    check('what is read from a file is added for all, and takes nothing away', [names(b), lists(b).sort()], [['Bo', 'Kim', 'Pappa'], ['Fil', 'Läxa']]);
    word(named(b, 'Kim'), 'x', false, NEXT);
    const saved = file(b.store);
    await f.sync(b);
    a.store = S.merge(a.store, saved).store;
    await f.sync(a, b);
    check('a file of what the family knows already does not count it once more', [a, b].map(x => (p => [p.facts.x.n, p.facts.x.w, p.days[NEXT]])(named(x, 'Kim'))), Array(2).fill([2, 1, 1]));
    b.store = file({ profiles: { p1: { name: 'Kim', facts: { z: { n: 1, w: 0, box: 3, d: DAY } } } }, lists: [{ id: 'l7', name: 'Ur filen', lang: 'en', words: [['g', 'h']] }] });
    await f.sync(b, a);
    check('"Byt ut allt" takes nothing from the others: what they have comes back, and what is in the file is added', [a, b].map(x => [names(x).filter(n => n !== 'Pappa').join(), lists(x).sort().join(), Object.keys(named(x, 'Kim').facts).sort().join()]), Array(2).fill(['Bo,Kim', 'Fil,Läxa,Ur filen', 'x,z']));
    check('and all of them come to rest', await f.rest(a, b), 0);
  }
  {
    /* The page as it was before it was shared, still in a browser's cache: it keeps the first fifty lists, no day and no mark. */
    const older = here => { const { mark, news, ...s } = plain(here.store); here.store = S.clean({ ...s, lists: s.lists.slice(0, 50).map(({ day, ...l }) => l) }); };
    const [f, a, b] = await two();
    for (let i = 0; i < 60; i++) write(a, `L${i}`, `ord${i}=x`, { day: `2026-10-${10 + Math.floor(i / 3)}` });
    await f.sync(a, b);
    older(b);
    check('an older copy of the page has lost ten of sixty lists', [b.store.lists.length, 'mark' in b.store], [50, false]);
    word(named(b, 'Kim'), 'there', true, NEXT); write(b, 'Skriven där', 'n=y', { day: undefined });
    await f.sync(b, a);
    check('nobody else loses them, nor does that one', [a, b].map(x => x.store.lists.length), [61, 61]);
    check('they are in their order, each once, and with their days', [a, b].map(x => [lists(x).slice(-60).join() === Array.from({ length: 60 }, (_, i) => `L${i}`).join(), listed(x, 'L59').day]), Array(2).fill([true, '2026-10-29']));
    check('and what was done in it is there', [a, b].map(x => named(x, 'Kim').facts.there.n), [1, 1]);
  }

  /* ── More than there is room for ────────────────────────────────────── */
  {
    const [f, a, b] = await two();
    const day = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    for (let i = 0; i < 120; i++) { write(a, `a${i}`, `a${i}=x`, { day: day(i) }); write(b, `b${i}`, `b${i}=x`, { day: day(i) }); }
    await f.sync(a, b, a, b);
    check('two hundred lists fit, the latest ones, the same on both', [a.store.lists.length, lists(a).join() === lists(b).join(), lists(a).slice(-2).sort().join(), a.store.lists[0].day, Object.keys(f.server.box.data.lists).length], [200, true, 'a119,b119', day(20), 240]);
    check('they are at rest, though there are more', await f.rest(a, b), 0);
    write(a, 'Den nya', 'ny=new');
    await f.sync(a, b);
    check('a new one is there, and the oldest gives way', [lists(b).slice(-1)[0], b.store.lists.length], ['Den nya', 200]);
    for (let i = 119; i > 99; i--) { drop(a, `a${i}`); drop(a, `b${i}`); }
    await f.sync(a, b, a);
    check('when some are taken away the older ones come back', [a, b].map(x => [x.store.lists.length, x.store.lists[0].day]), Array(2).fill([200, day(0)]));
  }
  {
    const f = family(), a = page(null, 'Kim'), b = page(null, 'Kim');
    const day = i => new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
    for (let i = 0; i < 400; i++) { word(who(a), 'x', true, day(i)); if (i > 20) word(who(b), 'x', true, day(i + 15)); }
    await f.sync(a, b, a);
    check('of the days the last four hundred, the same ones on both', [a, b].map(x => (days => [days.length, days[0], days[399]])(Object.keys(who(x).days).sort())), Array(2).fill([400, day(15), day(414)]));
    check('they do not go to and fro', await f.rest(a, b), 0);
    word(who(a), 'x', true, day(415));
    await f.sync(a, b, a);
    check('a day more is a day less at the other end', [a, b].map(x => (days => [days.length, days[0], days[399]])(Object.keys(who(x).days).sort())), Array(2).fill([400, day(16), day(415)]));
    check('and that is the end of it', await f.rest(a, b), 0);
  }

  /* ── An earlier day is brought back ─────────────────────────────────── */
  {
    const [f, a, b] = await two();
    write(a, 'Bort', 'a=b', { day: '2026-12-10' }); write(a, 'Kvar', 'c=d', { day: '2026-12-11' });
    leave(a, 'Kim', round([['k1', 'djur'], ['k2', 'djur']], 1));
    await f.sync(a, b);
    f.server.then = plain(f.server.box);
    drop(b, 'Bort'); delete b.store.profiles[Object.keys(b.store.profiles).find(id => b.store.profiles[id].name === 'Kim')];
    write(b, 'Ny', 'e=f'); add(b, 'Bo'); word(who(b), 'z');
    await f.sync(b, a);
    check('a list and somebody are taken away', [names(a), lists(a)], [['Bo'], ['Kvar', 'Ny']]);
    check('they come back, and nothing goes', [await f.back(b), names(b), lists(b), Object.keys(named(b, 'Kim').facts)], [true, ['Bo', 'Eva', 'Kim'], ['Bort', 'Kvar', 'Ny'], ['x']]);
    check('the page is told that it is an earlier day, so that it does not call it news; what comes otherwise is', [b.back, a.back], [true, false]);
    await f.sync(b, a);
    check('and they are on the other device too', [names(a).filter(n => n !== 'Eva'), lists(a)], [['Bo', 'Kim'], ['Bort', 'Kvar', 'Ny']]);
    check('once more there is nothing to bring back', await f.back(b), false);
    leave(b, 'Kim', quiz([['k1', 'djur'], ['k2', 'djur'], ['k3', 'djur']], ['x', 'y', '']));
    await f.sync(b);
    f.server.then = plain(f.server.box);
    leave(b, 'Kim', round([['k4', 'mat']], 0)); drop(b, 'Bort');
    await f.sync(b);
    check('what has been left since stays, for all that was written that day', [await f.back(b), lists(b).includes('Bort'), left(named(b, 'Kim'))], [true, true, ['round', 0, 'mat']]);
    await f.sync(b, a);
    f.server.then = plain(f.server.box);
    named(b, 'Kim').open = null;
    await f.sync(b, a);
    check('a round that is over is no loss, and an earlier day does not bring it back', [f.server.less, await f.back(b), named(b, 'Kim').open, named(a, 'Kim').open], [0, false, null, null]);
  }
  {
    const [f, a, b] = await two();
    word(named(a, 'Kim'), 'ahead', true, '2027-12-24'); // some clock was a year ahead
    write(a, 'Läxa', 'hund=dgo ljus=light ljus=candle ko=cow');
    await f.sync(a, b);
    f.server.then = plain(f.server.box);
    word(named(a, 'Kim'), 'ahead', false);
    listed(a, 'Läxa').words[0] = ['hund', 'dog'];
    await f.sync(a, b);
    check('a word that has been put right since does not come back, nor is an answer undone that was given since', await f.back(a), false);
    listed(a, 'Läxa').words.splice(2, 1);
    await f.sync(a, b);
    check('one that has been taken out does, though another is the same in Swedish', [await f.back(a), words(listed(a, 'Läxa')), plain(named(a, 'Kim').facts.ahead)], [true, 'hund=dog ljus=light ko=cow ljus=candle', { n: 2, w: 1, box: 1, d: DAY }]);
  }
  {
    const [f, a, b] = await two();
    const day = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    for (let i = 0; i < 198; i++) write(a, `L${i}`, `ord${i}=x`, { day: day(i) });
    for (let i = 0; i < 400; i++) word(named(a, 'Kim'), 'x', true, day(i));
    await f.sync(a, b);
    f.server.then = plain(f.server.box);
    drop(b, 'L150'); drop(b, 'L3');
    for (const i of [1, 2, 3]) write(b, `Ny ${i}`, `n${i}=x`, { day: day(300) });
    for (let i = 400; i < 405; i++) word(named(b, 'Kim'), 'x', true, day(i));
    await f.sync(b, a);
    const was = JSON.stringify(b.store);
    check('where there is room for one list of two, nothing that is there goes for the other', [await f.back(b), JSON.stringify(b.store) === was, b.store.lists.length], ['full', true, 199]);
    drop(b, 'Ny 2');
    await f.sync(b, a);
    check('when there is room for both they come; the days that have fallen off since are not missed', [await f.back(b), b.store.lists.length, lists(b)[0], ['L3', 'L150', 'Ny 1', 'Ny 3'].every(l => lists(b).includes(l)), Object.keys(named(b, 'Kim').days).sort()[0]], [true, 200, 'L0', true, day(5)]);
    await f.sync(b, a);
    check('on the other device too', lists(a).join() === lists(b).join());
  }

  /* ── A box that is odd ──────────────────────────────────────────────── */
  {
    const [f, a, b] = await two();
    write(a, 'Läxa', 'a=b');
    await f.sync(a, b);
    /* As text: "__proto__" is a name like any other in JSON. */
    f.server.box = JSON.parse(JSON.stringify(f.server.box).replace('"facts":{', `"facts":{"__proto__":{"n":1,"w":0,"box":3,"d":"${DAY}"},"toString":{"n":2,"w":1,"box":2,"d":"${DAY}"},"far":{"n":1,"w":0,"box":4,"d":"${DAY}"},"none":7,`));
    const { data } = f.server.box;
    Object.assign(data.people, { odd: { name: ' ', facts: {} }, list: ['x'], markup: { name: '<b>x</b>', settings: { mode: 'fly', look: 'havet', lang: 'es' }, facts: null, days: { x: 1 }, open: { kind: 'dans' } } });
    Object.assign(data.lists, { a: { name: 'x', lang: 'fr', words: [['a', 'b']] }, b: { name: 'Tom', lang: 'en', words: [] }, c: null, d: { name: 7, lang: 'es', words: [['ja', 'sí'], ['x'], 'y', [1, 2]], colour: 'red' }, e: { name: 'x', lang: 'constructor', words: [['a', 'b']] } });
    data.order = { people: 'x', lists: [7, null, 'd', 'd', 'nobody'] };
    data.later = { x: 1 };
    f.server.ver++;
    await f.sync(b, a, b);
    const it = named(b, 'Kim').facts;
    check('of a box from somewhere else what the page can use is used', [names(b), b.store.lists.map(l => `${l.name} ${words(l)}`).sort(), Object.keys(it).sort(), it.far.box, named(b, '<b>x</b>').settings.mode, named(b, '<b>x</b>').settings.lang], [['<b>x</b>', 'Eva', 'Kim'], ['Läxa a=b', 'Min lista ja=sí'], ['__proto__', 'far', 'toString', 'x'], 1, 'skriv', 'en']);
    check('and it comes to rest', await f.rest(a, b), 0);
    /* Written by hand, or by a page that has no order: the same on all, however it lies in the box. */
    const pair = [['b', { name: 'B', lang: 'en', words: [['b', 'b']] }], ['a', { name: 'A', lang: 'en', words: [['a', 'a']] }]], who = ['c', 'd'].map(id => [id, { name: id, facts: { x: { n: 1, w: 0, box: 3, d: DAY } } }]);
    const come = turn => a.part.into({ lists: Object.fromEntries(turn(pair)), people: Object.fromEntries(turn(who)) }, S.clean(null), SYNC.Ids({}, () => 'x'));
    check('what nobody has put in order is in one order', [x => x, x => x.slice().reverse()].map(come).map(s => [s.lists.map(l => l.name).join(), Object.values(s.profiles).map(p => p.name).join()]), Array(2).fill(['A,B', 'c,d']));
    const own = a.part.into({ people: { x: { name: 'X', facts: {}, open: { lang: 'en', day: DAY, title: '', ids: [], ...round([['k', a.store.lists[0].id], ['k2', 'djur']], 0) } } } }, a.store, SYNC.Ids({}, () => 'x'));
    check('a list by its number on some device is none here', Object.values(own.profiles).find(p => p.name === 'X').open.cards, [['k', 'l:'], ['k2', 'djur']]);
  }
  {
    const [f, a, b] = await two(), none = { toString: 1, valueOf: 1 }, deck = [['k1', 'djur'], ['k2', 'djur']];
    leave(a, 'Kim', round(deck, 1));
    await f.sync(a, b);
    const { people: box } = f.server.box.data, kim = Object.values(box).find(p => p.name === 'Kim');
    Object.assign(kim, { settings: { mode: none, look: none }, days: { [DAY]: none }, facts: { x: { n: 1, w: none, box: none, d: none }, far: { n: 3, w: none, box: 3, d: DAY } } });
    Object.assign(kim.open, { day: none, i: none, title: none, ids: [none] });
    box.odd = { name: none, settings: none, facts: none, days: none, open: none };
    box.bo = { name: 'Bo', open: { kind: 'round', cards: deck, i: none } };
    f.server.ver++;
    word(named(b, 'Kim'), 'x'); leave(b, 'Kim', round(deck, 0));
    const c = page(null, 'Eva');
    word(who(c), 'y');
    await f.sync(b, a, c, b, a);
    const its = named(b, 'Kim');
    check('what can neither be compared nor made a text of stops nothing: what is here stands', [plain(its.facts), its.days[DAY], left(its), names(c), named(c, 'Bo').open], [{ x: { n: 2, w: 0, box: 3, d: DAY, s: 1 }, far: { n: 3, w: 0, box: 3, d: DAY } }, 1, ['round', 0, 'djur,djur'], ['Bo', 'Eva', 'Kim'], null]);
    check('and all come to rest', await f.rest(a, b, c), 0);
  }

  check('whatever came, a page has kept all that it knows', unkept, 0);

  /* ── Anything, in any order ─────────────────────────────────────────── */
  const NAMES = ['Kim', 'Eva', 'Bo'], TOPICS = ['djur', 'mat', 'repetera'], any = (all, rnd) => all[Math.floor(rnd() * all.length)];
  const date = rnd => `2026-12-${10 + Math.floor(rnd() * 15)}`;
  let n = 0;
  const mine = here => people(here).filter(p => p.name !== 'Jag');
  const topic = (here, rnd) => (rnd() < 0.5 && here.store.lists.length ? any(here.store.lists, rnd).id : any(TOPICS, rnd));
  await tryPart({
    page: () => page({ profiles: { p1: { name: 'Kim' } } }), check, rounds: Number(process.argv[2]) || 60, seed: Number(process.argv[3]) || 1,
    adds: [
      (here, rnd) => { const p = any(mine(here), rnd); if (p) word(p, `k${++n}`, rnd() < 0.7, date(rnd)); },
      (here, rnd) => { const p = any(mine(here), rnd); if (p) word(p, any(['a', 'b', 'c'], rnd), rnd() < 0.7, date(rnd)); },
      (here, rnd) => { const name = any(NAMES, rnd); if (!named(here, name)) add(here, name); },
      (here, rnd) => { write(here, `Lista ${++n}`, `ord${n}=x${n} två${n}=y`, { day: rnd() < 0.7 ? date(rnd) : undefined, lang: rnd() < 0.7 ? 'en' : 'es' }); },
      (here, rnd) => { const l = any(here.store.lists, rnd); if (l) l.words.splice(Math.floor(rnd() * 3), 0, [`till${++n}`, 'x']); },
      (here, rnd) => { const p = any(mine(here), rnd); if (p) Object.assign(p.settings, { mode: any(S.CHOICES.mode, rnd), count: any(S.CHOICES.count, rnd), look: any(['kvot', 'havet', 'rymden'], rnd), sound: rnd() < 0.5, lang: any(['en', 'es'], rnd) }); },
      (here, rnd) => {
        const p = any(mine(here), rnd), cards = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => [`c${++n}`, topic(here, rnd)]);
        if (p) leave(here, p.name, { day: date(rnd), ids: [...new Set(cards.map(c => c[1]))], ...(rnd() < 0.5 ? round(cards, Math.floor(rnd() * cards.length)) : quiz(cards, cards.map(() => (rnd() < 0.5 ? 'x' : '')), { begun: ++n })) });
      },
      (here, rnd) => {
        const p = any(mine(here).filter(p => p.open), rnd), open = p && p.open;
        if (open && open.kind === 'test') open.typed[Math.floor(rnd() * open.typed.length)] = any(['', 'x', 'y'], rnd);
        else if (open && open.i < open.cards.length - 1) { open.kan.push(open.i); open.i++; }
      },
    ],
    acts: [
      (here, rnd) => { const ids = Object.keys(here.store.profiles); if (ids.length > 1) { delete here.store.profiles[any(ids, rnd)]; [here.store.current] = Object.keys(here.store.profiles); } },
      (here, rnd) => { const l = any(here.store.lists, rnd); if (l) drop(here, l.name); },
      (here, rnd) => { const l = any(here.store.lists, rnd); if (l && l.words.length > 1) l.words.splice(Math.floor(rnd() * l.words.length), 1); },
      (here, rnd) => { const l = any(here.store.lists, rnd); if (l) l.name = `Namn ${++n}`; },
      (here, rnd) => { const p = any(mine(here), rnd); if (p) anew(here, p.name); },
      (here, rnd) => { const p = any(mine(here), rnd); if (p) p.open = null; },
      (here, rnd) => { const p = any(mine(here).filter(p => p.open && p.open.begun), rnd); if (p) { S.countTest(p, p.open.begun); p.open = null; } },
    ],
    things: box => [...Object.values(box.people).flatMap(p => Object.keys(p.facts).map(k => `${p.name} ${k}`)), ...Object.values(box.lists).flatMap(l => l.words.map(w => `${l.name} ${w[0]}`))],
  });

  console.log(`\n${count - failed} of ${count} checks passed`);
  process.exitCode = failed ? 1 : 0;
})();

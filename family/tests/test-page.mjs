#!/usr/bin/env node
/* The family link on its pages (family/js/family.js), in a browser that is
   none (browser.mjs) and against the server's own rules, in Node:

       node family/tests/test-page.mjs                  # all of it, about a minute
       node family/tests/test-page.mjs stories          # one part: stories, cuts, turning, play
       node family/tests/test-page.mjs cuts database    # ... of which only what has this word in its name
       node family/tests/test-page.mjs play 100 1 tabs  # so many rounds of each kind, from this seed, of this kind

   The page is the test game for one (toy-page.js): lessons and points, models
   in a store by themselves, and songs that are the whole family's.

     stories   what may happen in a family, one thing at a time
     cuts      a sharing, and at every single step of it something that comes in
               between: the page is closed, sleeps, the network goes, the
               database refuses, somebody begins anew
     turning   the same while somebody else is to play
     play      a family at play for some minutes, at random, with an account of
               its own of what each of them did

   Whatever happens, what somebody has done is in that person's box and nobody
   else's, each thing once, what has been taken away stays away, and all
   devices have the same in the end. Exit status is 0 when it is so. */

import fs from 'node:fs';
import { World, chance } from './browser.mjs';

let good = 0, bad = 0;
const text = x => (typeof x === 'string' ? x : JSON.stringify(x));
function check(what, ok, more = '') {
  if (ok) { good++; return; }
  if (++bad <= 20) console.log(`FAILED  ${what}${more === '' ? '' : `\n        ${text(more).slice(0, 600)}`}`);
}
const same = (what, got, want) => check(what, JSON.stringify(got) === JSON.stringify(want), `got  ${JSON.stringify(got)}\n        want ${JSON.stringify(want)}`);

/* ── The page, and the way into it ─────────────────────────────────────── */

const file = name => ({ name, text: fs.readFileSync(new URL(name, import.meta.url), 'utf8') });
const SCRIPTS = ['../js/family-merge.js', '../js/family-lock.js', '../js/family-sync.js', '../js/family-words.js', '../js/family.js', 'toy-game.js', 'toy-page.js'].map(file);
/* What the dialog does is done here without it, so the tests reach what it calls. */
const DOOR = '  return {\n    game, changed, refresh,', GAME = 'toy1';
const family = SCRIPTS.find(s => s.name.endsWith('/family.js'));
if (!family.text.includes(DOOR)) throw new Error('family.js ends in another way than this knows');
family.text = family.text.replace(DOOR, `  const toy = () => games.get('${GAME}');
  return {
    inside: { begin, join, thatIs, leave, end, again, removePerson, named, change, close, others, bringBack: day => bringBack(toy(), day), turnTo: who => turnTo(toy(), who),
      go: why => go(toy(), why), share: on => share(toy(), on), plays: who => playedBy(toy(), who), whose: (n = 0) => whose(toy(), toy().parts[n]), home: () => home, dialog: () => dialog, keysOf },
    game, changed, refresh,`);

const inside = t => t.ev('KVOT_FAMILY.inside'), plain = v => JSON.parse(JSON.stringify(v));
const store = t => plain(t.ev('reread(), store')), shelf = t => plain(t.ev('reread(), shelf')), home = t => { const h = inside(t).home(); return h && plain(h); };
const does = (t, f) => t.ev('doing')(f);
const open = (d, at = '') => d.open(SCRIPTS, { search: `?one${at}` });
const names = o => Object.keys(o).sort().join();

/** Makes a family from this page. Kim and Eva are in it, by the ids kim and eva. */
async function makes(w, t, who = 'kim') {
  const secret = t.ev('FAM_LOCK.showSecret(FAM_LOCK.newSecret())');
  t.ev('KVOT_FAMILY.open()');
  await w.over(inside(t).begin(secret, true, 'Pappa'));
  inside(t).close();
  inside(t).change(h => { h.people.kim = { name: 'Kim' }; h.people.eva = { name: 'Eva' }; });
  if (who) inside(t).plays(who);
  await w.run(5000);
  await now(w, t);
  return secret;
}
/** Joins it, and says who uses the device; `who` plays there, if it is asked. */
async function joins(w, t, secret, name, who = '') {
  t.ev('KVOT_FAMILY.open()');
  await w.over(inside(t).begin(secret, false));
  inside(t).thatIs('', name);
  if (who) inside(t).plays(who);
  inside(t).close();
  await w.run(5000);
}
/** Everything in step, on these pages. */
async function now(w, ...tabs) { for (let i = 0; i < 2; i++) for (const t of tabs) { await w.over(t.ev('KVOT_FAMILY').now()); await w.run(300); } }
/** What lies in a box at the server, opened by a page of the family; null if there is none. */
async function peek(w, t, box, secret = home(t).secret) {
  const keys = await inside(t).keysOf(secret), lock = t.ev('FAM_LOCK'), name = await lock.nameOf(keys, box);
  const { rest } = await w.server.ask(`/f/${keys.id}`, new TextEncoder().encode(`${JSON.stringify({ do: 'get', pass: keys.pass, box: name })}\n`), 'peek');
  return rest && rest.length ? plain((await lock.unlock(keys, box, t.ev('b => new Uint8Array(b)')(new Uint8Array(rest).slice().buffer))).data) : null;
}
const boxes = async (w, t) => { const keys = await inside(t).keysOf(home(t).secret); return Object.keys((await w.server.ask(`/f/${keys.id}`, new TextEncoder().encode(`${JSON.stringify({ do: 'look', pass: keys.pass })}\n`), 'peek')).head.boxes).length; };
/** What the settings, or the open dialog, say of how it stands. */
const status = t => { const e = inside(t).dialog().all().find(k => k.attributes.class === 'kvf-status'); return e ? e.textContent : ''; };

const said = (t, cls) => { const e = inside(t).dialog().all().find(k => k.attributes.class === cls); return e ? e.textContent : ''; }, note = t => said(t, 'kvf-note'), dialogText = t => inside(t).dialog().textContent;
const those = (t, tag, words) => inside(t).dialog().all().filter(e => e.tag === tag && (words === undefined || e.textContent === words));
function press(t, words, n = 0) {
  const b = those(t, 'button', words)[n];
  if (!b) throw new Error(`no button says ${words}: ${dialogText(t)}`);
  b.onclick({});
}
function types(t, words) { const f = those(t, 'form')[0]; f.all().find(e => e.tag === 'input').value = words; f.onsubmit({ preventDefault() {} }); }

/* ── Stories ───────────────────────────────────────────────────────────── */

const STORIES = {
  async 'a new device gets all that is one\'s own'(w, say) {
    const a = await open(w.device('a')), secret = await makes(w, a);
    does(a, (s, m) => { s.stars.kim1 = 3; s.points = 10; m.models.kimA = 'a house'; s.songs.s1 = 'la'; });
    await now(w, a);
    const b = await open(w.device('b')); // untouched: whoever uses it plays there, without a question
    await joins(w, b, secret, 'Kim'); await now(w, b);
    same(`${say}: lessons, models and songs`, [store(b).stars, store(b).points, shelf(b).models, store(b).songs], [{ kim1: 3 }, 10, { kimA: 'a house' }, { s1: 'la' }]);
    does(b, (s, m) => { m.models.kimB = 'a boat'; }); await now(w, b, a);
    same(`${say}: what is drawn there comes back here`, names(shelf(a).models), 'kimA,kimB');
    same(`${say}: and nothing lies in anybody else's box`, [await boxes(w, a), inside(b).whose(0), inside(b).whose(1)], [4, 'kim', 'kim']);
  },

  async 'not shared for a while, and begun anew'(w, say) {
    const a = await open(w.device('a')), secret = await makes(w, a), b = await open(w.device('b')); await joins(w, b, secret, 'Kim');
    does(a, (s, m) => { for (let i = 0; i < 40; i++) s.stars[`kim${i}`] = 1; s.points = 1200; m.models.kimA = 'a house'; s.songs.s1 = 'la'; }); await now(w, a, b);
    inside(a).share(false);
    does(a, (s, m) => { s.stars = { cousin: 1 }; s.points = 10; m.models = {}; s.songs = {}; });
    await w.run(60000); await now(w, b);
    same(`${say}: meanwhile the others keep what they have`, [Object.keys(store(b).stars).length, store(b).points], [40, 1200]);
    inside(a).share(true); await now(w, a, b, a);
    same(`${say}: all of it is there again, on both`, [a, b].map(t => [Object.keys(store(t).stars).length, store(t).points, names(shelf(t).models), names(store(t).songs)]), Array(2).fill([41, 1200, 'kimA', 's1']));
  },

  async 'a tab that sleeps in the middle of a sharing'(w, say) {
    const d = w.device('d'), a = await open(d), secret = await makes(w, a), b = await open(w.device('b')); await joins(w, b, secret, 'Kim');
    does(a, s => { s.stars.kim0 = 1; s.stars.kim1 = 1; s.points = 100; }); await now(w, a, b);
    const beside = await open(d); await w.run(40000);
    does(a, s => { s.stars.kim2 = 1; s.points += 5; });
    inside(a).go('now'); await w.run(60); a.sleep(); // it holds the lock
    let got = 0;
    for (let i = 0; i < 12; i++) { does(beside, s => { s.stars[`kimB${i}`] = 1; s.points += 1; if (i === 3) delete s.stars.kim0; }); await w.run(10000); if (!got && 'kimB0' in ((await peek(w, b, 'toy1/kim')) || { stars: {} }).stars) got = 10 * (i + 1); }
    check(`${say}: another tab takes over, within a minute and a half`, got > 0 && got <= 90, `after ${got} s`);
    check(`${say}: ... by taking the lock`, w.stolen === 1, w.stolen);
    a.wake(); await w.run(30000); await now(w, a, beside, b);
    same(`${say}: nothing is written over when it wakes`, [a, beside, b].map(t => [names(store(t).stars), store(t).points]), Array(3).fill([['kim1', 'kim2', ...Array.from({ length: 12 }, (_, i) => `kimB${i}`)].sort().join(), 117]));
  },

  async 'a tab that wakes when another has taken its turn'(w, say) {
    const d = w.device('d'), a = await open(d); await makes(w, a);
    const beside = await open(d); await w.run(40000);
    does(a, s => { s.stars.kim1 = 1; }); inside(a).go('now'); await w.run(60); a.sleep(); // it holds the lock
    w.trouble = (dd, head) => (head.do === 'put' || w.stolen ? { up: 9000, down: 9000 } : null); // whoever takes over is slow
    does(beside, s => { s.stars.kim2 = 1; }); await w.until(() => w.stolen, 120e3);
    a.wake(); await w.run(15000);
    check(`${say}: it waits like anybody else`, w.stolen === 1, w.stolen);
    w.trouble = null; await w.run(120e3); await now(w, a, beside);
    same(`${say}: and everything is there`, [names(store(a).stars), names((await peek(w, a, 'toy1/kim')).stars)], ['kim1,kim2', 'kim1,kim2']);
  },

  async 'out of sight, and back'(w, say) {
    const a = await open(w.device('a')), secret = await makes(w, a), b = await open(w.device('b')); await joins(w, b, secret, 'Kim'); await now(w, a, b); await w.run(60000);
    does(a, s => { s.stars.kim1 = 1; }); a.hide(); await w.run(500);
    same(`${say}: what is new is sent as the page goes out of sight`, names((await peek(w, a, 'toy1/kim')).stars), 'kim1');
    does(b, s => { s.stars.kim2 = 1; }); await now(w, b); await w.run(600e3);
    same(`${say}: nobody asks for a page that nobody sees`, names(store(a).stars), 'kim1');
    a.hide(false); await w.run(1000);
    same(`${say}: when it is seen again it has what is new`, names(store(a).stars), 'kim1,kim2');
    // Somebody is in the middle of something.
    a.ev('busy = true'); does(b, s => { s.stars.kim3 = 1; }); await now(w, b); await w.run(60000);
    does(a, s => { s.stars.kim4 = 1; }); await w.run(700); const seen = [names(store(a).stars), names((await peek(w, a, 'toy1/kim')).stars)];
    same(`${say}: in the middle of something nothing is taken in, but what is done here is sent`, seen, ['kim1,kim2,kim4', 'kim1,kim2,kim3,kim4']);
    for (let i = 0; i < 4; i++) { does(a, s => { s.points += 1; }); await w.run(1000); }
    const from = w.asked.length; does(a, s => { s.stars.kim5 = 1; }); await w.run(20000);
    same(`${say}: what follows can wait for a while`, w.asked.length - from, 0);
    a.hide(); await w.run(500);
    same(`${say}: but if the page goes it is sent`, [names(store(a).stars), names((await peek(w, a, 'toy1/kim')).stars)], ['kim1,kim2,kim4,kim5', 'kim1,kim2,kim3,kim4,kim5']);
    a.hide(false); a.ev('busy = false'); await w.run(60000);
    same(`${say}: and when it is over all is there`, names(store(a).stars), 'kim1,kim2,kim3,kim4,kim5');
  },

  async 'somebody sits and plays, and hears of the others'(w, say) {
    const a = await open(w.device('a')), secret = await makes(w, a), b = await open(w.device('b')); await joins(w, b, secret, 'Kim'); await now(w, a, b); await w.run(60000);
    a.fire('pointerdown'); does(b, s => { s.stars.kim1 = 1; }); await now(w, b); b.close();
    await w.run(150e3);
    same(`${say}: within two and a half minutes`, names(store(a).stars), 'kim1');
    await w.run(600e3); const from = w.asked.length; await w.run(3600e3);
    same(`${say}: when nobody has touched it for ten minutes it asks no more`, w.asked.length - from, 0);
  },

  async 'how soon it is shared'(w, say) {
    const d = w.device('a'), first = await open(d); await makes(w, first); await w.run(60000); first.close();
    const a = await open(d), done = async () => names((await peek(w, a, 'toy1/kim')).stars);
    const puts = () => w.asked.filter(q => q.do === 'put').length;
    await w.run(3000); a.ev('busy = true'); does(a, s => { s.stars.kim1 = 1; }); await w.run(500); // as it is just after a press
    same(`${say}: at once, also when the page has just been opened`, await done(), 'kim1');
    for (let i = 0; i < 3; i++) { does(a, s => { s.points += 1; }); await w.run(200); }
    does(a, s => { s.stars.kim2 = 1; }); let from = puts(); await w.run(1000);
    same(`${say}: a row of quick presses together, when it is over`, [await done(), puts() - from], ['kim1,kim2', 1]);
    does(a, s => { s.stars.kim3 = 1; }); await w.run(1000); does(a, s => { s.stars.kim4 = 1; }); await w.run(1000);
    same(`${say}: what is put right a moment later, as soon`, await done(), 'kim1,kim2,kim3,kim4');
    from = puts(); const seen = [];
    for (let i = 0; i < 48; i++) { does(a, s => { s.stars[`kimA${i}`] = 1; }); await w.run(5000); if (i === 4) seen.push(puts() - from); }
    same(`${say}: while somebody goes on and on, twice a minute`, [seen, puts() - from], [[0], 8]);
    a.ev('busy = false'); a.fire('pointerdown'); await w.run(40000); from = w.asked.length; await w.until(() => w.asked.length > from, 200e3); await w.run(1000);
    does(a, s => { s.stars.kim5 = 1; }); await w.run(500);
    check(`${say}: at once again, though the page has just asked, as it does every other minute`, (await done()).includes('kim5'), await done());
    a.ev('busy = true'); does(a, s => { s.stars.kim6 = 1; }); await w.run(600); await w.run(40000); does(a, s => { s.stars.kim7 = 1; }); await w.run(200); a.close(); await w.run(3000);
    check(`${say}: it is on its way when the page is shut in the next moment`, names((await peek(w, await open(d), 'toy1/kim')).stars).includes('kim6,kim7'));
  },

  async 'much is on its way when the page is shut'(w, say) {
    const d = w.device('a'), a = await open(d), long = n => 'x'.repeat(n); await makes(w, a); await w.run(60000);
    does(a, (s, m) => { m.models.kimA = long(50000); }); await w.run(130); // the lessons have been asked for, and the models are on their way
    a.ev('KVOT_FAMILY.open()'); inside(a).named('', 'Bo'); await w.run(80); a.close(); await w.run(3000);
    const b = await open(d), there = async () => Object.keys(await peek(w, b, 'toy1/models/kim')), known = async () => Object.keys((await peek(w, b, 'familj')).people).length;
    same(`${say}: it arrives all the same`, [await there(), w.refused], [['kimA'], 0]);
    await w.run(60000); does(b, (s, m) => { m.models.kimB = long(55000); }); b.ev('KVOT_FAMILY.open()'); inside(b).named('', 'Åsa'); await w.run(2000);
    same(`${say}: and what is more than a browser lets live on goes like anything else`, [await there(), await known(), w.refused], [['kimA', 'kimB'], 5, 0]);
  },

  async 'a browser that goes on counting what has arrived'(w, say) {
    const a = await open(w.device('a')), long = n => 'x'.repeat(n); await makes(w, a); await w.run(60000); w.counting = 500;
    does(a, (s, m) => { s.stars[long(40000)] = 1; m.models.kimA = long(40000); }); await w.run(1000);
    const there = [Object.keys((await peek(w, a, 'toy1/kim')).stars)[0].length, Object.keys(await peek(w, a, 'toy1/models/kim'))];
    same(`${say}: the second of two goes though it is refused at first`, [there, w.refused], [[40000, ['kimA']], 1]);
  },

  async 'a clock that has been ahead, and is put right while the page is open'(w, say) {
    const a = await open(w.device('a')), secret = await makes(w, a), b = await open(w.device('b')); await joins(w, b, secret, 'Kim'); await now(w, a, b);
    const right = b.ev('Date.now'), clock = days => b.ev('f => { Date.now = f; }')(() => right() + days * 864e5), done = async () => names((await peek(w, a, 'toy1/kim')).stars);
    clock(300); b.fire('pointerdown'); does(b, s => { s.stars.kim1 = 1; }); await now(w, b); does(b, s => { s.stars.kim2 = 1; });
    clock(0); b.fire('pointerdown'); does(b, s => { s.stars.kim3 = 1; }); await w.run(35000);
    same(`${say}: what is done here is with the family within half a minute`, await done(), 'kim1,kim2,kim3');
    does(a, s => { s.stars.kim4 = 1; }); await now(w, a); await w.run(150e3);
    same(`${say}: and what the others do comes here`, names(store(b).stars), 'kim1,kim2,kim3,kim4');
    clock(300); await now(w, b); clock(0); does(a, s => { s.stars.kim5 = 1; }); await now(w, a); b.hide(); b.hide(false); await w.run(1000);
    same(`${say}: also when the page is seen again`, names(store(b).stars), 'kim1,kim2,kim3,kim4,kim5');
    clock(300); w.trouble = (d, head) => (d.name === 'b' && head.do === 'put' ? { says: [507, '{"error":"full"}\n'] } : null);
    does(b, s => { s.stars.kim6 = 1; }); await w.run(35000); w.trouble = null; clock(0); await w.run(605e3);
    same(`${say}: and what had to wait does not wait for that day`, await done(), 'kim1,kim2,kim3,kim4,kim5,kim6');
  },

  async 'an earlier day comes back where not all has been heard of'(w, say) {
    const a = await open(w.device('a')), secret = await makes(w, a), b = await open(w.device('b')); await joins(w, b, secret, 'Kim');
    does(a, s => { s.points = 10; s.stars.kim1 = 1; }); await now(w, a, b);
    w.trouble = d => (d.name === 'a' ? 'lost' : null);
    does(b, s => { s.points += 10; s.stars.kim2 = 1; }); await now(w, b); await w.run(864e5); // this is what the day had in the end
    does(b, s => { s.points += 10; delete s.stars.kim2; }); await now(w, b); w.trouble = null; const day = Math.floor(w.clock.t / 864e5) - 1, tries = async () => { try { return await w.over(inside(a).bringBack(day)); } catch (e) { return e.why || String(e); } };
    same(`${say}: (it has not)`, [store(a).points, store(b).points], [10, 30]);
    a.ev('busy = true');
    same(`${say}: not while the page is in the middle of something`, [await tries(), store(a).points, names(store(a).stars)], ['taken', 10, 'kim1']);
    a.ev('busy = false');
    const said = await tries(); await now(w, a, b, a);
    same(`${say}: what had gone is there, and what the others have done since is counted once`, [said, ...[a, b].map(t => [store(t).points, names(store(t).stars)])], ['backDone', [30, 'kim1,kim2'], [30, 'kim1,kim2']]);
  },

  async 'taken away, and missed the same day'(w, say) {
    const a = await open(w.device('a')), secret = await makes(w, a), b = await open(w.device('b')); await joins(w, b, secret, 'Kim');
    const today = Math.floor(w.clock.t / 864e5), back = async (t, day = today) => { const it = await w.over(inside(t).bringBack(day)); await now(w, a, b); return it; }, both = () => [a, b].map(t => [names(store(t).stars), store(t).points, names(shelf(t).models), names(store(t).songs)]);
    does(a, s => { s.stars = { kim1: 1, kim2: 1 }; s.points = 5; }); await now(w, a, b);
    same(`${say}: nothing has been taken away yet`, [await back(b), a.ev("KVOT_FAMILY.open('back')"), await w.run(500), dialogText(a).includes('Det finns inga tidigare dagar sparade')], ['backNothing', undefined, undefined, true]);
    does(b, (s, m) => { s.stars.kim3 = 1; m.models.kimM = 'x'; s.songs.visa = 'x'; }); await now(w, b, a);
    does(b, (s, m) => { delete s.stars.kim1; delete m.models.kimM; delete s.songs.visa; }); await now(w, b, a);
    does(a, s => { s.points += 2; }); await now(w, a, b);
    same(`${say}: (it is gone)`, both(), Array(2).fill(['kim2,kim3', 7, '', '']));
    a.ev("KVOT_FAMILY.open('back')"); await w.run(500);
    same(`${say}: today can be chosen`, those(a, 'button').filter(e => /\bkvf-person\b/.test(e.attributes.class)).map(e => e.textContent), ['I dag']);
    same(`${say}: it is back, with what has been done since`, [await back(a), both()], ['backDone', Array(2).fill(['kim1,kim2,kim3', 7, 'kimM', 'visa'])]);
    // Somebody begins anew, on the family's first day, and goes on from there before anybody sees it.
    does(b, (s, m) => { s.stars = {}; s.points = 0; m.models = {}; }); await now(w, b, a);
    for (const k of ['kim7', 'kim8', 'kim9']) { does(b, s => { s.stars[k] = 1; s.points += 1; }); await now(w, b, a); does(b, s => { delete s.stars[k]; }); await now(w, b, a); }
    same(`${say}: (all of it is gone)`, both(), Array(2).fill(['', 3, '', 'visa']));
    same(`${say}: all of it is back, though little things have been taken away since`, [await back(a), both().map(([stars, ...more]) => [['kim1', 'kim2', 'kim3'].every(k => stars.split(',').includes(k)), ...more])], ['backDone', Array(2).fill([true, 7, 'kimM', 'visa'])]);
    await w.run(864e5);
    same(`${say}: the day after, too, and it has all come back already`, await back(b), 'backNothing');
    does(a, s => { s.stars.kim20 = 1; }); await now(w, a, b); does(a, s => { delete s.stars.kim20; }); await now(w, a, b);
    same(`${say}: what was not there on the day that is chosen does not come`, [await back(b), store(a).stars.kim20, await back(b, today + 1), store(a).stars.kim20], ['backNothing', undefined, 'backDone', 1]);
  },

  async 'two tabs that make a family in the same moment'(w, say) {
    const d = w.device('d'), a = await open(d), beside = await open(d);
    for (const t of [a, beside]) { t.ev('KVOT_FAMILY.open()'); press(t, 'Skapa en familj'); }
    for (const t of [a, beside]) types(t, 'Pappa');
    await w.run(5000);
    same(`${say}: there is one, for both`, [home(a).secret === home(beside).secret, Object.keys(home(a).people).length], [true, 1]);
    check(`${say}: and the other one is told`, [a, beside].some(t => dialogText(t).includes('redan med i en annan familj')), [a, beside].map(dialogText));
  },

  async 'the first touch after a rest'(w, say) {
    const a = await open(w.device('a')), secret = await makes(w, a), b = await open(w.device('b')); await joins(w, b, secret, 'Kim'); await now(w, a, b);
    await w.run(3600e3); does(b, s => { s.stars.kim1 = 1; }); await now(w, b); await w.run(30000);
    same(`${say}: nobody asks for a page that nobody has touched for an hour`, names(store(a).stars), '');
    a.fire('pointerdown'); await w.run(3000);
    same(`${say}: nothing changes under the finger`, names(store(a).stars), '');
    a.fire('pointerup'); await w.run(500);
    same(`${say}: what is new is there half a second after it has lifted`, names(store(a).stars), 'kim1');
    await w.run(25000); // the people and the devices, too, once an hour
    does(b, s => { s.stars.kim2 = 1; }); await now(w, b); const from = w.asked.length;
    for (let i = 0; i < 9; i++) { a.fire('pointerdown'); a.fire('pointerup'); await w.run(5000); }
    same(`${say}: and nobody asks for each touch`, w.asked.slice(from).filter(q => q.device === 'a').length, 0);
    a.ev('busy = true'); await w.run(700e3); does(b, s => { s.stars.kim3 = 1; }); await now(w, b);
    a.fire('keydown'); a.fire('keyup'); await w.run(3000); const held = names(store(a).stars); a.ev('busy = false'); await w.run(2000);
    same(`${say}: in the middle of something it waits`, [held, names(store(a).stars)], ['kim1', 'kim1,kim2,kim3']);
    await w.run(700e3); does(b, s => { s.stars.kim4 = 1; }); await now(w, b);
    a.fire('keydown'); await w.run(3000);
    same(`${say}: nor does anything change under a key that is held down`, names(store(a).stars), 'kim1,kim2,kim3');
    a.fire('keyup'); await w.run(500);
    same(`${say}: ... until it has been let go`, names(store(a).stars), 'kim1,kim2,kim3,kim4');
  },

  async 'two tabs that write down people in the same moment'(w, say) {
    const d = w.device('d'), a = await open(d); await makes(w, a);
    const beside = await open(d); await w.run(10000);
    a.ev('KVOT_FAMILY.open()'); beside.ev('KVOT_FAMILY.open()');
    inside(a).named('', 'Bo'); inside(beside).named('', 'Åsa'); inside(a).named('kim', 'Kim B'); // before either has heard of the other
    await w.run(5000); await now(w, a, beside);
    same(`${say}: all of them are there`, [a, beside].map(t => Object.values(home(t).people).map(p => p.name).sort()), Array(2).fill(['Bo', 'Eva', 'Kim B', 'Pappa', 'Åsa']));
  },

  async 'the same family again, by somebody else'(w, say) {
    const a = await open(w.device('a')), secret = await makes(w, a), b = await open(w.device('b')); await joins(w, b, secret, 'Kim');
    does(a, s => { s.stars.kim1 = 1; s.points = 100; }); await now(w, a, b);
    a.ev('KVOT_FAMILY.open()'); await w.over(inside(a).leave());
    does(a, s => { s.stars = { eva1: 1 }; s.points = 7; }); // begun anew by Eva: the store has the mark that it had
    a.ev('KVOT_FAMILY.open()'); await w.over(inside(a).begin(secret, false)); inside(a).thatIs('eva', 'Eva'); await w.run(5000);
    same(`${say}: it is not known whose it is, so it is asked`, [inside(a).whose(0), a.ev('KVOT_FAMILY.inspect().games.toy1.shares')], ['', false]);
    inside(a).plays('eva'); await w.run(5000); await now(w, a, b);
    same(`${say}: each has their own`, [await peek(w, b, 'toy1/kim'), await peek(w, b, 'toy1/eva')], [{ stars: { kim1: 1 }, points: 100 }, { stars: { eva1: 1 }, points: 7 }]);
  },

  async 'taking turns, and then another family'(w, say) {
    for (const how of ['another', 'another, where Kim has played too', 'again', 'forgotten']) {
      const a = await open(w.device('a')), secret = await makes(w, a), who = `${say} (${how})`;
      does(a, (s, m) => { s.stars.kim1 = 3; s.points = 340; m.models.kimA = 'a house'; s.loud = 9; }); await now(w, a);
      same(`${who}: Eva's turn`, await w.over(inside(a).turnTo('eva')), true);
      does(a, s => { s.stars.eva1 = 1; s.points = 40; }); await now(w, a);
      a.ev('KVOT_FAMILY.open()');
      same(`${who}: it is said that others have played here`, plain(await w.over(inside(a).others())), ['Toy']);
      const left = () => [...a.device.idb.left.values()].map(x => [x.part, x.name]).sort();
      if (how === 'again') {
        await w.over(inside(a).end().then(() => 0)); // as another device sees it: it has gone from the server
        a.ev('KVOT_FAMILY.open()'); await w.over(inside(a).begin(secret, true, 'Pappa'));
      } else {
        await w.over(inside(a).leave());
        same(`${who}: what Kim has done is still here`, left(), [['toy1', 'Kim'], ['toy1/models', 'Kim']]);
        same(`${who}: and nothing else of the family`, [a.device.idb.boxes.size, a.device.ls.has('kvot.family.v1'), store(a).points], [0, false, 40]);
        if (how === 'forgotten') { a.ev(`KVOT_FAMILY.stop('${GAME}')`); await w.run(100); same(`${who}: nor that, when this browser is to forget the game`, left(), []); continue; }
        a.ev('KVOT_FAMILY.open()'); await w.over(inside(a).begin(a.ev('FAM_LOCK.showSecret(FAM_LOCK.newSecret())'), true, 'Pappa'));
      }
      inside(a).change(h => { h.people.k2 = { name: 'kim' }; h.people.e2 = { name: 'Eva' }; }); // other ids than before
      let b = null;
      if (how.includes('Kim')) { await now(w, a); b = await open(w.device('b')); await joins(w, b, home(a).secret, 'Kim'); does(b, s => { s.stars.kim2 = 2; s.points = 500; }); await now(w, b); }
      inside(a).plays('e2'); await w.run(5000); await now(w, a);
      same(`${who}: Kim's is with the new family`, [await peek(w, a, 'toy1/k2'), await peek(w, a, 'toy1/models/k2')], [b ? { stars: { kim2: 2, kim1: 3 }, points: 500 } : { stars: { kim1: 3 }, points: 340 }, { kimA: 'a house' }]);
      same(`${who}: ... and nothing is kept beside it any more`, left(), []);
      same(`${who}: Kim's turn again`, await w.over(inside(a).turnTo('k2')), true);
      same(`${who}: with all that was there`, [store(a).points, 'kim1' in store(a).stars, names(shelf(a).models), store(a).loud], [b ? 500 : 340, true, 'kimA', 9]);
      same(`${who}: and Eva's is Eva's`, await peek(w, a, 'toy1/e2'), { stars: { eva1: 1 }, points: 40 });
      if (b) { await now(w, b); same(`${who}: on the other device too`, names(store(b).stars), 'kim1,kim2'); }
    }
  },

  async 'somebody who has played here is added to another family, and plays at once'(w, say) {
    const a = await open(w.device('a')); await makes(w, a);
    does(a, s => { s.stars.kim1 = 3; s.points = 340; }); await now(w, a); await w.over(inside(a).turnTo('eva')); await now(w, a);
    a.ev('KVOT_FAMILY.open()'); await w.over(inside(a).leave());
    a.ev('KVOT_FAMILY.open()'); await w.over(inside(a).begin(a.ev('FAM_LOCK.showSecret(FAM_LOCK.newSecret())'), true, 'Eva'));
    inside(a).plays(home(a).me); await w.run(60000); await now(w, a);
    inside(a).change(h => { h.people.k2 = { name: 'Kim' }; });
    same(`${say}: all of it is there from the first moment`, [await w.over(inside(a).turnTo('k2')), store(a).points, names(store(a).stars)], [true, 340, 'kim1']);
  },

  async 'the other tab goes on, when the one that joined another family has gone'(w, say) {
    const d = w.device('d'), a = await open(d); await makes(w, a);
    does(a, s => { s.stars.kim1 = 3; }); await now(w, a); await w.over(inside(a).turnTo('eva')); await now(w, a);
    const beside = await open(d); await now(w, beside);
    a.ev('KVOT_FAMILY.open()'); await w.over(inside(a).leave()); await w.run(100);
    a.ev('KVOT_FAMILY.open()'); await w.over(inside(a).begin(a.ev('FAM_LOCK.showSecret(FAM_LOCK.newSecret())'), true, 'Eva'));
    inside(a).change(h => { h.people.k2 = { name: 'Kim' }; Object.assign(h.games, { toy1: { who: h.me, off: false, asked: true } }); }); a.close();
    await w.run(1000); does(beside, s => { s.stars.eva1 = 1; }); await w.run(60000);
    same(`${say}: what somebody else had done here is with the new family`, await peek(w, beside, 'toy1/k2'), { stars: { kim1: 3 }, points: 0 });
  },

  async 'two begin to play as somebody who has not played before, and one of them is out of reach'(w, say) {
    const a = await open(w.device('a')), secret = await makes(w, a), b = await open(w.device('b')); await joins(w, b, secret, 'Kim'); await now(w, a, b);
    w.trouble = (d, head) => (head.do === 'put' ? 'lost' : null); // both have turned before the one has heard of the other
    same(`${say}: both are Eva`, [await w.over(inside(a).turnTo('eva')), await w.over(inside(b).turnTo('eva')), await peek(w, a, 'toy1/eva')], [true, true, null]);
    a.device.online = false; w.trouble = null;
    does(a, (s, m) => { s.stars.eva1 = 1; s.points += 8; m.models.evaA = 'a house'; }); does(b, s => { s.stars.eva2 = 1; s.points += 15; }); await w.run(60000);
    same(`${say}: the one is with the family`, await peek(w, b, 'toy1/eva'), { stars: { eva2: 1 }, points: 15 });
    does(a, s => { s.points += 2; }); a.device.online = true; a.fire('online'); await w.run(60000); await now(w, a, b);
    same(`${say}: and what the other has done is added to it`, [a, b].map(t => [names(store(t).stars), store(t).points, names(shelf(t).models)]), Array(2).fill(['eva1,eva2', 25, 'evaA']));
  },

  async 'a game is opened for the first time while the family is out of reach'(w, say) {
    const a = await open(w.device('a')), secret = await makes(w, a, 'eva');
    does(a, (s, m) => { s.stars.eva1 = 1; s.points = 50; m.models.evaA = 'a house'; s.songs.s1 = 'la'; }); await now(w, a);
    const b = await open(w.device('b')); b.ev('KVOT_FAMILY.open()'); await w.over(inside(b).begin(secret, false)); b.device.online = false;
    inside(b).thatIs('eva', 'Eva'); inside(b).close(); await w.run(3000);
    does(b, (s, m) => { s.stars.eva2 = 1; s.points += 7; m.models.evaA = 'a boat'; s.songs.s1 = 'lo'; }); await w.run(60000); does(b, s => { s.points += 2; }); await w.run(60000);
    same(`${say}: nobody has answered`, [store(b).points, b.ev('KVOT_FAMILY.inspect().games.toy1.trouble')], [9, 'offline']);
    b.device.online = true; b.fire('online'); await w.run(60000); await now(w, b, a);
    const all = () => [a, b].map(t => [names(store(t).stars), store(t).points, shelf(t).models, store(t).songs]);
    same(`${say}: what has been done there is new, in every part of the game`, all(), Array(2).fill(['eva1,eva2', 59, { evaA: 'a boat' }, { s1: 'lo' }]));
    // Shared from there again, which is as if it were the first time.
    b.device.online = false; inside(b).share(false); inside(b).share(true); await w.run(3000);
    does(a, (s, m) => { s.points += 1; m.models.evaA = 'a car'; s.songs.s1 = 'li'; }); does(b, (s, m) => { s.points += 5; m.models.evaA = 'a ship'; s.songs.s1 = 'lu'; }); await w.run(60000);
    b.device.online = true; b.fire('online'); await w.run(60000); await now(w, b, a);
    same(`${say}: and so it is when it is shared again out of reach`, all(), Array(2).fill(['eva1,eva2', 65, { evaA: 'a ship' }, { s1: 'lu' }]));
  },

  async 'the family\'s box is opened by the page'(w, say) {
    const a = await open(w.device('a')), opens = (view = '') => { a.ev(`KVOT_FAMILY.open(${view})`); const is = a.ev('KVOT_FAMILY.inspect().view'); inside(a).close(); return is; };
    same(`${say}: where there is none`, [opens(), opens("'back'")], ['start', 'start']);
    await makes(w, a);
    same(`${say}: the family, and the days that can be fetched back`, [opens(), opens("'back'"), opens("'end'"), opens('{}')], ['family', 'back', 'family', 'family']);
    inside(a).share(false);
    same(`${say}: which there are none of when it is not shared`, opens("'back'"), 'family');
    await w.run(5000);
  },

  async 'an old copy is written back when somebody else plays'(w, say) {
    const d = w.device('d'), a = await open(d), secret = await makes(w, a), b = await open(w.device('b')); await joins(w, b, secret, 'Eva', 'eva');
    does(b, s => { s.stars.eva1 = 1; s.points = 40; }); does(a, s => { s.stars.kim1 = 1; s.points = 100; }); await now(w, b, a);
    const old = await open(d, '&deaf'); await w.run(40000); // a tab that never looks at what the others have written
    same(`${say}: Eva plays`, [await w.over(inside(a).turnTo('eva')), store(a).points], [true, 40]); await now(w, a);
    old.ev('doing')(s => { s.stars.kim2 = 1; s.points += 5; }); await w.run(60000); await now(w, a, b);
    same(`${say}: whose it is goes with it`, [inside(a).whose(0), store(a).points], ['kim', 105]);
    same(`${say}: and nothing of it is Eva's`, [await peek(w, b, 'toy1/eva'), await peek(w, b, 'toy1/kim')], [{ stars: { eva1: 1 }, points: 40 }, { stars: { kim1: 1, kim2: 1 }, points: 105 }]);
  },

  async 'somebody else is to play when there is something new, there and here'(w, say) {
    for (const busy of [false, true]) {
      const a = await open(w.device(`a ${busy}`)), secret = await makes(w, a), b = await open(w.device(`b ${busy}`)); await joins(w, b, secret, 'Kim'); await now(w, a, b); await w.run(60000);
      does(b, s => { s.stars.kim1 = 1; s.points = 40; }); await now(w, b); b.close();
      a.ev(`busy = ${busy}`); does(a, s => { s.stars.kim2 = 1; s.points = 7; });
      same(`${say}${busy ? ', in the middle of something' : ''}: it goes at once`, [await w.over(inside(a).turnTo('eva')), inside(a).whose(0), store(a).points], [true, 'eva', 0]);
      same(`${say}: ... and what Kim has done on both is Kim's`, await peek(w, a, 'toy1/kim'), { stars: { kim1: 1, kim2: 1 }, points: 47 });
    }
  },

  async 'the family is left while a tab waits for its turn'(w, say) {
    const d = w.device('d'), a = await open(d); await makes(w, a); const beside = await open(d); await w.run(60000);
    w.trouble = () => ({ up: 3000 });
    does(beside, s => { s.stars.kim1 = 1; }); inside(beside).go('now'); await w.run(500);
    inside(a).go('now'); await w.run(100); // it waits
    a.ev('KVOT_FAMILY.open()'); await w.over(inside(a).leave()); await w.run(60000);
    same(`${say}: nothing more is asked or kept`, [home(a), d.idb.boxes.size, status(a)], [null, 0, '']);
  },

  async 'the dialog is shut before it is done'(w, say) {
    const a = await open(w.device('a')), secret = await makes(w, a), b = await open(w.device('b'));
    does(b, s => { s.stars.eva1 = 1; }); await now(w, a);
    const asked = w.asked.filter(q => q.device === 'b').length;
    b.ev('KVOT_FAMILY.open()'); let said = null;
    inside(b).join(secret).then(() => { said = 'joined'; }, e => { said = e.why; });
    await w.run(20); inside(b).close(); await w.run(60000);
    same(`${say}: it has not joined`, [said, home(b), b.device.ls.has('kvot.family.v1'), w.asked.filter(q => q.device === 'b').length - asked], ['left', null, false, 1]);
  },

  async 'nobody answers'(w, say) {
    for (const [how, trouble] of [['no network', () => 'lost'], ['no answer', () => ({ answer: false })]]) {
      const a = await open(w.device(`a ${how}`)); await makes(w, a); await w.run(60000);
      w.trouble = trouble;
      const from = w.asked.length;
      for (let i = 0; i < 300; i++) { does(a, s => { s.stars[`kim${i}`] = 1; }); await w.run(2000); } // ten minutes of play
      const asked = w.asked.length - from;
      check(`${say} (${how}): it is not asked more often than twice a minute, but for the first few times`, asked >= 10 && asked <= 24, `${asked} in ten minutes`);
      await w.run(700e3); // and then ten minutes when nobody does anything
      w.trouble = null; a.fire('online'); await w.run(1000);
      same(`${say} (${how}): and shares as soon as there is an answer`, Object.keys((await peek(w, a, 'toy1/kim')).stars).length, 300);
    }
    const a = await open(w.device('b')); await makes(w, a); await w.run(60000);
    const from = w.asked.length;
    for (let i = 0; i < 600; i++) { does(a, s => { s.stars[`kim${i}`] = 1; }); await w.run(1000); } // never still for two seconds
    // Now and then once more, for what was done while it was under way.
    const asked = w.asked.length - from;
    check(`${say}: with an answer it is twice a minute for each box`, asked >= 3 * 18 && asked <= 3 * 22 + 20, `${asked} in ten minutes for three boxes`);
  },

  async 'what the dialog says of how it stands'(w, say) {
    const d = w.device('d'), a = await open(d); await makes(w, a); await w.run(60000);
    a.ev('KVOT_FAMILY.open()');
    const heard = new Set(), untrue = [];
    for (let i = 0; i < 400; i++) {
      if (i % 37 === 0 && i < 300) does(a, s => { s.stars[`kim${i}`] = 1; });
      await w.run(250);
      const now1 = status(a); heard.add(now1.replace(/ kl\..*/, ''));
      if (now1.includes('Allt är delat')) { const there = await peek(w, a, 'toy1/kim'); if (names(there.stars) !== names(store(a).stars)) untrue.push(i); }
    }
    same(`${say}: all is shared only when it is`, untrue, []);
    same(`${say}: and it says what else it is`, [...heard].sort(), ['Allt är delat. Senast', 'Delar …', 'Det som är nytt delas strax.']);
    // The people and the devices have a box of their own, which may be in trouble when the game has none.
    w.trouble = (dd, head) => (head.do === 'put' && head.box === people ? 'lost' : null);
    const keys = await inside(a).keysOf(home(a).secret), people = await a.ev('FAM_LOCK').nameOf(keys, 'familj');
    inside(a).named('', 'Bo'); await w.run(4000);
    check(`${say}: also when only the people cannot be told`, status(a).includes('Ingen kontakt just nu'), status(a));
    w.trouble = null;
  },

  async 'one of its files does not come'(w, say) {
    const a = await open(w.device('a')); await makes(w, a);
    const real = Object.keys(a.ev('KVOT_FAMILY')).filter(k => !['inside', 'now', 'inspect'].includes(k)).sort(); // but what is for the tests
    for (const name of ['family-merge.js', 'family-lock.js', 'family-sync.js', 'family-words.js']) {
      for (const d of [a.device, w.device(`without ${name}`)]) { // in a family, and in none
        const t = await d.open(SCRIPTS.filter(s => s.name.startsWith('../js/') && !s.name.endsWith(name))), asked = w.asked.length;
        same(`${say}: ${name}: a game can ask for all that there is`, t.ev('typeof KVOT_FAMILY !== "undefined" && Object.keys(KVOT_FAMILY).sort()'), real);
        same(`${say}: ${name}: and nothing is shared`, plain(t.ev(`KVOT_FAMILY.game({ id: 'x', parts: [] }); [KVOT_FAMILY.ready(), KVOT_FAMILY.on('x'), KVOT_FAMILY.also('x'), KVOT_FAMILY.me(), KVOT_FAMILY.changed('x') || '', KVOT_FAMILY.refresh() || '', KVOT_FAMILY.stop('x') || '', KVOT_FAMILY.open() || '']`)), [false, false, '', '', '', '', '', '']);
        await w.run(60000);
        same(`${say}: ${name}: nobody is asked`, w.asked.slice(asked).filter(x => x.tab === t).length, 0);
        t.close();
      }
    }
    check(`${say}: only what needs it stops`, w.failures.every(f => /family-sync\.js stopped/.test(f)), w.failures); w.failures.length = 0;
    await now(w, a);
    same(`${say}: and the family is as it was`, Object.values(home(a).people).map(p => p.name).sort(), ['Eva', 'Kim', 'Pappa']);
  },

  async 'the turn is somebody else\'s'(w, say) {
    const d = w.device('d'), a = await open(d); await makes(w, a); await w.run(60000);
    const beside = await open(d); await w.run(10000);
    inside(a).go('now'); await w.run(30); a.sleep(); // it holds the lock
    beside.ev('KVOT_FAMILY.open()');
    const after = [];
    for (let i = 0; i < 4 && !after.some(x => !x[1]); i++) {
      press(beside, 'Byt till Eva');
      const words = note(beside), from = w.clock.t;
      await w.until(() => note(beside) !== words);
      after.push([Math.round((w.clock.t - from) / 1000), note(beside)]);
    }
    const no = 'Det går inte just nu: Toy är öppet i en annan flik, eller mitt i något. Stäng det och försök igen.';
    same(`${say}: whoever asks waits a quarter of a minute and is told; at the fourth time it is taken over`, after, [[15, no], [15, no], [15, no], [0, '']]);
    same(`${say}: and Eva plays`, [inside(beside).whose(0), w.stolen], ['eva', 1]);
    a.wake(); await w.run(30000); await now(w, a, beside);
    same(`${say}: on both`, [inside(a).whose(0), inside(beside).whose(0)], ['eva', 'eva']);
  },

  async 'what is said when it does not go'(w, say) {
    const wrong = (status, error) => () => ({ says: [status, typeof error === 'string' && error.startsWith('<') ? error : `${JSON.stringify({ error })}\n`] });
    const portal = wrong(200, '<html>Welcome to the hotel\'s network'), off = 'Det går inte att nå servern just nu. Försök igen om en stund.';
    // Making a family.
    const a = await open(w.device('a'));
    a.ev('KVOT_FAMILY.open()'); press(a, 'Skapa en familj');
    for (const [what, trouble, words] of [['somebody else answers', portal, off], ['it is down', wrong(503, 'closed'), off], ['the day\'s families are made', wrong(429, 'often'), 'Det går inte att skapa fler familjer just nu. Försök igen en annan dag.'], ['no room for more', wrong(507, 'full'), 'Det går inte att skapa fler familjer just nu. Försök igen en annan dag.']]) {
      w.trouble = trouble; types(a, 'Pappa'); await w.run(1000);
      same(`${say}: a family is made, and ${what}`, [note(a), home(a)], [words, null]);
    }
    w.trouble = null; types(a, 'Pappa'); await w.run(1000);
    same(`${say}: and then it goes`, [note(a), those(a, 'h2')[0].textContent], ['', 'Bjud in en enhet']);
    // A code.
    for (const [what, trouble, words] of [['too many of them', wrong(429, 'often'), 'Det går inte att göra en kod just nu. Skicka länken i stället, eller försök igen om en kvart.'], ['no room', wrong(507, 'full'), 'Det går inte att göra en kod just nu. Skicka länken i stället, eller försök igen om en kvart.'], ['no answer', () => 'lost', off]]) {
      w.trouble = trouble; press(a, 'Visa en kod'); await w.run(1000);
      same(`${say}: a code is asked for: ${what}`, [note(a), said(a, 'kvf-shown')], [words, '']);
    }
    w.trouble = null; press(a, 'Visa en kod'); await w.run(1000);
    const code = said(a, 'kvf-shown'), b = await open(w.device('b'));
    check(`${say}: and then there is one`, /^[A-Z]{5} [A-Z]{5}$/.test(code), code);
    b.ev('KVOT_FAMILY.open()'); press(b, 'Gå med i en familj');
    for (const [what, trouble, typed, words] of [['not one', null, 'hej', 'En kod har tio bokstäver och inga vokaler, till exempel BCDFG HJKLM.'], ['an old one', null, 'BCDFG HJKLM', 'Den koden finns inte. Är alla bokstäver rätt? En kod gäller bara i en kvart: be annars om en ny.'],
      ['too many tries', wrong(429, 'often'), code, 'Det har varit för många försök. Vänta en kvart och prova igen.'], ['no answer', () => 'lost', code, off]]) {
      w.trouble = trouble; types(b, typed); await w.run(1000);
      same(`${say}: a code is typed: ${what}`, [note(b), home(b)], [words, null]);
    }
    w.trouble = null; types(b, code.toLowerCase()); await w.run(1000);
    same(`${say}: and then it goes`, [note(b), those(b, 'h2')[0].textContent], ['', 'Vem använder den här enheten mest?']);
    press(b, 'Pappa'); await w.run(5000); await now(w, a, b);
    // In the settings and in the dialog, when something is to be shared.
    const settings = t => { const s = plain(t.ev('KVOT_FAMILY').inspect()).games.toy1.trouble; return [s, status(t)]; };
    a.ev('KVOT_FAMILY.open()'); await w.run(40000);
    for (const [trouble, kind, words, rest] of [[wrong(413, 'size'), 'size', 'Det finns inte plats för mer.', 600], [wrong(507, 'full'), 'full', 'Det finns inte plats för mer.', 600], [wrong(429, 'often'), 'often', 'Det har varit så mycket att dela', 3600], [portal, 'offline', 'Ingen kontakt just nu.', 0]]) {
      w.trouble = (d, head) => (head.do === 'put' ? trouble() : null);
      does(a, s => { s.points++; }); await w.run(40000);
      const [is, text1] = settings(a);
      check(`${say}: ${kind} when it is to be shared`, is === kind && text1.startsWith('Delas med familjen. Här spelar Pappa.') && text1.includes(words), [is, text1]);
      const from = w.asked.length;
      if (rest) { for (let i = 0; i < 20; i++) { does(a, s => { s.points++; }); await w.run(20000); } check(`${say}: ${kind}: it is left alone for a while`, w.asked.slice(from).filter(q => q.do === 'put').length === 0, w.asked.slice(from).map(q => q.do)); }
      w.trouble = null; await w.run((rest || 60) * 1000 + 30000);
      same(`${say}: ${kind}, and then it goes`, [settings(a)[0], (await peek(w, a, 'toy1/pappa'.replace('pappa', home(a).me))).points], ['', store(a).points]);
    }
    w.trouble = wrong(404, 'gone'); b.ev('KVOT_FAMILY.open()'); await now(w, b);
    same(`${say}: the family is gone`, [home(b).gone, dialogText(b).includes('Har någon av er skapat en ny familj? Öppna den nya länken här.'), those(b, 'button').filter(x => (x.attributes.class || '').includes('kvf-go')).length], [true, true, 0]);
    press(b, 'Skapa den igen'); w.trouble = wrong(507, 'full'); await w.run(1000);
    w.trouble = null; press(b, 'Skapa den igen'); await w.until(() => those(b, 'button', 'Bjud in en enhet …').length, 5000); // others can be asked to join
    same(`${say}: and is made once more, of what is here`, [home(b).gone, those(b, 'button', 'Bjud in en enhet …').length, ((await peek(w, b, `toy1/${home(b).me}`)) || {}).points, Object.keys(((await peek(w, b, 'familj')) || {}).devices || {}).length], [false, 1, store(b).points, 2]);
  },

  async 'the browser keeps nothing'(w, say) {
    const a = await open(w.device('a')), secret = await makes(w, a), d = w.device('b'), b = await open(d);
    does(a, s => { s.stars.kim1 = 1; }); await now(w, a);
    d.full = true;
    b.ev('KVOT_FAMILY.open()'); await w.over(inside(b).join(secret));
    press(b, 'Kim'); await w.run(5000);
    check(`${say}: it is said that it lasts until the page is closed`, dialogText(b).includes('webbläsaren sparar det inte. Det gäller tills sidan stängs.'), dialogText(b));
    same(`${say}: it is in the family until then`, [names(store(b).stars), d.ls.has('kvot.family.v1')], ['kim1', false]);
  },

  async 'another tab leaves while this one looks'(w, say) {
    const d = w.device('d'), a = await open(d); await makes(w, a);
    const beside = await open(d); await w.run(10000);
    a.ev('KVOT_FAMILY.open()'); press(a, 'Lägg till någon');
    beside.ev('KVOT_FAMILY.open()'); press(beside, 'Lämna familjen …'); await w.run(100);
    same(`${say}: it is said that nobody else is in it`, [dialogText(beside).includes('Ingen annan enhet är med.'), dialogText(beside).includes('Har ni turats om')], [true, false]);
    press(beside, 'Lämna'); await w.run(5000);
    same(`${say}: what is shown is where one begins`, [those(a, 'h2')[0].textContent, those(a, 'button', 'Skapa en familj').length, home(a)], ['Familjen', 1, null]);
  },

  async 'somebody is removed'(w, say) {
    const a = await open(w.device('a')), secret = await makes(w, a, 'eva'), b = await open(w.device('b'));
    await joins(w, b, secret, 'Kim', 'kim'); does(b, (s, m) => { s.stars.kim1 = 1; m.models.kimA = 'a house'; }); await now(w, b, a);
    // What Kim has done in another game, whose page this is not.
    const keys = await inside(a).keysOf(secret), lock = a.ev('FAM_LOCK');
    for (const box of ['piano/kim', 'piano/eva']) { const [it, name] = [await lock.lock(keys, box, { v: 1, gen: 'g', seen: {}, data: {} }), await lock.nameOf(keys, box)]; await w.server.ask(`/f/${keys.id}`, new Uint8Array([...new TextEncoder().encode(`${JSON.stringify({ do: 'put', pass: keys.pass, box: name, ver: 0 })}\n`), ...it]), 'other'); }
    const had = await boxes(w, a);
    a.ev('KVOT_FAMILY.open()');
    does(b, s => { s.stars.kim2 = 1; }); inside(b).go('now'); // just then something is on its way
    await w.over(inside(a).removePerson('kim')); await w.run(60000); await now(w, b, a);
    same(`${say}: the boxes go, and stay away, and nobody else's do`, [had - await boxes(w, a), await peek(w, a, 'piano/kim'), await peek(w, a, 'piano/eva')], [3, null, {}]);
    same(`${say}: where Kim played nothing has gone, and it is asked who plays`, [names(store(b).stars), names(shelf(b).models), inside(b).whose(0)], ['kim1,kim2', 'kimA', '']);
  },

  async 'somebody is removed just as a device hands over what they have done'(w, say) {
    const a = await open(w.device('a')), secret = await makes(w, a, 'eva'), b = await open(w.device('b'));
    await joins(w, b, secret, 'Kim', 'kim'); does(b, s => { s.stars.kim1 = 1; }); await now(w, b, a); await w.run(60000);
    const had = await boxes(w, a);
    w.trouble = (d, head) => (d === b.device && head.do === 'put' ? { up: 5000 } : null); // it has seen that the box is there, and is on its way
    does(b, s => { s.stars.kim2 = 1; }); inside(b).go('now'); await w.run(1000);
    await w.over(inside(a).removePerson('kim')); await w.run(60000); w.trouble = null; await w.run(60000); await now(w, a);
    same(`${say}: it does not put them there again`, [had - await boxes(w, a), await peek(w, a, 'toy1/kim')], [2, null]);
    same(`${say}: and what they have done is still where they did it`, [names(store(b).stars), inside(b).whose(0)], ['kim1,kim2', '']);
  },

  async 'somebody is removed, and a device that has not heard of it puts them there again'(w, say) {
    const a = await open(w.device('a')), secret = await makes(w, a, 'eva'), b = await open(w.device('b')), people = await a.ev('FAM_LOCK').nameOf(await inside(a).keysOf(secret), 'familj');
    await joins(w, b, secret, 'Kim', 'kim'); does(b, s => { s.stars.kim1 = 1; }); await now(w, b, a); await w.run(60000);
    const had = await boxes(w, a);
    w.trouble = (d, head) => (d === a.device && head.do === 'put' && head.box === people ? { up: 5000 } : null); // the boxes have gone, and the others are being told why
    let over = false; inside(a).removePerson('kim').then(() => { over = true; }); await w.run(1500);
    does(b, s => { s.stars.kim2 = 1; }); await w.over(inside(b).go('now'));
    check(`${say}: so it does`, !over && (await peek(w, a, 'toy1/kim')) !== null);
    await w.until(() => over); w.trouble = null; await w.run(60000); await now(w, b, a);
    same(`${say}: and there they go again`, [had - await boxes(w, a), await peek(w, a, 'toy1/kim')], [2, null]);
  },

  async 'the browser has no more room'(w, say) {
    const d = w.device('d'), a = await open(d), secret = await makes(w, a), b = await open(w.device('b')); await joins(w, b, secret, 'Kim');
    does(a, s => { s.stars.kim0 = 1; s.points = 10; }); await now(w, a, b);
    d.full = true;
    does(a, s => { s.stars.kim1 = 1; s.points += 5; }); await w.run(60000);
    does(b, s => { s.stars.kim2 = 1; s.points += 7; delete s.stars.kim0; }); await now(w, b); await w.run(200000);
    does(a, s => { s.stars.kim3 = 1; }); await w.run(60000);
    d.full = false; does(a, s => { s.points += 1; }); await w.run(60000); await now(w, a, b);
    same(`${say}: everything is there, once`, [a, b].map(t => [names(store(t).stars), store(t).points]), Array(2).fill(['kim1,kim2,kim3', 23]));
  },
};

/* ── A sharing with something in between, at every step of it ──────────── */

const SIX = [0, 1, 2, 3, 4, 5].map(i => `kim${i}`);
/* What has been done, and not been shared yet, when the sharing begins. */
const NEW = {
  here: { a: s => { s.stars.kimA = 1; s.points += 5; delete s.stars.kim1; } },
  there: { b: s => { s.stars.kimB = 1; s.points += 7; delete s.stars.kim2; } },
  'on both sides, put in between': { a: s => { s.stars.kimA = 1; s.points += 5; delete s.stars.kim1; }, b: s => { s.stars.kimB = 1; s.points += 7; delete s.stars.kim2; }, late: true },
};
const awhile = (w, set, back) => { set(); w.clock.at(4000, back); };
/* What comes in between: does(w, device, page); `whole`: whether everything then has to be right to the last point. */
const CUTS = {
  'the tab is closed': { does: (w, d, t) => t.close() },
  'hidden, and then closed': { does: (w, d, t) => { t.hide(); w.clock.at(3, () => t.close()); } },
  'the network goes': { does: (w, d) => awhile(w, () => { d.online = false; }, () => { d.online = true; }) },
  'an answer is lost': { does: (w, d) => awhile(w, () => { w.trouble = (dd, head) => (dd === d && head.do === 'put' ? { answer: false } : null); }, () => { w.trouble = null; }) },
  'the database refuses': { does: (w, d) => awhile(w, () => { w.idbTrouble = dd => dd === d; }, () => { w.idbTrouble = null; }) },
  'the database is lost': { does: (w, d) => { d.idb.lost++; } },
  'the database refuses to be written': { does: (w, d) => awhile(w, () => { w.idbTrouble = (dd, mode) => dd === d && mode === 'readwrite'; }, () => { w.idbTrouble = null; }) },
  'the database never answers': { does: (w, d) => awhile(w, () => { w.idbTrouble = dd => dd === d && 'never'; }, () => { w.idbTrouble = null; }) },
  'the browser\'s storage is full': { does: (w, d) => awhile(w, () => { d.full = true; }, () => { d.full = false; }) },
  'the page sleeps a minute': { does: (w, d, t) => { t.sleep(); w.clock.at(60000, () => t.wake()); } },
  'the page sleeps, and another tab goes on': { tab: true, does: (w, d, t, beside) => { t.sleep(); w.clock.at(100, () => inside(beside).go()); w.clock.at(60000, () => t.wake()); } },
  'a sharing in another tab': { tab: true, does: (w, d, t, beside) => inside(beside).go() },
  'somebody goes on': { does: (w, d, t) => does(t, s => { s.stars.kimZ = 1; s.points += 9; }), more: true },
  'it is unticked, and ticked again': { does: (w, d, t) => { inside(t).share(false); w.clock.at(500, () => inside(t).share(true)); }, larger: true },
};

/** Two devices where Kim plays, and one where Eva does; all in step, with much done. */
async function three(w) {
  const d = w.device('d'), a = await open(d), secret = await makes(w, a);
  const c = await open(w.device('c')); await joins(w, c, secret, 'Eva', 'eva'); does(c, (s, m) => { s.stars.eva1 = 1; s.points = 40; m.models.evaA = 'a cat'; }); await now(w, c); c.close();
  const b = await open(w.device('b')); await joins(w, b, secret, 'Kim', 'kim');
  does(a, (s, m) => { for (const k of SIX) s.stars[k] = 1; s.points = 100; m.models.kimA = 'a house'; });
  await now(w, a, b); await w.run(40000);
  return { d, a, b };
}
/** Something that begins and, when so many of its steps have been taken, something else; as many as there are when `at` is -1. */
async function between(w, d, at, begin, over, other) {
  let steps = 0, did = false;
  w.clock.after = it => { if (it.owner && it.owner.device !== d) return; steps++; if (!did && steps === at) { did = true; other(); } };
  begin();
  await w.until(over, 1500);
  w.clock.after = null;
  return steps;
}

async function cut(fresh, what, at) {
  const w = new World(5), { d, a, b } = await three(w), beside = what.tab ? await open(d) : null, wrong = [];
  await w.run(1000);
  if (fresh.b && !fresh.late) { does(b, fresh.b); await now(w, b); }
  if (fresh.a) does(a, fresh.a);
  if (fresh.late) w.clock.at(45, () => { does(b, fresh.b); inside(b).go('now'); });
  let over = false;
  const steps = await between(w, d, at, () => { inside(a).go('now').then(() => { over = true; }); }, () => over && !fresh.late, () => what.does(w, d, a, beside));
  if (at < 0) return steps;
  await w.run(100000);
  let t = a;
  if (a.closed) t = await open(d);
  does(t, s => { s.stars.kimC = 1; s.points += 11; delete s.stars.kim3; });
  await w.run(200000);
  await now(w, t, b, ...(beside ? [beside] : []));
  const box = await peek(w, b, 'toy1/kim'), want = new Set([...SIX, 'kimC']); let points = 111;
  want.delete('kim3');
  if (fresh.a) { want.add('kimA'); want.delete('kim1'); points += 5; }
  if (fresh.b) { want.add('kimB'); want.delete('kim2'); points += 7; }
  if (what.more) { want.add('kimZ'); points += 9; }
  const have = Object.keys(box.stars), lost = [...want].filter(k => !have.includes(k)), back = have.filter(k => !want.has(k));
  if (lost.length) wrong.push(`lost ${lost}`);
  // Ticked again it is a first meeting: what was just taken away on the one side may be there again, and the larger number of points stands.
  if (back.some(k => !(what.larger && ['kim1', 'kim2'].includes(k)))) wrong.push(`came back ${back}`);
  if (what.larger ? box.points < 111 || box.points > points : box.points !== points) wrong.push(`${box.points} points for ${points}`);
  for (const q of [t, b, ...(beside ? [beside] : [])]) if (names(store(q).stars) !== names(box.stars) || store(q).points !== box.points || names(shelf(q).models) !== 'kimA') wrong.push(`${q.device.name} has ${names(store(q).stars)}, ${store(q).points}, ${names(shelf(q).models)}, and the box ${have.sort()}, ${box.points}`);
  const eva = await peek(w, b, 'toy1/eva');
  if (names(eva.stars) !== 'eva1' || eva.points !== 40) wrong.push(`Eva has ${names(eva.stars)}`);
  const { puts } = w.server.counts;
  await now(w, t, b);
  if (w.server.counts.puts !== puts) wrong.push('it does not come to rest');
  return [...wrong, ...w.failures];
}

/* ── Somebody else is to play, with something in between, at every step ── */

const TURNS = {
  'a sharing that was due': { does: (w, d, t) => inside(t).go() },
  'a sharing in another tab': { tab: true, does: (w, d, t, beside) => inside(beside).go() },
  'she who played goes on': { does: (w, d, t) => does(t, s => { s.stars.kimZ = 1; s.points += 9; }), more: true },
  'the page is closed': { does: (w, d, t) => t.close(), shut: true },
  'the page sleeps, and another tab goes on': { tab: true, does: (w, d, t, beside) => { t.sleep(); w.clock.at(100, () => inside(beside).go()); w.clock.at(60000, () => t.wake()); } },
  'the network goes': { does: (w, d, t) => { d.online = false; w.clock.at(8000, () => { d.online = true; t.fire('online'); }); } },
  'the database refuses': { does: (w, d) => awhile(w, () => { w.idbTrouble = dd => dd === d; }, () => { w.idbTrouble = null; }) },
  'another tab turns back': { tab: true, does: (w, d, t, beside) => { inside(beside).turnTo('kim').catch(() => {}); } },
  'the other device goes on': { does: (w, d, t, beside, b) => { does(b, s => { s.stars.kimY = 1; s.points += 4; }); inside(b).go('now'); }, there: true },
  'the family is left': { does: (w, d, t) => { t.ev('KVOT_FAMILY.open()'); inside(t).leave(); }, left: true },
};
async function turn(what, at) {
  const w = new World(5), { d, a, b } = await three(w), beside = what.tab ? await open(d) : null, wrong = [], { secret } = home(b);
  await w.run(1000);
  let said;
  const steps = await between(w, d, at, () => { inside(a).turnTo('eva').then(v => { said = v; }, e => { said = e.why || String(e); }); }, () => said !== undefined, () => what.does(w, d, a, beside, b));
  if (at < 0) return steps;
  await w.run(200000);
  let t = a;
  if (a.closed) t = await open(d);
  if (what.left && home(t)) wrong.push('it is still in the family');
  await now(w, ...(what.left ? [b] : [t, b]), ...(beside ? [beside] : []));
  const [kim, eva, kimM, evaM] = await Promise.all(['toy1/kim', 'toy1/eva', 'toy1/models/kim', 'toy1/models/eva'].map(box => peek(w, b, box, secret)));
  // What was done in that moment was done by whoever the page said played then: it is with one of the two, and only there.
  if (what.more) {
    if (!('kimZ' in kim.stars) === !('kimZ' in eva.stars)) wrong.push('what was done in between is in both boxes, or in none');
    delete kim.stars.kimZ; delete eva.stars.kimZ;
  }
  const more = [what.more ? 9 : 0, what.there ? 4 : 0];
  if (kim.points + eva.points !== 140 + more[0] + more[1] || (!what.more && eva.points !== 40)) wrong.push(`points: ${kim.points} and ${eva.points}`);
  if (names(kim.stars) !== [...SIX, ...(what.there ? ['kimY'] : [])].sort().join() || names(kimM) !== 'kimA') wrong.push(`Kim has ${names(kim.stars)}, ${names(kimM)}`);
  if (names(eva.stars) !== 'eva1' || names(evaM) !== 'evaA') wrong.push(`Eva has ${names(eva.stars)}, ${names(evaM)}`);
  if (said === undefined && !what.shut) wrong.push('it is never over');
  if (!what.left) {
    const who = inside(t).whose(0);
    if (who !== inside(t).whose(1)) wrong.push(`the one part is ${who}'s, the other ${inside(t).whose(1)}'s`);
    if (said === true && who !== 'eva' && !what.tab) wrong.push(`changed, and ${who} plays`);
    if (said !== true && !what.shut && who !== 'kim') wrong.push(`not changed (${said}), and ${who} plays`);
    const [box, m] = who === 'eva' ? [eva, evaM] : [kim, kimM], here = Object.keys(store(t).stars).filter(k => k !== 'kimZ').sort().join();
    if (here !== names(box.stars) || names(shelf(t).models) !== names(m)) wrong.push(`${who} plays, and the page has ${here}, ${names(shelf(t).models)}`);
  }
  return [...wrong, ...w.failures];
}

/** One of those at every step it has: how many there were, and what went wrong at which. */
async function everywhere(name, once) {
  const steps = await once(-1), at = [];
  let example = '';
  for (let i = 1; i <= steps; i++) {
    let wrong;
    try { wrong = await once(i); } catch (e) { wrong = [e.stack.split('\n').slice(0, 3).join(' ')]; }
    if (wrong.length) { at.push(i); example ||= wrong.join('; '); }
  }
  check(name, !at.length, `at ${at.length} of ${steps} steps (${at.slice(0, 12)}): ${example}`);
  return steps;
}

/* ── A family at play ──────────────────────────────────────────────────── */

const KINDS = {
  'nothing wrong': {}, hidden: { hide: 1 }, net: { hide: 1, net: 1 }, closed: { hide: 1, net: 1, close: 1 }, tabs: { hide: 1, close: 1, tabs: 1 }, 'tabs, net': { hide: 1, close: 1, tabs: 1, net: 1 },
  turns: { hide: 1, turn: 1 }, 'turns, net': { hide: 1, net: 1, close: 1, turn: 1 }, 'turns, tabs': { hide: 1, close: 1, turn: 1, tabs: 1 },
  sleep: { hide: 1, sleep: 1, close: 1, net: 1 }, 'sleep, tabs': { hide: 1, sleep: 1, close: 1, net: 1, tabs: 1 },
  slow: { hide: 1, tabs: 1, slow: 1 }, 'slow, turns': { hide: 1, tabs: 1, slow: 1, turn: 1, close: 1 },
  all: { hide: 1, net: 1, close: 1, turn: 1, tabs: 1, sleep: 1 },
};
const WHO = ['kim', 'eva'];
async function round(kind, seed) {
  const w = new World(seed), rnd = chance(seed * 31 + 7), { pick } = rnd, wrong = [], devices = [w.device('d0')];
  const lessons = new Map(), models = new Map(), songs = [], removed = new Set(), points = { kim: 0, eva: 0 };
  let n = 0;
  const first = await open(devices[0]), secret = await makes(w, first, 'kim');
  for (let i = 1; i < 2 + rnd.upTo(2); i++) { devices.push(w.device(`d${i}`)); await joins(w, await open(devices[i]), secret, 'Pappa', pick(WHO)); }
  await w.run(60000);
  w.lag.net = kind.slow ? 3000 + rnd.upTo(6000) : rnd() < 0.5 ? 40 : 200 + rnd.upTo(600);
  if (kind.net) {
    w.trouble = () => {
      const r = rnd();
      return r < 0.05 ? 'lost' : r < 0.10 ? { answer: false } : r < 0.14 ? { up: 21000 + rnd() * 9000, goesOn: true } // it arrives when nobody waits for it any more
        : r < 0.25 ? { up: 40 + rnd() * 3000, down: 40 + rnd() * 3000 } : null;
    };
  }
  const act = (d, t) => {
    const who = inside(t).whose(0), name = `${who}${++n}`, r = rnd();
    if (!who) return;
    w.say(d.name, d.tabs.indexOf(t), who, r < 0.55 ? `does ${name}` : r < 0.65 ? 'takes something away' : r < 0.8 ? `song s${n}` : `draws ${name}`);
    if (r < 0.55) { const p = 1 + rnd.upTo(4); does(t, s => { s.stars[name] = 1; s.points += p; }); lessons.set(name, who); points[who] += p; }
    else if (r < 0.65) { const own = Object.keys(store(t).stars).filter(k => k.startsWith(who)); if (own.length) { const k = pick(own); does(t, s => { delete s.stars[k]; }); removed.add(k); } }
    else if (r < 0.8) { does(t, s => { s.songs[`s${n}`] = 'la'; }); songs.push(`s${n}`); }
    else { does(t, (s, m) => { m.models[name] = 'm'; }); models.set(name, who); }
  };
  for (let i = 0; i < 40 + rnd.upTo(60); i++) {
    const d = pick(devices), r = rnd();
    if (!d.tabs.length) { if (rnd() < 0.5) await open(d); await w.run(rnd() * 20000); continue; }
    const awake = d.tabs.filter(t => !t.asleep && !t.hidden), t = awake.length ? pick(awake) : null, any = pick(d.tabs), tab = `${d.name} ${d.tabs.indexOf(any)}`;
    if (r < 0.55) { if (t) act(d, t); }
    else if (r < 0.65 && kind.hide) { if (!any.asleep) { any.hide(!any.hidden); w.say(tab, any.hidden ? 'hidden' : 'seen'); } }
    else if (r < 0.70 && kind.close) { if (rnd() < 0.6 && !any.asleep) any.hide(); if (rnd() < 0.5) await w.run(rnd() * 200); any.close(); w.say(tab, 'closed'); if (rnd() < 0.7) await open(d); }
    else if (r < 0.75 && kind.tabs) { if (d.tabs.length < 2) { await open(d); w.say(d.name, 'another tab'); } }
    else if (r < 0.83 && kind.turn && t) {
      const to = pick(WHO), from = inside(t).whose(0);
      if (from && to !== from) {
        let said;
        w.say(d.name, d.tabs.indexOf(t), `change to ${to}`);
        inside(t).turnTo(to).then(v => { said = v; w.say(d.name, `change to ${to}:`, v); }, e => { said = e; w.say(d.name, 'no change:', e.why || e.stack); if (!e.why) wrong.push(`turning: ${e.stack}`); });
        if (rnd() < 0.8) await w.until(() => said !== undefined || t.closed || t.asleep, 100000);
      }
    }
    else if (r < 0.88 && kind.sleep) { if (any.asleep) { any.wake(); if (any.hidden) any.hide(false); w.say(tab, 'wakes'); } else { if (!any.hidden) any.hide(); await w.run(rnd() * 100); any.sleep(); w.say(tab, 'sleeps'); } }
    else if (r < 0.92 && kind.net) { d.online = !d.online; w.say(d.name, d.online ? 'online' : 'offline'); if (d.online) for (const q of d.tabs) if (!q.asleep) q.fire('online'); }
    const waits = rnd();
    await w.run(waits < 0.5 ? rnd() * 3000 : waits < 0.9 ? rnd() * 30000 : rnd() * 200000);
  }
  // Nobody does anything more: every device is opened anew, and all are brought in step.
  w.trouble = null; w.lag.net = 40;
  const tabs = [];
  for (const d of devices) { d.online = true; for (const t of d.tabs) { if (t.asleep) t.wake(); if (t.hidden) t.hide(false); } }
  await w.run(120000);
  for (const d of devices) { for (const t of [...d.tabs]) t.close(); }
  await w.run(1000);
  for (const d of devices) tabs.push(await open(d));
  await w.run(5000);
  await now(w, ...tabs); await now(w, ...tabs);
  const box = {}, model = {};
  for (const who of WHO) { box[who] = await peek(w, tabs[0], `toy1/${who}`) || { stars: {}, points: 0 }; model[who] = await peek(w, tabs[0], `toy1/models/${who}`) || {}; }
  for (const who of WHO) {
    for (const [what, have, did] of [['lessons', box[who].stars, lessons], ['models', model[who], models]]) {
      const mixed = Object.keys(have).filter(k => !k.startsWith(who)), lost = [...did].filter(([k, by]) => by === who && !removed.has(k) && !(k in have)).map(([k]) => k), back = Object.keys(have).filter(k => removed.has(k));
      if (mixed.length) wrong.push(`${who} has somebody else's ${what}: ${mixed}`);
      if (lost.length) wrong.push(`${who} has lost ${what}: ${lost}`);
      if (back.length) wrong.push(`${who} has ${what} back that were taken away: ${back}`);
    }
    if (box[who].points !== points[who]) wrong.push(`${who} has ${box[who].points} points for ${points[who]}`);
  }
  devices.forEach((d, i) => {
    const t = tabs[i], who = inside(t).whose(0), s = store(t);
    if (!who || who !== inside(t).whose(1)) wrong.push(`${d.name}: ${who || 'nobody'} plays, and draws as ${inside(t).whose(1)}`);
    else if (names(s.stars) !== names(box[who].stars) || s.points !== box[who].points || names(shelf(t).models) !== names(model[who])) wrong.push(`${d.name} does not have what ${who} has`);
    const missing = songs.filter(k => !(k in s.songs));
    if (missing.length) wrong.push(`${d.name} has no ${missing}`);
  });
  const { puts } = w.server.counts;
  await now(w, ...tabs);
  if (w.server.counts.puts !== puts) wrong.push('it does not come to rest');
  if (wrong.length && process.env.LOG) console.log(w.log.slice(-Number(process.env.LOG)).join('\n'));
  return { wrong: [...wrong, ...w.failures], stolen: w.stolen };
}

/* ── All of it ─────────────────────────────────────────────────────────── */

const [part = '', ...more] = process.argv.slice(2), word = part === 'play' ? '' : more[0] || '';
const wanted = (p, name) => (!part || part === p) && name.includes(word);
if (part && !['stories', 'cuts', 'turning', 'play'].includes(part)) throw new Error('stories, cuts, turning or play?');

for (const [name, story] of Object.entries(STORIES)) {
  if (!wanted('stories', name)) continue;
  const w = new World(3);
  try { await story(w, name); } catch (e) { check(name, false, e.stack); }
  same(`${name}: nothing went wrong in the page`, w.failures, []);
}
let steps = 0, rounds = 0, stolen = 0;
for (const [name, what] of Object.entries(CUTS)) {
  for (const [when, fresh] of Object.entries(NEW)) { const all = `new ${when}, and ${name}`; if (wanted('cuts', all)) steps += await everywhere(all, at => cut(fresh, what, at)); }
}
for (const [name, what] of Object.entries(TURNS)) if (wanted('turning', name)) steps += await everywhere(`somebody else is to play, and ${name}`, at => turn(what, at));
if (wanted('play', '')) {
  const [many = 6, seed = Date.now() % 1e6, only] = more;
  for (const [name, kind] of Object.entries(KINDS)) {
    if (only && !name.includes(only)) continue;
    const at = [];
    let example = '';
    for (let i = 0; i < many; i++) {
      let r;
      try { r = await round(kind, Number(seed) + i); } catch (e) { r = { wrong: [e.stack], stolen: 0 }; }
      rounds++; stolen += r.stolen;
      if (r.wrong.length) { at.push(Number(seed) + i); example ||= r.wrong.join('; '); }
    }
    check(`at play, ${name}`, !at.length, `${at.length} of ${many} rounds (seeds ${at.slice(0, 8)}): ${example}`);
  }
  console.log(`(play: ${rounds} rounds from seed ${seed}, ${stolen} locks taken over)`);
}
console.log(`${good} of ${good + bad} checks passed${steps ? `, at ${steps} steps` : ''}`);
process.exitCode = bad ? 1 : 0;

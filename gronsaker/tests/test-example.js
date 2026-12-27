/*
  The garden that the first page offers to look at: whatever day it is, it shall
  be one that the page could have kept, with four colours today and something to
  come.
  Run: node gronsaker/tests/test-example.js
*/
'use strict';
const assert = require('node:assert');
const V = require('../js/gronsaker-veg.js');
const S = require('../js/gronsaker-store.js');
const G = require('../js/gronsaker-game.js');
const E = require('../js/gronsaker-example.js');
let checks = 0;
const ok = (what, cond, more) => { checks++; if (!cond) assert.fail(what + (more ? ': ' + more : '')); };
const same = (what, a, b) => { checks++; assert.deepStrictEqual(a, b, what); };
const plain = x => JSON.parse(JSON.stringify(x));

const NEXT = G.THINGS.find(t => t.id === 'vaxthus');
// Twenty-three days on each time: every weekday, every month and the turn of three years.
for (let d = '2026-12-20'; d < '2029-01-10'; d = S.plus(d, 23)) {
  const all = E.make(d), days = Object.keys(all.days).sort(), today = G.day(all, d), sum = G.points(all);
  same('it is what the page would have kept', S.sound(plain(all)), plain(all));
  same('the same for whoever looks again', E.make(d), all);
  ok('there are four or five weeks of it', days.length >= 24 && days.length <= 60, `${d}: ${days.length}`);
  ok('up to that day and no further', days[days.length - 1] === d && days.includes(S.plus(d, -1)), days.slice(-3).join());
  same('today every colour is there but one', today.colours, G.RAINBOW.filter(c => c !== 'lila'));
  ok('and the next thing is a few drops away', sum < NEXT.at && sum >= NEXT.at - G.POINTS.rainbow - G.POINTS.sort, `${d}: ${sum}`);
  // Whichever blue or purple sort is pressed, for whomever.
  for (const [who, id] of [['morfar', 'blabar'], ['nils', 'rodbeta'], ['elsa', 'plommon']]) {
    const more = E.make(d);
    S.put(more, d, who, id);
    ok('the one that is missing brings it', G.day(more, d).rainbow && G.points(more) >= NEXT.at, `${d}, ${id}: ${G.points(more)}`);
  }
  ok('one of them lies among the first', G.usual(all, d, 8).some(id => V.BY[id].colour === 'lila'), `${d}: ${G.usual(all, d, 8)}`);
  for (const day of days) for (const m of all.family) for (const id of S.eaten(all, day, m.id)) {
    ok('all that is eaten is known, and nothing that the page would not propose', V.BY[id] && !V.BY[id].quiet, id);
    ok('nobody has what they leave on the plate', !E.WHO.find(w => w.id === m.id).not.includes(id), `${m.id}: ${id}`);
  }
  const had = G.packets(all);
  ok('what they would like to try they have not had', all.wish.length > 0 && all.wish.every(id => V.BY[id] && !had.has(id)));
  same('every week has its card, and no other week has one', Object.keys(all.cards).sort(), [...new Set(days.map(x => S.week(x).key))].sort());
  ok('a dish begins with what was in it', Object.keys(all.dished).length > 5 && Object.values(all.dished).every(x => x.veg.length > 1 && x.day < d));
}
same('it touches nothing but what it gives', [E.make('2026-12-27').family[0] === E.make('2026-12-27').family[0], E.make('2026-12-27').wish === E.make('2026-12-27').wish, E.make('2026-12-27').dishes[0].veg === E.make('2026-12-27').dishes[0].veg], [false, false, false]);
console.log(`ok: ${checks} checks`);

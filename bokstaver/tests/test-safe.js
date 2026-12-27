/*
  Which copies of what has been done stay, and for how long: there is always a
  yesterday to go back to, and the browser is not filled with old ones.
  Run: node bokstaver/tests/test-safe.js
*/
'use strict';
const assert = require('node:assert');
const S = require('../js/bokstaver-store.js');
const SAFE = require('../js/bokstaver-safe.js');
let checks = 0;
const same = (what, a, b) => { checks++; assert.deepStrictEqual(a, b, what); };

const DAY = 20800;                            // a day like any other
const day = (d, at = 0) => ({ key: `day|${d}`, why: 'day', day: d, at: d * 1000 + at }), before = (d, at) => ({ key: `before|${at}`, why: 'before', day: d, at });

// ── What is worth a copy ────────────────────────────────────────────────────
{
  const all = S.fresh(), w = S.writer('Kim');
  same('nothing is not', SAFE.worth(all), false);
  all.writers.push(w);
  same('nor a name', SAFE.worth(all), false);
  w.own = ['hund'];
  same('words of one\'s own are', SAFE.worth(all), true);
  w.own = [];
  S.mark(w, 'a', 6, 6, 5);
  same('and so is a letter', SAFE.worth(all), true);
  const c = SAFE.copyOf(all, 'text', 'day', 7, 99);
  same('a copy says whose it is, and how far they had come', c, { key: 'day|7', why: 'day', day: 7, at: 99, text: 'text', who: [{ who: 'Kim', learned: 0, days: 1 }] });
  same('two of one day have one name, two before something have two', [SAFE.copyOf(all, '', 'day', 7, 100).key === c.key, SAFE.copyOf(all, '', 'before', 7, 1).key === SAFE.copyOf(all, '', 'before', 7, 2).key], [true, false]);
}

// ── Which of them stay ──────────────────────────────────────────────────────
{
  same('a week begins on a Monday', [0, 3, 4, 10, 11].map(d => new Date(SAFE.weekOf(d) * 86400000).getUTCDay()), [1, 1, 1, 1, 1]);
  same('seven days, whenever they were', SAFE.spare([1, 5, 9, 200, 300, 301, DAY].map(d => day(d)), DAY), []);

  // Every day for a year, made and cleared away as the page does it.
  let kept = [];
  for (let d = DAY; d < DAY + 365; d++) { kept.push(day(d)); const gone = SAFE.spare(kept, d); kept = kept.filter(c => !gone.includes(c.key)); }
  const days = kept.map(c => DAY + 364 - c.day).sort((a, b) => a - b);
  same('of a year of days the last seven', days.slice(0, 7), [0, 1, 2, 3, 4, 5, 6]);
  same('and one a week for eight weeks', [days.length, days[14] >= 7 * 8 - 6 && days[14] <= 7 * 9 + 6], [15, true]);
  same('of weeks that are not those of the last days, and not two of one', [new Set(kept.map(c => SAFE.weekOf(c.day))).size, new Set(kept.slice(0, 8).map(c => SAFE.weekOf(c.day))).size], [new Set(kept.map(c => SAFE.weekOf(c.day))).size, 8]);

  // Somebody who writes once a week has a longer memory.
  kept = [];
  for (let d = DAY; d < DAY + 365; d += 7) { kept.push(day(d)); const gone = SAFE.spare(kept, d); kept = kept.filter(c => !gone.includes(c.key)); }
  same('with a day a week it is fifteen weeks', kept.length, 15);

  const some = [before(DAY, 1), before(DAY, 2), before(DAY - 1, 3), before(DAY - 59, 4), before(DAY - 60, 5), before(DAY - 2, 6)];
  same('of those before something the latest five', SAFE.spare(some, DAY), ['before|5']);
  same('and none that is older than two months', SAFE.spare([before(DAY - 61, 9), before(DAY - 60, 8)], DAY), ['before|9']);
  same('the one kind takes no room from the other', SAFE.spare([...some.slice(0, 5), ...Array.from({ length: 7 }, (_, i) => day(DAY - i))], DAY), []);
  // A clock that was ahead for a while: what it left behind does not push out today's.
  same('nor does a day that has not come push today out', SAFE.spare([day(DAY + 400), ...Array.from({ length: 6 }, (_, i) => day(DAY - i))], DAY), []);
}
same('what cannot be read has a place beside', SAFE.ASIDE, 'bokstaver.v1.damaged');
console.log(`${checks} checks: there is a yesterday to go back to`);

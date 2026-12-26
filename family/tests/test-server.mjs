#!/usr/bin/env node
/* The family link's server (family/worker/), in Node:

       node family/tests/test-server.mjs                 # about a second
       node family/tests/test-server.mjs --cloudflare    # the same in Cloudflare's runtime too
       node family/tests/test-server.mjs --at https://kvot-family.<...>.workers.dev

   The rules (family.mjs) with a clock that the test turns: who gets in, what
   is taken and what is refused, how much there is room for, what is kept of
   earlier days, what goes when nobody asks for it any more, and what is
   stored at all. Then the Worker (worker.js) as the pages meet it: over http,
   by the tests' stand-in for Cloudflare (server-local.mjs), and with
   --cloudflare by `wrangler dev`, which runs worker.js itself in a temporary
   folder. That takes no account, but npx fetches wrangler if it is not there
   (WRANGLER names another command).

   With --at nothing but the Worker at that address is asked, as a page of the
   site would: whether it is up, lets the site's pages in and nobody else, and
   keeps what it is given. That is for when it has just been deployed: that the
   families can be kept in the EU cannot be tried on this computer. What it
   makes there has names of its own, and is taken away again.

   Exit status is 0 when every check passes. */

import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Family, LIMITS, allowed, homeOf, placeOf, read, write } from '../worker/family.mjs';
import { Here, start } from './server-local.mjs';

const WORKER = fileURLToPath(new URL('../worker/', import.meta.url));
const HOUR = 3600e3, DAY = 24 * HOUR, NOON = Date.UTC(2026, 11, 25, 12);

let good = 0, bad = 0;
const show = x => JSON.stringify(x, (k, v) => (v instanceof Uint8Array ? `bytes ${v.length}: ${[...v.subarray(0, 8)]}` : v));
function check(what, got, want = true) {
  if (show(got) === show(want)) { good++; return; }
  bad++;
  console.log(`FAILED  ${what}\n        got  ${show(got)}\n        want ${show(want)}`);
}

let own = ''; // what the names begin with at a server that others use too
const id = c => own + c.repeat(22 - own.length), pass = c => own + c.repeat(43 - own.length);
const box = (n, fill = 7) => new Uint8Array(n).fill(fill);

/** A family with its pass, spoken to by one of the ways below. */
const talker = (way, c = 'a', who = 'me', p = c) => async (what, more = {}, rest = null) => {
  const { status, head, rest: back } = await way(`/f/${id(c)}`, write({ do: what, pass: pass(p), ...more }, rest), who);
  return [status, head, ...(back && back.length ? [back] : [])];
};
const door = (way, who = 'me') => async (what, slot, rest = null) => {
  const { status, head, rest: back } = await way('/code', write({ do: what, slot: id(slot) }, rest), who);
  return [status, head, ...(back && back.length ? [back] : [])];
};

/* ── What every server has to do, whichever it runs in ─────────────────── */

async function common(name, way) {
  const say = (what, got, want) => check(`${name}: ${what}`, got, want), a = talker(way), wrong = talker(way, 'a', 'me', 'b'), X = id('x'), Y = id('y');
  say('no such family', await a('look'), [404, { error: 'gone' }]);
  say('... and none is made by asking', await a('put', { box: X, ver: 0 }, box(40)), [404, { error: 'gone' }]);
  say('made', await a('make'), [200, { made: true }]);
  say('made once more by the same', await a('make'), [200, { made: false }]);
  say('made by somebody with another pass', await wrong('make'), [403, { error: 'pass' }]);
  say('looked into by somebody with another pass', await wrong('look'), [403, { error: 'pass' }]);
  say('nothing in it yet', await a('look'), [200, { boxes: {} }]);
  say('a box that is not there', await a('get', { box: X, not: 0 }), [200, { ver: 0 }]);
  const [, first] = await a('put', { box: X, ver: 0 }, box(40, 1)), v = first.ver;
  say('the first number is the time', v > 1.7e9 && v < 1e11, true);
  say('a box that is there', await a('get', { box: X, not: 0 }), [200, { ver: v }, box(40, 1)]);
  say('a box that is known already', await a('get', { box: X, not: v }), [200, { ver: v }]);
  say('put with an old number', await a('put', { box: X, ver: 0 }, box(50, 2)), [409, { error: 'conflict', ver: v }, box(40, 1)]);
  say('put with the right one', await a('put', { box: X, ver: v }, box(50, 2)), [200, { ver: v + 1 }]);
  say('... and it is that one', await a('get', { box: X }), [200, { ver: v + 1 }, box(50, 2)]);
  say('put where there is nothing any more', await a('put', { box: Y, ver: 5 }, box(50, 2)), [409, { error: 'conflict', ver: 0 }]);
  say('a second box', (await a('put', { box: Y, ver: 0 }, box(29, 3)))[0], 200);
  say('both are seen', Object.keys((await a('look'))[1].boxes).sort(), [X, Y]);
  say('one of them deleted', await a('drop', { box: Y }), [200, {}]);
  say('... is gone', [await a('get', { box: Y, not: 0 }), Object.keys((await a('look'))[1].boxes)], [[200, { ver: 0 }], [X]]);
  // Two at the same moment: one of them wins, and nothing is written over.
  const both = await Promise.all([1, 2, 3].map(k => a('put', { box: X, ver: v + 1 }, box(60, k))));
  say('three at once: one is taken', both.map(r => r[0]).sort(), [200, 409, 409]);
  const won = both.findIndex(r => r[0] === 200) + 1;
  say('... and the others are told what is there', both.filter(r => r[0] === 409).every(r => r[1].ver === v + 2 && r[2][0] === won), true);
  // What is no question.
  say('no such thing to do', await a('dance'), [400, { error: 'line' }]);
  say('a box without a name', await a('get', {}), [400, { error: 'line' }]);
  say('a box with a bad name', await a('get', { box: '../..' }), [400, { error: 'line' }]);
  say('too little to be a box', await a('put', { box: X, ver: v + 2 }, box(28)), [400, { error: 'line' }]);
  say('a pass that is none', (await way(`/f/${id('a')}`, write({ do: 'look', pass: 'short' }), 'me')).status, 403);
  say('no line at all', (await way(`/f/${id('a')}`, box(3000, 65), 'me')).status, 400);
  say('a line that is no JSON', (await way(`/f/${id('a')}`, new TextEncoder().encode('what?\n'), 'me')).status, 400);
  say('a large box', (await a('put', { box: X, ver: v + 2 }, box(LIMITS.box, 9)))[0], 200);
  say('... whole when it comes back', (await a('get', { box: X }))[2], box(LIMITS.box, 9));
  // Something is taken away: how the box was before it is kept, the same day too.
  const full = (await a('put', { box: Y, ver: 0 }, box(60, 4)))[1].ver;
  say('nothing is kept of a new box', await a('days', { box: Y }), [200, { days: [] }]);
  await a('put', { box: Y, ver: full, less: 3 }, box(40, 5));
  await a('put', { box: Y, ver: full + 1 }, box(45, 6));
  say('something is taken away: how it was before', (await a('days', { box: Y }))[1].days.filter(d => d.ver === full).map(d => d.size), [60]);
  say('... is there to be had', await a('get', { box: Y, was: full }), [200, { was: full }, box(60, 4)]);
  say('... but nothing that is not kept', [await a('get', { box: Y, was: full + 2 }), await a('get', { box: Y, was: 'x' })], Array(2).fill([200, { was: 0 }]));
  // Codes.
  const d = door(way);
  say('a code that is not there', await d('take', 'q'), [404, { error: 'code' }]);
  say('a code left', (await d('leave', 'q', box(44, 5)))[0], 200);
  say('... twice', await d('leave', 'q', box(44, 6)), [409, { error: 'conflict' }]);
  say('... taken', await d('take', 'q'), [200, {}, box(44, 5)]);
  say('... taken by the next one too', await d('take', 'q'), [200, {}, box(44, 5)]);
  say('... taken away', await d('drop', 'q'), [200, {}]);
  say('... gone', await d('take', 'q'), [404, { error: 'code' }]);
  say('a code too large to be one', await d('leave', 'q', box(300)), [400, { error: 'line' }]);
  // The end.
  say('ended by somebody else', await wrong('end'), [403, { error: 'pass' }]);
  say('ended', await a('end'), [200, { ended: true }]);
  say('... it is gone', await a('look'), [404, { error: 'gone' }]);
  say('... and can be made again', [await a('make'), await a('look')], [[200, { made: true }], [200, { boxes: {} }]]);
  await a('end');
}

/* ── The rules, with a clock that the test turns ───────────────────────── */

function world() {
  const clock = { t: NOON, now() { return this.t; } }, here = new Here(clock);
  return { clock, here, way: (p, bytes, who) => here.ask(p, bytes, who) };
}

async function rules() {
  await common('the rules', world().way);

  // Earlier days: a box as each day left it, for a week of days with changes.
  let w = world(), a = talker(w.way);
  const X = id('x'), Y = id('y'), today = Math.floor(NOON / DAY);
  await a('make');
  let [, { ver }] = await a('put', { box: X, ver: 0 }, box(40, 100));
  check('the first day has no earlier one', await a('days', { box: X }), [200, { days: [] }]);
  for (let day = 1; day <= 10; day++) {
    w.clock.t = NOON + day * DAY;
    for (const n of [0, 1]) { [, { ver }] = await a('put', { box: X, ver }, box(40 + day, 100 + day + n * 50)); w.clock.t += HOUR; }
  }
  check('a week of earlier days is kept', (await a('days', { box: X }))[1].days.map(d => [d.day - today, d.size]), [9, 8, 7, 6, 5, 4, 3].map(d => [d, 40 + d]));
  const eighth = (await a('days', { box: X }))[1].days.find(d => d.day === today + 8).ver;
  check('... each as its evening left it', await a('get', { box: X, was: eighth }), [200, { was: eighth }, box(48, 158)]);
  check('... of a box that is not there', await a('days', { box: Y }), [200, { days: [] }]);
  await a('drop', { box: X });
  check('... of one that has been deleted', [await a('days', { box: X }), await a('get', { box: X, was: eighth })], [[200, { days: [] }], [200, { was: 0 }]]);

  // What is taken away may be missed the same day, or the day after: so is kept how the box was before, for the few times that the most went.
  w = world(); a = talker(w.way); await a('make'); ver = 0;
  const has = async (size, less) => { [, { ver }] = await a('put', { box: X, ver, less }, box(size)); }, there = async () => (await a('days', { box: X }))[1].days.map(d => [d.day - today, d.size]);
  await has(100); await has(120); await has(110);
  check('nothing has been taken away: nothing is kept the same day', await there(), []);
  for (const less of [0, -1, 1.5, '4', null, {}]) await has(110, less);
  check('... whatever is no number', await there(), []);
  await has(90, 5);
  check('something has', await there(), [[0, 110]]);
  await has(95); await has(94, 1); await has(80, 2); await has(200); await has(60, 4);
  check('of one day those before the most went, the last one first', await there(), [[0, 200], [0, 94], [0, 110]]);
  await has(61); w.clock.t += DAY; await has(62);
  check('... and how the day was in the end', await there(), [[0, 61], [0, 200], [0, 94], [0, 110]]);
  w.clock.t += DAY; await has(30, 9);
  check('the first change of a day takes something away: that is how the day before was in the end', await there(), [[1, 62], [0, 61], [0, 200], [0, 94], [0, 110]]);
  for (let day = 3; day <= 7; day++) { w.clock.t = NOON + day * DAY; await has(300 + day, 1); await has(30 + day, 1); }
  check('so many days, each with all that is kept of it', await there(), [[7, 307], [6, 36], [6, 306], [5, 35], [5, 305], [4, 34], [4, 304], [3, 33], [3, 303], [2, 30], [1, 62]]);

  // Room.
  w = world(); a = talker(w.way); await a('make');
  check('a box too large', await a('put', { box: X, ver: 0 }, box(LIMITS.box + 1)), [413, { error: 'size' }]);
  const B = n => `${String(n).padStart(2, '0')}${'b'.repeat(20)}`, vers = {};
  for (let n = 0; n < 4; n++) vers[n] = (await a('put', { box: B(n), ver: 0 }, box(LIMITS.box, n)))[1].ver;
  check('the family is full', await a('put', { box: B(4), ver: 0 }, box(40)), [507, { error: 'full' }]);
  w.clock.t += DAY;
  check('... but what is there can be changed', (await a('put', { box: B(0), ver: vers[0] }, box(LIMITS.box, 50)))[0], 200);
  check('... and earlier days give way for it', (await a('days', { box: B(0) }))[1].days, []);
  vers[1] = (await a('put', { box: B(1), ver: vers[1] }, box(100, 51)))[1].ver;
  check('... and are kept again when there is room', (await a('days', { box: B(1) }))[1].days.length, 0);
  w.clock.t += DAY;
  await a('put', { box: B(1), ver: vers[1] }, box(100, 52));
  check('... from the next day on', (await a('days', { box: B(1) }))[1].days.length, 1);
  w = world(); a = talker(w.way); await a('make');
  for (let n = 0; n < LIMITS.boxes; n++) await a('put', { box: B(n), ver: 0 }, box(40));
  check('so many boxes and no more', [await a('put', { box: X, ver: 0 }, box(40)), Object.keys((await a('look'))[1].boxes).length], [[507, { error: 'full' }], LIMITS.boxes]);

  // So many questions a day.
  w = world(); a = talker(w.way); await a('make');
  for (let n = 1; n < LIMITS.asks; n++) await a('look');
  check('too many questions in a day', await a('look'), [429, { error: 'often' }]);
  w.clock.t += DAY;
  check('... the next day is another', (await a('look'))[0], 200);

  // What nobody asks for goes; what somebody asks for stays.
  w = world(); a = talker(w.way); const b = talker(w.way, 'b');
  await a('make'); await b('make'); await a('put', { box: X, ver: 0 }, box(40)); await b('put', { box: X, ver: 0 }, box(40));
  for (let day = 100; day <= LIMITS.idle; day += 100) { w.clock.t = NOON + day * DAY; await w.here.ring(); w.here.sleep(); await b('look'); }
  check('a family that nobody has asked for', await a('look'), [404, { error: 'gone' }]);
  check('one that somebody has', (await b('look'))[0], 200);
  check('the door has let go of it', w.here.door.sql('SELECT id FROM family').map(f => f.id), [id('b')]);
  w.clock.t += (LIMITS.idle - 1) * DAY; await w.here.ring();
  check('... a day too early', w.here.door.sql('SELECT id FROM family').length, 1);
  w.clock.t += 2 * DAY; await w.here.ring();
  check('... in the end', w.here.door.sql('SELECT id FROM family').length, 0);

  // One that nobody has put anything in goes sooner: a place is not held for it.
  w = world(); a = talker(w.way); const e = talker(w.way, 'e');
  await a('make'); await e('make'); await a('put', { box: X, ver: 0 }, box(40));
  w.clock.t += LIMITS.empty * DAY - HOUR; await w.here.ring();
  check('an empty family, before its time', (await e('look'))[0], 200);
  w.clock.t += 2 * HOUR; await w.here.ring(); w.here.sleep();
  check('... after it', [await e('look'), w.here.door.sql('SELECT id FROM family').map(f => f.id)], [[404, { error: 'gone' }], [id('a')]]);
  check('... and one with something in it stays', (await a('look'))[0], 200);

  // Ended while the door cannot be reached: nothing is half done, and it can be ended again.
  const { gone } = w.here.door;
  w.here.door.gone = () => { throw new Error('the door is shut'); };
  check('an end that fails', await a('end').catch(x => x.message), 'the door is shut');
  check('... has ended nothing', (await a('get', { box: X }))[2], box(40));
  w.here.door.gone = gone;
  check('... and once more', [await a('end'), w.here.door.sql('SELECT id FROM family').length], [[200, { ended: true }], 0]);

  // What the earlier days weigh is known without reading them, and right after everything that changes it.
  w = world(); a = talker(w.way); await a('make');
  const kept = () => w.here.places.get(id('a')), weight = () => [kept().sql.exec('SELECT kept FROM about').toArray()[0].kept, kept().sql.exec('SELECT COALESCE(SUM(LENGTH(data)), 0) AS n FROM kept').toArray()[0].n];
  let v1 = (await a('put', { box: X, ver: 0 }, box(500)))[1].ver, v2 = (await a('put', { box: Y, ver: 0 }, box(700)))[1].ver;
  w.clock.t += DAY;
  v1 = (await a('put', { box: X, ver: v1 }, box(600)))[1].ver; v2 = (await a('put', { box: Y, ver: v2 }, box(800)))[1].ver;
  check('the earlier days weigh', weight(), [1200, 1200]);
  let asked = 0;
  const run = kept().sql.exec;
  kept().sql.exec = (q, ...v) => { if (/\bkept\b(?! =)/.test(q)) asked++; return run(q, ...v); };
  for (let i = 0; i < 3; i++) v1 = (await a('put', { box: X, ver: v1 }, box(600, i)))[1].ver;
  check('... and are not read when something is changed again the same day', asked, 0);
  kept().sql.exec = run;
  v1 = (await a('put', { box: X, ver: v1, less: 1 }, box(100)))[1].ver;
  check('... with what something was taken away from', weight(), [1800, 1800]);
  w.here.sleep();
  await a('drop', { box: Y });
  check('... after a box has been deleted', weight(), [1100, 1100]);
  for (let n = 0; n < 4; n++) await a('put', { box: `${n}`.padEnd(22, 'z'), ver: 0 }, box(n < 3 ? LIMITS.box : LIMITS.box - 100));
  check('... and when room has been made', weight(), [0, 0]);

  // The day somebody asked is written once a day, not at each question.
  w = world(); a = talker(w.way); await a('make');
  let writes = 0;
  const at = w.here.places.get(id('a')), exec = at.sql.exec;
  at.sql.exec = (q, ...v) => { if (/^(INSERT|UPDATE|DELETE)/.test(q)) writes++; return exec(q, ...v); };
  for (let n = 0; n < 5; n++) await a('look');
  w.clock.t += DAY;
  for (let n = 0; n < 5; n++) await a('look');
  check('asking writes one line a day', writes, 1);

  // What is stored: not the pass, only what it leads to; nothing of who asked.
  w = world(); a = talker(w.way, 'a', '203.0.113.9'); await a('make'); await a('put', { box: X, ver: 0 }, box(40, 65));
  await door(w.way, '203.0.113.9')('leave', 'q', box(44, 5)); await door(w.way, '203.0.113.9')('take', 'z');
  const stored = [w.here.doorAt, w.here.places.get(id('a'))].map(p => p.sql.exec("SELECT name FROM sqlite_master WHERE type = 'table'").toArray()
    .map(t => p.sql.exec(`SELECT * FROM ${t.name}`).toArray())).flat(3);
  check('the pass itself is not stored', !JSON.stringify(stored).includes(pass('a')) && /[0-9a-f]{64}/.test(JSON.stringify(stored)));
  check('who asked is not stored', !JSON.stringify(stored).includes('203.0'));
  // Objects that have been put away go on as before.
  w.here.sleep();
  check('put away and woken: the same family', (await a('get', { box: X }))[2], box(40, 65));
  check('a question to a family that is not there leaves nothing', await (async () => {
    await talker(w.way, 'c')('look');
    return w.here.places.get(id('c')).sql.exec('SELECT name FROM sqlite_master').toArray().length;
  })(), 0);

  // The door: how many families, and how many from one place.
  w = world();
  const names = n => String(n).padStart(4, '0') + 'f'.repeat(18);
  const make = (n, who) => w.way(`/f/${names(n)}`, write({ do: 'make', pass: pass('a') }), who).then(r => r.head.error || r.status);
  let made = [];
  for (let n = 0; n <= LIMITS.newFrom; n++) made.push(await make(n, 'one'));
  check('one home has one network', ['203.0.113.9', '2001:db8:1:2::9', '2001:db8:1:2:a:b:c:d', '2001:db8:1:3::9', '2001:db8::9', '::1', '', 'me'].map(homeOf), ['203.0.113.9', '2001:db8:1:2', '2001:db8:1:2', '2001:db8:1:3', '2001:db8:0:0', '0:0:0:0', '', 'me']);
  check('so many families from one address in a day', [made.filter(s => s === 200).length, made.at(-1)], [LIMITS.newFrom, 'often']);
  check('... it can still open one it has', await make(3, 'one'), 200);
  let n = LIMITS.newFrom;
  for (; n < LIMITS.newToday; n++) await make(n, `who${n % 50}`);
  check('so many in a day from all', await make(n, 'another'), 'often');
  for (; n < LIMITS.families; n++) { if (n % LIMITS.newToday === 0) w.clock.t += DAY; await make(n, `who${n % 50}`); }
  w.clock.t += DAY;
  check('so many in all', [w.here.door.sql('SELECT COUNT(*) AS n FROM family')[0].n, await make(n, 'another')], [LIMITS.families, 'full']);
  const { exec: runs } = w.here.doorAt.sql; let counted = 0;
  w.here.doorAt.sql.exec = (q, ...v) => { if (q.includes('COUNT')) counted++; return runs(q, ...v); };
  for (let i = 0; i < 5; i++) await make(n, `other${i}`);
  check('... and whoever goes on asking does not have them all counted again', counted, 0);
  await w.way(`/f/${names(5)}`, write({ do: 'end', pass: pass('a') }), 'me');
  check('... one that ends makes room, for one', [await make(n, 'another'), await make(n + 1, 'another')], [200, 'full']);
  w.here.sleep();
  check('... also when the door has been put away in the meantime', await make(n + 1, 'another'), 'full');

  // Codes: a quarter of an hour, and nobody can try them all.
  w = world(); const d = door(w.way);
  await d('leave', 'q', box(44, 5)); w.clock.t += LIMITS.codeMs - 1000;
  check('a code within its time', (await d('take', 'q'))[0], 200);
  w.clock.t += 2000;
  check('... after it', await d('take', 'q'), [404, { error: 'code' }]);
  w.clock.t += LIMITS.codeMs; await w.here.ring();
  check('... it is not even kept', w.here.door.sql('SELECT * FROM code').length, 0);
  const tries = [];
  for (let i = 0; i < LIMITS.misses + 2; i++) tries.push((await d('take', 'n'))[0]);
  check('guessing codes comes to an end', [tries.filter(s => s === 404).length, tries.at(-1)], [LIMITS.misses, 429]);
  check('... for that one only', (await door(w.way, 'another')('take', 'n'))[0], 404);
  w.clock.t += LIMITS.codeMs + 1000;
  check('... and for a while', (await d('take', 'n'))[0], 404);
  const slot = i => id('c').slice(4) + String(i).padStart(4, '0');
  const leave = (i, who) => w.way('/code', write({ do: 'leave', slot: slot(i) }, box(44)), who).then(r => r.head.error || r.status);
  const left = [];
  for (let i = 0; i <= LIMITS.codes; i++) left.push(await leave(i, `who${i % 20}`));
  check('so many codes at a time', [left.filter(s => s === 200).length, left.at(-1)], [LIMITS.codes, 'full']);

  // The small things.
  check('places', ['/f/' + id('a'), '/f/short', '/f/' + id('a') + '/', '/f/' + id('.'), '/'].map(placeOf), [id('a'), null, null, null, null]);
  check('pages that may', ['https://kvotab.se', 'https://kvotab.se.evil.example', 'http://kvotab.se', 'https://www.kvotab.se', 'null', '', null, undefined, '*'].map(o => allowed(o, 'https://kvotab.se')), [true, ...Array(8).fill(false)]);
  check('... with any port', ['http://127.0.0.1:81', 'http://127.0.0.1:', 'http://127.0.0.1:8a', 'http://127.0.0.10:81'].map(o => allowed(o, 'http://127.0.0.1:*')), [true, false, false, false]);
  check('a line and what comes after it', (() => { const { head, rest } = read(write({ a: 'å' }, box(3))); return [head, rest]; })(), [{ a: 'å' }, box(3)]);
  check('no lines', [read(new Uint8Array(0)), read(new TextEncoder().encode('[1]\n')), read(new TextEncoder().encode('null\n')), read(new TextEncoder().encode('{}'))], [null, null, null, null]);
  // A fault in the database is told, not taken for a family that is not there.
  check('a database out of order is no empty family', (() => {
    try { new Family({ sql: { exec() { throw new Error('disk I/O error'); } } }, 'x'); return 'nothing said'; } catch (e) { return e.message; }
  })(), 'disk I/O error');
}

/* ── As the pages meet it ──────────────────────────────────────────────── */

let PAGE = 'http://127.0.0.1:8890';
const asking = base => (base.startsWith('https:') ? https : http);
function overHttp(base) {
  return (p, bytes, who) => new Promise((go, fail) => {
    // Whose question it is is for Cloudflare to say, where it is Cloudflare that is asked.
    const req = asking(base).request(base + p, { method: 'POST', headers: { Origin: PAGE, ...(own ? {} : { 'CF-Connecting-IP': who }), 'Content-Length': bytes.length } }, res => {
      const parts = [];
      res.on('data', part => parts.push(part)).on('end', () => { const back = read(new Uint8Array(Buffer.concat(parts))); go({ status: res.statusCode, head: back && back.head, rest: back && back.rest }); });
    });
    req.on('error', fail);
    req.end(bytes);
  });
}
const plain = (base, method, p, headers = {}, body) => new Promise((go, fail) => {
  const req = asking(base).request(base + p, { method, headers }, res => { let text = ''; res.on('data', d => { text += d; }).on('end', () => go([res.statusCode, res.headers, text])); });
  req.on('error', fail);
  req.end(body);
});

async function manners(name, base, worker) {
  const say = (what, got, want) => check(`${name}: ${what}`, got, want), line = Buffer.from(write({ do: 'look', pass: pass('m') })), at = `/f/${id('m')}`;
  for (const o of ['https://evil.example', 'null', 'https://kvotab.se.evil.example']) say(`a page at ${o} is refused`, (await plain(base, 'POST', at, { Origin: o }, line))[0], 403);
  say('so is something that is no page', (await plain(base, 'POST', at, {}, line))[0], 403);
  const [status, headers] = await plain(base, 'POST', at, { Origin: PAGE }, line);
  say('a page that may ask may read the answer, refusals too', [status, headers['access-control-allow-origin'], headers.vary.includes('Origin')], [404, PAGE, true]);
  say('only POST', (await plain(base, 'GET', at, { Origin: PAGE }))[0], 405);
  if (!worker) return;
  say('no answer is kept on the way', headers['cache-control'], 'no-store');
  say('it says what it is', (await plain(base, 'GET', '/'))[0], 200);
  say('nothing else is there', (await plain(base, 'GET', '/x'))[0], 404);
  const [asked, may] = await plain(base, 'OPTIONS', at, { Origin: PAGE, 'Access-Control-Request-Method': 'POST' });
  say('a browser that asks first', [asked, may['access-control-allow-origin'], may['access-control-allow-methods']], [204, PAGE, 'POST']);
  say('... from another page', (await plain(base, 'OPTIONS', at, { Origin: 'https://evil.example' }))[0], 403);
  say('more than a box can be', (await plain(base, 'POST', at, { Origin: PAGE, 'Content-Length': LIMITS.box + 5000 }, Buffer.alloc(LIMITS.box + 5000)))[0], 413);
  if (own) return; // there, what comes first may have counted it
  say('something that does not say how long it is', (await plain(base, 'POST', at, { Origin: PAGE, 'Transfer-Encoding': 'chunked' }, line))[0], 411);
}

async function cloudflare() {
  const folder = mkdtempSync(path.join(tmpdir(), 'kvot-family-'));
  cpSync(WORKER, folder, { recursive: true, filter: f => !f.includes('.wrangler') });
  const command = (process.env.WRANGLER || 'npx --yes wrangler').split(' ');
  const [port, look] = await Promise.all([0, 0].map(() => new Promise(go => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => go(p)); }); })));
  const run = spawn(command[0], [...command.slice(1), 'dev', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', String(look), '--var', 'JURISDICTION:', '--var', 'ORIGINS:https://kvotab.se,http://127.0.0.1:*'],
    { cwd: folder, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, detached: true });
  let said = '';
  run.stdout.on('data', d => { said += d; }); run.stderr.on('data', d => { said += d; });
  const base = `http://127.0.0.1:${port}`;
  try {
    for (let i = 0; ; i++) {
      try { if ((await plain(base, 'GET', '/'))[0] === 200) break; } catch (e) { /* not up yet */ }
      if (i > 600 || run.exitCode !== null) throw new Error(`wrangler dev did not start:\n${said.slice(-2000)}`);
      await new Promise(go => { setTimeout(go, 100); });
    }
    await common('cloudflare', overHttp(base));
    await manners('cloudflare', base, true);
  } finally {
    try { process.kill(-run.pid); } catch (e) { /* it has ended itself */ }
    await new Promise(go => { if (run.exitCode !== null || run.signalCode) go(); else run.once('exit', go); });
    rmSync(folder, { recursive: true, force: true });
  }
}

/* The Worker where it has been deployed. */
async function deployed(address) {
  const base = new URL(address).origin;
  own = `test-${randomBytes(9).toString('base64url')}`;
  PAGE = 'https://kvotab.se';
  const [status, , text] = await plain(base, 'GET', '/').catch(e => [e.code || e.message, null, '']);
  check(`${base}: it is up, and is the family link's`, [status, text.includes('within a family')], [200, true]);
  if (bad) return;
  check(`${base}: its objects start, where JURISDICTION in wrangler.toml says`, await talker(overHttp(base))('look'), [404, { error: 'gone' }]);
  if (bad) return;
  try {
    await common(base, overHttp(base));
    await manners(base, base, true);
  } finally {
    await talker(overHttp(base))('end').catch(() => null); // nothing of it stays there, whatever went wrong
  }
}

/* ── And the papers ────────────────────────────────────────────────────── */

function papers() {
  const toml = readFileSync(path.join(WORKER, 'wrangler.toml'), 'utf8').replace(/^\s*#.*$/gm, '');
  check('wrangler.toml: who may ask', /^ORIGINS = "(.*)"$/m.exec(toml)[1], 'https://kvotab.se');
  const page = readFileSync(path.join(WORKER, '../js/family.js'), 'utf8'), [, server] = /^ {2}const SERVER = '(.*)';$/m.exec(page), [, pages] = /^ {2}const PAGES = (\[.*\]);$/m.exec(page);
  check('the pages that ask the server are those that it lets in', JSON.parse(pages.replace(/'/g, '"')).join(','), /^ORIGINS = "(.*)"$/m.exec(toml)[1]);
  check('and its address has nothing after its name', server === '' || new URL(server).origin === server);
  check('wrangler.toml: kept in the EU', /^JURISDICTION = "(.*)"$/m.exec(toml)[1], 'eu');
  check('wrangler.toml: nothing is logged', /\[observability\]\s*enabled = false/.test(toml));
  check('wrangler.toml: both objects, in SQLite', /new_sqlite_classes = \["FamilyObject", "DoorObject"\]/.test(toml));
}

const at = process.argv.indexOf('--at');
if (at > 0) await deployed(process.argv[at + 1]);
else {
  await rules();
  const local = await start(0);
  await common('over http', overHttp(`http://127.0.0.1:${local.port}`));
  await manners('over http', `http://127.0.0.1:${local.port}`, false);
  await local.close();
  papers();
  if (process.argv.includes('--cloudflare')) await cloudflare();
}
console.log(`${good} of ${good + bad} checks passed`);
process.exitCode = bad ? 1 : 0;

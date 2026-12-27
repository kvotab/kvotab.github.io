#!/usr/bin/env node
/* The guests' phones without a browser: both ends of js/karaoke-room.js, through the relay's own rules
   (cyklar/tests/relay-local.mjs) on a port of this machine. Nothing outside is asked for.

     node karaoke/tests/test-room.mjs */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { start } from '../../cyklar/tests/relay-local.mjs';

const require = createRequire(import.meta.url);
const NET = require('../../cyklar/js/cyklar-net.js');
const ROOM = require('../js/karaoke-room.js');
const M = require('../js/karaoke-model.js');

let checks = 0;
const failed = [];
function check(label, got, want = true) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failed.push(label);
}
async function until(what, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (what()) return true;
    await new Promise((r) => setTimeout(r, 10));
  }
  return !!what();
}

// the page shows its button where the relay will take it, and asks for the party games' scripts as those games do
const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const pages = (s) => (s.match(/const RELAY_PAGES = (\[[^\]]*\]);/) || [])[1];
check('the page and the relay’s own script name the same pages', pages(read('../js/karaoke.js')), pages(read('../../cyklar/js/cyklar-net.js')));

const relay = await start(0, 'http://127.0.0.1:*');
const url = `ws://127.0.0.1:${relay.port}`;
// a page says where it is from; Node's own WebSocket does not unless told
const net = { ...NET, RelayHost: class extends NET.RelayHost { constructor(o) { super({ ...o, socket: dial }); } }, RelayGuest: class extends NET.RelayGuest { constructor(o, p) { super(o, { ...p, socket: dial }); } } };
function dial(address) { return new WebSocket(address, { headers: { origin: 'http://127.0.0.1:1' } }); }

// the page that plays: a list, and songs to choose among
function party(room) {
  const p = { songs: [{ v: 'vLARKS00001', name: 'Morning Train', artist: 'The Larks' }, { v: 'file-0123456789abcdef', name: 'My file', artist: '' }], list: [], on: null, room: null, taken: 0, most: 100, said: 0 };
  p.host = new ROOM.Host({
    net, url, room,
    read: () => ({ songs: p.songs, list: p.list, on: p.on }),
    add: (x) => {
      if (p.list.length >= p.most) return null;
      p.list = M.turns(p.list.concat([{ ...x, id: 0 }]));
      return { id: p.list[p.list.length - 1].id, at: p.list.length };
    },
    off: (id, from) => { p.list = p.list.filter((x) => !(x.id === id && x.from === from)); p.host.tell(); },
    changed: () => { p.said++; },
    kept: (r) => { p.room = r; },
    taken: () => { p.taken++; },
  });
  p.host.open();
  return p;
}
function phone(code, me) {
  const g = { told: [] };
  g.g = new ROOM.Guest({ net, code, url, me, told: (x, m) => g.told.push([x.name, m.t, m.why || m.at]) });
  g.g.open();
  return g;
}

try {
  const p = party(null);
  check('a room is opened under four letters', [await until(() => p.host.state === 'open'), NET.roomTyped(p.host.code) === p.host.code], [true, true]);
  const anna = phone(p.host.code, 'anna-0001');
  check('a phone comes in by them, and is told the songs and the list', [await until(() => anna.g.known), anna.g.songs.map((s) => s.name), anna.g.list, anna.g.on, p.host.count], [true, ['Morning Train', 'My file'], [], null, 1]);
  const bo = phone(p.host.code, 'bo-000002');
  await until(() => bo.g.known);

  anna.g.add({ v: 'vWRENS00001', name: 'Slow Song', artist: 'The Wrens' }, 'Anna');
  check('a song put up from a phone is on the list, with who sings it', [await until(() => anna.told.length === 1), p.list.map((x) => [x.who, x.name, x.artist, x.from]), anna.told, anna.g.waiting.size], [true, [['Anna', 'Slow Song', 'The Wrens', 'anna-0001']], [['Slow Song', 'put', 1]], 0]);
  p.host.tell();
  check('every phone sees it, and only the one it came from has it for its own', [await until(() => anna.g.list.length === 1 && bo.g.list.length === 1), anna.g.list[0].mine, bo.g.list[0].mine, bo.g.list[0].who], [true, true, false, 'Anna']);
  bo.g.add({ v: 'file-0123456789abcdef', name: 'My file', artist: '' }, 'Bo');
  await until(() => bo.told.length === 1);
  bo.g.add({ v: 'file-00000000deadbeef', name: 'No such file', artist: '' }, 'Bo');
  bo.g.add({ v: 'no video', name: 'Nothing', artist: '' }, 'Bo');
  check('a music file that the page has can be chosen, one that it has not cannot, nor what is no song', [await until(() => bo.told.length === 3), bo.told, p.list.length], [true, [['My file', 'put', 2], ['No such file', 'no', 'bad'], ['Nothing', 'no', 'bad']], 2]);

  bo.g.off(p.list[0].id);
  bo.g.off(p.list[1].id);
  check('a phone takes back its own turn and nobody else’s', [await until(() => p.list.length === 1), p.list[0].who, await until(() => bo.g.list.length === 1 && anna.g.list.length === 1)], [true, 'Anna', true]);

  p.on = { name: 'Slow Song', artist: 'The Wrens', who: 'Anna', from: 'anna-0001' };
  p.host.tell();
  check('what is sung now, and whose it is', [await until(() => anna.g.on && bo.g.on), anna.g.on, bo.g.on.mine], [true, { name: 'Slow Song', artist: 'The Wrens', who: 'Anna', mine: true }, false]);

  // the same song sent twice, as a phone does that has not heard the answer
  const link = anna.g.link;
  link.send({ t: 'add', n: 'twice-1', v: 'vTWICE00001', name: 'Twice', who: 'Anna' });
  link.send({ t: 'add', n: 'twice-1', v: 'vTWICE00001', name: 'Twice', who: 'Anna' });
  await until(() => p.list.some((x) => x.name === 'Twice'));
  await new Promise((r) => setTimeout(r, 100));
  check('a song that a phone sends again is put up once', p.list.filter((x) => x.name === 'Twice').length, 1);

  // a connection cut: the song written meanwhile goes when it is back
  anna.g.end.ws.close();
  await until(() => !anna.g.link);
  anna.told.length = 0;
  anna.g.add({ v: 'vLATER00001', name: 'Later' }, 'Anna');
  check('a phone whose connection went sends its song when it is back', [anna.g.waiting.size, await until(() => anna.told.length === 1), p.list.filter((x) => x.name === 'Later').length], [1, true, 1]);

  // a phone's share, and the list's
  p.list = [];
  bo.told.length = 0;
  for (let i = 0; i < ROOM.OWN_MOST + 1; i++) bo.g.add({ v: `vMANY0000${String(i).padStart(2, '0')}`, name: 'Many ' + i }, 'Bo');
  check('a phone has ten songs waiting at the most', [await until(() => bo.told.length === ROOM.OWN_MOST + 1), bo.told.at(-1), p.list.length], [true, ['Many 10', 'no', 'many'], 10]);
  p.most = 10;
  anna.told.length = 0;
  anna.g.add({ v: 'vFULL000001', name: 'Full' }, 'Anna');
  check('a list that is full says so', [await until(() => anna.told.length === 1), anna.told], [true, [['Full', 'no', 'full']]]);
  p.most = 100;

  // one that talks without a pause
  p.list = [];
  const eve = phone(p.host.code, 'eve-00003');
  await until(() => eve.g.known);
  for (let i = 0; i < 200; i++) eve.g.link.send({ t: 'off', id: i });
  eve.g.add({ v: 'vNOISE00001', name: 'Noise' }, 'Eve');
  anna.told.length = 0;
  anna.g.add({ v: 'vCALM000001', name: 'Calm' }, 'Anna');
  await until(() => anna.told.length === 1);
  check('a phone that talks without a pause is not listened to, and the others are', p.list.map((x) => x.name), ['Calm']);
  eve.g.close();
  check('a phone that leaves is counted no more', await until(() => p.host.count === 2));

  // from anywhere: nothing of it breaks the page
  const l = anna.g.link;
  for (const m of [{ t: 'add' }, { t: 'add', n: {}, v: { toString: 1 } }, { t: 'off', id: 'x' }, { t: 'hi', me: '<b>' }, { t: 7 }, []]) l.send(m);
  bo.told.length = 0;
  bo.g.add({ v: 'vAFTER00001', name: 'x'.repeat(5000), artist: '\u0000<i>' }, 'B'.repeat(500));
  await until(() => p.list.some((x) => x.v === 'vAFTER00001'));
  const x = p.list.find((y) => y.v === 'vAFTER00001');
  check('names from a phone are cut to what a list takes', [x.name.length, x.artist, x.who.length], [200, '<i>', 60]);

  // the page loaded anew: the same room, the phones in it still
  const room = p.room;
  p.host.end.ws.onclose = null; p.host.end.ws.close(); p.host.end.done = true; clearInterval(p.host.end.timer);
  const q = party(room);
  check('the page loaded anew has its room again, and the phones find it', [await until(() => q.host.state === 'open' && q.host.count === 2 && anna.g.state === 'open'), q.host.code === room.code], [true, true]);
  anna.told.length = 0;
  anna.g.add({ v: 'vAGAIN00001', name: 'Again' }, 'Anna');
  check('and go on putting songs up', [await until(() => anna.told.length === 1), q.list.map((y) => y.name)], [true, ['Again']]);

  // a tab copied: one of the two has the room, and they do not take it from each other for ever
  const r = party(q.room);
  check('a second page with the same key has the room, and the first lets it go', [await until(() => q.taken === 1 && r.host.state === 'open'), q.host.state], [true, 'off']);
  await new Promise((s) => setTimeout(s, 1500));
  check('for good', [q.taken, r.taken, r.host.state], [1, 0, 'open']);

  r.host.close();
  check('the room closed: the phones are told that there is none', [await until(() => anna.g.state === 'gone' && bo.g.state === 'gone'), anna.g.gone], [true, 'no room']);
  const late = phone('BCDF', 'late-0001');
  check('nor is there one under letters that nobody has', [await until(() => late.g.state === 'gone'), late.g.gone], [true, 'no room']);
  for (const g of [anna, bo, late]) g.g.close();
} finally {
  await relay.close();
}
console.log(`\n${checks - failed.length} of ${checks} checks passed`);
if (failed.length) console.log('failed:\n  ' + failed.join('\n  '));
process.exitCode = failed.length ? 1 : 0;

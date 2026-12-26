#!/usr/bin/env node
/* The key and the lock (family/js/family-lock.js), in Node:

       node family/tests/test-lock.mjs        # a second or two

   Links and codes and what is refused of them; that a box opens only with its
   own family's key and at its own place, whatever is done to it; that the
   page's own unpacking gives what zlib does, and ends on anything; and that
   the families and boxes of today open tomorrow: their numbers are written
   here, and a change to how they are made would shut every family out.

   Exit status is 0 when every check passes. */

import { createRequire } from 'node:module';
import zlib from 'node:zlib';
const require = createRequire(import.meta.url);
const L = require('../js/family-lock.js');

let good = 0, bad = 0;
const show = x => (x instanceof Uint8Array ? `bytes ${Buffer.from(x).toString('hex')}` : JSON.stringify(x));
function check(what, got, want = true) {
  if (show(got) === show(want)) { good++; return; }
  bad++;
  console.log(`FAILED  ${what}\n        got  ${String(show(got)).slice(0, 300)}\n        want ${String(show(want)).slice(0, 300)}`);
}
const why = async f => { try { await f(); return 'opened'; } catch (e) { return e.why || String(e); } };

/* ── The link ──────────────────────────────────────────────────────────── */

const secret = Uint8Array.from({ length: 16 }, (_, i) => i * 7 + 3), text = L.showSecret(secret);
check('as a text, as it was in 2026', text, 'AwoRGB8mLTQ7QklQV15lbMzV');
check('and back', L.readSecret(text), secret);
check('with room around it', L.readSecret(` ${text}\n`), secret);
let taken = 0;
const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
for (let i = 0; i < text.length; i++) for (const c of letters) if (c !== text[i] && L.readSecret(text.slice(0, i) + c + text.slice(i + 1))) taken++;
check('one letter wrong is always seen', taken, 0);
check('cut short, too long, nothing, something else', [text.slice(0, 23), `${text}A`, '', null, undefined, 'å'.repeat(24), {}].map(t => L.readSecret(t)), Array(7).fill(null));
const some = new Set(Array.from({ length: 200 }, () => L.showSecret(L.newSecret())));
check('new ones are new', [some.size, [...some].every(t => t.length === 24 && L.readSecret(t))], [200, true]);
check('and none ends in what a message may leave out of a link', [...some].filter(t => /[-_]$/.test(t)).length, 0);
check('ids are new', new Set(Array.from({ length: 1000 }, L.newId)).size, 1000);

/* ── What is made from the secret, and boxes ───────────────────────────── */

const keys = await L.open(secret), other = await L.open(L.newSecret());
check('where the family lies, as it was in 2026', keys.id, 'FWEcaI2u6piwC3wRtOHhqQ');
check('what it shows, as it was in 2026', keys.pass, 'jDfBPTZUQQBGxOCmLkyZzVLUg-_DQ5D5vplYNEthqwQ');
check('what a box is called there, as it was in 2026', await L.nameOf(keys, 'winnetkakort'), '0X2B9WCXmGDaenV2T_ckDQ');
check('names are like ids', [/^[\w-]{22}$/.test(keys.id), /^[\w-]{43}$/.test(keys.pass), /^[\w-]{22}$/.test(await L.nameOf(keys, 'piano/åäö'))], [true, true, true]);
check('another family has other names', await L.nameOf(keys, 'x') !== await L.nameOf(other, 'x'));

const value = { people: { a: { name: 'Åsa 🎹', days: { '2026-12-25': 3 } } }, list: ['ö', null, 1.5, true] };
const shut = await L.lock(keys, 'winnetkakort', value);
check('in and out', await L.unlock(keys, 'winnetkakort', shut), value);
check('nothing of it is readable', Buffer.from(shut).includes('people') || Buffer.from(shut).includes('sa'), false);
check('the same twice does not look the same', Buffer.compare(Buffer.from(shut), Buffer.from(await L.lock(keys, 'winnetkakort', value))) !== 0);
check('as another box', await why(() => L.unlock(keys, 'piano', shut)), 'broken');
check('with another family\'s key', await why(() => L.unlock(other, 'winnetkakort', shut)), 'broken');
let opened = 0;
for (let i = 0; i < shut.length; i++) { const b = shut.slice(); b[i] ^= 1 << (i % 8); if (await why(() => L.unlock(keys, 'winnetkakort', b)) === 'opened') opened++; }
check('one bit changed, anywhere', opened, 0);
check('cut short, empty, no bytes', [await why(() => L.unlock(keys, 'winnetkakort', shut.slice(0, -1))), await why(() => L.unlock(keys, 'x', new Uint8Array(0))), await why(() => L.unlock(keys, 'x', 'text'))], ['broken', 'broken', 'broken']);
check('a kind that is not known yet', await why(() => { const b = shut.slice(); b[0] = 3; return L.unlock(keys, 'winnetkakort', b); }), 'newer');
const large = { n: Array.from({ length: 20000 }, (_, i) => ({ d: `2026-${i % 12}`, n: i })) }, packed = await L.lock(keys, 'x', large);
check('a large one is made smaller', [packed.length < JSON.stringify(large).length / 4, JSON.stringify(await L.unlock(keys, 'x', packed)) === JSON.stringify(large)], [true, true]);

// Boxes that were locked in December 2026: one packed, one as it is.
const GOLD = { packed: 'AonH_LWQ2GdJYLvPb-HeDoCTbnI1UQHxNPWQxernx15M1nINH0c4YpzhSFhlEbi7NF4H4suunTk5', plain: 'AVc3eIDkyVmQQysEFVGIT2IFLMRxjSlzA4Gspm-BoHLd0gw0BjvdPAk5ePPw8atFlwxM-hI1JQ' };
for (const [how, t] of Object.entries(GOLD)) check(`a box from 2026, ${how}`, await why(() => L.unlock(keys, 'gold', L.toBytes(t))) === 'opened' && await L.unlock(keys, 'gold', L.toBytes(t)), { from: 2026, 'å': [1, 2, 3] });

// A small box that becomes so much that it would take all the memory there is: only somebody who means harm makes one.
const small = new Uint8Array(zlib.deflateRawSync(Buffer.concat([Buffer.from('{"a":"'), Buffer.alloc(60e6, 97), Buffer.from('"}')])));
check('what swells is small', small.length < 70000);
check('... and is not opened', await why(() => L.unpack(2, small)), 'broken');
check('... nor by the page\'s own unpacking', await why(() => L.inflate(small)), 'broken');
check('packed rubbish', [await why(() => L.unpack(2, Uint8Array.of(1, 2, 3, 4, 5))), await why(() => L.unpack(1, Uint8Array.of(123)))], ['broken', 'broken']);
check('nobody makes one that the others would not open', await why(() => L.lock(keys, 'x', { a: 'a'.repeat(21e6) })), 'size');
check('... and a large one that they would', JSON.stringify(await L.unlock(keys, 'x', await L.lock(keys, 'x', { a: 'a'.repeat(19e6) }))).length, 19e6 + 8);
{
  // A browser packs what it is given at once on the page's own thread, and no stroke of a pencil is drawn meanwhile.
  const real = globalThis.CompressionStream, pieces = [];
  let turns = 0, clock = setImmediate(function tick() { turns++; clock = setImmediate(tick); });
  globalThis.CompressionStream = class extends TransformStream {
    constructor() { super({ transform(piece, to) { pieces.push([piece.length, turns]); to.enqueue(piece); } }); }
  };
  const { bytes } = await L.pack('a'.repeat(100000));
  globalThis.CompressionStream = real;
  clearImmediate(clock);
  check('a large one is packed piece by piece, and the page has its turn in between', [bytes.length, pieces.map(([size]) => size), new Set(pieces.map(([, turn]) => turn)).size], [100002, [32768, 32768, 32768, 1698], 4]);
}

/* ── A browser that cannot pack ────────────────────────────────────────── */

const { CompressionStream, DecompressionStream } = globalThis;
globalThis.CompressionStream = undefined; globalThis.DecompressionStream = undefined;
check('without the browser\'s unpacking', await L.unlock(keys, 'winnetkakort', shut), value);
check('... a large one', JSON.stringify(await L.unlock(keys, 'x', packed)) === JSON.stringify(large));
const plain = await L.lock(keys, 'winnetkakort', value);
check('without its packing', [plain[0], shut[0]], [1, 2]);
globalThis.CompressionStream = CompressionStream; globalThis.DecompressionStream = DecompressionStream;
check('... read by one that can', await L.unlock(keys, 'winnetkakort', plain), value);

let state = 12345;
const rnd = n => { state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0; return (state >>> 0) % n; };
const made = kind => {
  const n = rnd(kind === 2 ? 70000 : 4000), out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = kind === 0 ? rnd(256) : kind === 1 ? 97 + rnd(4) : i > 40 && rnd(10) ? out[i - 1 - rnd(40)] : rnd(256);
  return out;
};
let wrong = 0;
for (let i = 0; i < 400; i++) {
  const b = made(i % 3), z = zlib.deflateRawSync(b, { level: i % 10, strategy: [zlib.constants.Z_DEFAULT_STRATEGY, zlib.constants.Z_HUFFMAN_ONLY, zlib.constants.Z_RLE, zlib.constants.Z_FIXED][i % 4] });
  if (Buffer.compare(Buffer.from(L.inflate(new Uint8Array(z))), Buffer.from(b))) wrong++;
}
check('its own unpacking gives what zlib does', wrong, 0);
// Rubbish: either what zlib makes of it or a refusal, and always an end.
let odd = 0;
for (let i = 0; i < 4000; i++) {
  const z = i % 2 ? new Uint8Array(Array.from({ length: 1 + rnd(60) }, () => rnd(256))) : (() => { const x = new Uint8Array(zlib.deflateRawSync(made(1).slice(0, 300))); x[rnd(x.length)] ^= 1 << rnd(8); return x; })();
  let a, b;
  try { a = Buffer.from(L.inflate(z, 1e6)).toString('hex'); } catch (e) { a = e.why === 'broken' ? null : String(e); }
  try { b = zlib.inflateRawSync(z, { maxOutputLength: 1e6 }).toString('hex'); } catch (e) { b = null; }
  if (a !== b) odd++;
}
check('rubbish is refused as zlib refuses it', odd, 0);
// More codes for letters than there are letters, which hardly comes by chance: "aa", with this many of them.
const many = letters => {
  const all = []; // bits, in the order they are read
  const n = (v, bits) => { for (let i = 0; i < bits; i++) all.push((v >> i) & 1); }, zeros = k => { all.push(0); n(k - 11, 7); }, one = () => all.push(1, 1);
  n(1, 1); n(2, 2); n(letters - 257, 5); n(0, 5); n(15, 4);
  for (const s of [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]) n(s === 18 ? 1 : s < 2 ? 2 : 0, 3);
  zeros(97); one(); zeros(138); zeros(20); one(); zeros(letters - 257); all.push(1, 0); // only a and the end have a code; and nothing is ever said again
  all.push(0, 0, 1);
  return Uint8Array.from({ length: Math.ceil(all.length / 8) }, (_, i) => all.slice(i * 8, i * 8 + 8).reduce((s, b, k) => s | (b << k), 0));
};
const byZlib = z => { try { return zlib.inflateRawSync(z).toString(); } catch (e) { return 'broken'; } }, byUs = z => { try { return Buffer.from(L.inflate(z)).toString(); } catch (e) { return e.why; } };
check('as many letters as there are, and one more', [286, 287].flatMap(k => [byZlib(many(k)), byUs(many(k))]), ['aa', 'aa', 'broken', 'broken']);

/* ── Codes ─────────────────────────────────────────────────────────────── */

const code = L.newCode();
check('ten letters, none of them a vowel', /^[BCDFGHJKLMNPQRSTVWXZ]{10}$/.test(code));
const used = new Set(Array.from({ length: 400 }, L.newCode).join(''));
check('all letters are used', used.size, 20);
check('as people type it', ['bcdfg hjklm', ' BCDFG-HJKLM ', 'bcdfg–hjklm', 'BCDFGHJKLM.'].map(L.readCode), Array(4).fill('BCDFGHJKLM'));
check('no codes', ['', 'BCDFGHJKL', 'BCDFGHJKLMN', 'ABCDFGHJKL', 'BCDFGHJKL1', null].map(L.readCode), Array(6).fill(null));
check('as it is shown', L.showCode('BCDFGHJKLM'), 'BCDFG HJKLM');
const mine = await L.openCode('BCDFGHJKLM'), theirs = await L.openCode('BCDFGHJKLN');
check('where a code waits, as in 2026', mine.slot, 'xSGSxek2ZxC6rfGKJhJTZA');
check('another letter, another place', theirs.slot !== mine.slot);
const packet = await L.lockSecret(mine, secret);
check('the secret by a code', await L.unlockSecret(mine, packet), secret);
check('by another code', await L.unlockSecret(theirs, packet), null);
check('a packet that is none', await L.unlockSecret(mine, new Uint8Array(5)), null);
check('a packet of something else', await L.unlockSecret(mine, await L.lockSecret(mine, secret.slice(1))), null);
check('the same packet twice does not look the same', Buffer.compare(Buffer.from(packet), Buffer.from(await L.lockSecret(mine, secret))) !== 0);

/* ── Bytes as text ─────────────────────────────────────────────────────── */

const all = Uint8Array.from({ length: 20000 }, (_, i) => (i * 31) & 255);
check('bytes as text and back', [Buffer.compare(Buffer.from(L.toBytes(L.toText(all))), Buffer.from(all)), L.toText(new Uint8Array(0))], [0, '']);
check('text that is none', [L.toBytes('a b'), L.toBytes('å'), L.toBytes('a'), L.toBytes(null)], [null, null, null, null]);

console.log(`${good} of ${good + bad} checks passed`);
process.exitCode = bad ? 1 : 0;

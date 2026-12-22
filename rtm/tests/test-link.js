#!/usr/bin/env node
/* ==========================================================================
   A MODEL IN A LINK, THE RULES (rtm/js/rtm-link.js)

   A text packed into an address and read back, with no browser: every text
   the page ships, there and back; what is packed against Node's own zlib,
   which is another program's deflate; and everything an address may hold
   that is not a whole text of the page's, each refused in words.

       node rtm/tests/test-link.js [--verbose]

   Exit status is 0 when every check passes.
   ========================================================================== */
'use strict';

const path = require('path');
const zlib = require('zlib');

const rtmDir = path.join(__dirname, '..', 'js');
const { RTM_DEFAULT_MODEL } = require(path.join(rtmDir, 'rtm-default.js'));
const examples = require(path.join(rtmDir, 'rtm-examples.js'));
const RtmLink = require(path.join(rtmDir, 'rtm-link.js'));

const EXAMPLES = examples.RTM_EXAMPLES || examples;
const verbose = process.argv.includes('--verbose');
let checks = 0;
const failures = [];

function check(label, ok, detail) {
  checks += 1;
  const good = ok === true;
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${detail && (verbose || !good) ? `: ${detail}` : ''}`);
  if (!good) failures.push(label);
}

const { pack, unpack, readHash, hashFor, checkOf, MOST } = RtmLink;

/** Why a packed text is refused; '' where it is taken. */
async function refusal(packed, opts) {
  try { await unpack(packed, opts); return ''; } catch (e) { return e.message; }
}
const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

(async () => {
  /* ====================================================================
     1. There and back
     ==================================================================== */
  console.log('\n--- there and back ---');
  {
    const texts = [RTM_DEFAULT_MODEL, ...EXAMPLES.map((e) => e.text)];
    let wrong = 0;
    let longest = 0;
    let chars = 0;
    for (const text of texts) {
      const packed = await pack(text);
      if (await unpack(packed) !== text) wrong += 1;
      if (!/^d1\.[A-Za-z0-9_-]+\.[0-9a-f]{8}$/.test(packed)) wrong += 1;
      longest = Math.max(longest, packed.length);
      chars += packed.length;
    }
    check(`the built-in model and the ${EXAMPLES.length} examples, each packed and read back: the text to the character, in the 64 characters an address takes as they are`,
      wrong === 0 && texts.length === EXAMPLES.length + 1, `${wrong} wrong; the longest ${longest} characters, ${Math.round(chars / texts.length)} on average`);
    const packed = await pack(RTM_DEFAULT_MODEL);
    check('the built-in model packed is under half as long as the text', packed.length < RTM_DEFAULT_MODEL.length / 2,
      `${packed.length} characters for ${RTM_DEFAULT_MODEL.length}`);
    const odd = 'A => B, k = 1\r\n# åäö, 水, a tab\there, a rare letter 𝒜 and “quotes”\n';
    check('a text with other alphabets, a letter outside the first plane, a tab and lines ended both ways', await unpack(await pack(odd)) === odd);
    const long = `${RTM_DEFAULT_MODEL}\n`.repeat(40);
    check('a text of four hundred thousand characters', await unpack(await pack(long)) === long, `${long.length} characters`);
  }
  {
    // Against another program's deflate: Node's zlib inflates what was packed, and what zlib deflates is read.
    const text = RTM_DEFAULT_MODEL;
    const packed = await pack(text);
    const [, payload, checked] = /^d1\.([^.]*)\.([0-9a-f]{8})$/.exec(packed);
    const bytes = Buffer.from(text, 'utf8');
    check('what is packed is the text deflated, as Node\'s zlib inflates it', zlib.inflateRawSync(fromB64url(payload)).equals(bytes));
    check('and what zlib deflates, with the text\'s check, is read back as the text',
      await unpack(`d1.${b64url(zlib.deflateRawSync(bytes))}.${checkOf(bytes)}`) === text);
    // FNV-1a, 32 bits, worked here with whole numbers that do not overflow.
    let h = 0x811c9dc5n;
    for (const b of bytes) h = ((h ^ BigInt(b)) * 0x01000193n) & 0xffffffffn;
    check('the check is FNV-1a of the text\'s bytes, eight digits', checked === h.toString(16).padStart(8, '0') && checkOf(new Uint8Array(0)) === '811c9dc5', checked);
  }
  {
    // A browser with no CompressionStream: the text goes as it is, and is read back.
    const had = globalThis.CompressionStream;
    globalThis.CompressionStream = undefined;
    let plain;
    try { plain = await pack(RTM_DEFAULT_MODEL); } finally { globalThis.CompressionStream = had; }
    check('where a browser cannot deflate, the text goes as it is, and is read back all the same',
      /^u1\./.test(plain) && await unpack(plain) === RTM_DEFAULT_MODEL && fromB64url(plain.split('.')[1]).toString('utf8') === RTM_DEFAULT_MODEL);
  }

  /* ====================================================================
     2. What is not a whole text of the page's
     ==================================================================== */
  console.log('\n--- refused ---');
  {
    const text = RTM_DEFAULT_MODEL;
    const packed = await pack(text);
    const notWhole = /not whole/;
    const cuts = [packed.length - 1, packed.length - 9, packed.length - 40, Math.floor(packed.length / 2), 12, 3];
    const whys = await Promise.all(cuts.map((n) => refusal(packed.slice(0, n))));
    check('an address cut short anywhere: in its check, at it, in its text, down to its first characters',
      whys.every((why) => notWhole.test(why)), whys.join(' | '));
    // One character changed, at twenty places through the text: never read as another text.
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let taken = 0;
    for (let k = 0; k < 20; k += 1) {
      const at = 3 + Math.floor((k / 20) * (packed.length - 14));
      const other = alphabet[(alphabet.indexOf(packed[at]) + 7) % 64];
      if (!(await refusal(packed.slice(0, at) + other + packed.slice(at + 1)))) taken += 1;
    }
    check('a character of it changed, at twenty places from its start to its end: refused each time, never read as another text', taken === 0, `${taken} taken`);
    check('a line break or a blank put into it, as a mail program breaks a long line', notWhole.test(await refusal(`${packed.slice(0, 80)}\n${packed.slice(80)}`))
      && notWhole.test(await refusal(`${packed.slice(0, 80)} ${packed.slice(80)}`)));
    check('the check of another text', notWhole.test(await refusal(packed.replace(/\.[0-9a-f]{8}$/, '.00000000'))));
    check('written some other way, or not at all', /not written in a way this page reads/.test(await refusal('z9.abc.00000000'))
      && /not written in a way/.test(await refusal('')) && /not written in a way/.test(await refusal(null)) && /not written in a way/.test(await refusal('hello')));
    const notText = new Uint8Array([0xff, 0xfe, 0x41, 0x00, 0xd8]);
    check('bytes that are no text', /not a text/.test(await refusal(`u1.${b64url(notText)}.${checkOf(notText)}`)));
    const blank = Buffer.from('  \n ', 'utf8');
    check('a text with nothing in it', /empty/.test(await refusal(`u1.${b64url(blank)}.${checkOf(blank)}`)));
  }
  {
    // More than the page takes: by what the address holds, and by what it unpacks to, which is stopped on the way.
    const big = 'a'.repeat(7000000);
    const packed = await pack(big);
    const t0 = Date.now();
    const why = await refusal(packed);
    check('seven million letters, which deflate to a few thousand characters of address: refused as longer than the page takes',
      /longer than the page takes/.test(why) && packed.length < 20000, `${packed.length} characters of address; ${why}`);
    check(`${MOST.toLocaleString('en')} characters is what the page takes, and a text of that many is taken`,
      MOST === 2000000 && (await unpack(await pack('b'.repeat(MOST)))).length === MOST, `${Date.now() - t0} ms for the refusal`);
    check('a limit given is the limit kept: a text one character past it is refused, one at it taken',
      /longer than the page takes/.test(await refusal(await pack('c'.repeat(1001)), { most: 1000 }))
      && (await unpack(await pack('c'.repeat(1000)), { most: 1000 })).length === 1000);
    const plain = Buffer.from('d'.repeat(5000), 'utf8');
    check('and so is a text sent as it is', /longer than the page takes/.test(await refusal(`u1.${b64url(plain)}.${checkOf(plain)}`, { most: 1000 })));
  }
  {
    /*
      The same refusals by the work done, since an address written to waste
      it is refused in the same words whether it was unpacked first or not.
      A stand-in for the browser's inflating stream hands out a thousand
      pieces of a thousand bytes and counts how many are taken from it.
    */
    const had = globalThis.DecompressionStream;
    const seen = { made: 0, pulled: 0, stopped: false };
    globalThis.DecompressionStream = class {
      constructor() {
        seen.made += 1;
        this.writable = new WritableStream();
        this.readable = new ReadableStream({
          pull(c) { seen.pulled += 1; if (seen.pulled > 1000) c.close(); else c.enqueue(new Uint8Array(1000)); },
          cancel() { seen.stopped = true; },
        }, { highWaterMark: 0 });
      }
    };
    let whyLong;
    let whyBig;
    let longSeen;
    try {
      // An address longer than any text of ten characters could make: refused before anything is unpacked.
      whyLong = await refusal(`d1.${'A'.repeat(400)}.00000000`, { most: 10 });
      longSeen = { ...seen };
      // A short address that unpacks to a million bytes: stopped as soon as it has passed what ten characters can be.
      whyBig = await refusal('d1.AAAA.00000000', { most: 10 });
    } finally { globalThis.DecompressionStream = had; }
    check('an address too long for the text it may hold is refused before it is unpacked',
      /longer than the page takes/.test(whyLong) && longSeen.made === 0, `${whyLong}; ${JSON.stringify(longSeen)}`);
    check('one that unpacks past what the page takes is stopped there, not unpacked to its end',
      /longer than the page takes/.test(whyBig) && seen.made === 1 && seen.pulled <= 3 && seen.stopped, `${whyBig}; ${JSON.stringify(seen)}`);
  }

  /* ====================================================================
     3. What an address asks for
     ==================================================================== */
  console.log('\n--- the address ---');
  {
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    check('an example by its name', same(readHash('#example=acidcolumn'), { example: 'acidcolumn' }) && same(readHash('example=a-b_9'), { example: 'a-b_9' }));
    check('a name that is not letters, digits, - and _ is no example\'s', readHash('#example=a/b') === null && readHash('#example=') === null
      && readHash('#example=<script>') === null && readHash(`#example=${'x'.repeat(81)}`) === null);
    const packed = await pack('A => B, k = 1');
    check('a text, as it was packed', same(readHash(hashFor({ packed })), { model: packed }) && hashFor({ packed }) === `#model=${packed}`);
    check('the first of the two that is there', same(readHash('#x=1&example=one&model=two'), { example: 'one' }) && same(readHash('#model=two&example=one'), { model: 'two' }));
    check('anything else asks for nothing: no address, a section of the Help, a word alone',
      readHash('') === null && readHash('#') === null && readHash(null) === null && readHash('#help-keys') === null && readHash('#model') === null && readHash('#model=') === null);
    check('every example\'s name is one an address can carry, and reads back as itself',
      EXAMPLES.every((e) => same(readHash(hashFor({ example: e.id })), { example: e.id })), `${EXAMPLES.length} names`);
  }

  console.log(`\n${checks - failures.length} of ${checks} checks passed`);
  if (failures.length) console.log(`failed: ${failures.join(', ')}`);
  process.exitCode = failures.length ? 1 : 0;
})().catch((e) => {
  console.log(`FAIL  the test itself: ${e.stack || e}`);
  process.exitCode = 1;
});

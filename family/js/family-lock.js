/* ==========================================================================
   THE FAMILY LINK - THE KEY AND THE LOCK (family-lock.js)

   A family is a secret of sixteen random bytes. It is in the link and in the
   QR code, after the #, and in the browsers that have joined: in what they
   keep, and in the history of one that has opened the link. It is never sent
   to anybody by the pages. Four things are made from it (HKDF, SHA-256), none of which leads
   back to it or to another of them:

     id       where the family lies at the server
     pass     what the server is shown before it gives or takes anything
     key      what everything is locked with (AES-GCM, 256 bits); the server
              never gets it
     names    what the boxes' names are made with, so that the server does not
              see which games a family plays

   A box is packed (JSON, made smaller where the browser can) and locked with
   its place, so that a box cannot be handed out as another one:

     1 byte      how it is packed: 1 as it is, 2 deflated
     12 bytes    a random number, new each time
     the rest    what AES-GCM makes of it

   A page on an iPhone's home screen cannot be reached by a link, and nobody
   types 24 characters. For that there is a code of ten letters: the secret,
   locked with a key worked out slowly from the code (PBKDF2), waits at the
   server for a quarter of an hour, at a place that is worked out from the
   code too. The server sees neither the code nor the secret. Whoever had got
   at what lies there would have some ten million million codes to try, years
   of work for a large graphics card.

   Needs crypto.subtle: https, or a page on this computer. Node runs it in
   tests/test-lock.mjs.
   ========================================================================== */

const FAM_LOCK = (() => {
  'use strict';

  const subtle = () => globalThis.crypto && globalThis.crypto.subtle;
  const bytesOf = text => new TextEncoder().encode(text);
  const random = n => globalThis.crypto.getRandomValues(new Uint8Array(n));

  function joined(...parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }

  /** What went wrong, in a word the page can go by: 'broken' for a box that does not open. */
  function trouble(why, message) { const e = new Error(message || why); e.why = why; return e; }

  /* ── Bytes as text: base64url ────────────────────────────────────────── */

  function toText(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function toBytes(text) {
    if (typeof text !== 'string' || !/^[A-Za-z0-9_-]*$/.test(text)) return null;
    let s;
    try { s = atob(text.replace(/-/g, '+').replace(/_/g, '/')); } catch (e) { return null; }
    return Uint8Array.from(s, c => c.charCodeAt(0));
  }

  /* ── The secret ──────────────────────────────────────────────────────── */

  const SECRET = 16;

  /* CRC-16, so that a link that has lost a letter on its way is told at once. */
  function check(bytes) {
    let c = 0xffff;
    for (const b of bytes) {
      c ^= b << 8;
      for (let i = 0; i < 8; i++) c = (c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1) & 0xffff;
    }
    return Uint8Array.of(c >> 8, c & 255);
  }

  /* A link that ended in - or _ might lose it, where a message makes a link of the text. */
  function newSecret() {
    for (;;) { const s = random(SECRET); if (!/[-_]$/.test(showSecret(s))) return s; }
  }
  /** The secret as the 24 characters that a link holds. */
  const showSecret = secret => toText(joined(secret, check(secret)));
  /** The secret from those characters, or null when they are none. */
  function readSecret(text) {
    const all = toBytes(String(text || '').trim());
    if (!all || all.length !== SECRET + 2) return null;
    const secret = all.slice(0, SECRET), c = check(secret);
    return c[0] === all[SECRET] && c[1] === all[SECRET + 1] ? secret : null;
  }

  /** What is made from the secret: {id, pass, key, names}. */
  async function open(secret) {
    const S = subtle();
    if (!S) throw trouble('insecure', 'no crypto.subtle: the page has to come over https');
    const from = await S.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
    const made = (what, bits) => S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: bytesOf(`kvot family 1: ${what}`) }, from, bits);
    const [id, pass, key, names] = await Promise.all([made('id', 128), made('pass', 256), made('key', 256), made('names', 256)]);
    return {
      id: toText(new Uint8Array(id)), pass: toText(new Uint8Array(pass)),
      key: await S.importKey('raw', key, 'AES-GCM', false, ['encrypt', 'decrypt']),
      names: await S.importKey('raw', names, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
    };
  }

  /** What the server knows a box as. */
  async function nameOf(keys, box) {
    return toText(new Uint8Array(await subtle().sign('HMAC', keys.names, bytesOf(box))).subarray(0, 16));
  }

  /* ── Made smaller, and larger again ──────────────────────────────────── */

  /* A box is a megabyte at the most, and what is in it is text. One that becomes more than this has been made to be
     harmful: it would take all the memory the page has. */
  const MOST = 20e6;

  /*
    A browser packs on the page's own thread, and what it is given at once it packs in one go: some milliseconds, in which no
    stroke of a pencil is drawn. So it gets a slice at a time, and the page has its turn in between. (Not by setTimeout: in a
    page that is hidden that is held back to once a second.)
  */
  const SLICE = 32768, turn = () => new Promise(go => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); go(); }; c.port2.postMessage(0); });

  /** Piece by piece, so that no more than `most` is ever held. */
  async function through(stream, bytes, most) {
    const w = stream.writable.getWriter(), r = stream.readable.getReader(), parts = [];
    const written = (async () => {
      for (let at = 0; at < bytes.length; at += SLICE) { if (at) await turn(); await w.write(bytes.subarray(at, at + SLICE)); }
      await w.close();
    })();
    written.catch(() => {}); // what is wrong is told by the reading
    for (let size = 0; ;) {
      const { done, value } = await r.read();
      if (done) break;
      size += value.length;
      if (size > most) { r.cancel().catch(() => {}); throw trouble('broken', 'packed data that becomes too much'); }
      parts.push(value);
    }
    await written;
    return joined(...parts);
  }
  function streamOf(kind) {
    try { return new globalThis[kind]('deflate-raw'); } catch (e) { return null; } // before Safari 16.4: no such thing
  }

  /*
    Unpacking in the page's own code (RFC 1951), for the browsers that cannot:
    an old iPad must be able to read what a new one has packed.
  */
  const LENGTH = [], REACH = [];
  for (let i = 0, base = 3; i < 28; i++) { const extra = i < 8 ? 0 : (i >> 2) - 1; LENGTH.push([base, extra]); base += 1 << extra; }
  LENGTH.push([258, 0]);
  for (let i = 0, base = 1; i < 30; i++) { const extra = i < 4 ? 0 : (i >> 1) - 1; REACH.push([base, extra]); base += 1 << extra; }
  const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

  /* Lengths that do not make a whole set of codes are refused; `one` lets a set of a single code of one bit through. */
  function codes(lengths, one = false) {
    const count = new Uint16Array(16), start = new Uint16Array(16);
    for (const n of lengths) count[n]++;
    count[0] = 0;
    let left = 1, longest = 0;
    for (let i = 1; i < 16; i++) { left = left * 2 - count[i]; if (count[i]) longest = i; if (left < 0) break; }
    if (left < 0 || (left > 0 && !(one && longest < 2))) throw trouble('broken', 'packed data that cannot be unpacked');
    for (let i = 1; i < 16; i++) start[i] = start[i - 1] + count[i - 1];
    const symbols = new Uint16Array(lengths.length), next = start.slice();
    lengths.forEach((n, s) => { if (n) symbols[next[n]++] = s; });
    return { count, symbols };
  }
  const FIXED = { lit: codes(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8))), dist: codes(Array(32).fill(5)) };

  function inflate(bytes, most = MOST) {
    let at = 0, hold = 0, held = 0, out = new Uint8Array(Math.max(1024, bytes.length * 6)), size = 0;
    const bad = () => trouble('broken', 'packed data that cannot be unpacked');
    const bits = n => {
      while (held < n) { if (at >= bytes.length) throw bad(); hold |= bytes[at++] << held; held += 8; }
      const v = hold & ((1 << n) - 1);
      hold >>>= n; held -= n;
      return v;
    };
    const symbol = ({ count, symbols }) => {
      let code = 0, first = 0, index = 0;
      for (let n = 1; n < 16; n++) {
        code |= bits(1);
        const c = count[n];
        if (code - c < first) return symbols[index + (code - first)];
        index += c; first = (first + c) << 1; code <<= 1;
      }
      throw bad();
    };
    const room = n => {
      if (size + n <= out.length) return;
      if (size + n > most) throw bad();
      const larger = new Uint8Array(Math.max(out.length * 2, size + n));
      larger.set(out.subarray(0, size));
      out = larger;
    };
    for (let last = 0; !last;) {
      last = bits(1);
      const kind = bits(2);
      if (kind === 0) {
        hold = 0; held = 0;
        if (at + 4 > bytes.length) throw bad();
        const n = bytes[at] | (bytes[at + 1] << 8);
        if ((n ^ 0xffff) !== (bytes[at + 2] | (bytes[at + 3] << 8)) || at + 4 + n > bytes.length) throw bad();
        room(n);
        out.set(bytes.subarray(at + 4, at + 4 + n), size);
        size += n; at += 4 + n;
        continue;
      }
      if (kind === 3) throw bad();
      let { lit, dist } = FIXED;
      if (kind === 2) {
        const nLit = bits(5) + 257, nDist = bits(5) + 1, nLen = bits(4) + 4, lens = new Array(19).fill(0);
        if (nLit > 286 || nDist > 30) throw bad();
        for (let i = 0; i < nLen; i++) lens[ORDER[i]] = bits(3);
        const small = codes(lens), all = [];
        while (all.length < nLit + nDist) {
          const s = symbol(small);
          if (s < 16) { all.push(s); continue; }
          if (s === 16 && !all.length) throw bad();
          const v = s === 16 ? all[all.length - 1] : 0, n = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7);
          for (let i = 0; i < n; i++) all.push(v);
        }
        if (all.length !== nLit + nDist || !all[256]) throw bad();
        lit = codes(all.slice(0, nLit), true); dist = codes(all.slice(nLit), true);
      }
      for (;;) {
        const s = symbol(lit);
        if (s < 256) { room(1); out[size++] = s; continue; }
        if (s === 256) break;
        const [base, extra] = LENGTH[s - 257] || [];
        if (!base) throw bad();
        const n = base + bits(extra), r = REACH[symbol(dist)];
        if (!r) throw bad();
        const back = r[0] + bits(r[1]);
        if (back > size) throw bad();
        room(n);
        for (let i = 0; i < n; i++, size++) out[size] = out[size - back];
      }
    }
    return out.slice(0, size);
  }

  async function pack(value) {
    const plain = bytesOf(JSON.stringify(value)), stream = streamOf('CompressionStream');
    if (plain.length > MOST) throw trouble('size', 'more than the others would unpack');
    if (!stream) return { how: 1, bytes: plain };
    return { how: 2, bytes: await through(stream, plain, Infinity) };
  }
  async function unpack(how, bytes) {
    if (how !== 1 && how !== 2) throw trouble('newer', 'packed in a way this page does not know');
    const stream = how === 2 ? streamOf('DecompressionStream') : null;
    try {
      const plain = how === 1 ? bytes : stream ? await through(stream, bytes, MOST) : inflate(bytes);
      return JSON.parse(new TextDecoder().decode(plain));
    } catch (e) {
      throw trouble('broken', e.message);
    }
  }

  /* ── The lock ────────────────────────────────────────────────────────── */

  const place = (keys, box, how) => bytesOf(`kvot family 1/${keys.id}/${box}/${how}`);

  /** A box locked: bytes for the server. */
  async function lock(keys, box, value) {
    const { how, bytes } = await pack(value), iv = random(12);
    const shut = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: place(keys, box, how) }, keys.key, bytes);
    return joined(Uint8Array.of(how), iv, new Uint8Array(shut));
  }

  /** What is in a box. An error with why = 'broken' if it was not locked with this key, for this place. */
  async function unlock(keys, box, bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.length < 29) throw trouble('broken', 'too short to be a box');
    const how = bytes[0];
    if (how !== 1 && how !== 2) throw trouble('newer', 'packed in a way this page does not know');
    let plain;
    try {
      plain = await subtle().decrypt({ name: 'AES-GCM', iv: bytes.subarray(1, 13), additionalData: place(keys, box, how) }, keys.key, bytes.subarray(13));
    } catch (e) {
      throw trouble('broken', 'a box that this key does not open');
    }
    return unpack(how, new Uint8Array(plain));
  }

  /* ── The code to type ────────────────────────────────────────────────── */

  /* No vowels, so that no code is a word, and no letter that looks like a digit. */
  const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ', CODE = 10;

  function newCode() {
    let s = '';
    while (s.length < CODE) for (const b of random(16)) if (b < 240 && s.length < CODE) s += LETTERS[b % 20];
    return s;
  }
  /** What somebody typed, as a code: small letters, spaces and dashes are taken; null for anything that is none. */
  function readCode(text) {
    const s = String(text || '').toUpperCase().replace(/[\s\-–—.]+/g, '');
    return s.length === CODE && [...s].every(c => LETTERS.includes(c)) ? s : null;
  }
  const showCode = code => `${code.slice(0, CODE / 2)} ${code.slice(CODE / 2)}`;

  const SLOW = 210000;

  /** Where the code's packet waits at the server, and the key it is locked with. */
  async function openCode(code) {
    const S = subtle();
    const from = await S.importKey('raw', bytesOf(code), 'PBKDF2', false, ['deriveBits']);
    const all = new Uint8Array(await S.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytesOf('kvot family 1: code'), iterations: SLOW }, from, 384));
    return { slot: toText(all.subarray(0, 16)), key: await S.importKey('raw', all.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']) };
  }
  async function lockSecret(codeKeys, secret) {
    const iv = random(12);
    return joined(iv, new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, codeKeys.key, secret)));
  }
  async function unlockSecret(codeKeys, bytes) {
    try {
      const secret = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, codeKeys.key, bytes.subarray(12)));
      return secret.length === SECRET ? secret : null;
    } catch (e) {
      return null;
    }
  }

  /** A new id for a person, a device or a pile: eleven characters, never the same twice. */
  const newId = () => toText(random(8));

  return {
    newSecret, showSecret, readSecret, open, nameOf, lock, unlock, inflate, pack, unpack,
    newCode, readCode, showCode, openCode, lockSecret, unlockSecret, newId, toText, toBytes, joined, trouble, LETTERS,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = FAM_LOCK;

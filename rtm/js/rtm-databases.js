/* ==========================================================================
   RTM.HTML: A DATABASE OF THE READER'S OWN, KEPT IN THIS BROWSER

   A database for PHREEQC that is opened from a file is there for the visit,
   and is kept in this browser where the reader asks for it (rtm-ui-pq.js):
   the bytes of the file as they were, its name, size and date, and a sum of
   its bytes, by which two files of one name are told apart. What is here has
   no page in it:

     sumOf(bytes)       the SHA-256 of a file's bytes, in 64 hexadecimal
                        digits: what `shasum -a 256` gives of the file on a
                        Mac or Linux, and Get-FileHash in Windows' PowerShell
     short(sum)         its first twelve, which is what is shown
     named(name, sum)   a database as a record names it:
                        thermo.dat, SHA-256 3f9a12c0d4e5
     readName(text)     that taken apart again, { name, sum }
     inText(text)       the database that a model text says PHREEQC wrote it
                        with, as it is named there; '' where it says none
     openStore(idb)     the store:

       list()             what is kept, without the bytes, by name: { name,
                          size, date, sum, at }, `date` the file's own and `at`
                          when it was kept, both in ms, date null where the
                          file had none
       bytes(name)        the bytes of one; null where there is none of that
                          name, or they are not what was kept
       keep({ name, bytes, date })   kept, in the place of another of that
                          name: its entry in the list. It throws where the
                          browser keeps nothing for the page (`refused`) or
                          has no room (a QuotaExceededError), and what was
                          kept before is as it was
       forget(name)

   Bytes are kept and no Blob, which Safari refuses in a private window. They
   lie by their sum, and the list says which sum a name stands for, so that
   one put in the place of another is wholly there before the name is given
   to it.

   rtm/tests/test-databases.js runs these in Node, the store on a stand-in.

   One global, RtmDatabases.
   ========================================================================== */
(function (root, factory) {
  const inNode = typeof module !== 'undefined' && module.exports;
  const api = factory(inNode ? require('./rtm-store.js') : root.RtmStore);
  root.RtmDatabases = api;
  if (inNode) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function (RtmStore) {
  'use strict';

  /*
    SHA-256 as FIPS 180-4 has it, written out here: the browser's own is for a
    page that comes over https alone, and a sum is wanted wherever the page is.
  */
  const K = Uint32Array.of(
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  );
  function sumOf(bytes) {
    const h = Uint32Array.of(0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19);
    // The bytes, a 1 bit, zeros, and how many bits there were in the last eight bytes of a whole number of blocks.
    const n = bytes.length;
    const whole = n - (n % 64);
    const end = new Uint8Array(n % 64 < 56 ? 64 : 128);
    end.set(bytes.subarray(whole));
    end[n % 64] = 0x80;
    const tail = new DataView(end.buffer);
    tail.setUint32(end.length - 8, Math.floor(n / 0x20000000));
    tail.setUint32(end.length - 4, (n * 8) >>> 0);
    const w = new Uint32Array(64);
    const block = (from, at) => {
      for (let i = 0; i < 16; i++) w[i] = (from[at + 4 * i] << 24) | (from[at + 4 * i + 1] << 16) | (from[at + 4 * i + 2] << 8) | from[at + 4 * i + 3];
      for (let i = 16; i < 64; i++) {
        const x = w[i - 15];
        const y = w[i - 2];
        w[i] = w[i - 16] + w[i - 7] + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3))
          + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10));
      }
      let [a, b, c, d, e, f, g, last] = h;
      for (let i = 0; i < 64; i++) {
        const t = (last + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        const u = (((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c));
        last = g; g = f; f = e; e = (d + t) | 0; d = c; c = b; b = a; a = (t + u) | 0;
      }
      h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += last;
    };
    for (let at = 0; at < whole; at += 64) block(bytes, at);
    for (let at = 0; at < end.length; at += 64) block(end, at);
    return Array.from(h, (x) => x.toString(16).padStart(8, '0')).join('');
  }

  const SHOWN = 12;
  const short = (sum) => String(sum || '').slice(0, SHOWN);
  const named = (name, sum) => (sum ? `${name}, SHA-256 ${short(sum)}` : name);
  function readName(text) {
    const [, name, sum = ''] = /^(.*?)(?:, SHA-256 ([0-9a-f]+))?$/.exec(String(text).trim()) || ['', ''];
    return { name, sum };
  }

  /** Of the line that every text PHREEQC has written has near its top: # Database: thermo.dat, SHA-256 3f9a12c0d4e5. */
  const inText = (text) => (/^# Database: (.+)\.[ \t\r]*$/m.exec(text) || ['', ''])[1];

  const DB = 'kvot-rtm-databases';

  /** `idb` is the browser's indexedDB, or a stand-in for it. */
  function openStore(idb) {
    const store = RtmStore.open(DB, ['about', 'bytes'], idb);
    const about = async () => (await store.all('about')).filter((d) => d && typeof d.name === 'string' && typeof d.sum === 'string');
    /** The bytes of a sum that no name stands for any more, let go. */
    const letGo = async (sum) => { if (sum && !(await about()).some((d) => d.sum === sum)) await store.remove('bytes', [sum]); };
    return {
      list: async () => (await about()).map(({ name, size, date, sum, at }) => ({ name, size, date, sum, at })).sort((a, b) => (a.name < b.name ? -1 : 1)),
      async bytes(name) {
        const one = (await about()).find((d) => d.name === name);
        const has = one && await store.get('bytes', one.sum);
        const bytes = has && has.bytes ? new Uint8Array(has.bytes) : null;
        return bytes && sumOf(bytes) === one.sum ? bytes : null;
      },
      async keep({ name, bytes, date = null }, at = Date.now()) {
        const before = (await about()).find((d) => d.name === name);
        // A browser that keeps nothing says so as it is read.
        if (!store.keeps()) throw Object.assign(new Error('this browser lets the page keep nothing'), { refused: true });
        const one = { id: name, name, size: bytes.length, date, sum: sumOf(bytes), at };
        try {
          await store.put('bytes', [{ id: one.sum, bytes: bytes.slice().buffer }]);
          await store.put('about', [one]);
        } catch (e) {
          await letGo(one.sum).catch(() => { /* no room for it, and nothing more to be done */ });
          throw e;
        }
        if (before && before.sum !== one.sum) await letGo(before.sum);
        return { name, size: one.size, date, sum: one.sum, at };
      },
      async forget(name) {
        const one = (await about()).find((d) => d.name === name);
        await store.remove('about', [name]);
        if (one) await letGo(one.sum);
      },
      keeps: store.keeps,
    };
  }

  return { sumOf, short, named, readName, inText, openStore };
}));

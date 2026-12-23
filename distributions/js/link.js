/* ==========================================================================
   distributions.html: A SET OF DISTRIBUTIONS IN A LINK

   An address of the page that carries the set itself,

       distributions.html#set=d1.<the text, deflated, in base64url>.<a check>

   after the #, the part of an address a browser keeps to itself: nothing of
   it is sent to the server the page comes from. The form is rtm.html's
   (rtm/js/rtm-link.js): "d1." for a text deflated by the browser's own
   CompressionStream, "u1." for one as it is, and a check of its bytes,
   eight hexadecimal digits, by which an address cut short or changed on the
   way is told from a whole one.

   What comes out of an address is somebody else's until it is read:
   unpack() takes only what the form allows, stops unpacking at the longest
   text the page takes, and refuses everything else in words that go after
   "The set in the link could not be read: ". What the text says is then
   state.js's readState to judge.

     pack(text)             the text as an address carries it
     unpack(packed, opts)   and back
     readHash(hash)         { set: packed }, { help: id } or null

   No page in it: tests/test-parts.mjs runs it in Node.
   ========================================================================== */

/** The longest text read from an address, in characters. */
export const MOST = 4000000;

const NOT_WHOLE = 'it is not whole: characters are missing from it or have been changed';
const TOO_LONG = 'it holds more than the page takes from a link';

/* Bytes in the 64 characters an address takes as they are, without padding. */
function toBase64Url(bytes) {
  let bin = '';
  /* a piece at a time: a call cannot be handed a hundred thousand arguments */
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return globalThis.btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text) {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) throw new Error(NOT_WHOLE);
  const bin = globalThis.atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** FNV-1a over the bytes, 32 bits, as eight hexadecimal digits. */
export function checkOf(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/* A stream's bytes to its end; refused, and the stream stopped, past `most` of them. */
async function readAll(stream, most) {
  const reader = stream.getReader();
  const parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > most) {
      reader.cancel().catch(() => {});
      throw new Error(TOO_LONG);
    }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

const through = (Kind, bytes, most) => readAll(new Blob([bytes]).stream().pipeThrough(new Kind('deflate-raw')), most);

/** A text as an address carries it. */
export async function pack(text) {
  const bytes = new TextEncoder().encode(String(text));
  const check = checkOf(bytes);
  if (typeof globalThis.CompressionStream === 'function') {
    try {
      return `d1.${toBase64Url(await through(globalThis.CompressionStream, bytes, Infinity))}.${check}`;
    } catch (e) { /* a browser that has the name and not the format: as it is, then */ }
  }
  return `u1.${toBase64Url(bytes)}.${check}`;
}

/** The text an address carries, or an Error whose message says why not. */
export async function unpack(packed, { most = MOST } = {}) {
  const said = String(packed ?? '');
  if (!/^(d1|u1)\./.test(said)) throw new Error('it is not written in a way this page reads');
  const m = /^(d1|u1)\.([^.]*)\.([0-9a-f]{8})$/.exec(said);
  if (!m) throw new Error(NOT_WHOLE);
  if (m[2].length > most * 4 + 16) throw new Error(TOO_LONG);
  const bytes = fromBase64Url(m[2]);
  let raw = bytes;
  if (m[1] === 'd1') {
    if (typeof globalThis.DecompressionStream !== 'function') throw new Error('this browser cannot unpack it');
    try {
      raw = await through(globalThis.DecompressionStream, bytes, most * 3);
    } catch (e) {
      throw e.message === TOO_LONG ? e : new Error(NOT_WHOLE);
    }
  }
  if (checkOf(raw) !== m[3]) throw new Error(NOT_WHOLE);
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch (e) { throw new Error('what it holds is not a text'); }
  if (text.length > most) throw new Error(TOO_LONG);
  return text;
}

/**
 * What an address asks for, from the part after its #: a set it carries, or
 * a place of the Help by the name of its heading; null where it asks for
 * neither.
 */
export function readHash(hash) {
  const h = String(hash ?? '').replace(/^#/, '');
  const set = /^set=(.+)$/.exec(h);
  if (set) return { set: set[1] };
  if (/^(help|fam|fams)-[a-z0-9-]{1,60}$/.test(h)) return { help: h };
  return null;
}

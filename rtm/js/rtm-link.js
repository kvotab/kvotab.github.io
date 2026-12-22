/* ==========================================================================
   RTM.HTML: A MODEL IN A LINK, THE RULES

   An address of the page that opens it on a model: an example by its name,

       rtm.html#example=acidcolumn

   or a text of the reader's own, carried in the address itself,

       rtm.html#model=d1.<the text, deflated, in the 64 characters of base64url>.<a check>

   Both stand after the #, the part of an address a browser keeps to itself:
   nothing of it is sent to the server the page comes from. The text is
   deflated by the browser's own CompressionStream ("d1."); where a browser
   has none it goes as it is ("u1."), and either is read back. The check is
   eight hexadecimal digits worked out from the text's bytes, by which an
   address cut short or mangled on the way -- a mail program breaking a long
   line, a character lost in copying -- is told from a whole one: deflated
   data alone can be unpacked wrong without a word.

   What comes out of an address is somebody else's until it is read, so
   unpack() takes only what it is told to expect: the 64 characters, no more
   of them than a text of `most` characters could need, a text that comes to
   no more than `most` -- the unpacking is stopped there, not finished and
   then measured -- bytes that the check is the check of, and that are a text
   (UTF-8). Whatever else it is given it refuses in words the page can show.

     pack(text)             the text as an address carries it
     unpack(packed, opts)   and back
     readHash(hash)         what an address asks for: { example } or { model }
     hashFor(what)          the part after the page's own address

   No page in it: rtm/tests/test-link.js runs it in Node.

   One global, RtmLink.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmLink = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // The platform's own names, in a page, a worker or Node alike.
  const G = globalThis;

  /** The longest text an address is read into, in characters: twenty times the longest of the page's examples. */
  const MOST = 2000000;

  /** Bytes in base64url: the 64 characters an address takes as they are, no padding. */
  function toBase64Url(bytes) {
    let bin = '';
    // A piece at a time: a call cannot be handed a hundred thousand arguments.
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return G.btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(text) {
    if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) throw new Error(NOT_WHOLE);
    const bin = G.atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }

  /**
   * The check an address carries of its text's bytes: eight hexadecimal
   * digits (FNV-1a, 32 bits). It is no seal -- whoever writes an address can
   * write its check -- only what tells a whole address from a damaged one.
   */
  function checkOf(bytes) {
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i += 1) {
      h ^= bytes[i];
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  const NOT_WHOLE = 'it is not whole: characters are missing from it or have been changed';

  /** A stream's bytes, read until it ends; refused past `most` of them, the stream stopped there. */
  async function readAll(stream, most) {
    const reader = stream.getReader();
    const parts = [];
    let n = 0;
    for (;;) {
      // eslint-disable-next-line no-await-in-loop
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > most) {
        reader.cancel().catch(() => {});
        throw new Error('the text in it is longer than the page takes from a link');
      }
      parts.push(value);
    }
    const out = new Uint8Array(n);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }

  /** Bytes through one of the browser's own streams, deflating or inflating. */
  function through(Kind, bytes, most) {
    const stream = new G.Blob([bytes]).stream().pipeThrough(new Kind('deflate-raw'));
    return readAll(stream, most);
  }

  /**
   * A text as an address carries it: "d1." and the text deflated, or "u1."
   * and the text as it is, in base64url; then a point and the text's check.
   */
  async function pack(text) {
    const bytes = new G.TextEncoder().encode(String(text));
    const check = checkOf(bytes);
    if (typeof G.CompressionStream === 'function') {
      try {
        return `d1.${toBase64Url(await through(G.CompressionStream, bytes, Infinity))}.${check}`;
      } catch (e) { /* a browser that has the name and not the format: as it is, then */ }
    }
    return `u1.${toBase64Url(bytes)}.${check}`;
  }

  /**
   * The text an address carries, or an Error whose message says why not, in
   * words that go after "The model in the link could not be read: ".
   */
  async function unpack(packed, { most = MOST } = {}) {
    const said = String(packed == null ? '' : packed);
    if (!/^(d1|u1)\./.test(said)) throw new Error('it is not written in a way this page reads');
    // The way it is written, what it carries, and the check: an address that has lost its end has lost the check.
    const m = /^(d1|u1)\.([^.]*)\.([0-9a-f]{8})$/.exec(said);
    if (!m) throw new Error(NOT_WHOLE);
    // Base64 is four characters to three bytes, and a character of text is three bytes at most.
    if (m[2].length > most * 4 + 16) throw new Error('the text in it is longer than the page takes from a link');
    const bytes = fromBase64Url(m[2]);
    let raw = bytes;
    if (m[1] === 'd1') {
      if (typeof G.DecompressionStream !== 'function') throw new Error('this browser cannot unpack it');
      try {
        raw = await through(G.DecompressionStream, bytes, most * 3);
      } catch (e) {
        if (/longer than the page takes/.test(e.message)) throw e;
        throw new Error(NOT_WHOLE);
      }
    }
    if (checkOf(raw) !== m[3]) throw new Error(NOT_WHOLE);
    let text;
    try {
      text = new G.TextDecoder('utf-8', { fatal: true }).decode(raw);
    } catch (e) {
      throw new Error('what it holds is not a text');
    }
    if (text.length > most) throw new Error('the text in it is longer than the page takes from a link');
    if (!text.trim()) throw new Error('the text in it is empty');
    return text;
  }

  /**
   * What an address asks for, from the part after its #: { example: id },
   * { model: packed }, or null where it asks for neither. An example's name
   * is letters, digits, _ and -, nothing else; the first of the two that is
   * there is the one taken.
   */
  function readHash(hash) {
    const h = String(hash == null ? '' : hash).replace(/^#/, '');
    if (!h) return null;
    for (const part of h.split('&')) {
      const eq = part.indexOf('=');
      if (eq < 0) continue;
      const key = part.slice(0, eq);
      const value = part.slice(eq + 1);
      if (key === 'example' && /^[\w-]{1,80}$/.test(value)) return { example: value };
      if (key === 'model' && value) return { model: value };
    }
    return null;
  }

  /** The part of an address after the page's own: "#example=…" or "#model=…". */
  function hashFor({ example, packed }) {
    return example ? `#example=${example}` : `#model=${packed}`;
  }

  return { MOST, checkOf, pack, unpack, readHash, hashFor };
}));

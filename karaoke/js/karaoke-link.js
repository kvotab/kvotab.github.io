/* ==========================================================================
   KARAOKE: A SONG IN A LINK

       karaoke.html#v=<the video>&w=d.<the song, packed>.<a check>

   What stands after the # is the part of an address that a browser keeps to
   itself: it does not go with the request for the page. A link carries a song
   from somebody who has it to whoever is given the link, and is known to
   nobody else than what it is sent with.

   Words of somebody's own are in the link, each line with its time. Words
   that are as the database gave them are in it only by their number there,
   and the page that opens the link asks the database for them: such a link
   is short, and passes on no words that are not its sender's.

     pack(song)     the part of the address after the #, for a song as
                    KA_MODEL.song has it (a promise)
     read(hash)     what an address asks for (a promise):
                    null                 no video
                    { v }                a video, nothing with it
                    { v, song, number }  a song; number is that of its words
                                         in the database, 0 where the words
                                         are in the link
                    { v, broken }        something of the link is lost, or it
                                         is no link of this page's
                    { v, old }           it is deflated, and this browser is
                                         too old to unpack it

   The song is written as JSON, deflated by the browser's own
   CompressionStream (d, or u for a browser that has none and for a song that
   deflating makes no shorter), in the 64 characters that an address takes as
   they are. The check is eight hexadecimal digits worked out from what was
   packed (FNV-1a): a link cut short, or with a character lost in copying, is
   told from a whole one. What a link holds is somebody else's: it is
   unpacked no further than to a length no song has, and read by KA_MODEL.song
   as a file from anywhere is.

   No page in it: karaoke/tests/test-link.js runs it in Node.
   One global, KA_LINK.
   ========================================================================== */
const KA_LINK = (() => {
  'use strict';

  const G = globalThis;      // the platform's own names, in a page and in Node alike
  const M = typeof KA_MODEL === 'undefined' ? require('./karaoke-model.js') : KA_MODEL;      // the script before this one, in a page
  const MOST = 400000;       // bytes that a link is unpacked to: two thousand lines of two hundred

  function base64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));      // a call takes no hundred thousand arguments
    return G.btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unbase64(text) {
    const s = G.atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  }
  function checkOf(bytes) {
    let h = 0x811c9dc5;
    for (const b of bytes) h = Math.imul(h ^ b, 0x01000193);
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  // Bytes through one of the browser's streams, no more than `most` of them out of it.
  async function through(Kind, bytes, most) {
    const reader = new G.Blob([bytes]).stream().pipeThrough(new Kind('deflate-raw')).getReader();
    const parts = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > most) { reader.cancel().catch(() => {}); throw new Error('longer than any song'); }
      parts.push(value);
    }
    const out = new Uint8Array(n);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }

  async function pack(sg) {
    const src = sg.src;
    // as the database gave them, and known to be: a song opened from a file does not say what its words were
    const asGiven = !!(src && src.from === 'lrclib' && src.id > 0 && sg.orig && JSON.stringify(sg.orig) === JSON.stringify(sg.lines));
    const o = {};
    if (sg.name || sg.title) o.n = sg.name || sg.title;
    if (sg.artist || sg.by) o.a = sg.artist || M.channelName(sg.by);
    if (sg.shift) o.s = sg.shift;
    if (sg.tempo !== 100) o.k = sg.tempo;
    if (sg.alt) o.x = [sg.alt.v, sg.alt.shift];
    if (asGiven) o.d = src.id;
    else if (sg.lines.length) o.l = sg.lines.map((l) => [l.t, l.text]);
    const bytes = new G.TextEncoder().encode(JSON.stringify(o));
    let way = 'u', body = bytes;
    if (typeof G.CompressionStream === 'function') {
      try {
        const small = await through(G.CompressionStream, bytes, Infinity);
        if (small.length < bytes.length) { way = 'd'; body = small; }
      } catch (e) { /* a browser that has the name and not the format */ }
    }
    return 'v=' + sg.v + '&w=' + way + '.' + base64(body) + '.' + checkOf(bytes);
  }

  const unpacks = () => { try { return !!new G.DecompressionStream('deflate-raw'); } catch (e) { return false; } };
  async function unpack(w) {
    // whatever a message put after the link (a full stop, a bracket) is no part of it
    const m = /^([du])\.([A-Za-z0-9_-]+)\.([0-9a-f]{8})[^0-9a-f]*$/.exec(w);
    if (!m || m[2].length > MOST * 4 / 3 + 4) throw new Error('not whole');
    let bytes = unbase64(m[2]);
    if (m[1] === 'd') bytes = await through(G.DecompressionStream, bytes, MOST);
    if (checkOf(bytes) !== m[3]) throw new Error('not whole');
    return JSON.parse(new G.TextDecoder('utf-8', { fatal: true }).decode(bytes));
  }

  async function read(hash) {
    const q = new Map();
    for (const part of String(hash == null ? '' : hash).replace(/^#/, '').split('&')) {
      const i = part.indexOf('=');
      if (i > 0 && !q.has(part.slice(0, i))) q.set(part.slice(0, i), part.slice(i + 1));
    }
    const v = q.get('v') || '';
    if (!M.ID.test(v)) return null;
    if (!q.has('w')) return { v };
    if (/^d\./.test(q.get('w')) && !unpacks()) return { v, old: true };
    try {
      const o = await unpack(q.get('w'));
      const lines = (Array.isArray(o.l) ? o.l : []).filter(Array.isArray).map((x) => ({ t: x[0], text: x[1] }));
      const number = Number.isInteger(o.d) && o.d > 0 && !lines.length ? o.d : 0;
      const song = M.song({ v, name: o.n, artist: o.a, shift: o.s, tempo: o.k, alt: Array.isArray(o.x) ? { v: o.x[0], shift: o.x[1] } : null, lines, src: lines.length ? { from: 'link' } : null });
      return song ? { v, song, number } : { v, broken: true };
    } catch (e) { return { v, broken: true }; }
  }

  return { pack, read, checkOf, MOST };
})();

if (typeof module !== 'undefined') module.exports = KA_LINK;

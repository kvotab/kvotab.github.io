/* ==========================================================================
   PIANO - A MELODY OF ONE'S OWN: WRITTEN, PLAYED IN, SENT

   The rules behind piano.html's own songs, apart from the page, so they can
   be tested in Node (piano/tests):

     token            a note as the notation writes it (piano-songs.js, THE
                      NOTATION);
     insert, remove   a note put into the text at the cursor, and the one
                      before the cursor taken out;
     notate           what was played to the beat, written as notes: every
                      note at the nearest eighth;
     pack, unpack     something made short enough for an address, and back.

   What comes out of an address is somebody else's text: unpack says when it
   is damaged and stops at a size, and piano-game.js's validate decides what
   of it is a song or a store.
   ========================================================================== */

const PN_WRITE = (() => {
  'use strict';

  const S = typeof PN_SONGS !== 'undefined' ? PN_SONGS : require('./piano-songs.js');

  /* ── One note as text ─────────────────────────────────────────────────── */

  const LENGTH = new Map([[0.25, '='], [0.5, '-'], [0.75, '-.'], [1, ''], [1.5, '.']]);
  const lengthOf = beats => (LENGTH.has(beats) ? LENGTH.get(beats) : String(beats));

  /* note: from S.pitch or S.fromMidi, or null for a rest. */
  function token(note, beats) {
    if (!note) return `R${lengthOf(beats)}`;
    let t = note.letter + (note.acc > 0 ? '#' : note.acc < 0 ? 'b' : '');
    for (let k = note.octave; k > 4; k--) t += "'";
    for (let k = note.octave; k < 4; k++) t += ',';
    return t + lengthOf(beats);
  }

  /* ── The text, a note at a time ───────────────────────────────────────── */

  /* The cursor, moved out of a word it stands in: to the word's end. */
  function wordEnd(text, at) {
    let k = Math.max(0, Math.min(text.length, at));
    while (k > 0 && k < text.length && !/\s/.test(text[k - 1]) && !/\s/.test(text[k])) k++;
    return k;
  }

  /**
   * tok put in at the cursor. o: { style, time, pickup }. At the end of the
   * text a bar line follows the note that fills a bar - and goes in before
   * this one, where the last bar was left without. Returns { text, at }.
   */
  function insert(text, at, tok, o) {
    const k = wordEnd(text, at);
    const before = text.slice(0, k).replace(/\s+$/, '');
    const after = text.slice(k).replace(/^\s+/, '');
    const fills = words => {
      const p = S.parse(S.fromUser(words, o.style).text, { time: o.time, pickup: o.pickup });
      return p.total > 0 && Math.abs((p.total - o.pickup) % o.time) < 1e-9;
    };
    let head = before;
    if (!after && fills(head) && !/(\||\/\/)$/.test(head)) head += ' |';
    head += `${head ? ' ' : ''}${tok}`;
    if (!after && fills(head)) head += ' |';
    head += ' ';
    return { text: head + after, at: head.length };
  }

  /* The note before the cursor taken out, and the bar line that followed it. */
  function remove(text, at) {
    const k = wordEnd(text, at);
    const words = text.slice(0, k).split(/\s+/).filter(Boolean);
    const after = text.slice(k).replace(/^\s+/, '');
    while (words.length && /^(\||\/\/)$/.test(words[words.length - 1])) words.pop();
    words.pop();
    const head = words.length ? `${words.join(' ')} ` : '';
    return { text: head + after, at: head.length };
  }

  /* ── Played to the beat, written as notes ─────────────────────────────── */

  const GRID = 0.5;                                  // an eighth
  const snap = b => Math.round(b / GRID) * GRID;

  /* A length made of those that have a sign of their own, longest first. */
  function split(beats, sizes) {
    const out = [];
    let left = beats;
    for (const s of sizes) while (left >= s - 1e-9) { out.push(s); left -= s; }
    return out;
  }

  /**
   * events: [{ midi, t }], t in seconds from the first beat of the first
   * bar - negative for what was played before it, a pickup. o: { bpm, time }.
   * Returns { text, pickup, count }: the melody in the notation, with bar
   * lines. A note lasts until the next one, up to its bar's end and to the
   * longest length with a sign of its own; what is left over is rest. The
   * last note fills its bar.
   */
  function notate(events, o) {
    const time = o.time || 4;
    const beat = 60 / o.bpm;
    const list = events.slice().sort((a, b) => a.t - b.t);
    if (!list.length) return { text: '', pickup: 0, count: 0 };
    const at = [];
    for (const e of list) at.push(at.length ? Math.max(at[at.length - 1] + GRID, snap(e.t / beat)) : snap(e.t / beat));

    // Where the first bar begins: whole bars of waiting are left out, and a
    // start in a bar's second half is a pickup to the next.
    let bar0 = Math.floor(at[0] / time) * time;
    let pickup = 0;
    if (at[0] - bar0 >= time / 2) {
      pickup = bar0 + time - at[0];
      bar0 = at[0] - (time - pickup);
    }
    const start = pickup ? at[0] : bar0;
    const words = [];
    let pos = start;
    const barEnd = p => bar0 + (Math.floor((p - bar0) / time + 1e-9) + 1) * time;
    const put = (note, beats) => {
      words.push(token(note, beats));
      pos += beats;
      if (Math.abs((pos - bar0) % time) < 1e-9) words.push('|');
    };
    const rest = until => {
      while (pos < until - 1e-9) {
        const room = Math.min(until, barEnd(pos)) - pos;
        put(null, split(room, time === 3 ? [3, 2, 1, 0.5] : [4, 2, 1, 0.5])[0]);
      }
    };
    rest(at[0]);
    list.forEach((e, i) => {
      const end = i + 1 < at.length ? at[i + 1] : barEnd(pos);
      const room = Math.min(end, barEnd(pos)) - pos;
      put(S.fromMidi(e.midi), split(room, [4, 3, 2, 1.5, 1, 0.5])[0]);
      rest(end);
    });
    if (words[words.length - 1] === '|') words.pop();
    return { text: words.join(' '), pickup, count: list.length };
  }

  /* ── Short enough for an address ──────────────────────────────────────── */

  const MOST_IN = 60000;          // characters of an address read at all ...
  const MOST_OUT = 400000;        // ... and bytes they may unpack to

  const toUrl = bytes => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const fromUrl = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

  async function through(bytes, stream, most) {
    const w = stream.writable.getWriter();
    // The reader says what went wrong; these only repeat it.
    w.write(bytes).catch(() => {});
    w.close().catch(() => {});
    const r = stream.readable.getReader();
    const parts = [];
    let size = 0;
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      size += value.length;
      if (size > most) { r.cancel().catch(() => {}); throw new Error('too large'); }
      parts.push(value);
    }
    const out = new Uint8Array(size);
    let k = 0;
    for (const p of parts) { out.set(p, k); k += p.length; }
    return out;
  }

  /* A value as text for an address: z and its JSON deflated (with zlib's
     checksum, which tells a cut or changed address), or j and the JSON as it
     is where the browser cannot deflate. */
  async function pack(value) {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    if (typeof CompressionStream === 'undefined') return `j${toUrl(bytes)}`;
    return `z${toUrl(await through(bytes, new CompressionStream('deflate'), Infinity))}`;
  }

  /* The value back, or an Error: damaged, too large, or not ours at all. */
  async function unpack(text) {
    if (typeof text !== 'string' || !/^[zj][\w-]+$/.test(text) || text.length > MOST_IN) throw new Error('not a packed value');
    let bytes = fromUrl(text.slice(1));
    if (text[0] === 'z') {
      if (typeof DecompressionStream === 'undefined') throw new Error('this browser cannot unpack it');
      bytes = await through(bytes, new DecompressionStream('deflate'), MOST_OUT);
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  }

  return { token, lengthOf, insert, remove, notate, pack, unpack, MOST_IN, MOST_OUT };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = PN_WRITE;

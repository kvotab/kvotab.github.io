/* Own songs in piano.html: a note as text, notes put in and taken out, what
   was played to the beat written as notes, and a melody packed into an
   address and read back.

     node piano/tests/test-write.js

   Exit status is 0 when every check passes. */
const zlib = require('zlib');
const S = require('../js/piano-songs.js');
const W = require('../js/piano-write.js');
const { check, done } = require('./check.js');

const four = { style: 'h', time: 4, pickup: 0 };

/* ── A note as text ────────────────────────────────────────────────────── */

{
  const bad = [];
  for (let m = 45; m <= 89; m++) {
    for (const beats of [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4]) {
      const n = S.parse(W.token(S.fromMidi(m), beats)).notes[0];
      if (!n || n.midi !== m || n.beats !== beats) bad.push(`${m}/${beats}`);
    }
  }
  check('every key and length is read back as itself', bad, []);
}
check('written as somebody would write it', [W.token(S.pitch('C5'), 2), W.token(S.pitch('Bb4'), 0.5), W.token(S.pitch('G3'), 1.5), W.token(null, 1)], ["C'2", 'Bb-', 'G,.', 'R']);

/* ── Put in and taken out ──────────────────────────────────────────────── */

check('the first note', W.insert('', 0, 'C', four), { text: 'C ', at: 2 });
check('a bar line follows the note that fills the bar', W.insert('C D E ', 6, 'F', four), { text: 'C D E F | ', at: 10 });
check('in three', W.insert('C D ', 4, 'E', { style: 'h', time: 3, pickup: 0 }).text, 'C D E | ');
check('and after a pickup', W.insert('', 0, 'C', { style: 'h', time: 3, pickup: 1 }).text, 'C | ');
check('and stands before the next one, where the bar was left without', [W.insert('C D E F', 7, 'G', four).text, W.insert('C D E F //', 10, 'G', four).text, W.insert('C D E', 5, 'G2', four).text], ['C D E F | G ', 'C D E F // G ', 'C D E G2 ']);
check('in the middle nothing but the note goes in, after the word the cursor stands in', W.insert('C Fiss G', 4, 'H-', four), { text: 'C Fiss H- G', at: 10 });
check('nor a bar line, though the bar is full: what comes after is its own', W.insert('C D E G A', 5, 'F', four), { text: 'C D E F G A', at: 8 });
check('nor where it was full before the note', W.insert('C D E F G A', 7, 'H', four), { text: 'C D E F H G A', at: 10 });
check('taken out: the last note, and the bar line after it', W.remove('C D E F | ', 10), { text: 'C D E ', at: 6 });
check('taken out: the note before the cursor only', W.remove('C D E F', 4), { text: 'C E F', at: 2 });
check('taken out: nothing left to take', W.remove('', 0), { text: '', at: 0 });
{
  let t = { text: '', at: 0 };
  const put = ['C', 'D-', 'E-', 'F2', 'G', "C'", 'H', 'A', 'G4'];
  for (const tok of put) t = W.insert(t.text, t.at, tok, four);
  check('put in one after another: the melody with its bar lines', t.text, "C D- E- F2 | G C' H A | G4 | ");
  for (const tok of put) t = W.remove(t.text, t.at);
  check('and taken out as many times: nothing', t, { text: '', at: 0 });
}

/* ── Played to the beat ────────────────────────────────────────────────── */

/* A melody of the notation, played by a hand with a few hundredths of a
   second's unevenness, comes back as it was written. */
const played = (text, o) => {
  const p = S.parse(text, { time: o.time, pickup: o.pickup || 0 });
  const beat = 60 / o.bpm;
  return S.sounding(p.notes).map((n, i) => ({ midi: n.midi, t: (n.start - (o.pickup || 0)) * beat + [0.03, -0.04, 0.05, 0, -0.02][i % 5] + (o.late || 0) * beat }));
};
const tidy = text => text.replace(/\/\//g, '|').replace(/\s+/g, ' ').trim();
check('Bjällerklang, played, is written as it stands in the book', W.notate(played(S.songById('bjallerklang').text, { bpm: 90, time: 4 }), { bpm: 90, time: 4 }).text, tidy(S.songById('bjallerklang').text));
{
  const text = "C | F F- G- F- E- | D D D | G G- A- G- F- | E C2";
  const r = W.notate(played(text, { bpm: 100, time: 3, pickup: 1 }), { bpm: 100, time: 3 });
  check('three in a bar with a pickup: the pickup is found', [r.text, r.pickup], ['C | F F- G- F- E- | D D D | G G- A- G- F- | E C2', 1]);
}
check('a bar waited before the first note is left out', W.notate(played('C D E F | G4', { bpm: 100, time: 4, late: 4 }), { bpm: 100, time: 4 }).text, 'C D E F | G4');
check('a rest before the first note, in its bar, is written', W.notate([{ midi: 60, t: 0.6 }, { midi: 62, t: 1.2 }], { bpm: 100, time: 4 }).text, 'R C D2');
check('a note stops at the bar line, and what is left of it is rest', W.notate([{ midi: 60, t: 0 }, { midi: 62, t: 3 }, { midi: 64, t: 5.5 }], { bpm: 60, time: 4 }).text, 'C3 D | R R- E2 R-');
check('two notes nearly together are two eighths', W.notate([{ midi: 60, t: 0 }, { midi: 62, t: 0.1 }, { midi: 64, t: 1 }], { bpm: 60, time: 4 }).text, 'C- D- E3');
check('a long wait is a note and rests', W.notate([{ midi: 60, t: 0 }, { midi: 62, t: 9 }], { bpm: 60, time: 4 }).text, 'C4 | R4 | R D3');
check('told out of order, it is written in order', W.notate([{ midi: 62, t: 1 }, { midi: 60, t: 0 }, { midi: 64, t: 2 }], { bpm: 60, time: 4 }).text, 'C D E2');
check('nothing played is nothing', W.notate([], { bpm: 90, time: 4 }), { text: '', pickup: 0, count: 0 });
{
  // Whatever is played, the bars come out whole and every note is there in its order.
  const bad = [];
  let x = 12345;
  const r = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
  for (let k = 0; k < 300; k++) {
    const time = k % 2 ? 3 : 4;
    const events = [];
    let t = -2 + 6 * r();
    for (let i = 0; i < 3 + Math.floor(20 * r()); i++) { events.push({ midi: 48 + Math.floor(40 * r()), t }); t += 0.05 + 3 * r() * r(); }
    const out = W.notate(events, { bpm: 60 + 60 * r(), time });
    const p = S.parse(out.text, { time, pickup: out.pickup });
    if (p.problems.length) bad.push(`${k}: ${p.problems}`);
    if (p.barMarks.some(m => Math.abs((m - out.pickup) % time) > 1e-9)) bad.push(`${k}: a bar line out of place in ${out.text}`);
    if (S.sounding(p.notes).map(n => n.midi).join() !== events.map(e => e.midi).join()) bad.push(`${k}: other notes`);
    if (p.notes.some(n => { const room = n.bar === 0 && out.pickup ? out.pickup - n.start : time - n.beat; return n.beats > room + 1e-9; })) bad.push(`${k}: a note over a bar line in ${out.text}`);
    if (Math.abs((p.total - out.pickup) % time) > 1e-9) bad.push(`${k}: the last bar is not whole in ${out.text}`);
  }
  check('300 random performances: whole bars, no note over a bar line, every note in its order', bad.slice(0, 4), []);
}

/* ── In an address ─────────────────────────────────────────────────────── */

(async () => {
  const song = { t: 'Låt med åäö och 🎹', m: "C D- E- F2 | G, Bb C'2", k: 4, u: 0, b: 90 };
  const p = await W.pack(song);
  check('packed: letters an address takes as they are', /^z[A-Za-z0-9_-]+$/.test(p), true);
  check('packed and unpacked: the same', await W.unpack(p), song);
  const many = [];
  for (let k = 0; k < 60; k++) many.push(await W.pack([k, 'x'.repeat(k), Math.sqrt(k)]));
  check('... whatever is packed', many.every(x => /^z[A-Za-z0-9_-]+$/.test(x)) && many.some(x => x.includes('-')) && many.some(x => x.includes('_')), true);
  const by = text => Buffer.from(text.slice(1).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  check('it is what zlib says it is, both ways', [JSON.parse(zlib.inflateSync(by(p)).toString('utf8')), await W.unpack(`z${zlib.deflateSync(Buffer.from(JSON.stringify(song))).toString('base64url')}`)], [song, song]);
  check('and without deflating', await W.unpack(`j${Buffer.from(JSON.stringify(song)).toString('base64url')}`), song);
  {
    const kept = globalThis.CompressionStream;
    globalThis.CompressionStream = undefined;
    const plain = await W.pack(song);
    globalThis.CompressionStream = kept;
    check('a browser that cannot deflate sends it as it is, and every browser reads it', [plain[0], await W.unpack(plain)], ['j', song]);
  }
  const fails = async text => { try { await W.unpack(text); return false; } catch (e) { return true; } };
  const cut = [];
  for (let k = 1; k < p.length; k++) if (!await fails(p.slice(0, k))) cut.push(k);
  check('cut short anywhere it is refused', cut, []);
  let through = 0;
  for (let k = 1; k < p.length; k++) {
    const c = p[k] === 'A' ? 'B' : 'A';
    let v = null;
    try { v = await W.unpack(p.slice(0, k) + c + p.slice(k + 1)); } catch (e) { continue; }
    // The last letter may carry bits that no byte uses: then nothing has changed.
    if (JSON.stringify(v) !== JSON.stringify(song)) through++;
  }
  check('a letter changed anywhere, it is refused or changes nothing', through, 0);
  check('nonsense is refused', [await fails(''), await fails('hej'), await fails('z'), await fails('z!!'), await fails(null), await fails(`z${'A'.repeat(W.MOST_IN)}`)], [true, true, true, true, true, true]);
  const text = s => Buffer.from(s, typeof s === 'string' ? 'utf8' : undefined).toString('base64url');
  check('so is a letter first that means nothing, and what is no text', [await fails(`q${text('[1]')}`), await fails(`j${text('[1]')}`), await fails(`j${text([0x22, 0xff, 0x22])}`)], [true, false, true]);
  const r = S.rng(7);
  const noise = Array.from({ length: 2 * W.MOST_IN }, () => String.fromCharCode(97 + Math.floor(26 * r()))).join('');
  check('and an address longer than any the page makes', [await fails(await W.pack(noise.slice(0, W.MOST_IN / 2))), await fails(await W.pack(noise))], [false, true]);
  const bomb = `z${zlib.deflateSync(Buffer.from(JSON.stringify('a'.repeat(3 * W.MOST_OUT)))).toString('base64url')}`;
  check('something small that unpacks to something huge is stopped', [bomb.length < W.MOST_IN, await fails(bomb)], [true, true]);
  done();
})();

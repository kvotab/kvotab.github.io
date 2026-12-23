#!/usr/bin/env node
/*
  The subtitles inside a film file (svensk_text/js/svensk_text-film.js),
  without a page:

      node svensk_text/tests/test-film.js

  On two kinds of files: the four in fixtures/, which ffmpeg wrote, and
  others written here byte by byte, for what ffmpeg does not write: tracks
  packed with zlib or with a header taken off each block, an index as
  mkvmerge's, clusters that do not say how long they are, blocks without a
  length, an edit list, and files that are damaged. How much of a big film is
  read is measured on one that is mostly not there.

  Exit status 0 when every check passes.
*/
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const C = require(path.join(__dirname, '../js/svensk_text-core.js'));
const F = require(path.join(__dirname, '../js/svensk_text-film.js'));

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`}`);
  if (!ok) failures.push(label);
}
const refused = async p => { try { await p; return 'read'; } catch (e) { return e instanceof F.Unreadable ? e.message : 'other: ' + e; } };

// --- a Matroska file, written here ---------------------------------------------
const bytes = (...x) => Buffer.concat(x.map(y => (typeof y === 'string' ? Buffer.from(y) : Buffer.from(y))));
function uint(n, len) { const b = []; do { b.unshift(n % 256); n = Math.floor(n / 256); } while (n > 0); while (b.length < (len || 1)) b.unshift(0); return Buffer.from(b); }
const idOf = id => uint(id);
function sized(n) { let len = 1; while (n >= 2 ** (7 * len) - 1) len++; const b = uint(n, len); b[0] |= 0x80 >> (len - 1); return b; }
const E = (id, ...data) => { const d = bytes(...data); return bytes(idOf(id), sized(d.length), d); };
const UNKNOWN = Buffer.from([0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
const I = { EBML: 0x1A45DFA3, Segment: 0x18538067, SeekHead: 0x114D9B74, Seek: 0x4DBB, SeekID: 0x53AB, SeekPosition: 0x53AC, Info: 0x1549A966, Scale: 0x2AD7B1, WritingApp: 0x5741, Tracks: 0x1654AE6B, Track: 0xAE, Number: 0xD7, Type: 0x83,
  Codec: 0x86, Language: 0x22B59C, LanguageIETF: 0x22B59D, Name: 0x536E, Default: 0x88, Forced: 0x55AA, Impaired: 0x55AB, Encodings: 0x6D80, Encoding: 0x6240, Scope: 0x5032, Compression: 0x5034, Algo: 0x4254, Settings: 0x4255, Encryption: 0x5035,
  Cues: 0x1C53BB6B, CuePoint: 0xBB, CueTime: 0xB3, CuePositions: 0xB7, CueTrack: 0xF7, CueCluster: 0xF1, CueRelative: 0xF0, Cluster: 0x1F43B675, Timecode: 0xE7, SimpleBlock: 0xA3, BlockGroup: 0xA0, Block: 0xA1, BlockDuration: 0x9B, Void: 0xEC, Attachments: 0x1941A469 };
const zip = Buffer.from([0]), strip = Buffer.from([3]);
function track(n, type, codec, more = []) { return E(I.Track, E(I.Number, uint(n)), E(I.Type, uint(type)), E(I.Codec, codec), ...more); }
const packed = (algo, settings) => E(I.Encodings, E(I.Encoding, E(I.Compression, E(I.Algo, algo), ...(settings ? [E(I.Settings, settings)] : []))));
const sample = (n, when, data) => bytes(sized(n), [when >> 8 & 255, when & 255, 0], data);
const group = (n, when, dur, data) => E(I.BlockGroup, E(I.Block, sample(n, when, data)), ...(dur == null ? [] : [E(I.BlockDuration, uint(dur))]));
const HEAD = E(I.EBML, E(0x4282, 'matroska'));
// clusters: [{ time, blocks: [Buffer] }]. index: false, or the numbers of the tracks whose blocks it names.
function mkv({ tracks, clusters, app = 'test', scale, index = [], unknown = false, late = false, between = [] }) {
  const info = E(I.Info, ...(scale ? [E(I.Scale, uint(scale))] : []), E(I.WritingApp, app)), tr = E(I.Tracks, ...tracks);
  const cl = clusters.map(c => { const t = E(I.Timecode, uint(c.time)); const body = bytes(t, ...c.blocks); return { ...c, head: unknown ? bytes(idOf(I.Cluster), UNKNOWN) : bytes(idOf(I.Cluster), sized(body.length)), body, first: t.length }; });
  // The seek list has a fixed length, so that it can be written before what it points to is placed.
  const seek = (cues, tracksAt) => E(I.SeekHead, E(I.Seek, E(I.SeekID, idOf(I.Cues)), E(I.SeekPosition, uint(cues, 6))), E(I.Seek, E(I.SeekID, idOf(I.Tracks)), E(I.SeekPosition, uint(tracksAt, 6))));
  let at = seek(0, 0).length;
  const parts = [info, ...(late ? [] : [tr]), ...between], places = [];
  for (const p of parts) at += p.length;
  for (const c of cl) {
    let rel = c.first;
    for (const b of c.blocks) { places.push({ n: c.of ? c.of[places.length] : 0, cluster: at, rel, b, time: c.time }); rel += b.length; }
    at += c.head.length + c.body.length;
  }
  const tracksAt = late ? at : seek(0, 0).length + info.length, extra = late ? [tr] : [];
  if (late) at += tr.length;
  const nr = b => { const d = b[0] === 0xA0 ? b.indexOf(0xA1) : 0; return b[d + (b[d + 1] & 0x80 ? 2 : 3)] & 0x7f; };
  const cues = E(I.Cues, ...places.filter(p => index.includes(nr(p.b))).map(p => E(I.CuePoint, E(I.CueTime, uint(p.time)), E(I.CuePositions, E(I.CueTrack, uint(nr(p.b))), E(I.CueCluster, uint(p.cluster)), E(I.CueRelative, uint(p.rel))))));
  const body = bytes(seek(at, tracksAt), ...parts, ...cl.flatMap(c => [c.head, c.body]), ...extra, ...(index.length ? [cues] : []));
  return bytes(HEAD, idOf(I.Segment), sized(body.length), body);
}
const PICTURE = (n, when, size = 900) => E(I.SimpleBlock, sample(n, when, Buffer.alloc(size, 7)));
const VIDEO = track(1, 1, 'V_VP8'), SOUND = track(2, 2, 'A_AC3', [E(I.Language, 'eng')]);
const read = async (buf, id, more) => { const b = new Blob([buf]), film = await F.look(b); return F.subtitles(b, film, id ?? film.subs[0].id, more); };
const texts = r => r && r.map(c => c.raw);

(async () => {
  // --- films ffmpeg has written ---------------------------------------------------
  const EN = [[1000, 3200, 'Where were you last night?'], [3400, 5600, "I don't know\nwhat you mean."], [6000, 8000, '<i>Leave a message after the tone.</i>'], [8100, 10400, '- Will?\n- Yeah?'], [12000, 14500, '[door slams]'],
    [15000, 17250, 'HOPE: You know exactly what I mean.'], [40000, 43000, 'It cost 25,000 dollars, Dr. Patel.'], [80250, 83999, 'Åsa & Olof <3 café']];
  const SV = [[1000, 3200, 'Var var du i går kväll?'], [3400, 5600, 'Jag vet inte vad du menar.'], [6000, 8000, '<i>Lämna ett meddelande efter tonen.</i>'], [8100, 10400, '-Will?\n-Ja?'], [40000, 43000, 'Den kostade 25 000 dollar, dr Patel.']];
  const file = name => fs.openAsBlob(path.join(__dirname, 'fixtures', name)), list = r => r.map(c => [c.start, c.end, c.raw]);
  {
    const b = await file('film.mkv'), film = await F.look(b);
    check('film.mkv: Matroska, 90 seconds, a picture and a sound', [film.kind, Math.round(film.duration / 1000), film.video.map(v => v.codec), film.audio.map(a => a.codec)], ['Matroska', 90, ['V_VP8'], ['A_OPUS']]);
    check('its four tracks: what each is, and which is forced or has sound descriptions', film.subs.map(s => [s.lang, s.format, s.name, s.forced, s.sdh, s.text]),
      [['en', 'SRT', 'SDH', false, true, true], ['sv', 'SRT', '', false, false, true], ['en', 'SRT', '', true, false, true], ['en', 'ASS', '', false, false, true]]);
    check('the English one to start from is the whole of it, without the sounds', film.subs.indexOf(F.best(film)), 3);
    check('the English, word for word and to the millisecond', list(await F.subtitles(b, film, film.subs[0].id)), EN);
    check('the Swedish', list(await F.subtitles(b, film, film.subs[1].id)), SV);
    check('the forced line', list(await F.subtitles(b, film, film.subs[2].id)), [[20000, 22000, 'Stockholm, 1957']]);
    check('the ASS track the same as the SRT one, in hundredths', list(await F.subtitles(b, film, film.subs[3].id)), EN.map(([a, z, t]) => [a, Math.floor(z / 10) * 10, t]));
  }
  for (const [name, kind, format] of [['film.webm', 'Matroska', 'WebVTT'], ['film.mp4', 'MP4', 'timed text']]) {
    const b = await file(name), film = await F.look(b);
    check(`${name}: English and Swedish as ${format}`, [film.kind, film.subs.map(s => [s.lang, s.format, s.name, s.text])], [kind, [['en', format, '', true], ['sv', format, '', true]]]);
    check(`${name}: both as they went in`, [list(await F.subtitles(b, film, film.subs[0].id)), list(await F.subtitles(b, film, film.subs[1].id))], [EN, SV]);
  }
  {
    const film = await F.look(await file('ac3.mkv'));
    check('ac3.mkv: a sound browsers may not play, by its name', F.sound(film), { name: 'Dolby Digital (AC-3)', codec: 'A_AC3' });
    check('and the others’ sound needs no word', F.sound(await F.look(await file('film.mkv'))).name, '');
  }

  // --- Matroska, byte by byte -------------------------------------------------------
  const T = (n, more = []) => track(n, 17, 'S_TEXT/UTF8', more);
  const two = [{ time: 0, blocks: [PICTURE(1, 0), group(3, 1000, 2000, 'One.'), PICTURE(1, 40)] }, { time: 30000, blocks: [PICTURE(1, 0), group(3, -500, 1500, 'Two,\r\nand a half.'), group(3, 2000, 1000, 'Three.')] }];
  const want = [{ start: 1000, end: 3000, raw: 'One.' }, { start: 29500, end: 31000, raw: 'Two,\nand a half.' }, { start: 32000, end: 33000, raw: 'Three.' }];
  check('blocks among the pictures, one of them before its cluster’s time', await read(mkv({ tracks: [VIDEO, SOUND, T(3)], clusters: two })), want);
  check('clusters that do not say how long they are', await read(mkv({ tracks: [VIDEO, T(3)], clusters: two, unknown: true })), want);
  check('a time scale of its own: 0.1 ms', (await read(mkv({ tracks: [VIDEO, T(3)], clusters: two, scale: 100000 }))).map(c => [c.start, c.end]), [[100, 300], [2950, 3100], [3200, 3300]]);
  check('what is in the way is passed over: a gap and an attached font', await read(mkv({ tracks: [VIDEO, T(3)], clusters: two, between: [E(I.Void, Buffer.alloc(300)), E(I.Attachments, Buffer.alloc(200000, 0x1f))] })), want);
  check('the tracks at the end of the file, found by its list of places', await read(mkv({ tracks: [VIDEO, T(3)], clusters: two, late: true })), want);
  const z = s => zlib.deflateSync(Buffer.from(s));
  check('packed with zlib', texts(await read(mkv({ tracks: [VIDEO, T(3, [packed(zip)])], clusters: [{ time: 0, blocks: [group(3, 0, 900, z('Åtta mil.')), group(3, 1000, 900, z('Nio.'))] }] }))), ['Åtta mil.', 'Nio.']);
  check('a header taken off each block', texts(await read(mkv({ tracks: [VIDEO, T(3, [packed(strip, '- ')])], clusters: [{ time: 0, blocks: [group(3, 0, 900, 'Hi.')] }] }))), ['- Hi.']);
  check('a track without lengths: each stays until the next, five seconds at most',
    (await read(mkv({ tracks: [VIDEO, T(3)], clusters: [{ time: 0, blocks: [E(I.SimpleBlock, sample(3, 1000, 'A')), E(I.SimpleBlock, sample(3, 2500, 'B')), group(3, 20000, null, 'C')] }] }))).map(c => [c.start, c.end]), [[1000, 2500], [2500, 7500], [20000, 25000]]);
  check('only the track asked for', texts(await read(mkv({ tracks: [VIDEO, T(3), T(4)], clusters: [{ time: 0, blocks: [group(3, 0, 900, 'three'), group(4, 0, 900, 'four')] }] }), 4)), ['four']);
  {
    const ssa = track(3, 17, 'S_TEXT/ASS');
    check('ASS: the text after the eighth comma, its line breaks and italics, nothing of its drawing',
      texts(await read(mkv({ tracks: [VIDEO, ssa], clusters: [{ time: 0, blocks: [group(3, 0, 900, '0,0,Default,,0,0,0,,{\\i1}Well, well,{\\i0}\\Nyou came.'), group(3, 1000, 900, '1,0,Default,,0,0,0,,{\\p1}m 0 0 l 100 0{\\p0}')] }] }))), ['<i>Well, well,</i>\nyou came.']);
  }
  {
    const film = await F.look(new Blob([mkv({ tracks: [VIDEO, track(3, 17, 'S_HDMV/PGS', [E(I.Language, 'eng')]), track(4, 17, 'S_VOBSUB'), T(5, [E(I.Encodings, E(I.Encoding, E(I.Encryption, Buffer.alloc(2))))]), T(6, [packed(Buffer.from([1]))]), T(7)], clusters: [] })]));
    check('pictures of text, encrypted and strangely packed tracks are named and not offered', film.subs.map(s => [s.format, s.text, s.why]),
      [['PGS, pictures as on a Blu-ray disc', false, 'pictures, not text'], ['VobSub, pictures as on a DVD', false, 'pictures, not text'], ['SRT', false, 'encrypted'], ['SRT', false, 'packed in a way this page does not know'], ['SRT', true, '']]);
  }
  {
    const L = (n, l, more = []) => T(n, [E(I.Language, l), ...more]);
    const film = await F.look(new Blob([mkv({ tracks: [T(3), L(4, 'swe'), L(5, 'und'), T(6, [E(I.Language, 'eng'), E(I.LanguageIETF, 'en-GB')]), L(7, 'eng', [E(I.Name, 'English [Forced]')]), L(8, 'eng', [E(I.Name, 'English SDH')]), L(9, 'nob')], clusters: [] })]));
    check('languages: none written is English, two ways of writing one, and none known', film.subs.map(s => s.lang), ['en', 'sv', '', 'en', 'en', 'en', 'no']);
    check('and in words', [...film.subs.map(s => F.langName(s.lang)).slice(0, 3), F.langName('no')], ['English', 'Swedish', 'Language not given', 'Norwegian']);
    check('forced and sound descriptions told by the name too', film.subs.map(s => (s.forced ? 'f' : '') + (s.sdh ? 's' : '')), ['', '', '', '', 'f', 's', '']);
    const pick = tracks => F.look(new Blob([mkv({ tracks, clusters: [] })])).then(f => (F.best(f) || {}).id);
    check('which one to start from: English and whole; one that says no language before the forced lines; none in Swedish alone',
      [await pick([L(3, 'swe'), L(4, 'eng', [E(I.Forced, uint(1))]), L(5, 'eng')]), await pick([L(3, 'eng', [E(I.Impaired, uint(1))]), L(4, 'eng')]), await pick([L(3, 'swe'), L(4, 'und')]), await pick([L(3, 'swe')])], [5, 4, 4, undefined]);
  }

  // --- the index of mkvmerge, and how much is read --------------------------------------
  {
    // 200 clusters of pictures, a subtitle in every fourth, and the index of the subtitles.
    const many = Array.from({ length: 200 }, (_, i) => ({ time: i * 2000, blocks: [PICTURE(1, 0, 20000), ...(i % 4 ? [] : [group(3, 100, 1500, `Line ${i / 4 + 1}.`)]), PICTURE(1, 40, 20000)] }));
    const all = Array.from({ length: 50 }, (_, i) => [i * 8000 + 100, i * 8000 + 1600, `Line ${i + 1}.`]);
    class Counted { constructor(buf) { this.b = new Blob([buf]); this.size = this.b.size; this.read = 0; } slice(a, z) { this.read += Math.min(z, this.size) - a; return this.b.slice(a, z); } }
    const way = async (app, index) => { const c = new Counted(mkv({ tracks: [VIDEO, T(3)], clusters: many, app, index })), film = await F.look(c); c.read = 0; return [list(await F.subtitles(c, film, 3)), c.read / c.size]; };
    const [a, partA] = await way('mkvmerge v80.0', [3]), [b, partB] = await way('Lavf60', [3]), [c] = await way('mkvmerge v80.0', []);
    check('by mkvmerge’s index: every subtitle', a, all);
    check('and a tenth of the file read at the most (' + (partA * 100).toFixed(1) + ' %)', partA < 0.11, true);
    check('another program’s index is not trusted to have them all: the file is walked', [b.length, partB >= 0.99], [50, true]);
    check('nor is a file without one lost', c, all);
    let told = [];
    const big = mkv({ tracks: [VIDEO, T(3)], clusters: many.map(c2 => ({ ...c2, blocks: [PICTURE(1, 0, 400000), ...c2.blocks] })) });
    await read(big, 3, { onProgress: p => told.push(p) });
    check('it says how far it has come', told.length > 1 && told.every((p, i) => p > (told[i - 1] || 0) && p <= 1), true);
    let asked = 0;
    const part = await read(big, 3, { stopped: () => ++asked > 100 });
    check('and can be stopped', part.length < 50, true);
  }

  // --- MP4, byte by byte -------------------------------------------------------------------
  const n32 = n => uint(n, 4), n16 = n => uint(n, 2), box = (type, ...data) => { const d = bytes(...data); return bytes(n32(d.length + 8), type, d); }, full = (type, ...data) => box(type, n32(0), ...data);
  // samples: [[length in thousandths, text or null, italic]], two to a chunk.
  function mp4(samples, { wide = false, edit = null, lang = 'swe', kind = 'sbtl', codec = 'tx3g', front = false } = {}) {
    const data = samples.map(([, t, i]) => { const x = Buffer.from(t || ''); return bytes(n16(x.length), x, ...(i ? [box('styl', n16(1), n16(0), n16(x.length), n16(1), [2, 18, 255, 255, 255, 255])] : [])); });
    const ftyp = box('ftyp', 'isom', n32(0)), code = lang.split('').reduce((v, ch) => v << 5 | ch.charCodeAt(0) - 0x60, 0);
    const chunks = Math.ceil(samples.length / 2), rest = samples.length % 2;
    const moov = at => {
      const place = []; let pos = at;
      for (let i = 0; i < samples.length; i += 2) { place.push(pos); pos += data[i].length + (data[i + 1] || '').length; }
      const stbl = box('stbl', full('stsd', n32(1), box(codec, Buffer.alloc(30))), full('stts', n32(samples.length), ...samples.map(([d]) => bytes(n32(1), n32(d)))),
        full('stsc', n32(rest && chunks > 1 ? 2 : 1), n32(1), n32(Math.min(2, samples.length)), n32(1), ...(rest && chunks > 1 ? [n32(chunks), n32(1), n32(1)] : [])),
        full('stsz', n32(0), n32(samples.length), ...data.map(d => n32(d.length))), wide ? full('co64', n32(chunks), ...place.map(p => uint(p, 8))) : full('stco', n32(chunks), ...place.map(n32)));
      return box('moov', full('mvhd', n32(0), n32(0), n32(1000), n32(60000), Buffer.alloc(80)), box('trak', full('tkhd', n32(0), n32(0), n32(5), Buffer.alloc(68)),
        ...(edit ? [box('edts', full('elst', n32(edit.length), ...edit.map(([d, m]) => bytes(n32(d), n32(m < 0 ? 0xFFFFFFFF : m), n32(65536)))))] : []),
        box('mdia', full('mdhd', n32(0), n32(0), n32(1000), n32(60000), n16(code), n16(0)), full('hdlr', n32(0), kind, Buffer.alloc(12), 'Svenska\0'), box('minf', stbl))));
    };
    const mdat = box('mdat', ...data);
    return front ? bytes(ftyp, moov(ftyp.length + moov(0).length + 8), mdat) : bytes(ftyp, mdat, moov(ftyp.length + 8));
  }
  const S = [[1000, null], [2000, 'Ett.'], [500, null], [1500, 'Två,\noch ett halvt.', true], [4000, 'Åtta mil.']];
  const got = [[1000, 3000, 'Ett.'], [3500, 5000, '<i>Två,\noch ett halvt.</i>'], [5000, 9000, 'Åtta mil.']];
  check('timed text: pauses are empty samples, italics come after the text', list(await read(mp4(S))), got);
  check('with the table of contents first, and 64-bit places', [list(await read(mp4(S, { front: true }))), list(await read(mp4(S, { wide: true })))], [got, got]);
  check('an edit list that begins with a pause of 2 s, and one that begins 0.5 s in', [(await read(mp4(S, { edit: [[2000, -1], [9000, 0]] })))[0].start, (await read(mp4(S, { edit: [[9000, 500]] })))[0].start], [3000, 500]);
  {
    const film = await F.look(new Blob([mp4(S)]));
    check('its language and its own name', film.subs.map(s => [s.lang, s.name, s.format]), [['sv', 'Svenska', 'timed text']]);
    const cc = await F.look(new Blob([mp4(S, { kind: 'clcp', codec: 'c608' })]));
    check('captions in the picture’s own track are named and not offered', cc.subs.map(s => [s.text, s.why]), [[false, 'not text this page can read']]);
    const piece = bytes(mp4(S), box('moof', Buffer.alloc(8)), box('mdat', Buffer.alloc(8)));
    check('nor is a film in pieces', (await F.look(new Blob([piece]))).subs.map(s => [s.text, s.why]), [[false, 'in pieces, as when it is streamed']]);
  }

  // --- what is no film, or a damaged one ------------------------------------------------------
  const good = mkv({ tracks: [VIDEO, T(3)], clusters: two });
  check('a text file', await refused(F.look(new Blob(['1\n00:00:01,000 --> 00:00:02,000\nHello\n']))), 'This page reads subtitles out of .mkv, .webm, .mp4, .m4v and .mov files.');
  check('an empty file', await refused(F.look(new Blob([]))), 'This page reads subtitles out of .mkv, .webm, .mp4, .m4v and .mov files.');
  check('a Matroska file cut before its tracks', await refused(F.look(new Blob([good.subarray(0, 60)]))), 'This Matroska file does not say what is in it.');
  check('one cut in the middle gives what is there', texts(await read(good.subarray(0, good.length - 40))).slice(0, 1), ['One.']);
  {
    // Every byte of the head in turn made another, and cut at every length: refused in words or read, never anything else.
    const odd = [];
    const attempt = async (b, what) => { try { const f = await F.look(new Blob([b])); for (const s of f.subs) if (s.text) await F.subtitles(new Blob([b]), f, s.id); } catch (e) { if (!(e instanceof F.Unreadable)) odd.push(`${what}: ${e}`); } };
    const m = mp4(S), jobs = [];
    for (let i = 0; i < 260; i++) { const b = Buffer.from(good); b[i] ^= 0xff; jobs.push(attempt(b, `mkv byte ${i}`)); jobs.push(attempt(good.subarray(0, i), `mkv cut at ${i}`)); }
    for (let i = 0; i < m.length; i += 3) { const b = Buffer.from(m); b[i] ^= 0xff; jobs.push(attempt(b, `mp4 byte ${i}`)); jobs.push(attempt(m.subarray(0, i), `mp4 cut at ${i}`)); }
    await Promise.all(jobs);
    check(`${jobs.length} damaged files are read or refused in words`, odd.slice(0, 5), []);
  }
  check('the text goes through the same reading as a file’s', C.normalizeCue('<i>One.</i>').ital, true);

  console.log(`\n${checks - failures.length} of ${checks} checks passed`);
  if (failures.length) { console.log('FAILED:\n  ' + failures.join('\n  ')); process.exitCode = 1; }
})();

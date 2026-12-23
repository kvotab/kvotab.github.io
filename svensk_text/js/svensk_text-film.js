/* ==========================================================================
   SVENSK TEXT - the subtitles inside a film file (svensk_text.html)

   Most films carry their subtitles in the same file as the picture. This
   reads them out of it, in the browser, without the file leaving the
   computer and without reading more of it than is needed:

     ST_FILM.look(file)        what is in it: the kind of file, the pictures'
                               and the sound's codecs, and the subtitle tracks
     ST_FILM.subtitles(file, film, id, { onProgress, stopped })
                               one track's subtitles, [{ start, end, raw }] in
                               milliseconds, as parseSubtitles gives them

   Matroska and WebM (.mkv, .webm): SRT, SSA/ASS and WebVTT tracks, packed or
   not (zlib, or a header taken off each block). mkvmerge's index has every
   subtitle in it, so a file it wrote is read from the index, a few kilobytes
   in all; in any other file the blocks are walked from the first to the
   last, over the pictures and the sound, which for a big film takes a while.
   MP4 (.mp4, .m4v, .mov): 3GPP timed text (tx3g, what players call mov_text)
   and WebVTT tracks, from the sample tables.

   Subtitles that are pictures of text (PGS on Blu-ray, VobSub on DVD) are
   listed with what they are and cannot be read: there is no text in them.

   A file is anything with size and slice(), as a File or a Blob; nothing here
   knows the page, so test-film.js runs it in Node on files it makes itself.
   ========================================================================== */

const ST_FILM = (() => {
  const C = typeof ST_CORE !== 'undefined' ? ST_CORE : require('./svensk_text-core.js');

  /* ---------- reading a file piece by piece ---------- */
  // Keeps the last piece read, so that small steps forward in it cost nothing.
  function reader(file, piece = 1 << 18) {
    let at = 0, buf = new Uint8Array(0);
    const r = {
      size: file.size, read: 0,
      async get(pos, len) {
        len = Math.max(0, Math.min(len, file.size - pos));
        if (pos < at || pos + len > at + buf.length) {
          const take = Math.min(file.size - pos, Math.max(len, piece));
          buf = new Uint8Array(await file.slice(pos, pos + take).arrayBuffer());
          at = pos;
          r.read += take;
        }
        return buf.subarray(pos - at, pos - at + len);
      },
    };
    return r;
  }
  const utf8 = b => new TextDecoder('utf-8').decode(b).replace(/\0+$/, '');
  const big = b => { let n = 0; for (const x of b) n = n * 256 + x; return n; };
  const float = b => { const v = new DataView(b.buffer, b.byteOffset, b.byteLength); return b.length === 4 ? v.getFloat32(0) : b.length === 8 ? v.getFloat64(0) : 0; };
  class Unreadable extends Error { constructor(m) { super(m); this.name = 'Unreadable'; } }

  async function inflate(bytes) {
    const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }

  /* ---------- languages ---------- */
  const TWO = { eng: 'en', swe: 'sv', nor: 'no', nob: 'no', nno: 'no', dan: 'da', fin: 'fi', ice: 'is', isl: 'is', ger: 'de', deu: 'de', fre: 'fr', fra: 'fr', spa: 'es', ita: 'it', por: 'pt', dut: 'nl', nld: 'nl',
    pol: 'pl', rus: 'ru', cze: 'cs', ces: 'cs', slo: 'sk', slk: 'sk', hun: 'hu', rum: 'ro', ron: 'ro', gre: 'el', ell: 'el', tur: 'tr', ara: 'ar', heb: 'he', hin: 'hi', chi: 'zh', zho: 'zh', jpn: 'ja', kor: 'ko',
    est: 'et', lav: 'lv', lit: 'lt', ukr: 'uk', hrv: 'hr', srp: 'sr', slv: 'sl', bul: 'bg', vie: 'vi', tha: 'th', ind: 'id', may: 'ms', msa: 'ms', per: 'fa', fas: 'fa' };
  const lang = code => { const c = String(code || '').toLowerCase().split(/[-_]/)[0]; return !c || c === 'und' || c === 'mis' || c === 'zxx' ? '' : TWO[c] || c; };
  function langName(code) {
    if (!code) return 'Language not given';
    try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code; } catch { return code; }
  }

  /* ---------- Matroska ---------- */
  const ID = {
    EBML: 0x1A45DFA3, Segment: 0x18538067, SeekHead: 0x114D9B74, Seek: 0x4DBB, SeekID: 0x53AB, SeekPosition: 0x53AC, Info: 0x1549A966, Scale: 0x2AD7B1, Duration: 0x4489, MuxingApp: 0x4D80, WritingApp: 0x5741,
    Tracks: 0x1654AE6B, Track: 0xAE, Number: 0xD7, Type: 0x83, Codec: 0x86, Private: 0x63A2, Language: 0x22B59C, LanguageIETF: 0x22B59D, Name: 0x536E, Default: 0x88, Forced: 0x55AA, Impaired: 0x55AB,
    Encodings: 0x6D80, Encoding: 0x6240, Scope: 0x5032, Compression: 0x5034, Algo: 0x4254, Settings: 0x4255, Encryption: 0x5035,
    Cues: 0x1C53BB6B, CuePoint: 0xBB, CueTime: 0xB3, CuePositions: 0xB7, CueTrack: 0xF7, CueCluster: 0xF1, CueRelative: 0xF0,
    Cluster: 0x1F43B675, Timecode: 0xE7, SimpleBlock: 0xA3, BlockGroup: 0xA0, Block: 0xA1, BlockDuration: 0x9B,
    Tags: 0x1254C367, Attachments: 0x1941A469, Chapters: 0x1043A770, Void: 0xEC, CRC: 0xBF,
  };
  const TOP = new Set([ID.SeekHead, ID.Info, ID.Tracks, ID.Cues, ID.Cluster, ID.Tags, ID.Attachments, ID.Chapters, ID.Segment, ID.EBML]);
  // An element's head at `o` of `b`: { id, size, data } (size -1 when it is not given), or null when b ends in it.
  function head(b, o) {
    if (o >= b.length) return null;
    let n = 1, m = 0x80;
    while (n <= 4 && !(b[o] & m)) { n++; m >>= 1; }
    if (n > 4) throw new Unreadable('This Matroska file is damaged.');
    if (o + n >= b.length) return null;
    const id = big(b.subarray(o, o + n));
    const s = vint(b, o + n);
    return s && { id, size: s.none ? -1 : s.v, data: o + n + s.len };
  }
  function vint(b, o) {
    if (o >= b.length) return null;
    let n = 1, m = 0x80;
    while (n <= 8 && !(b[o] & m)) { n++; m >>= 1; }
    if (n > 8) throw new Unreadable('This Matroska file is damaged.');
    if (o + n > b.length) return null;
    let v = b[o] & (m - 1), ones = v === m - 1;
    for (let i = 1; i < n; i++) { v = v * 256 + b[o + i]; if (b[o + i] !== 255) ones = false; }
    return { v, len: n, none: ones };
  }
  // The children of an element whose data is all in `b`.
  function* children(b, from = 0, to = b.length) {
    for (let o = from; o < to;) {
      const h = head(b, o);
      if (!h || h.size < 0) return;
      yield { id: h.id, data: b.subarray(h.data, Math.min(to, h.data + h.size)), at: o, body: h.data };
      o = h.data + h.size;
    }
  }
  const one = (b, id) => { for (const c of children(b)) if (c.id === id) return c.data; return null; };

  const TEXT_CODEC = { 'S_TEXT/UTF8': 'SRT', 'S_TEXT/ASCII': 'SRT', 'S_TEXT/SSA': 'SSA', 'S_TEXT/ASS': 'ASS', 'S_SSA': 'SSA', 'S_ASS': 'ASS', 'S_TEXT/WEBVTT': 'WebVTT', 'D_WEBVTT/SUBTITLES': 'WebVTT', 'D_WEBVTT/CAPTIONS': 'WebVTT' };
  const PICTURES = { 'S_HDMV/PGS': 'PGS, pictures as on a Blu-ray disc', 'S_VOBSUB': 'VobSub, pictures as on a DVD', 'S_VOBSUB/ZLIB': 'VobSub, pictures as on a DVD', 'S_DVBSUB': 'DVB, pictures as on television', 'S_HDMV/TEXTST': 'Blu-ray text' };

  async function lookMatroska(file) {
    const r = reader(file), film = { kind: 'Matroska', duration: 0, video: [], audio: [], subs: [], scale: 1e6, app: '', segment: 0, cues: 0, first: 0 };
    let o = 0;
    const headAt = async pos => { const b = await r.get(pos, 12); const h = head(b, 0); return h && { ...h, data: pos + h.data }; };
    const h0 = await headAt(0);
    if (!h0 || h0.id !== ID.EBML) throw new Unreadable('This is no Matroska file.');
    o = h0.data + h0.size;
    const seg = await headAt(o);
    if (!seg || seg.id !== ID.Segment) throw new Unreadable('This Matroska file is damaged.');
    film.segment = seg.data;
    const seek = new Map();
    let tracks = null;
    const take = async h => {
      if (h.size < 0 || h.size > 64e6) return;
      if (![ID.SeekHead, ID.Info, ID.Tracks].includes(h.id)) return;
      const b = await r.get(h.data, h.size);
      if (h.id === ID.SeekHead) for (const s of children(b)) { if (s.id !== ID.Seek) continue; const id = one(s.data, ID.SeekID), p = one(s.data, ID.SeekPosition); if (id && p && !seek.has(big(id))) seek.set(big(id), film.segment + big(p)); }
      if (h.id === ID.Info) for (const c of children(b)) { if (c.id === ID.Scale) film.scale = big(c.data) || 1e6; if (c.id === ID.Duration) film.duration = float(c.data); if (c.id === ID.WritingApp || c.id === ID.MuxingApp) film.app += ' ' + utf8(c.data); }
      if (h.id === ID.Tracks) tracks = b.slice();
    };
    for (let pos = film.segment, k = 0; pos < file.size && k < 400; k++) {
      const h = await headAt(pos);
      if (!h) break;
      if (h.id === ID.Cluster) { film.first = pos; break; }
      await take(h);
      if (h.id === ID.Cues) film.cues = pos;
      if (h.size < 0) break;
      pos = h.data + h.size;
    }
    if (!tracks && seek.has(ID.Tracks)) { const h = await headAt(seek.get(ID.Tracks)); if (h && h.id === ID.Tracks) await take(h); }
    if (!film.duration && seek.has(ID.Info)) { const h = await headAt(seek.get(ID.Info)); if (h && h.id === ID.Info) await take(h); }
    if (!film.cues && seek.has(ID.Cues)) film.cues = seek.get(ID.Cues);
    if (!tracks) throw new Unreadable('This Matroska file does not say what is in it.');
    film.duration = film.duration * film.scale / 1e6;
    for (const t of children(tracks)) {
      if (t.id !== ID.Track) continue;
      const get = id => one(t.data, id), type = big(get(ID.Type) || [0]), codec = utf8(get(ID.Codec) || new Uint8Array());
      const id = big(get(ID.Number) || [0]), l = lang(utf8(get(ID.LanguageIETF) || new Uint8Array()) || (get(ID.Language) ? utf8(get(ID.Language)) : 'eng'));
      const name = utf8(get(ID.Name) || new Uint8Array());
      if (type === 1) film.video.push({ id, codec });
      else if (type === 2) film.audio.push({ id, codec, lang: l, name });
      else if (type === 17) {
        const packing = [];
        let locked = false;
        for (const e of children(get(ID.Encodings) || new Uint8Array())) {
          if (e.id !== ID.Encoding) continue;
          if (one(e.data, ID.Encryption)) locked = true;
          const scope = big(one(e.data, ID.Scope) || [1]), comp = one(e.data, ID.Compression);
          if (comp && scope & 1) packing.push({ algo: big(one(comp, ID.Algo) || [0]), head: (one(comp, ID.Settings) || new Uint8Array()).slice() });
        }
        const flag = (id2, d) => (get(id2) && get(id2).length ? big(get(id2)) === 1 : d);
        const can = TEXT_CODEC[codec] && !locked && packing.every(p => p.algo === 0 || p.algo === 3);
        film.subs.push({
          id, lang: l, name, codec, format: TEXT_CODEC[codec] || PICTURES[codec] || codec, text: !!can, why: can ? '' : locked ? 'encrypted' : TEXT_CODEC[codec] ? 'packed in a way this page does not know' : 'pictures, not text',
          forced: flag(ID.Forced, false) || /\bforced\b/i.test(name), sdh: flag(ID.Impaired, false) || /\b(?:sdh|cc|hearing|hoh)\b/i.test(name), first: flag(ID.Default, true), packing, setup: (get(ID.Private) || new Uint8Array()).slice(),
        });
      }
    }
    return film;
  }

  // One block: which track, when (in the file's units, from its cluster), and what is in it.
  function block(b) {
    const t = vint(b, 0);
    if (!t || t.len + 3 > b.length) return null;
    const when = (b[t.len] << 8 | b[t.len + 1]) << 16 >> 16;
    return { track: t.v, when, data: b.subarray(t.len + 3) };
  }
  async function unpack(track, data) {
    for (const p of [...track.packing].reverse()) {
      if (p.algo === 3) { const x = new Uint8Array(p.head.length + data.length); x.set(p.head); x.set(data, p.head.length); data = x; }
      else data = await inflate(data);
    }
    return data;
  }
  async function textOf(track, data) {
    const t = utf8(await unpack(track, data)).replace(/\r\n?/g, '\n');
    if (/ASS|SSA/.test(track.format)) {
      // A block is a Dialogue line without its times: ReadOrder, Layer, Style, Name, the margins, Effect, Text.
      return C.assLine(t, ['readorder', 'layer', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text']).raw;
    }
    // WebM's WebVTT has the identifier and the settings on two lines before the text.
    if (/^D_WEBVTT/.test(track.codec)) return t.split('\n').slice(2).join('\n').trim();
    return t.split('\n').map(l => l.trim()).filter(Boolean).join('\n');
  }

  async function readMatroska(file, film, id, { onProgress, stopped } = {}) {
    const track = film.subs.find(s => s.id === id), out = [], r = reader(file, 1 << 23);
    const ms = t => t * film.scale / 1e6;
    const add = async (base, b, dur) => {
      const k = block(b);
      if (!k || k.track !== id) return;
      const raw = await textOf(track, k.data.slice());
      if (raw) out.push({ start: ms(base + k.when), end: dur == null ? null : ms(base + k.when + dur), raw });
    };
    const group = async (base, data) => {
      const b = one(data, ID.Block), d = one(data, ID.BlockDuration);
      if (b) await add(base, b, d ? big(d) : null);
    };
    const index = film.cues && /mkvmerge|mkvtoolnix/i.test(film.app) ? await byIndex() : null;
    if (!index) await walk();
    // What the file leaves out: a subtitle without a length stays until the next, five seconds at most.
    out.sort((a, b) => a.start - b.start);
    return out.map((c, i) => { const nx = out[i + 1]; const end = c.end ?? Math.min(c.start + 5000, nx ? nx.start : Infinity); return { start: Math.round(c.start), end: Math.round(Math.max(end, c.start)), raw: c.raw }; });

    // The index has the place of every block of the track, to the byte.
    async function byIndex() {
      const small = reader(file, 1 << 12), h = head(await small.get(film.cues, 12), 0);
      if (!h || h.id !== ID.Cues || h.size < 0 || h.size > 64e6) return null;
      const b = (await small.get(film.cues + h.data, h.size)).slice(), places = [];
      for (const p of children(b)) {
        if (p.id !== ID.CuePoint) continue;
        for (const q of children(p.data)) if (q.id === ID.CuePositions && big(one(q.data, ID.CueTrack) || [0]) === id) {
          const rel = one(q.data, ID.CueRelative);
          if (!rel) return null;
          places.push({ cluster: film.segment + big(one(q.data, ID.CueCluster) || [0]), rel: big(rel) });
        }
      }
      if (!places.length) return null;
      const times = new Map();
      for (let i = 0; i < places.length; i++) {
        if (stopped && stopped()) return true;
        const { cluster, rel } = places[i];
        if (!times.has(cluster)) {
          const c = head(await small.get(cluster, 12), 0);
          if (!c || c.id !== ID.Cluster) return null;
          let base = null;
          for (let o = cluster + c.data, k = 0; k < 8; k++) { const e = head(await small.get(o, 12), 0); if (!e || e.size < 0) break; if (e.id === ID.Timecode) { base = big(await small.get(o + e.data, e.size)); break; } o += e.data + e.size; }
          if (base == null) return null;
          times.set(cluster, { base, data: cluster + c.data });
        }
        const c = times.get(cluster), e = head(await small.get(c.data + rel, 12), 0);
        if (!e || e.size < 0 || (e.id !== ID.BlockGroup && e.id !== ID.SimpleBlock)) return null;
        const data = (await small.get(c.data + rel + e.data, e.size)).slice();
        if (e.id === ID.BlockGroup) await group(c.base, data); else await add(c.base, data, null);
        if (onProgress && i % 100 === 0) onProgress(i / places.length);
      }
      return true;
    }

    async function walk() {
      let told = 0, base = 0, inside = 0;                    // `inside`: where the cluster ends, 0 when it does not say
      for (let pos = film.first || film.segment; pos < file.size;) {
        if (stopped && stopped()) return;
        const b = await r.get(pos, 12), h = b.length > 1 ? head(b, 0) : null;
        if (!h) break;
        if (h.id === ID.Cluster) { inside = h.size < 0 ? 0 : pos + h.data + h.size; pos += h.data; continue; }
        if (h.size < 0) { if (h.id === ID.Segment) { pos += h.data; continue; } break; }
        const from = pos + h.data;
        if (h.id === ID.Timecode) base = big(await r.get(from, h.size));
        else if (h.id === ID.BlockGroup || h.id === ID.SimpleBlock) {
          // Only as much of it as says which track it is: the pictures are passed over.
          const top = await r.get(from, Math.min(h.size, 48));
          let track = null;
          if (h.id === ID.SimpleBlock) track = (vint(top, 0) || {}).v;
          else for (let o = 0; o < top.length;) { const e = head(top, o); if (!e || e.size < 0) break; if (e.id === ID.Block) { track = (vint(top, e.data) || {}).v; break; } o = e.data + e.size; }
          if (track === id) { const data = (await r.get(from, h.size)).slice(); if (h.id === ID.BlockGroup) await group(base, data); else await add(base, data, null); }
          else if (track == null && h.id === ID.BlockGroup) await group(base, (await r.get(from, h.size)).slice());
        } else if (!TOP.has(h.id) && inside && from + h.size > inside + 16) break;    // no longer a file that makes sense
        pos = from + h.size;
        if (onProgress && pos - told > 2e7) { told = pos; onProgress(pos / file.size); }
      }
    }
  }

  /* ---------- MP4 ---------- */
  const u32 = (b, o) => (b[o] * 2 ** 24) + (b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]);
  const u16 = (b, o) => b[o] << 8 | b[o + 1];
  const u64 = (b, o) => u32(b, o) * 2 ** 32 + u32(b, o + 4);
  const four = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  function* boxes(b, from = 0, to = b.length) {
    for (let o = from; o + 8 <= to;) {
      let size = u32(b, o), data = o + 8;
      if (size === 1) { size = u64(b, o + 8); data = o + 16; } else if (size === 0) size = to - o;
      if (size < 8) return;
      yield { type: four(b, o + 4), data: b.subarray(data, Math.min(to, o + size)) };
      o += size;
    }
  }
  const box = (b, ...path) => { for (const p of path) { let hit = null; for (const x of boxes(b || new Uint8Array())) if (x.type === p) { hit = x.data; break; } if (!hit) return null; b = hit; } return b; };

  async function lookMP4(file) {
    const film = { kind: 'MP4', duration: 0, video: [], audio: [], subs: [], tables: new Map() }, r = reader(file, 1 << 12);
    let moov = null, pieces = false;
    for (let pos = 0; pos + 8 <= file.size;) {
      const b = await r.get(pos, 16);
      let size = u32(b, 0), h = 8;
      if (size === 1) { size = u64(b, 8); h = 16; } else if (size === 0) size = file.size - pos;
      const type = four(b, 4);
      if (size < h || !/^[\w \-©]{4}$/.test(type)) { if (!pos) throw new Unreadable('This is no MP4 file.'); break; }
      if (type === 'moov') { if (size > 256e6) throw new Unreadable('This MP4 file’s table of contents is too big to read.'); moov = (await reader(file, size).get(pos + h, size - h)).slice(); }
      if (type === 'moof') pieces = true;
      if (moov && !pieces && type === 'mdat') break;
      pos += size;
    }
    if (!moov) throw new Unreadable('This MP4 file does not say what is in it.');
    const mvhd = box(moov, 'mvhd'), whole = mvhd ? (mvhd[0] ? u32(mvhd, 20) : u32(mvhd, 12)) : 1000;
    if (mvhd) film.duration = (mvhd[0] ? u64(mvhd, 24) : u32(mvhd, 16)) / whole * 1000;
    for (const t of boxes(moov)) {
      if (t.type !== 'trak') continue;
      const tkhd = box(t.data, 'tkhd'), mdia = box(t.data, 'mdia'), mdhd = box(mdia, 'mdhd'), hdlr = box(mdia, 'hdlr'), stbl = box(mdia, 'minf', 'stbl'), stsd = box(stbl, 'stsd');
      if (!tkhd || !mdhd || !hdlr || !stbl || !stsd || stsd.length < 16) continue;
      const id = u32(tkhd, tkhd[0] ? 20 : 12), kind = four(hdlr, 8), codec = four(stsd, 12), scale = mdhd[0] ? u32(mdhd, 20) : u32(mdhd, 12), packed = u16(mdhd, mdhd[0] ? 32 : 20);
      const code = packed && packed !== 0x7FFF ? [10, 5, 0].map(s => String.fromCharCode((packed >> s & 31) + 0x60)).join('') : '', named = utf8(hdlr.subarray(24)).replace(/^[^\x20-\x7e]/, '').trim();
      if (kind === 'vide') film.video.push({ id, codec });
      else if (kind === 'soun') film.audio.push({ id, codec, lang: lang(code), name: '' });
      else if (['sbtl', 'text', 'subt', 'clcp'].includes(kind)) {
        const text = codec === 'tx3g' || codec === 'wvtt' || codec === 'text';
        const plain = /^(?:SubtitleHandler|TextHandler|Apple.*|Core Media.*|GPAC.*|Mainconcept.*|)$/i.test(named) ? '' : named;
        // An edit list may begin with a pause: the track starts that much later than its first sample.
        let late = 0;
        const elst = box(t.data, 'edts', 'elst');
        if (elst) for (let i = 0, o = 8; i < u32(elst, 4) && i < 4; i++) { const v1 = elst[0] === 1, dur = v1 ? u64(elst, o) : u32(elst, o), at = v1 ? (u32(elst, o + 8) === 0xFFFFFFFF ? -1 : u64(elst, o + 8)) : u32(elst, o + 4); if (at === -1 || at === 0xFFFFFFFF) late += dur / whole * 1000; else { late -= at / scale * 1000; break; } o += v1 ? 20 : 12; }
        film.subs.push({ id, lang: lang(code), name: plain, codec, format: codec === 'wvtt' ? 'WebVTT' : text ? 'timed text' : kind === 'clcp' ? 'closed captions in the picture’s track' : codec, text: text && !pieces, why: !text ? 'not text this page can read' : pieces ? 'in pieces, as when it is streamed' : '',
          forced: /forced/i.test(plain), sdh: /\b(?:sdh|cc|hearing)\b/i.test(plain), first: false });
        if (text) film.tables.set(id, { stbl, scale, late, vtt: codec === 'wvtt' });
      }
    }
    return film;
  }

  async function readMP4(file, film, id, { onProgress, stopped } = {}) {
    const t = film.tables.get(id), stts = box(t.stbl, 'stts'), stsc = box(t.stbl, 'stsc'), stsz = box(t.stbl, 'stsz'), stco = box(t.stbl, 'stco'), co64 = box(t.stbl, 'co64');
    if (!stts || !stsc || !stsz || (!stco && !co64)) throw new Unreadable('This track’s tables are missing.');
    // A table says how many entries it has, and a damaged one says anything: no more are taken than it has room for.
    const count = (b, at, first, each) => Math.min(u32(b, at) || 0, Math.max(0, Math.floor((b.length - first) / each)));
    const all = u32(stsz, 4), n = all ? Math.min(u32(stsz, 8), 1e5) : count(stsz, 8, 12, 4), size = i => all || u32(stsz, 12 + 4 * i);
    const chunks = stco ? count(stco, 4, 8, 4) : count(co64, 4, 8, 8), place = i => (stco ? u32(stco, 8 + 4 * i) : u64(co64, 8 + 8 * i));
    const runs = count(stsc, 4, 8, 12), out = [], r = reader(file, 1 << 14);
    // When each sample is on: runs of equal lengths.
    const spans = [];
    for (let k = 0, o = 8, at = 0; k < count(stts, 4, 8, 8); k++, o += 8) for (let i = 0; i < u32(stts, o) && spans.length < n; i++) { const d = u32(stts, o + 4); spans.push([at, at + d]); at += d; }
    for (let c = 0, s = 0, run = 0; c < chunks && s < n; c++) {
      while (run + 1 < runs && u32(stsc, 8 + 12 * (run + 1)) <= c + 1) run++;
      let pos = place(c);
      for (let i = 0; i < u32(stsc, 8 + 12 * run + 4) && s < n; i++, s++) {
        if (stopped && stopped()) return out;
        const len = size(s), b = len > 2 ? await r.get(pos, len) : null;
        pos += len;
        const raw = b && (t.vtt ? vttSample(b) : timedText(b));
        if (raw && spans[s]) out.push({ start: Math.round(spans[s][0] / t.scale * 1000 + t.late), end: Math.round(spans[s][1] / t.scale * 1000 + t.late), raw });
        if (onProgress && s % 200 === 0) onProgress(s / n);
      }
    }
    return out;
  }
  function timedText(b) {
    const len = u16(b, 0), t = b.subarray(2, 2 + len);
    if (!len) return '';
    const text = (t[0] === 0xFE && t[1] === 0xFF ? new TextDecoder('utf-16be').decode(t.subarray(2)) : t[0] === 0xFF && t[1] === 0xFE ? new TextDecoder('utf-16le').decode(t.subarray(2)) : utf8(t)).replace(/\r\n?/g, '\n').trim();
    // Italics over the whole text come as a style record from its first character to its last.
    const styl = text && box(b.subarray(2 + len), 'styl');
    const on = styl && u16(styl, 0) === 1 && u16(styl, 2) === 0 && u16(styl, 4) >= text.length && styl[8] & 2;
    return on ? `<i>${text}</i>` : text;
  }
  function vttSample(b) {
    const out = [];
    for (const x of boxes(b)) if (x.type === 'vttc') { const p = box(x.data, 'payl'); if (p) out.push(utf8(p)); }
    return out.join('\n').trim();
  }

  /* ---------- both ---------- */
  async function look(file) {
    const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (b.length >= 4 && u32(b, 0) === ID.EBML) return lookMatroska(file);
    if (b.length >= 8 && /^(?:ftyp|moov|mdat|free|skip|wide|pnot)$/.test(four(b, 4))) return lookMP4(file);
    throw new Unreadable('This page reads subtitles out of .mkv, .webm, .mp4, .m4v and .mov files.');
  }
  const subtitles = (file, film, id, o) => (film.kind === 'MP4' ? readMP4 : readMatroska)(file, film, id, o);
  // The track to start from: English text, all of it rather than the forced lines, and without the sound
  // descriptions where there are both.
  function best(film) {
    const g = s => (s.lang === 'en' ? 8 : !s.lang ? 2 : 0) + (s.forced ? -5 : 0) + (s.sdh ? -1 : 0) + (s.first ? 0.5 : 0);
    return film.subs.filter(s => s.text && (s.lang === 'en' || !s.lang)).sort((a, b) => g(b) - g(a))[0] || null;
  }
  // The sound and the picture in words, for what a browser may not play.
  const SOUND = { 'A_AC3': 'Dolby Digital (AC-3)', 'ac-3': 'Dolby Digital (AC-3)', 'A_EAC3': 'Dolby Digital Plus (E-AC-3)', 'ec-3': 'Dolby Digital Plus (E-AC-3)', 'A_DTS': 'DTS', 'dtsc': 'DTS', 'dtsh': 'DTS', 'A_TRUEHD': 'Dolby TrueHD' };
  const sound = film => film.audio.length ? { name: SOUND[film.audio[0].codec] || SOUND[film.audio[0].codec.split('/')[0]] || '', codec: film.audio[0].codec } : null;

  return { look, subtitles, best, langName, sound, Unreadable };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = ST_FILM;

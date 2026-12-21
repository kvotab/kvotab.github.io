/* ==========================================================================
   KARAOKE - what the page knows without a browser (karaoke-model.js)

   No window, no network: text in, values out, so that Node can test it
   (karaoke/tests/test-model.js).

     KA_MODEL.videoId(text)              the id of the YouTube video a link names
     KA_MODEL.fileId(bytes)              the id of a music file, by what is in it
     KA_MODEL.audioTags(bytes)           the song and performer a music file names
     KA_MODEL.fileTitle(name)            a file's name as a title
     KA_MODEL.guessSong(title, channel)  whose song a video is, by its title
     KA_MODEL.lyricQueries(guesses, title)   what to ask the lyrics database
     KA_MODEL.rank(answers, want)        its answers, the likeliest first
     KA_MODEL.fit(ranked, dur)           the same, once the video's length is known
     KA_MODEL.firstSung(lines)           when the first line is sung
     KA_MODEL.parseLrc(text)             timed words (LRC), or plain ones
     KA_MODEL.toLrc(song)                and back
     KA_MODEL.compile(lines, opts)       the lines as they are sung: rows
     KA_MODEL.at(rows, t)                what is sung at a moment
     KA_MODEL.song(obj)                  a song as the page keeps it, from
                                         anything (storage, a file)
     KA_MODEL.fromFile(text)             a song file, or a file of words
     KA_MODEL.toFile(song)
     KA_MODEL.wav(channels, rate)        sound in hand as a WAV file
     KA_MODEL.voicelessName(by, name)    what to call a song's music without
                                         its singer, as a file
     KA_MODEL.wikidataHits(...)          a search's answers from Wikidata

   A song is a video on YouTube (v is the video's id, eleven characters) or
   a music file opened in the page (v is 'file-' and sixteen characters
   worked out from the file's bytes: the same file is the same song).

   A song's words are lines: {t, text}. t is when the line begins, in
   seconds from the video's start, or null for a line that has no time yet;
   a timed line with no text marks where the singing stops. The database
   (LRCLIB) times lines, not words: how a line's time is shared between its
   words is worked out here, by their syllables.
   ========================================================================== */

const KA_MODEL = (() => {
  'use strict';

  const ID = /^[A-Za-z0-9_-]{11}$/;
  const FILE_ID = /^file-[0-9a-f]{16}$/;
  const isFile = (sg) => !!sg && FILE_ID.test(String(sg.v || ''));

  // ── Words compared: small letters, no accents, nothing but letters and digits ──
  function fold(s) {
    return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '')
      .replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ß/g, 'ss').replace(/ł/g, 'l').replace(/đ/g, 'd')
      .replace(/&/g, ' and ').replace(/['’‘`´]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }
  const squash = (s) => fold(s).replace(/ /g, '');

  // ── A video's id, from whatever was pasted ───────────────────────────────
  // A link to youtube.com, music.youtube.com, youtu.be or the player's own
  // address, with or without https://, alone or among other words; or the
  // eleven characters themselves.
  function idOfUrl(token) {
    let u;
    try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(token) ? token : 'https://' + token); } catch (e) { return null; }
    const host = u.hostname.toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.split('/')[1] || '';
      return ID.test(id) ? id : null;
    }
    if (!/(^|\.)youtube(-nocookie)?\.com$/.test(host)) return null;
    const v = u.searchParams.get('v');
    if (v && ID.test(v)) return v;
    const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})(?:\/|$)/);
    return m ? m[1] : null;
  }

  function videoId(text) {
    const s = String(text == null ? '' : text).trim();
    if (!s) return null;
    for (const token of s.split(/\s+/)) {
      if (!/youtu/i.test(token)) continue;
      const id = idOfUrl(token.replace(/^[<("']+|[>)"',.]+$/g, ''));
      if (id) return id;
    }
    // The id alone. Eleven letters in a row may also be a word to search
    // for: an id is taken to have a digit, a - or a _, or a capital inside.
    if (ID.test(s) && (/[0-9_-]/.test(s) || (/[a-z]/.test(s) && /[A-Z]/.test(s.slice(1))))) return s;
    return null;
  }

  // ── A music file ─────────────────────────────────────────────────────────
  // A file's id: sixty-four bits worked out from every byte and the length.
  // No secret is kept by it; it tells one file of somebody's from another.
  function fileId(bytes) {
    const n = bytes.length;
    let h1 = 0xdeadbeef ^ n, h2 = 0x41c6ce57 ^ n;
    for (let i = 0; i < n; i++) {
      const c = bytes[i];
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    const hex8 = (x) => (x >>> 0).toString(16).padStart(8, '0');
    return 'file-' + hex8(h2) + hex8(h1);
  }

  // A file's name as a title: no ending, and no number of a track before it
  // ("01 Song", "1-03 Song", "12. Song", "7 - Song"; "99 Luftballons" keeps its number).
  function fileTitle(name) {
    return tidy(String(name || '').replace(/^.*[\\/]/, '').replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/_+/g, ' ')
      .replace(/^\s*(?:(?:\d{1,2}-)?0\d{1,2}(?:\s*[.)\-–]\s*|\s+)|\d{1,2}-\d{1,3}(?:\s*[.)\-–]\s*|\s+)|\d{1,3}(?:[.)]\s+|\s+[\-–]\s+))(?=\S)/, ''));
  }

  // What a music file says of itself: {title, artist}, either of them ''
  // where the file names none. Read: ID3v2 (MP3), the atoms of an MP4 (M4A),
  // and the comments of FLAC and Ogg files. Nothing else of a file is read
  // here, and nothing of it is trusted to be as its lengths say.
  function audioTags(bytes) {
    const out = { title: '', artist: '' };
    const n = bytes.length;
    const utf8 = (a, b) => { try { return new TextDecoder('utf-8').decode(bytes.subarray(a, b)); } catch (e) { return ''; } };
    const latin = (a, b) => { let s = ''; for (let i = a; i < b; i++) s += String.fromCharCode(bytes[i]); return s; };
    const utf16 = (a, b, little) => {
      let s = '';
      for (let i = a; i + 1 < b; i += 2) s += String.fromCharCode(little ? bytes[i] | (bytes[i + 1] << 8) : (bytes[i] << 8) | bytes[i + 1]);
      return s;
    };
    const clean = (s) => text(String(s || '').split('\u0000')[0], 200);
    const be32 = (i) => ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
    const le32 = (i) => (bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24)) >>> 0;
    const tag4 = (i) => latin(i, i + 4);
    // key=value comments, as FLAC and Ogg write them
    const comments = (at, end) => {
      if (at + 4 > end) return;
      at += 4 + le32(at);                      // who wrote the file
      if (at + 4 > end) return;
      let count = Math.min(le32(at), 500);
      at += 4;
      while (count-- > 0 && at + 4 <= end) {
        const len = le32(at);
        at += 4;
        if (len > end - at) return;
        if (len < 2000) {
          const kv = utf8(at, at + len);
          const eq = kv.indexOf('=');
          const key = eq > 0 ? kv.slice(0, eq).toUpperCase() : '';
          if (key === 'TITLE' && !out.title) out.title = clean(kv.slice(eq + 1));
          if (key === 'ARTIST' && !out.artist) out.artist = clean(kv.slice(eq + 1));
        }
        at += len;
      }
    };
    if (n > 10 && latin(0, 3) === 'ID3') {
      const ver = bytes[3];
      const size = ((bytes[6] & 127) << 21) | ((bytes[7] & 127) << 14) | ((bytes[8] & 127) << 7) | (bytes[9] & 127);
      const end = Math.min(n, 10 + size);
      let at = 10;
      const head = ver === 2 ? 6 : 10;
      for (let guard = 0; guard < 400 && at + head <= end; guard++) {
        const id = latin(at, at + (ver === 2 ? 3 : 4));
        if (!/^[A-Z0-9]+$/.test(id)) break;
        const len = ver === 2 ? (bytes[at + 3] << 16) | (bytes[at + 4] << 8) | bytes[at + 5]
          : ver === 4 ? ((bytes[at + 4] & 127) << 21) | ((bytes[at + 5] & 127) << 14) | ((bytes[at + 6] & 127) << 7) | (bytes[at + 7] & 127)
            : be32(at + 4);
        const a = at + head, b = a + len;
        if (len <= 0 || b > end) break;
        if (id === 'TIT2' || id === 'TT2' || id === 'TPE1' || id === 'TP1') {
          const enc = bytes[a];
          let s;
          if (enc === 1) {
            const little = bytes[a + 1] === 0xff && bytes[a + 2] === 0xfe;
            const marked = little || (bytes[a + 1] === 0xfe && bytes[a + 2] === 0xff);
            s = utf16(a + (marked ? 3 : 1), b, little || !marked);
          } else if (enc === 2) s = utf16(a + 1, b, false);
          else if (enc === 3) s = utf8(a + 1, b);
          else s = latin(a + 1, b);
          if (id === 'TIT2' || id === 'TT2') out.title = clean(s); else out.artist = clean(s.split('/')[0]);
        }
        at = b;
      }
      return out;
    }
    if (n > 42 && latin(0, 4) === 'fLaC') {
      let at = 4;
      for (let guard = 0; guard < 64 && at + 4 <= n; guard++) {
        const last = bytes[at] & 128, kind = bytes[at] & 127;
        const len = (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3];
        if (kind === 4) { comments(at + 4, Math.min(n, at + 4 + len)); break; }
        at += 4 + len;
        if (last) break;
      }
      return out;
    }
    if (n > 60 && latin(0, 4) === 'OggS') {
      const end = Math.min(n, 200000);
      for (let i = 28; i + 8 < end; i++) {
        if (bytes[i] === 3 && latin(i + 1, i + 7) === 'vorbis') { comments(i + 7, end); break; }
        if (bytes[i] === 79 && latin(i, i + 8) === 'OpusTags') { comments(i + 8, end); break; }
      }
      return out;
    }
    if (n > 16 && tag4(4) === 'ftyp') {
      // moov > udta > meta > ilst > ©nam, ©ART > data
      const walk = (a, b, path) => {
        let at = a;
        for (let guard = 0; guard < 4000 && at + 8 <= b; guard++) {
          let len = be32(at);
          const name = tag4(at + 4);
          let headLen = 8;
          if (len === 1) { if (at + 16 > b || be32(at + 8) !== 0) return; len = be32(at + 12); headLen = 16; }       // a length of 64 bits, the upper half nought
          else if (len === 0) len = b - at;
          if (len < headLen || at + len > b) return;
          const want = path[0];
          if (name === want) {
            const inner = at + headLen + (name === 'meta' ? 4 : 0);
            if (path.length > 1) walk(inner, at + len, path.slice(1));
            return;
          }
          if (!want) {                      // inside ilst
            if ((name === '\u00a9nam' || name === '\u00a9ART') && at + headLen + 16 <= at + len && tag4(at + headLen + 4) === 'data') {
              const d = at + headLen, dlen = be32(d);
              if (dlen >= 16 && d + dlen <= at + len) {
                const s = clean(utf8(d + 16, d + dlen));
                if (name === '\u00a9nam') out.title = s; else out.artist = s;
              }
            }
          }
          at += len;
        }
      };
      walk(0, n, ['moov', 'udta', 'meta', 'ilst', '']);
      return out;
    }
    return out;
  }

  // ── Whose song a video is ────────────────────────────────────────────────
  // What a video's title says beside the song: left out when the words are
  // looked for.
  const JUNK = new RegExp('\\b(?:official|offici[ae]l[lt]?|video|videoclip|clip|audio|lyrics?|letra|paroles|songtext|hd|hq|4k|8k|uhd|'
    + 'remaster(?:ed)?|karaoke|instrumental|backing track|sing[- ]?along|version|visuali[sz]er|mv|explicit|clean|full song|'
    + 'med text|musikvideo|music|live|performance|premiere|original|radio edit|edit|remix|restored|stereo|mono|'
    + 'from|ur filmen|soundtrack|ost|eurovision|melodifestivalen|\\d{4})\\b', 'i');
  const VOICELESS = /\b(?:karaoke|instrumental|backing track|minus one|sing[- ]?along|no vocals?|off vocal|utan sång)\b/i;

  const tidy = (s) => String(s || '').replace(/\s+/g, ' ').replace(/^[\s"'“”«»‘’\-–—|:,.]+|[\s"'“”«»‘’\-–—|:,]+$/g, '').trim();

  function stripJunk(title) {
    let s = String(title || '');
    // (Official Video), [HD], (feat. Somebody): gone; (I Can't Get No) stays
    s = s.replace(/[([{（【]([^)\]}）】]*)[)\]}）】]/g, (m, inner) => (JUNK.test(inner) || /^\s*(?:feat|ft|featuring|with|med)\b/i.test(inner) ? ' ' : m));
    for (let i = 0; i < 4; i++) {
      s = s.replace(/[\s\-–—|:,]+(?:official\s+)?(?:music\s+|lyric\s+)?(?:video|audio|lyrics?|hd|hq|4k|karaoke(?:\s+version)?|instrumental|musikvideo)\s*$/i, '');
    }
    return s.replace(/\s+/g, ' ').trim();
  }
  const noFeat = (s) => String(s || '').replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.*$/i, '');

  // The channel's name as a performer's: "ABBA - Topic", "AbbaVEVO", "Queen Official".
  function channelName(author) {
    return tidy(String(author || '').replace(/\s+-\s+Topic$/i, '').replace(/VEVO$/i, '')
      .replace(/\b(?:official|music|channel|records|tv)\b/ig, ' '));
  }
  function sameName(a, b) {
    const x = squash(a), y = squash(b);
    if (x.length < 3 || y.length < 3) return x === y && x.length > 0;
    return x === y || x.includes(y) || y.includes(x);
  }

  // The likeliest {artist, track} first. A title is "Artist - Song" more
  // often than the other way round; the channel settles it when it is the
  // performer's own.
  function guessSong(title, author) {
    const out = [];
    const add = (artist, track) => {
      artist = tidy(noFeat(artist));
      track = tidy(noFeat(track));
      if (!track) return;
      if (!out.some((o) => fold(o.artist) === fold(artist) && fold(o.track) === fold(track))) out.push({ artist, track });
    };
    const chan = channelName(author);
    const s = stripJunk(title);
    if (/\s-\s+Topic$/i.test(String(author || ''))) add(chan, s);          // a track from YouTube Music: the title is the song's
    const parts = s.split(/\s+-\s+|\s*[–—]\s*|\s+\|\s+|\s*\/\/\s*/).map(tidy).filter(Boolean);
    if (parts.length >= 2) {
      const [a, b] = parts;
      if (chan && sameName(chan, a)) add(a, b);
      else if (chan && sameName(chan, b)) add(b, a);
      else { add(a, b); add(b, a); }
    } else {
      const quoted = s.match(/^(.+?)\s*[“"«]([^”"»]+)[”"»]/);
      if (quoted) add(quoted[1], quoted[2]);
      const by = s.match(/^(.+?)\s+by\s+(.+)$/i);
      if (by) add(by[2], by[1]);
      if (chan) add(chan, s);
    }
    add('', parts.length ? parts.join(' ') : s);
    return out;
  }

  // What to ask the lyrics database, in order, until an answer is good.
  function lyricQueries(guesses, title) {
    const out = [];
    const add = (q) => { const k = JSON.stringify(q); if (!out.some((o) => JSON.stringify(o) === k)) out.push(q); };
    const named = guesses.filter((g) => g.artist && g.track);
    if (named[0]) {
      add({ track_name: named[0].track, artist_name: named[0].artist });
      add({ q: named[0].artist + ' ' + named[0].track });
    }
    if (named[1]) add({ track_name: named[1].track, artist_name: named[1].artist });
    const plain = guesses.find((g) => !g.artist);
    const rest = plain ? plain.track : stripJunk(title);
    if (rest) add({ q: rest });
    return out.slice(0, 4);
  }

  // How alike two names are: 1 the same; 0.8 where the one is the other with
  // more words around it ("Morning Train" in "Morning Train Live": whole
  // words, so "Rain" is not in "Train"); or else the share of their words
  // that both have.
  function likeness(a, b) {
    const x = fold(a), y = fold(b);
    if (!x || !y) return 0;
    if (x === y) return 1;
    if (x.length >= 3 && y.length >= 3 && ((' ' + x + ' ').includes(' ' + y + ' ') || (' ' + y + ' ').includes(' ' + x + ' '))) return 0.8;
    const A = new Set(x.split(' ')), B = new Set(y.split(' '));
    let both = 0;
    for (const w of A) if (B.has(w)) both++;
    return both / (A.size + B.size - both);
  }

  // The database's answers, the likeliest first. want: {track, artist, dur}.
  // Timed words before plain ones; then the song's name, who sings it, and
  // a length near the video's (a recording of another length has other times).
  // An answer says of itself whether it is the song (fits; good where its
  // words are timed too): only such an answer is taken unasked. Where the
  // performer is known, its name and the performer both have to be like
  // what is wanted. Where nothing says which part of what the song is called
  // is the performer (a music file with no tags, a video called by the
  // song's name alone), two things are asked: how much of what the song is
  // called the answer names, its performer and its name together (name),
  // and how much of the answer's own name is in what the song is called
  // (who). It is the song where it names three quarters of that or more and
  // half of its own name or more is there: "Larks Morning Train" is Morning
  // Train by The Larks, not their Evening Bus, and "Spoken Train" is
  // nobody's Train to the Sea. Or where its performer and its name are both
  // there whole and are half of it or more: a video called by more words
  // than the song's. An answer judged so, with no performer to go by, says
  // so (blind).
  // How near a recording's length is to the video's, in seconds, and what that is worth.
  function lengthOff(recording, video) {
    return video > 0 && recording > 0 ? Math.abs(recording - video) : null;
  }
  function lengthWorth(off) {
    return off === null ? 0 : off <= 2 ? 25 : off <= 5 ? 18 : off <= 10 ? 8 : off <= 30 ? 0 : -15;
  }

  function rank(answers, want) {
    const w = want || {};
    const noBrackets = (s) => String(s || '').replace(/[([][^)\]]*[)\]]/g, ' ');
    const words = (s) => [...new Set(fold(s).split(' ').filter(Boolean))];
    const out = [];
    const seen = new Set();
    for (const r of answers || []) {
      if (!r || typeof r !== 'object' || seen.has(r.id)) continue;
      seen.add(r.id);
      const timed = typeof r.syncedLyrics === 'string' && /\[\d+:\d/.test(r.syncedLyrics);
      const plain = typeof r.plainLyrics === 'string' && r.plainLyrics.trim().length > 0;
      if (!timed && !plain) continue;
      let name, who, sure = null;
      if (w.artist) {
        name = Math.max(likeness(r.trackName, w.track), likeness(noBrackets(r.trackName), noBrackets(w.track)));
        who = likeness(r.artistName, w.artist);
      } else {
        const need = words(noBrackets(w.track));
        const wanted = new Set(need);
        const have = new Set(words(r.artistName + ' ' + r.trackName));
        const own = words(noBrackets(r.trackName)).length ? words(noBrackets(r.trackName)) : words(r.trackName);
        const by = words(r.artistName);
        name = need.length ? need.filter((x) => have.has(x)).length / need.length : 0;
        who = own.length ? own.filter((x) => wanted.has(x)).length / own.length : 0;
        const whole = who === 1 && by.length > 0 && by.every((x) => wanted.has(x));
        sure = (name >= 0.75 && who >= 0.5) || (name >= 0.5 && whole);
      }
      const off = lengthOff(Number(r.duration) || 0, Number(w.dur) || 0);
      out.push({
        id: r.id, track: String(r.trackName || ''), artist: String(r.artistName || ''), album: String(r.albumName || ''),
        dur: Number(r.duration) || 0, timed, name, who, off, blind: sure !== null,
        score: (timed ? 50 : 10) + 30 * name + 20 * who + lengthWorth(off),
        good: timed && (sure === null ? name >= 0.6 && who >= 0.4 : sure),
        fits: sure === null ? name >= 0.5 && who >= 0.3 : sure,
        text: timed ? r.syncedLyrics : r.plainLyrics,
      });
    }
    return out.sort((a, b) => b.score - a.score);
  }

  // Answers ranked before the video's length was known (a video that waits
  // for a press tells none), ranked again with it. Nothing else of them changes.
  function fit(ranked, dur) {
    return (ranked || []).map((r) => {
      const off = lengthOff(r.dur, Number(dur) || 0);
      return Object.assign({}, r, { off, score: r.score - lengthWorth(r.off === undefined ? null : r.off) + lengthWorth(off) });
    }).sort((a, b) => b.score - a.score);
  }

  // ── Times as text ────────────────────────────────────────────────────────
  const two = (n) => String(n).padStart(2, '0');
  function clock(s) {                       // 3:07
    s = Math.max(0, Math.floor(Number(s) || 0));
    return Math.floor(s / 60) + ':' + two(s % 60);
  }
  function stamp(s) {                       // 03:07.25, as LRC writes it
    const c = Math.max(0, Math.round((Number(s) || 0) * 100));
    return two(Math.floor(c / 6000)) + ':' + two(Math.floor(c / 100) % 60) + '.' + two(c % 100);
  }
  function shortStamp(s) {                  // 3:07.25, for a field
    const c = Math.max(0, Math.round((Number(s) || 0) * 100));
    return Math.floor(c / 6000) + ':' + two(Math.floor(c / 100) % 60) + '.' + two(c % 100);
  }
  // A time as typed: 1:23.45, 1:23,45, 83.4 or 83. null for anything else.
  function parseTime(text) {
    const s = String(text == null ? '' : text).trim().replace(',', '.');
    let m = s.match(/^(\d{1,3}):(\d{1,2})(?:\.(\d{1,3}))?$/);
    if (m) {
      if (Number(m[2]) > 59) return null;
      return Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number('0.' + m[3]) : 0);
    }
    m = s.match(/^\d{1,5}(?:\.\d{1,3})?$/);
    return m ? Number(s) : null;
  }

  // ── LRC: timed words as text ─────────────────────────────────────────────
  const cleanText = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  function parseLrc(text) {
    const meta = {};
    const timed = [], plain = [];
    for (const raw of String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n')) {
      let s = raw;
      const times = [];
      for (;;) {
        const m = s.match(/^\s*\[(\d{1,3}):(\d{1,2})(?:[.:,](\d{1,3}))?\]/);
        if (!m) break;
        times.push(Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number('0.' + m[3]) : 0));
        s = s.slice(m[0].length);
      }
      if (!times.length) {
        const tag = s.match(/^\s*\[([a-z#]+):(.*)\]\s*$/i);
        if (tag) { meta[tag[1].toLowerCase()] = tag[2].trim(); continue; }
        const t = cleanText(s);
        if (t) plain.push({ t: null, text: t });
        continue;
      }
      // times inside a line (<00:12.30>) time its words: a line's own time is all that is kept
      const words = cleanText(s.replace(/<\d{1,3}:\d{1,2}(?:[.:,]\d{1,3})?>/g, ' '));
      for (const t of times) timed.push({ t, text: words });
    }
    if (!timed.length) return { lines: plain, meta, timed: false };
    const shift = Number(meta.offset);       // [offset:+500]: the words half a second sooner
    if (Number.isFinite(shift) && shift) for (const l of timed) l.t = Math.max(0, l.t - shift / 1000);
    timed.forEach((l, i) => { l.n = i; });
    timed.sort((a, b) => a.t - b.t || a.n - b.n);
    for (const l of timed) { l.t = Math.round(l.t * 100) / 100; delete l.n; }
    return { lines: timed, meta, timed: true };
  }

  function toLrc(song) {
    const out = [];
    if (song.name) out.push('[ti:' + song.name + ']');
    if (song.artist) out.push('[ar:' + song.artist + ']');
    if (song.dur > 0) out.push('[length:' + clock(song.dur) + ']');
    for (const l of song.lines || []) {
      out.push(typeof l.t === 'number' ? '[' + stamp(l.t) + ']' + (l.text ? ' ' + l.text : '') : l.text);
    }
    return out.join('\n') + '\n';
  }

  // ── How a line is sung ───────────────────────────────────────────────────
  // Syllables, roughly: runs of vowels. Good enough to share a line's time
  // between its words, in English and in Swedish.
  function syllables(word) {
    const w = squash(word);
    if (!w) return 0;
    const east = w.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu);
    if (east) return east.length;
    const runs = w.match(/[aeiouy]+/g);
    return runs ? runs.length : Math.max(1, Math.round(w.length / 2));
  }
  function syllablesOf(text) {
    let n = 0;
    for (const w of String(text || '').split(/\s+/)) n += syllables(w);
    return Math.max(1, n);
  }
  // A line's words, each with the part of the line's time it is sung in
  // (a to e, of 0 to 1): a breath after a comma, a longer one after a stop.
  function wordsOf(text) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const sung = words.map((w) => Math.max(0.6, syllables(w)) + 0.25);
    const rest = words.map((w, i) => (i === words.length - 1 ? 0 : /[.!?;:…]["”’)]*$/.test(w) ? 0.7 : /[,–—]["”’)]*$/.test(w) ? 0.4 : 0));
    const total = sung.reduce((a, b) => a + b, 0) + rest.reduce((a, b) => a + b, 0) || 1;
    let at = 0;
    return words.map((w, i) => {
      const a = at / total;
      at += sung[i];
      const e = at / total;
      at += rest[i];
      return { text: w, a, e };
    });
  }

  const median = (xs) => { const s = xs.slice().sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };

  const COUNT_GAP = 5;      // a silence this long before a line: it is counted in
  const COUNT_SECS = 3;     // over this many seconds
  const BREAK_GAP = 9;      // a silence this long is shown as a break in the song
  const LEAD = 3;           // a line is shown this long before it begins, at the most

  // The lines as rows to sing: those with a time, in order of time. A row
  // of kind 'line' has when it begins (t0), when its last word has been sung
  // (t1) and its words; a row of kind 'break' is a silence long enough to
  // show. opts.shift moves every time; opts.dur is the video's length.
  function compile(lines, opts) {
    const shift = Number(opts && opts.shift) || 0;
    const dur = Number(opts && opts.dur) || 0;
    const timed = [];
    (lines || []).forEach((l, i) => {
      if (l && typeof l.t === 'number' && Number.isFinite(l.t)) timed.push({ i, t: Math.max(0, l.t + shift), text: cleanText(l.text) });
    });
    timed.sort((a, b) => a.t - b.t || a.i - b.i);
    // seconds a syllable in this song: from the lines that the next follows closely
    const per = [];
    for (let k = 0; k + 1 < timed.length; k++) {
      if (!timed[k].text) continue;
      const r = (timed[k + 1].t - timed[k].t) / syllablesOf(timed[k].text);
      if (r >= 0.12 && r <= 0.9) per.push(r);
    }
    const sps = per.length >= 3 ? median(per) : 0.36;
    const rows = [];
    let end = 0;
    for (let k = 0; k < timed.length; k++) {
      const a = timed[k];
      if (!a.text) continue;
      const next = k + 1 < timed.length ? timed[k + 1].t : (dur > a.t ? dur : Infinity);
      const room = next - a.t;
      const need = Math.max(1, syllablesOf(a.text) * sps);
      let t1;
      if (!Number.isFinite(room)) t1 = a.t + need * 1.25;
      else if (room > need * 1.6 + 1) t1 = a.t + need * 1.25;                    // a pause after the line: it is not sung all the way to the next
      else t1 = a.t + Math.max(Math.min(room, 0.3), room - Math.min(0.35, room * 0.12));
      const gap = a.t - end;
      if (rows.length && gap >= BREAK_GAP) rows.push({ kind: 'break', i: -1, t0: end + 1, t1: a.t - LEAD, text: '', words: [], gap: 0, count: false });
      rows.push({ kind: 'line', i: a.i, t0: a.t, t1, text: a.text, words: wordsOf(a.text), gap, count: gap >= COUNT_GAP });
      end = t1;
    }
    return rows;
  }

  // What is sung at time t. focus is the row to look at: the one being
  // sung, or the next one once it is near. state says which: 'up' (not yet
  // begun; count is 3, 2, 1 where it is counted in), 'now' (frac of it sung,
  // word and wfrac the word and how much of it), 'done', or 'break'.
  function at(rows, t) {
    const none = { focus: -1, state: 'none', frac: 0, word: -1, wfrac: 0, count: 0 };
    if (!rows || !rows.length) return none;
    let lo = 0, hi = rows.length - 1, i = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid].t0 <= t) { i = mid; lo = mid + 1; } else hi = mid - 1;
    }
    const cur = i >= 0 ? rows[i] : null;
    const nxt = rows[i + 1] || null;
    let f = i;
    if (!cur) f = 0;
    else if (nxt && t >= cur.t1) {
      const free = Math.max(0, nxt.t0 - cur.t1);
      const lead = cur.kind === 'break' ? free : Math.min(LEAD, free * 0.6);
      if (t >= nxt.t0 - lead) f = i + 1;
    }
    const row = rows[f];
    if (row.kind === 'break') {
      const span = Math.max(0.01, row.t1 - row.t0);
      return { focus: f, state: 'break', frac: Math.min(1, Math.max(0, (t - row.t0) / span)), word: -1, wfrac: 0, count: 0 };
    }
    if (t < row.t0) {
      const left = row.t0 - t;
      return { focus: f, state: 'up', frac: 0, word: -1, wfrac: 0, count: row.count && left <= COUNT_SECS ? Math.max(1, Math.ceil(left)) : 0 };
    }
    if (t >= row.t1) return { focus: f, state: 'done', frac: 1, word: row.words.length, wfrac: 0, count: 0 };
    const frac = (t - row.t0) / Math.max(0.01, row.t1 - row.t0);
    let word = 0;
    while (word + 1 < row.words.length && row.words[word + 1].a <= frac) word++;
    const w = row.words[word];
    const wfrac = w ? Math.min(1, Math.max(0, (frac - w.a) / Math.max(1e-6, w.e - w.a))) : 0;
    return { focus: f, state: 'now', frac, word, wfrac, count: 0 };
  }

  // ── A song, as the page keeps it ─────────────────────────────────────────
  const text = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);
  const num = (v, lo, hi, or) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : or; };

  function linesOf(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const l of list.slice(0, 2000)) {
      if (!l || typeof l !== 'object') continue;
      const t = l.t === null || l.t === undefined || l.t === '' ? null : Number(l.t);
      out.push({ t: t !== null && Number.isFinite(t) ? Math.round(Math.min(86400, Math.max(0, t)) * 100) / 100 : null, text: text(l.text, 300) });
    }
    return out;
  }

  // When the first line is sung: the time of the first line that has both a
  // time and words, or null where no line has.
  function firstSung(lines) {
    let first = null;
    for (const l of lines || []) {
      if (l && typeof l.t === 'number' && Number.isFinite(l.t) && String(l.text || '').trim() && (first === null || l.t < first)) first = l.t;
    }
    return first;
  }

  // Whatever is handed in (kept storage, a file somebody made) becomes a
  // song with every field of the right kind, or null without a video's id
  // or a music file's. A music file's song has, beside what a video's has:
  // file {name, size} (the file as it was opened), voice ('' while nobody
  // has told the singer from the music, 'split' where the page has, 'file'
  // where a second file is the song without the singer), pair {name, lag}
  // (that second file, and by how many samples it begins later than the
  // first), model (which model told the singer from the music: 'spleeter'
  // or 'demucs', and '' where none has) and singer (0 to 100: how much of
  // the singer is heard).
  function song(o) {
    if (!o || typeof o !== 'object') return null;
    const file = FILE_ID.test(String(o.v || ''));
    if (!file && !ID.test(String(o.v || ''))) return null;
    const alt = !file && o.alt && typeof o.alt === 'object' && ID.test(String(o.alt.v || '')) && o.alt.v !== o.v
      ? { v: String(o.alt.v), title: text(o.alt.title, 200), shift: num(o.alt.shift, -600, 600, 0) } : null;
    const src = o.src && typeof o.src === 'object'
      ? { from: text(o.src.from, 20), id: num(o.src.id, 0, 1e12, 0), track: text(o.src.track, 200), artist: text(o.src.artist, 200),
        dur: num(o.src.dur, 0, 86400, 0), chosen: o.src.chosen === true }     // the recording's length; chosen: by somebody, not by the page
      : null;
    const orig = Array.isArray(o.orig) ? linesOf(o.orig) : null;
    const out = {
      v: String(o.v), title: text(o.title, 200), by: text(o.by, 200),
      name: text(o.name, 200), artist: text(o.artist, 200),
      dur: num(o.dur, 0, 86400, 0), shift: num(o.shift, -600, 600, 0),
      lines: linesOf(o.lines), orig: orig && orig.length ? orig : null, src,
      alt, useAlt: !!(alt && o.useAlt), at: num(o.at, 0, 1e15, 0),
    };
    if (file) {
      const f = o.file && typeof o.file === 'object' ? o.file : {};
      out.file = { name: text(f.name, 200), size: Math.round(num(f.size, 0, 1e12, 0)) };
      out.voice = o.voice === 'split' || o.voice === 'file' ? o.voice : '';
      out.model = out.voice === 'split' ? (o.model === 'demucs' ? 'demucs' : 'spleeter') : '';
      out.pair = out.voice === 'file' && o.pair && typeof o.pair === 'object' ? { name: text(o.pair.name, 200), lag: Math.round(num(o.pair.lag, -441000, 441000, 0)) } : null;
      if (out.voice === 'file' && !out.pair) out.voice = '';
      out.singer = Math.round(num(o.singer, 0, 100, 100));
    }
    return out;
  }

  // What this page's first version kept: {timeShift, videoId, lyricRows: [{t, text}]}.
  function fromOld(o) {
    if (!o || typeof o !== 'object' || !Array.isArray(o.lyricRows)) return null;
    return song({
      v: String(o.videoId || '').trim(), shift: o.timeShift,
      lines: o.lyricRows.map((r) => ({ t: r && r.t, text: String((r && r.text) || '').replace(/\s*\n\s*/g, ' / ') })),
      src: { from: 'own' },
    });
  }

  // A file opened: a song of this page ({kind: 'song'}), or words alone,
  // LRC or plain ({kind: 'words'}); null for a file with neither.
  function fromFile(str) {
    const s = String(str == null ? '' : str).replace(/^\uFEFF/, '');
    if (/^\s*\{/.test(s)) {
      let o = null;
      try { o = JSON.parse(s); } catch (e) { return null; }
      if (o && Array.isArray(o.lyricRows)) { const sg = fromOld(o); return sg ? { kind: 'song', song: sg } : null; }
      if (o && o.kvotKaraoke && o.song) { const sg = song(o.song); return sg ? { kind: 'song', song: sg } : null; }
      return null;
    }
    const p = parseLrc(s);
    return p.lines.length ? { kind: 'words', lines: linesOf(p.lines), timed: p.timed, meta: p.meta } : null;
  }

  function toFile(sg) {
    const s = song(sg);
    const o = { v: s.v, title: s.title, by: s.by, name: s.name, artist: s.artist, dur: s.dur, shift: s.shift, alt: s.alt, src: s.src, lines: s.lines };
    // a music file's song: the words and the file's name. The music is not in it, nor the singer's voice told from it.
    if (s.file) { delete o.alt; o.file = s.file; }
    return JSON.stringify({ kvotKaraoke: 2, song: o }, null, 1) + '\n';
  }

  // ── Sound as a file ──────────────────────────────────────────────────────
  // Sound in hand as a WAV file: 16 bits a sample, the channels side by side,
  // as every player reads it. channels: for each, its samples, from -1 to 1.
  // Gives the file in pieces to make a Blob of, the 44 bytes of its head
  // first, so that a long song is no single block of memory. A sample is the
  // nearest of a file's 65,536 steps (a browser reads a step back as the step
  // / 32768, so what came from such a file goes back into one unchanged), and
  // what is louder than a file can say is as loud as it can say.
  const WAV_PIECE = 1 << 18;      // frames in a piece: a megabyte of a song in two channels
  function wav(channels, rate) {
    const ch = channels.length;
    const n = ch ? Math.min(...channels.map((c) => c.length)) : 0;
    const bytes = n * ch * 2;
    const head = new DataView(new ArrayBuffer(44));
    const word = (at, w) => { for (let i = 0; i < 4; i++) head.setUint8(at + i, w.charCodeAt(i)); };
    word(0, 'RIFF'); head.setUint32(4, 36 + bytes, true); word(8, 'WAVE');
    word(12, 'fmt '); head.setUint32(16, 16, true);
    head.setUint16(20, 1, true);                   // samples as whole numbers (PCM)
    head.setUint16(22, ch, true);
    head.setUint32(24, rate, true);
    head.setUint32(28, rate * ch * 2, true);       // bytes a second
    head.setUint16(32, ch * 2, true);              // bytes a frame
    head.setUint16(34, 16, true);
    word(36, 'data'); head.setUint32(40, bytes, true);
    const parts = [head.buffer];
    for (let from = 0; from < n; from += WAV_PIECE) {
      const m = Math.min(WAV_PIECE, n - from);
      const piece = new DataView(new ArrayBuffer(m * ch * 2));
      for (let c = 0; c < ch; c++) {
        const src = channels[c];
        for (let i = 0, at = c * 2; i < m; i++, at += ch * 2) {
          const v = Math.round(src[from + i] * 32768);
          piece.setInt16(at, v > 32767 ? 32767 : v < -32768 ? -32768 : v, true);      // no number at all is silence
        }
      }
      parts.push(piece.buffer);
    }
    return parts;
  }

  // What to call the file of a song's music without its singer: "Performer -
  // Song (instrumental).wav", or "Song (instrumental).wav" where nobody is
  // named. The name is the song's as a person reads it, and as this page
  // reads it back when the file is opened here: the word in brackets is
  // dropped, as a video's "(Official Video)" is, and the words are looked up
  // by the rest. Nothing is in it that a file's name cannot hold, and no
  // part of it begins with a full stop.
  function voicelessName(artist, name) {
    const clean = (x) => String(x == null ? '' : x).replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+/, '').trim();
    const base = [...[clean(artist), clean(name)].filter(Boolean).join(' - ')].slice(0, 120).join('').trim();
    return (base || 'karaoke') + ' (instrumental).wav';
  }

  // ── A search's answers from Wikidata ─────────────────────────────────────
  // order: the ids as the search gave them. entities: what wbgetentities
  // answered for them. A hit is an entry with a video on YouTube (P1651) and
  // a performer (P175): {q, v, name, by: [ids of performers], year, note,
  // links}. links is in how many of Wikipedia's languages (and its sister
  // sites) the entry has a page: how well known the song is, more or less.
  // The best known come first; the search's own order settles the rest.
  function wikidataHits(order, entities) {
    const out = [];
    const seen = new Set();
    const label = (e, key) => { const l = e[key] || {}; const pick = l.en || l.mul || l.sv || Object.values(l)[0]; return pick && pick.value ? String(pick.value) : ''; };
    for (const q of order || []) {
      const e = entities && entities[q];
      if (!e || !e.claims) continue;
      const vids = (e.claims.P1651 || []).filter((c) => c.rank !== 'deprecated' && c.mainsnak && c.mainsnak.datavalue)
        .sort((a, b) => (b.rank === 'preferred') - (a.rank === 'preferred'))
        .map((c) => String(c.mainsnak.datavalue.value)).filter((v) => ID.test(v));
      if (!vids.length || seen.has(vids[0])) continue;
      seen.add(vids[0]);
      const by = (e.claims.P175 || []).map((c) => c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value && c.mainsnak.datavalue.value.id).filter(Boolean);
      let year = 0;
      for (const c of e.claims.P577 || []) {
        const m = c.mainsnak && c.mainsnak.datavalue && String(c.mainsnak.datavalue.value.time || '').match(/^\+(\d{4})/);
        if (m && (!year || Number(m[1]) < year)) year = Number(m[1]);
      }
      out.push({ q, v: vids[0], name: text(label(e, 'labels'), 200), by: by.slice(0, 4), year, note: text(label(e, 'descriptions'), 200),
        links: e.sitelinks && typeof e.sitelinks === 'object' ? Object.keys(e.sitelinks).length : 0 });
    }
    out.forEach((h, i) => { h.n = i; });
    out.sort((a, b) => b.links - a.links || a.n - b.n);
    out.forEach((h) => { delete h.n; });
    return out;
  }
  function wikidataNames(entities) {
    const out = {};
    for (const q of Object.keys(entities || {})) {
      const l = (entities[q] && entities[q].labels) || {};
      const pick = l.en || l.mul || l.sv || Object.values(l)[0];
      if (pick && pick.value) out[q] = text(pick.value, 120);
    }
    return out;
  }

  return {
    ID, FILE_ID, isFile, fileId, fileTitle, audioTags, fold, videoId, stripJunk, channelName, guessSong, lyricQueries, likeness, rank, fit, firstSung, VOICELESS,
    clock, stamp, shortStamp, parseTime, parseLrc, toLrc,
    syllables, syllablesOf, wordsOf, compile, at, COUNT_SECS, LEAD,
    song, linesOf, fromOld, fromFile, toFile, wav, voicelessName, wikidataHits, wikidataNames,
  };
})();

if (typeof module !== 'undefined') module.exports = KA_MODEL;

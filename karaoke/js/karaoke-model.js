/* ==========================================================================
   KARAOKE - what the page knows without a browser (karaoke-model.js)

   No window, no network: text in, values out, so that Node can test it
   (karaoke/tests/test-model.js).

     KA_MODEL.videoId(text)              the id of the YouTube video a link names
     KA_MODEL.fileId(bytes)              the id of a music file, by what is in it
     KA_MODEL.audioTags(bytes)           the song and performer a music file names
     KA_MODEL.fileTitle(name)            a file's name as a title
     KA_MODEL.guessSong(title, channel)  whose song a video is, by its title
     KA_MODEL.songName(name)             a song's name without a bracket that
                                         only says it again
     KA_MODEL.lyricQueries(guesses, title)   what to ask the lyrics database
     KA_MODEL.rank(answers, want)        its answers, the likeliest first
     KA_MODEL.fit(ranked, dur)           the same, once the video's length is known
     KA_MODEL.firstSung(lines)           when the first line is sung
     KA_MODEL.parseLrc(text)             timed words (LRC), or plain ones
     KA_MODEL.toLrc(song, byWord)        and back
     KA_MODEL.wordFile(text)             the words with a time for each word, as
                                         the lyrics database keeps them
     KA_MODEL.answerLines(answer)        the lines of one of its answers
     KA_MODEL.compile(lines, opts)       the lines as they are sung: rows
     KA_MODEL.at(rows, t)                what is sung at a moment
     KA_MODEL.stretches(rows, join)      where in the song there is singing
     KA_MODEL.canRepeat(rows, i, dur)    whether a line can be sung over and over
     KA_MODEL.repeatEnd(rows, i, dur)    until when lines sung over and over
                                         are played, the row i the last of them
     KA_MODEL.song(obj)                  a song as the page keeps it, from
                                         anything (storage, a file)
     KA_MODEL.fromFile(text)             a song file, a file of all the songs of
                                         a list, or a file of words
     KA_MODEL.toFile(song)
     KA_MODEL.toBook(songs)              all of them in one file
     KA_MODEL.lean(song)                 a song as the browser's storage has it
     KA_MODEL.edited(song)               whether its words were changed here
     KA_MODEL.keep(songs, most, also)    as many of the songs as are kept
     KA_MODEL.sift(songs, typed)         the songs that a few words are in
     KA_MODEL.sorted(songs, how)         the songs in another order
     KA_MODEL.merged(base, mine, theirs, keyOf)   one list, changed in two tabs
     KA_MODEL.turns(list)                the evening's list, from anything: who
                                         sings what, each turn with a number
     KA_MODEL.wav(channels, rate)        sound in hand as a WAV file
     KA_MODEL.voicelessName(by, name)    what to call a song's music without
                                         its singer, as a file
     KA_MODEL.wikidataHits(...)          a search's answers from Wikidata

   A song is a video on YouTube (v is the video's id, eleven characters) or
   a music file opened in the page (v is 'file-' and sixteen characters
   worked out from the file's bytes: the same file is the same song).

   A song's words are lines: {t, text}. t is when the line begins, in
   seconds from the video's start, or null for a line that has no time yet;
   a timed line with no text marks where the singing stops. A line may also
   have w, when each of its words begins, and e, when the last of them has
   been sung, both in seconds from t. The database (LRCLIB) has them for
   some songs; for the others how a line's time is shared between its words
   is worked out here, by their syllables. A song may also be moved in key
   (key, in semitones: a music file's only) and in pace (tempo, 100 its own).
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

  // The tag that an MP3 begins with (ID3, its versions 2.2, 2.3 and 2.4): {title, artist}. Some programs write it so that
  // no player can take a part of it for sound ("unsynchronisation": a nought put in after every 255), for the whole tag or,
  // in 2.4, frame by frame; and a tag may have more of a head, and a frame something before its text.
  function id3(file) {
    const out = { title: '', artist: '' };
    const ver = file[3], flags = file[5];
    const safe = (b, i) => ((b[i] & 127) << 21) | ((b[i + 1] & 127) << 14) | ((b[i + 2] & 127) << 7) | (b[i + 3] & 127);      // seven bits a byte
    const plain = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    const ascii = (b, i, k) => String.fromCharCode(...b.subarray(i, i + k));
    const whole = (b) => {      // without the noughts put in
      const to = new Uint8Array(b.length);
      let k = 0;
      for (let i = 0; i < b.length; i++) { to[k++] = b[i]; if (b[i] === 0xff && b[i + 1] === 0) i++; }
      return to.subarray(0, k);
    };
    const says = (d) => {       // a frame's text: how its letters are written, and the letters
      const enc = d[0], little = d[1] === 0xff && d[2] === 0xfe, marked = little || (d[1] === 0xfe && d[2] === 0xff);
      const how = enc === 1 ? (little || !marked ? 'utf-16le' : 'utf-16be') : enc === 2 ? 'utf-16be' : enc === 3 ? 'utf-8' : '';
      const d1 = d.subarray(enc === 1 && marked ? 3 : 1, 2000);
      if (!how) return Array.from(d1, (c) => String.fromCharCode(c)).join('');
      try { return new TextDecoder(how).decode(how === 'utf-8' ? d1 : d1.subarray(0, d1.length & ~1)); } catch (e) { return ''; }
    };
    let tag = file.subarray(10, Math.min(file.length, 10 + safe(file, 6)));
    if (ver === 2 && flags & 0x40) return out;                 // pressed together in a way that was never settled
    if (ver < 4 && flags & 0x80) tag = whole(tag);
    let at = 0;
    if (ver > 2 && flags & 0x40 && tag.length > 4) at = ver === 4 ? safe(tag, 0) : 4 + plain(tag, 0);
    const head = ver === 2 ? 6 : 10;
    for (let guard = 0; guard < 400 && at + head <= tag.length; guard++) {
      const id = ascii(tag, at, ver === 2 ? 3 : 4);
      if (!/^[A-Z0-9]+$/.test(id)) break;
      const len = ver === 2 ? (tag[at + 3] << 16) | (tag[at + 4] << 8) | tag[at + 5] : ver === 4 ? safe(tag, at + 4) : plain(tag, at + 4);
      const a = at + head, b = a + len;
      if (len <= 0 || b > tag.length) break;
      if (id === 'TIT2' || id === 'TT2' || id === 'TPE1' || id === 'TP1') {
        const how = ver === 2 ? 0 : tag[at + 9];
        const shut = ver === 4 ? how & 0x0c : how & 0xc0;      // pressed together, or in cipher
        let d = tag.subarray(a, b);
        if (ver === 4) {
          if (how & 0x02 || flags & 0x80) d = whole(d);
          d = d.subarray((how & 0x40 ? 1 : 0) + (how & 0x01 ? 4 : 0));
        } else if (how & 0x20) d = d.subarray(1);
        const s = shut || !d.length ? '' : text(says(d).split('\u0000')[0], 200);
        if (id === 'TIT2' || id === 'TT2') out.title = s; else out.artist = firstOf(s);
      }
      at = b;
    }
    return out;
  }
  // Several performers are written "The Larks/The Wrens", and the first of them is asked for. But a name may have the sign
  // in it, as AC/DC has: where a part is no longer than three letters it is taken for one.
  function firstOf(by) {
    const parts = by.split('/').map((x) => x.trim());
    return parts.every((x) => x.length > 3) ? parts[0] : by;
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
    if (n > 10 && latin(0, 3) === 'ID3') return id3(bytes);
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
    + 'remaster(?:ed)?|karaoke|instrumental|backing track|sing[- ]?along|version|visuali[sz]er|m/?v|explicit|clean|full song|'
    + 'med text|musikvideo|music|live|performance|premiere|original|radio edit|edit|remix|restored|stereo|mono|'
    + 'from|ur filmen|soundtrack|ost|eurovision|melodifestivalen|\\d{4})\\b', 'i');
  const VOICELESS = /\b(?:karaoke|instrumental|backing track|minus one|sing[- ]?along|no vocals?|off vocal|utan sång)\b/i;

  const tidy = (s) => String(s || '').replace(/\s+/g, ' ').replace(/^[\s"'“”«»‘’\-–—|:,.]+|[\s"'“”«»‘’\-–—|:,]+$/g, '').trim();

  function stripJunk(title) {
    let s = String(title || '');
    // (Official Video), [HD], (feat. Somebody): gone; (I Can't Get No) stays
    s = s.replace(/[([{（【]([^)\]}）】]*)[)\]}）】]/g, (m, inner) => (JUNK.test(inner) || /^\s*(?:feat|ft|featuring|with|med)\b/i.test(inner) ? ' ' : m));
    for (let i = 0; i < 4; i++) {
      s = s.replace(/[\s\-–—|:,]+(?:official\s+)?(?:music\s+|lyric\s+)?(?:video|audio|lyrics?|hd|hq|4k|m\/?v|karaoke(?:\s+version)?|instrumental|musikvideo)\s*$/i, '');
    }
    return s.replace(/\s+/g, ' ').trim();
  }
  // A name that stands there twice, in Latin letters and in others ("BTS (방탄소년단)", "aespa 에스파"): the first is what
  // the database has it under. What says more than the name stays ("Prince (and the Revolution)"), and so does a name that
  // has no Latin letters at all. A song's name loses only a bracket: its other letters may be a part of it.
  const LATIN = /\p{Script=Latin}/u, OTHER = /(?!\p{Script=Latin})\p{L}/u;
  function oneScript(s, all) {
    if (!OTHER.test(s) || !LATIN.test(s)) return s;
    const bare = s.replace(/\s*[([]([^()[\]]*)[)\]]/g, (m, inner) => (OTHER.test(inner) && !LATIN.test(inner) ? ' ' : m));
    return tidy(all ? bare.replace(/(?!\p{Script=Latin})[\p{L}\p{M}]+/gu, ' ').replace(/^[\s([]+|[\s)\]]+$/g, '') : bare);
  }
  const noFeat = (s) => String(s || '').replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.*$/i, '');

  // The channel's name as a performer's: "ABBA - Topic", "AbbaVEVO", "Queen Official".
  function channelName(author) {
    return tidy(String(author || '').replace(/\s+-\s+Topic$/i, '').replace(/VEVO$/i, '')
      .replace(/\b(?:official|music|channel|records|tv)\b/ig, ' '));
  }
  // A song's name as the database or a file's tags have it, said once. Records of songs from films call a track
  // by the song and, in brackets, the film, and many a film is called like its song: "Mamma Mia (Mamma Mia)",
  // "Grease (From "Grease")", "Skyfall [Skyfall, 2012]". Such a bracket goes, with a dash before it. One that
  // says more than the name and where it comes from stays: "(Live)", "(Let It Be outtake)", "(From Titanic)".
  const BRACKET = / ?[-–—]? ?[([]([^()[\]]*)[)\]]/g;
  const WHENCE = '(?:from|the|original|film|movie|motion picture|musical|soundtrack|ost|aus|dem|fran|ur|filmen|\\d{4})';
  function songName(s) {
    const all = cleanText(s);
    const name = fold(all.replace(BRACKET, ' '));                 // letters, digits and single spaces: safe in a pattern
    if (!name) return all;
    const again = new RegExp('^(?:' + WHENCE + ' )*' + name + '(?: ' + WHENCE + ')*$');
    return cleanText(all.replace(BRACKET, (m, inner) => (again.test(fold(inner)) ? ' ' : m)));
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
      artist = oneScript(tidy(noFeat(artist)), true);
      track = oneScript(tidy(noFeat(track)), false);
      if (!track) return;
      if (!out.some((o) => fold(o.artist) === fold(artist) && fold(o.track) === fold(track))) out.push({ artist, track });
    };
    const chan = channelName(author);
    const s = stripJunk(title);
    if (/\s-\s+Topic$/i.test(String(author || ''))) add(chan, s);          // a track from YouTube Music: the title is the song's
    const parts = s.split(/\s+-\s+|\s*[–—]\s*|\s+[|_]\s+|\s*\/\/\s*/).map(tidy).filter(Boolean);
    if (parts.length >= 2) {
      const [a, b] = parts;
      if (chan && sameName(chan, a)) add(a, b);
      else if (chan && sameName(chan, b)) add(b, a);
      else { add(a, b); add(b, a); }
    } else {
      // The Larks “Morning Train”; or 'Morning Train', where the sign is no apostrophe: a space before it, and one after the last (nor Rock 'n' Roll)
      const quoted = s.match(/^(.+?)\s*[“"«]([^”"»]+)[”"»]/) || s.match(/^(.+?)\s+['‘’](?=\S)(?!n['’])(.*?\S)['’](?=$|[\s,.!?)])/);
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
  // a length near the video's (a recording of another length has other times);
  // and between two as likely the one that has a time for each word (byWord).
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

  // A recording with a time for each word goes before one that is as likely and has them for its lines
  // only. It is worth less than any step of the length's, or of a name that has more words around it.
  const BY_WORD_WORTH = 3;

  function rank(answers, want) {
    const w = want || {};
    const noBrackets = (s) => String(s || '').replace(/[([][^)\]]*[)\]]/g, ' ');
    const words = (s) => [...new Set(fold(s).split(' ').filter(Boolean))];
    const out = [];
    const seen = new Set();
    for (const r of answers || []) {
      if (!r || typeof r !== 'object' || seen.has(r.id)) continue;
      seen.add(r.id);
      const byWord = r.hasWordSync === true && typeof r.lyricsfile === 'string' && /^\s+words:/m.test(r.lyricsfile);
      const timed = byWord || (typeof r.syncedLyrics === 'string' && /\[\d+:\d/.test(r.syncedLyrics));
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
        id: r.id, track: songName(r.trackName), artist: String(r.artistName || ''), album: String(r.albumName || ''),
        dur: Number(r.duration) || 0, timed, byWord, name, who, off, blind: sure !== null,
        score: (timed ? 50 : 10) + (byWord ? BY_WORD_WORTH : 0) + 30 * name + 20 * who + lengthWorth(off),
        good: timed && (sure === null ? name >= 0.6 && who >= 0.4 : sure),
        fits: sure === null ? name >= 0.5 && who >= 0.3 : sure,
        text: (timed ? r.syncedLyrics : r.plainLyrics) || '', file: byWord ? r.lyricsfile : '',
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
  const cents = (x) => Math.round(x * 100) / 100;

  // ── Words with times of their own ────────────────────────────────────────
  // w holds for as many words as it was made for. A line whose words are others but as many keeps it, word
  // for word; in a line with more words or fewer they share the line's time by their syllables.
  const LONGEST = 600;                      // seconds from a line's start: no line is longer
  const wordsIn = (s) => cleanText(s).split(' ').filter(Boolean);
  function ownTimes(l, n) {
    const w = l && l.w;
    if (!Array.isArray(w) || !w.length || w.length !== n) return null;
    for (let k = 0; k < n; k++) if (typeof w[k] !== 'number' || !(w[k] >= (k ? w[k - 1] : 0)) || w[k] > LONGEST) return null;
    return w;
  }
  const ownEnd = (l) => (l && typeof l.e === 'number' && l.e > 0 && l.e <= LONGEST ? l.e : 0);
  const byWord = (lines) => (lines || []).some((l) => l && !!ownTimes(l, wordsIn(l.text).length));

  // When each word of a text begins, from the pieces ({text, t}) that a file cuts it into, in the order they
  // are sung: a word begins with the piece its first letter is in. A piece is a word as a rule; it may be
  // less (a syllable), or more. null where the pieces do not make up the text, or do not come in order.
  function wordTimes(s, pieces) {
    const at = [];
    let all = '', last = 0;
    for (const p of pieces) {
      if (!(p.t >= last)) return null;
      last = p.t;
      const own = String(p.text).replace(/\s+/g, '');
      for (let i = 0; i < own.length; i++) at.push(p.t);
      all += own;
    }
    const words = wordsIn(s);
    if (!words.length || all !== words.join('')) return null;
    let k = 0;
    return words.map((w) => { const t = at[k]; k += w.length; return t; });
  }

  // A line that begins at t, or, where its pieces say when each word does, when its first word does; end is
  // when its last word has been sung, 0 where nothing says.
  function lineOf(t, s, pieces, end) {
    const words = cleanText(s);
    const at = pieces && pieces.length ? wordTimes(words, pieces) : null;
    const line = { t: cents(at ? at[0] : t), text: words };
    if (at) line.w = at.map((x) => cents(Math.max(0, x - line.t)));
    const e = end > 0 ? cents(end - line.t) : 0;
    if (e > 0 && !(at && e < line.w[line.w.length - 1])) line.e = e;
    return line;
  }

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
      // times inside a line, each before a word ([00:12.00] <00:12.30> one <00:12.80> two <00:13.10>); one at
      // the end is when the last word has been sung
      const cut = s.split(/<(\d{1,3}):(\d{1,2})(?:[.:,](\d{1,3}))?>/);
      const words = cleanText(cut.filter((x, k) => k % 4 === 0).join(' '));
      if (cut.length === 1) { for (const t of times) timed.push({ t, text: words }); continue; }
      const pieces = [{ text: cut[0], t: times[0] }];
      for (let k = 1; k + 3 < cut.length; k += 4) pieces.push({ text: cut[k + 3], t: Number(cut[k]) * 60 + Number(cut[k + 1]) + (cut[k + 2] ? Number('0.' + cut[k + 2]) : 0) });
      const tail = pieces[pieces.length - 1];
      const l = lineOf(times[0], words, cleanText(pieces[0].text) ? pieces : pieces.slice(1), cleanText(tail.text) ? 0 : tail.t);
      // a line sung more than once has a time for each: its words come as they do the first time
      for (const t of times) timed.push(Object.assign({}, l, { t: Math.max(0, l.t + t - times[0]) }));
    }
    if (!timed.length) return { lines: plain, meta, timed: false };
    const shift = Number(meta.offset);       // [offset:+500]: the words half a second sooner
    if (Number.isFinite(shift) && shift) for (const l of timed) l.t = Math.max(0, l.t - shift / 1000);
    timed.forEach((l, i) => { l.n = i; });
    timed.sort((a, b) => a.t - b.t || a.n - b.n);
    for (const l of timed) { l.t = cents(l.t); delete l.n; }
    return { lines: timed, meta, timed: true };
  }

  // byWord: with a time before each word where a line has them. Players that know such times fill the words by
  // them; one that does not may show them as they stand, so they are written only where they are asked for.
  function toLrc(song, byWord) {
    const out = [];
    if (song.name) out.push('[ti:' + song.name + ']');
    if (song.artist) out.push('[ar:' + song.artist + ']');
    if (song.dur > 0) out.push('[length:' + clock(song.dur) + ']');
    for (const l of song.lines || []) {
      const words = wordsIn(l.text);
      const w = byWord && typeof l.t === 'number' ? ownTimes(l, words.length) : null;
      if (w) {
        const end = ownEnd(l);
        out.push('[' + stamp(l.t) + '] ' + words.map((x, k) => '<' + stamp(l.t + w[k]) + '> ' + x).join(' ') + (end ? ' <' + stamp(l.t + end) + '>' : ''));
      } else out.push(typeof l.t === 'number' ? '[' + stamp(l.t) + ']' + (l.text ? ' ' + l.text : '') : l.text);
    }
    return out.join('\n') + '\n';
  }

  // ── Word files ───────────────────────────────────────────────────────────
  // The database keeps the words of some songs with a time for each word, as a file in YAML (a "lyricsfile",
  // version 1.0). Read here is as much of YAML as such a file is written in: names with values, lists of them,
  // and texts that are plain, between quotes, or a block of lines after | or >. Everything read is a text, a
  // list or an object of those. Whatever else there is (a name twice, an anchor, a tag, a text between quotes
  // that goes on over the line's end, more depth or length than a song has) and the file is refused whole.
  const YAML_MOST = 2e6, YAML_DEEP = 6;
  function yaml(str) {
    const src = String(str == null ? '' : str).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (src.length > YAML_MOST) throw new Error('too long');
    const lines = src.split('\n');
    let n = 0;
    if (/^---\s*$/.test(lines[0])) n = 1;
    const bad = (why) => { throw new Error('line ' + (n + 1) + ': ' + why); };
    // the next line that says something: the column it begins in, and what it says
    const next = () => {
      while (n < lines.length && /^\s*(?:#.*)?$/.test(lines[n])) n++;
      if (n >= lines.length) return null;
      const at = lines[n].search(/[^ ]/);
      return { at, s: lines[n].slice(at) };
    };
    const ESC = { n: '\n', t: '\t', r: '\r', 0: '\0', a: '\x07', b: '\b', e: '\x1b', f: '\f', v: '\v', ' ': ' ', '"': '"', '/': '/', '\\': '\\', N: '\x85', _: '\xa0', L: '\u2028', P: '\u2029' };
    const scalar = (v) => {
      if (v[0] === "'") {
        const m = v.match(/^'((?:[^']|'')*)'\s*(?:\s#.*)?$/);
        return m ? m[1].replace(/''/g, "'") : bad('a quote that does not end');
      }
      if (v[0] === '"') {
        const m = v.match(/^"((?:[^"\\]|\\.)*)"\s*(?:\s#.*)?$/);
        if (!m) bad('a quote that does not end');
        return m[1].replace(/\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8})|(.))/g, (all, x, u, U, c) => {
          if (c !== undefined) return ESC[c] === undefined ? bad('an escape') : ESC[c];
          const code = parseInt(x || u || U, 16);
          return code <= 0x10ffff ? (U ? String.fromCodePoint(code) : String.fromCharCode(code)) : bad('an escape');
        });
      }
      const plain = v.replace(/\s+#.*$/, '').trim();
      if (plain === '[]') return [];
      if (plain === '{}') return {};
      if (/^[[\]{}&*!|>%@`,]/.test(plain) || /^[?:-](\s|$)/.test(plain) || /:(\s|$)/.test(plain)) bad('no plain text');
      return plain === '~' || plain === 'null' ? '' : plain;
    };
    // the lines after | (kept as they are) or > (put together into one)
    const block = (head, parent) => {
      const m = head.match(/^([|>])(?:([1-9])?([+-])?|([+-])([1-9]))\s*(?:\s#.*)?$/);
      if (!m) bad('no block');
      const got = [];
      let at = m[2] || m[5] ? parent + Number(m[2] || m[5]) : -1;
      for (; n < lines.length; n++) {
        if (/^ *$/.test(lines[n])) { got.push(''); continue; }
        const from = lines[n].search(/[^ ]/);
        if (at < 0) { if (from <= parent) break; at = from; }
        if (from < at) break;
        got.push(lines[n].slice(at));
      }
      while (got.length && !got[got.length - 1]) got.pop();
      return m[1] === '|' ? got.join('\n') : got.map((l, k) => (k === 0 ? l : !l ? '\n' : got[k - 1] ? ' ' + l : l)).join('');
    };
    // what stands after "name:" or "-" on a line of its own column, that line being read already
    const value = (rest, parent, list, deep) => {
      const v = rest.trim();
      if (v && v[0] !== '#') return /^[|>]/.test(v) ? block(v, parent) : scalar(v);
      const l = next();
      if (l && l.at > parent) return node(l.at, deep + 1);
      if (l && list && l.at === parent && /^-(\s|$)/.test(l.s)) return node(l.at, deep + 1);      // a list may begin in its name's own column
      return '';
    };
    const node = (at, deep) => {
      if (deep > YAML_DEEP) bad('too deep');
      const list = /^-(\s|$)/.test(next().s);
      const out = list ? [] : Object.create(null);
      for (;;) {
        const l = next();
        if (!l || l.at < at) return out;
        if (l.at > at) bad('further in than the line before it');
        if (list) {
          const m = l.s.match(/^-(\s+)?(.*)$/);
          if (!m || (m[2] && !m[1])) return deep > 0 ? out : bad('no item of the list');      // the list was a name's, in that name's column: another name follows
          if (/^[A-Za-z_][\w-]*:(\s|$)/.test(m[2])) {
            const to = at + 1 + m[1].length;
            lines[n] = ' '.repeat(to) + m[2];      // an item that is an object: its first name, in the column of the others
            out.push(node(to, deep + 1));
          } else { n++; out.push(value(m[2] || '', at, false, deep)); }
        } else {
          const m = l.s.match(/^([A-Za-z_][\w-]*):(?:\s+(.*))?$/);
          if (!m) bad('no name');
          if (m[1] in out) bad('a name twice');
          n++;
          out[m[1]] = value(m[2] || '', at, true, deep);
        }
      }
    };
    const first = next();
    const all = first ? node(first.at, 0) : null;
    if (next()) bad('more than one thing');
    return all;
  }

  // Such a file's lines, those that have a time: {lines, timed, byWord}; null where it cannot be read, is of
  // another version than 1.0 (which may mean another thing by the same words), or has no timed line.
  function wordFile(str) {
    let o = null;
    try { o = yaml(str); } catch (e) { return null; }
    if (!o || Array.isArray(o) || o.version !== '1.0' || !Array.isArray(o.lines)) return null;
    if (o.metadata && o.metadata.instrumental === 'true') return null;
    const secs = (v) => (typeof v === 'string' && /^\d{1,8}$/.test(v) ? Number(v) / 1000 : null);
    const lines = [];
    for (const l of o.lines) {
      const t = l && typeof l === 'object' && typeof l.text === 'string' ? secs(l.start_ms) : null;
      if (t === null) continue;
      const parts = Array.isArray(l.words) ? l.words.map((x) => ({ text: x && typeof x.text === 'string' ? x.text : '', t: x ? secs(x.start_ms) : null })) : [];
      lines.push(lineOf(t, l.text, parts.every((p) => p.t !== null) ? parts : [], parts.length ? secs(l.end_ms) || 0 : 0));
    }
    if (!lines.length) return null;
    lines.forEach((l, i) => { l.n = i; });
    lines.sort((a, b) => a.t - b.t || a.n - b.n);
    lines.forEach((l) => { delete l.n; });
    return { lines, timed: true, byWord: byWord(lines) };
  }

  // The lines of one of the database's answers (KA_MODEL.rank): word by word where it has them so, or else line
  // by line, or with no times at all.
  function answerLines(r) {
    const p = r && r.file ? wordFile(r.file) : null;
    return p && p.byWord ? p : Object.assign({ byWord: false }, parseLrc(r ? r.text : ''));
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
  const REPEAT_TAIL = 0.4;  // what is repeated leaves off this long before the song's very end

  // A word with a time of its own fills until the next one begins, and no longer than this: what is left is
  // a pause, not a note held (nothing says when a word ends).
  const wordMost = (w) => 0.6 + 0.9 * Math.max(1, syllables(w));
  // The words of a line sung in span seconds, by their own times: each with the part of the span it is sung in.
  function wordsAt(words, w, span) {
    return words.map((x, k) => {
      const to = k + 1 < words.length ? Math.min(w[k + 1], w[k] + wordMost(x)) : span;
      return { text: x, a: Math.min(1, w[k] / span), e: Math.min(1, to / span) };
    });
  }

  // The lines as rows to sing: those with a time, in order of time. A row
  // of kind 'line' has when it begins (t0), when its last word has been sung
  // (t1) and its words; a row of kind 'break' is a silence long enough to
  // show, before the singing begins as well as in it. opts.shift moves every
  // time; opts.dur is the video's length.
  function compile(lines, opts) {
    const shift = Number(opts && opts.shift) || 0;
    const dur = Number(opts && opts.dur) || 0;
    const timed = [];
    (lines || []).forEach((l, i) => {
      if (l && typeof l.t === 'number' && Number.isFinite(l.t)) timed.push({ i, t: Math.max(0, l.t + shift), text: cleanText(l.text), w: ownTimes(l, wordsIn(l.text).length), e: ownEnd(l) });
    });
    timed.sort((a, b) => a.t - b.t || a.i - b.i);
    // seconds a syllable in this song: from the lines that the next follows closely
    const per = [];
    for (let k = 0; k + 1 < timed.length; k++) {
      if (!timed[k].text) continue;
      const r = (timed[k].e || timed[k + 1].t - timed[k].t) / syllablesOf(timed[k].text);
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
      const words = wordsIn(a.text);
      // the words' own times, where they all come before the next line does (in a line timed again by hand they may not)
      const last = a.w ? a.w[a.w.length - 1] : 0;
      const w = a.w && last < room - 0.05 ? a.w : null;
      let t1;
      if (w) t1 = a.t + Math.min(room, Math.max(last + 0.2, a.e || last + Math.max(0.3, syllablesOf(words[words.length - 1]) * sps * 1.25)));
      else if (a.e && a.e < room) t1 = a.t + Math.max(0.3, a.e);                   // when the line's last word has been sung is known, if not each word's time
      else if (!Number.isFinite(room)) t1 = a.t + need * 1.25;
      else if (room > need * 1.6 + 1) t1 = a.t + need * 1.25;                    // a pause after the line: it is not sung all the way to the next
      else t1 = a.t + Math.max(Math.min(room, 0.3), room - Math.min(0.35, room * 0.12));
      const gap = a.t - end;
      if (gap >= BREAK_GAP) rows.push({ kind: 'break', i: -1, t0: rows.length ? end + 1 : 0, t1: a.t - LEAD, text: '', words: [], gap: 0, count: false });
      rows.push({ kind: 'line', i: a.i, t0: a.t, t1, text: a.text, words: w ? wordsAt(words, w, t1 - a.t) : wordsOf(a.text), gap, count: gap >= COUNT_GAP });
      end = t1;
    }
    return rows;
  }

  // Where in the song there is singing: its lines put together into stretches ({t0, t1}), those with no more
  // than join seconds of silence between them in one.
  function stretches(rows, join) {
    const out = [];
    for (const r of rows || []) {
      if (r.kind !== 'line') continue;
      const last = out[out.length - 1];
      if (last && r.t0 - last.t1 <= join) last.t1 = r.t1;
      else out.push({ t0: r.t0, t1: r.t1 });
    }
    return out;
  }

  // Until when the last of some lines sung over and over is played: a moment after it, but not into the line that
  // follows it closely, nor to the song's very end (dur, where it is known), where a player would stop.
  function repeatEnd(rows, i, dur) {
    const r = rows[i], next = rows[i + 1];
    const to = Math.min(r.t1 + 0.4, next ? Math.max(r.t1, next.t0 - 0.05) : Infinity);
    return dur > 0 ? Math.min(to, dur - REPEAT_TAIL) : to;
  }
  // A line that begins when the song is over, or so near its end that nothing of it would be heard, cannot be repeated:
  // the words may be those of a longer recording.
  function canRepeat(rows, i, dur) {
    const r = rows[i];
    return !!r && r.kind === 'line' && !(dur > 0 && r.t0 > dur - REPEAT_TAIL - 0.1);
  }

  // What is sung at time t. focus is the row to look at: the one being
  // sung, or the next one once it is near. state says which: 'up' (not yet
  // begun; count is 3, 2, 1 where it is counted in), 'now' (frac of it sung,
  // word and wfrac the word and how much of it), 'done', or 'break'. left is
  // how long it is, in a break or before a line, until there is singing again.
  function at(rows, t) {
    const none = { focus: -1, state: 'none', frac: 0, word: -1, wfrac: 0, count: 0, left: 0 };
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
      return { focus: f, state: 'break', frac: Math.min(1, Math.max(0, (t - row.t0) / span)), word: -1, wfrac: 0, count: 0, left: rows[f + 1] ? Math.max(0, rows[f + 1].t0 - t) : 0 };
    }
    if (t < row.t0) {
      const left = row.t0 - t;
      return { focus: f, state: 'up', frac: 0, word: -1, wfrac: 0, count: row.count && left <= COUNT_SECS ? Math.max(1, Math.ceil(left)) : 0, left };
    }
    if (t >= row.t1) return { focus: f, state: 'done', frac: 1, word: row.words.length, wfrac: 0, count: 0, left: 0 };
    const frac = (t - row.t0) / Math.max(0.01, row.t1 - row.t0);
    let word = 0;
    while (word + 1 < row.words.length && row.words[word + 1].a <= frac) word++;
    const w = row.words[word];
    const wfrac = w ? Math.min(1, Math.max(0, (frac - w.a) / Math.max(1e-6, w.e - w.a))) : 0;
    return { focus: f, state: 'now', frac, word, wfrac, count: 0, left: 0 };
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
      const line = { t: t !== null && Number.isFinite(t) ? cents(Math.min(86400, Math.max(0, t))) : null, text: text(l.text, 300) };
      if (line.t !== null && line.text) {
        const w = ownTimes(l, wordsIn(line.text).length), e = ownEnd(l);
        if (w) line.w = w.map(cents);
        if (e && !(w && cents(e) < line.w[line.w.length - 1])) line.e = cents(e);
      }
      out.push(line);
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

  // How far a song's key can be moved, in semitones, and how slow and how fast it can be, in parts of a hundred.
  const KEY_MOST = 6, TEMPO_LEAST = 50, TEMPO_MOST = 150;
  const tempoOf = (v) => Math.round(num(v, TEMPO_LEAST, TEMPO_MOST, 100));

  // Whatever is handed in (kept storage, a file somebody made) becomes a
  // song with every field of the right kind, or null without a video's id
  // or a music file's. A music file's song has, beside what a video's has:
  // file {name, size} (the file as it was opened), voice ('' while nobody
  // has told the singer from the music, 'split' where the page has, 'file'
  // where a second file is the song without the singer), pair {name, lag}
  // (that second file, and by how many samples it begins later than the
  // first), model (which model told the singer from the music: 'spleeter'
  // or 'demucs', and '' where none has), singer (0 to 100: how much of
  // the singer is heard) and key (by how many semitones it is moved).
  // A file from anywhere may also hold what no text and no number can be
  // made of ({"toString": 1}): that is no song.
  function song(o) {
    try { return asSong(o); } catch (e) { return null; }
  }
  function asSong(o) {
    if (!o || typeof o !== 'object') return null;
    const file = FILE_ID.test(String(o.v || ''));
    if (!file && !ID.test(String(o.v || ''))) return null;
    const alt = !file && o.alt && typeof o.alt === 'object' && ID.test(String(o.alt.v || '')) && o.alt.v !== o.v
      ? { v: String(o.alt.v), title: text(o.alt.title, 200), shift: num(o.alt.shift, -600, 600, 0) } : null;
    const src = o.src && typeof o.src === 'object'
      ? { from: text(o.src.from, 20), id: num(o.src.id, 0, 1e12, 0), track: songName(text(o.src.track, 200)), artist: text(o.src.artist, 200),
        dur: num(o.src.dur, 0, 86400, 0), chosen: o.src.chosen === true,     // the recording's length; chosen: by somebody, not by the page
        by: o.src.by === 'word' || o.src.by === 'line' ? o.src.by : '' }        // what the database times in it: each word, or each line ('' where nobody has asked)
      : null;
    const lines = linesOf(o.lines);
    const orig = o.orig === 'lines' ? linesOf(lines) : Array.isArray(o.orig) ? linesOf(o.orig) : null;      // 'lines': words as they came are not written twice (lean)
    // a name that is the words' own is said once, as songName has it; one that somebody has typed is theirs
    const name = text(o.name, 200), once = songName(name);
    const out = {
      v: String(o.v), title: text(o.title, 200), by: text(o.by, 200),
      name: src && fold(once) === fold(src.track) ? once : name, artist: text(o.artist, 200),
      dur: num(o.dur, 0, 86400, 0), shift: num(o.shift, -600, 600, 0), tempo: tempoOf(o.tempo),
      lines, orig: orig && orig.length ? orig : null, src,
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
      out.key = Math.round(num(o.key, -KEY_MOST, KEY_MOST, 0));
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

  // A file opened: a song of this page ({kind: 'song'}), all the songs of a
  // list ({kind: 'songs'}), or words alone, LRC or plain ({kind: 'words'});
  // null for a file with none of them.
  function fromFile(str) {
    const s = String(str == null ? '' : str).replace(/^\uFEFF/, '');
    if (/^\s*\{/.test(s)) {
      let o = null;
      try { o = JSON.parse(s); } catch (e) { return null; }
      if (o && Array.isArray(o.lyricRows)) { const sg = fromOld(o); return sg ? { kind: 'song', song: sg } : null; }
      if (o && o.kvotKaraoke && Array.isArray(o.songs)) {
        const songs = [];
        for (const x of o.songs) { const sg = song(x); if (sg && !songs.some((s) => s.v === sg.v)) songs.push(sg); }
        return songs.length ? { kind: 'songs', songs } : null;
      }
      if (o && o.kvotKaraoke && o.song) { const sg = song(o.song); return sg ? { kind: 'song', song: sg } : null; }
      return null;
    }
    const p = parseLrc(s);
    return p.lines.length ? { kind: 'words', lines: linesOf(p.lines), timed: p.timed, meta: p.meta } : null;
  }

  const sameTimes = (a, b) => (a === b || (!!a && !!b && a.length === b.length && a.every((x, i) => x === b[i])));
  const sameLines = (a, b) => a.length === b.length && a.every((l, i) => l.t === b[i].t && l.text === b[i].text && l.e === b[i].e && sameTimes(l.w, b[i].w));
  // Whether somebody has changed the words here, or their times.
  const edited = (sg) => !!sg.orig && !sameLines(sg.orig, sg.lines);
  // A song as it is written down: words that are as they came are not written twice.
  const lean = (sg) => (sg.orig && !edited(sg) ? Object.assign({}, sg, { orig: 'lines' }) : sg);
  // All the songs of a list in one file, each with everything the page keeps of it. The music of a music file is not in it.
  function toBook(songs) {
    return JSON.stringify({ kvotKaraoke: 2, songs: songs.map(song).filter(Boolean).map(lean) }) + '\n';
  }

  // The songs that are kept, most of them at the most and in the order they have. Where there are more, those at the
  // end go first; but one whose words somebody has changed or written, or that has a second video, cost work that
  // nobody can fetch again, and goes only when there is nothing else left to let go. also(song): one that stays whatever.
  function keep(songs, most, also) {
    let over = songs.length - most;
    if (over <= 0) return songs;
    const own = (sg) => edited(sg) || !!sg.alt || (sg.lines.length > 0 && !(sg.src && sg.src.from === 'lrclib'));
    const gone = new Set();
    for (const spare of [(sg) => !own(sg), () => true]) {
      for (let i = songs.length - 1; i > 0 && over > 0; i--) {
        if (gone.has(songs[i]) || (also && also(songs[i])) || !spare(songs[i])) continue;
        gone.add(songs[i]);
        over--;
      }
    }
    return songs.filter((sg) => !gone.has(sg));
  }
  // The songs by name, or by who sings them and then by name; by anything else as they are, the one sung last first.
  function sorted(songs, how) {
    if (how !== 'name' && how !== 'by') return songs;
    const name = (sg) => sg.name || sg.title || (sg.file ? sg.file.name : '') || sg.v, by = (sg) => sg.artist || channelName(sg.by) || '';
    const cmp = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
    // one that nobody is known to sing comes last
    return songs.slice().sort((a, b) => (how === 'by' ? Number(!by(a)) - Number(!by(b)) || cmp(by(a), by(b)) : 0) || cmp(name(a), name(b)));
  }

  // ── The evening's list ───────────────────────────────────────────────────
  // A turn: who sings, and what. The song is told by its video or its music file, and by what it was called
  // where the turn was taken: a song that was found, and not sung yet, is in no other list. Checked as a song is.
  // from: the phone it was put up by, where it was (karaoke-room.js), so that the phone knows its own.
  const TURNS_MOST = 100;
  const ME = /^[A-Za-z0-9_-]{8,24}$/;
  function turn(o) {
    try { return asTurn(o); } catch (e) { return null; }      // what no text can be made of, as for song()
  }
  function asTurn(o) {
    const v = String((o && typeof o === 'object' && o.v) || '');
    if (!FILE_ID.test(v) && !ID.test(v)) return null;
    return { id: Math.round(num(o.id, 0, 1e9, 0)), v, who: text(o.who, 60), name: text(o.name, 200), artist: text(o.artist, 200), title: text(o.title, 200), by: text(o.by, 200), ...(ME.test(String(o.from || '')) ? { from: String(o.from) } : {}) };
  }
  // All of them, a hundred at the most, each with a number that no other has.
  function turns(list) {
    const out = (Array.isArray(list) ? list : []).map(turn).filter(Boolean).slice(0, TURNS_MOST);
    const taken = new Set();
    let top = out.reduce((m, x) => Math.max(m, x.id), 0);
    for (const x of out) {
      if (!x.id || taken.has(x.id)) x.id = ++top;
      taken.add(x.id);
    }
    return out;
  }
  // The songs that a few typed words are in: each of the words, in what a song is called, who sings it, what its
  // video is called or its file. A word half typed is found; no word at all is in every song.
  // One list, changed in two tabs since both had `base`: what either has taken away is gone, what either has put in is
  // there, and what both have is as this tab has it, where this tab has changed it. keyOf names a thing in the list,
  // and asText is what it is compared by.
  function merged(base, mine, theirs, keyOf, asText) {
    const say = asText || ((x) => JSON.stringify(x));
    const texts = (list) => list.map(say).join('\n');
    if (texts(mine) === texts(base)) return theirs.slice();
    const by = (list) => new Map(list.map((x) => [keyOf(x), x]));
    const was = by(base), here = by(mine), there = by(theirs);
    const out = mine.filter((x) => there.has(keyOf(x)) || !was.has(keyOf(x))).map((x) => {
      const k = keyOf(x), other = there.get(k), old = was.get(k);
      return other && old && say(old) === say(x) ? other : x;
    });
    // what is new there comes before what it stands before there
    theirs.forEach((x, i) => {
      if (here.has(keyOf(x)) || was.has(keyOf(x))) return;
      const next = theirs.slice(i + 1).map(keyOf).find((k) => out.some((y) => keyOf(y) === k));
      const at = next === undefined ? out.length : out.findIndex((y) => keyOf(y) === next);
      out.splice(at, 0, x);
    });
    return out;
  }

  function sift(songs, q) {
    const words = fold(q).split(' ').filter(Boolean);
    if (!words.length) return songs;
    return songs.filter((s) => { const all = fold([s.name, s.artist, s.title, s.by, s.file ? s.file.name : ''].join(' ')); return words.every((w) => all.includes(w)); });
  }

  // A song as a file: opened again it is the same song.
  function toFile(sg) {
    const s = song(sg);
    const o = { v: s.v, title: s.title, by: s.by, name: s.name, artist: s.artist, dur: s.dur, shift: s.shift, tempo: s.tempo, alt: s.alt, src: s.src, lines: s.lines };
    // a music file's song: the words, its key and the file's name. The music is not in it, nor the singer's voice told from it.
    if (s.file) { delete o.alt; o.file = s.file; o.key = s.key; }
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
    ID, FILE_ID, isFile, fileId, fileTitle, audioTags, fold, videoId, stripJunk, channelName, songName, guessSong, lyricQueries, likeness, rank, fit, firstSung, VOICELESS,
    clock, stamp, shortStamp, parseTime, parseLrc, toLrc, yaml, wordFile, answerLines, byWord,
    syllables, syllablesOf, wordsOf, compile, at, stretches, canRepeat, repeatEnd, COUNT_SECS, LEAD, KEY_MOST, TEMPO_LEAST, TEMPO_MOST,
    song, linesOf, fromOld, fromFile, toFile, toBook, lean, edited, keep, sorted, merged, turn, turns, TURNS_MOST, sift, wav, voicelessName, wikidataHits, wikidataNames,
  };
})();

if (typeof module !== 'undefined') module.exports = KA_MODEL;

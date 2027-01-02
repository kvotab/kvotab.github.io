/* ==========================================================================
   PIANO - THE NOTES, THE SONGS AND THE LESSONS

   Everything piano.html teaches lives here, apart from the page, so it can
   be tested in Node (piano/tests):

     pitch, fromMidi   a note: its letter, accidental, octave, MIDI number
                       and its step on the staff;
     nameOf            what the note is called - Swedish tradition says H for
                       the white key under C and B for the black one before
                       it, the rest of the world B and B flat;
     parse             a melody written as text (see THE NOTATION);
     SONGS             the melodies;
     UNITS             the path: units of lessons, in the order they are shown,
                       each with the unit or the lesson that opens it;
     nextLesson        the lesson to do next: on with the unit under way, then
                       what the season asks for;
     taught            the keys and the notes that some finished lessons have
                       taught;
     buildLesson       the exercises of one lesson.

   THE NOTATION. A melody is tokens with spaces between them:

     C D E F G A B     a note in the octave from middle C (C4 to B4);
     C' D'  /  B, A,   an octave up for every ' and down for every ,
     F#  Bb            sharp and flat;
     R                 a rest;
     E2  E4  E3        how many beats it lasts (a quarter note is 1);
     E.  E-  E=        a dot makes it half as long again, - halves it (an
                       eighth), = quarters it (a sixteenth);
     |                 a bar line - checked by the tests, not needed;
     //                the end of a part: lessons teach a song part by part.

   THE MELODIES are old enough to belong to everybody. They were written
   here from memory and then checked note by note against published
   notation (the sources are listed with each song); no words are included,
   since several of the Swedish texts are still somebody's.
   ========================================================================== */

const PN_SONGS = (() => {
  'use strict';

  /* ── Notes ────────────────────────────────────────────────────────────── */

  const STEP = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
  const SEMI = [0, 2, 4, 5, 7, 9, 11];

  function makeNote(letter, acc, octave) {
    const k = STEP[letter];
    return { letter, acc, octave, midi: 12 * (octave + 1) + SEMI[k] + acc, step: 7 * octave + k };
  }

  /* 'C4', 'Bb4', 'F#5' */
  function pitch(s) {
    const m = /^([A-G])([#b]?)(-?\d)$/.exec(s);
    if (!m) throw new Error(`not a pitch: ${s}`);
    return makeNote(m[1], m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0, Number(m[3]));
  }

  /* The usual spelling of a key when nothing says otherwise. */
  const SPELL = [['C', 0], ['C', 1], ['D', 0], ['E', -1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['B', -1], ['B', 0]];

  function fromMidi(midi) {
    const [letter, acc] = SPELL[((midi % 12) + 12) % 12];
    return makeNote(letter, acc, Math.floor((midi - SEMI[STEP[letter]] - acc) / 12) - 1);
  }

  /**
   * What a note is called. style 'h': the Swedish names (H; B is the black
   * key; Fiss, Ess). style 'b': B, and the signs for sharp and flat.
   */
  function nameOf(note, style) {
    if (style !== 'b') {
      if (note.letter === 'B') return note.acc === 0 ? 'H' : note.acc < 0 ? 'B' : 'Hiss';
      if (note.acc > 0) return `${note.letter}iss`;
      if (note.acc < 0) return note.letter === 'E' ? 'Ess' : note.letter === 'A' ? 'Ass' : `${note.letter}ess`;
      return note.letter;
    }
    return note.letter + (note.acc > 0 ? '♯' : note.acc < 0 ? '♭' : '');
  }

  /* The name as a lesson says it: "höga C" for the C above middle C. */
  function sayName(note, style) {
    const where = note.octave >= 5 ? 'höga ' : note.octave <= 3 ? 'låga ' : '';
    return where + nameOf(note, style);
  }

  /* {H}, {Bb} and {F#} in a lesson's text are the names in the chosen style. */
  function fillNames(text, style) {
    return text.replace(/\{([A-G][#b]?)\}/g, (all, p) => nameOf(pitch(`${p === 'H' ? 'B' : p}4`), style))
      .replace(/\{H\}/g, nameOf(pitch('B4'), style));
  }

  /* ── A melody as text ─────────────────────────────────────────────────── */

  const TOKEN = /^([A-GR])([#b]?)([',]*)(\d+(?:\.\d+)?)?([.\-=]*)$/;

  /**
   * The notes of a melody. opts.time is the beats in a bar (4 or 3),
   * opts.pickup the beats before the first whole bar.
   *
   * Returns { notes, total, problems, barMarks, parts }; a note is
   * { i, letter, acc, octave, midi, step, rest, beats, start, bar, beat,
   *   part } - start in beats from the first note, bar counted from 0 (the
   * pickup's bar is 0 when there is one), beat the place within its bar.
   */
  function parse(text, opts) {
    const o = opts || {};
    const per = o.time || 4;
    const pickup = o.pickup || 0;
    const notes = [];
    const problems = [];
    const barMarks = [];
    let pos = 0;
    let part = 0;
    for (const tok of String(text).trim().split(/\s+/)) {
      if (!tok) continue;
      if (tok === '|') { barMarks.push(pos); continue; }
      if (tok === '//') { if (notes.length) part++; continue; }
      const m = TOKEN.exec(tok);
      if (!m) { problems.push(tok); continue; }
      let beats = m[4] ? Number(m[4]) : 1;
      for (const c of m[5]) beats *= c === '.' ? 1.5 : c === '-' ? 0.5 : 0.25;
      if (!(beats > 0) || beats > 8) { problems.push(tok); continue; }
      const rest = m[1] === 'R';
      let octave = 4;
      for (const c of m[3]) octave += c === "'" ? 1 : -1;
      const base = rest ? { letter: 'R', acc: 0, octave: 0, midi: null, step: null }
        : makeNote(m[1], m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0, octave);
      const inPickup = pos < pickup;
      notes.push(Object.assign(base, {
        i: notes.length,
        rest,
        beats,
        start: pos,
        bar: inPickup ? 0 : Math.floor((pos - pickup) / per) + (pickup ? 1 : 0),
        beat: inPickup ? per - pickup + pos : (pos - pickup) % per,
        part,
      }));
      pos += beats;
    }
    return { notes, total: pos, problems, barMarks, parts: notes.length ? part + 1 : 0 };
  }

  /**
   * A token as somebody types it, made into the notation above: in capitals or
   * not (an iPhone's keyboard writes capitals only), H, Fiss or Fis, Ess or Es,
   * the signs for sharp and flat, a decimal comma. In the Swedish style a bare
   * B is the black key.
   */
  function userToken(tok, style) {
    if (tok === '|' || tok === '//') return tok;
    const m = /^([A-HR])(iss?|ess?|ss?|#|♯|b|♭)?([',’]*)(\d+(?:[.,]\d+)?)?([.\-=]*)$/i.exec(tok);
    if (!m) return null;
    let letter = m[1].toUpperCase();
    if (/^ss?$/i.test(m[2] || '') && letter !== 'E' && letter !== 'A') return null;
    let acc = !m[2] ? '' : /^(iss?|#|♯)$/i.test(m[2]) ? '#' : 'b';
    if (letter === 'R') return acc ? null : `R${(m[4] || '').replace(',', '.')}${m[5]}`;
    if (letter === 'H') letter = 'B';
    else if (letter === 'B' && !acc && style !== 'b') acc = 'b';
    return `${letter}${acc}${m[3].replace(/’/g, "'")}${(m[4] || '').replace(',', '.')}${m[5]}`;
  }

  /* A typed melody: the notation it becomes, and the tokens not understood. */
  function fromUser(text, style) {
    const out = [];
    const problems = [];
    for (const tok of String(text).trim().split(/\s+/)) {
      if (!tok) continue;
      const t = userToken(tok, style);
      if (t === null) problems.push(tok);
      else out.push(t);
    }
    return { text: out.join(' '), problems };
  }

  /* ── The songs ────────────────────────────────────────────────────────── */

  /*
     fingers: the key the thumb rests on when the whole song lies under five
     fingers. level: 1 to 3, shown as dots in the song list.
  */
  const SONGS = [
    // The outline is Bellman's (Fredmans sånger, no. 35); the ends of its lines are simpler here, for
    // which no printed notes have been found.
    {
      id: 'noak',
      title: 'Gubben Noak',
      by: 'Carl Michael Bellman, 1700-talet',
      time: 4, bpm: 96, level: 1, fingers: 'C4',
      text: `C C C E | D D D F | E E D D | C4 //
             E E E E | G2 F2 | D D D D | F2 E2 //
             C C C E | D D D F | E E D D | C4`,
    },
    {
      id: 'bjallerklang',
      title: 'Bjällerklang',
      by: 'James Pierpont, 1857',
      xmas: true,
      time: 4, bpm: 104, level: 1, fingers: 'C4',
      // Checked against "Jingle Bells refrain vector.mid", Wikimedia Commons.
      text: `E E E2 | E E E2 | E G C. D- | E4 //
             F F F. F- | F E E E- E- | E D D E | D2 G2 //
             E E E2 | E E E2 | E G C. D- | E4 //
             F F F. F- | F E E E- E- | G G F D | C4`,
    },
    {
      id: 'blinka',
      title: 'Blinka lilla stjärna',
      by: 'Fransk melodi, 1700-talet',
      time: 4, bpm: 96, level: 1,
      // Checked against the score in Wikipedia's "Twinkle, Twinkle, Little Star".
      text: `C C G G | A A G2 | F F E E | D D C2 //
             G G F F | E E D2 | G G F F | E E D2 //
             C C G G | A A G2 | F F E E | D D C2`,
    },
    {
      id: 'saliga',
      title: 'O du saliga',
      by: 'Siciliansk melodi, 1700-talet',
      xmas: true,
      time: 4, bpm: 92, level: 2,
      // Checked against the score in German Wikipedia's "O du fröhliche".
      text: `G2 A2 | G. F- E F | G2 A2 | G. F- E F //
             G2 G2 | A2 B C' | B2 A2 | G4 //
             D. E- D E | F. G- F2 | E. F- E F | G. A- G2 //
             C' B A G | C' A G F | E2 D2 | C4`,
    },
    {
      id: 'juleljus',
      title: 'Nu tändas tusen juleljus',
      by: 'Emmy Köhler, 1898',
      xmas: true,
      time: 4, pickup: 1, bpm: 92, level: 2,
      // Checked against "Nu tändas tusen juleljus.mid", Wikimedia Commons
      // (there in G major; here a tone lower, from C to C with one black key).
      text: `C | A A G G | F D C. C- | D D G E | C3 //
             C | C' C' Bb Bb | A F D. D- | E E G G | F3`,
    },
    {
      id: 'wewish',
      title: 'We Wish You a Merry Christmas',
      by: 'Engelsk julsång, 1500-talet',
      xmas: true,
      time: 3, pickup: 1, bpm: 108, level: 2,
      // The tune as every songbook has it; "We Wish You A Merry Christmas.mid"
      // on Wikimedia Commons agrees but for one note of its arrangement.
      text: `C | F F- G- F- E- | D D //
             D | G G- A- G- F- | E C //
             C | A A- Bb- A- G- | F D //
             C- C- | D G E | F2`,
    },
    {
      id: 'stilla',
      title: 'Stilla natt',
      by: 'Franz Gruber, 1818',
      xmas: true,
      time: 3, bpm: 84, level: 3,
      // Checked against the score in Wikipedia's "Silent Night" (written
      // there in 6/8; here every eighth note is a beat).
      text: `G. A- G | E3 | G. A- G | E3 //
             D'2 D' | B3 | C'2 C' | G3 //
             A2 A | C'. B- A | G. A- G | E3 //
             A2 A | C'. B- A | G. A- G | E3 //
             D'2 D' | F'. D'- B | C'3 | E'3 //
             C'. G- E | G. F- D | C3`,
    },
    {
      id: 'lucia',
      title: 'Sankta Lucia',
      by: 'Napolitansk melodi, 1800-talet',
      xmas: true,
      time: 3, bpm: 96, level: 3,
      // Checked against the score in Italian Wikipedia's "Santa Lucia" and
      // "Santa Lucia.mid", Wikimedia Commons (there in B flat major).
      text: `G G. C'- | C'- B- B2 | F F. A- | A G2 //
             E A. G- | G- F#- F2 | F E D | A G2 //
             E' D' C' | B- A- D'2 | D' C' A | F#- G- C'2 //
             E'- C'- C'- G- G- E- | F- D'- D'2 | D' A. B- | D' C'2`,
    },
    {
      id: 'raven',
      title: 'Räven raskar över isen',
      by: 'Svensk sånglek, 1600-talet',
      xmas: true,
      time: 3, bpm: 100, level: 2,
      // Checked against John Chambers' ABC "Räven raskar över isen"
      // (trillian.mit.edu, there in D and in A; here a tone lower, in C). Its
      // "får vi lov" leaps and the fall to the end are as two singers sing
      // them in Svenskt visarkiv's recordings of 1959 and 1960 (Wikimedia
      // Commons). The dotted pair it opens with is two even eighths here.
      text: `G- F- E- D- E- F- | A G R | G- F- E- D- E- F- | A G R //
             G- G- C'. G- | G- G- C'. G- | G- F- E F- D- | D C R- //
             G- | G- F- E E- E- | D- E- F. F- | F- E- D D- D- | C- D- E R //
             G- G- C'. G- | G- G- C'. G- | G- F- E F- D- | D C R`,
    },
    {
      id: 'tomtegubbar',
      title: 'Hej tomtegubbar',
      by: 'Svensk polska, tryckt 1815',
      xmas: true,
      time: 3, bpm: 100, level: 2,
      // Checked against two arrangements that agree on the tune: "Hej
      // tomtegubbar" for choir (cryner.se, the tune in the men's voices, in
      // B flat) and FolkWiki's "Hej tomtegubbar, spela polska", four fiddle
      // variations on it (in D); here in C. Both have its pairs dotted; here
      // they are even eighths.
      text: `C' G- A- G- F- | E- F- G C'- C'- | B- C'- D' C'- B- | C' C' R //
             C' G- A- G- F- | E- F- G C'- C'- | B- C'- D' C'- B- | C' C' R- //
             B- | C'- E'- D'. B- | C'- E'- D'. B- | C'- E'- D' D'- C'- | B- A- G R //
             C' G- A- G- F- | E- F- G C'- C'- | B- C'- D' C'- B- | C' C' R`,
    },
    {
      id: 'juligen',
      title: 'Nu är det jul igen',
      by: 'Dansk och svensk julsång',
      xmas: true,
      time: 3, bpm: 100, level: 3,
      // Checked against the score "Nu er det jul igen.png", Wikimedia Commons
      // (from Danish Wikisource, "Svensk/dansk folkemelodi"), in its own key,
      // F. John Chambers' ABC "Nå er det jul igjen" agrees but for one note
      // and the notes the Danish words split. Twice a line it dips to the A
      // below middle C, the one key here under it.
      text: `F- F- F- C- A,- C- | F- F- F- C- A,- C- | F- E- F- G- A- Bb- | C' C'2 //
             F- F- F- C- A,- C- | F- F- F- C- A,- C- | F- E- F- G- A- Bb- | C' C'2 //
             Bb- Bb- D'- Bb- Bb | A- A- C'- A- A- A- | G- A- Bb- G- F- E- | G F R //
             Bb- Bb- D'- Bb- Bb | A- A- C'- A- A- A- | G- A- Bb- G- F- E- | G F R`,
    },
    {
      id: 'ode',
      title: 'Ode till glädjen',
      by: 'Ludwig van Beethoven, 1824',
      time: 4, bpm: 104, level: 1,
      // Checked against the score in Wikipedia's "Ode to Joy" (there in G
      // major). The tie by which the last line comes in a beat early there is
      // left out: here it comes in on the beat, as in most piano books.
      text: `E E F G | G F E D | C C D E | E. D- D2 //
             E E F G | G F E D | C C D E | D. C- C2 //
             D D E C | D E- F- E C | D E- F- E D | C D G,2 //
             E E F G | G F E D | C C D E | D. C- C2`,
    },
    {
      id: 'jakob',
      title: 'Broder Jakob',
      by: 'Fransk kanon, 1700-talet',
      time: 4, bpm: 104, level: 1,
      // Checked against the score in Wikipedia's "Frère Jacques", in its key, F.
      text: `F G A F | F G A F //
             A Bb C'2 | A Bb C'2 //
             C'- D'- C'- Bb- A F | C'- D'- C'- Bb- A F //
             F C F2 | F C F2`,
    },
    {
      id: 'saints',
      title: 'When the Saints Go Marching In',
      by: 'Amerikansk spiritual',
      time: 4, bpm: 112, level: 1, fingers: 'C4',
      // Checked against the score in German Wikipedia's "When the Saints Go
      // Marching In", in its key (every note is twice as long here).
      text: `R C E F | G4 | R C E F | G4 //
             R C E F | G2 E2 | C2 E2 | D4 //
             R E E D | C4 | E2 G2 | G F3 //
             R2 E F | G2 E2 | C2 D2 | C4`,
    },
    {
      id: 'largo',
      title: 'Largo ur Nya världen',
      by: 'Antonín Dvořák, 1893',
      time: 4, bpm: 76, level: 1, fingers: 'C4',
      // The cor anglais's tune as it begins. Checked against the score in
      // French Wikipedia's "Symphonie no 9 de Dvořák" (there in A flat major,
      // and every note half as long).
      text: `E. G- G2 | E. D- C2 | D. E- G. E- | D4 //
             E. G- G2 | E. D- C2 | D E D. C- | C4`,
    },
    {
      id: 'morgon',
      title: 'Morgonstämning',
      by: 'Edvard Grieg, 1875',
      time: 3, bpm: 100, level: 1,
      // The flute's tune from Peer Gynt as it begins. Checked against the
      // score in Norwegian Wikipedia's "Morgenstemning" (there in E major; here
      // every eighth note is a beat, and the small grace notes are left out).
      text: `G E D | C D E | G E D | C D- E- D- E- //
             G E G | A E A | G E D | C3`,
    },
    {
      id: 'varen',
      title: 'Våren',
      by: 'Antonio Vivaldi, 1725',
      time: 4, pickup: 1, bpm: 100, level: 1,
      // The opening of La primavera. Checked against the Mutopia Project's
      // edition, no. 301, the solo violin (there in E major, and every note
      // half as long). What is played twice there is played twice here but for
      // the beginning.
      text: `C | E E E D- C- | G3 G- F- | E E E D- C- | G3 //
             G- F- | E F- G- F E | D2 R //
             C | G F- E- F G | A G2 C | G F- E- F G | A G2 //
             C | A G2 F | E D- C- D2 | C3`,
    },
    {
      id: 'jama',
      title: 'Ja, må hon leva',
      by: 'Svensk melodi, 1700-talet',
      time: 4, bpm: 100, level: 2,
      // Checked against "Ja må han leva.png", Wikimedia Commons, example B: the
      // tune as it is sung lately (there in E flat; here a tone higher). Its
      // dotted pairs are even eighths here.
      text: `F F- F- F C | A A- A- A F | C' C'- C'- D'- C'- Bb- A- | A G- G- G. A- //
             Bb Bb- A- G G- G- | A A- G- F F- F- | G G- G- F- E- D- E- | F A- C'- F2`,
    },
    {
      id: 'happy',
      title: 'Happy Birthday',
      by: 'Mildred och Patty Hill, 1893',
      time: 3, pickup: 1, bpm: 96, level: 2,
      // Checked against the score in Wikipedia's "Happy Birthday to You" (there
      // in G major). Its dotted pairs are even eighths here.
      text: `C- C- | D C F | E2 //
             C- C- | D C G | F2 //
             C- C- | C' A F | E D //
             Bb- Bb- | A F G | F2`,
    },
    {
      id: 'vaggvisa',
      title: 'Brahms vaggvisa',
      by: 'Johannes Brahms, 1868',
      time: 3, pickup: 1, bpm: 84, level: 2,
      // Checked against the score in Wikipedia's "Wiegenlied (Brahms)" (there
      // in E flat major; its two ornaments are left out).
      text: `E- E- | G. E- E | G R E- G- | C' B. A- | A G //
             D- E- | F D D- E- | F R D- F- | B- A- G B | C' R //
             C- C- | C'2 A- F- | G2 E- C- | F G A | G2 //
             C- C- | C'2 A- F- | G2 E- C- | F E D | C2`,
    },
    {
      id: 'amazing',
      title: 'Amazing Grace',
      by: 'Amerikansk melodi, 1829',
      time: 3, pickup: 1, bpm: 84, level: 2,
      // Checked against the score in Wikipedia's "Amazing Grace" (there in G
      // major; here a tone lower, from C to C on white keys only).
      text: `C | F2 A- F- | A2 G | F2 D | C2 //
             C | F2 A- F- | A2 G | C'2 //
             A | C'. A- C'- A- | F2 C | D. F- F- D- | C2 //
             C | F2 A- F- | A2 G | F2`,
    },
    {
      id: 'dugamla',
      title: 'Du gamla, du fria',
      by: 'Folkmelodi från Västmanland',
      time: 4, pickup: 0.5, bpm: 84, level: 2,
      // Checked against the scores in Swedish and English Wikipedia's "Du
      // gamla, du fria" (there in G and in B flat major). Its three dotted
      // pairs are even eighths here.
      text: `A- | A F- F- F G- A- | A G- F- E R- //
             G- | G E- F- G- E- A- F- | D2 C R- //
             C- | F F- G- E E- F- | D- C- D- E- C R- //
             C- | F- E- F- G- A- F- Bb- A- | G2 F R- //
             C- | F- E- F- G- A- F- Bb- A- | G2 F R-`,
    },
    {
      id: 'baba',
      title: 'Bä, bä, vita lamm',
      by: 'Alice Tegnér, 1892',
      time: 4, bpm: 96, level: 2,
      // Checked against her own edition: Sjung med oss, mamma! I, no. 5
      // (Projekt Runeberg), in its key (there in 2/4; here two bars are one).
      text: `F C' A- A- F | G- G- C- C- F R //
             F C' A- A- F | G- G- C- C- F R //
             D'- Bb- Bb- Bb- C'. A- | Bb- G- G- G- A. //
             F- | D' Bb C' A- A- | Bb- E- E- E- F R`,
    },
    {
      id: 'olle',
      title: 'Mors lilla Olle',
      by: 'Alice Tegnér, 1895',
      time: 4, bpm: 96, level: 2,
      // Checked against her own edition: Sjung med oss, mamma! III, no. 8,
      // "Olle i skogen" (Projekt Runeberg; there in G major).
      text: `F C- C- F C- C- | E D C R //
             C F- G- A A- D'- | C' G- G- G R //
             A A- A- A G- A- | Bb Bb- A- G R //
             E E- F- G G- A- | F F- C- F R`,
    },
    {
      id: 'svansjon',
      title: 'Svansjön',
      by: 'Pjotr Tjajkovskij, 1876',
      time: 4, bpm: 84, level: 2,
      // The oboe's tune from act II. Checked against the score "Theme lac des
      // cygnes hautbois.svg", Wikimedia Commons (there in B minor; here a tone
      // lower, on white keys only). The long note of the fourth bar is let go
      // half a beat early.
      text: `E'2 A- B- C'- D'- | E'. C'- E'. C'- | E'. A- C'- A- F- C'- | A2 R- D'- C'- B- //
             E'2 A- B- C'- D'- | E'. C'- E'. C'- | E'. A- C'- A- F- C'- | A3 R`,
    },
    {
      id: 'auld',
      title: 'Auld Lang Syne',
      by: 'Skotsk melodi, 1700-talet',
      time: 4, pickup: 1, bpm: 96, level: 2,
      // Checked against the score in Wikipedia's "Auld Lang Syne", in its key, F.
      text: `C | F. F- F A | G. F- G A | F. F- A C' | D'3 //
             D' | C'. A- A F | G. F- G A | F. D- D C | F3 //
             D' | C'. A- A F | G. F- G D' | C'. A- A C' | D'3 //
             D' | C'. A- A F | G. F- G A | F. D- D C | F3`,
    },
    {
      id: 'blomstertid',
      title: 'Den blomstertid nu kommer',
      by: 'Svensk psalm, 1690-talet',
      time: 4, pickup: 1, bpm: 96, level: 2,
      // Checked against Alice Tegnér's Sjung med oss, mamma! III, where it
      // stands as in the chorale book of 1697 (Projekt Runeberg), in its key
      // (there in 2/4; here every eighth note is a beat).
      text: `A | A G F E | F2 F A | C' C' Bb. A- | A3 //
             A | A G F E | F2 F A | C' C' Bb. A- | A3 //
             C' | D' C' Bb A | G2 G A | Bb Bb A. G- | G3 //
             G | A G F E | D2 D C | D F F. E- | F3`,
    },
    {
      id: 'videvisan',
      title: 'Videvisan',
      by: 'Alice Tegnér, 1895',
      time: 4, bpm: 96, level: 2,
      // Checked against her own edition: Sjung med oss, mamma! III, no. 12
      // (Projekt Runeberg), in its key, C.
      text: `E. F- G C' | B G G2 | F. E- D F | E2 E R //
             E. F- G C' | B G G R | A. G- F# A | G2 G R //
             D'. C'- B D' | C' G G R | B. A- G A | G E E2 //
             E. D- E G | F2 F R | D. C- D E | C2 C R`,
    },
    {
      id: 'elise',
      title: 'Till Elise',
      by: 'Ludwig van Beethoven, 1810',
      time: 3, pickup: 1, bpm: 108, level: 3,
      // The first section, the right hand alone. Checked against the Mutopia
      // Project's edition, no. 931 (written there in 3/8; here every note is
      // written twice as long). Where the melody rests, the left hand plays
      // in the original.
      text: `E'- D#'- | E'- D#'- E'- B- D'- C'- | A //
             R- C- E- A- | B R- E- G#- B- | C' //
             R- E- E'- D#'- | E'- D#'- E'- B- D'- C'- | A //
             R- C- E- A- | B R- E- C'- B- | A2`,
    },
    {
      id: 'korobejniki',
      title: 'Korobejniki',
      by: 'Rysk folkvisa, 1800-talet',
      time: 4, bpm: 108, level: 3,
      // Checked against The Session's tune no. 13747, whose two settings agree
      // on it (one in D minor, as here); the second half against the score in
      // Wikipedia's "Korobeiniki" too.
      text: `A E- F- G F- E- | D D- F- A G- F- | E. F- G A | F D D R //
             G. Bb- D' C'- Bb- | A. F- A G- F- | E E- F- G A | F D D R`,
    },
    {
      id: 'menuett',
      title: 'Menuett',
      by: 'Christian Petzold, 1700-talet',
      time: 3, bpm: 104, level: 3,
      // The one in G from Anna Magdalena Bach's notebook: its first half, the
      // right hand alone. Checked against the Mutopia Project's edition, no.
      // 102 (here a tone lower).
      text: `C' F- G- A- Bb- | C' F F | D' Bb- C'- D'- E'- | F' F F //
             Bb C'- Bb- A- G- | A Bb- A- G- F- | E F- G- A- F- | G3 //
             C' F- G- A- Bb- | C' F F | D' Bb- C'- D'- E'- | F' F F //
             Bb C'- Bb- A- G- | A Bb- A- G- F- | G A- G- F- E- | F3`,
    },
    {
      id: 'ekorrn',
      title: 'Ekorrn satt i granen',
      by: 'Alice Tegnér, 1892',
      time: 4, bpm: 88, level: 3,
      // Checked against her own edition: Sjung med oss, mamma! I, no. 8,
      // "Ekorren" (Projekt Runeberg; there in D major). Its dotted pairs are
      // even eighths here.
      text: `F- G- A- Bb- C' F' | E'- D'- Bb- D'- C' A //
             G- G- A- B- C' E' | F'- D'- A- B- D' C' //
             Bb- G- D- E- F- A- C' | Bb- G- D- E- F- A- C'- //
             C'= D'= | C'- A- F- A- G F- R-`,
    },
    {
      id: 'bergakungen',
      title: 'I bergakungens sal',
      by: 'Edvard Grieg, 1875',
      time: 4, bpm: 96, level: 3,
      // The trolls' tune from Peer Gynt, twice over as there. Checked against
      // the score in Wikipedia's "In the Hall of the Mountain King" (there in B
      // minor, for the cellos). Its A sharp is written as the B flat that the
      // lessons have taught: the same key.
      text: `E- F#- G- A- B- G- B | Bb- F#- Bb A- F- A //
             E- F#- G- A- B- G- B- E'- | D'- B- G- B- D' R //
             E- F#- G- A- B- G- B | Bb- F#- Bb A- F- A //
             E- F#- G- A- B- G- B- E'- | D'- B- G- B- D' R`,
    },
  ];

  const parsed = new Map();

  function songById(id, own) {
    return SONGS.find(s => s.id === id) || (own || []).find(s => s.id === id) || null;
  }

  /* A song's notes, parsed once. */
  function songNotes(song) {
    if (!parsed.has(song.text)) parsed.set(song.text, new Map());
    const byShape = parsed.get(song.text);
    const key = `${song.time || 4}/${song.pickup || 0}`;
    if (!byShape.has(key)) byShape.set(key, parse(song.text, { time: song.time || 4, pickup: song.pickup || 0 }));
    return byShape.get(key);
  }

  /* The notes of some parts of a song, in order. */
  function partNotes(song, parts) {
    const all = songNotes(song).notes;
    return parts ? all.filter(n => parts.includes(n.part)) : all.slice();
  }

  /* ── The path ─────────────────────────────────────────────────────────── */

  /*
     stage says how much help a unit gives: 0 letters under the notes and the
     next key lit, 1 letters only, 2 the letters only the first time through.

     needs is what opens a unit: another unit, when its last lesson is done,
     or one lesson ('u4-skala'). Most of them hang on the lesson that teaches
     the keys they need, and not on one another, so that somebody may take the
     songs in the order they like - and so that the keys taught beside a
     Christmas song can be learnt in the spring, and the song left for
     Christmas. The list is the order they are shown in.

     A lesson for the left hand has clef: 'bass' and left: true; octave: -1
     plays a song's notes an octave lower than they are written above. fingers
     is always the lowest key of the hand: under the thumb of the right hand,
     under the little finger of the left.

     Lesson kinds:
       notes     new keys: fresh, beside the known ones (staff: also read)
       read      known keys, now read from the staff
       patterns  written-out exercises: [type, melody, options]
       phrase    parts of a song, a part at a time (whole: then all of it)
       song      the whole song, slowly
       concert   the whole song in time: its stars are the stars of the song
  */
  const UNITS = [
    {
      id: 'u1', title: 'Hitta på pianot', sub: 'Fem tangenter för höger hand', stage: 0,
      lessons: [
        {
          id: 'cde', title: 'C, D och E', kind: 'notes', fresh: ['C4', 'D4', 'E4'], known: [],
          info: {
            title: 'Här bor C, D och E',
            text: 'Titta på de svarta tangenterna. De sitter i grupper: två, tre, två, tre … Den vita tangenten precis till vänster om två svarta heter C. Sedan kommer D och E.',
            keys: ['C4', 'D4', 'E4'],
          },
        },
        {
          id: 'fg', title: 'F och G', kind: 'notes', fresh: ['F4', 'G4'], known: ['C4', 'D4', 'E4'],
          info: {
            title: 'Här bor F och G',
            text: 'Till vänster om tre svarta tangenter sitter F. Efter F kommer G. Nu kan du fem tangenter på rad: C, D, E, F och G.',
            keys: ['F4', 'G4'],
          },
        },
        {
          id: 'hand', title: 'Fem fingrar', kind: 'patterns', fingers: 'C4',
          info: {
            title: 'En tangent för varje finger',
            text: 'Lägg höger hand så att tummen vilar på C. Då har varje finger sin egen tangent. Tummen är finger 1 och lillfingret finger 5. Siffrorna över noterna visar vilket finger som spelar.',
            keys: ['C4', 'D4', 'E4', 'F4', 'G4'], fingers: 'C4',
          },
          items: [
            ['play', 'C D E F G2'],
            ['play', 'G F E D C2'],
            ['echo', 'C E G2'],
            ['play', 'C E G E | C4'],
            ['echo', 'E F G2'],
            ['play', 'C D E F | G F E D | C4'],
            ['tempo', 'C D E F | G F E D | C4', { bpm: 76 }],
          ],
        },
        { id: 'noak1', title: 'Gubben Noak', kind: 'phrase', song: 'noak', parts: [0] },
        { id: 'noak2', title: 'Hela Gubben Noak', kind: 'phrase', song: 'noak', parts: [1], whole: true },
      ],
    },
    {
      id: 'u2', needs: 'u1', title: 'Bjällerklang', sub: 'Din första julsång', stage: 0, xmas: true,
      lessons: [
        { id: 'bj1', title: 'Bjällerklang, början', kind: 'phrase', song: 'bjallerklang', parts: [0] },
        { id: 'bj2', title: 'Bjällerklang, fortsättningen', kind: 'phrase', song: 'bjallerklang', parts: [1] },
        { id: 'bj3', title: 'Bjällerklang, slutet', kind: 'phrase', song: 'bjallerklang', parts: [3] },
        { id: 'bj4', title: 'Hela Bjällerklang', kind: 'song', song: 'bjallerklang' },
        { id: 'bj5', title: 'Konsert: Bjällerklang', kind: 'concert', song: 'bjallerklang' },
      ],
    },
    {
      id: 'u17', needs: 'u1', title: 'Världskänt med fem fingrar', sub: 'When the Saints och Largo ur Nya världen', stage: 0,
      lessons: [
        { id: 'sm1', title: 'When the Saints, början', kind: 'phrase', song: 'saints', parts: [0, 1] },
        { id: 'sm2', title: 'When the Saints, slutet', kind: 'phrase', song: 'saints', parts: [2, 3] },
        { id: 'sm3', title: 'Hela When the Saints', kind: 'song', song: 'saints' },
        { id: 'sm4', title: 'Konsert: When the Saints', kind: 'concert', song: 'saints' },
        { id: 'la1', title: 'Largo, början', kind: 'phrase', song: 'largo', parts: [0] },
        { id: 'la2', title: 'Largo, slutet', kind: 'phrase', song: 'largo', parts: [1] },
        { id: 'la3', title: 'Hela Largo', kind: 'song', song: 'largo' },
        { id: 'la4', title: 'Konsert: Largo', kind: 'concert', song: 'largo' },
      ],
    },
    {
      id: 'u3', needs: 'u1', title: 'Läsa noter', sub: 'Linjer, mellanrum och en stjärna', stage: 2,
      lessons: [
        {
          id: 'r1', title: 'Noterna C, D och E', kind: 'read', notes: ['C4', 'D4', 'E4'], pool: ['C4', 'D4', 'E4'],
          info: {
            title: 'Noterna bor på fem linjer',
            text: 'Ju högre upp en not sitter, desto ljusare låter den. C har ett eget litet streck under linjerna. D hänger precis under den nedersta linjen, och E sitter på den.',
            staff: ['C4', 'D4', 'E4'],
          },
        },
        {
          id: 'r2', title: 'Noterna F och G', kind: 'read', notes: ['F4', 'G4'], pool: ['C4', 'D4', 'E4', 'F4', 'G4'],
          info: {
            title: 'Varannan på linje, varannan emellan',
            text: 'F sitter i det första mellanrummet och G på den andra linjen. Tecknet i början av raden heter G-klav: dess snurra ringar in just G-linjen.',
            staff: ['E4', 'F4', 'G4'],
          },
        },
        {
          id: 'a', title: 'Tonen A', kind: 'notes', staff: true, fresh: ['A4'], known: ['E4', 'F4', 'G4'],
          info: {
            title: 'Efter G kommer A',
            text: 'Tonerna heter som de första bokstäverna i alfabetet, och efter G börjar det om: nästa vita tangent heter A. I noterna sitter A i det andra mellanrummet.',
            keys: ['A4'], staff: ['G4', 'A4'],
          },
        },
        { id: 'bl1', title: 'Blinka lilla stjärna, början', kind: 'phrase', song: 'blinka', parts: [0] },
        { id: 'bl2', title: 'Blinka lilla stjärna, mitten', kind: 'phrase', song: 'blinka', parts: [1] },
        { id: 'bl3', title: 'Hela Blinka lilla stjärna', kind: 'song', song: 'blinka' },
        { id: 'bl4', title: 'Konsert: Blinka lilla stjärna', kind: 'concert', song: 'blinka' },
      ],
    },
    {
      id: 'u18', needs: 'u3', title: 'Morgonstämning', sub: 'Tretakt och Griegs soluppgång', stage: 2,
      lessons: [
        {
          id: 'tre', title: 'Tretakt', kind: 'patterns', time: 3,
          info: {
            title: 'Räkna till tre',
            text: 'De raka strecken delar noterna i takter. Den övre siffran efter klaven säger hur många slag varje takt har – här är det tre. Räkna 1, 2, 3 och låt ettan väga lite mer. Det kallas tretakt.',
            keys: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4'],
          },
          items: [
            ['echo', 'C E G'],
            ['play', 'C E G | G E C | D3'],
            ['echo', 'G2 E | D2 C'],
            ['play', 'G2 E | D2 E | C3'],
            ['play', 'C D E | G E D | C3'],
            ['tempo', 'C E G | A G E | D2 E | C3', { bpm: 84 }],
          ],
        },
        { id: 'mo1', title: 'Morgonstämning, början', kind: 'phrase', song: 'morgon', parts: [0] },
        { id: 'mo2', title: 'Morgonstämning, slutet', kind: 'phrase', song: 'morgon', parts: [1] },
        { id: 'mo3', title: 'Hela Morgonstämning', kind: 'song', song: 'morgon' },
        { id: 'mo4', title: 'Konsert: Morgonstämning', kind: 'concert', song: 'morgon' },
      ],
    },
    {
      id: 'u19', needs: 'u3', title: 'Våren', sub: 'Åttondelar och en melodi av Vivaldi', stage: 2,
      lessons: [
        {
          id: 'par', title: 'Två toner på ett slag', kind: 'patterns',
          info: {
            title: 'Åttondelar',
            text: 'Två noter som sitter ihop med en balk är åttondelar. Båda får plats på ett taktslag. Räkna ”ett och två och”: den första kommer på siffran och den andra på ”och”.',
            keys: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4'],
          },
          items: [
            ['echo', 'E E D- C- G'],
            ['play', 'E E D- C- G | G4'],
            ['tempo', 'E E D- C- G | G4', { bpm: 76 }],
            ['echo', 'G F- E- F G'],
            ['play', 'G F- E- F G | A4'],
            ['tempo', 'C- D- E D- E- F | G F- E- D2 | C4', { bpm: 76 }],
          ],
        },
        { id: 'va1', title: 'Våren, början', kind: 'phrase', song: 'varen', parts: [0, 1] },
        { id: 'va2', title: 'Våren, slutet', kind: 'phrase', song: 'varen', parts: [2, 3] },
        { id: 'va3', title: 'Hela Våren', kind: 'song', song: 'varen' },
        { id: 'va4', title: 'Konsert: Våren', kind: 'concert', song: 'varen' },
      ],
    },
    {
      id: 'u14', needs: 'u3', title: 'Ode till glädjen', sub: 'Beethovens mest kända melodi', stage: 2,
      lessons: [
        {
          id: 'lg', title: 'Låga G', kind: 'notes', staff: true, fresh: ['G3'], known: ['C4', 'D4', 'E4'],
          info: {
            title: 'Under mellersta C',
            text: 'Tangenterna fortsätter till vänster om mellersta C: först {H}, sedan A och sedan G. Det är låga G. I noterna hänger det under två egna små streck.',
            keys: ['G3'], staff: ['G3', 'C4'],
          },
        },
        { id: 'od1', title: 'Ode till glädjen, början', kind: 'phrase', song: 'ode', parts: [0, 1] },
        { id: 'od2', title: 'Ode till glädjen, mitten', kind: 'phrase', song: 'ode', parts: [2] },
        { id: 'od3', title: 'Hela Ode till glädjen', kind: 'song', song: 'ode' },
        { id: 'od4', title: 'Konsert: Ode till glädjen', kind: 'concert', song: 'ode' },
      ],
    },
    {
      id: 'u15', needs: 'u3', title: 'Vänster hand', sub: 'Basklaven och de låga tonerna', stage: 2,
      lessons: [
        {
          id: 'lcde', title: 'Låga C, D och E', kind: 'notes', staff: true, clef: 'bass', left: true, fresh: ['C3', 'D3', 'E3'], known: [],
          info: {
            title: 'Basklaven',
            text: 'Vänster hand spelar de låga tonerna, längre till vänster. De skrivs med en egen klav: basklaven. Låga C bor i det andra mellanrummet, D på linjen i mitten och E i mellanrummet ovanför.',
            keys: ['C3', 'D3', 'E3'], staff: ['C3', 'D3', 'E3'],
          },
        },
        {
          id: 'lfg', title: 'Låga F och G', kind: 'notes', staff: true, clef: 'bass', left: true, fresh: ['F3', 'G3'], known: ['C3', 'D3', 'E3'],
          info: {
            title: 'Prickarna visar F',
            text: 'Basklaven har två prickar, en på var sida om en linje. På den linjen bor låga F. G sitter i mellanrummet ovanför.',
            keys: ['F3', 'G3'], staff: ['E3', 'F3', 'G3'],
          },
        },
        {
          id: 'lhand', title: 'Vänster hands fem fingrar', kind: 'patterns', fingers: 'C3', clef: 'bass', left: true,
          info: {
            title: 'Händerna är spegelbilder',
            text: 'Lägg vänster hand så att lillfingret vilar på låga C och tummen på låga G. Tummen är finger 1 och lillfingret finger 5 på den här handen också. Därför räknar siffrorna baklänges när du spelar uppåt.',
            keys: ['C3', 'D3', 'E3', 'F3', 'G3'], fingers: 'C3',
          },
          items: [
            ['play', 'C, D, E, F, G,2'],
            ['play', 'G, F, E, D, C,2'],
            ['echo', 'C, E, G,2'],
            ['play', 'C, E, G, E, | C,4'],
            ['play', 'C, D, E, F, | G, F, E, D, | C,4'],
            ['tempo', 'C, D, E, F, | G, F, E, D, | C,4', { bpm: 72 }],
          ],
        },
        { id: 'ln1', title: 'Gubben Noak med vänster hand', kind: 'phrase', song: 'noak', parts: [0], octave: -1, clef: 'bass', left: true },
        { id: 'ln2', title: 'Hela Gubben Noak med vänster hand', kind: 'phrase', song: 'noak', parts: [1], whole: true, octave: -1, clef: 'bass', left: true },
        { id: 'ln3', title: 'Konsert för vänster hand: Gubben Noak', kind: 'concert', song: 'noak', octave: -1, clef: 'bass', left: true },
      ],
    },
    {
      id: 'u4', needs: 'u3', title: 'Upp till höga C', sub: 'En hel oktav och O du saliga', stage: 2, xmas: true,
      lessons: [
        {
          id: 'hc', title: '{H} och höga C', kind: 'notes', staff: true, fresh: ['B4', "C5"], known: ['G4', 'A4'],
          info: {
            title: 'Åtta tangenter är en oktav',
            text: 'Efter A kommer {H} – och sedan C igen! Det nya C:et låter ljusare än det första och kallas höga C. Från ett C till nästa är det åtta vita tangenter: en oktav.',
            keys: ['B4', 'C5'], staff: ['A4', 'B4', 'C5'],
          },
        },
        {
          id: 'skala', title: 'C-durskalan', kind: 'patterns',
          info: {
            title: 'Åtta toner och fem fingrar',
            text: 'Åtta toner på rad kallas en skala. Fingrarna räcker inte till, så handen får flytta sig: spela C, D och E med finger 1, 2 och 3. Låt sedan tummen krypa under handen och ta F.',
            keys: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'],
          },
          items: [
            ['play', "C D E F", { fing: '1231' }],
            ['play', "C D E F | G A B C'", { fing: '12312345' }],
            ['play', "C' B A G | F E D C", { fing: '54321321' }],
            ['echo', "G A B C'2"],
            ['play', "C D E F | G A B C' | C' B A G | F E D C", { fing: '1231234554321321' }],
            ['tempo', "C D E F | G A B C' | C' B A G | F E D C", { bpm: 72, fing: '1231234554321321' }],
          ],
        },
        { id: 'sa1', title: 'O du saliga, början', kind: 'phrase', song: 'saliga', parts: [0, 1] },
        { id: 'sa2', title: 'O du saliga, mitten', kind: 'phrase', song: 'saliga', parts: [2] },
        { id: 'sa3', title: 'O du saliga, slutet', kind: 'phrase', song: 'saliga', parts: [3] },
        { id: 'sa4', title: 'Hela O du saliga', kind: 'song', song: 'saliga' },
        { id: 'sa5', title: 'Konsert: O du saliga', kind: 'concert', song: 'saliga' },
      ],
    },
    {
      id: 'u20', needs: 'u4-skala', title: 'Två stilla sånger', sub: 'Brahms vaggvisa och Amazing Grace', stage: 2,
      lessons: [
        { id: 'bv1', title: 'Brahms vaggvisa, början', kind: 'phrase', song: 'vaggvisa', parts: [0, 1] },
        { id: 'bv2', title: 'Brahms vaggvisa, slutet', kind: 'phrase', song: 'vaggvisa', parts: [2, 3] },
        { id: 'bv3', title: 'Hela Brahms vaggvisa', kind: 'song', song: 'vaggvisa' },
        { id: 'bv4', title: 'Konsert: Brahms vaggvisa', kind: 'concert', song: 'vaggvisa' },
        { id: 'ag1', title: 'Amazing Grace, början', kind: 'phrase', song: 'amazing', parts: [0, 1] },
        { id: 'ag2', title: 'Amazing Grace, slutet', kind: 'phrase', song: 'amazing', parts: [2, 3] },
        { id: 'ag3', title: 'Hela Amazing Grace', kind: 'song', song: 'amazing' },
        { id: 'ag4', title: 'Konsert: Amazing Grace', kind: 'concert', song: 'amazing' },
      ],
    },
    {
      id: 'u5', needs: 'u4-skala', title: 'Den första svarta tangenten', sub: 'Nu tändas tusen juleljus', stage: 2, xmas: true,
      lessons: [
        {
          id: 'bb', title: 'Tonen {Bb}', kind: 'notes', staff: true, fresh: ['Bb4'], known: ['G4', 'A4', 'C5'],
          info: {
            title: 'En svart tangent',
            text: 'Nu är det dags för en svart tangent! Den som sitter mellan A och {H} heter {Bb}. I noterna ritas den på samma plats som {H}, med tecknet ♭ framför.',
            keys: ['Bb4'], staff: ['A4', 'Bb4', 'C5'],
          },
        },
        {
          id: 'flage', title: 'Handen flyttar till F', kind: 'patterns', fingers: 'F4',
          info: {
            title: 'Tummen på F',
            text: 'Flytta handen så att tummen vilar på F. Finger 4 hamnar då på den svarta tangenten {Bb} och lillfingret på höga C.',
            keys: ['F4', 'G4', 'A4', 'Bb4', 'C5'], fingers: 'F4',
          },
          items: [
            ['play', "F G A Bb | C'4"],
            ['play', "C' Bb A G | F4"],
            ['echo', "A Bb C'2"],
            ['play', "F A C' A | F4"],
            ['play', "C' C' Bb Bb | A2 F2"],
            ['tempo', "F G A Bb | C' Bb A G | F4", { bpm: 76 }],
          ],
        },
        { id: 'ju1', title: 'Nu tändas tusen juleljus, början', kind: 'phrase', song: 'juleljus', parts: [0] },
        { id: 'ju2', title: 'Nu tändas tusen juleljus, slutet', kind: 'phrase', song: 'juleljus', parts: [1] },
        { id: 'ju3', title: 'Hela Nu tändas tusen juleljus', kind: 'song', song: 'juleljus' },
        { id: 'ju4', title: 'Konsert: Nu tändas tusen juleljus', kind: 'concert', song: 'juleljus' },
      ],
    },
    {
      id: 'u21', needs: 'u5-flage', title: 'Du gamla, du fria', sub: 'Sveriges nationalsång', stage: 2,
      lessons: [
        { id: 'dg1', title: 'Du gamla, du fria, början', kind: 'phrase', song: 'dugamla', parts: [0, 1] },
        { id: 'dg2', title: 'Du gamla, du fria, slutet', kind: 'phrase', song: 'dugamla', parts: [2, 3] },
        { id: 'dg3', title: 'Hela Du gamla, du fria', kind: 'song', song: 'dugamla' },
        { id: 'dg4', title: 'Konsert: Du gamla, du fria', kind: 'concert', song: 'dugamla' },
      ],
    },
    {
      id: 'u6', needs: 'u5-flage', title: 'En julsång i tretakt', sub: 'We Wish You a Merry Christmas', stage: 2, xmas: true,
      lessons: [
        {
          id: 'atta', title: 'Åttondelar och tretakt', kind: 'patterns', time: 3,
          info: {
            title: 'Dubbelt så fort',
            text: 'Noter som sitter ihop med en balk, eller har en flagga, heter åttondelar. De är hälften så långa som vanliga fjärdedelar: två åttondelar får plats på ett taktslag. Den här låten går dessutom i tretakt – räkna 1, 2, 3.',
            keys: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4'],
          },
          items: [
            ['echo', 'F F- G- F'],
            ['play', 'F F- G- F | E3'],
            ['tempo', 'F F- G- F | E3', { bpm: 80 }],
            ['echo', 'F- G- F- E- D'],
            ['play', 'F F- G- F- E- | D3'],
            ['tempo', 'F F- G- F- E- | D D D | C3', { bpm: 80 }],
          ],
        },
        { id: 'ww1', title: 'We Wish You, början', kind: 'phrase', song: 'wewish', parts: [0, 1] },
        { id: 'ww2', title: 'We Wish You, slutet', kind: 'phrase', song: 'wewish', parts: [2, 3] },
        { id: 'ww3', title: 'Hela We Wish You a Merry Christmas', kind: 'song', song: 'wewish' },
        { id: 'ww4', title: 'Konsert: We Wish You a Merry Christmas', kind: 'concert', song: 'wewish' },
      ],
    },
    {
      id: 'u7', needs: 'u5-flage', title: 'Högre upp', sub: 'Noter med punkt och Stilla natt', stage: 2, xmas: true,
      lessons: [
        {
          id: 'hog', title: 'Höga D, E och F', kind: 'notes', staff: true, fresh: ['D5', 'E5', 'F5'], known: ['B4', 'C5'],
          info: {
            title: 'Ovanför höga C',
            text: 'Ovanför höga C fortsätter tangenterna likadant som förut: D, E och F. I noterna klättrar de vidare uppåt, förbi den fjärde linjen.',
            keys: ['D5', 'E5', 'F5'], staff: ['C5', 'D5', 'E5', 'F5'],
          },
        },
        {
          id: 'punkt', title: 'Noter med punkt', kind: 'patterns', time: 3,
          info: {
            title: 'Punkten gör noten längre',
            text: 'En punkt efter en not gör den hälften så lång till. En fjärdedel med punkt räcker ett och ett halvt slag – och åttondelen efteråt får skynda sig. Lång, kort, och så en vanlig.',
            keys: ['E4', 'G4', 'A4'],
          },
          items: [
            ['echo', 'G. A- G'],
            ['play', 'G. A- G | E3'],
            ['tempo', 'G. A- G | E3 | G. A- G | E3', { bpm: 72 }],
            ['echo', "C'. B- A"],
            ['play', "A2 A | C'. B- A | G3"],
            ['tempo', "A2 A | C'. B- A | G. A- G | E3", { bpm: 72 }],
          ],
        },
        { id: 'st1', title: 'Stilla natt, början', kind: 'phrase', song: 'stilla', parts: [0, 1] },
        { id: 'st2', title: 'Stilla natt, mitten', kind: 'phrase', song: 'stilla', parts: [2] },
        { id: 'st3', title: 'Stilla natt, slutet', kind: 'phrase', song: 'stilla', parts: [4, 5] },
        { id: 'st4', title: 'Hela Stilla natt', kind: 'song', song: 'stilla' },
        { id: 'st5', title: 'Konsert: Stilla natt', kind: 'concert', song: 'stilla' },
      ],
    },
    {
      id: 'u22', needs: 'u7-punkt', title: 'Visor av Alice Tegnér', sub: 'Bä, bä, vita lamm och Mors lilla Olle', stage: 2,
      lessons: [
        { id: 'ba1', title: 'Bä, bä, vita lamm, början', kind: 'phrase', song: 'baba', parts: [0] },
        { id: 'ba2', title: 'Bä, bä, vita lamm, slutet', kind: 'phrase', song: 'baba', parts: [2, 3] },
        { id: 'ba3', title: 'Hela Bä, bä, vita lamm', kind: 'song', song: 'baba' },
        { id: 'ba4', title: 'Konsert: Bä, bä, vita lamm', kind: 'concert', song: 'baba' },
        { id: 'ol1', title: 'Mors lilla Olle, början', kind: 'phrase', song: 'olle', parts: [0, 1] },
        { id: 'ol2', title: 'Mors lilla Olle, slutet', kind: 'phrase', song: 'olle', parts: [2, 3] },
        { id: 'ol3', title: 'Hela Mors lilla Olle', kind: 'song', song: 'olle' },
        { id: 'ol4', title: 'Konsert: Mors lilla Olle', kind: 'concert', song: 'olle' },
      ],
    },
    {
      id: 'u23', needs: 'u7-punkt', title: 'Svansjön', sub: 'Ur Tjajkovskijs balett', stage: 2,
      lessons: [
        { id: 'sv1', title: 'Svansjön, början', kind: 'phrase', song: 'svansjon', parts: [0] },
        { id: 'sv2', title: 'Svansjön, slutet', kind: 'phrase', song: 'svansjon', parts: [1] },
        { id: 'sv3', title: 'Hela Svansjön', kind: 'song', song: 'svansjon' },
        { id: 'sv4', title: 'Konsert: Svansjön', kind: 'concert', song: 'svansjon' },
      ],
    },
    {
      id: 'u24', needs: 'u7-punkt', title: 'Nyår och skolavslutning', sub: 'Auld Lang Syne och Den blomstertid nu kommer', stage: 2,
      lessons: [
        { id: 'au1', title: 'Auld Lang Syne, versen', kind: 'phrase', song: 'auld', parts: [0, 1] },
        { id: 'au2', title: 'Auld Lang Syne, refrängen', kind: 'phrase', song: 'auld', parts: [2, 3] },
        { id: 'au3', title: 'Hela Auld Lang Syne', kind: 'song', song: 'auld' },
        { id: 'au4', title: 'Konsert: Auld Lang Syne', kind: 'concert', song: 'auld' },
        { id: 'bt1', title: 'Den blomstertid nu kommer, början', kind: 'phrase', song: 'blomstertid', parts: [0] },
        { id: 'bt2', title: 'Den blomstertid nu kommer, slutet', kind: 'phrase', song: 'blomstertid', parts: [2, 3] },
        { id: 'bt3', title: 'Hela Den blomstertid nu kommer', kind: 'song', song: 'blomstertid' },
        { id: 'bt4', title: 'Konsert: Den blomstertid nu kommer', kind: 'concert', song: 'blomstertid' },
      ],
    },
    {
      id: 'u12', needs: 'u7-punkt', title: 'Sånger för ett kalas', sub: 'Ja, må hon leva och Happy Birthday', stage: 2,
      lessons: [
        { id: 'jm1', title: 'Ja, må hon leva, början', kind: 'phrase', song: 'jama', parts: [0] },
        { id: 'jm2', title: 'Ja, må hon leva, slutet', kind: 'phrase', song: 'jama', parts: [1] },
        { id: 'jm3', title: 'Hela Ja, må hon leva', kind: 'song', song: 'jama' },
        { id: 'jm4', title: 'Konsert: Ja, må hon leva', kind: 'concert', song: 'jama' },
        { id: 'hb1', title: 'Happy Birthday, början', kind: 'phrase', song: 'happy', parts: [0, 1] },
        { id: 'hb2', title: 'Happy Birthday, slutet', kind: 'phrase', song: 'happy', parts: [2, 3] },
        { id: 'hb3', title: 'Hela Happy Birthday', kind: 'song', song: 'happy' },
        { id: 'hb4', title: 'Konsert: Happy Birthday', kind: 'concert', song: 'happy' },
      ],
    },
    {
      id: 'u13', needs: 'u7-punkt', title: 'Broder Jakob', sub: 'En kanon från Frankrike', stage: 2,
      lessons: [
        { id: 'bk1', title: 'Broder Jakob, början', kind: 'phrase', song: 'jakob', parts: [0, 1] },
        { id: 'bk2', title: 'Broder Jakob, slutet', kind: 'phrase', song: 'jakob', parts: [2, 3] },
        { id: 'bk3', title: 'Hela Broder Jakob', kind: 'song', song: 'jakob' },
        { id: 'bk4', title: 'Konsert: Broder Jakob', kind: 'concert', song: 'jakob' },
      ],
    },
    {
      id: 'u25', needs: 'u7-punkt', title: 'Två danser', sub: 'Korobejniki och en menuett', stage: 2,
      lessons: [
        { id: 'kb1', title: 'Korobejniki, början', kind: 'phrase', song: 'korobejniki', parts: [0] },
        { id: 'kb2', title: 'Korobejniki, slutet', kind: 'phrase', song: 'korobejniki', parts: [1] },
        { id: 'kb3', title: 'Hela Korobejniki', kind: 'song', song: 'korobejniki' },
        { id: 'kb4', title: 'Konsert: Korobejniki', kind: 'concert', song: 'korobejniki' },
        { id: 'mn1', title: 'Menuetten, början', kind: 'phrase', song: 'menuett', parts: [0, 1] },
        { id: 'mn2', title: 'Menuetten, slutet', kind: 'phrase', song: 'menuett', parts: [3] },
        { id: 'mn3', title: 'Hela menuetten', kind: 'song', song: 'menuett' },
        { id: 'mn4', title: 'Konsert: Menuetten', kind: 'concert', song: 'menuett' },
      ],
    },
    {
      id: 'u16', needs: 'u7-punkt', title: 'Till Elise', sub: 'Två svarta tangenter och en berömd början', stage: 2,
      lessons: [
        {
          id: 'diss', title: 'Tonerna {D#} och {G#}', kind: 'notes', staff: true, fresh: ['D#5', 'G#4'], known: ['D5', 'E5', 'A4'],
          info: {
            title: 'Två svarta tangenter till',
            text: 'Mellan höga D och E sitter {D#}, och mellan G och A sitter {G#}. Tecknet ♯ framför en not säger att du ska ta den svarta tangenten till höger. Tecknet ♮ säger att det är den vita som gäller igen.',
            keys: ['D#5', 'G#4'], staff: ['D5', 'D#5', 'G4', 'G#4'],
          },
        },
        { id: 'el1', title: 'Till Elise, början', kind: 'phrase', song: 'elise', parts: [0, 1] },
        { id: 'el2', title: 'Till Elise, slutet', kind: 'phrase', song: 'elise', parts: [2, 3] },
        { id: 'el3', title: 'Hela början av Till Elise', kind: 'song', song: 'elise' },
        { id: 'el4', title: 'Konsert: Till Elise', kind: 'concert', song: 'elise' },
      ],
    },
    {
      id: 'u8', needs: 'u7-punkt', title: 'En svart tangent till', sub: 'Sankta Lucia', stage: 2, xmas: true,
      lessons: [
        {
          id: 'fiss', title: 'Tonen {F#}', kind: 'notes', staff: true, fresh: ['F#4'], known: ['E4', 'F4', 'G4'],
          info: {
            title: 'Mellan F och G',
            text: 'Den svarta tangenten mellan F och G heter {F#}. I noterna ritas den på samma plats som F, med tecknet ♯ framför.',
            keys: ['F#4'], staff: ['F4', 'F#4', 'G4'],
          },
        },
        { id: 'lu1', title: 'Sankta Lucia, början', kind: 'phrase', song: 'lucia', parts: [0] },
        { id: 'lu2', title: 'Sankta Lucia, andra delen', kind: 'phrase', song: 'lucia', parts: [1] },
        { id: 'lu3', title: 'Sankta Lucia, tredje delen', kind: 'phrase', song: 'lucia', parts: [2] },
        { id: 'lu4', title: 'Sankta Lucia, slutet', kind: 'phrase', song: 'lucia', parts: [3] },
        { id: 'lu5', title: 'Hela Sankta Lucia', kind: 'song', song: 'lucia' },
        { id: 'lu6', title: 'Konsert: Sankta Lucia', kind: 'concert', song: 'lucia' },
      ],
    },
    {
      id: 'u26', needs: 'u8-fiss', title: 'Fler visor av Alice Tegnér', sub: 'Videvisan och Ekorrn satt i granen', stage: 2,
      lessons: [
        { id: 'vi1', title: 'Videvisan, början', kind: 'phrase', song: 'videvisan', parts: [0, 1] },
        { id: 'vi2', title: 'Videvisan, slutet', kind: 'phrase', song: 'videvisan', parts: [2, 3] },
        { id: 'vi3', title: 'Hela Videvisan', kind: 'song', song: 'videvisan' },
        { id: 'vi4', title: 'Konsert: Videvisan', kind: 'concert', song: 'videvisan' },
        { id: 'ek1', title: 'Ekorrn satt i granen, början', kind: 'phrase', song: 'ekorrn', parts: [0, 1] },
        { id: 'ek2', title: 'Ekorrn satt i granen, slutet', kind: 'phrase', song: 'ekorrn', parts: [2, 3] },
        { id: 'ek3', title: 'Hela Ekorrn satt i granen', kind: 'song', song: 'ekorrn' },
        { id: 'ek4', title: 'Konsert: Ekorrn satt i granen', kind: 'concert', song: 'ekorrn' },
      ],
    },
    {
      id: 'u27', needs: 'u8-fiss', title: 'I bergakungens sal', sub: 'Trollen smyger närmare', stage: 2,
      lessons: [
        { id: 'bg1', title: 'I bergakungens sal, början', kind: 'phrase', song: 'bergakungen', parts: [0] },
        { id: 'bg2', title: 'I bergakungens sal, slutet', kind: 'phrase', song: 'bergakungen', parts: [1] },
        { id: 'bg3', title: 'Hela I bergakungens sal', kind: 'song', song: 'bergakungen' },
        { id: 'bg4', title: 'Konsert: I bergakungens sal', kind: 'concert', song: 'bergakungen' },
      ],
    },
    {
      id: 'u9', needs: 'u8', title: 'Räven raskar över isen', sub: 'En sånglek runt granen', stage: 2, xmas: true,
      lessons: [
        { id: 'ra1', title: 'Räven raskar över isen, början', kind: 'phrase', song: 'raven', parts: [0] },
        { id: 'ra2', title: 'Räven raskar över isen, mitten', kind: 'phrase', song: 'raven', parts: [1] },
        { id: 'ra3', title: 'Räven raskar över isen, slutet', kind: 'phrase', song: 'raven', parts: [2] },
        { id: 'ra4', title: 'Hela Räven raskar över isen', kind: 'song', song: 'raven' },
        { id: 'ra5', title: 'Konsert: Räven raskar över isen', kind: 'concert', song: 'raven' },
      ],
    },
    {
      id: 'u10', needs: 'u9', title: 'Hej tomtegubbar', sub: 'En polska till jul', stage: 2, xmas: true,
      lessons: [
        { id: 'ht1', title: 'Hej tomtegubbar, början', kind: 'phrase', song: 'tomtegubbar', parts: [0] },
        { id: 'ht2', title: 'Hej tomtegubbar, mitten', kind: 'phrase', song: 'tomtegubbar', parts: [2] },
        { id: 'ht3', title: 'Hela Hej tomtegubbar', kind: 'song', song: 'tomtegubbar' },
        { id: 'ht4', title: 'Konsert: Hej tomtegubbar', kind: 'concert', song: 'tomtegubbar' },
      ],
    },
    {
      id: 'u11', needs: 'u10', title: 'Nu är det jul igen', sub: 'Ner under mellersta C', stage: 2, xmas: true,
      lessons: [
        {
          id: 'laga', title: 'Låga A', kind: 'notes', staff: true, fresh: ['A3'], known: ['C4', 'D4', 'E4'],
          info: {
            title: 'Under mellersta C',
            text: 'Tangenterna fortsätter till vänster om mellersta C också: först kommer {H} och sedan A. Det är låga A, en oktav under det A du redan kan. I noterna sitter låga A under C, på ett andra litet streck.',
            keys: ['A3'], staff: ['A3', 'C4'],
          },
        },
        {
          id: 'hopp', title: 'Ner och upp igen', kind: 'patterns', time: 3,
          info: {
            title: 'Ett hopp nedåt',
            text: 'Nu är det jul igen börjar på F och hoppar ner till C och låga A – och sedan upp till C igen. Låt handen följa med, eller ta de låga tonerna med vänster hand.',
            keys: ['A3', 'C4', 'F4'],
          },
          items: [
            ['echo', 'C A, C'],
            ['play', 'F C A, | C F2'],
            ['echo', 'F- F- F- C- A,- C-'],
            ['play', 'F- F- F- C- A,- C- | F3'],
            ['play', "F- E- F- G- A- Bb- | C'3"],
            ['tempo', "F- F- F- C- A,- C- | F- E- F- G- A- Bb- | C'3", { bpm: 72 }],
          ],
        },
        { id: 'nj1', title: 'Nu är det jul igen, början', kind: 'phrase', song: 'juligen', parts: [0] },
        { id: 'nj2', title: 'Nu är det jul igen, slutet', kind: 'phrase', song: 'juligen', parts: [2] },
        { id: 'nj3', title: 'Hela Nu är det jul igen', kind: 'song', song: 'juligen' },
        { id: 'nj4', title: 'Konsert: Nu är det jul igen', kind: 'concert', song: 'juligen' },
      ],
    },
  ];

  /* Every lesson in the order they are shown: { id, unit, lesson, index,
     after } - after is the lesson that opens it (null: always open). */
  const ORDER = [];
  for (const unit of UNITS) {
    const whole = UNITS.find(u => u.id === unit.needs);
    let after = whole ? `${whole.id}-${whole.lessons[whole.lessons.length - 1].id}` : unit.needs || null;
    for (const lesson of unit.lessons) {
      const id = `${unit.id}-${lesson.id}`;
      ORDER.push({ id, unit, lesson, index: ORDER.length, after });
      after = id;
    }
  }

  function lessonById(id) {
    return ORDER.find(e => e.id === id) || null;
  }

  /* Christmas songs belong to the days from the middle of November to
     Knut, the thirteenth of January. day: '2026-12-22'. */
  function isXmas(day) {
    const d = String(day).slice(5);
    return d >= '11-15' || d <= '01-13';
  }

  /* Whether a lesson is on a Christmas song, and not on what the song needs. */
  function ofXmas(entry) {
    const song = entry.lesson.song && songById(entry.lesson.song);
    return !!song && !!song.xmas;
  }

  /**
   * The lesson to do next. done(id): whether a lesson is finished; at: the
   * lesson finished last; day: today. On with the unit under way - but a
   * Christmas song not yet begun is left for Christmas. Then the first lesson
   * that is on a song of the season, or on the way to one: Christmas songs
   * before Christmas, the others the rest of the year. Then whatever is open.
   */
  function nextLesson(done, at, day) {
    const waiting = ORDER.filter(e => !done(e.id) && (!e.after || done(e.after)));
    const xmas = isXmas(day);
    const here = lessonById(at);
    const on = here && waiting.find(e => e.unit === here.unit);
    if (on && (xmas || !ofXmas(on) || on.lesson.song === here.lesson.song)) return on;
    const way = new Set();
    for (const song of ORDER) {
      if (!song.lesson.song || ofXmas(song) !== xmas) continue;
      for (let e = song; e && !done(e.id) && !way.has(e); e = lessonById(e.after)) way.add(e);
    }
    return waiting.find(e => way.has(e)) || on || waiting[0] || null;
  }

  /**
   * What the finished lessons have taught: { keys, read }, each a list of
   * { note, clef } from low to high - keys to find by name, and those of
   * them that are read from the staff too.
   */
  function taught(done) {
    const keys = new Map();
    const read = new Map();
    for (const e of ORDER) {
      const l = e.lesson;
      if (!done(e.id) || (l.kind !== 'notes' && l.kind !== 'read')) continue;
      const clef = l.clef || 'treble';
      for (const p of l.fresh || l.notes) {
        const n = pitch(p);
        if (!keys.has(n.midi)) keys.set(n.midi, { note: n, clef });
        if (l.kind === 'read' || l.staff) read.set(`${clef}${n.midi}`, { note: n, clef });
      }
    }
    const byKey = (a, b) => a.note.midi - b.note.midi;
    return { keys: [...keys.values()].sort(byKey), read: [...read.values()].sort(byKey) };
  }

  /* Notes an octave (or more) higher or lower. */
  function shifted(notes, octaves) {
    if (!octaves) return notes;
    return notes.map(n => (n.rest ? n : Object.assign({}, n, { octave: n.octave + octaves, midi: n.midi + 12 * octaves, step: n.step + 7 * octaves })));
  }

  /* ── The exercises of a lesson ────────────────────────────────────────── */

  /* A small generator of the same numbers every time, from a seed. */
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  function shuffled(list, r) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /* Quarter notes, the last one long: a little tune out of single pitches. */
  function line(pitches, time) {
    const text = pitches.map((p, i) => {
      const n = typeof p === 'string' ? pitch(p) : p;
      let tok = n.letter + (n.acc > 0 ? '#' : n.acc < 0 ? 'b' : '');
      for (let k = n.octave; k > 4; k--) tok += "'";
      for (let k = n.octave; k < 4; k++) tok += ',';
      return tok + (i === pitches.length - 1 ? '2' : '');
    }).join(' ');
    return parse(text, { time: time || 4 }).notes;
  }

  /* A walk of `length` steps among the pool, by step or skip, that holds
     at least one of the notes in `must`. */
  function walk(pool, must, length, r) {
    const sorted = pool.slice().sort((a, b) => a.midi - b.midi);
    for (let attempt = 0; attempt < 40; attempt++) {
      let k = Math.floor(r() * sorted.length);
      const out = [sorted[k]];
      while (out.length < length) {
        const move = [-2, -1, -1, 1, 1, 2][Math.floor(r() * 6)];
        const next = Math.max(0, Math.min(sorted.length - 1, k + move));
        if (next === k) continue;
        k = next;
        out.push(sorted[k]);
      }
      if (out.some(n => must.some(m => m.midi === n.midi))) return out;
    }
    return must.slice(0, length);
  }

  /* The answer and two or three other names from the pool, mixed. */
  function choices(target, pool, r) {
    const others = shuffled(pool.filter(n => n.midi !== target.midi), r).slice(0, 3);
    // Too few to choose among: neighbours on the keyboard fill up.
    for (const d of [1, -1, 2, -2, 3]) {
      if (others.length >= 2) break;
      const n = fromMidi(target.midi + d);
      if (n.acc === 0 && !others.some(q => q.midi === n.midi)) others.push(n);
    }
    return shuffled([target, ...others], r);
  }

  /* Where to cut a part in two: the bar line nearest its middle. */
  function halves(notes) {
    if (notes.length < 6) return null;
    const first = notes[0].start;
    const total = notes[notes.length - 1].start + notes[notes.length - 1].beats - first;
    let best = -1;
    for (let i = 2; i < notes.length - 1; i++) {
      if (notes[i].bar === notes[i - 1].bar) continue;
      if (best < 0 || Math.abs(notes[i].start - first - total / 2) < Math.abs(notes[best].start - first - total / 2)) best = i;
    }
    return best < 0 ? null : [notes.slice(0, best), notes.slice(best)];
  }

  /**
   * The exercises of a lesson: a list of
   *
   *   { type: 'info', title, text, keys, staff, fingers, listen }
   *   { type: 'find', note, hint, staff, letters }
   *   { type: 'name', note, from: 'key'|'staff', choices }
   *   { type: 'echo' | 'play', notes, letters, hint, fingers, fing, time }
   *   { type: 'tempo', notes, bpm, letters, fingers, fing, time, grade }
   *
   * and in a lesson for the left hand each of them has clef: 'bass' and
   * left: true besides. Those made of a song's notes have its songId, and each
   * note its place in the song (i), unless they are played in another octave.
   *
   * opts.seed varies the random parts (the page passes how many times the
   * lesson has been done); opts.own is the list of the player's own songs.
   */
  function buildLesson(id, opts) {
    const entry = lessonById(id);
    if (!entry) return [];
    const o = opts || {};
    const { unit, lesson } = entry;
    const stage = unit.stage;
    const r = rng(hash(`${id}/${o.seed || 0}`));
    const ex = [];
    const info = lesson.info ? {
      type: 'info',
      title: lesson.info.title,
      text: lesson.info.text,
      keys: (lesson.info.keys || []).map(pitch),
      staff: (lesson.info.staff || []).map(pitch),
      fingers: lesson.info.fingers ? pitch(lesson.info.fingers).midi : null,
    } : null;
    const hand = {};
    if (lesson.clef) hand.clef = lesson.clef;
    if (lesson.left) hand.left = true;

    if (lesson.kind === 'notes') {
      const fresh = lesson.fresh.map(pitch);
      const known = lesson.known.map(pitch);
      const pool = [...known, ...fresh];
      const staff = !!lesson.staff;
      ex.push(info);
      for (const n of fresh) ex.push({ type: 'find', note: n, hint: true, staff, letters: true });
      for (const n of shuffled([...fresh, ...shuffled(known, r).slice(0, 2)], r)) {
        ex.push({ type: 'find', note: n, hint: false, staff, letters: false });
      }
      for (const n of shuffled(fresh, r).slice(0, 2)) {
        ex.push({ type: 'name', note: n, from: staff ? 'staff' : 'key', choices: choices(n, pool, r) });
      }
      if (pool.length >= 3) {
        ex.push({ type: 'echo', notes: line(walk(pool, fresh, 3, r)), letters: true, hint: false, time: 4 });
        ex.push({ type: 'echo', notes: line(walk(pool, fresh, 4, r)), letters: true, hint: false, time: 4 });
      }
      const sorted = pool.slice().sort((a, b) => a.midi - b.midi);
      const tune = sorted.length >= 3 ? [...sorted, ...sorted.slice(0, -1).reverse()] : [...sorted, ...sorted];
      ex.push({ type: 'play', notes: line(tune.slice(0, 9)), letters: !staff, hint: stage === 0, time: 4 });
    } else if (lesson.kind === 'read') {
      const notes = lesson.notes.map(pitch);
      const pool = lesson.pool.map(pitch);
      ex.push(info);
      for (const n of notes) ex.push({ type: 'find', note: n, hint: true, staff: true, letters: true });
      for (const n of shuffled(notes, r)) ex.push({ type: 'name', note: n, from: 'staff', choices: choices(n, pool, r) });
      for (const n of shuffled(pool, r).slice(0, 3)) ex.push({ type: 'find', note: n, hint: false, staff: true, letters: false });
      for (const n of shuffled(pool, r).slice(0, 2)) ex.push({ type: 'name', note: n, from: 'staff', choices: choices(n, pool, r) });
      ex.push({ type: 'play', notes: line(walk(pool, notes, 5, r)), letters: false, hint: false, time: 4 });
    } else if (lesson.kind === 'patterns') {
      const time = lesson.time || 4;
      const fingers = lesson.fingers ? pitch(lesson.fingers).midi : null;
      ex.push(info);
      for (const [type, text, more] of lesson.items) {
        const m = more || {};
        ex.push({
          type,
          notes: parse(text, { time }).notes,
          letters: true,
          hint: type === 'play' && stage === 0,
          fingers,
          fing: m.fing || null,
          bpm: m.bpm || 80,
          time,
        });
      }
    } else {
      const song = songById(lesson.song, o.own);
      if (!song) return [];
      const time = song.time || 4;
      const octave = lesson.octave || 0;
      const fingers = song.fingers ? pitch(song.fingers).midi + 12 * octave : null;
      // Which song it is, where the notes are the song's own and not an octave off.
      const base = { time, fingers, songId: octave ? null : song.id };
      const all = shifted(partNotes(song), octave);
      if (lesson.kind === 'phrase') {
        const joined = shifted(partNotes(song, lesson.parts), octave);
        ex.push({
          type: 'info', title: lesson.title, listen: joined, time, fingers, keys: [], staff: [],
          text: 'Lyssna först på hur det låter. Sedan spelar du en liten bit i taget.',
        });
        for (const p of lesson.parts) {
          const notes = shifted(partNotes(song, [p]), octave);
          const cut = halves(notes);
          if (cut) {
            ex.push(Object.assign({ type: 'echo', notes: cut[0], letters: true, hint: stage === 0 }, base));
            ex.push(Object.assign({ type: 'echo', notes: cut[1], letters: true, hint: stage === 0 }, base));
          } else {
            ex.push(Object.assign({ type: 'echo', notes, letters: true, hint: stage === 0 }, base));
          }
          ex.push(Object.assign({ type: 'play', notes, letters: true, hint: stage === 0 }, base));
          ex.push(Object.assign({ type: 'play', notes, letters: stage < 2, hint: false, again: true }, base));
        }
        ex.push(Object.assign({ type: 'tempo', notes: joined, letters: stage < 2, bpm: Math.round(song.bpm * 0.7) }, base));
        if (lesson.whole) {
          ex.push(Object.assign({ type: 'play', notes: all, letters: stage < 2, hint: false, whole: true }, base));
          ex.push(Object.assign({ type: 'tempo', notes: all, letters: stage < 2, bpm: Math.round(song.bpm * 0.75) }, base));
        }
      } else if (lesson.kind === 'song') {
        ex.push({
          type: 'info', title: lesson.title, listen: all, time, fingers, keys: [], staff: [],
          text: 'Nu sätter vi ihop alla delarna. Lyssna gärna först – och spela sedan hela låten i din egen takt.',
        });
        ex.push(Object.assign({ type: 'play', notes: all, letters: stage < 2, hint: false, whole: true }, base));
        ex.push(Object.assign({ type: 'tempo', notes: all, letters: stage < 2, bpm: Math.round(song.bpm * 0.8) }, base));
      } else if (lesson.kind === 'concert') {
        ex.push({
          type: 'info', title: lesson.title, keys: [], staff: [], time, fingers,
          text: 'Dags för konsert! Sätt dig bra, lyssna på inräkningen och spela hela låten i takt. Ju fler toner som kommer rätt och i tid, desto fler stjärnor.',
        });
        ex.push(Object.assign({ type: 'tempo', notes: all, letters: stage < 2, bpm: song.bpm, grade: true }, base));
      }
    }
    return ex.filter(Boolean).map(x => Object.assign(x, hand));
  }

  /* The notes of a list of exercises that are played: for counting. */
  function sounding(notes) {
    return notes.filter(n => !n.rest);
  }

  return {
    pitch, fromMidi, nameOf, sayName, fillNames, parse, fromUser, userToken,
    SONGS, UNITS, ORDER, songById, songNotes, partNotes, lessonById, buildLesson,
    isXmas, ofXmas, nextLesson, taught, shifted, line, walk, choices, shuffled, halves, sounding, rng, hash,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = PN_SONGS;

/* ==========================================================================
   GITARR - WHAT THE STRINGS ARE TUNED TO, AND WHAT THEY ARE CALLED

   The tunings to choose from, one of the player's own, the capo and the
   concert pitch, and the words for the strings. As everywhere in gitarr/,
   string 0 is the low one (the sixth) and notes are MIDI numbers: 69 is the
   A of 440 Hz, a semitone is 1.

     LIST              the tunings, in the order they are shown
     make(settings)    everything the page needs of the tuning chosen: per
                       string the note it is called by, the pitch it is to
                       have (the capo raises that, not the name), and the
                       words for it
     note(midi, how)   { letter, sign, octave, text }
     caution(midi)     what to look out for with a tuning, or ''
     next(tuned, from) the string to go on with, one after the other
     soundsLike(...)   another string that a reading far out may well be
     clean(raw)        settings from storage, each a value the page knows
   ========================================================================== */

const GT_TUNINGS = (() => {
  'use strict';

  const P = typeof GT_PITCH !== 'undefined' ? GT_PITCH : require('./gitarr-pitch.js');

  const STANDARD = Object.freeze(P.STRINGS.map(s => s.midi));       // E2 A2 D3 G3 B3 E4

  const LIST = Object.freeze([
    { id: 'standard', group: 'Vanliga', name: 'Standard', midi: [40, 45, 50, 55, 59, 64] },
    { id: 'drop-d', group: 'Vanliga', name: 'Drop D', midi: [38, 45, 50, 55, 59, 64] },
    { id: 'double-drop-d', group: 'Vanliga', name: 'Dubbel drop D', midi: [38, 45, 50, 55, 59, 62] },
    { id: 'dadgad', group: 'Vanliga', name: 'DADGAD', midi: [38, 45, 50, 55, 57, 62] },
    { id: 'open-g', group: 'Öppna', name: 'Öppen G', midi: [38, 43, 50, 55, 59, 62] },
    { id: 'open-d', group: 'Öppna', name: 'Öppen D', midi: [38, 45, 50, 54, 57, 62] },
    { id: 'open-c', group: 'Öppna', name: 'Öppen C', midi: [36, 43, 48, 55, 60, 64] },
    { id: 'open-e', group: 'Öppna', name: 'Öppen E', midi: [40, 47, 52, 56, 59, 64], instead: 'Öppen D' },
    { id: 'open-a', group: 'Öppna', name: 'Öppen A', midi: [40, 45, 52, 57, 61, 64], instead: 'Öppen G' },
    { id: 'half-down', group: 'Lägre', name: 'Halvton ned', midi: [39, 44, 49, 54, 58, 63], flats: true },
    { id: 'whole-down', group: 'Lägre', name: 'Helton ned', midi: [38, 43, 48, 53, 57, 62] },
    { id: 'drop-c', group: 'Lägre', name: 'Drop C', midi: [36, 43, 48, 53, 57, 62] },
  ].map(t => Object.freeze(Object.assign(t, { midi: Object.freeze(t.midi) }))));

  const OWN = 'own';                 // the player's own tuning...
  const NOTES = 'notes';             // ...and any note at all, with no strings
  const DOWN = 7, UP = 5;            // how far one's own strings go from standard
  const A4_LOW = 415, A4_HIGH = 466, CAPO_HIGH = 9;

  /* The defaults, and all the settings there are. */
  const SETTINGS = Object.freeze({
    tuning: 'standard', own: STANDARD, capo: 0, a4: 440,
    order: false,                    // one string after the other
    head: '3+3',                     // or '6': the keys in one row
    lefty: false, reverse: false,
    h: false,                        // the note under C is called H, not B
    fine: false,                     // in tune within 2 cents, not 5
    chime: false,                    // a sound when a string is in tune
    mic: '',                         // the microphone's id, or '' for the browser's own choice
  });

  const whole = (v, low, high, other) => (Number.isInteger(v) && v >= low && v <= high ? v : other);

  function clean(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const known = r.tuning === OWN || r.tuning === NOTES || LIST.some(t => t.id === r.tuning);
    const own = Array.isArray(r.own) && r.own.length === 6
      ? STANDARD.map((m, i) => whole(r.own[i], m - DOWN, m + UP, m)) : STANDARD.slice();
    return {
      tuning: known ? r.tuning : SETTINGS.tuning,
      own,
      capo: whole(r.capo, 0, CAPO_HIGH, 0),
      a4: whole(r.a4, A4_LOW, A4_HIGH, 440),
      order: r.order === true,
      head: r.head === '6' ? '6' : '3+3',
      lefty: r.lefty === true,
      reverse: r.reverse === true,
      h: r.h === true,
      fine: r.fine === true,
      chime: r.chime === true,
      mic: typeof r.mic === 'string' && r.mic.length <= 200 ? r.mic : '',
    };
  }

  /* ── Names ────────────────────────────────────────────────────────────── */

  const SHARPS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

  /* With `h` the note under C is H, as Swedish tradition has it. The note
     under that stays B♭ (or A♯): a plain B would mean it to one reader and
     H to another. */
  function note(midi, how) {
    const o = how || {};
    let text = (o.flats ? FLATS : SHARPS)[((midi % 12) + 12) % 12];
    if (o.h && text === 'B') text = 'H';
    return { letter: text.charAt(0), sign: text.slice(1), octave: Math.floor(midi / 12) - 1, text };
  }

  const ORDINAL = Object.freeze(['', '1:a', '2:a', '3:e', '4:e', '5:e', '6:e']);
  const HYPHEN = '\u2011';           // one that never breaks the line

  /* The strings in running text. Strings of the same letter are told apart:
     låga E-strängen, mellersta D-strängen, or by number where there are more
     than three of them or two of the very same pitch. */
  function labels(midi, how) {
    const text = midi.map(m => note(m, how).text);
    return midi.map((m, i) => {
      const same = midi.filter((x, k) => text[k] === text[i]).sort((a, b) => a - b);
      if (same.length === 1) return `${text[i]}${HYPHEN}strängen`;
      const words = same.length === 2 ? ['låga', 'höga'] : ['låga', 'mellersta', 'höga'];
      if (same.length > 3 || new Set(same).size < same.length) return `${ORDINAL[6 - i]} strängen`;
      return `${words[same.indexOf(m)]} ${text[i]}${HYPHEN}strängen`;
    });
  }

  /* ── The tuning chosen ────────────────────────────────────────────────── */

  function make(settings) {
    const s = Object.assign({}, SETTINGS, settings || {});
    const given = LIST.find(t => t.id === s.tuning) || null;
    const free = s.tuning === NOTES, capo = free ? 0 : s.capo;
    const midi = (s.tuning === OWN ? s.own : given ? given.midi : STANDARD).slice();
    const how = { h: s.h, flats: !!(given && given.flats) };
    const label = labels(midi, how);
    const strings = midi.map((m, i) => ({
      n: 6 - i,
      midi: m,
      note: note(m, how),
      sounds: m + capo,                                    // with the capo on
      freq: P.noteFreq(m + capo, s.a4),
      label: label[i],
      ordinal: `${ORDINAL[6 - i]} strängen`,
    }));
    return {
      id: s.tuning,
      name: free ? 'Alla toner' : s.tuning === OWN ? 'Egen' : given ? given.name : 'Standard',
      free, how, a4: s.a4, capo, strings,
      letters: strings.map(x => x.note.text),
    };
  }

  /* What a string is stretched to decides whether it holds: a steel string
     goes a semitone or two above its note, not much more. */
  function caution(id, midi) {
    const up = midi.map((m, i) => m - STANDARD[i]), high = Math.max(...up), low = Math.min(...up);
    const tuning = LIST.find(t => t.id === id);
    if (high > 2) return 'En sträng som spänns mer än två halvtoner över standard kan gå av.';
    if (high > 0) {
      const many = up.filter(v => v > 0).length > 1 ? 'Några strängar' : 'En sträng';
      if (high === 1) return `${many} spänns en halvton över standard. Stäm upp långsamt.`;
      return `${many} spänns hårdare än i standard och kan gå av.`
        + (tuning && tuning.instead ? ` ${tuning.instead} med capo på band 2 ger samma toner utan den risken.` : '');
    }
    if (low < -3) return 'Så här låga strängar blir slappa. Tjockare strängar passar bättre.';
    return '';
  }

  /* ── One after the other ──────────────────────────────────────────────── */

  /* The first string after `from` that is not tuned yet, round to the start;
     -1 when all are. */
  function next(tuned, from) {
    for (let k = 1; k <= tuned.length; k++) {
      const i = (from + k + tuned.length) % tuned.length;
      if (!tuned[i]) return i;
    }
    return -1;
  }

  /* A reading far from the string listened for: is it another string, very
     nearly in tune? Then that one was probably plucked, and turning the key
     of the first could break it. Returns that string, or -1. */
  function soundsLike(i, cents, sounding) {
    if (Math.abs(cents) < 150) return -1;
    let best = -1, off = 60;
    for (let k = 0; k < sounding.length; k++) {
      const c = Math.abs(cents + 100 * (sounding[i] - sounding[k]));
      if (k !== i && c < off) { best = k; off = c; }
    }
    return best;
  }

  return {
    LIST, STANDARD, SETTINGS, OWN, NOTES, DOWN, UP, A4_LOW, A4_HIGH, CAPO_HIGH, ORDINAL,
    clean, note, labels, make, caution, next, soundsLike,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = GT_TUNINGS;

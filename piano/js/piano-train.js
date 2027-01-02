/* ==========================================================================
   PIANO - WHAT TO PRACTISE

   The choices behind piano.html's practice, apart from the page, so they can
   be tested in Node (piano/tests):

     answer, strength   how well each note on the staff is read, from the
                        answers so far;
     review             the day's repetition: the notes read worst, a phrase
                        by ear and a piece of a song learnt before;
     chase              the notes of a minute's note hunt;
     copycat            the notes of the copying game, one more each round;
     LADDER, climb      the tempo ladder: up a step when it went well;
     timing             how each note of a run in time came: right, early,
                        late or missed;
     chunks, drill      the bars that went wrong, to practise by themselves.

   Everything drawn by lot comes from a seed, so that a test can ask for the
   same draw twice.
   ========================================================================== */

const PN_TRAIN = (() => {
  'use strict';

  const S = typeof PN_SONGS !== 'undefined' ? PN_SONGS : require('./piano-songs.js');

  /* ── How well a note is read ──────────────────────────────────────────── */

  /*
     skill holds one entry a note and clef, under 't67' or 'b48' (treble or
     bass, and the key): { s, n, day } - s the share of right answers, the
     latest ones counting most, n the number of answers, day the last one.
  */
  const keyOf = (midi, clef) => `${clef === 'bass' ? 'b' : 't'}${midi}`;

  function answer(skill, key, ok, day) {
    const old = skill[key];
    const s = old ? old.s + ((ok ? 1 : 0) - old.s) / 3 : ok ? 0.7 : 0.2;
    skill[key] = { s: Math.round(s * 1000) / 1000, n: (old ? old.n : 0) + 1, day };
    return skill[key];
  }

  function daysBetween(from, to) {
    const at = d => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd); };
    return Math.max(0, Math.round((at(to) - at(from)) / 86400000));
  }

  /* 0 never asked, 1 sure. What is not asked for fades: by half in 30 days. */
  function strength(skill, key, day) {
    const e = skill[key];
    return e ? e.s * Math.pow(0.5, daysBetween(e.day, day) / 30) : 0;
  }

  /* The five notes everybody begins with, for somebody who has learnt none. */
  const FIRST = ['C4', 'D4', 'E4', 'F4', 'G4'].map(p => ({ note: S.pitch(p), clef: 'treble' }));

  /* The notes to ask for, the ones read worst first; r breaks the ties. */
  function weakest(list, skill, day, r) {
    return list.map(e => ({ e, w: strength(skill, keyOf(e.note.midi, e.clef), day) + 0.12 * r() }))
      .sort((a, b) => a.w - b.w).map(x => x.e);
  }

  /* ── The day's repetition ─────────────────────────────────────────────── */

  /* A piece of a song learnt before: the part with the most notes missed
     last time, or, with none missed, one drawn by lot. */
  function pieceOf(songs, r) {
    let best = null;
    for (const { song, hard } of songs) {
      const notes = S.songNotes(song).notes;
      const missed = new Map();
      for (const i of hard || []) if (notes[i]) missed.set(notes[i].part, (missed.get(notes[i].part) || 0) + 1);
      for (const [part, n] of missed) if (!best || n > best.n) best = { song, part, n };
    }
    if (!best && songs.length) {
      const { song } = songs[Math.floor(r() * songs.length)];
      best = { song, part: Math.floor(r() * S.songNotes(song).parts), n: 0 };
    }
    return best;
  }

  /**
   * The exercises of a day's repetition, for buildLesson's reader: at most
   * ten. o: { keys, read } from S.taught, skill, songs [{ song, hard }] the
   * songs learnt so far, day, seed. Nothing taught gives nothing. The piece of
   * a song has letters under its notes until all of them have been read from
   * the staff.
   */
  function review(o) {
    if (!o.keys.length) return [];
    const r = S.rng(S.hash(`repetition/${o.day}/${o.seed || 0}`));
    const ex = [];
    const reads = o.read.length >= 3;
    const ask = reads ? weakest(o.read, o.skill, o.day, r).slice(0, 5) : S.shuffled(o.keys, r).slice(0, 4);
    const among = clef => (reads ? o.read : o.keys).filter(e => e.clef === clef).map(e => e.note);
    for (const e of ask) ex.push({ type: 'find', note: e.note, hint: false, staff: reads, letters: false, clef: e.clef });
    for (const e of S.shuffled(ask, r).slice(0, 3)) {
      ex.push({ type: 'name', note: e.note, from: reads ? 'staff' : 'key', choices: S.choices(e.note, among(e.clef), r), clef: e.clef });
    }
    const pool = o.keys.filter(e => e.clef === 'treble').map(e => e.note);
    if (pool.length >= 3) ex.push({ type: 'echo', notes: S.line(S.walk(pool, pool, 4, r)), letters: true, hint: false, time: 4 });
    const piece = pieceOf(o.songs || [], r);
    if (piece) {
      const notes = S.partNotes(piece.song, [piece.part]);
      const seen = new Set(o.read.filter(e => e.clef === 'treble').map(e => e.note.midi));
      ex.push({
        type: 'play', notes, time: piece.song.time || 4, letters: !S.sounding(notes).every(n => seen.has(n.midi)), hint: false,
        song: piece.song.title,
      });
    }
    return ex;
  }

  /* ── The note hunt ────────────────────────────────────────────────────── */

  /* Notes with nothing but their pitch, set out one after another. */
  const plainNotes = list => list.map((n, i) => Object.assign({}, n, { i, beats: 4, start: 4 * i, bar: i, beat: 0, rest: false, part: 0 }));

  /**
   * count notes to find on one clef's staff, the ones read worst more often,
   * never the same twice running. o: { read, skill, day, clef, seed, count }.
   */
  function chase(o) {
    const clef = o.clef || 'treble';
    const known = o.read.filter(e => e.clef === clef);
    const pool = known.length >= 3 ? known : clef === 'treble' ? FIRST : known;
    if (pool.length < 2) return [];
    const r = S.rng(S.hash(`notjakt/${o.day}/${o.seed || 0}/${clef}`));
    const weight = pool.map(e => 1 + 2 * (1 - strength(o.skill, keyOf(e.note.midi, clef), o.day)));
    const out = [];
    let last = -1;
    for (let i = 0; i < (o.count || 100); i++) {
      const total = weight.reduce((a, w, k) => (k === last ? a : a + w), 0);
      let x = r() * total;
      let k = 0;
      for (; k < pool.length; k++) {
        if (k === last) continue;
        x -= weight[k];
        if (x <= 0) break;
      }
      last = Math.min(k, pool.length - 1);
      out.push(pool[last].note);
    }
    return plainNotes(out);
  }

  /* ── The copying game ─────────────────────────────────────────────────── */

  /**
   * The notes of a copying game: each round plays one more of them. White
   * keys from C to C that have been taught, by step or by skip.
   */
  function copycat(o) {
    const taught = o.keys.filter(e => e.note.acc === 0 && e.note.midi >= 60 && e.note.midi <= 72).map(e => e.note);
    const pool = taught.length >= 3 ? taught : FIRST.map(e => e.note);
    const r = S.rng(S.hash(`harma/${o.day}/${o.seed || 0}`));
    let k = Math.floor(r() * pool.length);
    const out = [pool[k]];
    while (out.length < (o.count || 40)) {
      const next = k + [-2, -1, -1, 1, 1, 2][Math.floor(r() * 6)];
      if (next < 0 || next >= pool.length) continue;
      k = next;
      out.push(pool[k]);
    }
    return S.line(out).map((n, i) => Object.assign(n, { beats: 1, start: i, bar: Math.floor(i / 4), beat: i % 4 }));
  }

  /* ── The tempo ladder ─────────────────────────────────────────────────── */

  /* Shares of the song's own tempo, in per cent. */
  const LADDER = Object.freeze([60, 70, 80, 90, 100]);

  /* The step to begin on: the one after the highest that has gone well. */
  function firstStep(top) {
    if (!(top >= LADDER[0])) return LADDER[0];
    return LADDER.find(s => s > top) || 90;
  }

  /**
   * After a run at `step` with this share right: up a step at nine in ten,
   * down one under seven in ten. Returns { step, move } - move is 'up',
   * 'down', 'stay', or 'top' when the song has gone well at its own tempo.
   */
  function climb(step, accuracy) {
    const k = LADDER.indexOf(step);
    if (accuracy >= 0.9) return k >= LADDER.length - 1 ? { step, move: 'top' } : { step: LADDER[k + 1], move: 'up' };
    if (accuracy < 0.7 && k > 0) return { step: LADDER[k - 1], move: 'down' };
    return { step, move: 'stay' };
  }

  /* ── After a run in time ──────────────────────────────────────────────── */

  /* This many seconds off the player's own middle is early or late. */
  const UNEVEN = 0.11;

  /**
   * state: a createTempo state - seconds off for a note that came, false for
   * one that did not. Returns { mean, notes }, each note 'right', 'early',
   * 'late' or 'missed'. Early and late are against the player's own mean: a
   * hand that is always a little behind, or a loudspeaker that is, says
   * nothing about one note (the mean says it).
   */
  function timing(state) {
    const hits = state.filter(s => typeof s === 'number');
    const mean = hits.length ? hits.reduce((a, b) => a + b, 0) / hits.length : 0;
    return {
      mean,
      notes: state.map(s => (typeof s !== 'number' ? 'missed' : s - mean > UNEVEN ? 'late' : mean - s > UNEVEN ? 'early' : 'right')),
    };
  }

  /**
   * The places of a melody that went wrong. notes: the whole melody; missed:
   * the `i` of the notes missed. Bars that follow on one another go together,
   * three at most; each piece goes on to the first note of the next bar, so
   * that the way out is practised too, and has at least three notes. At most
   * `most` pieces, the ones with the most misses, in the melody's order:
   * [{ notes, bars: [first, last], missed }].
   */
  function chunks(notes, missed, most) {
    const wrong = new Set(missed);
    const count = new Map();
    for (const n of notes) if (!n.rest && wrong.has(n.i)) count.set(n.bar, (count.get(n.bar) || 0) + 1);
    const bars = [...count.keys()].sort((a, b) => a - b);
    const runs = [];
    for (const b of bars) {
      const last = runs[runs.length - 1];
      if (last && b === last[1] + 1 && b - last[0] < 3) last[1] = b;
      else runs.push([b, b]);
    }
    const firstBar = notes.length ? notes[0].bar : 0;
    const out = runs.map(([a, b]) => {
      let from = a;
      const pick = () => {
        const inside = notes.filter(n => n.bar >= from && n.bar <= b);
        const next = notes.find(n => n.bar > b && !n.rest);
        if (next && next.bar === b + 1 && next.beat === 0) inside.push(next);
        return inside;
      };
      let part = pick();
      while (S.sounding(part).length < 3 && from > firstBar) { from--; part = pick(); }
      while (part.length && part[0].rest) part = part.slice(1);
      let n = 0;
      for (let k = a; k <= b; k++) n += count.get(k) || 0;
      return { notes: part, bars: [from, b], missed: n };
    });
    return out.sort((x, y) => y.missed - x.missed).slice(0, most || 4).sort((x, y) => x.bars[0] - y.bars[0]);
  }

  /* The exercises for those places: hear it, play it, and then in time. */
  function drill(song, missed) {
    const ex = [];
    const time = song.time || 4;
    for (const c of chunks(S.songNotes(song).notes, missed, 4)) {
      ex.push({ type: 'echo', notes: c.notes, letters: true, hint: false, time });
      ex.push({ type: 'play', notes: c.notes, letters: true, hint: false, time, again: true });
      ex.push({ type: 'tempo', notes: c.notes, letters: true, time, bpm: Math.round((song.bpm || 90) * 0.7) });
    }
    return ex;
  }

  return {
    keyOf, answer, strength, daysBetween, weakest, review, chase, copycat, plainNotes,
    LADDER, firstStep, climb, UNEVEN, timing, chunks, drill, FIRST,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = PN_TRAIN;

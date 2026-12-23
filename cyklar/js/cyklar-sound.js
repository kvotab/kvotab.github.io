/* ==========================================================================
   UTE OCH CYKLAR - THE SOUNDS (cyklar-sound.js)

   What the big screen lets be heard: a bicycle bell when a round begins,
   two soft notes when the pencil goes to someone else, the last seconds of
   a turn, the votes, how it went, and the end. Made by the browser (Web
   Audio) from a few notes each: no file is fetched.

     CY_SOUND.play(name)     bell | turn | tick | vote | caught | away | end
     CY_SOUND.on             whether anything is heard (the page keeps the choice)
     CY_SOUND.wake()         from a press or a key: browsers let a page be
                             heard only after the first of them
     CY_SOUND.notes(name)    what a sound is made of
   ========================================================================== */

const CY_SOUND = (() => {
  'use strict';

  const LOUD = 0.22;       // all of it together, of the loudest there is

  // A note: [begins (s), pitch (Hz), lasts (s), how loud (0 to 1), wave].
  // Each begins at once and dies away.
  const chord = (at, pitches, lasts, loud, wave) => pitches.map((f) => [at, f, lasts, loud, wave]);
  // A strike on a bicycle bell: a few pitches that do not go together, high
  // and thin, the clapper hitting some times over.
  const ring = (at) => [0, 0.045, 0.09, 0.135].flatMap((d, k) => [
    [at + d, 2093, 0.55 - d, 0.34 - k * 0.05, 'sine'],
    [at + d, 3322, 0.4 - d, 0.2 - k * 0.03, 'sine'],
    [at + d, 5274, 0.22, 0.08, 'sine'],
  ]);

  const SOUNDS = {
    bell: [...ring(0), ...ring(0.3)],
    turn: [[0, 659, 0.16, 0.45, 'triangle'], [0.09, 988, 0.24, 0.45, 'triangle']],
    tick: [[0, 1319, 0.05, 0.3, 'sine']],
    vote: [[0, 523, 0.2, 0.4, 'triangle'], [0.14, 659, 0.2, 0.4, 'triangle'], [0.28, 784, 0.4, 0.45, 'triangle']],
    // caught: down the steps, and there they are
    caught: [[0, 784, 0.18, 0.4, 'triangle'], [0.13, 622, 0.18, 0.4, 'triangle'], [0.26, 523, 0.22, 0.4, 'triangle'], ...chord(0.46, [262, 392, 523], 0.7, 0.3, 'triangle')],
    // away: up the hill, and a ring at the top
    away: [[0, 392, 0.14, 0.4, 'triangle'], [0.11, 523, 0.14, 0.4, 'triangle'], [0.22, 698, 0.14, 0.4, 'triangle'], [0.33, 932, 0.24, 0.4, 'triangle'], ...ring(0.55)],
    end: [...chord(0, [523, 659], 0.2, 0.3, 'triangle'), ...chord(0.17, [523, 659], 0.2, 0.3, 'triangle'), ...chord(0.34, [587, 784], 0.3, 0.3, 'triangle'), ...chord(0.62, [523, 659, 784, 1047], 1.1, 0.28, 'triangle')],
  };

  const self = { on: true, play, wake, notes: (name) => (SOUNDS[name] || []).map((n) => n.slice()), names: Object.keys(SOUNDS) };
  let ctx = null;
  let out = null;

  // The first press or key opens the way out to the loudspeaker; so does a
  // later one, where the browser has shut it meanwhile.
  function wake() {
    if (!self.on) return;
    const Ctx = typeof window === 'undefined' ? null : window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      if (!ctx) {
        ctx = new Ctx();
        out = ctx.createGain();
        out.gain.value = LOUD;
        out.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') {
        const p = ctx.resume();
        if (p && p.catch) p.catch(() => {});
      }
    } catch (e) { ctx = null; }
  }

  // Nothing is saved up: what the browser does not let be heard now is not
  // heard later either.
  function play(name) {
    if (!self.on || !ctx || ctx.state !== 'running') return false;
    const t0 = ctx.currentTime + 0.02;
    for (const [at, pitch, lasts, loud, wave] of SOUNDS[name] || []) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = wave;
      osc.frequency.value = pitch;
      g.gain.setValueAtTime(0.0001, t0 + at);
      g.gain.exponentialRampToValueAtTime(loud, t0 + at + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + lasts);
      osc.connect(g);
      g.connect(out);
      osc.start(t0 + at);
      osc.stop(t0 + at + lasts + 0.02);
    }
    return true;
  }

  return self;
})();

if (typeof module !== 'undefined') module.exports = CY_SOUND;

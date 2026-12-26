/* ==========================================================================
   GRÖNSAKSLANDET: WHAT IS HEARD

   A crunch when somebody eats, a few notes when something has been reached.
   Everything is worked out here, no file is fetched. Off until somebody turns
   it on, and never begun by anything but a press: a phone that lies on the
   dinner table must not speak up by itself.
   ========================================================================== */
(function (root) {
  'use strict';

  let app, ctx = null, out = null, noise = null, idle = 0;

  /** The one context, made at the first sound. Null where there is none to be had. */
  function ready() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
      out = ctx.createGain(); out.gain.value = 0.5; out.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
      const d = noise.getChannelData(0);
      let a = 1;
      for (let i = 0; i < d.length; i++) { a = (a * 16807) % 2147483647; d[i] = a / 1073741823.5 - 1; }
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    clearTimeout(idle); idle = setTimeout(() => { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); }, 15000);
    return ctx;
  }

  /** A note: Hz, when, how long, how loud, and to what it slides. */
  function note(f, t, long, loud, type = 'triangle', to = 0) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + long);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + long);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + long + 0.02);
  }
  /** A bite: a short noise of about one pitch. */
  function bite(f, t, long, loud) {
    const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 1.3;
    g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.0001, t + long);
    s.connect(b); b.connect(g); g.connect(out); s.start(t, (f % 7) * 0.03, long + 0.02);
  }
  const C5 = 523.25, up = n => C5 * Math.pow(2, n / 12), run = (t, list, gap, long, loud) => list.forEach((n, i) => note(up(n), t + i * gap, long, loud));

  const SOUND = {
    crunch: t => [[2600, 0], [1900, 0.13], [2300, 0.27], [1500, 0.4]].forEach(([f, d], i) => { bite(f, t + d, 0.075, 0.5 - i * 0.08); bite(f * 0.4, t + d, 0.05, 0.25); }),
    back: t => note(420, t, 0.13, 0.22, 'sine', 240),
    tick: t => note(880, t, 0.06, 0.14, 'sine'),
    goal: t => run(t, [0, 4, 7, 12], 0.085, 0.34, 0.24),
    row: t => run(t, [0, 7, 4, 12, 7, 16], 0.09, 0.36, 0.24),
    rainbow: t => run(t, [0, 4, 7, 11, 14, 19], 0.1, 0.62, 0.22),
    thing: t => { run(t, [7, 12, 16, 19], 0.11, 0.6, 0.22); note(up(-12), t, 0.9, 0.2, 'sine'); },
    right: t => run(t, [7, 12], 0.09, 0.28, 0.24),
    wrong: t => note(260, t, 0.22, 0.2, 'sine', 200),
    click: t => bite(3200, t, 0.02, 0.35),
  };

  /** After so many ms. Nothing where the sound is off. */
  function play(what, wait = 0) {
    if (!app || !app.all.set.sound || !SOUND[what] || !ready()) return;
    SOUND[what](ctx.currentTime + 0.01 + Math.max(0, wait) / 1000);
  }

  root.GR_SOUND = { build: a => { app = a; }, play };
})(window);

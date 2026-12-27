/* ==========================================================================
   TANGENT - THE SOUNDS

   Short sounds made with Web Audio as they are needed, with no files. The
   page starts the sound from a tap or a key (unlock), as browsers ask, and
   on an iPhone or iPad it follows the silent switch.

     TG_SOUND.unlock()          from a tap, a click or a key
     TG_SOUND.setOn(bool)
     TG_SOUND.setVolume(n)      0 to 100
     TG_SOUND.play(name, arg)   launch / latch (arg: the player's number),
                                wall, bump, pop, die, count, go, closing,
                                round (arg: true for a win, false for a
                                draw), match; football's kick (arg: the
                                ball's speed), post, clack, respawn, goal;
                                the other games' splat, tag, chime, zone,
                                gate, lap, spare, burst; tick (arg: the
                                seconds left), shield, extra, sweep
     TG_SOUND.names             every name play() knows
   ========================================================================== */

const TG_SOUND = (() => {
  'use strict';

  let ctx = null, master = null, noiseBuf = null;
  let on = true, volume = 80;
  // a step of the slider is about as much louder all the way along it
  const level = () => 0.86 * Math.pow(volume / 100, 2);
  const last = {};   // when each sound last played, to thin out a crowd of them

  function unlock() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = level();
        master.connect(ctx.destination);
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch (e) { /* no sound, then */ }
  }

  function ready() {
    return on && ctx && ctx.state === 'running';
  }

  function tone(type, f0, f1, dur, gain, at) {
    const t0 = ctx.currentTime + (at || 0);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.03);
  }

  function noise(dur, gain, f0, f1, at) {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.6), ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t0 = ctx.currentTime + (at || 0);
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(f0, t0);
    f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.03);
  }

  /* At most one of this sound every `gap` seconds. */
  function thin(name, gap) {
    const now = ctx.currentTime;
    if (last[name] != null && now - last[name] < gap) return false;
    last[name] = now;
    return true;
  }

  // each player's launch and latch a little higher than the one before
  const STEP = Math.pow(2, 2 / 12);

  const SOUNDS = {
    launch(k) { const f = 440 * Math.pow(STEP, k || 0); tone('triangle', f, f * 1.9, 0.09, 0.16); },
    latch(k) { const f = 660 * Math.pow(STEP, k || 0); tone('sine', f, f * 0.62, 0.08, 0.13); },
    wall() { if (thin('wall', 0.07)) tone('sine', 190, 150, 0.05, 0.07); },
    bump() { if (thin('bump', 0.08)) { tone('square', 140, 90, 0.09, 0.07); noise(0.07, 0.12, 2400, 600); } },
    pop() { if (thin('pop', 0.05)) tone('sine', 1500 + Math.random() * 500, 900, 0.035, 0.035); },
    die() { noise(0.45, 0.4, 3200, 120); tone('sine', 150, 38, 0.4, 0.32); },
    count() { tone('sine', 660, 660, 0.12, 0.16); },
    go() { tone('sine', 990, 990, 0.22, 0.2); tone('triangle', 495, 495, 0.22, 0.08); },
    closing() { tone('sawtooth', 220, 160, 0.5, 0.06); tone('sawtooth', 233, 170, 0.5, 0.05, 0.04); },
    round(win) {
      if (win) [523.25, 659.25, 783.99].forEach((f, i) => tone('triangle', f, f, 0.18, 0.15, i * 0.09));
      else [392, 349.23].forEach((f, i) => tone('triangle', f, f, 0.2, 0.12, i * 0.14));
    },
    match() { [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) => tone('triangle', f, f, i === 5 ? 0.5 : 0.16, 0.16, i * 0.11)); },
    // football
    kick(speed) {
      if (!thin('kick', 0.05)) return;
      const k = Math.min(1, (speed || 20) / 50);
      tone('sine', 170 + 90 * k, 70, 0.11, 0.12 + 0.14 * k);
      noise(0.05, 0.08 + 0.1 * k, 3000, 900);
    },
    post() { if (thin('post', 0.06)) { tone('sine', 1320, 1250, 0.25, 0.08); tone('sine', 1980, 1900, 0.18, 0.04); } },
    clack() { if (thin('clack', 0.06)) tone('square', 900, 500, 0.03, 0.05); },
    respawn() { tone('sine', 520, 780, 0.12, 0.08); },
    goal() {
      noise(0.9, 0.16, 1800, 700);
      [392, 523.25, 659.25, 783.99].forEach((f, i) => tone('triangle', f, f, 0.16, 0.14, i * 0.08));
    },
    // the other games
    splat() { if (thin('splat', 0.06)) noise(0.08, 0.05, 1200, 300); },
    tag() { tone('square', 880, 880, 0.06, 0.05); tone('square', 660, 660, 0.08, 0.05, 0.07); },
    chime() { tone('sine', 1318.5, 1318.5, 0.18, 0.1); tone('sine', 1975.5, 1975.5, 0.22, 0.06, 0.05); },
    zone() { tone('sine', 300, 600, 0.25, 0.08); },
    gate() { if (thin('gate', 0.05)) tone('triangle', 880, 1100, 0.07, 0.08); },
    lap() { [784, 988, 1175].forEach((f, i) => tone('triangle', f, f, 0.1, 0.1, i * 0.07)); },
    spare() { [523.25, 392, 523.25].forEach((f, i) => tone('triangle', f, f, 0.14, 0.12, i * 0.1)); },
    burst() { if (thin('burst', 0.2)) { tone('sine', 120, 60, 0.18, 0.12); noise(0.12, 0.06, 900, 200); } },
    // the last seconds, each a little higher
    tick(left) { const f = 720 * Math.pow(2, (5 - Math.min(5, left || 1)) / 12); tone('square', f, f, 0.05, 0.05); },
    shield() { tone('triangle', 1240, 830, 0.22, 0.13); tone('sine', 1865, 1245, 0.18, 0.06, 0.02); },
    extra() { [659.25, 987.77].forEach((f, i) => tone('triangle', f, f, 0.11, 0.12, i * 0.07)); },
    sweep() { noise(0.4, 0.2, 500, 5200); tone('sine', 260, 780, 0.3, 0.08); },
  };

  function play(name, arg) {
    if (!ready() || !SOUNDS[name]) return;
    try { SOUNDS[name](arg); } catch (e) { /* a sound is never worth an error */ }
  }

  return {
    unlock,
    setOn(v) { on = !!v; },
    setVolume(v) {
      volume = Math.min(100, Math.max(0, Number(v) || 0));
      if (master) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.01);
    },
    isOn: () => on,
    play,
    names: Object.keys(SOUNDS),
  };
})();

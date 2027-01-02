/* ==========================================================================
   PIANO - THE PAGE (piano.html, "Pianoskolan")

   A path of short lessons for a child learning the piano, with Christmas
   songs along the way. The page listens to the piano through the microphone
   and answers what is played; the keys on the screen, the computer's
   keyboard and a MIDI keyboard do the same job.

   What is taught is in piano-songs.js, what counts as right and what is
   kept between visits in piano-game.js, what to practise in piano-train.js,
   what the microphone hears in piano-ear.js, what the page sounds like in
   piano-sound.js and what it draws in piano-draw.js. This file runs it: the
   path, and one exercise at a time. Four parts of the page have files of
   their own, made from what this one hands them (kit): a song's own page
   (piano-songpage.js), the player's own songs (piano-own.js), the practice
   tab with its games (piano-practice.js), and what is sent to somebody else
   or moved to another device (piano-share.js). What has been done is kept in
   this browser; piano-family.js says what of it a family's devices share.

     info    a card that explains, with the keys or the notes it is about
     find    "play C": one key
     name    "which note is this?": a choice of names
     echo    the page plays a few notes, the pupil plays them back
     play    a melody from the staff at the pupil's own pace: the page
             waits for the right key
     tempo   the same melody in time, after a count-in - or time after time,
             a step faster when it went well (the tempo ladder)
     chase   notes to find for a minute     } piano-practice.js
     copy    a tune to copy, longer and longer }

   THE PAGE HEARS ITSELF. Every sound the page makes would come back through
   the microphone as a key played, so the listener is deaf while the page
   sounds (deafen), and a melody being played by the pupil is never answered
   with sounds note by note - only when it is over.

   NOBODY THERE. What the page goes on with by itself - the next exercise, a
   melody that it plays, the minute of a game - waits while the page is out of
   sight or a question is open over it (soon). After some minutes without a
   key or a press the microphone is closed and the screen may go dark.
   ========================================================================== */

const PN = (() => {
  'use strict';

  const S = PN_SONGS;
  const G = PN_GAME;
  const T = PN_TRAIN;
  const D = PN_DRAW;
  const { h, sv, starRow } = D;
  const KEY = 'piano.v1';
  /* From a key going down to the listener's clock: the sound's way through
     the microphone and the browser, on top of what the listener allows for. */
  const MIC_LAG = 40;
  /* The least time from one reading of the microphone to the next: a reading for
     each frame of a screen that shows 60 a second. At half as many, several
     times more short notes that repeat the one before are not heard. */
  const FRAME_MS = 15;
  /* A key is told by the microphone an eighth of a second after it was struck,
     on a slow device later still: in time, a note is not given up sooner than
     this many seconds after the last moment it may come. */
  const MIC_LATE = 0.25;
  const IDLE_STOP_MS = 5 * 60 * 1000;
  /* A digital piano is heard twice where the microphone is on as well: by its
     cable, and from its loudspeaker. The cable is what counts, and for this
     long after its last note the microphone is not listened to. */
  const CABLE_MS = 10000;
  /* A sound is asked for this many seconds before it is to be heard, so that
     the audio clock and not a late timer decides when it comes. */
  const AHEAD = 0.1;
  /* The tempo ladder's next time begins by itself after this long. */
  const NEXT_MS = 6000;
  /* A press is over when its click has come, which on a touch screen may be a
     while after the finger has lifted. */
  const CLICK_MS = 500;
  /* Somebody is back at the page: what has waited for them comes after this. */
  const BACK_MS = 400;

  let store = G.blank();
  let dom = {};
  let view = 'home';
  let tab = 'path';
  let run = null;          // the lesson or song under way
  let ctl = null;          // the exercise on screen
  let goFn = null;
  let altFn = null;
  let askFn = null;
  let timers = [];
  let waiting = [];        // what was to go on by itself while nobody was there
  let staff = null;
  let keys = null;
  const folded = new Map();    // unit -> whether it is folded, where a press has said so
  let wakeLock = null;
  let dark = false;        // the screen has been let go dark, for want of anybody there
  let clock = null;        // the tests' day
  let tempoScale = 1;      // the tests' hurry
  let idleMs = IDLE_STOP_MS;   // and their patience
  let midiAccess = null;
  let cableAt = -Infinity; // when a MIDI keyboard was last heard from
  let seen = null;         // what was kept when this tab last read or saved it
  let unsaved = false;     // the browser did not take what was to be saved
  let another = false;     // the store is somebody else's now, and the screen does not know yet
  let touched = 0;         // when the page was last pressed, typed in or played to
  let held = false;        // a finger or the mouse's button is down

  const today = () => clock || G.dayKey(new Date());
  const style = () => store.settings.names;
  const nameOf = n => S.nameOf(n, style());
  const sayName = n => S.sayName(n, style());
  const fill = text => S.fillNames(text, style());

  /* ── Small tools ──────────────────────────────────────────────────────── */

  function later(fn, ms) {
    const id = setTimeout(() => {
      timers = timers.filter(t => t !== id);
      fn();
    }, Math.max(0, ms));
    timers.push(id);
    return id;
  }

  function clearTimers() {
    for (const id of timers) clearTimeout(id);
    timers = [];
    waiting = [];
  }

  /* As later, for what the page does by itself: it waits for somebody to be
     there, and comes a moment after they are. */
  const away = () => document.hidden || !!document.querySelector('dialog[open]');

  function soon(fn, ms) {
    return later(() => { if (away()) waiting.push(fn); else fn(); }, ms);
  }

  function backHere() {
    if (away()) return;
    for (const fn of waiting.splice(0)) soon(fn, BACK_MS);
  }

  /* ── What is kept ─────────────────────────────────────────────────────── */

  function load() {
    try {
      seen = localStorage.getItem(KEY);
      store = G.validate(JSON.parse(seen));
    } catch (e) {
      store = G.blank();
    }
    PN_SOUND.setOn(store.settings.sound);
  }

  function save() {
    const text = JSON.stringify(store);
    try {
      localStorage.setItem(KEY, text);
      seen = text;
      unsaved = false;
    } catch (e) {
      unsaved = true;
      ignoreFailure('piano: saving', e);
    }
    if (typeof KVOT_FAMILY !== 'undefined') KVOT_FAMILY.changed('piano');
  }

  /* The page may be open in another tab too: what that one has saved is read
     before anything is changed here, or the one would undo the other. */
  function reread() {
    let next;
    try {
      const kept = localStorage.getItem(KEY);
      if (!kept || kept === seen) return;
      next = G.validate(JSON.parse(kept));
      seen = kept;
    } catch (e) {
      return;                          // nothing that can be read: this one goes on
    }
    renew(unsaved && !strangers(store, next) ? G.merge(store, next) : next);
  }

  /* Everything that is done is written into the store by this. Where another
     tab has said that somebody else plays here, what the one before has done is
     not to stand with theirs: then nothing is written, and it gives back
     nothing. What is the device's or the whole family's (anybodys) is written
     whoever plays. */
  function change(what, anybodys) {
    reread();
    if (another && !anybodys) return undefined;
    const out = what(store);
    save();
    return out;
  }

  /* Whether two stores are two persons'. A mark begins with whose it is. */
  function strangers(a, b) {
    const [x, y] = [a, b].map(s => (s.mark || '').split('.')[0]);
    return !!x && !!y && x !== y;
  }

  /* Another store from here on. */
  function renew(next) {
    another = another || strangers(store, next);
    store = next;
    PN_SOUND.setOn(store.settings.sound);
    syncSettings();
    fillHelp();
    clearTimeout(follow.id);
    follow.id = setTimeout(follow, 0);
  }

  /* The screen after the store, once that is in nobody's way. A lesson goes on
     as it began, and what comes after it is drawn of what there is then - but
     not if somebody else plays here now: then nothing of the one before goes on. */
  function follow() {
    if (another) {
      another = false;
      folded.clear();
      closeDialog(null, document.getElementById('pn-ask'));
      goHome();
    } else if (view === 'home' || view === 'song') {
      if (busy()) follow.id = setTimeout(follow, 1000);
      else if (view === 'home') homeAgain();
      else songPage.follow();
    }
  }

  /* For the family link: goes on with what has come from the other devices. */
  function take(next) {
    renew(next);
    save();
  }

  /* Somebody has something in their hands that is not to change there: a
     lesson, a song that plays, one that is written, a question. What has been
     left lying for a while holds nothing up. */
  function busy() {
    const still = Date.now() - touched;
    return still < CLICK_MS || (still < idleMs
      && (held || view === 'lesson' || songPage.playing() || !!document.querySelector('#pn-own[open], #pn-ask[open]')));
  }

  function onTouch(e) {
    held = e.type === 'pointerdown';
    touched = Date.now();
    stayLit();
    // Somebody is back in a lesson. When the finger lifts: the button for the
    // microphone is then out of use while it opens, and does not shut it again.
    if (mic.resume && !held && !document.hidden) listenAgain();
  }

  /* To end a question about taking something away: that it goes for the
     family's other devices too, where it does. */
  const everywhere = () => (typeof KVOT_FAMILY !== 'undefined' ? KVOT_FAMILY.also('piano') : '');

  /* ── Sound, and the listener deaf while it lasts ──────────────────────── */

  function deafen() {
    if (mic.ear) mic.ear.deaf(PN_SOUND.busyUntil());
  }

  function sound(midi, opts) {
    PN_SOUND.note(midi, opts);
    deafen();
  }

  function effect(name, delay) {
    PN_SOUND.effect(name, delay);
    deafen();
  }

  /* The page falls silent at once, and hears again as soon as the room does. */
  function hush() {
    PN_SOUND.hush();
    if (mic.ear) mic.ear.hearFrom(PN_SOUND.busyUntil());
  }

  /* fn(delay) called in good time for a sound that is to be heard at `at`
     on the page's clock: delay is the seconds to ask the sound to wait. */
  function soundAt(at, fn) {
    const late = PN_SOUND.latency();
    return later(() => fn(Math.max(0, (at - performance.now()) / 1000 - late)), at - performance.now() - (late + AHEAD) * 1000);
  }

  /**
   * Play notes as the page: onNote(i) as each is heard, onEnd() after the
   * last. Returns the function that stops it, there and then.
   */
  function playback(notes, bpm, onNote, onEnd) {
    const beat = 60 / (bpm * tempoScale);
    const first = notes.length ? notes[0].start : 0;
    const t0 = performance.now() + 60 + (PN_SOUND.latency() + AHEAD) * 1000;
    const ids = [];
    let end = t0;
    notes.forEach((n, i) => {
      const at = t0 + (n.start - first) * beat * 1000;
      const dur = n.beats * beat;
      if (!n.rest) ids.push(soundAt(at, delay => sound(n.midi, { delay, dur: Math.max(0.12, dur * 0.9) })));
      ids.push(later(() => onNote(i, n), at - performance.now()));
      end = at + dur * 1000;
    });
    ids.push(later(() => { ids.length = 0; onEnd(); }, end + 200 - performance.now()));
    return () => {
      if (!ids.length) return;
      for (const id of ids) clearTimeout(id);
      ids.length = 0;
      hush();
    };
  }

  /* ── The notes and the keys on screen ─────────────────────────────────── */

  function showStaff(notes, opts) {
    dom.staff.hidden = false;
    staff = D.staff(dom.staff, notes, opts);
    return staff;
  }

  function hideStaff() {
    dom.staff.hidden = true;
    dom.staff.textContent = '';
    staff = D.NO_STAFF;
  }

  function showKeys(midis, opts) {
    const [lo, hi] = D.rangeFor(midis, !!(opts && opts.left));
    keys = D.keys(dom.keys, lo, hi, opts);
    return keys;
  }

  /* ── A key is played ──────────────────────────────────────────────────── */

  /* A key on the screen or on the computer's keyboard: the page sounds it. */
  function press(midi, source) {
    PN_SOUND.context();
    sound(midi, { dur: 0.42 });
    noteIn({ midi, source, t: performance.now(), again: false });
  }

  /* Any key from anywhere: to the exercise on screen, and lit on the picture. */
  function noteIn(ev) {
    touched = Date.now();
    stayLit();
    if (ev.source === 'mic' || ev.source === 'midi') {
      mic.heardAt = performance.now();
      if (run) run.real = true;
    }
    // Not while a dialog is open: notes played to test the microphone are no
    // answers - but the own songs' editor may be writing them down.
    const dialog = document.querySelector('dialog[open]');
    const answer = !dialog && ctl && ctl.hear ? ctl.hear(ev) : null;
    if (dialog) own.hear(ev);
    if (keys) keys.light(ev.midi, answer === 'right' ? 'is-right' : answer === 'wrong' ? 'is-wrong' : 'is-down');
    if (dom.heard) {
      dom.heard.textContent = nameOf(S.fromMidi(ev.midi));
      dom.heard.setAttribute('data-state', answer || 'heard');
      clearTimeout(noteIn.fade);
      noteIn.fade = setTimeout(() => { dom.heard.textContent = ''; }, 1200);
    }
    last = { midi: ev.midi, source: ev.source, answer };
    return answer;
  }
  let last = null;

  /* The computer's keys: the home row is the white keys from middle C, the
     row under it the white keys of the octave below. */
  const CODES = {
    KeyA: 60, KeyW: 61, KeyS: 62, KeyE: 63, KeyD: 64, KeyF: 65, KeyT: 66, KeyG: 67, KeyY: 68, KeyH: 69, KeyU: 70, KeyJ: 71,
    KeyK: 72, KeyO: 73, KeyL: 74, KeyP: 75, Semicolon: 76, Quote: 77,
    KeyZ: 48, KeyX: 50, KeyC: 52, KeyV: 53, KeyB: 55, KeyN: 57, KeyM: 59,
  };

  function onKeyDown(e) {
    if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('dialog[open]')) return;
    const t = e.target;
    if (t && t.getAttribute && t.getAttribute('role') === 'tab') { tabKey(e, t); if (e.defaultPrevented) return; }
    if (e.key === 'Escape' && view !== 'home') { e.preventDefault(); goBack(); return; }
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (view !== 'lesson') return;
    if (e.key === 'Enter') {
      if (goFn && !dom.go.hidden && !dom.go.disabled && !(t && t.tagName === 'BUTTON')) { e.preventDefault(); goFn(); }
      return;
    }
    const midi = CODES[e.code];
    if (midi !== undefined && keys && keys.has(midi)) {
      e.preventDefault();
      press(midi, 'keys');
    }
  }

  /* ── The microphone ───────────────────────────────────────────────────── */

  /* THE MICROPHONE IS HEARD AT ITS OWN RATE. The page's sounds play in the
     context made at the first tap, at the speaker's rate, and a microphone
     of another rate fed into that context is converted on the way in. The
     conversion has garbled the sound on iOS (an iPhone with AirPods: the
     context at 24 kHz, the microphone at 48), and an iPad has heard nothing
     where an iPhone heard every note. So the listening gets a context of its
     own once the microphone is open, at the rate the microphone gives, and
     WebKit leaves the sound as it is (MediaStreamAudioSourceNode::setFormat
     converts only where the rates differ). Safari lets a page that is
     listening start sound without a tap. Where the microphone does not say
     its rate, or the new context will not start, the sounds' context
     listens, as it always did.

     NOTHING COMING IN. Every real microphone hisses a little, so readings of
     exact zeros mean that no sound arrives at all. After DEAD_MS of only
     that, the page tries once more the other way (its own context or the
     sounds' one); if nothing comes then either, it says so and goes on
     listening, and the note goes when sound comes. Going on is safer than
     stopping: a microphone another app has taken comes back by itself, and
     one that sends exact zeros in a quiet room would be stopped wrongly. A
     context that stops - a call, another app, what Safari calls
     'interrupted' - is asked to go on, and after PAUSE_MS without it the
     page stops listening and asks for a tap. */
  const DEAD_MS = 2500;
  const PAUSE_MS = 1500;
  const MIC_NOTES = {
    idle: 'Mikrofonen stängdes av efter en stund utan pianoljud. Tryck för att lyssna igen.',
    tap: 'Ljudet stannade, kanske för ett samtal eller en annan app. Tryck för att lyssna igen.',
    ended: 'Mikrofonen stängdes av utanför sidan. Tryck för att lyssna igen.',
  };
  const MIC_DEAD = 'Mikrofonen ger inget ljud än. Stäng andra appar som kan använda den, som samtal och videomöten. Sidan fortsätter att lyssna.';
  const mic = {
    on: false, starting: false, error: null, note: null, stream: null, track: null, ctx: null, own: false,
    source: null, analyser: null, buf: null, ear: null, raf: 0, lastRead: 0, heardAt: 0, startedAt: 0,
    alive: false, pausedAt: 0, tries: 0, player: null,
    resume: false,         // closed for want of anybody there: to be opened when they are back
  };

  function micError(e) {
    const name = e && e.name;
    if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
      return 'Sidan fick inte använda mikrofonen. Tillåt mikrofonen för den här sidan i webbläsarens inställningar och tryck igen.';
    }
    if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') {
      return 'Hittade ingen mikrofon. Du kan spela på tangenterna på skärmen i stället.';
    }
    if (name === 'NotReadableError' || name === 'AbortError' || name === 'TrackStartError') {
      return 'Mikrofonen gick inte att starta. Den kanske används av en annan app.';
    }
    return 'Mikrofonen gick inte att starta.';
  }

  /* opts.again: the second try after nothing came in; opts.shared: listen
     in the sounds' context. */
  async function micStart(opts) {
    if (mic.on || mic.starting) return;
    const o = opts || {};
    if (!o.again) mic.tries = 0;
    mic.error = null;
    mic.note = null;
    if (!window.isSecureContext) {
      mic.error = 'Mikrofonen fungerar bara när sidan öppnas över https.';
      renderMic();
      return;
    }
    // Made and resumed inside the tap, which is what a browser asks of sound.
    const shared = PN_SOUND.context();
    if (!shared || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      mic.error = 'Den här webbläsaren kan inte lyssna via mikrofonen. Du kan spela på tangenterna på skärmen i stället.';
      renderMic();
      return;
    }
    mic.starting = true;
    mic.resume = false;
    renderMic();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch (e) {
      mic.starting = false;
      mic.error = micError(e);
      renderMic();
      return;
    }
    const track = stream.getAudioTracks()[0] || null;
    const own = o.shared ? null : await ownContext(track);
    if (!mic.starting || document.hidden) {
      stream.getTracks().forEach(t => t.stop());
      if (own) own.close().catch(e => ignoreFailure('piano: closing the listening', e));
      if (mic.starting) {
        // The page was put away while the browser asked.
        mic.starting = false;
        mic.resume = true;
        renderMic();
      }
      return;
    }
    let ctx = own || shared;
    let source = null;
    try {
      source = ctx.createMediaStreamSource(stream);
    } catch (e) {
      if (own) {
        own.close().catch(err => ignoreFailure('piano: closing the listening', err));
        ctx = shared;
        try { source = ctx.createMediaStreamSource(stream); } catch (e2) { /* said below */ }
      }
    }
    if (!source) {
      stream.getTracks().forEach(t => t.stop());
      mic.starting = false;
      mic.error = 'Mikrofonen gick inte att starta.';
      renderMic();
      return;
    }
    micConnect(ctx, source, stream, ctx === own);
    mic.tries++;
    if (track) track.addEventListener('ended', () => { if (mic.stream === stream) micStop('ended'); });
    if (!store.settings.mic) change(s => { s.settings.mic = true; }, true);
  }

  /* A context to listen in at the microphone's own rate, or null: where the
     microphone does not say its rate, where the browser will not make a
     context at it, or where the context has not started within a second. */
  async function ownContext(track) {
    const AC = window.AudioContext;
    const rate = track && track.getSettings ? Number(track.getSettings().sampleRate) : 0;
    if (!AC || !(rate > 0)) return null;
    let ctx;
    try {
      ctx = new AC({ sampleRate: rate });
    } catch (e) {
      return null;
    }
    await Promise.race([ctx.resume().catch(() => {}), new Promise(r => setTimeout(r, 1000))]);
    if (ctx.state === 'running') return ctx;
    ctx.close().catch(e => ignoreFailure('piano: closing the listening', e));
    return null;
  }

  function listenAgain() {
    mic.resume = false;
    micStart();
  }

  /* Nothing has come in since the microphone opened: once more, the other way. */
  function micAgain() {
    const wasOwn = mic.own;
    micStop('again');
    micStart({ again: true, shared: wasOwn });
  }

  /* source → high-pass at 70 Hz (rumble, the pedal's thud) → analyser. The
     analyser also feeds a silent gain to the output, which keeps the graph
     running in browsers that only process what reaches the destination.
     own: the context is the listening's own, and is closed with it. */
  function micConnect(ctx, source, stream, own) {
    const ear = PN_EAR.createListener(ctx.sampleRate, { tune: store.tune, level: store.loudness });
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 70;
    hp.Q.value = Math.SQRT1_2;
    const analyser = ctx.createAnalyser();
    let size = 2048;
    while (size < ear.need && size < 32768) size *= 2;
    analyser.fftSize = size;
    const sink = ctx.createGain();
    sink.gain.value = 0;
    source.connect(hp);
    hp.connect(analyser);
    analyser.connect(sink);
    sink.connect(ctx.destination);
    const now = performance.now();
    Object.assign(mic, {
      on: true, starting: false, stream, track: stream ? stream.getAudioTracks()[0] || null : null, ctx, own: !!own,
      source, analyser, sink, hp, ear, buf: new Float32Array(size), lastRead: -Infinity, heardAt: now, startedAt: now, alive: false, pausedAt: 0,
    });
    deafen();
    renderMic();
    if (!mic.raf) mic.raf = requestAnimationFrame(micFrame);
  }

  function micStop(why) {
    mic.starting = false;
    if (mic.on) {
      if (mic.ear) {
        // How the piano is tuned, and how loud it comes in through this
        // microphone: both followed while listening, kept for next time.
        const { ear } = mic;
        change(s => {
          s.tune = Math.round(ear.tune() * 10) / 10;
          s.loudness = ear.loudness();
        }, true);
      }
      if (mic.stream) mic.stream.getTracks().forEach(t => t.stop());
      if (mic.player) { try { mic.player.stop(); } catch (e) { /* already ended */ } }
      for (const node of [mic.source, mic.hp, mic.analyser, mic.sink]) { try { node.disconnect(); } catch (e) { /* not connected */ } }
      if (mic.own) mic.ctx.close().catch(e => ignoreFailure('piano: closing the listening', e));
    }
    if (mic.raf) cancelAnimationFrame(mic.raf);
    Object.assign(mic, { on: false, raf: 0, stream: null, track: null, ctx: null, own: false, source: null, analyser: null, sink: null, hp: null, ear: null, buf: null, player: null });
    mic.note = MIC_NOTES[why] || null;
    setLevel(0);
    renderMic();
  }

  function setLevel(v) {
    const shown = Math.max(0, Math.min(1, v));
    for (const b of dom.mics) b.style.setProperty('--pn-level', shown.toFixed(2));
  }

  function micFrame(now) {
    mic.raf = 0;
    if (!mic.on) return;
    // Sound can be taken away while the page listens (a call, another app):
    // it is asked back once, and if it has not come back within PAUSE_MS
    // the page stops and asks for a tap.
    const running = mic.ctx.state === 'running';
    if (running) {
      mic.pausedAt = 0;
    } else if (!mic.pausedAt) {
      mic.pausedAt = now;
      mic.ctx.resume().catch(() => {});
    } else if (now - mic.pausedAt > PAUSE_MS) {
      micStop('tap');
      return;
    }
    if (now - mic.lastRead >= FRAME_MS) {
      mic.lastRead = now;
      mic.analyser.getFloatTimeDomainData(mic.buf);
      if (!mic.alive) {
        mic.alive = mic.buf.some(v => v !== 0);
        if (mic.alive && mic.note === MIC_DEAD) {
          mic.note = null;
          renderMic();
        } else if (!mic.alive && running && !mic.player && now - mic.startedAt > DEAD_MS) {
          if (mic.tries < 2) {
            micAgain();
            return;
          }
          if (mic.note !== MIC_DEAD) {
            mic.note = MIC_DEAD;
            renderMic();
          }
        }
      }
      hearFrame(mic.buf, now, mic.ear);
      if (now - mic.heardAt > idleMs) {
        // In a lesson it is opened again by the first press.
        mic.resume = view === 'lesson' && !mic.player;
        micStop('idle');
        return;
      }
      renderMicTest(now);
    }
    mic.raf = requestAnimationFrame(micFrame);
  }

  /* One reading of the microphone: the notes that began go to the exercise. */
  function hearFrame(samples, now, ear) {
    const events = ear.push(samples, now);
    // The bar is drawn against what a note needs here, which follows the
    // microphone: 10 dB under it is no bar, 26 dB over it all of it.
    setLevel((dB(ear.level()) - dB(ear.floor()) + 10) / 36);
    if (performance.now() - cableAt < CABLE_MS) return events;
    for (const e of events) noteIn({ midi: e.midi, source: 'mic', t: e.t - MIC_LAG, again: e.again });
    return events;
  }

  function renderMic() {
    const label = mic.starting ? 'Startar …' : mic.on ? 'Lyssnar' : 'Lyssna på pianot';
    for (const b of dom.mics) {
      b.textContent = '';
      b.append(h('span', { class: 'pn-micicon', icon: 'mic' }), h('span', { class: 'pn-miclabel', text: label }), h('span', { class: 'pn-miclevel', 'aria-hidden': 'true' }, h('i')));
      b.setAttribute('aria-pressed', mic.on ? 'true' : 'false');
      b.setAttribute('title', mic.on ? 'Sidan lyssnar på pianot. Tryck för att stänga av mikrofonen.' : 'Låt sidan lyssna på pianot genom mikrofonen');
      b.disabled = mic.starting;
    }
    const text = mic.error || mic.note;
    dom.micnote.hidden = !text;
    dom.micnote.textContent = text || '';
    dom.micnote.setAttribute('data-state', mic.error ? 'error' : 'note');
    if (text && view !== 'home') toast(text, '', mic.resume);
    else if (mic.starting && !toast.id) dom.toast.hidden = true;
    renderMicTest();
  }

  /* ── The microphone test, in the settings ─────────────────────────────── */

  /* What the page hears, for a grown-up checking that it hears the piano:
     the note it would take, the level against what is needed, and how the
     sound comes in (the line to read out when something is wrong). now: a
     reading's time, for at most a few updates a second; none redraws at once. */
  let testShown = -Infinity;
  function renderMicTest(now) {
    const t = dom.mt;
    if (!t || !t.dialog.open) return;
    if (now !== undefined) {
      if (now - testShown < 150) return;
      testShown = now;
    }
    const on = mic.on && !!mic.ear;
    t.btn.hidden = on;
    t.btn.disabled = mic.starting;
    t.btn.textContent = mic.starting ? 'Startar …' : 'Testa mikrofonen';
    t.hint.textContent = mic.error || (on ? 'Sidan lyssnar. Spela en ton på pianot.' : 'Spela en ton på pianot och se vad sidan hör.');
    t.hint.setAttribute('data-state', mic.error ? 'error' : '');
    t.live.hidden = !on;
    if (!on) return;
    const ear = mic.ear;
    const o = ear.options;
    const r = ear.last();
    const level = ear.level();
    const need = Math.max(ear.floor(), ear.room() * o.over);
    let say;
    if (!mic.alive) say = 'Mikrofonen ger inget ljud ännu.';
    else if (r && r.key !== null) say = `Hör ${sayName(S.fromMidi(r.key))}.`;
    else if (r && r.freq > 0 && r.clarity >= o.clarity && r.rms < need) say = 'Hör en ton, men den är för svag. Ställ skärmen närmare pianot.';
    else if (r && r.freq > 0 && r.clarity >= o.clarity) say = 'Hör en ton utanför tangenterna som sidan lyssnar efter.';
    else if (level >= need) say = 'Hör ljud, men ingen tydlig ton.';
    else say = 'Tyst. Spela en ton på pianot.';
    if (t.now.textContent !== say) t.now.textContent = say;
    // The bar runs from -70 dBFS to -10; the mark is what a note needs.
    const pos = v => Math.max(0, Math.min(1, (dB(v) + 70) / 60));
    t.bar.style.setProperty('--pn-level', pos(level).toFixed(3));
    t.mark.style.left = `${(pos(need) * 100).toFixed(1)}%`;
    t.tech.textContent = micTech(r, level, need);
  }

  const dB = v => (v > 0 ? Math.round(20 * Math.log10(v)) : -120);
  const hz = v => `${Math.round(v).toLocaleString('sv-SE')} Hz`;

  /* How the sound comes in: the microphone's rate and what the browser does
     to it, the rate listened at and the sounds' rate, and the levels. */
  function micTech(r, level, need) {
    const s = mic.track && mic.track.getSettings ? mic.track.getSettings() : {};
    const done = [s.echoCancellation && 'ekosläckning', s.noiseSuppression && 'brusdämpning', s.autoGainControl && 'nivåreglering'].filter(Boolean);
    const parts = [
      `Mikrofonen: ${s.sampleRate ? hz(s.sampleRate) : 'okänd samplingsfrekvens'}${done.length ? `, med ${done.join(' och ')}` : ''}`,
      `lyssnar i ${hz(mic.ctx.sampleRate)}${mic.own ? '' : ', samma som sidans ljud'}`,
      `sidans ljud: ${PN_SOUND.rate() ? hz(PN_SOUND.rate()) : 'inte startat'}`,
      `nivå ${dB(level)} dB, en ton behöver ${dB(need)} dB`,
    ];
    if (r && r.freq > 0) parts.push(`tonhöjd ${Math.round(r.freq)} Hz, tydlighet ${Math.round(r.clarity * 100)} %`);
    if (mic.ctx.state !== 'running') parts.push(`ljudet: ${mic.ctx.state}`);
    return parts.join(' · ');
  }

  /* kind 'good': something went well, and not a warning. stays: it is there
     until the microphone opens again. */
  function toast(text, kind, stays) {
    dom.toast.textContent = text;
    dom.toast.setAttribute('data-state', kind || '');
    dom.toast.hidden = false;
    clearTimeout(toast.id);
    toast.id = stays ? 0 : setTimeout(() => { dom.toast.hidden = true; }, 6000);
  }

  function onVisibility() {
    if (document.hidden) {
      if (mic.on && !mic.player) {
        mic.resume = true;
        micStop('hidden');
      }
      if (ctl && ctl.pause) ctl.pause();
      songPage.halt();
      own.pause();
      hush();
    } else {
      reread();
      // The browser lets the screen sleep again when a page is hidden.
      if (view !== 'home') wake();
      stayLit();
      if (mic.resume) listenAgain();
      backHere();
    }
  }

  async function wake() {
    dark = false;
    try {
      if (!wakeLock && navigator.wakeLock && document.visibilityState === 'visible') {
        const lock = await navigator.wakeLock.request('screen');
        // Home again meanwhile, or asked for twice and given already.
        if (view === 'home' || wakeLock) { lock.release().catch(() => {}); return; }
        wakeLock = lock;
        lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
      }
    } catch (e) { /* not granted (battery saver, an old browser): the screen may dim */ }
  }

  function sleepOK() {
    if (wakeLock) {
      wakeLock.release().catch(() => {});
      wakeLock = null;
    }
  }

  /* The screen stays lit as long as somebody is there: a key, a press, a note
     that is heard. A song's notes may be played from with nothing of that, so
     they stand longer. */
  function stayLit() {
    clearTimeout(stayLit.id);
    if (view === 'home') return;
    stayLit.id = setTimeout(() => { dark = true; sleepOK(); }, (view === 'song' ? 4 : 1) * idleMs);
    if (dark) wake();
  }

  /* ── A MIDI keyboard ──────────────────────────────────────────────────── */

  function midiState(text) {
    const e = document.getElementById('pn-midi-state');
    if (e) e.textContent = text;
  }

  function midiListen() {
    let n = 0;
    for (const input of midiAccess.inputs.values()) {
      n++;
      input.onmidimessage = m => {
        const [status, key, velocity] = m.data;
        const what = status & 0xf0;
        if (what !== 0x90 && what !== 0x80) return;    // a pedal, a clock: no key
        cableAt = performance.now();
        if (what === 0x90 && velocity > 0) noteIn({ midi: key, source: 'midi', t: cableAt, again: false });
      };
    }
    midiState(n ? `${n === 1 ? 'En klaviatur ansluten' : `${n} klaviaturer anslutna`}.` : 'Ingen klaviatur hittades. Koppla in den och tryck igen.');
    if (n && !store.settings.midi) change(s => { s.settings.midi = true; }, true);
  }

  /* A MIDI keyboard is connected, and has been played. */
  const byCable = () => cableAt > 0 && !!midiAccess && midiAccess.inputs.size > 0;

  /* Connected once, a keyboard is looked for on the next visit too - where
     the browser says that the page may, so that nobody is asked anything. */
  async function midiAgain() {
    if (!store.settings.midi || !navigator.requestMIDIAccess || !navigator.permissions) return;
    try {
      const p = await navigator.permissions.query({ name: 'midi' });
      if (p.state === 'granted') await midiStart();
    } catch (e) { /* a browser that does not know the question: the button is there */ }
  }

  async function midiStart() {
    if (!navigator.requestMIDIAccess) {
      midiState('Den här webbläsaren har inget stöd för MIDI. Pröva Chrome eller Edge.');
      return;
    }
    try {
      midiAccess = await navigator.requestMIDIAccess();
      midiAccess.onstatechange = midiListen;
      midiListen();
    } catch (e) {
      midiState('Sidan fick inte använda MIDI.');
    }
  }

  /* ── Home ─────────────────────────────────────────────────────────────── */

  const KIND_ICON = { notes: 'keys', read: 'eye', patterns: 'hand', phrase: 'note', song: 'notes', concert: 'trophy' };
  const SONG_ICON = { jama: 'cake', happy: 'cake' };

  const isDone = id => !!store.lessons[id];
  const isOpen = entry => store.settings.openAll || !entry.after || isDone(entry.after) || isDone(entry.id);
  const nextLesson = () => S.nextLesson(isDone, store.at, today());

  /* The Christmas songs whose concert has been played. */
  function xmasCount(s) {
    let n = 0;
    for (const e of S.ORDER) {
      if (e.lesson.kind !== 'concert' || !s.lessons[e.id]) continue;
      const song = S.songById(e.lesson.song);
      if (song && song.xmas) n++;
    }
    return n;
  }

  /* The places of a song missed the last time it was played in time, as long
     as the song is the one they were missed in. */
  function hardOf(song) {
    const got = song && store.songs[song.id];
    return got && got.hard && got.key === S.hash(song.text) ? got.hard : [];
  }

  function stat(el, icon, value, lit, label) {
    el.textContent = '';
    el.append(icon, h('b', { text: value }));
    el.classList.toggle('is-lit', lit);
    el.setAttribute('aria-label', label);
    el.setAttribute('title', label);
  }

  function renderStats() {
    const day = today();
    const streak = G.streakNow(store, day);
    const xp = store.days[day] || 0;
    const goal = store.settings.goal;
    const stars = G.totalStars(store);
    const share = Math.min(1, xp / goal);
    const ring = sv('svg', { viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': 'true', class: 'pn-ring' },
      sv('circle', { cx: 12, cy: 12, r: 9, class: 'pn-ring-track' }),
      share > 0 ? sv('circle', { cx: 12, cy: 12, r: 9, class: 'pn-ring-fill', 'stroke-dasharray': `${(share * 56.55).toFixed(2)} 56.55`, transform: 'rotate(-90 12 12)' }) : null);
    stat(dom.statStreak, h('span', { class: 'pn-stat-icon', icon: 'flame' }), String(streak), store.streak.last === day, `${streak} ${streak === 1 ? 'dag' : 'dagar'} i rad`);
    stat(dom.statGoal, h('span', { class: 'pn-stat-icon' }, ring), `${xp}/${goal}`, xp >= goal, `Dagens mål: ${xp} av ${goal} poäng`);
    stat(dom.statStars, h('span', { class: 'pn-stat-icon', icon: 'star' }), String(stars), stars > 0, `${stars} ${stars === 1 ? 'stjärna' : 'stjärnor'}`);
  }

  /* A unit is folded to its heading while there is nothing to do in it: all
     of it done, none of it open yet, or no more than a Christmas song left
     when it is not Christmas - unless the lesson to do next is there. A press
     on the heading says otherwise for as long as the page is open. */
  function isFolded(unit, entries, next) {
    if (folded.has(unit.id)) return folded.get(unit.id);
    if (next && next.unit === unit) return false;
    const xmas = S.isXmas(today());
    return !entries.some(isOpen) || entries.every(e => isDone(e.id) || (!xmas && S.ofXmas(e)));
  }

  /* What a unit not yet open waits for: a whole unit, or one lesson of it. */
  function opensAfter(unit, entries) {
    const opener = S.lessonById(entries[0].after);
    if (!opener) return unit.sub;
    return opener.unit.id === unit.needs ? `Öppnas efter ”${opener.unit.title}”` : `Öppnas efter ”${fill(opener.lesson.title)}” i ”${opener.unit.title}”`;
  }

  function unitNode(unit, next) {
    const entries = S.ORDER.filter(e => e.unit === unit);
    const done = entries.filter(e => isDone(e.id));
    const stars = done.reduce((n, e) => n + store.lessons[e.id].stars, 0);
    const open = entries.some(isOpen);
    const shut = isFolded(unit, entries, next);
    const list = h('ol', { class: 'pn-lessons', id: `pn-unit-${unit.id}`, hidden: shut });
    entries.forEach((e, k) => {
      const got = store.lessons[e.id];
      const ready = isOpen(e);
      const current = !!next && next.id === e.id;
      const state = got ? 'done' : current ? 'current' : ready ? 'open' : 'locked';
      list.append(h('li', { style: `--k: ${k}` }, h('button', {
        type: 'button', class: 'pn-node', 'data-id': e.id, 'data-state': state, 'data-kind': e.lesson.kind,
        'data-on-click': 'pn:lesson', disabled: !ready,
        title: ready ? null : 'Öppnas när lektionen före är klar',
      },
      h('span', { class: 'pn-node-dot', icon: ready ? (got ? 'check' : KIND_ICON[e.lesson.kind]) : 'lock' }),
      h('span', { class: 'pn-node-text' },
        h('span', { class: 'pn-node-title', text: fill(e.lesson.title) }),
        got ? starRow(got.stars) : current ? h('span', { class: 'pn-node-go', text: 'Starta' }) : null))));
    });
    return h('section', { class: 'pn-unit' + (unit.xmas ? ' is-xmas' : '') + (open ? '' : ' is-locked'), 'data-unit': unit.id },
      h('h2', { class: 'pn-unit-h' }, h('button', {
        type: 'button', class: 'pn-unit-head', 'aria-expanded': shut ? 'false' : 'true', 'aria-controls': list.id,
        'data-on-click': 'pn:fold', 'data-unit': unit.id,
      },
      h('span', { class: 'pn-unit-mark', icon: open ? (unit.xmas ? 'tree' : 'keys') : 'lock' }),
      h('span', { class: 'pn-unit-text' },
        h('span', { class: 'pn-unit-title', text: unit.title }),
        h('span', { class: 'pn-unit-sub', text: open ? unit.sub : opensAfter(unit, entries) })),
      stars ? h('span', { class: 'pn-unit-stars', role: 'img', 'aria-label': `${stars} av ${3 * entries.length} stjärnor` }, h('span', { icon: 'star' }), String(stars)) : null,
      h('span', { class: 'pn-unit-count', role: 'img', 'aria-label': `${done.length} av ${entries.length} lektioner klara`, text: `${done.length}/${entries.length}` }),
      h('span', { class: 'pn-unit-fold', icon: 'chevron' }))),
      list);
  }

  function fold(elem) {
    const list = document.getElementById(elem.getAttribute('aria-controls'));
    list.hidden = !list.hidden;
    folded.set(elem.getAttribute('data-unit'), list.hidden);
    elem.setAttribute('aria-expanded', list.hidden ? 'false' : 'true');
  }

  function renderPath() {
    const next = nextLesson();
    dom.path.textContent = '';
    for (const unit of S.UNITS) dom.path.append(unitNode(unit, next));
    // The day's repetition stands before the lesson that is next: what is
    // known already is what a day's playing begins with.
    const card = practice.todayCard();
    const current = dom.path.querySelector('.pn-node[data-state="current"]');
    if (card && current) current.closest('li').before(h('li', { class: 'pn-today' }, card));
    else if (card) dom.path.prepend(h('div', { class: 'pn-today' }, card));
  }

  function levelDots(song) {
    const dots = h('span', { class: 'pn-level', role: 'img', 'aria-label': `Svårighet ${song.level} av 3` });
    for (let k = 1; k <= 3; k++) dots.append(h('i', { class: k <= song.level ? 'is-on' : '' }));
    return dots;
  }

  function songCard(song) {
    const got = store.songs[song.id];
    return h('button', { type: 'button', class: 'pn-song' + (song.xmas ? ' is-xmas' : ''), 'data-song': song.id, 'data-on-click': 'pn:song' },
      h('span', { class: 'pn-song-mark', icon: SONG_ICON[song.id] || (song.xmas ? 'tree' : song.own ? 'pen' : 'note') }),
      h('span', { class: 'pn-song-text' },
        h('span', { class: 'pn-song-title', text: song.title }),
        h('span', { class: 'pn-song-by', text: song.own ? 'Egen låt' : song.by })),
      h('span', { class: 'pn-song-meta' },
        starRow(got ? got.stars : 0),
        got && got.top ? h('span', { class: 'pn-song-top', role: 'img', 'aria-label': `Klarad i ${got.top} procent av låtens tempo`, text: `${got.top} %` }) : null,
        song.own ? null : levelDots(song)));
  }

  function renderSongs() {
    const group = (id, title, songs, more) => h('section', { class: 'pn-songgroup', 'data-group': id },
      h('h2', { class: 'pn-h', text: title }), h('div', { class: 'pn-songgrid' }, ...songs.map(songCard), more || null));
    const xmas = group('xmas', 'Julsånger', S.SONGS.filter(s => s.xmas));
    const year = group('year', 'Året runt', S.SONGS.filter(s => !s.xmas));
    const mine = group('own', 'Egna låtar', store.own, h('button', { type: 'button', class: 'pn-song pn-song-new', 'data-on-click': 'pn:own' },
      h('span', { class: 'pn-song-mark', icon: 'plus' }),
      h('span', { class: 'pn-song-text' }, h('span', { class: 'pn-song-title', text: 'Ny egen låt' }), h('span', { class: 'pn-song-by', text: 'Skriv av noter, eller spela in den i takt' }))));
    dom.songs.textContent = '';
    dom.songs.append(...(S.isXmas(today()) ? [xmas, year] : [year, xmas]), mine);
  }

  const WEEKDAYS = ['sö', 'må', 'ti', 'on', 'to', 'fr', 'lö'];

  function renderBadges() {
    const day = today();
    const lv = G.level(store.xp);
    const streak = G.streakNow(store, day);
    dom.badges.textContent = '';
    const week = h('div', { class: 'pn-week', role: 'img', 'aria-label': 'De senaste sju dagarna' });
    for (const d of G.week(store, day)) {
      const [y, m, dd] = d.day.split('-').map(Number);
      week.append(h('span', { class: 'pn-day' + (d.met ? ' is-met' : d.xp ? ' is-some' : '') + (d.day === day ? ' is-today' : '') },
        h('i', { icon: d.met ? 'check' : null }), h('small', { text: WEEKDAYS[new Date(y, m - 1, dd).getDay()] })));
    }
    dom.badges.append(h('div', { class: 'pn-summary' },
      h('div', { class: 'pn-tile pn-tile-level' },
        h('span', { class: 'pn-tile-big', text: `Nivå ${lv.level}` }),
        h('div', { class: 'pn-bar', role: 'img', 'aria-label': `${lv.into} av ${lv.need} poäng till nästa nivå` }, h('i', { style: `width: ${Math.round(100 * lv.into / lv.need)}%` })),
        h('small', { text: `${store.xp} poäng · ${lv.need - lv.into} till nivå ${lv.level + 1}` })),
      h('div', { class: 'pn-tile' }, h('span', { class: 'pn-tile-big', text: String(streak) }), h('small', { text: `${streak === 1 ? 'dag' : 'dagar'} i rad · som mest ${store.streak.best}` })),
      h('div', { class: 'pn-tile' }, h('span', { class: 'pn-tile-big', text: String(store.notes) }), h('small', { text: 'toner spelade rätt' })),
      h('div', { class: 'pn-tile pn-tile-week' }, week, h('small', { text: `Dagens mål: ${store.days[day] || 0} av ${store.settings.goal} poäng` }))));
    const grid = h('div', { class: 'pn-badgegrid' });
    for (const b of G.BADGES) {
      const got = store.badges[b.id];
      grid.append(h('div', { class: 'pn-badge' + (got ? ' is-got' : ''), 'data-badge': b.id },
        h('span', { class: 'pn-badge-mark', icon: b.icon }),
        h('b', { text: b.title }),
        h('small', { text: got ? `Klart ${String(got).slice(0, 10)}` : b.how })));
    }
    dom.badges.append(h('h2', { class: 'pn-h', text: 'Märken' }), grid);
  }

  function renderHome() {
    renderStats();
    renderPath();
    practice.render(dom.practice);
    renderSongs();
    renderBadges();
    showTab(tab);
  }

  /* Home with what has come from elsewhere: what is looked at stays where it
     is, though there may be more above it - what has the keyboard, or else
     what is nearest the top - and the keyboard stays there too. */
  function homeAgain() {
    const { scroller } = dom;
    const things = () => [...dom[tab].querySelectorAll('button, .pn-badge')];
    const called = e => JSON.stringify({ ...e.dataset, state: '' });    // what it is, however far one has come with it
    const place = e => e.getBoundingClientRect().top;
    const inSight = e => place(e) >= place(scroller) && place(e) < innerHeight;
    const on = things().find(e => e === document.activeElement);
    const looked = [on, ...things()].filter(e => e && inSight(e)).map(e => [called(e), place(e)]);
    renderHome();
    const now = new Map(things().map(e => [called(e), e]));
    const same = looked.find(([name]) => now.has(name) && now.get(name).getClientRects().length);
    if (same) scroller.scrollTop += place(now.get(same[0])) - same[1];
    if (on && now.has(called(on))) now.get(called(on)).focus({ preventScroll: true });
  }

  const TABS = ['path', 'practice', 'songs', 'badges'];
  const places = {};       // tab -> how far down it was left

  function showTab(name) {
    tab = TABS.includes(name) ? name : 'path';
    for (const t of TABS) {
      const b = document.getElementById(`pn-tab-${t}`);
      b.setAttribute('aria-selected', t === tab ? 'true' : 'false');
      b.tabIndex = t === tab ? 0 : -1;
      dom[t].hidden = t !== tab;
    }
    if (view === 'home') D.refit(dom[tab]);
  }

  function keepPlace() {
    if (view === 'home') places[tab] = dom.scroller.scrollTop;
  }

  /* Where a tab was left - and on the path, the lesson to do next. */
  function findPlace() {
    const b = tab === 'path' ? dom.path.querySelector('.pn-node[data-state="current"]') : null;
    if (b) b.scrollIntoView({ block: 'center' });
    else dom.scroller.scrollTop = places[tab] || 0;
  }

  function openTab(name) {
    keepPlace();
    showTab(name);
    findPlace();
  }

  /* Left, Right, Home and End along the row of tabs. */
  function tabKey(e, t) {
    const k = TABS.indexOf(t.getAttribute('data-tab'));
    const to = { ArrowLeft: k - 1, ArrowRight: k + 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    openTab(TABS[(to + TABS.length) % TABS.length]);
    document.getElementById(`pn-tab-${tab}`).focus();
  }

  function show(name) {
    keepPlace();
    if (view === 'song' && name !== 'song') songPage.leave();
    // However a lesson is left - a song sent to somebody may be opened in the
    // middle of one - nothing of it goes on.
    if (name !== 'lesson') {
      stopCtl();
      run = null;
      mic.resume = false;
      if (!toast.id) dom.toast.hidden = true;
    }
    view = name;
    for (const v of ['home', 'lesson', 'finish', 'song']) dom[v].hidden = v !== name;
    document.documentElement.classList.toggle('pn-deep', name !== 'home');
    if (name === 'home') {
      renderHome();
      findPlace();
      sleepOK();
      pastLeave();
    } else {
      wake();
      pastEnter();
    }
    stayLit();
  }

  /* ── The browser's Back ───────────────────────────────────────────────── */

  /* Away from home the page has an entry of its own in the browser's history.
     Back - on a phone a swipe from the edge, easily made by mistake at the
     piano - then does what the page's own way back does, and in the middle of
     a lesson asks first, and does not leave the page.

     A link opened in the page that is open already (piano-share.js, and an
     invitation to a family) makes an entry too. That is no step back, and is
     known by being the only one without a state. */
  const past = { mine: false, leaving: false };

  function pastEnter() {
    if (past.mine || past.leaving) return;
    history.replaceState({}, '');
    history.pushState({ pn: true }, '');
    past.mine = true;
  }

  function pastLeave() {
    if (!past.mine) return;
    past.mine = false;
    past.leaving = true;
    history.back();
  }

  function onPop() {
    if (past.leaving) {
      past.leaving = false;            // the page's own step, taken
      if (view !== 'home') pastEnter();
      return;
    }
    if (!history.state) return;
    past.mine = !!history.state.pn;
    if (view === 'home') return;
    const d = document.querySelector('dialog[open]');
    if (d) d.close();
    else goBack();
    if (view !== 'home') pastEnter();
  }

  /* What a view's own way back does. */
  function goBack() {
    if (view === 'lesson') quit();
    else if (view === 'finish') leaveFinish();
    else goHome();
  }

  /* ── A lesson ─────────────────────────────────────────────────────────── */

  function startLesson(id) {
    const entry = S.lessonById(id);
    if (!entry || !isOpen(entry)) { goHome(); return; }
    const got = store.lessons[id];
    const ex = S.buildLesson(id, { seed: got ? got.times : 0, own: store.own });
    if (!ex.length) return;
    begin({
      kind: 'lesson', id, title: fill(entry.lesson.title), ex, concert: entry.lesson.kind === 'concert', left: !!entry.lesson.left,
      songId: ex.some(x => x.songId) ? entry.lesson.song : null,
    });
  }

  /* r: kind - 'lesson', 'song' (all of one, or part), 'drill' (its hard
     places), 'review' or 'game' - id, title and ex; back, the way out of it
     (null: home); songId, the song it has been about. */
  function begin(r) {
    PN_SOUND.context();
    run = Object.assign({ i: 0, items: 0, right: 0, notes: 0, real: false, graded: null, back: null, songId: null }, r);
    show('lesson');
    if (store.settings.mic && !mic.on && !byCable()) micStart();
    showExercise();
  }

  function stopCtl() {
    if (ctl && ctl.stop) ctl.stop();
    ctl = null;
    clearTimers();
    goFn = null;
    altFn = null;
  }

  function showExercise() {
    stopCtl();
    run.answered = false;
    const ex = run.ex[run.i];
    progress(run.i / run.ex.length);
    dom.card.hidden = true;
    dom.card.textContent = '';
    dom.after.hidden = true;
    dom.after.textContent = '';
    dom.lesson.setAttribute('data-type', ex.type);
    feedback('', '');
    setGo(null);
    setAlt(null);
    ctl = CONTROL[ex.type](ex);
  }

  function progress(share) {
    const v = Math.round(100 * share);
    dom.progressFill.style.width = `${v}%`;
    dom.progress.setAttribute('aria-valuenow', String(v));
  }

  function advance() {
    if (!run) return;
    run.i++;
    if (run.i >= run.ex.length) finish();
    else showExercise();
  }

  function score(items, right, notes) {
    run.items += items;
    run.right += right;
    run.notes += notes;
  }

  function setPrompt(title, sub) {
    dom.prompt.textContent = title;
    dom.sub.textContent = sub || '';
  }

  function setGo(label, fn, quiet) {
    goFn = label ? fn : null;
    dom.go.hidden = !label;
    dom.go.textContent = label || '';
    dom.go.classList.toggle('pn-btn-go', !quiet);
    dom.go.classList.toggle('pn-btn-quiet', !!quiet);
  }

  function setAlt(label, fn, primary) {
    altFn = label ? fn : null;
    dom.alt.hidden = !label;
    dom.alt.textContent = label || '';
    dom.alt.classList.toggle('pn-btn-go', !!primary);
    dom.alt.classList.toggle('pn-btn-quiet', !primary);
  }

  function feedback(text, kind) {
    dom.feedback.textContent = text;
    dom.feedback.setAttribute('data-state', kind || '');
    dom.foot.setAttribute('data-state', kind || '');
  }

  /* On to the next exercise by itself, with a button for the impatient. */
  function autoNext(ms) {
    run.answered = true;
    soon(advance, ms);
    setGo('Fortsätt', advance);
  }

  const PRAISE = ['Rätt!', 'Snyggt!', 'Bra jobbat!', 'Precis!', 'Just det!', 'Strålande!', 'Vad fint!'];
  const praise = () => PRAISE[(run.i * 3 + run.right) % PRAISE.length];

  /* Letters under the notes: as the exercise says, unless the settings say
     otherwise - or as chosen on the song's own page (exact). */
  const wantLetters = ex => (ex.exact || store.settings.letters === 'auto' ? !!ex.letters : store.settings.letters === 'always');

  /* The page's companion: a note with a face (and a red cap in winter). */
  function mascot(mood) {
    const month = new Date().getMonth();
    const cap = month >= 10 || month === 0;
    return h('span', { class: `pn-mascot is-${mood || 'calm'}`, 'aria-hidden': 'true' }, (() => {
      const g = sv('svg', { viewBox: '0 0 96 110', width: 96, height: 110 });
      g.append(sv('path', { d: 'M71 62V14c9 3 17 9 17 22', class: 'pn-m-stem' }));
      g.append(sv('ellipse', { cx: 44, cy: 70, rx: 34, ry: 27, transform: 'rotate(-14 44 70)', class: 'pn-m-body' }));
      g.append(sv('circle', { cx: 33, cy: 64, r: 8, class: 'pn-m-eye' }), sv('circle', { cx: 55, cy: 60, r: 8, class: 'pn-m-eye' }));
      g.append(sv('circle', { cx: 35, cy: 65, r: 3.4, class: 'pn-m-pupil' }), sv('circle', { cx: 57, cy: 61, r: 3.4, class: 'pn-m-pupil' }));
      g.append(sv('path', { d: mood === 'cheer' ? 'M34 79c6 9 18 7 23-2' : 'M36 80c5 5 13 4 18-1', class: 'pn-m-mouth' }));
      if (cap) {
        g.append(sv('path', { d: 'M17 51C22 30 44 22 62 34l-4 9z', class: 'pn-m-cap' }));
        g.append(sv('path', { d: 'M15 53c12-9 30-13 46-9', class: 'pn-m-brim' }));
        g.append(sv('circle', { cx: 64, cy: 33, r: 5, class: 'pn-m-bob' }));
      }
      return g;
    })());
  }

  /* ── The exercises ────────────────────────────────────────────────────── */

  const soundingIndex = notes => notes.map((n, i) => (n.rest ? -1 : i)).filter(i => i >= 0);

  /* How an exercise's notes are drawn, on the strip and on the sheet. */
  const look = ex => ({ time: ex.time, clef: ex.clef, left: ex.left, letters: wantLetters(ex), fingers: ex.fingers, fing: ex.fing });

  function drawMelody(ex) {
    showStaff(ex.notes, look(ex));
    showKeys(ex.notes.map(n => n.midi), { named: store.settings.keyNames, spell: ex.notes, left: ex.left });
  }

  /* One note by itself on the staff. */
  function drawNote(ex, letters) {
    showStaff(T.plainNotes([ex.note]), { plain: true, letters, clef: ex.clef });
  }

  /* A note read from the staff with no letter under it says how well it is
     known: what the day's repetition and the note hunt choose by. Saved at
     once: it has been read even if the lesson is left half way. */
  function readOne(ex, ok) {
    change(s => T.answer(s.skill, T.keyOf(ex.note.midi, ex.clef), ok, today()));
  }

  /**
   * The button "Lyssna", which plays a melody, and is "Stopp" while it does;
   * after() is called when it is over or has been stopped. Returns
   * { start, on, pause, stop }: pause ends it as the button does, stop is for
   * leaving and only makes it silent.
   */
  function listenButton(notes, bpm, after) {
    let halt = null;
    function over() {
      halt = null;
      staff.now(null);
      setAlt('Lyssna', start);
      if (after) after();
    }
    function pause() {
      if (!halt) return;
      halt();
      over();
    }
    function start() {
      if (halt) return;
      staff.clear();
      keys.hint(null);
      setAlt('Stopp', pause);
      halt = playback(notes, bpm, (i, n) => { staff.now(i); if (!n.rest) keys.light(n.midi, 'is-down'); }, over);
    }
    setAlt('Lyssna', start);
    return { start, pause, on: () => !!halt, stop() { if (halt) halt(); halt = null; } };
  }

  /**
   * A melody at the pupil's own pace, on the staff and keys already drawn.
   * opts: hint (the next key is lit from the start), onDone(wait).
   */
  function waitRun(ex, opts) {
    const idx = soundingIndex(ex.notes);
    const w = G.createWait(idx.map(i => ex.notes[i].midi), { anyOctave: store.settings.anyOctave });
    let lit = !!opts.hint;
    function point() {
      if (w.done()) { staff.now(null); keys.hint(null); return; }
      staff.now(idx[w.index()]);
      keys.hint(lit ? w.expected() : null);
    }
    point();
    return {
      begun: () => w.index() > 0,
      /* The place in the melody, as it was before something else was shown. */
      restore() {
        for (let k = 0; k < w.index(); k++) staff.mark(idx[k], 'is-right');
        point();
      },
      hear(ev) {
        const r = w.hear(ev);
        if (r.kind === 'right') {
          staff.mark(idx[r.index], 'is-right');
          lit = !!opts.hint;
          point();
          feedback('', '');
          if (r.done) opts.onDone(w);
          return 'right';
        }
        if (r.kind === 'wrong') {
          staff.shake(idx[r.index]);
          if (r.showHint) { lit = true; point(); }
          feedback(r.showHint ? `Det var ${nameOf(S.fromMidi(ev.midi))}. Titta på tangenten som lyser.` : `Det var ${nameOf(S.fromMidi(ev.midi))}. Prova igen!`, 'bad');
          return 'wrong';
        }
        return null;
      },
    };
  }

  function melodyDone(w) {
    score(w.total, w.total - w.mistakes(), w.total);
    feedback(w.mistakes() === 0 ? `${praise()} Alla toner rätt.` : `${praise()} ${w.total - w.mistakes()} av ${w.total} toner rätt på första försöket.`, 'good');
    effect('right');
    setAlt(null);
    autoNext(1500);
  }

  const CONTROL = {
    info(ex) {
      setPrompt(fill(ex.title), '');
      dom.card.hidden = false;
      dom.card.append(h('div', { class: 'pn-info' }, mascot('calm'), h('p', { class: 'pn-bubble', text: fill(ex.text) })));
      let player = null;
      if (ex.listen) {
        showStaff(ex.listen, Object.assign(look(ex), { letters: true }));
        showKeys(ex.listen.map(n => n.midi), { named: store.settings.keyNames, spell: ex.listen, left: ex.left });
        player = listenButton(ex.listen, 92);
        soon(player.start, 500);
      } else {
        if (ex.staff.length) showStaff(T.plainNotes(ex.staff), { plain: true, whole: true, letters: true, clef: ex.clef });
        else hideStaff();
        const shown = ex.keys.length ? ex.keys : ex.staff;
        showKeys(shown.map(n => n.midi), { named: true, spell: shown, left: ex.left });
        keys.show(ex.keys.map(n => n.midi));
        keys.fingers(ex.fingers, ex.left);
      }
      setGo('Fortsätt', advance);
      return player ? { hear: () => null, pause: player.pause, stop: player.stop } : { hear: () => null };
    },

    find(ex) {
      const target = ex.note;
      setPrompt(`Spela ${sayName(target)}`, ex.hint ? 'Tangenten lyser. Tryck ner den på pianot.' : ex.staff ? 'Vilken tangent hör till noten?' : 'Var sitter den?');
      if (ex.staff) {
        drawNote(ex, wantLetters(ex));
      } else {
        hideStaff();
        dom.card.hidden = false;
        dom.card.append(h('div', { class: 'pn-bigname', text: nameOf(target) }));
      }
      showKeys([target.midi], { named: store.settings.keyNames && ex.hint, spell: [target], left: ex.clef === 'bass' });
      keys.hint(ex.hint ? target.midi : null);
      let wrong = 0;
      let done = false;
      let lastWrong = null;
      return {
        hear(ev) {
          if (done) return null;
          if (G.matches(target.midi, ev, { anyOctave: store.settings.anyOctave })) {
            done = true;
            score(1, wrong ? 0 : 1, 1);
            if (ex.staff && !ex.hint && !wantLetters(ex)) readOne(ex, !wrong);
            keys.hint(null);
            staff.mark(0, 'is-right');
            feedback(`${praise()} Det är ${sayName(target)}.`, 'good');
            effect('right');
            autoNext(1200);
            return 'right';
          }
          if (ev.source === 'mic' && lastWrong && lastWrong.midi === ev.midi && ev.t - lastWrong.t < G.RING_MS) return null;
          lastWrong = { midi: ev.midi, t: ev.t };
          wrong++;
          if (wrong >= G.HINT_AFTER) { keys.hint(target.midi); keys.named(store.settings.keyNames); }
          feedback(wrong >= G.HINT_AFTER ? `Det var ${nameOf(S.fromMidi(ev.midi))}. Titta på tangenten som lyser.` : `Det var ${nameOf(S.fromMidi(ev.midi))}. Leta lite till!`, 'bad');
          return 'wrong';
        },
      };
    },

    name(ex) {
      const target = ex.note;
      setPrompt('Vilken ton är det?', ex.from === 'staff' ? 'Titta på noten och välj namn.' : 'Titta på tangenten som lyser och välj namn.');
      // The card first: beside it the notes' box has the size it will keep,
      // and the note is drawn in the middle of that.
      const row = h('div', { class: 'pn-choices', role: 'group', 'aria-label': 'Välj tonens namn' });
      dom.card.hidden = false;
      dom.card.append(row);
      if (ex.from === 'staff') drawNote(ex, false);
      else hideStaff();
      showKeys(ex.choices.map(n => n.midi), { named: false, spell: ex.choices, left: ex.clef === 'bass' });
      if (ex.from === 'key') keys.hint(target.midi);
      let wrong = 0;
      let done = false;
      function answer(n, button) {
        if (done) return;
        if (n.midi === target.midi) {
          done = true;
          if (button) button.classList.add('is-right');
          else for (const b of row.children) if (Number(b.getAttribute('data-midi')) === target.midi) b.classList.add('is-right');
          score(1, wrong ? 0 : 1, 0);
          if (ex.from === 'staff') readOne(ex, !wrong);
          staff.mark(0, 'is-right');
          keys.named(true);
          keys.hint(target.midi);
          feedback(`${praise()} Det är ${sayName(target)}.`, 'good');
          effect('right');
          autoNext(1300);
        } else {
          wrong++;
          if (button) { button.classList.add('is-wrong'); button.disabled = true; }
          feedback('Inte den. Prova en annan!', 'bad');
          effect('wrong');
        }
      }
      for (const n of ex.choices) {
        const b = h('button', { type: 'button', class: 'pn-choice', 'data-midi': n.midi, text: sayName(n) });
        b.addEventListener('click', () => answer(n, b));
        row.append(b);
      }
      // The choices are in now, and may have changed the boxes' sizes.
      staff.fit();
      return {
        // The note may be answered on the piano too, where that says something.
        hear(ev) {
          if (done || ex.from !== 'staff') return null;
          if (G.matches(target.midi, ev, { anyOctave: store.settings.anyOctave })) { answer(target, null); return 'right'; }
          return null;
        },
      };
    },

    echo(ex) {
      drawMelody(ex);
      let stop = null;
      let w = null;
      function listen() {
        w = null;
        staff.clear();
        keys.hint(null);
        feedback('', '');
        setPrompt('Lyssna och härma', 'Först spelar jag …');
        setAlt(null);
        stop = playback(ex.notes, 84, (i, n) => { staff.now(i); if (!n.rest) keys.light(n.midi, 'is-down'); }, turn);
      }
      function turn() {
        stop = null;
        setPrompt('Lyssna och härma', '… och nu är det din tur!');
        setAlt('Lyssna igen', listen);
        w = waitRun(ex, { hint: ex.hint, onDone: melodyDone });
      }
      setPrompt('Lyssna och härma', 'Först spelar jag …');
      soon(listen, 350);
      return {
        hear: ev => (w ? w.hear(ev) : null),
        begun: () => !!w && w.begun(),
        pause() { if (stop) { stop(); turn(); } },
        stop() { if (stop) stop(); },
      };
    },

    play(ex) {
      drawMelody(ex);
      setPrompt(ex.again ? 'En gång till!' : ex.song || (ex.whole ? 'Hela vägen' : 'Spela noterna'),
        ex.again ? 'Nu utan lika mycket hjälp. Ta det lugnt.' : 'Spela i din egen takt. Jag väntar på rätt ton.');
      const w = waitRun(ex, { hint: ex.hint, onDone: melodyDone });
      // Listening in the middle of it: what was already played stays played.
      const player = listenButton(ex.notes, ex.bpm || 92, w.restore);
      return { hear: ev => (player.on() ? null : w.hear(ev)), begun: w.begun, pause: player.pause, stop: player.stop };
    },

    /*
       In time: a count-in and a line that moves over the notes, and then
       each note as it came - right, early, late or not at all - on a sheet,
       and what was heard, for the player to hear.

       ex.grade: a concert, whose stars are this one's. ex.full: the song's
       own tempo, of which ex.step is the share to play in, in per cent. With
       ex.ladder it is played time after time, the next time a step faster
       when it went well, until it has gone well at full tempo, nobody plays
       or "Klar" is pressed.
    */
    tempo(ex) {
      const idx = soundingIndex(ex.notes);
      const wanted = idx.map(i => ({ midi: ex.notes[i].midi, start: ex.notes[i].start }));
      const firstNote = ex.notes[idx[0]];
      const lastNote = ex.notes[ex.notes.length - 1];
      const per = ex.time || 4;
      // The count-in: a whole bar, or the bar up to where the melody begins.
      const lead = firstNote.beat > 0 ? (firstNote.beat >= 2 ? firstNote.beat : firstNote.beat + per) : per;
      const length = lastNote.start + lastNote.beats - firstNote.start;
      const title = ex.ladder ? 'Tempotrappan' : ex.song || 'Spela i takt';
      let step = ex.step || 0;
      const tempoNow = () => Math.round((step ? ex.full * step / 100 : ex.bpm) * tempoScale);
      let bpm = tempoNow();
      let state = 'ready';
      let take = null;
      let t0 = 0;
      let raf = 0;
      let best = null;           // the best time's result, and its step on the ladder
      let hits = 0;              // the notes that came, in every time
      let heard = [];            // what was heard: { midi, t, i }, t in seconds from the first note
      let count = null;
      let player = null;
      let ids = [];

      function halt() {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        for (const id of ids) clearTimeout(id);
        ids = [];
        if (player) player.stop();
        if (count) count.textContent = '';
      }

      function draw() {
        drawMelody(ex);
        dom.after.hidden = true;
        count = h('div', { class: 'pn-count', 'aria-hidden': 'true' });
        dom.staff.append(count);
      }

      /* The ladder's steps, the one being played marked. */
      function showStep(text) {
        dom.sub.textContent = '';
        if (ex.ladder) {
          dom.sub.append(h('span', { class: 'pn-steps', 'aria-hidden': 'true' }, ...T.LADDER.map(s =>
            h('i', { class: s === step ? 'is-now' : best && best.step >= s && best.accuracy >= 0.9 ? 'is-done' : '' }))));
        }
        dom.sub.append(h('span', { text }));
      }

      function ready() {
        halt();
        state = 'ready';
        draw();
        feedback('', '');
        dom.prompt.textContent = title;
        showStep(ex.ladder ? `${step} % av tempot. Ett steg upp när det går bra.` : 'Följ strecket, och spela vidare även om en ton blir fel.');
        setGo(best ? 'En gång till' : 'Starta', start);
        player = listenButton(ex.notes, tempoNow());
        if (best) setAlt('Fortsätt', commit, true);
      }

      function start() {
        halt();
        draw();
        feedback('', '');
        bpm = tempoNow();
        const beatMs = 60000 / bpm;
        take = G.createTempo(wanted, bpm, { anyOctave: store.settings.anyOctave });
        heard = [];
        t0 = performance.now() + lead * beatMs + 400;
        state = 'running';
        setGo(null);
        setAlt('Börja om', ready);
        dom.prompt.textContent = title;
        showStep(`${ex.ladder ? `${step} %. ` : ''}Räkna med: ${Array.from({ length: per }, (_, k) => k + 1).join(', ')} …`);
        for (let k = 0; k < lead + length; k++) {
          const at = t0 + (k - lead) * beatMs;
          if (store.settings.tick) ids.push(soundAt(at, delay => PN_SOUND.tick(k % per === 0, delay)));
          ids.push(later(() => {
            count.textContent = k < lead ? String((k % per) + 1) : '';
            for (const [el, on] of [[count, 'is-beat'], [dom.lesson, 'is-beat']]) {
              el.classList.remove(on);
              void el.getBoundingClientRect();
              el.classList.add(on);
            }
          }, at - performance.now()));
        }
        raf = requestAnimationFrame(frame);
      }

      function frame(now) {
        raf = 0;
        if (state !== 'running') return;
        const t = (now - t0) / 1000;
        staff.playhead(firstNote.start + t / take.beat);
        const told = t - (mic.on ? MIC_LATE : 0);
        for (const j of take.sweep(told)) staff.mark(idx[j], 'is-missed');
        if (told > length * take.beat + take.window + 0.15) { over(); return; }
        raf = requestAnimationFrame(frame);
      }

      function over() {
        halt();
        state = 'done';
        take.sweep(Infinity);
        const res = Object.assign(take.result(), { step });
        const how = T.timing(take.state());
        hits += res.hits;
        // On the ladder the highest step that went well counts, else the best try.
        const well = r => (ex.ladder && r.accuracy >= 0.9 ? 1000 + r.step : 0) + r.accuracy;
        if (!best || well(res) > well(best)) best = res;
        showTake(how);
        if (ex.songId && res.hits) {
          const at = idx.map(i => ex.notes[i].i);
          change(s => {
            // One of the player's own may have been changed elsewhere while it was played, or taken away.
            const song = S.songById(ex.songId, s.own);
            const now = song ? S.songNotes(song).notes : [];
            const same = at.every((i, k) => now[i] && now[i].midi === wanted[k].midi);
            if (same) G.markHard(s, song.id, at, at.filter((_, k) => how.notes[k] === 'missed'), S.hash(song.text));
          });
        }
        const n = G.stars(res.accuracy);
        let text = `${res.hits} av ${res.total} toner i takt.`;
        if (res.accuracy >= 0.9) text = `${praise()} ${text}`;
        else if (res.hits >= 3 && res.late > 0.12) text += ' Du kommer lite efter takten – våga spela på slaget.';
        else if (res.hits >= 3 && res.late < -0.12) text += ' Du har lite bråttom – vänta in slaget.';
        else if (res.accuracy < 0.5) text += ' Pröva en gång till, eller lyssna först.';
        effect(n === 3 ? 'done' : 'star');
        if (ex.ladder) { climbOn(res, text); return; }
        feedback(text, res.accuracy >= 0.5 ? 'good' : '');
        if (res.accuracy >= 0.5) { setAlt('En gång till', start); setGo('Fortsätt', commit); }
        else { setAlt('Fortsätt ändå', commit); setGo('En gång till', start); }
      }

      /* The ladder's next step. It begins by itself after a while, as long as
         somebody plays: the hands are on the keys. */
      function climbOn(res, text) {
        const next = T.climb(step, res.accuracy);
        const from = step;
        step = next.step;
        if (next.move === 'top') {
          feedback(`Hela vägen upp! ${text}`, 'good');
          setAlt('En gång till', start);
          setGo('Klar', commit);
          return;
        }
        const say = next.move === 'up' ? `Upp till ${step} %!` : next.move === 'down' ? `Ner till ${step} %.` : `Kvar på ${step} %.`;
        feedback(`${text} ${say}`, res.accuracy >= 0.5 ? 'good' : '');
        showStep(next.move === 'up' ? `${from} % klarat.` : `Det var ${from} %.`);
        setAlt('Klar', commit);
        setGo('Nästa varv', start);
        if (!res.hits) return;
        state = 'next';
        ids.push(later(start, NEXT_MS / tempoScale));
      }

      /* The whole of it on a sheet, each note as it came. */
      function showTake(how) {
        const marks = ex.notes.map(() => null);
        how.notes.forEach((v, k) => { marks[idx[k]] = v; });
        showStep('Så gick det, ton för ton.');
        dom.staff.textContent = '';
        staff = D.sheet(dom.staff, ex.notes, Object.assign(look(ex), { fingers: null, fing: null, marks, label: 'Så gick det' }));
        how.notes.forEach((v, k) => staff.mark(idx[k], v === 'missed' ? 'is-missed' : 'is-right'));
        const said = [['missed', '×', 'kom inte'], ['early', '‹', 'lite för tidigt'], ['late', '›', 'lite för sent']].filter(([v]) => how.notes.includes(v));
        dom.after.textContent = '';
        dom.after.append(
          h('p', { class: 'pn-legend' }, ...said.map(([v, sign, t]) => h('span', {}, h('b', { class: `is-${v}`, text: sign }), ` ${t}`))),
          heard.length ? h('button', { type: 'button', class: 'pn-btn pn-btn-quiet', 'data-on-click': 'pn:replay', text: 'Hör dig själv' }) : null);
        dom.after.hidden = !dom.after.querySelector('span, button');
      }

      /* What was heard, as it was heard, over the beat. */
      function replay(button) {
        const on = player && player.on();
        halt();
        if (on) return;
        if (state === 'next') state = 'done';
        const beat = take.beat;
        const from = Math.min(0, heard[0].t);
        const begins = performance.now() + 60 + (PN_SOUND.latency() + AHEAD) * 1000;
        const at = t => begins + (t - from) * 1000;
        const mine = [];
        heard.forEach((e, k) => {
          const until = k + 1 < heard.length ? heard[k + 1].t : e.t + beat;
          mine.push(soundAt(at(e.t), delay => sound(e.midi, { delay, dur: Math.max(0.12, Math.min(beat * 1.5, until - e.t) * 0.9) })));
          mine.push(later(() => { staff.now(e.i); keys.light(e.midi, e.i === null ? 'is-wrong' : 'is-down'); }, at(e.t) - performance.now()));
        });
        if (store.settings.tick) for (let k = 0; k < length; k++) mine.push(soundAt(at(k * beat), delay => PN_SOUND.tick((firstNote.beat + k) % per === 0, delay)));
        const end = Math.max(length * beat, heard[heard.length - 1].t + beat);
        const done = () => { player = null; staff.now(null); button.textContent = 'Hör dig själv'; };
        mine.push(later(done, at(end) + 200 - performance.now()));
        button.textContent = 'Stopp';
        const stop = () => { for (const id of mine) clearTimeout(id); hush(); done(); };
        player = { on: () => true, stop, pause: stop };
      }

      function commit() {
        halt();
        score(best.total, best.hits, ex.ladder ? hits : best.hits);
        if (ex.grade || ex.step) run.graded = best.accuracy;
        if (ex.step) run.share = best.step;
        advance();
      }

      ready();
      return {
        hear(ev) {
          if (state !== 'running') return null;
          const t = (ev.t - t0) / 1000;
          const r = take.hear(ev, t);
          if (t > -take.window) heard.push({ midi: ev.midi, t, i: r.kind === 'hit' ? idx[r.index] : null });
          if (r.kind !== 'hit') return null;
          staff.mark(idx[r.index], 'is-right');
          return 'right';
        },
        pause() {
          if (state === 'running') { ready(); return; }
          if (state === 'next') state = 'done';
          if (player) player.pause();
          halt();
        },
        stop: halt,
        replay,
        begun: () => state === 'running' && heard.length > 0,
        keep: () => (best ? commit : null),
        info: () => ({ state, bpm, lead, t0, step, times: take ? take.times.slice() : [], midis: wanted.map(n => n.midi), best, heard: heard.length, replaying: !!player && state !== 'ready' && player.on() }),
      };
    },
  };

  /* ── A lesson is over ─────────────────────────────────────────────────── */

  function confetti(host) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = h('div', { class: 'pn-confetti', 'aria-hidden': 'true' });
    for (let k = 0; k < 36; k++) {
      box.append(h('i', { style: `--x: ${(k * 37) % 100}%; --d: ${((k * 53) % 90) / 100}s; --r: ${(k * 71) % 360}deg; --c: ${k % 4}` }));
    }
    host.append(box);
    setTimeout(() => box.remove(), 4200);
  }

  const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
  /* The places of a song to practise by themselves: how many, from its notes missed. */
  const hardPlaces = song => (song ? T.chunks(S.songNotes(song).notes, hardOf(song), 4).length : 0);

  /* What each kind of ending says: its heading and the line under it. */
  function endingWords(was, out) {
    if (was.kind === 'lesson') return [out.stars === 3 ? 'Strålande!' : out.stars === 2 ? 'Bra jobbat!' : 'Lektionen är klar!', was.title];
    if (was.kind === 'review') return ['Repetitionen är klar!', 'Det du kan sitter lite bättre nu.'];
    if (was.kind === 'game') return [out.record ? 'Nytt rekord!' : 'Bra spelat!', was.title];
    if (was.kind === 'drill') {
      const left = hardPlaces(S.songById(was.id, store.own));
      return ['Bra övat!', left ? `${many(left, 'ställe', 'ställen')} kvar att öva på.` : 'Alla svåra ställen satt den här gången.'];
    }
    if (was.ladder) return [was.title, was.graded < 0.9 ? 'Nästa gång börjar trappan där du är.' : was.share >= 100 ? 'Hela vägen upp, till fullt tempo!' : `Du klarade ${was.share} % av låtens tempo.`];
    return [was.title, out.stars === 3 ? 'Strålande spelat!' : 'Bra spelat!'];
  }

  let ended = null;        // the run that is over: what "again" and "back" are about

  function finish() {
    const was = run;
    stopCtl();
    run = null;
    ended = was;
    const accuracy = was.graded !== null ? was.graded : was.items ? was.right / was.items : 1;
    const result = { accuracy, notes: was.notes, real: was.real };
    const day = today();
    const ctx = { xmas: xmasCount, concert: was.concert, left: was.left, part: was.part, share: was.share, ladder: was.ladder };
    const out = change(s => (was.kind === 'lesson' ? G.finishLesson(s, was.id, result, day, ctx)
      : was.kind === 'review' ? G.finishReview(s, result, day, ctx)
        : was.kind === 'game' ? G.finishGame(s, was.id, was.score, result, day, ctx)
          : G.finishSong(s, was.id, result, day, ctx)));
    if (!out) return;                  // somebody else plays here now, and the page goes home (follow)
    lastFinish = {
      id: was.id, kind: was.kind, stars: out.stars === undefined ? null : out.stars, xp: out.xp, accuracy, streak: out.streak.after,
      badges: out.badges.map(b => b.id), score: was.kind === 'game' ? out.score : null, record: !!out.record,
    };
    show('finish');

    const [title, sub] = endingWords(was, out);
    const game = was.kind === 'game';
    const stars = game ? null : h('div', { class: 'pn-finish-stars', role: 'img', 'aria-label': `${out.stars} av 3 stjärnor` });
    for (let k = 1; stars && k <= 3; k++) stars.append(h('span', { class: k <= out.stars ? 'pn-star is-on' : 'pn-star', icon: 'star', style: `--k: ${k}` }));
    const tile = (value, text, isNew) => h('div', { class: 'pn-tile' + (isNew ? ' is-new' : '') }, h('span', { class: 'pn-tile-big', text: value }), h('small', { text }));
    const tiles = h('div', { class: 'pn-finish-tiles' },
      game ? tile(String(out.score), was.unit, out.record) : null,
      game && !out.record ? tile(String(store.best[was.id] || 0), 'rekord') : null,
      tile(`+${out.xp}`, 'poäng'),
      game ? null : tile(`${Math.round(accuracy * 100)} %`, 'rätt'),
      tile(String(out.streak.after), `${out.streak.after === 1 ? 'dag' : 'dagar'} i rad`, out.streak.grew));
    const notes = [];
    if (out.goal.reached) notes.push(h('p', { class: 'pn-finish-note', text: `Dagens mål är nått: ${out.goal.after} poäng!` }));
    else if (out.goal.after < out.goal.target) notes.push(h('p', { class: 'pn-finish-note', text: `${out.goal.target - out.goal.after} poäng kvar till dagens mål.` }));
    if (out.level > out.levelBefore) notes.push(h('p', { class: 'pn-finish-note', text: `Du har nått nivå ${out.level}!` }));
    const badges = out.badges.length ? h('div', { class: 'pn-finish-badges' }, ...out.badges.map(b => h('div', { class: 'pn-badge is-got is-new' },
      h('span', { class: 'pn-badge-mark', icon: b.icon }), h('b', { text: b.title }), h('small', { text: 'Nytt märke!' })))) : null;

    // What to do now: the same again, what went wrong, and on.
    const quiet = (text, attrs) => h('button', Object.assign({ type: 'button', class: 'pn-btn pn-btn-quiet', text }, attrs));
    const next = was.kind === 'lesson' ? nextLesson() : null;
    const hard = was.kind === 'drill' ? 0 : hardPlaces(S.songById(was.songId, store.own));
    dom.finish.textContent = '';
    dom.finish.append(
      mascot('cheer'), h('h2', { text: title }), h('p', { class: 'pn-finish-sub', text: sub }),
      ...[stars, tiles, ...notes, badges].filter(Boolean),
      h('div', { class: 'pn-finish-btns' },
        was.kind === 'review' || (was.kind === 'drill' && !hardPlaces(S.songById(was.id, store.own))) ? null
          : quiet(was.kind === 'lesson' ? 'Gör om' : 'En gång till', { 'data-on-click': 'pn:again' }),
        hard ? quiet(`Öva det svåra (${many(hard, 'ställe', 'ställen')})`, { id: 'pn-drill', 'data-on-click': 'pn:drill', 'data-song': was.songId }) : null,
        next ? quiet('Till lektionerna', { 'data-on-click': 'pn:home' }) : null,
        h('button', Object.assign({ type: 'button', class: 'pn-btn pn-btn-go', id: 'pn-next' }, next
          ? { 'data-on-click': 'pn:lesson', 'data-id': next.id, text: 'Nästa lektion' }
          : { 'data-on-click': 'pn:home', text: was.backTo || 'Till lektionerna' }))));
    effect(out.stars === 3 || out.record ? 'fanfare' : 'done');
    if (out.stars === 3 || out.record || out.badges.length) confetti(dom.finish);
  }
  let lastFinish = null;

  const goHome = () => show('home');

  /* Out of what was played, to where it was begun. */
  function leaveTo(was) {
    if (was && was.back) was.back();
    else goHome();
  }
  const leaveFinish = () => leaveTo(ended);

  /* The same once more: a lesson with its draws made anew. */
  function again() {
    const was = ended;
    if (!was || view !== 'finish') return;
    if (was.kind === 'lesson') startLesson(was.id);
    else if (was.again) was.again();
  }

  const UNCOUNTED = {
    lesson: 'Lektionen räknas inte förrän den är klar.', review: 'Repetitionen räknas inte förrän den är klar.',
    game: 'Spelet räknas inte förrän det är slut.', song: 'Låten räknas inte förrän den är klar.',
  };

  /* The cross. What has been played to its end counts as it stands. Where
     leaving would lose something, it is asked about first. An exercise says
     itself whether it is in the middle of something (begun), and what there is
     of it already that counts (keep: the function that counts it). */
  function quit() {
    if (view !== 'lesson') return;
    const was = run;
    if (!was || !ctl) { leaveTo(was); return; }
    const last = was.i === was.ex.length - 1;
    const keep = !last ? null : was.answered ? advance : ctl.keep ? ctl.keep() : null;
    const begun = !was.answered && !!ctl.begun && ctl.begun();
    if (keep && !begun) { keep(); return; }
    if (!keep && !begun && !was.i && !was.answered) { leaveTo(was); return; }
    ask('Avsluta?', keep ? 'Varvet du är mitt i räknas inte, men ditt bästa gör det.' : UNCOUNTED[was.kind] || UNCOUNTED.song,
      'Avsluta', 'Fortsätt spela', keep || (() => leaveTo(was)));
  }

  /* ── Dialogs ──────────────────────────────────────────────────────────── */

  function openDialog(id) {
    const d = document.getElementById(id);
    if (!d || d.open) return;
    // What is under it comes to rest, as when the page is put away.
    if (view === 'lesson' && ctl && ctl.pause) ctl.pause();
    if (view === 'song') songPage.halt();
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
  }

  function closeDialog(e, elem) {
    const d = elem && elem.closest ? elem.closest('dialog') : elem;
    if (!d) return;
    if (typeof d.close === 'function') d.close();
    else { d.removeAttribute('open'); backHere(); }
  }

  function ask(title, text, yes, no, fn) {
    document.getElementById('pn-ask-title').textContent = title;
    document.getElementById('pn-ask-text').textContent = text;
    document.getElementById('pn-ask-yes').textContent = yes;
    document.getElementById('pn-ask-no').textContent = no;
    askFn = fn;
    openDialog('pn-ask');
  }

  function syncSettings() {
    const d = document.getElementById('pn-settings');
    const t = store.settings;
    for (const r of d.querySelectorAll('input[name="names"]')) r.checked = r.value === t.names;
    d.querySelector('select[name="letters"]').value = t.letters;
    d.querySelector('select[name="goal"]').value = String(t.goal);
    for (const k of ['keyNames', 'sound', 'tick', 'anyOctave', 'openAll']) d.querySelector(`input[name="${k}"]`).checked = !!t[k];
  }

  /* What the control says is read first: the controls follow the store when
     that has to be read anew. */
  function changeSetting(e, { name: k, value, checked }) {
    change(({ settings: t }) => {
      if (k === 'names' && (value === 'h' || value === 'b')) t.names = value;
      else if (k === 'letters' && ['auto', 'always', 'never'].includes(value)) { t.letters = value; t.songLetters = null; }
      else if (k === 'goal' && [20, 40, 60].includes(Number(value))) t.goal = Number(value);
      else if (['keyNames', 'sound', 'tick', 'anyOctave', 'openAll'].includes(k)) t[k] = !!checked;
    }, ['sound', 'tick', 'anyOctave'].includes(k));
    PN_SOUND.setOn(store.settings.sound);
    syncSettings();
    fillHelp();
    redraw();
  }

  /* Everything from the beginning. Where it is shared the songs are the whole
     family's, and stay; the marks too, for by them the other devices see that
     the rest has been taken away, and is not only missing here. Where it is
     not, nothing is to be taken away for anybody else later on. */
  function reset() {
    const shared = everywhere();
    const text = shared ? `De egna låtarna är hela familjens och blir kvar, men alla dina poäng, stjärnor och märken tas bort.${shared}`
      : 'Alla poäng, stjärnor, märken och egna låtar tas bort. Det går inte att ångra.';
    ask('Börja om från början?', text, 'Börja om', 'Behåll allt', () => {
      change(({ settings, mark, ownMark, own: songs }) => {
        store = G.validate(shared ? { mark, ownMark, own: songs } : null);
        Object.assign(store.settings, settings, { mic: false, openAll: false });
      });
      folded.clear();
      closeDialog(null, document.getElementById('pn-settings'));
      goHome();
    });
  }

  /* What is on screen, once more, with what has changed. */
  function redraw() {
    if (view === 'home') renderHome();
    else if (view === 'song') songPage.render();
    else if (view === 'lesson' && run) showExercise();
  }

  function fillHelp() {
    const body = document.getElementById('pn-songtable');
    body.textContent = '';
    for (const s of S.SONGS) body.append(h('tr', {}, h('td', { text: s.title }), h('td', { text: s.by })));
    for (const e of document.querySelectorAll('.pn-hname')) e.textContent = nameOf(S.pitch('B4'));
  }

  /* ── What the page's other files are given ────────────────────────────── */

  const kit = {
    get store() { return store; },
    set store(s) { store = s; PN_SOUND.setOn(store.settings.sound); },
    get dom() { return dom; },
    get view() { return view; },
    get run() { return run; },
    get tab() { return tab; },
    set tab(name) { showTab(name); },
    get listening() { return mic.on || !!(midiAccess && midiAccess.inputs.size); },
    get hurry() { return tempoScale; },
    today, style, nameOf, sayName, change, everywhere, xmasCount, isDone, hardOf, hardPlaces, many, mascot, praise,
    sound, effect, hush, soundAt, later, soon, playback, micStart,
    showStaff, hideStaff, showKeys, staff: () => staff, keys: () => keys,
    show, begin, finish, goHome, redraw, progress, score, setPrompt, setGo, setAlt, feedback, readOne,
    openDialog, closeDialog, ask, toast,
  };
  const songPage = PN_SONGPAGE(kit);
  const own = PN_OWN(kit);
  const practice = PN_PRACTICE(kit);
  const share = PN_SHARE(kit);
  Object.assign(kit, { songPage, own, share });
  Object.assign(CONTROL, practice.controls);

  /* ── Actions ──────────────────────────────────────────────────────────── */

  const actions = Object.assign({
    'pn:tab': (e, elem) => openTab(elem.getAttribute('data-tab')),
    'pn:fold': (e, elem) => fold(elem),
    'pn:lesson': (e, elem) => startLesson(elem.getAttribute('data-id')),
    'pn:song': (e, elem) => songPage.open(elem.getAttribute('data-song')),
    // After a lesson back to the lessons, after a song back to the song.
    'pn:drill': (e, elem) => songPage.drill(elem.getAttribute('data-song'), ended && ended.kind === 'lesson' ? { back: null, backTo: 'Till lektionerna' } : null),
    'pn:again': again,
    'pn:home': () => (view === 'finish' ? leaveFinish() : goHome()),
    'pn:quit': quit,
    'pn:go': () => { if (goFn) goFn(); },
    'pn:alt': () => { if (altFn) altFn(); },
    'pn:replay': (e, elem) => { if (ctl && ctl.replay) ctl.replay(elem); },
    'pn:mic': () => (mic.on ? (change(s => { s.settings.mic = false; }, true), micStop('user')) : micStart()),
    'pn:midi': midiStart,
    'pn:mictest': () => micStart(),
    'pn:help': () => openDialog('pn-help'),
    'pn:settings': () => { syncSettings(); openDialog('pn-settings'); renderMicTest(); },
    'pn:close': closeDialog,
    'pn:setting': changeSetting,
    'pn:reset': reset,
    'pn:askYes': (e, elem) => { const fn = askFn; askFn = null; closeDialog(e, elem); return fn ? fn() : undefined; },
    'pn:askNo': (e, elem) => { askFn = null; closeDialog(e, elem); },
  }, songPage.actions, own.actions, practice.actions, share.actions);

  /* ── Start-up ─────────────────────────────────────────────────────────── */

  function init() {
    const id = x => document.getElementById(x);
    dom = {
      home: id('pn-home'), lesson: id('pn-lesson'), finish: id('pn-finish'), song: id('pn-songpage'),
      path: id('pn-path'), practice: id('pn-practice'), songs: id('pn-songs'), badges: id('pn-badges'),
      scroller: document.querySelector('.pn-content'),
      statStreak: id('pn-stat-streak'), statGoal: id('pn-stat-goal'), statStars: id('pn-stat-stars'),
      mics: [id('pn-mic'), id('pn-mic2'), id('pn-mic3')], micnote: id('pn-micnote'), toast: id('pn-toast'),
      progress: id('pn-progress'), progressFill: id('pn-progress-fill'), heard: id('pn-heard'),
      prompt: id('pn-prompt'), sub: id('pn-sub'), card: id('pn-card'), staff: id('pn-staff'), after: id('pn-after'), keys: id('pn-keys'),
      foot: id('pn-foot'), feedback: id('pn-feedback'), go: id('pn-go'), alt: id('pn-alt'),
      mt: {
        dialog: id('pn-settings'), btn: id('pn-mictest-btn'), hint: id('pn-mictest-hint'), live: id('pn-mictest-live'),
        now: id('pn-mictest-now'), bar: id('pn-mictest-bar'), mark: id('pn-mictest-mark'), tech: id('pn-mictest-tech'),
      },
    };
    D.use({ style });
    staff = D.NO_STAFF;
    load();
    registerActions(actions);
    fillHelp();
    renderMic();
    songPage.init();
    own.init();
    past.mine = !!(history.state && history.state.pn);
    show('home');
    // A key goes down at the touch, not when the finger lifts.
    dom.keys.addEventListener('pointerdown', e => {
      const k = e.target.closest ? e.target.closest('.pn-key') : null;
      if (!k) return;
      e.preventDefault();
      press(Number(k.getAttribute('data-midi')), 'screen');
    });
    dom.keys.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('close', backHere, true);      // a dialog's; it does not bubble
    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', share.fromAddress);
    for (const what of ['storage', 'pageshow']) window.addEventListener(what, reread);
    for (const what of ['pointerdown', 'pointerup', 'pointercancel', 'keydown']) document.addEventListener(what, onTouch, { capture: true, passive: true });
    window.addEventListener('resize', () => { if (staff) staff.fit(); });
    window.addEventListener('pagehide', () => { if (mic.on) micStop('hidden'); });
    // A press beside a dialog closes it - one that began there too, and not in
    // a field whose text was being marked.
    for (const d of document.querySelectorAll('.pn-dialog')) {
      let beside = false;
      d.addEventListener('pointerdown', e => { beside = e.target === d; });
      d.addEventListener('click', e => { if (beside && e.target === d) closeDialog(e, d); });
    }
    share.fromAddress();
    midiAgain();
  }

  /* ── For the tests ────────────────────────────────────────────────────── */

  function inspect() {
    const ex = run ? run.ex[run.i] : null;
    return JSON.parse(JSON.stringify({
      view, tab,
      run: run && { kind: run.kind, id: run.id, i: run.i, count: run.ex.length, items: run.items, right: run.right, notes: run.notes, real: run.real, types: run.ex.map(x => x.type) },
      ex: ex && {
        type: ex.type,
        midis: ex.notes ? ex.notes.filter(n => !n.rest).map(n => n.midi) : ex.note ? [ex.note.midi] : [],
        note: ex.note ? ex.note.midi : null,
        choices: ex.choices ? ex.choices.map(n => n.midi) : null,
        from: ex.from || null, hint: !!ex.hint, letters: !!ex.letters, bpm: ex.bpm || null, grade: !!ex.grade, clef: ex.clef || 'treble', staff: !!ex.staff,
      },
      tempo: ctl && ctl.info && ex.type === 'tempo' ? ctl.info() : null,
      game: ctl && ctl.info && ex.type !== 'tempo' ? ctl.info() : null,
      prompt: dom.prompt.textContent,
      sub: dom.sub.textContent,
      feedback: dom.feedback.textContent,
      feedbackState: dom.feedback.getAttribute('data-state'),
      go: dom.go.hidden ? null : dom.go.textContent,
      alt: dom.alt.hidden ? null : dom.alt.textContent,
      staff: staff ? staff.states() : [],
      keys: keys ? { lo: keys.lo, hi: keys.hi } : null,
      last,
      finish: lastFinish,
      mic: {
        on: mic.on, starting: mic.starting, error: mic.error, note: mic.note, tune: mic.ear ? mic.ear.tune() : null,
        resume: mic.resume, own: mic.own, rate: mic.ctx ? mic.ctx.sampleRate : null, state: mic.ctx ? mic.ctx.state : null, alive: mic.alive, tries: mic.tries,
        deaf: mic.ear ? Math.max(0, Math.round(mic.ear.deafTo() - performance.now())) : null,
      },
      store: {
        xp: store.xp, streak: store.streak, lessons: store.lessons, at: store.at, songs: store.songs, skill: store.skill, best: store.best, review: store.review,
        notes: store.notes, badges: Object.keys(store.badges), days: store.days, settings: store.settings, own: store.own, tune: store.tune, loudness: store.loudness,
      },
      next: (nextLesson() || {}).id || null,
      sounds: PN_SOUND.log(),
      sounding: PN_SOUND.sounding(),
      awake: !!wakeLock,
      songPage: songPage.inspect(),
      own: own.inspect(),
    }));
  }

  const testEars = {};

  const test = {
    /* A key played, as if heard from `source`. */
    hear(midi, source, more) {
      return noteIn(Object.assign({ midi, source: source || 'midi', t: performance.now(), again: false }, more || {}));
    },
    /* One reading of these samples through the page's own listening. */
    feed(samples, sampleRate, now) {
      if (!testEars[sampleRate]) testEars[sampleRate] = PN_EAR.createListener(sampleRate, { tune: 0 });
      const x = samples instanceof Float32Array ? samples : Float32Array.from(samples);
      return hearFrame(x, now, testEars[sampleRate]).map(e => e.midi);
    },
    /* Play samples through the real audio path, in place of the microphone. */
    play(samples, sampleRate) {
      if (mic.on) micStop('user');
      const ctx = PN_SOUND.context();
      const buffer = ctx.createBuffer(1, samples.length, sampleRate);
      buffer.copyToChannel(samples instanceof Float32Array ? samples : Float32Array.from(samples), 0);
      const player = ctx.createBufferSource();
      player.buffer = buffer;
      micConnect(ctx, player, null, false);
      mic.player = player;
      player.start();
      return ctx.resume().then(() => ctx.state);
    },
    stopMic: () => micStop('user'),
    /* The context the page listens in, to stop it as a call would. */
    micContext: () => mic.ctx,
    today(day) { clock = day || null; if (view === 'home') renderHome(); },
    hurry(k) { tempoScale = k > 0 ? k : 1; },
    /* So long without anybody, and the microphone closes. */
    idle(ms) { idleMs = ms > 0 ? ms : IDLE_STOP_MS; stayLit(); },
    reload() { load(); folded.clear(); goHome(); },
  };

  return {
    init, inspect, test,
    /* For piano-family.js. */
    store: () => { reread(); return store; }, take, save, busy,
  };
})();

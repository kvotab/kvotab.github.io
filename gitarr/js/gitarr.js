/* ==========================================================================
   GITARR - THE PAGE

   gitarr.html: the microphone, and the loop that turns what GT_EAR hears
   into the key to turn and the way to turn it. The other files, each on its
   own:

     GT_EAR (gitarr-ear.js)          which string was plucked, and its pitch
     GT_PITCH (gitarr-pitch.js)      what is shown of it, and how a key turns
     GT_TUNINGS (gitarr-tunings.js)  what the strings are tuned to and called
     GT_TONE (gitarr-tone.js)        the tones the page plays
     GT_HEAD (gitarr-head.js)        the drawing

   A string is chosen in one of three ways: by itself (the ear's choice), by
   the player, who taps its key (state.picked), or one after the other
   (settings.order; state.target is the one to tune now).

   GT.inspect() is read-only state for the tests; GT.test feeds samples
   through the page's own frame logic, or plays them through the real audio
   path, without a microphone.
   ========================================================================== */

const GT = (() => {
  'use strict';

  const P = GT_PITCH, T = GT_TUNINGS, H = GT_HEAD;
  const STORE = 'gitarr.settings';
  const IDLE_STOP_MS = 3 * 60 * 1000;   // the microphone closes after this long with no string heard
  const FRAME_MS = 28;                  // a reading at most this often
  const MARK_TAU = 90;                  // ms; how fast the meter's mark follows
  const DEAD_MS = 2500;                 // only exact zeros this long after opening: no sound comes in...
  const MUTED_MS = 1000;                // ...nor after this long where the browser says that the microphone is muted...
  const LULL_MS = 6000;                 // ...and where there was sound before, after this (some microphones send zeros in a quiet room)
  const ASK_MS = 1500;                  // no microphone after this long: the browser is asking about it
  const GO_ON_MS = 1300;                // in order: a string in tune is shown this long before the next
  const TRACE_MS = 6000;                // the trace under the meter goes back this far
  const TONE_EVERY = 3000;              // ms: a tone is played again this often...
  const TONE_TIMES = 10;                // ...and this many times, unless it is stopped
  const NEAR = 15;                      // cents: a little out, no more

  /* Numbers for people: a decimal comma. */
  const fmt = (x, d = 1) => x.toFixed(d).replace('.', ',');

  /* ── State ────────────────────────────────────────────────────────────── */

  const state = {
    running: false,
    starting: false,
    asking: false,        // starting, and the browser is waiting for an answer: Starta takes it back
    error: null,          // a message when the microphone could not start
    stopped: null,        // why it stopped: 'user', 'idle', 'hidden', 'lost', 'tap' (sound needs a tap first)
    settings: T.clean(null),
    tuning: T.make(null), // GT_TUNINGS.make of the settings
    picked: null,         // the string the player picked, or null
    target: 0,            // in order: the string to tune now, -1 when all are
    goOnAt: 0,            // in order: when to go on to the next, or 0
    snap: null,           // GT_PITCH's tracker, as of the last reading
    came: null,           // the string or note that came in tune with it, ticked before or not
    last: [],             // per string: the cents it last read
    trace: [],            // the readings of the last seconds: { t, c }
    level: 0,             // the last window's rms
    silence: null,        // nothing but exact zeros: 'never' any sound since it opened, 'muted' or 'now'
    heardAt: 0,           // when a string was last heard
    missed: [],           // when something was plucked that no string was made out of
    note: 69,             // any note: the one played last, a MIDI number
    mark: 0,              // the meter mark's position in cents, eased
    markAt: 0,
  };
  let tracker = null;
  let audio = null;       // { ctx, stream, source, analyser, buf, ear }
  let voice = null;       // the tone being played: { ctx, own, list, ... }
  let deafUntil = 0;      // the page does not listen to its own sounds
  let raf = 0, lastRead = -Infinity;
  let wakeLock = null;
  let pending = null;     // the start under way: { ctx }
  let resumeOnShow = false;
  let idleStopMs = IDLE_STOP_MS;
  let parts = [];         // per string: the key, string and post elements
  let ring = null;        // any note: the ring's elements
  let dom = {};
  let said = { text: '', at: -Infinity, news: '' };
  let kept = {};          // the settings as this page last read or kept them

  function readStore() {
    try {
      return JSON.parse(localStorage.getItem(STORE) || 'null');
    } catch (e) { /* storage unavailable or damaged: the defaults stand */ }
    return null;
  }

  function loadSettings() {
    state.settings = T.clean(readStore());
    kept = Object.assign({}, state.settings);
  }

  /* The page may be open in two tabs: what was changed in this one is kept,
     and the rest left as the other has it. */
  function saveSettings() {
    const there = readStore(), now = T.clean(there || state.settings);
    for (const k of Object.keys(now)) if (JSON.stringify(state.settings[k]) !== JSON.stringify(kept[k])) now[k] = state.settings[k];
    kept = Object.assign({}, state.settings);
    try {
      localStorage.setItem(STORE, JSON.stringify(now));
    } catch (e) { /* private mode: the setting lasts for this visit */ }
  }

  const free = () => state.tuning.free;
  const strings = () => state.tuning.strings;
  const within = () => (state.settings.fine ? 2 : 5);          // cents: in tune
  const whole = c => Math.sign(c) * Math.round(Math.abs(c));   // as the cents are shown, and as they are judged

  /* The string the page listens for, or null for whichever is plucked. */
  function wanted() {
    if (free()) return null;
    if (state.picked !== null) return state.picked;
    return state.settings.order && state.target >= 0 ? state.target : null;
  }

  /* ── What the settings change ─────────────────────────────────────────── */

  const testEars = {};    // per sample rate, for GT.test.feed

  function newEar(sampleRate) {
    return GT_EAR.createEar(sampleRate, { strings: free() ? null : strings().map(s => s.sounds), a4: state.tuning.a4 });
  }

  /* Another tuning, capo or concert pitch: nothing heard before counts. */
  function retune() {
    state.tuning = T.make(state.settings);
    state.picked = null;
    for (const ear of [audio && audio.ear, ...Object.values(testEars)]) {
      if (ear) ear.setStrings(free() ? null : strings().map(s => s.sounds), state.tuning.a4);
    }
    tracker = P.createTracker();
    tolerance();
    startOver();
    draw();
  }

  function tolerance() {
    tracker.options.inTuneCents = within() + 0.499;            // what is shown as 5 is within 5
    tracker.options.offTuneCents = state.settings.fine ? 6 : 12;
    dom.meter.style.setProperty('--gt-within', `${2 * within()}%`);
  }

  /* No string tuned, none read. */
  function startOver() {
    tracker.clearTuned();
    state.last = strings().map(() => null);
    state.target = 0;
    state.goOnAt = 0;
    letGo();
  }

  /* No string on screen, the ticks kept; what still rings is not taken up
     again. */
  function letGo() {
    for (const ear of [audio && audio.ear, ...Object.values(testEars)]) if (ear) ear.forget();
    tracker.reset();
    state.snap = tracker.update(performance.now(), null);
    state.trace = [];
  }

  function draw() {
    const s = state.settings;
    if (free()) {
      parts = [];
      ring = H.drawRing(dom.svg, Array.from({ length: 12 }, (_, i) => T.note(60 + i, state.tuning.how)));
      dom.svg.setAttribute('aria-label', 'Alla tolv toner i en ring. Tryck på en ton för att höra den.');
    } else {
      ring = null;
      parts = H.draw(dom.svg, { lefty: s.lefty, head: s.head, notes: strings().map(x => x.note) });
      dom.svg.setAttribute('aria-label', 'Gitarrhuvudet framifrån, med en stämskruv för varje sträng');
    }
    render(true);
  }

  /* ── Rendering ────────────────────────────────────────────────────────── */

  function tone(cents) {
    const a = Math.abs(whole(cents));
    return a <= within() ? 'ok' : a <= NEAR ? 'near' : 'off';
  }

  const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
  const signed = r => (r > 0 ? '+' : r < 0 ? '\u2212' : '') + Math.abs(r);
  const labelOf = i => strings()[i].label;
  const shortly = i => labelOf(i).replace(/.?strängen$/, '');   // "låga E", "5:e"

  /* "A, D och G" */
  function listed(words) {
    return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} och ${words[words.length - 1]}`;
  }

  /* What the page says: a line to act on, and under it one that helps. */
  function message() {
    const say = (text, kind, hint) => ({ text, state: kind || 'info', hint: hint || '' });
    if (voice) {
      const v = voice.now;
      return say(`Spelar ${v.label}: ${fmt(v.freq)} Hz.`, 'info', state.running ? 'Sidan lyssnar inte medan tonen ljuder.' : '');
    }
    if (state.error) return say(state.error, 'error');
    if (state.starting) return say('Startar mikrofonen …', 'info', state.asking ? 'Frågar webbläsaren om sidan får använda mikrofonen? Tryck på Tillåt.' : '');
    const snap = state.snap;
    if (!state.running) {
      if (state.stopped === 'idle') return say('Mikrofonen stängdes efter tre minuter utan gitarrljud. Tryck på Starta för att fortsätta.');
      if (state.stopped === 'hidden') return say('Mikrofonen stängdes när du lämnade sidan. Tryck på Starta för att fortsätta.');
      if (state.stopped === 'user') return say('Mikrofonen är avstängd. Tryck på Starta för att fortsätta.');
      if (state.stopped === 'tap') return say('Tryck på Starta för att börja lyssna.');
      if (state.stopped === 'lost') return say('Mikrofonen kopplades bort. Se efter att den sitter i och är tillåten, och tryck på Starta.', 'error');
      return say('Tryck på Starta och tillåt mikrofonen.');
    }
    if (state.silence === 'never') return say('Mikrofonen ger inget ljud än. Stäng andra appar som använder den.', 'error');
    if (state.silence === 'muted') return say('Mikrofonen är avstängd i webbläsaren eller datorn. Slå på den där.', 'error');
    const only = wanted();
    if (!snap || !snap.shown) {
      const lost = state.silence ? 'Inget ljud kommer från mikrofonen. Är den avstängd?'
        : state.missed.length > 2 ? 'Hör något, men ingen tydlig ton. Kom närmare gitarren.' : '';
      if (only !== null) return say(`Slå an ${labelOf(only)}.`, 'info', lost || (state.picked === null ? left() : ''));
      if (free()) return say('Spela en ton i taget.', 'info', lost);
      return say('Slå an en sträng i taget och låt den klinga.', 'info', lost);
    }
    const c = snap.cents, t = tone(c), low = c < 0;
    if (free()) {
      if (t === 'ok') return say('Tonen är ren.', 'ok');
      return say(`${t === 'near' ? 'Lite för' : 'För'} ${low ? 'lågt' : 'högt'}.`, t);
    }
    const i = snap.string;
    if (t === 'ok') return say(`${capital(labelOf(i))} är stämd!`, 'ok', left(i));
    const other = only === null ? -1 : T.soundsLike(i, c, strings().map(s => s.sounds));
    if (other >= 0) return say(`Det lät som ${labelOf(other)}.`, 'off', `Slog du an ${labelOf(i)}? Vrid inte förrän du är säker.`);
    const under = 'Gå strax under tonen och spänn upp till den.';
    if (t === 'near') return low ? say('Lite för lågt \u2013 spänn lite till.', 'near') : say('Lite för högt \u2013 släpp efter lite.', 'near', under);
    const much = Math.abs(c) > 50 ? 'Mycket för ' : 'För ';
    const sure = only === null && Math.abs(c) > 90 ? 'Fel sträng? Tryck på rätt skruv i bilden.' : '';
    return low ? say(`${much}lågt \u2013 spänn strängen.`, 'off', sure || 'Vrid lite i taget åt pilens håll.')
      : say(`${much}högt \u2013 släpp efter.`, 'off', sure || under);
  }

  /* The strings that are left to tune. In order the next is named. */
  function left(but) {
    const rest = strings().map((s, i) => i).filter(i => i !== but && !(state.snap && state.snap.tuned[i]));
    if (!rest.length) return 'Gå gärna igenom strängarna en gång till.';
    if (state.settings.order && but !== undefined) {
      return `Sedan ${labelOf(T.next(strings().map((s, i) => i === but || !!state.snap.tuned[i]), but))}.`;
    }
    return rest.length === 6 ? '' : `Kvar: ${listed(rest.map(shortly))}.`;
  }

  let shown = {};
  function put(key, value, apply) {
    if (shown[key] === value) return;
    shown[key] = value;
    apply(value);
  }

  function span(cls, text) {
    const e = document.createElement('span');
    e.className = cls;
    e.textContent = text;
    return e;
  }

  function render(force) {
    if (force) shown = {};
    const snap = state.snap, s = state.settings;
    const active = !voice && snap && snap.shown ? snap.string : null;
    const live = !!(snap && snap.live);
    const cents = active === null ? null : snap.cents;
    const t = cents === null ? null : tone(cents);
    const only = wanted();
    const doubt = active !== null && only !== null && T.soundsLike(active, cents, strings().map(x => x.sounds)) >= 0;
    const turnable = active !== null && !free() && t !== 'ok' && !doubt;
    const way = turnable ? P.turn(active, cents, { lefty: s.lefty, reverse: s.reverse, row: s.head === '6' }) : null;
    const sounding = voice ? voice.now.i : -1;

    parts.forEach((p, i) => {
      const on = i === active, tuned = !!(snap && snap.tuned[i]);
      const cls = p.key.classList;
      cls.toggle('is-active', on);
      cls.toggle('is-near', on && t === 'near');
      cls.toggle('is-ok', on && t === 'ok');
      cls.toggle('is-quiet', on && !live);
      cls.toggle('is-turn', on && turnable);
      cls.toggle('is-picked', only === i);
      cls.toggle('is-tuned', tuned);
      cls.toggle('is-sounding', sounding === i);
      for (const sc of [p.string.classList, p.glow.classList]) {
        sc.toggle('is-active', on || sounding === i);
        sc.toggle('is-near', on && t === 'near');
        sc.toggle('is-ok', on && t === 'ok');
        sc.toggle('is-quiet', on && !live);
        sc.toggle('is-live', (on && live) || sounding === i);
        sc.toggle('is-picked', only === i && !on);
      }
      p.post.classList.toggle('is-turn', on && turnable);
      p.post.classList.toggle('is-near', on && t === 'near');
      if (on && way) H.setTurn(p, way.keyFront, way.post);
      const c = state.last[i], r = c === null || on ? null : whole(c);
      put('last' + i, r === null ? '' : signed(r), v => { p.last.textContent = v; });
      put('lastState' + i, c === null ? '' : tone(c), v => p.last.setAttribute('data-state', v));
      const label = `${capital(labelOf(i))}, ${strings()[i].ordinal}`
        + (state.picked === i ? ', vald' : only === i ? ', på tur' : '') + (tuned ? ', stämd' : r === null ? '' : `, senast ${signed(r)} cent`);
      put('label' + i, label, v => p.key.setAttribute('aria-label', v));
      put('pressed' + i, String(state.picked === i), v => p.key.setAttribute('aria-pressed', v));
    });
    if (way) {
      const a = Math.abs(cents);
      put('speed', a > 50 ? '0.55s' : a > NEAR ? '0.8s' : '1.25s', v => dom.svg.style.setProperty('--gt-speed', v));
    }
    if (ring) renderRing(active, t, live, snap);

    // The readout above the meter.
    put('quiet', String(active !== null && !live), v => dom.panel.classList.toggle('is-quiet', v === 'true'));
    if (active === null) {
      put('what', only !== null ? (state.picked === null ? capital(labelOf(only)) : `Bara ${labelOf(only)}`) : free() ? 'Ingen ton än' : 'Ingen sträng än',
        v => { dom.what.textContent = v; });
      put('cents', '', v => { dom.cents.textContent = v; });
    } else {
      const n = free() ? T.note(active, state.tuning.how) : strings()[active].note;
      const which = free() ? `oktav ${n.octave}` : strings()[active].ordinal;
      put('what', `${n.text}|${which}|${fmt(snap.freq)}`, () => {
        dom.what.textContent = '';
        const b = document.createElement('b');
        b.textContent = n.text;
        const more = span('gt-which', '');
        more.append(span('gt-ordinal', which), ' ', span('gt-hz', `${fmt(snap.freq)} Hz`));
        dom.what.append(b, ' ', more);
      });
      put('cents', signed(whole(cents)), v => {
        dom.cents.textContent = '';
        const b = document.createElement('b');
        b.textContent = v;
        dom.cents.append(b, ' cent');
      });
    }
    put('meter', active === null ? 'idle' : t, v => dom.meter.setAttribute('data-state', v));
    put('markNote', active !== null ? (free() ? T.note(active, state.tuning.how) : strings()[active].note).text : only !== null ? strings()[only].note.text : '',
      v => { dom.markNote.textContent = v; });

    const m = message();
    put('msg', m.text, v => { dom.msg.textContent = v; });
    put('hint', m.hint, v => { dom.hint.textContent = v; });
    put('msgState', m.state, v => { dom.msg.setAttribute('data-state', v); });

    // The buttons and the level.
    const label = state.running ? 'Stoppa' : state.asking ? 'Avbryt' : state.starting ? 'Startar \u2026' : 'Starta';
    put('start', label, v => { dom.startLabel.textContent = v; });
    put('startOn', String(state.running), v => dom.start.classList.toggle('is-on', v === 'true'));
    off('startOff', dom.start, state.starting && !state.asking);
    put('modes', String(!free()), v => {
      dom.modes.hidden = dom.howto.hidden = v !== 'true';
      dom.howtoNotes.hidden = v === 'true';
    });
    put('auto', String(state.picked === null && !s.order), v => dom.auto.setAttribute('aria-pressed', v));
    put('order', String(s.order), v => dom.order.setAttribute('aria-pressed', v));
    put('tone', String(!!voice), v => dom.tone.setAttribute('aria-pressed', v));
    const db = state.level > 0 ? 20 * Math.log10(state.level) : -120;
    const lit = [-60, -50, -40, -30, -20].filter(x => db >= x).length;
    put('level', lit, v => dom.levelBars.forEach((b, k) => b.classList.toggle('is-lit', k < v)));
    if (dom.settings.open) put('micInfo', micInfo(), v => { dom.micInfo.hidden = !v; dom.micInfo.textContent = v; });

    // The tuning, on its button.
    put('tuning', JSON.stringify([state.tuning.name, state.tuning.letters, state.tuning.capo, state.tuning.a4]), () => {
      dom.tuningName.textContent = state.tuning.name;
      dom.tuningNotes.textContent = free() ? '' : state.tuning.letters.join(' ');
      const more = [state.tuning.capo && `capo\u00a0${state.tuning.capo}`, state.tuning.a4 !== 440 && `A\u00a0${state.tuning.a4}`].filter(Boolean);
      dom.tuningMore.textContent = more.join(' \u00b7 ');
    });

    const all = !free() && !!(snap && snap.tuned.every(Boolean));
    put('done', String(all), v => {
      if (v !== 'true' && dom.done.contains(document.activeElement)) dom.start.focus();
      dom.done.hidden = v !== 'true';
    });

    announce(active, t, cents, m, doubt);
  }

  /* A button with nothing to do for now. It is not disabled, for the keyboard
     would be thrown off it, back to the top of the page. */
  function off(key, button, is) {
    put(key, String(is), v => button.setAttribute('aria-disabled', v));
  }
  const isOff = button => !!button && button.getAttribute('aria-disabled') === 'true';

  function renderRing(active, t, live, snap) {
    const at = active === null ? -1 : ((active % 12) + 12) % 12, sounding = voice ? voice.now.i : -1;
    ring.notes.forEach((g, i) => {
      const cls = g.classList, on = i === at;
      cls.toggle('is-active', on || i === sounding);
      cls.toggle('is-near', on && t === 'near');
      cls.toggle('is-ok', on && t === 'ok');
      cls.toggle('is-quiet', on && !live);
      put('note' + i, T.note(60 + i, state.tuning.how).text + (i === sounding ? ', spelas' : ''), v => g.setAttribute('aria-label', v));
    });
    put('ringNote', active === null ? '' : String(active), v => H.ringNote(ring, v === '' ? null : T.note(Number(v), state.tuning.how)));
    put('ringState', active === null ? 'idle' : t, v => { ring.hand.setAttribute('data-state', v); ring.letter.setAttribute('data-state', v); });
    if (active !== null) H.ringHand(ring, at + snap.cents / 100);
  }

  /* How the sound comes in, shown in the settings while the microphone is
     on: its rate and what the browser does to it, the rate listened at, and
     the level - the line to read out when the page hears nothing. */
  function micInfo() {
    if (!audio || !audio.stream) return '';
    const track = audio.stream.getAudioTracks()[0];
    const s = track && track.getSettings ? track.getSettings() : {};
    const hz = v => `${Math.round(v).toLocaleString('sv-SE')} Hz`;
    const done = [s.echoCancellation && 'ekosläckning', s.noiseSuppression && 'brusdämpning', s.autoGainControl && 'nivåreglering'].filter(Boolean);
    const says = [
      `Mikrofonen: ${s.sampleRate ? hz(s.sampleRate) : 'okänd samplingsfrekvens'}${done.length ? `, med ${done.join(' och ')}` : ''}`,
      `lyssnar i ${hz(audio.ctx.sampleRate)}`,
      `nivå ${state.level > 0 ? Math.round(20 * Math.log10(state.level)) : -120} dB`,
    ];
    if (audio.ctx.state !== 'running') says.push(`ljudet: ${audio.ctx.state}`);
    return says.join(' · ');
  }

  /* What a screen reader hears. News once, as it comes: that the microphone
     would not start, or has stopped or fallen silent, and the string to pluck
     now. Of what is played, the string and how far out it is, and that it is in
     tune when it has been so for a moment - not every frame's cents, but each
     time it is plucked anew. */
  function announce(active, t, cents, m, doubt) {
    const now = performance.now(), came = state.came, name = i => capital(free() ? T.note(i, state.tuning.how).text : labelOf(i));
    state.came = null;
    if (active === null) {
      said.text = '';
      const silent = state.silence === 'now';
      const news = voice ? said.news : state.asking || silent ? m.hint
        : m.state === 'error' || state.running || (state.stopped && state.stopped !== 'user' && !state.starting) ? m.text : '';
      if (news && news !== said.news) tell(news);
      said.news = news;
      return;
    }
    if (!state.snap.live) { said.text = ''; return; }
    const r = whole(cents);
    const text = came !== null ? `${name(came)} är ${free() ? 'ren' : 'stämd'}.` : t === 'ok' ? '' : doubt ? m.text : `${name(active)}, ${Math.abs(r)} cent för ${r < 0 ? 'lågt' : 'högt'}.`;
    if (!text || text === said.text || (came === null && now - said.at < 2500)) return;
    said.text = text;
    said.at = now;
    tell(text);
  }

  /* The same words once more are news to a screen reader only where the text
     is another: with a space after it, then. */
  function tell(text) {
    dom.say.textContent = dom.say.textContent === text ? `${text}\u00a0` : text;
  }

  /* The mark eases toward the reading, frame by frame. */
  function moveMark(now) {
    const snap = state.snap;
    const target = !voice && snap && snap.shown ? Math.max(-50, Math.min(50, snap.cents)) : 0;
    const dt = Math.min(200, Math.max(0, now - (state.markAt || now)));
    state.markAt = now;
    state.mark += (target - state.mark) * (1 - Math.exp(-dt / MARK_TAU));
    if (Math.abs(target - state.mark) < 0.05) state.mark = target;
    dom.mark.style.left = `${50 + state.mark}%`;
    drawTrace(now);
  }

  /* To the middle at once: with the microphone off there is no frame to move it. */
  function restMark() {
    state.mark = 0;
    moveMark(performance.now());
  }

  /* The last seconds' readings under the meter, the newest at the top: how
     the pitch went as the key was turned. The colours are the meter's own,
     read again when the theme changes. */
  const paint = { theme: null, off: '', near: '', ok: '', line: '' };
  let traced = false;
  function drawTrace(now) {
    const c = dom.trace, w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    while (state.trace.length && now - state.trace[0].t > TRACE_MS) state.trace.shift();
    if (!state.trace.length && !traced) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const theme = document.documentElement.getAttribute('data-theme');
    if (paint.theme !== theme) {
      const cs = getComputedStyle(dom.meter);
      Object.assign(paint, { theme, off: cs.getPropertyValue('--gt-off'), near: cs.getPropertyValue('--gt-near'), ok: cs.getPropertyValue('--gt-ok') });
    }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const side = dom.mark.offsetWidth / 2, x = v => side + (Math.max(-50, Math.min(50, v)) + 50) / 100 * (w - 2 * side);
    const y = at => 2 + (now - at) / TRACE_MS * (h - 4);
    g.lineWidth = 3;
    g.lineCap = 'round';
    for (let k = 1; k < state.trace.length; k++) {
      const a = state.trace[k - 1], b = state.trace[k];
      if (b.i !== a.i || b.t - a.t > 200) continue;
      g.globalAlpha = 1 - 0.85 * (now - b.t) / TRACE_MS;
      g.strokeStyle = paint[tone(b.c)];
      g.beginPath();
      g.moveTo(x(a.c), y(a.t));
      g.lineTo(x(b.c), y(b.t));
      g.stroke();
    }
    g.globalAlpha = 1;
    traced = state.trace.length > 0;
  }

  /* ── One reading ──────────────────────────────────────────────────────── */

  function step(now, samples, ear) {
    if (state.goOnAt && now >= state.goOnAt) goOn();
    const heard = ear.hear(samples, now, wanted()), hit = heard.hit;
    state.level = heard.rms;
    if (heard.onset) state.missed.push(now);
    if (hit) { state.heardAt = now; state.missed = []; }
    while (state.missed.length && now - state.missed[0] > 12000) state.missed.shift();
    const was = state.snap;
    if (hit && !was.shown) tracker.reset();               // plucked anew: in tune when it has been so for a moment
    const snap = state.snap = tracker.update(now, hit);
    if (hit) {
      if (!free()) state.last[snap.string] = snap.cents;
      state.trace.push({ t: now, c: snap.cents, i: snap.string });
    }
    if (snap.inTune && !(was.inTune && was.string === snap.string)) state.came = snap.string;
    // in order, a string chosen again is done with when it is in tune, though it had its tick already
    if (snap.justTuned !== null || (state.came !== null && hit && goesOn())) inTune(snap.string, now);
    return hit;
  }

  /* In order, is there another string to go on to from the one in tune? */
  const goesOn = () => state.settings.order && !free() && !state.goOnAt && (state.target >= 0 || !state.snap.tuned.every(Boolean));

  /* A string just came in tune. */
  function inTune(i, now) {
    const p = free() ? null : parts[i];
    if (p) {
      p.key.classList.remove('is-pulse');
      void p.key.getBoundingClientRect();
      p.key.classList.add('is-pulse');
    }
    if (goesOn()) state.goOnAt = now + GO_ON_MS;
    if (state.settings.chime && !free()) chime(now);
  }

  /* In order: on to the next string that is not in tune yet. */
  function goOn() {
    state.goOnAt = 0;
    state.target = T.next(state.snap.tuned, state.target >= 0 || state.snap.string === null ? state.target : state.snap.string);
    letGo();
  }

  function frame(now) {
    raf = 0;
    if (!audio) return;
    // Sound can be taken away while the page listens - a phone call, another
    // app taking the audio - and an analyser then reads silence. One try at
    // resuming; if the sound does not come back, ask for a tap.
    if (audio.ctx.state !== 'running') {
      if (!audio.pausedAt) {
        audio.pausedAt = now;
        audio.ctx.resume().catch(() => {});
      } else if (now - audio.pausedAt > 1500) {
        stop('tap');
        return;
      }
    } else {
      audio.pausedAt = 0;
    }
    if (now - lastRead >= FRAME_MS) {
      lastRead = now;
      audio.deaf = !!voice || now < deafUntil;
      if (audio.deaf) {
        // The page's own tones are not to be taken for the guitar's. The
        // string on screen stays there through the chime.
        state.level = 0;
        state.heardAt = now;
        if (voice) state.snap = tracker.update(now, null);
      } else {
        audio.analyser.getFloatTimeDomainData(audio.buf);
        if (!audio.player) state.silence = silence(now);
        step(now, audio.buf, audio.ear);
        if (now - state.heardAt > idleStopMs) {
          stop('idle');
          return;
        }
      }
      render();
    }
    moveMark(now);
    raf = requestAnimationFrame(frame);
  }

  /* Every real microphone hisses a little: exact zeros are no sound at all.
     The page says so, and listens on until sound comes. */
  function silence(now) {
    if (audio.buf.some(v => v !== 0)) audio.soundAt = now;
    const quiet = now - (audio.soundAt || audio.startedAt);
    if (audio.track && audio.track.muted && quiet > MUTED_MS) return 'muted';
    if (!audio.soundAt) return quiet > DEAD_MS ? 'never' : null;
    return quiet > LULL_MS ? 'now' : null;
  }

  /* ── The page's own tones ─────────────────────────────────────────────── */

  const AudioCtx = () => window.AudioContext || window.webkitAudioContext;

  /* Closes a context for good. In Safari's engine one that is closed within
     moments of its start runs on all the same, for as long as the page is
     open (macOS 27) - and a microphone refused before is refused at once. So
     it is looked at again, and closed again. */
  function shut(ctx, tries = 5) {
    ctx.close().catch(() => {});
    if (tries) setTimeout(() => { if (ctx.state !== 'closed') shut(ctx, tries - 1); }, 200);
  }

  /* One sound through a context, stopped softly by the function returned. */
  function emit(ctx, samples) {
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.copyToChannel(samples, 0);
    const node = ctx.createBufferSource(), gain = ctx.createGain();
    node.buffer = buffer;
    node.connect(gain);
    gain.connect(ctx.destination);
    node.start();
    return () => {
      try {
        gain.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
        node.stop(ctx.currentTime + 0.12);
      } catch (e) { /* ended already, or its context is closed */ }
    };
  }

  /* Plays the tones in `list` ({ i, freq, label }) in turn: one alone again
     and again, several once through. While the microphone is on they go out
     through its context; otherwise through one made in the tap. */
  function playTones(list) {
    hush();
    const AC = AudioCtx();
    if (!AC) return;
    const own = !audio, ctx = own ? new AC() : audio.ctx;
    ctx.resume().catch(() => {});
    const v = voice = { ctx, own, list, k: -1, now: list[0], times: list.length > 1 ? list.length : TONE_TIMES, timer: 0, silence: null, played: 0 };
    const go = () => {
      if (voice !== v) return;
      if (++v.k >= v.times || (!own && !audio)) { hush(); return; }
      if (v.silence) v.silence();
      v.now = list[v.k % list.length];
      const every = list.length > 1 ? 1700 : TONE_EVERY;
      v.silence = emit(ctx, GT_TONE.pluck(v.now.freq, ctx.sampleRate, every / 1000 + 0.2));
      v.played++;
      v.timer = setTimeout(go, every);
      render();
    };
    go();
    if (!raf) restMark();
  }

  function hush() {
    const v = voice;
    if (!v) return;
    voice = null;
    clearTimeout(v.timer);
    if (v.silence) v.silence();
    if (v.own) setTimeout(() => shut(v.ctx), 300);
    deafUntil = performance.now() + 350;
    render();
  }

  /* Another string is asked for, or none: one string's tone gives way to the
     new one's, or ends. */
  function retone() {
    if (!voice) return;
    if (wanted() !== null) playTones(toneList());
    else if (voice.list.length === 1) hush();
  }

  /* Which tone the button plays: the string on screen or listened for, else
     all six from the low one up; of any note, the one on screen, else the one
     played last. */
  function toneList() {
    if (free()) {
      const midi = state.note = state.snap.shown ? state.snap.string : state.note, n = T.note(midi, state.tuning.how);
      return [{ i: ((midi % 12) + 12) % 12, freq: P.noteFreq(midi, state.tuning.a4), label: `${n.text}${n.octave}` }];
    }
    const all = strings().map((s, i) => ({ i, freq: s.freq, label: s.label })), only = wanted();
    if (only !== null) return [all[only]];
    return state.snap && state.snap.shown ? [all[state.snap.string]] : all;
  }

  function chime(now) {
    if (navigator.vibrate) { try { navigator.vibrate(60); } catch (e) { /* not allowed: no matter */ } }
    if (!audio || voice) return;
    emit(audio.ctx, GT_TONE.chime(audio.ctx.sampleRate));
    deafUntil = now + 700;
  }

  /* ── The microphone ───────────────────────────────────────────────────── */

  function micError(e) {
    const name = e && e.name;
    if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
      return 'Sidan fick inte använda mikrofonen. Tillåt mikrofonen för den här sidan i webbläsarens inställningar och tryck på Starta igen.';
    }
    if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') {
      return 'Hittade ingen mikrofon. Koppla in en och tryck på Starta igen.';
    }
    if (name === 'NotReadableError' || name === 'AbortError' || name === 'TrackStartError') {
      return 'Mikrofonen gick inte att starta. Den kanske används av en annan app.';
    }
    return 'Mikrofonen gick inte att starta.';
  }

  async function start() {
    if (state.running || state.starting) return;
    hush();
    state.error = null;
    if (!window.isSecureContext) {
      state.error = 'Mikrofonen fungerar bara när sidan öppnas över https.';
      render();
      return;
    }
    const AC = AudioCtx();
    if (!AC || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      state.error = 'Den här webbläsaren kan inte lyssna via mikrofonen.';
      render();
      return;
    }
    state.starting = true;
    const mine = pending = { ctx: null };
    render();
    let stream = null, listen = null;
    try {
      // Made and resumed inside the tap, which is what a browser asks of sound.
      const ctx = listen = mine.ctx = new AC();
      const resumed = ctx.resume().catch(() => {});
      const plain = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
      // `ideal`: a microphone that is no longer there gives way to the browser's choice
      if (state.settings.mic) plain.deviceId = { ideal: state.settings.mic };
      // A browser that has to ask waits for the answer, for ever if none is given.
      setTimeout(() => { if (pending === mine && !stream) { state.asking = true; render(); } }, ASK_MS);
      stream = await navigator.mediaDevices.getUserMedia({ audio: plain });
      if (pending !== mine) { letGoOf(stream, listen); return; }       // taken back meanwhile
      state.asking = false;
      render();
      // A browser that wants a tap before sound runs leaves resume() waiting
      // for ever - it does when the microphone reopens by itself after the
      // page was hidden - so the wait is bounded and a tap on Starta is asked.
      await Promise.race([resumed, new Promise(r => setTimeout(r, 1500))]);
      if (pending === mine) listen = mine.ctx = await listenAt(stream, ctx);
      // The page may have been left meanwhile, and does not listen unseen.
      const why = document.hidden ? 'hidden' : listen.state !== 'running' ? 'tap' : '';
      if (pending !== mine || why) {
        letGoOf(stream, listen);
        if (pending === mine) {
          notStarting();
          state.stopped = why;
          resumeOnShow = why === 'hidden';
          render();
        }
        return;
      }
      connect(listen, listen.createMediaStreamSource(stream), stream);
    } catch (e) {
      letGoOf(stream, listen);
      if (pending !== mine) return;          // taken back: what came of it is nobody's business
      notStarting();
      state.error = micError(e);
      render();
      return;
    }
    listMics();
  }

  function notStarting() {
    pending = null;
    state.starting = state.asking = false;
  }

  /* A microphone and a sound that came to nothing. */
  function letGoOf(stream, ctx) {
    if (stream) stream.getTracks().forEach(t => t.stop());
    if (ctx && ctx.state !== 'closed') shut(ctx);
  }

  /* Starta, Stoppa and Avbryt are one button, and the space bar. */
  function press() {
    if (state.running) {
      stop('user');
    } else if (!state.starting) {
      start();
    } else if (state.asking) {
      const { ctx } = pending;
      notStarting();
      state.stopped = null;
      letGoOf(null, ctx);
      render();
    }
  }

  /* THE MICROPHONE IS HEARD AT ITS OWN RATE. The context made in the tap
     runs at the speaker's rate, and a microphone of another rate fed into it
     is converted on the way in. That conversion has garbled the sound on iOS
     (an iPhone with AirPods: the context at 24 kHz, the microphone at 48),
     and an iPad heard nothing on piano.html, whose listening was made the
     same way. WebKit leaves the sound as it is where the two rates are equal
     (MediaStreamAudioSourceNode::setFormat). So where the microphone says
     its rate and it is not the context's, or the context has not started, a
     context at the microphone's rate is made - Safari lets a page that is
     listening start sound without a tap - and takes over if it starts within
     a second; otherwise the context made in the tap goes on. Returns the
     context to listen in, and closes the other. */
  async function listenAt(stream, ctx) {
    const track = stream.getAudioTracks()[0];
    const rate = track && track.getSettings ? Number(track.getSettings().sampleRate) : 0;
    const AC = window.AudioContext;
    if (!AC || !(rate > 0) || (rate === ctx.sampleRate && ctx.state === 'running')) return ctx;
    let own;
    try {
      own = new AC({ sampleRate: rate });
    } catch (e) {
      return ctx;
    }
    await Promise.race([own.resume().catch(() => {}), new Promise(r => setTimeout(r, 1000))]);
    if (own.state === 'running') {
      shut(ctx);
      return own;
    }
    shut(own);
    return ctx;
  }

  /* source → high-pass at 50 Hz (rumble, handling) → analyser. The analyser
     also feeds a silent gain to the output, which keeps the graph running in
     browsers that only process what reaches the destination. */
  function connect(ctx, source, stream) {
    const ear = newEar(ctx.sampleRate);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 50;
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
    const track = stream ? stream.getAudioTracks()[0] : null;
    audio = { ctx, stream, track, source, analyser, buf: new Float32Array(size), ear, startedAt: performance.now(), soundAt: 0, deaf: false };
    // Unplugged, or taken back in the browser: no sound will come of it again.
    if (track) track.addEventListener('ended', () => { if (audio && audio.track === track) stop('lost'); });
    state.silence = null;
    state.missed = [];
    tracker.reset();
    state.snap = tracker.update(performance.now(), null);
    // stopped just after a string had come in tune: the next one
    if (state.goOnAt) state.target = T.next(state.snap.tuned, state.target);
    state.goOnAt = 0;
    notStarting();
    state.running = true;
    state.heardAt = performance.now();
    lastRead = -Infinity;
    wake();
    render();
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function stop(why) {
    hush();
    notStarting();
    if (audio) {
      if (audio.stream) audio.stream.getTracks().forEach(t => t.stop());
      if (audio.player) { try { audio.player.stop(); } catch (e) { /* already ended */ } }
      shut(audio.ctx);
      audio = null;
    }
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    state.running = false;
    state.stopped = why || 'user';
    state.silence = null;
    state.level = 0;
    letGo();
    sleepOK();
    render();
    restMark();
  }

  /* The microphones there are to choose from, where there is more than one. A
     browser names them only once the page has been allowed to listen. */
  async function listMics() {
    let list = [];
    try {
      list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId && d.label && d.deviceId !== 'default' && d.deviceId !== 'communications');
    } catch (e) { /* none to show, then */ }
    dom.micRow.hidden = list.length < 2;
    const sel = dom.mic;
    sel.textContent = '';
    for (const [id, name] of [['', 'Webbläsarens val'], ...list.map(d => [d.deviceId, d.label])]) {
      const o = document.createElement('option');
      o.value = id;
      o.textContent = name;
      sel.appendChild(o);
    }
    sel.value = list.some(d => d.deviceId === state.settings.mic) ? state.settings.mic : '';
  }

  async function wake() {
    try {
      if (wakeLock || !navigator.wakeLock || document.visibilityState !== 'visible') return;
      const lock = await navigator.wakeLock.request('screen');
      if (wakeLock || !state.running) {   // stopped while it was on its way
        await lock.release();
        return;
      }
      wakeLock = lock;
      lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
    } catch (e) { /* not granted (battery saver, an old browser): the screen may dim */ }
  }

  function sleepOK() {
    if (wakeLock) {
      wakeLock.release().catch(() => {});
      wakeLock = null;
    }
  }

  function onVisibility() {
    if (document.hidden) {
      hush();
      if (state.running && !(audio && audio.player)) {
        resumeOnShow = true;
        stop('hidden');
      }
    } else if (resumeOnShow) {
      resumeOnShow = false;
      start();
    }
  }

  /* ── Actions ──────────────────────────────────────────────────────────── */

  /* A key tapped: that string only, until it is tapped again. In order the
     turn goes to it, and on from there. While a tone is played, its. */
  function pick(i) {
    if (free() || !(i >= 0 && i < 6)) return;
    if (state.settings.order) {
      state.target = i;
      state.goOnAt = 0;
    } else {
      state.picked = state.picked === i ? null : i;
    }
    letGo();
    retone();
    render();
  }

  function setOrder(on) {
    state.settings.order = on;
    state.picked = null;
    state.goOnAt = 0;
    saveSettings();
    const tuned = state.snap.tuned;
    if (on && !free()) {
      if (tuned.every(Boolean)) startOver();
      else state.target = T.next(tuned, -1);
    }
    letGo();
    retone();
    render();
  }

  function toggleTone() {
    if (voice) hush();
    else playTones(toneList());
  }

  function playNote(i) {
    if (!free()) return;
    if (voice && voice.now.i === i) {
      hush();
      return;
    }
    letGo();                       // the note pressed, not the one on screen
    state.note = 60 + i;
    playTones(toneList());
  }

  /* Enter and space press what the keyboard stands on. */
  const pressed = act => (e, elem) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    act(Number(elem.getAttribute('data-i')));
  };

  /* The page's own keys: space starts and stops, 1 to 6 pick a string by its
     number, 0 lets the page choose, T plays the tone. Where any note will do
     there are no strings to choose from. */
  function onKey(e) {
    if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    const at = e.target instanceof Element ? e.target : document.body;
    if (at.closest('input, select, textarea, [contenteditable]')) return;
    const k = e.key.toLowerCase();
    if (k === ' ') {
      if (at.closest('button, a, summary, [role="button"]')) return;
      press();
    } else if (/^[1-6]$/.test(k)) {
      pick(6 - Number(k));
    } else if (k === '0') {
      if (!free()) setOrder(false);
    } else if (k === 't') {
      toggleTone();
    } else {
      return;
    }
    e.preventDefault();
  }

  /* ── The dialogs ──────────────────────────────────────────────────────── */

  function openDialog(id) {
    const d = document.getElementById(id);
    if (!d || d.open) return;
    if (id === 'gt-settings') {
      const s = state.settings;
      for (const name of ['reverse', 'lefty', 'h', 'fine', 'chime']) d.querySelector(`input[name="${name}"]`).checked = s[name];
      for (const r of d.querySelectorAll('input[name="head"]')) r.checked = r.value === s.head;
    }
    if (id === 'gt-tunings') showTunings();
    if (id === 'gt-help') fillTable();
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
    if (id === 'gt-settings') render();
  }

  function closeDialog(e, elem) {
    const d = elem && elem.closest('dialog');
    if (!d) return;
    if (typeof d.close === 'function') d.close();
    else d.removeAttribute('open');
  }

  function make(tag, cls, text, attrs) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    for (const k of Object.keys(attrs || {})) e.setAttribute(k, attrs[k]);
    return e;
  }

  /* The tunings to choose from, made once; showTunings puts the letters and
     the choices in. */
  let rows = null, own = null;
  function makeTunings() {
    rows = {};
    let group = '', box = null;
    for (const t of [...T.LIST, { id: T.OWN, group: 'Fritt', name: 'Egen' }, { id: T.NOTES, group: 'Fritt', name: 'Alla toner' }]) {
      if (t.group !== group) {
        group = t.group;
        box = make('fieldset', 'gt-group');
        box.append(make('legend', '', group));
        dom.tuningList.append(box);
      }
      const row = make('label', 'gt-choice'), input = make('input', '', undefined, { type: 'radio', name: 'tuning', value: t.id, 'data-on-change': 'gt:tune' });
      const notes = make('span', 'gt-choice-notes');
      row.append(input, make('span', 'gt-choice-name', t.name), notes);
      box.append(row);
      rows[t.id] = { input, notes };
    }
    own = [];
    for (let i = 0; i < 6; i++) {
      const col = make('div', 'gt-own-string');
      const step = (by, sign, word) => {
        const b = make('button', 'gt-step', sign, { type: 'button', 'data-on-click': 'gt:own', 'data-i': i, 'data-by': by });
        b.setAttribute('aria-label', `${T.ORDINAL[6 - i]} strängen: ${word}`);
        return b;
      };
      const up = step(1, '+', 'en halvton upp'), down = step(-1, '\u2212', 'en halvton ned'), note = make('b', 'gt-own-note', '', { 'aria-live': 'polite' });
      col.append(make('span', 'gt-own-n', String(6 - i)), up, note, down);
      dom.own.append(col);
      own.push({ up, down, note });
    }
  }

  function showTunings() {
    if (!rows) makeTunings();
    const s = state.settings;
    for (const t of T.LIST) rows[t.id].notes.textContent = T.make({ tuning: t.id, h: s.h }).letters.join(' ');
    rows[T.OWN].notes.textContent = T.make({ tuning: T.OWN, own: s.own, h: s.h }).letters.join(' ');
    rows[T.NOTES].notes.textContent = 'vilken ton som helst';
    for (const id of Object.keys(rows)) rows[id].input.checked = id === s.tuning;
    dom.ownBox.hidden = s.tuning !== T.OWN;
    own.forEach((o, i) => {
      o.note.textContent = T.note(s.own[i], { h: s.h }).text;
      o.up.setAttribute('aria-disabled', String(s.own[i] >= T.STANDARD[i] + T.UP));
      o.down.setAttribute('aria-disabled', String(s.own[i] <= T.STANDARD[i] - T.DOWN));
    });
    const beware = free() ? 'Sidan visar vilken ton den hör, också med capo, på bandade toner och på andra instrument. Tryck på en ton i ringen för att höra den.'
      : T.caution(s.tuning, strings().map(x => x.midi));
    dom.caution.textContent = beware;
    dom.caution.hidden = !beware;
    dom.capoRow.hidden = free();
    dom.capo.textContent = s.capo ? `Band ${s.capo}` : 'Inget';
    dom.a4.textContent = `${s.a4} Hz`;
    for (const b of document.querySelectorAll('#gt-tunings [data-on-click="gt:capo"], #gt-tunings [data-on-click="gt:a4"]')) {
      const by = Number(b.getAttribute('data-by')), capo = b.getAttribute('data-on-click') === 'gt:capo';
      const v = (capo ? s.capo : s.a4) + by;
      b.setAttribute('aria-disabled', String(capo ? v < 0 || v > T.CAPO_HIGH : v < T.A4_LOW || v > T.A4_HIGH));
    }
  }

  /* A choice in the tunings' dialog counts at once. */
  function choose(change) {
    const before = state.settings;
    state.settings = T.clean(Object.assign({}, before, change));
    hush();
    saveSettings();
    retune();
    showTunings();
  }

  function fillTable() {
    const body = document.getElementById('gt-table-body');
    if (!body) return;
    body.textContent = '';
    for (const s of strings().slice().reverse()) {
      const tr = document.createElement('tr');
      const sounds = T.note(s.sounds, state.tuning.how);
      for (const c of [String(s.n), s.note.text, `${sounds.text}${sounds.octave}`, `${fmt(s.freq, 2)} Hz`]) tr.append(make('td', '', c));
      body.append(tr);
    }
  }

  const actions = {
    'gt:start': press,
    'gt:auto': () => setOrder(false),
    'gt:order': () => setOrder(true),
    'gt:tone': toggleTone,
    'gt:pick': (e, elem) => pick(Number(elem.getAttribute('data-i'))),
    'gt:pickKey': pressed(pick),
    'gt:note': (e, elem) => playNote(Number(elem.getAttribute('data-i'))),
    'gt:noteKey': pressed(playNote),
    'gt:again': () => {
      startOver();
      render();
    },
    'gt:help': () => openDialog('gt-help'),
    'gt:settings': () => openDialog('gt-settings'),
    'gt:tunings': () => openDialog('gt-tunings'),
    'gt:close': closeDialog,
    'gt:tune': (e, elem) => {
      const s = state.settings, change = { tuning: elem.value };
      // one's own starts from the tuning there was, unless it is made already
      if (elem.value === T.OWN && !free() && s.own.every((m, i) => m === T.STANDARD[i])) change.own = strings().map(x => x.midi);
      choose(change);
    },
    'gt:own': (e, elem) => {
      if (isOff(elem)) return;
      const i = Number(elem.getAttribute('data-i')), by = Number(elem.getAttribute('data-by'));
      choose({ own: state.settings.own.map((m, k) => (k === i ? m + by : m)) });
    },
    'gt:capo': (e, elem) => { if (!isOff(elem)) choose({ capo: state.settings.capo + Number(elem.getAttribute('data-by')) }); },
    'gt:a4': (e, elem) => { if (!isOff(elem)) choose({ a4: state.settings.a4 + Number(elem.getAttribute('data-by')) }); },
    'gt:setting': (e, elem) => {
      const s = state.settings, name = elem.name;
      if (name === 'head') s.head = elem.value === '6' ? '6' : '3+3';
      else if (['lefty', 'reverse', 'h', 'fine', 'chime'].includes(name)) s[name] = elem.checked;
      else return;
      saveSettings();
      if (name === 'fine') {
        tolerance();
        startOver();
      }
      if (name === 'h') state.tuning = T.make(s);
      if (name === 'chime' && s.chime) tryChime();
      if (name === 'h' || name === 'head' || name === 'lefty') draw();
      else render(true);
    },
    'gt:mic': (e, elem) => {
      state.settings.mic = elem.value;
      saveSettings();
      if (state.running) {
        stop('user');
        start();
      }
    },
  };

  /* The chime once, as it is chosen, so that the player knows it. */
  function tryChime() {
    if (audio) {
      chime(performance.now());
      return;
    }
    const AC = AudioCtx();
    if (!AC) return;
    const ctx = new AC();
    ctx.resume().catch(() => {});
    emit(ctx, GT_TONE.chime(ctx.sampleRate));
    setTimeout(() => shut(ctx), 1200);
  }

  /* ── Without a connection ─────────────────────────────────────────────── */

  /* gitarr-sw.js keeps what the page fetches and answers with it when there
     is no network. What was loaded before it was there is put in here, from
     the first visit on. Where it was there from the start it has kept all that
     is to be kept - and an earlier file that it let stand in for a newer one
     must not be kept as the newer one. */
  const KEPT = 'gitarr-v1';
  const served = 'serviceWorker' in navigator && !!navigator.serviceWorker.controller;
  let copied = false;     // done with it
  async function keepCopy() {
    if (!('serviceWorker' in navigator) || typeof caches === 'undefined' || !window.isSecureContext) return;
    try {
      await navigator.serviceWorker.register('./gitarr-sw.js', { scope: './gitarr' });
      if (served) return;
      const cache = await caches.open(KEPT), have = new Set((await cache.keys()).map(r => r.url));
      const files = [new URL('./gitarr.html', location.href), ...performance.getEntriesByType('resource').map(e => new URL(e.name))]
        .filter(u => u.origin === location.origin && !u.pathname.endsWith('/gitarr-sw.js'));
      for (const u of files) {
        if (have.has(u.href)) continue;
        const res = await fetch(u.href).catch(() => null);
        if (res && res.ok && !res.redirected) await cache.put(u.href, res);
      }
    } catch (e) { /* no copy, then: the page works as long as there is a network */
    } finally {
      copied = true;
    }
  }

  /* ── Start-up ─────────────────────────────────────────────────────────── */

  function init() {
    const id = x => document.getElementById(x);
    dom = {
      svg: id('gt-guitar'), panel: id('gt-panel'), what: id('gt-what'), cents: id('gt-cents'), meter: id('gt-meter'),
      mark: id('gt-mark'), markNote: id('gt-mark-note'), trace: id('gt-trace'), msg: id('gt-msg'), hint: id('gt-hint'),
      start: id('gt-start'), startLabel: id('gt-start-label'), tone: id('gt-tone'), modes: id('gt-modes'), auto: id('gt-auto'), order: id('gt-order'),
      howto: id('gt-howto'), howtoNotes: id('gt-howto-notes'),
      levelBars: [...document.querySelectorAll('#gt-level i')], done: id('gt-done'), say: id('gt-say'),
      settings: id('gt-settings'), micInfo: id('gt-micinfo'), micRow: id('gt-microw'), mic: id('gt-mic'),
      tuningName: id('gt-tuning-name'), tuningNotes: id('gt-tuning-notes'), tuningMore: id('gt-tuning-more'),
      tuningList: id('gt-tuning-list'), ownBox: id('gt-own'), own: id('gt-own-strings'), caution: id('gt-caution'),
      capoRow: id('gt-capo-row'), capo: id('gt-capo'), a4: id('gt-a4'),
    };
    loadSettings();
    registerActions(actions);
    retune();
    restMark();
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('keydown', onKey);
    // A click on the dialog's backdrop closes it.
    for (const d of document.querySelectorAll('.gt-dialog')) {
      d.addEventListener('click', e => { if (e.target === d && typeof d.close === 'function') d.close(); });
    }
    if (document.readyState === 'complete') setTimeout(keepCopy, 600);
    else window.addEventListener('load', () => setTimeout(keepCopy, 600), { once: true });
  }

  /* ── For the tests ────────────────────────────────────────────────────── */

  function inspect() {
    const snap = state.snap;
    const activeKey = parts.findIndex(p => p.key.classList.contains('is-active'));
    const p = activeKey >= 0 ? parts[activeKey] : null;
    return JSON.parse(JSON.stringify({
      running: state.running,
      starting: state.starting,
      asking: state.asking,
      copied,
      error: state.error,
      stopped: state.stopped,
      picked: state.picked,
      target: state.settings.order && !free() ? state.target : null,
      wanted: wanted(),
      settings: state.settings,
      tuning: { id: state.tuning.id, name: state.tuning.name, letters: state.tuning.letters, freqs: strings().map(s => s.freq) },
      snap: snap && { string: snap.string, cents: snap.cents, live: snap.live, shown: snap.shown, inTune: snap.inTune, tuned: free() ? [] : snap.tuned },
      active: activeKey >= 0 ? activeKey : null,
      turn: p && p.key.classList.contains('is-turn') ? { front: p.key.getAttribute('data-front'), post: p.post.getAttribute('data-turn'), side: p.geo.left ? 'left' : 'right' } : null,
      tuned: parts.map(q => q.key.classList.contains('is-tuned')),
      picked_keys: parts.map(q => q.key.classList.contains('is-picked')),
      keys: parts.map(q => ({ left: q.geo.left, x: q.geo.key.x, y: q.geo.key.y })),
      last: parts.map(q => q.last.textContent),
      letters: parts.map(q => q.letter.textContent),
      ring: ring && { active: ring.notes.findIndex(g => g.classList.contains('is-active')), hand: ring.hand.getAttribute('transform'), letter: ring.letter.textContent },
      sounding: voice && { i: voice.now.i, freq: voice.now.freq, played: voice.played, own: voice.own, of: voice.list.length },
      trace: state.trace.length,
      msg: dom.msg.textContent,
      msgState: dom.msg.getAttribute('data-state'),
      hint: dom.hint.textContent,
      what: dom.what.textContent,
      cents: dom.cents.textContent,
      meter: dom.meter.getAttribute('data-state'),
      mark: Math.round(state.mark * 10) / 10,
      done: !dom.done.hidden,
      level: state.level,
      silent: state.silence === 'never',
      silence: state.silence,
      sampleRate: audio ? audio.ctx.sampleRate : null,
      deaf: !!audio && audio.deaf,
    }));
  }

  const samplesOf = x => (x instanceof Float32Array ? x : Float32Array.from(x));

  const test = {
    /* One frame of the page's own logic on these samples, at this clock
       time, as if the microphone were on. */
    feed(samples, sampleRate, now) {
      if (!testEars[sampleRate]) testEars[sampleRate] = newEar(sampleRate);
      state.running = true;
      state.stopped = null;
      const heard = step(now, samplesOf(samples), testEars[sampleRate]);
      render();
      state.markAt = now - 1000;
      moveMark(now);
      return heard;
    },
    /* A whole recording, read as the microphone is: a window that ends 30 ms
       later each time, silence before it. `from` is the clock time it starts
       at. Returns each string shown in turn: { t, string, cents }, t in ms. */
    run(samples, sampleRate, from) {
      if (!testEars[sampleRate]) testEars[sampleRate] = newEar(sampleRate);
      const need = testEars[sampleRate].need, hop = Math.round(0.03 * sampleRate);
      const x = new Float32Array(need + samples.length), out = [];
      x.set(samplesOf(samples), need);
      for (let end = hop; end <= samples.length; end += hop) {
        const t = 1000 * end / sampleRate;
        test.feed(x.subarray(end, end + need), sampleRate, from + t);
        const s = state.snap, i = s.live ? s.string : null, before = out[out.length - 1];
        if (!before || before.string !== i) out.push({ t: Math.round(t), string: i, cents: s.cents });
        else if (i !== null) before.cents = s.cents;
      }
      return out;
    },
    /* Play samples through the real audio path - an AudioBufferSource in
       place of the microphone - and let the frame loop read them. */
    play(samples, sampleRate, loop) {
      if (audio) stop('user');
      const AC = AudioCtx();
      const ctx = new AC({ sampleRate });
      const buffer = ctx.createBuffer(1, samples.length, sampleRate);
      buffer.copyToChannel(samplesOf(samples), 0);
      const player = ctx.createBufferSource();
      player.buffer = buffer;
      player.loop = !!loop;
      connect(ctx, player, null);
      audio.player = player;
      player.start();
      return ctx.resume().then(() => ctx.state);
    },
    stop: () => stop('user'),
    /* The running AudioContext, to take its sound away. */
    context: () => (audio ? audio.ctx : null),
    /* How long the microphone stays open with no string heard. */
    idleAfter(ms) { idleStopMs = ms > 0 ? ms : IDLE_STOP_MS; },
    reset() {
      if (audio) stop('user');
      hush();
      deafUntil = 0;
      state.running = false;
      state.stopped = null;
      state.error = null;
      state.picked = null;
      state.missed = [];
      for (const ear of Object.values(testEars)) ear.reset();
      startOver();
      render(true);
      restMark();
    },
  };

  return { init, inspect, test };
})();

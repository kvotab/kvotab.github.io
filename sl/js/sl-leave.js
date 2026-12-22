/* ==========================================================================
   THE DEPARTURE BOARDS: WHEN TO LEAVE FOR THE TRAIN

   A board says when the train goes; what one wants to know, at a desk or in a
   kitchen, is when to go oneself. With the time it takes to the station told,
   once, each departure has a time to leave by, and a reminder can be asked for
   that comes then, moves with the train when it is late, and says at once
   when the train is cancelled.

   The rules, which know nothing of the page:

     leaveBy(d, walk)              when to leave for a departure, walk in minutes
     leaveWords(at, now)           { text, tone }: 'in 3 min' soon, 'now', ...
     canCatch(d, walk, now)        whether there is still time
     remindAt(d, walk)             when a reminder comes; REMIND_MIN before the
                                   train where no walk is told
     due(reminder, d, next, walk, now)
                                   what a reminder has to say now, if anything

   And what they need of the device:

     storedWalk(siteId), storeWalk(siteId, minutes)
                                   per station: the way to one is not the way
                                   to the other
     signal                        a notification, a chime, a buzz
     screen                        the screen kept on

   The rules are run in Node by resources/tests/site/test-sl-list.js.
   One global, KVOT_SL_LEAVE; it needs KVOT_SL_TIME and KVOT_SL_DATA.
   ========================================================================== */
(function (root, factory) {
  const need = (name, file) => root[name] || (typeof require === 'function' ? require(file) : null);
  const api = factory(root, need('KVOT_SL_TIME', './sl-time.js'), need('KVOT_SL_DATA', './sl-data.js'));
  root.KVOT_SL_LEAVE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function (root, TIME, DATA) {
  'use strict';

  const MIN = 60000;
  /* How long before the train a reminder comes when the way is not told. */
  const REMIND_MIN = 10;
  /* The longest way that can be told. */
  const WALK_MAX = 90;
  /* A reminder is a little early rather than late: a tab out of sight is
     given one turn a minute by the browser. */
  const EARLY = 30000;

  /* ── The rules ──────────────────────────────────────────────────────────── */

  /** When to leave to be there as the train goes: by its forecast, not its timetable. */
  const leaveBy = (d, walk) => new Date(+d.expected - walk * MIN);

  /** Whether one who leaves now is there in time; half a minute is let go. */
  const canCatch = (d, walk, now) => +leaveBy(d, walk) >= +now - 30000;

  /** The time left before leaving, as said beside the clock time. */
  function leaveWords(at, now) {
    const min = Math.floor((at - now) / MIN);
    if (at - now < -30000) return { text: `${Math.max(1, Math.round((now - at) / MIN))} min ago`, tone: 'missed' };
    if (min < 1) return { text: 'now', tone: 'now' };
    if (min < 60) return { text: `in ${min} min`, tone: min < 5 ? 'soon' : 'later' };
    return { text: '', tone: 'later' };
  }

  const remindAt = (d, walk) => new Date(+d.expected - (walk || REMIND_MIN) * MIN);

  /**
   * What a reminder has to say at this moment.
   *
   * @param {{ key: string, said?: string }} reminder
   * @param {object|null} d     the departure it is for, as the board has it now; null if it is not listed
   * @param {object|null} next  the first train after it that runs
   * @returns {{ what: 'leave'|'cancelled'|'gone' }|null}
   */
  function due(reminder, d, next, walk, now) {
    if (!reminder) return null;
    if (!d || DATA.gone(d)) return { what: 'gone' };
    if (DATA.cancelled(d)) return { what: 'cancelled', next: next || null };
    if (+now >= +remindAt(d, walk) - EARLY) return { what: 'leave' };
    return null;
  }

  /* ── Kept in the browser ────────────────────────────────────────────────── */

  const read = (key) => { try { return root.localStorage.getItem(key); } catch (e) { return null; } };
  const keep = (key, value) => {
    try {
      if (value == null) root.localStorage.removeItem(key); else root.localStorage.setItem(key, value);
    } catch (e) { /* for this visit only */ }
  };
  const whole = (v) => Math.min(WALK_MAX, Math.max(0, Math.round(Number(v)) || 0));
  const storedWalk = (siteId) => whole(read(`kvot.sl.walk.${siteId}`));
  const storeWalk = (siteId, minutes) => keep(`kvot.sl.walk.${siteId}`, whole(minutes) || null);

  /* ── The signal ─────────────────────────────────────────────────────────── */

  /*
    Three ways to be noticed, and each has places where it does not work: a
    notification needs permission, and a phone's browser gives a plain page
    none; a sound needs a press first, which the reminder's own button is; a
    buzz needs a phone. Whichever there are, are used.
  */
  const signal = (() => {
    let audio = null;
    const Notice = root.Notification;

    /** From the press that asks for a reminder: the browser lets nothing else ask for permission or open the sound. */
    async function ready() {
      try {
        const Audio = root.AudioContext || root.webkitAudioContext;
        if (Audio && !audio) audio = new Audio();
        if (audio && audio.state === 'suspended') audio.resume().catch(() => {});
      } catch (e) { audio = null; }
      try {
        if (Notice && Notice.permission === 'default') await Notice.requestPermission();
      } catch (e) { /* refused, or an older browser that answers by a callback */ }
      return !!(Notice && Notice.permission === 'granted');
    }

    /* Two notes, the second higher, twice: a station's gong, not an alarm. */
    function chime() {
      if (!audio) return;
      const start = audio.currentTime + 0.05;
      [659.3, 880, 659.3, 880].forEach((pitch, i) => {
        const at = start + i * 0.32 + (i > 1 ? 0.35 : 0);
        const tone = audio.createOscillator(), loud = audio.createGain();
        tone.type = 'sine';
        tone.frequency.value = pitch;
        loud.gain.setValueAtTime(0, at);
        loud.gain.linearRampToValueAtTime(0.16, at + 0.02);
        loud.gain.exponentialRampToValueAtTime(0.0008, at + 0.75);
        tone.connect(loud).connect(audio.destination);
        tone.start(at);
        tone.stop(at + 0.8);
      });
    }

    function send(title, body, icon) {
      try { chime(); } catch (e) { /* the sound is only one of three */ }
      try { if (root.navigator.vibrate) root.navigator.vibrate([220, 120, 220]); } catch (e) { /* the same */ }
      try {
        if (Notice && Notice.permission === 'granted') {
          /* One place among the notifications: a second reminder takes the first one's. */
          const n = new Notice(title, { body, icon, tag: 'kvot-sl', renotify: true });
          n.onclick = () => { root.focus(); n.close(); };
        }
      } catch (e) { /* Chrome on a phone has the name and refuses the thing */ }
    }
    return { ready, send };
  })();

  /* ── The screen kept on ─────────────────────────────────────────────────── */

  /*
    The browser lets go of the lock whenever the page is out of sight, so it
    is asked for again when the page is back, and when it is touched.
  */
  const screen = (() => {
    let wanted = false, lock = null, asking = false, refusedUntil = 0;
    const can = () => !!(root.navigator && root.navigator.wakeLock);
    async function hold() {
      if (!wanted || lock || asking || !can() || root.document.hidden || Date.now() < refusedUntil) return;
      asking = true;
      try {
        const got = await root.navigator.wakeLock.request('screen');
        if (!wanted) { got.release(); return; }
        lock = got;
        got.addEventListener('release', () => { lock = null; });
      } catch (e) {
        /* A phone low on battery refuses; the switch stays as it was set, and
           it is tried again when the page is next touched, but not at once. */
        refusedUntil = Date.now() + 30000;
      } finally { asking = false; }
    }
    return {
      can,
      on: () => wanted,
      stored: () => read('kvot.sl.awake') === '1',
      set(on) {
        wanted = !!on;
        keep('kvot.sl.awake', wanted ? '1' : null);
        if (wanted) hold();
        else if (lock) { lock.release().catch(() => {}); lock = null; }
      },
      hold,
    };
  })();

  return {
    REMIND_MIN, WALK_MAX, EARLY, leaveBy, canCatch, leaveWords, remindAt, due,
    storedWalk, storeWalk, whole, signal, screen,
  };
}));

/* ==========================================================================
   WINNETKAKORT - THE PAGE

   winnetkakort.html: choose piles, go through them a card at a time, and see
   the cards sorted into Kan and Öva mer.

   This file is what the rest stands on: who is practising, their settings
   and progress, which pile is which, the storage, and the start. The parts
   that draw have files of their own:

     winnetkakort-home.js      the first view: the day's cards, the piles,
                               who practises and the settings
     winnetkakort-progress.js  Mina framsteg: the tables and the calendar
     winnetkakort-round.js     the practice itself, and what comes after it
     winnetkakort-boxes.js     the boxes: a pile of one's own, a shared
                               pile, printing, the file with the progress

   and the rules, which have no page in them, are in winnetkakort-sets.js,
   -plan.js, -own.js, -keep.js, -draw.js and -paper.js.

   Progress is kept per fact and per person in localStorage, under
   'winnetkakort.v1' (winnetkakort-keep.js says how it looks). That is the
   only state that outlives the page. It leaves the browser in the file that
   somebody asks for, and to the family's other devices when somebody has
   chosen that (winnetkakort-family.js).
   ========================================================================== */

const WK = (() => {
  'use strict';

  const S = WK_SETS, P = WK_PLAN, K = WK_KEEP;
  const $ = id => document.getElementById(id);

  /* ── Storage ─────────────────────────────────────────────────────────── */

  const STORE_KEY = 'winnetkakort.v1';
  let store = null;
  let seen = '';       // the storage as it was last read or written here
  let unsaved = false; // what is here has not reached the storage
  let saveWarned = false;

  /** What is stored, or null where there is nothing, or nothing new since last. */
  function read() {
    try {
      const text = localStorage.getItem(STORE_KEY);
      if (!text || text === seen) return null;
      seen = text;
      return JSON.parse(text);
    } catch (e) {
      ignoreFailure('winnetkakort: read progress', e);
      return null;
    }
  }

  const changed = () => { if (typeof KVOT_FAMILY !== 'undefined') KVOT_FAMILY.changed('winnetkakort'); };

  function save() {
    const text = JSON.stringify(store);
    try {
      localStorage.setItem(STORE_KEY, text);
      seen = text;
      unsaved = false;
    } catch (e) {
      ignoreFailure('winnetkakort: save progress', e);
      unsaved = true;
      if (!saveWarned) {
        saveWarned = true;
        notifyUser('Framstegen kan inte sparas i den här webbläsaren. De finns kvar tills du stänger sidan.');
      }
    }
    changed();
  }

  /*
    The page can be open in two tabs, and what one saves the other must have
    before it saves in its turn, or it would put back what was there before.
    So the store is read again when another tab has written, and when this one
    comes back into view (a sleeping tab may have missed the message). Who is
    practising here stays, whoever it is there. Where nothing can be stored,
    what is in memory is all there is, and it stays. The first view is drawn
    again only for something new, which a new day is too: it would take the
    keyboard from where it was.
  */
  function reread() {
    if (!store) return;
    const stored = unsaved ? null : read();
    if (stored) {
      const me = store.current;
      store = K.clean(stored);
      if (store.profiles[me]) store.current = me;
      else WK_ROUND.quit(); // removed in the other tab: nothing more is to be put on somebody else
      applySettings();
    }
    if (!$('wk-home').hidden && (stored || WK_HOME.drawnOn() !== today())) WK_HOME.render();
  }

  /** The store as it is now, if another tab has written it a moment ago too: for whoever cannot wait to be told of that. */
  const latest = () => { reread(); return store; };

  /* The same button, tile or square, when the view has been drawn anew. */
  function sameAs(at) {
    if (!at || at.isConnected) return at;
    const by = ['set', 'group', 'key'].find(name => at.dataset[name]);
    if (!by) return at.id ? $(at.id) : null;
    return [...document.querySelectorAll(`[data-${by}][data-on-click="${at.dataset.onClick}"]`)].find(e => e.dataset[by] === at.dataset[by]) || null;
  }

  /**
   * Goes on with another store, which has come from the family's other
   * devices: only when busy() is false. What is chosen stays chosen, and what
   * is looked at stays where it is, though there may be more above it; the
   * keyboard, too.
   */
  function take(next) {
    const me = store.current, at = document.activeElement, scroll = $('wk-scroll');
    const looked = scroll.scrollTop > 0 && [...document.querySelectorAll('#wk-settings[open] fieldset, .wk-tile, #wk-grid')].find(e => e.getBoundingClientRect().bottom > scroll.getBoundingClientRect().top + 40 && e.getClientRects().length);
    const was = looked && looked.getBoundingClientRect().top;
    store = next;
    save();
    applySettings();
    if ($('wk-home').hidden) return;
    if (store.current !== me) WK_PROGRESS.start();
    WK_HOME.render();
    const now = looked && sameAs(looked);
    if (now) scroll.scrollTop += now.getBoundingClientRect().top - was;
    if (at && !at.isConnected && sameAs(at)) sameAs(at).focus({ preventScroll: true });
  }

  /** To end a question about removing something: that it goes for the family's other devices too, when it does. */
  const everywhere = () => (typeof KVOT_FAMILY !== 'undefined' && KVOT_FAMILY.on('winnetkakort') ? ' på familjens alla enheter' : '');

  let held = 0; // when a finger, or the mouse's button, went down that has not come up again
  /** Somebody is in the middle of something: a press, which is lost if what it presses is drawn anew, a round, a box, a name being typed, a button that asks whether it is meant. */
  const busy = () => (held && Date.now() - held < 120000) || WK_ROUND.going() || !!document.querySelector('.wk-box[open], .wk-btn-armed') || !!(document.activeElement && document.activeElement.closest('.wk-newperson'));

  const profile = () => store.profiles[store.current];
  const settings = () => profile().settings;
  const today = () => P.dayOf(new Date());

  /* ── The piles ───────────────────────────────────────────────────────── */

  const HARD = 'svara';       // what went to Öva mer last time
  const REPEAT = 'repetera';  // what is known and due to be asked again
  const DAY = 'dagens';       // the day's cards
  const UNKNOWN = 'okand-';   // what is not known yet in one of the tables

  const ownCache = new Map(); // id -> the pile as read, by the text it was read from

  function ownPile(id) {
    const own = store.own.find(o => o.id === id);
    if (!own) return null;
    const kept = ownCache.get(id);
    if (kept && kept.text === own.text && kept.name === own.name) return kept.pile;
    const pile = WK_OWN.pileOf(own);
    ownCache.set(id, { text: own.text, name: own.name, pile });
    return pile;
  }
  const ownPiles = () => store.own.map(o => ownPile(o.id));

  /** The card with this key, the page's own or somebody's, or undefined. */
  function factOf(key) {
    if (S.factByKey[key]) return S.factByKey[key];
    for (const pile of ownPiles()) {
      const f = pile.facts.find(x => x.key === key);
      if (f) return f;
    }
    return undefined;
  }

  const record = key => profile().facts[key];
  const statusOf = key => P.statusOf(record(key));
  const knownFacts = test => Object.keys(profile().facts).filter(test).map(factOf).filter(Boolean);

  function setOf(id) {
    if (id === HARD) return { id, title: 'Mina svåra kort', color: 'accent', facts: knownFacts(key => statusOf(key) === 'ova') };
    if (id === REPEAT) return { id, title: 'Dags att repetera', color: 'accent', facts: knownFacts(key => P.isDue(record(key), today())) };
    if (id === DAY) return { id, title: 'Dagens kort', color: 'accent', facts: dayRound().facts };
    if (id.startsWith(UNKNOWN)) return WK_PROGRESS.unknownPile(id.slice(UNKNOWN.length));
    return S.setById[id] || ownPile(id);
  }

  /** A pile with cards of its own, not one gathered from the records. */
  const isReal = id => !!(S.setById[id] || store.own.some(o => o.id === id));

  /* A card, to be told from others: the fact, and the form it is asked in. */
  const cardOf = f => `${f.key}|${f.form0 || ''}`;

  /** The cards of several piles, each asked once. */
  function factsOf(ids) {
    const seen = new Set(), out = [];
    for (const id of ids) {
      const set = setOf(id);
      if (!set) continue;
      for (const f of set.facts) if (!seen.has(cardOf(f))) { seen.add(cardOf(f)); out.push(f); }
    }
    return out;
  }

  /** Whether these are the same cards, in whatever order. */
  const sameCards = (a, b) => a.map(cardOf).sort().join('\n') === b.map(cardOf).sort().join('\n');

  const practised = () => Object.keys(profile().facts).length > 0;
  const lastPile = () => (S.setById[profile().last] ? profile().last : P.lastPile(S, profile().facts));
  const nextPile = () => P.nextPile(S, lastPile(), record);

  /** The day's cards, as many as a round has. */
  function dayRound() {
    const count = settings().count;
    return P.dayRound({ S, stats: profile().facts, factOf, last: lastPile(), today: today(), room: count > 0 ? count : K.DEFAULTS.count });
  }

  /**
   * A card answered: its record and the day's count are noted, and then what
   * `left()` gives, the round as it stands with this card done.
   */
  function answered(key, kan, ms, left) {
    const p = profile(), day = today();
    p.facts[key] = P.nextRecord(p.facts[key], kan, ms, day);
    P.countCard(p.days, day, kan, ms);
    p.round = left();
    save();
  }

  /* ── Small helpers ───────────────────────────────────────────────────── */

  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  function mmss(ms) {
    const s = Math.round(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  const oneDecimal = ms => (ms / 1000).toFixed(1).replace('.', ',');

  function padOn() {
    const pad = settings().pad;
    return pad === 'pa' || (pad === 'auto' && matchMedia('(pointer: coarse)').matches);
  }

  /* A destructive button asks twice: the first press changes what it says,
     and it says what it said again after five seconds. */
  function armed(button, text) {
    if (button.dataset.armed === '1') { disarm(button); return true; }
    button.dataset.armed = '1';
    button.dataset.label = button.textContent;
    button.textContent = text;
    button.classList.add('wk-btn-armed');
    button._disarm = setTimeout(() => disarm(button), 5000);
    return false;
  }

  function disarm(button) {
    clearTimeout(button._disarm);
    if (button.dataset.armed === '1') button.textContent = button.dataset.label;
    button.dataset.armed = '';
    button.classList.remove('wk-btn-armed');
  }

  /* ── Two quick taps ──────────────────────────────────────────────────── */

  const QUICK = 400; // ms
  let tapped = null;

  /* The second of two quick taps lands on whatever the first has put in its
     place: the kvot mark, which leads away from here, where Avsluta was, or the
     same button, now asking whether all of it is to go. It was never meant for
     that and does nothing. Where what was tapped is still there and says the
     same, a digit for one, both count. */
  function onlyMeant(e) {
    const on = e.target.closest('label, button, a, summary');
    if (!e.detail || !on) return; // pressed by a key or a script, or nothing to press
    const before = tapped, at = performance.now();
    tapped = { on, says: on.textContent, x: e.clientX, y: e.clientY, at };
    if (!before || at - before.at > QUICK || Math.hypot(e.clientX - before.x, e.clientY - before.y) > 30) return;
    if (before.on.contains(document.elementFromPoint(before.x, before.y)) && before.on.textContent === before.says) return;
    tapped = { ...before, at };
    e.preventDefault();
    e.stopPropagation();
  }

  /* ── Views ───────────────────────────────────────────────────────────── */

  function showView(name) {
    for (const v of ['home', 'practice', 'summary']) $(`wk-${v}`).hidden = v !== name;
    $('wk-scroll').scrollTop = 0;
    if (name === 'home') WK_HOME.render();
  }

  /* ── The full window ─────────────────────────────────────────────────── */

  /* The page without the site's header and footer (winnetkakort.css,
     :root.wk-full), kept for the next visit; the head of the page applies it
     before the first paint. A phone never shows them, whatever this says. */
  const FULL_KEY = 'winnetkakort.full';

  function setFull(on) {
    document.documentElement.classList.toggle('wk-full', on);
    try {
      localStorage.setItem(FULL_KEY, on ? '1' : '0');
    } catch (e) {
      ignoreFailure('winnetkakort: remember the full window', e);
    }
    fullState();
  }

  function fullState() {
    const on = document.documentElement.classList.contains('wk-full');
    for (const button of document.querySelectorAll('.wk-fullbtn')) {
      button.setAttribute('aria-pressed', String(on));
      button.title = on ? 'Visa sajtens sidhuvud och sidfot igen' : 'Helt fönster: sidan utan sajtens sidhuvud och sidfot';
    }
  }

  /* ── The height there is ─────────────────────────────────────────────── */

  /* The practice view fills the screen, and a phone's own keyboard takes half
     of it, or nearly all of it when the phone lies on its side. It lies over
     the page, so the view has to be told how much is seen (data-wk-over,
     --wk-vh); an older Android makes the page itself lower. Where little is
     left winnetkakort-page.css has layouts of its own (data-wk-low).

     The page could ask to be made lower everywhere (interactive-widget in its
     head). It is better not to: on a phone on its side with a row of tabs
     Safari then draws 9 px of it, where 50 are seen under the keyboard. */
  function fitHeight() {
    const seen = window.visualViewport, root = document.documentElement;
    /* Zoomed in with two fingers, less is seen and the page is as large as before. */
    const w = Math.round(seen.width * seen.scale), h = Math.round(seen.height * seen.scale);
    const low = w > 500 ? h <= 170 && 'strip' : h <= 450 && 'upright';
    if (low) root.dataset.wkLow = low; else delete root.dataset.wkLow;
    root.toggleAttribute('data-wk-over', h < window.innerHeight - 80);
    root.style.setProperty('--wk-vh', `${h}px`);
    /* Safari moves the page up to show the field, which has its place in what is seen. */
    if (!$('wk-practice').hidden && seen.scale < 1.01 && (window.scrollY || seen.offsetTop)) window.scrollTo(0, 0);
  }

  function watchHeight() {
    if (!window.visualViewport) return;
    for (const type of ['resize', 'scroll']) window.visualViewport.addEventListener(type, fitHeight);
    fitHeight();
  }

  /* ── Settings that show at once: the look and the sounds ─────────────── */

  /* On or off from a tap - the loudspeaker in either bar, or the setting -
     so the audio may start at once; switching on plays the chime, so the
     child hears what "on" sounds like. */
  function setSound(on) {
    settings().sound = !!on;
    save();
    WK_SOUND.setOn(on, true);
    soundState();
    WK_HOME.renderSettings();
    if (on) WK_SOUND.play('right');
  }

  function soundState() {
    const on = !!settings().sound;
    for (const button of document.querySelectorAll('.wk-soundbtn')) {
      button.setAttribute('aria-pressed', String(on));
      button.title = on ? 'Ljudeffekterna är på – tryck för att stänga av dem' : 'Ljudeffekterna är av – tryck för att slå på dem';
    }
  }

  function applySettings() {
    CARD_LOOKS.apply(profile().look);
    WK_SOUND.setOn(settings().sound, false);
    soundState();
  }

  function onSetting(e, el) {
    const name = el.name;
    if (!(name in K.DEFAULTS)) return;
    if (name === 'sound') { setSound(el.checked); return; }
    const standard = K.DEFAULTS[name];
    const value = typeof standard === 'boolean' ? el.checked : typeof standard === 'number' ? Number(el.value) : el.value;
    if (!K.CHOICES[name].includes(value)) return;
    settings()[name] = value;
    save();
    WK_HOME.settingChanged(name);
  }

  /* ── The start ───────────────────────────────────────────────────────── */

  function init() {
    try {
      store = K.clean(read());
      registerActions({
        'wk:full': () => setFull(!document.documentElement.classList.contains('wk-full')),
        'wk:sound': () => setSound(!settings().sound),
        'wk:setting': onSetting,
      });
      for (const part of [WK_HOME, WK_PROGRESS, WK_ROUND, WK_BOXES]) part.init();
      /* The page never scrolls as a whole (winnetkakort.css pins it), but an
         iPhone can leave it shifted once its keyboard has closed: put it
         back when no field is being typed in any more. */
      document.addEventListener('focusout', () => setTimeout(() => {
        const field = document.activeElement;
        if (!field || !/^(INPUT|SELECT|TEXTAREA)$/.test(field.tagName)) window.scrollTo(0, 0);
      }, 100));
      window.addEventListener('click', onlyMeant, true);
      for (const what of ['pointerdown', 'pointerup', 'pointercancel']) document.addEventListener(what, () => { held = what === 'pointerdown' ? Date.now() : 0; }, { capture: true, passive: true });
      window.addEventListener('storage', e => { if (e.key === STORE_KEY || e.key === null) reread(); });
      window.addEventListener('pageshow', e => { if (e.persisted) reread(); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reread(); });
      watchHeight();
      fullState();
      applySettings();
      /* A browser lets the audio run only after a tap or a key: the first one
         starts it, if sounds are on, and later ones wake it after the browser
         has put it to sleep. */
      for (const type of ['pointerup', 'keydown']) document.addEventListener(type, () => WK_SOUND.unlock(), true);
      showView('home');
      WK_BOXES.readLink();
    } catch (e) {
      reportFailure('winnetkakort: init', e, { userMessage: 'Winnetkakorten kunde inte starta.' });
    }
  }

  /* For the tests: the page's own view of the progress, read-only. */
  const inspect = () => ({
    ...WK_ROUND.inspect(),
    status: key => statusOf(key),
    store: JSON.parse(JSON.stringify(store)),
    sounds: WK_SOUND.log(),
    audio: WK_SOUND.state(),
  });

  return {
    HARD, REPEAT, DAY, UNKNOWN,
    store: () => store, latest, save, take, busy, everywhere, profile, settings, today, applySettings,
    setOf, factOf, factsOf, sameCards, isReal, ownPiles, record, statusOf, practised, nextPile, dayRound, answered,
    shuffle, mmss, oneDecimal, padOn, armed, disarm, showView,
    init, inspect,
  };
})();

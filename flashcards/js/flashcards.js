/* ==========================================================================
   GLOSOR - THE PAGE

   flashcards.html: choose themes or a list of one's own, go through them a
   card at a time, and see the words sorted into Kan and Öva mer. The words,
   and how an answer is judged, are in flashcards-words.js; the look is
   Winnetkakort's (winnetkakort.css), and so is the routine.

   This file holds what is kept, the voices, what there is to choose from and
   the first view: how the week has gone, the settings, the themes, the
   search, who practises. The other views have files of their own, and get
   what they need of this one in the object `page` below:

     flashcards-round.js   practising, and the summary after a round
     flashcards-study.js   looking at the words first
     flashcards-quiz.js    a test: all the words on one sheet
     flashcards-lists.js   lists of one's own: written, photographed, shared
     flashcards-print.js   cards, a list and a test on paper

   A word is due again later, by Leitner's boxes (flashcards-words.js). Those
   are the cards in "Dags att repetera".

   Progress, settings and the pupil's own lists are kept in localStorage
   under 'flashcards.v1' (flashcards-store.js). They leave the browser when
   the pupil shares a list, which puts the list - and only the list - in a
   link, or saves everything to a file; and they go to the family's other
   devices when somebody has chosen that (flashcards-family.js).
   ========================================================================== */

const FC = (() => {
  'use strict';

  const W = FC_WORDS;
  const STORE = FC_STORE;
  const $ = id => document.getElementById(id);
  const esc = kvotEscapeHtml;
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── Storage ─────────────────────────────────────────────────────────── */

  const FULL_KEY = 'flashcards.full';

  let store = null;
  let saveWarned = false;
  let unsaved = false; // the last save failed: this tab knows more than the browser
  let kept = '';       // what the browser holds, as this tab last read or wrote it

  function loadStore() {
    let raw = null;
    try {
      kept = localStorage.getItem(STORE.KEY) || '';
      if (kept) raw = JSON.parse(kept);
    } catch (e) {
      ignoreFailure('flashcards: read progress', e);
    }
    return STORE.clean(raw);
  }

  /* `own`: only something of this device's own is another now, such as a list that is being written. The family is not told
     of that: a list that is saved would have to wait then, up to half a minute, for what is sent twice a minute at the most. */
  function saveStore(own = false) {
    const text = JSON.stringify(store);
    try {
      localStorage.setItem(STORE.KEY, text);
      kept = text;
      unsaved = false;
    } catch (e) {
      unsaved = true;
      ignoreFailure('flashcards: save progress', e);
      if (!saveWarned) {
        saveWarned = true;
        notifyUser('Framstegen kan inte sparas i den här webbläsaren. De finns kvar tills du stänger sidan.');
      }
    }
    if (!own && typeof KVOT_FAMILY !== 'undefined') KVOT_FAMILY.changed('flashcards');
  }

  /* The page may be open in two tabs: a link with a list opens one more. What
     the other tab has saved is taken over here, or the next answer in this one
     would put back what was there before it. Who practises is each tab's own,
     and in the middle of a round nobody is taken away. */
  function readAgain() {
    if (unsaved) return;
    let text = '', raw = null;
    try {
      text = localStorage.getItem(STORE.KEY) || '';
      if (text && text !== kept) raw = JSON.parse(text);
    } catch (e) {
      ignoreFailure('flashcards: read progress again', e);
    }
    if (!raw) return; // nothing new, or nothing that can be read: what is known here is better
    kept = text;
    const who = store.current, mine = profile();
    store = STORE.clean(raw);
    if (view !== 'home' && !store.profiles[who]) store.profiles[who] = mine;
    if (store.profiles[who]) store.current = who;
    another(who);
    tellNews();
  }

  /* The store is another one from here on: those that hold a piece of it are told, and the first view is drawn anew. If
     `who` has been taken away, a name that is being written for them is not to become that of whoever comes in their place. */
  function another(who) {
    if (store.current !== who) {
      selected.clear();
      showField('fc-rename', 'fc-rename-btn', false);
    }
    const { open, tests = [] } = profile();
    FC_LISTS.storeChanged();
    FC_QUIZ.openChanged(open, tests);
    FC_ROUND.openChanged(open);
    if (view === 'home') { redraw(); syncSound(); }
  }

  /** The store as it is now, if another tab has written it a moment ago too: for whoever cannot wait to be told of that. */
  const latest = () => { readAgain(); return store; };

  const profile = () => store.profiles[store.current];
  const settings = () => profile().settings;
  const lang = () => settings().lang;
  const langName = l => W.LANGS[l || lang()].name;

  /* The day in Sweden, not in Greenwich: a word practised at half past
     midnight belongs to the new day. */
  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /* ── Progress per card ───────────────────────────────────────────────── */

  const statOf = key => profile().facts[key];
  const statusOf = key => W.statusOf(statOf(key));
  const putStat = (key, stat) => { profile().facts[key] = stat; };

  /* A card has been answered: into its box, and into the day's count. */
  function record(key, kan) {
    putStat(key, W.nextStat(statOf(key), kan, today()));
    STORE.countDay(profile(), today());
  }

  /** The round or the test to go on with, or null; saved with all the rest. */
  function keepOpen(open) {
    profile().open = open && { ...open, lang: lang(), day: today() };
    saveStore();
  }

  /** A test has been marked, and is not to be gone on with on another device either. `kept`: it is what was left to go on with. */
  function testDone(begun, kept) {
    STORE.countTest(profile(), begun);
    if (kept) keepOpen(null); else saveStore();
  }

  /* ── Speech ──────────────────────────────────────────────────────────── */

  /* The browser's own voices. A word is only read out by a voice that
     speaks its language: Spanish read by an English voice teaches the wrong
     sounds, so without one there is no loudspeaker button at all. Which of
     several reads is up to flashcards-voices.js, unless somebody has chosen. */
  const speech = {
    supported: typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined',
    rate: 0.85, slowRate: 0.55, last: '', at: 0, slow: false,
  };
  const voices = () => (speech.supported ? speechSynthesis.getVoices() || [] : []);
  const VOICE_SETTING = { en: 'voiceEn', es: 'voiceEs' };
  const VOICE_TEST = { en: 'Hello! How are you?', es: '¡Hola! ¿Qué tal?' };
  const wantedVoices = l => (l === 'sv' ? ['sv-SE', 'sv'] : W.LANGS[l].speech);
  const voiceFor = l => FC_VOICES.pick(voices(), wantedVoices(l), l === 'sv' ? '' : settings()[VOICE_SETTING[l]]);
  const canSpeak = l => !!voiceFor(l);

  /** Read a text out. Resolves when it has been read, or could not be. */
  function speak(text, l, rate) {
    const voice = voiceFor(l);
    if (!voice || !text) return Promise.resolve(false);
    return new Promise((done) => {
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(String(text).replace(/…/g, ''));
        u.voice = voice;
        u.lang = voice.lang;
        u.rate = rate || speech.rate;
        u.onend = () => done(true);
        u.onerror = () => done(false);
        speechSynthesis.speak(u);
      } catch (e) {
        ignoreFailure('flashcards: speak', e);
        done(false);
      }
    });
  }

  const say = (text, l) => { speak(text, l); };

  /* From a loudspeaker that was pressed: pressed again for the same word
     soon after, it reads slowly, and once more as usual. */
  function sayPressed(text, l) {
    const now = Date.now();
    const again = speech.last === `${l}:${text}` && now - speech.at < 8000;
    speech.slow = again && !speech.slow;
    speech.last = `${l}:${text}`;
    speech.at = now;
    speak(text, l, speech.slow ? speech.slowRate : speech.rate);
  }

  function hush() {
    if (speech.supported) speechSynthesis.cancel();
  }

  /* Listening needs a voice; without one the page types instead. */
  const effectiveMode = () => (settings().mode === 'lyssna' && !canSpeak(lang()) ? 'skriv' : settings().mode);

  /* ── Themes, lists and the pile of words due again ───────────────────── */

  const REPEAT = 'repetera';
  const topicCache = new Map();

  function listTopic(l) {
    return { id: l.id, title: l.name, list: true, words: l.words, lang: l.lang };
  }

  function builtinTopics() {
    const key = `topics:${lang()}`;
    if (!topicCache.has(key)) {
      const map = new Map();
      for (const g of W.topicsFor(lang())) for (const t of g.topics) map.set(t.id, { ...t, group: g.id, color: g.color });
      topicCache.set(key, map);
    }
    return topicCache.get(key);
  }

  /* The newest first: it is this week's glosor that are to be practised. */
  const ownLists = () => store.lists.filter(l => l.lang === lang()).reverse();

  /* Every word of a language that the page knows, to look an answer up in;
     made again when the lists have changed. */
  const books = new Map();
  function bookOf(l) {
    const lists = store.lists.filter(x => x.lang === l);
    const sign = JSON.stringify(lists.map(x => x.words));
    if (!books.has(l) || books.get(l).sign !== sign) {
      books.set(l, { sign, book: W.wordbook([...W.topicsFor(l).flatMap(g => g.topics), ...lists.map(listTopic)], l) });
    }
    return books.get(l).book;
  }

  const judgeOpts = () => ({ accents: settings().accents, article: settings().article });
  const judge = (c, typed, opts) => W.judge(c, typed, { ...judgeOpts(), book: bookOf(c.lang), ...opts });

  function topicById(id) {
    if (id === REPEAT) return { id: REPEAT, title: 'Dags att repetera', color: 'accent' };
    const l = store.lists.find(x => x.id === id && x.lang === lang());
    if (l) return { ...listTopic(l), color: 'teal' };
    return builtinTopics().get(id) || null;
  }

  /* Cards of one theme one way round, made once per language and direction;
     of a list, once more when its words have changed. */
  function cardsOf(topic, dir) {
    const key = `${lang()}:${topic.id}:${topic.kind ? 'x' : dir}`, sign = topic.list ? JSON.stringify(topic.words) : '';
    if (!topicCache.has(key) || topicCache.get(key).sign !== sign) topicCache.set(key, { sign, cards: W.cardsFor(topic, lang(), dir) });
    return topicCache.get(key).cards;
  }

  /* Both ways round, or the one way that grammar has. */
  const allWays = topic => (topic.kind ? [cardsOf(topic, 'till')] : [cardsOf(topic, 'till'), cardsOf(topic, 'fran')]);
  const everyTopic = () => [...ownLists().map(listTopic), ...builtinTopics().values()];

  /** The cards of the page that ask as this one does, to take wrong answers from. */
  const allCards = c => (c.kind !== 'word' ? [] : everyTopic().filter(t => !t.kind).flatMap(t => cardsOf(t, c.dir)));

  function findCard(key, topicId) {
    const t = topicById(topicId);
    if (!t || t.id === REPEAT) return null;
    for (const cards of allWays(t)) {
      const c = cards.find(x => x.key === key);
      if (c) return c;
    }
    return null;
  }

  const RANK = { none: 0, ova: 1, nara: 2, kan: 3 };

  /* Mixed directions: each word once, the way round it is weaker in. */
  function mixed(topic) {
    const [till, fran] = allWays(topic);
    return till.map((c, i) => {
      const a = RANK[statusOf(c.key)], b = RANK[statusOf(fran[i].key)];
      if (a !== b) return a < b ? c : fran[i];
      return Math.random() < 0.5 ? c : fran[i];
    });
  }

  function cardsForTopic(topic) {
    if (topic.kind) return cardsOf(topic, 'till');
    const dir = settings().dir;
    return dir === 'blandat' ? mixed(topic) : cardsOf(topic, dir);
  }

  /* Every card of this language, each once. */
  function everyCard() {
    const seen = new Set(), out = [];
    for (const t of everyTopic()) for (const cards of allWays(t)) for (const c of cards) {
      if (!seen.has(c.key)) { seen.add(c.key); out.push(c); }
    }
    return out;
  }

  /* Those the pupil has met, and that their box says are due today - both
     ways round, whatever the direction setting. */
  function dueCards() {
    const day = today();
    return everyCard().filter(c => W.isDue(statOf(c.key), day));
  }

  function cardsForSelection(id) {
    if (id === REPEAT) return dueCards();
    const t = topicById(id);
    return t ? cardsForTopic(t) : [];
  }

  /* How a theme stands, the way the direction setting asks it. */
  function topicCounts(topic) {
    let kan = 0, nara = 0;
    if (topic.kind || settings().dir !== 'blandat') {
      const cards = cardsForTopic(topic);
      for (const c of cards) { const st = statusOf(c.key); if (st === 'kan') kan++; else if (st === 'nara') nara++; }
      return { n: cards.length, kan, nara };
    }
    const [till, fran] = allWays(topic);
    till.forEach((c, i) => {
      const a = statusOf(c.key), b = statusOf(fran[i].key);
      if (a === 'kan' && b === 'kan') kan++;
      else if ([a, b].some(s => s === 'kan' || s === 'nara')) nara++;
    });
    return { n: till.length, kan, nara };
  }

  /* ── What is chosen ──────────────────────────────────────────────────── */

  const selected = new Set();

  function selectedIds() {
    const order = [REPEAT, ...ownLists().map(l => l.id), ...builtinTopics().keys()];
    return order.filter(id => selected.has(id));
  }

  function selectedCards(ids) {
    const seen = new Set(), out = [];
    for (const id of ids) for (const c of cardsForSelection(id)) if (!seen.has(c.key)) { seen.add(c.key); out.push(c); }
    return out;
  }

  const PRIORITY = { ova: 0, none: 1, nara: 2, kan: 3 };

  /* A pile larger than a round starts with what needs practice most; the
     shuffle first keeps equals in a different order every time. */
  function chooseCards(cards, most) {
    if (!most || cards.length <= most) return shuffle(cards.slice());
    const ranked = shuffle(cards.slice()).sort((x, y) => PRIORITY[statusOf(x.key)] - PRIORITY[statusOf(y.key)]);
    return shuffle(ranked.slice(0, most));
  }

  /** What a round is called; '' when nothing of what it was about is there any more. */
  function roundTitle(ids) {
    const names = ids.map(id => (topicById(id) || { title: '' }).title).filter(Boolean);
    return names.length < 3 ? names.join(' och ') : `${names.length} teman`;
  }

  /* ── Small helpers ───────────────────────────────────────────────────── */

  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const pct = (n, of) => (of ? Math.round((1000 * n) / of) / 10 : 0);
  const unit = topic => (topic.kind === 'forms' ? 'verb' : topic.kind === 'konj' && !topic.plurals ? 'former' : 'ord');

  const DIR_LABEL = { till: l => `Svenska → ${langName(l)}`, fran: l => `${W.LANGS[l || lang()].Name} → svenska`, blandat: () => 'Blandat' };
  const MODE_LABEL = { skriv: 'Skriv ordet', bygg: 'Bygg ordet', valj: 'Välj bland fyra', vand: 'Vänd kortet', lyssna: 'Lyssna och skriv' };

  /* A word's picture: an emoji, or a colour for the theme Färger. Only when
     pictures are on, unless asked for anyway (the hint shows it). */
  function picHtml(pic, always) {
    if (!pic || (!always && !settings().pics)) return '';
    if (/^#[0-9a-f]{6}$/i.test(pic)) return `<span class="fc-swatch" style="--fc-swatch:${pic}"></span>`;
    return `<span class="fc-emoji">${esc(pic)}</span>`;
  }

  /* A long word or phrase gets a smaller size on the card. */
  const lengthClass = text => (text.length > 26 ? 'xl' : text.length > 14 ? 'l' : '');

  /** A text with the letters that differ marked: runs of [text, ok] from FC_WORDS.compare. */
  const marksHtml = runs => runs.map(([text, ok]) => (ok ? esc(text) : `<mark class="fc-off">${esc(text)}</mark>`)).join('');

  /** A card as one line of text: "hund → dog", "go → went – gone". */
  function cardLine(c) {
    if (c.kind === 'forms') return `${c.base} → ${c.answer}`;
    if (c.kind === 'genus') return c.say;
    if (c.kind === 'konj') return `${c.front.text}: ${c.say}`;
    return `${c.front.text} → ${c.answer}`;
  }

  /* Not ¿ or ¡: punctuation never counts, and ¡ looks like an i. */
  const ACCENTS = ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü'];

  /** The Spanish letters as buttons, for a keyboard without them. */
  function accentBar(box, action, on) {
    box.hidden = !on;
    if (!on || box.childElementCount) return;
    box.innerHTML = ACCENTS.map(a => `<button type="button" data-char="${a}" data-on-click="${action}" aria-label="${a}">${a}</button>`).join('');
    /* A key must not take the focus from the answer: the phone's keyboard would close. */
    box.addEventListener('pointerdown', e => e.preventDefault());
  }

  const tileOf = id => document.querySelector(`#fc-home .wk-tile[data-set="${CSS.escape(id)}"]`);

  /* Where the keyboard goes on when the button that was pressed is there no
     more: to this, or if that is not there either to the top of the view. */
  function focusOn(el) {
    (el && el.getClientRects().length && !el.disabled ? el : $('fc-home')).focus({ preventScroll: true });
  }

  /* A button that does something for good asks for a second press. */
  function armed(button, text) {
    if (button.dataset.armed === '1') return true;
    button.dataset.before = button.textContent;
    button.dataset.armed = '1';
    button.textContent = text;
    button.classList.add('wk-btn-armed');
    clearTimeout(button._disarm);
    button._disarm = setTimeout(() => disarm(button, button.dataset.before), 5000);
    return false;
  }

  function disarm(button, text) {
    clearTimeout(button._disarm);
    button.dataset.armed = '';
    button.textContent = text;
    button.classList.remove('wk-btn-armed');
  }

  /* ── One press is one press ──────────────────────────────────────────── */

  /* The second tap of a double tap is not meant for what has come up under the
     finger since the first: the first card, already turned; the languages,
     where "← Avsluta" was; "Tryck igen för att ta bort". What was there
     already, and says what it said, can be pressed as fast as one likes: the
     loudspeaker again, or the letter beside the one that was just put down. */
  const NEAR = 24, AROUND = [-22, -11, 0, 11, 22].flatMap(x => [-22, -11, 0, 11, 22].map(y => [x, y]));  // px
  let pressed = null;

  /* What the button, or whatever else can be pressed here, says. */
  function says(target) {
    let el = target && target.closest('button, a, summary, label, select, input, textarea');
    if (el && el.labels && el.labels.length) el = el.labels[0];  // a press on a label is one on its box too
    return el && [el.textContent, el.getAttribute('aria-pressed'), el.getAttribute('aria-expanded'), el.parentElement.open].join();
  }

  function onceOnly(e) {
    if (!e.detail) return;  // made by a key, or by a script
    const it = says(e.target);
    if (pressed && e.timeStamp - pressed.at < 500 && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < NEAR && !pressed.there.includes(it)) {
      e.preventDefault();
      e.stopPropagation();
    } else if (e.type === 'click') {
      const there = AROUND.map(([x, y]) => says(document.elementFromPoint(e.clientX + x, e.clientY + y))).filter(Boolean);
      pressed = it && { at: e.timeStamp, x: e.clientX, y: e.clientY, there: [it, ...there] };
    }
  }

  /* Nor does an Enter that is held down answer "Tryck igen" by itself. */
  function heldKey(e) {
    if (e.repeat && e.key === 'Enter' && e.target.closest('button, a, summary')) e.preventDefault();
  }

  /* ── Views ───────────────────────────────────────────────────────────── */

  const VIEWS = ['home', 'study', 'quiz', 'practice', 'summary'];
  let view = '';

  const scrollToTop = () => { $('fc-scroll').scrollTop = 0; };
  const inside = () => !!(history.state && history.state.fc);

  function showView(name) {
    const from = view;
    if (from === 'study' && name !== 'study') FC_STUDY.stop();
    if (from === 'quiz' && name !== 'quiz') FC_QUIZ.leave();
    if (name !== 'practice' && name !== 'summary') FC_ROUND.leave();
    view = name;
    for (const v of VIEWS) $(`fc-${v}`).hidden = v !== name;
    scrollToTop();
    if (name === 'home') renderHome();
    /* The browser's Back, or a phone's, goes from a round to the start of the
       page and not away from the page. */
    if (name !== 'home' && !inside()) history.pushState({ fc: 1 }, '');
    if (name === 'home' && inside()) history.back();
    if (name === 'home' && from) $('fc-home').focus({ preventScroll: true });
    tellNews();
  }

  /* ── The first view: how it has gone ─────────────────────────────────── */

  const WEEKDAYS = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag'];
  const levelOf = n => (n >= 20 ? 3 : n >= 10 ? 2 : n ? 1 : 0);

  function renderToday() {
    const p = profile(), day = today();
    const known = Object.keys(p.facts).length > 0;
    $('fc-lead').hidden = known;
    $('fc-today').hidden = !known;
    if (!known) return;
    const days = STORE.lastDays(p, day);
    $('fc-week').innerHTML = days.map((d) => {
      const name = WEEKDAYS[new Date(`${d.day}T12:00:00Z`).getUTCDay()];
      const text = `${name}: ${d.n} kort`;
      return `<li class="fc-day" data-level="${levelOf(d.n)}"${d.day === day ? ' data-today' : ''} title="${text}"><span class="fc-day-dot"></span><span aria-hidden="true">${name[0].toUpperCase()}</span><span class="wk-visually-hidden">${text}</span></li>`;
    }).join('');
    const n = days[6].n, row = STORE.inARow(p, day);
    $('fc-today-text').textContent = `I dag: ${n ? count(n, 'kort', 'kort') : 'inget övat än'}${row > 1 ? ` · ${row} dagar i rad` : ''}`;
  }

  function renderOpen() {
    const { open } = profile();
    $('fc-open').hidden = !open;
    if (!open) return;
    const other = open.lang === lang() ? '' : ` (${langName(open.lang)})`;
    if (open.kind === 'test') {
      const written = open.typed.filter(Boolean).length;
      $('fc-open-text').textContent = `Du har ett förhör kvar, ${open.title}${other}: ${written} av ${open.cards.length} ord skrivna.`;
    } else {
      $('fc-open-text').textContent = `Du har ${open.cards.length - open.i} kort kvar i ${open.title}${other}.`;
    }
  }

  function resume() {
    const { open } = profile();
    if (!open) return;
    if (open.lang !== lang()) changeLang(open.lang);
    const started = open.kind === 'test' ? FC_QUIZ.resume(open, findCard) : FC_ROUND.resume(open);
    if (started) return;
    keepOpen(null);
    wordsGone();
  }

  /** To the first view, saying why. News of a list, which is said only once, takes its place. */
  function backHome(why) {
    notifyUser(why);
    if (view === 'home') renderHome(); else showView('home');
  }

  const wordsGone = () => backHome('Orden som var kvar finns inte längre.');

  /* ── The first view: what there is to choose ─────────────────────────── */

  /* A card from the pile, as the direction setting will ask it. */
  function example(topic) {
    const { dir } = settings();
    const cards = topic.id === REPEAT ? dueCards() : cardsOf(topic, dir === 'fran' ? dir : 'till');
    const c = cards[Math.min(cards.length - 1, 2)];
    if (!c) return '';
    if (c.kind === 'konj') return c.dir === 'plural' ? `${c.front.text} → ${c.answer}` : `${c.front.text}: ${c.person.split(' / ')[0]} → ${c.answer}`;
    return c.kind === 'word' && topic.id !== REPEAT && dir === 'blandat' ? `${c.front.text} ↔ ${c.answer}` : cardLine(c);
  }

  function tileHtml(topic) {
    const repeat = topic.id === REPEAT;
    const counts = repeat ? { n: dueCards().length, kan: 0, nara: 0 } : topicCounts(topic);
    const meta = [`${counts.n} ${unit(topic)}`, counts.kan ? `${counts.kan} kan` : ''].filter(Boolean).join(' · ');
    return `<button type="button" class="wk-tile" data-set="${esc(topic.id)}" aria-pressed="${selected.has(topic.id)}" data-on-click="fc:toggle">
        <span class="wk-tile-band" aria-hidden="true"></span>
        <span class="wk-tile-title">${esc(topic.title)}</span>
        <span class="wk-tile-eg">${esc(example(topic))}</span>
        <span class="wk-meter" aria-hidden="true"><span class="wk-meter-kan" style="width:${pct(counts.kan, counts.n)}%"></span><span class="wk-meter-nara" style="width:${pct(counts.nara, counts.n)}%"></span></span>
        <span class="wk-tile-meta">${esc(meta)}</span>
        <span class="wk-tile-tick" aria-hidden="true"></span>
      </button>`;
  }

  function groupHtml(g) {
    return `<section class="wk-group" style="--wk-c: var(--wk-${g.color})" aria-labelledby="fc-g-${g.id}">
        <div class="wk-group-head"><h2 id="fc-g-${g.id}">${esc(g.title)}</h2>${g.grade ? `<span class="wk-grade">${esc(g.grade)}</span>` : ''}</div>
        <p class="wk-group-desc">${esc(g.desc)}</p>
        <div class="wk-tiles">${g.topics.map(tileHtml).join('')}</div>
      </section>`;
  }

  /* A school year is forty lists: the newest are shown, and the rest when asked for. */
  const LISTS_SHOWN = 5;
  let everyList = false;

  function showEveryList() {
    const tiles = () => [...document.querySelectorAll('.fc-own .wk-tile')], were = tiles().map(el => el.dataset.set);
    everyList = true;
    renderGroups();
    focusOn(tiles().find(el => !were.includes(el.dataset.set)));
  }

  function ownHtml() {
    const lists = ownLists();
    const cut = !everyList && lists.length > LISTS_SHOWN + 1;
    const shown = cut ? lists.filter((l, i) => i < LISTS_SHOWN || selected.has(l.id)) : lists;
    return `<section class="wk-group fc-own" style="--wk-c: var(--wk-teal)" aria-labelledby="fc-g-own">
        <div class="wk-group-head"><h2 id="fc-g-own">Mina glosor</h2><span class="wk-grade">${esc(langName())}</span></div>
        <p class="wk-group-desc">${lists.length ? 'Dina egna listor, den nyaste först.' : 'Har du fått glosor i skolan? Skriv in dem här, eller fota pappret, så övar du på dem som på alla andra kort.'}</p>
        <div class="wk-tiles">${shown.map(l => tileHtml({ ...listTopic(l), color: 'teal' })).join('')}
          <button type="button" class="fc-newlist" data-on-click="fc:newList"><span aria-hidden="true">＋</span> Ny lista</button></div>
        ${cut ? `<button type="button" class="wk-btn wk-btn-quiet fc-alllists" data-on-click="fc:allLists">Visa alla ${lists.length} listor</button>` : ''}
        <div id="fc-list-rows"></div>
      </section>`;
  }

  let rowsOf = ''; // the lists that have a row, as they were when the rows were drawn; '' for none

  function renderListRows() {
    const lists = ownLists(), chosen = lists.filter(l => selected.has(l.id));
    rowsOf = chosen.length ? JSON.stringify(chosen) : '';
    $('fc-list-rows').innerHTML = lists.length ? FC_LISTS.rowsHtml(chosen) : '';
  }

  function renderOwn() {
    $('fc-groups-own').innerHTML = (dueCards().length ? groupHtml({
      id: 'repeat', title: 'Att repetera', color: 'accent', grade: '',
      desc: 'Ord som behöver övas i dag: de du inte kunde, och de du kunde för ett tag sedan.', topics: [topicById(REPEAT)],
    }) : '') + ownHtml();
  }

  function renderGroups() {
    if (!dueCards().length) selected.delete(REPEAT);
    for (const id of [...selected]) if (id !== REPEAT && !topicById(id)) selected.delete(id);
    renderOwn();
    $('fc-groups').innerHTML = W.topicsFor(lang())
      .map(g => groupHtml({ ...g, grade: g.grade[lang()], topics: g.topics.map(t => builtinTopics().get(t.id)) })).join('');
    renderListRows();
    renderFound();
  }

  function renderSelection() {
    const ids = selectedIds();
    const n = selectedCards(ids).length;
    const most = settings().count;
    let text;
    if (!ids.length) text = 'Välj ett eller flera teman att öva på.';
    else {
      const names = ids.map(id => topicById(id).title);
      text = `${names.length <= 3 ? names.join(', ') : `${names.length} teman`} · ${n} kort`;
      if (most && n > most) text += ` · ${most} åt gången`;
    }
    $('fc-selbar-text').textContent = text;
    $('fc-selbar-how').textContent = `${DIR_LABEL[settings().dir]()} · ${MODE_LABEL[effectiveMode()]}`;
    for (const id of ['fc-start', 'fc-print-btn', 'fc-study-btn', 'fc-quiz-btn']) $(id).disabled = !n;
    $('fc-clear').hidden = !ids.length;
  }

  let lastChosen = '';

  function toggleTopic(id) {
    if (selected.has(id)) selected.delete(id); else selected.add(id);
    lastChosen = id;
    const it = `#fc-home [data-set="${CSS.escape(id)}"]`;
    for (const el of document.querySelectorAll(it)) el.setAttribute('aria-pressed', String(selected.has(id)));
    /* An older list that a search has found has no tile until it is chosen. */
    if (!document.querySelector(`${it}.wk-tile`)) renderOwn();
    renderListRows();
    renderSelection();
  }

  function clearChosen() {
    selected.clear();
    renderGroups();
    renderSelection();
    focusOn(tileOf(lastChosen));
  }

  /** A list that was just saved or taken in: chosen, and in its language. */
  function showList(l) {
    if (l.lang !== lang()) setSetting('lang', l.lang);
    selected.add(l.id);
    renderHome();
    focusOn(tileOf(l.id));
  }

  /* ── Looking for a word ──────────────────────────────────────────────── */

  const MOST_FOUND = 30;
  let found = []; // the words listed, to be read out

  /* How well a text answers a search: the word itself, its beginning, the
     beginning of a later word, or anywhere in it. */
  function rankOf(text, query) {
    if (text === query) return 0;
    if (text.startsWith(query)) return 1;
    if (text.includes(` ${query}`)) return 2;
    return query.length > 2 && text.includes(query) ? 3 : 9;
  }

  /* What there is of a theme to look among: [{sv, x, texts, say}]. The rest
     of the grammar is found by the names of its themes. */
  function wordsOf(topic) {
    const plain = s => W.stripAccents(W.normalize(s));
    if (!topic.kind || topic.plurals) {
      return cardsOf(topic, 'till').map((c) => {
        const [svs, xs] = topic.plurals ? [c.sub, [c.front.text, ...c.accept]] : [c.word.sv, W.alternatives(c.word[c.lang])];
        const x = topic.plurals ? `${c.front.text}, ${c.answer}` : W.shown(c.word[c.lang]);
        return { sv: W.shown(svs), x, texts: [...W.alternatives(svs).map(W.normalize), ...xs.map(plain)], say: topic.plurals ? x : c.say };
      });
    }
    if (topic.kind !== 'forms') return [];
    return cardsOf(topic, 'till').map(c => ({ sv: c.sub, x: c.full, texts: [W.normalize(c.sub), c.base, ...c.past, ...c.part].map(plain), say: c.say }));
  }

  function renderFound() {
    const query = W.normalize($('fc-find').value);
    const bare = W.stripAccents(query);
    const tiles = [...$('fc-groups').querySelectorAll('.wk-tile')];
    const groups = [...$('fc-groups').querySelectorAll('.wk-group')];
    const list = $('fc-found');
    list.hidden = !query;
    if (!query) {
      for (const el of [...tiles, ...groups]) el.hidden = false;
      $('fc-found-sum').textContent = '';
      list.innerHTML = '';
      found = [];
      return;
    }
    const hits = new Map(), topics = new Set();
    everyTopic().forEach((t, at) => {
      if (rankOf(W.normalize(t.title), query) < 9) topics.add(t.id);
      for (const w of wordsOf(t)) {
        const rank = Math.min(...w.texts.map(s => Math.min(rankOf(s, query), rankOf(s, bare))));
        if (rank === 9) continue;
        topics.add(t.id);
        const key = `${w.sv}|${w.x}`;
        if (!hits.has(key) || rank < hits.get(key).rank) hits.set(key, { ...w, rank, at, topic: t });
      }
    });
    for (const el of tiles) el.hidden = !topics.has(el.dataset.set);
    for (const el of groups) el.hidden = !el.querySelector('.wk-tile:not([hidden])');
    const all = [...hits.values()].sort((a, b) => a.rank - b.rank || a.at - b.at);
    found = all.slice(0, MOST_FOUND);
    const speaks = canSpeak(lang());
    list.innerHTML = found.map((w, i) => `<li>
        <button type="button" class="fc-found-word" data-i="${i}" data-on-click="fc:foundSay"${speaks ? '' : ' disabled'}><span lang="sv">${esc(w.sv)}</span> <b lang="${lang()}">${esc(w.x)}</b>${speaks ? '<span class="fc-say" aria-hidden="true">🔊</span>' : ''}</button>
        <button type="button" class="fc-found-topic" data-set="${esc(w.topic.id)}" aria-pressed="${selected.has(w.topic.id)}" data-on-click="fc:toggle">${esc(w.topic.title)}</button>
      </li>`).join('');
    list.hidden = !found.length;
    const themes = tiles.filter(el => !el.hidden).length;
    $('fc-found-sum').textContent = all.length || themes
      ? [all.length ? `${count(all.length, 'ord', 'ord')}${all.length > found.length ? `, de ${found.length} första visas` : ''}` : '', themes ? count(themes, 'tema', 'teman') : ''].filter(Boolean).join(' · ')
      : `Inget ord och inget tema med ”${$('fc-find').value.trim()}”. Skriv in ordet i en egen lista under Mina glosor.`;
  }

  /* ── Settings and people ─────────────────────────────────────────────── */

  function renderLang() {
    for (const b of document.querySelectorAll('.fc-lang [data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang()));
    document.documentElement.dataset.fcLang = lang();
  }

  /* What there is to choose from in a box. The same as before is left alone: it may be open. */
  const optionsIn = new Map();
  function setOptions(select, html, value) {
    if (optionsIn.get(select) !== html) { optionsIn.set(select, html); select.innerHTML = html; }
    select.value = value;
  }

  function renderWho() {
    setOptions($('fc-who'), Object.entries(store.profiles).map(([id, p]) => `<option value="${esc(id)}">${esc(p.name)}</option>`).join(''), store.current);
    const name = profile().name;
    $('fc-rename-btn').textContent = `Byt namn på ${name}`;
    disarm($('fc-reset'), `Nollställ framstegen för ${name}`);
    disarm($('fc-remove'), `Ta bort ${name}`);
    $('fc-remove').hidden = Object.keys(store.profiles).length < 2;
  }

  function renderVoices() {
    const l = lang();
    const list = FC_VOICES.choices(voices(), wantedVoices(l));
    $('fc-voice-row').hidden = list.length < 2;
    const wanted = settings()[VOICE_SETTING[l]];
    const picked = list.some(v => v.id === wanted) ? wanted : '';
    setOptions($('fc-voice'), `<option value="">Den bästa: ${esc(list.length ? list[0].label : '')}</option>`
      + list.map(v => `<option value="${esc(v.id)}">${esc(v.label)}</option>`).join(''), picked);
  }

  function renderSettings() {
    const st = settings();
    for (const input of document.querySelectorAll('#fc-settings input[name]')) {
      if (input.type === 'checkbox') input.checked = !!st[input.name];
      else input.checked = String(st[input.name]) === input.value;
    }
    for (const span of document.querySelectorAll('[data-dir-label]')) span.textContent = DIR_LABEL[span.dataset.dirLabel]();
    for (const span of document.querySelectorAll('[data-lang-name]')) span.textContent = langName();
    const speakable = canSpeak(lang());
    document.querySelector('#fc-settings input[name=mode][value=lyssna]').disabled = !speakable;
    document.querySelector('#fc-settings input[name=speak]').disabled = !speakable;
    $('fc-speech-help').hidden = speakable;
    renderVoices();
    const summary = [DIR_LABEL[st.dir](), MODE_LABEL[effectiveMode()], st.count ? `${st.count} kort per omgång` : 'hela högen'];
    if (st.look !== CARD_LOOKS.DEFAULT) summary.push(CARD_LOOKS.label(st.look));
    $('fc-settings-sum').textContent = summary.join(' · ');
    /* The picker is made once and then only marked, so the tile just pressed
       keeps the focus; the page is in this person's look. */
    const picker = $('fc-looks');
    if (!picker.childElementCount) picker.innerHTML = CARD_LOOKS.pickerHtml(st.look, 'fc:look', 'hund');
    else CARD_LOOKS.markPicked(picker, st.look);
    CARD_LOOKS.apply(st.look);
  }

  function setSetting(name, value) {
    if (!STORE.allowed(name, value)) return;
    settings()[name] = value;
    saveStore();
  }

  function onSetting(e, el) {
    const { name } = el;
    if (!(name in STORE.DEFAULTS)) return;
    if (name === 'sound') { setSound(el.checked); return; }
    const value = el.type === 'checkbox' ? el.checked : typeof STORE.DEFAULTS[name] === 'number' ? Number(el.value) : el.value;
    setSetting(name, value);
    renderHome();
  }

  function changeLang(l) {
    if (l === lang() || !W.LANGS[l]) return;
    setSetting('lang', l);
    selected.clear();
    everyList = false;
    $('fc-find').value = '';
    FC_LISTS.langChanged();
    renderHome();
  }

  function changePerson(id) {
    if (!store.profiles[id]) return;
    store.current = id;
    saveStore();
    selected.clear();
    showField('fc-rename', 'fc-rename-btn', false);
    renderHome();
    syncSound();
  }

  /* A name is asked for where its button is: the field takes the button's place. */
  function showField(box, button, on, value = '') {
    $(box).hidden = !on;
    $(button).hidden = on;
    if (!on) return;
    const input = $(box).querySelector('input');
    input.value = value;
    input.focus();
    input.select();
  }

  function nameKey(e, done, cancel) {
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    if (e.key === 'Enter') done(); else cancel();
  }

  const cancelPerson = () => { showField('fc-newperson', 'fc-newperson-btn', false); $('fc-newperson-btn').focus(); };
  const cancelRename = () => { showField('fc-rename', 'fc-rename-btn', false); $('fc-rename-btn').focus(); };

  function addPerson() {
    const name = STORE.cleanName($('fc-newwho').value);
    if (!name) { $('fc-newwho').focus(); return; }
    const id = STORE.nextProfileId(store);
    store.profiles[id] = STORE.newProfile(name);
    showField('fc-newperson', 'fc-newperson-btn', false);
    changePerson(id);
    $('fc-who').focus();
  }

  function renamePerson() {
    if ($('fc-rename').hidden) return; // the press by which it was found that they have been taken away
    const name = STORE.cleanName($('fc-called').value);
    if (!name) { $('fc-called').focus(); return; }
    profile().name = name;
    saveStore();
    cancelRename();
    renderWho();
  }

  function resetPerson() {
    const p = profile();
    Object.assign(p, { facts: Object.create(null), days: Object.create(null), open: null });
    saveStore();
    renderHome();
    notifyUser(`Framstegen för ${p.name} är raderade${everywhere()}.`, { tone: 'success' });
  }

  function removePerson() {
    const p = profile();
    if (Object.keys(store.profiles).length < 2) return;
    delete store.profiles[store.current];
    changePerson(Object.keys(store.profiles)[0]);
    focusOn($('fc-remove').hidden ? $('fc-who') : $('fc-remove'));
    notifyUser(`${p.name} är borttagen${everywhere()}.`, { tone: 'success' });
  }

  function renderProgress() {
    let kan = 0, nara = 0;
    const weak = [];
    for (const c of everyCard()) {
      const st = statusOf(c.key);
      if (st === 'kan') kan++;
      else if (st === 'nara') nara++;
      else if (st === 'ova') weak.push(c);
    }
    const due = dueCards().length;
    $('fc-progress-sum').textContent = kan + nara + weak.length
      ? `På ${langName()} kan du ${kan} kort, ${nara} är på gång och ${weak.length} behöver du öva mer på.${due ? ` I dag är det dags att repetera ${due}.` : ''}`
      : `Du har inte övat på några ord på ${langName()} än.`;
    const shown = weak.slice(0, 40);
    $('fc-progress-list').innerHTML = weak.length
      ? `<p class="wk-help">Att öva mer på:</p><ul class="wk-chips">${shown.map(c => `<li class="wk-chip">${esc(cardLine(c))}</li>`).join('')}</ul>${weak.length > shown.length ? `<p class="wk-help">… och ${weak.length - shown.length} till.</p>` : ''}`
      : '';
  }

  let drawnDay = ''; // the day the first view was drawn for

  function renderHome() {
    drawnDay = today();
    renderLang();
    renderWho();
    renderSettings();
    renderToday();
    renderOpen();
    renderGroups();
    renderSelection();
    renderProgress();
  }

  /* Left open over night, the page is at another day in the morning: other
     words are due, and nothing has been practised yet. */
  function newDay() {
    if (view === 'home' && drawnDay !== today()) renderHome();
  }

  /* ── When the family's other devices have done something ─────────────── */

  /* The same tile or button, when the view has been drawn anew. */
  function sameAs(el) {
    if (el.isConnected) return el;
    const says = x => JSON.stringify([x.className, { ...x.dataset }]);
    return [...$('fc-home').querySelectorAll(el.tagName)].find(x => says(x) === says(el));
  }

  const LANDMARKS = '#fc-settings[open] fieldset, #fc-settings[open] .fc-copy, .wk-tile, .fc-lists .wk-btn, .fc-editor .fc-field, .fc-find, .fc-progress, .wk-about';

  /* The first view drawn anew before the eyes of somebody who has not asked for
     it. What is looked at stays where it is, though there may be more above it,
     and so do the keyboard's place and a QR code that a phone is held up to. */
  function redraw() {
    const scroll = $('fc-scroll'), box = scroll.getBoundingClientRect(), focus = document.activeElement;
    const inSight = (el) => { const r = el.getBoundingClientRect(); return el.getClientRects().length > 0 && r.bottom > box.top + 40 && r.top < box.bottom; };
    const eye = scroll.scrollTop > 0 && [focus, ...$('fc-home').querySelectorAll(LANDMARKS)].find(el => el.matches('#fc-home *') && inSight(el));
    const top = eye && eye.getBoundingClientRect().top;
    const rows = $('fc-list-rows'), was = rowsOf;
    renderHome();
    if (rowsOf && rowsOf === was) $('fc-list-rows').replaceWith(rows);
    const now = eye && sameAs(eye);
    if (now) scroll.scrollTop += now.getBoundingClientRect().top - top;
    const at = document.activeElement !== focus && sameAs(focus);
    if (at) at.focus({ preventScroll: true });
  }

  /**
   * Goes on with another store. In the middle of something only the store is
   * another, and nothing on the screen.
   *
   * @param {Object} next
   * @param {boolean} [back] - it is what was here on an earlier day, which somebody here has asked for
   */
  function take(next, back) {
    /* Whoever is practising has been taken away: that is left while the store is still theirs. */
    if (view !== 'home' && !next.profiles[store.current]) showView('home');
    const who = store.current, had = new Set(store.lists.map(l => l.id));
    const came = back ? [] : next.lists.map(l => l.id).filter(id => !had.has(id));
    store = next;
    if (came.length) store.news = [...(store.news || []), ...came];
    if (!tellNews()) saveStore(); // told before it is kept, or another tab would tell it too
    another(who);
  }

  const listed = names => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} och ${names[names.length - 1]}`);

  function newsText(lists) {
    const n = lists.length, away = lists.filter(l => l.lang !== lang()), names = some => listed(some.map(l => l.name));
    const text = W.ended(n > 3 ? `${n} nya listor från familjen` : `${n > 1 ? 'Nya listor' : 'Ny lista'} från familjen: ${names(lists)}`);
    if (!away.length) return text;
    const which = away.length === n ? (n > 1 ? 'De' : 'Den') : n > 3 ? (away.length > 1 ? `${away.length} av dem` : 'En av dem') : names(away);
    return `${text} ${which} finns under ${W.LANGS[away[0].lang].Name}.`;
  }

  /* Lists that have come from another device are told of once, when somebody is there to see it. */
  function tellNews() {
    if (!store.news || view !== 'home' || document.hidden || document.querySelector('dialog[open]')) return false;
    const lists = store.lists.filter(l => store.news.includes(l.id));
    delete store.news;
    saveStore();
    if (lists.length) {
      document.body.style.setProperty('--fc-below', `${$('fc-home').querySelector('.wk-top').getBoundingClientRect().bottom + 6}px`);
      notifyUser(newsText(lists), { tone: 'success' });
    }
    return true;
  }

  /** To end a question about removing something: that it goes for the family's other devices too, when it does. */
  const everywhere = () => (typeof KVOT_FAMILY !== 'undefined' && KVOT_FAMILY.on('flashcards') ? ' på familjens alla enheter' : '');

  let touched = 0;  // when somebody last did something here
  let held = false; // whether something is held down

  function watchHands() {
    for (const [what, down] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false], ['keydown'], ['input'], ['scroll']]) {
      document.addEventListener(what, () => { touched = Date.now(); if (down !== undefined) held = down; }, { capture: true, passive: true });
    }
  }

  /**
   * Whether somebody is in the middle of something that must not change, or be
   * drawn anew, under their hands. A list that is being written is so only
   * while it is written in: what was saved before it is not to wait for it, and
   * nothing here touches it. What is left for two minutes holds nothing up.
   */
  function busy() {
    const still = Math.abs(Date.now() - touched);
    return still < 1200 || (still < 120000 && (held || view === 'practice' || FC_QUIZ.going() || FC_STUDY.reading() || FC_PHOTO.state().reading
      || !!document.querySelector('.wk-btn-armed, #fc-printbox[open], #fc-copy-found:not([hidden]), #fc-newperson:not([hidden]), #fc-rename:not([hidden])')));
  }

  /* ── Everything in a file ────────────────────────────────────────────── */

  const dayText = day => new Date(`${day}T12:00:00Z`).toLocaleDateString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  let copy = null; // the file that was read, while it is being asked what to do with it

  function saveCopy() {
    const url = URL.createObjectURL(new Blob([STORE.backup(store, today())], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `glosor-${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  async function readCopy(file) {
    if (!file) return;
    try {
      copy = file.size > 2e7 ? null : STORE.readBackup(await file.text());
    } catch (e) {
      ignoreFailure('flashcards: read the file', e);
      copy = null;
    }
    $('fc-copy-found').hidden = !copy;
    if (!copy) { notifyUser('Det där är ingen fil som är sparad från Glosor.'); return; }
    const who = STORE.people(copy.store).map(p => `${p.name} (${p.words} ord)`).join(', ');
    $('fc-copy-text').textContent = `Filen${copy.saved ? ` är från den ${dayText(copy.saved)} och` : ''} har ${who}${copy.store.lists.length ? ` och ${count(copy.store.lists.length, 'egen lista', 'egna listor')}` : ''}.`;
    disarm($('fc-copy-replace'), 'Byt ut allt');
    $('fc-copy-found').querySelector('button').focus();
  }

  function closeCopy() {
    copy = null;
    $('fc-copy-found').hidden = true;
  }

  function takeCopy(all) {
    if (!copy) return;
    let text;
    if (all) {
      store = copy.store;
      text = `Allt är utbytt mot det som finns i filen.${everywhere() ? ' Det som finns på familjens andra enheter läggs till igen.' : ''}`;
    } else {
      const out = STORE.merge(store, copy.store);
      store = out.store;
      const news = [out.people ? count(out.people, 'person', 'personer') : '', out.lists ? count(out.lists, 'lista', 'listor') : ''].filter(Boolean).join(' och ');
      text = `Filen är inläst${news ? `: ${news} till` : ''}.${out.left ? ` ${count(out.left, 'lista', 'listor')} fick inte plats.` : ''}`;
    }
    saveStore();
    closeCopy();
    selected.clear();
    if (all && FC_LISTS.keepWriting()) text += FC_LISTS.STILL_THERE;
    if (!all && !FC_LISTS.dirty()) FC_LISTS.close();
    renderHome();
    syncSound();
    focusOn($('fc-copy-file'));
    notifyUser(text, { tone: 'success' });
  }

  /* ── The full window, and the phone's keyboard ───────────────────────── */

  function setFull(on) {
    document.documentElement.classList.toggle('wk-full', on);
    try { localStorage.setItem(FULL_KEY, on ? '1' : '0'); } catch (e) { ignoreFailure('flashcards: remember the full window', e); }
    fullState();
  }

  function fullState() {
    const on = document.documentElement.classList.contains('wk-full');
    for (const b of document.querySelectorAll('.wk-fullbtn')) {
      b.setAttribute('aria-pressed', String(on));
      b.title = on ? 'Visa sajtens sidhuvud och sidfot igen' : 'Helt fönster: sidan utan sajtens sidhuvud och sidfot';
    }
  }

  /* What the phone's keyboard leaves of the screen, for flashcards.css to fit
     the card into, so that the word and the answer stay in sight. An Android
     makes the page itself lower (interactive-widget=resizes-content), and a
     phone held upright may then be wider than it is high, which is not to be
     taken for a phone on its side. An iPhone lays the keyboard over the page,
     so the height that is seen has to be told (--fc-vh). Where little is left,
     on the smallest phones without a keyboard too, the practice view has
     layouts of its own (data-fc-low, data-fc-least), and while the keyboard is
     up (data-fc-keys) the bars give way too. That is settled when the height
     changes and not by where the focus is: a press on a button takes the focus
     from the field, and nothing may move under the finger. */
  const isField = e => !!e && /^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName);
  /* What is out of sight, or partly, is brought to the middle of what is seen. */
  function bring(el) {
    const { top } = el.getBoundingClientRect();
    el.scrollIntoView({ block: 'nearest' });
    if (el.getBoundingClientRect().top !== top) el.scrollIntoView({ block: 'center' });
  }

  function watchKeyboard() {
    /* Safari of late makes the page lower too when it is asked to, but with
       several tabs open an iPhone on its side has no page left at all then.
       With the keyboard over the page a line of it is still seen there, 41 px,
       though Safari says that nothing is. */
    if (CSS.supports('-webkit-touch-callout', 'none')) document.querySelector('meta[name="viewport"]').content = 'width=device-width, initial-scale=1';
    const LINE = 42;
    const vv = window.visualViewport, root = document.documentElement;
    if (!vv) return;
    const px = (name, n) => root.style.setProperty(name, `${Math.max(0, Math.round(n))}px`);
    const paper = window.matchMedia('print');
    const update = () => {
      /* On paper a view is as long as what is in it, and nothing hides the end of it. */
      if (paper.matches) return;
      /* Zoomed in with two fingers, less is seen and the page is as high as before. */
      const h = Math.max(LINE, Math.round(vv.height * vv.scale)), w = window.innerWidth;
      const over = h < window.innerHeight - 80, side = w > 1.7 * h;
      const whole = Math[side ? 'min' : 'max'](window.screen.width, window.screen.height);
      if (over) root.style.setProperty('--fc-vh', `${h}px`);
      else root.style.removeProperty('--fc-vh');
      const low = side ? h < (over ? 480 : 290) : w <= 680 && h < 540 && (w > h || h < 500 || h < 0.65 * whole);
      if (low) root.dataset.fcLow = !side ? 'upright' : h < 100 ? 'line' : 'side';
      else delete root.dataset.fcLow;
      root.toggleAttribute('data-fc-least', h < (side ? 290 : 330));
      root.toggleAttribute('data-fc-keys', low && h < 0.6 * whole && isField(document.activeElement));
      /* How much of what can be scrolled is out of sight, over what is seen
         and under it. */
      const { top, bottom } = $('fc-scroll').getBoundingClientRect();
      const from = vv.scale < 1.01 ? vv.pageTop - window.scrollY : 0;
      px('--fc-above', from - top);
      px('--fc-under', bottom - from - h);
      /* Safari moves the page up to show the field. In a round the field has
         its place in what is seen: the page goes back, or the caret is drawn
         beside the field. */
      if (view === 'practice' && vv.scale < 1.01 && (window.scrollY || vv.offsetTop)) window.scrollTo(0, 0);
    };
    /* The line that is written in stays in sight when the keyboard comes up or
       the phone is turned. Not when more is seen: one may have scrolled on. */
    let width = vv.width, height = vv.height;
    vv.addEventListener('resize', () => {
      update();
      const el = document.activeElement, less = vv.width !== width || vv.height < height;
      width = vv.width;
      height = vv.height;
      if (less && vv.scale < 1.01 && view !== 'practice' && el && el.matches('input')) bring(el);
    });
    vv.addEventListener('scroll', update);
    update();
  }

  /* On a phone the bar at the foot has room for two buttons: the others are
     behind the three dots. */
  function setMore(on) {
    $('fc-more-btn').setAttribute('aria-expanded', String(on));
    $('fc-more').dataset.open = String(on);
  }

  function watchMore() {
    const open = () => $('fc-more-btn').getAttribute('aria-expanded') === 'true';
    document.addEventListener('click', (e) => { if (open() && !e.target.closest('#fc-more-btn')) setMore(false); });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !open()) return;
      e.preventDefault();
      setMore(false);
      $('fc-more-btn').focus();
    });
  }

  /* ── Sound effects ───────────────────────────────────────────────────── */

  /* Winnetkakort's (winnetkakort-sound.js). On or off from a tap - the
     loudspeaker in either bar, or the setting - so the audio may start at
     once; switching on plays the chime, so the child hears what "on" sounds
     like. */
  function setSound(on) {
    setSetting('sound', !!on);
    WK_SOUND.setOn(on, true);
    soundState();
    renderSettings();
    if (on) WK_SOUND.play('right');
  }

  function soundState() {
    const on = !!settings().sound;
    for (const button of document.querySelectorAll('.wk-soundbtn')) {
      button.setAttribute('aria-pressed', String(on));
      button.title = on ? 'Ljudeffekterna är på – tryck för att stänga av dem' : 'Ljudeffekterna är av – tryck för att slå på dem';
    }
  }

  /* Each person has settings of their own, the sounds among them. */
  function syncSound() {
    WK_SOUND.setOn(settings().sound, true);
    soundState();
  }

  /* ── What the other files get of this one ────────────────────────────── */

  const page = {
    $, esc, LANGS: W.LANGS, reduceMotion, shuffle, lengthClass, picHtml, marksHtml, cardLine, accentBar, armed, disarm, focusOn, tileOf,
    store: () => store, latest, saveStore, settings, lang, langName, today, mode: effectiveMode,
    statOf, putStat, record, keepOpen, testDone, judge, judgeOpts,
    speak, say, sayPressed, hush, canSpeak, sound: (name, delay) => WK_SOUND.play(name, delay),
    topicById, cardsOf, allCards, findCard, selectedIds, selectedCards, chooseCards, roundTitle,
    showView, scrollToTop, renderHome, showList, backHome, wordsGone, everywhere,
    startRound: (ids, from) => FC_ROUND.start(ids, from),
    openEditor: (id, words) => FC_LISTS.open(id, words),
  };
  const PARTS = [FC_ROUND, FC_STUDY, FC_QUIZ, FC_LISTS, FC_PRINT];

  /* ── Actions ─────────────────────────────────────────────────────────── */

  const actions = {
    'fc:home': () => showView('home'),
    'fc:quit': () => showView('home'),
    'fc:start': () => FC_ROUND.start(selectedIds()),
    'fc:resume': () => resume(),
    'fc:dropOpen': () => { keepOpen(null); renderOpen(); $('fc-home').focus({ preventScroll: true }); },
    'fc:toggle': (e, el) => toggleTopic(el.dataset.set),
    'fc:clear': () => clearChosen(),
    'fc:allLists': () => showEveryList(),
    'fc:more': () => setMore($('fc-more-btn').getAttribute('aria-expanded') !== 'true'),
    'fc:openSettings': () => {
      const box = $('fc-settings');
      box.open = true;
      box.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' });
      box.querySelector('summary').focus({ preventScroll: true });
    },
    'fc:find': () => renderFound(),
    'fc:findKey': (e, el) => {
      if (e.key === 'Enter') { e.preventDefault(); el.blur(); }
      else if (e.key === 'Escape' && el.value) { e.preventDefault(); el.value = ''; renderFound(); }
    },
    'fc:foundSay': (e, el) => { const w = found[Number(el.dataset.i)]; if (w) sayPressed(w.say, lang()); },

    'fc:full': () => setFull(!document.documentElement.classList.contains('wk-full')),
    'fc:sound': () => setSound(!settings().sound),
    /* A look is each person's own, like their other settings. */
    'fc:look': (e, el) => {
      if (!CARD_LOOKS.valid(el.dataset.look)) return;
      setSetting('look', el.dataset.look);
      renderSettings();
    },
    'fc:setting': onSetting,
    'fc:voice': (e, el) => { setSetting(VOICE_SETTING[lang()], el.value); say(VOICE_TEST[lang()], lang()); },
    'fc:tryVoice': () => sayPressed(VOICE_TEST[lang()], lang()),
    'fc:lang': (e, el) => changeLang(el.dataset.lang),

    'fc:who': (e, el) => changePerson(el.value),
    'fc:newPerson': () => showField('fc-newperson', 'fc-newperson-btn', true),
    'fc:addPerson': () => addPerson(),
    'fc:cancelPerson': () => cancelPerson(),
    'fc:newNameKey': e => nameKey(e, addPerson, cancelPerson),
    'fc:renamePerson': () => showField('fc-rename', 'fc-rename-btn', true, profile().name),
    'fc:saveName': () => renamePerson(),
    'fc:cancelRename': () => cancelRename(),
    'fc:renameKey': e => nameKey(e, renamePerson, cancelRename),
    'fc:resetPerson': (e, el) => { if (armed(el, `Tryck igen för att radera allt för ${profile().name}${everywhere()}`)) resetPerson(); },
    'fc:removePerson': (e, el) => { if (armed(el, `Tryck igen för att ta bort ${profile().name}${everywhere()}`)) removePerson(); },

    'fc:saveCopy': () => saveCopy(),
    'fc:copyFile': (e, el) => { const file = el.files && el.files[0]; el.value = ''; return readCopy(file); },
    'fc:copyMerge': () => takeCopy(false),
    'fc:copyReplace': (e, el) => { if (armed(el, `Tryck igen: ${everywhere() ? 'det som bara finns här' : 'allt som finns här'} försvinner`)) takeCopy(true); },
    'fc:copyNo': () => { closeCopy(); focusOn($('fc-copy-file')); },
  };

  function init() {
    try {
      store = loadStore();
      for (const part of PARTS) part.init(page);
      registerActions(Object.assign({}, actions, ...PARTS.map(part => part.actions())));
      for (const type of ['mousedown', 'click']) window.addEventListener(type, onceOnly, true);
      window.addEventListener('keydown', heldKey, true);
      document.addEventListener('keydown', (e) => { if (view === 'practice') FC_ROUND.onKey(e); });
      /* The page never scrolls as a whole (winnetkakort.css pins it), but an
         iPhone can leave it shifted once its keyboard has closed: put it back
         when no field is being typed in any more. */
      document.addEventListener('focusout', () => setTimeout(() => {
        if (isField(document.activeElement)) return;
        document.documentElement.removeAttribute('data-fc-keys');
        window.scrollTo(0, 0);
      }, 100));
      if (speech.supported) speechSynthesis.addEventListener('voiceschanged', () => { if (view === 'home') { renderSettings(); renderSelection(); } });
      watchKeyboard();
      watchMore();
      watchHands();
      fullState();
      CARD_LOOKS.apply(settings().look);
      WK_SOUND.setOn(settings().sound, false);
      soundState();
      /* A browser lets the audio run only after a tap or a key: the first one
         starts it, if sounds are on, and later ones wake it after the browser
         has put it to sleep. */
      for (const type of ['pointerup', 'keydown']) document.addEventListener(type, () => WK_SOUND.unlock(), true);
      /* A tab that was asleep is told nothing, so it looks again when it is in front, and before anything is done here. */
      window.addEventListener('storage', readAgain);
      window.addEventListener('pageshow', readAgain);
      for (const type of ['visibilitychange', 'popstate', 'click', 'change', 'keydown']) window.addEventListener(type, readAgain, true);
      window.addEventListener('popstate', () => { if (!inside() && view !== 'home') showView('home'); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) { newDay(); tellNews(); } });
      document.addEventListener('close', tellNews, true);  // a dialog
      setInterval(newDay, 20000);
      showView('home');
      FC_LISTS.restoreDraft();
      FC_LISTS.readShared();
    } catch (e) {
      reportFailure('flashcards: init', e, { userMessage: 'Glosorna kunde inte starta.' });
    }
  }

  /* For the tests: the page's own view of its state, read-only. */
  const inspect = () => ({
    view, round: FC_ROUND.inspect(), study: FC_STUDY.inspect(), quiz: FC_QUIZ.inspect(), ...FC_LISTS.inspect(),
    selected: [...selected], due: dueCards().length,
    status: key => statusOf(key),
    stat: key => statOf(key) || null,
    store: JSON.parse(JSON.stringify(store)),
    sounds: WK_SOUND.log(),
    audio: WK_SOUND.state(),
  });

  return { init, inspect, store: () => store, latest, take, save: saveStore, busy, everywhere };
})();

/* ==========================================================================
   BLOCKMODELLEN - THE PAGE (blockmodellen.html)

   Explains the block model (the Singapore model method, as Swedish schools
   teach it) to a pupil of about twelve, and trains it, one step of the
   method at a time:

     1 read the whole problem            5 write in what is known
     2 who or what is it about           6 put the question mark
     3 draw the block or blocks          7 work it out
     4 read it again                     8 answer; is it reasonable?

   A problem is shown in one of six ways, the help fading as the pupil
   goes on:

     demo     a worked example: the page does each step and says why;
     fill     the blocks are drawn, the pupil does the rest (5 to 8);
     guided   the pupil does every step, the page checking each;
     solve    the answer first; the pupil may draw a model of their own
              beside it, and the page's steps, one by one, are help;
     mixed    which model fits, then as solve;
     test     the answer only, and no word on it until all are handed in.

   A run is a lesson, a practice or a test: its screens, one at a time. It
   is kept as it goes (store.open), and has an address, so that the
   browser's Back leaves it, and a page loaded again goes on with it.

   What the other files have: blockmodellen-problems.js the problems, -draw
   the drawing, -game what is kept between visits, -own the pupil's own
   models, -dom the small tools, -sheet the cheat sheet, -results how it is
   going, -board the board a model is drawn on, -rita the tab for models of
   one's own, -paper what is printed, -family what a family's devices share.
   This file is the page.
   ========================================================================== */

const BM = (() => {
  'use strict';

  const P = BM_PROBLEMS;
  const D = BM_DRAW;
  const G = BM_GAME;
  const O = BM_OWN;
  const S = BM_SHEET;
  const R = BM_RESULTS;
  const { h, rich, fracEl, mascot, starsEl, lineEl, workEl, answerEl, seg, setSeg, rowKeys, pad, sizedSvg, fitSoon, refit } = BM_DOM;
  const KEY = 'blockmodellen.v1';
  const CTX = { units: P.UNITS.map(u => ({ id: u.id, lessons: u.lessons.map(l => l.id) })) };
  const typeOf = id => P.TYPES.find(t => t.id === id);

  let store = G.blank();
  let dom = {};
  let view = 'home';
  let tab = 'path';
  let run = null;           // the lesson or practice under way
  let play = null;          // the problem on screen
  let rita = null;          // the tab for the pupil's own models
  let lastField = null;     // the number field written in last: the number keys write there
  let leaving = false;      // Back has been asked for by the page itself
  let speaking = null;      // what is being read aloud
  let printing = 0;         // when a button put something on the paper
  let clock = null;         // the tests' day
  let seedSeq = null;       // the tests' seeds
  let voice = null;         // a Swedish voice to read aloud with
  let voiceTest = null;     // the tests' stand-in for speechSynthesis
  let askFn = null;
  let lastFinish = null;
  let stageObserver = null;
  let goFn = null;          // what the footer's buttons do now
  let altFn = null;
  let hintFn = null;
  let touched = 0;          // when somebody last did something here
  let held = false;         // is something held down?
  let waiting = 0;          // what is to be shown when nobody is in the middle of something
  let another = false;      // the store is somebody else's now, and the screen does not know yet

  const today = () => clock || G.dayKey(new Date());
  const own = () => (store.settings.name ? { name: store.settings.name, pron: store.settings.pron } : null);

  const KIND_ICON = { learn: 'book', steps: 'steps', build: 'pencil', solve: 'target', mixed: 'mix' };
  const RIGHT = ['Rätt!', 'Snyggt!', 'Precis!', 'Ja, det stämmer!', 'Bra!'];
  const praise = () => RIGHT[Math.floor(Math.random() * RIGHT.length)];

  /* What a model is like, said in a hint and when a model is chosen. */
  const TYPE_HINT = {
    delhel: 'Något består av delar som tillsammans är en helhet.',
    jmf: 'Två saker jämförs: vem har mest, och hur mycket mer?',
    lika: 'Allt delas i lika stora delar, eller så läggs många lika stora delar ihop.',
    ggr: 'Någon har ett antal gånger så mycket som någon annan.',
    sumdiff: 'Två tal du inte vet: du vet hur mycket de är tillsammans och hur mycket de skiljer sig.',
    brak: 'Ett bråk av en helhet: nämnaren delar blocket i lika stora bitar.',
    rest: 'Först en del av helheten, sedan en del av det som är kvar.',
    fore: 'Något ändras: hur var det före, och hur är det efter?',
    forh: 'Ett förhållande, som 2 : 3, eller procent: bitar som jämförs.',
  };
  /* How to start drawing a kind, the first hint when answering. */
  const SOLVE_HINT = {
    delhel: 'Rita ett block för helheten och dela det i delarna. Vad vet du, helheten eller delarna?',
    jmf: 'Rita ett block för var och en, under varandra. Den som har mest får det längsta blocket.',
    lika: 'Rita ett block med lika stora bitar, en för varje.',
    ggr: 'Ge den som har minst 1 bit. Hur många lika stora bitar får den andra?',
    sumdiff: 'Rita den minsta som 1 bit och den största som 1 bit och skillnaden. Ta bort skillnaden från summan.',
    brak: 'Nämnaren säger hur många lika stora bitar blocket ska ha, täljaren hur många du markerar.',
    rest: 'Rita först helheten med det första bråket. Resten får ett eget block om det behövs.',
    fore: 'Rita ett block före och ett efter. Vad har ändrats?',
    forh: 'Förhållandet säger hur många lika stora bitar var och en ska ha.',
  };

  /* ── What is kept ─────────────────────────────────────────────────────── */

  /* Where the browser lets nothing be kept (it is turned off, or full), the
     page works as ever until it is closed, and says so. */
  const unkept = new Set();
  function keeps(key, ok) {
    if (ok) unkept.delete(key); else unkept.add(key);
    for (const e of document.querySelectorAll('.bm-unkept')) e.hidden = !unkept.size;
  }

  /* What the browser has under a key: the store here, and the models of the tab
     Rita. news() is what another tab has put there since it was read or written
     here, or null. */
  function stored(key) {
    let known = null;
    const now = () => { try { return localStorage.getItem(key); } catch (e) { keeps(key, false); return known; } };
    const read = () => { known = now(); try { return JSON.parse(known); } catch (e) { return null; } };
    return {
      read,
      news: () => (now() === known ? null : read()),
      write(x) {
        const text = JSON.stringify(x);
        try { localStorage.setItem(key, text); known = text; keeps(key, true); } catch (e) { keeps(key, false); }
        if (typeof KVOT_FAMILY !== 'undefined') KVOT_FAMILY.changed('blockmodellen');
      },
    };
  }
  const disk = stored(KEY);
  function load() { store = G.validate(disk.read()); }
  const save = () => disk.write(store);
  /* Before anything is changed: two tabs must not undo each other's work. It
     is false where another tab has said that somebody else practises here:
     what the one before was about to write is not to stand with theirs. */
  function reread() {
    const raw = disk.news();
    if (raw) {
      const next = G.validate(raw), other = strangers(store, next);
      store = next;
      redrawSoon(other);
    }
    return !another;
  }
  /* Whether two stores are two persons': a mark begins with whose it is. This
     tab's has none if it has not heard that there is a family: then the other
     is the same person's if it has all the days that are in this one. */
  function strangers(mine, now) {
    const [x, y] = [mine, now].map(s => String(s.mark || '').split('.')[0]);
    return !!y && (x ? x !== y : Object.keys(mine.days || {}).some(d => !(now.days[d] >= mine.days[d])));
  }

  function newSeed() {
    if (seedSeq !== null) {
      seedSeq = (Math.imul(seedSeq, 1103515245) + 12345) >>> 0;
      return seedSeq || 1;
    }
    try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] || 1; } catch (e) { return Math.floor(Math.random() * 4294967295) || 1; }
  }

  /* What step 2's blocks are, said: one, one each, or one before and one after. */
  function blocksSay(p) {
    if (p.blocks) return p.blocks;
    const tops = p.rows.filter(rw => !rw.under);
    if (tops.length < 2) return 'Vi ritar ett block.';
    if (p.who.length === 1 && tops.length === 2) return `Vi ritar ett block för ${tops[0].label.toLowerCase()} och ett för ${tops[1].label.toLowerCase()}.`;
    return 'Vi ritar ett block för var och en.';
  }

  /* ── Views ────────────────────────────────────────────────────────────── */

  function show(v) {
    view = v;
    dom.home.hidden = v !== 'home';
    dom.lesson.hidden = v !== 'lesson';
    dom.finish.hidden = v !== 'finish';
    document.documentElement.classList.toggle('bm-deep', v !== 'home');
    dom.content.scrollTop = 0;
  }

  function goHome(o) {
    const on = document.activeElement, had = on && (dom.lesson.contains(on) || dom.finish.contains(on));
    stopSpeech();
    run = null;
    play = null;
    show('home');
    renderHome();
    // what had the keyboard is gone with the lesson: it goes to the tab that is open
    if (had) dom.tabs.querySelector('[aria-selected="true"]').focus({ preventScroll: true });
    if (!o || !o.stay) leaveAddress();
    document.title = TITLE;
  }

  /* ── Addresses ────────────────────────────────────────────────────────── */

  /*
     #jmf-2                    a lesson
     #ova-jmf -blandat -kluriga, #prov    practice, and a test
     #trana #rita #fusklapp    the tabs (none: the lessons)
     #rita=...                 a model of somebody's own, in a link
     #flytta=...               what has been done on another device

     A run stands one step of the browser's history over the page it was
     begun from: Back leaves it as the cross does, and the cross takes that
     step back. What stands after the # is never sent anywhere.
  */
  const TITLE = 'Blockmodellen — kvot ab';
  const TABS = [
    { id: 'path', hash: '' }, { id: 'train', hash: 'trana' }, { id: 'own', hash: 'rita' }, { id: 'sheet', hash: 'fusklapp' },
  ];
  const PRACTICE = { mix: 'blandat', tricky: 'kluriga', missed: 'igen' };
  const tabHash = () => TABS.find(t => t.id === tab).hash;
  const runHash = r => (r.kind === 'lesson' ? r.id : r.kind === 'test' ? 'prov' : `ova-${PRACTICE[r.type] || r.type}`);
  const isOver = () => !!(history.state && history.state.bm === 'run');

  function setAddress(hash, how) {
    const url = hash ? `#${hash}` : `${location.pathname}${location.search}`;
    try {
      if (how === 'push') history.pushState({ bm: 'run' }, '', url);
      else history.replaceState({ bm: how === 'keep' && history.state ? history.state.bm : 'home' }, '', url);
    } catch (e) { /* a page opened from a file has no addresses of its own */ }
  }
  function enterAddress() { setAddress(runHash(run), isOver() ? 'keep' : 'push'); }
  function leaveAddress() {
    if (isOver()) { leaving = true; history.back(); } else setAddress(tabHash());
  }
  function onPop() {
    if (leaving) {
      leaving = false;
      // a run begun before the browser had taken the step back is put over the page again
      if (run) setAddress(runHash(run), 'push');
      else if (location.hash.slice(1) !== tabHash()) setAddress(tabHash());
      return;
    }
    closeDialogs();
    route();
  }
  /* The page the address names. */
  function route() {
    let hash = '';
    try { hash = decodeURIComponent(location.hash.slice(1)); } catch (e) { /* no address of this page's */ }
    const own1 = /^rita=(.+)$/.exec(hash), move = /^flytta=(.+)$/.exec(hash);
    if (own1) { takeModel(own1[1]); return; }
    if (move) { goHome({ stay: true }); setAddress(''); takeProgress(move[1]); return; }
    // A run that is opened by its address stands over the tab it belongs to,
    // so that Back has somewhere to go.
    const under = t => { tab = t; if (!isOver()) setAddress(tabHash()); };
    if (P.lessonById[hash]) { under('path'); startLesson(hash); return; }
    const m = /^(?:ova-(\w+)|prov)$/.exec(hash);
    if (m) {
      const type = !m[1] ? 'test' : Object.keys(PRACTICE).find(k => PRACTICE[k] === m[1]) || (typeOf(m[1]) ? m[1] : null);
      if (type) { under('train'); if (startPractice(type, { resume: true })) return; }
    }
    const t = TABS.find(x => x.hash && x.hash === hash);
    tab = t ? t.id : m && tab === 'train' ? 'train' : 'path';
    goHome({ stay: true });
    setAddress(tabHash());
  }

  /* ── Home ─────────────────────────────────────────────────────────────── */

  function renderStats() {
    const streak = G.streakNow(store, today());
    const starsN = G.totalStars(store);
    const set = (btn, icon, n, label, lit) => {
      btn.replaceChildren(h('span', { class: 'bm-stat-icon', icon }), h('b', { text: String(n) }), h('span', { class: 'bm-stat-label', text: label }));
      btn.classList.toggle('is-lit', lit);
      btn.setAttribute('aria-label', `${n} ${label}`);
      btn.title = `${n} ${label}`;
    };
    set(dom.statStreak, 'flame', streak, streak === 1 ? 'dag i rad' : 'dagar i rad', streak > 0);
    set(dom.statStars, 'star', starsN, starsN === 1 ? 'stjärna' : 'stjärnor', starsN > 0);
    set(dom.statSolved, 'check', store.solved, store.solved === 1 ? 'löst uppgift' : 'lösta uppgifter', store.solved > 0);
  }

  function renderHome() {
    renderStats();
    for (const b of dom.tabs.querySelectorAll('[role="tab"]')) {
      const on = b.getAttribute('data-tab') === tab;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    for (const t of TABS) dom[t.id].hidden = tab !== t.id;
    if (tab === 'path') renderPath();
    if (tab === 'train') renderTrain();
    if (tab === 'own') rita.show();
    if (tab === 'sheet') dom.sheet.replaceChildren(...S.full());
  }
  function openTab(t) {
    tab = t;
    renderHome();
    setAddress(tabHash());
    dom.content.scrollTop = 0;
  }

  /* What to do next: the first lesson not done after the one done last, so
     that a pupil who began with what the class is doing goes on from there;
     then those before it; those of harder problems when the others are done. */
  function nextLesson() {
    const left = l => !store.lessons[l.id];
    const at = P.LESSONS.findIndex(l => l.id === store.last);
    return P.LESSONS.find((l, i) => i > at && !l.hard && left(l))
      || P.LESSONS.find(l => !l.hard && left(l)) || P.LESSONS.find(left) || null;
  }
  const unitOf = l => P.UNITS.find(u => u.id === l.unit);
  /* Can the run that was left be gone on with, and has anything been done in it? */
  function openRun() {
    const o = store.open;
    return o && G.begun(o) && reviveRun(o) ? o : null;
  }

  function runTitle(r) {
    if (r.kind === 'lesson') { const l = P.lessonById[r.id]; return l ? `${unitOf(l).title}: ${l.title}` : ''; }
    if (r.kind === 'test') return 'Prov';
    return { mix: 'Blandade uppgifter', tricky: 'Kluriga uppgifter', missed: 'En gång till' }[r.type] || (typeOf(r.type) || { title: '' }).title;
  }
  /* "uppgift 2 av 5", or "sida 2 av 6" where the screens are not all problems. */
  function runPlace(r) {
    const probs = r.screens.filter(s => s.k === 'problem').length;
    const n = Math.min(r.i, r.screens.length - 1);
    const k = r.screens.slice(0, n + 1).filter(s => s.k === 'problem').length;
    return r.screens[n].k === 'problem' ? `uppgift ${k} av ${probs}` : `sida ${n + 1} av ${r.screens.length}`;
  }

  /* On top of the lessons: where to go on. */
  function nextCard() {
    const open = openRun();
    const tricky = G.trickyList(store).filter(t => P.templateById[t]).length;
    const next = nextLesson();
    const fresh = !Object.keys(store.lessons).length && !store.solved && !open;
    if (fresh) {
      return h('div', { class: 'bm-next is-welcome' }, mascot(),
        h('div', { class: 'bm-next-text' },
          h('h2', { text: 'Hej! Här tränar du blockmodellen.' }),
          h('p', { text: 'Börja med Kom igång, eller hoppa till det ni gör i skolan just nu. Varje kapitel har en förklaring, uppgifter där du ritar själv och uppgifter du löser.' })),
        h('div', { class: 'bm-next-btns' }, h('button', { type: 'button', class: 'bm-btn bm-btn-go', 'data-on-click': 'bm:lesson', 'data-id': next.id, text: 'Börja här' })));
    }
    const more = tricky ? h('button', { type: 'button', class: 'bm-btn bm-btn-quiet', 'data-on-click': 'bm:practice', 'data-type': 'tricky', text: `Kluriga uppgifter (${tricky})` }) : null;
    if (open) {
      return h('div', { class: 'bm-next' },
        h('div', { class: 'bm-next-text' }, h('p', { class: 'bm-next-lead', text: 'Fortsätt där du var' }), h('h2', { text: runTitle(open) }), h('p', { text: P.cap(runPlace(open)) })),
        h('div', { class: 'bm-next-btns' },
          h('button', { type: 'button', class: 'bm-btn bm-btn-go', 'data-on-click': 'bm:resume', text: 'Fortsätt' }),
          h('button', { type: 'button', class: 'bm-btn bm-btn-quiet', 'data-on-click': 'bm:restart', text: 'Börja om' }), more));
    }
    if (!next) {
      return h('div', { class: 'bm-next' }, mascot('is-cheer'),
        h('div', { class: 'bm-next-text' }, h('h2', { text: 'Du har klarat alla lektioner!' }), h('p', { text: 'Håll i gång det med blandade uppgifter, eller pröva ett prov.' })),
        h('div', { class: 'bm-next-btns' }, h('button', { type: 'button', class: 'bm-btn bm-btn-go', 'data-on-click': 'bm:practice', 'data-type': 'mix', text: 'Blandade uppgifter' }), more));
    }
    return h('div', { class: 'bm-next' },
      h('div', { class: 'bm-next-text' }, h('p', { class: 'bm-next-lead', text: 'Nästa lektion' }), h('h2', { text: `${unitOf(next).title}: ${next.title}` })),
      h('div', { class: 'bm-next-btns' }, h('button', { type: 'button', class: 'bm-btn bm-btn-go', 'data-on-click': 'bm:lesson', 'data-id': next.id, text: 'Starta' }), more));
  }

  function renderPath() {
    const next = nextLesson();
    const open = openRun();
    const box = h('div', { class: 'bm-units' }, nextCard());
    for (const u of P.UNITS) {
      const done = u.lessons.filter(l => store.lessons[l.id]).length;
      const t = u.type ? typeOf(u.type) : null;
      const list = h('ol', { class: 'bm-lessons' });
      for (const l of u.lessons) {
        const rec = store.lessons[l.id];
        const going = !!open && open.kind === 'lesson' && open.id === l.id;
        const state = rec ? 'done' : next && next.id === l.id ? 'current' : 'open';
        list.append(h('li', {}, h('button', {
          type: 'button', class: `bm-node${going ? ' is-going' : ''}`, 'data-state': state, 'data-kind': l.kind,
          'data-on-click': 'bm:lesson', 'data-id': l.id,
        },
        h('span', { class: 'bm-node-dot', icon: rec ? 'check' : l.hard ? 'peak' : KIND_ICON[l.kind] }),
        h('span', { class: 'bm-node-text' },
          h('span', { class: 'bm-node-title', text: l.title }),
          going ? h('span', { class: 'bm-node-at', text: P.cap(runPlace(open)) }) : rec ? starsEl(rec.stars) : null))));
      }
      box.append(h('section', { class: 'bm-unit', 'data-unit': u.id },
        h('div', { class: 'bm-unit-head' },
          h('span', { class: 'bm-unit-pic' }, u.type ? S.miniPic(u.type) : mascot('bm-mascot-mini')),
          h('div', { class: 'bm-unit-text' },
            h('h2', { text: u.title }),
            h('p', { text: u.lead || (t && t.short) || '' })),
          h('span', { class: 'bm-unit-count', role: 'img', 'aria-label': `${done} av ${u.lessons.length} lektioner klara`, text: `${done}/${u.lessons.length}` })),
        list));
    }
    dom.path.replaceChildren(box);
  }

  const LEVELS = [[1, 'Lättare'], [2, 'Lagom'], [3, 'Svårare']];

  /* Practice: all kinds mixed, what was missed, a test; or one kind. */
  function renderTrain() {
    const s = store.settings;
    const weak = G.weakTypes(store);
    const tricky = G.trickyList(store).filter(t => P.templateById[t]).length;
    const last = store.tests.filter(t => t.day <= today()).pop(); // not one from a clock that was ahead
    const open = openRun();
    const card = (type, icon, title, text, more) => h('button', Object.assign({ type: 'button', class: 'bm-mixcard', 'data-on-click': 'bm:practice', 'data-type': type }, more),
      h('span', { class: 'bm-mixcard-icon', icon }),
      h('span', { class: 'bm-mixcard-text' }, h('b', { text: title }), h('span', { text })));
    const grid = h('div', { class: 'bm-typegrid' });
    for (const t of P.TYPES) {
      const st = store.types[t.id];
      const isWeak = weak.includes(t.id);
      grid.append(h('div', { class: `bm-type${isWeak ? ' is-weak' : ''}` },
        h('span', { class: 'bm-type-pic' }, S.miniPic(t.id)),
        h('h3', { text: t.title }),
        h('p', { text: t.short }),
        h('p', { class: 'bm-type-stat', text: st && st.tries ? `${st.right} av ${st.tries} rätt direkt${isWeak ? '. Öva mer på den!' : ''}` : 'Inte övat än' }),
        h('button', { type: 'button', class: 'bm-btn bm-btn-quiet', 'data-on-click': 'bm:practice', 'data-type': t.id, 'aria-label': `Öva ${t.title}`, text: 'Öva' })));
    }
    dom.train.replaceChildren(
      h('div', { class: 'bm-trainbar' },
        h('p', { text: 'Nya uppgifter varje gång.' }),
        seg({ label: 'Svårighet', name: 'level', value: s.level, action: 'bm:level', options: LEVELS })),
      h('div', { class: 'bm-mixcards' },
        card('mix', 'mix', 'Blandade uppgifter', 'Du väljer själv vilken modell som passar. Det är så det blir på proven.'),
        card('tricky', 'again', 'Kluriga uppgifter', tricky ? `${tricky === 1 ? 'En sort' : `${tricky} sorter`} som du missat förut, med nya tal.` : 'Missar du en uppgift hamnar den här, med nya tal.', { disabled: !tricky }),
        card('test', 'sheet', 'Prov', open && open.kind === 'test' ? 'Du har börjat på ett prov. Fortsätt där du var.' : `Sex uppgifter utan ledtrådar. ${last ? `Senast: ${last.right} av ${last.of} rätt.` : 'Du får veta hur det gick när du lämnar in.'}`)),
      h('div', { class: 'bm-trainbar is-second' },
        h('h2', { text: 'En sort i taget' }),
        seg({ label: 'Hur du vill öva', name: 'way', value: s.way, action: 'bm:way', options: [['solve', 'Svara direkt'], ['draw', 'Rita alla steg']] })),
      grid,
      h('div', { class: 'bm-trainbar is-second' },
        h('p', { text: 'Hellre på papper? Skriv ut ett arbetsblad med plats att rita, och facit om du vill.' }),
        h('button', { type: 'button', class: 'bm-btn bm-btn-quiet', 'data-on-click': 'bm:sheet' }, h('span', { icon: 'print' }), 'Arbetsblad …')));
  }

  /* ── From another tab, or another device ──────────────────────────────── */

  /* A name that is being typed in the settings. */
  const halfTyped = () => document.activeElement === dom.setName && dom.setName.value !== dom.setName.defaultValue;
  /* Is somebody in the middle of something? What is new from elsewhere is not
     shown then. A page that has not been touched for two minutes is not in
     anybody's hands, whatever was begun on it. */
  function busy() {
    return Date.now() - touched < 120000 && (held || view === 'lesson' || (view === 'home' && tab === 'own' && rita.busy())
      || !!document.querySelector('.bm-dialog[open]:not(#bm-settings)') || halfTyped());
  }

  /* The lessons, or some other list of buttons, drawn anew under somebody who
     looks at it: it stays where it is, and so does the keyboard. */
  function steady(draw) {
    const buttons = () => [...dom.home.querySelectorAll('.bm-panel button')], top = b => b.getBoundingClientRect().top;
    const which = b => JSON.stringify(Object.assign({}, b.dataset, { state: '' })); // a lesson is the same one when it is done
    const on = document.activeElement, first = dom.content.scrollTop > 0 && buttons().find(b => b.getClientRects().length && top(b) >= top(dom.content));
    const was = first && top(first);
    draw();
    const again = b => (b.isConnected ? b : buttons().find(x => which(x) === which(b)));
    if (first && again(first)) dom.content.scrollTop += top(again(first)) - was;
    if (on && !on.isConnected && again(on)) again(on).focus({ preventScroll: true });
  }
  /* The store is another than the one that the screen was drawn from. */
  function redraw() {
    renderStats();
    if (dom.settings.open) renderSettings();
    if (dom.badges.open) renderProgress();
    if (view === 'home' && tab === 'path') steady(renderPath);
    if (view === 'home' && tab === 'train') steady(renderTrain);
    if (view === 'lesson') follow();
  }
  /* The run on the screen may have been gone on with in another tab or on
     another device. Then it goes on from there, and one that has been done
     there is over. When it is another run that has been begun, this one stays. */
  function follow() {
    const [mine, now] = [kept(), store.open].map(open => G.validate({ open: Object.assign({}, open, { day: null }) }).open);
    const which = r => r && JSON.stringify([r.kind, r.id, r.type, r.screens]);
    if (now ? which(now) !== which(mine) || JSON.stringify(now) === JSON.stringify(mine) : !doneElsewhere()) return;
    if (now && now.i < now.screens.length) resume(); else { closeDialogs(); goHome(); }
  }
  function redrawSoon(other) {
    another = another || !!other;
    clearTimeout(waiting);
    waiting = setTimeout(() => {
      if (another) turnOver(); else if (busy()) redrawSoon(); else { redraw(); rita.redraw(); }
    }, !another && busy() ? 1000 : 0);
  }
  /* Somebody else practises here now. What the one before had begun is kept
     with the rest that is theirs, and nothing of it goes on here. */
  function turnOver() {
    // The keyboard leaves its field before anything is kept again: what is half typed, or typed on, is not for the other one.
    const on = document.activeElement;
    if (on && on.matches('input')) on.blur();
    // What has been done and the models are kept by themselves: the other of the two is theirs as well.
    reread();
    rita.reread();
    clearTimeout(waiting);
    another = false;
    closeDialogs();
    if (view !== 'home') goHome(); else redraw();
    rita.redraw(true);
  }
  /* The page goes on with another store: what the family's other devices have
     done is in it, or it is somebody else's, who practises here from now on. */
  function take(next) {
    const other = strangers(store, next);
    store = next;
    save();
    if (other && view !== 'home') goHome(); else redraw();
  }
  /* The end of a question about something that goes: that it goes on the family's other devices, too. */
  const also = () => (typeof KVOT_FAMILY !== 'undefined' ? KVOT_FAMILY.also('blockmodellen') : '');

  /* ── Lessons and practice ─────────────────────────────────────────────── */

  /* A problem of a run is settled when the run begins: its template, its
     numbers and the name in it, so that it is the same one after a reload. */
  const prob = (mode, item) => ({ k: 'problem', mode, tid: item[0], seed: item[1] || newSeed(), own: own() });
  /* n problems of a kind, or of all: every template of the kind once before
     one comes again, and never the same twice in a row. */
  function pickItems(type, n, level) {
    const r = P.rng(newSeed());
    if (type === 'mix') return P.mixed(r, n, level);
    const tids = P.templatesOf(type, level), out = [];
    let left = [];
    while (tids.length && out.length < n) {
      if (!left.length) {
        left = r.shuffle(tids);
        if (out.length && left.length > 1 && left[0] === out[out.length - 1][0]) left.push(left.shift());
      }
      out.push([left.shift()]);
    }
    return out;
  }

  /* A run that was kept, or null where the page no longer has its screens. */
  function reviveRun(o) {
    const L = o.kind === 'lesson' ? P.lessonById[o.id] : null;
    if (o.kind === 'lesson' && !L) return null;
    const ok = o.screens.every(s => (s.k === 'problem' ? !!P.templateById[s.tid]
      : s.k === 'card' ? !!(L && L.cards && P.LEARN[L.cards][s.n]) : !!(L && L.kind === 'steps')));
    return ok ? JSON.parse(JSON.stringify(o)) : null;
  }
  function begin(r) {
    stopSpeech();
    run = Object.assign({ id: null, type: null, i: 0, items: [], results: [], answers: {}, typed: {}, sketches: {}, badges: [], steps: null }, r);
    closeDialogs();
    show('lesson');
    enterAddress();
    document.title = `${runTitle(run)} — Blockmodellen`;
    if (run.i >= run.screens.length) finishRun(); else showScreen();
    return true;
  }
  /* The run as far as it has come: a screen begun is begun again, one that
     is done is not. */
  function kept() {
    const past = !!(play && play.answered && play.mode !== 'demo');
    return {
      kind: run.kind, id: run.id, type: run.type, level: run.level, way: run.way, day: today(), screens: run.screens,
      i: run.kind === 'test' ? run.i : run.i + (past ? 1 : 0), items: past ? run.items : run.items.slice(0, run.itemsAt || 0), results: run.results, answers: run.answers, sketches: run.sketches,
    };
  }
  function keepRun() {
    if (!run || !reread()) return;
    const now = kept();
    // One that is only looked at does not take the place of one that was left halfway, here or on another device.
    run.stays = run.stays || G.begun(now) || Object.keys(now.sketches).length > 0 || !openRun();
    if (run.stays) store.open = now;
    run.before = outcome();
    save();
  }
  /* What there is of the run when it is done: the tests handed in, or the
     stars of the lesson. By that it is known when it has been done elsewhere. */
  const outcome = () => JSON.stringify(run.kind === 'test' ? store.tests : store.lessons[run.id]);
  const doneElsewhere = () => !store.open && outcome() !== run.before;
  const resume = () => { const r = reread() && store.open && reviveRun(store.open); return r ? begin(r) : false; };
  /* The run left is the one asked for: it goes on. */
  const goesOn = hash => reread() && !!store.open && runHash(store.open) === hash && resume();

  function startLesson(id, fresh) {
    const L = P.lessonById[id];
    if (!L) return false;
    if (!fresh && goesOn(id)) return true;
    const screens = [];
    if (L.cards) P.LEARN[L.cards].forEach((_, n) => screens.push({ k: 'card', n }));
    if (L.kind === 'steps') screens.push({ k: 'order' });
    if (L.demo) screens.push(prob('demo', L.demo));
    for (const it of L.fill || []) screens.push(prob('fill', it));
    for (const it of L.items || []) screens.push(prob(L.kind === 'build' ? 'guided' : 'solve', it));
    if (L.kind === 'mixed') for (const it of P.mixed(P.rng(newSeed()), L.count, L.level)) screens.push(prob('mixed', it));
    return begin({ kind: 'lesson', id, level: store.settings.level, way: store.settings.way, screens });
  }

  /*
     Practice of one kind, or of 'mix' (all), 'tricky' (what was missed
     before) or 'missed' (o.tids, what was missed just now); 'test' is a
     test. o: { resume, level, way, tids }.
  */
  function startPractice(type, o) {
    const opt = o || {};
    if (opt.resume && goesOn(runHash({ kind: type === 'test' ? 'test' : 'practice', type }))) return true;
    const level = opt.level || store.settings.level, way = opt.way || store.settings.way;
    let items = [];
    if (type === 'test') items = pickItems('mix', 6, level);
    else if (type === 'tricky') {
      items = G.trickyList(store).filter(t => P.templateById[t]).slice(0, 5).map(t => [t]);
      // all of them can be solved by now, when it is the run just done that is begun again: then the same kinds, with new numbers
      if (!items.length) items = (opt.tids || []).filter(t => P.templateById[t]).map(t => [t]);
    }
    else if (type === 'missed') items = (opt.tids || []).map(t => [t]);
    else if (type === 'mix') items = pickItems('mix', 6, level);
    else if (typeOf(type)) items = pickItems(type, 5, level);
    if (!items.length) return false;
    const mode = type === 'test' ? 'test' : type === 'mix' ? 'mixed' : typeOf(type) && way === 'draw' ? 'guided' : 'solve';
    return begin({ kind: type === 'test' ? 'test' : 'practice', type: type === 'test' ? null : type, level, way, screens: items.map(it => prob(mode, it)) });
  }

  /* How much of the problem on screen is done, 0 to 1: the bar goes on with
     every step, not only with every problem. */
  function share() {
    if (!play || !run) return 0;
    if (play.answered) return 1;
    const p = play.p;
    const parts = { build: p.build.length, place: p.facts.length, calc: play.mode === 'demo' ? 1 : p.calc.filter(l => !l.given).length };
    const inside = { build: play.sub, place: play.fi, calc: p.calc.slice(0, play.ci).filter(l => !l.given).length };
    let done = 0, all = 0;
    play.steps.forEach((s, i) => {
      if (s === 'done') return;
      const n = parts[s] || 1;
      all += n;
      done += i < play.si ? n : i === play.si ? Math.min(n, inside[s] || 0) : 0;
    });
    return play.from + (1 - play.from) * (all ? done / all : 0);
  }
  function setProgress() {
    const pct = Math.min(100, Math.round(100 * (run.i + share()) / run.screens.length));
    dom.progressFill.style.width = `${pct}%`;
    dom.progress.setAttribute('aria-valuenow', String(pct));
    const sc = run.screens[run.i];
    const probs = run.screens.filter(s => s.k === 'problem').length;
    const k = run.screens.slice(0, run.i + 1).filter(s => s.k === 'problem').length;
    dom.counter.textContent = sc && sc.k === 'problem' && run.kind !== 'test' ? `${k} av ${probs}` : '';
    dom.ltitle.textContent = runTitle(run);
    dom.progress.hidden = run.kind === 'test';
    dom.testNav.hidden = run.kind !== 'test';
    if (run.kind === 'test') renderTestNav();
    dom.cheat.hidden = !sc || sc.k !== 'problem' || sc.mode === 'test';
  }

  function showScreen() {
    stopSpeech();
    play = null;
    run.itemsAt = run.items.length;
    dom.content.scrollTop = 0;
    const sc = run.screens[run.i];
    if (sc.k === 'card') showCard(P.LEARN[P.lessonById[run.id].cards][sc.n]);
    else if (sc.k === 'order') showOrder();
    else startProblem(sc);
    setProgress();
    keepRun();
  }

  function nextScreen() {
    run.i++;
    if (run.i >= run.screens.length) finishRun();
    else showScreen();
  }

  /*
     The footer: what the page says back, and its three buttons. o: { text,
     state: 'good' | 'bad', go, alt, hint }; go and alt are { label, strong,
     disabled, fn }. A worked example can always be gone back in.
  */
  function setFoot(o) {
    dom.feedback.textContent = o.text || '';
    dom.feedback.setAttribute('data-state', o.state || '');
    dom.foot.setAttribute('data-state', o.state || '');
    const alt = o.alt || (play && play.mode === 'demo' && (play.demoN > 0 || run.i > 0) ? { label: 'Tillbaka', fn: demoBack } : null);
    const btn = (b, spec) => {
      b.hidden = !spec;
      if (spec) { b.textContent = spec.label; b.disabled = !!spec.disabled; b.classList.toggle('is-strong', !!spec.strong); }
    };
    btn(dom.go, o.go);
    btn(dom.alt, alt);
    btn(dom.hint, o.hint ? { label: 'Ledtråd' } : null);
    if (alt && alt.fn) altFn = alt.fn;
    Promise.resolve().then(settle);
  }
  /* When what was pressed has been dealt with: the number keys are shown
     where there is a number to write, what there is to press is brought in
     sight, and a focus that was lost with what it stood on goes to the
     button that goes on, so that Enter does; or, where there is something to
     be found first, to the head of it, so that Tab goes there. */
  function settle() {
    if (view !== 'lesson') return;
    showKeys();
    bringUp();
    const a = document.activeElement;
    const lost = !a || a === document.body || !a.isConnected || a.disabled || !a.getClientRects().length;
    const to = dom.go.hidden || dom.go.disabled ? headNow() : dom.go;
    if (lost && to && !document.querySelector('dialog[open]')) to.focus({ preventScroll: true });
  }
  /* The problem's text while its words are what is pressed, else the title
     over what there is to do. */
  function headNow() {
    const e = play ? (seeking() ? dom.pl.text : dom.pl.title) : dom.screen.querySelector('.bm-order > h2');
    if (e) e.tabIndex = -1;
    return e;
  }
  /* A button among others goes, or can no more be pressed: if the keyboard
     was on it, it goes to the next one, or else to the one before. */
  function stepAside(b) {
    if (document.activeElement !== b) return;
    const all = [...b.parentElement.children], i = all.indexOf(b);
    const to = all.slice(i + 1).concat(all.slice(0, i).reverse()).find(x => !x.disabled);
    if (to) to.focus({ preventScroll: true });
  }
  /* On a small screen the model, and what there is to press, can end under
     the footer. They are brought up, but never so far that the problem's
     text begins to leave: what gives way is the bar over it. */
  function bringUp() {
    const first = dom.screen.querySelector('.bm-task, .bm-order > h2');
    if (!first) return;
    const at = e => e.getBoundingClientRect();
    const low = [...dom.screen.querySelectorAll('.bm-right > .bm-stage, .bm-work, .bm-order-pool')].filter(e => e.childElementCount && e.getClientRects().length).map(e => at(e).bottom);
    const by = Math.min(Math.max(...low) - at(dom.foot).top + 6, at(first).top - at(dom.content).top - 6);
    if (by > 0) dom.content.scrollBy({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  /* The button that goes on, pressed: by hand, by Enter, or by the page
     when a worked example is gone back in. */
  function press() {
    if (!goFn) return;
    if (play && play.mode === 'demo') play.demoN++;
    goFn();
  }

  /* ── Number keys ──────────────────────────────────────────────────────── */

  const wantsKeys = () => store.settings.pad === 'on' || (store.settings.pad === 'auto' && matchMedia('(pointer: coarse)').matches);
  /* The field a number goes in: the one written in last, or the first there is. */
  function numberField() {
    if (lastField && lastField.isConnected && lastField.getClientRects().length) return lastField;
    return dom.screen.querySelector('input.bm-input');
  }
  function showKeys() {
    const on = view === 'lesson' && wantsKeys();
    const f = on ? numberField() : null;
    // and are out of the way while blocks are drawn
    dom.keys.hidden = !f || !!(play && play.drawing);
    dom.foot.classList.toggle('has-keys', !dom.keys.hidden);
    // what is scrolled to stops above the footer, not under it
    dom.content.style.scrollPaddingBottom = view === 'lesson' ? `${dom.foot.offsetHeight + 10}px` : '';
    for (const i of dom.screen.querySelectorAll('input.bm-input')) {
      i.setAttribute('inputmode', on ? 'none' : 'numeric');
      i.classList.toggle('is-target', i === f);
    }
  }

  /* ── A card that explains ─────────────────────────────────────────────── */

  function showCard(card) {
    const body = h('div', { class: 'bm-cardtext' }, h('h2', { text: card.title }), ...card.text.map(t => h('p', {}, rich(t))));
    if (card.words) body.append(h('p', { class: 'bm-words-head', text: 'Ord som brukar stå i uppgiften:' }), h('ul', { class: 'bm-words' }, ...card.words.map(w => h('li', { text: w }))));
    const kids = [];
    if (card.pic) kids.push(h('div', { class: 'bm-card-pic' }, sizedSvg(Object.assign({}, card.pic), 'bm-card-svg')));
    if (card.steps) kids.push(h('ol', { class: 'bm-card-steps' }, ...P.STEPS.map(s => h('li', {}, h('span', { class: 'bm-stepnum', text: String(s.n) }), h('span', { text: s.title })))));
    if (card.mascot) kids.push(h('div', { class: 'bm-card-pic is-mascot' }, mascot('is-cheer')));
    dom.screen.replaceChildren(h('article', { class: 'bm-card' }, ...kids, body));
    goFn = nextScreen;
    hintFn = null;
    setFoot({ go: { label: 'Nästa', strong: true }, alt: run.i > 0 ? { label: 'Tillbaka', fn: lastScreen } : null });
  }
  function lastScreen() {
    run.i--;
    showScreen();
  }

  /* ── The eight steps in order ─────────────────────────────────────────── */

  /* Back to the card before them: what was done here is not counted. */
  const orderBack = () => (run.i > 0 ? { label: 'Tillbaka', fn: () => { run.items = run.items.slice(0, run.itemsAt); lastScreen(); } } : null);

  function showOrder() {
    const order = P.rng(newSeed()).shuffle(P.STEPS.map(s => s.n));
    const st = { next: 1, slips: 0 };
    run.steps = st;
    const placed = h('ol', { class: 'bm-order-done', 'aria-label': 'Stegen i ordning' },
      ...P.STEPS.map(s => h('li', { class: 'bm-order-slot', 'data-n': String(s.n) }, h('span', { class: 'bm-stepnum', text: String(s.n) }), h('span', { class: 'bm-order-text' }))));
    const pool = h('div', { class: 'bm-order-pool' },
      ...order.map(n => h('button', { type: 'button', class: 'bm-order-card', 'data-on-click': 'bm:order', 'data-n': String(n), text: P.STEPS[n - 1].title })));
    dom.screen.replaceChildren(h('div', { class: 'bm-order' },
      h('h2', { text: 'Sätt stegen i rätt ordning' }),
      h('p', { class: 'bm-sub', text: 'Tryck på det steg som kommer först, sedan på nästa, ända till det åttonde.' }),
      placed, pool));
    goFn = nextScreen;
    hintFn = null;
    setFoot({ alt: orderBack() });
  }

  function orderTap(n) {
    const st = run && run.steps;
    if (!st || st.next > 8) return;
    const card = dom.screen.querySelector(`.bm-order-card[data-n="${n}"]`);
    if (n !== st.next) {
      st.slips++;
      st.wrongHere = true;
      if (card) { card.classList.remove('is-wrong'); void card.offsetWidth; card.classList.add('is-wrong'); }
      const before = P.STEPS[st.next - 2];
      setFoot({ text: st.next === 1 ? 'Inte det. Vad gör du allra först?' : `Inte det. Vad gör du efter ”${before.title.replace(/\.$/, '')}”?`, state: 'bad', alt: orderBack() });
      return;
    }
    run.items.push(!st.wrongHere);
    st.wrongHere = false;
    const slot = dom.screen.querySelector(`.bm-order-slot[data-n="${n}"]`);
    slot.querySelector('.bm-order-text').textContent = P.STEPS[n - 1].title;
    slot.classList.add('is-done');
    if (card) { stepAside(card); card.remove(); }
    st.next++;
    if (st.next > 8) {
      setFoot({ text: st.slips ? 'Alla åtta på plats! Läs dem en gång till högt.' : 'Alla åtta rätt utan ett enda fel!', state: 'good', go: { label: 'Nästa', strong: true }, alt: orderBack() });
    } else {
      setFoot({ text: `${praise()} Steg ${n}.`, state: 'good', alt: orderBack() });
    }
  }

  /* ── A problem ────────────────────────────────────────────────────────── */

  const STEP_OF = { read: [1], who: [2], build: [3], place: [4, 5], ask: [6], calc: [7], answer: [8] };
  const GUIDED = ['read', 'who', 'build', 'place', 'ask', 'calc', 'answer', 'done'];

  function startProblem(sc) {
    const p = P.make(sc.tid, sc.seed, sc.own);
    play = {
      p, mode: sc.mode, sc,
      steps: sc.mode === 'fill' ? ['read', 'place', 'ask', 'calc', 'answer', 'done']
        : sc.mode === 'solve' ? ['solve', 'done']
          : sc.mode === 'mixed' ? ['choose', 'solve', 'done']
            : sc.mode === 'test' ? ['test']
              : GUIDED.slice(),
      si: 0,
      from: 0,              // how much of it was done before these steps were begun
      found: new Set(),
      shape: {},
      sub: 0,
      marks: {},
      committed: {},
      built: false,
      values: {},
      fi: 0,
      ci: 0,
      wrong: 0,
      hints: 0,
      hl: null,
      bad: null,
      helped: false,
      firstAnswer: true,
      scoring: sc.mode !== 'demo',
      counts: sc.mode === 'solve' || sc.mode === 'mixed',
      demoN: 0,             // a worked example: how many times its button has been pressed
      touched: false,       // step 3: has anything been drawn yet?
      board: null,          // the pupil's own drawing beside the problem
      askedAt: null,
      answered: false,
      calcShown: {},
      choices: sc.mode === 'mixed' ? P.modelChoices(P.rng(newSeed()), p.type) : null,
    };
    if (sc.mode === 'fill') {
      p.who.forEach((_, i) => play.found.add(i));
      play.built = true;
    }
    buildPlayer();
    enterStep();
  }

  const step = () => play.steps[play.si];

  function buildPlayer() {
    const p = play.p;
    dom.pl = {};
    const text = h('p', { class: 'bm-text', id: 'bm-text' });
    const speakBtn = h('button', { type: 'button', class: 'bm-iconbtn bm-speak', 'data-on-click': 'bm:speak', 'aria-label': 'Läs upp uppgiften', title: 'Läs upp uppgiften', icon: 'speak' });
    const stepsEl = h('ol', { class: 'bm-steps', 'aria-label': 'De åtta stegen' },
      ...P.STEPS.map(s => h('li', { 'data-n': String(s.n) }, h('span', { class: 'bm-stepnum', text: String(s.n) }), h('span', { class: 'bm-stepshort', text: s.short }))));
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'bm-svg bm-model');
    svg.setAttribute('role', 'img');
    const stage = h('div', { class: 'bm-stage' }, svg);
    const work = h('div', { class: 'bm-work' });
    const head = h('div', { class: 'bm-stephead' }, h('h2', { class: 'bm-steptitle' }), h('p', { class: 'bm-stephelp' }));
    const narr = h('div', { class: 'bm-narr', hidden: true }, mascot('bm-mascot-small'), h('p', { class: 'bm-bubble', 'aria-live': 'polite' }));
    const task = h('div', { class: 'bm-task' },
      h('div', { class: 'bm-taskhead' }, h('span', { class: 'bm-tasklabel', text: play.mode === 'demo' ? 'Exempel' : 'Uppgift' }), speakBtn),
      text);
    // Two columns on a wide screen, one after the other on a narrow one: what
    // is read and answered, and what is drawn.
    const caption = h('h2', { class: 'bm-caption', hidden: true, text: 'Så här kan modellen se ut' });
    const sketchBox = h('section', { class: 'bm-sketch', hidden: true, 'aria-label': 'Din modell' });
    const left = h('div', { class: 'bm-left' }, task, stepsEl, head, narr);
    const right = h('div', { class: 'bm-right' }, caption, stage, work, sketchBox);
    dom.screen.replaceChildren(h('div', { class: `bm-player is-${play.mode}`, 'data-type': p.type }, left, right));
    Object.assign(dom.pl, { text, speakBtn, stepsEl, svg, stage, work, head, narr, left, right, caption, sketch: sketchBox, title: head.querySelector('.bm-steptitle'), help: head.querySelector('.bm-stephelp'), bubble: narr.querySelector('.bm-bubble') });
    text.addEventListener('click', onTextTap);
    text.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.bm-w.is-tap')) { e.preventDefault(); onTextTap(e); } });
    svg.addEventListener('click', onSvgTap);
    svg.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('[data-slot], [data-piece]')) { e.preventDefault(); onSvgTap(e); }
    });
    if (stageObserver) stageObserver.disconnect();
    if (typeof ResizeObserver !== 'undefined') {
      stageObserver = new ResizeObserver(() => requestAnimationFrame(() => { if (play && dom.pl.stage.clientWidth !== dom.pl.stageW) { drawModel(); bringUp(); } }));
      stageObserver.observe(stage);
    }
    renderSpeak();
  }

  /* The working stands under the drawing while the model is made, and under
     the problem where that is answered beside a drawing of the pupil's own. */
  function placeWork(left) {
    if (left) dom.pl.left.append(dom.pl.work); else dom.pl.right.insertBefore(dom.pl.work, dom.pl.sketch);
  }

  function renderSpeak() {
    const b = dom.pl && dom.pl.speakBtn;
    if (!b) return;
    b.hidden = !(store.settings.speech && voice);
    const label = speaking ? 'Sluta läsa' : 'Läs upp uppgiften';
    b.innerHTML = BM_DOM.ICON[speaking ? 'stop' : 'speak'];
    b.setAttribute('aria-label', label);
    b.title = label;
  }

  /* Step 2: can the words be pressed? Not in a worked example, and not when
     all of them are found: there is only to go on then. */
  const seeking = () => step() === 'who' && play.mode !== 'demo' && play.found.size < play.p.who.length;

  /* The problem's text: words, numbers, fractions, with what has been
     found and placed marked in it. */
  function renderText() {
    const p = play.p;
    const s0 = step();
    const box = dom.pl.text;
    const seek = seeking();
    const on = document.activeElement && box.contains(document.activeElement) ? document.activeElement : null;
    const word = on && `.bm-w[data-s="${on.getAttribute('data-s')}"][data-t="${on.getAttribute('data-t')}"]`;
    box.replaceChildren();
    box.classList.toggle('is-who', seek);
    const curSentence = s0 === 'place' && play.fi < p.facts.length ? p.facts[play.fi].s : s0 === 'ask' ? p.q : -1;
    p.text.forEach((sent, si) => {
      const se = h('span', { class: `bm-sent${si === curSentence ? ' is-cur' : ''}`, 'data-s': String(si) });
      sent.forEach((tok, ti) => {
        if (tok.t === 'p') { se.append(tok.s); return; }
        if (se.childNodes.length) se.append(' ');
        if (tok.t === 'f') { se.append(fracEl(tok.n, tok.d)); return; }
        if (tok.t === 'n') {
          const placed = tok.fact !== undefined && (play.built && (play.fi > tok.fact || step() === 'done' || play.answered));
          const cur = tok.fact !== undefined && s0 === 'place' && play.fi === tok.fact;
          se.append(h('span', { class: `bm-num${placed ? ' is-placed' : ''}${cur ? ' is-cur' : ''}`, text: P.fmt(tok.v) }));
          return;
        }
        const cls = ['bm-w'];
        if (tok.who !== undefined && play.found.has(tok.who)) {
          const row = P.rowOf(p, p.who[tok.who].rows[0]);
          cls.push('is-found', `bm-tc${row ? row.color : 0}`);
        }
        if (seek) cls.push('is-tap');
        if (play.pulseWho !== undefined && tok.who === play.pulseWho) cls.push('is-pulse');
        const attrs = { class: cls.join(' '), 'data-s': String(si), 'data-t': String(ti), text: tok.s };
        if (seek) { attrs.role = 'button'; attrs.tabindex = '0'; }
        se.append(h('span', attrs));
      });
      if (si > 0) box.append(' ');
      box.append(se);
    });
    // the words were drawn anew: the keyboard stays where it was among them
    if (word && seek) { const again = box.querySelector(word); if (again) again.focus({ preventScroll: true }); }
  }

  function renderSteps() {
    const s0 = step();
    dom.pl.stepsEl.hidden = ['choose', 'solve', 'test'].includes(s0) || (play.steps.includes('solve') && !play.helped);
    const now = STEP_OF[s0] || [];
    const order = GUIDED.slice(0, -1);
    const at = order.indexOf(s0);
    for (const li of dom.pl.stepsEl.children) {
      const n = Number(li.getAttribute('data-n'));
      const isNow = now.includes(n);
      const before = s0 === 'done' || (at >= 0 && order.slice(0, at).some(k => STEP_OF[k].includes(n)));
      li.classList.toggle('is-now', isNow);
      li.classList.toggle('is-done', before && !isNow);
      if (isNow) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    }
  }

  /* The rows the pupil has drawn so far. */
  function visibleRows() {
    const p = play.p;
    if (play.built) return p.rows.map(rw => rw.key);
    const keys = new Set();
    play.found.forEach(i => p.who[i].rows.forEach(k => keys.add(k)));
    if (step() === 'build' || step() === 'done') {
      p.build.slice(0, play.sub + 1).forEach(sub => { if (sub.do === 'shape') Object.keys(sub.rows).forEach(k => keys.add(k)); });
    }
    return p.rows.filter(rw => keys.has(rw.key)).map(rw => rw.key);
  }

  function modelNow() {
    const p = play.p;
    if (play.built) {
      return {
        rows: p.rows, groups: p.groups, values: play.values,
        targets: play.mode !== 'demo' && ((step() === 'place' && play.fi < p.facts.length) || (step() === 'ask' && !play.askedAt)),
        hl: play.hl, bad: play.bad, answer: play.answered ? canonAsk() : null,
      };
    }
    const sub = step() === 'build' ? p.build[play.sub] : null;
    const rows = visibleRows().map(k => {
      const rw = P.rowOf(p, k);
      const sh = play.shape[k] || { bits: 1, x: 0 };
      const marked = play.marks[k] || new Set();
      const done = Object.keys(play.committed).map(id => p.groups.find(g => g.id === id)).filter(g => g && g.row === k && g.mark);
      const pieces = [];
      for (let i = 0; i < sh.bits; i++) pieces.push({ k: 'bit', w: 1, marked: marked.has(i) || done.some(g => g.pieces.includes(i)) });
      for (let i = 0; i < sh.x; i++) pieces.push({ k: 'del', w: 0.55 });
      return { key: k, label: rw.label, color: rw.color, pieces, under: rw.under };
    });
    const shown = new Set(rows.map(rw => rw.key));
    const groups = p.groups.filter(g => shown.has(g.row) && (play.committed[g.id] || (g.link && shown.has(g.link))));
    const marking = !!sub && sub.do === 'mark';
    return {
      rows, groups, like: p.rows, values: {}, schematic: true, markRow: marking && !play.committed[sub.group] ? sub.row : null,
      low: !marking && p.rows.filter(rw => !rw.under).length > 1 && matchMedia('(max-width: 680px), (max-height: 520px)').matches,
    };
  }

  function drawModel() {
    if (!play) return;
    const m = modelNow();
    const answered = play.answered && play.steps.includes('solve');
    const visible = m.rows.length > 0 && !['solve', 'choose', 'test'].includes(step()) || answered;
    dom.pl.stage.hidden = !visible;
    dom.pl.caption.hidden = !answered;
    if (!visible) return;
    const cs = getComputedStyle(dom.pl.stage);
    const w = Math.floor(dom.pl.stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
    dom.pl.stageW = dom.pl.stage.clientWidth;
    const focused = document.activeElement && dom.pl.svg.contains(document.activeElement)
      ? document.activeElement.getAttribute('data-slot') || document.activeElement.getAttribute('data-piece') : null;
    play.layout = D.render(dom.pl.svg, m, { width: Math.max(260, w), slots: m.targets, slotName: id => P.slotNoun(play.p, id) });
    if (focused) {
      const again = dom.pl.svg.querySelector(`[data-slot="${focused}"], [data-piece="${focused}"]`);
      if (again) again.focus({ preventScroll: true });
    }
    dom.pl.svg.setAttribute('role', m.targets || m.markRow ? 'group' : 'img'); // the buttons in a picture are not told of
    dom.pl.svg.setAttribute('aria-label', `Modellen. ${D.describe(m)}`);
    dom.pl.svg.classList.toggle('is-marking', !!m.markRow);
    dom.pl.svg.classList.toggle('is-targets', !!m.targets);
  }

  function setHead(title, helpText) {
    dom.pl.head.hidden = false;
    dom.pl.title.textContent = title;
    dom.pl.help.replaceChildren();
    if (helpText) dom.pl.help.append(typeof helpText === 'string' ? rich(helpText) : helpText);
    dom.pl.help.hidden = !helpText;
  }

  function narrate(text) {
    dom.pl.narr.hidden = !text;
    dom.pl.bubble.replaceChildren(text ? rich(text) : '');
  }

  function itemDone() {
    if (play.scoring && run) run.items.push(play.wrong === 0 && play.hints === 0);
    play.wrong = 0;
    play.hints = 0;
    play.hl = null;
    play.pulseWho = undefined;
  }

  function enterStep() {
    const p = play.p;
    const s0 = step();
    const demo = play.mode === 'demo';
    play.wrong = 0;
    play.hints = 0;
    play.hl = null;
    play.bad = null;
    narrate('');
    renderText();
    renderSteps();
    dom.pl.work.replaceChildren();
    dom.pl.sketch.hidden = true;
    placeWork(['solve', 'test'].includes(s0));
    const stepTitle = n => `${n}. ${P.STEPS[n - 1].title}`;
    switch (s0) {
      case 'choose': {
        setHead('Vilken modell passar?', 'Läs uppgiften och välj den sortens modell du skulle rita.');
        dom.pl.work.append(h('div', { class: 'bm-choices' }, ...play.choices.map(t => h('button', {
          type: 'button', class: 'bm-choice', 'data-on-click': 'bm:choose', 'data-type': t,
        }, h('span', { class: 'bm-choice-pic' }, S.miniPic(t)), h('span', { class: 'bm-choice-title', text: typeOf(t).title })))));
        setFoot({ hint: true });
        hintFn = () => {
          play.hints++;
          if (play.hints === 1) setFoot({ text: 'Fråga dig: är det delar av något, en jämförelse, lika stora bitar, ett bråk, eller något som ändras?', hint: true });
          else { setFoot({ text: TYPE_HINT[p.type], hint: true }); }
        };
        goFn = null;
        break;
      }
      case 'read':
        setHead(stepTitle(1), demo ? null : 'Läs hela uppgiften. Vad handlar den om, och vad är frågan?');
        if (demo) {
          narrate('Först läser vi hela uppgiften, från början till slut. Vad är det som händer, och vad är frågan?');
          setFoot({ go: { label: 'Nästa steg', strong: true } });
        } else setFoot({ go: { label: 'Jag har läst', strong: true } });
        goFn = () => nextStep();
        hintFn = null;
        break;
      case 'who':
        setHead(stepTitle(2), demo ? null : 'Tryck på orden i texten som säger vem eller vad uppgiften handlar om.');
        if (demo) {
          p.who.forEach((_, i) => play.found.add(i));
          renderText();
          narrate(`Uppgiften handlar om ${P.joinAnd(p.who.map(w => w.label))}. ${blocksSay(p)}`);
          setFoot({ go: { label: 'Nästa steg', strong: true } });
          goFn = () => nextStep();
        } else {
          renderWho();
          setFoot({ hint: true });
          goFn = null;
          hintFn = () => {
            play.hints++;
            const left = p.who.map((_, i) => i).filter(i => !play.found.has(i));
            if (play.hints === 1) setFoot({ text: p.who.length > 1 ? `Det finns ${p.who.length} att hitta. Vem eller vad har ett tal i uppgiften?` : 'Vem eller vad räknar vi på? Leta efter det som talen handlar om.', hint: true });
            else { play.pulseWho = left[0]; renderText(); setFoot({ text: 'Titta på ordet som blinkar.', hint: true }); }
          };
        }
        break;
      case 'build':
        play.sub = 0;
        enterSub();
        return;
      case 'place':
        enterPlace();
        return;
      case 'ask':
        setHead(stepTitle(6), demo ? null : 'Läs frågan. Tryck där frågetecknet ska stå i modellen.');
        if (demo) {
          play.askedAt = canonAsk();
          play.values[play.askedAt] = '?';
          narrate(`Frågan är: ${P.plain(p.text[p.q])} Frågetecknet sätter vi ${P.slotAt(p, p.ask.slot)}.`);
          setFoot({ go: { label: 'Nästa steg', strong: true } });
          goFn = () => nextStep();
        } else {
          setFoot({ hint: true });
          goFn = null;
          hintFn = () => {
            play.hints++;
            if (play.hints === 1) setFoot({ text: 'Vad ska du ta reda på? Är det ett helt block, en bit, flera bitar eller alla blocken tillsammans?', hint: true });
            else { play.hl = canonAsk(); drawModel(); setFoot({ text: 'Där det lyser.', hint: true }); }
          };
        }
        break;
      case 'calc':
        enterCalc();
        return;
      case 'answer':
        enterAnswer();
        return;
      case 'solve':
        enterSolve();
        return;
      case 'test':
        enterTest();
        return;
      default:
        break;
    }
    drawModel();
  }

  function nextStep() {
    play.si++;
    if (step() === 'done') { nextScreen(); return; }
    enterStep();
    setProgress();
  }

  /* One step back in a worked example: it is begun again, and gone on with
     to the step before. From its beginning, back to the last screen. */
  function demoBack() {
    const n = play.demoN - 1;
    if (n < 0) { lastScreen(); return; }
    startProblem(run.screens[run.i]);
    for (let i = 0; i < n; i++) press();
    setProgress();
  }

  /* Step 2: the words that say who or what. */
  function renderWho() {
    const p = play.p;
    const found = [...play.found].map(i => p.who[i].label);
    dom.pl.work.replaceChildren(h('p', { class: 'bm-found' },
      found.length ? `Hittat: ${P.joinAnd(found)}` : `Hittat: ${'–'}`,
      p.who.length > 1 ? h('span', { class: 'bm-found-n', text: ` (${found.length} av ${p.who.length})` }) : null));
  }

  function onTextTap(e) {
    if (!play || !seeking()) return;
    const el = e.target.closest ? e.target.closest('.bm-w') : null;
    if (!el) {
      const num = e.target.closest ? e.target.closest('.bm-num, .bm-frac') : null;
      if (num) { play.wrong++; setFoot({ text: 'Det är ett tal. Vem eller vad handlar talet om?', state: 'bad', hint: true }); }
      return;
    }
    const tok = play.p.text[Number(el.getAttribute('data-s'))][Number(el.getAttribute('data-t'))];
    whoTap(tok, el);
  }

  function whoTap(tok, el) {
    const p = play.p;
    if (tok.who !== undefined) {
      if (play.found.has(tok.who)) { setFoot({ text: 'Den har du redan hittat. Finns det fler?', hint: true }); return; }
      play.found.add(tok.who);
      play.pulseWho = undefined;
      renderText();
      renderWho();
      drawModel();
      if (play.found.size === p.who.length) {
        itemDone();
        setFoot({ text: `${praise()} Uppgiften handlar om ${P.joinAnd(p.who.map(w => w.label))}. ${blocksSay(p)}`, state: 'good', go: { label: 'Nästa', strong: true } });
        goFn = () => nextStep();
      } else {
        setFoot({ text: `Ja, ${p.who[tok.who].label}! Det finns ${p.who.length - play.found.size === 1 ? 'en sak' : 'fler'} till att hitta.`, state: 'good', hint: true });
      }
      return;
    }
    play.wrong++;
    if (el) { el.classList.remove('is-wrong'); void el.offsetWidth; el.classList.add('is-wrong'); }
    setFoot({ text: `Nja, ”${tok.s}” är inte det uppgiften handlar om. Vem har något, eller vad är det talen räknar?`, state: 'bad', hint: true });
  }

  /* Step 3: the blocks, one sub-step at a time. */
  function enterSub() {
    const p = play.p;
    const sub = p.build[play.sub];
    const demo = play.mode === 'demo';
    play.wrong = 0;
    play.hints = 0;
    play.badRow = null;
    play.touched = false;
    const title = `3. ${P.STEPS[2].title}`;
    if (sub.do === 'shape') {
      for (const k of Object.keys(sub.rows)) if (!play.shape[k]) play.shape[k] = { bits: 1, x: 0 };
      if (demo) {
        for (const [k, want] of Object.entries(sub.rows)) {
          const rw = P.rowOf(p, k);
          play.shape[k] = want.n !== undefined
            ? { bits: rw.pieces.filter(pc => pc.k === 'bit').length, x: rw.pieces.filter(pc => pc.k === 'del').length }
            : { bits: want.bits, x: want.x || 0 };
        }
        setHead(title, null);
        narrate(sub.why);
        dom.pl.work.replaceChildren();
        setFoot({ go: { label: 'Nästa steg', strong: true } });
        goFn = () => subDone();
      } else {
        setHead(title, sub.ask || h('span', {}, h('span', { class: 'bm-roomy' }, rich('**Lika stora bitar** är lika mycket. ')), rich('En **annan bit** är en skillnad eller en del.')));
        renderShapeControls(sub);
        setFoot({ go: { label: 'Kolla' }, hint: true });
        goFn = () => checkSub();
        hintFn = () => {
          play.hints++;
          const res = P.checkShape(p, sub, play.shape);
          if (play.hints === 1) setFoot({ text: res.ok ? 'Det ser bra ut! Tryck på Kolla.' : res.msg, hint: true, go: { label: 'Kolla' } });
          else setFoot({ text: sub.why, hint: true, go: { label: 'Kolla' } });
        };
      }
    } else {
      play.marks[sub.row] = new Set();
      if (demo) {
        play.committed[sub.group] = true;
        setHead(title, null);
        narrate(sub.why);
        dom.pl.work.replaceChildren();
        setFoot({ go: { label: 'Nästa steg', strong: true } });
        goFn = () => subDone();
      } else {
        setHead(title, sub.ask || 'Tryck på bitarna som ska markeras.');
        renderMarkCount(sub);
        setFoot({ go: { label: 'Kolla' }, hint: true });
        goFn = () => checkSub();
        hintFn = () => {
          play.hints++;
          if (play.hints === 1) setFoot({ text: sub.msg, hint: true, go: { label: 'Kolla' } });
          else setFoot({ text: sub.why, hint: true, go: { label: 'Kolla' } });
        };
      }
    }
    renderText();
    renderSteps();
    drawModel();
  }

  function renderShapeControls(sub) {
    const p = play.p;
    const list = h('div', { class: 'bm-shapes is-step' });
    for (const k of Object.keys(sub.rows)) {
      const rw = P.rowOf(p, k);
      const sh = play.shape[k];
      const stepper = (kind, n, label, min, max) => h('div', { class: 'bm-stepper' },
        h('span', { class: 'bm-stepper-label', text: label }),
        h('span', { class: 'bm-stepper-in' },
          h('button', { type: 'button', class: 'bm-stepbtn', 'data-on-click': 'bm:shape', 'data-row': k, 'data-kind': kind, 'data-d': '-1', 'aria-label': `${label}: en färre`, disabled: n <= min ? true : null, icon: 'minus' }),
          h('output', { class: 'bm-stepper-n', text: String(n), 'aria-live': 'polite' }),
          h('button', { type: 'button', class: 'bm-stepbtn', 'data-on-click': 'bm:shape', 'data-row': k, 'data-kind': kind, 'data-d': '1', 'aria-label': `${label}: en till`, disabled: n >= max ? true : null, icon: 'plus' })));
      list.append(h('div', { class: `bm-shape bm-c${rw.color}${play.badRow === k ? ' is-bad' : ''}`, 'data-row': k, role: 'group', 'aria-label': rw.label },
        h('span', { class: 'bm-shape-name', text: rw.label }),
        h('div', { class: 'bm-steppers' },
          stepper('bits', sh.bits, rw.under ? 'Lika stora delar' : 'Lika stora bitar', 1, 10),
          rw.under ? null : stepper('x', sh.x, 'Andra bitar', 0, 2))));
    }
    dom.pl.work.replaceChildren(list);
  }

  function shapeStep(k, kind, d) {
    if (!play || step() !== 'build') return;
    const sub = play.p.build[play.sub];
    if (sub.do !== 'shape' || !sub.rows[k]) return;
    const sh = play.shape[k];
    sh[kind] = Math.max(kind === 'bits' ? 1 : 0, Math.min(kind === 'bits' ? 10 : 2, sh[kind] + d));
    play.touched = true;
    play.badRow = null;
    renderShapeControls(sub);
    drawModel();
    // The buttons were drawn anew: the focus goes back to the one pressed, or
    // to its other half when that one can go no further.
    const at = sel => dom.pl.work.querySelector(sel);
    const b = at(`.bm-stepbtn[data-row="${k}"][data-kind="${kind}"][data-d="${d}"]`);
    const other = at(`.bm-stepbtn[data-row="${k}"][data-kind="${kind}"][data-d="${-d}"]`);
    if (b && !b.disabled) b.focus({ preventScroll: true });
    else if (other) other.focus({ preventScroll: true });
  }

  function renderMarkCount(sub) {
    const n = (play.marks[sub.row] || new Set()).size;
    dom.pl.work.replaceChildren(h('p', { class: 'bm-found' }, `Markerade: ${n}`, h('span', { class: 'bm-found-n', text: '  Tryck en gång till för att ta bort en markering.' })));
  }

  function onSvgTap(e) {
    if (!play) return;
    const t = e.target;
    const piece = t.closest ? t.closest('[data-piece]') : null;
    if (piece && step() === 'build') { markTap(piece.getAttribute('data-piece')); return; }
    const slot = t.closest ? t.closest('[data-slot]') : null;
    if (slot && (step() === 'place' || step() === 'ask')) slotTap(slot.getAttribute('data-slot'));
  }

  function markTap(pid) {
    const sub = play.p.build[play.sub];
    if (!sub || sub.do !== 'mark' || play.committed[sub.group]) return;
    const [k, j] = pid.split('.');
    if (k !== sub.row) return;
    const i = Number(j);
    const taken = Object.keys(play.committed).map(id => play.p.groups.find(g => g.id === id)).some(g => g && g.row === k && g.mark && g.pieces.includes(i));
    if (taken) { setFoot({ text: 'Den biten är redan markerad för något annat.', hint: true, go: { label: 'Kolla' } }); return; }
    const set = play.marks[k] || (play.marks[k] = new Set());
    if (set.has(i)) set.delete(i); else set.add(i);
    play.touched = true;
    renderMarkCount(sub);
    drawModel();
  }

  function checkSub() {
    const p = play.p;
    const sub = p.build[play.sub];
    const res = sub.do === 'shape' ? P.checkShape(p, sub, play.shape) : P.checkMark(p, sub, (play.marks[sub.row] || new Set()).size);
    if (!res.ok && !play.touched) {
      // Pressed before anything was drawn: that is no answer to count.
      setFoot({ text: sub.do === 'shape' ? 'Rita först: ge blocken rätt antal bitar med plus och minus.' : 'Tryck först på bitarna som ska markeras.', go: { label: 'Kolla' }, hint: true });
      return;
    }
    if (!res.ok) {
      play.wrong++;
      play.badRow = res.row || null;
      if (sub.do === 'shape') renderShapeControls(sub);
      setFoot({ text: `Inte riktigt. ${res.msg}`, state: 'bad', go: { label: 'Kolla' }, hint: true });
      return;
    }
    itemDone();
    if (sub.do === 'mark') { play.committed[sub.group] = true; play.marks[sub.row] = new Set(); }
    setFoot({ text: `${praise()} ${sub.why}`, state: 'good', go: { label: 'Nästa', strong: true } });
    goFn = () => subDone();
    dom.pl.work.replaceChildren();
    drawModel();
  }

  function subDone() {
    const p = play.p;
    play.sub++;
    if (play.sub < p.build.length) { enterSub(); setProgress(); return; }
    play.built = true;
    if (play.mode !== 'demo' && play.scoring) play.builtAlone = true;
    nextStep();
  }

  /* Steps 4 and 5: read again, and write in each number. */
  function enterPlace(said) {
    const p = play.p;
    const demo = play.mode === 'demo';
    if (play.fi >= p.facts.length) { nextStep(); return; }
    const f = p.facts[play.fi];
    play.wrong = 0;
    play.hints = 0;
    play.hl = null;
    play.bad = null;
    setHead(`${play.fi === 0 ? '4–5' : '5'}. Läs igen och skriv in det du vet`, demo ? null : `Var ska **${P.fmt(f.v)}** stå? Tryck på rätt ställe i modellen.`);
    renderText();
    renderSteps();
    if (demo) {
      play.values[placeOf(f)] = P.fmt(f.v);
      narrate(`${P.plain(p.text[f.s])} Vi skriver ${P.fmt(f.v)} ${P.slotAt(p, f.slot)}.`);
      setFoot({ go: { label: 'Nästa steg', strong: true } });
      goFn = () => { play.fi++; enterPlace(); setProgress(); };
    } else {
      setFoot(said ? { text: said, state: 'good', hint: true } : { hint: true });
      goFn = null;
      hintFn = () => {
        play.hints++;
        if (play.hints === 1) setFoot({ text: f.hint || `Läs meningen som lyser. Vad är ${P.fmt(f.v)}: ett helt block, en bit, flera bitar eller alla blocken tillsammans?`, hint: true });
        else { play.hl = placeOf(f); drawModel(); setFoot({ text: `${P.fmt(f.v)} ska stå där det lyser.`, hint: true }); }
      };
    }
    drawModel();
  }

  /* Where a number is drawn, and the question mark: where the pupil put it,
     or else its place's one name. */
  const placeOf = f => P.drawnAt(play.p, f.slot);
  const canonAsk = () => play.askedAt || placeOf(play.p.ask);

  function slotTap(sid) {
    const p = play.p;
    if (play.mode === 'demo') return;
    if (step() === 'place') {
      const f = p.facts[play.fi];
      if (!f) return;
      if (P.fits(p, f, sid)) {
        play.values[sid] = P.fmt(f.v);
        play.bad = null;
        itemDone();
        play.fi++;
        setProgress();
        renderText();
        const where = P.slotNoun(p, sid);
        if (play.fi < p.facts.length) {
          enterPlace(`${praise()} ${P.fmt(f.v)} är ${where}.`);
        } else {
          setFoot({ text: `${praise()} ${P.fmt(f.v)} är ${where}.`, state: 'good', go: { label: 'Nästa', strong: true } });
          goFn = () => nextStep();
          play.hl = null;
          drawModel();
        }
        return;
      }
      wrongSlot(sid, () => placeOf(f), f.hint || `Läs meningen igen: vad är ${P.fmt(f.v)}?`);
      return;
    }
    if (step() === 'ask') {
      if (play.askedAt) return;
      if (P.fits(p, p.ask, sid)) {
        play.values[sid] = '?';
        play.askedAt = sid;
        play.bad = null;
        itemDone();
        setFoot({ text: `${praise()} Vi söker ${P.slotNoun(p, sid)}.`, state: 'good', go: { label: 'Nästa', strong: true } });
        goFn = () => nextStep();
        drawModel();
        return;
      }
      wrongSlot(sid, canonAsk, 'Läs frågan igen. Vad ska du ta reda på?');
    }
  }

  function wrongSlot(sid, where, hint) {
    const p = play.p;
    play.wrong++;
    play.bad = sid;
    const has = play.values[sid];
    let text = has !== undefined ? `Där står redan ${has}. ` : `Inte där, det är ${P.slotNoun(p, sid)}. `;
    text += hint;
    if (play.wrong >= 2) { play.hl = where(); text += ' Titta där det lyser.'; }
    setFoot({ text, state: 'bad', hint: true });
    drawModel();
    setTimeout(() => { if (play && play.bad === sid) { play.bad = null; drawModel(); } }, 900);
  }

  /* Step 7: the lines of working, one at a time. */
  function enterCalc() {
    const p = play.p;
    const demo = play.mode === 'demo';
    setHead(`7. ${P.STEPS[6].title}`, demo ? null : 'Använd modellen. Skriv in vad varje rad blir.');
    if (play.ci === 0) while (play.ci < p.calc.length && p.calc[play.ci].given) play.ci++;
    renderCalc();
    if (demo) {
      play.ci = p.calc.length;
      renderCalc();
      narrate(`Nu räknar vi med hjälp av bilden. ${p.calc.map(l => (l.given ? `${l.left} är ${P.fmt(l.v)}.` : `${l.left}: ${l.show} = ${P.fmt(l.v)}.`)).join(' ')}`);
      setFoot({ go: { label: 'Nästa steg', strong: true } });
      goFn = () => nextStep();
    } else {
      setFoot({ go: { label: 'Kolla' }, hint: true });
      goFn = () => checkCalc();
      hintFn = () => {
        play.hints++;
        const ln = p.calc[play.ci];
        if (!ln) return;
        if (play.hints === 1) setFoot({ text: ln.hint || 'Titta på modellen. Vad vet du redan?', hint: true, go: { label: 'Kolla' } });
        else { play.calcShown[play.ci] = true; renderCalc(); setFoot({ text: `Räkna ${ln.show}.`, hint: true, go: { label: 'Kolla' } }); }
      };
      focusInput();
    }
    drawModel();
  }

  function renderCalc() {
    const p = play.p;
    const list = h('div', { class: 'bm-calc' });
    p.calc.forEach((ln, i) => {
      if (i > play.ci) return;
      if (i < play.ci || ln.given) { list.append(lineEl(ln, ln.given ? ' is-given' : '')); return; }
      const row = h('div', { class: 'bm-cline is-now' },
        h('span', { class: 'bm-cleft', text: ln.left }),
        h('span', { class: 'bm-carrow', text: '→', 'aria-hidden': 'true' }));
      if (play.calcShown[i]) row.append(h('span', { class: 'bm-cshow', text: `${ln.show} =` }));
      const inp = h('input', { type: 'text', class: 'bm-input', inputmode: 'numeric', maxlength: '12', autocomplete: 'off', 'aria-label': `${ln.left}: skriv vad det blir`, 'data-line': String(i), spellcheck: 'false' });
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) checkCalc(); } });
      row.append(inp);
      list.append(row);
    });
    dom.pl.work.replaceChildren(list);
  }

  /* To the field at once, where that brings up no keyboard over the model;
     and the field clear of the footer. */
  function focusInput() {
    play.drawing = false;
    showKeys();
    const inp = dom.pl.work.querySelector('input.bm-input');
    if (!inp) return;
    if (wantsKeys() || matchMedia('(pointer: fine)').matches) inp.focus({ preventScroll: true });
    inp.scrollIntoView({ block: 'nearest' });
  }

  function checkCalc() {
    const p = play.p;
    const ln = p.calc[play.ci];
    if (!ln) return;
    const inp = dom.pl.work.querySelector(`input[data-line="${play.ci}"]`);
    const val = P.parseNumber(inp ? inp.value : '');
    if (val === null) { setFoot({ text: 'Skriv ett tal.', go: { label: 'Kolla' }, hint: true }); return; }
    if (val === ln.v) {
      itemDone();
      play.ci++;
      while (play.ci < p.calc.length && p.calc[play.ci].given) play.ci++;
      setProgress();
      renderCalc();
      if (play.ci >= p.calc.length) {
        setFoot({ text: `${praise()} Nu har du räknat klart.`, state: 'good', go: { label: 'Nästa', strong: true } });
        goFn = () => nextStep();
      } else {
        setFoot({ text: `${praise()} Nästa rad.`, state: 'good', go: { label: 'Kolla' }, hint: true });
        goFn = () => checkCalc();
        focusInput();
      }
      return;
    }
    play.wrong++;
    if (play.wrong >= 3) {
      play.calcShown[play.ci] = true;
      setFoot({ text: `Det blir ${ln.show} = ${P.fmt(ln.v)}. Skriv in det och gå vidare.`, state: 'bad', go: { label: 'Kolla' }, hint: true });
      renderCalc();
      focusInput();
      return;
    }
    if (play.wrong === 2) { play.calcShown[play.ci] = true; renderCalc(); focusInput(); }
    setFoot({ text: play.wrong === 1 ? `Inte riktigt. ${ln.hint || 'Titta på modellen igen.'}` : `Inte riktigt. Räkna ${ln.show}.`, state: 'bad', go: { label: 'Kolla' }, hint: true });
  }

  /* Step 8: the answer, in a sentence, with a field where its number goes. */
  function answerField() {
    const inp = h('input', { type: 'text', class: 'bm-input bm-answer-input', inputmode: 'numeric', maxlength: '12', autocomplete: 'off', 'aria-label': 'Svaret', spellcheck: 'false' });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) press(); } });
    return answerEl(play.p, inp);
  }

  function enterAnswer() {
    const p = play.p;
    const demo = play.mode === 'demo';
    setHead(`8. ${P.STEPS[7].title}`, demo ? null : 'Skriv svaret i meningen. Titta var frågetecknet står.');
    if (demo) {
      play.answered = true;
      play.values[canonAsk()] = P.fmt(p.answer.v);
      dom.pl.work.replaceChildren(answerEl(p), checkLine(p));
      narrate(`Frågetecknet blev ${P.fmt(p.answer.v)}. Är det rimligt? ${p.check}`);
      setFoot({ go: { label: 'Nästa', strong: true } });
      goFn = () => nextStep();
      drawModel();
      return;
    }
    dom.pl.work.replaceChildren(workEl(p), answerField());
    setFoot({ go: { label: 'Kolla' }, hint: true });
    goFn = () => checkAnswer();
    hintFn = () => {
      play.hints++;
      if (play.hints === 1) setFoot({ text: 'Läs frågan igen. Vilket av talen du har räknat ut svarar på den?', hint: true, go: { label: 'Kolla' } });
      else setFoot({ text: 'Titta var frågetecknet står i modellen. Hur mycket är det?', hint: true, go: { label: 'Kolla' } });
    };
    drawModel();
    focusInput();
  }

  const checkLine = p => h('p', { class: 'bm-check' }, h('span', { icon: 'check' }), h('span', { text: p.check }));

  function readAnswer() {
    const inp = dom.pl.work.querySelector('input.bm-answer-input');
    return P.parseNumber(inp ? inp.value : '');
  }

  function trapFor(val) {
    const t = play.p.answer.traps || {};
    return t[String(val)] || null;
  }

  function checkAnswer() {
    const p = play.p;
    const val = readAnswer();
    if (val === null) { setFoot({ text: 'Skriv ett tal i svaret.', go: { label: 'Kolla' }, hint: true }); return; }
    if (val === p.answer.v) {
      itemDone();
      answeredRight();
      return;
    }
    play.wrong++;
    const trap = trapFor(val);
    if (play.wrong >= 3) {
      setFoot({ text: `Svaret är ${P.fmt(p.answer.v)}. ${trap || ''} Skriv in det, så går vi vidare.`, state: 'bad', go: { label: 'Kolla' } });
      return;
    }
    setFoot({ text: `Inte riktigt. ${trap || 'Läs frågan igen och titta var frågetecknet står i modellen.'}`, state: 'bad', go: { label: 'Kolla' }, hint: true });
  }

  /* A problem of the run is over: how it went is noted, and it counts. how:
     as blockmodellen-game.js has it; answer: what was answered. */
  function noteResult(how, answer) {
    const p = play.p;
    play.answered = true;
    play.values[canonAsk()] = P.fmt(p.answer.v);
    run.results.push({ n: run.i, how, answer });
    if (!reread()) return;
    const res = G.solved(store, today(), {
      type: p.type, tid: p.tid, counts: play.counts, first: play.counts && how === 'first', built: !!play.builtAlone && play.mode === 'guided',
    }, CTX);
    save();
    run.badges = run.badges.concat(res.badges);
    renderStats();
    setProgress();
    keepRun();
  }
  const goOn = () => ({ label: run.i + 1 >= run.screens.length ? 'Klar' : 'Nästa uppgift', strong: true });

  /* The answer is right: the question mark becomes the answer, the working
     and the check are shown. */
  function answeredRight() {
    const p = play.p, a = p.answer;
    const clean = run.items.slice(run.itemsAt).every(Boolean);
    noteResult(play.helped ? 'help' : (play.counts ? play.firstAnswer : clean) ? 'first' : 'later', a.v);
    showWorked();
    setFoot({ text: `${praise()} ${a.pre ? `${a.pre} ` : ''}${P.fmt(a.v)} ${a.post}`, state: 'good', go: goOn() });
    goFn = nextScreen;
    hintFn = null;
  }
  /* The whole of a problem that has its answer: the model as it can be
     drawn, the working, the answer and the check; and the pupil's own
     drawing, where there is one, to hold beside it. */
  function showWorked() {
    const p = play.p;
    const alone = play.steps.includes('solve');
    dom.pl.head.hidden = alone;
    dom.pl.help.hidden = true;
    dom.pl.work.replaceChildren(...(alone ? [h('h2', { class: 'bm-caption', text: 'Så här kan du räkna' })] : []), workEl(p), answerEl(p), checkLine(p));
    const mine = O.decode(run.sketches[run.i] || '');
    play.board = null;
    dom.pl.sketch.hidden = !mine || O.isBlank(mine);
    if (!dom.pl.sketch.hidden) dom.pl.sketch.replaceChildren(h('h3', { text: 'Din modell' }), h('div', { class: 'bm-stage' }, sizedSvg(O.view(mine), 'bm-model')));
    renderText();
    drawModel();
  }

  /* ── The answer first ─────────────────────────────────────────────────── */

  const solveFoot = o => setFoot(Object.assign({ go: { label: 'Kolla' }, hint: true }, o, { alt: { label: 'Steg för steg', fn: startHelp, strong: !!o.strong } }));

  function enterSolve() {
    const p = play.p;
    setHead('Lös uppgiften', play.mode === 'mixed' ? `Modellen: **${typeOf(p.type).title}**. Rita den, här eller på papper, och skriv svaret i meningen.` : 'Rita modellen, här eller på papper, och skriv svaret i meningen.');
    dom.pl.work.replaceChildren(answerField());
    openSketch(roomy());
    solveFoot({});
    goFn = checkSolve;
    hintFn = () => {
      play.hints++;
      play.firstAnswer = false;
      solveFoot(play.hints === 1 ? { text: p.tip || SOLVE_HINT[p.type] } : { text: 'Tryck på Steg för steg, så går vi igenom det tillsammans.', strong: true });
    };
    drawModel();
    focusInput();
  }

  function checkSolve() {
    const p = play.p;
    const val = readAnswer();
    if (val === null) { solveFoot({ text: 'Skriv ett tal i svaret.' }); return; }
    if (val === p.answer.v) {
      play.firstAnswer = play.firstAnswer && play.wrong === 0;
      run.items.push(play.firstAnswer);
      drawWhole();
      answeredRight();
      return;
    }
    play.wrong++;
    play.firstAnswer = false;
    if (play.wrong >= 3) {
      run.items.push(false);
      drawWhole();
      noteResult('shown', val);
      showWorked();
      setFoot({ text: `Svaret är ${P.fmt(p.answer.v)}. Titta på modellen och räkningen, så går det bättre nästa gång.`, state: 'bad', go: goOn() });
      goFn = nextScreen;
      hintFn = null;
      return;
    }
    solveFoot({ text: `Inte riktigt. ${trapFor(val) || (play.wrong === 1 ? 'Försök igen, eller rita modellen.' : 'Ta det steg för steg. Det brukar hjälpa.')}`, state: 'bad', strong: play.wrong >= 2 });
  }
  /* The model as it would be on paper, all of it written in. */
  function drawWhole() {
    const p = play.p;
    play.built = true;
    p.who.forEach((_, i) => play.found.add(i));
    for (const f of p.facts) play.values[placeOf(f)] = P.fmt(f.v);
  }

  /* "Steg för steg": the steps from 2, and then the answer. */
  function startHelp() {
    Object.assign(play, {
      helped: true, firstAnswer: false, scoring: false, from: share(),
      steps: ['who', 'build', 'place', 'ask', 'calc', 'answer', 'done'], si: 0,
      found: new Set(), shape: {}, sub: 0, marks: {}, committed: {}, built: false, values: {}, fi: 0, ci: 0, askedAt: null, calcShown: {}, board: null,
    });
    run.items.push(false);
    enterStep();
    setProgress();
  }

  function chooseModel(type) {
    const p = play.p;
    if (step() !== 'choose') return;
    const btn = dom.pl.work.querySelector(`.bm-choice[data-type="${type}"]`);
    if (type === p.type) {
      run.items.push(play.wrong === 0 && play.hints === 0);
      if (btn) btn.classList.add('is-right');
      setFoot({ text: `${praise()} ${typeOf(type).title}: ${TYPE_HINT[type]}`, state: 'good', go: { label: 'Nästa', strong: true } });
      goFn = nextStep;
      for (const b of dom.pl.work.querySelectorAll('.bm-choice')) b.disabled = true;
      return;
    }
    play.wrong++;
    if (btn) { btn.classList.add('is-wrong'); stepAside(btn); btn.disabled = true; }
    setFoot({ text: play.wrong >= 2 ? TYPE_HINT[p.type] : 'Inte den. Läs uppgiften igen: vad är det som händer?', state: 'bad', hint: true });
  }

  /* ── The pupil's own drawing beside a problem ─────────────────────────── */

  const roomy = () => matchMedia('(min-width: 1000px) and (min-height: 600px)').matches;

  /* The board, open where there is room for it beside the problem and where
     something has been drawn already; else a button that opens it. What is
     drawn is never counted, neither for nor against. */
  function openSketch(on) {
    const mine = O.decode(run.sketches[run.i] || '');
    const box = dom.pl.sketch;
    box.hidden = false;
    if (!on && !mine) {
      play.board = null;
      box.replaceChildren(h('button', { type: 'button', class: 'bm-btn bm-btn-quiet bm-sketch-open', 'data-on-click': 'bm:sketch' }, h('span', { icon: 'pencil' }), 'Rita modellen här'));
      return;
    }
    play.board = BM_BOARD.create({
      own: mine, keys: () => (wantsKeys() ? 'page' : false),
      change: m => { if (run) { run.sketches[run.i] = O.encode(m); keepRun(); } },
    });
    box.replaceChildren(h('div', { class: 'bm-sketch-head' }, h('h3', { text: 'Din modell' }),
      play.mode === 'test' ? null : h('button', { type: 'button', class: 'bm-btn bm-btn-quiet bm-btn-small', 'data-on-click': 'bm:checkSketch', text: 'Kolla modellen' })), play.board.el);
  }
  function checkSketch() {
    if (!play || !play.board || step() !== 'solve') return;
    const s = BM_BOARD.sayBeside(play.board.own(), play.p);
    solveFoot({ text: s.text, state: s.state });
  }

  /* ── A test ───────────────────────────────────────────────────────────── */

  /* The answer and nothing else, and no word on it: what is written is kept
     as it is typed, and any of the problems can be gone back to until the
     test is handed in. */
  function enterTest() {
    const i = run.i;
    setHead(`Uppgift ${i + 1}`, 'Skriv svaret i meningen. Rita modellen om du vill, här eller på papper.');
    const line = answerField();
    const inp = line.querySelector('input');
    inp.value = run.typed[i] !== undefined ? run.typed[i] : run.answers[i] !== undefined ? O.show(run.answers[i]) : '';
    inp.addEventListener('input', () => {
      run.typed[i] = inp.value;
      const v = P.parseNumber(inp.value);
      if (v === null) delete run.answers[i]; else run.answers[i] = v;
      testFoot();
      renderTestNav();
      keepRun();
    });
    dom.pl.work.replaceChildren(line);
    openSketch(roomy());
    testFoot();
    drawModel();
    focusInput();
  }
  function testFoot() {
    const i = run.i, last = i === run.screens.length - 1;
    const odd = (run.typed[i] || '').trim() !== '' && run.answers[i] === undefined;
    setFoot({
      text: odd ? 'Det där går inte att läsa som ett tal.' : '',
      go: last ? { label: 'Lämna in', strong: true } : { label: 'Nästa' },
      alt: i > 0 ? { label: 'Förra', fn: () => goTo(i - 1) } : null,
    });
    goFn = last ? askHandIn : () => goTo(i + 1);
    hintFn = null;
  }
  function renderTestNav() {
    dom.testNav.replaceChildren(...run.screens.map((_, i) => {
      const has = run.answers[i] !== undefined;
      return h('button', {
        type: 'button', class: `bm-navno${has ? ' is-done' : ''}`, 'aria-current': i === run.i ? 'step' : null,
        'data-on-click': 'bm:goto', 'data-i': String(i), 'aria-label': `Uppgift ${i + 1}${has ? ', har ett svar' : ''}`, text: String(i + 1),
      });
    }));
  }
  function goTo(i) {
    if (!run || run.kind !== 'test' || !run.screens[i]) return;
    run.i = i;
    showScreen();
  }
  function askHandIn() {
    const left = run.screens.filter((_, i) => run.answers[i] === undefined).length;
    ask('Lämna in provet?', left ? `${left === 1 ? 'En uppgift har' : `${left} uppgifter har`} inget svar än. Du får veta hur det gick när du har lämnat in.` : 'Alla uppgifter har ett svar. Du får veta hur det gick när du har lämnat in.', 'Lämna in', 'Inte än', handIn);
  }
  function handIn() {
    if (!run || run.kind !== 'test' || !reread()) return;
    if (doneElsewhere()) { goHome(); return; }
    run.results = [];
    run.items = [];
    run.screens.forEach((sc, n) => {
      const p = P.make(sc.tid, sc.seed, sc.own);
      const v = run.answers[n];
      const right = v === p.answer.v;
      run.items.push(right);
      run.results.push({ n, how: right ? 'first' : v === undefined ? 'none' : 'wrong', answer: v === undefined ? null : v });
      run.badges = run.badges.concat(G.solved(store, today(), { type: p.type, tid: p.tid, counts: true, first: right, wrong: !right }, CTX).badges);
    });
    save();
    finishRun();
  }

  /* ── The end of a run ─────────────────────────────────────────────────── */

  function finishRun() {
    stopSpeech();
    const r = run;
    const n = r.items.length, firstN = r.items.filter(Boolean).length;
    const right = r.results.filter(q => q.how === 'first').length;
    // what was answered first, and not right the first time, can be practised again
    const missed = r.results.filter(q => q.how !== 'first' && ['solve', 'mixed', 'test'].includes(r.screens[q.n].mode)).map(q => r.screens[q.n].tid);
    const out = {
      kind: r.kind, id: r.id, type: r.type, level: r.level, way: r.way, title: runTitle(r), items: n, first: firstN, right,
      problems: r.results.length, missed, results: r.results, screens: r.screens, badges: r.badges.slice(),
    };
    if (!reread()) return;
    store.open = null;
    let res = { badges: [] };
    if (r.kind === 'lesson') {
      const L = P.lessonById[r.id];
      res = G.finishLesson(store, r.id, n ? firstN / n : 1, today(), {
        steps: L.kind === 'steps' && n >= 8 && r.items.slice(0, 8).every(Boolean), mixed: L.kind === 'mixed', hard: !!L.hard,
      }, CTX);
    } else if (r.kind === 'test') res = G.finishTest(store, right, r.screens.length, today(), CTX);
    else res.streak = G.touch(store, today());
    save();
    lastFinish = Object.assign(out, res, { badges: out.badges.concat(res.badges) });
    play = null;
    // the address of a run that is over would begin it again
    setAddress(tabHash(), 'keep');
    renderFinish(lastFinish);
    renderStats();
    show('finish');
    dom.finish.querySelector('h2').focus({ preventScroll: true });
    fitSoon();
  }

  function renderFinish(f) {
    const lesson = f.kind === 'lesson', test = f.kind === 'test';
    const btn = (cls, action, text, more) => h('button', Object.assign({ type: 'button', class: `bm-btn ${cls}`, 'data-on-click': action, text }, more));
    const tile = (big, small, isNew) => h('div', { class: `bm-tile${isNew ? ' is-new' : ''}` }, h('span', { class: 'bm-tile-big', text: big }), h('small', { text: small }));
    const kids = [];
    if (!test || f.right === f.problems) {
      kids.push(h('div', { class: 'bm-confetti', 'aria-hidden': 'true' }, ...Array.from({ length: 26 }, (_, i) => {
        const c = h('i');
        c.style.setProperty('--x', `${(i * 61.8) % 100}%`);
        c.style.setProperty('--d', `${((i * 7) % 13) * 0.09}s`);
        c.style.setProperty('--t', `${2.2 + ((i * 5) % 11) * 0.11}s`);
        c.style.setProperty('--r', `${(i * 47) % 360}deg`);
        return c;
      })));
    }
    kids.push(mascot('is-cheer'));
    kids.push(h('h2', { tabindex: '-1', text: lesson ? (f.stars === 3 ? 'Toppen!' : 'Bra jobbat!') : test ? (f.right === f.problems ? 'Alla rätt!' : `${f.right} av ${f.problems} rätt`) : 'Bra tränat!' }));
    kids.push(h('p', { class: 'bm-finish-sub', text: f.title }));
    if (lesson) {
      const st = h('div', { class: 'bm-finish-stars', role: 'img', 'aria-label': `${f.stars} av 3 stjärnor` });
      for (let i = 0; i < 3; i++) {
        const s = h('span', { class: `bm-star${i < f.stars ? ' is-on' : ''}`, icon: 'star' });
        s.style.setProperty('--k', String(i));
        st.append(s);
      }
      kids.push(st);
    }
    const streak = G.streakNow(store, today());
    kids.push(h('div', { class: 'bm-finish-tiles' },
      f.items && !test ? tile(`${f.first}/${f.items}`, 'rätt på första försöket') : null,
      tile(String(streak), streak === 1 ? 'dag i rad' : 'dagar i rad', f.streak && f.streak.grew),
      f.problems ? tile(String(test ? f.right : f.problems), (test ? f.right : f.problems) === 1 ? 'löst uppgift' : 'lösta uppgifter') : null));
    kids.push(h('p', { class: 'bm-unkept', hidden: unkept.size ? null : true, text: dom.unkept.textContent }));
    if (lesson && f.best > f.stars) kids.push(h('p', { class: 'bm-finish-note', text: `Ditt bästa på den här lektionen är ${f.best} stjärnor.` }));
    if (f.badges.length) {
      kids.push(h('p', { class: 'bm-finish-note', text: f.badges.length === 1 ? 'Nytt märke!' : 'Nya märken!' }));
      kids.push(h('div', { class: 'bm-finish-badges' }, ...f.badges.map(b => R.badgeEl(b, today(), true, today()))));
    }
    const nx = lesson ? nextLesson() : null;
    const missed = f.missed.length;
    const again = lesson ? 'Igen' : test ? 'Ett nytt prov' : 'Fler uppgifter';
    // one of them is what to do next
    const main = nx ? 'next' : missed ? 'missed' : lesson ? null : 'again';
    kids.push(h('div', { class: 'bm-finish-btns' },
      main === 'again' ? null : btn('bm-btn-quiet', 'bm:again', again),
      missed ? btn(main === 'missed' ? 'bm-btn-go' : 'bm-btn-quiet', 'bm:missed', `Öva på ${missed === 1 ? 'den' : 'dem'} du missade`) : null,
      nx ? btn('bm-btn-go', 'bm:lesson', `Nästa: ${nx.unit === P.lessonById[f.id].unit ? nx.title : unitOf(nx).title}`, { 'data-id': nx.id }) : null,
      main === 'again' ? btn('bm-btn-go', 'bm:again', again) : null,
      btn(main ? 'bm-btn-quiet' : 'bm-btn-go', 'bm:home', 'Till start')));
    if (f.results.length) {
      kids.push(R.review(f.results.map(q => { const sc = f.screens[q.n]; return { p: P.make(sc.tid, sc.seed, sc.own), how: q.how, answer: q.answer }; }), test));
    }
    dom.finish.replaceChildren(...kids.filter(Boolean));
  }

  /* ── Dialogs ──────────────────────────────────────────────────────────── */

  function openDialog(d) {
    if (typeof d.showModal === 'function') { if (!d.open) d.showModal(); } else d.setAttribute('open', '');
    fitSoon();
  }
  function closeDialogs() {
    for (const d of document.querySelectorAll('.bm-dialog[open]')) { if (typeof d.close === 'function') d.close(); else d.removeAttribute('open'); }
  }

  /* How it is going: the days, the kinds, the tests, the badges. */
  function renderProgress() {
    const streak = G.streakNow(store, today());
    const got = Object.keys(store.badges).length;
    const tile = (big, small) => h('div', { class: 'bm-tile' }, h('span', { class: 'bm-tile-big', text: String(big) }), h('small', { text: small }));
    dom.badgeBody.replaceChildren(
      h('div', { class: 'bm-summary' },
        tile(streak, `${streak === 1 ? 'dag' : 'dagar'} i rad${store.streak.best > streak ? ` (bästa: ${store.streak.best})` : ''}`),
        tile(G.totalStars(store), G.totalStars(store) === 1 ? 'stjärna' : 'stjärnor'), tile(store.solved, store.solved === 1 ? 'löst uppgift' : 'lösta uppgifter')),
      h('h3', { text: 'Dagar du har övat' }), R.calendar(store, today()),
      h('h3', { text: 'Rätt på första försöket' }), R.kinds(store),
      ...(store.tests.length ? [h('h3', { text: 'Dina senaste prov' }), R.tests(store, today())] : []),
      h('h3', { text: `Märken (${got} av ${G.BADGES.length})` }),
      h('div', { class: 'bm-badgegrid' }, ...G.BADGES.map(b => R.badgeEl(b, store.badges[b.id], false, today()))));
  }

  function renderSettings() {
    const s = store.settings;
    if (!halfTyped()) dom.setName.value = s.name;
    dom.setName.defaultValue = s.name;
    for (const r of document.querySelectorAll('input[name="bm-pron"]')) r.checked = r.value === s.pron;
    for (const r of document.querySelectorAll('input[name="bm-pad"]')) r.checked = r.value === s.pad;
    dom.setSpeech.checked = s.speech;
    dom.speechNote.textContent = voice ? '' : 'Den här webbläsaren har ingen svensk röst, så knappen syns inte.';
  }

  function setting(e, el) {
    const name = el.getAttribute('name');
    // The number keys and the voice are the device's, whoever practises here.
    if (!reread() && !['bm-pad', 'bm-speech'].includes(name)) return;
    const s = store.settings;
    if (name === 'bm-name') { s.name = G.cleanName(el.value); el.value = s.name; el.defaultValue = s.name; }
    else if (name === 'bm-pron') s.pron = el.value;
    else if (name === 'bm-pad') { s.pad = el.value; showKeys(); if (tab === 'own' && view === 'home') rita.board().refresh(); }
    else if (name === 'bm-speech') { s.speech = el.checked; if (!s.speech) stopSpeech(); renderSpeak(); }
    save();
  }

  /* A question with two answers; with one, a word from the page. */
  function ask(title, text, yes, no, fn) {
    dom.askTitle.textContent = title;
    dom.askText.textContent = text;
    dom.askYes.textContent = yes;
    dom.askNo.textContent = no || '';
    dom.askNo.hidden = !no;
    askFn = fn || null;
    openDialog(dom.ask);
  }

  /* The cheat sheet beside a problem: the kind it is of. Where the kind is
     what is asked for, or was not said, all nine of them in short. */
  function openCheat() {
    const all = !play || step() === 'choose' || (run && run.kind === 'practice' && !typeOf(run.type) && run.type !== 'mix');
    dom.cheatBody.replaceChildren(all ? S.choosing() : S.beside(play.p.type));
    openDialog(dom.cheatBox);
  }

  /* ── A link to be sent ────────────────────────────────────────────────── */

  function showLink(title, text, url) {
    dom.linkTitle.textContent = title;
    dom.linkText.textContent = text;
    dom.linkUrl.value = url;
    dom.linkSay.textContent = '';
    dom.linkShare.hidden = typeof navigator.share !== 'function';
    openDialog(dom.link);
    dom.linkUrl.focus();
    dom.linkUrl.select();
  }
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(dom.linkUrl.value);
      dom.linkSay.textContent = 'Länken är kopierad.';
    } catch (e) {
      dom.linkUrl.focus();
      dom.linkUrl.select();
      dom.linkSay.textContent = 'Webbläsaren lät inte sidan kopiera. Länken är markerad: kopiera den själv.';
    }
  }
  async function shareLink() {
    try { await navigator.share({ title: dom.linkTitle.textContent, url: dom.linkUrl.value }); } catch (e) { /* the pupil thought better of it */ }
  }

  /* What has been done, to another device: it stands in the link itself. */
  function moveLink() {
    const text = btoa(JSON.stringify(G.carry(store))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    closeDialogs();
    showLink('Flytta till en annan enhet', 'Öppna länken på den andra datorn, plattan eller telefonen. Stjärnor, märken och dagar läggs ihop med det som finns där. Namnet och dina egna modeller följer inte med.', `${location.href.split('#')[0]}#flytta=${text}`);
  }
  function takeProgress(text) {
    let other = null;
    try { other = G.uncarry(JSON.parse(atob(text.replace(/-/g, '+').replace(/_/g, '/')))); } catch (e) { /* cut short, or none of the page's */ }
    if (!other) { ask('Länken gick inte att läsa', 'Den kan ha blivit avklippt på vägen. Gör en ny på den andra enheten, under Inställningar.', 'Stäng'); return; }
    const n = Object.keys(other.lessons).length, b = Object.keys(other.badges).length;
    ask('Hämta det du gjort på en annan enhet?', `I länken finns ${n} ${n === 1 ? 'klar lektion' : 'klara lektioner'}, ${other.solved} ${other.solved === 1 ? 'löst uppgift' : 'lösta uppgifter'} och ${b} ${b === 1 ? 'märke' : 'märken'}. Det läggs ihop med det som finns här, och inget försvinner.`, 'Hämta', 'Avbryt', () => {
      if (!reread()) return;
      store = G.merge(store, other, today(), CTX);
      save();
      renderHome();
    });
  }
  function takeModel(text) {
    tab = 'own';
    goHome({ stay: true });
    setAddress(tabHash());
    rita.take(text);
  }

  /* ── On paper ─────────────────────────────────────────────────────────── */

  /* A button puts something on the paper and asks for the printer; where
     the browser's own menu is used, it is what is on screen. */
  function printNow(fill) {
    closeDialogs();
    fill();
    printing = Date.now();
    setTimeout(() => window.print(), 60);
  }
  function fillPaper() {
    if (printing && Date.now() - printing < 60000) return;
    if (view === 'lesson' && play) {
      const mine = play.board ? play.board.own() : null;
      const model = play.answered ? P.doneModel(play.p, true)
        : mine && !O.isBlank(mine) ? O.view(mine)
          : ['solve', 'choose', 'test'].includes(step()) ? null : Object.assign(modelNow(), { targets: false, hl: null, bad: null });
      BM_PAPER.task(play.p, { title: runTitle(run), model, done: play.answered });
    } else if (view === 'home' && tab === 'own' && rita.drawn()) BM_PAPER.own(rita.own());
    else BM_PAPER.sheet();
  }

  /* New problems on paper: which, how many, how hard, and the answers. */
  const sheet = { type: 'mix', n: 3, level: null, key: true };
  function openWork() {
    if (!sheet.level) sheet.level = store.settings.level;
    const pick = h('select', { id: 'bm-work-type', class: 'bm-select' }, h('option', { value: 'mix', text: 'Blandade uppgifter' }), ...P.TYPES.map(t => h('option', { value: t.id, text: t.title })));
    pick.value = sheet.type;
    pick.addEventListener('change', () => { sheet.type = pick.value; });
    const key = h('input', { type: 'checkbox', id: 'bm-work-key' });
    key.checked = sheet.key;
    key.addEventListener('change', () => { sheet.key = key.checked; });
    dom.workBody.replaceChildren(
      h('p', { text: 'Nya uppgifter att lösa med penna, med plats att rita modellen till varje.' }),
      h('label', { class: 'bm-field', for: 'bm-work-type' }, h('span', { text: 'Sort' }), pick),
      h('div', { class: 'bm-field' }, h('span', { text: 'Antal' }), seg({ label: 'Antal', name: 'work-n', value: sheet.n, action: 'bm:workN', options: [[3, '3'], [6, '6'], [9, '9']] })),
      h('div', { class: 'bm-field' }, h('span', { text: 'Svårighet' }), seg({ label: 'Svårighet', name: 'work-level', value: sheet.level, action: 'bm:workLevel', options: LEVELS })),
      h('label', { class: 'bm-tick' }, key, h('span', {}, 'Facit på ett eget blad', h('small', { text: 'Med modell, uträkning och svar till varje uppgift.' }))),
      h('div', { class: 'bm-dialog-foot' }, h('button', { type: 'button', class: 'bm-btn bm-btn-go', 'data-on-click': 'bm:printWork' }, h('span', { icon: 'print' }), 'Skriv ut')));
    openDialog(dom.work);
  }
  function printWork() {
    const list = pickItems(sheet.type, sheet.n, sheet.level).map(it => P.make(it[0], it[1] || newSeed(), own()));
    printNow(() => BM_PAPER.work(list, { title: sheet.type === 'mix' ? 'Blandade uppgifter' : typeOf(sheet.type).title, key: sheet.key }));
  }

  /* ── Reading aloud ────────────────────────────────────────────────────── */

  function speechApi() { return voiceTest || (typeof speechSynthesis !== 'undefined' ? speechSynthesis : null); }

  function pickVoice() {
    const api = speechApi();
    if (!api || typeof api.getVoices !== 'function') { voice = null; return; }
    const voices = api.getVoices() || [];
    voice = voices.find(v => /^sv[-_]SE/i.test(v.lang)) || voices.find(v => /^sv\b/i.test(v.lang)) || null;
    renderSpeak();
    if (dom.setSpeech && dom.settings.open) renderSettings();
  }

  /* The problem read aloud; pressed again while it is, it stops. */
  function speak() {
    const api = speechApi();
    if (!api || !play || !voice) return;
    if (speaking) { stopSpeech(); return; }
    api.cancel();
    const u = new SpeechSynthesisUtterance(P.plainText(play.p, true));
    try { u.voice = voice; } catch (e) { /* a voice the browser did not make: the language will do */ }
    u.lang = voice.lang;
    u.rate = 0.92;
    const over = () => { if (speaking === u) { speaking = null; renderSpeak(); } };
    u.onend = over;
    u.onerror = over;
    speaking = u;
    renderSpeak();
    api.speak(u);
  }
  function stopSpeech() {
    const api = speechApi();
    speaking = null;
    try { if (api) api.cancel(); } catch (e) { /* nothing to stop */ }
    renderSpeak();
  }

  /* ── Actions ──────────────────────────────────────────────────────────── */

  const data = (el, name) => el.getAttribute(`data-${name}`);
  /* The run that was left, or the one just done, from the beginning. */
  function anew(r, fresh) {
    if (r.kind === 'lesson') return startLesson(r.id, fresh);
    if (r.kind === 'test') return startPractice('test');
    return startPractice(r.type, { level: r.level, way: r.way, tids: r.screens.map(s => s.tid) });
  }

  const actions = {
    'bm:tab': (e, el) => openTab(data(el, 'tab')),
    'bm:lesson': (e, el) => { closeDialogs(); startLesson(data(el, 'id')); },
    'bm:practice': (e, el) => { closeDialogs(); startPractice(data(el, 'type'), { resume: data(el, 'type') === 'test' }); },
    'bm:resume': () => resume(),
    'bm:restart': () => { const left = store.open; store.open = null; if (left && !anew(left, true)) store.open = left; },
    'bm:level': (e, el) => { if (!reread()) return; store.settings.level = Number(data(el, 'value')); setSeg('level', store.settings.level); save(); },
    'bm:way': (e, el) => { if (!reread()) return; store.settings.way = data(el, 'value') === 'draw' ? 'draw' : 'solve'; setSeg('way', store.settings.way); save(); },
    'bm:quit': () => goHome(),
    'bm:go': () => press(),
    'bm:alt': () => { if (altFn) altFn(); },
    'bm:hint': () => { if (hintFn) hintFn(); },
    'bm:speak': () => speak(),
    'bm:shape': (e, el) => shapeStep(data(el, 'row'), data(el, 'kind'), Number(data(el, 'd'))),
    'bm:choose': (e, el) => chooseModel(data(el, 'type')),
    'bm:order': (e, el) => orderTap(Number(data(el, 'n'))),
    'bm:goto': (e, el) => goTo(Number(data(el, 'i'))),
    // The board takes the place of the button, and of the number keys.
    'bm:sketch': () => {
      if (!play) return;
      openSketch(true);
      play.drawing = true;
      showKeys();
      dom.pl.sketch.querySelector('[data-mode="shape"]').focus({ preventScroll: true });
      dom.pl.sketch.scrollIntoView({ block: 'nearest' });
    },
    'bm:checkSketch': () => checkSketch(),
    'bm:cheat': () => openCheat(),
    'bm:help': () => openDialog(dom.help),
    'bm:settings': () => { renderSettings(); openDialog(dom.settings); },
    'bm:badges': () => { renderProgress(); openDialog(dom.badges); },
    'bm:close': () => closeDialogs(),
    'bm:setting': setting,
    'bm:reset': () => ask('Börja om från början?', `Alla stjärnor, märken och dagar i rad tas bort. Namnet, inställningarna och dina egna modeller finns kvar.${also()}`, 'Börja om', 'Avbryt', () => {
      if (!reread()) return;
      store = G.validate({ settings: store.settings, mark: store.mark });
      save();
      closeDialogs();
      goHome();
    }),
    'bm:move': () => moveLink(),
    'bm:copyLink': () => copyLink(),
    'bm:shareLink': () => shareLink(),
    'bm:askYes': () => { const fn = askFn; askFn = null; if (dom.ask.open) dom.ask.close(); if (fn) fn(); },
    'bm:askNo': () => { askFn = null; if (dom.ask.open) dom.ask.close(); },
    'bm:printSheet': () => printNow(() => BM_PAPER.sheet()),
    'bm:sheet': () => openWork(),
    'bm:workN': (e, el) => { sheet.n = Number(data(el, 'value')); setSeg('work-n', sheet.n); },
    'bm:workLevel': (e, el) => { sheet.level = Number(data(el, 'value')); setSeg('work-level', sheet.level); },
    'bm:printWork': () => printWork(),
    'bm:again': () => { if (lastFinish) anew(lastFinish, true); },
    'bm:missed': () => { if (lastFinish) startPractice('missed', { level: lastFinish.level, tids: lastFinish.missed }); },
    'bm:home': () => goHome(),
  };

  /* ── Start-up ─────────────────────────────────────────────────────────── */

  /* Enter goes on, wherever the keyboard is, unless it is on something that
     has a use for Enter of its own. A key held down goes on once. */
  function onKey(e) {
    if (e.defaultPrevented || rowKeys(e)) return;
    // held down it does not go on to the next one, either, where the keyboard is moved along
    if (e.repeat && (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('.bm-choice, .bm-order-card, .bm-board button:not(.bm-stepbtn)')) { e.preventDefault(); return; }
    if (e.key !== 'Enter' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || document.querySelector('dialog[open]')) return;
    const main = view === 'lesson' ? dom.go : view === 'finish' ? dom.finish.querySelector('.bm-finish-btns .bm-btn-go') : null;
    if (!main) return;
    const on = e.target.closest ? e.target.closest('button, a, input, select, textarea, summary, [role="button"], [data-slot], [data-piece]') : null;
    if (on === main) { if (e.repeat) e.preventDefault(); return; }
    if (on || main.hidden || main.disabled) return;
    e.preventDefault();
    if (!e.repeat) main.click();
  }

  function init() {
    const id = x => document.getElementById(x);
    dom = {
      content: document.querySelector('.bm-content'),
      home: id('bm-home'), lesson: id('bm-lesson'), finish: id('bm-finish'), unkept: id('bm-unkept'),
      tabs: id('bm-tabs'), path: id('bm-path'), train: id('bm-train'), own: id('bm-own'), sheet: id('bm-sheet'),
      statStreak: id('bm-stat-streak'), statStars: id('bm-stat-stars'), statSolved: id('bm-stat-solved'),
      progress: id('bm-progress'), progressFill: id('bm-progress-fill'), counter: id('bm-counter'), ltitle: id('bm-ltitle'), testNav: id('bm-testnav'), cheat: id('bm-cheat'),
      screen: id('bm-screen'), foot: id('bm-foot'), feedback: id('bm-feedback'), go: id('bm-go'), alt: id('bm-alt'), hint: id('bm-hint'), keys: id('bm-keys'),
      help: id('bm-help'), settings: id('bm-settings'), badges: id('bm-badges'), badgeBody: id('bm-badge-body'),
      cheatBox: id('bm-cheatbox'), cheatBody: id('bm-cheat-body'), work: id('bm-work'), workBody: id('bm-work-body'),
      ask: id('bm-ask'), askTitle: id('bm-ask-title'), askText: id('bm-ask-text'), askYes: id('bm-ask-yes'), askNo: id('bm-ask-no'),
      link: id('bm-link'), linkTitle: id('bm-link-title'), linkText: id('bm-link-text'), linkUrl: id('bm-link-url'), linkSay: id('bm-link-say'), linkShare: id('bm-link-share'),
      setName: id('bm-set-name'), setSpeech: id('bm-set-speech'), speechNote: id('bm-speech-note'),
    };
    load();
    rita = BM_RITA.create({
      host: dom.own, today, keys: wantsKeys, ask, link: showLink, paper: printNow, stored, busy, steady, strangers, reread, redrawSoon, also,
      right() {
        if (!reread()) return [];
        store.flags.own = true;
        G.touch(store, today());
        const fresh = G.award(store, today(), CTX);
        save();
        renderStats();
        return fresh;
      },
    });
    registerActions(actions);
    dom.keys.append(pad(numberField));
    route();

    for (const d of document.querySelectorAll('.bm-dialog')) {
      d.addEventListener('click', e => { if (e.target === d && typeof d.close === 'function') d.close(); });
    }
    window.addEventListener('popstate', onPop);
    document.addEventListener('keydown', onKey);
    // The number keys write in the field that was in use last.
    dom.lesson.addEventListener('focusin', e => {
      if (e.target.matches && e.target.matches('input.bm-input')) {
        lastField = e.target;
        if (play) play.drawing = false;
      }
      showKeys();
    });
    dom.lesson.addEventListener('click', e => {
      if (!play || !play.board) return;
      const way = e.composedPath();
      if (way.some(n => n.matches && n.matches('input.bm-input'))) play.drawing = false;
      else if (way.includes(play.board.el)) play.drawing = !play.board.el.querySelector('input.bm-input');
      else return;
      showKeys();
    });
    // The pictures of a problem that is folded out at the end of a run.
    dom.finish.addEventListener('toggle', fitSoon, true);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fitSoon).observe(dom.content);
    window.addEventListener('resize', fitSoon);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { refit(); if (play) drawModel(); });
    const api = speechApi();
    if (api) {
      pickVoice();
      if (typeof api.addEventListener === 'function') api.addEventListener('voiceschanged', pickVoice);
    }
    for (const [what, down] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false], ['keydown'], ['input']]) {
      document.addEventListener(what, () => { touched = Date.now(); if (down !== undefined) held = down; }, { capture: true, passive: true });
    }
    // What another tab has done; and what they did while the page lay in the browser's history.
    for (const what of ['storage', 'pageshow']) window.addEventListener(what, () => { reread(); rita.reread(); });
    window.addEventListener('pagehide', stopSpeech);
    window.addEventListener('beforeprint', fillPaper);
    window.addEventListener('afterprint', () => { printing = 0; refit(); });
  }

  /* ── For the tests ────────────────────────────────────────────────────── */

  function inspect() {
    const p = play && play.p;
    return JSON.parse(JSON.stringify({
      view, tab,
      run: run && {
        kind: run.kind, id: run.id, type: run.type, i: run.i, count: run.screens.length, screens: run.screens.map(s => (s.k === 'problem' ? `${s.mode}:${s.tid}` : s.k)),
        items: run.items, results: run.results, answers: run.answers,
      },
      play: play && {
        mode: play.mode, step: step(), steps: play.steps, tid: p.tid, type: p.type, seed: p.seed,
        text: P.plainText(p), answer: p.answer.v, found: [...play.found], who: p.who.length,
        whoTokens: p.text.flatMap((sent, s) => sent.map((tk, t) => (tk.who !== undefined ? { s, t, who: tk.who, w: tk.s } : null)).filter(Boolean)),
        shape: play.shape, sub: play.sub, built: play.built, values: play.values, fi: play.fi, ci: play.ci,
        facts: p.facts.map(f => ({ v: f.v, slot: f.slot, at: placeOf(f) })), ask: canonAsk(),
        build: p.build, calc: p.calc.map(l => ({ v: l.v, given: !!l.given })), answered: play.answered,
        helped: play.helped, firstAnswer: play.firstAnswer, choices: play.choices, marks: Object.fromEntries(Object.entries(play.marks).map(([k, s]) => [k, [...s]])),
        committed: Object.keys(play.committed), slots: play.layout ? play.layout.slots.map(s => s.id) : [], board: play.board && { own: play.board.own(), mode: play.board.mode(), at: play.board.at() },
      },
      feedback: dom.feedback.textContent,
      feedbackState: dom.feedback.getAttribute('data-state'),
      go: dom.go.hidden ? null : dom.go.textContent,
      alt: dom.alt.hidden ? null : dom.alt.textContent,
      hint: !dom.hint.hidden,
      keys: !dom.keys.hidden,
      finish: lastFinish,
      store,
      next: (nextLesson() || {}).id || null,
      shelf: rita.door.store(),
      voice: voice ? voice.lang : null,
      speaking: !!speaking,
    }));
  }

  const test = {
    today(day) { clock = day || null; if (view === 'home') renderHome(); },
    seed(n) { seedSeq = n === null || n === undefined ? null : (n >>> 0); },
    /* A stand-in for speechSynthesis: { getVoices, speak, cancel, addEventListener }. */
    speech(api) { voiceTest = api || null; pickVoice(); },
    /* What the browser has kept, read again. */
    reload() { load(); rita.load(); goHome(); },
    model: () => (play ? modelNow() : null),
    fillPaper,
  };

  /* store, save, take and busy are for blockmodellen-family.js, and shelf() has the same four for the models. */
  return { init, store: () => { reread(); return store; }, save, take, busy, shelf: () => rita.door, inspect, test };
})();

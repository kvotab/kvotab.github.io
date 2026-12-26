/* ==========================================================================
   BOKSTÄVER (bokstaver.html)

   The page itself: who is writing, the four tabs, and what happens when an
   exercise is begun and when it is over. What an exercise does is in
   bokstaver-lesson.js and bokstaver-play.js; what is remembered, in
   bokstaver-store.js.

   Everything is kept in this browser. It goes to the family's other devices
   when somebody has chosen that (bokstaver-family.js), and nowhere else.
   ========================================================================== */
const BK = (() => {
  'use strict';

  const GL = BK_GLYPHS, SAY = BK_SAY, D = BK_DRAW, S = BK_STORE, L = BK_LESSON, PLAY = BK_PLAY, W = BK_WORDS, MINE = BK_MINE, PAPER = BK_PAPER, Stage = BK_STAGE;
  const { $, h, icon, button, seg, ask, open, shut, toast, keepFile } = BK_DOM;

  let all = S.fresh(), me = null, tab = 'today', set = 'small', kept = true, told = false;
  const today = () => S.dayOf();
  function choose(w) { me = w; all.now = w ? w.id : null; set = me ? me.sets[0] : 'small'; away = ''; }

  // The family link (family/README.md). The page does as well without it.
  const family = () => (typeof KVOT_FAMILY === 'undefined' ? null : KVOT_FAMILY);
  const shared = () => !!family() && family().on('bokstaver');

  // ── Kept ─────────────────────────────────────────────────────────────────

  /*
    Another tab may write in the store as well, and so may the family's other
    devices. So the page looks at what the browser has before it puts anything
    down, and goes on from that. A writer who is here already stays the same
    object, with what is new in it: the stage, the dialogs and the buttons all
    hold on to it.
  */
  const storage = { getItem: k => localStorage.getItem(k), setItem: (k, text) => localStorage.setItem(k, text) }; // a browser may refuse to be asked
  let text = null;     // what this page last read or wrote
  let stale = false;   // is there more in `me` than what is seen?
  let away = '';       // who was writing here, and has been taken away somewhere else

  function save() {
    const put = S.save(storage, all);
    kept = put !== false;
    if (kept) text = put;
    if (!kept && !told) { told = true; toast('Webbläsaren sparar inget här. Spara en fil under Inställningar om du vill ha kvar det du gör.'); }
    // Asked for once there is something to lose: without it Safari may clean up after a week.
    if (kept && !save.asked && navigator.storage && navigator.storage.persist) { save.asked = true; navigator.storage.persist().catch(() => {}); }
    if (family()) family().changed('bokstaver');
  }

  /** Goes on with another store. Whoever writes here goes on writing, if they are in it: by the name, if they were taken away and have come again. */
  function adopt(next) {
    const seen = w => w && JSON.stringify({ ...w, letters: Object.entries(w.letters).sort((a, b) => (a[0] < b[0] ? -1 : 1)) });
    const mine = me && (next.writers.find(w => w.id === me.id) || next.writers.find(w => S.sameName(w.who, me.who)) || me);
    const here = new Map(all.writers.map(w => [w.id, w])), was = seen(me), now = me ? mine.id : all.now === null && !filled ? next.now : all.now;
    if (me) here.set(now, me);
    all = { ...next, writers: next.writers.map(w => Object.assign(here.get(w.id) || w, w)), now };
    const w = !me && all.writers.find(q => q.id === now);
    if (w) choose(w); else if (seen(me) !== was) stale = true;
  }
  /** Takes in what another tab has written since; says whether there was something. */
  function reread() {
    let now = text;
    try { now = storage.getItem(S.KEY); } catch (e) { /* it is not to be had */ }
    if (now === text) return false;
    text = now;
    const next = S.read(now);
    // What this browser had no room for is only here: none of it is to go.
    if (next) adopt(kept ? next : S.merge(next, all));
    return !!next;
  }
  /** The store as it is now. What is seen follows as soon as it can. */
  function latest() { if (reread() && !later) later = setTimeout(follow, 0); return all; }

  /*
    Whether the one who writes here is still there. Somebody who has been
    taken away in another tab or on another device is not, but what they do in
    the middle of an exercise is theirs all the same. Nobody else takes their
    place without a word: the page asks who it is.
  */
  function still() {
    if (me && !Stage.now && !all.writers.includes(me)) { const { who } = me; choose(null); all.now = ''; away = who; stale = true; }
    return !!me;
  }
  /** Puts down what the writer has done or chosen: how(me). It is kept at once. */
  function note(how) {
    latest();
    if (!still()) { redraw(); return; }
    if (!all.writers.includes(me)) all.writers.push(me); // taken away in the meantime: what is done here stays
    how(me); save();
  }

  // ── Under somebody's hands ───────────────────────────────────────────────

  let touched = 0, moved = 0, held = false, later = 0;
  const typing = () => !!document.activeElement && document.activeElement.matches('.bk input[type="text"], .bk textarea'), ago = time => Math.abs(Date.now() - time); // a clock may be put back
  /** Somebody is in the middle of something, or scrolls. Not for ever: what has lain untouched for two minutes is nobody's. */
  const busy = () => ago(moved) < 1000 || (ago(touched) < 120000 && (held || !!Stage.now || typing() || !!document.querySelector('.bk-dialog[open]:not(#bk-settings)')));

  /** What is seen follows what is kept, as soon as nobody's hands are on it. */
  function follow() {
    clearTimeout(later); later = 0;
    if (busy()) { later = setTimeout(follow, 1000); return; }
    reread(); redraw();
  }
  function redraw() {
    if (Stage.now) return; // the page is drawn when the exercise is over
    still();
    const news = stale;
    if (!$('hello').hidden) { if (me && !adding) home('today'); else whoThereAre(); }
    else if (!me) { for (const d of document.querySelectorAll('.bk-dialog[open]:not(#bk-settings, #bk-help)')) shut(d); home(); } // they were about whoever is gone
    else if (news && !$('home').hidden) {
      if (typing()) { later = later || setTimeout(follow, 1000); return; }
      inPlace($(tab), $('content'), draw);
    }
    if (news && $('settings').open) inPlace($('settings-body'), $('settings-body'), drawSettings);
    stale = false;
  }
  /** Something is drawn anew, and whoever looks at it stays where they were; the keyboard, too. */
  function inPlace(host, scroll, how) {
    const top = scroll.scrollTop, at = document.activeElement, called = e => (e.getAttribute('aria-label') || e.textContent).split(',')[0];
    const same = () => [...host.querySelectorAll('button, input')].filter(e => called(e) === called(at)), nth = host.contains(at) ? same().indexOf(at) : -1;
    how();
    scroll.scrollTop = top;
    if (nth >= 0 && same()[nth]) same()[nth].focus({ preventScroll: true });
  }
  /** Goes on with what the family's other devices have done: only when busy() is false, or somebody has asked for it. */
  function take(next) { adopt(next); still(); save(); redraw(); }

  // ── Words for days ───────────────────────────────────────────────────────

  const DAYS = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag'];
  function when(day) {
    const d = day - today();
    if (d <= 0) return 'i dag';
    if (d === 1) return 'i morgon';
    if (d < 7) return 'på ' + DAYS[(day + 4) % 7];
    return d < 14 ? 'om en vecka' : `om ${Math.round(d / 7)} veckor`;
  }
  const several = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  /** "a, d och g" */
  const listed = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' och ' + a[a.length - 1]);

  /** In Safari on an iPad or a phone, from where a page can be put on the home screen. */
  const inSafari = () => navigator.standalone === false && navigator.maxTouchPoints > 1;

  // ── Which part of the page is seen ───────────────────────────────────────

  function show(part) {
    for (const id of ['hello', 'home', 'done']) $(id).hidden = id !== part;
    $('who').hidden = !me || part === 'hello';
    $('content').scrollTop = 0;
  }

  // ── Somebody new ─────────────────────────────────────────────────────────

  let adding = false; // somebody more, asked for by the one who writes here
  let given = '';     // the name that the page itself has put in the field
  let filled = false; // somebody is about to say who they are: nobody else is chosen meanwhile
  function hello(back) {
    let left = null;
    const field = $('who-field'), hands = $('hands');
    field.value = given = '';
    hands.replaceChildren(seg('Vilken hand skriver du med?', [['left', 'Vänster'], ['right', 'Höger']], null, v => { left = v === 'left'; ready(); }, 'is-wide'));
    const start = $('hello-go');
    const ready = () => { start.disabled = !field.value.trim() || left === null; filled = left !== null || field.value !== given; };
    field.oninput = ready;
    field.onkeydown = e => { if (e.key === 'Enter' && !start.disabled) start.click(); };
    start.onclick = () => {
      latest();
      // A family's devices know a child by the name. So does whoever is asked who writes: nobody is made twice.
      let w = (!me || shared()) && all.writers.find(q => S.sameName(q.who, field.value));
      if (!w && all.writers.length >= S.ROOM.writers) { toast(`Det finns plats för ${S.ROOM.writers} som skriver. Ta bort någon under Inställningar först.`); return; }
      if (w) w.left = left; else { w = S.writer(field.value, { left }); all.writers.push(w); }
      choose(w); save();
      field.blur();
      tab = 'today'; home();
    };
    $('hello-back').onclick = () => home();
    adding = !!back;
    whoThereAre(); ready(); show('hello'); helloFilm();
  }
  /*
    What of the first page depends on who there are: when nobody has been
    chosen here, those who write already are there to choose between. What has
    been typed stays.
  */
  function whoThereAre() {
    const field = $('who-field'), more = adding && !!me, ask = !me && all.writers.length > 0, called = who => all.writers.some(w => S.sameName(w.who, who)), user = family() ? family().me() : '';
    $('hello-title').textContent = ask ? 'Vem skriver?' : 'Lär handen vägen';
    $('hello-text').hidden = ask;
    $('hello-away').hidden = !!me || !away || called(away);
    $('hello-away').textContent = `${away} är borttagen.${shared() ? ' Blev det fel går allt att hämta tillbaka under Familjen.' : ''}`;
    $('hello-who').replaceChildren(...(ask ? [people(writes)] : []));
    $('who-label').textContent = ask ? 'Är du någon annan? Vad heter du?' : 'Vad heter du?';
    $('hello-back').hidden = !more;
    $('hello-file').hidden = $('hello-family').hidden = more;
    // On the home screen the page has a memory of its own: better to go there before anything is begun than after.
    $('hello-tip').hidden = more || !inSafari();
    // Whoever has said in the family who uses this device need not say it again.
    const name = me || called(user) ? '' : user;
    if (field.value === given && name !== given) { field.value = given = name; field.oninput(); }
  }
  /** The alphabet writes itself over the top of the first page. */
  function helloFilm() {
    const c = $('hello-film'), mini = new MINE.Mini(c), P = BK_PATH;
    const w = c.clientWidth, few = w < 560, text = few ? 'abcde' : 'abcdefg', line = D.set(text), unit = Math.min((w - 40) / line.width, (c.clientHeight - 16) / 250), left = (w - line.width * unit) / 2, base = (c.clientHeight - 236 * unit) / 2 + 170 * unit;
    const films = line.items.map(i => ({ m: P.film(i.g, 330), f: { base, unit, left: left + i.x * unit } })), total = films.reduce((t, q) => t + q.m.length + 0.2, 0);
    mini.play((ctx, t) => {
      D.lines(ctx, { base, unit }, 8, mini.w - 8);
      let at = t - 0.4;
      for (const { m, f } of films) {
        if (at > 0) { const a = m.at(at); m.lanes.forEach((l, i) => { const upto = i < a.stroke || a.done ? l.pts.length : i === a.stroke ? Math.round(a.i) + 1 : 0; if (upto) D.ink(ctx, l.pts, f, D.inkOf('bla'), { upto }); }); if (!a.done) D.pen(ctx, a, f, { size: 0.62 }); }
        at -= m.length + 0.2;
      }
      return !$('hello').hidden && t < total + 0.8;
    });
  }

  // ── Home ─────────────────────────────────────────────────────────────────

  const TABS = ['today', 'letters', 'write', 'mine'];
  function home(to) {
    if (to) tab = to;
    if (!still()) return hello(false);
    show('home'); draw();
  }
  function draw() {
    if (!$('settings').open) stale = false; // else that is still to be drawn
    $('who-name').textContent = me.who; $('who').style.setProperty('--ink', D.inkOf(me.ink)[0]);
    for (const t of TABS) { const b = $('tab-' + t), on = t === tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; $(t).hidden = !on; }
    ({ today: drawToday, letters: drawLetters, write: drawWrite, mine: () => MINE.view($('mine'), app) })[tab]();
  }

  // Today -------------------------------------------------------------------

  function minutes(p) { return Math.max(2, Math.round((p.review.length * 0.45 + p.fresh.length * 1.7 + 0.7))); }

  function drawToday() {
    const p = S.plan(me, today()), first = !me.checked, card = [];
    if (first) {
      card.push(
        h('p', { class: 'bk-over', text: `Hej ${me.who}!` }),
        h('h2', { text: 'Först: Kollen' }),
        h('p', { text: 'Skriv alfabetet som du brukar göra. Sedan får du se vilka bokstäver som redan går rätt väg, och vilka som är värda att byta väg på. Det tar ungefär tre minuter.' }),
        h('div', { class: 'bk-row' }, button({ label: 'Börja', icon: 'go', after: true, go: true, act: check }), button({ label: 'Hoppa över', cls: 'bk-btn-quiet', act: () => { note(w => { w.checked = today(); }); home(); } })));
    } else if (p.review.length || p.fresh.length) {
      const list = [...p.fresh, ...p.review];
      card.push(
        h('p', { class: 'bk-over', text: `Hej ${me.who}!` }),
        h('h2', { text: 'Dagens pass' }),
        h('canvas', { id: 'bk-today-film', class: 'bk-strip-film', role: 'img', 'aria-label': `Dagens bokstäver: ${listed(list)}` }),
        h('p', { text: [p.fresh.length ? `Nytt: ${listed(p.fresh)}.` : '', p.review.length ? `Repetera: ${listed(p.review)}.` : '', `Ungefär ${minutes(p)} minuter.`].filter(Boolean).join(' ') }),
        h('div', { class: 'bk-row' }, button({ label: 'Börja', icon: 'go', after: true, go: true, act: session })));
    } else {
      const next = Math.min(...S.taught(me).map(ch => S.peek(me, ch)).filter(q => q.level).map(q => q.due)), more = ['small', 'big', 'figure'].filter(k => !me.sets.includes(k));
      card.push(
        h('p', { class: 'bk-over', text: `Hej ${me.who}!` }),
        h('h2', { text: 'Klart för i dag' }),
        h('p', { text: Number.isFinite(next) ? `Nästa repetition kommer ${when(next)}. Vill du skriva mer finns ord, gåtor och Blixten.` : 'Välj en bokstav att öva på.' }),
        h('div', { class: 'bk-row' }, button({ label: 'Skriv ord', icon: 'words', go: true, act: () => home('write') }), more.length ? button({ label: more[0] === 'big' ? 'Börja med stora bokstäver' : more[0] === 'figure' ? 'Börja med siffror' : 'Börja med små bokstäver', act: () => { note(w => { w.sets = ['small', 'big', 'figure'].filter(k => k === more[0] || w.sets.includes(k)); }); home(); } }) : null));
    }
    const prog = me.sets.map(k => ({ k, ...S.progress(me, k) })), names = { small: 'små bokstäver', big: 'stora bokstäver', figure: 'siffror' };
    const nextInk = S.inks(me).find(i => !i.open);
    $('today').replaceChildren(
      h('section', { class: 'bk-card bk-hero' }, ...card),
      h('div', { class: 'bk-cards' },
        h('section', { class: 'bk-card' }, h('h2', { text: 'Sitter i handen' }), ...prog.map(q => h('div', { class: 'bk-prog' }, h('p', {}, h('b', { text: `${q.learned} av ${q.all}` }), ` ${names[q.k]}${q.begun ? `, ${q.begun} på väg` : ''}`), h('div', { class: 'bk-bar2', role: 'img', 'aria-label': `${q.learned} sitter, ${q.begun} på väg` }, h('i', { class: 'is-in', style: `width:${q.learned / q.all * 100}%` }), h('i', { class: 'is-on', style: `width:${q.begun / q.all * 100}%` }))))),
        h('section', { class: 'bk-card' }, h('h2', { text: several(me.days.length, 'dag', 'dagar') + ' med pennan' }), week(), nextInk ? h('p', { class: 'bk-dim', text: `Nästa bläck: ${nextInk.name}, vid ${nextInk.need}.` }) : null)));
    if ($('today-film')) stripFilm($('today-film'), [...p.fresh, ...p.review]);
  }
  /** The last seven days, today last. */
  function week() {
    const t = today();
    return h('ol', { class: 'bk-week' }, Array.from({ length: 7 }, (_, i) => { const d = t - 6 + i, on = me.days.includes(d); return h('li', { class: (on ? 'is-on' : '') + (d === t ? ' is-today' : ''), 'aria-label': `${DAYS[(d + 4) % 7]}: ${on ? 'skrev' : 'skrev inte'}` }, h('i', {}, on ? icon('check') : null), h('span', { text: DAYS[(d + 4) % 7].slice(0, 2) })); }));
  }
  /** The day's letters write themselves, one after another, and stay. */
  function stripFilm(c, chars) {
    const mini = new MINE.Mini(c), w = c.clientWidth, hh = c.clientHeight, style = S.styleOf(me), P = BK_PATH;
    if (!w) return;
    const line = D.set(chars.join(' '), { style }), unit = Math.min((w - 36) / line.width, (hh - 10) / (GL.CAP + GL.DEEP + 50), 0.62), base = (hh - (GL.CAP + GL.DEEP + 34) * unit) / 2 + (GL.CAP + 34) * unit;
    const side = (w - line.width * unit) / 2, films = line.items.map(i => ({ m: P.film(i.g, 300), f: { base, unit, left: side + i.x * unit } })), total = films.reduce((t, q) => t + q.m.length + 0.25, 0), colours = D.inkOf(me.ink);
    mini.play((ctx, t) => {
      D.lines(ctx, { base, unit }, 6, mini.w - 6);
      let at = t - 0.3;
      for (const { m, f } of films) {
        if (at > 0) { const a = m.at(at); m.lanes.forEach((l, i) => { const upto = i < a.stroke || a.done ? l.pts.length : i === a.stroke ? Math.round(a.i) + 1 : 0; if (upto) D.ink(ctx, l.pts, f, colours, { upto }); }); if (!a.done) D.pen(ctx, a, f, { size: 0.55, left: me.left }); }
        at -= m.length + 0.25;
      }
      return t < total + 0.4;
    });
  }

  // Letters -----------------------------------------------------------------

  const SETS = [['small', 'Små'], ['big', 'Stora'], ['figure', 'Siffror']];
  function drawLetters() {
    const style = S.styleOf(me), host = $('letters');
    host.style.setProperty('--ink', D.inkOf(me.ink)[0]);
    host.replaceChildren(
      h('div', { class: 'bk-row is-between' }, seg('Vilka bokstäver', SETS, set, v => { set = v; drawLetters(); }), button({ icon: 'print', label: 'Skriv ut', small: true, act: paper })),
      ...GL.FAMILIES.filter(f => f.set === set).map(f => h('section', { class: 'bk-family' },
        h('div', { class: 'bk-family-head' }, h('h2', { text: f.name }), h('p', { text: f.text })),
        h('div', { class: 'bk-tiles' }, f.chars.map(ch => {
          const s = S.peek(me, ch), state = s.level >= S.SITS ? 'in' : s.level ? 'on' : 'new', say = { in: 'sitter', on: 'på väg', new: 'ny' }[state];
          const b = h('button', { type: 'button', class: 'bk-tile', 'data-state': state, 'aria-label': `${SAY.cap(SAY.theOne(ch))}, ${say}` });
          b.innerHTML = D.letterSvg(GL.glyph(ch, style), { wide: 186, top: -GL.CAP - 42 });
          b.append(h('span', { class: 'bk-tile-dots', 'aria-hidden': 'true' }, [1, 2, 3].map(i => h('i', { class: s.level >= i ? 'is-on' : null }))));
          b.addEventListener('click', () => lesson(ch));
          return b;
        })))));
  }

  // Write -------------------------------------------------------------------

  function drawWrite() {
    const best = Math.max(0, ...me.runs.map(r => r[1])), big = (o) => { const b = h('button', { type: 'button', class: 'bk-game' }, h('span', { class: 'bk-game-icon' }, icon(o.icon)), h('span', { class: 'bk-game-text' }, h('b', { text: o.name }), h('span', { text: o.text }))); b.addEventListener('click', o.act); return b; };
    $('write').replaceChildren(
      h('section', { class: 'bk-card' }, h('h2', { text: 'Ord och meningar' }), h('p', { class: 'bk-dim', text: 'Skriv av på linjerna. Du får se vilka bokstäver som gick rätt väg och hur jämn raden blev.' }),
        h('div', { class: 'bk-chips' }, W.THEMES.map(t => button({ label: t.name, act: () => words(t.id) })), button({ label: 'Egna ord', icon: 'pen', act: ownWords })),
        h('div', { class: 'bk-row' }, h('span', { class: 'bk-dim', id: 'bk-size-label', text: 'Storlek på raderna' }), seg('Storlek på raderna', [['stor', 'Stor'], ['mellan', 'Mellan'], ['liten', 'Liten']], me.size, v => note(w => { w.size = v; })))),
      h('div', { class: 'bk-games' },
        big({ icon: 'bolt', name: 'Blixten', text: best ? `Så många bokstäver du hinner på en minut. Ditt rekord: ${best}.` : 'Så många bokstäver du hinner på en minut. Bara rätt väg räknas.', act: blitz }),
        big({ icon: 'riddle', name: 'Gåtor', text: 'Skriv svaret, en bokstav i taget.', act: riddles }),
        big({ icon: 'look', name: 'Kollen', text: 'Skriv alfabetet som du brukar, och se vilka bokstäver som går rätt väg.', act: check })));
  }

  // ── Exercises ────────────────────────────────────────────────────────────

  /*
    Runs one on the stage and comes back to the page however it ends. `fn`
    gives what is shown afterwards, or nothing.
  */
  async function onStage(opt, fn) {
    const s = Stage.begin({ me, note, ...opt });
    let after = null;
    try { after = await fn(s); } catch (e) { if (e !== Stage.QUIT) { s.end(); home(); throw e; } }
    const mine = Stage.now === s || Stage.now === null;
    s.end();
    if (!mine) return;
    if (after) after(); else home();
  }

  /** One letter: looked at, followed, written by oneself. */
  const lesson = ch => onStage({ title: SAY.cap(SAY.theOne(ch)), steps: 2 }, async s => {
    const before = snapshot();
    const r = await teach(s, ch, 0);
    return () => done({ title: r.right >= r.all - (r.all > 4 ? 1 : 0) ? 'Rätt väg, rakt igenom!' : r.right ? 'Handen är på väg' : 'Den får komma tillbaka', letters: { [ch]: r }, before, again: () => lesson(ch), next: nextOf(ch) });
  });
  async function teach(s, ch, at) {
    await L.learn(s, ch, { steps: p => s.step(at, p) });
    s.step(at + 1);
    return L.row(s, ch, { steps: p => s.step(at + 1, p) });
  }
  /** The letter to go on with: the next of the same family that is not learned yet. */
  function nextOf(ch) {
    const f = GL.familyOf(ch).chars, at = f.indexOf(ch);
    return [...f.slice(at + 1), ...f.slice(0, at)].find(c => S.peek(me, c).level < 1) || null;
  }

  /** The day's practice. */
  const session = () => {
    const p = S.plan(me, today()), steps = (p.review.length ? 1 : 0) + p.fresh.length * 2 + 1;
    return onStage({ title: 'Dagens pass', steps }, async s => {
      const before = snapshot(), letters = {};
      let at = 0;
      if (p.review.length) { Object.assign(letters, await L.mix(s, p.review, { steps: q => s.step(at, q) })); s.step(++at); }
      for (const ch of p.fresh) { s.words([]); $('title').textContent = SAY.cap(SAY.theOne(ch)); letters[ch] = await teach(s, ch, at); at += 2; s.step(at); }
      $('title').textContent = 'Dagens pass';
      const small = [...p.fresh, ...p.review].filter(ch => GL.setOf(ch) === 'small'), want = small.length ? small : [];
      await PLAY.word(s, W.pick('alla', want, [], Math.random, window.innerWidth < 500 ? 8 : 10), { head: 'Och ett ord', more: 'Klar' });
      return () => done({ title: 'Klart för i dag!', letters, before, day: true });
    });
  };

  const words = theme => onStage({ title: theme === 'egna' ? 'Egna ord' : W.THEMES.find(t => t.id === theme).name }, s => PLAY.words(s, theme));

  const blitz = () => onStage({ title: 'Blixten' }, async s => {
    const r = await PLAY.blitz(s), wrong = [...new Set(r.wrong)];
    let record = false;
    s.note(w => { record = S.ran(w, r.right, today()); for (const ch of wrong) S.slip(w, ch, today()); });
    return () => done({ title: record && r.right ? `${r.right} bokstäver. Nytt rekord!` : several(r.right, 'bokstav', 'bokstäver') + ' på en minut', text: wrong.length ? `${listed(wrong)} gick en annan väg. ${wrong.length === 1 ? 'Den kommer' : 'De kommer'} tillbaka i dagens pass.` : r.all > r.right ? 'Några blev svåra att läsa, och de räknas inte.' : r.right ? 'Alla gick rätt väg.' : 'Sätt pennan i den första rutan, så startar klockan.', chart: true, again: blitz });
  });

  const riddles = () => onStage({ title: 'Gåtor' }, async s => {
    const pool = W.RIDDLES.slice();
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    for (const r of pool) { await PLAY.riddle(s, r); await s.choose([{ label: 'Nästa gåta', icon: 'go', after: true, go: true, value: 1 }]); }
  });

  /** The alphabet as it is written without anybody having said anything. */
  const check = () => {
    const chars = me.sets.flatMap(k => GL.SETS[k]), per = window.innerWidth < 600 ? 8 : 10, again = Object.values(me.letters).some(q => q.before);
    return onStage({ title: 'Kollen', steps: Math.ceil(chars.length / per) }, async s => {
      const found = await L.check(s, chars);
      if (!Object.keys(found).length) return null;
      s.note(w => S.checked(w, found, today()));
      return () => checked(found, again);
    });
  };

  // ── When something is over ───────────────────────────────────────────────

  /** What there was before, to see what has been won. */
  const snapshot = () => ({ inks: S.inks(me).filter(i => i.open).map(i => i.id), learned: S.learnedAll(me) });

  function done(o) {
    const host = $('done'), kids = [h('h2', { class: 'bk-done-title', text: o.title })];
    host.style.setProperty('--ink', D.inkOf(me.ink)[0]);
    if (o.text) kids.push(h('p', { class: 'bk-done-text', text: o.text }));
    if (o.letters) kids.push(h('ul', { class: 'bk-done-list' }, Object.entries(o.letters).map(([ch, r]) => {
      const s = S.peek(me, ch), pic = r.items ? r.items.filter(q => q.star)[0] || r.items.find(q => q.right) : null;
      return h('li', {}, h('span', { class: 'bk-done-pic', html: pic ? D.inkSvg(S.pack(pic.ink), { wide: 120 }) : s.best ? D.inkSvg(s.best.ink, { wide: 120 }) : D.letterSvg(GL.glyph(ch, S.styleOf(me)), { wide: 120 }) }),
        h('span', { class: 'bk-done-say' }, h('b', { text: `${r.right} av ${r.all} rätt väg` }), h('small', { text: s.level >= S.SITS ? `Sitter! Kommer tillbaka ${when(s.due)}.` : `Kommer tillbaka ${when(s.due)}.` })));
    })));
    if (o.chart && me.runs.length) kids.push(MINE.chart(me.runs));
    if (o.before) {
      const won = S.inks(me).filter(i => i.open && !o.before.inks.includes(i.id));
      for (const i of won) {
        const c = D.palette().dark ? i.dark : i.day;
        kids.push(h('div', { class: 'bk-won' }, h('span', { class: 'bk-ink-drop', style: `background:${c.length > 1 ? `linear-gradient(100deg, ${c.join(', ')})` : c[0]}` }), h('p', {}, h('b', { text: `Nytt bläck: ${i.name}` })), button({ label: 'Byt till det', small: true, act: (e, b) => { note(w => { w.ink = i.id; }); b.disabled = true; b.querySelector('span').textContent = 'Bytt'; } })));
      }
    }
    const more = o.day && S.plan(me, today()).fresh.length;
    kids.push(h('div', { class: 'bk-row is-middle' },
      o.next ? button({ label: `Nästa: ${o.next}`, icon: 'go', after: true, go: true, act: () => lesson(o.next) }) : null,
      o.again ? button({ label: 'En gång till', icon: 'again', go: !o.next, act: o.again }) : null,
      more ? button({ label: 'En runda till', act: session }) : null,
      button({ label: 'Till startsidan', go: !o.next && !o.again, act: () => home('today') })));
    host.replaceChildren(h('div', { class: 'bk-card bk-done-card' }, ...kids));
    show('done');
  }

  /** What the first look showed: every letter as it was written, and those that went another way. */
  function checked(found, again) {
    const host = $('done'), list = Object.entries(found), good = list.filter(([, f]) => f.way === 'right' || f.way === 'almost'), other = list.filter(([, f]) => f.way === 'other'), odd = list.filter(([, f]) => f.way === 'none');
    const lines = [];
    if (other.length) lines.push(`${other.length === 1 ? 'En går' : `${other.length} går`} en annan väg. Tryck på ${other.length === 1 ? 'den' : 'en av dem'} så visar pennan skillnaden. Dem tar vi några i taget.`);
    if (odd.length) lines.push(`${listed(odd.map(q => q[0]))} gick inte att läsa säkert.`);
    if (!lines.length) lines.push('Alla går redan rätt väg. Då är det farten och formen som är kvar att slipa på.');
    host.replaceChildren(h('div', { class: 'bk-card bk-done-card is-wide' },
      h('h2', { class: 'bk-done-title', text: `${good.length} av ${list.length} går ${again ? '' : 'redan '}rätt väg` }),
      h('p', { class: 'bk-done-text', text: lines.join(' ') }),
      h('div', { class: 'bk-alpha' }, list.map(([ch, f]) => {
        const kind = f.way === 'right' || f.way === 'almost' ? 'good' : f.way === 'other' ? 'other' : 'odd';
        const b = h('button', { type: 'button', class: `bk-alpha-tile is-${kind}`, 'aria-label': `${SAY.cap(SAY.theOne(ch))}: ${{ good: 'rätt väg', other: 'en annan väg', odd: 'svår att läsa' }[kind]}`, html: D.inkSvg(S.pack(f.ink), { wide: 150 }) });
        b.append(h('i', { class: 'bk-badge', 'aria-hidden': 'true' }, icon(kind === 'good' ? 'check' : kind === 'other' ? 'undo' : 'riddle')));
        b.addEventListener('click', () => MINE.look(me, ch, [['Nu', { ink: S.pack(f.ink), way: f.way }]], lesson));
        return b;
      })),
      h('div', { class: 'bk-row is-middle' }, button({ label: 'Till dagens pass', icon: 'go', after: true, go: true, act: () => home('today') }))));
    show('done');
  }

  // ── Words of one's own ───────────────────────────────────────────────────

  function ownWords() {
    const field = $('own-field'), was = me.own;
    field.value = was.join('\n');
    const keep = () => {
      const typed = [...new Set(field.value.normalize('NFC').split(/[\n,;]+/).map(t => t.trim().replace(/\s+/g, ' ').slice(0, 60)).filter(t => [...t].some(c => GL.has(GL.plain(c)))))];
      note(w => {
        // A parent may have put in more from another device while this box was open, or taken something away.
        const came = w.own.filter(t => !was.includes(t) && !typed.includes(t)), here = typed.filter(t => !was.includes(t) || w.own.includes(t)), room = S.ROOM.own - came.length;
        if (here.length > room) toast(`Det finns plats för ${S.ROOM.own} rader. De sista kom inte med.`);
        w.own = [...here.slice(0, room), ...came];
      });
      shut('own');
    };
    $('own-keep').onclick = keep;
    $('own-go').onclick = () => { keep(); if (me && me.own.length) words('egna'); };
    open('own');
  }

  // ── On paper ─────────────────────────────────────────────────────────────

  function paper() {
    const p = S.plan(me, today()), due = [...p.fresh, ...p.review], state = { kind: due.length ? 'today' : 'set', size: me.size, set };
    const body = $('print-body'), pick = h('input', { type: 'text', id: 'bk-print-pick', maxlength: 40, autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', 'aria-label': 'Bokstäver att öva på' });
    const chars = () => (state.kind === 'today' ? due : state.kind === 'own' ? [...new Set([...pick.value].filter(c => GL.has(c) && GL.setOf(c) !== 'sign'))] : GL.SETS[state.set]);
    const draw = () => {
      pick.hidden = state.kind !== 'own'; sets.hidden = state.kind !== 'set' && state.kind !== 'poster'; sizes.hidden = state.kind === 'poster';
      note.textContent = state.kind === 'poster' ? 'Alla bokstäver med pilar på ett papper, att sätta upp på väggen.' : 'Varje bokstav får en stor förebild, några att skriva ovanpå och tomma rader.';
    };
    const sets = seg('Vilka bokstäver', SETS, state.set, v => { state.set = v; }), sizes = h('div', { class: 'bk-row' }, h('span', { class: 'bk-dim', text: 'Storlek' }), seg('Storlek', [['stor', 'Stor'], ['mellan', 'Mellan'], ['liten', 'Liten']], state.size, v => { state.size = v; })), note = h('p', { class: 'bk-dim' });
    body.replaceChildren(...[
      seg('Vad ska skrivas ut?', [due.length ? ['today', 'Dagens'] : null, ['set', 'Alla'], ['own', 'Valda'], ['poster', 'Affisch']].filter(Boolean), state.kind, v => { state.kind = v; draw(); if (v === 'own') pick.focus(); }),
      sets, pick, sizes, note,
      PAPER.asksBack() ? h('p', { class: 'bk-dim' }, 'Säger surfplattan att sidan har blockerats från att skriva ut? Tryck på ', h('b', { text: 'Tillåt' }), '.') : null,
      h('div', { class: 'bk-dialog-foot' }, button({ icon: 'print', label: 'Skriv ut', go: true, act: () => {
        const list = chars(), style = S.styleOf(me);
        if (state.kind !== 'poster' && !list.length) { pick.focus(); return; }
        shut('print');
        if (state.kind === 'poster') return PAPER.print(PAPER.poster(state.set, style), 'poster');
        const text = list.some(c => GL.setOf(c) === 'small') ? [1, 2].reduce(a => [...a, W.pick('alla', list, a, Math.random, 9)], []) : [];
        PAPER.print(PAPER.sheet(list, { size: state.size, style, words: state.kind === 'set' ? [] : text }), 'sheet');
      } }))].filter(Boolean));
    draw(); open('print');
  }

  // ── Settings ─────────────────────────────────────────────────────────────

  function settings() { latest(); still(); drawSettings(); open('settings'); }
  function drawSettings() {
    const body = $('settings-body'), rows = [];
    const row = (label, small, ...kids) => h('div', { class: 'bk-setrow' }, h('span', {}, label, small ? h('small', { text: small }) : null), ...kids);
    if (me) {
      rows.push(
        h('h3', { text: me.who }),
        row('Hand', 'Förebilden står på den sida som handen inte skymmer.', seg('Hand', [['left', 'Vänster'], ['right', 'Höger']], me.left ? 'left' : 'right', v => note(w => { w.left = v === 'left'; }))),
        row('Bokstävernas lutning', '', seg('Lutning', [['0', 'Raka'], ['1', 'Lutar lite']], me.slant ? '1' : '0', v => { note(w => { w.slant = v === '1'; }); home(); })),
        row('Små krokar på slutet', 'Som i bokstäver på väg mot skrivstil.', seg('Krokar', [['0', 'Nej'], ['1', 'Ja']], me.hook ? '1' : '0', v => { note(w => { w.hook = v === '1'; }); home(); })),
        row('Öva på', 'Det som är med i dagens pass.', h('div', { class: 'bk-checks' }, SETS.map(([k, t]) => {
          const box = h('input', { type: 'checkbox' });
          box.checked = me.sets.includes(k);
          box.addEventListener('change', () => { const { checked: yes } = box; note(w => { const on = ['small', 'big', 'figure'].filter(q => (q === k ? yes : w.sets.includes(q))); if (on.length) w.sets = on; else box.checked = true; }); home(); });
          return h('label', {}, box, h('span', { text: t }));
        }))),
        row('Skriv med', BK_PAD.hand.pen ? 'En penna har använts här, så fingrar och handflata ger inget bläck.' : 'När en penna har använts ger fingrar och handflata inget bläck.', seg('Skriv med', [['pen', 'Penna'], ['any', 'Finger eller penna']], BK_PAD.hand.finger || !BK_PAD.hand.pen ? 'any' : 'pen', v => { if (v === 'any') BK_PAD.useFinger(true); else { BK_PAD.hand.finger = false; BK_PAD.hand.pen = true; } })));
    }
    rows.push(
      h('h3', { 'data-family-if': true, hidden: true, text: 'Familjen' }),
      h('div', { 'data-family-if': true, hidden: true, 'data-family': true, 'data-text': 'bk-dim', 'data-button': 'bk-btn bk-btn-quiet', 'data-row': 'bk-row' }),
      h('h3', { text: 'Det som är gjort' }),
      h('p', { class: 'bk-dim', text: inSafari() ? 'Allt sparas här i Safari, som kan städa bort det om sidan inte besöks på en vecka. Spara en fil då och då. Säkrare ligger det på hemskärmen: lägg sidan där, och läs in filen i den.' : 'Allt sparas på den här enheten. Spara en fil då och då, så finns det kvar om något händer med den.' }),
      h('div', { class: 'bk-row' }, button({ icon: 'file', label: 'Spara till fil', disabled: !all.writers.length, act: toFile }), button({ icon: 'fetch', label: 'Läs in fil', act: pick }), me ? button({ icon: 'trash', label: `Ta bort ${me.who}`, cls: 'bk-btn-quiet', act: remove }) : null));
    body.replaceChildren(...rows);
    if (family()) family().refresh();
  }
  const pick = () => $('file').click();
  async function toFile() {
    if (await keepFile(new Blob([S.toFile(latest())], { type: 'application/json' }), `bokstaver-${S.dateOf(today())}.json`)) toast('Filen är sparad.');
  }
  async function fromFile(input) {
    const f = input.files[0];
    input.value = '';
    if (!f) return;
    const r = S.fromFile(f.size < 3e7 ? await f.text() : '');
    if (r.error) { toast(r.error); return; }
    adopt(S.merge(latest(), r.all));
    const here = w => all.writers.find(q => q.id === w.id) || all.writers.find(q => S.sameName(q.who, w.who)), of = r.all.writers, named = list => listed(list.map(w => w.who)), out = of.filter(w => !here(w));
    if (!me && of.length === 1 && !out.length) choose(here(of[0]));
    save();
    shut('settings'); home('today');
    toast([of.length > out.length ? `Inläst: ${named(of.filter(here))}.` : '', out.length ? `${named(out)} fick inte plats: det finns plats för ${S.ROOM.writers} som skriver.` : ''].join(' ').trim());
  }
  async function remove() {
    const { id, who } = me, also = family() ? family().also('bokstaver') : '';
    if (!await ask({ title: `Ta bort ${who}?`, text: `Alla bokstäver, dagar och bläck försvinner.${also || ' Det går inte att ångra.'}`, yes: `Ta bort ${who}`, no: 'Behåll' })) return;
    latest();
    all.writers = all.writers.filter(w => w.id !== id);
    if (me && me.id === id) choose(all.writers[0] || null);
    save();
    shut('settings'); home('today');
  }

  // ── Who writes ───────────────────────────────────────────────────────────

  const people = act => h('ul', { class: 'bk-writers' }, all.writers.map(w => {
    const b = h('button', { type: 'button', 'aria-current': w === me ? 'true' : null, style: `--ink:${D.inkOf(w.ink)[0]}` }, h('i', { class: 'bk-face', text: [...w.who][0].toUpperCase() }), h('span', {}, h('b', { text: w.who }), h('small', { text: `${S.learnedAll(w)} bokstäver sitter, ${several(w.days.length, 'dag', 'dagar')}` })));
    b.addEventListener('click', () => act(w));
    return h('li', {}, b);
  }));
  function writes({ id, who }) {
    const w = latest().writers.find(q => q.id === id);
    if (w) { choose(w); save(); } else toast(`${who} är borttagen.`);
    home('today');
  }
  function writers() {
    latest();
    $('writers-body').replaceChildren(people(w => { shut('writers'); writes(w); }), h('div', { class: 'bk-dialog-foot' }, button({ icon: 'plus', label: 'En till skrivare', act: () => { shut('writers'); hello(true); } })));
    open('writers');
  }

  // ── The page ─────────────────────────────────────────────────────────────

  const app = { me: () => me, note, lesson: ch => lesson(ch), check: () => check(), refresh: () => home() };

  /** Leaves the exercise. Every letter that was finished is kept already, so there is nothing to ask about. */
  const quit = () => { if (Stage.now) Stage.now.end(); };

  function init() {
    reread();
    registerActions({
      'bk:tab': (e, el) => home(el.dataset.tab),
      'bk:tabkey': e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const t = TABS[(TABS.indexOf(tab) + d + TABS.length) % TABS.length]; home(t); $('tab-' + t).focus(); },
      'bk:quit': quit,
      'bk:help': () => open('help'),
      'bk:settings': settings,
      'bk:writers': writers,
      'bk:close': (e, el) => shut(el.closest('dialog')),
      'bk:pick': pick,
      'bk:file': (e, el) => fromFile(el),
      'bk:print': paper,
      'bk:family': () => { if (family()) family().open(); },
    });
    for (const d of document.querySelectorAll('.bk-dialog')) d.addEventListener('click', e => { if (e.target === d) d.close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && Stage.now && !document.querySelector('dialog[open]')) quit(); });
    document.addEventListener('bk:theme', () => { if (!Stage.now && !$('home').hidden) home(); });
    // A tablet is put away with the page open and taken out again the next day.
    let day = today();
    const woken = () => { if (document.hidden || day === today()) return; day = today(); if (!Stage.now && !$('home').hidden && !document.querySelector('dialog[open]')) home(); };
    document.addEventListener('visibilitychange', woken); window.addEventListener('pageshow', woken); window.addEventListener('focus', woken);
    // The same page in another window has written something down: this one goes on from there. One that has slept has not been told.
    window.addEventListener('storage', e => { if (e.key === S.KEY) follow(); });
    window.addEventListener('pageshow', e => { if (e.persisted) follow(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) follow(); });
    for (const [what, down] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false], ['keydown'], ['input']]) document.addEventListener(what, () => { touched = Date.now(); if (down !== undefined) held = down; }, { capture: true, passive: true });
    document.addEventListener('scroll', () => { moved = Date.now(); }, { capture: true, passive: true });
    // A dialog has been shut, the family's too: what waited for that comes at once.
    document.addEventListener('close', () => { if (later) follow(); else if (!$('hello').hidden) whoThereAre(); }, true);
    let wide = window.innerWidth;
    window.addEventListener('resize', () => { if (Math.abs(window.innerWidth - wide) < 2) return; wide = window.innerWidth; if (!Stage.now && !$('home').hidden && (tab === 'today' || tab === 'mine') && !document.querySelector('dialog[open]')) { if (tab === 'mine') MINE.view.repaint(); else home(); } });
    home();
  }

  // latest, take, save and busy are for bokstaver-family.js.
  return { init, latest, take, save, busy, inspect: () => ({ all, me, tab, set, stage: Stage.now }) };
})();

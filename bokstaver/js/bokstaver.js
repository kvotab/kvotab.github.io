/* ==========================================================================
   BOKSTÄVER (bokstaver.html)

   The page itself: who is writing, the four tabs, and what happens when an
   exercise is begun and when it is over. What an exercise does is in
   bokstaver-lesson.js and bokstaver-play.js; what is remembered, in
   bokstaver-store.js; and what is said and pressed about that, in
   bokstaver-kept.js and bokstaver-settings.js.

   Everything is kept in this browser. It goes to the family's other devices
   when somebody has chosen that (bokstaver-family.js), and nowhere else.
   ========================================================================== */
const BK = (() => {
  'use strict';

  const GL = BK_GLYPHS, SAY = BK_SAY, D = BK_DRAW, S = BK_STORE, SAFE = BK_SAFE, L = BK_LESSON, PLAY = BK_PLAY, W = BK_WORDS, MINE = BK_MINE, PAPER = BK_PAPER, OVER = BK_OVER, HELP = BK_HELP, KEPT = BK_KEPT, SETTINGS = BK_SETTINGS, Stage = BK_STAGE;
  const { $, h, icon, button, seg, open, shut, toast, anew, adrift, WEEKDAYS, several, farText, listed } = BK_DOM;

  let all = S.fresh(), me = null, tab = 'today', set = 'small', kept = true;
  let picked = null;   // letters that are being picked out to be practised together
  const today = () => S.dayOf();
  function choose(w) { me = w; all.now = w ? w.id : null; set = me ? me.sets[0] : 'small'; away = ''; picked = null; }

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
  let text = null;     // what this page last read or wrote
  let stale = false;   // is there more in `me` than what is seen?
  let away = '';       // who was writing here, and has been taken away somewhere else

  function save() {
    const put = KEPT.write(all);
    kept = put !== false;
    if (kept) text = put;
    // Asked for once there is something to lose: without it Safari may clean up after a week.
    if (kept && !save.asked) { save.asked = true; SAFE.askToLast(); }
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
    try { now = localStorage.getItem(S.KEY); } catch (e) { /* a browser may refuse to be asked */ }
    if (now === text) return false;
    text = now;
    const next = S.read(now);
    if (!next && now !== null) KEPT.damaged(now);
    // What this browser had no room for is only here: none of it is to go.
    if (next) adopt(kept ? next : S.merge(next, all));
    return !!next;
  }
  /*
    Goes on with another store altogether: a copy, a file, or this one without
    somebody. `who` is the id of the one who is to write, null for nobody. If
    it is not said, whoever writes here goes on, if they are in it.
  */
  function replace(next, who) {
    const had = me, at = id => all.writers.find(w => w.id === id) || null;
    adopt(next);
    if (who !== undefined) choose(at(who)); else if (!had || !all.writers.includes(me)) choose(at(next.now) || (had && all.writers[0]) || null);
    save();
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

  let touched = 0, moved = 0, held = false, later = 0, settling = 0;
  const typing = () => !!document.activeElement && document.activeElement.matches('.bk input[type="text"], .bk textarea, #bk-settings input[type="text"]'), ago = time => Math.abs(Date.now() - time); // a clock may be put back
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
    if (news) settled();
    stale = false;
  }
  /** Something that Settings tell of, or the first page, is known by now. Not under a finger: a button that is drawn anew while it is held down is never pressed. */
  function settled() {
    clearTimeout(settling);
    if (held && ago(touched) < 5000) { settling = setTimeout(settled, 300); return; }
    if ($('settings').open && !typing()) inPlace($('settings-body'), $('settings-body'), SETTINGS.draw);
    if (!$('hello').hidden) whoThereAre();
  }
  /** Something is drawn anew, and whoever looks at it stays where they were; the keyboard, too. */
  function inPlace(host, scroll, how, or) {
    const top = scroll.scrollTop;
    anew(host, how, or);
    scroll.scrollTop = top;
  }
  /** Goes on with what the family's other devices have done: only when busy() is false, or somebody has asked for it. */
  function take(next) { adopt(next); still(); save(); redraw(); }

  // ── Words for days ───────────────────────────────────────────────────────

  function when(day) {
    const d = day - today();
    if (d <= 0) return 'i dag';
    if (d === 1) return 'i morgon';
    if (d < 7) return 'på ' + WEEKDAYS[(day + 4) % 7];
    return d < 14 ? 'om en vecka' : `om ${Math.round(d / 7)} veckor`;
  }

  /** When letters that were missed come back: the day, if it is one and the same. One that is not practised yet has none. */
  function back(chars) {
    const days = [...new Set(chars.map(ch => { const s = S.peek(me, ch); return s.level ? when(s.due) : 'snart'; }))];
    return `${chars.length === 1 ? 'Den' : 'De'} kommer tillbaka ${days.length === 1 ? days[0] : 'snart'}.`;
  }

  /** In Safari on an iPad or a phone, from where a page can be put on the home screen. */
  const inSafari = () => navigator.standalone === false && navigator.maxTouchPoints > 1;

  // ── Which part of the page is seen ───────────────────────────────────────

  let seen = false; // has the page shown anything yet?
  function show(part) {
    const first = !seen; seen = true;
    for (const id of ['hello', 'home', 'done']) $(id).hidden = id !== part;
    $('who').hidden = !me || part === 'hello';
    $('content').scrollTop = 0;
    // What had the keyboard is gone with the part it was in: it goes on where there is something new.
    if (part === 'done' || (!first && adrift())) $(part === 'home' ? 'tab-' + tab : part).focus({ preventScroll: true });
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
    const ready = () => { start.disabled = !field.value.trim() || left === null; field.enterKeyHint = left === null ? 'next' : 'done'; filled = left !== null || field.value !== given; };
    field.oninput = ready;
    // The name is written: Return begins, or goes on to what is still to be said. (The keyboard of an iPad is gone by that, and the question seen.)
    field.onkeydown = e => {
      if (e.key !== 'Enter' || !field.value.trim()) return;
      if (left !== null) start.click(); else { const both = hands.firstElementChild; both.tabIndex = -1; both.focus(); }
    };
    start.onclick = () => {
      latest();
      // A family's devices know a child by the name. So does whoever is asked who writes: nobody is made twice.
      let w = (!me || shared()) && all.writers.find(q => S.sameName(q.who, field.value));
      if (!w && all.writers.length >= S.ROOM.writers) { toast(`Det finns plats för ${S.ROOM.writers} som skriver. Ta bort någon under Inställningar först.`); return; }
      if (!w && me && all.writers.some(q => S.sameName(q.who, field.value))) { toast(`Det finns redan någon som heter ${S.named(field.value)}.`); field.focus(); return; }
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
    $('hello-days').hidden = all.writers.length > 0 || !KEPT.some();
    // Whoever has said in the family who uses this device need not say it again.
    const name = me || called(user) ? '' : user;
    if (field.value === given && name !== given) { field.value = given = name; field.oninput(); }
  }
  /** The alphabet writes itself over the top of the first page. */
  function helloFilm() {
    const c = $('hello-film'), mini = helloFilm.mini = helloFilm.mini || new MINE.Mini(c), P = BK_PATH;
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
    if (to && to !== tab) picked = null;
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

  const minutes = p => Math.max(1, Math.round(p.review.length * 0.45 + p.fresh.length * 1.7 + (p.word ? 0.7 : 0)));
  const SETS = [['small', 'Små'], ['big', 'Stora'], ['figure', 'Siffror']];

  /*
    What there is to do first today: Kollen, the day's pass, what is left of
    either, or nothing more. Gives { head, text, acts } and what is seen
    beside it: film, letters that write themselves, or own, letters as they
    were written.
  */
  function hero() {
    const day = today(), p = S.todays(me, day), left = [...p.fresh, ...p.review];
    if (!me.checked) {
      const c = S.toCheck(me, day), skip = button({ label: c.begun ? 'Hoppa över resten' : 'Hoppa över', cls: 'bk-btn-quiet', act: () => { note(S.skipCheck); home(); } });
      if (c.begun) return { head: 'Fortsätt Kollen', text: `Det är ${several(c.left.length, 'bokstav', 'bokstäver')} kvar. Sedan får du se vilka som redan går rätt väg, och vilka som är värda att byta väg på.`, acts: [button({ label: 'Fortsätt', icon: 'go', after: true, go: true, act: check }), skip] };
      return { head: 'Först: Kollen', text: `Skriv alfabetet som du brukar göra. Sedan får du se vilka bokstäver som redan går rätt väg, och vilka som är värda att byta väg på. Det tar ungefär ${['', 'en minut', 'två minuter', 'tre minuter'][Math.round(c.all.length / 10)] || `${Math.round(c.all.length / 10)} minuter`}.`, acts: [button({ label: 'Börja', icon: 'go', after: true, go: true, act: check }), skip] };
    }
    const time = `Ungefär ${several(minutes(p), 'minut', 'minuter').replace(' ', '\u00a0')}.`;
    if (p.begun && !p.over) {
      return { head: 'Fortsätt passet', film: left.length ? left : p.done, text: [p.done.length ? `Klart: ${listed(p.done)}.` : '', `Kvar: ${listed([...left, ...(p.word ? ['ett ord'] : [])])}.`, time].filter(Boolean).join(' '), acts: [button({ label: 'Fortsätt', icon: 'go', after: true, go: true, act: session })] };
    }
    if (!p.over && left.length) return { head: 'Dagens pass', film: left, text: [p.fresh.length ? `Nytt: ${listed(p.fresh)}.` : '', p.review.length ? `Repetera: ${listed(p.review)}.` : '', time].filter(Boolean).join(' '), acts: [button({ label: 'Börja', icon: 'go', after: true, go: true, act: session })] };
    const next = Math.min(...S.taught(me).map(ch => S.peek(me, ch)).filter(q => q.level).map(q => q.due)), more = SETS.map(q => q[0]).filter(k => !me.sets.includes(k)), again = S.plan(me, day), further = p.over && again.fresh.length + again.review.length > 0;
    return {
      head: 'Klart för i dag', own: p.done,
      text: [p.done.length ? `Du har övat på ${listed(p.done)}.` : '', Number.isFinite(next) && next > day ? `Nästa repetition kommer ${when(next)}.` : '', 'Vill du skriva mer finns ord, gåtor och Blixten.'].filter(Boolean).join(' '),
      acts: [button({ label: 'Skriv ord', icon: 'words', go: true, act: () => home('write') }), further ? button({ label: 'En runda till', icon: 'again', act: session }) : null,
        !further && more.length ? button({ label: { small: 'Börja med små bokstäver', big: 'Börja med stora bokstäver', figure: 'Börja med siffror' }[more[0]], act: () => { note(w => { w.sets = SETS.map(q => q[0]).filter(k => k === more[0] || w.sets.includes(k)); }); home(); } }) : null],
    };
  }
  /** A letter as this writer made it at its best, or as it is taught. */
  const asWritten = (ch, wide = 120) => { const s = S.peek(me, ch); return s.best ? D.inkSvg(s.best.ink, { wide }) : D.letterSvg(GL.glyph(ch, S.styleOf(me)), { wide }); };

  function drawToday() {
    const q = hero(), t = me.checked ? S.timeFor(me, today()) : '', nextInk = S.inks(me).find(i => !i.open);
    const film = q.film ? h('canvas', { id: 'bk-today-film', class: 'bk-strip-film', role: 'img', 'aria-label': `Bokstäverna: ${listed(q.film)}` }) : null;
    const own = q.own && q.own.length ? h('div', { class: 'bk-hero-own', role: 'img', 'aria-label': `Dagens bokstäver: ${listed(q.own)}`, html: q.own.slice(0, 12).map(ch => asWritten(ch)).join('') }) : null;
    const invite = (o) => h('section', { class: 'bk-card bk-invite' }, h('h2', { text: o.head }), h('p', { class: 'bk-dim', text: o.text }), h('div', { class: 'bk-row' }, button({ icon: o.icon, label: o.label, small: true, act: o.act })));
    $('today').style.setProperty('--ink', D.inkOf(me.ink)[0]);
    $('today').replaceChildren(
      h('section', { class: 'bk-card bk-hero' + (film || own ? '' : ' is-bare') },
        h('p', { class: 'bk-hi', text: `Hej ${me.who}!` }), h('h2', { text: q.head }), film || own, h('p', { class: 'bk-hero-text', text: q.text }), h('div', { class: 'bk-row' }, q.acts)),
      h('div', { class: 'bk-cards' },
        t === 'same' ? invite({ head: 'Samma mening', text: me.same.length ? 'Det är dags att skriva den igen. Då syns det vad som har hänt sedan sist.' : 'Skriv en mening nu och samma mening igen om två veckor. Då syns det vad som har hänt.', icon: 'row', label: 'Skriv meningen', act: same }) : null,
        t === 'check' ? invite({ head: 'Kollen igen', text: 'Det var två månader sedan. Skriv alfabetet som du brukar, och se vad som har bytt väg.', icon: 'look', label: 'Gör Kollen', act: check }) : null,
        h('section', { class: 'bk-card' }, h('h2', { text: 'Sitter i handen' }), OVER.bars(me)),
        h('section', { class: 'bk-card' }, h('h2', { text: me.days.length ? several(me.days.length, 'dag', 'dagar') + ' med pennan' : 'Dagar med pennan' }), week(), nextInk ? h('p', { class: 'bk-dim', text: `Nästa bläck: ${nextInk.name}, vid ${nextInk.need}.` }) : null)));
    if (film) stripFilm(film, q.film);
  }
  /** The last seven days, today last. */
  function week() {
    const t = today();
    return h('ol', { class: 'bk-week' }, Array.from({ length: 7 }, (_, i) => { const d = t - 6 + i, on = me.days.includes(d); return h('li', { class: (on ? 'is-on' : '') + (d === t ? ' is-today' : ''), 'aria-label': `${WEEKDAYS[(d + 4) % 7]}: ${on ? 'skrev' : 'skrev inte'}` }, h('i', {}, on ? icon('check') : null), h('span', { text: WEEKDAYS[(d + 4) % 7].slice(0, 2) })); }));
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

  function drawLetters() {
    const style = S.styleOf(me), host = $('letters'), bar = h('div', { class: 'bk-picking' });
    host.style.setProperty('--ink', D.inkOf(me.ink)[0]);
    const pick = on => inPlace(host, $('content'), () => { picked = on ? new Set() : null; drawLetters(); }, () => host.querySelector(on ? '.bk-tile' : '.bk-row .bk-btn'));
    /** What can be done with those that are picked out, as they are. */
    function chosen() {
      const list = GL.FAMILIES.flatMap(f => f.chars).filter(ch => picked.has(ch));
      bar.replaceChildren(h('p', { role: 'status', text: list.length ? `${list.length === 1 ? 'Vald' : 'Valda'}: ${listed(list)}` : 'Tryck på de bokstäver du vill öva på.' }),
        button({ icon: 'pen', label: 'Öva', go: true, small: true, disabled: !list.length, act: () => together(list) }), button({ icon: 'print', label: 'Skriv ut', small: true, disabled: !list.length, act: () => PAPER.dialog(app, { picked: list, set }) }), button({ label: 'Avbryt', small: true, cls: 'bk-btn-quiet', act: () => pick(false) }));
    }
    if (picked) chosen();
    host.replaceChildren(...[
      h('div', { class: 'bk-row is-between' }, seg('Vilka bokstäver', SETS, set, v => { set = v; inPlace(host, $('content'), drawLetters); }), picked ? null : h('div', { class: 'bk-row' }, button({ icon: 'many', label: 'Välj flera', small: true, act: () => pick(true) }), button({ icon: 'print', label: 'Skriv ut', small: true, act: () => PAPER.dialog(app, { set }) }))),
      picked ? bar : null,
      ...GL.FAMILIES.filter(f => f.set === set).map(f => h('section', { class: 'bk-family' },
        h('div', { class: 'bk-family-head' }, h('h2', { text: f.name }), h('p', { text: f.text })),
        h('div', { class: 'bk-tiles' }, f.chars.map(ch => {
          const s = S.peek(me, ch), state = s.level >= S.SITS ? 'in' : s.level ? 'on' : 'new', say = { in: 'sitter', on: 'på väg', new: 'ny' }[state];
          const b = h('button', { type: 'button', class: 'bk-tile', 'data-state': state, 'aria-label': `${SAY.cap(SAY.theOne(ch))}, ${say}`, 'aria-pressed': picked ? String(picked.has(ch)) : null });
          b.innerHTML = D.letterSvg(GL.glyph(ch, style), { wide: 186, top: -GL.CAP - 42 });
          b.append(h('span', { class: 'bk-tile-dots', 'aria-hidden': 'true' }, [1, 2, 3].map(i => h('i', { class: s.level >= i ? 'is-on' : null }))));
          b.addEventListener('click', () => {
            if (!picked) { lesson(ch); return; }
            if (!picked.delete(ch)) picked.add(ch);
            b.setAttribute('aria-pressed', String(picked.has(ch))); chosen();
          });
          return b;
        }))))].filter(Boolean));
  }

  // Write -------------------------------------------------------------------

  function drawWrite() {
    const best = Math.max(0, ...me.runs.map(r => r[1])), big = (o) => { const b = h('button', { type: 'button', class: 'bk-game' }, h('span', { class: 'bk-game-icon' }, icon(o.icon)), h('span', { class: 'bk-game-text' }, h('b', { text: o.name }), h('span', { text: o.text }))); b.addEventListener('click', o.act); return b; };
    $('write').replaceChildren(
      h('section', { class: 'bk-card' }, h('h2', { text: 'Ord och meningar' }), h('p', { class: 'bk-dim', text: 'Skriv av på linjerna. Du får se vilka bokstäver som gick rätt väg och hur jämn raden blev.' }),
        h('div', { class: 'bk-chips' }, button({ label: 'Egna ord', icon: 'pen', act: ownWords }), W.themesFor(me).map(t => button({ label: t.name, act: () => words(t.id) }))),
        h('div', { class: 'bk-row' }, h('span', { class: 'bk-dim', id: 'bk-size-label', text: 'Storlek på raderna' }), seg('Storlek på raderna', [['stor', 'Stor'], ['mellan', 'Mellan'], ['liten', 'Liten']], me.size, v => note(w => { w.size = v; })))),
      h('div', { class: 'bk-games' },
        big({ icon: 'bolt', name: 'Blixten', text: best ? `Så många bokstäver du hinner på en minut. Ditt rekord: ${best}.` : 'Så många bokstäver du hinner på en minut. Bara rätt väg räknas.', act: blitz }),
        big({ icon: 'riddle', name: 'Gåtor', text: 'Skriv svaret, en bokstav i taget.', act: riddles }),
        big({ icon: 'row', name: 'Samma mening', text: 'Skriv den då och då, och se vad som har hänt sedan sist.', act: same }),
        big({ icon: 'page', name: 'Ett tomt papper', text: 'Rader att skriva vad du vill på. Spara det som en bild.', act: free }),
        big({ icon: 'look', name: 'Kollen', text: 'Skriv alfabetet som du brukar, och se vilka bokstäver som går rätt väg.', act: check })));
  }

  // ── Exercises ────────────────────────────────────────────────────────────

  /*
    Runs one on the stage and comes back to the page however it ends. `fn`
    gives what is shown afterwards, or nothing. `about` is the part of Help
    that tells of it.
  */
  async function onStage(opt, fn) {
    const s = Stage.begin({ me, note, ...opt });
    let after = null, broken = false;
    try { after = await fn(s); } catch (e) { if (e !== Stage.QUIT) { broken = true; reportFailure('bokstaver: an exercise', e); } }
    const mine = Stage.now === s || Stage.now === null;
    s.end();
    if (!mine) return;
    if (after) after(); else home();
    if (broken) toast(`Övningen avbröts av något oväntat.${kept ? ' Det du hann skriva är sparat.' : ''}`);
  }

  /** One letter: looked at, followed, written by oneself. */
  const lesson = ch => onStage({ title: SAY.cap(SAY.theOne(ch)), steps: 2, about: 'letter' }, async s => {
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

  /*
    Several letters: those that are known already in no order, and then each
    new one for itself. What came of them is put in `letters` as they are done.
    Gives how many steps it took.
  */
  async function practise(s, { review, fresh }, letters) {
    const title = $('title').textContent;
    let at = 0;
    if (review.length) { Object.assign(letters, await L.mix(s, review, { steps: q => s.step(0, q) })); s.step(++at); }
    for (const ch of fresh) { s.words([]); $('title').textContent = SAY.cap(SAY.theOne(ch)); letters[ch] = await teach(s, ch, at); at += 2; s.step(at); }
    $('title').textContent = title;
    return at;
  }
  const stepsOf = p => (p.review.length ? 1 : 0) + p.fresh.length * 2;

  /** Letters that somebody has picked out. */
  const together = chars => {
    const p = { review: chars.filter(ch => S.peek(me, ch).level > 0), fresh: chars.filter(ch => !S.peek(me, ch).level) };
    return onStage({ title: chars.length === 1 ? SAY.cap(SAY.theOne(chars[0])) : 'Valda bokstäver', steps: stepsOf(p), about: 'letter' }, async s => {
      const before = snapshot(), letters = {};
      await practise(s, p, letters);
      return () => { picked = null; done({ title: 'Klart!', letters, before, again: () => together(chars) }); };
    });
  };

  /** The day's practice, from where it was broken off if it was. */
  const session = () => {
    let p = null;
    note(w => { p = S.begin(w, today()); });
    if (!p) return null;
    return onStage({ title: 'Dagens pass', steps: stepsOf(p) + (p.word ? 1 : 0), about: 'letter' }, async s => {
      const before = snapshot(), letters = {}, own = [...p.done, ...p.fresh, ...p.review];
      await practise(s, p, letters);
      if (p.word) {
        const list = W.listFor(own), kind = { alla: 'small', namn: 'big', tal: 'figure' }[list];
        s.opt.about = 'word';
        await PLAY.word(s, W.pick(list, own.filter(ch => GL.setOf(ch) === kind), [], Math.random, window.innerWidth < 500 ? 8 : 10), { head: { alla: 'Och ett ord', namn: 'Och ett namn', tal: 'Och ett tal' }[list], more: 'Klar' });
        s.note(w => S.wordDone(w, today()));
      }
      return () => done({ title: 'Klart för i dag!', letters, before, day: true });
    });
  };

  const words = theme => onStage({ title: theme === 'egna' ? 'Egna ord' : W.THEMES.find(t => t.id === theme).name, about: 'word' }, s => PLAY.words(s, theme));

  const blitz = () => onStage({ title: 'Blixten', help: false }, async s => {
    const r = await PLAY.blitz(s), wrong = [...new Set(r.wrong)];
    let record = false;
    s.note(w => { record = S.ran(w, r.right, today()); for (const ch of wrong) S.slip(w, ch, today()); });
    return () => done({ title: record && r.right ? `${several(r.right, 'bokstav', 'bokstäver')}. Nytt rekord!` : several(r.right, 'bokstav', 'bokstäver') + ' på en minut', text: wrong.length ? `${listed(wrong)} gick en annan väg. ${back(wrong)}` : r.all > r.right ? 'Några blev svåra att läsa, och de räknas inte.' : r.right ? 'Alla gick rätt väg.' : 'Sätt pennan i den första rutan, så startar klockan.', chart: true, again: blitz });
  });

  const riddles = () => onStage({ title: 'Gåtor', about: 'letter' }, async s => {
    const pool = W.RIDDLES.slice();
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    for (const r of pool) { await PLAY.riddle(s, r); await s.choose([{ label: 'Nästa gåta', icon: 'go', after: true, go: true, value: 1 }]); }
  });

  /*
    The alphabet as it is written without anybody having said anything. It is
    kept sheet by sheet, so one that is broken off goes on where it was; what
    was written before that is among what is shown when it is over.
  */
  const check = () => {
    const day = today(), { all: chars, left } = S.toCheck(me, day), per = window.innerWidth < 600 ? 8 : 10, again = me.checked > 1, found = {};
    for (const ch of chars) { const q = left.includes(ch) ? null : S.lookedAt(me, ch, day); if (q) found[ch] = q; }
    return onStage({ title: 'Kollen', steps: Math.ceil(left.length / per), about: 'letter' }, async s => {
      await L.check(s, left, (sheet, last) => {
        for (const [ch, q] of Object.entries(sheet)) found[ch] = { ...q, ink: S.pack(q.ink) };
        if (Object.keys(found).length) s.note(w => S.checked(w, sheet, day, last));
      });
      return Object.keys(found).length ? () => checked(chars.filter(ch => found[ch]).map(ch => [ch, found[ch]]), again) : null;
    });
  };

  /** The sentence that is always the same: what it was like is kept, and shown beside the first time. */
  const same = () => onStage({ title: 'Samma mening', about: 'word' }, async s => {
    const before = snapshot(), r = await PLAY.word(s, W.SAME, { head: me.same.length ? 'Samma mening som förut' : 'En mening att jämföra med', text: 'Skriv den som du brukar. Tryck på Klar när du är färdig.', more: 'Klar' });
    s.note(w => S.wroteSame(w, { pace: Math.round(r.pace), right: r.letters.filter(l => l.good).length, all: r.letters.length, even: ['line', 'size', 'lean', 'space'].map(k => (r.measures[k].value === null ? -1 : Math.round(r.measures[k].value * 100))), page: r.page }, today()));
    return () => done({ title: me.same.length > 1 ? 'Då och nu' : 'Nu finns det något att jämföra med', text: me.same.length > 1 ? '' : 'Skriv samma mening igen om två veckor, så syns det vad som har hänt.', same: true, before });
  });

  /** Paper to write whatever one likes on. */
  const free = () => onStage({ title: 'Ett tomt papper', help: false }, async s => {
    await PLAY.free(s, KEPT.paper(me.id), p => MINE.picture(p, 'mitt-papper.png'));
    return null;
  });

  // ── When something is over ───────────────────────────────────────────────

  /** What there was before, to see what has been won. */
  const snapshot = () => ({ inks: S.inks(me).filter(i => i.open).map(i => i.id), sat: Object.keys(me.sat) });

  function done(o) {
    const host = $('done'), kids = [h('h2', { class: 'bk-done-title', text: o.title })];
    host.style.setProperty('--ink', D.inkOf(me.ink)[0]);
    if (o.text) kids.push(h('p', { class: 'bk-done-text', text: o.text }));
    if (o.same) kids.push(MINE.sameness(me.same));
    if (o.letters && Object.keys(o.letters).length) kids.push(h('ul', { class: 'bk-done-list' }, Object.entries(o.letters).map(([ch, r]) => {
      const s = S.peek(me, ch), pic = r.items ? r.items.filter(q => q.star)[0] || r.items.find(q => q.right) : null;
      return h('li', {}, h('span', { class: 'bk-done-pic', html: pic ? D.inkSvg(S.pack(pic.ink), { wide: 120 }) : asWritten(ch) }),
        h('span', { class: 'bk-done-say' }, h('b', { text: `${r.right} av ${r.all} rätt väg` }), h('small', { text: s.level >= S.SITS ? `Sitter! Kommer tillbaka ${when(s.due)}.` : `Kommer tillbaka ${when(s.due)}.` })));
    })));
    if (o.chart && me.runs.length) kids.push(MINE.chart(me.runs));
    if (o.before) {
      for (const k of Object.keys(me.sat).filter(q => !o.before.sat.includes(q))) kids.push(h('div', { class: 'bk-won' }, icon('medal'), h('p', {}, h('b', { text: `Nu sitter alla ${OVER.NAMES[k]}!` })), button({ icon: 'print', label: 'Skriv ut ett diplom', small: true, act: () => MINE.diploma(me, k) })));
      const won = S.inks(me).filter(i => i.open && !o.before.inks.includes(i.id));
      for (const i of won) {
        const c = D.palette().dark ? i.dark : i.day;
        kids.push(h('div', { class: 'bk-won' }, h('span', { class: 'bk-ink-drop', style: `background:${c.length > 1 ? `linear-gradient(100deg, ${c.join(', ')})` : c[0]}` }), h('p', {}, h('b', { text: `Nytt bläck: ${i.name}` })), button({ label: 'Byt till det', small: true, act: (e, b) => { note(w => { w.ink = i.id; }); b.disabled = true; b.querySelector('span').textContent = 'Bytt'; } })));
      }
    }
    const rest = S.plan(me, today()), more = o.day && rest.fresh.length + rest.review.length > 0;
    kids.push(h('div', { class: 'bk-row is-middle' },
      o.next ? button({ label: `Nästa: ${o.next}`, icon: 'go', after: true, go: true, act: () => lesson(o.next) }) : null,
      o.again ? button({ label: 'En gång till', icon: 'again', go: !o.next, act: o.again }) : null,
      more ? button({ label: 'En runda till', act: session }) : null,
      button({ label: 'Till startsidan', go: !o.next && !o.again, act: () => home('today') })));
    host.replaceChildren(h('div', { class: 'bk-card bk-done-card' + (o.same ? ' is-wide' : '') }, ...kids));
    show('done');
  }

  /** What the first look showed: every letter as it was written, and those that went another way. */
  function checked(list, again) {
    const host = $('done'), good = list.filter(([, f]) => f.way === 'right' || f.way === 'almost'), other = list.filter(([, f]) => f.way === 'other'), odd = list.filter(([, f]) => f.way === 'none');
    const lines = [];
    if (other.length) lines.push(`${other.length === 1 ? 'En går' : `${other.length} går`} en annan väg. Tryck på ${other.length === 1 ? 'den' : 'en av dem'} så visar pennan skillnaden. Dem tar vi några i taget.`);
    if (odd.length) lines.push(`${listed(odd.map(q => q[0]))} gick inte att läsa säkert.`);
    if (!lines.length) lines.push('Alla går redan rätt väg. Då är det farten och formen som är kvar att slipa på.');
    host.replaceChildren(h('div', { class: 'bk-card bk-done-card is-wide' },
      h('h2', { class: 'bk-done-title', text: `${good.length} av ${list.length} går ${again ? '' : 'redan '}rätt väg` }),
      h('p', { class: 'bk-done-text', text: lines.join(' ') }),
      h('div', { class: 'bk-alpha' }, list.map(([ch, f]) => {
        const kind = f.way === 'right' || f.way === 'almost' ? 'good' : f.way === 'other' ? 'other' : 'odd';
        const b = h('button', { type: 'button', class: `bk-alpha-tile is-${kind}`, 'aria-label': `${SAY.cap(SAY.theOne(ch))}: ${{ good: 'rätt väg', other: 'en annan väg', odd: 'svår att läsa' }[kind]}`, html: D.inkSvg(f.ink, { wide: 150 }) });
        b.append(h('i', { class: 'bk-badge', 'aria-hidden': 'true' }, icon(kind === 'good' ? 'check' : kind === 'other' ? 'undo' : 'riddle')));
        b.addEventListener('click', () => MINE.look(me, ch, [['Nu', f]], lesson));
        return b;
      })),
      h('div', { class: 'bk-row is-middle' }, button({ label: 'Till dagens pass', icon: 'go', after: true, go: true, act: () => home('today') }))));
    show('done');
  }

  // ── Words of one's own ───────────────────────────────────────────────────

  function ownWords() {
    const field = $('own-field'), was = me.own, first = was.join('\n');
    let over = false;
    field.value = first;
    /** What stands there is kept however the box is shut: nobody types in ten words to lose them with the cross. */
    const keep = () => {
      if (over) return;
      over = true;
      if (field.value === first) { shut('own'); return; }
      // A list of single words may stand on one row, with commas; in a sentence they are its own.
      const rows = field.value.normalize('NFC').split(/[\n;]+/).flatMap(t => { const parts = t.split(',').map(q => q.trim()).filter(Boolean); return parts.length > 1 && parts.every(q => !/\s/.test(q)) ? parts : [t]; });
      const typed = [...new Set(rows.map(t => t.trim().replace(/\s+/g, ' ').slice(0, 60)).filter(t => [...t].some(c => GL.has(GL.plain(c)))))];
      note(w => {
        // A parent may have put in more from another device while this box was open, or taken something away.
        const came = w.own.filter(t => !was.includes(t) && !typed.includes(t)), here = typed.filter(t => !was.includes(t) || w.own.includes(t)), room = S.ROOM.own - came.length;
        if (here.length > room) toast(`Det finns plats för ${S.ROOM.own} rader. De sista kom inte med.`);
        w.own = [...here.slice(0, room), ...came];
      });
      shut('own');
    };
    $('own').onclose = keep;
    $('own-keep').onclick = keep;
    $('own-go').onclick = () => { keep(); if (me && me.own.length) words('egna'); };
    open('own');
  }

  // ── Who writes ───────────────────────────────────────────────────────────

  const people = act => h('ul', { class: 'bk-writers' }, all.writers.map(w => {
    const far = farText(S.learnedAll(w), w.days.length);
    const b = h('button', { type: 'button', 'aria-current': w === me ? 'true' : null, style: `--ink:${D.inkOf(w.ink)[0]}` }, h('i', { class: 'bk-face', text: [...w.who][0].toUpperCase() }), h('span', {}, h('b', { text: w.who }), h('small', { text: far[0].toUpperCase() + far.slice(1) })));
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

  /** What the other scripts of the page need of it. */
  const app = {
    me: () => me, all: () => all, latest, note, replace, home, settled, shared, family, inSafari, stage: () => Stage.now,
    lesson: ch => lesson(ch), check: () => check(), same: () => same(), refresh: () => inPlace($(tab), $('content'), home), renamed: () => home(),
  };

  // Something that nobody had foreseen: the page says so, and how to go on.
  let troubled = -1e9;
  function trouble(e) {
    if (e) reportFailure('bokstaver', e);
    if (performance.now() - troubled < 20000) return;
    troubled = performance.now();
    if (kept) toast('Något gick snett. Svarar sidan inte kan du ladda om den. Det som är gjort är sparat.', { label: 'Ladda om', act: () => location.reload() });
    else toast('Något gick snett. Spara till fil under Inställningar innan du laddar om sidan.');
  }
  /** What the page's own scripts let through; a browser's additions have their own. */
  function watchFaults() {
    const ours = t => /\/(bokstaver|family)\/js\//.test(String(t));
    window.addEventListener('error', e => { if (ours(e.filename)) trouble(); });
    window.addEventListener('unhandledrejection', e => { if (e.reason && ours(e.reason.stack)) trouble(); });
  }
  /** What is pressed, with its faults told of in the same way: { name: fn }. */
  const guarded = acts => Object.fromEntries(Object.entries(acts).map(([name, fn]) => [name, (e, el) => { try { const r = fn(e, el); return r && r.catch ? r.catch(trouble) : r; } catch (x) { return trouble(x); } }]));

  /** Leaves the exercise. Every letter that was finished is kept already, so there is nothing to ask about. */
  const quit = () => { if (Stage.now) Stage.now.end(); };

  function init() {
    watchFaults();
    KEPT.begin(app);
    reread();
    registerActions(guarded({
      'bk:tab': (e, el) => home(el.dataset.tab),
      'bk:tabkey': e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const t = TABS[(TABS.indexOf(tab) + d + TABS.length) % TABS.length]; home(t); $('tab-' + t).focus(); },
      'bk:quit': quit,
      'bk:help': () => HELP.open(),
      'bk:stagehelp': () => HELP.open(Stage.now ? Stage.now.opt.about : ''),
      'bk:settings': () => { latest(); still(); SETTINGS.open(app); },
      'bk:over': () => OVER.open(app),
      'bk:days': () => KEPT.days(),
      'bk:writers': writers,
      'bk:close': (e, el) => shut(el.closest('dialog')),
      'bk:pick': () => KEPT.pick(),
      'bk:file': (e, el) => KEPT.fromFile(el),
      'bk:family': () => { if (family()) family().open(); },
    }));
    // A press beside a box shuts it. One that was begun in the box, to mark what stands in a field, and let go beside it does not.
    let within = false;
    for (const d of document.querySelectorAll('.bk-dialog')) {
      d.addEventListener('pointerdown', e => { within = e.target !== d; });
      d.addEventListener('click', e => { if (e.target === d && !within) d.close(); within = false; });
    }
    document.addEventListener('keydown', e => {
      if (!Stage.now || document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape') { quit(); return; }
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'z') return;
      const back = $('acts').querySelector('[data-key="undo"]:not(:disabled)');
      if (back) { e.preventDefault(); back.click(); }
    });
    document.addEventListener('bk:theme', () => { if (!Stage.now && !$('home').hidden) home(); });
    // A tablet is put away with the page open and taken out again the next day. What lies under a dialog has its turn when that is shut.
    let day = today();
    const woken = () => { if (document.hidden || day === today() || document.querySelector('dialog[open]')) return; day = today(); if (!Stage.now && !$('home').hidden) home(); };
    document.addEventListener('visibilitychange', woken); window.addEventListener('pageshow', woken); window.addEventListener('focus', woken); document.addEventListener('close', woken, true);
    // The same page in another window has written something down: this one goes on from there. One that has slept has not been told.
    window.addEventListener('storage', e => { if (e.key === S.KEY) follow(); });
    window.addEventListener('pageshow', e => { if (e.persisted) follow(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) follow(); });
    for (const [what, down] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false], ['keydown'], ['input']]) document.addEventListener(what, () => { touched = Date.now(); if (down !== undefined) held = down; }, { capture: true, passive: true });
    document.addEventListener('scroll', () => { moved = Date.now(); }, { capture: true, passive: true });
    // A dialog has been shut, the family's too: what waited for that comes at once.
    document.addEventListener('close', () => { if (later) follow(); else if (!$('hello').hidden) whoThereAre(); }, true);
    // What was drawn for the width there was is drawn anew when a tablet or a phone is turned; what lies under a dialog, when that is shut.
    let wide = window.innerWidth;
    const turned = () => {
      if ($('look').open) MINE.look.fit();
      if (Math.abs(window.innerWidth - wide) < 2 || document.querySelector('dialog[open]')) return;
      wide = window.innerWidth;
      if (!$('hello').hidden) helloFilm();
      else if (!Stage.now && !$('home').hidden) { if (tab === 'mine') MINE.view.repaint(); else if (tab === 'today') home(); }
    };
    window.addEventListener('resize', turned);
    document.addEventListener('close', turned, true);
    home();
    // What nobody waits for: the copies, and what is needed without a connection.
    if (document.readyState === 'complete') setTimeout(KEPT.rest, 600); else window.addEventListener('load', () => setTimeout(KEPT.rest, 600), { once: true });
  }

  // latest, take, save and busy are for bokstaver-family.js.
  return { init, latest, take, save, busy, inspect: () => ({ all, me, tab, set, stage: Stage.now }) };
})();

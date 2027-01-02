/* ==========================================================================
   GRÖNSAKSLANDET: TODAY, WHERE THINGS ARE NOTED

   Under the garden: the question whom it is about, a field that takes a word,
   a list or a sentence, the vegetables the family eats most, all of them in
   four drawers, dishes, and what has been eaten that day.

   A press gives a vegetable to everybody who is ticked, and the next takes it
   back; the strip that comes up lets one take it from a single one of them.
   Nothing else is needed to note a dinner. A dish does several at once, and a
   sentence may be about whom it says and about another day than the one that
   is open: the page stays where it is all the same.
   ========================================================================== */
(function (root) {
  'use strict';

  const { $, h, icon, button, open, shut, aim, lost, ready, wrote, renew, thumb, idle, struck, toast, stray, through, bared, swapped, slides, names, count, say, calm } = root.GR_DOM;
  const P = root.GR_PICS, S = root.GR_STORE, G = root.GR_GAME, T = root.GR_TEXT, V = root.GR_VEG, F = root.GR_FACTS, Scene = root.GR_SCENE;

  let app, parts = {}, tiles = new Set();

  const veg = id => S.veg(app.all, id);
  const nameOf = id => { const m = app.all.family.find(x => x.id === id); return m ? m.name : ''; };
  const alone = () => app.all.family.length === 1;
  const everybody = who => who.length === app.all.family.length;
  /** "alla", or their names. */
  const toWhom = who => (everybody(who) ? 'alla' : names(who.map(nameOf)));
  /** The same for a button, where more than a name or two have no room. */
  const forWhom = who => { const all = toWhom(who); return all.length > 22 ? `${count(who.length)} av er` : all; };
  const isOn = id => S.isOn(app.all, veg(id));
  /**
   * Dishes to press: the family's own, and of the page's those of the season with something in them that this family has in
   * its game. What is named first is what makes the dish: no nut mix where nuts are left out, whatever seeds it may have.
   */
  const menu = () => [...app.all.dishes, ...V.DISHES.filter(d => (!d.month || d.month.includes(Number(app.day.slice(5, 7)))) && d.veg.filter(isOn).length > 1 && d.veg.slice(0, Math.max(2, d.sure)).some(isOn))];
  const allDishes = () => [...app.all.dishes, ...V.DISHES];

  // ── A tile ───────────────────────────────────────────────────────────────

  const FACE = P.address(P.wrap(P.face([20, 8, 1]), '0 0 40 20', 80, 40));
  /** The picture of a vegetable that can wake up. */
  function picture(v) {
    const [x, y, k] = P.artOf(v).face;
    return h('span', { class: 'gr-tile-pic' }, P.vegImg(v), h('img', { class: 'gr-face', src: FACE, alt: '', draggable: 'false', style: `left:${(x - 20 * k).toFixed(1)}%;top:${(y - 8 * k).toFixed(1)}%;width:${(40 * k).toFixed(1)}%` }));
  }
  function tile(v, act = press) {
    const t = h('button', { type: 'button', class: 'gr-tile', 'data-veg': v.id, 'data-k': 'veg-' + v.id, 'data-c': v.colour, on: { click: e => act(e, t) } }, picture(v), h('span', { class: 'gr-tile-name', text: v.shown }), h('span', { class: 'gr-tile-who' }));
    return t;
  }
  /** A tile that shows how things are, and is pressed to change them. */
  function live(v) { const t = tile(v); tiles.add(t); show(t); return t; }

  function show(t) {
    const id = t.dataset.veg, v = veg(id);
    if (!v) return;
    const had = app.all.family.filter(m => S.has(app.all, app.day, m.id, id)), here = S.here(app.all), n = here.filter(x => had.some(m => m.id === x)).length;
    const on = n === here.length && n > 0, some = !on && had.length > 0, key = had.map(m => m.id + m.animal).join();
    t.classList.toggle('is-on', on); t.classList.toggle('is-some', some);
    t.setAttribute('aria-pressed', on ? 'true' : n ? 'mixed' : 'false');
    t.setAttribute('aria-label', had.length ? `${v.name}: ${alone() ? 'uppskrivet' : everybody(had.map(m => m.id)) ? 'alla har ätit' : names(had.map(m => m.name)) + ' har ätit'}` : v.name);
    if (t.dataset.key !== key) {
      t.dataset.key = key;
      // Everybody is a tick; some of them are their heads, beside the picture. More than three would reach down over the name.
      const most = had.length > 3 ? 2 : 3, full = had.length === app.all.family.length;
      t.lastElementChild.replaceChildren(...(full && had.length ? [h('span', { class: 'gr-tile-all' }, icon('check'))] : [...had.slice(0, most).map(m => P.headImg(m.animal, 'gr-mini')), ...(had.length > most ? [h('b', { text: '+' + (had.length - most) })] : [])]));
    }
  }

  // The second of two quick presses on the same tile would take back what the first gave.
  const TWICE = 350;
  let last = { id: '', at: -1e9 };
  function press(e, t) {
    const id = t.dataset.veg, now = performance.now(), Bars = root.GR_BARS, was = Bars.before(e);
    if (was !== undefined && was !== t) { if (was) was.click(); return; }
    if (through(e) || (e.detail > 0 && last.id === id && now - last.at < TWICE)) return;
    last = { id, at: now };
    // (What comes of it is shown further down or on top: not every browser holds on to what is in view when something grows above it.)
    app.press(id, t.querySelector('.gr-tile-pic').getBoundingClientRect(), true);
    Bars.clear(t);
    if (parts.found.contains(t) && S.here(app.all).every(m => S.has(app.all, app.day, m, id))) met();
  }

  // ── The question ─────────────────────────────────────────────────────────

  function question() {
    const { all, day } = app, now = day === app.today(), who = S.here(all), subject = alone() ? 'du' : everybody(who) ? 'alla' : null;
    parts.ask.replaceChildren(now ? 'Vad har ' : 'Vad åt ', ...(subject ? [subject === 'du' ? 'du' : h('b', { text: 'alla' })] : who.flatMap((id, i) => [i ? (i === who.length - 1 ? ' och ' : ', ') : '', h('b', { text: nameOf(id) })])), now ? ' ätit i dag?' : ` ${Scene.dayWhen(day, app.today())}?`);
  }

  // ── The field ────────────────────────────────────────────────────────────

  /*
    A sentence stays in the field until all of it is noted or answered: what
    stands on the day already gets a tick, what was in a dish is asked, and so
    is what a word means that nobody here knows. Nothing is lost on the way,
    and noting it twice notes it once.

      left      how much there is still to do in it
      passed    what has been seen to: dishes that were noted, and words that
                are of no concern here
      ticks     whom one has ticked so far as an answer to who "barnen" are
      hers      who "hon" is in this text; in the next it may be another one
      when      which day "i helgen" was in this text, when that has been answered
      spent     what was looked for has been found and pressed: the word has
                done its work
  */
  let left = 0, passed = new Set(), ticks = {}, hers = {}, when = null, spent = false;
  /**
   * If it was the only one the field is emptied, as after Enter. Else they stay,
   * for more of them may be meant, with the rest of the page under them again;
   * what is written next takes the word's place.
   */
  function met() {
    if (parts.found.querySelectorAll('.gr-tile').length < 2) { clean(); lower(); return; }
    spent = true; parts.rest.hidden = false; parts.found.classList.add('is-spent');
    if (document.activeElement === parts.field) parts.field.select();
  }
  const clean = () => { if (parts.field.value) bared(); parts.field.value = ''; typed(); };
  /** Whoever goes elsewhere leaves a word that has done its work behind. */
  const tidy = () => { if (spent) { parts.field.value = ''; typed(); } };
  /** Something in it has been seen to. When nothing is left the field is emptied. */
  function settle() { look(); if (left) { swapped(); return; } clean(); lower(); }

  /*
    A phone's keyboard lies over the lower half of the page. The field goes up,
    so that there is room under it for what is found, and when all is noted the
    garden comes back. (Not when the field merely loses the focus to something
    that is being pressed: that must not move, away().)
  */
  let raised = null, gone = false;
  function raise() {
    if (!thumb()) return;
    const c = $('content'), from = raised ? raised.from : c.scrollTop;
    raised = { from }; firstTip();
    $('askrow').scrollIntoView({ block: 'start' });
    raised.to = c.scrollTop;
  }
  function lower() {
    const c = $('content'), back = !!raised && Math.abs(c.scrollTop - raised.to) < 40, from = raised && raised.from;
    if (raised && !back) gone = true;      // it would push down what one has scrolled to
    raised = null; firstTip();
    if (back) c.scrollTop = from;
  }
  const away = () => { if (!parts.field.value && !struck() && idle() > 400) lower(); };
  /** What to do, for whoever has not pressed an animal yet. While something is written on a phone it makes room for what is found. */
  function firstTip() { parts.hint.hidden = gone || !!raised || alone() || app.all.seen.includes('valj') || app.day !== app.today(); }
  /** Something is noted and there is more to do: what is told of it has its place over the question, so that has to be in sight. */
  function heed() {
    const q = $('askrow').getBoundingClientRect(), c = $('content').getBoundingClientRect();
    if (q.top < c.top || q.bottom > c.bottom) $('askrow').scrollIntoView({ block: 'start' });
  }
  /**
   * How much of the page the keyboard hides: what stands at its lower edge
   * stands on it instead. So little is left then that nothing may lie over a
   * question (is-keyed), and on a phone on its side hardly more than the field
   * (is-scant): there it stands where it is written.
   */
  function keyboard() {
    const eye = window.visualViewport, n = eye.scale > 1.01 ? 0 : $('content').getBoundingClientRect().bottom - (eye.pageTop - window.scrollY) - eye.height, up = n > 60;
    document.documentElement.style.setProperty('--gr-keys', `${up ? Math.round(n) : 0}px`);
    parts.found.classList.toggle('is-keyed', up); parts.found.classList.toggle('is-scant', up && eye.height < 300);
  }

  let telling = 0;
  function typed() {
    const text = parts.field.value, blank = !text.trim();
    clearTimeout(telling);
    parts.clear.hidden = !text;
    parts.rest.hidden = !blank; parts.found.hidden = blank; spent = false; parts.found.classList.remove('is-spent');
    if (blank) { passed = new Set(); ticks = {}; hers = {}; when = null; }
    look();
    // Told when the writing has paused, and not for every letter.
    if (!blank) telling = setTimeout(() => {
      const lines = [...parts.found.querySelectorAll('[data-say]')].map(e => e.dataset.say || e.textContent), hits = [...parts.found.querySelectorAll('.gr-tile')].map(t => veg(t.dataset.veg).name.toLowerCase());
      say(lines.length ? lines.map(t => t.replace(/[.?]*$/, m => m || '.')).join(' ') : `${hits.length || 'Inga'} ${hits.length === 1 ? 'träff' : 'träffar'}${hits.length ? ': ' + names(hits.slice(0, 4)) : ''}`);
    }, 900);
  }
  /** What the field says, as things are now. */
  function look() {
    const text = parts.field.value, { all } = app;
    for (const t of [...tiles]) if (parts.found.contains(t)) tiles.delete(t);
    left = 0;
    if (!text.trim()) { parts.found.replaceChildren(); return; }
    const r = T.read(text, { family: all.family, now: S.here(all), own: all.own, dishes: allDishes(), calls: { ...all.calls, ...hers }, skip: [...passed] });
    renew(parts.found, r.plain || r.dishes.length || r.named || r.days.length || r.when.length ? [preview(r)] : results(text));
    root.GR_BARS.room();
  }

  /** "I går, torsdag 24 december". */
  const dayWords = key => { const n = Scene.dayName(key, app.today()); return n.name ? `${n.name}, ${n.date}` : n.date.replace(/^./, c => c.toUpperCase()); };
  const line = (text, attrs = {}, ...kids) => h('p', { class: 'gr-dim', 'data-say': kids.length ? text : '', ...attrs }, text, ...kids);
  /** The words in the field that a note is about, as they were written there. */
  const about = n => names([...new Set(T.wordsOf(parts.field.value).filter(w => T.noteFor(w) === n).map(w => written(w) || w))]).replace(/^./, c => c.toUpperCase());
  /** A note of GR_VEG.NOTES. One that says whom to ring stands out, begins with what it is about, and the number can be pressed. */
  const remark = (n, of = n.first ? about(n) : '') => (n.first ? h('p', { class: 'gr-stop', 'data-say': '' }, of ? h('b', { text: of + '. ' }) : null, n.text.split(/(010-456 67 00|112)/).map((t, i) => (i % 2 ? h('a', { href: 'tel:' + t.replace(/\D/g, ''), text: t }) : t))) : line(n.text));

  /** What was read, before it is noted. */
  function preview(r) {
    // (A day that has not been yet, "den 31 december 2027", is as good as none that was said, and has to be asked about. But "12.10" may be a time.)
    const { all } = app, days = r.days.map(d => S.meant(d, app.today())), said = [...new Set(days.filter(Boolean))], several = said.length > 1, never = r.days.some((d, i) => !days[i] && !d.maybe);
    // "I helgen", "häromdagen": which day that was has to be said, unless the page stands on another one than today already.
    const vague = !said.length && (r.when.length > 0 || never) && app.day === app.today() && r.list.length + r.dishes.length + r.unknown.length > 0, day = several || !said.length ? (vague && when) || app.day : said[0], unsure = vague && !when;
    const heads = who => (alone() ? null : h('span', { class: 'gr-read-who' }, everybody(who) ? 'alla' : who.map(id => h('span', {}, P.headImg(all.family.find(m => m.id === id).animal, 'gr-mini'), nameOf(id)))));
    const row = (pic, name, who, done) => h('li', { class: done ? 'is-done' : null, 'data-say': `${name}${alone() ? '' : ' till ' + toWhom(who)}${done ? ' är uppskrivet' : ''}` }, pic, h('b', { text: name }), heads(who), done ? h('span', { class: 'gr-tile-all' }, icon('check')) : null);
    const rows = r.list.map(x => ({ ...x, done: !several && !unsure && x.who.every(m => S.has(all, day, m, x.id)) })), todo = rows.filter(x => !x.done);
    const dished = r.dishes.map(x => ({ dish: allDishes().find(d => d.id === x.id), who: x.who, key: `${day}:${x.id}:${x.who}`, day })).filter(x => x.dish), open = dished.filter(x => !passed.has(x.key));
    const asked = r.unknown.filter(u => !passed.has(u.word)), out = [];
    left = several || unsure ? 1 : todo.length + open.length + asked.length;

    if (day !== app.today() || vague && when) out.push(h('p', { class: 'gr-read-day', 'data-say': '' }, icon('week'), h('b', { text: dayWords(day) }), vague ? button({ label: 'Ändra', small: true, quiet: true, aria: 'Ändra vilken dag det var', act: () => { when = null; swapped(); look(); } }) : null));
    if (!rows.length && !dished.length && !asked.length && !r.notes.length) {
      const words = T.wordsOf(parts.field.value), m = all.family.find(x => r.named && words.join(' ').includes(T.wordsOf(x.name).join(' '))), said = words.map(T.noteFor).find(Boolean), known = T.dictionary(all.own);
      // A whole sentence may be about other food, or about what somebody did not eat.
      return h('div', { class: 'gr-preview is-begun' }, out, said ? remark(said) : line(words.some(w => known.has(w)) ? 'Inget att skriva upp.' : `Fortsätt skriva, till exempel ”${m ? m.name : 'Alla'} åt morot och gurka”.`));
    }
    // (What is poisonous is said before anything else.)
    for (const n of r.notes) if (n.first) out.push(remark(n));
    if (rows.length || open.length < dished.length) out.push(h('ul', { class: 'gr-read' }, rows.map(x => row(P.vegImg(veg(x.id), { happy: all.set.faces }), veg(x.id).name, x.who, x.done)), dished.filter(x => passed.has(x.key)).map(x => row(icon('dish'), x.dish.name, x.who, true))));
    if (several) return h('div', { class: 'gr-preview' }, out, line('Det står mer än en dag här. Skriv upp en dag i taget, så hamnar allt rätt.'));
    if (unsure) return h('div', { class: 'gr-preview is-asking' }, out, whichDay(r.when[0]));
    for (const c of r.called) out.push(line(`”${written(c.word) || c.word}” är ${everybody(c.who) && !alone() ? 'alla' : names(c.who.map(nameOf))}.`, { class: 'gr-dim gr-called' }, button({ label: 'Ändra', small: true, quiet: true, aria: `Ändra vem ”${c.word}” är`, act: () => { if (hers[c.word]) { delete hers[c.word]; swapped(); look(); return; } ticks[c.word] = c.who; answer(c.word, []); } })));
    // A long message may be full of other things: a few questions at a time.
    for (const u of asked.slice(0, 3)) out.push(unknown(u));
    if (asked.length > 3) out.push(line(`Och ${asked.length - 3} ord till som sidan undrar över.`));
    for (const n of r.notes) if (!n.first) out.push(remark(n));
    if (todo.length || open.length) out.push(h('div', { class: 'gr-row gr-read-foot' },
      todo.length ? button({ icon: 'plus', label: todo.length === 1 ? 'Skriv upp' : `Skriv upp ${todo.length} sorter`, go: true, id: 'gr-read-go', act: () => take(todo, open, day) }) : null,
      open.map(x => { const b = button({ icon: 'dish', label: `${x.dish.name}: vad var det i?`, small: true, cls: 'gr-read-dish', act: () => dishSheet(x.dish, x) }); b.dataset.say = ''; return b; })));
    if (!left && rows.length) out.push(line('Det är redan uppskrivet.'));
    return h('div', { class: `gr-preview${asked.length ? ' is-asking' : ''}${r.notes.some(n => n.first) ? ' is-grave' : ''}` }, out);
  }
  /** Notes what is left to note, on the day that was said, and goes on to what was in the first of the dishes. The page stays on its own day. */
  function take(todo, open, day) {
    const f = parts.field;
    f.blur(); ready(f);
    if (left === todo.length) lower(); else heed();      // when that was all of it they fly into the garden
    addMany(todo, { day }); settle();
    if (open.length) dishSheet(open[0].dish, open[0]);
  }

  /** "I helgen", "för några dagar sedan": the last seven days to press, and the calendar for another one. text: how it was said, if it was no day at all that was said. */
  function whichDay(text) {
    const today = app.today(), to = key => { when = key; swapped(); look(); }, label = key => { const n = Scene.dayName(key, today); return key >= S.plus(today, -1) ? n.name : n.short.replace(/^./, c => c.toUpperCase()); };
    return box(text ? `Vilken dag menar du med ”${text}”?` : 'Den dagen har inte varit än. Vilken dag var det?', h('div', { class: 'gr-row' }, Array.from({ length: 7 }, (_, n) => S.plus(today, -n)).map(key => h('button', { type: 'button', class: 'gr-chip', 'data-when': key, 'aria-label': dayWords(key), on: { click: e => { if (!stray(e)) to(key); } } }, label(key))),
      button({ icon: 'week', label: 'En annan dag', small: true, quiet: true, act: () => root.GR_YEAR.choose(to) })));
  }

  /** Where a word stands in what was written, and how it is written there. */
  const place = word => { for (const m of parts.field.value.matchAll(/[\p{L}\p{N}\p{M}]+/gu)) if (T.fold(m[0]) === word) return [m.index, m.index + m[0].length]; return null; };
  const written = word => { const w = place(word); return w && parts.field.value.slice(...w); };
  /** From now on this word is these. With nobody it is asked about again. */
  function answer(word, who) { swapped(); app.change(() => S.call(app.all, T.caller(word), who)); }

  /** A question about something that was written. */
  const box = (text, ...kids) => h('div', { class: 'gr-unknown' }, h('p', { 'data-say': '', text }), kids);
  /**
   * A word that says nothing here: who is it, or what? Somebody is remembered,
   * so that "barnen" and "jag" are asked about once (but not "vi två"). A vegetable comes in the
   * word's place in what was written. Then all of it is read again.
   */
  function unknown(u) {
    const { all } = app, same = m => T.fold(m.name) === u.word, said = written(u.word) || (all.family.find(same) || {}).name || u.word, chip = (pic, name, act) => h('button', { type: 'button', class: 'gr-chip', on: { click: e => { if (!stray(e)) act(); } } }, pic, name);
    const put = word => { const w = place(u.word), f = parts.field; if (w) f.value = f.value.slice(0, w[0]) + word + f.value.slice(w[1]); swapped(); typed(); ready(f); };
    const pass = label => button({ label, small: true, quiet: true, act: () => { passed.add(u.word); settle(); } });
    // Two who are called the same are told apart by their animals.
    const head = (m, act) => chip(P.headImg(m.animal, 'gr-mini'), all.family.some(x => x !== m && T.fold(x.name) === T.fold(m.name)) ? `${m.name} (${P.animal(m.animal).name.toLowerCase()})` : m.name, act);
    if (u.many && !alone()) {
      const who = () => all.family.map(m => m.id).filter(id => (ticks[u.word] || []).includes(id)), done = button({ label: 'Klar', go: true, small: true, act: () => { if (u.anew) { hers[u.word] = who(); settle(); } else answer(u.word, who()); } }), ripe = () => { done.disabled = !who().length; };
      ripe();
      return box(`Vilka är ”${said}”?`, whoRow(who(), w => { ticks[u.word] = w; ripe(); }), h('div', { class: 'gr-row' }, done, pass('Några andra')));
    }
    if (u.ask) return which(u, put, pass);
    // "Hon", when more than one has been spoken of, and "Elsa" where two are called that: asked anew for each text.
    if (u.among) return box(`Vem är ”${said}”?`, h('div', { class: 'gr-row' }, all.family.filter(m => u.among.includes(m.id)).map(m => head(m, () => { hers[u.word] = [m.id]; settle(); })), pass('Någon annan')));
    // One letter is somebody whose name begins with it, where there is one.
    const may = u.of && u.of.length ? all.family.filter(m => u.of.includes(m.id)) : all.family, heads = u.person ? may.map(m => head(m, () => answer(u.word, [m.id]))) : [], like = u.like.map(id => chip(P.vegImg(veg(id)), veg(id).name, () => put(veg(id).name.toLowerCase())));
    const own = label => button({ icon: 'plus', label, small: true, act: () => ownSheet(said, put) });
    if (u.either) return box(`Vem eller vad är ”${said}”?`, h('div', { class: 'gr-row' }, heads, like, own('En egen sort'), pass('Något annat')));
    if (u.person) return box(u.self || u.of || T.KIN.has(u.word) ? `Vem är ”${said}”?` : `${alone() ? 'Ingen här' : 'Ingen i familjen'} heter ”${said}”. Vem menar du?`, h('div', { class: 'gr-row' }, heads, pass('Någon annan')));
    return box(like.length ? `Vilken menar du med ”${said}”?` : `Hittar ingen sort som heter ”${said}”.`, h('div', { class: 'gr-row' }, like, own('En egen sort'), pass('Hoppa över')));
  }
  /** "Frukt", "bär", "nötter": which ones? There may be several, and they come in the word's place. */
  function which(u, put, pass) {
    const all = T.find(u.word), picked = () => all.filter(id => ticks[u.word].includes(id)), row = h('div', { class: 'gr-row' });
    ticks[u.word] = ticks[u.word] || [];
    // First of what this family has in its game; the rest is there when it is asked for.
    const game = [...new Set([...u.like, ...all])].filter(id => G.offers(app.all, veg(id))).slice(0, u.like.length), first = game.length ? game : u.like;
    const done = button({ label: 'Klar', go: true, small: true, act: () => put(names(picked().map(id => veg(id).name.toLowerCase()))) });
    const chip = id => h('button', { type: 'button', class: 'gr-chip', 'aria-pressed': String(ticks[u.word].includes(id)), on: { click: e => {
      if (stray(e)) return;
      ticks[u.word] = ticks[u.word].includes(id) ? ticks[u.word].filter(x => x !== id) : [...ticks[u.word], id];
      e.currentTarget.setAttribute('aria-pressed', String(ticks[u.word].includes(id))); done.disabled = !picked().length;
    } } }, P.vegImg(veg(id)), veg(id).name);
    // Those that are eaten most first; the rest of them when they are asked for.
    const draw = list => row.replaceChildren(...list.map(chip), ...(list.length < all.length ? [button({ label: `Visa alla ${all.length}`, small: true, quiet: true, act: () => { const at = list.length; draw([...list, ...all.filter(id => !list.includes(id))]); aim(row.children[at]); swapped(); } })] : []));
    draw(ticks[u.word].some(id => !first.includes(id)) ? [...first, ...all.filter(id => !first.includes(id))] : first);
    done.disabled = !picked().length;
    return box(u.ask, row, h('div', { class: 'gr-row' }, done, pass('Hoppa över')));
  }

  /** Is it a name that was written, or a whole text? */
  const brief = word => T.wordsOf(word).length < 3 && word.length <= 24;
  const noSuch = word => h('p', { class: 'gr-dim', text: brief(word) ? `Ingen sort heter ”${word}”.` : 'Här står ingen sort som sidan känner igen.' });
  /** The vegetables that begin with what was typed. */
  function results(text) {
    const { all } = app, word = text.trim(), words = T.wordsOf(word), ids = T.find(text, all.own), note = T.noteFor(text) || (!ids.length && words.map(T.noteFor).find(Boolean)) || null, out = [];
    if (note && note.first) return [remark(note)];
    if (note) out.push(remark(note));
    if (ids.length) out.push(h('div', { class: 'gr-grid' }, ids.slice(0, 24).map(id => live(veg(id)))));
    // A name has a word or two: a longer text is not offered to become one.
    const short = brief(word);
    if (!note && (!ids.length || (word.length > 2 && !T.dictionary(all.own).has(T.fold(word))))) out.push(h('div', { class: 'gr-row' }, ids.length ? null : noSuch(word), short ? button({ icon: 'plus', label: `Lägg till ”${word}”`, small: true, act: () => ownSheet(word) }) : null));
    return out;
  }

  function enter(e) {
    if (e.key === 'Escape' && parts.field.value) { e.preventDefault(); clean(); return; }
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    const go = $('read-go') || parts.found.querySelector('.gr-read-dish');
    if (go) { go.click(); return; }
    // Nothing to note: there is a question to answer, all of it stands there already, or there is more to write.
    if (parts.found.querySelector('.gr-preview')) {
      if (left) wrote(parts.field, parts.found.querySelector('.gr-unknown button'));
      else if (parts.found.querySelector('.gr-read')) { toast('Det är redan uppskrivet.'); clean(); }
      return;
    }
    const first = parts.found.querySelector('.gr-tile');
    if (!first || parts.found.hidden) { if (!parts.field.value.trim()) { wrote(parts.field); lower(); } return; }
    // Given, never taken back: whoever writes a name and presses Enter means that it was eaten. When it is not clear which one, they press it themselves.
    const id = T.sure(parts.field.value, app.all.own);
    if (!id) { wrote(parts.field, first); return; }
    if (S.here(app.all).every(m => S.has(app.all, app.day, m, id))) toast(`${veg(id).name} finns redan med.`); else app.press(id, (parts.found.querySelector(`[data-veg="${id}"]`) || first).querySelector('.gr-tile-pic').getBoundingClientRect());
    clean();
  }

  /** Many at once: from a sentence, or a dish. o: as in note() of gronsaker.js. */
  function addMany(list, o) {
    const from = parts.field.closest('.gr-field').getBoundingClientRect();
    app.note(list.flatMap(row => row.who.map(who => ({ who, id: row.id }))), { from: { left: from.left + from.width / 2 - 26, top: from.top, width: 52, height: 52 }, many: true, ...o });
  }

  // ── Dishes ───────────────────────────────────────────────────────────────

  const own = d => app.all.dishes.some(x => x.id === d.id);
  function dishes() {
    renew(parts.dishes, menu().map(d => h('button', { type: 'button', class: 'gr-chip', 'data-k': 'dish-' + d.id, on: { click: e => { if (!stray(e)) dishSheet(d); } } }, h('span', { class: 'gr-chip-pics' }, d.veg.filter(isOn).slice(0, 3).map(id => P.vegImg(veg(id)))), d.name)));
  }

  /** Whoever it is for: heads that can be ticked, all of them to begin with those that are ticked now. */
  function whoRow(who, change) {
    if (alone()) return null;
    const on = new Set(who), row = h('div', { class: 'gr-pickwho', role: 'group', 'aria-label': 'Vem åt?' });
    for (const m of app.all.family) {
      const b = h('button', { type: 'button', class: 'gr-person', style: `--c:${P.animal(m.animal).colour}`, 'aria-pressed': String(on.has(m.id)), on: { click: e => { if (stray(e)) return; if (on.has(m.id)) on.delete(m.id); else on.add(m.id); b.setAttribute('aria-pressed', String(on.has(m.id))); change([...on]); } } }, P.headImg(m.animal), h('span', { text: m.name }));
      row.append(b);
    }
    return row;
  }

  /**
   * What was in it, and for whom: that stands over the tiles, for it is easily
   * somebody else than the last time. It begins with what was in it then, and
   * the first time with a guess. What the family has left out of its game is
   * not there, unless there is nothing else in it. from: where a sentence spoke
   * of it, { who, day, key }.
   */
  function dishSheet(d, from = null) {
    let who = from ? from.who : S.here(app.all).slice();
    const day = from ? from.day : app.day, had = app.all.dished[d.id], mine = own(d), whole = [...new Set([...d.veg, ...(had ? had.veg : [])])].filter(id => veg(id)), game = whole.filter(isOn), list = game.length ? game : whole;
    const sure = had ? had.veg : mine ? d.veg : d.veg.slice(0, d.sure), ticked = new Set(game.filter(id => sure.includes(id))), grid = h('div', { class: 'gr-grid' });
    const go = button({ go: true, act: () => {
      // (What one child had of it says little of what the dish is.)
      const ids = [...grid.children].map(t => t.dataset.veg).filter(id => ticked.has(id) && veg(id)), ours = who.length * 2 > app.all.family.length;
      let was;
      shut('sheet');
      if (from) { passed.add(from.key); if (left > 1) heed(); }
      addMany(ids.map(id => ({ id, who })), !ours ? { day } : { day, also: all => { was = all.dished[d.id]; S.dished(all, d.id, day, ids); }, back: all => { if (was) all.dished[d.id] = was; else delete all.dished[d.id]; } });
      if (from) settle();
    } });
    const say = () => {
      const n = ticked.size;
      go.lastElementChild.textContent = !n || !who.length ? 'Skriv upp' : `Skriv upp ${n} ${n === 1 ? 'sort' : 'sorter'}${alone() ? '' : ' för ' + forWhom(who)}${day === app.today() ? '' : ', ' + Scene.dayWhen(day, app.today())}`;
      go.disabled = !n || !who.length;
    };
    go.append(h('span'));
    const add = (id, on) => {
      const v = veg(id);
      if (!v || [...grid.children].some(t => t.dataset.veg === id)) { if (v && on) { ticked.add(id); mark(); } return; }
      const t = tile(v, e => { if (stray(e)) return; if (ticked.has(id)) ticked.delete(id); else ticked.add(id); mark(); });
      grid.append(t); if (on) ticked.add(id); mark();
    };
    // (A sort of their own may have been taken away in another window.)
    const mark = () => { for (const t of [...grid.children]) { if (!veg(t.dataset.veg)) { ticked.delete(t.dataset.veg); t.remove(); continue; } const on = ticked.has(t.dataset.veg); t.classList.toggle('is-on', on); t.setAttribute('aria-pressed', String(on)); t.setAttribute('aria-label', veg(t.dataset.veg).name); } say(); };
    list.forEach(id => add(id, ticked.has(id)));
    const hits = h('div', { class: 'gr-row', 'aria-live': 'polite' }), more = h('input', { type: 'text', class: 'gr-input', id: 'gr-sheet-more', maxlength: 40, placeholder: 'Något mer?', 'aria-label': 'Något mer i rätten?', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'done' });
    const look = () => {
      const word = more.value.trim(), ids = word.length < 2 ? [] : T.find(word, app.all.own).slice(0, 5);
      hits.replaceChildren(...(word.length > 1 && !ids.length ? [noSuch(word)] : ids.map(id => h('button', { type: 'button', class: 'gr-chip', on: { click: () => { add(id, true); more.value = ''; look(); more.focus(); } } }, P.vegImg(veg(id)), veg(id).name))));
      // Not under what lies at the lower edge of the box, which is high up over a phone's keyboard.
      if (hits.firstChild) hits.scrollIntoView({ block: 'nearest' });
    };
    more.addEventListener('input', look);
    more.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const b = hits.querySelector('button'); if (b) b.click(); else wrote(more); } });
    mark();
    app.sheet(d.name, [h('p', { class: 'gr-dim', text: 'Vad var det i? Tryck för att lägga till eller ta bort. En tugga räknas.' }), whoRow(who, w => { who = app.all.family.map(m => m.id).filter(id => w.includes(id)); say(); }), grid, more, hits,
      h('div', { class: 'gr-dialog-foot' }, mine ? button({ icon: 'trash', label: 'Ta bort rätten', quiet: true, act: async () => { shut('sheet'); if (await root.GR_DOM.ask({ title: `Ta bort ${d.name}?`, text: `Det som redan är uppskrivet står kvar.${app.also()}`, yes: 'Ta bort', harm: true })) { app.away(() => app.change(() => { app.all.dishes = app.all.dishes.filter(x => x.id !== d.id); delete app.all.dished[d.id]; }), { said: `${d.name} togs bort.` }); dishes(); } } }) : null, go)], say);
  }

  /** What was eaten that day, saved under a name for another time. */
  function saveDish() {
    const ids = [...G.together(app.all, app.day)], ticked = new Set(ids), name = h('input', { type: 'text', class: 'gr-input', id: 'gr-dish-field', maxlength: 24, placeholder: 'Till exempel Fredagswok', autocomplete: 'off', enterkeyhint: 'done' });
    const go = button({ label: 'Spara', go: true, act: () => done() }), say = () => { go.disabled = !ticked.size || !S.tidy(name.value, 24); };
    const done = () => {
      if (go.disabled) return;
      // (Another window may have saved a dish since: they are looked at again when the state is changed.)
      const made = { id: S.newId('r'), name: S.tidy(name.value, 24), veg: ids.filter(id => ticked.has(id)) }, other = d => d.name.toLowerCase() !== made.name.toLowerCase();
      if (app.all.dishes.filter(other).length >= S.MOST.dishes) { toast('Det får inte plats fler egna rätter. Tryck på någon av dem och ta bort den först.'); return; }
      app.change(() => { const { dishes, dished } = app.all; for (const x of dishes) if (!other(x)) delete dished[x.id]; app.all.dishes = [made, ...dishes.filter(other)]; });
      shut('sheet'); dishes(); toast(`Sparad bland rätterna: ${made.name}.`);
    };
    const grid = h('div', { class: 'gr-grid' }, ids.map(id => { const t = tile(veg(id), e => { if (stray(e)) return; if (ticked.has(id)) ticked.delete(id); else ticked.add(id); t.classList.toggle('is-on', ticked.has(id)); t.setAttribute('aria-pressed', String(ticked.has(id))); say(); }); t.classList.add('is-on'); t.setAttribute('aria-pressed', 'true'); return t; }));
    name.addEventListener('input', say); name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); done(); } });
    say();
    app.sheet('Spara som rätt', [h('p', { class: 'gr-dim', text: 'Nästa gång räcker det med två tryck. Tryck bort det som inte hör till rätten.' }), h('label', { for: 'gr-dish-field', class: 'gr-label', text: 'Vad heter rätten?' }), name, grid, h('div', { class: 'gr-dialog-foot' }, go)]);
    ready(name);
  }

  // ── One's own vegetable ──────────────────────────────────────────────────

  /** One of a few, with pictures: list is [[id, name, picture]]. act is told of what somebody chooses. */
  function choice(label, cls, list, now, act) {
    const row = h('div', { class: 'gr-colours ' + cls, role: 'radiogroup', 'aria-label': label });
    const set = v => { now = v; for (const b of row.children) { const on = b.dataset.v === v; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; } };
    for (const [id, name, pic, c] of list) row.append(h('button', { type: 'button', role: 'radio', class: 'gr-colour', 'data-v': id, 'data-c': c, 'aria-label': V.soft(name), on: { click: e => { if (stray(e)) return; set(id); act(id); } } }, pic, h('span', { text: name })));
    row.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const at = list.findIndex(l => l[0] === now), to = row.children[(at + d + list.length) % list.length]; to.click(); to.focus(); });
    set(now);
    row.set = set;
    return row;
  }

  // What the field shows until something is written: none of these is here already.
  const LIKE = { gront: 'Okra', frukt: 'Rambutan', bar: 'Boysenbär', notter: 'Melonkärnor' };
  // The colour that is ticked until somebody has chosen one.
  const HUE = { gront: 'gron', frukt: 'gul', bar: 'rod', notter: 'vit' };
  /** into: takes its name, where it was a word in a sentence that nobody has noted yet; else it is noted at once. of: the kind whose drawer it is made in. */
  function ownSheet(word = '', into = null, of = null) {
    let kind = of || T.kindOf(word) || V.KINDS[0].id, chosen = !!of, colour = HUE[kind], hued = false;
    const name = h('input', { type: 'text', class: 'gr-input', id: 'gr-own-field', maxlength: 24, value: word ? word.trim().slice(0, 24).replace(/^./, c => c.toUpperCase()) : null, autocomplete: 'off', enterkeyhint: 'done' });
    const kinds = choice('Vad är det för något?', 'gr-kinds', V.KINDS.map(k => [k.id, k.name, P.vegImg(V.BY[k.pics[0]])]), kind, k => { kind = k; chosen = true; like(); }), like = () => { name.placeholder = 'Till exempel ' + LIKE[kind]; if (!hued) row.set(colour = HUE[kind]); };
    const row = choice('Färg', '', V.COLOURS.map(c => [c.id, c.name, P.vegImg({ own: true, colour: c.id }), c.id]), colour, c => { colour = c; hued = true; });
    const warn = h('div', { 'aria-live': 'polite' }), go = button({ label: into ? 'Spara' : 'Spara och skriv upp', go: true, act: () => done() }), look = () => {
      // What is poisonous does not become a sort.
      const note = T.noteFor(name.value), stop = !!note && note.first;
      warn.replaceChildren(...(stop ? [remark(note, '')] : []));
      go.disabled = stop || !S.tidy(name.value, 24);
      // Until somebody has said what kind it is, the name says it: "vildhallon" is a berry.
      if (!chosen) { kinds.set(kind = T.kindOf(name.value) || V.KINDS[0].id); like(); }
    };
    const done = () => {
      if (go.disabled) return;
      const v = S.own(name.value, colour, kind), had = T.dictionary(app.all.own).get(T.fold(v.name));
      shut('sheet'); if (!into) clean();
      if (had || app.all.own.length >= S.MOST.own) {
        // (It was to be noted, and it is, though it was there already. For those who have it noted a press would take it back.)
        const lacks = had && !into && S.here(app.all).some(m => !S.has(app.all, app.day, m, had));
        if (lacks) app.press(had, null);
        toast(!had ? 'Det får inte plats fler egna sorter.' : `${veg(had).name} finns redan.${into || lacks ? '' : ' Det är uppskrivet.'}`);
        if (had && into) into(veg(had).name);
        if (lost()) aim(parts.field);
        return;
      }
      app.change(() => app.all.own.push(v), { anew: true });
      if (into) { into(v.name); return; }
      app.press(v.id, null);
      // Whoever made it in a drawer goes on there.
      const there = of && drawer === of ? [`[data-veg="${v.id}"]`, '.gr-tile-add'].map(q => parts.shelf.querySelector(q)).find(e => e && e.getClientRects().length) : null;
      aim(there || parts.field);
    };
    name.addEventListener('input', look); name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); done(); } });
    like(); look();
    app.sheet('En egen sort', [h('label', { for: 'gr-own-field', class: 'gr-label', text: 'Vad heter den?' }), name, warn, h('span', { class: 'gr-label', text: 'Vad är det för något?' }), kinds, h('span', { class: 'gr-label', text: 'Vilken färg har den?' }), row, h('div', { class: 'gr-dialog-foot' }, go)]);
    ready(name);
  }

  // ── What was eaten that day ──────────────────────────────────────────────

  /** How far the clover has come, and what would give it one leaf more. Nothing where so much is left out that there is none to be had. */
  function clover(d) {
    const { all } = app, on = G.played(all), left = on.filter(k => !d.kinds.includes(k)).map(k => G.kind(all, k)), leaves = V.KINDS.filter(k => on.includes(k.id) || d.kinds.includes(k.id)), n = d.kinds.length;
    if (leaves.length < G.CLOVER) return null;
    const one = names(left.flatMap(k => k.one.split(' eller ')), 'eller'), more = names(left.slice(0, G.CLOVER - n).map(k => k.one));
    const text = n === V.KINDS.length ? 'Alla fyra bladen på en dag.' : n === G.CLOVER ? (left.length ? `Med ${one} blir det en fyrklöver.` : 'Tre blad på en dag.') : n === G.CLOVER - 1 ? `Med ${one} blir det en treklöver.` : `Med ${more} blir det en treklöver.`;
    return h('div', { class: 'gr-bowrow gr-cloverrow' }, h('span', { class: 'gr-clover', html: P.clover(leaves.map(k => d.kinds.includes(k.id))) }), h('b', { text: n === V.KINDS.length ? 'Fyrklöver!' : n === G.CLOVER ? 'Treklöver!' : `${n} av ${leaves.length} blad.` }), h('p', { text: ' ' + text }));
  }

  function harvest() {
    const { all, day } = app, d = G.day(all, day), box = parts.harvest;
    box.hidden = !d.set.size;
    if (!d.set.size) { box.replaceChildren(); return; }
    const order = [...d.set].sort((a, b) => G.RAINBOW.indexOf(G.colourOf(all, a)) - G.RAINBOW.indexOf(G.colourOf(all, b)));
    const tip = G.hint(all, day), left = V.COLOURS.filter(c => !d.colours.includes(c.id));
    renew(box, [
      h('div', { class: 'gr-card-head' }, h('h2', { text: `${d.set.size} ${d.set.size === 1 ? 'sort' : 'sorter'} ${day === app.today() ? 'i dag' : 'den dagen'}` }), button({ icon: 'dish', label: 'Spara som rätt', small: true, quiet: true, act: saveDish })),
      h('ul', { class: 'gr-harvest' }, order.map(id => { const v = veg(id), who = all.family.filter(m => S.has(all, day, m.id, id)); return h('li', {}, h('button', { type: 'button', class: 'gr-got', 'data-c': v.colour, 'data-got': id, 'data-k': 'got-' + id, 'aria-label': `${v.name}${alone() ? '' : ': ' + names(who.map(m => m.name))}. Ändra`, on: { click: () => app.showGiven(id) } }, P.vegImg(v, { happy: all.set.faces }), h('span', { class: 'gr-got-name', text: v.name }), alone() ? null : h('span', { class: 'gr-got-who' }, who.map(m => P.headImg(m.animal, 'gr-mini'))))); })),
      h('div', { class: 'gr-bowrow' }, h('span', { class: 'gr-bowdots', 'aria-hidden': 'true' }, V.COLOURS.map(c => h('i', { 'data-c': c.id, class: d.colours.includes(c.id) ? 'is-on' : null }, d.colours.includes(c.id) ? icon('check') : null))),
        h('b', { text: d.rainbow ? 'Hela regnbågen!' : `${d.colours.length} av 5 färger.` }), h('p', { text: d.rainbow ? ' Alla fem färgerna på en dag.' : left.length === 1 ? ` Bara ${left[0].some} kvar.` : ` Kvar till regnbågen: ${names(left.map(c => c.some))}.` })),
      ...[clover(d)].filter(Boolean),
      ...(tip && day === app.today() ? [h('div', { class: 'gr-tip' }, h('p', { text: `Vad sägs om ${V.COLOURS.find(c => c.id === tip.colour).some}?` }), h('div', { class: 'gr-row' }, tip.ideas.map(id => h('button', { type: 'button', class: 'gr-chip', on: { click: () => app.packet(id) } }, P.vegImg(veg(id)), veg(id).name))))] : [])]);
  }

  // ── All of them, in four drawers ─────────────────────────────────────────

  /*
    One for each kind that the family has in its game. What is in the one that
    is open comes up right under them, and nothing over it moves. Which one it
    is is forgotten with the page: on most days the usual ones are enough.
  */
  let drawer = null, filter = 'all';
  const MANY = 20;                     // so many are worth a choice among them
  const FILTERS = [['all', 'Alla'], ['season', 'I säsong'], ['new', 'Nya för oss'], ...V.COLOURS.map(c => [c.id, c.name])];
  const played = () => G.played(app.all).map(k => G.kind(app.all, k));

  function chest() {
    if (!played().some(k => k.id === drawer)) drawer = null;
    renew(parts.chest, played().map(k => h('button', { type: 'button', class: 'gr-drawer', 'data-kind': k.id, 'data-k': 'drawer-' + k.id, 'aria-controls': 'gr-shelf', on: { click: e => { if (!stray(e)) pull(k.id); } } },
      h('span', { class: 'gr-drawer-in', 'aria-hidden': 'true' }, k.pics.map(id => P.vegImg(V.BY[id]))), h('span', { class: 'gr-drawer-front' }, h('span', { text: k.name }), icon('down')), h('span', { class: 'gr-drawer-leaf', html: P.clover(G.KINDS.map(x => x === k.id)) }))));
  }
  /** Which of them is open, and in which there is something that was eaten that day. */
  function drawers() {
    const had = G.day(app.all, app.day).kinds;
    for (const b of parts.chest.children) {
      const k = G.kind(app.all, b.dataset.kind), on = had.includes(k.id);
      b.setAttribute('aria-expanded', String(k.id === drawer)); b.lastElementChild.hidden = !on;
      b.setAttribute('aria-label', k.whole + (on ? ', uppskrivet' : ''));
    }
  }

  /** Opens one, or shuts the one that is open. */
  function pull(id) {
    slides($('content'));
    drawer = drawer === id ? null : id; filter = 'all';
    drawers(); shelf();
    if (!drawer) { parts.chest.scrollIntoView({ block: 'nearest' }); return; }
    // At the lower edge one would not see that it has opened: then the drawers go up, on a low screen as far as it takes to see the first of what is in it.
    const [top, foot] = root.GR_BARS.sight(true), [box, inside, first] = [parts.chest, parts.shelf, parts.shelf.querySelector('.gr-tile')].map(e => e.getBoundingClientRect());
    if (first.bottom > foot || box.top < top) $('content').scrollBy({ top: Math.max(box.top - top - 20, Math.min(first.bottom - foot + 8, inside.top - top)), behavior: calm() ? 'auto' : 'smooth' });
  }

  function shelf() {
    for (const t of [...tiles]) if (parts.shelf.contains(t)) tiles.delete(t);
    parts.shelf.hidden = !drawer;
    if (!drawer) { parts.shelf.replaceChildren(); return; }
    const kind = G.kind(app.all, drawer), own = app.all.own.filter(o => o.kind === drawer && isOn(o.id)).map(o => veg(o.id)), groups = [...V.GROUPS.filter(g => g.kind === drawer).map(g => [g.name, V.VEG.filter(v => v.group === g.id && isOn(v.id))]).filter(([, list]) => list.length), ['Egna', own]];
    const many = V.VEG.filter(v => v.kind === drawer).length > MANY;
    parts.shelf.setAttribute('aria-label', kind.whole);
    parts.filters = h('div', { class: 'gr-chips gr-filters', role: 'group', 'aria-label': 'Visa' }, FILTERS.map(([f, t]) => h('button', { type: 'button', class: 'gr-chip', 'data-f': f, 'data-k': 'f-' + f, on: { click: e => { if (stray(e)) return; filter = f; sift(); } } }, V.COLOURS.some(c => c.id === f) ? h('i', { class: 'gr-dot', 'data-c': f }) : null, f === 'new' ? app.you('Nya för oss', 'Nya för mig') : t)));
    parts.none = h('p', { class: 'gr-dim', text: `Här är det tomt. Välj Alla för att se ${{ frukt: 'all frukt' }[drawer] || 'alla'}.`, hidden: true });
    parts.sifted = h('p', { class: 'gr-dim', text: 'Skördas i Sverige den här månaden, eller finns från svenskt lager.', hidden: true });
    parts.groups = h('div', { class: 'gr-groups' }, groups.map(([name, list], i, l) => h('section', { class: 'gr-group' }, h('h3', { text: name }), h('div', { class: 'gr-grid' }, list.map(live), i === l.length - 1 ? h('button', { type: 'button', class: 'gr-tile gr-tile-add', 'data-k': 'own', on: { click: e => { if (!stray(e)) ownSheet('', null, drawer); } } }, h('span', { class: 'gr-tile-pic' }, icon('plus')), h('span', { class: 'gr-tile-name', text: 'Egen sort' }), h('span', { class: 'gr-tile-who' })) : null))));
    // At the end of a long one the others are far away.
    const others = h('div', { class: 'gr-row gr-shelf-foot' }, played().filter(k => k.id !== drawer).map(k => h('button', { type: 'button', class: 'gr-chip', 'data-k': 'to-' + k.id, on: { click: e => { if (stray(e)) return; pull(k.id); aim(parts.chest.querySelector(`[data-kind="${k.id}"]`)); } } }, P.vegImg(V.BY[k.pics[0]]), k.whole)), button({ label: 'Stäng lådan', small: true, quiet: true, act: () => { const at = drawer; pull(at); aim(parts.chest.querySelector(`[data-kind="${at}"]`)); } }));
    // Nuts are the ones to be careful with: that is said where they lie.
    const care = drawer !== 'notter' ? null : h('div', { class: 'gr-care' }, groups.some(([, list]) => list.some(v => v.group === 'notter')) ? h('p', { text: F.CHOKE }) : null, button({ label: 'Allergi? Välj vad som ska vara med', small: true, quiet: true, act: () => app.settings('off') }));
    renew(parts.shelf, [many ? parts.filters : null, care, parts.sifted, parts.none, parts.groups, others].filter(Boolean));
    sift();
  }
  function sift() {
    if (!drawer) return;
    for (const b of parts.filters.children) b.setAttribute('aria-pressed', String(b.dataset.f === filter));
    const month = Number(app.day.slice(5, 7)), had = filter === 'new' ? G.packets(app.all) : null;
    let left = 0;
    for (const t of parts.groups.querySelectorAll('.gr-tile[data-veg]')) {
      const v = veg(t.dataset.veg), ok = !!v && (filter === 'all' || (filter === 'season' ? G.inSeason(v.id, month) : filter === 'new' ? !had.has(v.id) || had.get(v.id).first === app.day : v.colour === filter));
      t.hidden = !ok; if (ok) left++;
    }
    for (const s of parts.groups.children) { const own = s === parts.groups.lastElementChild; s.hidden = own ? filter !== 'all' && !s.querySelector('.gr-tile[data-veg]:not([hidden])') : !s.querySelector('.gr-tile:not([hidden])'); }
    parts.none.hidden = left > 0;
    parts.sifted.hidden = filter !== 'season';
  }

  // ── Built once, then kept in step ────────────────────────────────────────

  function build(a) {
    app = a;
    const field = h('input', { type: 'text', id: 'gr-find', 'aria-label': 'Sök en sort, eller skriv en hel mening', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', on: { input: typed, keydown: enter, focus: () => { if (spent) clean(); raise(); }, blur: away } });
    parts = {
      field, ask: h('h2', { class: 'gr-question', id: 'gr-question' }),
      hint: h('p', { class: 'gr-dim gr-firsttip', hidden: true }), clear: h('button', { type: 'button', class: 'gr-clear', 'aria-label': 'Töm fältet', hidden: true, on: { click: () => { const done = spent; clean(); if (done) aim(field); else field.focus(); } } }, icon('cross')),
      found: h('div', { class: 'gr-found', hidden: true }), usual: h('div', { class: 'gr-grid gr-usual' }), chest: h('div', { class: 'gr-chest', role: 'group', 'aria-label': 'Alla sorter' }), shelf: h('section', { class: 'gr-shelf', id: 'gr-shelf', hidden: true }), dishes: h('div', { class: 'gr-chips', role: 'group', 'aria-label': 'Rätter' }), harvest: h('section', { class: 'gr-card', 'aria-label': 'Dagens skörd', hidden: true }),
    };
    parts.rest = h('div', { class: 'gr-rest' }, parts.usual, h('div', { class: 'gr-all' }, parts.chest, parts.shelf), parts.dishes, parts.harvest);
    $('add').replaceChildren(h('div', { class: 'gr-askrow', id: 'gr-askrow' }, parts.ask), parts.hint, h('div', { class: 'gr-field' }, icon('look'), field, parts.clear), parts.found, parts.rest);
    if (window.visualViewport) for (const what of ['resize', 'scroll']) window.visualViewport.addEventListener(what, keyboard);
  }

  const wide = () => window.innerWidth >= 640;
  let usual = '';
  /** The ones the family eats most; they change places only from one day to the next. */
  function often() {
    const ids = G.usual(app.all, app.day, wide() ? 16 : 8), key = ids.join();
    if (key === usual) return;
    usual = key;
    for (const t of [...tiles]) if (parts.usual.contains(t)) tiles.delete(t);
    renew(parts.usual, ids.map(id => live(veg(id))));
  }

  /*
    The field takes whole sentences, and nobody tries that who has not seen one:
    so it shows one, about somebody in the family, as long as there is room for.
  */
  let example = '';
  function exemplify() {
    const f = parts.field, { family } = app.all, key = [f.clientWidth, document.fonts.status, ...family.map(m => m.name)].join('|');
    if (key === example || !f.clientWidth) return;
    example = key;
    // (The cross has no place in an empty field.)
    f.placeholder = ' ';
    const s = getComputedStyle(f), pen = document.createElement('canvas').getContext('2d'), room = f.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), { name } = family[family.length - 1];
    pen.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const says = alone() ? ['morot och gurka', 'morot'] : [`${name} åt morot och gurka`, `${name} åt morot`];
    f.placeholder = [...says.map(t => 'Skriv eller säg: ' + t), 'Säg: ' + says[1], 'Skriv: morot, äpple'].find((t, i, l) => i === l.length - 1 || pen.measureText(t).width <= room);
    if (document.fonts.status !== 'loaded') document.fonts.ready.then(() => { if (family.length) exemplify(); });
  }

  /** o.anew: another day, another family, or a file that was read. */
  function refresh(o = {}) {
    if (o.anew) { chest(); shelf(); dishes(); usual = ''; }
    often(); question(); harvest(); drawers(); exemplify();
    if (parts.field.value.trim() && (o.anew || parts.found.querySelector('.gr-preview'))) look();
    for (const t of tiles) show(t);
    if (o.anew) sift();
    firstTip();
    parts.hint.textContent = 'Tryck på det ni har ätit. Gäller det bara en av er? Tryck på djuret först.';
  }

  root.GR_DAY = { build, refresh, picture, tile, typed, clean, tidy, remark, ownSheet, whoRow, toWhom, nameOf, focus: () => { parts.field.focus(); }, busy: () => !!(parts.field && parts.field.value && !spent) };
})(window);

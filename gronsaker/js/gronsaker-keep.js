/* ==========================================================================
   GRÖNSAKSLANDET: WHAT IS KEPT, AND HOW IT COMES BACK

     toFile      all of it in a file
     fromFile    a file read, and put together with what is here
     toTable     what was eaten, for a spreadsheet
     copies      the copies that the page keeps by itself (gronsaker-safe.js):
                 what is in each of them, and two ways to have it back
     rescue      on the first page: there was a garden here and there is a copy
                 of it, or what the browser has kept cannot be read
     morning     a day begins: a copy of how it was, and now and then a word
                 about saving a file
     remind      that word
     stay        asks the browser not to clear the page's things away

   What is done here can be undone in the line that tells of it, and what it
   took the place of is among the copies (away() in gronsaker.js).
   ========================================================================== */
(function (root) {
  'use strict';

  const { $, h, icon, button, ask, shut, say, stray, swapped, bared, astray, renew, thumb, toast, keepFile, names, count } = root.GR_DOM;
  const S = root.GR_STORE, K = root.GR_SAFE, Scene = root.GR_SCENE;

  let app;
  const ANIMALS = root.GR_PICS.ANIMALS.map(a => a.id);
  const onDays = n => (n === 1 ? 'en dag' : `${n}\u00a0dagar`);
  const called = all => names(all.family.map(m => m.name)), welcome = all => `${all.family.length > 1 ? 'Välkomna' : 'Välkommen'} tillbaka, ${called(all)}!`;

  /**
   * A page that is used is seldom cleared away, but a browser that has been asked keeps it for certain. Firefox asks the
   * visitor in its turn: there it is done only when somebody has just done something that says why.
   */
  function stay(pressed = false) {
    const s = navigator.storage;
    if (s && s.persist && s.persisted && (pressed || !/Firefox\//.test(navigator.userAgent))) s.persisted().then(is => is || s.persist()).catch(() => { /* then it may be cleared, as before */ });
  }

  // ── The file ─────────────────────────────────────────────────────────────

  async function toFile() {
    const key = S.today(), ok = await keepFile(new Blob([S.toFile({ ...app.all, saved: key })], { type: 'application/json' }), `gronsakslandet-${key}.json`);
    if (!ok) return;
    app.change(() => { app.all.saved = key; }, { quiet: true });
    root.GR_BOXES.again(); remind(); toast('Sparat till fil.');
  }
  async function fromFile(el) {
    const f = el.files && el.files[0];
    el.value = '';
    if (!f) return;
    let text = '';
    try { text = await f.text(); } catch (e) { toast('Filen går inte att läsa.'); return; }
    const r = S.fromFile(text, ANIMALS);
    if (r.error) { toast(r.error); return; }
    const { all } = app, left = S.crowded(all, r.all).map(m => m.name);
    if (!all.family.length) { app.take(now => (now.family.length ? S.merge(now, r.all) : r.all), { keep: true }); toast(welcome(r.all)); stay(true); astray(); return; }
    const both = await ask({ title: 'Lägg ihop filen med det som finns här?', text: `Filen har ${onDays(Object.keys(r.all.days).length)} för ${called(r.all)}. Den som heter likadant på båda ställena räknas som samma person.${left.length ? ` I familjen får ${count(S.MOST.family)} plats, så ${names(left)} kommer inte med.` : ''}`, yes: 'Lägg ihop' });
    if (!both) return;
    shut('settings');
    app.away(() => app.take(now => S.merge(now, r.all), { keep: true }), { why: 'Innan en fil lästes in', said: 'Filen är inläst.', adds: true });
    stay(true);
  }
  /** For Excel, Numbers and the like. It cannot be read in again: that is what the file is for. */
  async function toTable() {
    if (await keepFile(new Blob([S.toTable(app.all)], { type: 'text/csv' }), `gronsakslandet-${S.today()}.csv`)) toast('Tabellen är sparad.');
  }

  // ── The copies ───────────────────────────────────────────────────────────

  const two = n => String(n).padStart(2, '0'), large = t => t.replace(/^./, c => c.toUpperCase()), small = t => t.replace(/^./, c => c.toLowerCase());
  /** "I dag kl. 14.05", "Torsdag 24 december". One from the beginning of a day needs no hour. */
  function whenOf(c) {
    const at = new Date(c.at), n = Scene.dayName(c.day || S.today(at), app.today());
    return large(n.name || n.date) + (c.day ? '' : ` kl. ${two(at.getHours())}.${two(at.getMinutes())}`);
  }
  const whyOf = c => c.why || 'Som det var när dagen började', holds = c => `${onDays(Object.keys(c.all.days).length)} för ${called(c.all)}`;

  let asked = 0;                       // an answer that comes when something else has been asked is nobody's
  async function copies() {
    const mine = ++asked, list = await K.list(), text = app.damaged.get();
    if (mine !== asked) return;
    const one = c => h('li', {}, h('button', { type: 'button', class: 'gr-copy', on: { click: e => { if (!stray(e)) copy(c, list.length > 1); } } }, h('b', { text: whenOf(c) }), h('span', { text: whyOf(c) }), h('small', { text: large(holds(c)) }), icon('next')));
    app.sheet('Tidigare kopior', [
      h('p', { class: 'gr-dim', text: list.length ? `Sidan tar själv en kopia varje dag, och innan något större tas bort. De ligger i den här webbläsaren. Tryck på en, så ser ${app.you('ni', 'du')} vad som finns i den.` : 'Det finns inga kopior än. Sidan tar själv en varje dag.' }),
      list.length ? h('ul', { class: 'gr-copies' }, list.map(one)) : null,
      text ? h('div', { class: 'gr-choice' }, h('p', { text: 'Här ligger också något som inte gick att läsa.' }), h('div', { class: 'gr-row' }, button({ icon: 'file', label: 'Spara det till fil', small: true, act: () => spoilt(text) }), button({ icon: 'trash', label: 'Ta bort det', small: true, quiet: true, act: () => { app.damaged.drop(); copies(); rescue(); } }))) : null,
      list.length ? h('div', { class: 'gr-row' }, button({ icon: 'trash', label: 'Ta bort kopiorna', small: true, quiet: true, act: clear })) : null,
    ]);
  }
  async function clear() {
    shut('sheet');
    if (!await ask({ title: 'Ta bort alla kopior?', text: app.all.family.length ? 'Det som finns i landet nu står kvar. Men blir något fel finns det ingen kopia att gå tillbaka till, förrän sidan har tagit en ny.' : 'Landet är tömt, och utan kopiorna går det inte att hämta tillbaka.', yes: 'Ta bort', harm: true })) return;
    await K.clear();
    toast('Kopiorna är borttagna.'); rescue(); root.GR_BOXES.again();
  }
  const spoilt = async text => { if (await keepFile(new Blob([text], { type: 'text/plain' }), `gronsakslandet-skadat-${S.today()}.txt`)) toast('Sparat till fil.'); };

  /** What one of two gardens has and the other has not (GR_STORE.beyond), in words. */
  const things = x => names([...x.who, ...(x.days ? [`det som är uppskrivet på ${onDays(x.days)}`] : [])]);
  /** One copy: what it would bring and what it would take is said before anybody presses anything. */
  function copy(c, more) {
    const { all } = app, here = all.family.length > 0, shared = app.shared(), brings = things(S.beyond(c.all, all)), takes = things(S.beyond(all, c.all)), kids = [h('p', { text: `${whyOf(c)}. ${large(holds(c))}.` })];
    const put = (both, said) => {
      shut('sheet'); shut('settings');
      app.away(() => app.take(now => (both ? S.merge(now, c.all) : S.back(now, c.all)), { keep: true }), { why: 'Innan en kopia hämtades tillbaka', said, adds: true });
      stay(true);
    };
    const choice = (text, b) => kids.push(h('div', { class: 'gr-choice' }, h('p', { text }), button({ small: true, ...b })));
    if (!here) kids.push(h('div', { class: 'gr-row' }, button({ icon: 'undo', label: 'Hämta tillbaka', go: true, act: () => { shut('sheet'); bring(c); } })));
    else if (!brings && !takes) kids.push(h('p', { class: 'gr-dim', text: 'Familjen och dagarna är desamma som i landet nu.' }));
    else if (!brings && shared) kids.push(h('p', { class: 'gr-dim', text: 'Allt som finns i kopian finns redan i landet.' }));
    if (here && brings) choice(`Lägg ihop kopian med landet, så kommer det här tillbaka: ${brings}. Inget försvinner.${shared ? ' Det kommer till de andra telefonerna också.' : ''}`, { icon: 'plus', label: 'Lägg ihop', act: () => put(true, 'Kopian är inlagd.') });
    // (Where several phones have the garden nothing is taken from all of them by a copy that one of them happens to have.)
    if (here && !shared) choice(`${brings ? 'Eller gå' : 'Gå'} tillbaka till landet precis som det var då.${takes ? ` Det här försvinner: ${takes}.` : ''}`, { icon: 'clock', label: 'Byt till kopian', act: () => put(false, 'Landet är som det var då.') });
    if (more) kids.push(h('div', { class: 'gr-row' }, button({ icon: 'back', label: 'Alla kopior', small: true, quiet: true, act: copies })));
    app.sheet(whenOf(c), kids);
  }
  /** Where there is no garden any longer: the copy takes the empty place. */
  function bring(c) { app.take(now => (now.family.length ? S.merge(now, c.all) : S.back(now, c.all)), { keep: true }); toast(welcome(c.all)); stay(true); }

  // ── The first page ───────────────────────────────────────────────────────

  let looks = 0;
  /**
   * There has been a garden here: somebody has emptied it, or what the browser has kept cannot be read. (One that is on the
   * family's other phones comes back from them.)
   */
  async function rescue() {
    const mine = ++looks, text = app.damaged.get(), wanted = () => mine === looks && !app.all.family.length && !app.shared(), list = wanted() ? await K.list() : [], box = $('hello-kept');
    if (!wanted() || !box) return;
    const [last] = list, was = box.textContent, you = app.you('ni', 'du');
    box.hidden = !last && !text;
    if (box.hidden) { box.replaceChildren(); astray(); return; }
    const from = last ? `en kopia från ${small(whenOf(last))}: ${holds(last)}.` : '';
    const says = !text ? ['Landet går att hämta tillbaka.', ` Det finns ${from}`] : ['Det som var sparat här går inte att läsa.', last ? ` Men det finns ${from}` : ` Har ${you} sparat en fil går den att läsa in. Spara gärna det skadade till en fil också, innan ${you} börjar om.`];
    renew(box, [h('p', {}, h('b', { text: says[0] }), says[1]), h('div', { class: 'gr-row' },
      last ? button({ icon: 'undo', label: 'Hämta tillbaka', small: true, act: () => bring(last) }) : button({ icon: 'fetch', label: 'Läs in en sparad fil', small: true, act: () => $('file').click() }),
      text ? button({ icon: 'file', label: 'Spara det skadade till fil', small: true, act: () => spoilt(text) }) : null,
      last ? button({ label: list.length > 1 ? 'Fler kopior' : 'Titta på kopian', small: true, quiet: true, act: copies }) : null)]);
    if (box.textContent !== was) { swapped(); say(says.join('')); }
  }

  // ── A day begins ─────────────────────────────────────────────────────────

  /** text: the store as it is before anything has been noted on this day. */
  function morning(text) {
    const { all } = app, today = app.today(), has = all.family.length > 0;
    if (app.trial) return;
    // (When the page has been drawn: a copy is in no hurry.)
    setTimeout(() => { if (!has) K.fade(); else if (text && Object.keys(all.days).length) K.daily(text, today); }, 900);
    if (has) stay();
    remind();
  }

  const SOME = 14, PAUSE = 60, SAID = 'spara:';
  /**
   * Everything is in this browser alone, and nobody thinks of that until the phone is gone. So the page says it, when there
   * are two weeks of notes to lose, and then every other month at most.
   */
  function remind() {
    const { all } = app, box = $('remind'), since = S.plus(app.today(), -PAUSE), said = all.seen.find(s => s.startsWith(SAID)) || '';
    const due = !app.trial && !app.refused && !app.shared() && all.family.length > 0 && Object.keys(all.days).length >= SOME && all.saved <= since && said.slice(SAID.length) <= since;
    if (box.hidden === !due) return;
    box.hidden = !due;
    if (!due) { box.replaceChildren(); bared(); astray(); return; }
    const later = () => { app.change(() => { app.all.seen = [...app.all.seen.filter(s => !s.startsWith(SAID)), SAID + app.today()]; }, { quiet: true }); remind(); };
    box.replaceChildren(h('p', {}, h('b', { text: 'Spara en fil ibland.' }), ` Allt ${app.you('ni', 'du')} har skrivit upp ligger bara här, och försvinner om ${thumb() ? 'telefonen' : 'datorn'} går sönder eller webbläsaren rensas.`),
      h('div', { class: 'gr-row' }, button({ icon: 'file', label: 'Spara till fil', small: true, act: toFile }), button({ label: 'Inte nu', small: true, quiet: true, act: later })));
  }

  root.GR_KEEP = { build: a => { app = a; }, toFile, fromFile, toTable, copies, rescue, morning, remind, stay };
})(window);

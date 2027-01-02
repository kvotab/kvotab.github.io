/* ==========================================================================
   GRÖNSAKSLANDET: THE FIRST TIME, THE FAMILY, SETTINGS, THE THINGS

     hello      who we are, before anything else; toNames leads there from the
                example
     guest      on a phone that the garden has come to from the others: is
                whoever uses it in it, and whom do they mostly note for?
     settings   the family, what is left out of the game, sound and faces, the
                other phones, what is kept (gronsaker-keep.js), and beginning
                anew
     help       what the page is and how it is used: the words stand in
                gronsaker.html, and here is which version it is
     things     what stands in the garden and what is still to come
     newThing   when the garden has got one more
     install    lays the page on the phone's home screen, where the browser
                lets a page ask for that
     offline    a copy of the page for the kitchen without a connection
   ========================================================================== */
(function (root) {
  'use strict';

  const { $, h, icon, button, seg, ask, open, shut, aim, astray, ready, wrote, writing, renew, say, stray, swapped, bared, held, names, count, calm, thumb, toast } = root.GR_DOM;
  const P = root.GR_PICS, S = root.GR_STORE, G = root.GR_GAME, V = root.GR_VEG, K = root.GR_SAFE, { fold } = root.GR_TEXT;

  let app;
  const ANIMALS = P.ANIMALS.map(a => a.id);
  /** An animal that nobody has yet. */
  const free = taken => ANIMALS.find(a => !taken.includes(a)) || ANIMALS[taken.length % ANIMALS.length];

  // ── Which animal ─────────────────────────────────────────────────────────

  /** now: the animal it is; others: whoever has the rest, { animal, name }. */
  function pickAnimal(now, others, done) {
    const d = $('animals'), grid = h('div', { class: 'gr-animals' });
    for (const a of P.ANIMALS) grid.append(h('button', { type: 'button', class: 'gr-animal', style: `--c:${a.colour}`, 'aria-pressed': String(a.id === now), on: { click: e => { if (stray(e)) return; d.close(); done(a.id); } } }, P.headImg(a.id), h('span', { text: a.name }), a.id !== now && others.some(m => m.animal === a.id) ? h('small', { text: S.tidy(others.find(m => m.animal === a.id).name, 20) || 'upptagen' }) : null));
    $('animals-body').replaceChildren(grid);
    open(d);
  }

  /**
   * Two who are called the same: of "Elsa åt gurka" it has to be asked every time which one it is. It is said under their
   * names while they are written, and they may be called so all the same. others: names that stand somewhere else.
   */
  function namesakes(list, others = []) {
    const line = h('p', { class: 'gr-dim gr-namesakes', hidden: true }), look = aloud => {
      const all = [...others, ...[...list.querySelectorAll('input')].map(f => S.tidy(f.value, 20))].filter(Boolean), two = all.find((n, i) => all.slice(0, i).some(x => fold(x) === fold(n))), text = two ? `Två heter ${two}. Med en bokstav till på den ena, som ${two} B, går de att skilja åt.` : '';
      if (text === line.textContent) return;
      line.textContent = text; line.hidden = !text;
      if (aloud && text) say(text);
    };
    for (const on of ['input', 'change']) list.addEventListener(on, () => look(true));
    look(false);
    return line;
  }

  // ── The first time ───────────────────────────────────────────────────────

  /**
   * The way to the family's other phones. When a garden that they share has been emptied the first page has come to all of
   * them, and there are no settings to look in any longer: then it says how to get it back.
   */
  function way() {
    const box = $('hello-other'), home = document.querySelector('.gr-hello-home'), gone = app.shared() && app.all.seen.includes('tomt'), text = 'Landet har tömts på alla telefoner. Var det ett misstag? I en vecka går det att hämta tillbaka.';
    if (!box || box.dataset.gone === String(gone)) return;
    if (home) home.hidden = gone;      // (they have begun already, and here)
    box.dataset.gone = String(gone); box.className = 'gr-hello-other ' + (gone ? 'gr-guest' : 'gr-row');
    box.replaceChildren(...(gone ? [h('p', { text }), button({ icon: 'undo', label: 'Hämta tillbaka landet', small: true, act: () => app.phones.open('back') })]
      : [button({ icon: 'fetch', label: 'Hämta landet från en annan telefon', small: true, act: () => app.phones.open() })]));
    if (gone) say(text);
  }

  let draft = null;
  function hello() {
    if (draft) { way(); return; }
    // What is not to be proposed is asked for at once, for it is proposed from the first day.
    const off = new Set(), choice = ({ id, name, pic }) => {
      const b = h('button', { type: 'button', class: 'gr-chip', 'data-half': id, 'aria-pressed': 'true', on: { click: () => { if (off.has(id)) off.delete(id); else off.add(id); b.setAttribute('aria-pressed', String(!off.has(id))); } } }, P.vegImg(V.BY[pic]), name);
      return b;
    };
    draft = [{ animal: 'rav', name: '' }, { animal: 'kanin', name: '' }];
    const cast = h('div', { class: 'gr-cast', 'aria-hidden': 'true' }, ['bjorn', 'kanin', 'rav', 'groda'].map((a, i) => h('span', { style: `--i:${i}`, html: P.alive(a) })), h('div', { class: 'gr-cast-row' }, ['tomat', 'banan', 'broccoli', 'jordgubbar', 'morot', 'blabar', 'hasselnotter'].map(id => P.vegImg(V.BY[id], { happy: true }))));
    const list = h('div', { class: 'gr-members' }), go = button({ label: 'Börja odla', go: true, id: 'gr-hello-go', act: start }), more = button({ icon: 'plus', label: 'En till', small: true, quiet: true, act: () => { add(); list.lastElementChild.querySelector('input').focus(); } });
    const named = () => draft.filter(m => S.tidy(m.name, 20));
    const say = () => { go.disabled = !named().length; more.hidden = draft.length >= S.MOST.family; };
    function row(m) {
      const i = draft.indexOf(m), face = h('button', { type: 'button', class: 'gr-member-animal', on: { click: e => { if (stray(e)) return; pickAnimal(m.animal, draft, a => { m.animal = a; dress(); }); } } });
      const dress = () => { face.replaceChildren(P.headImg(m.animal)); face.setAttribute('aria-label', `Djur: ${P.animal(m.animal).name}. Byt`); face.style.setProperty('--c', P.animal(m.animal).colour); };
      const field = h('input', { type: 'text', class: 'gr-input', id: 'gr-who-' + i, maxlength: 20, placeholder: ['Till exempel Mamma', 'Till exempel Elsa'][i] || 'En till', 'aria-label': `Vem är den ${['första', 'andra', 'tredje', 'fjärde', 'femte', 'sjätte', 'sjunde', 'åttonde', 'nionde'][i] || 'tionde'}?`, autocomplete: 'off', autocapitalize: 'words', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'next' });
      field.value = m.name;
      field.addEventListener('input', () => { m.name = field.value; say(); });
      field.addEventListener('keydown', e => {
        if (e.key !== 'Enter' || e.isComposing) return;
        e.preventDefault();
        const next = field.closest('.gr-member').nextElementSibling;
        if (next) next.querySelector('input').focus(); else if (S.tidy(field.value, 20) && draft.length < S.MOST.family) { add(); list.lastElementChild.querySelector('input').focus(); } else wrote(field, go);
      });
      dress();
      return h('div', { class: 'gr-member' }, face, field);
    }
    function add() { const m = { animal: free(draft.map(x => x.animal)), name: '' }; draft.push(m); list.append(row(m)); say(); }
    function start() {
      const family = named().map(m => S.member(m.name, m.animal));
      if (!family.length) return;
      draft = null;
      // (The garden may have come from another window just before.)
      app.change(() => { if (app.all.family.length) return; app.all.family = family; app.all.off = [...new Set([...app.all.off, ...off])]; }, { anew: true });
      $('content').scrollTop = 0; bared();
      root.GR_KEEP.stay(true);
    }
    list.append(...draft.map(row));
    say();
    // On the home screen of an iPhone the page has a memory of its own, so that is said before anybody has written a name.
    const home = phone() && !atHome() ? h('p', { class: 'gr-hello-home' }, icon('share'), h('span', { html: '<b>Lägg sidan på hemskärmen först</b> och börja där, så ligger det ni sparar säkrare. Tryck på Dela och välj <i>Lägg till på hemskärmen</i>, ibland under <i>Visa mer</i>.' })) : null;
    const other = h('div', { id: 'gr-hello-other', 'data-family-if': true, hidden: true }), kept = h('div', { class: 'gr-guest gr-hello-kept', id: 'gr-hello-kept', role: 'group', 'aria-label': 'Ett tidigare land', hidden: true });
    $('hello-body').replaceChildren(...[cast, h('h2', { text: 'Hur många sorter äter ni?' }),
      h('p', { text: 'Grönsaker, frukt, bär, nötter och frön: tryck på det ni har ätit, så växer det i landet. En av er kan skriva upp för hela familjen.' }), kept,
      h('div', { class: 'gr-row gr-hello-look' }, button({ icon: 'look', label: 'Titta på ett exempel', small: true, act: () => app.example(true) })), home, other,
      h('form', { class: 'gr-form', on: { submit: e => e.preventDefault() } }, h('h3', { text: 'Vilka är ni?' }), list, namesakes(list), h('div', { class: 'gr-row' }, more),
        h('div', { class: 'gr-hello-off', role: 'group', 'aria-labelledby': 'gr-hello-off' }, h('p', { id: 'gr-hello-off', text: 'Är någon allergisk, eller under fem år? Tryck bort det som inte ska vara med.' }), h('div', { class: 'gr-row' }, V.WHOLE.slice(0, 2).map(choice))),
        h('div', { class: 'gr-row gr-hello-go' }, go, button({ label: 'Läs in en sparad fil', quiet: true, act: () => $('file').click() })))].filter(Boolean));
    way(); app.phones.refresh(); root.GR_KEEP.rescue();
  }
  /** From the example to where one writes who one is: that is what comes next. */
  function toNames() {
    const field = [...document.querySelectorAll('#gr-hello .gr-member input')].find(f => !f.value) || null;
    if (!field) return;
    field.closest('form').scrollIntoView({ block: 'center' });
    ready(field);
  }
  /** An iPhone or an iPad: there a page that lies on the home screen keeps what is saved, with a memory of its own. */
  const phone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const atHome = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

  // ── Somebody else's phone ────────────────────────────────────────────────

  /*
    The garden has come to this phone from the others. Whoever uses it has said
    their name when they joined. If nobody in the garden is called that they
    are asked once whether they want to be in it, and whoever is in it whom
    they mostly note for, which for somebody with a phone of their own may be
    themselves. The page puts nobody in by itself. As long as it is to be asked
    there is a "gast" among what the phone has seen, and when they have put
    themselves in, perhaps by another name, one with their id.
  */
  let asked = '';
  function guest() {
    const { family, seen } = app.all, box = $('guest'), who = seen.includes('gast') && app.shared() ? S.tidy(app.phones.me(), 20) : '';
    const me = who && (family.find(m => seen.includes('gast:' + m.id)) || family.find(m => fold(m.name) === fold(who))), now = !who ? '' : me ? (family.length > 1 ? JSON.stringify(me) : '') : family.length < S.MOST.family ? who : '';
    if (now === asked) return;
    asked = now; box.hidden = !now;
    const answered = all => { all.seen = all.seen.filter(s => s.split(':')[0] !== 'gast'); }, put = (text, ...kids) => { box.replaceChildren(h('p', { text }), h('div', { class: 'gr-row' }, kids)); say(text); swapped(); };
    if (!now) box.replaceChildren();
    else if (me) put(MOSTLY, button({ label: me.name, small: true, act: () => { app.mostly(me.id, answered); bared(); } }), button({ label: 'Alla', small: true, act: () => { app.mostly('', answered); bared(); } }));
    else put(`${who} är inte med i landet än.`, button({ label: `Lägg till ${who}`, small: true, act: () => addOne(() => {}, who) }), button({ label: 'Nej tack', small: true, quiet: true, act: () => { app.change(() => answered(app.all)); bared(); } }));
  }
  const MOSTLY = 'Vem skriver du oftast upp för här?';
  /** The family link has come: who uses this phone, and that the garden is on others, was not known until now. */
  const known = () => { way(); guest(); root.GR_KEEP.rescue(); root.GR_KEEP.remind(); };
  /** The same among the settings, where there are several phones. */
  function mostly() {
    const { family, set } = app.all, now = family.some(m => m.id === set.who) ? set.who : '';
    if (family.length < 2 || !(app.shared() || now)) return [];
    const one = (id, ...of) => h('button', { type: 'button', class: 'gr-chip', 'data-k': 'mostly-' + id, 'aria-pressed': String(id === now), on: { click: e => { if (stray(e)) return; app.mostly(id); draw(); } } }, of);
    return [h('p', { id: 'gr-mostly', text: MOSTLY }), h('div', { class: 'gr-row', role: 'group', 'aria-labelledby': 'gr-mostly' }, one('', 'Alla'), family.map(m => one(m.id, P.headImg(m.animal, 'gr-mini'), m.name))),
      h('p', { class: 'gr-dim', text: 'Så är det från början på den här telefonen. Gäller det någon annan trycker du på djuret först, som vanligt.' })];
  }

  // ── Settings ─────────────────────────────────────────────────────────────

  /*
    While the settings are open the page in another window may write something
    down, and then this one has another state than the one they were drawn from
    (GR.take): whoever a row is about is looked up again at every change.
  */
  function memberRow({ id }, redraw) {
    const me = () => app.all.family.find(x => x.id === id), set = fn => app.change(() => { if (me()) fn(me()); });
    let m = me();
    const face = h('button', { type: 'button', class: 'gr-member-animal', style: `--c:${P.animal(m.animal).colour}`, on: { click: e => { if (stray(e)) return; pickAnimal(m.animal, app.all.family, a => { set(x => { x.animal = a; }); redraw(); }); } } }, P.headImg(m.animal));
    const field = h('input', { type: 'text', class: 'gr-input', id: 'gr-set-' + m.id, maxlength: 20, value: m.name, 'aria-label': 'Vem är det?', autocomplete: 'off', autocapitalize: 'words', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done' });
    const put = () => { const t = S.tidy(field.value, 20); if (t && t !== m.name) set(x => { x.name = t; }); m = me() || m; field.value = m.name; say(); };
    field.addEventListener('change', put);
    field.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.isComposing) return; put(); wrote(field); if (waits) later(); });
    const n = h('b', { 'aria-live': 'polite' }), words = h('span'), goal = () => { const { all } = app, k = S.goal(all, m); n.textContent = String(k); words.textContent = `${k === 1 ? 'sort' : 'sorter'} ${S.weekly(all) ? 'i veckan' : 'om dagen'}`; };
    const step = by => button({ label: by < 0 ? '−' : '+', small: true, cls: 'gr-step', act: () => { set(x => S.aim(app.all, x, by)); m = me() || m; goal(); } });
    goal();
    const less = step(-1), more = step(1), drop = button({ icon: 'trash', small: true, quiet: true, cls: 'gr-member-drop', act: async () => { if (await ask({ title: `Ta bort ${m.name}?`, text: `Allt som ${m.name} har ätit försvinner också.${app.also()}${net(app.shared() ? '' : ' Det går inte att hämta tillbaka.')}`, yes: 'Ta bort', harm: true })) {
      const at = app.all.family.findIndex(x => x.id === id);
      if (at >= 0) gone(m.name, () => S.drop(app.all, id));      // (or they were taken away on another phone while the question was there)
      if (!app.all.family.length) { shut('settings'); return; }
      redraw();
      const left = $('settings-body').querySelectorAll('.gr-member-animal');
      aim(left[Math.min(Math.max(at, 0), left.length - 1)]);
    } } });
    face.dataset.k = 'animal-' + id;
    // The buttons are called by the name, which may be another one before they are pressed.
    const say = () => { for (const [b, t] of [[face, `${m.name}: ${P.animal(m.animal).name}. Byt djur`], [less, `Lägre mål för ${m.name}`], [more, `Högre mål för ${m.name}`], [drop, `Ta bort ${m.name}`]]) b.setAttribute('aria-label', t); };
    say();
    return h('div', { class: 'gr-member is-full' }, face, field, h('div', { class: 'gr-goal' }, h('span', { text: 'Mål' }), less, n, more, words), drop);
  }

  function toggle(text, small, on, act) {
    const b = h('button', { type: 'button', class: 'gr-switch', role: 'switch', 'aria-checked': String(on), 'aria-label': text, on: { click: () => { on = !on; b.setAttribute('aria-checked', String(on)); act(on); } } }, h('i'));
    return h('label', { class: 'gr-setrow' }, h('span', {}, text, small ? h('small', { text: small }) : null), b);
  }

  /** Whether the goals are for a day or for a week: one choice for all of them, so that the numbers on their beds mean the same. */
  function per() {
    const is = () => (S.weekly(app.all) ? 'week' : 'day'), now = is();
    const choose = v => { if (v !== is()) app.change(() => { if (v === 'week') app.all.per = v; else delete app.all.per; }); if (v !== now) draw(); };
    return [h('div', { class: 'gr-per' }, h('span', { 'aria-hidden': 'true', text: 'Målet gäller' }), seg('Målet gäller', [['day', 'per dag'], ['week', 'per vecka']], now, choose)),
      now === 'week' ? h('p', { class: 'gr-dim', text: 'Då räknas olika sorter från måndag till söndag. Gurka varje dag är en sort.' }) : null];
  }

  /** Leaves something out of the game, a kind or a single sort, or takes it in again. (The week's card then gets other squares for what is not proposed any longer: card() in gronsaker.js.) */
  const leave = (id, out) => app.change(() => { const { all } = app; all.off = all.off.filter(x => x !== id); if (out) all.off.push(id); }, { anew: true });
  /** The single sorts that are left out, each with a button that takes it in again. */
  function outside(list) {
    return [h('p', { class: 'gr-dim', text: 'De här sorterna föreslås inte:' }), h('ul', { class: 'gr-ownlist' }, list.map(v => h('li', {}, P.vegImg(v), h('span', { text: v.name }), button({ label: 'Ta med igen', small: true, quiet: true, aria: `Ta med ${v.name} igen`, act: () => { leave(v.id, false); draw(); } }))))];
  }

  /**
   * The end of a question about something that goes: that there will be a copy of it. In a browser that keeps none, bare.
   * (What the browser has said of that earlier: a question that waited for it left time to press something else.)
   */
  const net = (bare = '') => (app.trial ? '' : able ? ` Sidan sparar en kopia först, ifall ${app.you('ni ångrar er', 'du ångrar dig')}.` : bare);
  /** Somebody, or a sort of their own, is taken away, with an Ångra. */
  const gone = (name, drop) => app.away(() => app.change(drop, { anew: true }), { why: `Innan ${name} togs bort`, said: `${name} togs bort.` });
  async function anew() {
    const text = `Familjen, alla dagar och allt som står i landet försvinner.${app.also()}${net(` Spara en fil först, ifall ${app.you('ni ångrar er', 'du ångrar dig')}.`)}`;
    if (!await ask({ title: 'Ta bort allt och börja om?', text, yes: 'Ta bort allt', harm: true })) return;
    shut('settings');
    if (app.all.family.length) app.away(() => app.take(S.emptied, { keep: true }), { why: `Innan ${app.you('ni', 'du')} började om`, said: 'Landet är tömt.' });
  }

  /** Which version it is: the day its files were last renewed, as their addresses have it. A letter about the page then begins with it. */
  const version = () => [...document.querySelectorAll('script[src*="gronsaker/js/"]')].map(e => (/[?&]v=(\d{8}[a-z]?)/.exec(e.src) || ['', ''])[1]).sort().pop();
  function help() {
    const v = version();
    if (v) { $('version').textContent = ` Version ${v}.`; $('mail').href = `mailto:pa@kvotab.se?subject=${encodeURIComponent(`Grönsakslandet, version ${v}`)}`; }
    open('help');
  }

  // Where the settings begin on a part of their own, for the buttons at the top of them.
  const PARTS = [['family', 'Familjen'], ['off', 'Allergi'], ['look', 'Ljud och bild'], ['phones', 'Telefoner'], ['kept', 'Sparat']];
  function goTo(id, gently = false) {
    const body = $('settings-body'), to = body.querySelector(`[data-part="${id}"]`), over = body.querySelector('.gr-parts');
    if (to) body.scrollTo({ top: body.scrollTop + to.getBoundingClientRect().top - over.getBoundingClientRect().bottom - 8, behavior: gently && !calm() ? 'smooth' : 'auto' });
  }
  // The button that leads to the copies; whether there were some when it was last asked, and whether there is a place for them.
  let older = null, any = false, able = false;
  async function copied() { [able, any] = await Promise.all([able || K.able(), K.some()]); any = any || !!app.damaged.get(); if (older) older.hidden = !any; astray(); }

  let draw = null, waits = false;      // draws the settings anew; whether that waits for somebody who is writing in them
  const again = () => { if ($('settings').open) draw(); };
  /** at: the part to begin at, 'off' for what is left out. */
  function settings(at = '') {
    const body = $('settings-body');
    if (!app.all.family.length) return;
    draw = () => {
      waits = false;
      const { all, trial } = app, single = all.off.map(id => S.veg(all, id)).filter(Boolean), another = button({ icon: 'plus', label: 'En till i familjen', small: true, act: () => addOne(draw) }), members = h('div', { class: 'gr-members' }, all.family.map(m => memberRow(m, draw)));
      another.dataset.k = 'another';
      older = button({ icon: 'clock', label: 'Tidigare kopior', small: true, act: () => root.GR_KEEP.copies() }); older.hidden = !any;
      const kids = [
        h('div', { class: 'gr-parts', role: 'group', 'aria-label': 'Gå till' }, PARTS.filter(([id]) => !trial || !['phones', 'kept'].includes(id)).map(([id, name]) => h('button', { type: 'button', class: 'gr-chip', 'data-k': 'part-' + id, ...(id === 'phones' ? { 'data-family-if': true, hidden: true } : {}), on: { click: () => goTo(id, true) } }, name))),
        h('h3', { 'data-part': 'family', text: 'Familjen' }), ...per(), members, namesakes(members),
        all.family.length < S.MOST.family ? h('div', { class: 'gr-row' }, another) : null,
        h('h3', { 'data-part': 'off', text: 'Allergi? Välj vad som ska vara med' }),
        h('p', { class: 'gr-dim', text: 'Det som är avstängt föreslås aldrig och ligger inte framme. Det går ändå att skriva upp. Gäller det en enda sort, öppna dess fröpåse.' }),
        ...V.WHOLE.map(w => toggle(w.name, '', !all.off.includes(w.id), on => { leave(w.id, !on); })),
        ...(single.length ? outside(single) : []),
        h('h3', { 'data-part': 'look', text: 'Ljud och bild' }),
        toggle('Ljud', 'Det knaprar när någon äter.', all.set.sound, on => { app.change(() => { app.all.set.sound = on; }); root.GR_SOUND.play('goal'); }),
        toggle('Ansikten', `Det ${app.you('ni', 'du')} har ätit vaknar och ler.`, all.set.faces, on => app.change(() => { app.all.set.faces = on; }, { anew: true })),
        all.own.length ? h('h3', { text: 'Egna sorter' }) : null,
        all.own.length ? h('ul', { class: 'gr-ownlist' }, all.own.map(o => h('li', {}, P.vegImg(S.veg(all, o.id)), h('span', { text: o.name }), button({ icon: 'trash', small: true, quiet: true, aria: `Ta bort ${o.name}`, act: async () => { if (await ask({ title: `Ta bort ${o.name}?`, text: `Den försvinner också från dagarna då ${app.you('ni', 'du')} har ätit den.${app.also()}${net()}`, yes: 'Ta bort', harm: true })) { if (app.all.own.some(x => x.id === o.id)) gone(o.name, () => dropOwn(o.id)); draw(); } } })))) : null,
        ...(trial ? [h('p', { class: 'gr-dim', text: 'Det här är ett exempel, och inget av det sparas.' }), h('div', { class: 'gr-row' }, button({ label: 'Börja med ert eget', small: true, go: true, act: () => { shut('settings'); app.example(false); toNames(); } }))] : [
        h('h3', { 'data-part': 'phones', 'data-family-if': true, hidden: true, text: 'Flera telefoner' }),
        h('p', { class: 'gr-dim', 'data-family-if': true, hidden: true, text: `Med samma land på flera telefoner kan ${app.you('var och en skriva upp på sin', 'du skriva upp på vilken som helst')}. Här bjuder ${app.you('ni', 'du')} in telefonerna. Vilka som äter står överst.` }),
        h('div', { class: 'gr-phones', 'data-family-if': true, hidden: true, 'data-family': true, 'data-text': 'gr-phones-say', 'data-button': 'gr-btn gr-btn-small', 'data-row': 'gr-row' }),
        ...mostly(),
        h('h3', { 'data-part': 'kept', text: 'Det som sparas' }),
        h('p', { class: 'gr-dim', text: app.refused ? 'Den här webbläsaren sparar inget, kanske för att fönstret är privat. Spara till fil innan sidan stängs, så går det att läsa in igen.' : `${app.shared() ? `Allt ligger i den här webbläsaren, och delas med ${app.you('era', 'dina')} andra telefoner.` : 'Allt ligger bara i den här webbläsaren.'}${all.saved ? ` Senast sparat till fil ${dayText(all.saved)}.` : ' Spara en fil då och då, så finns allt kvar om telefonen byts ut eller rensas.'}` }),
        h('div', { class: 'gr-row' }, button({ icon: 'file', label: 'Spara till fil', small: true, act: () => root.GR_KEEP.toFile() }), button({ icon: 'fetch', label: 'Läs in fil', small: true, act: () => $('file').click() }), older),
        h('div', { class: 'gr-install', 'data-install': true, hidden: true }, h('p', { class: 'gr-dim', text: `Som app fyller sidan hela skärmen, och webbläsaren är räddare om det som ligger här.` }), h('div', { class: 'gr-row' }, h('button', { type: 'button', class: 'gr-btn gr-btn-small', 'data-on-click': 'gr:install' }))),
        h('p', { class: 'gr-dim', text: `Till Excel eller Numbers går det att spara en tabell, med en rad för varje dag, person och sort. Den går inte att läsa in här igen.` }),
        h('div', { class: 'gr-row' }, button({ icon: 'table', label: 'Spara som tabell', small: true, act: () => root.GR_KEEP.toTable() }), button({ icon: 'trash', label: 'Börja om', small: true, quiet: true, act: anew })),
        ]),
      ];
      const top = body.scrollTop;
      renew(body, kids.filter(Boolean)); app.phones.refresh(); copied(); offered(); body.scrollTop = top;
    };
    draw(); open('settings');
    if (at) goTo(at);
  }
  /**
   * Another state has come in place of the one that is shown. With a family in it the first page has done its work, also
   * when somebody has begun to write there; without one there is nothing left for a box to be about, but for the animals
   * when it is on the first page that one is chosen. What somebody is writing in the settings is left alone, and they are
   * drawn when the field has been left, or Enter has been pressed in it.
   */
  function taken() {
    const first = !$('settings').open && !$('sheet').open;
    // (What somebody had begun to write before they looked at the example is there when they come back from it.)
    if (app.all.family.length) { if (draft && !app.trial) { draft = null; shut('animals'); } } else for (const d of document.querySelectorAll('.gr-dialog[open]:not(#gr-help)')) if (!first || d.id !== 'gr-animals') d.close();
    if (!$('settings').open) return;
    const on = writing();
    if (!on || !$('settings').contains(on)) { draw(); return; }
    waits = true; on.addEventListener('blur', later, { once: true });
  }
  /** (Not under a finger: a press on one of the buttons may be what has left the field.) */
  const later = () => { clearTimeout(soon); soon = setTimeout(() => { if (held()) later(); else taken(); }, 60); };
  let soon = 0;
  const dayText = key => { const d = S.dateOf(key); return `${d.getDate()} ${root.GR_SCENE.MONTHS[d.getMonth()]}`; };

  /** who: what the field begins with, for whoever adds themselves. */
  function addOne(redraw, who = null) {
    let animal = free(app.all.family.map(m => m.animal));
    const field = h('input', { type: 'text', class: 'gr-input', id: 'gr-new-who', maxlength: 20, autocomplete: 'off', autocapitalize: 'words', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done' });
    const face = h('button', { type: 'button', class: 'gr-member-animal', on: { click: () => pickAnimal(animal, app.all.family, a => { animal = a; dress(); }) } });
    const dress = () => { face.replaceChildren(P.headImg(animal)); face.setAttribute('aria-label', `Djur: ${P.animal(animal).name}. Byt`); face.style.setProperty('--c', P.animal(animal).colour); };
    const go = button({ label: 'Lägg till', go: true, act: () => done() }), say = () => { go.disabled = !S.tidy(field.value, 20); };
    const done = () => {
      if (go.disabled) return;
      shut('sheet');
      app.change(() => {
        const { family } = app.all;
        // (Whoever adds themselves may just have been added on another phone.)
        let m = who && family.find(x => fold(x.name) === fold(S.tidy(field.value, 20)));
        if (!m && family.length < S.MOST.family) family.push(m = S.member(field.value, animal));
        if (who && m) app.all.seen.push('gast:' + m.id);
      }, { anew: true });
      redraw();
    };
    field.addEventListener('input', say); field.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); done(); } });
    field.value = who;
    dress(); say();
    const row = h('div', { class: 'gr-member' }, face, field);
    // (Whoever adds themselves by a name that is there is the one who has it.)
    app.sheet('En till i familjen', [h('label', { for: 'gr-new-who', class: 'gr-label', text: 'Vem är det?' }), row, who ? null : namesakes(row, app.all.family.map(m => m.name)), h('div', { class: 'gr-dialog-foot' }, go)]);
    if (!who) field.focus();
  }

  function dropOwn(id) {
    const { all } = app;
    all.own = all.own.filter(o => o.id !== id); all.wish = all.wish.filter(x => x !== id); all.off = all.off.filter(x => x !== id);
    for (const day of Object.keys(all.days)) for (const m of all.family) S.put(all, day, m.id, id, false);
    all.dishes = all.dishes.map(d => ({ ...d, veg: d.veg.filter(x => x !== id) })).filter(d => d.veg.length || !delete all.dished[d.id]);
    for (const [d, last] of Object.entries(all.dished)) { last.veg = last.veg.filter(x => x !== id); if (!last.veg.length) delete all.dished[d]; }
    for (const t of Object.values(all.taste)) delete t[id];
  }

  // ── What stands in the garden ────────────────────────────────────────────

  const WORDS = {
    vattenkanna: 'Fylld med de första dropparna.', fjaril: 'Tre fjärilar har hittat hit.', fagelskramma: 'Rödhaken på armen är inte det minsta rädd.', solrosor: 'Unga solrosor vrider sig efter solen under dagen.',
    barbuske: 'Den är full av röda vinbär.', bikupa: 'Bina flyger mellan pumpans blommor.', appeltrad: 'Två äpplen har redan trillat ner i gräset.', notskrika: 'Den har hittat en hasselnöt. Nötter och ekollon gömmer den till vintern.', fagelholk: 'En blåmes tittar ut.', vindsnurra: 'Den snurrar så fort det blåser.', damm: 'En gräsand har landat mellan näckrosorna.',
    tomte: 'Han vaktar morötterna.', vaxthus: 'Här har tomaterna det varmt.', vaderkvarn: 'Den står på kullen och maler.', ballong: 'Den allra sista saken: en tomat som kan flyga.',
  };
  function things() {
    const n = G.points(app.all), next = G.next(n), kinds = G.played(app.all).length, extra = [`en hel regnbåge ger ${count(G.POINTS.rainbow)} extra`, kinds > 2 ? `en treklöver ${count(G.POINTS.clover)}` : '', kinds > 3 ? `en fyrklöver ${count(G.POINTS.clover + G.POINTS.fourth)}` : '', `en rad på bingobrickan ${count(G.POINTS.row)}`].filter(Boolean);
    app.sheet('Landet', [
      h('p', { class: 'gr-drops' }, icon('drop'), h('b', { text: String(n) }), n === 1 ? ' droppe vatten har landet fått.' : ' droppar vatten har landet fått.'),
      next ? h('div', { class: 'gr-meter', role: 'progressbar', 'aria-label': 'Till nästa sak', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(next.part * 100) }, h('i', { style: `width:${(next.part * 100).toFixed(1)}%` })) : null,
      h('p', { class: 'gr-dim', text: next ? `${next.left} ${next.left === 1 ? 'droppe' : 'droppar'} till, så kommer något nytt. Varje sort ${app.you('ni', 'du')} äter på en dag ger en droppe och en ny sort ger två. ${names(extra).replace(/^e/, 'E')}.` : `Allt som kan komma har kommit. Landet är färdigt, och det är ${app.you('ert', 'ditt')}.` }),
      h('ul', { class: 'gr-things-list' }, G.THINGS.map(t => { const have = n >= t.at; return h('li', { class: have ? 'is-here' : null }, P.img(P.thing(t.id), 'gr-thing-pic', ''), h('b', { text: have ? t.name : '?' }), h('small', { text: have ? 'I landet' : `${t.at} droppar` })); })),
    ]);
  }
  function newThing(id) {
    const t = G.THINGS.find(x => x.id === id);
    if (!t) return;
    $('new-body').replaceChildren(h('div', { class: 'gr-new-pic', html: P.thingAlive(id) }), h('p', { class: 'gr-over', text: 'Nytt i landet' }), h('h2', { id: 'gr-new-title', text: t.name }), h('p', { text: WORDS[id] }), h('div', { class: 'gr-dialog-foot is-middle' }, button({ label: 'Titta i landet', go: true, act: () => { shut('new'); app.show('today'); $('content').scrollTo({ top: 0 }); root.GR_SCENE.point(id); aim($('scene').querySelector('.gr-day-name')); } })));
    open('new');
    setTimeout(() => { if ($('new').open) root.GR_SCENE.burst($('new-body').querySelector('.gr-new-pic').getBoundingClientRect(), 26, 150); }, 120);
  }

  // ── Sound ────────────────────────────────────────────────────────────────

  function soundButton() {
    const b = $('sound'), on = app.all.set.sound;
    if (b.getAttribute('aria-pressed') === String(on)) return;
    b.setAttribute('aria-pressed', String(on)); b.replaceChildren(icon(on ? 'sound' : 'silent')); b.title = on ? 'Ljudet är på' : 'Ljudet är av';
  }
  const turnSound = () => { app.change(() => { app.all.set.sound = !app.all.set.sound; }); root.GR_SOUND.play('goal'); };

  // ── As an app ────────────────────────────────────────────────────────────

  /*
    Some browsers say when they can lay the page on the home screen, or among
    a computer's programs, and let the page ask for it, once each time. Then
    there is a button for it wherever there is a data-install: in Help and in
    the settings.
  */
  let offer = null;
  function offered() {
    for (const e of document.querySelectorAll('[data-install]')) {
      e.hidden = !offer;
      e.querySelector('button').replaceChildren(icon('home'), h('span', { text: thumb() ? 'Lägg på hemskärmen' : 'Installera som app' }));
    }
  }
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; offered(); });
  window.addEventListener('appinstalled', () => { offer = null; offered(); toast(thumb() ? 'Grönsakslandet ligger på hemskärmen.' : 'Grönsakslandet är installerat.'); root.GR_KEEP.stay(true); });
  async function install() {
    const e = offer;
    if (!e) return;
    // (Whoever says no is asked again only when the browser offers it anew.)
    try { await e.prompt(); await e.userChoice; if (offer === e) offer = null; } catch (err) { /* not just now: the button stays */ }
    offered(); astray();
  }

  // ── Without a connection ─────────────────────────────────────────────────

  /*
    gronsaker-sw.js answers with the copy when there is no network. The copy is
    a page and all of its files, and is changed all at once: the page that came
    last from the network, which the worker has put beside it, takes its place
    when each file that it names is here.
  */
  const KEPT = 'gronsaker-v1';
  async function keepCopy() {
    if (!('serviceWorker' in navigator) || typeof caches === 'undefined' || !window.isSecureContext) return;
    try {
      await navigator.serviceWorker.register('./gronsaker-sw.js', { scope: './gronsaker' });
      const cache = await caches.open(KEPT), page = new URL('./gronsaker.html', location.href).href, next = `${page}?next`, kept = u => cache.match(u, { ignoreVary: true });
      const good = res => !!res && res.ok && !res.redirected, html = await kept(next) || await kept(page) || await fetch(page);
      if (!good(html)) return;
      const named = [...(await html.clone().text()).matchAll(/(?:src|href)="(\.\/[^"]+\.(?:js|css|svg|png|webmanifest)(?:\?[^"]*)?)"/g)].map(m => new URL(m[1], page));
      // Fonts and pictures are named in the styles, not in the page.
      const paths = new Set(named.map(u => u.pathname)), used = performance.getEntriesByType('resource').map(e => new URL(e.name)).filter(u => u.origin === location.origin && !paths.has(u.pathname) && u.pathname !== new URL(page).pathname && !u.pathname.endsWith('/gronsaker-sw.js'));
      for (const { href } of [...named, ...used]) {
        if (await kept(href)) continue;
        const res = await fetch(href);
        // (Without a network the worker may answer with an earlier version, which says another address.)
        if (!good(res) || res.url !== href || !(await res.clone().blob()).size) return;
        await cache.put(href, res);
      }
      await cache.put(page, html); await cache.delete(next);
      const now = new Set(named.map(u => u.href));
      for (const { url } of await cache.keys()) if (paths.has(new URL(url).pathname) && !now.has(url)) await cache.delete(url);
    } catch (e) { /* no copy, or the one before it: the page works as long as there is a network */ }
  }
  function offline() {
    if (document.readyState === 'complete') setTimeout(keepCopy, 800);
    else window.addEventListener('load', () => setTimeout(keepCopy, 800), { once: true });
  }

  /** Has somebody begun to say who the family is? */
  const begun = () => !app.trial && !!draft && draft.some(m => m.name);

  root.GR_BOXES = { build: a => { app = a; copied(); }, hello, toNames, guest, known, begun, help, settings, again, copied, leave, taken, things, newThing, soundButton, turnSound, install, offline };
})(window);

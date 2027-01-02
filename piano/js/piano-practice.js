/* ==========================================================================
   PIANO - THE PRACTICE TAB

   What there is to do in piano.html besides the path and the songs:

     the day's repetition  a few minutes with what is known already; its
                           card stands on the path too, before the lesson
                           that is next, until it has been done that day;
     the note hunt         as many notes from the staff as one minute has
                           room for (the exercise 'chase');
     the copying game      a tune that grows by a note each time it is copied
                           right, with three hearts (the exercise 'copy') -
                           with the keys lit, or by ear alone;
     your notes            every note that has been read from the staff, in
                           the colour of how well it is known.

   Which notes, and in what order, is piano-train.js's to say. The games run
   as exercises on piano.js's stage, and end as they do.

   PN_PRACTICE(kit) is made by piano.js; kit is what it hands out there.
   ========================================================================== */

const PN_PRACTICE = kit => {
  'use strict';

  const S = PN_SONGS;
  const G = PN_GAME;
  const T = PN_TRAIN;
  const D = PN_DRAW;
  const { h } = D;

  const HUNT_S = 60;
  const HEARTS = 3;
  const REVIEW_XP = 20;

  const known = () => S.taught(kit.isDone);
  const bassToo = read => read.filter(e => e.clef === 'bass').length >= 3;
  const home = { back: null, get backTo() { return kit.tab === 'practice' ? 'Till träningen' : 'Till lektionerna'; } };

  /* ── The day's repetition ─────────────────────────────────────────────── */

  /* The songs learnt so far: played through in a lesson, or from the list. */
  function songsKnown() {
    const { store } = kit;
    const ids = new Set(Object.keys(store.songs).filter(id => store.songs[id].times > 0));
    for (const e of S.ORDER) if (kit.isDone(e.id) && /^(song|concert)$/.test(e.lesson.kind) && !e.lesson.octave) ids.add(e.lesson.song);
    return [...ids].map(id => S.songById(id, store.own)).filter(Boolean).map(song => ({ song, hard: kit.hardOf(song) }));
  }

  function review() {
    const { keys, read } = known();
    const { store } = kit;
    const ex = T.review({ keys, read, skill: store.skill, songs: songsKnown(), day: kit.today(), seed: store.review.times });
    if (ex.length) kit.begin({ kind: 'review', id: 'review', title: 'Dagens repetition', ex, back: null, backTo: home.backTo });
  }

  const doneToday = () => kit.store.review.last === kit.today();

  /* The card on the path: nothing before there is something to repeat, nor
     when it has been done today. */
  function todayCard() {
    if (doneToday() || !known().keys.length) return null;
    return h('button', { type: 'button', class: 'pn-review', 'data-on-click': 'pn:review' },
      h('span', { class: 'pn-review-mark', icon: 'repeat' }),
      h('span', { class: 'pn-review-text' }, h('b', { text: 'Dagens repetition' }), h('small', { text: `Några minuter med det du redan kan · ${REVIEW_XP} poäng` })),
      h('span', { class: 'pn-node-go', text: 'Börja' }));
  }

  /* ── The note hunt ────────────────────────────────────────────────────── */

  function startHunt(clef) {
    const { store } = kit;
    const notes = T.chase({ read: known().read, skill: store.skill, day: kit.today(), clef, seed: Math.floor(performance.now()), count: 120 });
    if (!notes.length) return;
    kit.begin({
      kind: 'game', id: clef === 'bass' ? 'chaseBass' : 'chase', title: clef === 'bass' ? 'Notjakten i basklaven' : 'Notjakten', unit: 'noter', score: 0,
      ex: [{ type: 'chase', notes, clef }], backTo: 'Till träningen', again: () => startHunt(clef),
    });
  }

  function chase(ex) {
    const midis = ex.notes.map(n => n.midi);
    const w = G.createWait(midis, { anyOctave: kit.store.settings.anyOctave });
    const all = HUNT_S / kit.hurry;
    let begun = false;           // the first note has come: the minute is the player's own
    let spent = 0;               // seconds of it that have gone
    let counted = 0;             // and when they were last counted; 0: the clock stands still
    let missed = false;          // the note asked for has had a wrong key
    let clean = 0;
    let over = false;
    const found = () => w.index();
    const left = () => Math.max(0, all - spent);

    kit.setPrompt('Notjakten', 'Klockan startar när du spelar den första noten.');
    kit.showStaff(ex.notes, { plain: true, letters: false, clef: ex.clef });
    kit.showKeys(midis, { named: false, left: ex.clef === 'bass' });
    kit.staff().now(0);

    /* While nobody is there no tick comes (soon), and the clock stands still. */
    function tick() {
      const now = performance.now();
      if (counted) spent += Math.min(1000, now - counted) / 1000;
      counted = now;
      const t = left();
      kit.progress(1 - t / all);
      if (t <= 0 || w.done()) { end(); return; }
      kit.setPrompt('Notjakten', `${kit.many(found(), 'not', 'noter')} · ${Math.ceil(t * kit.hurry)} sekunder kvar`);
      kit.soon(tick, 120);
    }

    function end() {
      over = true;
      kit.staff().now(null);
      kit.keys().hint(null);
      kit.score(found(), clean, found());
      kit.run.score = found();
      kit.setPrompt('Notjakten', 'Tiden är ute!');
      kit.feedback(`${kit.many(found(), 'not', 'noter')} på en minut!`, 'good');
      kit.effect('done');
      kit.setGo('Fortsätt', kit.finish);
      kit.soon(kit.finish, 2200);
    }

    return {
      hear(ev) {
        if (over) return null;
        const r = w.hear(ev);
        if (r.kind === 'ignore') return null;
        if (r.kind === 'wrong') {
          missed = true;
          kit.staff().shake(r.index);
          if (r.showHint) kit.keys().hint(r.expected);
          return 'wrong';
        }
        kit.staff().mark(r.index, 'is-right');
        kit.readOne({ note: ex.notes[r.index], clef: ex.clef }, !missed);
        if (!missed) clean++;
        missed = false;
        kit.keys().hint(null);
        kit.staff().now(w.done() ? null : w.index());
        if (!begun) { begun = true; tick(); }
        return 'right';
      },
      pause() { counted = 0; },
      begun: () => begun && !over,
      keep: () => (over ? kit.finish : null),
      info: () => ({ found: found(), left: left(), over, begun, want: w.expected() }),
    };
  }

  /* ── The copying game ─────────────────────────────────────────────────── */

  function startCopy(lights) {
    const notes = T.copycat({ keys: known().keys, day: kit.today(), seed: Math.floor(performance.now()) });
    kit.begin({
      kind: 'game', id: lights ? 'copy' : 'ear', title: lights ? 'Härmapan' : 'Härmapan på gehör', unit: 'toner i rad', score: 0,
      ex: [{ type: 'copy', notes, lights }], backTo: 'Till träningen', again: () => startCopy(lights),
    });
  }

  function copy(ex) {
    const { dom, store } = kit;
    let round = ex.lights ? 1 : 2;      // by ear the first key is shown, so one note is no task
    let hearts = HEARTS;
    let best = 0;
    let w = null;
    let stop = null;
    let over = false;

    kit.hideStaff();
    dom.card.hidden = false;
    const heartRow = h('span', { class: 'pn-hearts', role: 'img' });
    const number = h('span', { class: 'pn-bigname' });
    const unit = h('span', { class: 'pn-copyunit' });
    dom.card.append(h('div', { class: 'pn-copy' }, number, unit, heartRow));
    kit.showKeys(ex.notes.map(n => n.midi), { named: store.settings.keyNames, spell: ex.notes });

    function draw() {
      number.textContent = String(round);
      unit.textContent = round === 1 ? 'ton' : 'toner';
      heartRow.textContent = '';
      heartRow.setAttribute('aria-label', kit.many(hearts, 'hjärta kvar', 'hjärtan kvar'));
      for (let k = 1; k <= HEARTS; k++) heartRow.append(h('i', { class: k <= hearts ? 'is-on' : '', icon: 'heart' }));
    }

    function listen() {
      w = null;
      draw();
      kit.feedback('', '');
      kit.keys().show(ex.lights ? [] : [ex.notes[0].midi]);
      kit.setPrompt('Härmapan', 'Lyssna …');
      kit.setAlt(null);
      stop = kit.playback(ex.notes.slice(0, round), 100, (i, n) => { if (ex.lights) kit.keys().light(n.midi, 'is-down'); }, turn);
    }

    function turn() {
      stop = null;
      w = G.createWait(ex.notes.slice(0, round).map(n => n.midi), { anyOctave: store.settings.anyOctave });
      kit.setPrompt('Härmapan', ex.lights ? 'Din tur!' : 'Din tur! Den första tangenten är markerad.');
      kit.setAlt('Lyssna igen', listen);
    }

    function end() {
      over = true;
      w = null;
      kit.run.score = best;
      kit.score(1, 1, 0);
      kit.setAlt(null);
      kit.feedback(best ? `Du härmade ${kit.many(best, 'ton', 'toner')} i rad!` : 'Bra kämpat! Pröva en gång till.', 'good');
      kit.effect('done');
      kit.setGo('Fortsätt', kit.finish);
      kit.soon(kit.finish, 2600);
    }

    kit.setPrompt('Härmapan', 'Lyssna …');
    draw();
    kit.soon(listen, 600);
    return {
      hear(ev) {
        if (!w || over) return null;
        const r = w.hear(ev);
        if (r.kind === 'ignore') return null;
        if (r.kind === 'wrong') {
          w = null;
          hearts--;
          draw();
          kit.setAlt(null);
          if (!hearts) { kit.soon(end, 500); return 'wrong'; }
          kit.feedback(`Det var ${kit.nameOf(S.fromMidi(ev.midi))}. Lyssna en gång till!`, 'bad');
          kit.keys().hint(r.expected);
          kit.soon(() => { kit.keys().hint(null); listen(); }, 1600);
          return 'wrong';
        }
        kit.score(0, 0, 1);
        if (r.done) {
          w = null;
          best = round;
          kit.setAlt(null);
          if (round >= ex.notes.length) { kit.soon(end, 500); return 'right'; }
          round++;
          kit.feedback(kit.praise(), 'good');
          kit.soon(listen, 1100);
        }
        return 'right';
      },
      pause() { if (stop) { stop(); turn(); } },
      stop() { if (stop) stop(); },
      begun: () => best > 0 && !over,
      keep: () => (over ? kit.finish : null),
      info: () => ({ round, hearts, best, over, turn: !!w, midis: ex.notes.slice(0, round).map(n => n.midi) }),
    };
  }

  /* ── The tab ──────────────────────────────────────────────────────────── */

  const button = (text, action, more) => h('button', Object.assign({ type: 'button', class: 'pn-btn pn-btn-quiet', 'data-on-click': action, text }, more));

  function card(id, icon, title, text, record, ...buttons) {
    return h('section', { class: 'pn-train', 'data-game': id },
      h('span', { class: 'pn-song-mark', icon }),
      h('div', { class: 'pn-train-text' }, h('h2', { text: title }), h('p', { text }), record ? h('p', { class: 'pn-record', text: record }) : null),
      h('div', { class: 'pn-train-btns' }, ...buttons));
  }

  const records = (best, ...list) => {
    const got = list.filter(([k]) => best[k]).map(([k, text]) => `${text} ${best[k]}`);
    return got.length ? `Rekord: ${got.join(' · ')}` : null;
  };

  function render(host) {
    const { best } = kit.store;
    const { keys, read } = known();
    const done = doneToday();
    host.textContent = '';
    host.append(h('div', { class: 'pn-traingrid' },
      card('review', 'repeat', 'Dagens repetition',
        !keys.length ? 'Öppnas när den första lektionen är klar.' : done ? 'Klar för i dag. Den går bra att göra en gång till.' : `Några minuter med det du redan kan: noter, en melodi på gehör och en bit av en låt. ${REVIEW_XP} poäng.`, null,
        button('Börja', 'pn:review', { disabled: !keys.length, class: `pn-btn ${done || !keys.length ? 'pn-btn-quiet' : 'pn-btn-go'}` })),
      card('chase', 'eye', 'Notjakten', 'Hitta så många noter du hinner på en minut.', records(best, ['chase', bassToo(read) ? 'G-klaven' : ''], ['chaseBass', 'basklaven']),
        button(bassToo(read) ? 'G-klaven' : 'Jaga noter', 'pn:chase', { 'data-clef': 'treble' }),
        bassToo(read) ? button('Basklaven', 'pn:chase', { 'data-clef': 'bass' }) : null),
      card('copy', 'ear', 'Härmapan', 'Härma en melodi som växer med en ton varje gång. Du har tre hjärtan.', records(best, ['copy', 'med ljus'], ['ear', 'på gehör']),
        button('Med ljus', 'pn:copy', { 'data-lights': 'yes' }),
        button('På gehör', 'pn:copy', { 'data-lights': 'no' }))));
    if (read.length) yourNotes(host, read);
  }

  /* From how well a note is known to its colour, and a sign for those who
     do not see the colours. */
  const looks = s => (s >= 0.7 ? 'is-strong' : s >= 0.4 ? 'is-fair' : 'is-weak');

  function yourNotes(host, read) {
    const { store } = kit;
    const box = h('section', { class: 'pn-yournotes' },
      h('h2', { class: 'pn-h', text: 'Dina noter' }),
      h('p', { class: 'pn-legend' }, h('span', {}, h('b', { class: 'is-strong', text: '●' }), ' sitter'), h('span', {}, h('b', { class: 'is-fair', text: '●' }), ' på väg'),
        h('span', {}, h('b', { class: 'is-weak', text: '!' }), ' behöver övas'), h('span', { text: 'Tryck på en not för att höra den.' })));
    host.append(box);
    for (const clef of ['treble', 'bass']) {
      const list = read.filter(e => e.clef === clef).map(e => e.note);
      if (!list.length) continue;
      const how = list.map(n => {
        const key = T.keyOf(n.midi, clef);
        return store.skill[key] ? looks(T.strength(store.skill, key, kit.today())) : null;
      });
      const paper = h('div', { class: 'pn-staffbox pn-notesbox' });
      box.append(paper);
      const sheet = D.sheet(paper, T.plainNotes(list), {
        plain: true, letters: true, clef, label: `Dina noter i ${clef === 'bass' ? 'basklaven' : 'G-klaven'}`,
        marks: how.map(x => (x === 'is-weak' ? 'weak' : null)), onPick: i => kit.sound(list[i].midi),
      });
      how.forEach((c, i) => { if (c) sheet.mark(i, c); });
    }
  }

  const actions = {
    'pn:review': review,
    'pn:chase': (e, elem) => startHunt(elem.getAttribute('data-clef')),
    'pn:copy': (e, elem) => startCopy(elem.getAttribute('data-lights') === 'yes'),
  };

  return { render, todayCard, controls: { chase, copy }, actions };
};

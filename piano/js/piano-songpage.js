/* ==========================================================================
   PIANO - A SONG'S OWN PAGE

   What a press on a song opens in piano.html: all its notes on a sheet, and
   under them what to play - the whole song, one of its parts, or the places
   that went wrong last time - and how: at one's own pace, in time at a share
   of the song's own tempo, or up the tempo ladder. The playing itself is an
   exercise like any other (piano.js, CONTROL), and comes back here.

   The notes that did not come the last time have a cross over them. Paper
   (print) has the same notes, with the fingers over them.

   PN_SONGPAGE(kit) is made by piano.js; kit is what it hands out there.
   ========================================================================== */

const PN_SONGPAGE = kit => {
  'use strict';

  const S = PN_SONGS;
  const T = PN_TRAIN;
  const D = PN_DRAW;
  const { h } = D;

  /* share: per cent of the song's own tempo. */
  const PACES = [
    { id: 'own', text: 'Egen takt', how: () => 'Sidan väntar tills du hittar rätt ton.' },
    { id: '60', text: 'Lugnt', share: 60 },
    { id: '80', text: 'Lagom', share: 80 },
    { id: '100', text: 'Fullt tempo', share: 100 },
    { id: 'ladder', text: 'Tempotrappan', how: () => 'I takt, gång på gång: ett steg fortare varje gång det går bra.' },
  ];

  let el = {};
  let song = null;
  let part = 'all';        // 'all', 'hard', or a part's number as text: '0'
  let pace = 'own';        // the same from song to song
  let sheet = null;
  let stop = null;         // stops what the page plays

  const tempo = () => song.bpm || 90;
  const notesOf = s => S.songNotes(s).notes;
  const lettersOn = () => {
    const t = kit.store.settings;
    return t.songLetters === null ? t.letters !== 'never' : t.songLetters;
  };

  /* The notes chosen, in the song's order. */
  function chosen() {
    if (part === 'all') return notesOf(song);
    if (part !== 'hard') return S.partNotes(song, [Number(part)]);
    const places = new Set();
    for (const c of T.chunks(notesOf(song), kit.hardOf(song), 4)) for (const n of c.notes) places.add(n.i);
    return notesOf(song).filter(n => places.has(n.i));
  }

  /* ── The page ─────────────────────────────────────────────────────────── */

  function open(id) {
    const found = S.songById(id, kit.store.own);
    if (!found || !S.sounding(notesOf(found)).length) { kit.goHome(); return; }
    if (!song || song.id !== id) part = 'all';
    song = found;
    kit.show('song');
    kit.tab = 'songs';
    render();
  }

  /* The song as it is now: one's own may have been changed on another device,
     or taken away - then false. */
  function current() {
    const now = S.songById(song.id, kit.store.own);
    if (!now || !S.sounding(notesOf(now)).length) return false;
    song = now;
    if (Number(part) >= S.songNotes(song).parts) part = 'all';
    return true;
  }

  /* Something has come from elsewhere: the page follows, where it stands. */
  function follow() {
    if (!current()) {
      kit.goHome();
      kit.toast('Låten har tagits bort.');
      return;
    }
    const { value } = document.activeElement;
    const places = [el.page, el.sheet].map(e => [e, e.scrollTop]);
    render();
    for (const [e, top] of places) e.scrollTop = top;
    const same = [...el.page.querySelectorAll('input[type=radio]')].find(r => r.value === value);
    if (same) same.focus({ preventScroll: true });
  }

  function chips(host, name, list, now) {
    host.textContent = '';
    for (const c of list) {
      host.append(h('label', { class: 'pn-chip' },
        h('input', { type: 'radio', name, value: c.id, checked: c.id === now, 'data-on-change': `pn:${name}` }),
        h('span', {}, c.mark ? h('b', { class: 'is-missed', text: '×', 'aria-hidden': 'true' }) : null, c.text)));
    }
  }

  function render() {
    halt();
    const { store } = kit;
    const got = store.songs[song.id];
    const { parts } = S.songNotes(song);
    const hard = kit.hardPlaces(song);
    if ((part === 'hard' && !hard) || Number(part) >= parts) part = 'all';

    el.title.textContent = song.title;
    el.by.textContent = [
      song.own ? 'Egen låt' : song.by,
      got && got.best ? `som bäst ${Math.round(100 * got.best)} % rätt` : null,
      got && got.top ? `klarad i ${got.top} % av tempot` : null,
    ].filter(Boolean).join(' · ');
    el.stars.textContent = '';
    el.stars.append(D.starRow(got ? got.stars : 0));

    const list = [{ id: 'all', text: 'Hela låten' }];
    for (let k = 0; parts > 1 && k < parts; k++) list.push({ id: String(k), text: `Del ${k + 1}` });
    if (hard) list.push({ id: 'hard', text: `Det svåra (${hard})`, mark: true });
    chips(el.parts, 'songPart', list, part);
    el.parts.hidden = list.length < 2;
    chips(el.paces, 'songPace', PACES, pace);
    el.letters.checked = lettersOn();
    el.edit.hidden = !song.own;
    el.edit.setAttribute('data-song', song.id);
    el.share.hidden = !song.own;
    draw();
  }

  /* at: where the sheet stood before (sheet.top), to stand there again. */
  function draw(at) {
    const missed = new Set(kit.hardOf(song));
    sheet = D.sheet(el.sheet, notesOf(song), {
      time: song.time || 4, letters: lettersOn(), parts: true, label: `Noterna till ${song.title}`,
      marks: notesOf(song).map(n => (missed.has(n.i) ? 'missed' : null)),
      onPick: pick,
    });
    dress(at !== undefined);
    if (at !== undefined) sheet.stay(at);
  }

  /* What follows a choice: the notes it leaves in full strength, brought into
     sight (but not with still), and in words what will happen. */
  function dress(still) {
    const some = part === 'all' ? null : new Set(chosen().map(n => n.i));
    sheet.dim(some);
    if (some && !still) sheet.see(Math.min(...some));
    const p = PACES.find(x => x.id === pace);
    el.how.textContent = part === 'hard' ? 'Varje svårt ställe för sig: lyssna, härma och spela i takt.'
      : p.how ? p.how() : `I takt med sidan, ${Math.round(tempo() * p.share / 100)} slag i minuten.`;
    for (const r of el.paces.querySelectorAll('input')) r.disabled = part === 'hard';
  }

  function choose(id) {
    halt();
    part = id;
    for (const r of el.parts.querySelectorAll('input')) r.checked = r.value === part;
    dress();
  }

  /* A press on the notes chooses the part they are in, and once more all. */
  function pick(i) {
    if (S.songNotes(song).parts < 2) return;
    const id = String(notesOf(song)[i].part);
    choose(part === id ? 'all' : id);
  }

  /* ── Heard and played ─────────────────────────────────────────────────── */

  function halt() {
    if (stop) stop();
    stop = null;
    if (sheet) sheet.now(null);
    if (el.listen) el.listen.textContent = 'Lyssna';
  }

  function listen() {
    if (stop) { halt(); return; }
    // Places far from one another follow on after a beat of silence.
    let at = 0;
    const close = chosen().map((n, k, list) => {
      if (k && n.i !== list[k - 1].i + 1) at += 1;
      const m = Object.assign({}, n, { start: at });
      at += n.beats;
      return m;
    });
    const p = PACES.find(x => x.id === pace);
    el.listen.textContent = 'Stopp';
    stop = kit.playback(close, Math.round(tempo() * (p.share || 80) / 100), (_, n) => sheet.now(n.i), () => { stop = null; halt(); });
  }

  const way = id => ({ back: () => open(id), backTo: 'Till låten' });

  function play() {
    if (!current()) { kit.goHome(); return; }
    if (part === 'hard') { drill(song.id); return; }
    const { id, title } = song;
    const got = kit.store.songs[id];
    const some = part !== 'all';
    const p = PACES.find(x => x.id === pace);
    const ex = {
      type: p.id === 'own' ? 'play' : 'tempo', notes: chosen(), time: song.time || 4,
      fingers: song.fingers ? S.pitch(song.fingers).midi : null, letters: lettersOn(), exact: true,
      song: some ? `${title}, del ${Number(part) + 1}` : title, songId: id,
    };
    if (p.id !== 'own') {
      ex.full = tempo();
      ex.ladder = p.id === 'ladder';
      ex.step = ex.ladder ? (some ? T.LADDER[0] : T.firstStep(got ? got.top : 0)) : p.share;
    }
    kit.begin(Object.assign({ kind: 'song', id, title: ex.song, ex: [ex], part: some, ladder: !!ex.ladder, songId: id, again: play }, way(id)));
  }

  /* The places that went wrong, one by one. from: where it was begun from,
     when that was not here. */
  function drill(id, from) {
    const s = S.songById(id, kit.store.own);
    const hard = s ? kit.hardOf(s) : [];
    if (!hard.length) { open(id); return; }
    const ex = T.drill(s, hard).map(x => Object.assign(x, { songId: id }));
    kit.begin(Object.assign({ kind: 'drill', id, title: s.title, ex, part: true, songId: id, again: () => drill(id, from) }, from || way(id)));
  }

  /* ── On paper ─────────────────────────────────────────────────────────── */

  /* What a page has room for, A4 or the wider and lower American one, under
     the song's name and over the last line: 680 wide, it is this high. */
  const PAPER = [680, 790];

  /* The song set for paper, out of sight until something is printed: by the
     button, or by the browser's own Print while the page is open. */
  function toPaper() {
    if (kit.view !== 'song') return;
    const paper = h('div', { class: 'pn-paper' });
    const box = document.getElementById('pn-print');
    box.textContent = '';
    box.append(
      h('h1', { text: song.title }),
      h('p', {}, h('span', { text: song.own ? '' : song.by }), h('span', { text: `${tempo()} slag i minuten` })),
      paper,
      h('p', { class: 'pn-print-foot', text: 'Pianoskolan, kvotab.se/piano.html' }));
    D.sheet(paper, notesOf(song), {
      time: song.time || 4, letters: lettersOn(), parts: true, paper: PAPER,
      fingers: song.fingers ? S.pitch(song.fingers).midi : null, label: `Noterna till ${song.title}`,
    });
    document.documentElement.classList.add('pn-on-paper');
  }

  function leave() {
    halt();
    document.documentElement.classList.remove('pn-on-paper');
    document.getElementById('pn-print').textContent = '';
  }

  /* ── For piano.js ─────────────────────────────────────────────────────── */

  function init() {
    const id = x => document.getElementById(`pn-song-${x}`);
    el = {
      page: kit.dom.song, title: id('title'), by: id('by'), stars: id('stars'), sheet: id('sheet'), parts: id('parts'), paces: id('paces'),
      how: id('how'), letters: id('letters'), listen: id('listen'), edit: id('edit'), share: id('share'),
    };
    window.addEventListener('beforeprint', toPaper);
  }

  const actions = {
    'pn:songBack': () => kit.goHome(),
    'pn:songPart': (e, elem) => choose(elem.value),
    'pn:songPace': (e, elem) => { pace = elem.value; dress(); },
    'pn:songLetters': (e, elem) => { kit.change(s => { s.settings.songLetters = elem.checked; }); halt(); draw(sheet.top()); },
    'pn:songListen': listen,
    'pn:songPlay': play,
    'pn:songPrint': () => { toPaper(); window.print(); },
    'pn:songShare': () => kit.share.song(song.id),
  };

  return {
    init, open, render, follow, drill, halt, leave, actions,
    playing: () => !!stop,
    /* For the tests. */
    inspect: () => (song ? { id: song.id, part, pace, playing: !!stop, notes: chosen().map(n => n.i), lines: sheet ? sheet.lines() : [], hard: kit.hardOf(song) } : null),
  };
};

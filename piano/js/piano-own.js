/* ==========================================================================
   PIANO - THE PLAYER'S OWN SONGS

   The dialog where a melody is written in piano.html, in four ways that mix:
   typed as text, pressed on the keys in the dialog a note at a time, played
   on the piano a note at a time with the length chosen first, or played in
   to the beat, where the page works out the lengths. The text is the melody
   (piano-songs.js, THE NOTATION); the sheet under it shows what it says, a
   press on a note there moves the place in the text, and "Lyssna" plays it.

   What was written stays when the dialog is closed without saving, until the
   page is closed: the next time it goes on from there. A song that has been
   changed on another device in the meantime is kept as well, beside what is
   saved here; of one that has been taken away, what is written here is new.

   PN_OWN(kit) is made by piano.js; kit is what it hands out there.
   ========================================================================== */

const PN_OWN = kit => {
  'use strict';

  const S = PN_SONGS;
  const G = PN_GAME;
  const W = PN_WRITE;
  const D = PN_DRAW;
  const { h } = D;
  const $ = x => document.getElementById(`pn-own${x ? `-${x}` : ''}`);

  /* The keys that the page listens for: low C to high F. */
  const LOWEST = 48;
  const HIGHEST = 89;
  const LENGTHS = [
    [0.5, 'Åttondel'], [1, 'Fjärdedel'], [1.5, 'Punkterad fjärdedel'], [2, 'Halvnot'], [3, 'Punkterad halvnot'], [4, 'Helnot'],
  ];
  const TEMPOS = [70, 90, 110];
  const FIELDS = ['name', 'text', 'time', 'pickup', 'bpm'];
  const BLANK = { name: '', text: '', time: '4', pickup: '0', bpm: '90' };
  /* One key heard twice within this many milliseconds was struck once: its
     string swells as it rings. */
  const SAME = 350;
  /* Playing in stops by itself after this many bars of silence, or this many
     from the start with nothing played, or this many in all. */
  const QUIET = 2;
  const WAIT = 4;
  const MOST = 64;

  let id = null;             // the song being changed; null: a new one
  let from = null;           // and what it was when that was begun
  let style = 'h';           // how the notes are typed there: with H, or with B
  let at = 0;                // the place in the text where the next note goes in
  let beats = 1;             // its length
  let low = 60;              // the lowest key shown
  let keys = null;
  let sheet = null;
  let stop = null;           // stops what the page plays
  let piano = false;         // what is played on the piano is written down
  let last = { midi: null, t: 0 };
  let rec = null;            // playing in: { t0, beat, time, bpm, events, last, ids }
  const drafts = new Map();  // song (or null) -> { fields, from, style } as they were left

  /* ── The text ─────────────────────────────────────────────────────────── */

  /* The notation as it is typed in the chosen style: H and B, or B and Bb. */
  function typed(text) {
    if (style === 'b') return text;
    return text.split(/(\s+)/).map(t => (/^Bb/.test(t) ? `B${t.slice(2)}` : /^B/.test(t) ? `H${t.slice(1)}` : t)).join('');
  }

  const fields = () => Object.fromEntries(FIELDS.map(f => [f, $(f).value]));
  function setFields(v) { for (const f of FIELDS) $(f).value = v[f]; }

  function read() {
    const said = S.fromUser($('text').value, style);
    const time = Number($('time').value) === 3 ? 3 : 4;
    const pickup = Number($('pickup').value) || 0;
    const parsed = S.parse(said.text, { time, pickup });
    return {
      title: $('name').value.trim(), text: said.text, time, pickup, bpm: Number($('bpm').value) || 90, parsed,
      problems: [...said.problems, ...parsed.problems],
      outside: parsed.notes.filter(n => !n.rest && (n.midi < LOWEST || n.midi > HIGHEST)),
    };
  }

  const notesIn = text => S.parse(S.fromUser(text, style).text, {}).notes.length;

  /* Where in the text each note ends. */
  function ends(text) {
    const out = [];
    for (const m of text.matchAll(/\S+/g)) if (notesIn(m[0])) out.push(m.index + m[0].length);
    return out;
  }

  function say(text, state) {
    $('msg').textContent = text;
    $('msg').setAttribute('data-state', state || '');
  }

  /* What the text says, on the sheet and in words, and whether it can be
     saved. Returns read(). */
  function preview() {
    const r = read();
    const sounding = S.sounding(r.parsed.notes).length;
    const bars = Math.ceil((r.parsed.total - r.pickup) / r.time) + (r.pickup ? 1 : 0);
    let bad = false;
    if (r.problems.length) { say(`Förstår inte: ${r.problems.slice(0, 6).join(' ')}`, 'bad'); bad = true; }
    else if (r.outside.length) { say('En ton ligger utanför tangenterna som sidan lyssnar efter (låga C till höga F).', 'bad'); bad = true; }
    else if (sounding >= 2 && !r.title) say(`${sounding} toner, ${kit.many(bars, 'takt', 'takter')}. Ge låten ett namn för att spara den.`);
    else say(sounding ? `${kit.many(sounding, 'ton', 'toner')}, ${kit.many(bars, 'takt', 'takter')}.` : '');
    const host = $('staff');
    host.hidden = !r.parsed.notes.length;
    if (r.parsed.notes.length) {
      sheet = D.sheet(host, r.parsed.notes, { time: r.time, letters: true, label: 'Din melodi', onPick: i => { at = ends($('text').value)[i] || 0; point(); } });
      point();
    } else sheet = null;
    $('save').disabled = bad || sounding < 2 || !r.title;
    $('listen').disabled = !sounding;
    return r;
  }

  /* The note before the place in the text, marked on the sheet. */
  function point() {
    if (sheet && !stop) sheet.now(notesIn($('text').value.slice(0, at)) - 1);
  }

  /* Text changed by a button: the field shows it, and the cursor follows
     when the keyboard is in the field - it is not brought there, which on a
     phone would open the keyboard over the notes. */
  function put(r) {
    const t = $('text');
    t.value = r.text;
    at = r.at;
    if (document.activeElement === t) t.setSelectionRange(at, at);
    preview();
  }

  function write(note) {
    const r = read();
    put(W.insert($('text').value, at, typed(W.token(note, beats)), { style, time: r.time, pickup: r.pickup }));
  }

  /* ── Buttons and keys ─────────────────────────────────────────────────── */

  function drawLengths() {
    const host = $('lengths');
    host.textContent = '';
    for (const [b, name] of LENGTHS) {
      host.append(h('label', { class: 'pn-chip pn-chip-note', title: name },
        h('input', { type: 'radio', name: 'ownLength', value: b, checked: b === beats, 'aria-label': name, 'data-on-change': 'pn:ownLength' }),
        h('span', {}, D.lengthIcon(b))));
    }
  }

  /* An octave of keys on a phone, two where there is room: from a C, and at
     the top as far as the page listens. */
  function drawKeys() {
    const wide = $('keys').clientWidth > 460 ? 24 : 12;
    low = Math.max(LOWEST, Math.min(HIGHEST - wide, low));
    keys = D.keys($('keys'), low, low + wide, { named: true });
    $('down').disabled = low <= LOWEST;
    $('up').disabled = low + wide >= HIGHEST;
  }

  /* ── Heard ────────────────────────────────────────────────────────────── */

  /* A key played on the piano while the dialog is open. */
  function hear(ev) {
    if (!$().open || document.getElementById('pn-ask').open) return;
    if (keys) keys.light(ev.midi, 'is-down');
    if (rec) {
      rec.events.push({ midi: ev.midi, t: (ev.t - rec.t0) / 1000 });
      rec.last = ev.t;
      return;
    }
    if (!piano || (ev.again && ev.midi === last.midi && ev.t - last.t < SAME)) return;
    last = { midi: ev.midi, t: ev.t };
    write(S.fromMidi(ev.midi));
  }

  /* The page listens, or says why it does not. */
  async function listening() {
    if (!kit.listening) await kit.micStart();
    if (!kit.listening) say(document.getElementById('pn-micnote').textContent || 'Mikrofonen gick inte att starta.', 'bad');
    return kit.listening;
  }

  function setPiano(on) {
    piano = on;
    $('piano').setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  async function togglePiano() {
    halt();
    if (piano) { setPiano(false); preview(); return; }
    if (!await listening()) return;
    setPiano(true);
    say('Spela en ton i taget på pianot. Välj längden först.');
  }

  /* ── Heard to the beat ────────────────────────────────────────────────── */

  async function record() {
    if (rec) { recorded(); return; }
    halt();
    setPiano(false);
    if (!await listening()) return;
    if (!$().open) return;
    const r = read();
    const beat = 60000 / (r.bpm * kit.hurry);
    rec = { t0: performance.now() + r.time * beat + 600, beat, time: r.time, bpm: r.bpm * kit.hurry, events: [], last: 0, ids: [] };
    $('record').textContent = 'Klar';
    $('record').setAttribute('aria-pressed', 'true');
    for (const b of ['listen', 'piano']) $(b).disabled = true;
    onBeat(-r.time);
  }

  /* Beat k from the first of the first bar: heard, seen, and whether it is
     time to stop. */
  function onBeat(k) {
    const r = rec;
    const due = r.t0 + k * r.beat;
    r.ids = [
      kit.soundAt(due, delay => PN_SOUND.tick(((k % r.time) + r.time) % r.time === 0, delay)),
      kit.later(() => {
        const bar = k / r.time;
        const quiet = r.events.length ? performance.now() - r.last > QUIET * r.time * r.beat : bar >= WAIT;
        if (quiet || bar >= MOST) { recorded(); return; }
        say(k < 0 ? `Räkna in: ${k + r.time + 1}` : `Spela! ${kit.many(r.events.length, 'ton', 'toner')}`, 'rec');
        const b = $('record');
        b.classList.remove('is-beat');
        void b.getBoundingClientRect();
        b.classList.add('is-beat');
        onBeat(k + 1);
      }, due - performance.now()),
    ];
  }

  /* It is over: what was heard, written as notes. */
  function recorded() {
    const { events, bpm, time } = rec;
    halt();
    if (!events.length) { say('Hörde inga toner. Står skärmen nära pianot?', 'bad'); return; }
    const n = W.notate(events, { bpm, time });
    $('pickup').value = String(n.pickup);
    const text = typed(n.text);
    put({ text, at: text.length });
    say(`${kit.many(n.count, 'ton', 'toner')}. Lyssna, och ändra det som inte blev rätt.`);
  }

  function askRecord() {
    if (rec || !$('text').value.trim()) return record();
    kit.ask('Spela in på nytt?', 'Det du spelar ersätter melodin som står här nu.', 'Spela in', 'Behåll', record);
    return undefined;
  }

  /* ── Heard from the page ──────────────────────────────────────────────── */

  /* All that sounds, or listens for the beat, comes to rest. */
  function halt() {
    if (stop) stop();
    stop = null;
    if (rec) for (const x of rec.ids) clearTimeout(x);
    rec = null;
    $('listen').textContent = 'Lyssna';
    $('listen').disabled = !notesIn($('text').value);
    $('piano').disabled = false;
    $('record').textContent = 'Spela in i takt';
    $('record').setAttribute('aria-pressed', 'false');
    $('record').classList.remove('is-beat');
  }

  /* The page is put away: what was played in this far is written down. */
  function pause() {
    if (rec) recorded();
    else if (stop) { halt(); point(); }
  }

  function listen() {
    const on = !!stop;
    halt();
    if (on) { point(); return; }
    const r = preview();
    if (!sheet) return;
    $('listen').textContent = 'Stopp';
    stop = kit.playback(r.parsed.notes, r.bpm, i => sheet.now(i), () => { stop = null; halt(); point(); });
  }

  /* ── Opened, saved, taken away ────────────────────────────────────────── */

  const asFields = song => (song ? {
    name: song.title, text: typed(song.text), time: String(song.time), pickup: String(song.pickup), bpm: String(TEMPOS.includes(song.bpm) ? song.bpm : 90),
  } : BLANK);

  const isSame = (a, b) => ['title', 'text', 'time', 'pickup', 'bpm'].every(k => a[k] === b[k]);

  /* What was left unsaved: of this song, or for a new one what was left of a
     song that has gone. */
  function draftOf(song) {
    if (song) return drafts.get(song.id);
    const gone = drafts.has(null) ? null : [...drafts.keys()].find(k => !kit.store.own.some(s => s.id === k));
    if (gone) {
      drafts.set(null, drafts.get(gone));
      drafts.delete(gone);
    }
    return drafts.get(null);
  }

  function open(which) {
    const song = which ? kit.store.own.find(s => s.id === which) : null;
    if (!song && kit.store.own.length >= G.MOST_OWN) {
      kit.toast(`Det finns redan ${G.MOST_OWN} egna låtar. Ta bort någon för att få plats med en ny.`);
      return;
    }
    const draft = draftOf(song);
    id = song ? song.id : null;
    from = draft ? draft.from : song;
    style = draft ? draft.style : kit.style();
    setFields(draft ? draft.fields : asFields(song));
    at = $('text').value.length;
    $('delete').hidden = !song;
    $('text').setAttribute('placeholder', typed('E E E2 | E E E2 | E G C. D- | E4'));
    kit.openDialog('pn-own');
    setPiano(false);
    halt();
    drawLengths();
    drawKeys();
    preview();
    if (draft) say(`Här är det du inte hann spara.${song && !isSame(song, from) ? ' Någon har ändrat låten sedan dess. Sparar du finns båda kvar.' : ''}`);
  }

  function closed() {
    halt();
    const now = fields();
    const was = asFields(from);
    if (FIELDS.some(f => now[f] !== was[f]) && now.text.trim()) drafts.set(id, { fields: now, from, style });
    else drafts.delete(id);
  }

  function save() {
    const r = preview();
    if ($('save').disabled) return;
    const newId = `own-${Date.now().toString(36)}`;
    let theirs = null;       // what somebody else has made of the song meanwhile
    const song = { title: r.title.slice(0, 60), text: r.text, time: r.time, pickup: r.pickup, bpm: r.bpm, own: true };
    kit.change(s => {
      const old = s.own.find(x => x.id === id);
      song.id = old ? old.id : newId;
      if (old) s.own[s.own.indexOf(old)] = song;
      else s.own.push(song);
      theirs = old && !isSame(old, from) ? Object.assign({}, old, { id: newId, title: G.second(old.title) }) : null;
      if (theirs) s.own.push(theirs);
      G.award(s, { xmas: kit.xmasCount(s) }, kit.today());
    }, true);
    // The fields are the song's own now: closing leaves no draft.
    drafts.delete(id);
    id = song.id;
    from = song;
    setFields(asFields(song));
    $().close();
    kit.songPage.open(song.id);
    if (theirs) kit.toast('Någon hade ändrat låten under tiden. Båda finns kvar.', 'good');
  }

  function remove() {
    if (!id) return;
    kit.ask('Ta bort låten?', kit.everywhere().trim() || 'Den går inte att få tillbaka.', 'Ta bort', 'Behåll', () => {
      kit.change(s => {
        s.own = s.own.filter(x => x.id !== id);
        delete s.songs[id];
      }, true);
      setFields(BLANK);
      $().close();
      kit.goHome();
    });
  }

  function init() {
    $().addEventListener('close', closed);
    // A key goes down at the touch, not when the finger lifts.
    $('keys').addEventListener('pointerdown', e => {
      const k = e.target.closest ? e.target.closest('.pn-key') : null;
      if (!k) return;
      e.preventDefault();
      const midi = Number(k.getAttribute('data-midi'));
      kit.sound(midi, { dur: 0.42 });
      keys.light(midi, 'is-down');
      if (!rec && !stop) write(S.fromMidi(midi));
    });
    window.addEventListener('resize', () => { if ($().open) drawKeys(); });
  }

  const here = (e, elem) => { at = elem.selectionStart; };
  const actions = {
    'pn:own': (e, elem) => open(elem.getAttribute('data-song')),
    'pn:ownText': (e, elem) => { halt(); here(e, elem); preview(); },
    'pn:ownAt': (e, elem) => { here(e, elem); point(); },
    'pn:ownEdit': () => { halt(); preview(); },
    'pn:ownLength': (e, elem) => { beats = Number(elem.value); },
    'pn:ownRest': () => { halt(); write(null); },
    'pn:ownErase': () => { halt(); put(W.remove($('text').value, at)); },
    'pn:ownDown': () => { low = 12 * Math.ceil(low / 12) - 12; drawKeys(); },
    'pn:ownUp': () => { low = 12 * Math.floor(low / 12) + 12; drawKeys(); },
    'pn:ownListen': listen,
    'pn:ownPiano': togglePiano,
    'pn:ownRecord': askRecord,
    'pn:ownSave': save,
    'pn:ownDelete': remove,
  };

  return {
    init, open, hear, pause, actions,
    /* For the tests. */
    inspect: () => ({
      open: $().open, id, at, beats, piano, playing: !!stop,
      rec: rec && { t0: rec.t0, beat: rec.beat, count: rec.events.length }, drafts: drafts.size,
    }),
  };
};

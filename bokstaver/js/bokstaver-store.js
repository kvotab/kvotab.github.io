/* ==========================================================================
   BOKSTÄVER: WHAT IS REMEMBERED

   One or more writers (children in the same family share an iPad), and for
   each of them every letter: how it was written before anything was taught,
   how well its way sits by now, when it should come back, and the finest one
   the child has made so far.

   A letter that sits comes back after 1, 2, 4, 8, 16 and 32 days. One that
   goes wrong comes back the next day. That is all there is to it: movements
   are learned by coming back to them, a little and often.

   Everything is kept in one place in the browser's own storage, and can be
   saved to a file, since a browser may clean up after itself.

   Pure but for load() and save(), which are given the storage to use.
   Node runs it in tests/test-store.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const GL = node ? require('./bokstaver-glyphs.js') : root.BK_GLYPHS;

  const KEY = 'bokstaver.v1', KIND = 'bokstaver-framsteg';
  const WAIT = [0, 1, 2, 4, 8, 16, 32];       // days until a letter comes back, by how well it sits
  const SITS = 3;                             // from here on a letter counts as learned

  /** Days since 1970 where the clock on the wall is: a day begins at midnight here, not in Greenwich. */
  const dayOf = (d = new Date()) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
  const dateOf = day => new Date(day * 86400000).toISOString().slice(0, 10);

  // ── Ink, small enough to keep ────────────────────────────────────────────

  /*
    Strokes in the letters' units as whole numbers: x, y, the time since the
    point before in hundredths of a second, and how hard the pen was pressed,
    0 to 9. Points that lie on the line between their neighbours are left out.
  */
  function pack(strokes) {
    return strokes.filter(r => r.length).map(run => {
      const keep = thin(run, 0.9), out = [];
      let was = strokes[0][0].t || 0;
      if (run !== strokes[0]) was = run[0].t || 0;
      for (const q of keep) {
        const t = q.t === undefined ? was + 10 : q.t;
        out.push(Math.round(q.x), Math.round(q.y), Math.max(0, Math.min(999, Math.round((t - was) / 10))), Math.max(0, Math.min(9, Math.round((q.p === undefined ? 0.5 : q.p) * 9))));
        was = t;
      }
      return out;
    });
  }
  function unpack(rows) {
    let clock = 0;
    return (rows || []).map(row => {
      const out = [];
      for (let i = 0; i + 3 < row.length; i += 4) { clock += row[i + 2] * 10; out.push({ x: row[i], y: row[i + 1], t: clock, p: row[i + 3] / 9 }); }
      clock += 180;
      return out;
    });
  }
  /** Ramer, Douglas and Peucker's way of leaving out what a line does not need. */
  function thin(run, by) {
    if (run.length < 3) return run.slice();
    const keep = new Uint8Array(run.length), todo = [[0, run.length - 1]];
    keep[0] = keep[run.length - 1] = 1;
    while (todo.length) {
      const [a, b] = todo.pop(), p = run[a], q = run[b], dx = q.x - p.x, dy = q.y - p.y, m = Math.hypot(dx, dy);
      let far = 0, at = -1;
      for (let i = a + 1; i < b; i++) {
        const d = m > 1e-9 ? Math.abs((run[i].x - p.x) * dy - (run[i].y - p.y) * dx) / m : Math.hypot(run[i].x - p.x, run[i].y - p.y);
        // A long way without a point says nothing of the pace: one is kept now and then.
        if (d > far) { far = d; at = i; }
      }
      if (far > by) { keep[at] = 1; todo.push([a, at], [at, b]); }
    }
    return run.filter((q, i) => keep[i]);
  }

  // ── A writer ─────────────────────────────────────────────────────────────

  const letter = () => ({ level: 0, due: 0, last: 0, good: 0, bad: 0 });

  function writer(who, opt = {}) {
    return {
      id: opt.id || 'w' + Math.random().toString(36).slice(2, 9),
      who: String(who || '').trim().slice(0, 24) || 'Skrivare',
      left: !!opt.left, slant: !!opt.slant, hook: !!opt.hook, size: 'mellan', sets: ['small'],
      ink: 'bla', letters: {}, checked: 0, days: [], words: 0, runs: [], own: [],
    };
  }
  const styleOf = w => ({ slant: w.slant ? 0.09 : 0, hook: !!w.hook });
  const get = (w, ch) => w.letters[ch] || (w.letters[ch] = letter());
  const peek = (w, ch) => w.letters[ch] || letter();

  /** A day with the pen in hand. */
  function practised(w, day) { if (w.days[w.days.length - 1] !== day) { w.days.push(day); if (w.days.length > 400) w.days.shift(); } }

  /*
    A round with a letter: `right` of `all` were written the right way, without
    a model to look at. All but one or better moves it on, most of them keeps
    it where it is, and less than that takes it back.
  */
  function mark(w, ch, right, all, day) {
    const s = get(w, ch);
    s.good += right; s.bad += all - right; s.last = day;
    if (right >= all - (all > 4 ? 1 : 0)) {
      // Twice on the same day is not twice as well learned.
      if (s.due <= day || s.level === 0) s.level = Math.min(WAIT.length - 1, s.level + 1);
      s.due = day + WAIT[Math.max(1, s.level)];
    } else if (right * 2 >= all) { s.level = Math.max(1, s.level); s.due = day + 1; } else { s.level = Math.min(s.level, 1); s.due = day + 1; }
    practised(w, day);
    return s;
  }
  /** A letter that went another way in the middle of a word: it was not as well learned as it seemed. */
  function slip(w, ch, day) {
    const s = get(w, ch);
    s.bad++;
    if (s.level > 1) { s.level--; s.due = Math.min(s.due, day + 1); }
  }

  /*
    The first look at how somebody writes: { ch: { ink, way, kind } }. What
    already goes the right way is taken as half learned and comes back in a
    few days; the rest is to be learned.
  */
  function checked(w, found, day) {
    for (const [ch, f] of Object.entries(found)) {
      const s = get(w, ch);
      if (!s.before) s.before = { ink: pack(f.ink), way: f.way, kind: f.kind || '', day };
      else s.after = { ink: pack(f.ink), way: f.way, kind: f.kind || '', day };
      if (s.level === 0 && (f.way === 'right' || f.way === 'almost')) { s.level = 2; s.due = day + 2 + (ch.charCodeAt(0) % 4); s.last = day; }
      // Known before, and now another way: it is not learned any more.
      if (s.level > 1 && f.way === 'other') { s.level = 1; s.due = day; }
    }
    if (!w.checked) w.checked = day;
    practised(w, day);
  }

  /** A minute against the clock: how many went the right way. Says whether it is the best so far. */
  function ran(w, n, day) {
    const best = Math.max(0, ...w.runs.map(r => r[1]));
    w.runs.push([day, n]); if (w.runs.length > 60) w.runs.shift();
    practised(w, day);
    return n > best;
  }

  /** The finest one so far, in ink. */
  function keepBest(w, ch, ink, stars, day) { get(w, ch).best = { ink: pack(ink), stars, day }; }

  // ── What to do today ─────────────────────────────────────────────────────

  // How common the letters are in Swedish, most common first: what is learned first is what is used most.
  const COMMON = 'eantrsildomkgväfhupåöbcyjxwzq';
  const often = ch => { const i = COMMON.indexOf(ch.toLowerCase()); return i < 0 ? 30 : i; };

  /** The letters of the sets this writer practises, family by family. */
  const taught = w => GL.FAMILIES.filter(f => w.sets.includes(f.set)).flatMap(f => f.chars);

  /*
    The day's practice: the letters that are due (the longest overdue first),
    and one or two new ones. New ones are taken from one family at a time, and
    those that were written another way before the rest.

    With much to come back to there is less that is new; on a first day there
    are two.
  */
  function plan(w, day, opt = {}) {
    const all = taught(w), review = all.filter(ch => { const s = peek(w, ch); return s.level > 0 && s.due <= day; });
    review.sort((a, b) => peek(w, a).due - peek(w, b).due || peek(w, a).level - peek(w, b).level || often(a) - often(b));
    const most = opt.review || 5, back = review.slice(0, most);
    const isNew = all.filter(ch => peek(w, ch).level === 0), wrong = isNew.filter(ch => { const b = peek(w, ch).before; return b && (b.way === 'other' || b.way === 'none'); });
    const pool = wrong.length ? wrong : isNew, fresh = [];
    if (pool.length) {
      const fam = GL.FAMILIES.find(f => w.sets.includes(f.set) && f.chars.some(ch => pool.includes(ch)));
      const own = fam.chars.filter(ch => pool.includes(ch));
      fresh.push(...own.slice(0, back.length >= 4 ? 1 : 2));
    }
    return { review: back, fresh, waiting: Math.max(0, review.length - back.length), left: isNew.length };
  }

  /** How far a set has come: { all, learned, begun }. */
  function progress(w, set) {
    const all = GL.SETS[set], s = all.map(ch => peek(w, ch).level);
    return { all: all.length, learned: s.filter(v => v >= SITS).length, begun: s.filter(v => v > 0 && v < SITS).length };
  }
  /** The letters somebody has begun with, for games and words. */
  const known = w => Object.keys(w.letters).filter(ch => w.letters[ch].level > 0);

  // ── Inks to win ──────────────────────────────────────────────────────────

  /*
    New colours for the pen, one for every few days of practice, or for
    letters that sit. Nothing that was won is ever lost.
  */
  const INKS = [
    { id: 'bla', name: 'Skolblå', day: ['#1f5fd0'], dark: ['#7fb0ff'] },
    { id: 'grafit', name: 'Grafit', day: ['#3d4450'], dark: ['#d5dbe3'] },
    { id: 'gron', name: 'Granskog', day: ['#0e7a4b'], dark: ['#5fd39b'], days: 2 },
    { id: 'korall', name: 'Korall', day: ['#d6453d'], dark: ['#ff9287'], days: 3 },
    { id: 'lila', name: 'Åskmoln', day: ['#6a3fc4'], dark: ['#b89bff'], days: 5 },
    { id: 'hav', name: 'Djuphav', day: ['#0b6f8f', '#1fa3a8'], dark: ['#4fc7e6', '#7fe8d8'], learned: 5 },
    { id: 'glod', name: 'Glöd', day: ['#c62f1a', '#ee8a12'], dark: ['#ff7a5c', '#ffc05a'], days: 8 },
    { id: 'norr', name: 'Norrsken', day: ['#12805c', '#3454c9', '#8a3fc4'], dark: ['#63e6b0', '#7fa3ff', '#c79bff'], learned: 12 },
    { id: 'guld', name: 'Guld', day: ['#8a6100', '#c99a1c'], dark: ['#f0c14b', '#ffe59a'], days: 14 },
    { id: 'neon', name: 'Neon', day: ['#c4128f', '#1b6bff'], dark: ['#ff5fd0', '#5fd0ff'], learned: 20 },
    { id: 'regn', name: 'Regnbåge', day: ['#d6362f', '#c98a00', '#148a4e', '#1f5fd0', '#8a35c0'], dark: ['#ff8078', '#ffd35c', '#6fe0a0', '#80b2ff', '#d09bff'], days: 21 },
    { id: 'mastare', name: 'Mästarbläck', day: ['#101418', '#8a6100', '#101418'], dark: ['#ffffff', '#f0c14b', '#ffffff'], learned: 29 },
  ];
  const learnedAll = w => Object.values(w.letters).filter(s => s.level >= SITS).length;
  const won = (w, ink) => (!ink.days || w.days.length >= ink.days) && (!ink.learned || learnedAll(w) >= ink.learned);
  const inks = w => INKS.map(i => ({ ...i, open: won(w, i), need: i.days ? `${i.days} dagar med pennan` : i.learned ? `${i.learned} bokstäver som sitter` : '' }));

  // ── Kept, saved, read ────────────────────────────────────────────────────

  const fresh = () => ({ v: 1, writers: [], now: null });

  const num = (v, lo, hi, or) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : or);
  const rows = v => (Array.isArray(v) ? v.filter(r => Array.isArray(r) && r.length >= 4 && r.length % 4 === 0 && r.length < 4000 && r.every(Number.isFinite)).slice(0, 12) : []);
  const inkOf = v => { if (!v || typeof v !== 'object') return undefined; const ink = rows(v.ink); return ink.length ? { ink, day: num(v.day, 0, 1e6, 0), ...(typeof v.way === 'string' ? { way: v.way.slice(0, 8), kind: String(v.kind || '').slice(0, 8) } : {}), ...(Number.isFinite(v.stars) ? { stars: num(v.stars, 1, 3, 1) } : {}) } : undefined; };

  /** Whatever was kept or read from a file, made into something the page can trust. */
  function sound(raw) {
    const out = fresh();
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.writers)) return out;
    for (const r of raw.writers.slice(0, 12)) {
      if (!r || typeof r !== 'object') continue;
      const w = writer(typeof r.who === 'string' ? r.who : '', { id: typeof r.id === 'string' && /^[\w-]{1,20}$/.test(r.id) ? r.id : undefined, left: r.left === true, slant: r.slant === true, hook: r.hook === true });
      if (['stor', 'mellan', 'liten'].includes(r.size)) w.size = r.size;
      const sets = Array.isArray(r.sets) ? ['small', 'big', 'figure'].filter(s => r.sets.includes(s)) : [];
      if (sets.length) w.sets = sets;
      if (INKS.some(i => i.id === r.ink)) w.ink = r.ink;
      w.checked = num(r.checked, 0, 1e6, 0);
      w.words = num(r.words, 0, 1e9, 0);
      w.days = Array.isArray(r.days) ? [...new Set(r.days.filter(d => Number.isInteger(d) && d > 0 && d < 1e6))].sort((a, b) => a - b).slice(-400) : [];
      w.own = Array.isArray(r.own) ? r.own.filter(t => typeof t === 'string').map(t => t.slice(0, 60)).slice(0, 40) : [];
      w.runs = Array.isArray(r.runs) ? r.runs.filter(q => Array.isArray(q) && q.length === 2 && q.every(v => Number.isInteger(v) && v >= 0 && v < 1e6)).slice(-60) : [];
      for (const [ch, s] of Object.entries(r.letters && typeof r.letters === 'object' ? r.letters : {})) {
        if (!GL.has(ch) || !GL.setOf(ch) || !s || typeof s !== 'object') continue;
        const t = { level: Math.round(num(s.level, 0, WAIT.length - 1, 0)), due: num(s.due, 0, 1e6, 0), last: num(s.last, 0, 1e6, 0), good: num(s.good, 0, 1e9, 0), bad: num(s.bad, 0, 1e9, 0) };
        for (const k of ['before', 'after', 'best']) { const i = inkOf(s[k]); if (i) t[k] = i; }
        w.letters[ch] = t;
      }
      out.writers.push(w);
    }
    out.now = out.writers.some(w => w.id === raw.now) ? raw.now : out.writers.length ? out.writers[0].id : null;
    return out;
  }

  function load(storage) {
    try { const t = storage.getItem(KEY); return t ? sound(JSON.parse(t)) : fresh(); } catch (e) { return fresh(); }
  }
  /** False when the browser will not keep it: a private window, or no room. */
  function save(storage, all) {
    try { storage.setItem(KEY, JSON.stringify(all)); return true; } catch (e) { return false; }
  }

  const toFile = all => JSON.stringify({ kind: KIND, ...all }, null, 0);
  /** What a file holds, or an explanation of why it cannot be used. */
  function fromFile(text) {
    let raw;
    try { raw = JSON.parse(text); } catch (e) { return { error: 'Filen går inte att läsa. Välj en fil som du har sparat från den här sidan.' }; }
    if (!raw || raw.kind !== KIND) return { error: 'Det är ingen fil med framsteg från Bokstäver.' };
    const got = sound(raw);
    return got.writers.length ? { all: got } : { error: 'Filen innehåller inga skrivare.' };
  }
  /*
    What was read from a file, put together with what is here: a writer who is
    in both places is taken from where most days have been practised.
  */
  function merge(here, read) {
    const out = sound(JSON.parse(JSON.stringify(here)));
    for (const w of read.writers) {
      const at = out.writers.findIndex(o => o.id === w.id);
      if (at < 0) out.writers.push(w); else if (w.days.length >= out.writers[at].days.length) out.writers[at] = w;
    }
    if (!out.writers.some(w => w.id === out.now)) out.now = out.writers.length ? out.writers[0].id : null;
    return out;
  }

  const api = {
    KEY, WAIT, SITS, INKS, dayOf, dateOf, pack, unpack, thin, writer, styleOf, get, peek, practised, mark, slip, checked, ran, keepBest,
    taught, plan, progress, known, inks, learnedAll, fresh, sound, load, save, toFile, fromFile, merge, often,
  };
  if (node) module.exports = api;
  root.BK_STORE = api;
})(typeof window !== 'undefined' ? window : globalThis);

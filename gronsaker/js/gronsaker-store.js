/* ==========================================================================
   GRÖNSAKSLANDET: WHAT IS REMEMBERED

   The family, and for each day and each of them the vegetables they ate, in
   the order they were noted. Besides that the family's own vegetables and
   dishes, what was in each dish the last time, what each thinks of a
   vegetable, the week's bingo cards, what is left out of the game and a few
   choices. Everything the page shows of results is worked out from the days
   (gronsaker-game.js), so that what is taken back is taken back everywhere.

   It lies in one place in the browser's own storage. A browser may clean up
   after itself, so all of it can be saved to a file and read again.

   What belongs to the family: family, days, own, dishes, dished (what was in
   each dish the last time), cards, wish, taste, off (what is never proposed,
   for somebody may be allergic to it: fruit, berries, nuts or seeds as a whole,
   as in GR_VEG.WHOLE, and single sorts, all of them by their ids) and per, which
   is there when their goals are for a week and not for a day.
   What belongs to this phone or computer alone: here (who is ticked), calls
   (who is meant by "jag" and "barnen" in what is written on it), set (sound,
   faces, and who: whom a press is for to begin with, if not for everybody),
   seen (which hints and surprises it has shown) and saved (when a file was
   last made). Nothing depends on the order of the family or of what somebody
   ate in a day; it is only the order they are shown in. What the first is
   and what the second is gronsaker-family.js goes by, which shares the garden
   between a family's phones.

   There can be a mark, a short text that is not the page's own: whoever keeps
   the same family on several devices knows this store again by it. It stays as
   long as the store does, also when everything is emptied on purpose, and is
   never in a file.

   A day ends at four in the morning, not at midnight: what is noted at half
   past twelve was eaten the day before.

   Pure but for load() and save(), which are given the storage to use.
   Node runs it in tests/test-store.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const V = node ? require('./gronsaker-veg.js') : root.GR_VEG;
  const T = node ? require('./gronsaker-text.js') : root.GR_TEXT;

  const KEY = 'gronsaker.v1', KIND = 'gronsakslandet';
  const TURN = 4;                      // the hour when a new day begins
  // How many there can be, and how many a store or a file may bring: what two phones have can be laid together, whoever is in
  // two gardens that become one too. days: eleven years; sorts: in a list of them, of which the page has some hundred.
  const MOST = { family: 10, own: 60, dishes: 30, day: 400 }, HOLDS = { family: 40, own: 300, dishes: 150, dished: 200, sorts: 600, calls: 80, cards: 1000, days: 4000 };
  const GOAL = { least: 1, most: 15, usual: 5 }, WEEK = { least: 1, most: 60, fine: 10, step: 5, times: 3 };

  // ── Days ─────────────────────────────────────────────────────────────────

  const two = n => String(n).padStart(2, '0');
  /** A day as it is kept: 2026-12-25, where the clock on the wall is. */
  const keyOf = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  /** Noon of a day, so that no summer time can make it another. */
  const dateOf = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const today = (now = new Date()) => keyOf(new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() - TURN, now.getMinutes()));
  const plus = (key, n) => { const d = dateOf(key); d.setDate(d.getDate() + n); return keyOf(d); };
  const isDay = key => typeof key === 'string' && /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(key) && keyOf(dateOf(key)) === key;
  /** Monday first, as in Sweden. */
  const weekday = key => (dateOf(key).getDay() + 6) % 7;
  const monday = key => plus(key, -weekday(key));
  /** Easter Sunday of a year: the first Sunday after the full moon that comes on or after the 21st of March, by the church's reckoning. */
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
    return `${y}-${two(Math.floor(n / 31))}-${two(n % 31 + 1)}`;
  }
  const MAYBE = 14;                    // days: so lately it was, if "12.10" is a date and not ten past twelve
  /**
   * The day that is spoken of, as read() of gronsaker-text.js gives it:
   *   { back: 1 }                     yesterday
   *   { weekday: 0 }                  the last Monday, today if it is one unless
   *                                   past says that it is not; week: 1, the one
   *                                   in the week before this
   *   { date: 23, month: 12 }         the last time it was the 23rd of December;
   *                                   without a month the last time it was the 23rd,
   *                                   with a year that one and no other
   *   { weekday: 4, date: 19, month: 6 }   the first Friday from the 19th of June on
   *   { easter: -2 }                  two days before Easter Sunday
   * with plus: so many days later; or: this other one if that was later; and
   * maybe: only if it was lately, for it may be no day at all. null when there has
   * been no such day.
   */
  function meant(d, now = today()) {
    if (d.or) { const { or, ...one } = d; return [meant(one, now), meant(or, now)].filter(Boolean).sort().pop() || null; }
    const by = d.plus || 0, past = key => (key && plus(key, by) <= now ? plus(key, by) : null);
    if (d.back !== undefined) return past(plus(now, -d.back));
    if (d.date === undefined && d.easter === undefined) return past(d.week ? plus(monday(now), d.weekday - 7 * d.week) : plus(now, -((weekday(now) - d.weekday + 7) % 7 || (d.past ? 7 : 0))));
    const [y, m] = now.split('-').map(Number), day = (year, month) => {
      if (d.easter !== undefined) return plus(easter(year), d.easter);
      const key = `${year}-${two(month)}-${two(d.date)}`;
      return !isDay(key) ? null : d.weekday === undefined ? key : plus(key, (d.weekday - weekday(key) + 7) % 7);
    };
    if (d.year) return past(day(d.year, d.month));
    for (let n = 0; n < (d.month || d.easter !== undefined ? 9 : 12); n++) {
      const key = past(d.month || d.easter !== undefined ? day(y - n, d.month) : day(y - (n >= m ? 1 : 0), (m - n + 11) % 12 + 1));
      if (key) return d.maybe && key <= plus(now, -MAYBE) ? null : key;
    }
    return null;
  }
  /** The week a day is in: { key: '2026-W52', year, week, days: seven days from Monday }. */
  function week(key) {
    const first = monday(key), thu = dateOf(plus(first, 3)), year = thu.getFullYear();
    const n = 1 + Math.round((thu - dateOf(plus(monday(`${year}-01-04`), 3))) / 604800000);
    return { key: `${year}-W${two(n)}`, year, week: n, days: Array.from({ length: 7 }, (_, i) => plus(first, i)) };
  }
  /** The month a day is in, by the calendar: { key: '2026-12', year, month: 1 to 12, days }. */
  function month(key) {
    const [year, n] = key.split('-').map(Number), at = `${key.slice(0, 7)}-`;
    return { key: key.slice(0, 7), year, month: n, days: Array.from({ length: new Date(year, n, 0).getDate() }, (_, i) => at + two(i + 1)) };
  }

  // ── The family ───────────────────────────────────────────────────────────

  let made = 0;
  const pair = n => (n % 1296).toString(36).padStart(2, '0');
  const newId = (kind, now = Date.now()) => kind + now.toString(36) + pair(made++) + pair(Math.floor(Math.random() * 1296));
  /** Was a sort or a dish made by a family, by its id? One that is not known and was not is a later page's. (The clock's eight letters begin with k to z until 2059.) */
  const isMade = id => /^[er][k-z][a-z0-9]{11}$/.test(id);

  const tidy = (s, most) => String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most).trim();

  const fresh = () => ({ v: 1, family: [], days: {}, own: [], dishes: [], dished: {}, here: [], calls: {}, cards: {}, wish: [], taste: {}, off: [], set: { sound: false, faces: true }, seen: [], saved: '' });

  /** Everything gone, on purpose. */
  const emptied = all => (all.mark ? { ...fresh(), mark: all.mark } : fresh());

  const member = (name, animal, goal = GOAL.usual) => ({ id: newId('m'), name: tidy(name, 20), animal, goal });

  /** All of them ticked is the same as nobody. */
  const some = (all, ids) => (all.family.every(m => ids.includes(m.id)) ? [] : ids);
  /** Those who are ticked, in the family's order; nobody ticked is everybody. */
  function here(all) {
    const on = all.family.filter(m => all.here.includes(m.id)).map(m => m.id);
    return on.length ? on : all.family.map(m => m.id);
  }

  // ── What each of them wants to reach ─────────────────────────────────────

  /*
    So many sorts in a day (goal) or, if the family would rather have it so (per),
    so many different ones in a week, from Monday to Sunday (week). Both numbers
    are kept, for whoever goes back to the other. Before anybody has said how many
    it is to be in a week, it is what one gets who reaches the goal of a day three
    times without eating the same. A goal for a week is set one by one as far as
    ten, and then by fives.
  */
  const weekly = all => all.per === 'week';
  const within = (n, { least, most }) => Math.max(least, Math.min(most, n));
  const even = n => (n <= WEEK.fine ? n : Math.round(n / WEEK.step) * WEEK.step);
  const goal = (all, m) => (weekly(all) ? m.week || even(m.goal * WEEK.times) : m.goal);
  /** One step up or down, by 1 or -1. */
  function aim(all, m, by) {
    if (!weekly(all)) { m.goal = within(m.goal + by, GOAL); return; }
    const n = goal(all, m), s = WEEK.step;
    m.week = within((by > 0 ? n < WEEK.fine : n <= WEEK.fine) ? n + by : by > 0 ? (Math.floor(n / s) + 1) * s : (Math.ceil(n / s) - 1) * s, WEEK);
  }

  // ── What was eaten ───────────────────────────────────────────────────────

  const eaten = (all, day, who) => (all.days[day] && all.days[day][who]) || [];
  const has = (all, day, who, id) => eaten(all, day, who).includes(id);
  /** Notes that somebody ate something that day, or takes it back. True if that changed anything. */
  function put(all, day, who, id, on = true) {
    const list = eaten(all, day, who);
    if (on === list.includes(id)) return false;
    if (on) {
      if (list.length >= MOST.day) return false;
      (all.days[day] || (all.days[day] = {}))[who] = [...list, id];
      use(all, id);
    } else {
      const rest = list.filter(x => x !== id);
      if (rest.length) all.days[day][who] = rest;
      else {
        delete all.days[day][who];
        if (!Object.keys(all.days[day]).length) delete all.days[day];
      }
    }
    return true;
  }

  function drop(all, who) {
    all.family = all.family.filter(m => m.id !== who);
    all.here = some(all, all.here.filter(id => id !== who));
    if (all.set.who === who) delete all.set.who;
    delete all.taste[who];
    for (const [w, ids] of Object.entries(all.calls)) { const left = ids.filter(id => id !== who); if (left.length) all.calls[w] = left; else delete all.calls[w]; }
    for (const day of Object.keys(all.days)) { delete all.days[day][who]; if (!Object.keys(all.days[day]).length) delete all.days[day]; }
  }

  /** Who is meant by a word from now on; nobody, when it is to be asked again. The oldest go when they are too many. */
  function call(all, word, who) {
    delete all.calls[word];
    if (!who.length) return;
    for (const w of Object.keys(all.calls).slice(0, Math.max(0, Object.keys(all.calls).length - HOLDS.calls + 1))) delete all.calls[w];
    all.calls[word] = who.slice();
  }

  // ── One's own vegetables ─────────────────────────────────────────────────

  const isKind = id => V.KINDS.some(k => k.id === id);
  const own = (name, colour, kind = V.KINDS[0].id) => ({ id: newId('e'), name: tidy(name, 24), colour, kind });
  /**
   * One of their own has been noted. That is counted, so that it is not the same as before to a phone where
   * somebody takes the sort away at that moment: then it stays, with what was noted (gronsaker-family.js).
   */
  function use(all, id) { const o = all.own.length ? all.own.find(x => x.id === id) : null; if (o) o.n = (o.n || 0) + 1; }
  /** A vegetable by its id, the page's or the family's; null for one that is not known. */
  function veg(all, id) {
    if (V.BY[id]) return V.BY[id];
    const o = all.own.find(x => x.id === id);
    return o ? { id: o.id, name: o.name, shown: o.name, colour: o.colour, group: 'egna', kind: o.kind, easy: 2, own: true, words: [] } : null;
  }
  /**
   * Is it proposed? What is left out can still be written and is counted when it
   * was eaten: it only never comes up by itself. One's own that are nuts or seeds
   * go with the nuts, since nothing says which of the two they are.
   */
  const isOn = (all, v) => !!v && ![v.id, v.kind, 'g' + (v.own ? v.kind : v.group)].some(id => all.off.includes(id));

  /** What was in a dish the last time: that is what it begins with the next. What is noted of it twice on a day, for different people, is laid together. */
  function dished(all, dish, day, ids) {
    const was = all.dished[dish];
    all.dished[dish] = { day, veg: (was && was.day === day ? [...new Set([...was.veg, ...ids])] : ids.slice()).slice(0, 30) };
  }

  // ── Kept, saved, read ────────────────────────────────────────────────────

  /** ("constructor" is a word that every object answers to.) */
  const isId = id => typeof id === 'string' && /^[a-z][a-z0-9]{1,23}$/.test(id) && !(id in Object.prototype);
  const only = (list, ok, most) => (Array.isArray(list) ? [...new Set(list.filter(ok))].slice(0, most) : []);
  /** The page's own sort of that name, if it has one. */
  const paged = name => page.get(T.fold(tidy(name, 24)));
  const page = T.dictionary([]);

  /**
   * Whatever was kept or read from a file, made into something the page can
   * trust. A vegetable whose name is not known here stays where it is: it may
   * have been noted with a later version of the page than the one that a phone
   * without a connection has.
   */
  function sound(raw, animals = null) {
    const out = fresh();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    const taken = new Set();
    for (const r of Array.isArray(raw.family) ? raw.family : []) {
      if (!r || typeof r !== 'object' || !isId(r.id) || taken.has(r.id) || out.family.length >= HOLDS.family) continue;
      const name = tidy(typeof r.name === 'string' ? r.name : '', 20);
      if (!name) continue;
      taken.add(r.id);
      out.family.push({ id: r.id, name, animal: isId(r.animal) && (!animals || animals.includes(r.animal)) ? r.animal : (animals ? animals[out.family.length % animals.length] : 'kanin'), goal: Number.isInteger(r.goal) ? within(r.goal, GOAL) : GOAL.usual, ...(Number.isInteger(r.week) ? { week: within(r.week, WEEK) } : {}) });
    }
    // One of their own that the page has come to know since is the page's from now on: one apple is not two sorts.
    const is = new Map();
    for (const r of Array.isArray(raw.own) ? raw.own : []) {
      if (!r || typeof r !== 'object' || !isId(r.id) || V.BY[r.id] || out.own.some(o => o.id === r.id) || out.own.length >= HOLDS.own) continue;
      const name = tidy(typeof r.name === 'string' ? r.name : '', 24), at = paged(name);
      if (at) is.set(r.id, at);
      else if (name) out.own.push({ id: r.id, name, colour: V.COLOURS.some(c => c.id === r.colour) ? r.colour : 'gron', kind: isKind(r.kind) ? r.kind : T.kindOf(name) || V.KINDS[0].id, ...(Number.isSafeInteger(r.n) && r.n > 0 ? { n: r.n } : {}) });
    }
    const sorts = (list, most) => only(Array.isArray(list) ? list.map(id => is.get(id) || id) : null, isId, most);
    if (raw.days && typeof raw.days === 'object' && !Array.isArray(raw.days)) for (const day of Object.keys(raw.days).filter(isDay).sort().slice(-HOLDS.days)) {
      const d = raw.days[day], keep = {};
      if (!d || typeof d !== 'object') continue;
      for (const m of out.family) { const list = sorts(Object.hasOwn(d, m.id) ? d[m.id] : null, MOST.day); if (list.length) keep[m.id] = list; }
      if (Object.keys(keep).length) out.days[day] = keep;
    }
    for (const r of Array.isArray(raw.dishes) ? raw.dishes : []) {
      if (!r || typeof r !== 'object' || !isId(r.id) || out.dishes.some(d => d.id === r.id) || out.dishes.length >= HOLDS.dishes) continue;
      const name = tidy(typeof r.name === 'string' ? r.name : '', 24), list = sorts(r.veg, 30);
      if (name && list.length) out.dishes.push({ id: r.id, name, veg: list });
    }
    if (raw.dished && typeof raw.dished === 'object') for (const d of Object.keys(raw.dished).filter(isId).slice(0, HOLDS.dished)) {
      const r = raw.dished[d], list = r && typeof r === 'object' ? sorts(r.veg, 30) : [];
      if (list.length && isDay(r.day)) out.dished[d] = { day: r.day, veg: list };
    }
    out.here = some(out, only(raw.here, id => taken.has(id), HOLDS.family));
    if (raw.calls && typeof raw.calls === 'object') for (const w of Object.keys(raw.calls).filter(w => /^[\p{L}\p{N}]{1,30}$/u.test(w)).slice(0, HOLDS.calls)) {
      const who = only(raw.calls[w], id => taken.has(id), HOLDS.family);
      if (who.length) out.calls[w] = who;
    }
    out.wish = sorts(raw.wish, HOLDS.sorts);
    // Vegetables as a whole are always in the game. (Nuts and seeds were one before they were two.)
    out.off = only((Array.isArray(raw.off) ? raw.off : []).flatMap(id => (id === 'notter' ? ['gnotter', 'gfron'] : is.get(id) || id)), id => isId(id) && id !== V.KINDS[0].id, HOLDS.sorts);
    out.seen = only(raw.seen, s => typeof s === 'string' && /^[a-z0-9:-]{1,40}$/i.test(s), 400);
    if (raw.taste && typeof raw.taste === 'object') for (const m of out.family) {
      const t = Object.hasOwn(raw.taste, m.id) ? raw.taste[m.id] : null, keep = {};
      if (t && typeof t === 'object') for (const id of Object.keys(t).filter(isId).slice(0, HOLDS.sorts)) if ([1, 2, 3].includes(t[id]) && !(is.has(id) && Object.hasOwn(t, is.get(id)))) keep[is.get(id) || id] = t[id];
      if (Object.keys(keep).length) out.taste[m.id] = keep;
    }
    if (raw.cards && typeof raw.cards === 'object') for (const w of Object.keys(raw.cards).filter(k => /^20\d\d-W\d\d$/.test(k)).sort().slice(-HOLDS.cards)) {
      const c = raw.cards[w];
      if (Array.isArray(c) && c.length === 16 && c.every(s => typeof s === 'string' && /^[a-z]:[a-z0-9]{1,28}$/.test(s) && !(s.slice(2) in Object.prototype))) out.cards[w] = c.slice();
    }
    if (raw.set && typeof raw.set === 'object') { out.set.sound = raw.set.sound === true; out.set.faces = raw.set.faces !== false; if (taken.has(raw.set.who)) out.set.who = raw.set.who; }
    if (weekly(raw)) out.per = raw.per;
    if (isDay(raw.saved)) out.saved = raw.saved;
    if (typeof raw.mark === 'string' && raw.mark && raw.mark.length <= 80) out.mark = raw.mark;
    return out;
  }

  /**
   * What a text that was kept says: { all, broken }. broken: there is something in it, but not what this page can read. It
   * may have been cut short. An empty store looks the same on the page and is another thing: over this one nothing is
   * to be written before it has been put aside (gronsaker-safe.js).
   */
  function read(text, animals) {
    if (!text) return { all: fresh(), broken: false };
    let raw = null;
    try { raw = JSON.parse(text); } catch (e) { return { all: fresh(), broken: true }; }
    const all = sound(raw, animals), some = x => !!x && typeof x === 'object' && Object.keys(x).length > 0;
    return { all, broken: !raw || typeof raw !== 'object' || Array.isArray(raw) || (!all.family.length && (some(raw.family) || some(raw.days))) };
  }
  function load(storage, animals) {
    try { return read(storage.getItem(KEY), animals).all; } catch (e) { return fresh(); }
  }
  /** False when the browser will not keep it: a private window, or no room. */
  function save(storage, all) {
    try { storage.setItem(KEY, JSON.stringify(all)); return true; } catch (e) { return false; }
  }

  const toFile = ({ mark, ...all }) => JSON.stringify({ kind: KIND, ...all });
  /** What a file holds, or why it cannot be used. */
  function fromFile(text, animals) {
    let raw;
    try { raw = JSON.parse(text); } catch (e) { return { error: 'Filen går inte att läsa. Välj en fil som är sparad från Grönsakslandet.' }; }
    if (!raw || raw.kind !== KIND) return { error: 'Det är ingen fil från Grönsakslandet.' };
    const all = sound(raw, animals);
    delete all.mark; delete all.set.who;
    return all.family.length ? { all } : { error: 'Filen innehåller ingen familj.' };
  }
  const same = s => s.toLowerCase();
  /** Who is who: for each of a file the one that they are here, by the id or else by the name. Nobody is two of them, though two in the family may be called the same. */
  function known(here, read) {
    const who = new Map(), free = new Set(here);
    for (const like of [(o, m) => o.id === m.id, (o, m) => same(o.name) === same(m.name)]) for (const m of read) {
      const at = !who.has(m.id) && [...free].find(o => like(o, m));
      if (at) { who.set(m.id, at.id); free.delete(at); }
    }
    return who;
  }
  /** Those of a file for whom there is no room in the family that is here. */
  const crowded = (mine, read) => { const who = known(mine.family, read.family); return read.family.filter(m => !who.has(m.id)).slice(Math.max(0, MOST.family - mine.family.length)); };
  /**
   * What was read from a file, put together with what is here. Somebody who is
   * in both places keeps the name and the animal they have here, and has eaten
   * what either place says; the rest are added. Whoever has the same name in
   * both but was made on two phones is taken for one person. What is left out
   * in one of them is left out: there may be an allergy behind it. Their goals
   * are by the day or by the week as they are here.
   */
  function merge(mine, read) {
    const out = sound(JSON.parse(JSON.stringify(mine))), who = Object.fromEntries(known(out.family, read.family)), what = {}, dish = {}, left = crowded(mine, read);
    for (const m of read.family) if (!who[m.id] && !left.includes(m)) { out.family.push({ ...m }); who[m.id] = m.id; }
    for (const o of read.own) {
      const at = out.own.find(x => x.id === o.id) || out.own.find(x => same(x.name) === same(o.name));
      if (at) what[o.id] = at.id; else if (out.own.length < HOLDS.own) { out.own.push({ ...o }); what[o.id] = o.id; }
    }
    const is = id => what[id] || id;
    for (const [day, d] of Object.entries(read.days)) for (const [m, list] of Object.entries(d)) if (who[m]) for (const id of list) put(out, day, who[m], is(id));
    for (const d of read.dishes) {
      const at = out.dishes.find(x => x.id === d.id) || out.dishes.find(x => same(x.name) === same(d.name));
      if (at) dish[d.id] = at.id; else if (out.dishes.length < HOLDS.dishes) out.dishes.push({ ...d, veg: d.veg.map(is) });
    }
    // Of a dish that is in both the later one is remembered.
    for (const [d, x] of Object.entries(read.dished)) { const id = dish[d] || d, was = out.dished[id]; if (!was || x.day >= was.day) dished(out, id, x.day, x.veg.map(is)); }
    for (const [m, t] of Object.entries(read.taste)) if (who[m]) out.taste[who[m]] = { ...Object.fromEntries(Object.entries(t).map(([id, n]) => [is(id), n])), ...out.taste[who[m]] };
    for (const [w, c] of Object.entries(read.cards)) if (!out.cards[w]) out.cards[w] = c.slice();
    for (const [w, ids] of Object.entries(read.calls)) if (!Object.hasOwn(out.calls, w)) { const l = [...new Set(ids.map(id => who[id]).filter(Boolean))]; if (l.length) out.calls[w] = l; }
    out.wish = [...new Set([...out.wish, ...read.wish.map(is)])].slice(0, HOLDS.sorts);
    out.off = [...new Set([...out.off, ...read.off.map(is)])].slice(0, HOLDS.sorts);
    out.seen = [...new Set([...out.seen, ...read.seen])].slice(0, 400);
    if (!mine.family.length && weekly(read)) out.per = read.per;
    return out;
  }
  /**
   * How it was, in place of what is here: `then` is an earlier copy of this store. The family's is as it was; what belongs to
   * this phone is as it is now, where there still is a garden here to have it from.
   */
  function back(now, then) {
    const out = sound({ ...then, here: [], calls: { ...now.calls, ...then.calls }, set: now.family.length ? { ...then.set, ...now.set } : then.set, seen: [...new Set([...now.seen, ...then.seen])], saved: now.saved > then.saved ? now.saved : then.saved });
    delete out.mark;
    return now.mark ? { ...out, mark: now.mark } : out;
  }
  /** What one store has and another has not: { who: their names, days: on how many days there is something noted that the other lacks }. */
  function beyond(all, other) {
    const who = Object.fromEntries(known(other.family, all.family)), what = {};
    for (const o of all.own) { const at = other.own.find(x => x.id === o.id) || other.own.find(x => same(x.name) === same(o.name)); if (at) what[o.id] = at.id; }
    const lacks = (day, m, list) => !who[m] || list.some(id => !has(other, day, who[m], what[id] || id));
    return { who: all.family.filter(m => !who[m.id]).map(m => m.name), days: Object.keys(all.days).filter(day => Object.entries(all.days[day]).some(([m, list]) => lacks(day, m, list))).length };
  }

  /**
   * What was eaten, for a spreadsheet: a line for each day, person and sort. A Swedish Excel wants semicolons, and the mark
   * at the beginning, without which it reads å as two letters. What begins as a formula is made into words.
   */
  function toTable(all) {
    const cell = t => { const s = /^[=+\-@]/.test(t) ? `'${t}` : t; return /[";]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }, kind = v => (v.kind === 'notter' ? (v.group === 'fron' ? 'Frön' : v.own ? 'Nötter och frön' : 'Nötter') : V.KINDS.find(k => k.id === v.kind).whole);
    const rows = [['Datum', 'Vecka', 'Vem', 'Sort', 'Slag', 'Färg']];
    for (const day of Object.keys(all.days).sort()) for (const m of all.family) for (const id of eaten(all, day, m.id)) { const v = veg(all, id); if (v) rows.push([day, String(week(day).week), m.name, v.name, kind(v), V.COLOURS.find(c => c.id === v.colour).name]); }
    return '\uFEFF' + rows.map(r => r.map(cell).join(';') + '\r\n').join('');
  }

  const api = {
    KEY, TURN, MOST, HOLDS, GOAL, WEEK, keyOf, dateOf, today, plus, isDay, weekday, monday, meant, week, month,
    fresh, emptied, member, here, weekly, goal, aim, eaten, has, put, drop, call, own, veg, isOn, dished, tidy, newId, isMade, isId, paged, sound, read, load, save, toFile, fromFile, crowded, merge, back, beyond, toTable,
  };
  if (node) module.exports = api;
  root.GR_STORE = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* ==========================================================================
   PIANO - WHAT A FAMILY SHARES

   What of the store (piano-game.js) goes to the family's other devices, and
   what becomes of it there. How that is done - when, by which way, locked
   how - is the family link's (family/README.md). It goes in two boxes. One is
   one person's: what they have done, and how they like the page to be.

     { points: { xp, days, streak }, notes, lessons, at, skill, best, review,
       badges, flags, settings,
       songs: { <id>: { stars, times, best, top, missed: { hard, key } } } }

   The other is the whole family's: the songs that somebody has written.

     { songs: { <id>: { title, text, time, pickup, bpm } }, order: [id] }

   What stays on the device is what belongs to its speaker, its microphone and
   the piano it stands at: some of the settings (HERE), the piano's tuning and
   how loud it is heard.

   Two devices at once: what is counted is added up, since whoever practises
   on both has done both; of a record the better stays, of what is written by
   one answer the later. At the first meeting it is not known what the two
   have from one another (a link, a file), and the larger number counts.

   Whatever is strange in a box is put right by the game's own check.
   ========================================================================== */

const PN_FAMILY = (() => {
  'use strict';

  const node = typeof PN_GAME === 'undefined';
  const G = node ? require('./piano-game.js') : PN_GAME;
  const S = node ? require('./piano-songs.js') : PN_SONGS;
  const M = node ? require('../../family/js/family-merge.js') : FAM_MERGE;
  const { sum, latest, chosen } = (node ? require('../../family/js/family-sync.js') : FAM_SYNC).RULES;

  const { isObject } = M;
  const HERE = ['sound', 'tick', 'anyOctave', 'mic', 'midi'];
  const DAY = /^\d{4}-\d{2}-\d{2}$/;

  const map = (x, f) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, f(v)]));
  const some = (settings, here) => Object.fromEntries(Object.entries(settings).filter(([k]) => HERE.includes(k) === here));
  /* The same fields as here has, from x, but for those that are missing there or are something else. */
  const kind = x => (x === null ? 'null' : Array.isArray(x) ? 'list' : typeof x);
  const filled = (x, here) => Object.fromEntries(Object.keys(here).map(k => [k, kind(x[k]) === kind(here[k]) ? x[k] : here[k]]));

  /* ── One person's: what goes, and what comes of it ────────────────────── */

  const out = s => ({
    points: { xp: s.xp, days: s.days, streak: s.streak }, notes: s.notes, lessons: s.lessons, at: s.at,
    songs: map(s.songs, ({ hard, key, ...song }) => (hard ? { ...song, missed: { hard, key } } : song)),
    skill: s.skill, best: s.best, review: s.review, badges: s.badges, flags: s.flags, settings: some(s.settings, false),
  });

  function into(shared, store) {
    const here = out(store);
    const x = filled(shared, here);
    return G.validate({
      ...store, ...x, ...filled(x.points, here.points), at: shared.at,
      songs: map(x.songs, song => (isObject(song) && isObject(song.missed) ? { ...song, hard: song.missed.hard, key: song.missed.key } : song)),
      settings: { ...store.settings, ...some(x.settings, false) },
    });
  }

  /* ── Both have changed it ─────────────────────────────────────────────── */

  /* A rule for something that is counted: asked also when both have come to the same. */
  const counted = rule => Object.assign((mine, theirs, base, how) => (isObject(theirs) ? rule(mine, theirs, base, how) : mine), { counts: true });

  /* The points, the days they were won on and the days in a row, which the
     joined days may show to be more than either device knew. */
  const points = counted((mine, theirs, base, how) => {
    const was = G.validate(base);
    const other = G.validate(filled(theirs, { xp: was.xp, days: was.days, streak: was.streak }));
    const both = (x = 0, y = 0, z) => sum(x, y, isObject(base) ? z : undefined, how);
    const days = {};
    for (const d of Object.keys({ ...mine.days, ...other.days })) {
      const n = both(mine.days[d], other.days[d], was.days[d]);
      if (n) days[d] = n;
    }
    const xp = Math.max(both(mine.xp, other.xp, was.xp), Object.values(days).reduce((x, y) => x + y, 0));
    // Somebody has begun from the beginning: the days since are all there is.
    const anew = [mine, other].some(s => s.xp < was.xp || s.streak.best < was.streak.best);
    const none = G.blank().streak;
    return { ...theirs, xp, days, streak: anew ? G.joinStreaks(none, none, days) : G.joinStreaks(mine.streak, other.streak, days) };
  });

  /* The day's repetition counts once a day, on however many devices it is
     done: no more often than there have been days since the last one that both
     know of - besides those from before it that the others have heard of since.
     Where it was later than any now, a clock was ahead, and nobody knows. */
  const review = counted((mine, theirs, base, how) => {
    const [a, b, was] = [mine, theirs, base].map(x => G.validate({ review: x }).review);
    const last = [a.last, b.last].filter(Boolean).sort().pop() || null;
    if (!isObject(base) || !last) return { ...theirs, last, times: Math.max(a.times, b.times) };
    const twice = a.last === b.last ? 1 : 0;
    const since = day => (day ? (Date.parse(day) - Date.parse(was.last)) / 864e5 : 0);
    const most = was.last && was.last <= last ? Math.max(was.times, b.times - since(b.last)) + since(last) : Infinity;
    return { ...theirs, last, times: Math.min(sum(a.times, b.times, was.times, how) - twice, most) };
  });

  /* The first day. A badge may also be there without one. */
  const badge = (mine, theirs) => (typeof theirs === 'string' && DAY.test(theirs) && !(mine < theirs) ? theirs : mine);

  const RULES = {
    points, notes: sum, review, 'skill.*': latest('day', 'n'), 'best.*': 'max', 'badges.*': badge,
    'lessons.*.stars': 'max', 'lessons.*.times': sum,
    'songs.*.stars': 'max', 'songs.*.times': sum, 'songs.*.best': 'max', 'songs.*.top': 'max', 'songs.*.missed': 'whole',
    ...Object.fromEntries(Object.entries(some(G.blank().settings, false)).map(([k, start]) => [`settings.${k}`, chosen(start)])),
  };

  /* ── The family's songs ───────────────────────────────────────────────── */

  const isSong = x => isObject(x) && typeof x.title === 'string' && typeof x.text === 'string';

  const songsOut = ({ own }) => ({
    songs: Object.fromEntries(own.map(({ id, title, text, time, pickup, bpm }) => [id, { title, text, time, pickup, bpm }])), order: own.map(s => s.id),
  });

  /* In the family's order; those that it does not name come last. */
  function songsInto(shared, store) {
    if (!isObject(shared.songs)) return G.validate(store);
    const ids = new Set([...(Array.isArray(shared.order) ? shared.order : []), ...Object.keys(shared.songs)]);
    const own = [...ids].filter(id => typeof id === 'string' && /^own-\w{1,20}$/.test(id)).map(id => ({ ...shared.songs[id], id }));
    return G.validate({ ...store, own });
  }

  /* A song that both have changed is two songs from here on. The one that
     keeps its place is the family's at the first meeting, and else the one of
     whoever is here: the other one stands beside it. Its id is made of what it
     is, the same on every device; if somebody has worked on that one since,
     it is another song, and stays. */
  function songs(mine, theirs, base, { prefer }) {
    const beside = [];
    const all = M.three(base, mine, theirs, {
      '*': (a, b) => {
        if (!isSong(b)) return a;
        const [stays, goes] = prefer === 'theirs' ? [b, a] : [a, b];
        beside.push({ ...goes, title: G.second(goes.title) });
        return stays;
      },
    });
    for (const song of beside) {
      let text = JSON.stringify(song);
      let id;
      do {
        id = `own-${S.hash(text).toString(36)}`;
        text += '+';
      } while (all[id] && !M.same(all[id], song));
      all[id] = song;
    }
    return all;
  }

  /* ── For the family link ──────────────────────────────────────────────── */

  /* Whether anybody has done anything here: to choose a setting, or to write a song, is not to have played. */
  function untouched(store) {
    const nothing = s => ({ ...out(s), settings: null, badges: null });
    return M.same(nothing(store), nothing(G.blank()));
  }

  /**
   * The two parts (family/js/family-sync.js says what each does).
   * page: {store(), take(store), save(), busy()}.
   */
  function parts(page) {
    const part = (field, more) => ({
      store: page.store, mark: () => page.store()[field] || '', busy: page.busy,
      stamp(mark) { page.store()[field] = mark; page.save(); },
      take(store, mark) { store[field] = mark; page.take(store); },
      ...more,
    });
    /* Somebody who has done nothing yet, on this device and with the family's songs. */
    function fresh() {
      const { own, ownMark, tune, loudness, settings } = page.store();
      return G.validate({ own, ownMark, tune, loudness, settings: some(settings, true) });
    }
    return [
      part('mark', { out, into, fresh, rules: RULES, passing: ['songs.*.missed'] }),
      part('ownMark', { box: 'latar', common: true, out: songsOut, into: songsInto, rules: { songs, order: 'list' } }),
    ];
  }

  /** The page has started: from here on it is shared, if this browser is in a family. */
  function init() {
    KVOT_FAMILY.game({
      id: 'piano', title: 'Pianoskolan', lang: () => 'sv', single: true, untouched: () => untouched(PN.store()), parts: parts(PN),
    });
  }

  return { parts, untouched, init };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = PN_FAMILY;

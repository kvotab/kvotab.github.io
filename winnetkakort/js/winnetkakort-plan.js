/* ==========================================================================
   WINNETKAKORT - WHAT TO PRACTISE, AND WHEN

   The rules of winnetkakort.html that need neither the page nor the clock on
   the wall, so that Node can run them (winnetkakort/tests/test-plan.js):

     days      a day as 'YYYY-MM-DD' in the child's own time, counted and
               stepped, its week and its name;
     a card    what one answer makes of a card's record: whether it is
               known, and when it is due to be asked again;
     choosing  which cards a round takes when the pile is larger than it,
               which pile comes next, and the day's own round;
     the diary how much was practised each day, the days in a row, and the
               weeks the calendar shows.

   A card's record, one for each fact and person:

     n  times answered          t  milliseconds, the last time
     w  times it went to Öva mer    d  the day of the last time
     s  quick right answers in a row    b  how firmly it sits, 0 to 4

   A known card is not done with: what is learnt today is half forgotten in
   a week unless it is asked for again. So a card in Kan comes back, after
   more and more days (WAITS) as long as it is still known each time. It
   only climbs a step when it has waited its time: the same table five times
   in one afternoon is one step, not five.
   ========================================================================== */

const WK_PLAN = (() => {
  'use strict';

  /* ── Days ────────────────────────────────────────────────────────────── */

  const two = n => String(n).padStart(2, '0');

  /** The day of a moment where the child is, not in Greenwich. */
  const dayOf = date => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

  /* Days since 1970, so that two days can be told apart by a number. */
  const dayNumber = day => Math.round(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / 86400000);

  function dayFrom(number) {
    const d = new Date(number * 86400000);
    return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;
  }

  const isDay = day => typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) && dayFrom(dayNumber(day)) === day;
  const addDays = (day, n) => dayFrom(dayNumber(day) + n);
  const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);

  /** Monday is 0. */
  const weekday = day => (dayNumber(day) + 3) % 7;

  /** The week's number as a Swedish calendar has it: week 1 holds the year's first Thursday. */
  function weekNumber(day) {
    const thursday = dayNumber(day) - weekday(day) + 3;
    const year = dayFrom(thursday).slice(0, 4);
    return Math.floor((thursday - dayNumber(`${year}-01-01`)) / 7) + 1;
  }

  const WEEKDAYS = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'];
  const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
  const dayName = day => `${WEEKDAYS[weekday(day)]} ${+day.slice(8, 10)} ${MONTHS[+day.slice(5, 7) - 1]}`;

  /** "i dag", "i går", "för 5 dagar sedan", and further back the date. */
  function ago(day, today) {
    const n = daysBetween(day, today);
    if (n <= 0) return 'i dag';
    if (n === 1) return 'i går';
    if (n < 15) return `för ${n} dagar sedan`;
    return `den ${+day.slice(8, 10)} ${MONTHS[+day.slice(5, 7) - 1]}`;
  }

  /* ── A card ──────────────────────────────────────────────────────────── */

  /* Days until a known card is asked for again: after the first time it was
     known, the second, the third, and from then on. */
  const WAITS = Object.freeze([2, 7, 21, 60]);

  /** 'none', 'ova' (missed last time), 'nara' (right once since) or 'kan'. */
  function statusOf(st) {
    if (!st) return 'none';
    if (st.s >= 2 || (st.s >= 1 && st.w === 0)) return 'kan';
    return st.s === 1 ? 'nara' : 'ova';
  }

  /* A record from before the steps were kept has none: it is on the first. */
  const stepOf = st => (statusOf(st) === 'kan' ? Math.min(Math.max(st.b || 1, 1), WAITS.length) : 0);

  /** The day a known card is due, or '' for one that is not known. */
  function dueOn(st) {
    const step = stepOf(st);
    return step && isDay(st.d) ? addDays(st.d, WAITS[step - 1]) : '';
  }

  /* A card from a day still to come was asked when a clock was ahead: nobody
     knows when it is due, so it is due now. */
  function isDue(st, today) {
    const day = dueOn(st);
    return stepOf(st) > 0 && (!day || day <= today || st.d > today);
  }

  /** The record after one more answer; the one given is left as it was. */
  function nextRecord(st, kan, ms, today) {
    const before = st || { n: 0, w: 0, s: 0, t: 0, d: '', b: 0 };
    const step = stepOf(before), due = isDue(before, today);
    const after = { n: before.n + 1, w: before.w + (kan ? 0 : 1), s: kan ? before.s + 1 : 0, t: Math.round(ms), d: today, b: 0 };
    if (statusOf(after) === 'kan') after.b = !step ? 1 : due ? Math.min(step + 1, WAITS.length) : step;
    return after;
  }

  /* ── Choosing ────────────────────────────────────────────────────────── */

  const byRank = { ova: 0, none: 1, nara: 2, due: 3, kan: 4 };
  const rankOf = (st, today) => byRank[isDue(st, today) ? 'due' : statusOf(st)];

  /**
   * A pile larger than a round: what needs practice most, first. The list is
   * expected shuffled, so that equals come in another order every time.
   */
  function mostNeeded(facts, statOf, today) {
    return facts.map(f => [rankOf(statOf(f.key), today), f]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  }

  /**
   * The pile to go on with.
   *
   * The one last practised while there is a card in it that is not known;
   * then the first on its group's path that is not all known, so that
   * whoever began in the middle gets what was passed over, and then the
   * groups after it. Never a group before it: whoever is at the tables is
   * not sent back to the numbers up to ten. '' when there is nothing left.
   *
   * @param {Object} S - WK_SETS
   * @param {string} last - the id of the pile last practised, '' for none
   * @param {function(string): (Object|undefined)} statOf - a fact's record
   */
  function nextPile(S, last, statOf) {
    const done = id => S.setById[id].facts.every(f => statusOf(statOf(f.key)) === 'kan');
    const at = S.GATHERED[last] || last;
    const groups = Object.keys(S.PATHS);
    const g = groups.findIndex(id => S.PATHS[id].includes(at));
    if (g < 0) return '';
    return [at, ...groups.slice(g).flatMap(id => S.PATHS[id])].find(id => !done(id)) || '';
  }

  /**
   * Which pile somebody was at, from the records alone: the one the latest
   * day's cards fill best, and of two they fill as well the larger, since a
   * small pile can lie inside it. For progress kept before the page noted it.
   */
  function lastPile(S, stats) {
    const latest = Object.values(stats).reduce((max, st) => (st.d > max ? st.d : max), '');
    if (!latest) return '';
    let best = '', most = 0, size = 0;
    for (const id of Object.values(S.PATHS).flat()) {
      const facts = S.setById[id].facts;
      const part = facts.filter(f => stats[f.key] && stats[f.key].d === latest).length / facts.length;
      if (part > most || (part > 0 && part === most && facts.length > size)) { most = part; best = id; size = facts.length; }
    }
    return best;
  }

  const NEW_KEPT = 4;  // a quarter of the round, but no more than this, is kept for new cards
  const NEW_MOST = 10; // and no round has more new cards than this

  /**
   * The day's round: the cards missed last time, those on their way, the
   * known ones that are due, and new ones from the pile the child is at.
   *
   * New cards wait while half the round or more is cards the child cannot
   * do yet; otherwise a few always have room, however many are due.
   *
   * @param {Object} o
   * @param {Object} o.S - WK_SETS
   * @param {Object} o.stats - the person's records by key
   * @param {function(string): (Object|undefined)} o.factOf - a key's fact
   * @param {string} o.last - the pile last practised
   * @param {string} o.today
   * @param {number} o.room - cards in the round
   * @returns {{facts: Object[], ova: number, nara: number, rep: number, nya: number, pile: string}}
   */
  function dayRound({ S, stats, factOf, last, today, room }) {
    const ova = [], nara = [], rep = [];
    for (const [key, st] of Object.entries(stats)) {
      const f = factOf(key);
      if (!f) continue;
      const status = statusOf(st);
      if (status === 'ova') ova.push([st, f]);
      else if (status === 'nara' && st.d < today) nara.push([st, f]);
      else if (isDue(st, today)) rep.push([st, f]);
    }
    /* The latest misses first; of the known, the ones longest over their time. */
    ova.sort((x, y) => (x[0].d < y[0].d ? 1 : x[0].d > y[0].d ? -1 : 0));
    const over = ([st]) => (isDay(st.d) ? daysBetween(st.d, today) / WAITS[stepOf(st) - 1] : Infinity);
    rep.sort((x, y) => over(y) - over(x));

    const out = { ova: ova.slice(0, room), nara: [], rep: [], nya: [] };
    let left = room - out.ova.length;
    out.nara = nara.slice(0, left);
    left -= out.nara.length;
    const pile = nextPile(S, last, key => stats[key]);
    const fresh = pile ? S.setById[pile].facts.filter(f => !stats[f.key]) : [];
    const forNew = left * 2 > room ? Math.min(NEW_KEPT, Math.floor(room / 4), fresh.length) : 0;
    out.rep = rep.slice(0, Math.max(0, left - forNew));
    left -= out.rep.length;
    if (forNew) out.nya = fresh.slice(0, Math.min(left, NEW_MOST));
    return {
      facts: [...out.ova, ...out.nara, ...out.rep].map(x => x[1]).concat(out.nya),
      ova: out.ova.length, nara: out.nara.length, rep: out.rep.length, nya: out.nya.length, pile: out.nya.length ? pile : '',
    };
  }

  /* ── The diary ───────────────────────────────────────────────────────── */

  const PRACTISED = 10;  // cards that make it a day of practice
  const DAYS_KEPT = 800; // a little over two years

  /** One more card on this day. `days` is changed; the oldest days are let go. */
  function countCard(days, today, kan, ms) {
    const day = days[today] || (days[today] = { n: 0, k: 0, t: 0 });
    day.n += 1;
    if (kan) day.k += 1;
    day.t += Math.round(ms);
    const all = Object.keys(days);
    if (all.length > DAYS_KEPT) for (const old of all.sort().slice(0, all.length - DAYS_KEPT)) delete days[old];
    return day;
  }

  const practised = (days, day) => !!days[day] && days[day].n >= PRACTISED;

  /** Days in a row up to today; a today not practised yet does not break it. */
  function inARow(days, today) {
    let day = practised(days, today) ? today : addDays(today, -1), n = 0;
    while (practised(days, day)) { n++; day = addDays(day, -1); }
    return n;
  }

  function longestRow(days) {
    let best = 0;
    for (const day of Object.keys(days)) {
      if (!practised(days, day) || practised(days, addDays(day, -1))) continue;
      let n = 1;
      while (practised(days, addDays(day, n))) n++;
      best = Math.max(best, n);
    }
    return best;
  }

  /** 0 nothing, 1 a few cards, 2 a day of practice, 3 the day's goal reached. */
  function levelOf(day, goal) {
    if (!day || !day.n) return 0;
    if (goal && day.n >= goal) return 3;
    return day.n >= PRACTISED ? (goal ? 2 : 3) : 1;
  }

  const cell = (days, day, today, goal) => ({ day, ...(days[day] || { n: 0, k: 0, t: 0 }), level: levelOf(days[day], goal), future: day > today });

  /** The last seven days, today last. */
  const lastDays = (days, today, goal, n = 7) => Array.from({ length: n }, (_, i) => cell(days, addDays(today, i - n + 1), today, goal));

  /** Whole weeks, Monday first, this week last. */
  function weeks(days, today, goal, count) {
    const monday = addDays(today, -weekday(today));
    return Array.from({ length: count }, (_, w) => {
      const first = addDays(monday, 7 * (w - count + 1));
      return { week: weekNumber(first), days: Array.from({ length: 7 }, (_, i) => cell(days, addDays(first, i), today, goal)) };
    });
  }

  return {
    dayOf, isDay, addDays, daysBetween, weekday, weekNumber, dayName, ago, WEEKDAYS,
    WAITS, statusOf, stepOf, dueOn, isDue, nextRecord, mostNeeded, nextPile, lastPile, dayRound,
    PRACTISED, DAYS_KEPT, countCard, inARow, longestRow, levelOf, lastDays, weeks,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = WK_PLAN;

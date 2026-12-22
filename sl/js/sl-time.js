/* ==========================================================================
   THE DEPARTURE BOARDS: SWEDISH TIME

   Every time on the boards is Swedish time, whatever zone the reader's device
   is set to, and is counted down to from the true time, whatever the device's
   clock says.

   SL's departures come as wall-clock strings with no zone
   ("2026-12-22T20:45:00") and its journey planner answers in UTC
   ("2026-12-22T19:45:00Z"). Read by new Date(), the first kind means the
   device's own zone: right in Sweden, an hour out in London or Helsinki.
   Here both become the instant they stand for, as a Date, and are written
   back as Swedish clock times.

     parse(text, near)    either kind of string as a Date; null for none
     hhmm(t), hhmmss(t)   the Swedish clock time of an instant
     days(t, now)         calendar days ahead in Sweden: 0 today, 1 tomorrow
     dayName(t, now)      'today', 'tomorrow', 'Friday', '6 January'
     longDay(t)           'Friday 25 December', whatever day it is
     planner(t)           { date: 'YYYYMMDD', time: 'HHMM' }, as the journey
                          planner is asked
     at(days, hhmm, now)  the instant of a Swedish clock time, so many days on
     elsewhere(now)       whether the device's clock is in another zone
     clock()              the true time, from a device that may not have it

   An instant is a Date or a number of milliseconds, wherever one is taken.

   No page in it: resources/tests/site/test-sl-time.js runs it in Node.
   One global, KVOT_SL_TIME.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.KVOT_SL_TIME = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ZONE = 'Europe/Stockholm';
  const DAY = 24 * 3600 * 1000;
  const HOUR = 3600 * 1000;
  const pad = (v) => String(v).padStart(2, '0');

  /* ── Sweden's distance from UTC ─────────────────────────────────────────── */

  let zoned = null;
  try {
    zoned = new Intl.DateTimeFormat('en-US', {
      timeZone: ZONE, hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    });
  } catch (e) { /* a browser without the zones: the device's own, as before */ }

  /* Kept by the quarter of an hour: the clocks change on one, and a board
     asks about the same few hours again and again. */
  const kept = new Map();
  function offsetAt(t) {
    const quarter = Math.floor(+t / 900000);
    if (kept.has(quarter)) return kept.get(quarter);
    let off;
    if (zoned) {
      const at = quarter * 900000, p = {};
      for (const part of zoned.formatToParts(at)) p[part.type] = Number(part.value);
      off = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - at;
    } else {
      off = -new Date(+t).getTimezoneOffset() * 60000;
    }
    if (kept.size > 500) kept.clear();
    kept.set(quarter, off);
    return off;
  }

  /* The instant moved by the offset, so that its UTC fields read as Swedish
     clock and calendar. Only for reading: it is not an instant any more. */
  const local = (t) => new Date(+t + offsetAt(t));

  /** The instant of a Swedish wall-clock time given as if it were UTC. */
  function fromWall(wall, near) {
    /* Winter's offset and summer's: which one holds is seen from the instant
       each gives. */
    const right = [...new Set([offsetAt(wall - 2 * HOUR), offsetAt(wall - HOUR)])]
      .map((off) => wall - off)
      .filter((t) => wall - t === offsetAt(t))
      .sort((a, b) => a - b);
    /* In March an hour is skipped; a time in it is the hour after. */
    if (!right.length) return wall - HOUR;
    /* In October an hour comes twice. A departure board's time is one that is
       coming, so of the two it is the first that is not long gone. */
    if (right.length > 1 && near != null) return right.find((t) => t >= +near - HOUR / 4) ?? right[1];
    return right[0];
  }

  const WALL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/;

  /**
   * A time as either service writes it, as a Date.
   *
   * @param {string} text  '2026-12-22T20:45:00' (Swedish) or with a zone, '…Z' or '…+01:00'
   * @param {Date|number} [near]  now: tells the two apart in the hour that October has twice
   * @returns {Date|null}
   */
  function parse(text, near) {
    if (!text) return null;
    const m = WALL.exec(text);
    if (m) return new Date(fromWall(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)), near));
    const t = Date.parse(text);
    return Number.isFinite(t) ? new Date(t) : null;
  }

  /* ── Writing ────────────────────────────────────────────────────────────── */

  function hhmm(t) {
    if (t == null) return '';
    const d = local(t);
    return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  }
  function hhmmss(t) {
    return t == null ? '' : `${hhmm(t)}:${pad(local(t).getUTCSeconds())}`;
  }

  /** Calendar days from now to t in Sweden: 0 today, 1 tomorrow, -1 yesterday. */
  function days(t, now) {
    return Math.floor(+local(t) / DAY) - Math.floor(+local(now) / DAY);
  }

  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September',
    'October', 'November', 'December'];

  /** The day of t as one says it: a weekday's name only while it can mean one day. */
  function dayName(t, now) {
    const n = days(t, now), d = local(t);
    if (n === 0) return 'today';
    if (n === 1) return 'tomorrow';
    if (n === -1) return 'yesterday';
    if (n > 1 && n < 7) return WEEKDAYS[d.getUTCDay()];
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  }

  function longDay(t) {
    const d = local(t);
    return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  }

  /** As the journey planner is asked: itd_date and itd_time. */
  function planner(t) {
    const d = local(t);
    return {
      date: `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`,
      time: `${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`,
    };
  }

  /** The instant of a Swedish clock time so many calendar days from now; null if it is none. */
  function at(ahead, clockTime, now) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(clockTime).trim());
    if (!m || +m[1] > 23 || +m[2] > 59) return null;
    const midnight = Math.floor(+local(now) / DAY) * DAY;
    return new Date(fromWall(midnight + ahead * DAY + (+m[1] * 60 + +m[2]) * 60000));
  }

  /** Whether the device keeps another time than Sweden's. */
  function elsewhere(now) {
    return -new Date(+now).getTimezoneOffset() * 60000 !== offsetAt(now);
  }

  /* ── The true time ──────────────────────────────────────────────────────── */

  /* A clock less wrong than this is left alone: the board counts minutes, and
     a correction smaller than what a slow connection can hide is a guess. */
  const LEAST = 5000;

  /*
    The true time, on a device whose clock may be minutes wrong.

    The positions' Worker says what time it is in every answer (timestamp, in
    whole seconds). The answer was written at some moment between the request
    and the answer's arrival, so each one says that the device is behind by
    something between two bounds; what all of them agree on is narrower than
    any of them. An answer that agrees with none of the others means that the
    clock has been set, and what was known before is let go.

      heard(timestamp, askedAt, answeredAt)   the device's own times, in ms
      now()       the time, as a Date
      wrongBy()   what is added to the device's clock: 0 for one that is right
  */
  function clock(read) {
    const device = read || (() => Date.now());
    let low = -Infinity, high = Infinity, added = 0;
    return {
      now: () => new Date(device() + added),
      wrongBy: () => added,
      heard(timestamp, askedAt, answeredAt) {
        if (!Number.isFinite(timestamp) || !(answeredAt >= askedAt)) return;
        const from = timestamp * 1000 - answeredAt, to = timestamp * 1000 + 1000 - askedAt;
        if (from > high || to < low) { low = from; high = to; } else { low = Math.max(low, from); high = Math.min(high, to); }
        const middle = (low + high) / 2;
        const wrong = low > LEAST || high < -LEAST ? middle : 0;
        /* Settled, not trembling: a second's better knowledge is no reason to
           move a countdown somebody is reading. */
        if (!wrong || !added || Math.abs(wrong - added) > 2000) added = Math.round(wrong);
      },
    };
  }

  return { ZONE, parse, hhmm, hhmmss, days, dayName, longDay, planner, at, elsewhere, offsetAt, clock };
}));

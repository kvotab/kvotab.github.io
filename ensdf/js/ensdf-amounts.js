/* ==========================================================================
   ENSDF.HTML: AMOUNTS OVER TIME, WHAT IS ASKED OF THEM

   The Inventory tab works a chain through time with ensdf-core.js's
   decaySystem() and decayAt(). What it asks besides is here: several
   nuclides at once with all that they decay to, a list of them as it is
   pasted from a certificate or a sheet, a time as typed, when a value is
   reached and when it is greatest, and what an amount was on an earlier day.
   No DOM in it, so Node runs it too.

     readTime()   a time as typed: "2857 d", or a number in the unit chosen
     timeText()   a time in the unit it reads best in
     readList()   nuclides and their amounts, one on each line
     mixture()    several nuclides and what they decay to, as one chain
     follow()     how a value goes over time: its greatest, and when it is another
     before()     the atoms a member had at an earlier time
     lifeError()  how far off the half-life's uncertainty puts an amount

   One global: KVOT_ENSDF_AMOUNTS (module.exports under Node). Uses
   ensdf-core.js, ensdf-units.js and ensdf-select.js, which must load first.
   ========================================================================== */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = node ? factory(require('./ensdf-core.js'), require('./ensdf-units.js'), require('./ensdf-select.js'))
    : factory(root.KVOT_ENSDF_CORE, root.KVOT_ENSDF_UNITS, root.KVOT_ENSDF_SELECT);
  if (node) module.exports = api;
  else root.KVOT_ENSDF_AMOUNTS = api;
})(typeof self !== 'undefined' ? self : this, function (C, U, SEL) {
  'use strict';

  /* ---------------------------------------------------------------------
     Times
     --------------------------------------------------------------------- */
  /** The units of time a menu offers: its id, its name, its seconds. */
  const TIMES = [['s', 'seconds', 1], ['min', 'minutes', 60], ['h', 'hours', 3600], ['d', 'days', 86400], ['y', 'years', C.YEAR_S]];
  /** One of them by its id; years for one that is not there. */
  const timeUnit = (id) => TIMES.find((u) => u[0] === id) || TIMES[4];

  /**
   * A time as typed: a number by itself is in the unit chosen, and one with
   * its unit is what it says.
   *
   * @param {string} text
   * @param {string} now - the unit chosen, one of TIMES by its id
   * @returns {{empty: true}|{s: number, v: number, unit: string}|{why: string}}
   *   s: in seconds; v: the number, in `unit`, which is the one typed where
   *   the menu has it and otherwise the one chosen
   */
  function readTime(text, now) {
    const v = U.number(text), own = timeUnit(now);
    if (v === null) return { empty: true };
    if (v >= 0) return { s: v * own[2], v, unit: own[0] };
    if (v < 0) return { why: 'A time is not less than 0' };
    const s = SEL.time(text);
    if (!(s > 0)) return { why: 'A time is a number and, if it is another than the one chosen, its unit: 30, 2.5 h, 1e6 y' };
    const f = SEL.unitOf(/([^\d.,\s]+)\s*$/.exec(String(text).trim())[1]);
    const unit = TIMES.find((u) => Math.abs(u[2] / f - 1) < 1e-9) || own;
    return { s, v: +(s / unit[2]).toPrecision(12), unit: unit[0] };
  }

  /** A time in the largest unit it is one of or more, with four figures or as many as are asked for: "22.84 h", "399.7 y", "1.2 ms". */
  function timeText(s, figures = 4) {
    if (!(s >= 0)) return '';
    if (s === 0) return '0 s';
    const u = [...TIMES].reverse().find((x) => s >= x[2]);
    const [v, unit] = u ? [s / u[2], u[0]] : s >= 1e-3 ? [s * 1e3, 'ms'] : [s * 1e6, 'µs'];
    const t = v >= 1e5 || v < 1e-3 ? C.expText(v.toExponential(figures - 1).replace(/\.?0+e/, 'e').replace('e+', 'e')) : String(+v.toPrecision(figures));
    return `${t} ${unit}`;
  }

  /* ---------------------------------------------------------------------
     Several nuclides
     --------------------------------------------------------------------- */
  /**
   * Nuclides with their amounts, one on each line, as they come out of a
   * certificate, a table or a sheet: "Cs-137 5 MBq", "60Co; 2,5 GBq",
   * "Am-241<tab>37<tab>kBq". What cannot be read is told, line by line, and
   * never left out in silence.
   *
   * @param {string} text
   * @param {Object} idx - ensdf-core's index()
   * @param {string} now - the unit of a number that has none; '' where it has to have one
   * @returns {{list: Array<{z, a, k, v: number, unit: string}>, bad: Array<{line: string, why: string}>}}
   */
  function readList(text, idx, now) {
    const list = [], bad = [];
    for (const raw of String(text ?? '').split(/[\r\n]+/)) {
      const line = raw.replace(/[\t;|]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!line) continue;
      const no = (why) => bad.push({ line: raw.trim(), why });
      /* The name is the first word, or the first two or three where the element and the mass number stand apart: "Cs 137", "Tc 99 m". */
      const words = line.split(' ');
      let p = null, used = 0;
      for (let n = Math.min(3, words.length); n > 0 && !p; n--) {
        const q = C.parseQuery(words.slice(0, n).join(' ').replace(/[:=,]$/, ''));
        if (q && q.a !== undefined) { p = q; used = n; }
      }
      if (!p) {
        /* "Sr-90+", "Ra-226 sec": with its daughters, which has to be said nuclide by nuclide. */
        no(/^\D*\d+m?\d?\s*(\+|sec\b)/i.test(line) ? 'a + often stands for the daughters too: write them on lines of their own' : 'no nuclide is named at the start of the line');
        continue;
      }
      const name = words.slice(0, used).join(' ').replace(/[:=,]$/, ''), at = C.findState(idx, name);
      if (!at) { no(`${name} is not in this database`); continue; }
      const { z, a, k } = at, st = idx.get(z, a).s[k];
      if (!st) { no(`this database has no adopted data for ${name}`); continue; }
      const rest = words.slice(used).join(' ').replace(/^[:=,]\s*/, '');
      const got = U.amount(rest, now, { stable: !!st.st });
      if (got.empty) { no('there is no amount after the name'); continue; }
      if (got.why && !now && U.number(rest) !== null && !Number.isNaN(U.number(rest))) { no('the amount has no unit: write 5 MBq or 2 g'); continue; }
      if (got.why) { no(got.why.replace(/^./, (c) => c.toLowerCase())); continue; }
      if (U.kindOf(got.unit) === 'activity' && !(st.ts > 0)) { no('its half-life is not known, so an activity cannot be made into an amount: give it in mol, atoms or g'); continue; }
      list.push({ z, a, k, v: got.v, unit: got.unit });
    }
    return { list, bad };
  }

  /**
   * Several states and all that they decay to, as one chain for
   * decaySystem(): a daughter that is there from the start as well is one
   * member, and what grows in is added to it.
   *
   * @param {Object} idx
   * @param {Array<[number, number, number]>} starts - each [z, a, k]
   * @param {Object} opt - buildChain()'s settings
   */
  const mixture = (idx, starts, opt) => C.buildChain(idx, ...starts[0], { maxNodes: 1500, ...opt, up: false, also: starts.slice(1) });

  /* ---------------------------------------------------------------------
     A value over time
     --------------------------------------------------------------------- */
  /* Two values nearer each other than this part of them are the same: the calculation can seldom tell them apart (decayAt()'s opt.fine). */
  const SAME = 1e-9;
  /* So many half-lives of the longest-lived are followed, and a value under this part of the greatest is not looked for:
     by then there is nothing left that anybody could ask of. */
  const FOLLOWED = 300, LEAST = 1e-85;
  /* A greatest value is so much greater than that a tenth earlier and later, or its time has no four figures; and with
     so much less, none at all: the value is then the same for a long time. */
  const SHARP = 1e-7, FLAT = 1e-11;

  /**
   * How a value goes over time: when it is greatest, and when it is another.
   * It is looked at on a grid that is fine beside the shortest half-life
   * there is and goes on until the longest has run out. Between the times of
   * the grid each place where it turns is closed in on, and then each where
   * it passes the target.
   *
   * @param {function(number[]): number[]} over - the value at each of some
   *   times, in seconds and in order
   * @param {{shortest: number, longest: number, until?: number}} span - of
   *   the half-lives, s; until: where to stop, if before the longest-lived
   *   has run out
   * @param {number} [target]
   * @returns {{start: number, greatest: {t: number, v: number, how: string}, ends: string, times: Array<{t: number, rising: (boolean|null)}>, small: boolean}}
   *   start: the value at the start; how: 'at' the time given, 'about' then,
   *   or the same 'from' then on for a long time; ends: 'same' for a value
   *   that never changes, 'toward' for one that grows toward its greatest
   *   and stays there, 'growing' for one that grows for as long as it is
   *   followed, '' for one that has its greatest behind it; times: when it
   *   is the target, in order, with null for one where it only turns there;
   *   small: the target is too small a part of the greatest to be looked for
   */
  function follow(over, { shortest, longest, until = FOLLOWED * longest }, target) {
    const at = (t) => over([t])[0];
    const lo = Math.log(shortest / 1000), hi = Math.log(until), n = Math.min(4000, Math.max(200, Math.ceil(((hi - lo) / Math.LN10) * 24)));
    const ts = [0];
    for (let i = 0; i <= n; i++) ts.push(Math.exp(lo + ((hi - lo) * i) / n));
    const vs = over(ts), last = vs.length - 1;
    const most = vs.reduce((m, v) => (v > m ? v : m), 0), least = vs.reduce((m, v) => (v < m ? v : m), Infinity);
    const out = { start: vs[0], greatest: { t: 0, v: most, how: 'at' }, ends: '', times: [], small: false };
    if (!(most > 0)) return out;

    /* Where it turns: up has been the way until the value is less than the furthest it came by more than what cannot be told, and down likewise. */
    const all = ts.map((t, i) => [t, vs[i]]), tops = [];
    let up = true, far = 0;
    for (let i = 1; i <= last; i++) {
      if (up ? vs[i] > vs[far] : vs[i] < vs[far]) far = i;
      else if (up ? vs[i] < vs[far] * (1 - SAME) : vs[i] > vs[far] * (1 + SAME)) {
        if (far > 0) { const turn = turnOf(at, ts[far - 1], ts[far + 1], up); all.push(turn); if (up) tops.push(turn); }
        up = !up;
        far = i;
      }
    }
    all.sort((p, q) => p[0] - q[0]);

    if (least >= most * (1 - SAME)) out.ends = 'same';
    else if (vs[last] >= most * (1 - SAME)) {
      /* By a tenth of the time that it is followed for, what comes to rest has. */
      out.ends = vs[ts.findIndex((t) => t >= until / 10)] >= most * (1 - 1e-6) ? 'toward' : 'growing';
      out.greatest.t = until;
    } else {
      const top = tops.reduce((p, q) => (q[1] > p[1] ? q : p), [0, vs[0]]);
      if (top[1] > vs[0] * (1 + SAME)) {
        const [t, v] = top, less = 1 - Math.max(...over([t * 0.9, t * 1.1])) / v;
        /* As good as greatest from the first time that it cannot be told from it. */
        const from = less < FLAT ? ts[vs.findIndex((x) => x >= v * (1 - SAME))] : t;
        out.greatest = { t: from, v, how: less < FLAT ? 'from' : less < SHARP ? 'about' : 'at' };
      } else out.greatest.v = vs[0];
    }

    if (!(target > 0)) return out;
    if (target < out.greatest.v * LEAST) { out.small = true; return out; }
    /* On which side of the target it is, 0 for a value that is the target as nearly as can be told. */
    const side = (v) => (v > target * (1 + SAME) ? 1 : v < target * (1 - SAME) ? -1 : 0);
    let was = 0, from = 0, on = [];    // the side it was on last, when, and the times since that it has been the target
    for (const [t, v] of all) {
      const s = side(v);
      if (!s) { on.push([t, v]); continue; }
      if (was && s !== was) {
        let a = from, b = t;
        for (let j = 0; j < 80 && b - a > 1e-10 * b; j++) {
          const m = (a + b) / 2;
          if ((at(m) < target) === (was < 0)) a = m; else b = m;
        }
        out.times.push({ t: (a + b) / 2, rising: s > 0 });
      } else if (on.length) out.times.push(was ? { t: on.reduce((p, q) => ((q[1] - p[1]) * was < 0 ? q : p))[0], rising: null } : { t: 0, rising: s > 0 });
      was = s;
      from = t;
      on = [];
    }
    return out;
  }
  /* The place between two times where a value turns, from up to down or the other way, by the golden section: [time, value]. */
  function turnOf(at, a, b, up) {
    const G = (Math.sqrt(5) - 1) / 2, better = up ? (p, q) => p > q : (p, q) => p < q;
    let c = b - G * (b - a), d = a + G * (b - a), fc = at(c), fd = at(d);
    while (b - a > 1e-6 * b) {
      if (better(fc, fd)) { b = d; d = c; fd = fc; c = b - G * (b - a); fc = at(c); } else { a = c; c = d; fc = fd; d = a + G * (b - a); fd = at(d); }
    }
    return better(fc, fd) ? [c, fc] : [d, fd];
  }

  /**
   * The atoms each member had so many seconds before the amounts are of.
   * Only for a member that nothing feeds is there an answer: what fed
   * another before that, nobody has said.
   *
   * @param {Object} sys - decaySystem()
   * @param {ArrayLike<number>} n0 - atoms of each member
   * @param {number} s - how long before, in seconds
   * @returns {number[]} NaN for a member that something here may feed, and
   *   for one that lives so briefly that the answer means nothing
   */
  function before(sys, n0, s) {
    return sys.members.map((nd, i) => {
      if (sys.rows[i].length || (nd.in && nd.in.length)) return NaN;
      const x = sys.lambda[i] * s;
      return x > MOST_BACK * Math.LN2 ? NaN : n0[i] * Math.exp(x);
    });
  }
  /* Thirty half-lives back, an amount is a thousand million times as large. */
  const MOST_BACK = 30;

  /**
   * How far off the uncertainty of a half-life puts an amount after a time,
   * as a part of it: the half-life's own uncertainty, as a part of it, times
   * the exponent of the decay, ln 2 times the time in half-lives. Where an
   * activity is shown of an amount or a mass, or the other way about, the
   * half-life comes into that as well: an activity is ln 2 / T times the
   * atoms. The two are one uncertainty, and add with their signs.
   *
   * @param {Object} st - the state
   * @param {number} s - the time in seconds, less than 0 for one before
   * @param {number} [turn] - 1 for an amount shown of an activity given, -1
   *   for an activity shown of an amount given, 0 where both are the same
   * @returns {number} NaN where the file gives no uncertainty in figures
   */
  const lifeError = (st, s, turn = 0) => (st && st.ts > 0 ? Math.abs((Math.LN2 * s) / st.ts + turn) * C.halfLifeError(st) : NaN);

  return { TIMES, timeUnit, readTime, timeText, readList, mixture, follow, before, MOST_BACK, lifeError, FOLLOWED };
});

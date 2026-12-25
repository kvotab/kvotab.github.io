/* ==========================================================================
   SMUI.HTML: DATES IN THE REPORTS

   What the reports need of dates besides their texts (formatDate,
   fmtDateStat and fmtSpan in smui-util.js): the unit in which a column's
   lengths of time are given, the steps of the calendar, the ticks of an
   axis and the bins of a histogram.

   A date is a number of milliseconds since 1970 (UTC), and a length of time
   a number of milliseconds too. An axis of either is an axis of numbers,
   with ticks that the page sets (smui-axis.js): Plotly's own axes of dates
   read a number in the browser's time zone.

   A step is what lies between two ticks, or the width of a bin: a number of
   milliseconds, or 'M3' for three calendar months ('M12' is a year). Steps
   of whole days begin at midnight, those of several days on a Sunday, and
   those of months on the first of a month: every third from January, every
   twelfth in January.
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { isDate, isSpan, formatDate, fmtSpan, SPAN_UNITS } = SM.util;

  const SECOND = 1000, MINUTE = 60000, HOUR = 3600000, DAY = 86400000, MONTH = 30.436875 * DAY;
  const MOST = 1500;              // ticks worked out for an axis, at most (of three times what it shows)

  /* ---- a column's formats ------------------------------------------------------ */
  const SPANS = Object.fromEntries(Object.keys(SPAN_UNITS).map((unit) => [unit, Object.freeze({ kind: 'span', unit })]));

  // What lies between a column's first and last value, kept until some table changes.
  const reaches = new WeakMap();
  function reachOf(c) {
    if (!c.values) return NaN;
    const got = reaches.get(c), now = SM.table && SM.table.changes ? SM.table.changes() : 0;
    if (got && got.values === c.values && got.now === now) return got.reach;
    let lo = Infinity, hi = -Infinity;
    for (const v of c.values) if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const reach = lo <= hi ? hi - lo : NaN;
    reaches.set(c, { values: c.values, now, reach });
    return reach;
  }

  /* The format of the lengths of time in a column of dates: days, and for
     one of dates and times by what lies between its first and its last
     value: days from three days on, then hours, minutes and seconds. */
  function spanOf(c) {
    const r = c.format.kind === 'date' ? NaN : reachOf(c);
    return SPANS[!(r < 3 * DAY) ? 'day' : r >= 3 * HOUR ? 'h' : r >= 3 * MINUTE ? 'min' : 's'];
  }

  // The format of the dates worked out from such a column: with thousandths of a second where it is a matter of minutes.
  const shownAs = (c) => (c.format.kind === 'datetime' && reachOf(c) < 10 * MINUTE ? { kind: 'datetime', fine: true } : c.format);

  /* How wide the text of a field has to be for the dates of a column, in em:
     2024-03-01 12:30:45, or 2024-03-01 12:30 where they are shown as a
     statistic of a column of days (stat); 0 for any other column, whose
     numbers fit into a field as it is. And the style that gives a field that
     width, within what there is, or takes it back. */
  const fieldEm = (c, stat = false) => (c && isDate(c.format) ? (stat && c.format.kind === 'date' ? 9 : 10.6) : 0);
  const fieldStyle = (c, stat = false) => { const em = fieldEm(c, stat); return em ? { boxSizing: 'border-box', width: `calc(${em}em + 14px)`, maxWidth: '100%' } : { boxSizing: '', width: '', maxWidth: '' }; };

  /* ---- steps --------------------------------------------------------------------- */
  const monthsIn = (step) => (typeof step === 'string' ? Number((/^M([1-9]\d*)$/.exec(step) || [])[1]) || 0 : 0);
  const lengthOf = (step) => (monthsIn(step) ? monthsIn(step) * MONTH : step);       // (of months, on average)
  const isStep = (step) => monthsIn(step) > 0 || (typeof step === 'number' && Number.isFinite(step) && step > 0);
  const SUNDAY = 946771200000;    // 2000-01-02
  const monthNo = (ms) => { const d = new Date(ms); return 12 * d.getUTCFullYear() + d.getUTCMonth(); };
  const monthStart = (no) => { const d = new Date(0); d.setUTCFullYear(Math.floor(no / 12), ((no % 12) + 12) % 12, 1); return d.getTime(); };

  // The last beginning of a step up to v, or the one so many steps after it.
  function stepDate(v, step, by = 0) {
    const m = monthsIn(step);
    if (m) return monthStart((Math.floor(monthNo(v) / m) + by) * m);
    const from = step > DAY && step % DAY === 0 ? SUNDAY : 0;
    return from + (Math.floor((v - from) / step) + by) * step;
  }

  // So many steps after a date of any kind: of months, the same day of the month, or the last where it has no such day.
  function stepFrom(v, step, k) {
    const m = monthsIn(step);
    if (!m) return v + k * step;
    const no = monthNo(v), first = monthStart(no + k * m);
    return Math.min(first + (v - monthStart(no)), monthStart(no + k * m + 1) - DAY + (((v % DAY) + DAY) % DAY));
  }

  // 7 days, 6 h, 3 months, 1 year
  function stepText(step) {
    const m = monthsIn(step), n = m % 12 === 0 ? m / 12 : m;
    if (m) return `${n} ${m % 12 === 0 ? 'year' : 'month'}${n === 1 ? '' : 's'}`;
    return fmtSpan(step, { unit: Object.keys(SPAN_UNITS).find((u) => step % SPAN_UNITS[u][0] === 0) || 's' }, { sig: 7 });
  }

  const WORDS = [[/^d(ays?)?$/, DAY], [/^w(eeks?)?$/, 7 * DAY], [/^h(rs?|ours?)?$/, HOUR], [/^min(s|utes?)?$/, MINUTE], [/^s(ecs?|econds?)?$/, SECOND], [/^(ms|milliseconds?)$/, 1], [/^months?$/, 'M1'], [/^quarters?$/, 'M3'], [/^y(rs?|ears?)?$/, 'M12']];
  // "7", "7 days", "month", "-1.5 h" as [a number, its unit]; a number alone has the unit given. Null for another text.
  function parts(text, unit) {
    const m = /^([-+−]?(?:\d+(?:[.,]\d*)?|[.,]\d+)?)\s*([a-z]*)$/i.exec(String(text).trim());
    if (!m || (!m[1] && !m[2]) || /^[-+−]$/.test(m[1])) return null;
    const word = m[2] ? WORDS.find(([re]) => re.test(m[2].toLowerCase())) : [null, unit];
    return word ? [m[1] ? Number(m[1].replace('−', '-').replace(',', '.')) : 1, word[1]] : null;
  }

  // A step as it is typed: 7 (days), 6 h, 1 month, 2 years. NaN for a text that is none.
  function readStep(text, unit = 'day') {
    const p = parts(text, SPAN_UNITS[unit][0]);
    if (!p || !(p[0] > 0)) return NaN;
    if (typeof p[1] === 'number') return p[0] * p[1];
    const months = p[0] * monthsIn(p[1]);
    return Number.isInteger(months) ? `M${months}` : NaN;
  }

  // A length of time as it is typed, in milliseconds: 12.5 (of the unit), 6 h, -30 min. NaN for a text that is none.
  function readSpan(text, unit = 'day') {
    const p = parts(text, SPAN_UNITS[unit][0]);
    return p && typeof p[1] === 'number' ? p[0] * p[1] : NaN;
  }

  /* ---- ticks ---------------------------------------------------------------------- */
  const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, ...[1, 2, 5, 10, 15, 30].map((s) => s * SECOND), ...[1, 2, 5, 10, 15, 30].map((m) => m * MINUTE), ...[1, 2, 3, 6, 12].map((h) => h * HOUR),
    DAY, 2 * DAY, 3 * DAY, 7 * DAY, 14 * DAY, 'M1', 'M2', 'M3', 'M6', ...[1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].map((y) => `M${12 * y}`)];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // The room, in pixels, that a tick of each step takes along an axis with its text, and one across it.
  const roomFor = (letter, step) => (letter === 'y' ? 34 : monthsIn(step) % 12 === 0 && monthsIn(step) ? 46 : monthsIn(step) ? 66 : step >= DAY ? 56 : step >= MINUTE ? 52 : step >= SECOND ? 66 : 84);

  /* The texts of ticks, as an axis of dates has them: the year, the month and
     the year, or the day, or the time of day, with the year or the day under
     the first tick on show (the first from lo on) and where it changes. */
  function tickTexts(vals, lo, step = null) {
    const every = (size) => vals.every((v) => v % size === 0), day = every(DAY), months = day && vals.every((v) => new Date(v).getUTCDate() === 1) && (monthsIn(step) > 0 || vals.length > 1);
    const years = months && vals.every((v) => new Date(v).getUTCMonth() === 0) && (monthsIn(step) % 12 === 0 || !step);
    const minutes = every(MINUTE), seconds = every(SECOND), shown = vals.findIndex((v) => v >= lo - 0.5);
    let last = null;
    return vals.map((v, i) => {
      const d = new Date(v), year = String(d.getUTCFullYear()), of = `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
      if (years) return year;
      if (months) return `${MONTHS[d.getUTCMonth()]} ${year}`;
      const clock = formatDate(v, 'datetime').slice(11), text = day ? of : minutes ? clock.slice(0, 5) : seconds ? clock : `${clock}.${String(d.getUTCMilliseconds()).padStart(3, '0')}`;
      const head = day ? year : `${of}, ${year}`, said = head !== last || i === shown;
      last = head;
      return said ? `${text}<br>${head}` : text;
    });
  }

  // The ticks from lo to hi: at each step, or at each from a start of their own (steps of months: from the first of a month on).
  function ticksFrom(lo, hi, step, start = null) {
    const m = monthsIn(step), out = [];
    let at;
    if (start == null) at = (k) => stepDate(lo, step, k);
    else if (m) { const no = monthNo(start) + (monthStart(monthNo(start)) < start ? 1 : 0), k0 = Math.floor((monthNo(lo) - no) / m); at = (k) => monthStart(no + (k0 + k) * m); }
    else { const k0 = Math.floor((lo - start) / step); at = (k) => start + (k0 + k) * step; }
    for (let k = 0; out.length < MOST; k++) { const v = at(k); if (!(v <= hi)) break; if (v >= lo) out.push(v); }
    return out;
  }

  /* The ticks of an axis of dates that shows lo to hi over so many pixels,
     worked out for three times that: { step, lo, hi, tickvals, ticktext,
     first (the first tick on show, where it has the year or the day under
     it; else null) }. own: the ticks as Axis Settings has them, { step,
     start }. Null where the axis goes beyond the years that dates have. */
  function dateTicks(letter, lo, hi, length, { own = null, format = null, log = false } = {}) {
    const wide = Math.max(hi - lo, 1), least = -62135596800000 + 3 * wide, most = 253402300800000 - 3 * wide;
    if (!(lo > least && hi < most)) return null;
    let step = own ? own.step : null, tickvals;
    if (log && !own && hi > 1.5 * lo) {
      // (the tens of years first, then what there is room for between them)
      const px = letter === 'y' ? 34 : 70, at = (v) => (length * Math.log(v)) / Math.log(Math.max(hi / lo, 1 + 1e-9));
      tickvals = [];
      for (const s of STEPS.slice().reverse()) {
        if (wide / lengthOf(s) > 200 || (tickvals.filter((v) => v >= lo && v <= hi).length > 2 && lengthOf(s) < DAY)) break;
        for (const v of ticksFrom(lo, hi, s)) if (tickvals.every((u) => Math.abs(at(u) - at(v)) >= px)) tickvals.push(v);
      }
      tickvals.sort((a, b) => a - b);
      return { step: tickvals.join(), lo, hi, first: null, vals: tickvals, tickvals, ticktext: tickTexts(tickvals, lo) };
    }
    if (!own) {
      const from = format && format.kind === 'date' && wide >= 2 * DAY ? STEPS.indexOf(DAY) : 0;       // (a column without times of day: its days, where there are some)
      for (const ease of [1, 0.8, 0.65]) {
        step = STEPS.slice(from).find((s) => (length * lengthOf(s)) / wide >= ease * roomFor(letter, s)) || STEPS[STEPS.length - 1];
        if (ticksFrom(lo, hi, step).length > 1) break;
      }
    }
    const room = Math.max(wide, lengthOf(step));
    tickvals = ticksFrom(lo - room, hi + room, step, own ? own.start : null);
    const ticktext = tickTexts(tickvals, lo, step);
    return { step, lo: lo - room, hi: hi + room, first: ticktext.some((s) => s.includes('<br>')) ? tickvals.find((v) => v >= lo - 0.5) : null, tickvals, ticktext };
  }

  /* The step of lengths of time in a unit, a number of milliseconds: about so
     long, or no shorter: 1, 2 and 5 with their tens, and of hours, minutes
     and seconds what a clock has. */
  const CLOCK = { h: [1, 2, 3, 6, 12, 24, 48], min: [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440], s: [1, 2, 5, 10, 15, 30, 60, 120, 300, 600] };
  function spanSteps(raw, unit) {
    const size = SPAN_UNITS[unit][0], x = Math.max(raw / size, 1e-9), p = 10 ** Math.floor(Math.log10(x)), tens = [0.5, 1, 2, 5, 10].map((m) => +(m * p).toPrecision(1));
    const of = CLOCK[unit] && x > 0.5 && x <= CLOCK[unit][CLOCK[unit].length - 1] ? CLOCK[unit] : tens;
    return of.map((n) => n * size);
  }

  // The ticks of an axis of lengths of time: at the steps of their unit, written in it.
  function spanTicks(letter, lo, hi, length, { own = null, format, log = false }) {
    const wide = Math.max(hi - lo, 1e-6), need = letter === 'y' ? 34 : 66, says = (vals) => vals.map((v) => fmtSpan(v, format));
    if (log && !own) {
      const px = letter === 'y' ? 24 : 58, at = (v) => (length * Math.log(v)) / Math.log(Math.max(hi / lo, 1 + 1e-9)), size = SPAN_UNITS[format.unit][0], vals = [];
      for (const m of [1, 5, 2]) for (let k = Math.floor(Math.log10(lo / size)); k <= Math.log10(hi / size); k++) { const v = +(m * 10 ** k).toPrecision(1) * size; if (v >= lo && v <= hi && vals.every((u) => Math.abs(at(u) - at(v)) >= px)) vals.push(v); }
      vals.sort((a, b) => a - b);
      return { step: vals.join(), lo, hi, vals, tickvals: vals, ticktext: says(vals) };
    }
    let step = own ? own.step : null;
    if (!own) for (const ease of [1, 0.8, 0.65]) {
      const raw = (ease * wide * need) / Math.max(length, 1);
      step = spanSteps(raw, format.unit).find((s) => s >= raw * (1 - 1e-9));
      if (Math.floor(hi / step + 1e-9) > Math.ceil(lo / step - 1e-9)) break;                        // (two ticks or more)
    }
    const start = own ? own.start : 0, room = Math.max(wide, step), vals = [];
    for (let k = Math.ceil((lo - room - start) / step - 1e-9); vals.length < MOST && start + k * step <= hi + room; k++) vals.push(+(start + k * step).toPrecision(12));
    return { step, lo: lo - room, hi: hi + room, tickvals: vals, ticktext: says(vals) };
  }

  /* ---- bins ------------------------------------------------------------------------- */
  /* Bins from the least value to the largest, about k of them or of the step
     given: { start, end, size, step }, and edges, the borders of the bins,
     where they are of different widths (calendar months; size is then their
     mean width). equal: only bins of one width. */
  function bins(lo, hi, k, format, { step = null, equal = false } = {}) {
    if (isSpan(format)) {
      const raw = (hi - lo) / k, size = step || spanSteps(raw || SPAN_UNITS[format.unit][0], format.unit).reduce((a, b) => (Math.abs(Math.log(b / raw)) < Math.abs(Math.log(a / raw)) ? b : a));
      const start = Math.floor(lo / size + 1e-9) * size, n = Math.max(1, Math.floor((hi - start) / size + 1e-9) + 1);
      return { start, end: start + n * size, size, step: size };
    }
    if (!step) {
      const dated = format && format.kind === 'date', raw = Math.max((hi - lo) / k, dated ? DAY : 1);
      if (hi === lo) step = dated || lo % DAY === 0 ? DAY : lo % HOUR === 0 ? HOUR : MINUTE;
      else step = [...STEPS.filter((s) => s !== 3 * DAY && !(dated && lengthOf(s) < DAY) && !(equal && monthsIn(s))), ...(equal ? [28, 91, 182, 364, 728, 1820, 3640].map((d) => d * DAY) : [])]
        .reduce((a, b) => (Math.abs(Math.log(lengthOf(b) / raw)) < Math.abs(Math.log(lengthOf(a) / raw)) ? b : a));
    }
    const edges = [stepDate(lo, step)];
    for (let j = 1; edges[edges.length - 1] <= hi && j < 100000; j++) edges.push(stepDate(lo, step, j));
    const start = edges[0], end = edges[edges.length - 1];
    return monthsIn(step) ? { start, end, size: (end - start) / (edges.length - 1), step, edges } : { start, end, size: step, step };
  }

  SM.dates = Object.freeze({ DAY, spanOf, shownAs, fieldEm, fieldStyle, monthsIn, isStep, lengthOf, stepDate, stepFrom, stepText, readStep, readSpan, ticksFrom, dateTicks, spanTicks, tickTexts, bins });
}(typeof self !== 'undefined' ? self : this));

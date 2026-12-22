/* ==========================================================================
   THE DEPARTURE BOARDS: WHAT SL'S SERVICES ANSWER

   Two services on Trafiklab, both open, CORS-enabled and keyless:

     SL Transport         transport.integration.sl.se/v1/sites/{id}/departures
       the next departures from a station, three at the most per line and
       direction however wide the window asked for
     SL Journey-planner   journeyplanner.integration.sl.se/v2/trips
       trips from one station to another: when a train is at the far end,
       every stop on the way, the trains after the three, and what else goes
       when no train does

   This file asks them and turns their answers into departures the boards can
   list. A departure is the same thing whichever of the two it comes from:

     key           which train on which day: '2266@202612222045', its number
                   and its timetabled Swedish minute here
     number        the train number, by which the services, the planner and
                   Trafikverket's positions all name a train
     line, destination, directionCode, platform
     scheduled, expected   Dates; delayMin, whole minutes between them
     state         SL's word for it: EXPECTED, ATSTOP, CANCELLED, ...
     live          whether the time is a forecast or only the timetable's
     deviations    [{ message, level, consequence }]

   No page in it: resources/tests/site/test-sl-data.js runs it in Node.
   One global, KVOT_SL_DATA; it needs KVOT_SL_TIME.
   ========================================================================== */
(function (root, factory) {
  const time = root.KVOT_SL_TIME || (typeof require === 'function' ? require('./sl-time.js') : null);
  const api = factory(time);
  root.KVOT_SL_DATA = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function (TIME) {
  'use strict';

  const DEPARTURES = 'https://transport.integration.sl.se/v1/sites';
  const PLANNER = 'https://journeyplanner.integration.sl.se/v2/trips';

  /* ── Asking ─────────────────────────────────────────────────────────────── */

  const wait = (ms) => new Promise((done) => setTimeout(done, ms));

  /*
    One question, and its answer as JSON.

    SL's departures refuse a few requests in a hundred with HTTP 429 and no
    pattern to it: 2 of 55 at the boards' own pace on 22 December 2026, on two
    stations at once, where fifteen in a row within three seconds were all
    answered; and most of them on 27 September, everybody's. So a refusal says
    little about the next request, and what matters is asked for again a
    moment later (tries). A request that gets no answer at all is given up
    after `patience`: without that, one lost on a bad connection held up every
    refresh after it.
  */
  async function ask(url, { tries = 1, patience = 12000 } = {}) {
    for (let n = 1; ; n++) {
      const giveUp = typeof AbortController === 'function' ? new AbortController() : null;
      let late = false;
      const timer = giveUp && setTimeout(() => { late = true; giveUp.abort(); }, patience);
      try {
        const res = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: giveUp ? giveUp.signal : undefined });
        if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
        return await res.json();
      } catch (err) {
        const failure = late ? new Error(`no answer in ${Math.round(patience / 1000)} s`) : err;
        /* 400 and 404 would be answered the same again. */
        const worth = !failure.status || failure.status === 429 || failure.status >= 500;
        if (n >= tries || !worth) throw failure;
      } finally {
        if (timer) clearTimeout(timer);
      }
      await wait(600 * n * (0.75 + Math.random() / 2));
    }
  }

  /* ── One train, three services ──────────────────────────────────────────── */

  /*
    A train is the same train everywhere by its number. SL's journey.id is the
    date followed by the five-digit advertised train number, and Trafikverket
    keys its positions by exactly that number: journey "2026091302272" is
    train 2272 on 13 September 2026. Checked against live data from both at
    once: 16 of 23 journeys matched a position, and the seven that did not had
    not departed yet.
  */
  function trainNumberOf(journeyId) {
    const s = String(journeyId == null ? '' : journeyId);
    return /^\d{13}$/.test(s) ? String(parseInt(s.slice(8), 10)) : null;
  }
  /* The journey planner's trip id ends in the same five digits:
     "9015001004002243" is train 2243. Checked against the departures API on
     both boards' trains, and on a metro train running late, whose two
     forecasts agreed to the second. */
  function tripNumberOf(tripId) {
    const s = String(tripId == null ? '' : tripId);
    return /^\d{10,}$/.test(s) ? String(parseInt(s.slice(-5), 10)) : null;
  }
  /* The planner names a stop by the global id the departures API lists
     beside every site: 9091001000 followed by the site id in six digits
     (all 6,501 sites follow it). */
  const stopGid = (siteId) => '9091001000' + String(siteId).padStart(6, '0');

  function keyOf(number, line, scheduled) {
    const p = scheduled ? TIME.planner(scheduled) : { date: '', time: '' };
    return `${number || 'line' + line}@${p.date}${p.time}`;
  }

  const minutesLate = (scheduled, expected) =>
    (scheduled && expected ? Math.round((expected - scheduled) / 60000) : 0);

  /* ── The departures ─────────────────────────────────────────────────────── */

  const departuresUrl = (siteId, forecast) =>
    `${DEPARTURES}/${siteId}/departures?transport=TRAIN&forecast=${forecast}`;

  /** One departure as SL Transport lists it. `near` is now. */
  function departure(raw, near) {
    const scheduled = TIME.parse(raw.scheduled, near);
    const expected = TIME.parse(raw.expected, near) || scheduled;
    const line = raw.line?.designation ?? '';
    const journeyId = raw.journey?.id ?? null;
    const number = trainNumberOf(journeyId);
    return {
      key: keyOf(number, line, scheduled),
      number, journeyId, line,
      destination: raw.destination ?? '',
      directionCode: raw.direction_code ?? null,
      platform: raw.stop_point?.designation ?? '',
      scheduled, expected,
      delayMin: minutesLate(scheduled, expected),
      state: raw.state || 'EXPECTED',
      journeyState: raw.journey?.state || '',
      prediction: raw.journey?.prediction_state || '',
      /* A train that has not set out yet has no prediction: its expected time
         is the timetable's, whatever the train is going to do. */
      live: !!raw.journey?.prediction_state || minutesLate(scheduled, expected) !== 0,
      deviations: (raw.deviations || []).map((d) => ({
        message: d.message || '',
        level: d.importance_level ?? 0,
        consequence: d.consequence || '',
      })),
    };
  }

  /* ── The planner ────────────────────────────────────────────────────────── */

  /**
   * A question to the journey planner.
   *
   * @param {number} from,to    site ids
   * @param {Date|number} at    the minute the trips are to leave from, or arrive by
   * @param {boolean} [arrive]  `at` is when to be there
   * @param {number} [changes]  0 for the direct trains
   */
  function plannerUrl({ from, to, at, arrive = false, changes = 0 }) {
    const when = TIME.planner(at);
    const q = new URLSearchParams({
      type_origin: 'any', name_origin: stopGid(from),
      type_destination: 'any', name_destination: stopGid(to),
      /* The planner's maximum: four is refused. */
      calc_number_of_trips: '3',
      max_changes: String(changes),
      /* From the minute asked for on. By default it adds the trip before,
         which here is a train that has already gone. */
      calc_one_direction: 'true',
      /* No drawing of the route: it was two thirds of the answer. */
      gen_c: 'false',
      itd_date: when.date, itd_time: when.time,
    });
    if (arrive) q.set('itd_trip_date_time_dep_arr', 'arr');
    return `${PLANNER}?${q}`;
  }

  /* The train a leg rides, by number; a walk between platforms has none. */
  const numberOf = (leg) => (leg && leg.transportation
    ? tripNumberOf(leg.properties?.tripId ?? leg.transportation.properties?.RealtimeTripId) : null);

  /** The direct rides in an answer, by train number, in the order they go. */
  function rides(answer) {
    const found = new Map();
    for (const j of (answer && answer.journeys) || []) {
      const legs = (j.legs || []).filter(numberOf);
      /* One train all the way, or it is not a trip on one of these trains. */
      if (legs.length === 1) found.set(numberOf(legs[0]), legs[0]);
    }
    return found;
  }

  const ms = (iso) => { const t = TIME.parse(iso); return t ? +t : NaN; };

  /** A ride's running time as forecast and as timetabled, in ms; null if it has neither. */
  function runningTimes(leg) {
    const o = leg.origin || {}, e = leg.destination || {};
    const planned = ms(e.arrivalTimePlanned) - ms(o.departureTimePlanned);
    const forecast = ms(e.arrivalTimeEstimated) - ms(o.departureTimeEstimated);
    const sane = (t) => Number.isFinite(t) && t > 0 && t < 6 * 3600 * 1000;
    if (!sane(planned) && !sane(forecast)) return null;
    /* The forecast is missing when the planner has no live data for the
       train; the timetable then stands in for it. */
    return { run: sane(forecast) ? forecast : planned, runPlanned: sane(planned) ? planned : forecast };
  }

  const cancelledLeg = (leg) => (leg.realtimeStatus || []).some((s) => /CANCEL/i.test(s));

  /** A ride as a departure, for the trains the departures API does not list yet. */
  function departureOf(leg, directionCode = null) {
    const o = leg.origin || {}, line = String(leg.transportation?.disassembledName ?? '');
    const scheduled = TIME.parse(o.departureTimePlanned);
    const expected = TIME.parse(o.departureTimeEstimated) || scheduled;
    const number = numberOf(leg);
    const live = (leg.realtimeStatus || []).includes('MONITORED');
    return {
      key: keyOf(number, line, scheduled),
      number, journeyId: null, line,
      destination: leg.transportation?.destination?.name ?? '',
      directionCode,
      platform: o.properties?.platformName || (o.type === 'platform' ? o.disassembledName : '') || '',
      scheduled, expected,
      delayMin: minutesLate(scheduled, expected),
      state: cancelledLeg(leg) ? 'CANCELLED' : 'EXPECTED',
      journeyState: '', prediction: live ? 'NORMAL' : '',
      live, deviations: [],
      planned: true,
    };
  }

  /* What a leg is ridden on, by the planner's product class (its own names
     are Swedish). */
  const VEHICLE = { 0: 'train', 1: 'train', 2: 'metro', 4: 'tram', 5: 'bus', 9: 'ferry', 10: 'bus', 14: 'train', 19: 'bus' };

  /**
   * Trips with changes, each reduced to what a line of text can say.
   *
   * @returns {{ leaves: Date, arrives: Date, rides: { on: string, from: string, to: string, leaves: Date }[] }[]}
   *   in the order they arrive
   */
  function ways(answer) {
    const found = [];
    for (const j of (answer && answer.journeys) || []) {
      const legs = (j.legs || []).filter((l) => l.transportation && l.transportation.disassembledName);
      if (!legs.length || legs.some(cancelledLeg)) continue;
      const name = (stop) => stop.parent?.disassembledName || stop.disassembledName || stop.name || '';
      const time = (stop, what) => TIME.parse(stop[what + 'Estimated']) || TIME.parse(stop[what + 'Planned']);
      const taken = legs.map((l) => ({
        on: `${VEHICLE[l.transportation.product?.class] || 'line'} ${l.transportation.disassembledName}`,
        from: name(l.origin), to: name(l.destination), leaves: time(l.origin, 'departureTime'),
      }));
      const arrives = time(legs[legs.length - 1].destination, 'arrivalTime');
      if (taken[0].leaves && arrives) found.push({ leaves: taken[0].leaves, arrives, rides: taken });
    }
    return found.sort((a, b) => a.arrives - b.arrives || b.leaves - a.leaves);
  }

  /* ── The states ─────────────────────────────────────────────────────────── */

  /* The states a departure can be in, and what the board says about each.
     From the spec's departureStateEnum; the ones the API actually produced in
     a 600-departure sample were EXPECTED and ATSTOP, with real delays arriving
     as expected > scheduled rather than as a state. The rest are kept so a
     rare one reads as words rather than as an upper-case token. */
  const STATE_LABEL = {
    EXPECTED: null,
    NOTEXPECTED: 'Not confirmed',
    NOTCALLED: 'Not calling here',
    ATSTOP: 'At the platform',
    BOARDING: 'Boarding',
    BOARDINGCLOSED: 'Doors closed',
    DEPARTED: 'Departed',
    PASSED: 'Departed',
    ASSUMEDDEPARTED: 'Departed',
    MISSED: 'Departed',
    CANCELLED: 'Cancelled',
    INHIBITED: 'Cancelled',
    REPLACED: 'Replaced',
  };
  const GONE = new Set(['DEPARTED', 'PASSED', 'ASSUMEDDEPARTED', 'MISSED', 'NOTCALLED']);
  const CANCELLED = new Set(['CANCELLED', 'INHIBITED']);
  const AT_PLATFORM = new Set(['ATSTOP', 'BOARDING', 'BOARDINGCLOSED']);
  const gone = (d) => GONE.has(d.state);
  const cancelled = (d) => CANCELLED.has(d.state);
  const atPlatform = (d) => AT_PLATFORM.has(d.state);

  /* ── The list ───────────────────────────────────────────────────────────── */

  /** The departures API's list and the planner's later trains, each train once, in the order they go. */
  function merged(listed, later) {
    const all = new Map();
    for (const d of later) all.set(d.key, d);
    /* What the departures API says of a train stands before what the planner
       said of it a while ago. */
    for (const d of listed) all.set(d.key, d);
    return [...all.values()].sort((a, b) => a.expected - b.expected || a.scheduled - b.scheduled);
  }

  /* ── A train in an address ──────────────────────────────────────────────── */

  /*
    An address that opens the page on one train, solna.html#train=2266@202612222045:
    its number and its timetabled Swedish minute here, which is all the planner
    has to be asked to find it, before it has left and after.
  */
  const addressOf = (d) => (d.number && d.scheduled ? `#train=${d.key}` : '');
  function readAddress(hash) {
    const m = /^#?train=(\d{1,5})@(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(String(hash || ''));
    if (!m) return null;
    const [, number, y, mo, d, h, mi] = m;
    const scheduled = TIME.parse(`${y}-${mo}-${d}T${h}:${mi}:00`);
    /* 31 February is a string of digits, not a day. */
    if (!scheduled || `${y}${mo}${d}${h}${mi}` !== Object.values(TIME.planner(scheduled)).join('')) return null;
    return { key: `${parseInt(number, 10)}@${y}${mo}${d}${h}${mi}`, number: String(parseInt(number, 10)), scheduled };
  }

  return {
    ask, trainNumberOf, tripNumberOf, stopGid, keyOf,
    departuresUrl, departure, plannerUrl, numberOf, rides, runningTimes, departureOf, ways,
    STATE_LABEL, gone, cancelled, atPlatform,
    merged, addressOf, readAddress,
  };
}));

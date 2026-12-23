/*
  A small world of commuter trains, for the tests of the SL boards.

  Put into a page before its own scripts (Page.addScriptToEvaluateOnNewDocument),
  it answers what the boards ask of SL and of the site's Worker, from one
  timetable and one clock: the same train is in the departures of every station
  it calls at, in the planner's journeys and among the live positions, at the
  place its times put it. Nothing is asked of the network.

  The clock is the test's: window.__sl.set('2026-12-22T17:30:00') puts it there,
  in Stockholm's time, and it stands still until it is set again or, after
  __sl.run(), goes on from there at the real pace. The page sees it in Date and
  nowhere else: timers keep the browser's own time.

  What a test may change, before the page loads (window.__slSetup) or after:

    late       { '2253': 7 }           minutes behind the timetable, all the way
    cancelled  ['2255', '2257:trips']  trains that are not run; the second is one of which
                                       only the planner says so ('2257:departures': only
                                       the departures)
    silent     ['2257'] or true        trains that send no position (true: none does)
    fixes      { '2251': { speed: 1 } }   what a train's position says in place of the truth
    seats      { '2253': 'FEW_SEATS' } how full the planner says a train is
    short      ['2253']                short trains
    platform   { '2253:9509': '4' }    a platform that is not the planned one, by train and site
    notices    [...]                   what the notices' API answers
    infos      { '2253': [...] }       what the planner says of a train
    forgotten  ['2253']                trains of which the planner has the timetable
                                       only, as of one that has finished
    ways       [...]                   the journeys with changes, asked for with max_changes above 0
    fail       { departures: 2 }       the next so many answers of a kind are 429;
               { 'departures:9509': 2 }   of one station's
    empty      { departures: 2 }       the next so many answers of a kind, or of one station's,
                                       are 200 with nothing in them: what SL's departures
                                       service gives now and then when it has too much to do
    hang       ['trips']               kinds whose answers never come
    calls      { departures: 0, ... }  how many of each kind have been asked
    asked      [url, ...]              every address asked
*/
(function (global) {
  'use strict';
  const RealDate = Date, realFetch = global.fetch;

  /* site (SL's number for a station, as the boards use it), stop area, name in
     the departures and in the planner, the platform's place as the planner has
     it, where the trains stand there as they report it (seen on 2026-12-22, some
     tens of metres from that), platform north and south. */
  const STATIONS = {
    6086: { area: 5007, name: 'Uppsala C', at: [59.858479, 17.64867], stands: [59.8580, 17.6481], north: '1', south: '3' },
    6092: { area: 5006, name: 'Knivsta', at: [59.72615, 17.786256], stands: [59.7252, 17.7872], north: '1', south: '2' },
    9511: { area: 5001, name: 'Arlanda C', planner: 'Arlanda central', at: [59.649382, 17.928523], stands: [59.6493, 17.9289], north: '1', south: '2' },
    9500: { area: 5111, name: 'Märsta', at: [59.62783, 17.86086], north: '1', south: '2' },
    9502: { area: 5101, name: 'Upplands Väsby', at: [59.52155, 17.89948], stands: [59.5210, 17.8992], north: '1', south: '2' },
    9503: { area: 5091, name: 'Rotebro', at: [59.476571, 17.914087], stands: [59.4762, 17.9143], north: '4', south: '3' },
    9504: { area: 5081, name: 'Norrviken', at: [59.45802, 17.92457], stands: [59.4585, 17.9244], north: '4', south: '3' },
    9505: { area: 5071, name: 'Häggvik', at: [59.443559, 17.933167], stands: [59.4432, 17.9334], north: '4', south: '3' },
    9506: { area: 5061, name: 'Sollentuna', at: [59.428019, 17.948833], stands: [59.4279, 17.9490], north: '4', south: '3' },
    9507: { area: 5051, name: 'Helenelund', at: [59.409423, 17.961994], stands: [59.4085, 17.9630], north: '4', south: '3' },
    9508: { area: 5041, name: 'Ulriksdal', at: [59.379891, 18.00107], stands: [59.3798, 18.0011], north: '3', south: '2' },
    9509: { area: 5031, name: 'Solna', at: [59.366519, 18.009542], stands: [59.3660, 18.0099], north: '3', south: '2' },
    9117: { area: 5021, name: 'Stockholm Odenplan', at: [59.342948, 18.049866], stands: [59.3434, 18.0459], north: '2', south: '1' },
    9325: { area: 6031, name: 'Sundbyberg', at: [59.360744, 17.97164], north: '2', south: '3' },
    1080: { area: 5011, name: 'Stockholm City', at: [59.331054, 18.059263], stands: [59.3311, 18.0592], north: '2', south: '1' },
  };
  /* Minutes from the first stop to each, southbound, as SL's planner had them
     on 2026-12-22 as far as Solna; a train stands half a minute at a stop. */
  const LINES = {
    40: { south: 'Södertälje centrum', north: 'Uppsala C', first: 26, every: 30, number: 2200,
      stops: [[6086, 0], [6092, 10], [9511, 18], [9502, 28], [9503, 32], [9504, 34], [9505, 37], [9506, 40], [9507, 43], [9508, 46], [9509, 48], [9117, 52], [1080, 55]] },
    41: { south: 'Södertälje centrum', north: 'Märsta', first: 6, every: 15, number: 2600,
      stops: [[9500, 0], [9502, 7], [9503, 11], [9504, 13], [9505, 16], [9506, 19], [9507, 22], [9508, 25], [9509, 27], [9117, 31], [1080, 34]] },
    43: { south: 'Nynäshamn', north: 'Bålsta', first: 1, every: 30, number: 2800, stops: [[9325, 0], [9117, 5], [1080, 8]] },
  };
  /* How far the rails run to the side of the straight line between two
     stations: part of the way south, and km to the left of it (to the right
     below nought). From places the trains told on 2026-12-22. The boards draw
     the line straight, and have to know their trains where the rails are not. */
  const BENDS = {
    '6086-6092': [[0.2, 0.95], [0.35, 1.52], [0.55, 1.62], [0.65, 1.05], [0.8, 0.35]],
    '6092-9511': [[0.2, -1.1], [0.4, -1.97], [0.5, -1.83], [0.67, 0], [0.83, 1.37]],
    '9511-9502': [[0.25, -0.2], [0.43, -1.05], [0.65, -0.84], [0.9, -0.05]],
    '9509-9117': [[0.2, -0.2], [0.4, -0.64], [0.7, -0.91], [0.8, -0.78]],
  };
  const DWELL_MS = 30000, MINUTE = 60000, DAY = 86400000;

  /* Stockholm's clock. The offset is the one in force at that moment. */
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  function wall(ms) {
    const p = {};
    for (const { type, value } of parts.formatToParts(ms)) p[type] = value;
    return p;
  }
  const localText = (ms) => { const p = wall(ms); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`; };
  function instant(text) {
    const asUtc = RealDate.parse(text + 'Z');
    const offset = (ms) => RealDate.parse(localText(ms) + 'Z') - ms;
    let ms = asUtc - offset(asUtc);
    return asUtc - offset(ms);
  }
  const midnight = (ms) => instant(localText(ms).slice(0, 10) + 'T00:00:00');

  let base = instant('2026-12-22T17:30:00'), since = 0, running = false;
  const now = () => (running ? base + Math.round(performance.now() - since) : base);

  function FakeDate(...args) {
    if (!new.target) return new RealDate(now()).toString();
    return args.length ? new RealDate(...args) : new RealDate(now());
  }
  FakeDate.prototype = RealDate.prototype;
  FakeDate.now = now; FakeDate.parse = RealDate.parse; FakeDate.UTC = RealDate.UTC;
  global.Date = FakeDate;

  const world = global.__sl = Object.assign({
    late: {}, cancelled: [], silent: [], seats: {}, short: [], platform: {}, notices: [], infos: {}, forgotten: [], ways: [], fail: {}, empty: {}, hang: [],
    calls: { departures: 0, trips: 0, positions: 0, notices: 0 }, asked: [],
    now, instant, localText,
    set(text) { base = typeof text === 'number' ? text : instant(text); since = performance.now(); },
    run() { base = now(); since = performance.now(); running = true; },
    stop() { base = now(); running = false; },
    /* That number's train of yesterday, of today and of tomorrow. */
    trains(number) { return allTrains().filter((t) => t.number === String(number)); },
  }, global.__slSetup || {});
  if (global.__slSetup && global.__slSetup.at) world.set(global.__slSetup.at);

  /* Every train of yesterday's, today's and tomorrow's traffic, with its times. */
  let made = null, madeFor = null;
  function allTrains() {
    const day = midnight(now());
    if (madeFor !== day) {
      made = []; madeFor = day;
      for (const start of [midnight(day - DAY / 2), day, midnight(day + DAY * 1.5)]) {
        for (const [line, spec] of Object.entries(LINES)) {
          const last = spec.stops[spec.stops.length - 1][1];
          let k = 0;
          for (let minute = 4 * 60 + spec.first; minute < 25 * 60; minute += spec.every, k++) {
            for (const south of [true, false]) {
              const stops = (south ? spec.stops : spec.stops.slice().reverse())
                .map(([site, after]) => ({ site, planned: start + (minute + (south ? after : last + 1 - after)) * MINUTE }));
              made.push({ line, south, number: String(spec.number + 2 * k + (south ? 1 : 0)), day: start,
                destination: south ? spec.south : spec.north, stops });
            }
          }
        }
      }
    }
    return made;
  }
  const lateBy = (t) => (world.late[t.number] || 0) * MINUTE;
  const isCancelled = (t, by) => world.cancelled.includes(t.number) || world.cancelled.includes(t.number + ':' + by);

  function departures(site) {
    const at = now(), found = {}, rows = [];
    for (const t of allTrains()) {
      const i = t.stops.findIndex((s) => s.site === site);
      if (i < 0 || i === t.stops.length - 1) continue;             // the last stop has no departure
      const scheduled = t.stops[i].planned, expected = scheduled + lateBy(t);
      if (expected + 5000 < at) continue;
      const key = t.line + t.south;
      (found[key] = found[key] || []).push({ t, scheduled, expected, first: i === 0 });
    }
    for (const list of Object.values(found)) rows.push(...list.sort((a, b) => a.expected - b.expected).slice(0, 3));
    return rows.sort((a, b) => a.expected - b.expected).map(({ t, scheduled, expected }) => ({
      destination: t.destination, direction_code: t.south ? 1 : 2, direction: t.destination,
      state: isCancelled(t, 'departures') ? 'CANCELLED' : expected - at < DWELL_MS ? 'ATSTOP' : 'EXPECTED',
      display: '', scheduled: localText(scheduled), expected: localText(expected),
      /* A train that has not set out has no prediction yet. */
      journey: Object.assign({ id: Number(localText(t.day).slice(0, 10).replace(/-/g, '') + t.number.padStart(5, '0')) },
        at >= t.stops[0].planned + lateBy(t) - MINUTE ? { state: 'NORMALPROGRESS', prediction_state: 'NORMAL' } : { state: 'EXPECTED' }),
      stop_area: { id: STATIONS[site].area, name: STATIONS[site].name, type: 'RAILWSTN' },
      stop_point: { id: STATIONS[site].area + 1, name: STATIONS[site].name,
        designation: world.platform[t.number + ':' + site] || (t.south ? STATIONS[site].south : STATIONS[site].north) },
      line: { id: Number(t.line), designation: t.line, transport_mode: 'TRAIN', group_of_lines: 'Pendeltåg' },
      deviations: (world.deviations || {})[t.number] || [],
    }));
  }

  function bend(from, to, part) {
    const way = [[0, 0], ...(BENDS[from + '-' + to] || []), [1, 0]], k = Math.max(1, way.findIndex(([at]) => at >= part));
    const [[a, x], [b, y]] = [way[k - 1], way[k]];
    return x + (y - x) * (part - a) / (b - a);
  }

  /* Where a train is, by its own times: standing at a stop for the half minute
     before it leaves, and at an even pace in between. */
  const standsAt = (site) => STATIONS[site].stands || STATIONS[site].at;
  function place(t) {
    const at = now() - lateBy(t), stops = t.stops;
    for (let i = 0; i < stops.length; i++) {
      const s = stops[i], [lat, lon] = standsAt(s.site), next = stops[i + 1] && standsAt(stops[i + 1].site);
      const bearing = (a, b) => (Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI + 360) % 360;
      if (at >= s.planned - (i ? DWELL_MS : 5 * MINUTE) && at <= s.planned + (next ? 0 : 5 * MINUTE)) {
        const from = i ? standsAt(stops[i - 1].site) : null;
        return { lat, lon, speed: 0, bearing: next ? bearing([lat, lon], next) : bearing(from, [lat, lon]) };
      }
      if (next && at > s.planned && at < stops[i + 1].planned - DWELL_MS) {
        const run = stops[i + 1].planned - DWELL_MS - s.planned, f = (at - s.planned) / run;
        const kx = 111.32 * Math.cos(lat * Math.PI / 180), ky = 110.57, east = (next[1] - lon) * kx, north = (next[0] - lat) * ky, km = Math.hypot(east, north);
        /* To the left of its own way for a train going south, to the right for one going north. */
        const side = t.south ? bend(s.site, stops[i + 1].site, f) : -bend(stops[i + 1].site, s.site, 1 - f);
        return { lat: lat + f * (next[0] - lat) + side * east / km / ky, lon: lon + f * (next[1] - lon) - side * north / km / kx,
          speed: Math.round(km / (run / 3600000)), bearing: bearing([lat, lon], next) };
      }
    }
    return null;
  }

  function positions(url) {
    const box = (url.searchParams.get('bbox') || '').split(',').map(Number), only = url.searchParams.get('number');
    const trains = [];
    for (const t of allTrains()) {
      if (world.silent === true || world.silent.includes(t.number) || isCancelled(t)) continue;
      const p = place(t);
      if (!p || (only && !only.split(',').includes(t.number))) continue;
      if (box.length === 4 && (p.lat < box[0] || p.lon < box[1] || p.lat > box[2] || p.lon > box[3])) continue;
      trains.push(Object.assign({ number: t.number, operational: t.number, at: now() - 4000, ageSec: 4 }, p,
        (world.fixes || {})[t.number] || {}));
    }
    for (const extra of world.others || []) trains.push(extra);
    return { timestamp: Math.floor(now() / 1000), count: trains.length, cached: false, trains };
  }

  const utc = (ms) => new RealDate(ms).toISOString().slice(0, 19) + 'Z';
  function journeys(url) {
    const q = url.searchParams, site = (name) => Number(q.get(name).slice(-6));
    if (Number(q.get('max_changes')) > 0) return { systemMessages: [], journeys: world.ways };
    const from = site('name_origin'), to = site('name_destination');
    const date = q.get('itd_date'), time = q.get('itd_time');
    const at = date ? instant(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}T${(time || '0000').slice(0, 2)}:${(time || '0000').slice(2)}:00`) : now();
    const arrive = q.get('itd_trip_date_time_dep_arr') === 'arr';
    const rides = [];
    for (const t of allTrains()) {
      const i = t.stops.findIndex((s) => s.site === from), j = t.stops.findIndex((s) => s.site === to);
      if (i < 0 || j <= i) continue;
      if (arrive ? t.stops[j].planned > at : t.stops[i].planned < at) continue;
      rides.push({ t, i, j });
    }
    rides.sort((a, b) => a.t.stops[a.i].planned - b.t.stops[b.i].planned);
    const three = arrive ? rides.slice(-3) : rides.slice(0, Number(q.get('calc_number_of_trips')) || 3);
    return { systemMessages: [], journeys: three.map(({ t, i, j }) => {
      const late = lateBy(t), live = t.stops[i].planned + late - now() < 60 * MINUTE && !world.forgotten.includes(t.number);
      const stop = (s, k, n) => {
        const st = STATIONS[s.site], planned = t.south ? st.south : st.north, name = world.platform[t.number + ':' + s.site] || planned;
        const out = { id: '9025001000' + String(st.area + 1).padStart(6, '0'), name: st.name, disassembledName: name, type: 'platform', coord: st.at,
          parent: { id: '9021001' + String(st.area).padStart(6, '0') + '000', name: st.name, disassembledName: st.planner || st.name, type: 'stop', properties: { stopId: '1800' + st.area } },
          properties: { platform: '1', stoppingPointPlanned: planned, platformName: name } };
        if (k < n - 1) { out.departureTimePlanned = utc(s.planned); if (live) out.departureTimeEstimated = utc(s.planned + late); if (world.seats[t.number]) out.properties.occupancy = [].concat(world.seats[t.number])[Math.min(k, [].concat(world.seats[t.number]).length - 1)]; }
        if (k > 0) { out.arrivalTimePlanned = utc(s.planned); if (live) out.arrivalTimeEstimated = utc(s.planned + late); }
        return out;
      };
      const all = t.stops.slice(i, j + 1), sequence = all.map((s, k) => stop(s, k, all.length));
      const leg = { infos: world.infos[t.number] || [], duration: (all[all.length - 1].planned - all[0].planned) / 1000, origin: sequence[0], destination: sequence[sequence.length - 1],
        transportation: { name: 'Tåg Pendeltåg ' + t.line, disassembledName: t.line, product: { class: 0, name: 'Tåg' },
          destination: { id: '18005231', name: t.destination, type: 'stop' },
          properties: { RealtimeTripId: '90150010040' + t.number.padStart(5, '0'), shortTrain: world.short.includes(t.number) } },
        stopSequence: sequence, properties: { tripId: '90150010040' + t.number.padStart(5, '0') } };
      if (live) { leg.isRealtimeControlled = true; leg.realtimeStatus = ['MONITORED']; }
      if (isCancelled(t, 'trips')) { leg.isCancelled = true; leg.realtimeStatus = ['TRIP_CANCELLED']; }
      return { tripDuration: leg.duration, interchanges: 0, isAdditional: false, legs: [leg], remarks: [{ type: 'ul', text: 'Du behöver en UL-biljett.' }] };
    }) };
  }

  const KINDS = [
    ['departures', (u) => u.hostname === 'transport.integration.sl.se', (u) => ({ departures: departures(Number(/sites\/(\d+)/.exec(u.pathname)[1])), stop_deviations: world.stopDeviations || [] })],
    ['trips', (u) => u.hostname === 'journeyplanner.integration.sl.se', journeys],
    ['positions', (u) => /\.workers\.dev$/.test(u.hostname) || u.hostname === 'stub.invalid', positions],
    ['notices', (u) => u.hostname === 'deviations.integration.sl.se', () => world.notices],
  ];
  const NOTHING = { departures: { departures: [], stop_deviations: [] }, trips: { systemMessages: [], journeys: [] }, positions: { count: 0, trains: [] }, notices: [] };
  global.fetch = function (input) {
    const url = new URL(String((input && input.url) || input), global.location.href);
    const kind = KINDS.find(([, is]) => is(url));
    if (!kind) return realFetch.apply(this, arguments);
    const [name, , answer] = kind;
    world.calls[name]++; world.asked.push(url.href);
    if (world.hang.includes(name)) return new Promise(() => {});
    const station = name === 'departures' ? 'departures:' + /sites\/(\d+)/.exec(url.pathname)[1] : name;
    const kindRefused = [station, name].find((k) => world.fail[k] > 0), refused = !!kindRefused;
    if (refused) world.fail[kindRefused]--;
    const emptied = !refused && [station, name].find((k) => world.empty[k] > 0);
    if (emptied) world.empty[emptied]--;
    return Promise.resolve(new Response(refused ? '' : JSON.stringify(emptied ? NOTHING[name] : answer(url)),
      { status: refused ? 429 : 200, headers: { 'Content-Type': 'application/json' } }));
  };
})(window);

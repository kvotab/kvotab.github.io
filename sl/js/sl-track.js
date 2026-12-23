/*
  The line diagram on the SL departure boards: where the trains are right now.

  sl-board.js fetches and hands over; this file places and draws. It never goes
  to the network, and the time is handed to it.

    create(host, cfg, legend, opens)   one diagram in `host`, the key to its rings in `legend`;
                                    opens(train) is called where a train that the
                                    list is about is pressed: { number, line, scheduled },
                                    the last its timetabled Date at the board's own station
      takeStations(stations, now)     each corridor station's departures, as the board
                                      shapes them, or null where there are none to go by
      takeFixes(trains, now)          the live positions, as the Worker sent them
      fixesFailed(err)                they did not come
      bbox()                          the rectangle positions are wanted for
      mark(number)                    the train that is open in the list, or null
      render(now)                     the line as it stands at that moment

  The rules have no page in them and run in Node as they are
  (resources/tests/site/test-sl-track.js):

    locate()    where a train is, by its forecasts at the stations
    layout()    where the rails, the stops and every word stand at a width
    arrange()   where each train is drawn, and what is written at it
    speedOf()   what a position's speed says, which is not always a speed

  Where the trains are: SL's own API has no positions, so two ways are used at
  once. Trafikverket serves live positions keyed by advertised train number, and
  SL's journey.id is that number with the date in front of it, so a departure
  whose line, destination and delay are known is joined to a real position
  exactly. Where no position is available the place is estimated: the same
  journey carries the same journey.id at every station it calls at, and each
  station reports SL's live forecast for it. The corridor's stations together
  give each train's forecast at several points along the line, and its place
  right now is read off between the two it is between. Both directions and every
  SL line on the stretch are drawn, so the diagram shows how busy the track is; a
  terminating train, which has no departure row at its last station, is carried
  the final hop on a running time borrowed from a sibling.
*/
(function (root) {
  'use strict';

  /* ── Where a train is ───────────────────────────────────────────────────── */

  /* The forecast at a stop is the departure. The train arrives a little
     before that and stands; the dot should too. Pendeltåg dwell is about half
     a minute, and on a two-minute hop that is a quarter of the run, so it is
     capped. */
  const DWELL_S = 30;
  /* Forecasts are remembered this long after a journey was last listed. */
  const MEMORY_MS = 60 * 60 * 1000;
  /* A fix older than this is a train that has stopped reporting, not a train
     standing still, and is dropped rather than left sitting on the diagram. */
  const GPS_STALE_MS = 90 * 1000;
  /*
    How far off the drawn line a fix may be and still be on this corridor.

    The line is drawn straight from station to station and the rails are not:
    between Uppsala C and Knivsta they run up to 1.6 km to the side of it,
    between Knivsta and Arlanda C up to 2.0 km (720 places told by trains on 22
    December 2026). The limit was 1.2 km for three months, and the trains' own
    places went unused on two fifths of the way from Uppsala to Arlanda. A place
    read off the straight line is still right to within 0.5% of the way between
    two stations, and 6% between Knivsta and Arlanda C.

    A fix is matched to its train by number, so another train on rails nearby
    is not taken for one of these. What is kept out is a train of theirs that
    is somewhere else, as one led round Arlanda by way of Märsta is.

    Off the *ends* of the line the allowance has to be tighter, because there
    the distance is along the track rather than across it: a train a kilometre
    past the last station is a kilometre away from this stretch, not on it.
  */
  const GPS_CORRIDOR_KM = 2.5;
  const GPS_END_KM = 0.7;
  /* This near a station a train is at it. */
  const AT_KM = 0.4;
  /* Positions are asked for in a rectangle round the stations with this much
     to spare, in degrees: 1.3 km north and south, 0.7 km east and west. The
     rails lie inside it on both boards. */
  const ROUND_DEG = 0.012;
  /* A speed holds for the next position too, which often comes without one. */
  const SPEED_KEPT_MS = 30 * 1000;
  /* How long the drawn stub of another line stands for: a train is on it for
     this long after leaving the junction, or before reaching it, and is then
     off the edge of what the board is about. */
  const BRANCH_S = 150;
  /* A train due at its first station here later than this is not drawn yet. */
  const COMING_S = 20 * 60;

  /* The states of a departure that the drawing tells apart. */
  const CANCELLED = new Set(['CANCELLED', 'INHIBITED']);
  const AT_PLATFORM = new Set(['ATSTOP', 'BOARDING', 'BOARDINGCLOSED']);

  /*
    Which way along a drawn segment a train is running: true when its compass
    bearing is within a right angle of the segment's own, which is to say that
    it is heading for the far end of the line. Checked against six live trains
    of known direction.
  */
  function runsForward(bearing, segBearing) {
    if (typeof bearing !== 'number' || typeof segBearing !== 'number') return true;
    const diff = Math.abs(((bearing - segBearing + 540) % 360) - 180);
    return diff < 90;
  }

  /*
    What a reported speed says. Trafikverket gives km/h, but not only: nothing
    at all in a third of the positions; and for a train that is placed without
    its GPS, as every train in a tunnel is and some are all the way, 1 while it
    runs, however fast, and -1 when it has come to a platform. Of 66 positions
    with a 1, on 22 December 2026, 63 were of trains that had gone on by 300 m
    or more within the next minute: read as a speed it had trains standing
    still at their fastest, under Arlanda and under Stockholm. A train that
    does stand reports 0, now and then 2.
  */
  function speedOf(raw) {
    const said = typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : 1;
    return { kmh: said >= 3 ? said : null, standing: said < 3 && said !== 1 };
  }

  /* Great-circle distance between two places, in km. The stations are spaced by
     it, so that a train's pace across the drawing means something. */
  function kmBetween(a, b) {
    const p = Math.PI / 180;
    const h = 0.5 - Math.cos((b.lat - a.lat) * p) / 2
      + Math.cos(a.lat * p) * Math.cos(b.lat * p) * (1 - Math.cos((b.lon - a.lon) * p)) / 2;
    return 12742 * Math.asin(Math.sqrt(h));
  }

  /*
    Where along the corridor a journey is right now, from its forecasts at the
    corridor's stations.

      { at: k }                          standing at station k
      { from: i, to: j, f, runSec }      between stations i and j, fraction f
                                         of the way from i, over a run of runSec
      { approaching: k, secs }           not yet at the first drawn station k;
                                         due there in secs
      null                               past the stretch, or nothing known

    `order` is the corridor's indices in the train's travel order - forward
    for one direction, reversed for the other - so both are one code path,
    and i/j come back as corridor indices whichever way the train goes.

    `times` includes forecasts remembered from earlier refreshes: a train that
    has left a station drops out of that station's list at once, and without
    the memory a train three minutes out of Uppsala looked as though it had
    not arrived yet. `runBetween(i, j)` supplies a hop's running time when the
    journey's own forecast at one end is missing, borrowed from a sibling that
    has both. That is what carries a terminating train into its last station,
    which never lists it as a departure at all.
  */
  function locate(times, states, now, runBetween, order) {
    const known = [];
    order.forEach((k, pos) => { if (times[k]) known.push({ k, pos, t: times[k], state: states[k] || '' }); });
    if (!known.length) return null;
    const t = now.getTime();
    /* The word is as old as the answer it came in, so it is not believed long
       past the time the train was to leave. */
    const standing = known.find((s) => AT_PLATFORM.has(s.state) && t < s.t + 60 * 1000);
    if (standing) return { at: standing.k };
    const first = known[0], last = known[known.length - 1];
    const hop = (run) => Math.min(DWELL_S * 1000, run * 0.25);

    if (t < first.t) {
      if (first.pos > 0) {
        const prev = order[first.pos - 1];
        const run = runBetween(prev, first.k);
        if (run && t >= first.t - run) {
          const f = Math.min(1, Math.max(0, (t - (first.t - run)) / Math.max(1, run - hop(run))));
          return { from: prev, to: first.k, f, runSec: (run - hop(run)) / 1000, inferred: true };
        }
      }
      return { approaching: first.k, secs: Math.round((first.t - t) / 1000) };
    }
    for (let n = 0; n < known.length - 1; n++) {
      const a = known[n], b = known[n + 1];
      if (t >= a.t && t < b.t) {
        const run = b.t - a.t;
        const f = Math.min(1, (t - a.t) / Math.max(1, run - hop(run)));
        return { from: a.k, to: b.k, f, runSec: (run - hop(run)) / 1000 };
      }
    }
    /* Past the last forecast. If a drawn station lies beyond it, the train is
       on its way there - the terminus case. */
    if (last.pos < order.length - 1) {
      const next = order[last.pos + 1];
      const run = runBetween(last.k, next);
      if (run && t < last.t + run) {
        const f = Math.min(1, (t - last.t) / Math.max(1, run - hop(run)));
        return { from: last.k, to: next, f, runSec: (run - hop(run)) / 1000, inferred: true };
      }
      if (run && t < last.t + run + 60 * 1000) return { at: next };
      return null;
    }
    if (t < last.t + 60 * 1000) return { at: last.k };
    return null;
  }

  /* ── The drawing ────────────────────────────────────────────────────────── */

  /*
    Everything is in CSS pixels, one unit of the drawing to a pixel of the
    screen: text is never stretched, and a chip is the same chip on a phone and
    on a desk. What the width changes is how far apart the stations stand, how
    many trains can wait at an end, and which names share a row.
  */
  const CHIP = { w: 24, h: 20 };           // holds a two-digit line number
  const AIR = 4;                           // the least between two chips
  const EDGE = 8;                          // between anything written and the panel's edge
  const STOP = 12, HOME = 14;              // half a stop's width; the board's own is larger
  const LANES = 36;                        // between the two rails
  const STUB = 40;                         // how far out, and how far down, a stub goes
  const STEP = 40;                         // the least between two stations
  const NAMES = 14, SECOND = 30, RAIL = 66;   // the rows from the top: two of names, the first rail

  /* The stations between two ends, at their real distances, but no two closer
     than `least`: on a phone Stockholm City and Odenplan would otherwise touch. */
  function spread(at, from, to, least) {
    const gaps = at.slice(1).map((v, i) => v - at[i]), room = to - from;
    if (gaps.length * least >= room) return at.map((v, i) => from + room * i / Math.max(1, gaps.length));
    const held = new Set();
    for (;;) {
      const free = gaps.reduce((sum, g, i) => sum + (held.has(i) ? 0 : g), 0);
      const scale = (room - held.size * least) / free;
      const short = gaps.findIndex((g, i) => !held.has(i) && g * scale < least);
      if (short < 0) {
        let x = from;
        return at.map((v, i) => { if (i) x += held.has(i - 1) ? least : gaps[i - 1] * scale; return x; });
      }
      held.add(short);
    }
  }

  /**
   * Where everything that does not move stands.
   *
   * @param {{ stations: {name, at, terminus}[], home: number, oneWay: boolean,
   *   branches: {line, joins, index, place}[], far: string, near: string }} line
   *   `at` is how far along the line a station is, 0 to 1; `home` the board's own;
   *   a branch joins just short of a station or leaves just past it
   * @param {number} width  of the drawing, in pixels
   * @param {(text: string, kind: string) => number} measure  a text's width:
   *   'name', 'home' (the board's own station's name), 'label' or 'late'
   */
  function layout(line, width, measure) {
    const { stations, home, oneWay } = line, last = stations.length - 1;
    const half = (i) => measure(stations[i].name, i === home ? 'home' : 'name') / 2;

    /* Trains that are not here yet wait in a row at the end they come from,
       each with its minutes over it, so an end where trains can wait keeps room
       for as many as the width allows. Nothing waits at the board's own station,
       which the list is about, nor at a terminus, where trains start. */
    const slot = Math.max(CHIP.w + AIR, Math.ceil(measure('88 min', 'label')) + 6);
    const places = width >= 600 ? 3 : width >= 360 ? 2 : 1;
    const waiting = EDGE + slot / 2 + (places - 1) * slot + CHIP.w / 2 + 6 + STOP;
    const bare = (i) => Math.max(EDGE + HOME + 4, EDGE - 2 + half(i));
    const x0 = home !== 0 && !stations[0].terminus ? Math.max(waiting, bare(0)) : bare(0);
    const x1 = width - (!oneWay && home !== last && !stations[last].terminus ? Math.max(waiting, bare(last)) : bare(last));
    const xs = spread(stations.map((s) => s.at), x0, x1, STEP);

    /* How far along the line, 0 to 1, as a place in the drawing. */
    const px = (u) => {
      if (last < 1) return xs[0];
      let i = 0;
      while (i < last - 1 && u > stations[i + 1].at) i++;
      const a = stations[i].at, b = stations[i + 1].at;
      return xs[i] + (b > a ? (u - a) / (b - a) : 0) * (xs[i + 1] - xs[i]);
    };

    /* A name stands over its stop, kept inside the panel. Where two would run
       into each other one goes down to a second row: as few as will do, the
       later of two, never the board's own, and with that row's end left free
       for where the rail leads. */
    const to = `to ${line.far} →`, toLeft = width - EDGE - measure(to, 'label');
    const names = stations.map((s, i) => {
      const h = half(i);
      return { text: s.name, x: Math.min(Math.max(xs[i], EDGE - 2 + h), width - EDGE + 2 - h), y: NAMES, half: h, home: i === home };
    });
    let best = null;
    for (let way = 0; way < 2 ** names.length; way++) {
      const ends = [-Infinity, -Infinity];
      let cost = 0;
      names.forEach((name, i) => {
        const row = way >> i & 1;
        if (name.x - name.half < ends[row] + 8) cost += 100;
        ends[row] = Math.max(ends[row], name.x + name.half);
        if (row) cost += name.home ? 10 : 1 + (names.length - i) / 100;
      });
      const free = toLeft >= ends[1] + 8;
      if (!free) cost += 5;
      if (!best || cost < best.cost) best = { cost, way, free };
    }
    names.forEach((name, i) => { if (best.way >> i & 1) name.y = SECOND; });

    const rail = RAIL, lower = oneWay ? RAIL : RAIL + LANES, foot = lower + STUB + 4;
    /* Where each rail leads, written at the end it leads to. The last station
       drawn is where the drawing stops, not where the trains are going. */
    const lanes = [];
    if (best.free) lanes.push({ text: to, x: width - EDGE, y: SECOND, anchor: 'end' });
    if (!oneWay) lanes.push({ text: `← to ${line.near}`, x: EDGE, y: foot, anchor: 'start' });

    /* Another line that leaves this one or joins it: a stub from under the stop,
       with the line's number and where it goes. A train that simply ceased to be
       drawn at the junction would leave the reader to guess. */
    const branches = line.branches.map((b) => {
      const away = b.joins ? -1 : 1, x = xs[b.index];
      const text = oneWay ? `${b.line} ${b.joins ? '←' : '→'} ${b.place}` : `${b.line} ${b.place}`;
      return { line: b.line, joins: b.joins, index: b.index, away, x, y: lower, x2: x + away * STUB, y2: lower + STUB,
        caption: { text, x: x + away * (STUB + CHIP.w / 2 + 5), y: foot, anchor: b.joins ? 'end' : 'start' } };
    });

    return {
      width, height: oneWay && !branches.length ? RAIL + HOME + 10 : foot + 10,
      slot, xs, px, rail, lower, names, lanes, branches,
      /* A terminus is the end of the line; anywhere else the rail runs on, out
         of the picture. */
      railFrom: stations[0].terminus ? xs[0] : 0, railTo: stations[last].terminus ? xs[last] : width,
      above: rail - HOME - 6, below: lower + HOME + 11,
    };
  }

  /* Counted down, as SL's own signs do and the list above the diagram: with
     half a minute less than seven left it says 6. */
  const minutes = (secs) => (secs < 60 ? 'now' : `${Math.floor(secs / 60)} min`);

  /* Minutes behind the timetable are written in red with a plus. The minutes
     until a train comes or goes are not, though its ring may be red: "15 min"
     in red read as fifteen minutes late. */
  const isLate = (t) => t.punctual === 'late' && t.due == null;

  /* What may be written at a train, the fullest first. */
  function written(t) {
    if (t.punctual === 'cancel') return [];
    if (t.due != null) return [minutes(t.due)];
    /* A reported speed is exact; only an inferred one gets a tilde. A train
       that stands says so: a blank reads as "no data". */
    const speed = t.standing ? '0 km/h' : t.kmh == null ? '' : `${t.about ? '~' : ''}${t.kmh} km/h`;
    if (t.punctual === 'late') return speed && !t.standing ? [`+${t.delay} min · ${speed}`, `+${t.delay} min`] : [`+${t.delay} min`];
    return speed ? [speed] : [];
  }

  /**
   * Where each train is drawn, and what is written at it.
   *
   * @param {object[]} trains  each with forward, punctual, delay, kmh, about, standing, due and one of
   *   u        how far along the line it is, 0 to 1
   *   waits    the station it has not reached yet, by its place in the corridor
   *   stub     { line, f }: on another line's stub, f of the way out
   * @returns {object[]} those there is room for, with x, y and label: { text, x, y, anchor } or null
   */
  function arrange(trains, plan, measure) {
    const drawn = [], least = CHIP.w + AIR;
    const width = (t, text) => measure(text, isLate(t) ? 'late' : 'label');

    /* On a stub: as far out as its time from the junction says. */
    for (const b of plan.branches) {
      const kept = [];
      for (const t of trains.filter((t) => t.stub && t.stub.line === b.line).sort((p, q) => p.stub.f - q.stub.f)) {
        const out = t.stub.f * STUB;
        if (kept.some((k) => Math.abs(k - out) * Math.SQRT2 < CHIP.h + AIR)) continue;
        kept.push(out);
        const text = written(t)[0], x = b.x + b.away * out, y = b.y + out;
        /* Beside it, on the side of the station: the stub's own words stand at
           its other end. */
        drawn.push(Object.assign({}, t, { x, y, label: text ? { text, x: x - b.away * (CHIP.w / 2 + 5), y: Math.max(y + 4, b.y + STOP + 13), anchor: b.joins ? 'start' : 'end' } : null }));
      }
    }

    /*
      Trains not here yet queue up outside the station they are due at, in the
      order they will get there, the next one nearest the platform. The queue
      is flush with the edge of the drawing: one train waiting stands at the
      far end of the room kept for it, and a second appears beside it on the
      way in, rather than the first shuffling outward to make room. One there is
      no room for is left out; the list above has them all.
    */
    const queues = new Map();
    for (const t of trains) {
      if (t.waits == null) continue;
      const key = t.waits + ':' + t.forward;
      if (!queues.has(key)) queues.set(key, []);
      queues.get(key).push(t);
    }
    const lined = [];
    for (const q of queues.values()) {
      q.sort((a, b) => a.due - b.due);
      const outward = q[0].forward ? -1 : 1;
      const outer = outward < 0 ? EDGE + plan.slot / 2 : plan.width - EDGE - plan.slot / 2;
      const near = plan.xs[q[0].waits] + outward * (STOP + 6 + CHIP.w / 2);
      const room = outward < 0 ? near - outer : outer - near;
      const keep = Math.min(q.length, room < 0 ? 0 : Math.floor(room / plan.slot) + 1);
      q.slice(0, keep).forEach((t, i) => lined.push(Object.assign({}, t, { x: outer - outward * (keep - 1 - i) * plan.slot, pinned: true })));
    }
    for (const t of trains) if (t.u != null) lined.push(Object.assign({}, t, { x: plan.px(t.u) }));

    /*
      Two trains on a rail are one after the other, never one on top of the
      other, so where their chips would overlap they are moved along the rail
      until they clear. That costs a little truth about where a train is and
      buys the order they are in, which is what a reader is looking for: the
      sweeps only ever push a train away from the one behind it, so no two can
      change places.
    */
    const lo = CHIP.w / 2 + 4, hi = plan.width - CHIP.w / 2 - 4;
    for (const forward of [true, false]) {
      const lane = lined.filter((t) => t.forward === forward).sort((a, b) => a.x - b.x || (a.pinned ? -1 : 1));
      for (const t of lane) t.y = forward ? plan.rail : plan.lower;
      for (let i = 1; i < lane.length; i++) if (!lane[i].pinned && lane[i].x - lane[i - 1].x < least) lane[i].x = lane[i - 1].x + least;
      for (let i = lane.length - 1; i >= 0; i--) {
        if (!lane[i].pinned && lane[i].x > hi) lane[i].x = hi;
        if (i > 0 && !lane[i - 1].pinned && lane[i].x - lane[i - 1].x < least) lane[i - 1].x = lane[i].x - least;
      }
      for (let i = 0; i < lane.length; i++) {
        if (!lane[i].pinned && lane[i].x < lo) lane[i].x = lo;
        if (i > 0 && !lane[i].pinned && lane[i].x - lane[i - 1].x < least) lane[i].x = lane[i - 1].x + least;
      }

      /* What is written is wider than a chip, so trains close together say
         less. Every train gets the shortest of what it has to say, what a reader
         looks for first before the rest, where that is free and at most a little
         to its side; then the fuller of them, where there is still room. */
      const taken = new Map();
      /* Under the lower rail stand the words of a stub's trains too. */
      for (const t of drawn) {
        if (forward || !t.stub || !t.label) continue;
        const w = width(t, t.label.text);
        taken.set(t, t.label.anchor === 'start' ? [t.label.x, t.label.x + w] : [t.label.x - w, t.label.x]);
      }
      const fit = (t, half) => {
        const others = [...taken].filter(([o]) => o !== t).map(([, span]) => span);
        const held = (x) => Math.min(Math.max(x, half + 2), plan.width - half - 2), home = held(t.x);
        return [home, ...others.flatMap(([l, r]) => [held(l - half - 4), held(r + half + 4)])]
          .filter((x) => Math.abs(x - home) <= 14 && others.every(([l, r]) => x + half + 4 <= l + 0.01 || x - half - 4 >= r - 0.01))
          .sort((a, b) => Math.abs(a - t.x) - Math.abs(b - t.x))[0];
      };
      const rank = (t) => (t.due != null || t.punctual === 'late' ? 0 : 2) - (t.marked ? 1 : 0);
      const first = lane.slice().sort((a, b) => rank(a) - rank(b) || a.x - b.x);
      for (const t of first) t.label = null;
      for (const fuller of [false, true]) {
        for (const t of first) {
          const texts = written(t);
          for (const text of fuller ? texts.slice(0, -1) : texts.slice(-1)) {
            const half = width(t, text) / 2, x = fit(t, half);
            if (x === undefined) continue;
            taken.set(t, [x - half, x + half]);
            t.label = { text, x, y: forward ? plan.above : plan.below, anchor: 'middle' };
            break;
          }
        }
      }
      drawn.push(...lane);
    }
    return drawn;
  }

  /* ── The diagram on the page ────────────────────────────────────────────── */

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SVG = 'http://www.w3.org/2000/svg';

  /*
    One diagram in `host`. `cfg` is the board's configuration as it was resolved;
    `legend`, an element of the board's, gets the key to the rings.
  */
  function create(host, cfg, legend, opens) {
    /* The corridor always includes the home station; positions along it are
       cumulative distance, normalised to 0..1. */
    const corridor = cfg.corridor.length ? cfg.corridor : [{ siteId: cfg.siteId, name: cfg.fromName }];
    const n = corridor.length;
    const homeIndex = Math.max(0, corridor.findIndex((s) => s.siteId === cfg.siteId));
    const hasGeometry = corridor.every((s) => typeof s.lat === 'number' && typeof s.lon === 'number');
    const cumulative = [0];
    for (let i = 1; i < n; i++) cumulative.push(cumulative[i - 1] + (hasGeometry ? kmBetween(corridor[i - 1], corridor[i]) : 1));
    const span = cumulative[n - 1] || 1;
    const at = cumulative.map((km) => km / span);
    const FORWARD = corridor.map((_, i) => i);
    const REVERSE = FORWARD.slice().reverse();
    /* A board that only cares about one direction draws one line, not two. */
    const oneWay = !!cfg.oneWay;
    const far = cfg.toName || corridor[n - 1].name, near = cfg.fromName || corridor[0].name;
    /* Which lines leave or join this one, and where: `after` a station, or
       `before` it, seen in the board's own direction. */
    const branches = (cfg.branches || []).map((b) => {
      const joins = b.before !== undefined;
      return { line: String(b.line), joins, place: (joins ? b.from : b.towards) || '',
        index: corridor.findIndex((st) => st.siteId === (joins ? b.before : b.after)) };
    }).filter((b) => b.index >= 0);
    const branchOf = new Map(branches.map((b) => [b.line, b]));
    const line = { stations: corridor.map((s, i) => ({ name: s.name, at: at[i], terminus: !!s.terminus })), home: homeIndex, oneWay, branches, far, near };

    /* What a screen reader gets of the drawing is the trains that can be opened,
       each a button, and the sentence that has them all. */
    host.setAttribute('role', 'group');
    host.innerHTML = '<svg class="sl-track-svg" id="sl-track-svg" role="presentation"></svg><p class="sl-sr" id="sl-track-note"></p>';
    const svg = host.querySelector('.sl-track-svg'), note = host.querySelector('#sl-track-note');

    let plan = null;            // the drawing for the width there is
    let shown = null;           // the time it was last drawn for
    let marked = null;          // the train that is open in the list, by number
    let pressable = [];         // the trains drawn that can be opened, where they were drawn
    let fixes = [];             // the last live positions, already projected
    let fixesAt = 0;            // when they were handed over
    let fixesError = null;
    const speeds = new Map();   // number -> { kmh, at }: the last speed each train has told
    let journeys = new Map();   // journeyId -> { line, directionCode, destination, stops: shape|null[], sample }
    const memory = new Map();   // journeyId -> { times: number[], planned: number[], line, number, directionCode, destination, seen }

    /*
      Projecting a fix onto the drawn line. The corridor is treated as a chain
      of straight segments in a local kilometre frame centred on it - over
      seventy kilometres of Uppland the error from ignoring the curvature of
      the earth is metres.

      Returns how far along the corridor the point falls (0..1), how far it
      lies off the line, and the bearing of the segment it fell on, which is
      what tells a northbound train from a southbound one.
    */
    const originLat = corridor.reduce((a, s) => a + s.lat, 0) / (n || 1);
    const originLon = corridor.reduce((a, s) => a + s.lon, 0) / (n || 1);
    const kx = 111.32 * Math.cos(originLat * Math.PI / 180), ky = 110.57;
    const toXY = (lat, lon) => ({ x: (lon - originLon) * kx, y: (lat - originLat) * ky });
    const nodes = hasGeometry ? corridor.map((s) => toXY(s.lat, s.lon)) : [];

    function projectOnCorridor(lat, lon) {
      if (!hasGeometry || nodes.length < 2) return null;
      const p = toXY(lat, lon);
      let best = null;
      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i], b = nodes[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y;
        const len2 = dx * dx + dy * dy;
        const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
        const cx = a.x + t * dx, cy = a.y + t * dy;
        const off = Math.hypot(p.x - cx, p.y - cy);
        if (!best || off < best.off) {
          const along = cumulative[i] + t * (cumulative[i + 1] - cumulative[i]);
          /* Compass bearing of this segment, 0 = north, clockwise. */
          const segBearing = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
          /* A point beyond either end of the drawn line projects onto the
             end itself, because t is clamped - so without this flag every
             train south of Stockholm City would be drawn standing at
             Stockholm City, piled on top of each other. */
          const beyond = (i === 0 && t === 0) || (i === nodes.length - 2 && t === 1);
          best = { off, u: along / span, alongKm: along, segBearing, segment: i, beyond };
        }
      }
      return best;
    }

    /* What the corridor's stations answered: one entry per station, in the
       corridor's order, its departures as the board shapes them, or null for a
       station there is nothing to go by for. */
    function takeStations(stations, now) {
      const all = stations[homeIndex] || [];
      /* Every train of every line, both directions, keyed by journey with
         a slot per station. A station that failed to answer leaves its
         slots empty; the interpolation bridges it. */
      const next = new Map();
      stations.forEach((listed, k) => {
        for (const d of listed || []) {
          if (!d.journeyId || !d.line) continue;
          let j = next.get(d.journeyId);
          if (!j) { j = { line: d.line, number: d.number, directionCode: d.directionCode, destination: d.destination, stops: new Array(n).fill(null), sample: d }; next.set(d.journeyId, j); }
          j.stops[k] = d;
          /* Prefer the home station's own row as the sample - that is where
             the platform and the delay matter to the reader. */
          if (k === homeIndex) j.sample = d;
        }
      });
      /*
        Which lines belong on this diagram. `lines` names them outright;
        without it the fallback is the lines that call at the home station.

        Naming them is the better answer for two opposite reasons. Line 43
        shares Stockholm City and Odenplan with 40 and then branches off, and
        line 41 runs the part of the Uppsala corridor south of Upplands Väsby
        without ever calling at Uppsala C.
      */
      const allowed = Array.isArray(cfg.lines) && cfg.lines.length
        ? new Set(cfg.lines.map(String))
        : new Set(all.map((d) => d.line));
      for (const [id, j] of next) if (!allowed.has(j.line)) next.delete(id);
      journeys = next;
      const stamp = +(now || new Date());
      for (const [id, j] of next) {
        let m = memory.get(id);
        if (!m) { m = { times: new Array(n).fill(null), planned: new Array(n).fill(null), line: j.line, number: j.number, directionCode: j.directionCode, destination: j.destination, seen: stamp }; memory.set(id, m); }
        m.seen = stamp;
        j.stops.forEach((d, k) => { if (d) { m.times[k] = +d.expected; m.planned[k] = +(d.scheduled || d.expected); } });
      }
      for (const [id, m] of memory) {
        const latest = Math.max(0, ...m.times.filter(Boolean));
        if (stamp - m.seen > MEMORY_MS || (latest && stamp - latest > MEMORY_MS)) memory.delete(id);
      }
    }

    /* The rectangle positions are wanted for, as the Worker's address takes it;
       null where the corridor has no coordinates. */
    function bbox() {
      if (!hasGeometry) return null;
      const lats = corridor.map((c) => c.lat), lons = corridor.map((c) => c.lon);
      return [Math.min(...lats) - ROUND_DEG, Math.min(...lons) - ROUND_DEG,
        Math.max(...lats) + ROUND_DEG, Math.max(...lons) + ROUND_DEG].map((v) => v.toFixed(4)).join(',');
    }

    /* The Worker's trains, as it sent them. */
    function takeFixes(trains, now) {
      const stamp = +(now || new Date());
      fixes = (trains || []).map((t) => {
        const on = projectOnCorridor(t.lat, t.lon);
        if (!on || on.off > (on.beyond ? GPS_END_KM : GPS_CORRIDOR_KM)) return null;
        const number = String(t.number == null ? '' : t.number);
        if (!number) return null;
        const { kmh, standing } = speedOf(t.speed), told = speeds.get(number);
        if (kmh !== null || standing) speeds.set(number, { kmh, at: stamp });
        return { number, u: on.u, standing, kmh: kmh === null && !standing && told && stamp - told.at < SPEED_KEPT_MS ? told.kmh : kmh,
          age: typeof t.ageSec === 'number' ? t.ageSec * 1000 : 0 };
      }).filter(Boolean);
      for (const [number, told] of speeds) if (stamp - told.at > MEMORY_MS) speeds.delete(number);
      fixesAt = stamp;
      fixesError = null;
    }

    /* The positions could not be fetched. Those there are go stale rather than
       lingering: better an honest estimate than a place a train used to be. */
    function fixesFailed(err) { fixesError = err || true; }

    /* Running time between two adjacent stations, from any journey that has
       forecasts at both, whichever way it was travelling - line 40's first, any
       line failing that. */
    function runBetween(i, k) {
      let any = null;
      for (const m of memory.values()) {
        if (m.times[i] && m.times[k]) {
          const run = Math.abs(m.times[k] - m.times[i]);
          if (run > 0) { if (m.line === '40') return run; any = any ?? run; }
        }
      }
      return any;
    }

    /* When a train was to leave the board's own station, by the timetable. One
       that had left before the board was opened is not listed there any more;
       the trains after it are, there and further on, and run as it did. */
    function leftHome(m) {
      if (m.planned[homeIndex]) return m.planned[homeIndex];
      for (let k = 0; k < n; k++) {
        if (!m.planned[k]) continue;
        for (const o of memory.values()) {
          if (o.line === m.line && o.directionCode === m.directionCode && o.planned[homeIndex] && o.planned[k]) {
            return m.planned[k] - (o.planned[k] - o.planned[homeIndex]);
          }
        }
      }
      return null;
    }

    /* A place along the line in words. */
    function placeName(u, forward) {
      const km = u * span, there = cumulative.findIndex((c) => Math.abs(c - km) < (hasGeometry ? AT_KM : 0.05));
      if (there >= 0) return `at ${corridor[there].name}`;
      let k = 0;
      while (k < n - 2 && km > cumulative[k + 1]) k++;
      return forward ? `between ${corridor[k].name} and ${corridor[k + 1].name}` : `between ${corridor[k + 1].name} and ${corridor[k].name}`;
    }

    /*
      Every train on the stretch at a moment: what arrange() places.

      A position the train reports beats an estimate. The forecast journeys
      carry the delay, the destination and the platform, which the positions do
      not, and each is matched to its own train's position by number, or drawn
      from its forecasts where there is none. A position that belongs to no
      departure on the board is a real train too - SJ, Mälartåg, freight - and
      is left out: a chip with nothing but a train number is a puzzle.
    */
    function trainsAt(now) {
      const t = now.getTime(), found = [];
      const byNumber = new Map();
      for (const f of fixes) if (t - fixesAt + f.age <= GPS_STALE_MS) byNumber.set(f.number, f);
      for (const [id, m] of memory) {
        const forward = cfg.directionCode === null || m.directionCode === cfg.directionCode;
        /* A one-way board is not interested in the other carriageway. */
        if (oneWay && !forward) continue;
        const j = journeys.get(id), sample = j ? j.sample : null, delay = sample ? sample.delayMin : 0;
        /* The trains the list is about can be opened from here too: those that
           have left it are here and nowhere else. */
        const scheduled = opens && forward && m.line === '40' && m.number ? leftHome(m) : null;
        const train = { key: String(id), number: m.number, scheduled, line: m.line, dest: m.destination || (forward ? far : near), forward,
          delay, kmh: null, about: false, live: false, standing: false, due: null, marked: marked !== null && m.number === marked,
          punctual: !sample ? 'unknown' : CANCELLED.has(sample.state) ? 'cancel' : delay >= 2 ? 'late' : delay <= -2 ? 'early' : 'ontime' };

        /*
          A line that joins this one is on its stub before the junction, one
          that leaves it after - and for a train going the other way it is the
          other way round: a 41 from Märsta comes in at Upplands Väsby, a 41 to
          Märsta turns off there. How far out on the stub is how far, in time,
          the train is from the junction.
        */
        const br = branchOf.get(m.line), junction = br ? m.times[br.index] : null;
        if (junction) {
          const off = (br.joins === forward ? junction - t : t - junction) / 1000;
          if (off > BRANCH_S) continue;
          if (off > 0) {
            train.stub = { line: br.line, f: off / BRANCH_S };
            train.place = `${br.joins === forward ? 'joining' : 'leaving'} the line at ${corridor[br.index].name}`;
            found.push(train);
            continue;
          }
        }

        const states = (j ? j.stops : []).map((d) => (d ? d.state : ''));
        const where = locate(m.times, states, now, runBetween, forward ? FORWARD : REVERSE);
        let fix = byNumber.get(m.number) || null;
        /* Past its junction a train of another line is on rails of its own, and
           they may be near these for kilometres: Sundbyberg, where a 43 stands,
           is 2.2 km from Solna. Where the time it left the junction is known it
           is on its stub, above; where not, it is followed as far as there. */
        if (fix && br && (br.joins ? at[br.index] - fix.u : fix.u - at[br.index]) * span > AT_KM) fix = null;
        if (!where && !fix) continue;
        if (where && 'approaching' in where) {
          const k = where.approaching;
          /* Where its first station is the line's own end, a train is not
             coming from anywhere: in the minutes before it leaves it stands at
             the platform. */
          const starts = k === (forward ? 0 : n - 1) && !!corridor[k].terminus;
          if (starts && where.secs <= COMING_S) {
            train.due = where.secs; train.standing = true; train.u = at[k];
            train.place = `at ${corridor[k].name}, leaves ${where.secs < 60 ? 'now' : 'in ' + minutes(where.secs)}`;
          } else if (!fix) {
            /* Not at the board's own station, which the list is about, and not a
               line that is only here at its junction. */
            if (starts || where.secs > COMING_S || k === homeIndex || (br && br.index === k)) continue;
            train.waits = k; train.due = where.secs;
            train.place = `due at ${corridor[k].name} ${where.secs < 60 ? 'now' : 'in ' + minutes(where.secs)}`;
            found.push(train);
            continue;
          }
        }
        /* The pace its forecasts mean, for a train that does not say its own. */
        let pace = null;
        if (where && 'from' in where && hasGeometry && where.runSec > 0) {
          pace = Math.round(Math.abs(cumulative[where.to] - cumulative[where.from]) / (where.runSec / 3600));
          /* A hop is measured departure to departure, so a long stand at the
             far station - Odenplan holds trains for a minute or two - lands
             in the run and drags the implied speed down to walking pace.
             Dwell cannot be told from running from these forecasts, so a
             figure that low is not shown; the train still moves. */
          if (pace < 25) pace = null;
        }
        if (fix) {
          /* Identity, not nearness, so the position is believed over the
             estimate even where the forecasts still have the train coming. */
          Object.assign(train, { u: fix.u, live: true, kmh: fix.kmh });
          if (train.due === null) train.standing = fix.standing;
          if (fix.kmh === null && !fix.standing) Object.assign(train, { kmh: pace, about: true });
        } else if (where && 'at' in where) {
          train.u = at[where.at]; train.standing = true;
        } else if (where && 'from' in where) {
          /* In the half minute before it leaves again it has come in, and stands. */
          if (where.f === 1) Object.assign(train, { u: at[where.to], standing: true });
          else Object.assign(train, { u: at[where.from] + (at[where.to] - at[where.from]) * where.f, kmh: pace, about: true });
        }
        if (!train.place) train.place = placeName(train.u, forward);
        /* The pace its times give is the mean from one station to the next. At a
           station a train brakes, stands or pulls out, at a third of that, and
           at Arlanda C, under the ground, none says how fast it goes. */
        if (train.about && train.place.startsWith('at ')) Object.assign(train, { kmh: null, about: false });
        found.push(train);
      }
      return found;
    }

    /* ── Painting ─────────────────────────────────────────────────────────── */

    /* A text's width in the drawing's own faces, asked once. */
    const widths = new Map();
    let pen = null;
    function measure(text, kind) {
      const key = kind + text;
      if (!widths.has(key)) {
        pen = pen || document.createElement('canvas').getContext('2d');
        const size = kind === 'name' || kind === 'home' ? 13 : 11;
        pen.font = `${kind === 'home' ? 700 : kind === 'late' ? 600 : 400} ${size}px ${getComputedStyle(host).fontFamily}`;
        widths.set(key, pen.measureText(text).width);
      }
      return widths.get(key);
    }

    /* What does not move: drawn once for a width. */
    function draw() {
      const width = Math.round(svg.getBoundingClientRect().width);
      /* Nothing can be placed in no room: a board that is not laid out yet is
         drawn as soon as it is. */
      if (!(width > 0)) return false;
      plan = layout(line, width, measure);
      const f = (v) => +v.toFixed(1), text = (cls, t) => `<text class="${cls}" x="${f(t.x)}" y="${f(t.y)}" text-anchor="${t.anchor || 'middle'}">${esc(t.text)}</text>`;
      svg.setAttribute('viewBox', `0 0 ${plan.width} ${plan.height}`);
      svg.style.height = plan.height + 'px';
      let still = svg.querySelector('.sl-stations');
      if (!still) {
        for (const name of ['sl-stations', 'sl-trains']) {
          const g = document.createElementNS(SVG, 'g');
          g.setAttribute('class', name);
          if (name === 'sl-stations') g.setAttribute('aria-hidden', 'true');
          svg.appendChild(g);
        }
        still = svg.querySelector('.sl-stations');
      }
      still.innerHTML = [plan.rail, plan.lower].slice(0, oneWay ? 1 : 2)
        .map((y) => `<line class="sl-band" x1="${f(plan.railFrom)}" y1="${y}" x2="${f(plan.railTo)}" y2="${y}"/>`).join('')
        + plan.branches.map((b) => `<path class="sl-branch sl-branch-${esc(b.line)}" data-branch="${esc(b.line)}" d="M${f(b.x)} ${b.y}L${f(b.x2)} ${b.y2}"/>` + text('sl-branch-label', b.caption)).join('')
        + plan.lanes.map((l) => text('sl-lane-label', l)).join('')
        + plan.names.map((name, i) => {
          /* One stop over both rails: it serves both directions. */
          const r = name.home ? HOME : STOP;
          return `<g class="sl-station${name.home ? ' sl-station-home' : ''}"><rect class="sl-stop" x="${f(plan.xs[i] - r)}" y="${plan.rail - r}" width="${2 * r}" height="${plan.lower - plan.rail + 2 * r}" rx="${r}"/>${text('sl-name', name)}</g>`;
        }).join('');
      return true;
    }

    /* A finger is wider than a train, so a press is taken for the nearest that
       can be opened. */
    const REACH = 28;
    if (opens) {
      svg.addEventListener('click', (e) => {
        const r = svg.getBoundingClientRect(), off = (p) => Math.hypot(p.x - (e.clientX - r.left), p.y - (e.clientY - r.top));
        const nearest = pressable.slice().sort((a, b) => off(a) - off(b))[0];
        if (nearest && off(nearest) <= REACH) press(nearest);
      });
      svg.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const g = e.target.closest('.sl-train'), train = g && pressable.find((p) => p.key === g.getAttribute('data-key'));
        if (!train) return;
        e.preventDefault();
        press(train);
      });
    }
    const press = (p) => opens({ number: p.number, line: p.line, scheduled: new Date(p.scheduled) });

    /* The words for a train, for whoever points at it or has it read out. */
    const said = (p) => `Line ${p.line} to ${p.dest}: ${p.place}`
      + (p.standing ? (p.live && !p.place.startsWith('at ') ? ', standing still' : '') : p.kmh !== null ? `, ${p.about ? 'about ' : ''}${p.kmh} km/h` : '')
      + { late: `, ${p.delay} min late`, early: `, ${-p.delay} min early`, cancel: ', cancelled', ontime: ', on time', unknown: '' }[p.punctual];

    function render(now) {
      shown = now;
      if (!plan && !draw()) return;
      const layer = svg.querySelector('.sl-trains'), drawn = arrange(trainsAt(now), plan, measure), seen = new Set();
      const write = (el, value) => { if (el.textContent !== value) el.textContent = value; };
      for (const p of drawn) {
        seen.add(p.key);
        let g = layer.querySelector(`[data-key="${CSS.escape(p.key)}"]`);
        if (!g) {
          g = document.createElementNS(SVG, 'g');
          g.setAttribute('data-key', p.key);
          g.innerHTML = `<title></title><rect class="sl-train-mark" x="${-CHIP.w / 2 - 5}" y="${-CHIP.h / 2 - 5}" width="${CHIP.w + 10}" height="${CHIP.h + 10}" rx="10"/>`
            + `<rect class="sl-train-body" x="${-CHIP.w / 2}" y="${-CHIP.h / 2}" width="${CHIP.w}" height="${CHIP.h}" rx="6"/>`
            + '<text class="sl-train-line" y="4" text-anchor="middle"></text><text class="sl-train-label"></text>';
          layer.appendChild(g);
        }
        g.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
        g.setAttribute('class', `sl-train sl-line-${/^\d+$/.test(p.line) ? p.line : 'other'} sl-${p.punctual}`
          + (p.waits != null ? ' sl-train-approaching' : '') + (p.marked ? ' sl-train-marked' : '') + (isLate(p) ? ' sl-train-behind' : '')
          + (p.scheduled ? ' sl-train-opens' : ''));
        g.setAttribute('data-from', p.stub ? 'junction' : p.live ? 'position' : 'forecast');
        write(g.querySelector('.sl-train-line'), p.line);
        const label = g.querySelector('.sl-train-label');
        write(label, p.label ? p.label.text : '');
        if (p.label) {
          label.setAttribute('x', (p.label.x - p.x).toFixed(1));
          label.setAttribute('y', (p.label.y - p.y).toFixed(1));
          label.setAttribute('text-anchor', p.label.anchor);
        }
        write(g.querySelector('title'), said(p) + (p.scheduled ? '. Press for its stops.' : ''));
        const was = g.getAttribute('role') === 'button';
        if (p.scheduled) g.setAttribute('aria-label', `Stops of the train to ${p.dest}, ${p.place}`);
        if (was !== !!p.scheduled || !g.hasAttribute('role')) {
          g.setAttribute('role', p.scheduled ? 'button' : 'presentation');
          if (p.scheduled) { g.setAttribute('tabindex', '0'); g.removeAttribute('aria-hidden'); } else { g.removeAttribute('tabindex'); g.removeAttribute('aria-label'); g.setAttribute('aria-hidden', 'true'); }
        }
      }
      pressable = drawn.filter((p) => p.scheduled);
      for (const g of [...layer.children]) if (!seen.has(g.getAttribute('data-key'))) g.remove();

      /* The rings, and nothing the drawing already says: every chip has its line
         printed on it. On time and late are the code a reader is always
         meeting; the rarer states are named only while one is on the line. */
      const key = (cls, word) => `<span class="sl-key"><i class="sl-key-ring ${cls}"></i> ${word}</span>`;
      const keys = key('sl-ontime', 'on time') + key('sl-late', 'late')
        + (drawn.some((p) => p.punctual === 'cancel') ? key('sl-cancel', 'cancelled') : '')
        + (drawn.some((p) => p.waits != null) ? key('sl-key-approaching', 'not here yet') : '');
      if (legend && legend.dataset.keys !== keys) { legend.dataset.keys = keys; legend.innerHTML = keys; }

      /* A train that waits, to come in or to leave, is where it waits; of the
         others it is worth saying where their places come from. */
      const placed = drawn.filter((p) => p.due === null), live = placed.filter((p) => p.live).length;
      const source = !placed.length ? ''
        : live === placed.length ? ' The positions are reported by the trains themselves.'
          : live ? ` ${live} of ${placed.length} positions ${live === 1 ? 'is' : 'are'} reported by the train itself, the rest estimated from SL's forecasts.`
            : fixesError ? " Live positions are unavailable, so these are estimated from SL's forecasts."
              : " The positions are estimated from SL's forecasts.";
      write(note, !drawn.length ? 'No train on this stretch right now.'
        : `${drawn.length} train${drawn.length === 1 ? '' : 's'} on this stretch. ${drawn.slice().sort((a, b) => a.x - b.x).map((p) => said(p) + '.').join(' ')}${source}`);
    }

    /* Drawn again at a new width at once, and once the faces its texts are
       measured in have arrived; the trains step to their new places. */
    function again() {
      host.classList.add('sl-track-still');
      plan = null;
      if (draw() && shown) render(shown);
      requestAnimationFrame(() => requestAnimationFrame(() => host.classList.remove('sl-track-still')));
    }
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(() => {
        const width = Math.round(svg.getBoundingClientRect().width);
        if (width > 0 && (!plan || width !== plan.width)) again();
      }).observe(host);
    }
    if (document.fonts && document.fonts.addEventListener) {
      document.fonts.addEventListener('loadingdone', () => { if (host.isConnected) { widths.clear(); again(); } });
    }
    draw();

    return {
      takeStations, takeFixes, fixesFailed, bbox, render,
      mark(number) {
        const next = number == null ? null : String(number);
        if (next === marked) return;
        marked = next;
        if (shown) render(shown);
      },
    };
  }

  const api = { create, locate, layout, arrange, kmBetween, runsForward, speedOf, GPS_CORRIDOR_KM, GPS_STALE_MS };
  root.KVOT_SL_TRACK = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof globalThis !== 'undefined' ? globalThis : this));

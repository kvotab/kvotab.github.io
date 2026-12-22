/* ==========================================================================
   THE DEPARTURE BOARDS: WHAT THE JOURNEY PLANNER HAS SAID

   When a train will be at the far end of the relation: Uppsala C for one
   leaving Solna, Solna for one leaving Uppsala. The departures API cannot
   say. It lists three departures per line and direction, and at the far end
   those are the trains already on their way there, not the ones a board is
   counting down to - and Uppsala C, where line 40 ends, lists no arriving
   train at all. SL's journey planner can: asked for trips from here to there,
   it gives each one's forecast at every stop. Its trip id ends in the train
   number that ends SL's journey id, so a trip is joined to a departure by
   identity, the way live positions are, never by being next in a list.

   What the board takes from it is the running time it forecasts, not its
   clock time, and adds that to its own forecast for the departure. The two
   forecasts normally agree to the second; when the departure slips between
   two answers from the planner, the time at the far end slips with it,
   rather than contradicting the countdown above it.

     create({ from, to, directionCode, changed })
       follow(listed)       asks about the departures listed, when there is
                            something new to ask; null when there is not
       trains({ at, arrive })  the direct trains from a moment on, or the last
                            that are there by one, as departures
       again(d)             a train asked about once more, gone or not
       ways(at)             trips with changes
       legOf(d)             the planner's ride for a departure, or null
       age(d)               how long ago it told of it, in ms
       arrival(d)           { when, late } at the far end, or null
       platformWas(d)       the platform it was planned to leave from

   resources/tests/site/test-sl-data.js runs it in Node, on answers made up
   for it. One global, KVOT_SL_PLAN; it needs KVOT_SL_TIME and KVOT_SL_DATA.
   ========================================================================== */
(function (root, factory) {
  const need = (name, file) => root[name] || (typeof require === 'function' ? require(file) : null);
  const api = factory(root, need('KVOT_SL_TIME', './sl-time.js'), need('KVOT_SL_DATA', './sl-data.js'));
  root.KVOT_SL_PLAN = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function (root, TIME, DATA) {
  'use strict';

  /* How often the far-end times are asked for again when nothing on the
     board has changed. A departure that appears or moves is asked about at
     once, and the time shown follows the board's own forecast in between, so
     this only refreshes the planner's idea of the running time. */
  const EVERY_MS = 60 * 1000;
  /* What is remembered of trains nobody lists any more. */
  const KEEP = 60;

  function create({ from, to, directionCode = null, changed = () => {} }) {
    /* A number is a train's for a day: 2266 runs tomorrow as well. */
    const legs = new Map();
    const idOf = (number, when) => `${number}@${TIME.planner(when).date}`;

    async function trains({ at, arrive = false }, how) {
      const answer = await DATA.ask(DATA.plannerUrl({ from, to, at, arrive }), how);
      const found = [];
      for (const leg of DATA.rides(answer).values()) {
        const d = DATA.departureOf(leg, directionCode);
        if (!d.scheduled) continue;
        const id = idOf(d.number, d.scheduled);
        legs.delete(id);                            // the newest last
        legs.set(id, { leg, at: Date.now() });
        found.push(d);
      }
      for (const id of legs.keys()) { if (legs.size <= KEEP) break; legs.delete(id); }
      return found;
    }

    /* Asked after every refresh of the departures, but only goes to the
       network when a departure has appeared or moved, or the last answer is
       a minute old - the running time changes far less often than that. */
    let asked = '', answeredAt = 0, retryAt = 0, asking = null;
    function follow(listed) {
      if (asking) return asking;
      const want = listed.filter((d) => d.number && d.scheduled && d.expected && !DATA.gone(d) && !DATA.cancelled(d));
      /* In whole minutes, as SL revises a train's forecast: one that wobbles
         by seconds is not a train that has moved. */
      const is = want.map((d) => `${d.key}/${Math.round(+d.expected / 60000)}`).join(' ');
      const now = Date.now();
      if (!want.length || now < retryAt || (is === asked && now - answeredAt < EVERY_MS)) return null;
      asking = (async () => {
        /* Usually one request: the planner's next three trips from the first
           departure's minute are the board's three departures. Anything it
           lists that the board does not - a replacement bus, say - takes a
           place among the three, so a departure still unmatched is asked for
           again from its own minute, until an answer brings nothing new. */
        let todo = want;
        for (let round = 0; round < 3 && todo.length; round++) {
          const first = todo.reduce((a, b) => (b.scheduled < a.scheduled ? b : a)).scheduled;
          const got = new Set((await trains({ at: first })).map((d) => idOf(d.number, d.scheduled)));
          const left = todo.filter((d) => !got.has(idOf(d.number, d.scheduled)));
          if (left.length === todo.length) break;
          todo = left;
        }
        asked = is;
        answeredAt = Date.now();
      })()
        .catch((err) => {
          /* Quiet, like the positions: the board is complete without these
             times, and the last ones known still follow the departures. */
          retryAt = Date.now() + EVERY_MS;
          if (typeof root.ignoreFailure === 'function') root.ignoreFailure('sl-board:arrivals', err);
        })
        .finally(() => { asking = null; changed(); });
      return asking;
    }

    const known = (d) => (d && d.number && d.scheduled ? legs.get(idOf(d.number, d.scheduled)) : undefined);
    const legOf = (d) => known(d)?.leg || null;

    /* A departure's own forecast plus the running time, and how many minutes
       that is behind the timetable. */
    function arrival(d) {
      const leg = legOf(d);
      if (!leg || DATA.cancelled(d) || !d.expected) return null;
      if (String(leg.transportation.disassembledName ?? d.line) !== d.line) return null;
      const t = DATA.runningTimes(leg);
      return t && {
        when: new Date(+d.expected + t.run),
        late: Math.round(((d.expected - d.scheduled) + (t.run - t.runPlanned)) / 60000),
      };
    }

    return {
      follow, trains, legOf, arrival,
      age: (d) => (known(d) ? Date.now() - known(d).at : Infinity),
      again: async (d) => { await trains({ at: d.scheduled }, { tries: 2 }); return legOf(d); },
      ways: async (at) => DATA.ways(await DATA.ask(DATA.plannerUrl({ from, to, at, changes: 3 }), { tries: 2 })),
      platformWas(d) { const leg = legOf(d); return (leg && leg.origin?.properties?.stoppingPointPlanned) || ''; },
    };
  }

  return { create, EVERY_MS };
}));

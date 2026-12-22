/* ==========================================================================
   THE DEPARTURE BOARDS: ONE TRAIN OPENED

   Every stop of a train between the two ends of the board, when it is there,
   and where the train is among them: for somebody who is on it, who waits for
   it at the other end, or who is choosing between two.

   sl-board.js opens and closes it, asks for what it shows and hands that over;
   nothing here goes to the network, and the time is handed in.

     paint(element, { departure, leg, fix, now, cfg, link })
         draws the train in an element of the board's, every second; what has
         not changed is not written again. false when the journey is over
       departure   the train as the board lists it (sl-data.js), or last did
       leg         the journey planner's ride on it, or null while there is none
       fix         its last live position as the Worker sent it, or null
       link        an address that opens the page on this train
     clear(element)   closed

   The rules have no page in them and are run in Node by
   resources/tests/site/test-sl-trip.js:

     stopsOf(leg, departure, now)   the stops, each with its times
     whereIs(stops, fix, now)       where the train is among them
     say(stops, place, now, known)  that in words
     seats(stops, from)             how full it is expected to be, in words
     messages(leg, departure)       what SL says of this train and nowhere else

   One global, KVOT_SL_TRIP; it needs KVOT_SL_TIME, KVOT_SL_DATA, KVOT_SL_LIST
   and KVOT_SL_TRACK.
   ========================================================================== */
(function (root, factory) {
  const need = (name, file) => root[name] || (typeof require === 'function' ? require(file) : null);
  const api = factory(root, need('KVOT_SL_TIME', './sl-time.js'), need('KVOT_SL_DATA', './sl-data.js'), need('KVOT_SL_LIST', './sl-list.js'),
    need('KVOT_SL_TRACK', './sl-track.js'));
  root.KVOT_SL_TRIP = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function (root, TIME, DATA, LIST, TRACK) {
  'use strict';

  const { esc, put, hide, span } = LIST;
  const MINUTE = 60 * 1000;

  /* A position older than this is a train that has stopped reporting. */
  const FIX_OLD_MS = 90 * 1000;
  /* How near a station's platform a position is at the station: a train is up
     to 214 m long and reports from one end of itself. Those that stood at the
     stations on 22 December 2026 did so within 130 m of where the planner has
     the platform. */
  const NEAR_KM = 0.25;
  /* A speed holds for the next positions too: a third come without one. */
  const SPEED_KEPT_MS = 30 * 1000;
  /* Further from the line than this, it is not on it. */
  const OFF_KM = 2.5;
  /* The journey is over so long after the last stop: time for the last answer
     to say when the train really was there. */
  const OVER_MS = 2 * MINUTE;
  /* Without an answer about the stops for this long, that is said. */
  const SILENT_MS = 12 * 1000;

  const isLive = (leg) => !!leg && (leg.realtimeStatus || []).includes('MONITORED');
  const isOff = (leg) => !!leg && (leg.realtimeStatus || []).some((x) => /CANCEL/i.test(x));
  /* The planner's names are the timetable's; the boards say Arlanda C. */
  const nameOf = (stop) => String((stop.parent && stop.parent.disassembledName) || stop.name || '').replace(/\s+central$/i, ' C');

  /* ── The stops ──────────────────────────────────────────────────────────── */

  /**
   * A ride's stops, in the order they come.
   *
   * @returns {{ name: string, at: number[]|null, comes: number, leaves: number,
   *   planned: Date, expected: Date, late: number, platform: string, platformWas: string, seats: string }[]}
   *   `comes` and `leaves` in ms; `planned` and `expected` are what a timetable
   *   prints, the departure, and at the last stop the arrival
   */
  function stopsOf(leg, departure, now) {
    const seq = ((leg && leg.stopSequence) || []).filter((s) => s.departureTimePlanned || s.arrivalTimePlanned);
    if (seq.length < 2) return [];
    const time = (stop, what) => {
      const planned = TIME.parse(stop[what + 'TimePlanned']);
      return planned && { planned: +planned, expected: +(TIME.parse(stop[what + 'TimeEstimated']) || planned) };
    };
    /* Until it has left, the board's own forecast for the departure is the
       newer of the two, and every time after it moves with it: the list above
       and the stops below are not to say two things. */
    const first = time(seq[0], 'departure') || time(seq[0], 'arrival');
    const told = departure && departure.expected ? +departure.expected : first.expected;
    const shift = Math.max(told, first.expected) > +now ? told - first.expected : 0;

    let least = -Infinity;
    return seq.map((s, i) => {
      const arrives = i ? time(s, 'arrival') : null, departs = i < seq.length - 1 ? time(s, 'departure') : null;
      const shown = departs || arrives, p = s.properties || {};
      /* Recorded times and forecasts stand side by side here; a train does not
         come to a stop before it has left the one before. */
      const comes = least = Math.max(least, (arrives || shown).expected + shift);
      const leaves = least = Math.max(least, shown.expected + shift);
      const platform = p.platformName || (s.type === 'platform' ? s.disassembledName : '') || '';
      return {
        name: nameOf(s),
        at: Array.isArray(s.coord) && s.coord.length === 2 && s.coord.every(Number.isFinite) ? s.coord : null,
        comes, leaves, planned: new Date(shown.planned), expected: new Date(shown.expected + shift),
        late: Math.round((shown.expected + shift - shown.planned) / MINUTE),
        platform, platformWas: p.stoppingPointPlanned && p.stoppingPointPlanned !== platform ? p.stoppingPointPlanned : '',
        seats: p.occupancy || '',
      };
    });
  }

  /* ── Where the train is ─────────────────────────────────────────────────── */

  /*
    A place among the stops:

      i, f       at stop i (f 0), or that part of the way from it to the next
      before     it has not left the first stop
      there      it has come to the last
      km         how far it still is from the first stop, for one on its way there
      reported   by the train itself, not worked out from its times
      speed      in km/h, where the train says it; standing: that it says it stands
  */
  function byPosition(stops, fix, now) {
    if (!fix || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lon) || stops.some((s) => !s.at)) return null;
    const age = Number.isFinite(fix.at) ? now - fix.at : (fix.ageSec || 0) * 1000;
    if (age > FIX_OLD_MS) return null;
    const kx = 111.32 * Math.cos(fix.lat * Math.PI / 180), ky = 110.57;
    /* In km, with the train in the middle. */
    const xy = stops.map((s) => [(s.at[1] - fix.lon) * kx, (s.at[0] - fix.lat) * ky]);
    const { kmh, standing } = TRACK.speedOf(fix.speed);
    let best = null;
    for (let i = 0; i < xy.length - 1; i++) {
      const [ax, ay] = xy[i], dx = xy[i + 1][0] - ax, dy = xy[i + 1][1] - ay, len2 = dx * dx + dy * dy;
      const f = len2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len2)) : 0;
      const off = Math.hypot(ax + f * dx, ay + f * dy);
      if (!best || off < best.off) best = { i, f, off };
    }
    const last = stops.length - 1, km = xy.map(([x, y]) => Math.hypot(x, y));
    const place = { i: best.i, f: best.f, before: false, there: false, km: 0, reported: true, speed: kmh, standing };
    const near = (k) => km[k] <= NEAR_KM;
    /* Past either end of the stretch the nearest place on it is the end. */
    if (best.i === 0 && best.f === 0 && !near(0)) return Object.assign(place, { before: true, km: km[0] });
    if (best.i === last - 1 && best.f === 1 && !near(last)) return Object.assign(place, { i: last, f: 0, there: true });
    if (best.off > OFF_KM) return null;
    const k = km[best.i] <= km[best.i + 1] ? best.i : best.i + 1;
    if (near(k)) Object.assign(place, { i: k, f: 0, there: k === last, before: k === 0 && now < stops[0].leaves });
    return place;
  }

  function byTimes(stops, now) {
    const last = stops.length - 1, place = { i: 0, f: 0, before: false, there: false, km: 0, reported: false, speed: null, standing: false };
    if (now < stops[0].leaves) return Object.assign(place, { before: true });
    while (place.i < last && now >= stops[place.i + 1].comes) place.i++;
    if (place.i === last) return Object.assign(place, { there: true });
    const { leaves } = stops[place.i], run = stops[place.i + 1].comes - leaves;
    if (now > leaves && run > 0) place.f = Math.min(1, (now - leaves) / run);
    return place;
  }

  /** Where a train is: by its own position while that is new, else by its times. */
  function whereIs(stops, fix, now) {
    return byPosition(stops, fix, +now) || byTimes(stops, +now);
  }

  /* ── In words ───────────────────────────────────────────────────────────── */

  /**
   * What there is to say of where the train is.
   *
   * @param {boolean} known  SL has followed the train: without that the times
   *   are only the timetable's, and are said to be
   * @returns {{ strong: string, rest: string, late: string, where: string }}
   */
  function say(stops, place, now, known) {
    const end = stops[stops.length - 1], from = stops[0].name, said = { strong: '', rest: '', late: '', where: '' };
    if (place.there) {
      if (!known && !place.reported) return Object.assign(said, { strong: '', rest: `It was due at ${end.name} at ${TIME.hhmm(end.planned)}.` });
      return Object.assign(said, { strong: `At ${end.name}`, rest: `since ${TIME.hhmm(Math.min(end.comes, +now))}`, late: end.late >= 2 ? `${end.late} min late` : '' });
    }
    if (place.before) {
      if (!place.reported) return said;
      const km = Math.round(place.km);
      said.where = place.km ? `The train is on its way, ${km < 1 ? 'less than 1 km' : `about ${km} km`} from ${from}.` : `The train is at ${from}.`;
      return said;
    }
    const min = Math.floor((end.comes - now) / MINUTE), at = stops[place.i].name;
    if (min >= 1) Object.assign(said, { strong: span(min), rest: `to ${end.name}, there ${TIME.hhmm(end.comes)}` });
    else Object.assign(said, { strong: 'Now', rest: `coming in to ${end.name}` });
    if (end.late >= 2) said.late = `${end.late} min late`;
    const where = place.f ? `between ${at} and ${stops[place.i + 1].name}` : `at ${at}`;
    const speed = !place.f ? '' : place.standing ? ', standing still' : place.speed !== null ? `, ${place.speed} km/h` : '';
    said.where = `${place.reported ? '' : known ? 'By SL’s forecast ' : 'By the timetable '}${where}${speed}.`;
    said.where = said.where[0].toUpperCase() + said.where.slice(1);
    return said;
  }

  /* The planner's words for how full a train is when it leaves a stop. */
  const FULL = { MANY_SEATS: ['many free seats', 'many'], FEW_SEATS: ['few free seats', 'few'], STANDING_ONLY: ['standing room only', 'standing room only'] };
  /** "few free seats expected, many from Häggvik": from a stop on, or '' where it is not said. */
  function seats(stops, from = 0) {
    const runs = [];
    for (const s of stops.slice(from, -1)) {
      if (FULL[s.seats] && !(runs.length && runs[runs.length - 1].seats === s.seats)) runs.push(s);
    }
    return runs.length ? `${FULL[runs[0].seats][0]} expected${runs.slice(1).map((s) => `, ${FULL[s.seats][1]} from ${s.name}`).join('')}` : '';
  }

  const plain = (text) => String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  /**
   * What SL says of this very train. A lift or an entrance is the station's,
   * and stands below the list with the line's other notices; what the train's
   * own row says already is not said again.
   */
  function messages(leg, departure) {
    const have = ((departure && departure.deviations) || []).map((d) => plain(d.message)), found = [];
    for (const info of (leg && leg.infos) || []) {
      if (info.properties && info.properties.facilityType) continue;
      if (root.KVOT_SL_NOTICES && root.KVOT_SL_NOTICES.shows(String(info.id || '').replace(/^\D+/, ''))) continue;
      for (const link of info.infoLinks || []) {
        const text = String(link.title || '').trim(), p = plain(text);
        if (!p || have.some((h) => h.includes(p))) continue;
        have.push(p);
        found.push(text);
      }
    }
    return found;
  }

  /* ── On the page ────────────────────────────────────────────────────────── */

  const open = new WeakMap();        // element -> what is drawn in it

  function build(element) {
    element.innerHTML = `<p class="sl-trip-lead"></p><p class="sl-trip-where"></p>
      <div class="sl-stops-box" hidden><ol class="sl-stops"></ol><div class="sl-stops-train" aria-hidden="true"><i></i></div></div>
      <div class="sl-trip-told" lang="sv" hidden></div>
      <div class="sl-trip-foot"><span class="sl-trip-facts"></span>
        <button type="button" class="sl-more-button sl-trip-send" hidden></button></div>
      <input class="sl-trip-link" type="text" readonly aria-label="The link to this train" hidden>`;
    const $ = (name) => element.querySelector('.sl-' + name);
    const s = { lead: $('trip-lead'), where: $('trip-where'), box: $('stops-box'), list: $('stops'), train: $('stops-train'), line: $('stops-train i'),
      told: $('trip-told'), facts: $('trip-facts'), send: $('trip-send'), link: $('trip-link'),
      key: null, leg: null, since: null, speed: null, to: null, said: '' };
    s.send.addEventListener('click', () => send(s));
    s.link.addEventListener('focus', () => s.link.select());
    return s;
  }

  /* A phone's own sheet for sending it on; elsewhere the address is copied, and
     where a browser does not let a page do that it is shown, to be copied by
     hand. */
  const phone = () => typeof navigator.share === 'function' && typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  async function send(s) {
    if (!s.to) return;
    if (phone()) {
      try { await navigator.share(s.to); } catch (e) { /* closed without sending it */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(s.to.url);
      s.said = 'Link copied';
      setTimeout(() => { s.said = ''; name(s); }, 2500);
    } catch (e) {
      s.link.value = s.to.url;
      hide(s.link, false);
      s.link.focus();
    }
    name(s);
  }
  const name = (s) => put(s.send, s.said || (phone() ? 'Send this train' : 'Copy link'));

  function stopHtml(s, place, i, last) {
    const moved = Math.abs(s.late) >= 2;
    const end = i === 0 || i === last;
    /* The platform at the two ends only: nobody gets on or off here in between. */
    const platform = end && s.platform ? (s.platformWas
      ? `<small>Pl.</small> <b class="sl-plat-new">${esc(s.platform)}</b> <small>not ${esc(s.platformWas)}</small>`
      : `<small>Pl.</small> ${esc(s.platform)}`) : '';
    return `<span class="sl-stop-time">${moved ? `<s>${TIME.hhmm(s.planned)}</s> <b class="${s.late > 0 ? 'sl-stop-late' : 'sl-stop-early'}">${TIME.hhmm(s.expected)}</b>` : TIME.hhmm(s.planned)}</span>`
      + `<span class="sl-stop-dot"></span><span class="sl-stop-name">${esc(s.name)}</span><span class="sl-stop-plat">${platform}</span>`;
  }

  function paintStops(s, stops, place, cancelled, line) {
    const last = stops.length - 1;
    while (s.list.children.length > stops.length) s.list.lastChild.remove();
    while (s.list.children.length < stops.length) s.list.appendChild(s.list.ownerDocument.createElement('li'));
    stops.forEach((stop, i) => {
      const li = s.list.children[i], passed = !place.before && (i < place.i || (i === place.i && place.f > 0));
      put(li, stopHtml(stop, place, i, last));
      const cls = [i === 0 || i === last ? 'sl-stop-end' : '', passed && !cancelled ? 'sl-stop-passed' : ''].filter(Boolean).join(' ');
      if (li.className !== cls) li.className = cls;
      /* Which it is at is drawn, and has to be there for whoever hears it. */
      const here = !cancelled && !place.before && i === place.i && !place.f ? 'step' : null;
      if (li.getAttribute('aria-current') !== here) { if (here) li.setAttribute('aria-current', here); else li.removeAttribute('aria-current'); }
    });
    LIST.toggle(s.box, 'sl-stops-moved', stops.some((stop) => Math.abs(stop.late) >= 2));
    LIST.toggle(s.box, 'sl-stops-cancel', cancelled);
    const along = (place.i + place.f).toFixed(3);
    if (s.along !== along) { s.along = along; s.box.style.setProperty('--along', along); }
    put(s.line, esc(line));
    /* Not drawn where it is not on the stretch: still on its way to the first
       stop, or known only not to have left. */
    hide(s.train, cancelled || (place.before && (!place.reported || place.km > 0)));
    hide(s.box, false);
  }

  function paint(element, { departure, leg, fix, now, cfg, link }) {
    let s = open.get(element);
    if (!s || s.key !== departure.key) {
      s = build(element);
      s.key = departure.key;
      open.set(element, s);
    }
    /* The planner forgets how a train went as soon as it has gone: its last
       answers have only the timetable again. What it said while it followed
       the train is kept, unless it says that the train is cancelled. */
    if (leg && (isLive(leg) || isOff(leg) || !isLive(s.leg))) s.leg = leg;
    const t = +now, cancelled = DATA.cancelled(departure) || isOff(s.leg);
    const stops = stopsOf(s.leg, departure, now);
    const share = link && link.includes('#train=') ? link : '';
    hide(s.send, !share);
    name(s);

    if (!stops.length) {
      if (s.since === null) s.since = t;
      put(s.lead, cancelled ? '<b>Cancelled</b>' : '');
      put(s.where, t - s.since < SILENT_MS ? 'Asking for its stops…' : 'SL’s journey planner has not told of its stops. The board goes on asking.');
      put(s.facts, departure.number ? `Train ${esc(departure.number)}` : '');
      s.to = share && { title: `${TIME.hhmm(departure.scheduled)} to ${cfg.toName}`, url: share };
      return true;
    }

    const place = whereIs(stops, cancelled ? null : fix, now), known = isLive(s.leg);
    if (place.speed !== null) s.speed = { kmh: place.speed, at: t };
    else if (place.reported && !place.standing && s.speed && t - s.speed.at < SPEED_KEPT_MS) place.speed = s.speed.kmh;
    const says = cancelled ? { strong: 'Cancelled', rest: '', late: '', where: '' } : say(stops, place, now, known);
    put(s.lead, (says.strong ? `<b>${esc(says.strong)}</b> ` : '') + esc(says.rest) + (says.late ? ` <span class="sl-trip-late">${esc(says.late)}</span>` : ''));
    put(s.where, esc(says.where));
    paintStops(s, stops, place, cancelled, departure.line);

    const full = place.there || cancelled ? '' : seats(stops, place.before ? 0 : place.i);
    const short = ((s.leg.transportation || {}).properties || {}).shortTrain === true;
    put(s.facts, [departure.number ? `Train ${departure.number}` : '', short ? 'short train' : '', full].filter(Boolean).map(esc).join(' · '));
    const told = messages(s.leg, departure);
    put(s.told, told.map((m) => `<p>${esc(m)}</p>`).join(''));
    hide(s.told, !told.length);

    const end = stops[stops.length - 1];
    s.to = share && { title: `${TIME.hhmm(departure.scheduled)} ${stops[0].name} → ${end.name}`,
      text: `The ${TIME.hhmm(departure.scheduled)} from ${stops[0].name}, at ${end.name} ${TIME.hhmm(end.comes)}:`, url: share };
    return !(place.there && t > end.comes + OVER_MS);
  }

  function clear(element) {
    open.delete(element);
    element.textContent = '';
  }

  return { paint, clear, stopsOf, whereIs, say, seats, messages };
}));

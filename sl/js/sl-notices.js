/* ==========================================================================
   THE DEPARTURE BOARDS: WHAT SL SAYS IS WRONG

   SL's notices about line 40 between Uppsala C and Solna: a disturbance, track
   work, a lift that is out of order. From SL Deviations on Trafiklab, open and
   keyless as the other services are:

     https://deviations.integration.sl.se/v1/messages?future=true&line=40&transport_mode=TRAIN

   with every notice that stands now or is decided for later, in Swedish only.

   What the boards show of them:

     at once   under the list, in a box: what disturbs the trains between the
               two ends and stands now, or will within a day. A line each, that
               opens on the whole notice
     in a line below the drawing of the line: that a lift is closed at one of
               the two ends, that work is planned, that something is wrong
               elsewhere on the line. It opens on them
     not       a lift or an entrance at any other station

   and with them what SL's departures say of the station itself, where no
   notice says the same.

     create(host, cfg)
       poll()                  called with every refresh; asks when it is time to
       render(now, messages)   called every second; `messages` are the
                               departures' own: [{ message, level }]
     shows(id)                 whether a notice is on the page, by SL's number

   The rules have no page in them and are run in Node by
   resources/tests/site/test-sl-notices.js:

     read(answer, ends)        SL's answer as notices that concern the board
     sorted(notices, now)      { now, later }: for the box, and for the line
     period(notice, now)       when it holds, in words
     lineWords(later, now)     the line that stands for those
     same(message, notice)     whether a departure's message is that notice

   One global, KVOT_SL_NOTICES; it needs KVOT_SL_TIME, KVOT_SL_DATA and
   KVOT_SL_LIST.
   ========================================================================== */
(function (root, factory) {
  const need = (name, file) => root[name] || (typeof require === 'function' ? require(file) : null);
  const api = factory(root, need('KVOT_SL_TIME', './sl-time.js'), need('KVOT_SL_DATA', './sl-data.js'), need('KVOT_SL_LIST', './sl-list.js'));
  root.KVOT_SL_NOTICES = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function (root, TIME, DATA, LIST) {
  'use strict';

  const { esc, put, hide } = LIST;
  const LINE = '40';
  const ADDRESS = `https://deviations.integration.sl.se/v1/messages?future=true&line=${LINE}&transport_mode=TRAIN`;
  const MINUTE = 60 * 1000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

  /* SL asks for no more than one request a minute, of anybody. */
  const EVERY_MS = 2 * MINUTE, AGAIN_MS = MINUTE;
  /* The last answer serves the next visit, and the other board, this long. */
  const KEPT_MS = 30 * MINUTE;
  const KEY = 'kvot.sl.notices';

  /* The stations between the two ends, by the number SL's notices know a
     station by, which is not the one its departures are asked for with. */
  const STRETCH = new Map([[5007, 'Uppsala C'], [5006, 'Knivsta'], [5001, 'Arlanda C'], [5101, 'Upplands Väsby'], [5091, 'Rotebro'],
    [5081, 'Norrviken'], [5071, 'Häggvik'], [5061, 'Sollentuna'], [5051, 'Helenelund'], [5041, 'Ulriksdal'], [5031, 'Solna']]);

  const THINGS = { LIFT: 'a lift', ESCALATOR: 'an escalator', ENTRANCE: 'an entrance' };

  /* ── The rules ──────────────────────────────────────────────────────────── */

  /**
   * SL's answer as the notices that concern a ride between the ends.
   *
   * @param {string[]} ends  the two stations' names
   * @returns {{ id: string, title: string, text: string, from: number, upto: number|null,
   *   weight: number, here: boolean, closed: string, link: string }[]}
   *   `here`: on the way, not elsewhere on the line; `closed`: "a lift closed at Solna", where it is that
   */
  function read(answer, ends) {
    const found = new Map();
    for (const m of Array.isArray(answer) ? answer : []) {
      const said = (m.message_variants || []).find((v) => v.language === 'sv') || (m.message_variants || [])[0];
      const from = TIME.parse(m.publish && m.publish.from), upto = TIME.parse(m.publish && m.publish.upto);
      if (!said || !String(said.header || '').trim() || !from) continue;
      const areas = ((m.scope || {}).stop_areas || []).map((a) => STRETCH.get(a.id) || null);
      const facility = (m.categories || []).find((c) => c.group === 'FACILITY'), at = areas.find((a) => ends.includes(a));
      /* A lift is of use at the station one gets on or off at. */
      if (facility && !at) continue;
      const id = String(m.deviation_case_id ?? `${m.created}${said.header}`), p = m.priority || {};
      const link = /^https:\/\/([\w-]+\.)*sl\.se(\/|$)/.test(said.weblink || '') ? said.weblink : '';
      const notice = { id, title: said.header.trim(), text: String(said.details || '').trim(), from: +from, upto: upto ? +upto : null,
        weight: p.importance_level || 0, here: !areas.length || areas.some(Boolean),
        closed: facility ? `${THINGS[facility.type] || 'something'} closed at ${at}` : '', link, version: m.version || 0 };
      if (!found.has(id) || found.get(id).version < notice.version) found.set(id, notice);
    }
    return [...found.values()];
  }

  /** What disturbs the trains now, or will within a day; and the rest: what is closed, for later, or elsewhere. */
  function sorted(notices, now) {
    const t = +now, stands = notices.filter((n) => n.upto === null || n.upto > t);
    const soon = (n) => n.here && !n.closed && n.from - t < DAY;
    const kind = (n) => (n.closed ? 0 : n.here ? 1 : 2);
    return { now: stands.filter(soon).sort((a, b) => b.weight - a.weight || a.from - b.from),
      later: stands.filter((n) => !soon(n)).sort((a, b) => kind(a) - kind(b) || a.from - b.from) };
  }

  /** When a notice holds: "until 18:00", "until 30 December", "from tomorrow 00:30 to Friday 04:30". */
  function period(n, now) {
    const t = +now, day = (x) => (TIME.days(x, t) ? TIME.dayName(x, t) : '');
    const when = (x) => [day(x), TIME.hhmm(x)].filter(Boolean).join(' ');
    if (n.from <= t) {
      /* How long a lift is out of order is a guess of SL's, put weeks ahead. */
      if (n.upto === null || n.upto - t > 60 * DAY) return '';
      return `until ${TIME.days(n.upto, t) > 6 ? day(n.upto) : when(n.upto)}`;
    }
    if (n.upto === null) return `from ${when(n.from)}`;
    return TIME.days(n.from, n.upto) === 0 ? `${day(n.from) || 'today'} ${TIME.hhmm(n.from)}–${TIME.hhmm(n.upto)}` : `from ${when(n.from)} to ${when(n.upto)}`;
  }

  /** The line that stands for the notices not shown at once. */
  function lineWords(later, now) {
    const some = (list, one, more) => (list.length ? [list.length === 1 ? one : `${list.length} ${more}`] : []);
    const planned = later.filter((n) => n.here && !n.closed), first = planned.length ? TIME.dayName(planned[0].from, now) : '';
    return `Line ${LINE}: ${[...new Set(later.filter((n) => n.closed).map((n) => n.closed)),
      ...some(planned, `a planned change from ${first}`, `planned changes, the first from ${first}`),
      ...some(later.filter((n) => !n.here), 'a notice about another part of the line', 'notices about other parts of the line')].join(', ')}`;
  }

  const words = (text) => String(text || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  /**
   * Whether a message among the departures is a notice shown in full. The two
   * services word it nearly alike ("är avstängd på grund av tekniskt fel", "är
   * avstängd sedan 2026-12-02 på grund av tekniskt fel"), and only the notice
   * has a number.
   */
  function same(message, notice) {
    const has = new Set(words(`${notice.title} ${notice.text}`)), said = words(message);
    if (!said.length) return true;
    if (said.length < 5) return words(notice.title).join(' ') === said.join(' ');
    return said.filter((w) => has.has(w)).length >= said.length * 0.9;
  }

  /* ── On the page ────────────────────────────────────────────────────────── */

  const onPage = new Set();

  const CHEVRON = '<svg class="sl-notice-turn" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  /* A notice's text, in paragraphs as SL has set it. */
  const textHtml = (text) => text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  function noticeHtml(n, now) {
    const when = period(n, now), title = `<span class="sl-notice-title" lang="sv">${esc(n.title)}</span>${when ? ` <small>${esc(when)}</small>` : ''}`;
    if (!n.text && !n.link) return `<p class="sl-notice${n.weight >= 5 ? ' sl-notice-major' : ''}">${title}</p>`;
    return `<details class="sl-notice${n.weight >= 5 ? ' sl-notice-major' : ''}" data-id="${esc(n.id)}"><summary>${CHEVRON}<span>${title}</span></summary>`
      + `<div class="sl-notice-text" lang="sv">${textHtml(n.text)}${n.link ? `<p><a href="${esc(n.link)}" target="_blank" rel="noopener noreferrer">Läs mer på sl.se</a></p>` : ''}</div></details>`;
  }

  function create(host, cfg) {
    const ends = [cfg.fromName, cfg.toName];
    let notices = [], answeredAt = -Infinity, askAt = -Infinity, asking = false, doubted = false;

    /* The box is where a reader of the list comes to it, before the drawing;
       the line is where the board has its notices, after it. */
    const doc = host.ownerDocument, nowBox = doc.createElement('div'), lineBox = doc.createElement('details'), track = host.parentNode.querySelector('.sl-track');
    nowBox.className = 'sl-deviations sl-notices sl-notices-now';
    nowBox.hidden = true;
    host.parentNode.insertBefore(nowBox, track || host);
    host.classList.add('sl-notices', 'sl-notices-line');
    host.textContent = '';
    lineBox.innerHTML = `<summary>${CHEVRON}<span></span></summary><div></div>`;
    const saidBox = doc.createElement('div');
    host.append(saidBox, lineBox);
    const lineSays = lineBox.querySelector('summary span'), lineList = lineBox.lastChild;

    const take = (answer, at) => { notices = read(answer, ends); answeredAt = at; };
    try {
      const last = JSON.parse(localStorage.getItem(KEY)), age = last ? Date.now() - last.at : NaN;
      if (age >= 0 && age < KEPT_MS && Array.isArray(last.answer)) { take(last.answer, last.at); askAt = last.at + EVERY_MS; }
    } catch (e) { /* no storage, or another's: asked for at once */ }

    function poll() {
      const at = Date.now();
      /* A clock set back would otherwise put the next question off for as long. */
      if (asking || (at < askAt && askAt - at <= EVERY_MS)) return;
      asking = true;
      askAt = at + AGAIN_MS;
      DATA.ask(ADDRESS).then((answer) => {
        /* SL's departures service answers with an empty list now and then when
           it has too much to do. Should this one, what disturbs the trains is
           not over: an empty list after one with notices has to come twice. */
        doubted = !answer.length && !!notices.length && !doubted;
        if (doubted) return;
        take(answer, at);
        askAt = at + EVERY_MS;
        try { localStorage.setItem(KEY, JSON.stringify({ at, answer })); } catch (e) { /* asked again by the next visit */ }
      }).catch((err) => {
        /* Quiet: the list has every train with what is wrong with it. */
        if (typeof root.ignoreFailure === 'function') root.ignoreFailure('sl-board:notices', err);
      }).finally(() => { asking = false; });
    }

    /* What a reader has opened stays open when the list is written again. */
    function write(el, html) {
      if (el.slHtml === html) return;
      const open = [...el.querySelectorAll('details[open]')].map((d) => d.dataset.id);
      const had = el.contains(document.activeElement) ? document.activeElement.closest('details') : null, id = had && had.dataset.id;
      put(el, html);
      for (const d of el.querySelectorAll('details')) {
        if (open.includes(d.dataset.id)) d.open = true;
        if (id && d.dataset.id === id) d.querySelector('summary').focus({ preventScroll: true });
      }
    }

    function render(now, messages) {
      /* An answer so old says nothing of what is wrong now. */
      const { now: current, later } = sorted(Date.now() - answeredAt < KEPT_MS ? notices : [], now);
      const told = messages.filter((m) => !current.concat(later).some((n) => same(m.message, n)));
      onPage.clear();
      for (const n of current.concat(later)) onPage.add(n.id);

      const major = (m) => m.level >= 5;
      const said = (list) => (list.length ? `<h2 class="sl-dev-title">At ${esc(cfg.fromName)}</h2>`
        + list.map((m) => `<p class="sl-notice${major(m) ? ' sl-notice-major' : ''}" lang="sv">${esc(m.message)}</p>`).join('') : '');
      const loud = said(told.filter(major)) + (current.length ? `<h2 class="sl-dev-title">SL about line ${LINE}</h2>${current.map((n) => noticeHtml(n, now)).join('')}` : '');
      const quiet = said(told.filter((m) => !major(m)));
      write(nowBox, loud);
      hide(nowBox, !loud);
      write(saidBox, quiet);
      hide(saidBox, !quiet);
      if (later.length) {
        put(lineSays, esc(lineWords(later, now)));
        write(lineList, later.map((n) => noticeHtml(n, now)).join(''));
      }
      hide(lineBox, !later.length);
      hide(host, !quiet && !later.length);
    }

    return { poll, render };
  }

  return { create, shows: (id) => onPage.has(String(id)), read, sorted, period, lineWords, same, EVERY_MS };
}));

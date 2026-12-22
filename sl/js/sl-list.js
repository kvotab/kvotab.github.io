/* ==========================================================================
   THE DEPARTURE BOARDS: THE LIST

   The next train large, the ones after it a line each. This file has the
   words and the painting; what there is to list, and when to look again, is
   sl-board.js's.

   The words, which know nothing of the page and are run in Node by
   resources/tests/site/test-sl-list.js:

     span(min)            '11 min', '1 h', '1 h 11 min'
     count(d, now)        what stands large: { big, small, hours, minutes }
     badge(d, now)        { text, kind }: on time, late, cancelled, planned
     spoken(d, ctx)       the train in a sentence, for a screen reader

   The painting. It is done every second, and only what has changed is
   written: a button in the list keeps the keyboard, a selection stays
   selected and a screen reader is not told the same again.

     rows(ol, on)         .paint(departures, ctx) keeps one row for each, by key
     hero(host, on)       .paint(departure, ctx), or null for none

   ctx, what a departure is painted with:
     now         Date, the true time
     toName      the far end
     walk        minutes to the station, 0 where not told
     arrival(d)  { when, late } at the far end, or null
     arrivals    whether the board shows the far end at all
     open        the key of the train opened, if one is
     canOpen     whether a train can be opened
     clock, day  for a list at another time: the clock time stands large, and
                 a day is named where it is not this one

   One global, KVOT_SL_LIST; it needs KVOT_SL_TIME, KVOT_SL_DATA and
   KVOT_SL_LEAVE.
   ========================================================================== */
(function (root, factory) {
  const need = (name, file) => root[name] || (typeof require === 'function' ? require(file) : null);
  const api = factory(root, need('KVOT_SL_TIME', './sl-time.js'), need('KVOT_SL_DATA', './sl-data.js'),
    need('KVOT_SL_LEAVE', './sl-leave.js'));
  root.KVOT_SL_LIST = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function (root, TIME, DATA, LEAVE) {
  'use strict';

  const esc = (v) => (typeof root.kvotEscapeHtml === 'function'
    ? root.kvotEscapeHtml(v)
    : String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));

  /* ── The words ──────────────────────────────────────────────────────────── */

  /** A length of time as one says it. */
  function span(min) {
    const h = Math.floor(min / 60), m = min % 60;
    if (!h) return `${m} min`;
    return m ? `${h} h ${m} min` : `${h} h`;
  }

  /*
    The time left, as it stands large.

    Whole minutes are counted down, not rounded: with 7 min 40 s left it says
    7, as SL's own signs do (sampled 22 December 2026: 16.51 minutes left read
    "16 min" there), and as is right for somebody on the way. Rounded, the
    board said 8 while the sign over the platform said 7.

    Under two minutes it is to the second: that is when it is being watched,
    and a number that visibly moves is what "live" means.

    Past an hour a count of minutes stops meaning anything. The next train
    then has its clock time large, with the wait and the day under it, and a
    row its wait in hours and minutes, the clock time standing beside it.
  */
  function count(d, now) {
    if (DATA.cancelled(d)) return { big: '—', small: 'cancelled' };
    const sec = Math.floor((d.expected - now) / 1000);
    /* A train at its first station may stand there long before it leaves. */
    if (DATA.atPlatform(d) && sec < 90) return { big: 'Now', small: 'at the platform' };
    if (sec <= 0) return { big: 'Now', small: 'departing' };
    if (sec < 120) return { big: `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, small: 'min:sec' };
    const min = Math.floor(sec / 60);
    if (min < 60) return { big: String(min), small: 'minutes', minutes: min };
    const day = TIME.days(d.expected, now) ? `${TIME.dayName(d.expected, now)}, ` : '';
    return { big: TIME.hhmm(d.expected), small: `${day}in ${span(min)}`, hours: Math.floor(min / 60), minutes: min % 60 };
  }

  const UNSURE = new Set(['LOSTCONTACT', 'UNRELIABLE']);
  /*
    How the train is doing. "On time" is said of a train SL has a forecast
    for. One that has not set out has none, and its expected time is the
    timetable's whatever the train is going to do: that is a plan, and is
    called one.
  */
  function badge(d, now) {
    if (DATA.cancelled(d)) return { text: 'Cancelled', kind: 'cancel' };
    /* The planner lists trains that have gone as readily as those to come. */
    if (d.planned && now - d.expected > 60000) return { text: 'Departed', kind: '' };
    if (d.delayMin >= 2) return { text: `+${d.delayMin} min`, kind: 'late' };
    if (d.delayMin <= -2) return { text: `−${-d.delayMin} min`, kind: 'early' };
    const label = DATA.STATE_LABEL[d.state];
    if (label) return { text: label, kind: '' };
    if (UNSURE.has(d.prediction)) return { text: 'Uncertain', kind: 'warn' };
    return d.live ? { text: 'On time', kind: 'ok' } : { text: 'Planned', kind: '' };
  }

  const moved = (d) => d.delayMin >= 2 || d.delayMin <= -2;

  /** The train in a sentence. What it says of the wait is left to the caller: it is only true for a minute. */
  function spoken(d, ctx) {
    const parts = [`${TIME.hhmm(d.scheduled)} to ${ctx.toName}`];
    if (DATA.cancelled(d)) return `${parts[0]}, cancelled`;
    if (moved(d)) parts.push(`now expected ${TIME.hhmm(d.expected)}`);
    if (d.platform) parts.push(`platform ${d.platform}`);
    if (!moved(d) && d.live) parts.push('on time');
    return parts.join(', ');
  }

  /* ── As HTML ────────────────────────────────────────────────────────────── */

  const badgeHtml = (d, now) => {
    const b = badge(d, now);
    return `<span class="sl-badge${b.kind ? ` sl-badge-${b.kind}` : ''}">${esc(b.text)}</span>`;
  };
  /* "At Uppsala C 21:34": the time the train is expected at the far end, red
     when that is two minutes or more behind the timetable, as a late
     departure is. Nothing at all until the planner has answered. */
  const arrivalHtml = (arr) =>
    `<span class="sl-arr-time${arr.late >= 2 ? ' sl-arr-late' : ''}">${TIME.hhmm(arr.when)}</span>`;
  const messagesHtml = (d) => d.deviations.map((x) => esc(x.message)).join('<br>');
  /* A platform that is not the planned one is the kind of news one misses. */
  const platformHtml = (d, was) => (was && d.platform && was !== d.platform
    ? `<b class="sl-plat-new">${esc(d.platform)}</b> <small>not ${esc(was)}</small>` : esc(d.platform));

  function leaveHtml(d, ctx) {
    if (!ctx.walk || DATA.cancelled(d)) return '';
    const at = LEAVE.leaveBy(d, ctx.walk), w = LEAVE.leaveWords(at, ctx.now);
    return `<span class="sl-time-label">Leave by</span><span class="sl-time sl-leave sl-leave-${w.tone}">`
      + `${TIME.hhmm(at)}${w.text ? ` <small>${esc(w.text)}</small>` : ''}</span>`;
  }

  /** The next train's times, each under its name. */
  function timesHtml(d, ctx) {
    const arr = ctx.arrival(d), was = ctx.platformWas ? ctx.platformWas(d) : '';
    return leaveHtml(d, ctx)
      + `<span class="sl-time-label">Scheduled</span><span class="sl-time${moved(d) ? ' sl-time-struck' : ''}">${TIME.hhmm(d.scheduled)}</span>`
      + (moved(d) ? `<span class="sl-time-label">Expected</span><span class="sl-time sl-time-strong">${TIME.hhmm(d.expected)}</span>` : '')
      + (d.platform ? `<span class="sl-time-label">Platform</span><span class="sl-platform">${platformHtml(d, was)}</span>` : '')
      + (arr ? `<span class="sl-time-label">At ${esc(ctx.toName)}</span><span class="sl-time sl-arr">${arrivalHtml(arr)}</span>` : '');
  }

  /** The cells of a row, by name. */
  function cellsHtml(d, ctx) {
    const c = count(d, ctx.now), arr = ctx.arrival(d), was = ctx.platformWas ? ctx.platformWas(d) : '';
    const day = TIME.days(d.expected, ctx.day || ctx.now);
    const leave = ctx.walk && !DATA.cancelled(d) && LEAVE.canCatch(d, ctx.walk, ctx.now) ? TIME.hhmm(LEAVE.leaveBy(d, ctx.walk)) : '';
    return {
      count: ctx.clock ? `<span class="sl-row-clock">${TIME.hhmm(d.expected)}</span>`
        : c.hours ? `<span class="sl-row-hours">${c.hours}<small>h</small> ${String(c.minutes).padStart(2, '0')}</span>`
          : `${esc(c.big)}${c.minutes ? '<small> min</small>' : ''}`,
      time: (ctx.clock ? (arr ? span(Math.round((arr.when - d.expected) / 60000)) : '')
        : TIME.hhmm(d.scheduled) + (moved(d) ? ` <span class="sl-row-exp">→ ${TIME.hhmm(d.expected)}</span>` : ''))
        + (day ? `<small class="sl-row-day">${esc(TIME.dayName(d.expected, ctx.now))}</small>` : '')
        + (leave ? `<small class="sl-row-leave">leave ${leave}</small>` : ''),
      arr: arr ? `<small>at ${esc(ctx.toName)}</small> ${arrivalHtml(arr)}` : '',
      dest: `<span class="sl-line sl-line-sm">${esc(d.line)}</span> ${esc(d.destination)}`,
      plat: d.platform ? `<small>Pl.</small> ${platformHtml(d, was)}` : '',
      badge: badgeHtml(d, ctx.now),
      dev: messagesHtml(d),
    };
  }

  /* ── On the page ────────────────────────────────────────────────────────── */

  const CHEVRON = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /* Written only when it differs from what was written last. */
  function put(el, html) {
    if (el.slHtml === html) return;
    el.innerHTML = html;
    el.slHtml = html;
  }
  const toggle = (el, name, on) => { if (el.classList.contains(name) !== on) el.classList.toggle(name, on); };
  const hide = (el, on) => { if (el.hidden !== on) el.hidden = on; };

  function paintOpener(button, d, ctx) {
    hide(button, !ctx.canOpen);
    if (!ctx.canOpen) return;
    button.slKey = d.key;
    const open = ctx.open === d.key;
    if (button.getAttribute('aria-expanded') !== String(open)) button.setAttribute('aria-expanded', String(open));
    const label = `Stops of the ${TIME.hhmm(d.scheduled)} to ${ctx.toName}`;
    if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
  }

  /** A list of departures, a line each: one <li> for a train as long as it is listed. */
  function rows(ol, onOpen) {
    const doc = ol.ownerDocument, made = new Map();
    const CELLS = ['count', 'time', 'arr', 'dest', 'plat', 'badge'];

    function make(key) {
      const li = doc.createElement('li');
      li.innerHTML = `<div class="sl-row">
        <span class="sl-row-count"></span><span class="sl-row-time"></span><span class="sl-row-arr sl-arr"></span>
        <span class="sl-row-dest"></span><span class="sl-row-plat"></span><span class="sl-row-badge"></span>
        <button type="button" class="sl-open" aria-expanded="false" hidden>${CHEVRON}</button>
        <span class="sl-row-dev" hidden></span></div>`;
      const row = li.firstElementChild, cell = {};
      for (const name of CELLS.concat('dev')) cell[name] = row.querySelector(`.sl-row-${name}`);
      const opener = row.querySelector('.sl-open');
      const made1 = { li, row, cell, opener, d: null };
      opener.addEventListener('click', () => onOpen(made1.d));
      made.set(key, made1);
      return made1;
    }

    return {
      paint(list, ctx) {
        const want = new Set(list.map((d) => d.key));
        for (const [key, r] of made) if (!want.has(key)) { r.li.remove(); made.delete(key); }
        list.forEach((d, i) => {
          const r = made.get(d.key) || make(d.key);
          r.d = d;
          if (ol.children[i] !== r.li) ol.insertBefore(r.li, ol.children[i] || null);
          const html = cellsHtml(d, ctx);
          for (const name of CELLS) put(r.cell[name], html[name]);
          hide(r.cell.arr, !ctx.arrivals);
          put(r.cell.dev, html.dev);
          hide(r.cell.dev, !html.dev);
          toggle(r.row, 'sl-row-cancel', DATA.cancelled(d));
          toggle(r.li, 'sl-opened', ctx.open === d.key);
          paintOpener(r.opener, d, ctx);
        });
        hide(ol, !list.length);
      },
      /** Where a train's panel goes: its own <li>, or null if it is not listed here. */
      place: (key) => (made.has(key) ? made.get(key).li : null),
      opener: (key) => (made.has(key) ? made.get(key).opener : null),
    };
  }

  /** The next train, large. */
  function hero(host, onOpen) {
    host.innerHTML = `<div class="sl-hero">
      <div class="sl-count"><span class="sl-count-big"></span><span class="sl-count-small"></span></div>
      <div class="sl-details">
        <div class="sl-line-row"><span class="sl-line"></span><span class="sl-dest"></span><span class="sl-hero-badge"></span><button
          type="button" class="sl-open" aria-expanded="false" hidden>${CHEVRON}</button></div>
        <div class="sl-times"></div>
        <div class="sl-row-dev" hidden></div>
      </div></div>`;
    const box = host.firstElementChild, $ = (s) => box.querySelector(s);
    const big = $('.sl-count-big'), small = $('.sl-count-small'), line = $('.sl-line'), dest = $('.sl-dest'),
      state = $('.sl-hero-badge'), times = $('.sl-times'), dev = $('.sl-row-dev'), opener = $('.sl-open');
    let shown = null;
    opener.addEventListener('click', () => onOpen(shown));
    return {
      paint(d, ctx) {
        shown = d;
        hide(host, !d);
        if (!d) return;
        const c = count(d, ctx.now);
        put(big, esc(c.big));
        put(small, esc(c.small));
        put(line, esc(d.line));
        put(dest, esc(d.destination));
        put(state, badgeHtml(d, ctx.now));
        put(times, timesHtml(d, ctx));
        const said = messagesHtml(d);
        put(dev, said);
        hide(dev, !said);
        toggle(box, 'sl-hero-cancel', DATA.cancelled(d));
        toggle(host, 'sl-opened', ctx.open === d.key);
        paintOpener(opener, d, ctx);
      },
      place: (key) => (shown && shown.key === key ? host : null),
      opener: (key) => (shown && shown.key === key ? opener : null),
    };
  }

  return { esc, span, count, badge, spoken, moved, timesHtml, cellsHtml, badgeHtml, put, hide, toggle, rows, hero, CHEVRON };
}));

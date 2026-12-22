/* ==========================================================================
   THE DEPARTURE BOARDS: ANOTHER TIME, AND ANOTHER WAY

   Two parts of a board that are not there until they are wanted.

   Another time: the direct trains that leave after a time, or are there by
   one, on any of the next two weeks' days, three at a time, with Earlier and
   Later. It opens on what was asked the last time, on the first day that time
   is still ahead: somebody who wants to be there by half past eight finds
   tomorrow's trains by pressing one button in the evening.

   Another way: trips with a change, when the next direct train is an hour off
   or more, or the next one is cancelled. At night that is the buses, which go
   when no train does and are there hours before the first one. Only what is
   there sooner than the next direct train is listed, and nothing at all when
   there is no such thing.

     times(host, { plan, siteId, now, open, changed, filled })
        toggle(), show(), close(), shown, paint(ctx), find(key), place(key)
     ways(host, { plan, changed })
        paint(now, direct, cancelled)
     sooner(found, now, there)   the rule: which trips are worth listing
     inWords(ride list)          'bus 595 to Haga norra, then bus 593'

   The rules are run in Node by resources/tests/site/test-sl-list.js.
   One global, KVOT_SL_OTHER; it needs KVOT_SL_TIME and KVOT_SL_LIST.
   ========================================================================== */
(function (root, factory) {
  const need = (name, file) => root[name] || (typeof require === 'function' ? require(file) : null);
  const api = factory(root, need('KVOT_SL_TIME', './sl-time.js'), need('KVOT_SL_LIST', './sl-list.js'));
  root.KVOT_SL_OTHER = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function (root, TIME, LIST) {
  'use strict';

  const MIN = 60000, DAYS = 14;
  const { esc, put, hide } = LIST;
  const quiet = (what, err) => { if (typeof root.ignoreFailure === 'function') root.ignoreFailure(what, err); };

  /* ── Another time ───────────────────────────────────────────────────────── */

  /** The first day on which a clock time is still ahead: 0 today, 1 tomorrow. */
  const dayFor = (hhmm, now) => (+TIME.at(0, hhmm, now) >= +now ? 0 : 1);

  /** An hour from now, on the quarter: where the question starts the first time. */
  function firstTime(now) {
    const t = new Date(Math.ceil((+now + 60 * MIN) / (15 * MIN)) * 15 * MIN);
    return TIME.hhmm(t);
  }

  function times(host, { plan, siteId, now, open, changed, filled = () => {} }) {
    const KEY = `kvot.sl.when.${siteId}`;
    host.innerHTML = `
      <div class="sl-when-form">
        <select class="sl-when-how" aria-label="Leave after, or be there by">
          <option value="leave">Leave after</option><option value="arrive">Be there by</option></select>
        <input class="sl-when-time" type="time" aria-label="Time, Swedish time">
        <select class="sl-when-day" aria-label="Day"></select>
        <button type="button" class="sl-when-close" aria-label="Close">
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>
      </div>
      <button type="button" class="sl-more-button sl-when-earlier" hidden>Earlier</button>
      <ol class="sl-rest" hidden></ol>
      <p class="sl-when-said" role="status"></p>
      <button type="button" class="sl-more-button sl-when-again" hidden>Ask again</button>
      <button type="button" class="sl-more-button sl-when-later" hidden>Later</button>`;
    const $ = (s) => host.querySelector(s);
    const how = $('.sl-when-how'), time = $('.sl-when-time'), day = $('.sl-when-day'), said = $('.sl-when-said'),
      earlier = $('.sl-when-earlier'), later = $('.sl-when-later'), again = $('.sl-when-again');
    const list = LIST.rows($('ol'), (d) => open(d));
    let found = [], asked = 0, timer = null, daysFrom = null, failed = null, opened = false;

    /* The days are named from today, so a page left open over midnight has
       them named anew. */
    function fillDays(chosen) {
      const from = TIME.planner(now()).date;
      if (daysFrom === from && chosen == null) return;
      const keep = chosen == null ? Math.max(0, Number(day.value) - 1) : chosen;
      daysFrom = from;
      day.innerHTML = Array.from({ length: DAYS }, (_, n) => {
        const name = n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : TIME.longDay(TIME.at(n, '12:00', now()));
        return `<option value="${n}">${esc(name)}</option>`;
      }).join('');
      day.value = String(keep);
    }

    function last() {
      try { return JSON.parse(root.localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
    }

    /* One question at a time counts: an answer to one that has been changed
       since is let go. */
    async function ask(question, place) {
      const mine = ++asked;
      failed = null;
      said.textContent = found.length ? '' : 'Asking the journey planner…';
      host.classList.add('sl-when-asking');
      try {
        const more = await plan.trains(question, { tries: 3 });
        if (mine !== asked) return;
        const have = new Set(found.map((d) => d.key));
        const fresh = more.filter((d) => !have.has(d.key));
        found = (place === 'new' ? more : found.concat(fresh)).sort((a, b) => a.scheduled - b.scheduled);
        said.textContent = found.length
          ? (place !== 'new' && !fresh.length ? `No ${place} trains found.` : '')
          : 'No direct trains found then.';
      } catch (err) {
        if (mine !== asked) return;
        quiet('sl-board:another-time', err);
        said.textContent = 'The journey planner did not answer.';
        failed = () => ask(question, place);
      } finally {
        if (mine === asked) {
          host.classList.remove('sl-when-asking');
          changed();
          if (opened) { opened = false; filled(host); }
        }
      }
    }

    function askNew() {
      const at = TIME.at(Number(day.value), time.value, now());
      if (!at) return;
      try { root.localStorage.setItem(KEY, JSON.stringify({ how: how.value, time: time.value })); } catch (e) { /* not kept */ }
      found = [];
      changed();
      ask({ at, arrive: how.value === 'arrive' }, 'new');
    }

    how.addEventListener('change', askNew);
    day.addEventListener('change', askNew);
    /* A time is typed in two or three goes, each of them a time. */
    time.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(askNew, 450); });
    again.addEventListener('click', () => { if (failed) failed(); });
    later.addEventListener('click', () => ask({ at: new Date(+found[found.length - 1].scheduled + MIN) }, 'later'));
    earlier.addEventListener('click', () => {
      const first = found[0], there = plan.arrival(first);
      ask({ at: new Date(+(there ? there.when : first.expected) - MIN), arrive: true }, 'earlier');
    });

    const api = {
      get shown() { return !host.hidden; },
      show() {
        const l = last(), t = /^\d\d:\d\d$/.test(l.time || '') ? l.time : firstTime(now());
        how.value = l.how === 'arrive' ? 'arrive' : 'leave';
        time.value = t;
        fillDays(dayFor(t, now()));
        host.hidden = false;
        opened = true;
        askNew();
      },
      close() { asked++; found = []; host.hidden = true; host.classList.remove('sl-when-asking'); changed(); },
      toggle() { if (api.shown) api.close(); else api.show(); },
      paint(ctx) {
        if (host.hidden) return;
        fillDays();
        const day0 = TIME.at(Number(day.value), '12:00', ctx.now);
        list.paint(found, Object.assign({}, ctx, { clock: true, day: day0 }));
        hide(earlier, !found.length || !!failed);
        hide(later, !found.length || !!failed);
        hide(again, !failed);
      },
      find: (key) => found.find((d) => d.key === key) || null,
      place: (key) => (api.shown ? list.place(key) : null),
      opener: (key) => list.opener(key),
      focus: () => time.focus(),
      closeButton: $('.sl-when-close'),
    };
    return api;
  }

  /* ── Another way ────────────────────────────────────────────────────────── */

  /* An hour's wait is where one starts to wonder what else goes; with a train
     cancelled, half an hour. */
  const WAIT_MIN = 60, WAIT_CANCELLED_MIN = 30;
  const EVERY_MS = 5 * MIN;

  /** Trips that leave from now on and are there at least five minutes sooner, three at the most. */
  function sooner(found, now, there) {
    return found.filter((w) => +w.leaves >= +now - MIN / 2 && (!there || w.arrives - there <= -5 * MIN)
      && !(w.rides.length === 1 && /^train/.test(w.rides[0].on))).slice(0, 3);
  }

  function inWords(rides) {
    return rides.map((r, i) => (i ? 'then ' : '') + r.on + (i < rides.length - 1 ? ` to ${r.to}` : '')).join(', ');
  }

  function ways(host, { plan, changed }) {
    let found = [], askedAt = -Infinity, asking = false;
    host.innerHTML = '<p class="sl-ways-title"></p><ol></ol>';
    const title = host.firstElementChild, ol = host.lastElementChild;
    return {
      paint(now, direct, cancelled) {
        const wait = direct ? (direct.expected - now) / MIN : Infinity;
        if (wait <= (cancelled ? WAIT_CANCELLED_MIN : WAIT_MIN)) { found = []; askedAt = -Infinity; hide(host, true); return; }
        if (!asking && Date.now() - askedAt > EVERY_MS) {
          asking = true;
          askedAt = Date.now();
          plan.ways(now).then((w) => { found = w; }, (err) => quiet('sl-board:ways', err))
            .finally(() => { asking = false; changed(); });
        }
        const arr = direct && plan.arrival(direct);
        const list = sooner(found, now, arr ? arr.when : direct ? direct.expected : null);
        hide(host, !list.length);
        if (!list.length) return;
        put(title, 'Another way, there sooner');
        put(ol, list.map((w) => `<li><span class="sl-ways-times">${TIME.hhmm(w.leaves)} → ${TIME.hhmm(w.arrives)}</span> `
          + `<span class="sl-ways-how">${esc(inWords(w.rides))}</span></li>`).join(''));
      },
    };
  }

  return { times, ways, sooner, inWords, dayFor, firstTime };
}));

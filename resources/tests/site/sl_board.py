"""A page of the SL boards with its board begun when a test is ready for it, and what is read of it.

What the boards' tests share beyond sl_driver.py's Tab: the start held until
the page's time is the browser's own fast time, stand-ins for what a board
hands on or makes heard, and __read(), which says in words what is on it.
"""
import json

from sl_driver import Tab

HELP = r"""(() => {
  /* Every address asked, with the moment. A question that is given up is let go, as a browser does. */
  const world = window.fetch, asked = window.__asked = [];
  window.fetch = function (input, init = {}) {
    const url = String((input && input.url) || input);
    asked.push([__sl.now(), url]);
    if (window.__noNetwork) return Promise.reject(new TypeError('Failed to fetch'));
    const answer = window.__noTrips && url.includes('journeyplanner') ? Promise.resolve(new Response('{"journeys":[]}')) : world.apply(this, arguments);
    return !init.signal ? answer : Promise.race([answer, new Promise((_, no) => init.signal.addEventListener('abort', () => no(new DOMException('given up', 'AbortError'))))]);
  };

  /* The page mounts its board as it loads. Held, it is mounted when the test says so, with the clock where the test wants it. */
  let boards;
  Object.defineProperty(window, 'KVOT_SL', { configurable: true, get: () => boards, set(made) {
    boards = Object.assign({}, made, { mountBoard: (el, cfg) => { window.__mount = () => made.mountBoard(el, Object.assign({}, cfg, window.__config)); return window.__held ? null : window.__mount(); } });
  } });

  /* What the diagram is handed of the stations, with the moment. */
  let tracks;
  const handed = window.__handed = [];
  Object.defineProperty(window, 'KVOT_SL_TRACK', { configurable: true, get: () => tracks, set(made) {
    tracks = Object.assign({}, made, { create: (...what) => { const track = made.create(...what); return Object.assign({}, track, { takeStations(lists, now) {
      handed.push([__sl.now(), lists.map((l) => l && l.map((d) => [d.number, d.state]))]); return track.takeStations(lists, now); } }); } });
  } });

  /* One train's panel, as far as the board is concerned. */
  const trip = window.__trip = { paints: [], clears: 0, over: false };
  const standin = {
    paint(el, what) { trip.paints.push({ number: what.departure.number, key: what.departure.key, leg: what.leg && KVOT_SL_DATA.numberOf(what.leg), fix: what.fix && what.fix.number, link: what.link, now: +what.now, to: what.cfg.toName }); el.textContent = 'Stops of ' + what.departure.number; return !trip.over; },
    clear(el) { trip.clears++; el.textContent = ''; },
  };
  Object.defineProperty(window, 'KVOT_SL_TRIP', { get: () => standin, set() {}, configurable: true });

  /* What a reminder can be heard by. */
  const heard = window.__heard = { notes: [], tones: 0, buzz: 0, asked: 0, answer: 'granted', locks: 0, releases: 0, refuse: false, lock: null };
  class Notice { constructor(title, how) { if (heard.phone) throw new TypeError('Illegal constructor'); heard.notes.push([title, how.body, __sl.now()]); } close() {} }
  Notice.permission = 'default';
  Notice.requestPermission = () => { heard.asked++; Notice.permission = heard.answer; return Promise.resolve(heard.answer); };
  Object.defineProperty(window, 'Notification', { value: Notice, configurable: true, writable: true });
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  class Sound { constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; } resume() { return Promise.resolve(); }
    createOscillator() { heard.tones++; return { frequency: param(), connect: (x) => x, start() {}, stop() {} }; } createGain() { return { gain: param(), connect: (x) => x }; } }
  window.AudioContext = window.webkitAudioContext = Sound;
  Object.defineProperty(navigator, 'vibrate', { value: () => { heard.buzz++; return true; }, configurable: true });
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { async request() {
    if (heard.refuse) { heard.refused = (heard.refused || 0) + 1; throw new DOMException('low battery', 'NotAllowedError'); }
    heard.locks++;
    const lock = heard.lock = new EventTarget();
    lock.release = async () => { heard.releases++; heard.lock = null; lock.dispatchEvent(new Event('release')); };
    return lock; } } });

  const $ = window.$1 = (s, el = document) => el.querySelector(s);
  const on = window.__on = (e) => !!e && e.getClientRects().length > 0;
  /* The words of what is drawn, a space between the pieces. */
  const words = window.__words = (e) => {
    if (!on(e)) return '';
    const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), out = [];
    while (walk.nextNode()) if (on(walk.currentNode.parentElement)) out.push(walk.currentNode.data);
    return out.join(' ').replace(/\s+/g, ' ').trim();
  };
  window.__read = () => {
    const row = (li) => Object.assign(Object.fromEntries(['count', 'time', 'arr', 'dest', 'plat', 'badge', 'dev'].map((n) => [n, words($('.sl-row-' + n, li))])),
      { open: $('.sl-open', li).getAttribute('aria-expanded') === 'true', panel: !!$('.sl-panel', li), off: $('.sl-row', li).classList.contains('sl-row-cancel') });
    const rows = (s) => (on($(s)) ? [...$(s).children].map(row) : []);
    const hero = $('#sl-next .sl-hero'), times = {};
    if (on(hero)) for (const label of hero.querySelectorAll('.sl-time-label')) times[words(label)] = words(label.nextElementSibling);
    return {
      live: words($('#sl-live')), clock: words($('#sl-clock')), note: words($('#sl-note')), said: $('#sl-said').textContent,
      empty: words($('#sl-empty')), old: words($('#sl-old')), strip: words($('#sl-strip-text')), more: words($('#sl-more-said')),
      next: on(hero) ? { count: words($('.sl-count-big', hero)), unit: words($('.sl-count-small', hero)), line: words($('.sl-line', hero)), dest: words($('.sl-dest', hero)),
        badge: words($('.sl-hero-badge', hero)), dev: words($('.sl-row-dev', hero)), times, open: $('.sl-open', hero).getAttribute('aria-expanded') === 'true', panel: !!$('#sl-next .sl-panel') } : null,
      before: rows('#sl-before'), rest: rows('#sl-rest'), when: rows('#sl-when ol'), whenSaid: words($('.sl-when-said')),
      ways: on($('#sl-ways')) ? [...$('#sl-ways ol').children].map(words) : [],
      apart: on($('#sl-apart')) ? words($('.sl-panel-title')) : null, hash: location.hash, title: document.title, focus: document.activeElement.getAttribute('class') || document.activeElement.id,
      paused: $('#board').__slBoard.paused,
    };
  };

  /* The timetable's own trains for this board from this moment on, with what is to be read of each. */
  const hm = window.__hm = (ms) => __sl.localText(ms).slice(11, 16), dayOf = (ms) => Date.UTC(...__sl.localText(ms).slice(0, 10).split('-').map((v, i) => v - (i === 1))) / 86400000;
  window.__truth = (n = 3, now = __sl.now()) => {
    const cfg = $('#board').__slBoard.config, out = [];
    for (let number = 2200; number < 2290; number++) for (const t of __sl.trains(number)) {
      if (t.south !== (cfg.siteId === 6086)) continue;
      const late = (__sl.late[number] || 0) * 60000, here = t.stops.find((s) => s.site === cfg.siteId).planned, there = t.stops.find((s) => s.site === cfg.toSiteId).planned;
      out.push({ number: String(number), planned: here, goes: here + late, there: there + late, late: late / 60000, out: t.stops[0].planned + late - 60000 <= now, off: __sl.cancelled.includes(String(number)) });
    }
    return out.filter((t) => t.goes + 5000 >= now).sort((a, b) => a.goes - b.goes).slice(0, n);
  };
  window.__told = (t, now = __sl.now()) => {
    const left = t.goes - now, sec = Math.floor(left / 1000), min = Math.floor(sec / 60), day = dayOf(t.goes) - dayOf(now);
    const time = hm(t.planned) + (Math.abs(t.late) >= 2 ? ` → ${hm(t.goes)}` : '') + (day === 1 ? ' tomorrow' : '');
    const h = Math.floor(min / 60), m = min % 60;
    return {
      count: t.off ? '—' : left < 30000 ? 'Now' : sec < 120 ? `${min}:${String(sec % 60).padStart(2, '0')}` : min < 60 ? `${min} min` : `${h} h ${String(m).padStart(2, '0')}`,
      large: t.off ? '—' : left < 30000 ? 'Now' : sec < 120 ? `${min}:${String(sec % 60).padStart(2, '0')}` : min < 60 ? String(min) : hm(t.goes),
      unit: t.off ? 'cancelled' : left < 30000 ? 'at the platform' : sec < 120 ? 'min:sec' : min < 60 ? 'minutes' : `${day === 1 ? 'tomorrow, ' : ''}in ${h} h${m ? ` ${m} min` : ''}`,
      time, there: t.off ? '' : hm(t.there),
      badge: t.off ? 'Cancelled' : Math.abs(t.late) >= 2 ? `+${t.late} min` : left < 30000 ? 'At the platform' : t.out || t.late ? 'On time' : 'Planned',
    };
  };
  window.__press = (s) => { const b = typeof s === 'string' ? $(s) : s; if (!on(b)) throw new Error('not there to be pressed: ' + s); b.focus(); b.click(); };
  window.__count = (what, from = 0) => asked.filter(([at, url]) => at >= from && url.includes(what)).length;
})();
"""

LISTED = "$1('#sl-next') && !$1('#sl-next').hidden"
ARRIVALS = LISTED + " && /\\d\\d:\\d\\d/.test(__words($1('#sl-next .sl-arr')))"


class board:
    """A page with its board: `async with board(...) as t`, and t is its Tab.

    While its clock runs, the board begins its life when the page has loaded,
    at the moment `at`, in the browser's own fast time: `first` seconds of it
    have passed when the test goes on. With runs=False the clock stands still
    and everything else is as in any page. A board that nobody touches pauses
    after a quarter of an hour; here only with idle=True.
    """

    def __init__(self, page='solna.html', at='2026-12-22T20:36:00', runs=True, setup=None, before='', width=1000, height=900, first=1, idle=False, **how):
        self.runs, self.at, self.first = runs, at, first
        before = ('' if idle else 'window.__config = { idleMs: 0 };\n') + before
        self.tab = Tab(page, width, height, setup=dict({'at': at}, **(setup or {})), clock_runs=runs,
                       before=HELP + ('window.__held = true;\n' if runs else '') + before, **how)

    async def __aenter__(self):
        t = await self.tab.__aenter__()
        try:
            if self.runs:
                await t.until("document.readyState === 'complete' && !!window.__mount", 20, 'the page')
                await t.live(0.01)
                await t.js('__sl.set(%s); __mount(); 1' % json.dumps(self.at))
                if self.first:
                    await t.live(self.first)
            else:
                await t.until(ARRIVALS, 20, 'the list')
        except BaseException:
            await self.tab.__aexit__()
            raise
        return t

    async def __aexit__(self, *exc):
        await self.tab.__aexit__(*exc)


async def read(t):
    """What the board shows, in words."""
    return await t.js('__read()')


def nothing_wrong(check, t, name, allowed=()):
    """No part of a test may leave an error on the console, but for what it brings about itself."""
    wrong = [e for e in t.errors() if not any(a in e for a in allowed)]
    check('%s: nothing went wrong in the page' % name, not wrong, wrong[:3])

/*
  A live departure board for one SL commuter-train relation, drawn from the
  SL Transport API on Trafiklab.

  Two pages use it - uppsala.html and solna.html - and they differ only in
  their configuration: which site to ask, which of its departures count as
  "towards the other end", and which neighbouring stations make up the
  corridor the trains are drawn along.

  The API:
    https://transport.integration.sl.se/v1/sites/{id}/departures
  Open, CORS-enabled and keyless, which is what makes a static page possible -
  there is nothing to leak. It returns at most three departures per line and
  direction however wide the forecast window (the OpenAPI spec says so, and
  T-Centralen with a 20-hour window confirmed it), so a board is "the next
  three", and what comes after them is the journey planner's.

  This file mounts the board, decides when to ask and when not to, and hands
  what comes to the others:

    sl-time.js    Swedish time, and the true one, on any device
    sl-data.js    asking SL's services, and a departure as they answer it
    sl-plan.js    what the journey planner has said: the far end, later trains
    sl-list.js    the words and the painting of the next train and the rows
    sl-leave.js   when to leave for a train, a reminder, the screen kept on
    sl-other.js   trains at another time, and other ways when none goes
    sl-track.js   the line below, with the trains on it
    sl-trip.js    one train opened: its stops, and where it is
    sl-notices.js what SL says is wrong

  How fast to ask: the API serves a request every two seconds without
  complaint, but a minute of five-second sampling across twelve journeys saw
  no forecast change at all - SL revises in whole minutes, and only when a
  train is actually running late. Ten seconds is therefore plenty for the
  station the board is about. The corridor's others only place trains on the
  diagram, by times that hold for as long as nobody revises them, and are
  asked every thirty, not all at once: 14 requests a minute, where five
  stations every ten seconds were 30 and SL refused some of them.

  The data are CC BY. The licence requires the page to say it is based on
  information from Trafiklab.se, with a link, and forbids keeping a copy
  beyond a cache: the last answer is kept for the next visit, for ten minutes.
*/
(function (global) {
  'use strict';

  const TIME = global.KVOT_SL_TIME, DATA = global.KVOT_SL_DATA, PLAN = global.KVOT_SL_PLAN,
    LIST = global.KVOT_SL_LIST, LEAVE = global.KVOT_SL_LEAVE, OTHER = global.KVOT_SL_OTHER;
  const { esc, put, hide } = LIST;

  const REFRESH_MS = 10 * 1000;
  const OTHERS_MS = 30 * 1000;
  /* An answer of one of the corridor's other stations feeds the diagram this
     long: a station that is refused once or twice is not a hole in it. */
  const OTHERS_KEPT_MS = 90 * 1000;
  /* After a failure the board asks again soon, and less and less often up to
     a minute: 2, 4, 8, 16, 32, 60 seconds. SL refuses one request in thirty
     or so for no reason that concerns the next one, and a board that then
     waited twenty seconds with nothing to show was the first thing half its
     visitors saw. The corridor's other stations are asked again the same way,
     up to their half minute: askAgain(). */
  const AGAIN_MS = 2 * 1000, AGAIN_MAX_MS = 60 * 1000;
  /*
    With too much to do SL's departures also answer "200" with a list of
    nothing, for a station whose trains are all there again a moment later
    (22 December 2026: several stations at once, twice within a minute). Taken
    at its word it made a live board say that there are no trains. So such an
    answer is taken for none, and asked for again like a refusal. Only where no
    train is known that has yet to come, and so many of them in a row, half a
    minute at the board's own station, is it what it says: twenty hours without
    a train.
  */
  const EMPTY_BELIEVED = 5;
  const TICK_MS = 1000;
  /*
    The API returns at most three departures per line and direction whatever
    window is asked for, so this only decides how far ahead it is willing to
    look - and a board showing two trains because the third is beyond the
    window is a board hiding what somebody came to find out. Twenty hours is
    the API's own maximum: late in the evening the three next trains include
    tomorrow morning's, and they are shown as clock times rather than a count
    of minutes. Asking for a longer window costs no extra requests.
  */
  const FORECAST_MIN = 1200;
  /* Data older than this is refreshed at once, whatever the timers say. A
     laptop lid, a phone in a pocket, a throttled tab: the interval may not
     have fired, but the age of what is on screen is always known. */
  const STALE_MS = REFRESH_MS * 3;
  /* And older than this, the list says from when it is. */
  const OLD_MS = 90 * 1000;
  /* A tab left open is the expensive kind of nobody-looking: it is visible,
     it is on screen, and it polls all night. After this long with no pointer,
     key, scroll or touch the board stops asking and says so; anything at all
     starts it again. It is deliberately long, because a departure board is
     the sort of page a person watches without touching it. A page meant to
     run unattended on a wall passes idleMs: 0, or has "Keep the screen on"
     ticked. */
  const IDLE_MS = 15 * 60 * 1000;
  /* Live positions, when a trains endpoint is configured. Measured against
     Trafikverket: a given train's fix is revised every 5-20 s, and the Worker
     caches for 3, so asking faster returns the same answer twice. Motion
     between fixes is interpolation and a 1 s CSS transition, not polling. */
  const GPS_MS = 3 * 1000;
  /* The one train that is open, where the line below does not reach. */
  const OPEN_FIX_MS = 10 * 1000;
  /* Out of sight with a reminder set, the board asks once a minute. */
  const WATCH_MS = 60 * 1000;
  /* The last answer is shown while the first new one is awaited, if it is no
     older than this. */
  const LAST_MS = 10 * 60 * 1000;
  const LATER_STEP = 3, LATER_MAX = 30;

  const quiet = (what) => (err) => { if (typeof ignoreFailure === 'function') ignoreFailure(what, err); };
  const byExpected = (a, b) => a.expected - b.expected || a.scheduled - b.scheduled;

  const ICON = {
    gear: '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3 6h6M13 6h4M3 14h3M10 14h7"/><circle cx="11" cy="6" r="2"/><circle cx="8" cy="14" r="2"/></g></svg>',
    swap: '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M4 7h11l-3-3M16 13H5l3 3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  function mountBoard(root, config) {
    if (!root) return null;
    /* Mounting twice on one element would leave the first board's timers
       repainting over the second. The element remembers its board. */
    if (root.__slBoard && typeof root.__slBoard.stop === 'function') root.__slBoard.stop();
    /* trainsUrl points at the /trains endpoint of the Worker in
       sl/workers/sl-vehicles.js, which holds the Trafikverket key. Without it the
       board behaves exactly as before, on forecasts alone - live positions are
       an improvement on the estimate, never something the board needs.

       It can also be set from the browser's own storage, which is how to try a
       Worker before committing its URL to the page:

         localStorage.setItem('kvot-sl-trains', 'https://…workers.dev/trains')

       Storage rather than a query parameter on purpose: a URL in the address
       bar is a link somebody can send to somebody else, and a page that
       fetches whatever a link tells it to is a page doing as it is told by a
       stranger. */
    const cfg = Object.assign({ refreshMs: REFRESH_MS, forecast: FORECAST_MIN, corridor: [], directionCode: null, trainsUrl: null, idleMs: IDLE_MS, lines: null, oneWay: false, branches: null, toSiteId: null, otherWay: null }, config);
    if (!cfg.trainsUrl) {
      try { cfg.trainsUrl = localStorage.getItem('kvot-sl-trains') || null; } catch (e) { /* storage unavailable */ }
    }

    /* The stations asked: the corridor the trains are drawn along, which always
       includes the home station. */
    const corridor = cfg.corridor.length ? cfg.corridor : [{ siteId: cfg.siteId, name: cfg.fromName }];
    const n = corridor.length;
    const stations = corridor.map((s) => ({ siteId: s.siteId, departures: null, at: -Infinity, due: -Infinity, asking: null }));
    const home = stations[Math.max(0, corridor.findIndex((s) => s.siteId === cfg.siteId))];
    const others = stations.filter((s) => s !== home);

    const clock = TIME.clock();
    const now = () => clock.now();

    let listed = [];            // the home station's departures towards the far end
    let stopDeviations = [];
    let fetchedAt = null;       // when the home station last answered, by the device's clock
    let lastError = null, failures = 0;
    let round = null, roundAt = -Infinity, homeAsking = null;
    let refreshTimer = null, tickTimer = null, gpsTimer = null, watchTimer = null, againTimer = null;
    const missed = new Set();   // the other stations that did not answer when they were last asked
    let trains = [], fixesAt = null, fixesAsking = false;
    let later = [], laterWanted = 0, laterAsking = false, laterFrom = 0, laterSaid = '';
    let open = null;            // the train opened: { key, d, where, from, askAt, fix, fixAt }
    let reminder = null;        // { key, d, said }
    let sought = 0, notFound = ''; // the train looked for last, and what there is to say when it is not found
    let walk = LEAVE.storedWalk(cfg.siteId);
    const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

    root.classList.add('sl-board');
    if (reducedMotion) root.classList.add('sl-reduced');
    /* The rows keep a column for the far-end time only on a board that shows one. */
    if (cfg.toSiteId) root.classList.add('sl-arrivals');
    const walks = [0].concat(Array.from({ length: 30 }, (_, i) => i + 1), [35, 40, 45, 50, 55, 60, 70, 80, 90]);
    root.innerHTML = `
      <div class="sl-head">
        <div class="sl-relation">
          <span class="sl-from">${esc(cfg.fromName)}</span>
          <span class="sl-arrow" aria-hidden="true">→</span>
          <span class="sl-to">${esc(cfg.toName)}</span>
        </div>
        ${cfg.otherWay ? `<a class="sl-icon sl-swap" href="${esc(cfg.otherWay)}" title="${esc(cfg.toName)} → ${esc(cfg.fromName)}" aria-label="The other way: ${esc(cfg.toName)} to ${esc(cfg.fromName)}">${ICON.swap}</a>` : ''}
        <div class="sl-meta">
          <span class="sl-live" id="sl-live"></span>
          <span class="sl-clock" id="sl-clock" title="Swedish time"></span>
        </div>
        <button type="button" class="sl-icon sl-gear" id="sl-gear" aria-expanded="false" aria-controls="sl-settings"
          title="Settings" aria-label="Settings">${ICON.gear}</button>
      </div>
      <div class="sl-settings" id="sl-settings" hidden>
        <label class="sl-set">Time to get to ${esc(cfg.fromName)}
          <select id="sl-walk">${walks.map((m) => `<option value="${m}">${m ? `${m} min` : 'not set'}</option>`).join('')}</select></label>
        <label class="sl-set" id="sl-awake-row"><input type="checkbox" id="sl-awake"> Keep the screen on</label>
        <label class="sl-set sl-set-theme"><input type="checkbox" id="sl-dark"> Dark colours</label>
        <p class="sl-set-hint">Set how long it takes you to get to the station, and the board says when to leave for each train. It is kept in this browser.</p>
      </div>
      <p class="sl-sr" id="sl-said" role="status"></p>
      <div class="sl-body" id="sl-body" aria-busy="true">
        <div class="sl-strip" id="sl-strip" hidden><p id="sl-strip-text"></p><button type="button" class="sl-more-button" id="sl-strip-button"></button></div>
        <p class="sl-old" id="sl-old" hidden></p>
        <div id="sl-apart" hidden></div>
        <div class="sl-empty" id="sl-empty">Fetching departures…</div>
        <ol class="sl-rest sl-before" id="sl-before" hidden></ol>
        <div id="sl-next" hidden></div>
        <div class="sl-ways" id="sl-ways" hidden></div>
        <ol class="sl-rest" id="sl-rest" hidden></ol>
        <div class="sl-more" id="sl-more" hidden>
          <button type="button" class="sl-more-button" id="sl-later">Later trains</button>
          <button type="button" class="sl-more-button" id="sl-fewer" hidden>Fewer</button>
          <button type="button" class="sl-more-button" id="sl-when-button" aria-expanded="false" aria-controls="sl-when">Another time</button>
          <span class="sl-more-said" id="sl-more-said" role="status"></span>
        </div>
        <section class="sl-when" id="sl-when" aria-label="Trains at another time" hidden></section>
      </div>
      ${n > 1 ? `
      <div class="sl-track" id="sl-track" aria-label="Where the trains are along the line"></div>` : ''}
      <div class="sl-deviations" id="sl-deviations" hidden></div>
      <p class="sl-note" id="sl-note"></p>
      <div class="sl-foot">
        ${n > 1 ? '<div class="sl-legend" id="sl-legend"></div>' : ''}
        <p class="sl-attribution">
          Based on information retrieved from
          <a href="https://www.trafiklab.se/" target="_blank" rel="noopener noreferrer">Trafiklab.se</a>
          (CC&nbsp;BY) and
          <a href="https://www.trafikverket.se/" target="_blank" rel="noopener noreferrer">Trafikverket</a>.
        </p>
      </div>`;

    const $ = (id) => root.querySelector('#' + id);
    const text = (id, value) => { const el = $(id); if (el.textContent !== value) el.textContent = value; };

    const plan = cfg.toSiteId
      ? PLAN.create({ from: cfg.siteId, to: cfg.toSiteId, directionCode: cfg.directionCode, changed: () => render() }) : null;
    const trip = plan && typeof KVOT_SL_TRIP === 'object' ? KVOT_SL_TRIP : null;
    const track = $('sl-track') && typeof KVOT_SL_TRACK === 'object'
      ? KVOT_SL_TRACK.create($('sl-track'), cfg, $('sl-legend'), trip ? (t) => openFromTrack(t) : undefined) : null;
    const notices = typeof KVOT_SL_NOTICES === 'object' ? KVOT_SL_NOTICES.create($('sl-deviations'), cfg) : null;
    const before = LIST.rows($('sl-before'), (d) => toggleTrain(d));
    const next = LIST.hero($('sl-next'), (d) => toggleTrain(d));
    const rest = LIST.rows($('sl-rest'), (d) => toggleTrain(d));
    const when = plan && OTHER.times($('sl-when'), { plan, siteId: cfg.siteId, now, open: (d) => toggleTrain(d, 'when'), changed: () => render(), filled: (el) => reveal(el) });
    const ways = plan && OTHER.ways($('sl-ways'), { plan, changed: () => render() });
    if (!plan) $('sl-more').remove();

    /* ── Asking ───────────────────────────────────────────────────────────── */

    function askStation(s) {
      if (s.asking) return s.asking;
      s.asking = DATA.ask(DATA.departuresUrl(s.siteId, cfg.forecast))
        .then((answer) => {
          const list = answer.departures || [];
          s.empties = list.length ? 0 : (s.empties || 0) + 1;
          if (s.empties) {
            const known = (s === home ? listed : s.departures || []).some((d) => d.expected > now());
            if (known || s.empties < EMPTY_BELIEVED) throw Object.assign(new Error('a list of nothing'), { empty: true });
          }
          s.departures = list.map((d) => DATA.departure(d, now()));
          s.at = Date.now();
          return answer;
        })
        .finally(() => { s.asking = null; });
      return s.asking;
    }

    function takeHome(answer) {
      listed = home.departures.filter(cfg.keep).sort(byExpected);
      stopDeviations = (answer.stop_deviations || []).map((d) => ({
        message: d.message || '', level: d.importance_level ?? 0,
      }));
      fetchedAt = home.at;
      lastError = null;
      failures = 0;
      lastAnswer = answer;
      if (plan && tickTimer !== null) plan.follow(listed);
      if (open && open.fromAddress) openFromAddress();
    }

    /* The corridor's stations as the diagram takes them: each one's last
       answer, while it is worth anything. A train that stood at a platform
       when its station was last asked does not go on standing there until the
       station is asked again; from then on its times place it. */
    function handOver() {
      if (!track) return;
      const at = Date.now();
      track.takeStations(stations.map((s) => {
        if (!s.departures || at - s.at > OTHERS_KEPT_MS) return null;
        return at - s.at < REFRESH_MS + 5000 ? s.departures
          : s.departures.map((d) => (DATA.atPlatform(d) ? Object.assign({}, d, { state: 'EXPECTED' }) : d));
      }), now());
    }

    /* One of the others; true if it has answered. */
    function askOther(s) {
      return askStation(s).then(() => {
        missed.delete(s);
        return true;
      }, (err) => {
        missed.add(s);
        quiet('sl-board:station')(err);
        return false;
      });
    }

    /*
      Until a station has answered, a train that only it lists is not on the
      diagram: between Arlanda and Uppsala those that go north are listed at
      Knivsta alone. So one that was refused, or sent a list of nothing, is not
      left until its turn. It is asked again two seconds later, one station at a
      time, and as soon as it has answered the next. Refused again it goes to the
      end of the row, and the wait is twice as long, up to the half minute in
      which every station has its turn.
    */
    function askAgain(wait = AGAIN_MS) {
      if (againTimer || !missed.size || tickTimer === null) return;
      const timer = againTimer = setTimeout(() => {
        const [s] = missed;
        missed.delete(s);
        Promise.resolve(s && askOther(s)).then((answered) => {
          if (againTimer !== timer) return;             // stopped while the question was out
          againTimer = null;
          if (answered) { handOver(); render(); }
          askAgain(answered ? 0 : Math.min(OTHERS_MS, Math.max(AGAIN_MS, wait * 2)));
        });
      }, wait * (0.85 + Math.random() * 0.3));
    }

    /* One round: the home station, and those of the others whose turn it is.
       The list does not wait for the diagram: it is painted as soon as the
       home station has answered. The promise is kept when all have. */
    function refresh() {
      if (homeAsking) return round;
      const at = Date.now();
      /* The first round, or the first after a pause, asks them all, and sets
         the turns so that they do not come at the same moment again. */
      const fresh = at - roundAt > OTHERS_MS;
      roundAt = at;
      homeAsking = askStation(home).then(takeHome).catch((err) => {
        lastError = err;
        failures++;
        /* One refusal is no news; a minute without an answer is. */
        if (failures === 5 && typeof reportFailure === 'function') reportFailure('sl-board:refresh', err);
        else quiet('sl-board:refresh')(err);
      }).finally(() => {
        homeAsking = null;
        handOver();
        render();
        schedule();
      });
      const asked = [homeAsking];
      others.forEach((s, i) => {
        if (at < s.due - 1000) return;
        s.due = at + (fresh ? cfg.refreshMs * (1 + i % 3) : OTHERS_MS);
        asked.push(askOther(s).then(() => askAgain()));
      });
      if (notices) notices.poll(now());
      round = Promise.all(asked).then(() => { if (asked.length > 1) { handOver(); render(); } });
      return round;
    }

    /* A timeout chain rather than an interval, so the cadence can follow how
       the API is doing. */
    function schedule() {
      if (refreshTimer) clearTimeout(refreshTimer);
      if (tickTimer === null) return;                       // stopped
      const wait = failures ? Math.min(AGAIN_MAX_MS, AGAIN_MS * 2 ** (failures - 1)) * (0.85 + Math.random() * 0.3) : cfg.refreshMs;
      refreshTimer = setTimeout(refresh, wait);
    }

    /*
      The GPS fixes, on their own faster clock. One request, answered by the
      Worker from a three-second cache, so polling it costs the upstream quota
      nothing beyond that one fetch however many people are watching.

      A failure here is quiet by design: the diagram falls back to the
      forecast positions it has always drawn, and says which it is showing.
      Real-time positions are an improvement on the estimate, never a thing
      the board depends on.

      The Worker's answer also says what time it is, which is how the board
      counts right on a device whose clock is wrong: sl-time.js.
    */
    async function askTrains(params) {
      const url = new URL(cfg.trainsUrl, location.href);
      for (const [name, value] of Object.entries(params)) if (value != null) url.searchParams.set(name, value);
      const askedAt = Date.now();
      const data = await DATA.ask(url.href, { patience: 8000 });
      clock.heard(Number(data.timestamp), askedAt, Date.now());
      return data.trains || [];
    }
    async function refreshTrains() {
      if (!cfg.trainsUrl || fixesAsking) return;
      fixesAsking = true;
      try {
        trains = await askTrains({ bbox: track && track.bbox(),
          maxAgeSec: String(Math.round((track ? KVOT_SL_TRACK.GPS_STALE_MS : 90000) / 1000)) });
        if (track) track.takeFixes(trains, now());
        fixesAt = Date.now();
      } catch (err) {
        trains = [];
        if (track) track.fixesFailed(err);
        quiet('sl-board:trains')(err);
      } finally { fixesAsking = false; }
      render();
    }

    /* ── Later trains ─────────────────────────────────────────────────────── */

    /* What the API lists, and after its last one the planner's, as many as
       have been asked for. Up to its last one the API's list is the list: a
       train the planner told of and SL does not list there does not go. */
    function upcoming(t) {
      const live = listed.filter((d) => !DATA.gone(d) && d.expected - t > -90000);
      const from = live.length ? +live[live.length - 1].scheduled : -Infinity;
      later = later.filter((d) => +d.scheduled > from && d.expected - t > -30000);
      return live.concat(later.slice(0, laterWanted));
    }

    async function fillLater() {
      if (!plan || laterAsking || !laterWanted) return;
      const t = now(), up = upcoming(t);
      if (later.length >= laterWanted || Date.now() < laterFrom) return;
      laterAsking = true;
      laterSaid = 'Asking the journey planner…';
      render();
      try {
        const last = up.concat(later).reduce((a, b) => (!a || b.scheduled > a.scheduled ? b : a), null);
        const have = new Set(later.concat(listed).map((d) => d.key));
        const found = (await plan.trains({ at: last ? new Date(+last.scheduled + 60000) : t }, { tries: 3 }))
          .filter((d) => cfg.keep(d) && !have.has(d.key));
        later = later.concat(found).sort(byExpected);
        laterSaid = found.length ? '' : 'No later trains found.';
        /* None after these is an answer that holds for a while. */
        laterFrom = found.length ? 0 : Date.now() + 5 * 60000;
      } catch (err) {
        laterFrom = Date.now() + 60000;
        laterSaid = 'The journey planner did not answer. Press again to try once more.';
        quiet('sl-board:later')(err);
      } finally { laterAsking = false; }
      render();
    }

    /* ── One train opened ─────────────────────────────────────────────────── */

    /*
      A train opened stays open: through its departure, after which it stands
      in a place of its own above the next one, and until it is there. That is
      what somebody on it, or waiting for it at the other end, has it open for.
    */
    const panel = document.createElement('div');
    panel.className = 'sl-panel';
    panel.innerHTML = `<div class="sl-panel-bar"><b class="sl-panel-title"></b>
        <button type="button" class="sl-more-button sl-panel-remind" aria-pressed="false"></button>
        <button type="button" class="sl-more-button sl-panel-close">Close</button></div>
      <p class="sl-panel-hint" hidden></p><div class="sl-trip"></div>`;
    const inPanel = (s) => panel.querySelector('.' + s);
    inPanel('sl-panel-close').addEventListener('click', () => closeTrain(true));
    inPanel('sl-panel-remind').addEventListener('click', () => toggleReminder());

    /* What opens where it is not seen is brought into view, no further than
       it takes. */
    const reveal = (el) => el.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' });
    function toggleTrain(d, where = 'list') {
      if (!d || !trip) return;
      if (open && open.key === d.key && open.where === where) { closeTrain(true); return; }
      openTrain(d, where);
      reveal(panel);
    }
    function openTrain(d, where, from = null) {
      if (open) trip.clear(inPanel('sl-trip'));
      open = { key: d.key, d, where, from, askAt: 0, fix: null, fixAt: -Infinity };
      sought++;
      notFound = '';
      address(DATA.addressOf(d));
      if (track && track.mark) track.mark(d.number);
      render();
    }
    function closeTrain(focus) {
      if (!open) return;
      const from = (open.where === 'when' && when ? when.opener(open.key) : next.opener(open.key) || rest.opener(open.key) || before.opener(open.key))
        || (open.from && open.from.isConnected ? open.from : null);
      open = null;
      if (trip) trip.clear(inPanel('sl-trip'));
      panel.remove();
      address('');
      if (track && track.mark) track.mark(null);
      render();
      if (focus && from) from.focus();
    }
    /* The address names the train that is open, so that a reload keeps it and
       the address can be sent; it is not a step to go back to. */
    function address(hash) {
      if (location.hash === hash) return;
      try { history.replaceState(history.state, '', hash || location.pathname + location.search); } catch (e) { /* a file: page */ }
    }

    /* The open train's own questions: its stops, where the minute's question
       about the trains listed does not bring them, and its place, where the
       line below does not reach. */
    function refreshOpen() {
      const o = open;
      if (!o || o.fromAddress || o.over || tickTimer === null) return;
      const at = Date.now();
      if (plan.age(o.d) > PLAN.EVERY_MS + 5000 && at >= o.askAt) {
        o.askAt = at + PLAN.EVERY_MS;
        plan.again(o.d).catch(quiet('sl-board:trip')).finally(() => { if (open === o) render(); });
      }
      if (!cfg.trainsUrl || !o.d.number) return;
      const fix = trains.find((x) => String(x.number) === o.d.number);
      if (fix) { o.fix = fix; o.fixAt = at; return; }
      if (at - o.fixAt < OPEN_FIX_MS || o.fixing) return;
      o.fixing = true;
      o.fixAt = at;
      askTrains({ number: o.d.number, maxAgeSec: '90' })
        .then((got) => { o.fix = got[0] || null; }, quiet('sl-board:trains'))
        .finally(() => { o.fixing = false; if (open === o) render(); });
    }

    /* A train that is not listed, gone or still far off, is the planner's to
       find. If another is opened or looked for meanwhile, that one counts. */
    async function seek(at, is, name, missing, from) {
      const mine = ++sought;
      notFound = '';
      let said = '';
      try {
        const found = (await plan.trains({ at }, { tries: 3 })).find(is);
        if (mine !== sought) return false;
        if (found) { openTrain(found, 'apart', from); return true; }
        said = missing;
      } catch (err) {
        if (mine !== sought) return false;
        said = `The journey planner did not answer about ${name}.`;
        quiet('sl-board:train')(err);
      }
      notFound = said;
      if (track && track.mark) track.mark(open && open.d ? open.d.number : null);
      render();
      return false;
    }

    /* A train pressed on the line below. It is known there by its number; when
       it should have left here, for one that already had, only to a few
       minutes. The panel is above the line, so the keyboard is taken there. */
    async function openFromTrack(t) {
      const is = (d) => d.number === t.number && Math.abs(d.scheduled - t.scheduled) < 12 * 3600000;
      const from = document.activeElement;
      const here = listed.find(is) || later.find(is);
      if (!(open && open.d && is(open.d))) {
        if (here) openTrain(here, 'list', from);
        else {
          if (track.mark) track.mark(t.number);
          if (!await seek(new Date(t.scheduled - 5 * 60000), is, 'that train', 'That train was not found.', from)) { if (notFound) reveal($('sl-strip')); return; }
        }
      }
      reveal(panel);
      inPanel('sl-panel-close').focus({ preventScroll: true });
    }

    /* A train named in the address: solna.html#train=2266@202612222045. It is
       in the list, or it is looked for. */
    function openFromAddress() {
      const wanted = trip && DATA.readAddress(location.hash);
      if (!wanted) { if (open && open.fromAddress) open = null; return; }
      if (open && !open.fromAddress && open.key === wanted.key) return;
      const here = listed.find((d) => d.key === wanted.key);
      if (here) { openTrain(here, 'list'); return; }
      if (!fetchedAt) { open = { fromAddress: true }; return; }
      open = null;
      seek(wanted.scheduled, (d) => d.key === wanted.key, 'the train in the link', `The train in the link, the ${TIME.hhmm(wanted.scheduled)}, was not found.`);
    }

    /* ── A reminder ───────────────────────────────────────────────────────── */

    const REMIND_KEY = `kvot.sl.remind.${cfg.siteId}`;
    const pageTitle = document.title;
    function keepReminder() {
      try {
        if (reminder) sessionStorage.setItem(REMIND_KEY, reminder.key); else sessionStorage.removeItem(REMIND_KEY);
      } catch (e) { /* for as long as the page is open */ }
    }
    /* A reload, or a phone that let the page go and fetched it again, keeps
       the reminder. The train is the one its key names, by the timetable,
       until SL has answered with it. */
    function takeReminder() {
      let key = null;
      try { key = sessionStorage.getItem(REMIND_KEY); } catch (e) { return; }
      const named = key && DATA.readAddress(`train=${key}`);
      if (!named || now() - named.scheduled > 30 * 60000) return;
      const d = listed.find((x) => x.key === key)
        || Object.assign({ expected: named.scheduled, delayMin: 0, state: 'EXPECTED', platform: '', deviations: [] }, named);
      reminder = { key, d, said: '' };
    }
    function toggleReminder() {
      if (reminder && open && reminder.key === open.key) { dropReminder(); return; }
      reminder = { key: open.key, d: open.d, said: '' };
      LEAVE.signal.ready();
      keepReminder();
      render();
    }
    function dropReminder() {
      reminder = null;
      document.title = pageTitle;
      keepReminder();
      if (watchTimer) { clearTimeout(watchTimer); watchTimer = null; }
      render();
    }
    /* The reminder is for a train, not for a time: it comes when that train
       has to be left for, whenever that turns out to be. */
    function checkReminder() {
      if (!reminder || reminder.said || !fetchedAt) return;
      const t = now(), up = upcoming(t).concat(when ? [when.find(reminder.key)].filter(Boolean) : []);
      const d = up.find((x) => x.key === reminder.key);
      /* Listed no more, it has gone; but what was last known of it stands
         while SL is not answering. */
      const known = d || (reminder.d.expected - t > 0 ? reminder.d : null);
      if (d) reminder.d = d;
      const say = LEAVE.due(reminder, known, up.find((x) => x !== d && x.expected > reminder.d.expected && !DATA.cancelled(x)), walk, t);
      if (!say) return;
      reminder.said = say.what;
      reminder.next = say.next;
      const w = reminderWords(t);
      LEAVE.signal.send(w.title, w.body, 'resources/images/sl-icon-180.png');
      document.title = w.title;
      try { sessionStorage.removeItem(REMIND_KEY); } catch (e) { /* the same */ }
    }
    function reminderWords(t) {
      const d = reminder.d, the = `the ${TIME.hhmm(d.scheduled)}`, The = `The ${TIME.hhmm(d.scheduled)}`;
      const left = Math.max(0, Math.floor((d.expected - t) / 60000));
      if (reminder.said === 'cancelled') {
        return { title: `${The} is cancelled`, body: reminder.next ? `Next to ${cfg.toName}: ${TIME.hhmm(reminder.next.expected)}.` : `To ${cfg.toName}.` };
      }
      if (reminder.said === 'gone') return { title: `${The} has left`, body: `To ${cfg.toName}.` };
      const where = `To ${cfg.toName}${d.platform ? `, platform ${d.platform}` : ''}${LIST.moved(d) ? `, now expected ${TIME.hhmm(d.expected)}` : ''}.`;
      return walk ? { title: `Time to leave for ${the}`, body: `It goes in ${LIST.span(left)}. ${where}` }
        : { title: `${The} goes in ${LIST.span(left)}`, body: where };
    }

    /* ── Painting ─────────────────────────────────────────────────────────── */

    function paintHead(t) {
      text('sl-clock', TIME.hhmmss(t));
      /* Liveness, in the corner: whether we are hearing at all, and when we
         last did. A board that quietly stops updating and keeps showing stale
         minutes is the one failure a departure board must never have - so data
         past its age is refetched here, in the tick, regardless of whether the
         refresh timer ever fired. */
      const age = fetchedAt === null ? null : Date.now() - fetchedAt;
      if (age !== null && age > STALE_MS && !homeAsking && !failures && active()) refresh();
      if (pausedReason) return;
      const live = $('sl-live');
      const [said, kind] = age === null ? (troubled() ? [navigator.onLine === false ? 'No connection' : 'No answer yet', 'bad'] : ['Updating…', ''])
        : age > STALE_MS ? [failures ? `Last answer ${TIME.hhmm(t - age)}` : 'Updating…', 'stale']
          : ['Live', 'ok'];
      text('sl-live', said);
      const cls = 'sl-live' + (kind ? ` sl-live-${kind}` : '');
      if (live.className !== cls) live.className = cls;
    }

    /* One refusal is made good two seconds later, and is nothing to read of. */
    const troubled = () => !!lastError && (failures > 1 || navigator.onLine === false);
    /* In words, and what the board does about it. */
    const trouble = () => (navigator.onLine === false
      ? 'There is no network connection. The board goes on by itself when there is.'
      : lastError && lastError.status === 429 ? 'SL’s service is too busy to answer. The board asks again in a moment.'
      : lastError && lastError.empty ? 'SL’s service answered without any trains. The board asks again in a moment.'
        : `SL’s service did not answer${lastError && lastError.status ? ` (HTTP ${lastError.status})` : ''}. The board asks again in a moment.`);

    function paintList(t) {
      const up = upcoming(t);
      /* The API attaches a station's notice - a lift out of order - to every
         departure's own deviations, so the same sentence arrived on the next
         train and on each row. A message every upcoming train carries is the
         station's, shown once below; one that only some carry is that
         train's, and stays on it. */
      const told = up.filter((d) => !d.planned);
      const shared = told.length
        ? told.map((d) => new Set(d.deviations.map((x) => x.message)))
          .reduce((acc, set) => new Set([...acc].filter((m) => set.has(m))))
        : new Set();
      const own = (d) => (shared.size && d.deviations.length ? Object.assign({}, d, { deviations: d.deviations.filter((x) => !shared.has(x.message)) }) : d);
      const all = up.map(own);

      /* The next train is the next one that runs. One before it that is
         cancelled is told of above it, in a line. */
      const run = all.findIndex((d) => !DATA.cancelled(d));
      const first = Math.max(0, run);
      const ctx = {
        now: t, toName: cfg.toName, walk, arrivals: !!plan, open: open && open.where !== 'when' ? open.key : null, canOpen: !!trip,
        arrival: (d) => (plan ? plan.arrival(d) : null), platformWas: (d) => (plan ? plan.platformWas(d) : ''),
      };
      before.paint(all.slice(0, first), ctx);
      next.paint(all[first] || null, ctx);
      rest.paint(all.slice(first + 1), ctx);
      if (ways) ways.paint(t, fetchedAt === null ? { expected: t } : run < 0 ? null : all[run], run !== 0 && all.length > 0);
      if (when) when.paint(Object.assign({}, ctx, { open: open && open.where === 'when' ? open.key : null }));

      hide($('sl-empty'), all.length > 0);
      if (!all.length) {
        $('sl-empty').classList.toggle('sl-error', fetchedAt === null && troubled());
        text('sl-empty', fetchedAt !== null ? `No trains to ${cfg.toName} found.` : troubled() ? trouble() : 'Fetching departures…');
      }
      const old = fetchedAt !== null && Date.now() - fetchedAt > OLD_MS && failures > 0;
      hide($('sl-old'), !old);
      if (old) text('sl-old', `These times are from ${TIME.hhmm(t - (Date.now() - fetchedAt))}. ${trouble()}`);
      if (plan) paintMore(all.length);
      return { all, shared, next: all[first] || null };
    }

    function paintMore(count) {
      hide($('sl-more'), fetchedAt === null);
      hide($('sl-later'), laterWanted >= LATER_MAX || !count);
      hide($('sl-fewer'), !laterWanted);
      text('sl-more-said', laterSaid);
      const shown = String(when.shown);
      if ($('sl-when-button').getAttribute('aria-expanded') !== shown) $('sl-when-button').setAttribute('aria-expanded', shown);
    }

    function paintPanel(t) {
      const apart = $('sl-apart');
      if (!open || open.fromAddress) { hide(apart, true); return; }
      const newest = (open.where === 'when' && when ? when.find(open.key) : null) || listed.find((d) => d.key === open.key) || later.find((d) => d.key === open.key);
      if (newest) open.d = newest;
      const d = open.d;
      const host = open.where === 'when' ? when.place(open.key) : next.place(open.key) || rest.place(open.key) || before.place(open.key);
      if (open.where === 'when' && !host) { closeTrain(false); return; }
      hide(apart, !!host);
      const to = host || apart;
      if (panel.parentNode !== to) to.appendChild(panel);
      const title = inPanel('sl-panel-title');
      const day = TIME.days(d.scheduled, t) ? ` ${TIME.dayName(d.scheduled, t)}` : '';
      put(title, host ? '' : `${esc(TIME.hhmm(d.scheduled))} to ${esc(cfg.toName)}${esc(day)}`);
      hide(title, !!host);
      paintRemindButton(d, t);
      const going = trip.paint(inPanel('sl-trip'), { departure: d, leg: plan.legOf(d), fix: open.fix, now: t, cfg,
        link: location.href.split('#')[0] + DATA.addressOf(d) });
      /* It is there: nothing more to ask about it. */
      if (going === false && !host) open.over = true;
    }

    function paintRemindButton(d, t) {
      const button = inPanel('sl-panel-remind'), at = LEAVE.remindAt(d, walk), set = !!reminder && reminder.key === d.key && !reminder.said;
      /* For a train that is still to be left for, today: a page is not left
         open until tomorrow to be reminded. */
      const can = set || (!DATA.cancelled(d) && !DATA.gone(d) && at - t > 45000 && at - t < 12 * 3600 * 1000);
      hide(button, !can);
      if (can) put(button, set ? 'Take the reminder off' : `Remind me at ${TIME.hhmm(at)}`);
      if (button.getAttribute('aria-pressed') !== String(set)) button.setAttribute('aria-pressed', String(set));
      const hint = inPanel('sl-panel-hint');
      hide(hint, !set);
      if (set) put(hint, 'It comes if this page is left open; on a phone the page also has to stay on the screen.');
    }

    function paintStrip(t) {
      const strip = $('sl-strip');
      hide(strip, !reminder && !notFound);
      LIST.toggle(strip, 'sl-strip-due', !!(reminder && reminder.said) && !notFound);
      if (notFound) { put($('sl-strip-text'), esc(notFound)); text('sl-strip-button', 'OK'); return; }
      if (!reminder) return;
      if (reminder.said) {
        /* Said and done with, a minute after the train has gone. */
        if (reminder.d.expected - t < -60000 && reminder.said === 'leave') { dropReminder(); return; }
        const w = reminderWords(t);
        put($('sl-strip-text'), `<b>${esc(w.title)}</b> ${esc(w.body)}`);
        text('sl-strip-button', 'OK');
        return;
      }
      const at = LEAVE.remindAt(reminder.d, walk);
      put($('sl-strip-text'), `Reminder at <b>${TIME.hhmm(at)}</b> for the ${TIME.hhmm(reminder.d.scheduled)}`);
      text('sl-strip-button', 'Take it off');
    }

    /* A train that moves up, or out, takes its line from the list, and with it
       whatever in it had the keyboard. That goes where the train went, or to
       the next one. */
    function keepKeyboard(held) {
      if (!held || document.activeElement === held || !(panel.contains(held) || held.slKey)) return;
      const key = held.slKey;
      const to = held.isConnected ? held : next.opener(key) || rest.opener(key) || before.opener(key) || $('sl-next').querySelector('.sl-open');
      to.focus({ preventScroll: true });
    }

    /* What a screen reader is told, when there is something new to tell: which
       train is next and how it is doing. Not the minutes, which change without
       being news, nor that a train has set out as it should. */
    let spoken = '';
    function speak(d, t) {
      if (!d || fetchedAt === null) return;
      const says = LIST.spoken(d, { toName: cfg.toName }), news = LIST.spoken(Object.assign({}, d, { live: false }), { toName: cfg.toName });
      if (news === spoken) return;
      spoken = news;
      const min = Math.floor((d.expected - t) / 60000);
      text('sl-said', `Next train: ${says}${min > 0 && !DATA.cancelled(d) ? `, in ${LIST.span(min)}` : ''}.`);
    }

    /* Only what is unusual about the time: a device whose clock is wrong, or
       that keeps another country's. Empty, the line is not drawn at all. */
    function paintNote(t, first) {
      const off = Math.round(-clock.wrongBy() / 60000 * 10) / 10;
      const by = Math.abs(off) >= 1 ? LIST.span(Math.round(Math.abs(off))) : `${Math.round(Math.abs(clock.wrongBy()) / 1000)} seconds`;
      const behind = first && first.state === 'EXPECTED' && !fixesAt && first.expected - t < -150000;
      text('sl-note', off ? `This device’s clock is ${by} ${off > 0 ? 'ahead' : 'behind'}. The times here are right.`
        : TIME.elsewhere(t) ? `All times are Swedish time: it is ${TIME.hhmm(t)} in Sweden.`
          : behind ? 'Your device clock seems to be ahead of Swedish time; countdowns may be off.' : '');
    }

    function render() {
      const t = now(), held = root.contains(document.activeElement) ? document.activeElement : null;
      paintHead(t);
      checkReminder();
      const { shared, next: first } = paintList(t);
      paintPanel(t);
      keepKeyboard(held);
      paintStrip(t);
      speak(first, t);
      const busy = String(fetchedAt === null);
      if ($('sl-body').getAttribute('aria-busy') !== busy) $('sl-body').setAttribute('aria-busy', busy);
      if (fetchedAt === null) { text('sl-note', ''); return; }

      if (track) track.render(t);

      const seen = new Set(), messages = [];
      for (const d of stopDeviations) if (d.message && !seen.has(d.message)) { seen.add(d.message); messages.push(d); }
      for (const m of shared) if (m && !seen.has(m)) { seen.add(m); messages.push({ message: m, level: 0 }); }
      if (notices) notices.render(t, messages);
      else {
        const box = $('sl-deviations');
        hide(box, !messages.length);
        put(box, messages.length ? `<h2 class="sl-dev-title">At ${esc(cfg.fromName)}</h2>`
          + messages.map((d) => `<p class="sl-dev${d.level >= 5 ? ' sl-dev-major' : ''}">${esc(d.message)}</p>`).join('') : '');
      }
      paintNote(t, first);
      fillLater();
      refreshOpen();
    }

    /* --- Is anybody actually looking? ---------------------------------

       Every fetch this board makes is one somebody's quota pays for, and the
       positions endpoint is asked every three seconds, so none of it happens unless
       a person could see the result. Three things have to be true at once,
       and each is a different way of not looking:

         visible    the tab is in front              visibilitychange
         onScreen   the board is in the viewport     IntersectionObserver
         !idle      somebody touched the page        pointer/key/scroll/touch

       The first two are certain: nobody can see a background tab or a board
       scrolled half a page down. The third is only a guess, which is why the
       window is a quarter of an hour and why the faintest movement ends it.

       A stopped board says it has stopped. Silently showing minute counts
       that are no longer being checked is the one thing a departure board
       must never do, so pausing greys it and names the reason.

       A reminder that is set is somebody waiting to be told, looking or not:
       then the home station alone is asked, once a minute. */

    let onScreen = true;
    let lastActivity = Date.now();
    let pausedReason = null;
    let lastAnswer = null;
    /* idleMs: 0 disables the idle gate entirely, for an unattended screen. */
    const idleMs = () => (cfg.idleMs > 0 && !LEAVE.screen.on() ? cfg.idleMs : Infinity);
    const active = () => !document.hidden && onScreen && (Date.now() - lastActivity) <= idleMs();

    function start() {
      stop();
      pausedReason = null;
      root.classList.remove('sl-paused');
      tickTimer = setInterval(tick, TICK_MS);
      refresh();
      askAgain();
      if (cfg.trainsUrl) {
        refreshTrains();
        gpsTimer = setInterval(refreshTrains, GPS_MS);
      }
    }
    function stop() {
      if (refreshTimer) clearTimeout(refreshTimer);
      if (tickTimer) clearInterval(tickTimer);
      if (gpsTimer) clearInterval(gpsTimer);
      if (watchTimer) clearTimeout(watchTimer);
      if (againTimer) clearTimeout(againTimer);
      refreshTimer = null; tickTimer = null; gpsTimer = null; watchTimer = null; againTimer = null;
    }

    function paintPaused() {
      const reason = (document.hidden || !onScreen) ? 'not in view' : 'idle';
      /* Only on a change: a mouse moving over an off-screen board would
         otherwise rewrite this on every event. */
      if (pausedReason === reason) return;
      pausedReason = reason;
      root.classList.add('sl-paused');
      const el = $('sl-live');
      el.className = 'sl-live sl-live-paused';
      el.textContent = 'Paused — ' + reason;
    }

    function watch() {
      if (watchTimer) clearTimeout(watchTimer);
      watchTimer = null;
      if (!reminder || reminder.said || tickTimer !== null) return;
      const left = LEAVE.remindAt(reminder.d, walk) - LEAVE.EARLY - now();
      watchTimer = setTimeout(() => {
        askStation(home).then(takeHome).catch(quiet('sl-board:watch')).finally(() => { checkReminder(); paintStrip(now()); watch(); });
      }, Math.max(1000, Math.min(WATCH_MS, left)));
    }

    /* One place decides whether the timers run, so three independent signals
       cannot leave them in a state none of them meant. */
    function sync() {
      if (active()) { if (tickTimer === null) start(); return; }
      if (tickTimer !== null) stop();
      paintPaused();
      if (!watchTimer) watch();
    }

    /* The one-second tick costs nothing and touches no network, so it doubles
       as the thing that notices the visitor has gone quiet. */
    function tick() {
      if (!active()) { sync(); return; }
      render();
    }

    const onActivity = () => {
      lastActivity = Date.now();
      LEAVE.screen.hold();
      /* Only worth a call when stopped; while running there is nothing to do
         but note the time, and this fires on every mouse move. */
      if (tickTimer === null) sync();
    };
    const onVisibility = () => {
      if (document.hidden) keepLast();
      else LEAVE.screen.hold();
      sync();
    };
    /* pageshow fires right after load and focus when the window is given
       focus, so on a plain page load both arrive on top of the first fetch.
       Data a few seconds old does not need asking for again - and a board
       that sync() has just started has already fetched. */
    const onWake = () => {
      lastActivity = Date.now();
      const wasStopped = tickTimer === null;
      sync();
      if (wasStopped || tickTimer === null) return;
      if (!(fetchedAt && Date.now() - fetchedAt < 5000)) refresh();
      if (cfg.trainsUrl && !(fixesAt && Date.now() - fixesAt < 5000)) refreshTrains();
    };

    /* A board below the fold is about to be read, so it is woken slightly
       before it arrives rather than starting blank under the visitor's eye. */
    let observer = null;
    if (typeof IntersectionObserver === 'function') {
      observer = new IntersectionObserver((entries) => {
        for (const e of entries) if (e.target === root) onScreen = e.isIntersecting;
        sync();
      }, { rootMargin: '150px' });
      observer.observe(root);
    }

    /* ── The last answer, for the next visit ──────────────────────────────── */

    /* A commuter opens the page again and again within minutes, on a phone's
       connection. Until SL has answered, what it said last time is shown, and
       the corner says from when. Written when the page is left, not every ten
       seconds. */
    const LAST_KEY = `kvot.sl.last.${cfg.siteId}`;
    function keepLast() {
      if (!lastAnswer || fetchedAt === null) return;
      try {
        localStorage.setItem(LAST_KEY, JSON.stringify({ at: fetchedAt, answer: {
          departures: (lastAnswer.departures || []).filter((d) => cfg.keep(DATA.departure(d, now()))), stop_deviations: lastAnswer.stop_deviations } }));
      } catch (e) { /* no storage: the next visit starts empty */ }
    }
    function takeLast() {
      try {
        const last = JSON.parse(localStorage.getItem(LAST_KEY));
        const age = last ? Date.now() - last.at : Infinity;
        if (!(age >= 0 && age < LAST_MS)) return;
        listed = last.answer.departures.map((d) => DATA.departure(d, now())).filter(cfg.keep).sort(byExpected);
        if (listed.length) fetchedAt = last.at;
      } catch (e) { listed = []; }
    }

    /* ── The controls ─────────────────────────────────────────────────────── */

    $('sl-gear').addEventListener('click', () => {
      const box = $('sl-settings');
      box.hidden = !box.hidden;
      $('sl-gear').setAttribute('aria-expanded', String(!box.hidden));
      if (!box.hidden) paintSettings();
    });
    function paintSettings() {
      /* One told elsewhere, or by an older page, that is not on the list. */
      if (walk && !walks.includes(walk)) $('sl-walk').add(new Option(`${walk} min`, String(walk)));
      $('sl-walk').value = String(walk);
      $('sl-awake').checked = LEAVE.screen.on();
      $('sl-awake-row').hidden = !LEAVE.screen.can();
      $('sl-dark').checked = document.documentElement.getAttribute('data-theme') === 'dark';
    }
    $('sl-walk').addEventListener('change', () => { walk = LEAVE.whole($('sl-walk').value); LEAVE.storeWalk(cfg.siteId, walk); render(); });
    $('sl-awake').addEventListener('change', () => LEAVE.screen.set($('sl-awake').checked));
    $('sl-dark').addEventListener('change', () => { if (typeof KVOT === 'object' && KVOT.toggleTheme) KVOT.toggleTheme(); });
    $('sl-strip-button').addEventListener('click', () => {
      if (notFound) { notFound = ''; address(open && open.d ? DATA.addressOf(open.d) : ''); render(); } else dropReminder();
    });
    if (plan) {
      $('sl-later').addEventListener('click', () => { laterWanted = Math.min(LATER_MAX, Math.min(laterWanted, later.length) + LATER_STEP); laterFrom = 0; laterSaid = ''; render(); });
      $('sl-fewer').addEventListener('click', () => { laterWanted = 0; later = []; laterSaid = ''; render(); $('sl-later').focus(); });
      $('sl-when-button').addEventListener('click', () => { when.toggle(); render(); });
      when.closeButton.addEventListener('click', () => { when.close(); $('sl-when-button').focus(); });
    }
    /* Escape closes what is open, the innermost first. */
    root.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (panel.contains(e.target)) closeTrain(true);
      else if (when && $('sl-when').contains(e.target)) { when.close(); $('sl-when-button').focus(); }
      else if ($('sl-settings').contains(e.target)) { $('sl-gear').click(); $('sl-gear').focus(); }
      else return;
      e.preventDefault();
    });

    const ACTIVITY = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'];
    for (const name of ACTIVITY) global.addEventListener(name, onActivity, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    global.addEventListener('online', onWake);
    global.addEventListener('pageshow', onWake);
    global.addEventListener('focus', onWake);
    global.addEventListener('pagehide', keepLast);
    global.addEventListener('hashchange', openFromAddress);
    /* There is no refresh button. The board fetches every ten seconds on its
       own, and a paused one resumes - fetching at once - on any click, key or
       scroll, which the activity listeners above already catch. */

    takeLast();
    if (LEAVE.screen.stored()) LEAVE.screen.set(true);
    takeReminder();
    render();
    sync();
    openFromAddress();
    const handle = {
      /* The configuration as it was resolved, so a console or a test can
         re-mount the same board with one thing changed. */
      config: cfg,
      refresh, refreshTrains, start,
      /* For a test or a console: whether the board considers itself watched,
         and why it stopped if it did. */
      isActive: active,
      get paused() { return pausedReason; },
      get polling() { return tickTimer !== null; },
      stop() {
        stop();
        if (observer) observer.disconnect();
        for (const name of ACTIVITY) global.removeEventListener(name, onActivity);
        document.removeEventListener('visibilitychange', onVisibility);
        global.removeEventListener('online', onWake);
        global.removeEventListener('pageshow', onWake);
        global.removeEventListener('focus', onWake);
        global.removeEventListener('pagehide', keepLast);
        global.removeEventListener('hashchange', openFromAddress);
      },
    };
    root.__slBoard = handle;
    return handle;
  }

  global.KVOT_SL = { mountBoard, shape: DATA.departure, parseLocal: TIME.parse, STATE_LABEL: DATA.STATE_LABEL,
    trainNumberOf: DATA.trainNumberOf, tripNumberOf: DATA.tripNumberOf,
    REFRESH_MS, STALE_MS, FORECAST_MIN, GPS_MS, IDLE_MS };
})(window);

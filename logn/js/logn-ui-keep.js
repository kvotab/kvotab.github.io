/* ==========================================================================
   logn.html: WHAT THE PAGE KEEPS, AND ITS LINK

   What a visitor has set is in the browser's own storage between visits,
   and in an address when a link is asked for; nothing of it is sent
   anywhere, since what stands after the # of an address stays in the
   browser. Opening a link puts what was there before aside. The state and
   its address are logn-link.js's.
   ========================================================================== */
(function (root) {
  'use strict';

  const L = root.LognLink, P = root.LognParts;
  const { byId } = P;

  const STATE = 'logn.state', VIEW = 'logn.view', BEFORE = 'logn.before';
  /* The storage is shared by the whole site and has room for some millions of
     characters, so each of these has a most: a larger data set is kept as the
     lognormal fitted to it, and a larger table is not kept. */
  const MOST = { [STATE]: 1000000, [VIEW]: 500000, [BEFORE]: 500000 };
  /* What was on the page before a link was opened, the last of it. */
  const PAGES = 5;
  /* Longer than this, an address is more than some programs take; and than
     this, more than a browser does. */
  const LONG = 2000, TOO_LONG = 100000;

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (error) { return null; }
  }
  const hasStorage = () => { try { return !!root.localStorage; } catch (error) { return false; } };
  /** Keep a value, or none for null. @returns {boolean} whether there was
      room for it; where there is no storage at all the page works without */
  function write(key, value) {
    const text = value === null ? '' : JSON.stringify(value);
    try {
      if (!text) localStorage.removeItem(key);
      else if (text.length > MOST[key]) return false;
      else localStorage.setItem(key, text);
      return true;
    } catch (error) { return !hasStorage(); }
  }

  /** @param {Object} page  what logn-ui.js hands its parts */
  function lognKeep(page) {
    const bare = () => location.href.split('#')[0];
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), isFresh = (state) => same(L.clean(state), page.fresh());
    /* What was there before a link was opened, the latest last; in storage
       once the page has been changed since. */
    const kept = read(BEFORE);
    let before = (Array.isArray(kept) ? kept : [kept]).map(L.clean).filter(Boolean), opened = '', strange = [];
    /* The distributions whose data the last visit could not keep. */
    let lost = [];

    /** Keep what was there before, without its data where there is no room. */
    function writeBefore() {
      let list = before;
      while (list.length && !write(BEFORE, list)) {
        const less = list.map((state) => L.lighter(state, MOST[BEFORE] / PAGES / 2).state);
        list = same(less, list) ? list.slice(1) : less;
      }
      if (!list.length) write(BEFORE, null);
    }

    /* Under the tabs: what a link has put aside, what of it the page did not
       understand, and what the last visit could not keep. */
    function note() {
      byId('link-back').hidden = !before.length;
      const [fitted, gone] = [true, false].map((is) => lost.filter((one) => one.fitted === is).map(({ letter }) => letter));
      byId('link-text').textContent = [
        before.length ? `${opened ? 'This is from a link; what' : 'What'} was here before ${opened ? 'it' : 'a link was opened'} is kept.` : '',
        strange.length ? `Not understood in the link: ${P.prose(strange.slice(0, 3).map((piece) => `“${piece.slice(0, 40)}”`))}.` : '',
        fitted.length ? `The data of ${P.prose(fitted)} were more than the browser keeps: ${fitted.length > 1 ? 'they are' : 'it is'} given by the lognormal that was fitted to them.` : '',
        gone.length ? `The data of ${P.prose(gone)} were more than the browser keeps.` : '',
      ].filter(Boolean).join(' ');
      byId('link-note').hidden = !byId('link-text').textContent;
    }

    /** The state an address holds, taken up over what the page holds, `now`;
        null where it holds none. */
    function fromLink(now) {
      const link = L.decode(location.hash);
      if (!link) return null;
      if (!link.state) { P.say('The link holds no distribution that the page can make.'); return null; }
      const address = L.encode(link.state);
      ({ strange } = link);
      /* The page's own, as its link was copied: it has what was typed as it
         was typed. */
      if (now && L.encode(now) === address) { note(); return now; }
      /* how numbers are written in files is the visitor's own */
      if (now) link.state.settings.mark = now.settings.mark;
      if (now && !isFresh(now) && L.encode(now) !== opened) before = [...before, now].slice(-PAGES);
      opened = address;
      lost = [];
      note();
      return link.state;
    }

    /* Kept a moment after the last change, and when the page is left. */
    const late = (save) => {
      let timer = 0;
      const now = () => { if (timer) { clearTimeout(timer); timer = 0; save(); } };
      root.addEventListener('pagehide', now);
      return () => { clearTimeout(timer); timer = setTimeout(now, 300); };
    };
    const keepState = late(() => {
      const state = page.snapshot(), left = isFresh(state) ? null : state;
      let without = [];
      if (!left && lost.length) { lost = []; note(); }
      if (!write(STATE, left)) {
        /* the same again, each time with half the room: how much there is, nobody says */
        for (let most = MOST[STATE]; most > 1000; most /= 2) {
          const less = L.lighter(state, most);
          without = less.left;
          if (write(STATE, { ...less.state, without })) break;
        }
      }
      page.unkept(without.map(({ letter }) => letter));
    });
    /** How the page is looked at has changed: which sections are open, the
        program, the pasted table. A browser also says so of each section that
        is open when the page is, which is nothing to keep. */
    let seen = '';
    const viewed = late(() => {
      const view = page.view(), now = JSON.stringify(view);
      if (now === seen) return;
      seen = now;
      const room = write(VIEW, view);
      if (!room) write(VIEW, { ...view, table: null });
      page.unkeptTable(!room);
    });

    /** What the page holds has changed; the address of a link, which said
        what that was, says it no longer. */
    function changed() {
      if (L.decode(location.hash)) history.replaceState(null, '', bare());
      if (opened && before.length) writeBefore();
      keepState();
    }

    root.addEventListener('hashchange', () => {
      const now = page.snapshot(), state = fromLink(now);
      if (state && state !== now) page.open(state);
    });

    /* Either can be undone: what is put aside is work, too. */
    function putBack(list, was) {
      before = list;
      opened = was;
      if (list.length) writeBefore(); else write(BEFORE, null);
      note();
    }
    const after = () => byId('copy-link');
    byId('link-back').addEventListener('click', () => P.passOn(() => {
      const list = before, was = opened, now = page.snapshot();
      if (!list.length) return;
      strange = [];
      putBack(list.slice(0, -1), '');
      page.open(list[list.length - 1]);
      changed();
      page.undoable('What was here before is back.', now, null, () => putBack(list, was));
    }, after));
    byId('link-close').addEventListener('click', () => P.passOn(() => {
      const list = before, was = opened;
      strange = [];
      lost = [];
      putBack([], '');
      if (list.length) page.undoable('What was here before is no longer kept.', null, null, () => putBack(list, was));
    }, after));

    /** The page's address: with what is on it, or bare. */
    const address = (whole = true) => (whole ? `${bare()}#${L.encode(page.snapshot())}` : bare());

    async function copyLink() {
      const url = address();
      if (url.length > TOO_LONG) { P.say('There is too much data here for an address. Copy the data themselves instead.'); return; }
      history.replaceState(null, '', url);
      const copied = await P.copyText(url), long = url.length > LONG ? ` It is ${url.length.toLocaleString('en')} characters long, more than some programs take.` : '';
      P.say(copied ? `The link is copied: it holds the distributions and the settings.${long}` : 'The browser did not let the page copy, but the link is in the address bar.');
    }

    return Object.freeze({
      /** The state to begin with: a link's, what was kept, or a new page's. */
      start() {
        const given = read(STATE), last = L.clean(given), linked = fromLink(last);
        if (!linked && last && Array.isArray(given.without)) lost = given.without.filter((one) => one && last.dists.some(({ letter }) => letter === one.letter)).map(({ letter, fitted }) => ({ letter, fitted: fitted === true }));
        if (!linked) note();
        return linked || last || page.fresh();
      },
      view: () => { const view = read(VIEW); return view && typeof view === 'object' ? view : {}; },
      /** The page is up: what it looks like now is what is kept, or a new page's. */
      ready() { seen = JSON.stringify(page.view()); },
      changed, viewed, copyLink, address,
    });
  }

  root.lognKeep = lognKeep;
}(typeof self !== 'undefined' ? self : this));

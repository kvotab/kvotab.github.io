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
  /* The storage is shared by the whole site: a larger data set is not kept. */
  const MOST = 200000;
  /* Longer than this, an address is more than some programs take; and than
     this, more than a browser does. */
  const LONG = 2000, TOO_LONG = 100000;

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (error) { return null; }
  }
  function write(key, value) {
    try {
      const text = value === null ? '' : JSON.stringify(value);
      if (!text || text.length > MOST) localStorage.removeItem(key);
      else localStorage.setItem(key, text);
    } catch (error) { /* no storage, or it is full: the page works without */ }
  }

  /** @param {Object} page  what logn-ui.js hands its parts */
  function lognKeep(page) {
    const bare = () => location.href.split('#')[0];
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    /* What was there before a link was opened; in storage once the page has
       been changed since. */
    let before = L.clean(read(BEFORE)), opened = false;

    /* Under the tabs: what a link has put aside, and what of it the page
       did not understand. */
    function note(strange = []) {
      byId('link-back').hidden = !before;
      byId('link-text').textContent = [
        before ? `${opened ? 'This is from a link; what' : 'What'} was here before ${opened ? 'it' : 'a link was opened'} is kept.` : '',
        strange.length ? `Not understood in the link: ${P.prose(strange.slice(0, 3).map((piece) => `“${piece.slice(0, 40)}”`))}.` : '',
      ].filter(Boolean).join(' ');
      byId('link-note').hidden = !before && !strange.length;
    }

    /** The state an address holds, taken up; null where it holds none. */
    function fromLink(now) {
      const link = L.decode(location.hash);
      if (!link) return null;
      if (!link.state) { P.say('The link holds no distribution that the page can make.'); return null; }
      if (now && !same(now, link.state) && !same(now, page.fresh())) before = now;
      opened = true;
      note(link.strange);
      return link.state;
    }

    /* Kept a moment after the last change, and when the page is left. */
    const late = (save) => {
      let timer = 0;
      const now = () => { if (timer) { clearTimeout(timer); timer = 0; save(); } };
      root.addEventListener('pagehide', now);
      return () => { clearTimeout(timer); timer = setTimeout(now, 300); };
    };
    const keepState = late(() => { const state = page.state(); write(STATE, same(state, page.fresh()) ? null : state); });
    /** How the page is looked at has changed: which sections are open, the
        program, the pasted table. A browser also says so of each section that
        is open when the page is, which is nothing to keep. */
    let seen = '';
    const viewed = late(() => { const view = page.view(), now = JSON.stringify(view); if (now !== seen) write(VIEW, view); seen = now; });

    /** What the page holds has changed; the address of a link, which said
        what that was, says it no longer. */
    function changed() {
      if (L.decode(location.hash)) history.replaceState(null, '', bare());
      if (opened && before) write(BEFORE, before);
      keepState();
    }

    root.addEventListener('hashchange', () => {
      const state = fromLink(page.state());
      if (state) page.restore(state);
    });

    byId('link-back').addEventListener('click', () => {
      const state = before;
      before = null; opened = false;
      write(BEFORE, null);
      note();
      if (state) page.restore(state);
      changed();
    });
    byId('link-close').addEventListener('click', () => { before = null; opened = false; write(BEFORE, null); note(); });

    /** The page's address: with what is on it, or bare. */
    const address = (whole = true) => (whole ? `${bare()}#${L.encode(page.state())}` : bare());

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
        const kept = L.clean(read(STATE)), linked = fromLink(kept);
        if (!linked) note();
        return linked || kept || page.fresh();
      },
      view: () => { const view = read(VIEW); return view && typeof view === 'object' ? view : {}; },
      /** The page is up: what it looks like now is what is kept, or a new page's. */
      ready() { seen = JSON.stringify(page.view()); },
      changed, viewed, copyLink, address,
    });
  }

  root.lognKeep = lognKeep;
}(typeof self !== 'undefined' ? self : this));

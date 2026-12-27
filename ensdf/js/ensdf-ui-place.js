/* ==========================================================================
   ENSDF.HTML, THE PAGE: WHERE THE READER IS

   The nuclide selected and the start of its chain; the way back to the
   places before; and the page's addresses: the one it has itself, the one it
   is opened by and the one that is copied to send to somebody else. What an
   address says is in ensdf-settings.js. The map of the page's files is in
   ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, state, TABS, VIEWS, saveState, borrow, otherTab, statedModes, lifeOption, say, lead,
    // ensdf-ui-save.js
    copied, copyText, releaseName,
    // ensdf-ui-panel.js
    renderPanel,
    // ensdf-ui-chain.js
    renderChainView, renderChainControls,
    // ensdf-ui-scheme.js
    renderScheme,
    // ensdf-ui-inventory.js
    amountsText, takeAmounts,
    // ensdf-ui-trends.js
    trendTitle, trendInWords,
    // ensdf-ui-help.js
    showHelp, helpTopic,
    // ensdf-ui-chart.js
    chart, openCell, chainOnChart, colourValue,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const SETTINGS = KVOT_ENSDF_SETTINGS;
  const TITLE = document.title;

  /* ---------------------------------------------------------------------
     A state of a nuclide, in whichever database is on show
     --------------------------------------------------------------------- */
  const alike = (p, q) => !!p && !!q && p.z === q.z && p.a === q.a && p.k === q.k;
  const nameIn = (s) => { const n = s && state.idx && state.idx.get(s.z, s.a); return n ? C.name(s.z, s.a, s.k, n) : null; };

  /*
    An isomer's number is its place in one database's list, and another
    release may have others before it. So a state is kept with the energy of
    its level and its half-life, and is looked for by those: the level
    nearest in energy, within what an evaluation may have moved it, or else
    the one that lives as long.
  */
  const energyOf = (st) => (/^\d/.test(String(st.e)) ? parseFloat(st.e) : NaN);
  function levelLike(nuc, s) {
    if (!s.k) return 0;
    const at = nuc.s[s.k];
    if (at && at.e === s.e) return s.k;
    const e = energyOf(s);
    let best = -1, off = 5;
    if (Number.isFinite(e)) nuc.s.forEach((st, k) => { const d = Math.abs(energyOf(st) - e); if (k && d < off) { off = d; best = k; } });
    if (best < 0 && s.ts > 0) nuc.s.forEach((st, k) => { if (best < 0 && k && st.ts > 0 && Math.abs(Math.log(st.ts / s.ts)) < 0.1) best = k; });
    return best;
  }

  /* A state as this database has it, or null if it has none. One that is kept with its energy (e) is looked for by it. */
  function stateIn(s) {
    const n = s && state.idx && state.idx.get(s.z, s.a);
    if (!n) return null;
    const k = s.e === undefined ? Math.max(0, Math.min(s.k || 0, Math.max(0, n.s.length - 1))) : levelLike(n, s);
    if (k < 0) return null;
    const st = n.s[k];
    return { z: s.z, a: s.a, k, ...(st ? { e: st.e, ts: st.ts } : {}) };
  }

  /* ---------------------------------------------------------------------
     Selected
     --------------------------------------------------------------------- */
  /* What the reader chose, with the start of its chain, as the database they chose it in has it: a change of database
     does not change it, so that the one before gives it again. */
  let chosen = null;       // {sel, root, name}

  /**
   * @param {{z, a, k}} sel
   * @param {{from?: string, centre?: boolean, root?: {z, a, k}}} [how]
   *   from 'chain' keeps the chain where it starts; everything else moves
   *   the start of the chain to the new selection, or to `root`, a place in
   *   the history's own. `from` also says whether the reader went somewhere
   *   (see remember()).
   */
  function select(sel, how = {}) {
    if (!state.idx) return;
    const s = stateIn(sel);
    if (!s) return;
    const { from } = how;
    state.sel = s;
    state.asked = null;
    const root = stateIn(how.root);
    if (root) state.root = root;
    else if (from !== 'chain') state.root = { ...state.sel };
    if (from !== 'db') chosen = { sel: state.sel, root: state.root, name: nameIn(s).text };
    state.levelsAll = false;
    state.levels.find = '';
    state.radAll = false;
    if (['search', 'hash', 'start', 'history', 'db'].includes(from)) chart.centreOn(s.z, s.a, openCell());
    chart.select(s, how.centre !== false && from !== 'chart' && from !== 'keys');
    showPlace();
    remember(from);
    saveState();
    if (from && from !== 'start') say(inWords());
  }

  /* No nuclide: `asked` is what was asked for and is not there, {text, sel?}, or null for nothing. */
  function unselect(asked) {
    state.sel = null;
    state.root = null;
    state.asked = asked || null;
    chart.select(null);
    showPlace();
  }

  /* All that shows the nuclide selected and its chain. */
  function showPlace() {
    $('nzCentre').disabled = !state.sel;
    computeChain();
    renderPanel();
    renderChainView();
    renderScheme();
  }

  /* A database has come on show: the place a visit begins with, if it is the first, and otherwise the nuclide that the
     reader chose in the one before. */
  function showAgain() {
    if (first) { const { at, kept } = first; first = null; firstPlace(at, kept); return; }
    if (!chosen) { showPlace(); return; }
    if (stateIn(chosen.sel)) { select(chosen.sel, { from: 'db', root: chosen.root }); return; }
    /* The nuclide without the isomer: its ground state is shown, and that it is not the one asked for is told. */
    const ground = stateIn({ z: chosen.sel.z, a: chosen.sel.a, k: 0 });
    if (ground) { select(ground, { from: 'db' }); state.asked = { text: chosen.name, ground: true }; renderPanel(); return; }
    unselect({ text: chosen.name, sel: chosen.sel });
    remember('db');
  }

  /* A nuclide in words, for whoever does not see the chart: what its hover card says, with the value it is coloured by and the one
     that is followed in the Trends tab. */
  function inWords() {
    const { z, a, k } = state.sel, n = state.idx.get(z, a), st = n.s[k];
    const out = [C.name(z, a, k, n).long, `Z ${z}`, `N ${a - z}`];
    if (!st) out.push('no adopted data');
    else {
      out.push(st.st ? 'stable' : `half-life ${C.halfLifeText(st)}`);
      out.push(...statedModes(st));
    }
    /* The chart may be coloured by what the Trends tab follows: that is said once. */
    const followed = state.tab === 'trends' ? trendInWords() : '';
    if (state.view === 'chart' && !(followed && state.colour === state.trend.what)) out.push(colourValue(n));
    out.push(followed);
    return C.spoken(out.filter(Boolean).join(', '));
  }

  /* The database, start and settings the chain on show was built for: the
     same again give the same chain, which is kept -- and with it the
     drawing's layout, so that a click on a box among a few hundred parents
     does not lay them all out again. */
  let chainFor = null;
  function computeChain() {
    if (!state.root || !state.idx) { state.chain = null; chainFor = null; chainOnChart(); return; }
    const r = state.root;
    const life = lifeOption();
    const sig = [r.z, r.a, r.k, state.chainOpt.minBranch, life.id, state.chainOpt.dir].join('|');
    if (!state.chain || !chainFor || chainFor.idx !== state.idx || chainFor.sig !== sig) {
      state.chain = C.buildChain(state.idx, r.z, r.a, r.k, { minBranch: state.chainOpt.minBranch, minHalfLifeS: life.life, minIsomerS: life.iso, up: state.chainOpt.dir === 'up' });
      chainFor = { idx: state.idx, sig };
    }
    chainOnChart();
  }

  /* The nuclide a text names, in this database: null for none. An element alone stands for one of its isotopes. */
  const pickFromQuery = (q) => (state.idx ? C.findState(state.idx, q, true) : null);

  /* ---------------------------------------------------------------------
     Back
     --------------------------------------------------------------------- */
  /*
    Every place the reader goes to is an entry in the browser's history, so
    that Back -- the toolbar's, or the browser's own -- returns to where they
    were: the nuclide selected, the start of the chain and which way it
    runs, the view and the tab, and the database. A click on the chart, on a
    box of the chain or on a link, a search and a new start of the chain go
    somewhere; a run of arrow-key steps is one place, the last; the tab, the
    view and the settings change the place the reader is at.
  */
  let histIndex = 0;       // this entry's number among the page's own entries: 0 is the first
  let lastFrom = '';       // what made the place: arrow-key steps go on in their own
  let lastPlace = null;    // the place last remembered, for an entry the browser made itself
  const GOES = ['chart', 'keys', 'line', 'chain', 'panel', 'search', 'list', 'test'];
  /* Steps by the arrow keys, over the chart or along a line of the Trends tab. */
  const STEPS = ['keys', 'line'];
  const entry = () => (history.state && history.state.nz ? history.state : null);

  /* A place in words, for the Back button's name: "234Th, in the chain of 238U". */
  function placeText(p) {
    if (!p.sel) return 'the start';
    const sel = nameIn(p.sel), root = nameIn(p.root);
    if (!sel) return p.name || '';
    if (!root || root.text === sel.text) return sel.text;
    return `${sel.text}, in the ${p.dir === 'up' ? 'parents' : 'chain'} of ${root.text}`;
  }

  function remember(from) {
    if (!state.source) return;
    const cur = entry();
    const name = state.sel ? nameIn(state.sel).text : '';
    const here = { nz: 1, db: state.source.key, older: state.source.key.startsWith('b:') && state.source.key !== ui.newestRelease(), sel: state.sel, root: state.root, name, dir: state.chainOpt.dir, view: state.view, tab: state.tab };
    const same = cur && ['sel', 'root'].every((f) => alike(cur[f], here[f]) || (!cur[f] && !here[f]));
    const go = !!cur && !same && GOES.includes(from) && !(STEPS.includes(from) && lastFrom === from);
    const address = `#${addressHash(false)}`;
    try {
      if (go) {
        history.pushState({ ...here, i: histIndex + 1, back: placeText(cur) }, '', address);
        histIndex += 1;
      } else {
        /* An address typed in, or a plain link followed, is an entry the browser made, with nothing in it yet. */
        const back = cur ? cur.back : from === 'hash' && lastPlace ? placeText(lastPlace) : '';
        history.replaceState({ ...here, i: histIndex, back }, '', address);
      }
    } catch (e) { /* file:// in some browsers */ }
    lastFrom = from;
    lastPlace = here;
    renderBack();
    document.title = titleText();
  }

  /* The database of a place in the history. One that was seen in the newest release of its day is shown in the newest of
     today ('b:' until the releases are known), and only one that was seen in an older release goes back to that. */
  const databaseOf = (p) => (p.db && p.db.startsWith('b:') && !p.older ? ui.newestRelease() || 'b:' : p.db || '');

  /* A place from the history, as it was left: with its database, if that is still to be had. */
  async function goTo(p) {
    const key = databaseOf(p);
    if (key && state.source && key !== state.source.key && ui.hasDatabase(key)) await ui.switchDb(key);
    /* Unless another has been asked for meanwhile. */
    if (!entry() || entry().i === p.i) show(p);
  }
  function show(p) {
    if ((p.dir === 'up' || p.dir === 'down') && p.dir !== state.chainOpt.dir) state.chainOpt.dir = p.dir;
    if (TABS.includes(p.tab)) state.tab = p.tab;
    renderChainControls();
    if (VIEWS.includes(p.view) && p.view !== state.view) ui.showView(p.view);
    if (stateIn(p.sel)) select(p.sel, { from: 'history', root: p.root });
    else {
      unselect(p.sel ? { text: p.name, sel: p.sel } : null);
      renderBack();
      document.title = titleText();
    }
  }

  function renderBack() {
    const b = $('nzBack'), p = entry();
    const on = !!p && histIndex > 0;
    b.disabled = !on;
    b.setAttribute('aria-label', on ? `Back to ${p.back || 'the place before'}` : 'Back');
  }

  /* ---------------------------------------------------------------------
     Addresses
     --------------------------------------------------------------------- */
  const keyOf = (s) => { const n = nameIn(s); return n ? n.key : ''; };
  /* What the page's own address says besides the nuclide: where on the page the reader is, what is looked for in the
     Find nuclides view, and what an address brought, since that is not the reader's own settings. */
  const OWN = ['view', 'tab', 'chainOpt.dir', 'finder'];
  const inOwn = (path) => OWN.includes(path) || state.borrowed.has(path) || (state.view === 'lines' && path.startsWith(`${state.finder}.`));
  const sourceName = () => (state.source.kind === 'builtin' ? state.source.key.slice(2) : `file:${state.source.label}`);

  /* The address of what is on show, without its #; `whole`, with all that somebody else needs to see the same. */
  function addressHash(whole) {
    const all = whole || state.linked;
    const parts = [];
    if (all && state.source) parts.push(['db', sourceName()]);
    if (state.sel && state.root && !alike(state.root, state.sel)) parts.push(['from', keyOf(state.root)]);
    parts.push(...SETTINGS.carried(state, all ? undefined : inOwn));
    if (all && state.tab === 'inventory') parts.push(...amountsText());
    return SETTINGS.format(state.sel ? keyOf(state.sel) : '', parts);
  }
  const addressOf = ({ whole }) => `${location.href.split('#')[0]}#${addressHash(whole)}`;

  const copyLink = () => copied('The link is', copyText(addressOf({ whole: true })), `The link is ${addressOf({ whole: true })}`);

  /* A subject of the Help has an address of its own, ensdf.html#help-chain, which says nothing else. */
  const topicOf = (text) => helpTopic(text.replace(/^#/, ''));

  /**
   * What an address says, taken: its settings, which are then for this visit,
   * and what it names beside them.
   *
   * @returns {{topic: string, name: string, from: string, db: string, amounts: Map, said: boolean}}
   *   topic: a subject of the Help, or ''; said: whether it says anything of what is on show
   */
  function readAddress(text) {
    const topic = topicOf(text), { name, parts } = SETTINGS.parse(topic ? '' : text);
    state.linked = parts.has('db');
    borrow(SETTINGS.linked(parts));
    return { topic, name, from: parts.get('from') || '', db: parts.get('db') || '', amounts: parts, said: !!name || parts.size > 0 };
  }

  /* The nuclide an address names, shown: with the start of its chain, and the amounts, where it has them. */
  function showAddress(at, from) {
    const sel = at.name ? pickFromQuery(at.name) : null;
    if (sel) {
      const root = (at.from && pickFromQuery(at.from)) || sel;
      state.root = stateIn(root);
      takeAmounts(at.amounts, pickFromQuery);
      select(sel, { from, root });
      return;
    }
    if (at.name) chosen = null;
    /* Several nuclides put together need none that is chosen. */
    takeAmounts(at.amounts, pickFromQuery);
    unselect(at.name ? { text: at.name } : null);
    if (from === 'start') remember(from); else renderBack();
  }

  /* An address put in the browser's own field, or a plain link in the page followed. */
  async function followAddress() {
    /* The browser has made an entry for the new address. */
    if (!entry() && state.source) histIndex += 1;
    const topic = topicOf(location.hash);
    if (topic) { state.tab = 'help'; remember('hash'); showHelp(topic); return; }
    const at = readAddress(location.hash);
    ui.showSettings();
    const key = at.db ? ui.databaseNamed(at.db) : '';
    if (at.db && !key) ui.tellMissing(at.db);
    if (key) await ui.switchDb(key);
    const sel = at.name ? pickFromQuery(at.name) : null;
    if (!at.db && at.name && sel && alike(sel, state.sel) && !at.from) { remember('hash'); showPlace(); return; }
    showAddress(at, 'hash');
  }

  function setupPlace() {
    window.addEventListener('popstate', (ev) => {
      const p = ev.state;
      if (!p || !p.nz) return;   // an address typed in: the hashchange takes it
      histIndex = p.i || 0;
      renderBack();
      if (state.source) goTo(p).catch((e) => reportFailure('ensdf:back', e, { userMessage: 'That place could not be shown.' }));
    });
    window.addEventListener('hashchange', () => {
      if (entry() || (!state.source && !topicOf(location.hash))) return;
      followAddress().catch((e) => reportFailure('ensdf:address', e, { userMessage: 'The address could not be followed.' }));
    });
  }

  let first = null;        // what a visit begins with, until there is a database to show it in: {at, kept}
  /**
   * @param {Object} at - what the address says, readAddress()'s
   * @param {Object|null} kept - the nuclide selected when the page was last left
   * @returns {string} the key of the database that the history has the place in: 'b:' for the site's newest release, '' for none
   */
  function startWith(at, kept) {
    first = { at, kept };
    const p = entry();
    if (p) histIndex = p.i || 0;
    return p ? databaseOf(p) : '';
  }
  /* The first place of a visit: an entry of the page's own history (a reload, or Back from another page to one of its
     places); otherwise what the address says; otherwise the nuclide selected when the page was last left. */
  function firstPlace(at, kept) {
    const p = entry();
    if (p && (p.sel || !at.said)) { show(p); return; }
    if (at.said) { showAddress(at, 'start'); return; }
    if (kept && stateIn(kept)) { select(kept, { from: 'start' }); return; }
    showPlace();
    remember('start');
  }

  /* ---------------------------------------------------------------------
     What is on show, in words
     --------------------------------------------------------------------- */
  const FOUND = { lines: 'Nuclides by their lines', peaks: 'Nuclides behind a spectrum', lives: 'Nuclides by half-life', diffs: 'Differences between databases', own: 'A list of nuclides' };

  /* What is on show, for the page on paper: superscripts as characters (ensdf-ui-save.js sets them). `what` is the part
     of the page that is printed: the view, alone or before the open tab, the tab by itself (panel) or the Help. */
  function pageHeading(what) {
    const plain = (s) => C.plainName(s.z, s.a, s.k, state.idx.get(s.z, s.a));
    if (what === 'help') return `${TITLE}: Help`;
    if (what === 'panel') {
      if (state.tab === 'inventory') return state.inv.of === 'mix' || !state.root ? 'Inventory of several nuclides' : `Inventory of ${state.chainOpt.dir === 'up' ? `the parents of ${plain(state.root)}` : `the ${plain(state.root)} chain`}`;
      const name = state.sel ? plain(state.sel) : 'a nuclide';
      return { levels: `Levels of ${name}`, radiation: `Radiation of ${name}`, datasets: `Data sets of ${name}`, trends: state.sel && trendTitle() }[state.tab] || (state.sel ? name : 'Chart of nuclides');
    }
    if (state.view === 'lines') return FOUND[state.finder] || FOUND.lines;
    if (!state.sel) return 'Chart of nuclides';
    if (state.view === 'chain') return `${state.chainOpt.dir === 'up' ? 'Parents' : 'Decay chain'} of ${plain(state.root)}`;
    return state.view === 'scheme' ? `Decay scheme of ${plain(state.sel)}` : `${plain(state.sel)} on the chart of nuclides`;
  }

  /* The window's title: what is on show, before the page's own name, so that windows, bookmarks and entries of the history can be told apart. */
  function titleText() {
    const what = { chart: '', chain: ' decay chain', scheme: ' decay scheme', lines: '' }[state.view];
    const of = state.view === 'chain' ? state.root : state.sel;
    const name = of ? nameIn(of).text : '';
    const chain = state.view === 'chain' && state.chainOpt.dir === 'up' ? `Parents of ${name}` : `${name}${what}`;
    const text = state.view === 'lines' ? `Find nuclides${name ? `, ${name}` : ''}` : name ? chain : '';
    return text ? `${text} · ${TITLE}` : TITLE;
  }

  registerActions({
    'nz:back': () => { if (histIndex > 0) history.back(); },
    'nz:go': (ev, el) => {
      if (otherTab(ev, el)) return;
      ev.preventDefault();
      select({ z: +el.dataset.z, a: +el.dataset.a, k: +el.dataset.k }, { from: state.view === 'chain' ? 'chain' : 'panel' });
      /* The link may have gone with the tab it stood in, which is of another nuclide now. */
      lead($('nzWho'));
    },
    /* A nuclide named in a text of the page's own: an example, a link of the Help. */
    'nz:goName': (ev, el) => {
      if (otherTab(ev, el)) return;
      ev.preventDefault();
      const s = pickFromQuery(el.dataset.name);
      if (!s) { notifyUser(`${el.dataset.name} is not in ${releaseName()}.`); return; }
      /* The nuclide first: the view and the tab are of the place gone to, and not of the one left. */
      select(s, { from: 'search' });
      if (el.dataset.quantity) Object.assign(state.trend, { what: el.dataset.quantity, along: 'isotopes' });
      if (el.dataset.view) ui.setView(el.dataset.view);
      if (el.dataset.tab) ui.setTab(el.dataset.tab);
    },
    'nz:copyLink': () => copyLink(),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    select, unselect, showAgain, stateIn, computeChain, pickFromQuery, remember, readAddress, startWith, setupPlace,
    addressOf, copyLink, pageHeading,
  });
}(EnsdfUI));

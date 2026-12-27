/* ==========================================================================
   ENSDF.HTML: THE PAGE'S SETTINGS, WHAT IS KEPT OF THEM, AND ITS ADDRESSES

   Every setting of the page stands once, in SPEC below: where it is in the
   page's state, what it is from the start, which values it may have, what it
   is called in an address, and where on the page it matters. What is kept
   for the next visit, what a link carries and what is read back from either
   all go by that list. No DOM in it, so Node runs it too.

   An address names a place, ensdf.html#238U, and the parts after the name
   say what is on show there:

     #238U;view=chain;tab=radiation;dir=up;from=234U

   A link that somebody copies to send says more: the release, by `db`, and
   every setting that matters to what is on show and is not as it is from the
   start. One that names a release is whole: a setting that matters there and
   that it does not name is as it is from the start, whatever the one who
   opens it has chosen for themselves.

   An address may come from anywhere. Only the parts listed here are read,
   each only in a value it may have, and the rest is left alone.

     fresh()     the settings as they are from the start
     take()      what an earlier visit kept, into a state
     changed()   what of a state is to be kept, of what differs from `known`
     together()  the settings that are kept with one, or not at all
     format()    an address
     parse()     what an address says, as texts
     linked()    those texts as settings, for the place the address names
     carried()   the settings a link to a place carries, as texts
     amountsIn(), amountsOut()   the amounts typed into inventories, as kept

   One global: KVOT_ENSDF_SETTINGS (module.exports under Node). Knows the
   colours and the half-life settings from KVOT_ENSDF_CORE (ensdf-core.js)
   and the units from KVOT_ENSDF_UNITS (ensdf-units.js), which must load
   first.
   ========================================================================== */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./ensdf-core.js') : root.KVOT_ENSDF_CORE, node ? require('./ensdf-units.js') : root.KVOT_ENSDF_UNITS);
  if (node) module.exports = api;
  else root.KVOT_ENSDF_SETTINGS = api;
})(typeof self !== 'undefined' ? self : this, function (C, U) {
  'use strict';

  /* The views of the main area, the panel's tabs, and what the Find nuclides view can look by. */
  const VIEWS = ['chart', 'chain', 'scheme', 'lines'];
  const TABS = ['nuclide', 'levels', 'radiation', 'datasets', 'inventory', 'trends', 'help'];
  const FINDERS = ['lines', 'peaks', 'lives', 'diffs', 'own'];
  /* How many nuclides the reader's own list holds. */
  const MOST_OWN = 60;

  /* ---------------------------------------------------------------------
     The kinds of value: ok() for one kept or set, to() and from() for one
     in an address, where undefined is one that cannot be read
     --------------------------------------------------------------------- */
  const num = (min = 0, max = Infinity) => ({
    ok: (v) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max,
    to: (v) => String(v).replace('e+', 'e'),
    from: (t) => (/^\d+(\.\d+)?(e-?\d{1,3})?$/i.test(t) ? Number(t) : undefined),
  });
  const bool = { ok: (v) => typeof v === 'boolean', to: (v) => (v ? 'yes' : 'no'), from: (t) => ({ yes: true, no: false }[t]) };
  const one = (...ids) => ({ ok: (v) => ids.includes(v), to: String, from: String });
  /* An id of a list that the page has. What every object of the language has by itself, "constructor", is none. */
  const id = { ok: (v) => typeof v === 'string' && /^[\w.]{0,12}$/.test(v) && !(v in {}), to: String, from: String };
  const text = (max) => ({ ok: (v) => typeof v === 'string' && v.length <= max, to: String, from: String });
  /* Null for "as the page finds best". */
  const orNull = (kind) => ({ ...kind, ok: (v) => v === null || kind.ok(v) });

  /* Where a setting matters. A chain's settings are those of its drawing, of the box round it on the chart,
     and of the inventory, which is the chain's. */
  const inFinder = (...ids) => (at) => at.view === 'lines' && ids.includes(at.finder);
  const CHART = (at) => at.view === 'chart';
  const CHAIN = (at) => at.view === 'chain' || at.view === 'chart' || at.tab === 'inventory';
  const DRAWN = (at) => at.view === 'chain';
  const SCHEME = (at) => at.view === 'scheme';
  const FIND = (at) => at.view === 'lines';
  const RADIATION = (at) => at.tab === 'radiation';
  const INVENTORY = (at) => at.tab === 'inventory';
  const TRENDS = (at) => at.tab === 'trends';

  /*
    [where in the state, from the start, its kind, its name in an address, where it matters]
    No name in an address: the reader's own, and no business of a link's.
  */
  const SPEC = [
    ['view', 'chart', one(...VIEWS), 'view'],
    ['tab', 'nuclide', one(...TABS), 'tab'],
    /* The chart: what its cells are coloured by, and whether the chain is framed on it. */
    ['colour', 'halflife', one(...Object.keys(C.COLOUR_MODES)), 'colour', CHART],
    ['chainOpt.overlay', true, bool, 'overlay', CHART],
    /* The chain. dir: 'down' to the daughters, 'up' to the parents. minBranch: the least branch drawn, %; life: how long
       a member must live to be drawn, an id of ensdf-core.js's LIFE_OPTIONS. style: 'grid' (Z across, A down) or 'series'
       (circles, as rdc.html draws them). */
    ['chainOpt.dir', 'down', one('down', 'up'), 'dir', CHAIN],
    ['chainOpt.minBranch', 0.001, num(0, 100), 'branches', CHAIN],
    ['chainOpt.life', C.DEFAULT_LIFE, id, 'life', CHAIN],
    ['chainOpt.style', 'grid', one('grid', 'series'), 'layout', DRAWN],
    /* The decay scheme's gamma rays: the least intensity drawn, %, or null for the strongest that have room. */
    ['scheme.min', null, orNull(num(0, 100)), 'gammas', SCHEME],
    /* What the Find nuclides view looks for: 'lines' of gamma rays or alpha particles, the 'peaks' of a whole spectrum,
       half-'lives', 'diffs', what differs from another source, or the reader's 'own' list. Each has its own settings,
       and in all of them `by` is the column its list is ordered by, and `rev` whether that order is turned round. */
    ['finder', 'lines', one(...FINDERS), 'find', FIND],
    /* kind: g gamma rays or a alpha particles; text: the energies as typed; tol: how far off a line may be, keV;
       minI: the least intensity, % of decays; life: the least half-life (an id of ensdf-ui-find.js's LIVES). */
    ['lines.kind', 'g', one('g', 'a'), 'kind', inFinder('lines')],
    ['lines.text', '', text(200), 'e', inFinder('lines')],
    ['lines.tol', 1, num(0, 1e4), 'tol', inFinder('lines')],
    ['lines.minI', 0, num(0, 100), 'least', inFinder('lines')],
    ['lines.life', 'any', id, 'living', inFinder('lines')],
    ['lines.by', 'intensity', one('intensity', 'energy', 'name', 'life'), 'order', inFinder('lines')],
    ['lines.rev', false, bool, 'turned', inFinder('lines')],
    /* A spectrum's peaks, as typed; from, to: the range that was measured, keV; life: the least half-life. */
    ['peaks.text', '', text(2000), 'e', inFinder('peaks')],
    ['peaks.tol', 1, num(0, 100), 'tol', inFinder('peaks')],
    ['peaks.from', 50, num(0, 1e5), 'lowest', inFinder('peaks')],
    ['peaks.to', 3000, num(0, 1e5), 'highest', inFinder('peaks')],
    ['peaks.life', '1d', id, 'living', inFinder('peaks')],
    /* from, to: the bounds of the half-life, and elements, as typed; decay: one of ensdf-select.js's DECAYS; share: the
       least share of the decays that go that way, %. */
    ['lives.from', '1 y', text(100), 'shortest', inFinder('lives')],
    ['lives.to', '', text(100), 'longest', inFinder('lives')],
    ['lives.decay', 'any', id, 'decay', inFinder('lives')],
    ['lives.share', 0, num(0, 100), 'share', inFinder('lives')],
    ['lives.elements', '', text(100), 'elements', inFinder('lives')],
    ['lives.states', 'all', one('all', 'ground', 'isomers'), 'states', inFinder('lives')],
    ['lives.by', 'life', one('life', 'name', 'share', 'energy', 'activity'), 'order', inFinder('lives')],
    ['lives.rev', false, bool, 'turned', inFinder('lives')],
    /* with: what to compare with, 'icrp' or the key of another database; what: 'life', 'energy' or 'only', the nuclides
       one of the two alone has; least: the least difference, %; life: the least half-life. */
    ['diffs.with', 'icrp', text(120), 'with', inFinder('diffs')],
    ['diffs.what', 'life', one('life', 'energy', 'only'), 'what', inFinder('diffs')],
    ['diffs.least', 5, num(0, 1e6), 'least', inFinder('diffs')],
    ['diffs.life', 'any', id, 'living', inFinder('diffs')],
    ['diffs.by', 'diff', one('diff', 'name', 'life'), 'order', inFinder('diffs')],
    ['diffs.rev', false, bool, 'turned', inFinder('diffs')],
    /* The reader's own list of nuclides, each by the name it has in an address, "99mTc"; show: them 'side' by side, or
       all their 'g' gamma or 'a' alpha lines; with: the daughters counted with a nuclide, as rad.with below; minI: the
       least intensity of the lines listed, %; by: '' for the order they were put there in. */
    ['own.list', [], {
      ok: (v) => Array.isArray(v) && v.length <= MOST_OWN && v.every((x) => typeof x === 'string' && /^[A-Za-z\d-]{1,12}(\([A-Za-z\d.+ ]{1,16}\))?$/.test(x)),
      to: (v) => v.join(','), from: (t) => t.split(/[,\s]+/).filter(Boolean),
    }, 'nuclides', inFinder('own')],
    ['own.show', 'side', one('side', 'g', 'a'), 'as', inFinder('own')],
    ['own.with', '1d', id, 'daughters', inFinder('own')],
    ['own.minI', 1, num(0, 100), 'least', inFinder('own')],
    ['own.by', '', id, 'order', inFinder('own')],
    ['own.rev', false, bool, 'turned', inFinder('own')],
    /* The Radiation tab: g gamma rays or a alpha particles on its chart; the half-life under which daughters are taken
       along (an id of LIFE_OPTIONS, 'all' for every shorter-lived one, '' for none); whether its intensity axis is
       logarithmic; and the order of its list. */
    ['rad.kind', 'g', one('g', 'a'), 'radiation', RADIATION],
    ['rad.with', '', id, 'daughters', RADIATION],
    ['rad.log', true, bool, 'log', RADIATION],
    ['radSort', 'energy', one('energy', 'intensity'), 'sorted', RADIATION],
    /* The Inventory tab. of: the 'chain' on show, or a 'mix' of nuclides with their chains; from, end: the span drawn, in
       its unit, 0 for as the chain needs; qty: the quantity shown (ensdf-ui-inventory.js's QUANTITIES), and the unit it is
       shown in for each kind; sum: an energy integrated over time. */
    ['inv.of', 'chain', one('chain', 'mix'), 'of', INVENTORY],
    ['inv.from', 0, num(), 'since', INVENTORY],
    ['inv.end', 0, num(), 'until', INVENTORY],
    ['inv.unit', 'y', one('s', 'min', 'h', 'd', 'y'), 'unit', INVENTORY],
    ['inv.qty', 'Bq', id, 'show', INVENTORY],
    ['inv.inBq', 'Bq', id, 'inBq', INVENTORY],
    ['inv.inMol', 'mol', id, 'inMol', INVENTORY],
    ['inv.inG', 'g', id, 'inG', INVENTORY],
    ['inv.sum', false, bool, 'integrated', INVENTORY],
    ['inv.xLog', true, bool, 'logtime', INVENTORY],
    ['inv.yLog', true, bool, 'logvalue', INVENTORY],
    /* The chain the span was set for. */
    ['inv.for', '', text(40)],
    /* The Trends tab. what: the quantity followed (ensdf-trends.js's QUANTITIES); along: the nuclide's isotopes, isotones or
       isobars; beside: whether the lines next to that one are drawn too. */
    ['trend.what', 'halflife', one('halflife', 'qb', 'qe', 'qa', 'q2b', 'qbn', 'sn', 'sp', 's2n', 's2p', 'e2'), 'quantity', TRENDS],
    ['trend.along', 'isotopes', one('isotopes', 'isotones', 'isobars'), 'along', TRENDS],
    ['trend.beside', false, bool, 'beside', TRENDS],
    /* The reader's own arrangement of the page. legend.open: the chart's legend unfolded, or null for by the room there
       is; oneKey: whether the keys that work without Ctrl or Cmd do. */
    ['legend.open', null, orNull(bool)],
    ['panelWidth', null, orNull(num(0, 1e4))],
    ['panelOpen', true, bool],
    ['oneKey', true, bool],
    /* Where the reader was: the database, by its key, and the state selected, with the energy of its level, which is how
       an isomer is known again in another database. */
    ['dbKey', '', text(400)],
    ['sel', null, orNull({ ok: (v) => !!v && [v.z, v.a, v.k].every((x) => Number.isInteger(x) && x >= 0) })],
  ].map(([path, start, kind, name, on]) => ({ path, start, kind, name, on: on || (() => true) }));

  /* Settings that mean nothing without each other: 20 of a span whose unit is days, 5486 of a line that is an alpha
     particle's. What a link brings is not kept; where the reader changes one of these, all of them are, as they stand. */
  const TOGETHER = [
    ['inv.from', 'inv.end', 'inv.unit', 'inv.for'],
    ['lines.kind', 'lines.text'],
    ['lives.decay', 'lives.share'],
  ];
  /** A setting and those that are kept with it, by their places in the state. */
  const together = (path) => TOGETHER.find((g) => g.includes(path)) || [path];

  /* Kept under another name than the state has it by, and a value that has a new one. */
  const KEPT_AS = { 'legend.open': 'legendOpen' };
  const RENAMED = { tab: new Map([['about', 'help']]) };

  /* ---------------------------------------------------------------------
     Settings in a state
     --------------------------------------------------------------------- */
  const get = (from, path) => path.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), from);
  function put(into, path, value) {
    const keys = path.split('.');
    let o = into;
    for (const k of keys.slice(0, -1)) o = o[k] && typeof o[k] === 'object' ? o[k] : (o[k] = {});
    o[keys[keys.length - 1]] = value;
  }
  const asText = (v) => JSON.stringify(v === undefined ? null : v);
  /* A list from the start is a new one each time: two states never share it. */
  const copy = (v) => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);

  /** The settings as they are from the start. */
  function fresh() {
    const out = {};
    for (const s of SPEC) put(out, s.path, copy(s.start));
    return out;
  }

  /** What an earlier visit kept, into a state: each setting that has a value it may have. */
  function take(state, kept) {
    if (!kept || typeof kept !== 'object') return;
    for (const s of SPEC) {
      let v = get(kept, KEPT_AS[s.path] || s.path);
      if (v === undefined) continue;
      const anew = RENAMED[s.path];
      if (anew && anew.has(v)) v = anew.get(v);
      if (s.kind.ok(v)) put(state, s.path, copy(v));
    }
  }

  /** Every setting of a state as text: what changed() goes by. */
  const known = (state) => Object.fromEntries(SPEC.map((s) => [s.path, asText(get(state, s.path))]));

  /**
   * What is to be kept of a state. Two tabs of the page are open and each
   * keeps its settings: so each writes only those it has itself changed since
   * it last looked, into what is kept by then, and neither puts back what the
   * other has changed. A setting that a link brought is known from the time
   * it was set, and so is not kept until the reader changes it, or one that
   * it goes together with.
   *
   * @param {Object} state
   * @param {Object<string, string>} was - known(), brought up to date here
   * @param {function(): Object} keptNow - reads what is kept now
   * @returns {Object|null} what is to be written, or null for nothing
   */
  function changed(state, was, keptNow) {
    const own = new Set(SPEC.filter((s) => asText(get(state, s.path)) !== was[s.path]).flatMap((s) => together(s.path)));
    const paths = SPEC.filter((s) => own.has(s.path));
    if (!paths.length) return null;
    const now = keptNow();
    const out = now && typeof now === 'object' && !Array.isArray(now) ? now : {};
    for (const s of paths) {
      put(out, KEPT_AS[s.path] || s.path, get(state, s.path));
      was[s.path] = asText(get(state, s.path));
    }
    return out;
  }

  /* ---------------------------------------------------------------------
     Addresses
     --------------------------------------------------------------------- */
  /* A value in an address: what would end a part, or the address in a letter, is encoded, and a blank is a plus. */
  const encode = (t) => encodeURIComponent(t).replace(/%20/g, '+').replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/[()'!*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  function decode(t) {
    try { return decodeURIComponent(t.replace(/\+/g, ' ')); } catch (e) { return null; }
  }

  /**
   * An address, without its #.
   *
   * @param {string} name - the nuclide's, "238U", or '' for none
   * @param {Array<[string, string]>} parts
   */
  const format = (name, parts) => [name].filter(Boolean).concat(parts.map(([k, v]) => `${k}=${encode(v)}`)).join(';');

  /**
   * What an address says. Its parts are set apart by semicolons, or by the
   * marks other pages use: "#60Co?x=1" is 60Co.
   *
   * @returns {{name: string, parts: Map<string, string>}} name: as it stands,
   *   where it cannot be decoded
   */
  function parse(address) {
    const pieces = String(address || '').replace(/^#/, '').split(/[;&?]/);
    const parts = new Map();
    let name = '';
    pieces.forEach((piece, i) => {
      const cut = piece.indexOf('=');
      if (cut < 0) { if (!i) name = (decode(piece) ?? piece).trim(); return; }
      const key = piece.slice(0, cut).trim(), value = decode(piece.slice(cut + 1));
      if (/^[a-zA-Z]{1,12}$/.test(key) && value !== null && !parts.has(key)) parts.set(key, value.trim());
    });
    return { name, parts };
  }

  /* The place an address names, for what matters there: its view, its tab and what it looks by. */
  function placeOf(parts) {
    const at = { view: 'chart', tab: 'nuclide', finder: 'lines' };
    for (const [key, name, list] of [['view', 'view', VIEWS], ['tab', 'tab', TABS], ['finder', 'find', FINDERS]]) if (list.includes(parts.get(name))) at[key] = parts.get(name);
    return at;
  }

  /**
   * The settings an address brings.
   *
   * @param {Map<string, string>} parts - parse()'s
   * @returns {Array<[string, *]>} each setting's place in the state and its
   *   value. Of an address that names a release, also those that matter there
   *   and that it does not name, as they are from the start.
   */
  function linked(parts) {
    const at = placeOf(parts), whole = parts.has('db');
    const out = [];
    for (const s of SPEC) {
      if (!s.name || !s.on(at)) continue;
      let v = parts.has(s.name) ? s.kind.from(parts.get(s.name)) : undefined;
      if (v === undefined || !s.kind.ok(v)) v = whole ? s.start : undefined;
      if (v !== undefined) out.push([s.path, copy(v)]);
    }
    return out;
  }

  /**
   * The settings that a link to what is on show carries: those that matter
   * there and are not as they are from the start.
   *
   * @param {Object} state
   * @param {function(string): boolean} [only] - which settings, by their place in the state
   * @returns {Array<[string, string]>} name and text of each, for format()
   */
  function carried(state, only = () => true) {
    const at = { view: state.view, tab: state.tab, finder: state.finder };
    return SPEC.filter((s) => s.name && s.on(at) && only(s.path) && s.kind.ok(get(state, s.path)) && asText(get(state, s.path)) !== asText(s.start))
      .map((s) => [s.name, s.kind.to(get(state, s.path))]);
  }

  /* ---------------------------------------------------------------------
     The amounts typed into inventories
     --------------------------------------------------------------------- */
  /* A chain by its start, "88,226,0", with "up:" first for the one to its parents, or the mixture; a member by its state. */
  const CHAIN_KEY = /^(?:(?:up:)?\d{1,3},\d{1,3},\d{1,2}|mix)$/, MEMBER_KEY = /^\d{1,3},\d{1,3},\d{1,2}$/;
  const DAY = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  /* So many chains are kept, the last used. */
  const MOST_CHAINS = 300;

  /* One chain's amounts, those that can be read: {t: when last changed, e: {member: [value, unit]}, d: the day they are of}.
     An isomer's have the energy of its level too, which it is known again by where another database counts others before it. */
  function cleanAmounts(one, t = 0) {
    if (!one || typeof one !== 'object') return null;
    const e = {};
    for (const [k, v] of Object.entries(one.e || {})) if (MEMBER_KEY.test(k) && Array.isArray(v) && typeof v[0] === 'number' && v[0] >= 0 && Number.isFinite(v[0]) && U.kindOf(v[1])) e[k] = typeof v[2] === 'string' && /^[\w.+-]{1,16}$/.test(v[2]) ? [v[0], v[1], v[2]] : [v[0], v[1]];
    const out = { t: Number.isFinite(one.t) ? one.t : t, e };
    if (typeof one.d === 'string' && DAY.test(one.d)) out.d = one.d;
    return out;
  }

  /** The amounts kept, from the text they are kept as: a Map from a chain's key to its amounts. */
  function amountsIn(kept) {
    const out = new Map();
    let all = null;
    try { all = JSON.parse(kept || 'null'); } catch (e) { /* not ours, or cut short: nothing is kept */ }
    if (!all || typeof all !== 'object') return out;
    for (const [k, v] of Object.entries(all)) {
      const c = CHAIN_KEY.test(k) ? cleanAmounts(v) : null;
      if (c && (Object.keys(c.e).length || c.d)) out.set(k, c);
    }
    return out;
  }

  /**
   * The amounts to keep, after one chain's have changed: put into what is
   * kept by now, so that two tabs do not lose each other's.
   *
   * @param {string} kept - the text kept now
   * @param {string} key - the chain's
   * @param {Object|null} one - its amounts, {t, e, d}, or null for none
   * @returns {string}
   */
  function amountsOut(kept, key, one) {
    const all = amountsIn(kept);
    const c = one && cleanAmounts(one);
    if (c && (Object.keys(c.e).length || c.d)) all.set(key, c); else all.delete(key);
    const list = [...all].sort((p, q) => q[1].t - p[1].t).slice(0, MOST_CHAINS);
    return JSON.stringify(Object.fromEntries(list));
  }

  /** The amounts as an earlier form of the page kept them, among its settings: {chain: {member: [value, unit]}}. */
  function amountsBefore(kept) {
    const out = [];
    for (const [k, v] of Object.entries((kept && kept.inventories) || {})) {
      const c = CHAIN_KEY.test(k) ? cleanAmounts({ t: 1, e: v }) : null;
      if (!c) continue;
      /* One Bq of the chain's own start is what the page put there by itself. */
      const start = k.replace(/^up:/, ''), e = Object.entries(c.e);
      if (e.length && !(e.length === 1 && e[0][0] === start && e[0][1][0] === 1 && e[0][1][1] === 'Bq')) out.push([k, c]);
    }
    return out;
  }

  return { VIEWS, TABS, FINDERS, MOST_OWN, SPEC, get, put, fresh, take, known, changed, together, format, parse, placeOf, linked, carried, amountsIn, amountsOut, amountsBefore, MOST_CHAINS };
});

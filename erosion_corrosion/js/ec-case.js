/* ==========================================================================
   EROSION_CORROSION.HTML: A CASE

   Everything the answer depends on but the numbers of the hydro data: the
   parameters, the sulphide distribution, how the particles of a DarcyTools
   table are used, the size of its layout, and the inflow list. This file is
   what is done with a case as such:

     fresh, clean          a new one; one out of whatever was saved or sent
     read, check           a typed value for a parameter, and why not
     sulphide              the values of the case's distribution, which may
                           be a series that it has only the name of
     differences           what tells two cases apart
     PRESETS               ready settings
     impossible, hints     why a case cannot be run; what is odd in one that can
     idle                  why a parameter makes no difference to it
     History               undo and redo
     toLink, fromLink      a case in a web address

   A case is { name, params, hs, totalHoles, particles, inflow, hydroFiles }.
   hydroFiles are the names of the data it was run with, never the data.

   No DOM: runs in the page and under Node for the tests.
   ONE GLOBAL: ECCase.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = node
    ? factory(require('./ec-text.js'), require('./ec-model.js'), require('./ec-hydro.js'), require('./ec-hsdata.js'))
    : factory(root.ECText, root.ECModel, root.ECHydro, root.ECHS);
  if (node) module.exports = api;
  root.ECCase = api;
}(typeof self !== 'undefined' ? self : globalThis, function (ECText, ECModel, ECHydro, ECHS) {
  'use strict';

  const APP = 'kvot-erosion-corrosion';
  const VERSION = 2;
  const { fmt, count } = ECText;

  /* ---------------------------------------------------------------------
     A parameter's value
     --------------------------------------------------------------------- */

  /** What a number has to be for the formulas to mean anything: 'over 0', 'from 0', 'share' (over 0, up to 1) or 'part' (0 to 1). */
  const RANGES = {
    efpcNumber: [1, Infinity, 'at least 1'],
    alphaDeg: [1e-9, 90, 'over 0 and at most 90'],
  };
  for (const k of ['fracLenFilteringLim', 'transFilteringLim', 'minFlenT', 'darcyFilterLim', 'mBuffAdv', 'advConst', 'jExp', 'dP', 'dE']) RANGES[k] = [0, Infinity, '0 or more'];
  for (const k of ['fTDilute', 'phiI', 'phiR', 'epsZone', 'ep']) RANGES[k] = [Number.MIN_VALUE, 1, 'over 0 and at most 1'];
  for (const k of ['fracTemp', 'fracGlac']) RANGES[k] = [0, 1, 'from 0 to 1'];
  const OVER_0 = [Number.MIN_VALUE, Infinity, 'more than 0'];

  /** Why x cannot be the value of a parameter, as a sentence; '' when it can. */
  function check(key, x) {
    const d = ECModel.PARAM_BY_KEY[key];
    if (!d || d.type === 'bool' || d.type === 'select') return '';
    if (!Number.isFinite(x)) return 'Not a number.';
    const [lo, hi, words] = RANGES[key] || OVER_0;
    return x >= lo && x <= hi ? '' : `It has to be ${words}.`;
  }

  /** The text of a field as the value of a parameter: { value, error }. A unit after the number is understood. */
  function read(key, text, year) {
    const d = ECModel.PARAM_BY_KEY[key];
    // What a field shows of a default is the default, which can have more digits than it shows.
    if (typeof d.def === 'number' && String(text).trim() === ECText.numberText(d.def)) return { value: d.def, error: '' };
    // "100,000" is a hundred, or a hundred thousand: with a default of hundreds or more it is the thousands.
    const q = ECText.quantity(d.def >= 100 ? ECText.noThousands(text) : text, d.unit || '', year);
    if (q.error) return { value: NaN, error: q.error };
    return { value: q.value, error: d.type === 'int' && !Number.isInteger(q.value) ? 'It has to be a whole number.' : check(key, q.value) };
  }

  /** The text of a field for a number of things, such as the holes of a layout: { value, error }, 0 for an empty one. */
  function readCount(text) {
    if (!String(text).trim()) return { value: 0, error: '' };
    const x = ECText.number(ECText.noThousands(text));
    return Number.isInteger(x) && x > 0 && x <= 1e7 ? { value: x, error: '' } : { value: 0, error: 'It has to be a whole number, or empty.' };
  }

  /** A parameter's value as text, without its unit. */
  function valueText(key, v) {
    const d = ECModel.PARAM_BY_KEY[key];
    return d.type === 'bool' ? (v ? 'on' : 'off') : fmt(v, 6);
  }
  const withUnit = (key, v) => { const u = ECModel.PARAM_BY_KEY[key].unit; return `${valueText(key, v)}${u && u !== '−' ? ` ${u}` : ''}`; };

  /* ---------------------------------------------------------------------
     The case
     --------------------------------------------------------------------- */

  const PARTICLES = ECHydro.PARTICLES.map((p) => p[0]);
  const GENERIC = Object.keys(ECHS.GENERIC_DEFAULTS);

  function fresh() {
    return {
      name: '',
      params: ECModel.defaults(),
      hs: { table: 'HSForsmark', customText: '', customUnit: 'M', generic: { ...ECHS.GENERIC_DEFAULTS }, file: null },
      totalHoles: '',
      particles: 'first',
      inflow: null,              // { name, ids[] }
      hydroFiles: [],
    };
  }

  const isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const text = (x, most = 200) => (typeof x === 'string' ? x.slice(0, most) : '');

  /**
   * A case out of anything: a saved file of this or an earlier version, what
   * the browser kept, a link. Whatever is missing or cannot be is at its
   * default, and `notes` says so for what a reader would miss.
   */
  function clean(raw) {
    const kase = fresh();
    const notes = [];
    if (!isObject(raw)) return { kase, notes };
    kase.name = text(raw.name, 120).trim();
    const unknown = [];
    const refused = [];
    for (const [key, v] of Object.entries(isObject(raw.params) ? raw.params : {})) {
      const d = ECModel.PARAM_BY_KEY[key];
      if (!d) { unknown.push(key); continue; }
      const x = ECModel.normalise({ [key]: v }).params[key];
      const number = d.type === 'number' || d.type === 'int';
      if (check(key, x) || (number && typeof v !== 'number' && !Number.isFinite(ECText.number(String(v)))) || (d.type === 'select' && x !== v)) { refused.push(d.label); continue; }
      kase.params[key] = x;
    }
    if (unknown.length) notes.push(`Not known here, and left out: ${ECText.listed(unknown, 6)}.`);
    if (refused.length) notes.push(`${ECText.listed(refused, 6)} could not be used, and ${refused.length > 1 ? 'are' : 'is'} at the default.`);
    const hs = isObject(raw.hs) ? raw.hs : {};
    if (isObject(hs.generic)) {
      const g = kase.hs.generic;
      for (const k of GENERIC) if (typeof hs.generic[k] === typeof g[k]) g[k] = hs.generic[k];
      if (!['shifted-lognormal', 'log10-normal'].includes(g.kind)) g.kind = 'shifted-lognormal';
      if (genericError(g)) Object.assign(g, ECHS.GENERIC_DEFAULTS, { kind: g.kind });
    }
    kase.hs.customText = typeof hs.customText === 'string' ? hs.customText.slice(0, 5e6) : '';
    if (ECHS.UNITS.some((u) => u[0] === hs.customUnit)) kase.hs.customUnit = hs.customUnit;
    if (isObject(hs.file) && typeof hs.file.name === 'string') {
      const values = Array.isArray(hs.file.values) ? hs.file.values.filter((x) => typeof x === 'number' && x > 0 && Number.isFinite(x)) : [];
      kase.hs.file = { name: text(hs.file.name), from: text(hs.file.from), values: Float64Array.from(values).sort((a, b) => b - a) };
      if (Number.isInteger(hs.file.n) && !values.length) kase.hs.file.n = hs.file.n;
    }
    const table = String(hs.table || 'HSForsmark');
    if (ECHS.TABLES[table] || table === 'generic' || table === 'custom') kase.hs.table = table;
    else if (table === 'file' && kase.hs.file) kase.hs.table = 'file';
    else notes.push(`The sulphide table ${table} is not known here: the distribution is HSForsmark.`);
    const size = readCount(raw.totalHoles ?? '');
    if (size.value) kase.totalHoles = String(size.value);
    if (PARTICLES.includes(raw.particles)) kase.particles = raw.particles;
    if (isObject(raw.inflow) && Array.isArray(raw.inflow.ids)) kase.inflow = { name: text(raw.inflow.name) || 'inflow list', ids: raw.inflow.ids.slice(0, 200000).map(String) };
    else if (text(raw.inflowList)) notes.push(`It had an inflow list, ${text(raw.inflowList)}, which is not in the file: open it again.`);
    if (Array.isArray(raw.hydroFiles)) kase.hydroFiles = raw.hydroFiles.filter((f) => typeof f === 'string').slice(0, 200).map((f) => f.slice(0, 300));
    return { kase, notes };
  }

  /** What JSON keeps of a case: an array for the values, nothing that is empty. */
  function forJson(kase) {
    const out = { ...kase, params: { ...kase.params }, hs: { ...kase.hs, generic: { ...kase.hs.generic } } };
    if (kase.hs.file) out.hs.file = { ...kase.hs.file, values: Array.from(kase.hs.file.values || []) };
    return out;
  }
  const copy = (kase) => clean(forJson(kase)).kase;
  const textOf = (kase) => JSON.stringify(forJson(kase));
  const same = (a, b) => textOf(a) === textOf(b);

  /** The case as a file. */
  const toFile = (kase) => `${JSON.stringify({ app: APP, version: VERSION, saved: new Date().toISOString(), ...forJson(kase) }, null, 1)}\n`;

  /** A saved file's text as a case, or an error that says what is wrong. */
  function fromFile(json) {
    let doc;
    try { doc = JSON.parse(json); } catch (e) { throw new Error('not a JSON file, so no case of this page.'); }
    if (!isObject(doc) || doc.app !== APP) throw new Error('not a case saved by this page.');
    const out = clean(doc);
    if (doc.version > VERSION) out.notes.unshift('It was saved by a later version of the page.');
    return out;
  }

  /* ---------------------------------------------------------------------
     The sulphide distribution
     --------------------------------------------------------------------- */

  /** Why a generated distribution cannot be made, or ''. */
  function genericError(g) {
    const over0 = (x) => typeof x === 'number' && x > 0 && Number.isFinite(x);
    if (!(Number.isInteger(g.n) && g.n >= 1 && g.n <= 200000)) return 'The number of values has to be a whole number from 1 to 200,000.';
    if (g.kind === 'log10-normal') return Number.isFinite(g.mu10) && over0(g.sigma10) ? '' : 'The standard deviation of log10 has to be more than 0.';
    if (!over0(g.mean) || !over0(g.std)) return 'The mean and the standard deviation have to be more than 0.';
    return g.shift >= 0 && Number.isFinite(g.shift) ? '' : 'The shift has to be 0 or more.';
  }

  /** What is said of a case that has the name of its sulphide series and not the values, else '': a link names a long one, and the results of a run name theirs. */
  function lacking({ hs: { table, file } }) {
    if (table !== 'file' || file.values.length) return '';
    return `The sulphide series ${file.name}${file.n ? `, ${count(file.n, 'value')},` : ''} is not here: open ${file.from || 'the file it is in'} to use it.`;
  }

  /** The values of the case's distribution, highest first, its short name, and what is worth saying of it: { values, name, note, remarks }. */
  function sulphide(kase) {
    const h = kase.hs;
    const done = (values, name, note = '') => ({ values, name, note, remarks: ECHS.remarks(values) });
    if (ECHS.TABLES[h.table]) return done(ECHS.TABLES[h.table].values, h.table);
    if (h.table === 'generic') {
      const g = h.generic;
      const why = genericError(g);
      if (why) throw new Error(why);
      const log10 = g.kind === 'log10-normal';
      const kind = log10 ? `log10-normal, μ = ${fmt(g.mu10, 6)}, σ = ${fmt(g.sigma10, 6)}` : `shifted lognormal, mean ${fmt(g.mean)}, standard deviation ${fmt(g.std)}, shift ${fmt(g.shift)} M`;
      return done(ECHS.generic(g), log10 ? 'log10-normal' : 'shifted lognormal', `${ECText.capital(kind)}: ${count(g.n, 'quantile')}, at the middle of equal shares.`);
    }
    const lack = lacking(kase);
    if (lack) throw new Error(lack);
    if (h.table === 'file') return done(h.file.values, h.file.name, h.file.from ? `From ${h.file.from}.` : '');
    const c = ECHS.parseCustom(h.customText, h.customUnit);
    if (!c.values.length) throw new Error('The list of sulphide values has no positive number in it.');
    return done(c.values, 'own list', c.dropped ? `${count(c.dropped, 'word')} in the list ${c.dropped > 1 ? 'are no positive numbers' : 'is no positive number'}, and left out.` : '');
  }

  /* ---------------------------------------------------------------------
     Two cases beside each other
     --------------------------------------------------------------------- */

  const particlesText = (id) => (ECHydro.PARTICLES.find((p) => p[0] === id) || [id, id])[1];
  function sulphideName(kase) { try { return sulphide(kase).name; } catch (e) { return kase.hs.table === 'file' ? kase.hs.file.name : 'own list'; } }

  /** What `b` has otherwise than `a`: [{ key, label, a, b }], the values as text. */
  function differences(a, b) {
    const out = [];
    for (const d of ECModel.PARAMS) if (a.params[d.key] !== b.params[d.key]) out.push({ key: d.key, label: d.label, a: withUnit(d.key, a.params[d.key]), b: withUnit(d.key, b.params[d.key]) });
    // of the distribution in use what tells it from another; what is typed for one that is not counts for nothing
    const hs = ({ hs: h }) => JSON.stringify([h.table, { generic: h.generic, custom: [h.customText, h.customUnit], file: h.file && [h.file.name, h.file.from] }[h.table]]);
    if (hs(a) !== hs(b)) {
      const say = (k) => { try { const s = sulphide(k); return `${s.name} (${count(s.values.length, 'value')}, highest ${fmt(s.values[0])} M)`; } catch (e) { return sulphideName(k); } };
      out.push({ key: 'hs', label: 'Sulphide', a: say(a), b: say(b) });
    }
    if (a.particles !== b.particles) out.push({ key: 'particles', label: 'Particles of a hole', a: particlesText(a.particles), b: particlesText(b.particles) });
    if (a.totalHoles !== b.totalHoles) out.push({ key: 'totalHoles', label: 'Holes in the layout', a: a.totalHoles || 'as in the file', b: b.totalHoles || 'as in the file' });
    const list = (k) => (k.inflow ? `${k.inflow.name} (${k.inflow.ids.length})` : 'none');
    if (list(a) !== list(b)) out.push({ key: 'inflow', label: 'Inflow list', a: list(a), b: list(b) });
    const files = (k) => k.hydroFiles.join(', ') || 'none';
    if (files(a) !== files(b)) out.push({ key: 'hydroFiles', label: 'Hydro data', a: files(a), b: files(b) });
    return out;
  }

  /** The parameters that are not at their defaults. */
  const changed = (kase) => ECModel.PARAMS.filter((d) => kase.params[d.key] !== d.def);

  /** A short name for a case that has none: its model, its sulphide and what else is changed. */
  function describe(kase) {
    const p = kase.params;
    const bits = [p.initialAdvection ? 'initial advection' : p.buffModel, sulphideName(kase)];
    const others = changed(kase).filter((d) => d.key !== 'buffModel' && d.key !== 'initialAdvection');
    if (others.length) bits.push(others.length > 2 ? `${count(others.length, 'other change')}` : others.map((d) => `${d.label} ${withUnit(d.key, p[d.key])}`).join(', '));
    return bits.join(' · ');
  }

  /** The start of the names of the files a case is saved to. */
  function fileName(kase, hydroNames = []) {
    if (kase.name) return ECText.stem(kase.name) || 'erosion-corrosion';
    const p = kase.params;
    const data = hydroNames.length ? ECText.bare(hydroNames[0]) + (hydroNames.length > 1 ? `-and-${hydroNames.length - 1}-more` : '') : 'erosion-corrosion';
    return ECText.stem([data, p.initialAdvection ? 'initial-advection' : p.buffModel, sulphideName(kase)].join('_'));
  }

  /** Ready settings: every parameter at its default but for `set`. */
  const PRESETS = Object.freeze([
    { id: 'psar', label: 'PSAR', set: {}, text: 'NewKTH erosion with rRSS 5 cm outside the hole and the effective DR, dilute water half of the time' },
    { id: 'sr-site', label: 'SR-Site', set: { buffModel: 'OldKTH', fTDilute: 0.25 }, text: 'OldKTH erosion, dilute water a quarter of the time' },
  ]);
  const withPreset = (kase, id) => ({ ...copy(kase), params: { ...ECModel.defaults(), ...PRESETS.find((p) => p.id === id).set } });
  /** The preset whose parameters the case has, or null. */
  const presetOf = (kase) => PRESETS.find((p) => { const want = { ...ECModel.defaults(), ...p.set }; return ECModel.PARAMS.every((d) => kase.params[d.key] === want[d.key]); }) || null;

  /** Why a case cannot be worked out at all, or ''. Each value may be possible, and two of them not together. */
  function impossible(kase) {
    const p = kase.params;
    if (p.rDepHole <= p.rCan) return `The canister, of radius ${fmt(p.rCan)} m, does not go into a deposition hole of radius ${fmt(p.rDepHole)} m with a buffer around it.`;
    const free = !p.initialAdvection && !p.forceRrss;
    if (free && ['NewKTH', 'Ero+Sed', 'Sediment'].includes(p.buffModel) && p.phiI <= p.phiR) return `With the rim radius worked out, the smectite volume fraction in the hole, ${fmt(p.phiI)}, has to be more than at the rim, ${fmt(p.phiR)}.`;
    return '';
  }

  /** The buffer models an input goes into, and which switch it hangs on. */
  const BY_MODEL = { advConst: ['OldKTH'] };
  for (const k of ['effectiveDR', 'cIon']) BY_MODEL[k] = ['NewKTH', 'Ero+Sed'];
  for (const k of ['fracTemp', 'cIonTemp', 'fracGlac', 'cIonGlac']) BY_MODEL[k] = ['NewKTH', 'Ero+Sed', 'Amphos2025'];
  for (const k of ['forceRrss', 'dI', 'phiI', 'phiR', 'rhoS']) BY_MODEL[k] = ['NewKTH', 'Sediment', 'Ero+Sed'];
  for (const k of ['jExp', 'alphaDeg', 'muAgg', 'rhoAgg', 'rhoW', 'g']) BY_MODEL[k] = ['Sediment', 'Ero+Sed'];
  const BY_SWITCH = { efpcNumber: 'efpcFiltering', fracLenFilteringLim: 'fracLenFiltering', transFilteringLim: 'transFiltering', minFlenT: 'transFiltering', darcyFilterLim: 'highDarcyFiltering', averageFlowFactor: 'averageFlow' };

  /** Why a parameter makes no difference to the case as it is, as "not used by OldKTH", or ''. */
  function idle(kase, key) {
    const p = kase.params;
    const on = BY_SWITCH[key];
    if (on) return p[on] ? '' : `not used: ${ECModel.PARAM_BY_KEY[on].label} is off`;
    if (key === 'cubicRefAperture') return p.transmissivityLaw === 'Cubic' ? '' : 'used by the cubic law only';
    const buffer = BY_MODEL[key];
    if (p.initialAdvection && (buffer || ['buffModel', 'mBuffAdv', 'fTDilute'].includes(key))) return 'not used: there is no buffer from the start';
    if (!buffer) return '';
    if (!buffer.includes(p.buffModel)) return `not used by ${p.buffModel}`;
    if ((key === 'dI' || key === 'phiI') && p.forceRrss) return 'not used: rRSS is forced';
    if (key === 'cIon' && p.effectiveDR) return 'not used: the effective DR is';
    if (['fracTemp', 'cIonTemp', 'fracGlac', 'cIonGlac'].includes(key) && !p.effectiveDR && p.buffModel !== 'Amphos2025') return 'not used: the effective DR is off';
    return '';
  }

  /**
   * What is odd in a case with the hydro data at hand, each with what would
   * put it right: { key, text, fixes: [{ label, set | particles | open }] }.
   * `key` is the parameter it belongs to, if any.
   */
  function hints(kase, tables = []) {
    const p = kase.params;
    const out = [];
    const say = (key, words, ...fixes) => out.push({ key, text: words, fixes });
    if (p.highFlowFiltering && !kase.inflow) say('highFlowFiltering', 'High inflow filtering is on, and there is no list of holes: it rejects none.', { label: 'Open a list', open: 'inflow' }, { label: 'Turn it off', set: { highFlowFiltering: false } });
    if (!p.highFlowFiltering && kase.inflow) say('highFlowFiltering', 'There is an inflow list, and high inflow filtering is off: the list rejects none.', { label: 'Turn it on', set: { highFlowFiltering: true } });
    if (p.averageFlow && p.averageFlowFactor === 1) say('averageFlowFactor', 'Flow averaging is on with the factor 1, which changes nothing.');
    const usesDr = !p.initialAdvection && (p.buffModel === 'NewKTH' || p.buffModel === 'Ero+Sed');
    const usesShares = !p.initialAdvection && ((usesDr && p.effectiveDR) || p.buffModel === 'Amphos2025');
    const sum = p.fracTemp + p.fracGlac;
    if (usesShares && Math.abs(sum - 1) > 1e-9) {
      const rest = Number((1 - p.fracTemp).toPrecision(12));
      say('fracGlac', `The temperate and glacial shares of the dilute time add up to ${fmt(sum)}, not 1.`, { label: `Make the glacial share ${fmt(rest)}`, set: { fracGlac: rest } });
    }
    if (usesDr) {
      const outside = (p.effectiveDR ? ['cIonTemp', 'cIonGlac'] : ['cIon']).filter((k) => p[k] < 0.1 || p[k] > 4);
      if (outside.length) say(outside[0], `${ECText.listed(outside.map((k) => ECModel.PARAM_BY_KEY[k].label))}: outside 0.1 to 4 mM, where the fit of DR holds.`);
    }
    for (const d of ECModel.PARAMS) {                          // 47 where 0.047 was meant
      const mm = d.unit === 'm' && !idle(kase, d.key) ? ECText.inUnit(p[d.key], 1e-3) : 0;
      if (mm > d.def / 3 && mm < 3 * d.def) say(d.key, `${d.label}: ${withUnit(d.key, p[d.key])}. Were millimetres meant?`, { label: `Make it ${fmt(p[d.key], 6)} mm`, set: { [d.key]: mm } });
    }
    if (tables.some((t) => t.velocityIsDirect) && p.highDarcyFiltering) say('highDarcyFiltering', 'A DarcyTools table has the velocity where the Darcy flux of the others is: the limit is compared with that.', { label: 'Turn it off', set: { highDarcyFiltering: false } });
    const lost = tables.reduce((s, t) => s + (t.meta.another || 0), 0);
    const [are, have, their] = lost > 1 ? ['are', 'have', 'their'] : ['is', 'has', 'its'];
    if (lost && kase.particles === 'first') say(null, `${count(lost, 'hole')} ${p.okFlagFiltering ? `${are} left out` : `${have} no tw and F`}, though another of ${their} particles reached the surface: only the first is used.`, { label: 'Use the particle of lowest F', particles: 'min' }, { label: 'Use the first that got there', particles: 'first-valid' });
    const sizes = [...new Set(tables.map((t) => t.n))];
    if (sizes.length > 1) say(null, `The realisations have different numbers of holes (${ECText.listed(sizes.slice().sort((a, b) => a - b).map((n) => n.toLocaleString('en')), 4)}): are they of the same layout?`);
    return out;
  }

  /* ---------------------------------------------------------------------
     Undo and redo
     --------------------------------------------------------------------- */

  class History {
    constructor(limit = 100) { this.limit = limit; this.start(fresh()); }

    /** The case the steps start from. */
    start(kase) { this.now = textOf(kase); this.past = []; this.future = []; }

    /** Note what the case has become; false when that is what it was. */
    record(kase, what) {
      const now = textOf(kase);
      if (now === this.now) return false;
      this.past.push({ text: this.now, what });
      if (this.past.length > this.limit) this.past.shift();
      this.now = now;
      this.future = [];
      return true;
    }

    get undoing() { return this.past.length ? this.past[this.past.length - 1].what : null; }

    get redoing() { return this.future.length ? this.future[this.future.length - 1].what : null; }

    step(from, to) {
      const s = from.pop();
      if (!s) return null;
      to.push({ text: this.now, what: s.what });
      this.now = s.text;
      return { kase: clean(JSON.parse(s.text)).kase, what: s.what };
    }

    undo() { return this.step(this.past, this.future); }

    redo() { return this.step(this.future, this.past); }
  }

  /* ---------------------------------------------------------------------
     Links
     --------------------------------------------------------------------- */

  /** A longer list than this is named in a link, not written out: an address has room for some thousand signs. */
  const fits = (list) => list.length <= 300;
  const MAX_LINK_JSON = 2e6;

  const toB64 = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const fromB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

  /** What a link holds: only what differs from a fresh case, and no hydro data. */
  function forLink(kase) {
    const d = ECModel.defaults();
    const out = { params: {} };
    if (kase.name) out.name = kase.name;
    for (const p of ECModel.PARAMS) if (kase.params[p.key] !== d[p.key]) out.params[p.key] = kase.params[p.key];
    const h = kase.hs;
    out.hs = { table: h.table };
    if (h.table === 'generic') out.hs.generic = h.generic;
    if (h.table === 'custom') { out.hs.customText = h.customText.trim(); out.hs.customUnit = h.customUnit; }
    if (h.table === 'file') out.hs.file = { name: h.file.name, from: h.file.from, n: h.file.values.length || h.file.n, values: fits(h.file.values) ? Array.from(h.file.values) : [] };
    if (kase.totalHoles) out.totalHoles = kase.totalHoles;
    if (kase.particles !== 'first') out.particles = kase.particles;
    if (kase.inflow && fits(kase.inflow.ids)) out.inflow = kase.inflow;
    else if (kase.inflow) out.inflowList = kase.inflow.name;
    if (kase.hydroFiles.length) out.hydroFiles = kase.hydroFiles.slice(0, 20);
    return out;
  }

  /** What a link to a case names and has no room for, each in words. */
  function leftOut({ hs, inflow }) {
    const out = [];
    if (hs.table === 'file' && !fits(hs.file.values)) out.push(`the ${count(hs.file.values.length, 'value')} of the sulphide series ${hs.file.name}`);
    if (inflow && !fits(inflow.ids)) out.push(`the ${count(inflow.ids.length, 'hole')} of the list ${inflow.name}`);
    return out;
  }

  async function toLink(kase) {
    const bytes = new TextEncoder().encode(JSON.stringify(forLink(kase)));
    if (typeof CompressionStream !== 'function') return `j${toB64(bytes)}`;
    const out = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
    return `z${toB64(new Uint8Array(out))}`;
  }

  /** The case of a link as clean() gives it, or null: what is cut short, too large or no case. */
  async function fromLink(link) {
    try {
      const s = String(link).trim();
      const whole = new Blob([fromB64(s.slice(1))]).stream();
      const reader = (s[0] === 'z' ? whole.pipeThrough(new DecompressionStream('deflate-raw')) : whole).getReader();
      const parts = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > MAX_LINK_JSON) { await reader.cancel(); return null; }
        parts.push(value);
      }
      const doc = JSON.parse(await new Blob(parts).text());
      return isObject(doc) && isObject(doc.params) ? clean(doc) : null;
    } catch (e) { return null; }
  }

  return {
    APP, VERSION, PRESETS,
    fresh, clean, copy, same, forJson, toFile, fromFile, read, readCount, check, valueText, withUnit,
    genericError, lacking, sulphide, sulphideName, particlesText, differences, changed, describe, fileName,
    withPreset, presetOf, impossible, idle, hints, History, toLink, leftOut, fromLink,
  };
}));

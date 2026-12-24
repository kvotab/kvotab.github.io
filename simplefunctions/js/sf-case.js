/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: A CASE, IN A FILE OR IN A LINK

   Everything a calculation is made from: the settings, the groundwater and
   what has been changed in the thermodynamic data. What is read back was
   written by somebody, somewhere: every value is checked here before the
   page takes it.

     options(x), run(x)     the settings, each of its kind and in its range
     cleanData(x)           a thermodynamic dataset, or null
     cleanWaters(list)      waters fit to calculate with
     changes(data)          how a dataset differs from SR-Site's, in words
     diff(data), apply(d)   the same as data, and back
     make(state)            the case as a file holds it
     read(doc)              and what a file held
     toLink(state)          the case in the part of an address after its #,
                            which a browser sends to nobody
     fromLink(hash)         and back

   A link is "case=d1.<text, deflated, base64url>.<check>", "u1." where the
   browser cannot deflate, the check being FNV-1a over the text.

   No page in it: simplefunctions/tests/test-rules.js runs it under Node.
   One global, SFCase.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./sf-model.js') : root.SFModel, node ? require('./sf-data.js') : root.SFData, node ? require('./sf-number.js') : root.SFNumber);
  if (node) module.exports = api;
  root.SFCase = api;
}(typeof self !== 'undefined' ? self : this, function (SFModel, SFData, SFNumber) {
  'use strict';

  const APP = 'kvot-simplefunctions';
  const MAX_N = 1000000;
  const MAX_SEED = 2 ** 31 - 1;
  const MAX_WATERS = 200000;
  const OPTIONS = { version: 'B', reactionTerms: false, polyStoichiometry: false, singleRaOH: false, ehExact: false, analogueDraws: false, limit: 0.01 };
  const RUN = { n: 6916, seed: 1, lhs: true, draw: 'randrep', fixedWater: 0, varyTD: true };
  const whole = (x, least, most) => Number.isInteger(x) && x >= least && x <= most;
  const RULES = {
    version: (v) => v === 'A' || v === 'B', limit: (v) => v > 0 && v < 1e6,
    n: (v) => whole(v, 1, MAX_N), seed: (v) => whole(v, 0, MAX_SEED), fixedWater: (v) => whole(v, 0, MAX_WATERS),
    draw: (v) => ['randrep', 'randnorep', 'inorder', 'fixed'].includes(v),
  };
  /** The values of `from` that are of the kind and in the range they must be, the rest as they start. */
  function pick(from, start) {
    const out = { ...start };
    if (from && typeof from === 'object') for (const k of Object.keys(start)) if (typeof from[k] === typeof start[k] && (!RULES[k] || RULES[k](from[k]))) out[k] = from[k];
    return out;
  }
  const options = (x) => pick(x, OPTIONS);
  const run = (x) => pick(x, RUN);

  /* ---------------------------------------------------------------------
     The thermodynamic data
     --------------------------------------------------------------------- */
  /**
   * A dataset checked entry by entry: text names and reactions, numeric
   * constants, no ΔlogK below zero, no name twice in a list. null when it is
   * no dataset at all. The names of what cannot be used go into `left`.
   */
  function cleanData(d, left = []) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.major) || !Array.isArray(d.elements)) return null;
    const list = (from, el) => {
      const out = [];
      for (const s of Array.isArray(from) ? from : []) {
        const o = cleanEntry(s);
        if (o && !out.some((x) => x.id === o.id)) out.push(o); else left.push(`${el}${s && typeof s.id === 'string' && s.id ? s.id.slice(0, 40) : 'one without a name'}`);
      }
      return out;
    };
    const major = list(d.major, '');
    const ids = new Set(major.map((s) => s.id));
    if (!SFModel.MAJOR_IDS.every((id) => ids.has(id))) return null;
    const elements = [];
    for (const E of d.elements) {
      const whole = !!E && typeof E.el === 'string' && !!E.el && typeof E.master === 'string';
      if (!whole || elements.some((x) => x.el === E.el.slice(0, 8))) { left.push(whole ? `a second ${E.el.slice(0, 8)}` : 'an element without its name or its master species'); continue; }
      const el = E.el.slice(0, 8);
      const o = { el, name: String(E.name || el).slice(0, 40), master: E.master.slice(0, 40), species: list(E.species, `${el} `), solids: list(E.solids, `${el} `) };
      if (typeof E.analogue === 'string') o.analogue = E.analogue.slice(0, 8);
      elements.push(o);
    }
    if (!elements.length) return null;
    return { id: String(d.id || 'edited').slice(0, 40), label: String(d.label || '').slice(0, 200), major, elements };
  }

  function cleanEntry(s) {
    if (!s || typeof s !== 'object' || typeof s.id !== 'string' || !s.id || typeof s.rx !== 'string') return null;
    // One that somebody has begun and not given its constant yet has none.
    const begun = s.off === true && s.logK === null;
    if (!begun && (s.logK === null || !Number.isFinite(Number(s.logK)))) return null;
    const o = { id: s.id.slice(0, 80), rx: s.rx.slice(0, 400), logK: begun ? null : Number(s.logK), dlogK: Math.max(0, Number(s.dlogK) || 0) };
    if (s.use === false) o.use = false;
    if (s.fixed) o.fixed = true;
    if (s.off) o.off = true;
    if (Number.isInteger(s.depth) && s.depth > 0 && s.depth < 10) o.depth = s.depth;
    if (Array.isArray(s.qSRSite) && s.qSRSite.length === 7 && s.qSRSite.every(Number.isFinite)) o.qSRSite = s.qSRSite.map(Number);
    if (s.ligSRSite && typeof s.ligSRSite === 'object') {
      const l = {};
      for (const [k, x] of Object.entries(s.ligSRSite)) if (SFModel.LIGANDS.includes(k) && Number.isFinite(x)) l[k] = x;
      if (Object.keys(l).length) o.ligSRSite = l;
    }
    return o;
  }

  const ORIGINAL = SFData.SRSITE;
  const KINDS = [['species', 'species'], ['solids', 'solid']];

  /** The entry of the SR-Site dataset by the element ('major' for the water's), the kind and the name. */
  function original(el, kind, id) {
    if (el === 'major') return ORIGINAL.major.find((s) => s.id === id) || null;
    const E = ORIGINAL.elements.find((x) => x.el === el);
    return E ? (kind === 'solid' ? E.solids : E.species).find((s) => s.id === id) || null : null;
  }
  /** Which fields of an entry differ from SR-Site's: ['logK', …], or null where SR-Site has no such entry. */
  function changedFields(el, kind, s) {
    const o = original(el, kind, s.id);
    if (!o) return null;
    return ['rx', 'logK', 'dlogK', 'use'].filter((f) => (f === 'use' ? (o.use !== false) !== (s.use !== false) : (o[f] || 0) !== (s[f] || 0)));
  }

  /** Whether an element goes by the same name, master species and analogue as SR-Site's. */
  const sameHead = (E, O) => ['name', 'master', 'analogue'].every((k) => (E[k] || '') === (O[k] || ''));

  /** Every place where a dataset differs from SR-Site's: [{el, kind: 'species'|'solid'|'element', id, what: 'changed'|'added'|'removed', fields, text}]. */
  function changes(data) {
    const out = [];
    const n = (x) => SFNumber.print(x, 6);
    const one = (el, kind, s) => {
      const fields = changedFields(el, kind, s);
      // One that is not whole yet is not calculated with (off): it changes nothing.
      if (fields ? !fields.length : s.off) return;
      if (!fields) { out.push({ el, kind, id: s.id, what: 'added', fields: [], text: `added, log K° ${n(s.logK)} ± ${n(s.dlogK || 0)}` }); return; }
      const o = original(el, kind, s.id);
      const say = {
        logK: `log K° ${n(o.logK)} → ${n(s.logK)}`, dlogK: `ΔlogK ${n(o.dlogK || 0)} → ${n(s.dlogK || 0)}`,
        use: s.use === false ? 'left out of the minimum' : 'used in the minimum', rx: `reaction ${s.rx}`,
      };
      out.push({ el, kind, id: s.id, what: 'changed', fields, text: fields.map((f) => say[f]).join('; ') });
    };
    const gone = (el, kind, was, is) => { for (const o of was) if (!is.some((s) => s.id === o.id)) out.push({ el, kind, id: o.id, what: 'removed', fields: [], text: 'removed' }); };
    for (const s of data.major) one('major', 'species', s);
    for (const E of data.elements) {
      const O = ORIGINAL.elements.find((x) => x.el === E.el);
      if (!O) { out.push({ el: E.el, kind: 'element', id: E.el, what: 'added', fields: [], text: `added, with ${E.species.length} species and ${E.solids.length} ${E.solids.length === 1 ? 'solid' : 'solids'}` }); continue; }
      if (E.master !== O.master) out.push({ el: E.el, kind: 'element', id: E.el, what: 'changed', fields: ['master'], text: `master species ${O.master} → ${E.master}` });
      for (const [list, kind] of KINDS) {
        for (const s of E[list]) one(E.el, kind, s);
        gone(E.el, kind, O[list], E[list]);
      }
    }
    for (const O of ORIGINAL.elements) if (!data.elements.some((E) => E.el === O.el)) out.push({ el: O.el, kind: 'element', id: O.el, what: 'removed', fields: [], text: 'removed' });
    return out;
  }

  /**
   * The dataset as its differences from SR-Site's, null where there are none:
   * {major: [entry], elements: {U: {species: [entry], solids: […], gone:
   * [[kind, id]]}}, whole: [element], without: [el]}, `whole` for one that
   * SR-Site has not or has under another master species. Entries that are
   * only begun are among them, though changes() passes over them.
   */
  function diff(data) {
    const out = {};
    const major = data.major.filter((s) => { const f = changedFields('major', 'species', s); return !f || f.length; });
    if (major.length) out.major = major;
    for (const E of data.elements) {
      const O = ORIGINAL.elements.find((x) => x.el === E.el);
      if (!O || !sameHead(E, O)) { (out.whole = out.whole || []).push(E); continue; }
      const d = {};
      for (const [list, kind] of KINDS) {
        const some = E[list].filter((s) => { const f = changedFields(E.el, kind, s); return !f || f.length; });
        if (some.length) d[list] = some;
        for (const o of O[list]) if (!E[list].some((s) => s.id === o.id)) (d.gone = d.gone || []).push([kind, o.id]);
      }
      if (Object.keys(d).length) (out.elements = out.elements || {})[E.el] = d;
    }
    const without = ORIGINAL.elements.map((O) => O.el).filter((el) => !data.elements.some((E) => E.el === el));
    if (without.length) out.without = without;
    return Object.keys(out).length ? out : null;
  }

  /** SR-Site's dataset with the differences put in: a dataset to clean, as any that comes from outside. */
  function apply(d) {
    const data = SFData.clone(ORIGINAL);
    if (!d || typeof d !== 'object') return data;
    const put = (list, entries) => {
      for (const s of Array.isArray(entries) ? entries : []) {
        if (!s || typeof s !== 'object') continue;
        const i = list.findIndex((x) => x.id === s.id);
        if (i < 0) list.push(s); else list[i] = s;
      }
    };
    put(data.major, d.major);
    for (const [el, x] of Object.entries(d.elements && typeof d.elements === 'object' ? d.elements : {})) {
      const E = data.elements.find((y) => y.el === el);
      if (!E || !x || typeof x !== 'object') continue;
      for (const g of Array.isArray(x.gone) ? x.gone : []) { const list = g && g[0] === 'solid' ? 'solids' : 'species'; E[list] = E[list].filter((s) => s.id !== (g && g[1])); }
      put(E.species, x.species);
      put(E.solids, x.solids);
    }
    for (const E of Array.isArray(d.whole) ? d.whole : []) {
      const i = data.elements.findIndex((x) => E && x.el === E.el);
      if (i < 0) data.elements.push(E); else data.elements[i] = E;
    }
    if (Array.isArray(d.without)) data.elements = data.elements.filter((E) => !E || !d.without.includes(E.el));
    return data;
  }

  /* ---------------------------------------------------------------------
     The groundwater
     --------------------------------------------------------------------- */
  const NUMBERS = ['pH', 'I', 'HCO3', 'SO4', 'Cl', 'Ca', 'Mg', 'Na', 'K', 'Si', 'Eh', 'Fe'];
  /** Of a list of waters those that can be calculated with, nothing in them but what a water has. */
  function cleanWaters(list) {
    const out = [];
    for (const w of Array.isArray(list) ? list.slice(0, MAX_WATERS) : []) {
      if (!w || typeof w !== 'object') continue;
      const x = {};
      for (const k of NUMBERS) if (typeof w[k] === 'number' && Number.isFinite(w[k])) x[k] = w[k];
      if (!SFModel.REQUIRED.every((k) => k in x) || x.pH < 0 || x.pH > 14 || x.I < 0 || x.I > 30) continue;
      if (NUMBERS.some((k) => k in x && !['pH', 'I', 'Eh'].includes(k) && !(x[k] > 0 && x[k] <= 20))) continue;
      if (w.id) x.id = String(w.id).slice(0, 80);
      if (w.domain) x.domain = String(w.domain).slice(0, 40);
      if (typeof w.row === 'number' || typeof w.row === 'string') x.row = typeof w.row === 'number' ? w.row : w.row.slice(0, 20);
      out.push(x);
    }
    return out;
  }

  /** The waters by columns, which a link takes less room for. */
  function byColumns(waters) {
    const keys = ['id', 'domain', 'row', ...NUMBERS].filter((k) => waters.some((w) => (typeof w[k] === 'number' ? Number.isFinite(w[k]) : w[k])));
    return Object.fromEntries(keys.map((k) => [k, waters.map((w) => (typeof w[k] === 'number' && !Number.isFinite(w[k]) ? null : w[k] ?? null))]));
  }
  function byRows(columns) {
    if (!columns || typeof columns !== 'object') return [];
    const keys = Object.keys(columns).filter((k) => Array.isArray(columns[k]) && [...NUMBERS, 'id', 'domain', 'row'].includes(k));
    const n = Math.min(MAX_WATERS, keys.reduce((a, k) => Math.max(a, columns[k].length), 0));
    return Array.from({ length: n }, (_, i) => Object.fromEntries(keys.filter((k) => columns[k][i] !== null && columns[k][i] !== undefined).map((k) => [k, columns[k][i]])));
  }

  /* ---------------------------------------------------------------------
     A case
     --------------------------------------------------------------------- */
  /**
   * The case as a file holds it. `state`: {options, run, units, addMg,
   * example, table: {name, notes, waters, use}, data, water}. A built-in
   * example is named and not written out.
   */
  function make(state) {
    const edited = diff(state.data) !== null;
    return {
      app: APP, kind: 'case', version: 2, saved: new Date().toISOString(),
      options: state.options, run: state.run, units: state.units, addMg: state.addMg, example: state.example || '',
      groundwater: state.table ? { name: state.table.name, notes: state.table.notes || [], ...(state.table.use ? { use: state.table.use } : {}), ...(state.example ? {} : { waters: state.table.waters }) } : null,
      data: edited ? state.data : null,
      ...(state.water && Object.keys(state.water.edits || {}).length ? { water: { row: state.water.row, edits: state.water.edits } } : {}),
    };
  }

  /**
   * What a file or a link held: {kind: 'case'|'data'|'results', options, run,
   * units, addMg, example, table, wanted, data, water, notes}. `wanted` is
   * the name of a table that is not in it. Throws what is wrong, in words.
   */
  function read(doc) {
    if (!doc || typeof doc !== 'object' || doc.app !== APP) throw new Error('it is not a file written by this page');
    if (doc.kind === 'results') return { kind: 'results' };
    const out = { kind: doc.kind === 'data' ? 'data' : 'case', notes: [], data: null };
    if (doc.data || doc.changes) {
      const left = [];
      out.data = cleanData(doc.data || apply(doc.changes), left);
      if (!out.data) throw new Error('its thermodynamic data cannot be used');
      if (left.length) out.notes.push(`${left.length === 1 ? 'One of its entries is' : `${left.length} of its entries are`} left out, without a reaction, a constant or a name of ${left.length === 1 ? 'its' : 'their'} own: ${left.slice(0, 4).join(', ')}${left.length > 4 ? ' and others' : ''}.`);
    }
    if (out.kind === 'data') {
      if (!out.data) throw new Error('there are no thermodynamic data in it');
      return out;
    }
    out.options = options(doc.options);
    out.run = run(doc.run);
    out.units = doc.units === 'molm3' ? 'molm3' : 'molkg';
    out.addMg = doc.addMg !== false;
    out.example = typeof doc.example === 'string' ? doc.example.slice(0, 40) : '';
    out.table = null;
    out.wanted = '';
    const g = doc.groundwater;
    if (typeof g === 'string') out.wanted = out.example ? '' : g.slice(0, 200);
    else if (g && typeof g === 'object') {
      const name = String(g.name || 'groundwater').slice(0, 200);
      const given = Array.isArray(g.waters) ? g.waters : byRows(g.columns);
      const waters = cleanWaters(given);
      if (waters.length) {
        out.table = { name, waters, notes: (Array.isArray(g.notes) ? g.notes : []).filter((x) => typeof x === 'string').slice(0, 20).map((x) => x.slice(0, 300)) };
        if (waters.length < given.length) out.notes.push(`${given.length - waters.length} of its waters could not be used.`);
      } else if (!out.example) out.wanted = name;
      if (g.use && typeof g.use === 'object') out.use = g.use;
    }
    if (doc.water && typeof doc.water === 'object') {
      const edits = {};
      for (const k of NUMBERS) if (doc.water.edits && typeof doc.water.edits[k] === 'number' && Number.isFinite(doc.water.edits[k])) edits[k] = doc.water.edits[k];
      out.water = { row: whole(doc.water.row, 1, MAX_WATERS) ? doc.water.row : 1, edits };
    }
    if (typeof doc.tab === 'string') out.tab = doc.tab.slice(0, 20);
    if (typeof doc.el === 'string') out.el = doc.el.slice(0, 8);
    return out;
  }

  /* ---------------------------------------------------------------------
     A link
     --------------------------------------------------------------------- */
  /** What mail and chat programs pass on whole. */
  const LONGEST = 8000;
  const MOST_TEXT = 4e6;
  const NOT_WHOLE = 'it is not whole: characters are missing from it or have been changed';

  function toBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromBase64Url(text) {
    if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) throw new Error(NOT_WHOLE);
    return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  }
  function checkOf(bytes) {
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
    return (h >>> 0).toString(16).padStart(8, '0');
  }
  async function through(stream, most) {
    const reader = stream.getReader();
    const parts = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > most) { reader.cancel().catch(() => {}); throw new Error('it holds more than this page takes from a link'); }
      parts.push(value);
    }
    const out = new Uint8Array(n);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
  async function pack(text) {
    const bytes = new TextEncoder().encode(text);
    if (typeof CompressionStream === 'function') {
      try {
        return `d1.${toBase64Url(await through(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw')), Infinity))}.${checkOf(bytes)}`;
      } catch (e) { /* a browser that has the name and not the format: as it is, then */ }
    }
    return `u1.${toBase64Url(bytes)}.${checkOf(bytes)}`;
  }
  async function unpack(packed) {
    const m = /^(d1|u1)\.([A-Za-z0-9_-]*)\.([0-9a-f]{8})$/.exec(packed);
    if (!m) throw new Error(/^(d1|u1)\./.test(packed) ? NOT_WHOLE : 'it is not written in a way this page reads');
    let bytes = fromBase64Url(m[2]);
    if (m[1] === 'd1') {
      if (typeof DecompressionStream !== 'function') throw new Error('this browser cannot unpack it');
      try {
        bytes = await through(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')), MOST_TEXT);
      } catch (e) { throw /holds more/.test(e.message) ? e : new Error(NOT_WHOLE); }
    }
    if (checkOf(bytes) !== m[3]) throw new Error(NOT_WHOLE);
    return new TextDecoder().decode(bytes);
  }

  /**
   * The case as the part of an address after its #: {hash, waters}. A table
   * too long for a link is named in it and not carried: `waters` is false
   * then. Throws where even so it is too long.
   */
  async function toLink(state) {
    const doc = make(state);
    delete doc.saved;
    delete doc.data;
    const d = diff(state.data);
    if (d) doc.changes = d;
    if (state.tab) doc.tab = state.tab;
    if (state.el) doc.el = state.el;
    let withWaters = true;
    if (doc.groundwater && doc.groundwater.waters) {
      const { waters, ...rest } = doc.groundwater;
      if (waters.length <= 2000) {
        const hash = `case=${await pack(JSON.stringify({ ...doc, groundwater: { ...rest, columns: byColumns(waters) } }))}`;
        if (hash.length <= LONGEST) return { hash, waters: true };
      }
      doc.groundwater = rest;
      withWaters = false;
    }
    const hash = `case=${await pack(JSON.stringify(doc))}`;
    if (hash.length > LONGEST) throw new Error('this case is too long for a link: its thermodynamic data differ from SR-Site’s in too many places. Save it as a file instead');
    return { hash, waters: withWaters };
  }

  /** Whether an address carries a case. */
  const isLink = (hash) => /^#?case=/.test(String(hash || ''));
  /** What read() makes of the case in an address. */
  async function fromLink(hash) {
    const text = await unpack(String(hash).replace(/^#?case=/, ''));
    let doc;
    try { doc = JSON.parse(text); } catch (e) { throw new Error('what it holds is not a case'); }
    return read(doc);
  }

  return Object.freeze({ APP, MAX_N, MAX_SEED, OPTIONS, RUN, NUMBERS, LONGEST, options, run, cleanData, cleanEntry, cleanWaters, original, changedFields, changes, diff, apply, make, read, toLink, isLink, fromLink });
}));

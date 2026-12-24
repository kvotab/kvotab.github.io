/* ==========================================================================
   ENSDF.HTML: THE LINES OF A DATABASE, AND THE NUCLIDES THAT HAVE THEM

   Which nuclides give off a gamma ray of 661.7 keV, or an alpha particle of
   5486? The decay data sets say what each parent gives off, parent by
   parent; this turns them round, into every line of the database in the
   order of its energy, and looks nuclides up by the energies they are seen
   by. No DOM in it, so Node runs it too.

     collect()   the lines of a database, from its per-mass details: what
                 ensdf/scripts/gen-ensdf.mjs writes as lines.js for a release
                 on the site, and what the page makes of an opened database
     ready()     that list made ready to be searched
     energies()  what a reader typed, as energies in keV
     carriers()  the long-lived states and what each carries with it
     find()      the nuclides with a line at each of the energies asked for
     spectrum()  the other way: every line of one state, by itself or with
                 the short-lived daughters that follow it

   A line is an energy in keV and an intensity in per cent of the decays of
   the state that gives it off. Left out, because no such number can be
   given: the gamma rays of a data set that states only relative
   intensities, a line whose intensity is given only as an upper limit, and
   the gamma rays filed under spontaneous fission, which are those of one
   fission fragment each. So are the lines of a data set that is not of one
   state by itself, but of two isomers measured together or of a level that
   is not among the states: there is no state to find by them.

   One global: KVOT_ENSDF_LINES (module.exports under Node). Reads numbers
   with KVOT_ENSDF (ensdf-parse.js) and follows decays with KVOT_ENSDF_CORE
   (ensdf-core.js), which must load first.
   ========================================================================== */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./ensdf-parse.js') : root.KVOT_ENSDF, node ? require('./ensdf-core.js') : root.KVOT_ENSDF_CORE);
  if (node) module.exports = api;
  else root.KVOT_ENSDF_LINES = api;
})(typeof self !== 'undefined' ? self : this, function (P, C) {
  'use strict';

  /* The kinds of line: its key in the list and in a decay data set's entry
     (ensdf-parse.js radiationOf()), and the columns its energy and its
     intensity are in there. */
  const KINDS = {
    g: { rows: 'g', e: 0, i: 2, di: 3, name: 'γ ray', names: 'γ rays' },
    a: { rows: 'al', e: 0, i: 2, di: 3, name: 'α particle', names: 'α particles' },
  };
  /* An intensity given as no more than a value is not that value. */
  const UPPER = new Set(['LT', 'LE']);
  /* How many energies one search takes. */
  const MAX_ENERGIES = 6;

  /**
   * Every line of a database.
   *
   * @param {Iterable<Object>} details - the per-mass details, {a, nuc: {z: {rad}}}
   * @returns {{v: number, g: Array, a: Array}} g and a list, for each decay
   *   data set that has lines of the kind, [z, a, k, mode, [e, i, e, i, ...]]:
   *   the state that gives them off, how it decays, and each line's energy
   *   (keV) and intensity (% of that state's decays, to four figures)
   */
  function collect(details) {
    const out = { v: 1, g: [], a: [] };
    const list = [...details].filter(Boolean).sort((p, q) => p.a - q.a);
    for (const d of list) {
      for (const z of Object.keys(d.nuc || {}).map(Number).sort((p, q) => p - q)) {
        for (const r of d.nuc[z].rad || []) {
          if (r.mode === 'SF' || r.s < 0) continue;
          for (const [kind, spec] of Object.entries(KINDS)) {
            if (kind === 'g' && r.grel) continue;
            const flat = [];
            for (const x of r[spec.rows] || []) {
              const e = P.num(x[spec.e]), i = P.num(x[spec.i]);
              if (!(e > 0) || !(i > 0) || !Number.isFinite(e) || !Number.isFinite(i)) continue;
              if (UPPER.has(String(x[spec.di] || '').toUpperCase())) continue;
              flat.push(e, +i.toPrecision(4));
            }
            if (flat.length) out[kind].push([z, d.a, r.s, r.mode, flat]);
          }
        }
      }
    }
    return out;
  }

  /**
   * A list of lines made ready to search: each kind's lines in the order of
   * their energy.
   *
   * @param {Object} lines - collect()
   * @returns {{g: Object, a: Object}} for each kind {n, e, i, who, sets}: e
   *   and i the lines' energies and intensities, who the number, in sets, of
   *   the data set each is from, as [z, a, k, mode]
   */
  function ready(lines) {
    const out = {};
    for (const kind of Object.keys(KINDS)) {
      const src = (lines && lines[kind]) || [];
      let n = 0;
      for (const s of src) n += s[4].length / 2;
      const e0 = new Float64Array(n), i0 = new Float64Array(n), w0 = new Int32Array(n);
      let at = 0;
      src.forEach((s, si) => {
        for (let j = 0; j < s[4].length; j += 2) { e0[at] = s[4][j]; i0[at] = s[4][j + 1]; w0[at] = si; at++; }
      });
      const order = Array.from({ length: n }, (_, j) => j).sort((p, q) => (e0[p] - e0[q]) || (p - q));
      const e = new Float64Array(n), i = new Float64Array(n), who = new Int32Array(n);
      order.forEach((j, to) => { e[to] = e0[j]; i[to] = i0[j]; who[to] = w0[j]; });
      out[kind] = { n, e, i, who, sets: src.map((s) => [s[0], s[1], s[2], s[3]]) };
    }
    return out;
  }

  /* The first line at or above an energy. */
  function firstAt(e, x) {
    let lo = 0, hi = e.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (e[mid] < x) lo = mid + 1; else hi = mid; }
    return lo;
  }

  /**
   * What a reader typed, as energies: "661.7", "1173.2 1332.5", "1173,2;
   * 1332,5". Energies are set apart by blanks or semicolons, and a comma is
   * the decimal mark -- unless a point is, when a comma sets energies apart
   * as well ("1173.2,1332.5").
   *
   * @returns {{list: number[], bad: string[]}} the energies, each once, in
   *   the order typed, and what could not be read as one
   */
  function energies(text) {
    const list = [], bad = [];
    for (let tok of String(text || '').replace(/kev/gi, ' ').split(/[\s;]+/)) {
      tok = tok.replace(/^,+|,+$/g, '');
      if (!tok) continue;
      const parts = tok.includes('.') ? tok.split(',') : [tok.replace(',', '.')];
      for (const p of parts) {
        if (!p) continue;
        const v = /^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(p) ? +p : NaN;
        if (!(v > 0) || !Number.isFinite(v)) bad.push(p);
        else if (!list.includes(v)) list.push(v);
      }
    }
    return { list: list.slice(0, MAX_ENERGIES), bad, more: list.length > MAX_ENERGIES };
  }

  /*
    The states that live at least minLifeS, each with what it carries: the
    shorter-lived states below it that decay as fast as it makes them, in
    secular equilibrium with it, and the share of its decays that passes
    through each -- 226Ra with 222Rn to 214Po at a year, 137Cs with 137mBa.
    Turned round: for each carried state, who carries it. It is
    buildChain()'s own account of what a member left out of a chain is
    carried by, so that a search and the Inventory tab say the same. Kept
    for each database and each half-life.
  */
  const CARRIERS = new WeakMap();
  function carriers(idx, minLifeS) {
    let per = CARRIERS.get(idx);
    if (!per) { per = new Map(); CARRIERS.set(idx, per); }
    let map = per.get(minLifeS);
    if (map) return map;
    map = new Map();
    if (minLifeS > 0) {
      for (const n of idx.list) {
        (n.s || []).forEach((st, k) => {
          if (st.st || !(st.ts >= minLifeS)) return;
          const ch = C.buildChain(idx, n.z, n.a, k, { minHalfLifeS: minLifeS, maxNodes: 1 });
          for (const c of ch.root.carried || []) {
            if (!(c.f > 0)) continue;
            if (!map.has(c.key)) map.set(c.key, []);
            map.get(c.key).push({ z: n.z, a: n.a, k, f: c.f, more: !!c.more });
          }
        });
      }
    }
    per.set(minLifeS, map);
    return map;
  }

  /**
   * The nuclides that have a line at each of the energies asked for.
   *
   * With a half-life asked for, a nuclide is a state that lives at least
   * that long, and its lines are its own and those of the shorter-lived
   * states it carries in equilibrium, each at the share of the nuclide's
   * decays that passes through the state. With none, every state stands
   * for itself.
   *
   * @param {Object} rd - ready()
   * @param {Object} idx - ensdf-core's index()
   * @param {{kind?: string, energies: number[], tol?: number, minI?: number, minLifeS?: number}} opt
   *   kind 'g' or 'a'; tol the most a line's energy may differ, keV; minI
   *   the least intensity, % of the nuclide's decays; minLifeS the least
   *   half-life, seconds, 0 for any
   * @returns {{groups: Array, per: number[], lines: number}} groups, one for
   *   each nuclide with a line at every energy: {z, a, k, st, lines, score,
   *   off}, where lines are {e, i, de, ask, from: {z, a, k}, mode, f, more}
   *   in the order of the energies asked for, the strongest of each first;
   *   score the weakest of the strongest lines at each energy; off the
   *   farthest of those from the energy asked for. per counts, for each
   *   energy, the nuclides with a line at it.
   */
  function find(rd, idx, opt) {
    const set = rd[opt.kind === 'a' ? 'a' : 'g'];
    const asked = opt.energies || [];
    const tol = opt.tol >= 0 ? opt.tol : 1;
    const minI = opt.minI > 0 ? opt.minI : 0;
    const minLife = opt.minLifeS > 0 ? opt.minLifeS : 0;
    const carry = minLife ? carriers(idx, minLife) : null;
    const groups = new Map();
    const per = asked.map(() => new Set());
    const stateOf = (z, a, k) => { const n = idx.get(z, a); return n && n.s ? n.s[k] : null; };
    asked.forEach((ask, ai) => {
      for (let j = firstAt(set.e, ask - tol); j < set.n && set.e[j] <= ask + tol; j++) {
        const [z, a, k, mode] = set.sets[set.who[j]];
        const st = stateOf(z, a, k);
        if (!st) continue;
        const put = (hz, ha, hk, hst, f, more) => {
          const i = set.i[j] * f;
          if (!(i >= minI) || !(i > 0)) return;
          const key = `${hz},${ha},${hk}`;
          let g = groups.get(key);
          if (!g) { g = { key, z: hz, a: ha, k: hk, st: hst, lines: [] }; groups.set(key, g); }
          g.lines.push({ e: set.e[j], i, de: set.e[j] - ask, ask: ai, from: { z, a, k }, mode, f, more });
          per[ai].add(key);
        };
        if (!minLife || st.ts >= minLife) put(z, a, k, st, 1, false);
        for (const c of (carry && carry.get(`${z},${a},${k}`)) || []) put(c.z, c.a, c.k, stateOf(c.z, c.a, c.k), c.f, c.more);
      }
    });
    const out = [];
    let lines = 0;
    for (const g of groups.values()) {
      if (carry) g.lines = g.lines.filter((l) => !twiceTold(l, g));
      /* The strongest line at each energy: a nuclide with none at one of them is not one found. */
      const best = asked.map(() => null);
      for (const l of g.lines) if (!best[l.ask] || l.i > best[l.ask].i) best[l.ask] = l;
      if (best.some((b) => !b)) continue;
      g.score = Math.min(...best.map((b) => b.i));
      g.off = Math.max(...best.map((b) => Math.abs(b.de)));
      g.lines.sort((p, q) => (p.ask - q.ask) || (q.i - p.i) || (p.e - q.e));
      lines += g.lines.length;
      out.push(g);
    }
    out.sort(ORDERS.intensity);
    return { groups: out, per: per.map((s) => s.size), lines };
  }

  /*
    A gamma ray that leaves an isomer is in the file twice: in the isomer's
    own IT data set, and in the data set of the decay that feeds the isomer,
    which gives the daughter's levels and what leaves them -- 137Cs's own
    data set has the 661.657 keV of 137mBa, at 85.1 % of 137Cs's decays.
    Where a nuclide carries the isomer, its lines would have the same
    photons twice over. So a carried isomer's IT line is left out where
    another state among the nuclide's lines decays to the isomer's nuclide
    and has a line of that energy, to a quarter of a keV, at the same energy
    asked for: the feeding decay's own line says it.
  */
  const SAME_LINE = 0.25;
  function twiceTold(line, group) {
    const s = line.from;
    if (line.mode !== 'IT' || !(s.k > 0) || (s.z === group.z && s.a === group.a && s.k === group.k)) return false;
    return group.lines.some((m) => {
      if (m === line || m.ask !== line.ask || Math.abs(m.e - line.e) > SAME_LINE) return false;
      if (m.from.z === s.z && m.from.a === s.a && m.from.k === s.k) return false;
      const sh = P.modeShift(m.mode);
      return !!sh && !sh.fission && m.from.z + sh.dz === s.z && m.from.a + sh.dz + sh.dn === s.a;
    });
  }

  /* The energy of an electron at rest, keV: of each of the two photons a positron ends in. */
  const ELECTRON = 510.999;

  /**
   * Every line of one state, by itself or with the shorter-lived daughters
   * its decays pass through -- 226Ra with the gamma rays of 214Pb and 214Bi --
   * each line at the share of the state's decays that passes through the
   * daughter that gives it off. Read from the decay data sets themselves, so
   * that a line comes with its row, and what cannot be drawn is counted.
   *
   * @param {{z: number, a: number, k: number}} who
   * @param {Array} carried - the daughters taken along, as buildChain()'s
   *   root.carried has them: {z, a, k, f, more}; none for the state by itself
   * @param {function(number): (Object|null)} detailOf - the details of a mass number
   * @param {string} kind - 'g' or 'a'
   * @param {Object} [set] - one data set to take the lines of, in place of
   *   those of the state by itself: one that concerns it and others
   *   (ensdf-scheme.js othersOf())
   * @returns {{lines: Array, relative: boolean, shares: boolean, left: {limit: number, none: number, relative: number}}}
   *   lines, in the order of their energy: {e, i, from: {z, a, k}, mode, f,
   *     more, row, rad}, i in % of the state's decays, row and rad the line's
   *     row and its data set; for the annihilation of positrons, which is
   *     worked out and not a row, `made` in place of row: two photons for
   *     each, rad the data set that has them (the last of several)
   *   relative: the state gives only relative intensities, and i is one;
   *     shares: relative only to the others from the same level
   *   left: lines not among them: those given only as an upper limit, those
   *     with no intensity, and those of a data set with relative ones
   */
  function spectrum(who, carried, detailOf, kind, set) {
    const spec = KINDS[kind === 'a' ? 'a' : 'g'];
    const members = [{ z: who.z, a: who.a, k: who.k, f: 1, more: false }].concat(carried || []);
    const setsOf = (m) => { if (set) return [set]; const d = detailOf(m.a); return ((d && d.nuc && d.nuc[m.z] && d.nuc[m.z].rad) || []).filter((r) => r.s === m.k && r.mode !== 'SF'); };
    const rowsOf = (r) => r[spec.rows] || [];
    /* Relative intensities will do for a state by itself that has no others. */
    const own = setsOf(members[0]).filter((r) => rowsOf(r).length);
    const relative = kind !== 'a' && members.length === 1 && own.length > 0 && own.every((r) => r.grel);
    const left = { limit: 0, none: 0, relative: 0 };
    const lines = [];
    for (const m of members) {
      if (!(m.f > 0)) continue;
      const from = { z: m.z, a: m.a, k: m.k };
      let plus = 0, by = null;
      for (const r of setsOf(m)) {
        for (const x of rowsOf(r)) {
          const e = P.num(x[spec.e]), i = P.num(x[spec.i]);
          if (!(e > 0) || !Number.isFinite(e)) continue;
          if (kind !== 'a' && r.grel && !relative) { left.relative += 1; continue; }
          if (UPPER.has(String(x[spec.di] || '').toUpperCase())) { left.limit += 1; continue; }
          if (!(i > 0) || !Number.isFinite(i)) { left.none += 1; continue; }
          lines.push({ e, i: i * m.f, from, mode: r.mode, f: m.f, more: !!m.more, row: x, rad: r });
        }
        for (const x of r.ec || []) {
          const i = P.num(x[1] || '');
          if (i > 0 && Number.isFinite(i) && !UPPER.has(String(x[2] || '').toUpperCase())) { plus += i; by = r; }
        }
      }
      if (kind !== 'a' && !relative && plus > 0) lines.push({ e: ELECTRON, i: 2 * plus * m.f, from, mode: by.mode, f: m.f, more: !!m.more, made: true, rad: by });
    }
    const group = { ...who, lines };
    const kept = lines.filter((l) => !twiceTold(l, group));
    kept.sort((p, q) => (p.e - q.e) || (q.i - p.i));
    return { lines: kept, relative, shares: relative && own.every((r) => r.grel === 2), left };
  }

  /* The orders a list of nuclides found can be put in. Each ends in the
     nuclide itself, so that an order never depends on the one before. */
  const byName = (p, q) => (p.z - q.z) || (p.a - q.a) || (p.k - q.k);
  const life = (g) => (g.st && g.st.ts > 0 ? g.st.ts : -1);
  const ORDERS = {
    intensity: (p, q) => (q.score - p.score) || byName(p, q),
    energy: (p, q) => (p.off - q.off) || (q.score - p.score) || byName(p, q),
    name: byName,
    life: (p, q) => (life(q) - life(p)) || byName(p, q),
  };

  /** The groups of find() in one of ORDERS, or that order turned round. */
  function sorted(groups, by, reverse) {
    const out = groups.slice().sort(ORDERS[by] || ORDERS.intensity);
    return reverse ? out.reverse() : out;
  }

  return { KINDS, MAX_ENERGIES, collect, ready, energies, carriers, find, spectrum, sorted, ORDERS };
});

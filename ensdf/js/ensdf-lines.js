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
     typed()     whether a text that may be anything is energies, and in keV
     carriers()  the long-lived states and what each carries with it
     once()      the data sets of a state that count, where several are of
                 one decay
     twiceTold() whether a nuclide's lines have this one by another data set
                 as well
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

  /*
    A decay may be in a database twice over: measured by two groups, each with
    a data set of its own (20Na, 46K), or filed once more under another
    half-life (26F, 45mSc, 159Sm, 213mRa). The lines of both are the same
    photons, and one of the data sets counts: the one with the most lines,
    and of two with as many the later one, which has the adopted half-life in
    its name in all of these. What tells such data sets from the two halves
    of one -- 137I has one for its gamma rays and one for its neutrons -- is
    that they have a line in common, to what two measurements differ by.
  */
  const COMMON = 2.5;
  /**
   * @param {Array<{decay: string, e: number[], n: number}>} sets - the data
   *   sets of one state in the order of the file: which decay each is of,
   *   the energies of its lines, and how many of them can be counted
   * @returns {Array} for each of them itself where it counts, and the one that counts in its place where it does not
   */
  function once(sets) {
    const counts = [], out = new Array(sets.length);
    const order = sets.map((s, i) => i).sort((p, q) => (sets[q].n - sets[p].n) || (sets[q].e.length - sets[p].e.length) || (q - p));
    for (const i of order) {
      const s = sets[i];
      const twin = sets.length > 1 && counts.find((c) => c.decay === s.decay && s.e.some((e) => c.e.some((f) => Math.abs(e - f) <= COMMON)));
      if (!twin) counts.push(s);
      out[i] = twin || s;
    }
    return out;
  }

  /**
   * A list of lines made ready to search: each kind's lines in the order of
   * their energy, each line of a state once.
   *
   * @param {Object} lines - collect()
   * @returns {{g: Object, a: Object}} for each kind {n, e, i, who, sets}: e
   *   and i the lines' energies and intensities, who the number, in sets, of
   *   the data set each is from, as [z, a, k, mode]
   */
  function ready(lines) {
    const out = {};
    for (const kind of Object.keys(KINDS)) {
      const src = singly((lines && lines[kind]) || []);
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

  /* collect()'s data sets without what they have twice over: a decay told by two of them, and a line that two of one
     state have figure for figure -- 677.0 keV of 80Br, after either of its two decays. */
  function singly(src) {
    const states = new Map();
    for (const s of src) { const key = `${s[0]},${s[1]},${s[2]}`, l = states.get(key); if (l) l.push(s); else states.set(key, [s]); }
    const less = new Map();
    for (const list of states.values()) {
      if (list.length < 2) continue;
      const sets = list.map((s) => { const e = s[4].filter((x, j) => j % 2 === 0); return { decay: s[3], e, n: e.length, s }; });
      const seen = new Map();
      once(sets).forEach((c, i) => {
        const s = list[i];
        if (c.s !== s) { less.set(s, null); return; }
        const flat = [];
        for (let j = 0; j < s[4].length; j += 2) {
          const line = `${s[4][j]}|${s[4][j + 1]}`;
          if (seen.has(line) && seen.get(line) !== s) continue;
          seen.set(line, s);
          flat.push(s[4][j], s[4][j + 1]);
        }
        if (flat.length < s[4].length) less.set(s, [s[0], s[1], s[2], s[3], flat]);
      });
    }
    return less.size ? src.map((s) => (less.has(s) ? less.get(s) : s)).filter(Boolean) : src;
  }

  /* The first line at or above an energy. */
  function firstAt(e, x) {
    let lo = 0, hi = e.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (e[mid] < x) lo = mid + 1; else hi = mid; }
    return lo;
  }

  /* Numbers without their uncertainty, as it is written after them: 661.66(2), 661.66 (2), 661.66 ± 0.02, 661.66 +- 0.02. */
  const bare = (text) => text.replace(/(\d[.,]?)[ \t]*(?:\(\d+\)|(?:\u00B1|\+\/?-)[ \t]*(?:\d+[.,]?\d*|[.,]\d+))/g, '$1');

  /**
   * What a reader typed, as energies: "661.7", "1173.2 1332.5", "1173,2;
   * 1332,5". Energies are set apart by blanks or semicolons, and a comma is
   * the decimal mark -- unless a point is, when a comma sets energies apart
   * as well ("1173.2,1332.5"). They are in keV, or in what is written after
   * them: "1.17 1.33 MeV" are two in MeV. The first letters of a unit at the
   * end of the text are one on its way, and no fault. An uncertainty after an
   * energy, "661.66(2)" or "661.66 ± 0.02", is left aside.
   *
   * @param {string} text
   * @param {number} [most] - how many are taken
   * @returns {{list: number[], bad: string[], more: boolean}} the energies,
   *   each once, in the order typed, what could not be read as one, and
   *   whether there were more than are taken
   */
  function energies(text, most = MAX_ENERGIES) {
    const list = [], bad = [];
    /* Text, the unit it is in, text, the unit it is in, and last text without one. */
    const parts = bare(String(text || '')).replace(/(\d[.,]?\s*)[km]e?\s*$/i, '$1').split(/([km]ev)/i);
    for (let i = 0; i < parts.length; i += 2) {
      const times = /^m/i.test(parts[i + 1] || '') ? 1000 : 1;
      for (let tok of parts[i].split(/[\s;]+/)) {
        tok = tok.replace(/^,+|,+$/g, '');
        if (!tok) continue;
        for (const p of tok.includes('.') ? tok.split(',') : [tok.replace(',', '.')]) {
          if (!p) continue;
          const v = /^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(p) ? (times === 1 ? +p : +(p * times).toPrecision(12)) : NaN;
          if (!(v > 0) || !Number.isFinite(v)) bad.push(p);
          else if (!list.includes(v)) list.push(v);
        }
      }
    }
    return { list: list.slice(0, most), bad, more: list.length > most };
  }

  /* No nuclide has a mass number above this, so that a number that is higher is no name begun. */
  const MOST_A = 300;
  /**
   * Whether a text from a field that takes names is of energies: numbers
   * with keV or MeV after them, or with decimals, or higher than a mass
   * number goes, or more numbers than one.
   *
   * @returns {{list: number[], kinds: string[]}|null} the energies in keV,
   *   and the kinds of line they may be of, the likelier first: the alpha
   *   particles of nuclides that live a while have from 4 to 9 MeV, where
   *   few gamma rays are
   */
  function typed(text) {
    const m = /^([\d.,;\s]*\d[\d.,;\s]*)([km]ev)?$/i.exec(String(text || '').trim());
    if (!m) return null;
    const { list, bad } = energies(m[1], Infinity);
    if (bad.length || !list.length) return null;
    if (!m[2] && list.length === 1 && !/\d[.,]\d/.test(m[1]) && list[0] <= MOST_A) return null;
    const keV = /^m/i.test(m[2] || '') ? list.map((e) => +(e * 1000).toPrecision(12)) : list;
    return { list: keV, kinds: keV.every((e) => e >= 3500 && e <= 12000) ? ['a', 'g'] : ['g', 'a'] };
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
   *     each, rad the data set that has them, and over, per cent, what its
   *     positrons add up to where that is more than one in every decay
   *   relative: the state gives only relative intensities, and i is one;
   *     shares: relative only to the others from the same level
   *   left: lines not among them: those given only as an upper limit, those
   *     with no intensity, and those of a data set with relative ones
   *   twice: the data sets of a decay that another one tells of as well,
   *     and counts in its place: {from: {z, a, k}, rad, by}
   */
  function spectrum(who, carried, detailOf, kind, set) {
    const spec = KINDS[kind === 'a' ? 'a' : 'g'];
    const members = [{ z: who.z, a: who.a, k: who.k, f: 1, more: false }].concat(carried || []);
    const setsOf = (m) => { if (set) return [set]; const d = detailOf(m.a); return ((d && d.nuc && d.nuc[m.z] && d.nuc[m.z].rad) || []).filter((r) => r.s === m.k && r.mode !== 'SF'); };
    const rowsOf = (r) => r[spec.rows] || [];
    /* Relative intensities will do for a state by itself that has no others. */
    const own = setsOf(members[0]).filter((r) => rowsOf(r).length);
    const relative = kind !== 'a' && members.length === 1 && own.length > 0 && own.every((r) => r.grel);
    const left = { limit: 0, none: 0, relative: 0 }, twice = [];
    const lines = [];
    /* What a row is: a line that counts, or why it does not. */
    const what = (r, x) => {
      const e = P.num(x[spec.e]), i = P.num(x[spec.i]);
      if (!(e > 0) || !Number.isFinite(e)) return null;
      const why = kind !== 'a' && r.grel && !relative ? 'relative' : UPPER.has(String(x[spec.di] || '').toUpperCase()) ? 'limit' : !(i > 0) || !Number.isFinite(i) ? 'none' : '';
      return { x, e, i, why };
    };
    for (const m of members) {
      if (!(m.f > 0)) continue;
      const from = { z: m.z, a: m.a, k: m.k };
      const sets = setsOf(m).map((r) => { const rows = rowsOf(r).map((x) => what(r, x)).filter(Boolean); return { rad: r, decay: r.mode, rows, e: rows.map((x) => x.e), n: rows.filter((x) => !x.why).length }; });
      const seen = new Map();
      once(sets).forEach((c, at) => {
        const s = sets[at], r = s.rad;
        if (c !== s) { twice.push({ from, rad: r, by: c.rad }); return; }
        for (const { x, e, i, why } of s.rows) {
          if (why) { left[why] += 1; continue; }
          const line = `${x[spec.e]}|${x[spec.i]}|${x[spec.di]}`;
          if (seen.has(line) && seen.get(line) !== r) continue;
          seen.set(line, r);
          lines.push({ e, i: i * m.f, from, mode: r.mode, f: m.f, more: !!m.more, row: x, rad: r });
        }
      });
      if (kind !== 'a' && !relative) lines.push(...annihilation(sets.map((s) => s.rad)).map((l) => ({ ...l, i: l.i * m.f, from, f: m.f, more: !!m.more })));
    }
    const group = { ...who, lines };
    const kept = lines.filter((l) => !twiceTold(l, group));
    kept.sort((p, q) => (p.e - q.e) || (q.i - p.i));
    return { lines: kept, relative, shares: relative && own.every((r) => r.grel === 2), left, twice };
  }

  /*
    The photons that the positrons of a state end in, two for each, from its
    data sets: of several of one decay the one that has the most, and no more
    than a positron in every decay, whatever the file's feedings add up to
    (56Cu's to 128 %). None is made where a data set has them as a gamma ray
    of its own, "511" with neither an uncertainty nor a level that it leaves:
    110Sb, 150Tb and 205At.
  */
  function annihilation(sets) {
    const by = new Map();
    for (const r of sets) {
      if ((r.g || []).some((x) => /^511(\.0*)?$/.test(x[0]) && !x[1] && !x[5] && P.num(x[2]) > 0)) return [];
      let sum = 0;
      for (const x of r.ec || []) {
        const i = P.num(x[1] || '');
        if (i > 0 && Number.isFinite(i) && !UPPER.has(String(x[2] || '').toUpperCase())) sum += i;
      }
      if (sum > 0 && !(by.has(r.mode) && by.get(r.mode).sum >= sum)) by.set(r.mode, { rad: r, sum });
    }
    if (!by.size) return [];
    const all = [...by.values()], sum = all.reduce((t, x) => t + x.sum, 0), { rad } = all.reduce((p, q) => (q.sum > p.sum ? q : p));
    return [{ e: ELECTRON, i: 2 * Math.min(sum, 100), mode: rad.mode, made: true, rad, ...(sum > 100.05 ? { over: sum } : {}) }];
  }

  /** What the intensity of a line is said to be, as a sign before it: '≥', '>', '≈' or ''. At the share of a state that is known only as a lower limit, every line is at least so strong. */
  const signOf = (l) => (l.more ? '≥' : l.made ? '' : SIGN[String(l.row[3] || '').trim().toUpperCase()] || '');
  const SIGN = { __proto__: null, AP: '≈', CA: '≈', SY: '≈', GT: '>', GE: '≥' };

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

  return { KINDS, MAX_ENERGIES, collect, once, ready, bare, energies, typed, carriers, twiceTold, find, spectrum, signOf, sorted, ORDERS };
});

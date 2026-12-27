/* ==========================================================================
   ENSDF.HTML: A DECAY AS A SCHEME OF LEVELS

   What a decay data set says, put together as the scheme the Nuclear Data
   Sheets draw: the parent, the levels of the daughter its decays land on,
   the share that goes to each, and the gamma rays between them. No DOM in
   it, so Node runs it too; ensdf-scheme-svg.js draws what comes out.

     modeOf()      the way of decay a data set is of
     decaysOf()    the decay data sets of a state, the largest share first
     othersOf()    those that concern it and are not of it by itself: of two
                   isomers measured together, of a level that is not listed
     fissionOf()   those of its spontaneous fission, one for each fragment
     whose()       what such a data set is of, in words
     placeOf()     the state it stands under first
     energyOf()    the energy there is for a decay
     stateNamed()  the state a data set is of, by its name alone
     scheme()      one of them as levels, feeds and gamma rays
     shown()       which of its gamma rays and levels a drawing takes
     cascade()     the gamma rays that can come with one of them, in one decay

   A gamma ray's record stands under the level the ray leaves and does not
   say where it ends. Its energy does: the level it leaves less the energy
   of the ray and of the nucleus's recoil is the level it ends in, looked
   for among the levels the data set names. Where two of them are near
   enough -- the ground state of 229Th and its isomer at 8 eV, say -- or
   none is, the same gamma ray in the daughter's adopted data says which it
   is, where the evaluators name the level themselves if the energies leave
   a doubt. A ray that nothing settles is counted and not drawn
   (ensdf/tests/test-scheme.js counts them over a whole release).

   One global: KVOT_ENSDF_SCHEME (module.exports under Node). Reads numbers
   with KVOT_ENSDF (ensdf-parse.js) and names nuclides with KVOT_ENSDF_CORE
   (ensdf-core.js), which must load first.
   ========================================================================== */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./ensdf-parse.js') : root.KVOT_ENSDF, node ? require('./ensdf-core.js') : root.KVOT_ENSDF_CORE);
  if (node) module.exports = api;
  else root.KVOT_ENSDF_SCHEME = api;
})(typeof self !== 'undefined' ? self : this, function (P, C) {
  'use strict';

  /* Twice an atomic mass unit, keV: a ray of energy E leaves a nucleus of
     mass A with E² / (TWO_U · A) of recoil. */
  const TWO_U = 2 * 931494.1;
  /* An intensity given as no more than a value is not that value. */
  const UPPER = new Set(['LT', 'LE']);
  const num = (s) => P.num(s === undefined || s === null ? '' : String(s));
  /* How near a level must be to be the one meant: a keV, or 0.15 % of the ray's
     energy, and where none is and nothing else says, what the reader of ENSDF allows
     (finalLevel() in ensdf-parse.js); and to be the same level in another data set,
     1.5 keV or 0.1 % of its own. */
  const nearRay = (e) => Math.max(1, 0.0015 * e);
  const lastRay = (e) => 1 + 0.001 * e;
  const nearLevel = (e) => Math.max(1.5, 0.001 * e);
  /* A level that lives as long as this, s, breaks a cascade: a detector tells what leaves it from what came before. */
  const LATE_S = 1e-6;

  /**
   * A level's energy as the file writes it: "1332.508", or with an offset
   * the evaluators do not know, "108+X", "X+60.58", "X". Levels with the
   * same letter are measured from one another.
   *
   * @returns {{e: number, off: string}|null}
   */
  function levelEnergy(text) {
    const t = String(text === undefined || text === null ? '' : text).trim();
    const v = /^\d*\.?\d*(?:[Ee][+-]?\d+)?$/;
    let m = /^([A-Z])$/.exec(t);
    if (m) return { e: 0, off: m[1] };
    m = /^([^+]+)\+([A-Z])$/.exec(t);
    if (m && v.test(m[1])) return { e: Number(m[1]), off: m[2] };
    m = /^([A-Z])\+(.+)$/.exec(t);
    if (m && v.test(m[2])) return { e: Number(m[2]), off: m[1] };
    return t && v.test(t) && Number.isFinite(Number(t)) ? { e: Number(t), off: '' } : null;
  }

  /**
   * The way of decay a data set is of, by the name the state's branches have
   * for it. Electron capture and positrons to one daughter are one branch,
   * "EC+B+", and share a data set that is called after only one of them:
   * "22NA EC DECAY", though nine in ten of those decays give a positron.
   *
   * @param {Object} rad - the data set, an entry of det.rad
   * @param {Object} [st] - the state it is the decay of, from the summary
   */
  function modeOf(rad, st) {
    if (rad.mode !== 'EC' && rad.mode !== 'B+') return rad.mode;
    const both = (rad.ec || []).some((x) => num(x[1]) > 0)
      || ((st && st.br) || []).some((b) => b[0] === 'EC+B+' && (b[2] || []).some((t) => t[0] === rad.under[0] && t[1] === rad.under[1]));
    return both ? 'EC+B+' : rad.mode;
  }

  /**
   * The decay data sets of a state, as det.rad has them, spontaneous
   * fission apart: that is filed fragment by fragment and lands on no one
   * nuclide's levels.
   *
   * @param {Object} det - the parent's entry in the details of its mass number
   * @param {number} k - which state of it decays
   * @param {Object} [st] - that state, from the summary
   * @returns {Array<{rad: Object, mode: string, pct: number}>} the largest
   *   share first; mode is modeOf()'s, and pct the share of the state's
   *   decays, %, or NaN where the data set gives none
   */
  function decaysOf(det, k, st) {
    return ((det && det.rad) || [])
      .filter((r) => r.s === k && r.mode !== 'SF' && r.under)
      .map((rad) => ({ rad, mode: modeOf(rad, st), pct: num(rad.br) * 100 }))
      .sort((p, q) => (Number.isFinite(q.pct) ? q.pct : -1) - (Number.isFinite(p.pct) ? p.pct : -1));
  }

  /**
   * The decay data sets that concern a state and are not of it by itself:
   * those measured on it and other states of its nuclide together, those of
   * a level that is none of the states listed, which stand under every state
   * of the nuclide, and those of its atoms stripped of electrons, which decay
   * otherwise than whole ones. The reader gives them no state (s is -1) and
   * says in `par` what they are of (ensdf-parse.js, radiationOf()).
   *
   * @returns {Array<{rad: Object, mode: string, pct: number, here: boolean}>}
   *   here: the state is one of those measured, and these come first
   */
  function othersOf(det, k, st) {
    const measured = (r) => r.ion === undefined && r.par.some((p) => p[0] === k);
    return ((det && det.rad) || [])
      .filter((r) => r.s < 0 && r.mode !== 'SF' && (r.ion === undefined ? r.par.some((p) => p[0] === k || p[0] < 0) : r.par[0][0] === k))
      .map((rad) => ({ rad, mode: modeOf(rad, measured(rad) ? st : null), pct: num(rad.br) * 100, here: measured(rad) }))
      .sort((p, q) => q.here - p.here);
  }

  /** The data sets of a state's spontaneous fission, one for each fragment, those measured on it and another nuclide at once among them. */
  function fissionOf(det, k) {
    return ((det && det.rad) || []).filter((r) => r.mode === 'SF' && (r.s === k || (r.s < 0 && r.par.some((p) => p[0] === k && p[6] === undefined))));
  }

  /** The state a data set stands under: its own, or the first of those it was measured on; the ground state for one of a level that is not listed. */
  function placeOf(rad) {
    if (rad.s >= 0) return rad.s;
    const p = rad.par.find((x) => x[0] >= 0 && x[6] === undefined);
    return p ? p[0] : 0;
  }

  /* A spin as the file writes it, "(|>6+)" or "GE 8", with its sign. */
  const spinText = (j) => String(j || '').replace(/\|>|GE\s*/g, '≥').replace(/\|<|LE\s*/g, '≤');

  /* "A", "A and B", "A, B and C". */
  const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

  /**
   * What a data set is of, in words, where that is not simply the state it
   * stands under by the state's own energy.
   *
   * @param {Object} rad - the data set, an entry of det.rad
   * @param {{z: number, a: number, k: number}} who - the state it stands under
   * @param {function(number, number): Object} nucOf - a nuclide of the summary, by Z and A
   * @returns {{text: string, name: string, full: string, tag: string, spin: string, level: string, life: string}|null}
   *   null where there is nothing to say. text: a sentence that says it;
   *   full: what decays, with its level ("²⁰⁶Pb at 4027.3 keV"). For a data
   *   set that is not of one listed state by itself also, for the head of a
   *   drawing, the name alone ("¹⁰⁸In + ¹⁰⁸ᵐIn") and the spin, energy and
   *   half-life the data set gives it; and tag: what sets it apart from the
   *   state it stands under, for a button ("with ¹⁰⁸ᵐIn", "from 4027.3 keV")
   */
  function whose(rad, who, nucOf) {
    if (!rad.par) return null;
    const all = rad.par.map(([k, e, de, j, t, dt, z = who.z, a = who.a]) => {
      const at = C.valueParts(C.energyText(e), de), nuc = nucOf(z, a);
      const level = e ? `${at.q ? `${at.q} ` : ''}${at.value} keV` : '';
      return { z, a, k, level, j, spin: spinText(j), life: t ? C.halfLifeText({ t, dt }) : '', name: C.plainName(z, a, Math.max(0, k), nuc) };
    });
    const [p] = all;
    const about = (q, life) => [q.level, q.spin, q.life && `${life}${q.life}`].filter(Boolean).join(', ');
    if (rad.s >= 0) {
      const st = (nucOf(p.z, p.a) || { s: [] }).s[p.k], spin = P.sameSpin(p.j, st && st.j);
      return { text: `The data set has ${p.name} at ${about(p, '')}: it is matched by its ${spin ? 'spin and ' : ''}half-life, not by its energy${spin === false ? ' or spin' : ''}.`, full: `${p.name}, at ${p.level} in the data set` };
    }
    if (rad.ion !== undefined) {
      const name = `${p.name}${rad.ion ? C.sup(rad.ion) : ''}⁺`;
      return { text: `This is the decay of ${name}, atoms stripped of ${rad.ion || 'their'} electrons, with a half-life of ${p.life}.${rad.qp ? ' The Q-value is that of the whole atom.' : ''}`, name, full: name, tag: `of ${name}`, spin: p.spin, level: '', life: p.life };
    }
    if (all.length === 1) {
      return {
        text: `This is the decay of a level of ${p.name} at ${about(p, 'T½ ')}, which matches none of the states listed here.`,
        name: p.name, full: `${p.name} at ${p.level}`, tag: `from ${p.level}`, spin: p.spin, level: p.level, life: p.life,
      };
    }
    /* Several together: the listed ones first, and of those the lightest. */
    const order = all.slice().sort((q, r) => (q.k < 0) - (r.k < 0) || (q.a - r.a) || (q.z - r.z) || (q.k - r.k));
    const word = (q) => (q.k < 0 ? `a level at ${q.level}` : q.name);
    const rest = order.filter((q) => q.z !== who.z || q.a !== who.a || q.k !== who.k);
    const name = order.map((q) => (q.k < 0 ? `${q.name} (${q.level})` : q.name)).join(' + ');
    return {
      text: `Measured on ${listed(order.map(word))} together: what each of them gives off is not told apart.`,
      name, full: name, tag: rest.length < order.length ? `with ${listed(rest.map(word))}` : `of ${listed(order.map(word))}`,
      spin: '', level: '', life: order.map((q) => q.life).filter(Boolean).join(' + '),
    };
  }

  /** The tag of whose() as a part of a file's name: "-with-108mIn". */
  const tagForFile = (who) => `-${C.asciiText(who.tag).replace(/[^A-Za-z0-9.+]+/g, '-')}`;

  /**
   * The energy there is for the decay a data set is of, keV: its Q-value and
   * the energy of the level that decays. NaN where that is not one energy --
   * several states together -- or not known, or not the Q-value's, which is
   * that of a whole atom.
   *
   * @param {Object} rad - the data set
   * @param {number} k - the state it stands under
   * @param {Object} [st] - that state, from the summary
   */
  function energyOf(rad, k, st) {
    const q = num(rad.qp);
    if (rad.s >= 0) return q + (k > 0 ? num(st && st.e) : 0);
    if (rad.ion !== undefined || rad.par.length > 1) return NaN;
    const l = levelEnergy(rad.par[0][1]);
    return l && !l.off ? q + l.e : NaN;
  }

  /**
   * The state of its nuclide a decay data set is of, by its name alone, for
   * one that has no entry in det.rad to say it, since it lists no radiation.
   * Many are named with the half-life of what decays, "26F B-N DECAY (2.2 MS)" or
   * "125IN IT DECAY:5.0 MS": that is the state whose own is nearest, if it is
   * near. An isomeric transition named without one is taken to leave the
   * longest-lived isomer. Of the data sets that have their entry, 99 in a
   * hundred are so given the state it says (ensdf/tests/test-scheme.js).
   *
   * @param {Array} states - the nuclide's states, from the summary
   * @param {string} dsid - the data set's name
   * @returns {number} the state's number; 0, the ground state, where the name
   *   does not tell
   */
  function stateNamed(states, dsid) {
    const named = /[(:]\s*(?:LT |AP )?([^()]*)/.exec(dsid);
    const t = named ? P.halfLife(named[1]).s : null;
    const life = (i) => states[i].ts || 0;
    let k = 0;
    if (t > 0) {
      let off = Math.log(1.5);
      states.forEach((st, i) => {
        const d = life(i) ? Math.abs(Math.log(life(i) / t)) : Infinity;
        if (d < off) { k = i; off = d; }
      });
    } else if (/^\S+ IT DECAY/.test(dsid)) {
      for (let i = 1; i < states.length; i++) if (!k || life(i) > life(k)) k = i;
    }
    return k;
  }

  /* The nearest of `list` to an energy among those with the same offset: {i, d}. */
  function nearest(list, e, off, below = Infinity) {
    let best = null;
    list.forEach((l, i) => {
      if (l.off !== off || !(l.e < below)) return;
      const d = Math.abs(l.e - e);
      if (!best || d < best.d) best = { i, d };
    });
    return best;
  }

  /**
   * One decay data set as a scheme.
   *
   * @param {Object} rad - the data set, an entry of det.rad (ensdf-parse.js radiationOf())
   * @param {Object} [daughter] - the daughter's entry in the details of its
   *   mass number, for the spins and half-lives of the levels and for the
   *   gamma rays whose energy does not settle where they end
   * @returns {{levels: Array, rays: Array, feeds: Array, loose: Array, lost: number, start: number, relative: boolean, shares: boolean}}
   *   levels, lowest first: {text, e, off, j, t, dt, k, feeds, out, in}, k the
   *     number of the state it is among the daughter's states, or -1; feeds,
   *     out and in are places in the lists below; and late, whether it lives
   *     so long that what leaves it does not come with what led to it
   *   rays: {row, e, i, cc, from, to}, row the data set's own, i % of the
   *     parent's decays (or relative), NaN where it gives none, `upper` where
   *     it is only a limit; cc the adopted conversion coefficient, NaN where
   *     there is none
   *   feeds: {kind, row, to, i}, kind 'b' β⁻, 'ec' ε and β⁺, 'a' α, 'p' a particle
   *   loose: rows of gamma rays the data set does not place at a level
   *   lost: how many it places whose final level nothing settles
   *   start: the level an isomeric transition leaves, a place in levels; -1
   *     for any other decay, or where nothing says which it is
   *   relative: its rays' intensities are not per 100 decays; shares: and
   *     tell only how the rays from one and the same level compare
   */
  function scheme(rad, daughter) {
    const A = rad.under[1];
    const levels = [];
    const at = new Map();
    /* The level a text names, put in once: "0" and "0.0" are one level. */
    const level = (text) => {
      const p = levelEnergy(text);
      if (!p) return null;
      const key = `${p.e}|${p.off}`;
      if (!at.has(key)) {
        const l = { text: String(text).trim(), e: p.e, off: p.off, j: '', t: '', dt: '', k: -1, feeds: [], out: [], in: [] };
        at.set(key, l);
        levels.push(l);
      }
      return at.get(key);
    };
    const feeds = [];
    const feed = (kind, row, to, value) => {
      const l = level(to);
      if (!l) return;
      feeds.push({ kind, row, level: l, i: value });
    };
    for (const x of rad.b || []) feed('b', x, x[5], num(x[3]));
    for (const x of rad.ec || []) {
      const plus = num(x[1]), capture = num(x[3]);
      feed('ec', x, x[6], Number.isFinite(plus) || Number.isFinite(capture) ? (plus || 0) + (capture || 0) : NaN);
    }
    for (const x of rad.al || []) feed('a', x, x[4], num(x[2]));
    for (const x of rad.p || []) feed('p', x, x[5], num(x[3]));
    const placed = [], loose = [];
    for (const x of rad.g || []) {
      const from = level(x[5]);
      if (from) placed.push({ row: x, from }); else loose.push(x);
    }
    /* Where the decays end, whether the data set says so or not. */
    if (placed.length || !levels.length) level('0.0');

    const known = ((daughter && daughter.lv) || []).map((lv, i) => ({ ...(levelEnergy(lv[0]) || { e: NaN, off: '?' }), lv, i }));
    const gammas = new Map();
    for (const g of (daughter && daughter.gm) || []) {
      if (!gammas.has(g[0])) gammas.set(g[0], []);
      gammas.get(g[0]).push(g);
    }
    const named = levels.slice();
    const adoptedOf = (l) => { const n = nearest(known, l.e, l.off); return n && n.d <= nearLevel(l.e) ? known[n.i] : null; };

    /* The level a ray ends in: the one its energy leads to; of two it may lead to, or of none, the one the adopted data have for it. */
    const endOf = (from, e) => {
      const at = from.e - e - (e * e) / (TWO_U * A);
      const near = named.filter((l) => l.off === from.off && l.e < from.e && Math.abs(l.e - at) <= nearRay(e));
      if (near.length === 1) return near[0];
      const own = adoptedOf(from);
      let best = null;
      for (const g of (own && gammas.get(own.i)) || []) {
        const d = Math.abs(num(g[1]) - e);
        if (d <= nearRay(e) && known[g[10]] && g[10] !== '' && (!best || d < best.d)) best = { d, to: known[g[10]] };
      }
      const to = best && best.to.e < from.e ? best.to : null;
      if (near.length) {
        const n = to && nearest(near, to.e, to.off);
        return near[n && n.d <= nearLevel(to.e) ? n.i : nearest(near, at, from.off).i];
      }
      const n = to ? nearest(named, to.e, to.off, from.e) : nearest(named, at, from.off, from.e);
      if (n && n.d <= (to ? nearLevel(to.e) : lastRay(e))) return named[n.i];
      return to ? level(to.lv[0]) : null;
    };

    /* The conversion coefficient the adopted data have for a ray of a level: how many of its transitions give an electron for each that gives the ray. */
    const ccOf = (from, e) => {
      const own = adoptedOf(from);
      let best = null;
      for (const g of (own && gammas.get(own.i)) || []) {
        const d = Math.abs(num(g[1]) - e);
        if (d <= nearRay(e) && (!best || d < best.d)) best = { d, cc: num(g[8]) };
      }
      return best ? best.cc : NaN;
    };

    const rays = [];
    let lost = 0;
    for (const { row, from } of placed) {
      const e = num(row[0]);
      const to = Number.isFinite(e) ? endOf(from, e) : null;
      if (!to) { lost += 1; continue; }
      const upper = UPPER.has(String(row[3] || '').toUpperCase());
      rays.push({ row, e, i: num(row[2]), upper, cc: ccOf(from, e), a: from, b: to });
    }

    levels.sort((p, q) => (p.e - q.e) || (p.off < q.off ? -1 : p.off > q.off ? 1 : 0));
    levels.forEach((l, i) => { l.at = i; });
    const describe = (l, lv) => {
      l.j = lv[2] || '';
      l.t = lv[3] || '';
      l.dt = lv[4] || '';
      if (lv[8] !== undefined && lv[8] !== '' && lv[8] >= 0) l.k = lv[8];
    };
    for (const l of levels) { const own = adoptedOf(l); if (own) describe(l, own.lv); }

    /* The level an isomeric transition leaves: the one at the energy the data
       set gives what decays, where it is told, or the state itself. The data
       set may have the state some keV off the adopted energy, and another
       adopted level may be nearer -- 179Hf has one of 7/2+ a tenth of a keV
       above its isomer of 25 days, which is 25/2- -- and then it is the level
       the state's own gamma rays leave. */
    const startOf = () => {
      if (rad.mode !== 'IT') return -1;
      const p = rad.par && rad.par.length === 1 ? rad.par[0] : [], told = levelEnergy(p[1]);
      const n = told && nearest(levels, told.e, told.off);
      const own = rad.s >= 0 ? known.find((x) => x.lv[8] === rad.s) : null;
      const its = ((own && gammas.get(own.i)) || []).map((g) => num(g[1]));
      const l = (n && n.d <= nearLevel(told.e) && levels[n.i]) || (rad.s >= 0 && levels.find((x) => x.k === rad.s))
        || (own && levels.find((x) => x.off === own.off && Math.abs(x.e - own.e) <= 5 && rays.some((r) => r.a === x && its.some((e) => Math.abs(e - r.e) <= 0.6))));
      if (!l) return -1;
      if (own) describe(l, own.lv);
      else if (!l.j && !l.t) Object.assign(l, { j: p[3] || '', t: p[4] || '', dt: p[5] || '' });
      return l.at;
    };
    const out = {
      levels, loose, lost, start: startOf(), relative: !!rad.grel, shares: rad.grel === 2,
      rays: rays.map((r, i) => { r.a.out.push(i); r.b.in.push(i); return { row: r.row, e: r.e, i: r.i, upper: r.upper, cc: r.cc, from: r.a.at, to: r.b.at }; }),
      feeds: feeds.map((f, i) => { f.level.feeds.push(i); return { kind: f.kind, row: f.row, i: f.i, to: f.level.at }; }),
    };
    for (const l of levels) {
      const s = l.t ? P.halfLife(l.t).s : null;
      l.late = s ? s >= LATE_S : l.k > 0;
    }
    return out;
  }

  /* The least intensities a drawing's rays are cut at when it is to have few enough of them, %. */
  const STEPS = [0];
  for (let d = -4; d <= 5; d++) for (const m of [1, 2, 5]) STEPS.push(+`${m}e${d}`);
  /* So few rays are all drawn, however weak. */
  const FEW = 10;

  /**
   * The gamma rays and levels a drawing takes.
   *
   * With `min` a number: every ray at least that intense. With none: all of
   * a few; of more, those of at least a thousandth of the strongest, or as
   * many of the strongest as `most` leaves room for, cut at a round intensity
   * so that what is shown can be said in a line. Either way every level that
   * a decay or a ray comes to has a way down: the strongest ray leaving it is
   * shown even where it is weaker, or its intensity not given, unless the
   * level is a state that lives (an isomer, or the ground state). The rays
   * from the level an isomeric transition leaves are shown whatever their
   * intensity.
   *
   * Where the intensities do not tell which rays are the strongest -- they
   * are relative to the others from the same level, or too many are alike --
   * it is the lowest levels with all their rays instead, as many as there is
   * room for.
   *
   * @param {Object} s - scheme()
   * @param {{min?: number|null, most?: number}} [opt]
   * @returns {{min: number, rays: number[], levels: number[], low: boolean}}
   *   low: the lowest levels were taken, and not the strongest rays
   */
  function shown(s, opt = {}) {
    if (Number.isFinite(opt.min)) return pick(s, opt.min);
    const most = opt.most || 28;
    const all = pick(s, 0);
    const fits = (got, n) => got.rays.length <= n && got.levels.length <= most;
    if (fits(all, s.shares ? most : Math.min(FEW, most))) return all;
    const strongest = Math.max(0, ...s.rays.map((r) => (r.i > 0 ? r.i : 0)));
    if (!s.shares) {
      for (const min of STEPS) {
        if (min < 1e-3 * strongest || (min && min > strongest)) continue;
        const got = pick(s, min);
        if (fits(got, most)) return got;
      }
    }
    return lowest(s, most);
  }

  /* From the ground state up, every level with all the rays that leave it, until there is no more room; and the way down from the level the decay starts from. */
  function lowest(s, most) {
    const { rays, levels } = pick(s, Infinity);
    const took = new Set(rays), at = new Set(levels).add(0);
    for (const [i, l] of s.levels.entries()) {
      const more = l.out.filter((r) => !took.has(r));
      if (took.size + more.length > most || at.size >= most) break;
      if (more.length || l.feeds.length) at.add(i);
      for (const r of more) { took.add(r); at.add(s.rays[r].to); }
    }
    const up = (p, q) => p - q;
    return { min: 0, rays: [...took].sort(up), levels: [...at].sort(up), low: true };
  }

  function pick(s, min) {
    const rays = new Set(), levels = new Set();
    const strong = (v) => (min > 0 ? v >= min : true);
    s.rays.forEach((r, i) => { if (strong(r.i) || r.from === s.start) rays.add(i); });
    s.feeds.forEach((f) => { if (strong(f.i)) levels.add(f.to); });
    if (s.start >= 0) levels.add(s.start);
    for (const i of rays) { levels.add(s.rays[i].from); levels.add(s.rays[i].to); }
    /* A way down from each. */
    const todo = [...levels];
    while (todo.length) {
      const at = todo.pop();
      const l = s.levels[at];
      if ((l.k >= 0 && at !== s.start) || !l.out.length || l.out.some((i) => rays.has(i))) continue;
      const best = l.out.reduce((p, q) => ((s.rays[q].i || -1) > (s.rays[p].i || -1) ? q : p));
      rays.add(best);
      const to = s.rays[best].to;
      if (!levels.has(to)) { levels.add(to); todo.push(to); }
    }
    /* A level with nothing but a feed too weak to show is not drawn; a scheme with nothing at all has its lowest. */
    if (!levels.size && s.levels.length) levels.add(0);
    const up = (p, q) => p - q;
    return { min, rays: [...rays].sort(up), levels: [...levels].sort(up), low: false };
  }

  /**
   * The gamma rays that can be given off in the same decay as one of them:
   * those that lead to the level it leaves, and those that lead on from the
   * level it ends in. A level that lives a microsecond or more breaks the
   * cascade: what leaves it comes later.
   *
   * @param {Object} s - scheme()
   * @param {number} i - a place in s.rays
   * @returns {{before: Set<number>, after: Set<number>}}
   */
  function cascade(s, i) {
    const walk = (start, rays, end) => {
      const out = new Set(), seen = new Set(), todo = [start];
      while (todo.length) {
        const at = todo.pop();
        if (seen.has(at) || s.levels[at].late) continue;
        seen.add(at);
        for (const j of s.levels[at][rays]) { out.add(j); todo.push(s.rays[j][end]); }
      }
      return out;
    };
    return { before: walk(s.rays[i].from, 'in', 'from'), after: walk(s.rays[i].to, 'out', 'to') };
  }

  /**
   * Where each gamma ray of a data set ends: the level's energy as the file
   * writes it, in the order of rad.g, '' where it is not placed or not settled.
   */
  function finals(rad, daughter) {
    const s = scheme(rad, daughter);
    const by = new Map(s.rays.map((r) => [r.row, s.levels[r.to].text]));
    return (rad.g || []).map((row) => by.get(row) || '');
  }

  return { STEPS, levelEnergy, modeOf, decaysOf, othersOf, fissionOf, placeOf, whose, tagForFile, energyOf, stateNamed, scheme, shown, cascade, finals };
});

/* ==========================================================================
   ENSDF.HTML: A DECAY AS A SCHEME OF LEVELS

   What a decay data set says, put together as the scheme the Nuclear Data
   Sheets draw: the parent, the levels of the daughter its decays land on,
   the share that goes to each, and the gamma rays between them. No DOM in
   it, so Node runs it too; ensdf-scheme-svg.js draws what comes out.

     modeOf()      the way of decay a data set is of
     decaysOf()    the decay data sets of a state, the largest share first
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
   with KVOT_ENSDF (ensdf-parse.js), which must load first.
   ========================================================================== */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./ensdf-parse.js') : root.KVOT_ENSDF);
  if (node) module.exports = api;
  else root.KVOT_ENSDF_SCHEME = api;
})(typeof self !== 'undefined' ? self : this, function (P) {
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
   * The state of its nuclide a decay data set is of, by its name alone, for
   * one that has no entry in det.rad to say it: a data set that lists no
   * radiation, or is not of one of the nuclide's states by itself. Many are
   * named with the half-life of what decays, "26F B-N DECAY (2.2 MS)" or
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
   * @returns {{levels: Array, rays: Array, feeds: Array, loose: Array, lost: number, relative: boolean}}
   *   levels, lowest first: {text, e, off, j, t, dt, k, feeds, out, in}, k the
   *     number of the state it is among the daughter's states, or -1; feeds,
   *     out and in are places in the lists below
   *   rays: {row, e, i, from, to}, row the data set's own, i % of the parent's
   *     decays (or relative), NaN where it gives none, `upper` where it is
   *     only a limit
   *   feeds: {kind, row, to, i}, kind 'b' β⁻, 'ec' ε and β⁺, 'a' α, 'p' a particle
   *   loose: rows of gamma rays the data set does not place at a level
   *   lost: how many it places whose final level nothing settles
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

    const rays = [];
    let lost = 0;
    for (const { row, from } of placed) {
      const e = num(row[0]);
      const to = Number.isFinite(e) ? endOf(from, e) : null;
      if (!to) { lost += 1; continue; }
      const upper = UPPER.has(String(row[3] || '').toUpperCase());
      rays.push({ row, e, i: num(row[2]), upper, a: from, b: to });
    }

    levels.sort((p, q) => (p.e - q.e) || (p.off < q.off ? -1 : p.off > q.off ? 1 : 0));
    levels.forEach((l, i) => { l.at = i; });
    for (const l of levels) {
      const own = adoptedOf(l);
      if (!own) continue;
      const lv = own.lv;
      l.j = lv[2] || '';
      l.t = lv[3] || '';
      l.dt = lv[4] || '';
      if (lv[8] !== undefined && lv[8] !== '' && lv[8] >= 0) l.k = lv[8];
    }
    const out = {
      levels, loose, lost, relative: !!rad.grel,
      rays: rays.map((r, i) => { r.a.out.push(i); r.b.in.push(i); return { row: r.row, e: r.e, i: r.i, upper: r.upper, from: r.a.at, to: r.b.at }; }),
      feeds: feeds.map((f, i) => { f.level.feeds.push(i); return { kind: f.kind, row: f.row, i: f.i, to: f.level.at }; }),
    };
    return out;
  }

  /* The least intensities a drawing's rays are cut at when it is to have few enough of them, %. */
  const STEPS = [0];
  for (let d = -4; d <= 1; d++) for (const m of [1, 2, 5]) STEPS.push(+`${m}e${d}`);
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
   * level is a state that lives (an isomer, or the ground state).
   *
   * @param {Object} s - scheme()
   * @param {{min?: number|null, most?: number, top?: number}} [opt] - top: the
   *   level the decay starts from, for an isomer's own transition, whose rays
   *   are shown whatever their intensity
   * @returns {{min: number, rays: number[], levels: number[]}}
   */
  function shown(s, opt = {}) {
    if (Number.isFinite(opt.min)) return pick(s, opt.min, opt.top);
    const most = opt.most || 28;
    const all = pick(s, 0, opt.top);
    if (all.rays.length <= Math.min(FEW, most) && all.levels.length <= most) return all;
    const least = 1e-3 * Math.max(0, ...s.rays.map((r) => (r.i > 0 ? r.i : 0)));
    let got = all;
    for (const min of STEPS) {
      if (min < least) continue;
      got = pick(s, min, opt.top);
      if (got.rays.length <= most && got.levels.length <= most) break;
    }
    return got;
  }

  function pick(s, min, top) {
    const rays = new Set(), levels = new Set();
    const strong = (v) => (min > 0 ? v >= min : true);
    s.rays.forEach((r, i) => { if (strong(r.i) || r.from === top) rays.add(i); });
    s.feeds.forEach((f) => { if (strong(f.i)) levels.add(f.to); });
    if (top !== undefined && top >= 0) levels.add(top);
    for (const i of rays) { levels.add(s.rays[i].from); levels.add(s.rays[i].to); }
    /* A way down from each. */
    const todo = [...levels];
    while (todo.length) {
      const at = todo.pop();
      const l = s.levels[at];
      if ((l.k >= 0 && at !== top) || !l.out.length || l.out.some((i) => rays.has(i))) continue;
      const best = l.out.reduce((p, q) => ((s.rays[q].i || -1) > (s.rays[p].i || -1) ? q : p));
      rays.add(best);
      const to = s.rays[best].to;
      if (!levels.has(to)) { levels.add(to); todo.push(to); }
    }
    /* A level with nothing but a feed too weak to show is not drawn; a scheme with nothing at all has its lowest. */
    if (!levels.size && s.levels.length) levels.add(0);
    const up = (p, q) => p - q;
    return { min, rays: [...rays].sort(up), levels: [...levels].sort(up) };
  }

  /**
   * The gamma rays that can be given off in the same decay as one of them:
   * those that lead to the level it leaves, and those that lead on from the
   * level it ends in. A state that lives breaks the cascade: what leaves it
   * comes later.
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
        if (seen.has(at) || s.levels[at].k > 0) continue;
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

  return { STEPS, levelEnergy, modeOf, decaysOf, stateNamed, scheme, shown, cascade, finals };
});

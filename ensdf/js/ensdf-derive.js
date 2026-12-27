/* ==========================================================================
   ENSDF.HTML: WHAT FOLLOWS FROM THE VALUES OF A DATABASE

   A nuclide's adopted data set has its Q-values and its separation energies;
   others that a reader asks for are sums and differences of its neighbours',
   and some of the file's own are misprinted, which its neighbours show. And a
   half-life, a share and an energy together say how much heat a gram gives,
   how long a decay mode would take by itself, and how much of the energy is
   fission's, which is not among the energies here. No DOM in it, so Node
   runs it too.

     doubtful()   the Q-values and separation energies that cannot be right,
                  as the values of the neighbouring nuclides show
     derived()    Q(EC), S(2n), S(2p), Q(2 beta-) and Q(beta- n) of a nuclide
     attach()     both, given to every nuclide of a database, for the
                  colours of the chart (ensdf-core.js's COLOUR_MODES)
     activity()   the decays a second in a gram of a state
     heat()       the power of a gram and of a TBq of it
     partial()    the half-life that a decay mode has by itself
     fission()    the share of the decays that are fissions, where the energy
                  that is left out matters
     notAll()     whether more energy is given off than is counted

   What is worked out from a limit is a limit too, and has its sign.

   One global: KVOT_ENSDF_DERIVE (module.exports under Node). Reads numbers
   with KVOT_ENSDF (ensdf-parse.js) and takes names and constants from
   KVOT_ENSDF_CORE (ensdf-core.js), which must load first.
   ========================================================================== */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./ensdf-parse.js') : root.KVOT_ENSDF, node ? require('./ensdf-core.js') : root.KVOT_ENSDF_CORE);
  if (node) module.exports = api;
  else root.KVOT_ENSDF_DERIVE = api;
})(typeof self !== 'undefined' ? self : this, function (P, C) {
  'use strict';

  /* A nuclide's q: [Q(b-), unc, S(n), unc, S(p), unc, Q(a), unc, mass evaluation]. The four values by their place there. */
  const FIELDS = ['qb', 'sn', 'sp', 'qa'];
  const [QB, SN, SP, QA] = [0, 1, 2, 3];
  /* The neutron's own Q(beta-), keV: from the file itself, or this. */
  const NEUTRON = 782.347;

  /* Every value of a database as numbers, kept for it: v the values, u their uncertainties, 0 for one that has none,
     and est where the value is one from systematics or calculated. Those of the nuclides that the chart leaves out are
     among them, for they tell of their neighbours' too; out has which they are, and nothing is worked out from theirs. */
  const TABLES = new WeakMap();
  function tableOf(idx) {
    let t = TABLES.get(idx);
    if (t) return t;
    const list = idx.list, n = list.length;
    t = { list, at: new Map(), v: new Float64Array(4 * n).fill(NaN), u: new Float64Array(4 * n), est: new Uint8Array(4 * n), out: list.map((x) => !!x.hidden), off: new Map() };
    list.forEach((x, i) => {
      t.at.set(x.z * 1000 + x.a, i);
      if (!x.q) return;
      for (let f = 0; f < 4; f++) {
        const text = x.q[2 * f];
        if (text === undefined || text === null || text === '') continue;
        const v = P.num(text);
        if (!Number.isFinite(v)) continue;
        const unc = P.uncertainty(text, x.q[2 * f + 1]);
        t.v[4 * i + f] = v;
        if (unc && unc.abs > 0) t.u[4 * i + f] = unc.abs;
        else t.est[4 * i + f] = /^(SY|CA)$/i.test(String(x.q[2 * f + 1] || '').trim()) ? 1 : 0;
      }
    });
    TABLES.set(idx, t);
    single(t);
    together(t);
    falling(t);
    return t;
  }

  /* A microsecond: far longer than a nucleon that is not bound stays. */
  const BOUND_S = 1e-6;
  /* What a proton can be unbound by and still be held that long, keV: by the Coulomb barrier. Nothing holds a neutron. */
  const HELD = -2500;
  /* A separation energy that a nuclide which lives as long as it does cannot have. */
  function single(t) {
    t.list.forEach((x, i) => {
      const g = x.s && x.s[0];
      if (!g || !(g.st || g.ts > BOUND_S)) return;
      if (t.v[4 * i + SN] < 0) t.off.set(4 * i + SN, { why: 'unbound' });
      if (t.v[4 * i + SP] < HELD) t.off.set(4 * i + SP, { why: 'unbound' });
    });
  }

  /*
    The values of neighbours are tied to each other: each is a difference of
    masses, and round a closed way over the chart the differences add up to
    nothing. For each nuclide, six such ways:

      Q(b-)(Z,A) + S(n)(Z,A) - S(p)(Z+1,A) = the neutron's Q(b-)
      S(n)(Z,A) + S(p)(Z,A-1) = S(p)(Z,A) + S(n)(Z-1,A-1)
      Q(b-)(Z,A) - Q(b-)(Z,A-1) = S(n)(Z+1,A) - S(n)(Z,A)
      Q(b-)(Z,A) - Q(b-)(Z-1,A-1) = S(p)(Z+1,A) - S(p)(Z,A)
      Q(a)(Z,A) - Q(a)(Z,A-1) = S(n)(Z-2,A-4) - S(n)(Z,A)
      Q(a)(Z,A) - Q(a)(Z-1,A-1) = S(p)(Z-2,A-4) - S(p)(Z,A)

    One that does not close has a wrong value in it, and the value that is in
    most of those, and in few that do close, is the one: 173Ir's S(n) of
    1.0960 keV is in seven, and all of them close with 10960. It is set
    aside, and what is left is gone through again.

    A seventh way would tie the Q(a) of two isobars to the Q(b-) of theirs.
    It is not gone, for values along an alpha chain that are wrong together,
    from one calculation, close it among themselves: those of 294Lv, 290Fl and
    286Cn.

    The first way stays within one mass number, which one evaluator has done
    from one mass evaluation: it closes to 12 keV in nine of ten. The others go
    from one mass number to the next, which may be years apart, and close to
    130 keV in nine of ten. So the first may be off by 100 keV and the others by
    1000; and by 2500 with a value from systematics in them, which a later
    mass evaluation may have moved a long way.
  */
  const NEAR = 100, FAR = 1000, FARTHEST = 2500;
  function together(t) {
    const { v, u, est, at } = t;
    const ways = [], of = new Map();
    const neutron = at.has(1) && v[4 * at.get(1) + QB] > 0 ? v[4 * at.get(1) + QB] : NEUTRON;
    const add = (sum, lim, terms) => {
      let s = sum, sq = 0, rough = false;
      for (const [sign, k] of terms) {
        if (k < 0 || Number.isNaN(v[k]) || t.off.has(k)) return;
        s += sign * v[k];
        sq += u[k] * u[k];
        if (est[k]) rough = true;
      }
      const way = { terms, s, bad: Math.abs(s) > (rough ? FARTHEST : lim) && Math.abs(s) > 5 * Math.sqrt(sq), on: true };
      ways.push(way);
      for (const [, k] of terms) { const l = of.get(k); if (l) l.push(way); else of.set(k, [way]); }
    };
    const key = (z, a, f) => { const i = at.get(z * 1000 + a); return i === undefined ? -1 : 4 * i + f; };
    for (const { z, a } of t.list) {
      add(-neutron, NEAR, [[1, key(z, a, QB)], [1, key(z, a, SN)], [-1, key(z + 1, a, SP)]]);
      add(0, FAR, [[1, key(z, a, SN)], [1, key(z, a - 1, SP)], [-1, key(z, a, SP)], [-1, key(z - 1, a - 1, SN)]]);
      add(0, FAR, [[1, key(z, a, QB)], [-1, key(z, a - 1, QB)], [-1, key(z + 1, a, SN)], [1, key(z, a, SN)]]);
      add(0, FAR, [[1, key(z, a, QB)], [-1, key(z - 1, a - 1, QB)], [-1, key(z + 1, a, SP)], [1, key(z, a, SP)]]);
      add(0, FAR, [[1, key(z, a, QA)], [-1, key(z, a - 1, QA)], [-1, key(z - 2, a - 4, SN)], [1, key(z, a, SN)]]);
      add(0, FAR, [[1, key(z, a, QA)], [-1, key(z - 1, a - 1, QA)], [-1, key(z - 2, a - 4, SP)], [1, key(z, a, SP)]]);
    }
    const suspects = [...of].filter(([, l]) => l.some((w) => w.bad)).map(([k]) => k);
    for (;;) {
      let worst = -1, most = 0;
      for (const k of suspects) {
        if (t.off.has(k)) continue;
        let bad = 0, good = 0;
        for (const w of of.get(k)) if (w.on) { if (w.bad) bad++; else good++; }
        /* In two at the least, and in more than twice as many as close. */
        if (bad < 2 || bad <= 2 * good) continue;
        if (bad - good > most) { most = bad - good; worst = k; }
      }
      if (worst < 0) break;
      /* What each way would have it be: told where they agree. */
      const says = of.get(worst).filter((w) => w.on).map((w) => v[worst] - w.terms.find(([, k]) => k === worst)[0] * w.s).sort((p, q) => p - q);
      const mid = says[(says.length - 1) >> 1];
      const alike = says.filter((x) => Math.abs(x - mid) < 300);
      t.off.set(worst, { why: 'neighbours', about: alike.length >= 2 && alike.length > says.length / 2 ? mid : null });
      for (const w of of.get(worst)) w.on = false;
    }
  }

  /*
    At the edge of what is known no way closes round a value. But isobars lie
    across a valley, and from each to the next with a proton more Q(b-) is
    less: by 1.5 MeV as a rule, and with an even mass number so from one to
    the next but one, for a pair of protons is worth much there. It never
    rises. 149Lu's is given as 12170 keV, where that of 149Tm is -10610: what
    stands there is the energy of its electron capture.
  */
  const RISE = 2500;
  function falling(t) {
    const rows = new Map();
    t.list.forEach(({ z, a }, i) => {
      const k = 4 * i + QB, row = 2 * a + (a % 2 ? 0 : z % 2);
      if (!Number.isNaN(t.v[k]) && !t.off.has(k)) (rows.get(row) || rows.set(row, []).get(row)).push({ z, k });
    });
    const clash = (p, q) => (t.v[p.k] - t.v[q.k]) * Math.sign(p.z - q.z) > RISE;
    for (let row of rows.values()) {
      for (;;) {
        const against = (p) => row.filter((q) => clash(p, q)).length;
        const worst = row.reduce((w, p) => (against(p) > against(w) ? p : w)), most = against(worst);
        /* Of two that stand against each other, with as many against the one as the other, it may be either. */
        if (!most || row.some((p) => clash(p, worst) && against(p) === most)) break;
        t.off.set(worst.k, { why: 'isobars' });
        row = row.filter((p) => p !== worst);
      }
    }
  }

  /**
   * What is wrong with a value of a nuclide, if something is.
   *
   * @param {Object} idx - ensdf-core's index()
   * @param {string} field - 'qb', 'sn', 'sp' or 'qa'; or 'qe', the Q(b-) of
   *   the isobar with a proton less turned round, and what is said of it too
   * @returns {{why: string, about?: number|null}|null} why: 'unbound', a
   *   separation energy that a nuclide which lives this long cannot have;
   *   'neighbours', one that the values of the neighbouring nuclides speak
   *   against, with what they give in its place, keV, where they agree; or
   *   'isobars', a Q(b-) above those of isobars that have fewer protons
   */
  function doubtful(idx, z, a, field) {
    if (field === 'qe') {
      const d = doubtful(idx, z - 1, a, 'qb');
      return d && Number.isFinite(d.about) ? { ...d, about: -d.about } : d;
    }
    const t = tableOf(idx), i = t.at.get(z * 1000 + a);
    return i === undefined ? null : t.off.get(4 * i + FIELDS.indexOf(field)) || null;
  }
  /** How many values of a database are doubtful. */
  const doubts = (idx) => tableOf(idx).off.size;

  /* The derived quantities, each a sum of two values, or one value turned round: [sign, dZ, dA, field] of each term. */
  const DERIVED = {
    qe: [[-1, -1, 0, QB]],
    s2n: [[1, 0, 0, SN], [1, 0, -1, SN]],
    s2p: [[1, 0, 0, SP], [1, -1, -1, SP]],
    q2b: [[1, 0, 0, QB], [1, 1, 0, QB]],
    qbn: [[1, 0, 0, QB], [-1, 1, 0, SN]],
  };

  /**
   * A quantity worked out from the values of a nuclide and its neighbours.
   *
   * @param {string} what - 'qe' Q(EC), 's2n' S(2n), 's2p' S(2p), 'q2b'
   *   Q(2 beta-) or 'qbn' Q(beta- n)
   * @returns {{v: number, u: number, est: boolean, mixed: boolean, of: Array<{sign: number, z: number, a: number, field: string}>}|null}
   *   u: the uncertainties added in quadrature, 0 where one of them is not
   *   given; est: one of the values is from systematics or calculated; mixed:
   *   the values are from two mass evaluations. Null where a value is not
   *   there or is doubtful.
   */
  function derived(idx, z, a, what) {
    const t = tableOf(idx);
    let v = 0, sq = 0, known = true, est = false;
    const refs = new Set(), of = [];
    for (const [sign, dz, da, f] of DERIVED[what]) {
      const i = t.at.get((z + dz) * 1000 + a + da), k = i === undefined ? -1 : 4 * i + f;
      if (k < 0 || t.out[i] || Number.isNaN(t.v[k]) || t.off.has(k)) return null;
      v += sign * t.v[k];
      if (t.u[k] > 0) sq += t.u[k] * t.u[k]; else known = false;
      if (t.est[k]) est = true;
      const ref = String(t.list[i].q[8] || '').toUpperCase();
      if (ref) refs.add(ref);
      of.push({ sign, z: z + dz, a: a + da, field: FIELDS[f] });
    }
    return { v, u: known ? Math.sqrt(sq) : 0, est, mixed: refs.size > 1, of };
  }

  /**
   * A value with its uncertainty as they are written: the uncertainty in two
   * figures while they are under 25 and in one above that, and the value to
   * the same decimal. Without an uncertainty, to the nearest whole keV.
   *
   * @returns {{v: string, u: string}} u: '' for none
   */
  function rounded(v, u) {
    let place = 0;
    if (u > 0) {
      place = Math.floor(Math.log10(u));
      if (u / 10 ** place < 2.5) place -= 1;
    }
    const to = (x) => (place < 0 ? x.toFixed(-place) : String(Math.round(x / 10 ** place) * 10 ** place)).replace(/^-(0(\.0*)?)$/, '$1');
    return { v: to(v), u: u > 0 ? to(u) : '' };
  }

  /**
   * The derived quantities given to every nuclide of a database, as `dv`, and
   * the values that are doubtful, as `off`, a Set of their fields: for the
   * colours of the chart, which leave the doubtful ones out.
   */
  function attach(idx) {
    const t = tableOf(idx);
    t.list.forEach((n, i) => {
      n.dv = {};
      for (const what of Object.keys(DERIVED)) { const d = derived(idx, n.z, n.a, what); if (d) n.dv[what] = d.v; }
      n.off = null;
      for (let f = 0; f < 4; f++) if (t.off.has(4 * i + f)) (n.off || (n.off = new Set())).add(FIELDS[f]);
    });
    return idx;
  }

  /* ---------------------------------------------------------------------
     Heat, partial half-lives and fission
     --------------------------------------------------------------------- */
  /**
   * The sign of a product, by those of its two factors: '≥' and '>' of what
   * is known only to be that or more, '≤' and '<' of what is that or less,
   * '≈' about, '' as given. null where one of them is at least and the other
   * at most, of which nothing comes.
   */
  function product(p, q) {
    const way = (sign) => (/[>≥]/.test(sign) ? 1 : /[<≤]/.test(sign) ? -1 : 0);
    const a = way(p), b = way(q);
    if (a * b < 0) return null;
    if (a && b) return p === q ? p : a > 0 ? '>' : '<';
    return a ? p : b ? q : p || q;
  }

  /**
   * The decays a second in a gram of a state.
   *
   * @param {number} a - its mass number, which stands for its molar mass
   * @returns {{v: number, sign: string}|null} Bq/g, at most so much where the
   *   half-life is at least so much; null for one that is stable or whose
   *   half-life is not known
   */
  function activity(st, a) {
    if (!st || st.st || !(st.ts > 0)) return null;
    return { v: ((Math.LN2 / st.ts) * C.AVOGADRO) / a, sign: C.turnedSign(C.lifeSign(st)) };
  }

  /* Joules in a MeV. */
  const MEV = 1.602176634e-13;
  /* What a fission gives off, MeV, neutrinos left out: some 200, whatever fissions. */
  const FISSION = 200;

  /** The share of a state's decays that are fissions, per cent: 0 where there are none or only a limit is given. */
  function fissionShare(st) {
    let sum = 0;
    for (const b of (st && st.br) || []) if (b[0] === 'SF' && b[1] > 0 && !C.isLimit(b[4])) sum += b[1];
    return sum;
  }

  /**
   * The share of a state's decays that are fissions, per cent, where the
   * energy of the fragments, which the database's energies per decay do not
   * have, is more than one per cent of them; 0 where it is not.
   */
  function fission(st) {
    const share = fissionShare(st);
    if (!share || !st.emit) return 0;
    return (share / 100) * FISSION > 0.01 * (st.emit[0] + st.emit[1] + st.emit[2]) ? share : 0;
  }

  /**
   * Whether a state gives off more in a decay than is counted of it: a part
   * of its energy is not known, or is a fission's.
   *
   * @param {Object} [e] - what chainEmission() has of it with its daughters,
   *   for those too
   */
  function notAll(st, idx, e) {
    if (!e) return !!(st.emitx & 1) || fission(st) > 0;
    return !e.known || fission(st) > 0 || e.parts.some((c) => { const n = idx.get(c.z, c.a); return !!(n && n.s[c.k]) && fission(n.s[c.k]) > 0; });
  }

  /**
   * The power that a state gives off, by the energy of its alpha particles,
   * electrons and photons.
   *
   * @param {number} a - its mass number, which stands for its molar mass
   * @param {{mev: number, more: boolean}} [all] - the energy per decay, MeV,
   *   where it is not only its own but its daughters' too, and whether that
   *   is not all of it
   * @returns {{perG: number, gSign: string, perTBq: number, sign: string, photons: number}|null}
   *   W/g and W/TBq with their signs, and the part of its own that is
   *   photons, which leave the material; perG NaN where the half-life is not
   *   known, or is a limit the other way than the energy
   */
  function heat(st, a, all) {
    if (!st || st.st || !(all || st.emit)) return null;
    const own = st.emit ? st.emit[0] + st.emit[1] + st.emit[2] : 0;
    const e = all ? all.mev : own;
    if (!(e > 0)) return null;
    const sign = (all ? all.more : notAll(st)) ? '≥' : '';
    const g = activity(st, a), gSign = g ? product(g.sign, sign) : null;
    return { perG: gSign === null ? NaN : g.v * e * MEV, gSign: gSign || '', perTBq: e * MEV * 1e12, sign, photons: own > 0 ? st.emit[2] / own : 0 };
  }

  /**
   * The half-life that one decay mode of a state would have by itself: the
   * state's own over the share of its decays that go that way.
   *
   * @param {number} share - per cent, as the file states it
   * @param {string} [op] - how it is known: '<', 'LT', 'AP', ...
   * @returns {{s: number, sign: string}|null} seconds with its sign: of a
   *   share of less than x it is more than T/x. null where the share or the
   *   half-life is not known, or both are limits that pull it opposite ways
   */
  function partial(st, share, op) {
    if (!st || !(st.ts > 0) || !(share > 0)) return null;
    const sign = product(C.lifeSign(st), C.turnedSign(C.signOf(op)));
    return sign === null ? null : { s: st.ts / (share / 100), sign };
  }

  return { FIELDS, DERIVED, doubtful, doubts, derived, rounded, attach, product, activity, heat, partial, fission, fissionShare, notAll, FISSION, MEV };
});

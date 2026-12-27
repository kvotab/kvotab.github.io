/* ==========================================================================
   ENSDF.HTML: NUCLIDES BY HALF-LIFE AND DECAY, AND BY WHAT DIFFERS

   Two ways to find nuclides besides the lines they give off
   (ensdf-lines.js). One is by what they are: every state of a database, a
   ground state or an isomer, whose half-life is between two bounds and that
   decays in the way asked for. The other is by comparison: every state whose
   half-life, or whose energy given off per decay, differs from what another
   source has of it -- ICRP Publication 107, or another release of ENSDF. No
   DOM in it, so Node runs it too.

     time()       a length of time as typed, "30 d", in seconds
     timeText()   the same written as the page writes one
     elements()   elements as typed, "Cs Ba", "57-71", "U-Cm"
     select()     the states by half-life, decay and element
     fromIcrp()   the records of ICRP 107 as a source to compare with
     fromIndex()  another release as one
     pair()       each state beside the one it is in the other source
     compare()    the states that differ, by how much
     elsewhere()  what the site's other two tools call a state
     sorted()     the rows of select() or compare() in the order of a column
     levels()     the levels of one nuclide by energy, gamma ray, spin or
                  half-life

   One global: KVOT_ENSDF_SELECT (module.exports under Node). Follows decays
   with KVOT_ENSDF_CORE (ensdf-core.js) and reads numbers with KVOT_ENSDF
   (ensdf-parse.js), which must load first.
   ========================================================================== */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./ensdf-parse.js') : root.KVOT_ENSDF, node ? require('./ensdf-core.js') : root.KVOT_ENSDF_CORE);
  if (node) module.exports = api;
  else root.KVOT_ENSDF_SELECT = api;
})(typeof self !== 'undefined' ? self : this, function (P, C) {
  'use strict';

  const Y = C.YEAR_S;
  /* Units of time in seconds: as the page writes them, ICRP 107 does, and a hand may. */
  const UNITS = {
    __proto__: null,
    ps: 1e-12, ns: 1e-9, us: 1e-6, ms: 1e-3, s: 1, m: 60, min: 60, h: 3600, d: 86400,
    y: Y, a: Y, ky: 1e3 * Y, ka: 1e3 * Y, kyr: 1e3 * Y, my: 1e6 * Y, ma: 1e6 * Y, myr: 1e6 * Y, gy: 1e9 * Y, ga: 1e9 * Y, gyr: 1e9 * Y, by: 1e9 * Y, ty: 1e12 * Y, py: 1e15 * Y,
  };
  /* Written out, of one or of several. */
  for (const [words, s] of [['sec second', 1], ['min minute', 60], ['hr hour', 3600], ['day', 86400], ['week', 604800], ['yr year', Y]]) {
    for (const w of words.split(' ')) UNITS[w] = UNITS[`${w}s`] = s;
  }
  /* The micro sign and the Greek letter, both in use. */
  const MICRO = new RegExp(`[${String.fromCharCode(0xB5, 0x3BC)}]`, 'g');
  /* The units as the page writes them. */
  const WRITTEN = ['ps', 'ns', `${String.fromCharCode(0xB5)}s`, 'ms', 's', 'min', 'h', 'd', 'y', 'ky', 'My', 'Gy', 'Ty', 'Py'];
  /* The seconds in a unit, or NaN. */
  const unitOf = (text) => UNITS[String(text).replace(MICRO, 'u').toLowerCase()] ?? NaN;

  /* A number, an exponent or none, and a unit or none. */
  const TIME = /^(\d+[.,]?\d*|[.,]\d+)(e[+-]?\d{1,3})?\s*([^\d\s.,]*)$/i;

  /**
   * A length of time as a reader types it: "30 d", "5,3 h", "1e6 y", "2.1
   * My", "12 hours"; a number by itself is in years.
   *
   * @returns {number|null} seconds; null where nothing is typed, NaN where it cannot be read
   */
  function time(text) {
    const t = String(text ?? '').trim();
    if (!t) return null;
    const m = TIME.exec(t);
    if (!m) return NaN;
    const v = Number(m[1].replace(',', '.') + (m[2] || '')) * (m[3] ? unitOf(m[3]) : Y);
    return v > 0 && Number.isFinite(v) ? v : NaN;
  }

  /** What time() reads, written with the unit it was read as: "5,3 hours" is "5.3 h", "2 my" "2 My" and "10" "10 y". */
  function timeText(text) {
    const m = TIME.exec(String(text ?? '').trim());
    if (!m) return '';
    const s = m[3] ? unitOf(m[3]) : Y;
    return C.expText(`${m[1].replace(',', '.')}${m[2] || ''} ${WRITTEN.find((u) => unitOf(u) === s) || m[3]}`);
  }

  /**
   * Elements as a reader types them, by symbol, name or atomic number, with a
   * hyphen between the first and the last of several: "Cs Ba", "57-71",
   * "U-Cm". "Co-60" is a nuclide, and is not read as cobalt to neodymium.
   *
   * @returns {{set: Set<number>|null, bad: string[]}} set: their atomic
   *   numbers, or null for any; bad: what could not be read
   */
  function elements(text) {
    const set = new Set(), bad = [];
    const one = (s) => {
      if (/^\d{1,3}$/.test(s)) return C.ELEMENTS[+s] ? +s : -1;
      const low = s.toLowerCase();
      /* N is nitrogen, in either case: the neutron, whose symbol is n, goes by its name or as 0. */
      return C.ELEMENTS.findIndex(([sym, name], z) => (z > 0 && sym.toLowerCase() === low) || name.toLowerCase() === low);
    };
    const dash = String.fromCharCode(0x2013);
    for (const tok of String(text ?? '').replace(/\s+/g, ' ').replace(new RegExp(` ?[-${dash}] ?`, 'g'), '-').split(/[\s,;]+/)) {
      if (!tok) continue;
      const ends = tok.split('-').map(one);
      if (ends.length > 2 || ends.some((z) => z < 0) || (ends.length > 1 && new Set(tok.split('-').map((s) => /^\d/.test(s))).size > 1)) { bad.push(tok); continue; }
      const lo = Math.min(...ends), hi = Math.max(...ends);
      for (let z = lo; z <= hi; z++) set.add(z);
    }
    return { set: set.size ? set : null, bad };
  }

  /* The ways of decay that can be asked for: beta-delayed neutrons are a part of beta decay in ENSDF, and asked for by themselves here. */
  const DECAYS = [
    ['any', 'any decay'], ['a', 'α decay'], ['bm', 'β⁻ decay'], ['ec', 'ε or β⁺ decay'], ['it', 'isomeric transition'], ['sf', 'spontaneous fission'], ['bn', 'delayed neutrons'],
    ['p', 'proton emission'], ['n', 'neutron emission'], ['other', 'another decay'], ['stable', 'no decay: stable'], ['all', 'any decay or none'],
  ];
  const familyOf = (mode) => C.primaryMode({ br: [[mode, 100]] });
  const isKind = (mode, kind) => (kind === 'bn' ? /^B-\d*N/.test(mode) : familyOf(mode) === kind);

  /**
   * The share of a state's decays that go one way, per cent: NaN where they
   * do and the share is not known, as where it is only said to be more than
   * nothing, -1 where they do not. A branch given only
   * as an upper limit is one that was looked for and not seen.
   */
  function shareOf(st, kind) {
    let sum = 0, any = false, unknown = false;
    for (const b of st.br || []) {
      if (!isKind(b[0], kind) || (b[4] && C.isLimit(b[4]) && /^[<L]/.test(b[4]))) continue;
      any = true;
      if (b[1] === null || (b[1] === 0 && /^[>G]/.test(b[4] || ''))) unknown = true; else sum += b[1];
    }
    return !any ? -1 : unknown && !sum ? NaN : sum;
  }

  const emitted = (e) => (e ? e[0] + e[1] + e[2] : NaN);

  /** A state as a row: what the lists show of it and are ordered by. aSign is the sign of its activity, Bq/g, '≤' where the half-life is only known to be at least so much. */
  function rowOf(n, k) {
    const st = n.s[k];
    const life = st.st ? Infinity : st.ts > 0 ? st.ts : NaN, some = !st.st && st.ts > 0;
    return {
      key: `${n.z},${n.a},${k}`, z: n.z, a: n.a, k, nuc: n, st, life,
      activity: some ? ((Math.LN2 / st.ts) * C.AVOGADRO) / n.a : NaN, aSign: some ? C.turnedSign(C.lifeSign(st)) : '',
      energy: st.st ? NaN : emitted(st.emit),
    };
  }

  /**
   * The states of a database by what they are.
   *
   * @param {Object} idx - ensdf-core's index()
   * @param {Object} opt - from, to: the bounds of the half-life in seconds,
   *   null for none; decay: one of DECAYS; share: the least share of the
   *   decays that go that way, per cent; elements: a Set of atomic numbers,
   *   or null; states: 'all', 'ground' or 'isomers'
   * @returns {Array} rowOf() of each
   */
  function select(idx, opt) {
    const { from = null, to = null, decay = 'any', share = 0, elements: only = null, states = 'all' } = opt;
    const out = [];
    for (const n of idx.list) {
      if (n.hidden || (only && !only.has(n.z))) continue;
      (n.s || []).forEach((st, k) => {
        if ((states === 'ground' && k) || (states === 'isomers' && !k)) return;
        if (st.st ? decay !== 'stable' && decay !== 'all' : decay === 'stable') return;
        const row = rowOf(n, k);
        if (from !== null && !(row.life >= from)) return;
        if (to !== null && !(row.life <= to)) return;
        if (!['any', 'all', 'stable'].includes(decay)) {
          const f = shareOf(st, decay);
          if (f === -1 || (share > 0 && !(f >= share))) return;
          row.share = f;
        }
        out.push(row);
      });
    }
    return out;
  }

  /* ---------------------------------------------------------------------
     Another source
     --------------------------------------------------------------------- */
  /**
   * The nuclides of ICRP Publication 107 (resources/js/rndecaydata.js), each
   * as {name, z, a, iso, e, stable, ts, num, unit, emit}: its name and its
   * half-life as the publication writes them, "Pr-134m", "7.34" "ky", the
   * latter in seconds too, and the energy of its alpha particles, electrons
   * and photons per decay, MeV.
   */
  function fromIcrp(records) {
    return records.map((d) => {
      const m = /^([\d.]+)\s*(\S+)$/.exec(d.Halflife || '');
      return {
        name: d.name, z: d.Z, a: d.A, iso: d.state ? 1 : 0, e: NaN, stable: !m, ts: m ? Number(m[1]) * unitOf(m[2]) : NaN, num: m ? m[1] : '', unit: m ? m[2] : '',
        emit: m ? [d.Alpha_energy || 0, d.Electron_energy || 0, d.Photon_energy || 0] : null,
      };
    });
  }

  /** The states of another release, the same way, with the state itself as st. */
  function fromIndex(idx) {
    const out = [];
    for (const n of idx.list) {
      if (n.hidden) continue;
      (n.s || []).forEach((st, k) => out.push({
        name: C.plainName(n.z, n.a, k, n), z: n.z, a: n.a, iso: k, e: P.num(st.e), level: st.e, stable: !!st.st, ts: st.ts > 0 ? st.ts : NaN, st, emit: st.emit || null, partly: !!(st.emitx & 1),
      }));
    }
    return out;
  }

  /* So far apart may two sources have the same isomer: its level by 10 keV or a fiftieth, or its half-life by a factor of three. */
  const LEVEL_OFF = 10, LIFE_OFF = Math.log10(3);
  /* What it costs to take the ground state here for an isomer there: the half-lives must be nearer that way by a tenth of a power of ten each. */
  const OTHER_WAY = 0.1;
  /* So long a half-life, in seconds, and one source may well call stable what the other gives it for: 180mTa. */
  const AS_STABLE = 1e12 * Y;

  /**
   * How unlike the k-th state of a nuclide here and one of another source
   * are, mostly by how far apart their half-lives are, in powers of ten; null
   * where they cannot be the same. The two ground states always can, and two
   * isomers at the same level. An isomer whose level one of the two does not
   * know -- ICRP 107 gives none -- goes by its half-life, and so does the
   * ground state here that is an isomer there: which of two states lies lower
   * is not known for every nuclide, and an evaluation may turn them round.
   */
  function unlike(st, k, o) {
    const lasts = (st.st || st.ts > AS_STABLE) && (o.stable || o.ts > AS_STABLE) && (st.st || o.stable);
    const far = lasts ? 0 : Math.abs(Math.log10(st.ts / o.ts));
    const near = far <= LIFE_OFF;
    if (!k !== !o.iso) return near ? far + OTHER_WAY : null;
    const held = Number.isFinite(far) ? Math.min(far, 1) : 1;
    if (!k) return held;
    const e = P.num(st.e), off = Math.abs(e - o.e);
    if (Number.isFinite(off)) return off <= Math.max(LEVEL_OFF, 0.02 * e) ? held + off / 1e4 : null;
    return o.level === st.e ? held : near ? far : null;
  }

  /**
   * Each state of a database beside the one it is in another source: the
   * two least unlike first, each once.
   *
   * @returns {{pairs: Array<{row, o, turned: boolean}>, alone: Array, fresh: Array}}
   *   turned: a ground state that is an isomer in the other source, or the
   *   other way round; alone: those of the other source that are not here;
   *   fresh: the states here that are not there
   */
  function pair(idx, others) {
    const groups = new Map();
    for (const o of others) { const key = o.z * 1000 + o.a; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(o); }
    const pairs = [], alone = [], used = new Set();
    for (const list of groups.values()) {
      const n = idx.get(list[0].z, list[0].a);
      if (!n || n.hidden || !(n.s || []).length) { alone.push(...list); continue; }
      const tries = [];
      for (const o of list) n.s.forEach((st, k) => { const cost = unlike(st, k, o); if (cost !== null) tries.push({ o, k, cost }); });
      const done = new Set();
      for (const t of tries.sort((p, q) => p.cost - q.cost)) {
        const key = `${n.z},${n.a},${t.k}`;
        if (done.has(t.o) || used.has(key)) continue;
        done.add(t.o);
        used.add(key);
        pairs.push({ row: rowOf(n, t.k), o: t.o, turned: !t.k !== !t.o.iso });
      }
      alone.push(...list.filter((o) => !done.has(o)));
    }
    const fresh = [];
    for (const n of idx.list) if (!n.hidden) (n.s || []).forEach((st, k) => { if (!used.has(`${n.z},${n.a},${k}`)) fresh.push(rowOf(n, k)); });
    return { pairs, alone, fresh };
  }

  /* Two values less than this apart, per cent, are the same one, turned into seconds from two units. */
  const SAME = 1e-6;
  const differs = (d, least) => Math.abs(d) >= least && Math.abs(d) > SAME;
  /* Below this an energy per decay, MeV, is as good as none, and a difference of it says nothing. */
  const LEAST_ENERGY = 0.001;

  /**
   * The states that differ from another source.
   *
   * @param {Object} idx
   * @param {Array} others - fromIcrp() or fromIndex()
   * @param {{what?: string, least?: number, life?: number, asIcrp?: boolean}} opt
   *   what: 'life', or 'energy' for that given off per decay; least: by how
   *   many per cent of the other's value; life: the least half-life of the
   *   states compared, seconds, by either source; asIcrp: isomers of less
   *   than a minute counted with what feeds them, as ICRP 107 counts them
   * @returns {{rows: Array, compared: number, stable: Array, turned: Array, partly: number, alone: Array, fresh: Array}}
   *   rows: rowOf() with o, here, there, turned and d, the difference in per
   *   cent of the other's value; stable: rows of which one source alone says
   *   that they are stable; turned: the rows compared that are the ground
   *   state in one source and an isomer in the other; partly: how many were
   *   left out since a source does not give all of their energy; alone and
   *   fresh: as pair() gives them, of the least half-life or more
   */
  function compare(idx, others, opt = {}) {
    const { what = 'life', least = 0, life = 0, asIcrp = false } = opt;
    const { pairs, alone, fresh } = pair(idx, others);
    const lives = (row, o) => !(life > 0) || (row && row.life >= life) || (o && (o.stable ? Infinity : o.ts) >= life);
    const rows = [], stable = [], turnedRound = [];
    let compared = 0, partly = 0;
    for (const { row, o, turned } of pairs) {
      if ((row.st.st && o.stable) || !lives(row, o)) continue;
      if (turned) turnedRound.push({ ...row, o });
      if (what === 'life') {
        if (row.st.st || o.stable) { stable.push({ ...row, o }); continue; }
        if (!(row.life > 0) || !(o.ts > 0)) continue;
        compared += 1;
        const d = 100 * (row.life / o.ts - 1);
        if (differs(d, least)) rows.push({ ...row, o, turned, here: row.life, there: o.ts, d });
        continue;
      }
      if (row.st.st || o.stable || !o.emit) continue;
      /* The energy of fission is not among what the page counts. */
      if (shareOf(row.st, 'sf') > 1) continue;
      const own = asIcrp ? C.chainEmission(idx, C.buildChain(idx, row.z, row.a, row.k, { minIsomerS: 60, maxNodes: 1 }).root)
        : { v: row.st.emit || [0, 0, 0], known: !!row.st.emit && !(row.st.emitx & 1) };
      if (!own.known || o.partly) { partly += 1; continue; }
      const here = emitted(own.v), there = emitted(o.emit);
      if (!(Math.max(here, there) >= LEAST_ENERGY)) continue;
      compared += 1;
      const d = there > 0 ? 100 * (here / there - 1) : Infinity;
      if (differs(d, least)) rows.push({ ...row, o, turned, here, there, d, parts: own.v });
    }
    return { rows, compared, stable, turned: turnedRound, partly, alone: alone.filter((o) => lives(null, o)), fresh: fresh.filter((row) => lives(row, null)) };
  }

  /* ---------------------------------------------------------------------
     A state in the site's other tools
     --------------------------------------------------------------------- */
  /* So long, in seconds, must a state live for Dose Coefficients to have the dose of an intake of it. */
  const INTAKE = 600;
  /*
    Dose Coefficients goes by ICRP Publication 107. Of the states of the
    site's release that live so long, these have another name there, and those
    after them are not in it, or are stable. Both are here as names, so that
    the panel need not fetch the publication's file for the sake of a link;
    tests/test-select.js works them out from the two sources, and says what
    to write here when a new release needs something else.
  */
  const RENAMED = {
    'Y-84': 'Y-84m', 'Pr-134': 'Pr-134m', 'Pr-134m': 'Pr-134', 'Lu-177m4': 'Lu-177m', 'Hf-177m3': 'Hf-177m', 'Hf-178m2': 'Hf-178m',
    'Hf-179m2': 'Hf-179m', 'Ta-178': 'Ta-178m', 'Ta-182m2': 'Ta-182m', 'Ir-190m4': 'Ir-190n', 'Ir-194m2': 'Ir-194m', 'Au-196m2': 'Au-196m',
  };
  const UNKNOWN = new Set(('Ca-48 Cr-50 Zn-70 Ge-76 Se-82 Zr-84 Zr-96 Mo-100 Pd-111m Cd-116 Sb-129m1 Te-128 Te-130 Xe-124 Xe-134 Xe-136 Ba-132 Ce-138 Ce-142'
    + ' Ce-146 Nd-150 Pm-152m2 Eu-151 Tb-154m1 Tb-154m2 Ho-158 Ho-158m1 Ho-158m2 Ho-160m1 Er-157 Er-158 Er-160 Hf-168 Hf-171 Ta-171'
    + ' Ta-171m Ta-180m1 W-174 W-175 W-176 W-180 W-183 W-189 Re-177 Os-184 Pt-185 Pt-185m Au-189 Hg-191 Hg-208 Tl-192m1 Tl-193 Tl-196m'
    + ' Pb-195 Pb-199m Pb-204 Pb-213 Bi-198 Bi-198m1 Bi-199 Bi-199m Bi-200m1 Bi-201m Bi-209 Bi-212m1 Po-200 Po-201 Po-202 Po-219 Rn-208'
    + ' Rn-221 Rn-224 Ac-229 Pa-239 U-229 Np-231 Pu-233 Pu-247 Am-235 Cm-252 Bk-243 Bk-244 Bk-248 Bk-253 Cf-243 Cf-245 Cf-256 Es-248'
    + ' Es-252 Es-256m Es-257 Fm-250 Md-254 Md-254m Md-255 Md-256 Md-257 Md-258 Md-258m Md-259 Md-260 No-259 Lr-261 Lr-262 Lr-264 Lr-266'
    + ' Rf-263 Rf-267 Db-266 Db-267 Db-268 Db-270 Bh-278 Hs-278 Rg-286 Cn-286').split(' '));

  /**
   * What the site's other two tools call a state of the site's own release,
   * null where they do not have it: Radionuclide Decay Chains lists the
   * states whose half-life is known, by the names of the chart; Dose
   * Coefficients those of ICRP 107, whose second isomer is n. An isomer that
   * the chart calls by the energy of its level is not looked for.
   *
   * @returns {{chains: string|null, dose: string|null}}
   */
  function elsewhere(nuc, k) {
    const st = nuc.s[k], iso = C.isomerLabel(nuc, k);
    if (!nuc.z || iso.startsWith('(') || st.st || !(st.ts > 0)) return { chains: null, dose: null };
    const name = `${C.ELEMENTS[nuc.z][0]}-${nuc.a}${iso}`;
    return {
      chains: (st.br || []).length ? name : null,
      dose: st.ts < INTAKE || UNKNOWN.has(name) ? null : RENAMED[name] || name.replace(/m1$/, 'm').replace(/m2$/, 'n'),
    };
  }

  /* ---------------------------------------------------------------------
     The lists' orders
     --------------------------------------------------------------------- */
  const byName = (p, q) => (p.z - q.z) || (p.a - q.a) || (p.k - q.k);
  /* The largest first, but for the name's. */
  const VALUES = {
    life: (r) => r.life,
    activity: (r) => r.activity,
    energy: (r) => r.energy,
    share: (r) => r.share,
    diff: (r) => Math.abs(r.d),
  };

  /** Rows in the order of a column, or that order turned round; those without a value of it stay last. */
  function sorted(rows, by, reverse) {
    const value = VALUES[by];
    if (!value) { const out = rows.slice().sort(byName); return reverse ? out.reverse() : out; }
    const has = [], lacks = [];
    for (const r of rows) (Number.isNaN(value(r)) || value(r) === undefined ? lacks : has).push(r);
    const cmp = (p, q) => { const x = value(p), y = value(q); return x === y ? 0 : y > x ? 1 : -1; };
    has.sort((p, q) => (reverse ? -cmp(p, q) : cmp(p, q)) || byName(p, q));
    return has.concat(lacks.sort(byName));
  }

  /* ---------------------------------------------------------------------
     The levels of a nuclide
     --------------------------------------------------------------------- */
  /* The spins a level may have, each with its parity where the file gives one: "(9/2,7/2)-" is 9/2- or 7/2-. One that is
     given only by another, "J+2", has none here. */
  function spinsOf(j) {
    const t = String(j || '').replace(/\(([+-])\)/g, '$1');
    if (/[A-Z]/i.test(t)) return [];
    const after = /\)([+-])$/.exec(t);
    return [...t.matchAll(/(\d+(?:\/2)?)([+-]?)/g)].map((m) => [m[1], m[2] || (after ? after[1] : '')]);
  }

  const MINUSES = new RegExp(`[${String.fromCharCode(0x2212, 0x2013)}]`, 'g');
  /**
   * The levels of a nuclide that a text picks out: "1332" those at that
   * energy or with a gamma ray of it, to a keV or to the last figure typed;
   * "500-600" those between; "2+" or "9/2" those that may have the spin;
   * "1 ns" those that live as long or longer, and "< 1 ns" shorter.
   *
   * @param {Object} det - the nuclide in its detail file: {lv, gm}
   * @param {string} text
   * @returns {{levels: Set<number>, gammas: Set<number>}|null} the places of
   *   the levels and of the gamma rays that the text is of; null for a text
   *   that cannot be read. An empty one picks out every level.
   */
  function levels(det, text) {
    const t = String(text ?? '').trim().replace(MINUSES, '-');
    const out = { levels: new Set(), gammas: new Set() };
    const all = det.lv || [], rays = det.gm || [];
    if (!t) { all.forEach((l, i) => out.levels.add(i)); return out; }
    const spin = /^\(?(\d{1,3}(?:\/2)?)\)? *([+-]?)\)?$/.exec(t);
    if (spin && (spin[2] || /\/2$/.test(spin[1]))) {
      all.forEach((l, i) => { if (spinsOf(l[2]).some(([j, p]) => j === spin[1] && (!spin[2] || p === spin[2]))) out.levels.add(i); });
      return out;
    }
    const life = /^([<>]?)=? *(.+)$/.exec(t.replace(/^≥/, '>').replace(/^≤/, '<'));
    if (/\d *[^\d\s.,]+$/.test(life[2]) && time(life[2]) > 0 && !/[km]ev$/i.test(t)) {
      const s = time(life[2]);
      all.forEach((l, i) => {
        const has = /^STABLE/i.test(l[3] || '') ? Infinity : P.halfLife(l[3]).s;
        if (has !== null && (life[1] === '<' ? has <= s : has >= s)) out.levels.add(i);
      });
      return out;
    }
    const e = /^(\d+(?:[.,]\d*)?)(?: *- *(\d+(?:[.,]\d*)?))? *(k|m)?(?:ev)?$/i.exec(t);
    if (!e) return null;
    const mev = /m/i.test(e[3] || '') ? 1000 : 1;
    const num = (x) => Number(x.replace(',', '.')) * mev;
    /* To a keV, or to the last figure typed where there are decimals: 661.7 is 661.657 too. */
    const off = e[2] ? 0 : mev * (/[.,]\d/.test(e[1]) ? 10 ** -e[1].split(/[.,]/)[1].length : 1);
    const lo = num(e[1]) - off - 1e-9, hi = num(e[2] || e[1]) + off + 1e-9;
    const at = (x) => { const v = P.num(x); return v >= Math.min(lo, hi) && v <= Math.max(lo, hi); };
    all.forEach((l, i) => { if (at(l[0])) out.levels.add(i); });
    rays.forEach((g, i) => { if (at(g[1])) { out.gammas.add(i); if (all[g[0]]) out.levels.add(g[0]); } });
    return out;
  }

  return { levels, DECAYS, INTAKE, RENAMED, UNKNOWN, time, timeText, unitOf, elements, shareOf, select, fromIcrp, fromIndex, pair, compare, elsewhere, sorted };
});

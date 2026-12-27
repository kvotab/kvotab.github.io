/* ==========================================================================
   ENSDF.HTML: WHAT THE PAGE KNOWS ABOUT A NUCLIDE

   Everything the chart, the decay-chain drawing and the panel share, with no
   DOM in it, so the browser test and Node can both call it:

     index()        the summary as lookups by Z and A
     names          60Co, 99mTc, 178m2Hf; "cobalt-60"; tritium
     formatting     half-lives, uncertainties in the NDS way, decay modes,
                    percentages, and the same in words that can be spoken
     colours        the half-life ramp, the decay-mode set and the continuous
                    scales, per theme
     buildChain()   the decay chain below a state, or the states above it
     parentsOf()    the states that decay straight to a state

   One global: KVOT_ENSDF_CORE (module.exports under Node). Reads the element
   list from KVOT_ENSDF (ensdf-parse.js), which must load first.
   ========================================================================== */
(function (root, factory) {
  const parse = (typeof module === 'object' && module.exports) ? require('./ensdf-parse.js') : root.KVOT_ENSDF;
  const api = factory(parse);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KVOT_ENSDF_CORE = api;
})(typeof self !== 'undefined' ? self : this, function (P) {
  'use strict';

  const ELEMENTS = P.ELEMENTS;
  const YEAR_S = P.YEAR_S;
  const SYMBOL_Z = Object.create(null);
  ELEMENTS.forEach(([sym, name], z) => { SYMBOL_Z[sym.toLowerCase()] = z; SYMBOL_Z[name.toLowerCase()] = z; });
  SYMBOL_Z.aluminum = 13; SYMBOL_Z.cesium = 55; SYMBOL_Z.sulphur = 16;

  /* ---------------------------------------------------------------------
     The summary as lookups
     --------------------------------------------------------------------- */
  function index(summary) {
    const byId = new Map();
    let maxN = 0, maxZ = 0;
    for (const n of summary.nuclides) {
      n.n = n.a - n.z;
      /* Searched for and not seen: in the file, but not a known nuclide. */
      n.hidden = /OBSERVED/.test(n.aq || '');
      byId.set(n.z * 1000 + n.a, n);
      if (n.hidden) continue;
      if (n.n > maxN) maxN = n.n;
      if (n.z > maxZ) maxZ = n.z;
    }
    const shown = summary.nuclides.filter((n) => !n.hidden);
    return { summary, list: summary.nuclides, shown, byId, maxN, maxZ, get: (z, a) => byId.get(z * 1000 + a) || null };
  }

  /* ---------------------------------------------------------------------
     Names
     --------------------------------------------------------------------- */
  const SUPERSCRIPT = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', m: 'ᵐ', '−': '⁻' };
  const sup = (s) => String(s).split('').map((c) => SUPERSCRIPT[c] || c).join('');

  /**
   * The isomer label of state k: the evaluator's metastable flag when there
   * is one (M, M1, M2 -> m, m1, m2), otherwise 'm' for a nuclide with one
   * isomer and 'm' + its place among the states for one with several. One
   * whose label another state has already, as 69Ge has two that are flagged M,
   * goes by the energy of its level: '(397.96)'. So no two of a nuclide's
   * states have the same.
   */
  function isomerLabel(nuc, k) {
    if (!k || !nuc || !nuc.s || !nuc.s[k]) return '';
    const st = nuc.s[k];
    if (nuc.s.length === 2) return 'm';
    const flagOf = (x) => { const m = /^M(\d?)$/i.exec(x.ms || ''); return m ? `m${m[1]}` : ''; };
    const flag = flagOf(st), label = flag || `m${k}`;
    /* Of two with one flag the lower has the label, and a flag goes before a place. */
    const taken = nuc.s.some((x, i) => i > 0 && (flag ? i < k : i !== k) && flagOf(x) === label);
    return taken ? `(${st.e})` : label;
  }

  /**
   * @returns {{mass: string, sym: string, tail: string, text: string, long: string, key: string}}
   *   mass '99m', sym 'Tc', tail '', text '99mTc', long 'technetium-99m', key
   *   '99mTc'; of an isomer that goes by its energy, mass '124', sym 'Sn',
   *   tail ' (2325.01)', text '124Sn (2325.01)', key '124Sn(2325.01)'. The
   *   key is what findState() leads back to the state from.
   */
  function name(z, a, k, nuc) {
    const el = ELEMENTS[z] ? ELEMENTS[z][0] : `Z${z}`;
    const elName = ELEMENTS[z] ? ELEMENTS[z][1] : `element ${z}`;
    const iso = k > 0 ? isomerLabel(nuc, k) : '';
    const energy = iso.startsWith('(');
    const mass = energy ? String(a) : `${a}${iso}`;
    const text = energy ? `${a}${el} ${iso}` : `${mass}${el}`;
    if (z === 0 && a === 1) return { mass: '', sym: 'n', tail: '', text: 'n', long: 'neutron', key: '1n' };
    return { mass, sym: el, tail: energy ? ` ${iso}` : '', text, long: `${elName}-${a}${energy ? ' ' + iso : iso}`, key: energy ? `${a}${el}${iso}` : `${a}${iso}${el}` };
  }

  /*
    Unicode superscripts are how this module hands out 99m, x10^-5 and beta-minus,
    but they must not be drawn as they are: IBM Plex Sans, the site's face, has
    the superscript digits but not ⁺, ⁻ or ᵐ, so in "⁹⁹ᵐTc" or "β⁻" one character
    would come from a fallback font of another size and weight. Every place that
    draws text splits it into runs first and sets the superscript runs itself --
    <sup> in markup, raised tspans in SVG, a smaller raised font on the canvas.
  */
  const SUP_PLAIN = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '−', 'ᵐ': 'm' };

  /** "²³⁸U 4.5×10⁹ y" -> [{t: '238', sup: true}, {t: 'U 4.5×10', sup: false}, {t: '9', sup: true}, {t: ' y', sup: false}] */
  function supRuns(text) {
    const out = [];
    let cur = null;
    for (const ch of String(text ?? '')) {
      const plain = SUP_PLAIN[ch];
      const sup = plain !== undefined;
      if (!cur || cur.sup !== sup) { cur = { t: '', sup }; out.push(cur); }
      cur.t += sup ? plain : ch;
    }
    return out;
  }

  /** The same text with no superscripts at all, for a <select> or a file: "238U 4.5E9 y". */
  function asciiText(text) {
    return String(text ?? '')
      .replace(/×10([⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+)/g, (_, e) => 'E' + e.split('').map((c) => (SUP_PLAIN[c] === '−' ? '-' : SUP_PLAIN[c])).join(''))
      .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ᵐ]/g, (c) => (SUP_PLAIN[c] === '−' ? '-' : SUP_PLAIN[c]));
  }

  /** Superscripted, for text that cannot carry markup: ⁹⁹ᵐTc. */
  const plainName = (z, a, k, nuc) => {
    const n = name(z, a, k, nuc);
    return (n.mass ? sup(n.mass) : '') + n.sym + n.tail;
  };

  /* Nuclides that go by a name of their own: [name, Z, A], and the letters that stand for two of them, which are no
     element's symbol. */
  const OWN_NAMES = [['deuterium', 1, 2], ['tritium', 1, 3], ['radiocarbon', 6, 14], ['thoron', 86, 220], ['actinon', 86, 219]];
  const OWN_LETTERS = { d: 'deuterium', t: 'tritium' };

  /**
   * What a reader types for a nuclide: 60Co, Co60, Co-60, co 60, cobalt-60,
   * 99mTc, Tc-99m, 178m2Hf, 124Sn (2325.01), U238, n, 1n, tritium. Returns
   * {z, a, iso} with iso the isomer label ('', 'm', 'm2', '(2325.01)'), or an
   * element {z} alone, or null.
   */
  function parseQuery(q) {
    const t = String(q || '').trim().toLowerCase().replace(/[‐-―]/g, '-');
    if (!t) return null;
    if (t === 'n' || t === '1n' || t === 'neutron') return { z: 0, a: 1, iso: '' };
    /* "(2325.01)", "(70.0+Y)", "(X)", "(2325 keV)", and no other words. */
    const level = /^([^(]+)\(\s*((?:\d[\d.,]*)?(?:[\s+]*[a-z]\b)?)(?:\s*kev)?\s*\)$/.exec(t);
    if (level) { const p = level[2] && parseQuery(level[1]); return p && p.a !== undefined && !p.iso ? { ...p, iso: `(${level[2]})` } : null; }
    const own = OWN_NAMES.find(([word]) => word === (OWN_LETTERS[t] || t));
    if (own) return { z: own[1], a: own[2], iso: '' };
    /* '99mo' is molybdenum-99, not an isomer of oxygen: the reading without
       an isomer is tried first. */
    let m = /^(\d{1,3})\s*-?\s*([a-z]+)$/.exec(t);
    if (m && SYMBOL_Z[m[2]] !== undefined) return { z: SYMBOL_Z[m[2]], a: +m[1], iso: '' };
    m = /^(\d{1,3})\s*(m\d?)\s*-?\s*([a-z]+)$/.exec(t);
    if (m && SYMBOL_Z[m[3]] !== undefined) return { z: SYMBOL_Z[m[3]], a: +m[1], iso: m[2] };
    m = /^([a-z]+)\s*-?\s*(\d{1,3})\s*(m\d?)?$/.exec(t);
    if (m && SYMBOL_Z[m[1]] !== undefined) return { z: SYMBOL_Z[m[1]], a: +m[2], iso: m[3] || '' };
    m = /^z\s*=?\s*(\d{1,3})$/.exec(t);
    if (m) return { z: +m[1] };
    if (SYMBOL_Z[t] !== undefined) return { z: SYMBOL_Z[t] };
    return null;
  }

  /**
   * The state index an isomer label points at, or -1. A bare 'm' on a nuclide
   * with several isomers means the longest-lived one: "177mLu" is the 160-day
   * isomer (flagged M4), not the 133 ns one below it, and "178mHf" the 31-year
   * one. The energy of a level in brackets is that isomer, also where a
   * release has it up to 1 keV off.
   */
  function stateForLabel(nuc, iso) {
    if (!iso) return 0;
    if (iso.startsWith('(')) {
      /* In an address a plus sign is a blank: 70.0+Y may come as "70.0 Y". */
      const plain = (e) => String(e).toLowerCase().replace(/[\s+()]/g, '').replace(',', '.'), said = plain(iso);
      const off = (k) => (plain(nuc.s[k].e) === said ? 0 : Math.abs(nuc.s[k].e - said));
      let best = -1;
      for (let k = 1; k < nuc.s.length; k++) if (off(k) <= 1 && !(best > 0 && off(best) <= off(k))) best = k;
      return best;
    }
    for (let k = 1; k < nuc.s.length; k++) if (isomerLabel(nuc, k) === iso) return k;
    if (iso === 'm' && nuc.s.length > 1) {
      let best = 1;
      for (let k = 2; k < nuc.s.length; k++) if ((nuc.s[k].ts || 0) > (nuc.s[best].ts || 0)) best = k;
      return best;
    }
    const d = /^m(\d)$/.exec(iso);
    if (d && nuc.s[+d[1]]) return +d[1];
    return -1;
  }

  /**
   * The state of a database that a name stands for, as parseQuery() reads it.
   * "99mo" is molybdenum and "16mN" nitrogen, though the letters are alike: of
   * the two readings, the first that the database has.
   *
   * @param {Object} idx - index()
   * @param {string} q
   * @param {boolean} [alone] - whether an element will do without a mass
   *   number. It stands for its stable isotope that is the best studied, by
   *   the number of data sets, which stands in for the abundance that ENSDF
   *   does not record; or, where none is stable, for the longest lived.
   * @returns {{z: number, a: number, k: number}|null}
   */
  function findState(idx, q, alone) {
    const t = String(q || '').trim(), first = parseQuery(t);
    if (first && first.a === undefined) {
      const all = alone ? idx.list.filter((n) => n.z === first.z && n.s.length && !n.hidden) : [];
      if (!all.length) return null;
      const rank = (n) => (n.s[0].st ? [1, n.nd || 0] : [0, n.s[0].ts || 0]);
      const [best] = all.map((n) => [n, rank(n)]).sort(([, x], [, y]) => (y[0] - x[0]) || (y[1] - x[1]));
      return { z: first.z, a: best[0].a, k: 0 };
    }
    const more = /^\d{1,3}m[a-z]{1,2}$/i.test(t) ? parseQuery(t.replace(/m/i, 'm-')) : null;
    const neutrons = /^(\d{1,2})n$/i.exec(t);
    for (const p of [first, more, neutrons && { z: 0, a: +neutrons[1], iso: '' }]) {
      const nuc = p && idx.get(p.z, p.a), k = nuc ? stateForLabel(nuc, p.iso) : -1;
      if (k >= 0) return { z: p.z, a: p.a, k };
    }
    return null;
  }

  /* ---------------------------------------------------------------------
     Numbers as NDS prints them
     --------------------------------------------------------------------- */
  const UNIT_TEXT = { Y: 'y', D: 'd', H: 'h', M: 'min', MIN: 'min', S: 's', MS: 'ms', US: 'µs', NS: 'ns', PS: 'ps', FS: 'fs', AS: 'as', EV: 'eV', KEV: 'keV', MEV: 'MeV' };
  const QUALIFIER = { LT: '<', GT: '>', LE: '≤', GE: '≥', AP: '≈', CA: '', SY: '' };
  const QUALIFIER_NOTE = { CA: 'calculated', SY: 'from systematics' };

  /** A number as it is read: ".0277" is 0.0277, and "980." and "8.E-5" need no point. (It says there that the figures are all
      known; beside a unit it is the end of a sentence.) */
  const pointed = (s) => String(s).trim().replace(/^([-+]?)\.(?=\d)/, (_, sign) => `${sign}0.`).replace(/^([-+]?\d+)\.(?=$|E)/i, '$1');

  /** 1.0E-5 -> 1.0×10⁻⁵, as the Nuclear Data Sheets would set it. */
  function expText(s) {
    return pointed(s).replace(/(\d)E([+-]?)(\d+)/gi, (_, d, sign, e) => `${d}×10${sup((sign === '-' ? '-' : '') + String(+e))}`);
  }

  /**
   * A value with its uncertainty, split for display: 2822.81 and "21", or
   * 0.28 with +21 −14, or 35 with the qualifier "<".
   *
   * @returns {{value: string, unc: string, plus: string, minus: string, q: string, note: string}}
   */
  function valueParts(value, unc) {
    const v = String(value || '').trim();
    const u = String(unc || '').trim().toUpperCase();
    const out = { value: expText(v), unc: '', plus: '', minus: '', q: '', note: '' };
    if (!u) return out;
    if (/^\d+$/.test(u)) out.unc = u;
    else if (/^\+\d+-\d+$/.test(u)) { const m = /^\+(\d+)-(\d+)$/.exec(u); out.plus = m[1]; out.minus = m[2]; }
    else if (/^-\d+\+\d+$/.test(u)) { const m = /^-(\d+)\+(\d+)$/.exec(u); out.plus = m[2]; out.minus = m[1]; }
    else if (QUALIFIER[u] !== undefined) { out.q = QUALIFIER[u]; out.note = QUALIFIER_NOTE[u] || ''; }
    return out;
  }

  /**
   * An energy as the file writes it, "1332.508" or "108+X", without a power
   * of ten that only moves its point: "8355734E-9", the isomer of 229Th, is
   * 0.008355734, to the same last figure, which an uncertainty beside it is
   * one of. "3.1E3" by itself is 3100, and stays as it is beside one.
   */
  function energyText(text, unc) {
    const t = String(text === undefined || text === null ? '' : text).trim();
    const m = /^(\d+)(?:\.(\d*))?E([+-]?\d+)$/i.exec(t);
    if (!m) return pointed(t);
    const digits = m[1] + (m[2] || ''), at = m[1].length + Number(m[3]);
    if (at < -5 || (unc && Number(m[3]) > 0)) return t;
    if (at <= 0) return `0.${'0'.repeat(-at)}${digits}`;
    return at < digits.length ? `${digits.slice(0, at)}.${digits.slice(at)}` : digits.padEnd(at, '0');
  }

  /** The absolute uncertainty of a value, as a readable ± string, for a tooltip. */
  function uncertaintyText(value, unc) {
    const u = P.uncertainty(value, unc);
    if (!u) return '';
    const f = (x) => String(+x.toPrecision(3));
    if (u.abs !== undefined) return `± ${f(u.abs)}`;
    if (u.plus !== undefined) return `+${f(u.plus)} −${f(u.minus)}`;
    return QUALIFIER_NOTE[u.q] || '';
  }

  /** A half-life as the file gives it: '1925.28 d', with its uncertainty and qualifier. */
  function halfLifeParts(st) {
    if (!st) return { value: '', unit: '', unc: '', plus: '', minus: '', q: '', note: '', unknown: true };
    if (st.st) return { value: 'stable', unit: '', unc: '', plus: '', minus: '', q: '', note: '', stable: true };
    const t = String(st.t || '').trim();
    const m = /^([<>~]?)\s*([0-9.]+(?:[Ee][+-]?\d+)?)\s*([A-Za-z]+)\s*(\?)?/.exec(t);
    if (!m) return { value: t || '', unit: '', unc: '', plus: '', minus: '', q: '', note: '', unknown: true };
    const parts = valueParts(m[2], st.dt);
    const unit = UNIT_TEXT[m[3].toUpperCase()] || m[3].toLowerCase();
    if (m[1] === '>' || m[1] === '<') parts.q = m[1];
    if (m[1] === '~') parts.q = '≈';
    return Object.assign(parts, { unit, doubtful: !!m[4] });
  }

  /* The sign of what is the less the larger a value is, its share or its inverse: of a limit, the other way round. */
  const TURNED = { '<': '>', '>': '<', '≤': '≥', '≥': '≤', '≈': '≈' };
  const turnedSign = (sign) => TURNED[sign] || '';

  /**
   * How the half-life of a state in seconds is known, as the sign before it:
   * '>' for one that is only known to be more, and '' for one that is given
   * as a number. A level's width is the less the longer the level lives: one
   * of less than 300 keV is a half-life of more than 1.5E-21 s.
   */
  function lifeSign(st) {
    const { q } = halfLifeParts(st);
    return st && st.w ? turnedSign(q) : q;
  }

  /**
   * The uncertainty of a half-life as a part of it: 0.003 for "30.08 Y" with
   * "9". The larger of two that are not alike, and NaN where the file gives
   * none in figures.
   */
  function halfLifeError(st) {
    const m = /^(\d*\.?\d*(?:E[+-]?\d+)?)\s/i.exec(String((st && st.t) || '').trim());
    const u = m && P.uncertainty(m[1], st.dt), v = m ? Number(m[1]) : NaN;
    const abs = u ? u.abs ?? Math.max(u.plus, u.minus) : NaN;
    return v > 0 && abs >= 0 ? abs / v : NaN;
  }

  /** '1925.28 d' in plain text, uncertainty after it: for tooltips, cells and CSV. */
  function halfLifeText(st, withUnc) {
    const p = halfLifeParts(st);
    if (p.stable) return 'stable';
    if (p.unknown) return p.value ? p.value : 'unknown';
    let s = `${p.q ? p.q + ' ' : ''}${p.value} ${p.unit}${p.doubtful ? ' ?' : ''}`;
    if (withUnc) {
      if (p.unc) s += ` ${p.unc}`;
      else if (p.plus) s += ` +${p.plus}−${p.minus}`;
    }
    return s;
  }

  /** The half-life in a unit a reader can compare: 1925.28 d is also 5.271 y. */
  function halfLifeAlt(st) {
    if (!st || st.st || !(st.ts > 0)) return '';
    const s = st.ts;
    const f = (x) => String(+x.toPrecision(4));
    if (st.w) return `T½ ${lifeSign(st) || '≈'} ${expText(s.toExponential(2))} s from the width`;
    if (s >= YEAR_S) return `${expText(f(s / YEAR_S))} y`;
    if (s >= 86400) return `${f(s / 86400)} d`;
    if (s >= 3600) return `${f(s / 3600)} h`;
    if (s >= 60) return `${f(s / 60)} min`;
    if (s >= 1) return `${f(s)} s`;
    return `${expText(s.toExponential(3))} s`;
  }

  /** A short half-life for a chart cell: at most about eight characters. */
  function halfLifeShort(st) {
    if (!st) return '';
    if (st.st) return 'stable';
    const p = halfLifeParts(st);
    if (p.unknown) return '';
    let v = p.value;
    const num = Number(String(st.t).trim().split(/\s+/)[0]);
    if (Number.isFinite(num)) {
      const a = Math.abs(num);
      v = a >= 1e5 || (a > 0 && a < 1e-3) ? expText(num.toExponential(1).replace(/\.0e/, 'e')) : String(+num.toPrecision(3));
    }
    return `${p.q && p.q !== '≈' ? p.q : ''}${v} ${p.unit}`;
  }

  /* ---------------------------------------------------------------------
     Decay modes
     --------------------------------------------------------------------- */
  const MODE_TEXT = {
    'B-': 'β⁻', 'B+': 'β⁺', EC: 'EC', 'EC+B+': 'ε', A: 'α', IT: 'IT', SF: 'SF', P: 'p', '2P': '2p', N: 'n', '2N': '2n',
    D: 'd', '3H': 't', '3HE': '³He', '2B-': '2β⁻', '2B+': '2β⁺', '2EC': '2ε',
  };

  /** 'B-2N' -> 'β⁻2n', 'ECP' -> 'εp', '14C' -> '¹⁴C'. */
  function modeText(mode) {
    const m = String(mode || '').toUpperCase();
    if (MODE_TEXT[m]) return MODE_TEXT[m];
    let r = /^(EC\+B\+|B-|B\+|EC)(.+)$/.exec(m);
    if (r) {
      const head = r[1] === 'EC+B+' || r[1] === 'EC' ? 'ε' : MODE_TEXT[r[1]];
      return head + r[2].replace(/A/g, 'α').replace(/N/g, 'n').replace(/P/g, 'p').replace(/D/g, 'd').replace(/T/g, 't');
    }
    r = /^(\d{1,2})([A-Z]{1,2})$/.exec(m);
    if (r) { const el = ELEMENTS.find(([s]) => s.toUpperCase() === r[2]); return sup(r[1]) + (el ? el[0] : r[2]); }
    return m;
  }

  /** What a mode means, in words. */
  const MODE_MEANING = {
    'B-': 'beta-minus decay', 'EC+B+': 'electron capture and beta-plus decay together', EC: 'electron capture',
    'B+': 'beta-plus decay', A: 'alpha decay', IT: 'isomeric transition (gamma decay or internal conversion)',
    SF: 'spontaneous fission', P: 'proton emission', '2P': 'two-proton emission', N: 'neutron emission',
    '2N': 'two-neutron emission', '2B-': 'double beta-minus decay', '2B+': 'double beta-plus decay', '2EC': 'double electron capture',
    D: 'deuteron emission', '3H': 'triton emission', '3HE': 'helium-3 emission',
  };
  /* What comes out after a beta decay, by its letter, and how many of them by the figure before it. */
  const DELAYED = { N: 'neutron', P: 'proton', A: 'alpha', D: 'deuteron', T: 'triton', '3H': 'triton' };
  const COUNT_WORDS = { 2: 'two-', 3: 'three-', 4: 'four-', 5: 'five-', 6: 'six-', 7: 'seven-' };
  function modeMeaning(mode) {
    const m = String(mode || '').toUpperCase();
    if (MODE_MEANING[m]) return MODE_MEANING[m];
    const sh = P.modeShift(m);
    if (sh && sh.delayed) {
      const what = /^(EC\+B\+|B-|B\+|EC)(.*)$/.exec(m) || [m, '', ''];
      const after = { 'B-': 'beta-minus', 'B+': 'beta-plus' }[what[1]] || 'electron-capture';
      if (sh.fission) return `fission after ${{ 'B-': 'beta-minus decay', 'B+': 'beta-plus decay' }[what[1]] || 'electron capture'}`;
      /* "2N" is two neutrons, "NA" a neutron and an alpha particle. */
      const parts = [];
      for (let rest = what[2]; rest;) {
        const r = /^(3H|(\d?)([NPADT]))/.exec(rest);
        if (!r) return `${after}-delayed emission`;
        parts.push(r[1] === '3H' ? DELAYED['3H'] : `${COUNT_WORDS[r[2]] || ''}${DELAYED[r[3]]}`);
        rest = rest.slice(r[0].length);
      }
      return `${after}-delayed ${parts.join(' and ')} emission`;
    }
    if (sh && !sh.fission) return 'cluster emission';
    return '';
  }

  /* ---------------------------------------------------------------------
     Spoken
     --------------------------------------------------------------------- */
  /*
    A screen reader reads a raised figure as one on the line, "10 9 y", or
    not at all: a name for it says the power in words, and the signs and
    units with it.
  */
  const UNIT_WORDS = { y: 'year', d: 'day', h: 'hour', min: 'minute', s: 'second', ms: 'millisecond', 'µs': 'microsecond', ns: 'nanosecond', ps: 'picosecond', fs: 'femtosecond', as: 'attosecond' };
  const figures = (up) => up.split('').map((c) => (SUP_PLAIN[c] === '−' ? 'minus ' : SUP_PLAIN[c])).join('');
  /** A text of this module in words: "> 10⁹ y" is "more than 10 to the 9 years", "β⁻ 100 %" "beta minus 100 %". */
  function spoken(text) {
    return String(text ?? '')
      .replace(/\s*×\s*10([⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+)/g, (_, e) => ` times 10 to the ${figures(e)}`)
      .replace(/10([⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+)/g, (_, e) => `10 to the ${figures(e)}`)
      .replace(/β⁻/g, 'beta minus ').replace(/β⁺/g, 'beta plus ').replace(/α/g, 'alpha ').replace(/γ/g, 'gamma ').replace(/ε/g, 'electron capture ')
      .replace(/T½/g, 'half-life').replace(/Jπ/g, 'spin and parity ')
      .replace(/≥/g, 'at least').replace(/≤/g, 'at most').replace(/</g, 'less than ').replace(/>/g, 'more than ').replace(/≈/g, 'about ')
      .replace(/ – /g, ' to ').replace(/−/g, 'minus ')
      .replace(/(\d\+?) (y|d|h|min|s|ms|µs|ns|ps|fs|as)(?![\p{L}\d])/gu, (_, n, u) => `${n} ${UNIT_WORDS[u]}s`)
      .replace(/(^|[^\d.])1 (\w+)s(?!\w)/g, (m, before, u) => (Object.values(UNIT_WORDS).includes(u) ? `${before}1 ${u}` : m))
      .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ᵐ]/g, (c) => (SUP_PLAIN[c] === '−' ? '-' : SUP_PLAIN[c]))
      .replace(/ {2,}/g, ' ').replace(/ ([,;.)])/g, '$1').trim();
  }

  const LIMIT_OPS = new Set(['<', '>', '<=', '>=', 'LT', 'GT', 'LE', 'GE']);
  const isLimit = (op) => !!op && LIMIT_OPS.has(op);
  const SIGN = { __proto__: null, '<': '<', '>': '>', '<=': '≤', '>=': '≥', LT: '<', GT: '>', LE: '≤', GE: '≥', '~': '≈', AP: '≈' };
  /** How a share is known, "LT" or "<=" as the file and the reader have it, as the sign before it: '' for one given as a number. */
  const signOf = (op) => SIGN[op] || '';
  /** A branch share with the sign of its limit, if it is one: "≤ 20 %". */
  function sharePct(p, op) {
    const sign = signOf(op);
    return `${sign ? sign + ' ' : ''}${pctText(p)}`;
  }

  /** A branch percentage: 100 %, 99.84 %, 5.45×10⁻⁵ %. */
  function pctText(p) {
    if (p === null || p === undefined || !Number.isFinite(p)) return '?';
    if (p === 0) return '0 %';
    const a = Math.abs(p);
    if (a >= 0.001) return `${String(+p.toPrecision(a >= 1 ? 4 : a >= 0.01 ? 3 : 2))} %`;
    return `${expText(p.toExponential(2).replace(/\.?0+e/, 'e'))} %`;
  }

  /** One decay mode as the file states it: 'β⁻ 99.84 % 4', 'α < 10×10⁻⁵ %', 'IT ?'. */
  function modeStated(dm) {
    const [mode, op, value, unc] = dm;
    const head = modeText(mode);
    if (value === '?' || value === '') return { mode: head, rel: '', value: '?', unc: '' };
    const parts = valueParts(value, unc);
    const rel = op === '=' ? '' : signOf(op) || op;
    return { mode: head, rel, value: parts.value, unc: parts.unc || (parts.plus ? `+${parts.plus}−${parts.minus}` : '') };
  }

  /** The largest branch of a state, for colouring by decay mode. */
  function primaryMode(st) {
    if (!st) return 'unknown';
    if (st.st) return 'stable';
    let best = null;
    for (const b of st.br || []) {
      const p = b[1] === null ? -1 : b[1];
      if (!best || p > best.p) best = { m: b[0], p };
    }
    if (!best) return 'unknown';
    return modeFamily(best.m);
  }

  /** The colour family of a mode. */
  function modeFamily(mode) {
    const sh = P.modeShift(mode);
    if (!sh) return 'other';
    if (sh.fission && !sh.delayed) return 'sf';
    if (sh.family === 'B-' || sh.family === '2B-') return 'bm';
    if (sh.family === 'EC' || sh.family === '2EC') return 'ec';
    if (sh.family === 'IT') return 'it';
    if (sh.family === 'A') return 'a';
    if (sh.family === 'P' || sh.family === '2P') return 'p';
    if (sh.family === 'N' || sh.family === '2N') return 'n';
    return 'other';
  }

  /* ---------------------------------------------------------------------
     Colours. Half-life: eleven classes on a warm sequential ramp whose
     lightness only ever moves one way, longest-lived darkest on the light
     theme; the dark theme flips the anchor so the long-lived end is the
     light one and the short-lived end recedes into the dark page. Stable is
     its own colour off the end of the ramp. Checked with the dataviz
     validator: adjacent steps 0.062 apart in OKLCH lightness (0.060 dark),
     stable 15.6 (light) / 12.2 (dark) OKLab ΔE×100 from the longest class.
     --------------------------------------------------------------------- */
  const HALF_LIFE_CLASSES = [
    { min: 1e9 * YEAR_S, label: '> 10⁹ y' },
    { min: 1e6 * YEAR_S, label: '10⁶ – 10⁹ y' },
    { min: 1e3 * YEAR_S, label: '10³ – 10⁶ y' },
    { min: YEAR_S, label: '1 – 10³ y' },
    { min: 86400, label: '1 d – 1 y' },
    { min: 3600, label: '1 h – 1 d' },
    { min: 60, label: '1 min – 1 h' },
    { min: 1, label: '1 s – 1 min' },
    { min: 1e-3, label: '1 ms – 1 s' },
    { min: 1e-6, label: '1 µs – 1 ms' },
    { min: 0, label: '< 1 µs' },
  ];
  const PALETTE = {
    light: {
      halfLife: ['#3a1463', '#5b1b6d', '#7e216e', '#a12968', '#c2355c', '#e04746', '#f0673f', '#fc863e', '#ffa954', '#feca73', '#ffe890'],
      stable: '#13171c', unknown: '#c2c9d1', missing: '#dbe0e6',
      /* decay modes: the documented categorical slots, assigned by search over
         the pairs that touch on the chart; see the note in ensdf.css */
      mode: { stable: '#13171c', bm: '#2975d2', ec: '#e87ba4', a: '#eda100', sf: '#008300', p: '#4a3aa7', n: '#1baf7a', it: '#eb6834', other: '#eb6834', unknown: '#c2c9d1' },
      seq: ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#1c5cab', '#104281', '#0d366b'],
      /* Diverging arms run from the midpoint outwards: blue steps 250/400/550/700
         of the documented ramp, and a red arm matched to them step for step in
         OKLCH lightness (0.76, 0.62, 0.48, 0.34) at hue 27. */
      div: { neg: ['#86b6ef', '#3987e5', '#1c5cab', '#0d366b'], mid: '#f0efec', pos: ['#f59389', '#d7584f', '#9e342e', '#681110'] },
    },
    dark: {
      halfLife: ['#ffe890', '#fecf82', '#feb570', '#fc9a63', '#fd7a54', '#f65b58', '#dc4e71', '#be4581', '#9d3f8b', '#7b3c8e', '#593888'],
      stable: '#f5f7f9', unknown: '#4d5661', missing: '#2c343d',
      mode: { stable: '#f5f7f9', bm: '#3987e5', ec: '#d55181', a: '#c98500', sf: '#008300', p: '#9085e9', n: '#199e70', it: '#d95926', other: '#d95926', unknown: '#4d5661' },
      seq: ['#0d366b', '#104281', '#184f95', '#1c5cab', '#2a78d6', '#5598e7', '#86b6ef', '#b7d3f6'],
      /* Dark: the anchor flips, so the arms grow lighter away from a dark midpoint. */
      div: { neg: ['#184f95', '#2a78d6', '#6da7ec', '#b7d3f6'], mid: '#383835', pos: ['#892c27', '#c74941', '#e5857a', '#febeb6'] },
    },
  };
  const MODE_LEGEND = [
    ['stable', 'stable'], ['bm', 'β⁻'], ['ec', 'ε, β⁺'], ['a', 'α'], ['sf', 'fission'], ['p', 'p, 2p'], ['n', 'n, 2n'], ['other', 'other'], ['unknown', 'not known'],
  ];

  function halfLifeClass(st) {
    if (!st) return -1;
    if (st.st) return -2;
    if (!(st.ts >= 0)) return -1;
    for (let i = 0; i < HALF_LIFE_CLASSES.length; i++) if (st.ts >= HALF_LIFE_CLASSES[i].min) return i;
    return HALF_LIFE_CLASSES.length - 1;
  }

  function halfLifeColour(st, theme) {
    const pal = PALETTE[theme === 'dark' ? 'dark' : 'light'];
    const c = halfLifeClass(st);
    if (c === -2) return pal.stable;
    if (c === -1) return pal.unknown;
    return pal.halfLife[c];
  }

  /* sRGB <-> OKLab, for interpolating the continuous scales evenly. */
  const s2l = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const l2s = (c) => { c = Math.max(0, Math.min(1, c)); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };
  function hexToLab(h) {
    const [r, g, b] = [1, 3, 5].map((i) => s2l(parseInt(h.slice(i, i + 2), 16) / 255));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  }
  function labToHex([L, A, B]) {
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
    const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
    return '#' + rgb.map((c) => Math.round(l2s(c) * 255).toString(16).padStart(2, '0')).join('');
  }
  const labCache = new Map();
  const lab = (h) => { let v = labCache.get(h); if (!v) { v = hexToLab(h); labCache.set(h, v); } return v; };

  /** A colour t of the way (0..1) along a list of stops. */
  function along(stops, t) {
    const x = Math.max(0, Math.min(1, t)) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(x));
    const f = x - i;
    const a = lab(stops[i]), b = lab(stops[i + 1]);
    return labToHex([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
  }

  /** Relative luminance, to choose ink or white for text laid on a fill. */
  function luminance(h) {
    const [r, g, b] = [1, 3, 5].map((i) => s2l(parseInt(h.slice(i, i + 2), 16) / 255));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  /* Text on a fill: the page's ink or white, whichever stands out the more; and black for the few fills in the middle on
     which neither has the 4.5 to 1 that small text is to have. */
  const INK = '#13171c', PAPER = '#ffffff', INK_L = luminance(INK);
  function inkOn(fill) {
    const l = luminance(fill);
    const ink = (l + 0.05) / (INK_L + 0.05), paper = 1.05 / (l + 0.05);
    if (Math.max(ink, paper) < 4.5) return '#000000';
    return ink > paper ? INK : PAPER;
  }
  /**
   * The colour of an edge about a fill that stands out from its ground by
   * less than 3 to 1: the fill's own, darker on a light ground and lighter on
   * a dark one, as far as it takes. '' for a fill that needs none.
   */
  function edgeOn(fill, ground) {
    const g = /^#[\da-f]{6}$/i.test(ground) ? luminance(ground) : 1;
    const apart = (c) => { const l = luminance(c); return (Math.max(l, g) + 0.05) / (Math.min(l, g) + 0.05); };
    if (apart(fill) >= 3) return '';
    const to = g > 0.18 ? '#000000' : '#ffffff';
    for (let t = 0.1; t < 1; t += 0.05) { const c = along([fill, to], t); if (apart(c) >= 3) return c; }
    return to;
  }

  /* ---------------------------------------------------------------------
     Colour modes of the chart. Each gives a value per nuclide (ground
     state), a colour for it and a legend.
     --------------------------------------------------------------------- */
  const num = (s) => P.num(s);
  /* A value of the nuclide's own, unless ensdf-derive.js has found that it cannot be right; and one that follows from
     its neighbours', which that file works out. */
  const ownQ = (field, i) => (n) => (n.q && !(n.off && n.off.has(field)) ? num(n.q[i]) : NaN);
  const fromNear = (field) => (n) => (n.dv && n.dv[field] !== undefined ? n.dv[field] : NaN);
  const COLOUR_MODES = {
    halflife: { label: 'Half-life', kind: 'class' },
    mode: { label: 'Decay mode', kind: 'category' },
    qb: { label: 'Q(β⁻)', unit: 'keV', kind: 'diverging', get: ownQ('qb', 0), q: true, note: 'Energy released in beta-minus decay of the ground state; negative where beta-minus decay cannot happen.' },
    qe: { label: 'Q(ε)', unit: 'keV', kind: 'diverging', get: fromNear('qe'), q: true, note: 'Energy released in electron capture of the ground state; negative where it cannot happen. Beta-plus decay needs 1022 keV of it.' },
    qa: { label: 'Q(α)', unit: 'keV', kind: 'diverging', get: ownQ('qa', 6), q: true, note: 'Energy released in alpha decay of the ground state; positive where alpha decay is energetically possible.' },
    q2b: { label: 'Q(2β⁻)', unit: 'keV', kind: 'diverging', get: fromNear('q2b'), q: true, note: 'Energy released in two beta-minus decays, one after the other or both at once.' },
    qbn: { label: 'Q(β⁻n)', unit: 'keV', kind: 'diverging', get: fromNear('qbn'), q: true, note: 'Energy left over for a neutron after beta-minus decay; positive where delayed neutrons can be given off.' },
    sn: { label: 'S(n)', unit: 'keV', kind: 'diverging', get: ownQ('sn', 2), q: true, note: 'Neutron separation energy; negative beyond the neutron drip line.' },
    sp: { label: 'S(p)', unit: 'keV', kind: 'diverging', get: ownQ('sp', 4), q: true, note: 'Proton separation energy; negative beyond the proton drip line.' },
    s2n: { label: 'S(2n)', unit: 'keV', kind: 'diverging', get: fromNear('s2n'), q: true, note: 'Energy it takes to remove two neutrons. It falls where a neutron shell is filled: past N = 50, 82 and 126.' },
    s2p: { label: 'S(2p)', unit: 'keV', kind: 'diverging', get: fromNear('s2p'), q: true, note: 'Energy it takes to remove two protons. It falls where a proton shell is filled: past Z = 28, 50 and 82.' },
    e2: { label: 'E(2⁺₁)', unit: 'keV', kind: 'log', get: (n) => (n.e2 ? num(n.e2) : NaN), note: 'Energy of the first 2⁺ level, for even-even nuclides.' },
    year: { label: 'Evaluation date', unit: '', kind: 'linear', get: (n) => (n.ev && /^\d{6}$/.test(n.ev[1]) ? +n.ev[1].slice(0, 4) + (+n.ev[1].slice(4) - 0.5) / 12 : NaN), note: 'When the adopted data set was last entered in ENSDF.' },
  };

  /**
   * The domain of a continuous colour mode over the loaded nuclides: the 2nd
   * and 98th percentiles, so a handful of extreme values do not flatten the
   * rest; symmetric about zero for the diverging ones.
   */
  function scaleDomain(mode, list) {
    const spec = COLOUR_MODES[mode];
    const vals = list.map(spec.get).filter((v) => Number.isFinite(v) && (spec.kind !== 'log' || v > 0)).sort((a, b) => a - b);
    if (!vals.length) return null;
    const q = (p) => vals[Math.min(vals.length - 1, Math.max(0, Math.round(p * (vals.length - 1))))];
    let lo = q(0.02), hi = q(0.98);
    if (spec.kind === 'diverging') { const m = Math.max(Math.abs(lo), Math.abs(hi)); lo = -m; hi = m; }
    if (spec.kind === 'log') { lo = Math.log10(Math.max(lo, 1e-3)); hi = Math.log10(hi); }
    if (spec.kind === 'linear') { lo = Math.floor(q(0.02)); hi = vals[vals.length - 1]; }
    if (hi === lo) hi = lo + 1;
    return { lo, hi, kind: spec.kind };
  }

  function scaleColour(domain, v, theme) {
    const pal = PALETTE[theme === 'dark' ? 'dark' : 'light'];
    if (!domain || !Number.isFinite(v)) return pal.unknown;
    if (domain.kind === 'diverging') {
      const t = v / domain.hi;
      if (t >= 0) return along([pal.div.mid, ...pal.div.pos], Math.min(1, t));
      return along([pal.div.mid, ...pal.div.neg], Math.min(1, -t));
    }
    const x = domain.kind === 'log' ? Math.log10(Math.max(v, 1e-3)) : v;
    return along(pal.seq, (x - domain.lo) / (domain.hi - domain.lo));
  }

  /** The fill of a nuclide under a colour mode. */
  function nuclideColour(n, mode, domain, theme) {
    const pal = PALETTE[theme === 'dark' ? 'dark' : 'light'];
    const g = n.s && n.s[0];
    if (!g) return pal.missing;
    if (mode === 'halflife') return halfLifeColour(g, theme);
    if (mode === 'mode') return pal.mode[primaryMode(g)] || pal.mode.other;
    return scaleColour(domain, COLOUR_MODES[mode].get(n), theme);
  }

  /* ---------------------------------------------------------------------
     The decay chain
     --------------------------------------------------------------------- */

  /*
    A row of st.br has a mark where the adopted level does not state the
    branch: ASSUMED, by the reader, or 2, given by the state's own decay data
    set.
  */
  const ASSUMED = 1;

  /* A limit that a share is at least, and not one that it is at most. */
  const isLower = (op) => /^(>|G)/.test(op || '');

  /*
    What each branch of a state counts as where decays are counted, in
    percent: all of them together never more than all decays. A percentage is
    itself. One that is only a limit is no measurement of a share: it counts
    as far as the others leave room, the lower limits before the upper ones,
    so that 91mY's "< 1.5 %" of beta-minus decay beside 100 % of isomeric
    transition is nothing. What is then left goes the one way that has no
    percentage, or no more than a lower limit, where there is one such alone:
    185Pb, alpha 34 % and electron capture with no figure. Of two, which of
    them has how much nobody has said, and what they would have is counted
    nowhere.
  */
  function branchCounts(br) {
    const given = br.reduce((t, b) => t + (b[1] === null || isLimit(b[4]) ? 0 : b[1]), 0);
    const scale = given > 100 ? 100 / given : 1;
    const out = br.map((b) => (b[1] === null || isLimit(b[4]) ? 0 : b[1] * scale));
    let left = Math.max(0, 100 - given);
    for (const lower of [true, false]) {
      const some = br.map((b, i) => i).filter((i) => br[i][1] > 0 && isLimit(br[i][4]) && isLower(br[i][4]) === lower);
      const sum = some.reduce((t, i) => t + br[i][1], 0), k = sum > left ? left / sum : 1;
      for (const i of some) out[i] = br[i][1] * k;
      left = Math.max(0, left - sum);
    }
    const open = br.map((b, i) => i).filter((i) => br[i][1] === null || isLower(br[i][4]));
    if (open.length === 1) out[open[0]] += left;
    return out;
  }

  /**
   * The ways a state decays by whose percentage is not given as a value: only
   * a limit, or none at all.
   *
   * @returns {Array<{mode: string, stated: number|null, op: string, counts: number}>}
   *   stated: the limit in percent, or null; op: which limit; counts: the
   *   percentage it counts as where decays are counted
   */
  function countedAs(st) {
    const br = (st && st.br) || [], counts = branchCounts(br);
    return br.map((b, i) => ({ mode: b[0], stated: b[1], op: b[4] || '', counts: counts[i] })).filter((b) => b.stated === null || isLimit(b.op));
  }

  /* The branches of a state as [mode, percent or null, targets, inferred,
     limit, counts]. Branches that add up to more than 100 % are scaled down
     to it -- but only the ones given as values: "%A=100, %SF<=20" is alpha
     at least 80 %, not 83 %, and the limit stays a limit. counts is what the
     branch counts as in a calculation (branchCounts()). Those under
     minBranch are dropped. */
  function stateBranches(st, minBranch) {
    const br = st.br || [];
    const counts = branchCounts(br);
    const total = br.reduce((t, b) => t + (b[1] === null || isLimit(b[4]) ? 0 : b[1]), 0);
    const scale = total > 100 ? 100 / total : 1;
    const out = [];
    for (const [i, [mode, pct, targets, mark, op]] of br.entries()) {
      const limit = isLimit(op) ? op : '';
      const p = pct === null ? null : (limit ? pct : pct * scale);
      if (p !== null && minBranch && p < minBranch) continue;
      /* Where a branch lands is kept to six digits; rounded shares that
         miss 1 by a little would lose decays (234Th's add up to 0.99999957). */
      const sum = targets.reduce((t, x) => t + x[3], 0);
      const tg = sum !== 1 && Math.abs(sum - 1) < 1e-3 ? targets.map((x) => [x[0], x[1], x[2], x[3] / sum]) : targets;
      out.push([mode, p, tg, mark === ASSUMED, limit, counts[i]]);
    }
    return out;
  }
  /** How many of a state's branches minBranch leaves out of a chain. */
  const branchesUnder = (st, minBranch) => (st && st.br ? st.br.length - stateBranches(st, minBranch).length : 0);

  /*
    The branches the other way round: for every state, the states whose
    decays land in it, as the file gives them -- {z, a, k} of the parent,
    its mode, its percentage (null where none is given), the share of that
    branch that lands in this state, the limit sign and whether the branch
    is one the reader inferred. Worked out once for each database and kept.
  */
  const PARENTS = new WeakMap();
  function parentIndex(idx) {
    let map = PARENTS.get(idx);
    if (map) return map;
    map = new Map();
    for (const n of idx.list) {
      (n.s || []).forEach((st, k) => {
        for (const [mode, pct, targets, mark, op] of st.br || []) {
          for (const [z2, a2, k2, f] of targets) {
            if (k2 < 0) continue;
            const tk = `${z2},${a2},${k2}`;
            if (!map.has(tk)) map.set(tk, []);
            map.get(tk).push({ z: n.z, a: n.a, k, mode, pct, f, op: op || '', inferred: mark === ASSUMED });
          }
        }
      });
    }
    PARENTS.set(idx, map);
    return map;
  }

  /**
   * The states that decay straight to state k of (z, a): 230Th by alpha,
   * 226Fr by beta-minus and 226Ac by electron capture to 226Ra.
   *
   * @returns {Array<{z: number, a: number, k: number, mode: string, pct: number|null,
   *   f: number, op: string, inferred: boolean}>} f is the share of the
   *   parent's branch that lands in this state, so pct * f is the share of
   *   the parent's decays.
   */
  function parentsOf(idx, z, a, k) {
    return parentIndex(idx).get(`${z},${a},${k}`) || [];
  }

  /**
   * Every nuclide and state below a starting state, and the branches
   * between them -- or, with `up`, every state above it: the states whose
   * decays come to it, directly or through others.
   *
   * Branch fractions come from the summary, where the reader already worked
   * out which isomer of the daughter each branch lands in. A member that
   * lives less than `minHalfLifeS` -- nuclide or isomer, but never the state
   * the chain starts from and never a stable one -- is left out, and the
   * chain goes straight on to wherever it decays: with members under a year
   * left out, 238U goes to 234U, 226Ra to 210Pb and 210Pb to 206Pb.
   * `minIsomerS` does the same for isomers alone: 109Cd feeds the 40 s isomer
   * of 109Ag, which is real, but in a chain it can be one box too many.
   * exits() and addEdge() say how the shares and arrows come out.
   *
   * Going up, the same rules make the same arrows: a member's arrows are
   * its own branches, by the same settings, but only those that lead on to
   * the start -- 226Ac goes to 226Ra by its 17 % of electron capture, and
   * its beta-minus branch to 226Th, which never reaches 226Ra, is not
   * drawn. A member's `cum` is then the share of its own decays that reach
   * the start, and its `depth` the most steps it takes to get there. Every
   * state that feeds a member is itself a member, so a decay worked over
   * the chain is exact for every member of it.
   *
   * @param {Object} idx - index()
   * @param {number} z
   * @param {number} a
   * @param {number} k - state index of the start
   * @param {{minHalfLifeS?: number, minIsomerS?: number, minBranch?: number, maxNodes?: number, up?: boolean, also?: Array<[number, number, number]>}} [opt]
   *   the shortest half-life, in seconds, a member (any member, or isomers
   *   alone) must have to be drawn, 0 for all; minBranch is a percentage of
   *   the parent's decays below which a branch is left out; up for the
   *   states above the start instead of below it. also: more states to
   *   start from, going down, each [z, a, k]: what several nuclides decay to,
   *   put together, where a `cum` has no meaning. None of them is left out.
   * @returns {{nodes: Array, edges: Array, root: Object, truncated: boolean, up: boolean,
   *   leftOut: Array}} nodes in the order the decays run; leftOut, going up,
   *   every state above the start that the half-life setting left out
   *   (going down they are in the arrows' `skipped`).
   */
  function buildChain(idx, z, a, k, opt = {}) {
    const up = !!opt.up;
    const minHalfLifeS = opt.minHalfLifeS || 0;
    const minIsomerS = opt.minIsomerS || 0;
    const minBranch = opt.minBranch || 0;
    const maxNodes = opt.maxNodes || 400;
    const nodes = new Map();
    const edges = new Map();
    let truncated = false;

    const key = (zz, aa, kk) => `${zz},${aa},${kk}`;
    function node(zz, aa, kk) {
      const kkey = key(zz, aa, kk);
      let nd = nodes.get(kkey);
      if (!nd) {
        const nuc = idx.get(zz, aa);
        const st = nuc && kk >= 0 ? nuc.s[kk] : null;
        nd = { key: kkey, z: zz, a: aa, k: kk, nuc, st, kind: st ? 'state' : 'missing', cum: 0, depth: 0, out: [], in: [] };
        nodes.set(kkey, nd);
      }
      return nd;
    }
    function fission(parent) {
      const kkey = `SF:${parent.key}`;
      let nd = nodes.get(kkey);
      if (!nd) {
        nd = { key: kkey, z: parent.z, a: parent.a, k: -1, nuc: null, st: null, kind: 'fission', cum: 0, depth: 0, out: [], in: [], parent: parent.key };
        nodes.set(kkey, nd);
      }
      return nd;
    }

    const branches = (st) => stateBranches(st, minBranch);
    const starts = new Set([key(z, a, k), ...(opt.also || []).map((s) => key(...s))]);

    /* A state the chain leaves out, as {nuc, st}, or null for one it draws.
       A half-life that is not known does not reach the threshold. */
    function leftOut(zz, aa, kk) {
      if (starts.has(key(zz, aa, kk))) return null;
      const nuc = idx.get(zz, aa);
      const st = nuc && kk >= 0 ? nuc.s[kk] : null;
      if (!st || st.st || !(st.br || []).length) return null;
      const min = Math.max(minHalfLifeS, kk > 0 ? minIsomerS : 0);
      return min > 0 && !(st.ts >= min) ? { nuc, st } : null;
    }

    /*
      Where the decays of a left-out state come to rest: every branch it has
      is followed, through any other left-out states, to the drawn states --
      or fission -- that it reaches, the share of a route being the product of
      the branches along it. With members under an hour left out, 234mPa
      sends 99.84 % of its decays to 234U and 0.16 % by IT to 234Pa, so 234Th
      reaches 234U by 99.85 % x 99.84 % = 99.69 %. Worked out once for each
      left-out state and kept, not route by route: in a chain of neutron-rich
      nuclides, each with its beta-delayed neutrons, the routes run to
      millions.

      Entries {to, f, c, more, it, steps, main, mainF, limit, inferred}: to
      is the state reached ({z, a, k}), null for fission; f the fraction of
      the left-out state's decays known to get there, c the one that counts
      in a calculation (branchCounts()), and more whether some of
      the way has no percentage, so that it may be more -- 131mSn's IT is
      listed without one, and must not make all of 131In's decays to 131Sn
      unknown; it whether every step was an IT, so that the route stays in
      one nuclide; steps every left-out state on the way, main the likeliest
      single route and mainF its fraction; limit a limit (<, <=) met on the
      way; inferred whether a step other than an IT is one the reader
      assumed. A step {key, name, t, e, mode, inferred} is a left-out state
      and how it decayed.
    */
    const exitMemo = new Map();
    function exits(zz, aa, kk, lo) {
      const skey = key(zz, aa, kk);
      /* null while being worked out: a cycle, which real data never has. */
      if (exitMemo.has(skey)) return exitMemo.get(skey) || [];
      exitMemo.set(skey, null);
      const out = new Map();
      const put = (x) => {
        const mk = `${x.to ? key(x.to.z, x.to.a, x.to.k) : 'SF'}|${x.it}`;
        const y = out.get(mk);
        if (!y) { out.set(mk, x); return; }
        y.f += x.f;
        y.c += x.c;
        y.more = y.more || x.more;
        for (const s of x.steps) if (!y.steps.some((t) => t.key === s.key)) y.steps.push(s);
        if (x.mainF > y.mainF) { y.main = x.main; y.mainF = x.mainF; }
        y.limit = y.limit || x.limit;
        y.inferred = y.inferred || x.inferred;
      };
      for (const [mode, p, targets, inf, lim, counts] of branches(lo.st)) {
        /* A branch with no percentage adds nothing known, and makes it "more". */
        const fp = p === null ? 0 : p / 100, cp = counts / 100;
        const unknown = p === null;
        const step = { key: skey, name: plainName(zz, aa, kk, lo.nuc), t: halfLifeShort(lo.st), e: lo.st.e, mode, inferred: inf };
        const turned = mode !== 'IT' && inf;
        if (!targets.length) {
          put({ to: null, f: fp, c: cp, more: unknown, it: false, steps: [step], main: [step], mainF: fp, limit: lim, inferred: turned });
          continue;
        }
        for (const [z2, a2, k2, g] of targets) {
          const lo2 = leftOut(z2, a2, k2);
          if (!lo2) {
            put({ to: { z: z2, a: a2, k: k2 }, f: fp * g, c: cp * g, more: unknown, it: mode === 'IT', steps: [step], main: [step], mainF: fp * g, limit: lim, inferred: turned });
            continue;
          }
          for (const x of exits(z2, a2, k2, lo2)) {
            put({
              to: x.to, f: fp * g * x.f, c: cp * g * x.c, more: unknown || x.more, it: mode === 'IT' && x.it,
              steps: [step, ...x.steps.filter((t) => t.key !== skey)], main: [step, ...x.main], mainF: fp * g * x.mainF,
              limit: lim || x.limit, inferred: turned || x.inferred,
            });
          }
        }
      }
      const list = [...out.values()];
      exitMemo.set(skey, list);
      return list;
    }

    const root = node(z, a, k);
    root.cum = 1;
    const leftOutAbove = [];
    if (!up) {
      const queue = [root, ...(opt.also || []).map((s) => node(...s))].filter((nd, i, all) => all.indexOf(nd) === i);
      const seen = new Set(starts);
      while (queue.length) {
        const nd = queue.shift();
        const st = nd.st;
        if (!st || st.st || nd.kind !== 'state') continue;
        for (const [mode, p, targets, inferred, limit, counts] of branches(st)) {
          if (!targets.length) {
            addEdge(nd, fission(nd), mode, p, 1, counts, inferred, null, limit);
            continue;
          }
          for (const [z2, a2, k2, g] of targets) {
            const lo = leftOut(z2, a2, k2);
            for (const x of lo ? exits(z2, a2, k2, lo) : [{ to: { z: z2, a: a2, k: k2 }, f: 1, c: 1, more: false, limit: '' }]) {
              let to;
              if (!x.to) to = fission(nd);
              else {
                if (nodes.size >= maxNodes && !nodes.has(key(x.to.z, x.to.a, x.to.k))) { truncated = true; continue; }
                to = node(x.to.z, x.to.a, x.to.k);
                if (!seen.has(to.key)) { seen.add(to.key); queue.push(to); }
              }
              addEdge(nd, to, mode, p, g * x.f, counts * g * x.c, inferred, lo ? x : null, limit || x.limit, g);
            }
          }
        }
      }
    } else {
      /*
        Going up: first every state whose decays reach the start, through
        any others, nearest first -- a parent counts only by a branch the
        settings keep. The members are those the half-life setting does not
        leave out, as many as the drawing allows, the nearest first; each
        gets the branches that go on to the start, through left-out states
        as going down. A branch that leads anywhere else is not drawn, and
        neither is fission. The nearest member on a member's way down is
        never farther from the start than it is, so a chain cut off at the
        far end has no member left hanging. A stable state is no parent,
        here as going down, though three keep a double-beta mode with no
        percentage (80Se, 136Ce, 198Pt).
      */
      const parents = parentIndex(idx);
      const above = new Set([root.key]);
      const found = [[z, a, k]];
      for (let i = 0; i < found.length; i++) {
        const [z1, a1, k1] = found[i];
        for (const p of parents.get(key(z1, a1, k1)) || []) {
          const pk = key(p.z, p.a, p.k);
          if (above.has(pk)) continue;
          const pst = idx.get(p.z, p.a).s[p.k];
          if (pst.st || !branches(pst).some((b) => b[2].some((t) => t[0] === z1 && t[1] === a1 && t[2] === k1))) continue;
          above.add(pk);
          found.push([p.z, p.a, p.k]);
        }
      }
      for (const [z1, a1, k1] of found.slice(1)) {
        const lo = leftOut(z1, a1, k1);
        if (!lo && nodes.size >= maxNodes) { truncated = true; break; }
        if (lo) leftOutAbove.push({ key: key(z1, a1, k1), name: plainName(z1, a1, k1, lo.nuc), t: halfLifeShort(lo.st), e: lo.st.e });
        else node(z1, a1, k1);
      }
      for (const nd of [...nodes.values()]) {
        if (nd === root) continue;
        for (const [mode, p, targets, inferred, limit, counts] of branches(nd.st)) {
          for (const [z2, a2, k2, g] of targets) {
            if (!above.has(key(z2, a2, k2))) continue;
            const lo = leftOut(z2, a2, k2);
            for (const x of lo ? exits(z2, a2, k2, lo) : [{ to: { z: z2, a: a2, k: k2 }, f: 1, c: 1, more: false, limit: '' }]) {
              const to = x.to && nodes.get(key(x.to.z, x.to.a, x.to.k));
              if (to) addEdge(nd, to, mode, p, g * x.f, counts * g * x.c, inferred, lo ? x : null, limit || x.limit, g);
            }
          }
        }
      }
    }

    /*
      One arrow per parent, daughter and first decay mode -- and one more for
      the routes that jumped over left-out states. A route whose left-out
      states were isomers that only de-excited (IT) lands in the nuclide the
      branch itself points at, and joins the plain arrow: 137Cs goes to 137Ba
      by one beta-minus arrow of 100 %, 94.7 % of it through 137mBa. Any other
      route points somewhere no single decay of the parent does -- 234Th to
      234U, two columns across -- and all such routes from one state to
      another make one arrow, which the drawing marks "via 234mPa". On an
      edge, `via` is the likeliest of those routes (its left-out states, in
      order; empty for a plain arrow), `skipped` every left-out state behind
      the arrow, that route's first, and `skippedPct` the share that went
      through them. The arrow is inferred -- dashed -- where its own branch
      is, or a step that moved it: an IT the reader assumed for a left-out
      isomer changes nothing the arrow says, so 234Pa to 234U stays a stated
      100 % although a fifth of it passes through 234mU, for which ENSDF
      gives no decay. A share is the sum of what is known; `more` says that
      part of the arrow had no percentage, so that the share is at least
      that, and it is null only where none of it is known. `counts` is the
      share that decays are counted by, in percent (branchCounts()).
    */
    function addEdge(from, to, mode, p, f, counts, branchInferred, x, limit, g = 1) {
      const jump = !!x && !x.it;
      const ekey = `${from.key}>${to.key}>${jump ? 'via' : mode}`;
      let e = edges.get(ekey);
      if (!e) {
        e = { key: ekey, from, to, mode, pct: 0, counts: 0, more: false, inferred: false, via: [], skipped: [], skippedPct: 0, skippedMore: false, limit: '', mainPct: -1 };
        edges.set(ekey, e);
        from.out.push(e);
        to.in.push(e);
      }
      const share = p === null ? 0 : p * f;
      const unknown = p === null || !!(x && x.more);
      e.pct += share;
      e.counts += counts;
      e.more = e.more || unknown;
      if (x) {
        e.skippedPct += share;
        e.skippedMore = e.skippedMore || unknown;
        if (jump) {
          const main = p === null ? 0 : p * g * x.mainF;
          if (main > e.mainPct) {
            e.mainPct = main;
            e.via = x.main;
            e.mode = mode;
          }
        }
        for (const s of x.steps) if (!e.skipped.some((t) => t.key === s.key)) e.skipped.push(s);
      }
      if (branchInferred || (x && x.inferred)) e.inferred = true;
      if (limit) e.limit = e.limit || limit;
    }
    for (const e of edges.values()) {
      if (e.more && !e.pct) { e.pct = null; e.more = false; }
      if (e.skippedMore && !e.skippedPct) { e.skippedPct = null; e.skippedMore = false; }
      if (e.via.length) e.skipped = e.via.concat(e.skipped.filter((s) => !e.via.some((v) => v.key === s.key)));
    }

    /*
      What each drawn state carries with it in secular equilibrium: the
      share of its decays that passes through each left-out state before
      coming to rest. A left-out state decays as fast as it is made, so each
      decay of the drawn state brings that share of the left-out state's
      decays -- and of the energy they give off -- with it. The shares are
      pushed down the left-out states in the order the decays run (each
      state's share is complete before it is passed on), a branch that is
      only a limit by what it counts as, and one with no percentage on the
      way is marked `more`.
    */
    const parseKey = (s) => s.split(',').map(Number);
    function carriedBy(st) {
      const flux = new Map();
      const add = (z2, a2, k2, f, more) => {
        const kk = key(z2, a2, k2);
        const x = flux.get(kk);
        if (x) { x.f += f; x.more = x.more || more; } else flux.set(kk, { key: kk, z: z2, a: a2, k: k2, f, more });
      };
      const known = (p, counts) => (p === null ? 0 : counts / 100);
      for (const [, p, targets, , , counts] of branches(st)) {
        for (const [z2, a2, k2, g] of targets) if (leftOut(z2, a2, k2)) add(z2, a2, k2, known(p, counts) * g, p === null);
      }
      if (!flux.size) return [];
      const order = [];
      const seen2 = new Set();
      const visit = (kk) => {
        if (seen2.has(kk)) return;
        seen2.add(kk);
        const lo = leftOut(...parseKey(kk));
        if (lo) for (const [, , targets] of branches(lo.st)) for (const [z2, a2, k2] of targets) if (leftOut(z2, a2, k2)) visit(key(z2, a2, k2));
        order.push(kk);
      };
      for (const kk of [...flux.keys()]) visit(kk);
      for (let i = order.length - 1; i >= 0; i--) {
        const x = flux.get(order[i]);
        const lo = x && leftOut(x.z, x.a, x.k);
        if (!lo) continue;
        for (const [, p, targets, , , counts] of branches(lo.st)) {
          for (const [z2, a2, k2, g] of targets) if (leftOut(z2, a2, k2)) add(z2, a2, k2, x.f * known(p, counts) * g, x.more || p === null);
        }
      }
      return [...flux.values()];
    }
    for (const nd of nodes.values()) nd.carried = nd.kind === 'state' && nd.st && !nd.st.st ? carriedBy(nd.st) : [];

    /* Cumulative fractions and generations, in topological order. A cycle
       cannot happen in real data; if one ever did, the nodes on it are
       simply left where they are. Going up, the order starts from the
       members nothing feeds, and the shares are worked from the start back
       up: what reaches the start from a member is what its arrows carry to
       members that reach it. */
    const indeg = new Map([...nodes.values()].map((n) => [n.key, n.in.length]));
    const order = [];
    const ready = up || opt.also ? [...nodes.values()].filter((n) => !n.in.length) : [root];
    if (!up && !opt.also) indeg.set(root.key, 0);
    while (ready.length) {
      const nd = ready.shift();
      order.push(nd);
      for (const e of nd.out) {
        if (!up) {
          if (e.pct !== null) e.to.cum += nd.cum * e.pct / 100;
          if (e.pct === null || e.more) e.to.cumUnknown = true;
          if (nd.cumUnknown) e.to.cumUnknown = true;
          /* Reached through a limit: the share uses the limit's value. */
          if (e.limit || nd.bounded) e.to.bounded = true;
          e.to.depth = Math.max(e.to.depth, nd.depth + 1);
        }
        const d = indeg.get(e.to.key) - 1;
        indeg.set(e.to.key, d);
        if (d === 0) ready.push(e.to);
      }
    }
    for (const nd of nodes.values()) if (!order.includes(nd)) order.push(nd);
    if (up) {
      for (let i = order.length - 1; i >= 0; i--) {
        const nd = order[i];
        if (nd === root) continue;
        for (const e of nd.out) {
          if (e.pct !== null) nd.cum += (e.pct / 100) * e.to.cum;
          if (e.pct === null || e.more || e.to.cumUnknown) nd.cumUnknown = true;
          if (e.limit || e.to.bounded) nd.bounded = true;
          nd.depth = Math.max(nd.depth, e.to.depth + 1);
        }
      }
    }
    return { nodes: order, edges: [...edges.values()], root, truncated, up, leftOut: leftOutAbove };
  }

  /* ---------------------------------------------------------------------
     Decay over time
     --------------------------------------------------------------------- */

  /*
    CRAM, the Chebyshev rational approximation of the matrix exponential, of
    order 16 (M. Pusa, Nucl. Sci. Eng. 169 (2011) 155): exp(x) is alpha0 + 2
    Re sum alpha_k / (x - theta_k), to about 1e-14 over the whole negative
    real axis, which is where a decay matrix keeps its eigenvalues. Burnup
    codes use it for the same reason: a chain whose members live from
    microseconds to billions of years is as easy as any other, at any time,
    with no steps to take and no tolerance to set. What has decayed away
    comes out as a remnant of about 2e-16 of what fed it, so anything below
    1e-13 of the largest value is noise. Where little is what is asked for --
    1 PBq of 137Cs fifteen hundred years on is 1 Bq -- the way there is gone
    in steps short enough that each leaves enough of what it began with
    (decayAt()'s opt.fine).
  */
  const CRAM_THETA = [
    [-10.843917078696988026, 19.277446167181652284], [-5.2649713434426468895, 16.220221473167927305],
    [5.9481522689511774808, 3.5874573620183222829], [3.5091036084149180974, 8.4361989858843750826],
    [6.4161776990994341923, 1.1941223933701386874], [1.4193758971856659786, 10.925363484496722585],
    [4.9931747377179963991, 5.9968817136039422260], [-1.4139284624888862114, 13.497725698892745389],
  ];
  const CRAM_ALPHA = [
    [-5.0901521865224915650e-7, -2.4220017652852287970e-5], [2.1151742182466030907e-4, 4.3892969647380673918e-3],
    [1.1339775178483930527e2, 1.0194721704215856450e2], [1.5059585270023467528e1, -5.7514052776421819979],
    [-6.4500878025539646595e1, -2.2459440762652096056e2], [-1.4793007113557999718, 1.7686588323782937906],
    [-6.2518392463207918892e1, -1.1190391094283228480e1], [4.1023136835410021273e-2, -1.5743466173455468191e-1],
  ];
  const CRAM_ALPHA0 = 2.1248537104952237488e-16;
  const AVOGADRO = 6.02214076e23;
  /* In steps: none of them is longer than so many half-lives of anything that is still there to be told, and after so many
     half-lives, at a part in 10^90 of what there was, it is none. What goes all the way in one is given four. */
  const STEP_LIVES = 12, MOST_LIVES = 300, LAST_STEPS = 4;

  /**
   * A chain set up for decay: its members in the order the decays run, each
   * one's decay constant, and who feeds whom.
   *
   * @param {Object} chain - buildChain()
   * @returns {{members: Array, lambda: Float64Array, rows: Array, kept: Float64Array}} members
   *   are the chain's nodes. A stable member, a nuclide not in the database,
   *   fission, and a member whose half-life is not known do not decay (lambda
   *   0); they collect what reaches them -- fission counts fissions. rows[i]
   *   lists [j, share of j's decays that reach i]; kept is the part of each
   *   one's decays that reaches a member at all: less than 1 where the
   *   database does not say where they go, or the chain leaves it out.
   */
  function decaySystem(chain) {
    const members = chain.nodes;
    const at = new Map(members.map((nd, i) => [nd.key, i]));
    const lambda = new Float64Array(members.length);
    members.forEach((nd, i) => { if (nd.kind === 'state' && nd.st && !nd.st.st && nd.st.ts > 0) lambda[i] = Math.LN2 / nd.st.ts; });
    const rows = members.map(() => []), kept = new Float64Array(members.length);
    for (const e of chain.edges) {
      const i = at.get(e.to.key), j = at.get(e.from.key), share = (e.counts ?? e.pct) / 100;
      /* The order is the order the decays run: nothing feeds an earlier member. */
      if (i === undefined || j === undefined || j >= i || !(share > 0) || !(lambda[j] > 0)) continue;
      rows[i].push([j, share]);
      kept[j] += share;
    }
    return { members, lambda, rows, kept };
  }

  /**
   * The inventory of a chain at the given times, from the atoms each member
   * has at t = 0. Worked in activities for the members that decay and atoms
   * for those that do not: members in equilibrium then have values of one
   * size, which is what CRAM's accuracy is measured against.
   *
   * With opt.decays, also each member's decays from t = 0 up to each time:
   * the time integral of its activity. Each member that decays gets a
   * counter, a member of the system that collects its activity the way a
   * stable member collects what reaches it, so the integral is as exact as
   * the rest at any time -- not a sum over the times asked for. The counters
   * come after every member and feed nothing, so the members come out the
   * same, to the last bit, with them or without.
   *
   * With opt.fine, each value is right by itself, to eight figures, however
   * little of what there was is left; without it, to 1e-13 of the largest.
   * The times are then best given in order: each is gone to from the one
   * before it.
   *
   * @param {Object} sys - decaySystem()
   * @param {ArrayLike<number>} n0 - atoms of each member at t = 0
   * @param {number[]} times - seconds
   * @param {{decays?: boolean, fine?: boolean}} [opt]
   * @returns {{A: Float64Array[], N: Float64Array[], D?: Float64Array[]}}
   *   for each time, each member's activity (Bq) and atoms, and with
   *   opt.decays its decays since t = 0 (0 for a member that does not decay)
   */
  function decayAt(sys, n0, times, opt = {}) {
    let { lambda, rows } = sys;
    const n = lambda.length;
    const counter = new Int32Array(n).fill(-1);
    if (opt.decays) {
      const more = [];
      for (let i = 0; i < n; i++) if (lambda[i] > 0) { counter[i] = n + more.length; more.push([[i, 1]]); }
      const l = new Float64Array(n + more.length);
      l.set(lambda);
      lambda = l;
      rows = rows.concat(more);
    }
    const m = lambda.length;
    const y0 = new Float64Array(m);
    for (let i = 0; i < n; i++) y0[i] = lambda[i] > 0 ? lambda[i] * n0[i] : n0[i];
    const xr = new Float64Array(m), xi = new Float64Array(m);
    /* What `from` has become after a time t. */
    const after = (from, t) => {
      const y = new Float64Array(m);
      for (let i = 0; i < m; i++) y[i] = CRAM_ALPHA0 * from[i];
      for (let k = 0; k < 8; k++) {
        const [tr, ti] = CRAM_THETA[k], [ar, ai] = CRAM_ALPHA[k];
        /* (M t - theta) x = from, forward: M is lower triangular. */
        for (let i = 0; i < m; i++) {
          let sr = from[i], si = 0;
          const li = lambda[i];
          for (const [j, f] of rows[i]) {
            const mt = (li > 0 ? li * f : f) * t;
            sr -= mt * xr[j];
            si -= mt * xi[j];
          }
          const dr = -li * t - tr, di = -ti;
          const den = dr * dr + di * di;
          xr[i] = (sr * dr + si * di) / den;
          xi[i] = (si * dr - sr * di) / den;
        }
        for (let i = 0; i < m; i++) y[i] += 2 * (ar * xr[i] - ai * xi[i]);
      }
      return y;
    };
    const steps = opt.fine ? inSteps(lambda, rows, y0, after) : null;
    const outA = [], outN = [], outD = [];
    for (const t of times) {
      const y = !(t > 0) ? y0 : steps ? steps(t) : after(y0, t);
      const A = new Float64Array(n), N = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const v = y[i] > 0 ? y[i] : 0;
        if (lambda[i] > 0) { A[i] = v; N[i] = v / lambda[i]; } else N[i] = v;
      }
      outA.push(A);
      outN.push(N);
      if (opt.decays) {
        const D = new Float64Array(n);
        for (let i = 0; i < n; i++) if (counter[i] >= 0 && y[counter[i]] > 0) D[i] = y[counter[i]];
        outD.push(D);
      }
    }
    return opt.decays ? { A: outA, N: outN, D: outD } : { A: outA, N: outN };
  }

  /*
    decayAt()'s way to a time in steps (opt.fine): a function of the time,
    which goes on from where it was last. How fast a member goes in the end
    is how fast the slowest of what leads to it goes, itself included; one
    that nothing reaches has no pace, and one that does not decay keeps what
    it has got.
  */
  function inSteps(lambda, rows, y0, after) {
    const m = lambda.length, pace = new Float64Array(m).fill(Infinity);
    for (let i = 0; i < m; i++) {
      let slowest = y0[i] > 0 ? lambda[i] : Infinity;
      for (const [j] of rows[i]) if (pace[j] < Infinity) slowest = Math.min(slowest, pace[j], lambda[i]);
      pace[i] = slowest;
    }
    const lives = (i, t) => (lambda[i] * t) / Math.LN2;
    let now = 0, y = y0;
    return (t) => {
      if (t < now) { now = 0; y = y0; }
      if (t > now) {
        let k = 1;
        for (let i = 0; i < m; i++) {
          if (!(lambda[i] > 0) || pace[i] === Infinity) continue;
          const a = lives(i, now), b = lives(i, t);
          if (b <= MOST_LIVES) k = Math.max(k, Math.ceil((b - a) / STEP_LIVES));
          else if (a < MOST_LIVES / 4) k = Math.max(k, LAST_STEPS);
        }
        const dt = (t - now) / k;
        for (let s = 0; s < k; s++) {
          y = after(y, dt);
          for (let i = 0; i < m; i++) if (!(y[i] > 0) || pace[i] * (now + dt * (s + 1)) > MOST_LIVES * Math.LN2) y[i] = 0;
        }
        now = t;
      }
      return y;
    };
  }

  /**
   * What a drawn member of a chain gives off per decay, in MeV, as [alpha,
   * electrons, photons]: its own emission and, in secular equilibrium, that
   * of the members left out below it (buildChain's `carried`).
   *
   * @returns {{v: number[], known: boolean, estimated: boolean, parts: Array}}
   *   known is false where the member, or one it carries, has no emitted
   *   energies in the database or lacks some of them; estimated where some
   *   are estimated (from a Q-value, from gamma intensities that are only
   *   relative, from feedings that are left out or are more than all decays);
   *   parts lists the carried states with their shares.
   */
  function chainEmission(idx, nd) {
    const out = { v: [0, 0, 0], known: true, estimated: false, parts: [] };
    const add = (st, f) => {
      if (!st || st.st) return;
      if (!st.emit) { out.known = false; return; }
      for (let i = 0; i < 3; i++) out.v[i] += f * st.emit[i];
      if (st.emitx & 1) out.known = false;
      if (st.emitx & 6) out.estimated = true;
    };
    add(nd.st, 1);
    for (const c of nd.carried || []) {
      const nuc = idx.get(c.z, c.a);
      add(nuc && nuc.s[c.k], c.f);
      if (c.more) out.known = false;
      out.parts.push({ ...c, name: plainName(c.z, c.a, c.k, nuc) });
    }
    return out;
  }

  /* ---------------------------------------------------------------------
     The chain settings a page offers
     --------------------------------------------------------------------- */

  /*
    How long a member must live to be drawn in a chain, for buildChain()'s
    minHalfLifeS (life) and minIsomerS (iso). The first two keep every
    nuclide: every state, or all but the isomers under a second, which are
    many and seldom matter (the default). The rest leave out every member,
    nuclide or isomer, that lives less -- but never the one the chain starts
    from.
  */
  const LIFE_OPTIONS = [
    { id: 'all', text: 'all members', life: 0, iso: 0, span: '' },
    { id: 'iso', text: 'all but isomers < 1 s', life: 0, iso: 1, span: '1 s' },
    ...[[1e-3, '1 ms'], [1, '1 s'], [60, '1 min'], [3600, '1 h'], [86400, '1 d'],
      [YEAR_S, '1 y'], [10 * YEAR_S, '10 y'], [100 * YEAR_S, '100 y'], [1000 * YEAR_S, '1000 y']]
      .map(([v, span]) => ({ id: span.replace(' ', ''), text: `T½ ≥ ${span}`, life: v, iso: 0, span })),
  ];
  const DEFAULT_LIFE = 'iso';

  /* The smallest branch to draw, a percentage of the parent's decays, for
     buildChain()'s minBranch. The value is the option's, as written. */
  const BRANCH_OPTIONS = [
    { value: '0', text: 'all branches' },
    { value: '1e-6', text: 'branches ≥ 0.000001 %' },
    { value: '0.001', text: 'branches ≥ 0.001 %' },
    { value: '0.1', text: 'branches ≥ 0.1 %' },
    { value: '1', text: 'branches ≥ 1 %' },
  ];

  return {
    ELEMENTS, OWN_NAMES, index, name, plainName, sup, supRuns, asciiText, spoken, isomerLabel, parseQuery, stateForLabel, findState, chainEmission, parentsOf, branchesUnder,
    decaySystem, decayAt, countedAs, AVOGADRO, LIFE_OPTIONS, DEFAULT_LIFE, BRANCH_OPTIONS,
    expText, valueParts, energyText, uncertaintyText, halfLifeParts, turnedSign, lifeSign, halfLifeError, halfLifeText, halfLifeAlt, halfLifeShort,
    modeText, modeMeaning, modeStated, pctText, sharePct, signOf, isLimit, primaryMode,
    HALF_LIFE_CLASSES, PALETTE, MODE_LEGEND, halfLifeClass, halfLifeColour, inkOn, edgeOn,
    COLOUR_MODES, scaleDomain, scaleColour, nuclideColour, buildChain, YEAR_S,
  };
});

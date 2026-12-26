/* ==========================================================================
   ENSDF.HTML: NUMBERS, AMOUNTS AND DATES AS A READER TYPES THEM

   An amount comes from a certificate, a transport document or an old
   American table: "37 kBq", "2,5 GBq", "10 mCi", "1 g". A figure read
   without its unit is wrong by a factor of a thousand or a thousand
   million, and looks no different, so an amount is taken only when the
   whole of what is typed can be read; if not, the answer says why in words
   that can be put beside the field. No DOM in it, so Node runs it too.

     number()   a number, with a point or a comma for its decimals
     unit()     the unit of amount that a text names
     UNITS      the units offered in a menu, by the kind of quantity
     amount()   a number and its unit
     atoms()    how many atoms an amount of a state is
     fromAtoms()  the amount, in a unit, that so many atoms of a state are
     handy()    an amount with the prefix it reads best with
     date()     a day, or a day and an hour, by the reader's own clock
     between()  the seconds from one date to another
     dateText() a date written out

   One global: KVOT_ENSDF_UNITS (module.exports under Node). Takes the
   Avogadro constant from KVOT_ENSDF_CORE (ensdf-core.js), which must load
   first.
   ========================================================================== */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./ensdf-core.js') : root.KVOT_ENSDF_CORE);
  if (node) module.exports = api;
  else root.KVOT_ENSDF_UNITS = api;
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  /* The micro sign and the Greek letter look the same, and both are in use: read as "u", written as the sign. */
  const MICRO = String.fromCharCode(0xB5);
  const MICROS = new RegExp(`[${MICRO}${String.fromCharCode(0x3BC)}]`, 'g');
  /* Blanks of every width, and the two apostrophes some set figures apart with. */
  const BLANKS = new RegExp(`[\\s${String.fromCharCode(0xA0, 0x2009, 0x202F)}]+`, 'g');
  const GROUPS = new RegExp(`(\\d)[ '${String.fromCharCode(0x2019)}](?=\\d{3}(?!\\d))`, 'g');
  /* Raised figures, as in 10 to the power 6, and the minus signs. */
  const RAISED = new Map([[0x2070, '0'], [0xB9, '1'], [0xB2, '2'], [0xB3, '3'], [0x207A, '+'], [0x207B, '-']]);
  for (let d = 4; d < 10; d++) RAISED.set(0x2070 + d, String(d));
  const RAISES = new RegExp(`10([${[...RAISED.keys()].map((c) => String.fromCharCode(c)).join('')}]+)`, 'g');
  const MINUS = new RegExp(`[${String.fromCharCode(0x2212, 0x2013)}]`, 'g');
  const TIMES = `[x*${String.fromCharCode(0xD7, 0xB7, 0x22C5)}]`;

  /* What is typed, with one kind of blank, minus, micro and power, and the blanks between groups of three figures gone. */
  function plain(text) {
    return String(text ?? '').replace(BLANKS, ' ').trim().replace(MICROS, 'u').replace(MINUS, '-')
      .replace(RAISES, (m, up) => `10^${[...up].map((c) => RAISED.get(c.charCodeAt(0))).join('')}`)
      .replace(GROUPS, '$1');
  }

  /* A number at the start of a text: 37, 2.5, 2,5, .5, 1e6, 1.5 x 10^6 or 10^6. */
  const HEAD = new RegExp(`^([+-]?)(?:10 ?(?:\\^|\\*\\*) ?([+-]?\\d{1,3})(?!\\d)|(\\d+(?:[.,]\\d*)?|[.,]\\d+)(?: ?(?:e|${TIMES} ?10 ?(?:\\^|\\*\\*)) ?([+-]?\\d{1,3})(?!\\d))?)`, 'i');
  /* The number a text starts with, and what is left of the text: null where it does not start with one. */
  function headOf(t) {
    const m = HEAD.exec(t);
    if (!m) return null;
    const v = Number(m[2] !== undefined ? `1e${m[2]}` : `${m[3].replace(',', '.').replace(/^\./, '0.')}${m[4] ? `e${m[4]}` : ''}`);
    const rest = t.slice(m[0].length);
    /* "1.000.000", "1,2,3": a second mark is not a decimal one, and which it is nobody can say. */
    if (/^[.,\d]/.test(rest)) return null;
    return { v: m[1] === '-' ? -v : v, rest: rest.trim() };
  }

  /**
   * A number as typed: "2.5", "2,5", "1e6", "1.5 x 10^6", "37 000".
   *
   * @returns {number|null} null where nothing is typed, NaN where it cannot be read
   */
  function number(text) {
    const t = plain(text);
    if (!t) return null;
    const h = headOf(t);
    return h && !h.rest && Number.isFinite(h.v) ? h.v : NaN;
  }

  /* ---------------------------------------------------------------------
     The units of amount
     --------------------------------------------------------------------- */
  const PREFIX = { __proto__: null, f: 1e-15, p: 1e-12, n: 1e-9, u: 1e-6, m: 1e-3, k: 1e3, M: 1e6, G: 1e9, T: 1e12, P: 1e15, E: 1e18 };
  /* A curie is 3.7 x 10^10 decays a second, by definition. These tables are looked up by what a reader or an address
     says, and have nothing in them but what is written here: "constructor" is no unit. */
  const BASES = {
    __proto__: null,
    Bq: { kind: 'activity', one: 1 }, Ci: { kind: 'activity', one: 3.7e10 }, dpm: { kind: 'activity', one: 1 / 60, bare: true },
    mol: { kind: 'amount', one: 1 }, atoms: { kind: 'atoms', one: 1, bare: true },
    g: { kind: 'mass', one: 1 }, t: { kind: 'mass', one: 1e6, bare: true },
  };
  const WORDS = { __proto__: null, becquerel: 'Bq', becquerels: 'Bq', curie: 'Ci', curies: 'Ci', gram: 'g', grams: 'g', gramme: 'g', grammes: 'g', mole: 'mol', moles: 'mol', atom: 'atoms', atoms: 'atoms', tonne: 't', tonnes: 't', ton: 't', dpm: 'dpm' };

  /** The units a menu offers, by the kind of quantity they are of. */
  const UNITS = [
    { kind: 'activity', text: 'Activity', units: ['mBq', 'Bq', 'kBq', 'MBq', 'GBq', 'TBq', 'PBq', 'pCi', 'nCi', 'uCi', 'mCi', 'Ci'] },
    { kind: 'amount', text: 'Amount', units: ['nmol', 'umol', 'mmol', 'mol', 'atoms'] },
    { kind: 'mass', text: 'Mass', units: ['ng', 'ug', 'mg', 'g', 'kg'] },
  ];

  /* The unit named exactly, by its id: "kBq", "uCi". */
  function exact(id) {
    const own = BASES[id];
    if (own) return { id, kind: own.kind, f: own.one };
    const b = BASES[id.slice(1)], p = PREFIX[id[0]];
    return b && !b.bare && p ? { id, kind: b.kind, f: p * b.one } : null;
  }

  /**
   * The unit of amount that a text names. The case of a prefix counts, for
   * mBq and MBq are a thousand million apart; where the reader has left case
   * out of it ("mbq"), a prefix that could be either of two is refused.
   *
   * @returns {{id: string, kind: string, f: number}|{why: string}} f: how
   *   many Bq, mol, atoms or grams one of it is
   */
  function unit(text) {
    const t = plain(text);
    const found = exact(t);
    if (found) return found;
    const word = WORDS[t.toLowerCase()];
    if (word) return exact(word);
    const m = /^(.?)(bq|ci|mol|g)$/i.exec(t);
    if (m) {
      const base = Object.keys(BASES).find((b) => b.toLowerCase() === m[2].toLowerCase());
      if (!m[1]) return exact(base);
      const low = m[1].toLowerCase(), up = m[1].toUpperCase();
      const both = PREFIX[low] && PREFIX[up];
      /* Kg and KBq: there is only one k. */
      if (!both && (PREFIX[low] || PREFIX[up])) return exact(`${PREFIX[low] ? low : up}${base}`);
      if (both) return { why: `${t} could be ${unitText(low + base)} or ${unitText(up + base)}: the prefix’s case tells them apart` };
    }
    return { why: `${t} is not a unit of amount here: Bq, Ci, mol, atoms and g are, with a prefix such as k or M` };
  }

  /** A unit as it is written: "uCi" is written with the micro sign. */
  const unitText = (id) => String(id).replace(/^u(?=[A-Za-z])/, MICRO);
  /** How many Bq, mol, atoms or grams one of a unit is, and NaN for no unit. */
  const factor = (id) => { const u = exact(String(id)); return u ? u.f : NaN; };
  /** The kind of quantity a unit is of: 'activity', 'amount', 'atoms' or 'mass'. */
  const kindOf = (id) => { const u = exact(String(id)); return u ? u.kind : ''; };

  /**
   * An amount as typed: "37 kBq", "2,5 GBq", "1e20 atoms"; a number by itself
   * is in the unit already chosen.
   *
   * @param {string} text
   * @param {string} now - the unit already chosen, by its id
   * @param {{stable?: boolean}} [of] - what it is an amount of
   * @returns {{empty: true}|{v: number, unit: string}|{why: string}}
   */
  function amount(text, now, of = {}) {
    const t = plain(text);
    if (!t) return { empty: true };
    const h = headOf(t);
    if (!h) return { why: 'An amount is a number and, if it is another than the one chosen, its unit: 37 kBq, 2.5e-3 g' };
    if (h.v < 0) return { why: 'An amount is not less than 0' };
    if (!Number.isFinite(h.v)) return { why: 'The number is too large' };
    const u = h.rest ? unit(h.rest) : exact(String(now));
    if (!u) return { why: 'No unit is chosen' };
    if (u.why) return { why: u.why };
    if (of.stable && u.kind === 'activity') return { why: 'It is stable and has no activity: give it in mol, atoms or g' };
    return { v: h.v, unit: u.id };
  }

  /**
   * How many atoms an amount of a state is.
   *
   * @param {number} v
   * @param {string} id - its unit
   * @param {{a: number, ts?: number}} of - the state's mass number, which
   *   stands for its molar mass, and its half-life in seconds
   * @returns {number} NaN where it has no answer: an activity of a state
   *   whose half-life is not known, or that is stable
   */
  function atoms(v, id, of) {
    const u = exact(String(id));
    if (!u || !(v >= 0)) return NaN;
    const x = v * u.f;
    if (u.kind === 'atoms') return x;
    if (u.kind === 'amount') return x * C.AVOGADRO;
    if (u.kind === 'mass') return (x / of.a) * C.AVOGADRO;
    return of.ts > 0 ? (x * of.ts) / Math.LN2 : NaN;
  }

  /** The other way: what so many atoms of a state are in a unit. */
  function fromAtoms(n, id, of) {
    const one = atoms(1, id, of);
    return one > 0 ? n / one : NaN;
  }

  /* The prefixes an amount is written with, from the least: in thousands. */
  const STEPS = { Bq: ['mBq', 'Bq', 'kBq', 'MBq', 'GBq', 'TBq', 'PBq'], Ci: ['pCi', 'nCi', 'uCi', 'mCi', 'Ci'], mol: ['pmol', 'nmol', 'umol', 'mmol', 'mol'], g: ['pg', 'ng', 'ug', 'mg', 'g', 'kg'], W: null };
  /**
   * An amount with the prefix that leaves it between 1 and 1000, as far as
   * there is one: 13228 Bq is 13.228 kBq.
   *
   * @param {number} v - in the base unit
   * @param {string} base - 'Bq', 'Ci', 'mol' or 'g'
   * @returns {{v: number, unit: string}}
   */
  function handy(v, base) {
    const steps = STEPS[base];
    if (!steps || !(v > 0)) return { v, unit: base };
    const one = BASES[base].one;
    let best = steps[0];
    for (const id of steps) if ((v * one) / factor(id) >= 1 - 1e-12) best = id;
    return { v: (v * one) / factor(best), unit: best };
  }

  /* ---------------------------------------------------------------------
     Dates
     --------------------------------------------------------------------- */
  const DATE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]+(\d{1,2})[:.](\d{2})(?::\d{2}(?:\.\d+)?)?)?$/i;
  /**
   * A date as typed or as a date field gives it, "2026-12-26" or "2026-12-26
   * 14:30", by the clock of the reader's own computer, summer time and all.
   * A day by itself is noon of it, which is never more than half a day off.
   *
   * @returns {number|null} milliseconds, as Date has them; null where nothing
   *   is typed, NaN for what is no date
   */
  function date(text) {
    const t = String(text ?? '').replace(BLANKS, ' ').trim();
    if (!t) return null;
    const m = DATE.exec(t);
    if (!m) return NaN;
    const [y, mo, d, h, mi] = [m[1], m[2], m[3], m[4] ?? 12, m[5] ?? 0].map(Number);
    if (h > 23 || mi > 59) return NaN;
    const at = new Date(2000, 0, 1);
    at.setFullYear(y, mo - 1, d);
    at.setHours(h, mi, 0, 0);
    /* The 30th of February is no day: Date would make it one of March. */
    return at.getFullYear() === y && at.getMonth() === mo - 1 && at.getDate() === d ? at.getTime() : NaN;
  }

  /** The seconds from one date to another: less than 0 where the second is the earlier. */
  const between = (from, to) => (date(to) - date(from)) / 1000;

  const two = (n) => String(n).padStart(2, '0');
  /** A date as "2026-12-26 14:30", from milliseconds; with `field`, as a date field takes it. */
  function dateText(ms, field = false) {
    const d = new Date(ms);
    if (!Number.isFinite(ms) || Number.isNaN(d.getTime()) || d.getFullYear() < 0 || d.getFullYear() > 9999) return '';
    return `${String(d.getFullYear()).padStart(4, '0')}-${two(d.getMonth() + 1)}-${two(d.getDate())}${field ? 'T' : ' '}${two(d.getHours())}:${two(d.getMinutes())}`;
  }

  return { number, unit, unitText, factor, kindOf, UNITS, amount, atoms, fromAtoms, handy, date, between, dateText };
});

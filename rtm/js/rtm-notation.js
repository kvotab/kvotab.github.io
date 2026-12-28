/* ==========================================================================
   RTM.HTML: WHAT PRINT AND OTHER PROGRAMS WRITE, AS THE MODEL TEXT HAS IT

   A model is seldom written from nothing: its names, its numbers and its
   equations come out of a report, a spreadsheet or another program's input,
   as Ca²⁺ or Ca++, 1.0×10⁻³, A → B, 10 cm. What each is in the model text is
   worked out here.

     evened(code, section)
                      a line as it is read: what can only mean one thing,
                      print's minus, 1.0×10⁻³, A → B, as the model text has
                      it, each column where it was
     marksOf(code)    the arrows, numbers and signs of such a line that have
                      to be written otherwise: [{ from, to, insert, kind }]
     twoWaysOf(code)  the numbers of it that may be either of two: 1·5
     nameOf(word)     the name a species has here: Ca²⁺, Ca++, Ca^2+ and
                      Ca(2+) are Ca+2, H₂O is H2O; the word itself where there
                      is nothing to change
     unitOf(text)     what a unit is of, and how much: 'cm/d'
     quantityOf(text) a number with its unit after it: '10 cm'
     listed(text)     the words of a list of numbers typed into a box: 0.5, 1, 2,
                      and with a decimal comma 0,5; 1; 2

   No page in it, and nothing of a model: one global, RtmNotation, read by
   the compiler, by what is said of a text that does not compile
   (rtm-problems.js) and by rtm/tests/test-notation.js.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmNotation = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------------------------------------------------------------------
     Characters
     --------------------------------------------------------------------- */
  const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻';
  const LOWERED = '₀₁₂₃₄₅₆₇₈₉₊₋';
  const PLAIN = '0123456789+-';
  /** Print's minus sign and its dashes, and the one of wide type: all a - here. */
  const DASH = '−–‐‑‒—﹣－';
  /** Characters that take no room and cannot be seen, which a copied text may hold. */
  const UNSEEN = '\\u00AD\\u200B-\\u200F\\u2060-\\u2064\\uFEFF';
  const HIDDEN = new RegExp(`[${UNSEEN}]`, 'g');
  const GREEK = { α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'epsilon', κ: 'kappa', λ: 'lambda', σ: 'sigma', τ: 'tau', φ: 'phi', ω: 'omega' };

  /** Raised and lowered digits and signs, and every dash, as plain ones. */
  const plain = (s) => s.replace(new RegExp(`[${RAISED}]`, 'g'), (c) => PLAIN[RAISED.indexOf(c)])
    .replace(new RegExp(`[${LOWERED}]`, 'g'), (c) => PLAIN[LOWERED.indexOf(c)])
    .replace(new RegExp(`[${DASH}]`, 'g'), '-').replace(/＋/g, '+');

  /* ---------------------------------------------------------------------
     A species' name
     --------------------------------------------------------------------- */

  /** A charge as the page writes it, its sign before its number: +2, -, or '' for none. */
  const charge = (sign, n) => (Number(n || 1) === 0 ? '' : `${sign}${Number(n || 1) > 1 ? Number(n) : ''}`);

  /**
   * The name a species has here that is written `word` elsewhere. A charge
   * raised, after a ^, in brackets or by so many signs; digits lowered; a
   * nuclide with its number before it; water of crystals; quotes, a colon
   * after it, (aq) after its charge. What is left that no name may hold is a
   * _, but not what says something of its own, the + of A+B, the = of A=1:
   * such a word comes back as it is. Whether what comes back can be a name
   * is the caller's to ask.
   */
  function nameOf(word) {
    let w = String(word).replace(HIDDEN, '').replace(/^["'“”‘’«»]+|["'“”‘’«»:=]+$/g, '');
    // 137Cs, ¹³⁷Cs⁺: the number goes after the element, and its charge after that.
    const nuclide = new RegExp(`^(?:([${RAISED}]+)|\\[?(\\d{2,3})\\]?)([A-Z][a-z]?)([+\\-${RAISED}${DASH}^({[].*)?$`).exec(w);
    if (nuclide) return nameOf(nuclide[3] + (nuclide[4] || '')).replace(nuclide[3], `${nuclide[3]}${plain(nuclide[1] || nuclide[2])}`);
    // In the water, said after a charge.
    w = w.replace(new RegExp(`([+\\-${RAISED}${DASH}]\\d*[)}]?)\\((?:aq|l)\\)$`), '$1');
    // A raised end is the charge, wherever its digits stand: ²⁺ as ^2+.
    w = w.replace(new RegExp(`\\^?[${RAISED}]+$`), (m) => `^${plain(m.replace('^', ''))}`);
    w = plain(w);
    if (w.includes('^')) w = w.replace(/_\{?(\d+)\}?/g, '$1');
    const m = /^(.*[A-Za-z0-9)])\^[{([]?(\d*)([+-])(\d*)[})\]]?$/.exec(w)
      || /^(.*[A-Za-z0-9)])[{([](\d*)([+-])(\d*)[})\]]$/.exec(w);
    if (m) w = m[1] + charge(m[3], m[2] || m[4]);
    const signs = /^(.*[A-Za-z0-9)])(\+{2,}|-{2,})$/.exec(w);
    if (signs) w = signs[1] + charge(signs[2][0], signs[2].length);
    const wetSolid = /^([A-Z].*?)[·•⋅∙.:*](\d*)\(?H2O\)?$/.exec(w);
    if (wetSolid) w = `${wetSolid[1]}(H2O)${wetSolid[2]}`;
    w = w.replace(/[α-ω]/g, (c) => (GREEK[c] || c)).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    // What no name may hold, but for a charge at its end.
    const end = /[+-]\d*$/.exec(w);
    const body = end ? w.slice(0, end.index) : w;
    if (/[-+]$|[+*/=<>|%&!?@$;,]/.test(body)) return String(word);
    return body.replace(/[^A-Za-z0-9_()]+/g, '_').replace(/^_+|_+$/g, '') + (end ? end[0] : '');
  }

  /* ---------------------------------------------------------------------
     Arrows, numbers and signs
     --------------------------------------------------------------------- */
  const BOTH_WAYS = '<-+>|<={2,}>|<\\s+=\\s*>|<\\s*=\\s+>|[⇌⇋⇄⇆↔⟷⟺⇔]';
  const ONE_WAY = '-+>|={2,}>|=\\s+>|[→⟶⇒⟹⟼➔➝➞➜⇾↦]';
  const BACK = '<-+(?![\\d>-])|[←⟵⇐⟸]';
  const ARROW = new RegExp(`(${BOTH_WAYS})|(${ONE_WAY})|(${BACK})`, 'g');

  /** A number as it is written: digits, a point, an exponent. */
  const NUMBER = '(?:\\d+\\.?\\d*|\\.\\d+)(?:[eEdD][-+]?\\d+)?';
  const RAISED_NUMBER = `[⁺⁻]?[${RAISED.slice(0, 10)}]+`;
  /** Print's times, that of a product and the point that stands for it. */
  const CROSS = '×✕✖';
  const POINT = '·⋅∙•';
  /** What ten is raised to: ^-3, ^(-3), ^{-3}, ⁻³; in the four groups from `at` on. */
  const RAISED_TO = `(?:\\^\\s*(?:\\(\\s*([-+]?\\d+)\\s*\\)|\\{\\s*([-+]?\\d+)\\s*\\}|([-+]?\\d+))|(${RAISED_NUMBER}))`;
  const raisedTo = (m, at) => plain(m[at] || m[at + 1] || m[at + 2] || m[at + 3]).replace(/^\+/, '');

  /* ---------------------------------------------------------------------
     A line as it is read
     --------------------------------------------------------------------- */
  /** What a line has that there is anything to change on; a plain one has none of it. */
  const UNEVEN = /[^\t\r\n -~]|->|<-|==|= +>|< +=|[xX]\s*10\s*\^/;
  /** Letters, digits and signs of wide type, each as far from its plain one; but for its #, which begins no comment. */
  const WIDE = /[\uFF01\uFF02\uFF04-\uFF5E]/g;
  const BLANK = /[\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/g;
  const DASHES = new RegExp(`[${DASH}]`, 'g');
  /** What cannot be seen beside a blank, or at an end of the line, is one; inside a word it is somebody's to take out. */
  const UNSEEN_AT_AN_END = new RegExp(`(^|\\s)[${UNSEEN}]+|[${UNSEEN}]+(?=\\s|$)`, 'g');
  /**
   * A number with its power of ten. An x is a times that stands tight between
   * the two, or with a blank on either side: 2 x10^-3 may be a cell and a
   * parameter called x10. After a point the number may be the end of another
   * one, 1·5.
   */
  const SCIENTIFIC = new RegExp(`(^|[^\\w.${POINT}])(\\d+\\.?\\d*|\\.\\d+)((?:\\s*[${CROSS}${POINT}]\\s*|[xX]|\\s+[xX]\\s+)10\\s*${RAISED_TO})(?![\\d.])`, 'g');
  const TEN = new RegExp(`(^|[^\\w.])10(${RAISED_NUMBER})(?![\\d.])`, 'g');
  /** An exponent in so many columns: e-003 in five. */
  const inColumns = (n, wide) => { const [, minus, digits] = /^(-?)(\d+)$/.exec(n); return `e${minus}${digits.padStart(wide - 1 - minus.length, '0')}`; };
  /** Print's times and over; or, whole, the name of a species or a phase, which may have a point of its own. */
  const SIGNS = new RegExp(`\\[[^\\]]*\\]?|\\{[^}]*\\}?|\\bS[IR]\\s*\\((?:[^()]|\\([^()]*\\))*\\)?|[${CROSS}${POINT}÷∕⁄]`, 'g');
  const APART = new RegExp(`(^|\\s)(?:(${BOTH_WAYS})|(${ONE_WAY})|(${BACK}))(?=[\\s,]|$)`, 'g');
  const EQUATIONS = new Set(['REACTIONS', 'EQUILIBRIUM', 'PHASES']);
  const NAMED = new Set(['SPECIES', 'INITIAL', 'INFLOW', 'PARAMETERS']);

  /** Ten and its power side by side, 6×1023, or a point between two digits, 1·5, but not that of a longer product, 365·24·3600, nor of a power of ten, 2·10⁻³ and 2·10-3. */
  const FLAT_POWER = new RegExp(`(?:(^|[^\\w.${CROSS}${POINT}])(\\d+\\.?\\d*|\\.\\d+)(\\s*[${CROSS}${POINT}xX]\\s*)|[${CROSS}${POINT}]\\s*)10([1-9]\\d?)(?![\\w.])`, 'g');
  const RAISED_POINT = new RegExp(`(^|[^\\w.${POINT}])(\\d+)[${POINT}](?!10(?:\\s*[\\^${RAISED}]|[-+]\\d))(\\d+)(?![\\w.${POINT}])`, 'g');
  /**
   * The numbers of a line that are one thing to some and another to others:
   * [{ from, to, ways }], `ways` the two as they are written here. 6×1023 is
   * most likely 6×10²³ that has lost its height, and 1·5 one and a half.
   */
  function twoWaysOf(code) {
    const out = [];
    const add = (m, ways) => {
      const from = m.index + (m[1] || '').length;
      const to = m.index + m[0].length;
      if (!out.some((e) => from < e.to && to > e.from)) out.push({ from, to, ways });
    };
    for (const m of code.matchAll(FLAT_POWER)) add(m, m[2] ? [`${m[2]}e${m[4]}`, `${m[2]}*10${m[4]}`] : [`*1e${m[4]}`, `*10${m[4]}`]);
    for (const m of code.matchAll(RAISED_POINT)) add(m, [`${m[2]}.${m[3]}`, `${m[2]}*${m[3]}`]);
    return out.sort((a, b) => a.from - b.from);
  }

  /** What is left as it is written, for the reader to say: those; ten less three where 10⁻³ is meant, 5×10-3; and a number with its power after a /, 1/2×10⁻³. */
  function unsureOn(code) {
    const flat = new RegExp(`(?:\\d+\\.?\\d*\\s*)?[${CROSS}${POINT}]\\s*10\\s*[-+]\\s*\\d+`, 'g');
    const under = new RegExp(`([/^÷∕⁄]\\s*)((?:\\d+\\.?\\d*|\\.\\d+)\\s*[${CROSS}${POINT}xX]\\s*10\\s*${RAISED_TO})`, 'g');
    return [...twoWaysOf(code), ...[...code.matchAll(flat)].map((m) => ({ from: m.index, to: m.index + m[0].length })),
      ...[...code.matchAll(under)].map((m) => ({ from: m.index + m[1].length, to: m.index + m[0].length }))];
  }

  /** Where on a line its expressions begin: past its equation, or the name it begins with; its end where it has none. */
  function expressionsAt(code, section) {
    if (NAMED.has(section)) return /^\s*[^\s,;=]*/.exec(code)[0].length;
    if ((section === 'SETTINGS' || section === 'OUTPUT') && code.includes('=')) return code.indexOf('=');
    if (!EQUATIONS.has(section)) return code.length;
    let depth = 0;
    for (let i = 0; i < code.length; i += 1) {
      if ('([{'.includes(code[i])) depth += 1;
      else if (')]}'.includes(code[i])) depth -= 1;
      else if (code[i] === ',' && !depth) return i;
    }
    return code.length;
  }

  /** Where a line has words that are shown as they are written: what the clock counts, the unit of an output; its end where it has none. */
  function wordsAt(code, section) {
    if (section === 'SETTINGS' && /^\s*CLOCK\s*=/i.test(code)) return 0;
    const unit = section === 'OUTPUT' ? /,\s*unit\s*=/i.exec(code) : null;
    return unit ? unit.index : code.length;
  }

  /**
   * A line's code, the comment off it, as it is read in its section: a minus,
   * a blank and a letter of print's as the plain one; 1.0×10⁻³ as 1.0e-003;
   * print's times and over in an expression as * and /; an arrow with a blank
   * on either side as =>, <=> or <=. It is as long as the line, so that what
   * is found on it stands in the same columns of the text. Only what can mean
   * nothing else is changed: marksOf and twoWaysOf have the rest.
   */
  function evened(code, section = '') {
    if (!UNEVEN.test(code)) return code;
    const end = wordsAt(code, section);
    if (end < code.length) return evened(code.slice(0, end), section) + code.slice(end);
    const was = code.replace(BLANK, ' ').replace(DASHES, '-').replace(WIDE, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
      .replace(UNSEEN_AT_AN_END, (m) => ' '.repeat(m.length));
    let s = was.replace(SCIENTIFIC, (...m) => `${m[1]}${m[2]}${inColumns(raisedTo(m, 4), m[3].length)}`)
      .replace(TEN, (m, before, n) => `${before}1${inColumns(plain(n).replace(/^\+/, ''), n.length + 1)}`);
    const at = expressionsAt(s, section);
    s = s.slice(0, at) + s.slice(at).replace(SIGNS, (c) => (CROSS.includes(c) || POINT.includes(c) ? '*' : '÷∕⁄'.includes(c) ? '/' : c));
    for (const { from, to } of unsureOn(was)) s = s.slice(0, from) + was.slice(from, to) + s.slice(to);
    if (section && !EQUATIONS.has(section)) return s;
    for (const m of s.matchAll(APART)) {
      const now = m[2] ? '<=>' : m[3] ? '=>' : '<=';
      let from = m.index + m[1].length;
      let to = m.index + m[0].length;
      // One shorter than the plain arrow takes in the blank before it, and the one after it where that is not enough.
      if (to - from < now.length && m[1]) from -= 1;
      if (to - from < now.length && s[to] === ' ') to += 1;
      if (to - from >= now.length) s = s.slice(0, from) + now.padEnd(to - from) + s.slice(to);
    }
    return s;
  }

  /** What was read, in words: the exponents that evened fills up with noughts without them, 1.0e-3. */
  const shown = (s) => String(s).replace(/(^|[^\w.])((?:\d+\.?\d*|\.\d+)[eE][-+]?)0+(?=\d)/g, '$1$2');

  /** Times a power of ten as evened leaves it: the 5×10-3 of older print, 2 x10^-3, k×10-3. */
  const POWER = new RegExp(`((?:\\d\\.?)?)(\\s*[${CROSS}${POINT}xX]\\s*10\\s*(?:${RAISED_TO}|([-+]\\d+)(?![\\d.])))`, 'g');

  /**
   * What on a line as it is read (evened) has to be written otherwise:
   * [{ from, to, insert, kind }] in the order of the line, none over another.
   * Kinds: 'arrow', one with no blank beside it; 'number', a power of ten;
   * 'sign', a raised power, and print's times where evened leaves it;
   * 'hidden', a character that cannot be seen. `known` says of a name whether
   * the text has it: of A-> B it tells whether the minus is the arrow's or
   * A-'s.
   */
  function marksOf(code, known = () => false) {
    const out = [];
    const add = (from, to, insert, kind) => {
      if (code.slice(from, to) !== insert && !out.some((e) => from < e.to && to > e.from)) out.push({ from, to, insert, kind });
    };
    for (const m of code.matchAll(HIDDEN)) add(m.index, m.index + 1, '', 'hidden');
    for (const m of code.matchAll(ARROW)) {
      let from = m.index;
      const to = from + m[0].length;
      if (/^(?:<=>|=>|<=)$/.test(m[0])) continue;
      const tight = from > 0 && !/\s/.test(code[from - 1]);
      if (m[2] && tight && m[0][0] === '-') {
        const name = /[^\s,;]*$/.exec(code.slice(0, from))[0].replace(/^\d+(?=[A-Za-z])/, '');
        if (known(`${name}-`) && !known(name)) from += 1;
      }
      const after = to < code.length && !/\s/.test(code[to]);
      add(from, to, `${tight ? ' ' : ''}${m[1] ? '<=>' : m[2] ? '=>' : '<='}${after ? ' ' : ''}`, 'arrow');
    }
    for (const m of code.matchAll(POWER)) {
      const letter = /^\s*[xX]/.test(m[2]);
      const n = m[7] ? m[7].replace(/^\+/, '') : raisedTo(m, 3);
      // An x with no number before it is a name's, x10-3 as well.
      if (m[1]) add(m.index + m[1].length, m.index + m[0].length, `e${n}`, 'number');
      else if (!letter) add(m.index + /^\s*/.exec(m[2])[0].length, m.index + m[0].length, `*1e${n}`, 'number');
    }
    for (const m of code.matchAll(new RegExp(`([\\])}A-Za-z0-9])(${RAISED_NUMBER})`, 'g'))) {
      const n = plain(m[2]);
      add(m.index + 1, m.index + m[0].length, /^\d+$/.test(n) ? `^${n}` : `^(${n})`, 'sign');
    }
    const unsure = twoWaysOf(code);
    for (const m of code.matchAll(new RegExp(`[${CROSS}${POINT}]`, 'g'))) add(m.index, m.index + 1, '*', 'sign');
    return out.filter((e) => !unsure.some((t) => e.from < t.to && e.to > t.from)).sort((a, b) => a.from - b.from);
  }

  /* ---------------------------------------------------------------------
     Units
     --------------------------------------------------------------------- */
  const YEAR = 365.25 * 86400;
  /** Each unit: how much of what, in metres, seconds, moles, kilograms, kelvin, pascal, joules. */
  const UNITS = (() => {
    const out = new Map();
    const put = (names, value, dims) => names.split(' ').forEach((n) => out.set(n, { value, dims }));
    const PREFIX = [['', 1], ['k', 1e3], ['c', 1e-2], ['m', 1e-3], ['u', 1e-6], ['µ', 1e-6], ['n', 1e-9], ['p', 1e-12]];
    const scaled = (symbols, value, dims, which) => PREFIX.filter(([p]) => which.includes(p || '1'))
      .forEach(([p, f]) => put(symbols.split(' ').map((s) => p + s).join(' '), Number((value * f).toPrecision(12)), dims));
    scaled('m', 1, { m: 1 }, '1kcmuµn');
    put('dm', 0.1, { m: 1 });
    put('metre metres meter meters', 1, { m: 1 });
    scaled('L l', 1e-3, { m: 3 }, '1cmuµ');
    put('litre litres liter liters', 1e-3, { m: 3 });
    scaled('g', 1e-3, { kg: 1 }, '1kmuµn');
    scaled('mol', 1, { mol: 1 }, '1kmuµnp');
    put('mole moles', 1, { mol: 1 });
    scaled('eq', 1, { mol: 1 }, '1muµ');
    scaled('M', 1e3, { mol: 1, m: -3 }, '1muµnp');
    put('molar', 1e3, { mol: 1, m: -3 });
    put('kgw kgwater', 1, { kgw: 1 });
    put('molal', 1, { mol: 1, kgw: -1 });
    put('mmolal', 1e-3, { mol: 1, kgw: -1 });
    put('s sec secs second seconds', 1, { s: 1 });
    put('ms', 1e-3, { s: 1 });
    put('min mins minute minutes', 60, { s: 1 });
    put('h hr hrs hour hours', 3600, { s: 1 });
    put('d day days', 86400, { s: 1 });
    put('week weeks', 7 * 86400, { s: 1 });
    put('a y yr yrs year years', YEAR, { s: 1 });
    put('ka kyr', 1e3 * YEAR, { s: 1 });
    put('Ma Myr', 1e6 * YEAR, { s: 1 });
    put('Pa', 1, { Pa: 1 });
    put('kPa', 1e3, { Pa: 1 });
    put('MPa', 1e6, { Pa: 1 });
    put('bar', 1e5, { Pa: 1 });
    put('atm', 101325, { Pa: 1 });
    put('J', 1, { J: 1 });
    put('kJ', 1e3, { J: 1 });
    put('cal', 4.184, { J: 1 });
    put('kcal', 4184, { J: 1 });
    put('K kelvin Kelvin', 1, { K: 1 });
    put('°C degC ºC ℃ C Celsius celsius', 1, { C: 1 });
    put('% percent', 0.01, {});
    put('ppm', 1e-3, { kg: 1, m: -3 });
    put('ppb', 1e-6, { kg: 1, m: -3 });
    return out;
  })();

  /**
   * What a unit is: { times, over, of }, its size, times/over, in the units
   * of UNITS, and its dimensions as 'm2 s-1'; or null for what is none. A
   * product is written with blanks, points or *, a quotient with / or per, a
   * power as m2, m^2, m² or s-1: 1/s, s⁻¹, /s and per s are one. The size
   * is two numbers so that 7 cm, 7*1/100, is 0.07 to the last figure.
   */
  function unitOf(text) {
    const s = plain(String(text).replace(/μ/g, 'µ')).replace(/\*\*|\^/g, '').replace(/[·⋅∙•*×]/g, ' ').replace(/\bper\b/g, '/').trim();
    const dims = {};
    let times = 1;
    let over = 1;
    let any = false;
    let turn = 1;        // -1 for what comes next after a /
    let inside = 0;      // the same for all that is in brackets
    for (let i = 0; i < s.length;) {
      const c = s[i];
      if (/\s/.test(c)) { i += 1; continue; }
      if (c === '/') { turn = -1; i += 1; continue; }
      if (c === '(' && !inside) { inside = turn; turn = 1; i += 1; continue; }
      if (c === ')' && inside) { inside = 0; turn = 1; i += 1; continue; }
      const m = /^(?:1(?![\d.eE])|([A-Za-zµ°º℃%]+)([-+]?\d+(?![\d.]))?)/.exec(s.slice(i));
      const unit = m && m[1] ? UNITS.get(m[1]) : null;
      if (!m || (m[1] && !unit)) return null;
      if (unit) {
        const n = turn * (inside || 1) * (m[2] ? Number(m[2]) : 1);
        // A hundredth is a whole number taken to divide by.
        const part = unit.value < 1 && Number((1 / unit.value).toPrecision(12)) % 1 === 0 ? Number((1 / unit.value).toPrecision(12)) : 0;
        if ((part ? -n : n) > 0) times *= (part || unit.value) ** Math.abs(n); else over *= (part || unit.value) ** Math.abs(n);
        for (const [d, k] of Object.entries(unit.dims)) dims[d] = (dims[d] || 0) + k * n;
        any = true;
      }
      turn = 1;
      i += m[0].length;
    }
    if (!any || turn < 0) return null;
    return { times, over, of: Object.keys(dims).filter((d) => dims[d]).sort().map((d) => `${d}${dims[d]}`).join(' ') };
  }

  /** A number and the unit after it, { number, unit, times, over, of }: the two as written, and what the unit is; null for anything else. */
  function quantityOf(text) {
    const m = new RegExp(`^([-+]?${NUMBER}(?:\\s*\\*\\s*10\\s*(?:\\*\\*|\\^)\\s*[-+]?\\d+)?)\\s*(\\S.*)$`).exec(String(text).trim());
    const unit = m && unitOf(m[2]);
    return unit ? { number: m[1], unit: m[2], ...unit } : null;
  }

  /* ---------------------------------------------------------------------
     A list typed into a box
     --------------------------------------------------------------------- */

  /**
   * The words of a list of numbers, each with its point: { words }; or { why } where a comma may be either, a decimal one or
   * one between two numbers. With ; between the numbers a comma belongs to one of them; with a point anywhere, or in a row of
   * them with nothing but commas, 1,2,3, it stands between two. A unit written against its number stays there: 2,5h.
   */
  function listed(text) {
    const t = plain(String(text)).trim();
    const words = (at, own) => ({ words: t.split(at).filter(Boolean).map((w) => (own ? w.replace(/(\d),(\d)/, '$1.$2') : w)) });
    if (t.includes(';')) return words(/\s*;\s*|,?\s+/, true);
    const both = /\d+,\d+/.exec(t);
    if (!both || t.includes('.') || /^[^\s,]+(?:,[^\s,]+){2,}$/.test(t)) return words(/[\s,]+/);
    return { why: `${both[0]} may be one number or two: write ${both[0].replace(',', '.')}, or a blank after the comma` };
  }

  return { evened, shown, wordsAt, marksOf, twoWaysOf, nameOf, unitOf, quantityOf, listed, plain, HIDDEN, NUMBER, UNITS };
}));

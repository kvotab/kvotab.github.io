/* ==========================================================================
   WINNETKAKORT - PILES OF ONE'S OWN

   The cards a parent, a teacher or a child writes in, one on each line, and
   the link that hands such a pile to somebody else. No page here, so Node
   can run it (winnetkakort/tests/test-own.js).

   A LINE is one of these; the answer is worked out where it can be, and
   checked where it is given:

     7 · 8          a sum: + − · × * / : ÷, with = and an answer or without
     7 · ? = 56     the same, asked for the number left out
     6–9 · 6–9      a sum for every pair of numbers in the two spans
     25 % av 80     and 3/4 av 20, dubbelt av 35, hälften av 48, 12², √81
     Hur många ben har en spindel? = 8     anything whose answer is a number,
     1 fot = 12 tum                        with a unit after it or without

   A card that is in one of the page's own piles too has that card's key, so
   what is learnt here counts there. A line in words has a key of its own.
   ========================================================================== */

const WK_OWN = (() => {
  'use strict';

  const S = typeof WK_SETS !== 'undefined' ? WK_SETS : require('./winnetkakort-sets.js');
  const LIMITS = Object.freeze({ piles: 40, cards: 200, name: 40, text: 6000, line: 90, words: 60 });

  /* ── Reading a line ──────────────────────────────────────────────────── */

  const NUMBER = '\\d{1,3}(?: \\d{3})+(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?';
  const SPAN = '\\d{1,4}[-–]\\d{1,4}';
  const read = text => Number(text.replace(/ /g, '').replace('−', '-').replace(/[()]/g, '').replace(',', '.'));
  const SIGN = { '+': '+', '-': '-', '−': '-', '–': '-', '*': '*', '·': '*', '×': '*', x: '*', X: '*', '/': '/', ':': '/', '÷': '/' };
  const OPS = '[+\\-−–*·×xX/:÷]';
  /* A minus belongs to a number at the start of a line or in brackets. */
  const FIRST = `(?:[-−–] ?)?(?:${NUMBER})|\\?`;
  const SECOND = `${NUMBER}|\\([-−–] ?(?:${NUMBER})\\)|\\?`;
  const ANSWER = `[-−–]?(?:${NUMBER})`;

  const SUM = new RegExp(`^(${FIRST}) ?(${OPS}) ?(${SECOND})(?: ?= ?(${ANSWER}|\\?)?)?$`);
  /* Spans have no space inside them, and a minus between two has one on each side. */
  const SPANS = new RegExp(`^(${SPAN}|\\d{1,4})( [-−–] | ?[+*·×xX/:÷] ?)(${SPAN}|\\d{1,4})(?: ?= ?\\??)?$`);
  const END = `(?: ?= ?(${ANSWER})?\\??)?$`;
  const PART = new RegExp(`^(\\d{1,3}) ?/ ?(\\d{1,3}) av (${NUMBER})${END}`, 'i');
  const PERCENT = new RegExp(`^(${NUMBER}) ?% av (${NUMBER})${END}`, 'i');
  const TWICE = new RegExp(`^(dubbelt|dubbla|hälften) (?:av )?(${NUMBER})${END}`, 'i');
  const SQUARE = new RegExp(`^(\\d{1,4}) ?(?:²|\\^ ?2)${END}`);
  const ROOT = new RegExp(`^(?:√ ?|(?:kvadrat)?roten ur )(\\d{1,8})${END}`, 'i');
  const WORDS = new RegExp(`^(.*?\\S) ?= ?(${ANSWER}) ?([^\\d=][^=]{0,14})?$`);
  /* "1. ", "a) ": the numbering of a sheet somebody pasted. */
  const NUMBERED = /^\(?(?:\d{1,2}|[a-zåäö])[.)] +(?=\S)/i;

  class Unread extends Error {}
  const no = why => { throw new Unread(why); };

  /* The answers a child can type: not past a million, no more than four decimals. */
  function answerable(x) {
    if (!Number.isFinite(x)) no('går inte att räkna ut');
    if (Math.abs(x) > 1e6) no('har ett för stort svar');
    if (Math.abs(x * 1e4 - Math.round(x * 1e4)) > 1e-6) no('går inte jämnt ut');
    return x;
  }

  function same(said, x, line) {
    if (said !== undefined && said !== '' && said !== '?' && !S.sameNumber(read(said), x)) no(`blir ${S.fmtPlain(x)}, inte ${S.fmtPlain(read(said))}`);
    return line;
  }

  /* A sum's own card: the page's fact where it has one, for its hint. */
  function sum(sym, a, b, form) {
    if (sym === '/' && b === 0) no('går inte: det går inte att dela med noll');
    const f = S.make.op(sym, a, b, { hint: S.make.stepHint, own: true });
    answerable(f.c);
    const known = S.factByKey[f.key];
    if (known && known.kind === 'op') Object.assign(f, { hint: known.hint, pic: known.pic, neg: known.neg });
    if (a < 0 || b < 0 || f.c < 0) f.neg = true;
    /* ? · 0 = 0 is right whatever the number: such a card is asked one way. */
    f.forms = ['c'];
    if (!f.neg && (sym === '+' || sym === '-' || (a !== 0 && b !== 0))) f.forms = ['c', 'b', 'a'];
    f.form0 = f.forms.includes(form) ? form : 'c';
    return f;
  }

  const words = (key, tokens, answer, hint) => {
    const known = S.factByKey[key];
    return S.make.text(key, tokens, answerable(answer), { hint: known ? known.hint : hint, note: known ? known.note : undefined, own: true });
  };

  function fromSum(m) {
    const [, left, mark, right, end] = m;
    const sym = SIGN[mark];
    const unknown = [left, right, end].filter(x => x === '?').length;
    if (unknown > 1) no('har fler än ett frågetecken');
    if (left !== '?' && right !== '?') {
      const f = sum(sym, read(left), read(right), 'c');
      same(end, f.c);
      return [f];
    }
    if (end === undefined || end === '') no('behöver ett svar efter =');
    const c = read(end), known = read(left === '?' ? right : left);
    const missing = left === '?'
      ? { '+': c - known, '-': c + known, '*': c / known, '/': c * known }[sym]
      : { '+': c - known, '-': known - c, '*': c / known, '/': known / c }[sym];
    answerable(missing);
    const f = left === '?' ? sum(sym, missing, known, 'a') : sum(sym, known, missing, 'b');
    if (!S.sameNumber(f.c, c)) no('går inte jämnt ut');
    if (f.form0 === 'c') no('går inte att fråga så');
    return [f];
  }

  /* 6–9 · 6–9: every pair. A division only where it comes out even, a
     subtraction only down to 0. */
  function fromSpans(m) {
    const ends = text => (/[-–]/.test(text) ? text.split(/[-–]/).map(Number) : [Number(text), Number(text)]);
    const [a0, a1] = ends(m[1]), [b0, b1] = ends(m[3]);
    if (a0 > a1 || b0 > b1) no('har ett spann som går baklänges');
    if ((a1 - a0 + 1) * (b1 - b0 + 1) > LIMITS.cards * 4) no('ger för många kort');
    const sym = SIGN[m[2].trim()], out = [];
    for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) {
      if (sym === '/' && (b === 0 || a % b !== 0)) continue;
      if (sym === '-' && b > a) continue;
      out.push(sum(sym, a, b, 'c'));
    }
    if (!out.length) no('ger inga kort');
    return out;
  }

  /** The cards of one line; throws Unread with the reason in words. */
  function readLine(line) {
    let m;
    const { num } = S.make, BLANK = S.BLANK;
    if ((m = SPANS.exec(line)) && /\d[-–]\d/.test(m[1] + ' ' + m[3])) return fromSpans(m);
    if ((m = SUM.exec(line))) return fromSum(m);
    if ((m = PART.exec(line))) {
      const p = +m[1], q = +m[2], n = read(m[3]);
      if (q === 0) no('går inte: det går inte att dela med noll');
      const f = words(`of:${p}/${q}:${n}`, [{ frac: [p, q] }, 'av', num(n), '=', BLANK], (n / q) * p, p < q ? S.make.fractionOfHint(p, q, n) : '');
      same(m[4], f.answer);
      return [f];
    }
    if ((m = PERCENT.exec(line))) {
      const p = read(m[1]), n = read(m[2]);
      const f = words(`pct:${p}:${n}`, [num(p), '%', 'av', num(n), '=', BLANK], (n * p) / 100,
        S.make.PERCENT_HINTS[p] || `Räkna ut 1 % av ${S.fmtPlain(n)} först: en hundradel.`);
      same(m[3], f.answer);
      return [f];
    }
    if ((m = TWICE.exec(line))) {
      const n = read(m[2]), half = m[1].toLowerCase() === 'hälften', whole = Number.isInteger(n);
      const f = half ? words(`half:${n}`, ['Hälften av', num(n), '=', BLANK], n / 2, whole ? S.make.halfHint(n) : '')
        : words(`dbl:${n}`, ['Dubbelt av', num(n), '=', BLANK], n * 2, whole ? S.make.doubleHint(n) : '');
      same(m[3], f.answer);
      return [f];
    }
    if ((m = SQUARE.exec(line))) {
      const n = +m[1], f = words(`sq:${n}`, [{ pow: [n, 2] }, '=', BLANK], n * n, `${n}² betyder ${n} · ${n}.`);
      same(m[2], f.answer);
      return [f];
    }
    if ((m = ROOT.exec(line))) {
      const n = +m[1], f = words(`sqrt:${n}`, [{ sqrt: n }, '=', BLANK], Math.sqrt(n), `Vilket tal gånger sig självt blir ${n}?`);
      same(m[2], f.answer);
      return [f];
    }
    if ((m = WORDS.exec(line)) && /\p{L}/u.test(m[1])) {
      const asked = m[1].trim(), unit = (m[3] || '').trim();
      if (asked.length > LIMITS.words) no(`har en för lång fråga (högst ${LIMITS.words} tecken)`);
      const x = answerable(read(m[2]));
      const tokens = [asked, ...(/\?$/.test(asked) ? [] : ['=']), BLANK, ...(unit ? [unit] : [])];
      return [S.make.text(`egen:${asked.toLowerCase()}=${x}${unit && ' ' + unit.toLowerCase()}`, tokens, x, { own: true })];
    }
    if (!line.includes('=') && /\p{L}/u.test(line)) no('behöver ett = och ett svar');
    return no('går inte att förstå');
  }

  /**
   * All the lines of a pile.
   *
   * @param {string} text
   * @returns {{facts: Object[], errors: {line: number, text: string, why: string}[]}}
   */
  function readCards(text) {
    const facts = [], errors = [], seen = new Set();
    String(text).split(/\r\n|\r|\n/).forEach((raw, i) => {
      const line = raw.replace(/[\s\u00a0\u2009\u202f]+/g, ' ').trim().replace(NUMBERED, '');
      if (!line) return;
      try {
        if (line.length > LIMITS.line) no(`är för lång (högst ${LIMITS.line} tecken)`);
        for (const f of readLine(line)) {
          const id = `${f.key}|${f.form0 || ''}`;
          if (seen.has(id)) continue;
          if (facts.length >= LIMITS.cards) no(`ryms inte: en hög har högst ${LIMITS.cards} kort`);
          seen.add(id);
          facts.push(f);
        }
      } catch (e) {
        if (!(e instanceof Unread)) throw e;
        errors.push({ line: i + 1, text: line.slice(0, 40), why: e.message });
      }
    });
    return { facts, errors };
  }

  /** The pile as the page's other piles are: id, title, facts. */
  function pileOf(own) {
    const facts = readCards(own.text).facts.map(f => Object.assign(f, { set: own.id }));
    return { id: own.id, title: own.name, group: 'egna', color: 'accent', facts, own: true };
  }

  /* ── The link ────────────────────────────────────────────────────────── */

  const toBase64Url = bytes => {
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const fromBase64Url = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

  const tidyName = name => (typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, LIMITS.name).trim() : '') || 'Min hög';

  /** What goes after #hog= in a link: the pile's name and its lines. */
  const encode = own => toBase64Url(new TextEncoder().encode(JSON.stringify({ n: own.name, k: own.text })));

  /** The pile in a link, or null: nothing is believed until it has been read as a pile. */
  function decode(code) {
    try {
      const o = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(fromBase64Url(code)));
      if (!o || typeof o.k !== 'string' || o.k.length > LIMITS.text) return null;
      const n = readCards(o.k).facts.length;
      return n ? { name: tidyName(o.n), text: o.k, n } : null;
    } catch (e) {
      return null; // not base64, not UTF-8 or not JSON: a link cut short or changed on its way
    }
  }

  return { LIMITS, readCards, pileOf, encode, decode, tidyName };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = WK_OWN;

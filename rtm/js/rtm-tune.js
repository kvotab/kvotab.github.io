/* ==========================================================================
   RTM.HTML: A NUMBER OF THE MODEL MOVED, THE RULES

   What Try a number (rtm-ui-tune.js) goes by, with no page in it:

     numbersIn(text, model)           the numbers of a model text that can be
                                      moved
     placesOf(text, vary, withValue)  where a number stands in the model text,
                                      and how it is written there
     numberAt(text, pos, model)       which of the numbers stands at a place
     putIn(places, number)            the text with another number there
     editOf(was, now)                 what differs between two texts, as one edit
     rangeOf(value, vary, top)        the slider for a number: from where to
                                      where, by equal steps or equal factors
     tickOf(range, value)             where on the slider a value lies
     valueAt(range, tick)             the value there
     readNumber(typed)                a number as typed, a decimal comma taken

   `vary` is what a sweep varies (RtmModel.withValue): { kind, name }, kind
   being setting, parameter, initial, left, logK or rate. `model` is RtmModel.

   rtm/tests/test-tune.js runs these in Node.

   One global, RtmTune.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmTune = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // A number no model text has: put in, it shows where the number it replaces stood.
  const MARK = 123456789.125;
  const NUMBER = /^([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)(.*)$/;

  /**
   * Where the text gives the number: { value, was, parts } -- its value; as
   * it is written at each place, a parameter of several lines having several;
   * and the text around those places, which with another number between is
   * the text with that number in it (putIn). A time may carry its unit
   * (TEND = 10 d), which stays. Null where the text gives no number there:
   * an expression, or nothing.
   */
  function placesOf(text, vary, withValue) {
    let parts;
    try { parts = withValue(text, vary, MARK).split(String(MARK)); } catch (e) { return null; }
    if (parts.length < 2 || !text.startsWith(parts[0])) return null;
    const was = [];
    let at = parts[0].length;
    for (let i = 1; i < parts.length; i += 1) {
      // The number is on one line, and what follows it there is as it was: what is between is the number.
      const nl = parts[i].indexOf('\n');
      const after = nl < 0 ? parts[i] : parts[i].slice(0, nl);
      let end = text.indexOf('\n', at);
      if (end < 0) end = text.length;
      if (!text.slice(at, end).endsWith(after)) return null;
      const m = NUMBER.exec(text.slice(at, end - after.length));
      if (!m || (m[2] && !(vary.kind === 'setting' && /^\s*[A-Za-z]+\s*$/.test(m[2])))) return null;
      was.push(m[1]);
      parts[i] = m[2] + parts[i];
      at += m[1].length + parts[i].length;
    }
    return at === text.length ? { value: Number(was[0]), was, parts } : null;
  }

  const MOVABLE = new Set(['number', 'int', 'time', 'temperature']);
  /**
   * The numbers a text gives, of those a sweep can vary: [{ kind, name,
   * value }], each once, in the order of the text -- a setting's, a
   * parameter's where each of its lines gives it one, a species' at the start
   * and flowing in, a reaction's constants and a relation's log K. Read off
   * the lines in one go; placesOf finds each of them, and nothing besides.
   */
  function numbersIn(text, { SETTINGS, tunables }) {
    const out = new Map();
    const put = (kind, name, value) => { if (!out.has(`${kind}:${name}`)) out.set(`${kind}:${name}`, { kind, name, value }); };
    const params = new Map();
    let section = '';
    for (const raw of String(text).split('\n')) {
      const code = raw.replace(/(^|\s)#.*$/, '').trim();
      if (!code) continue;
      const head = /^<\s*([A-Za-z_]+)(?:\s+[^\s<>]+)*\s*>$/.exec(code);
      if (head) { section = head[1].toUpperCase(); continue; }
      if (section === 'SETTINGS') {
        const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(code);
        const spec = m && SETTINGS[m[1].toUpperCase()];
        const n = spec && MOVABLE.has(spec.kind) && NUMBER.exec(m[2]);
        if (n && (!n[2] || /^\s*[A-Za-z]+$/.test(n[2]))) put('setting', m[1].toUpperCase(), Number(n[1]));
      } else if (section === 'PARAMETERS') {
        const m = /^([A-Za-z_][A-Za-z0-9_]*)\s+\S+\s+(.+?)(?:\s+(?:fracture|matrix))?$/i.exec(code);
        const n = m && NUMBER.exec(m[2]);
        if (m) params.set(m[1], !n || n[2] ? null : params.has(m[1]) ? params.get(m[1]) : Number(n[1]));
      } else if (section === 'SPECIES') {
        const words = code.split(/[\s,;]+/).filter(Boolean);
        // The first that is neither a key=value nor one of the language's own words, which are letters alone.
        const start = NUMBER.exec(words.slice(1).find((w) => !w.includes('=') && !/^[A-Za-z_]+$/.test(w)) || '');
        if (start && !start[2]) put('initial', words[0], Number(start[1]));
        const left = NUMBER.exec((words.find((w) => /^left=/i.test(w)) || '').slice(5));
        if (left && !left[2]) put('left', words[0], Number(left[1]));
      }
    }
    for (const [name, value] of params) if (value !== null) put('parameter', name, value);
    for (const { kind, name, value } of tunables(text)) put(kind, name, value);
    return [...out.values()];
  }

  /**
   * Which of the numbers of the text stands at a place: { kind, name, value,
   * start, end }, the last two where in the text it is written; or null. The
   * caret is on it or against it.
   */
  function numberAt(text, pos, model) {
    const s = String(text);
    const from = s.lastIndexOf('\n', pos - 1) + 1;
    const nl = s.indexOf('\n', from);
    const line = s.slice(from, nl < 0 ? s.length : nl);
    if (![...line.matchAll(/\d+\.?\d*|\.\d+/g)].some((m) => pos - from >= m.index - 1 && pos - from <= m.index + m[0].length + 1)) return null;
    // Only what the line names can be on it: a reaction's constant and a log K by the equation, its blanks as one.
    const said = line.replace(/\s+/g, ' ');
    const named = (x) => (x.kind === 'setting' ? said.toUpperCase().includes(x.name)
      : said.includes(x.kind === 'rate' ? x.name.slice(0, x.name.lastIndexOf(' | ')) : x.name));
    for (const x of numbersIn(s, model)) {
      const p = named(x) && placesOf(s, x, model.withValue);
      let at = 0;
      for (let i = 0; p && i < p.was.length; i += 1) {
        at += p.parts[i].length;
        const end = at + p.was[i].length;
        if (pos >= at && pos <= end) return { ...x, start: at, end };
        at = end;
      }
    }
    return null;
  }

  /** The text with `number` where the places are: one for them all, or, an array, one for each. */
  const putIn = ({ parts }, number) => parts.reduce((all, part, i) => all + (Array.isArray(number) ? number[Math.min(i, number.length) - 1] : number) + part);

  /** What makes `now` of `was`: characters from to to replaced by insert, as few as will do. */
  function editOf(was, now) {
    let from = 0;
    while (from < was.length && from < now.length && was[from] === now[from]) from += 1;
    let a = was.length;
    let b = now.length;
    while (a > from && b > from && was[a - 1] === now[b - 1]) { a -= 1; b -= 1; }
    return { from, to: a, insert: now.slice(from, b) };
  }

  /** How many steps a slider has, from its one end to the other. */
  const TICKS = 200;
  // Settings that count something, and those that are a share of a whole.
  const WHOLE = new Set(['CELLS', 'MATRIX_CELLS', 'EXTRA_CELLS']);
  const SHARE = new Set(['POROSITY', 'MATRIX_POROSITY']);

  /**
   * The slider for a number that is `value` now: { lo, hi, log, whole, mid }.
   * A number above zero goes from a tenth of itself to ten times, by equal
   * factors: a rate or a concentration is known to so many times, not to so
   * much. One that counts cells goes from a quarter to four times, whole; a
   * porosity no further than 1; a temperature from 0 to 100 C; a log K three
   * to each side; a number below zero from twice itself to 0; and one that
   * is zero from there to `top`, the largest of its like in the model.
   */
  function rangeOf(value, vary, top = 1) {
    const name = vary.kind === 'setting' ? vary.name : '';
    if (vary.kind === 'logK') return { lo: value - 3, hi: value + 3, log: false, whole: false, mid: value };
    if (name === 'TEMPERATURE' && value >= 0 && value <= 100) return { lo: 0, hi: 100, log: false, whole: false, mid: value };
    if (WHOLE.has(name) && value >= 1) return { lo: Math.max(1, Math.round(value / 4)), hi: Math.round(value * 4), log: true, whole: true, mid: value };
    if (value > 0) return { lo: value / 10, hi: SHARE.has(name) && value <= 1 ? Math.min(1, value * 10) : value * 10, log: true, whole: false, mid: value };
    if (value < 0) return { lo: 2 * value, hi: 0, log: false, whole: false, mid: value };
    return { lo: 0, hi: top > 0 ? top : 1, log: false, whole: false, mid: 0 };
  }

  /** Where on the slider a value lies, 0 to TICKS; an end for one beyond it. */
  function tickOf(range, value) {
    const { lo, hi, log } = range;
    const share = log ? Math.log(value / lo) / Math.log(hi / lo) : (value - lo) / (hi - lo);
    return Math.round(Math.max(0, Math.min(1, share || 0)) * TICKS);
  }

  /** The value there: the number the slider was made for exactly, where that lies; elsewhere rounded to what a step of it is worth. */
  function valueAt(range, tick) {
    const { lo, hi, log, whole, mid } = range;
    if (Number(tick) === tickOf(range, mid)) return mid;
    const share = Math.max(0, Math.min(1, Number(tick) / TICKS));
    const v = log ? lo * (hi / lo) ** share : lo + (hi - lo) * share;
    if (whole) return Math.round(v);
    if (log) return Number(v.toPrecision(3));
    // As many decimals as tell one step from the next.
    return Number(v.toFixed(Math.min(20, Math.max(0, Math.ceil(-Math.log10((hi - lo) / TICKS))))));
  }

  /** A number as it is typed, as the text will have it: 0,5 is 0.5, and what is no number is ''. */
  function readNumber(typed) {
    const t = String(typed).trim().replace(/\u2212/g, '-').replace(/^([-+]?\d*),(\d+(?:[eE][-+]?\d+)?)$/, '$1.$2');
    const m = NUMBER.exec(t);
    return m && !m[2] && Number.isFinite(Number(m[1])) ? m[1] : '';
  }

  return { TICKS, numbersIn, placesOf, numberAt, putIn, editOf, rangeOf, tickOf, valueAt, readNumber };
}));

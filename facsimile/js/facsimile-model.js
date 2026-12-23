/* ==========================================================================
   FACSIMILE-STYLE REACTION MODELS: PARSER AND CODE GENERATOR

   Turns a model text (settings, constants, tables, thermodynamic data,
   initial values, equations, reactions, events, outputs) into JavaScript
   functions the solvers in facsimile-solver.js can integrate:

     rhs(t, y, P, H, out)    dy/dt
     jac(t, y, P, H, V)      df/dy, the values of a sparse pattern built
                             symbolically from the equations
     observe(t, y, P, H, out) the equations and outputs at a state
     events(t, y, P, H, out) the event expressions
     init(t0, y, P, H, speciesToo) the <INITIAL> section

   The Jacobian is exact rather than differenced: every expression is
   compiled together with its gradient with respect to the species it
   depends on (forward-mode differentiation at compile time, one term per
   species), so a rate constant that depends on the third-body concentration
   M contributes the right entries in the O2, N2, H2O, AR, H2 and NH3 columns,
   and a step or ramp contributes 0 across its kink rather than the large
   artefact a finite difference reports there.

   The file runs unchanged in a page, in a Web Worker (by importScripts, in
   facsimile-worker-entry.js and in rtm.html's two workers) and in Node
   (require); it exposes one global, FacsimileModel.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.FacsimileModel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------------
     Errors carry the line they refer to, so the editor can point at it.
     ------------------------------------------------------------------------ */
  class ModelError extends Error {
    constructor(message, line) {
      super(line ? `Line ${line}: ${message}` : message);
      this.name = 'ModelError';
      this.line = line || 0;
    }
  }

  /* ------------------------------------------------------------------------
     Expression tokenizer and parser
     ------------------------------------------------------------------------ */
  const NUM_RE = /^(?:\d+\.?\d*|\.\d+)(?:[eEdD][+-]?\d+)?/;
  const ID_RE = /^[A-Za-z_][A-Za-z0-9_]*/;

  function tokenize(src, line) {
    const tokens = [];
    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') { i++; continue; }
      const rest = src.slice(i);
      let m;
      if ((m = NUM_RE.exec(rest))) {
        // FACSIMILE writes double precision exponents with a D.
        tokens.push({ t: 'num', v: parseFloat(m[0].replace(/[dD]/, 'e')), pos: i });
        i += m[0].length;
        continue;
      }
      if ((m = ID_RE.exec(rest))) {
        tokens.push({ t: 'id', v: m[0], pos: i });
        i += m[0].length;
        continue;
      }
      if (rest.startsWith('**')) { tokens.push({ t: 'op', v: '**', pos: i }); i += 2; continue; }
      if ('+-*/^@(),'.includes(ch)) {
        tokens.push({ t: 'op', v: ch === '^' || ch === '@' ? '**' : ch, pos: i });
        i++;
        continue;
      }
      throw new ModelError(`Unexpected character "${ch}" in "${src}"`, line);
    }
    return tokens;
  }

  /**
   * Grammar (lowest to highest precedence):
   *   sum     := product (('+'|'-') product)*
   *   product := unary (('*'|'/') unary)*
   *   unary   := ('-'|'+') unary | power
   *   power   := atom ('**' unary)?          right associative; -x**2 = -(x**2), x**-2 allowed
   *   atom    := number | name | name '(' args ')' | '(' sum ')'
   */
  function parseExpression(src, line) {
    const tokens = tokenize(src, line);
    let k = 0;
    const peek = () => tokens[k];
    const next = () => tokens[k++];
    const expectOp = (v) => {
      const tok = next();
      if (!tok || tok.t !== 'op' || tok.v !== v) {
        throw new ModelError(`Expected "${v}" in "${src}"`, line);
      }
    };
    function sum() {
      let node = product();
      while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
        const op = next().v;
        node = { type: 'bin', op, l: node, r: product() };
      }
      return node;
    }
    function product() {
      let node = unary();
      while (peek() && peek().t === 'op' && (peek().v === '*' || peek().v === '/')) {
        const op = next().v;
        node = { type: 'bin', op, l: node, r: unary() };
      }
      return node;
    }
    function unary() {
      const tok = peek();
      if (tok && tok.t === 'op' && (tok.v === '-' || tok.v === '+')) {
        next();
        const a = unary();
        return tok.v === '-' ? { type: 'neg', a } : a;
      }
      return power();
    }
    function power() {
      const base = atom();
      const tok = peek();
      if (tok && tok.t === 'op' && tok.v === '**') {
        next();
        return { type: 'bin', op: '**', l: base, r: unary() };
      }
      return base;
    }
    function atom() {
      const tok = next();
      if (!tok) throw new ModelError(`Unexpected end of expression "${src}"`, line);
      if (tok.t === 'num') return { type: 'num', v: tok.v };
      if (tok.t === 'id') {
        if (peek() && peek().t === 'op' && peek().v === '(') {
          next();
          const args = [];
          if (!(peek() && peek().t === 'op' && peek().v === ')')) {
            args.push(sum());
            while (peek() && peek().t === 'op' && peek().v === ',') { next(); args.push(sum()); }
          }
          expectOp(')');
          return { type: 'call', name: tok.v, args };
        }
        return { type: 'id', name: tok.v };
      }
      if (tok.t === 'op' && tok.v === '(') {
        const node = sum();
        expectOp(')');
        return node;
      }
      throw new ModelError(`Unexpected "${tok.v}" in "${src}"`, line);
    }
    const node = sum();
    if (k !== tokens.length) {
      throw new ModelError(`Unexpected "${tokens[k].v}" after the expression in "${src}"`, line);
    }
    return node;
  }

  /* Functions the expression language knows, with the JavaScript they become. */
  const FUNCTIONS = {
    exp: { n: 1, js: 'Math.exp' },
    log: { n: 1, js: 'Math.log' },
    ln: { n: 1, js: 'Math.log' },
    log10: { n: 1, js: 'Math.log10' },
    sqrt: { n: 1, js: 'Math.sqrt' },
    abs: { n: 1, js: 'Math.abs' },
    min: { n: 2, js: 'Math.min' },
    max: { n: 2, js: 'Math.max' },
    pow: { n: 2, js: 'Math.pow' },
    ramp: { n: 1 },     // max(x, 0), FACSIMILE's RAMP
    step: { n: 1 },     // 1 for x > 0, else 0 (derivative 0)
    // FACSIMILE's own trigonometric and miscellaneous functions (User Guide
    // 9.3). STEPF differs from step at zero, where FACSIMILE gives 1.
    sin: { n: 1 },
    cos: { n: 1 },
    tan: { n: 1 },
    atan: { n: 1 },
    artan: { n: 1 },    // FACSIMILE's spelling
    tanh: { n: 1 },
    stepf: { n: 1 },    // 1 for x >= 0, else 0 (FACSIMILE's STEPF)
    sign: { n: 1 },     // -1, 0, 1
    amod: { n: 2 },     // a - trunc(a/b)*b
    interp: { n: 2 },   // interp(TABLE, x): piecewise linear, clamped at the ends
    state: { n: 1 },    // state(X): the raw state variable of species X
    deriv: { n: 1 },    // deriv(X): dX/dt, in <OUTPUTS> only
  };

  /** Whether an expression calls a given function anywhere. */
  function hasCall(ast, name) {
    const calls = new Set();
    collectRefs(ast, new Set(), calls);
    return calls.has(name);
  }

  /* Names referenced by an expression, and whether it reads t. */
  function collectRefs(ast, refs, calls) {
    switch (ast.type) {
      case 'id': refs.add(ast.name); break;
      case 'neg': collectRefs(ast.a, refs, calls); break;
      case 'bin': collectRefs(ast.l, refs, calls); collectRefs(ast.r, refs, calls); break;
      case 'call': {
        const fname = ast.name.toLowerCase();
        if (calls) calls.add(fname);
        // The first argument of interp is a table name, not a value; the
        // argument of deriv is a species read through its derivative, which
        // depsOf() handles rather than treating it as an ordinary reference.
        ast.args.forEach((a, i) => {
          if (fname === 'interp' && i === 0 && a.type === 'id') return;
          if (fname === 'deriv' && i === 0 && a.type === 'id') return;
          collectRefs(a, refs, calls);
        });
        break;
      }
      default: break;
    }
    return refs;
  }

  /* ------------------------------------------------------------------------
     Model text parser
     ------------------------------------------------------------------------ */
  /** What <TIMES unit> may say, and how many seconds one of them is. */
  const TIME_UNITS = { s: 1, min: 60, h: 3600, d: 86400, y: 365.25 * 86400 };

  /**
   * One <TIMES> line, in the section's unit, as an array of numbers.
   *
   * Three forms, the first two of them FACSIMILE's (Technical Reference 4.1.1,
   * where an output list is a valuelist optionally followed by an increment):
   *
   *   1 2 3 4 4.5 5        values, in any order
   *   0 + 240 * 100        a first value and 100 further steps of 240
   *   1 .. 1e7 log 50      50 values from 1 to 1e7, logarithmically spaced
   *   0 .. 500 lin 21      21 values from 0 to 500, evenly spaced
   *
   * Numbers only: an output grid that moved with the settings would be a
   * second thing to keep in step with the scenario list, and the grid is a
   * property of the report, not of the case.
   */
  function parseTimesLine(code, line) {
    const num = (s) => {
      const v = Number(String(s).replace(/[dD]/, 'e'));
      if (!Number.isFinite(v)) throw new ModelError(`"${s}" is not a number`, line);
      return v;
    };
    let m = /^(\S+)\s*\.\.\s*(\S+)\s+(log|lin)\s+(\S+)$/i.exec(code);
    if (m) {
      const a = num(m[1]), b = num(m[2]), n = num(m[4]);
      if (!(Number.isInteger(n) && n >= 2)) throw new ModelError('The count must be a whole number of 2 or more', line);
      const log = m[3].toLowerCase() === 'log';
      if (log && !(a > 0 && b > 0)) throw new ModelError('A logarithmic range needs positive ends', line);
      const out = [];
      for (let k = 0; k < n; k++) {
        const f = k / (n - 1);
        out.push(log ? Math.pow(10, Math.log10(a) + f * (Math.log10(b) - Math.log10(a))) : a + f * (b - a));
      }
      return out;
    }
    m = /^(\S+)\s*\+\s*(\S+)\s*\*\s*(\S+)$/.exec(code);
    if (m) {
      const a = num(m[1]), step = num(m[2]), n = num(m[3]);
      if (!(Number.isInteger(n) && n >= 1)) throw new ModelError('The number of increments must be a whole number of 1 or more', line);
      if (!(step > 0)) throw new ModelError('The increment must be positive', line);
      const out = [a];
      for (let k = 1; k <= n; k++) out.push(a + k * step);
      return out;
    }
    if (/[+*]|\.\./.test(code)) {
      throw new ModelError(`A <TIMES> line is values, "first + step * count" or "from .. to log|lin count", got "${code}"`, line);
    }
    return code.split(/[\s,]+/).filter(Boolean).map(num);
  }

  const SECTION_RE = /^<\s*([A-Za-z][A-Za-z ]*?)(?:\s+([A-Za-z_][A-Za-z0-9_]*))?\s*>$/;

  /**
   * The section a line opens, or null for any other line: `name` in upper
   * case with its spaces collapsed, `arg` the word after it (`<TABLE NAME>`,
   * `<TIMES h>`) where there is one. facsimile.html's editor reads a text's
   * sections by this too, so that the page and the compiler agree on them.
   */
  function sectionOf(raw) {
    const m = SECTION_RE.exec(String(raw).trim());
    return m ? { name: m[1].trim().toUpperCase().replace(/\s+/g, ' '), arg: m[2] } : null;
  }

  /** Strips comments: '#', FACSIMILE's ';' terminator with trailing text, '!!' markers. */
  function stripComment(raw) {
    let line = raw;
    const hash = line.indexOf('#');
    let comment = '';
    if (hash >= 0) { comment = line.slice(hash + 1).trim(); line = line.slice(0, hash); }
    const bang = line.indexOf('!!');
    if (bang >= 0) line = line.slice(0, bang);
    const semi = line.indexOf(';');
    if (semi >= 0) {
      const after = line.slice(semi + 1).trim();
      if (after && !comment) comment = after;
      line = line.slice(0, semi);
    }
    return { code: line.trim(), comment };
  }

  function parseModelText(text) {
    const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
    const model = {
      settings: [], constants: [], species: [], tables: {}, thermo: [],
      initial: [], equations: [], reactions: [], events: [], outputs: [],
      times: [], timeUnit: 's', algebraic: [],
    };
    let section = null;
    let tableName = null;
    lines.forEach((raw, idx) => {
      const line = idx + 1;
      const trimmed = raw.trim();
      if (!trimmed) return;
      if (trimmed.startsWith('*')) return;              // FACSIMILE comment line
      const sec = sectionOf(trimmed);
      if (sec) {
        section = sec.name;
        tableName = null;
        if (section === 'TABLE') {
          if (!sec.arg) throw new ModelError('A table needs a name: <TABLE NAME>', line);
          tableName = sec.arg;
          if (model.tables[tableName]) throw new ModelError(`Table "${tableName}" is defined twice`, line);
          model.tables[tableName] = { name: tableName, x: [], y: [], line };
        } else if (section === 'TIMES') {
          const unit = (sec.arg || 's').toLowerCase();
          if (!TIME_UNITS[unit]) {
            throw new ModelError(`<TIMES ${sec.arg}>: the unit must be one of ${Object.keys(TIME_UNITS).join(', ')}`, line);
          }
          model.timeUnit = unit;
        } else if (sec.arg) {
          throw new ModelError(`Section <${section}> does not take a name`, line);
        }
        return;
      }
      const { code, comment } = stripComment(raw);
      if (!code) return;
      if (!section) throw new ModelError('Text before the first section; start with e.g. <SETTINGS>', line);
      switch (section) {
        case 'SETTINGS':
        case 'CONSTANTS':
        case 'INITIAL':
        case 'OUTPUTS':
        case 'EQUATIONS': {
          const eq = code.indexOf('=');
          if (eq < 0) throw new ModelError(`Expected NAME = expression, got "${code}"`, line);
          let name = code.slice(0, eq).trim();
          const expr = code.slice(eq + 1).trim();
          if (!expr) throw new ModelError(`"${name}" has no value`, line);
          let substitution = false;
          if (section === 'EQUATIONS' && name.startsWith('@')) { substitution = true; name = name.slice(1).trim(); }
          if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new ModelError(`"${name}" is not a valid name`, line);
          const entry = { name, expr, line, comment, substitution };
          const key = { SETTINGS: 'settings', CONSTANTS: 'constants', INITIAL: 'initial', OUTPUTS: 'outputs', EQUATIONS: 'equations' }[section];
          model[key].push(entry);
          break;
        }
        case 'SPECIES':
          code.split(/[\s,]+/).filter(Boolean).forEach((name) => {
            if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new ModelError(`"${name}" is not a valid species name`, line);
            if (!model.species.includes(name)) model.species.push(name);
          });
          break;
        case 'TABLE': {
          const nums = code.split(/[\s,]+/).filter(Boolean).map(Number);
          if (nums.length !== 2 || nums.some((v) => !Number.isFinite(v))) {
            throw new ModelError(`A table row is two numbers, got "${code}"`, line);
          }
          const tab = model.tables[tableName];
          if (tab.x.length && nums[0] <= tab.x[tab.x.length - 1]) {
            throw new ModelError(`Table "${tableName}": x must increase (${nums[0]} after ${tab.x[tab.x.length - 1]})`, line);
          }
          tab.x.push(nums[0]);
          tab.y.push(nums[1]);
          break;
        }
        case 'THERMO': {
          const parts = code.split(/\s+/);
          if (parts.length !== 8) throw new ModelError(`A thermo row is a name and seven coefficients, got ${parts.length} fields`, line);
          const coef = parts.slice(1).map((s) => parseFloat(s.replace(/[dD]/, 'e')));
          if (coef.some((v) => !Number.isFinite(v))) throw new ModelError('A thermo coefficient is not a number', line);
          model.thermo.push({ name: parts[0], coef, line });
          break;
        }
        case 'TIMES':
          // A loop, not a spread: a range of 200,000 times would be as many
          // arguments to one call, past what the stack holds.
          for (const t of parseTimesLine(code, line)) model.times.push(t);
          break;
        case 'ALGEBRAIC': {
          // NAME : expression -- vary NAME to hold expression at zero.
          // ':' rather than '=' because this is not an assignment: the line
          // says what must be true of NAME, not what NAME is.
          const colon = code.indexOf(':');
          if (colon < 0) throw new ModelError('An algebraic line is "NAME : expression" — the solver varies NAME to hold the expression at zero', line);
          const name = code.slice(0, colon).trim();
          const expr = code.slice(colon + 1).trim();
          if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new ModelError(`"${name}" is not a valid name`, line);
          if (!expr) throw new ModelError(`"${name}" has no expression to hold at zero`, line);
          model.algebraic.push({ name, expr, line, comment });
          break;
        }
        case 'REACTIONS':
          model.reactions.push(parseReactionLine(code, comment, line));
          break;
        case 'EVENTS': {
          const parts = splitTop(code, ',');
          if (parts.length < 2) {
            throw new ModelError('An event is "expression, NAME = value" or "expression, stop" '
              + '(with up, down or both to choose the direction)', line);
          }
          // Two ways of saying when. A bare expression fires where it crosses
          // zero. "expression = v1 v2 v3" fires where the expression passes
          // each of those values, which is FACSIMILE's WHEN/WHENEVER
          // valuelist; it is the same thing said the way a reader thinks of
          // it, and it takes the value forms of <TIMES> as well, so
          // "TIMY = 0 + 50 * 10" is every fifty years for five hundred.
          let trigger = parts[0].trim();
          let values = null;
          const eq = splitTop(trigger, '=');
          if (eq.length > 2) throw new ModelError('An event trigger takes at most one "="', line);
          if (eq.length === 2) {
            trigger = eq[0].trim();
            if (!trigger) throw new ModelError('An event trigger needs an expression before the "="', line);
            values = parseTimesLine(eq[1].trim(), line);
            if (!values.length) throw new ModelError('An event trigger needs at least one value after the "="', line);
          }
          const assigns = [];
          let direction = null;
          let stop = false;
          let once = false;
          let mark = false;
          parts.slice(1).forEach((p) => {
            const word = p.trim().toLowerCase();
            if (word === 'up' || word === 'down' || word === 'both' || word === 'each') {
              if (direction !== null) throw new ModelError('An event may only give one direction', line);
              direction = word === 'up' ? 1 : word === 'down' ? -1 : 0;   // 'both' and 'each' are the same thing
              return;
            }
            if (word === 'stop') { stop = true; return; }
            if (word === 'once') { once = true; return; }
            // Recording the crossing is doing something: the time goes in the
            // run's event log and a line is drawn on the charts. It is what a
            // FACSIMILE clause whose only action was a CALL to an output
            // routine amounted to.
            if (word === 'mark') { mark = true; return; }
            const eq = p.indexOf('=');
            if (eq < 0) {
              throw new ModelError(`Expected NAME = value, up, down, both, once, mark or stop in the event, got "${p.trim()}"`, line);
            }
            assigns.push({ name: p.slice(0, eq).trim(), expr: p.slice(eq + 1).trim() });
          });
          if (!assigns.length && !stop && !mark) {
            throw new ModelError('An event must do something: assign a setting, stop the run, '
              + 'or say "mark" to record the crossing and draw it on the charts', line);
          }
          // A value list is several events that do the same thing: the
          // trigger for value v is the expression less v, which crosses zero
          // exactly where the expression passes v. One entry per value keeps
          // the solver's crossing machinery untouched.
          const dir = direction === null ? 1 : direction;
          const list = values === null ? [null] : values;
          list.forEach((v, k) => {
            model.events.push({
              expr: v === null ? trigger : `(${trigger}) - (${v})`,
              shown: v === null ? trigger : `${trigger} = ${v}`,
              assigns, direction: dir, stop, once, mark, line, comment,
              // Which of a list this is, so that "once" can mean "after the
              // last of them" rather than "after any of them".
              group: values === null ? null : `${line}`,
              last: values === null || k === list.length - 1,
            });
          });
          break;
        }
        default:
          throw new ModelError(`Unknown section <${section}>`, line);
      }
    });
    return model;
  }

  /** Splits at a separator outside parentheses. */
  function splitTop(s, sep) {
    const out = [];
    let depth = 0, cur = '';
    for (const ch of s) {
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (ch === sep && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    return out;
  }

  /**
   * One reaction line. Two forms:
   *   A + 2 B = C, kf = expr [, kb = expr | keq = expr]      or rf = / rb =
   *                          [, rate = NAME]  names the net rate
   *   [NAME]%kf[%kb] : A + 2 B = C          FACSIMILE, kf and kb rate constants
   *   [NAME] = expr : A = B                 FACSIMILE, an absolute rate
   *
   * A name before the first % (or before the = of an absolute rate) is
   * FACSIMILE's own way of asking for the net reaction rate as a quantity of
   * its own (Technical Reference 1.6); it is what the 170 FXn parameters of
   * the canister model are. Here it becomes an observable, reportable beside
   * the outputs and usable in them.
   */
  function parseReactionLine(code, comment, line) {
    let sides, spec = {};
    const colon = code.indexOf(':');
    const head = colon >= 0 ? code.slice(0, colon).trim() : '';
    const facsimile = colon >= 0 && /^(?:[A-Za-z_][A-Za-z0-9_]*\s*)?[%=]/.test(head);
    if (facsimile) {
      const named = /^([A-Za-z_][A-Za-z0-9_]*)\s*(?=[%=])/.exec(head);
      if (named) spec.rate = named[1];
      const rest = head.slice(named ? named[0].length : 0).trim();
      sides = code.slice(colon + 1).trim();
      if (rest.startsWith('=')) {
        spec.rf = rest.slice(1).trim();
        if (!spec.rf) throw new ModelError('An absolute rate needs an expression: "= expr : A = B"', line);
      } else {
        const rates = rest.split('%').map((s) => s.trim()).filter(Boolean);
        if (!rates.length || rates.length > 2) throw new ModelError('FACSIMILE reaction needs %kf or %kf%kb before the colon', line);
        spec.kf = rates[0];
        if (rates[1]) spec.kb = rates[1];
      }
    } else {
      if (colon >= 0) {
        // A colon means FACSIMILE's form was intended, and the head did not
        // parse as one. Saying so beats the error the page's own form gives,
        // which is about the species term the colon landed in.
        throw new ModelError(`A colon makes this FACSIMILE's reaction form, which needs a rate `
          + `before it: "%kf : A = B", "%kf%kb : A = B" or "= rate : A = B", with an optional `
          + `name for the net rate in front. Got "${head}" before the colon`, line);
      }
      const parts = splitTop(code, ',');
      sides = parts[0].trim();
      parts.slice(1).forEach((p) => {
        const eq = p.indexOf('=');
        if (eq < 0) throw new ModelError(`Expected kf = ..., kb = ..., keq = ..., rf = ... or rb = ..., got "${p.trim()}"`, line);
        const key = p.slice(0, eq).trim().toLowerCase();
        if (!['kf', 'kb', 'keq', 'rf', 'rb', 'rate'].includes(key)) throw new ModelError(`Unknown rate key "${key}" (use kf, kb, keq, rf, rb or rate)`, line);
        if (spec[key]) throw new ModelError(`"${key}" given twice`, line);
        spec[key] = p.slice(eq + 1).trim();
        if (key === 'rate' && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(spec.rate)) {
          throw new ModelError(`"rate = ${spec.rate}" needs a name for the net rate, not an expression`, line);
        }
      });
    }
    const eq = sides.indexOf('=');
    if (eq < 0) throw new ModelError(`A reaction needs "=" between reactants and products: "${code}"`, line);
    const reactants = parseSide(sides.slice(0, eq), line);
    const products = parseSide(sides.slice(eq + 1), line);
    if (!(spec.kf || spec.kb || spec.keq || spec.rf || spec.rb)) throw new ModelError('A reaction needs a rate: kf, rf (or FACSIMILE %k)', line);
    if (spec.keq && !spec.kf) throw new ModelError('keq needs kf', line);
    if (spec.kb && spec.keq) throw new ModelError('Give kb or keq, not both', line);
    if (spec.kf && spec.rf) throw new ModelError('Give kf or rf, not both', line);
    if (spec.rb && (spec.kb || spec.keq)) throw new ModelError('Give rb or kb/keq, not both', line);
    if (!reactants.length && spec.kf) {
      throw new ModelError('A reaction with no reactants needs an absolute rate rf, not kf', line);
    }
    if (spec.kb && !products.length) throw new ModelError('kb needs products', line);
    return { reactants, products, spec, rate: spec.rate || null, line, comment, text: code };
  }

  function parseSide(text, line) {
    const out = [];
    const t = text.trim();
    if (!t) return out;
    t.split('+').forEach((term) => {
      const s = term.trim();
      if (!s) throw new ModelError(`Empty term in "${text}"`, line);
      const m = /^(\d+)?\s*\*?\s*([A-Za-z_][A-Za-z0-9_]*)$/.exec(s);
      if (!m) throw new ModelError(`"${s}" is not a species term (write "2 OH" or "OH")`, line);
      const coef = m[1] ? parseInt(m[1], 10) : 1;
      if (!(coef > 0)) throw new ModelError(`Stoichiometric coefficient must be positive in "${s}"`, line);
      const found = out.find((x) => x.name === m[2]);
      if (found) found.coef += coef; else out.push({ name: m[2], coef });
    });
    return out;
  }

  /* ------------------------------------------------------------------------
     Table interpolation helpers, shared by the generated code (as H) and by
     the compile-time evaluator.
     ------------------------------------------------------------------------ */
  function interpTable(tab, x) {
    const xs = tab.x, ys = tab.y, n = xs.length;
    if (n === 1 || x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; }
    const f = (x - xs[lo]) / (xs[hi] - xs[lo]);
    return ys[lo] + f * (ys[hi] - ys[lo]);
  }
  function slopeTable(tab, x) {
    const xs = tab.x, ys = tab.y, n = xs.length;
    if (n === 1 || x <= xs[0] || x >= xs[n - 1]) return 0;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; }
    return (ys[hi] - ys[lo]) / (xs[hi] - xs[lo]);
  }

  /* ------------------------------------------------------------------------
     Compile-time evaluation of constant expressions
     ------------------------------------------------------------------------ */
  function evalAst(ast, lookup, tables, line) {
    switch (ast.type) {
      case 'num': return ast.v;
      case 'id': {
        const v = lookup(ast.name);
        if (v === undefined) throw new ModelError(`"${ast.name}" is not defined here`, line);
        return v;
      }
      case 'neg': return -evalAst(ast.a, lookup, tables, line);
      case 'bin': {
        const a = evalAst(ast.l, lookup, tables, line);
        const b = evalAst(ast.r, lookup, tables, line);
        switch (ast.op) {
          case '+': return a + b;
          case '-': return a - b;
          case '*': return a * b;
          case '/': return a / b;
          case '**': return Math.pow(a, b);
          default: throw new ModelError(`Unknown operator ${ast.op}`, line);
        }
      }
      case 'call': {
        const fn = ast.name.toLowerCase();
        const def = FUNCTIONS[fn];
        if (!def) throw new ModelError(`Unknown function "${ast.name}"`, line);
        if (fn === 'interp') {
          const tab = ast.args[0] && ast.args[0].type === 'id' ? resolveTable(ast.args[0].name, tables, lookup, line) : null;
          if (!tab) throw new ModelError('interp needs a table name as its first argument', line);
          return interpTable(tab, evalAst(ast.args[1], lookup, tables, line));
        }
        if (fn === 'state') throw new ModelError('state() can only be used in equations and outputs', line);
        if (ast.args.length !== def.n) throw new ModelError(`${ast.name} takes ${def.n} argument(s)`, line);
        const a = ast.args.map((x) => evalAst(x, lookup, tables, line));
        switch (fn) {
          case 'exp': return Math.exp(a[0]);
          case 'log': case 'ln': return Math.log(a[0]);
          case 'log10': return Math.log10(a[0]);
          case 'sqrt': return Math.sqrt(a[0]);
          case 'abs': return Math.abs(a[0]);
          case 'min': return Math.min(a[0], a[1]);
          case 'max': return Math.max(a[0], a[1]);
          case 'pow': return Math.pow(a[0], a[1]);
          case 'ramp': return a[0] > 0 ? a[0] : 0;
          case 'step': return a[0] > 0 ? 1 : 0;
          case 'stepf': return a[0] >= 0 ? 1 : 0;
          case 'sin': return Math.sin(a[0]);
          case 'cos': return Math.cos(a[0]);
          case 'tan': return Math.tan(a[0]);
          case 'atan': case 'artan': return Math.atan(a[0]);
          case 'tanh': return Math.tanh(a[0]);
          case 'sign': return Math.sign(a[0]);
          case 'amod': return a[0] - Math.trunc(a[0] / a[1]) * a[1];
          default: throw new ModelError(`Unknown function "${ast.name}"`, line);
        }
      }
      default: throw new ModelError('Bad expression', line);
    }
  }

  /** A table by name, or through a setting whose value is a table name. */
  function resolveTable(name, tables, lookup, line) {
    if (tables[name]) return tables[name];
    const alias = lookup ? lookup(name) : undefined;
    if (typeof alias === 'string' && tables[alias]) return tables[alias];
    if (typeof alias === 'string') throw new ModelError(`"${name}" refers to "${alias}", which is not a table`, line);
    return null;
  }

  /* ------------------------------------------------------------------------
     The code generator
     ------------------------------------------------------------------------ */

  /**
   * Emits straight-line JavaScript for value and gradient. A gradient is a
   * Map from species index to a code string; absent keys are structural zeros.
   */
  class Emitter {
    constructor(ctx) {
      this.ctx = ctx;              // { speciesIndex, P: name->index, tables: name->index, lookupEq(name), speciesRef(i), clamp }
      this.lines = [];
      this.n = 0;
      this.cse = new Map();
    }
    temp(code) {
      // Hoist repeated expressions; cheap and it keeps the derivative code small.
      if (this.cse.has(code)) return this.cse.get(code);
      const name = `v${this.n++}`;
      this.lines.push(`const ${name} = ${code};`);
      this.cse.set(code, name);
      return name;
    }
    isZero(g) { return !g || g.size === 0; }
    scale(g, factor) {                        // factor * g
      const out = new Map();
      if (factor === '0') return out;
      for (const [j, c] of g) out.set(j, this.mulCode(factor, c));
      return out;
    }
    add(a, b, sign = '+') {                   // a + b  or  a - b
      const out = new Map(a);
      for (const [j, c] of b) {
        if (out.has(j)) out.set(j, this.temp(`${out.get(j)} ${sign} ${c}`));
        else out.set(j, sign === '-' ? this.temp(`-${c}`) : c);
      }
      return out;
    }
    mulCode(a, b) {
      if (a === '1') return b;
      if (b === '1') return a;
      return this.temp(`${a} * ${b}`);
    }
    numLiteral(v) {
      const s = String(v);
      return /^-/.test(s) ? `(${s})` : s;
    }

    /** @returns {{v: string, g: Map<number,string>, num?: number}} */
    emit(ast, line) {
      switch (ast.type) {
        case 'num': return { v: this.numLiteral(ast.v), g: new Map(), num: ast.v };
        case 'id': return this.ctx.resolve(ast.name, line, this);
        case 'neg': {
          const a = this.emit(ast.a, line);
          if (a.num !== undefined) return { v: this.numLiteral(-a.num), g: new Map(), num: -a.num };
          return { v: this.temp(`-${a.v}`), g: this.isZero(a.g) ? new Map() : mapMap(a.g, (c) => this.temp(`-${c}`)) };
        }
        case 'bin': return this.emitBinary(ast, line);
        case 'call': return this.emitCall(ast, line);
        default: throw new ModelError('Bad expression node', line);
      }
    }

    emitBinary(ast, line) {
      const a = this.emit(ast.l, line);
      const b = this.emit(ast.r, line);
      // Constant folding of literal arithmetic.
      if (a.num !== undefined && b.num !== undefined) {
        const val = evalAst({ type: 'bin', op: ast.op, l: { type: 'num', v: a.num }, r: { type: 'num', v: b.num } }, () => undefined, {}, line);
        return { v: this.numLiteral(val), g: new Map(), num: val };
      }
      switch (ast.op) {
        case '+': return { v: this.temp(`${a.v} + ${b.v}`), g: this.add(a.g, b.g, '+') };
        case '-': return { v: this.temp(`${a.v} - ${b.v}`), g: this.add(a.g, b.g, '-') };
        case '*': {
          const v = this.temp(`${a.v} * ${b.v}`);
          // d(ab) = b da + a db
          const g = this.add(this.scale(a.g, b.v), this.scale(b.g, a.v));
          return { v, g };
        }
        case '/': {
          const v = this.temp(`${a.v} / ${b.v}`);
          // d(a/b) = da/b - a db/b^2 = (da - v db)/b
          let g = new Map();
          if (!this.isZero(a.g)) g = mapMap(a.g, (c) => this.temp(`${c} / ${b.v}`));
          if (!this.isZero(b.g)) {
            const factor = this.temp(`-${v} / ${b.v}`);
            g = this.add(g, this.scale(b.g, factor));
          }
          return { v, g };
        }
        case '**': {
          // Integer powers of a base with a gradient: multiply out (exact and cheap).
          if (b.num !== undefined && Number.isInteger(b.num) && b.num >= 2 && b.num <= 4) {
            let v = a.v;
            for (let i = 1; i < b.num; i++) v = this.temp(`${v} * ${a.v}`);
            let dv = this.numLiteral(b.num);
            if (b.num > 2) {
              let p = a.v;
              for (let i = 2; i < b.num; i++) p = this.temp(`${p} * ${a.v}`);
              dv = this.temp(`${b.num} * ${p}`);
            } else dv = this.temp(`2 * ${a.v}`);
            return { v, g: this.scale(a.g, dv) };
          }
          const v = this.temp(`Math.pow(${a.v}, ${b.v})`);
          let g = new Map();
          if (!this.isZero(a.g)) {
            // d(a^b)/da = b a^(b-1)
            const da = b.num !== undefined
              ? this.temp(`${b.v} * Math.pow(${a.v}, ${this.numLiteral(b.num - 1)})`)
              : this.temp(`${b.v} * ${v} / ${a.v}`);
            g = this.scale(a.g, da);
          }
          if (!this.isZero(b.g)) {
            // d(a^b)/db = a^b ln a
            const db = this.temp(`${v} * Math.log(${a.v})`);
            g = this.add(g, this.scale(b.g, db));
          }
          return { v, g };
        }
        default: throw new ModelError(`Unknown operator ${ast.op}`, line);
      }
    }

    emitCall(ast, line) {
      const fn = ast.name.toLowerCase();
      const def = FUNCTIONS[fn];
      if (!def) throw new ModelError(`Unknown function "${ast.name}"`, line);
      if (fn === 'interp') {
        if (ast.args.length !== 2 || ast.args[0].type !== 'id') throw new ModelError('interp needs a table name and one argument: interp(TABLE, x)', line);
        const tabIndex = this.ctx.tableIndex(ast.args[0].name, line);
        const x = this.emit(ast.args[1], line);
        const v = this.temp(`H.interp(H.T[${tabIndex}], ${x.v})`);
        let g = new Map();
        if (!this.isZero(x.g)) g = this.scale(x.g, this.temp(`H.slope(H.T[${tabIndex}], ${x.v})`));
        return { v, g };
      }
      if (fn === 'state') {
        if (ast.args.length !== 1 || ast.args[0].type !== 'id') throw new ModelError('state() takes a species name', line);
        return this.ctx.rawState(ast.args[0].name, line, this);
      }
      if (fn === 'deriv') {
        if (ast.args.length !== 1 || ast.args[0].type !== 'id') throw new ModelError('deriv() takes a species name', line);
        if (!this.ctx.derivative) {
          throw new ModelError('deriv() may only be used in <OUTPUTS>', line);
        }
        return this.ctx.derivative(ast.args[0].name, line, this);
      }
      if (ast.args.length !== def.n) throw new ModelError(`${ast.name} takes ${def.n} argument(s)`, line);
      const a = ast.args.map((x) => this.emit(x, line));
      if (a.every((x) => x.num !== undefined)) {
        const val = evalAst({ type: 'call', name: fn, args: a.map((x) => ({ type: 'num', v: x.num })) }, () => undefined, {}, line);
        return { v: this.numLiteral(val), g: new Map(), num: val };
      }
      switch (fn) {
        case 'exp': {
          const v = this.temp(`Math.exp(${a[0].v})`);
          return { v, g: this.scale(a[0].g, v) };
        }
        case 'log': case 'ln': {
          const v = this.temp(`Math.log(${a[0].v})`);
          return { v, g: this.isZero(a[0].g) ? new Map() : mapMap(a[0].g, (c) => this.temp(`${c} / ${a[0].v}`)) };
        }
        case 'log10': {
          const v = this.temp(`Math.log10(${a[0].v})`);
          return { v, g: this.isZero(a[0].g) ? new Map() : mapMap(a[0].g, (c) => this.temp(`${c} / (${a[0].v} * Math.LN10)`)) };
        }
        case 'sqrt': {
          const v = this.temp(`Math.sqrt(${a[0].v})`);
          return { v, g: this.isZero(a[0].g) ? new Map() : mapMap(a[0].g, (c) => this.temp(`${c} / (2 * ${v})`)) };
        }
        case 'abs': {
          const v = this.temp(`Math.abs(${a[0].v})`);
          return { v, g: this.isZero(a[0].g) ? new Map() : this.scale(a[0].g, this.temp(`(${a[0].v} >= 0 ? 1 : -1)`)) };
        }
        case 'ramp': {
          const v = this.temp(`(${a[0].v} > 0 ? ${a[0].v} : 0)`);
          return { v, g: this.isZero(a[0].g) ? new Map() : this.scale(a[0].g, this.temp(`(${a[0].v} > 0 ? 1 : 0)`)) };
        }
        case 'step': return { v: this.temp(`(${a[0].v} > 0 ? 1 : 0)`), g: new Map() };
        case 'stepf': return { v: this.temp(`(${a[0].v} >= 0 ? 1 : 0)`), g: new Map() };
        case 'sign': return { v: this.temp(`Math.sign(${a[0].v})`), g: new Map() };
        case 'sin': {
          const v = this.temp(`Math.sin(${a[0].v})`);
          return { v, g: this.isZero(a[0].g) ? new Map() : this.scale(a[0].g, this.temp(`Math.cos(${a[0].v})`)) };
        }
        case 'cos': {
          const v = this.temp(`Math.cos(${a[0].v})`);
          return { v, g: this.isZero(a[0].g) ? new Map() : this.scale(a[0].g, this.temp(`-Math.sin(${a[0].v})`)) };
        }
        case 'tan': {
          const v = this.temp(`Math.tan(${a[0].v})`);
          return { v, g: this.isZero(a[0].g) ? new Map() : this.scale(a[0].g, this.temp(`(1 + ${v} * ${v})`)) };
        }
        case 'atan': case 'artan': {
          const v = this.temp(`Math.atan(${a[0].v})`);
          return { v, g: this.isZero(a[0].g) ? new Map() : mapMap(a[0].g, (c) => this.temp(`${c} / (1 + ${a[0].v} * ${a[0].v})`)) };
        }
        case 'tanh': {
          const v = this.temp(`Math.tanh(${a[0].v})`);
          return { v, g: this.isZero(a[0].g) ? new Map() : this.scale(a[0].g, this.temp(`(1 - ${v} * ${v})`)) };
        }
        case 'amod': {
          // a - trunc(a/b)*b: piecewise linear in a with slope 1, and in b
          // with slope -trunc(a/b), away from the jumps.
          const q = this.temp(`Math.trunc(${a[0].v} / ${a[1].v})`);
          const v = this.temp(`${a[0].v} - ${q} * ${a[1].v}`);
          if (this.isZero(a[0].g) && this.isZero(a[1].g)) return { v, g: new Map() };
          return { v, g: this.add(a[0].g, this.scale(a[1].g, q), '-') };
        }
        case 'min': case 'max': {
          const cmp = fn === 'min' ? '<=' : '>=';
          const v = this.temp(`(${a[0].v} ${cmp} ${a[1].v} ? ${a[0].v} : ${a[1].v})`);
          if (this.isZero(a[0].g) && this.isZero(a[1].g)) return { v, g: new Map() };
          const pick = this.temp(`(${a[0].v} ${cmp} ${a[1].v} ? 1 : 0)`);
          const g = this.add(this.scale(a[0].g, pick), this.scale(a[1].g, this.temp(`(1 - ${pick})`)));
          return { v, g };
        }
        case 'pow': return this.emitBinary({ type: 'bin', op: '**', l: ast.args[0], r: ast.args[1] }, line);
        default: throw new ModelError(`Unknown function "${ast.name}"`, line);
      }
    }
  }

  function mapMap(m, fn) {
    const out = new Map();
    for (const [k, v] of m) out.set(k, fn(v));
    return out;
  }

  /* ------------------------------------------------------------------------
     Laying the generated code out in parts
     ------------------------------------------------------------------------ */
  /*
    A JavaScript engine optimises a function only while it is small enough.
    V8 will not hand a function of more than 60 KB of bytecode to its
    optimising compiler at all, and the larger one under that is, the longer
    it waits before it does. The canister model's Jacobian is 156 KB of
    bytecode and its dy/dt 92 KB, and both ran some thirty times slower than
    the same code cut into pieces. So a long generated function is cut into
    parts, each a function of its own well under the limit, called one after
    another. A value one part computes and a later part reads is carried
    between them in a scratch array, W.

    The cut is made by source length. Measured on the canister model, a
    character of this code is 0.7 to 1 byte of bytecode, so a part of 24,000
    characters is 17 to 24 KB, well inside the limit and small enough to be
    optimised early. Nothing depends on the exact number.
  */
  const PART_CHARS = 24000;
  const PART_PARAMS = ['t', 'y', 'P', 'H', 'out', 'extra'];

  /**
   * Lays out a generated function whose `lines` are the emitter's (every
   * `const` temporary, plus anything else it wrote in order) and whose `body`
   * writes `out`, and cuts it into parts if it is long.
   *
   * Every body line is moved up to just after the last line it reads from, in
   * its own order, so each reaction's temporaries sit beside the lines that
   * use them. This is what lets a cut fall between reactions with little to
   * carry across. The result is the same to the last bit. The temporaries
   * are pure, a body line reads only them and the arguments, and the body
   * lines still add into `out` in exactly the order they did before. Anything
   * in `lines` that touches `out` (none of the generators writes such a line)
   * turns the reordering off.
   *
   * A local that is an array (the observe block's D) cannot go through W. It
   * is made by the caller of the parts instead, once a call as before, and
   * handed to every part by name.
   *
   * @returns {{ parts: string[], arrays: {name: string, decl: string}[], nscratch: number, text: string }}
   */
  function layOut(lines, body) {
    const defined = new Map();          // local name -> index in lines
    const arrays = [];
    lines.forEach((s, i) => {
      const m = /^const ([A-Za-z_$][\w$]*) = (.*);$/.exec(s);
      if (!m) return;
      defined.set(m[1], i);
      if (m[2].startsWith('new Float64Array(')) arrays.push({ name: m[1], decl: s, index: i });
    });
    const isArray = new Set(arrays.map((a) => a.name));
    // The locals a statement reads: identifiers that are not a property
    // name, and not the name a `const` line is defining.
    const reads = (s) => {
      if (s.startsWith('//')) return [];
      const m = /^const ([A-Za-z_$][\w$]*) = /.exec(s);
      const found = new Set();
      for (const id of (m ? s.slice(m[0].length) : s).match(/\.?[A-Za-z_$][\w$]*/g) || []) {
        if (id[0] !== '.' && defined.has(id)) found.add(id);
      }
      return [...found];
    };
    const lastMention = new Map();      // array local -> last line that mentions it
    lines.forEach((s, i) => { for (const id of reads(s)) if (isArray.has(id)) lastMention.set(id, i); });

    let order;
    if (lines.some((s) => /\bout\b/.test(s))) {
      order = [...lines, ...body];
    } else {
      order = [];
      let next = 0;
      for (const b of body) {
        let need = -1;
        for (const id of reads(b)) need = Math.max(need, isArray.has(id) ? lastMention.get(id) : defined.get(id));
        while (next <= need) order.push(lines[next++]);
        order.push(b);
      }
      // What is left reaches no body line and so no output.
    }

    // Cut at the first reaction comment past the length, or anywhere once a
    // quarter past it: observe and events have no comments to cut at.
    const chunks = [[]];
    let size = 0;
    for (const s of order) {
      if (size > PART_CHARS && (s.startsWith('//') || size > 1.25 * PART_CHARS)) { chunks.push([]); size = 0; }
      chunks[chunks.length - 1].push(s);
      size += s.length + 1;
    }
    if (chunks.length === 1) {
      const src = `"use strict";\n${order.join('\n')}\nreturn out;`;
      return { parts: [src], arrays: [], nscratch: 0, text: src };
    }

    // Which part defines each local, and which locals each part reads from
    // an earlier one. Each of those gets a slot in W.
    const home = new Map();
    const arrayDecls = new Set(arrays.map((a) => a.decl));
    const kept = chunks.map((chunk) => chunk.filter((s) => !arrayDecls.has(s)));
    kept.forEach((chunk, p) => chunk.forEach((s) => {
      const m = /^const ([A-Za-z_$][\w$]*) = /.exec(s);
      if (m) home.set(m[1], p);
    }));
    const slot = new Map();
    const imports = kept.map((chunk, p) => {
      const need = new Set();
      for (const s of chunk) for (const id of reads(s)) if (!isArray.has(id) && home.get(id) < p) need.add(id);
      for (const id of need) if (!slot.has(id)) slot.set(id, slot.size);
      return [...need];
    });
    const parts = kept.map((chunk, p) => {
      const exports = chunk.map((s) => /^const ([A-Za-z_$][\w$]*) = /.exec(s)).filter((m) => m && slot.has(m[1])).map((m) => m[1])
        .sort((a, b) => slot.get(a) - slot.get(b));
      return [
        '"use strict";',
        ...imports[p].map((id) => `const ${id} = W[${slot.get(id)}];`),
        ...chunk,
        ...exports.map((id) => `W[${slot.get(id)}] = ${id};`),
      ].join('\n');
    });
    const args = [...PART_PARAMS, 'W', ...arrays.map((a) => a.name)].join(', ');
    const text = [
      `// In ${parts.length} parts, run one after another, each a function of`,
      `// (${args}).`,
      '// A value one part computes and a later part reads is carried in W.',
      ...arrays.map((a) => `// Made once a call and handed to every part: ${a.decl}`),
      ...parts.map((src, p) => `\n// ---- part ${p + 1} of ${parts.length} ----\n${src}`),
    ].join('\n');
    return { parts, arrays: arrays.map(({ name, decl }) => ({ name, decl })), nscratch: slot.size, text };
  }

  /*
    The clock, once an instant
    --------------------------
    A stiff solver asks for the derivative over and over at one instant: each
    Newton iteration of a step sits at the same t with a different state, and
    the Jacobian is formed at a t the derivative has just been worked out at.
    Most of what the canister model's derivative computes does not depend on
    the state at all -- the temperature off its profile, the Gibbs energies,
    every rate constant that follows from them, 97 exponentials and powers a
    call -- and all of it was worked out again on every call. This is
    Kompartment's "three passes, not one": the temporaries that read neither
    the state nor anything that does are worked out in a pass of their own,
    once for each instant and each set of constants, and the rest of the
    function reads them from there.

    The same arithmetic in the same order, so the results are the same to the
    last bit. What it relies on is that nothing else moves those values: the
    constants change only at an event and when the initial state is made, and
    both of those say so (`invalidate`). A table never changes.
  */

  /**
   * Splits a generated function into a clock pass and the rest: `null` when
   * there is nothing worth caching, or a line it does not understand.
   *
   * @returns {{clock: object, main: object, nclock: number}|null} two programs
   *   for layOut's caller: the clock pass writes the values the rest reads
   *   into `out`, and the rest reads them from `extra`
   */
  const CLOCK_DECL = /^const ([A-Za-z_$][\w$]*) = (.*);$/;
  const clockIds = (s) => (s.match(/\.?[A-Za-z_$][\w$]*/g) || []).filter((id) => id[0] !== '.');

  /**
   * Each temporary of a generated function by what it reads: 0 the constants
   * alone, 1 the clock too, 2 the state. Null for a line that is not a
   * temporary, or one that reads something unexpected.
   */
  function classify(lines) {
    const cls = new Map();
    const parsed = [];
    for (const s of lines) {
      const m = CLOCK_DECL.exec(s);
      if (!m) return null;
      let c = 0;
      for (const id of clockIds(m[2])) {
        if (id === 'y') { c = 2; break; }
        if (id === 't') c = Math.max(c, 1);
        else if (cls.has(id)) c = Math.max(c, cls.get(id));
        else if (id === 'out' || id === 'extra' || id === 'W') return null;
      }
      cls.set(m[1], c);
      parsed.push({ s, name: m[1], expr: m[2], c });
    }
    return { cls, parsed };
  }

  /**
   * The most a set of body lines depends on: 0 when they read only the
   * constants, 1 the clock, 2 the state -- or 2 when it cannot be told.
   */
  function bodyClass(lines, body) {
    const known = classify(lines);
    if (!known) return 2;
    let c = 0;
    for (const b of body) {
      for (const id of clockIds(b)) {
        if (id === 'y') return 2;
        if (id === 't') c = Math.max(c, 1);
        else if (known.cls.has(id)) c = Math.max(c, known.cls.get(id));
      }
    }
    return c;
  }

  function splitByClock(lines, body) {
    const ids = clockIds;
    const known = classify(lines);
    if (!known) return null;
    const { cls, parsed } = known;
    // The clock's values the rest reads, in the order they are made.
    const wanted = new Set();
    for (const p of parsed) if (p.c === 2) for (const id of ids(p.expr)) if (cls.get(id) < 2) wanted.add(id);
    for (const b of body) for (const id of ids(b)) if (cls.has(id) && cls.get(id) < 2) wanted.add(id);
    const clocked = parsed.filter((p) => p.c === 1).length;
    if (!wanted.size || !clocked) return null;
    const slot = new Map();
    for (const p of parsed) if (wanted.has(p.name)) slot.set(p.name, slot.size);
    const clock = layOut(parsed.filter((p) => p.c < 2).map((p) => p.s),
      [...slot].map(([name, k]) => `out[${k}] = ${name};`));
    const main = layOut(parsed.map((p) => {
      if (p.c === 2) return p.s;
      return slot.has(p.name) ? `const ${p.name} = extra[${slot.get(p.name)}];` : null;
    }).filter(Boolean), body);
    return { clock, main, nclock: slot.size };
  }

  /**
   * The two halves splitByClock made, as one function of (t, y, P, H, out):
   * the clock pass is run when t, the constants or their version have moved
   * since it last was, and the rest is handed what it made.
   */
  function linkClocked(prog) {
    const clock = linkParts(prog.clock);
    const main = linkParts(prog.main);
    const C = new Float64Array(prog.nclock);
    let at = NaN;
    let forP = null;
    const fn = function (t, y, P, H, out) {
      if (t !== at || P !== forP) {
        clock(t, y, P, H, C);
        at = t;
        forP = P;
      }
      return main(t, y, P, H, out, C);
    };
    // The constants have changed: the next call works the clock out afresh.
    fn.invalidate = () => { at = NaN; };
    return fn;
  }

  /** Compiles what layOut made into one function of PART_PARAMS. */
  function linkParts(prog) {
    if (prog.parts.length === 1) return new Function(...PART_PARAMS, prog.parts[0]);
    const names = prog.arrays.map((a) => a.name);
    const parts = prog.parts.map((src) => new Function(...PART_PARAMS, 'W', ...names, src));
    const args = [...PART_PARAMS, 'W', ...names].join(', ');
    const caller = [
      '"use strict";',
      `return function (${PART_PARAMS.join(', ')}) {`,
      ...prog.arrays.map((a) => `  ${a.decl}`),
      ...parts.map((_, k) => `  parts[${k}](${args});`),
      '  return out;',
      '};',
    ].join('\n');
    return new Function('parts', 'W', caller)(parts, new Float64Array(prog.nscratch));
  }

  /* ------------------------------------------------------------------------
     compile(text, options) -> model object
     ------------------------------------------------------------------------ */
  /**
   * @param {string} text
   * @param {object} [options]
   * @param {object} [options.settings]  name -> value or expression string; overrides the <SETTINGS> values
   * @param {boolean} [options.clampNegative=true]  species read as max(0, y) in every expression
   * @param {boolean} [options.reactionRates=false]  also generate reactionRates(t, y, out): every reaction's net rate
   */
  function compile(text, options = {}) {
    const clamp = options.clampNegative !== false;
    const wantFlux = !!options.reactionRates;
    const m = parseModelText(text);
    const warnings = [];

    // --- species -----------------------------------------------------------
    const species = [...m.species];
    m.reactions.forEach((r) => {
      [...r.reactants, ...r.products].forEach((s) => { if (!species.includes(s.name)) species.push(s.name); });
    });
    // An algebraic variable is a state variable like a species -- it has a
    // slot in y and the solver works it out -- but no differential equation:
    // its value is whatever makes its own expression zero. They go at the end
    // of the state so that a model without any is laid out exactly as before.
    const algebraicNames = [];
    m.algebraic.forEach((a) => {
      // Declared as a species it would have both kinds of equation, which is
      // a contradiction. Merely appearing in a reaction is not: a constrained
      // quantity can be a catalyst or a third body, and Robertson's problem
      // in its usual differential-algebraic form has exactly that. What it
      // may not do is be changed by one, which is checked once the reactions
      // have been analysed.
      if (m.species.includes(a.name)) {
        throw new ModelError(`"${a.name}" is declared in <SPECIES>; an algebraic variable has no differential equation and cannot be both`, a.line);
      }
      if (algebraicNames.includes(a.name)) throw new ModelError(`"${a.name}" is given twice in <ALGEBRAIC>`, a.line);
      algebraicNames.push(a.name);
      if (!species.includes(a.name)) species.push(a.name);
    });
    const algebraicNameSet = new Set(algebraicNames);
    if (!species.length) throw new ModelError('The model has no species: add reactions or a <SPECIES> section');
    const speciesIndex = new Map(species.map((s, i) => [s, i]));
    const nspecies = species.length;

    // --- constants: settings then constants, evaluated in order --------------
    const P = [];                         // values
    const Pindex = new Map();             // name -> index into P
    const Pmeta = [];                     // { name, section, expr, comment, line, isTable }
    const tableList = Object.values(m.tables);
    const tableIndex = new Map(tableList.map((t, i) => [t.name, i]));
    const stringValues = new Map();       // settings whose value names a table

    const constLookup = (name) => {
      if (Pindex.has(name)) return P[Pindex.get(name)];
      if (stringValues.has(name)) return stringValues.get(name);
      return undefined;
    };
    const defineConstant = (entry, section) => {
      const { name, line } = entry;
      let expr = entry.expr;
      if (section === 'settings' && options.settings && options.settings[name] !== undefined && options.settings[name] !== '') {
        expr = String(options.settings[name]);
      }
      if (Pindex.has(name) || stringValues.has(name)) throw new ModelError(`"${name}" is defined twice`, line);
      if (speciesIndex.has(name)) throw new ModelError(`"${name}" is a species and cannot be a constant`, line);
      if (m.tables[expr]) {
        // A setting that names a table (a profile chosen in the panel).
        stringValues.set(name, expr);
        Pmeta.push({ name, section, expr, comment: entry.comment, line, isTable: true, index: -1 });
        return;
      }
      let value;
      try {
        value = evalAst(parseExpression(expr, line), constLookup, m.tables, line);
      } catch (e) {
        if (e instanceof ModelError) throw e;
        throw new ModelError(`${name}: ${e.message}`, line);
      }
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new ModelError(`"${name}" does not evaluate to a number`, line);
      Pindex.set(name, P.length);
      Pmeta.push({ name, section, expr, comment: entry.comment, line, isTable: false, index: P.length });
      P.push(value);
    };
    m.settings.forEach((e) => defineConstant(e, 'settings'));
    m.constants.forEach((e) => defineConstant(e, 'constants'));

    // Run constants from <INITIAL> (non-species names) get slots too; their
    // values are computed by init().
    const initialConstNames = [];
    m.initial.forEach((e) => {
      if (speciesIndex.has(e.name)) return;
      if (Pindex.has(e.name) || stringValues.has(e.name)) throw new ModelError(`"${e.name}" is already a constant`, e.line);
      Pindex.set(e.name, P.length);
      Pmeta.push({ name: e.name, section: 'initial', expr: e.expr, comment: e.comment, line: e.line, isTable: false, index: P.length });
      P.push(NaN);
      initialConstNames.push(e.name);
    });

    // --- thermodynamic data -> DG<name> equations, placed after T ------------
    const equations = [];
    let seenT = false;
    let thermoInserted = m.thermo.length === 0;
    const thermoEquations = m.thermo.map((th) => ({
      name: `DG${th.name}`, line: th.line, comment: `Gibbs energy of ${th.name} (cal/mol)`, thermo: th.coef, substitution: false,
    }));
    m.equations.forEach((e) => {
      equations.push(e);
      if (!thermoInserted && e.name === 'T' && !e.substitution) { equations.push(...thermoEquations); thermoInserted = true; seenT = true; }
    });
    if (!thermoInserted) throw new ModelError('The <THERMO> section needs an equation named T (the temperature in K) to compute Gibbs energies from');
    if (m.thermo.length && !seenT) throw new ModelError('The <THERMO> section needs an equation named T');

    // --- structural analysis: which species each name depends on -----------
    const eqIndex = new Map();
    const eqDeps = [];                    // Set of species indices per equation
    const subst = new Map();              // species index -> equation entry index (the @X = ... line)
    let outputDepsRef = null;             // set once the outputs are analysed
    let rateDepsRef = null;               // set once the reactions are analysed
    const nameKind = (name) => {
      if (name === 't') return 'time';
      if (speciesIndex.has(name)) return 'species';
      if (Pindex.has(name)) return 'const';
      if (stringValues.has(name)) return 'table-alias';
      if (tableIndex.has(name)) return 'table';
      if (eqIndex.has(name)) return 'equation';
      if (rateDepsRef && rateDepsRef.has(name)) return 'rate';
      if (outputDepsRef && outputDepsRef.has(name)) return 'output';
      return null;
    };
    const depsOf = (ast, line, allowSpecies = true) => {
      const refs = collectRefs(ast, new Set());
      const deps = new Set();
      for (const name of refs) {
        const kind = nameKind(name);
        if (kind === null) {
          const hint = /^DG/.test(name) ? ' (is the species missing from <THERMO>?)' : '';
          throw new ModelError(`"${name}" is not defined${hint}`, line);
        }
        if (kind === 'species') {
          if (!allowSpecies) throw new ModelError(`"${name}" is a species and cannot be used here`, line);
          const i = speciesIndex.get(name);
          if (subst.has(i)) eqDeps[subst.get(i)].forEach((d) => deps.add(d)); else deps.add(i);
        } else if (kind === 'equation') {
          eqDeps[eqIndex.get(name)].forEach((d) => deps.add(d));
        } else if (kind === 'output') {
          outputDepsRef.get(name).forEach((d) => deps.add(d));
        } else if (kind === 'rate') {
          rateDepsRef.get(name).forEach((d) => deps.add(d));
        } else if (kind === 'table') {
          // interp(TABLE, x) is the only place a table may appear
        }
      }
      // state(X) reads the raw state of X; deriv(X) reads its time derivative.
      collectStateRefs(ast, [], 'state').forEach((name) => {
        if (!speciesIndex.has(name)) throw new ModelError(`state(${name}): "${name}" is not a species`, line);
        deps.add(speciesIndex.get(name));
      });
      collectStateRefs(ast, [], 'deriv').forEach((name) => {
        if (!speciesIndex.has(name)) throw new ModelError(`deriv(${name}): "${name}" is not a species`, line);
        if (!allowSpecies) throw new ModelError(`deriv(${name}) may not be used here`, line);
        deps.add(speciesIndex.get(name));
      });
      return deps;
    };

    equations.forEach((e, k) => {
      if (e.thermo) {
        e.ast = null;
        eqIndex.set(e.name, k);
        eqDeps.push(eqDeps[eqIndex.get('T')]);
        return;
      }
      if (!e.substitution) {
        if (nameKind(e.name) !== null) throw new ModelError(`"${e.name}" is already defined`, e.line);
      } else {
        if (!speciesIndex.has(e.name)) throw new ModelError(`@${e.name}: "${e.name}" is not a species`, e.line);
        if (subst.has(speciesIndex.get(e.name))) throw new ModelError(`@${e.name} is given twice`, e.line);
      }
      e.ast = parseExpression(e.expr, e.line);
      const deps = depsOf(e.ast, e.line);
      // Inside its own @-line a species means the raw state; register after.
      eqDeps.push(deps);
      if (e.substitution) subst.set(speciesIndex.get(e.name), k);
      else eqIndex.set(e.name, k);
    });

    // --- reactions: structure and pattern -----------------------------------
    const reactions = m.reactions.map((r) => {
      const rr = { ...r, net: new Map(), ast: {} };
      r.reactants.forEach((s) => rr.net.set(speciesIndex.get(s.name), (rr.net.get(speciesIndex.get(s.name)) || 0) - s.coef));
      r.products.forEach((s) => rr.net.set(speciesIndex.get(s.name), (rr.net.get(speciesIndex.get(s.name)) || 0) + s.coef));
      for (const [i, c] of [...rr.net]) if (c === 0) rr.net.delete(i);
      for (const key of ['kf', 'kb', 'keq', 'rf', 'rb']) {
        if (r.spec[key]) rr.ast[key] = parseExpression(r.spec[key], r.line);
      }
      return rr;
    });

    // A species that is never produced or consumed is inert; say so.
    const touched = new Set();
    reactions.forEach((r) => r.net.forEach((c, i) => touched.add(i)));
    species.forEach((s, i) => {
      // An algebraic variable is not meant to be changed by a reaction: its
      // constraint is what sets it, so saying so would be noise.
      if (!touched.has(i) && !algebraicNameSet.has(s)) warnings.push(`Species ${s} is not changed by any reaction`);
    });

    const cols = Array.from({ length: nspecies }, () => new Set());
    const speciesSelfDeps = (i) => (subst.has(i) ? [...eqDeps[subst.get(i)]] : [i]);
    reactions.forEach((r) => {
      const colSet = new Set();
      const addExpr = (key) => { if (r.ast[key]) depsOf(r.ast[key], r.line).forEach((d) => colSet.add(d)); };
      addExpr('kf'); addExpr('kb'); addExpr('keq'); addExpr('rf'); addExpr('rb');
      if (r.ast.kf) r.reactants.forEach((s) => speciesSelfDeps(speciesIndex.get(s.name)).forEach((d) => colSet.add(d)));
      if (r.ast.kb || r.ast.keq) r.products.forEach((s) => speciesSelfDeps(speciesIndex.get(s.name)).forEach((d) => colSet.add(d)));
      r.cols = colSet;
      for (const i of r.net.keys()) for (const j of colSet) cols[j].add(i);
    });
    for (let i = 0; i < nspecies; i++) cols[i].add(i);      // the diagonal, for I - h*J

    // A reaction may name its net rate (FACSIMILE's own feature, the FXn
    // parameters of the canister model). The name becomes an observable, so
    // it is registered here -- after the rate expressions have been analysed,
    // so that a rate law cannot refer to a rate, and before the outputs, which
    // may. What it depends on is what its own reaction depends on.
    const rateDeps = new Map();
    rateDepsRef = rateDeps;
    const rates = [];
    reactions.forEach((r, ri) => {
      if (!r.rate) return;
      // The duplicate is tested first: the earlier reaction has already
      // registered the name, so the general "already in use" message would
      // otherwise hide the more useful one.
      if (rateDeps.has(r.rate)) throw new ModelError(`Two reactions are both called "${r.rate}"`, r.line);
      if (nameKind(r.rate) !== null) throw new ModelError(`The reaction rate "${r.rate}" is already the name of something else`, r.line);
      rateDeps.set(r.rate, new Set(r.cols));
      rates.push({ name: r.rate, index: ri, text: r.text, comment: r.comment, line: r.line });
    });

    // --- algebraic constraints -------------------------------------------------
    // Analysed after the reactions so that a residual may read anything the
    // rate laws can, and its dependences go into the Jacobian pattern on its
    // own row: that row is the constraint, not a rate of change.
    const algebraic = m.algebraic.map((a) => {
      const index = speciesIndex.get(a.name);
      const ast = parseExpression(a.expr, a.line);
      const deps = depsOf(ast, a.line);
      for (const j of deps) cols[j].add(index);
      cols[index].add(index);
      return { ...a, index, ast, deps };
    });
    // Nothing may add to an algebraic row: it holds a residual, not a sum of
    // fluxes, and a reaction writing into it would be silently overwritten.
    const algebraicIndex = new Set(algebraic.map((a) => a.index));
    reactions.forEach((r) => {
      for (const i of r.net.keys()) {
        if (algebraicIndex.has(i)) {
          throw new ModelError(`Reaction changes "${species[i]}", which is an algebraic variable and has no rate of change`, r.line);
        }
      }
    });

    const pattern = toCSC(cols, nspecies);
    const pos = new Map();                                    // "i,j" -> position in values
    for (let j = 0; j < nspecies; j++) {
      for (let k = pattern.colPtr[j]; k < pattern.colPtr[j + 1]; k++) pos.set(`${pattern.rowIdx[k]},${j}`, k);
    }

    // --- output times ---------------------------------------------------------
    // Sorted, de-duplicated and in seconds, whatever unit the section was
    // written in. Kept on the model rather than in the solver settings for the
    // reason every other setting is: one copy, and it is the line in the text.
    const timeScale = TIME_UNITS[m.timeUnit] || 1;
    const outputTimes = Float64Array.from(
      [...new Set(m.times.map((v) => v * timeScale))].filter((v) => v >= 0).sort((a, b) => a - b));

    // --- outputs and events -------------------------------------------------
    // An output may use the outputs above it, so they are registered as they
    // are analysed; nameKind() sees them through outputDeps.
    const outputDeps = new Map();
    outputDepsRef = outputDeps;
    const outputs = m.outputs.map((o) => {
      if (nameKind(o.name) !== null || outputDeps.has(o.name)) throw new ModelError(`Output "${o.name}" is already the name of something else`, o.line);
      const ast = parseExpression(o.expr, o.line);
      outputDeps.set(o.name, depsOf(ast, o.line));
      return { ...o, ast };
    });
    const events = m.events.map((ev) => {
      const ast = parseExpression(ev.expr, ev.line);
      depsOf(ast, ev.line);
      const assigns = ev.assigns.map((a) => {
        const meta = Pmeta.find((p) => p.name === a.name);
        if (!meta || meta.isTable) {
          throw new ModelError(`Event assigns "${a.name}", which is not a numeric setting or constant`, ev.line);
        }
        if (meta.section === 'initial') throw new ModelError(`Event assigns "${a.name}", which is computed in <INITIAL>; assign a setting instead`, ev.line);
        const vast = parseExpression(a.expr, ev.line);
        depsOf(vast, ev.line, false);
        return { name: a.name, index: Pindex.get(a.name), ast: vast };
      });
      return { ...ev, ast, assigns };
    });

    // --- the tables read at the clock -----------------------------------------
    // Every interp(TABLE, x) in an equation, a rate law or a constraint, kept
    // with its argument so that tableCorners can say where the table turns:
    // where x passes one of its points. Only an argument that is a straight
    // line in t -- t/YEAR_S, (t - T0)*K -- is followed; one read through
    // anything else turns wherever that puts it, which is not known before
    // the run.
    const clockReads = [];
    const findReads = (ast) => {
      if (!ast) return;
      switch (ast.type) {
        case 'neg': findReads(ast.a); break;
        case 'bin': findReads(ast.l); findReads(ast.r); break;
        case 'call':
          if (ast.name.toLowerCase() === 'interp' && ast.args.length === 2 && ast.args[0].type === 'id') {
            const tab = resolveTable(ast.args[0].name, m.tables, (name) => stringValues.get(name), 0);
            if (tab) clockReads.push({ tab, arg: ast.args[1] });
          }
          ast.args.forEach(findReads);
          break;
        default: break;
      }
    };
    equations.forEach((e) => findReads(e.ast));
    reactions.forEach((r) => Object.values(r.ast).forEach(findReads));
    algebraic.forEach((a) => findReads(a.ast));

    // --- code generation ---------------------------------------------------
    const generated = generateCode({
      species, speciesIndex, nspecies, P, Pindex, Pmeta, tableList, tableIndex, stringValues,
      equations, eqIndex, eqDeps, subst, reactions, pattern, pos, outputs, events, rates,
      algebraic, algebraicIndex,
      initial: m.initial, initialConstNames, clamp, wantFlux, thermo: m.thermo,
    });

    const H = { T: tableList.map((t) => ({ x: Float64Array.from(t.x), y: Float64Array.from(t.y) })), interp: interpTable, slope: slopeTable };
    const fns = {};
    const sources = {};                 // what the Code tab shows: the code that runs
    for (const [name, prog] of Object.entries(generated.programs)) {
      try {
        fns[name] = prog.clock ? linkClocked(prog) : linkParts(prog);
      } catch (e) {
        throw new ModelError(`Internal error compiling ${name}: ${e.message}`);
      }
      sources[name] = prog.text;
    }

    const observeNames = [...generated.observeNames];
    // The constants have just been written: whatever the clock passes hold
    // was worked out from the old ones.
    const invalidateClock = () => { for (const fn of Object.values(fns)) if (fn.invalidate) fn.invalidate(); };
    const model = {
      text, species, nspecies, P: Float64Array.from(P), Pmeta, Pindex,
      tables: tableList, H, pattern, nnz: pattern.nnz,
      density: pattern.nnz / (nspecies * nspecies),
      reactions: reactions.map((r) => ({ text: r.text, line: r.line, comment: r.comment, reactants: r.reactants, products: r.products, spec: r.spec })),
      equations: equations.map((e) => ({ name: e.name, expr: e.expr, comment: e.comment, substitution: e.substitution, timeOnly: e.thermo ? eqDeps[eqIndex.get('T')].size === 0 : eqDeps[equations.indexOf(e)].size === 0 })),
      outputs: outputs.map((o) => ({ name: o.name, expr: o.expr, comment: o.comment })),
      observeNames,
      events: events.map((e) => ({
        expr: e.expr, shown: e.shown || e.expr, comment: e.comment,
        assigns: e.assigns.map((a) => a.name),
        direction: e.direction, stop: !!e.stop, once: !!e.once, mark: !!e.mark, group: e.group || null,
      })),
      eventDirections: Int8Array.from(events.map((e) => (e.direction === undefined ? 1 : e.direction))),
      rates: rates.map((r) => ({ name: r.name, text: r.text, comment: r.comment, line: r.line })),
      rateNames: rates.map((r) => r.name),
      /**
       * The mass matrix, as its diagonal: 1 where the state variable has a
       * differential equation and 0 where it has an algebraic one. The
       * solvers read it as M in M y' = f, so a model with no <ALGEBRAIC>
       * section hands over a vector of ones and is solved exactly as before.
       */
      mass: Float64Array.from({ length: nspecies }, (_, i) => (algebraicIndex.has(i) ? 0 : 1)),
      algebraic: algebraic.map((a) => ({ name: a.name, expr: a.expr, comment: a.comment, index: a.index, line: a.line })),
      algebraicNames: algebraic.map((a) => a.name),
      nalgebraic: algebraic.length,
      outputTimes, outputTimeUnit: m.timeUnit,
      warnings, sources, clampNegative: clamp,
      settings: Pmeta.filter((p) => p.section === 'settings').map((p) => ({
        name: p.name, expr: p.expr, comment: p.comment, isTable: p.isTable,
        value: p.isTable ? stringValues.get(p.name) : P[p.index],
      })),
      /**
       * Every constant of the run by name: the settings, the <CONSTANTS>
       * lines and the <INITIAL> ones, a table alias as the name of its table.
       *
       * A method rather than a field for two reasons. The <INITIAL> constants
       * are not known until `initialState` has run, and an event recomputes
       * them; and `Pmeta` is longer than `P` -- a table alias takes a name but
       * no numeric slot -- so the index in `Pmeta` is the only thing that says
       * where a value lives. Pairing the two lists off by position gives every
       * constant after the first table alias the value of its neighbour.
       */
      constantValues() {
        const out = {};
        for (const p of Pmeta) out[p.name] = p.isTable ? stringValues.get(p.name) : this.P[p.index];
        return out;
      },
      tableNames: tableList.map((t) => t.name),

      /**
       * Whether the Jacobian is the same at every state and time while the
       * constants stand -- they change only at an event, where the solver is
       * restarted and forms it again anyway.
       */
      jacobianConstant: generated.jacobianConstant,
      /** dy/dt into out (Float64Array of length nspecies). */
      rhs(t, y, out) { return fns.rhs(t, y, this.P, this.H, out); },
      /** Values of the Jacobian pattern into V (Float64Array of length nnz). */
      jac(t, y, V) { return fns.jac(t, y, this.P, this.H, V); },
      /** Equations followed by outputs (see observeNames). */
      observe(t, y, out) { return fns.observe(t, y, this.P, this.H, out || new Float64Array(observeNames.length)); },
      /** Every reaction's net rate, forward less backward, in the order of `reactions`; null unless compiled with reactionRates. */
      reactionRates: fns.flux ? function (t, y, out) { return fns.flux(t, y, this.P, this.H, out || new Float64Array(reactions.length)); } : null,
      /** Event expressions. */
      eventValues(t, y, out) { return fns.events(t, y, this.P, this.H, out || new Float64Array(events.length)); },
      nevents: events.length,
      /** Applies event k's assignments and recomputes the run constants. */
      applyEvent(k, t, y0) {
        const ev = events[k];
        ev.assigns.forEach((a) => { this.P[a.index] = evalAst(a.ast, (name) => (Pindex.has(name) ? this.P[Pindex.get(name)] : undefined), {}, ev.line); });
        fns.init(t, y0, this.P, this.H, null, false);
        invalidateClock();
        return ev.assigns.map((a) => `${a.name} = ${this.P[a.index]}`);
      },
      /** Initial state; also fills the run constants in P. */
      initialState(t0 = 0) {
        const y = new Float64Array(nspecies);
        fns.init(t0, y, this.P, this.H, null, true);
        invalidateClock();
        for (let i = 0; i < nspecies; i++) {
          if (!Number.isFinite(y[i])) throw new ModelError(`The initial value of ${species[i]} is not a number`);
        }
        return y;
      },
      /**
       * The instants in (t0, t1) at which a table the model reads at the clock
       * turns, sorted, those closer than a part in 1e9 merged; null when there
       * are more than `most`. For the switching solver's explicit methods to
       * land on (`auto`, facsimile-ode-julia.js): an explicit step across a
       * corner is judged at its ends only. Worked out from the constants as
       * they stand, since an event may move them.
       */
      tableCorners(t0, t1, most = Infinity) {
        const Pnow = this.P;
        const constant = (ast) => {
          const refs = collectRefs(ast, new Set());
          for (const name of refs) if (!Pindex.has(name)) return null;
          if (hasCall(ast, 'state') || hasCall(ast, 'deriv')) return null;
          try {
            const v = evalAst(ast, (name) => (Pindex.has(name) ? Pnow[Pindex.get(name)] : undefined), m.tables, 0);
            return Number.isFinite(v) ? v : null;
          } catch (e) { return null; }
        };
        // {a, b} with the argument a*t + b, or null when it is not a line in t.
        const line = (ast, depth) => {
          if (depth > 64) return null;
          switch (ast.type) {
            case 'num': return { a: 0, b: ast.v };
            case 'id': {
              if (ast.name === 't') return { a: 1, b: 0 };
              if (Pindex.has(ast.name)) return { a: 0, b: Pnow[Pindex.get(ast.name)] };
              if (eqIndex.has(ast.name)) {
                const e = equations[eqIndex.get(ast.name)];
                return e.ast && eqDeps[eqIndex.get(ast.name)].size === 0 ? line(e.ast, depth + 1) : null;
              }
              return null;
            }
            case 'neg': { const r = line(ast.a, depth + 1); return r && { a: -r.a, b: -r.b }; }
            case 'bin': {
              const l = line(ast.l, depth + 1);
              const r = l && line(ast.r, depth + 1);
              if (!l || !r) return null;
              switch (ast.op) {
                case '+': return { a: l.a + r.a, b: l.b + r.b };
                case '-': return { a: l.a - r.a, b: l.b - r.b };
                case '*':
                  if (l.a === 0) return { a: l.b * r.a, b: l.b * r.b };
                  if (r.a === 0) return { a: l.a * r.b, b: l.b * r.b };
                  return null;
                case '/': return r.a === 0 && r.b !== 0 ? { a: l.a / r.b, b: l.b / r.b } : null;
                default: return l.a === 0 && r.a === 0 ? { a: 0, b: constant(ast) } : null;
              }
            }
            case 'call': {
              const v = constant(ast);
              return v === null ? null : { a: 0, b: v };
            }
            default: return null;
          }
        };
        const lo = Math.min(t0, t1), hi = Math.max(t0, t1);
        const found = [];
        for (const read of clockReads) {
          const ab = line(read.arg, 0);
          if (!ab || !(ab.a !== 0) || !Number.isFinite(ab.a) || !Number.isFinite(ab.b)) continue;
          for (const x of read.tab.x) {
            const t = (x - ab.b) / ab.a;
            if (t > lo && t < hi) found.push(t);
          }
        }
        found.sort((p, q) => p - q);
        const out = [];
        for (const t of found) {
          const prev = out[out.length - 1];
          if (prev !== undefined && Math.abs(t - prev) <= 1e-9 * Math.max(Math.abs(t), Math.abs(prev))) continue;
          out.push(t);
        }
        if (out.length > most) return null;
        return t1 >= t0 ? out : out.reverse();
      },
      /** Numerical check of the analytic Jacobian at (t, y): returns the worst entries. */
      verifyJacobian(t, y) { return verifyJacobian(this, t, y); },
      /** Dense Jacobian by finite differences, for checks. */
      denseNumericalJacobian(t, y) { return numericalJacobian(this, t, y).J; },
    };
    return model;
  }

  function collectStateRefs(ast, out = [], fname = 'state') {
    switch (ast.type) {
      case 'call':
        if (ast.name.toLowerCase() === fname && ast.args[0] && ast.args[0].type === 'id') out.push(ast.args[0].name);
        else ast.args.forEach((a) => collectStateRefs(a, out, fname));
        break;
      case 'neg': collectStateRefs(ast.a, out, fname); break;
      case 'bin': collectStateRefs(ast.l, out, fname); collectStateRefs(ast.r, out, fname); break;
      default: break;
    }
    return out;
  }

  /** Column sets -> compressed sparse column pattern with sorted rows. */
  function toCSC(cols, n) {
    const colPtr = new Int32Array(n + 1);
    for (let j = 0; j < n; j++) colPtr[j + 1] = colPtr[j] + cols[j].size;
    const nnz = colPtr[n];
    const rowIdx = new Int32Array(nnz);
    for (let j = 0; j < n; j++) {
      const rows = [...cols[j]].sort((a, b) => a - b);
      let k = colPtr[j];
      for (const r of rows) rowIdx[k++] = r;
    }
    return { n, nnz, colPtr, rowIdx };
  }

  /* ------------------------------------------------------------------------
     generateCode: the five functions as source text, and a sixth on request
     ------------------------------------------------------------------------ */
  function generateCode(c) {
    const { species, speciesIndex, nspecies, Pindex, tableIndex, stringValues, equations, eqIndex, subst, reactions, pattern, pos, outputs, events, rates, algebraic, algebraicIndex, initial, clamp } = c;

    /**
     * Builds an Emitter whose name resolution covers species (effective values),
     * constants and the equations emitted so far in the same function.
     */
    function makeEmitter(mode) {
      const eqValues = new Map();          // equation name -> {v, g}
      const speciesValues = new Map();     // species index -> {v, g} (effective)
      let derivArray = null;               // set by the observe block when deriv() is used
      const em = new Emitter({
        derivative: (name, line) => {
          const i = speciesIndex.get(name);
          if (i === undefined) throw new ModelError(`deriv(${name}): "${name}" is not a species`, line);
          if (!derivArray) throw new ModelError('deriv() may only be used in <OUTPUTS>', line);
          return { v: `${derivArray}[${i}]`, g: new Map() };
        },
        tableIndex(name, line) {
          if (tableIndex.has(name)) return tableIndex.get(name);
          if (stringValues.has(name) && tableIndex.has(stringValues.get(name))) return tableIndex.get(stringValues.get(name));
          throw new ModelError(`"${name}" is not a table`, line);
        },
        rawState(name, line, emitter) {
          const i = speciesIndex.get(name);
          if (mode === 'init') return { v: `y[${i}]`, g: new Map() };
          return { v: `y[${i}]`, g: new Map([[i, '1']]) };
        },
        resolve(name, line, emitter) {
          if (name === 't') return { v: 't', g: new Map() };
          if (speciesIndex.has(name)) {
            const i = speciesIndex.get(name);
            if (mode === 'init') return { v: `y[${i}]`, g: new Map() };
            if (speciesValues.has(i)) return speciesValues.get(i);
            // Not yet substituted: the raw (clamped) state.
            return baseSpecies(emitter, i);
          }
          if (Pindex.has(name)) return { v: `P[${Pindex.get(name)}]`, g: new Map() };
          if (eqValues.has(name)) return eqValues.get(name);
          if (eqIndex.has(name)) {
            if (mode === 'init') throw new ModelError(`"${name}" depends on the species and cannot be used in <INITIAL>`, line);
            throw new ModelError(`"${name}" is used before it is defined`, line);
          }
          if (stringValues.has(name) || tableIndex.has(name)) throw new ModelError(`"${name}" is a table; use interp(${name}, x)`, line);
          throw new ModelError(`"${name}" is not defined`, line);
        },
      });
      const baseSpecies = (emitter, i) => {
        // An algebraic variable is never clamped. Reading it as max(0, y)
        // would change the constraint the solver is trying to satisfy, and
        // there is no reason to expect it to be a concentration at all.
        if (!clamp || algebraicIndex.has(i)) return { v: `y[${i}]`, g: new Map([[i, '1']]) };
        // The value is clamped at zero; the derivative is the right-hand one,
        // 1 at zero itself. Most species start at exactly zero, and their
        // consumption terms belong on the diagonal from the first step. A
        // step that leaves a species slightly negative is projected back to
        // zero by the solver (its NonNegative option, on by default), so the
        // Jacobian is never formed at a negative state, where the exact
        // derivative 0 would let Newton overshoot into the positive region.
        const v = emitter.temp(`(y[${i}] > 0 ? y[${i}] : 0)`);
        const d = emitter.temp(`(y[${i}] >= 0 ? 1 : 0)`);
        return { v, g: new Map([[i, d]]) };
      };
      return { em, eqValues, speciesValues, useDerivArray: (nm) => { derivArray = nm; } };
    }

    /** Emits the equations in order (with @-substitutions) into an emitter. */
    function emitEquations(ctx, mode, upTo = equations.length) {
      const { em, eqValues, speciesValues } = ctx;
      for (let k = 0; k < upTo; k++) {
        const e = equations[k];
        if (e.thermo) {
          const T = eqValues.get('T');
          const a = e.thermo.map((v) => em.numLiteral(v));
          const RR = Pindex.has('R') ? `P[${Pindex.get('R')}]` : '1.98720425864083';
          // H = R T (a1 + a2 T/2 + a3 T^2/3 + a4 T^3/4 + a5 T^4/5 + a6/T); S = R (a1 ln T + a2 T + a3 T^2/2 + a4 T^3/3 + a5 T^4/4 + a7)
          const T2 = em.temp(`${T.v} * ${T.v}`), T3 = em.temp(`${T2} * ${T.v}`), T4 = em.temp(`${T3} * ${T.v}`);
          const h = em.temp(`${RR} * ${T.v} * (${a[0]} + ${a[1]} * ${T.v} / 2 + ${a[2]} * ${T2} / 3 + ${a[3]} * ${T3} / 4 + ${a[4]} * ${T4} / 5 + ${a[5]} / ${T.v})`);
          const s = em.temp(`${RR} * (${a[0]} * Math.log(${T.v}) + ${a[1]} * ${T.v} + ${a[2]} * ${T2} / 2 + ${a[3]} * ${T3} / 3 + ${a[4]} * ${T4} / 4 + ${a[6]})`);
          const g = em.temp(`${h} - ${T.v} * ${s}`);
          if (T.g.size) throw new ModelError('T may not depend on the species when <THERMO> data are used', e.line);
          eqValues.set(e.name, { v: g, g: new Map() });
          continue;
        }
        const r = em.emit(e.ast, e.line);
        const val = { v: r.v, g: r.g };
        if (e.substitution) speciesValues.set(speciesIndex.get(e.name), val);
        else eqValues.set(e.name, val);
      }
    }

    /** Value and gradient of the mass-action product of a side. */
    function massAction(em, ctx, side) {
      let v = '1';
      const terms = side.map((s) => ({ ...em.ctx.resolve(s.name, 0, em), coef: s.coef, i: speciesIndex.get(s.name) }));
      // value
      for (const tm of terms) {
        for (let q = 0; q < tm.coef; q++) v = em.mulCode(v, tm.v);
      }
      // gradient: sum over terms of coef * s^(coef-1) * prod(others) * ds
      let g = new Map();
      terms.forEach((tm, idx) => {
        if (em.isZero(tm.g)) return;
        let other = tm.coef === 1 ? '1' : em.numLiteral(tm.coef);
        for (let q = 1; q < tm.coef; q++) other = em.mulCode(other, tm.v);
        terms.forEach((o, jdx) => {
          if (jdx === idx) return;
          for (let q = 0; q < o.coef; q++) other = em.mulCode(other, o.v);
        });
        g = em.add(g, em.scale(tm.g, other));
      });
      return { v, g };
    }

    const programs = {};

    /**
     * The net rate of one reaction, and its gradient: forward less backward,
     * mass action unless an absolute rate was given. The same three callers
     * want it -- the derivative, the Jacobian, and the observables when the
     * reaction is named -- so it is written once.
     */
    function netRate(em, ctx, r) {
      const parts = [];             // { sign: +1|-1, v, g }
      const addRate = (kAst, side, sign, absolute) => {
        const k = em.emit(kAst, r.line);
        let v, g;
        if (absolute) { v = k.v; g = k.g; } else {
          const ma = massAction(em, ctx, side);
          v = em.mulCode(k.v, ma.v);
          g = em.add(em.scale(k.g, ma.v), em.scale(ma.g, k.v));
        }
        parts.push({ sign, v, g });
      };
      if (r.ast.rf) addRate(r.ast.rf, r.reactants, 1, true);
      if (r.ast.kf) addRate(r.ast.kf, r.reactants, 1, false);
      if (r.ast.rb) addRate(r.ast.rb, r.products, -1, true);
      if (r.ast.kb) addRate(r.ast.kb, r.products, -1, false);
      if (r.ast.keq) {
        // kb = kf / keq
        const kf = em.emit(r.ast.kf, r.line);
        const keq = em.emit(r.ast.keq, r.line);
        const kb = em.emit({ type: 'bin', op: '/', l: { type: '_pre', pre: kf }, r: { type: '_pre', pre: keq } }, r.line);
        const ma = massAction(em, ctx, r.products);
        const v = em.mulCode(kb.v, ma.v);
        const g = em.add(em.scale(kb.g, ma.v), em.scale(ma.g, kb.v));
        parts.push({ sign: -1, v, g });
      }
      let R = null, gR = new Map();
      parts.forEach((p) => {
        if (R === null) { R = p.sign > 0 ? p.v : em.temp(`-${p.v}`); gR = p.sign > 0 ? p.g : mapMap(p.g, (cd) => em.temp(`-${cd}`)); }
        else { R = em.temp(`${R} ${p.sign > 0 ? '+' : '-'} ${p.v}`); gR = em.add(gR, p.g, p.sign > 0 ? '+' : '-'); }
      });
      return R === null ? null : { v: R, g: gR };
    }

    // ---- rhs and jac share the prefix: species, equations, then reactions ----
    for (const which of ['rhs', 'jac']) {
      const ctx = makeEmitter(which);
      const { em } = ctx;
      emitEquations(ctx, which);
      const body = [];
      body.push('out.fill(0);');
      reactions.forEach((r, ri) => {
        const net = netRate(em, ctx, r);
        if (net === null) return;
        const R = net.v, gR = net.g;
        body.push(`// R${ri}: ${r.text.replace(/\s+/g, ' ')}`);
        for (const [i, coef] of r.net) {
          if (which === 'rhs') {
            body.push(coef === 1 ? `out[${i}] += ${R};` : coef === -1 ? `out[${i}] -= ${R};` : `out[${i}] += ${coef} * ${R};`);
          } else {
            for (const [j, gc] of gR) {
              const p = pos.get(`${i},${j}`);
              if (p === undefined) throw new ModelError(`Internal error: Jacobian entry (${species[i]}, ${species[j]}) is outside the pattern`, r.line);
              body.push(coef === 1 ? `out[${p}] += ${gc};` : coef === -1 ? `out[${p}] -= ${gc};` : `out[${p}] += ${coef} * ${gc};`);
            }
          }
        }
      });
      // The algebraic rows, last and by assignment: they hold a residual to be
      // driven to zero, not a sum of fluxes, so nothing may have added to them
      // (the compiler refuses a reaction that would) and nothing may add after.
      algebraic.forEach((a) => {
        const r = em.emit(a.ast, a.line);
        body.push(`// ${species[a.index]} : ${a.expr.replace(/\s+/g, ' ')}`);
        if (which === 'rhs') {
          body.push(`out[${a.index}] = ${r.v};`);
        } else {
          for (const [j, gc] of r.g) {
            const p = pos.get(`${a.index},${j}`);
            if (p === undefined) throw new ModelError(`Internal error: Jacobian entry (${species[a.index]}, ${species[j]}) is outside the pattern`, a.line);
            body.push(`out[${p}] = ${gc};`);
          }
        }
      });
      // A Jacobian that reads neither the state nor the clock is one matrix
      // for as long as the constants stand: a method that forms it every
      // step (Rosenbrock 2-3) can form it once a segment instead.
      if (which === 'jac') c.jacobianConstant = bodyClass(em.lines, body) === 0;
      // The clock-only part in a pass of its own, once an instant: see
      // splitByClock. A function it cannot split is laid out whole.
      const split = splitByClock(em.lines, body);
      programs[which] = split
        ? { ...split, text: [
          `// The clock pass: what reads neither the state nor anything that does,`,
          `// worked out once for each instant and handed to the rest as extra[...].`,
          split.clock.text,
          '',
          '// The rest, every call.',
          split.main.text,
        ].join('\n') }
        : layOut(em.lines, body);
    }

    // ---- observe: equations, named reaction rates, then outputs --------------
    //
    // The accumulation into D and the rate assignments go into the emitter's
    // own line list rather than into `body`, because an output reading D[i]
    // does so through a temporary, which is one of those lines and keeps its
    // place among them (layOut moves body lines, never these): D has to be
    // filled in there too.
    {
      const ctx = makeEmitter('observe');
      const { em, eqValues } = ctx;
      emitEquations(ctx, 'observe');
      const names = [];
      const body = [];
      let k = 0;
      equations.forEach((e) => {
        if (e.substitution) return;
        names.push(e.name);
        body.push(`out[${k++}] = ${eqValues.get(e.name).v};`);
      });

      // A named rate needs its own reaction evaluated; deriv(X) needs every
      // reaction that touches X. Which species those are is known from the
      // deriv() calls themselves, so a model that asks for one derivative
      // does not pay for the whole system: on the canister model five named
      // species bring in a third of the reactions rather than all 264.
      const wantDeriv = new Set();
      outputs.forEach((o) => collectStateRefs(o.ast, [], 'deriv').forEach((nm) => {
        const i = speciesIndex.get(nm);
        if (i !== undefined) wantDeriv.add(i);
      }));
      if (wantDeriv.size) {
        em.lines.push(`const D = new Float64Array(${nspecies});`);
        ctx.useDerivArray('D');
      }
      reactions.forEach((r) => {
        const touches = wantDeriv.size && [...r.net.keys()].some((i) => wantDeriv.has(i));
        if (!r.rate && !touches) return;
        const net = netRate(em, ctx, r);
        if (net === null) return;
        if (r.rate) eqValues.set(r.rate, { v: net.v, g: new Map() });
        if (!touches) return;
        for (const [i, coef] of r.net) {
          if (!wantDeriv.has(i)) continue;
          em.lines.push(coef === 1 ? `D[${i}] += ${net.v};` : coef === -1 ? `D[${i}] -= ${net.v};` : `D[${i}] += ${coef} * ${net.v};`);
        }
      });
      rates.forEach((r) => {
        const val = eqValues.get(r.name);
        names.push(r.name);
        body.push(`out[${k++}] = ${val ? val.v : 0};`);
      });

      outputs.forEach((o) => {
        const r = em.emit(o.ast, o.line);
        eqValues.set(o.name, r);     // later outputs may use earlier ones
        names.push(o.name);
        body.push(`out[${k++}] = ${r.v};`);
      });
      programs.observe = layOut(em.lines, body);
      c.observeNames = names;
    }

    // ---- flux: every reaction's net rate, only when asked for ------------------
    //
    // What an account of a species is made of: which reactions make it and which
    // consume it. A run has no use for it, so it is not in an ordinary compile.
    if (c.wantFlux) {
      const ctx = makeEmitter('flux');
      const { em } = ctx;
      emitEquations(ctx, 'flux');
      const body = reactions.map((r, k) => {
        const net = netRate(em, ctx, r);
        return `out[${k}] = ${net === null ? 0 : net.v};`;
      });
      programs.flux = layOut(em.lines, body);
    }

    // ---- events ---------------------------------------------------------------
    {
      const ctx = makeEmitter('events');
      const { em } = ctx;
      emitEquations(ctx, 'events');
      const body = events.map((ev, k) => `out[${k}] = ${em.emit(ev.ast, ev.line).v};`);
      programs.events = layOut(em.lines, body);
    }

    // ---- init: time-only equations at t0, then the <INITIAL> lines -----------
    {
      const ctx = makeEmitter('init');
      const { em, eqValues } = ctx;
      // Only equations that do not depend on the species exist before the
      // state does; those are emitted, in order. A later equation that reads a
      // skipped one is itself species-dependent, so it is skipped as well, and
      // <INITIAL> reports it as unavailable if it is asked for.
      const deps = c.eqDeps;
      for (let k = 0; k < equations.length; k++) {
        const e = equations[k];
        const d = e.thermo ? deps[eqIndex.get('T')] : deps[k];
        if (d.size > 0 || e.substitution) continue;
        if (e.thermo) {
          const T = eqValues.get('T');
          if (!T) continue;
          const a = e.thermo.map((v) => em.numLiteral(v));
          const RR = Pindex.has('R') ? `P[${Pindex.get('R')}]` : '1.98720425864083';
          const T2 = em.temp(`${T.v} * ${T.v}`), T3 = em.temp(`${T2} * ${T.v}`), T4 = em.temp(`${T3} * ${T.v}`);
          const h = em.temp(`${RR} * ${T.v} * (${a[0]} + ${a[1]} * ${T.v} / 2 + ${a[2]} * ${T2} / 3 + ${a[3]} * ${T3} / 4 + ${a[4]} * ${T4} / 5 + ${a[5]} / ${T.v})`);
          const s = em.temp(`${RR} * (${a[0]} * Math.log(${T.v}) + ${a[1]} * ${T.v} + ${a[2]} * ${T2} / 2 + ${a[3]} * ${T3} / 3 + ${a[4]} * ${T4} / 4 + ${a[6]})`);
          eqValues.set(e.name, { v: em.temp(`${h} - ${T.v} * ${s}`), g: new Map() });
          continue;
        }
        const r = em.emit(e.ast, e.line);
        eqValues.set(e.name, { v: r.v, g: new Map() });
      }
      const body = [...em.lines];
      let cursor = em.lines.length;
      // The <INITIAL> lines, in order. Each assignment writes y[i] or P[k]
      // directly, so the temporaries of the next line must come after it, and
      // the common-subexpression table is cleared so that nothing computed from
      // an earlier value of y[i] or P[k] is reused.
      initial.forEach((e) => {
        const ast = parseExpression(e.expr, e.line);
        const r = em.emit(ast, e.line);
        body.push(...em.lines.slice(cursor));
        cursor = em.lines.length;
        if (speciesIndex.has(e.name)) {
          body.push(`if (extra !== false) y[${speciesIndex.get(e.name)}] = ${r.v};`);
        } else {
          body.push(`P[${Pindex.get(e.name)}] = ${r.v};`);
        }
        em.cse.clear();
      });
      // `extra` is speciesToo; the positional parameter `out` is unused here.
      // Not laid out: its lines write y and P and must stay in order, and it
      // runs once.
      const init = `"use strict";\n${body.join('\n')}\nreturn y;`;
      programs.init = { parts: [init], arrays: [], nscratch: 0, text: init };
    }

    return { programs, observeNames: c.observeNames, jacobianConstant: !!c.jacobianConstant };
  }

  /* The emitter accepts a pre-emitted operand through a private node type. */
  const originalEmit = Emitter.prototype.emit;
  Emitter.prototype.emit = function (ast, line) {
    if (ast.type === '_pre') return ast.pre;
    return originalEmit.call(this, ast, line);
  };

  /* ------------------------------------------------------------------------
     Numerical checks of the analytic Jacobian
     ------------------------------------------------------------------------ */
  function numericalJacobian(model, t, y, relStep = 1e-4) {
    const n = model.nspecies;
    const f0 = new Float64Array(n), fp = new Float64Array(n), fm = new Float64Array(n);
    const J = Array.from({ length: n }, () => new Float64Array(n));
    const yy = Float64Array.from(y);
    model.rhs(t, yy, f0);
    let ymax = 0;
    for (let i = 0; i < n; i++) ymax = Math.max(ymax, Math.abs(yy[i]));
    for (let j = 0; j < n; j++) {
      const yj = yy[j];
      if (yj !== 0) {
        // Central difference with a step relative to the variable itself.
        const h = relStep * Math.abs(yj);
        yy[j] = yj + h; model.rhs(t, yy, fp);
        yy[j] = yj - h; model.rhs(t, yy, fm);
        yy[j] = yj;
        for (let i = 0; i < n; i++) J[i][j] = (fp[i] - fm[i]) / (2 * h);
      } else {
        // At zero: forward differences (the right-hand derivative, as the
        // generated code has it for a clamped species), extrapolated from two
        // step sizes so that a quadratic term such as k*y^2 contributes 0 here
        // rather than k*h.
        const h = relStep * 1e-6 * Math.max(ymax, 1e-30);
        yy[j] = h; model.rhs(t, yy, fp);
        yy[j] = 2 * h; model.rhs(t, yy, fm);
        yy[j] = 0;
        for (let i = 0; i < n; i++) J[i][j] = (2 * (fp[i] - f0[i]) / h - (fm[i] - f0[i]) / (2 * h));
      }
    }
    return { J, f0 };
  }

  /**
   * Compares the analytic Jacobian with finite differences at (t, y).
   * An entry counts as a discrepancy when the two differ by more than 0.1 %
   * of the larger AND the difference is resolvable: the change it makes to
   * f_i over the perturbation exceeds 1e-9 of |f_i| (below that a finite
   * difference is round-off, not information).
   */
  function verifyJacobian(model, t, y) {
    const n = model.nspecies;
    const V = new Float64Array(model.nnz);
    model.jac(t, y, V);
    const { J: Jn, f0 } = numericalJacobian(model, t, y);
    const { colPtr, rowIdx } = model.pattern;
    const A = Array.from({ length: n }, () => new Float64Array(n));
    for (let j = 0; j < n; j++) for (let k = colPtr[j]; k < colPtr[j + 1]; k++) A[rowIdx[k]][j] = V[k];
    const inPattern = new Set();
    for (let j = 0; j < n; j++) for (let k = colPtr[j]; k < colPtr[j + 1]; k++) inPattern.add(rowIdx[k] * n + j);
    const discrepancies = [];
    let outside = null;
    let checked = 0;
    for (let j = 0; j < n; j++) {
      const hj = y[j] !== 0 ? 1e-4 * Math.abs(y[j]) : 1e-10 * 1e-30;
      for (let i = 0; i < n; i++) {
        const a = A[i][j], nm = Jn[i][j];
        const effect = Math.max(Math.abs(a), Math.abs(nm)) * hj;
        const resolvable = effect > 1e-9 * Math.abs(f0[i]) && effect > 1e-300;
        if (!resolvable) continue;
        checked++;
        const diff = Math.abs(a - nm);
        if (diff > 1e-3 * Math.max(Math.abs(a), Math.abs(nm))) {
          discrepancies.push({ row: model.species[i], col: model.species[j], analytic: a, numeric: nm });
        }
        if (!inPattern.has(i * n + j) && Math.abs(nm) > 0 && (!outside || Math.abs(nm) > Math.abs(outside.numeric))) {
          outside = { row: model.species[i], col: model.species[j], numeric: nm };
        }
      }
    }
    discrepancies.sort((p, q) => Math.abs(q.analytic - q.numeric) / Math.max(Math.abs(q.analytic), Math.abs(q.numeric)) - Math.abs(p.analytic - p.numeric) / Math.max(Math.abs(p.analytic), Math.abs(p.numeric)));
    return { checked, discrepancies, outsidePattern: outside, nnz: model.nnz };
  }

  return { compile, parseModelText, parseExpression, sectionOf, stripComment, ModelError, interpTable, slopeTable, FUNCTIONS, evalAst };
});

/* ==========================================================================
   RTM.HTML: THE EQUATIONS OF A MODEL, WRITTEN OUT

   What the solver is given for a model text, as a paper has it: how fast
   each reaction goes, what becomes of each species, what is held in balance
   and what the balances share out, how it all moves, and what is so at the
   two ends of a column.

     of(text, model)    all of it, in the order it is read, as plain data:
                        [{ key, title, says, rows, notes, table }]. A row is
                        of a reaction, of a species or of several that differ
                        in their names only, and has its equations, two sides
                        each, a side a tree; what stands in them that has a
                        value; and what else is to be known
     html(part)         a part as it stands on the page and in a report, its
                        equations MathML
     latex(parts, title)
                        all of it for a paper written in LaTeX

   A TREE is what the compiler makes of a rate law (RtmModel.rateTree), so
   that a law is read here as it is read there: numbers, names, + - * / **
   and calls, [A] and {A}. What a law has none of is made here of the same
   and of three more: a name with something lowered after it, k_3; a
   derivative; and a sum over all species. What a reaction does to each
   species, what is held and which sums that leaves come from the compiled
   model itself, and not from the text once more.

   In a SENTENCE of any of it *J* is a letter of the equations and set as it
   is there, [Na+] a species with the brackets it has in them, and *[Na+]*
   its name alone.

   rtm/tests/test-equations.js works the equations out as they are written,
   with numbers drawn at random for every species, and sets what they come to
   beside what the solver is given: of every example, and of columns, layers,
   cylinders and spheres.

   of() runs in the worker, beside the compiled model; the writers on the
   page. One global, RtmEquations.
   ========================================================================== */
(function (root, factory) {
  const api = factory(() => root.RtmModel || require('./rtm-model.js'), () => root.RtmLook || require('./rtm-look.js'));
  root.RtmEquations = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function (theModel, theLook) {
  'use strict';

  /* ---------------------------------------------------------------------
     Trees
     --------------------------------------------------------------------- */
  const num = (v) => ({ type: 'num', v });
  /** A number that was worked out, kept whole and written to six figures. */
  const worked = (v) => ({ type: 'num', v, figures: 6 });
  const id = (name) => ({ type: 'id', name });
  const conc = (name, where) => ({ type: 'conc', name, ...(where ? { where } : {}) });
  const act = (name) => ({ type: 'act', name });
  /** A name with something lowered after it: `sub` a few letters, or { of } a species. */
  const sym = (name, sub = '') => ({ type: 'sym', name, sub });
  const neg = (a) => ({ type: 'neg', a });
  const bin = (op, l, r) => ({ type: 'bin', op, l, r });
  const call = (name, ...args) => ({ type: 'call', name, args });
  /** d of/d by; `partial` with the round d, of the second order where `order` is 2, taken where `at` says. */
  const d = (of, by, { partial = true, order = 1, at = '' } = {}) => ({ type: 'd', of, by, partial, order, at });
  /** The sum of `of` over every species. */
  const over = (of) => ({ type: 'sum', of });

  const isOne = (t) => t.type === 'num' && t.v === 1;
  const times = (...list) => list.filter((t) => t && !isOne(t)).reduce((l, r) => (l ? bin('*', l, r) : r), null) || num(1);
  const divided = (l, r) => (isOne(r) ? l : bin('/', l, r));
  const raised = (t, c) => (c === 1 ? t : bin('**', t, num(c)));
  /** Terms one after the other, each { c, of }: so many times it, taken away where c is below nought; nought where there are none. */
  function added(terms) {
    let out = null;
    for (const { c, of } of terms) {
      if (!c) continue;
      const t = times(num(Math.abs(c)), of);
      out = !out ? (c < 0 ? neg(t) : t) : bin(c < 0 ? '-' : '+', out, t);
    }
    return out || num(0);
  }
  /** Every node of a tree. */
  function* nodes(t) {
    if (!t || typeof t !== 'object') return;
    yield t;
    for (const x of [t.l, t.r, t.a, ...(t.args || []), t.type === 'd' || t.type === 'sum' ? t.of : null]) if (x) yield* nodes(x);
  }
  /** The value of a tree of numbers and of names that have one; null where it reads anything else. */
  function valueOf(t, known = new Map()) {
    const of = (x) => valueOf(x, known);
    switch (t.type) {
      case 'num': return t.v;
      case 'id': return known.has(t.name) ? known.get(t.name) : null;
      case 'neg': { const a = of(t.a); return a === null ? null : -a; }
      case 'bin': {
        const l = of(t.l);
        const r = of(t.r);
        if (l === null || r === null) return null;
        return t.op === '+' ? l + r : t.op === '-' ? l - r : t.op === '*' ? l * r : t.op === '/' ? l / r : l ** r;
      }
      case 'call': {
        const of1 = { ln: Math.log, log: Math.log, log10: Math.log10, exp: Math.exp, sqrt: Math.sqrt, abs: Math.abs }[t.name];
        const a = t.args.length === 1 ? of(t.args[0]) : null;
        return !of1 || a === null ? null : of1(a);
      }
      default: return null;
    }
  }

  /* ---------------------------------------------------------------------
     What there is to write
     --------------------------------------------------------------------- */
  const listOf = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
  /** The same of what is said at some length, with commas of its own. */
  const oneByOne = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join('; ')}; and ${list[list.length - 1]}`);
  // Where a sentence names every one of so many species and more, how many they are is said in their place.
  const NAMED_MOST = 12;
  const namesOr = (names, what) => (names.length > NAMED_MOST ? `${names.length} ${what}` : listOf(names.map((name) => `[${name}]`)));
  /** Twelve figures of a number that has been through some arithmetic: 10.329 of 10.328999999999999. */
  const tidy = (v) => Number(v.toPrecision(12));
  /** What so many cells have of something: one value, or from the least to the most. */
  function spanOf(values) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; }
    return lo === hi ? { right: worked(lo) } : { from: worked(lo), to: worked(hi) };
  }
  // Any species at all, in what is said of every one of them: i on paper, and here a name that none can have; and so the sum of the charges.
  const ANY = '*';
  const CHARGE = '*charge';

  /** Whether so many values are one and the same number. */
  const oneNumber = (list) => list.length > 0 && list.every((x) => x.right && x.right.v === list[0].right.v);

  /** What is to be known of a row, as it is said of that row alone and as it is said of several at once. */
  const noted = (one, many = one) => ({ one, many });
  /** The numbers 1, 2, 3, 5 and 7 as they are read: '1–3, 5 and 7'. */
  function numbersOf(list) {
    const runs = [];
    for (const n of list) {
      const last = runs[runs.length - 1];
      if (last && last[1] === n - 1) last[1] = n;
      else runs.push([n, n]);
    }
    return listOf(runs.flatMap(([a, b]) => (b - a > 1 ? [`${a}–${b}`] : b > a ? [String(a), String(b)] : [String(a)])));
  }
  /** A part with what is said of several of its rows said once, after them all and with their numbers; what is said of one row stays with it. */
  function saidOnce(part) {
    const by = new Map();
    for (const r of part.rows) {
      for (const x of r.notes) {
        if (!by.has(x.one)) by.set(x.one, { ...x, rows: [] });
        by.get(x.one).rows.push(r.n);
      }
    }
    const often = (x) => by.get(x.one).rows.length > 1;
    return { ...part, rows: part.rows.map((r) => ({ ...r, notes: r.notes.filter((x) => !often(x)).map((x) => x.one) })),
      notes: [...by.values()].filter(often).map((x) => ({ n: numbersOf(x.rows), text: x.many })) };
  }

  /** What a rate constant is counted in, `order` the powers of the concentrations after it added up: 'L/(mol·s)'. '' where the text has no unit for them. */
  function unitOf(order, amount, time) {
    if (order === 1) return `1/${time}`;
    const [top, below] = String(amount).split('/');
    if (!below || !Number.isInteger(order) || order < 0) return '';
    const up = (what, n) => (n === 1 ? what : `${what}${{ 2: '²', 3: '³' }[n] || `^${n}`}`);
    return order === 0 ? `${top}/(${below}·${time})` : `${up(below, order - 1)}/(${up(top, order - 1)}·${time})`;
  }

  // What a law may read by name that is no parameter: what each is, said once where one reads it.
  const READS = { t: 'the time', TK: 'the temperature in kelvin', TC: 'the temperature in °C', I: 'the ionic strength' };
  // Functions that not every reader knows by their names.
  const SAYS = { step: 'step(*x*) is 1 where *x* is above 0, and 0 elsewhere', ramp: 'max(*x*, 0) is *x* where *x* is above 0, and 0 elsewhere', sign: 'sign(*x*) is 1, 0 or −1, as *x* is above 0, 0 or below it' };
  /** A name that stands in an equation, in a sentence: one letter is set as it is there. */
  const asIn = (name) => (name.length === 1 ? `*${name}*` : name);

  /**
   * The equations of a model text: `model`, what RtmModel.compile made of it. In parts, each { key, title, says: [sentence],
   * rows, notes: [{ n, text }], table }; a row { n, line, reaction | species, eqs: [{ left, right, of | at }], where: [{ left,
   * right, value, unit } | { left, from, to, unit }], notes: [sentence] }; `species` a name, or a list of them where one row is
   * of several, and then the name in its equations is ANY; a table { head, rows: [[name, { right } | { from, to }]] }.
   */
  function of(text, model) {
    const { parseReaction, readSections, rateTree } = theModel();
    const s = model.settings;
    const list = model.speciesList;
    const names = model.speciesNames;
    const ns = names.length;
    const time = model.clock ? model.clock.unit : model.timeUnit.symbol;
    const each = model.clock ? 'for each step of one on the clock' : `each ${model.timeUnit.name}`;
    const active = !!(model.act && model.act.kind !== 'none');
    const amount = active ? 'mol/kgw' : s.CONC_UNIT || '';
    const partial = model.transport;
    const always = !!model.holds;
    const inRock = partial && !!model.matrix && model.enters.some(Boolean);
    const parts = [];
    const rate = (tree) => d(tree, 't', { partial });

    /* ---- R: what there is in all to what there is in the water ---- */
    // As the text gives it: a number, a parameter's name; null where it is one.
    const given = (spec) => (spec === null || spec === undefined || Number(spec) === 1 ? null : Number.isFinite(Number(spec)) ? num(Number(spec)) : id(spec));
    const R = (k, rock = false) => (rock ? sym('Rm', { of: names[k] }) : given(list[k].mass) ? sym('R', { of: names[k] }) : num(1));
    const inWater = (k, rock = false) => conc(names[k], rock ? 'm' : '');

    /* ---- the parameters that stand in a tree, each with its value ---- */
    const parameters = (trees, but = new Set()) => {
      const used = new Set(trees.flatMap((t) => [...nodes(t)].filter((x) => x.type === 'id' && !but.has(x.name) && model.parameters.includes(x.name)).map((x) => x.name)));
      return [...used].map((name) => ({ left: id(name), ...spanOf(model.parameterValues[model.parameters.indexOf(name)]) }));
    };
    const whatRis = (k) => (given(list[k].mass) ? [{ left: R(k), right: given(list[k].mass) }, ...parameters([given(list[k].mass)])] : []);
    /** Rows in which every R has its value somewhere: one of a species that has no row of its own, at the first that reads it. */
    const withEveryR = (rows) => {
      const said = new Set(rows.flatMap((r) => r.where).filter((w) => w.left.name === 'R').map((w) => w.left.sub.of));
      for (const r of rows) {
        for (const x of r.eqs.flatMap((e) => [...nodes(e.left), ...nodes(e.right)])) {
          if (x.type !== 'sym' || x.name !== 'R' || said.has(x.sub.of)) continue;
          said.add(x.sub.of);
          r.where.push(...whatRis(names.indexOf(x.sub.of)));
        }
      }
      return rows;
    };

    /* ---- how fast each reaction goes ---- */
    const reactions = readSections(text).REACTIONS.map(({ text: t, line }) => parseReaction(t, line));
    const rates = [];
    const tables = new Set(model.clockTables.map((c) => c.name));
    const massAction = (k, side) => times(k, ...side.map(([c, name]) => raised(conc(name), c)));
    const order = (side) => side.reduce((sum, [c]) => sum + c, 0);
    reactions.forEach((rx, i) => {
      const n = i + 1;
      const where = [];
      const both = rx.reversible && !!(rx.rates.kb || rx.rates.rb);
      // kb = kf/50 on the same line: that kf is this reaction's own.
      const own = (key) => (t) => {
        const swap = (x) => (x.type === 'id' && x.name === key && rx.rates[key] && !rx.params.has(key) && !model.parameters.includes(key) ? sym('k', `${key[1]},${n}`)
          : { ...x, ...(x.l ? { l: swap(x.l), r: swap(x.r) } : {}), ...(x.a ? { a: swap(x.a) } : {}), ...(x.args ? { args: x.args.map(swap) } : {}) });
        return swap(t);
      };
      /** The rate that a line gives by a constant: k_n [A] [B], what k_n is said beside it. */
      const byConstant = (key, side) => {
        const k = sym('k', both ? `${key === 'kb' ? 'b' : 'f'},${n}` : String(n));
        const tree = own(key === 'kb' ? 'kf' : 'kb')(rateTree(rx.rates[key].src, rx.line));
        const plain = [...nodes(tree)].every((x) => !['conc', 'act', 'sat'].includes(x.type) && !(x.type === 'id' && (READS[x.name] || rx.exprs.has(x.name) || rx.aliases.has(x.name))));
        const v = tree.type === 'num' ? null : valueOf(tree, rx.params);
        where.push({ left: k, right: tree, ...(v === null ? {} : { value: worked(v) }), unit: plain ? unitOf(order(side), amount, time) : '' });
        return massAction(k, side);
      };
      const law = (key, side) => (['r', 'rb'].includes(key) ? rateTree(rx.rates[key].src, rx.line) : byConstant(key, side));
      const forward = law(rx.rates.r ? 'r' : rx.rates.kf ? 'kf' : 'k', rx.reactants);
      const back = both ? law(rx.rates.rb ? 'rb' : 'kb', rx.products) : null;
      const notes = [];
      const eqs = [];
      // A share of all a cell holds of a species goes by that species' R, which is another one the way back: the two are kept apart.
      const apart = !!back && rx.whole && model.anyMass;
      if (apart) eqs.push({ left: sym('r', `f,${n}`), right: forward }, { left: sym('r', `b,${n}`), right: back });
      else eqs.push({ left: sym('r', String(n)), right: back ? bin('-', forward, back) : forward });
      // What the line's own names stand for, in the order a law is read: what each reads of the water, then its numbers.
      for (const [name, sp] of rx.aliases) where.push({ left: id(name), right: conc(sp) });
      for (const [name, src] of rx.exprs) where.push({ left: id(name), right: rateTree(src, rx.line) });
      for (const [name, v] of rx.params) where.push({ left: id(name), right: worked(v) });
      const trees = [...eqs.map((e) => e.right), ...where.map((w) => w.right)];
      where.push(...parameters(trees, new Set([...rx.params.keys(), ...rx.aliases.keys(), ...rx.exprs.keys()])));
      const read = new Set(trees.flatMap((t) => [...nodes(t)]).filter((x) => x.type === 'call' && tables.has(x.name)).map((x) => x.name));
      for (const name of read) notes.push(noted(`${name} is a table in the text, read at the time *t*.`));
      if (rx.whole) {
        const all = model.anyMass ? ', in the water and on the solid' : '';
        notes.push(noted(`It takes a share of all there is of it${all}.`, `Each takes a share of all there is of what it uses${all}.`));
      }
      rates.push({ n, line: rx.line, reaction: equationOf(rx.text), eqs, where, notes, whole: rx.whole, apart,
        // The species on each side whose R a share of the whole goes by.
        left: rx.whole && rx.reactants.length ? names.indexOf(rx.reactants[0][1]) : -1, right: rx.whole && rx.products.length ? names.indexOf(rx.products[0][1]) : -1 });
    });

    /* ---- the relations: which are rates after all, which are held ---- */
    const relations = model.equilibria.map((eq, j) => ({ eq, n: j + 1 }));
    // Between activities where there are any, or where a species counts by its share of something.
    const shares = !!model.act;
    const inIt = (k) => (shares ? act(names[k]) : conc(names[k]));
    // A pure solid, whose activity is 1: a part of a solid solution is none.
    const mixed = new Set(model.solidSolutions.flatMap((x) => x.members));
    const isMineral = (k) => !!list[k].mineral && !mixed.has(names[k]);
    const { varies, clock: heats, given: celsius } = model.temperature;
    // Each cell's own constants, as the run begins, where the temperature is not the same everywhere or always.
    if (varies) model.thermoAt(0);
    const logK = (eq, K, sign = 1) => ({ left: call('log10', K), ...(eq.lnKc ? spanOf(eq.lnKc.map((v) => (sign * v) / Math.LN10)) : { right: worked((sign * eq.lnK) / Math.LN10) }) });
    const goesWithHeat = !varies ? noted(`Its log K goes with the temperature; this is the one at ${celsius} °C.`, `Their log K go with the temperature; these are the ones at ${celsius} °C.`)
      : heats ? noted('Its log K goes with the temperature, and so with the time; this is the one the run begins with.', 'Their log K go with the temperature, and so with the time; these are the ones the run begins with.')
        : noted('Its log K goes with the temperature, from cell to cell.', 'Their log K go with the temperature, from cell to cell.');
    for (const { eq, n: j } of relations.filter((r) => r.eq.kf !== null)) {
      const n = rates.length + 1;
      const kf = sym('k', `f,${n}`);
      const K = sym('K', String(j));
      // Between activities the way back has the coefficients in it: the rate is nought where the relation holds.
      const gammas = active ? times(...eq.net.filter(([k]) => !isMineral(k)).map(([k, c]) => raised(sym('γ', { of: names[k] }), c)), eq.water ? raised(act('H2O'), eq.water) : null) : null;
      rates.push({ n, line: eq.line, reaction: equationOf(eq.text), left: -1, right: -1, whole: false, apart: false, pair: eq,
        eqs: [{ left: sym('r', String(n)), right: bin('-', massAction(kf, eq.reactants), massAction(times(divided(kf, K), gammas), eq.products)) }],
        where: [{ left: kf, right: num(eq.kf), unit: unitOf(order(eq.reactants), amount, time) }, logK(eq, K)],
        notes: [noted('A relation at equilibrium with a kf: it goes both ways, fast, and so stays near its balance.', 'Relations at equilibrium with a kf: each goes both ways, fast, and so stays near its balance.'), ...(eq.th ? [goesWithHeat] : [])] });
    }
    if (rates.length) {
      const trees = rates.flatMap((r) => [...r.eqs, ...r.where]).flatMap((e) => (e.right ? [...nodes(e.right)] : []));
      const reads = (test) => trees.some(test);
      const sats = ['SR', 'SI'].filter((kind) => reads((x) => x.type === 'sat' && x.kind === kind));
      const known = Object.keys(READS).filter((name) => reads((x) => x.type === 'id' && x.name === name) || (name === 't' && reads((x) => x.type === 'call' && tables.has(x.name))));
      parts.push(saidOnce({ key: 'rates', title: 'How fast each reaction goes', rows: rates.map(({ n, line, reaction, eqs, where, notes }) => ({ n, line, reaction, eqs, where, notes })),
        says: [`Each *r* is how much a reaction turns over${amount ? `, in ${amount}` : ''} ${each}. Square brackets are concentrations${reads((x) => x.type === 'act') ? `, curly ones activities${active ? '' : ', which are the concentrations in this model'}` : ''}.`,
          ...(known.length ? [`${listOf(known.map((name) => `${asIn(name)} is ${READS[name]}${name === 't' ? ` in ${model.clock ? model.clock.unit : `${model.timeUnit.name}s`}` : ''}`))}.`] : []),
          ...(sats.length ? [`${listOf(sats)} ${sats.length > 1 ? 'are' : 'is'} how saturated the water is with a phase, as written out below.`] : []),
          ...Object.keys(SAYS).filter((name) => reads((x) => x.type === 'call' && x.name === name)).map((name) => `${SAYS[name]}.`)] }));
    }

    /* ---- the phases that a law asks how saturated the water is with ---- */
    if (model.saturations.length) {
      parts.push(saidOnce({ key: 'saturation', title: 'How saturated the water is', says: ['SR of a phase is what stands of the activities of what it dissolves into, over its constant: 1 where the water and the phase are in balance, and above it where the phase can form. SI is log₁₀ of it.'],
        rows: model.saturations.map((ph) => {
          const K = sym('K', { of: ph.name });
          // Written as it dissolves, also where its line has it the other way round.
          const all = [...ph.net.map(([k, c]) => ({ c: c * ph.sign, of: act(names[k]) })), ...(ph.water ? [{ c: ph.water * ph.sign, of: act('H2O') }] : [])];
          const side = (sign) => times(...all.filter(({ c }) => c * sign > 0).map(({ c, of: tree }) => raised(tree, Math.abs(c))));
          return { eqs: [{ left: { type: 'sat', kind: 'SR', name: ph.name }, right: divided(side(1), times(K, side(-1))) }], where: [logK(ph.eq || ph, K, ph.sign)], notes: (ph.eq || ph).th ? [goesWithHeat] : [] };
        }) }));
    }

    /* ---- what the reactions do to each species ---- */
    /**
     * What the reactions make of species k: each rate, so many times, by the R of what it takes a share of where it does that. In
     * the rock the rates are those of the water there, and count by the share of the rock that this water is.
     */
    const madeOf = (k, rock = false) => rates.flatMap((r, i) => {
      const [, c = 0] = (r.pair ? r.pair.net : model.reactions[i].net).find(([k2]) => k2 === k) || [];
      if (!c) return [];
      const cap = (side) => (r.whole ? R(side >= 0 ? side : k, rock) : rock ? sym('ε') : num(1));
      const r1 = (way) => sym('r', [...(rock ? ['m'] : []), ...way, r.n].join(','));
      return r.apart ? [{ c, of: times(cap(r.left), r1(['f'])) }, { c: -c, of: times(cap(r.right), r1(['b'])) }] : [{ c, of: times(cap(r.left), r1([])) }];
    });
    /** Several species' at once, each so many times: those of one rate counted together. */
    const together = (weights, rock = false) => {
      const by = new Map();
      for (const [k, u] of weights) {
        for (const { c, of: tree } of madeOf(k, rock)) {
          const key = JSON.stringify(tree);
          if (!by.has(key)) by.set(key, { c: 0, of: tree });
          by.get(key).c += u * c;
        }
      }
      return [...by.values()].map((x) => ({ ...x, c: Math.abs(x.c) < 1e-9 ? 0 : tidy(x.c) })).filter((x) => x.c);
    };

    /* ---- how it moves: what crosses a square metre, and what that leaves in a cell ---- */
    const { shape } = model;
    const plain = !partial || shape.plain;
    const round = partial && shape.geometry !== 'plane';
    const area = round ? id('S') : num(1);
    const porosity = plain ? num(1) : sym('φ');
    /** What moves in less what moves out, of a flux: -dJ/dx, by the area it crosses and to the water there is. */
    const gained = (J) => ({ c: -1, of: times(divided(num(1), times(porosity, area)), d(times(area, J), 'x')) });
    const intoRock = (k) => ({ c: 1, of: times(sym('a', 'w'), sym('De', { of: names[k] }), d(inWater(k, true), 'z', { at: 'z = 0' })) });
    const throughRock = (k) => ({ c: 1, of: times(sym('De', { of: names[k] }), d(inWater(k, true), 'z', { order: 2 })) });

    /* ---- what becomes of each species ---- */
    const inBalance = new Set(always ? model.holds.relations.flatMap((eq) => [...eq.net, ...(eq.moves || [])].map(([k]) => k)) : []);
    const isAmount = (k) => !(model.rank && model.rank[k] >= 2);
    // The water that goes at a steady rate, so that 1 - E t of the first of it is left, and all that was in it is in that; or that is added.
    const going = model.evaporation;
    const evaporates = (tree, k) => (going && !model.fixed[k] && names[k] !== 'H2O'
      ? [{ c: Math.sign(going), of: times(divided(num(Math.abs(going)), bin(going > 0 ? '-' : '+', num(1), times(num(Math.abs(going)), id('t')))), tree) }] : []);
    const own = [];
    const still = [];
    const fixed = [];
    const ownRock = [];
    names.forEach((name, k) => {
      if (model.fixed[k]) { fixed.push(name); return; }
      if (inBalance.has(k) || !isAmount(k)) return;
      const terms = [...(partial && model.mobile[k] ? [gained(sym('J', { of: name }))] : []), ...(partial && model.enters[k] ? [intoRock(k)] : []), ...together([[k, 1]]),
        ...evaporates(times(R(k), conc(name)), k)];
      const there = inRock ? [...(model.enters[k] ? [throughRock(k)] : []), ...together([[k, 1]], true)] : [];
      if (there.length) ownRock.push({ species: name, eqs: [{ left: times(R(k, true), rate(inWater(k, true))), right: added(there) }], where: [], notes: [] });
      if (!terms.length) { still.push(name); return; }
      own.push({ species: name, eqs: [{ left: times(R(k), rate(conc(name))), right: added(terms) }], where: whatRis(k), notes: [] });
    });
    const constants = [fixed.length ? `${namesOr(fixed, 'species')} ${fixed.length === 1 ? 'is held as it is' : 'are held as they are'} given.` : '',
      still.length ? `${namesOr(still, 'species')} ${still.length === 1 ? 'stays as it starts: nothing changes it' : 'stay as they start: nothing changes them'}.` : '',
      ...(model.held || []).map((h) => `[${h.species}] is held as it is given in ${h.cells.length === 1 ? `cell ${h.cells[0]}` : `${h.cells.length} of the cells`}, and does not change there.`)].filter(Boolean);
    const whatR = '*R* is how many times more there is of a species in all than there is in the water: what the solid takes up holds it back so many times.';
    const reads = (tree, letter) => [...nodes(tree)].some((x) => x.type === 'sym' && x.name === letter);
    withEveryR(own);
    // Those that nothing makes or uses differ in their names only: one row says it of them all. (What each has of its own is in
    // the table of what moves; in a batch there is none, and one with an R keeps its row.)
    const alike = (all) => {
      const by = new Map();
      for (const r of all) {
        const any = r.eqs.map((e) => ({ left: ofAny(e.left, r.species), right: ofAny(e.right, r.species) }));
        const key = any.some((e) => reads(e.right, 'r') || (!partial && (reads(e.left, 'R') || reads(e.right, 'R')))) ? r.species : JSON.stringify(any);
        if (!by.has(key)) by.set(key, { any, rows: [] });
        by.get(key).rows.push(r);
      }
      return [...by.values()].map(({ any, rows }) => (rows.length < 2 ? rows[0] : { species: rows.map((r) => r.species), eqs: any, where: [], notes: [] }));
    };
    own.splice(0, own.length, ...alike(own));
    ownRock.splice(0, ownRock.length, ...alike(ownRock));
    const stands = (letter) => own.some((r) => reads(r.eqs[0].right, letter));
    const gains = [...(stands('r') ? ['each rate times the number of it that the reaction makes or uses'] : []), ...(stands('J') ? ['what moves, *J*, which is written out below'] : []),
      ...(stands('De') ? ['what the rock beside the column takes up or gives back'] : []),
      ...(going ? [`what it ${going > 0 ? 'rises by as the water goes' : 'falls by as water is added'}, ${Math.abs(going)} of what there was at the start ${each}`] : [])];
    /** All that as a part, or none; `known` where what an R is has been said before it. */
    const ofEach = (known = false) => (own.length || (constants.length && !always) ? [saidOnce({ key: 'species', title: always ? 'What becomes of the other species' : 'What becomes of each species', rows: own,
      says: [own.length && gains.length ? `What a species gains less what it loses: ${oneByOne(gains)}.` : '', !known && own.some((r) => reads(r.eqs[0].left, 'R')) ? whatR : '',
        own.some((r) => Array.isArray(r.species) && reads(r.eqs[0].left, 'R')) ? '*R* with an *i* is each species’ own, and stands below, where it is said how they move.' : '', ...constants].filter(Boolean) })] : []);
    // What is in no balance is told of after what the balances share out.
    if (!always) parts.push(...ofEach());

    /* ---- what is held in balance ---- */
    const held = always ? relations.filter((r) => model.holds.relations.includes(r.eq)) : relations.filter((r) => r.eq.kf === null);
    if (held.length) {
      const some = (test) => held.some(({ eq }) => eq.net.some(([k]) => test(k)));
      const kinds = [
        some((k) => list[k].exchange) ? 'of a species on an exchanger its share of the exchanger’s sites' : '',
        some((k) => list[k].surface) ? 'of a species on a surface its share of the sites it is on' : '',
        some((k) => list[k].potential) ? 'of a potential exp(−*Fψ*/*RT*), *ψ* worked out from the charge on the surface' : '',
        some((k) => list[k].electron) ? 'of the electron 10 to the power −pe' : '',
        some((k) => list[k].gas) ? 'of a gas its partial pressure in atm' : '',
        mixed.size ? `of a part of a solid solution its share of it${model.solidSolutions.some((x) => x.binary) ? ', times a coefficient of its own' : ''}` : ''].filter(Boolean);
      // What is done before the run begins is told of first of all.
      parts[!always && s.EQUILIBRATE ? 'unshift' : 'push'](saidOnce({ key: 'balance', title: always ? 'What is held in balance' : s.EQUILIBRATE ? 'What the water begins in balance with' : 'Relations that are not in force',
        says: [always ? 'These relations hold at every moment, in place of a rate: they are solved together with all the rest.'
          : s.EQUILIBRATE ? 'These relations are put in force once, before the run begins, and not after.' : 'They stand in the text, and the run does not use them: EQUILIBRATE is 0.',
        shares ? `Curly brackets are activities: of what is in the water its concentration${active ? ' times its coefficient, which is written out below' : ''}${kinds.map((x) => `; ${x}`).join('')}.` : 'They hold between concentrations.',
        some(isMineral) ? 'A mineral’s activity is 1, and so it does not stand in its relation, which holds while there is any of it.' : ''].filter(Boolean),
        rows: held.map(({ eq, n }) => {
          const side = (sign) => eq.net.filter(([k, c]) => c * sign > 0 && !isMineral(k)).map(([k, c]) => raised(inIt(k), Math.abs(c)));
          const water = (sign) => (eq.water * sign > 0 && shares ? [raised(act('H2O'), Math.abs(eq.water))] : []);
          return { n, line: eq.line, reaction: equationOf(eq.text), eqs: [{ left: sym('K', String(n)), right: divided(times(...side(1), ...water(1)), times(...side(-1), ...water(-1))) }],
            where: [logK(eq, sym('K', String(n)))], notes: [...(eq.siOf ? [noted(`It holds SI(${eq.siOf.phase}) at ${eq.siOf.target}.`)] : []), ...(eq.th ? [goesWithHeat] : [])] };
        }) }));
    }

    /* ---- and what that leaves to be shared out ---- */
    const sums = [];
    const sumsRock = [];
    if (always) {
      const counted = sumsOf(model);
      for (const { name, u } of counted) {
        const weights = [...u].map((c, k) => [k, tidy(c)]).filter(([, c]) => Math.abs(c) > 1e-9);
        const amounts = weights.filter(([k]) => isAmount(k));
        const sumOf = (rock) => added(amounts.map(([k, c]) => ({ c, of: times(R(k, rock), inWater(k, rock)) })));
        const T = sym('T', { of: name });
        sums.push({ species: name, notes: [], where: amounts.flatMap(([k]) => whatRis(k)), eqs: [{ left: T, right: sumOf(false) },
          { left: rate(T), right: added([...(partial && amounts.some(([k]) => model.mobile[k]) ? [gained(sym('J', { of: name, sum: true }))] : []),
            ...(partial ? amounts.filter(([k]) => model.enters[k]).map(([k, c]) => ({ ...intoRock(k), c })) : []), ...together(weights), ...(model.evaporation ? evaporates(T, -1) : [])]) }] });
        if (inRock) {
          const Tm = sym('Tm', { of: name });
          sumsRock.push({ species: name, notes: [], where: [], eqs: [{ left: Tm, right: sumOf(true) },
            { left: rate(Tm), right: added([...amounts.filter(([k]) => model.enters[k]).map(([k, c]) => ({ ...throughRock(k), c })), ...together(weights, true)]) }] });
        }
      }
      const change = [...(rates.length ? ['the reactions with a rate'] : []), ...(partial ? ['what moves'] : []), ...(going ? [going > 0 ? 'the water that goes' : 'the water that is added'] : [])];
      parts.push(saidOnce({ key: 'totals', title: 'What the balances share out', rows: withEveryR(sums),
        says: [`The relations turn these species into each other and never change the sums, *T*${change.length ? `; only ${listOf(change)} ${change.length > 1 || rates.length ? 'do' : 'does'}` : ', and nothing else does in this model'}. At every moment the relations share each sum out between its species.`,
          whatSumsAre(counted),
          ...(partial ? ['What moves of a sum, *J*, is what moves of each species in it, as many times as it is counted there; that is written out below.'] : []), ...(sums.some((r) => r.where.length) ? [whatR] : [])] }));
      parts.push(...ofEach(sums.some((r) => r.where.length > 0)));
    }

    /* ---- the activities ---- */
    const readsActivity = held.length || rates.some((r) => r.pair || [...r.eqs, ...r.where].some((e) => e.right && [...nodes(e.right)].some((x) => x.type === 'act' || x.type === 'sat')))
      || (partial && s.DIFFUSION_GRADIENT === 'activity');
    if (active && readsActivity) parts.push(saidOnce(activities(model)));

    if (partial) parts.push(...motion(model, { R, area, porosity, plain, round, time, amount, rows: [...ownRock, ...sumsRock], reacts: rates.length > 0, always }).map(saidOnce));
    return parts;
  }

  /** The same tree of any species at all, in place of the one called `name`. */
  const ofAny = (t, name) => (!t || typeof t !== 'object' ? t : { ...t, ...(t.name === name && ['conc', 'act'].includes(t.type) ? { name: ANY } : {}), ...(t.type === 'sym' && t.sub && t.sub.of === name ? { sub: ANY } : {}),
    ...Object.fromEntries(['l', 'r', 'a'].filter((key) => t[key]).map((key) => [key, ofAny(t[key], name)])), ...(t.args ? { args: t.args.map((x) => ofAny(x, name)) } : {}), ...(['d', 'sum'].includes(t.type) ? { of: ofAny(t.of, name) } : {}) });

  /**
   * THE SUMS THAT THE RELATIONS NEVER CHANGE, as a chemist counts them: all there is of an element or of a kind of site, and the
   * charge, [{ name, u }], u how many times each species counts. The solver has as many of its own (model.holds.totals), each
   * made around one species of which there is much, and any others that say the same of the water are as good: a count that a
   * formula gives is taken where it is made of the solver's and says something that those before it do not, and what is then
   * left unsaid is the solver's own, by the name of its species. Where an element is in species that no relation ties together
   * -- a sulfate and a sulfide kept apart -- there is a sum of each, by such a name too. `kind` says which it is: 'element',
   * 'site', 'part' of the element `el`, 'charge', or one of the solver's own, 'electrons' or 'other'.
   */
  function sumsOf(model) {
    const { elementsOf, chargeOf, ATOMIC_WEIGHTS } = theModel();
    const { relations, totals } = model.holds;
    const { speciesNames: names, speciesList: list } = model;
    const within = names.map((_, k) => totals.some((u) => u[k] !== 0));
    const counts = relations.map((eq) => {
      const by = new Map(eq.net);
      for (const [k, c] of eq.moves || []) by.set(k, (by.get(k) || 0) + c);
      return [...by].filter(([k]) => within[k]);
    });
    // What each is made of; a mineral, by what its relation has it dissolve into, where the names of all that is there can be read.
    const made = names.map((name, k) => (!within[k] || list[k].electron ? new Map() : list[k].mineral ? null : elementsOf(name)));
    for (let pass = 0; pass < 2; pass++) {
      for (const net of counts) {
        const unread = net.filter(([k]) => !made[k]);
        if (unread.length !== 1) continue;
        const [[m, c]] = unread;
        const sum = new Map();
        for (const [k, n] of net) if (k !== m) for (const [el, q] of made[k]) sum.set(el, (sum.get(el) || 0) - (n * q) / c);
        made[m] = sum;
      }
    }
    // The solver's own that a count is made of, so many times each; null where it is not made of them.
    const madeOfThem = (u) => {
      const by = totals.free.map((k) => u[k]);
      return names.every((_, k) => !within[k] || Math.abs(u[k] - totals.reduce((sum, v, j) => sum + by[j] * v[k], 0)) < 1e-9 * (1 + Math.abs(u[k]))) ? by : null;
    };
    const taken = [];
    // Those taken, each brought down so that it says something in one place where the others say nothing: what comes to nothing beside them is said already.
    const said = [];
    const take = (name, u, kind, el) => {
      const by = madeOfThem(u);
      if (!by || taken.length === totals.length) return;
      const rest = [...by];
      for (const { at, row } of said) { const f = rest[at]; if (f) row.forEach((v, j) => { rest[j] -= f * v; }); }
      const at = rest.reduce((best, v, j) => (Math.abs(v) > Math.abs(rest[best]) ? j : best), 0);
      if (Math.abs(rest[at]) < 1e-9) return;
      const row = rest.map((v) => v / rest[at]);
      for (const x of said) { const f = x.row[at]; if (f) x.row = x.row.map((v, j) => v - f * row[j]); }
      said.push({ at, row });
      taken.push({ name, u, kind, el });
    };
    const symbols = [...new Set(made.flatMap((m) => (m ? [...m.keys()] : [])))].filter((el) => el !== 'H' && el !== 'O');
    for (const el of symbols) {
      const has = names.map((_, k) => (made[k] && made[k].get(el)) || 0);
      // Which of its species the relations tie together: the least number of any of them is the number of them all.
      const group = names.map((_, k) => k);
      const first = (k) => (group[k] === k ? k : first(group[k]));
      for (const net of counts) { const tied = net.filter(([k]) => has[k]).map(([k]) => first(k)); for (const k of tied) group[first(k)] = first(tied[0]); }
      const groups = [...new Set(names.map((_, k) => k).filter((k) => has[k]).map(first))];
      for (const g of groups) {
        const u = has.map((n, k) => (n && first(k) === g ? n : 0));
        const much = totals.free.find((k) => u[k]);
        if (groups.length === 1) take(el, u, el in ATOMIC_WEIGHTS ? 'element' : 'site');
        else take(names[much === undefined ? g : much], u, 'part', el);
      }
    }
    take(CHARGE, names.map((name, k) => (!within[k] ? 0 : list[k].z !== null && list[k].z !== undefined ? list[k].z : chargeOf(name))), 'charge');
    totals.forEach((u, j) => take(names[totals.free[j]], [...u], list[totals.free[j]].electron ? 'electrons' : 'other'));
    return taken;
  }

  /** What each of those sums is, in a sentence. */
  function whatSumsAre(sums) {
    const of = (kind) => sums.filter((x) => x.kind === kind);
    const whole = [of('element').length ? 'an element' : '', of('site').length ? 'a kind of site' : ''].filter(Boolean).join(' or of ');
    // A sulfate and a sulfide that no relation ties together: said of both at once.
    const apart = [...new Set(of('part').map((x) => x.el))].map((el) => ({ el, names: of('part').filter((x) => x.el === el).map((x) => x.name) }));
    const said = [whole ? `of ${whole} is all there is of it in them` : '',
      ...apart.map(({ el, names }) => (names.length < 2 ? `of *[${names[0]}]* is the ${el} in it and in what it turns into` : `of ${listOf(names.map((name) => `*[${name}]*`))} is the ${el} in each and in what it turns into`)),
      of('charge').length ? 'of the charge is what charge they have between them' : '', of('electrons').length ? 'of *[e-]* is how many electrons they hold, counted from one form of each' : '',
      of('other').length ? `of ${listOf(of('other').map((x) => `*[${x.name}]*`))} is a sum around ${of('other').length > 1 ? 'each' : 'it'} that the relations leave as it is` : ''].filter(Boolean);
    return `The *T* ${oneByOne(said.map((x, i) => (i ? `that ${x}` : x)))}.`;
  }

  /** The equation of a line, what stands after its first comma left out. */
  const equationOf = (text) => text.slice(0, theModel().equationEnd(text)).trim();

  /* ---------------------------------------------------------------------
     How active a species is
     --------------------------------------------------------------------- */
  function activities(model) {
    const { kind, temperature, A, B } = model.activity;
    const z2 = bin('**', sym('z', ANY), num(2));
    const root = call('sqrt', id('I'));
    const any = conc(ANY);
    const gamma = call('log10', sym('γ', ANY));
    const eqs = [{ left: act(ANY), right: times(sym('γ', ANY), any) }];
    const where = [];
    const ions = kind === 'davies' || kind === 'debye-huckel';
    const aToo = kind === 'debye-huckel' && model.speciesList.some((sp) => sp.dha !== null && sp.dha !== undefined);
    if (ions) {
      eqs.push({ left: gamma, right: neg(times(id('A'), z2, bin('-', divided(root, bin('+', num(1), root)), times(num(0.3), id('I'))))), of: aToo ? 'an ion with no *a* of its own' : 'an ion' });
      if (aToo) eqs.push({ left: gamma, right: bin('+', neg(divided(times(id('A'), z2, root), bin('+', num(1), times(id('B'), sym('a', ANY), root)))), times(sym('b', ANY), id('I'))), of: 'an ion that is given an *a*' });
      eqs.push({ left: gamma, right: times(sym('b', ANY), id('I')), of: 'a species with no charge, *b* 0.1 where it is given none' });
    }
    eqs.push({ left: id('I'), right: times(divided(num(1), num(2)), over(times(z2, any))) });
    if (ions) eqs.push({ left: act('H2O'), right: bin('-', num(1), times(num(0.017), over(any))) });
    if (typeof A === 'number' && kind !== 'pitzer') where.push({ left: id('A'), right: num(Number(A.toPrecision(5))) });
    if (typeof B === 'number' && aToo) where.push({ left: id('B'), right: num(Number(B.toPrecision(5))), unit: '1/Å' });
    return { key: 'activity', title: 'How active each species is', rows: [{ eqs, where, notes: [] }],
      says: [`The activity of a species *i* is its concentration times its coefficient, *γ*, ${{ davies: 'by Davies’ equation', 'debye-huckel': 'by the equation of Debye and Hückel as PHREEQC has it',
        sit: 'by the specific ion interaction theory, with the pairs in <SIT>', pitzer: 'by Pitzer’s equations, with the parameters in <PITZER>', llnl: 'by the B-dot equation, with the tables in <LLNL>' }[kind]}.`,
      `*z* is its charge, and *I* the ionic strength.${typeof temperature === 'number' ? ` This is at ${temperature} °C.` : ions ? ` ${aToo ? '*A* and *B* go' : '*A* goes'} with the temperature.` : ''}`] };
  }

  /* ---------------------------------------------------------------------
     How it moves
     --------------------------------------------------------------------- */
  function motion(model, { R, area, porosity, plain, round, time, amount, rows, reacts, always }) {
    const s = model.settings;
    const { shape, speciesList: list, speciesNames: names, matrix } = model;
    const ns = names.length;
    const flows = shape.flow !== 0;
    const speed = `m/${time}`;
    const moving = names.map((_, k) => k).filter((k) => model.mobile[k]);
    const everyD = moving.map((k) => spanOf(list[k].Dcell ? list[k].Dcell.subarray(0, model.fracture) : [list[k].D]));
    // With a D of nought for all of them it is the flow alone that spreads them, if anything does.
    const spreads = !!s.DIFFUSION && !(oneNumber(everyD) && everyD[0].right.v === 0);
    const pulls = spreads && s.DIFFUSION === 2;
    const downActivity = spreads && s.DIFFUSION_GRADIENT === 'activity';
    const J = sym('J', ANY);
    const any = conc(ANY);
    const v = flows ? sym(plain ? 'v' : 'q') : null;
    const says = [];
    const where = [];
    const eqs = [];
    const parts = [];
    /** What every cell of the column has for species k, or every layer of the rock behind it. */
    const capacity = (k, rock) => spanOf(Array.from({ length: model.fracture }, (_, i) => model.massOf[model.cellOf(i, rock ? 1 : 0) * ns + k]));
    if (moving.length) {
      const D = sym('D', ANY);
      // Whichever way the water goes, and with nothing diffusing in it too.
      const smears = flows && s.PECLET > 0 ? divided(times(shape.flow < 0 ? call('abs', v) : v, id('L')), id('Pe')) : null;
      const own = spreads ? times(porosity, D) : null;
      const slope = d(any, 'x');
      const charge = d(sym('Φ'), 'x');
      const terms = [...(flows ? [{ c: 1, of: times(v, any) }] : []),
        ...(downActivity ? [{ c: -1, of: times(own, any, d(call('ln', act(ANY)), 'x')) }, ...(smears ? [{ c: -1, of: times(smears, slope) }] : [])]
          : own || smears ? [{ c: -1, of: times(own && smears ? bin('+', own, smears) : own || smears, slope) }] : []),
        ...(pulls ? [{ c: -1, of: times(porosity, D, sym('z', ANY), any, charge) }] : [])];
      eqs.push({ left: J, right: added(terms) });
      if (pulls) {
        const slopes = downActivity ? times(any, d(call('ln', act(ANY)), 'x')) : slope;
        eqs.push({ left: charge, right: neg(divided(over(times(sym('z', ANY), D, slopes)), over(times(bin('**', sym('z', ANY), num(2)), D, any)))) });
      }
      if (flows && plain) where.push({ left: v, right: worked(shape.flow), unit: speed });
      if (flows && !plain) {
        if (round) eqs.push({ left: v, right: divided(id('Q'), area) });
        where.push(round ? { left: id('Q'), right: worked(shape.flow), unit: `${shape.geometry === 'cylinder' ? 'm²' : 'm³'}/${time}` } : { left: v, right: worked(shape.flow), unit: speed });
      }
      if (round) {
        const radius = shape.inner > 0 ? bin('+', sym('r', '0'), id('x')) : id('x');
        eqs.push({ left: area, right: times(num(shape.geometry === 'cylinder' ? 2 : 4), id('π'), raised(radius, shape.geometry === 'cylinder' ? 1 : 2)) });
        if (shape.inner > 0) where.push({ left: sym('r', '0'), right: num(shape.inner), unit: 'm' });
      }
      if (smears) where.push({ left: id('L'), right: num(tidy(model.grid.L)), unit: 'm' }, { left: id('Pe'), right: num(s.PECLET) });
      if (!plain) where.push({ left: porosity, ...spanOf(shape.share.subarray(0, model.fracture)) });
      const carried = [...(flows ? ['what the water carries'] : []), ...(spreads ? ['what diffuses'] : []), ...(smears ? ['what the uneven flow spreads'] : []), ...(pulls ? ['what the charges pull with them'] : [])];
      says.push(`*J* is how much of a species *i* crosses a square metre ${plain ? 'of the water’s own cross-section' : 'of the column, the solid counted in,'} ${model.clock ? 'for each step of one on the clock' : `each ${model.timeUnit.name}`}, to the right: ${
        listOf(carried) || 'nothing'}.`);
      if (flows) says.push(plain ? '*v* is the speed of the water.' : '*q* is the flow through a square metre, and *φ* the share of it that is water.');
      else if (!plain) says.push('*φ* is the share of the column that is water.');
      if (round) says.push(`*S* is the area at *x* of the ${shape.geometry}${shape.geometry === 'cylinder' ? ', for each metre of its length' : ''}.`);
      if (pulls) says.push('*Φ* is the electric potential, times *F*/*RT*, that lets no current flow.');
      if (downActivity) says.push('What diffuses goes down its activity, by between 0.2 and 2.25 times what its concentration alone would have it.');
      if (model.inflowWaters && model.inflowWaters.length > 1) says.push('What comes in at the left end changes with time, as <INFLOW> gives it.');
      // Each that moves, with what is its own of all this; what is the same of them all is said beside the equations.
      const comesIn = (side) => { const kind = s[side.toUpperCase()]; return kind === 'dirichlet' || (kind === 'robin' && (side === 'left' ? shape.flow > 0 : shape.flow < 0)); };
      const at = (k, side) => ({ right: worked(list[k][side] === null || list[k][side] === undefined ? list[k].initial : list[k][side]) });
      const everyR = moving.map((k) => capacity(k, false));
      const columns = [];
      const ownOf = (head, values) => columns.push({ head, values });
      const amounts = amount ? ` (${amount})` : '';
      if (spreads && oneNumber(everyD) && moving.length > 1) where.push({ left: D, ...everyD[0], unit: `m²/${time}` });
      else if (spreads) ownOf(`D (m²/${time})`, everyD);
      if (pulls) ownOf('z', moving.map((k) => ({ right: num(list[k].z !== null && list[k].z !== undefined ? list[k].z : theModel().chargeOf(names[k])) })));
      if (!oneNumber(everyR) || (everyR[0].right.v !== 1 && moving.length < 2)) ownOf('R', everyR);
      else if (everyR[0].right.v !== 1) where.push({ left: sym('R', ANY), ...everyR[0] });
      if (comesIn('left')) ownOf(`${round ? 'c at the inner face' : 'c at the left end'}${amounts}`, moving.map((k) => at(k, 'left')));
      if (comesIn('right')) ownOf(`${round ? 'c at the outer face' : 'c at the right end'}${amounts}`, moving.map((k) => at(k, 'right')));
      const table = { head: ['Species', ...columns.map((x) => x.head)], rows: moving.map((k, j) => [names[k], ...columns.map((x) => x.values[j])]) };
      parts.push({ key: 'moves', title: 'How it moves', says, rows: [{ eqs, where, notes: [] }], ...(columns.length ? { table } : {}) });
      parts.push(ends(model, { J, any, v, round }));
    } else parts.push({ key: 'moves', title: 'How it moves', says: ['Nothing moves between the cells.'], rows: [] });
    if (rows.length) {
      const entering = names.map((_, k) => k).filter((k) => model.enters[k]);
      parts.push({ key: 'rock', title: 'In the rock beside it',
        says: ['Behind every place along the column the water in the rock is a column of its own, *z* from the wall inwards: nothing passes from the rock behind one place to that behind the next. Its concentrations are written [ ]ₘ.',
          ...(reacts ? ['The reactions go on there too: an *r* with an m is worked out with that water, and counts by *ε*, the share of the rock that is water.'] : []),
          ...(always ? ['The same relations hold there, and share out sums of its own.'] : []), '*D* with an e is how fast it diffuses in the rock, and *R* with an m how much the rock holds of it in all to what is in the water there.'],
        rows: [...rows, { eqs: [{ left: conc(ANY, 'm'), right: any, at: 'at the wall, *z* = 0' }, { left: d(conc(ANY, 'm'), 'z'), right: num(0), at: `at the bottom, *z* = ${tidy(matrix.depth)} m` }],
          where: [{ left: sym('a', 'w'), right: worked(matrix.aw), unit: 'm²/m³' }, ...(reacts ? [{ left: sym('ε'), right: num(matrix.porosity) }] : [])], notes: [] }],
        table: { head: ['Species', `De (m²/${time})`, 'Rm'], rows: entering.map((k) => [names[k], { right: worked(list[k].Dm) }, capacity(k, true)]) } });
    }
    return parts;
  }

  /** What is so at the two ends, by what the end does there and not only by what it is called. */
  function ends(model, { J, any, v, round }) {
    const s = model.settings;
    const { flow } = model.shape;
    const c = sym('c', ANY);
    const L = tidy(model.grid.L);
    const one = (side) => {
      const kind = s[side.toUpperCase()];
      const left = side === 'left';
      const inwards = left ? flow > 0 : flow < 0;
      const outwards = left ? flow < 0 : flow > 0;
      const at = left ? `at *x* = 0${round ? ', the inner face' : ', the left end'}` : `at *x* = ${L} m, ${round ? 'the outer face' : 'the right end'}`;
      if (kind === 'semi-infinite') return { eqs: [], notes: [`At *x* = ${L} m the column goes on as it is, with the same equations: nothing is set there.`] };
      const [left1, right1, one1, both] = kind === 'dirichlet' ? [any, c, 'The water there is held as it is given.', 'The water at both ends is held as it is given.']
        : kind === 'reservoir' ? [any, conc(ANY, side), 'It meets a water of its own there, which reacts and which the column does not change.', 'It meets a water of its own at each end, which reacts and which the column does not change.']
          : kind === 'robin' && inwards ? [J, times(v, c), 'The flow carries in the water it is given, and nothing else crosses.', '']
            : outwards ? [J, times(v, any), 'The flow carries out what has come there, and nothing diffuses across.', '']
              : flow === 0 ? [J, num(0), 'Nothing crosses it.', 'Nothing crosses either of them.'] : [J, num(0), 'The flow brings nothing in.', ''];
      return { eqs: [{ left: left1, right: right1, at }], notes: [one1], both };
    };
    const solid = round && !(model.shape.inner > 0);
    const [a, b] = [solid ? { eqs: [{ left: J, right: num(0), at: `at *x* = 0, ${model.shape.geometry === 'cylinder' ? 'the axis' : 'the middle'}` }], notes: [] } : one('left'), one('right')];
    const alike = !!a.both && a.notes[0] === b.notes[0];
    const given = ['LEFT', 'RIGHT'].some((side) => s[side] === 'dirichlet' || (s[side] === 'robin' && (side === 'LEFT' ? flow > 0 : flow < 0)));
    return { key: 'ends', title: 'At the two ends', says: [...(given ? ['*c* is what a species is given there.'] : []), ...(alike ? [a.both] : [])],
      rows: [a, b].map((x) => ({ eqs: x.eqs, where: [], notes: alike ? [] : x.notes.map((text) => noted(text)) })) };
  }

  /* ---------------------------------------------------------------------
     Written: MathML
     --------------------------------------------------------------------- */
  const MINUS = '\u2212';
  const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** A number as it is read: { sign, digits, power }, power null where it is written out, from a thousandth to a million. */
  function figures({ v, figures: shown = 0 }) {
    const sign = v < 0;
    const a = shown ? Number(Math.abs(v).toPrecision(shown)) : Math.abs(v);
    if (a === 0 || (a >= 1e-3 && a < 1e6)) return { sign, digits: String(a), power: null };
    const [m, e] = a.toExponential().split('e');
    return { sign, digits: m, power: Number(e) };
  }
  // How tightly each holds what is in it: a sum, a product, a power, and what stands by itself.
  const SUM = 1;
  const PRODUCT = 2;
  const POWER = 3;
  const ALONE = 4;
  function holds(t) {
    switch (t.type) {
      case 'num': return t.v < 0 ? SUM : figures(t).power === null ? ALONE : PRODUCT;
      case 'neg': return SUM;
      case 'bin': return t.op === '+' || t.op === '-' ? SUM : t.op === '**' ? POWER : PRODUCT;
      case 'd': case 'sum': return PRODUCT;
      case 'call': return t.name === 'exp' ? POWER : ['ln', 'log', 'log10'].includes(t.name) ? PRODUCT : ALONE;
      default: return ALONE;
    }
  }
  /** Whether what is written of a tree begins with a figure: a dot stands before it in a product. */
  function beginsWithFigure(t) {
    if (t.type === 'num') return true;
    if (t.type === 'bin' && t.op === '/') return false;
    return t.type === 'bin' && holds(t) >= PRODUCT ? beginsWithFigure(t.l) : false;
  }
  const LOGS = { ln: ['ln', ''], log: ['ln', ''], log10: ['log', '10'] };
  // What is written with a letter of its own and one more lowered after it: the rock's, and Kompartment's word for what is never below nought.
  const LETTERS = { ramp: 'max', De: 'D', Rm: 'R', Tm: 'T' };
  const LOWERED = { De: 'e', Rm: 'm', Tm: 'm' };

  /** What a name of a species is made of, [{ text } | { sub } | { sup }]: as print has it, or as it stands. */
  function pieces(name) {
    const set = theLook().formula(name) || esc(name);
    return set.split(/(<su[bp]>.*?<\/su[bp]>)/).filter(Boolean).map((p) => { const [, how, text] = /^<(su[bp])>(.*)<\/su[bp]>$/.exec(p) || []; return how ? { [how]: text } : { text: p }; });
  }
  const row = (inside) => `<mrow>${inside}</mrow>`;
  const mo = (sign, more = '') => `<mo${more}>${sign}</mo>`;
  const fence = (inside, [a, b] = ['(', ')']) => row(`${mo(a, ' stretchy="true"')}${inside}${mo(b, ' stretchy="true"')}`);
  /** A species' name: what is lowered and what is raised after a piece of it stands on that piece. */
  function mathName(name) {
    if (name === ANY) return '<mi>i</mi>';
    if (name === CHARGE) return '<mtext>charge</mtext>';
    const all = pieces(name);
    let out = '';
    for (let i = 0; i < all.length; i++) {
      const base = all[i].text !== undefined ? `<mtext>${all[i].text}</mtext>` : '<mtext></mtext>';
      if (all[i].text === undefined) i -= 1;
      const next = all[i + 1] || {};
      const sub = next.sub;
      const sup = sub !== undefined ? (all[i + 2] || {}).sup : next.sup;
      i += (sub !== undefined ? 1 : 0) + (sup !== undefined ? 1 : 0);
      const small = (x) => `<mtext>${x}</mtext>`;
      out += sub !== undefined && sup !== undefined ? `<msubsup>${base}${small(sub)}${small(sup)}</msubsup>` : sub !== undefined ? `<msub>${base}${small(sub)}</msub>`
        : sup !== undefined ? `<msup>${base}${small(sup)}</msup>` : base;
    }
    return all.length > 1 ? row(out) : out;
  }
  const letter = (name) => (/^[A-Za-zα-ωΑ-Ω]$/.test(name) ? `<mi>${name}</mi>` : `<mi mathvariant="normal">${esc(name)}</mi>`);

  function math(t) {
    const inside = (x, least) => (holds(x) < least ? fence(math(x)) : math(x));
    switch (t.type) {
      case 'num': {
        const { sign, digits, power } = figures(t);
        const ten = `<msup><mn>10</mn>${power !== null && power < 0 ? row(`${mo(MINUS)}<mn>${-power}</mn>`) : `<mn>${power}</mn>`}</msup>`;
        const out = `${sign ? mo(MINUS) : ''}${power === null ? `<mn>${digits}</mn>` : digits === '1' ? ten : `<mn>${digits}</mn>${mo('×')}${ten}`}`;
        return sign || power !== null ? row(out) : out;
      }
      case 'id': return letter(t.name);
      case 'conc': { const whole = fence(mathName(t.name), ['[', ']']); return t.where ? `<msub>${whole}<mtext>${esc(t.where)}</mtext></msub>` : whole; }
      case 'act': return fence(mathName(t.name), ['{', '}']);
      case 'sat': return row(`<mi mathvariant="normal">${t.kind}</mi>${fence(mathName(t.name))}`);
      case 'sym': {
        const name = letter(LETTERS[t.name] || t.name);
        const extra = LOWERED[t.name];
        const sub = typeof t.sub === 'object' ? (t.sub.sum ? `<msub><mi>T</mi>${mathName(t.sub.of)}</msub>` : mathName(t.sub.of)) : t.sub === ANY ? '<mi>i</mi>' : t.sub ? `<mtext>${esc(t.sub)}</mtext>` : '';
        const both = extra ? row(`<mtext>${extra}${sub ? ',' : ''}</mtext>${sub}`) : sub;
        return both ? `<msub>${name}${both}</msub>` : name;
      }
      case 'neg': return row(`${mo(MINUS)}${inside(t.a, PRODUCT)}`);
      case 'd': {
        const sign = t.partial ? mo('∂') : '<mi mathvariant="normal">d</mi>';
        const top = t.order === 2 ? `<msup>${sign}<mn>2</mn></msup>` : sign;
        const below = t.order === 2 ? `<msup>${letter(t.by)}<mn>2</mn></msup>` : letter(t.by);
        const out = `<mfrac>${row(top + (t.of.type === 'bin' ? fence(math(t.of)) : math(t.of)))}${row(sign + below)}</mfrac>`;
        if (!t.at) return out;
        const [by, v] = t.at.split(' = ');
        return `<msub>${row(`${out}${mo('|', ' stretchy="true"')}`)}${row(`${letter(by)}${mo('=')}<mn>${v}</mn>`)}</msub>`;
      }
      case 'sum': return row(`<munder>${mo('∑')}<mi>i</mi></munder>${inside(t.of, PRODUCT)}`);
      case 'call': {
        const args = t.args.map(math);
        if (t.name === 'sqrt') return `<msqrt>${args[0]}</msqrt>`;
        if (t.name === 'exp') return `<msup><mi mathvariant="normal">e</mi>${args[0]}</msup>`;
        if (t.name === 'abs') return fence(args[0], ['|', '|']);
        if (LOGS[t.name]) {
          const [name, base] = LOGS[t.name];
          return row(`${base ? `<msub><mi>${name}</mi><mn>${base}</mn></msub>` : `<mi>${name}</mi>`}${mo('&#x2061;')}${holds(t.args[0]) === ALONE ? `<mspace width="0.17em"></mspace>${args[0]}` : fence(args[0])}`);
        }
        return row(`${letter(LETTERS[t.name] || t.name)}${fence([...args, ...(t.name === 'ramp' ? ['<mn>0</mn>'] : [])].join(mo(',')))}`);
      }
      case 'bin': {
        const { op, l, r } = t;
        if (op === '+' || op === '-') return row(`${math(l)}${mo(op === '-' ? MINUS : '+')}${holds(r) === SUM && (op === '-' || r.type !== 'bin') ? fence(math(r)) : math(r)}`);
        if (op === '/') return `<mfrac>${row(math(l))}${row(math(r))}</mfrac>`;
        if (op === '**') return `<msup>${holds(l) === ALONE ? math(l) : fence(math(l))}${row(math(r))}</msup>`;
        return row(`${inside(l, PRODUCT)}${beginsWithFigure(r) ? mo('·') : `${mo('&#x2062;')}<mspace width="0.17em"></mspace>`}${inside(r, PRODUCT)}`);
      }
      default: return '';
    }
  }
  /** An equation, its two sides and what it is so of or where. */
  const equal = ({ left, right }) => row(`${math(left)}${mo('=')}${math(right)}`);
  const formula = (inside, how = '') => `<math${how}>${inside}</math>`;

  /** How wide a tree is written, in widths of an m, as near as can be said without a page: a letter half of one. */
  function wide(t) {
    const name = (text) => (text === ANY ? 0.3 : text === CHARGE ? 2.6 : 0.5 * text.length);
    const least = (x, much) => wide(x) + (holds(x) < much ? 0.8 : 0);
    switch (t.type) {
      case 'num': { const { sign, digits, power } = figures(t); return 0.5 * digits.length + (sign ? 0.8 : 0) + (power === null ? 0 : 2.6); }
      case 'id': return Math.max(0.6, name(t.name));
      case 'conc': case 'act': return name(t.name) + 0.8 + (t.where ? 0.4 : 0);
      case 'sat': return name(t.name) + 2;
      case 'sym': return 0.6 + 0.7 * (typeof t.sub === 'object' ? name(t.sub.of) + (t.sub.sum ? 0.5 : 0) : name(t.sub)) + (LOWERED[t.name] ? 0.5 : 0);
      case 'neg': return 0.8 + least(t.a, PRODUCT);
      case 'd': return Math.max(wide(t.of) + 0.6, 1.2) + (t.at ? 1.5 : 0);
      case 'sum': return 1.5 + least(t.of, PRODUCT);
      case 'call': return t.name === 'exp' ? 0.5 + 0.7 * wide(t.args[0]) : t.name === 'sqrt' || t.name === 'abs' ? 0.9 + wide(t.args[0]) : name(t.name) + 0.8 + t.args.reduce((sum, x) => sum + wide(x) + 0.4, 0);
      case 'bin': return t.op === '/' ? Math.max(wide(t.l), wide(t.r)) + 0.2 : t.op === '**' ? least(t.l, ALONE) + 0.7 * wide(t.r) : t.op === '*' ? least(t.l, PRODUCT) + least(t.r, PRODUCT) + 0.2 : wide(t.l) + least(t.r, PRODUCT) + 1.4;
      default: return 0;
    }
  }
  // An equation no wider than this stands whole, on a phone too; and so does a term of a longer one.
  const WHOLE = 16;
  const TERM = 15;
  /**
   * Where a side of an equation may go on in the next line: the terms of its sum, and the factors of a term that is long by
   * itself, [{ op, of, fenced }], op what stands before each, '' before the first, fenced whether it is in brackets.
   */
  function breaks(t, op = '') {
    if (t.type === 'bin' && (t.op === '+' || t.op === '-')) {
      const inBrackets = holds(t.r) === SUM && (t.op === '-' || t.r.type !== 'bin');
      return [...breaks(t.l, op), ...(inBrackets ? [{ op: t.op, of: t.r, fenced: true }] : breaks(t.r, t.op))];
    }
    if (t.type === 'bin' && t.op === '*' && wide(t) > TERM) {
      return [...(holds(t.l) < PRODUCT ? [{ op, of: t.l, fenced: true }] : breaks(t.l, op)), { op: beginsWithFigure(t.r) ? '·' : '*', of: t.r, fenced: holds(t.r) < PRODUCT }];
    }
    return [{ op, of: t, fenced: false }];
  }

  // (The space between two pieces is the one before the sign.)
  const SIGN = Object.fromEntries([['+', '+'], ['-', MINUS], ['·', '·']].map(([op, sign]) => [op, mo(sign, ' form="infix" lspace="0"')]));
  // So wide a piece has room for on a sheet; a wider one is set in smaller type, down to so much of it.
  const SHEET = 38;
  const SMALLEST = 0.65;
  const smaller = (width) => (width > SHEET ? ` style="--k: ${Math.max(SMALLEST, SHEET / width).toFixed(2)}"` : '');
  /**
   * An equation in its line, and what is said `beside` it. A wide one is in pieces, and goes on in the next line between two of
   * them. (None is a block of its own: that stands in the middle of a box, which Safari and Firefox make wider than it is.)
   */
  function equationHtml({ left, right }, beside) {
    const parts = wide(left) + wide(right) + 1.4 > WHOLE ? breaks(right) : [];
    if (parts.length < 2) return `<div class="is"${smaller(wide(left) + wide(right) + 1.4)}><span>${formula(equal({ left, right }), ' displaystyle="true"')}</span>${beside}</div>`;
    const inside = ({ op, of: t, fenced }) => `${SIGN[op] || ''}${fenced ? fence(math(t)) : math(t)}`;
    const [first, ...rest] = parts;
    return `<div class="is long"${smaller(Math.max(wide(left) + wide(first.of) + 1.4, ...rest.map((p) => wide(p.of) + 1.4)))}>${[`${math(left)}${mo('=')}${inside(first)}`, ...rest.map(inside)]
      .map((x) => formula(row(x), ' displaystyle="true"')).join(' ')}${beside}</div>`;
  }

  // As the compiler looks for them, the longest first; each as print has it, and as LaTeX has.
  const ARROWS = [['<=>', '⇌', '\\rightleftharpoons'], ['=>', '→', '\\rightarrow'], ['<=', '←', '\\leftarrow'], ['=', '=', '=']];
  /** A chemical equation as it is written: how its arrow is written, and its two sides, each of { c, name }, c '' where there is one of it. */
  function sidesOf(text) {
    const arrow = ARROWS.find(([typed]) => text.includes(typed)) || ['', '', ''];
    const terms = (side) => (side.trim() ? side.trim().split(/\s\+\s/) : []).map((term) => { const [, c = '', name] = /^(\d+(?:\.\d+)?)?\s*(.*)$/.exec(term.trim()); return { c, name }; });
    return { arrow, sides: (arrow[0] ? text.split(arrow[0]) : [text]).map(terms) };
  }
  const nameHtml = (name) => (name === CHARGE ? 'The charge' : theLook().formula(name) || esc(name));
  /** A chemical equation as print has it, each species' name set. */
  function reactionHtml(text) {
    const { arrow, sides } = sidesOf(text);
    return sides.map((terms) => terms.map(({ c, name }) => `${c ? `${c} ` : ''}${nameHtml(name)}`).join(' + ')).join(` ${arrow[1]} `).trim();
  }
  /** A sentence with its marks set: *J*, *[Na+]* and [Na+]. */
  const words = (text) => {
    const set = (name) => theLook().formula(name.replace(/&amp;/g, '&')) || name;
    return esc(text).replace(/\*\[([^\][\s]+)\]\*/g, (_, name) => set(name)).replace(/\*([^*]+)\*/g, '<i>$1</i>').replace(/\[([^\][\s]+)\]/g, (_, name) => `[${set(name)}]`);
  };

  /** What has a value: "k_1 = 0.5 1/s". */
  function valueHtml({ left, right, value, from, to, unit }) {
    const is = from ? row(`${math(left)}${mo('=')}${math(from)}<mtext> to </mtext>${math(to)}<mtext>, by cell</mtext>`)
      : row(`${math(left)}${mo('=')}${math(right)}${value ? `${mo('=')}${math(value)}` : ''}`);
    return `<span class="v">${formula(is)}${unit ? ` ${esc(unit)}` : ''}</span>`;
  }
  /** A number in a table: 1.2 × 10⁻⁹. */
  function numberHtml(t) {
    const { sign, digits, power } = figures(t);
    return `${sign ? MINUS : ''}${power === null ? digits : `${digits === '1' ? '' : `${digits} × `}10<sup>${String(power).replace('-', MINUS)}</sup>`}`;
  }
  const lowered = (h) => esc(h).replace(/^De\b/, 'D<sub>e</sub>').replace(/^Rm$/, 'R<sub>m</sub>');
  const tableHtml = ({ head, rows }) => `<div class="eq-table"><table><thead><tr>${head.map((h) => `<th scope="col">${lowered(h)}</th>`).join('')}</tr></thead><tbody>${
    rows.map(([name, ...cells]) => `<tr><th scope="row">${nameHtml(name)}</th>${cells.map((x) => `<td>${x.from ? `${numberHtml(x.from)} to ${numberHtml(x.to)}, by cell` : numberHtml(x.right)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

  /** A part as it stands under its heading on the page and in a report; `line`, what makes a link of a line's number, or none. */
  function html(part, { line = (n) => `line ${n}` } = {}) {
    const rows = part.rows.map((r) => {
      const head = [r.n ? `<b>${r.n}</b>` : '', r.reaction !== undefined ? reactionHtml(r.reaction) : r.species ? listOf([r.species].flat().map(nameHtml)) : '', r.line ? `<small>${line(r.line)}</small>` : ''].filter(Boolean);
      return `<div class="eq">${head.length ? `<p class="of">${head.join(' ')}</p>` : ''}${
        r.eqs.map((e) => equationHtml(e, e.of || e.at ? ` <span class="at">${words(e.of ? `for ${e.of}` : e.at)}</span>` : '')).join('')}${
        r.where.length ? `<p class="with">${r.where.map(valueHtml).join(', ')}</p>` : ''}${r.notes.map((text) => `<p class="with">${words(text)}</p>`).join('')}</div>`;
    });
    return [part.says.length ? `<p>${part.says.map(words).join(' ')}</p>` : '', ...rows, ...part.notes.map(({ n, text }) => `<p class="with"><b>${n}</b> ${words(text)}</p>`),
      part.table ? tableHtml(part.table) : ''].filter(Boolean).join('\n');
  }

  /* ---------------------------------------------------------------------
     Written: LaTeX
     --------------------------------------------------------------------- */
  const GREEK = { γ: '\\gamma', φ: '\\phi', Φ: '\\Phi', π: '\\pi', ε: '\\varepsilon', ψ: '\\psi' };
  // What means something to LaTeX itself, and what not every LaTeX has in its text.
  const MEANS = { '\\': '\\textbackslash{}', '^': '\\^{}', '~': '\\~{}', '<': '\\textless{}', '>': '\\textgreater{}' };
  const SIGNS = { ...Object.fromEntries(Object.entries(GREEK).map(([sign, name]) => [sign, `$${name}$`])), [MINUS]: '$-$', '°': '$^{\\circ}$', '²': '$^{2}$', '³': '$^{3}$', '·': '$\\cdot$',
    '⁻': '$^{-}$', '₁₀': '$_{10}$', 'ₘ': '$_{\\mathrm{m}}$', '–': '--', '’': "'" };
  const texText = (text) => String(text).replace(/[\\{}$&#%_^~<>]/g, (c) => MEANS[c] || `\\${c}`);
  /** The same with the signs that stand in words: a paper's own text. */
  const texWords = (text) => text.split(/\*([^*]+)\*/).map((part, i) => (i % 2 ? `$${part[0] === '[' ? texName(part.slice(1, -1)) : [...part].map(texLetter).join('')}$` : texText(part).replace(new RegExp(Object.keys(SIGNS).join('|'), 'g'), (sign) => SIGNS[sign])
    .replace(/\[([^\]\s]+)\]/g, (_, name) => `$[${texName(name.replace(/\\(?=[_{}&#%$])/g, ''))}]$`))).join('');
  const texName = (name) => (name === ANY ? 'i' : name === CHARGE ? '\\mathrm{charge}' : `\\mathrm{${pieces(name).map((p) => {
    const plain = texText(String(p.text ?? p.sub ?? p.sup).replace(/&amp;/g, '&')).replace(new RegExp(MINUS, 'g'), '-').replace(/·/g, '{\\cdot}');
    return p.text !== undefined ? plain : p.sub !== undefined ? `_{${plain}}` : `^{${plain}}`;
  }).join('')}}`);
  const texLetter = (name) => GREEK[name] || (name.length === 1 ? name : `\\mathrm{${texText(name)}}`);
  function tex(t) {
    const round = (x) => `\\left(${tex(x)}\\right)`;
    const inside = (x, least) => (holds(x) < least ? round(x) : tex(x));
    switch (t.type) {
      case 'num': {
        const { sign, digits, power } = figures(t);
        return `${sign ? '-' : ''}${power === null ? digits : digits === '1' ? `10^{${power}}` : `${digits} \\times 10^{${power}}`}`;
      }
      case 'id': return texLetter(t.name);
      case 'conc': return `[${texName(t.name)}]${t.where ? `_{\\mathrm{${t.where}}}` : ''}`;
      case 'act': return `\\{${texName(t.name)}\\}`;
      case 'sat': return `\\mathrm{${t.kind}}(${texName(t.name)})`;
      case 'sym': {
        const sub = typeof t.sub === 'object' ? (t.sub.sum ? `T_{${texName(t.sub.of)}}` : texName(t.sub.of)) : t.sub === ANY ? 'i' : /^[\d,]*$/.test(t.sub) ? t.sub : `\\mathrm{${t.sub}}`;
        const extra = LOWERED[t.name];
        const all = [extra ? `\\mathrm{${extra}}` : '', sub].filter(Boolean).join(',');
        return `${texLetter(LETTERS[t.name] || t.name)}${all ? `_{${all}}` : ''}`;
      }
      case 'neg': return `-${inside(t.a, PRODUCT)}`;
      case 'd': {
        const sign = t.partial ? '\\partial' : '\\mathrm{d}';
        const out = `\\frac{${sign}${t.order === 2 ? '^2' : ''} ${t.of.type === 'bin' ? round(t.of) : tex(t.of)}}{${sign} ${texLetter(t.by)}${t.order === 2 ? '^2' : ''}}`;
        return t.at ? `\\left.${out}\\right|_{${t.at.replace(/\s/g, '')}}` : out;
      }
      case 'sum': return `\\sum_i ${inside(t.of, PRODUCT)}`;
      case 'call': {
        const args = t.args.map(tex);
        if (t.name === 'sqrt') return `\\sqrt{${args[0]}}`;
        if (t.name === 'exp') return `\\mathrm{e}^{${args[0]}}`;
        if (t.name === 'abs') return `\\left|${args[0]}\\right|`;
        if (LOGS[t.name]) return `\\${LOGS[t.name][0]}${LOGS[t.name][1] ? `_{${LOGS[t.name][1]}}` : ''} ${holds(t.args[0]) === ALONE ? args[0] : round(t.args[0])}`;
        return `\\operatorname{${texText(LETTERS[t.name] || t.name)}}\\left(${[...args, ...(t.name === 'ramp' ? ['0'] : [])].join(', ')}\\right)`;
      }
      case 'bin': {
        const { op, l, r } = t;
        if (op === '+' || op === '-') return `${tex(l)} ${op} ${holds(r) === SUM && (op === '-' || r.type !== 'bin') ? round(r) : tex(r)}`;
        if (op === '/') return `\\frac{${tex(l)}}{${tex(r)}}`;
        if (op === '**') return `${holds(l) === ALONE ? tex(l) : round(l)}^{${tex(r)}}`;
        return `${inside(l, PRODUCT)}${beginsWithFigure(r) ? ' \\cdot ' : '\\,'}${inside(r, PRODUCT)}`;
      }
      default: return '';
    }
  }
  /** A unit in LaTeX: 'L²/(mol²·s)'. */
  const texUnit = (unit) => `\\ \\mathrm{${texText(unit).replace(/²/g, '^{2}').replace(/³/g, '^{3}').replace(/·/g, '\\,').replace(/Å/g, '\\text{\\AA}')}}`;
  const texValue = ({ left, right, value, from, to, unit }) => (from ? `${tex(left)} = ${tex(from)} \\text{ to } ${tex(to)}` : `${tex(left)} = ${tex(right)}${value ? ` = ${tex(value)}` : ''}`) + (unit ? texUnit(unit) : '');
  function texReaction(text) {
    const { arrow, sides } = sidesOf(text);
    return sides.map((terms) => terms.map(({ c, name }) => `${c ? `${c}\\,` : ''}${texName(name)}`).join(' + ')).join(` ${arrow[2]} `).trim();
  }

  // So wide a line of a paper has room for, and what is put between two pieces of one, in a line and where the next begins.
  const LINE = 34;
  const TEX_SIGN = { '+': [' + ', '{}+ '], '-': [' - ', '{}- '], '·': [' \\cdot ', '{}\\cdot '], '*': ['\\,', '{}\\times '] };
  /** An equation in as many lines as it takes. */
  function texEquation({ left, right }) {
    const inside = (p) => (p.fenced ? `\\left(${tex(p.of)}\\right)` : tex(p.of));
    const lines = [];
    let line = `${tex(left)} &= `;
    let width = wide(left) + 1.4;
    (width + wide(right) > LINE ? breaks(right) : [{ op: '', of: right, fenced: false }]).forEach((p, i) => {
      const w = wide(p.of) + (p.op ? 1.4 : 0);
      const next = i > 0 && width + w > LINE;
      if (next) { lines.push(line); line = '&\\quad '; width = 1; }
      line += `${p.op ? TEX_SIGN[p.op][next ? 1 : 0] : ''}${inside(p)}`;
      width += w;
    });
    return [...lines, line];
  }
  /** The names that a row is of, so many of them to a line: 'for i = Na+, K+'. */
  function texNames(list) {
    const lines = [];
    let width = LINE;
    list.forEach((name, i) => {
      const w = wide(conc(name));
      if (width + w > LINE) { lines.push(i ? '&\\quad ' : '&\\text{for } i = '); width = 4; }
      lines[lines.length - 1] += `${texName(name)}${i < list.length - 1 ? ',\\ ' : ''}`;
      width += w;
    });
    return lines;
  }

  /** All the parts as LaTeX, to be put in a paper that uses amsmath: a heading each, and its equations in lines of their own. */
  function latex(parts, title = '') {
    const out = [`% The equations of ${title ? `"${title.replace(/\s+/g, ' ')}"` : 'a model'}, as Reactive Transport (https://kvotab.se/rtm.html) solves them.`,
      '% They need \\usepackage{amsmath}, and where they fill more than a page \\allowdisplaybreaks.'];
    for (const part of parts) {
      out.push('', `\\subsection*{${texWords(part.title)}}`, texWords(part.says.join(' ')));
      const lines = [];
      part.rows.forEach((r, j) => {
        const first = lines.length;
        if (r.reaction !== undefined) lines.push(`&\\text{(${r.n})}\\quad ${texReaction(r.reaction)}`);
        if (Array.isArray(r.species)) lines.push(...texNames(r.species));
        r.eqs.forEach((e, i) => {
          const beside = e.of || e.at ? `\\text{${texWords(e.of ? `for ${e.of}` : e.at)}}` : i === r.eqs.length - 1 && r.where.length === 1 ? texValue(r.where[0]) : '';
          lines.push(...texEquation(e));
          if (beside) lines[lines.length - 1] += ` && ${beside}`;
        });
        // One value stands beside its equation, where nothing else does; more of them under it, four to a line.
        const last = r.eqs[r.eqs.length - 1];
        if (r.where.length > 1 || (last && (last.of || last.at))) for (let i = 0; i < r.where.length; i += 4) lines.push(`&\\quad ${r.where.slice(i, i + 4).map(texValue).join(',\\quad ')}`);
        if (lines.length > first && j < part.rows.length - 1) lines[lines.length - 1] += ' \\\\[1ex]';
      });
      // A line that begins with a bracket would be read as how far down the line before it is to go.
      if (lines.length) out.push('\\begin{align*}', lines.map((x, i) => `${x.startsWith('[') ? '{}' : ''}${x}${i < lines.length - 1 && !x.endsWith('\\\\[1ex]') ? ' \\\\' : ''}`).join('\n'), '\\end{align*}');
      const notes = [...part.rows.flatMap((r) => r.notes.map((text) => (r.n ? `(${r.n}) ${text}` : text))), ...part.notes.map(({ n, text }) => `(${n}) ${text}`)];
      if (notes.length) out.push(texWords(notes.join(' ')));
      if (part.table) {
        const { head, rows } = part.table;
        const cell = (x) => (x.from ? `$${tex(x.from)}$ to $${tex(x.to)}$, by cell` : `$${tex(x.right)}$`);
        const top = (h) => texWords(h).replace(/^De\b/, '$D_{\\mathrm{e}}$').replace(/^Rm$/, '$R_{\\mathrm{m}}$');
        out.push('', `\\begin{tabular}{l${'r'.repeat(head.length - 1)}}`, `${head.map(top).join(' & ')} \\\\ \\hline`, ...rows.map(([name, ...cells]) => `${[`$${texName(name)}$`, ...cells.map(cell)].join(' & ')} \\\\`), '\\end{tabular}');
      }
    }
    return `${out.join('\n')}\n`;
  }

  return { of, html, latex, tex, math, words };
}));

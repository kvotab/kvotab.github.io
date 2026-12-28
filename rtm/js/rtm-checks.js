/* ==========================================================================
   RTM.HTML: A TEXT THAT COMPILES AND MAY NOT SAY WHAT WAS MEANT, THE RULES

   A mistake the compiler refuses is seen at once. One it can read -- Ca2+
   for Ca+2, equilibria that no setting puts in force, a diffusivity of
   2 m2/s -- runs, and gives a wrong answer that looks like a right one. Each
   rule here looks for one such, and says it with the line it stands on, what
   it was read as, and an edit that puts it right where there is one.

     check(text, model)     what there is to say of a text that compiled:
                            [{ line, said, fixes }], in the order of the text;
                            what the compiler warned of itself among it (old);
                            as ofRun, where it is of the grid, what it means
                            for a run, to be said beside its charts; and what
                            holds only where the page's Simulated time is
                            empty (unless: 'tend')
     applyFix(text, fix)    the text's one edit { from, to, insert } that a
                            fix is, or null where the text has changed since
     read(text, lines)      the text as the rules read it, its lines already
                            told apart (rtm-problems.js) or not
     readAs(text, name)     what a species' name is read as: 1 C, 3 O, charge -2

   A rule must be sure of itself: what it says of a right model costs more
   than what it leaves out of a wrong one. None of them speaks of any of the
   page's examples, the built-in model or what From PHREEQC writes
   (rtm/tests/test-checks.js runs them all).

   A FIX is { word, edits: [{ line, from, to, insert, was }] }: on that line
   the characters from `from` up to `to`, which are `was`, replaced by
   `insert` (put), or the line taken out, `whole` (cut); or
   { word, renames: [{ from, to }] }: species given other names wherever they
   stand. `word` is what its button says, and `mark` what of the new text is
   to be typed over, where that is not all of it.

   No page in it: the worker runs check() after a compile, the page's list
   under the text draws what it says and makes the edit (rtm-ui-problems.js).
   One global, RtmChecks.
   ========================================================================== */
(function (root, factory) {
  const api = factory(() => root.RtmModel || require('./rtm-model.js'), () => root.RtmEdit || require('./rtm-edit.js'),
    () => root.RtmNotation || require('./rtm-notation.js'));
  root.RtmChecks = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function (theModel, theEdit, notation) {
  'use strict';

  /* ---------------------------------------------------------------------
     The text as the rules read it
     --------------------------------------------------------------------- */

  /**
   * { lines, of(section), settings }: every line as RtmModel.textLines gives
   * it, those of one section that have something on them and are no heading,
   * and the settings the text writes, by name in capitals: { line, value,
   * from, to }, the columns of the value. A line's columns are the text's own.
   */
  function read(text, lines = theModel().textLines(text)) {
    const of = (section) => lines.filter((l) => l.section === section && !l.header && l.code.trim());
    const settings = new Map();
    for (const l of of('SETTINGS')) {
      const m = /^(\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*)(.*?)\s*$/.exec(l.code);
      if (m) settings.set(m[2].toUpperCase(), { line: l.line, value: m[3], from: m[1].length, to: m[1].length + m[3].length });
    }
    return { text: String(text), lines, of, settings };
  }

  /** The species' lines: { line, name, from, to }, the columns of the name. */
  function speciesLines(r) {
    const names = theModel().namesOf(r.text).species;
    const out = [];
    for (const l of r.of('SPECIES')) {
      const m = /^(\s*)([^\s,;]+)/.exec(l.code);
      if (m && names.has(m[2])) out.push({ line: l.line, name: m[2], from: m[1].length, to: m[0].length });
    }
    return out;
  }

  /** A line's parts between the commas outside its brackets, as the compiler divides it: [{ text, from, to }], their columns without the blanks round them. */
  function partsOf(l) {
    const out = [];
    let depth = 0;
    let start = 0;
    const end = (at) => {
      const text = l.code.slice(start, at);
      if (text.trim()) out.push({ text: text.trim(), from: start + text.length - text.trimStart().length, to: start + text.trimEnd().length });
      start = at + 1;
    };
    for (let i = 0; i < l.code.length; i += 1) {
      const ch = l.code[i];
      if (ch === '(' || ch === '[') depth += 1;
      else if (ch === ')' || ch === ']') depth -= 1;
      else if (ch === ',' && depth === 0) end(i);
    }
    end(l.code.length);
    return out;
  }

  /** The words of a line that blanks, commas and semicolons divide, one of <SPECIES>, likewise. */
  const wordsOf = (l) => [...l.code.matchAll(/[^\s,;]+/g)].map((m) => ({ text: m[0], from: m.index, to: m.index + m[0].length }));

  /** A part's NAME = value: { key, value, from, to }, the columns of the value; null for one that is none. */
  function givenIn(part) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)(\s*=\s*)(.+)$/.exec(part.text);
    return m && !/^[=>]/.test(m[3]) ? { key: m[1], value: m[3], from: part.to - m[3].length, to: part.to } : null;
  }

  /* ---------------------------------------------------------------------
     The edits
     --------------------------------------------------------------------- */

  /** A line's characters from the column `from` up to `to` set to `insert`. */
  function put(r, line, from, to, insert) {
    return { line, from, to, insert, was: r.lines[line - 1].raw.slice(from, to) };
  }

  /** A whole line taken out, its end with it. */
  function cut(r, line) {
    return { ...put(r, line, 0, r.lines[line - 1].raw.length, ''), whole: true };
  }

  /** The part k of a line's parts (partsOf, wordsOf) taken out, with what divides it from the one before. */
  function cutPart(r, line, parts, k) {
    return put(r, line, k ? parts[k - 1].to : parts[0].from, parts[k].to, '');
  }

  /**
   * A setting written, NAME = value: in its place where the text has it, and
   * else on a line of its own after the last of <SETTINGS>, its = under the
   * others' where those stand in a column; in a <SETTINGS> of its own, before
   * everything else, where the text has none.
   */
  function setting(r, name, value) {
    const has = r.settings.get(name);
    if (has) return put(r, has.line, has.from, has.to, String(value));
    const given = r.of('SETTINGS');
    const head = r.lines.find((l) => l.section === 'SETTINGS' && l.header);
    if (!head) return put(r, 1, 0, 0, `<SETTINGS>\n${name} = ${value}\n\n`);
    const last = given.length ? given[given.length - 1] : head;
    const lead = given.length ? /^\s*/.exec(last.code)[0] : '';
    const before = (l) => l.code.slice(0, l.code.indexOf('='));
    const inColumn = given.length && (/\s\s$/.test(before(last))
      || given.some((l) => before(l).length === before(last).length && before(l).trim().length !== before(last).trim().length));
    const at = last.raw.length;
    return put(r, last.line, at, at, `\n${lead}${name.padEnd(inColumn ? before(last).length - lead.length - 1 : 0)} = ${value}`);
  }

  /** The setting that gives each grid its shape, which the others do not read. */
  const SHAPES = [['GRID_RATIO', 'log'], ['GRID_POWER', 'powerlaw'], ['FACES', 'faces']];

  /**
   * Several settings written, [[name, value], ...]. With another GRID the
   * shape of the one before goes out: a new setting takes its line, and what
   * is left over is cut.
   */
  function written(r, pairs) {
    const [, grid] = pairs.find(([name]) => name === 'GRID') || [];
    const idle = grid ? SHAPES.filter(([name, of]) => of !== grid && r.settings.has(name)).map(([name]) => r.settings.get(name).line) : [];
    const edits = pairs.map(([name, value]) => {
      const edit = setting(r, name, value);
      const line = r.settings.has(name) ? 0 : idle.shift();
      return line ? put(r, line, 0, r.lines[line - 1].raw.length, edit.insert.slice(1)) : edit;
    });
    return [...edits, ...idle.map((line) => cut(r, line))];
  }

  /** A fix as one edit of the whole text, { from, to, insert }; null where what it changes is not there any more. */
  function applyFix(text, fix) {
    const s = String(text);
    if (fix.renames) {
      const places = fix.renames.map(({ from, to }) => theModel().usesOf(s, from, 'species').places.map((p) => ({ ...p, to })));
      return places.every((p) => p.length) ? theEdit().renameEdit(s, places.flat()) : null;
    }
    const starts = [0];
    for (let i = s.indexOf('\n'); i >= 0; i = s.indexOf('\n', i + 1)) starts.push(i + 1);
    const edits = fix.edits.map((e) => {
      const at = starts[e.line - 1];
      if (at === undefined || s.slice(at + e.from, at + e.to) !== e.was) return null;
      // Nothing taken out: the place holds only if it is still inside the line.
      const end = e.line < starts.length ? starts[e.line] - 1 : s.length;
      if (e.whole) return at + e.to === end ? { from: e.line < starts.length || !at ? at : at - 1, to: Math.min(end + 1, s.length), insert: '' } : null;
      return at + e.to <= end ? { from: at + e.from, to: at + e.to, insert: e.insert } : null;
    });
    if (!edits.length || edits.includes(null)) return null;
    edits.sort((a, b) => a.from - b.from);
    const { from } = edits[0];
    const { to } = edits[edits.length - 1];
    let insert = '';
    let at = from;
    for (const e of edits) {
      insert += s.slice(at, e.from) + e.insert;
      at = e.to;
    }
    return { from, to, insert };
  }

  /* ---------------------------------------------------------------------
     How a name is read
     --------------------------------------------------------------------- */
  /** The number of things a button is for: Change both names, Change all 5 names. */
  const allOf = (n) => (n === 2 ? 'both' : `all ${n}`);
  const listOf = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

  /** What a formula's name counts, in the name's order, ['1 C', '3 O']; a nuclide as one, ['the nuclide Ra-226']; [] for a name that is no formula of the elements. */
  function atomsOf(name) {
    const { elementsOf, formulaMass, nuclideOf } = theModel();
    const nuclide = nuclideOf(name);
    if (nuclide) return [`the nuclide ${nuclide.join('-')}`];
    return formulaMass(name) === null ? [] : [...elementsOf(name)].map(([el, n]) => `${Number(n.toPrecision(6))} ${el}`);
  }

  /** What a line of <SPECIES> says of its species: its words and its keys, in small letters, as the compiler tells them apart. */
  function saysOf(line) {
    const parts = line.code.trim().split(/[\s,;]+/).slice(1);
    const keys = new Map(parts.map((p) => /^([A-Za-z_][A-Za-z0-9_]*)=(.+)$/.exec(p)).filter(Boolean).map((m) => [m[1].toLowerCase(), m[2]]));
    return { keys, words: new Set(parts.filter((p) => /^[A-Za-z_]+$/.test(p)).map((p) => p.toLowerCase())) };
  }

  /**
   * What the name of a species of the text is read as: '1 C, 3 O, charge -2',
   * its charge by its z= where its line has one. Of a name that is no formula
   * the charge alone, and that only where a digit before its sign may have
   * been meant for it, EDTA4-. '' for one that says no more than itself: the
   * B of A => B, Tracer, UVIO2s+2, and what carries no charge whatever its
   * name (an exchanger's, the electron, a surface's potential).
   */
  function readAs(text, name) {
    const l = read(text).of('SPECIES').find((q) => q.code.trim().split(/[\s,;]+/)[0] === name);
    if (!l) return '';
    const { keys, words } = saysOf(l);
    if (['electron', 'exchanger', 'exchange', 'potential'].some((w) => words.has(w))) return '';
    const atoms = /^[A-Z][a-z]?$/.test(name.replace(/\(g\)$/, '')) ? [] : atomsOf(name);
    const z = keys.has('z') ? Number(keys.get('z')) : theModel().chargeOf(name);
    if (!Number.isFinite(z) || !(atoms.length || keys.has('z') || /\d[+-]$/.test(name))) return '';
    return [...atoms, `${z ? `charge ${z > 0 ? '+' : ''}${z}` : 'no charge'}${keys.has('z') ? ' by its z=' : ''}`].join(', ');
  }

  /* ---------------------------------------------------------------------
     The rules: each (r, model) => [{ line, said, fixes }], line 0 for the
     text as a whole
     --------------------------------------------------------------------- */

  /*
    A CHARGE WITH ITS NUMBER BEFORE THE SIGN, as nearly everybody writes one
    by hand: Ca2+, CO32-, UO22+. The page reads the sign and what follows it,
    and the digits before it as how many atoms: two Ca with charge +1. Taken
    for one where the formula it would be is none there is: a metal's symbol
    alone and a digit (Ca2+, Fe3+), or more than eight of an atom or a group
    to each other atom, the charge of one: CO32-, SO42-, Fe(CN)63-,
    UO2(CO3)34-, the nuclide's Ra2262+, and not Zr4(OH)15+, Mo7O24- or
    H7Si4O12-. O2-, Cl2-, HO2- and I3- are ions as they stand, and a line with
    its own z= has said its charge itself. FeOH2+ and S2- are names too, a site of a
    surface's and a radical's, and are taken for a charge only in a text that
    has another written so.

    So is a mass number after a dash, Cs-137, a charge of -137, and any number
    of a name that no ion could carry, PCB-153.
  */
  const METALS = new Set(('Li Be Na Mg Al K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Cs Ba La Ce Pr '
    + 'Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Fr Ra Ac Th Pa U Np Pu Am Cm').split(' '));
  /** The species whose names are most likely that: [{ sp, to }], `to` the name with its charge as the page writes one; `mass` where the number is no charge at all. */
  function misread(r) {
    if (r.misread) return r.misread;
    const { nuclideOf, elementsOf } = theModel();
    /** Whether a name ends in ten and more of an atom or a group, `core` the same with the last digit left off, and more than eight to each other atom. */
    const crowded = (name, core) => {
      const last = /([A-Z][a-z]?|\))(\d+)$/.exec(core);
      if (!last || Number(last[2]) < 2) return false;
      const many = Number(/(\d+)[+-]$/.exec(name)[1]);
      const rest = elementsOf(last[1] === ')' ? core.replace(/\([^()]*\)\d+$/, '') : core.slice(0, last.index));
      let others = 0;
      for (const [el, n] of rest || []) if (el !== 'H' && (el !== 'O' || last[1] !== ')')) others += n;
      return many > 8 * Math.max(1, others);
    };
    const slips = [];
    for (const sp of speciesLines(r)) {
      const m = /^(.*?)(\d)([+-])$/.exec(sp.name);
      const { keys, words } = saysOf(r.lines[sp.line - 1]);
      const big = /^(.*)[+-](\d{2,})$/.exec(sp.name);
      if (big && Number(big[2]) > 20 && !keys.has('z')) {
        const nuclide = nuclideOf(big[1] + big[2]);
        slips.push({ sp, sure: true, mass: nuclide ? 'nuclide' : 'number', to: nuclide ? big[1] + big[2] : `${big[1]}_${big[2]}` });
        continue;
      }
      if (!m || !/[2-7]/.test(m[2]) || keys.has('z') || nuclideOf(sp.name)) continue;
      const [, core, n, sign] = m;
      const sure = METALS.has(core) || crowded(sp.name, core);
      const hydroxide = /^(.*)OH$/.exec(core);
      const maybe = !words.has('surface') && ((sign === '+' && hydroxide && METALS.has(hydroxide[1])) || (sign === '-' && /^(?:S|Se|Te)$/.test(core)));
      if (sure || maybe) slips.push({ sp, sure, to: `${core}${sign}${n}` });
    }
    r.misread = slips.some((s) => s.sure) ? slips : [];
    return r.misread;
  }
  function charges(r) {
    const { formulaMass, chargeOf } = theModel();
    const names = new Map(speciesLines(r).map((q) => [q.name, q.line]));
    const said = misread(r);
    const renames = said.filter((s) => !names.has(s.to)).map((s) => ({ from: s.sp.name, to: s.to }));
    const all = renames.length > 1 ? [{ word: `Change ${allOf(renames.length)} ${said.some((s) => s.mass) ? 'names' : 'charges'}`, renames }] : [];
    return said.map(({ sp, to, mass: number }, i) => {
      const mass = formulaMass(sp.name);
      const is = number ? `${sp.name} is read as carrying the charge ${chargeOf(sp.name)}. ${number === 'nuclide' ? 'The number of a nuclide goes after its element' : 'A number that is part of a name follows a letter or a _'}: ${to}.`
        : `${sp.name} is read as ${listOf(atomsOf(sp.name)) || sp.name.slice(0, -1)} with charge ${sp.name.slice(-1)}1${
        mass ? `, ${Number(mass.toPrecision(3))} g/mol` : ''}. The number of a charge goes after its sign: ${to}.`;
      return { line: sp.line, from: sp.from, to: sp.to,
        said: names.has(to) ? `${is} ${to} is a species already, on line ${names.get(to)}: one of the two is too many.` : is,
        fixes: [...(names.has(to) ? [] : [{ word: `Change to ${to} everywhere`, renames: [{ from: sp.name, to }] }]), ...(i ? [] : all)] };
    });
  }

  /*
    RELATIONS OF <EQUILIBRIUM> THAT NOTHING USES. A relation given a kf is a
    pair of fast reactions whatever else is said; the others are used at the
    start with EQUILIBRATE = 1 and all through with always. EQUILIBRATE = 0
    written out is somebody's own choice.
  */
  function notInForce(r) {
    if (r.settings.has('EQUILIBRATE')) return [];
    const idle = r.of('EQUILIBRIUM').filter((l) => /<=>|=/.test(l.code) && !/[,;\s]kf\s*=/i.test(l.code));
    if (!idle.length) return [];
    const one = idle.length === 1;
    return [{ line: idle[0].line,
      said: `${one ? 'The relation in <EQUILIBRIUM> is' : `The ${idle.length} relations in <EQUILIBRIUM> are`} written and not used: `
        + 'EQUILIBRATE is not among the settings. With 1 the water is brought to equilibrium before the run, with always it is held '
        + 'there all through it.',
      fixes: [
        { word: 'EQUILIBRATE = 1', edits: [setting(r, 'EQUILIBRATE', 1)] },
        { word: 'EQUILIBRATE = always', edits: [setting(r, 'EQUILIBRATE', 'always')] },
      ] }];
  }

  /** A place along the column as it is said, in metres. */
  const metres = (x) => String(Number(Number(x).toPrecision(4)));

  /** Whether a line gives cells by their numbers -- 5, 0-9 -- which are other cells once there are more of them. */
  function byNumber(r) {
    const { parameterLine } = theModel();
    return r.of('PARAMETERS').some((l) => /^\d+(?:-\d+)?$/.test((parameterLine(l.code) || {}).cells))
      || r.of('INITIAL').some((l) => /^\s*[^\s,;]+[\s,;]+\d+(?:-\d+)?[\s,;]/.test(l.code))
      || r.of('DATA').some((l) => /(?:^|\s)cell\s*=\s*\d+(?=\s|$)/i.test(l.code));
  }

  /*
    A LAYER'S EDGE INSIDE A CELL. A part of the column given in metres,
    0-0.35m, takes the cells whose centre is in it, and an edge between the
    sides of a cell is moved to one of them (RtmModel, edgesInside): the
    layer is a little thicker or thinner than it was written. Said once, for
    all the edges of the text, with the grid that has sides there.
  */
  function edges(r, model) {
    const inside = model.edges || [];
    if (!inside.length) return [];
    const at = inside.map((e) => e.at);
    const one = inside.length === 1;
    const [e] = inside;
    const cells = [...new Set(inside.map((x) => x.cell))];
    const said = one
      ? `${metres(e.at)} m is inside cell ${e.cell}, which goes from ${metres(model.grid.faces[e.cell])} to ${metres(model.grid.faces[e.cell + 1])} m. `
        + `A cell belongs to one layer or the other, so the edge is at ${metres(e.side)} m in the run.`
      : `${listOf(at.map(metres))} m are inside cell${cells.length > 1 ? 's' : ''} ${listOf(cells)}. A cell belongs to one layer or the other, `
        + `so these edges are at ${listOf(inside.map((x) => metres(x.side)))} m in the run.`;
    const grid = theModel().gridWithSides(model.settings, model.grid, at, byNumber(r));
    if (!grid) return [{ line: e.line, said: `${said} Thinner cells there, by CELLS or FACES, put ${one ? 'it' : 'them'} where ${one ? 'it is' : 'they are'} written.`, fixes: [] }];
    return [{ line: e.line, said, fixes: [{
      word: grid[0][0] === 'CELLS' ? `CELLS = ${grid[0][1]}` : `Move ${one ? 'a cell\u2019s side' : 'the cells\u2019 sides'} there`,
      edits: written(r, grid) }] }];
  }

  /** The buttons for settings that would do, [[name, value], ...] each: none that moves the cells where the text gives any by its number. */
  function ways(r, list) {
    const fixed = byNumber(r);
    return list.filter((set) => !fixed || !set.some(([name]) => /^(?:CELLS|GRID)/.test(name)))
      .map((set) => ({ word: set.map(([name, value]) => `${name} = ${value}`).join(', '), edits: written(r, set) }));
  }

  /** Lengths in one unit, the one the longest of them reads best in, to so many figures: "10 mm". */
  function lengths(xs, figures = 2) {
    const most = Math.max(...xs);
    const [f, unit] = most >= 1 ? [1, 'm'] : most >= 1e-3 ? [1e3, 'mm'] : most >= 1e-6 ? [1e6, '\u00b5m'] : [1e9, 'nm'];
    return xs.map((x) => `${Number((x * f).toPrecision(figures))} ${unit}`);
  }

  /*
    A GRID TOO COARSE AT AN END THAT IS HELD. What is used up inside, or has
    only begun to come in, is there in a layer along that end, and in cells
    wider than the layer too little of it crosses (RtmModel, reaches). Said of
    the species it is worst for, with what would do for all of them.
  */
  function coarse(r, model) {
    const list = model.reaches ? model.reaches() : [];
    if (!list.length) return [];
    const [e] = list;
    const round = model.shape.geometry !== 'plane';
    const end = `the ${round ? (e.side === 'left' ? 'inner' : 'outer') : e.side} ${round ? 'face' : 'end'}`;
    const [deep, wide, need] = lengths([e.depth, e.width, e.depth / 2]);
    const share = `about ${Number((100 * e.share).toPrecision(e.share < 0.1 ? 1 : 2))} % of what it should be`;
    const lines = `line${e.lines.length > 1 ? 's' : ''} ${listOf(e.lines)}`;
    const cell = `and cell ${e.cell} there is ${wide} wide`;
    const time = `${e.time >= 1e5 ? Number(e.time.toPrecision(4)).toExponential().replace('e+', 'e') : Number(e.time.toPrecision(4))} ${
      model.timeUnit ? model.timeUnit.symbol : 's'}`;
    const said = e.by === 'loss'
      ? `${e.name} reaches about ${deep} in from ${end} before ${lines} use${e.lines.length > 1 ? '' : 's'} it up, ${cell}: what comes in is ${share}.`
      : `By TEND, ${time}, diffusion ${e.out ? `has taken ${e.name} out of` : `has brought ${e.name}`} about ${deep} ${
        e.out ? `at ${end}` : `in from ${end}`}, ${cell}: what has ${e.out ? 'gone out' : 'come in'} is ${share}.`;
    const others = [...new Set(list.map((x) => x.name))].filter((name) => name !== e.name);
    return [{ line: model.speciesList[e.species].line,
      // Of a run that ends at TEND, where it goes by that.
      ...(e.by === 'time' ? { unless: 'tend' } : {}),
      ofRun: `The grid is too coarse for ${e.name} at ${end}: what ${e.by === 'loss' ? 'comes in' : e.out ? 'has gone out' : 'has come in'} is ${share}.`,
      said: `${said} Cells of ${need} there show it.${others.length ? ` The same goes for ${listOf(others.length > 4 ? [...others.slice(0, 3), `${others.length - 3} more`]
        : others)}.` : ''}`,
      fixes: ways(r, model.gridFor(list)) }];
  }

  /*
    WHAT A LINE OF <REACTIONS> GIVES AND NOTHING READS: kb where the arrow
    goes one way, k where it goes both ways, a constant that no rate and no
    other name of the line has in it. A constant is read by its own line
    only, whatever else has its name.
  */
  function unread(r) {
    const out = [];
    for (const l of r.of('REACTIONS')) {
      const parts = partsOf(l);
      const [equation, ...rest] = parts;
      const given = rest.map(givenIn);
      if (!equation || given.includes(null)) continue;
      const arrow = /<=>|=>|<=|=/.exec(equation.text);
      if (!arrow) continue;
      const both = arrow[0] === '<=>';
      const law = given.find((g) => g.key === 'r');
      const rates = law || given.some((g) => g.key === 'rb') ? ['r', ...(both ? ['rb'] : [])] : both ? ['kf', 'kb'] : ['k', 'kf'];
      const inText = (g, name) => new RegExp(`(^|[^A-Za-z0-9_.])${name}(?![A-Za-z0-9_])`).test(g.value.replace(/\[[^\]]*\]|\{[^}]*\}/g, ' '));
      given.forEach((g, k) => {
        if (g.key === 'on' || rates.includes(g.key) || given.some((h, j) => j !== k && inText(h, g.key))) return;
        const at = { line: l.line, from: rest[k].from, to: rest[k].to };
        const without = cutPart(r, l.line, parts, k + 1);
        const takeOut = { word: `Take ${rest[k].text} out`, edits: [without] };
        if ((g.key === 'kb' && !law) || g.key === 'rb') {
          const from = equation.from + arrow.index;
          const forward = law ? -1 : given.findIndex((h) => h.key === 'k');
          out.push({ ...at, said: `${g.key} is not used: ${arrow[0]} goes one way. For both ways write <=>.`,
            fixes: arrow[0] === '<=' ? [] : [{ word: `Change ${arrow[0]} to <=>${forward >= 0 ? ' and k to kf' : ''}`,
              edits: [put(r, l.line, from, from + arrow[0].length, '<=>'),
                ...(forward >= 0 ? [put(r, l.line, rest[forward].from, rest[forward].from + 1, 'kf')] : [])] }] });
          return;
        }
        if (g.key === 'k' && !law) {
          out.push({ ...at, said: 'k is not used: a reaction <=> has kf, and kb for the way back.', fixes: [takeOut] });
          return;
        }
        const rate = law ? law.value : both ? `${massAction('kf', equation.text, arrow, 0)}${given.some((h) => h.key === 'kb') ? ` - ${massAction('kb', equation.text, arrow, 1)}` : ''}`
          : massAction('k', equation.text, arrow, arrow[0] === '<=' ? 1 : 0);
        // An order written as a constant: k*[A]^order is what is meant, and can be written.
        const one = /^k\*\[([^\]]+)\]$/.exec(rate);
        const kAt = given.findIndex((h) => h.key === 'k');
        const order = !law && !both && one && kAt >= 0 && /^(?:order|n)$/i.test(g.key) && Number(g.value) > 0 && Number(g.value) !== 1
          ? `r = k*[${one[1]}]^${g.value}` : '';
        out.push({ ...at, said: `${g.key} is not used by the rate ${rate.length > 60 ? `${rate.slice(0, 57)}...` : rate}${
          order ? `. For another order write the rate: ${order}` : ''}.`,
          fixes: order ? [{ word: `Write ${order}`, edits: [put(r, l.line, equation.to, equation.to, `, ${order}`), without] }] : [takeOut] });
      });
    }
    return out;
  }

  /** The rate a line has by its constant alone, k*[A]^2*[B], of one side of its equation. */
  function massAction(k, equation, arrow, side) {
    const text = side ? equation.slice(arrow.index + arrow[0].length) : equation.slice(0, arrow.index);
    const terms = text.trim() ? text.trim().split(/\s\+\s/).map((t) => /^(\d+(?:\.\d+)?)?\s*(.*)$/.exec(t.trim())) : [];
    return [k, ...terms.map((m) => `[${m[2]}]${m[1] && Number(m[1]) !== 1 ? `^${m[1]}` : ''}`)].join('*');
  }

  /*
    WHAT IS GIVEN TWICE ON TWO LINES, the last of which counts: a setting; a
    parameter, or a species in <INITIAL>, for every cell an earlier line of it
    names. One given for all cells and then for some is what those sections
    are for, and one read between the two lines counts there.
  */
  function twice(r, model) {
    const { cellsMeant, parameterLine } = theModel();
    const out = [];
    const settings = r.of('SETTINGS').map((l) => ({ l, m: /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(l.code) })).filter((x) => x.m)
      .map(({ l, m }) => ({ l, name: m[1].toUpperCase(), value: m[2] }));
    settings.forEach((s, i) => {
      const last = settings.filter((q) => q.name === s.name).pop();
      const next = settings.findIndex((q, j) => j > i && q.name === s.name);
      if (next < 0) return;
      const same = s.value === last.value;
      out.push({ line: s.l.line, said: `${s.name} is given again on line ${last.l.line}, and the last counts: ${
        same ? `${s.value} both times, and a change here would do nothing` : `${last.value}, not ${s.value}`}.`,
      fixes: same ? [{ word: 'Take this line out', edits: [cut(r, s.l.line)] }]
        : [{ word: `Keep ${s.name} = ${last.value}`, edits: [cut(r, s.l.line)] },
          { word: `Keep ${s.name} = ${s.value}`, edits: settings.filter((q, j) => j > i && q.name === s.name).map((q) => cut(r, q.l.line)) }] });
    });
    for (const section of ['PARAMETERS', 'INITIAL']) {
      const rows = r.of(section).map((l) => {
        if (section === 'PARAMETERS') {
          const p = parameterLine(l.code);
          return p && { l, name: p.name, ...cellsMeant(p.cells || 'all', model.grid, l.line), value: p.value, fixed: false, scope: p.scope };
        }
        const m = /^\s*(\S+?)[\s,;]+(\S+)[\s,;]+(.*?)\s*$/.exec(l.code);
        const cells = m && cellsMeant(m[2], model.grid, l.line);
        if (!cells) return null;
        const says = /(?:\s+(?:matrix|fixed))*$/i.exec(m[3])[0].toLowerCase();
        return { l, name: m[1], ...cells, value: m[3], fixed: /fixed/.test(says), scope: /matrix/.test(says) ? 'matrix' : 'fracture' };
      }).filter(Boolean);
      rows.forEach((p, i) => {
        const read = (q) => new RegExp(`(^|[^A-Za-z0-9_])${p.name.replace(/[^A-Za-z0-9_]/g, '\\$&')}(?![A-Za-z0-9_])`).test(q.value);
        const j = rows.findIndex((q, k) => k > i && q.name === p.name && q.from <= p.from && q.to >= p.to
          && (q.scope === p.scope || q.scope === 'both') && (q.fixed || !p.fixed));
        if (j < 0 || rows.slice(i + 1, j + 1).some(read)) return;
        out.push({ line: p.l.line, said: `${p.name} is given again on line ${rows[j].l.line} for every cell this line names, and the last counts: this line does nothing.`,
          fixes: [{ word: 'Take this line out', edits: [cut(r, p.l.line)] }] });
      });
    }
    return out;
  }

  /** A plain number written out, or NaN: arithmetic and names are somebody's own. */
  const plain = (s) => (/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(s) ? Number(s) : NaN);
  /** A number as a person writes it, to three figures: 49.3, 0.012, 1e-4, 3e7. */
  const short = (v) => { const x = Number(v.toPrecision(3)); return x && (Math.abs(x) < 1e-3 || Math.abs(x) >= 1e6) ? x.toExponential().replace('+', '') : String(x); };

  /*
    NUMBERS THAT CANNOT BE WHAT THEY SAY, each what a common slip leaves:
    less than nothing of something, a constant below 0, a temperature in
    kelvin, a pH for the concentration of H+, a K where its logarithm goes, a
    density in g/cm3, a pressure in pascal, 2,0E-8 for 2.0E-8. What is no
    amount may be below 0 -- a temperature carried as a species, an
    alkalinity, a component's total -- and goes by its name.
  */
  const NO_AMOUNT = /^(?:T|temp.*|alk.*|charge.*|tot.*|.*_tot|E|Eh|psi.*|phi.*)$/i;
  function numbers(r) {
    const { chargeOf } = theModel();
    const out = [];
    const say = (l, from, to, said, now) => out.push({ line: l.line, from, to, said, fixes: now === undefined ? []
      : [{ word: `Change to ${now}`, edits: [put(r, l.line, from, to, now)] }] });
    // What each species is given: at the start, and at each end that takes one.
    const ends = ['left', 'right'].filter((side) => !/^(?:neumann|free|outflow|semi-infinite)$/i.test((r.settings.get(side.toUpperCase()) || {
      value: side === 'left' ? 'dirichlet' : 'neumann' }).value));
    const amounts = [];
    for (const l of r.of('SPECIES')) {
      const [first, ...words] = wordsOf(l);
      let started = false;
      for (const w of words) {
        const g = /^(left|right)=(.+)$/i.exec(w.text);
        const v = plain(g ? g[2] : w.text);
        if (Number.isNaN(v) || (g ? !ends.includes(g[1].toLowerCase()) : started)) continue;
        started = started || !g;
        amounts.push({ l, name: first.text, where: g ? g[1].toLowerCase() : 'start', v, from: g ? w.to - g[2].length : w.from, to: w.to });
      }
    }
    for (const l of r.of('INITIAL')) {
      const m = /^(\s*(\S+?)[\s,;]+\S+[\s,;]+)(\S+)/.exec(l.code);
      if (m && !Number.isNaN(plain(m[3]))) amounts.push({ l, name: m[2], where: 'start', v: plain(m[3]), from: m[1].length, to: m[0].length });
    }
    for (const a of amounts) {
      const acid = a.name === 'H+' && Math.abs(a.v) >= 1 && Math.abs(a.v) <= 14
        // An acid as strong as that has its anions beside it.
        && (a.v < 0 || (a.v > 1 && !amounts.some((b) => b.where === a.where && b.name !== 'H+' && chargeOf(b.name) !== 0 && b.v > a.v / 10)));
      const written = r.lines[a.l.line - 1].code.slice(a.from, a.to);
      if (acid) {
        const now = short(10 ** -Math.abs(a.v));
        say(a.l, a.from, a.to, `H+ takes a concentration, not ${a.v > 0 ? `a pH: pH ${written}` : `its logarithm: ${written}`} is ${now}.`, now);
      } else if (a.v < 0 && !NO_AMOUNT.test(a.name)) {
        say(a.l, a.from, a.to, `${a.name} is given ${written}${a.where === 'start' ? '' : ` at the ${a.where} end`}, below 0: there cannot be less than none of it.`);
      }
    }
    // D=2,0E-8: the comma parts it as a blank would. A line whose words commas divide throughout means them.
    for (const l of r.of('SPECIES')) {
      for (const m of l.code.matchAll(/([A-Za-z_]\w*)=(\d+),(\d+(?:[eE][-+]?\d+)?)(?=\s|$)/g)) {
        if (l.code.replace(m[0], '').includes(',')) continue;
        const now = `${m[2]}.${m[3]}`;
        say(l, m.index + m[1].length + 1, m.index + m[0].length, `${m[2]},${m[3]} is read as ${m[1]} = ${m[2]} and a start of ${m[3]}: a number is written with a point, ${now}.`, now);
      }
    }
    for (const l of r.of('REACTIONS')) {
      const parts = partsOf(l);
      const given = parts.slice(1).map(givenIn);
      if (given.some((g) => !g || g.key === 'r' || g.key === 'rb')) continue;
      for (const g of given) {
        if (/^k[fb]?$/.test(g.key) && plain(g.value) < 0) {
          say(l, g.from, g.to, `${g.key} = ${g.value} runs the reaction backwards, and what it uses up grows: the arrow says which way it goes, and ${g.key} is above 0.`, g.value.replace(/^-\s*/, ''));
        }
      }
    }
    for (const l of [...r.of('EQUILIBRIUM'), ...r.of('PHASES')]) {
      for (const p of partsOf(l)) {
        const g = givenIn(p);
        if (!g || g.key !== 'logK' || !(plain(g.value) > 0 && plain(g.value) < 1e-4)) continue;
        out.push({ line: l.line, from: p.from, to: p.to, said: `logK = ${g.value} says that K is 1. If ${g.value} is K itself, write K = ${g.value}.`,
          fixes: [{ word: `Change to K = ${g.value}`, edits: [put(r, l.line, p.from, p.from + 4, 'K')] }] });
      }
    }
    const setting1 = (name, want) => { const s = r.settings.get(name); return s && want(plain(s.value)) ? s : null; };
    const hot = kelvin(r);
    if (hot) out.push(hot);
    const heavy = setting1('MATRIX_DENSITY', (v) => v >= 0.5 && v <= 10);
    if (heavy) say(heavy, heavy.from, heavy.to, `MATRIX_DENSITY is in kg/m3: ${heavy.value} g/cm3 is ${short(1000 * Number(heavy.value))}.`, String(Number((1000 * Number(heavy.value)).toPrecision(12))));
    for (const name of ['PRESSURE', 'GAS_PRESSURE']) {
      const s = setting1(name, (v) => v > 1e4);
      if (s) say(s, s.from, s.to, `${name} is in atm: ${s.value} Pa is ${short(Number(s.value) / 101325)}.`, short(Number(s.value) / 101325));
    }
    const part = setting1('CELLS', (v) => v % 1 !== 0);
    if (part) say(part, part.from, part.to, `CELLS is a whole number: ${part.value} is taken as ${Math.round(Number(part.value))}.`, String(Math.round(Number(part.value))));
    return out;
  }

  /*
    A POWER OF TEN WITHOUT ITS ^, which is arithmetic: 5*10-3, five times ten
    less three, and the 5.10-3 of older print.
  */
  function powers(r) {
    const out = [];
    for (const l of r.lines) {
      if (l.header || !['SETTINGS', 'SPECIES', 'INITIAL', 'PARAMETERS', 'REACTIONS', 'EQUILIBRIUM', 'PHASES'].includes(l.section)) continue;
      for (const m of l.code.matchAll(/(^|[\s,;=(*/+-])((?:(\d+(?:\.\d+)?)\*|(\d)\.)10([-+])(\d{1,2}))(?![\d.eE])/g)) {
        const [, before, written, times, one, sign, n] = m;
        const from = m.index + before.length;
        const now = `${times || one}e${sign === '-' ? '-' : ''}${Number(n)}`;
        const [first, v] = times ? [`${times} times 10`, Number(times) * 10] : [`${one}.10`, Number(`${one}.1`)];
        // What the number after the sign goes on to is no part of it.
        const more = /^\s*(?:[*/^@])/.test(l.code.slice(from + written.length));
        out.push({ line: l.line, from, to: from + written.length,
          said: `${written} is read as ${first}, ${sign === '-' ? 'less' : 'plus'} ${Number(n)}${more ? '' : `, which is ${Number((sign === '-' ? v - n : v + Number(n)).toPrecision(6))}`}. A power of ten is written ${now}.`,
          fixes: [{ word: `Change to ${now}`, edits: [put(r, l.line, from, from + written.length, now)] }] });
      }
    }
    return out;
  }

  /**
   * TEMPERATURE = 298.15, which is 25 C in kelvin and is read as 298.15 C:
   * told of between 0 and 100 C in kelvin, unless the text says that the
   * water is under pressure or takes the tables made for hot water.
   */
  function kelvin(r) {
    const s = r.settings.get('TEMPERATURE');
    const v = s ? plain(s.value) : NaN;
    if (!(v >= 273 && v <= 373.15) || r.settings.has('PRESSURE') || r.settings.has('GAS_PRESSURE') || r.of('LLNL').length) return null;
    const now = String(Math.max(0, Number((v - 273.15).toFixed(2))));
    return { line: s.line, from: s.from, to: s.to, said: `TEMPERATURE is in °C: ${s.value} K is ${now}.`,
      fixes: [{ word: `Change to ${now}`, edits: [put(r, s.line, s.from, s.to, now)] }] };
  }

  /*
    SETTINGS THAT NOTHING USES, because one that goes with them is not given:
    a column's without MODE = transport, the flow's without ADVECTION, a
    grid's shape without its GRID, water at an end that is a wall, a fracture's
    walls with no rock behind them, equilibrium without relations; and a run
    with no time given. A setting written out as what it is when it is left
    out -- MODE = batch, ADVECTION = 0, RIGHT = neumann -- is somebody's
    choice, and nothing is said.
  */
  const NOTHING_MOVES = /^Transport is on but nothing moves/;
  const COLUMN = ['CELLS', 'LENGTH', 'GEOMETRY', 'INNER_RADIUS', 'GRID', 'GRID_RATIO', 'GRID_POWER', 'FACES', 'SURFACE_LAYER', 'DIFFUSION', 'DIFFUSION_GRADIENT',
    'ADVECTION', 'ADVECTION_SCHEME', 'VELOCITY', 'PECLET', 'LEFT', 'RIGHT'];
  function noEffect(r, model) {
    const out = [];
    const { settings } = model;
    const has = (name) => r.settings.has(name);
    const areGiven = (names) => `${listOf(names)} ${names.length > 1 ? 'are' : 'is'} given`;
    const say = (line, said, ...fixes) => out.push({ line, said, fixes: fixes.map(([name, value, mark]) => (
      { word: `${name} = ${value}`, edits: [setting(r, name, value)], ...(mark ? { mark } : {}) })), ...(line ? {} : { unless: 'tend' }) });
    const lineOf = (name) => r.settings.get(name).line;
    const ofEnds = (side) => r.of('SPECIES').find((l) => new RegExp(`[\\s,;]${side}=`, 'i').test(l.code));
    if (settings.MODE !== 'transport') {
      const given = has('MODE') ? [] : COLUMN.filter(has).sort((a, b) => lineOf(a) - lineOf(b));
      if (given.length) say(lineOf(given[0]), `${areGiven(given)}, but not MODE = transport: this is one well-mixed water, and has no column.`, ['MODE', 'transport']);
      else if (!has('MODE') && ofEnds('(?:left|right)')) {
        say(ofEnds('(?:left|right)').line, 'left= and right= are the water at the ends of a column, and MODE = transport is not given: this is one well-mixed water.', ['MODE', 'transport']);
      }
    } else {
      const flow = ['VELOCITY', 'PECLET'].filter((name) => has(name) && settings[name] !== 0);
      if (flow.length && !has('ADVECTION') && !has('TRAVEL_TIME')) say(lineOf(flow[0]), `${areGiven(flow)}, but ADVECTION is not on: the water stands still.`, ['ADVECTION', 1]);
      if (settings.ADVECTION && settings.VELOCITY === 0 && !has('VELOCITY') && !model.warnings.some((w) => NOTHING_MOVES.test(w))) say(lineOf('ADVECTION'), 'ADVECTION is on, but no VELOCITY is given, nor a TRAVEL_TIME: the water stands still.');
      for (const [name, grid] of SHAPES) {
        if (has(name) && settings.GRID !== grid && !(has('GRID') && settings.GRID === 'linear')) say(lineOf(name), `${name} is given, but not GRID = ${grid}: it is not used.`, ['GRID', grid]);
      }
      const wall = ['WETTED_SURFACE', 'APERTURE', 'TRANSPORT_RESISTANCE'].filter(has);
      if (wall.length && !settings.MATRIX_CELLS && !has('MATRIX_CELLS') && !r.of('SPECIES').some((l) => /[\s,;]Kdf\s*=/i.test(l.code))) {
        say(lineOf(wall[0]), `${areGiven(wall)}, and nothing touches the rock: that goes with a rock matrix, MATRIX_DEPTH and MATRIX_POROSITY, or with a species' Kdf.`);
      }
      if (!has('RIGHT') && ofEnds('right')) say(ofEnds('right').line, 'right= is given, and the right end is a wall, as it is where RIGHT is not given: nothing comes in there.', ['RIGHT', 'dirichlet']);
    }
    if (settings.EQUILIBRATE && !r.of('EQUILIBRIUM').length && !r.of('PHASES').length) {
      say(lineOf('EQUILIBRATE'), 'EQUILIBRATE is on, but there is no <EQUILIBRIUM>: the page knows no relations of its own, so nothing is brought to equilibrium.');
    }
    if (!has('TEND') && (settings.MODE === 'transport' || has('EVAPORATION') || r.of('REACTIONS').length)) {
      say(0, `TEND, how long the run goes on, is not given: it is 1 ${settings.TIME_UNIT}, unless Simulated time says otherwise.`, ['TEND', 1, '1']);
    }
    return out;
  }

  /*
    A DIFFUSIVITY OR A VELOCITY OUT OF ALL REASON in m2/s and in m/s, which
    is what the text's unit of time makes of the number: 1e-10 in a text
    written in years, 1e-5 cm2/s in one of metres and seconds. Told of where
    it shows as well -- a solute that spreads, or water that moves, less than
    a cell in the whole run, or passes the column over and over -- and with
    the unit that makes the number what a solute, a rock or a groundwater
    has, where one does. A clock that counts no time has no seconds, and a
    text that gives no TEND no run to go by.
  */
  const DAY = 86400;
  const YEAR = 365.25 * DAY;
  function outOfReason(r, model) {
    const { settings, timeUnit: { symbol, seconds }, grid } = model;
    if (settings.MODE !== 'transport' || model.clock || !r.settings.has('TEND')) return [];
    const out = [];
    const T = settings.TEND;
    // The speed of the water: that at which it goes through the whole of the column.
    const u = (Math.abs(model.shape.flow) * grid.L) / model.shape.held;
    const cell = grid.width.reduce((a, b) => Math.min(a, b));
    const inRun = `In ${short(T)} ${symbol}`;
    const own = (v, factor) => String(Number((v * factor * seconds).toPrecision(6)));
    const inSI = (v, what) => (seconds === 1 ? '' : ` is ${short(v / seconds)} ${what}/s`);
    // The units a number may be in, each with what it is in SI, that put it where such a number lies.
    const meant = (v, units, [least, most]) => units.filter(([, f]) => v * f >= least && v * f <= most && Math.abs(f * seconds - 1) > 1e-9);
    const areas = [['m²/s', 1], ['cm²/s', 1e-4], ['m²/d', 1 / DAY], ['m²/a', 1 / YEAR]];
    // One of a kind, or several: said of the first, with a button for all of them in each unit they may be in.
    const say = (found, said, units) => {
      const [one, ...others] = found;
      const rest = others.map((x) => x.name);
      const also = rest.length ? ` The same goes for ${listOf(rest.length > 3 ? [...rest.slice(0, 2), `${rest.length - 2} more`] : rest)}.` : '';
      const fixes = units.map(([unit, f]) => ({ word: rest.length ? `They are in ${unit}: change ${allOf(found.length)}` : `It is in ${unit}: change to ${own(one.v, f)}`,
        edits: found.map((x) => put(r, x.line, x.from, x.to, own(x.v, f))) }));
      // A number in days or years in a text that names no unit of time: the text may be in them altogether, its TEND too.
      const text = units.find(([unit]) => /\/[da]$/.test(unit));
      if (text && !r.settings.has('TIME_UNIT') && T <= 1e6) fixes.push({ word: `TIME_UNIT = ${text[0].endsWith('d') ? 'day' : 'year'}`, edits: [setting(r, 'TIME_UNIT', text[0].endsWith('d') ? 'day' : 'year')] });
      out.push({ line: one.line, from: one.from, to: one.to, said: `${said}${also}`, fixes });
    };
    const given = [];
    for (const l of r.of('SPECIES')) {
      const [name, ...words] = wordsOf(l);
      for (const w of words) {
        const m = /^(D|De|Dm)=(.+)$/i.exec(w.text);
        const v = m ? plain(m[2]) : NaN;
        if (v > 0) given.push({ line: l.line, name: name.text, key: m[1], rock: m[1].length > 1, v, from: w.to - m[2].length, to: w.to });
      }
    }
    // Those of one kind that one unit, or none, puts right are told of together.
    const together = (list, units, usual, tell) => {
      const by = new Map();
      for (const x of list) {
        const which = meant(x.v, units, usual);
        const id = which.map(([unit]) => unit).join();
        by.set(id, { which, found: [...(by.has(id) ? by.get(id).found : []), x] });
      }
      for (const { which, found } of by.values()) tell(found, which);
    };
    const spread = (x) => Math.sqrt(2 * x.v * T);
    const water = given.filter((x) => !x.rock);
    together(water.filter((x) => x.v / seconds < (seconds > 1 ? 1e-12 : 1e-13) && spread(x) < cell), areas.slice(0, 1), [1e-12, 3e-8], (found, units) => {
      say(found, `D = ${short(found[0].v)} m²/${symbol}${inSI(found[0].v, 'm²')}, and a solute in water has about 1e-9. ${inRun} it spreads less than a cell.`, units);
    });
    together(water.filter((x) => x.v / seconds > 1e-6 && !(u > 0 && x.v <= u * grid.L)
      && spread(x) > (meant(x.v, areas, [3e-10, 1e-8]).length ? 10 : 100) * grid.L), areas, [3e-10, 1e-8], (found, units) => {
      const { v } = found[0];
      say(found, `D = ${short(v)} m²/${symbol}${inSI(v, 'm²')}, and a solute in water has about 1e-9.${
        units.map(([unit, f]) => ` ${short(v)} ${unit} is ${short(v * f)} m²/s.`).join('')}`, units);
    });
    const rock = settings.MATRIX_CELLS > 0 ? given.filter((x) => x.rock) : [];
    const tell = (found, units) => {
      const { v, key } = found[0];
      if (units.length) say(found, `${key} = ${short(v)} m²/${symbol}${inSI(v, 'm²')}, and rock and clay have some 1e-14 to 1e-10.${seconds === 1 ? ` ${short(v)} ${units[0][0]} is ${short(v * units[0][1])} m²/s.` : ''}`, units);
    };
    together(rock.filter((x) => seconds > 1 && x.v / seconds < 1e-16), areas.slice(0, 1), [1e-16, 1e-9], tell);
    together(rock.filter((x) => x.v / seconds > 1e-6 && spread(x) > 30 * settings.MATRIX_DEPTH), [areas[1], areas[3]], [1e-14, 1e-9], tell);
    const flow = r.settings.get('VELOCITY');
    const v = flow && u > 0 ? plain(flow.value) : NaN;
    const passes = (f) => (u * f * seconds * T) / grid.L;
    const speed = { ...flow, v };
    if (seconds > 1 && Math.abs(v) / seconds < 1e-10 && u * T < cell && passes(1) >= 0.01 && passes(1) <= 1e4) {
      say([speed], `VELOCITY = ${short(v)} m/${symbol}${inSI(v, 'm')}: ${inRun.toLowerCase()} the water moves less than a cell.`, [['m/s', 1]]);
    } else if (Math.abs(v) / seconds > 1e-3 && passes(1 / seconds) > 1e5) {
      const units = meant(Math.abs(v), [['m/s', 1], ['m/d', 1 / DAY], ['m/a', 1 / YEAR]], [1e-13, 1e-3]).filter(([, f]) => passes(f) >= 0.01 && passes(f) <= 1e4);
      say([speed], `VELOCITY = ${short(v)} m/${symbol}${inSI(v, 'm')}: ${inRun.toLowerCase()} the water goes through the column ${short(passes(1 / seconds))} times.${
        units.map(([unit, f]) => ` ${short(v)} ${unit} is ${short(v * f)} m/s.`).join('')}`, units);
    }
    return out;
  }

  /*
    A NAME IN <SPECIES> THAT IS NO SPECIES': pH, pe, Eh, temperature. Each
    has a place of its own, and is a substance like any other here, one that
    nothing reads.
  */
  function notASpecies(r) {
    const names = new Set(speciesLines(r).map((q) => q.name));
    const out = [];
    for (const l of r.of('SPECIES')) {
      const [name, value] = wordsOf(l);
      const v = value ? plain(value.text) : NaN;
      if (!/^(?:pH|pe|Eh|temp(?:erature)?)$/i.test(name.text) || /^PE$/.test(name.text) || theModel().usesOf(r.text, name.text, 'species').places.length > 1) continue;
      const what = name.text.toLowerCase();
      const word = { ph: 'H+', pe: 'e-', eh: 'e-' }[what];
      const now = Number.isNaN(v) ? '' : word === 'H+' ? `H+ ${short(10 ** -v)}` : word ? `e- electron pe=${short(what === 'eh' ? v / 0.05916 : v)}` : '';
      const is = word ? `The ${name.text === 'pe' || what === 'ph' ? name.text : 'Eh'} of the water is that of its ${word}${now ? `: ${now}` : ''}.` : 'The temperature is a setting, TEMPERATURE.';
      const at = { line: l.line, from: name.from, to: name.to };
      const fixes = [];
      if (word && now && !names.has(word)) fixes.push({ word: `Change to ${now}`, edits: [put(r, l.line, name.from, value.to, now)] });
      if (!word && !Number.isNaN(v) && !r.settings.has('TEMPERATURE')) {
        fixes.push({ word: `TEMPERATURE = ${value.text}`, edits: [setting(r, 'TEMPERATURE', value.text), cut(r, l.line)] });
      }
      out.push({ ...at, said: `${name.text} is read as a substance of that name, which nothing here uses. ${is}`, fixes });
    }
    return out;
  }

  /*
    WATER THAT FLOWS IN AS THE OLD WATER, for want of a left=. A species whose
    line says nothing of the end the water comes in at comes in as it stands
    in the column at the start: right of what both waters have, and wrong of
    the old water's own ions, the sodium of a brine that another water pushes
    out. Told of only where the charges leave no doubt: the column's own water
    is neutral, the water that comes in is given for another ion and is out of
    balance by a twentieth or more, and it is neutral without one, two or
    three of those that nothing is said of -- and without no others.
  */
  const NEUTRAL = 0.02;
  function comesIn(r, model) {
    const { settings, speciesList: list } = model;
    if (settings.MODE !== 'transport' || model.inflowWaters || !model.shape.flow) return [];
    const end = model.shape.flow > 0 ? 'left' : 'right';
    if (!['dirichlet', 'robin'].includes(settings[end.toUpperCase()])) return [];
    const { chargeOf } = theModel();
    const ions = list.map((sp, s) => ({ sp, s, z: sp.z !== null && sp.z !== undefined ? sp.z : chargeOf(sp.name) }))
      .filter(({ sp, s, z }) => z && s !== model.electron && model.mobile[s] && !model.fixed[s] && Number.isFinite(sp.initial));
    const comes = ({ sp }) => (sp[end] == null ? sp.initial : sp[end]);
    // How far the charges are from adding up, as a part of them all; null where there are none.
    const off = (of, amount) => {
      let sum = 0;
      let all = 0;
      for (const x of of) { sum += x.z * amount(x); all += Math.abs(x.z) * amount(x); }
      return all > 0 ? sum / all : null;
    };
    const now = off(ions, comes);
    const start = off(ions, ({ sp }) => sp.initial);
    if (now === null || Math.abs(now) < 0.05 || start === null || Math.abs(start) > NEUTRAL) return [];
    if (!ions.some(({ sp }) => sp[end] != null && sp[end] > 0)) return [];
    const silent = ions.filter(({ sp }) => sp[end] == null && sp.initial > 0);
    if (!silent.length || silent.length > 12) return [];
    let found = [];
    const pick = (from, chosen, n) => {
      if (chosen.length === n) {
        const left = off(ions.filter((x) => !chosen.includes(x)), comes);
        if (left !== null && Math.abs(left) <= NEUTRAL) found.push(chosen);
        return;
      }
      for (let i = from; i < silent.length; i++) pick(i + 1, [...chosen, silent[i]], n);
    };
    for (let n = 1; n <= 3 && !found.length; n++) pick(0, [], n);
    if (found.length !== 1) return [];
    const lines = new Map(speciesLines(r).map((q) => [q.name, q]));
    [found] = found;
    const at = found.map(({ sp }) => lines.get(sp.name));
    if (at.includes(undefined)) return [];
    const names = found.map(({ sp }) => sp.name);
    const many = names.length > 1;
    const as = found.map(({ sp }) => short(sp.initial));
    const ending = (line) => r.lines[line - 1].code.trimEnd().length;
    return [{ line: at[0].line, from: at[0].from, to: at[0].to,
      said: `${listOf(names)} ${many ? 'have' : 'has'} no ${end}=, and so ${many ? 'come' : 'comes'} in with the water as ${many ? 'they are' : 'it is'} in the column at the `
        + `start, ${listOf(as)}. The water that comes in is then out of charge balance by ${Number((100 * Math.abs(now)).toPrecision(2))} %; without ${listOf(names)} it is in balance.`,
      fixes: [{ word: many ? `${end}=0 for ${listOf(names)}` : `${names[0]} ${end}=0`,
        edits: at.map(({ line }) => put(r, line, ending(line), ending(line), ` ${end}=0`)) }] }];
  }

  /*
    WHAT THE COMPILER WARNS OF ITSELF (model.warnings), each on the line it
    names, or that of the first setting it speaks of; with the settings that
    would put it right, where it has some (model.fixes, `set`), or a setting it
    advises, NAME = value, with a button that writes it; and, where a species a
    line uses up is never there and one of nearly its name is (model.fixes,
    `meant`), that name put in its place in the line's equation. A line that
    does not balance because the charge in a name of its own is misread is left
    out: the name is what is wrong with it. So is a column where nothing moves
    whose flow is not on, which noEffect tells of.
  */
  function warned(r, model) {
    return (model.warnings || []).map((w) => {
      const m = /^Line (\d+): ([\s\S]*)$/.exec(w);
      const does = (model.fixes || []).find((f) => f.said === w);
      const named = m ? null : [...(w.match(/\b[A-Z][A-Z_]{2,}\b/g) || []), ...(does ? ['CELLS', 'FACES'] : [])].find((name) => r.settings.has(name));
      const line = m && Number(m[1]) <= r.lines.length ? Number(m[1]) : named ? r.settings.get(named).line : 0;
      if (does) return { line, said: w, fixes: ways(r, does.set), ofRun: does.ofRun, old: true };
      const said = m ? m[2] : w;
      const fix = (model.fixes || []).find((f) => f.line === line && said.startsWith(`${f.name} is used up`));
      const fixes = fix ? fix.meant.map((to) => ({ word: `Change to ${to}`, edits: inEquation(r, line, fix.name, to) })) : [];
      const advice = /\b(MATRIX_CELLS|EQUILIBRATE|ADVECTION) = (\w+) (?:would|holds|for)\b/.exec(w);
      if (advice) fixes.push({ word: `${advice[1]} = ${advice[2]}`, edits: [setting(r, advice[1], advice[2])] });
      return { line, said, fixes: fixes.filter((f) => f.edits.length), old: true };
    }).filter((p) => !(/^the (?:charges|elements) do not balance/.test(p.said)
      && misread(r).some(({ sp }) => inEquation(r, p.line, sp.name, sp.name).length)))
      .filter((p) => !(NOTHING_MOVES.test(p.said) && !r.settings.has('ADVECTION') && r.settings.has('VELOCITY')));
  }

  /** A name changed at each place it stands as a term of a line's equation, a coefficient before it or not: 2Bx, 0.5 Bx. */
  function inEquation(r, line, from, to) {
    const { code } = r.lines[line - 1];
    // The equation: the line up to its first comma outside brackets.
    let depth = 0;
    let end = 0;
    for (; end < code.length; end += 1) {
      const ch = code[end];
      if ('([{'.includes(ch)) depth += 1;
      else if (')]}'.includes(ch)) depth -= 1;
      else if (ch === ',' && depth === 0) break;
    }
    const edits = [];
    for (const m of code.slice(0, end).matchAll(/\S+/g)) {
      const at = /^((?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)?(.*)$/.exec(m[0]);
      if (at[2] !== from) continue;
      const k = m.index + (at[1] || '').length;
      edits.push(put(r, line, k, k + from.length, to));
    }
    return edits;
  }

  const RULES = [warned, charges, notInForce, edges, coarse, unread, twice, numbers, powers, noEffect, outOfReason, notASpecies, comesIn];

  /** What there is to say of a text that compiled, in the order of the text; a rule that fails says nothing. */
  function check(text, model) {
    const r = read(text);
    const out = [];
    for (const rule of RULES) {
      try { out.push(...rule(r, model)); } catch (e) { check.failed.push([rule.name, e]); }
    }
    // What is quoted of a line is as it is read, its exponents without the noughts that keep the columns.
    const { shown } = notation();
    return out.map((p) => ({ ...p, said: shown(p.said), fixes: p.fixes.map((fix) => ({ ...fix, word: shown(fix.word) })) })).sort((a, b) => a.line - b.line);
  }
  // What went wrong in a rule, for the tests: a rule that fails must not keep a model from being run.
  check.failed = [];

  return { check, applyFix, read, readAs, partsOf, wordsOf, givenIn, setting, put, cut, cutPart, kelvin };
}));

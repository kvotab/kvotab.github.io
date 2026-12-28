/* ==========================================================================
   RTM.HTML: EVERYTHING WRONG WITH A TEXT AT ONCE, THE RULES

   The compiler stops at the first thing it cannot read, and says what it
   was looking for. Here the text is first put in order -- its sections'
   headings, and what somebody writes the same way on every line, a decimal
   comma, // for a comment -- each said once. Then the line the compiler
   stopped at is set aside and the rest compiled again, and so on, until the
   text compiles or there is no more time: every fault that is one of its
   own, none that only follows from another. A line whose fault has a fix is
   read on as the fix would have it: a second thing may be wrong with it.

     findAll(text, compile, opts)   { faults: [{ line, said, fixes }], whole }:
                                    the faults in the order of the text, one
                                    of no line (0) last; whole is false where
                                    there may be more
     better(fault, r)               what the compiler said of a line, said
                                    of what was written there: { said, fixes }

   A line set aside takes with it what it declared, so something stands in
   its place while the rest is read: a species at nought, a parameter of 1.

   A fix is RtmChecks', which this file is read after. One is this file's
   own: { word, open: 'phreeqc' }, for a text that is an input of PHREEQC's.

   rtm/tests/test-checks.js runs these in Node. One global, RtmProblems.
   ========================================================================== */
(function (root, factory) {
  const api = factory(() => root.RtmChecks || require('./rtm-checks.js'), () => root.RtmModel || require('./rtm-model.js'),
    () => root.RtmNotation || require('./rtm-notation.js'));
  root.RtmProblems = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function (checks, model, notation) {
  'use strict';

  /** How many faults are listed, and for how long, in milliseconds, they are looked for after the first. */
  const MOST = 25;
  const LONG = 600;

  const saidOf = (e) => String((e && e.message) || e).replace(/^Line \d+: /, '');
  const listOf = (xs, and = 'and') => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${and} ${xs[xs.length - 1]}`);
  /** A button for several, its "all #" with their number: Change both names, Change all 5 names. */
  const forAll = (word, n) => word.replace('all #', n === 2 ? 'both' : `all ${n}`);

  /** What stands in a faulty line's place while the rest is read, so that what names what it gave finds it. */
  function standIn(section, code) {
    const name = code.trim().split(/[\s,;]+/)[0] || '';
    if (section === 'SPECIES') return name && !name.includes('=') ? `${name} 0` : '';
    if (section === 'PARAMETERS') return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? `${name} all 1` : '';
    return '';
  }

  /** Edits of one line from its left to its right; of two in the same place the later. */
  function inTurn(edits) {
    const out = [];
    for (const e of [...edits].sort((a, b) => b.from - a.from || b.to - a.to)) if (!out.length || e.to <= out[0].from) out.unshift(e);
    return out;
  }
  /** A line with edits made in it. */
  const edited = (raw, edits) => inTurn(edits).reduceRight((s, e) => s.slice(0, e.from) + e.insert + s.slice(e.to), raw);

  /**
   * An edit of a line that is read with its habits mended (`l.mends`), made
   * one of the line as it is written. One that begins or ends in the middle
   * of what was mended takes the rest of that with it.
   */
  function asWritten(e, l) {
    if (!l.mends) return e;
    const at = (n, end) => {
      let shift = 0;
      for (const m of l.mends) {
        const start = m.from + shift;
        if (n <= start) break;
        if (n < start + m.insert.length) return end ? [m.to, m.insert.slice(n - start)] : [m.from, m.insert.slice(0, n - start)];
        shift += m.insert.length - (m.to - m.from);
      }
      return [n - shift, ''];
    };
    const [from, before] = at(e.from, false);
    const [to, after] = at(e.to, true);
    return { ...e, from, to, insert: before + (e.insert || '') + after, was: l.raw.slice(from, to) };
  }

  /**
   * Edits of a line as it is read put into it, and into `l.mends`, so that
   * the columns of what comes after are still told in the line as it is
   * written; false where the two will not go together.
   */
  function goesOn(l, line, edits) {
    const more = edits.map((e) => asWritten(e, l));
    const mends = inTurn([...(l.mends || []).filter((m) => !more.some((e) => m.from < e.to && m.to > e.from)), ...more].map(({ from, to, insert }) => ({ from, to, insert })));
    const now = edited(line.raw, edits);
    if (edited(l.raw, mends) !== now) return false;
    l.mends = mends;
    l.now = now;
    readAs(line, now);
    return true;
  }

  /** A line of the text (RtmChecks.read) that is read as `now`, what print writes in it as it is meant (RtmNotation.evened). */
  function readAs(line, now) {
    const comment = /(^|\s)#/.exec(now);
    line.raw = now;
    line.code = notation().evened(comment ? now.slice(0, comment.index + comment[1].length) : now, line.section);
  }

  /**
   * Every fault of a text, by `compile`, which throws an error with a `line`.
   * `first` is what it threw already, where the caller has tried.
   */
  function findAll(text, compile, { first = null, most = MOST, ms = LONG, now = () => Date.now() } = {}) {
    const start = now();
    const { r, lines, faults: found, other } = shapeOf(text);
    if (other) return { faults: found, whole: true };
    found.push(...habitsOf(r, lines));
    const written = (e) => asWritten(e, lines[e.line - 1]);
    // What is compiled: each line as it is taken to be, its heading above it, and at the end the species that no line lists, and the parameters.
    const added = [];
    const given = [];
    const whatNow = () => [...lines.map((l) => (l.above ? `${l.above}\n${l.now}` : l.now)), ...(added.length ? ['<SPECIES>', ...added] : []),
      ...(given.length ? ['<PARAMETERS>', ...given] : [])].join('\n');
    const lineOf = (n) => {
      let at = 0;
      const k = lines.findIndex((l) => { at += l.above ? 2 : 1; return n <= at; });
      return Number.isInteger(n) && n >= 1 && k >= 0 ? k + 1 : 0;
    };
    const tries = new Map();
    let whole = true;
    let e = found.length ? null : first;
    for (;;) {
      if (!e) {
        try { compile(whatNow()); } catch (x) { e = x; }
        if (!e) break;
      }
      const line = lineOf(e.line);
      const l = line ? lines[line - 1] : null;
      const before = tries.get(line) || 0;
      // What stood in for a line is refused itself: that is no fault of the reader's, and in the end the line is left empty.
      // Refused as its fix would have it, a line has another; the same again is the fix's fault.
      const fault = { line, said: saidOf(e), fixes: [], about: e.about || {} };
      let told = before && !(l && l.right && before < 4) ? null : { ...fault, ...better(fault, r) };
      if (before && told && found.some((f) => f.line === line && f.said === told.said)) told = null;
      const fixed = told && l && asFixed(told, r.lines[line - 1], l);
      if (told) {
        const at = l && told.from !== undefined ? asWritten({ from: told.from, to: told.to }, l) : told;
        // What stands on the lines after it is put right once it stands on this one.
        found.push({ ...told, from: at.from, to: at.to, fixes: l && l.joined ? [] : told.fixes.map((fix) => (fix.edits ? { ...fix, edits: fix.edits.map(written) } : fix)) });
      }
      if (told && told.adds && !told.adds.every((a) => added.includes(a))) added.push(...told.adds.filter((a) => !added.includes(a)));
      else {
        // Without a line there is no reading on past it, unless there is nothing else in the text.
        if (!l || (before && l.now === '')) { whole = whole && !!(l || r.lines.every((q) => !q.raw.trim())); break; }
        // What the text as a whole comes to, and no fault of this line's: nothing is left to look for.
        if (fault.about.on) break;
        const { section, code } = r.lines[line - 1];
        const seen = l.right ? 0 : before;
        l.right = !!fixed && goesOn(l, r.lines[line - 1], told.fixes[0].edits);
        if (!l.right) l.now = (fixed !== '' && seen < 2 && standIn(section, code)) || '';
        tries.set(line, before + 1);
        if (told && told.gives) given.push(told.gives);
        // The numbers under a line that names their columns go with it.
        if (section === 'DATA' && !l.now && (fault.about.columns || !/^\s*[-+.\d]/.test(code))) {
          for (let k = line; k < lines.length && r.lines[k].section === 'DATA' && /^\s*(?:[-+.\d]|$)/.test(r.lines[k].code); k += 1) lines[k].now = '';
        }
      }
      e = null;
      if (found.length >= most || now() - start > ms) { whole = false; break; }
    }
    return { faults: inOrder(found, r, written), whole };
  }

  /** A line as the first fix of its fault would have it, '' for one it takes out; null where the fix does more than that, or the line was put in order otherwise. */
  function asFixed(f, l, { now }) {
    const edits = (f.fixes[0] || {}).edits || [];
    if (!edits.length || now !== l.raw || edits.some((e) => e.line !== f.line || e.insert.includes('\n'))) return null;
    return edits[0].whole ? '' : edited(l.raw, edits);
  }

  /**
   * The faults as they are handed over, in the order of the text. What
   * several of them have the same way out of has one button for all, on the
   * first of them: `all` is what it says (forAll); so have the
   * species that a text uses and does not list, `adds` their lines.
   */
  function inOrder(found, r, written) {
    const order = [...found].sort((a, b) => (a.line || Infinity) - (b.line || Infinity));
    const same = new Map();
    for (const f of order) for (const fix of f.fixes) if (fix.all) same.set(fix.all, [...(same.get(fix.all) || []), [f, fix]]);
    for (const [word, of] of same) {
      const [[f, one]] = of;
      if (of.length > 1) f.fixes = f.fixes.flatMap((fix) => (fix === one ? [fix, { word: forAll(word, of.length), edits: of.flatMap(([, x]) => x.edits) }] : [fix]));
    }
    const missing = order.filter((f) => f.adds && f.line);
    if (missing.length > 1) {
      missing[0].fixes = [...missing[0].fixes, { word: forAll('Add all # to <SPECIES>', missing.length), edits: [written(speciesAdded(r, missing.flatMap((f) => f.adds)))] }];
    }
    const { shown } = notation();
    return order.map(({ about, adds, gives, ...f }) => ({ ...f, said: shown(f.said), fixes: f.fixes.map(({ all, ...fix }) => ({ ...fix, word: shown(fix.word) })) }));
  }

  /** Lines put after the last of <SPECIES>, or under a heading of their own where there is none. */
  function speciesAdded(r, lines) {
    const listed = r.lines.filter((l) => l.section === 'SPECIES' && (l.header || l.code.trim()));
    const last = listed[listed.length - 1];
    if (last) return checks().put(r, last.line, last.raw.length, last.raw.length, `\n${lines.join('\n')}`);
    const next = r.lines.find((l) => l.header && l.section !== 'SETTINGS') || r.lines.find((l) => l.code.trim() && l.section !== 'SETTINGS') || r.lines[r.lines.length - 1];
    return checks().put(r, next.line, 0, 0, `<SPECIES>\n${lines.join('\n')}\n\n`);
  }

  /* ---------------------------------------------------------------------
     Names that are nearly right
     --------------------------------------------------------------------- */
  /** A name without what does not count as a difference: its capitals, _ and -. */
  const bare = (s) => String(s).toLowerCase().replace(/[_\s-]/g, '');

  /** How many letters apart two names are: one put in, left out or changed, or two that have changed places. */
  function apart(a, b) {
    const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
    for (let i = 1; i <= a.length; i += 1) {
      const row = [i];
      for (let j = 1; j <= b.length; j += 1) {
        row[j] = Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], rows[i - 2][j - 2] + 1);
      }
      rows.push(row);
    }
    return rows[a.length][b.length];
  }

  /**
   * The one of `names` that `word`, which is none of them, is most likely
   * meant to be, or ''. One letter off in a short name, two in a longer, none in one of two letters;
   * a name with other digits is another name, A2 for A1; and nothing where
   * two are as near.
   */
  function nearest(word, names) {
    if (names.includes(word)) return '';
    const w = bare(word);
    const digits = (s) => s.replace(/\D/g, '');
    const same = names.filter((n) => bare(n) === w);
    if (same.length) return same.length === 1 ? same[0] : '';
    const far = w.length < 3 ? 0 : w.length < 5 ? 1 : 2;
    let best = far + 1;
    let found = [];
    for (const n of names) {
      if (bare(n).length < 3 || digits(n) !== digits(word)) continue;
      const d = apart(w, bare(n));
      if (d < best) { best = d; found = [n]; } else if (d === best && d <= far) found.push(n);
    }
    if (best <= far) return found.length === 1 ? found[0] : '';
    // The beginning of one: EQUIL.
    const longer = w.length > 3 ? names.filter((n) => bare(n).startsWith(w)) : [];
    return longer.length === 1 ? longer[0] : '';
  }

  /**
   * The same among species. Never one ion for another: of two formulas only
   * what differs in its capitals, or in a charge that was left out or
   * written the wrong way round, HCO3 for HCO3-, CO32- for CO3-2.
   */
  function nearestSpecies(word, names) {
    const { formulaMass, chargeOf, nuclideOf } = model();
    const core = (s) => s.replace(/[+-]\d*$/, '');
    const formula = (s) => formulaMass(s) !== null && !/^[A-Z][a-z]?$/.test(s);
    const alike = names.filter((n) => n.toLowerCase() === word.toLowerCase());
    if (alike.length === 1) return alike[0];
    const turned = (n) => `${core(n)}${Math.abs(chargeOf(n))}${chargeOf(n) > 0 ? '+' : '-'}`;
    const charged = names.filter((n) => chargeOf(n) && (/[+-]/.test(word) ? word === turned(n) : word === core(n)));
    if (charged.length) return charged.length === 1 ? charged[0] : '';
    if (nuclideOf(word) || formula(word)) return '';
    return nearest(word, names.filter((n) => !formula(n) && !nuclideOf(n) && (chargeOf(n) === chargeOf(word) || !/[+-]/.test(word))));
  }

  /* ---------------------------------------------------------------------
     The words of other programs, and those that come to mind first
     --------------------------------------------------------------------- */
  /** A table of { here: 'there there' } turned round: from the word there, bare, to the one here. */
  const wordsOfOthers = (table) => new Map(Object.entries(table).flatMap(([here, there]) => there.split(' ').map((w) => [bare(w), here])));

  const SECTION_WORDS = wordsOfOthers({ SETTINGS: 'SETUP OPTIONS CONFIG CONTROL RUNTIME DISCRETIZATION BOUNDARY_CONDITIONS',
    SPECIES: 'SUBSTANCES COMPONENTS CONCENTRATIONS PRIMARY_SPECIES COMPOUNDS CHEMICALS', REACTIONS: 'EQUATIONS RATES KINETICS KINETIC',
    INITIAL: 'INITIAL_CONDITIONS INITIAL_CONDITION START', PARAMETERS: 'CONSTANTS VARIABLES PARAMS', EQUILIBRIUM: 'EQUILIBRIA RELATIONS SPECIATION',
    PHASES: 'MINERALS SOLIDS', OUTPUT: 'PRINT RESULTS', DATA: 'MEASUREMENTS MEASURED OBSERVATIONS OBSERVED', INFLOW: 'INLET' });

  const SETTING_WORDS = wordsOfOthers({ TEND: 'TMAX T_MAX TFINAL T_FINAL TIME DURATION END_TIME TSTOP T_STOP SIMULATION_TIME STOP_TIME TOTAL_TIME',
    MAX_STEP: 'DT TIMESTEP TIME_STEP DTMAX DT_MAX STEP_SIZE STEP', CELLS: 'NX NCELLS N_CELLS NUMBER_OF_CELLS NODES N_NODES NZ GRID_CELLS NCELL N',
    LENGTH: 'L COLUMN_LENGTH LX DOMAIN_LENGTH', VELOCITY: 'V U Q DARCY_VELOCITY DARCY_FLUX FLUX SPEED FLOW_RATE FLOW_VELOCITY',
    POROSITY: 'PHI EPS EPSILON THETA', TEMPERATURE: 'TEMP TEMP_C T_C', LEFT: 'INLET LEFT_BOUNDARY BOUNDARY_LEFT BC_LEFT LEFT_BC',
    RIGHT: 'OUTLET RIGHT_BOUNDARY BOUNDARY_RIGHT BC_RIGHT RIGHT_BC', ACTIVITY: 'ACTIVITY_MODEL ACTIVITY_COEFFICIENTS',
    CONC_UNIT: 'CONCENTRATION_UNIT CONCENTRATION_UNITS CONCUNIT', ADVECTION: 'FLOW ADVECT CONVECTION', DIFFUSION: 'DIFFUSE',
    METHOD: 'SOLVER INTEGRATOR ODE_SOLVER SOLVER_METHOD ODE_METHOD ALGORITHM', RTOL: 'RELTOL REL_TOL TOLERANCE TOL EPSR RELATIVE_TOLERANCE', ATOL: 'ABSTOL ABS_TOL EPSA ABSOLUTE_TOLERANCE' });

  const END_WORDS = { dirichlet: 'constant fixed first first-type held concentration constant-concentration value', robin: 'flux third third-type inflow',
    neumann: 'closed no-flux noflux zero-flux wall impermeable second second-type sealed', free: 'open outlet zero-gradient drainage' };
  const VALUE_WORDS = {
    MODE: wordsOfOthers({ transport: 'column 1d advection flow pfr', batch: 'beaker stirred cstr box 0d tank well-mixed' }),
    LEFT: wordsOfOthers(END_WORDS),
    RIGHT: wordsOfOthers({ ...END_WORDS, 'semi-infinite': 'infinite' }),
    GRID: wordsOfOthers({ linear: 'uniform equal even constant regular', log: 'logarithmic geometric exponential', powerlaw: 'power' }),
    ACTIVITY: wordsOfOthers({ none: 'off no 0 false ideal unity', 'debye-huckel': 'dh debye huckel debyehueckel wateq truesdell-jones extended' }),
    ADVECTION_SCHEME: wordsOfOthers({ limited: 'tvd vanalbada second-order' }),
    METHOD: wordsOfOthers({ ndf: 'ode15s gear stiff', bdf: 'cvode lsoda lsode vode ode15i ida dassl', auto: 'automatic default', ros23: 'ode23s rosenbrock rosenbrock2-3',
      dp45: 'rk45 ode45 dopri dopri5 rkf45 dormand-prince dormand–prince dormand-prince4-5 dormand–prince4-5 runge-kutta explicit', 'fbdf-gmres': 'fbdfbygmres gmres krylov',
      radauiia5: 'radau radau5 radauiia', rodas5p: 'rodas rodas5', kencarp4: 'esdirk', trbdf2: 'ode23tb', tsit5: 'tsitouras', defaultodealgorithm: 'julia' }),
  };

  /** Of a species: the keys and the words of its line; '' for what is written as nothing but the number, or not at all. */
  const PROPERTY_WORDS = wordsOfOthers({ D: 'diff diffusion diffusivity diffusion_coefficient d0 dw dpore dp', R: 'retardation retardation_factor rf',
    left: 'inlet in cin bc_left', right: 'outlet out cout bc_right', z: 'charge valence', a: 'ion_size size', De: 'deff', Kd: 'kads',
    '': 'conc c init initial start amount value concentration' });
  const FLAG_WORDS = wordsOfOthers({ fixed: 'const constant hold held boundary buffered fix frozen', mineral: 'solid min precipitate',
    immobile: 'sorbed adsorbed stationary static', gas: 'gaseous vapour vapor', '': 'aqueous aq dissolved mobile solute' });

  const CONSTANT_WORDS = wordsOfOthers({ logK: 'log lgK logKsp logKeq logKa logK0 logbeta lg', K: 'Keq Ksp Ka Kc beta', dH: 'deltaH enthalpy H dHr',
    analytic: 'analytical_expression analytical analytic_expression ae' });

  /* ---------------------------------------------------------------------
     The sections a text is in, put right before its lines are read
     --------------------------------------------------------------------- */
  const PHREEQC_WORDS = new RegExp('^(?:SOLUTION(?:_SPREAD|_RAW|_SPECIES|_MASTER_SPECIES|_MODIFY|_MIX)?|EQUILIBRIUM_PHASES|KINETICS|RATES'
    + '|EXCHANGE(?:_SPECIES|_MASTER_SPECIES)?|SURFACE(?:_SPECIES|_MASTER_SPECIES)?|GAS_PHASE|SELECTED_OUTPUT|USER_(?:PUNCH|PRINT|GRAPH)'
    + '|INVERSE_MODELING|REACTION(?:_TEMPERATURE|_PRESSURE)?|TITLE|DATABASE|KNOBS|TRANSPORT|ADVECTION|PHASES|SOLID_SOLUTIONS|PITZER|SIT'
    + '|PRINT|MIX|USE|SAVE|END)(?:\\s+[^=<]*)?$', 'i');
  /** Those of them that are no word of the page's own. */
  const PHREEQC_ONLY = /^(?:SOLUTION|EQUILIBRIUM_PHASES|KINETICS|RATES|EXCHANGE|SURFACE|GAS_PHASE|SELECTED_OUTPUT|USER_|INVERSE_|REACTION_|KNOBS)/i;

  /** A comment as other languages begin one: at the start of a line, and after something on it. */
  const COMMENT = /^(\s*)(\/\/|\/\*|%|!|;|'|REM(?=\s)|--(?=\s))/;
  const COMMENT_AFTER = /\s(\/\/|\/\*|!)/;

  /** Whether a line has an equation on it, by any arrow somebody might write. */
  const arrowIn = (code) => /<=>|=>|<=/.test(code) || notation().marksOf(code).some((m) => m.kind === 'arrow');

  /** The section a line would stand in by the look of it, or ''; EQUATION is one that may be a reaction or a relation. */
  function lookOf(code, species) {
    const { SETTINGS, isName, CELLS_WORD } = model();
    const s = code.trim();
    if (arrowIn(s)) {
      const oneWay = !/<=>/.test(edited(s, notation().marksOf(s).filter((m) => m.kind === 'arrow')));
      const has = (names) => new RegExp(`[,;\\s](?:${names})\\s*=`).test(s);
      if (!has('k|r|rb|kb') && (has('[Ll][Oo]?[Gg][_ ]*[Kk]|pK\\w*|analytic') || (has('K') && !oneWay))) return 'EQUILIBRIUM';
      // K on a reaction that goes one way, and k on one of both, are slips of their own.
      return has('r|rb|kf|kb') || (oneWay && has('k')) ? 'REACTIONS' : 'EQUATION';
    }
    const words = s.split(/[\s,;]+/);
    // What the line above it goes on with.
    if (CARRIED.test(words[0].replace(/^-/, ''))) return '';
    if (new RegExp(`^${CELLS_WORD}$`, 'i').test(words[1] || '') && !/^\d+$/.test(words[1]) && words.length > 2) return species.has(words[0]) ? 'INITIAL' : 'PARAMETERS';
    // A setting, its = left out or not.
    const given = /^([A-Za-z_][A-Za-z0-9_]*)(\s*[:=]\s*|\s+)\S/.exec(s);
    if (given && SETTINGS[given[1].toUpperCase()] && !species.has(given[1])) return 'SETTINGS';
    if (given && given[2].trim()) return '';
    const says = words.slice(1).some((w) => /^(?:(?:D|left|right|R)=|(?:fixed|mineral|immobile|gas|surface|exchange|exchanger|electron)$)/.test(w));
    return isName(notation().nameOf(words[0])) && (says || /^[-+]?(?:\d|\.\d)/.test(words[1] || '')) ? 'SPECIES' : '';
  }

  /** What the lines of a section look like; one that is not here takes anything but an equation. */
  const FITS = { SETTINGS: ['SETTINGS'], SPECIES: ['SPECIES'], REACTIONS: ['REACTIONS', 'EQUATION'], EQUILIBRIUM: ['EQUILIBRIUM', 'EQUATION'], PHASES: ['EQUILIBRIUM', 'EQUATION'],
    INITIAL: ['INITIAL', 'PARAMETERS', 'SPECIES'], PARAMETERS: ['PARAMETERS', 'INITIAL', 'SPECIES'] };
  const WHAT = { SETTINGS: 'a setting', SPECIES: 'a species', REACTIONS: 'a reaction', EQUILIBRIUM: 'a relation with its log K', PARAMETERS: 'a parameter',
    INITIAL: 'what some of the cells start with' };

  /**
   * A text's sections as they are meant: { r, lines, faults, other }. r is
   * the text as RtmChecks reads it, each line in the section it belongs to;
   * lines is what is compiled of it, { raw, now, above }, `above` a heading
   * that has to be put there; other says that it is no model text at all.
   */
  function shapeOf(text) {
    const { textLines, namesOf } = model();
    const all = textLines(text);
    const s = { all, raw: { lines: all }, faults: [], lines: all.map((l) => ({ raw: l.raw, now: l.raw, above: '' })), species: namesOf(text).species };
    s.say = (l, said, fixes, from = l.code.length - l.code.trimStart().length, to = l.code.trimEnd().length) => s.faults.push({ line: l.line, said, fixes, from, to });
    // What a line is compiled as, and read as from here on.
    s.as = (l, now, code = now) => { s.lines[l.line - 1].now = now; l.code = code; };
    const first = all.find((l) => l.code.trim());
    const heading = all.find((l) => l.header);
    const theirs = (l) => PHREEQC_WORDS.test(l.code.trim());
    if (first && theirs(first) && all.some((l) => (!heading || l.line < heading.line) && theirs(l) && PHREEQC_ONLY.test(l.code.trim()))) {
      s.say(first, 'This is an input of PHREEQC’s and no model text. From PHREEQC… reads it, and writes the model of its water.',
        [{ word: 'Open it in From PHREEQC…', open: 'phreeqc' }]);
      return { other: true, faults: s.faults };
    }
    commentsOf(s);
    headingsOf(s);
    placesOf(s);
    return { r: checks().read(text, all), lines: s.lines, faults: s.faults };
  }

  /** Comments begun as another language begins them: said once, and read as comments. */
  function commentsOf(s) {
    const put = (l, from, to, insert) => checks().put(s.raw, l.line, from, to, insert);
    const found = [];
    let within = false;      // between a /* and its */
    for (const l of s.all) {
      const { code } = l;
      const m = within || l.header ? null : COMMENT.exec(code);
      const after = within || l.header || m ? null : COMMENT_AFTER.exec(code);
      // Two dashes may be values not measured, and an empty first cell begins with its ;.
      if (l.header || (m && /^(?:--|;)$/.test(m[2]) && ['DATA', 'TABLE', 'INFLOW'].includes(l.section))) continue;
      if (within) {
        const end = code.indexOf('*/');
        if (code.trim()) found[found.length - 1].edits.push(put(l, 0, 0, '# '), ...(end >= 0 ? [put(l, end, end + 2, '')] : []));
        within = end < 0;
        s.as(l, '');
      } else if (m || after) {
        const mark = m ? m[2] : after[1];
        const from = m ? m[1].length : after.index + 1;
        const end = mark === '/*' ? code.indexOf('*/', from) : -1;
        found.push({ line: l.line, mark, from, to: code.trimEnd().length, edits: [put(l, from, from + mark.length, '#'), ...(end >= 0 ? [put(l, end, end + 2, '')] : [])] });
        within = mark === '/*' && end < 0;
        s.as(l, m ? '' : code.slice(0, from));
      } else if (code === l.raw && /[^\s#]#/.test(code)) {
        const from = code.search(/[^\s#]#/) + 1;
        s.say(l, 'A comment has a blank before its #: without one it is read as part of what stands before it.',
          [{ word: 'Put a blank before the #', edits: [put(l, from, from, ' ')], all: 'Put a blank before all #' }], from);
        s.as(l, code.slice(0, from));
      }
    }
    if (!found.length) return;
    const [f] = found;
    s.faults.push({ line: f.line, said: `A comment begins with # here, not with ${f.mark}.${theOthers(found)}`, from: f.from, to: f.to,
      fixes: [{ word: `Change ${f.mark} to #`, edits: f.edits }, ...(found.length > 1 ? [{ word: forAll('Change all #', found.length), edits: found.flatMap((x) => x.edits) }] : [])] });
  }

  /** Where the others are that are like the first of several: ' The same on lines 9 and 12.' */
  function theOthers(found) {
    const at = [...new Set(found.map((f) => f.line))].slice(1);
    if (!at.length) return '';
    return at.length > 3 ? ` The same on ${at.length} more lines.` : ` The same on line${at.length > 1 ? 's' : ''} ${listOf(at)}.`;
  }

  /** Every heading as it is meant: one misspelt, one without its < and >, an end that no section has. */
  function headingsOf(s) {
    const { SECTIONS } = model();
    let section = '';
    let nobodys = false;     // under a heading that is none
    for (const l of s.all) {
      const code = l.code.trim();
      const name = l.header ? /[A-Za-z_]+/.exec(code)[0].toUpperCase() : '';
      if (SECTIONS.includes(name) || name === 'TABLE') { section = name; nobodys = false; l.section = section; continue; }
      const word = l.header ? name : headingIn(code, section, s);
      const known = SECTIONS.includes(word) || word === 'TABLE' ? word : word && (nearest(word, [...SECTIONS, 'TABLE']) || SECTION_WORDS.get(bare(word)) || '');
      if (code && (/^<\s*\/[^<>]*>$/.test(code) || /^<?\s*END\s*(?:OF\s+)?[A-Za-z_]*\s*>?$/i.test(code))) {
        s.say(l, 'A section has no end of its own: it goes on to the next heading.', [{ word: 'Take this line out', edits: [checks().cut(s.raw, l.line)], all: 'Take all # out' }]);
        l.header = null;
        s.as(l, '');
      } else if (known) {
        const now = `<${known}${known === 'TABLE' ? code.replace(/^\W*TABLE|[>\])}:]+$/gi, '').trimEnd() : ''}>`;
        const from = l.code.length - l.code.trimStart().length;
        s.say(l, l.header ? `<${name}> is not a section. Did you mean ${now}?` : `A section’s heading stands in < and >: ${now}.`,
          [{ word: `Change to ${now}`, edits: [checks().put(s.raw, l.line, from, from + code.length, now)], all: 'Change all # headings' }]);
        s.as(l, now);
        l.header = [];
        section = known;
        nobodys = false;
      } else if (l.header) {
        s.say(l, `<${name}> is not a section. The sections are ${listOf(SECTIONS.map((x) => `<${x}>`))}, and <TABLE name>.`, []);
        nobodys = true;
      }
      if (nobodys) s.as(l, '');
      l.section = section;
    }
  }

  /** The word of a line that is a section's name without its brackets, or in others: SPECIES, species:, [SPECIES], <SPECIES; or ''. */
  function headingIn(code, section, s) {
    const { SECTIONS, usesOf } = model();
    if (/^\W*TABLE\s+[A-Za-z_][A-Za-z0-9_]*(?:\s+(?:linear|log|loglog))?[>\])}:]*$/i.test(code)) return 'TABLE';
    const m = /^([^\w\s]*)\s*([A-Za-z_]+)\s*([^\w\s]*)$/.exec(code);
    if (!m) return '';
    const word = m[2].toUpperCase();
    const marked = /[<>[{:*=]/.test(m[1] + m[3]);
    const meant = SECTIONS.includes(word) || ((marked || m[2] === word) && (nearest(word, SECTIONS) || (marked && SECTION_WORDS.has(bare(word)))));
    // A species by that name, which some equation has.
    const its = section === 'SPECIES' && !marked && s.species.has(m[2]) && s.all.some((l) => arrowIn(l.code) && usesOf(`<REACTIONS>\n${l.code}`, m[2], 'species').places.length);
    return meant && !its ? word : '';
  }

  /**
   * Lines that stand where they do not belong. Where nothing after them, up
   * to the next heading, belongs there either, a heading is missing above
   * them; else the one line has strayed. Before the first heading a line
   * shows by its look which is missing.
   */
  function placesOf(s) {
    const { put, cut } = checks();
    let section = '';
    for (const l of s.all) {
      if (l.header) { section = l.section; continue; }
      const look = l.code.trim() && lookOf(l.code, s.species);
      const fits = (x) => !x || (FITS[section] ? FITS[section].includes(x) : !/^(?:REACTIONS|EQUILIBRIUM|EQUATION)$/.test(x));
      if (section && fits(look)) { l.section = section; continue; }
      const want = look === 'EQUATION' ? 'REACTIONS' : look;
      if (!want) {
        // Before the first heading, and nothing to tell by.
        if (l.code.trim() && !s.lost) s.say(l, 'This stands before the first section. A model text begins with a heading: <SETTINGS>, or <SPECIES>.', []);
        s.lost = s.lost || !!l.code.trim();
        s.as(l, '');
        continue;
      }
      const until = s.all.findIndex((q) => q.line > l.line && q.header);
      const rest = s.all.slice(l.line, until < 0 ? s.all.length : until).filter((q) => q.code.trim());
      // Whether a line that comes after it is at home here: by its look, or as a parameter with its value.
      const belongs = (q) => { const x = lookOf(q.code, s.species); return x ? fits(x) : section === 'PARAMETERS' && !!model().parameterLine(q.code); };
      if (section && rest.some(belongs)) {
        const head = s.all.find((q) => q.header && q.section === want) || s.all[s.all.length - 1];
        s.say(l, `This is ${WHAT[want]}, and stands in <${section}>: it goes under <${want}>.`, [{ word: `Move it to <${want}>`, edits: [cut(s.raw, l.line),
          put(s.raw, head.line, head.raw.length, head.raw.length, `${head.section === want ? '' : `\n\n<${want}>`}\n${l.raw}`)] }]);
        l.section = section;
        s.as(l, '');
        continue;
      }
      // The heading goes above the comments that belong to the line.
      let top = l.line;
      while (top > 1 && /^\s*#/.test(s.all[top - 2].raw)) top -= 1;
      s.say(l, `Is the heading <${want}> missing above this line? It is ${WHAT[want]}${section ? `, and stands in <${section}>` : ''}.`,
        [{ word: `Put <${want}> above it`, edits: [put(s.raw, top, 0, 0, `${top > 1 && s.all[top - 2].raw.trim() ? '\n' : ''}<${want}>\n`)] }]);
      s.lines[l.line - 1].above = `<${want}>`;
      section = want;
      l.section = section;
    }
  }

  /* ---------------------------------------------------------------------
     What is written the same way on every line, and otherwise here
     --------------------------------------------------------------------- */
  const EXPRESSIONS = ['REACTIONS', 'EQUILIBRIUM', 'PHASES', 'OUTPUT', 'PARAMETERS', 'SETTINGS'];
  const ONE_ARGUMENT = /(?:^|[^A-Za-z0-9_])(?:exp|log|ln|log10|sqrt|abs|sign|step|ramp)\s*$/i;

  /** Where the number 0,5 is one number: outside a call that takes several, and never where it may be two, X,0-9,5. */
  function commas(l) {
    const out = [];
    // Of cells, of a table's row, of a list, one that stands between blanks, and not the row's only one.
    if (!EXPRESSIONS.includes(l.section) || /^\s*FACES\b/i.test(l.code)) {
      const fields = [...l.code.matchAll(/[^\s;]+/g)];
      if (['DATA', 'TABLE'].includes(l.section) && fields.length < 2) return out;
      for (const m of fields) {
        const n = /^((?:[A-Za-z_][A-Za-z0-9_]*=)?[-+]?\d+),\d+(?:[eEdD][-+]?\d+)?$/.exec(m[0]);
        if (n) out.push({ from: m.index + n[1].length, to: m.index + n[1].length + 1, insert: '.' });
      }
      return out;
    }
    const inside = [];
    for (let i = 0; i < l.code.length; i += 1) {
      const c = l.code[i];
      if (c === '(') inside.push(ONE_ARGUMENT.test(l.code.slice(0, i)) || !/[A-Za-z0-9_]\s*$/.test(l.code.slice(0, i)));
      else if (c === ')') inside.pop();
      else if (c === ',' && !inside.includes(false) && /(?:^|[\s=(*/+-])\d+$/.test(l.code.slice(0, i)) && /^\d+(?:[eEdD][-+]?\d+)?(?![\w.,])/.test(l.code.slice(i + 1))) {
        out.push({ from: i, to: i + 1, insert: '.' });
      }
    }
    return out;
  }
  /** A comma before three digits that may as well stand for thousands: 4,000. */
  const twoWays = (l, e) => /(?:^|\D)[1-9]\d{0,2}$/.test(l.code.slice(0, e.from)) && /^\d{3}(?!\d)/.test(l.code.slice(e.to));

  /** A reaction's label, R1: or (1), before its equation. */
  const LABEL = /^(\s*)([^\s:=<>,[\]+]+:\s+|\(?[A-Za-z]?\d+[.)]\s+)(?=\S)/;

  /** The equation of a line, up to its first comma: { text, sides: [{ text, from }], arrows }, a label before it blanks. */
  function equationOn(l) {
    let text = l.code.slice(0, ((checks().partsOf(l)[0] || {}).to) || 0);
    if (l.section !== 'PHASES') text = text.replace(LABEL, (m) => ' '.repeat(m.length));
    const arrows = [...notation().marksOf(text).filter((m) => m.kind === 'arrow'), ...[...text.matchAll(/<=>|=>|<=/g)].map((m) => ({ from: m.index, to: m.index + m[0].length }))]
      .sort((a, b) => a.from - b.from);
    const sides = [...arrows, { from: text.length }].map((a, i) => { const from = i ? arrows[i - 1].to : 0; return { text: text.slice(from, a.from), from }; });
    return { text, sides, arrows };
  }

  /** The words of a line that may be species': [{ text, from, to }], what stands first on it, in its equation or in brackets. 137Cs is one word where `names` has it. */
  function namesOn(l, names = new Set()) {
    const out = [];
    const add = (text, from) => { if (text.trim()) out.push({ text: text.trim(), from: from + text.length - text.trimStart().length, to: from + text.trimEnd().length }); };
    if (['REACTIONS', 'EQUILIBRIUM', 'PHASES'].includes(l.section)) {
      // A value on a line of its own has none (carriedOn).
      if (!arrowIn(l.code) && CARRIED.test(l.code.trim().replace(/^[-,;]\s*/, '').split(/[\s=]/)[0])) return out;
      let { text: eq } = equationOn(l);
      for (const a of equationOn(l).arrows) eq = eq.slice(0, a.from) + ' '.repeat(a.to - a.from) + eq.slice(a.to);
      for (const m of eq.matchAll(/\S+/g)) { const n = names.has(m[0]) ? null : /^\d+(?:\.\d+)?(?=[A-Za-z])/.exec(m[0]); add(m[0].slice(n ? n[0].length : 0), m.index + (n ? n[0].length : 0)); }
    } else if (['SPECIES', 'INITIAL', 'INFLOW'].includes(l.section)) {
      const m = /[^\s,;]+/.exec(l.code);
      if (m && !m[0].includes('=')) add(m[0], m.index);
    }
    if (['REACTIONS', 'OUTPUT'].includes(l.section)) for (const m of l.code.matchAll(/[[{]([^\]}]*)[\]}]/g)) add(m[1], m.index + 1);
    return out;
  }

  /** The names on a line that the page writes otherwise: Ca²⁺, Ca++, CO3^2-, H₂O, A: for A. */
  function oddNames(l, r) {
    const { isName } = model();
    return namesOn(l, r.names).filter((n) => !isName(n.text) && isName(notation().nameOf(n.text))).map((n) => ({ ...n, now: notation().nameOf(n.text) }));
  }

  /**
   * The gaps between the species of a side of an equation, [{ from, to }]: by
   * the `names` there are; else, in a word of several with a + between them
   * and no blank, by what can be a name. Null where it cannot be told.
   */
  function gapsIn(side, names) {
    const from = (start) => {
      const at = start + /^\s*(?:\d+(?:\.\d+)?\s*(?=[A-Za-z]))?/.exec(side.slice(start))[0].length;
      for (const n of names) {
        if (!side.startsWith(n, at)) continue;
        const end = at + n.length;
        if (!side.slice(end).trim()) return [];
        const gap = /^(?:\s*\+\s*|\s+)/.exec(side.slice(end));
        const rest = gap && from(end + gap[0].length);
        if (rest) return [{ from: end, to: end + gap[0].length }, ...rest];
      }
      return null;
    };
    const known = side.trim() ? from(0) : [];
    if (known) return known;
    const out = [];
    for (const w of side.matchAll(/\S+/g)) {
      // Several with a + between them; not one with its charge, Ca++ or 2Na+.
      if (!/[A-Za-z0-9_)]\+/.test(w[0]) || model().isName(notation().nameOf(w[0].replace(/^\d+(?:\.\d+)?(?=[A-Za-z])/, '')))) continue;
      const term = /(?:\d+(?:\.\d+)?)?[A-Za-z](?:\w|\(\w+\))*([+-]\d*)?/y;
      const gaps = [];
      let at = 0;
      while (at < w[0].length) {
        term.lastIndex = at;
        const m = term.exec(w[0]);
        if (!m) return null;
        const end = at + m[0].length;
        if (end === w[0].length) break;
        // What was taken for a charge is the + between two: H+B.
        const plus = w[0][end] === '+' ? end : m[1] && m[1][0] === '+' ? end - m[1].length : -1;
        if (plus < 0) return null;
        gaps.push({ from: w.index + plus, to: w.index + plus + 1 });
        at = plus + 1;
        if (at === w[0].length) return null;
      }
      out.push(...gaps);
    }
    return out;
  }

  /** The gaps of an equation that are no + with a blank on either side, as edits. */
  function plusses(l, r) {
    if (!['REACTIONS', 'EQUILIBRIUM', 'PHASES'].includes(l.section)) return [];
    const { sides, arrows } = equationOn(l);
    if (arrows.length > 1) return [];
    return sides.flatMap((s) => (gapsIn(s.text, r.byLength) || []).filter((g) => !/^\s+\+\s+$/.test(s.text.slice(g.from, g.to))).map((g) => ({ from: s.from + g.from, to: s.from + g.to, insert: ' + ' })));
  }

  /** What notation says of a line, those of one kind, less what stands in a name or is the name's. */
  function marks(l, kind, r) {
    const odd = oddNames(l, r);
    return notation().marksOf(l.code, (name) => r.names.has(name)).filter((m) => m.kind === kind && !odd.some((n) => m.from < n.to && m.to > n.from)
      // A dash is a value not measured.
      && !(l.section === 'DATA' && /(?:^|\s)$/.test(l.code.slice(0, m.from)) && /^(?:\s|$)/.test(l.code.slice(m.to)) && kind !== 'arrow' && m.insert !== '-'));
  }

  /** A line of <DATA> that names the columns of a table, by its first word: one of the page's own, or one that others have for it (firstColumns). */
  const NAMES_COLUMNS = /^\s*"?(?:time|t|distance|x|depth|radius|r|ph|pe|eh|sys\([^()\s]+\))(?=[\s,;"]|$)/i;
  const heads = (l, r) => l.section === 'DATA' && (NAMES_COLUMNS.test(l.code) || r.heads.has(l.line));
  const headOver = (l, r) => r.lines.slice(0, l.line - 1).reverse().find((q) => heads(q, r));
  // What others call what a table is against, and their words for a unit of time.
  const AGAINST = wordsOfOthers({ time: 'TIME TIMES T TID TIDPUNKT ELAPSED ZEIT TEMPS', distance: 'DISTANCE DIST X Z POSITION POS LENGTH AVSTÅND STRÄCKA LÄGE LÄNGD ABSTAND',
    depth: 'DEPTH DJUP TIEFE', radius: 'RADIUS R RADIE' });
  const TIMES = wordsOfOthers({ s: 'SEK SEKUND SEKUNDER', min: 'MINUT MINUTER', h: 'TIM TIMME TIMMAR', d: 'DAG DAGAR DYGN', a: 'ÅR' });
  /**
   * The first column's heading as it is read here, out of what others write:
   * Tid, hours, t/h, Avstånd_m. { name, now }, `now` with its unit where that
   * is not the model's own; null where it is none that is known.
   */
  function against(word, r) {
    const parts = word.replace(/"/g, '').split(/[^\p{L}\d°]+/u).filter((w) => w && !/^in$/i.test(w));
    const units = parts.map((w) => TIMES.get(bare(w)) || w).map((w) => ({ w, u: notation().unitOf(w) })).filter(({ u }) => u && ['s1', 'm1'].includes(u.of));
    const named = AGAINST.get(bare(parts[0] || ''));
    const [unit] = named ? units.filter(({ w }) => w !== parts[0]) : units;
    const name = named || (unit && parts.length === 1 ? { s1: 'time', m1: 'distance' }[unit.u.of] : '');
    if (!name) return null;
    const own = unit && inModel(unit.u.of, r);
    return { name, now: own && Math.abs(unit.u.times / unit.u.over / own.size - 1) > 1e-9 ? `${name} (${unit.w})` : name };
  }
  /** The headings that call what a table is against by another name, as faults; `mend` gives it the page's in what is read. */
  function firstColumns(r, own, mend) {
    const faults = [];
    for (const l of own.filter((q) => q.section === 'DATA' && !NAMES_COLUMNS.test(q.code) && !/^\s*[-+.\d<>≤≥]/.test(q.code))) {
      const from = l.code.length - l.code.trimStart().length;
      const [word] = /^[^\s;,]+/.exec(l.code.slice(from)) || [''];
      const is = against(word, r);
      if (!is) continue;
      r.heads.add(l.line);
      faults.push({ line: l.line, from, to: from + word.length, said: `What a table is against is called time, distance, depth, radius or pH here, and not ${word}.`,
        fixes: [{ word: `Change to ${is.now}`, edits: [checks().put(r, l.line, from, from + word.length, is.now)] }] });
      mend(l.line, [{ from, to: from + word.length, insert: is.name }]);
    }
    return faults;
  }
  /** How many columns the table has that a row is in, by the line that names them; 0 where none does. */
  function columnsOver(l, r) {
    const head = headOver(l, r);
    return head ? head.code.replace(/(^|\s)[^\s=]+\s*=\s*\S+/g, ' ').split(/[\s;,"]+/).filter((w) => w && !/^[[(].+[\])]$/.test(w)).length : 0;
  }
  // 12 500, with a blank or one that does not break between the thousands.
  const GROUPED = /\d{1,3}(?:[ \u00a0\u2009\u202f]\d{3})+(?!\d)/g;
  /** The numbers of a row that have a blank between their thousands, which divides two columns here, as edits. */
  function grouped(l, r) {
    if (l.section !== 'DATA' || heads(l, r)) return [];
    const n = columnsOver(l, r);
    const cells = l.code.split('\t');
    const out = [];
    let at = 0;
    for (const c of cells) {
      for (const m of c.matchAll(GROUPED)) if (cells.length < 2 || !(c.slice(0, m.index) + c.slice(m.index + m[0].length)).replace(/[.,]\d+$/, '').trim()) out.push({ from: at + m.index, to: at + m.index + m[0].length, insert: m[0].replace(/\s/g, '') });
      at += c.length + 1;
    }
    // With nothing but blanks between the columns, only where it is what makes the row as long as it should be.
    const blanks = out.reduce((sum, e) => sum + (e.to - e.from - e.insert.length), 0);
    return n && (cells.length > 1 ? cells.length <= n : l.code.trim().split(/\s+/).length - blanks === n) ? out : [];
  }
  /** The empty cells of a row that a spreadsheet's tabs divide, as edits: a dash in each, and at its end for those that a copy leaves out. */
  function emptyCells(l, r) {
    const cells = l.code.split('\t');
    if (l.section !== 'DATA' || heads(l, r) || cells.length < 2 || !cells[0].trim()) return [];
    const n = columnsOver(l, r);
    if (cells.length > n) return [];
    const out = [];
    let at = 0;
    cells.forEach((c, i) => {
      const more = i === cells.length - 1 ? '\t-'.repeat(n - cells.length) : '';
      if (!c.trim()) out.push({ from: at, to: at + c.length, insert: `-${more}` });
      else if (more) out.push({ from: at + c.length, to: at + c.length, insert: more });
      at += c.length + 1;
    });
    // Blanks may divide some of them too: then it is as long as it should be already.
    return l.code.trim().split(/\s+/).length - grouped(l, r).reduce((sum, e) => sum + (e.to - e.from - e.insert.length), 0) < n ? out : [];
  }

  /** The columns of <DATA> as a spreadsheet writes them out, with ; or , between them, as edits: blanks, and a dash for what is not there. */
  function columns(l, r) {
    if (l.section !== 'DATA') return [];
    const head = heads(l, r) ? l : headOver(l, r);
    const by = head && (head.code.includes(';') ? ';' : head.code.includes(',') ? ',' : '');
    if (!by || !l.code.includes(by)) return [];
    const out = [];
    const end = l.code.trimEnd().length;
    for (let i = l.code.indexOf(by); i >= 0; i = l.code.indexOf(by, i + 1)) {
      const empty = !l.code.slice(i + 1).trim() || l.code.slice(i + 1).trimStart()[0] === by;
      out.push({ from: i, to: i + 1, insert: `${/\s/.test(l.code[i - 1] || ' ') ? '' : ' '}${empty ? ' -' : ''}${i + 1 < end && /\S/.test(l.code[i + 1]) && !empty ? ' ' : ''}` });
    }
    return out;
  }
  /**
   * The units in a table's headings, t [h] or Ca+2 (mM), as faults; `mend`
   * takes them out of what is read. The numbers under one that is not the
   * model's own are worked out in the model's.
   */
  function headingUnits(r, own, mend) {
    const { put } = checks();
    const faults = [];
    for (const l of own.filter((q) => heads(q, r))) {
      const words = [...l.code.matchAll(/[^\s;,]+/g)];
      let column = -1;
      for (const w of words) {
        const unit = /^[[(](.+)[\])]$/.exec(w[0]);
        const u = unit && notation().unitOf(unit[1]);
        const its = u && inModel(u.of, r);
        if (!its) { column += 1; continue; }
        const from = l.code.slice(0, w.index).trimEnd().length;
        const to = w.index + w[0].length;
        const size = u.times / u.over / its.size;
        const same = Math.abs(size - 1) < 1e-9;
        const rows = [];
        for (const q of own.filter((x) => x.line > l.line && x.section === 'DATA')) {
          if (heads(q, r)) break;
          const cell = [...q.code.matchAll(/[^\s;]+/g)][column];
          const v = cell ? numberOf(cell[0].replace(/^(\d+),(\d+)$/, '$1.$2')) : NaN;
          if (Number.isFinite(v)) rows.push(put(r, q.line, cell.index, cell.index + cell[0].length, tidy(v * size)));
        }
        const out = put(r, l.line, from, to, '');
        faults.push({ line: l.line, from: w.index, to, said: `A heading is a name without its unit: ${its.says}${same ? '' : `, and 1 ${unit[1]} is ${tidy(size)}`}.`,
          fixes: [same ? { word: `Take ${w[0]} out`, edits: [out] } : { word: `Work the ${rows.length} numbers under it out, and take ${w[0]} out`, edits: [out, ...rows] }] });
        mend(l.line, [{ from, to, insert: '' }]);
      }
    }
    return faults;
  }

  /** What stands in a table where nothing was measured, or less than could be. */
  const NOT_MEASURED = /^(?:[<>≤≥]=?[\d.,]+(?:[eE][-+]?\d+)?|n\.?\s?[dam]\.?|nan|na|n\/a|b\.?d\.?l?\.?|null|\?|\*)$/i;

  /*
    Each habit: what it finds on a line, edits { from, to, insert }; what is
    said of the first, `was` and `now` the word the first of them is in; and
    what the button for all of them says, # their number, or with `lines` the
    number of their lines. How far that word reaches is `reach`: a number's
    ends where its digits do, an operand's goes on across brackets, and
    'line' is all there is on the line.
  */
  const HABITS = [
    { find: (l) => { const m = ['REACTIONS', 'EQUILIBRIUM'].includes(l.section) && arrowIn(l.code) && LABEL.exec(l.code); const end = l.code.trimEnd().length;
      return m ? [{ from: m[1].length, to: m[0].length, insert: '' }, { from: end, to: end, insert: `  # ${m[2].trim().replace(/:$/, '')}` }] : []; },
    said: () => 'An equation has nothing before it: what it is called can stand in a comment at its end.', all: 'Put all # in comments', word: 'Put it in a comment', lines: true },
    { find: columns, said: () => 'The columns of a table are divided by blanks here, and a dash stands for a value not measured.', all: 'Change it on all # lines', word: 'Divide them by blanks', reach: 'line', lines: true },
    { find: emptyCells, said: () => 'A cell of the table is empty: a dash stands for a value not measured.', all: 'Put a dash in the empty cells of all # lines', word: 'Put a dash in it', reach: 'line', lines: true },
    { find: grouped, said: (was, now) => `${was} is one number, and a blank divides two columns: it is written ${now}.`, all: 'Take the blanks out of all #', reach: 'number' },
    { find: (l, r) => (l.section !== 'DATA' || heads(l, r) ? [] : [...l.code.matchAll(/[^\s;]+/g)].filter((m) => NOT_MEASURED.test(m[0])).map((m) => ({ from: m.index, to: m.index + m[0].length, insert: '-' }))),
      said: (was) => `${was} is no number a run can be held against: a value not measured, or below what could be, is a dash.`, all: 'Change all # to dashes' },
    { find: (l) => commas(l).filter((e) => !twoWays(l, e)), said: (was, now) => `${was} has a decimal comma: a number is written with a point, ${now}.`, all: 'Change all # decimal commas', reach: 'number' },
    { find: (l, r) => marks(l, 'arrow', r), said: () => 'An arrow is written =>, or <=> for both ways, with a blank on either side.', all: 'Change all # arrows' },
    { find: plusses, said: (was, now) => `Between two species stands a +, with a blank on either side so that it is not read as a charge: ${now}.`, all: 'Put them in on all # lines', word: 'Put the blanks in', reach: 'equation', lines: true },
    { find: (l, r) => marks(l, 'number', r), said: (was, now) => `${was} is written ${now} here.`, all: 'Change all # numbers', reach: 'number' },
    { find: (l, r) => marks(l, 'sign', r), said: (was, now) => `${was} is written ${now} here.`, all: 'Change all # signs', reach: 'operand' },
    { find: (l, r) => marks(l, 'hidden', r), said: (was) => `There is a character in ${was} that cannot be seen, and that makes it another word.`, all: 'Take all # out', word: 'Take it out' },
    // D = 2e-8 of a species: three words, where one is meant.
    { find: (l) => (l.section !== 'SPECIES' ? [] : [...l.code.matchAll(/([^\s,;=]+)(\s+=\s*|=\s+)(?=[^\s,;=])/g)].filter((m) => l.code.slice(0, m.index).trim())
      .map((m) => ({ from: m.index + m[1].length, to: m.index + m[0].length, insert: '=' }))),
    said: (was, now) => `${was} is one word on a species’ line, where a blank divides one thing from the next: ${now}.`, all: 'Take the blanks out of all #' },
    { find: (l) => { const m = EXPRESSIONS.includes(l.section) && /\s*;\s*$/.exec(l.code); return m ? [{ from: m.index, to: m.index + m[0].trimEnd().length, insert: '' }] : []; },
      said: () => 'A line has no ; at its end: the next one begins a new line.', all: 'Take all # out', word: 'Take the ; out' },
    { find: (l) => { const m = l.section === 'SETTINGS' && /^(\s*([A-Za-z_][A-Za-z0-9_]*))(\s*(?::=|==|:)\s*|\s+)(?=[^\s=:])/.exec(l.code);
      return m && (model().SETTINGS[m[2].toUpperCase()] || nearest(m[2], Object.keys(model().SETTINGS))) ? [{ from: m[1].length, to: m[0].length, insert: ' = ' }] : []; },
    said: (was, now) => `A setting is written NAME = value: ${now}.`, all: 'Change all # settings', reach: 'line' },
  ];

  /** The word an edit is in, before and after all the edits in it: 1.0×10⁻³ and 1.0e-3. */
  function wordOf(l, edits, reach) {
    let { from, to } = edits[0];
    if (reach === 'line' || reach === 'equation') {
      from = l.code.length - l.code.trimStart().length;
      to = reach === 'line' ? l.code.trimEnd().length : equationOn(l).text.trimEnd().length;
    } else if (reach === 'number') {
      while (from > 0 && /[\d.]/.test(l.code[from - 1])) from -= 1;
      if (/[eEdD]/.test(l.code[from - 1] || '')) { from -= 1; while (from > 0 && /[\d.]/.test(l.code[from - 1])) from -= 1; }
      to += /^(?:\d+(?:\.\d+)?(?:[eEdD][-+]?\d+)?)?/.exec(l.code.slice(to))[0].length;
    } else {
      const ends = reach === 'operand' ? /[\s,;=]/ : /[\s,;()=[\]{}]/;
      while (from > 0 && !ends.test(l.code[from - 1])) from -= 1;
      while (to < l.code.length && !ends.test(l.code[to])) to += 1;
    }
    const inside = edits.filter((e) => e.from >= from && e.to <= to);
    return { was: l.raw.slice(from, to).replace(notation().HIDDEN, ''), now: edited(l.code.slice(from, to), inside.map((e) => ({ ...e, from: e.from - from, to: e.to - from }))), from, to };
  }

  const CARRIED = /^(?:k|kf|kb|r|rb|K|log_?k|dh|delta_?h|analytic|analytical_expression|order|on)$/i;

  /** What a relation's constant is called here that is written `name`, log_k; a reaction's name stands. */
  const givenName = (l, name) => (l.section === 'REACTIONS' ? name : CONSTANT_WORDS.get(bare(name)) || nearest(name, CONSTANTS) || name);

  /**
   * The lines that carry on the one above them: its constant on a line of its
   * own, as PHREEQC's log_k stands, or what comes after a comma at its end.
   * [{ l, onto, text }], `onto` the line of the equation.
   */
  function carriedOn(r, own) {
    const out = [];
    let head = null;
    let comma = false;     // whether what is above ends in one
    for (const l of own) {
      const s = l.code.trim();
      const m = /^[,;-]?\s*([A-Za-z_][A-Za-z0-9_]*)\s*(=(?![=>])|\s)\s*(\S.*)$/.exec(s);
      const its = head && m && head.section === l.section && !arrowIn(s) && !r.names.has(m[1])
        && ((CARRIED.test(m[1]) && (l.section === 'REACTIONS' || /^[-+.\d]/.test(m[3]))) || (m[2] === '=' && (comma || /^[,;]/.test(s))));
      if (its) out.push({ l, onto: head, text: `${givenName(l, m[1])} = ${m[3].replace(/,$/, '')}` });
      else head = ['REACTIONS', 'EQUILIBRIUM', 'PHASES'].includes(l.section) && (arrowIn(s) || /\s=\s/.test(s)) ? l : null;
      comma = /,$/.test(s);
    }
    return out;
  }

  /** The habits a text has, each one fault; `lines`, what is compiled, as they are without them. */
  function habitsOf(r, lines) {
    const { put, cut } = checks();
    const { isName } = model();
    const faults = [];
    const mends = new Map();
    const own = r.lines.filter((l) => !l.header && l.code.trim());
    r.names = new Set(own.filter((l) => l.section === 'SPECIES').map((l) => l.code.trim().split(/[\s,;]+/)[0]));
    r.byLength = [...new Set([...r.names].flatMap((n) => [n, notation().nameOf(n)]))].filter((n) => isName(notation().nameOf(n))).sort((a, b) => b.length - a.length);
    const mend = (line, edits) => mends.set(line, [...(mends.get(line) || []), ...edits]);
    r.heads = new Set();
    // What is put right in <DATA>, a list to each fault it is of: together they are one more button (wholeTable).
    const inTables = [];

    // Names first: one that is odd is so wherever it stands, and is put right everywhere.
    const odd = new Map();
    for (const l of own) for (const n of oddNames(l, r)) odd.set(n.text, [...(odd.get(n.text) || []), { ...n, line: l.line }]);
    const renames = [...odd].map(([from, at]) => ({ from, to: at[0].now })).filter(({ from, to }) => !(r.names.has(from) && r.names.has(to)));
    for (const [from, at] of odd) {
      const to = at[0].now;
      const can = renames.some((x) => x.from === from);
      const why = model().nuclideOf(to) ? 'the number of a nuclide stands after its element' : /[+-]\d*$/.test(to) ? 'the charge stands at its end, the sign before the number'
        : /:$/.test(from) ? 'a name stands by itself' : 'a name is of letters, digits and _, and of groups in round brackets';
      faults.push({ line: at[0].line, from: at[0].from, to: at[0].to, said: `${from} is written ${to} here: ${why}.${can ? '' : ` ${to} is a species too: one of the two is enough.`}`,
        fixes: can ? [{ word: `Change to ${to}${at.length > 1 ? ' everywhere' : ''}`, renames: [{ from, to }] },
          ...(renames.length > 1 && from === renames[0].from ? [{ word: forAll('Change all # names', renames.length), renames }] : [])] : [] });
      // One that is listed under both names is read once.
      for (const n of at) mend(n.line, [can || r.lines[n.line - 1].section !== 'SPECIES' ? { from: n.from, to: n.to, insert: to } : { from: 0, to: r.lines[n.line - 1].raw.length, insert: '' }]);
    }

    for (const f of [...firstColumns(r, own, mend), ...headingUnits(r, own, mend)]) {
      faults.push(f);
      // (One that works the numbers under it out takes the place of every one of them, and is left to itself.)
      if (f.fixes[0].edits.every((e) => e.line === f.line)) inTables.push({ f, edits: f.fixes[0].edits });
    }

    // A half-life by a name of more than one word, t1/2 or half-life: read as one, and what to do with it said of its line (halfLife).
    for (const l of own.filter((q) => q.section === 'REACTIONS')) {
      const m = /(^|[,;\s])(half[\s-]*li[fv]e|t\s?(?:_?\{?1\/2\}?|½))\s*(?:\([^()=]*\)\s*)?[=:]\s*/i.exec(l.code);
      if (m) mend(l.line, [{ from: m.index + m[1].length, to: m.index + m[0].length, insert: 'half_life = ' }]);
    }

    for (const h of HABITS) {
      const found = own.map((l) => ({ l, line: l.line, edits: h.find(l, r) })).filter((f) => f.edits.length);
      if (!found.length) continue;
      const [f] = found;
      const { was, now, from, to } = wordOf(f.l, f.edits, h.reach);
      const n = found.reduce((sum, x) => sum + (h.lines ? 1 : x.edits.length), 0);
      const puts = ({ line, edits }) => edits.map((e) => put(r, line, e.from, e.to, e.insert));
      faults.push({ line: f.line, from, to, said: `${h.said(was, now)}${theOthers(found)}`, fixes: [{ word: h.word || (f.edits.length > 1 ? 'Change them on this line' : `Change to ${now.trim()}`), edits: puts(f) },
        ...(n > (h.lines ? 1 : f.edits.length) ? [{ word: forAll(h.all, n), edits: found.flatMap(puts) }] : [])] });
      const its = found.filter((x) => x.l.section === 'DATA').flatMap(puts);
      if (its.length) inTables.push({ f: faults[faults.length - 1], edits: its });
      for (const x of found) mend(x.line, x.edits);
    }

    // A table pasted from a spreadsheet has several of them: decimal commas, empty cells, a unit in a heading. One button for it all.
    if (inTables.length > 1) {
      const by = new Map();
      for (const e of inTables.flatMap((x) => x.edits)) by.set(e.line, [...(by.get(e.line) || []), e]);
      const [{ f }] = [...inTables].sort((a, b) => a.f.line - b.f.line || (a.f.from || 0) - (b.f.from || 0));
      f.fixes.push({ word: 'Put the whole table right', edits: [...by.values()].flatMap(inTurn) });
    }

    // Last what is one line and stands on two, each already as the habits before have it.
    const carried = carriedOn(r, own);
    if (carried.length) {
      const joined = new Map();
      for (const { l, onto, text } of carried) joined.set(onto, [...(joined.get(onto) || []), { l, text }]);
      const joins = [...joined].map(([onto, its]) => {
        const end = onto.code.replace(/[\s,;]+$/, '').length;
        return { onto, its, end, edits: [put(r, onto.line, end, onto.code.trimEnd().length, its.map((x) => `, ${x.text}`).join('')), ...its.map((x) => cut(r, x.l.line))] };
      });
      const [{ onto, its }] = joins;
      faults.push({ line: its[0].l.line, said: `An equation and its values stand on one line: this goes on line ${onto.line}, after a comma.`,
        fixes: [{ word: `Put ${its.length > 1 ? 'them' : 'it'} on line ${onto.line}`, edits: joins[0].edits }, ...(joins.length > 1 ? [{ word: forAll('Put all # on their lines', carried.length), edits: joins.flatMap((j) => j.edits) }] : [])] });
      for (const j of joins) {
        const own1 = (l) => edited(l.code, mends.get(l.line) || []).trim();
        const text = j.its.map(({ l }) => { const m = /^[,;-]?\s*([A-Za-z_]\w*)\s*=?\s*(.*?),?$/.exec(own1(l)); return `, ${givenName(l, m[1])} = ${m[2]}`; }).join('');
        mend(j.onto.line, [{ from: j.end, to: j.onto.code.trimEnd().length, insert: text }]);
        lines[j.onto.line - 1].joined = true;
        for (const { l } of j.its) mends.set(l.line, [{ from: 0, to: l.raw.length, insert: '' }]);
      }
    }

    // From here on each line is read as it is without its habits; its own columns come back in asWritten.
    for (const [line, edits] of mends) {
      const at = lines[line - 1];
      if (at.now !== at.raw) continue;
      at.mends = inTurn(edits);
      at.now = edited(at.raw, edits);
      readAs(r.lines[line - 1], at.now);
    }
    return faults;
  }

  /* ---------------------------------------------------------------------
     What a line's fix is made of
     --------------------------------------------------------------------- */
  const EQUATIONS = ['REACTIONS', 'EQUILIBRIUM', 'PHASES'];
  const put = (r, l, from, to, insert) => checks().put(r, l.line, from, to, insert);
  const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  /** Where a word stands on a line by itself: { from, to }, or null. */
  function placeOf(l, word) {
    const m = new RegExp(`(^|[^A-Za-z0-9_.])${escaped(word)}${/\w$/.test(word) ? '(?![A-Za-z0-9_])' : ''}`).exec(l.code);
    return m ? { from: m.index + m[1].length, to: m.index + m[0].length } : null;
  }

  /** One thing written for another at the places `at` of a line, the first of which is underlined; `all` is inOrder's. */
  const swapped = (r, l, at, said, now, all) => ({ said, from: at[0].from, to: at[0].to,
    fixes: [{ word: `Change to ${now}`, edits: at.map(({ from, to }) => put(r, l, from, to, now)), all }] });

  const takenOut = (r, l, word = 'Take this line out') => ({ word, edits: [checks().cut(r, l.line)] });

  /** A number as a person writes it, to the figures there are of it. */
  const tidy = (v) => { const x = Number(v.toPrecision(12)); return x && (Math.abs(x) < 1e-3 || Math.abs(x) >= 1e7) ? x.toExponential().replace('+', '') : String(x); };
  /** What a number, or arithmetic on numbers, comes to; NaN for anything else. */
  const numberOf = (s) => { try { return model().readTime(s); } catch (e) { return NaN; } };
  const settingOf = (r, name) => (r.settings.get(name) || { value: '' }).value;

  /** The model's unit of time: its name, and its length in seconds. */
  function timeUnit(r) {
    let seconds = 1;
    try { seconds = model().readTime(`1 ${settingOf(r, 'TIME_UNIT') || 's'}`); } catch (e) { seconds = 1; }
    return { name: { 1: 'second', 60: 'minute', 3600: 'hour', 86400: 'day' }[seconds] || 'year', seconds };
  }

  /** The names a text gives: its species, the parameters of <PARAMETERS>, its tables. */
  const speciesOf = (r) => [...new Set(r.of('SPECIES').map((l) => checks().wordsOf(l)[0].text).filter((n) => model().isName(n)))];
  const parametersOf = (r) => [...new Set(r.of('PARAMETERS').map((l) => l.code.trim().split(/[\s,;=<]+/)[0]).filter(Boolean))];
  const tablesOf = (r) => r.lines.filter((l) => l.header && l.section === 'TABLE').map((l) => l.header[0]).filter(Boolean);
  /** What a reaction's or a relation's line gives after its equation: [{ key, value, from, to, at }], `at` the columns of the key. */
  const givenOn = (l) => checks().partsOf(l).slice(1).map((p) => { const g = checks().givenIn(p); return g && { ...g, at: { from: p.from, to: p.from + g.key.length } }; }).filter(Boolean);

  /** The expressions of a line, [{ key, value, from, to }]: a rate's and its constants', a parameter's, an output's, a setting's but for one that takes a word. */
  function valuesOn(l) {
    if (EQUATIONS.includes(l.section)) return givenOn(l);
    if (l.section === 'PARAMETERS') {
      const p = model().parameterLine(l.code);
      return p && p.value ? [{ key: p.name, value: p.value, from: p.from, to: p.to }] : [];
    }
    const m = ['SETTINGS', 'OUTPUT'].includes(l.section) ? /^(\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*)(.*?)\s*$/.exec(l.code)
      : l.section === 'INITIAL' ? new RegExp(`^(\\s*(\\S+)\\s+${model().CELLS_WORD}\\s+)(.*?)(?:\\s+(?:matrix|fixed))*\\s*$`, 'i').exec(l.code) : null;
    if (m && l.section === 'SETTINGS' && ['word', 'flag'].includes((model().SETTINGS[m[2].toUpperCase()] || {}).kind)) return [];
    return m && m[3] ? [{ key: m[2], value: m[3], from: m[1].length, to: m[1].length + m[3].length }] : [];
  }

  /** The names an expression on a line may use as they stand. */
  const ownNames = (l, r) => new Set([...(EQUATIONS.includes(l.section) ? givenOn(l).map((g) => g.key) : []), ...parametersOf(r), ...tablesOf(r),
    't', 'x', 'w', 'xl', 'xr', 'i', 'I', 'TK', 'TC']);
  const isFunction = (name, r) => ['SI', 'SR', ...model().RATE_FUNCTIONS].includes(name) || tablesOf(r).includes(name);

  /* ---------------------------------------------------------------------
     A unit after a number
     --------------------------------------------------------------------- */
  /** What a setting, or a species' property, is of: the dimensions unitOf gives. */
  const OF = { ...Object.fromEntries(['LENGTH', 'SURFACE_LAYER', 'MATRIX_DEPTH', 'MATRIX_FIRST', 'APERTURE'].map((s) => [s, 'm1'])),
    ...Object.fromEntries(['TEND', 'MAX_STEP', 'TRAVEL_TIME'].map((s) => [s, 's1'])), VELOCITY: 'm1 s-1', POROSITY: '', MATRIX_POROSITY: '',
    MATRIX_DENSITY: 'kg1 m-3', TEMPERATURE: 'C1', PRESSURE: 'Pa1', GAS_PRESSURE: 'Pa1', EVAPORATION: 's-1', WETTED_SURFACE: 'm-1' };
  const PROPERTY_OF = { '': 'amount', left: 'amount', right: 'amount', d: 'm2 s-1', dm: 'm2 s-1', de: 'm2 s-1', kd: 'kg-1 m3' };
  const KINDS = { amount: 'an amount', m1: 'a length', s1: 'a time', 'm1 s-1': 'a speed', 'm2 s-1': 'a diffusivity', C1: 'a temperature', K1: 'a temperature', Pa1: 'a pressure',
    'kg1 m-3': 'a density', '': 'a share', 's-1': 'a rate', 'm-1': 'so much to a metre', 'kg-1 m3': 'a volume to a mass', 'm-3 mol1': 'an amount', 'kgw-1 mol1': 'an amount',
    'kg-1 mol1': 'an amount', mol1: 'an amount' };

  /** The numbers on a line that have a unit after them: [{ key, wants, number, unit, of, times, over, from, to }]. */
  function quantitiesOn(l, r) {
    const { quantityOf, unitOf, NUMBER } = notation();
    const own = ownNames(l, r);
    const out = [];
    const take = (key, wants, text, from) => {
      // 10*year is ten of them too.
      const q = quantityOf(text) || quantityOf(text.replace(/^([\d.]+(?:[eE][-+]?\d+)?)\s*\*\s*(?=[A-Za-z]+$)/, '$1 '));
      if (q && !own.has(q.unit)) out.push({ ...q, key, wants, from, to: from + text.length });
    };
    if (l.section === 'SPECIES') {
      const words = checks().wordsOf(l);
      for (let i = 1; i < words.length; i += 1) {
        const m = new RegExp(`^(?:([A-Za-z_][A-Za-z0-9_]*)=)?([-+]?${NUMBER})(.*)$`).exec(words[i].text);
        if (!m) continue;
        const at = words[i].from + (m[1] ? m[1].length + 1 : 0);
        // A unit of several words, mol L-1, is as much after the number as makes one.
        let end = m[3] ? i : -1;
        if (!m[3]) for (let k = i + 1; k < words.length && k < i + 4 && !words[k].text.includes('='); k += 1) if (unitOf(l.code.slice(words[i].to, words[k].to))) end = k;
        if (end < 0) continue;
        take(m[1] || '', PROPERTY_OF[(m[1] || '').toLowerCase()], l.code.slice(at, words[end].to), at);
        i = end;
      }
      return out;
    }
    const { SETTINGS } = model();
    for (const g of valuesOn(l)) {
      const name = g.key.toUpperCase();
      if (l.section === 'SETTINGS' && (!SETTINGS[name] || ['word', 'text', 'flag'].includes(SETTINGS[name].kind))) continue;
      take(g.key, l.section === 'SETTINGS' ? OF[name] : l.section === 'INITIAL' ? 'amount' : g.key === 'dH' ? 'J1 mol-1' : undefined, g.value, g.from);
    }
    return out;
  }

  /** The unit the model has numbers of these dimensions in: { size, says }, its size in metres, seconds and moles; null where that is not known. */
  function inModel(of, r) {
    const time = timeUnit(r);
    const conc = settingOf(r, 'CONC_UNIT');
    const activity = settingOf(r, 'ACTIVITY');
    const amounts = /kg|molal/i.test(conc) || (!conc && activity && !/^none$/i.test(activity)) ? 'mol/kgw' : 'mol/L';
    const known = { '': [1, 'a share is a number from 0 to 1'], C1: [1, 'temperatures are in °C'], Pa1: [101325, 'pressures are in atm'], 'J1 mol-1': [1000, 'dH is in kJ/mol'] }[of];
    if (known) return { size: known[0], says: known[1] };
    const dims = Object.fromEntries(of.split(' ').map((d) => { const m = /^([A-Za-z]+)(-?\d+)$/.exec(d); return [m[1], Number(m[2])]; }));
    const n = dims.mol || 0;
    // Moles are to the litre, or to the kilogram of water, which are one in a dilute water.
    if (Object.keys(dims).some((d) => !['m', 's', 'mol', 'kg', 'kgw'].includes(d)) || (n && dims.m && dims.m !== -3 * n)) return null;
    const says = { m1: 'lengths are in metres', s1: `times are in ${time.name}s`, 'm1 s-1': `a flow is in metres per ${time.name}`, 'm2 s-1': `a D is in m² per ${time.name}`,
      's-1': `rates are per ${time.name}`, 'kg-1 m3': 'a Kd is in m³/kg', 'kg1 m-3': 'a density is in kg/m³' }[of]
      || (n === 1 && !dims.s ? `amounts are in ${amounts}` : `a constant is in the model’s own units${n ? `, ${amounts}` : ''}${dims.s ? `${n ? ' and' : ','} ${time.name}s` : ''}`);
    return { size: time.seconds ** (dims.s || 0) * (n && dims.m ? 1000 ** n : 1), says };
  }

  /** What there is to say of a number with its unit, and `now` what it is in the model's; none where the unit is of something else. */
  function unitTaken(q, l, r) {
    const number = numberOf(q.number.replace(/\^/g, '**'));
    if (!Number.isFinite(number)) return null;
    const { wants } = q;
    const of = wants === 'J1 mol-1' && q.of === 'J1' ? wants : q.of;
    const was = `${q.number} ${q.unit}`;
    if (of === 'K1' && wants === 'C1') return { said: `TEMPERATURE is in °C: ${was} is ${tidy(number - 273.15)}.`, now: tidy(number - 273.15) };
    const amount = KINDS[of] === 'an amount';
    const [name] = checks().wordsOf(l);
    if (wants === 'amount' && of === 'kg1 m-3') {
      const mass = model().formulaMass(name.text);
      const v = mass && tidy(Number(((number * q.times) / q.over / mass).toPrecision(5)));
      return mass ? { said: `Amounts are in moles, not in grams: ${was} of ${name.text}, at ${tidy(Number(mass.toPrecision(5)))} g/mol, is ${v}.`, now: v }
        : { said: `Amounts are in moles, not in grams, and what a mole of ${name.text} weighs is not known from its name.` };
    }
    if (wants !== undefined && (wants === 'amount' ? !amount : wants !== of)) {
      return { said: `${q.key || `The amount of ${name.text}`} is ${KINDS[wants] || 'something else'}, and ${was} is ${KINDS[of] || 'none'}.` };
    }
    const own = inModel(of, r);
    if (!own) return null;
    // As arithmetic where that is how it is thought of: 0.1 1/h in seconds is 0.1/3600, 2 bar in atm 2/1.01325.
    const over = Number((own.size * q.over / q.times).toPrecision(12));
    const now = over === 1 ? q.number : over > 1 && String(over).length < 9 && !/^10*$/.test(String(over)) ? `${q.number}/${over}` : tidy((number * q.times) / q.over / own.size);
    return { said: `A number has no unit after it: ${own.says}${over === 1 ? '' : `, and ${was} is ${now}`}.`, now };
  }

  /* ---------------------------------------------------------------------
     Something left out of an expression
     --------------------------------------------------------------------- */
  /** Where a * is missing in an expression, k[A], 2 [A], ([A])([B]): [{ from, to, left, right }], the blanks it goes in place of, and what stands on either side of it from `left` to `right`. */
  function timesMissing(value, known, isFn) {
    const token = /\s*((?:SI|SR)\s*\((?:[^()]|\([^()]*\))*\)|(?:\d+\.?\d*|\.\d+)(?:[eEdD][-+]?\d+)?|[A-Za-z_][A-Za-z0-9_]*|\[[^\]]*\]|\{[^}]*\}|\*\*|[-+*/^(),@])/y;
    const out = [];
    let last = '';           // the token before, and where it stands
    let left = 0;
    let at = 0;
    while (value.slice(at).trim()) {
      token.lastIndex = at;
      const m = token.exec(value);
      if (!m) return [];
      const from = at + m[0].length - m[1].length;
      const ends = /^[\w.[{)]/.test(last);
      const starts = /^[\w.[{(]/.test(m[1]);
      const word = /^[A-Za-z_]\w*$/;
      const call = m[1] === '(' && word.test(last) && (isFn(last) || !known(last));
      // Two numbers side by side are one written with a blank in it, and a word that is nobody's is no factor.
      const none = (/^[\d.]/.test(last) && /^[\d.]/.test(m[1])) || (word.test(m[1]) && !known(m[1]) && !isFn(m[1]));
      if (ends && starts && !call && !none) out.push({ from: at, to: from, left, right: at + m[0].length });
      last = m[1];
      left = from;
      at += m[0].length;
    }
    return out;
  }

  /* ---------------------------------------------------------------------
     What the compiler said, said of what was written
     --------------------------------------------------------------------- */

  /**
   * Where the equations of a line after its first begin: [[from, to]], what
   * stands between each and what is before it, blanks or a comma or a
   * semicolon; null where one cannot be told from the other, k = 0.5B => C.
   */
  function laterEquations(l) {
    const { partsOf, givenIn } = checks();
    const side = (s) => /^(?:(?:\d+(?:\.\d+)?\s+)?\d*[A-Za-z][^\s+=]*[+-]?\d*)(?:\s\+\s(?:\d+(?:\.\d+)?\s+)?\d*[A-Za-z][^\s=]*)*$/.test(s);
    const out = [];
    const parts = partsOf(l);
    for (let i = 0; i < parts.length; i += 1) {
      const p = parts[i];
      const arrows = [...p.text.matchAll(/<=>|=>|<=/g)];
      for (let k = i ? 0 : 1; k < arrows.length; k += 1) {
        const given = k ? null : givenIn({ ...p, text: p.text.slice(0, arrows[k].index), to: p.from + arrows[k].index });
        // A part that is an equation from its first letter on: the comma before it divides them.
        if (!k && !given) { out.push([parts[i - 1].to, p.from]); continue; }
        const at = k ? p.from + arrows[k - 1].index + arrows[k - 1][0].length : given.from;
        const end = p.from + arrows[k].index;
        const cut = [...l.code.slice(at, end).matchAll(/\s*;\s*|\s+/g)]
          .find((m) => m.index > 0 && side(l.code.slice(at + m.index + m[0].length, end).trim()) && !/[-+*/^(]\s*$/.test(l.code.slice(at, at + m.index)));
        if (!cut) return null;
        out.push([at + cut.index, at + cut.index + cut[0].length]);
      }
    }
    return out;
  }

  /** The columns of what stands on a line as `key` = `value`, among its parts or its words, and which of them it is. */
  function givenAt(l, [key, value], after = -1) {
    const { partsOf, wordsOf, givenIn } = checks();
    const parts = l.section === 'SPECIES' ? wordsOf(l) : partsOf(l);
    const k = parts.findIndex((p, i) => { const g = i > after && givenIn(p); return g && g.key === key && g.value.trim() === value; });
    return { parts, k };
  }

  /** What goes with one setting only, and that is not given: ... needs MODE = transport. A line is not asked for. */
  function needsSetting(f, l, r) {
    const m = /\bneeds ([A-Z][A-Z_]+) = ([a-z][a-z-]*)/.exec(f.said);
    return m && { fixes: [{ word: `${m[1]} = ${m[2]}`, edits: [checks().setting(r, m[1], m[2])] }] };
  }

  /** The species that the equations of a text name, in their order. */
  function speciesUsed(r) {
    const out = new Set();
    for (const l of r.lines.filter((q) => EQUATIONS.includes(q.section) && !q.header && q.code.trim())) {
      const eq = (checks().partsOf(l)[0] || { text: '' }).text;
      for (const side of eq.split(/<=>|=>|<=|=/)) {
        for (const term of side.split(/\s\+\s/)) {
          const name = term.trim().replace(/^\d+(?:\.\d+)?\s*(?=[A-Za-z])/, '');
          // The water of a relation need not be a species.
          if (model().isName(name) && !(name === 'H2O' && l.section !== 'REACTIONS')) out.add(name);
        }
      }
    }
    return [...out];
  }

  const SMALLEST = '<SETTINGS>\nTEND = 10\n\n<SPECIES>\nA  1\nB  0\n\n<REACTIONS>\nA => B, k = 0.5\n';

  /** No line of <SPECIES>: those the equations name can be listed; a text with nothing in it can have a model to begin with. */
  function noSpecies(f, l, r) {
    if (!/^No species/.test(f.said)) return null;
    const used = speciesUsed(r);
    if (used.length) {
      const adds = used.map((name) => speciesLine(name, 'REACTIONS', r));
      return { said: 'No species is listed: each has a line in <SPECIES>, its name and the amount it starts with.', adds,
        fixes: [{ word: `List ${used.length > 4 ? `all ${used.length} that the equations name` : listOf(used)} in <SPECIES>`, edits: [speciesAdded(r, adds)] }] };
    }
    if (r.lines.some((q) => q.code.trim())) return { said: 'No species is listed: a model has a line for each in <SPECIES>, its name and the amount it starts with, A 1.', fixes: [] };
    return { said: 'There is no text. A model has a heading, <SPECIES>, and under it a line for each species: its name and the amount it starts with.',
      fixes: [{ word: 'Write a small model to begin with', edits: [checks().put(r, 1, 0, r.lines[0].raw.length, SMALLEST)] }] };
  }

  /** The line of <SPECIES> a species is given that has none, in the columns the others stand in. */
  function speciesLine(name, section, r) {
    const listed = r.of('SPECIES').map((l) => checks().wordsOf(l)).filter((w) => w.length > 1);
    const wide = listed.length ? listed[listed.length - 1][1].from - listed[listed.length - 1][0].from : 0;
    const rest = name === 'H2O' ? '55.56  fixed' : name === 'e-' && section !== 'REACTIONS' ? 'electron' : /\(g\)$/.test(name) ? '0  gas'
      // A name that is a word and no formula, first in a relation: a mineral's.
      : section !== 'REACTIONS' && /^[A-Z][a-z]{3,}/.test(name) ? '0  mineral' : '0';
    return `${name.padEnd(wide ? Math.max(wide, name.length + 1) : name.length + 2)}${rest}`;
  }

  /** if(c, a, b) and [A] > 0.5 as step has them: { from, to, now } for the first of a line's values; null where there is none. */
  function comparisonIn(l) {
    const wrapped = (s) => (/^(?:[\w.]+|\[[^\]]*\]|\{[^}]*\})$/.test(s.trim()) ? s.trim() : `(${s.trim()})`);
    const less = (a, b) => (/^0(?:\.0*)?$/.test(b.trim()) ? a.trim() : `${a.trim()} - ${wrapped(b)}`);
    const step = (c) => { const s = c.split(/>=|<=|>|</); const op = /[<>]/.exec(c); return op && s.length === 2 && s[0].trim() && s[1].trim() ? `step(${op[0] === '>' ? less(s[0], s[1]) : less(s[1], s[0])})` : ''; };
    const from = EQUATIONS.includes(l.section) ? ((checks().partsOf(l)[1] || {}).from || l.code.length) : 0;
    const m = /(?:^|[^A-Za-z0-9_])((?:if\s*)?\()/i;
    for (let at = from; ;) {
      const found = m.exec(l.code.slice(at));
      if (!found) return null;
      const start = at + found.index + found[0].length - found[1].length;
      const open = at + found.index + found[0].length;
      let depth = 1;
      let end = open;
      while (end < l.code.length && depth) { if (l.code[end] === '(') depth += 1; else if (l.code[end] === ')') depth -= 1; end += 1; }
      if (depth) return null;
      const inside = checks().partsOf({ code: l.code.slice(open, end - 1) }).map((p) => p.text);
      const s = step(inside[0] || '');
      if (/^if/i.test(found[1])) {
        if (inside.length !== 3 || !s) return { from: start, to: end };
        const [, a, b] = inside;
        const zero = (x) => /^0(?:\.0*)?$/.test(x);
        const now = zero(b) ? `${s}*${wrapped(a)}` : zero(a) ? `(1 - ${s})*${wrapped(b)}` : `(${b} + (${a} - ${wrapped(b)})*${s})`;
        return { from: start, to: end, now };
      }
      if (s && inside.length === 1) return { from: start, to: end, now: s };
      at = open;
    }
  }

  /**
   * The brackets of a line that are not closed, or close nothing: { from, to,
   * edits }, the columns of what is wrong and what puts it right. One that
   * is open where the next NAME = begins, or the line ends, is closed there;
   * a [ is closed after the species' name it is of.
   */
  function bracketsOf(l, names) {
    const CLOSE = { '(': ')', '[': ']', '{': '}' };
    const byLength = [...names].sort((a, b) => b.length - a.length);
    let at = 0;
    for (const [i, piece] of l.code.split(/,(?=\s*[A-Za-z_][A-Za-z0-9_]*\s*=(?![=>]))/).entries()) {
      const words = l.section === 'SPECIES' || (EQUATIONS.includes(l.section) && !i);
      const open = [];
      const edits = [];
      let first = -1;
      const wrong = (k, e) => { if (first < 0 || k < first) first = k; edits.push({ from: at + e.from, to: at + e.to, insert: e.insert }); };
      const ended = piece.trimEnd().length;
      for (let k = 0; k <= ended; k += 1) {
        const c = piece[k] || '';
        if (k === ended || (words && /[\s,;]/.test(c))) {
          if (open.length) wrong(open[0].k, { from: k, to: k, insert: open.reverse().map((o) => CLOSE[o.c]).join('') });
          open.length = 0;
        } else if ((c === '[' || c === '{') && !words) {
          const rest = piece.slice(k + 1);
          const whole = /^[^[\]{}]*[\]}]/.exec(rest);
          const name = whole ? '' : byLength.find((n) => rest.startsWith(n)) || /^(?:[A-Za-z](?:\w|\(\w+\))*(?:[+-]\d*)?)?/.exec(rest)[0];
          if (whole) { k += whole[0].length; continue; }
          if (!name) return null;
          wrong(k, { from: k + 1 + name.length, to: k + 1 + name.length, insert: CLOSE[c] });
          k += name.length;
        } else if (c === '(') open.push({ c, k });
        else if (c === ')' || (!words && /[\]}]/.test(c))) {
          if (open.length && c === ')') open.pop();
          else wrong(k, { from: k, to: k + 1, insert: '' });
        }
      }
      // With the function it is of: min([A], 0.5.
      if (edits.length) return { from: at + first - /[A-Za-z0-9_]*$/.exec(piece.slice(0, first))[0].length, to: at + ended, edits };
      at += piece.length + 1;
    }
    return null;
  }

  const HALF_LIFE = /^(?:half_?lifes?|half_?live|thalf|t_?half|t_?1_?2|t_?05|halftime|hl)$/i;
  const LAW = /[[{]|\b(?:SI|SR)\s*\(/;

  /*
    Each kind of slip: (fault, line, r) => { said, fixes, from, to, adds } or
    null. The first that knows the line has its say; else the compiler's own
    words stand. What the compiler could not take is in fault.about, where it
    says it.
  */
  const SLIPS = [
    // More equations than are built without asking: the reader may say so, and then it is built.
    function tooMany(f) {
      return f.about.tooMany ? { fixes: [{ word: 'Build it anyway', equations: f.about.tooMany }] } : null;
    },

    // A table with no names over it, or whose first column is one of those measured, or called something that is not known here.
    function namesOfColumns(f, l, r) {
      if (!f.about.columns) return null;
      const text = l.code.trim();
      const from = l.code.indexOf(text);
      const its = speciesOf(r);
      if (/^[-+.\d]/.test(text)) {
        const names = its.slice(0, text.split(/\s+/).length - 1);
        return { said: 'Over a table stand the names of its columns: first time or distance, then what was measured.',
          fixes: names.length === text.split(/\s+/).length - 1 && names.length ? [{ word: `Write time ${names.join(' ')} over it`, mark: names[0], edits: [put(r, l, 0, 0, `time  ${names.join('  ')}\n`)] }] : [] };
      }
      const [word] = /^\S+/.exec(text);
      const names = ['time', ...(/^transport$/i.test(settingOf(r, 'MODE')) ? ['distance'] : [])];
      if (its.includes(word)) {
        return { said: `The first column is what ${word} was measured against: time, distance, depth, radius or pH.`, from, to: from + word.length,
          fixes: names.map((name) => ({ word: `Put ${name} before it`, edits: [put(r, l, from, from, `${name}  `)] })) };
      }
      return { said: `What a table is against is called time, distance, depth, radius or pH here, and ${word} is none of them.`, from, to: from + word.length,
        fixes: names.map((name) => ({ word: `Change to ${name}`, edits: [put(r, l, from, from + word.length, name)] })) };
    },

    // Two values for one thing: either kept, the other taken out.
    function twoValues(f, l, r) {
      if (!f.about.twice) return null;
      const [a, b] = f.about.twice;
      const one = givenAt(l, a);
      const other = givenAt(l, b, one.k);
      if (one.k < 0 || other.k < 0) return null;
      const keep = ([key, value], { parts, k }) => ({ word: `Keep ${key} = ${value}`, edits: [checks().cutPart(r, l.line, parts, k)] });
      return { fixes: [keep(a, other), keep(b, one)], from: one.parts[one.k].from, to: other.parts[other.k].to };
    },

    // A species listed on two lines: either of them goes.
    function again(f, l, r) {
      const first = f.about.again;
      return first ? { fixes: [takenOut(r, l), takenOut(r, r.lines[first - 1], `Take line ${first} out`)] } : null;
    },

    // A relation that says what others say already: one of the two goes, or the one that follows from the rest.
    function repeats(f, l, r) {
      const at = f.about.repeats;
      return at ? { fixes: [...at].reverse().map((n) => takenOut(r, r.lines[n - 1], `Take line ${n} out`)) } : null;
    },

    // if( ) and > are of other languages: step is 1 above nought and 0 below it.
    function comparison(f, l, r) {
      if (!['REACTIONS', 'OUTPUT', 'PARAMETERS', 'INITIAL'].includes(l.section)) return null;
      const c = comparisonIn(l);
      return c && { said: `There is no ${/^if/i.test(l.code.slice(c.from)) ? 'if( )' : '> or <'} here: step(x) is 1 where x is above 0, and 0 where it is below.`, from: c.from, to: c.to,
        fixes: c.now ? [{ word: `Write ${c.now}`, edits: [put(r, l, c.from, c.to, c.now)] }] : [] };
    },

    // A bracket that is not closed, or closes nothing.
    function brackets(f, l, r) {
      if (!EXPRESSIONS.includes(l.section) && l.section !== 'SPECIES') return null;
      const b = bracketsOf(l, speciesOf(r));
      if (!b) return null;
      const was = l.code.slice(b.from, b.to);
      const now = edited(was, b.edits.map((e) => ({ ...e, from: e.from - b.from, to: e.to - b.from })));
      const open = b.edits.some((e) => e.insert);
      const stray = open ? '' : l.code[b.edits[0].from];
      return { said: open ? `A bracket is not closed: ${was}` : `There is a ${stray} that closes nothing.`, from: open ? b.from : b.edits[0].from, to: open ? b.to : b.edits[0].to,
        fixes: [{ word: open ? `Write ${now}` : `Take the ${stray} out`, edits: b.edits.map((e) => put(r, l, e.from, e.to, e.insert)) }] };
    },

    // A => B k = 0.5: what divides the equation and its values.
    function comma(f, l, r) {
      if (!f.about.comma) return null;
      const at = model().commasMissing(l.code);
      return at.length ? { from: at[0].from, to: at[0].to + at[0].name.length,
        fixes: [{ word: at.length > 1 ? `Put the ${at.length} commas in` : 'Put the comma in', edits: at.map((c) => put(r, l, c.from, c.to, ', ')), all: 'Put the commas in on all # lines' }] } : null;
    },

    // 4,000 is four thousand to some and four to others.
    function thousands(f, l, r) {
      const [e] = commas(l).filter((x) => twoWays(l, x));
      if (!e) return null;
      const from = e.from - /\d+$/.exec(l.code.slice(0, e.from))[0].length;
      const to = e.to + 3;
      const was = l.code.slice(from, to);
      const ways = [was.replace(',', ''), was.replace(',', '.')];
      const { kind } = (l.section === 'SETTINGS' && model().SETTINGS[l.code.split('=')[0].trim().toUpperCase()]) || {};
      const can = kind === 'int' || /^\s*MATRIX_CELLS\b/i.test(l.code) ? ways.slice(0, 1) : ways;
      return { said: `${was} is ${can.length > 1 ? `${ways[0]} to some and ${ways[1]} to others` : `written ${ways[0]}`}: a number has no comma in it.`, from, to,
        fixes: can.map((now) => ({ word: `Change to ${now}`, edits: [put(r, l, from, to, now)] })) };
    },

    // 1·5 is one and a half to some and five to others, and 6×1023 most likely 6×10²³ that has lost its height.
    function eitherOf(f, l, r) {
      const [n] = notation().twoWaysOf(l.code.slice(0, notation().wordsAt(l.code, l.section)));
      return n ? { said: `${l.raw.slice(n.from, n.to)} ${/e/.test(n.ways[0]) ? 'is most likely a power of ten' : 'may be the number'}, ${n.ways[0]}, or the product ${n.ways[1]}.`, from: n.from, to: n.to,
        fixes: n.ways.map((now) => ({ word: `Change to ${now}`, edits: [put(r, l, n.from, n.to, now)] })) } : null;
    },

    // Which cells a line of <PARAMETERS> or <INITIAL> is of: after an =, by a unit that is not the metre, or with no value after them.
    function cellsOfLine(f, l, r) {
      const { cellsOf, cellsLike, empty } = f.about;
      const end = l.code.trimEnd().length;
      if (empty) {
        const bare = /^\s*\w+\s*$/.test(l.code);
        return { said: `${empty} has no value.`, fixes: [{ word: bare ? 'Add = 1' : 'Add 1', mark: '1', edits: [put(r, l, end, end, bare ? ' = 1' : ' 1')] }] };
      }
      if (cellsOf) {
        const m = /^(\s*[A-Za-z_]\w*)\s*=\s*/.exec(l.code);
        return { from: m[1].length, to: m[0].length, fixes: [{ word: 'Take the = out', edits: [put(r, l, m[1].length, m[0].length, ' ')], all: 'Take the = out of all # lines' }] };
      }
      if (!cellsLike) return null;
      const from = l.code.indexOf(cellsLike, l.code.search(/\S/) + 1);
      const { NUMBER, unitOf } = notation();
      const m = new RegExp(`^(${NUMBER})([A-Za-zµ]*)(?:-(${NUMBER})([A-Za-zµ]+))?$`).exec(cellsLike);
      const unit = m && unitOf(m[4] || m[2]);
      const at = { from, to: from + cellsLike.length };
      if (!unit || unit.of !== 'm1' || (m[4] && m[2] && m[2] !== m[4])) return { ...at, fixes: [] };
      const now = `${[m[1], m[3]].filter((x) => x !== undefined).map((x) => tidy((Number(x) * unit.times) / unit.over)).join('-')}m`;
      return { said: `A part of the column is given in metres: ${cellsLike} is ${now}.`, ...at, fixes: [{ word: `Change to ${now}`, edits: [put(r, l, at.from, at.to, now)], all: 'Change them on all # lines' }] };
    },

    // Two equations on one line: each on its own.
    function twoEquations(f, l, r) {
      const cuts = f.about.equations && laterEquations(l);
      if (!cuts || !cuts.length) return null;
      const lead = /^\s*/.exec(l.code)[0];
      return { fixes: [{ word: `Put them on ${cuts.length === 1 ? 'two' : cuts.length + 1} lines`, edits: cuts.map(([from, to]) => put(r, l, from, to, `\n${lead}`)) }] };
    },

    // A half-life in place of the constant it stands for.
    function halfLife(f, l, r) {
      const given = l.section === 'REACTIONS' ? givenOn(l) : [];
      const half = given.find((g) => HALF_LIFE.test(g.key));
      if (!half || /<=>/.test(l.code) || given.some((g) => ['k', 'kf', 'r'].includes(g.key))) return null;
      const own = timeUnit(r);
      const q = notation().quantityOf(half.value);
      const v = q ? (q.of === 's1' ? tidy((numberOf(q.number) * q.times) / q.over / own.seconds) : '') : Number.isFinite(numberOf(half.value)) ? half.value : '';
      const now = v && `k = ln(2)/${/^[\w.]+$/.test(v) ? v : `(${v})`}`;
      return { said: `A reaction has a constant k, which is ln(2) over the half-life${q && v && q.times / q.over !== own.seconds ? `: ${half.value} is ${v} ${own.name}s` : ''}.`, from: half.at.from, to: half.to,
        fixes: now ? [{ word: `Change to ${now}`, edits: [put(r, l, half.at.from, half.to, now)], all: 'Change all # half-lives' }] : [] };
    },

    // The constant of a rate under another name, or not given at all.
    function rateNamed(f, l, r) {
      const { rate, oneWay } = f.about;
      if (!rate) return null;
      const given = givenOn(l).filter((g) => !['on', 'order'].includes(g.key));
      const both = rate.length === 2;
      const rename = (from, to) => ({ word: from.map((g, i) => (i ? `${g.key} to ${to[i]}` : `Change ${g.key} to ${to[i]}`)).join(' and '),
        edits: from.map((g, i) => put(r, l, g.at.from, g.at.to, to[i])) });
      if (oneWay) {
        const arrow = l.code.indexOf('<=>');
        return { fixes: [rename(given.filter((g) => g.key === 'k'), ['kf']),
          ...(given.some((g) => g.key === 'kb') ? [] : [{ word: 'Change <=> to =>', edits: [put(r, l, arrow, arrow + 3, '=>')] }])] };
      }
      const law = given.filter((g) => LAW.test(g.value));
      const back = both && given.some((g) => g.key === 'kb');
      const numbers = given.filter((g) => !LAW.test(g.value) && g.key !== 'kb');
      const wants = back ? ['kf'] : rate;
      if (law.length === 1 && !both) return { said: `A rate of your own is written r = …, not ${law[0].key} = ….`, from: law[0].at.from, to: law[0].at.to, fixes: [rename(law, ['r'])] };
      if (!law.length && numbers.length && numbers.length <= wants.length) {
        return { said: both ? `A reaction that goes both ways has its constants as kf, and kb for the way back, not as ${listOf(numbers.map((g) => g.key))}.`
          : `The constant of a reaction is written k = …, not ${numbers[0].key} = ….`, from: numbers[0].at.from, to: numbers[0].at.to, fixes: [rename(numbers, wants)] };
      }
      const end = l.code.trimEnd().length;
      const now = both && !back ? 'kf = 1, kb = 1' : both ? 'kf = 1' : 'k = 1';
      return numbers.length || law.length ? null
        : { fixes: [{ word: `Add ${now}`, mark: '1', edits: [put(r, l, l.code.slice(0, end).replace(/[\s,]+$/, '').length, end, `, ${now}`)] }] };
    },

    // A relation without its constant.
    function needsK(f, l, r) {
      if (!EQUATIONS.includes(l.section) || !/needs K = /.test(f.said) || givenOn(l).length) return null;
      const end = l.code.trimEnd().length;
      return { fixes: [{ word: 'Add logK = 0', mark: '0', edits: [put(r, l, l.code.slice(0, end).replace(/[\s,]+$/, '').length, end, ', logK = 0')] }] };
    },

    // A number out of its range, where what was meant is plain: 30 for a fraction, K = -6.35.
    function outOfRange(f, l, r) {
      const { instead, key } = f.about;
      if (instead) {
        const at = l.code.indexOf(instead[0], l.code.indexOf('=') + 1);
        return { fixes: [{ word: `Change to ${instead[1]}`, edits: [put(r, l, at, at + instead[0].length, instead[1])] }], from: at, to: at + instead[0].length };
      }
      if (!key) return null;
      const p = checks().partsOf(l).find((q) => (checks().givenIn(q) || {}).key === key[0]);
      return { fixes: [{ word: `Change ${key[0]} to ${key[1]}`, edits: [put(r, l, p.from, p.from + key[0].length, key[1])] }], from: p.from, to: p.to };
    },

    // A word for a setting that is on or off: either, or the scheme it names and the flow it goes with.
    function onOrOff(f, l, r) {
      if (!f.about.oneOf) return null;
      const m = /^(\s*([A-Za-z_]+)\s*=\s*)(.*?)\s*$/.exec(l.code);
      const to = (v) => put(r, l, m[1].length, m[1].length + m[3].length, v);
      const scheme = /^(?:upwind|limited)$/i.test(m[3]) ? m[3].toLowerCase() : '';
      const near = f.about.oneOf.length > 2 && nearest(m[3], f.about.oneOf);
      if (f.about.oneOf.length > 2 && !near) return null;
      return { said: near ? `${f.said} Did you mean ${near}?` : f.said, from: m[1].length, to: m[1].length + m[3].length, fixes: scheme
        ? [{ word: `ADVECTION = 1 and ADVECTION_SCHEME = ${scheme}`, edits: [to('1'), checks().setting(r, 'ADVECTION_SCHEME', scheme)] }]
        : (near ? [near] : f.about.oneOf).map((v) => ({ word: `${m[2].toUpperCase()} = ${v}`, edits: [to(v)] })) };
    },

    // A cell past the end of the column: those of a range up to its last, or all of them one less where they were counted from 1.
    function pastTheLast(f, l, r) {
      const { last } = f.about;
      const m = last === undefined ? null : /^(\s*\S+[\s,;]+)(\d+)(\s*-\s*(\d+))?/.exec(l.code);
      if (!m) return null;
      const [first, end] = [Number(m[2]), Number(m[4] === undefined ? m[2] : m[4])].sort((a, b) => a - b);
      const from1 = end === last + 1 && (!m[3] || first === 1);
      const now = from1 ? (m[3] && last ? `0-${last}` : String(last)) : m[3] && first <= last ? (first < last ? `${first}-${last}` : String(last)) : '';
      return { from: m[1].length, to: m[0].length, fixes: now ? [{ word: `Change to ${now}`, edits: [put(r, l, m[1].length, m[0].length, now)], all: 'Change them on all # lines' }] : [] };
    },

    needsSetting,

    // A temperature in kelvin, too hot in degrees for what it is asked for.
    function kelvin(f, l, r) {
      const p = /^TEMPERATURE\b/.test(f.said) && checks().kelvin(r);
      return p && p.line === l.line ? p : null;
    },

    // k: 0.5, 0.5 by itself, k by itself: a name, an = and a value.
    function noValue(f, l, r) {
      const m = /^"(.*)" is not NAME = value\.$/.exec(f.said);
      if (!m) return null;
      if (l.section === 'SETTINGS') {
        const [, name, value] = /^\s*([^\s=:]*)\s*[=:]*\s*(.*?)\s*$/.exec(l.code);
        const spec = model().SETTINGS[name.toUpperCase()];
        if (!spec) return value ? null : UNKNOWN.setting({ ...f, said: `"${name}" is not a setting, and has no value.` }, l, r, name);
        if (value) return null;
        const on = spec.kind === 'flag' ? [{ word: `${name.toUpperCase()} = 1`, edits: [put(r, l, 0, l.code.trimEnd().length, `${name.toUpperCase()} = 1`)] }] : [];
        return { said: `${name.toUpperCase()} has no value. A setting is written NAME = value.`, fixes: [...on, takenOut(r, l)] };
      }
      const p = checks().partsOf(l).find((q) => q.text === m[1].trim());
      if (!p) return null;
      const relation = l.section !== 'REACTIONS';
      const given = givenOn(l).map((g) => g.key);
      const named = /^(log\s+K|[A-Za-z_][A-Za-z0-9_]*)\s*[:=]?\s*(.*)$/i.exec(p.text);
      const v = numberOf(p.text);
      const key = named ? (relation ? CONSTANT_WORDS.get(bare(named[1])) || nearest(named[1], CONSTANTS) : '') || named[1]
        : relation ? (v > 0 && (v < 0.01 || v > 1000) ? 'K' : 'logK') : l.code.includes('<=>') ? 'kf' : 'k';
      const value = named ? named[2] : p.text;
      if ((!named && !Number.isFinite(v) && !notation().quantityOf(p.text)) || given.includes(key) || (!named && given.length && !relation)) return null;
      const now = `${key} = ${value || '1'}`;
      return { said: value ? `What follows the equation is written NAME = value: ${now}.` : `${named[1]} has no value: it is written ${key} = 0.5.`, from: p.from, to: p.to,
        fixes: [{ word: `Change to ${now}`, edits: [put(r, l, p.from, p.to, now)], ...(value ? {} : { mark: '1' }) }] };
    },

    // One number with a blank in it: 1.0 E-3, 1 000.
    function numberApart(f, l, r) {
      if (!/not understood|not a number|^In |after the expression/.test(f.said)) return null;
      const m = /(^|[^\w.])((?:\d+\.?\d*|\.\d+)(?:\s+[eE]\s*|[eE]\s+)[-+]?\s*\d+)(?![\w.])/.exec(l.code) || /(^|[\s=])([1-9]\d{0,2}(?:\s\d{3})+)(?![\w.])/.exec(l.code);
      if (!m) return null;
      const from = m.index + m[1].length;
      return swapped(r, l, [{ from, to: from + m[2].length }], `A number has no blank in it: ${m[2].replace(/\s+/g, '')}.`, m[2].replace(/\s+/g, ''));
    },

    // A number with a unit after it, where none is taken.
    function units(f, l, r) {
      if (!/not understood|not a number|not a unit|^In |after the expression|is not defined here/.test(f.said) && !['rate', 'output', 'place'].includes(f.about.of)) return null;
      const all = quantitiesOn(l, r).map((q) => ({ q, ...unitTaken(q, l, r) })).filter((u) => u.said);
      if (!all.length) return null;
      const can = all.filter((u) => u.now !== undefined);
      const [{ q, said }] = can.length ? can : all;
      return { said, from: q.from, to: q.to, fixes: can.length ? [{ word: can.length > 1 ? 'Change them on this line' : `Change to ${can[0].now}`,
        edits: can.map((u) => put(r, l, u.q.from, u.q.to, u.now)), all: 'Change the units on all # lines' }] : [] };
    },

    // k[A]: a product has its * written.
    function times(f, l, r) {
      const names = ownNames(l, r);
      const known = (n) => names.has(n) || (l.section === 'SETTINGS' ? false : speciesOf(r).includes(n));
      const found = valuesOn(l).flatMap((g) => timesMissing(g.value, known, (n) => isFunction(n, r)).map((t) => ({ from: g.from + t.from, to: g.from + t.to, left: g.from + t.left, right: g.from + t.right })));
      if (!found.length) return null;
      const [t] = found;
      const now = `${l.code.slice(t.left, t.from)}*${l.code.slice(t.to, t.right)}`;
      return { said: `A * is missing: ${l.code.slice(t.left, t.right)} is written ${now}.`, from: t.left, to: t.right,
        fixes: [{ word: found.length > 1 ? `Put in the ${found.length} that are missing on this line` : `Change to ${now}`, edits: found.map((x) => put(r, l, x.from, x.to, '*')), all: 'Put them in on all # lines' }] };
    },

    // A name that is none, by the kind of name it was taken for.
    function unknownName(f, l, r) {
      const { unknown, of } = f.about;
      return unknown && UNKNOWN[of] ? UNKNOWN[of](f, l, r, unknown) : null;
    },
  ];

  /* ---------------------------------------------------------------------
     A name that is none
     --------------------------------------------------------------------- */
  const PROPERTIES = ['D', 'left', 'right', 'mass', 'R', 'Dm', 'De', 'Rm', 'Kd', 'Kdf', 'z', 'a', 'b', 'pe', 'sites', 'per', 'dz0', 'dz1', 'dz2', 'area', 'grams', 'c0', 'c1',
    'Tc', 'Pc', 'omega'];
  const FLAGS = ['fixed', 'immobile', 'mineral', 'exchanger', 'exchange', 'electron', 'surface', 'potential', 'gas', 'drummond', 'activity_water', 'dissolve_only', 'precipitate_only',
    'force_equality'];
  const CONSTANTS = ['K', 'logK', 'dH', 'analytic', 'kf'];
  const FUNCTION_WORDS = wordsOfOthers({ pow: 'power', step: 'heaviside theta unitstep', log10: 'lg logten', exp: 'exponential', max: 'maximum', min: 'minimum', interp: 'interpolate lookup',
    abs: 'fabs absolute', sqrt: 'root squareroot' });

  /** A length in metres, one with its unit after it too. */
  function metres(value) {
    const q = notation().quantityOf(value);
    return q && q.of === 'm1' ? (numberOf(q.number) * q.times) / q.over : numberOf(value);
  }

  /** What other programs set where this one has something else for it: [the names, bare, (value, r) => { said, fixes, line }], `line` what the setting's line becomes, '' to take it out. */
  const ELSEWHERE = [
    [/^(?:longitudinal)?dispersivity(?:l|long)?$|^alpha(?:l)?$|^dispersivitylength$/, (value, r) => {
      const a = metres(value);
      const length = metres(settingOf(r, 'LENGTH') || '1');
      const pe = a > 0 && length > 0 ? tidy(length / a) : '';
      return { said: `How much the flow smears what it carries is given by PECLET, which is LENGTH over the dispersivity${pe ? `: ${tidy(length)}/${tidy(a)} is ${pe}` : ''}.`, line: pe ? `PECLET = ${pe}` : undefined };
    }],
    [/^(?:d|dispersion|dispersioncoefficient|diffusivity|diffusioncoefficient|diffcoeff?|dl|de|dw|dm)$/, (value, r) => {
      const moving = r.of('SPECIES').filter((l) => { const w = checks().wordsOf(l); return !w.some((x) => /^(?:D=.*|fixed|mineral|immobile|exchanger?|surface|potential|electron|gas)$/i.test(x.text)); });
      const v = value.replace(/\s+/g, '');
      return { said: 'Each species has a D of its own, on its line in <SPECIES>: D=1e-9.',
        fixes: moving.length && v ? [{ word: moving.length > 1 ? `Give all ${moving.length} species D=${v}` : `Give ${checks().wordsOf(moving[0])[0].text} D=${v}`,
          edits: moving.map((l) => { const end = l.code.trimEnd().length; return put(r, l, end, end, `  D=${v}`); }), away: true }] : [] };
    }],
    [/^(?:units?)$/, (value) => {
      const u = notation().unitOf(value);
      const now = u && (u.of === 's1' ? timeWord(u) && `TIME_UNIT = ${timeWord(u)}` : concWord(u) && `CONC_UNIT = ${concWord(u)}`);
      return { said: 'The unit of time is TIME_UNIT, and that of the amounts CONC_UNIT.', line: now || undefined };
    }],
    [/^(?:dt|timestep|deltat|dtmax|maxdt|stepsize|step|dtinit|initialstep|h0)$/, () => ({ said: 'The solver chooses its steps by itself, and MAX_STEP is the longest it may take.', name: 'MAX_STEP' })],
    [/^(?:nt|nsteps|numberofsteps|steps|timesteps)$/, () => ({ said: 'The solver chooses its steps by itself: how many is not given.', line: '' })],
    [/^(?:dx|dz|cellsize|cellwidth|deltax|gridsize)$/, (value, r) => {
      const dx = metres(value);
      const length = metres(settingOf(r, 'LENGTH') || '1');
      const n = dx > 0 && length > 0 ? Math.round(length / dx) : 0;
      return { said: `The width of a cell is LENGTH over CELLS${n ? `: ${tidy(length)}/${tidy(dx)} is ${n} cells` : ''}.`, line: n ? `CELLS = ${n}` : undefined };
    }],
    [/^ph$/, (value, r) => {
      const v = numberOf(value);
      const has = speciesOf(r).includes('H+');
      const now = Number.isFinite(v) ? tidy(10 ** -v) : '';
      return { said: `The pH is that of H+, a species like any other${now ? `: pH ${value} is ${now} of it` : ''}.`,
        fixes: has || !now ? [] : [{ word: `Add H+ to <SPECIES>, ${now}`, edits: [speciesAdded(r, [`H+  ${now}`])], away: true }], line: has ? '' : undefined };
    }],
    [/^(?:pe|eh)$/, () => ({ said: 'The pe is that of the electron, a species: e- electron pe=4.' })],
    [/^(?:maxiter|maxiterations|maxsteps|maxnumsteps|maxorder|newtontol(?:erance)?)$/, () => ({ said: 'How the solver goes about it is set under Solver, beside the text; METHOD, RTOL and ATOL may stand here.', line: '' })],
    [/^(?:times|outputtimes?|printtimes?|printstep|outputstep|dtout|tout|outputinterval|saveat)$/, () => ({ said: 'Every step of a run is kept: the times that are drawn are chosen at the charts.', line: '' })],
    [/^(?:t0|tstart|starttime|tinitial|tbegin)$/, () => ({ said: 'A run begins at time 0.', line: '' })],
    [/^(?:title|name|description|author|model|modelname|comment|date|version|project|id)$/, () => ({ said: 'What a text is about is said in a comment, after a #.', comment: true })],
    [/^(?:porevelocity|seepagevelocity|linearvelocity|averagelinearvelocity|vpore)$/, (value, r) => {
      const n = settingOf(r, 'POROSITY');
      return { said: 'VELOCITY is the flow through the whole cross-section: POROSITY times how fast the water itself goes.', line: n ? `VELOCITY = ${n}*${/^[\w.]+$/.test(value) ? value : `(${value})`}` : `VELOCITY = ${value}` };
    }],
  ];

  const timeWord = (u) => ({ 1: 'second', 60: 'minute', 3600: 'hour', 86400: 'day', 31557600: 'year' }[u.times / u.over] || '');
  const concWord = (u) => (u.of === 'm-3 mol1' && u.times / u.over === 1000 ? 'mol/L' : /^kgw?-1 mol1$/.test(u.of) && u.times === u.over ? 'mol/kgw' : '');

  const quoted = (s) => `"${s}"`;

  /** Where a name stands on a line in its expressions, outside the brackets of a species: [{ from, to }]. */
  function placesInValues(l, name) {
    const out = [];
    for (const g of valuesOn(l)) {
      const bare = g.value.replace(/\[[^\]]*\]|\{[^}]*\}/g, (m) => ' '.repeat(m.length));
      for (const m of bare.matchAll(new RegExp(`(^|[^A-Za-z0-9_.])(${escaped(name)})(?![A-Za-z0-9_])`, 'g'))) {
        out.push({ from: g.from + m.index + m[1].length, to: g.from + m.index + m[0].length });
      }
    }
    return out;
  }

  /** A name in a rate, or in an <OUTPUT>, that is none there: a species without its brackets, the letters of physics, another name misspelt, or one never given. */
  function nameInLaw(f, l, r, id) {
    if (/^(?:S|A|SI|SR)_\d+__$/.test(id)) return null;
    const species = speciesOf(r);
    const at = placesInValues(l, id);
    if (!at.length) return null;
    // With its charge, which reads as arithmetic: Fe+2 is Fe and 2 added.
    const whole = species.filter((n) => at.some((p) => l.code.startsWith(n, p.from) && !/^[A-Za-z0-9_(]/.test(l.code.slice(p.from + n.length)))).sort((a, b) => b.length - a.length)[0];
    if (whole) {
      const all = placesInValues(l, whole);
      return swapped(r, l, all.length ? all : at, `${whole} is a species: how much there is of it is written [${whole}].`, `[${whole}]`, `Put brackets round them on all # lines`);
    }
    const power = /^e$/i.test(id) && /^\s*(?:\^|\*\*)\s*(?=\()/.exec(l.code.slice(at[0].to));
    if (power) return swapped(r, l, [{ from: at[0].from, to: at[0].to + power[0].length }], 'e to the power of x is written exp(x).', 'exp');
    const acts = settingOf(r, 'ACTIVITY');
    const said = { T: ['TK', 'T is the temperature: it is written TK, in kelvin, and TC, in °C.'], temp: ['TK', 'The temperature is written TK, in kelvin, and TC, in °C.'],
      temperature: ['TK', 'The temperature is written TK, in kelvin, and TC, in °C.'], time: ['t', 'The time is written t.'],
      R: ['8.314462618', 'R, the gas constant, is written as its number, 8.314 J/(mol K).'], pi: ['3.14159265358979', 'π is written as its number.'], ln2: ['ln(2)', 'The logarithm of 2 is written ln(2).'],
      pH: species.includes('H+') ? [`(-log10(${acts && !/^none$/i.test(acts) ? '{H+}' : '[H+]'}))`, 'The pH is that of H+.'] : null }[Object.keys({ T: 1, temp: 1, temperature: 1, time: 1, R: 1, pi: 1, ln2: 1, pH: 1 }).find((k) => (k.length > 1 ? k.toLowerCase() === id.toLowerCase() : k === id))];
    const given = givenOn(l).map((g) => g.key).filter((k) => !['r', 'rb', 'on', 'order'].includes(k));
    const near = nearest(id, [...new Set([...(l.section === 'REACTIONS' ? given : []), ...parametersOf(r), ...tablesOf(r)])].filter((n) => n !== id));
    if (near && (!said || bare(near) === bare(id))) return swapped(r, l, at, `${quoted(id)} is no name here. Did you mean ${near}?`, near, `Change ${id} to ${near} on all # lines`);
    if (said) return swapped(r, l, at, said[1], said[0]);
    if (l.section !== 'REACTIONS') return { from: at[0].from, to: at[0].to, fixes: [] };
    const end = l.code.trimEnd().length;
    return { said: `${quoted(id)} is given nowhere: a constant stands on the reaction’s line, ${id} = 1, or in <PARAMETERS>. A species is written in brackets, [${id}].`, from: at[0].from, to: at[0].to,
      fixes: [{ word: `Add ${id} = 1 to the line`, mark: '1', edits: [put(r, l, end, end, `, ${id} = 1`)] }] };
  }

  /** What each kind of name that is none is most likely to be: (fault, line, r, the name), as SLIPS have it. */
  const UNKNOWN = {
    setting(f, l, r, name) {
      const m = /^(\s*)([^\s=:]*)\s*[=:]*\s*(.*?)\s*$/.exec(l.code);
      const [, lead, word, value] = m;
      const at = { from: lead.length, to: lead.length + word.length };
      const { SETTINGS } = model();
      // A name that another program has for it says more than one that only looks like it: TIME is TEND, and not TIME_UNIT misspelt.
      const other = ELSEWHERE.find(([names]) => names.test(bare(name)));
      const end = l.code.trimEnd().length;
      if (other) {
        const o = other[1](value, r);
        const fixes = (o.fixes || []).map(({ away, ...fix }) => (away ? { ...fix, edits: [...fix.edits, checks().cut(r, l.line)] } : fix));
        const to = o.name || (o.line || '').split(' ')[0];
        const has = to && r.settings.get(to);
        if (has) o.said += ` It is on line ${has.line} already.`;
        else if (o.name) fixes.push({ word: `Change to ${o.name}`, edits: [put(r, l, at.from, at.to, o.name)] });
        else if (o.line) fixes.push({ word: `Change to ${o.line}`, edits: [put(r, l, at.from, end, o.line)] });
        if (o.comment) fixes.push({ word: 'Make it a comment', edits: [put(r, l, at.from, at.from, '# ')], all: 'Make comments of all #' });
        if (o.line === '' || has) fixes.push(takenOut(r, l));
        return { said: `${quoted(word)} is not a setting. ${o.said}`, ...at, fixes };
      }
      const to = SETTING_WORDS.get(bare(name)) || nearest(name, Object.keys(SETTINGS));
      const has = to && r.settings.get(to);
      if (has) return { said: `${quoted(word)} is not a setting. ${to} is, and is on line ${has.line} already.`, ...at, fixes: [takenOut(r, l)] };
      if (to) return swapped(r, l, [at], `${quoted(word)} is not a setting. Did you mean ${to}?`, to);
      // A constant that some rate reads belongs to the parameters.
      const read = /^[A-Za-z_]\w*$/.test(word) && value && r.lines.some((q) => ['REACTIONS', 'OUTPUT', 'PARAMETERS'].includes(q.section) && !q.header && placesInValues(q, word).length);
      if (!read) return { said: f.said.replace(quoted(name), quoted(word)), ...at, fixes: [] };
      const head = r.lines.find((q) => q.section === 'PARAMETERS' && q.header) || null;
      const last = r.lines[r.lines.length - 1];
      return { said: `${quoted(word)} is not a setting. A constant that the rates read has its line in <PARAMETERS>.`, ...at, gives: `${word} all 1`,
        fixes: [{ word: 'Move it to <PARAMETERS>', edits: [checks().cut(r, l.line), head ? put(r, head, head.raw.length, head.raw.length, `\n${word}  all  ${value}`)
          : put(r, last, last.raw.length, last.raw.length, `\n\n<PARAMETERS>\n${word}  all  ${value}`)] }] };
    },

    value(f, l, r, word) {
      const { setting } = f.about;
      const u = notation().unitOf(word);
      const from = l.code.indexOf(word, l.code.indexOf('=') + 1);
      // A unit of its own kind, and another size: the numbers of the text would have to change with it.
      const other = setting === 'CONC_UNIT' && u && KINDS[u.of] === 'an amount' && !concWord(u) && inModel(u.of, r);
      if (other) return { said: `${f.said} The amounts of the text are in it: 1 ${word} is ${tidy(u.times / u.over / other.size)}.`, from, to: from + word.length, fixes: [] };
      const near = (setting === 'TIME_UNIT' && u && u.of === 's1' && timeWord(u)) || (setting === 'CONC_UNIT' && u && concWord(u))
        || (VALUE_WORDS[setting] || new Map()).get(bare(word)) || nearest(word, model().SETTINGS[setting].of);
      if (near) return swapped(r, l, [{ from, to: from + word.length }], `${f.said} Did you mean ${near}?`, near);
      return { from, to: from + word.length, fixes: [] };
    },

    /** What a name may not hold: a side of an equation with nothing on it, a word that begins with a digit. */
    name(f, l, r, name) {
      const at = namesOn(l).filter((n) => n.text === name);
      if (EQUATIONS.includes(l.section) && /^(?:0|∅|Ø|ø|-|\.)$/.test(name)) {
        const p = /(^|\s|>)(0|∅|Ø|ø|-|\.)(?=\s|,|<|=|$)/.exec(l.code);
        return p && { said: 'A reaction that comes out of nothing, or makes nothing, has nothing on that side of its arrow.', from: p.index + p[1].length, to: p.index + p[0].length,
          fixes: [{ word: `Take the ${name} out`, edits: [put(r, l, p.index + p[1].length, p.index + p[0].length, '')], all: 'Take all # out' }] };
      }
      return at.length ? { from: at[0].from, to: at[0].to, fixes: [] } : null;
    },

    property(f, l, r, key) {
      const w = checks().wordsOf(l).find((x) => x.text.startsWith(`${key}=`));
      const to = PROPERTY_WORDS.has(bare(key)) ? PROPERTY_WORDS.get(bare(key)) : nearest(key, PROPERTIES);
      if (!w || !to) {
        // conc=1: the number by itself, where the line has none.
        const amount = w && to === '' && !checks().wordsOf(l).slice(1).some((x) => /^[-+.\d]/.test(x.text));
        return amount ? swapped(r, l, [w], `The amount a species starts with is the number after its name, without ${key}=.`, w.text.slice(key.length + 1)) : null;
      }
      return swapped(r, l, [{ from: w.from, to: w.from + key.length }], `${quoted(key)} is nothing a species has. Did you mean ${to}?`, to, `Change ${key} to ${to} on all # lines`);
    },

    word(f, l, r, word) {
      const words = checks().wordsOf(l);
      const k = words.findIndex((w, i) => i && w.text === word);
      if (k < 0) return null;
      const at = { from: words[k].from, to: words[k].to };
      const to = FLAG_WORDS.has(bare(word)) ? FLAG_WORDS.get(bare(word)) : nearest(word, FLAGS);
      if (to) return swapped(r, l, [at], `${quoted(word)} is not understood on a species’ line. Did you mean ${to}?`, to, `Change ${word} to ${to} on all # lines`);
      if (FLAG_WORDS.has(bare(word))) {
        return { said: `${quoted(word)} is not needed: a species is dissolved in the water unless its line says otherwise.`, ...at,
          fixes: [{ word: `Take ${quoted(word)} out`, edits: [checks().cutPart(r, l.line, words, k)], all: `Take it out on all # lines` }] };
      }
      // A second number, as small as a diffusivity is.
      const v = numberOf(word);
      if (Number.isFinite(v)) {
        const d = v > 0 && v <= 1e-6 && !words.some((x) => /^D=/i.test(x.text));
        return { said: `The first number is the amount a species starts with, and ${word} is a second.${d ? ' Is it its D?' : ' What else there is to say has its name before it, D=1e-9.'}`, ...at,
          fixes: d ? [{ word: `Change to D=${word}`, edits: [put(r, l, at.from, at.to, `D=${word}`)], all: 'Change it on all # lines' }] : [] };
      }
      // Another species, with its own number or none.
      if (!model().isName(word) || word.includes('=')) return null;
      const starts = words.filter((w, i) => i && model().isName(w.text) && !FLAGS.includes(w.text.toLowerCase()));
      return { said: `A line of <SPECIES> is about one species, and ${quoted(word)} looks like another.`, ...at,
        fixes: [{ word: 'Put each on a line of its own', edits: starts.map((w) => { const before = words[words.indexOf(w) - 1]; return put(r, l, before.to, w.from, '\n'); }) }] };
    },

    species(f, l, r, name) {
      const names = speciesOf(r);
      const near = nearestSpecies(name, names);
      const one = placeOf(l, name);
      const at = [...EQUATIONS, 'SPECIES', 'INITIAL', 'INFLOW', 'OUTPUT'].includes(l.section) ? namesOn(l).filter((n) => n.text === name) : one ? [one] : [];
      const adds = [...EQUATIONS, 'INITIAL', 'INFLOW'].includes(l.section) && [speciesLine(name, l.section, r)];
      const add = adds && { word: `Add ${name} to <SPECIES>`, edits: [speciesAdded(r, adds)], ...(/ 0$/.test(adds[0]) ? { mark: '0' } : {}) };
      const change = near && at.length ? swapped(r, l, at, '', near, `Change ${name} to ${near} on all # lines`).fixes : [];
      if (!change.length && !add) return at.length ? { from: at[0].from, to: at[0].to, fixes: [] } : null;
      return { said: change.length ? `${name} is not in <SPECIES>. Did you mean ${near}?` : `${name} is not in <SPECIES>, where each species has a line.`,
        ...(at.length ? { from: at[0].from, to: at[0].to } : {}), fixes: [...change, ...(add ? [add] : [])], ...(change.length ? {} : { adds }) };
    },

    phase(f, l, r, name) {
      const phases = [...r.of('SPECIES').filter((q) => /\smineral\b/i.test(q.code)), ...r.of('PHASES')].map((q) => checks().wordsOf(q)[0].text);
      const near = nearest(name, [...new Set(phases)]);
      const at = placeOf(l, name);
      return at && { ...(near ? swapped(r, l, [at], `There is no phase ${name}. Did you mean ${near}?`, near) : { from: at.from, to: at.to, fixes: [] }) };
    },

    among(f, l, r, name) {
      const near = nearest(name, f.about.among || []) || (f.about.of === 'data' ? nearestSpecies(name, speciesOf(r)) : '');
      const at = placeOf(l, name);
      return near && at ? swapped(r, l, [at], `${quoted(name)} is no column here. Did you mean ${near}?`, near) : at && { from: at.from, to: at.to, fixes: [] };
    },

    constant(f, l, r, key) {
      const g = givenOn(l).find((x) => x.key === key);
      if (!g) return null;
      if (/^pk(?:a|sp|w)?$/i.test(key) && Number.isFinite(numberOf(g.value))) {
        const now = `logK = ${/^-/.test(g.value) ? g.value.slice(1).trim() : `-${g.value}`}`;
        return { said: `${key} is the logarithm of K with its sign turned: ${now}.`, from: g.at.from, to: g.to, fixes: [{ word: `Change to ${now}`, edits: [put(r, l, g.at.from, g.to, now)], all: 'Change them on all # lines' }] };
      }
      const to = CONSTANT_WORDS.get(bare(key)) || nearest(key, CONSTANTS);
      return to ? swapped(r, l, [g.at], `${quoted(key)} is nothing a relation has. Did you mean ${to}?`, to, `Change ${key} to ${to} on all # lines`) : { from: g.at.from, to: g.to, fixes: [] };
    },

    rate: nameInLaw,
    output: nameInLaw,

    function(f, l, r, name) {
      const at = placeOf(l, name);
      if (!at) return null;
      const near = nearest(name, [...model().RATE_FUNCTIONS.filter((x) => x.length > 2), ...tablesOf(r)]) || FUNCTION_WORDS.get(bare(name));
      return near ? swapped(r, l, [at], `${quoted(name)} is no function, and no <TABLE> has that name. Did you mean ${near}?`, near) : { ...at, fixes: [] };
    },

    /** In <PARAMETERS>, <INITIAL>: one of the names above it, misspelt. */
    place(f, l, r, name) {
      const [at] = placesInValues(l, name);
      if (!at) return null;
      const above = r.of('PARAMETERS').filter((q) => l.section !== 'PARAMETERS' || q.line < l.line).map((q) => checks().wordsOf(q)[0].text);
      const near = nearest(name, [...new Set([...above, ...tablesOf(r)])]);
      return near ? swapped(r, l, placesInValues(l, name), `${quoted(name)} is no name here. Did you mean ${near}?`, near) : { from: at.from, to: at.to, fixes: [] };
    },

    /** In a constant's arithmetic: one of those before it on the line, misspelt. */
    number(f, l, r, name) {
      if (l.section === 'SPECIES') return UNKNOWN.word(f, l, r, name);
      const [at] = placesInValues(l, name);
      if (!at) return null;
      const near = nearest(name, givenOn(l).filter((g) => g.to < at.from).map((g) => g.key));
      if (near) return swapped(r, l, placesInValues(l, name), `${quoted(name)} is no name here. Did you mean ${near}?`, near);
      const its = parametersOf(r).includes(name) && l.section === 'REACTIONS';
      return { ...(its ? { said: `${name} is a parameter of <PARAMETERS>, and a constant on a line may use only numbers, and the constants before it on the line.` } : {}), from: at.from, to: at.to, fixes: [] };
    },
  };
  UNKNOWN.column = UNKNOWN.among;
  UNKNOWN.data = UNKNOWN.among;

  /** The words and the fixes of a fault, from the line it is on; none where the compiler's own are the best there are. */
  function better(fault, r) {
    const f = { ...fault, about: fault.about || {} };
    const l = f.line ? r.lines[f.line - 1] : null;
    for (const slip of l ? SLIPS : [needsSetting, noSpecies]) {
      let got = null;
      try { got = slip(f, l, r); } catch (e) { better.failed.push([slip.name, e]); }
      if (got) return got;
    }
    return {};
  }
  better.failed = [];

  return { findAll, better, standIn, nearest, nearestSpecies, MOST, LONG };
}));

/* ==========================================================================
   RTM.HTML: SLIPS IN AN INPUT FOR PHREEQC, THE RULES

   PHREEQC reads much without a word that was meant otherwise. It stops at a
   comma, so that Ca 1,5 is Ca 1 to it. A line it does not know under a
   SOLUTION it takes for an element, so that a misspelt keyword puts all that
   follows it into the water above; and an element that the database does not
   have it leaves out of the water, with a warning. This looks an input
   through for these before it is run. Nothing here keeps PHREEQC from an
   input: it says what PHREEQC makes of a line, and offers another way to
   write it.

     namesOf(text)          what a database, or an input of its own, names:
                            { elements, phases, sites }
     slips(text, { names, database })
                            what there is to say of an input, in the order of
                            its lines: [{ kind, line, from, to, said, fixes }],
                            line 0 for the text as a whole. names: the
                            database's, without which no element and no phase
                            is looked up; database: what it is called
     allPoints(list)        one fix that writes every plain decimal comma of
                            them with a point, or null where there are not two
     columns(table, used)   the same of a table's columns that an input asks
                            for: [{ name, said, fixes }], a fix with `table`
     pointed(table, fix)    the table with such a fix made
     told(warned, { names, database })
                            what PHREEQC warned of itself, in plain words and
                            each thing once: { list, retried }, list the same
                            [{ said, times, first }] as it is given, and
                            retried those of them that say it looked for the
                            answer once more, which is no fault of the input
     lacks(warned)          whether they say that a mineral the input asks for
                            is not in the database
     refused(message)       what PHREEQC said of an input it did not run,
                            without the words that only say that it did not

   A fix is { word, edits }, as RtmChecks' are: what its button says, and the
   places of the text it changes, each { line, from, to, insert, was }.

   What is not looked at: comments, titles, the description after a keyword's
   number, the lines of a BASIC program, and what a batch fills in, {name}.

   rtm/tests/test-pqcheck.js asks PHREEQC itself what it makes of each slip,
   and of each line put right.

   No page in it. One global, RtmPqCheck.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmPqCheck = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------------------------------------------------------------------
     PHREEQC's words
     --------------------------------------------------------------------- */

  /** The keywords a reader writes, which are what a misspelt one may be. */
  const USUAL = ['SOLUTION', 'SOLUTION_SPREAD', 'SOLUTION_SPECIES', 'SOLUTION_MASTER_SPECIES', 'EQUILIBRIUM_PHASES', 'PHASES',
    'REACTION', 'REACTION_TEMPERATURE', 'REACTION_PRESSURE', 'INCREMENTAL_REACTIONS', 'KINETICS', 'RATES', 'MIX', 'GAS_PHASE',
    'GAS_BINARY_PARAMETERS', 'SOLID_SOLUTIONS', 'EXCHANGE', 'EXCHANGE_SPECIES', 'EXCHANGE_MASTER_SPECIES', 'SURFACE',
    'SURFACE_SPECIES', 'SURFACE_MASTER_SPECIES', 'TRANSPORT', 'ADVECTION', 'INVERSE_MODELING', 'SELECTED_OUTPUT', 'USER_PUNCH',
    'USER_PRINT', 'USER_GRAPH', 'CALCULATE_VALUES', 'NAMED_EXPRESSIONS', 'ISOTOPES', 'ISOTOPE_RATIOS', 'ISOTOPE_ALPHAS', 'PITZER',
    'SIT', 'LLNL_AQUEOUS_MODEL_PARAMETERS', 'KNOBS', 'PRINT', 'TITLE', 'DATABASE', 'SAVE', 'USE', 'COPY', 'DELETE', 'DUMP',
    'RUN_CELLS', 'END'];
  /** What PHREEQC takes besides: what it writes itself, what changes a thing that is there, and what few have met. */
  const OTHERS = ['MEAN_GAMMAS', 'INCLUDE$', 'POLYMER', 'RATE_PARAMETERS_PK', 'RATE_PARAMETERS_SVD', 'RATE_PARAMETERS_HERMANSKA',
    'SOLUTION_MODIFY', 'EQUILIBRIUM_PHASES_MODIFY', 'EXCHANGE_MODIFY', 'SURFACE_MODIFY', 'KINETICS_MODIFY', 'GAS_PHASE_MODIFY',
    'SOLID_SOLUTIONS_MODIFY', 'REACTION_MODIFY', 'REACTION_TEMPERATURE_MODIFY', 'REACTION_PRESSURE_MODIFY',
    'SOLUTION_RAW', 'EQUILIBRIUM_PHASES_RAW', 'EXCHANGE_RAW', 'SURFACE_RAW', 'KINETICS_RAW', 'GAS_PHASE_RAW', 'SOLID_SOLUTIONS_RAW',
    'REACTION_RAW', 'MIX_RAW', 'REACTION_TEMPERATURE_RAW', 'REACTION_PRESSURE_RAW',
    'SOLUTION_MIX', 'EQUILIBRIUM_PHASES_MIX', 'EXCHANGE_MIX', 'SURFACE_MIX', 'KINETICS_MIX', 'GAS_PHASE_MIX', 'SOLID_SOLUTIONS_MIX'];
  /** PHREEQC's other names for them, each with the usual one. */
  const ALSO = new Map([
    ['EOF', 'END'], ['PURE_PHASES', 'EQUILIBRIUM_PHASES'], ['PURE', 'EQUILIBRIUM_PHASES'], ['EQUILIBRIUM', 'EQUILIBRIUM_PHASES'],
    ['EQUILIBRIA', 'EQUILIBRIUM_PHASES'], ['EQUILIBRIUM_PHASE', 'EQUILIBRIUM_PHASES'], ['SOLID_SOLUTION', 'SOLID_SOLUTIONS'],
    ['SOLID_SOLUTION_MODIFY', 'SOLID_SOLUTIONS_MODIFY'], ['SELECT_OUTPUT', 'SELECTED_OUTPUT'], ['SELECTED_OUT', 'SELECTED_OUTPUT'],
    ['SELECT_OUT', 'SELECTED_OUTPUT'], ['DEBUG', 'KNOBS'], ['COMMENT', 'TITLE'], ['INCREMENTAL', 'INCREMENTAL_REACTIONS'],
    ['SOLUTION_S', 'SOLUTION_SPREAD'], ['SPREAD_SOLUTION', 'SOLUTION_SPREAD'], ['REACTION_PRESSURES', 'REACTION_PRESSURE'],
    ['LLNL_AQUEOUS_MODEL', 'LLNL_AQUEOUS_MODEL_PARAMETERS'], ['NAMED_ANALYTICAL_EXPRESSION', 'NAMED_EXPRESSIONS'],
    ['NAMED_ANALYTICAL_EXPRESSIONS', 'NAMED_EXPRESSIONS'], ['NAMED_LOG_K', 'NAMED_EXPRESSIONS'],
    ['MIX_SOLUTION', 'SOLUTION_MIX'], ['MIX_EXCHANGE', 'EXCHANGE_MIX'], ['MIX_GAS_PHASE', 'GAS_PHASE_MIX'],
    ['MIX_KINETICS', 'KINETICS_MIX'], ['MIX_EQUILIBRIUM_PHASES', 'EQUILIBRIUM_PHASES_MIX'],
    ['MIX_EQUILIBRIUM_PHASE', 'EQUILIBRIUM_PHASES_MIX'], ['EQUILIBRIUM_PHASE_MIX', 'EQUILIBRIUM_PHASES_MIX'],
    ['MIX_SOLID_SOLUTIONS', 'SOLID_SOLUTIONS_MIX'], ['MIX_SOLID_SOLUTION', 'SOLID_SOLUTIONS_MIX'],
    ['SOLID_SOLUTION_MIX', 'SOLID_SOLUTIONS_MIX'], ['MIX_SURFACE', 'SURFACE_MIX'],
  ]);
  const KEYWORDS = new Set([...USUAL, ...OTHERS, ...ALSO.keys()]);
  /** The block a word starts, by its usual name; null where it is no keyword. PHREEQC takes them in any case. */
  function keyword(word) {
    const w = word.toUpperCase();
    return KEYWORDS.has(w) ? ALSO.get(w) || w : null;
  }

  /** Blocks of BASIC programs, whose lines start with their numbers. */
  const BASIC = new Set(['RATES', 'USER_PUNCH', 'USER_PRINT', 'USER_GRAPH', 'CALCULATE_VALUES']);
  /** Blocks in which nothing is a number to be looked at: programs, text, and what names other blocks. */
  const NO_NUMBERS = new Set([...BASIC, 'TITLE', 'SELECTED_OUTPUT', 'PRINT', 'DUMP', 'SAVE', 'USE', 'COPY', 'DELETE', 'END', 'DATABASE',
    'INCLUDE$', ...OTHERS.filter((k) => k.endsWith('_RAW'))]);
  /** Where one number after another may be meant, so that 25,50 may be two of them. */
  const LISTS = new Set(['REACTION', 'REACTION_TEMPERATURE', 'REACTION_PRESSURE']);
  const LIST_OPTION = /^-(steps?|parms|lengths?|disp|dispersivit|uncertaint|balances|analytic|a_e|gamma|vm|dw|viscosity|millero|times)/i;
  /** And where they can be nothing else: cells, and the numbers of solutions. */
  const COUNTS = /^-(cells?|punch_cells|print_cells|solutions?|shifts)$/i;

  /** What SOLUTION takes without a hyphen, in any case; anything else at the start of a line is an element to it. */
  const SETTINGS = new Set(['temp', 'temperature', 'dens', 'density', 'unit', 'units', 'redox', 'ph', 'pe', 'isotope',
    'isotope_uncertainty', 'uncertainty', 'uncertainties', 'water', 'pressure', 'press', 'potential']);
  /** And what a SOLUTION_SPREAD heads its columns with besides. */
  const HEADINGS = new Set([...SETTINGS, 'number', 'description', 'solution']);
  /** Units in which a mass is given, so that a formula it is a mass of has to be named. */
  const MASS = /^(?:[mu]?g|pp[mbt])(?:\/|$)/i;

  /** The units PHREEQC takes, which it goes by the beginning of: mmol/L, mmoles/liter, mg/kgwater. */
  const UNIT = /^(?:(?:milli|micro|[mu])?(?:mol(?:es?)?|g|grams?|eq[a-z]*)\/(?:l|kgs|kgw|kgh2o)|pp[mbt](?![a-z]))/i;
  /** One that says of what and not per what: mg, and mM, which says both in another way. */
  const ALONE = /^[mu\u00b5\u03bc]?(?:mol|eq|g|M)$/;
  /** Per cubic metre is a thousandth of per litre. */
  const PER_M3 = new Map([['kg', 'g'], ['g', 'mg'], ['mg', 'ug'], ['mol', 'mmol'], ['mmol', 'umol'], ['eq', 'meq'], ['meq', 'ueq']]);
  /** The ways to write a unit that PHREEQC does not take: none where it has none such; null where it takes it as it is. */
  function unitFor(text, per) {
    if (UNIT.test(text)) return null;
    const u = text.replace(/\s+/g, '').replace(/[\u00b5\u03bc]/g, 'u').replace(/[.*\u00b7]?(l|kg|dm3|m3)\^?-1$/i, '/$1').replace(/^mval(?=\/)/i, 'meq')
      .replace(/^([mu]?)M$/, '$1mol/L').replace(/^([mu]?mol)s\//i, '$1/').replace(/\/(?:dm3|dm\u00b3)$/i, '/L');
    const m3 = /^([a-z]+)\/m(?:3|\u00b3)$/i.exec(u);
    const ways = m3 ? [`${PER_M3.get(m3[1].toLowerCase())}/L`] : /^[mu]?(?:mol|g|eq)$/i.test(u) ? (per ? [`${u}/${per}`] : [`${u}/kgw`, `${u}/L`])
      : /\/kg$/i.test(u) ? [`${u}w`, `${u}s`] : [u.replace(/\/kg_?water$/i, '/kgw').replace(/\/kg_?(?:solution|soln)$/i, '/kgs')];
    return ways.filter((x) => UNIT.test(x));
  }

  /* ---------------------------------------------------------------------
     An input's lines
     --------------------------------------------------------------------- */

  /**
   * PHREEQC's own lines of a text, each { words, line, from, to }: its words,
   * each { text, line, from, to } with where it stands. '#' starts a comment,
   * ';' ends a line, and one that ends with a backslash goes on in the next.
   */
  function read(text) {
    const raw = String(text).split('\n');
    const out = [];
    let open = null;
    raw.forEach((r, i) => {
      const hash = r.indexOf('#');
      let code = (hash < 0 ? r : r.slice(0, hash)).replace(/\s+$/, '');
      const goesOn = code.endsWith('\\');
      if (goesOn) code = code.slice(0, -1);
      let at = 0;
      for (const part of code.split(';')) {
        const words = [...part.matchAll(/\S+/g)].map((m) => ({ text: m[0], line: i + 1, from: at + m.index, to: at + m.index + m[0].length }));
        const l = open || { words: [], raw: i, from: at, to: at + part.length };
        l.words.push(...words);
        if (!open) out.push(l);
        open = null;
        at += part.length + 1;
      }
      if (goesOn) open = out[out.length - 1];
    });
    return { raw, lines: out };
  }

  /** One place of the text changed. */
  const put = (r, line, from, to, insert) => ({ line, from, to, insert, was: r.raw[line - 1].slice(from, to) });
  const over = (r, word, insert) => put(r, word.line, word.from, word.to, insert);

  /** "a", "a and b", "a, b and c". */
  const listed = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

  /** How many letters differ between two words, a pair of neighbours in the wrong order counted once; more than `most` is most + 1. */
  function distance(a, b, most) {
    if (Math.abs(a.length - b.length) > most) return most + 1;
    let last = null;
    let row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) {
        next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], last[j - 2] + 1);
      }
      last = row;
      row = next;
    }
    return Math.min(row[b.length], most + 1);
  }

  /* ---------------------------------------------------------------------
     Numbers
     --------------------------------------------------------------------- */

  /** Whether a word starts as a number does, whatever becomes of it. */
  const isNumber = (word) => /^[-+]?[.,]?\d/.test(word);
  const DECIMAL = /^([-+]?)(\d*),(\d+)((?:[eEdD][-+]?\d+)?)$/;
  const THOUSANDS = /^[-+]?[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/;
  const THOUSANDS_AND_COMMA = /^[-+]?[1-9]\d{0,2}(?:\.\d{3})+,\d+$/;
  const SEVERAL = /^[-+]?\d+(?:\.\d+)?(?:,[-+]?\d+(?:\.\d+)?)+$/;

  /**
   * What a number with a comma in it may be: { reads, point, thousand, list },
   * reads what PHREEQC makes of it; null where it is not one.
   */
  function commaOf(word) {
    const reads = /^[-+]?[\d.]*/.exec(word)[0];
    const d = DECIMAL.exec(word);
    if (d) {
      return { reads: d[2] ? reads : '', point: `${d[1]}${d[2] || '0'}.${d[3]}${d[4]}`,
        thousand: THOUSANDS.test(word) ? word.replace(/,/g, '') : '', list: d[2] && !d[4] ? word.replace(',', ' ') : '' };
    }
    if (THOUSANDS_AND_COMMA.test(word)) return { reads, point: word.replace(/\./g, '').replace(',', '.'), thousand: '', list: '' };
    if (THOUSANDS.test(word)) return { reads, point: '', thousand: word.replace(/,/g, ''), list: word.includes('.') ? '' : word.replace(/,/g, ' ') };
    if (SEVERAL.test(word)) return { reads, point: '', thousand: '', list: word.replace(/,/g, ' ') };
    return null;
  }

  /** The numbers of a line that have a comma in them, as one thing to say. */
  function commas(r, block, words) {
    const found = words.map((w) => ({ w, c: commaOf(w.text) })).filter((x) => x.c);
    if (!found.length) return null;
    const first = words[0].text;
    const counts = COUNTS.test(first);
    const many = found.length > 3;
    const write = (pick) => ({ word: many ? 'Write them with a point' : `Write ${listed(found.map((x) => pick(x.c)))}`,
      edits: found.map((x) => over(r, x.w, pick(x.c))) });
    const fixes = [];
    if (found.length === 1) {
      const { c } = found[0];
      // One number after another may be meant only where they are asked for, and where there is not another beside it.
      const alone = words.filter((w) => isNumber(w.text)).length < 2;
      const list = counts || (LISTS.has(block) && isNumber(first)) || LIST_OPTION.test(first);
      if (c.point && !counts) fixes.push(write((x) => x.point));
      if (c.thousand) fixes.push(write((x) => x.thousand));
      if (c.list && (!c.point || (list && alone))) fixes.push(write((x) => x.list));
    } else {
      const pick = (c) => (counts ? c.list : c.point) || c.thousand || c.list;
      if (found.every((x) => pick(x.c))) fixes.push(write(pick));
    }
    const plain = fixes.length === 1 && !counts && found.every((x) => x.c.point && !x.c.thousand);
    if (plain) fixes[0].plain = true;
    const last = found[many ? 0 : found.length - 1].w;
    const reads = found.map((x) => x.c.reads);
    return { kind: 'comma', line: found[0].w.line, from: found[0].w.from, to: last.line === found[0].w.line ? last.to : found[0].w.to,
      said: many ? `PHREEQC stops at the comma of ${found[0].w.text}, and of ${found.length - 1} numbers more on this line, and reads ${reads[0] || 'no number'}.`
        : `PHREEQC stops at the comma of ${listed(found.map((x) => x.w.text))}, and reads ${reads.every(Boolean) ? listed(reads) : 'no number'}.`,
      fixes };
  }

  /* ---------------------------------------------------------------------
     Keywords
     --------------------------------------------------------------------- */

  const squeeze = (s) => s.toUpperCase().replace(/[-_]/g, '');
  const JOINED = new Map(USUAL.filter((k) => k.includes('_')).map((k) => [squeeze(k), k]));
  const NEAR = [...USUAL, ...[...ALSO.keys()].filter((k) => k !== 'EOF')];
  /** Whether what follows a word is what follows a keyword: nothing, or a number or a range of them, and maybe a description. */
  const asAfterKeyword = (words) => !words.length || /^\d+(?:-\d+)?$/.test(words[0].text);

  /**
   * The keyword that a line's first words may have been meant for:
   * { n, keyword, insert, joined, glued }, n of the words written `insert`;
   * null where they are one, or near none.
   */
  function meant(words, inTitle) {
    const first = words[0].text;
    const own = keyword(first);
    const capitals = (s) => s === s.toUpperCase();
    // SELECTED OUTPUT, or SELECTED-OUTPUT; and SOLUTION SPECIES, which is a SOLUTION with a description to PHREEQC.
    for (let n = Math.min(4, words.length); n; n--) {
      const some = words.slice(0, n).map((w) => w.text);
      if (!some.every((s) => /^[A-Za-z][A-Za-z_-]*$/.test(s))) continue;
      const k = JOINED.get(squeeze(some.join('')));
      if (!k || (n === 1 && own)) continue;
      const rest = words.slice(n);
      if (!some.every(capitals) && (own || inTitle || !asAfterKeyword(rest))) continue;
      if (inTitle && !(rest.length === 0 || (rest.length === 1 && asAfterKeyword(rest)))) continue;
      // PHREEQC knows EQUILIBRIUM alone: only a number after PHASES is lost.
      if (own === k && !(rest.length && asAfterKeyword(rest) && rest[0].text !== '1')) continue;
      return { n, keyword: k, insert: k, joined: true, own };
    }
    if (own || !/^[A-Za-z]/.test(first)) return null;
    const rest = words.slice(1);
    // SOLUTION1
    const glued = /^([A-Za-z_]*[A-Za-z])[_-]?(\d+(?:-\d+)?)$/.exec(first);
    if (glued && keyword(glued[1]) && capitals(first) && (!inTitle || !rest.length)) {
      return { n: 1, keyword: keyword(glued[1]), insert: `${glued[1]} ${glued[2]}`, glued: true };
    }
    if (!/^[A-Za-z][A-Za-z_-]*$/.test(first)) return null;
    const long = first.length >= 8;
    if (!capitals(first) && (!long || inTitle || !asAfterKeyword(rest))) return null;
    if ((!long || inTitle) && !(rest.length === 0 || (asAfterKeyword(rest) && (!inTitle || rest.length === 1)))) return null;
    const w = first.toUpperCase().replace(/-/g, '_');
    if (w.length < 3) return null;
    let best = null;
    for (const k of NEAR) {
      // A short word is a letter from many others: only one put in, left out, or changed places with its neighbour.
      const most = Math.min(w.length, k.length) >= 8 ? 2 : 1;
      const d = distance(w, k, most);
      if (d > most || (k.length < 5 && w.length === k.length && [...w].sort().join('') !== [...k].sort().join(''))) continue;
      const at = d + (w[0] === k[0] ? 0 : 0.5);
      if (!best || at < best.at) best = { at, k };
    }
    return best ? { n: 1, keyword: ALSO.get(best.k) || best.k, insert: ALSO.get(best.k) || best.k } : null;
  }

  /** What there is to say of a line whose first words are no keyword but may have been meant for one. */
  function misspelt(r, words, m, block) {
    const last = words[m.n - 1];
    const was = words.slice(0, m.n).map((w) => w.text).join(' ');
    const said = m.joined && m.own === m.keyword
      ? `PHREEQC reads ${words[0].text} for the keyword and not the ${words[m.n].text} after it: ${m.keyword} is one word.`
      : m.joined && m.own ? `PHREEQC reads ${was} as ${m.own}: the keyword is one word, ${m.keyword}.`
        : `${was} is no keyword of PHREEQC’s, which ${block && block !== 'END' ? `reads it, and what follows it, as a part of ${block} above`
          : 'leaves out what follows it'}. Is ${m.insert} meant?`;
    const edits = words[0].line === last.line ? [put(r, words[0].line, words[0].from, last.to, m.insert)] : [];
    return { kind: 'keyword', line: words[0].line, from: words[0].from, to: words[0].line === last.line ? last.to : words[0].to, said,
      fixes: edits.length ? [{ word: `Write ${m.insert}`, edits }] : [] };
  }

  /* ---------------------------------------------------------------------
     Names: elements and phases
     --------------------------------------------------------------------- */

  /** An element or a valence state as PHREEQC compares them: S(+6) is S(6), CA is Ca. */
  const same = (name) => name.replace(/\(\+/g, '(').toLowerCase();

  /** What a text names, a database up to its first END, or (whole) an input to its own. */
  function namesOf(text, whole = false) {
    const elements = new Map();
    const phases = new Map();
    const sites = new Set();
    let block = '';
    let before = '';
    for (const rawLine of String(text).split(/\r\n|\r|\n/)) {
      const hash = rawLine.indexOf('#');
      const code = hash < 0 ? rawLine : rawLine.slice(0, hash);
      for (const part of code.includes(';') ? code.split(';') : [code]) {
        const m = /\S+/.exec(part);
        if (!m) continue;
        const word = m[0];
        const key = word.length > 2 ? keyword(word) : null;
        if (key) {
          if (key === 'END' && !whole) return { elements, phases, sites };
          block = key;
          before = '';
        } else if (block === 'SOLUTION_MASTER_SPECIES') elements.set(same(word), word.replace(/\(\+/g, '('));
        else if (block === 'EXCHANGE_MASTER_SPECIES' || block === 'SURFACE_MASTER_SPECIES') sites.add(same(word));
        else if (block === 'PHASES' && word[0] !== '-') {
          // A phase is what stands on the line before its reaction.
          if (!part.includes('=')) before = word;
          else if (before) { phases.set(before.toLowerCase(), before); before = ''; }
        }
      }
    }
    return { elements, phases, sites };
  }

  /*
    What a laboratory calls a thing, and how a database writes it: the states
    tried in turn, the first that the database has; and the formula a mass is
    then of. Alkalinity first where it is what is nearly always measured.
  */
  const CARBON = ['C(4)', 'C'];
  const CALLED = new Map([
    ['CO3', [CARBON, 'CO3']], ['HCO3', [CARBON, 'HCO3', true]], ['CO2', [CARBON, 'CO2']], ['H2CO3', [CARBON, 'H2CO3']],
    ['DIC', [CARBON, '']], ['TIC', [CARBON, '']],
    ['SO4', [['S(6)', 'S'], 'SO4']], ['HSO4', [['S(6)', 'S'], 'HSO4']], ['SO3', [['S(4)', 'S'], 'SO3']],
    ['HS', [['S(-2)', 'S'], 'HS']], ['H2S', [['S(-2)', 'S'], 'H2S']],
    ['NO3', [['N(5)', 'N'], 'NO3']], ['NO2', [['N(3)', 'N'], 'NO2']], ['NH4', [['N(-3)', 'Amm', 'N'], 'NH4']], ['NH3', [['N(-3)', 'Amm', 'N'], 'NH3']],
    ['PO4', [['P(5)', 'P'], 'PO4']], ['HPO4', [['P(5)', 'P'], 'HPO4']], ['H2PO4', [['P(5)', 'P'], 'H2PO4']],
    ['SIO2', [['Si', 'Si(4)'], 'SiO2']], ['H4SIO4', [['Si', 'Si(4)'], 'H4SiO4']], ['SIO4H4', [['Si', 'Si(4)'], 'H4SiO4']],
    ['O2', [['O(0)'], 'O2']], ['DO', [['O(0)'], 'O2']], ['H2', [['H(0)'], 'H2']], ['CH4', [['C(-4)', 'Mtg'], 'CH4']], ['N2', [['N(0)', 'Ntg'], 'N2']],
    ['BO3', [['B', 'B(3)'], 'BO3']], ['H3BO3', [['B', 'B(3)'], 'H3BO3']], ['B(OH)3', [['B', 'B(3)'], 'H3BO3']], ['B(OH)4', [['B', 'B(3)'], '']],
    ['ASO4', [['As(5)', 'As'], 'AsO4']], ['ASO3', [['As(3)', 'As'], 'AsO3']], ['CRO4', [['Cr(6)', 'Cr'], 'CrO4']], ['SEO4', [['Se(6)', 'Se'], 'SeO4']],
    ['SEO3', [['Se(4)', 'Se'], 'SeO3']], ['UO2', [['U(6)', 'U'], 'UO2']], ['MOO4', [['Mo', 'Mo(6)'], 'MoO4']], ['VO4', [['V(5)', 'V'], 'VO4']],
    ['WO4', [['W', 'W(6)'], 'WO4']], ['IO3', [['I(5)', 'I'], 'IO3']], ['ALOH4', [['Al', 'Al(3)'], '']], ['AL(OH)4', [['Al', 'Al(3)'], '']],
    ['CI', [['Cl'], '']], ['AI', [['Al'], '']], ['ALK', [['Alkalinity'], '']], ['TALK', [['Alkalinity'], '']], ['TA', [['Alkalinity'], '']], ['ALKALI', [['Alkalinity'], '']],
    ['CALCIUM', [['Ca'], '']], ['MAGNESIUM', [['Mg'], '']], ['SODIUM', [['Na'], '']], ['POTASSIUM', [['K'], '']], ['IRON', [['Fe'], '']],
    ['MANGANESE', [['Mn'], '']], ['ALUMINIUM', [['Al'], '']], ['ALUMINUM', [['Al'], '']], ['STRONTIUM', [['Sr'], '']], ['BARIUM', [['Ba'], '']],
    ['LITHIUM', [['Li'], '']], ['SILICON', [['Si'], '']], ['SILICA', [['Si'], 'SiO2']], ['BORON', [['B'], '']], ['ZINC', [['Zn'], '']],
    ['COPPER', [['Cu'], '']], ['LEAD', [['Pb'], '']], ['NICKEL', [['Ni'], '']], ['CADMIUM', [['Cd'], '']], ['URANIUM', [['U'], '']],
    ['CHLORIDE', [['Cl', 'Cl(-1)'], '']], ['FLUORIDE', [['F'], '']], ['BROMIDE', [['Br'], '']], ['IODIDE', [['I', 'I(-1)'], '']],
    ['SULFATE', [['S(6)', 'S'], 'SO4']], ['SULPHATE', [['S(6)', 'S'], 'SO4']], ['SULFIDE', [['S(-2)', 'S'], 'H2S']], ['SULPHIDE', [['S(-2)', 'S'], 'H2S']],
    ['NITRATE', [['N(5)', 'N'], 'NO3']], ['NITRITE', [['N(3)', 'N'], 'NO2']], ['AMMONIUM', [['N(-3)', 'Amm', 'N'], 'NH4']],
    ['PHOSPHATE', [['P(5)', 'P'], 'PO4']], ['CARBONATE', [CARBON, 'CO3']], ['BICARBONATE', [CARBON, 'HCO3', true]], ['OXYGEN', [['O(0)'], 'O2']],
  ]);
  const ROMAN = new Map(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'].map((s, i) => [s, i + 1]));

  /** The ways a database may write what was called `name`: [{ write, as }], the likeliest first; none where nothing is near. */
  function elementFor(name, names) {
    const has = (x) => names.elements.get(same(x)) || '';
    const out = [];
    const add = (write, as = '') => { if (write && !out.some((o) => o.write === write)) out.push({ write, as }); return !!write; };
    const capital = name[0].toUpperCase() + name.slice(1);
    if (capital !== name) add(has(capital));
    // As it is, and without its charge: SO4-2, SO4--, and SO42-, whose 2 is the charge's.
    const bare = name.replace(/[-+]+\d*$/, '');
    const called = [name, bare, bare === name ? name : bare.replace(/\d$/, '')].map((f) => CALLED.get(f.toUpperCase())).find(Boolean);
    if (called) {
      const [states, as, alkalinity] = called;
      if (alkalinity) add(has('Alkalinity'), as);
      add(states.map(has).find(Boolean), as);
      return out;
    }
    // An element with a charge or a valence state, however it is written: Fe+3, Fe3, Fe3+, Fe(III), FeIII, S-2, Ca++.
    const el = /^([A-Za-z][a-z]?)(?:\(?([-+]?\d+)\)?|\(?(\d+)([-+])\)?|\(?([IV]+)\)?|(\++|-+))$/.exec(name)
      || /^([A-Za-z][a-z]?)\(.*\)$/.exec(name);
    if (el) {
      const e = el[1][0].toUpperCase() + el[1].slice(1);
      const v = el[2] !== undefined ? Number(el[2]) : el[3] !== undefined ? Number(`${el[4]}${el[3]}`) : el[5] ? ROMAN.get(el[5])
        : el[6] ? (el[6][0] === '-' ? -1 : 1) * el[6].length : NaN;
      // Its state where the database has it, and else the element, of which it is the only one.
      if (!add(has(`${e}(${v})`))) add(has(e));
    }
    // Alkalinty: a letter or two from a longer name.
    if (!out.length && name.length >= 5) {
      const w = same(name);
      const most = w.length >= 8 ? 2 : 1;
      const near = [...names.elements].map(([k, write]) => [distance(w, k, most), write]).filter(([d]) => d <= most).sort((a, b) => a[0] - b[0]);
      if (near.length) add(near[0][1]);
    }
    return out;
  }

  /** The phases of a database that a name may have been meant for, the nearest first, three at the most. */
  function phasesFor(name, names) {
    const w = name.toLowerCase();
    const gas = names.phases.get(`${w}(g)`);
    if (gas) return [gas];
    const most = w.length >= 8 ? 2 : w.length >= 4 ? 1 : 0;
    const near = [];
    for (const [k, write] of names.phases) {
      const d = distance(w, k, most);
      if (d <= most) near.push([d, write]);
      // Fe(OH)3 where the database has Fe(OH)3(a).
      else if (w.length >= 4 && k.startsWith(`${w}(`)) near.push([1.5, write]);
    }
    return near.sort((a, b) => a[0] - b[0]).slice(0, 3).map(([, write]) => write);
  }

  /* ---------------------------------------------------------------------
     The slips
     --------------------------------------------------------------------- */

  const SECTION = /^\s*<(SETTINGS|SPECIES|EQUILIBRIUM|REACTIONS|PARAMETERS|INITIAL|BOUNDARY|DATA)\b/i;

  /** What there is to say of an input for PHREEQC: see the head of this file. */
  function slips(text, { names = null, database = 'the database' } = {}) {
    const r = read(text);
    const out = [];
    const own = names ? namesOf(text, true) : null;
    // What an INCLUDE$ brings may define anything.
    const known = names && !r.lines.some((l) => l.words.length && keyword(l.words[0].text) === 'INCLUDE$') ? {
      elements: new Map([...names.elements, ...own.elements]),
      phases: new Map([...names.phases, ...own.phases]),
      sites: new Set([...names.sites, ...own.sites]),
    } : null;
    const head = r.raw.findIndex((l) => SECTION.test(l));
    if (head >= 0) {
      return [{ kind: 'model', line: head + 1, from: 0, to: r.raw[head].length, fixes: [],
        said: 'This is a model text of the page’s, not an input of PHREEQC’s: it belongs in the model text.' }];
    }

    let block = null;
    let units = '';
    let columns = null;       // a SOLUTION_SPREAD's headings, null until they are read
    let astray = null;        // lines that stand under no keyword
    for (const l of r.lines) {
      const { words } = l;
      if (!words.length) continue;
      const first = words[0].text;
      const m = !BASIC.has(block) || !/^\d/.test(first) ? meant(words, block === 'TITLE') : null;
      const key = keyword(first);
      if (key || m) {
        astray = null;
        if (m) out.push(misspelt(r, words, m, block));
        block = m ? m.keyword : key;
        units = '';
        columns = null;
        continue;
      }
      if (!block || block === 'END') {
        // One thing to say of all of them, however many there are.
        if (!astray) { astray = { kind: 'astray', line: words[0].line, from: words[0].from, to: l.to, after: block, lines: [] }; out.push(astray); }
        if (astray.lines[astray.lines.length - 1] !== words[0].line) astray.lines.push(words[0].line);
        continue;
      }
      if (block === 'SOLUTION') {
        const set = first.replace(/^-/, '').toLowerCase();
        if (/^units?(?:[=:]|$)/.test(set)) units = (words.slice(1).find((w) => !/^[=:]$/.test(w.text)) || { text: set.replace(/^units?[=:]?/, '') }).text;
        const e = equals(r, words);
        if (e) { out.push(e); continue; }
        const isElement = first[0] !== '-' && !SETTINGS.has(set);
        if (known && isElement) out.push(...elements(r, words, { known, database, units }));
        // PHREEQC takes a word it does not know after an amount for the phase that the amount is to hold.
        const ofAll = /^units?$/.test(set) && words[1] ? unit(r, words[1], words[words.length - 1], '') : null;
        if (ofAll && ofAll.ways[0]) [units] = ofAll.ways;
        const u = ofAll || (isElement ? amountUnit(r, words, units) : null);
        const by = !u && known && (isElement || set === 'ph' || set === 'pe') ? heldBy(words) : null;
        const p = by ? phase(r, by, known, database, 'PHREEQC will not run the input') : null;
        if (u || p) out.push(u || p);
      } else if (block === 'SOLUTION_SPREAD') {
        if (first[0] === '-') {
          const u = /^-units?$/i.test(first) && words[1] ? unit(r, words[1], words[words.length - 1], '') : null;
          if (u) out.push(u);
          continue;
        }
        const cells = cellsOf(r, l);
        if (!columns) {
          columns = cells.map((c) => c.text);
          if (known) {
            for (const c of cells) {
              if (c.text && !HEADINGS.has(c.text.toLowerCase())) out.push(...elements(r, [c], { known, database, units: '' }));
            }
          }
          continue;
        }
        const numbers = cells.filter((c, k) => c.text && !/^description$/i.test(columns[k] || ''));
        const c = numbers.length ? commas(r, block, numbers) : null;
        if (c) out.push(c);
        continue;
      } else if (block === 'SELECTED_OUTPUT') {
        out.push(...asked(r, words, known, database));
      } else if ((block === 'EQUILIBRIUM_PHASES' || block === 'GAS_PHASE') && known && first[0] !== '-') {
        const p = phase(r, words[0], known, database, 'PHREEQC will not run the input');
        if (p) out.push(p);
      }
      if (NO_NUMBERS.has(block)) continue;
      const c = commas(r, block, words.filter((w) => !/[{}]/.test(w.text)));
      if (c) out.push(c);
    }
    for (const a of out) if (a.kind === 'astray') sayAstray(r, a, block);
    return out;
  }

  /** The cells of a SOLUTION_SPREAD's row, which tabs part, each with where it stands. */
  function cellsOf(r, l) {
    const line = l.words[0].line;
    const code = r.raw[line - 1].slice(l.from, l.to);
    if (!code.includes('\t')) return l.words;
    let at = l.from;
    return code.split('\t').map((cell) => {
      const t = cell.trim();
      const from = at + cell.indexOf(t);
      at += cell.length + 1;
      return { text: t, line, from, to: from + t.length };
    });
  }

  /** Lines under no keyword, which PHREEQC leaves out: all of them one thing to say. */
  function sayAstray(r, a, block) {
    const n = a.lines.length;
    a.fixes = [];
    if (!a.after && !block) {
      a.said = 'PHREEQC reads nothing of this: there is no keyword, such as SOLUTION, for it to start at.';
      return;
    }
    a.said = `PHREEQC leaves out ${n === 1 ? 'this line' : `this line and the ${n === 2 ? 'one' : n - 1} after it`}: ${a.after
      ? 'after END it goes on at the next keyword' : 'it starts at the first keyword'}.`;
    // A ; may have a keyword after it, which a # would take with it.
    if (a.lines.some((line) => r.raw[line - 1].includes(';'))) return;
    a.fixes = [{ word: n === 1 ? 'Make it a comment' : 'Make them comments', edits: a.lines.map((line) => put(r, line, 0, 0, '# ')) }];
  }

  /** Ca = 1.5, pH: 7, temp=25: PHREEQC has no sign between a name and its value. */
  function equals(r, words) {
    const [a, b, c] = words;
    const written = (v) => { const x = commaOf(v); return x && x.point && !x.thousand ? x.point : v; };
    const glued = /^(-?[A-Za-z][A-Za-z0-9_()+-]*)([=:])(.*)$/.exec(a.text);
    let edit = null;
    let now = '';
    if (glued) {
      now = `${glued[1]} ${written(glued[3] || (b ? b.text : ''))}`.trim();
      if (glued[3]) edit = over(r, a, now);
      else if (b && b.line === a.line) edit = put(r, a.line, a.from, b.to, now);
    } else if (b && /^[=:]./.test(b.text)) {
      now = `${a.text} ${written(b.text.slice(1))}`;
      edit = over(r, b, written(b.text.slice(1)));
    } else if (b && c && (b.text === '=' || b.text === ':') && c.line === b.line) {
      now = `${a.text} ${written(c.text)}`;
      edit = put(r, b.line, b.from, c.to, written(c.text));
    }
    if (!edit) return null;
    const sign = glued ? glued[2] : b.text[0];
    return { kind: 'equals', line: a.line, from: a.from, to: b && !glued && b.line === a.line ? b.to : a.to,
      said: `PHREEQC takes no ${sign} between a name and its value.`, fixes: [{ word: `Write ${now}`, edits: [edit] }] };
  }

  /** The elements a line of a SOLUTION starts with, up to its first number, that the database does not have. */
  function elements(r, words, { known, database, units }) {
    const out = [];
    for (let k = 0; k < words.length; k++) {
      const w = words[k];
      if (isNumber(w.text) || /[{}]/.test(w.text)) break;
      const lower = /^[a-z]/.test(w.text);
      if (!lower && known.elements.has(same(w.text))) continue;
      // Ca,1.5: the comma makes the two one word.
      const joined = /^([^,]+),([-+]?[\d.]+(?:[eE][-+]?\d+)?)$/.exec(w.text);
      if (joined && known.elements.has(same(joined[1]))) {
        out.push({ kind: 'element', line: w.line, from: w.from, to: w.to, said: `PHREEQC takes the comma of ${w.text} for a part of the name, and leaves it out of the water.`,
          fixes: [{ word: `Write ${joined[1]} ${joined[2]}`, edits: [over(r, w, `${joined[1]} ${joined[2]}`)] }] });
        break;
      }
      const ways = elementFor(w.text, known);
      const fixes = ways.map((x) => {
        const mass = massOf(words, k, units);
        const as = x.as && mass ? ` as ${x.as}` : '';
        const edits = [over(r, w, x.write)];
        // A mass has to say what it is the mass of: after the number and its unit.
        if (as) edits.push(put(r, mass.line, mass.to, mass.to, as));
        return { word: `Write ${x.write}${as}`, edits };
      });
      const there = either(ways.map((x) => x.write));
      out.push({ kind: 'element', line: w.line, from: w.from, to: w.to, fixes,
        said: lower ? `An element begins with a capital letter: PHREEQC will not run the input with ${w.text} in it.`
          : `${database} has no element ${w.text}, and PHREEQC leaves it out of the water${there ? `. There it is ${there}.`
            : ': a database that has it may be opened, or the element defined in the input.'}` });
    }
    return out;
  }
  /** The word a line of a SOLUTION has after its number for a phase the amount is to hold: Ca 1 Calcite 0, pH 7 CO2(g) -3.5. */
  function heldBy(words) {
    let k = words.findIndex((w, i) => i && isNumber(w.text));
    if (k < 0) return null;
    for (k += 1; k < words.length; k++) {
      const t = words[k].text;
      if (/^(?:as|gfw)$/i.test(t)) k += 1;
      // Neither a unit, mg/L, nor what says which pe is the element's: the water's own, pe, or that of a couple, O(-2)/O(0).
      else if (!t.includes('/') && !/^(?:pp[mbt]|pe)$/i.test(t)) return /^charge$/i.test(t) || isNumber(t) ? null : words[k];
    }
    return null;
  }
  /** The unit an amount in a SOLUTION is given in, where PHREEQC does not take it as it is written: mg, µg/L, mg /L. */
  function amountUnit(r, words, units) {
    const at = words.findIndex((w, i) => i && isNumber(w.text));
    const w = at < 0 ? null : words[at + 1];
    // A couple that a pe is worked out from, O(-2)/O(0), is no unit; nor is a phase.
    if (!w || w.text.includes('(') || !(w.text.includes('/') || ALONE.test(w.text))) return null;
    const next = words[at + 2];
    const apart = next && next.line === w.line && (/^\//.test(next.text) || /\/$/.test(w.text)) ? next : null;
    return unit(r, w, apart || w, (/\/(.+)$/.exec(units) || ['', 'kgw'])[1]);
  }
  /** What there is to say of a unit, from one word to another of its line; null where PHREEQC takes it. */
  function unit(r, w, last, per) {
    const was = r.raw[w.line - 1].slice(w.from, last.to);
    const ways = unitFor(was, per);
    return ways && { kind: 'unit', line: w.line, from: w.from, to: last.to, ways,
      said: `PHREEQC does not know the unit ${was}, and will not run the input.${ways.length ? ''
        : ' It takes mol, g and eq, or these with m or u before them, per L, per kgw (a kilogram of water) or per kgs (of solution); and ppm, ppb and ppt.'}`,
      fixes: ways.map((u) => ({ word: `Write ${u}`, edits: [put(r, w.line, w.from, last.to, u)] })) };
  }
  /** After which word of the line a mass is given, where it is one and does not say of what: its unit, or the number; else null. */
  function massOf(words, k, units) {
    const at = words.findIndex((w, i) => i > k && (isNumber(w.text) || /^\{.*\}$/.test(w.text)));
    if (at < 0 || words.some((w) => /^(?:as|gfw)$/i.test(w.text))) return null;
    const next = words[at + 1];
    const unit = next && /\/|^pp[mbt]$/i.test(next.text) ? next : null;
    return MASS.test(unit ? unit.text : units) ? unit || words[at] : null;
  }

  /** "a", "a or b", "a, b or c". */
  const either = (list) => listed(list).replace(/ and ([^ ]+)$/, ' or $1');

  /** A phase the database does not have, with those it may have been meant for; `then`, what comes of it. */
  function phase(r, w, known, database, then) {
    if (/[{}]/.test(w.text) || known.phases.has(w.text.toLowerCase())) return null;
    const near = phasesFor(w.text, known);
    return { kind: 'phase', line: w.line, from: w.from, to: w.to,
      said: `${database} has no phase ${w.text}, and ${then}. ${near.length ? `Is ${either(near)} meant?`
        : 'Look up how it is written there, or open a database that has it.'}`,
      fixes: near.map((p) => ({ word: `Write ${p}`, edits: [over(r, w, p)] })) };
  }

  /** What SELECTED_OUTPUT is asked for by name, and the database does not have; and names with a comma after them. */
  function asked(r, words, known, database) {
    const option = words[0].text.toLowerCase();
    const of = /^-(?:t|to|tot|tota|total|totals)$/.test(option) ? 'element'
      : /^-(?:s|si|sat\w*|saturation_ind\w*|e|eq\w*|equilibrium_ph\w*|p|pure\w*|g|ga|gas|gases)$/.test(option) ? 'phase' : '';
    const list = words.slice(1);
    if (!of && !/^-(?:m|mol\w*|a|act\w*|k|kin\w*|solid\w*|i|iso\w*|calculate\w*)$/.test(option)) return [];
    // Na, Ca: PHREEQC parts names at spaces alone.
    const there = (x) => (of === 'element' ? known.elements.has(same(x)) || known.sites.has(same(x)) : of === 'phase' ? known.phases.has(x.toLowerCase()) : false);
    const comma = list.filter((w) => /,$/.test(w.text) || (/^,/.test(w.text)) || (known && w.text.includes(',') && !there(w.text) && w.text.split(',').filter(Boolean).every(there)));
    if (comma.length) {
      const now = (w) => w.text.split(',').filter(Boolean).join(' ');
      return [{ kind: 'comma', line: comma[0].line, from: comma[0].from, to: comma[0].to,
        said: `PHREEQC takes the comma of ${comma[0].text} for a part of the name, and finds nothing so called: names are parted by spaces.`,
        fixes: [{ word: list.length < 7 ? `Write ${list.map(now).filter(Boolean).join(' ')}` : 'Write spaces for the commas',
          edits: comma.map((w) => over(r, w, now(w))) }] }];
    }
    if (!of || !known) return [];
    const out = [];
    for (const w of list) {
      if (/[{}]/.test(w.text) || there(w.text)) continue;
      if (of === 'phase') {
        const p = phase(r, w, known, database, 'its column would have no numbers');
        if (p) out.push(p);
        continue;
      }
      const ways = elementFor(w.text, known);
      const write = either(ways.map((x) => x.write));
      out.push({ kind: 'element', line: w.line, from: w.from, to: w.to,
        said: `${database} has no element ${w.text}: ${/^[a-z]/.test(w.text) ? 'there would be no column of it' : 'its column would be all 0'}${write ? `. There it is ${write}.` : '.'}`,
        fixes: ways.map((x) => ({ word: `Write ${x.write}`, edits: [over(r, w, x.write)] })) });
    }
    return out;
  }

  /** One fix that writes every plain decimal comma with a point; null where there are not two of them. */
  function allPoints(list) {
    const fixes = list.flatMap((s) => (s.kind === 'comma' && s.fixes[0] && s.fixes[0].plain ? [s.fixes[0]] : []));
    return fixes.length < 2 ? null : { word: `Write all ${fixes.length} with a point`, edits: fixes.flatMap((f) => f.edits) };
  }

  /* ---------------------------------------------------------------------
     A table's columns
     --------------------------------------------------------------------- */

  /** The columns of a table that an input asks for (used, by name) and that have commas in their numbers. */
  function columns(table, used) {
    const out = [];
    const want = new Set(used);
    table.columns.forEach((name, k) => {
      if (!want.has(name)) return;
      let n = 0;
      let first = -1;
      let thousands = 0;
      table.rows.forEach((row, i) => {
        const v = String(row[k] ?? '').trim();
        const c = v.includes(',') ? commaOf(v) : null;
        if (!c || !(c.point || c.thousand)) return;
        n += 1;
        if (c.thousand) thousands += 1;
        if (first < 0) first = i;
      });
      if (!n) return;
      const v = String(table.rows[first][k]).trim();
      const c = commaOf(v);
      const fixes = [];
      if (c.point) fixes.push({ word: 'Write them with a point', table: { column: name, as: 'point' } });
      if (thousands === n) fixes.push({ word: 'Write them without the comma', table: { column: name, as: 'thousand' } });
      out.push({ kind: 'column', name, line: 0, fixes,
        said: `The table’s column ${name} has a comma in ${n === 1 ? 'one of its numbers' : `${n.toLocaleString('en')} of its numbers`}: PHREEQC stops at it, and reads ${v} in row ${first + 1} as ${c.reads || 'no number'}.` });
    });
    return out;
  }
  /** A table with a column's numbers written as a fix has it; what is no number stays as it is. */
  function pointed(table, fix) {
    const k = table.columns.indexOf(fix.table.column);
    const write = (v) => {
      const c = commaOf(String(v ?? '').trim());
      return c ? c[fix.table.as] || c.point || c.thousand || v : v;
    };
    return { ...table, rows: k < 0 ? table.rows : table.rows.map((row) => row.map((v, j) => (j === k ? write(v) : v))) };
  }

  /* ---------------------------------------------------------------------
     What PHREEQC says itself
     --------------------------------------------------------------------- */

  /** A warning of PHREEQC's in plain words: its own, but where the page knows more of it. */
  function plain(warning, { names = null, database = 'the database' } = {}) {
    const said = String(warning).replace(/^\s*WARNING:\s*/, '').replace(/\s+/g, ' ').trim();
    const el = /^Could not find element in database, (\S+)\. Concentration is set to zero\.$/.exec(said);
    if (el) {
      const ways = names ? elementFor(el[1], names).map((x) => x.write) : [];
      return `${database} has no element ${el[1]}: the water is worked out without it`
        + `${ways.length ? `. There it is ${either(ways)}.` : '.'}`;
    }
    const total = /^Did not find master species, (\S+)\.$/.exec(said);
    if (total) return `${database} has no element ${total[1]}: its column is all 0.`;
    const ph = /^Did not find phase, (\S+)\.$/.exec(said);
    if (ph) return `${database} has no phase ${ph[1]}: its column has no numbers.`;
    const mineral = LACKS.exec(said);
    if (mineral) return `${database} has no phase ${mineral[1]}, which the input asks for by name.`;
    if (said === 'Unknown input, no keyword has been specified.') return 'A line stands under no keyword, and is left out.';
    return said;
  }
  const LACKS = /^Mineral (\S+), not found\.$/;
  /** What it does on its own where an answer does not come at once: smaller steps, another tolerance, and so on. */
  const RETRIED = /^(?:Maximum iterations exceeded|Numerical method failed|Trying |Adding inequality |Negative moles in solution)/;
  const wordsOf = (w) => String(w.said).replace(/^\s*WARNING:\s*/, '');

  function told(warned, opts) {
    const list = new Map();
    let retried = null;
    const add = (was, w, said) => (was ? { said, times: Math.max(was.times, w.times), first: Math.min(was.first, w.first) } : { said, times: w.times, first: w.first });
    for (const w of warned || []) {
      if (RETRIED.test(wordsOf(w))) retried = add(retried, w, 'PHREEQC did not find the answer at its first try, and found it with smaller steps or another tolerance.');
      else {
        const said = plain(w.said, opts);
        list.set(said, add(list.get(said), w, said));
      }
    }
    return { list: [...list.values()], retried };
  }
  const lacks = (warned) => (warned || []).some((w) => LACKS.test(wordsOf(w).replace(/\s+/g, ' ').trim()));

  /** Each line of what PHREEQC says of an input it refuses is an error, and the last only that it ends there. */
  function refused(message) {
    const lines = String(message).split('\n').map((l) => l.replace(/^\s*ERROR:\s*/, '').trim()).filter(Boolean);
    const why = lines.filter((l) => !/^(?:Calculations|Program) terminating(?: due to input errors)?\.$/.test(l));
    return why.length ? why.join(' ') : 'PHREEQC gives no reason.';
  }

  return { KEYWORDS, ALSO, keyword, read, namesOf, slips, allPoints, columns, pointed, plain, told, lacks, refused, commaOf, elementFor, phasesFor,
    unitFor };
}));

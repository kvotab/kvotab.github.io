/* ==========================================================================
   RTM.HTML: WORDS TO CHOOSE FROM WHILE A MODEL TEXT IS TYPED

   What may stand where the cursor is, begun with the letters before it: a
   section, a setting and the values it takes, what a species' line or a
   reaction may say, and the names the text has already -- species,
   parameters, tables:

     offers(text, at, asked)   { from, to, items: [{ word, says, kind, puts,
                               back }] }, or null where there is nothing to
                               offer: `puts` goes in place of the characters
                               from to to, with the cursor `back` characters
                               before its end

   `asked`: the reader has asked what may stand there (Ctrl+Space), and gets
   all of it before a letter is typed. Otherwise that is so only where the
   text leaves no doubt that one of a few words comes next: after <, after
   the = of a setting that takes a word, after the [ of a concentration.

   What each word means is rtm-words.js's to say, and what a name can be
   rtm-model.js's. What is offered as one types is shown by rtm-ui-offer.js.

   One global, RtmOffer.
   ========================================================================== */
(function (root, factory) {
  const api = factory(() => root.RtmModel || require('./rtm-model.js'), () => root.RtmWords || require('./rtm-words.js'));
  root.RtmOffer = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function (theModel, theWords) {
  'use strict';

  // So many are offered at the most.
  const MOST = 60;

  // The units a setting may name, which rtm-words.js has no sentences for: their names say what they are.
  const UNITS = { TIME_UNIT: ['second', 'minute', 'hour', 'day', 'year'], CONC_UNIT: ['mol/L', 'mol/kgw'] };
  // Keys of a line as the texts write them, where that is not in small letters; a species' are the model's own.
  const WRITTEN = { EQUILIBRIUM: { k: 'K', logk: 'logK', dh: 'dH' }, PHASES: { k: 'K', logk: 'logK', dh: 'dH' }, SOLID_SOLUTIONS: { tc: 'Tc' }, DATA: { ph: 'pH' } };
  // What a species' line says first where there is a column for it to move along, and where there is none.
  const IN_COLUMN = ['d', 'left', 'right'];
  // What the water of a table is, which rtm-words.js has as no words of the section: at the head of its first column, and of another.
  const HELD = 'a water held at each of these, as in a test in the laboratory';
  const OF_WATER = { pH: 'the water’s pH', pe: 'how oxidising the water is', Eh: 'the same as a voltage, in volts' };
  // The sections in whose lines an expression may stand after an =.
  const EXPRESSIONS = new Set(['REACTIONS', 'PARAMETERS', 'INITIAL', 'OUTPUT']);

  const A_TABLE = 'a table of this model, read at a time or a place';
  const NOT_LISTED = 'in an equation, and not listed in <SPECIES> yet';

  /**
   * Those of `items` that `begun` is the beginning of; then those with a part after _ that it begins, and those it is
   * anywhere in, once there are letters enough to go by. Not the word that stands there already.
   */
  function pick(begun, items) {
    const b = begun.toLowerCase();
    const rank = (word) => {
      const w = word.toLowerCase();
      if (w.startsWith(b)) return 0;
      if (b.length > 1 && w.includes(`_${b}`)) return 1;
      return b.length > 2 && w.includes(b) ? 2 : 3;
    };
    return items.map((it, i) => ({ it, i, r: rank(it.word) })).filter(({ it, r }) => r < 3 && it.word !== begun)
      .sort((x, y) => x.r - y.r || x.i - y.i).slice(0, MOST).map(({ it }) => it);
  }

  /** The words of a table of rtm-words.js, { name: [sentence, …] }, as items; `as` what each is written and put in as. */
  const worded = (table, kind, as = (word) => ({ word })) => Object.entries(table || {}).map(([name, [says]]) => ({ says, kind, ...as(name) }))
    .map((it) => ({ puts: it.word, back: 0, ...it }));
  /** Names of the text's own, [[name, what is said of it], …], as items; `as` what each is put in as. */
  const names = (list, kind, as = (word) => word) => list.map(([word, says]) => ({ word, says, kind, puts: as(word), back: 0 }));

  /** What the text itself says of a name, on the line that gives it: its remark, or else what stands after the name. */
  function toldOf({ code, raw }, name) {
    const remark = raw.slice(code.length).replace(/^[\s#]+/, '').trim();
    return remark || code.trim().slice(name.length).replace(/^\s*=/, '').trim().replace(/\s+/g, ' ');
  }
  /** The names that the lines of a section give, each once, with what is said of it: [[name, says], …]. */
  function givenIn(lines, section, known = null) {
    const out = new Map();
    for (const l of lines) {
      if (l.section !== section || l.header) continue;
      const name = l.code.trim().split(section === 'SPECIES' ? /[\s,;]+/ : /[\s,;=]+/)[0];
      if (name && !out.has(name) && (!known || known.has(name))) out.set(name, toldOf(l, name));
    }
    return [...out];
  }

  /** The names that the equations of a text use and its <SPECIES> has not, in the order they come. */
  function unlisted(lines, listed) {
    const { equationEnd, isName } = theModel();
    const out = new Set();
    for (const l of lines) {
      if (l.header || !['REACTIONS', 'EQUILIBRIUM'].includes(l.section)) continue;
      for (const term of l.code.slice(0, equationEnd(l.code)).split(/<=>|=>|<=|\s\+\s|=/)) {
        const [, name] = /^\s*(?:\d+\.?\d*\s*|\.\d+\s*)?(\S+)\s*$/.exec(term) || [];
        if (name && isName(name) && name !== 'H2O' && !listed.has(name)) out.add(name);
      }
    }
    return out;
  }

  /** The names an equation may have: every species, those of other equations that are in no list yet, and water, which needs no line. */
  function inEquations(lines, species) {
    const listed = new Set(species.map(([name]) => name));
    return names([...species, ...[...unlisted(lines, listed)].map((name) => [name, NOT_LISTED]), ...(listed.has('H2O') ? [] : [['H2O', 'water, which needs no line of its own']])], 'species');
  }

  /** How many [ and { are open at the end of `before`. */
  function depthAt(before) {
    const count = (re) => (before.match(re) || []).length;
    return count(/[[{]/g) - count(/[\]}]/g);
  }

  function offers(text, at, asked = false) {
    const s = String(text);
    const from = at > 0 ? s.lastIndexOf('\n', at - 1) + 1 : 0;
    const lines = theModel().textLines(s);
    let n = 0;
    for (let i = s.indexOf('\n'); i >= 0 && i < from; i = s.indexOf('\n', i + 1)) n += 1;
    const { code, section, header } = lines[n];
    const col = at - from;
    // In a comment, or within a word.
    if (col > code.length || /^[A-Za-z0-9_]/.test(code.slice(col))) return null;
    const before = code.slice(0, col);
    const after = code.slice(col);
    const { SECTIONS, SETTINGS, WORDS, KEYS, READS, FUNCTIONS } = theWords();
    /** The answer: what of `items` the word `begun`, which ends at the cursor, may become; `over` characters after the cursor go with it. */
    const answer = (begun, items, { always = false, over = 0 } = {}) => {
      if (!begun && !always && !asked) return null;
      const some = pick(begun, items);
      return some.length ? { from: at - begun.length, to: at + over, items: some } : null;
    };

    /* ---- a heading ---- */
    const heading = /^\s*(<\s*[A-Za-z_]*)$/.exec(before);
    const bare = /^\s*([A-Za-z_]*)$/.exec(before);
    if (heading || (!section && bare && (asked || bare[1].length > 2))) {
      const given = new Set(lines.filter((l) => l.header && l.section !== 'TABLE').map((l) => l.section));
      const [over] = /^\s*>?/.exec(after);
      const items = worded(SECTIONS, 'section', (name) => (name === 'TABLE' ? { word: '<TABLE>', puts: '<TABLE >', back: 1 } : { word: `<${name}>` }))
        .map((it) => ({ it, late: given.has(it.word.slice(1, -1)) })).sort((x, y) => x.late - y.late).map(({ it }) => it);
      const begun = heading ? heading[1] : bare[1];
      const some = pick(begun.replace(/[<\s]/g, ''), items.map((it) => ({ ...it, word: it.word.slice(1, -1) }))).map((it) => ({ ...it, word: `<${it.word}>` }));
      return some.length ? { from: at - begun.length, to: at + over.length, items: some } : null;
    }
    if (header || !section) return null;

    /* ---- a setting, and its value ---- */
    if (section === 'SETTINGS') {
      const value = /^\s*([A-Za-z_]\w*)\s*=\s*([^\s,;]*)$/.exec(before);
      if (value) {
        const name = value[1].toUpperCase();
        const [, , words, some] = SETTINGS[name] || [];
        const plain = (list, says) => list.map((word) => ({ word, says: says(word), kind: 'value', puts: word, back: 0 }));
        // The porosity of a column may be a parameter, one number for each cell.
        const items = UNITS[name] ? plain(UNITS[name], () => '') : words ? plain(some || Object.keys(words), (word) => words[word])
          : name === 'POROSITY' ? names(givenIn(lines, 'PARAMETERS', theModel().namesOf(s).parameters), 'parameter') : [];
        // A value that is there already is put another in the place of, when one asks for it.
        return after.trim() && !asked ? null : answer(value[2], items, { always: !!words || !!UNITS[name], over: after.trimEnd().length });
      }
      const name = /^\s*([A-Za-z_]\w*)?$/.exec(before);
      if (!name) return null;
      const given = new Set(lines.filter((l, i) => i !== n && l.section === section && !l.header).map((l) => (/^\s*([A-Za-z_]\w*)\s*=/.exec(l.code) || [])[1]).filter(Boolean).map((w) => w.toUpperCase()));
      return answer(name[1] || '', worded(SETTINGS, 'setting', (word) => ({ word, puts: /^\s*=/.test(after) ? word : `${word} = ` })).filter((it) => !given.has(it.word)));
    }

    const known = theModel().namesOf(s);
    const species = givenIn(lines, 'SPECIES', known.species);
    const parameters = givenIn(lines, 'PARAMETERS', known.parameters);
    const tables = [...known.tables].map((name) => [name, A_TABLE]);
    /** What a line may say by name, those it says already left out. */
    const said = new Set([...code.matchAll(/([A-Za-z_]\w*)\s*=/g)].map((m) => m[1].toLowerCase()));
    const has = new Set(code.toLowerCase().split(/[\s,;]+/));
    const spelled = (word) => (section === 'SPECIES' ? theModel().SPECIES_KEYS.find((k) => k.toLowerCase() === word) : (WRITTEN[section] || {})[word]) || word;
    const keys = (tight = false) => worded(KEYS[section], 'key', (word) => ({ word: spelled(word), puts: `${spelled(word)}${tight ? '=' : ' = '}` })).filter((it) => !said.has(it.word.toLowerCase()));
    const words = (some = null) => worded(WORDS[section], 'word').filter((it) => !has.has(it.word) && (!some || some.includes(it.word)));

    /* ---- an expression: a name in [ ], a parameter, a table, a function ---- */
    const expression = () => {
      if (depthAt(before) > 0) {
        const [, begun] = /[[{]\s*([^\s\]}[{]*)$/.exec(before) || [];
        const close = before.lastIndexOf('{') > before.lastIndexOf('[') ? '}' : ']';
        // Within a name, of which the rest stands after the cursor.
        return begun === undefined || (/^\S/.test(after) && !after.startsWith(close)) ? null : answer(begun, names(species, 'species', (word) => (after.startsWith(close) ? word : `${word}${close}`)), { always: !after.trim() || after.startsWith(close) });
      }
      const [, begun] = /(?:^|[^A-Za-z0-9_.\])}])([A-Za-z_]\w*)?$/.exec(before) || [];
      if (begun === undefined && !(asked && /(?:^|[^A-Za-z0-9_.\])}])$/.test(before))) return null;
      const reads = READS[section] || {};
      // As it has to be written: TK, TC and the ionic strength I in capitals; i in a parameter is the cell's number.
      const cell = Object.prototype.hasOwnProperty.call(reads, 'xl');
      const read = worded(reads, 'read', (word) => ({ word: { tk: 'TK', tc: 'TC', i: cell ? 'i' : 'I' }[word] || word }));
      const calls = worded(FUNCTIONS, 'function', (word) => ({ word, puts: after.startsWith('(') ? word : `${word}(` }));
      return answer(begun || '', [...names(parameters, 'parameter'), ...names(tables, 'table', (word) => (after.startsWith('(') ? word : `${word}(`)), ...read, ...calls]);
    };
    // What the last = of the line before the cursor is of, and whether the cursor is in what it is given.
    const [, given, value] = /([A-Za-z_][\w+()-]*)\s*=\s*([^=,;]*)$/.exec(before) || [];

    /* ---- a species' line ---- */
    if (section === 'SPECIES') {
      const first = /^\s*(\S*)$/.exec(before);
      if (first) return answer(first[1], names([...unlisted(lines, known.species)].map((name) => [name, 'in an equation, and not listed here yet']), 'species'));
      if (given && /^\S*$/.test(value)) return answer(value, given.toLowerCase() === 'per' ? names(species, 'species') : names(parameters, 'parameter'), { always: given.toLowerCase() === 'per' });
      const [, begun] = /[\s,;]([A-Za-z_]\w*)?$/.exec(before) || [];
      if (begun === undefined && !/[\s,;]$/.test(before)) return null;
      const column = lines.some((l) => l.section === 'SETTINGS' && /^\s*MODE\s*=\s*transport/i.test(l.code));
      const own = keys(true);
      const early = own.filter((it) => column && IN_COLUMN.includes(it.word.toLowerCase()));
      return answer(begun || '', [...early, ...words(), ...own.filter((it) => !early.includes(it))]);
    }

    /* ---- an equation, and what comes after its comma ---- */
    if (['REACTIONS', 'EQUILIBRIUM', 'PHASES'].includes(section)) {
      if (col <= theModel().equationEnd(code)) {
        // Within a name, of which the rest stands after the cursor: Ca|+2.
        if (/^(?:[+-]\S|\()/.test(after)) return null;
        // A phase's own name comes first, and is a new one.
        const [, begun] = /(?:^|[\s>=])(?:\d+\.?\d*|\.\d+)?([A-Za-z][^\s,;=<>]*)?$/.exec(before) || [];
        if ((begun === undefined && !asked) || (section === 'PHASES' && !before.slice(0, col - (begun || '').length).trim())) return null;
        return answer(begun || '', inEquations(lines, species));
      }
      if (given && !/^\s*[A-Za-z_]?\w*$/.test(before.slice(before.lastIndexOf(',') + 1))) {
        if (given.toLowerCase() === 'on') return answer(value.trim(), words(), { always: true });
        return EXPRESSIONS.has(section) ? expression() : null;
      }
      const [, begun] = /[,;]\s*([A-Za-z_]\w*)?$/.exec(before) || [];
      return begun === undefined && !/[,;]\s*$/.test(before) ? null : answer(begun || '', keys());
    }

    /* ---- a table of numbers: its first line, or a species and its numbers ---- */
    const [, begun = null] = /(?:^|[\s,;])([A-Za-z_][^\s,;=]*)?$/.exec(before) || [];
    const open = begun !== null || /(?:^|[\s,;])$/.test(before);
    const start = !before.slice(0, col - (begun || '').length).trim();
    if (section === 'DATA') {
      if (!open || /^\s*[-+.\d]/.test(code)) return null;
      const water = (says) => Object.entries(OF_WATER).map(([word, own]) => ({ word, says: says || own, kind: 'read', puts: word, back: 0 }));
      if (start) return answer(begun || '', [...words(), ...water(HELD)]);
      const outputs = givenIn(lines, 'OUTPUT');
      return answer(begun || '', [...names(species, 'species'), ...names(outputs, 'output'), ...water(), ...keys(),
        { word: 'sd', says: 'how uncertain each value of another column is, its standard deviation', kind: 'function', puts: after.startsWith('(') ? 'sd' : 'sd(', back: 0 }]
        // The pH held: for a water with so much of an element in it.
        .filter((it) => (it.kind === 'key' ? it.word !== 'pH' || /^\s*sys\(/.test(code) : !has.has(it.word.toLowerCase()))));
    }
    if (section === 'INFLOW') {
      if (!start || !open) return null;
      return answer(begun || '', lines.some((l) => l.section === section && /^\s*t\b/.test(l.code) && l !== lines[n]) ? names(species, 'species') : words());
    }

    /* ---- a parameter, and what the column holds at the start: by cell, and by what is worked out ---- */
    if (section === 'PARAMETERS' || section === 'INITIAL') {
      if (start) return section === 'INITIAL' && open ? answer(begun || '', names(species, 'species')) : null;
      const placed = /^\s*\S+[\s,;]+(?:\S+[\s,;]+)*([A-Za-z_]\w*)?$/.test(before) && !before.includes('=');
      const place = placed && open ? answer(begun || '', words()) : null;
      const worked = expression();
      return place && worked ? { ...place, items: [...place.items, ...worked.items.filter((it) => !place.items.some((x) => x.word === it.word))].slice(0, MOST) } : place || worked;
    }
    if (section === 'OUTPUT') {
      if (!before.includes('=')) return null;
      const [, unit] = /,\s*([A-Za-z_]\w*)?$/.exec(before) || [];
      if (depthAt(before) <= 0 && /,\s*[A-Za-z_]*$/.test(before) && !/\([^()]*$/.test(before)) return answer(unit || '', keys());
      return /,\s*unit\s*=[^,]*$/i.test(before) ? null : expression();
    }

    /* ---- the sections of an activity model and the like: species, and the section's own words ---- */
    if (section === 'TABLE' || !open) return null;
    const others = species.filter(([name]) => !has.has(name.toLowerCase()));
    return answer(begun || '', start ? [...words(), ...names(others, 'species')] : [...names(others, 'species'), ...words(), ...keys()]);
  }

  return { offers, MOST };
}));

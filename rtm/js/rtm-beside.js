/* ==========================================================================
   RTM.HTML: A RUN KEPT TO COMPARE WITH, THE RULES

   A run that is kept (Keep this run) is drawn beside the next, and what a
   reader wants to know of the two is what was done differently. That is
   worked out here from their two texts, with no page in it:

     parting(was, now)     what differs between the kept run and the run on
                           show, by their texts, { text, column }: { parts,
                           another }, a part for each thing that does, in the
                           order of the text
     say(part)             a part in words: A => B: k = 0.5, here 2
     inShort(parting)      all of it in a few words, for the note under a
                           chart
     compare(now, kept)    the kept runs against the run on show, side by
                           side: a row for each thing that differs in any of
                           them, with what it is in each
     keptAt(at, others)    what a kept run is called to begin with: kept at
                           14:32, or on another day kept 26 Dec at 14:32
     named(typed, others)  a name as it was typed, made one
     called(run)           a kept run in a sentence: the run kept at 14:32,
                           or, where it has been given a name, the run “more clay”

   A text is taken as its lines: a setting, a species, a reaction with its
   constants, a parameter in some cells. Two lines of the same thing are the
   same line, whatever has been written differently in them; the comments,
   the blanks and 0.5 written as 5e-1 are nothing. Lines of numbers alone,
   those of <DATA> and of a table, are counted.

   A run is not made by its text alone: the settings column has the simulated
   time, the method and the tolerances too, and what is given there goes
   before the text. `column` is what it had: [what, its value in words,
   whether it was given there], a line each.

   rtm/tests/test-beside.js runs these in Node.

   One global, RtmBeside.
   ========================================================================== */
(function (root, factory) {
  const inNode = typeof module !== 'undefined' && module.exports;
  const api = factory(() => root.RtmModel || require('./rtm-model.js'));
  root.RtmBeside = api;
  if (inNode) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function (theModel) {
  'use strict';

  const tidy = (text) => text.trim().replace(/\s+/g, ' ');
  /** The parts of a text between the blanks, or the commas, that are not in brackets. */
  function apart(text, at) {
    const out = [''];
    let depth = 0;
    for (const ch of text) {
      if ('([{'.includes(ch)) depth += 1;
      if (')]}'.includes(ch)) depth -= 1;
      if (depth === 0 && at.test(ch)) out.push(''); else out[out.length - 1] += ch;
    }
    return out.map(tidy).filter(Boolean);
  }
  /** "k = 0.5" as ['k', '0.5']; a word alone as [word, true]. */
  const pair = (text) => { const m = /^([^\s=<>]+)\s*=\s*(.*)$/.exec(text); return m ? [m[1], m[2]] : [text, true]; };

  // The cells a line of <PARAMETERS> or <INITIAL> may name before its number: all, 5, 0-19, 0.2-0.4m.
  const CELLS = /^(all|\d+(?:\s*-\s*\d+)?|[\d.eE+]+m?\s*-\s*[\d.eE+]+\s*m)\s+(?=\S)/i;
  /**
   * What a line is of, `on`, and what it says of that, `says`, a map: '' for the number that is the thing's own; null for a
   * line of numbers.
   */
  const LINES = {
    SETTINGS: (code) => { const [name, value] = pair(tidy(code)); return { on: name, says: new Map([['', value]]) }; },
    SPECIES(code) {
      const [name, ...rest] = apart(code.replace(/\s*=\s*/g, '='), /\s/);
      // The first number that no name stands before is what there is of it at the start.
      const start = rest.findIndex((x) => !x.includes('=') && /^[-+\d.(]/.test(x));
      return { on: name, says: new Map(rest.map((x, i) => (i === start ? ['', x] : pair(x)))) };
    },
    PARAMETERS(code) {
      const [, name, rest] = /^\s*([^\s=]+)\s*(?:=\s*)?(.*)$/.exec(code);
      const cells = CELLS.exec(rest);
      const where = cells && !/^all$/i.test(cells[1]) ? ` ${tidy(cells[1])}` : '';
      return { on: name + where, says: new Map([['', tidy(cells ? rest.slice(cells[0].length) : rest)]]) };
    },
    REACTIONS(code) {
      const end = theModel().equationEnd(code);
      return { on: tidy(code.slice(0, end)), says: new Map(apart(code.slice(end + 1), /,/).map(pair)) };
    },
    OUTPUT(code) {
      const [own, ...rest] = apart(code, /,/);
      const [name, value] = pair(own);
      return { on: name, says: new Map([['', value], ...rest.map(pair)]) };
    },
  };
  LINES.INITIAL = LINES.PARAMETERS;
  LINES.EQUILIBRIUM = LINES.PHASES = LINES.REACTIONS;

  /** The lines of a text: those that are each of one thing, by it, and how many there are of each other kind. */
  function linesOf(text) {
    const things = new Map();
    const others = new Map();
    for (const { section, header, code } of theModel().textLines(text)) {
      if (header || !code.trim()) continue;
      const read = LINES[section];
      if (!read) {
        const of = section || 'the text';
        others.set(of, [...(others.get(of) || []), tidy(code)]);
        continue;
      }
      const { on, says } = read(code);
      // (The same thing on several lines: the first with the first of the other text, and so on.)
      let key = `${section}\n${on}`;
      for (let n = 2; things.has(key); n += 1) key = `${section}\n${on}\n${n}`;
      things.set(key, { section, on, says, line: tidy(code) });
    }
    return { things, others };
  }

  /** How many lines of the one, or of the other where that has more, are not in both: each as often as it is there. */
  function differing(x, y) {
    const left = new Map();
    for (const l of x) left.set(l, (left.get(l) || 0) + 1);
    let same = 0;
    for (const l of y) if (left.get(l) > 0) { left.set(l, left.get(l) - 1); same += 1; }
    return Math.max(x.length, y.length) - same;
  }

  const alike = (a, b) => a === b || (typeof a === 'string' && typeof b === 'string' && a !== '' && Number(a) === Number(b));

  // What the settings column has that a text can say too, by its setting there.
  const BOTH = { 'Simulated time': 'TEND', Method: 'METHOD', 'Relative tolerance': 'RTOL', 'Absolute tolerance': 'ATOL' };
  /**
   * What differs in how two runs were asked for beside their texts: a part { column: true, on, was, now } for each thing that
   * the column gave one of them and that came to something else in the other; and the settings that a text gave in vain.
   */
  function columnParts(was, now) {
    const [a, b] = [was, now].map((list) => new Map(list.map(([on, value, given]) => [on, { value, given }])));
    const parts = [];
    const over = new Set();
    for (const on of new Set([...a.keys(), ...b.keys()])) {
      const [x, y] = [a.get(on), b.get(on)];
      if (!(x && x.given) && !(y && y.given)) continue;
      if (BOTH[on]) over.add(BOTH[on]);
      if (!x || !y || x.value !== y.value) parts.push({ column: true, on, was: x && x.value, now: y && y.value });
    }
    return { parts, over };
  }

  /**
   * What differs between two runs, each { text, column }. Each part is { id, section, on, key, was, now }: of what, which of
   * its values, and that value in the one and in the other, undefined where it has none; { id, section, on, line, was, now },
   * a line that only one of them has, was or now true; { section, lines }, so many lines of numbers; or one of columnParts.
   * `another`: they are two different models, with less than half of their lines in common.
   */
  function parting(was, now) {
    const [a, b] = [linesOf(was.text), linesOf(now.text)];
    const parts = [];
    let common = 0;
    for (const [key, { section, on, says, line }] of b.things) {
      const before = a.things.get(key);
      if (!before) { parts.push({ id: key, section, on, line, now: true }); continue; }
      common += 1;
      for (const k of new Set([...before.says.keys(), ...says.keys()])) {
        if (!alike(before.says.get(k), says.get(k))) parts.push({ id: key, section, on, key: k, was: before.says.get(k), now: says.get(k) });
      }
    }
    for (const [key, { section, on, line }] of a.things) if (!b.things.has(key)) parts.push({ id: key, section, on, line, was: true });
    for (const section of new Set([...a.others.keys(), ...b.others.keys()])) {
      const lines = differing(a.others.get(section) || [], b.others.get(section) || []);
      if (lines) parts.push({ section, lines });
    }
    const most = Math.max(a.things.size, b.things.size);
    const asked = columnParts(was.column || [], now.column || []);
    return { parts: [...parts.filter((p) => p.section !== 'SETTINGS' || !asked.over.has(p.on)), ...asked.parts], another: most > 0 && common < most / 2 };
  }

  // What stands in the table where a run has not what another has.
  const NOT = 'not there';
  /** A value of a line, as the table has it; flag, that it is a word that is there or not. */
  const inTable = (value, flag) => (flag ? (value === true ? 'yes' : value === undefined ? 'no' : value) : value === undefined ? 'none' : value);
  /**
   * The runs `kept`, each { text, column }, against the run on show, `now`: { rows, others }, a row [what, in the run on show,
   * in each of the kept] for each thing that is not the same in all of them, in the order of the text; and which of the kept
   * are other models, whose lines are told apart from nothing: they have null in every row.
   */
  function compare(now, kept) {
    const runs = [now, ...kept].map((run) => ({ ...linesOf(run.text), column: new Map((run.column || []).map(([on, value, given]) => [on, { value, given }])) }));
    const partings = kept.map((k) => parting(k, now));
    const others = partings.flatMap(({ another }, i) => (another ? [i] : []));
    const inIt = runs.map((run, i) => (i && others.includes(i - 1) ? null : run));
    // The things that differ, and of each which of its values; '\n' for the whole of a line that one of them has not.
    const what = new Map();
    const note = (id, more) => { if (!what.has(id)) what.set(id, { keys: new Set(), ...more }); return what.get(id); };
    for (const { parts, another } of partings) {
      if (another) continue;
      for (const { id, key, line, lines, column, section, on } of parts) {
        note(column ? `column ${on}` : lines ? `lines ${section}` : id, { section, on, column, lines: !!lines }).keys.add(line ? '\n' : key);
      }
    }
    // In the order of the text on show, what only a kept one has after that, and what is no thing of its own last.
    const order = [...new Set(inIt.filter(Boolean).flatMap((run) => [...run.things.keys()]))];
    const at = (id) => { const i = order.indexOf(id); return i < 0 ? order.length : i; };
    const rows = [];
    const add = (words, value) => { rows.push([words, ...inIt.map((run) => run && value(run))]); };
    for (const [id, { section, on, keys, column, lines }] of [...what].sort(([a], [b]) => at(a) - at(b))) {
      if (column) { add(on, (run) => (run.column.has(on) ? run.column.get(on).value : 'the page’s own')); continue; }
      if (lines) {
        const own = (run) => run.others.get(section) || [];
        add(`<${section}>`, (run) => {
          const { length } = own(run);
          const other = differing(own(run), own(inIt[0]));
          return `${length} line${length === 1 ? '' : 's'}${other ? `, ${other} of them other` : ''}`;
        });
        continue;
      }
      // One that differs in its values too is told by those.
      if (keys.size > 1) keys.delete('\n');
      for (const key of keys) {
        const flag = inIt.some((run) => run && run.things.has(id) && run.things.get(id).says.get(key) === true);
        add(key === '\n' ? on : key === '' ? (section === 'SPECIES' ? `${on} at the start` : on) : `${on}: ${key}`, (run) => {
          const thing = run.things.get(id);
          if (!thing) return section === 'SETTINGS' ? 'not given' : NOT;
          return key === '\n' ? (section === 'SETTINGS' ? thing.says.get('') : thing.line) : inTable(thing.says.get(key), flag);
        });
      }
    }
    return { rows, others };
  }

  const cut = (text, most) => { const all = Array.from(text); return all.length > most ? `${all.slice(0, most - 1).join('').trimEnd()}…` : text; };

  /** A part in words, from the kept run's side; what is so in the run on show comes after "here". */
  function say({ section, on, key, was, now, line, lines, column }, most = 48) {
    if (column) return `${on}: ${was || 'the page’s own'}, here ${now || 'the page’s own'}`;
    if (lines) return `${lines} other line${lines === 1 ? '' : 's'} in <${section}>`;
    const of = cut(on, most);
    if (line) {
      if (section === 'SETTINGS') return was ? `${cut(line, most)}, here not given` : `no ${of}, here ${cut(line.replace(/^[^=]*=\s*/, ''), most)}`;
      return was ? `“${cut(line, most)}”, which is not here` : `without “${cut(line, most)}”`;
    }
    // A word that is there or not: fixed, mineral.
    if (was === true || now === true) return was === true ? `${of}: ${key}, here not` : `${of}: not ${key}, here so`;
    const [x, y] = [was, now].map((v) => (v === undefined ? v : cut(v, most)));
    // The thing's own number: what a setting or a parameter is, what there is of a species at the start.
    if (key === '') {
      return section === 'SPECIES' ? `${of}: ${x === undefined ? 'nothing said of' : x} at the start, here ${y === undefined ? 'nothing said' : y}`
        : `${of} = ${x}, here ${y}`;
    }
    return `${of}: ${x === undefined ? `no ${key}` : `${key} = ${x}`}, here ${y === undefined ? 'none' : y}`;
  }

  /** All that differs in a few words: the first `most` parts, and how many more there are. */
  function inShort({ parts, another }, most = 2) {
    if (another) return 'another model';
    if (!parts.length) return 'the same text';
    const more = parts.length - most;
    return `${parts.slice(0, most).map((p) => say(p, 32)).join('; ')}${more > 0 ? `; and ${more} more` : ''}`;
  }

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const two = (v) => String(v).padStart(2, '0');
  /** A name that none of the others has: itself, or with a number after it. */
  const free = (name, others) => {
    for (let n = 1, is = name; ; is = `${name} ${n}`) { if (!others.includes(is)) return is; n += 1; }
  };
  /** What a run that was kept at `at` is called until it is given a name; with the seconds, where one of the others has that already. */
  function keptAt(at, others = [], now = Date.now()) {
    const d = new Date(at);
    const day = d.toDateString() === new Date(now).toDateString() ? '' : ` ${d.getDate()} ${MONTHS[d.getMonth()]}`;
    const says = `kept${day} at ${two(d.getHours())}:${two(d.getMinutes())}`;
    return others.includes(says) ? free(`${says}:${two(d.getSeconds())}`, others) : says;
  }

  const NAME_MOST = 40;
  /** A name as it was typed, without the blanks round it, no longer than there is room for, and not one that another has; '' for none. */
  function named(typed, others = []) {
    const name = cut(tidy(String(typed || '')), NAME_MOST);
    return name && free(name, others);
  }

  const called = ({ before, name, label }) => (before ? 'the run as it was' : name ? `the run “${name}”` : `the run ${label}`);

  return { NAME_MOST, parting, say, inShort, compare, keptAt, named, called };
}));

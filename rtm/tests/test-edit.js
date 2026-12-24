#!/usr/bin/env node
/* ==========================================================================
   THE MODEL TEXT'S EDITING AIDS, THE RULES (rtm/js/rtm-edit.js)

   What Find, Replace, a renaming and the commenting of lines do to a text,
   with no browser: each rule against a second way of working the same thing
   out, written here, and the renaming on every name of the built-in model
   and of every example, where the compiler says whether the text still means
   what it did.

       node rtm/tests/test-edit.js [--verbose]

   Exit status is 0 when every check passes.
   ========================================================================== */
'use strict';

const path = require('path');

const facDir = path.join(__dirname, '..', '..', 'facsimile', 'js');
const rtmDir = path.join(__dirname, '..', 'js');
require(path.join(facDir, 'facsimile-model.js'));
const RtmModel = require(path.join(rtmDir, 'rtm-model.js'));
const { RTM_DEFAULT_MODEL } = require(path.join(rtmDir, 'rtm-default.js'));
const examples = require(path.join(rtmDir, 'rtm-examples.js'));
const RtmEdit = require(path.join(rtmDir, 'rtm-edit.js'));

const EXAMPLES = examples.RTM_EXAMPLES || examples;
const verbose = process.argv.includes('--verbose');
let checks = 0;
const failures = [];

function check(label, ok, detail) {
  checks += 1;
  const good = ok === true;
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${detail && (verbose || !good) ? `: ${detail}` : ''}`);
  if (!good) failures.push(label);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** An edit made: the text with the characters from `from` to `to` replaced. */
const made = (text, e) => text.slice(0, e.from) + e.insert + text.slice(e.to);

const { findAll, replaceAllEdit, commentEdit, renameEdit, nameProblem, lowerSame } = RtmEdit;

/* ======================================================================
   1. Find
   ====================================================================== */
console.log('\n--- find ---');

/** Every place, the slow way: each position tried in turn, the text compared a letter at a time. */
function findSlow(text, what, matchCase, wholeWord) {
  const word = (c) => c !== undefined && /[A-Za-z0-9_]/.test(c);
  const eq = (a, b) => (matchCase ? a === b : a.toLowerCase() === b.toLowerCase());
  const out = [];
  for (let i = 0; i + what.length <= text.length;) {
    let hit = true;
    for (let k = 0; k < what.length; k += 1) if (!eq(text[i + k], what[k])) { hit = false; break; }
    if (hit && wholeWord && ((word(what[0]) && word(text[i - 1])) || (word(what[what.length - 1]) && word(text[i + what.length])))) hit = false;
    if (hit) { out.push([i, i + what.length]); i += what.length; } else i += 1;
  }
  return out;
}

{
  const r = findAll('O2 + H2O2 => O2- + o2', 'O2');
  check('capitals make no difference unless asked: O2 four times in "O2 + H2O2 => O2- + o2"', r.total === 4 && same(r.ranges, [[0, 2], [7, 9], [13, 15], [19, 21]]), JSON.stringify(r));
  const c = findAll('O2 + H2O2 => O2- + o2', 'O2', { matchCase: true });
  check('with match case, three: not the o2', c.total === 3 && same(c.ranges.map((x) => x[0]), [0, 7, 13]), JSON.stringify(c));
  const w = findAll('O2 + H2O2 => O2- + o2', 'O2', { matchCase: true, wholeWord: true });
  check('with whole words too, two: O2 alone and the O2 of O2-, not the one inside H2O2', same(w.ranges, [[0, 2], [13, 15]]), JSON.stringify(w));
  const plus = findAll('H+ + OH- => H2O, k = [H+]*2; H+x', 'H+', { wholeWord: true });
  check('whole words asks nothing after an end that is no letter: H+ found before a blank, a bracket and a letter, not inside OH-',
    same(plus.ranges.map((x) => x[0]), [0, 22, 29]), JSON.stringify(plus));
  check('matches never lie over one another: aa in aaaaa twice', same(findAll('aaaaa', 'aa').ranges, [[0, 2], [2, 4]]));
  check('nothing typed finds nothing', findAll('abc', '').total === 0 && findAll('abc', null).total === 0);
  const capped = findAll('x'.repeat(50), 'x', { most: 7 });
  check('the first so many are listed and every one counted', capped.ranges.length === 7 && capped.total === 50);
  check('a whole word at the very start and the very end of a text', same(findAll('k = k', 'k', { wholeWord: true }).ranges, [[0, 1], [4, 5]]));
  const turk = 'İstanbul ı I i';
  check('a text in lower case is as long as it was, a letter whose lower case is two left as it is',
    lowerSame(turk).length === turk.length && lowerSame('ABC åÄÖ') === 'abc åäö', lowerSame(turk));
  check('so a match after such a letter is where it is in the text', same(findAll(`${turk} X`, 'x').ranges, [[turk.length + 1, turk.length + 2]]));
}
{
  // On the built-in model and three examples, every needle the slow way and the rule's.
  const texts = [RTM_DEFAULT_MODEL, ...EXAMPLES.slice(0, 3).map((e) => e.text)];
  const needles = ['H2O', 'h2o', 'O2', 'k', '=>', ' ', '#', 'H+', 'e-', 'D=1e-09', 'DOSE', '0.0', '[', 'zzz', 'OH', '1'];
  let tried = 0;
  const bad = [];
  for (const [t, text] of texts.entries()) {
    for (const what of needles) {
      for (const matchCase of [false, true]) {
        for (const wholeWord of [false, true]) {
          tried += 1;
          const got = findAll(text, what, { matchCase, wholeWord, most: Infinity });
          const want = findSlow(text, what, matchCase, wholeWord);
          if (!same(got.ranges, want) || got.total !== want.length) bad.push(`${t}:${what}:${matchCase}:${wholeWord} ${got.total} for ${want.length}`);
        }
      }
    }
  }
  check(`the built-in model and three examples, ${needles.length} things looked for four ways: every place the slow way finds, and no other`,
    bad.length === 0 && tried === texts.length * needles.length * 4, bad.slice(0, 5).join('; ') || `${tried} searches`);
}

/* ======================================================================
   2. Replace
   ====================================================================== */
console.log('\n--- replace ---');
{
  const text = RTM_DEFAULT_MODEL;
  const all = findAll(text, 'DOSE', { matchCase: true, most: Infinity });
  const e = replaceAllEdit(text, all.ranges, 'RATE_OF_DOSE');
  check('every place replaced is the text taken apart at what was looked for and put together with what replaces it',
    all.total > 5 && made(text, e) === text.split('DOSE').join('RATE_OF_DOSE') && e.count === all.total, `${all.total} places`);
  check('as one edit from the first place to the last, nothing outside them touched',
    e.from === all.ranges[0][0] && e.to === all.ranges[all.ranges.length - 1][1]
    && made(text, e).slice(0, e.from) === text.slice(0, e.from) && made(text, e).endsWith(text.slice(e.to)));
  const out = replaceAllEdit(text, all.ranges, '');
  check('replaced by nothing, the places are taken out', made(text, out) === text.split('DOSE').join(''));
  const grow = replaceAllEdit('a a a', findAll('a a a', 'a').ranges, 'aa');
  check('what replaces may hold what was looked for: each place is replaced once', made('a a a', grow) === 'aa aa aa');
  check('no place, no edit', replaceAllEdit(text, [], 'x') === null && replaceAllEdit(text, null, 'x') === null);
}

/* ======================================================================
   3. Lines commented out, and given back
   ====================================================================== */
console.log('\n--- comment lines ---');
{
  const text = 'A => B, k = 1\n  B => C, k = 2\n\n    C => D, k = 3\nE => F';
  const at = (s) => text.indexOf(s);
  const one = commentEdit(text, at('B, k = 1'), at('B, k = 1'));
  check('the cursor on a line: a # and a blank before the line, the cursor on the character it was on',
    made(text, one) === `# ${text}` && one.commented === true && one.selStart === at('B, k = 1') + 2 && one.selEnd === one.selStart, JSON.stringify(one));
  const sel = commentEdit(text, at('B => C'), at('k = 3'));
  const want = 'A => B, k = 1\n  # B => C, k = 2\n\n  #   C => D, k = 3\nE => F';
  check('a selection over lines: a # before each, in one column at the least indent, a line with nothing on it left alone',
    made(text, sel) === want, JSON.stringify(made(text, sel)));
  check('and the selection is then those lines, whole', made(text, sel).slice(sel.selStart, sel.selEnd) === '  # B => C, k = 2\n\n  #   C => D, k = 3');
  const back = commentEdit(want, want.indexOf('# B'), want.indexOf('k = 3'));
  check('the same on lines that are comments already takes the # off each, with its one blank: the text as it was',
    made(want, back) === text && back.commented === false, JSON.stringify(made(want, back)));
  const tight = '#A => B\n#  B => C';
  check('a # with no blank after it comes off alone, and of two blanks one goes', made(tight, commentEdit(tight, 0, tight.length)) === 'A => B\n B => C');
  const mixed = '# A => B\nB => C';
  const m = commentEdit(mixed, 0, mixed.length);
  check('lines of which only some are comments are all commented out, and come back as they were',
    made(mixed, m) === '# # A => B\n# B => C' && made(made(mixed, m), commentEdit(made(mixed, m), 0, made(mixed, m).length)) === mixed);
  const ends = commentEdit(text, 0, at('  B => C'));
  check('a selection that ends at the very start of a line does not touch that line', made(text, ends) === `# ${text}`);
  check('nothing on the lines, nothing to do', commentEdit('a\n\n   \nb', 2, 5) === null);
  const un = commentEdit('  # x = 1', 6, 6);
  check('the cursor stays on its character as the # goes too', made('  # x = 1', un) === '  x = 1' && un.selStart === 4);
  const before = commentEdit('  # x = 1', 1, 1);
  check('and where it stood before the #, where it stood', before.selStart === 1);
  // Every line of the built-in model, one at a time: out and back.
  const lines = RTM_DEFAULT_MODEL.split('\n');
  let pos = 0;
  let wrong = 0;
  for (const line of lines) {
    const e = commentEdit(RTM_DEFAULT_MODEL, pos, pos);
    if (line.trim() === '') { if (e !== null) wrong += 1; } else {
      const out = made(RTM_DEFAULT_MODEL, e);
      // A line that is a comment has its # taken off by the press; one that is not is commented out, and given back by the next.
      if (/^\s*#/.test(line)) { if (e.commented !== false) wrong += 1; }
      else if (e.commented !== true || made(out, commentEdit(out, pos, pos)) !== RTM_DEFAULT_MODEL) wrong += 1;
      if (out.split('\n').length !== lines.length) wrong += 1;
    }
    pos += line.length + 1;
  }
  check(`each of the built-in model's ${lines.length} lines by itself: commented out and back it is the text again, and no line is gained or lost`, wrong === 0, `${wrong} wrong`);
}

/* ======================================================================
   4. A name changed everywhere
   ====================================================================== */
console.log('\n--- rename ---');
{
  const text = RTM_DEFAULT_MODEL;
  const uses = RtmModel.usesOf(text, 'H2O2', 'species');
  const e = renameEdit(text, uses.places, 'Peroxide');
  const out = made(text, e);
  check('H2O2 of the built-in model at every place the line under the text counts, and nowhere else',
    e.count === uses.places.length && e.lines === new Set(uses.places.map((p) => p.line)).size
    && out.length === text.length + e.count * ('Peroxide'.length - 4), `${e.count} places on ${e.lines} lines`);
  const after = RtmModel.usesOf(out, 'Peroxide', 'species');
  check('the new name is then used on the same lines, in the same ways, and the old one is in no line the page reads',
    same(after.places.map((p) => p.line), uses.places.map((p) => p.line)) && same(after.roles, uses.roles)
    && RtmModel.usesOf(out, 'H2O2', 'species').places.length === 0 && !RtmModel.namesOf(out).species.has('H2O2'));
  const others = ['HO2-', 'H2O', 'O2', 'O2-', 'H2'];
  check('a name it is part of, or that is part of it, is left alone: HO2-, H2O, O2, O2- and H2 at the places they were',
    others.every((n) => same(RtmModel.usesOf(out, n, 'species').places.map((p) => p.line), RtmModel.usesOf(text, n, 'species').places.map((p) => p.line))
      && RtmModel.usesOf(text, n, 'species').places.length > 0));
  check('and back again it is the text to the character',
    made(out, renameEdit(out, after.places, 'H2O2')) === text);
  check('no place, no edit', renameEdit(text, [], 'x') === null);
  // The places in any order they are given in: the edit is the same.
  const turned = renameEdit(text, [...uses.places].reverse(), 'Peroxide');
  const mixed = renameEdit(text, [...uses.places.slice(7), ...uses.places.slice(0, 7)], 'Peroxide');
  check('the places need not be given in their order', uses.places.length > 10 && JSON.stringify(turned) === JSON.stringify(e)
    && JSON.stringify(mixed) === JSON.stringify(e));
}
{
  // Every name of the built-in model and of every example: renamed, the text reads the same but for the name.
  const texts = [['the built-in model', RTM_DEFAULT_MODEL], ...EXAMPLES.map((x) => [x.id, x.text])];
  let tried = 0;
  const bad = [];
  for (const [id, text] of texts) {
    const names = RtmModel.namesOf(text);
    for (const [kind, set, field] of [['species', names.species, 'species'], ['parameter', names.parameters, 'parameters'], ['table', names.tables, 'tables']]) {
      for (const name of set) {
        const uses = RtmModel.usesOf(text, name, kind);
        // A species keeps its charge, which the page reads off the name.
        const charge = kind === 'species' ? (/([+-][0-9]*)$/.exec(name) || ['', ''])[1] : '';
        const to = kind === 'species' ? `Zq${name.slice(0, name.length - charge.length).replace(/[^A-Za-z0-9_]/g, '')}${charge}` : `zq_${name}`;
        tried += 1;
        const why = nameProblem(RtmModel, text, kind, name, to);
        if (why) { bad.push(`${id}: ${name} to ${to} refused: ${why}`); continue; }
        const e = renameEdit(text, uses.places, to);
        if (!e) { bad.push(`${id}: ${name} stands nowhere`); continue; }
        const out = made(text, e);
        const now = RtmModel.namesOf(out);
        const uses2 = RtmModel.usesOf(out, to, kind);
        const counts = (n) => [n.species.size, n.parameters.size, n.tables.size];
        if (!now[field].has(to) || now[field].has(name) || !same(counts(now), counts(names))
          || !same(uses2.places.map((p) => p.line), uses.places.map((p) => p.line))
          || made(out, renameEdit(out, uses2.places, name)) !== text) bad.push(`${id}: ${kind} ${name}`);
      }
    }
  }
  check(`every name of the built-in model and of the ${EXAMPLES.length} examples renamed by itself: the new name where the old one was, as many names of each kind, used on the same lines, and back again the text to the character`,
    bad.length === 0 && tried > 400, bad.slice(0, 4).join('; ') || `${tried} names`);
}
{
  /*
    What the compiler makes of a text after a renaming: as many species,
    reactions and equations, and as many warnings. The page reads a species'
    elements and its charge off its name, so the name tried is one that says
    the same of both: the formula's parts in the other order, CaSO4 as
    O4SCa, with the charge where it was.
  */
  const texts = [['the built-in model', RTM_DEFAULT_MODEL], ...EXAMPLES.map((x) => [x.id, x.text])];
  const size = (m) => [m.speciesNames.length, m.reactions ? m.reactions.length : null, m.n, m.warnings ? m.warnings.length : null];
  const formula = /^((?:[A-Z][a-z]?[0-9]*){2,})([+-][0-9]*)?$/;
  const turned = (name) => {
    const m = formula.exec(name);
    if (!m) return null;
    const to = m[1].match(/[A-Z][a-z]?[0-9]*/g).reverse().join('') + (m[2] || '');
    return to === name ? null : to;
  };
  let tried = 0;
  let ofSpecies = 0;
  const bad = [];
  for (const [id, text] of texts) {
    const names = RtmModel.namesOf(text);
    // A species that is not the water or the hydroxide, which the page knows by name as it knows H+.
    const species = [...names.species].find((n) => !/^(H2O|OH-)$/.test(n) && turned(n) && !nameProblem(RtmModel, text, 'species', n, turned(n)));
    const picks = [['species', species, species && turned(species)], ['parameter', [...names.parameters][0], `zq_${[...names.parameters][0]}`]]
      .filter((p) => p[1]);
    let base;
    try { base = RtmModel.compile(text); } catch (err) { bad.push(`${id} does not compile as it comes`); continue; }
    for (const [kind, name, to] of picks) {
      if (nameProblem(RtmModel, text, kind, name, to)) continue;
      tried += 1;
      if (kind === 'species') ofSpecies += 1;
      let after;
      try { after = RtmModel.compile(made(text, renameEdit(text, RtmModel.usesOf(text, name, kind).places, to))); } catch (err) {
        bad.push(`${id}: ${name} to ${to} does not compile: ${err.message.slice(0, 80)}`);
        continue;
      }
      if (!same(size(base), size(after))) bad.push(`${id}: ${name} to ${to}: ${size(base)} became ${size(after)}`);
    }
  }
  check('a species and a parameter of each renamed, and the text compiled again: as many species, reactions, equations and warnings as before',
    bad.length === 0 && tried >= 30 && ofSpecies >= 20, bad.slice(0, 4).join('; ') || `${tried} renamings compiled, ${ofSpecies} of a species`);
}
{
  // And a name that says something else of the species is one the page reads differently, which the Help says of a renaming.
  const text = (EXAMPLES.find((x) => x.id === 'exchangebeside') || {}).text || '';
  const uses = RtmModel.usesOf(text, 'HCl', 'species');
  let said = '';
  try { RtmModel.compile(made(text, renameEdit(text, uses.places, 'Acid'))); } catch (err) { said = err.message; }
  check('a species called by a name that is no formula has no elements: a total of chlorine in its <DATA> then counts nothing, and the compiler says so',
    uses.places.length > 0 && /tot\(Cl\)/.test(said), said.slice(0, 120) || 'it compiled');
}

/* ======================================================================
   5. A new name that will not do
   ====================================================================== */
console.log('\n--- a name refused ---');
{
  const text = RTM_DEFAULT_MODEL;
  const why = (to, kind = 'species', from = 'H2O2') => nameProblem(RtmModel, text, kind, from, to);
  check('none typed, and the name it has already', /Type the new name/.test(why('')) && /its name already/.test(why('H2O2')));
  check('a name with a blank in it', /no blanks/.test(why('H2 O2')));
  check('a name the compiler does not read as a species: one that starts with a digit, one with a sign in the middle',
    /cannot be a species/.test(why('2x')) && /cannot be a species/.test(why('H+O')), `${why('2x')} | ${why('H+O')}`);
  check('a name that is a species already, with the line it is on', /OH- is a species already, on line \d+/.test(why('OH-')), why('OH-'));
  const own = '<SPECIES>\nA 1 D=1e-9\nB 0 D=1e-9\n<PARAMETERS>\nbase all 2\n<REACTIONS>\nA => B, r = base*k*[A], k = 3\n';
  check('a species may be called D, for all the D= of the lines; a parameter not k, where a law has a k of its own',
    nameProblem(RtmModel, own, 'species', 'B', 'D') === '' && /k already stands in the text, on line 7/.test(nameProblem(RtmModel, own, 'parameter', 'base', 'k')),
    `${nameProblem(RtmModel, own, 'species', 'B', 'D')} | ${nameProblem(RtmModel, own, 'parameter', 'base', 'k')}`);
  check('  and the D= stay as they are when it is, and when it is called B again',
    (() => {
      const to = made(own, renameEdit(own, RtmModel.usesOf(own, 'B', 'species').places, 'D'));
      return to === own.replace('\nB 0', '\nD 0').replace('=> B', '=> D') && made(to, renameEdit(to, RtmModel.usesOf(to, 'D', 'species').places, 'B')) === own;
    })());
  check('a name that stands in the text without being listed: a word a rate law reads', /DOSE already stands in the text, on line \d+/.test(why('DOSE')), why('DOSE'));
  check('names that will do: a part in brackets, a charge, an underscore', why('Fe(OH)3') === '' && why('Ca+2') === '' && why('x_y') === '');
  const pText = '<SPECIES>\nA 1\nB 0\n<PARAMETERS>\nrate 2\nother 3\n<REACTIONS>\nA => B, r = rate*[A]\n';
  const whyP = (to) => nameProblem(RtmModel, pText, 'parameter', 'rate', to);
  const tText = '<TABLE feed>\nt  A\n0  1\n10 2\n<SPECIES>\nA 1\nB 0\n<PARAMETERS>\nrate all 2\n<REACTIONS>\n=> A, r = rate*feed(t, A)\nA => B, k = 1\n';
  const tNames = RtmModel.namesOf(tText);
  check('a name a table has is refused for a species and for a parameter, and a table\'s new name where a species has it',
    tNames.tables.has('feed') && /feed is a table already, on line \d+/.test(nameProblem(RtmModel, tText, 'species', 'A', 'feed'))
    && /feed is a table already/.test(nameProblem(RtmModel, tText, 'parameter', 'rate', 'feed'))
    && /A is a species already/.test(nameProblem(RtmModel, tText, 'table', 'feed', 'A')) && nameProblem(RtmModel, tText, 'table', 'feed', 'feed_2') === '',
    `${[...tNames.tables].join()} | ${nameProblem(RtmModel, tText, 'species', 'A', 'feed')} | ${nameProblem(RtmModel, tText, 'table', 'feed', 'A')}`);
  check('a parameter: a name of letters, digits and _, not one a species or another parameter has',
    whyP('k_1') === '' && /cannot be a parameter/.test(whyP('k-1')) && /other is a parameter already/.test(whyP('other')) && /A is a species already/.test(whyP('A')),
    `${whyP('k-1')} | ${whyP('other')} | ${whyP('A')}`);
}

/* ---------------------------------------------------------------------
   The way back from an edit the page set itself
   --------------------------------------------------------------------- */
console.log('\nthe page\'s own step back');
{
  const { history, breaksIn, TYPED_BREAKS, renameEdit: rename } = RtmEdit;
  const apply = (text, e) => text.slice(0, e.from) + e.insert + text.slice(e.to);
  check('line breaks counted, and no further than asked', breaksIn('') === 0 && breaksIn('a') === 0 && breaksIn('a\nb\n') === 2
    && breaksIn('\n'.repeat(50), 8) === 9 && breaksIn('\n'.repeat(8), 8) === 8, `${breaksIn('\n'.repeat(50), 8)}`);
  check('an edit is typed only with a few line breaks in it', Number.isInteger(TYPED_BREAKS) && TYPED_BREAKS >= 1 && TYPED_BREAKS <= 20, String(TYPED_BREAKS));

  const h = history();
  const t0 = 'one two three\nfour five six\n';
  const t1 = h.did(t0, 4, 7, 'TWO', { label: 'first' });
  check('an edit kept answers with the text it makes', t1 === 'one TWO three\nfour five six\n', t1);
  check('nothing is offered back for another text', h.undoFor(t0) === null && h.undoFor(`${t1} `) === null && h.redoFor(t1) === null && h.sizes().join() === '1,0');
  const u = h.undoFor(t1);
  check('for the text the edit left, the edit that takes it back, with its tag', !!u && apply(t1, u) === t0 && u.tag.label === 'first' && h.sizes().join() === '0,1',
    JSON.stringify(u));
  check('taken back once, it is not offered back again', h.undoFor(t1) === null && h.undoFor(t0) === null);
  const r = h.redoFor(t0);
  check('for the text taking it back left, the edit again', !!r && apply(t0, r) === t1 && r.tag.label === 'first' && h.sizes().join() === '1,0', JSON.stringify(r));
  check('and done again it can be taken back again', apply(t1, h.undoFor(t1)) === t0 && apply(t0, h.redoFor(t0)) === t1);

  // Two edits one after another: back in their order, and again in theirs.
  const t2 = h.did(t1, 0, 3, '1');
  check('the later of two edits is the one taken back first', h.undoFor(t1) === null && apply(t2, h.undoFor(t2)) === t1 && apply(t1, h.undoFor(t1)) === t0
    && h.sizes().join() === '0,2');
  check('and the earlier the one done again first', h.redoFor(t1) === null && apply(t0, h.redoFor(t0)) === t1 && apply(t1, h.redoFor(t1)) === t2);
  // A new edit after one was taken back: there is nothing to do again.
  h.undoFor(t2);
  const t3 = h.did(t1, 0, 0, '> ');
  check('an edit made after one was taken back leaves nothing to do again', h.redoFor(t1) === null && h.sizes().join() === '2,0' && apply(t3, h.undoFor(t3)) === t1);

  // An edit that puts nothing in, one that takes nothing out, one at the text's end.
  const k = history();
  const cut = k.did('abcdef', 2, 4, '');
  const put = k.did(cut, 4, 4, 'XYZ');
  check('an edit that takes out, and one that only puts in at the end', cut === 'abef' && put === 'abefXYZ'
    && apply(put, k.undoFor(put)) === cut && apply(cut, k.undoFor(cut)) === 'abcdef' && apply('abcdef', k.redoFor('abcdef')) === cut);

  // Every renaming of the built-in model, kept, taken back and done again.
  const names = RtmModel.namesOf(RTM_DEFAULT_MODEL);
  const big = history();
  let wrong = 0;
  let tried = 0;
  for (const name of names.species) {
    const uses = RtmModel.usesOf(RTM_DEFAULT_MODEL, name, 'species');
    const e = rename(RTM_DEFAULT_MODEL, uses.places, `${name.replace(/[+-]\d*$/, '')}Zq`);
    if (!e) continue;
    tried += 1;
    const after = big.did(RTM_DEFAULT_MODEL, e.from, e.to, e.insert, { name });
    const back = big.undoFor(after);
    if (!back || apply(after, back) !== RTM_DEFAULT_MODEL || back.tag.name !== name) wrong += 1;
    const again = big.redoFor(RTM_DEFAULT_MODEL);
    if (!again || apply(RTM_DEFAULT_MODEL, again) !== after) wrong += 1;
    big.undoFor(after);
  }
  check('every species of the built-in model renamed, taken back and renamed again: the text to the character each way', tried >= 30 && wrong === 0, `${tried} tried, ${wrong} wrong`);

  // What is kept is bounded: by how many, and by how much text.
  const few = history({ most: 3 });
  let text = 'x';
  const made = [text];
  for (let i = 0; i < 6; i += 1) { text = few.did(text, text.length, text.length, String(i)); made.push(text); }
  let backs = 0;
  for (let i = made.length - 1; i > 0; i -= 1) { const e = few.undoFor(made[i]); if (!e) break; backs += 1; }
  check('the last three edits are kept where three are asked for', few.sizes().join() === '0,3' && backs === 3, `${few.sizes().join()} ${backs}`);
  const small = history({ most: 50, mostChars: 5000 });
  let long = 'y'.repeat(1000);
  for (let i = 0; i < 10; i += 1) long = small.did(long, 0, 1, 'z');
  check('and fewer where their texts together pass what is asked for, the last always', small.sizes()[0] >= 1 && small.sizes()[0] <= 3 && !!small.undoFor(long),
    small.sizes().join());
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) console.log(`failed: ${failures.join(', ')}`);
process.exitCode = failures.length ? 1 : 0;

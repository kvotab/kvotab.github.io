/* ==========================================================================
   RTM.HTML: THE MODEL TEXT'S EDITING AIDS, THE RULES

   What Find, Replace, Rename and the commenting of lines do to a text, with
   no page in it: each answers with one edit -- { from, to, insert }, the
   characters from `from` up to `to` replaced by `insert` -- which the page
   then makes as if it were typed (rtm-ui-edit.js), so that the browser's own
   undo takes it back in one step.

     findAll(text, what, opts)        every place `what` stands
     replaceAllEdit(text, ranges, by) those places replaced, as one edit
     commentEdit(text, start, end)    the lines of a selection commented out,
                                      or given back
     renameEdit(text, places, to)     a name changed at every place it stands
     nameProblem(model, text, ...)    why a new name will not do, or ''

   rtm/tests/test-edit.js runs these in Node.

   One global, RtmEdit.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmEdit = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** How many places Find marks and steps through; every one is counted. */
  const FIND_MOST = 5000;

  /**
   * A text in lower case and as long as it was, unit for unit, so that a
   * place found in it is the same place in the text: a letter whose lower
   * case is two units (the Turkish dotted I) is left as it is.
   */
  function lowerSame(text) {
    const s = String(text);
    // Nothing past ASCII, which is nearly every model text: the language's own.
    if (!/[^\u0000-\u007f]/.test(s)) return s.toLowerCase();
    let out = '';
    for (let i = 0; i < s.length; i += 1) {
      const low = s[i].toLowerCase();
      out += low.length === 1 ? low : s[i];
    }
    return out;
  }

  const isWordChar = (c) => c !== undefined && /[A-Za-z0-9_]/.test(c);

  /**
   * Every place `what` stands in `text`, one after another and never one over
   * another: { ranges: [[from, to], ...], total }, the first `most` of them
   * as ranges and all of them counted.
   *
   * Capitals count only with matchCase. With wholeWord a place is one where
   * what was typed is not part of a longer word: no letter, digit or _
   * against an end of it that is itself a letter, a digit or _. An end that
   * is something else -- the + of H+ -- asks nothing of what follows it.
   */
  function findAll(text, what, { matchCase = false, wholeWord = false, most = FIND_MOST } = {}) {
    const s = String(text);
    const w = String(what == null ? '' : what);
    if (!w) return { ranges: [], total: 0 };
    const hay = matchCase ? s : lowerSame(s);
    const needle = matchCase ? w : lowerSame(w);
    const wordStart = wholeWord && isWordChar(w[0]);
    const wordEnd = wholeWord && isWordChar(w[w.length - 1]);
    const ranges = [];
    let total = 0;
    for (let at = hay.indexOf(needle); at >= 0;) {
      const end = at + needle.length;
      if ((wordStart && isWordChar(s[at - 1])) || (wordEnd && isWordChar(s[end]))) {
        at = hay.indexOf(needle, at + 1);
        continue;
      }
      total += 1;
      if (ranges.length < most) ranges.push([at, end]);
      at = hay.indexOf(needle, end);
    }
    return { ranges, total };
  }

  /**
   * The places of `ranges` (in order, none over another) each replaced by
   * `by`, or by what a place has of its own, [from, to, own], as one edit from
   * the first of them to the last: { from, to, insert, count }; null where
   * there is none.
   */
  function replaceAllEdit(text, ranges, by) {
    if (!ranges || !ranges.length) return null;
    const s = String(text);
    const from = ranges[0][0];
    const to = ranges[ranges.length - 1][1];
    let insert = '';
    let at = from;
    for (const [a, b, own] of ranges) {
      insert += s.slice(at, a) + (own === undefined ? by : own);
      at = b;
    }
    return { from, to, insert, count: ranges.length };
  }

  /**
   * The lines a selection touches commented out, or given back: an edit, and
   * where the selection is afterwards -- { from, to, insert, selStart, selEnd,
   * commented }.
   *
   * The lines are those from the one the selection starts on to the one it
   * ends on; a selection that ends at the very start of a line does not
   * touch that line. Where every one of them with anything on it is a
   * comment already -- a # first on it -- the # is taken off each, with the
   * one blank after it; otherwise "# " is put before each, at the least
   * indent among them, so that the # stand in a column. Lines with nothing
   * on them are left alone. A caret alone stays on the character it was on;
   * a selection becomes the lines changed, whole.
   */
  function commentEdit(text, selStart, selEnd) {
    const s = String(text);
    const a = Math.max(0, Math.min(selStart, selEnd));
    let b = Math.max(selStart, selEnd);
    if (b > a && s[b - 1] === '\n') b -= 1;
    const from = s.lastIndexOf('\n', a - 1) + 1;
    let to = s.indexOf('\n', b);
    if (to < 0) to = s.length;
    const lines = s.slice(from, to).split('\n');
    const inked = lines.filter((l) => l.trim() !== '');
    if (!inked.length) return null;
    const commented = !inked.every((l) => /^\s*#/.test(l));
    let caret = a;
    let out;
    if (commented) {
      const indent = Math.min(...inked.map((l) => l.length - l.trimStart().length));
      let pos = from;
      out = lines.map((l) => {
        const here = pos;
        pos += l.length + 1;
        if (l.trim() === '') return l;
        if (selStart === selEnd && a >= here + indent && a <= here + l.length) caret = a + 2;
        return `${l.slice(0, indent)}# ${l.slice(indent)}`;
      });
    } else {
      let pos = from;
      out = lines.map((l) => {
        const here = pos;
        pos += l.length + 1;
        const m = /^(\s*)#( ?)/.exec(l);
        if (!m) return l;
        const cut = 1 + m[2].length;
        const hash = here + m[1].length;
        if (selStart === selEnd && a >= here && a <= here + l.length) caret = a <= hash ? a : Math.max(hash, a - cut);
        return m[1] + l.slice(m[0].length);
      });
    }
    const insert = out.join('\n');
    const collapsed = selStart === selEnd;
    return { from, to, insert, commented, selStart: collapsed ? caret : from, selEnd: collapsed ? caret : from + insert.length };
  }

  /**
   * A name changed at every place it stands -- places as RtmModel.usesOf
   * gives them, { line, start, end } with the line counted from 1 and the
   * columns within it -- as one edit from the first place to the last:
   * { from, to, insert, count, lines }; null where there is no place. A place
   * with a `to` of its own becomes that: several names changed at once.
   */
  function renameEdit(text, places, to) {
    if (!places || !places.length) return null;
    const s = String(text);
    // Where each line begins.
    const starts = [0];
    for (let i = s.indexOf('\n'); i >= 0; i = s.indexOf('\n', i + 1)) starts.push(i + 1);
    const ranges = places
      .filter((p) => p.line >= 1 && p.line <= starts.length)
      .map((p) => [starts[p.line - 1] + p.start, starts[p.line - 1] + p.end, p.to])
      .sort((x, y) => x[0] - y[0]);
    const edit = replaceAllEdit(s, ranges, to);
    if (!edit) return null;
    return { ...edit, lines: new Set(places.map((p) => p.line)).size };
  }

  /**
   * Why `to` will not do as the new name of `from`, a species, a parameter
   * or a table (kind) of the text; '' where it will.
   *
   * What a name may be is asked of the compiler itself (model: RtmModel), by
   * giving it the name in a two-line text and seeing whether it reads it as
   * one, so that the rule here cannot drift from the rule there. A name that
   * already stands in the text is refused: two things would become one. A
   * word of the language is no name there -- a species may be called D, for
   * all the D= on the lines -- but a constant a reaction has of its own is.
   */
  function nameProblem(model, text, kind, from, to) {
    const name = String(to == null ? '' : to);
    if (!name) return 'Type the new name.';
    if (name === from) return `${from} is its name already.`;
    if (/\s/.test(name)) return 'A name has no blanks in it.';
    const reads = kind === 'species' ? model.namesOf(`<SPECIES>\n${name} 1`).species.has(name)
      : model.namesOf(`<PARAMETERS>\n${name} 1`).parameters.has(name);
    if (!reads) {
      return kind === 'species'
        ? `${name} cannot be a species: a name starts with a letter, goes on with letters, digits and _ (a part in `
          + 'brackets, as in Fe(OH)3), and has its charge last, as in Ca+2 or Cl-.'
        : `${name} cannot be a ${kind}: a name starts with a letter or _, and goes on with letters, digits and _.`;
    }
    const names = model.namesOf(text);
    const lineOf = (k, n) => {
      const u = model.usesOf(text, n, k, true);
      return u.places.length ? u.places[0].line : 0;
    };
    for (const [k, set, word] of [['species', names.species, 'a species'], ['parameter', names.parameters, 'a parameter'],
      ['table', names.tables, 'a table']]) {
      if (!set.has(name)) continue;
      const line = lineOf(k, name);
      return `${name} is ${word} already${line ? `, on line ${line}` : ''}: the two would become one.`;
    }
    // Not a name the text gives, and still standing in it where this kind of name is read: a word of a rate law, say.
    const line = lineOf(kind, name);
    if (line) return `${name} already stands in the text, on line ${line}: the two would become one.`;
    return '';
  }

  /**
   * The most line breaks an edit is typed into the text box with, as if by
   * hand (rtm-ui-edit.js typeOver). A browser types a text a line at a time,
   * and Chrome goes over the whole box again at each line break: an edit of
   * 156 lines took it 1.9 s in the built-in model and one of 479 lines 17 s
   * in the longest example (2026-12). Past this many the page sets the text
   * itself, at once, and keeps the way back itself (history).
   */
  const TYPED_BREAKS = 8;

  /** How many line breaks a text has, counted no further than `most` + 1. */
  function breaksIn(text, most = Infinity) {
    let n = 0;
    for (let i = text.indexOf('\n'); i >= 0 && n <= most; i = text.indexOf('\n', i + 1)) n += 1;
    return n;
  }

  /**
   * THE WAY BACK FROM AN EDIT THE PAGE SET ITSELF, which the browser's own
   * undo knows nothing of. Each edit is kept with the text before it and the
   * text after it, and is offered back only for exactly the text it left:
   * undoFor(text) answers with the edit that takes the last one back where
   * `text` is what that one left, and null otherwise -- so that whatever
   * has been typed since is first taken back by the browser's undo, a step
   * at a time, and this is then the next step. redoFor(text) is the same
   * the other way, for the text an undo left.
   *
   * An edit is { from, to, insert }: characters from to to replaced by
   * insert; `tag` is the caller's own and comes back with it. The last
   * `most` edits are kept, and fewer where their texts together pass
   * `mostChars` characters.
   */
  function history({ most = 20, mostChars = 8000000 } = {}) {
    const undo = [];
    const redo = [];
    const chars = (e) => e.before.length + e.after.length;
    function trim() {
      let total = undo.reduce((n, e) => n + chars(e), 0);
      while (undo.length > most || (undo.length > 1 && total > mostChars)) total -= chars(undo.shift());
    }
    return {
      /** An edit about to be made to `before`: kept. The text it makes. */
      did(before, from, to, insert, tag) {
        const s = String(before);
        const e = { from, removed: s.slice(from, to), inserted: String(insert), before: s,
          after: s.slice(0, from) + insert + s.slice(to), tag };
        redo.length = 0;
        undo.push(e);
        trim();
        return e.after;
      },
      undoFor(text) {
        const e = undo[undo.length - 1];
        if (!e || e.after !== text) return null;
        undo.pop();
        redo.push(e);
        return { from: e.from, to: e.from + e.inserted.length, insert: e.removed, tag: e.tag };
      },
      redoFor(text) {
        const e = redo[redo.length - 1];
        if (!e || e.before !== text) return null;
        redo.pop();
        undo.push(e);
        return { from: e.from, to: e.from + e.removed.length, insert: e.inserted, tag: e.tag };
      },
      /** How many edits can be taken back, and how many done again. */
      sizes: () => [undo.length, redo.length],
    };
  }

  return { FIND_MOST, TYPED_BREAKS, lowerSame, findAll, replaceAllEdit, commentEdit, renameEdit, nameProblem, breaksIn, history };
}));

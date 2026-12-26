/* ==========================================================================
   PYLAB.HTML: THE LANGUAGE ON THE PAGE'S SIDE

   PL.lang.lineTokens(line, state)
                             [[class, text], ...] of a line (class: k keyword,
                             s string, c comment, sc section title, w command
                             word, x shell, e unfinished string, null plain);
                             state carries open block comments and brackets
                             from line to line
   PL.lang.highlight(text)   HTML of the coloured lines (one .ln per line)
   PL.lang.highlightPython(src)  the same for Python
   PL.lang.complete(text)    whether a command can run as typed, or Enter
                             should open another line (an open block or
                             bracket)
   PL.lang.sections(text)    the line ranges of the %% sections
   PL.lang.indent(text, unit)  the text indented by its blocks (smart indent)
   PL.lang.blockIndent(before, word, unit)  where an end or a block's middle
                             typed on a new line belongs
   PL.lang.nextIndent(line, unit)  the indentation of the line after line
   PL.lang.wordAt(text, pos)  the name the caret is in or beside
   PL.lang.names(text)       the names in a text's code, each with how often
   PL.lang.matchAt(text, pos)  the bracket or block word at the caret and
                             its partner
   PL.lang.statementEnd(text, line, col)  where the statement at a place ends
   PL.lang.functions(text)   the functions a text defines, each with its line
   PL.lang.callAt(text, pos)  the call whose parentheses a place is in
   PL.lang.moved(was, now)   where the lines of a text are after a change of it
   PL.lang.KEYWORDS          the words that are no names
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});

  const KEYWORDS = new Set(['break', 'case', 'catch', 'classdef', 'continue', 'else', 'elseif', 'end', 'for', 'function',
    'global', 'if', 'otherwise', 'parfor', 'persistent', 'return', 'spmd', 'switch', 'try', 'while']);
  const OPENERS = new Set(['if', 'for', 'parfor', 'while', 'switch', 'try', 'function', 'spmd', 'classdef']);
  const MIDDLES = new Set(['else', 'elseif', 'case', 'otherwise', 'catch']);

  const esc = (s) => s.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));

  /* Whether the line's first word starts command syntax (hold on, format
     long g): a name, a space, then a word that is not an operator followed
     by a space, an = or a (. */
  function commandWords(line) {
    const m = /^(\s*)([A-Za-z]\w*)([ \t]+)(?=\S)/.exec(line);
    if (!m) return -1;
    if (KEYWORDS.has(m[2])) return -1;
    const rest = line.slice(m[0].length);
    if (/^[=(]/.test(rest) && !/^==/.test(rest)) return -1;
    if (/^[;,%]/.test(rest) || rest.startsWith('...')) return -1;
    if (/^(==|~=|<=|>=|&&|\|\||\.\^|\.\*|\.\/|\.\\|[-+*\/\\^<>&|:])(\s|$)/.test(rest)) return -1;
    return m[0].length;
  }

  /* The tokens of one line, given whether a block comment is open. */
  function lineTokens(line, state) {
    const out = [];
    const t = line.trim();
    if (state.block > 0 || t === '%{') {
      if (t === '%{') state.block += 1;
      else if (t === '%}') state.block -= 1;
      out.push(['c', line]);
      return out;
    }
    if (/^\s*%%(\s|$)/.test(line)) {
      out.push(['sc', line]);
      return out;
    }
    let i = 0;
    const n = line.length;
    let prevValue = false;   // the last token ends a value (a quote after it is a transpose)
    let depth = state.depth || 0;
    const cmdAt = depth === 0 ? commandWords(line) : -1;
    if (cmdAt > 0) {
      // the command's own name stays plain
      out.push([null, line.slice(0, cmdAt)]);
      // the words up to a comment, a ; or a , outside quotes
      let j = cmdAt;
      let q = false;
      while (j < n) {
        const ch = line[j];
        if (q) { if (ch === "'") { if (line[j + 1] === "'") { j += 2; continue; } q = false; } j++; continue; }
        if (ch === "'") { q = true; j++; continue; }
        if (ch === '%' || ch === ';' || ch === ',') break;
        j++;
      }
      out.push(['w', line.slice(cmdAt, j)]);
      i = j;
    }
    while (i < n) {
      const c = line[i];
      if (c === '%') { out.push(['c', line.slice(i)]); break; }
      if (line.startsWith('...', i)) { out.push(['c', line.slice(i)]); break; }
      if (c === '!' && line.slice(0, i).trim() === '') { out.push(['x', line.slice(i)]); break; }
      if (c === "'" && !prevValue) {
        let j = i + 1;
        while (j < n) {
          if (line[j] === "'") { if (line[j + 1] === "'") { j += 2; continue; } break; }
          j++;
        }
        if (j >= n) { out.push(['e', line.slice(i)]); i = n; break; }
        out.push(['s', line.slice(i, j + 1)]);
        i = j + 1;
        prevValue = true;
        continue;
      }
      if (c === '"') {
        let j = i + 1;
        while (j < n) {
          if (line[j] === '"') { if (line[j + 1] === '"') { j += 2; continue; } break; }
          j++;
        }
        if (j >= n) { out.push(['e', line.slice(i)]); i = n; break; }
        out.push(['s', line.slice(i, j + 1)]);
        i = j + 1;
        prevValue = true;
        continue;
      }
      if (/[A-Za-z]/.test(c)) {
        const m = /^[A-Za-z]\w*/.exec(line.slice(i));
        const w = m[0];
        const afterDot = i > 0 && line[i - 1] === '.';
        if (KEYWORDS.has(w) && !afterDot) {
          // `end` inside brackets is an index, not a block's end
          out.push([depth > 0 && w === 'end' ? null : 'k', w]);
          prevValue = w === 'end';
        } else {
          out.push([null, w]);
          prevValue = true;
        }
        i += w.length;
        continue;
      }
      if (/[0-9.]/.test(c) && (c !== '.' || /[0-9]/.test(line[i + 1] || ''))) {
        const m = /^(?:\d+\.?\d*|\.\d+)(?:[eEdD][+-]?\d+)?[ij]?/.exec(line.slice(i));
        if (m && m[0]) {
          out.push([null, m[0]]);
          i += m[0].length;
          prevValue = true;
          continue;
        }
      }
      if (c === ' ' || c === '\t') {
        let j = i;
        while (j < n && (line[j] === ' ' || line[j] === '\t')) j++;
        out.push([null, line.slice(i, j)]);
        // inside [ ] or { }, a space ends a value: a quote after it starts text
        if (depth > 0) prevValue = false;
        i = j;
        continue;
      }
      if ('([{'.includes(c)) depth += 1;
      if (')]}'.includes(c)) depth = Math.max(0, depth - 1);
      if (c === '.' && line[i + 1] === "'") { out.push([null, ".'"]); i += 2; prevValue = true; continue; }
      prevValue = ')]}'.includes(c) || (c === "'" && prevValue);
      out.push([null, c]);
      i += 1;
    }
    state.depth = depth;
    return out;
  }

  /* The tokens of every line of a text; a [ or { left open carries over to the lines after it. */
  function tokens(text) {
    const state = { block: 0, depth: 0 };
    return text.split('\n').map((line) => lineTokens(line, state));
  }

  /* A line's keywords, and the first when the line starts with it. */
  function keywordsOf(line, toks) {
    const words = toks.filter(([c]) => c === 'k').map(([, s]) => s);
    return { words, first: words.length && line.trim().startsWith(words[0]) ? words[0] : null };
  }

  function lineHtml(toks) {
    let h = '';
    for (const [cls, s] of toks) {
      if (!s) continue;
      h += cls ? `<span class="t-${cls}">${esc(s)}</span>` : esc(s);
    }
    return h;
  }

  function highlight(text) {
    const lines = tokens(text);
    return lines.map((toks) => `<span class="ln">${lineHtml(toks)}</span>`).join('');
  }

  /* Whether a command is complete: no block left open and no [ or {
     open. An unclosed ( is complete (the engine reports it). */
  function complete(text) {
    const state = { block: 0, depth: 0 };
    let blocks = 0;
    let brackets = 0;
    let continued = false;
    const lines = text.split('\n');
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      const toks = lineTokens(line, state);
      continued = false;
      for (const [cls, s] of toks) {
        if (cls === 'k') {
          if (OPENERS.has(s)) blocks += 1;
          else if (s === 'end') blocks -= 1;
        } else if (cls === null) {
          for (const ch of s) {
            if (ch === '[' || ch === '{') brackets += 1;
            else if (ch === ']' || ch === '}') brackets -= 1;
          }
        } else if (cls === 'c' && s.startsWith('...')) {
          continued = true;
        }
      }
    }
    if (state.block > 0) return false;
    if (continued) return false;
    return blocks <= 0 && brackets <= 0;
  }

  /* Sections: [{start, end, title}] in 0-based line numbers. */
  function sections(text) {
    const lines = text.split('\n');
    const out = [];
    let start = 0;
    let title = '';
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*%%(\s|$)/.test(lines[i])) {
        if (i > start || out.length) out.push({ start, end: i - 1, title });
        start = i;
        title = lines[i].replace(/^\s*%%\s?/, '');
      }
    }
    out.push({ start, end: lines.length - 1, title });
    return out.filter((s) => s.end >= s.start);
  }

  /* The indentation (in units) each line should have, from the blocks around it. A switch opens two levels, so that
     its cases, a level out from their bodies like any block's middle, sit one level inside it. */
  function indentLevels(text) {
    const state = { block: 0, depth: 0 };
    const lines = text.split('\n');
    let level = 0;
    const out = [];
    const stack = [];
    for (const line of lines) {
      const { words, first } = keywordsOf(line, lineTokens(line, state));
      out.push(first === 'end' || MIDDLES.has(first) ? Math.max(0, level - 1) : level);
      for (const w of words) {
        if (OPENERS.has(w)) { level += 1; stack.push(w); if (w === 'switch') { level += 1; } }
        else if (w === 'end') {
          const opened = stack.pop();
          level = Math.max(0, level - 1 - (opened === 'switch' ? 1 : 0));
        }
      }
    }
    return out;
  }

  function indent(text, unit = '    ') {
    const levels = indentLevels(text);
    return text.split('\n').map((l, i) => {
      const t = l.replace(/^\s+/, '');
      return t ? unit.repeat(levels[i]) + t : '';
    }).join('\n');
  }

  /* Where a line starting with end or a block's middle (else, elseif, catch, case, otherwise) belongs, from the text
     before it: the indentation of the line that opened its block, as the file has it (a function's body indented or
     not); a case or otherwise that of the switch's first case, or one unit inside the switch. null when no block is
     open. A class's properties, methods, events and enumeration blocks and a function's arguments block count when
     they head their line. */
  function blockIndent(before, word, unit = '    ') {
    const state = { block: 0, depth: 0 };
    const stack = [];
    for (const line of before.split('\n')) {
      const inComment = state.block > 0;
      const { words, first } = keywordsOf(line, lineTokens(line, state));
      const lead = /^\s*/.exec(line)[0];
      const top = stack[stack.length - 1];
      if ((first === 'case' || first === 'otherwise') && top && top.w === 'switch' && top.cases == null) top.cases = lead;
      if (!inComment && /^\s*(properties|methods|events|enumeration|arguments)\b\s*(\([^)]*\))?\s*(%.*)?$/.test(line)) stack.push({ w: 'section', lead });
      for (const w of words) {
        if (OPENERS.has(w)) stack.push({ w, lead });
        else if (w === 'end') stack.pop();
      }
    }
    const top = stack[stack.length - 1];
    if (!top) return null;
    if (word === 'case' || word === 'otherwise') return top.w === 'switch' ? (top.cases != null ? top.cases : top.lead + unit) : null;
    return top.lead;
  }

  /* The indentation to give a new line after `line` (Enter in the Editor). */
  function nextIndent(prevLine, unit = '    ') {
    const lead = /^\s*/.exec(prevLine)[0];
    const { words, first } = keywordsOf(prevLine, lineTokens(prevLine, { block: 0, depth: 0 }));
    let delta = 0;
    for (const w of words) {
      if (OPENERS.has(w)) delta += 1;
      else if (w === 'end') delta -= 1;
    }
    if (MIDDLES.has(first)) delta += 1;
    if (first === 'function' && delta > 0) delta = 0;
    if (delta > 0) return lead + unit;
    if (delta < 0 && first !== 'end') return lead.slice(0, Math.max(0, lead.length - unit.length));
    return lead;
  }

  /* ---- what the Editor asks about the text around its caret --------------------------------- */
  const WORD = /[A-Za-z0-9_]/;
  const PAIRS = { '(': ')', '[': ']', '{': '}' };
  const CLOSERS = { ')': '(', ']': '[', '}': '{' };
  // a class's and a function's blocks that are no keywords: they open a block when they head their line
  const SECTION_LINE = /^(\s*)(properties|methods|events|enumeration|arguments)\b\s*(\([^)]*\))?\s*(%.*)?$/;

  /* The name the caret is in or beside (pos an offset in text): { from, to, word }, or null where there is
     none. A name starts with a letter, as the language's names do. */
  function wordAt(text, pos) {
    let a = pos;
    let b = pos;
    while (a > 0 && WORD.test(text[a - 1])) a--;
    while (b < text.length && WORD.test(text[b])) b++;
    while (a < b && !/[A-Za-z]/.test(text[a])) a++;
    return a < b && pos >= a ? { from: a, to: b, word: text.slice(a, b) } : null;
  }

  /* The names a text's code holds (not its comments or its quoted text, and not the fields after a dot), each
     with how often: Map name -> count. */
  function names(text) {
    const out = new Map();
    const state = { block: 0, depth: 0 };
    for (const line of text.split('\n')) {
      let at = 0;
      for (const [cls, s] of lineTokens(line, state)) {
        const from = at;
        at += s.length;
        if (cls !== null) continue;
        // (a command's own name comes with the blanks around it)
        const w = s.trim();
        if (!/^[A-Za-z]\w*$/.test(w)) continue;
        if (line[from + s.indexOf(w) - 1] === '.') continue;
        out.set(w, (out.get(w) || 0) + 1);
      }
    }
    return out;
  }

  /* Where the bracket opened at j of s is closed, in s; -1 when it is not. */
  function closeOf(s, j) {
    let d = 0;
    for (let k = j; k < s.length; k++) {
      const c = s[k];
      if (c === '(' || c === '[' || c === '{') d += 1;
      else if (c === ')' || c === ']' || c === '}') { d -= 1; if (d === 0) return k; }
    }
    return -1;
  }

  /* The names a text's code gives a value: the left sides of its assignments (x = , x(3) = , s.f = ,
     [a, b] = ), the variables of its for loops, what its functions take and give back, and its global and
     persistent names. A Set. A name with = after it inside brackets is an argument's name and no variable. */
  function assigned(text) {
    const out = new Set();
    const state = { block: 0, depth: 0 };
    const add = (s) => { for (const m of s.replace(/\([^)]*\)|\{[^}]*\}/g, '').matchAll(/(^|[^.\w])([A-Za-z]\w*)/g)) out.add(m[2]); };
    for (const line of text.split('\n')) {
      const inside = state.depth > 0;      // a line in an open bracket starts no statement
      // the line with its comments, its quoted text and a command's words blanked: places stay where they are
      let code = '';
      for (const [cls, s] of lineTokens(line, state)) code += (cls === null || cls === 'k' || !/^(c|sc|s|e|w|x)$/.test(cls)) ? s : ' '.repeat(s.length);
      if (inside) continue;
      let m = /^\s*function\s+(?:(\[[^\]]*\]|[A-Za-z]\w*)\s*=\s*)?[A-Za-z][\w.]*\s*(?:\(([^)]*)\))?/.exec(code);
      if (m) { add(m[1] || ''); add(m[2] || ''); continue; }
      m = /^\s*(?:global|persistent)\s+([^;,]*)/.exec(code);
      if (m) { add(m[1]); continue; }
      const n = code.length;
      let depth = 0;
      let start = true;
      for (let i = 0; i < n; i++) {
        const c = code[i];
        if (start && !/\s/.test(c)) {
          start = false;
          const rest = code.slice(i);
          const f = /^(?:for|parfor)\s*\(?\s*([A-Za-z]\w*)\s*=/.exec(rest);
          if (f) out.add(f[1]);
          let j = -1;
          let lhs = null;
          if (c === '[') {
            const e = closeOf(code, i);
            if (e > 0) { lhs = code.slice(i + 1, e); j = e + 1; }
          } else if (!f && /[A-Za-z]/.test(c)) {
            const w = /^[A-Za-z]\w*/.exec(rest)[0];
            if (!KEYWORDS.has(w)) {
              lhs = w;
              j = i + w.length;
              // what is indexed, or a field of it: a(3), c{2}, s.f, s.(name)
              for (;;) {
                const ch = code[j];
                if (ch === '(' || ch === '{') {
                  const e = closeOf(code, j);
                  if (e < 0) { lhs = null; break; }
                  j = e + 1;
                } else if (ch === '.' && /[A-Za-z]/.test(code[j + 1] || '')) {
                  j += 1 + /^\w+/.exec(code.slice(j + 1))[0].length;
                } else if (ch === '.' && code[j + 1] === '(') {
                  const e = closeOf(code, j + 1);
                  if (e < 0) { lhs = null; break; }
                  j = e + 1;
                } else break;
              }
            }
          }
          if (lhs !== null && /^\s*=(?!=)/.test(code.slice(j))) add(lhs);
        }
        if (c === '(' || c === '[' || c === '{') depth += 1;
        else if (c === ')' || c === ']' || c === '}') depth = Math.max(0, depth - 1);
        else if ((c === ';' || c === ',') && depth === 0) start = true;
      }
    }
    return out;
  }

  /* The bracket or the block word at the caret, and its partner: { at: [from, to], mate: [from, to] } in
     offsets of text, mate null where it has none; null when the caret is at neither. A bracket counts when
     the caret is just before it or just after it (the one after first), a block's opening word (if, for,
     function...) or its end when the caret is in it or at either side of it. Brackets and words in comments
     and in quoted text are not counted, and neither is the end that stands in an index. */
  function matchAt(text, pos) {
    const near = (PAIRS[text[pos]] || CLOSERS[text[pos]] || PAIRS[text[pos - 1]] || CLOSERS[text[pos - 1]]) ? true : false;
    const w = wordAt(text, pos);
    const wordy = !!w && (OPENERS.has(w.word) || w.word === 'end' || /^(properties|methods|events|enumeration|arguments)$/.test(w.word));
    if (!near && !wordy) return null;
    const state = { block: 0, depth: 0 };
    const marks = [];                 // { a, b, mate (an index into marks, or -1) }
    const brackets = [];              // the open ones: indices into marks
    const blocks = [];
    let off = 0;
    for (const line of text.split('\n')) {
      const inComment = state.block > 0;
      const toks = lineTokens(line, state);
      const sec = !inComment && toks.length && toks[0][0] !== 'c' && toks[0][0] !== 'sc' ? SECTION_LINE.exec(line) : null;
      if (sec) { blocks.push(marks.length); marks.push({ a: off + sec[1].length, b: off + sec[1].length + sec[2].length, mate: -1 }); }
      let i = off;
      for (const [cls, s] of toks) {
        if (cls === 'k' && (OPENERS.has(s) || s === 'end')) {
          const k = marks.length;
          marks.push({ a: i, b: i + s.length, mate: -1 });
          if (s !== 'end') blocks.push(k);
          else if (blocks.length) { const o = blocks.pop(); marks[o].mate = k; marks[k].mate = o; }
        } else if (cls === null && s.length === 1 && (PAIRS[s] || CLOSERS[s])) {
          const k = marks.length;
          marks.push({ a: i, b: i + 1, mate: -1 });
          if (PAIRS[s]) brackets.push(k);
          else if (brackets.length && text[marks[brackets[brackets.length - 1]].a] === CLOSERS[s]) { const o = brackets.pop(); marks[o].mate = k; marks[k].mate = o; }
        }
        i += s.length;
      }
      off += line.length + 1;
    }
    const pick = (test) => marks.find(test);
    const m = pick((x) => x.b - x.a === 1 && x.a === pos && (PAIRS[text[x.a]] || CLOSERS[text[x.a]]))
      || pick((x) => x.b - x.a === 1 && x.b === pos && (PAIRS[text[x.a]] || CLOSERS[text[x.a]]))
      || pick((x) => x.b - x.a > 1 && x.a <= pos && pos <= x.b);
    if (!m) return null;
    const mate = m.mate >= 0 ? marks[m.mate] : null;
    return { at: [m.a, m.b], mate: mate ? [mate.a, mate.b] : null };
  }

  /* Where the statement ends that stands at column col (0-based) of a line (0-based): { at, sep }, the offset in text
     just after its code, and the ; or , that ends it there ('' for a line's or a comment's start). A bracket still
     open and ... carry it on to the next line. */
  function statementEnd(text, line, col) {
    const lines = text.split('\n');
    const state = { block: 0, depth: 0 };
    let off = 0;
    for (let i = 0; i < line && i < lines.length; i++) { lineTokens(lines[i], state); off += lines[i].length + 1; }
    const outer = state.depth;
    let depth = outer;
    for (let i = line; i < lines.length; i++) {
      const toks = lineTokens(lines[i], state);
      let c = 0, end = 0, on = false;
      for (const [cls, s] of toks) {
        const from = c;
        c += s.length;
        if (cls === 'c' || cls === 'sc') { on = s.startsWith('...'); break; }
        if (cls === null && s.length === 1) {
          if ('([{'.includes(s)) depth += 1;
          else if (')]}'.includes(s)) depth = Math.max(0, depth - 1);
          else if ((s === ';' || s === ',') && depth <= outer && (i > line || from >= col)) return { at: off + end, sep: s };
        }
        if (s.trim()) end = from + s.trimEnd().length;
      }
      if (!on && depth <= outer) return { at: off + end, sep: '' };
      off += lines[i].length + 1;
    }
    return { at: text.length, sep: '' };
  }

  /* The functions a text defines, in its order: [{ name, line (1-based), form }], form the line that starts each. A
     class's methods too; none in comments or quoted text. */
  function functions(text) {
    const out = [];
    const state = { block: 0, depth: 0 };
    text.split('\n').forEach((line, i) => {
      const toks = lineTokens(line, state);
      if (!toks.some(([c, s]) => c === 'k' && s === 'function')) return;
      const m = /^\s*function\s+(?:(?:\[[^\]]*\]|[A-Za-z]\w*)\s*=\s*)?([A-Za-z][\w.]*)\s*(\([^)]*\)?)?/.exec(line);
      if (m) out.push({ name: m[1], line: i + 1, form: line.replace(/^\s*function\s+/, '').replace(/\s*%.*$/, '').trim() });
    });
    return out;
  }

  /* The call whose parentheses the place pos is in: { name, from, open, arg }, the function's name and where it
     starts, its opening parenthesis and the number of the input there (0-based); null outside of any, and in a
     comment. What stands before an open ... or bracket is looked at too, as far as the line that begins the
     statement (at most 40 lines up). */
  function callAt(text, pos) {
    let ls = text.lastIndexOf('\n', pos - 1) + 1;
    const lines = [text.slice(ls, pos)];
    const starts = [ls];
    for (let k = 0; k < 40 && ls > 0; k++) {
      const p = text.lastIndexOf('\n', ls - 2) + 1;
      const line = text.slice(p, ls - 1);
      const toks = lineTokens(line, { block: 0, depth: 0 });
      const last = toks[toks.length - 1];
      const st = { block: 0, depth: 0 };
      lineTokens(line, st);
      if (!(last && last[0] === 'c' && last[1].startsWith('...')) && !st.depth) break;
      lines.unshift(line);
      starts.unshift(p);
      ls = p;
    }
    const stack = [];
    const state = { block: 0, depth: 0 };
    let cls = null;
    for (let i = 0; i < lines.length; i++) {
      let at = starts[i];
      const toks = lineTokens(lines[i], state);
      let name = '';       // the name just before, dots and all, and where it starts
      let from = 0;
      cls = toks.length ? toks[toks.length - 1][0] : null;
      if (cls === 'c' && toks[toks.length - 1][1].startsWith('...') && i < lines.length - 1) cls = null;
      for (const [c, s] of toks) {
        if (c === null && s.length === 1 && '([{'.includes(s)) {
          stack.push({ name: s === '(' ? name : '', from, open: at, arg: 0 });
          name = '';
        } else if (c === null && s.length === 1 && ')]}'.includes(s)) { stack.pop(); name = ''; } else if (c === null && s === ',') {
          if (stack.length) stack[stack.length - 1].arg += 1;
          name = '';
        } else if (c === null && /^[A-Za-z]\w*$/.test(s)) {
          if (name.endsWith('.')) name += s; else { name = s; from = at; }
        } else if (c === null && s === '.' && name && !name.endsWith('.')) name += '.';
        else name = '';
        at += s.length;
      }
    }
    if (cls === 'c' || cls === 'sc' || cls === 'x' || cls === 'w') return null;
    for (let k = stack.length - 1; k >= 0; k--) if (stack[k].name && !stack[k].name.endsWith('.')) return stack[k];
    return null;
  }

  /* Where the lines of a text are once it was changed to another: a function of a line's number (0-based) that gives
     its new one, or -1 for a line that is gone. Lines before the change stay, lines after it move by as many as it put
     in or took out; one in the change is where its text is found again, else where it was when the change left the
     number of lines alone or began within it. */
  function moved(was, now) {
    const n = Math.min(was.length, now.length);
    let p = 0;
    while (p < n && was.charCodeAt(p) === now.charCodeAt(p)) p++;
    let q = 0;
    while (q < n - p && was.charCodeAt(was.length - 1 - q) === now.charCodeAt(now.length - 1 - q)) q++;
    const count = (s, a, b) => { let k = 0; for (let i = s.indexOf('\n', a); i >= 0 && i < b; i = s.indexOf('\n', i + 1)) k++; return k; };
    const first = count(was, 0, p);
    const out = count(was, p, was.length - q), put = count(now, p, now.length - q);
    if (out === put) return (l) => l;
    const lineOf = (s, l) => { let a = 0; for (let i = 0; i < l; i++) { const k = s.indexOf('\n', a); if (k < 0) return null; a = k + 1; } const b = s.indexOf('\n', a); return s.slice(a, b < 0 ? s.length : b); };
    const start = was.lastIndexOf('\n', p - 1) + 1;
    return (l) => {
      if (l < first) return l;
      if (l > first + out) return l + put - out;
      const text = lineOf(was, l);
      for (const to of [l + put - out, l]) if (to >= first && to <= first + put && lineOf(now, to) === text) return to;
      return l === first && was.slice(start, p).trim() ? l : -1;
    };
  }

  /* Python, for the compiled code view. */
  const PY_RE = /(#[^\n]*)|((?:[rRbBuUfF]{1,2})?(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\[\s\S]|[^"\\\n])*(?:"|$)|'(?:\\[\s\S]|[^'\\\n])*(?:'|$)))|([A-Za-z_]\w*)|(\s+)|([\s\S])/y;
  const PY_KW = new Set(['False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del',
    'elif', 'else', 'except', 'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or', 'pass',
    'raise', 'return', 'try', 'while', 'with', 'yield']);

  function highlightPython(src) {
    PY_RE.lastIndex = 0;
    let html = '<span class="ln">';
    let m;
    const add = (cls, text) => {
      const parts = text.split('\n');
      parts.forEach((p, i) => {
        if (i > 0) html += '</span><span class="ln">';
        if (p) html += cls ? `<span class="${cls}">${esc(p)}</span>` : esc(p);
      });
    };
    while (PY_RE.lastIndex < src.length && (m = PY_RE.exec(src))) {
      if (m[1]) add('t-py-c', m[1]);
      else if (m[2]) add('t-py-s', m[2]);
      else if (m[3]) add(PY_KW.has(m[3]) ? 't-py-k' : null, m[3]);
      else add(null, m[4] || m[5]);
    }
    return `${html}</span>`;
  }

  PL.lang = { lineTokens, highlight, highlightPython, complete, sections, indent, blockIndent, nextIndent, wordAt, names, assigned, matchAt, statementEnd, functions, callAt, moved, KEYWORDS };
})(window);

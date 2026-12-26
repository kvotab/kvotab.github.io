/* ==========================================================================
   PYLAB.HTML: THE CODE EDITOR

   A textarea over a <pre> that shows the same text in colour, beside a
   gutter of line numbers. The textarea keeps the browser's own editing,
   selection and undo (changes made by keys go through insertText, so undo
   still takes them back; one too big for insertText goes in at once and the
   Editor keeps its undo, see BIG). Lines never wrap; the frame scrolls both
   ways, the gutter staying at its left edge, and the coloured text sets its
   size.

       const ed = new PL.Editor({ value, readOnly, language, complete, forms });
       ed.el                 the element to place
       ed.value              the text (setting it resets the undo history)
       ed.renew(text)        the text as another has changed it: the caret, breakpoints and marks stay at what they are at
       ed.on('change' | 'cursor' | 'gutter' | 'gutterMenu' | 'key' | 'moved', fn)
       ed.setBreakpoints(lines, info) / ed.setArrow(line) / ed.setLint(items)
       ed.setBand(line)      a band behind a line, for a while (0: none)
       ed.watched = true     then 'edited' (where a line is now, the text), 'replaced' and 'scroll' are told as well
       ed.messageHere() / ed.nextMessage(dir) / ed.fixHere()
       ed.worth = (name) => a text      what a name is worth, shown when the mouse rests on it
       ed.uses = (text, at) => promise of { spans }      where the name at a place is used: marked when the caret rests on it
       ed.replaceAt(spans, text)        each of those places given another text, in one step of undo
       ed.revealLine(n, select) / ed.cursorLine() / ed.selectedText()
       ed.wordAtCaret()      the name the caret is in or beside (or selected)
       ed.callAtCaret()      the function whose parentheses the caret is in

   Keys: Tab and Shift+Tab indent and outdent; Enter keeps the indent and
   follows the blocks (one level in after if, for, function...); typing the
   end of a block on a line of its own moves it back. Ctrl/⌘+/ (and Ctrl+R,
   Ctrl+T) comment lines out and in, Ctrl/⌘+I indents the selection by its
   blocks, Ctrl/⌘+F finds, Ctrl/⌘+G goes to a line. Other keys go first to
   the 'key' listeners (the desktop's Run, Save, breakpoints).

   Tab after a name (or Ctrl+Space anywhere) completes it: with the names in
   the file's own code, and with what complete(textOfTheLineBeforeTheCaret)
   answers, a promise of { start, items: [{ label, kind }] } (the desktop
   asks the engine: variables, files, keywords, functions, a struct's
   fields). One answer goes in at once, several as far as they agree, and
   then they are listed at the caret (Up, Down, Enter or Tab, Escape; typing
   on narrows the list). With nothing to complete, Tab indents as before.

   The bracket at the caret and its partner are marked, and so are a block's
   opening word and its end (PL.lang.matchAt), under the text; Find marks
   what it found there too, since a text field shows no selection while the
   Find field has the focus. So is a name that the caret has rested on, at every
   place where it is used, with ticks in the strip at the right edge.

   An opening bracket or a quote typed brings its closing one (typing that one
   then goes past it, Backspace between the two takes both); with text
   selected it is put around it. How the function being called is called is
   shown over its line (PL.CallHint; forms(name) is a promise of its forms).

   What the code checker found (setLint) is underlined, a mistake in red and
   what might be one in amber; the mouse on it shows the message, with a
   button where the checker knows what would put it right (Alt+Enter does it
   at the caret). The strip at the right edge has a mark for each, and at its
   top how many there are: a press there, or F8, goes to the next. Marks and
   breakpoints stay with their lines when lines are put in or taken out above
   ('moved', a function that says where a line is now).
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const U = PL.util;
  const L = PL.lang;
  const { el, Emitter } = U;

  const UNIT = '    ';
  /* insertText takes time as the lines it puts in times the lines of the
     text (Chrome: some 0.9 µs a pair; commenting out a thousand lines of a
     file of two thousand took two seconds, a file of 200,000 hours). An edit
     past BIG, a tenth of a second, goes in at once (setRangeText) and the
     Editor keeps its undo: Ctrl/⌘+Z takes it back when the text is as the
     edit left it, Shift+Ctrl/⌘+Z puts it in again. The browser's own steps
     from before it no longer apply to the new text (U.guardUndo keeps them
     from it), so the typing between two such edits is kept as one step of its
     own. */
  const BIG = 100000;
  const KEEP = 100;          // steps of that undo, at most,
  const KEEP_CHARS = 5e7;    // and the characters of text they hold
  /* A program longer than this is shown in one colour, and has no marks, no names of its own to complete and no check. */
  const LONG = 400000;
  /* The marks of what Find found on one screen, at most. */
  const MARKS = 2000;

  /** The line breaks in s. */
  function breaks(s) {
    let n = 0;
    for (let i = s.indexOf('\n'); i >= 0; i = s.indexOf('\n', i + 1)) n++;
    return n;
  }

  class Editor extends Emitter {
    constructor({ value = '', readOnly = false, language = 'matlab', label = 'Code', complete = null, forms = null } = {}) {
      super();
      this.language = language;
      this.completer = complete;
      this.completeList = null;
      this._cseq = 0;
      this._found = null;        // what Find shows: { hits: [[from, to], ...], at: the index of the one it stands on }
      this.breakpoints = new Set();
      this.bpInfo = {};
      this.arrow = 0;
      this.lint = [];
      this.fault = null;             // { line, message }: where the program stopped
      this.worth = null;
      this.uses = null;
      this._used = null;             // the name the caret rested on: { spans, lines }, as the text is now
      this.tip = null;
      this.hint = forms && PL.CallHint ? new PL.CallHint({
        call: () => this._callHere(),
        forms,
        place: (at) => { const p = this._point(at); return { x: p.x, y: p.y, h: this._lh() }; },
      }) : null;
      this.bar = el('div', { class: 'ple-bar', hidden: true });
      this.hl = el('pre', { class: 'ple-hl', 'aria-hidden': 'true' });
      this.ta = el('textarea', { class: 'ple-ta', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', wrap: 'off', 'aria-label': label });
      this.ta.setAttribute('data-gramm', 'false');
      this.gutter = el('div', { class: 'ple-gutter', 'aria-hidden': 'true' });
      this.sectionBg = el('div', { class: 'ple-sectionbg', hidden: true });
      this.curline = el('div', { class: 'ple-curline', hidden: true });
      this.marksEl = el('div', { class: 'ple-marks', 'aria-hidden': 'true' });
      this.code = el('div', { class: 'ple-code' }, this.sectionBg, this.curline, this.marksEl, this.hl, this.ta);
      this.inner = el('div', { class: 'ple-inner' }, this.gutter, this.code);
      this.el = el('div', { class: `ple lang-${language}`, tabindex: '-1', translate: 'no' }, this.inner);
      this.el._editor = this;
      this.ta.value = value;
      this._was = this.ta.value;
      // (a text given to a textarea leaves the caret at its end: a file is opened with the caret at its start)
      this.ta.setSelectionRange(0, 0);
      this._hist = { base: this.ta.value, undo: [], redo: [] };
      this._put = new Map();           // the closing quotes put in with their opening ones: by how far they are from the text's end, the rest of the line
      this.readOnly = readOnly;
      this._raf = 0;
      this._lines = 1;
      this.ta.addEventListener('input', (ev) => {
        // an edit of the browser's own (typing, a paste, insertText) leaves nothing for the Editor's redo
        if (ev.inputType && !ev.inputType.startsWith('history')) this._hist.redo.length = 0;
        this._follow();
        this._closeTip();
        if (this.hint) this.hint.typed(ev.data || (ev.inputType === 'insertText' ? this.ta.value.slice(Math.max(0, this.ta.selectionStart - 2), this.ta.selectionStart) : ''));
        this._draw();
        this.emit('change', this.value);
        // the list of completions follows what is typed
        if (this.completeList) this._complete(true);
        if (ev.inputType === 'insertText' && !this._own && ev.data && (this._dead === 1 || ev.data.length > 1)) this._pairSoon(ev.data);
      });
      this.ta.addEventListener('compositionend', (ev) => this._pairSoon(ev.data));
      // the browser's undo and redo from its Edit menu (the keys come to _key first) on a step the Editor keeps
      this.ta.addEventListener('beforeinput', (ev) => {
        const dir = ev.inputType === 'historyUndo' ? -1 : ev.inputType === 'historyRedo' ? 1 : 0;
        if (dir && this._history(dir)) ev.preventDefault();
      });
      this.ta.addEventListener('keydown', (ev) => this._key(ev));
      this._undo = U.guardUndo(this.ta);
      U.plainSpaces(this.ta);
      this.ta.addEventListener('keyup', () => this._cursor());
      this.ta.addEventListener('click', (ev) => {
        this._cursor();
        // (Ctrl or ⌘ and a click on a name: to where it is defined)
        if (U.mod(ev) && !ev.shiftKey && !ev.altKey && this.ta.selectionStart === this.ta.selectionEnd) this.emit('jump');
      });
      this.ta.addEventListener('select', () => this._cursor());
      // (at once, and in the next frame: Safari puts the caret back where it was only after the event)
      this.ta.addEventListener('focus', () => {
        this._told = this._out = false;
        this._marks();
        requestAnimationFrame(() => { if (document.activeElement === this.ta) this._marks(); });
      });
      this.ta.addEventListener('blur', () => { this._marks(); this._closeComplete(); this._leaveTip(); if (this.hint) this.hint.close(); });
      this.ta.addEventListener('pointerdown', () => { this._closeComplete(); this._closeTip(); });
      this.el.addEventListener('scroll', () => { this._gutterDraw(); this._closeComplete(); this._closeTip(); if (this.hint) this.hint.close(); if (this._found || this._used || this.lint.length) this._marks(); if (this.watched) this.emit('scroll'); });
      this.el.addEventListener('pointermove', (ev) => { if (ev.pointerType !== 'touch') this._rest(ev); });
      this.el.addEventListener('pointerleave', () => { clearTimeout(this._restTimer); this._leaveTip(); });
      const lineAt = (ev) => {
        const r = this.gutter.getBoundingClientRect();
        const line = Math.floor((ev.clientY - r.top - this._pad()) / this._lh()) + 1;
        return line >= 1 && line <= this._lines ? line : 0;
      };
      // a press sets or clears; a right click (or Ctrl+click on a Mac) opens the breakpoint's menu instead. A finger may
      // be about to scroll, or be held for that menu: it sets or clears as it is lifted
      let finger = false;
      this.gutter.addEventListener('pointerdown', (ev) => {
        finger = U.byFinger(ev);
        if (finger || ev.button !== 0 || (U.isMac && ev.ctrlKey)) return;
        const line = lineAt(ev);
        if (line) { ev.preventDefault(); this.emit('gutter', line); }
      });
      this.gutter.addEventListener('click', (ev) => { const line = finger && lineAt(ev); finger = false; if (line) this.emit('gutter', line); });
      // (the caret stays in the text, and with it a phone's keyboard)
      this.gutter.addEventListener('mousedown', (ev) => ev.preventDefault());
      this.gutter.addEventListener('contextmenu', (ev) => {
        const line = lineAt(ev);
        if (line) { ev.preventDefault(); this.emit('gutterMenu', line, ev.clientX, ev.clientY); }
      });
      // numbers for the lines a taller frame shows, drawn in the next frame:
      // changing the content inside the observed box at once makes the browser
      // report a ResizeObserver loop
      const sized = new ResizeObserver(() => { cancelAnimationFrame(this._rzf); this._rzf = requestAnimationFrame(() => this._gutterDraw()); });
      sized.observe(this.el);
      sized.observe(this.hl);
      this._draw(true);
    }

    get value() { return this.ta.value; }
    set value(v) {
      this.ta.value = this._was = String(v ?? '');
      this._used = null;
      this._hist = { base: this.ta.value, undo: [], redo: [] };
      this._draw(true);
      if (this.watched) this.emit('replaced');
    }

    renew(text) {
      const was = this.ta.value;
      if (text === was) return;
      const { selectionStart: a, selectionEnd: b, selectionDirection: way } = this.ta;
      const most = Math.min(was.length, text.length);
      let head = 0, tail = 0;
      while (head < most && was.charCodeAt(head) === text.charCodeAt(head)) head += 1;
      while (tail < most - head && was.charCodeAt(was.length - 1 - tail) === text.charCodeAt(text.length - 1 - tail)) tail += 1;
      const at = (i) => (i <= head ? i : i >= was.length - tail ? i + text.length - was.length : Math.min(i, text.length - tail));
      this.ta.value = text;
      this.ta.setSelectionRange(at(a), at(b), way);
      this._hist = { base: this.ta.value, undo: [], redo: [] };
      this._follow();
      this._draw(true);
      this._cursor();
    }

    get long() { return this.ta.value.length > LONG; }
    get readOnly() { return this.ta.readOnly; }
    set readOnly(on) { this.ta.readOnly = !!on; this.el.classList.toggle('is-readonly', !!on); }
    focus() { this.ta.focus({ preventScroll: true }); }

    _lh() {
      const px = parseFloat(getComputedStyle(this.hl).lineHeight);
      return Number.isFinite(px) && px > 0 ? px : 19;
    }

    _pad() { return parseFloat(getComputedStyle(this.hl).paddingTop) || 4; }

    _draw(now = false) {
      const paint = () => {
        this._raf = 0;
        // text pasted past the end of the textarea made it scroll its own text
        // to show the caret; grown with the coloured text it scrolls back, so
        // the frame takes that scroll over and the caret stays where it was
        // (or comes clear of the scroll bar that the wider text brought)
        const sx = this.ta.scrollLeft;
        const sy = this.ta.scrollTop;
        const text = this.ta.value;
        this._lines = text.split('\n').length;
        // (the text the coloured lines show, a line an element: what the marks are placed by)
        this._painted = null;
        if (this.language === 'python') { this.hl.innerHTML = L.highlightPython(text); this._painted = text; }
        else if (text.length > LONG) this.hl.textContent = text;
        else { this.hl.innerHTML = L.highlight(text); this._painted = text; }
        if ((sx || sy) && document.activeElement === this.ta) {
          this.ta.scrollLeft = 0;
          this.ta.scrollTop = 0;
          this.el.scrollLeft += sx;
          this.el.scrollTop += sy;
          this._showCaret();
        }
        this._sections();
        this._gutterDraw();
        // (what Find found is looked for again in the text as it is now)
        if (this._refind) this._refind();
        this._marks();
      };
      if (now) { cancelAnimationFrame(this._raf); paint(); return; }
      if (!this._raf) this._raf = requestAnimationFrame(paint);
    }

    _gutterDraw() {
      const lh = this._lh();
      const pad = this._pad();
      const vis = this.el.clientHeight;   // (none while another file is shown)
      // where the lines have become higher or lower (Firefox can enlarge the letters alone), the same ones stay in view
      const other = vis > 0 && !!this._rowWas && lh !== this._rowWas;
      if (other) this.el.scrollTop = pad + this._above * lh;
      const top = this.el.scrollTop;
      if (vis) { this._rowWas = lh; this._above = (top - pad) / lh; }
      const first = Math.max(1, Math.floor((top - pad) / lh));
      const last = Math.min(this._lines, Math.ceil((top + vis) / lh) + 1);
      const frag = document.createDocumentFragment();
      // by line: the message to show at its number, a mistake before what might be one
      const lint = new Map();
      for (const x of this.lint) if (!lint.has(x.line) || (x.kind === 'error' && lint.get(x.line).kind !== 'error')) lint.set(x.line, x);
      for (let i = first; i <= last; i++) {
        const d = el('div', { class: 'ple-gl', style: { top: `${pad + (i - 1) * lh}px` } }, el('span', { class: 'n' }, String(i)));
        if (this.fault && this.fault.line === i) { d.classList.add('is-fault'); d.title = this.fault.message; }
        if (this.breakpoints.has(i)) {
          // a condition: amber; turned off: hollow
          const inf = this.bpInfo[i];
          const span = el('span', { class: `bp${inf && inf.cond ? ' is-cond' : ''}${inf && inf.on === false ? ' is-off' : ''}` });
          if (inf && (inf.cond || inf.on === false)) span.title = `${inf.cond ? `Stops when ${inf.cond}` : 'Breakpoint'}${inf.on === false ? ' (turned off)' : ''}`;
          d.append(span);
        }
        if (this.arrow === i) d.append(el('span', { class: 'arrow' }));
        if (lint.has(i)) d.append(el('span', { class: `lint is-${lint.get(i).kind || 'error'}`, title: lint.get(i).message }));
        frag.append(d);
      }
      this.gutter.replaceChildren(frag);
      if (this.arrow) {
        this.curline.hidden = false;
        this.curline.style.top = `${pad + (this.arrow - 1) * lh}px`;
      } else this.curline.hidden = true;
      this._barDraw();
      if (other) { this._sections(); this._marks(); }
    }

    _sections() {
      if (this.language !== 'matlab') { this.sectionBg.hidden = true; return; }
      const text = this.ta.value;
      if (!/^\s*%%(\s|$)/m.test(text)) { this.sectionBg.hidden = true; return; }
      const line = this.cursorLine() - 1;
      const secs = L.sections(text);
      const s = secs.find((x) => line >= x.start && line <= x.end);
      if (!s) { this.sectionBg.hidden = true; return; }
      const lh = this._lh();
      const pad = this._pad();
      this.sectionBg.hidden = false;
      this.sectionBg.style.top = `${pad + s.start * lh}px`;
      this.sectionBg.style.height = `${(s.end - s.start + 1) * lh}px`;
    }

    // the line with the caret, in the window
    lineBox() {
      const p = this._point(this.ta.selectionEnd);
      return { top: p.y, bottom: p.y + this._lh() };
    }

    _cursor() {
      this._sections();
      this._marks();
      this._usesSoon();
      if (this.hint) this.hint.follow();
      // (the caret stays above a phone's keyboard; where a selection ends is no concern of the page's)
      if (document.activeElement === this.ta && this.ta.selectionStart === this.ta.selectionEnd) U.aboveKeys(() => this.lineBox());
      this.emit('cursor', this.cursorLine(), this.cursorCol());
    }

    /* The name at the caret, asked for when that has rested a moment: it stays marked while the caret is at one of its places. */
    _usesSoon() {
      clearTimeout(this._usesTimer);
      const ta = this.ta, at = ta.selectionStart, alone = at === ta.selectionEnd;
      if (this._used && alone && this._used.spans.some(([a, b]) => at >= a && at <= b)) return;
      if (this._used) { this._used = null; this._marks(); this._barDraw(); }
      if (!this.uses || !alone || this.long || !L.wordAt(ta.value, at)) return;
      this._usesTimer = setTimeout(async () => {
        const text = ta.value;
        let r = null;
        try { r = await this.uses(text, at); } catch (e) { /* Python is not there yet */ }
        if (!r || !r.spans || r.spans.length < 2 || ta.value !== text || ta.selectionStart !== at || ta.selectionEnd !== at) return;
        const lines = [];              // [line, where the name is in it]
        let ls = 0, line = 1;
        for (const [a] of r.spans) {
          for (let k = text.indexOf('\n', ls); k >= 0 && k < a; k = text.indexOf('\n', ls)) { ls = k + 1; line += 1; }
          if (!lines.length || lines[lines.length - 1][0] !== line) lines.push([line, a]);
        }
        this._used = { spans: r.spans, lines };
        this._marks();
        this._barDraw();
      }, 350);
    }

    /* ---- marks under the text ----------------------------------------------- */
    /* The bracket at the caret with its partner, or a block's opening word with its end (only while the
       Editor has the focus and nothing is selected), and what Find found: the match it stands on, and the
       others in the lines in view. They are placed by the coloured text, so they wait for it when it is
       behind what was typed. */
    _marks() {
      const ta = this.ta;
      const boxes = [];
      if (this._painted === ta.value) {
        if (this._used) this._onShow(this._used.spans, (h, line, ls) => { const box = this._rangeBox(h[0], h[1], 'ple-use', line, ls); if (box) boxes.push(box); });
        if (this._found && this._found.hits.length) {
          const here = this._found.hits[this._found.at];
          let shown = 0;
          this._onShow(this._found.hits, (h, line, ls) => {
            // (a screen of one letter's hits: 2,000 marks and the one the search stands at)
            if (shown >= MARKS && h !== here) return;
            const box = this._rangeBox(h[0], h[1], h === here ? 'ple-found is-at' : 'ple-found', line, ls);
            if (box) { boxes.push(box); shown += 1; }
          });
        }
        const f = this._faultBox();
        if (f) boxes.unshift(f);
        for (const b of this._lintBoxes()) boxes.push(b);
        if (this.language === 'matlab' && document.activeElement === ta && ta.selectionStart === ta.selectionEnd) {
          const m = L.matchAt(ta.value, ta.selectionStart);
          if (m && m.mate) for (const [a, b] of [m.at, m.mate]) { const box = this._rangeBox(a, b, 'ple-match'); if (box) boxes.push(box); }
        }
      }
      if (boxes.length || this.marksEl.firstChild) this.marksEl.replaceChildren(...boxes);
    }

    /* Of places given in the text's order, those in the lines on show: fn(place, its line, 0-based, where that starts). The
       text is gone through once, however many there are. */
    _onShow(places, fn) {
      const v = this.ta.value, lh = this._lh();
      const first = Math.max(0, Math.floor(this.el.scrollTop / lh) - 2);
      const last = Math.ceil((this.el.scrollTop + this.el.clientHeight) / lh) + 2;
      let ls = 0, line = 0;
      while (line < first) { const k = v.indexOf('\n', ls); if (k < 0) return; ls = k + 1; line += 1; }
      let lo = 0, hi = places.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (places[mid][0] < ls) lo = mid + 1; else hi = mid; }
      for (let i = lo; i < places.length; i++) {
        for (let k = v.indexOf('\n', ls); k >= 0 && k < places[i][0]; k = v.indexOf('\n', ls)) { ls = k + 1; line += 1; }
        if (line > last) break;
        fn(places[i], line, ls);
      }
    }

    /* A box behind the text from offset a to b (on one line), as the coloured text has it: any font, tabs and
       wide letters. line (0-based) and where it starts, ls, when the caller knows them. null when the text is
       not drawn (a hidden tab). */
    _rangeBox(a, b, cls, line = -1, ls = 0) {
      const v = this.ta.value;
      if (line < 0) { line = breaks(v.slice(0, a)); ls = v.lastIndexOf('\n', a - 1) + 1; }
      const ln = this.hl.children[line];
      if (!ln) return null;
      const col = a - ls;
      const end = col + (b - a);
      const range = document.createRange();
      const walker = document.createTreeWalker(ln, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      let at = 0;
      let started = false;
      for (; node; node = walker.nextNode()) {
        const n = node.length;
        if (!started && col < at + n) { range.setStart(node, col - at); started = true; }
        if (started && end <= at + n) { range.setEnd(node, end - at); break; }
        at += n;
      }
      if (!started || !node) return null;
      const r = range.getBoundingClientRect();
      if (!r.width) return null;
      const c = this.code.getBoundingClientRect();
      const lh = this._lh();
      return el('div', { class: cls, style: { left: `${r.left - c.left}px`, top: `${this._pad() + line * lh}px`, width: `${r.width}px`, height: `${lh}px` } });
    }

    /* The line where the program stopped: a band behind it, and after its end why. */
    _faultBox() {
      const f = this.fault, ln = f && this.hl.children[f.line - 1];
      if (!ln) return null;
      const range = document.createRange();
      range.selectNodeContents(ln);
      const right = range.getBoundingClientRect().right - this.code.getBoundingClientRect().left;
      return el('div', { class: 'ple-fault', style: { top: `${this._pad() + (f.line - 1) * this._lh()}px` } },
        el('span', { style: { left: `${Math.max(right, 0) + 26}px` } }, f.message));
    }

    /* The name the caret is in or beside, or the one selected: '' when there is none. */
    wordAtCaret() {
      const sel = this.selectedText().trim();
      if (sel) return /^[A-Za-z]\w*$/.test(sel) ? sel : '';
      const w = L.wordAt(this.ta.value, this.ta.selectionStart);
      return w ? w.word : '';
    }

    /* The function whose parentheses the caret is in: '' outside of any, and in a text file. */
    callAtCaret() {
      const c = this.hint && this.hint.call();
      return c ? c.name : '';
    }

    setBreakpoints(lines, info) { this.breakpoints = new Set(lines); this.bpInfo = info || {}; this._gutterDraw(); }
    setArrow(line) { this.arrow = line || 0; this._gutterDraw(); if (line) this.revealLine(line, false); }
    /* The code can be scrolled so many pixels at least, however short it is (the column of its output is longer: pylab-beside.js). */
    get reach() { return this._reach || 0; }
    set reach(px) { if (px !== this.reach) { this._reach = px; this.inner.style.minHeight = px ? `calc(100% + ${px}px)` : ''; } }
    setBand(line) {
      if (!this.band) { if (!line) return; this.band = el('div', { class: 'ple-band' }); this.curline.after(this.band); }
      this.band.hidden = !line;
      if (line) this.band.style.top = `${this._pad() + (line - 1) * this._lh()}px`;
    }
    // where the program stopped by an error, and what it said; line 0: nowhere
    setFault(line, message = '') { this.fault = line ? { line, message } : null; this._gutterDraw(); this._marks(); }
    // what the checker found in the text as it is now
    setLint(items) { this.lint = items || []; this._gutterDraw(); this._marks(); }

    /* The text was changed: breakpoints, the debugger's arrow and the checker's marks go with their lines. */
    _follow() {
      const was = this._was, now = this.ta.value;
      this._was = now;
      if (was !== now) this._used = null;
      const marks = this.lint.length || this.breakpoints.size || this.arrow || this.fault;
      if (was === now || !(marks || this.watched)) return;
      const to = L.moved(was, now);
      if (this.watched) this.emit('edited', to, now);
      if (!marks) return;
      if (this.lint.length || this.fault) {
        // (one whose own line was typed in goes: the checker looks at the text again in a moment)
        const a = was.split('\n'), b = now.split('\n');
        const along = (x) => { const l = to(x.line - 1); return l >= 0 && b[l] === a[x.line - 1] ? { ...x, line: l + 1 } : null; };
        this.lint = this.lint.map(along).filter(Boolean);
        if (this.fault) this.fault = along(this.fault);
      }
      if (this.arrow) this.arrow = Math.max(0, to(this.arrow - 1) + 1);
      this.emit('moved', to);
    }

    /* ---- what the code checker found ------------------------------------------------- */
    /* Where a message is about, as offsets in the text: at least a letter wide, within its line. */
    _lintRange(x, ls) {
      const v = this.ta.value;
      const e = v.indexOf('\n', ls);
      const n = (e < 0 ? v.length : e) - ls;
      let a = Math.min(x.col0 || 0, n), b = Math.min(x.col1 || 0, n);
      if (b <= a) { b = Math.max(1, Math.min(n, a + 1)); a = Math.max(0, b - 1); }
      return [ls + a, ls + Math.min(b, n)];
    }

    _lintBoxes() {
      if (!this.lint.length || this.language !== 'matlab') return [];
      const v = this.ta.value;
      const lh = this._lh();
      const first = Math.max(0, Math.floor(this.el.scrollTop / lh) - 1);
      const last = Math.ceil((this.el.scrollTop + this.el.clientHeight) / lh) + 1;
      const here = this.lint.filter((x) => x.line - 1 >= first && x.line - 1 <= last).sort((p, q) => p.line - q.line);
      const out = [];
      let ls = 0;
      let line = 0;
      for (const x of here) {
        while (line < x.line - 1) { const k = v.indexOf('\n', ls); if (k < 0) return out; ls = k + 1; line += 1; }
        const [a, b] = this._lintRange(x, ls);
        const box = b > a ? this._rangeBox(a, b, `ple-lint is-${x.kind || 'error'}`, line, ls) : null;
        if (box) out.push(box);
      }
      return out;
    }

    /* The strip at the right edge: a mark for each message where its line is in the text, and at the top what there is. */
    _barDraw() {
      const bar = this.bar;
      const on = this.language === 'matlab' && !this.readOnly && !!this.el.parentElement && this.checked !== undefined;
      bar.hidden = !on;
      if (!on) return;
      if (bar.parentElement !== this.el.parentElement) this.el.parentElement.append(bar);
      bar.style.right = `${this.el.offsetWidth - this.el.clientWidth}px`;
      const errors = this.lint.filter((x) => x.kind === 'error').length, warnings = this.lint.length - errors;
      const said = [errors ? `${errors} mistake${errors === 1 ? '' : 's'}` : '', warnings ? `${warnings} warning${warnings === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ');
      const used = this._used ? this._used.lines : [];
      const key = JSON.stringify([this._lines, used, this.lint.map((x) => [x.line, x.kind, x.message])]);
      if (key === this._barKey) return;
      this._barKey = key;
      const sum = el('button', { class: `sum is-${errors ? 'error' : warnings ? 'warning' : 'ok'}`, type: 'button', tabindex: '-1',
        title: said ? `${said}: press for the next one (F8)` : 'The code checker found nothing', 'aria-label': said || 'The code checker found nothing' });
      sum.addEventListener('click', () => this.nextMessage(1));
      const tick = (line, kind, title, fn) => {
        const t = el('button', { class: `tick is-${kind}`, type: 'button', tabindex: '-1', title, style: { top: `calc(16px + (100% - 24px) * ${(line - 1) / Math.max(1, this._lines)})` } });
        t.addEventListener('click', fn);
        return t;
      };
      // (a name used all over a long file: as many of its lines as the strip has places for)
      const some = used.filter(([l], i) => !i || Math.floor(l / this._lines * 400) !== Math.floor(used[i - 1][0] / this._lines * 400));
      const go = (l, a) => { this.ta.focus({ preventScroll: true }); this.ta.setSelectionRange(a, a); this.revealLine(l, false); this._cursor(); };
      bar.replaceChildren(sum, ...some.map(([l, a]) => tick(l, 'use', `Line ${l}: the name at the cursor`, () => go(l, a))),
        ...this.lint.map((x) => tick(x.line, x.kind || 'error', `Line ${x.line}: ${x.message}`, () => this._toMessage(x))));
    }

    // the message at the caret: about what it stands in, else any of its line's; null when there is none
    messageHere() {
      const line = this.cursorLine(), col = this.cursorCol() - 1;
      const all = this.lint.filter((x) => x.line === line);
      return all.find((x) => col >= x.col0 && col <= x.col1) || all.find((x) => x.kind === 'error') || all[0] || null;
    }

    /* What the margin and the marks show of a line, in words: for a screen reader, which reads the text alone. */
    lineSaid(line) {
      const info = this.bpInfo[line] || {};
      return [this.arrow === line ? 'Paused here' : '', this.fault && this.fault.line === line ? `The program stopped here: ${this.fault.message}` : '',
        this.breakpoints.has(line) ? `Breakpoint${info.on === false ? ', off' : ''}${info.cond ? `, when ${info.cond}` : ''}` : '',
        ...this.lint.filter((x) => x.line === line).map((x) => `${x.kind === 'error' ? 'Error' : 'Warning'}: ${x.message}`)].filter(Boolean).join('. ');
    }

    _toMessage(x) {
      const ls = this.lineStart(x.line);
      const [a] = this._lintRange(x, ls);
      this.ta.focus({ preventScroll: true });
      this.ta.setSelectionRange(a, a);
      this.revealLine(x.line, false);
      this.quiet = true;
      this._cursor();
      this.quiet = false;
      U.say(`Line ${x.line}, ${x.kind === 'error' ? 'error' : 'warning'}: ${x.message}${x.fix && !this.readOnly ? `. Alt+Enter ${x.fix === ';' ? 'adds a semicolon' : `changes it to ${x.fix}`}` : ''}`);
      // (once the line is in view: a scroll takes a tip away)
      requestAnimationFrame(() => { if (this.ta.selectionStart === a) this._showTip([x], a); });
    }

    /* The next message after the caret (dir 1) or the one before it (-1), round the ends of the text. */
    nextMessage(dir = 1) {
      const all = [...this.lint].sort((p, q) => p.line - q.line || p.col0 - q.col0);
      if (!all.length) { if (this.checked !== undefined) U.say('The code checker found nothing'); return false; }
      const line = this.cursorLine(), col = this.cursorCol() - 1;
      const after = (x) => x.line > line || (x.line === line && x.col0 > col);
      const before = (x) => x.line < line || (x.line === line && x.col0 < col);
      const x = dir > 0 ? all.find(after) || all[0] : all.slice().reverse().find(before) || all[all.length - 1];
      this._toMessage(x);
      return true;
    }

    /* What a message says would put it right, done in the text: a semicolon after the statement, or another name. */
    fix(x) {
      if (!x || !x.fix || this.readOnly) return false;
      const ls = this.lineStart(x.line);
      this._closeTip();
      if (x.fix === ';') {
        const e = L.statementEnd(this.ta.value, x.line - 1, x.col0);
        if (e.sep === ';') return false;
        this.replaceRange(e.at, e.sep === ',' ? this.ta.value.indexOf(',', e.at) + 1 : e.at, ';');
      } else {
        const [a, b] = this._lintRange(x, ls);
        this.replaceRange(a, b, x.fix);
      }
      this._cursor();
      return true;
    }

    fixHere() { return this.fix(this.messageHere()); }

    /* ---- the tip under the mouse ------------------------------------------------------ */
    /* The mouse at rest: over a message's text or its line's number, the message; over a name, what it is worth. */
    _rest(ev) {
      clearTimeout(this._restTimer);
      if (ev.buttons) return;
      const { clientX: x, clientY: y } = ev;
      this._restTimer = setTimeout(() => {
        const at = this._placeAt(x, y);
        if (!at) { this._leaveTip(); return; }
        const items = this.lint.filter((m) => m.line === at.line + 1 && (at.gutter || (at.col >= m.col0 && at.col < Math.max(m.col1, m.col0 + 1))));
        if (items.length) { this._showTip(items, at.gutter ? at.ls : at.ls + items[0].col0); return; }
        const w = !at.gutter && this.worth && at.inText ? L.wordAt(this.ta.value, at.ls + at.col) : null;
        const v = w && this.ta.value[w.from - 1] !== '.' && w.from <= at.ls + at.col ? this.worth(w.word) : null;
        if (v) this._showTip(null, w.from, v); else this._leaveTip();
      }, 280);
    }

    // the line and column (0-based) at a place in the window, and the offset the line starts at
    _placeAt(x, y) {
      const r = this.code.getBoundingClientRect();
      const line = Math.floor((y - r.top - this._pad()) / this._lh());
      if (line < 0 || line >= this._lines) return null;
      const ls = this.lineStart(line + 1);
      if (x < this.el.getBoundingClientRect().left + this.gutter.offsetWidth) return { line, ls, col: 0, gutter: true };
      const v = this.ta.value;
      const e = v.indexOf('\n', ls);
      const text = v.slice(ls, e < 0 ? v.length : e);
      const want = (x - this._point(ls).x) / this._cw;
      let col = 0;
      let i = 0;
      while (i < text.length) { const w = text[i] === '\t' ? 4 - (col % 4) : 1; if (col + w > want) break; col += w; i += 1; }
      return { line, ls, col: i, inText: i < text.length && want >= 0 };
    }

    /* items: messages; or a name's value, a text. Shown under the place in the text, over it where there is no room. */
    _showTip(items, pos, value) {
      const key = items ? items.map((x) => x.message).join('\n') : value;
      if (this.tip && this.tip._key === key && this.tip.isConnected) { clearTimeout(this._tipTimer); return; }
      this._closeTip();
      const box = el('div', { class: `ple-tip${value ? ' is-value' : ''}`, role: 'tooltip' });
      if (value) box.textContent = value;
      else for (const x of items) {
        const row = el('div', { class: `is-${x.kind || 'error'}` }, el('span', null, x.message));
        if (x.fix && !this.readOnly) row.append(el('button', { class: 'pl-btn', type: 'button', title: 'Alt+Enter', onclick: () => this.fix(x) }, x.fix === ';' ? 'Add ;' : `Change to ${x.fix}`));
        box.append(row);
      }
      box._key = key;
      box.addEventListener('pointerenter', () => clearTimeout(this._tipTimer));
      box.addEventListener('pointerleave', () => this._leaveTip());
      document.body.append(box);
      const p = this._point(pos);
      const r = box.getBoundingClientRect();
      const lh = this._lh();
      box.style.left = `${Math.max(4, Math.min(p.x, window.innerWidth - r.width - 8))}px`;
      box.style.top = `${p.y + lh + 4 + r.height > window.innerHeight ? Math.max(4, p.y - r.height - 4) : p.y + lh + 3}px`;
      this.tip = box;
    }

    // the mouse went elsewhere: the tip goes a moment later, so that its button can be reached
    _leaveTip() { clearTimeout(this._tipTimer); if (this.tip) this._tipTimer = setTimeout(() => this._closeTip(), 260); }
    _closeTip() { clearTimeout(this._restTimer); clearTimeout(this._tipTimer); if (this.tip) { this.tip.remove(); this.tip = null; } }

    cursorLine() { return this.ta.value.slice(0, this.ta.selectionStart).split('\n').length; }
    cursorCol() { const v = this.ta.value; const s = this.ta.selectionStart; return s - (v.lastIndexOf('\n', s - 1) + 1) + 1; }
    selectedText() { return this.ta.value.slice(this.ta.selectionStart, this.ta.selectionEnd); }

    lineStart(n) {
      const v = this.ta.value;
      let pos = 0;
      for (let i = 1; i < n; i++) {
        const j = v.indexOf('\n', pos);
        if (j < 0) return v.length;
        pos = j + 1;
      }
      return pos;
    }

    revealLine(n, select = true) {
      const lh = this._lh();
      const pad = this._pad();
      const y = pad + (n - 1) * lh;
      if (y < this.el.scrollTop + lh || y > this.el.scrollTop + this.el.clientHeight - 2 * lh) {
        this.el.scrollTop = Math.max(0, y - this.el.clientHeight / 3);
      }
      if (select) {
        const s = this.lineStart(n);
        const v = this.ta.value;
        const e = v.indexOf('\n', s);
        this.ta.focus({ preventScroll: true });
        this.ta.setSelectionRange(s, e < 0 ? v.length : e);
        this._cursor();
      }
    }

    // keep: the keyboard stays where it is
    gotoLine(n, keep = false) {
      const s = this.lineStart(n);
      if (!keep) this.ta.focus({ preventScroll: true });
      this.ta.setSelectionRange(s, s);
      this.revealLine(n, false);
      this._cursor();
    }

    /* Replace a range by text the way typing would (undo takes it back): only
       the part that changes, through insertText, or past BIG at once. The
       caret ends after the text either way. */
    replaceRange(start, end, text) {
      const ta = this.ta;
      const v = ta.value;
      const sel = [ta.selectionStart, ta.selectionEnd];
      const n = Math.min(end - start, text.length);
      let p = 0;
      while (p < n && v.charCodeAt(start + p) === text.charCodeAt(p)) p++;
      let q = 0;
      while (q < n - p && v.charCodeAt(end - 1 - q) === text.charCodeAt(text.length - 1 - q)) q++;
      const caret = start + text.length;
      ta.focus({ preventScroll: true });
      if (p === end - start && p === text.length) { ta.setSelectionRange(caret, caret); return; }
      const a = start + p;
      const b = end - q;
      const mid = text.slice(p, text.length - q);
      const nl = breaks(mid);
      // (behind another tab Safari's own edit is not in the text that a page reads)
      if ((nl >= 2 && nl * (breaks(v) + 1) > BIG) || !ta.getClientRects().length) this._bigEdit(a, b, mid, sel);
      else {
        ta.setSelectionRange(a, b);
        this._undo.look();
        let ok = false;
        this._own = true;
        // (nothing put in is a deletion: Safari's insertText of '' takes the line break before the last line with it)
        try { ok = mid ? document.execCommand('insertText', false, mid) : document.execCommand('delete'); } catch (e) { ok = false; }
        this._own = false;
        if (!ok) this._bigEdit(a, b, mid, sel);
      }
      ta.setSelectionRange(caret, caret);
    }

    /* Each of these places (in the text's order) given another text, in one step of undo; the caret stays in the one it was in. */
    replaceAt(spans, text) {
      const v = this.ta.value, at = this.ta.selectionStart;
      const caret = spans.reduce((c, [a, b]) => (at > b ? c + text.length - (b - a) : at > a ? c + Math.min(at - a, text.length) - (at - a) : c), at);
      const from = spans[0][0], to = spans[spans.length - 1][1];
      let out = '', p = from;
      for (const [a, b] of spans) { out += v.slice(p, a) + text; p = b; }
      this.replaceRange(from, to, out);
      this.ta.setSelectionRange(caret, caret);
      this._cursor();
    }

    /* An edit put in at once, its undo kept here (see BIG); sel is the
       selection to give back with the text before it. The typing since the
       last step kept here becomes a step too: the browser's steps for it no
       longer apply once the text is set. */
    _bigEdit(start, end, text, sel) {
      const ta = this.ta;
      const h = this._hist;
      const last = h.undo.length ? h.undo[h.undo.length - 1].after : h.base;
      let was = ta.value;
      if (was === last) was = last;   // the same text held once
      else this._keep({ before: last, after: was, selBefore: null, selAfter: null });
      ta.setRangeText(text, start, end, 'end');
      this._keep({ before: was, after: ta.value, selBefore: sel, selAfter: null });
      h.redo.length = 0;
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }

    _keep(step) {
      const h = this._hist;
      h.undo.push(step);
      let chars = h.base.length;
      for (const s of h.undo) chars += s.after.length;
      while (h.undo.length > KEEP || (h.undo.length > 1 && chars > KEEP_CHARS)) {
        chars -= h.base.length;
        h.base = h.undo.shift().after;
      }
    }

    /* Undo (dir -1) or redo (1) a step kept here when the text is where that
       step left it; false leaves it to the browser's own. */
    _history(dir) {
      const h = this._hist;
      const ta = this.ta;
      const v = ta.value;
      const from = dir < 0 ? h.undo : h.redo;
      const step = from[from.length - 1];
      if (!step || v !== (dir < 0 ? step.after : step.before)) return false;
      if (dir < 0) step.selAfter = [ta.selectionStart, ta.selectionEnd];
      from.pop();
      (dir < 0 ? h.redo : h.undo).push(step);
      const to = dir < 0 ? step.before : step.after;
      let sel = dir < 0 ? step.selBefore : step.selAfter;
      if (!sel) {
        // typing taken back: the caret where the texts part, as the browser's undo leaves it
        let k = 0;
        const m = Math.min(v.length, to.length);
        while (k < m && v.charCodeAt(k) === to.charCodeAt(k)) k++;
        sel = [k, k];
      }
      ta.focus({ preventScroll: true });
      ta.setRangeText(to, 0, v.length, 'start');
      ta.setSelectionRange(Math.min(sel[0], to.length), Math.min(sel[1], to.length));
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      this.revealLine(this.cursorLine(), false);
      this._cursor();
      return true;
    }

    /* The lines the selection touches: [first, last] 0-based and their offsets. */
    _selLines() {
      const v = this.ta.value;
      const s = this.ta.selectionStart;
      let e = this.ta.selectionEnd;
      if (e > s && v[e - 1] === '\n') e -= 1;
      const a = v.lastIndexOf('\n', s - 1) + 1;
      let b = v.indexOf('\n', e);
      if (b < 0) b = v.length;
      return { a, b, text: v.slice(a, b) };
    }

    // (a text that reads only is never changed: the Python of a file is shown so)
    _mapLines(fn, keepSel = true) {
      if (this.readOnly) return;
      const { a, b, text } = this._selLines();
      const lines = text.split('\n');
      const out = fn(lines);
      const joined = out.join('\n');
      if (joined === text) return;
      this.replaceRange(a, b, joined);
      if (keepSel) this.ta.setSelectionRange(a, a + joined.length);
    }

    commentLines(on) {
      this._mapLines((lines) => {
        const doOn = on === undefined ? !lines.filter((l) => l.trim()).every((l) => /^\s*%/.test(l)) : on;
        if (doOn) {
          let lead = 1e9;   // the least indent by a loop: a line each, spread into one call, ran past the stack at some 125,000 lines
          for (const l of lines) if (l.trim()) lead = Math.min(lead, /^\s*/.exec(l)[0].length);
          return lines.map((l) => (l.trim() ? l.slice(0, lead === 1e9 ? 0 : lead) + '% ' + l.slice(lead === 1e9 ? 0 : lead) : l));
        }
        return lines.map((l) => l.replace(/^(\s*)% ?/, '$1'));
      });
    }

    indentLines(dir) {
      this._mapLines((lines) => lines.map((l) => {
        if (dir > 0) return l.trim() ? UNIT + l : l;
        if (l.startsWith(UNIT)) return l.slice(UNIT.length);
        return l.replace(/^[ \t]{1,4}/, '');
      }));
    }

    smartIndent() {
      const v = this.ta.value;
      const all = L.indent(v, UNIT).split('\n');
      const { a, b } = this._selLines();
      const first = v.slice(0, a).split('\n').length - 1;
      const count = v.slice(a, b).split('\n').length;
      this._mapLines(() => all.slice(first, first + count));
    }

    _tellWayOut() { if (!this._told) { this._told = true; U.say('Tab indents. Escape and then Tab goes on from the Editor'); } }

    /* Tab indents, as in any editor of programs; after Escape it goes on in the page, so that the keys alone lead out
       of the text. The first Tab that indents says so (_tellWayOut). */
    _key(ev) {
      if (this.emit('key', ev), ev.defaultPrevented) return;
      if (this.readOnly) return;
      const out = this._out;
      if (!['Shift', 'Alt', 'AltGraph', 'Control', 'Meta'].includes(ev.key)) this._out = false;
      // (on Windows a dead key shows nothing: 2 from it to the next key, which brings its sign too, and 1 until the one after)
      if (ev.key === 'Dead') { this._dead = 2; return; }
      if (this._dead && !['Shift', 'Alt', 'AltGraph', 'Control', 'Meta'].includes(ev.key)) this._dead -= 1;
      const mod = U.mod(ev);
      const ta = this.ta;
      // the list of completions, while it is open
      if (this.completeList) {
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); this.completeList.move(ev.key === 'ArrowDown' ? 1 : -1); return; }
        if ((ev.key === 'Enter' || ev.key === 'Tab') && !mod && !ev.altKey && !ev.shiftKey) { ev.preventDefault(); this._acceptComplete(); return; }
        if (ev.key === 'Escape') { ev.preventDefault(); this._closeComplete(); return; }
        if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(ev.key)) this._closeComplete();
      }
      if (ev.key === 'Escape' && this.tip) { ev.preventDefault(); this._closeTip(); return; }
      if (ev.key === 'Escape' && this.hint && this.hint.close(true)) { ev.preventDefault(); return; }
      if (ev.key === 'Escape' && !mod && !ev.altKey) { this._out = true; U.say('Tab goes on from the Editor'); return; }
      if (ev.ctrlKey && ev.shiftKey && !ev.metaKey && ev.code === 'Space' && this.hint) { ev.preventDefault(); this.hint.ask(); return; }
      // (some keyboards have the brackets under Alt, or AltGr, which is Ctrl and Alt)
      if (ev.key.length === 1 && !this._dead && !ev.metaKey && (!ev.ctrlKey || ev.altKey) && this._pair(ev.key)) { ev.preventDefault(); return; }
      if (ev.key === 'Backspace' && !mod && !ev.altKey && this._unpair()) { ev.preventDefault(); return; }
      if (ev.key === 'F8') { ev.preventDefault(); this.nextMessage(ev.shiftKey ? -1 : 1); return; }
      if (ev.key === 'Enter' && ev.altKey && !mod) { ev.preventDefault(); this.fixHere(); return; }
      if (ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.code === 'Space') { ev.preventDefault(); this._complete(true); return; }
      // undo and redo: a step the Editor keeps (see BIG) here, any other the browser's
      if (mod && !ev.altKey && (ev.key === 'z' || ev.key === 'Z')) {
        if (this._history(ev.shiftKey ? 1 : -1)) ev.preventDefault();
        return;
      }
      if (!U.isMac && ev.ctrlKey && !ev.altKey && !ev.shiftKey && (ev.key === 'y' || ev.key === 'Y')) {
        if (this._history(1)) ev.preventDefault();
        return;
      }
      if (ev.key === 'Tab' && !mod && !ev.altKey) {
        if (out) return;
        ev.preventDefault();
        const s = ta.selectionStart;
        const e = ta.selectionEnd;
        const multi = ta.value.slice(s, e).includes('\n');
        if (ev.shiftKey || multi) { this.indentLines(ev.shiftKey ? -1 : 1); this._tellWayOut(); }
        // after a name (or a name and its dot) Tab completes it, and indents only when there is nothing to complete
        else if (s === e && this.completer && /[A-Za-z]\w*\.?$/.test(ta.value.slice(ta.value.lastIndexOf('\n', s - 1) + 1, s))) this._complete(false);
        else { this.replaceRange(s, e, UNIT); this._tellWayOut(); }
        return;
      }
      if (ev.key === 'Enter' && !mod && !ev.altKey && !ev.shiftKey) {
        ev.preventDefault();
        const v = ta.value;
        const s = ta.selectionStart;
        const e = ta.selectionEnd;
        const ls = v.lastIndexOf('\n', s - 1) + 1;
        let line = v.slice(ls, s);
        // a block's end or middle typed on its own line lines up with the line that opened its block (as the file is
        // indented: a function's body may not be)
        const first = /^\s*([a-z]+)\b/.exec(line);
        if (first && ['end', 'else', 'elseif', 'case', 'otherwise', 'catch'].includes(first[1])) {
          const want = L.blockIndent(v.slice(0, ls), first[1], UNIT);
          const cur = /^\s*/.exec(line)[0];
          if (want != null && cur !== want) {
            this.replaceRange(ls, ls + cur.length, want);
            line = want + line.trimStart();
            // the cursor back where it was in the line (the new indentation left it at its start, so the new line
            // went in before the word: end pushed down a line with the cursor in front of it)
            const d = want.length - cur.length;
            ta.setSelectionRange(s + d, e + d);
          }
        }
        const ind = L.nextIndent(line, UNIT);
        const s2 = ta.selectionStart;
        this.replaceRange(s2, ta.selectionEnd, `\n${ind}`);
        return;
      }
      if (ev.key === 'Backspace' && !mod && ta.selectionStart === ta.selectionEnd) {
        const v = ta.value;
        const s = ta.selectionStart;
        const ls = v.lastIndexOf('\n', s - 1) + 1;
        const before = v.slice(ls, s);
        if (before.length && /^ +$/.test(before) && before.length % UNIT.length === 0) {
          ev.preventDefault();
          this.replaceRange(s - UNIT.length, s, '');
          return;
        }
      }
      // (by the key's place too, for other alphabets; not where that is a -, as on a Swedish or a German keyboard, which makes the
      // page smaller in every browser, or a letter)
      if (mod && (ev.key === '/' || (ev.code === 'Slash' && !/^[-_a-z]$/i.test(ev.key)))) { ev.preventDefault(); this.commentLines(); return; }
      if (ev.ctrlKey && !ev.metaKey && (ev.key === 'r' || ev.key === 'R') && !ev.shiftKey) { ev.preventDefault(); this.commentLines(true); return; }
      if (ev.ctrlKey && !ev.metaKey && (ev.key === 't' || ev.key === 'T') && !ev.shiftKey) { ev.preventDefault(); this.commentLines(false); return; }
      if (mod && (ev.key === 'i' || ev.key === 'I')) { ev.preventDefault(); this.smartIndent(); return; }
      if (mod && (ev.key === ']')) { ev.preventDefault(); this.indentLines(1); return; }
      if (mod && (ev.key === '[')) { ev.preventDefault(); this.indentLines(-1); return; }
      if (mod && !ev.shiftKey && (ev.key === 'f' || ev.key === 'F')) { ev.preventDefault(); this.find(); return; }
      if (mod && (ev.key === 'g' || ev.key === 'G')) { ev.preventDefault(); this.askLine(); return; }
      if (ev.key === 'F3') { ev.preventDefault(); if (this._again) this._again(ev.shiftKey ? -1 : 1); else this.find(); return; }
    }

    // the call the caret is in, when its name is no variable of this text (an index, not a call)
    _callHere() {
      const ta = this.ta;
      if (this.language !== 'matlab' || ta.selectionStart !== ta.selectionEnd || ta.value.length > LONG) return null;
      const c = L.callAt(ta.value, ta.selectionStart);
      return c && !L.assigned(ta.value).has(c.name.split('.')[0]) ? c : null;
    }

    /* ---- brackets and quotes in pairs ------------------------------------------- */
    /* What a place in the code stands in: the class of what is just before it ('c' in a comment, 'e' in a text; 's' is after one). */
    _classAt(v, pos) {
      const ls = v.lastIndexOf('\n', pos - 1) + 1;
      const state = { block: 0, depth: 0 };
      if (ls > 0 && v.length <= LONG) for (const line of v.slice(0, ls - 1).split('\n')) L.lineTokens(line, state);
      const toks = L.lineTokens(v.slice(ls, pos), state);
      const last = toks[toks.length - 1];
      return last ? last[0] : null;
    }

    /* A text the browser put together itself, after a dead key (x^( where ^ is one) or in an input method: a bracket or a
       quote at its end is paired once the browser is done with it. */
    _pairSoon(text) {
      const ta = this.ta, ch = (text || '').slice(-1);
      if (!ch || !'([{)]}\'"'.includes(ch)) return;
      setTimeout(() => { if (document.activeElement === ta && ta.selectionStart === ta.selectionEnd && ta.value[ta.selectionStart - 1] === ch) this._pair(ch, true); });
    }

    /* A bracket or a quote typed (or there already, just before the caret): true when it was dealt with here. */
    _pair(ch, there = false) {
      const close = { '(': ')', '[': ']', '{': '}', "'": "'", '"': '"' }[ch];
      const closing = ')]}\'"'.includes(ch);
      if ((!close && !closing) || this.language !== 'matlab' || !U.store.get('pairs', true)) return false;
      const ta = this.ta, s = ta.selectionStart - (there ? 1 : 0), e = there ? s : ta.selectionEnd;
      const v = there ? ta.value.slice(0, s) + ta.value.slice(s + 1) : ta.value;      // (as it was without it)
      const next = v[e], quote = ch === "'" || ch === '"';
      if (s !== e) {
        // around what is selected, on one line (a quote's own like in it doubled, as the language writes them)
        if (!close || v.slice(s, e).includes('\n')) return false;
        const text = quote ? v.slice(s, e).split(ch).join(ch + ch) : v.slice(s, e);
        this.replaceRange(s, e, ch + text + close);
        ta.setSelectionRange(s + 1, s + 1 + text.length);
        this._cursor();
        return true;
      }
      const cls = this._classAt(v, s);
      if (cls === 'c' || cls === 'sc' || cls === 'w' || cls === 'x') return false;
      const inText = cls === 'e';
      if (closing && next === ch) {
        // the one that stands there is gone past, when one more would be one too many
        const ls = v.lastIndexOf('\n', s - 1) + 1, le = v.indexOf('\n', s) < 0 ? v.length : v.indexOf('\n', s);
        const line = v.slice(ls, le);
        let extra;
        if (quote) {
          // one that the Editor put there ends this text; another does when what follows it goes on from the end of a text,
          // and not when it begins the next one (a text typed just before 'XLim')
          const goes = (t) => { const k = L.lineTokens(t, { block: 0, depth: 0 }); return !k.some(([c], i) => c === 'e' || (c === 's' && /^\w/.test((k[i + 1] || ['', ''])[1]))); };
          const rest = line.slice(s - ls);
          extra = cls === 'e' && (this._put.get(v.length - s) === rest || (goes(ch + rest) && !goes(rest)));
        } else {
          const open = { ')': '(', ']': '[', '}': '{' }[ch];
          let d = 0;
          for (const [c, t] of L.lineTokens(line, { block: 0, depth: 0 })) if (c === null) { if (t === open) d += 1; else if (t === ch) d -= 1; }
          extra = !inText && d <= 0;
        }
        if (extra) { if (there) this.replaceRange(s + 1, s + 2, ''); ta.setSelectionRange(s + 1, s + 1); this._cursor(); if (this.hint) this.hint.follow(); return true; }
      }
      if (!close || inText) return false;
      // only before a blank, a closing bracket or the line's end; and a quote only where a text can begin
      if (next !== undefined && !/[\s)\]},;]/.test(next)) return false;
      if (quote && /[\w)\]}'".]/.test(v[s - 1] || '')) return false;
      if (there) this.replaceRange(s + 1, s + 1, close); else this.replaceRange(s, s, ch + close);
      if (quote) {
        // (while one types before it, neither changes)
        if (this._put.size > 50) this._put.clear();
        const w = ta.value, le = w.indexOf('\n', s);
        this._put.set(w.length - s - 1, w.slice(s + 1, le < 0 ? w.length : le));
      }
      ta.setSelectionRange(s + 1, s + 1);
      this._cursor();
      if (this.hint) this.hint.typed(ch);
      return true;
    }

    // Backspace between a pair with nothing in it: both go
    _unpair() {
      const ta = this.ta, v = ta.value, s = ta.selectionStart;
      if (s !== ta.selectionEnd || !s || this.language !== 'matlab' || !U.store.get('pairs', true)) return false;
      if (!['()', '[]', '{}', "''", '""'].includes(v[s - 1] + v[s])) return false;
      if (v[s - 1] === v[s] && v[s - 2] === v[s]) return false;      // (a doubled quote in a text)
      this.replaceRange(s - 1, s + 1, '');
      this._cursor();
      return true;
    }

    /* ---- completing a name ---------------------------------------------------- */
    /* The name before the caret completed: by the names in this text's own code and by what the completer
       answers for the line up to the caret. Asked for by Tab (quiet false: one answer goes in, several as far
       as they agree, then they are listed; with none, Tab indents after all) or by Ctrl+Space and by typing on
       while the list is open (quiet true: the list only, and none when nothing fits). */
    async _complete(quiet) {
      const ta = this.ta;
      const v = ta.value;
      const pos = ta.selectionStart;
      const seq = ++this._cseq;
      const still = () => ta.value === v && ta.selectionStart === pos && ta.selectionEnd === pos;
      const none = () => { this._closeComplete(); if (!quiet && still()) { this.replaceRange(pos, pos, UNIT); this._tellWayOut(); } };
      if (pos !== ta.selectionEnd || this.language !== 'matlab' || this.readOnly) { none(); return; }
      const ls = v.lastIndexOf('\n', pos - 1) + 1;
      const before = v.slice(ls, pos);
      const word = (/[A-Za-z]\w*$/.exec(before) || [''])[0];
      const from = pos - word.length;
      // this text's own names: where a name can stand (not in a comment, in quoted text or after a dot)
      const local = [];
      // (the caret's line as the lines before it leave it: in a block comment, in an open bracket, or neither)
      const state = { block: 0, depth: 0 };
      if (ls > 0 && v.length <= LONG) for (const line of v.slice(0, ls - 1).split('\n')) L.lineTokens(line, state);
      const toks = L.lineTokens(before, state);
      const last = toks.length ? toks[toks.length - 1][0] : null;
      // in a comment and on a line for the shell there is nothing to complete
      if (last === 'c' || last === 'sc' || last === 'x') { none(); return; }
      if (word && last === null && v[from - 1] !== '.' && v.length <= LONG) {
        const own = L.assigned(v);
        // (the functions the text itself defines, by the lines that start them)
        const fns = new Set();
        for (const m of v.matchAll(/^[ \t]*function[ \t]+(?:(?:\[[^\]\n]*\]|[A-Za-z]\w*)[ \t]*=[ \t]*)?([A-Za-z]\w*)/gm)) fns.add(m[1]);
        for (const [name, count] of L.names(v)) {
          if (!name.startsWith(word) || (name === word && count < 2)) continue;
          local.push({ label: name, kind: own.has(name) ? 'variable' : fns.has(name) ? 'function' : 'name' });
        }
        local.sort((a, b) => (a.label < b.label ? -1 : 1));
      }
      let res = null;
      if (this.completer) { try { res = await this.completer(before); } catch (e) { res = null; } }
      if (seq !== this._cseq || !still()) return;       // asked again, closed or typed on meanwhile
      let start = from;
      let items = local;
      if (res && Array.isArray(res.items) && res.items.length) {
        // (a field after a dot or a file's name in quotes starts elsewhere than the name does: the answer alone)
        if (ls + res.start !== from) { start = ls + res.start; items = res.items; }
        // (this text's names first, each listed once: as the variable the text makes of it, else as what the
        // engine says it is)
        else {
          const kinds = new Map(res.items.map((it) => [it.label, it.kind]));
          const seen = new Set(local.map((it) => it.label));
          items = local.map((it) => (it.kind === 'name' && kinds.has(it.label) ? { label: it.label, kind: kinds.get(it.label) } : it))
            .concat(res.items.filter((it) => !seen.has(it.label)));
        }
      }
      const typed = v.slice(start, pos);
      if (!items.length || (items.length === 1 && items[0].label === typed)) { none(); return; }
      if (!quiet) {
        if (items.length === 1) { this._applyComplete(start, items[0].label); return; }
        const common = U.commonStart(items.map((it) => it.label));
        if (common.length > typed.length) { this._applyComplete(start, common); return; }
      }
      this._openComplete(start, items);
    }

    _applyComplete(start, label) {
      this._closeComplete();
      this.replaceRange(start, this.ta.selectionStart, label);
      this._cursor();
      U.say(label);
    }

    _openComplete(start, items) {
      this._closeComplete();
      const list = U.suggest(items.slice(0, 200), (it) => el('div', null, el('span', { class: 'k' }, it.kind), el('span', null, it.label)),
        (it) => this._applyComplete(start, it.label), { field: this.ta, says: (it) => `${it.label}, ${it.kind}` });
      // under the caret's line, at the name's start; over the line where there is no room under it
      const p = this._point(start);
      const box = list.box;
      const h = box.getBoundingClientRect().height;
      const lh = this._lh();
      box.style.left = `${Math.max(4, Math.min(p.x, window.innerWidth - 264))}px`;
      box.style.top = `${p.y + lh + 2 + h > window.innerHeight ? Math.max(4, p.y - h - 2) : p.y + lh + 2}px`;
      this.completeList = Object.assign(list, { start });
    }

    _acceptComplete() {
      const c = this.completeList;
      this._applyComplete(c.start, c.chosen().label);
    }

    _closeComplete() {
      this._cseq += 1;
      if (this.completeList) { this.completeList.close(); this.completeList = null; }
    }

    /* The frame scrolled sideways so that the text from a to b (on one line) is in view, clear of the line numbers. */
    _revealAcross(a, b) {
      const r = this.el.getBoundingClientRect();
      const left = r.left + this.gutter.offsetWidth + 10;
      const x0 = this._point(a).x;
      const x1 = this._point(b).x;
      if (x0 < left) this.el.scrollLeft -= left - x0;
      else if (x1 > r.right - 24) this.el.scrollLeft += Math.min(x1 - (r.right - 24), x0 - left);
    }

    /* The frame scrolled no more than it must for the caret to be in view. */
    _showCaret() {
      const lh = this._lh();
      const top = this._pad() + (this.cursorLine() - 1) * lh;
      const f = this.el;
      // (clientHeight is a whole number, and may be more than there is)
      const view = f.clientHeight - Math.max(0, f.offsetHeight - f.getBoundingClientRect().height);
      if (top + lh > f.scrollTop + view) f.scrollTop = Math.ceil(top + lh - view);
      if (top < f.scrollTop) f.scrollTop = top;
      this._revealAcross(this.ta.selectionStart, this.ta.selectionStart);
    }

    /* Where the character at an offset stands in the window: the left of it and the top of its line (by the
       width of a letter: the code's font has one width). */
    _point(pos) {
      const v = this.ta.value;
      const ls = v.lastIndexOf('\n', pos - 1) + 1;
      let col = 0;
      for (let i = ls; i < pos; i++) col = v[i] === '\t' ? col + 4 - (col % 4) : col + 1;
      const probe = el('span', { style: { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre' } }, 'x'.repeat(40));
      this.code.append(probe);
      const cw = this._cw = probe.getBoundingClientRect().width / 40 || 7.8;
      probe.remove();
      const r = this.code.getBoundingClientRect();
      return { x: r.left + (parseFloat(getComputedStyle(this.hl).paddingLeft) || 10) + col * cw, y: r.top + this._pad() + breaks(v.slice(0, pos)) * this._lh() };
    }

    async askLine() {
      const r = await U.prompt('Go to line', `Line (1–${this._lines})`, String(this.cursorLine()));
      const n = parseInt(r, 10);
      if (Number.isFinite(n)) this.gotoLine(Math.max(1, Math.min(this._lines, n)));
    }

    /* The find bar: what is typed is looked for at once, from where the caret stands; Enter goes to the next
       match and Shift+Enter to the one before, round the ends of the text; Escape closes. Letter case counts
       only with Match case on, and parts of longer names only with Whole word off (both kept for every
       Editor). Every match in view is marked, the one found more strongly. Replace replaces that one and
       goes on to the next; All replaces every match. */
    find() {
      if (this.findbar) { const f = this.findbar.querySelector('input'); f.focus(); f.select(); return; }
      const opts = Editor.findOpts;
      const input = el('input', { type: 'text', placeholder: 'Find', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': 'Find' });
      const rep = el('input', { type: 'text', placeholder: 'Replace with', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': 'Replace with' });
      const count = el('span', { class: 'count' });
      // for the ear: which match it is and its line; while the text to look for is typed, once the typing rests
      let later = 0;
      const tell = (text, typing) => { clearTimeout(later); later = setTimeout(() => U.say(text), typing ? 600 : 0); };
      const hitsOf = () => {
        const q = input.value;
        if (!q) return [];
        const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), opts.matchCase ? 'g' : 'gi');
        const v = this.ta.value;
        // a whole word: no letter, digit or _ before it or after it (looked at here, not by the pattern: a
        // look-behind is more than some browsers' patterns have). One that is not is looked past by a
        // letter only, since a whole one may begin inside it.
        const inWord = (c) => c !== undefined && /[A-Za-z0-9_]/.test(c);
        const hits = [];
        for (let m = re.exec(v); m; m = re.exec(v)) {
          const a = m.index;
          const b = a + m[0].length;
          if (opts.word && (inWord(v[a - 1]) || inWord(v[b]))) { re.lastIndex = a + 1; continue; }
          hits.push([a, b]);
        }
        return hits;
      };
      // the match at or after an offset (dir 1) or before it (-1), round the ends: shown, selected and counted
      const show = (hits, k, typing) => {
        this._found = hits.length ? { hits, at: k } : null;
        if (!hits.length) { count.textContent = input.value ? 'no match' : ''; tell(count.textContent, typing); this._marks(); return; }
        const [a, b] = hits[k], v = this.ta.value;
        this.ta.setSelectionRange(a, b);
        const line = breaks(v.slice(0, a)) + 1, e = v.indexOf('\n', b);
        this.revealLine(line, false);
        this._revealAcross(a, b);
        this._cursor();
        count.textContent = `${k + 1} of ${hits.length}`;
        tell(`${count.textContent}, line ${line}: ${v.slice(v.lastIndexOf('\n', a - 1) + 1, e < 0 ? v.length : e).trim().slice(0, 200)}`, typing);
      };
      const seek = (from, dir, typing) => {
        const hits = hitsOf();
        let k = -1;
        if (dir > 0) k = hits.findIndex((h) => h[0] >= from);
        else for (let i = hits.length - 1; i >= 0 && k < 0; i--) if (hits[i][0] < from) k = i;
        if (k < 0) k = dir > 0 ? 0 : hits.length - 1;
        show(hits, k, typing);
      };
      const go = (dir) => seek(dir > 0 ? this.ta.selectionEnd : this.ta.selectionStart, dir);
      const again = () => seek(this.ta.selectionStart, 1, true);
      const replace = () => {
        const hits = hitsOf();
        const s = this.ta.selectionStart;
        const e = this.ta.selectionEnd;
        if (!hits.some((h) => h[0] === s && h[1] === e)) { go(1); return; }
        this.replaceRange(s, e, rep.value);
        input.focus();
        seek(this.ta.selectionEnd, 1);
      };
      const replaceAll = () => {
        const hits = hitsOf();
        if (!hits.length) { count.textContent = input.value ? 'no match' : ''; tell(count.textContent); return; }
        const v = this.ta.value;
        let out = '';
        let at = 0;
        for (const [a, b] of hits) { out += v.slice(at, a) + rep.value; at = b; }
        this.replaceRange(0, v.length, out + v.slice(at));
        input.focus();
        this._found = null;
        this._marks();
        count.textContent = `${hits.length} replaced`;
        tell(count.textContent);
      };
      const close = () => { clearTimeout(later); this.findbar.remove(); this.findbar = this._found = this._refind = this._again = null; this._marks(); this.focus(); };
      this._again = go;
      // (F3, and here where it is no line's number ⌘G: without them the browser's own Find opens over this one)
      const next = (ev) => {
        if (ev.key !== 'F3' && !(U.mod(ev) && !ev.altKey && (ev.key === 'g' || ev.key === 'G'))) return;
        ev.preventDefault();
        go(ev.shiftKey ? -1 : 1);
      };
      // the text changed under the marks (typing in the Editor with the bar open): the matches as they are now
      this._refind = () => {
        if (!this._found) return;
        const hits = hitsOf();
        const s = this.ta.selectionStart;
        const k = hits.findIndex((h) => h[1] >= s);
        this._found = hits.length ? { hits, at: k < 0 ? hits.length - 1 : k } : null;
        count.textContent = hits.length ? `${this._found.at + 1} of ${hits.length}` : 'no match';
      };
      input.addEventListener('input', again);
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); go(ev.shiftKey ? -1 : 1); }
        if (ev.key === 'Escape') { ev.preventDefault(); close(); }
        next(ev);
      });
      rep.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); replace(); }
        if (ev.key === 'Escape') { ev.preventDefault(); close(); }
        next(ev);
      });
      const textBtn = (label, fn, name) => el('button', { class: 'pl-btn', type: 'button', 'aria-label': name, onclick: fn }, label);
      const option = (key, label, title) => {
        const b = el('button', { class: `pl-btn pl-findopt is-${key.toLowerCase()}`, type: 'button', title, 'aria-label': title, 'aria-pressed': String(!!opts[key]) }, label);
        b.addEventListener('click', () => {
          opts[key] = !opts[key];
          b.setAttribute('aria-pressed', String(opts[key]));
          U.store.set('find', opts);
          again();
          input.focus();
        });
        return b;
      };
      this.findbar = el('div', { class: 'pl-findbar', role: 'search', 'aria-label': this.readOnly ? 'Find' : 'Find and replace' }, input,
        option('matchCase', 'Aa', 'Match case'), option('word', 'ab', 'Whole word'), count,
        U.iconBtn('back', 'Previous match (Shift+Enter)', () => { go(-1); input.focus(); }), U.iconBtn('fwd', 'Next match (Enter)', () => { go(1); input.focus(); }),
        this.readOnly ? null : [rep, textBtn('Replace', replace), textBtn('All', replaceAll, 'Replace all')],
        U.iconBtn('close', 'Close (Escape)', close));
      this.el.parentElement.append(this.findbar);
      const sel = this.selectedText();
      if (sel && !sel.includes('\n')) input.value = sel;
      input.focus();
      input.select();
      if (input.value) again();
    }
  }

  /* Find's choices, the same in every Editor and kept: letter case counts, whole names only. */
  Editor.findOpts = Object.assign({ matchCase: false, word: false }, U.store.get('find', {}));

  PL.Editor = Editor;
})(window);

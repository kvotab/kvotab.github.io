/* ==========================================================================
   PYLAB.HTML: THE COMMAND WINDOW

   Output, then the prompt and the line being typed, in one scrolling
   frame. Enter runs the command when it is complete; an open block (for,
   if, function...) or an open [ or { takes another line instead, as does
   Shift+Enter. Up and Down step through earlier commands that start with
   what is typed; Tab completes names; F1 opens Help on the name at the
   caret (or the one selected in the output); F9 runs what is selected there. While a program runs, what is
   typed and entered waits its turn; Ctrl+C stops the program.

   Modes: 'normal' (>>), 'debug' (K>>, the paused function's workspace) and
   'input' (the program's input() prompt; Enter answers it).

   A screen reader is told what a command writes, once, as it comes (Voice),
   and that it has ended; in the output, each command is a heading, so that
   one goes from command to command.

   Events: 'submit' (code), 'interrupt', 'reply' (text, for input), 'link'
   (path, line), 'help' (a name, or ''), 'script' (a text), 'page' (what a link of the page's own does).
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const U = PL.util;
  const { el, Emitter } = U;
  const MAX_CHARS = 400000;

  /* ---- the output for the ear ------------------------------------------------------ */
  /* A text as it is to be heard, line by line: a comma between a line's columns (5 and 11 side by side are one number to
     many voices), what stands under "x =" after it, no blank lines and no lines of dashes. */
  function spoken(text) {
    const out = [];
    for (const line of text.replace(/\x01[^\x02]*\x02([^\x03]*)\x03/g, '$1').split('\n')) {
      const l = line.trim().replace(/\t+| {2,}/g, ', ');
      if (!l || /^([-_=─~]\s*){3,}$|^\^+$/.test(l)) continue;
      if (/ =$/.test(out[out.length - 1])) out[out.length - 1] += ` ${l}`;
      else out.push(l);
    }
    return out;
  }

  const SAY_SOON = 250;       // ms without more output, after which what has come is said
  const SAY_LATE = 1500;      // ... and at the latest so long after it began to come
  const SAY_ROOM = 1400;      // the letters said at once
  const SAY_RATE = 20;        // ... and how many more a second: about as fast as they are read out
  const SAY_LINE = 400;       // the letters of one line

  /* What a command writes, told to a screen reader: what came together is said together, and of much only the beginning, how
     many lines are left and the last of them. All of it stands in the window, to be read there. */
  class Voice {
    constructor() {
      this.room = SAY_ROOM;
      this.then = performance.now();
      this.begin();
    }

    // a command begins: nothing is said of it yet, and nothing left out
    begin() { this.text = ''; this.kind = 'out'; this.since = this.left = 0; this.last = ''; this.said = false; }

    add(text, kind) {
      // (the link under an error: where it is, is said once, and not after every error)
      if (kind === 'explain') { this.explain = this.explain || 'new'; return; }
      const now = performance.now();
      if (kind === 'err' && this.kind !== 'err' && !/^\s*Error/.test(text)) this.text += `\nError: ${text.trimStart()}`;
      else this.text += text;
      this.kind = kind;
      this.since = this.since || now;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.flush(), Math.max(0, Math.min(SAY_SOON, this.since + SAY_LATE - now)));
    }

    // end: nothing more comes now, so what was left out is told of
    flush(end = false) {
      clearTimeout(this.timer);
      const now = performance.now(), say = [];
      this.room = Math.min(SAY_ROOM, this.room + ((now - this.then) / 1000) * SAY_RATE);
      this.then = now;
      this.since = 0;
      const short = (l) => (l.length > SAY_LINE ? `${l.slice(0, SAY_LINE)}…` : l);
      for (const l of spoken(this.text)) {
        if (this.left || this.room <= 0) { this.left += 1; this.last = l; continue; }
        say.push(short(l));
        this.room -= Math.min(l.length, SAY_LINE);
      }
      this.text = '';
      if (this.explain === 'new') { this.explain = 'told'; say.push('Explain, the link before the prompt, says more of it.'); }
      if (end && this.left) { say.push(this.left > 1 ? `${this.left} more lines, the last: ${short(this.last)}` : short(this.last)); this.left = 0; }
      if (say.length) { this.said = true; U.say(say.join('\n')); }
    }
  }

  class CommandWindow extends Emitter {
    constructor({ history }) {
      super();
      this.history = history;          // a PL.History
      // (not live itself: a browser has all of it read again for each line that comes)
      this.out = el('div', { class: 'pl-cmd-out', role: 'log', 'aria-live': 'off', 'aria-label': 'Output' });
      this.voice = new Voice();
      this.prompt = el('span', { class: 'pl-prompt' }, '>> ');
      this.ta = el('textarea', { class: 'pl-cmd-ta', rows: '1', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', 'aria-label': 'Command' });
      this.ta.setAttribute('data-gramm', 'false');
      this.inrow = el('div', { class: 'pl-cmd-in' }, this.prompt, this.ta);
      this.queuedEl = el('div', { class: 'pl-queued', hidden: true });
      this.el = el('div', { class: 'pl-cmd', tabindex: '-1', translate: 'no' }, this.out, this.inrow, this.queuedEl);
      this.mode = 'normal';
      this.busy = false;
      this.queue = [];
      this.histPos = -1;
      this.histPrefix = '';
      this.draft = '';
      this.chars = 0;
      this.pendingRuns = [];           // output not drawn yet: [text, kind]
      this._raf = 0;
      // made smaller (the Editor opening above it), it keeps the prompt in view if it was at the end
      this.atEnd = true;
      this.el.addEventListener('scroll', () => { this.atEnd = this.el.scrollTop + this.el.clientHeight >= this.el.scrollHeight - 4; });
      new ResizeObserver(() => { if (this.atEnd) this.scrollEnd(); }).observe(this.el);
      this.ta.addEventListener('keydown', (ev) => this._key(ev));
      U.guardUndo(this.ta);
      U.plainSpaces(this.ta);
      this.ta.addEventListener('input', (ev) => { this._fit(); this.histPos = -1; this._closeComplete(); this.hint.typed(ev.data || ''); });
      // how the function being called is called, over the line
      this.hint = new PL.CallHint({
        call: () => { const c = this.mode !== 'input' && this.ta.selectionStart === this.ta.selectionEnd ? PL.lang.callAt(this.ta.value, this.ta.selectionStart) : null; return c && !PL.app.ws.rows.some((r) => r.name === c.name.split('.')[0]) ? c : null; },
        forms: (name) => PL.app.formsOf(name),
        place: (at) => this._point(at),
      });
      for (const t of ['keyup', 'click']) this.ta.addEventListener(t, () => this.hint.follow());
      this.ta.addEventListener('blur', () => this.hint.close());
      this.el.addEventListener('mouseup', () => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) this.focus();
      });
      // keys after a press in the output: F9 and F1 are about what is selected there, and a letter goes to the prompt
      this.el.addEventListener('keydown', (ev) => {
        if (ev.target === this.ta) return;
        if (ev.key === 'F9' || ev.key === 'F1') this._key(ev);
        else if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.key !== ' ') this.focus();
      });
      // a right-click on what is selected in the output
      this.out.addEventListener('contextmenu', (ev) => {
        const text = this.selected();
        if (!text || ev.pointerType === 'touch') return;
        ev.preventDefault();
        const name = /^[A-Za-z]\w*$/.test(text.trim()) ? text.trim() : '';
        U.menu(ev.clientX, ev.clientY, [
          { label: 'Evaluate selection', kbd: 'F9', action: () => this.runSelected(text) },
          name ? { label: `Help on ${name}`, kbd: 'F1', action: () => this.emit('help', name) } : null,
          { label: 'Copy', action: () => navigator.clipboard?.writeText(text) },
          { label: 'Create script from selection', action: () => this.emit('script', this.commandsOf(text)) },
        ]);
      });
      this.out.addEventListener('click', (ev) => this.press(ev));
    }

    /* A press on a link of the output (here, or beside the code). */
    press(ev) {
      const a = ev.target.closest('[data-path]');
      if (a) { ev.preventDefault(); this.emit('link', a.dataset.path, Number(a.dataset.line) || 0); }
      const h = ev.target.closest('[data-run]');
      if (h) { ev.preventDefault(); this.emit('submit', h.dataset.run); }
      const w = ev.target.closest('[data-page]');
      if (w) { ev.preventDefault(); this.emit('page', w.dataset.page, w); }
      const p = ev.target.closest('[data-props]');
      if (p) {
        ev.preventDefault();
        PL.engine.call('all_properties', Number(p.dataset.props)).then((r) => this.write(r.text, 'out')).catch(() => {});
      }
    }

    focus() { this.ta.focus({ preventScroll: true }); }

    // how wide a character is (the code's font has one width)
    _letter() {
      const probe = el('span', { style: { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre' } }, 'x'.repeat(40));
      this.inrow.append(probe);
      const w = probe.getBoundingClientRect().width / 40 || 7.8;
      probe.remove();
      return w;
    }

    // how many characters a line of the output has room for; 0 while the window is not shown
    columns() { return Math.floor(this.out.clientWidth / this._letter()); }

    // where the character at an offset of the line being typed is in the window
    _point(at) {
      const v = this.ta.value.slice(0, at).split('\n');
      const cw = this._letter();
      const r = this.ta.getBoundingClientRect(), h = parseFloat(getComputedStyle(this.ta).lineHeight) || 18;
      const per = Math.max(1, Math.floor(r.width / cw)), n = v[v.length - 1].length;
      return { x: r.left + (n % per) * cw, y: r.top + (v.length - 1 + Math.floor(n / per)) * h, h };
    }

    // the text selected in the output, or ''
    selected() {
      const s = window.getSelection();
      return s && !s.isCollapsed && this.out.contains(s.anchorNode) ? String(s) : '';
    }

    // commands copied out of the output, without their prompts
    commandsOf(text) { return text.split('\n').map((l) => l.replace(/^(>>|K>>) ?/, '')).join('\n').replace(/\s+$/, ''); }

    runSelected(text = this.selected()) {
      const code = this.commandsOf(text);
      if (code.trim()) this.enter(code);
    }

    _fit() {
      this.ta.style.height = 'auto';
      this.ta.style.height = `${this.ta.scrollHeight}px`;
    }

    scrollEnd() {
      cancelAnimationFrame(this._sraf);
      this._sraf = requestAnimationFrame(() => {
        this.el.scrollTop = this.el.scrollHeight;
        if (document.activeElement === this.ta) U.aboveKeys(() => this.lineBox());
      });
    }

    // the line with the caret, in the window
    lineBox() {
      const p = this._point(this.ta.selectionEnd);
      return { top: p.y, bottom: p.y + p.h };
    }

    /* Output arrives in pieces; it is drawn once per frame. */
    write(text, kind = 'out') {
      if (!text) return;
      this.pendingRuns.push([text, kind]);
      this.voice.add(text, kind);
      if (!this._raf) this._raf = requestAnimationFrame(() => this._flush());
    }

    _flush() {
      this._raf = 0;
      const runs = this.pendingRuns;
      this.pendingRuns = [];
      const frag = document.createDocumentFragment();
      for (const [text, kind] of runs) {
        const span = el('span', { class: `o-${kind}` });
        appendLinked(span, text);
        frag.append(span);
        this.chars += text.length;
      }
      this.out.append(frag);
      this._trim();
      this.scrollEnd();
    }

    _trim() {
      while (this.chars > MAX_CHARS && this.out.firstChild) {
        this.chars -= this.out.firstChild.textContent.length;
        this.out.firstChild.remove();
      }
    }

    /* A command as it was given, at its prompt. told: it was not typed here (a press ran it), so it is said. */
    echo(code, prompt, told = false) {
      const p = prompt ?? (this.mode === 'debug' ? 'K>> ' : '>> ');
      const lines = code.split('\n');
      this.voice.flush(true);
      this.voice.begin();
      if (told) U.say(lines[0].trim().slice(0, SAY_LINE));
      const span = el('span', { class: 'o-echo', role: 'heading', 'aria-level': '3' });
      lines.forEach((l, i) => {
        span.append(el('span', { class: 'pl-prompt-echo' }, i === 0 ? p : ' '.repeat(p.length)), l, '\n');
      });
      this._flushNow();
      this.out.append(span);
      this.chars += code.length + p.length;
      this.scrollEnd();
    }

    /* A command has ended. more: what else came of it, in words; took: how long it ran, when that is worth telling; waited: it
       had stopped, or asked something; on: a stopped program goes on by it (dbstep, dbcont), or another workspace is looked at
       (dbup), and that is told. That it has ended is told too when nothing else was. */
    ended(more = [], took = '', waited = false, on = false) {
      this.voice.flush(true);
      for (const t of more) U.say(t);
      if (!on && (took || waited || (!this.voice.said && !more.length))) U.say(took ? `Ready, after ${took}` : 'Ready');
      this.voice.begin();
    }

    // a program runs and has written nothing for some seconds
    still() { if (!this.voice.said && !this.voice.text) U.say('Running'); }

    _flushNow() { if (this._raf) { cancelAnimationFrame(this._raf); this._flush(); } }

    /* A line typed and done with (an answer to input(), a line given up with Ctrl+C), shown as it was. */
    _echoLine(prompt, text) {
      this._flushNow();
      this.out.append(el('span', { class: 'o-echo' }, prompt, text, '\n'));
      this.chars += prompt.length + text.length + 1;
    }

    clear() {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
      this.pendingRuns = [];
      this.voice.text = '';
      this.out.replaceChildren();
      this.chars = 0;
    }

    setBusy(on) {
      this.busy = on;
      this.el.classList.toggle('is-busy', on);
      if (!on) this._next();
    }

    setMode(mode, promptText) {
      this.mode = mode;
      this.prompt.classList.toggle('is-debug', mode === 'debug');
      this.prompt.classList.toggle('is-input', mode === 'input');
      this.prompt.textContent = mode === 'debug' ? 'K>> ' : mode === 'input' ? (promptText ?? '') : '>> ';
      const asked = mode === 'input' ? (promptText || '').trim() : '';
      this.ta.setAttribute('aria-label', mode === 'input' ? asked || 'Answer' : mode === 'debug' ? 'Command, the program paused' : 'Command');
      if (mode !== 'normal') this.voice.flush(true);
      U.say(asked);
      if (mode === 'input' || mode === 'debug') {
        this.el.classList.remove('is-busy');
        this.focus();
      } else if (this.busy) this.el.classList.add('is-busy');
      this.scrollEnd();
    }

    /* Put text in the line (from the history, a drop, Run Section's echo). */
    setLine(text) {
      this.ta.value = text;
      this._fit();
      this.focus();
      this.ta.setSelectionRange(text.length, text.length);
    }

    insert(text) {
      const s = this.ta.selectionStart, e = this.ta.selectionEnd;
      this.ta.setRangeText(text, s, e, 'end');
      this._fit();
      this.focus();
    }

    _submit() {
      const code = this.ta.value;
      if (this.mode === 'input') {
        this.ta.value = '';
        this._fit();
        this._echoLine(this.prompt.textContent, code);
        this.emit('reply', code);
        return;
      }
      this.ta.value = '';
      this._fit();
      this.histPos = -1;
      this.enter(code);
    }

    /* A command entered as if typed (also a dropped MAT-file's load): it
       runs now, or waits its turn while a program runs. */
    enter(code) {
      if (this.busy && this.mode !== 'debug') {
        this.queue.push(code);
        U.say('Waits until the program has ended');
        this._showQueue();
        return;
      }
      this.emit('submit', code);
    }

    _showQueue() {
      this.queuedEl.hidden = !this.queue.length;
      this.queuedEl.textContent = this.queue.map((c) => `>> ${c}`).join('\n');
      this.scrollEnd();
    }

    _next() {
      if (!this.queue.length) { this._showQueue(); return; }
      const code = this.queue.shift();
      this._showQueue();
      this.emit('submit', code);
    }

    _history(dir) {
      const items = this.history.commands();
      if (this.histPos === -1) { this.histPrefix = this.ta.value; this.draft = this.ta.value; }
      let i = this.histPos === -1 ? items.length : this.histPos;
      for (;;) {
        i += dir;
        if (i < 0) return;
        if (i >= items.length) {
          this.histPos = -1;
          this.ta.value = this.draft;
          this._fit();
          return;
        }
        if (items[i].startsWith(this.histPrefix)) break;
      }
      this.histPos = i;
      this.ta.value = items[i];
      this._fit();
      const n = this.ta.value.length;
      this.ta.setSelectionRange(n, n);
    }

    _key(ev) {
      const ta = this.ta;
      if (this.completeList) {
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); this.completeList.move(ev.key === 'ArrowDown' ? 1 : -1); return; }
        if (ev.key === 'Enter' || ev.key === 'Tab') { ev.preventDefault(); this._acceptComplete(); return; }
        if (ev.key === 'Escape') { ev.preventDefault(); this._closeComplete(); return; }
      }
      if ((ev.key === 'c' || ev.key === 'C') && ev.ctrlKey && !ev.shiftKey && !ev.altKey) {
        if (ta.selectionStart === ta.selectionEnd && !String(window.getSelection())) {
          ev.preventDefault();
          if (this.busy || this.mode === 'input') this.emit('interrupt');
          else {
            this._echoLine(this.prompt.textContent, ta.value);
            ta.value = '';
            this._fit();
          }
          return;
        }
      }
      if (ev.key === 'Escape' && this.hint.close(true)) { ev.preventDefault(); return; }
      if (ev.ctrlKey && ev.shiftKey && ev.code === 'Space') { ev.preventDefault(); this.hint.ask(); return; }
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.altKey) {
        this.hint.close();
        if (this.mode === 'input' || PL.lang.complete(ta.value) || ev.ctrlKey || ev.metaKey) {
          ev.preventDefault();
          this._submit();
          return;
        }
        // an open block: another line, indented by the blocks
        ev.preventDefault();
        const line = ta.value.slice(ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1, ta.selectionStart);
        const ind = PL.lang.nextIndent(line);
        ta.setRangeText(`\n${ind}`, ta.selectionStart, ta.selectionEnd, 'end');
        this._fit();
        this.scrollEnd();
        return;
      }
      if (ev.key === 'ArrowUp' && !ev.shiftKey && this.mode !== 'input') {
        if (!ta.value.slice(0, ta.selectionStart).includes('\n')) { ev.preventDefault(); this._history(-1); }
        return;
      }
      if (ev.key === 'ArrowDown' && !ev.shiftKey && this.mode !== 'input') {
        if (!ta.value.slice(ta.selectionEnd).includes('\n')) { ev.preventDefault(); this._history(1); }
        return;
      }
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ta.value = '';
        this._fit();
        this.histPos = -1;
        return;
      }
      // (at an empty line Tab goes on in the page, as it does from any field: there is nothing to complete)
      if (ev.key === 'Tab' && !ev.shiftKey && this.mode !== 'input' && ta.value.trim()) {
        ev.preventDefault();
        this._complete();
        return;
      }
      if (ev.key === 'F9') { ev.preventDefault(); this.runSelected(); return; }
      if (ev.key === 'F1') {
        ev.preventDefault();
        // a name selected in the output, or the one the caret is in or beside, and the function whose inputs are being typed
        const sel = String(window.getSelection() || '').trim();
        const w = PL.lang.wordAt(ta.value, ta.selectionStart), c = this.hint.call();
        if (/^[A-Za-z]\w*$/.test(sel)) this.emit('help', sel); else this.emit('help', w ? w.word : '', c ? c.name : '');
      }
    }

    /* ---- completion --------------------------------------------------------- */
    async _complete() {
      const text = this.ta.value;
      const pos = this.ta.selectionStart;
      let res;
      try { res = await PL.app.complete(text, pos); } catch (e) { return; }
      if (!res || !res.items.length) { U.say('Nothing to complete. Escape empties the line, and Tab then goes on from it.'); return; }
      const word = text.slice(res.start, pos);
      if (res.items.length === 1) { this._applyComplete(res.start, pos, res.items[0].label); return; }
      // the longest common start first
      const common = U.commonStart(res.items.map((i) => i.label));
      if (common.length > word.length) { this._applyComplete(res.start, pos, common); return; }
      this._openComplete(res.start, pos, res.items);
    }

    _applyComplete(start, end, label) {
      this.ta.setRangeText(label, start, end, 'end');
      this._fit();
      this._closeComplete();
      U.say(label);
    }

    _openComplete(start, end, items) {
      this._closeComplete();
      const list = U.suggest(items.slice(0, 200), (it) => el('div', null, el('span', { class: 'k' }, it.kind), el('span', null, it.label)),
        (it) => this._applyComplete(start, end, it.label), { field: this.ta, says: (it) => `${it.label}, ${it.kind}` });
      const box = list.box;
      const r = this.ta.getBoundingClientRect();
      const lineH = parseFloat(getComputedStyle(this.ta).lineHeight) || 18;
      const lines = this.ta.value.slice(0, end).split('\n');
      const top = r.top + (lines.length) * lineH + 2;
      box.style.left = `${Math.min(r.left + 8 * (lines[lines.length - 1].length), window.innerWidth - 260)}px`;
      box.style.top = `${Math.min(top, window.innerHeight - 230)}px`;
      this.completeList = Object.assign(list, { start, end });
    }

    _acceptComplete() {
      const c = this.completeList;
      this._applyComplete(c.start, c.end, c.chosen().label);
    }

    _closeComplete() {
      if (this.completeList) { this.completeList.close(); this.completeList = null; }
    }
  }

  /* Text with the engine's link marks (\x01path:line\x02text\x03) as links. */
  function appendLinked(parent, text) {
    let i = 0;
    while (i < text.length) {
      const a = text.indexOf('\x01', i);
      if (a < 0) { parent.append(text.slice(i)); break; }
      parent.append(text.slice(i, a));
      const b = text.indexOf('\x02', a);
      const c = text.indexOf('\x03', b);
      if (b < 0 || c < 0) { parent.append(text.slice(a)); break; }
      const target = text.slice(a + 1, b), label = text.slice(b + 1, c);
      const kind = /^(help|props|doc|page):/.exec(target);
      if (kind) {
        // a function named in help text (a click shows its help), an object's display (every property, written
        // below by the Command Window), a function's page in the Help panel, or something the page itself does
        const arg = target.slice(kind[0].length);
        const data = kind[1] === 'help' ? { 'data-help': arg, 'data-run': `help ${arg}` } : kind[1] === 'props' ? { 'data-props': arg }
          : kind[1] === 'page' ? { 'data-page': arg } : { 'data-run': `doc ${arg}` };
        parent.append(el('a', { href: '#', class: 'pl-helplink', ...data }, label));
      } else {
        // a place in a file: a link to it, where the file has a path
        const k = target.lastIndexOf(':');
        const path = target.slice(0, k), line = target.slice(k + 1);
        parent.append(path === 'command' || !path.startsWith('/') ? label : el('a', { href: '#', 'data-path': path, 'data-line': line }, label));
      }
      i = c + 1;
    }
  }

  PL.CommandWindow = CommandWindow;
  PL.spoken = spoken;
  PL.appendLinked = appendLinked;
})(window);

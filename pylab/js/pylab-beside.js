/* ==========================================================================
   PYLAB.HTML: OUTPUT BESIDE THE CODE

   With Output Beside on (a button of the EDITOR tab, kept in the browser), a
   program in the Editor has a column at its right: what the program writes
   and draws when it is run from the Editor, all of it or a section or a
   selection, stands there at the lines that do it. The Command Window has
   the text as always. A figure made in such a run opens no window: its
   picture stands in the column, and a press on it opens the window, as does
   anything drawn in the figure from elsewhere.

   The engine tells which line it was (plab/beside.py). A block stands at the
   height of its line, or under the block before it where that one reaches
   further; so code and column are scrolled together by the blocks' lines,
   and not by the same length. Blocks go with their lines as the text is
   edited; one whose line reads otherwise since is dimmed. In a narrow view
   the column lies under the code, its blocks one after another.

     PL.beside.on              whether it is on
     PL.beside.set(app, on)    turned on or off, in every Editor
     PL.beside.join(app, doc)  a file is opened in the Editor
     PL.beside.leave(doc)      ... and closed
     PL.beside.take(m)         what a program has written and drawn, by its lines
     PL.beside.holds(app, fig) whether a new figure waits without a window
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const U = PL.util;
  const { el } = U;

  const PART = 42;              // the column's part of the view, in %,
  const LEAST = 18, MOST = 80;  // and its limits
  const NARROW = 560;           // a view narrower than this has the column under the code
  const FOLD = 14;              // a text of more lines than this is folded
  const GAP = 6;                // pixels between two blocks

  const runs = new Map();       // the runs under way or waited for: number -> { n, column, id (the engine's), text, first, last, where, … }
  let count = 0;
  const columns = new Set();

  /* A figure that is nothing but a picture: a program's own window, with controls, menus or callbacks, is used as a window. */
  const plain = (fig) => !fig.dialog && fig.visible && fig.windowStyle === 'normal' && fig.progress == null
    && !['controls', 'menus', 'toolbars'].some((k) => (fig[k] || []).length) && !Object.values(fig.flags || {}).some(Boolean);

  /* A text as the column has it: a value of one line after its name, so that it is level with the line that shows it; no
     empty lines at the ends of the text nor under a value's name or kind, and never two together. */
  const tight = (text) => text.replace(/^(\S.* =)[ \t]*\n\n+/gm, '$1\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '').replace(/\s+$/, '')
    .replace(/^(\S+ =)\n[ \t]*(\S.*)(?=\n\n|$(?![\s\S]))/gm, '$1 $2').replace(/^(\S+ = .*(?: array| with fields:))\n\n/gm, '$1\n');

  /* An error's text without its last place, where that is the line it stands beside. */
  const PLACE = /\n+Error in \x01([^\x02]*)\x02[^\x03]*\x03(?:\n[^\n]*)?\n*$/;
  const here = (text, at) => { const m = PLACE.exec(text); return m && m[1] === at ? `${text.slice(0, m.index)}\n` : text; };

  const lasted = (s) => (s < 0.95 ? `${Math.max(0.01, s).toFixed(2)} s` : s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)} min ${Math.floor(s % 60)} s`);

  /* ---- a figure's picture --------------------------------------------------------------------- */
  class Picture {
    constructor(block, n) {
      this.block = block;
      this.n = n;
      this.canvas = el('canvas', { 'aria-hidden': 'true' });
      this.el = el('button', { class: 'pl-bs-pic', type: 'button' }, this.canvas);
      this.el.addEventListener('click', () => this.open());
      this.wide = 0;
    }

    set(id, fig) {
      if (fig === this.fig) return;
      this.id = id;
      this.fig = fig;
      this.wide = 0;              // (to be drawn)
      let short = '';
      try { ({ short } = PL.figureWords(fig)); } catch (e) { /* told of by the figure's window */ }
      this.el.title = `Figure ${this.n}: press to see it in a window`;
      this.el.setAttribute('aria-label', `Figure ${this.n}${short ? `, ${short}` : ''}: open it in a window`);
    }

    draw(room) {
      const w = Math.max(80, Math.min(room, Math.round(this.fig.width))), h = Math.round(w * this.fig.height / this.fig.width);
      if (w === this.wide) return;
      this.wide = w;
      this.paint(this.canvas, w, h, window.devicePixelRatio || 1);
    }

    paint(canvas, w, h, scale) {
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext('2d');
      const r = new PL.FigureRenderer();
      const now = () => { ctx.setTransform(scale, 0, 0, scale, 0, 0); r.draw(ctx, this.fig, w, h); };
      // (a map's tiles come one by one)
      r.onTile = () => { cancelAnimationFrame(this._tile); this._tile = requestAnimationFrame(now); };
      now();
    }

    /* The figure's window; when the figure has gone, or shows something else by now, the picture in a box of its own. */
    open() {
      const figures = this.block.column.app.figures, w = figures.wins.get(this.id);
      if (w && w.fig.version === this.fig.version) { figures.raise(this.id); w.takeKeys(); return; }
      const canvas = el('canvas', { role: 'img', 'aria-label': this.el.getAttribute('aria-label').replace(/: open it in a window$/, '') });
      const width = Math.min(Math.round(this.fig.width), window.innerWidth - 60);
      this.paint(canvas, width, Math.round(width * this.fig.height / this.fig.width), Math.max(2, window.devicePixelRatio || 1));
      U.dialog({ title: `Figure ${this.n}, as it was at line ${this.block.line}`, body: el('div', { class: 'pl-bs-large' }, canvas), width: Math.max(360, width + 36),
        buttons: [{ label: 'Save as a Picture', value: 'save' }, { label: 'Close', value: null, primary: true }] }).then((r) => {
        if (r === 'save') canvas.toBlob(async (b) => U.download(`figure${this.n}.png`, new Uint8Array(await b.arrayBuffer()), 'image/png'));
      });
    }
  }

  /* ---- what one line gave ------------------------------------------------------------------------ */
  class Block {
    constructor(column, line, src) {
      this.column = column;
      this.line = line;
      this.src = src;              // the line as it ran
      this.parts = [];             // [kind, text]
      this.end = null;             // of a line that writes much, its end: { kind, text, left }
      this.pics = new Map();       // a figure's number -> Picture
      this.nr = el('button', { class: 'nr', type: 'button', tabindex: '-1' });
      this.pre = el('pre', { class: 'pl-cmd-out', hidden: true });
      this.more = el('button', { class: 'more', type: 'button', hidden: true, 'aria-expanded': 'false' });
      this.figs = el('div', { class: 'figs' });
      this.el = el('section', { class: 'pl-bs-block' }, this.nr, this.pre, this.more, this.figs);
      this.nr.addEventListener('click', () => this.go());
      this.more.addEventListener('click', () => { this.open = !this.open; this.fold(); this.column.layout(); });
      this.el.addEventListener('pointerenter', () => this.column.ed.setBand(this.line));
      this.el.addEventListener('pointerleave', () => this.column.ed.setBand(0));
      this.name();
    }

    /* The caret to its line, and the block in view. */
    go() {
      const c = this.column;
      c.app.showDoc(c.doc);
      c.ed.gotoLine(this.line);
      c.see(this);
    }

    name() {
      U.setText(this.nr, String(this.line));
      this.nr.title = `Go to line ${this.line}`;
      this.nr.setAttribute('aria-label', this.nr.title);
      this.el.setAttribute('aria-label', `Line ${this.line}`);
    }

    get empty() { return !this.parts.length && !this.end && !this.pics.size; }

    write(kind, text) {
      const last = this.parts[this.parts.length - 1];
      if (last && last[0] === kind) last[1] += text; else this.parts.push([kind, text]);
      this.fresh = true;
    }

    /* A figure's picture here; without fig it goes. */
    show(n, id, fig) {
      let p = this.pics.get(n);
      if (!fig) { if (p) { p.el.remove(); this.pics.delete(n); } return; }
      if (!p) {
        p = new Picture(this, n);
        this.pics.set(n, p);
        this.figs.append(p.el);
      }
      p.set(id, fig);
    }

    draw(room) {
      if (this.fresh) {
        this.fresh = false;
        const spans = [];
        this.parts.forEach(([kind, text], i) => {
          let t = tight(text);
          if (!t) return;
          if (i < this.parts.length - 1 || this.end) t += '\n';
          const s = el('span', { class: `o-${kind}` });
          PL.appendLinked(s, t);
          spans.push(s);
        });
        if (this.end) {
          spans.push(el('span', { class: 'left' }, `… ${this.end.left.toLocaleString('en')} line${this.end.left === 1 ? '' : 's'} left out here …\n`));
          const s = el('span', { class: `o-${this.end.kind}` });
          PL.appendLinked(s, tight(this.end.text));
          spans.push(s);
        }
        this.pre.replaceChildren(...spans);
        this.pre.hidden = !spans.length;
        this.lines = (this.pre.textContent.match(/\n/g) || []).length + 1;
        this.fold();
      }
      for (const p of this.pics.values()) p.draw(room);
    }

    fold() {
      const long = this.lines > FOLD + 3;
      this.more.hidden = !long;
      this.pre.classList.toggle('is-folded', long && !this.open);
      if (!long) return;
      U.setText(this.more, this.open ? 'Show less' : `Show all ${this.lines} lines`);
      this.more.setAttribute('aria-expanded', String(!!this.open));
    }
  }

  /* ---- the column of one Editor --------------------------------------------------------------------- */
  class Column {
    constructor(app, doc) {
      this.app = app;
      this.doc = doc;
      this.ed = doc.editor;
      this.blocks = new Map();       // line -> Block
      this.order = [];               // the blocks by their lines, as they are laid out
      this.live = new Map();         // a figure's id -> the block its picture stands in for now
      this.dirty = new Set();
      this.going = [];               // its runs, the first of them under way
      this.text = null;              // the program as it was when it ran last,
      this.ran = '';                 // and what is said of that run
      this.set = { code: -1, pane: -1 };   // where each was scrolled to by the other
      this.list = el('div', { class: 'pl-bs-list' });
      this.none = el('p', { class: 'pl-bs-none' });
      this.pane = el('div', { class: 'pl-bs-pane', tabindex: '-1' }, this.none, this.list);
      this.told = el('span', { class: 'told' });
      this.clearBtn = U.iconBtn('clear', 'Clear the column', () => this.clear());
      this.el = el('aside', { class: 'pl-beside', 'aria-label': 'Output beside the code' }, this.pane, el('div', { class: 'pl-bs-foot' }, this.told, this.clearBtn,
        U.iconBtn('close', 'Close the column (Output Beside in the EDITOR tab brings it back)', () => PL.beside.set(app, false))));
      this.sash = this._sash();
      doc.view.classList.add('has-beside');
      doc.view.append(this.sash, this.el);
      this.setPart(U.store.get('besidePart', PART));
      this.list.addEventListener('click', (ev) => app.cmd.press(ev));
      this.pane.addEventListener('scroll', () => {
        if (Math.abs(this.pane.scrollTop - this.set.pane) < 2) return;
        this.set.pane = -1;
        this.ed.el.scrollTop = this._line(this.pane.scrollTop);
        this.set.code = this.ed.el.scrollTop;
      });
      this.ed.watched = true;
      this.heard = [['edited', (to, now) => this.edited(to, now)], ['replaced', () => this.check()], ['cursor', (line) => this.here(line)], ['scroll', () => this.follow()]];
      for (const [e, fn] of this.heard) this.ed.on(e, fn);
      this.sized = new ResizeObserver(() => this.drawSoon());
      this.sized.observe(this.pane);
      this.sized.observe(this.list);
      this.tell();
    }

    gone() {
      for (const r of this.going) runs.delete(r.n);
      for (const [e, fn] of this.heard) this.ed.off(e, fn);
      this.ed.watched = false;
      this.ed.setBand(0);
      this.ed.reach = 0;
      this.sized.disconnect();
      cancelAnimationFrame(this._raf);
      this.el.remove();
      this.sash.remove();
      this.doc.view.classList.remove('has-beside', 'is-under');
    }

    /* ---- a run ------------------------------------------------------------------------------- */
    /* The program, or its lines from first to last, are to run: at once, or after the runs that this one waits for. */
    begin(first = 1, last = Infinity) {
      const text = this.ed.value, lines = text.split('\n');
      const r = { n: ++count, column: this, id: 0, text, lines, first, last, where: Int32Array.from({ length: lines.length + 1 }, (_, i) => i) };
      runs.set(r.n, r);
      this.going.push(r);
      if (this.going.length === 1) this._start(r);
      return r;
    }

    /* Its turn has come: what its lines gave before goes. (where: a line of the text that runs -> where that line is now) */
    _start(r) {
      for (const [line, b] of [...this.blocks]) if (line >= (r.where[r.first] || r.first) && line <= (r.where[r.last] || r.last)) this._remove(b);
      this.live.clear();
      this.bad = null;
      this.tell();
      this.drawSoon();
    }

    /* It has ended: res is the engine's answer (ok, or not: by an error), null when none came. waited: for an answer to
       a question, say, so that the time it took says nothing. */
    end(r, res, waited) {
      runs.delete(r.n);
      this.going = this.going.filter((x) => x !== r);
      this.when = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const part = r.last === Infinity ? 'Run' : r.first === r.last ? `Line ${r.first} run` : `Lines ${r.first}–${r.last} run`;
      this.ran = res && res.ok ? `${part} at ${this.when}${waited || res.took === undefined ? '' : `, ${lasted(res.took)}`}` : `Stopped at ${this.when}`;
      this.text = r.text;
      if (this.going.length) this._start(this.going[0]);
      this.tell();
      this.drawSoon();
    }

    take(r, items) {
      for (const i of items) {
        const at = i[1] || r.first, line = r.where[at];
        if (!(line > 0)) continue;                       // (its line has been deleted meanwhile)
        if (i[0] === 'figure') { this._figure(r, line, i); continue; }
        const b = this._block(line, r.lines[at - 1]), err = i[2] === 'err';
        if (i[0] === 'end') { b.end = { kind: i[2], text: i[3], left: i[4] }; b.fresh = true; } else b.write(i[2], err ? here(i[3], `${this.doc.key}:${at}`) : i[3]);
        if (err) this.bad = b;
      }
      this.drawSoon();
    }

    _figure(r, line, [, at, n, id, what]) {
      const w = this.app.figures.wins.get(id), was = this.live.get(id);
      const fig = what && typeof what === 'object' ? what : w && w.fig;
      if (!fig || (!plain(fig) && !(w && w.back))) return;
      const b = this._block(line, r.lines[(at || r.first) - 1]);
      if (was && was !== b) { was.show(n); if (was.empty) this._remove(was); }
      b.show(n, id, fig);
      if (what === null) this.live.set(id, b); else this.live.delete(id);
    }

    _block(line, src) {
      let b = this.blocks.get(line);
      if (!b) {
        b = new Block(this, line, src);
        this.blocks.set(line, b);
        this.sized.observe(b.el);
      }
      this.dirty.add(b);
      return b;
    }

    _remove(b) {
      this.blocks.delete(b.line);
      this.dirty.delete(b);
      this.sized.unobserve(b.el);
      b.el.remove();
      for (const [id, x] of this.live) if (x === b) this.live.delete(id);
    }

    clear() {
      for (const b of [...this.blocks.values()]) this._remove(b);
      this.ran = '';
      this.text = null;
      this.tell();
      this.layout();
    }

    /* ---- what is said of it --------------------------------------------------------------------- */
    tell() {
      const run = this.going.length > 0, changed = this.text !== null && !run && this.text !== this.ed.value;
      const bad = !run && !changed && this.bad && this.blocks.get(this.bad.line) === this.bad ? this.bad : null;
      const said = run ? 'Running…' : changed ? `The program has changed since its run at ${this.when}` : this.ran || 'Output';
      if (bad) this.told.replaceChildren(`${said} in `, el('button', { type: 'button', onclick: () => bad.go() }, `line ${bad.line}`));
      else U.setText(this.told, said);
      this.told.classList.toggle('is-old', changed);
      this.clearBtn.hidden = !this.blocks.size;
      this.none.hidden = !!this.blocks.size || run;
      const key = U.modName;
      U.setText(this.none, this.ran && !changed ? 'It wrote nothing and drew nothing.'
        : `Run the program (F5) or a section of it (${key}Enter): what its lines write and draw is shown here, beside them.`);
    }

    /* ---- the text is edited ----------------------------------------------------------------------- */
    edited(to, now) {
      for (const { where } of this.going) for (let i = 1; i < where.length; i++) if (where[i] > 0) where[i] = to(where[i] - 1) + 1;
      const all = [...this.blocks.values()];
      this.blocks.clear();
      for (const b of all) {
        const line = to(b.line - 1) + 1;
        if (line < 1 || this.blocks.has(line)) { this.blocks.set(b.line, b); this._remove(b); continue; }
        b.line = line;
        this.blocks.set(line, b);
        b.name();
      }
      this.check(now);
      this.drawSoon();
    }

    /* Whether each block's line reads as it did when it ran. */
    check(now = this.ed.value) {
      const lines = this.blocks.size ? now.split('\n') : [];
      for (const b of this.blocks.values()) b.el.classList.toggle('is-old', lines[b.line - 1] !== b.src);
      this.tell();
    }

    /* The caret is on a line: its block is marked, and in view. */
    here(line) {
      if (line === this._here) return;
      this._here = line;
      const b = this.blocks.get(line);
      for (const x of this.blocks.values()) x.el.classList.toggle('is-here', x === b);
      if (b) this.see(b);
    }

    see(b) {
      if (b.top == null || !this.pane.clientHeight) return;
      const a = this.pane.scrollTop, room = this.pane.clientHeight;
      if (b.top < a || b.top + Math.min(b.high, 60) > a + room) this._scroll(Math.max(0, b.top - Math.max(0, Math.min(room / 3, room - b.high))));
    }

    /* ---- drawing -------------------------------------------------------------------------------------- */
    drawSoon() { if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this.draw(); }); }

    draw() {
      const room = this.pane.clientWidth;
      if (!room) return;                      // (another file is shown: once this one is)
      const under = this.doc.view.clientWidth < NARROW;
      if (under !== this.doc.view.classList.contains('is-under')) {
        this.doc.view.classList.toggle('is-under', under);
        this.sash.setAttribute('aria-orientation', under ? 'horizontal' : 'vertical');
      }
      const wide = room !== this._room;
      this._room = room;
      // (the number's place, the edges and a scroll bar's width)
      const inner = room - 44;
      for (const b of wide ? this.blocks.values() : this.dirty) { b.draw(inner); if (!b.el.isConnected) this.list.append(b.el); }
      this.dirty.clear();
      this.layout();
    }

    redraw() {
      for (const b of this.blocks.values()) for (const p of b.pics.values()) p.wide = 0;
      this._room = 0;
      this.drawSoon();
    }

    layout() {
      if (!this.pane.clientWidth) return;
      const lh = this.ed._lh(), pad = this.ed._pad(), under = this.doc.view.classList.contains('is-under');
      this.el.style.setProperty('--row', `${lh}px`);
      const order = this.order = [...this.blocks.values()].filter((b) => b.el.isConnected).sort((a, b) => a.line - b.line);
      // (in the order of the lines for whoever reads them one after another)
      order.forEach((b, i) => { if (this.list.children[i] !== b.el) this.list.insertBefore(b.el, this.list.children[i] || null); });
      for (const b of order) b.high = b.el.offsetHeight;
      let y = under ? GAP : 0;                  // (where the block before ends)
      for (const b of order) {
        b.wants = pad + (b.line - 1) * lh;
        b.top = under ? y : b.wants > y - 1 ? b.wants : y + GAP;
        b.el.style.top = `${b.top}px`;
        b.el.classList.toggle('is-pushed', b.top > b.wants + 1);
        y = b.top + b.high + (under ? GAP : 0);
      }
      // (where the column reaches further than the code, the code can be scrolled on, till its last line that gave
      // something is at the top: so all of the column is seen by scrolling the code)
      const code = this.ed.el, room = this.pane.clientHeight, last = order[order.length - 1];
      this.ed.reach = under || !last ? 0 : Math.max(0, Math.ceil(Math.min(last.wants, this._line(y + GAP - room))));
      this.list.style.height = `${Math.ceil(last ? Math.max(y + GAP, this._place(code.scrollHeight - code.clientHeight) + room) : 0)}px`;
      if (this.set.pane >= 0) this.follow();
    }

    /* ---- scrolled together ------------------------------------------------------------------------------ */
    /* Where the column is when the code is scrolled to y: a block's line at the top, its block at the top; between two of them
       in proportion. And the other way round. */
    _place(y) { return this._between(y, 'wants', 'top'); }
    _line(y) { return this._between(y, 'top', 'wants'); }
    _between(y, from, to) {
      let a = 0, b = 0;
      for (const x of this.order) {
        if (x[from] > y) return b + (y - a) * (x[to] - b) / (x[from] - a);
        a = x[from];
        b = x[to];
      }
      return b + y - a;
    }

    follow() {
      const y = this.ed.el.scrollTop;
      if (Math.abs(y - this.set.code) < 2) return;
      this.set.code = -1;
      this._scroll(this._place(y));
    }

    _scroll(y) { this.pane.scrollTop = y; this.set.pane = this.pane.scrollTop; }

    /* ---- the bar between them ------------------------------------------------------------------------------ */
    setPart(p) {
      this.part_ = Math.max(LEAST, Math.min(MOST, p));
      this.doc.view.style.setProperty('--beside', `${this.part_}%`);
      this.sash.setAttribute('aria-valuenow', String(Math.round(this.part_)));
      this.sash.setAttribute('aria-valuetext', `${Math.round(this.part_)} %`);
    }

    _sash() {
      const s = el('div', { class: 'pl-bs-sash', role: 'separator', tabindex: '0', 'aria-label': 'Size of the output beside the code', 'aria-orientation': 'vertical',
        'aria-valuemin': String(LEAST), 'aria-valuemax': String(MOST), title: 'Drag to size the column (double-click: as at first)' });
      const all = (p) => { for (const c of columns) c.setPart(p); };
      const keep = () => U.store.set('besidePart', Math.round(this.part_ * 10) / 10);
      const under = () => this.doc.view.classList.contains('is-under');
      s.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        try { s.setPointerCapture(ev.pointerId); } catch (e) { /* a synthetic event has no pointer to capture */ }
        s.classList.add('is-moving');
        const move = (e) => {
          const r = this.doc.view.getBoundingClientRect();
          all(under() ? 100 * (r.bottom - e.clientY) / r.height : 100 * (r.right - e.clientX) / r.width);
        };
        const up = () => {
          s.classList.remove('is-moving');
          for (const [t, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', up]]) s.removeEventListener(t, f);
          keep();
        };
        for (const [t, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', up]]) s.addEventListener(t, f);
      });
      s.addEventListener('dblclick', () => { all(PART); keep(); });
      s.addEventListener('keydown', (ev) => {
        const d = { ArrowLeft: 3, ArrowUp: 3, ArrowRight: -3, ArrowDown: -3 }[ev.key];
        if (!d) return;
        ev.preventDefault();
        all(this.part_ + d);
        keep();
      });
      return s;
    }
  }

  const isProgram = (doc) => doc.kind === 'file' && !!doc.editor && doc.editor.language === 'matlab';

  function join(app, doc) {
    if (!PL.beside.on || doc.beside || !isProgram(doc)) return;
    doc.beside = new Column(app, doc);
    columns.add(doc.beside);
  }

  function leave(doc) {
    if (!doc.beside) return;
    columns.delete(doc.beside);
    doc.beside.gone();
    doc.beside = null;
  }

  function set(app, on) {
    PL.beside.on = !!on;
    U.store.set('beside', PL.beside.on);
    for (const d of app.docs) if (on) join(app, d); else leave(d);
    // (figures that waited without a window have no other place now)
    if (!on) app.figures.bringBack();
    app.besideBtn.setAttribute('aria-pressed', String(PL.beside.on));
    U.say(on ? 'Output is shown beside the code' : 'Output is no longer shown beside the code');
  }

  PL.beside = {
    on: !!U.store.get('beside', false),
    join, leave, set,
    take(m) { const r = runs.get(m.run); if (r) r.column.take(r, m.items); },
    holds: (app, fig) => !app.debug && plain(fig) && [...runs.values()].some((r) => r.id === PL.engine.underWay),
    redrawAll() { for (const c of columns) c.redraw(); },
  };
})(window);

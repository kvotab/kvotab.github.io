/* ==========================================================================
   PYLAB.HTML: HOW A FUNCTION IS CALLED

   PL.CallHint    a note over the line being typed, in the Editor and in the
                  Command Window: the ways to call the function whose
                  parentheses the caret is in, the input being typed in bold.
                  It comes a moment after an opening parenthesis or a comma
                  is typed (or at once by Ctrl+Shift+Space), follows the
                  caret, and goes at the closing one or with Escape.

       const h = new PL.CallHint({ call, forms, place });
       h.typed(text)     what was typed just now
       h.follow()        the caret moved, or the text changed
       h.ask()           shown now
       h.close()         true when it was open

   call() gives { name, arg, open } or null (PL.lang.callAt), forms(name) a
   promise of { forms, summary }, place(offset) where that character is in
   the window: { x, y, h }.
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const U = PL.util;
  const { el } = U;
  const MOST = 4;            // the forms shown at once
  const WAIT = 350;          // ms after an opening parenthesis

  /* A form with its input number arg in bold: [text, <b>, text], and that input's name. The last one stands for all that
     follow when it is ... or varargin. */
  function marked(form, arg) {
    const open = form.indexOf('(', form.indexOf('=') + 1);
    const close = form.lastIndexOf(')');
    if (open < 0 || close < open) return { parts: [form], n: 0 };
    const spans = [];
    let depth = 0;
    let from = open + 1;
    for (let i = open + 1; i <= close; i++) {
      const c = form[i];
      if ('([{'.includes(c)) depth += 1;
      else if (i < close && ')]}'.includes(c)) depth -= 1;
      if ((c === ',' && depth === 0) || i === close) { spans.push([from, i]); from = i + 1; }
    }
    const names = spans.map(([a, b]) => form.slice(a, b).trim()).filter(Boolean);
    if (!names.length) return { parts: [form], n: 0 };
    const open_ = /^(\.\.\.|varargin)$/.test(names[names.length - 1]);
    const k = arg < names.length ? arg : open_ ? names.length - 1 : -1;
    if (k < 0) return { parts: [form], n: names.length };
    const a = spans[k][0] + /^\s*/.exec(form.slice(...spans[k]))[0].length;
    const b = a + names[k].length;
    return { parts: [form.slice(0, a), el('b', null, form.slice(a, b)), form.slice(b)], input: names[k], n: open_ ? Infinity : names.length };
  }

  class CallHint {
    constructor({ call, forms, place }) {
      Object.assign(this, { call, forms, place });
      this.box = null;
      this.off = null;           // the parenthesis whose hint was sent away with Escape
      this._seq = 0;
    }

    static get on() { return U.store.get('hints', true); }

    typed(text) {
      if (!CallHint.on) return;
      if (this.box) { this.follow(); return; }
      if (!text || !/[(,]\s*$/.test(text)) { clearTimeout(this._t); return; }
      clearTimeout(this._t);
      this._t = setTimeout(() => this.show(), WAIT);
    }

    ask() { this.off = null; this.show(true); }

    follow() { if (this.box) this.show(); }

    async show(asked = false) {
      clearTimeout(this._t);
      const c = this.call();
      if (!c || (!asked && this.off === c.open)) { this.close(false); return; }
      const seq = ++this._seq;
      const key = `${c.name} ${c.arg} ${c.open}`;
      if (this.box && this._key === key && !asked) return;
      const f = await Promise.resolve(this.forms(c.name)).catch(() => null);
      const now = this.call();
      if (seq !== this._seq || !now || now.open !== c.open) return;
      if (!f || !f.forms || !f.forms.length) { this.close(false); return; }
      // the forms with room for the input being typed first
      const all = f.forms.map((x) => ({ x, ...marked(x, c.arg) }));
      const fit = all.filter((m) => m.n > c.arg || (c.arg === 0 && m.n >= 0));
      const list = (fit.length ? fit : all).slice(0, MOST);
      const more = f.forms.length - list.length;
      // for the ear: how it is called, once, and from then on only the input that the caret has come to; asked for, all that is shown
      const there = this.box && this._open === c.open;
      if (asked) U.say([...list.map((m) => m.x), f.summary].filter(Boolean).join('\n'));
      else if (!there) U.say(list[0].x);
      else if (list[0].input && this._arg !== c.arg) U.say(list[0].input);
      this._arg = c.arg;
      this.remove();
      this.box = el('div', { class: 'pl-hint' }, ...list.map((m) => el('div', { class: 'f', translate: 'no' }, m.parts)),
        el('div', { class: 's' }, [f.summary, more > 0 ? `${more} more form${more === 1 ? '' : 's'}: F1` : ''].filter(Boolean).join('  ·  ')));
      this._key = key;
      this._open = c.open;
      document.body.append(this.box);
      const p = this.place(c.from);
      const r = this.box.getBoundingClientRect();
      this.box.style.left = `${Math.max(4, Math.min(p.x, window.innerWidth - r.width - 6))}px`;
      // over the line; under it at the top of the window
      this.box.style.top = `${p.y - r.height - 4 >= 4 ? p.y - r.height - 4 : p.y + p.h + 4}px`;
    }

    remove() { if (this.box) { this.box.remove(); this.box = null; } }

    /* away: by the person (Escape), so it stays away in these parentheses. */
    close(away = false) {
      clearTimeout(this._t);
      this._seq += 1;
      const was = !!this.box;
      if (away && was) this.off = this._open;
      this.remove();
      return was;
    }
  }

  PL.CallHint = CallHint;
})(window);

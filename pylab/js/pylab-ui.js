/* ==========================================================================
   PYLAB.HTML: USER INTERFACES IN FIGURES

   What a program makes with uicontrol, uipanel, uibuttongroup, uitable,
   uitabgroup, uimenu, uicontextmenu and uitoolbar, built as HTML in a
   figure window from the description the engine sends
   (uiobjects.serialize_ui): a menu bar, rows of tool icons, and controls
   over the canvas, each placed in its Units from the lower left of its
   container. Panels and tabs are painted on the canvas (axes may sit in
   them); their titles, borders and controls are HTML.

   What people do goes back as events (uievents.handle in the engine),
   which set what the program reads and queue its callbacks:
     control  click, toggle, radio, edit, slider, list, popup, tab, and a
              table's edit and select
     menu     a menu item chosen; menuopen when a menu with a Callback opens
     tool     a toolbar tool pressed
     key      a key in the figure or a control (with the program's names)
   The figure window (pylab-figure.js) adds the mouse, close and resize.

   To a screen reader a field, a slider or a list has the name of the text
   beside it or over it (FigureUI.tell), a knob is a slider that the arrow
   keys turn, a gauge and a lamp are pictures with a text, and what a text
   comes to just after a press is said.
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});
  const U = PL.util;
  const { el, setText } = U;

  const UNIT_PX = { pixels: [1, 1], points: [4 / 3, 4 / 3], inches: [96, 96], centimeters: [96 / 2.54, 96 / 2.54], characters: [5, 13] };
  const MONO = 'ui-monospace, "IBM Plex Mono", Menlo, Consolas, monospace';
  const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';

  function color(c, fallback = '') {
    if (!Array.isArray(c)) return fallback;
    return `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;
  }

  /* MATLAB's FixedWidth (and the usual monospaced names) is a monospaced face. */
  function family(name) {
    const n = String(name || '').toLowerCase();
    if (n === 'fixedwidth' || /courier|mono|consol|menlo/.test(n)) return MONO;
    return SANS;
  }

  function fontPx(c, boxH) {
    const s = c.fontSize || 8;
    switch (c.fontUnits) {
      case 'pixels': return s;
      case 'normalized': return s * (boxH || 20);
      case 'inches': return s * 96;
      case 'centimeters': return s * 96 / 2.54;
      default: return s * 4 / 3;
    }
  }

  /* '&File' is File (the letter after & is a menu's mnemonic); '&&' is &. */
  function label(s) { return String(s || '').replace(/&&|&/g, (m) => (m === '&&' ? '&' : '')); }

  function accelText(a) { return a ? `${U.modName}${a.toUpperCase()}` : ''; }

  /* A node's children made these, through a fragment: a list's items, a text's lines or a folder's
     files spread into replaceChildren run past the stack at some 125,000. */
  function setKids(node, kids) {
    const f = document.createDocumentFragment();
    for (const k of kids) f.append(k);
    node.replaceChildren(f);
  }

  const short = (v) => String(Number(Number(v).toPrecision(4)));
  // a number as the engine sends it: an infinite one comes as text
  const num = (v) => (v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : Number(v));

  /* A lamp's colour, by the nearest of these. */
  const COLOR_NAMES = { red: [1, 0, 0], green: [0, 1, 0], 'dark green': [0, 0.5, 0], blue: [0, 0, 1], yellow: [1, 1, 0], orange: [1, 0.55, 0], cyan: [0, 1, 1], magenta: [1, 0, 1], white: [1, 1, 1], grey: [0.6, 0.6, 0.6], 'dark grey': [0.3, 0.3, 0.3], black: [0, 0, 0] };
  function colorName(c) {
    if (!Array.isArray(c)) return 'green';
    const far = ([, k]) => (k[0] - c[0]) ** 2 + (k[1] - c[1]) ** 2 + (k[2] - c[2]) ** 2;
    return Object.entries(COLOR_NAMES).sort((a, b) => far(a) - far(b))[0][0];
  }

  /* The text that names a control for one who sees it: the nearest at its left on the same height, else the one just over
     it with no other control between them, among the texts of the same panel. (Numbers beside a slider are its ends, not
     its name.) texts, controls: { host, r }, the panel and the place of each; the answer is one of the texts, or null. */
  function besideOrOver(e, texts, controls) {
    const r = e.getBoundingClientRect(), host = e.parentNode;
    const between = (a) => controls.some((x) => x.host === host && x.r.top > a.top && x.r.bottom <= r.top + 6 && Math.min(x.r.right, r.right) > Math.max(x.r.left, r.left));
    let best = null, least = Infinity;
    for (const one of texts) {
      const { t, host: h, r: a } = one;
      if (h !== host || /^[-+\d.,\s%]*$/.test(t)) continue;
      const beside = a.right <= r.left + 6 && Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 0.4 * Math.min(a.height, r.height);
      const over = a.bottom <= r.top + 6 && Math.min(a.right, r.right) > Math.max(a.left, r.left);
      const far = beside ? r.left - a.right : over ? 12 + r.top - a.bottom : Infinity;
      if (far < least && far < (beside ? 250 : 60) && (beside || !between(a))) { least = far; best = one; }
    }
    return best;
  }

  const iconCache = new Map();
  /* A tool's or a button's picture: RGBA bytes as a data URL. */
  function iconURL(cd) {
    if (!cd || !cd.rgba) return null;
    const key = cd.rgba;
    if (iconCache.has(key)) return iconCache.get(key);
    const rgba = new Uint8Array(4 * cd.w * cd.h);
    rgba.set(U.bytesOf(cd.rgba).subarray(0, rgba.length));
    const url = `data:image/png;base64,${U.base64Of(U.png(cd.w, cd.h, rgba))}`;
    if (iconCache.size > 400) iconCache.clear();
    iconCache.set(key, url);
    return url;
  }

  /* A button's or a text's picture, or none. */
  function setIcon(img, cd) {
    const url = iconURL(cd);
    img.hidden = !url;
    if (url) { img.src = url; img.width = cd.w; img.height = cd.h; }
  }

  /* A control's face, weight and slant (each kind works out its size). */
  function setFont(s, c) {
    s.fontFamily = family(c.fontName);
    s.fontWeight = c.fontWeight === 'bold' ? '600' : '400';
    s.fontStyle = c.fontAngle === 'italic' ? 'italic' : 'normal';
  }

  /* A slider's, knob's or gauge's major ticks within its limits, each with its label: MajorTickLabels
     name the ticks in their order, those outside the limits too, and a tick past the last label has none. */
  function tickMarks(c, lo, hi) {
    const labels = c.majorTickLabels;
    const out = [];
    (c.majorTicks || []).forEach((t, i) => {
      if (t >= lo && t <= hi) out.push([t, labels ? labels[i] ?? '' : String(+t.toPrecision(6))]);
    });
    return out;
  }

  /* An SVG element with these attributes (and text). */
  function svgEl(tag, attrs, text) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [a, v] of Object.entries(attrs)) n.setAttribute(a, v);
    if (text != null) n.textContent = text;
    return n;
  }

  function place(elm, c) {
    const [x, y, w, h] = c.pos;
    const s = elm.style;
    if (c.units === 'normalized') {
      s.left = `${x * 100}%`; s.bottom = `${y * 100}%`; s.width = `${Math.max(0, w) * 100}%`; s.height = `${Math.max(0, h) * 100}%`;
    } else {
      const [sx, sy] = UNIT_PX[c.units] || [1, 1];
      s.left = `${x * sx}px`; s.bottom = `${y * sy}px`; s.width = `${Math.max(0, w * sx)}px`; s.height = `${Math.max(0, h * sy)}px`;
    }
  }

  function findMenu(list, id) {
    for (const m of list || []) {
      if (m.id === id) return m;
      const f = findMenu(m.items, id);
      if (f) return f;
    }
    return null;
  }

  /* ---- keys, as programs name them ------------------------------------------------------------- */
  const KEYS = {
    ArrowLeft: ['leftarrow', '\x1c'], ArrowRight: ['rightarrow', '\x1d'], ArrowUp: ['uparrow', '\x1e'], ArrowDown: ['downarrow', '\x1f'],
    Enter: ['return', '\r'], Escape: ['escape', '\x1b'], Backspace: ['backspace', '\b'], Delete: ['delete', '\x7f'], Tab: ['tab', '\t'],
    ' ': ['space', ' '], Shift: ['shift', ''], Control: ['control', ''], Alt: ['alt', ''], Meta: ['command', ''], CapsLock: ['capslock', ''],
    Home: ['home', ''], End: ['end', ''], PageUp: ['pageup', ''], PageDown: ['pagedown', ''], Insert: ['insert', ''],
  };
  const CODES = {
    Comma: 'comma', Period: 'period', Slash: 'slash', Semicolon: 'semicolon', Quote: 'quote', BracketLeft: 'leftbracket',
    BracketRight: 'rightbracket', Backslash: 'backslash', Minus: 'hyphen', Equal: 'equal', Backquote: 'backquote',
    NumpadAdd: 'add', NumpadSubtract: 'subtract', NumpadMultiply: 'multiply', NumpadDivide: 'divide', NumpadDecimal: 'decimal',
  };

  /* The keys held down, as Modifier names (for keys and clicks alike). */
  function modsOf(ev) {
    const mods = [];
    if (ev.shiftKey) mods.push('shift');
    if (ev.ctrlKey) mods.push('control');
    if (ev.altKey) mods.push('alt');
    if (ev.metaKey) mods.push('command');
    return mods;
  }

  /* A keyboard event as Key, Character and Modifier. */
  function keyInfo(ev) {
    const mods = modsOf(ev);
    let key;
    let ch;
    if (KEYS[ev.key]) [key, ch] = KEYS[ev.key];
    else if (/^F\d{1,2}$/.test(ev.key)) { key = ev.key.toLowerCase(); ch = ''; }
    else if (/^Numpad\d$/.test(ev.code)) { key = `numpad${ev.code.slice(6)}`; ch = ev.key.length === 1 ? ev.key : ''; }
    else if (CODES[ev.code]) { key = CODES[ev.code]; ch = ev.key.length === 1 ? ev.key : ''; }
    else if (ev.key.length === 1) {
      key = ev.key.toLowerCase();
      ch = ev.key;
      // Ctrl and a letter types a control character
      if (ev.ctrlKey && /^[a-z]$/i.test(ev.key)) ch = String.fromCharCode(ev.key.toLowerCase().charCodeAt(0) - 96);
    } else { key = ev.key.toLowerCase(); ch = ''; }
    return { key, character: ch, modifiers: mods };
  }

  /* ---- menus that drop down, and context menus ---------------------------------------------------- */
  /* One stack of open menus on the page: a menu bar's or a context menu,
     each level a popup; the owner is told what was picked and which menus
     with a Callback opened. */
  const menus = {
    stack: [],          // { el, of } from the first level down
    owner: null,

    open(items, x, y, owner, of, name) {
      this.close();
      this.owner = owner;
      this.from = document.activeElement;
      this.push(items, x, y, 0, of, name);
      document.addEventListener('pointerdown', this.away, true);
      document.addEventListener('keydown', this.key, true);
      this.stack[0]?.el.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
    },

    push(items, x, y, level, of, name) {
      this.trim(level);
      const m = el('div', { class: 'pl-menu pl-figpopup', role: 'menu', 'aria-label': name || 'Actions' });
      this.fill(m, items, level);
      document.body.append(m);
      const r = m.getBoundingClientRect();
      m.style.left = `${Math.max(4, Math.min(x, window.innerWidth - r.width - 4))}px`;
      m.style.top = `${Math.max(4, Math.min(y, window.innerHeight - r.height - 4))}px`;
      this.stack.push({ el: m, of, items });
      return m;
    },

    fill(m, items, level) {
      m.replaceChildren();
      for (const it of items || []) {
        if (!it.visible) continue;
        if (it.sep && m.childElementCount) m.append(el('hr'));
        const kids = (it.items || []).some((k) => k.visible);
        const b = el('button', { type: 'button', role: it.checked ? 'menuitemcheckbox' : 'menuitem', disabled: !it.enable, 'aria-haspopup': kids ? 'menu' : null, 'aria-checked': it.checked ? 'true' : null },
          el('span', { class: 'chk', 'aria-hidden': 'true' }, it.checked ? '✓' : ''), el('span', { class: 'lbl' }, label(it.label)),
          it.accel ? el('span', { class: 'kbd' }, accelText(it.accel)) : null, kids ? el('span', { class: 'sub', 'aria-hidden': 'true' }, '›') : null);
        b.dataset.id = String(it.id);
        b.addEventListener('pointerenter', () => { if (kids) this.sub(it, b, level, false); else this.trim(level + 1); });
        b.addEventListener('click', () => {
          if (kids) { this.sub(it, b, level, true); return; }
          const owner = this.owner;
          this.close();
          if (owner) owner.pick(it);
        });
        m.append(b);
      }
      if (!m.childElementCount) m.append(el('div', { class: 'pl-menu-label' }, '(empty)'));
    },

    sub(it, b, level, focus) {
      const next = this.stack[level + 1];
      if (next && next.of === it.id) { if (focus) next.el.querySelector('button:not(:disabled)')?.focus(); return; }
      if (it.cb && this.owner) this.owner.opened(it);
      const r = b.getBoundingClientRect();
      const m = this.push(it.items, r.right - 3, r.top - 5, level + 1, it.id, label(it.label));
      if (focus) m.querySelector('button:not(:disabled)')?.focus();
    },

    trim(level) {
      while (this.stack.length > level) this.stack.pop().el.remove();
    },

    // back: given up by the keys, which are then where they were
    close(back) {
      const owner = this.owner, from = (owner && owner.bar && owner.fig.menubar.querySelector('.is-open')) || this.from;
      this.trim(0);
      this.owner = null;
      document.removeEventListener('pointerdown', this.away, true);
      document.removeEventListener('keydown', this.key, true);
      if (owner && owner.closed) owner.closed();
      if (back && from && from.isConnected && from !== document.body) from.focus({ preventScroll: true, focusVisible: true });
      this.from = null;
    },

    /* The owner's menus changed while open (a Callback set Checked, say): the
       open levels show the new items. */
    refresh(find) {
      for (const s of this.stack) {
        const items = find(s.of);
        if (items) { s.items = items; this.fill(s.el, items, this.stack.indexOf(s)); }
      }
    },

    away: (ev) => {
      if (!menus.stack.some((s) => s.el.contains(ev.target)) && !(menus.owner && menus.owner.holds && menus.owner.holds(ev.target))) menus.close();
    },

    key: (ev) => {
      const st = menus.stack;
      if (!st.length) return;
      const level = Math.max(0, st.findIndex((s) => s.el.contains(document.activeElement)));
      const items = [...st[level].el.querySelectorAll('button:not(:disabled)')];
      const i = items.indexOf(document.activeElement);
      const stop = () => { ev.preventDefault(); ev.stopPropagation(); };
      if (ev.key === 'Escape' && level > 0) {
        stop();
        const of = st[level].of;
        menus.trim(level);
        st[level - 1].el.querySelector(`button[data-id="${of}"]`)?.focus();
      } else if (ev.key === 'Escape') { stop(); menus.close(true); }
      else if (ev.key === 'ArrowDown') { stop(); (items[i + 1] || items[0])?.focus(); }
      else if (ev.key === 'ArrowUp') { stop(); (items[i - 1] || items[items.length - 1])?.focus(); }
      else if (ev.key === 'ArrowRight') {
        stop();
        if (document.activeElement?.getAttribute('aria-haspopup')) document.activeElement.click();
        else if (menus.owner && menus.owner.step) menus.owner.step(1);
      } else if (ev.key === 'ArrowLeft') {
        stop();
        if (level > 0) { const of = st[level].of; menus.trim(level); st[level - 1].el.querySelector(`button[data-id="${of}"]`)?.focus(); }
        else if (menus.owner && menus.owner.step) menus.owner.step(-1);
      } else if (ev.key === 'Home' || ev.key === 'End') { stop(); items[ev.key === 'Home' ? 0 : items.length - 1]?.focus(); }
      else if (ev.key === 'Tab') { stop(); menus.close(true); }
    },
  };

  /* ---- a figure window's user interface ----------------------------------------------------------- */
  class FigureUI {
    constructor(win) {
      this.win = win;
      this.menubar = el('div', { class: 'pl-figmenubar', role: 'menubar', 'aria-label': 'The program’s menus', hidden: true });
      // (one stop for Tab; Left and Right go along it, Down opens)
      this.menubar.addEventListener('keydown', (ev) => {
        const all = [...this.menubar.querySelectorAll('button:not(:disabled)')], i = all.indexOf(ev.target), n = all.length;
        if (i < 0 || menus.stack.length) return;
        const to = { ArrowRight: all[(i + 1) % n], ArrowLeft: all[(i + n - 1) % n], Home: all[0], End: all[n - 1] }[ev.key];
        if (to) { ev.preventDefault(); ev.stopPropagation(); for (const b of all) b.tabIndex = b === to ? 0 : -1; to.focus({ focusVisible: true }); }
        else if (ev.key === 'ArrowDown') { ev.preventDefault(); ev.stopPropagation(); ev.target.click(); }
      });
      this.toolbars = el('div', { class: 'pl-uitoolbars', hidden: true });
      this.layer = el('div', { class: 'pl-uilayer' });
      this.ctl = new Map();          // control id -> { el, kind, c, body?, tabs? }
      this.topOpen = null;
      this._mbKey = '';
      this._tbKey = '';
      this.used = -1e9;              // when a control or a menu was last used
    }

    ui(ev) { if (ev.type !== 'key') this.used = performance.now(); this.win.mgr.ui(ev); }

    /* For a screen reader: a control without a text of its own takes the name of the text beside it, or over it, as it
       does for one who sees them; a dialog is described by its other texts, whose ids are the answer. */
    tell() {
      const texts = [], fields = [], controls = [];
      for (const rec of this.ctl.values()) {
        const c = rec.c, kind = c.type === 'uicontrol' ? c.style : c.type === 'uicomp' ? c.kind : c.type;
        if (!rec.el.isConnected || !c.visible) continue;
        const at = { host: rec.el.parentNode, r: rec.el.getBoundingClientRect() };
        if (kind === 'text' || kind === 'label') { const t = rec.text.textContent.replace(/\s+/g, ' ').trim(); if (t) texts.push({ t, rec, ...at }); continue; }
        controls.push(at);
        if (rec.field) fields.push(rec);
      }
      for (const rec of fields) {
        const by = besideOrOver(rec.el, texts, controls), name = by ? by.t.replace(/\s*:$/, '') : '', tip = rec.c.tip || '';
        if (by) by.names = true;
        rec.name = name || tip;
        if (rec.says) rec.says(); else if (rec.name) rec.field.setAttribute('aria-label', rec.name); else rec.field.removeAttribute('aria-label');
        if (name && tip && tip !== name) rec.field.setAttribute('aria-description', tip); else rec.field.removeAttribute('aria-description');
      }
      if (!this.fig.dialog) return '';
      return texts.filter((x) => !x.names).map((x) => { x.rec.el.id = `pl-ui-${x.rec.c.id}`; return x.rec.el.id; }).join(' ');
    }

    // a text that a program changes just after something was used is its answer
    answer(text) { if (text && text.trim() && performance.now() - this.used < 2000 && this.win.el.contains(document.activeElement)) U.say(text); }

    update(fig) {
      this.fig = fig;
      this.buildMenubar(fig);
      this.buildToolbars(fig);
      this.seen = new Set();
      this.syncList(fig.controls || [], this.layer);
      for (const [id, rec] of [...this.ctl]) if (!this.seen.has(id)) { rec.el.remove(); this.ctl.delete(id); }
      if (menus.owner && menus.owner.fig === this) {
        menus.refresh((id) => {
          const m = findMenu(fig.menus, id) || (fig.cmenus || []).find((x) => x.id === id);
          return m ? m.items : null;
        });
      }
      if (fig.dialog && !this.focusedOnce) {
        // a dialog's first button takes the keys (Enter is OK)
        this.focusedOnce = true;
        requestAnimationFrame(() => this.layer.querySelector('button.pl-uibtn:not(:disabled)')?.focus({ preventScroll: true }));
      }
    }

    /* ---- the menu bar ---- */
    buildMenubar(fig) {
      const vis = (fig.menus || []).filter((m) => m.visible);
      this.menubar.hidden = !vis.length;
      const key = JSON.stringify(vis.map((m) => [m.id, m.label, m.enable]));
      if (key === this._mbKey) return;
      this._mbKey = key;
      this.menubar.replaceChildren(...vis.map((m) => {
        const b = el('button', { type: 'button', class: 'pl-figmenu-top', role: 'menuitem', disabled: !m.enable, 'aria-haspopup': 'menu', tabindex: m === vis.find((x) => x.enable) ? '0' : '-1' }, label(m.label));
        b.dataset.id = String(m.id);
        b.addEventListener('click', () => this.openTop(m.id));
        b.addEventListener('pointerenter', () => { if (menus.owner && menus.owner.fig === this && menus.owner.bar && this.topOpen !== m.id) this.openTop(m.id); });
        return b;
      }));
    }

    menuOwner(bar) {
      return {
        fig: this,
        bar,
        pick: (it) => { this.win.takeKeys(); this.ui({ type: 'menu', id: it.id }); },
        opened: (it) => this.ui({ type: 'menuopen', id: it.id }),
        closed: () => { this.topOpen = null; for (const b of this.menubar.children) b.classList.remove('is-open'); },
        holds: (t) => bar && this.menubar.contains(t),
        step: bar ? (d) => {
          const tops = [...this.menubar.querySelectorAll('button:not(:disabled)')];
          const i = tops.findIndex((b) => Number(b.dataset.id) === this.topOpen);
          const n = tops[(i + d + tops.length) % tops.length];
          if (n) this.openTop(Number(n.dataset.id));
        } : null,
      };
    }

    openTop(id) {
      const m = findMenu(this.fig.menus, id);
      const b = this.menubar.querySelector(`button[data-id="${id}"]`);
      if (!m || !b) return;
      if (this.topOpen === id && menus.owner && menus.owner.fig === this) { menus.close(); return; }
      const kids = (m.items || []).some((k) => k.visible);
      if (!kids) { menus.close(); this.ui({ type: 'menu', id }); return; }
      if (m.cb) this.ui({ type: 'menuopen', id });
      const r = b.getBoundingClientRect();
      menus.open(m.items, r.left, r.bottom + 1, this.menuOwner(true), id, label(m.label));
      this.topOpen = id;
      for (const x of this.menubar.children) x.classList.toggle('is-open', x === b);
    }

    showCmenu(id, x, y) {
      const cm = (this.fig.cmenus || []).find((m) => m.id === id);
      if (!cm) return false;
      if (cm.cb) this.ui({ type: 'menuopen', id });
      menus.open(cm.items, x, y, this.menuOwner(false), id);
      return true;
    }

    /* Ctrl (⌘ on a Mac) and a menu's Accelerator chooses it. */
    accelerator(ev) {
      if (!U.mod(ev) || ev.altKey || ev.key.length !== 1) return false;
      const want = ev.key.toLowerCase();
      const find = (list, ok) => {
        for (const m of list || []) {
          if (!m.visible) continue;
          const on = ok && m.enable;
          if (m.accel && m.accel.toLowerCase() === want && !(m.items || []).some((k) => k.visible)) return on ? m : null;
          const f = find(m.items, on);
          if (f) return f;
        }
        return null;
      };
      const m = find(this.fig.menus, true);
      if (!m) return false;
      ev.preventDefault();
      ev.stopPropagation();
      this.ui({ type: 'menu', id: m.id });
      return true;
    }

    /* ---- toolbars ---- */
    buildToolbars(fig) {
      const bars = (fig.toolbars || []).filter((t) => t.visible && t.tools.some((x) => x.visible));
      this.toolbars.hidden = !bars.length;
      const key = JSON.stringify(bars);
      if (key === this._tbKey) return;
      this._tbKey = key;
      this.toolbars.replaceChildren(...bars.map((tb) => {
        const row = el('div', { class: 'pl-uitoolbar', role: 'toolbar', 'aria-label': 'Program tools' });
        for (const t of tb.tools) {
          if (!t.visible) continue;
          if (t.sep && row.childElementCount) row.append(el('span', { class: 'sep', 'aria-hidden': 'true' }));
          const url = iconURL(t.cdata);
          const b = el('button', { type: 'button', class: 'pl-uitool', title: t.tip || null, 'aria-label': t.tip || t.tag || 'Tool', disabled: !t.enable,
            'aria-pressed': t.kind === 'toggle' ? String(!!t.state) : null },
          url ? el('img', { src: url, alt: '', width: t.cdata.w, height: t.cdata.h, draggable: 'false' }) : el('span', { class: 'noicon' }));
          b.addEventListener('click', () => {
            if (t.kind === 'toggle') {
              const on = b.getAttribute('aria-pressed') !== 'true';
              b.setAttribute('aria-pressed', String(on));
              this.ui({ type: 'tool', id: t.id, on });
            } else this.ui({ type: 'tool', id: t.id });
          });
          row.append(b);
        }
        return row;
      }));
    }

    /* ---- controls ---- */
    syncList(list, host) {
      let prev = null;
      for (const c of list) {
        const kind = c.type === 'uicontrol' ? `uicontrol:${c.style}:${c.style === 'edit' && c.max - c.min > 1 ? 'multi' : ''}:${c.style === 'listbox' && c.max - c.min > 1 ? 'multi' : ''}`
          : c.type === 'uicomp' ? `uicomp:${c.kind}:${c.style || ''}:${c.multiselect ? 'm' : ''}:${c.kind === 'dropdown' && c.editable ? 'e' : ''}:${c.orientation || ''}` : c.type;
        let rec = this.ctl.get(c.id);
        if (!rec || rec.kind !== kind) {
          if (rec) rec.el.remove();
          rec = this.make(c, kind);
          this.ctl.set(c.id, rec);
        }
        this.seen.add(c.id);
        this.apply(rec, c);
        const want = prev ? prev.nextSibling : host.firstChild;
        if (rec.el.parentNode !== host || rec.el !== want) host.insertBefore(rec.el, want);
        prev = rec.el;
        if (rec.body) this.syncList(c.children || [], rec.body);
        if (c.type === 'uitabgroup') for (const t of c.tabs) this.syncList(t.children || [], rec.tabBody(t.id));
      }
    }

    make(c, kind) {
      if (c.type === 'uicomp') return this.makeComp(c, kind);
      if (c.type === 'uigridlayout') {
        const g = { kind, c, body: el('div', { class: 'pl-uibody' }) };
        g.el = el('div', { class: 'pl-uictl pl-uagrid' }, g.body);
        g.el.dataset.id = String(c.id);
        return g;
      }
      const rec = { kind, c };
      const send = (ev) => this.ui(Object.assign({ type: 'control', id: rec.c.id }, ev));
      const ctx = (e) => {
        const cc = rec.c;
        if (cc.bdf) send({ action: 'down', button: 3 });
        if (cc.cmenu && this.showCmenu(cc.cmenu, e.clientX, e.clientY)) e.preventDefault();
        else if (cc.bdf) e.preventDefault();
      };
      let e;
      switch (c.type === 'uicontrol' ? c.style : c.type) {
        case 'pushbutton':
        case 'togglebutton':
          e = el('button', { type: 'button', class: 'pl-uictl pl-uibtn' });
          rec.img = el('img', { alt: '', draggable: 'false', hidden: true });
          rec.text = el('span');
          e.append(rec.img, rec.text);
          e.addEventListener('click', () => {
            if (rec.c.style === 'togglebutton') {
              const on = e.getAttribute('aria-pressed') !== 'true';
              e.setAttribute('aria-pressed', String(on));
              send({ action: 'toggle', on });
            } else send({ action: 'click' });
          });
          break;
        case 'checkbox':
        case 'radiobutton': {
          rec.input = el('input', { type: c.style === 'checkbox' ? 'checkbox' : 'radio' });
          rec.text = el('span');
          e = el('label', { class: `pl-uictl pl-ui${c.style === 'checkbox' ? 'check' : 'radio'}` }, rec.input, rec.text);
          rec.input.addEventListener('click', (ev) => {
            if (rec.c.style === 'radiobutton') {
              const grouped = this.ctl.get(rec.c.id)?.el.parentNode?.closest?.('.pl-uigroup');
              if (grouped) {
                for (const r of grouped.querySelectorAll(':scope > .pl-uibody > .pl-uiradio > input')) r.checked = r === rec.input;
                ev.target.checked = true;
              }
              send({ action: 'radio' });
            } else send({ action: 'toggle', on: rec.input.checked });
          });
          break;
        }
        case 'edit': {
          const multi = c.max - c.min > 1;
          rec.input = multi ? el('textarea', { spellcheck: 'false' }) : el('input', { type: 'text', spellcheck: 'false', autocomplete: 'off' });
          e = el('div', { class: 'pl-uictl pl-uiedit' }, rec.input);
          const commit = () => {
            const v = rec.input.value;
            if (v === rec.start) return;
            rec.start = v;
            send({ action: 'edit', string: multi ? v.split('\n') : v });
          };
          rec.input.addEventListener('focus', () => { rec.start = rec.input.value; });
          rec.input.addEventListener('blur', commit);
          rec.input.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter' && (!multi || U.mod(ev))) { ev.preventDefault(); commit(); }
          });
          break;
        }
        case 'text':
          e = el('div', { class: 'pl-uictl pl-uitext' });
          rec.img = el('img', { alt: '', draggable: 'false', hidden: true });
          rec.text = el('div', { class: 'lines' });
          e.append(rec.img, rec.text);
          break;
        case 'frame':
          e = el('div', { class: 'pl-uictl pl-uiframe' });
          break;
        case 'slider':
          rec.input = el('input', { type: 'range' });
          e = el('div', { class: 'pl-uictl pl-uislider' }, rec.input);
          rec.input.addEventListener('pointerdown', () => { rec.dragging = true; });
          rec.input.addEventListener('pointerup', () => { rec.dragging = false; });
          rec.input.addEventListener('change', () => { rec.dragging = false; send({ action: 'slider', value: Number(rec.input.value) }); });
          break;
        case 'listbox':
        case 'popupmenu': {
          const list = c.style === 'listbox';
          rec.input = el('select', { multiple: list && c.max - c.min > 1 });
          e = el('div', { class: `pl-uictl ${list ? 'pl-uilist' : 'pl-uipopup'}` }, rec.input);
          const chosen = () => [...rec.input.options].filter((o) => o.selected).map((o) => Number(o.value) + 1);
          rec.input.addEventListener('change', () => send({ action: list ? 'list' : 'popup', value: chosen() }));
          if (list) rec.input.addEventListener('dblclick', () => send({ action: 'list', value: chosen(), open: true }));
          break;
        }
        case 'uipanel':
        case 'uibuttongroup':
          rec.title = el('span', { class: 'title' });
          rec.body = el('div', { class: 'pl-uibody' });
          e = el('div', { class: `pl-uictl pl-uipanel${c.type === 'uibuttongroup' ? ' pl-uigroup' : ''}`, role: 'group' }, rec.title, rec.body);
          break;
        case 'uitabgroup': {
          rec.strip = el('div', { class: 'strip', role: 'tablist' });
          U.tabKeys(rec.strip, { along: (tab) => tab.click() });
          rec.bodies = el('div', { class: 'bodies' });
          rec.tabs = new Map();
          rec.tabBody = (id) => {
            let t = rec.tabs.get(id);
            if (!t) {
              t = { body: el('div', { class: 'pl-uibody pl-uitabbody', role: 'tabpanel', id: `pl-uitab-${id}`, 'aria-labelledby': `pl-uitab-${id}-t` }) };
              rec.tabs.set(id, t);
              rec.bodies.append(t.body);
            }
            return t.body;
          };
          e = el('div', { class: 'pl-uictl pl-uitabs' }, rec.strip, rec.bodies);
          break;
        }
        case 'uitable':
          e = rec.field = el('div', { class: 'pl-uictl pl-uitable', tabindex: '-1' });
          rec.says = () => { const t = e.querySelector('table'); if (t) t.setAttribute('aria-label', rec.name || 'Table'); };
          e.addEventListener('scroll', () => this.rowNames(rec), { passive: true });
          new ResizeObserver(() => this.rowNames(rec)).observe(e);
          break;
        default:
          e = el('div', { class: 'pl-uictl' });
      }
      if (['edit', 'slider', 'listbox', 'popupmenu'].includes(c.style)) rec.field = rec.input;
      e.dataset.id = String(c.id);
      e.addEventListener('contextmenu', ctx);
      rec.el = e;
      return rec;
    }

    apply(rec, c) {
      if (c.type === 'uicomp' || c.type === 'uigridlayout') {
        rec.c = c;
        place(rec.el, c);
        rec.el.hidden = !c.visible;
        // a grid's colour is painted on the canvas (prepare), under the axes it may hold
        if (c.type !== 'uigridlayout') this.applyComp(rec, c);
        return;
      }
      rec.c = c;
      const e = rec.el;
      place(e, c);
      e.hidden = !c.visible;
      e.title = c.tip || '';
      const style = c.type === 'uicontrol' ? c.style : c.type;
      if (c.type === 'uicontrol') {
        const box = c.units === 'normalized' ? null : c.pos[3] * (UNIT_PX[c.units] || [1, 1])[1];
        const s = e.style;
        s.fontSize = `${fontPx(c, box || e.getBoundingClientRect().height)}px`;
        setFont(s, c);
        s.color = color(c.fg, '#000');
        s.backgroundColor = ['slider', 'checkbox', 'radiobutton', 'text', 'frame', 'listbox', 'popupmenu', 'edit'].includes(style) ? color(c.bg, '') : '';
        if (style === 'pushbutton' || style === 'togglebutton') s.setProperty('--ui-bg', color(c.bg, '#f0f0f0'));
        e.style.textAlign = c.halign === 'left' ? 'left' : c.halign === 'right' ? 'right' : 'center';
        e.classList.toggle('is-off', c.enable === 'off');
        e.classList.toggle('is-inactive', c.enable === 'inactive');
      }
      const lines = c.string || [];
      switch (style) {
        case 'pushbutton':
        case 'togglebutton': {
          e.disabled = c.enable !== 'on';
          setText(rec.text, lines[0]);
          setIcon(rec.img, c.cdata);
          if (style === 'togglebutton') e.setAttribute('aria-pressed', String((c.value || [])[0] === c.max));
          break;
        }
        case 'checkbox':
        case 'radiobutton':
          setText(rec.text, lines[0]);
          rec.input.checked = (c.value || [])[0] === c.max;
          rec.input.disabled = c.enable !== 'on';
          break;
        case 'edit': {
          const v = c.max - c.min > 1 ? lines.join('\n') : (lines[0] ?? '');
          // what the program set shows; what someone is typing stays
          if (document.activeElement !== rec.input || v !== rec.server) rec.input.value = v;
          rec.server = v;
          rec.input.disabled = c.enable === 'off';
          rec.input.readOnly = c.enable === 'inactive';
          rec.input.style.textAlign = e.style.textAlign;
          break;
        }
        case 'text': {
          const key = lines.join('\n');
          if (key !== rec.textKey) {
            if (rec.textKey !== undefined && c.visible) this.answer(lines.join(' '));
            rec.textKey = key;
            setKids(rec.text, lines.map((l) => el('div', null, l || ' ')));
          }
          setIcon(rec.img, c.cdata);
          break;
        }
        case 'slider': {
          const i = rec.input;
          const span = c.max - c.min;
          i.min = String(c.min);
          i.max = String(c.max);
          i.step = span > 0 ? String((c.step && c.step[0] ? c.step[0] : 0.01) * span) : 'any';
          if (!rec.dragging) i.value = String((c.value || [])[0] ?? c.min);
          i.disabled = c.enable !== 'on';
          const [, , w, h] = c.pos;
          e.classList.toggle('is-vertical', h > w);
          break;
        }
        case 'listbox':
        case 'popupmenu': {
          const sel = rec.input;
          const key = JSON.stringify(lines);
          if (key !== rec.optKey) {
            rec.optKey = key;
            setKids(sel, lines.map((l, i) => el('option', { value: String(i) }, l)));
          }
          if (style === 'listbox') sel.size = Math.max(2, lines.length);
          const want = new Set((c.value || []).map((v) => Number(v) - 1));
          [...sel.options].forEach((o, i) => { o.selected = want.has(i); });
          if (style === 'popupmenu' && !want.size && sel.options.length) sel.selectedIndex = -1;
          sel.disabled = c.enable !== 'on';
          break;
        }
        case 'uipanel':
        case 'uibuttongroup': {
          setText(rec.title, c.title || '');
          rec.title.hidden = !c.title;
          if (c.title) e.setAttribute('aria-label', c.title); else e.removeAttribute('aria-label');
          e.setAttribute('role', style === 'uibuttongroup' ? 'radiogroup' : 'group');
          rec.title.style.color = color(c.fg, '#000');
          rec.title.style.background = color(c.bg, '#f0f0f0');      // the title cuts the border line
          e.style.fontSize = `${fontPx(c)}px`;
          e.style.fontFamily = family(c.fontName);
          rec.title.style.fontWeight = c.fontWeight === 'bold' ? '600' : '400';
          e.dataset.border = c.border;
          e.dataset.titlePos = c.titlePos || 'lefttop';
          e.classList.toggle('has-title', !!c.title);
          break;
        }
        case 'uitabgroup': {
          const key = JSON.stringify(c.tabs.map((t) => [t.id, t.title, t.tip]));
          if (key !== rec.stripKey) {
            rec.stripKey = key;
            rec.strip.replaceChildren(...c.tabs.map((t) => {
              const b = el('button', { type: 'button', role: 'tab', id: `pl-uitab-${t.id}-t`, 'aria-controls': `pl-uitab-${t.id}`, title: t.tip || null }, t.title);
              b.dataset.tab = String(t.id);
              b.addEventListener('click', () => {
                if (rec.selected === t.id) return;
                this.showTab(rec, t.id);
                this.ui({ type: 'control', id: rec.c.id, action: 'tab', tab: t.id });
              });
              return b;
            }));
          }
          for (const [id, t] of [...rec.tabs]) if (!c.tabs.some((x) => x.id === id)) { t.body.remove(); rec.tabs.delete(id); }
          for (const t of c.tabs) rec.tabBody(t.id);
          this.showTab(rec, c.selected);
          e.classList.toggle('is-bottom', c.location === 'bottom');
          break;
        }
        case 'uitable':
          this.table(rec, c);
          break;
        default:
          break;
      }
    }

    /* ---- the components of apps (uiapp.py) ----------------------------------------- */
    makeComp(c, kind) {
      const rec = { kind, c };
      const send = (ev) => this.ui(Object.assign({ type: 'control', id: rec.c.id }, ev));
      const changing = (v) => { if (rec.c.cb && rec.c.cb.ValueChangingFcn) send({ action: 'changing', value: v }); };
      const k = c.kind;
      let e;
      const box = (cls, ...kids) => el('div', { class: `pl-uictl pl-ua pl-ua-${cls}` }, ...kids);
      switch (k) {
        case 'button':
        case 'statebutton':
        case 'togglebutton':
          rec.img = el('img', { alt: '', draggable: 'false', hidden: true });
          rec.text = el('span');
          e = el('button', { type: 'button', class: 'pl-uictl pl-ua pl-ua-button' }, rec.img, rec.text);
          e.addEventListener('click', () => {
            if (rec.c.kind === 'button') send({ action: 'push' });
            else if (rec.c.kind === 'togglebutton') { if (!rec.c.value) send({ action: 'value', value: true }); }
            else send({ action: 'value', value: !rec.c.value });
          });
          break;
        case 'label':
          rec.text = el('div', { class: 'txt' });
          e = box('label', rec.text);
          break;
        case 'hyperlink':
          rec.text = el('a', { href: '#', class: 'txt' });
          e = box('link', rec.text);
          rec.text.addEventListener('click', (ev) => {
            ev.preventDefault();
            if (rec.c.url) window.open(rec.c.url, '_blank', 'noopener');
            send({ action: 'link' });
          });
          break;
        case 'editfield':
        case 'numericeditfield':
        case 'textarea': {
          const area = k === 'textarea';
          rec.input = area ? el('textarea', { spellcheck: 'false' }) : el('input', { type: 'text', spellcheck: 'false', autocomplete: 'off' });
          e = box(area ? 'area' : 'edit', rec.input);
          const commit = () => {
            const v = rec.input.value;
            if (v === rec.start) return;
            rec.start = v;
            if (k === 'numericeditfield') {
              const x = Number(v.trim());
              if (v.trim() === '' || !Number.isFinite(x)) { rec.input.value = rec.c.display ?? ''; return; }
              send({ action: 'value', value: x });
            } else send({ action: 'value', value: v });
          };
          rec.input.addEventListener('focus', () => { rec.start = rec.input.value; if (k === 'numericeditfield') rec.input.select(); });
          rec.input.addEventListener('blur', commit);
          rec.input.addEventListener('input', () => { if (k !== 'numericeditfield') changing(rec.input.value); });
          rec.input.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter' && (!area || U.mod(ev))) { ev.preventDefault(); commit(); }
          });
          break;
        }
        case 'spinner': {
          rec.input = el('input', { type: 'text', spellcheck: 'false', autocomplete: 'off' });
          const up = el('button', { type: 'button', tabindex: '-1', 'aria-label': 'Up' }, '▴');
          const down = el('button', { type: 'button', tabindex: '-1', 'aria-label': 'Down' }, '▾');
          e = box('spin', rec.input, el('span', { class: 'arrows' }, up, down));
          const clamp = (x) => { const [lo, hi] = (rec.c.limits || ['-Inf', 'Inf']).map(num); return Math.min(Math.max(x, lo), hi); };
          const step = (d) => send({ action: 'value', value: clamp((rec.c.value ?? 0) + d * (rec.c.step || 1)) });
          up.addEventListener('click', () => step(1));
          down.addEventListener('click', () => step(-1));
          const commit = () => {
            const x = Number(rec.input.value.trim());
            if (!Number.isFinite(x) || rec.input.value.trim() === '') { rec.input.value = rec.c.display ?? ''; return; }
            if (x !== rec.c.value) send({ action: 'value', value: clamp(x) });
          };
          rec.input.addEventListener('blur', commit);
          rec.input.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') { ev.preventDefault(); commit(); }
            else if (ev.key === 'ArrowUp') { ev.preventDefault(); step(1); }
            else if (ev.key === 'ArrowDown') { ev.preventDefault(); step(-1); }
          });
          break;
        }
        case 'dropdown': {
          if (c.editable) {
            rec.input = el('input', { type: 'text', spellcheck: 'false', autocomplete: 'off' });
            rec.list = el('datalist', { id: `pl-ua-dl-${c.id}` });
            rec.input.setAttribute('list', rec.list.id);
            e = box('drop', rec.input, rec.list);
            const commit = () => {
              const v = rec.input.value;
              const i = (rec.c.items || []).indexOf(v);
              send({ action: 'value', value: i >= 0 ? i : v });
            };
            rec.input.addEventListener('change', commit);
          } else {
            rec.input = el('select');
            e = box('drop', rec.input);
            rec.input.addEventListener('change', () => send({ action: 'value', value: Number(rec.input.value) }));
          }
          break;
        }
        case 'listbox': {
          rec.input = el('select', { multiple: true });
          e = box('list', rec.input);
          rec.input.addEventListener('change', () => {
            const sel = [...rec.input.options].filter((o) => o.selected).map((o) => Number(o.value));
            send({ action: 'value', value: rec.c.multiselect ? sel : sel.slice(-1) });
          });
          break;
        }
        case 'checkbox':
        case 'radiobutton':
          rec.input = el('input', { type: k === 'checkbox' ? 'checkbox' : 'radio' });
          rec.text = el('span');
          e = el('label', { class: `pl-uictl pl-ua pl-ua-check` }, rec.input, rec.text);
          rec.input.addEventListener('change', () => {
            if (k === 'radiobutton') { if (rec.input.checked) send({ action: 'value', value: true }); }
            else send({ action: 'value', value: rec.input.checked });
          });
          break;
        case 'switch': {
          rec.track = rec.field = el('button', { type: 'button', class: 'track', role: 'switch' }, el('span', { class: 'thumb' }));
          // (its two words are beside it; which one it stands at)
          rec.says = () => rec.track.setAttribute('aria-label', [rec.name, (rec.c.items || ['Off', 'On'])[(rec.c.selected || [0])[0] || 0]].filter(Boolean).join(': '));
          rec.off = el('span', { class: 'lab off' });
          rec.on = el('span', { class: 'lab on' });
          e = box('switch', rec.off, rec.track, rec.on);
          rec.track.addEventListener('click', () => send({ action: 'value', value: (rec.c.selected || [0])[0] === 1 ? 0 : 1 }));
          break;
        }
        case 'slider': {
          rec.input = el('input', { type: 'range' });
          rec.ticks = el('div', { class: 'ticks', 'aria-hidden': 'true' });      // (the slider tells its value and its limits)
          e = box('slider', rec.input, rec.ticks);
          rec.input.addEventListener('input', () => changing(Number(rec.input.value)));
          rec.input.addEventListener('change', () => send({ action: 'value', value: Number(rec.input.value) }));
          break;
        }
        case 'knob':
        case 'discreteknob':
        case 'gauge': {
          rec.svg = rec.field = svgEl('svg', {});
          e = box(k === 'gauge' ? 'gauge' : 'knob', rec.svg);
          if (k === 'gauge') {
            rec.svg.setAttribute('role', 'img');
            rec.says = () => { const [lo, hi] = rec.c.limits || [0, 100]; rec.svg.setAttribute('aria-label', `${rec.name || 'Gauge'}: ${short(rec.c.value ?? lo)}, on a scale from ${short(lo)} to ${short(hi)}`); };
          } else {
            const set = (a) => { for (const [n, v] of Object.entries(a)) rec.svg.setAttribute(n, String(v)); };
            set({ role: 'slider', tabindex: 0 });
            rec.says = () => {
              const items = rec.c.items || [], [lo, hi] = k === 'discreteknob' ? [0, Math.max(0, items.length - 1)] : rec.c.limits || [0, 100];
              const v = k === 'discreteknob' ? (rec.c.selected || [0])[0] || 0 : rec.c.value ?? lo;
              set({ 'aria-label': rec.name || 'Knob', 'aria-valuemin': lo, 'aria-valuemax': hi, 'aria-valuenow': v, 'aria-valuetext': k === 'discreteknob' ? items[v] ?? '' : short(v), 'aria-disabled': rec.c.enable !== 'on' });
            };
            // the arrows turn it by a hundredth of its range, Page Up and Page Down by a tenth; one with places, a place at a time
            rec.svg.addEventListener('keydown', (ev) => {
              const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10, Home: -1e9, End: 1e9 }[ev.key];
              if (!by || rec.c.enable !== 'on' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
              ev.preventDefault();
              ev.stopPropagation();
              const n = (rec.c.items || []).length, [lo, hi] = k === 'discreteknob' ? [0, n - 1] : rec.c.limits || [0, 100];
              const was = rec.asked ?? (k === 'discreteknob' ? (rec.c.selected || [0])[0] || 0 : rec.c.value ?? lo);
              const v = Math.min(hi, Math.max(lo, k === 'discreteknob' ? was + Math.sign(by) * (Math.abs(by) > 10 ? n : 1) : was + by * (hi - lo) / 100));
              if (v === was) return;
              rec.asked = v;
              send({ action: 'value', value: v });
            });
            const valueAt = (ev) => {
              const r = rec.svg.getBoundingClientRect();
              const a = Math.atan2(r.top + r.height / 2 - ev.clientY, ev.clientX - (r.left + r.width / 2)) * 180 / Math.PI;
              // the dial runs clockwise from 225 degrees (the minimum) to -45 degrees (the maximum)
              let f = (225 - a) / 270;
              if (f < -0.1) f += 360 / 270;
              return Math.min(1, Math.max(0, f));
            };
            const pick = (ev, final) => {
              const f = valueAt(ev);
              if (rec.c.kind === 'discreteknob') {
                const n = (rec.c.items || []).length;
                const i = Math.round(f * (n - 1));
                if (final) send({ action: 'value', value: i });
                else { rec.dragF = n > 1 ? i / (n - 1) : 0; this.drawDial(rec, rec.c); }
              } else {
                const [lo, hi] = rec.c.limits || [0, 100];
                const v = lo + f * (hi - lo);
                rec.dragV = v;
                this.drawDial(rec, rec.c);
                if (final) send({ action: 'value', value: v }); else changing(v);
              }
            };
            rec.svg.addEventListener('pointerdown', (ev) => {
              if (rec.c.enable !== 'on') return;
              rec.svg.setPointerCapture(ev.pointerId);
              rec.dragging = true;
              pick(ev, false);
            });
            rec.svg.addEventListener('pointermove', (ev) => { if (rec.dragging) pick(ev, false); });
            rec.svg.addEventListener('pointerup', (ev) => { if (rec.dragging) { rec.dragging = false; pick(ev, true); rec.dragV = rec.dragF = undefined; } });
          }
          break;
        }
        case 'lamp':
          rec.dot = rec.field = el('span', { class: 'dot', role: 'img' });
          rec.says = () => rec.dot.setAttribute('aria-label', `${rec.name || 'Lamp'}: ${colorName(rec.c.color)}`);
          e = box('lamp', rec.dot);
          break;
        case 'image':
          rec.img = el('img', { alt: '', draggable: 'false' });
          e = box('image', rec.img);
          rec.img.addEventListener('click', () => send({ action: 'image' }));
          rec.img.addEventListener('keydown', (ev) => { if (rec.img.getAttribute('role') === 'button' && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ev.stopPropagation(); send({ action: 'image' }); } });
          break;
        default:
          e = box('unknown');
      }
      if (['editfield', 'numericeditfield', 'textarea', 'spinner', 'dropdown', 'listbox', 'slider'].includes(k)) rec.field = rec.input;
      if (k === 'spinner') rec.input.setAttribute('role', 'spinbutton');
      e.dataset.id = String(c.id);
      rec.el = e;
      return rec;
    }

    applyComp(rec, c) {
      const e = rec.el;
      const s = e.style;
      s.fontSize = `${c.fontSize || 12}px`;
      setFont(s, c);
      s.color = color(c.fg, '#000');
      s.setProperty('--ua-bg', Array.isArray(c.bg) ? color(c.bg, '') : 'transparent');
      e.classList.toggle('is-off', c.enable !== 'on');
      const ha = c.halign === 'right' ? 'flex-end' : c.halign === 'left' ? 'flex-start' : 'center';
      const va = c.valign === 'top' ? 'flex-start' : c.valign === 'bottom' ? 'flex-end' : 'center';
      switch (c.kind) {
        case 'button':
        case 'statebutton':
        case 'togglebutton':
          setText(rec.text, c.text);
          rec.img.hidden = !c.image;
          if (c.image) rec.img.src = c.image;
          e.disabled = c.enable !== 'on';
          if (c.kind !== 'button') e.setAttribute('aria-pressed', String(!!c.value));
          s.justifyContent = ha;
          e.classList.toggle('icon-right', c.iconAlignment === 'right');
          e.classList.toggle('icon-top', c.iconAlignment === 'top');
          break;
        case 'label':
        case 'hyperlink':
          if (rec.shown !== undefined && rec.shown !== c.text && c.kind === 'label' && c.visible) this.answer(String(c.text ?? ''));
          rec.shown = c.text;
          setText(rec.text, c.text);
          s.justifyContent = ha;
          s.alignItems = va;
          s.textAlign = c.halign || 'left';
          e.classList.toggle('wrap', !!c.wordWrap);
          break;
        case 'editfield':
        case 'numericeditfield':
        case 'textarea': {
          const v = c.kind === 'numericeditfield' ? (c.display ?? '') : (c.value ?? '');
          if (document.activeElement !== rec.input || v !== rec.server) rec.input.value = v;
          rec.server = v;
          rec.input.placeholder = c.placeholder || '';
          rec.input.disabled = c.enable !== 'on';
          rec.input.readOnly = c.editable === false;
          rec.input.style.textAlign = c.halign || (c.kind === 'numericeditfield' ? 'right' : 'left');
          break;
        }
        case 'spinner':
          if (document.activeElement !== rec.input || c.value !== rec.server) rec.input.value = c.display ?? '';
          rec.server = c.value;
          rec.input.setAttribute('aria-valuenow', String(c.value ?? 0));
          rec.input.setAttribute('aria-valuetext', String(c.display ?? ''));
          rec.input.disabled = c.enable !== 'on';
          rec.input.style.textAlign = c.halign || 'right';
          break;
        case 'dropdown': {
          const items = c.items || [];
          const key = JSON.stringify(items);
          if (c.editable) {
            if (key !== rec.optKey) { rec.optKey = key; setKids(rec.list, items.map((x) => el('option', { value: x }))); }
            const v = (c.selected || []).length ? items[c.selected[0]] : (c.typed ?? '');
            if (document.activeElement !== rec.input) rec.input.value = v;
          } else {
            if (key !== rec.optKey) { rec.optKey = key; setKids(rec.input, items.map((x, i) => el('option', { value: String(i) }, x))); }
            rec.input.selectedIndex = (c.selected || []).length ? c.selected[0] : -1;
          }
          rec.input.disabled = c.enable !== 'on';
          break;
        }
        case 'listbox': {
          const items = c.items || [];
          const key = JSON.stringify(items);
          if (key !== rec.optKey) { rec.optKey = key; setKids(rec.input, items.map((x, i) => el('option', { value: String(i) }, x))); }
          const want = new Set(c.selected || []);
          [...rec.input.options].forEach((o, i) => { o.selected = want.has(i); });
          rec.input.disabled = c.enable !== 'on';
          break;
        }
        case 'checkbox':
        case 'radiobutton':
          setText(rec.text, c.text);
          rec.input.checked = !!c.value;
          rec.input.disabled = c.enable !== 'on';
          break;
        case 'switch': {
          const items = c.items || ['Off', 'On'];
          setText(rec.off, items[0]);
          setText(rec.on, items[1]);
          const on = (c.selected || [0])[0] === 1;
          rec.track.setAttribute('aria-checked', String(on));
          rec.says();
          rec.track.disabled = c.enable !== 'on';
          e.classList.toggle('is-vertical', c.orientation === 'vertical');
          e.dataset.style = c.style || 'slider';
          break;
        }
        case 'slider': {
          const [lo, hi] = c.limits || [0, 100];
          const i = rec.input;
          i.min = String(lo);
          i.max = String(hi);
          i.step = c.step > 0 ? String(c.step) : 'any';
          if (document.activeElement !== i || !rec.dragging) i.value = String(c.value ?? lo);
          i.disabled = c.enable !== 'on';
          const vertical = c.orientation === 'vertical';
          e.classList.toggle('is-vertical', vertical);
          const marks = tickMarks(c, lo, hi);
          const key = JSON.stringify([marks, lo, hi]);
          if (key !== rec.tickKey) {
            rec.tickKey = key;
            setKids(rec.ticks, marks.map(([t, label]) => {
              const m = el('span', { class: 'tick' }, el('i'), el('b', null, label));
              m.style.setProperty('--f', String((t - lo) / (hi - lo || 1)));
              return m;
            }));
          }
          break;
        }
        case 'knob':
        case 'discreteknob':
          rec.asked = undefined;
          rec.says();
          this.drawDial(rec, c);
          break;
        case 'gauge':
          rec.says();
          this.drawGauge(rec, c);
          break;
        case 'lamp': {
          // a circle the size of the box's shorter side, in its middle
          const col = color(c.color, '#0f0');
          const d = Math.max(4, Math.min(c.pos[2], c.pos[3]));
          rec.says();
          rec.dot.style.width = rec.dot.style.height = `${d}px`;
          rec.dot.style.background = `radial-gradient(circle at 35% 30%, color-mix(in srgb, ${col} 45%, white), ${col} 60%, color-mix(in srgb, ${col} 75%, black))`;
          break;
        }
        case 'image':
          if (c.image) rec.img.src = c.image; else rec.img.removeAttribute('src');
          rec.img.style.objectFit = { fit: 'contain', fill: 'fill', none: 'none', scaledown: 'scale-down', scaleup: 'contain', stretch: 'fill' }[c.scaleMethod] || 'contain';
          rec.img.style.cursor = c.cb && c.cb.ImageClickedFcn ? 'pointer' : '';
          rec.img.alt = c.alt || c.tip || '';
          if (c.cb && c.cb.ImageClickedFcn) { rec.img.setAttribute('role', 'button'); rec.img.tabIndex = 0; if (!rec.img.alt) rec.img.alt = 'Picture'; }
          else { rec.img.removeAttribute('role'); rec.img.removeAttribute('tabindex'); }
          break;
        default:
          break;
      }
    }

    /* A knob: its ticks and labels round a dial from 225 to -45 degrees, and its pointer. */
    drawDial(rec, c) {
      const svg = rec.svg;
      const [, , w, h] = c.pos;
      const size = Math.max(10, Math.min(w, h));
      svg.setAttribute('viewBox', `${-w / 2} ${-h / 2} ${w} ${h}`);
      const R = size * 0.32;
      const ang = (f) => (225 - 270 * f) * Math.PI / 180;
      const kids = [];
      const discrete = c.kind === 'discreteknob';
      const items = c.items || [];
      const [lo, hi] = c.limits || [0, 100];
      const marks = discrete ? items.map((x, i) => [items.length > 1 ? i / (items.length - 1) : 0, x])
        : tickMarks(c, lo, hi).map(([t, label]) => [(t - lo) / (hi - lo || 1), label]);
      for (const [f, label] of marks) {
        const a = ang(f);
        kids.push(svgEl('line', { x1: (R * 1.08) * Math.cos(a), y1: -(R * 1.08) * Math.sin(a), x2: (R * 1.22) * Math.cos(a), y2: -(R * 1.22) * Math.sin(a), class: 'tk' }));
        kids.push(svgEl('text', { x: (R * 1.5) * Math.cos(a), y: -(R * 1.5) * Math.sin(a), class: 'lb', 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, label));
      }
      kids.push(svgEl('circle', { cx: 0, cy: 0, r: R, class: 'dial' }));
      let f = 0;
      if (discrete) f = rec.dragF ?? (items.length > 1 ? ((c.selected || [0])[0] || 0) / (items.length - 1) : 0);
      else f = ((rec.dragV ?? c.value ?? lo) - lo) / (hi - lo || 1);
      const a = ang(Math.min(1, Math.max(0, f)));
      kids.push(svgEl('circle', { cx: R * 0.7 * Math.cos(a), cy: -R * 0.7 * Math.sin(a), r: Math.max(2, R * 0.12), class: 'dot' }));
      setKids(svg, kids);
    }

    /* A gauge: circular, semicircular, ninety-degree or linear; its scale colours, ticks, labels and needle. */
    drawGauge(rec, c) {
      const svg = rec.svg;
      const [, , w, h] = c.pos;
      const [lo, hi] = c.limits || [0, 100];
      const frac = (v) => Math.min(1, Math.max(0, (v - lo) / (hi - lo || 1)));
      const marks = tickMarks(c, lo, hi);
      const kids = [];
      const style = c.style || 'circular';
      const colors = c.scaleColors || [];
      const climits = c.scaleColorLimits || [];
      if (style === 'linear') {
        svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
        const x0 = 8, x1 = w - 8, y = h * 0.45;
        const X = (v) => x0 + frac(v) * (x1 - x0);
        kids.push(svgEl('rect', { x: x0, y: y - 4, width: x1 - x0, height: 8, class: 'track' }));
        colors.forEach((col, i) => { const l = climits.slice(i * 2, i * 2 + 2); if (l.length === 2) kids.push(svgEl('rect', { x: X(l[0]), y: y - 4, width: X(l[1]) - X(l[0]), height: 8, fill: color(col, '#ccc') })); });
        for (const [t, label] of marks) { kids.push(svgEl('line', { x1: X(t), y1: y + 6, x2: X(t), y2: y + 11, class: 'tk' })); kids.push(svgEl('text', { x: X(t), y: y + 21, class: 'lb', 'text-anchor': 'middle' }, label)); }
        const v = X(c.value ?? lo);
        kids.push(svgEl('path', { d: `M ${v} ${y + 4} L ${v - 5} ${y - 9} L ${v + 5} ${y - 9} Z`, class: 'needle' }));
        setKids(svg, kids);
        return;
      }
      // the arc: circular 240 degrees, semicircular 180, ninety degrees a quarter
      const span = style === 'semicircular' ? 180 : style === 'ninetydegree' ? 90 : 240;
      const start = style === 'semicircular' ? 180 : style === 'ninetydegree' ? 180 : 210;
      let cx, cy, R;
      if (style === 'semicircular') { R = Math.min(w / 2, h) * 0.8; cx = w / 2; cy = h * 0.9; }
      else if (style === 'ninetydegree') { R = Math.min(w, h) * 0.75; cx = w * 0.9; cy = h * 0.9; }
      else { R = Math.min(w, h) / 2 * 0.78; cx = w / 2; cy = h / 2; }
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      const A = (f) => (start - span * f) * Math.PI / 180;
      const P = (f, r) => [cx + r * Math.cos(A(f)), cy - r * Math.sin(A(f))];
      const arc = (f0, f1, r) => { const [ax, ay] = P(f0, r); const [bx, by] = P(f1, r); return `M ${ax} ${ay} A ${r} ${r} 0 ${span * (f1 - f0) > 180 ? 1 : 0} 1 ${bx} ${by}`; };
      kids.push(svgEl('path', { d: arc(0, 1, R), class: 'trackline' }));
      colors.forEach((col, i) => { const l = climits.slice(i * 2, i * 2 + 2); if (l.length === 2) kids.push(svgEl('path', { d: arc(frac(l[0]), frac(l[1]), R), class: 'band', stroke: color(col, '#ccc') })); });
      for (const [t, label] of marks) {
        const [ax, ay] = P(frac(t), R * 0.9);
        const [bx, by] = P(frac(t), R * 1.04);
        kids.push(svgEl('line', { x1: ax, y1: ay, x2: bx, y2: by, class: 'tk' }));
        const [lx, ly] = P(frac(t), R * 0.72);
        kids.push(svgEl('text', { x: lx, y: ly, class: 'lb', 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, label));
      }
      const [nx, ny] = P(frac(c.value ?? lo), R * 0.85);
      kids.push(svgEl('line', { x1: cx, y1: cy, x2: nx, y2: ny, class: 'needleline' }));
      kids.push(svgEl('circle', { cx, cy, r: Math.max(2.5, R * 0.07), class: 'hub' }));
      setKids(svg, kids);
    }

    showTab(rec, id) {
      rec.selected = id;
      for (const b of rec.strip.children) { const on = Number(b.dataset.tab) === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
      for (const [tid, t] of rec.tabs) t.body.hidden = tid !== id;
      // the canvas paints the shown tab (and draws its axes) again
      if (this.win.redrawSoon) this.win.redrawSoon();
    }

    table(rec, c) {
      if (rec.el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && rec.key) return;
      const key = JSON.stringify([c.data, c.columnName, c.rowName, c.columnWidth, c.editable, c.bg, c.fg, c.striping, c.enable, c.fontSize]);
      if (key === rec.key) return;
      rec.key = key;
      // the widest row by a loop: a length a row, spread into one call, ran past the stack at some 125,000 rows
      let ncol = Array.isArray(c.columnName) ? c.columnName.length : 0;
      for (const r of c.data) if (r.length > ncol) ncol = r.length;
      const colName = (j) => (c.columnName === 'numbered' ? String(j + 1) : (c.columnName[j] ?? ''));
      const rowName = (i) => (c.rowName === 'numbered' ? String(i + 1) : (c.rowName[i] ?? ''));
      const where = (i, j) => `${colName(j) || `column ${j + 1}`}, row ${rowName(i) || i + 1}`;
      const showRows = c.rowName === 'numbered' || (Array.isArray(c.rowName) && c.rowName.length);
      const showCols = c.columnName === 'numbered' || (Array.isArray(c.columnName) && c.columnName.length);
      const fmt = (v) => (typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(+v.toFixed(4))) : String(v ?? ''));
      const t = el('table');
      if (showCols) t.append(el('thead', null, el('tr', null, showRows ? el('th', { class: 'corner' }) : null, ...Array.from({ length: ncol }, (_, j) => el('th', { scope: 'col' }, colName(j))))));
      const body = el('tbody');
      const named = [];
      c.data.forEach((row, i) => {
        const tr = el('tr');
        if (c.striping && c.bg.length > 1) tr.style.background = color(c.bg[i % c.bg.length]);
        else if (c.bg.length) tr.style.background = color(c.bg[0]);
        if (showRows) { tr.append(el('th', { scope: 'row' }, rowName(i))); named.push(tr); }
        for (let j = 0; j < ncol; j++) {
          const v = row[j];
          const td = el('td');
          const editable = c.enable === 'on' && c.editable[j];
          if (typeof v === 'boolean') {
            const box = el('input', { type: 'checkbox', disabled: !editable, 'aria-label': where(i, j) });
            box.checked = v;
            box.addEventListener('change', () => this.ui({ type: 'control', id: c.id, action: 'edit', row: i + 1, col: j + 1, text: box.checked ? 'true' : 'false', checked: box.checked }));
            td.append(box);
            td.className = 'is-bool';
          } else if (editable) {
            const inp = el('input', { type: 'text', value: fmt(v), spellcheck: 'false', autocomplete: 'off', 'aria-label': where(i, j) });
            let start = inp.value;
            const commit = () => { if (inp.value === start) return; start = inp.value; this.ui({ type: 'control', id: c.id, action: 'edit', row: i + 1, col: j + 1, text: inp.value }); };
            inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); commit(); } });
            inp.addEventListener('blur', commit);
            td.append(inp);
            td.className = typeof v === 'number' ? 'is-num' : '';
          } else {
            td.textContent = fmt(v);
            td.className = typeof v === 'number' ? 'is-num' : '';
          }
          if (c.select) td.addEventListener('click', () => this.ui({ type: 'control', id: c.id, action: 'select', cells: [[i + 1, j + 1]] }));
          tr.append(td);
        }
        body.append(tr);
      });
      t.append(body);
      t.style.color = color(c.fg, '#000');
      t.style.fontSize = `${fontPx(c)}px`;
      t.style.fontFamily = family(c.fontName);
      rec.el.replaceChildren(t);
      rec.says();
      rec.named = named;
      rec.near = [0, 0];
      requestAnimationFrame(() => this.rowNames(rec));
    }

    /* The names of a table's rows stay in view when it is scrolled sideways: those of the rows in sight, and of
       many around them so that this is seldom done anew. (Where every row's did, a table of 20,000 took Safari
       a second more to show, and a tenth of a second for each step of the wheel.) */
    rowNames(rec) {
      const rows = rec.named, e = rec.el;
      if (!rows || !rows.length || !e.clientHeight) return;
      // the first row that ends below y
      const at = (y) => {
        let a = 0, b = rows.length - 1;
        while (a < b) { const m = (a + b) >> 1; if (rows[m].offsetTop + rows[m].offsetHeight > y) b = m; else a = m + 1; }
        return a;
      };
      const first = at(e.scrollTop), last = at(e.scrollTop + e.clientHeight);
      const [a, b] = rec.near;
      if (first >= a && last < b) return;
      const from = Math.max(0, first - 150), to = Math.min(rows.length, last + 151);
      for (let i = a; i < b; i++) if (i < from || i >= to) rows[i].classList.remove('is-near');
      for (let i = from; i < to; i++) if (i < a || i >= b) rows[i].classList.add('is-near');
      rec.near = [from, to];
    }

    /* Where the containers are on the canvas (in its pixels), for the axes
       in them and for their colour, which the canvas paints. */
    prepare(fig) {
      const fills = [];
      const boxes = new Map();
      const base = this.win.canvas.getBoundingClientRect();
      const rel = (r) => ({ x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height });
      for (const [id, rec] of this.ctl) {
        if (!rec.el.isConnected || !rec.el.offsetParent && rec.el.hidden) continue;
        const c = rec.c;
        if (c.type === 'uipanel' || c.type === 'uibuttongroup' || c.type === 'uigridlayout') {
          const r = rec.el.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          fills.push(Object.assign(rel(r), { color: c.bg }));
          boxes.set(id, rel(rec.body.getBoundingClientRect()));
        } else if (c.type === 'uitabgroup') {
          for (const t of c.tabs) {
            const b = rec.tabs.get(t.id)?.body;
            if (!b || b.hidden) continue;
            const r = b.getBoundingClientRect();
            if (!r.width || !r.height) continue;
            fills.push(Object.assign(rel(r), { color: t.bg }));
            boxes.set(t.id, rel(r));
          }
        }
      }
      fig._fills = fills;
      for (const ax of fig.axes || []) {
        ax._box = ax.parent ? (boxes.get(ax.parent) || null) : null;
        ax._skip = !!ax.parent && !ax._box;
      }
    }

    focusControl(id) {
      const rec = this.ctl.get(id);
      if (!rec) return;
      (rec.input || rec.el).focus?.({ preventScroll: true });
    }

    /* The control a key event came from, if any. */
    controlOf(target) {
      const e = target && target.closest && target.closest('.pl-uictl');
      return e ? this.ctl.get(Number(e.dataset.id))?.c || null : null;
    }

    /* The control the figure's property editor shows, outlined (null: none). */
    mark(id) {
      for (const e of this.layer.querySelectorAll('.is-inspected')) if (Number(e.dataset.id) !== id) e.classList.remove('is-inspected');
      const rec = id == null ? null : this.ctl.get(id);
      if (rec) rec.el.classList.add('is-inspected');
    }
  }

  /* ---- the dialogs a program asks the page for -------------------------------------------------- */
  /* '*.m;*.mat' as a test of a file's name. */
  function globTest(patterns) {
    const res = String(patterns || '*.*').split(';').map((p) => p.trim()).filter(Boolean)
      .map((p) => (p === '*.*' || p === '*' ? null : new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i')));
    if (res.some((r) => r === null)) return () => true;
    return (name) => res.some((r) => r.test(name));
  }

  /* uigetfile, uiputfile and uigetdir: the folders of the page's files. */
  async function pickFile(app, req) {
    let dir = req.start;
    let chosen = [];
    const save = req.mode === 'save';
    const dirOnly = req.mode === 'dir';
    const pathEl = el('div', { class: 'pl-pick-path pl-mono' });
    const list = el('div', { class: 'pl-pick-list', role: 'listbox', tabindex: '0', 'aria-multiselectable': req.multi ? 'true' : null });
    const nameIn = save ? el('input', { type: 'text', value: req.name || '', spellcheck: 'false', autocomplete: 'off' }) : null;
    const filterSel = !dirOnly && req.filters.length ? el('select', null, ...req.filters.map(([pat, desc], i) => el('option', { value: String(i) }, desc && desc !== pat ? desc : pat))) : null;
    let finish = null;
    let at = 0;                    // the row that the keys are at
    const mark = (i, pick) => {
      const rows = [...list.children];
      at = Math.max(0, Math.min(rows.length - 1, i));
      rows.forEach((r, k) => r.classList.toggle('is-at', k === at));
      U.atRow(list, rows[at] || null);
      if (!rows[at] || !pick) return;
      rows[at].scrollIntoView({ block: 'nearest' });
      if (rows[at].classList.contains('is-dir')) choose(null); else rows[at].click();
    };
    // the files chosen: this one alone, or (null) none
    const choose = (row) => {
      for (const r of list.children) { r.classList.toggle('is-sel', r === row); r.setAttribute('aria-selected', String(r === row)); }
      chosen = row ? [row.lastChild.textContent] : [];
    };
    let typed = '', typing = 0;
    list.addEventListener('keydown', (ev) => {
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const rows = [...list.children];
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, PageDown: at + 10, PageUp: at - 10, Home: 0, End: rows.length - 1 }[ev.key];
      if (to !== undefined) { ev.preventDefault(); mark(to, true); }
      else if (ev.key === 'Enter' && rows[at]) { ev.preventDefault(); rows[at].dispatchEvent(new MouseEvent('dblclick')); }
      else if (ev.key === 'Backspace' && rows[0] && rows[0].lastChild.textContent === '..') { ev.preventDefault(); rows[0].dispatchEvent(new MouseEvent('dblclick')); }
      else if (ev.key.length === 1) {
        // letters go to the next name that begins so
        ev.preventDefault();
        clearTimeout(typing);
        typing = setTimeout(() => { typed = ''; }, 800);
        typed += ev.key.toLowerCase();
        const from = typed.length > 1 ? at : at + 1;
        const k = rows.findIndex((_, i) => rows[(from + i) % rows.length].lastChild.textContent.toLowerCase().startsWith(typed));
        if (k >= 0) mark((from + k) % rows.length, true);
      }
    });
    list.addEventListener('focus', () => mark(at));
    const show = async (d) => {
      const res = await PL.engine.call('list_dir', d).catch(() => null);
      if (!res || res.error) return;
      const old = dir;
      dir = d;
      chosen = [];
      pathEl.textContent = d;
      const test = globTest(filterSel ? req.filters[Number(filterSel.value)][0] : '*.*');
      const rows = [];
      if (d !== '/') rows.push({ name: '..', dir: true, up: true });
      for (const it of res.items || []) if (it.dir || (!dirOnly && test(it.name))) rows.push(it);
      const from = d.startsWith(old) || old === d ? null : U.basename(old);
      list.setAttribute('aria-label', `Files in ${d}`);
      setKids(list, rows.map((it, i) => {
        const row = el('div', { class: `pl-pick-row${it.dir ? ' is-dir' : ''}`, role: 'option', id: `pl-pick-${i}`, 'aria-selected': 'false', 'aria-label': it.up ? 'The folder over this one' : it.dir ? `${it.name}, folder` : it.name }, U.fileIcon(it.up ? 'up' : it.kind), el('span', null, it.name));
        const path = it.up ? d.replace(/\/[^/]*$/, '') || '/' : `${d.replace(/\/$/, '')}/${it.name}`;
        row.addEventListener('click', (ev) => {
          if (it.dir) return;
          if (req.multi && (ev.metaKey || ev.ctrlKey)) { row.setAttribute('aria-selected', String(row.classList.toggle('is-sel'))); chosen = [...list.querySelectorAll('.is-sel')].map((r) => r.lastChild.textContent); }
          else choose(row);
          mark(i);
          if (nameIn) nameIn.value = it.name;
        });
        row.addEventListener('dblclick', () => { if (it.dir) show(path); else if (finish) { chosen = [it.name]; if (nameIn) nameIn.value = it.name; finish(); } });
        return row;
      }));
      // (come out of a folder, it is the one that the keys are at)
      mark(Math.max(0, rows.findIndex((it) => it.name === from)));
      if (document.activeElement === list) { const n = rows.length - (d === '/' ? 0 : 1); U.say(`${U.basename(d) || d}: ${n} ${n === 1 ? 'item' : 'items'}`); }
    };
    if (filterSel) filterSel.addEventListener('change', () => show(dir));
    const body = [pathEl, list, nameIn ? el('label', null, 'File', nameIn) : null, filterSel ? el('label', null, 'Files of type', filterSel) : null];
    const result = await U.dialog({
      title: req.title || (save ? 'Save as' : dirOnly ? 'Select a folder' : 'Open'),
      body,
      width: 520,
      first: save ? nameIn : list,
      buttons: [{ label: 'Cancel', value: null }, {
        label: save ? 'Save' : dirOnly ? 'Select folder' : 'Open',
        primary: true,
        value: () => {
          const filter = filterSel ? Number(filterSel.value) : 0;
          if (dirOnly) return { path: dir };
          if (save) {
            let name = nameIn.value.trim();
            if (!name) return null;
            const pat = req.filters[filter] ? req.filters[filter][0].split(';')[0].trim() : '';
            if (!/\.[^./]+$/.test(name) && /^\*\.[^*?]+$/.test(pat)) name += pat.slice(1);
            return { path: dir, names: [name], filter };
          }
          return chosen.length ? { path: dir, names: chosen, filter } : null;
        },
      }],
      onOpen: (b, submit) => {
        b.closest('.pl-dialog').classList.add('is-picker');
        finish = submit;
        show(dir);
      },
    });
    // (ask: false when the caller asks by itself about a file that is there)
    if (result && save && req.ask !== false) {
      const full = `${result.path.replace(/\/$/, '')}/${result.names[0]}`;
      const there = await PL.engine.fs('exists', { path: full }).catch(() => false);
      if (there && !(await U.confirm('Replace file', `${result.names[0]} is already in ${result.path}. Replace it?`, 'Replace'))) return null;
    }
    return result;
  }

  PL.asks = {
    questdlg: (app, req) => U.dialog({
      title: req.title || 'Question',
      body: el('div', { class: 'pl-ask' }, ...req.question.map((l) => el('p', null, l || ' '))),
      buttons: req.buttons.map((b) => ({ label: b, value: b, primary: b === req.default })),
    }).then((r) => r ?? ''),

    inputdlg: (app, req) => U.dialog({
      title: req.title || 'Input',
      body: req.prompts.map((p, i) => {
        const rows = req.rows[i] || 1;
        const input = rows > 1 ? el('textarea', { rows: String(rows), spellcheck: 'false' }) : el('input', { type: 'text', spellcheck: 'false', autocomplete: 'off' });
        input.value = req.defaults[i] || '';
        return el('label', null, p, input);
      }),
      buttons: [{ label: 'Cancel', value: null }, { label: 'OK', primary: true, value: (b) => [...b.querySelectorAll('input, textarea')].map((x) => x.value) }],
    }),

    listdlg: (app, req) => {
      const sel = el('select', { multiple: req.multiple, size: String(Math.min(14, Math.max(4, req.items.length))), class: 'pl-ask-list', 'aria-label': (req.prompt || []).join(' ') || req.title || 'Select' });
      setKids(sel, req.items.map((t, i) => el('option', { value: String(i) }, t)));
      for (const i of req.initial || []) if (sel.options[i]) sel.options[i].selected = true;
      const all = req.multiple ? el('button', { type: 'button', class: 'pl-btn' }, 'Select all') : null;
      if (all) all.addEventListener('click', () => { for (const o of sel.options) o.selected = true; });
      return U.dialog({
        title: req.title || 'Select',
        body: [...(req.prompt || []).map((l) => el('p', { class: 'pl-ask' }, l)), sel, all],
        buttons: [{ label: req.cancel || 'Cancel', value: null }, { label: req.ok || 'OK', primary: true, value: () => [...sel.selectedOptions].map((o) => Number(o.value)) }],
        onOpen: (b, submit) => sel.addEventListener('dblclick', () => { if (!req.multiple) submit(); }),
      });
    },

    pickfile: pickFile,

    color: (app, req) => {
      const inp = el('input', { type: 'color', value: U.hexOf(req.value || [1, 1, 1]), class: 'pl-ask-color' });
      return U.dialog({
        title: req.title || 'Color',
        body: el('label', null, 'Colour', inp),
        buttons: [{ label: 'Cancel', value: null }, { label: 'OK', primary: true, value: () => U.rgbOf(inp.value) }],
      });
    },

    menu: (app, req) => U.dialog({
      title: req.title || 'Menu',
      body: el('div'),
      buttons: [...req.items.map((t, i) => ({ label: t, value: i, primary: i === 0 })), { label: 'Cancel', value: null }],
      onOpen: (b) => b.closest('.pl-dialog').classList.add('is-menu'),
    }).then((r) => (r === null ? -1 : r)),

    /* printdlg and printpreview: the figure as a picture, to the browser's printing. */
    print: async (app, req) => {
      const w = app.figures.wins.get(req.figure);
      if (!w) return false;
      await w.ready(2);
      const url = w.renderTo(2);
      const f = el('iframe', { title: 'Print', style: { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' } });
      document.body.append(f);
      const doc = f.contentDocument;
      doc.open();
      doc.write('<!doctype html><title>Figure</title><style>@page{margin:12mm}html,body{margin:0}img{max-width:100%}</style><img alt="">');
      doc.close();
      const img = doc.querySelector('img');
      img.onload = () => { try { f.contentWindow.print(); } catch (e) { /* none here */ } setTimeout(() => f.remove(), 60000); };
      img.src = url;
      return true;
    },

    /* copygraphics, and print -dmeta or -dbitmap with no file: the figure to the clipboard, as its menu's Copy. */
    copyfig: async (app, req) => {
      const w = app.figures.wins.get(req.figure);
      if (!w) return false;
      return (await w.copyPicture()) || !!(await app.askCopy('figure', () => w.copyPicture()));
    },
  };

  PL.FigureUI = FigureUI;
  PL.uiKeys = keyInfo;
  PL.uiMods = modsOf;
  PL.uiUnits = UNIT_PX;
})(window);

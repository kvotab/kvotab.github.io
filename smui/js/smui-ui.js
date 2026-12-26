/* ==========================================================================
   SMUI.HTML: MENUS, DIALOGS, FORMS, TOASTS

   Menus are one list of items:

       { label, action, checked, disabled, key, submenu: [...] }
       { separator: true }      { head: 'A heading' }

   used by the menu bar, the red triangles and the right-click menus.
   Dialogs are plain elements over a dimmed page (not <dialog>): Escape,
   the × and Cancel close them. form() asks for a few values and resolves
   to them, or to null when cancelled.
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM || (root.SM = {});
  const { el, fmt } = SM.util;

  let openMenus = [];
  // The item chosen last: its labels down from the menu's (opts.path: an
  // outline's red triangle starts with the outline's title), for Edit > Undo
  // to name what a report change was.
  let picked = null;

  function closeMenus(from = 0) {
    for (const m of openMenus.splice(from)) { m.el.remove(); if (m.onClose) m.onClose(); }
  }

  /* The keyboard's place. A menu and a dialog take the keyboard while they
     are there; when they go it goes back to where it was, so that the arrows
     go on in the grid after a command of the menu bar.
       A menu opened with the pointer gives it to what had it before the press;
     one opened by the keyboard, or at a point (a right click), to
     opts.returnFocus. A dialog gives it to what had it when it opened. When
     that has gone, or another tab has come to the front since, it goes to
     what the front tab shows (app.focusFront): Page Down scrolls the report
     that the dialog has made.
       A command that puts the keyboard somewhere itself has the last word. */
  const nowhere = () => !document.activeElement || document.activeElement === document.body;
  // (home: a cell's editor may be gone by then, the grid it was in is not)
  const placeOf = (e) => (e && e !== document.body && e.closest ? { e, home: e.closest('[tabindex="0"]') } : null);
  /* Never into a tab that is not the one in use: focus in another group of
     the work area would make that one the group in use, and the command that
     is about to run would be about its tab. */
  const elsewhere = (e) => { const v = e.closest('.sm-view'), tab = SM.app && SM.app.activeTab; return !!(v && tab && v !== tab.view); };
  function goBack(...places) {
    for (const p of places) {
      for (const e of p ? [p.e, p.home] : []) {
        if (!e || !e.isConnected || !e.getClientRects().length || elsewhere(e)) continue;
        e.focus({ preventScroll: true });
        if (document.activeElement === e) return;
      }
    }
    if (SM.app && SM.app.focusFront && !dialogs.length) SM.app.focusFront();
  }
  let pressed = null;       // what had the keyboard before the last press of the pointer, while no key has been used since

  /* Open a menu at an anchor element (below it) or at a point {x, y}.
     opts: returnFocus, onClose, focus (false: the keyboard stays where it
     is), onSide(1 or -1): the right and the left arrow, where they open no
     submenu and leave none. */
  function menu(items, at, opts = {}) {
    const level = opts.level || 0;
    const path = opts.path || [];
    const own = placeOf(opts.returnFocus), was = pressed;
    const back = opts.back || (at instanceof Element ? () => goBack(was, own) : () => goBack(own, was));
    closeMenus(level);
    const box = el('div', { class: 'sm-menu', role: 'menu', tabindex: '-1' });
    const buttons = [];
    for (const it of items) {
      if (!it) continue;
      if (it.separator) { box.append(el('hr')); continue; }
      if (it.head) { box.append(el('div', { class: 'sm-menu-head', text: it.head })); continue; }
      const b = el('button', { type: 'button', role: it.checked != null ? 'menuitemcheckbox' : 'menuitem', disabled: !!it.disabled, 'aria-checked': it.checked != null ? String(!!it.checked) : null },
        it.swatch ? el('span', { class: 'sm-mark' }, el('span', { class: 'sm-swatch', style: { background: it.swatch } })) : el('span', { class: 'sm-mark', text: it.checked ? '✓' : (it.mark || '') }),
        el('span', { class: 'sm-label', text: it.label }),
        it.key ? el('span', { class: 'sm-key', text: it.key }) : null);
      if (it.submenu) {
        b.classList.add('sm-sub');
        const openSub = () => {
          // A disabled item's submenu stays shut; hovering it closes any other.
          if (it.disabled) { closeMenus(level + 1); buttons.forEach((x) => x.classList.remove('is-open')); return; }
          buttons.forEach((x) => x.classList.remove('is-open'));
          b.classList.add('is-open');
          const r = b.getBoundingClientRect();
          menu(typeof it.submenu === 'function' ? it.submenu() : it.submenu, { x: r.right - 2, y: r.top - 4, sub: true }, { level: level + 1, path: [...path, it.label], back, onSide: opts.onSide });
        };
        b.addEventListener('mouseenter', openSub);
        b.addEventListener('click', (ev) => { ev.stopPropagation(); openSub(); });
        b.addEventListener('keydown', (ev) => { if (ev.key === 'ArrowRight') { ev.preventDefault(); openSub(); const sub = openMenus[level + 1]; if (sub) sub.el.querySelector('button:not([disabled])')?.focus(); } });
      } else {
        b.addEventListener('mouseenter', () => { closeMenus(level + 1); buttons.forEach((x) => x.classList.remove('is-open')); });
        b.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (it.disabled) return;
          closeMenus(0);
          picked = { path: [...path, it.label], at: performance.now() };
          if (nowhere()) back();
          if (it.action) Promise.resolve().then(() => it.action()).catch((e) => SM.ui.toast(e.message || String(e), { error: true }));
        });
      }
      if (it.title) b.setAttribute('aria-description', it.title);
      if (it.indent) b.style.paddingLeft = `${8 + 14 * it.indent}px`;       // (an item under the one above it)
      buttons.push(b);
      box.append(b);
    }
    box.addEventListener('keydown', (ev) => {
      const list = buttons.filter((x) => !x.disabled);
      const i = list.indexOf(document.activeElement);
      if (ev.key === 'ArrowDown') { ev.preventDefault(); (list[i + 1] || list[0])?.focus(); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); (list[i - 1] || list[list.length - 1])?.focus(); }
      else if (ev.key === 'Home') { ev.preventDefault(); list[0]?.focus(); }
      else if (ev.key === 'End') { ev.preventDefault(); list[list.length - 1]?.focus(); }
      else if (ev.key === 'ArrowLeft' && level > 0) { ev.preventDefault(); closeMenus(level); openMenus[level - 1]?.el.querySelector('.is-open')?.focus(); }
      else if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && opts.onSide && !ev.defaultPrevented) { ev.preventDefault(); opts.onSide(ev.key === 'ArrowRight' ? 1 : -1); }
      else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeMenus(0); back(); }
      else if (ev.key.length === 1 && ev.key !== ' ' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        // a letter: the next item that begins with it
        const to = [...list.slice(i + 1), ...list.slice(0, i + 1)].find((x) => x.querySelector('.sm-label').textContent.trim().toLowerCase().startsWith(ev.key.toLowerCase()));
        if (to) { ev.preventDefault(); to.focus(); }
      }
    });
    document.body.append(box);
    // Place it: under an element, or at a point, kept inside the window.
    let x, y;
    if (at instanceof Element) { const r = at.getBoundingClientRect(); x = r.left; y = r.bottom + 1; }
    else { x = at.x; y = at.y; }
    const w = box.offsetWidth, h = box.offsetHeight;
    if (x + w > innerWidth - 4) x = at && at.sub ? Math.max(4, x - w - 180) : Math.max(4, innerWidth - w - 4);
    if (y + h > innerHeight - 4) y = Math.max(4, innerHeight - h - 4);
    box.style.left = `${Math.round(x)}px`;
    box.style.top = `${Math.round(y)}px`;
    openMenus[level] = { el: box, onClose: opts.onClose, back };
    // (where there is nothing to choose the menu itself has the keyboard: Escape and the arrows to the side leave it)
    if (opts.focus !== false) requestAnimationFrame(() => (box.querySelector('button:not([disabled])') || box).focus({ preventScroll: true }));
    return box;
  }

  document.addEventListener('mousedown', (ev) => {
    if (!openMenus.length) { pressed = placeOf(document.activeElement); return; }
    if (openMenus.some((m) => m.el.contains(ev.target))) return;
    closeMenus(0);
  }, true);
  document.addEventListener('keydown', () => { if (!openMenus.length) pressed = null; }, true);
  window.addEventListener('blur', () => closeMenus(0));
  window.addEventListener('resize', () => closeMenus(0));

  /* ---- dialogs ------------------------------------------------------------ */
  const dialogs = [];

  /* The keyboard in a list whose items are selected together (role=listbox,
     one stop of the Tab key), beside SM.util.listClick for the pointer.
       ids()      the items' ids in the order shown;  sel()  the selected ones, a Set
       item(id)   an item's element;                  mark   { anchor, at }, shared with listClick
       changed()  after a change of the selection: the list shows it
     and, where the list has them:
       enter()    Enter;          remove()  Delete, with something selected
       move(by)   alt with the up or the down arrow (-1, 1), with something selected
       none       true: Escape lets the selection go
     It gives show(), for a list that has been drawn anew: the item the
     keyboard is at is marked, and named to a screen reader. */
  function listbox(ul, { ids, sel, item, mark, changed, enter = null, remove = null, move = null, none = false }) {
    ul.tabIndex = 0;
    const show = () => {
      for (const x of ul.querySelectorAll('.is-at')) x.classList.remove('is-at');
      const li = mark.at != null ? item(mark.at) : null;
      if (!li) { ul.removeAttribute('aria-activedescendant'); return; }
      if (!li.id) li.id = SM.util.uid('li');
      li.classList.add('is-at');
      ul.setAttribute('aria-activedescendant', li.id);
    };
    ul.addEventListener('keydown', (ev) => {
      if (ev.target !== ul) return;
      const all = ids(), s = sel(), k = ev.key, mod = ev.ctrlKey || ev.metaKey;
      if (!all.length) return;
      if (ev.altKey) {
        if (!move || mod || !s.size || (k !== 'ArrowDown' && k !== 'ArrowUp')) return;
        move(k === 'ArrowDown' ? 1 : -1);
      } else if (enter && k === 'Enter' && !mod) { if (enter() === false) return; }
      else if (remove && (k === 'Delete' || k === 'Backspace') && s.size) {
        const i = all.indexOf(mark.at), left = all.filter((id) => !s.has(id));
        const next = all.slice(Math.max(0, i)).find((id) => !s.has(id)) ?? left[left.length - 1];
        remove();
        mark.at = mark.anchor = ids().includes(next) ? next : null;
      } else if (none && k === 'Escape' && s.size) { s.clear(); changed(); }
      else if (SM.util.listKeys(ev, all, s, mark, Math.max(1, Math.floor(ul.clientHeight / 24) - 1))) changed();
      else return;
      ev.preventDefault();
      ev.stopPropagation();
      show();
      const li = mark.at != null ? item(mark.at) : null;
      if (li) li.scrollIntoView({ block: 'nearest' });
    });
    return { show };
  }

  /* A form's labels, each tied to the field after it where it is not yet: a
     click on the words goes into the field, and a screen reader says them. */
  function tie(form) {
    for (const l of form.querySelectorAll('label:not([for])')) {
      const next = l.nextElementSibling, field = 'input, select, textarea';
      if (!next || l.querySelector(field)) continue;
      const f = next.matches(field) ? next : next.querySelector(field);
      if (!f) continue;
      if (!f.id) f.id = SM.util.uid('f');
      l.htmlFor = f.id;
    }
    return form;
  }

  /* A dialog moves when its title bar is dragged (mouse, pen or touch), and
     its title bar stays inside the window. */
  function makeMovable(box, head) {
    let dx = 0, dy = 0;
    head.classList.add('sm-dialog-grip');
    head.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 || ev.target.closest('button, a, input, select, textarea, .kvot-info-slot')) return;
      if (matchMedia('(max-width: 760px)').matches) return;      // the whole screen on a phone: nowhere to move
      ev.preventDefault();
      const r = box.getBoundingClientRect();
      const left0 = r.left - dx, top0 = r.top - dy;      // where it sits unmoved
      const hh = head.getBoundingClientRect().height;
      const sx = ev.clientX - dx, sy = ev.clientY - dy;
      const move = (e) => {
        dx = Math.min(innerWidth - left0 - 60, Math.max(60 - left0 - r.width, e.clientX - sx));
        dy = Math.min(innerHeight - top0 - hh, Math.max(-top0, e.clientY - sy));
        box.style.transform = `translate(${Math.round(dx)}px, ${Math.round(dy)}px)`;
      };
      const up = () => { head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); head.removeEventListener('pointercancel', up); head.classList.remove('is-moving'); };
      try { head.setPointerCapture(ev.pointerId); } catch (e) { /* synthetic events */ }
      head.classList.add('is-moving');
      head.addEventListener('pointermove', move);
      head.addEventListener('pointerup', up);
      head.addEventListener('pointercancel', up);
    });
  }

  /* A dialog. A button's action(dialog) may take a while (Python works it
     out): the dialog stays until it is done, unless the answer is false; the
     button does nothing more when it is pressed again meanwhile, and an
     action that is to do nothing once the dialog has been closed asks
     dialog.open when its answer has come. */
  function dialog({ title, body, buttons = [], narrow = false, info = null, onClose = null, className = '' }) {
    const back = el('div', { class: 'sm-modal-back' });
    const x = el('button', { type: 'button', class: 'sm-dialog-x', 'aria-label': 'Close', text: '×' });
    const head = el('div', { class: 'sm-dialog-head' }, el('h2', { text: title }));
    if (info && typeof KvotInfo !== 'undefined') head.append(KvotInfo.slot(info));
    head.append(x);
    const foot = el('div', { class: 'sm-dialog-foot' });
    const box = el('div', { class: `sm-dialog${narrow ? ' narrow' : ''} ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      head, el('div', { class: 'sm-dialog-body' }, body), foot);
    back.append(box);
    box.querySelectorAll('.sm-form').forEach(tie);
    makeMovable(box, head);
    let closed = false;
    // (a dialog that comes up by itself, as when a file has been read, while a menu is open: the menu goes, as by Escape)
    if (openMenus.length) { const m = openMenus[0]; closeMenus(0); if (nowhere()) m.back(); }
    const places = [placeOf(document.activeElement), pressed], front = SM.app && SM.app.activeTab;
    const api = {
      el: box,
      get open() { return !closed; },
      close(result) {
        if (closed) return;
        closed = true;
        back.remove();
        dialogs.splice(dialogs.indexOf(api), 1);
        if (!dialogs.length) document.documentElement.classList.remove('sm-modal-open');
        // (another tab in front since: what had the keyboard is not what is shown now)
        if (nowhere()) goBack(...(SM.app && SM.app.activeTab !== front ? [] : places));
        if (onClose) onClose(result);
      },
    };
    for (const b of buttons) {
      const btn = el('button', { type: 'button', class: `sm-btn${b.primary ? ' primary' : ''}`, text: b.label });
      let doing = false;
      btn.addEventListener('click', async () => {
        if (doing) return;
        if (b.action) {
          doing = true;
          const wait = setTimeout(() => btn.setAttribute('aria-busy', 'true'), 150);
          try { if ((await b.action(api)) === false) return; } finally { doing = false; clearTimeout(wait); btn.removeAttribute('aria-busy'); }
        }
        api.close(b.result);
      });
      foot.append(btn);
    }
    if (!buttons.length) foot.remove();
    x.addEventListener('click', () => api.close(null));
    // A click on the dimmed page closes nothing (it lost the work in the
    // dialog too easily): the dialog flashes, as a modal window does.
    back.addEventListener('mousedown', (ev) => {
      if (ev.target !== back) return;
      ev.preventDefault();
      box.classList.remove('is-attention');
      void box.offsetWidth;          // restart the flash
      box.classList.add('is-attention');
    });
    box.addEventListener('animationend', () => box.classList.remove('is-attention'));
    box.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && !ev.defaultPrevented) { ev.preventDefault(); ev.stopPropagation(); api.close(null); }
      if (ev.key === 'Enter' && !ev.defaultPrevented && ev.target.tagName !== 'TEXTAREA' && ev.target.tagName !== 'BUTTON') {
        const primary = buttons.find((b) => b.primary);
        if (primary) { ev.preventDefault(); foot.querySelector('.primary')?.click(); }
      }
    });
    document.querySelectorAll('.sm-toast.has-action').forEach((t) => t.remove());      // (a note's button would open a dialog on this one)
    document.body.append(back);
    dialogs.push(api);
    // (a phone shows the dialog as the whole screen: the site's menu button then steps aside)
    document.documentElement.classList.add('sm-modal-open');
    if (typeof KvotInfo !== 'undefined') KvotInfo.mount(box);
    requestAnimationFrame(() => (box.querySelector('input, select, textarea, .sm-pick-list li, button.primary') || x).focus({ preventScroll: true }));
    return api;
  }

  /* Ask for a few values: fields [{ key, label, type, value, choices,
     step, min, max, placeholder, full, hint, help, helpLabel, column }].
     Resolves to { key: value } or null. A number with a column (or a
     function that gives one from the values chosen so far) is one in its
     units, written and read as a cell of it: a time in a column of times, a
     date in one of dates. With apart: true it is a length of time in such a
     column, of dates a number of days, or a text such as 6 h, and with
     apart: 'step' the width of a bin, which may be '1 month' (SM.dates).
     The dialog's (i) shows its info topic and, after it, what each field is
     for (its help, or its hint), under helpLabel when the label is one of
     many alike ('Y1: Goal'); an explanation is given once. */
  function form({ title, lead, fields, okLabel = 'OK', info = null, validate = null }) {
    const chosen = Object.fromEntries(fields.map((f) => [f.key, f.value]));
    // How a field in the units of a column of times or dates is written and read: { text(v), read(t), hint, not, unit }; null for a plain number.
    const timed = (f, v = chosen) => {
      const c = f.type !== 'number' ? null : typeof f.column === 'function' ? f.column(v) : f.column;
      const time = c && c.isNumeric && SM.util.isTime(c.format), date = c && c.isNumeric && SM.util.isDate(c.format);
      if (!time && !date) return null;
      if (time || !f.apart) return { text: (x) => SM.grid.editText(c, x), read: (t) => SM.grid.typedValue(c, t), hint: time ? 'hh:mm' : 'yyyy-mm-dd', not: SM.grid.notValue(c), unit: '' };
      const { unit } = SM.dates.spanOf(c), [size, , many] = SM.util.SPAN_UNITS[unit], step = f.apart === 'step', plain = (x) => fmt(+(x / size).toPrecision(12), { sig: 12 }).replace('−', '-');
      return {
        text: (x) => (step && SM.dates.monthsIn(x) ? SM.dates.stepText(x) : plain(x)), read: (t) => (step ? SM.dates.readStep(t, unit) : SM.dates.readSpan(t, unit)), hint: many, unit: `, in ${many}`,
        not: `not a length of time (a number of ${many}, or a text such as ${step ? '6 h, 7 days or 1 month' : '6 h or 7 days'})`,
      };
    };
    const seen = new Set();
    const described = [];
    for (const f of fields) {
      const text = f.help || f.hint;
      const label = f.helpLabel || f.label;
      if (!text || seen.has(`${label}\u0001${text}`)) continue;
      seen.add(`${label}\u0001${text}`);
      described.push([label, text]);
    }
    if (described.length && typeof KvotInfo !== 'undefined') {
      const base = (info && SM.info && SM.info.get(info)) || null;
      const key = `form:${info || title}`;
      (SM.info ? SM.info.add : KvotInfo.add)({ [key]: { kicker: (base && base.kicker) || 'Dialog', title: (base && base.title) || title, lead: (base && base.lead) || lead || '',
        sections: [...((base && base.sections) || []), { heading: 'Fields', choices: described }], more: base ? base.more : undefined } });
      info = key;
    }
    return new Promise((resolve) => {
      const inputs = {};
      const grid = el('div', { class: 'sm-form sm-asks' });
      for (const f of fields) {
        let input;
        if (f.type === 'select') {
          input = el('select', { id: SM.util.uid('f') }, ...f.choices.map((c) => {
            const [v, lab] = Array.isArray(c) ? c : [c, c];
            return el('option', { value: v, selected: String(v) === String(f.value) ? true : null, text: lab });
          }));
        } else if (f.type === 'check') {
          input = el('input', { type: 'checkbox', id: SM.util.uid('f') });
          input.checked = !!f.value;
        } else if (f.type === 'textarea') {
          input = el('textarea', { id: SM.util.uid('f'), placeholder: f.placeholder || null });
          input.value = f.value == null ? '' : String(f.value);
        } else {
          input = el('input', { type: f.type === 'number' ? 'text' : 'text', inputmode: f.type === 'number' && !timed(f) ? 'decimal' : null, id: SM.util.uid('f'), placeholder: f.placeholder || (timed(f) ? timed(f).hint : null) });
          input.value = f.value == null ? '' : timed(f) ? timed(f).text(f.value) : String(f.value);
        }
        inputs[f.key] = input;
        const label = el('label', { for: input.id, text: `${f.label}${timed(f) ? timed(f).unit : ''}` });
        if (f.full || f.type === 'textarea') { grid.append(el('div', { class: 'full' }, label), el('div', { class: 'full' }, input)); }
        else grid.append(label, input);
        if (f.hint) grid.append(el('div', { class: 'full sm-dialog-lead', text: f.hint }));
      }
      const msg = el('div', { class: 'sm-launch-msg' });
      const body = el('div', null, lead ? el('p', { class: 'sm-dialog-lead', text: lead }) : null, grid, msg);
      const read = () => {
        const out = {};
        for (const f of fields) {
          const i = inputs[f.key];
          if (f.type === 'check') out[f.key] = i.checked;
          else if (f.type === 'number') { const t = i.value.trim().replace(',', '.'), as = timed(f, out); out[f.key] = t === '' ? null : as ? as.read(t) : Number(t); }
          else out[f.key] = i.value;
        }
        return out;
      };
      // (a date needs more room than a number)
      const roomFor = (v) => grid.classList.toggle('has-dates', fields.some((f) => { const as = timed(f, v); return !!as && as.hint === 'yyyy-mm-dd'; }));
      roomFor();
      // a number whose column another field chooses: the keys and the example of the column chosen now
      const moving = fields.filter((f) => f.type === 'number' && typeof f.column === 'function');
      if (moving.length) grid.addEventListener('change', () => {
        const v = read();
        roomFor(v);
        for (const f of moving) {
          const as = timed(f, v), i = inputs[f.key], label = grid.querySelector(`label[for="${i.id}"]`);
          if (as) i.removeAttribute('inputmode'); else i.setAttribute('inputmode', 'decimal');
          i.placeholder = f.placeholder || (as ? as.hint : '');
          if (label) label.textContent = `${f.label}${as ? as.unit : ''}`;
        }
      });
      dialog({
        title, body, narrow: true, info,
        buttons: [
          { label: 'Cancel', result: null },
          { label: okLabel, primary: true, action: () => {
            const v = read();
            for (const f of fields) if (f.type === 'number' && v[f.key] != null && !Number.isFinite(v[f.key]) && !(f.apart === 'step' && SM.dates.isStep(v[f.key]))) { msg.textContent = `${f.label}: ${timed(f, v) ? timed(f, v).not : 'not a number'}`; return false; }
            const err = validate ? validate(v) : null;
            if (err) { msg.textContent = err; return false; }
            resolve(v);
            return true;
          } },
        ],
        onClose: (r) => { if (r === null) resolve(null); },
      });
    });
  }

  /* A note at the foot of the page, for a few seconds. action: { label, run },
     a button in it; with the pointer or the keyboard on it, it stays. */
  let toastTimer = null;
  function toast(text, { error = false, action = null, ms = action ? 9000 : 3800 } = {}) {
    document.querySelectorAll('.sm-toast').forEach((t) => t.remove());
    const t = el('div', { class: `sm-toast${error ? ' error' : ''}`, role: error ? 'alert' : 'status', text });
    const gone = () => { clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), error ? ms * 1.6 : ms); };
    if (action) {
      const b = el('button', { type: 'button', text: action.label });
      b.addEventListener('click', () => { t.remove(); Promise.resolve().then(action.run).catch((e) => toast(e.message || String(e), { error: true })); });
      t.append(b);
      t.classList.add('has-action');
      for (const on of ['mouseenter', 'focusin']) t.addEventListener(on, () => clearTimeout(toastTimer));
      for (const off of ['mouseleave', 'focusout']) t.addEventListener(off, gone);
    }
    document.body.append(t);
    gone();
  }

  /* A text on the clipboard, and beside it the same as HTML (a table, for a
     document) when there is one: whether the browser took it. */
  async function toClipboard(text, html = null) {
    const nc = navigator.clipboard;
    try {
      if (html && nc && nc.write && root.ClipboardItem) {
        await nc.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
        return true;
      }
      if (!html && nc && nc.writeText) { await nc.writeText(text); return true; }
    } catch (e) { /* refused: the old way, whose event takes both */ }
    const was = document.activeElement;
    const ta = el('textarea', { style: { position: 'fixed', left: '-9999px' } });
    ta.value = text || ' ';
    document.body.append(ta);
    ta.select();
    const give = (ev) => {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      ev.clipboardData.setData('text/plain', text);
      if (html) ev.clipboardData.setData('text/html', html);
    };
    document.addEventListener('copy', give, true);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.removeEventListener('copy', give, true);
    ta.remove();
    if (was && was.focus) was.focus({ preventScroll: true });
    return ok;
  }

  SM.ui = Object.freeze({ menu, closeMenus, dialog, form, toast, dialogs, toClipboard, listbox, tie, picked: () => picked });
}(typeof self !== 'undefined' ? self : this));

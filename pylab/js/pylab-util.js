/* ==========================================================================
   PYLAB.HTML: SMALL HELPERS, as PL.util

   el(tag, attrs, ...children)     an element (attrs: class, style, on*,
                                   dataset, html, text, any attribute)
   Emitter                         on / off / emit
   icon(name, cls)                 an inline SVG icon (currentColor strokes)
   fileIcon(kind)                  a file's icon in a folder's list
   iconBtn(name, title, fn, opts)  a button with an icon only
   menu(x, y, items)               a context menu; items {label, kbd, title,
                                   action, disabled, checked}, '-' or {heading}
   dialog({title, body, buttons, onOpen, width})
                                   a modal; resolves with the button's value
   prompt, confirm, toast          a line asked for, a yes or no, a short note
   suggest(items, row, pick, cls)  a list of choices under a field
   store.get/set(key, value)       localStorage with JSON, never throwing
                                   (set answers whether it was kept), with
                                   store.remove(key) and store.keys(prefix)
   download(name, data, type)      a file for the person to save
   zip(entries)                    a ZIP file (a Blob) of files and folders
   bytesOf(b64), base64Of(bytes)   base64 to bytes and back
   hexOf(rgb), rgbOf(hex)          a colour [r g b] (0 to 1) and '#rrggbb'
   PHONE, isPhone()                the width at which the desktop is a phone's
   commonStart(strings, fold)      the longest start they all share
   isMac, mod(ev), modName         the platform's command key
   basename, dirname, joinPath     paths
   mstr(s), isName(s)              a text as a char vector, a bare name
   fmtBytes(n)                     a size in B, KB or MB
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
        else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
        else if (k === 'dataset') Object.assign(n.dataset, v);
        else if (k === 'html') n.innerHTML = v;
        else if (k === 'text') n.textContent = v;
        else if (v === true) n.setAttribute(k, '');
        else n.setAttribute(k, v);
      }
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid === null || kid === undefined || kid === false) continue;
      n.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return n;
  }

  class Emitter {
    constructor() { this._h = new Map(); }
    on(ev, fn) { if (!this._h.has(ev)) this._h.set(ev, new Set()); this._h.get(ev).add(fn); return () => this.off(ev, fn); }
    off(ev, fn) { const s = this._h.get(ev); if (s) s.delete(fn); }
    emit(ev, ...args) {
      const s = this._h.get(ev);
      if (!s) return;
      for (const fn of [...s]) {
        try { fn(...args); } catch (e) { console.error(e); }
      }
    }
  }

  /* Icons: 24-unit boxes, drawn in the current colour. */
  const P = {
    newscript: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M12 11v6M9 14h6"/>',
    newapp: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 8h18M6 12h6v3H6zM14 13.5h4M6 17.5h12"/>',
    findfiles: '<path d="M6 3h7l4 4v4"/><path d="M13 3v4h4"/><path d="M6 3v18h4"/><circle cx="15" cy="15.5" r="3.6"/><path d="M17.7 18.2L21 21.5"/>',
    runtime: '<path d="M3 6l8 5-8 5z" fill="currentColor" stroke="none"/><circle cx="16" cy="14" r="5.5"/><path d="M16 11v3l2 1.5M14.5 6h3"/>',
    newfunc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M13.5 10.5c-1.6-.4-2.3.6-2.5 2l-.8 5.5c-.2 1.3-1 1.8-2.2 1.5M9 13.5h4"/>',
    open: '<path d="M3 6h6l2 2h10v11H3z"/><path d="M3 10h18"/>',
    save: '<path d="M5 3h12l3 3v15H5z"/><path d="M8 3v5h8V3M8 21v-7h9v7"/>',
    saveas: '<path d="M5 3h12l3 3v8M5 3v18h8"/><path d="M8 3v5h8V3"/><path d="M15 21l1-3 5-5 2 2-5 5z"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
    download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 16v4h16v-4"/>',
    run: '<path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none"/>',
    copy: '<rect x="8" y="8" width="12" height="13" rx="1.5"/><path d="M16 8V4.5A1.5 1.5 0 0 0 14.5 3h-9A1.5 1.5 0 0 0 4 4.5v11A1.5 1.5 0 0 0 5.5 17H8"/>',
    runsec: '<path d="M4 5h9M4 9h6M4 13h9"/><path d="M13 12l8 5-8 5z" fill="currentColor" stroke="none"/>',
    runadv: '<path d="M4 5h16M4 9h10"/><path d="M8 13l7 4.5L8 22z" fill="currentColor" stroke="none"/><path d="M17 14v7"/>',
    runsel: '<path d="M3 6h7M3 10h5"/><rect x="2" y="13" width="9" height="6" rx="1"/><path d="M14 9l8 5-8 5z" fill="currentColor" stroke="none"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" stroke="none"/>',
    pause: '<rect x="6" y="5" width="4" height="14" fill="currentColor" stroke="none"/><rect x="14" y="5" width="4" height="14" fill="currentColor" stroke="none"/>',
    step: '<path d="M4 15a8 8 0 0 1 15-4"/><path d="M20 6v5h-5"/><circle cx="12" cy="20" r="1.6" fill="currentColor"/>',
    stepin: '<path d="M12 3v11M7 9l5 5 5-5"/><circle cx="12" cy="20" r="1.8" fill="currentColor"/>',
    stepout: '<path d="M12 15V4M7 9l5-5 5 5"/><circle cx="12" cy="20" r="1.8" fill="currentColor"/>',
    cont: '<path d="M5 4l10 8-10 8z" fill="currentColor" stroke="none"/><path d="M19 4v16"/>',
    quitdbg: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 9l6 6M15 9l-6 6"/>',
    bp: '<circle cx="12" cy="12" r="6" fill="currentColor" stroke="none"/>',
    bpclear: '<circle cx="12" cy="12" r="6"/><path d="M6 18L18 6"/>',
    bpoff: '<circle cx="12" cy="12" r="6"/>',
    bpcond: '<circle cx="9" cy="13" r="5" fill="currentColor" stroke="none"/><path d="M15.5 5.5a2.2 2.2 0 1 1 3 2.1c-.8.4-1 .9-1 1.6"/><path d="M17.5 12h.01"/>',
    bperr: '<path d="M8 3h8l5 5v8l-5 5H8l-5-5V8z"/><path d="M12 7.5v5.5"/><circle cx="12" cy="16.3" r="1" fill="currentColor" stroke="none"/>',
    publish: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 11h6M9 14h2.5"/><path d="M9 18.5l2.2-2.6 1.8 1.6 2-2.5"/>',
    comment: '<path d="M7 8h2M7 12h2M7 16h2"/><path d="M12 8h6M12 12h5M12 16h6"/><path d="M4 4l2 16" />',
    indent: '<path d="M4 6h16M10 10h10M10 14h10M4 18h16"/><path d="M4 9l3 3-3 3"/>',
    find: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
    goto: '<path d="M4 6h10M4 12h7M4 18h10"/><path d="M15 9l5 3-5 3z" fill="currentColor"/>',
    clear: '<path d="M4 20h16"/><path d="M7 16l9-12 4 3-9 12H7z"/>',
    clearws: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 9l6 6M15 9l-6 6"/>',
    variable: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 10h18M9 5v14M15 5v14"/>',
    import: '<path d="M4 4h10l4 4v12H4z"/><path d="M12 10v7M9 14l3 3 3-3"/>',
    savews: '<path d="M5 3h12l3 3v15H5z"/><path d="M8 13h8M8 17h8M8 3v5h8V3"/>',
    layout: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M9 4v16M9 12h12"/>',
    prefs: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7V14"/><circle cx="12" cy="17.2" r="0.6" fill="currentColor"/>',
    examples: '<path d="M4 5h7v14H4zM13 5h7v14h-7z"/><path d="M6 8h3M6 11h3M15 8h3M15 11h3"/>',
    python: '<path d="M12 3c-4 0-4 1.5-4 3v2h5v1H6c-2 0-3 1.5-3 4s1 4 3 4h2v-2.5c0-1.5 1-2.5 2.5-2.5h4c1.5 0 2.5-1 2.5-2.5V6c0-1.5-1-3-5-3z"/><circle cx="10" cy="5.5" r="0.7" fill="currentColor"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    fwd: '<path d="M9 5l7 7-7 7"/>',
    up: '<path d="M12 19V6M6 11l6-6 6 6"/>',
    browse: '<path d="M3 6h6l2 2h10v11H3z"/><path d="M12 12v4M10 14h4"/>',
    undo: '<path d="M8 5L3.5 9.5 8 14"/><path d="M4 9.5h9.5a5.5 5.5 0 0 1 0 11H9"/>',
    redo: '<path d="M16 5l4.5 4.5L16 14"/><path d="M20 9.5h-9.5a5.5 5.5 0 0 0 0 11H15"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    down: '<path d="M5 9l7 7 7-7"/>',
    more: '<circle cx="12" cy="5.5" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="18.5" r="1.4" fill="currentColor"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    minimize: '<path d="M5 12h14"/>',
    zoomin: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5M8 10.5h5M10.5 8v5"/>',
    zoomout: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5M8 10.5h5"/>',
    pan: '<path d="M12 3v18M3 12h18"/><path d="M12 3l-2.5 2.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5"/>',
    rotate: '<path d="M4 12a8 4 0 1 0 8-4"/><path d="M12 4v8M9 6l3-2 3 2"/>',
    datatip: '<path d="M4 4h12v9H9l-3 3v-3H4z"/><circle cx="19" cy="19" r="2" fill="currentColor"/>',
    editplot: '<path d="M5 3l12.5 8.2-5.6 1.1 3.3 6.4-2.4 1.2-3.3-6.4L5 17.6z"/>',
    inspector: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 9h18M7 13h3M7 16.5h3M12.5 13H17M12.5 16.5H17"/>',
    home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/>',
    image: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><circle cx="9" cy="10" r="1.8"/><path d="M3 17l6-5 4 3 3-2 5 4"/>',
    dock: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 9h18"/><rect x="6" y="12" width="8" height="5" fill="currentColor" stroke="none"/>',
    undock: '<rect x="3" y="7" width="13" height="13" rx="1.5"/><path d="M8 3h13v13"/>',
    legend: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M6 9h4M6 14h4"/><path d="M12 9h6M12 14h6" stroke-width="1"/>',
    grid: '<rect x="3" y="3" width="18" height="18"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18" stroke-width="1"/>',
    colorbar: '<rect x="14" y="3" width="5" height="18"/><path d="M4 20l4-8 3 4"/>',
    full: '<path class="pl-full-on" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    folder: '<path d="M3 6h6l2 2h10v11H3z" fill="currentColor" fill-opacity="0.15"/>',
    mfile: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M8.5 16v-5l2.5 3 2.5-3v5" stroke-width="1.4"/>',
    matfile: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><rect x="8.5" y="11" width="7" height="6" stroke-width="1.3"/><path d="M8.5 14h7M12 11v6" stroke-width="1.1"/>',
    textfile: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 12h6M9 15h6M9 18h4" stroke-width="1.3"/>',
    file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
    figure: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M6 16l4-5 3 3 5-6"/>',
    // plot gallery
    g_plot: '<path d="M3 20h18M3 20V4"/><path d="M4 16c3-9 5-9 8-2s5 7 8-6" />',
    g_scatter: '<path d="M3 20h18M3 20V4"/><circle cx="7" cy="14" r="1.3" fill="currentColor"/><circle cx="10" cy="9" r="1.3" fill="currentColor"/><circle cx="14" cy="12" r="1.3" fill="currentColor"/><circle cx="17" cy="6" r="1.3" fill="currentColor"/><circle cx="12" cy="16" r="1.3" fill="currentColor"/>',
    g_bar: '<path d="M3 20h18"/><rect x="5" y="11" width="3" height="9" fill="currentColor" fill-opacity="0.35"/><rect x="10" y="6" width="3" height="14" fill="currentColor" fill-opacity="0.35"/><rect x="15" y="13" width="3" height="7" fill="currentColor" fill-opacity="0.35"/>',
    g_hist: '<path d="M3 20h18"/><path d="M4 20v-4h3v-6h3V5h3v4h3v6h3v5" fill="currentColor" fill-opacity="0.25"/>',
    g_area: '<path d="M3 20h18M3 20V4"/><path d="M4 18l4-6 4 2 4-7 4 3v10H4z" fill="currentColor" fill-opacity="0.3"/>',
    g_stairs: '<path d="M3 20h18M3 20V4"/><path d="M4 17h4v-4h4v3h4V8h4"/>',
    g_stem: '<path d="M3 20h18"/><path d="M6 20v-8M10 20V7M14 20v-5M18 20V9"/><circle cx="6" cy="12" r="1.4"/><circle cx="10" cy="7" r="1.4"/><circle cx="14" cy="15" r="1.4"/><circle cx="18" cy="9" r="1.4"/>',
    g_surf: '<path d="M3 15l6-4 6 3 6-4M3 15l4 4 6-3 8 2M9 11l4 5M15 14l6 4" />',
    g_mesh: '<path d="M3 14l6-4 6 3 6-4M3 14l5 5 6-3 7 2M9 10l5 6M15 13l6 5M6 12l5 5M12 11.5l5 5.5" stroke-width="1"/>',
    g_contour: '<ellipse cx="12" cy="12" rx="9" ry="7"/><ellipse cx="12" cy="12" rx="5.5" ry="4"/><ellipse cx="12" cy="12" rx="2" ry="1.4"/>',
    g_image: '<rect x="3" y="3" width="6" height="6" fill="currentColor" fill-opacity="0.2"/><rect x="9" y="3" width="6" height="6" fill="currentColor" fill-opacity="0.6"/><rect x="15" y="3" width="6" height="6" fill="currentColor" fill-opacity="0.35"/><rect x="3" y="9" width="6" height="6" fill="currentColor" fill-opacity="0.7"/><rect x="9" y="9" width="6" height="6" fill="currentColor" fill-opacity="0.1"/><rect x="15" y="9" width="6" height="6" fill="currentColor" fill-opacity="0.5"/><rect x="3" y="15" width="6" height="6" fill="currentColor" fill-opacity="0.4"/><rect x="9" y="15" width="6" height="6" fill="currentColor" fill-opacity="0.8"/><rect x="15" y="15" width="6" height="6" fill="currentColor" fill-opacity="0.25"/>',
    g_pie: '<circle cx="12" cy="12" r="8"/><path d="M12 12V4M12 12l7 4"/><path d="M12 12V4a8 8 0 0 1 7 12z" fill="currentColor" fill-opacity="0.3"/>',
    g_plot3: '<path d="M4 18l6-3V5M10 15l10 3"/><path d="M6 14c4-6 7 4 12-4" />',
  };

  function icon(name, cls) {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none');
    s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.6');
    s.setAttribute('stroke-linecap', 'round');
    s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    if (cls) s.setAttribute('class', cls);
    s.innerHTML = P[name] || '';
    return s;
  }

  /* A file's picture in a folder's list, by the kind the engine's list_dir gives it ('up': the folder above). */
  const FILE_ICONS = { folder: 'folder', up: 'up', mfile: 'mfile', mat: 'matfile', fig: 'figure', text: 'textfile', image: 'image' };
  const fileIcon = (kind) => icon(FILE_ICONS[kind] || 'file', 'pl-ficon');

  /* A button with an icon only, its title both its tooltip and its name; fn(button, event) on a click.
     opts: cls (classes of its own), iconCls (the icon's), pressed (a toggle: its state), disabled. */
  function iconBtn(name, title, fn, { cls, iconCls, pressed, disabled } = {}) {
    const b = el('button', { class: cls ? `pl-iconbtn ${cls}` : 'pl-iconbtn', type: 'button', title, 'aria-label': title,
      'aria-pressed': pressed == null ? null : String(!!pressed), disabled: !!disabled }, icon(name, iconCls));
    if (fn) b.addEventListener('click', (ev) => fn(b, ev));
    return b;
  }

  /* ---- menus ----------------------------------------------------------------- */
  let openMenu = null;

  function closeMenu() {
    if (openMenu) {
      openMenu.remove();
      openMenu = null;
      document.removeEventListener('pointerdown', onAway, true);
      document.removeEventListener('keydown', onMenuKey, true);
    }
  }

  function onAway(ev) {
    if (openMenu && !openMenu.contains(ev.target)) closeMenu();
  }

  function onMenuKey(ev) {
    if (!openMenu) return;
    const items = [...openMenu.querySelectorAll('button:not(:disabled)')];
    const i = items.indexOf(document.activeElement);
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeMenu(); }
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); (items[i + 1] || items[0])?.focus(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); (items[i - 1] || items[items.length - 1])?.focus(); }
  }

  function menu(x, y, items) {
    closeMenu();
    const m = el('div', { class: 'pl-menu', role: 'menu' });
    for (const it of items) {
      if (!it) continue;
      if (it === '-') { m.append(el('hr')); continue; }
      if (it.heading) { m.append(el('div', { class: 'pl-menu-label' }, it.heading)); continue; }
      const b = el('button', { role: 'menuitem', disabled: !!it.disabled, type: 'button', title: it.title },
        it.checked !== undefined ? el('span', { class: 'chk' }, it.checked ? '✓' : '') : null,
        el('span', null, it.label), it.kbd ? el('span', { class: 'kbd' }, it.kbd) : null);
      b.addEventListener('click', () => { closeMenu(); if (it.action) it.action(); });
      m.append(b);
    }
    document.body.append(m);
    const r = m.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    m.style.left = `${Math.max(4, Math.min(x, vw - r.width - 4))}px`;
    m.style.top = `${Math.max(4, Math.min(y, vh - r.height - 4))}px`;
    openMenu = m;
    setTimeout(() => {
      document.addEventListener('pointerdown', onAway, true);
      document.addEventListener('keydown', onMenuKey, true);
    }, 0);
    m.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
    return m;
  }

  /* ---- dialogs ---------------------------------------------------------------------- */
  /* onOpen(body, submit) once it is shown: submit() answers as the primary button does (a double-click on a
     list's row, a choice made in the body). */
  /* The dialogs open now, the last over the others: keys go to that one alone. */
  const dialogs = [];

  function dialog({ title, body, buttons = [{ label: 'OK', value: true, primary: true }], onOpen, width }) {
    return new Promise((resolve) => {
      const back = el('div', { class: 'pl-modal-back' });
      // (what had the keyboard has it again when the dialog goes, unless what follows takes it elsewhere)
      const had = document.activeElement;
      const box = el('div', { class: 'pl-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
      if (width) box.style.width = `min(${width}px, calc(100vw - 32px))`;
      const bodyEl = el('div', { class: 'pl-dbody' }, body);
      const foot = el('div', { class: 'pl-dfoot' });
      const done = (v) => {
        back.remove();
        const i = dialogs.indexOf(back);
        if (i >= 0) dialogs.splice(i, 1);
        document.removeEventListener('keydown', onKey, true);
        const now = document.activeElement;
        if ((!now || now === document.body) && had && had !== document.body && had.isConnected) had.focus({ preventScroll: true });
        resolve(v);
      };
      const answer = (b) => done(typeof b.value === 'function' ? b.value(bodyEl) : b.value);
      const primary = buttons.find((b) => b.primary);
      const submit = () => { if (primary) answer(primary); };
      for (const b of buttons) {
        const btn = el('button', { class: `pl-btn${b.primary ? ' is-primary' : ''}`, type: 'button' }, b.label);
        btn.addEventListener('click', () => answer(b));
        foot.append(btn);
      }
      const onKey = (ev) => {
        if (dialogs[dialogs.length - 1] !== back) return;
        // Tab goes round in the dialog, not on to the page under it
        if (ev.key === 'Tab') {
          const all = [...box.querySelectorAll('input, select, textarea, button, a[href], [tabindex="0"]')].filter((x) => !x.disabled && x.offsetParent);
          const at = all.indexOf(document.activeElement);
          if (all.length && (at < 0 || at === (ev.shiftKey ? 0 : all.length - 1))) { ev.preventDefault(); all[ev.shiftKey ? all.length - 1 : 0].focus(); }
          return;
        }
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); done(null); }
        if (ev.key === 'Enter' && ev.target.tagName !== 'TEXTAREA' && ev.target.tagName !== 'BUTTON' && primary) { ev.preventDefault(); submit(); }
      };
      document.addEventListener('keydown', onKey, true);
      box.append(el('header', null, el('span', null, title)), bodyEl, foot);
      back.append(box);
      document.body.append(back);
      dialogs.push(back);
      if (onOpen) onOpen(bodyEl, submit);
      const f = bodyEl.querySelector('input, select, textarea') || foot.querySelector('.is-primary');
      if (f) setTimeout(() => { f.focus(); if (f.select) f.select(); }, 0);
    });
  }

  function prompt(title, label, value = '') {
    return dialog({
      title,
      body: el('label', null, label, el('input', { type: 'text', value, spellcheck: 'false', autocomplete: 'off' })),
      buttons: [{ label: 'Cancel', value: null }, { label: 'OK', primary: true, value: (b) => b.querySelector('input').value }],
    });
  }

  function confirm(title, text, ok = 'OK') {
    return dialog({ title, body: el('p', { style: { margin: 0 } }, text), buttons: [{ label: 'Cancel', value: false }, { label: ok, primary: true, value: true }] });
  }

  let toastTimer = 0;
  function toast(text, ms = 2600) {
    document.querySelector('.pl-toast')?.remove();
    const t = el('div', { class: 'pl-toast', role: 'status' }, text);
    document.body.append(t);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), ms);
  }

  const store = {
    get(key, dflt) {
      try {
        const v = localStorage.getItem(`pylab.${key}`);
        return v === null ? dflt : JSON.parse(v);
      } catch (e) { return dflt; }
    },
    // (false when the browser did not keep it: its storage full, or shut to the page)
    set(key, value) {
      try { localStorage.setItem(`pylab.${key}`, JSON.stringify(value)); return true; } catch (e) { return false; }
    },
    remove(key) {
      try { localStorage.removeItem(`pylab.${key}`); } catch (e) { /* blocked */ }
    },
    // the keys that start with prefix (as get and set take them)
    keys(prefix = '') {
      const out = [];
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(`pylab.${prefix}`)) out.push(k.slice(6));
        }
      } catch (e) { /* blocked */ }
      return out;
    },
  };

  function download(name, data, type = 'application/octet-stream') {
    const blob = data instanceof Blob ? data : new Blob([data], { type });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  /* ---- a ZIP file ---------------------------------------------------------------------- */
  let crcTable = null;
  function crc32(u8) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        crcTable[n] = c >>> 0;
      }
    }
    let c = 0xffffffff;
    for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  /* Bytes deflated (with no wrapper, as a ZIP file holds them), or null where the browser has no CompressionStream for it. */
  async function deflateRaw(u8) {
    if (typeof CompressionStream !== 'function') return null;
    try {
      const cs = new CompressionStream('deflate-raw');
      const w = cs.writable.getWriter();
      w.write(u8).catch(() => {});
      w.close().catch(() => {});
      return new Uint8Array(await new Response(cs.readable).arrayBuffer());
    } catch (e) { return null; }
  }

  /* A ZIP file, as a Blob, of entries [{ name, data, time }]: name a path with / between its parts (one that
     ends in / is a folder, with no data), data a Uint8Array, time a Date. A file is deflated where that makes
     it smaller and the browser can, and stored as it is otherwise. Names are written as UTF-8. Its limits are
     the plain format's (no ZIP64): 65,535 entries, and 4 GB for a file and for all of them; past those it throws. */
  async function zip(entries) {
    if (entries.length > 65535) throw new Error('a ZIP file holds 65,535 files and folders at most');
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    for (const e of entries) {
      const name = enc.encode(e.name);
      const folder = e.name.endsWith('/');
      const data = folder ? new Uint8Array(0) : e.data;
      const crc = crc32(data);
      const packed = data.length > 20 ? await deflateRaw(data) : null;
      const body = packed && packed.length < data.length ? packed : data;
      const method = body === data ? 0 : 8;
      const t = e.time instanceof Date && !Number.isNaN(e.time.getTime()) ? e.time : new Date();
      // (the format's clock begins in 1980)
      const dosTime = (t.getHours() << 11) | (t.getMinutes() << 5) | (t.getSeconds() >> 1);
      const dosDate = ((Math.max(1980, t.getFullYear()) - 1980) << 9) | ((t.getMonth() + 1) << 5) | t.getDate();
      if (offset + body.length + name.length + 30 > 0xfffffff0 || data.length > 0xfffffff0) throw new Error('a ZIP file holds 4 GB at most');
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0800, true);
      local.setUint16(8, method, true);
      local.setUint16(10, dosTime, true);
      local.setUint16(12, dosDate, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, body.length, true);
      local.setUint32(22, data.length, true);
      local.setUint16(26, name.length, true);
      local.setUint16(28, 0, true);
      const head = new DataView(new ArrayBuffer(46));
      head.setUint32(0, 0x02014b50, true);
      head.setUint16(4, 20, true);
      head.setUint16(6, 20, true);
      head.setUint16(8, 0x0800, true);
      head.setUint16(10, method, true);
      head.setUint16(12, dosTime, true);
      head.setUint16(14, dosDate, true);
      head.setUint32(16, crc, true);
      head.setUint32(20, body.length, true);
      head.setUint32(24, data.length, true);
      head.setUint16(28, name.length, true);
      head.setUint32(38, folder ? 0x10 : 0, true);
      head.setUint32(42, offset, true);
      parts.push(local.buffer, name, body);
      central.push(head.buffer, name);
      offset += 30 + name.length + body.length;
    }
    const size = central.reduce((n, b) => n + b.byteLength, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, size, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
  }

  /* A list of choices under a field (Tab in the Command Window, the Help view's search), the first one chosen:
     row(item) makes an item's row; pick(item) runs on a press of one, the field keeping the focus. The list's
     move(d) chooses the next (1) or the one before (-1), chosen() is the item chosen, close() takes it away.
     The caller places it (list.box). */
  function suggest(items, row, pick, cls) {
    const box = el('div', { class: cls ? `pl-complete ${cls}` : 'pl-complete', role: 'listbox' });
    items.forEach((it, i) => {
      const r = row(it);
      r.setAttribute('role', 'option');
      if (i === 0) r.classList.add('is-sel');
      r.addEventListener('mousedown', (ev) => { ev.preventDefault(); pick(it); });
      box.append(r);
    });
    document.body.append(box);
    const list = {
      box,
      items,
      sel: 0,
      move(d) {
        const rows = box.children;
        rows[list.sel].classList.remove('is-sel');
        list.sel = (list.sel + d + rows.length) % rows.length;
        rows[list.sel].classList.add('is-sel');
        rows[list.sel].scrollIntoView({ block: 'nearest' });
      },
      chosen: () => items[list.sel],
      close: () => box.remove(),
    };
    return list;
  }

  /* The longest start every one of strings has (as the first has it), letter case aside when fold. */
  function commonStart(strings, fold = false) {
    const key = (s) => (fold ? s.toLowerCase() : s);
    let common = strings.length ? strings[0] : '';
    for (const s of strings) while (!key(s).startsWith(key(common))) common = common.slice(0, -1);
    return common;
  }

  /* Base64 to its bytes, and bytes (a Uint8Array) to base64: by pieces, which String.fromCharCode takes as
     arguments (all of a large file at once runs past the stack). */
  function bytesOf(b64) {
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  function base64Of(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }

  /* A colour [r g b] of values 0 to 1 as '#rrggbb' (each value kept within 0 and 1), and back. */
  const hexOf = (rgb) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
  const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

  /* At this width and below the desktop is laid out for a phone (the groups stacked, the page scrolling). */
  const PHONE = '(max-width: 760px)';
  const isPhone = () => typeof matchMedia === 'function' && matchMedia(PHONE).matches;

  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const mod = (ev) => (isMac ? ev.metaKey : ev.ctrlKey);
  const modName = isMac ? '⌘' : 'Ctrl+';

  function basename(p) { return p.slice(p.lastIndexOf('/') + 1); }
  function dirname(p) { const i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); }
  function joinPath(a, b) { if (b.startsWith('/')) return b; return `${a.replace(/\/+$/, '')}/${b}`; }

  /* A text as a char vector of the language ('it''s'), for a command the
     page writes; null when it holds a control character, which a char
     vector cannot hold. File names and paths go into commands only this way,
     and as a bare name only when isName: what comes from a file never
     becomes code. */
  function mstr(s) {
    return /[\u0000-\u001f\u007f]/.test(s) ? null : `'${s.replace(/'/g, "''")}'`;
  }
  const isName = (s) => /^[A-Za-z][A-Za-z0-9_]*$/.test(s);

  function fmtBytes(n) {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1024 / 1024).toFixed(1)} MB`;
  }

  PL.util = {
    el, Emitter, icon, fileIcon, iconBtn, menu, closeMenu, dialog, prompt, confirm, toast, suggest, store, download, zip,
    bytesOf, base64Of, hexOf, rgbOf, PHONE, isPhone, commonStart, isMac, mod, modName, basename, dirname, joinPath, mstr, isName, fmtBytes,
  };
})(window);

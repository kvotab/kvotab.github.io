/* ==========================================================================
   PYLAB.HTML: SMALL HELPERS, as PL.util

   el(tag, attrs, ...children)     an element (attrs: class, style, on*,
                                   dataset, html, text, any attribute)
   setText(node, text)             a text written again where it may be pressed
   guardUndo(field)                the browser's undo kept from texts put in at once
   plainSpaces(field)              two spaces typed kept from becoming a full stop
   Emitter                         on / off / emit
   icon(name, cls)                 an inline SVG icon (currentColor strokes)
   fileIcon(kind)                  a file's icon in a folder's list
   iconBtn(name, title, fn, opts)  a button with an icon only
   say(text)                       what a screen reader is to say
   downLabel(label)                a button's label whose ▾ is only seen
   tabKeys(row, more)              a row of tabs gone through by the keys
   atRow(box, row)                 the row of a grid or a list that the keys are at
   menuAt(ev, row)                 where a menu asked for in such a box opens
   menu(x, y, items, label)        a context menu; items {label, kbd, title,
                                   action, disabled, checked}, '-' or {heading}
   byFinger(ev)                    whether a press is a finger's (or a pen's)
   takePress(ev, win)              the press by which a window is moved, kept from the browser
   holdPresses()                   a finger held still made into a right-click
   watchHands()                    what is used, the keys, the mouse or a finger, noted for the menus; keys that an
                                   input method takes kept from the page
   menuPress()                     what opens a menu here, in words
   giveBack(had, other)            the keyboard back to what had it before a window that is gone
   dialog({title, body, buttons, onOpen, width, first})
                                   a modal; resolves with the button's value
   prompt, confirm, toast          a line asked for, a yes or no, a short note
   suggest(items, row, pick, o)    a list of choices under a field
   store.get/set(key, value)       localStorage with JSON, never throwing
                                   (set answers whether it was kept), with
                                   store.remove(key) and store.keys(prefix)
   download(name, data, type)      a file for the person to save
   zip(entries)                    a ZIP file (a Blob) of files and folders
   png(w, h, rgba, packed)         a PNG file (its bytes) of a picture's pixels
   canvasTrue()                    whether a picture drawn here is read back as it is
   bytesOf(b64), base64Of(bytes)   base64 to bytes and back
   hexOf(rgb), rgbOf(hex)          a colour [r g b] (0 to 1) and '#rrggbb'
   PHONE, isPhone()                the window in which the desktop is a phone's
   byTouch()                       a finger is the pointer: the device has its own keyboard come up for a field
   keepScale()                     the page not enlarged by Safari at a field
   aboveKeys(boxOf)                what is typed at kept above a phone's keyboard,
   watchKeys(lineOf)               at once, and as the keyboard comes up
   restKeys(win)                   the keyboard put away under a window that covers what is typed at
   commonStart(strings, fold)      the longest start they all share
   isMac, mod(ev), modName         the platform's command key
   basename, dirname, joinPath     paths
   mstr(s), isName(s)              a text as a char vector, a bare name
   fmtBytes(n)                     a size in B, KB, MB or GB
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});

  /* What a phone's keyboard does to a text of its own accord: a capital first, words put right, a contact offered. Here
     names, numbers and code are typed, in the desktop's fields as in a program's: they stay as they are typed. */
  const AS_TYPED = { autocapitalize: 'off', autocorrect: 'off', autocomplete: 'off' };

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    if (tag === 'input' || tag === 'textarea') attrs = Object.assign({}, AS_TYPED, attrs);
    // (code stays code when a reader has the browser translate the page; so do names and values, where translate is 'no')
    if (tag === 'pre' || tag === 'code') n.translate = false;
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

  /* The text of a button, a tab or a title that is written again as things change: only when it is another,
     and into the node that is there. Safari gives a button no click when the text under the pointer was put
     in anew while it was held down (a field just left has a callback; a program draws in a loop). */
  function setText(node, text) {
    const t = node.firstChild, want = String(text ?? '');
    if (!t || t.nodeType !== 3 || t.nextSibling) node.textContent = want;
    else if (t.data !== want) t.data = want;
  }

  /* The browser's undo and redo in a field that also gets whole texts from the page (a line recalled in the
     Command Window, an edit the Editor puts in at once). The steps a browser has from before such a text are
     of another one, and applied to it they garble it. So undo goes back to the text put in, redo as far as
     undo went, and no further. Such a text is noticed by itself: the field no longer holds what the browser's
     last edit left. look() says so before an edit by execCommand, which tells the page only afterwards.
     To be asked for after the field's own listeners: an undo that one of them makes itself is not the browser's. */
  function guardUndo(field) {
    let left = field.value, put = left, typed = false, undone = false, over = 0;
    const look = () => { if (field.value !== left) { left = put = field.value; typed = undone = false; over = 0; } };
    // by the keys the browser's undo does not begin
    field.addEventListener('keydown', (ev) => {
      const z = mod(ev) && !ev.altKey && (ev.key === 'z' || ev.key === 'Z');
      const y = !isMac && ev.ctrlKey && !ev.altKey && !ev.shiftKey && (ev.key === 'y' || ev.key === 'Y');
      if ((!z && !y) || ev.defaultPrevented) return;
      look();
      if (y || ev.shiftKey ? !undone : !typed) ev.preventDefault();
    });
    // by its menu it does: Safari then holds the step it was refused as one undone, and has it first at a redo
    field.addEventListener('beforeinput', (ev) => {
      look();
      if (ev.inputType === 'historyUndo' && !typed) { ev.preventDefault(); over += 1; }
      if (ev.inputType === 'historyRedo' && (over || !undone)) { ev.preventDefault(); over = Math.max(0, over - 1); }
    });
    field.addEventListener('input', (ev) => {
      if (!ev.inputType) return;       // (the page's own event)
      left = field.value;
      if (ev.inputType === 'historyUndo') { undone = true; typed = left !== put; return; }
      typed = true;
      if (ev.inputType !== 'historyRedo') { undone = false; over = 0; }
    });
    return { look };
  }

  /* Two spaces typed are two spaces in a program. The keyboard of a phone, and a Mac's where its settings say so, makes
     a full stop and a space of them: it puts one in place of the space before, which no key does (a full stop typed over
     a space that was marked comes as insertText, and alone). */
  function plainSpaces(field) {
    field.addEventListener('beforeinput', (ev) => {
      const both = ev.data === '. ' && /^insert(Replacement)?Text$/.test(ev.inputType);
      if (!both && !(ev.data === '.' && ev.inputType === 'insertReplacementText')) return;
      const { selectionStart: a, selectionEnd: b } = field;
      if (field.value.slice(a, b) !== ' ') return;
      ev.preventDefault();
      field.setSelectionRange(b, b);
      // (where the full stop comes alone, the space comes after it by itself)
      if (both) document.execCommand('insertText', false, ' ');
    });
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
    beside: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M12.5 4v16"/><path d="M5.5 8h4.5M5.5 11.5h3M5.5 15h4"/><path d="M15 9.5h3.5"/><path d="M14.8 17l1.6-3 1.2 1.6 1.4-2.6"/>',
    publish: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 11h6M9 14h2.5"/><path d="M9 18.5l2.2-2.6 1.8 1.6 2-2.5"/>',
    rename: '<path d="M9 7H4.5A1.5 1.5 0 0 0 3 8.5v7A1.5 1.5 0 0 0 4.5 17H9M15 7h4.5A1.5 1.5 0 0 1 21 8.5v7a1.5 1.5 0 0 1-1.5 1.5H15"/><path d="M12 4v16M9.8 4h4.4M9.8 20h4.4"/><path d="M6 12h2.5" stroke-width="1.4"/>',
    comment: '<path d="M7 8h2M7 12h2M7 16h2"/><path d="M12 8h6M12 12h5M12 16h6"/><path d="M4 4l2 16" />',
    indent: '<path d="M4 6h16M10 10h10M10 14h10M4 18h16"/><path d="M4 9l3 3-3 3"/>',
    compare: '<path d="M4 4h6v16H4zM14 4h6v16h-6z"/><path d="M6 8h2M6 11.5h2M16 8h2M16 15h2" stroke-width="1.3"/>',
    openfolder: '<path d="M3 19V6h6l2 2h8v3"/><path d="M3 19l3.2-8H22l-3.2 8z" fill="currentColor" fill-opacity="0.15"/>',
    computer: '<rect x="4.5" y="5" width="15" height="10.5" rx="1.2"/><path d="M2.5 19h19"/>',
    storage: '<ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6"/><path d="M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/>',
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
    fold: '<path d="M6 15l6-6 6 6"/>',
    recent: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2.5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.7" r="0.7" fill="currentColor"/>',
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
     opts: cls (classes of its own), iconCls (the icon's), pressed (a toggle: its state), disabled, menu (it opens one). */
  function iconBtn(name, title, fn, { cls, iconCls, pressed, disabled, menu: opens } = {}) {
    const b = el('button', { class: cls ? `pl-iconbtn ${cls}` : 'pl-iconbtn', type: 'button', title, 'aria-label': title,
      'aria-pressed': pressed == null ? null : String(!!pressed), 'aria-haspopup': opens ? 'menu' : null, disabled: !!disabled }, icon(name, iconCls));
    if (fn) b.addEventListener('click', (ev) => fn(b, ev));
    return b;
  }

  /* ---- for the ear ----------------------------------------------------------- */
  /* What a screen reader is to say: what is seen but that it would pass over, as a note that comes and goes, what a
     program wrote, the name that Tab completed. It goes into a box out of sight that is in the page from the start (one that
     comes with its text in it is not read), each time as a block of its own, so that only what is new is read. What comes
     within a moment goes in together, and what comes twice in it once, where it came last: of two put in one after the other a
     reader says the first twice, or not at all. */
  const SAID_MS = 9000;           // how long a text stays there: it is for the ear, not to be come upon in the page
  let ear = null, toSay = [];
  function listen() {
    if (!ear) { ear = el('div', { class: 'pl-sr pl-ear', 'aria-live': 'polite' }); document.body.append(ear); }
    return ear;
  }
  function say(text) {
    const t = String(text ?? '').trim();
    if (!t) return;
    const waits = toSay.length > 0;
    toSay = [...toSay.filter((s) => s !== t), t];
    if (waits) return;
    listen();
    setTimeout(() => {
      const said = el('div', null, toSay.join('\n'));
      toSay = [];
      ear.append(said);
      setTimeout(() => said.remove(), SAID_MS);
    }, 50);
  }

  /* A button's label that ends in ▾, the sign that it opens a menu: the sign is only seen (the button's aria-haspopup says it). */
  const downLabel = (label) => (/ ▾$/.test(label) ? [label.slice(0, -2), el('span', { 'aria-hidden': 'true' }, ' ▾')] : label);

  /* A row of tabs by the keys, as other rows of tabs have them: Left and Right go along it (Home and End to its ends), Enter or
     the space bar opens the tab, and Delete closes it where it can be closed. Only one of its tabs is among what the Tab key
     goes to. o.close(tab) closes one. */
  function tabKeys(row, o = {}) {
    row.addEventListener('keydown', (ev) => {
      const tab = ev.target;
      if (tab.getAttribute('role') !== 'tab' || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const all = [...row.querySelectorAll('[role=tab]')], i = all.indexOf(tab), n = all.length;
      const to = { ArrowLeft: all[(i + n - 1) % n], ArrowRight: all[(i + 1) % n], Home: all[0], End: all[n - 1] }[ev.key];
      if (to) { ev.preventDefault(); to.focus({ focusVisible: true }); if (o.along) o.along(to); }
      // (a button is pressed by the browser)
      else if ((ev.key === 'Enter' || ev.key === ' ') && tab.tagName !== 'BUTTON') { ev.preventDefault(); tab.click(); }
      else if (ev.key === 'Delete' && o.close) { ev.preventDefault(); o.close(tab); }
    });
  }

  /* ---- menus ----------------------------------------------------------------- */
  let openMenu = null;
  let menuFrom = null;            // what had the keyboard when the menu opened

  /* What had the keyboard has it again, before what was chosen is done (which may take it elsewhere). Not a text field
     after a finger's press: a phone would bring its keyboard up for it. */
  function closeMenu() {
    if (!openMenu) return;
    const m = openMenu, had = menuFrom, now = document.activeElement;
    openMenu = menuFrom = null;
    if (had && had.hasAttribute('aria-expanded') && had.getAttribute('aria-haspopup') === 'menu') had.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onAway, true);
    document.removeEventListener('keydown', onMenuKey, true);
    const lost = !now || now === document.body || m.contains(now);
    if (lost && had && had !== document.body && had.isConnected && !(lastBy === 'finger' && had.matches('input, textarea'))) had.focus({ preventScroll: true, focusVisible: lastBy === 'keys' });
    m.remove();
  }

  function onAway(ev) {
    if (openMenu && !openMenu.contains(ev.target)) closeMenu();
  }

  function onMenuKey(ev) {
    if (!openMenu) return;
    const items = [...openMenu.querySelectorAll('button:not(:disabled)')];
    const i = items.indexOf(document.activeElement);
    const to = (b) => { ev.preventDefault(); b?.focus({ focusVisible: true }); };
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeMenu(); }
    else if (ev.key === 'ArrowDown') to(items[i + 1] || items[0]);
    else if (ev.key === 'ArrowUp') to(items[i - 1] || items[items.length - 1]);
    else if (ev.key === 'Home') to(items[0]);
    else if (ev.key === 'End') to(items[items.length - 1]);
    // (Tab goes on from where the menu was opened, not into the page behind it)
    else if (ev.key === 'Tab') { ev.preventDefault(); ev.stopPropagation(); closeMenu(); }
    // a letter: the next line that begins with it
    else if (ev.key.length === 1 && /\S/.test(ev.key) && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      ev.stopPropagation();
      const k = ev.key.toLowerCase(), first = (b) => (b.querySelector('span:not(.chk)') || b).textContent.toLowerCase().startsWith(k);
      to([...items.slice(i + 1), ...items.slice(0, i + 1)].find(first));
    }
  }

  /* What was used last, the keys, the mouse or a finger. A menu opened by keys shows which of its lines has them; one
     opened by a finger or the mouse shows none yet (Firefox would, when the text it was opened from had the keyboard). */
  let lastBy = 'mouse';
  function watchHands() {
    window.addEventListener('keydown', (ev) => {
      lastBy = 'keys';
      // a key for a sign that is still being put together (after a dead key, as ^ and ~ are on many keyboards, or a word
      // in Japanese, whose Enter ends no line) is the browser's
      if (ev.isComposing || ev.keyCode === 229) ev.stopImmediatePropagation();
    }, true);
    window.addEventListener('pointerdown', (ev) => { lastBy = byFinger(ev) ? 'finger' : 'mouse'; }, true);
  }
  const byKeys = () => lastBy === 'keys';

  /* A grid or a list has the keyboard itself, and tells a screen reader which of its rows the keys are at (none: null). */
  function atRow(box, row) {
    if (row) box.setAttribute('aria-activedescendant', row.id); else box.removeAttribute('aria-activedescendant');
  }

  /* Where a menu asked for in such a box is to open: by the keys under the row they are at, else where it was pressed. */
  function menuAt(ev, row) {
    if (!row || !byKeys()) return [ev.clientX, ev.clientY];
    const r = row.getBoundingClientRect();
    return [r.left + 24, r.bottom];
  }

  function menu(x, y, items, label) {
    closeMenu();
    const from = document.activeElement;
    const m = el('div', { class: 'pl-menu', role: 'menu', 'aria-label': label || (from && from.getAttribute('aria-haspopup') === 'menu' && (from.getAttribute('aria-label') || from.textContent.replace(/ ▾$/, ''))) || 'Actions' });
    let into = m;                 // (what stands under a heading is a group of that name)
    for (const it of items) {
      if (!it) continue;
      if (it === '-') { into = m; m.append(el('hr')); continue; }
      if (it.heading) { into = el('div', { role: 'group', 'aria-label': it.heading }, el('div', { class: 'pl-menu-label', 'aria-hidden': 'true' }, it.heading)); m.append(into); continue; }
      const ticks = it.checked !== undefined;
      const b = el('button', { role: ticks ? 'menuitemcheckbox' : 'menuitem', 'aria-checked': ticks ? String(!!it.checked) : null, disabled: !!it.disabled, type: 'button', title: it.title },
        ticks ? el('span', { class: 'chk', 'aria-hidden': 'true' }, it.checked ? '✓' : '') : null,
        el('span', null, it.label), it.kbd ? el('span', { class: 'kbd' }, it.kbd) : null);
      b.addEventListener('click', () => { closeMenu(); if (it.action) it.action(); });
      into.append(b);
    }
    if (from && from.getAttribute('aria-haspopup') === 'menu') from.setAttribute('aria-expanded', 'true');
    document.body.append(m);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // (under the site's header, whose own menu button lies over everything)
    const head = document.querySelector('body > header');
    const least = Math.max(0, head ? head.getBoundingClientRect().bottom : 0) + 4;
    m.style.maxHeight = `${vh - least - 4}px`;
    const r = m.getBoundingClientRect();
    m.style.left = `${Math.max(4, Math.min(x, vw - r.width - 4))}px`;
    m.style.top = `${Math.max(least, Math.min(y, vh - r.height - 4))}px`;
    openMenu = m;
    menuFrom = document.activeElement;
    // (at once, not by a timer: on a busy page the next key or press is handled before it)
    document.addEventListener('pointerdown', onAway, true);
    document.addEventListener('keydown', onMenuKey, true);
    m.querySelector('button:not(:disabled)')?.focus({ preventScroll: true, focusVisible: lastBy === 'keys' });
    return m;
  }

  /* ---- a finger held still ------------------------------------------------------------ */
  const HOLD_MS = 500;            // how long it is held before it is a right-click: a phone's own time
  const HOLD_SLOP = 10;           // how far it may tremble meanwhile, in pixels
  const SAME_PRESS_MS = 1200;     // the browser's own contextmenu this soon after ours is of the same press
  const REST_MS = 400;            // how long after the finger is lifted nothing is marked
  // where a finger held still is the browser's own: text to mark and paste, a link's menu
  const HOLD_NOT = 'input, textarea, select, option, a[href]';

  // a finger, or a pen, which a screen takes as one
  const byFinger = (ev) => ev.pointerType === 'touch' || ev.pointerType === 'pen';

  /* A window moved by its title: once it has gone from the place pressed, a browser drags or marks what lies there (a
     tab, a file), and the window stops. So a mouse's press is not left to it, and the window has the keyboard as it
     would have had from the press. */
  function takePress(ev, win) {
    if (byFinger(ev)) return;
    ev.preventDefault();
    win.focus({ preventScroll: true });
  }

  /* Makes a finger held still a right-click, everywhere in the page. Android's browsers send contextmenu for it
     themselves; Safari on an iPhone or an iPad sends nothing, and what is on a right-click's menu alone (a file's
     Download, Rename and Delete, a variable's, a breakpoint's condition) could not be had there at all. What
     answers to a right-click answers to this one without knowing: a PointerEvent, and its pointerType says that
     it is a finger's.

     A listener that prevents it has opened a menu, and then the press is called off (pointercancel): what the
     finger had begun is dropped, not finished, when it is lifted; and what a browser makes of a long press itself
     (a click, a drag, a word marked with Copy and Look Up over it) is kept back until then. Where none did, the
     press goes on as it was. */
  function holdPresses() {
    let held = null;              // the finger that is down and has not moved: its number, place, target and clock
    let made = null;              // the right-click made of the last press: when, of which finger, and whether a menu came
    let rest = 0;

    const forget = () => { if (held) clearTimeout(held.clock); held = null; };
    // (Safari marks the word under a finger held as long as ours, some of them just after it is lifted)
    const resting = (on) => {
      clearTimeout(rest);
      document.documentElement.classList.toggle('pl-resting', on);
      const sel = on ? window.getSelection() : null;
      if (sel && !sel.isCollapsed) sel.removeAllRanges();
    };
    const send = (press, type, opts) => {
      const ev = new PointerEvent(type, Object.assign({ bubbles: true, composed: true, view: window, clientX: press.x, clientY: press.y,
        pointerId: press.id, pointerType: press.type, isPrimary: true }, opts));
      press.target.dispatchEvent(ev);
      return ev.defaultPrevented;
    };
    const took = (press) => { send(press, 'pointercancel'); resting(true); };

    const fire = () => {
      const press = held;
      held = null;
      // (the Editor's margin, or a list that a program changes, may be drawn anew under the finger: what is there now)
      if (!press.target.isConnected) press.target = document.elementFromPoint(press.x, press.y);
      if (!press.target || press.target.closest(HOLD_NOT)) return;
      made = { at: performance.now(), id: press.id, sending: true, taken: false };
      made.taken = send(press, 'contextmenu', { cancelable: true, button: 2 });
      made.sending = false;
      if (made.taken) took(press);
    };

    const on = {
      pointerdown(ev) {
        // (a second finger makes it a gesture of two)
        const alone = !held && ev.isPrimary;
        forget();
        made = null;
        resting(false);
        if (!byFinger(ev) || !alone || !ev.target.closest || ev.target.closest(HOLD_NOT)) return;
        held = { id: ev.pointerId, type: ev.pointerType, x: ev.clientX, y: ev.clientY, target: ev.target, clock: setTimeout(fire, HOLD_MS) };
      },
      pointermove(ev) { if (held && ev.pointerId === held.id && Math.hypot(ev.clientX - held.x, ev.clientY - held.y) > HOLD_SLOP) forget(); },
      pointerup(ev) {
        if (held && ev.pointerId === held.id) forget();
        if (made && made.taken && !made.sending && ev.pointerId === made.id) rest = setTimeout(resting, REST_MS, false);
      },
      // the browser's own takes the place of ours; after ours it is the same press again
      contextmenu(ev) {
        if (made && made.sending) return;
        if (made && performance.now() - made.at < SAME_PRESS_MS) {
          if (made.taken) { ev.preventDefault(); ev.stopImmediatePropagation(); }
          return;
        }
        const press = held;
        if (!press) return;
        forget();
        press.target = ev.target;
        made = { at: performance.now(), id: press.id, sending: false, taken: false };
        setTimeout(() => { if (made && ev.defaultPrevented) { made.taken = true; took(press); } }, 0);
      },
      // (a click by the keyboard, or by a script, has no count)
      click(ev) {
        if (!made || !made.taken || !ev.detail) return;
        made = null;
        ev.preventDefault();
        ev.stopImmediatePropagation();
      },
      dragstart(ev) { if (made && made.taken) { ev.preventDefault(); ev.stopImmediatePropagation(); } },
      // what scrolls under the finger has moved, whatever the finger did
      scroll(ev) { if (held && ev.target.contains && ev.target.contains(held.target)) forget(); },
    };
    on.pointercancel = on.pointerup;
    for (const [type, fn] of Object.entries(on)) window.addEventListener(type, fn, true);
  }

  /* What opens a thing's menu, in words that begin a sentence (by the main pointer: a laptop with a touch screen
     has a mouse as well). */
  const menuPress = () => (byTouch() ? 'Hold a finger on' : 'Right-click');

  /* ---- dialogs ---------------------------------------------------------------------- */
  /* onOpen(body, submit) once it is shown: submit() answers as the primary button does (a double-click on a
     list's row, a choice made in the body). */
  /* The dialogs open now, the last over the others: keys go to that one alone. */
  const dialogs = [];
  /* The keyboard back to what had it before a window that is gone, unless something else has taken it; other() when that is
     gone too. */
  function giveBack(had, other) {
    if (document.activeElement && document.activeElement !== document.body) return;
    if (had && had !== document.body && had.isConnected && had.getClientRects().length) had.focus({ preventScroll: true });
    else if (other) other();
  }

  let dialogNo = 0;

  /* first: what has the keyboard as it opens (else the first field, or the button that Enter presses). */
  function dialog({ title, body, buttons = [{ label: 'OK', value: true, primary: true }], onOpen, width, first }) {
    return new Promise((resolve) => {
      const back = el('div', { class: 'pl-modal-back' });
      // (what had the keyboard has it again when the dialog goes, unless what follows takes it elsewhere)
      const had = document.activeElement;
      const box = el('div', { class: 'pl-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
      if (width) box.style.width = `min(${width}px, calc(100vw - 32px))`;
      const bodyEl = el('div', { class: 'pl-dbody', id: `pl-dialog-${++dialogNo}` }, body);
      // (a question or a note is read with the title; what has fields of its own, or is long, is gone through)
      if (!bodyEl.querySelector('input, select, textarea, table, a, button') && bodyEl.textContent.length < 600) box.setAttribute('aria-describedby', bodyEl.id);
      const foot = el('div', { class: 'pl-dfoot' });
      const done = (v) => {
        back.remove();
        const i = dialogs.indexOf(back);
        if (i >= 0) dialogs.splice(i, 1);
        document.removeEventListener('keydown', onKey, true);
        giveBack(had);
        resolve(v);
      };
      const answer = (b) => { if (!b.holds || !b.holds(bodyEl)) done(typeof b.value === 'function' ? b.value(bodyEl) : b.value); };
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
        // (Enter in a list drawn here is the list's: it may open a folder)
        if (ev.key === 'Enter' && ev.target.tagName !== 'TEXTAREA' && ev.target.tagName !== 'BUTTON' && ev.target.getAttribute('role') !== 'listbox' && primary) { ev.preventDefault(); submit(); }
      };
      document.addEventListener('keydown', onKey, true);
      box.append(el('header', { role: 'presentation' }, el('span', { role: 'heading', 'aria-level': '2' }, title)), bodyEl, foot);
      back.append(box);
      document.body.append(back);
      dialogs.push(back);
      if (onOpen) onOpen(bodyEl, submit);
      const f = first || bodyEl.querySelector('input, select, textarea') || foot.querySelector('.is-primary');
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
    const t = el('div', { class: 'pl-toast' }, text);
    document.body.append(t);
    say(text);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), ms);
    return t;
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
     The caller places it (list.box). o: cls (a class of its own), field (what is typed in: it tells a screen reader which
     row is chosen), says (how an item is read, a text). */
  let listNo = 0;
  function suggest(items, row, pick, { cls, field, says } = {}) {
    const id = `pl-list-${++listNo}`;
    const box = el('div', { class: cls ? `pl-complete ${cls}` : 'pl-complete', id, role: 'listbox', 'aria-label': 'What it could be', translate: 'no' });
    const at = (i) => { if (field) field.setAttribute('aria-activedescendant', `${id}-${i}`); };
    items.forEach((it, i) => {
      const r = row(it);
      r.id = `${id}-${i}`;
      r.setAttribute('role', 'option');
      r.setAttribute('aria-selected', String(i === 0));
      if (says) r.setAttribute('aria-label', says(it));
      if (i === 0) r.classList.add('is-sel');
      r.addEventListener('mousedown', (ev) => { ev.preventDefault(); pick(it); });
      box.append(r);
    });
    document.body.append(box);
    if (field) { field.setAttribute('aria-controls', id); at(0); }
    const list = {
      box,
      items,
      sel: 0,
      move(d) {
        const rows = box.children;
        const mark = (on) => { rows[list.sel].classList.toggle('is-sel', on); rows[list.sel].setAttribute('aria-selected', String(on)); };
        mark(false);
        list.sel = (list.sel + d + rows.length) % rows.length;
        mark(true);
        at(list.sel);
        rows[list.sel].scrollIntoView({ block: 'nearest' });
      },
      chosen: () => items[list.sel],
      close: () => {
        box.remove();
        // (another list may be open for the field by now)
        if (field && field.getAttribute('aria-controls') === id) { field.removeAttribute('aria-controls'); field.removeAttribute('aria-activedescendant'); }
      },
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

  /* ---- pictures ------------------------------------------------------------------------ */
  /* A PNG file of w x h pixels, red, green, blue and opacity a byte each, from the top. packed: its rows, a zero byte
     before each (pngRows), deflated as zlib does; without it they are stored as they are. */
  function pngRows(w, h, rgba) {
    const rows = new Uint8Array(h * (4 * w + 1));
    for (let y = 0; y < h; y++) rows.set(rgba.subarray(4 * w * y, 4 * w * (y + 1)), y * (4 * w + 1) + 1);
    return rows;
  }
  function png(w, h, rgba, packed) {
    let z = packed;
    if (!z) {
      const rows = pngRows(w, h, rgba), blocks = Math.max(1, Math.ceil(rows.length / 65535));
      z = new Uint8Array(rows.length + 5 * blocks + 6);
      z.set([0x78, 0x01]);
      let at = 2, a = 1, b = 0;
      for (let k = 0; k < blocks; k++) {
        const part = rows.subarray(65535 * k, 65535 * (k + 1)), n = part.length;
        z.set([k === blocks - 1 ? 1 : 0, n & 255, n >> 8, ~n & 255, (~n >> 8) & 255], at);
        z.set(part, at + 5);
        at += 5 + n;
      }
      for (let i = 0; i < rows.length; i++) { a = (a + rows[i]) % 65521; b = (b + a) % 65521; }
      z.set([b >> 8, b & 255, a >> 8, a & 255], at);
    }
    const out = new Uint8Array(8 + 25 + 12 + z.length + 12), v = new DataView(out.buffer);
    out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    let p = 8;
    const chunk = (name, data) => {
      v.setUint32(p, data.length);
      for (let i = 0; i < 4; i++) out[p + 4 + i] = name.charCodeAt(i);
      out.set(data, p + 8);
      v.setUint32(p + 8 + data.length, crc32(out.subarray(p + 4, p + 8 + data.length)));
      p += 12 + data.length;
    };
    const head = new Uint8Array(13), hv = new DataView(head.buffer);
    hv.setUint32(0, w); hv.setUint32(4, h);
    head.set([8, 6, 0, 0, 0], 8);
    chunk('IHDR', head); chunk('IDAT', z); chunk('IEND', new Uint8Array(0));
    return out;
  }

  /* A browser that resists fingerprinting (Tor Browser, LibreWolf, Firefox when set to) gives a page noise for what it
     reads back from a canvas, until the person allows the site to: seen in a square of one colour. */
  function canvasTrue() {
    const c = document.createElement('canvas');
    c.width = c.height = 4;
    const g = c.getContext('2d');
    g.fillStyle = '#336699';
    g.fillRect(0, 0, 4, 4);
    return g.getImageData(0, 0, 4, 4).data.every((v, i) => Math.abs(v - [51, 102, 153, 255][i % 4]) <= 3);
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

  /* In a window this narrow, or as low as a phone's on its side, the desktop is laid out for a phone: the groups
     stacked, the page scrolling (the style sheets ask the same question). */
  const PHONE = 'screen and (max-width: 760px), screen and (max-height: 480px) and (pointer: coarse)';
  const isPhone = () => typeof matchMedia === 'function' && matchMedia(PHONE).matches;
  const byTouch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  /* Keeps the page at its size when a field is tapped on an iPhone or an iPad. Safari there enlarges the page until the
     field's text is 16 px high, and leaves it so: with the Editor's 13 px a fifth of the page is past the edge from then
     on. maximum-scale=1 stops that and nothing else, since two fingers may always enlarge a page there; other browsers
     would no longer let it be enlarged at all, so it is said to Apple's alone (an iPad calls itself a Macintosh). */
  function keepScale() {
    const { userAgent, maxTouchPoints } = navigator;
    const apples = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
    const line = apples && document.querySelector('meta[name="viewport"]');
    if (line && !/maximum-scale/.test(line.content)) line.content += ', maximum-scale=1';
  }

  /* ---- a phone's keyboard ------------------------------------------------------------- */
  const KEYS_LEAST = 100;         // what covers less of the window than this is not a keyboard but a bar of the browser's
  const KEYS_ROOM = 12;           // the room left between what is typed and the keyboard, in pixels
  const KEYS_MS = 350;            // how long the browser is given to bring a field into sight itself
  const TYPED = 'textarea, input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=file], [type=button])';

  // whether a keyboard lies over the page (one that makes the page itself lower covers nothing)
  const keysUp = () => {
    const v = window.visualViewport;
    return !!v && document.documentElement.clientHeight - v.height * v.scale >= KEYS_LEAST;
  };

  /* The page moved up by as much as the keyboard covers of a box { top, bottom }. Safari does that for a field that is
     tapped and, most often, for a letter typed; not for a field the page goes to itself, nor for one that moves down
     behind the keyboard, as the Command Window's line does with every output. A box higher than what is left of the
     window keeps its top in sight. boxOf() is asked only while there is a keyboard. */
  function aboveKeys(boxOf) {
    if (!keysUp()) return;
    const box = boxOf(), v = window.visualViewport, top = v.pageTop - window.scrollY;     // (top: where what is seen begins, as the box counts)
    const under = box.bottom + KEYS_ROOM - (top + v.height), room = box.top - KEYS_ROOM - top;
    if (under > 0 && room > 0) window.scrollBy(0, Math.min(under, room));
  }

  /* What is typed at kept above the keyboard as this comes up and as another field is gone to: lineOf(field) answers
     with the box of the line typed at in a field of many lines (null: the whole field; a dialog comes up whole). */
  function watchKeys(lineOf) {
    const v = window.visualViewport;
    if (!v) return;
    let clock = 0;
    const look = () => {
      const f = document.activeElement;
      if (!f || !f.matches(TYPED)) return;
      const d = f.closest('.pl-dialog'), whole = d && d.getBoundingClientRect();
      aboveKeys(() => (whole && whole.height + 2 * KEYS_ROOM < v.height ? whole : lineOf(f) || f.getBoundingClientRect()));
    };
    const soon = () => { clearTimeout(clock); if (keysUp()) clock = setTimeout(look, KEYS_MS); };
    v.addEventListener('resize', soon);
    document.addEventListener('focusin', soon);
  }

  /* A window that comes up over the field typed at takes the line out of sight, and with the page moved up for the
     keyboard its own head too: the field is left, and the keyboard with it. */
  function restKeys(win) {
    const f = document.activeElement;
    if (!keysUp() || !f || !f.matches(TYPED) || win.contains(f)) return;
    const a = win.getBoundingClientRect(), b = f.getBoundingClientRect();
    if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) f.blur();
  }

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
    if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MB`;
    return `${(n / 1024 ** 3).toFixed(1)} GB`;
  }

  PL.util = {
    el, setText, guardUndo, plainSpaces, Emitter, icon, fileIcon, iconBtn, listen, say, downLabel, tabKeys, byKeys, atRow, menuAt, menu, closeMenu, byFinger, takePress, holdPresses, watchHands, menuPress, giveBack, dialog, prompt, confirm, toast, suggest, store, download, zip,
    bytesOf, base64Of, png, pngRows, canvasTrue, hexOf, rgbOf, PHONE, isPhone, byTouch, keepScale, aboveKeys, watchKeys, restKeys, commonStart, isMac, mod, modName, basename, dirname, joinPath, mstr, isName, fmtBytes,
  };
})(window);

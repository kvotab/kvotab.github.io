/* ==========================================================================
   logn.html: THE PARTS THE PAGE IS BUILT FROM

   What more than one piece of the page needs: elements, what the metrics are
   called, a menu under a button, one stop of the Tab key for a group of
   buttons, copying, saving a file, and the message at the foot of the
   window. None of it knows what the page holds. It is LognParts.
   ========================================================================== */
(function (root) {
  'use strict';

  const byId = (id) => document.getElementById(id);

  /**
   * An element. `props` are its attributes, but for `text`, its text, `value`,
   * a field's, and `on`, its listeners; one that is null, undefined or false
   * is left out. The rest is what is in it, texts as text.
   */
  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    let value;
    for (const [key, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (key === 'text') node.textContent = v;
      else if (key === 'value') value = v;
      else if (key === 'on') for (const [type, handler] of Object.entries(v)) node.addEventListener(type, handler);
      else node.setAttribute(key, v === true ? '' : v);
    }
    node.append(...children.filter((child) => child !== null && child !== undefined && child !== false));
    /* after a select has its options */
    if (value !== undefined) node.value = value;
    return node;
  }

  /**
   * Put `next` in the place of what is in `box`, by changing what is there:
   * an element that is the same kind in the same place stays, with the text,
   * the attributes and the value of the new one. A button that is pressed as
   * the field before it is left, or that has the keyboard, would otherwise be
   * gone from under the press. Listeners of the new ones are not taken over:
   * the box listens for them.
   *
   * @param {Element} box
   * @param {...Node} next
   */
  function renew(box, ...next) {
    const there = [...box.childNodes];
    next.forEach((now, i) => {
      const old = there[i];
      if (!old) box.append(now);
      else if (old.nodeName !== now.nodeName) old.replaceWith(now);
      else if (now.nodeType !== Node.ELEMENT_NODE) { if (old.data !== now.data) old.data = now.data; }
      else {
        for (const { name } of [...old.attributes]) if (!now.hasAttribute(name)) old.removeAttribute(name);
        for (const { name, value } of now.attributes) if (old.getAttribute(name) !== value) old.setAttribute(name, value);
        const value = now.value;   // a select's, while it has its options
        renew(old, ...now.childNodes);
        if (/^(?:INPUT|SELECT|TEXTAREA)$/.test(now.nodeName) && old.value !== value) old.value = value;
      }
    });
    for (const old of there.slice(next.length)) old.remove();
  }

  const canHave = (node) => !!node && node.isConnected && !node.disabled && node.getClientRects().length > 0;
  /**
   * Do something that can take away the button the keyboard is on, and hand
   * the keyboard to the first of `next` that can have it: it would be at the
   * start of the page otherwise. Nothing where it was on no button, as after
   * a press in Safari, or where it has gone somewhere by itself.
   *
   * @param {function(): void} act
   * @param {...(function(): ?Element)} next
   */
  function passOn(act, ...next) {
    const had = document.activeElement, was = had && had !== document.body;
    act();
    const now = document.activeElement;
    if (!was || (now === had && canHave(had)) || (now && now !== had && now !== document.body)) return;
    for (const of of next) { const node = of(); if (canHave(node)) { node.focus({ preventScroll: true }); return; } }
  }

  /* ---- What the metrics are called ------------------------------------------ */

  /*
    In the order of the pills: the pill's text, the heading and the hint of
    the metric's panel, what a sentence calls it, and what its field takes
    (LognNumber.step). `pair` is a percentile chosen alone, two points.
  */
  const GROUPS = Object.freeze([
    ['Centre', [
      { id: 'mu', pill: 'μ', title: 'μ, the mean of ln x', hint: 'Any number.', said: 'μ', range: 'any' },
      { id: 'mean', pill: 'mean', title: 'Mean', hint: 'The arithmetic mean, above 0.', said: 'the mean', range: 'positive' },
      { id: 'GM', pill: 'gm', title: 'Geometric mean, gm', hint: 'Above 0; the same as the median.', said: 'gm', range: 'positive' },
      { id: 'mode', pill: 'mode', title: 'Mode', hint: 'The most probable value, above 0.', said: 'the mode', range: 'positive' },
    ]],
    ['Spread', [
      { id: 'sigma', pill: 'σ', title: 'σ, the sd of ln x', hint: 'Above 0.', said: 'σ', range: 'positive' },
      { id: 'SD', pill: 'sd', title: 'Standard deviation, sd', hint: 'Arithmetic, above 0.', said: 'sd', range: 'positive' },
      { id: 'GSD', pill: 'gsd', title: 'Geometric sd, gsd', hint: 'A factor, 1 or more.', said: 'gsd', range: 'atleast1' },
      { id: 'CV', pill: 'CV', title: 'Coefficient of variation, CV', hint: 'sd ÷ mean, above 0: 0.3 or 30 %.', said: 'CV', range: 'positive' },
      { id: 'error', pill: 'error factor', title: 'Error factor', hint: 'P95 ÷ median, 1 or more.', said: 'the error factor', range: 'atleast1' },
    ]],
    ['Points', [
      { id: 'percentile', pill: 'percentile', title: 'Percentile', hint: 'The value that this many percent lie below.', said: 'the percentile' },
      { id: 'pair', pill: 'two percentiles', title: 'Two percentiles', hint: '', said: 'the two percentiles' },
      { id: 'minmax', pill: 'min/max', title: 'An interval', hint: 'As much lies below min as above max.', said: 'the interval' },
    ]],
    ['From', [
      { id: 'data', pill: 'data', title: 'Data', hint: '', said: 'the data' },
      { id: 'product', pill: 'product', title: 'A product of other distributions', hint: '', said: 'the product' },
    ]],
  ]);
  const METRICS = Object.freeze(Object.fromEntries(GROUPS.flatMap(([, list]) => list).map((metric) => [metric.id, Object.freeze(metric)])));

  /** A list in prose: `a, b and c`. */
  const prose = (items, last = 'and') => (items.length > 1 ? `${items.slice(0, -1).join(', ')} ${last} ${items[items.length - 1]}` : items[0] || '');

  /* ---- Keys ---------------------------------------------------------------------- */

  /**
   * One stop of the Tab key for a group of buttons: the arrows, Home and End
   * go along it, and Tab comes back to the button it was left at.
   *
   * @param {Element} box
   * @param {string} selector  the buttons
   * @returns {function(): void} to call when the buttons in the box are others
   */
  function roving(box, selector) {
    const all = () => [...box.querySelectorAll(selector)];
    const stop = (at) => { for (const button of all()) button.tabIndex = button === at ? 0 : -1; };
    box.addEventListener('focusin', (event) => { const at = event.target.closest(selector); if (at) stop(at); });
    box.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const at = event.target.closest(selector), shown = all().filter((button) => button.getClientRects().length);
      const from = shown.indexOf(at);
      if (from < 0) return;
      const to = { ArrowRight: from + 1, ArrowDown: from + 1, ArrowLeft: from - 1, ArrowUp: from - 1, Home: 0, End: shown.length - 1 }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      shown[(to + shown.length) % shown.length].focus();
    });
    return () => {
      const buttons = all(), stops = buttons.filter((button) => button.getAttribute('tabindex') === '0');
      const at = stops[0] || buttons.find((button) => button.getAttribute('aria-pressed') === 'true') || buttons[0];
      if (at) stop(at);
    };
  }

  /* Up and Down in a number field move the last digit typed, with Shift ten
     times as far (LognNumber.step); a field says what it takes in data-range
     and data-kind. */
  document.addEventListener('keydown', (event) => {
    const up = event.key === 'ArrowUp';
    if ((!up && event.key !== 'ArrowDown') || event.altKey || event.ctrlKey || event.metaKey) return;
    const field = event.target.closest && event.target.closest('input[data-range]');
    if (!field) return;
    event.preventDefault();
    const next = root.LognNumber.step(field.value, up, { range: field.dataset.range, kind: field.dataset.kind, big: event.shiftKey });
    if (next === null) return;
    field.value = next;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });

  /* ---- A menu under a button -------------------------------------------------------- */

  let menus = 0, openedAt = 0;   // how many there are, and where in the window the button of the open one stood

  /**
   * A button that opens a menu: a popover, so that the browser shuts it at a
   * click elsewhere and at Escape. It stands under its button, right edges
   * together, or above it where the window has no room below.
   *
   * @param {string} label  the button's text and the menu's name
   * @param {Array<string|{text: string, hint: ?string, run: ?function(): *,
   *   ticked: ?function(): boolean, off: ?function(): boolean}>} items
   *   '-' for a line between; an item with `ticked` is a choice that leaves
   *   the menu open; `off` greys an item out
   * @param {string} [id]  the button's
   */
  function menu(label, items, id) {
    const list = el('div', { id: `menu-${++menus}`, class: 'menu', popover: 'auto', role: 'menu', 'aria-label': label });
    const button = el('button', { type: 'button', class: 'btn menu-btn', id, popovertarget: list.id, 'aria-haspopup': 'menu', text: label });
    const rows = items.map((item) => {
      if (item === '-') { list.append(el('div', { class: 'menu-line', role: 'separator' })); return null; }
      const row = el('button', { type: 'button', class: 'menu-item', role: item.ticked ? 'menuitemcheckbox' : 'menuitem', 'data-hint': item.hint || '', text: item.text });
      row.addEventListener('click', () => {
        if (!item.ticked) list.hidePopover();
        item.run();
        if (item.ticked) refresh();
      });
      list.append(row);
      return [row, item];
    }).filter(Boolean);
    function refresh() {
      for (const [row, item] of rows) {
        if (item.ticked) row.setAttribute('aria-checked', String(item.ticked()));
        if (item.off) row.disabled = item.off();
      }
    }
    const items_ = () => rows.map(([row]) => row).filter((row) => !row.disabled);
    list.addEventListener('beforetoggle', (event) => {
      if (event.newState !== 'open') return;
      refresh();
      const at = button.getBoundingClientRect();
      openedAt = at.top;
      list.style.visibility = 'hidden';   // until its size is known, and with it whether there is room for it here
      list.style.top = `${Math.round(at.bottom + 4)}px`;
      list.style.right = `${Math.max(4, Math.round(document.documentElement.clientWidth - at.right))}px`;
    });
    list.addEventListener('toggle', (event) => {
      if (event.newState !== 'open') return;
      const box = list.getBoundingClientRect(), at = button.getBoundingClientRect();
      if (box.bottom > window.innerHeight - 4) list.style.top = `${Math.max(4, Math.round(at.top - 4 - box.height))}px`;
      list.style.visibility = '';
      const [first] = items_();
      if (first) first.focus({ preventScroll: true });
    });
    list.addEventListener('keydown', (event) => {
      /* on to what comes after the button, which has the keyboard again */
      if (event.key === 'Tab') { list.hidePopover(); return; }
      const all = items_(), at = all.indexOf(document.activeElement);
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
      if (to === undefined || !all.length) return;
      event.preventDefault();
      all[(to + all.length) % all.length].focus();
    });
    return el('span', { class: 'menu-place' }, button, list);
  }

  /* The page scrolling leaves an open menu behind, so it is shut: where its
     button has moved, since a scroll from before the menu can be told of after
     it. A press elsewhere shuts one by the browser's own doing, but not a
     press on the chart: Plotly lays a cover over the page, and the release
     lands on that. */
  function openMenu() {
    const list = document.querySelector('.menu:popover-open');
    return list && { list, button: document.querySelector(`[popovertarget="${list.id}"]`) };
  }
  document.addEventListener('scroll', () => {
    const open = openMenu();
    if (open && Math.abs(open.button.getBoundingClientRect().top - openedAt) > 1) open.list.hidePopover();
  }, true);
  document.addEventListener('pointerdown', (event) => {
    const open = openMenu();
    if (open && !open.list.contains(event.target) && !open.button.contains(event.target)) open.list.hidePopover();
  }, true);

  /* ---- The message at the foot of the window --------------------------------------- */

  let sayTimer = 0;
  const shown = { said: null, offered: null };   // a message that goes by itself, and one with something to do about it

  function take(which) {
    if (which === 'said') clearTimeout(sayTimer);
    if (shown[which]) shown[which].remove();
    shown[which] = null;
  }

  /** Take away the message with something to do about it. */
  const hush = () => take('offered');

  /* What had the keyboard before it came to a message. */
  let before = null;
  document.addEventListener('focusin', (event) => { if (!event.target.closest('#message')) before = event.target; });
  const back = () => before, otherwise = ['dist-add', 'copy-link'].map((id) => () => byId(id));

  /**
   * Say something at the foot of the window: for a few seconds, or, with
   * something to do about it, until it is done, shut or no longer possible
   * (hush). What is copied in between does not take an Undo away, nor move it:
   * the one that goes by itself stands over the other.
   *
   * @param {string} text
   * @param {{label: string, run: function(): void}} [action]
   */
  function say(text, action) {
    const which = action ? 'offered' : 'said';
    take('said');
    take(which);
    const close = el('button', { type: 'button', class: 'message-close', 'aria-label': 'Close', text: '×', on: { click: () => passOn(() => take(which), back, ...otherwise) } });
    shown[which] = el('div', { class: 'message-box' }, el('span', { text }),
      action && el('button', { type: 'button', class: 'btn', text: action.label, on: { click: () => passOn(() => { hush(); action.run(); }, back, ...otherwise) } }), close);
    byId('message')[action ? 'append' : 'prepend'](shown[which]);
    if (!action) sayTimer = setTimeout(() => take('said'), 4000);
  }

  /* ---- Copying and saving ------------------------------------------------------------ */

  /** Put a text on the clipboard. @returns {Promise<boolean>} whether it is there */
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) { /* refused, or none: by the document, as before there was one */ }
    const back = document.activeElement;
    const area = el('textarea', { readonly: true, class: 'off-screen', 'aria-hidden': 'true', value: text });
    document.body.append(area);
    area.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch (error) { copied = false; }
    area.remove();
    if (back && back.focus) back.focus({ preventScroll: true });
    return copied;
  }

  /** Copy a text and say so. */
  async function copy(text, what) {
    const copied = await copyText(text);
    say(copied ? `${what} copied.` : 'The browser did not let the page copy.');
    return copied;
  }

  /** Hand the visitor a file. */
  function save(name, content, type) {
    const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
    const link = el('a', { href: url, download: name });
    document.body.append(link);
    link.click();
    link.remove();
    /* Not at once: the browser may not have read the file yet. */
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  const loading = new Map();
  function loadScript(src, integrity) {
    if (!loading.has(src)) {
      loading.set(src, new Promise((resolve, reject) => {
        const script = el('script', { src, integrity, crossorigin: integrity ? 'anonymous' : null });
        script.onload = resolve;
        script.onerror = () => { loading.delete(src); script.remove(); reject(new Error(`${src} did not load`)); };
        document.head.append(script);
      }));
    }
    return loading.get(src);
  }

  /**
   * Save rows as an Excel file; what writes it is fetched the first time.
   *
   * @param {string} name  the file's
   * @param {string} sheet  the sheet's
   * @param {Array<Array<string|number|undefined>>} rows  the first one the heading
   */
  async function saveExcel(name, sheet, rows) {
    try {
      if (!root.JSZip) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', 'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG');
      if (!root.XlsxWriter) await loadScript('./resources/js/xlsxwrite.js?v=20261004');
    } catch (error) {
      say('Excel files need a script that did not load. The CSV file has the same numbers.');
      return;
    }
    const book = new root.XlsxWriter(name), isText = (cell) => typeof cell === 'string' && cell !== '';
    book.writeData(rows.map((row) => row.map((cell) => (typeof cell === 'number' && Number.isFinite(cell) ? cell : ''))), sheet);
    /* a name that begins with = is a name, and a sign that a workbook cannot have makes Excel refuse all of it */
    rows.forEach((row, r) => row.forEach((cell, c) => { if (isText(cell)) book.writeString(r, c, cell.replace(NO_XML, (sign) => (sign.length > 1 ? sign : '')), null, sheet); }));
    save(name, await book.save(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }

  /* Control characters and halves of a pair, which XML does not have; whole
     pairs are found with them, and stay. */
  const NO_XML = /[\ud800-\udbff][\udc00-\udfff]|[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/g;

  const hasFile = (event) => !!event.dataTransfer && [...event.dataTransfer.types].includes('Files');
  /* A file dropped beside a text area: the browser would leave the page, and
     what is on it, to show the file. */
  document.addEventListener('dragover', (event) => { if (hasFile(event) && !event.defaultPrevented) { event.preventDefault(); event.dataTransfer.dropEffect = 'none'; } });
  document.addEventListener('drop', (event) => { if (hasFile(event)) event.preventDefault(); });

  /** The text of a file: in Unicode, or as Windows programs write it
      without. */
  async function textOf(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const wide = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : '';
    if (wide) return new TextDecoder(wide).decode(bytes);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (error) { return new TextDecoder('windows-1252').decode(bytes); }
  }

  /** A text area that takes a text file dropped on it. */
  function takesFiles(area) {
    area.addEventListener('dragover', (event) => { if (hasFile(event)) { event.preventDefault(); area.classList.add('dropping'); } });
    area.addEventListener('dragleave', () => area.classList.remove('dropping'));
    area.addEventListener('drop', async (event) => {
      area.classList.remove('dropping');
      if (!hasFile(event)) return;
      event.preventDefault();
      const [file] = event.dataTransfer.files;
      if (!file) return;
      const { tooLarge, reason } = root.kvotFileTooLarge ? root.kvotFileTooLarge(file) : {};
      if (tooLarge) { say(reason); return; }
      let text;
      try { text = await textOf(file); } catch (error) { say(`${file.name} could not be read.`); return; }
      /* a workbook or a picture is no text */
      if (text.includes('\u0000')) { say(`${file.name} is no text file: save it as CSV, or copy its cells and paste them.`); return; }
      area.value = text;
      area.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return area;
  }

  root.LognParts = Object.freeze({ byId, el, GROUPS, METRICS, prose, renew, passOn, roving, menu, say, hush, copyText, copy, save, saveExcel, takesFiles });
}(typeof self !== 'undefined' ? self : this));

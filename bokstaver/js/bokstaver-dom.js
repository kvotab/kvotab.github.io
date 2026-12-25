/* ==========================================================================
   BOKSTÄVER: THE SMALL TOOLS ITS SCRIPTS SHARE

     h, icon      elements and pictures
     $            an element by its id, without the prefix
     seg          one choice of a few in a row
     ask          a question with two answers, in a <dialog>: a browser's own
                  box may be shown blank when the page fills the screen
     open, shut   the dialogs
     swapped      says that buttons have come where others were, so that a
                  press that was aimed at the old ones presses nothing

   Nothing here knows about letters or about what is kept.
   ========================================================================== */
(function (root) {
  'use strict';

  const $ = id => document.getElementById('bk-' + id);

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;            // only for pictures made by the page itself
      else if (k === 'on') for (const [name, fn] of Object.entries(v)) e.addEventListener(name, fn);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) e.append(kid);
    return e;
  }

  const svg = (body, more = '') => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"${more}>${body}</svg>`;
  const ICON = {
    play: svg('<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>'),
    again: svg('<path d="M4.6 12a7.6 7.6 0 1 0 2.3-5.4"/><path d="M4 3.8v4.7h4.7"/>'),
    slow: svg('<path d="M3.5 16.5h15a3 3 0 0 0 .3-6c-.9 0-1.6.5-1.6 1.4"/><path d="M5 16.5a5.6 5.6 0 0 1 11.2 0"/><path d="M19.6 10.6l.6-2.6M6.5 16.5v2M14 16.5v2"/>'),
    go: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    back: svg('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7.5" stroke-width="2.6"/>'),
    cross: svg('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke-width="2.2"/>'),
    undo: svg('<path d="M8.5 5L4 9.5 8.5 14"/><path d="M4.5 9.5H14a5.2 5.2 0 0 1 0 10.4h-4"/>'),
    erase: svg('<path d="M9 6h11.5v12H9l-5.5-6z"/><path d="M12.2 9.7l4.6 4.6M16.8 9.7l-4.6 4.6"/>'),
    pen: svg('<path d="M4 20l1-4.5L16.2 4.3a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8.5 19z"/><path d="M14.5 6l3.5 3.5"/>'),
    eye: svg('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'),
    ghost: svg('<path d="M5.5 20V11a6.5 6.5 0 0 1 13 0v9l-2.2-1.8L14.2 20 12 18.2 9.8 20l-2.1-1.8z"/><path d="M9.7 10.5v.2M14.3 10.5v.2" stroke-width="2.6"/>'),
    bolt: svg('<path fill="currentColor" stroke-width="1.2" d="M13.5 2.5L5 13.5h6l-1.5 8 8.5-11h-6z"/>'),
    riddle: svg('<circle cx="12" cy="12" r="9"/><path d="M9.3 9.3a2.8 2.8 0 0 1 5.4.9c0 1.9-2.7 2.3-2.7 4.1"/><path d="M12 17.3v.2"/>'),
    words: svg('<path d="M3.5 18.5h17"/><path d="M4 14.5a2.7 2.7 0 1 0 5.3 0 2.7 2.7 0 1 0-5.3 0M9.3 11.7v5.5M13.5 6v11.2M13.5 14.5a2.7 2.7 0 1 0 5.3 0 2.7 2.7 0 1 0-5.3 0"/>'),
    print: svg('<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>'),
    image: svg('<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="8.6" cy="10" r="1.6"/><path d="M4 17.2l5-4.6 3.5 3 3.4-3.4 4.6 4.3"/>'),
    star: svg('<path fill="currentColor" stroke-width="1.4" d="M12 2.9l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.3l-5.6 3 1.1-6.3L2.9 9.6l6.3-.9z"/>'),
    lock: svg('<rect x="5.5" y="11" width="13" height="9" rx="2"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>'),
    look: svg('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>'),
    person: svg('<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>'),
    file: svg('<path d="M12 4v11M7.5 11L12 15.5 16.5 11"/><path d="M4.5 17v3h15v-3"/>'),
    fetch: svg('<path d="M12 15.5V4M7.5 8.5L12 4l4.5 4.5"/><path d="M4.5 17v3h15v-3"/>'),
    trash: svg('<path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7M10.6 10.5v5.8M13.4 10.5v5.8"/>'),
    plus: svg('<path d="M12 5v14M5 12h14" stroke-width="2.3"/>'),
    next: svg('<path d="M9 5.5l6.5 6.5L9 18.5"/>'),
  };
  const icon = name => { const s = h('span', { class: 'bk-icon', 'aria-hidden': 'true' }); s.innerHTML = ICON[name] || ''; return s; };

  /** A button: { icon, label, go, quiet, small, act, data… }. */
  function button(o) {
    const b = h('button', { type: 'button', class: 'bk-btn' + (o.go ? ' bk-btn-go' : '') + (o.small ? ' bk-btn-small' : '') + (o.cls ? ' ' + o.cls : ''), id: o.id, 'aria-pressed': o.pressed === undefined ? null : String(o.pressed), 'aria-label': o.aria, title: o.title, disabled: o.disabled },
      o.icon && !o.after ? icon(o.icon) : null, o.label ? h('span', { text: o.label }) : null, o.icon && o.after ? icon(o.icon) : null);
    if (o.act) b.addEventListener('click', e => { if (!stray(e)) o.act(e, b); });
    return b;
  }

  // ── Presses that were meant for another button ───────────────────────────

  /*
    "Klar" becomes "Nästa" in the same place, and a finger may be on its way
    down: the second of two quick taps, or, when the buttons change by
    themselves because a film is over or a word has been read, somebody who had
    just made up their mind. Such a press is let go. Nobody has read a new
    button and pressed it in so short a time.
  */
  let changed = -1e9, guard = 0, began = -1e9, pressed = -1e9;
  document.addEventListener('pointerdown', () => { began = performance.now(); }, true);
  document.addEventListener('click', () => { pressed = performance.now(); }, true);
  /** Called when there are other buttons than before, or the same ones for something new. */
  const swapped = () => { changed = performance.now(); guard = changed - pressed < 150 ? 300 : 700; };
  const settled = () => performance.now() - changed >= guard;
  /** A press counts from when the finger came down; one by the keyboard is always meant. */
  const stray = e => e.detail > 0 && Math.max(began, performance.now() - 400) - changed < (e.detail > 1 ? Math.max(guard, 500) : guard);

  // ── One of a few ─────────────────────────────────────────────────────────

  /** A row of choices: list is [[value, label], …]. */
  function seg(label, list, value, act, cls) {
    const box = h('div', { class: 'bk-seg' + (cls ? ' ' + cls : ''), role: 'radiogroup', 'aria-label': label });
    const set = v => [...box.children].forEach(b => { const on = b.dataset.v === String(v); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
    for (const [v, t] of list) box.append(h('button', { type: 'button', role: 'radio', 'data-v': String(v), text: t, on: { click: () => { set(v); act(v); } } }));
    box.addEventListener('keydown', e => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const all = [...box.children], at = all.findIndex(b => b.getAttribute('aria-checked') === 'true'), to = all[(at + d + all.length) % all.length];
      to.focus(); to.click();
    });
    set(value);
    box.set = set;
    return box;
  }

  // ── Dialogs ──────────────────────────────────────────────────────────────

  function open(id) {
    const d = $(id);
    if (!d.open) d.showModal();
    const body = d.querySelector('.bk-dialog-body');
    if (body) body.scrollTop = 0;
    return d;
  }
  const shut = id => { const d = typeof id === 'string' ? $(id) : id; if (d && d.open) d.close(); };

  /** Resolves to true for the button that does it, false for the other and for Esc. */
  function ask(o) {
    const d = $('ask');
    if (d.open) d.close();
    $('ask-title').textContent = o.title;
    $('ask-text').textContent = o.text || '';
    $('ask-text').hidden = !o.text;
    const foot = $('ask-foot');
    return new Promise(done => {
      let said = false;
      const say = v => { said = v; d.close(); };
      foot.replaceChildren(...[o.no === null ? null : button({ label: o.no || 'Avbryt', cls: 'bk-btn-quiet', act: () => say(false) }), button({ label: o.yes || 'Ja', go: true, act: () => say(true) })].filter(Boolean));
      d.addEventListener('close', () => done(said), { once: true });
      d.showModal();
      foot.lastElementChild.focus();
    });
  }

  let gone = 0;
  /** A line that says that something was done, and goes away. */
  function toast(text) {
    const t = $('toast');
    t.textContent = text; t.hidden = false;
    clearTimeout(gone); gone = setTimeout(() => { t.hidden = true; }, 3200);
  }

  /** A file to keep. An iPad offers its own sheet, where a file can be put among the others. */
  async function keepFile(blob, called) {
    const file = new File([blob], called, { type: blob.type });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e && e.name === 'AbortError') return false; }
    }
    const url = URL.createObjectURL(blob), a = h('a', { href: url, download: called });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  }

  root.BK_DOM = { $, h, icon, ICON, button, seg, ask, open, shut, toast, keepFile, swapped, settled };
})(window);

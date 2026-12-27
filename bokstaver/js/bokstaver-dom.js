/* ==========================================================================
   BOKSTÄVER: THE SMALL TOOLS ITS SCRIPTS SHARE

     h, icon      elements and pictures
     $            an element by its id, without the prefix
     seg          one choice of a few in a row
     ask          a question with two answers, in a <dialog>: a browser's own
                  box may be shown blank when the page fills the screen
     open, shut   the dialogs
     toast        a line that says that something was done, perhaps with a
                  button that undoes it
     swapped      says that buttons have come where others were, so that a
                  press that was aimed at the old ones presses nothing
     dateText     a day in words; several, listed: numbers and lists in words;
                  farText: how far somebody has come

   Nothing here knows about letters or about what is kept.
   ========================================================================== */
(function (root) {
  'use strict';

  // Where failures are told of (the site's kvot-errors.js). If that has not come the page does as well without: what puts a failure right must not fail for it.
  if (typeof root.reportFailure !== 'function') root.reportFailure = (what, e) => console.error(`[${what}]`, e);
  if (typeof root.ignoreFailure !== 'function') root.ignoreFailure = (what, e) => console.debug(`[${what}]`, e);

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
    many: svg('<rect x="3.5" y="4" width="7" height="7" rx="1.6"/><rect x="13.5" y="4" width="7" height="7" rx="1.6"/><rect x="3.5" y="14" width="7" height="7" rx="1.6"/><path d="M14 17.4l2.3 2.4 4.4-5" stroke-width="2.3"/>'),
    row: svg('<path d="M3 17.5h18M3 9.5h2.2M8.3 9.5h2.2M13.6 9.5h2.2M18.8 9.5H21"/><path d="M5 17.3c2.4-5.6 4.6-8 5.8-7.2 1.6 1-3 6.6-.6 7.2 2.6.6 4-7.4 6-6.8 1.4.4-1.2 5.8 2.4 6"/>'),
    page: svg('<path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M14 3.5V8.5h5M9 12h7M9 15.5h7"/>'),
    days: svg('<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M8.5 14l2.3 2.3 4.5-4.3"/>'),
    chart: svg('<path d="M4 20h16M7 20v-6M12 20V9M17 20V5" stroke-width="2.2"/>'),
    medal: svg('<circle cx="12" cy="14.5" r="5.5"/><path d="M8.5 10L5.5 3.5h4.2L12 8.5l2.3-5h4.2l-3 6.5M10 14.7l1.5 1.5 2.7-3"/>'),
    app: svg('<rect x="6" y="2.8" width="12" height="18.4" rx="2.6"/><path d="M12 7v6.5M9 11l3 3 3-3M10.5 18.3h3"/>'),
  };
  const icon = name => { const s = h('span', { class: 'bk-icon', 'aria-hidden': 'true' }); s.innerHTML = ICON[name] || ''; return s; };

  /** A button: { icon, label, go, small, act, key… }; key says which shortcut presses it. */
  function button(o) {
    const b = h('button', { type: 'button', class: 'bk-btn' + (o.go ? ' bk-btn-go' : '') + (o.small ? ' bk-btn-small' : '') + (o.cls ? ' ' + o.cls : ''), id: o.id, 'data-key': o.key, 'aria-pressed': o.pressed === undefined ? null : String(o.pressed), 'aria-label': o.aria, title: o.title, disabled: o.disabled },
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

  // ── The keyboard ─────────────────────────────────────────────────────────

  /** What something to press is called, without what is told of it: "Lilla a, på väg" is Lilla a. */
  const called = e => (e.getAttribute('aria-label') || e.textContent).split(',')[0].trim();
  /** Whether the keyboard is on nothing, or on something that is not seen any more. */
  const adrift = () => { const at = document.activeElement; return !at || at === document.body || !at.getClientRects().length; };
  /** Finds `e` again when `host` has been drawn anew: what is called the same there, the third of three if it was that. */
  function finder(host, e) {
    const tag = e.tagName, name = called(e), same = () => [...host.querySelectorAll(tag)].filter(q => called(q) === name), nth = same().indexOf(e);
    return () => { const all = same().filter(q => !q.disabled && q.getClientRects().length); return all[nth] || all[all.length - 1]; };
  }
  /**
    `how` draws `host` anew, and whoever had the keyboard there has it still: on what is called the same, or else on what
    `or` gives. Somebody with a pen or a finger has no keyboard there, and nothing is done.
  */
  function anew(host, how, or) {
    const at = document.activeElement, again = host !== at && host.contains(at) && finder(host, at);
    how();
    const to = again && adrift() && (again() || (or && or()));
    if (to) to.focus({ preventScroll: true });
  }
  // The ring round what has the keyboard is for whoever uses the keyboard. Safari on an iPad shows it as well when the page
  // itself moves the keyboard (into a box that opens, back to the first page) after a press with a finger.
  for (const [what, on] of [['pointerdown', true], ['keydown', false]]) document.addEventListener(what, () => document.documentElement.classList.toggle('bk-pointing', on), { capture: true, passive: true });
  // One press for one time that Enter goes down: held, it would press what comes in the same place, and what comes after that.
  document.addEventListener('keydown', e => { if (e.repeat && e.key === 'Enter' && e.target.closest('.bk, .bk-stage, .bk-dialog') && e.target.closest('button')) e.preventDefault(); }, true);

  // ── A keyboard on the glass ──────────────────────────────────────────────

  /*
    A tablet's own keyboard lies over the window and moves nothing out of its way: a box in the middle has its buttons under
    it. The styles are told what is seen (bk-typing, --bk-over, --bk-seen), and the boxes keep to that.
  */
  const glass = root.visualViewport;
  function covered(e) {
    // (Somebody who has made the page larger with two fingers sees less of it, too, but wants to look closer. And innerHeight
    // is less by offsetTop in Safari on an iPad on its side, where the field would have been under the keyboard. On an iPhone
    // on its side next to nothing is left: no box goes into that, and it stays where it is.)
    const seen = glass.height, up = seen > 120 && glass.scale < 1.01 && root.innerHeight + glass.offsetTop - seen > 120, { classList, style } = document.documentElement;
    if (!up && !classList.contains('bk-typing')) return;
    classList.toggle('bk-typing', up); classList.toggle('bk-tight', up && seen < 260);
    style.setProperty('--bk-over', `${Math.max(0, Math.round(glass.offsetTop))}px`); style.setProperty('--bk-seen', `${Math.floor(seen)}px`);
    const at = document.activeElement;
    if (up && e.type === 'resize' && at && at.matches('input, textarea') && at.closest('.bk-dialog')) at.scrollIntoView({ block: 'nearest' });
  }
  if (glass) for (const what of ['resize', 'scroll']) glass.addEventListener(what, covered);

  // ── One of a few ─────────────────────────────────────────────────────────

  /** A row of choices: list is [[value, label], …]. */
  function seg(label, list, value, act, cls) {
    const box = h('div', { class: 'bk-seg' + (cls ? ' ' + cls : ''), role: 'radiogroup', 'aria-label': label });
    // While nothing is chosen the keyboard comes in at the first.
    const set = v => { const all = [...box.children], on = all.find(b => b.dataset.v === String(v)); all.forEach(b => { b.setAttribute('aria-checked', String(b === on)); b.tabIndex = b === (on || all[0]) ? 0 : -1; }); };
    for (const [v, t] of list) box.append(h('button', { type: 'button', role: 'radio', 'data-v': String(v), text: t, on: { click: () => { set(v); act(v); } } }));
    box.addEventListener('keydown', e => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const all = [...box.children], at = all.indexOf(document.activeElement), to = at < 0 && d < 0 ? all[all.length - 1] : all[(at + d + all.length) % all.length];
      to.focus(); to.click();
    });
    set(value);
    box.set = set;
    return box;
  }

  // ── Dialogs ──────────────────────────────────────────────────────────────

  /*
    When a box is shut the browser gives the keyboard back to what had it. That may have been drawn anew meanwhile
    (Settings, when something they tell of is known): then it goes to what is called the same there.
  */
  function modal(d) {
    const from = document.activeElement, host = from && from !== document.body && from.closest('dialog, .bk'), again = host && finder(host, from);
    d.showModal();
    if (again) d.addEventListener('close', () => { const to = adrift() && again(); if (to) to.focus({ preventScroll: true }); }, { once: true });
  }
  function open(id) {
    const d = $(id);
    if (!d.open) modal(d);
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
      modal(d);
      foot.lastElementChild.focus();
    });
  }

  let gone = 0;
  const hush = () => { clearTimeout(gone); $('toast').hidden = true; };
  /*
    A line that says that something was done, and goes away: the longer it is,
    the later. With something to press (label, act) it waits a good while. It
    lies over a dialog that is open, where the browser can do that.
  */
  function toast(text, { label, act } = {}) {
    const t = $('toast');
    t.replaceChildren(h('span', { text }), act ? button({ label, small: true, act: () => { hush(); act(); } }) : '');
    t.classList.toggle('has-act', !!act);
    t.hidden = false;
    if (t.showPopover) { t.popover = 'manual'; if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); }
    clearTimeout(gone); gone = setTimeout(hush, act ? 14000 : Math.max(3200, Math.min(9000, 1600 + text.length * 60)));
  }

  // ── Days and numbers in words ────────────────────────────────────────────

  const WEEKDAYS = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag'];
  const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
  /** A day, counted from 1970: "26 december", with its year if that is not this one; "lördag 26 december" with `week`. */
  function dateText(day, week) {
    const d = new Date(day * 86400000), y = d.getUTCFullYear();
    return `${week ? WEEKDAYS[d.getUTCDay()] + ' ' : ''}${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${y === new Date().getFullYear() ? '' : ' ' + y}`;
  }
  const several = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  /** How far somebody has come, in a few words. What there is none of is not counted up: nobody is told 0. */
  const farText = (learned, days) => {
    const sits = `${several(learned, 'bokstav', 'bokstäver')} sitter`, pen = several(days, 'dag', 'dagar');
    return learned ? (days ? `${sits}, ${pen}` : sits) : days ? `${pen} med pennan` : 'inte börjat än';
  };
  /** "a, d och g" */
  const listed = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' och ' + a[a.length - 1]);

  // ── Files ────────────────────────────────────────────────────────────────

  /** A file to keep. An iPad offers its own sheet, where a file can be put among the others. */
  async function keepFile(blob, called) {
    const file = new File([blob], called, { type: blob.type });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      // InvalidStateError: the sheet is on its way already, for the first of two presses.
      try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e && (e.name === 'AbortError' || e.name === 'InvalidStateError')) return false; }
    }
    const url = URL.createObjectURL(blob), a = h('a', { href: url, download: called });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  }

  root.BK_DOM = { $, h, icon, ICON, button, seg, ask, open, shut, toast, hush, keepFile, swapped, settled, anew, adrift, WEEKDAYS, dateText, several, farText, listed };
})(window);

/* ==========================================================================
   GRÖNSAKSLANDET: THE SMALL TOOLS ITS SCRIPTS SHARE

     h, icon      elements and pictures
     $            an element by its id, without the prefix
     seg          one choice of a few in a row
     ask          a question with two answers, in a <dialog>: a browser's own
                  box may be shown blank when the page fills the screen
     open, shut   the dialogs
     aim, lost    gives a button the focus, for whoever uses the keys, and
                  brings it into sight; and whether they have lost it
     astray       looks a moment later whether they have, and finds them a place
     ready        gives it to a field, where there is a real keyboard
     wrote        somebody is done with a field, by Enter
     writing      the field that somebody is writing in, if there is one
     thumb        is it a finger that presses?
     renew        new contents for a box, where whoever uses the keys finds the
                  focus again and a row that has been moved along stays there
     say          tells whoever does not see the screen what has changed
     toast        a line that says that something was done, with a button in it
                  when it can be undone
     swapped      says that buttons have come where others were, so that a
                  press that was aimed at the old ones presses nothing
     bared        says that what lay over the vegetables has gone, for the same
                  reason; through() is such a press. slides: that the page is
                  on its way to something that has been opened
     idle, held   for how long nobody has pressed anything, and whether a
                  finger is down
     struck       is a press being dealt with at this very moment?
     names        "Elsa, Nils och Mamma"
     calm         does whoever looks want things to stand still?

   Nothing here knows about vegetables or about what is kept.
   ========================================================================== */
(function (root) {
  'use strict';

  const $ = id => document.getElementById('gr-' + id);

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
    sprout: svg('<path d="M12 21v-9"/><path d="M12 13c0-4.4-2.6-7-7.5-7 0 4.7 2.6 7 7.5 7z"/><path d="M12 10.5c0-3.7 2.3-6 7.5-6.5.2 4.5-2.5 7-7.5 7.2"/>'),
    week: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M7.5 17v-2.5M12 17v-4.3M16.5 17v-1.5" stroke-width="2.4"/>'),
    packet: svg('<path d="M5.5 6.5V20h13V6.5l-2.2-2.2-2.1 2.2L12 4.3 9.8 6.5 7.7 4.3z"/><path d="M12 17v-3.5"/><path d="M12 14c0-2-1.2-3.2-3.5-3.2 0 2.1 1.2 3.2 3.5 3.2zM12 13c0-1.7 1.1-2.7 3.3-2.9.1 2-1.1 3.1-3.3 3.2"/>'),
    play: svg('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.6 8.6v.1M15.4 8.6v.1M12 12v.1M8.6 15.4v.1M15.4 15.4v.1" stroke-width="2.7"/>'),
    look: svg('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>'),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7.5" stroke-width="2.8"/>'),
    cross: svg('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke-width="2.2"/>'),
    plus: svg('<path d="M12 5v14M5 12h14" stroke-width="2.3"/>'),
    undo: svg('<path d="M8.5 5L4 9.5 8.5 14"/><path d="M4.5 9.5H14a5.2 5.2 0 0 1 0 10.4h-4"/>'),
    next: svg('<path d="M9 5.5l6.5 6.5L9 18.5" stroke-width="2.3"/>'),
    back: svg('<path d="M15 5.5L8.5 12l6.5 6.5" stroke-width="2.3"/>'),
    down: svg('<path d="M5.5 9l6.5 6.5L18.5 9" stroke-width="2.6"/>'),
    ban: svg('<circle cx="12" cy="12" r="8.5"/><path d="M6.2 6.2l11.6 11.6"/>'),
    again: svg('<path d="M4.6 12a7.6 7.6 0 1 0 2.3-5.4"/><path d="M4 3.8v4.7h4.7"/>'),
    share: svg('<path d="M12 15V3.5M7.8 7.3L12 3.3l4.2 4"/><path d="M7 11H5v9.5h14V11h-2"/>'),
    file: svg('<path d="M12 4v11M7.5 11L12 15.5 16.5 11"/><path d="M4.5 17v3h15v-3"/>'),
    fetch: svg('<path d="M12 15.5V4M7.5 8.5L12 4l4.5 4.5"/><path d="M4.5 17v3h15v-3"/>'),
    trash: svg('<path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7M10.6 10.5v5.8M13.4 10.5v5.8"/>'),
    star: svg('<path fill="currentColor" stroke-width="1.4" d="M12 2.9l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.3l-5.6 3 1.1-6.3L2.9 9.6l6.3-.9z"/>'),
    wish: svg('<path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.8l-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>'),
    drop: svg('<path fill="currentColor" stroke-width="1.4" d="M12 3.2c3.6 4.5 5.8 7.6 5.8 10.7a5.8 5.8 0 0 1-11.6 0c0-3.1 2.2-6.2 5.8-10.7z"/>'),
    sound: svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/><path d="M15.5 9a4.3 4.3 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>'),
    silent: svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/><path d="M15.8 9.7l4.6 4.6M20.4 9.7l-4.6 4.6"/>'),
    wheel: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17M3.5 12h17M6 6l12 12M18 6L6 18"/>'),
    guess: svg('<circle cx="12" cy="12" r="9"/><path d="M9.3 9.3a2.8 2.8 0 0 1 5.4.9c0 1.9-2.7 2.3-2.7 4.1"/><path d="M12 17.3v.2"/>'),
    dish: svg('<path d="M3 12.5h18a9 8 0 0 1-18 0z"/><path d="M8.5 9c-1-1.2 1-2 0-3.5M12.5 9c-1-1.2 1-2 0-3.5M16.5 9c-1-1.2 1-2 0-3.5"/>'),
    person: svg('<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>'),
    clock: svg('<path d="M4.6 12a7.6 7.6 0 1 0 2.3-5.4"/><path d="M4 3.8v4.7h4.7"/><path d="M12.2 8v4.3l3 1.8"/>'),
    table: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10"/>'),
    print: svg('<path d="M7 8.5V4h10v4.5"/><path d="M7 16.5H5.5A2 2 0 0 1 3.5 14.5v-4a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H17"/><path d="M7 13.5h10V20H7z"/>'),
    home: svg('<path d="M4 11.5L12 4.5l8 7"/><path d="M6 10v9.5h12V10"/><path d="M10 19.5v-5h4v5"/>'),
  };
  const icon = name => { const s = h('span', { class: 'gr-icon', 'aria-hidden': 'true' }); s.innerHTML = ICON[name] || ''; return s; };

  /** A button: { icon, label, go, small, quiet, act, … }. */
  function button(o) {
    const b = h('button', { type: 'button', class: 'gr-btn' + (o.go ? ' gr-btn-go' : '') + (o.small ? ' gr-btn-small' : '') + (o.quiet ? ' gr-btn-quiet' : '') + (o.cls ? ' ' + o.cls : ''), id: o.id, 'aria-pressed': o.pressed === undefined ? null : String(o.pressed), 'aria-label': o.aria, title: o.title, disabled: o.disabled },
      o.icon && !o.after ? icon(o.icon) : null, o.label ? h('span', { text: o.label }) : null, o.icon && o.after ? icon(o.icon) : null);
    if (o.act) b.addEventListener('click', e => { if (!stray(e)) o.act(e, b); });
    return b;
  }

  // ── Presses that were meant for another button ───────────────────────────

  /*
    A dialog shuts and another opens with its button in the same place, and a
    finger may be on its way down: the second of two quick taps. Such a press
    is let go. Nobody has read a new button and pressed it in so short a time.
  */
  let changed = -1e9, guard = 0, began = -1e9, lifted = -1e9, pressed = -1e9, typed = -1e9, bare = -1e9, until = -1e9, down = false;
  document.addEventListener('pointerdown', () => { began = performance.now(); keys = false; down = true; }, true);
  for (const up of ['pointerup', 'pointercancel']) document.addEventListener(up, () => { down = false; lifted = performance.now(); }, true);
  document.addEventListener('click', () => { pressed = performance.now(); }, true);
  /** Called when there are other buttons than before. least: so many ms at least, where they go on moving. */
  const swapped = (least = 0) => { changed = performance.now(); guard = Math.max(least, changed - pressed < 150 ? 300 : 700); };
  /** Is any press taken again? */
  const settled = () => performance.now() >= until && performance.now() - Math.max(changed, bare) >= Math.max(guard, 500);
  /*
    The vegetables take one press after another without asking. But the second
    of two quick taps on something that lay over them is not for the one that
    lies there when it has gone. where: what it covered, if that was not all.
  */
  let covered = null;
  const bared = (where = null, ms = 0) => { bare = performance.now(); until = bare + (ms || 350); covered = where; swapped(ms); };
  const through = e => e.detail > 0 && began < until && (!covered || (e.clientY >= covered.top && e.clientY <= covered.bottom));
  /** The same where something has been opened and box moves on by itself to show it: until it has stood still for a moment. */
  function slides(box) {
    const from = performance.now(), on = () => { const now = performance.now(); if (now - from < 1200) until = Math.max(until, now + 150); else box.removeEventListener('scroll', on); };
    bared(null, 500);
    box.addEventListener('scroll', on);
  }
  /** How long ago somebody last did something. A slow finger may rest where it presses: it counts from when it was lifted. */
  const idle = () => performance.now() - Math.max(began, lifted, pressed, typed);
  const held = () => down;
  /*
    A field that loses the focus is not told why. If it is by a press, the browser is dealing with that press just then, and
    has not come to what was pressed: that must not be moved. On a phone that is busy it is long since the finger left, so
    the time says nothing of it. The browser does: it begins with this, and goes on to the end before any timer has its turn.
  */
  let hit = false;
  document.addEventListener('mousedown', () => { hit = true; setTimeout(() => { hit = false; }); }, true);
  const struck = () => hit;
  /** A press counts from when the finger came down; one by the keyboard is always meant. */
  const stray = e => e.detail > 0 && Math.max(began, performance.now() - 400) - changed < (e.detail > 1 ? Math.max(guard, 500) : guard);

  // ── One of a few ─────────────────────────────────────────────────────────

  /** A row of choices: list is [[value, label], …]. */
  function seg(label, list, value, act, cls) {
    const box = h('div', { class: 'gr-seg' + (cls ? ' ' + cls : ''), role: 'radiogroup', 'aria-label': label });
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

  // ── Where the keys are ───────────────────────────────────────────────────

  /*
    Whoever uses the keys wants to see where the focus has gone. After a press
    nobody asks, but Safari draws the ring all the same, round whatever a
    script or a box that opens gives the focus to: then the box has it itself.
    The letters of a phone's own keyboard are not the keys that are meant: it
    comes up for a field that somebody has pressed, and it has no Tab.
  */
  let keys = false;
  document.addEventListener('keydown', e => { if (e.key === 'Tab' || e.target.tagName !== 'INPUT' || !thumb()) keys = true; typed = performance.now(); }, true);
  const thumb = () => matchMedia('(pointer: coarse)').matches;
  /** A field that is to be written in next. Not on a phone, where it brings up a keyboard over the rest. */
  const ready = field => { if (!thumb()) field.focus({ preventScroll: true }); };
  /** still: it has only been drawn anew. Then the page does not go there if it is out of sight, for they may be reading further down. */
  const aim = (e, still = false) => { if (!keys || !e) return; if (e.tagName === 'INPUT') ready(e); else e.focus({ preventScroll: true }); if (!still && e === document.activeElement) e.scrollIntoView({ block: 'nearest' }); };
  /** Somebody is done with a field, by Enter, and goes on to what comes next. If that is nothing they stay where they are, but on a phone the keyboard goes away. */
  const wrote = (field, next = null) => { ended = field.id; if (thumb()) field.blur(); aim(next); };
  let ended = '';                      // the id of the field in which Enter was the last thing that was done
  for (const what of ['keydown', 'pointerdown', 'input']) document.addEventListener(what, () => { ended = ''; }, true);
  /** The field that somebody is writing in: it is left alone. With Enter that is over, though the field may still have the focus. */
  const writing = () => { const on = document.activeElement; return on && on.tagName === 'INPUT' && !(on.id && on.id === ended) ? on : null; };
  /** Is what had the focus gone, or not to be seen any longer? */
  const lost = () => { const on = document.activeElement; return !on || on === document.body || !on.getClientRects().length; };
  /** What the keys can reach in a box. */
  const within = box => [...box.querySelectorAll('button, input, a[href]')].filter(e => !e.disabled && e.tabIndex >= 0 && e.getClientRects().length);
  /**
   * The one of them that has come in the place of what was there before: with the same id, if it had one, or of the same
   * name, or with the same data-k, or the same words. One of its own kind comes first: a vegetable may lie on the page as a
   * tile and stand in a line of words as well.
   */
  function heir(old, list) {
    if (old.id) return list.find(e => e.id === old.id) || null;
    const name = old.getAttribute('aria-label'), k = old.dataset.k, text = old.textContent.trim(), kind = old.classList[0];
    const among = some => (name && some.find(e => e.getAttribute('aria-label') === name)) || (k && some.find(e => e.dataset.k === k)) || (text && some.find(e => e.textContent.trim() === text)) || null;
    return among(list.filter(e => e.classList[0] === kind)) || among(list);
  }
  /** What is chosen in a row that is longer than its place shall be seen in it. */
  function inSight(row) {
    const on = [...row.querySelectorAll('[aria-pressed="true"]')], r = row.getBoundingClientRect(), seen = e => { const b = e.getBoundingClientRect(); return b.left >= r.left - 1 && b.right <= r.right + 1; };
    if (!on.length || row.scrollWidth <= row.clientWidth || on.some(seen)) return;
    const b = on[0].getBoundingClientRect();
    row.scrollLeft += b.left + b.width / 2 - r.left - r.width / 2;
  }
  /**
   * New contents for a box. Whoever uses the keys and had the focus in it finds
   * it again on what has come in place of the old, or else on the one that
   * stands where it stood, or nearest before it: never in another field, where
   * the next that is written would be about somebody else. A row with a data-row
   * has been moved along by hand and stays where it was.
   */
  function renew(box, kids) {
    const on = document.activeElement, mine = keys && on !== box && box.contains(on), at = mine ? within(box).indexOf(on) + 1 : 0, caret = mine ? [on.selectionStart, on.selectionEnd] : [];
    const rows = new Map([...box.querySelectorAll('[data-row]')].map(r => [r.dataset.row, r.scrollLeft]));
    box.replaceChildren(...kids);
    for (const r of box.querySelectorAll('[data-row]')) { r.scrollLeft = rows.get(r.dataset.row) || 0; inSight(r); }
    if (!mine) return;
    const now = within(box), same = heir(on, now);
    aim(same || [...now.slice(0, at || 1).reverse(), ...now.slice(at || 1)].find(e => e.tagName !== 'INPUT'), true);
    if (same && typeof caret[0] === 'number') same.setSelectionRange(...caret);
  }
  const say = text => { $('say').textContent = text; };
  let boxes = [];                      // as they were opened, the last one on top
  const topBox = () => { boxes = boxes.filter(d => d.open); return boxes[boxes.length - 1]; };
  /*
    What was pressed by the keys may be gone when all of it is done: a line that has been answered, or the whole first page.
    Where no part of the page says what they go on from, it is from where one begins: the first thing in the box that is
    open, the tab that is open, or the first thing on the first page. Every press by the keys is followed by this look; what
    goes later than that, when the browser has given an answer, asks for one of its own.
  */
  let had = null;                      // what had the focus last
  document.addEventListener('focusin', e => { had = e.target; }, true);
  const start = () => { const d = topBox(), tab = document.querySelector('.gr-tabs [aria-selected="true"]'); return d ? within(d)[0] : tab && tab.getClientRects().length ? tab : within($('hello'))[0]; };
  const astray = () => { setTimeout(() => { if (lost() && had && (had.disabled || !had.getClientRects().length)) aim(start()); }, 60); };
  document.addEventListener('click', e => { if (!e.detail) astray(); }, true);
  function showBox(d) {
    if (d.open) return;
    const from = document.activeElement, home = from && from.parentElement && from.parentElement.closest('[id]');
    d.showModal(); topBox(); boxes.push(d);
    d.addEventListener('close', () => bared(), { once: true });
    if (!keys) { d.tabIndex = -1; d.focus({ preventScroll: true }); }
    // When it is shut the browser gives the focus back to what had it; if that has been drawn anew meanwhile, to nothing.
    d.addEventListener('close', () => { if (home && lost()) aim(heir(from, within(home))); astray(); }, { once: true });
  }

  // ── Dialogs ──────────────────────────────────────────────────────────────

  /** A dialog shut again: what it was opened for is told, and the focus goes back by itself. */
  function open(id, onclose) {
    const d = typeof id === 'string' ? $(id) : id;
    showBox(d);
    swapped(); astray();
    const body = d.querySelector('.gr-dialog-body');
    if (body) body.scrollTop = 0;
    if (onclose) d.addEventListener('close', onclose, { once: true });
    return d;
  }
  const shut = id => { const d = typeof id === 'string' ? $(id) : id; if (d && d.open) d.close(); };

  let unheard = null;                  // ends the question that is in the box
  /** Resolves to true for the button that does it, false for the other, for Esc, and when another question takes its place. o.harm: what it does cannot be undone. */
  function ask(o) {
    const d = $('ask');
    if (unheard) unheard();
    if (d.open) d.close();
    $('ask-title').textContent = o.title;
    $('ask-text').textContent = o.text || '';
    $('ask-text').hidden = !o.text;
    const foot = $('ask-foot');
    return new Promise(done => {
      let said = false;
      const say = v => { said = v; d.close(); };
      foot.replaceChildren(...[o.no === null ? null : button({ label: o.no || 'Avbryt', quiet: true, act: () => say(false) }), button({ label: o.yes || 'Ja', go: true, cls: o.harm ? 'gr-btn-harm' : '', act: () => say(true) })].filter(Boolean));
      const end = () => { unheard = null; d.removeEventListener('close', heard); done(said); };
      // (The browser tells of a box that was shut a little later. If there is another question in it by then, that one has not ended.)
      const heard = () => { if (!d.open) end(); };
      unheard = end; d.addEventListener('close', heard);
      showBox(d); swapped();
      aim(o.harm ? foot.firstElementChild : foot.lastElementChild);
    });
  }

  let gone = 0, fresh = 0;
  /**
   * A line that says that something was done, and goes away, at once if it is
   * pressed: it takes that press, which was not meant for what lies under it.
   * It lies on top of a box that is open, and is told from there: what is
   * behind a box is neither seen nor heard.
   *
   * o: { label, act }, a button in it. Then it stays for ten seconds, and for
   * as long as somebody points at it or has gone there by the keys. Gives what
   * takes the line away, if it is still the one that is shown.
   */
  function toast(text, picture = null, o = null) {
    const t = $('toast'), home = $('sky'), on = topBox();
    if (on) { on.append(t); on.addEventListener('close', () => { if (t.parentNode === on) home.after(t); }, { once: true }); } else if (t.previousElementSibling !== home) home.after(t);
    // A press that was on its way when it came is for what lies under it: it takes none until somebody can have seen it.
    if (t.hidden || o) { t.classList.add('is-new'); clearTimeout(fresh); fresh = setTimeout(() => t.classList.remove('is-new'), 450); }
    const line = h('span', { text }), shutIt = () => { const { top, bottom } = t.getBoundingClientRect(); clearTimeout(gone); t.hidden = true; bared({ top, bottom }); };
    t.replaceChildren(...[picture, line, o ? h('button', { type: 'button', class: 'gr-toast-act', text: o.label, on: { click: e => { e.stopPropagation(); shutIt(); o.act(); } } }) : null].filter(Boolean));
    t.classList.toggle('has-act', !!o); t.hidden = false;
    const end = () => { if (o && t.matches(':hover, :focus-within')) gone = setTimeout(end, 2000); else t.hidden = true; };
    clearTimeout(gone); gone = setTimeout(end, o ? 10000 : 3600);
    t.onclick = shutIt;
    return () => { if (line.parentNode === t && !t.hidden) { clearTimeout(gone); t.hidden = true; } };
  }

  /**
   * A file to keep: true when it is, false when whoever was asked thought
   * better of it. A phone offers its own sheet, where a picture can be sent on.
   * It does so only for a press, and a press is forgotten after a second or
   * so: `slow` says that the file took a while to make, and then null comes
   * back when the phone wants another press.
   */
  async function keepFile(blob, called, slow = false) {
    const file = new File([blob], called, { type: blob.type });
    if (thumb() && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e && e.name === 'AbortError') return false; if (slow && e && e.name === 'NotAllowedError') return null; }
    }
    const url = URL.createObjectURL(blob), a = h('a', { href: url, download: called });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  }

  /** Some words to send on. True if they were copied, false if the phone's own sheet took them or nothing came of it. */
  async function shareText(text) {
    if (thumb() && navigator.share) { try { await navigator.share({ text }); } catch (e) { /* shut again */ } return false; }
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { return false; }
  }

  // ── Words ────────────────────────────────────────────────────────────────

  const names = (list, and = 'och') => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} ${and} ${list[list.length - 1]}`);
  const NUMBERS = ['noll', 'en', 'två', 'tre', 'fyra', 'fem', 'sex', 'sju', 'åtta', 'nio', 'tio', 'elva', 'tolv'];
  /** A small number in letters, a large one in figures. */
  const count = n => NUMBERS[n] || String(n);

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => still.matches;

  root.GR_DOM = { $, h, icon, ICON, button, seg, ask, open, shut, aim, ready, wrote, writing, thumb, lost, astray, renew, say, toast, keepFile, shareText, swapped, settled, stray, bared, slides, through, idle, held, struck, names, count, calm };
})(window);

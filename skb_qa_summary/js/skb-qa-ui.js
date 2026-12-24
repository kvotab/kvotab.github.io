/* ==========================================================================
   SKB QC SUMMARY: what every part of the page draws with

   Texts made safe for HTML, the statuses with their colours and bars, the line
   that says what is going on, what opens under a button, and drawing a part
   anew without taking the keyboard out of the reader's hands.
   ========================================================================== */
'use strict';
/* eslint-disable no-unused-vars */

/* One implementation, in resources/js/kvot-safe.js. */
const esc = (v) => kvotEscapeHtml(v);
/* A long file name may break after an underscore or a slash, not inside a word. */
const breakable = (name) => esc(name).replace(/([_/])/g, '$1<wbr>');
/* What the Folder column shows for a workbook added on its own. */
const NO_FOLDER = '<span class="no-folder" aria-label="no folder">—</span>';
/* A long ID may break after its dots and underscores. */
const breakId = (id) => esc(id).replace(/([._])/g, '$1<wbr>');
/* A number short enough for a list; the card, the data points and the exports have all of it. */
const brief = (v) => (typeof v === 'number' && Number.isFinite(v) ? numberText(Number(v.toPrecision(6))) : showValue(v));

/* ---- Statuses ------------------------------------------------------------------------ */
const swatch = (label) => { const s = styleOf(label); return `<i class="sw${s === 'blank' ? ' blank' : ''}" style="--c:var(--st-${s})"></i>`; };
const badge = (label) => `<span class="badge">${swatch(label)}${esc(label)}</span>`;
/* A bar of the parts of one whole: a status per part, in bar order; tall ones print their share inside. */
function segBar(parts, { tall = false, dense = false, what = 'parameters', label = '' } = {}) {
  const total = parts.reduce((n, [, c]) => n + c, 0);
  if (!total) return '<div class="seg-empty" role="img" aria-label="nothing to count"></div>';
  const aria = parts.map(([k, n]) => `${k} ${fmt(n)}`).join(', ');
  return `<div class="seg${tall ? ' tall' : ''}${dense ? ' dense' : ''}" role="img" aria-label="${esc((label ? label + ': ' : '') + aria)}">` + parts.map(([k, n]) => {
    const style = styleOf(k);
    return `<span class="seg-part ${style}" style="--n:${n};--c:var(--st-${style});--ink:var(--st-ink-${style})" data-tip="${esc(`${k}: ${fmt(n)} ${what} (${pct(n, total)})`)}">${tall ? `<span class="seg-label">${esc(pct(n, total))}</span>` : ''}</span>`;
  }).join('') + '</div>';
}
/* A share printed inside a part that cannot hold it is not printed at all. */
function fitBarLabels() {
  for (const label of document.querySelectorAll('.seg.tall .seg-label')) {
    label.hidden = false;
    if (label.offsetWidth + 12 > label.parentElement.clientWidth) label.hidden = true;
  }
}
/* Approved against the rest, for a line of a table. */
function shareBar(ok, total) {
  if (!total) return '<div class="seg-empty"></div>';
  const tip = (what, n) => `${what}: ${fmt(n)} of ${fmt(total)} (${pct(n, total)})`;
  return `<div class="seg dense" role="img" aria-label="${esc(`${fmt(ok)} of ${fmt(total)} approved`)}">`
    + (ok ? `<span class="seg-part" style="--n:${ok};--c:var(--st-upsar)" data-tip="${esc(tip('Approved', ok))}"></span>` : '')
    + (total - ok ? `<span class="seg-part" style="--n:${total - ok};--c:var(--st-prelim)" data-tip="${esc(tip('Not approved', total - ok))}"></span>` : '') + '</div>';
}
const approvedIn = (params) => { let n = 0; for (const e of params) if (e.approved) n++; return n; };
const approvedText = (params) => (params.length ? `${fmt(approvedIn(params))} of ${plural(params.length, 'parameter')} approved` : 'no parameter');

/* ---- What is going on ------------------------------------------------------------------ */
/*
  The line under the heading. `files` are the ones that gave no data, each with
  its reason, listed under the message for whoever wants to know which they
  were; `actions`, [{ label, run }], are buttons after it.
*/
function showStatus(msg, { error = false, files = [], progress = null, actions = [] } = {}) {
  $('status-text').textContent = msg;
  $('status').className = 'show' + (error ? ' error' : '');
  const list = $('status-files');
  list.hidden = !files.length; list.open = false;
  list.querySelector('ul').innerHTML = files.map((f) => `<li><span class="mono">${esc(f.path)}</span>: ${esc(f.why)}</li>`).join('');
  const bar = $('status-progress');
  bar.hidden = progress == null;
  if (progress != null) bar.firstElementChild.style.width = `${Math.max(0, Math.min(100, progress))}%`;
  $('status-actions').replaceChildren(...actions.map(({ label, run }) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'link-btn'; b.textContent = label; b.addEventListener('click', run); return b; }));
}
function hideStatus() { $('status').className = ''; }

/* ---- Drawing a part anew ------------------------------------------------------------------ */
/*
  A part drawn anew has new buttons, and the keyboard would be left nowhere:
  the one that says what the old one said takes over.
*/
function redraw(el, html) {
  const at = document.activeElement;
  let same = null;
  if (at && at !== el && el.contains(at)) {
    const data = [...at.attributes].filter((a) => a.name.startsWith('data-') && a.name !== 'data-tip');
    same = at.id ? `#${CSS.escape(at.id)}` : data.length ? at.localName + data.map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('') : null;
  }
  el.innerHTML = html;
  if (same) el.querySelector(same)?.focus({ preventScroll: true });
}
/* Safari, where scroll bars take room, counts the one of a table one layout late, and what follows the table lies over it: one more layout cures that. */
function settle(box) {
  if (box.scrollWidth <= box.clientWidth) return;
  box.style.paddingBottom = '1px'; void box.offsetHeight;
  box.style.paddingBottom = ''; void box.offsetHeight;
}
/*
  A list as tall as the window leaves it, so that its heading and what is
  under it stay in sight; on a low window as tall as the window, and the page
  scrolls to it. The panel beside the list ends where the window does.
*/
const barHeight = (name) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
function fitCard() {
  const box = $('card');
  if (box.hidden) return;
  box.style.maxHeight = getComputedStyle(box).position === 'sticky' ? `${Math.max(220, Math.round(window.innerHeight - barHeight('--footer-height') - box.getBoundingClientRect().top - 12))}px` : '';
}
document.addEventListener('scroll', (e) => { if (e.target === document) fitCard(); }, { passive: true, capture: true });
function fitTables() {
  const bar = barHeight, bottom = window.innerHeight - bar('--footer-height');
  for (const box of document.querySelectorAll('.qc-view:not([hidden]) .table-wrap.fit')) {
    if (!box.offsetParent) continue;
    let under = 18;
    for (let next = box.nextElementSibling; next; next = next.nextElementSibling) under += next.offsetHeight + 8;
    const room = bottom - (box.getBoundingClientRect().top + window.scrollY) - under;
    const most = bottom - bar('--header-height') - under - 8;
    box.style.maxHeight = `${Math.round(room >= 340 ? room : Math.max(240, most))}px`;
    settle(box);
  }
  fitCard();
}
/* What makes a list narrower or wider makes its lines taller or lower: the one that was pressed is kept where it was. */
function holdStill(line, act) {
  const box = line()?.closest('.table-wrap'), was = box ? line().getBoundingClientRect().top : 0;
  act();
  const now = box?.isConnected ? line() : null;
  if (now) box.scrollTop += now.getBoundingClientRect().top - was;
}
/* A line of a list brought into sight, inside the list alone: the shortest way for the next one, and to the middle for one from elsewhere. */
function intoSight(line, middle = false) {
  const box = line?.closest('.table-wrap');
  if (!box) return;
  const r = line.getBoundingClientRect(), top = box.getBoundingClientRect().top + box.clientTop, above = r.top - top - (box.querySelector('thead')?.offsetHeight || 0), below = r.bottom - top - box.clientHeight;
  if (above < 0 || below > 0) box.scrollTop += middle ? (above + below) / 2 : above < 0 ? above : below;
}

/* ---- What opens under a button ---------------------------------------------------------------- */
const openUnder = new Map();
/*
  Under its button, or above it where the window has no room below; a small
  window may have room for neither, and then it lies over the button, inside
  the window. From the button's left edge, or up to its right one. A phone's
  keyboard takes its part of the window: what is seen is what counts.
*/
const seen = () => window.visualViewport || { offsetTop: 0, height: window.innerHeight };
function placeUnder(pop, button, right = false) {
  const r = button.getBoundingClientRect(), w = document.documentElement.clientWidth, view = seen(), end = view.offsetTop + view.height - 8;
  openUnder.set(pop, { button, right, top: r.top, left: r.left });
  pop.style.setProperty('--seen', `${Math.round(view.height)}px`);
  pop.style.top = `${Math.round(r.bottom + 4)}px`;
  pop.style.left = right ? 'auto' : `${Math.max(8, Math.round(r.left))}px`;
  pop.style.right = right ? `${Math.max(8, Math.round(w - r.right))}px` : 'auto';
  if (!pop.matches(':popover-open')) return;
  const m = pop.getBoundingClientRect(), left = right ? r.right - m.width : r.left, below = r.bottom + 4, above = r.top - 4 - m.height;
  pop.style.right = 'auto';
  pop.style.left = `${Math.round(Math.max(8, Math.min(left, w - 8 - m.width)))}px`;
  pop.style.top = `${Math.round(below + m.height <= end ? below : above >= view.offsetTop + 8 ? above : Math.max(view.offsetTop + 8, end - m.height))}px`;
}
window.visualViewport?.addEventListener('resize', () => { for (const [pop, was] of openUnder) if (pop.matches(':popover-open') && was.button.isConnected) placeUnder(pop, was.button, was.right); });
/*
  A scroll of the page leaves a list behind its button: it is shut instead. But
  a scroll event may come a frame after the scroll, for one that was over
  before the list was opened, so only a button that has moved counts.
*/
document.addEventListener('scroll', (e) => {
  for (const [pop, was] of openUnder) {
    if (!pop.matches(':popover-open')) { openUnder.delete(pop); continue; }
    if (pop.contains(e.target)) continue;
    const r = was.button.isConnected ? was.button.getBoundingClientRect() : null;
    if (!r || Math.abs(r.top - was.top) > 1 || Math.abs(r.left - was.left) > 1) pop.hidePopover();
  }
}, true);
/* A list that is drawn as it opens. */
function wirePop(id, buttonOf, draw, right = false) {
  const pop = $(id);
  pop.addEventListener('beforetoggle', (e) => { if (e.newState === 'open') { draw(); placeUnder(pop, buttonOf(), right); } });
  pop.addEventListener('toggle', (e) => { if (e.newState === 'open') placeUnder(pop, buttonOf(), right); });
}
/* A menu: under its button, its first item with the keyboard, the arrows between them, and shut by a choice. */
function wireMenu(id, buttonId) {
  const menu = $(id), button = $(buttonId);
  const items = () => [...menu.querySelectorAll('.qc-menu-item')].filter((b) => !b.hidden && !b.disabled);
  menu.addEventListener('beforetoggle', (e) => { if (e.newState === 'open') placeUnder(menu, button, true); });
  menu.addEventListener('toggle', (e) => {
    button.setAttribute('aria-expanded', String(e.newState === 'open'));
    if (e.newState !== 'open') return;
    placeUnder(menu, button, true);
    items()[0]?.focus({ preventScroll: true });
  });
  menu.addEventListener('keydown', (e) => {
    const list = items(), at = list.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[e.key];
    if (e.key === 'Tab') { menu.hidePopover(); return; }
    if (to === undefined || !list.length) return;
    e.preventDefault();
    list[(to + list.length) % list.length].focus();
  });
  menu.addEventListener('click', (e) => { if (e.target.closest('.qc-menu-item')) menu.hidePopover(); });
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
}

/* The tooltip of the bars' parts, and of whatever else carries data-tip. */
(function tooltips() {
  const tip = document.createElement('div');
  tip.id = 'qc-tip'; tip.hidden = true; tip.setAttribute('role', 'tooltip');
  $('app').append(tip);
  const show = (el, x, y) => {
    tip.textContent = el.dataset.tip; tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = `${Math.max(8, Math.min(x + 12, document.documentElement.clientWidth - w - 8))}px`;
    tip.style.top = `${y + 16 + h > window.innerHeight ? y - h - 10 : y + 16}px`;
  };
  document.addEventListener('pointermove', (e) => { const el = e.target.closest?.('[data-tip]'); if (el) show(el, e.clientX, e.clientY); else tip.hidden = true; });
  document.addEventListener('focusin', (e) => { const el = e.target.closest?.('[data-tip]'); if (el) { const r = el.getBoundingClientRect(); show(el, r.left, r.bottom - 8); } });
  document.addEventListener('focusout', () => { tip.hidden = true; });
  document.addEventListener('scroll', () => { tip.hidden = true; }, true);
})();

/* ---- Out of the page ------------------------------------------------------------------------------ */
function download(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  /* Safari takes the file from its address after the click: the address stands a while. */
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
/* A text to the clipboard, and the button that did it says so for a moment. */
async function copyText(text, button) {
  let done = false;
  try { await navigator.clipboard.writeText(text); done = true; }
  catch (e) {
    const area = document.createElement('textarea');
    area.value = text; area.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.append(area); area.select();
    try { done = document.execCommand('copy'); } catch (_) { done = false; }
    area.remove();
  }
  if (!button) return done;
  const was = button.dataset.was ??= button.textContent;
  button.textContent = done ? 'Copied' : 'Not copied';
  clearTimeout(button.timer);
  button.timer = setTimeout(() => { button.textContent = was; delete button.dataset.was; }, 1600);
  return done;
}
const scripts = new Map();
/* A script the page needs only for some things, loaded the first time one of them is asked for. */
function loadScript(src, attributes = {}) {
  if (!scripts.has(src)) {
    scripts.set(src, new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src; Object.assign(el, attributes);
      el.onload = () => resolve();
      el.onerror = () => { scripts.delete(src); el.remove(); reject(new Error(`${src.split('/').pop().split('?')[0]} could not be loaded`)); };
      document.head.append(el);
    }));
  }
  return scripts.get(src);
}
/* Settings of the page that are this browser's own: the columns of a table. Without storage they last the visit. */
const settings = {
  get(name, fallback) { try { return JSON.parse(localStorage.getItem(`kvot.skb-qc.${name}`)) ?? fallback; } catch (e) { return fallback; } },
  set(name, value) { try { localStorage.setItem(`kvot.skb-qc.${name}`, JSON.stringify(value)); } catch (e) { /* for this visit only */ } },
};

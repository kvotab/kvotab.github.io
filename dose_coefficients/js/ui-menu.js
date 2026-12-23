/*
  dose_coefficients.html: a button that opens a short menu.

  In the markup a menu is

      <div class="dc-menu">
        <button data-on-click="dc:menu" aria-haspopup="menu" aria-expanded="false" aria-controls="ID">Save or copy</button>
        <div class="dc-menu-list" id="ID" role="menu" hidden> <button role="menuitem" ...> ... </div>
        <span class="dc-menu-said" role="status"></span>
      </div>

  and each item has its own action. Here: opened by a press or by the down
  arrow, which puts the keyboard on the first item; the arrows, Home and End
  go along the items; Escape, Tab, a press elsewhere and the choice of an item
  shut it. What came of a choice is said beside the button (menuSaid), where
  it was made, for some seconds.
*/
const boxOf = (el) => el.closest('.dc-menu');
const listOf = (box) => box.querySelector('.dc-menu-list');
const buttonOf = (box) => box.querySelector('[aria-haspopup="menu"]');
const itemsOf = (box) => [...listOf(box).querySelectorAll('[role="menuitem"]')].filter((b) => !b.disabled && !b.hidden && b.getClientRects().length);

let open = null; // the menu's box while one is open
function shut(refocus = false) {
  if (!open) return;
  listOf(open).hidden = true;
  buttonOf(open).setAttribute('aria-expanded', 'false');
  if (refocus) buttonOf(open).focus();
  open = null;
}
/** The menu of a button opened, or shut if it is the open one; the keyboard on its first item where it was asked for by a key. */
export function toggleMenu(button, byKey = false) {
  const box = boxOf(button), was = open === box;
  shut();
  if (was) return;
  open = box;
  listOf(box).hidden = false;
  button.setAttribute('aria-expanded', 'true');
  if (byKey) itemsOf(box)[0]?.focus();
  else button.focus({ preventScroll: true }); // for the arrows: in Safari a press gives a button no keyboard
}

document.addEventListener('keydown', (e) => {
  const button = e.target.closest?.('.dc-menu > [aria-haspopup="menu"]');
  if (button && e.key === 'ArrowDown') { e.preventDefault(); if (open !== boxOf(button)) toggleMenu(button, true); else itemsOf(open)[0]?.focus(); return; }
  if (!open) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut(true); return; }
  if (e.key === 'Tab') { shut(); return; }
  if (!listOf(open).contains(e.target)) return;
  const items = itemsOf(open), at = items.indexOf(e.target);
  const to = { ArrowDown: (at + 1) % items.length, ArrowUp: (at - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  items[to].focus();
}, true);
// A press anywhere else shuts it, on a chart too, which stops its own presses.
document.addEventListener('pointerdown', (e) => { if (open && !open.contains(e.target)) shut(); }, true);
// The item chosen: shut first, and the keyboard back on the button, so that what the item opens can take it.
document.addEventListener('click', (e) => { if (open && e.target.closest?.('[role="menuitem"]') && open.contains(e.target)) shut(true); }, true);

/** What went wrong, in the browser's words, to stand within a sentence of the page's: without a full stop of its own. */
export const whyNot = (err) => String(err?.message || err).replace(/\.\s*$/, '');
const timers = new WeakMap();
/** What came of a menu's choice, said beside its button for some seconds; what went wrong stays until the next. */
export function menuSaid(el, text, bad = false) {
  const said = el && boxOf(el)?.querySelector('.dc-menu-said');
  if (!said) return;
  clearTimeout(timers.get(said));
  said.textContent = text;
  said.classList.toggle('bad', bad);
  if (text && !bad) timers.set(said, setTimeout(() => { said.textContent = ''; }, 6000));
}

/*
  dose_coefficients.html: the nuclide field's suggestions.

  Drawn by the page under the field. (A <datalist> popup is placed by the
  browser, and Safari put it in the middle of this page, whose panes scroll
  inside the window.) Typing filters the radionuclides: the element's symbol
  first (i: iodine before indium), then other symbols it begins, mass
  numbers (137), anything containing it.
*/
import { $, h, halfLife, nameKey } from './ui-base.js';
import { elementOf } from './chain.js';

const SUGGEST_MAX = 60;
let nuclides = () => null;             // the radionuclides to suggest from, as they are now: given at the setup
let shown = { items: [], active: -1 }; // the list as it is shown, and the one the arrow keys are at
function suggestions(q) {
  const all = nuclides();
  const k = nameKey(q);
  if (!all) return [];
  if (!k) return all.slice(0, SUGGEST_MAX);
  const hits = [];
  for (const n of all) {
    const key = nameKey(n.name), el = elementOf(n.name).toLowerCase();
    const rank = key.startsWith(k) ? (k.length >= el.length ? 0 : 1)
      : /^\d/.test(k) && key.slice(el.length).startsWith(k) ? 2
        : key.includes(k) ? 3 : -1;
    if (rank >= 0) hits.push([rank, n]);
  }
  return hits.sort((a, b) => a[0] - b[0]).slice(0, SUGGEST_MAX).map(([, n]) => n);
}
export function showSuggest() {
  const input = $('dcNuclide'), list = $('dcNuclideList');
  const items = suggestions(input.value);
  // A name typed in full needs no list.
  if (items.length === 1 && nameKey(items[0].name) === nameKey(input.value)) items.length = 0;
  shown = { items, active: -1 };
  list.replaceChildren(...items.map((n, i) => h('li', { role: 'option', id: `dcSug${i}`, 'data-value': n.name, 'aria-selected': 'false' },
    h('span', {}, n.name), n.T ? h('span', { class: 'dc-sug-t' }, halfLife(n.T)) : null)));
  list.hidden = !items.length;
  list.scrollTop = 0;
  input.setAttribute('aria-expanded', String(!list.hidden));
  input.removeAttribute('aria-activedescendant');
}
export function hideSuggest() {
  const list = $('dcNuclideList');
  if (list.hidden) return;
  list.hidden = true;
  $('dcNuclide').setAttribute('aria-expanded', 'false');
  $('dcNuclide').removeAttribute('aria-activedescendant');
}
function moveSuggest(step) {
  const s = shown, list = $('dcNuclideList');
  if (!s.items.length) return;
  s.active = (s.active + step + s.items.length) % s.items.length;
  for (const li of list.children) li.setAttribute('aria-selected', String(li.id === `dcSug${s.active}`));
  const li = list.children[s.active];
  li.scrollIntoView({ block: 'nearest' });
  $('dcNuclide').setAttribute('aria-activedescendant', li.id);
}
function pickSuggest(name) {
  const input = $('dcNuclide');
  input.value = name;
  hideSuggest();
  input.dispatchEvent(new Event('change', { bubbles: true }));
}
/** nuclidesNow(): the radionuclides to suggest from ({name, T}), or null while there are none. */
export function setupSuggest(nuclidesNow) {
  nuclides = nuclidesNow;
  const input = $('dcNuclide'), list = $('dcNuclideList');
  input.addEventListener('keydown', (e) => {
    const open = !list.hidden;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) showSuggest(); else moveSuggest(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter' && open && shown.active >= 0) {
      e.preventDefault();
      pickSuggest(shown.items[shown.active].name);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      hideSuggest();
    } else if (e.key === 'Tab' || e.key === 'Enter') hideSuggest();
  });
  input.addEventListener('blur', hideSuggest);
  // Back in the field (or clicked after Escape) with something typed: the list again.
  const reopen = () => { if (input.value.trim() && list.hidden) showSuggest(); };
  input.addEventListener('focus', reopen);
  input.addEventListener('click', reopen);
  // Keep the focus in the field while a suggestion is pressed.
  list.addEventListener('mousedown', (e) => e.preventDefault());
  list.addEventListener('click', (e) => { const li = e.target.closest('li[data-value]'); if (li) pickSuggest(li.dataset.value); });
}

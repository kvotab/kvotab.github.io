/*
  dose_coefficients.html: the row of tabs.

  As a keyboard and a screen reader have a row of tabs: each button a tab
  that names the pane it shows, the pane named after it; one stop for the Tab
  key, on the open tab, and from there Left and Right to the tab beside it,
  round the ends, Home and End to the first and the last -- a tab reached is
  a tab shown, as a click shows it.

  Where the row is too narrow for all of them it scrolls sideways, with no
  scroll bar: a button at an end of the row while tabs lie out of sight that
  way, which brings them in, the row faded under it; and the open tab is
  brought into sight whenever a tab is shown, so that the tab the page opens
  on, or one a link goes to, is never out of it.
*/
import { $ } from './ui-base.js';

const list = () => document.querySelector('.dc-tabs');
const tabs = () => [...list().querySelectorAll('button[data-tab]')];
const tabOf = (tab) => list().querySelector(`button[data-tab="${tab}"]`);

/** The tab shown, marked in the row, the row's one stop of the Tab key, and in sight. */
export function markTab(tab) {
  for (const b of tabs()) {
    const on = b.dataset.tab === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    b.tabIndex = on ? 0 : -1;
  }
  seen(tabOf(tab));
}

/** Which way tabs lie out of sight: a button at that end of the row, and the row faded under it. */
function ends() {
  const row = list();
  const back = row.scrollLeft > 1, on = row.scrollLeft + row.clientWidth < row.scrollWidth - 1;
  $('dcTabsBack').hidden = !back;
  $('dcTabsOn').hidden = !on;
  row.classList.toggle('more-back', back);
  row.classList.toggle('more-on', on);
}
const EDGE = 46; // clear of the row's end, where the button and the fade are (the stylesheet's .more-on)
/** A tab brought into sight in the row, moved no further than it takes. */
function seen(b) {
  const row = list();
  if (!b || row.scrollWidth <= row.clientWidth + 1) return;
  const l = row.getBoundingClientRect(), r = b.getBoundingClientRect();
  if (b === row.firstElementChild) row.scrollLeft = 0;
  else if (b === row.lastElementChild) row.scrollLeft = row.scrollWidth;
  else if (r.left < l.left + EDGE) row.scrollLeft -= l.left + EDGE - r.left;
  else if (r.right > l.right - EDGE) row.scrollLeft += r.right - (l.right - EDGE);
  ends();
}
/** The row moved most of its width, towards its start (by -1) or its end (by 1). */
export function moveTabs(by) {
  const row = list();
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  row.scrollBy({ left: by * Math.max(120, Math.round(row.clientWidth * 0.7)), behavior: still ? 'auto' : 'smooth' });
}

/** The row set up; show(tab) shows a tab, as a click on it does. */
export function setupTabs(show) {
  const row = list();
  for (const b of tabs()) {
    const pane = $(`pane-${b.dataset.tab}`);
    b.id = `tab-${b.dataset.tab}`;
    b.setAttribute('aria-controls', pane.id);
    pane.setAttribute('aria-labelledby', b.id);
  }
  row.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const all = tabs(), at = all.indexOf(e.target.closest('button[data-tab]'));
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (at < 0 || to === undefined) return;
    e.preventDefault();
    const b = all[(to + all.length) % all.length];
    show(b.dataset.tab);
    b.focus();
  });
  row.addEventListener('scroll', ends, { passive: true });
  // The row's width, and each tab's: the Batch tab's says how far a batch has come.
  const sizes = new ResizeObserver(ends);
  sizes.observe(row);
  for (const b of tabs()) sizes.observe(b);
  ends();
}

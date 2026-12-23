/*
  dose_coefficients.html: a tab on paper.

  The browser's own Print, and its Save as PDF, print the tab that is open:
  what it shows, without the settings, the tabs, the buttons and the site's
  header and footer, and under it what the numbers are of, as a saved file
  says it. For as long as that takes the page is as on paper (the class
  dc-printing, whose rules are in the stylesheet): in the light theme whatever
  the screen has, as wide as the paper, the charts drawn again at that width,
  and what is wider than it, a table or the model's drawing, made smaller. A
  table that would have to be much smaller is put on the paper's long side,
  which a page can ask for (Safari prints it upright, and as much smaller).
*/
import { $, h, dl, state, tablesOf } from './ui-base.js';
import { chartsAgain } from './ui-charts.js';

const LEAST = 0.4; // nothing is made smaller than this: past it a table is cut at the paper's edge
const TYPE = 8.9 / 12; // a table that has to be smaller than this is set in the stylesheet's small type first (.dc-fit), and is so much smaller by it
let screen = null; // how the page was, while it is as on paper

function toPaper() {
  if (screen) return;
  const root = document.documentElement, pane = $(`pane-${state.tab}`);
  screen = { theme: root.getAttribute('data-theme'), small: [], heads: [], about: null, turned: null };
  root.classList.add('dc-printing', 'dc-still');
  root.setAttribute('data-theme', 'light');
  if ([...pane.querySelectorAll('.dc-table-wrap')].some((box) => pane.clientWidth / box.scrollWidth < TYPE)) {
    root.classList.add('dc-long');
    document.head.append(screen.turned = h('style', {}, '@page { size: landscape; }'));
  }
  chartsAgain();
  const room = pane.clientWidth;
  for (const box of pane.querySelectorAll('.dc-table-wrap, .dc-diagram')) {
    if (box.scrollWidth <= room + 1) continue;
    const small = box.matches('.dc-table-wrap') && room / box.scrollWidth < TYPE;
    box.classList.toggle('dc-fit', small);
    box.style.zoom = String(Math.min(1, Math.max(small ? LEAST / TYPE : LEAST, room / box.scrollWidth)));
    screen.small.push(box);
  }
  // A heading that sorts, as its text: a button is not drawn in a table's heading where that is repeated on the next page.
  for (const button of pane.querySelectorAll('.dc-sort')) {
    const text = document.createTextNode(button.textContent);
    button.replaceWith(text);
    screen.heads.push([text, button]);
  }
  const about = tablesOf(state.tab)?.about;
  if (about?.length) pane.append(screen.about = h('section', { class: 'dc-print-about' }, h('h3', { class: 'dc-h3' }, 'What these numbers are of'), dl(about)));
}
function toScreen() {
  if (!screen) return;
  const { theme, small, heads, about, turned } = screen, root = document.documentElement;
  screen = null;
  about?.remove();
  turned?.remove();
  for (const [text, button] of heads) text.replaceWith(button);
  for (const box of small) { box.style.zoom = ''; box.classList.remove('dc-fit'); }
  if (theme) root.setAttribute('data-theme', theme); else root.removeAttribute('data-theme');
  root.classList.remove('dc-printing', 'dc-long');
  void root.offsetWidth; // the screen's colours at once, while nothing fades
  root.classList.remove('dc-still');
  chartsAgain();
}
addEventListener('beforeprint', toPaper);
addEventListener('afterprint', toScreen);

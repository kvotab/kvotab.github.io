/* ==========================================================================
   distributions.html: THE OPEN TAB ON PAPER

   The browser's own Print, and its Save as PDF, print the tab that is open.
   For as long as that takes the page is as on paper (the class ds-paper,
   whose rules are in distributions.css): in the light theme whatever the
   screen has, as wide as the paper, the charts drawn again at that width, a
   table that is wider set in smaller type, what is typed as text, and without
   what is only there to be pressed. Over it stand the title of the set, the day, and what one
   needs to know to read the numbers: the distributions as they are given, or
   the data of a fit.

   A document of several parts is the report (report.js). While its window is
   open, that is what the browser prints too.
   ========================================================================== */

import { LIGHT, colourKey } from './chart.js';
import { wholeWords } from './words.js';
import { el } from './dom.js';

/* Nothing is made smaller than this: past it a table is cut at the edge. */
const LEAST = 0.4;

/** Whether the browser is laying the page out for paper: nothing is measured, or drawn for the screen, meanwhile. */
export const onPaper = () => window.matchMedia('print').matches;

export function setupPaper(app) {
  const html = document.documentElement;
  const main = document.querySelector('.ds-main');
  let screen = null;      // how the page was, while it is as on paper

  /* What stands over the tab; the Help has headings of its own. */
  function head() {
    const { tab, about } = app.state;
    if (tab === 'help') return '';
    const name = document.querySelector(`.ds-tabs [data-tab="${tab}"]`).textContent;
    const day = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const own = tab === 'fit' ? app.fitPanel.report() || { words: ['There are no fits.'] } : tab === 'sample' ? app.samplePanel.report() : null;
    return el('div', { class: 'ds-paper-head' },
      el('h1', { text: about.title.trim() || 'Probability distributions' }), el('p', { text: `${name} · ${day}` }),
      ...(own ? [].concat(own.words).map((text) => el('p', { class: 'ds-paper-words', text })) : []),
      tab === 'fit' ? null : el('ul', {}, ...app.items().map((it) => el('li', {}, colourKey(it.slot, LIGHT), el('b', { text: ` ${it.name}` }), ` ${wholeWords(it.dist)}${it.visible || tab !== 'chart' ? '' : ' (hidden in the charts)'}`))));
  }

  function toPaper() {
    if (screen) return;
    const report = app.report.sheet();
    if (report) {
      document.body.append(report);
      html.classList.add('ds-paper-other');
      screen = { report };
      return;
    }
    /* whole from the start: should something go wrong on the way to paper, the way back is there all the same */
    screen = {
      theme: html.getAttribute('data-theme'), at: document.activeElement, small: [], back: () => {},
      places: [document.querySelector('.content'), ...document.querySelectorAll('.ds-pane, .ds-table-wrap, .ds-side-scroll')].map((e) => [e, e.scrollTop, e.scrollLeft]).filter(([, top, left]) => top || left),
    };
    html.classList.add('ds-paper');
    html.setAttribute('data-theme', 'light');
    screen.back = app.tabForPaper();
    main.prepend(head());
    /* what is typed and chosen, as text: a field is as wide as it is on the screen, whatever it holds */
    for (const f of main.querySelectorAll('.ds-pane:not([hidden]) .ds-card .ds-inline :is(input, select)')) {
      f.after(el('b', { class: 'ds-paper-typed', text: f.selectedOptions ? [...f.selectedOptions].map((o) => o.textContent).join('') : f.value }));
    }
    for (const box of main.querySelectorAll('.ds-table-wrap')) {
      /* again where it is still too wide: not all of a table goes with its type */
      for (let fit = 1, k = 0; k < 4 && fit > LEAST && box.scrollWidth > box.clientWidth + 1; k++) {
        fit = Math.max(LEAST, (fit * box.clientWidth) / box.scrollWidth);
        box.style.setProperty('--fit', fit.toFixed(3));
      }
      screen.small.push(box);
    }
  }

  function toScreen() {
    if (!screen) return;
    if (screen.report) {
      screen.report.remove();
      html.classList.remove('ds-paper-other');
      screen = null;
      return;
    }
    const { theme, at, small, places, back } = screen;
    for (const e of main.querySelectorAll('.ds-paper-head, .ds-paper-typed')) e.remove();
    for (const box of small) box.style.removeProperty('--fit');
    if (theme) html.setAttribute('data-theme', theme); else html.removeAttribute('data-theme');
    html.classList.remove('ds-paper');
    screen = null;
    back();
    for (const [e, top, left] of places) { e.scrollTop = top; e.scrollLeft = left; }
    /* a field that is not on paper has lost the keyboard to it */
    if (at && at !== document.activeElement && at.isConnected) at.focus({ preventScroll: true });
  }

  window.addEventListener('beforeprint', toPaper);
  window.addEventListener('afterprint', toScreen);
}

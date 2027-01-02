/* ==========================================================================
   logn.html: THE PAGE ON PAPER

   The browser's own Print, and its Save as PDF. For as long as that takes
   the page is as on paper (the class logn-paper, whose rules are in
   logn.css): in the light theme whatever the screen has, as wide as the
   paper, the chart drawn again at that width, a table that is wider made
   smaller, and only what says something there -- what is typed, the numbers,
   the chart and the sections that are open. Over it stands the address that
   opens the page as it was printed.
   ========================================================================== */
(function (root) {
  'use strict';

  const { byId, el } = root.LognParts;

  /* Nothing is made smaller than this: past it a table is cut at the edge. */
  const LEAST = 0.4;
  /* An address nobody would type or read; the page's own is given instead. */
  const LONG = 400;

  /**
   * @param {{draw: function(): void, resized: function(): void, address: function(boolean): string}} page
   *   draw everything again; draw the chart again where its box is no longer
   *   as large as it was drawn; the page's address, with what is on it or bare
   */
  function lognPaper({ draw, resized, address }) {
    const html = document.documentElement;
    let screen = null;    // how the page was, while it is as on paper

    function toPaper() {
      if (screen) return;
      const whole = address(true);
      screen = {
        theme: html.getAttribute('data-theme'), small: [], at: document.activeElement, scrolled: root.scrollY,
        head: el('p', { id: 'paper-head' }, el('strong', { text: 'Lognormal Conversions' }), ` ${whole.length > LONG ? address(false) : whole}`),
      };
      html.classList.add('logn-paper');
      html.setAttribute('data-theme', 'light');
      byId('logn').prepend(screen.head);
      draw();
      for (const box of document.querySelectorAll('#logn .scroll')) {
        /* again where it is still too wide: not all of a table goes with its type */
        for (let fit = 1, k = 0; k < 4 && fit > LEAST && box.scrollWidth > box.clientWidth + 1; k++) {
          fit = Math.max(LEAST, fit * box.clientWidth / box.scrollWidth);
          box.style.setProperty('--fit', fit.toFixed(3));
        }
        screen.small.push(box);
      }
      /* all of a short data set, and not the few lines the field shows */
      for (const area of document.querySelectorAll('#metric-panels textarea')) {
        area.style.height = '0';
        area.style.height = `${Math.min(300, area.scrollHeight + 2)}px`;
        screen.small.push(area);
      }
      /* A button is not drawn in a heading that is repeated on the next page:
         as text, until the comparison is drawn again. */
      for (const button of document.querySelectorAll('.compare-name')) button.replaceWith(el('span', { class: 'compare-name' }, ...button.childNodes));
    }

    function toScreen() {
      if (!screen) return;
      const { theme, small, head, at, scrolled } = screen;
      screen = null;
      head.remove();
      for (const box of small) { box.style.removeProperty('--fit'); box.style.height = ''; }
      if (theme) html.setAttribute('data-theme', theme); else html.removeAttribute('data-theme');
      html.classList.remove('logn-paper');
      draw();
      /* a button that is not on paper has lost the keyboard to it */
      if (at && at !== document.activeElement && at.isConnected) at.focus({ preventScroll: true });
      /* and a page that was shorter there may have been scrolled back */
      root.scrollTo({ top: scrolled, behavior: 'instant' });
      /* Firefox has the page as wide as the window again only after this, and
         does not say that it has */
      requestAnimationFrame(() => requestAnimationFrame(resized));
    }

    root.addEventListener('beforeprint', toPaper);
    root.addEventListener('afterprint', toScreen);
  }

  root.lognPaper = lognPaper;
}(typeof self !== 'undefined' ? self : this));

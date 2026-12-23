/* ==========================================================================
   distributions.html: MENUS

   The File, Marks and Export menus are popovers: opened by their button,
   shut by a press elsewhere or Escape, all by the browser. Here one is put
   under its button (above it where the window has no room below), with the
   edges together that keep it inside the window.

     .ds-menu   a list of things to do: the first takes the focus, the
                arrow keys go through them, one chosen shuts it, and so does
                the page scrolling away under it
     .ds-pop    a small form: it stays while it is used, and stays at its
                button when something scrolls
   ========================================================================== */

export function setupMenus() {
  const all = [...document.querySelectorAll('.ds-menu[popover], .ds-pop[popover]')];
  if (!all.length || typeof HTMLElement.prototype.showPopover !== 'function') return;
  const buttonOf = (menu) => document.querySelector(`[popovertarget="${menu.id}"]`);
  const isOpen = (menu) => menu.matches(':popover-open');
  const items = (menu) => [...menu.querySelectorAll('.ds-menu-item')].filter((b) => !b.hidden && !b.disabled);

  function place(menu) {
    const button = buttonOf(menu);
    if (!button) return;
    const r = button.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    const w = document.documentElement.clientWidth;
    const h = window.innerHeight;
    const left = r.left + m.width <= w - 4 && (r.left + r.right) / 2 < w / 2 ? r.left : r.right - m.width;
    const below = r.bottom + 4;
    menu.style.left = `${Math.round(Math.min(Math.max(4, left), Math.max(4, w - 4 - m.width)))}px`;
    menu.style.top = `${Math.round(below + m.height <= h - 4 ? below : Math.max(4, r.top - 4 - m.height))}px`;
  }

  for (const menu of all) {
    const button = buttonOf(menu);
    menu.addEventListener('toggle', (ev) => {
      if (button) button.setAttribute('aria-expanded', String(ev.newState === 'open'));
      if (ev.newState !== 'open') return;
      place(menu);
      if (menu.classList.contains('ds-menu')) { const first = items(menu)[0]; if (first) first.focus({ preventScroll: true }); }
    });
    if (!menu.classList.contains('ds-menu')) {
      /* its (i) opens the panel at the window's right side: the form makes way where it would cover it. Heard on the
         way in, as the (i) lets its press go no further */
      menu.addEventListener('click', (ev) => {
        if (ev.target.closest('.info-btn')) requestAnimationFrame(() => {
          const panel = document.querySelector('.info-panel');
          /* it slides in: its place is the one it ends at */
          if (panel && isOpen(menu) && document.documentElement.clientWidth - panel.offsetWidth < menu.getBoundingClientRect().right) menu.hidePopover();
        });
      }, true);
      continue;
    }
    menu.addEventListener('click', (ev) => { if (ev.target.closest('.ds-menu-item')) menu.hidePopover(); });
    menu.addEventListener('keydown', (ev) => {
      const list = items(menu);
      const at = list.indexOf(document.activeElement);
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[ev.key];
      if (to === undefined || !list.length) return;
      ev.preventDefault();
      list[(to + list.length) % list.length].focus();
    });
  }
  document.addEventListener('scroll', (ev) => {
    for (const menu of all) {
      if (!isOpen(menu) || menu.contains(ev.target)) continue;
      if (menu.classList.contains('ds-menu')) menu.hidePopover(); else place(menu);
    }
  }, true);
  window.addEventListener('resize', () => { for (const menu of all) if (isOpen(menu)) place(menu); });
  /* a press on a chart lands on the cover Plotly lays over the page, which the browser does not take for a press elsewhere */
  document.addEventListener('pointerdown', (ev) => {
    for (const menu of all) {
      const button = buttonOf(menu);
      if (isOpen(menu) && !menu.contains(ev.target) && !(button && button.contains(ev.target))) menu.hidePopover();
    }
  }, true);
}

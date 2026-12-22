/* ==========================================================================
   THE HANDLES

   Two bars to drag: the one between the tree and the panel beside it, which
   sets how wide the tree is (how high, in a narrow window where the tree is
   above the panel), and the one under the chart, which sets how high the
   chart is. Each is dragged with a mouse, a finger or a pen, moved with the
   arrow keys once the Tab key has reached it, and put back to what the page
   starts with by a double-click or Enter. What they are set to is kept in
   the browser's storage for the next visit.

   The tree's size is a custom property on the panels' container
   (--rb-tree-width, --rb-tree-height), read by rb.css: the layout that is
   in force takes the one that is its own, so a width set in a wide window
   is no height in a narrow one.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/** Where the sizes are kept (localStorage). */
const RB_SIZE_KEYS = { treeWidth: 'rb.treeWidth', treeHeight: 'rb.treeHeight', chartHeight: 'rb.chartHeight' };
/** A press of an arrow key moves a handle this far, in pixels; with Shift, four times as far. */
const RB_HANDLE_STEP = 16;

/** A size kept from an earlier visit, or null. */
function rbStoredSize(key) {
  try {
    const n = Number(localStorage.getItem(key));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (e) { return null; }
}

/** Keep a size for the next visit; null forgets it. */
function rbStoreSize(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(Math.round(value)));
  } catch (e) { /* no storage: for this visit only */ }
}

/**
 * Make a bar a handle: dragged by any pointer, moved by the arrow keys, and
 * reset by a double-click or Enter.
 *
 * @param {HTMLElement} handle
 * @param {Object} how
 * @param {function(): boolean} how.vertical - Whether it moves up and down now
 * @param {function(): number} how.size - The size it sets, as it is now
 * @param {function(): number[]} how.limits - The least and the greatest it may be
 * @param {function(number): void} how.set - Set the size
 * @param {function(): void} how.reset - Back to what the page starts with
 * @param {function(): void} [how.done] - After a change is finished
 * @param {HTMLElement} [how.watch] - What it sets the size of: the size said
 *   for assistive technology follows it, whatever changes it
 */
function rbMakeHandle(handle, how) {
  const within = (n) => {
    const [least, most] = how.limits();
    return Math.max(least, Math.min(n, Math.max(least, most)));
  };
  const say = () => {
    const [least, most] = how.limits();
    handle.setAttribute('aria-orientation', how.vertical() ? 'horizontal' : 'vertical');
    handle.setAttribute('aria-valuemin', String(Math.round(least)));
    handle.setAttribute('aria-valuemax', String(Math.round(Math.max(least, most))));
    handle.setAttribute('aria-valuenow', String(Math.round(how.size())));
  };
  const finish = () => {
    say();
    if (how.done) how.done();
    window.dispatchEvent(new Event('resize'));
  };

  handle.tabIndex = 0;
  handle.setAttribute('role', 'separator');

  let drag = null;
  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    const vertical = how.vertical();
    drag = { id: e.pointerId, vertical, from: vertical ? e.clientY : e.clientX, size: how.size() };
    try { handle.setPointerCapture(e.pointerId); } catch (_) { /* a pointer that cannot be held: its moves still come while it is over the bar */ }
    handle.classList.add('active');
    document.body.style.cursor = vertical ? 'row-resize' : 'col-resize';
    document.body.style.userSelect = 'none';
  });
  handle.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    how.set(within(drag.size + (drag.vertical ? e.clientY : e.clientX) - drag.from));
  });
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    handle.classList.remove('active');
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    finish();
  };
  handle.addEventListener('pointerup', release);
  handle.addEventListener('pointercancel', release);

  handle.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const vertical = how.vertical();
    const step = e.shiftKey ? 4 * RB_HANDLE_STEP : RB_HANDLE_STEP;
    const [least, most] = how.limits();
    let to = null;
    if (e.key === (vertical ? 'ArrowUp' : 'ArrowLeft')) to = how.size() - step;
    else if (e.key === (vertical ? 'ArrowDown' : 'ArrowRight')) to = how.size() + step;
    else if (e.key === 'Home') to = least;
    else if (e.key === 'End') to = most;
    else if (e.key === 'Enter') { e.preventDefault(); how.reset(); finish(); return; }
    else return;
    e.preventDefault();
    how.set(within(to));
    finish();
  });

  // (kvot-actions wires no double-click, so it is bound here)
  handle.addEventListener('dblclick', (e) => {
    e.preventDefault();
    how.reset();
    finish();
  });

  // What is said follows the size itself: a chart drawn where there was
  // none, a window made narrower, a size set from elsewhere.
  if (how.watch && typeof ResizeObserver === 'function') new ResizeObserver(say).observe(how.watch);
  window.addEventListener('resize', say);
  say();
}

// The handle between the tree and the panel beside it
(function () {
  const handle = document.getElementById('resizeHandle');
  const leftPanel = document.getElementById('leftPanel');
  if (!handle || !leftPanel) return;
  const container = leftPanel.parentElement;
  const stacked = () => getComputedStyle(container).flexDirection === 'column';
  const prop = () => (stacked() ? '--rb-tree-height' : '--rb-tree-width');
  const key = () => (stacked() ? RB_SIZE_KEYS.treeHeight : RB_SIZE_KEYS.treeWidth);

  const width = rbStoredSize(RB_SIZE_KEYS.treeWidth);
  if (width) container.style.setProperty('--rb-tree-width', `${width}px`);
  const height = rbStoredSize(RB_SIZE_KEYS.treeHeight);
  if (height) container.style.setProperty('--rb-tree-height', `${height}px`);

  handle.setAttribute('aria-label', 'The size of the file structure: drag, or use the arrow keys');
  handle.setAttribute('aria-controls', 'leftPanel');
  rbMakeHandle(handle, {
    vertical: stacked,
    size: () => { const r = leftPanel.getBoundingClientRect(); return stacked() ? r.height : r.width; },
    // (as rb.css bounds it: six tenths of the room inside the container's
    // padding, seven tenths of its height where the tree is above the panel)
    limits: () => {
      const cs = getComputedStyle(container);
      const across = container.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const down = container.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      return stacked() ? [120, down * 0.7] : [150, across * 0.6];
    },
    set: (n) => container.style.setProperty(prop(), `${Math.round(n)}px`),
    reset: () => { container.style.removeProperty(prop()); rbStoreSize(key(), null); },
    done: () => {
      // (after a reset there is nothing set, and nothing to keep)
      if (container.style.getPropertyValue(prop())) rbStoreSize(key(), parseFloat(container.style.getPropertyValue(prop())));
    },
    watch: leftPanel
  });
})();

// The handle under the chart
(function () {
  const handle = document.getElementById('chartResizeHandle');
  const chart = document.getElementById('plotlyChart');
  if (!handle || !chart) return;

  const height = rbStoredSize(RB_SIZE_KEYS.chartHeight);
  if (height) chart.style.height = `${Math.max(200, Math.min(height, 2000))}px`;

  handle.setAttribute('aria-label', 'The height of the chart: drag, or use the arrow keys');
  handle.setAttribute('aria-controls', 'plotlyChart');
  rbMakeHandle(handle, {
    vertical: () => true,
    size: () => chart.getBoundingClientRect().height,
    limits: () => [parseInt(getComputedStyle(chart).minHeight, 10) || 200, 2000],
    set: (n) => { chart.style.height = `${Math.round(n)}px`; },
    reset: () => { chart.style.height = ''; rbStoreSize(RB_SIZE_KEYS.chartHeight, null); },
    done: () => { if (chart.style.height) rbStoreSize(RB_SIZE_KEYS.chartHeight, parseFloat(chart.style.height)); },
    watch: chart
  });
})();

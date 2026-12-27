/* ==========================================================================
   ENSDF.HTML, THE PAGE: A DRAWING IN ITS VIEW

   The decay chain and the decay scheme are each a drawing in a view of its
   own: it opens with the whole of it in view, is zoomed by the buttons on
   the view's bar, by + − and 0 and by a pinch, and is dragged about. That is
   here once, for both. The map of the page's files is in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    state, hideTip,
  } = ui;

  const DOM = KVOT_ENSDF_DOM;

  /* The colour a drawing stands on: the first background, going out from
     it, that is not transparent. A scheme, and a chain drawn as a series,
     take it for their own, so that they have no edge in their view. */
  function backdrop(el) {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if (c && c !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(c)) return c;
    }
    return '';
  }

  /* A step of the zoom is a quarter; a drawing goes from a quarter of its
     size, or less where that is what shows all of it, to four times. */
  const STEP = 1.25;
  const MOST = 4;

  /**
   * A drawing's place in its view, and the ways of moving it.
   *
   * @param {{view: string, pane: Element, scroll: Element, svg: SVGElement, largest?: number, type?: number, onSmall?: function(boolean)}} at
   *   view is the name state.view has while it is open, and pane the view;
   *   scroll is the box in it that scrolls down, and svg the drawing, in a
   *   box of its own that scrolls across; largest the scale a small drawing
   *   opens at; type the size of its smallest writing, in px at its own size,
   *   and onSmall what is told whether that is too small to read while the
   *   whole drawing is in view
   * @returns {{fit: function, zoomIn: function, zoomOut: function, whole: function, readable: function, setup: function}}
   */
  function drawingZoom(at) {
    const { view, pane, scroll, svg } = at;
    const largest = at.largest || 1.25;
    const draw = svg.parentElement;
    let fittedFor = '';
    let scale = null;   // the scale zoomed to, or null while the whole drawing is in view

    /* The scale at which the whole drawing -- of `size`, or as drawn -- is in
       view, at most `largest`, where a small one would be larger. The room is
       the drawing's own box across (inside the scroll box's padding, or, for
       a chain drawn as a series, out to its edges) and the view under its
       top down. */
    function wholeScale(size) {
      size = size || DOM.drawnSize(svg);
      if (!size) return 1;
      const top = svg.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
      return Math.max(0.01, Math.min(largest, (draw.clientWidth - 2) / size.width, (scroll.clientHeight - top - 2) / size.height));
    }

    /* Writing under 7.5 px cannot be read without effort; in use, a little more, so that what tells of it does not come
       and go with the width it takes itself. */
    let small = false;
    function setScale(to, size) {
      svg.setAttribute('width', Math.round(size.width * to));
      svg.setAttribute('height', Math.round(size.height * to));
      if (!at.onSmall) return;
      const now = scale === null && to * at.type < (small ? 8.5 : 7.5);
      small = now;
      at.onSmall(now);
    }

    /* A drawing opens with the whole of it in view, and stays so as the view
       changes size -- until the reader zooms it, and then it keeps that scale
       while the same thing is drawn again: a box clicked, the theme switched,
       the window resized. `what` says what is drawn; something else opens
       whole again, from its top left. With no `what` the drawing is the one
       there was. */
    function fit(size, what) {
      if (!size || !(draw.clientWidth > 2)) return;
      const fresh = !!what && what !== fittedFor;
      if (fresh) scale = null;
      setScale(scale || wholeScale(size), size);
      if (!fresh) return;
      fittedFor = what;
      draw.scrollLeft = 0;
      scroll.scrollTop = 0;
    }

    /*
      Zoom the drawing by `factor`, keeping the point under (x, y) -- client
      coordinates; by default the middle of what is in view -- where it is.
      The drawing scrolls across in its own box and down with the view, so
      the two scroll positions are set apart.
    */
    function by(factor, x, y) {
      const size = DOM.drawnSize(svg);
      if (!size || !svg.firstChild || state.view !== view) return;
      const r = svg.getBoundingClientRect(), b = scroll.getBoundingClientRect(), d = draw.getBoundingClientRect();
      const cur = r.width / size.width;
      if (!(cur > 0)) return;
      if (x === undefined) {
        x = (Math.max(r.left, d.left) + Math.min(r.right, d.right)) / 2;
        y = (Math.max(r.top, b.top) + Math.min(r.bottom, b.bottom)) / 2;
      }
      const u = (x - r.left) / cur, v = (y - r.top) / cur;
      const top = r.top - b.top + scroll.scrollTop;
      scale = Math.max(Math.min(0.25, wholeScale(size)), Math.min(MOST, (scale || cur) * factor));
      setScale(scale, size);
      const now = +svg.getAttribute('width') / size.width;
      draw.scrollLeft = u * now - (x - d.left);
      scroll.scrollTop = top + v * now - (y - b.top);
    }

    /* The whole of it in view, from its top left, as it opened: it follows
       the view's size again until the next zoom. */
    function whole() {
      const size = DOM.drawnSize(svg);
      if (!size || !svg.firstChild || state.view !== view) return;
      scale = null;
      setScale(wholeScale(size), size);
      draw.scrollLeft = 0;
      scroll.scrollTop = 0;
    }

    /* As large as its writing can be read at, with a place of the drawing, {x, y} at its own size, in view: in the
       middle across, and a third of the way down. */
    function readable(place) {
      const size = DOM.drawnSize(svg);
      if (!size || !svg.firstChild || state.view !== view) return;
      scale = Math.min(MOST, Math.max(1, 11 / at.type));
      setScale(scale, size);
      const top = svg.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
      const now = +svg.getAttribute('width') / size.width;
      draw.scrollLeft = place.x * now - draw.clientWidth / 2;
      scroll.scrollTop = top + place.y * now - scroll.clientHeight / 3;
    }

    /* A drag moves the drawing, as on the chart: across in its own box and
       down with the view, as the scroll bars move it. It takes the left
       button pressed on the drawing, not on a scroll bar, and a move of a few
       pixels, so that a click still picks what is under it; the click that
       ends a drag picks nothing. A finger scrolls the boxes by itself. */
    function setupDrag() {
      let drag = null;
      let dragged = false;
      draw.addEventListener('pointerdown', (ev) => {
        if (ev.pointerType !== 'mouse' || ev.button !== 0 || !svg.contains(ev.target)) return;
        drag = { x: ev.clientX, y: ev.clientY, left: draw.scrollLeft, top: scroll.scrollTop, moved: false };
      });
      const end = () => {
        if (!drag) return;
        if (drag.moved) {
          draw.classList.remove('panning');
          dragged = true;
          setTimeout(() => { dragged = false; });
        }
        drag = null;
      };
      draw.addEventListener('pointermove', (ev) => {
        if (!drag) return;
        /* The button was let go where the drawing did not hear it. */
        if (!(ev.buttons & 1)) { end(); return; }
        const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
        if (!drag.moved) {
          if (Math.hypot(dx, dy) <= 4) return;
          drag.moved = true;
          draw.setPointerCapture(ev.pointerId);
          draw.classList.add('panning');
          hideTip();
        }
        draw.scrollLeft = drag.left - dx;
        scroll.scrollTop = drag.top - dy;
      });
      draw.addEventListener('pointerup', end);
      draw.addEventListener('pointercancel', end);
      draw.addEventListener('click', (ev) => { if (dragged) ev.stopPropagation(); }, true);
    }

    /* Set up once, as the page starts: refitted to the view, zoomed by keys
       and by a pinch, and dragged. */
    function setup() {
      /* Refit the drawing when its container changes width. The scroll box is
         observed, not the drawing's own box, whose size follows the drawing
         and would set off a resize loop. */
      let refit = 0;
      new ResizeObserver(() => {
        if (refit) return;
        refit = requestAnimationFrame(() => {
          refit = 0;
          if (state.view === view && svg.firstChild) fit(DOM.drawnSize(svg));
        });
      }).observe(scroll);
      /* + and − zoom and 0 shows all of it, as on the chart, from anywhere in
         the view, and from nowhere in particular where the reader has such keys
         on -- not from a field, and not with Ctrl or Cmd, which zoom the page. */
      document.addEventListener('keydown', (ev) => {
        if (state.view !== view || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        const t = ev.target;
        if (t === document.body ? !state.oneKey || document.querySelector('dialog[open]') : !pane.contains(t)) return;
        if (t.matches && t.matches('input, select, textarea, [contenteditable]')) return;
        const k = ev.key;
        if (k === '+' || k === '=') by(STEP);
        else if (k === '-' || k === '_') by(1 / STEP);
        else if (k === '0') whole();
        else return;
        ev.preventDefault();
      });
      /* A pinch, which browsers report as the wheel with Ctrl, zooms the
         drawing about the pointer; the wheel alone scrolls. */
      draw.addEventListener('wheel', (ev) => {
        if (!ev.ctrlKey) return;
        ev.preventDefault();
        const dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
        by(Math.exp(-dy * 0.01), ev.clientX, ev.clientY);
      }, { passive: false });
      setupDrag();
    }

    return { fit, zoomIn: () => by(STEP), zoomOut: () => by(1 / STEP), whole, readable, setup };
  }

  // What the files after this one use of it.
  Object.assign(ui, {
    backdrop, drawingZoom,
  });
}(EnsdfUI));

/*
  vectorize-palette.js -- the colours of a picture traced in colour, for
  vectorize.html: how many there are, a swatch for each, and what can be done
  with one: shown as another colour, made the same as one of the others, or
  left out.

  The worker's answer has the palette, the commonest colour first and the
  black lines last:

    of       the colour as it was read from the picture, [r, g, b], or 'lines',
             and by that it is known from then on
    rgb      of the lines, their colour as read
    share    how much of the picture is in it, of 1
    paper    whether it is what the drawing is on
    paint    which of the edits' paints it has, -1 for none

  A change is a paint, { from, to }, among the edits (vectorize-edit.js), so it
  can be undone; from is the colour as read, to the one to show, or null to
  leave it out. The shapes on show get their new colour at once. Colours made
  the same become one shape when they have been traced again.
*/
'use strict';

const KVOT_VZ_PALETTE = (() => {
  const MOST = 24;            // colours
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const hex = (c) => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const rgb = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const same = (a, b) => (typeof a === 'string' || typeof b === 'string' ? a === b : a.every((v, i) => v === b[i]));

  function setup(core) {
    const { el, settings, passOn } = core;
    let chosen = null;        // the colour whose swatch is open, as it was read
    let penOf = null;         // and the one the pen has been given
    let over = null;          // the one pointed at, as it was read
    let most = 0;             // how many there are to find in what is traced, where more were asked for
    let asking = false;       // another number has just been asked for

    const list = () => (core.result && core.result.palette) || [];
    const entry = (of) => (of ? list().find(c => same(c.of, of)) : undefined);
    const asRead = (c) => (c.of === 'lines' ? c.rgb : c.of);

    /* The paint a colour has now, which the drawing on show may not have yet. */
    function paintOf(c) {
      const now = core.edit.now.paints, had = c.paint >= 0 ? core.result.edits.paints[c.paint] : null;
      return now.find(q => same(q.from, c.of)) || (now.includes(had) ? had : null);
    }

    /* The colour it is shown in, or null when it is left out. */
    function shown(c) { const q = paintOf(c); return q ? q.to : asRead(c); }

    /* Show it as to, leave it out (null), or as it was read (undefined). */
    function repaint(c, to) {
      const had = paintOf(c), rest = core.edit.now.paints.filter(q => q !== had);
      if (to && same(to, asRead(c))) to = undefined;
      if (to === undefined && !had) return;
      core.edit.change({ paints: Object.freeze(to === undefined ? rest : rest.concat([{ from: c.of, to }])) });
    }

    // ── The drawing ─────────────────────────────────────────────────────────

    /* The layer of the drawing a colour is in: its own, or that of the colours
       it was made the same as. */
    const layerOf = (c) => core.result.layers.findIndex(l => (c.of === 'lines' ? l.of === 'lines' : c.show && l.of !== 'lines' && l.color === hex(c.show)));

    /* The drawing on show, a path for each colour and one for the lines. */
    function draw() {
      const r = core.result;
      el.layers.textContent = '';
      el.path.style.opacity = '';
      if (!r || !r.layers) {
        el.path.setAttribute('d', r ? r.d : '');
        fill();
        return;
      }
      el.path.setAttribute('d', '');
      for (const l of r.layers) {
        const d = r.d.slice(r.cuts[l.from], r.cuts[l.to]);
        if (l.of === 'lines') { el.path.setAttribute('d', d); continue; }
        const p = document.createElementNS(SVG_NS, 'path');
        p.setAttribute('d', d);
        el.layers.appendChild(p);
      }
      fill();
      // The pointer may be on a swatch still, as before the drawing was new.
      if (over && ![el.swatches, el.sameMenu, el.penMenu].some(b => b.querySelector(':hover, :focus-visible'))) over = null;
      if (over) fade(entry(over));
    }

    const pathOf = (j) => (core.result.layers[j].of === 'lines' ? el.path : el.layers.children[j]);

    /* Each shape's colour as it is now; tried is one being tried out, [the
       colour, what it would be]. */
    function fill(tried) {
      const r = core.result;
      if (!r || !r.layers) { el.path.setAttribute('fill', settings.color); return; }
      r.layers.forEach((l, j) => {
        const c = entry(l.of), to = !c ? rgb(l.color) : tried && tried[0] === c ? tried[1] : shown(c);
        pathOf(j).setAttribute('fill', to ? hex(to) : 'none');
      });
    }

    /* The others faded, while a swatch is pointed at. */
    function fade(c) {
      const r = core.result;
      over = c ? c.of : null;
      if (!r || !r.layers) return;
      const at = c ? layerOf(c) : -1;
      r.layers.forEach((l, j) => { pathOf(j).style.opacity = at < 0 || j === at ? '' : '0.12'; });
    }

    // ── The swatches ────────────────────────────────────────────────────────

    const percent = (v) => (v >= 0.095 ? Math.round(100 * v) : v >= 0.0095 ? (100 * v).toFixed(1).replace(/\.0$/, '') : 'under 1') + ' %';
    const nameOf = (c) => (c.of === 'lines' ? 'The black lines' : c.paper ? 'The paper' : 'A colour');

    /* A swatch's look and its name, on button b. */
    function dress(b, c) {
      const to = shown(c);
      b.className = 'vz-swatch' + (to ? '' : ' vz-swatch-out') + (c.of === 'lines' ? ' vz-swatch-lines' : c.paper ? ' vz-swatch-paper' : '');
      b.style.setProperty('--c', hex(to || asRead(c)));
      b.setAttribute('aria-label', `${nameOf(c)}, ${to ? hex(to) : 'left out'}, ${percent(c.share)} of the picture`);
      b.title = `${to ? hex(to) : 'Left out'}, ${percent(c.share)}`;
      return b;
    }

    const button = () => { const b = document.createElement('button'); b.type = 'button'; return b; };

    function show() {
      const on = settings.ink === 'colour', all = on ? list() : [];
      el.colours.hidden = !on;
      if (!on) { chosen = null; return; }
      const n = all.filter(c => c.of !== 'lines').length, asked = core.src ? most || core.src.colours : 0, had = document.activeElement;
      el.count.textContent = !n ? '–' : asked ? String(asked) : `auto: ${n}`;
      el.countAuto.setAttribute('aria-pressed', String(!asked));
      for (const b of [el.fewer, el.more, el.countAuto]) b.disabled = !n;
      if (n) { el.fewer.disabled = (asked || n) <= 1; el.more.disabled = (asked || n) >= MOST; passOn(had, el.more, el.fewer); }
      // The buttons there are kept, so that the keyboard stays where it is.
      const box = el.swatches;
      while (box.children.length > all.length) box.lastElementChild.remove();
      while (box.children.length < all.length) {
        const b = button();
        b.addEventListener('click', () => { const c = b.colour; select(chosen && same(chosen, c.of) ? null : c.of); });
        for (const [type, over] of [['pointerenter', 1], ['pointerleave', 0], ['focus', 1], ['blur', 0]]) b.addEventListener(type, () => fade(over && (type !== 'focus' || b.matches(':focus-visible')) ? b.colour : null));
        box.append(b);
      }
      if (chosen && !entry(chosen)) chosen = nearest(chosen);
      all.forEach((c, i) => {
        const b = dress(box.children[i], c);
        b.colour = c;
        b.setAttribute('aria-pressed', String(!!chosen && same(chosen, c.of)));
      });
      showChosen();
    }

    /* The colour nearest to one that is not there any more, if one is near. */
    function nearest(of) {
      if (of === 'lines') return null;
      let best = 40, at = null;
      for (const c of list()) if (c.of !== 'lines') { const d = Math.hypot(...c.of.map((v, i) => v - of[i])); if (d < best) { best = d; at = c.of; } }
      return at;
    }

    function showChosen() {
      const c = entry(chosen);
      el.swatchBox.hidden = !c;
      if (!c) return;
      const to = shown(c), had = paintOf(c);
      el.swatchColour.value = hex(to || asRead(c));
      el.swatchColour.disabled = !to;
      el.swatchName.textContent = `${nameOf(c)}: ${to ? hex(to) : 'left out'}, ${percent(c.share)}`;
      const keys = document.activeElement;
      el.swatchBack.hidden = !had || !to;
      passOn(keys, el.swatchOut);
      el.swatchOut.textContent = to ? 'Leave out' : 'Put back';
      el.swatchSame.disabled = !to || list().filter(shown).length < 2;
    }

    function select(of) {
      chosen = of;
      show();
      if (of && !el.swatchBox.hidden) el.swatchBox.scrollIntoView({ block: 'nearest' });
    }

    el.swatchColour.addEventListener('input', () => { const c = entry(chosen); if (c) fill([c, rgb(el.swatchColour.value)]); });
    el.swatchColour.addEventListener('change', () => { const c = entry(chosen); if (c) repaint(c, rgb(el.swatchColour.value)); });
    el.swatchBack.addEventListener('click', () => { const c = entry(chosen); if (c) repaint(c, undefined); });
    el.swatchOut.addEventListener('click', () => { const c = entry(chosen); if (c) repaint(c, shown(c) ? null : undefined); });

    /* A popover with the colours to choose from, but not without: those left
       out, and what is not wanted. */
    function chooser(menu, wanted, pick) {
      menu.addEventListener('beforetoggle', (e) => {
        if (e.newState !== 'open') { fade(null); return; }
        menu.replaceChildren(...list().filter(c => shown(c) && wanted(c)).map(c => {
          const b = dress(button(), c);
          b.setAttribute('role', 'menuitem');
          b.addEventListener('click', () => pick(c));
          b.addEventListener('pointerenter', () => fade(c));
          b.addEventListener('pointerleave', () => fade(null));
          return b;
        }));
      });
    }
    chooser(el.sameMenu, c => !same(c.of, chosen), (c) => { const from = entry(chosen); if (from) repaint(from, shown(c)); });
    chooser(el.penMenu, () => true, (c) => { penOf = c.of; showPen(); });

    /* How many colours: as many as asked for, or 0 for as many as it takes. */
    function ask(n) {
      if (!core.src) return;
      core.src.colours = n && Math.max(1, Math.min(MOST, n));
      most = 0;
      asking = true;
      show();
      core.keep();
      core.schedule(0);
    }
    const now = () => most || core.src.colours || list().filter(c => c.of !== 'lines').length;
    el.fewer.addEventListener('click', () => ask(now() - 1));
    el.more.addEventListener('click', () => ask(now() + 1));
    el.countAuto.addEventListener('click', () => ask(0));

    /* A new drawing is here: where fewer colours were found than asked for,
       there are no more to find in it. What was asked for stands all the same:
       the picture may be cropped, and have them all again when it is not. */
    function drawn() {
      const n = list().filter(c => c.of !== 'lines').length;
      if (n) {
        most = core.src.colours > n ? n : 0;
        if (most && asking) core.setStatus('There are no more colours than these to find.');
        asking = false;
      }
      draw();
      show();
    }

    // ── The pen ─────────────────────────────────────────────────────────────

    /* The colour the pen draws in, as it was read: the one it was given, or
       the black lines, or where there are none the darkest colour. */
    function pen() {
      const at = penOf && (entry(penOf) || entry(nearest(penOf)));
      if (at && shown(at)) return at.of;
      const all = list().filter(c => shown(c)), ink = all.find(c => c.of === 'lines');
      if (ink) return 'lines';
      const dark = (c) => { const [r, g, b] = shown(c); return 2 * r + 5 * g + b; };
      const by = all.filter(c => !c.paper).sort((a, b) => dark(a) - dark(b))[0] || all[0];
      return by ? by.of : 'lines';
    }

    function showPen() {
      const c = entry(pen());
      if (c) el.penSwatch.style.setProperty('--c', hex(shown(c) || asRead(c)));
    }

    return {
      show, draw, drawn, fill, select, showPen, pen,
      /* The colour of the paper, or null where there is none. */
      paper() { const c = list().find(q => q.paper), to = c && shown(c); return to ? hex(to) : null; },
      /* Whether a stroke in this paint goes with the black lines, on top. */
      inLines: (paint) => (!paint || paint === 'lines') && list().some(c => c.of === 'lines'),
      /* What a stroke in this paint is shown in. */
      colourOf(paint) { const c = entry(paint) || entry(nearest(paint || 'lines')) || entry(pen()), to = c && shown(c); return to ? hex(to) : '#000000'; },
      /* For a new picture. */
      reset() { chosen = null; penOf = null; over = null; most = 0; asking = false; },
      get chosen() { return chosen; },
    };
  }

  return { setup, hex, rgb, same, MOST };
})();

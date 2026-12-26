/* ==========================================================================
   SUDOKU - THE BOARD

   The 9 x 9 board of sudoku.html, as the page draws it for play, for the
   lessons and the training, and as a picture for printing.

     create(host, opts)  a live board: nine boxes of nine cells, each cell a
                         digit and a 3 x 3 grid of notes, with an SVG layer
                         on top for a hint's links. update(view) redraws
                         only what changed.
     svg(values, opts)   a board as an SVG string (printing, previews).

   The view passed to update() is plain data:

     values, givens      81 digits each (0 empty; givens marks the clues)
     notes               81 masks (bit d-1 for digit d)
     colours             81 small numbers (0 none, 1-6 a colour)
     marks               81 numbers with the colours of the single notes,
                         three bits a digit (see sudoku-moves.js), or nothing
     selected            the selected cell, or -1
     picked              a Set of cells picked together (several at once),
                         or nothing
     quiet               draw the picked cell as a ring only, so that it does
                         not cover what a hint tints
     focus               a digit to show wherever it is or may go, or 0
     dim                 a Set of cells to draw faintly, or nothing
     frame               a Set of cells to tint as what is asked about
     peers, same         highlight the selected cell's units / its digit
     wrong, conflicts    Sets of cells to mark
     refs                a Set of cells the words beside the board name, to
                         ring while they are pointed at
     unsure              a Set of cells to mark as doubtful (a digit read
                         off a picture)
     photo               a Set of cells to show as their piece of a picture
                         of the whole grid, the digit small in the corner:
                         for a board made with opts.photo, whose host has the
                         picture as --photo (sudoku.css)
     hint                { step, level }: what to draw of a hint (see below)
     reveal              cells showing a just-placed digit's pop
     coords              number the rows and columns in the board's margin

   A hint's level decides how much is drawn: 2 tints the units, 3 adds the
   pattern's cells and candidates and the links, 4 adds what goes (struck
   in red) and what is placed.
   ========================================================================== */

const SU_BOARD = (() => {
  'use strict';

  const SVGNS = 'http://www.w3.org/2000/svg';
  const ROW = (i) => (i / 9) | 0;
  const COL = (i) => i % 9;
  const BOXOF = (i) => ((ROW(i) / 3) | 0) * 3 + ((COL(i) / 3) | 0);
  const UNIT_CELLS = [];
  for (let r = 0; r < 9; r++) UNIT_CELLS.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
  for (let c = 0; c < 9; c++) UNIT_CELLS.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));
  for (let b = 0; b < 9; b++) {
    const r0 = ((b / 3) | 0) * 3, c0 = (b % 3) * 3, u = [];
    for (let k = 0; k < 9; k++) u.push((r0 + ((k / 3) | 0)) * 9 + c0 + (k % 3));
    UNIT_CELLS.push(u);
  }

  // Where the picture of the whole grid lies behind a cell so that its own
  // piece shows, along one side (`k`, the row or the column): 1.2 times the
  // cell's size, its middle a little up and to the left of the cell's, clear
  // of the digit in the corner. (A percentage of a background's place is
  // of the cell's width less the picture's.)
  const ZOOM = 1.2, MIDDLE = 0.44;
  const piece = (k) => ((k + 0.5) * ZOOM - MIDDLE) / (9 * ZOOM - 1) * 100 + '%';

  function create(host, opts) {
    const o = opts || {};
    const bid = o.id || 'b';
    host.textContent = '';
    const root = document.createElement('div');
    root.className = 'su-board' + (o.mini ? ' su-board-mini' : '');
    root.setAttribute('role', 'grid');
    if (o.label) root.setAttribute('aria-label', o.label);
    if (o.multi) root.setAttribute('aria-multiselectable', 'true');
    const cells = [];
    const boxes = [];
    for (let b = 0; b < 9; b++) {
      const box = document.createElement('div');
      box.className = 'su-box';
      box.setAttribute('role', 'presentation');
      boxes.push(box);
      root.appendChild(box);
    }
    for (let i = 0; i < 81; i++) {
      const cell = document.createElement('div');
      cell.className = 'su-cell';
      cell.dataset.cell = String(i);
      cell.id = `${bid}-c${i}`;
      cell.tabIndex = i ? -1 : 0;
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-selected', 'false');
      // where a cell's piece of a picture of the whole grid is (see `photo`)
      if (o.photo) { cell.style.setProperty('--px', piece(COL(i))); cell.style.setProperty('--py', piece(ROW(i))); }
      const v = document.createElement('span');
      v.className = 'su-v';
      const n = document.createElement('span');
      n.className = 'su-n';
      n.setAttribute('aria-hidden', 'true');
      const marks = [];
      for (let d = 1; d <= 9; d++) {
        const m = document.createElement('span');
        m.className = 'su-m';
        m.dataset.d = String(d);
        n.appendChild(m);
        marks.push(m);
      }
      cell.appendChild(v);
      cell.appendChild(n);
      cells.push({ el: cell, v, n, marks, cls: '', val: -1, note: -1, mcls: new Array(10).fill(''), on: false });
      boxes[BOXOF(i)].appendChild(cell);
    }
    // The cells sit in their boxes; to a screen reader they are nine rows
    // of nine, as a grid has them.
    for (let r = 0; r < 9; r++) {
      const row = document.createElement('div');
      row.className = 'su-row-a11y';
      row.setAttribute('role', 'row');
      row.setAttribute('aria-owns', Array.from({ length: 9 }, (_, c) => `${bid}-c${r * 9 + c}`).join(' '));
      root.appendChild(row);
    }
    let cursor = 0;
    const layer = document.createElementNS(SVGNS, 'svg');
    layer.setAttribute('class', 'su-links');
    layer.setAttribute('aria-hidden', 'true');
    root.appendChild(layer);
    const coords = document.createElement('div');
    coords.className = 'su-coords';
    coords.setAttribute('aria-hidden', 'true');
    for (let k = 1; k <= 9; k++) {
      const a = document.createElement('span'); a.className = 'su-coord-r'; a.style.setProperty('--k', k); a.textContent = String(k); coords.appendChild(a);
      const b = document.createElement('span'); b.className = 'su-coord-c'; b.style.setProperty('--k', k); b.textContent = String(k); coords.appendChild(b);
    }
    root.appendChild(coords);
    host.appendChild(root);

    let last = null;
    let linkKey = '';
    let numbered = false;
    let words = o.words || null;

    function cellOfEvent(ev) {
      const el = ev.target.closest('.su-cell');
      return el && root.contains(el) ? +el.dataset.cell : -1;
    }
    // The note a pointer is over (for a fine pointer clicking a candidate).
    function noteOfEvent(ev) {
      const m = ev.target.closest('.su-m');
      return m && root.contains(m) ? +m.dataset.d : 0;
    }

    function update(view) {
      last = view;
      const V = view.values, G = view.givens, N = view.notes, K = view.colours, M = view.marks;
      const sel = view.selected === undefined ? -1 : view.selected;
      const picked = view.picked && view.picked.size > 1 ? view.picked : null;
      const selDigit = sel >= 0 && !picked ? V[sel] : 0;
      const focus = view.focus || 0;
      const hl = hintMarks(view.hint);
      if (numbered !== !!view.coords) { numbered = !!view.coords; root.classList.toggle('has-coords', numbered); }
      for (let i = 0; i < 81; i++) {
        const c = cells[i];
        const d = V[i];
        let cls = 'su-cell';
        if (G && G[i]) cls += ' is-given';
        else if (d) cls += ' is-user';
        if (picked) { if (picked.has(i)) cls += ' is-sel is-pick'; }
        else if (i === sel) cls += view.quiet ? ' is-quiet' : ' is-sel';
        else if (sel >= 0 && view.peers && (ROW(i) === ROW(sel) || COL(i) === COL(sel) || BOXOF(i) === BOXOF(sel))) cls += ' is-peer';
        const on = picked ? picked.has(i) : i === sel;
        if (c.on !== on) { c.el.setAttribute('aria-selected', String(on)); c.on = on; }
        if (d && ((view.same && selDigit && d === selDigit) || (focus && d === focus))) cls += ' is-same';
        if (view.wrong && view.wrong.has(i)) cls += ' is-wrong';
        if (view.conflicts && view.conflicts.has(i)) cls += ' is-conflict';
        if (K && K[i]) cls += ' k' + K[i];
        if (hl.unit.has(i)) cls += ' h-unit';
        if (hl.unit2.has(i)) cls += ' h-unit2';
        if (hl.cell.has(i)) cls += ' h-cell';
        if (hl.block.has(i)) cls += ' h-block';
        if (hl.place.has(i)) cls += ' h-place';
        if (view.flash && view.flash.has(i)) cls += ' is-flash';
        if (view.unsure && view.unsure.has(i)) cls += ' is-unsure';
        if (view.photo && view.photo.has(i)) cls += ' is-photo';
        if (view.dim && view.dim.has(i)) cls += ' is-dim';
        if (view.frame && view.frame.has(i)) cls += ' h-unit';
        if (view.refs && view.refs.has(i)) cls += ' is-ref';
        if (c.cls !== cls) { c.el.className = cls; c.cls = cls; }
        const shown = d || (hl.place.has(i) ? hl.place.get(i) : 0);
        if (c.val !== shown) {
          c.v.textContent = shown ? String(shown) : '';
          c.val = shown;
          if (view.reveal && view.reveal.has(i)) {
            c.v.classList.remove('is-pop');
            void c.v.offsetWidth;
            c.v.classList.add('is-pop');
          }
        }
        // a digit a hint places stands alone: its cell's notes are not drawn under it
        const note = shown ? 0 : N[i];
        if (c.note !== note) {
          for (let k = 1; k <= 9; k++) c.marks[k - 1].textContent = note & (1 << (k - 1)) ? String(k) : '';
          c.note = note;
        }
        for (let k = 1; k <= 9; k++) {
          let mc = 'su-m';
          if (note & (1 << (k - 1))) {
            if (focus === k) mc += ' n-focus';
            const own = M ? (M[i] >>> (3 * (k - 1))) & 7 : 0;
            if (own) mc += ' mk' + own;
            const role = hl.cand.get(i * 10 + k);
            if (role) mc += ' n-' + role;
          }
          if (c.mcls[k] !== mc) { c.marks[k - 1].className = mc; c.mcls[k] = mc; }
        }
        if (words) c.el.setAttribute('aria-label', words(i, d, G && G[i], d ? 0 : N[i]));
      }
      setCursor(sel >= 0 ? sel : cursor);
      drawLinks(view.hint);
    }

    // The cell the Tab key comes to, and that has the keyboard while it is
    // in the board: the selected one.
    function setCursor(i) {
      if (i < 0 || i > 80) return;
      if (i !== cursor) { cells[cursor].el.tabIndex = -1; cursor = i; }
      cells[i].el.tabIndex = 0;
      const a = document.activeElement;
      if (a && a !== cells[i].el && a.classList && a.classList.contains('su-cell') && root.contains(a)) cells[i].el.focus({ preventScroll: true });
    }
    function focusCell(i) {
      setCursor(i);
      if (i >= 0 && i <= 80 && document.activeElement !== cells[i].el) cells[i].el.focus({ preventScroll: true });
    }
    // The cell of this board under a point of the window, or -1.
    function cellAt(x, y) {
      const el = document.elementFromPoint(x, y);
      const c = el && el.closest ? el.closest('.su-cell') : null;
      return c && root.contains(c) ? +c.dataset.cell : -1;
    }

    // What a hint draws, by level.
    function hintMarks(h) {
      const out = { unit: new Set(), unit2: new Set(), cell: new Set(), block: new Set(), place: new Map(), cand: new Map() };
      if (!h || !h.step) return out;
      const st = h.step, lv = h.level, hl = st.hl || {};
      if (lv >= 2) {
        for (const u of hl.units || []) for (const i of UNIT_CELLS[u]) out.unit.add(i);
        for (const u of hl.units2 || []) for (const i of UNIT_CELLS[u]) out.unit2.add(i);
      }
      if (lv >= 3) {
        for (const i of hl.cells || []) out.cell.add(i);
        for (const i of hl.blockers || []) out.block.add(i);
        for (const [i, d, role] of hl.cands || []) out.cand.set(i * 10 + d, role);
      }
      if (lv >= 4) {
        for (const [i, d] of st.elim || []) out.cand.set(i * 10 + d, 'elim');
        for (const [i, d] of st.place || []) { out.place.set(i, d); out.cand.delete(i * 10 + d); }
      }
      return out;
    }

    // The links of a chain, from candidate to candidate, measured off the
    // cells as laid out (box lines make the spacing uneven).
    function drawLinks(h) {
      const links = h && h.step && h.level >= 3 && h.step.hl && h.step.hl.links ? h.step.hl.links : null;
      const w = root.clientWidth, ht = root.clientHeight;
      const key = links ? JSON.stringify(links) + '|' + w + 'x' + ht : '';
      if (key === linkKey) return;
      linkKey = key;
      layer.textContent = '';
      if (!links || !w) return;
      layer.setAttribute('viewBox', `0 0 ${w} ${ht}`);
      const base = root.getBoundingClientRect();
      const at = (c, d) => {
        const list = Array.isArray(c) ? c : [c];
        let x = 0, y = 0;
        for (const i of list) {
          const r = cells[i].el.getBoundingClientRect();
          const k = d - 1;
          x += r.left - base.left + ((k % 3) + 0.5) * r.width / 3;
          y += r.top - base.top + (((k / 3) | 0) + 0.5) * r.height / 3;
        }
        return [x / list.length, y / list.length];
      };
      const defs = document.createElementNS(SVGNS, 'defs');
      const marker = document.createElementNS(SVGNS, 'marker');
      marker.setAttribute('id', 'su-arrow-' + (o.id || 'b'));
      marker.setAttribute('viewBox', '0 0 10 10');
      marker.setAttribute('refX', '9');
      marker.setAttribute('refY', '5');
      marker.setAttribute('markerWidth', '6');
      marker.setAttribute('markerHeight', '6');
      marker.setAttribute('orient', 'auto-start-reverse');
      const tip = document.createElementNS(SVGNS, 'path');
      tip.setAttribute('d', 'M0,0 L10,5 L0,10 z');
      tip.setAttribute('class', 'su-arc-tip');
      marker.appendChild(tip);
      defs.appendChild(marker);
      layer.appendChild(defs);
      const cw = w / 9;
      for (const [a, da, b, db, strong] of links) {
        const [x1, y1] = at(a, da), [x2, y2] = at(b, db);
        const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
        const pad = Math.min(cw * 0.16, len / 3);
        const sx = x1 + dx / len * pad, sy = y1 + dy / len * pad;
        const ex = x2 - dx / len * pad, ey = y2 - dy / len * pad;
        const bend = Math.min(len * 0.18, cw * 0.6);
        const mx = (sx + ex) / 2 - dy / len * bend, my = (sy + ey) / 2 + dx / len * bend;
        const path = document.createElementNS(SVGNS, 'path');
        path.setAttribute('d', `M${sx.toFixed(1)},${sy.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`);
        path.setAttribute('class', 'su-arc ' + (strong ? 'is-strong' : 'is-weak'));
        path.setAttribute('marker-end', `url(#su-arrow-${o.id || 'b'})`);
        layer.appendChild(path);
      }
    }

    // Redraw the links when the board changes size (in a frame, not inside
    // the observer: a redraw there can resize and loop).
    let raf = 0;
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => { linkKey = ''; if (last) drawLinks(last.hint); });
      }).observe(root);
    }

    return {
      root, cells: cells.map((c) => c.el), update, cellOfEvent, noteOfEvent, cellAt, focusCell, setCursor,
      setWords(fn) { words = fn; },
      cellRect(i) { return cells[i].el.getBoundingClientRect(); },
    };
  }

  // A board as an SVG string: values (with givens bold), optional notes.
  function svg(values, opts) {
    const o = opts || {};
    const size = o.size || 360;
    const c = size / 9;
    const ink = o.ink || '#161b22';
    const user = o.user || '#2b5d9a';
    const lines = [];
    for (let k = 0; k <= 9; k++) {
      const wgt = k % 3 === 0 ? (o.thick || 2.2) : (o.thin || 0.8);
      const p = (k * c).toFixed(2);
      lines.push(`<line x1="${p}" y1="0" x2="${p}" y2="${size}" stroke="${ink}" stroke-width="${wgt}"/>`);
      lines.push(`<line x1="0" y1="${p}" x2="${size}" y2="${p}" stroke="${ink}" stroke-width="${wgt}"/>`);
    }
    const text = [];
    for (let i = 0; i < 81; i++) {
      const d = values[i];
      const x = (COL(i) + 0.5) * c, y = (ROW(i) + 0.5) * c;
      if (d) {
        const given = !o.givens || o.givens[i];
        text.push(`<text x="${x.toFixed(1)}" y="${(y + c * 0.22).toFixed(1)}" font-size="${(c * 0.62).toFixed(1)}" text-anchor="middle" fill="${given ? ink : user}" font-weight="${given ? 600 : 400}">${d}</text>`);
      } else if (o.notes && o.notes[i]) {
        for (let k = 1; k <= 9; k++) {
          if (!(o.notes[i] & (1 << (k - 1)))) continue;
          const nx = COL(i) * c + (((k - 1) % 3) + 0.5) * c / 3;
          const ny = ROW(i) * c + ((((k - 1) / 3) | 0) + 0.5) * c / 3;
          text.push(`<text x="${nx.toFixed(1)}" y="${(ny + c * 0.08).toFixed(1)}" font-size="${(c * 0.24).toFixed(1)}" text-anchor="middle" fill="${o.noteInk || '#5d6773'}">${k}</text>`);
        }
      }
    }
    const font = o.font || "'IBM Plex Sans', system-ui, sans-serif";
    return `<svg${o.cls ? ` class="${o.cls}"` : ''} xmlns="${SVGNS}" viewBox="-2 -2 ${size + 4} ${size + 4}" width="${o.width || size}" height="${o.width || size}" font-family="${font}" role="img"${o.label ? ` aria-label="${o.label}"` : ''}>`
      + (o.paper ? `<rect x="-2" y="-2" width="${size + 4}" height="${size + 4}" fill="${o.paper}"/>` : '')
      + lines.join('') + text.join('') + '</svg>';
  }

  return { create, svg, UNIT_CELLS };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = SU_BOARD;

/* ==========================================================================
   CELLS CHOSEN IN A TABLE

   In the table of a dataset's values (valuesTable, rb-values.js) a cell is
   chosen, or a block of them, as in a spreadsheet: by a press on one, by
   drawing from one to another, by a column's name, by a row's number, and by
   the keys. Which they are is kept here, and the mouse and the keys are
   heard; the table shows them.
   ========================================================================== */

'use strict';   // see the script manifest in rb.html for why

/**
 * A part of a table: from one row and column to another, both among them.
 *
 * @typedef {Object} Block
 * @property {number} top
 * @property {number} left
 * @property {number} bottom
 * @property {number} right
 */

/** How many cells a block has. */
function blockSize(block) {
  return (block.bottom - block.top + 1) * (block.right - block.left + 1);
}

/**
 * Let cells be chosen in a table. Its rows have their number in `data-row`,
 * its cells and the columns' names theirs in `data-col`, both from 0.
 *
 * @param {Object} of
 * @param {HTMLTableElement} of.table - It takes the keyboard
 * @param {HTMLElement} of.box - What it scrolls in
 * @param {function(): [number, number]} of.size - How many rows and columns it has, those not drawn among them
 * @param {function(): {first: number, rows: number, col: number}} of.view - The first row and column in view, and how many rows are
 * @param {function(number, number)} of.show - Brings a cell into view
 * @param {function(number)} of.turn - Scrolls it so many rows on
 * @param {function} of.changed - Told when others are chosen
 * @param {function} of.copy - Asked to copy them
 * @returns {{at: function(): ([number, number]|null), block: function(): (Block|null), several: function(): boolean, take: function}}
 */
function chooseCells({ table, box, size, view, show, turn, changed, copy }) {
  // The cell chosen, and the corner across from it of the block that it begins: the same where it is one cell
  let at = null;
  let to = null;

  /** Choose a cell, or a block from it to another; none where it is null. */
  const take = (first, last = first) => {
    const [rows, cols] = size();
    const within = ([i, j]) => [Math.max(0, Math.min(rows - 1, i)), Math.max(0, Math.min(cols - 1, j))];
    [at, to] = first ? [within(first), within(last)] : [null, null];
    changed();
  };
  const several = () => !!at && (at[0] !== to[0] || at[1] !== to[1]);
  const block = () => at && {
    top: Math.min(at[0], to[0]), left: Math.min(at[1], to[1]), bottom: Math.max(at[0], to[0]), right: Math.max(at[1], to[1]),
  };

  /** What a press takes, by what is under it: a cell, a row by its number, a column by its name, or all by the corner. */
  const placeOf = (target) => {
    const cell = target instanceof Element && table.contains(target) ? target.closest('th, td') : null;
    if (!cell) return null;
    const { row } = cell.parentElement.dataset;
    const { col } = cell.dataset;
    const kind = row !== undefined ? (col !== undefined ? 'cell' : 'row') : col !== undefined ? 'column' : cell.cellIndex === 0 ? 'all' : '';
    return kind ? { kind, row: Number(row || 0), col: Number(col || 0) } : null;
  };
  const press = ({ kind, row, col }, further) => {
    const [rows, cols] = size();
    const from = further && at ? at : [row, col];
    take({ cell: from, row: [from[0], 0], column: [0, from[1]], all: [0, 0] }[kind],
         { cell: [row, col], row: [row, cols - 1], column: [rows - 1, col], all: [rows - 1, cols - 1] }[kind]);
  };

  // Drawn over with the mouse or a pen: to the cell under it, and past an edge of the box onwards, the faster
  // the further out. (A finger scrolls, and chooses by a tap.)
  let drawing = null;
  let frame = 0;
  const follow = () => {
    frame = 0;
    if (!drawing) return;
    const { left, top } = box.getBoundingClientRect();
    const head = table.tHead.offsetHeight;
    const names = table.tHead.rows[0].cells[0].offsetWidth;
    const past = (v, low, high) => (v < low ? v - low : v > high ? v - high : 0);
    const [low, high] = [top + head, top + box.clientHeight];
    const down = drawing.kind === 'column' ? 0 : past(drawing.y, low, high);
    const over = drawing.kind === 'row' ? 0 : past(drawing.x, left + names, left + box.clientWidth);
    if (down) turn(Math.sign(down) * Math.ceil(Math.abs(down) / head));
    if (over) box.scrollLeft += over / 2;
    const inside = (v, from, end) => Math.max(from + 2, Math.min(end - 2, v));
    const under = placeOf(document.elementFromPoint(inside(drawing.x, left + names, left + box.clientWidth), inside(drawing.y, low, high)));
    if (under && under.row >= 0) press({ kind: drawing.kind, row: under.row, col: under.col }, true);
    if (down || over) frame = requestAnimationFrame(follow);
  };
  let byPointer = false;
  table.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch' || event.button !== 0) return;
    const place = placeOf(event.target);
    if (!place) return;
    byPointer = true;
    press(place, event.shiftKey);
    if (place.kind === 'all') return;
    drawing = { kind: place.kind, x: event.clientX, y: event.clientY };
    table.setPointerCapture(event.pointerId);
  });
  const moved = (event) => {
    if (!drawing || (drawing.x === event.clientX && drawing.y === event.clientY)) return;
    Object.assign(drawing, { x: event.clientX, y: event.clientY });
    if (!frame) frame = requestAnimationFrame(follow);
  };
  const done = () => {
    drawing = null;
    // (after the click that a press ends with)
    setTimeout(() => { byPointer = false; }, 0);
  };
  table.addEventListener('pointermove', moved);
  table.addEventListener('pointerup', (event) => {
    moved(event);
    // (to where it is let go: the last of the way may wait for its frame still)
    if (frame) { cancelAnimationFrame(frame); follow(); }
    done();
  });
  table.addEventListener('pointercancel', done);
  table.addEventListener('click', (event) => {
    if (byPointer) return;
    const place = placeOf(event.target);
    if (place) press(place, event.shiftKey);
  });

  table.addEventListener('keydown', (event) => {
    if (event.altKey || event.defaultPrevented) return;
    const [rows, cols] = size();
    const { key, shiftKey } = event;
    const far = event.ctrlKey || event.metaKey;
    const { first, rows: room, col } = view();
    if (far && key.toLowerCase() === 'c') {
      // (words marked elsewhere on the page are what is copied where there are any)
      if (!at || String(window.getSelection())) return;
      event.preventDefault();
      copy();
      return;
    }
    if (far && key.toLowerCase() === 'a') {
      event.preventDefault();
      take([0, 0], [rows - 1, cols - 1]);
      return;
    }
    if (key === 'Escape') {
      if (!several()) return;
      event.preventDefault();
      take(at);
      return;
    }
    if (key === ' ') {
      event.preventDefault();
      if (at && shiftKey) press({ kind: 'row', row: at[0], col: 0 }, false);
      else if (at && event.ctrlKey) press({ kind: 'column', row: 0, col: at[1] }, false);
      return;
    }
    const [i, j] = (shiftKey ? to : at) || [first, col];
    const next = {
      ArrowUp: [far ? 0 : i - 1, j], ArrowDown: [far ? rows - 1 : i + 1, j], ArrowLeft: [i, far ? 0 : j - 1], ArrowRight: [i, far ? cols - 1 : j + 1],
      PageUp: [i - room, j], PageDown: [i + room, j], Home: [far ? 0 : i, 0], End: [far ? rows - 1 : i, cols - 1],
    }[key];
    if (!next) return;
    event.preventDefault();
    // (the first key finds the first cell in view, where none was chosen)
    const cell = at ? [Math.max(0, Math.min(rows - 1, next[0])), Math.max(0, Math.min(cols - 1, next[1]))] : [i, j];
    if (shiftKey && at) take(at, cell);
    else take(cell);
    show(cell[0], cell[1]);
  });

  return { at: () => at, block, several, take };
}

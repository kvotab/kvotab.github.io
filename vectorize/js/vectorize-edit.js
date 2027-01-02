/*
  vectorize-edit.js -- editing the vector, for vectorize.html: the tools over
  it, what has been done with them, and Undo.

  All that is done to a picture's drawing is one object, which is never
  changed: each change makes a new one, and the old goes on the list that Undo
  steps back through.

    ops      what was done with the tools, in order, each with its number, id,
             higher than all before it:
               { erase: { r, pts } }        a stroke, r wide to each side,
               { draw: { r, pts, paint } }    through x, y, x, y, ...
               { remove: [x, y], of }       the part that holds the point; of
                                              is 'lines' or 'colours', where a
                                              picture in colour has both there
    paints   the colours shown as another, or left out (vectorize-palette.js)
    frame    the part of the picture that is traced (vectorize-frame.js), null
             for the whole

  Points are in the whole picture's pixels, so an edit stays where it was made
  however the picture is cropped afterwards. The worker makes the edits again
  on every trace, so they hold as the settings change. What the drawing on
  show does not have yet is shown at once in its place: strokes over it, a
  part taken out gone, or, in colour, where the colours round it have to close
  over it first, red until they have.
*/
'use strict';

const KVOT_VZ_EDIT = (() => {
  const NONE = Object.freeze({ ops: Object.freeze([]), paints: Object.freeze([]), frame: null });
  const BRUSH = { min: 6, max: 120 };       // the eraser's width on the screen, px
  const PEN = { min: 0.5, max: 200 };       // the pen's in the picture, px
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const UNDO_KEY = MAC ? '⌘Z' : 'Ctrl+Z', REDO_KEY = MAC ? '⇧⌘Z' : 'Ctrl+Y';
  const TOUCH = matchMedia('(pointer: coarse)').matches;
  const HINTS = TOUCH ? {
    remove: 'Tap a part to take it out, or drag a box round several.',
    erase: 'Paint over what should go.',
    draw: 'Draw what is missing.',
  } : {
    remove: 'Click a part to take it out, or drag a box round several.',
    erase: 'Paint over what should go; [ and ] size the brush.',
    draw: 'Draw what is missing; with Shift a straight line, [ and ] for its width.',
  };
  const MOVE_HINT = TOUCH ? 'Two fingers move the picture.' : 'The space bar moves the picture.';
  const r2 = (v) => Math.round(v * 100) / 100;

  /*
    core is vectorize.js: el, its elements; settings; src, the picture;
    result, the drawing on show; view, the zoom; and what it does when an edit
    is made.
  */
  function setup(core) {
    const { el, settings } = core, frames = KVOT_VZ_FRAME;
    let edits = NONE, past = [], future = [], version = 0, lastId = 0;
    let tool = 'move';
    let gesture = null;        // a click, a box or a stroke under way
    let panKey = false;        // the space bar held: a drag moves the picture, whatever the tool
    let there = null;          // the ops in the pixels of what is traced, and the ops and frame they are of
    let paths = new Map(), hitCtx = null, lastHover = null, hoverFrame = 0, boxFrame = 0;

    // ── What has been done ──────────────────────────────────────────────────

    /* The ops in the pixels of what is traced. */
    function mapped() {
      const { ops, frame } = edits;
      if (!frame) return ops;
      if (!there || there.ops !== ops || there.frame !== frame) {
        const m = frames.inverse(frames.mapOf(frame, core.src.w, core.src.h));
        there = { ops, frame, out: ops.map(op => frames.mapEdit(op, m)) };
      }
      return there.out;
    }

    function become(next) {
      const cut = next.frame !== edits.frame;
      edits = next;
      version++;
      show();
      if (cut) core.frameChanged();
      pending();
      core.editsChanged();
    }

    /* One change, which Undo takes back in one step: part is what is new. */
    function change(part) {
      past.push(edits);
      if (past.length > 500) past.shift();
      future = [];
      become(Object.freeze(Object.assign({}, edits, part)));
    }

    /* Edits made on the drawing, in the pixels of what is traced. */
    function add(list) {
      hint('');
      let ops = list.map(op => Object.assign({ id: ++lastId }, op));
      if (edits.frame) {
        const m = frames.mapOf(edits.frame, core.src.w, core.src.h);
        ops = ops.map(op => frames.mapEdit(op, m));
      }
      change({ ops: edits.ops.concat(ops) });
    }

    function undo() {
      if (!core.src || !past.length) return;
      cancel();
      future.push(edits);
      become(past.pop());
    }

    function redo() {
      if (!core.src || !future.length) return;
      cancel();
      past.push(edits);
      become(future.pop());
    }

    /* For a new picture: no edits, or those it was left with. */
    function reset(from) {
      cancel();
      past = []; future = [];
      edits = from ? Object.freeze({ ops: from.ops || [], paints: from.paints || [], frame: from.frame || null }) : NONE;
      lastId = edits.ops.reduce((a, op) => Math.max(a, op.id), 0);
      version++;
      there = null;
      show();
    }

    const count = (n, one, many) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

    /* What has been done, in words: '3 parts removed, 1 stroke erased'. The
       colours changed are there to see only where colours are traced. */
    function said(e = edits, ink = settings.ink) {
      const of = (what) => e.ops.filter(op => op[what]).length, out = [];
      if (of('remove')) out.push(`${count(of('remove'), 'part', 'parts')} removed`);
      if (of('erase')) out.push(`${count(of('erase'), 'stroke', 'strokes')} erased`);
      if (of('draw')) out.push(`${count(of('draw'), 'stroke', 'strokes')} drawn`);
      if (e.paints.length && ink === 'colour') out.push(`${count(e.paints.length, 'colour', 'colours')} changed`);
      return out.join(', ');
    }

    function show() {
      const text = said(), had = document.activeElement;
      el.undo.disabled = !past.length;
      el.redo.disabled = !future.length;
      el.edits.hidden = !text;
      el.editsText.textContent = text && text + '.';
      core.passOn(had, el.undo, el.redo, el.toolBtns[0]);
    }

    el.undo.title = `Undo (${UNDO_KEY})`;
    el.redo.title = `Redo (${REDO_KEY})`;
    el.undo.addEventListener('click', undo);
    el.redo.addEventListener('click', redo);
    el.restore.addEventListener('click', () => change(settings.ink === 'colour' ? { ops: NONE.ops, paints: NONE.paints } : { ops: NONE.ops }));

    // ── What the drawing does not have yet ──────────────────────────────────

    const inColour = () => !!(core.result && core.result.layers);

    function strokeD(pts) {
      const d = ['M', pts[0], pts[1]];
      if (pts.length === 2) d.push('l', 0.01, 0);  // a dab: round ends make it a dot
      for (let i = 2; i < pts.length; i += 2) d.push('L', pts[i], pts[i + 1]);
      return d.join(' ');
    }

    /*
      An edit's stroke over the drawing, and what it hides. The drawing is in
      two parts, the colours (lower) and over them the black lines, or all the
      ink where only ink is traced (upper), each with its strokes on it and a
      mask over both: black hides, white shows again what is drawn later.
      Erased in colour, the paper's colour is what is left, or nothing where
      there is no paper.
    */
    function lay(op) {
      const s = op.erase || op.draw, out = [];
      const put = (g, colour) => {
        const p = document.createElementNS(SVG_NS, 'path');
        p.setAttribute('d', strokeD(s.pts));
        p.setAttribute('stroke-width', 2 * s.r);
        p.setAttribute('stroke', colour);
        g.appendChild(p);
        out.push(p);
      };
      if (op.erase) {
        put(el.hideUpper, '#000');
        const paper = inColour() && core.palette.paper();
        if (paper) put(el.liveLower, paper); else if (inColour()) put(el.hideLower, '#000');
      } else if (inColour() && !core.palette.inLines(op.draw.paint)) {
        put(el.liveLower, core.palette.colourOf(op.draw.paint));
        put(el.hideLower, '#fff');
      } else {
        put(el.liveUpper, inColour() ? core.palette.colourOf('lines') : settings.color);
        put(el.hideUpper, '#fff');
      }
      return out;
    }

    function masks() {
      for (const [part, hide, name] of [[el.upper, el.hideUpper, 'vz-mask-upper'], [el.lower, el.hideLower, 'vz-mask-lower']]) {
        if (hide.querySelector('[stroke="#000"]')) part.setAttribute('mask', `url(#${name})`); else part.removeAttribute('mask');
      }
    }

    /* All that is not in the drawing yet: strokes, and parts to go. */
    function pending() {
      for (const g of [el.liveLower, el.liveUpper, el.hideLower, el.hideUpper]) g.textContent = '';
      const r = core.result, todo = r ? mapped().filter(op => op.id > r.ops) : [];
      const parts = [];
      for (const op of todo) {
        if (op.remove) { const k = pieceOf(op); if (k >= 0) parts.push(k); } else lay(op);
      }
      if (gesture && gesture.op) gesture.els = lay(gesture.op);
      masks();
      if (parts.length && !inColour()) { takeOut(new Set(parts)); parts.length = 0; }
      el.going.setAttribute('d', piecesD(parts));
    }

    // ── The drawing's pieces ────────────────────────────────────────────────

    const piecesD = (list) => { const r = core.result; return r ? list.map(k => r.d.slice(r.cuts[k], r.cuts[k + 1])).join('') : ''; };

    /* Piece k as a path the canvas can test points against. */
    function pathOf(k) {
      let p = paths.get(k);
      if (!p) { p = new Path2D(piecesD([k])); paths.set(k, p); }
      return p;
    }

    /* Of the pieces from from to to, the one at (x, y): the smallest whose
       fill holds the point, or else whose outline passes within slop of it;
       -1 for none. */
    function find(from, to, x, y, slop) {
      const B = core.result.boxes, near = [];
      for (let k = from; k < to; k++) {
        if (x >= B[4 * k] - slop && x <= B[4 * k + 2] + slop && y >= B[4 * k + 1] - slop && y <= B[4 * k + 3] + slop) near.push(k);
      }
      if (!near.length) return -1;
      const area = (k) => (B[4 * k + 2] - B[4 * k]) * (B[4 * k + 3] - B[4 * k + 1]);
      near.sort((a, b) => area(a) - area(b));
      const g = hitCtx || (hitCtx = document.createElement('canvas').getContext('2d'));
      for (const k of near) if (g.isPointInPath(pathOf(k), x, y)) return k;
      if (slop > 0) {
        g.lineWidth = 2 * slop;
        for (const k of near) if (g.isPointInStroke(pathOf(k), x, y)) return k;
      }
      return -1;
    }

    /* The piece at (x, y), of those of the kind asked for. In colour the one
       on top, where a black line is taken from a little beside it too. */
    function pieceAt(x, y, slop, of) {
      const r = core.result;
      if (!r || !r.n) return -1;
      if (!r.layers) return find(0, r.n, x, y, slop);
      const layers = r.layers.filter(l => !of || (l.of === 'lines') === (of === 'lines')).reverse();
      for (const l of layers) { const k = find(l.from, l.to, x, y, l.of === 'lines' ? slop / 2 : 0); if (k >= 0) return k; }
      if (slop > 0) for (const l of layers) { const k = find(l.from, l.to, x, y, slop); if (k >= 0) return k; }
      return -1;
    }

    const pieceOf = (op) => pieceAt(op.remove[0], op.remove[1], 0, op.of);
    const layerOf = (k) => core.result.layers && core.result.layers.find(l => k >= l.from && k < l.to);

    /* The pieces wholly inside the box [x0, y0, x1, y1]. */
    function piecesIn(b) {
      const out = [], r = core.result;
      if (!r) return out;
      const B = r.boxes;
      for (let k = 0; k < r.n; k++) {
        if (B[4 * k] >= b[0] && B[4 * k + 1] >= b[1] && B[4 * k + 2] <= b[2] && B[4 * k + 3] <= b[3]) out.push(k);
      }
      return out;
    }

    function removePieces(list) {
      const r = core.result;
      if (!r || !list.length) return;
      add(list.map(k => {
        const op = { remove: [r2(r.seeds[2 * k]), r2(r.seeds[2 * k + 1])] };
        if (r.layers) op.of = layerOf(k).of === 'lines' ? 'lines' : 'colours';
        return op;
      }));
    }

    /* The drawing at once without the pieces in drop; the next trace agrees. */
    function takeOut(drop) {
      const r = core.result, keep = [];
      for (let k = 0; k < r.n; k++) if (!drop.has(k)) keep.push(k);
      const n = keep.length, parts = [];
      const cuts = new Int32Array(n + 1), boxes = new Float32Array(4 * n), seeds = new Float32Array(2 * n);
      let len = 0;
      keep.forEach((k, j) => {
        const s = r.d.slice(r.cuts[k], r.cuts[k + 1]);
        cuts[j] = len;
        len += s.length;
        parts.push(s);
        boxes.set(r.boxes.subarray(4 * k, 4 * k + 4), 4 * j);
        seeds.set(r.seeds.subarray(2 * k, 2 * k + 2), 2 * j);
      });
      cuts[n] = len;
      paths = new Map();
      core.show(Object.assign({}, r, { d: parts.join(''), n, cuts, boxes, seeds }));
    }

    // ── The tools ───────────────────────────────────────────────────────────

    /* What to do with a tool, until it has been used. */
    let hinted = '';
    function hint(text) {
      if (text || (hinted && el.status.textContent === hinted)) core.setStatus(text);
      hinted = text;
    }

    function setTool(t) {
      cancel();
      tool = t;
      for (const b of el.toolBtns) b.setAttribute('aria-pressed', String(b.dataset.tool === t));
      if (t === 'move') el.paneVec.removeAttribute('data-edit'); else el.paneVec.dataset.edit = t;
      showSizes();
      el.brush.setAttribute('display', 'none');
      red(null);
      hint(HINTS[t] ? `${HINTS[t]} ${MOVE_HINT}` : '');
      if (lastHover) hover(lastHover);
    }
    for (const b of el.toolBtns) b.addEventListener('click', () => setTool(b.dataset.tool));

    /* How wide the pen is, in the picture's pixels: as chosen for this
       picture, or until then as the drawing's own lines are. */
    function penWidth() {
      const { src, result } = core;
      if (!src) return 2;
      if (src.pen) return src.pen;
      return Math.min(40, Math.max(1, (result && result.stroke) || Math.max(src.w, src.h) / 250));
    }

    // The slider runs from the finest pen to one a tenth of the picture wide,
    // as many steps from 1 px to 2 as from 10 to 20.
    const penMost = () => (core.src ? Math.min(PEN.max, Math.max(20, Math.max(core.src.w, core.src.h) / 10)) : 20);
    const toSlider = (w) => Math.round(100 * Math.log(w / PEN.min) / Math.log(penMost() / PEN.min));
    const fromSlider = (v) => PEN.min * Math.pow(penMost() / PEN.min, v / 100);

    /* What goes with the tool chosen: how wide it is, and the pen's colour. */
    function showSizes() {
      el.brushSize.hidden = tool !== 'erase';
      el.penSize.hidden = tool !== 'draw';
      el.penColour.hidden = tool !== 'draw' || !inColour();
      if (tool === 'erase') el.brushInput.value = settings.brush;
      if (tool === 'draw') {
        const w = penWidth();
        el.penInput.value = toSlider(w);
        el.penOut.textContent = `${w < 10 ? w.toFixed(1) : Math.round(w)} px`;
        core.palette.showPen();
      }
      brushAt(null);
    }

    const radius = () => (tool === 'draw' ? penWidth() / 2 : settings.brush / 2 / core.view.z);

    function setBrush(v) {
      settings.brush = Math.round(Math.min(BRUSH.max, Math.max(BRUSH.min, v)));
      core.saveSettings();
      showSizes();
    }

    function setPen(w) {
      if (!core.src) return;
      core.src.pen = Math.min(penMost(), Math.max(PEN.min, w));
      showSizes();
      core.keep();
    }

    el.brushInput.addEventListener('input', () => setBrush(+el.brushInput.value));
    el.penInput.addEventListener('input', () => setPen(fromSlider(+el.penInput.value)));

    /* One step wider or narrower. */
    function resize(up) {
      if (tool === 'erase') setBrush(settings.brush * (up ? 1.25 : 0.8));
      else if (tool === 'draw') setPen(penWidth() * (up ? 1.25 : 0.8));
    }

    // ── The pointer over the vector ─────────────────────────────────────────

    /* The pieces about to go, in red; a wide one of a picture in colour, the
       sky say, more lightly. */
    function red(list) {
      el.hl.setAttribute('d', list && list.length ? piecesD(list) : '');
      if (!list || !list.length) return;
      const B = core.result.boxes, { w, h } = core.src;
      const wide = inColour() && list.some(k => layerOf(k).of !== 'lines' && (B[4 * k + 2] - B[4 * k]) * (B[4 * k + 3] - B[4 * k + 1]) > 0.2 * w * h);
      el.hl.classList.toggle('vz-hl-wide', wide);
    }

    function brushAt(p) {
      if (p) { el.brush.setAttribute('cx', p.x); el.brush.setAttribute('cy', p.y); el.brush.setAttribute('display', 'inline'); }
      el.brush.setAttribute('r', radius());
    }

    /* No button down: the brush follows the pointer, or the part under it is
       shown in red. */
    function hover(e) {
      if (e.target && e.target.closest && e.target.closest('.vz-over')) { leave(); return; }
      lastHover = { clientX: e.clientX, clientY: e.clientY };
      if (!core.src || panKey || gesture) return;
      if (tool === 'erase' || tool === 'draw') { brushAt(core.toPicture(e)); return; }
      if (tool !== 'remove' || hoverFrame) return;
      hoverFrame = requestAnimationFrame(() => {
        hoverFrame = 0;
        if (!lastHover || tool !== 'remove' || gesture || panKey) return;
        const p = core.toPicture(lastHover), k = pieceAt(p.x, p.y, 5 / core.view.z);
        red(k >= 0 ? [k] : null);
      });
    }

    function leave() {
      lastHover = null;
      if (gesture) return;
      red(null);
      el.brush.setAttribute('display', 'none');
    }

    function start(e) {
      const p = core.toPicture(e);
      gesture = { pointerId: e.pointerId, tool, x0: e.clientX, y0: e.clientY, p0: p, last: { x: e.clientX, y: e.clientY }, moved: false };
      if (tool !== 'erase' && tool !== 'draw') return;
      const s = { r: radius(), pts: [r2(p.x), r2(p.y)] };
      gesture.op = tool === 'erase' ? { erase: s } : { draw: inColour() ? Object.assign(s, { paint: core.palette.pen() }) : s };
      gesture.els = lay(gesture.op);
      gesture.pts = s.pts;
      masks();
      brushAt(p);
    }

    function move(e) {
      const g = gesture, p = core.toPicture(e);
      g.last = { x: e.clientX, y: e.clientY };
      if (g.op) {
        brushAt(p);
        const pts = g.pts;
        if (e.shiftKey) {
          // A straight line from where Shift was pressed.
          if (!g.fixed) g.fixed = pts.length;
          pts.length = g.fixed;
          pts.push(r2(p.x), r2(p.y));
        } else {
          g.fixed = 0;
          if (Math.hypot(p.x - pts[pts.length - 2], p.y - pts[pts.length - 1]) * core.view.z < 2) return;
          pts.push(r2(p.x), r2(p.y));
        }
        const d = strokeD(pts);
        for (const s of g.els) s.setAttribute('d', d);
        return;
      }
      // Remove: past a few pixels a click becomes a box.
      if (!g.moved && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 5) return;
      g.moved = true;
      g.box = [Math.min(g.p0.x, p.x), Math.min(g.p0.y, p.y), Math.max(g.p0.x, p.x), Math.max(g.p0.y, p.y)];
      if (boxFrame) return;
      boxFrame = requestAnimationFrame(() => {
        boxFrame = 0;
        if (gesture !== g) return;
        const b = g.box;
        el.boxsel.setAttribute('x', b[0]); el.boxsel.setAttribute('y', b[1]);
        el.boxsel.setAttribute('width', b[2] - b[0]); el.boxsel.setAttribute('height', b[3] - b[1]);
        el.boxsel.setAttribute('display', 'inline');
        red(piecesIn(b));
      });
    }

    function end(e) {
      const g = gesture;
      gesture = null;
      if (g.op) {
        const s = g.op.erase || g.op.draw;
        s.r = Math.round(s.r * 1000) / 1000;
        add([g.op]);
        if (e.pointerType !== 'mouse') el.brush.setAttribute('display', 'none');
        return;
      }
      el.boxsel.setAttribute('display', 'none');
      let hit = [];
      if (g.moved) hit = g.box ? piecesIn(g.box) : [];
      else {
        const p = core.toPicture(e), k = pieceAt(p.x, p.y, (e.pointerType === 'mouse' ? 5 : 12) / core.view.z);
        if (k >= 0) hit = [k];
      }
      red(null);
      removePieces(hit);
      if (e.pointerType === 'mouse') hover(e);
    }

    /* A gesture let go of: nothing is done. */
    function cancel() {
      const g = gesture;
      gesture = null;
      if (!g) return;
      if (g.op) pending();
      el.boxsel.setAttribute('display', 'none');
      red(null);
    }

    /* The space bar, held or let go. */
    function pan(on) {
      if (panKey === on) return;
      panKey = on;
      el.paneVec.classList.toggle('vz-panning', on);
      if (on) { el.brush.setAttribute('display', 'none'); red(null); }
    }

    return {
      NONE, mapped, change, undo, redo, reset, said, show, setTool, showSizes, resize, pieceAt, layerOf,
      start, move, end, cancel, hover, leave, pan,
      get now() { return edits; },
      get version() { return version; },
      get tool() { return tool; },
      get gesture() { return gesture; },
      /* The picture is shown larger or smaller: so is the brush. */
      zoomed() { brushAt(null); },
      get panning() { return panKey; },
      /* A new drawing is on show: what it lacks is laid on it. */
      drawn() {
        paths = new Map();
        pending();
        showSizes();
        if (!gesture && lastHover) hover(lastHover);
      },
    };
  }

  return { setup, NONE, UNDO_KEY, REDO_KEY, TOUCH, MAC };
})();

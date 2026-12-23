/*
  vectorize-crop.js -- the Crop and turn dialog of vectorize.html, and the
  picture cut out as it says. What a frame is, and the geometry, are
  vectorize-frame.js.

  The dialog shows the whole picture, turned as the result is to be, and on it
  the frame: with Crop a box, whose corners and sides are dragged and which is
  moved by dragging inside it; with Straighten four corners that each go by
  themselves, to be put on the corners of a sheet of paper. Nothing is changed
  until Use it, and then as one edit, which Undo takes back.
*/
'use strict';

const KVOT_VZ_CROP = (() => {
  const F = KVOT_VZ_FRAME;
  const MOST = 16e6;          // pixels, of a part cut out
  const WARPED = 8e6;         // and of one straightened, where each is worked out here
  const LEAST = 8;            // px of the picture, the shortest side
  const PAD = 22;             // px round the picture on the stage, for the handles
  const LENS = 128, ZOOM = 3; // the magnifier, px across, and how much it magnifies

  /* The picture that is traced: the part of full, a canvas, that frame q says. */
  function cut(full, q) {
    if (!q) return full;
    const W = full.width, H = full.height, box = F.isBox(q), { w, h } = F.sizeOf(q, W, H, box ? MOST : WARPED);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (box) {
      const m = F.inverse(F.mapOf(q, w, h));
      g.setTransform(m[0], m[3], m[1], m[4], m[2], m[5]);
      g.drawImage(full, 0, 0);
      g.setTransform(1, 0, 0, 1, 0, 0);
    } else {
      g.putImageData(new ImageData(F.warp(full.getContext('2d').getImageData(0, 0, W, H).data, W, H, q, w, h), w, h), 0, 0);
    }
    return c;
  }

  /* The sheet of paper in the picture: frame, where it is, and view(), a small
     copy of it by itself and put straight. Null where there is none. */
  function sheet(full) {
    const k = Math.min(1, 800 / Math.max(full.width, full.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(full.width * k)); c.height = Math.max(1, Math.round(full.height * k));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(full, 0, 0, c.width, c.height);
    const { data, width: w, height: h } = g.getImageData(0, 0, c.width, c.height), q = F.sheetIn(data, w, h);
    return q && {
      frame: q.map((v, i) => v * (i % 2 ? full.height / h : full.width / w)),
      view() { const s = F.sizeOf(q, w, h); return { width: s.w, height: s.h, rgba: F.warp(data, w, h, q, s.w, s.h) }; },
    };
  }

  const NAMES = ['Top left corner', 'Top right corner', 'Bottom right corner', 'Bottom left corner'];
  const HINTS = {
    box: 'Drag the corners or the sides; drag inside to move it.',
    free: 'Put the four corners on those of the sheet of paper. What is between them becomes a rectangle.',
  };

  function setup(core) {
    const { el } = core;
    let q = null;             // the frame, in the picture's pixels
    let free = false;         // Straighten
    let W = 0, H = 0, full = null;
    let at = null;            // the picture on the stage: { x, y, k, w, h, to (stage to picture), from (back) }
    let drag = null, frame = 0;
    const handles = [], sides = [];

    // ── The stage ───────────────────────────────────────────────────────────

    /* Where the picture goes, turned as the result is, and the map between
       the stage and its pixels. */
    function layOut() {
      const r = el.crStage.getBoundingClientRect(), lie = F.lieOf(q), side = lie.turn % 2;
      const pw = side ? H : W, ph = side ? W : H;
      const k = Math.min((r.width - 2 * PAD) / pw, (r.height - 2 * PAD) / ph), w = pw * k, h = ph * k;
      const to = F.mapOf(F.place([0, 0, W, H], lie), w, h);
      at = { x: (r.width - w) / 2, y: (r.height - h) / 2, k, w, h, to, from: F.inverse(to), sw: r.width, sh: r.height };
    }

    const onStage = (x, y) => { const p = F.go(at.from, x, y); return [p[0] + at.x, p[1] + at.y]; };
    const inPicture = (x, y) => F.go(at.to, x - at.x, y - at.y);

    /* The canvas's map set so that the picture, drawn at (0, 0), lies where
       it is on the stage; by is how much larger, about the point (cx, cy). */
    function lay(g, dpr, by, cx, cy, ox, oy) {
      const m = at.from, s = dpr * by;
      g.setTransform(m[0] * s, m[3] * s, m[1] * s, m[4] * s, ((m[2] + at.x) - cx) * s + ox * dpr, ((m[5] + at.y) - cy) * s + oy * dpr);
    }

    function drawPicture() {
      const dpr = window.devicePixelRatio || 1, c = el.crCanvas;
      c.width = Math.max(1, Math.round(at.sw * dpr)); c.height = Math.max(1, Math.round(at.sh * dpr));
      const g = c.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = '#fff'; g.fillRect(at.x, at.y, at.w, at.h);
      lay(g, dpr, 1, 0, 0, 0, 0);
      g.imageSmoothingQuality = 'high';
      g.drawImage(full, 0, 0);
      el.crSvg.setAttribute('viewBox', `0 0 ${at.sw} ${at.sh}`);
    }

    const corners = () => [0, 1, 2, 3].map(i => onStage(q[2 * i], q[2 * i + 1]));

    function drawFrame() {
      const p = corners(), d = `M${p.map(c => `${c[0].toFixed(1)} ${c[1].toFixed(1)}`).join('L')}Z`;
      el.crShade.setAttribute('d', `M${at.x} ${at.y}h${at.w}v${at.h}h${-at.w}Z${d}`);
      el.crEdge.setAttribute('d', d);
      el.crInside.setAttribute('d', d);
      el.crInside.style.display = free ? 'none' : '';
      p.forEach((c, i) => {
        handles[i].setAttribute('transform', `translate(${c[0]} ${c[1]})`);
        const n = p[(i + 1) % 4], s = sides[i];
        s.setAttribute('x1', c[0]); s.setAttribute('y1', c[1]); s.setAttribute('x2', n[0]); s.setAttribute('y2', n[1]);
        s.style.display = free ? 'none' : '';
      });
      const s = F.sizeOf(q, W, H, F.isBox(q) ? MOST : WARPED), by = core.src.natW / W;
      el.crSize.textContent = `${Math.round(s.w * by).toLocaleString('en')} × ${Math.round(s.h * by).toLocaleString('en')} px`;
    }

    function show() {
      layOut();
      drawPicture();
      drawFrame();
      el.crBox.setAttribute('aria-pressed', String(!free));
      el.crFree.setAttribute('aria-pressed', String(free));
      el.crHint.textContent = free ? HINTS.free : HINTS.box;
      el.crSheet.hidden = !free;
    }

    /* What is under the corner being moved, magnified: a finger covers it. */
    function lens(i) {
      const c = el.crLens;
      if (i < 0) { c.hidden = true; return; }
      const dpr = window.devicePixelRatio || 1, p = corners();
      c.hidden = false;
      c.width = c.height = Math.round(LENS * dpr);
      const g = c.getContext('2d'), [x, y] = p[i];
      g.fillStyle = '#8a9099'; g.fillRect(0, 0, c.width, c.height);
      lay(g, dpr, ZOOM, x, y, LENS / 2, LENS / 2);
      g.imageSmoothingEnabled = at.k * ZOOM < 3;
      g.drawImage(full, 0, 0);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.strokeStyle = '#1a6fd9'; g.lineWidth = 1.5;
      g.beginPath();
      for (const j of [(i + 3) % 4, (i + 1) % 4]) { g.moveTo(LENS / 2, LENS / 2); g.lineTo(LENS / 2 + ZOOM * (p[j][0] - x), LENS / 2 + ZOOM * (p[j][1] - y)); }
      g.stroke();
      // In the upper corner away from the finger.
      const left = x > at.sw / 2;
      c.style.left = left ? '8px' : ''; c.style.right = left ? '' : '8px';
    }

    // ── Changing it ─────────────────────────────────────────────────────────

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

    /* The box, as it lies on the stage, from (x0, y0) to (x1, y1), at whole
       pixels of the picture. */
    function setBox(x0, y0, x1, y1) {
      q = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].flatMap(p => inPicture(p[0], p[1])).map(Math.round);
      q = q.map((v, i) => clamp(v, 0, i % 2 ? H : W));
    }

    /* Corner i to (x, y) of the stage, or as near to it as the picture goes. */
    function moveCorner(i, x, y) {
      if (free) {
        const p = inPicture(x, y), to = q.slice();
        to[2 * i] = clamp(p[0], 0, W); to[2 * i + 1] = clamp(p[1], 0, H);
        if (F.isGood(to, LEAST)) q = to;
        return;
      }
      const o = corners()[(i + 2) % 4], least = LEAST * at.k, left = i === 0 || i === 3, top = i < 2;
      x = left ? Math.min(x, o[0] - least) : Math.max(x, o[0] + least);
      y = top ? Math.min(y, o[1] - least) : Math.max(y, o[1] + least);
      setBox(Math.min(x, o[0]), Math.min(y, o[1]), Math.max(x, o[0]), Math.max(y, o[1]));
    }

    /* Side i, from corner i to the next, to (x, y). */
    function moveSide(i, x, y) {
      const p = corners();
      if (i % 2) moveCorner(i === 1 ? 1 : 3, x, i === 1 ? p[1][1] : p[3][1]);
      else moveCorner(i === 0 ? 0 : 2, i === 0 ? p[0][0] : p[2][0], y);
    }

    function redraw() {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; if (!el.cr.open) return; drawFrame(); lens(drag && drag.corner !== undefined ? drag.corner : -1); });
    }

    function begin(e, what) {
      if (drag || e.button > 0) return;
      e.preventDefault();
      const r = el.crStage.getBoundingClientRect(), p = corners();
      const c = p[what.corner !== undefined ? what.corner : what.side !== undefined ? what.side : 0];
      drag = Object.assign({ id: e.pointerId, dx: c[0] - (e.clientX - r.left), dy: c[1] - (e.clientY - r.top), x: e.clientX, y: e.clientY, p }, what);
      el.crSvg.setPointerCapture(e.pointerId);
      if (what.corner !== undefined) handles[what.corner].focus({ preventScroll: true });
      redraw();
    }

    el.crSvg.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const r = el.crStage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (drag.corner !== undefined) moveCorner(drag.corner, x + drag.dx, y + drag.dy);
      else if (drag.side !== undefined) moveSide(drag.side, x + drag.dx, y + drag.dy);
      else {
        const [a, , c] = drag.p, w = c[0] - a[0], h = c[1] - a[1];
        const x0 = clamp(a[0] + e.clientX - drag.x, at.x, at.x + at.w - w), y0 = clamp(a[1] + e.clientY - drag.y, at.y, at.y + at.h - h);
        setBox(x0, y0, x0 + w, y0 + h);
      }
      redraw();
    });
    const done = (e) => { if (drag && e.pointerId === drag.id) { drag = null; redraw(); } };
    el.crSvg.addEventListener('pointerup', done);
    el.crSvg.addEventListener('pointercancel', done);
    el.crInside.addEventListener('pointerdown', (e) => begin(e, { inside: true }));

    const NS = 'http://www.w3.org/2000/svg';
    const add = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); parent.appendChild(n); return n; };
    for (let i = 0; i < 4; i++) {
      const s = add('line', { class: `vz-cr-side vz-cr-side-${i % 2 ? 'x' : 'y'}` }, el.crHandles);
      s.addEventListener('pointerdown', (e) => begin(e, { side: i }));
      sides.push(s);
    }
    for (let i = 0; i < 4; i++) {
      const g = add('g', { class: `vz-cr-corner vz-cr-corner-${i % 2}`, tabindex: 0, role: 'button', 'aria-label': `${NAMES[i]}: the arrow keys move it` }, el.crHandles);
      add('circle', { class: 'vz-cr-touch', r: 22 }, g);
      add('circle', { class: 'vz-cr-dot', r: 7 }, g);
      g.addEventListener('pointerdown', (e) => begin(e, { corner: i }));
      g.addEventListener('keydown', (e) => {
        const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (!way || e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault();
        const step = at.k * (e.shiftKey ? 10 : 1), p = corners()[i];
        moveCorner(i, p[0] + way[0] * step, p[1] + way[1] * step);
        drawFrame();
        lens(i);
      });
      g.addEventListener('blur', () => { if (!drag) lens(-1); });
      handles.push(g);
    }

    // ── The buttons ─────────────────────────────────────────────────────────

    function say(text) { el.crHint.textContent = text; }

    el.crBox.addEventListener('click', () => { free = false; if (!F.isBox(q)) q = F.boxOf(q).map((v, i) => clamp(Math.round(v), 0, i % 2 ? H : W)); show(); });
    el.crFree.addEventListener('click', () => { free = true; show(); });
    el.crLeft.addEventListener('click', () => { q = F.turnLeft(q); show(); });
    el.crRight.addEventListener('click', () => { q = F.turnRight(q); show(); });
    el.crMirror.addEventListener('click', () => { q = F.mirror(q); show(); });
    el.crWhole.addEventListener('click', () => { q = F.place([0, 0, W, H], F.lieOf(q)); show(); });
    el.crSheet.addEventListener('click', () => {
      const found = sheet(full);
      if (!found) { say('No sheet of paper with four clear edges was found. Put the corners on it by hand.'); return; }
      const lie = F.lieOf(q);
      q = found.frame;
      for (let i = 0; i < lie.turn; i++) q = F.turnRight(q);
      if (lie.flip) q = F.mirror(q);
      show();
    });

    function open() {
      if (!core.src) return;
      full = core.src.full; W = full.width; H = full.height;
      q = (core.edit.now.frame || F.whole(W, H)).slice();
      free = !F.isBox(q);
      drag = null;
      el.cr.showModal();
      lens(-1);
      show();
    }

    function use() {
      const next = F.isWhole(q, W, H) ? null : Object.freeze(q), was = core.edit.now.frame;
      el.cr.close();
      if (next === was || (next && was && next.every((v, i) => Math.abs(v - was[i]) < 0.01))) return;
      core.edit.change({ frame: next });
    }

    el.cropOpen.addEventListener('click', open);
    el.crGo.addEventListener('click', use);
    el.crClose.addEventListener('click', () => el.cr.close());
    el.crCancel.addEventListener('click', () => el.cr.close());
    el.cr.addEventListener('close', () => { full = null; });
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (el.cr.open && full) { layOut(); drawPicture(); drawFrame(); } }).observe(el.crStage);

    return {
      open,
      /* The sheet of paper in what is traced, where one lies askew: one that
         lies straight is a panel, or a page of a scan. */
      askew() {
        const { canvas: c } = core.src, found = sheet(c), p = found && found.frame, by = 0.005 * Math.max(c.width, c.height);
        const off = p && [0, 2, 4, 6].some(i => Math.min(Math.abs(p[i] - p[(i + 2) % 8]), Math.abs(p[i + 1] - p[(i + 3) % 8])) > by);
        return off ? found : null;
      },
    };
  }

  return { setup, cut };
})();

/* ==========================================================================
   GITARR - THE DRAWING

   The headstock seen from the front with the head up, and, for any note at
   all, a ring of the twelve notes in its place. Everything is SVG made here;
   gitarr.js says what is lit, which key turns and which way.

     draw(svg, { lefty, head, notes })   the headstock: head '3+3', three keys
                                         a side - the low strings' on the left
                                         with the lowest nearest the nut, the
                                         high strings' on the right - or '6',
                                         all six in a row on the left, the
                                         lowest nearest the nut. A left-handed
                                         guitar is the mirror image. Returns
                                         one part per string: its elements.
     setTurn(part, front, turn)          the arrows of one key and its post
     drawRing(svg, names)                the ring: { notes, hand, letter, sign,
                                         octave }

   Which way a key turns is GT_PITCH.turn's business.
   ========================================================================== */

const GT_HEAD = (() => {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';

  /* The guitar is drawn 400 wide; the picture (gitarr.html's viewBox) runs
     from x -40 to 440 and y 26 to 588, with room at the sides for what each
     string last read. */
  const VIEW_W = 400;
  const SLOT_Y = 484;                                   // where the strings leave the nut
  const BOTTOM = 588;                                   // the drawing's lower edge
  const SLOTS = [152.5, 171.5, 190.5, 209.5, 228.5, 247.5];
  const KEY_RX = 21, KEY_RY = 27;
  const WIND_R = 6.4;                                   // the string wound round the post
  const STRING_W = [4.4, 3.8, 3.2, 2.7, 2.1, 1.8];
  const WOUND = [true, true, true, true, false, false];

  /* The two heads. `post` and `key` are for string i of a right-handed
     guitar; `edge` is where the head's edge crosses key i's shaft. */
  const HEADS = {
    '3+3': {
      outline: 'M142 486 C130 455 104 420 100 380 L93 72 Q92 50 114 47 Q200 34 286 47 Q308 50 307 72 L300 380 C296 420 270 455 258 486 Z',
      scale: 1,
      logo: { x: 200, y: 128, width: 86 },
      place(i) {
        const bass = i < 3, k = bass ? i : 5 - i, y = [384, 290, 196][k], x = [128, 126, 124][k];
        return bass ? { left: true, post: { x, y }, key: { x: 50, y }, edge: 106 }
          : { left: false, post: { x: VIEW_W - x, y }, key: { x: VIEW_W - 50, y }, edge: VIEW_W - 106 };
      },
    },
    '6': {
      outline: 'M142 486 C141 474 130 473 120 468 Q108 461 111 446 L205 98 C211 70 226 58 246 54 C276 48 298 62 296 94 C294 132 287 164 284 204 C279 274 268 380 262 440 Q259 468 258 486 Z',
      scale: 0.82,
      logo: { x: 252, y: 86, width: 56 },
      place(i) {
        const y = 446 - 66 * i, x = SLOTS[i] - WIND_R;
        return { left: true, post: { x, y }, key: { x: x - 76, y }, edge: x - 26 };
      },
    },
  };

  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k of Object.keys(attrs)) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  const num = x => String(Math.round(x * 100) / 100);
  const pt = (x, y) => `${num(x)} ${num(y)}`;

  /* Where a string coming from S touches a post (centre C, radius r) on the
     post's inner side - the side toward the middle of the headstock, which
     is where a string is wound on. */
  function tangent(S, C, r, left) {
    const dx = S.x - C.x, dy = S.y - C.y;
    const d = Math.hypot(dx, dy);
    const base = Math.atan2(dy, dx), off = Math.acos(Math.min(1, r / d));
    const a = { x: C.x + r * Math.cos(base + off), y: C.y + r * Math.sin(base + off) };
    const b = { x: C.x + r * Math.cos(base - off), y: C.y + r * Math.sin(base - off) };
    return (a.x > b.x) === left ? a : b;
  }

  /* Each string's slot in the nut, post and key, for this head and hand. */
  function geometry(head, lefty) {
    const shape = HEADS[head] || HEADS['3+3'];
    return SLOTS.map((x, i) => {
      const at = shape.place(i), flip = v => (lefty ? VIEW_W - v : v);
      const left = at.left !== !!lefty;
      const slot = flip(x), post = { x: flip(at.post.x), y: at.post.y }, key = { x: flip(at.key.x), y: at.key.y };
      return { i, left, slot, post, key, edge: flip(at.edge), scale: shape.scale, tan: tangent({ x: slot, y: SLOT_Y }, post, WIND_R, left) };
    });
  }

  /* The loop round a key. A key turns about its shaft, which lies across
     the picture, so a circle round the shaft is seen almost edge on: a tall,
     narrow ellipse. Angle 0 is the key's front (drawn on the inner side, over
     the key), 90° its top. `front` says which way the front moves. */
  const LOOP_RX = 19, LOOP_RY = 47;
  function loopPoint(sgn, deg) {
    const a = deg * Math.PI / 180;
    return [sgn * LOOP_RX * Math.cos(a), -LOOP_RY * Math.sin(a)];
  }
  function arcPath(points) {
    return points.map((p, k) => (k ? 'L' : 'M') + pt(p[0], p[1])).join(' ');
  }
  function headPath(tip, from, len, half) {
    const dx = tip[0] - from[0], dy = tip[1] - from[1];
    const n = Math.hypot(dx, dy) || 1;
    const ux = dx / n, uy = dy / n;
    const bx = tip[0] - ux * len, by = tip[1] - uy * len;
    return `M${pt(tip[0] + ux * 2, tip[1] + uy * 2)} L${pt(bx - uy * half, by + ux * half)} L${pt(bx + uy * half, by - ux * half)} Z`;
  }
  function keyLoop(sgn, front) {
    const [a0, a1] = front === 'up' ? [-66, 58] : [66, -58];
    const pts = [];
    for (let k = 0; k <= 24; k++) pts.push(loopPoint(sgn, a0 + (a1 - a0) * k / 24));
    const back = [];
    for (let k = 0; k <= 16; k++) back.push(loopPoint(sgn, 118 + 124 * k / 16));
    return { line: arcPath(pts), head: headPath(pts[pts.length - 1], pts[pts.length - 3], 17, 11), back: arcPath(back) };
  }

  /* The arrow round a post, which turns in the plane of the picture. SVG's
     y runs down, so increasing angles go clockwise on the screen. */
  const SPIN_R = 17.5;
  function postSpin(turn) {
    const s = turn === 'cw' ? 1 : -1;
    const pts = [];
    for (let k = 0; k <= 30; k++) {
      const a = (-40 + s * 250 * k / 30) * Math.PI / 180;
      pts.push([SPIN_R * Math.cos(a), SPIN_R * Math.sin(a)]);
    }
    return { line: arcPath(pts), head: headPath(pts[pts.length - 1], pts[pts.length - 3], 8, 5.5) };
  }

  /* ── What the picture is painted with ─────────────────────────────────── */

  function defs(svg, outline) {
    const d = el('defs', null, svg);
    const lin = (id, stops, attrs) => {
      const g = el('linearGradient', Object.assign({ id }, attrs || { x1: 0, y1: 0, x2: 0, y2: 1 }), d);
      for (const [o, c] of stops) el('stop', { offset: o, 'stop-color': c }, g);
      return g;
    };
    lin('gt-wood', [[0, '#2a160d'], [0.16, '#4b2a1a'], [0.5, '#5a3322'], [0.84, '#4b2a1a'], [1, '#2a160d']], { x1: 0, y1: 0, x2: 1, y2: 0 });
    lin('gt-board', [[0, '#24150e'], [0.5, '#3a2317'], [1, '#24150e']], { x1: 0, y1: 0, x2: 1, y2: 0 });
    lin('gt-bone', [[0, '#fbf6ea'], [1, '#d9cba9']]);
    lin('gt-chrome', [[0, '#fdfefe'], [0.32, '#dfe3e7'], [0.68, '#a8b0b8'], [1, '#e4e8eb']]);
    lin('gt-chrome-ok', [[0, '#f0fff4'], [0.32, '#b9efc9'], [0.68, '#5fc07f'], [1, '#c8f2d5']]);
    lin('gt-shaft', [[0, '#7c848c'], [0.45, '#f1f3f5'], [1, '#6d757d']]);
    lin('gt-fretwire', [[0, '#f4f6f7'], [1, '#9aa2a9']]);
    const rg = el('radialGradient', { id: 'gt-bush', cx: 0.4, cy: 0.35, r: 0.7 }, d);
    el('stop', { offset: 0, 'stop-color': '#ffffff' }, rg);
    el('stop', { offset: 0.55, 'stop-color': '#c3c9ce' }, rg);
    el('stop', { offset: 1, 'stop-color': '#7b838a' }, rg);
    const halo = el('filter', { id: 'gt-halo', x: '-60%', y: '-60%', width: '220%', height: '220%' }, d);
    el('feGaussianBlur', { stdDeviation: 7 }, halo);
    const sh = el('filter', { id: 'gt-shadow', x: '-15%', y: '-10%', width: '130%', height: '125%' }, d);
    el('feDropShadow', { dx: 0, dy: 4, stdDeviation: 6, 'flood-color': '#000', 'flood-opacity': 0.32 }, sh);
    // Cut into the face, lit from the upper left: inside the cut, the wall
    // under the upper edge lies in shadow and the wall over the lower edge
    // catches the light. The filter draws only those two rims, from the
    // shape's outline; the cut's floor is the shape's own fill, drawn apart.
    const cv = el('filter', { id: 'gt-carve', x: '-20%', y: '-20%', width: '140%', height: '140%' }, d);
    el('feOffset', { in: 'SourceAlpha', dx: 0.55, dy: 0.65, result: 'down' }, cv);
    el('feComposite', { in: 'SourceAlpha', in2: 'down', operator: 'out', result: 'upper' }, cv);
    el('feFlood', { 'flood-color': '#080302', 'flood-opacity': 0.7 }, cv);
    el('feComposite', { in2: 'upper', operator: 'in', result: 'shade' }, cv);
    el('feOffset', { in: 'SourceAlpha', dx: -0.45, dy: -0.55, result: 'up' }, cv);
    el('feComposite', { in: 'SourceAlpha', in2: 'up', operator: 'out', result: 'lower' }, cv);
    el('feFlood', { 'flood-color': '#f7d29e', 'flood-opacity': 0.36 }, cv);
    el('feComposite', { in2: 'lower', operator: 'in', result: 'lit' }, cv);
    const rims = el('feMerge', null, cv);
    el('feMergeNode', { in: 'shade' }, rims);
    el('feMergeNode', { in: 'lit' }, rims);
    const cp = el('clipPath', { id: 'gt-headclip' }, d);
    el('path', { d: outline }, cp);
    const kc = el('clipPath', { id: 'gt-keyclip' }, d);
    el('ellipse', { cx: 0, cy: 0, rx: KEY_RX - 1, ry: KEY_RY - 1 }, kc);
  }

  /* kvot ab's logo - the three-faced mark and the letters kv/ot, as the
     site's header draws it (KVOT_ICONS.LOGO_SVG) - cut small into the
     headstock as a maker's mark. Each face of the mark is a cut of its own.
     What the header draws in its light colour (class stTop: the mark's top
     face and the letters) is gilded, gold laid in the cut as headstock
     marks often are; the two other faces stay bare wood, a mid and a dark
     shade, as the header's red-brown and green would be in wood. (Without
     kvot-icons.js the site's header fails too; the headstock is then left
     plain.) */
  const GILDED = 'stTop';
  const WOOD_TONES = { stRight: 'rgba(12,5,2,0.17)', stLeft: 'rgba(12,5,2,0.33)' };
  const BARE_TONE = 'rgba(12,5,2,0.25)';
  const GOLD = [[0, '#f9e8b0'], [0.3, '#e2b555'], [0.55, '#b8862c'], [0.8, '#e9c56e'], [1, '#c9963a']];

  /* The logo's parts: each polygon (a face of the mark) a cut of its own,
     the paths (the letters) one cut together. */
  function logoSource() {
    try {
      if (typeof KVOT_ICONS === 'undefined' || !KVOT_ICONS.LOGO_SVG) return null;
      const doc = new DOMParser().parseFromString(KVOT_ICONS.LOGO_SVG, 'image/svg+xml');
      const svg = doc.documentElement;
      if (!svg || svg.nodeName !== 'svg' || doc.querySelector('parsererror')) return null;
      const box = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
      if (box.length !== 4 || !box.every(Number.isFinite) || !(box[2] > 0) || !(box[3] > 0)) return null;
      const part = e => ({ tag: e.nodeName, shape: e.nodeName === 'polygon' ? { points: e.getAttribute('points') } : { d: e.getAttribute('d') },
        cls: e.getAttribute('class') });
      const faces = [...svg.querySelectorAll('polygon')].map(part);
      const letters = [...svg.querySelectorAll('path')].map(part);
      if (faces.length !== 3 || !letters.length || ![...faces, ...letters].every(p => p.shape.points || p.shape.d)) return null;
      return { box, cuts: [...faces.map(f => [f]), letters] };
    } catch (e) {
      return null;
    }
  }

  function carveLogo(svg, parent, at) {
    const src = logoSource();
    if (!src) return;
    const logo = el('g', { class: 'gt-logo' }, parent);
    const [bx, by, bw, bh] = src.box;
    const s = at.width / bw;
    const place = `translate(${num(at.x - at.width / 2)} ${num(at.y - bh * s / 2)}) scale(${s.toFixed(5)}) translate(${-bx} ${-by})`;
    // The gold runs across the whole logo, in the logo's own units.
    const gold = el('linearGradient', { id: 'gt-gold', gradientUnits: 'userSpaceOnUse', x1: bx, y1: by, x2: bx + bw, y2: by + bh },
      svg.querySelector('defs'));
    for (const [o, c] of GOLD) el('stop', { offset: o, 'stop-color': c }, gold);
    // Every cut's floor first, then every cut's rims. The rims are drawn by
    // the filter in the headstock's units, so the group carrying the filter
    // is not the scaled one; and each face being a cut of its own, the edges
    // between the faces show too.
    const floors = el('g', { transform: place }, logo);
    const rims = el('g', null, logo);
    for (const cut of src.cuts) {
      const edge = el('g', { transform: place }, el('g', { filter: 'url(#gt-carve)' }, rims));
      for (const p of cut) {
        const fill = p.cls === GILDED ? 'url(#gt-gold)' : (WOOD_TONES[p.cls] || BARE_TONE);
        el(p.tag, Object.assign({ fill }, p.shape), floors);
        el(p.tag, Object.assign({ fill: '#000' }, p.shape), edge);
      }
    }
  }

  /* Point a key's loop and a post's spin, if they changed. */
  function setTurn(p, front, turn, force) {
    if (force || p.front !== front) {
      const loop = keyLoop(p.sgn, front);
      p.edge.setAttribute('d', loop.line);
      p.line.setAttribute('d', loop.line);
      p.march.setAttribute('d', loop.line);
      p.head.setAttribute('d', loop.head);
      p.backLine.setAttribute('d', loop.back);
      p.key.setAttribute('data-front', front);
      p.front = front;
    }
    if (force || p.turn !== turn) {
      const spin = postSpin(turn);
      p.spinLine.setAttribute('d', spin.line);
      p.spinHead.setAttribute('d', spin.head);
      p.post.setAttribute('data-turn', turn);
      p.turn = turn;
    }
  }

  /* ── The headstock ────────────────────────────────────────────────────── */

  function clear(svg) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
  }

  /* A note's name in the picture: the letter, and its sharp or flat small
     and raised beside it. */
  function noteText(e, note, raise) {
    e.textContent = note.letter;
    if (!note.sign) return;
    const s = el('tspan', { class: 'gt-sign', dx: 0.5, dy: -raise }, e);
    s.textContent = note.sign;
  }

  function draw(svg, options) {
    const o = Object.assign({ lefty: false, head: '3+3', notes: [] }, options || {});
    const shape = HEADS[o.head] || HEADS['3+3'];
    clear(svg);
    defs(svg, shape.outline);
    const geo = geometry(o.head, o.lefty);

    // The neck below the nut, with the first fret.
    el('path', { d: `M142 486 L258 486 L262 ${BOTTOM} L138 ${BOTTOM} Z`, fill: 'url(#gt-board)' }, svg);
    el('rect', { x: 139, y: 566, width: 122, height: 6, rx: 1.5, fill: 'url(#gt-fretwire)' }, svg);

    // The keys' shafts come out from under the headstock's edge.
    for (const g of geo) {
      const from = g.key.x + (g.left ? 1 : -1) * (KEY_RX * g.scale - 3), x = Math.min(from, g.edge), h = 9 * g.scale;
      el('rect', { x: num(x), y: num(g.key.y - h / 2), width: num(Math.abs(g.edge - from)), height: num(h), rx: 2, fill: 'url(#gt-shaft)' }, svg);
    }

    // The headstock: its face, a little grain, the binding, the name.
    const head = el('g', { class: 'gt-head' }, svg);
    const face = el('g', o.lefty ? { transform: `translate(${VIEW_W} 0) scale(-1 1)` } : null, head);
    el('path', { class: 'gt-head-face', d: shape.outline, fill: 'url(#gt-wood)', filter: 'url(#gt-shadow)' }, face);
    const grain = el('g', { 'clip-path': 'url(#gt-headclip)', fill: 'none', 'stroke-width': 1.1 }, face);
    [104, 121, 139, 158, 176, 195, 214, 233, 251, 270, 288].forEach((x, k) => {
      const w = k % 2 ? 7 : -6;
      el('path', { d: `M${x} 500 C${x + w} 400 ${x - w} 260 ${x + w / 2} 140 S${x - w} 60 ${x} 20`,
        stroke: k % 3 ? 'rgba(0,0,0,0.22)' : 'rgba(255,214,170,0.07)' }, grain);
    });
    el('path', { d: shape.outline, fill: 'none', stroke: '#eadfc6', 'stroke-width': 3 }, face);
    carveLogo(svg, head, Object.assign({}, shape.logo, o.lefty ? { x: VIEW_W - shape.logo.x } : null));

    // The truss rod cover between the D and G strings, where they spread.
    if (o.head !== '6') {
      el('path', { d: 'M187 476 L213 476 Q215 452 206 441 Q200 435 194 441 Q185 452 187 476 Z',
        fill: '#141110', stroke: '#eadfc6', 'stroke-width': 0.9 }, head);
      el('circle', { cx: 200, cy: 446, r: 1.6, fill: '#b9bfc4' }, head);
      el('circle', { cx: 200, cy: 469, r: 1.6, fill: '#b9bfc4' }, head);
    }

    // The nut.
    el('rect', { x: 139, y: 478, width: 122, height: 12, rx: 2.5, fill: 'url(#gt-bone)', stroke: '#b6a684', 'stroke-width': 0.8 }, svg);

    const parts = geo.map(g => ({ geo: g }));

    // The posts: a bushing, the post, the string wound on it.
    for (const g of geo) {
      const post = el('g', { class: 'gt-postbody', transform: `translate(${pt(g.post.x, g.post.y)})` }, svg);
      el('circle', { r: 11.5, fill: 'url(#gt-bush)', stroke: '#596067', 'stroke-width': 1 }, post);
      el('circle', { r: 8.6, fill: 'none', stroke: 'rgba(255,255,255,0.4)', 'stroke-width': 1 }, post);
      el('circle', { r: 5, fill: '#e3e7ea', stroke: '#79818a', 'stroke-width': 0.8 }, post);
      parts[g.i].postBody = post;
    }

    // The strings: from below the picture to the nut, and on to the post.
    // Their glows go first, under all of them.
    const glows = el('g', { class: 'gt-glows' }, svg);
    for (const g of geo) {
      const i = g.i, w = STRING_W[i];
      const colour = WOUND[i] ? '#c99a52' : '#d3d8dc';
      const grp = el('g', { class: 'gt-string', 'data-i': i }, svg);
      parts[i].glow = el('path', { class: 'gt-string-glow', d: `M${pt(g.slot, BOTTOM)} L${pt(g.slot, SLOT_Y)} L${pt(g.tan.x, g.tan.y)}`,
        'stroke-width': w + 9, 'stroke-linecap': 'butt', 'stroke-linejoin': 'round' }, glows);
      const neck = el('g', { class: 'gt-string-neck' }, grp);
      el('line', { x1: g.slot, y1: SLOT_Y + 1, x2: g.slot, y2: BOTTOM, stroke: colour, 'stroke-width': w }, neck);
      el('line', { x1: g.slot, y1: SLOT_Y, x2: num(g.tan.x), y2: num(g.tan.y),
        stroke: colour, 'stroke-width': w, 'stroke-linecap': 'round' }, grp);
      if (WOUND[i]) {
        // the winding of a wound string, as fine dark lines across it
        el('line', { x1: g.slot, y1: SLOT_Y + 1, x2: g.slot, y2: BOTTOM, stroke: '#6e4b1f', 'stroke-width': w,
          'stroke-dasharray': '0.9 1.5', opacity: 0.45 }, neck);
        el('line', { x1: g.slot, y1: SLOT_Y, x2: num(g.tan.x), y2: num(g.tan.y),
          stroke: '#6e4b1f', 'stroke-width': w, 'stroke-dasharray': '0.9 1.5', opacity: 0.45 }, grp);
      }
      // wound on the post, over it
      el('circle', { cx: num(g.post.x), cy: g.post.y, r: WIND_R, fill: 'none', stroke: colour, 'stroke-width': Math.max(1.6, w * 0.85) }, svg);
      el('circle', { cx: num(g.post.x), cy: g.post.y, r: 1.7, fill: '#2f353a' }, svg);
      parts[i].string = grp;
    }

    // The arrows round the posts.
    for (const g of geo) {
      const post = el('g', { class: 'gt-post', 'data-i': g.i, transform: `translate(${pt(g.post.x, g.post.y)})` }, svg);
      const spin = el('g', { class: 'gt-spin' }, post);
      const inner = el('g', { class: 'gt-spin-inner' }, spin);
      parts[g.i].post = post;
      parts[g.i].spinLine = el('path', { class: 'gt-spin-line' }, inner);
      parts[g.i].spinHead = el('path', { class: 'gt-spin-head' }, inner);
    }

    // What each string last read, beside its key, away from the head.
    for (const g of geo) {
      const out = g.left ? -1 : 1;
      parts[g.i].last = el('text', { class: 'gt-last', x: num(g.key.x + out * (KEY_RX * g.scale + 27)), y: g.key.y + 7, 'text-anchor': 'middle' }, svg);
    }

    // The keys, each a button.
    for (const g of geo) {
      const i = g.i;
      const sgn = g.left ? 1 : -1;
      const key = el('g', {
        class: 'gt-key', 'data-i': i, role: 'button', tabindex: 0,
        'data-on-click': 'gt:pick', 'data-on-keydown': 'gt:pickKey',
        transform: `translate(${pt(g.key.x, g.key.y)})${g.scale === 1 ? '' : ` scale(${g.scale})`}`,
      }, svg);
      el('ellipse', { class: 'gt-key-halo', rx: KEY_RX + 9, ry: KEY_RY + 9, filter: 'url(#gt-halo)' }, key);
      // a finger needs more room than the key: the number outside it and the shaft count too
      el('rect', { class: 'gt-key-hit', x: sgn > 0 ? -KEY_RX - 42 : -KEY_RX - 24, y: -KEY_RY - 13, width: 2 * KEY_RX + 66, height: 2 * KEY_RY + 26, fill: 'transparent' }, key);
      el('ellipse', { class: 'gt-key-ring', rx: KEY_RX + 6, ry: KEY_RY + 6 }, key);
      const back = el('g', { class: 'gt-turn' }, key);
      const backLine = el('path', { class: 'gt-turn-back' }, back);
      // the collar where the key meets its shaft
      el('rect', { x: sgn > 0 ? KEY_RX - 7 : -KEY_RX - 3, y: -7, width: 10, height: 14, rx: 2.5,
        fill: 'url(#gt-chrome)', stroke: '#6d757d', 'stroke-width': 0.8 }, key);
      el('ellipse', { class: 'gt-key-face', rx: KEY_RX, ry: KEY_RY, fill: 'url(#gt-chrome)', stroke: '#5f676f', 'stroke-width': 1.2 }, key);
      const roll = el('g', { class: 'gt-roll', 'clip-path': 'url(#gt-keyclip)' }, key);
      const rollInner = el('g', { class: 'gt-roll-inner' }, roll);
      for (let y = -42; y <= 42; y += 14) el('line', { x1: -KEY_RX, y1: y, x2: KEY_RX, y2: y }, rollInner);
      for (let y = -38; y <= 46; y += 14) el('line', { class: 'gt-roll-lit', x1: -KEY_RX, y1: y, x2: KEY_RX, y2: y }, rollInner);
      const letter = el('text', { class: 'gt-key-letter', x: 0, y: 8.5, 'text-anchor': 'middle' }, key);
      const front = el('g', { class: 'gt-turn' }, key);
      const edge = el('path', { class: 'gt-turn-edge' }, front);
      const line = el('path', { class: 'gt-turn-line' }, front);
      const march = el('path', { class: 'gt-turn-march' }, front);
      const tip = el('path', { class: 'gt-turn-head' }, front);
      const check = el('g', { class: 'gt-key-check', transform: `translate(${pt(-sgn * 17, -24)})` }, key);
      el('circle', { r: 9.5 }, check);
      el('path', { d: 'M-4.4 0.2 L-1.2 3.4 L4.6 -3.4' }, check);
      el('ellipse', { class: 'gt-pulse', rx: KEY_RX, ry: KEY_RY }, key);
      Object.assign(parts[i], { key, letter, sgn, backLine, edge, line, march, head: tip });
    }

    for (const p of parts) setTurn(p, 'up', 'cw', true);
    name(parts, o.notes);
    return parts;
  }

  /* The letters on the keys. */
  function name(parts, notes) {
    parts.forEach((p, i) => { if (notes[i]) noteText(p.letter, notes[i], 7); });
  }

  /* ── Any note at all: a ring of twelve ────────────────────────────────── */

  const RING = { x: 200, y: 306, r: 168, note: 33, ticks: 122 };

  /* The place on the ring of a note: C at the top, a semitone 30 degrees on
     clockwise. */
  function ringPoint(semitone, r) {
    const a = semitone * Math.PI / 6;
    return { x: RING.x + r * Math.sin(a), y: RING.y - r * Math.cos(a) };
  }

  function drawRing(svg, names) {
    clear(svg);
    el('circle', { class: 'gt-ring-path', cx: RING.x, cy: RING.y, r: RING.r }, svg);
    // a tick for every ten cents, one in every five of them longer
    for (const [every, length] of [[10, 6], [50, 11]]) {
      const r = RING.ticks - length / 2, step = 2 * Math.PI * r * every / 1200;
      el('circle', { class: 'gt-ring-ticks', cx: RING.x, cy: RING.y, r, 'stroke-width': length,
        'stroke-dasharray': `1.4 ${(step - 1.4).toFixed(4)}`, 'stroke-dashoffset': 0.7, transform: `rotate(-90 ${RING.x} ${RING.y})` }, svg);
    }
    const hand = el('g', { class: 'gt-ring-hand' }, svg);
    const tip = RING.y - RING.ticks + 13;
    el('path', { d: `M${RING.x} ${tip} L${RING.x + 11} ${tip + 26} L${RING.x - 11} ${tip + 26} Z` }, hand);
    const notes = names.map((n, i) => {
      const at = ringPoint(i, RING.r);
      const g = el('g', { class: `gt-note${n.sign ? ' is-between' : ''}`, 'data-i': i, role: 'button', tabindex: 0,
        'data-on-click': 'gt:note', 'data-on-keydown': 'gt:noteKey', transform: `translate(${pt(at.x, at.y)})` }, svg);
      el('circle', { class: 'gt-note-halo', r: RING.note + 7, filter: 'url(#gt-ring-halo)' }, g);
      el('circle', { class: 'gt-note-face', r: RING.note }, g);
      const t = el('text', { class: 'gt-note-letter', x: 0, y: 9.5, 'text-anchor': 'middle' }, g);
      noteText(t, n, 8);
      return g;
    });
    const d = el('defs', null, svg);
    el('feGaussianBlur', { stdDeviation: 6 }, el('filter', { id: 'gt-ring-halo', x: '-60%', y: '-60%', width: '220%', height: '220%' }, d));
    const letter = el('text', { class: 'gt-ring-letter', x: RING.x, y: RING.y + 34, 'text-anchor': 'middle' }, svg);
    return { notes, hand, letter };
  }

  /* The big note in the middle of the ring: its name, and its octave as a
     small figure below the line. */
  function ringNote(ring, note) {
    ring.letter.textContent = '';
    if (!note) return;
    noteText(ring.letter, note, 34);
    const o = el('tspan', { class: 'gt-octave', dx: 2, dy: note.sign ? 46 : 12 }, ring.letter);
    o.textContent = note.octave;
  }

  function ringHand(ring, semitone) {
    ring.hand.setAttribute('transform', `rotate(${num(semitone * 30)} ${RING.x} ${RING.y})`);
  }

  return { draw, name, setTurn, geometry, keyLoop, drawRing, ringNote, ringHand };
})();

/* ==========================================================================
   GRÖNSAKSLANDET: THE BRUSH

   What every picture of the page is painted with, so that a hundred and
   thirty-eight sorts, a dozen animals and a garden look as if one hand had made
   them.

   The light comes from the upper left. A solid is therefore its own outline in
   a darker tone with the same outline laid over it a little up and to the left
   in its own colour, cut at the edge: a shadow along the right and the lower
   side, whatever the shape. Nothing has a contour line. A glint, a few marks,
   and that is all.

   A picture is a string of SVG inside a square of 100 by 100, drawn standing
   as it grows, with its leaves up. Colours are named in C and nowhere else.

   Pure: it gives strings and knows nothing of the page.
   ========================================================================== */
(function (root) {
  'use strict';

  // ── Colours: [its own, its shadow, its light] ────────────────────────────

  const C = {
    // leaves
    leaf: ['#56a845', '#3a8440', '#93cf6a'],
    deep: ['#2f7d4a', '#1f5f3c', '#5aa86a'],
    pale: ['#a8d36a', '#83b550', '#d3ec9f'],
    lime: ['#c9e27c', '#a5c75a', '#e9f6b8'],
    sage: ['#7fae7d', '#5f8f66', '#b0d1a4'],
    ink: ['#2b5a49', '#1d4338', '#4f8671'],
    // flesh and skin
    orange: ['#f6892b', '#d9661a', '#ffb765'],
    amber: ['#f4a52a', '#d98315', '#ffd07a'],
    yellow: ['#fbcb3b', '#e6a51f', '#ffe98f'],
    straw: ['#f0d68a', '#d6b25f', '#fdf0c0'],
    red: ['#e4453a', '#b92c33', '#ff8a72'],
    crimson: ['#c42f43', '#961f38', '#ef6d72'],
    pink: ['#ee6f8e', '#cf4a72', '#ffb0c0'],
    beet: ['#8f2550', '#69173d', '#c25383'],
    purple: ['#8a4a9c', '#67327b', '#bb85c8'],
    plum: ['#56306f', '#3b2053', '#8a63a4'],
    white: ['#fbf6e8', '#e2d8bd', '#ffffff'],
    cream: ['#f3e6c4', '#d9c596', '#fffaea'],
    tan: ['#cfa06a', '#aa7a48', '#ecca9b'],
    brown: ['#9a6a42', '#754b2c', '#c69a6c'],
    dark: ['#4b3a36', '#332624', '#7c6660'],
    rust: ['#c9622f', '#a04619', '#ee9a63'],
    // the garden
    wood: ['#c88f58', '#a56f3e', '#e3b581'],
    soil: ['#6b4530', '#4e3022', '#8c6248'],
    sun: ['#ffd24a', '#f5ae2b', '#fff0a8'],
    stone: ['#b9c0c4', '#949da3', '#dfe4e6'],
    sky: ['#7cc4e8', '#4fa3d1', '#c3e6f7'],
    night: ['#33415f', '#232e47', '#5f7199'],
  };
  const tone = t => (Array.isArray(t) ? t : C[t] || [t, t, t]);

  // ── Which picture is being painted ───────────────────────────────────────

  // Every solid cuts itself at its own edge, and the cutting needs an id that
  // no other picture on the page has.
  let who = 'x', n = 0;
  /** Paints with ids that begin with the picture's own name. */
  function paint(name, draw) {
    const was = who, at = n;
    who = name; n = 0;
    const s = draw();
    who = was; n = at;
    return s;
  }

  // ── Outlines ─────────────────────────────────────────────────────────────

  const r1 = v => Math.round(v * 10) / 10;
  const P = (x, y) => `${r1(x)} ${r1(y)}`;

  /** An ellipse as a path, turned by some degrees. */
  function oval(cx, cy, rx, ry = rx, turn = 0) {
    const a = turn * Math.PI / 180, dx = rx * Math.cos(a), dy = rx * Math.sin(a);
    return `M${P(cx - dx, cy - dy)}A${r1(rx)} ${r1(ry)} ${r1(turn)} 1 1 ${P(cx + dx, cy + dy)}A${r1(rx)} ${r1(ry)} ${r1(turn)} 1 1 ${P(cx - dx, cy - dy)}Z`;
  }
  /** A leaf from its stalk to its tip; w is how wide it is, `at` where it is widest (0 stalk, 1 tip). */
  function leafShape(x0, y0, x1, y1, w, at = 0.42) {
    const vx = x1 - x0, vy = y1 - y0, m = Math.hypot(vx, vy) || 1, nx = -vy / m, ny = vx / m, k = w * 0.67;
    const q = (t, s) => P(x0 + vx * t + nx * s, y0 + vy * t + ny * s);
    return `M${P(x0, y0)}C${q(at * 0.55, k)} ${q(at + 0.3, k)} ${P(x1, y1)}C${q(at + 0.3, -k)} ${q(at * 0.55, -k)} ${P(x0, y0)}Z`;
  }
  /** A round with a wavy edge: a head of lettuce, a leaf of kale. `amount` is how deep the waves go. */
  function frill(cx, cy, rx, ry, waves, amount, turn = 0) {
    const pt = (a, k) => [cx + (rx + k) * Math.cos(a), cy + (ry + k) * Math.sin(a)];
    let d = '';
    for (let i = 0; i <= waves; i++) {
      const a = turn * Math.PI / 180 + i * 2 * Math.PI / waves, [x, y] = pt(a, -amount * 0.4);
      if (!i) { d = `M${P(x, y)}`; continue; }
      const [qx, qy] = pt(a - Math.PI / waves, amount * 1.9);
      d += `Q${P(qx, qy)} ${P(x, y)}`;
    }
    return d + 'Z';
  }
  /** A root or a bulb: from the shoulders at the top to a point at the foot. */
  function drop(cx, top, w, foot, belly = 0.38) {
    const h = foot - top, y = top + h * belly;
    return `M${P(cx, top)}C${P(cx + w * 0.62, top)} ${P(cx + w, top + h * belly * 0.35)} ${P(cx + w, y)}C${P(cx + w, y + h * 0.3)} ${P(cx + w * 0.22, foot - h * 0.12)} ${P(cx, foot)}C${P(cx - w * 0.22, foot - h * 0.12)} ${P(cx - w, y + h * 0.3)} ${P(cx - w, y)}C${P(cx - w, top + h * belly * 0.35)} ${P(cx - w * 0.62, top)} ${P(cx, top)}Z`;
  }

  // ── Paint ────────────────────────────────────────────────────────────────

  /**
   * A solid. o.off: how far the light has come round it ([-5, -4] by nature;
   * less for what is thin). o.inside: more paint, cut at the same edge.
   */
  function solid(d, t, o = {}) {
    const [base, shade] = tone(t), [dx, dy] = o.off || [-5, -4], id = `gp-${who}-${++n}`;
    return `<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})"><path d="${d}" fill="${shade}"/><path d="${d}" fill="${base}" transform="translate(${dx} ${dy})"/>${o.inside || ''}</g>`;
  }
  /** Flat paint. */
  const flat = (d, colour, more = '') => `<path d="${d}" fill="${colour}"${more}/>`;
  /** A line with round ends. */
  const line = (d, colour, w = 2, more = '') => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${more}/>`;
  /** Where the light catches: a short, thick, half clear line. */
  const glint = (d, w = 5, o = 0.45) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" opacity="${o}"/>`;
  /** Small marks: [[x, y, r], …] in one colour. */
  const dots = (list, colour, more = '') => `<path d="${list.map(([x, y, r]) => oval(x, y, r || 1)).join('')}" fill="${colour}"${more}/>`;
  /** A leaf with its midrib. */
  function leaf(x0, y0, x1, y1, w, t = 'leaf', o = {}) {
    const c = tone(t), k = o.rib === undefined ? 0.8 : o.rib, off = Math.min(3.5, w / 4);
    return solid(leafShape(x0, y0, x1, y1, w, o.at), t, { off: [-off, -off * 0.7], inside: o.inside })
      + (k ? line(`M${P(x0, y0)}L${P(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k)}`, o.ribColour || c[2], o.ribWidth || 1.6, ' opacity=".75"') : '');
  }
  const ball = (cx, cy, r, t, o) => solid(oval(cx, cy, r), t, o || { off: [-r * 0.16, -r * 0.14] });
  /** The same thing somewhere else, turned and scaled round its own middle. */
  const put = (s, x, y, turn = 0, k = 1) => `<g transform="translate(${r1(x)} ${r1(y)})${turn ? ` rotate(${r1(turn)})` : ''}${k !== 1 ? ` scale(${k})` : ''}">${s}</g>`;

  const api = { C, tone, paint, P, r1, oval, leafShape, frill, drop, solid, flat, line, glint, dots, leaf, ball, put };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GR_BRUSH = api;
})(typeof window !== 'undefined' ? window : globalThis);

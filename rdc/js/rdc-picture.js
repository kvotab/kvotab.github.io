/* ==========================================================================
   RDC.HTML: THE CHAIN AS A PICTURE TO KEEP

   The chain on show as an SVG document: circles, arrows and text as such, so
   that it stays sharp at any size and can be worked on in a drawing program,
   and the PNG picture made from it does not depend on the size of the
   window. It draws what the graph draws (rdc-graph.js), from the places the
   graph has given it:

     RdcPicture.draw(model)   {svg, width, height}

       model.circles   [{x, y, r, mass, symbol, z, life, level}], the text of
                       a half-life with at most one <sup> in it
       model.arrows    [{from, to, bend, label, lines, dashed}]: the ends and
                       the control point of the curve, {x, y}, bend null for a
                       straight one; label the middle of its text
       model.colours   {paper, line, circle, name, text, level, levelEdge}
       model.title     what the picture is of, and model.about where the data
                       are from: in the file, not in the drawing
       model.measure   (text, size, bold) -> its width in px

   No page in it. One global: RdcPicture (module.exports under Node).
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RdcPicture = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FONT = 'Helvetica Neue, Helvetica, Liberation Sans, Arial, sans-serif';
  const MARGIN = 20;
  const HEAD = { length: 8.7, half: 4.35 };   // an arrowhead, as the graph draws it
  const LABEL = 12, LINE = 13;                // an arrow's text, and from one line of it to the next

  const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  /* Two decimals are a fiftieth of a pixel. */
  const n = (v) => String(Math.round(v * 100) / 100);

  /* A half-life's text and the exponent it may carry: [text, raised]. */
  function runs(text) {
    return String(text).split(/(<sup>.*?<\/sup>)/).filter(Boolean)
      .map((part) => (part.startsWith('<sup>') ? [part.slice(5, -6), true] : [part, false]));
  }

  function richText(text, x, y, size, fill, measure) {
    const parts = runs(text);
    const width = parts.reduce((sum, [t, up]) => sum + measure(t, up ? size * 0.7 : size, false), 0);
    let out = `<text x="${n(x - width / 2)}" y="${n(y)}" font-size="${n(size)}" fill="${fill}">`;
    let raised = 0;
    for (const [t, up] of parts) {
      const dy = (up ? -size * 0.35 : 0) - raised;
      raised += dy;
      out += up || dy ? `<tspan${dy ? ` dy="${n(dy)}"` : ''}${up ? ` font-size="${n(size * 0.7)}"` : ''}>${escape(t)}</tspan>` : escape(t);
    }
    return { svg: `${out}</text>`, width };
  }

  /* One circle: its ground, its level, its edge, and the nuclide's name with
     the mass number over the atomic number before it. */
  function circle(c, colours, measure, clip) {
    const k = c.r / 40;
    const out = [`<g><title>${escape(`${c.symbol}-${c.mass}`)}</title>`];
    out.push(`<circle cx="${n(c.x)}" cy="${n(c.y)}" r="${n(c.r)}" fill="${colours.circle}"/>`);
    if (c.level > 0) {
      const top = c.y + c.r - 2 * c.r * Math.min(1, c.level);
      out.push(`<clipPath id="${clip}"><circle cx="${n(c.x)}" cy="${n(c.y)}" r="${n(c.r)}"/></clipPath>`);
      out.push(`<g clip-path="url(#${clip})"><rect x="${n(c.x - c.r)}" y="${n(top)}" width="${n(2 * c.r)}" height="${n(c.y + c.r - top)}" fill="${colours.level}"/>`);
      if (c.level < 1) out.push(`<path d="M${n(c.x - c.r)} ${n(top)}h${n(2 * c.r)}" stroke="${colours.levelEdge}" stroke-width="${n(0.4 * k)}"/>`);
      out.push('</g>');
    }
    out.push(`<circle cx="${n(c.x)}" cy="${n(c.y)}" r="${n(c.r)}" fill="none" stroke="${colours.line}" stroke-width="${n(2 * k)}"/>`);
    const big = 32 * k, small = 11.2 * k;
    const left = Math.max(measure(String(c.mass), small, false), measure(String(c.z), small, false));
    const right = measure(c.symbol, big, true);
    /* The name and the numbers before it, together in the middle. */
    const x0 = c.x - (left + right + 1) / 2 + left;
    out.push(`<text x="${n(x0)}" y="${n(c.y - 14 * k)}" font-size="${n(small)}" text-anchor="end" fill="${colours.name}">${escape(c.mass)}</text>`);
    out.push(`<text x="${n(x0)}" y="${n(c.y - 0.5 * k)}" font-size="${n(small)}" text-anchor="end" fill="${colours.name}">${escape(c.z)}</text>`);
    out.push(`<text x="${n(x0 + 1)}" y="${n(c.y - 2 * k)}" font-size="${n(big)}" font-weight="bold" fill="${colours.name}">${escape(c.symbol)}</text>`);
    let size = 12 * k;
    const room = 2 * Math.sqrt(Math.max(0, c.r * c.r - (17 * k) ** 2)) - 4 * k;
    const wide = runs(c.life).reduce((sum, [t, up]) => sum + measure(t, up ? size * 0.7 : size, false), 0);
    if (wide > room) size *= room / wide;
    out.push(richText(c.life, c.x, c.y + 15 * k, size, colours.name, measure).svg);
    out.push('</g>');
    return out.join('');
  }

  /* One arrow: the line to where its head starts, the head, turned the way
     the line arrives. */
  function arrow(a, colours) {
    const back = a.bend || a.from;
    const dx = a.to.x - back.x, dy = a.to.y - back.y;
    const length = Math.hypot(dx, dy) || 1;
    const ux = dx / length, uy = dy / length;
    const bx = a.to.x - ux * HEAD.length, by = a.to.y - uy * HEAD.length;
    const line = a.bend ? `Q${n(a.bend.x)} ${n(a.bend.y)} ${n(bx)} ${n(by)}` : `L${n(bx)} ${n(by)}`;
    return `<path d="M${n(a.from.x)} ${n(a.from.y)}${line}" fill="none" stroke="${colours.line}"${a.dashed ? ' stroke-dasharray="6 3"' : ''}/>`
      + `<path d="M${n(a.to.x)} ${n(a.to.y)}L${n(bx - uy * HEAD.half)} ${n(by + ux * HEAD.half)}L${n(bx + uy * HEAD.half)} ${n(by - ux * HEAD.half)}Z" fill="${colours.line}"/>`;
  }

  /* An arrow's text, on the paper's colour, over the line. */
  function label(a, colours, measure) {
    const width = Math.max(...a.lines.map((t) => measure(t, LABEL, false)));
    const height = a.lines.length * LINE;
    const x = a.label.x, top = a.label.y - height / 2;
    return {
      box: [x - width / 2, top, x + width / 2, top + height],
      svg: `<rect x="${n(x - width / 2)}" y="${n(top)}" width="${n(width)}" height="${n(height)}" fill="${colours.paper}"/>`
        + `<text font-size="${LABEL}" text-anchor="middle" fill="${colours.text}">`
        + a.lines.map((t, i) => `<tspan x="${n(x)}" y="${n(top + (i + 0.8) * LINE)}">${escape(t)}</tspan>`).join('') + '</text>',
    };
  }

  function draw(model) {
    const { circles, arrows, colours, measure } = model;
    const labels = arrows.filter((a) => a.lines.length).map((a) => label(a, colours, measure));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const hold = (ax, ay, bx, by) => { x0 = Math.min(x0, ax); y0 = Math.min(y0, ay); x1 = Math.max(x1, bx); y1 = Math.max(y1, by); };
    for (const c of circles) hold(c.x - c.r, c.y - c.r, c.x + c.r, c.y + c.r);
    for (const l of labels) hold(...l.box);
    for (const a of arrows) {
      /* A bent arrow's way, not its control point, which lies twice as far out. */
      for (let i = 0; i <= 8; i++) {
        const t = i / 8, u = 1 - t, q = a.bend || { x: (a.from.x + a.to.x) / 2, y: (a.from.y + a.to.y) / 2 };
        const x = u * u * a.from.x + 2 * u * t * q.x + t * t * a.to.x, y = u * u * a.from.y + 2 * u * t * q.y + t * t * a.to.y;
        hold(x, y, x, y);
      }
    }
    if (!circles.length) hold(0, 0, 0, 0);
    x0 = Math.floor(x0 - MARGIN); y0 = Math.floor(y0 - MARGIN);
    const width = Math.ceil(x1 + MARGIN) - x0, height = Math.ceil(y1 + MARGIN) - y0;
    const svg = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${width} ${height}" width="${width}" height="${height}" font-family="${FONT}">`,
      `<title>${escape(model.title || '')}</title>`,
      model.about ? `<desc>${escape(model.about)}</desc>` : '',
      `<rect x="${x0}" y="${y0}" width="${width}" height="${height}" fill="${colours.paper}"/>`,
      ...arrows.map((a) => arrow(a, colours)),
      ...labels.map((l) => l.svg),
      ...circles.map((c, i) => circle(c, colours, measure, `level${i}`)),
      '</svg>',
    ].filter(Boolean).join('\n');
    return { svg, width, height };
  }

  return { draw, runs };
});

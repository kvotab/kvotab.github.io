/*
  vectorize-out.js -- the traced drawing as a file, for vectorize.html: SVG,
  DXF, and what a PNG needs beside its pixels. (The PDFs are
  vectorize-poster.js.)

  All take the drawing as one thing, D:

    layers       [{ color: '#rrggbb', d, id }] from the bottom up: path data in
                 the traced picture's pixels, and a name, or none
    view         [x0, y0, x1, y1], the part of those pixels the file shows
    width, unit  how wide it is to be, in 'px', 'mm', 'cm' or 'in'
    background   '#rrggbb', or null for none

  Loaded in Node, for vectorize/tests, it exports its functions.
*/
'use strict';

const KVOT_VZ_OUT = (() => {
  // Millimetres in each unit. A pixel is CSS's, 96 to the inch.
  const UNITS = { px: 25.4 / 96, mm: 1, cm: 10, in: 25.4 };
  const DPI = 300;              // of a picture whose size is given in millimetres or inches
  const FLAT = 0.02;            // mm a DXF's straight pieces stray from the curve at most

  const wide = (D) => D.view[2] - D.view[0], high = (D) => D.view[3] - D.view[1];
  const heightOf = (D) => D.width * high(D) / wide(D);
  const mmOf = (D) => D.width * UNITS[D.unit];

  /* A number with at most places decimals and no zeros at its end. */
  const num = (v, places) => String(+v.toFixed(places));

  // ── SVG ───────────────────────────────────────────────────────────────────

  function svg(D) {
    const [x0, y0] = D.view, w = num(wide(D), 2), h = num(high(D), 2), u = D.unit === 'px' ? '' : D.unit;
    const places = D.unit === 'px' ? 2 : 3;
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      `<svg xmlns="http://www.w3.org/2000/svg" width="${num(D.width, places)}${u}" height="${num(heightOf(D), places)}${u}" viewBox="${num(x0, 2)} ${num(y0, 2)} ${w} ${h}">\n` +
      (D.background ? `<rect x="${num(x0, 2)}" y="${num(y0, 2)}" width="${w}" height="${h}" fill="${D.background}"/>\n` : '') +
      D.layers.map(l => `<path${l.id ? ` id="${l.id}"` : ''} fill="${l.color}" d="${l.d}"/>\n`).join('') + '</svg>\n';
  }

  /* How large an SVG is, in pixels, by what its first element says: its width
     and height, each as written or null, and its viewBox. One that gives no
     size, or a share of the page it is put on, is as large as its viewBox, and
     one with no viewBox either as browsers have it. */
  const LENGTHS = Object.assign({ '': 1, pt: 96 / 72, pc: 16, q: 96 / 101.6, em: 16, rem: 16 }, ...Object.entries(UNITS).map(([u, mm]) => ({ [u]: mm / UNITS.px })));
  function svgSize(width, height, viewBox) {
    const px = (v) => { const m = /^\s*\+?(\d+\.?\d*(?:e[-+]?\d+)?|\.\d+(?:e[-+]?\d+)?)\s*([a-z]*)\s*$/i.exec(v || ''), k = m && LENGTHS[m[2].toLowerCase()]; return k ? +m[1] * k : 0; };
    const box = String(viewBox || '').trim().split(/[\s,]+/).map(Number), has = box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0;
    let w = px(width), h = px(height);
    if (!w && !h) [w, h] = has ? [box[2], box[3]] : [300, 150];
    else if (!w) w = has ? h * box[2] / box[3] : 300;
    else if (!h) h = has ? w * box[3] / box[2] : 150;
    return { w, h };
  }

  // ── DXF ───────────────────────────────────────────────────────────────────

  const rgbOf = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

  /* The numbered colours a DXF of that age knows: seven plain ones, 240 by
     hue, five strengths of each and each of those paler too, and six greys. */
  const PALETTE = (() => {
    const out = [null, [255, 0, 0], [255, 255, 0], [0, 255, 0], [0, 255, 255], [0, 0, 255], [255, 0, 255], [0, 0, 0], [128, 128, 128], [192, 192, 192]];
    for (let i = 10; i < 250; i++) {
      const hue = Math.floor((i - 10) / 10) / 4, k = Math.floor(hue), f = hue - k, v = [1, 0.65, 0.5, 0.3, 0.15][(i % 10) >> 1], pale = i % 2 ? 0.5 : 0;
      const c = [[1, f, 0], [1 - f, 1, 0], [0, 1, f], [0, 1 - f, 1], [f, 0, 1], [1, 0, 1 - f]][k];
      out.push(c.map(q => Math.round(255 * v * (pale + (1 - pale) * q))));
    }
    for (const g of [51, 91, 132, 173, 214, 255]) out.push([g, g, g]);
    return out;
  })();

  /* The number of the colour nearest to hex. 7 is black on a light ground and
     white on a dark one, so what is as good as black is 7. */
  function colourNumber(hex) {
    const [r, g, b] = rgbOf(hex);
    if (Math.max(r, g, b) < 45) return 7;
    let best = Infinity, at = 7;
    PALETTE.forEach((c, i) => {
      if (!c) return;
      const d = 2 * (c[0] - r) ** 2 + 4 * (c[1] - g) ** 2 + 3 * (c[2] - b) ** 2;
      if (d < best) { best = d; at = i; }
    });
    return at;
  }

  /* Path data of M, C, L and Z in straight pieces that stray no more than by
     from it: each subpath a list [x0, y0, x1, y1, ...], its first point not
     said again at the end. */
  function straight(d, by) {
    const out = [], tok = String(d).match(/[MCLZ]|-?\d*\.?\d+(?:e-?\d+)?/g) || [];
    let cur = null, x = 0, y = 0;
    const put = (a, b) => { if (!cur.length || a !== cur[cur.length - 2] || b !== cur[cur.length - 1]) cur.push(a, b); x = a; y = b; };
    for (let i = 0; i < tok.length;) {
      const t = tok[i++];
      if (t === 'M') { cur = []; out.push(cur); put(+tok[i++], +tok[i++]); } else if (t === 'L') put(+tok[i++], +tok[i++]);
      else if (t === 'C') {
        const a = +tok[i++], b = +tok[i++], c = +tok[i++], e = +tok[i++], u = +tok[i++], v = +tok[i++], x0 = x, y0 = y;
        const bend = Math.max(Math.hypot(x0 - 2 * a + c, y0 - 2 * b + e), Math.hypot(a - 2 * c + u, b - 2 * e + v));
        const n = Math.max(1, Math.min(200, Math.ceil(Math.sqrt(0.75 * bend / by))));
        for (let k = 1; k < n; k++) {
          const s = k / n, r = 1 - s, b0 = r * r * r, b1 = 3 * r * r * s, b2 = 3 * r * s * s, b3 = s * s * s;
          put(b0 * x0 + b1 * a + b2 * c + b3 * u, b0 * y0 + b1 * b + b2 * e + b3 * v);
        }
        put(u, v);
      }
    }
    for (const p of out) while (p.length > 2 && p[0] === p[p.length - 2] && p[1] === p[p.length - 1]) p.length -= 2;
    return out.filter(p => p.length >= 6);
  }

  /*
    The outlines as closed polylines in millimetres, y upwards, a layer for
    each colour: the DXF of AutoCAD's release 12, which every cutter,
    engraver and CAD program reads. It knows no curves, so the drawing's are
    in straight pieces no farther from them than FLAT.
  */
  function dxf(D) {
    const out = [], k = mmOf(D) / wide(D), [x0, , , y1] = D.view;
    const put = (...pairs) => { for (let i = 0; i < pairs.length; i += 2) out.push(String(pairs[i]).padStart(3), pairs[i + 1]); };
    const W = mmOf(D), H = W * high(D) / wide(D);
    const names = [];
    for (const l of D.layers) names.push((l.id || 'drawing').toUpperCase().replace(/[^A-Z0-9_-]/g, '_').slice(0, 31));
    put(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 4, 9, '$MEASUREMENT', 70, 1,
      9, '$EXTMIN', 10, '0.0', 20, '0.0', 30, '0.0', 9, '$EXTMAX', 10, num(W, 4), 20, num(H, 4), 30, '0.0', 0, 'ENDSEC');
    put(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LTYPE', 70, 1, 0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid line', 72, 65, 73, 0, 40, '0.0', 0, 'ENDTAB');
    put(0, 'TABLE', 2, 'LAYER', 70, names.length);
    D.layers.forEach((l, i) => put(0, 'LAYER', 2, names[i], 70, 0, 62, colourNumber(l.color), 6, 'CONTINUOUS'));
    put(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
    D.layers.forEach((l, i) => {
      for (const p of straight(l.d, FLAT / k)) {
        put(0, 'POLYLINE', 8, names[i], 66, 1, 10, '0.0', 20, '0.0', 30, '0.0', 70, 1);
        for (let j = 0; j < p.length; j += 2) put(0, 'VERTEX', 8, names[i], 10, num((p[j] - x0) * k, 4), 20, num((y1 - p[j + 1]) * k, 4), 30, '0.0');
        put(0, 'SEQEND', 8, names[i]);
      }
    });
    put(0, 'ENDSEC', 0, 'EOF');
    return out.join('\r\n') + '\r\n';
  }

  // ── PNG ───────────────────────────────────────────────────────────────────

  /* The size of the picture in pixels: as given where that is in pixels, and
     otherwise DPI to the inch. */
  function pixels(D) {
    const w = Math.max(1, Math.round(D.unit === 'px' ? D.width : mmOf(D) / 25.4 * DPI));
    return { w, h: Math.max(1, Math.round(w * high(D) / wide(D))) };
  }

  const CRC = (() => {
    const t = new Int32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; t[n] = c; }
    return (b) => { let c = -1; for (let i = 0; i < b.length; i++) c = t[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  })();

  /* A PNG's bytes with how many pixels it has to the metre written in, so
     that it is as large on paper as it was asked to be: a pHYs chunk, in
     place of one it has. */
  function withDensity(png, perMetre) {
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength), type = (at) => String.fromCharCode(...png.subarray(at + 4, at + 8));
    const chunk = new Uint8Array(21), c = new DataView(chunk.buffer);
    c.setUint32(0, 9); chunk.set([112, 72, 89, 115], 4);
    c.setUint32(8, Math.round(perMetre)); c.setUint32(12, Math.round(perMetre)); chunk[16] = 1;
    c.setUint32(17, CRC(chunk.subarray(4, 17)));
    const parts = [png.subarray(0, 8)];
    for (let at = 8; at + 12 <= png.length;) {
      const size = 12 + view.getUint32(at), t = type(at);
      if (t !== 'pHYs') parts.push(png.subarray(at, at + size));
      if (t === 'IHDR') parts.push(chunk);
      at += size;
    }
    const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }

  const api = { UNITS, DPI, FLAT, heightOf, mmOf, svgSize, svg, dxf, straight, colourNumber, pixels, withDensity };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();

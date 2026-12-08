/* ==========================================================================
   UTE OCH CYKLAR - QR CODES (cyklar-qr.js)

   Makes QR codes (ISO/IEC 18004) for joining the game: the big screen shows
   a link with its half of the handshake, a phone shows its half for the big
   screen's camera. Byte mode, versions 1-40, error correction L, M, Q or H,
   the mask chosen by the standard's penalty rules. Pure: Node runs it for
   the tests, which read the codes back with two independent decoders.

     CY_QR.encode(text, {level: 'M', minVersion: 1})
       -> {version, size, level, mask, modules}   modules[y][x] true = dark
     CY_QR.svgPath(qr, border)   one path of the dark modules, 1 unit each
     CY_QR.svg(qr, {border, dark, light, label})   a whole <svg> element's text
     CY_QR.draw(ctx, qr, {x, y, scale, border, dark, light})   onto a canvas
   ========================================================================== */

const CY_QR = (() => {
  'use strict';

  // level -> [its two format bits, its row in the tables below]
  const LEVELS = { L: [1, 0], M: [0, 1], Q: [3, 2], H: [2, 3] };

  // Error correction codewords in each block, and the number of blocks, for
  // every level (rows L, M, Q, H) and version (column = version, 0 unused).
  const ECC_PER_BLOCK = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  ];
  const BLOCKS = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
  ];

  /* ── Sizes ───────────────────────────────────────────────────────────── */

  // Modules left for data and error correction once the fixed patterns are
  // drawn (finders, timing, alignment, format and version information).
  function rawModules(ver) {
    let n = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const a = Math.floor(ver / 7) + 2;
      n -= (25 * a - 10) * a - 55;
      if (ver >= 7) n -= 36;
    }
    return n;
  }

  function dataCodewords(ver, row) {
    return Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[row][ver] * BLOCKS[row][ver];
  }

  // The centres of the alignment patterns along each axis.
  function alignPositions(ver) {
    if (ver === 1) return [];
    const n = Math.floor(ver / 7) + 2;
    const step = Math.floor((ver * 8 + n * 3 + 5) / (n * 4 - 4)) * 2;
    const out = [6];
    for (let pos = ver * 4 + 10; out.length < n; pos -= step) out.splice(1, 0, pos);
    return out;
  }

  /* ── Reed-Solomon over GF(256), x^8 + x^4 + x^3 + x^2 + 1 ───────────── */

  function gfMul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  }

  // The generator polynomial's coefficients, highest power first, leading 1 left out.
  function rsDivisor(degree) {
    const r = new Array(degree).fill(0);
    r[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < degree; j++) {
        r[j] = gfMul(r[j], root);
        if (j + 1 < degree) r[j] ^= r[j + 1];
      }
      root = gfMul(root, 2);
    }
    return r;
  }

  function rsRemainder(data, div) {
    const r = new Array(div.length).fill(0);
    for (const b of data) {
      const f = b ^ r.shift();
      r.push(0);
      for (let i = 0; i < r.length; i++) r[i] ^= gfMul(div[i], f);
    }
    return r;
  }

  // Splits the data into the version's blocks, adds each block's error
  // correction, and interleaves them as the symbol stores them.
  function interleave(data, ver, row) {
    const nb = BLOCKS[row][ver];
    const ecLen = ECC_PER_BLOCK[row][ver];
    const raw = Math.floor(rawModules(ver) / 8);
    const nShort = nb - raw % nb;
    const shortLen = Math.floor(raw / nb);
    const div = rsDivisor(ecLen);
    const blocks = [];
    for (let i = 0, k = 0; i < nb; i++) {
      const dat = data.slice(k, k + shortLen - ecLen + (i < nShort ? 0 : 1));
      k += dat.length;
      const ec = rsRemainder(dat, div);
      if (i < nShort) dat.push(0);
      blocks.push(dat.concat(ec));
    }
    const out = [];
    for (let i = 0; i < blocks[0].length; i++) {
      for (let j = 0; j < blocks.length; j++) {
        if (i !== shortLen - ecLen || j >= nShort) out.push(blocks[j][i]);
      }
    }
    return out;
  }

  /* ── The symbol ──────────────────────────────────────────────────────── */

  const MASKS = [
    (x, y) => (x + y) % 2 === 0,
    (x, y) => y % 2 === 0,
    (x, y) => x % 3 === 0,
    (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
    (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0,
    (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
  ];

  function blank(size) {
    const rows = [];
    for (let y = 0; y < size; y++) rows.push(new Array(size).fill(false));
    return rows;
  }

  function drawFormat(m, fn, size, formatBits, mask) {
    const data = (formatBits << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const bit = (i) => ((bits >>> i) & 1) !== 0;
    const set = (x, y, d) => { m[y][x] = d; fn[y][x] = true; };
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  }

  function drawVersion(m, fn, size, ver) {
    if (ver < 7) return;
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (ver << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const d = ((bits >>> i) & 1) !== 0;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      m[b][a] = d; fn[b][a] = true;
      m[a][b] = d; fn[a][b] = true;
    }
  }

  function functionPatterns(ver, formatBits) {
    const size = ver * 4 + 17;
    const m = blank(size);
    const fn = blank(size);
    const set = (x, y, d) => { m[y][x] = d; fn[y][x] = true; };
    for (let i = 0; i < size; i++) {
      set(6, i, i % 2 === 0);
      set(i, 6, i % 2 === 0);
    }
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const x = cx + dx;
          const y = cy + dy;
          if (x < 0 || x >= size || y < 0 || y >= size) continue;
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          set(x, y, d !== 2 && d !== 4);
        }
      }
    }
    const al = alignPositions(ver);
    const na = al.length;
    for (let i = 0; i < na; i++) {
      for (let j = 0; j < na; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
    drawFormat(m, fn, size, formatBits, 0);
    drawVersion(m, fn, size, ver);
    return { size, m, fn };
  }

  // The codewords' bits in the zigzag of two-module columns, from the
  // bottom right, upwards and downwards in turn, skipping the timing column.
  function placeData(m, fn, size, codewords) {
    let i = 0;
    const total = codewords.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let v = 0; v < size; v++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const up = ((right + 1) & 2) === 0;
          const y = up ? size - 1 - v : v;
          if (!fn[y][x] && i < total) {
            m[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0;
            i++;
          }
        }
      }
    }
  }

  function applyMask(m, fn, size, k) {
    const f = MASKS[k];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!fn[y][x] && f(x, y)) m[y][x] = !m[y][x];
      }
    }
  }

  // The standard's four penalties: runs of five or more alike, 2x2 blocks
  // alike, finder-like 1:1:3:1:1 runs with four light modules beside them
  // (the quiet zone counts as light), and the dark share's distance from half.
  function penalty(m, size) {
    let p = 0;
    const at = (line, i) => (i < 0 || i >= size ? false : line[i]);
    for (let pass = 0; pass < 2; pass++) {
      for (let a = 0; a < size; a++) {
        const line = new Array(size);
        for (let b = 0; b < size; b++) line[b] = pass === 0 ? m[a][b] : m[b][a];
        let run = 0;
        for (let b = 0; b < size; b++) {
          if (b > 0 && line[b] === line[b - 1]) {
            run++;
            if (run === 5) p += 3;
            else if (run > 5) p += 1;
          } else run = 1;
        }
        for (let b = 0; b + 7 <= size; b++) {
          if (line[b] && !line[b + 1] && line[b + 2] && line[b + 3] && line[b + 4] && !line[b + 5] && line[b + 6]) {
            const before = !at(line, b - 1) && !at(line, b - 2) && !at(line, b - 3) && !at(line, b - 4);
            const after = !at(line, b + 7) && !at(line, b + 8) && !at(line, b + 9) && !at(line, b + 10);
            if (before) p += 40;
            if (after) p += 40;
          }
        }
      }
    }
    for (let y = 0; y < size - 1; y++) {
      for (let x = 0; x < size - 1; x++) {
        const c = m[y][x];
        if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3;
      }
    }
    let dark = 0;
    for (const row of m) for (const d of row) if (d) dark++;
    const total = size * size;
    p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
    return p;
  }

  function utf8(text) {
    return Array.from(new TextEncoder().encode(String(text)));
  }

  function encode(text, opts) {
    const o = opts || {};
    const level = LEVELS[o.level] ? o.level : 'M';
    const [formatBits, row] = LEVELS[level];
    const bytes = utf8(text);
    let ver = 0;
    for (let v = Math.max(1, o.minVersion || 1); v <= 40; v++) {
      const need = 4 + (v <= 9 ? 8 : 16) + bytes.length * 8;
      if (need <= dataCodewords(v, row) * 8) { ver = v; break; }
    }
    if (!ver) throw new Error('The text is too long for a QR code.');

    const cap = dataCodewords(ver, row) * 8;
    const bits = [];
    const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); // byte mode
    put(bytes.length, ver <= 9 ? 8 : 16);
    for (const b of bytes) put(b, 8);
    put(0, Math.min(4, cap - bits.length));
    put(0, (8 - (bits.length % 8)) % 8);
    for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      data.push(b);
    }
    const codewords = interleave(data, ver, row);

    const { size, m, fn } = functionPatterns(ver, formatBits);
    placeData(m, fn, size, codewords);
    let best = -1;
    let bestScore = Infinity;
    for (let k = 0; k < 8; k++) {
      applyMask(m, fn, size, k);
      drawFormat(m, fn, size, formatBits, k);
      const s = penalty(m, size);
      if (s < bestScore) { best = k; bestScore = s; }
      applyMask(m, fn, size, k); // XOR again: undone
    }
    const mask = o.mask >= 0 && o.mask < 8 ? o.mask : best;
    applyMask(m, fn, size, mask);
    drawFormat(m, fn, size, formatBits, mask);
    return { version: ver, size, level, mask, modules: m };
  }

  /* ── Drawing ─────────────────────────────────────────────────────────── */

  // One path for every dark module, a run along a row being one rectangle;
  // coordinates in modules, the quiet zone included.
  function svgPath(qr, border) {
    const b = border == null ? 4 : border;
    const parts = [];
    for (let y = 0; y < qr.size; y++) {
      const row = qr.modules[y];
      for (let x = 0; x < qr.size;) {
        if (!row[x]) { x++; continue; }
        let e = x;
        while (e < qr.size && row[e]) e++;
        parts.push(`M${x + b} ${y + b}h${e - x}v1h${x - e}z`);
        x = e;
      }
    }
    return parts.join('');
  }

  function svg(qr, opts) {
    const o = opts || {};
    const b = o.border == null ? 4 : o.border;
    const n = qr.size + 2 * b;
    const label = o.label ? ` role="img" aria-label="${String(o.label).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}"` : ' aria-hidden="true"';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"${label}>` +
      `<rect width="${n}" height="${n}" fill="${o.light || '#fff'}"/>` +
      `<path d="${svgPath(qr, b)}" fill="${o.dark || '#000'}"/></svg>`;
  }

  function draw(ctx, qr, opts) {
    const o = opts || {};
    const b = o.border == null ? 4 : o.border;
    const s = o.scale || 4;
    const x0 = o.x || 0;
    const y0 = o.y || 0;
    const n = qr.size + 2 * b;
    ctx.fillStyle = o.light || '#fff';
    ctx.fillRect(x0, y0, n * s, n * s);
    ctx.fillStyle = o.dark || '#000';
    for (let y = 0; y < qr.size; y++) {
      for (let x = 0; x < qr.size; x++) {
        if (qr.modules[y][x]) ctx.fillRect(x0 + (x + b) * s, y0 + (y + b) * s, s, s);
      }
    }
  }

  return { encode, svgPath, svg, draw, rawModules, dataCodewords, alignPositions, gfMul, LEVELS };
})();

if (typeof module !== 'undefined') module.exports = CY_QR;

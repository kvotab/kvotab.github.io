/*
  vectorize-samples.js -- pictures to try vectorize.html on, drawn here, so
  that the page needs no picture files of its own: each a promise of a JPEG,
  with the soft edges and the noise a real one has.

    drawing   a line drawing in black: a faint pencil spiral for the Faint
              lines setting, outlined lettering for the corners
    cartoon   flat colours, light and dark, outlined in black; a black cat, and
              colour meeting colour with no line between, the sky and the grass
    photo     the drawing on a sheet of paper on a table, photographed: askew,
              in light from one side, with a shadow over a corner
*/
'use strict';

const KVOT_VZ_SAMPLES = (() => {
  const W = 560, H = 380;

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return { c, g: c.getContext('2d') };
  }

  const jpeg = (c, quality) => new Promise((resolve, reject) => {
    c.toBlob(b => (b ? resolve(b) : reject(new Error('The sample could not be drawn.'))), 'image/jpeg', quality);
  });

  /* The drawing's lines, on whatever g has already. */
  function lines(g) {
    g.strokeStyle = '#1e1e1e'; g.fillStyle = '#1e1e1e';
    g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 2.2;
    const line = (pts) => { g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 6) g.bezierCurveTo(...pts.slice(i, i + 6)); g.stroke(); };
    // The sun and its rays.
    g.beginPath(); g.arc(92, 82, 34, 0, 2 * Math.PI); g.stroke();
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      g.beginPath(); g.moveTo(92 + 44 * Math.cos(a), 82 + 44 * Math.sin(a)); g.lineTo(92 + 60 * Math.cos(a), 82 + 60 * Math.sin(a)); g.stroke();
    }
    // Hills.
    line([0, 292, 120, 238, 220, 330, 340, 278, 430, 244, 500, 268, W, 252]);
    line([150, 380, 210, 330, 300, 330, 360, 380]);
    // A flower: stem, leaf, seven petals and a solid centre.
    line([402, 300, 396, 250, 412, 210, 402, 168]);
    g.beginPath(); g.moveTo(404, 246); g.bezierCurveTo(430, 224, 456, 230, 466, 240); g.bezierCurveTo(446, 260, 422, 260, 404, 246); g.stroke();
    for (let i = 0; i < 7; i++) {
      g.save(); g.translate(402, 136); g.rotate(i * 2 * Math.PI / 7);
      g.beginPath(); g.ellipse(0, -32, 13, 23, 0, 0, 2 * Math.PI); g.stroke();
      g.restore();
    }
    g.beginPath(); g.arc(402, 136, 13, 0, 2 * Math.PI); g.fill();
    // A faint pencil spiral, for the Faint lines setting.
    g.strokeStyle = '#a2a2a2'; g.lineWidth = 1.1;
    g.beginPath();
    for (let t = 0; t <= 6 * Math.PI; t += 0.05) {
      const r = 4 + t * 3.1, x = 236 + r * Math.cos(t), y = 128 + 0.8 * r * Math.sin(t);
      if (t) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.stroke();
    // Outlined lettering, for the corners.
    g.strokeStyle = '#1e1e1e'; g.lineWidth = 2;
    g.font = `bold 70px ${getComputedStyle(document.body).fontFamily}`;
    g.strokeText('kvot', 446 - g.measureText('kvot').width / 2, 362);
  }

  function drawing() {
    const { c, g } = canvas(W, H);
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    lines(g);
    return jpeg(c, 0.6);
  }

  function cartoon() {
    const { c, g } = canvas(W, H);
    const INK = '#161616';
    g.lineJoin = 'round'; g.lineCap = 'round';
    const shape = (fill, lw, path) => {
      g.beginPath(); path();
      if (fill) { g.fillStyle = fill; g.fill(); }
      if (lw) { g.lineWidth = lw; g.strokeStyle = INK; g.stroke(); }
    };
    const horizon = () => { g.moveTo(-5, 262); g.bezierCurveTo(150, 236, 380, 276, W + 5, 250); };
    g.fillStyle = '#9fd0f5'; g.fillRect(0, 0, W, H);
    shape('#6cbf4a', 0, () => { horizon(); g.lineTo(W + 5, H + 5); g.lineTo(-5, H + 5); g.closePath(); });
    // The sun, and a cloud.
    shape('#ffd21f', 3, () => g.arc(482, 66, 34, 0, 2 * Math.PI));
    shape('#ffffff', 2.5, () => { g.arc(300, 70, 20, Math.PI * 0.9, Math.PI * 1.9); g.arc(330, 62, 24, Math.PI * 1.15, Math.PI * 0.05); g.arc(352, 84, 16, -Math.PI / 2, Math.PI / 2); g.lineTo(290, 100); g.arc(290, 86, 14, Math.PI / 2, Math.PI * 1.5); g.closePath(); });
    // The house: red walls, a dark roof, a brown door, blue windows.
    shape('#d9412b', 3, () => g.rect(84, 172, 176, 128));
    shape('#5b2a1e', 3, () => { g.moveTo(68, 178); g.lineTo(172, 94); g.lineTo(276, 178); g.closePath(); });
    shape('#6b3b1c', 3, () => g.rect(152, 226, 42, 74));
    shape('#2f6fd0', 3, () => g.rect(104, 196, 36, 30));
    shape('#2f6fd0', 3, () => g.rect(206, 196, 36, 30));
    shape(null, 2, () => { g.moveTo(122, 196); g.lineTo(122, 226); g.moveTo(104, 211); g.lineTo(140, 211); g.moveTo(224, 196); g.lineTo(224, 226); g.moveTo(206, 211); g.lineTo(242, 211); });
    shape('#f2c14e', 2, () => g.arc(184, 266, 3.5, 0, 2 * Math.PI));
    // The tree: a brown trunk and a dark green crown, with lines for leaves.
    shape('#7a4a22', 3, () => { g.moveTo(388, 300); g.lineTo(394, 206); g.lineTo(414, 206); g.lineTo(420, 300); g.closePath(); });
    shape('#2c7a33', 3, () => {
      g.moveTo(352, 214);
      g.bezierCurveTo(318, 206, 322, 160, 352, 160); g.bezierCurveTo(350, 120, 400, 108, 412, 136);
      g.bezierCurveTo(440, 112, 478, 136, 466, 166); g.bezierCurveTo(492, 180, 476, 222, 450, 216);
      g.bezierCurveTo(430, 232, 380, 232, 352, 214); g.closePath();
    });
    shape(null, 1.6, () => { g.moveTo(372, 182); g.quadraticCurveTo(382, 172, 394, 176); g.moveTo(420, 154); g.quadraticCurveTo(430, 146, 442, 150); g.moveTo(428, 196); g.quadraticCurveTo(440, 188, 452, 192); });
    shape(null, 3, horizon);
    // Flowers, pink with yellow middles.
    for (const [x, y] of [[300, 318], [332, 336], [470, 326], [510, 344]]) {
      shape(null, 2, () => { g.moveTo(x, y + 8); g.lineTo(x + 2, y + 34); });
      for (let i = 0; i < 5; i++) {
        const a = i * 2 * Math.PI / 5;
        shape('#f07fb0', 1.8, () => g.arc(x + 8 * Math.cos(a), y + 8 * Math.sin(a), 6, 0, 2 * Math.PI));
      }
      shape('#ffd21f', 1.8, () => g.arc(x, y, 5, 0, 2 * Math.PI));
    }
    // A black cat on the grass.
    g.fillStyle = INK;
    g.beginPath(); g.ellipse(120, 334, 30, 17, 0, 0, 2 * Math.PI); g.fill();
    g.beginPath(); g.arc(150, 312, 14, 0, 2 * Math.PI); g.fill();
    g.beginPath(); g.moveTo(139, 304); g.lineTo(141, 288); g.lineTo(150, 299); g.lineTo(159, 288); g.lineTo(162, 304); g.closePath(); g.fill();
    g.lineWidth = 6; g.strokeStyle = INK;
    g.beginPath(); g.moveTo(92, 330); g.bezierCurveTo(70, 326, 72, 300, 84, 296); g.stroke();
    g.fillStyle = '#ffd21f';
    g.beginPath(); g.arc(146, 310, 2.6, 0, 2 * Math.PI); g.arc(156, 310, 2.6, 0, 2 * Math.PI); g.fill();
    return jpeg(c, 0.75);
  }

  function photo() {
    // A sheet of paper with the drawing on it, on a table, seen from above.
    const flat = canvas(1400, 1060), f = flat.g;
    f.fillStyle = '#6d4a34'; f.fillRect(0, 0, 1400, 1060);
    f.lineWidth = 3;
    for (let i = 0; i < 26; i++) {
      f.strokeStyle = i % 3 ? 'rgba(40, 22, 12, .10)' : 'rgba(255, 214, 170, .07)';
      f.beginPath(); f.moveTo(0, i * 42 + 9); f.bezierCurveTo(480, i * 42 - 14, 900, i * 42 + 34, 1400, i * 42 + 4); f.stroke();
    }
    f.save();
    f.shadowColor = 'rgba(0, 0, 0, .45)'; f.shadowBlur = 16; f.shadowOffsetX = 4; f.shadowOffsetY = 7;
    f.fillStyle = '#f1ebde'; f.fillRect(170, 150, 1064, 752);
    f.restore();
    f.translate(170 + 18, 150 + 16); f.scale(1.84, 1.84);
    lines(f);
    // The camera is held a little askew: this much of it is in the picture.
    const w = 1200, h = 900, { c, g } = canvas(w, h);
    const seen = [96, 28, 1356, 74, 1318, 1046, 30, 968];
    g.putImageData(new ImageData(KVOT_VZ_FRAME.warp(f.getImageData(0, 0, 1400, 1060).data, 1400, 1060, seen, w, h), w, h), 0, 0);
    // The light comes from the upper left, and something stands in it.
    g.globalCompositeOperation = 'multiply';
    const light = g.createLinearGradient(0, 0, w, h);
    light.addColorStop(0, '#ffffff'); light.addColorStop(0.55, '#c9c5bf'); light.addColorStop(1, '#8f8b88');
    g.fillStyle = light; g.fillRect(0, 0, w, h);
    const shade = g.createRadialGradient(w * 0.98, h * 0.2, h * 0.1, w * 0.98, h * 0.2, h * 0.75);
    shade.addColorStop(0, '#77757a'); shade.addColorStop(0.7, '#a9a7aa'); shade.addColorStop(1, '#ffffff');
    g.fillStyle = shade; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
    // The camera's own noise, the same every time.
    const im = g.getImageData(0, 0, w, h), px = im.data;
    let r = 7;
    for (let i = 0; i < px.length; i += 4) {
      r = (r * 16807) % 2147483647;
      const n = ((r & 1023) + ((r >> 10) & 1023)) / 1023 * 5 - 5;
      px[i] += n; px[i + 1] += n; px[i + 2] += n;
    }
    g.putImageData(im, 0, 0);
    return jpeg(c, 0.8);
  }

  return { drawing, cartoon, photo };
})();

/*
  vectorize-save.js -- the drawing out of vectorize.html: the files of Save as,
  their size, the clipboard, the printer, and the poster's dialog. The files
  themselves are written by vectorize-out.js (SVG, DXF, PNG) and
  vectorize-poster.js (the PDFs).

  What is saved is one thing, drawing(): the shapes on show in their colours,
  the part of the picture they are on, and how large it is to be.
*/
'use strict';

const KVOT_VZ_SAVE = (() => {
  const OUT = KVOT_VZ_OUT;
  const MOST_PIXELS = 64e6;   // of a PNG
  const WIDEST = 1e5;         // in any unit
  const DIGITS = { px: 0, mm: 1, cm: 2, in: 2 };   // that a size is shown with
  const POSTER_MAX = 30;      // sheets across or down
  const SVG_NS = 'http://www.w3.org/2000/svg';

  /* A number as typed: with a decimal comma or a point. NaN where it is none. */
  const readNumber = (text) => { const t = String(text).trim().replace(',', '.'); return /^\d*\.?\d+$|^\d+\.$/.test(t) ? parseFloat(t) : NaN; };

  function setup(core) {
    const { el, settings } = core;

    // ── What is saved ───────────────────────────────────────────────────────

    let edgesOf = null, edges = null;

    /* The box round the drawing itself. */
    function bounds() {
      const r = core.result;
      if (edgesOf !== r.d) { edges = KVOT_POSTER.parse(r.d).bounds; edgesOf = r.d; }
      return edges;
    }

    const shown = (v, unit) => { const f = 10 ** DIGITS[unit]; return Math.round(v * f) / f; };

    /* The part of the picture that is saved, and how wide it is in unit when
       no width is asked for: as wide as it is in the picture. */
    function viewOf() {
      const s = core.src, b = settings.trim && core.result && core.result.d ? bounds() : null;
      return b ? [b.x0, b.y0, b.x1, b.y1] : [0, 0, s.w, s.h];
    }
    function ownWidth(view, unit) {
      const px = (view[2] - view[0]) * core.src.outW / core.src.w;
      return unit === 'px' ? px : px * OUT.UNITS.px / OUT.UNITS[unit];
    }

    /* The shapes on show, from the bottom up: one, or in colour one for each. */
    function layers() {
      const r = core.result;
      if (!r.layers) return [{ color: settings.color, d: r.d }];
      return r.layers.map(l => ({ color: l.color, d: r.d.slice(r.cuts[l.from], r.cuts[l.to]), id: l.of === 'lines' ? 'lines' : 'colour-' + l.color.slice(1) }));
    }

    function drawing() {
      const s = core.src, r = core.result;
      if (!s || !r || !r.d) return null;
      const view = viewOf(), unit = settings.unit;
      return { layers: layers(), view, unit, width: s.width || ownWidth(view, unit), background: settings.background === 'white' ? '#ffffff' : null };
    }

    const expected = (message) => Object.assign(new Error(message), { expected: true });

    /* When all that was asked for has been traced, and the drawing has it. Not
       so where the tracing went wrong, or another picture came between. */
    async function traced() {
      const of = core.src, wrong = await core.settled();
      if (core.src !== of) throw expected('Another picture was opened meanwhile, so nothing was made of the one before.');
      if (wrong) throw expected(wrong);
    }

    /* The drawing when all that has been done to it is in it. */
    async function ready() {
      if (!core.idle()) {
        const text = 'Waiting for the drawing to be traced…';
        core.setStatus(text);
        await traced();
        if (el.status.textContent === text) core.setStatus('');
      }
      const D = drawing();
      if (!D) throw expected('There is no drawing to save.');
      return D;
    }

    // ── The size ────────────────────────────────────────────────────────────

    const heightText = () => {
      const view = viewOf(), unit = settings.unit, w = core.src.width || ownWidth(view, unit);
      return `× ${shown(w * (view[3] - view[1]) / (view[2] - view[0]), unit).toLocaleString('en', { useGrouping: false })}`;
    };

    let typingFor = null;      // the picture whose width is being typed

    /* The size's fields as they stand. The box being typed in is left alone. */
    function showSize(typing) {
      const s = core.src;
      el.unit.value = settings.unit;
      el.trim.checked = settings.trim;
      el.width.disabled = !s;
      if (!s) { el.width.value = ''; el.width.placeholder = 'auto'; el.height.textContent = ''; return; }
      el.width.placeholder = `auto: ${shown(ownWidth(viewOf(), settings.unit), settings.unit)}`;
      if (!typing) { el.width.value = s.width ? String(+s.width.toFixed(DIGITS[settings.unit] + 1)) : ''; el.width.removeAttribute('aria-invalid'); }
      el.height.textContent = heightText();
    }

    el.width.addEventListener('input', () => {
      typingFor = core.src;
      const text = el.width.value.trim(), v = readNumber(text), good = !text || (v > 0 && v <= WIDEST);
      if (good) el.width.removeAttribute('aria-invalid'); else { el.width.setAttribute('aria-invalid', 'true'); return; }
      core.src.width = text ? v : null;
      showSize(true);
      core.keep();
    });
    for (const type of ['change', 'blur']) el.width.addEventListener(type, () => { typingFor = null; showSize(); });
    el.unit.addEventListener('change', () => {
      const was = settings.unit, s = core.src;
      settings.unit = el.unit.value;
      if (s && s.width) s.width = +(s.width * OUT.UNITS[was] / OUT.UNITS[settings.unit]).toPrecision(6);
      core.saveSettings();
      showSize();
    });
    el.trim.addEventListener('change', () => { settings.trim = el.trim.checked; core.saveSettings(); showSize(); });

    // ── The files ───────────────────────────────────────────────────────────

    function save(blob, filename) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      // Inside the dialog while it is open, as the page behind it is inert.
      (el.pp.open ? el.pp : document.body).appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }

    /* The drawing in pixels, as a PNG that says how large it is. */
    function png(D) {
      const { w, h } = OUT.pixels(D), [x0, y0, x1, y1] = D.view;
      const large = expected(`${w.toLocaleString('en')} × ${h.toLocaleString('en')} px is more than this browser can make a picture of. Give it a smaller width under Output.`);
      if (w * h > MOST_PIXELS) return Promise.reject(large);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d');
      if (!g) return Promise.reject(large);
      if (D.background) { g.fillStyle = D.background; g.fillRect(0, 0, w, h); }
      const kx = w / (x1 - x0), ky = h / (y1 - y0);
      g.setTransform(kx, 0, 0, ky, -x0 * kx, -y0 * ky);
      for (const l of D.layers) { g.fillStyle = l.color; g.fill(new Path2D(l.d)); }
      return new Promise((resolve, reject) => c.toBlob(b => (b ? resolve(b) : reject(large)), 'image/png')).then(async (blob) => {
        if (D.unit === 'px') return blob;
        const perMetre = w / (OUT.mmOf(D) / 1000);
        return new Blob([OUT.withDensity(new Uint8Array(await blob.arrayBuffer()), perMetre)], { type: 'image/png' });
      });
    }

    const FILES = {
      svg: async (D) => [new Blob([OUT.svg(D)], { type: 'image/svg+xml' }), 'svg'],
      png: async (D) => [await png(D), 'png'],
      pdf: async (D, name) => [await KVOT_POSTER.page({ layers: D.layers, view: D.view, width: OUT.mmOf(D), background: D.background, name }), 'pdf'],
      dxf: async (D) => [new Blob([OUT.dxf(D)], { type: 'image/vnd.dxf' }), 'dxf'],
    };

    const under = new Set();   // the kinds of file being made: one of each at a time
    async function saveAs(kind) {
      if (under.has(kind)) return;
      under.add(kind);
      const { name } = core.src;
      try {
        const [blob, end] = await FILES[kind](await ready(), name);
        save(blob, `${name}.${end}`);
      } catch (e) { core.fail(e); } finally { under.delete(kind); }
    }

    /* Into the clipboard, which must be asked for while the press is fresh:
       it is given the promise of what is to come. */
    async function copy(picture) {
      try {
        if (picture) await navigator.clipboard.write([new ClipboardItem({ 'image/png': ready().then(png) })]);
        else if (core.idle() || typeof ClipboardItem !== 'function') await navigator.clipboard.writeText(OUT.svg(await ready()));
        else await navigator.clipboard.write([new ClipboardItem({ 'text/plain': ready().then(D => new Blob([OUT.svg(D)], { type: 'text/plain' })) })]);
        core.setStatus(picture ? 'The picture is copied.' : 'The SVG is copied.');
      } catch (e) {
        if (e && e.expected) core.fail(e);
        else core.setStatus(`The browser did not let the page copy. ${picture ? 'Save the PNG' : 'Download the SVG'} instead.`, true);
      }
    }

    el.download.addEventListener('click', () => saveAs('svg'));
    for (const kind of ['png', 'pdf', 'dxf']) el[kind].addEventListener('click', () => saveAs(kind));
    el.copy.addEventListener('click', () => copy(false));
    el.copyPng.addEventListener('click', () => copy(true));
    if (typeof ClipboardItem !== 'function') el.copyPng.hidden = true;

    /* What can be saved now, and how large each file will be. */
    function enable() {
      const D = drawing(), poster = !!(core.src && (D || core.src.svgText));
      for (const b of [el.download, el.png, el.pdf, el.dxf, el.print, el.copy, el.copyPng]) b.disabled = !D;
      el.poster.disabled = !poster;
      el.saveAs.disabled = !D && !poster;
      showSize(!!typingFor && typingFor === core.src && document.activeElement === el.width);
    }

    el.saveMenu.addEventListener('beforetoggle', (e) => {
      const D = e.newState === 'open' && drawing();
      if (!D) return;
      const { w, h } = OUT.pixels(D), mm = OUT.mmOf(D), round = (v) => (v < 100 ? Math.round(v * 10) / 10 : Math.round(v));
      const page = `${round(mm)} × ${round(mm * (D.view[3] - D.view[1]) / (D.view[2] - D.view[0]))} mm`;
      el.png.dataset.hint = `${w} × ${h} px`;
      el.pdf.dataset.hint = page;
      el.dxf.dataset.hint = page;
    });

    // ── The printer ─────────────────────────────────────────────────────────

    // Safari's engine, known by the events only it has, prints 90 pixels to the
    // inch where there are 96, and with them every other length. It leaves out
    // what is placed on the window (position: fixed), takes no notice of which
    // way the sheet is to lie, and has the window's height for the sheet's.
    const SAFARI = typeof GestureEvent === 'function', SHEET = { wide: 190, high: 259 };   // mm: the least that A4 and Letter have within the margins

    /* The page prints the drawing alone, however it is asked to: by the menu
       or by the browser. At its size, where that is one paper has, or as large
       as the sheet, which is laid the way the drawing lies. */
    function layPrint() {
      const D = drawing();
      el.printBox.textContent = '';
      document.documentElement.classList.toggle('vz-printing', !!D);
      if (!D) return;
      const [x0, y0, x1, y1] = D.view, w = x1 - x0, h = y1 - y0;
      const s = document.createElementNS(SVG_NS, 'svg');
      s.setAttribute('viewBox', `${x0} ${y0} ${w} ${h}`);
      const sized = D.unit !== 'px';
      if (SAFARI) {
        const most = (w > h ? SHEET.wide : SHEET.high) * w / h, wide = sized ? Math.min(most, OUT.mmOf(D)) : most;
        s.style.width = `min(100%, ${wide * 90 / 96}mm)`;
        s.style.height = 'auto';
      } else if (sized) { s.style.width = `${D.width}${D.unit}`; s.style.height = `${OUT.heightOf(D)}${D.unit}`; } else { s.style.width = '100%'; s.style.height = '100%'; }
      el.printBox.classList.toggle('vz-print-flow', SAFARI);
      for (const l of D.layers) {
        const p = document.createElementNS(SVG_NS, 'path');
        p.setAttribute('fill', l.color);
        p.setAttribute('d', l.d);
        s.appendChild(p);
      }
      const sheet = document.createElement('style');
      sheet.textContent = `@page { size: ${w > h ? 'landscape' : 'portrait'}; }`;
      el.printBox.append(sheet, s);
    }
    window.addEventListener('beforeprint', layPrint);
    window.addEventListener('afterprint', () => { el.printBox.textContent = ''; document.documentElement.classList.remove('vz-printing'); });
    el.print.addEventListener('click', async () => { try { await ready(); window.print(); } catch (e) { core.fail(e); } });

    // ── The poster ──────────────────────────────────────────────────────────

    /* The drawing printed large over many sheets of paper, to cut and glue
       together. vectorize-poster.js lays the sheets out and writes the PDF;
       here are its dialog, and the picture of the poster with its sheets. An
       SVG file can go on the poster as it is, in its own vectors and colours,
       or as traced. */
    const LEFT_OUT = {
      text: 'text', pictures: 'pictures inside it', filters: 'filter effects', masks: 'masks',
      clipping: 'some clipping', patterns: 'pattern fills', paints: 'some fills', markers: 'some of the arrowheads',
    };
    let art = null;            // the traced drawing for the poster, and the result and colour it is of
    let from = 'trace';        // or 'svg': an SVG file as it is
    let making = false;
    let drawn = null;          // the art the dialog's picture has

    const options = () => ({ paper: settings.paper, orient: settings.orient, by: settings.posterBy, n: settings.posterN });
    const asFile = () => !!(core.src && core.src.svgText && from === 'svg');

    /* The drawing the poster is of, or null while there is none to print. */
    function posterDrawing() {
      const s = core.src, r = core.result;
      if (!s) return null;
      if (asFile()) return s.svgArt && s.svgArt.bounds ? s.svgArt : null;
      if (!r || !r.d) return null;
      if (!art || art.result !== r || art.color !== settings.color) {
        const list = layers();
        art = Object.assign(r.layers ? KVOT_POSTER.layersArt(list) : KVOT_POSTER.parse(r.d), { result: r, color: settings.color, layers: list });
      }
      return art.bounds ? art : null;
    }

    function openPoster() {
      const s = core.src;
      if (!s) return;
      from = s.svgText && !s.traceIt ? 'svg' : 'trace';
      el.ppFromRow.hidden = !s.svgText;
      el.ppFrom.value = from;
      el.ppMsg.textContent = '';
      el.pp.showModal();
      showPoster();
    }

    /* The SVG read for the poster, once a file, when first wanted. */
    async function readSvg() {
      const mine = core.src;
      mine.svgArt = { pending: true };
      let got;
      try {
        got = await KVOT_POSTER.fromSvg(mine.svgText);
        if (got.preview) got.previewUrl = URL.createObjectURL(new Blob([got.preview], { type: 'image/svg+xml' }));
      } catch (e) {
        got = { error: (e && e.message) || String(e) };
        if (typeof reportFailure === 'function' && !/could not be read/.test(got.error)) reportFailure('vectorize', e);
      }
      if (mine !== core.src) {
        if (got.previewUrl) URL.revokeObjectURL(got.previewUrl);
        return;
      }
      mine.svgArt = got;
      if (el.pp.open) showPoster();
    }

    const listed = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

    /* What printing the SVG as it is leaves out, or why it cannot. */
    function svgNote(a) {
      if (!a || a.pending) return '';
      if (a.error) return `${a.error} “The traced drawing” can still be printed.`;
      if (!a.bounds) return 'Nothing in this SVG has a fill or a stroke to print. “The traced drawing” can still be printed.';
      const out = a.notes.filter(k => LEFT_OUT[k]).map(k => LEFT_OUT[k]);
      let s = out.length ? `Left out of the poster: ${listed(out)}.` : '';
      if (a.notes.includes('text')) s += ' To keep text, turn it into outlines (paths) in the program that made the SVG.';
      if (a.notes.includes('gradients')) s += ' Gradients are printed as one colour each.';
      return s.trim();
    }

    /* The dialog as the settings stand; `typing` is the box being typed in,
       which is left as it is. */
    function showPoster(typing) {
      const s = core.src;
      if (asFile() && !s.svgArt) readSvg();
      el.ppNote.textContent = asFile() ? svgNote(s.svgArt) : '';
      const a = posterDrawing();
      if (!a) {
        el.ppView.hidden = true;
        el.ppGo.disabled = true;
        el.ppSize.textContent = '';
        el.ppCount.textContent = asFile() ? (s.svgArt && s.svgArt.pending ? 'Reading the SVG…' : '')
          : core.idle() ? 'There is no traced drawing to print.' : 'The drawing is being traced…';
        return;
      }
      el.ppView.hidden = false;
      const L = KVOT_POSTER.layout(a.bounds, options());
      if (typing !== 'across') el.ppAcross.value = L.cols;
      if (typing !== 'down') el.ppDown.value = L.rows;
      el.ppPaper.value = settings.paper;
      el.ppOrient.value = settings.orient;
      el.ppSize.textContent = `${Math.round(L.FW / 10)} × ${Math.round(L.FH / 10)} cm`;
      const tooMany = L.sheets > KVOT_POSTER.MAX_SHEETS;
      el.ppCount.textContent = tooMany
        ? `${L.sheets.toLocaleString('en')} sheets of ${L.paper}, more than the ${KVOT_POSTER.MAX_SHEETS} a poster can have. Choose fewer.`
        : L.sheets === 1 ? `One sheet of ${L.paper}, with the drawing as large as it takes.`
          : `${L.cols} × ${L.rows} = ${L.sheets} sheets of ${L.paper}, and a first page on putting them together.`;
      el.ppHow.textContent = L.sheets === 1 ? 'Print it at 100 % (“Actual size”), not “Fit to page”.'
        : 'Print it one-sided at 100 % (“Actual size”), not “Fit to page”; the first page has a 10 cm bar to check by.';
      el.ppGo.disabled = tooMany || making;
      drawPoster(L, a);
    }

    /* The finished poster in millimetres: the paper, the drawing on it, the
       seams where one sheet's cut edge lies on the next, and the sheets'
       names where they are large enough to read. */
    function drawPoster(L, a) {
      const pad = Math.max(L.FW, L.FH) * 0.02, vw = L.FW + 2 * pad, vh = L.FH + 2 * pad;
      const set = (node, attrs) => { for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v); };
      el.ppSvg.setAttribute('viewBox', `${L.fx0 - pad} ${L.fy0 - pad} ${vw} ${vh}`);
      el.ppSvg.style.aspectRatio = `${vw} / ${vh}`;
      set(el.ppBg, { x: L.fx0, y: L.fy0, width: L.FW, height: L.FH });
      if (a.layers) {
        el.ppImg.setAttribute('display', 'none');
        if (drawn !== a) {
          el.ppArt.replaceChildren(...a.layers.map(l => { const p = document.createElementNS(SVG_NS, 'path'); set(p, { d: l.d, fill: l.color }); return p; }));
          drawn = a;
        }
        const b = a.bounds;
        set(el.ppArt, { transform: `translate(${L.ox} ${L.oy}) scale(${L.s}) translate(${-b.x0} ${-b.y0})` });
        el.ppArt.removeAttribute('display');
      } else {
        // The SVG as it will be printed: its shapes as read, not the file.
        el.ppArt.setAttribute('display', 'none');
        set(el.ppImg, { href: a.previewUrl || '', x: L.ox, y: L.oy, width: L.dw, height: L.dh });
        el.ppImg.removeAttribute('display');
      }
      const grid = el.ppGrid;
      grid.textContent = '';
      const add = (tag, attrs, text) => {
        const e = document.createElementNS(SVG_NS, tag);
        set(e, attrs);
        if (text) e.textContent = text;
        grid.appendChild(e);
      };
      const cut = KVOT_POSTER.CUT_IN;
      for (let c = 1; c < L.cols; c++) add('line', { class: 'vz-pp-seam', x1: c * L.sx - cut, y1: L.fy0, x2: c * L.sx - cut, y2: L.fy0 + L.FH });
      for (let r = 1; r < L.rows; r++) add('line', { class: 'vz-pp-seam', x1: L.fx0, y1: r * L.sy - cut, x2: L.fx0 + L.FW, y2: r * L.sy - cut });
      const box = el.ppSvg.getBoundingClientRect();
      const pxPerMm = Math.min(box.width / vw, box.height / vh);
      const fs = Math.min(L.sx, L.sy) * 0.13;
      if (L.sheets > 1 && fs * pxPerMm >= 9) {
        for (let r = 0; r < L.rows; r++) {
          for (let c = 0; c < L.cols; c++) {
            const x = (c ? c * L.sx - cut : L.fx0) + fs * 0.45, y = (r ? r * L.sy - cut : L.fy0) + fs * 1.2;
            add('text', { class: 'vz-pp-name', x, y, 'font-size': fs }, KVOT_POSTER.sheetName(r, c));
          }
        }
      }
    }

    function posterNumber(which) {
      const input = which === 'across' ? el.ppAcross : el.ppDown;
      const v = +input.value;
      if (input.value === '' || !Number.isInteger(v) || v < 1 || v > POSTER_MAX) return;
      settings.posterBy = which;
      settings.posterN = v;
      core.saveSettings();
      showPoster(which);
    }

    el.poster.addEventListener('click', openPoster);
    el.ppFrom.addEventListener('change', () => { from = el.ppFrom.value; core.src.traceIt = from === 'trace'; showPoster(); });
    el.ppAcross.addEventListener('input', () => posterNumber('across'));
    el.ppDown.addEventListener('input', () => posterNumber('down'));
    // Leaving a box puts back the number the poster is made with.
    el.ppAcross.addEventListener('change', () => showPoster());
    el.ppDown.addEventListener('change', () => showPoster());
    el.ppPaper.addEventListener('change', () => { settings.paper = el.ppPaper.value; core.saveSettings(); showPoster(); });
    el.ppOrient.addEventListener('change', () => { settings.orient = el.ppOrient.value; core.saveSettings(); showPoster(); });
    el.ppClose.addEventListener('click', () => el.pp.close());
    el.ppCancel.addEventListener('click', () => el.pp.close());
    // A click on the shade round the dialog closes it too.
    el.pp.addEventListener('click', (e) => { if (e.target === el.pp) el.pp.close(); });

    el.ppGo.addEventListener('click', async () => {
      if (making) return;
      const { name } = core.src;
      making = true;
      el.ppGo.disabled = true;
      el.ppMsg.textContent = 'Making the PDF…';
      try {
        if (!asFile()) await traced();
        const a = posterDrawing();
        if (!a) throw expected('There is no traced drawing to print.');
        const L = KVOT_POSTER.layout(a.bounds, options()), pages = L.sheets > 1 ? L.sheets + 1 : 1;
        const blob = await KVOT_POSTER.build(Object.assign({ art: a, color: settings.color, name }, options()));
        save(blob, `${name}-poster-${L.cols}x${L.rows}-${L.paper}.pdf`);
        el.ppMsg.textContent = `Saved: ${pages} ${pages === 1 ? 'page' : 'pages'}, ${core.size(blob.size)}.`;
      } catch (e) {
        el.ppMsg.textContent = (e && e.message) || String(e);
        if (typeof reportFailure === 'function' && !(e && e.expected)) reportFailure('vectorize', e);
      } finally {
        making = false;
        if (el.pp.open) showPoster();
      }
    });

    return {
      drawing, enable, saveAs, layPrint,
      /* A new drawing, or none yet, or a new picture. */
      changed() { enable(); if (el.pp.open) showPoster(); },
      bytes() { const D = drawing(); return D ? OUT.svg(D).length : 0; },
    };
  }

  return { setup, readNumber, POSTER_MAX };
})();

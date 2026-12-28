/* ==========================================================================
   RTM.HTML, THE PAGE: A CHART AS A PICTURE

   The chart on a tab drawn anew for a report: in the light theme's colours on
   white, whatever theme the page has; at a size in centimetres, its type in
   points; its legend whole and no name cut (rtm-figure.js has the rules).
   Saved as SVG or PNG, or copied, by the tab's Export menu, or by the window
   Figure…, where the size and the rest are chosen beside the picture itself.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, Plotly, state, CHARTS, esc, infoRefresh, setStatus, typedNumber, saveState,
    // rtm-ui-charts.js
    printedText, setFormulas,
    // rtm-ui-export.js
    chartFile, saveBlob, saidSaved,
    // rtm-ui-panel.js
    openWindow,
  } = ui;

  // The face a picture is in: one that every computer has, or has another as wide in the place of.
  const FACE = 'Arial, Helvetica, "Liberation Sans", sans-serif';
  // A chart's own part of a picture, between its axes (RtmFigure.HIGH), is higher by this for each further one that stands under another.
  const HIGHER = 0.16;
  // Each of them is no lower than so many lines of type; and a figure is drawn this often at the most, to come to its size.
  const LINES = 8;
  const TURNS = 12;
  // How Plotly draws one: nothing in it to be pressed, and a surface sharp enough for paper.
  const STILL = { staticPlot: true, plotGlPixelRatio: 3 };
  // Words come no nearer to the picture's edge than this part of their size.
  const EDGE = 0.25;

  /*
    THE CHART AS IT STANDS ON ITS TAB -- the part of it zoomed in on, without
    the curves put out -- in the light theme's colours, for a figure of the
    width and the type size in `how`: a chart of many small ones has as many
    beside each other as there is room for. What draws the tab is asked for
    it once more, with nothing of it shown (Plotly.takes); null where the tab
    shows no chart, or, of a tab that need not have been opened (`unseen`),
    would show none.
  */
  function inLight(pane, how, unseen = false) {
    const { plot, draw } = CHARTS[pane];
    const gd = $(plot);
    if (!Plotly.there || !gd || (!unseen && (gd.hidden || !Plotly.asked(gd)))) return null;
    const { drawnIn, drawnWide } = state;
    state.drawnIn = 'light';
    state.drawnWide = RtmFigure.px(how.width) * (RtmFigure.PAGE_TYPE / typeOf(how));
    try { return Plotly.takes(draw).get(gd) || null; } finally { Object.assign(state, { drawnIn, drawnWide }); }
  }

  /** The size of a figure's type in px: a point is a 72nd of an inch. */
  const typeOf = (how) => RtmFigure.px(how.type * (RtmFigure.INCH / 72));

  /** How wide a text is in a picture, in px, by its size. */
  const ruler = document.createElement('canvas').getContext('2d');
  const wideAt = (size) => (text) => { ruler.font = `${size}px ${FACE}`; return ruler.measureText(text).width; };

  /**
   * The names written in a chart, as RtmFigure.apart reads them: in the fields of a map, each of which is to stay on its own
   * field, or at the ends of arrows (layout.meta.names), near which it is to stay. null where a chart has none such: the words
   * of a scale, or round a diagram, have their places.
   */
  function fieldsOf(box, frame) {
    const { xaxis, yaxis, annotations, meta } = box._fullLayout;
    const map = box.data.find((t) => t.type === 'heatmap');
    if (!(map || (meta && meta.names)) || !annotations || !annotations.length) return null;
    const nearest = (list, v) => list.reduce((best, x, i) => (Math.abs(x - v) < Math.abs(list[best] - v) ? i : best), 0);
    const fieldAt = (px, py) => map.z[nearest(map.y, yaxis.p2d(py - yaxis._offset))][nearest(map.x, xaxis.p2d(px - xaxis._offset))];
    const names = [...box.querySelectorAll('.annotation')].map((el) => {
      const at = Number(el.dataset.index);
      const a = annotations[at];
      if (a.xref !== 'x' || a.yref !== 'y' || a.showarrow || a.textangle % 90) return null;
      const r = el.getBoundingClientRect();
      const is = { l: r.left - frame.left, r: r.right - frame.left, t: r.top - frame.top, b: r.bottom - frame.top };
      const own = map && fieldAt(xaxis._offset + xaxis.d2p(a.x), yaxis._offset + yaxis.d2p(a.y));
      // On its field with some part of its middle line, as a name longer than its field is wide can be.
      const mine = map ? (b) => [0, 0.25, 0.5, 0.75, 1].some((part) => fieldAt(b.l + part * (b.r - b.l), (b.t + b.b) / 2) === own)
        : (b) => Math.abs(b.t - is.t) <= 3 * (is.b - is.t);
      return { at, box: is, mine };
    }).filter(Boolean);
    return names.length ? { names, frame: { l: xaxis._offset, r: xaxis._offset + xaxis._length, t: yaxis._offset, b: yaxis._offset + yaxis._length } } : null;
  }

  /**
   * Whether any two of these texts lie over one another, by more than the space above and below their letters: [its box, its
   * size, 'x' or 'y' where it is a number along such an axis]. The numbers where two axes meet are read well enough.
   */
  const overOneAnother = (texts) => texts.some(([a, size, along], i) => texts.slice(i + 1).some(([b, other, across]) => !(along && across && along !== across)
    && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.35 * Math.min(size, other)));

  /** Where a chart of flows has its places, in columns from the left: { l, r, names }, which names stand at it. null for any other chart. */
  function columnsOf(box) {
    const columns = new Map();
    for (const el of box.querySelectorAll('.sankey-node')) {
      const { left, right } = el.querySelector('.node-rect').getBoundingClientRect();
      const at = Math.round(left);
      if (!columns.has(at)) columns.set(at, { l: left, r: right, names: [] });
      // (Plotly puts an empty letter before and after what it raises or lowers.)
      columns.get(at).names.push(el.querySelector('.node-label').textContent.replace(/\u200b/g, ''));
    }
    return columns.size ? [...columns.values()].sort((a, b) => a.l - b.l) : null;
  }

  /** How a figure of type `size` px has come out in its box, as RtmFigure.fitted reads it. */
  function seenOf(box, size) {
    const full = box._fullLayout;
    const axes = {};
    for (const a of Object.keys(full).filter((k) => /^[xy]axis\d*$/.test(k))) {
      const { type, range, _length: length, _categories: names } = full[a];
      axes[a] = { length, log: type === 'log' ? [Math.min(...range), Math.max(...range)] : null, names: type === 'category' ? names : null };
    }
    const frame = box.querySelector('.main-svg').getBoundingClientRect();
    const title = box.querySelector('.gtitle');
    const top = title && title.textContent ? title.getBoundingClientRect().bottom : frame.top;
    const past = { l: 0, r: 0, t: 0, b: 0 };
    const upright = [];
    for (const el of box.querySelectorAll('.main-svg text')) {
      const r = el.getBoundingClientRect();
      // The numbers along contours stand as the contours do, and have a place each of the library's own choosing.
      if (!r.width || el.closest('.contourlabels')) continue;
      const { a, b } = el.getScreenCTM();
      const [, along = ''] = /(?:^| )([xy])\d*tick\b/.exec(el.parentNode.getAttribute('class') || '') || [];
      if (Math.abs(a * b) < 1e-3) upright.push([r, parseFloat(getComputedStyle(el).fontSize), along]);
      // What is written in the chart is cut at its frame, and a legend has a rule of its own.
      if (el === title || el.closest('.textpoint, .legend')) continue;
      const near = EDGE * size;
      past.l = Math.max(past.l, frame.left + near - r.left);
      past.r = Math.max(past.r, r.right + near - frame.right);
      past.t = Math.max(past.t, top - r.top);
      past.b = Math.max(past.b, r.bottom + near - frame.bottom);
    }
    const legend = box.querySelector('.legend') && full.legend ? { height: full.legend._height, shown: full.legend._effHeight } : null;
    return { size: { ...full._size }, past, axes, legend, fields: fieldsOf(box, frame), columns: columnsOf(box), over: overOneAnother(upright) };
  }

  /**
   * A chart drawn as a figure, `how` as it is chosen (RtmFigure.CHOICES): { svg, width, height, short }, the size in px -- as
   * chosen, not to the whole px it is drawn in -- and `short`, what there was no room for (RtmFigure.fitted). `title` is its
   * words, or ''; `rows`, how high the chart's own part is on its tab where that goes by the rows drawn in it, or 0. It is drawn
   * in a box beside the page, as often as it takes for everything round the chart to have its room. All of it is done when this
   * returns, as printing asks of it.
   */
  function drawn(chart, how, title = '', rows = 0) {
    const P = Plotly.itself;
    const type = typeOf(how);
    const width = Math.round(RtmFigure.px(how.width));
    const given = how.height === null ? 0 : Math.round(RtmFigure.px(how.height));
    const n = RtmFigure.storeys(chart.layout);
    const k = type / RtmFigure.PAGE_TYPE;
    const { byWidth, least = 0 } = chart.layout.meta || {};
    const area = rows && !byWidth ? rows * k : Math.max(width * (RtmFigure.HIGH + HIGHER * (n - 1)), n * LINES * type, least * k);
    const over = title ? RtmFigure.wrapped(title, width - 2 * type, wideAt(type * RtmFigure.TITLE)) : '';
    const spaced = { ...chart, layout: RtmFigure.spaced(chart.layout, given ? given * 0.75 : area, type) };
    let fig = RtmFigure.laid(spaced, { width, height: given || Math.round(area * 1.4), type, face: FACE, legend: how.legend, title: over });
    const box = document.createElement('div');
    box.style.cssText = 'position: absolute; left: -20000px; top: 0;';
    document.body.append(box);
    // The site gives a chart's letters the page's own face, and Plotly measures them in it (kvot.css): both in the picture's here.
    const tester = $('js-plotly-tester');
    for (const el of [box, tester]) if (el) el.style.setProperty('--font-sans', FACE);
    const drawings = [];
    try {
      let short = '';
      for (let turn = 1; turn <= TURNS; turn++) {
        // The places of a chart of flows glide from where they were to where they are to be, for half a second, unless it is drawn anew.
        const draw = fig.data.some((t) => t.type === 'sankey') ? P.newPlot : P.react;
        drawings.push(draw(box, fig.data.map(RtmFigure.coarse), fig.layout, STILL));
        const next = RtmFigure.fitted(fig, seenOf(box, type), { given, area, type, wide: wideAt, late: turn > TURNS / 2 });
        ({ short } = next);
        if (!next.chart || turn === TURNS) break;
        fig = next.chart;
      }
      if (fig.data.some((t) => RtmFigure.coarse(t) !== t)) drawings.push(P.react(box, fig.data, fig.layout, STILL));
      const wide = RtmFigure.px(how.width);
      const high = how.height === null ? fig.layout.height * (wide / width) : RtmFigure.px(how.height);
      return { svg: RtmFigure.sized(P.Snapshot.toSVG(box, 'svg', 1), wide, high), width: wide, height: high, short };
    } finally {
      box.remove();
      if (tester) tester.style.removeProperty('--font-sans');
      // The library is told of the box's end when it is through with what it has been given there: a moment after it is drawn.
      Promise.allSettled(drawings).then(() => P.purge(box));
    }
  }

  /** How high a chart whose rows say its height (boxHeight; a batch's own) has its own part on its tab, in px; 0 for any other. */
  const rowsOf = (pane) => {
    const gd = $(CHARTS[pane].plot);
    return (gd.classList.contains('by-rows') || gd.style.height) && gd._fullLayout ? gd._fullLayout._size.h : 0;
  };

  /**
   * A figure as a PNG file, `dpi` dots to an inch, a blob. More dots than the browser has room to draw in come out as none,
   * and that is an error, in words.
   */
  async function pngOf({ svg, width, height }, dpi) {
    const w = RtmFigure.dots(width, dpi);
    const h = RtmFigure.dots(height, dpi);
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const g = canvas.getContext('2d');
      const paint = () => {
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, w, h);
        g.drawImage(img, 0, 0, w, h);
      };
      if (g) paint();
      // The colours of a map are a picture in the picture, which Safari may not have read when it says that the whole is there.
      if (g && /<image\b/.test(svg)) { await new Promise((done) => { setTimeout(done, 60); }); paint(); }
      const there = g && g.getImageData(w - 1, h - 1, 1, 1).data[3] === 255;
      const blob = there ? await new Promise((done) => { canvas.toBlob(done, 'image/png'); }) : null;
      if (!blob) {
        throw new Error(`${RtmLook.count(w)} × ${RtmLook.count(h)} dots are more than this browser can draw. `
          + 'Choose fewer dots per inch, or save it as SVG.');
      }
      return new Blob([RtmFigure.withDpi(new Uint8Array(await blob.arrayBuffer()), dpi)], { type: 'image/png' });
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  const CUT = { legend: 'At this size the legend has no room and is cut.', chart: 'At this size there is next to no room for the chart itself.',
    words: 'At this size some of its words lie over each other: a greater width or a smaller type gives them room.' };
  const NO_COPY = 'This browser does not let a page copy a picture: save it as PNG instead.';
  /**
   * A figure saved as `as`, svg or png, or copied: { said, tone }, what came of it, or null where the reader called it off.
   * Copying is asked for while the press is still being answered, the picture to follow, as the browsers want it.
   */
  async function handOver(fig, as, dpi, name) {
    try {
      if (as === 'copy') {
        if (!navigator.clipboard || !navigator.clipboard.write || typeof ClipboardItem === 'undefined') return { said: NO_COPY, tone: 'error' };
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngOf(fig, dpi) })]);
        return { said: 'The picture is copied: paste it into a document.', tone: 'ok' };
      }
      const blob = as === 'svg' ? new Blob([fig.svg], { type: 'image/svg+xml' }) : await pngOf(fig, dpi);
      const saved = await saveBlob(blob, `${name}.${as}`);
      return saved ? { said: saved.asked ? `Saved as ${saved.name}.` : `${saved.name} is with your downloads.`, tone: 'ok', saved } : null;
    } catch (e) {
      const why = e && e.name === 'NotAllowedError' ? NO_COPY : `The picture could not be ${as === 'copy' ? 'copied' : 'made'}: ${e.message}`;
      return { said: why, tone: 'error' };
    }
  }

  /** The words of a figure's title as they are drawn: the formulas in them as the chart has them; a batch's, its table's headings, as typed. */
  const inPrint = (pane, words) => (CHARTS[pane].ofBatch ? words : printedText(words));

  /** The chart of a tab with its names as the model writes them, whether the tab has been opened or not; null where it would show none. */
  const typedChart = (pane) => (Plotly.there ? Plotly.takes(CHARTS[pane].draw, true).get($(CHARTS[pane].plot)) || null : null);
  /** The same as a figure for a report: { svg, width, height, short }, as `drawn` gives it. */
  function figureOf(pane, how) {
    const chart = inLight(pane, how, true);
    return chart ? drawn(chart, how, '', rowsOf(pane)) : null;
  }

  const EMPTY = 'Draw something first: the chart is empty.';
  /**
   * Why a chart could not be drawn, in words: a surface is drawn by the graphics card, which a browser may not let a page use;
   * and an axis that is left no length at all stops the library.
   */
  const whyNot = (e) => (/webgl|static canvas/i.test(e.message) ? 'this browser cannot draw a surface (it has no WebGL); as a map or as contours it can.'
    : /axis scaling/i.test(e.message) ? 'at this size its words leave no room for the chart itself.' : e.message);
  /** The chart of a tab as a picture, by the choices last made in the window Figure…: saved as `as`, svg or png, or copied. */
  async function savePicture(pane, as) {
    const how = state.figure;
    let fig;
    try {
      const chart = inLight(pane, how);
      if (!chart) { setStatus(EMPTY, 'error'); return; }
      fig = drawn(chart, how, how.title ? inPrint(pane, RtmFigure.said(chart)) : '', rowsOf(pane));
    } catch (e) {
      setStatus(`The picture could not be made: ${whyNot(e)}`, 'error');
      return;
    }
    const out = await handOver(fig, as, how.dpi, chartFile(pane));
    if (!out) return;
    if (fig.short && out.tone === 'ok') setStatus(`${out.said} ${CUT[fig.short]} Export > Figure… has its size and its type.`, 'warn');
    else if (out.saved) saidSaved(out.saved);
    else setStatus(out.said, out.tone);
  }

  /*
    THE WINDOW FIGURE…: the figure of the chart it was opened from, beside
    what can be chosen of it, drawn again as each is typed or pressed. The
    picture in it is the very file that is saved. What is chosen is kept, for
    the next figure and for SVG, PNG and Copy the picture in the menus; the
    title's own words are of the one chart, and are not.
  */
  const FIELDS = [
    ['width', 'rtmFigureWidth', 'The width', 'cm'],
    ['height', 'rtmFigureHeight', 'The height', 'cm, or empty'],
    ['type', 'rtmFigureType', 'The type size', 'points'],
    ['dpi', 'rtmFigureDpi', 'A PNG', 'dots per inch'],
  ];
  const BUTTONS = ['rtmFigureCopy', 'rtmFigureSvg', 'rtmFigurePng'];
  // The figure in the window: of which tab, the chart, what is drawn of it, and the address its picture is shown at.
  const open = { pane: '', chart: null, rows: 0, fig: null, url: '', timer: 0 };

  function say(text, tone = '') {
    const el = $('rtmFigureSaid');
    el.textContent = text;
    el.classList.toggle('error', tone === 'error');
    el.classList.toggle('warn', tone === 'warn');
  }

  /** What the window's fields hold: the choices, and what is wrong with the first that cannot be one, or ''. */
  function chosenNow() {
    const how = { ...state.figure, legend: $('rtmFigureLegend').value, title: $('rtmFigureTitled').checked };
    let wrong = '';
    for (const [what, id, word, unit] of FIELDS) {
      const text = $(id).value.trim();
      const v = what === 'height' && !text ? null : text ? typedNumber(text) : NaN;
      const [lo, hi] = RtmFigure.LIMITS[what];
      const fits = v === null || (v >= lo && v <= hi);
      $(id).setAttribute('aria-invalid', String(!fits));
      if (fits) how[what] = v;
      else if (!wrong) wrong = `${word} is a number from ${RtmLook.count(lo)} to ${RtmLook.count(hi)} ${unit}.`;
    }
    return { how, wrong };
  }

  /** The figure drawn as it is chosen, and shown; where a field holds no such number, the last one stands and there is nothing to save. */
  function drawFigure() {
    clearTimeout(open.timer);
    open.timer = 0;
    const { how, wrong } = chosenNow();
    for (const b of document.querySelectorAll('#rtmFigure [data-cm]')) b.setAttribute('aria-pressed', String(!wrong && Number(b.dataset.cm) === how.width));
    $('rtmFigureWordsRow').hidden = !how.title;
    for (const id of BUTTONS) $(id).disabled = !!wrong;
    if (wrong) { open.fig = null; say(wrong, 'error'); return; }
    state.figure = how;
    saveState();
    // The tabs' (i) say how large a picture is.
    infoRefresh();
    let fig;
    try {
      // One of many small charts has as many beside each other as this width has room for.
      if ((open.chart.layout.meta || {}).byWidth) open.chart = inLight(open.pane, how) || open.chart;
      fig = drawn(open.chart, how, how.title ? inPrint(open.pane, $('rtmFigureWords').value.trim()) : '', open.rows);
    } catch (e) {
      open.fig = null;
      for (const id of BUTTONS) $(id).disabled = true;
      say(`The figure could not be drawn: ${whyNot(e)}`, 'error');
      return;
    }
    open.fig = fig;
    const was = open.url;
    open.url = URL.createObjectURL(new Blob([fig.svg], { type: 'image/svg+xml' }));
    $('rtmFigurePicture').src = open.url;
    if (was) URL.revokeObjectURL(was);
    const inCm = (v) => String(Number(RtmFigure.cm(v).toFixed(1)));
    const inDots = (v) => RtmLook.count(RtmFigure.dots(v, how.dpi));
    say(`${inCm(fig.width)} × ${inCm(fig.height)} cm; as PNG ${inDots(fig.width)} × ${inDots(fig.height)} dots.${
      fig.short ? ` ${CUT[fig.short]}` : ''}`, fig.short ? 'warn' : '');
  }

  function openFigure(pane) {
    const how = state.figure;
    const chart = inLight(pane, how);
    if (!chart) { setStatus(EMPTY, 'error'); return; }
    Object.assign(open, { pane, chart, rows: rowsOf(pane), fig: null });
    for (const [what, id] of FIELDS) $(id).value = how[what] === null ? '' : String(how[what]);
    const legends = $('rtmFigureLegend');
    if (!legends.options.length) legends.innerHTML = Object.entries(RtmFigure.LEGENDS).map(([v, word]) => `<option value="${esc(v)}">${esc(word)}</option>`).join('');
    legends.value = how.legend;
    // A chart with one curve, or a map, has none to place.
    legends.disabled = !RtmFigure.named(chart);
    $('rtmFigureTitled').checked = how.title;
    $('rtmFigureWords').value = RtmFigure.said(chart);
    $('rtmFigureFormulas').checked = state.formulas;
    // A batch's names are its table's headings, not formulas of the model.
    $('rtmFigureFormulas').parentElement.hidden = !!CHARTS[pane].ofBatch;
    $('rtmFigurePicture').alt = `The figure: ${RtmFigure.said(chart)}`;
    openWindow('rtmFigure');
    drawFigure();
  }

  /** Something typed: drawn a moment after the last key, so that a number is typed to its end. */
  function figureSoon() {
    clearTimeout(open.timer);
    open.timer = setTimeout(drawFigure, 350);
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'rtm:figure': (ev, el) => {
      if (!state.result && CHARTS[el.dataset.pane].ofRun) { setStatus('Run the model first: there is nothing to draw yet.', 'error'); return; }
      openFigure(el.dataset.pane);
    },
    'rtm:figureTyped': (ev) => { if (ev.target.matches('input[type="text"]')) figureSoon(); },
    'rtm:figureChosen': (ev) => {
      if (ev.target.id === 'rtmFigureFormulas') {
        setFormulas(ev.target.checked);
        open.chart = inLight(open.pane, state.figure) || open.chart;
      } else if (ev.target.matches('input[type="text"]') && !open.timer) return;
      drawFigure();
    },
    'rtm:figureWidth': (ev, el) => { $('rtmFigureWidth').value = el.dataset.cm; drawFigure(); },
    'rtm:figureSave': async (ev, el) => {
      if (open.timer) drawFigure();
      if (!open.fig) return;
      const { fig, pane } = open;
      const before = $('rtmStatus').textContent;
      const out = await handOver(fig, el.dataset.as, state.figure.dpi, chartFile(pane));
      const told = $('rtmStatus').textContent;
      if (out) say(out.said, out.tone === 'ok' ? '' : out.tone);
      // A file that could not be written is said on the status line, behind the window: here too.
      else if (told !== before) say(told, 'error');
    },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    savePicture, typedChart, figureOf, whyNot,
  });
}(RtmUI));

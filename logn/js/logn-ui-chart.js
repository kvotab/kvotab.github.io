/* ==========================================================================
   logn.html: THE CHART ON THE PAGE

   Draws what logn-chart.js works out, on the screen and as a picture; reads
   the curves off at the pointer, a finger or the arrow keys; and keeps the
   chart's own settings, whose percentiles are checked together. Plotly
   comes from its own address and may be later than the page, or not come:
   the rest of the page does without it.
   ========================================================================== */
(function (root) {
  'use strict';

  const M = root.LognModel, N = root.LognNumber, C = root.LognChart, T = root.LognTable, P = root.LognParts;
  const { byId, el } = P;

  /* A picture is for a document, so it is on white whatever the page is. */
  const PAPER = Object.freeze({ paper: '#ffffff', grid: '#dbe0e6', ink: '#161b22', quiet: '#454e59', data: 'rgba(96,96,96,.25)', font: 'Arial, Helvetica, sans-serif' });
  const PICTURE = Object.freeze({ width: 900, height: 560 });

  /* The percentiles of the chart's settings, each with its field. */
  const PERCENTS = { min: 'pct-min', max: 'pct-max', from: 'band-from', to: 'band-to', at: 'line-at' };
  const TICKS = { band: 'band-on', line: 'line-on', raw: 'raw-on' };
  const OWN = [...Object.keys(PERCENTS), ...Object.keys(TICKS)];

  /** @param {Object} page  what logn-ui.js hands its parts */
  function lognChartView(page) {
    const { settings } = page;
    const frame = byId('chart-frame'), chart = byId('chart'), readout = byId('readout'), cross = byId('cross'), empty = byId('chart-empty');

    /* ---- The settings --------------------------------------------------------- */

    /** The chart's percentiles as numbers, NaN for one that is none. */
    function limitsOf(s) {
      const number = (key) => { const got = N.read(s[key], 'percent'); return got.state === 'number' ? got.value : NaN; };
      return { min: number('min'), max: number('max'), band: s.band, from: number('from'), to: number('to'), line: s.line, at: number('at') };
    }

    /** What is wrong with them, and the settings it is in; the band and the
        line are only looked at while they are drawn. */
    function problemOf({ min, max, band, from, to, line, at }) {
      const P_ = (v) => `P${page.exact(v)}`;
      if (!(min > 0 && max < 100 && min < max)) return ['The range goes from a percentile above 0 to a higher one below 100.', ['min', 'max']];
      if (band && !(from >= min && to <= max && from < to)) return [`The band goes from one percentile to a higher one, both within the range, ${P_(min)} to ${P_(max)}.`, ['from', 'to']];
      if (line && !(at >= min && at <= max)) return [`The line stands at a percentile within the range, ${P_(min)} to ${P_(max)}.`, ['at']];
      return ['', []];
    }

    /* What is drawn is the last set that passed. */
    let limits = limitsOf(root.LognLink.SETTINGS);

    /** Check what the fields say, show what is wrong, and take it if nothing is. */
    function check() {
      const typed = limitsOf(settings), [message, wrong] = problemOf(typed);
      for (const [key, id] of Object.entries(PERCENTS)) byId(id).setAttribute('aria-invalid', String(wrong.includes(key)));
      for (const key of ['from', 'to']) byId(PERCENTS[key]).disabled = !settings.band;
      byId(PERCENTS.at).disabled = !settings.line;
      const box = byId('chart-warning');
      box.textContent = message;
      box.hidden = !message;
      if (!message) limits = typed;
      return !message;
    }

    /** The axis that is drawn: the probability plot has no linear one, and
        one that was chosen is there again with the other curves. */
    function drawAxis() {
      const plot = settings.curves === 'plot';
      byId('axis').querySelector('[value="linear"]').disabled = plot;
      byId('axis').value = plot && settings.axis === 'linear' ? 'log' : settings.axis;
    }

    /** The fields as the settings have them: after a link, or a new start. */
    function fill() {
      byId('curves').value = settings.curves;
      drawAxis();
      for (const [key, id] of Object.entries(PERCENTS)) byId(id).value = settings[key];
      for (const [key, id] of Object.entries(TICKS)) byId(id).checked = settings[key];
      limits = limitsOf(root.LognLink.SETTINGS);
      /* a wrong one is behind the button otherwise */
      if (!check()) openSettings(true);
    }

    function openSettings(open) {
      byId('chart-settings').hidden = !open;
      byId('chart-more').setAttribute('aria-expanded', String(open));
    }

    byId('axis').addEventListener('change', () => page.set('axis', byId('axis').value));
    byId('curves').addEventListener('change', () => { page.set('curves', byId('curves').value); drawAxis(); });
    byId('chart-more').addEventListener('click', () => { openSettings(byId('chart-settings').hidden); page.keep(); });
    for (const [key, id] of Object.entries(PERCENTS)) byId(id).addEventListener('input', () => { settings[key] = byId(id).value; check(); page.changed(); });
    for (const [key, id] of Object.entries(TICKS)) byId(id).addEventListener('change', () => { settings[key] = byId(id).checked; check(); page.changed(); });
    byId('chart-defaults').addEventListener('click', () => {
      for (const key of OWN) settings[key] = root.LognLink.SETTINGS[key];
      fill();
      page.changed();
    });

    /* ---- What is drawn ----------------------------------------------------------- */

    function screenTheme() {
      const css = getComputedStyle(document.documentElement), of = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
      return {
        paper: of('--bg-primary', '#ffffff'), grid: of('--border-color', '#dbe0e6'), ink: of('--text-primary', '#161b22'), quiet: of('--text-muted', '#5d6773'),
        data: page.dark() ? 'rgba(170,180,190,.26)' : 'rgba(96,96,96,.22)', font: of('--font-sans', 'sans-serif'),
      };
    }

    /** What logn-chart.js builds from: the distributions on show and the settings. */
    function options(theme, colours, size, more) {
      const drawn = page.dists.filter((dist) => dist.visible && dist.shown.stats).map((dist) => {
        const { stats: { mu, sigma }, data } = dist.shown;
        if (data && !data.steps) data.steps = M.stepCdf(data.values, data.below);
        return { letter: dist.letter, name: page.name(dist), colour: colours[page.index(dist)], mu, sigma, data };
      });
      const { a, b } = page.shareLimits();
      return {
        drawn, axis: settings.axis, curves: settings.curves, raw: settings.raw, limits, unit: settings.unit, theme, ...size, ...more,
        marks: [a, b].filter((x) => x > 0).map((x) => ({ name: page.exact(x), x })),
      };
    }

    /* The options the chart on the screen was drawn from, or null where none is. */
    let drawn = null, listening = false;
    const sizeOf = () => ({ width: Math.round(frame.clientWidth), height: Math.round(frame.clientHeight) });

    function draw() {
      hide();
      byId('chart-frame').classList.toggle('is-tall', settings.curves === 'both');
      /* A closed section has no size, and Plotly would draw to it. */
      if (!byId('chart-details').open) return;
      const o = options(screenTheme(), C.COLOURS[page.dark() ? 'dark' : 'light'], sizeOf());
      drawLegend(o);
      const why = !o.drawn.length ? (page.dists.some((dist) => dist.shown.error) && !page.several() ? 'No lognormal fits these numbers, so there is none to draw.' : 'The chart is drawn once a distribution is given by two numbers.')
        : root.Plotly ? '' : plotlyFailed ? 'The chart is drawn by Plotly, a script that did not load. Everything else on the page works without it.' : 'The chart is on its way…';
      empty.textContent = why;
      empty.hidden = !why;
      /* Put out of sight and not taken down: Plotly draws in steps, and those
         still to come would find nothing. */
      chart.style.visibility = why ? 'hidden' : '';
      if (why) {
        drawn = null;
        frame.removeAttribute('tabindex');
        return;
      }
      const { data, layout } = C.build(o);
      /* a finger scrolls the page and reads the curves; a mouse can zoom */
      layout.dragmode = root.matchMedia('(pointer: coarse)').matches ? false : 'zoom';
      root.Plotly.react(chart, data, layout, { displaylogo: false, responsive: false, doubleClick: 'reset', modeBarButtonsToRemove: ['toImage', 'select2d', 'lasso2d', 'autoScale2d'] });
      if (!listening) { chart.on('plotly_relayout', relabel); listening = true; }
      drawn = o;
      relabel();
      frame.tabIndex = 0;
      chart.setAttribute('aria-label', describe(o));
    }

    /** The labels of a logarithmic axis for the part of it that is zoomed in on. */
    function relabel() {
      const { xaxis } = chart._fullLayout;
      if (xaxis.type !== 'log') return;
      const { tickvals, ticktext } = C.labelsAlong(xaxis.range, xaxis._length);
      if (String(ticktext) !== String(xaxis.ticktext)) root.Plotly.relayout(chart, { 'xaxis.tickvals': tickvals, 'xaxis.ticktext': ticktext });
    }

    /** The chart in a sentence, for a reader who cannot see it. */
    function describe({ drawn: list, curves }) {
      const what = { both: 'PDF and CDF', one: 'PDF and CDF', pdf: 'PDF', cdf: 'CDF', plot: 'Probability plot' }[curves];
      return `${what} of ${P.prose(list.map(({ name, mu, sigma }) => `${name}, median ${page.number(Math.exp(mu))}, 90 % from ${page.number(M.percentile(mu, sigma, 5))} to ${page.number(M.percentile(mu, sigma, 95))}`))}.`;
    }

    /** What the colours and the lines are, where there is more than one. */
    function drawLegend({ drawn: list, curves, raw }) {
      const keys = page.several() ? list.map(({ name, colour }) => el('span', { class: 'key', style: `--dist-colour:${colour}` }, el('span', { class: 'dot' }), name)) : [];
      const line = (kind, text, colour) => el('span', { class: 'key', style: colour && `--dist-colour:${colour}` }, el('span', { class: `key-line ${kind}` }), text);
      if (curves === 'one' && list.length) keys.push(line('solid', 'PDF'), line('dotted', 'CDF'));
      /* drawn in grey for one distribution and in its colour among several */
      const fitted = raw ? list.filter(({ data }) => data) : [];
      if (fitted.length) keys.push(line(curves === 'plot' ? 'points' : curves === 'cdf' ? 'steps' : 'bars', 'data', fitted.length === 1 && (list.length > 1 || curves === 'plot') ? fitted[0].colour : null));
      const box = byId('legend');
      box.replaceChildren(...keys);
      box.hidden = !keys.length;
    }

    /* Plotly is given the chart's size, so it does not follow its box: it is
       drawn again when the box changes. In the next frame, since drawing in
       the observer's own callback would be a change it has to report again. */
    let frameAsked = 0;
    function resized() {
      cancelAnimationFrame(frameAsked);
      frameAsked = requestAnimationFrame(() => {
        const { width, height } = sizeOf();
        if (drawn && width && height && (width !== drawn.width || height !== drawn.height)) draw();
      });
    }
    new ResizeObserver(resized).observe(frame);
    byId('chart-details').addEventListener('toggle', () => { if (byId('chart-details').open) draw(); });

    let plotlyFailed = false;
    if (!root.Plotly) {
      byId('plotly').addEventListener('load', () => draw());
      byId('plotly').addEventListener('error', () => { plotlyFailed = true; draw(); });
    }

    /* ---- The values at one x --------------------------------------------------------- */

    let place = null;   // where along the x-axis the values are read, in pixels from its start

    function hide() {
      place = null;
      readout.hidden = cross.hidden = true;
    }

    /**
     * Show the values at a place on the x-axis: a line through the chart, a
     * dot on every curve, and the numbers beside them.
     *
     * @param {number} at  pixels from the start of the x-axis
     * @param {boolean} say  whether a screen reader is told, too
     */
    function show(at, say) {
      const full = drawn && chart._fullLayout;
      if (!full || !full.xaxis) return;
      const { xaxis, yaxis, yaxis2 } = full;
      place = Math.min(Math.max(at, 0), xaxis._length);
      const on = xaxis.p2l(place), linear = drawn.axis === 'linear' && drawn.curves !== 'plot', x = linear ? on : 10 ** on;
      const left = xaxis._offset + place, rows = C.at(drawn, x), { curves } = drawn, showPdf = curves !== 'cdf' && curves !== 'plot';

      const dots = [];
      const dot = (axis, y, colour) => {
        const down = axis.l2p(y);
        if (down >= 0 && down <= axis._length) dots.push(el('span', { class: 'cross-dot', style: `top:${axis._offset + down - full._size.t}px;--dist-colour:${colour}` }));
      };
      for (const { letter, percent, density, colour } of rows) {
        const { mu, sigma } = drawn.drawn.find((dist) => dist.letter === letter);
        if (curves === 'plot') { if (sigma > 0) dot(yaxis, (Math.log(x) - mu) / sigma, colour); continue; }
        if (showPdf && density !== undefined) dot(yaxis, density, colour);
        if (curves !== 'pdf') dot(curves === 'cdf' ? yaxis : yaxis2, percent / 100, colour);
      }
      cross.style.left = `${left}px`;
      cross.style.top = `${full._size.t}px`;
      cross.style.height = `${full._size.h}px`;
      cross.replaceChildren(...dots);

      const unit = page.unit(), share = (v) => `${M.format(v, 4)} %`, single = rows.length === 1;
      const lines = rows.flatMap(({ name, colour, percent, above, density }) => (single
        ? [['below', share(percent)], ['above', share(above)], ...(showPdf && density !== undefined ? [['PDF', M.format(density, 4)]] : [])]
        : [[name, `${share(percent)} below`, colour]]));
      const title = `x = ${M.format(x, 4)}${unit ? ` ${unit}` : ''}`;
      readout.replaceChildren(el('div', { class: 'readout-x', text: title }),
        ...lines.map(([name, text, colour]) => el('div', { class: 'readout-line' }, colour && el('span', { class: 'dot', style: `--dist-colour:${colour}` }), el('span', { class: 'readout-name', text: name }), el('span', { class: 'readout-value', text }))));
      readout.hidden = cross.hidden = false;
      /* on the side with more room, off the edge */
      const { width } = drawn, own = readout.offsetWidth, right = left + 12 + own <= width - 4;
      readout.style.left = `${Math.max(4, right ? left + 12 : left - 12 - own)}px`;
      readout.style.top = `${full._size.t + 6}px`;
      if (say) byId('readout-said').textContent = `${title}: ${lines.map(([name, text]) => `${name} ${text}`).join(', ')}`;
    }

    const alongAxis = (event) => {
      const full = drawn && chart._fullLayout;
      return full && full.xaxis ? event.clientX - chart.getBoundingClientRect().left - full.xaxis._offset : null;
    };
    const follow = (event) => {
      const at = alongAxis(event);
      if (at === null) return;
      /* the mouse with a button down draws the part to zoom in on */
      const { xaxis } = chart._fullLayout, onButtons = event.target.closest && event.target.closest('.modebar');
      if (onButtons || (event.pointerType === 'mouse' && (event.buttons || at < 0 || at > xaxis._length))) hide(); else show(at, false);
    };
    frame.addEventListener('pointermove', follow);
    frame.addEventListener('pointerdown', (event) => { if (event.pointerType === 'mouse') hide(); else follow(event); });
    frame.addEventListener('pointerleave', (event) => { if (event.pointerType === 'mouse') hide(); });
    /* what a finger has read stays until one goes down elsewhere */
    document.addEventListener('pointerdown', (event) => { if (!frame.contains(event.target)) hide(); }, true);
    frame.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || !drawn || event.target !== frame) return;
      const { _length: length } = chart._fullLayout.xaxis, step = length / (event.shiftKey ? 10 : 100), from = place === null ? length / 2 : place;
      const to = { ArrowRight: place === null ? from : from + step, ArrowLeft: place === null ? from : from - step, Home: 0, End: length }[event.key];
      if (event.key === 'Escape' && place !== null) hide();
      else if (to !== undefined) { event.preventDefault(); show(to, true); }
    });
    frame.addEventListener('blur', hide);

    /* ---- Saving --------------------------------------------------------------------------- */

    /** The chart as a picture: larger than the screen's, on white, with a legend. */
    async function picture(format) {
      const o = options(PAPER, C.COLOURS.light, PICTURE);
      const { data, layout } = C.build({ ...o, legend: o.drawn.length > 1 || (o.raw && o.drawn.some((dist) => dist.data)) });
      const got = await root.Plotly.toImage({ data, layout }, { format, ...PICTURE, scale: format === 'png' ? 2 : 1, imageDataOnly: true });
      return format === 'svg' ? new Blob([got], { type: 'image/svg+xml' }) : new Blob([Uint8Array.from(atob(got), (c) => c.charCodeAt(0))], { type: 'image/png' });
    }
    async function copyPicture() {
      try {
        /* the promise and not the picture: Safari has the clipboard only while the press lasts */
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture('png') })]);
        P.say('The picture is copied.');
      } catch (error) { P.say('The browser did not let the page copy the picture. Save it as PNG.'); }
    }
    function curvesTable() {
      const { header, rows } = C.table(options(PAPER, C.COLOURS.light, PICTURE));
      return [header, ...rows];
    }

    const nothing = () => !page.dists.some((dist) => dist.visible && dist.shown.stats), noPicture = () => nothing() || !root.Plotly;
    byId('chart-end').append(P.menu('Save', [
      { text: 'PNG', hint: 'a picture', run: async () => P.save('lognormal.png', await picture('png')), off: noPicture },
      { text: 'SVG', hint: 'a drawing', run: async () => P.save('lognormal.svg', await picture('svg')), off: noPicture },
      { text: 'Copy the picture', hint: 'for a document or a slide', run: copyPicture, off: () => noPicture() || !root.ClipboardItem },
      '-',
      { text: 'CSV', hint: 'the curves, as numbers', run: () => P.save('lognormal-curves.csv', T.csv(curvesTable(), settings.mark, root.kvotCsvCell), 'text/csv;charset=utf-8'), off: nothing },
      page.decimalComma(),
    ], 'save-chart'));

    return Object.freeze({ draw, fill, resized, openSettings });
  }

  root.lognChartView = lognChartView;
}(typeof self !== 'undefined' ? self : this));

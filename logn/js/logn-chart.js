/* ==========================================================================
   logn.html: THE CHART, AS WHAT PLOTLY IS GIVEN

   The curves, the data and the axes of the chart for a set of
   distributions and settings, what stands at one x of it, and the curves as
   a table. Nothing here looks at the page: the page hands in the
   distributions it draws, its settings and its colours, and draws what
   comes back (logn/js/logn-ui-chart.js), on the screen or as a picture.
   logn/tests/test-chart.mjs checks it under Node. It is LognChart in the
   browser.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root.LognModel);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LognChart = api;
}(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';

  /* Points along a curve, at even steps of z = (ln x − μ)/σ: even along the
     curve on a logarithmic axis, and close together where it bends on a
     linear one. */
  const POINTS = 320;
  /* With less spread than this a distribution is a line at its median. */
  const NO_SPREAD = 1e-9;

  /*
    The colour of each letter, A to H, on the light page and on the dark one.
    A letter keeps its colour whatever else comes and goes. Every one stands
    3:1 or more against its page, and two that follow each other are apart
    for readers who are colour-blind as well as for the others.
  */
  const COLOURS = Object.freeze({
    light: Object.freeze(['#d77501', '#1b5bb3', '#24a351', '#c23288', '#8b82ea', '#876e14', '#16a2ad', '#963f32']),
    dark: Object.freeze(['#dc8800', '#3474b8', '#3db862', '#be2b85', '#9a7af5', '#837200', '#2da4b0', '#b76863']),
  });

  /* Plotly reads a little markup in a name or a title: what a visitor typed
     is text. */
  const asText = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  /* The steps of a large data set that can be told apart on a screen: every
     one of the first and the last, where the tails are, and between them
     those a sixteen-hundredth of the height further up. */
  function thinned(steps) {
    if (steps.length <= 2000) return steps;
    let last = -1;
    return steps.filter(({ top }, i) => {
      if (i >= 200 && i < steps.length - 200 && top - last < 1 / 1600) return false;
      last = top;
      return true;
    });
  }

  /** '#d77501' at some opacity. */
  function withAlpha(colour, alpha) {
    const value = parseInt(String(colour).replace('#', ''), 16);
    return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},${alpha})`;
  }

  /**
   * @typedef {Object} Drawn  one distribution to draw
   * @property {string} letter
   * @property {string} name
   * @property {string} colour  '#rrggbb'
   * @property {number} mu
   * @property {number} sigma
   * @property {?{values: number[], below: number[]}} data
   *
   * @typedef {Object} Options
   * @property {Drawn[]} drawn
   * @property {'log'|'log10'|'linear'} axis  x on a logarithmic axis, log10 x, or x
   * @property {'both'|'one'|'pdf'|'cdf'|'plot'} curves  the PDF over the CDF,
   *   the two in one frame, either by itself, or the probability plot
   * @property {boolean} raw  whether the data are drawn
   * @property {{min: number, max: number, band: boolean, from: number, to: number,
   *   line: boolean, at: number}} limits  percentiles
   * @property {Array<{name: string, x: number}>} marks  the values the shares are taken at
   * @property {string} unit
   * @property {{paper: string, grid: string, ink: string, quiet: string, data: string, font: string}} theme
   * @property {number} width
   * @property {number} height
   * @property {?boolean} legend  whether the picture carries its own legend
   */

  /* A straight line on the probability plot is a lognormal only where x is
     on a logarithmic scale. */
  const axisOf = (options) => (options.curves === 'plot' && options.axis === 'linear' ? 'log' : options.axis);
  /* x as the axis has it. */
  const placed = (axis) => (axis === 'log10' ? Math.log10 : (x) => x);

  /** The range of x: from the least of the chart's lowest percentiles to the
      greatest of its highest, and out to the data. A linear axis starts at 0
      where that is close by. */
  function rangeOf(options) {
    const { drawn, limits, raw } = options;
    let from = Infinity, to = 0;
    for (const { mu, sigma, data } of drawn) {
      from = Math.min(from, M.percentile(mu, sigma, limits.min));
      to = Math.max(to, M.percentile(mu, sigma, limits.max));
      if (raw && data) for (const { x } of [data.steps[0], data.steps[data.steps.length - 1]]) { from = Math.min(from, x); to = Math.max(to, x); }
    }
    /* as far as a double goes, with some room */
    [from, to] = [from, to].map((x) => Math.min(1e300, Math.max(1e-300, x)));
    /* no spread anywhere: some room either side of the line */
    if (!(to > from * (1 + 1e-9))) { from /= 1.25; to *= 1.25; }
    return [axisOf(options) === 'linear' && from < to / 10 ? 0 : from, to];
  }

  /* The density of what is on the axis: of log10 x on either logarithmic
     one, of x on the linear one. */
  function densityOn(axis, mu, sigma, x) {
    if (!(x > 0)) return 0;
    return axis === 'linear' ? M.lognpdf(mu, sigma, x) : M.normpdf(mu / Math.LN10, sigma / Math.LN10, Math.log10(x));
  }

  /* The z of a curve's points, across the whole axis: evenly where the
     distribution is, the axis's ends, and `edges` exactly. */
  function curveZ({ mu, sigma }, [from, to], edges) {
    const lo = (Math.log(from) - mu) / sigma, hi = (Math.log(to) - mu) / sigma;
    const a = Math.max(lo, -9), b = Math.min(hi, 9);
    const z = [lo, hi, ...edges.filter((e) => e > lo && e < hi)];
    if (b > a) for (let i = 0; i <= POINTS; i++) z.push(a + (b - a) * i / POINTS);
    return z.sort((p, q) => p - q).filter((v, i, all) => i === 0 || v > all[i - 1]);
  }

  /* The data's bars: as many of equal width as the square root of their
     number, five at least and fifty at most, from the least value to the
     greatest; scaled so that they and the values below a limit are one
     together. */
  function histogram({ values, below }, axis) {
    const at = values.map(axis === 'linear' ? (x) => x : Math.log10);
    let least = Infinity, greatest = -Infinity;
    for (const v of at) { if (v < least) least = v; if (v > greatest) greatest = v; }
    if (!(greatest > least)) return [];
    const bins = Math.min(50, Math.max(5, Math.round(Math.sqrt(values.length)))), width = (greatest - least) / bins;
    const counts = new Array(bins).fill(0);
    for (const v of at) counts[Math.min(bins - 1, Math.floor((v - least) / width))]++;
    const all = values.length + below.length;
    return counts.map((count, i) => ({ from: least + i * width, to: least + (i + 1) * width, height: count / (all * width) }));
  }

  /* The percentiles the probability plot has lines at. */
  const PROBABILITIES = [0.001, 0.01, 0.1, 1, 5, 10, 25, 50, 75, 90, 95, 99, 99.9, 99.99, 99.999];

  /* What a label under the axis takes, in pixels: its characters, a blank
     before the next, and the margin its right half has at the axis's end. */
  const CHARACTER = 6.6, BLANK = 8, END = 16;

  /**
   * The labels of a logarithmic axis: the most that have room. The numbers
   * are as the results write them, and one way along the whole axis: out from
   * 0.0001 to under a million, and otherwise as 2e-5. A long axis has its
   * decades alone, as powers of ten.
   *
   * @param {number[]} range  the axis's two ends, as log10 x
   * @param {number} pixels  its length
   * @returns {{tickvals: number[], ticktext: string[]}}
   */
  function labelsAlong([lo, hi], pixels) {
    const decades = hi - lo, wide = pixels / decades, out = lo >= -4 && hi < 6;
    const write = (x) => (out ? M.format(x, 12) : x.toExponential());
    const given = (labels) => ({ tickvals: labels.map(({ x }) => x), ticktext: labels.map(({ text }) => text) });
    let alone = null;
    for (const values of labelValues(lo, hi, pixels, out)) {
      const labels = values.map((x) => ({ x, at: Math.log10(x), text: write(x) }))
        .filter(({ at, text }) => at >= lo && at <= hi && (hi - at) * wide + END >= CHARACTER * text.length / 2);
      const room = labels.every(({ at, text }, i) => !i || (at - labels[i - 1].at) * wide >= CHARACTER * (text.length + labels[i - 1].text.length) / 2 + BLANK);
      if (room && labels.length > 1) return given(labels);
      if (labels.length === 1) alone = alone || labels;
    }
    if (alone) return given(alone);
    const powers = [], apart = Math.ceil(decades / Math.max(4, pixels / 60));
    for (let e = Math.ceil(lo / apart) * apart; e <= hi; e += apart) powers.push({ x: decimal(1, e), text: `<span style="font-size:125%">${e === 0 ? 1 : e === 1 ? 10 : `10<sup>${e < 0 ? '−' : ''}${Math.abs(e)}</sup>`}</span>` });
    return given(powers);
  }

  /* d × 10^e as the decimal it is: worked out, 3 × 10^-5 is 0.000030000000000000004. */
  const decimal = (d, e) => Number(`${d}e${e}`);

  /* What the numbers under a logarithmic axis can be, the best first: even
     steps on less than a decade, then all of 1 to 9 in each decade, 1 2 5, and
     1 3, and last even steps of 3 or 4. Some can be past the ends. */
  function labelValues(lo, hi, pixels, out) {
    const sets = [], decades = hi - lo;
    const even = (...digits) => {
      const from = 10 ** lo, to = 10 ** hi, least = (to - from) / Math.max(5, pixels / 75);
      for (let e = Math.floor(Math.log10(least)); 10 ** e < to; e++) for (const d of digits) {
        const step = d * 10 ** e, values = [];
        for (let k = Math.floor(from / step); k <= Math.ceil(to / step); k++) values.push(decimal(k * d, e));
        if (step >= least) sets.push(values);
      }
    };
    const inEach = (...digits) => {
      const values = [];
      for (let e = Math.floor(lo); e <= hi; e++) for (const d of digits) values.push(decimal(d, e));
      sets.push(values);
    };
    if (decades < 1) even(1, 2, 5);
    if (out || decades <= 3) {
      inEach(1, 2, 3, 4, 5, 6, 7, 8, 9);
      inEach(1, 2, 5);
      if (decades < 3) inEach(1, 3);
    }
    if (decades < 1) even(3, 4);
    return sets;
  }

  /** The title of the x-axis, as Plotly reads it. */
  function axisTitle(axis, unit) {
    const u = asText(String(unit || '').trim());
    if (axis === 'log10') return u ? `log₁₀(${u})` : 'log₁₀ x';
    return u || 'x';
  }

  /** @param {Options} options @returns {{data: Object[], layout: Object}} */
  function build(options) {
    const { drawn, curves, raw, limits, marks = [], unit, theme, width, height } = options;
    const axis = axisOf(options), put = placed(axis), single = drawn.length === 1;
    const [from, to] = rangeOf(options);
    const inRange = (x) => x >= from && x <= to;
    const showPdf = curves === 'both' || curves === 'one' || curves === 'pdf', showCdf = curves === 'both' || curves === 'one' || curves === 'cdf';
    const cdfAxis = curves === 'cdf' ? 'y' : 'y2';
    const traces = [];
    let top = 0;

    for (const dist of drawn) {
      const { letter, colour, mu, sigma, data } = dist, name = asText(dist.name);
      const flat = sigma < NO_SPREAD, median = Math.exp(mu);
      /* One entry in a picture's legend for each distribution, and one for
         its data. */
      let named = false;
      const trace = (part, more) => {
        const own = part !== 'data' && part !== 'steps' && part !== 'points';
        const showlegend = !!options.legend && (own ? !named : part !== 'steps' || !showPdf);
        if (own) named = true;
        traces.push({
          type: 'scatter', mode: 'lines', hoverinfo: 'skip', name: own ? name : `${name}, data`, legendgroup: letter, showlegend,
          meta: { letter, part }, ...more,
        });
      };
      const z = flat ? [] : curveZ(dist, [from, to], [limits.from, limits.to].map(M.zOf));
      const x = z.map((v) => put(Math.exp(mu + v * sigma)));

      if (curves === 'plot') {
        const ends = [Math.max(from, M.percentile(mu, sigma, limits.min)), Math.min(to, M.percentile(mu, sigma, limits.max))];
        if (flat) trace('line', { x: [put(median), put(median)], y: [M.zOf(limits.min), M.zOf(limits.max)], line: { color: colour, width: 2 } });
        /* not where all of it is past what a double holds */
        else if (ends[0] < ends[1]) trace('line', { x: ends.map(put), y: ends.map((v) => (Math.log(v) - mu) / sigma), line: { color: colour, width: 2 } });
        if (raw && data) {
          /* a value at the middle of its step */
          const steps = thinned(data.steps).filter((s) => s.top > 0 && s.foot < 1);
          trace('points', {
            mode: 'markers', x: steps.map((s) => put(s.x)), y: steps.map((s) => M.norminv(0, 1, (s.foot + s.top) / 2)),
            marker: { size: 8, color: colour, line: { color: theme.paper, width: 1.5 } },
          });
        }
        continue;
      }

      if (showPdf && raw && data) {
        const bars = histogram(data, axis);
        if (bars.length) {
          const gap = (bars[0].to - bars[0].from) * .03, back = axis === 'log' ? (v) => 10 ** v : (v) => v;
          top = Math.max(top, ...bars.map((bar) => bar.height));
          trace('data', {
            x: bars.flatMap((bar) => [bar.from + gap, bar.from + gap, bar.to - gap, bar.to - gap].map(back)),
            y: bars.flatMap((bar) => [0, bar.height, bar.height, 0]),
            fill: 'tozeroy', line: { width: 0 }, fillcolor: single ? theme.data : withAlpha(colour, .22),
          });
        }
      }

      if (showPdf && !flat) {
        const y = z.map((v) => densityOn(axis, mu, sigma, Math.exp(mu + v * sigma)));
        top = Math.max(top, ...y);
        /* All of its points: Plotly leaves out those nearly in line, and the curve gets corners. */
        const line = { color: colour, width: 2, simplify: false };
        const piece = (part, a, b, alpha) => {
          const keep = z.map((v, i) => (v >= a && v <= b ? i : -1)).filter((i) => i >= 0);
          if (keep.length > 1) trace(part, { x: keep.map((i) => x[i]), y: keep.map((i) => y[i]), fill: 'tozeroy', fillcolor: withAlpha(colour, alpha), line });
        };
        const faint = single ? .1 : .05, strong = single ? .34 : .18;
        if (limits.band) {
          const a = M.zOf(limits.from), b = M.zOf(limits.to);
          piece('tail', -Infinity, a, faint); piece('band', a, b, strong); piece('tail', b, Infinity, faint);
        } else piece('pdf', -Infinity, Infinity, faint);
      }
      if (showPdf && flat && inRange(median)) trace('spike', { x: [put(median), put(median)], y: [0, null], line: { color: colour, width: 2 } });

      if (showCdf) {
        const dotted = curves === 'one' ? { dash: 'dot' } : {};
        if (raw && data) {
          /* the steps, out to the end of the axis; below the first value
             nothing is known where some lie below a limit */
          const steps = thinned(data.steps), whole = !data.below.length;
          const sx = whole ? [put(from)] : [], sy = whole ? [0] : [];
          for (const s of steps) { sx.push(put(s.x), put(s.x)); sy.push(s.foot, s.top); }
          sx.push(put(to)); sy.push(steps[steps.length - 1].top);
          trace('steps', { x: sx, y: sy, yaxis: cdfAxis, line: { color: single ? theme.quiet : withAlpha(colour, .6), width: 1.5 } });
        }
        trace('cdf', flat ? { x: [from, median, median, to].map(put), y: [0, 0, 1, 1], yaxis: cdfAxis, line: { color: colour, width: 2, ...dotted } }
          : { x, y: z.map((v) => M.below(0, 1, Math.exp(v))), yaxis: cdfAxis, line: { color: colour, width: 2, simplify: false, ...dotted } });
      }

      if (limits.line) {
        const at = M.percentile(mu, sigma, limits.at), label = `P${+limits.at.toPrecision(12)}`;
        if (inRange(at)) {
          if (showPdf && !flat) {
            const y = densityOn(axis, mu, sigma, at);
            trace('reference', {
              mode: single ? 'lines+text' : 'lines', x: [put(at), put(at)], y: [0, y], line: { color: colour, width: 1.5, dash: '6px,4px' },
              ...(single ? { text: ['', label], textposition: 'top center', textfont: { size: 11, color: theme.quiet }, cliponaxis: false } : {}),
            });
          }
          if (showCdf) trace('mark', { mode: 'markers', x: [put(at)], y: [limits.at / 100], yaxis: cdfAxis, marker: { size: 8, color: colour, line: { color: theme.paper, width: 1.5 } } });
        }
      }
    }
    if (!(top > 0)) top = 1;
    /* room above the highest point for the name of the reference line */
    const ceiling = top * (single && limits.line ? 1.12 : 1.05);
    for (const t of traces) if (t.meta.part === 'spike') t.y = [0, ceiling];

    /* ---- the frame -------------------------------------------------------- */

    const narrow = width < 480, log = axis === 'log';
    const lines = { gridcolor: theme.grid, zerolinecolor: theme.grid, linecolor: theme.grid, color: theme.ink, tickfont: { size: narrow ? 10 : 11, color: theme.quiet } };
    const title = (text, standoff) => ({ text, standoff, font: { size: 12, color: theme.quiet } });
    const x = [put(from), put(to)];
    const layout = {
      width, height, hovermode: false, dragmode: 'zoom', showlegend: !!options.legend,
      font: { family: theme.font, size: 12, color: theme.ink }, paper_bgcolor: theme.paper, plot_bgcolor: theme.paper,
      /* at the right half of the last label */
      margin: { l: narrow ? 46 : 58, r: narrow ? 16 : 24, t: options.legend ? 34 : 14, b: narrow ? 40 : 44, autoexpand: false },
      legend: { orientation: 'h', x: 0, y: 1, xanchor: 'left', yanchor: 'bottom', font: { size: 11, color: theme.ink } },
      xaxis: {
        type: log ? 'log' : 'linear', range: log ? x.map(Math.log10) : x, title: title(axisTitle(axis, unit), 6), ...lines,
        exponentformat: 'power', zeroline: false, ticks: 'outside', ticklen: 5, tickcolor: theme.grid,
      },
      yaxis: { ...lines, exponentformat: 'power', zeroline: true },
      shapes: [], annotations: [],
      /* a zoom stays while what is typed leaves the axis where it is */
      uirevision: JSON.stringify([axis, curves, x]),
    };
    const pixels = width - layout.margin.l - layout.margin.r;
    if (log) {
      Object.assign(layout.xaxis, labelsAlong(layout.xaxis.range, pixels));
      if (pixels / Math.log10(to / from) >= 60) layout.xaxis.minor = { dtick: 'D1', ticks: 'outside', ticklen: 3, tickcolor: theme.grid };
    } else layout.xaxis.nticks = Math.min(9, Math.max(axis === 'log10' ? 5 : 4, Math.floor(pixels / 50)));
    const pdfTitle = axis === 'linear' ? 'PDF' : 'PDF of log₁₀ x';
    const share = { ...lines, range: [0, 1.02], tickvals: [0, .25, .5, .75, 1], zeroline: true, title: title('CDF', 8) };
    if (curves === 'plot') {
      const ticks = PROBABILITIES.filter((p) => p >= limits.min * .999 && p <= limits.max * 1.0001);
      Object.assign(layout.yaxis, {
        range: [M.zOf(limits.min) * 1.03, M.zOf(limits.max) * 1.03], tickvals: ticks.map(M.zOf), ticktext: ticks.map((p) => `${p} %`), zeroline: false,
        title: title(narrow ? '' : 'Share below x', 8),
      });
    } else if (curves === 'cdf') layout.yaxis = share;
    else {
      Object.assign(layout.yaxis, { range: [0, ceiling], nticks: 5, title: title(pdfTitle, 8) });
      if (curves === 'both') {
        layout.yaxis.domain = [.42, 1];
        layout.yaxis2 = { ...share, domain: [0, .34], anchor: 'x' };
        layout.xaxis.anchor = 'y2';
      } else if (curves === 'one') {
        layout.yaxis2 = { ...share, overlaying: 'y', side: 'right', showgrid: false };
        layout.margin.r = narrow ? 40 : 54;
      }
    }

    /* The values the shares are taken at: a line through the whole height,
       named at its top. */
    for (const { name, x: at } of marks) {
      if (!inRange(at)) continue;
      const place = log ? Math.log10(at) : put(at);
      layout.shapes.push({ type: 'line', xref: 'x', yref: 'paper', x0: put(at), x1: put(at), y0: 0, y1: 1, line: { color: theme.quiet, width: 1, dash: '2px,3px' } });
      layout.annotations.push({ xref: 'x', yref: 'paper', x: place, y: 1, yanchor: 'top', xanchor: place > (layout.xaxis.range[0] + layout.xaxis.range[1]) / 2 ? 'right' : 'left', text: asText(name), showarrow: false, font: { size: 11, color: theme.quiet }, xshift: place > (layout.xaxis.range[0] + layout.xaxis.range[1]) / 2 ? -3 : 3 });
    }
    return { data: traces, layout };
  }

  /**
   * What each distribution drawn is at one x: the share below it, in
   * percent, and the density of what is on the axis.
   *
   * @param {Options} options
   * @param {number} x
   */
  function at(options, x) {
    const axis = axisOf(options);
    return options.drawn.map(({ letter, name, colour, mu, sigma }) => ({
      letter, name, colour, percent: 100 * M.below(mu, sigma, x), above: 100 * M.above(mu, sigma, x), density: sigma < NO_SPREAD ? undefined : densityOn(axis, mu, sigma, x),
    }));
  }

  /**
   * The curves as a table: x over the chart's axis, at even steps of it,
   * and for each distribution the density of x, that of log10 x and the CDF.
   *
   * @param {Options} options
   * @returns {{header: string[], rows: number[][]}}
   */
  function table(options, count = 401) {
    const [from, to] = rangeOf(options), linear = axisOf(options) === 'linear';
    const steps = linear ? M.linspace(from, to, count) : M.linspace(Math.log10(from), Math.log10(to), count).map((v) => 10 ** v);
    const drawn = options.drawn.filter(({ sigma }) => sigma >= NO_SPREAD);
    return {
      header: ['x', ...drawn.flatMap(({ name }) => [`${name}: PDF of x`, `${name}: PDF of log10 x`, `${name}: CDF`])],
      rows: steps.map((x) => [x, ...drawn.flatMap(({ mu, sigma }) => [densityOn('linear', mu, sigma, x), densityOn('log', mu, sigma, x), M.below(mu, sigma, x)])]),
    };
  }

  return Object.freeze({ COLOURS, build, at, table, rangeOf, axisTitle, labelsAlong, histogram, withAlpha });
}));

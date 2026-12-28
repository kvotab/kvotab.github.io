/* ==========================================================================
   RTM.HTML: A CHART AS A FIGURE

   What makes a chart of the page a figure for a report: a size in
   centimetres, type in points, the legend and the title where they are asked
   for, long words on as many lines as they need; and a PNG file that says how
   large it is meant to be. rtm-ui-figure.js draws by it, with Plotly; here
   there is no page and no Plotly:

     CHOICES, LIMITS     a figure as it is until something else is chosen, and
                         how far each number of it can be chosen
     HIGH                how high a chart's own part is to a figure's width
     chosen(kept)        the choices as they were kept, and the first ones
                         where something kept is no choice
     cm(px), px(cm)      96 px to an inch, as a browser counts them
     named(chart)        whether a chart has a legend
     unitless(title)     what an axis is titled, without its unit
     said(chart)         what a chart shows, in words for a title
     laid(chart, how)    a chart, { data, layout } as its tab draws it, laid
                         out as a figure
     shape(layout)       how high a chart is to its width, where that is not
                         to be chosen
     storeys(layout)     how many charts there are one under the other
     spaced(layout, high, type)
                         room for numbers and a line of words between them
     coarse(trace)       contours of fewer points, to see by what stands round
                         them
     logTicks(lo, hi, exponent)
                         the numbers along a log axis that is not two powers
                         of ten long
     wrapped(text, room, wide)
                         a text parted by <br> where a line would be wider
                         than `room`, by what `wide` says of a text's width
     apart(names, frame) how far the names written in a chart are to be moved
                         for each to be whole and clear of the others
     fitted(chart, seen, want)
                         what is to be changed yet for everything round the
                         chart to have its room, by how it came out
     sized(svg, w, h)    an SVG file that says in mm how large it is to be
     dots(px, dpi)       how many dots of a PNG file that many px come to
     withDpi(png, dpi)   the bytes of a PNG file, saying how many of its dots
                         go to an inch, so that a document gives it its size

   One global, RtmFigure.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmFigure = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /*
    A FIGURE AS IT IS CHOSEN: `width` and `height` in centimetres, a height of
    null as high as the chart needs; `type` in points, that of the numbers and
    the titles along the axes; `dpi`, how many dots of a PNG go to an inch;
    whether the chart's title stands over it; and where its legend is.
  */
  const CHOICES = Object.freeze({ width: 16, height: null, type: 9, dpi: 300, title: false, legend: 'under' });
  const LIMITS = Object.freeze({ width: [4, 60], height: [3, 60], type: [5, 24], dpi: [72, 1200] });
  const LEGENDS = Object.freeze({
    under: 'under the chart',
    beside: 'beside the chart',
    'top right': 'in the chart, at the top right',
    'top left': 'in the chart, at the top left',
    'bottom right': 'in the chart, at the bottom right',
    'bottom left': 'in the chart, at the bottom left',
    none: 'nowhere',
  });

  const within = (what, v) => typeof v === 'number' && v >= LIMITS[what][0] && v <= LIMITS[what][1];

  function chosen(kept) {
    const v = kept && typeof kept === 'object' ? kept : {};
    const out = { ...CHOICES };
    for (const what of Object.keys(LIMITS)) if (within(what, v[what])) out[what] = v[what];
    if (typeof v.title === 'boolean') out.title = v.title;
    if (Object.prototype.hasOwnProperty.call(LEGENDS, v.legend)) out.legend = v.legend;
    return out;
  }

  const INCH = 2.54;
  const PX = 96;
  const px = (cm) => (cm / INCH) * PX;
  const cm = (v) => (v / PX) * INCH;
  /** The size of the page's own type on a chart, in px (baseLayout in rtm-ui-charts.js): what every other size on it is in proportion to. */
  const PAGE_TYPE = 11;
  /** A chart's own part of a figure, between its axes, is so high to the figure's width where nothing else is asked for. */
  const HIGH = 0.52;
  /** The size of a figure's title, in that of its type; and from line to line in it, as Plotly writes them, in its own. */
  const TITLE = 1.1;
  const TITLE_LINE = 1.3;
  /** How far an axis's title stands off its numbers, in the type's own size. */
  const STANDOFF = 0.75;

  /* The parts of a trace or a layout that hold the numbers and the words drawn, not how. */
  const HELD = new Set(['x', 'y', 'z', 'text', 'customdata', 'hovertext', 'ids', 'values', 'labels', 'source', 'target', 'value', 'label', 'domain', 'range', 'meta']);
  /** What is drawn how, every size of type in it times k, and how far a word is put off its place, which goes by its size. */
  function typed(v, k) {
    if (Array.isArray(v)) return v.some((x) => x && typeof x === 'object') ? v.map((x) => typed(x, k)) : v;
    if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
    const out = {};
    for (const [key, x] of Object.entries(v)) {
      if (/font$/i.test(key) && x && typeof x === 'object' && x.size !== undefined) {
        out[key] = { ...x, size: Array.isArray(x.size) ? x.size.map((s) => s * k) : x.size * k };
      } else if ((key === 'xshift' || key === 'yshift') && typeof x === 'number') out[key] = x * k;
      else out[key] = HELD.has(key) ? x : typed(x, k);
    }
    return out;
  }

  const AXIS = /^[xy]axis\d*$/;
  const onShow = (t) => t.visible !== 'legendonly' && t.visible !== false;
  /** Whether a chart has a legend to be placed: two of its curves or more with a name in it. */
  const named = ({ data, layout }) => layout.showlegend !== false
    && data.filter((t) => onShow(t) && t.showlegend !== false && !['heatmap', 'contour', 'surface', 'sankey'].includes(t.type)).length > 1;
  /** What an axis is titled without the unit at its end: "time" of "time (s)". */
  const unitless = (text) => text.replace(/ \([^()]*\)$/, '');
  /**
   * What a chart shows, in words for a title: as the page has written it down with the chart (layout.meta.says), or by its
   * axes, "share of the C dissolved against pH", their units left to the axes themselves.
   */
  function said({ layout }) {
    const own = layout.meta && layout.meta.says;
    const of = (axis) => bare(String((axis && axis.title && axis.title.text) || '').replace(/<br\s*\/?>/g, ' '));
    const text = own || [layout.yaxis, layout.xaxis].map((axis) => unitless(of(axis))).filter(Boolean).join(' against ');
    // A sentence begins with a capital; a name, pH or k1, stays as it is.
    return /^[a-z]{3,}(?=[ ,]|$)/.test(text) ? text[0].toUpperCase() + text.slice(1) : text;
  }
  /** Where a legend in the chart is held, the corner's own side and a little inside it. */
  const inCorner = (where) => {
    const [up, side] = where.split(' ');
    return { x: side === 'left' ? 0.01 : 0.99, xanchor: side, y: up === 'top' ? 0.99 : 0.01, yanchor: up };
  };

  /**
   * A chart as a figure. `how`: `width` and `height` in px; `type`, the size of its type in px; `face`, the typeface;
   * `legend`, where it is (LEGENDS); `title`, its words, or '' for none. Curves put out on the page are not on it; it is on
   * white; and what stands round the chart -- numbers, titles, the legend -- has the room it needs, taken from the chart.
   */
  function laid({ data, layout }, { width, height, type, face, legend, title }) {
    const k = type / PAGE_TYPE;
    const out = typed(layout, k);
    const small = Math.round(type * 0.7);
    // The title's lines, one under the other from the top, and the chart half a line under them. (Plotly hangs a title of one
    // line from its place, and stands the first of several on it.)
    const lines = title ? title.split('<br>').length : 0;
    const over = title ? Math.round((lines * TITLE_LINE + 0.5) * TITLE * type) : 0;
    Object.assign(out, {
      width, height, autosize: false, paper_bgcolor: '#ffffff', hovermode: false,
      font: { ...out.font, family: face, size: type },
      margin: { l: small, r: small, t: small + over, b: small, pad: 0 },
      title: title ? { text: title, font: { size: type * TITLE }, x: 0, xref: 'container', xanchor: 'left', y: 1, yref: 'container', yanchor: 'top',
        pad: { l: small, t: small + (lines > 1 ? Math.round(0.7 * TITLE * type) : 0) } } : { text: '' },
    });
    for (const a of Object.keys(out).filter((key) => AXIS.test(key))) {
      const { title: own, ...axis } = out[a];
      // The numbers and the title of every axis have their own room, those along the foot too.
      out[a] = { ...axis, automargin: true, ...(own ? { title: { ...own, standoff: Math.round(type * STANDOFF) } } : {}) };
    }
    const names = { ...(out.legend || {}), font: { ...((out.legend || {}).font || {}), size: type } };
    delete names.x; delete names.y;
    const box = { bgcolor: 'rgba(255,255,255,0.85)', borderwidth: 0 };
    out.legend = legend === 'under' ? { ...names, orientation: 'h', x: 0, xanchor: 'left', yref: 'container', y: 0, yanchor: 'bottom' }
      : legend === 'beside' ? { ...names, orientation: 'v', xref: 'container', x: 1, xanchor: 'right', y: 1, yanchor: 'top' }
        : legend === 'none' ? names
          : { ...names, ...box, orientation: 'v', ...inCorner(legend) };
    if (legend === 'none') out.showlegend = false;
    // Every point of a curve: Plotly leaves out those that make no difference on a screen, and at some hundred dots to the inch they do.
    const whole = (t) => (t.line && (t.type || 'scatter') === 'scatter' ? { ...t, line: { ...t.line, simplify: false } } : t);
    return { data: data.filter(onShow).map((t) => whole(typed(t, k))), layout: out };
  }

  /**
   * How high a chart's own part is to its width where a unit up it is as long as one across it, by the ranges it is drawn over:
   * a diagram of triangles, the run against what was measured. 0 where it may have any shape.
   */
  function shape({ xaxis, yaxis }) {
    if (!xaxis || !yaxis || yaxis.scaleanchor !== 'x' || !xaxis.range || !yaxis.range) return 0;
    const span = ({ range }) => Math.abs(range[1] - range[0]);
    const [from, to] = xaxis.domain || [0, 1];
    return (to - from) * (yaxis.scaleratio || 1) * (span(yaxis) / span(xaxis));
  }

  /** The y axes of a layout by where they stand, the lowest first: [key, from, to], one for each place. */
  function standing(layout) {
    const at = new Map();
    for (const k of Object.keys(layout).filter((key) => /^yaxis\d*$/.test(key) && !layout[key].overlaying)) {
      const [from, to] = layout[k].domain || [0, 1];
      if (!at.has(from.toFixed(2))) at.set(from.toFixed(2), [k, from, to]);
    }
    return [...at.values()].sort((a, b) => a[1] - b[1]);
  }
  const storeys = (layout) => Math.max(1, standing(layout).length);

  // Between a chart and the one under it go the numbers of its x axis and a line of words, each with its space.
  const BETWEEN = 3;
  /**
   * The layout of two charts one under the other, `high` px together, with room between them for what stands there, taken from
   * both: where the upper one has an x axis of its own. Any other layout as it is.
   */
  function spaced(layout, high, type) {
    const at = standing(layout);
    const own = Object.keys(layout).some((k) => /^xaxis\d*$/.test(k) && at.length === 2 && (layout[k].anchor || 'y') === at[1][0].replace('axis', ''));
    if (at.length !== 2 || !own || layout.yaxis.scaleanchor) return layout;
    const [[low, from, to], [up, from2, to2]] = at;
    const more = (BETWEEN * type / high - (from2 - to)) / 2;
    if (!(more > 0) || more > 0.25) return layout;
    return { ...layout, [low]: { ...layout[low], domain: [from, to - more] }, [up]: { ...layout[up], domain: [from2 + more, to2] } };
  }

  // Contours are drawn slowly, of a long run in many cells: of no more points than this along an axis, in no time.
  const FEW = 40;
  /** Contours of as few points, the first and the last among them, for all that is drawn to see what goes round them; anything else as it is. */
  function coarse(t) {
    if (t.type !== 'contour') return t;
    const some = (n) => (n <= FEW ? null : Array.from({ length: FEW }, (_, i) => Math.round((i * (n - 1)) / (FEW - 1))));
    const [cols, rows] = [some(t.x.length), some(t.y.length)];
    if (!cols && !rows) return t;
    const of = (list, at) => (at ? at.map((i) => list[i]) : list);
    return { ...t, x: of(t.x, cols), y: of(t.y, rows), z: of(t.z, rows).map((row) => of(row, cols)) };
  }

  /**
   * The numbers of a log axis from 10^lo to 10^hi, one power of ten long or a little more: 1, 2 and 5 of each power, all of one
   * size, where Plotly writes the powers large and the numbers between them small. { tickvals, ticktext }, written out where
   * none of them has more than `exponent` noughts, and as powers of ten where one has: 5×10⁻⁴, 10⁻³, 2×10⁻³.
   */
  function logTicks(lo, hi, exponent) {
    const at = [];
    for (let e = Math.floor(lo); e <= hi; e++) for (const d of [1, 2, 5]) { const v = e + Math.log10(d); if (v >= lo - 1e-9 && v <= hi + 1e-9) at.push([d, e]); }
    const out = at.every(([, e]) => Math.abs(e) <= exponent);
    const power = (d, e) => `${d === 1 ? '' : `${d}×`}10<sup>${String(e).replace('-', '\u2212')}</sup>`;
    return { tickvals: at.map(([d, e]) => Number(`${d}e${e}`)),
      ticktext: at.map(([d, e]) => (out ? Number(`${d}e${e}`).toLocaleString('en-US', { maximumFractionDigits: 20 }) : power(d, e))) };
  }

  /** A text without its marks: what of it is letters. */
  const bare = (text) => text.replace(/<[^>]*>/g, '');

  function wrapped(text, room, wide) {
    // A mark can have a space in it, which is no place to part a line at; nor is one within a short bracket, "(0.195 m)", or
    // before a unit at the end.
    const words = String(text).replace(/<br\s*\/?>/g, ' ').split(/ +(?![^<]*>)(?![^()]{1,10}\))(?!\([^()]{1,3}\)$)/).filter(Boolean);
    const lines = [];
    for (const word of words) {
      const on = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
      if (lines.length && wide(bare(on)) <= room) lines[lines.length - 1] = on;
      else lines.push(word);
    }
    return lines.join('<br>');
  }

  /** Whether two boxes, { l, r, t, b }, lie over one another. */
  const over = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  /**
   * How far each of the names written in a chart is to be moved, [to the right, up] in px, for it to be whole in the chart's
   * `frame` and clear of the others. `names`: [{ box, mine }]; `mine(box)` says whether a name there is still on what it is
   * the name of. It is moved into the frame, and then down or up by half its height at a time; one with no such place stays.
   * They are gone through from the top, so that names which stand close under each other keep their order.
   */
  function apart(names, frame) {
    const placed = [];
    const out = [];
    for (const { box, mine, i } of names.map((name, k) => ({ ...name, i: k })).sort((a, b) => a.box.t - b.box.t || a.i - b.i)) {
      const x = Math.max(0, frame.l - box.l) - Math.max(0, box.r - frame.r);
      const y = Math.max(0, box.b - frame.b) - Math.max(0, frame.t - box.t);
      const at = (up) => ({ l: box.l + x, r: box.r + x, t: box.t - up, b: box.b - up });
      const step = (box.b - box.t) / 2;
      const ups = Array.from({ length: 25 }, (_, k) => y + step * (k % 2 ? -(k + 1) / 2 : k / 2));
      const free = ups.find((up) => {
        const b = at(up);
        return b.t >= frame.t - 0.5 && b.b <= frame.b + 0.5 && mine(b) && !placed.some((p) => over(p, b));
      });
      const up = free === undefined ? y : free;
      placed.push(at(up));
      out[i] = [x, up];
    }
    return out;
  }

  /**
   * How long a line of each name may be in a chart of flows, whose places stand in `columns`: the names stand to the right of
   * them, up to the next column, and those of the last column to the left of it, in the room of the last but one's.
   */
  function besideColumns(columns, wide, type) {
    const room = new Map();
    const longest = ({ names }) => Math.max(...names.map(wide));
    columns.forEach((column, i) => {
      const next = columns[i + 1];
      if (!next) return;
      const between = next.l - column.r - type;
      const last = i === columns.length - 2;
      for (const name of column.names) room.set(name, last ? Math.max(between / 2, between - longest(next)) : between);
      if (last) for (const name of next.names) room.set(name, Math.max(between / 2, between - longest(column)));
    });
    return room;
  }

  // A legend's sample of a curve and the space round a name, in the type's own size; and the part of a figure's width that names
  // standing beside a chart, at an axis or in a legend, may take.
  const SAMPLE = 4.5;
  const BESIDE = 0.4;
  // Plotly writes the powers of ten along a log axis so much larger than its other numbers; and one of them, with the space to
  // the next, takes so much of the axis: across it, and up it.
  const POWERS = 1.25;
  const POWER_ROOM = { x: 4, y: 2 };
  // The most of a figure's width that a chart whose shape is given goes up.
  const TALLEST = 0.8;

  /**
   * What is still to be changed for everything round a chart to have its room, by how it came out (`seen`):
   *
   *     size     { l, r, t, b, w, h }, the room left at each side and the chart's own part, in px
   *     past     { l, r, t, b }, how far words reach past the picture's edges, or up into its title
   *     axes     { yaxis: { length, log, names }, ... }: how long each axis is; of a log one, the powers of ten it goes from and
   *              to; and the names along an axis of names
   *     legend   { height, shown }, or null: how high it is, and how much of that is there
   *     fields   { frame, names: [{ box, mine, at }, ...] }, or null: the names written in the chart (apart), `at` which
   *              annotation each is
   *     columns  [{ l, r, names }, ...], or null: where the places of a chart of flows stand, and which names at them
   *     over     whether any of its words lie over one another
   *
   * `want`: `given`, the height chosen, 0 for as high as needed; `area`, how high the chart's own part is then, where it may have
   * any shape (shape); `type`; `wide`, the ruler, which by a size measures a text; and `late`, that it has been drawn often: what
   * fits as it is then stays, so that a title and a legend that make room for each other do not take turns at it. Returns
   * { chart, short }: the chart as it is to be drawn again, or null where it stands as it should; and what there is no room for,
   * 'legend', 'chart' or 'words', or ''.
   */
  function fitted({ data, layout }, seen, { given, area, type, wide, late }) {
    const out = { ...layout, margin: { ...layout.margin } };
    let again = false;
    const own = shape(layout);
    // How high the chart's own part is to be. (Plotly lets a legend be no higher than that.)
    const high = given ? seen.size.h : Math.max(own ? Math.min(own * seen.size.w, TALLEST * layout.width) : area, seen.legend ? seen.legend.height + 1 : 0);
    const parted = (text, room, size) => (late && text.split('<br>').every((line) => wide(size)(bare(line)) <= room) ? text : wrapped(text, room, wide(size)));
    // Titles as long as their axes will be, names as long as there is room for, on as many lines as that takes.
    for (const [a, { length: now, log, names }] of Object.entries(seen.axes)) {
      const length = a[0] === 'y' ? now * (high / Math.max(1, seen.size.h)) : now;
      const { title } = out[a];
      if (title && title.text) {
        const text = parted(title.text, length, title.font && title.font.size ? title.font.size : type);
        if (text !== title.text) {
          // (Plotly puts the first of several lines as far off as if they stood towards the axis: they do at the left and above it.)
          const towards = a[0] === 'y' ? out[a].side !== 'right' : out[a].side === 'top';
          const off = towards ? STANDOFF : Math.max(0, STANDOFF - (text.split('<br>').length - 1) * TITLE_LINE);
          out[a] = { ...out[a], title: { ...title, text, standoff: Math.round(type * off) } };
          again = true;
        }
      }
      // Along a log axis its powers of ten, in the type's own size, and none of the numbers between them, which Plotly writes far
      // smaller; on one that has but one or two of them, 2 and 5 of each as well, where there is room.
      if (log && log[1] - log[0] >= 1 && out[a].dtick === undefined && out[a].tickvals === undefined) {
        const room = POWER_ROOM[a[0]] * type;
        const few = log[1] - log[0] < 2 ? logTicks(log[0], log[1], out[a].minexponent || 3) : null;
        const dtick = Math.max(1, Math.ceil((log[1] - log[0]) / (length / room)));
        const size = { ...out[a].tickfont, size: type / POWERS };
        out[a] = { ...out[a], ...(few && few.tickvals.length * room <= length ? { tickmode: 'array', ...few } : { dtick, tickfont: size }),
          ...(dtick === 1 ? { minor: { dtick: 'D1', ticks: 'outside', ticklen: type * 0.25, tickcolor: out[a].gridcolor } } : {}) };
        again = true;
      }
      if (names && a[0] === 'y') {
        const alias = { ...(out[a].labelalias || {}) };
        const size = (out[a].tickfont && out[a].tickfont.size) || type;
        let longer = false;
        for (const nm of names) {
          const is = alias[nm] || nm;
          const text = parted(is, layout.width * BESIDE, size);
          if (text !== is) { alias[nm] = text; longer = true; }
        }
        if (longer) { out[a] = { ...out[a], labelalias: alias }; again = true; }
      }
    }
    const beside = !!out.legend && out.legend.orientation === 'v';
    const room = (beside ? layout.width * BESIDE : seen.size.w) - SAMPLE * type;
    const named = data.map((t) => {
      if (!seen.legend || !t.name || t.showlegend === false) return t;
      const name = parted(t.name, room, type);
      if (name === t.name) return t;
      again = true;
      return { ...t, name };
    });
    // The title up the side of a colour bar is no longer than the chart is high.
    const titled = (bar) => {
      const { title } = bar;
      const text = title && title.text ? parted(title.text, high, title.font && title.font.size ? title.font.size : type) : '';
      return text && text !== title.text ? { ...bar, title: { ...title, text } } : bar;
    };
    for (const [i, t] of named.entries()) {
      const bar = t.colorbar || (t.marker && t.marker.colorbar);
      const next = bar && titled(bar);
      if (next === bar) continue;
      named[i] = t.colorbar ? { ...t, colorbar: next } : { ...t, marker: { ...t.marker, colorbar: next } };
      again = true;
    }
    if (seen.columns) {
      const room = besideColumns(seen.columns, wide(type), type);
      for (const [i, t] of named.entries()) {
        if (t.type !== 'sankey') continue;
        const label = t.node.label.map((text) => parted(text, room.get(bare(text)) || Infinity, type));
        if (label.some((text, at) => text !== t.node.label[at])) { named[i] = { ...t, node: { ...t.node, label } }; again = true; }
      }
    }
    const cut = seen.legend ? seen.legend.height - seen.legend.shown : 0;
    const by = given ? 0 : high - seen.size.h + Math.max(0, cut) * (beside ? 0 : 1);
    if (Math.abs(by) > 1) { out.height = Math.round(layout.height + by); again = true; }
    // What still reaches past an edge, or lies over something else, once the rest is as it is to be. The chart's own part keeps a
    // line's height and width through it all: a figure with no room for more is drawn so, and says it (short).
    const spare = { l: seen.size.w - type, t: seen.size.h - type };
    for (const side of again ? [] : ['l', 'r', 't', 'b']) {
      // (The room at a side is the margin asked for, or more, where an axis or a legend has taken more.)
      const had = Math.max(out.margin[side], seen.size[side] || 0);
      const way = side === 'l' || side === 'r' ? 'l' : 't';
      const to = Math.min(Math.ceil(had + seen.past[side]) + 2, Math.floor(had + Math.max(0, spare[way])));
      if (seen.past[side] > 0.5 && to > had) { out.margin[side] = to; spare[way] -= to - had; again = true; }
    }
    if (seen.fields && !again) {
      const moved = apart(seen.fields.names, seen.fields.frame);
      if (moved.some(([x, y]) => Math.abs(x) > 0.5 || Math.abs(y) > 0.5)) {
        out.annotations = out.annotations.slice();
        seen.fields.names.forEach(({ at }, i) => {
          const a = out.annotations[at];
          out.annotations[at] = { ...a, xshift: (a.xshift || 0) + moved[i][0], yshift: (a.yshift || 0) + moved[i][1] };
        });
        again = true;
      }
    }
    const short = cut > 1 ? 'legend' : seen.size.h < 3 * type || seen.size.w < 6 * type ? 'chart' : seen.over ? 'words' : '';
    return { chart: again ? { data: named, layout: out } : null, short };
  }

  /** An SVG drawn `width` by `height` px that says how large it is to be, in mm: what a document places it at. */
  const sized = (svg, width, height) => svg.replace(/^[^]*?<svg\b[^>]*>/, (head) => [['width', width], ['height', height]]
    .reduce((s, [what, v]) => s.replace(new RegExp(` ${what}="[^"]*"`), ` ${what}="${Number((cm(v) * 10).toFixed(2))}mm"`), head));

  /** How many dots of a PNG file so many px come to, at `dpi` dots to an inch. */
  const dots = (v, dpi) => Math.round((v / PX) * dpi);

  /* The check that a part of a PNG file ends with (CRC-32). */
  const CRC = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes) => (bytes.reduce((c, b) => CRC[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

  function withDpi(png, dpi) {
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    const kindAt = (at) => String.fromCharCode(...png.subarray(at + 4, at + 8));
    const perMetre = Math.round((dpi / INCH) * 100);
    // What it says of its size, `pHYs`: dots to a metre across and down, and that it is a metre they are to.
    const part = new Uint8Array(21);
    const say = new DataView(part.buffer);
    say.setUint32(0, 9);
    part.set([...'pHYs'].map((ch) => ch.charCodeAt(0)), 4);
    say.setUint32(8, perMetre);
    say.setUint32(12, perMetre);
    part[16] = 1;
    say.setUint32(17, crc(part.subarray(4, 17)));
    // It comes after the first part, which is always of one length; one that is there already goes.
    const head = 8 + 25;
    const rest = [];
    for (let at = head; at < png.length;) {
      const end = at + 12 + view.getUint32(at);
      if (kindAt(at) !== 'pHYs') rest.push(png.subarray(at, end));
      at = end;
    }
    const parts = [png.subarray(0, head), part, ...rest];
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }

  return { CHOICES, LIMITS, LEGENDS, INCH, PAGE_TYPE, HIGH, TITLE, chosen, cm, px, named, unitless, said, laid, shape, storeys, spaced, coarse, logTicks, wrapped, apart, fitted, sized, dots, withDpi };
}));

/* ==========================================================================
   RTM.HTML: THE COLUMN, AS THE PAGE TELLS OF IT

   A column is a cut through a plane, a cylinder or a sphere, and it may be
   made of layers. What the page draws and says of it goes by that, and is
   worked out here from the summary the worker gives of a compiled model
   (rtmSummary in rtm-worker.js: shape, layers, byCell, centres, width,
   length), with no page in it:

     round, solid       whether it is a cylinder or a sphere; and whether it
                        goes in to its middle, with no inner face
     title, head        what an axis along it is, and a table's column of it:
                        the distance from the left-hand face, or the radius
     unitTo, written    what a distance is written in, by the furthest of
                        those written with it, and one written so
     measure, span      the unit of all that is along a column, and how long
                        the column is
     tabled             a table with its distances in the unit of a chart
     at, along          where a distance along the column is on that axis;
                        where the cells of another run's column are on it
     beside             and what is to be said of that, where one is a plane
                        and the other is not
     place, into        where a cell is, for a person; and a depth into the
                        rock behind it
     offered            which of its cells a list has to choose from
     end                what an end of it is called
     per, unit          what an amount in it is counted to, and what a flux
                        through an end of it is in
     crossings          what has crossed its two ends, for a table: each by
                        the way it went
     crossed            how much of the column's water lies between the inlet
                        and a place
     cleared            how far a front has come that has cleared so much of
                        the column
     steps, layerAt     where its material changes, and what it is in a cell
     changes, shared    those places alone, on the axis of a chart; and those
                        that every run of a sweep has
     lines, lined       the thin lines a chart has there, and what its note
                        says of them
     what, made         the column in a few words; its layers in a sentence
     telling            which species a chart along it opens on

   In a plane the centres of the cells are distances from its left-hand face,
   in a cylinder and a sphere they are radii; what is given by its distance --
   what was measured -- is moved out by the inner radius to be drawn.

   EVERYTHING IS IN METRES in a model's text, in a run and in a file, and a
   person reads 5 µm better than 0.000005 m. So what is along a column is
   written and drawn in the one unit that suits how far the column goes:
   metres from a tenth of one, millimetres from one of those, micrometres
   below that. What a file has keeps its metres, and its headings say so.

   One global, RtmColumn.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmColumn = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const round = (m) => !!(m && m.shape && m.shape.geometry !== 'plane');
  const solid = (m) => round(m) && !(m.shape.inner > 0);
  /** Where the column begins on its axis. */
  const start = (m) => (round(m) ? m.shape.inner : 0);

  const title = (m, sign = 'm') => `${round(m) ? 'radius' : 'distance from the left-hand face'} (${sign})`;
  const head = (m, sign = 'm') => `${round(m) ? 'radius' : 'distance'} (${sign})`;
  const at = (m, x) => start(m) + x;
  /**
   * The centres of model m's cells on the axis of a chart of model `on`: a cylinder's and a sphere's by their own radii
   * where that is what the axis is; else each column from its own left-hand face, so that the two begin together.
   */
  const along = (m, on = m) => (round(m) && round(on) ? m.centres : m.centres.map((x) => start(on) + (x - start(m))));
  const beside = (m, on) => (round(m) === round(on) ? '' : 'each column drawn from the face it begins at');

  /** What distances are written in of which the furthest is `far` metres: how many of it there are in a metre, and its sign. */
  function unitTo(far) {
    // (0.09999999999999999, a sum of cells, is a tenth.)
    const a = Math.abs(far) * (1 + 1e-9);
    return a >= 0.1 || !(a > 0) ? [1, 'm'] : a >= 1e-3 ? [1e3, 'mm'] : [1e6, 'µm'];
  }
  // A distance in that unit as a number, to so many figures.
  const figured = (x, f, figures = 4) => { const v = Number((x * f).toPrecision(figures)); return String(v === 0 || Math.abs(v) >= 1e-4 ? v : v.toExponential()); };
  /** A distance as it is written beside others of which the furthest is `far`, or alone, to four figures or as many as are asked for: 0.195 m, 5 µm. */
  const written = (x, far = x, figures = 4) => { const [f, sign] = unitTo(far); return `${figured(x, f, figures)} ${sign}`; };
  /** What all that is along the column is written in: what suits how far it goes on its axis. */
  const reach = (m) => start(m) + m.length;
  const measure = (m) => unitTo(reach(m));
  /** Where a cell's centre is: "0.035 m", or "r = 0.535 m"; of a film of 200 µm, "5 µm". */
  const place = (m, x, figures) => `${round(m) ? 'r = ' : ''}${written(x, reach(m), figures)}`;
  /** How far into the rock behind a cell something is, all of the depths in the one unit. */
  const into = (m, x) => written(x, m.matrix.total);
  /*
    A list of cells has them all, up to so many. Of a longer column it has every second, fifth, tenth... one, the last, and those
    chosen: an entry for each of 200,000 cells, in each of the page's lists, stopped the page for many seconds at every change of
    the text, and Firefox for as long as anybody waited.
  */
  const OFFERED = 2000;
  function offered(n, chosen = []) {
    let step = 1;
    for (let k = 0; n / step > OFFERED; k++) step = [2, 5, 10][k % 3] * 10 ** Math.floor(k / 3);
    const cells = new Set([n - 1, ...chosen.filter((c) => Number.isInteger(c) && c >= 0 && c < n)]);
    for (let c = 0; c < n; c += step) cells.add(c);
    return [...cells].sort((a, b) => a - b);
  }
  /** How long the column is, in what is along it is written in. */
  const span = (m) => written(m.length, reach(m), 6);
  /**
   * A table { head, rows, lengths }, `lengths` the numbers of the columns that are distances in metres, with those in the
   * unit `[f, sign]` of the chart it goes with; as it is where they are metres there too.
   */
  function tabled(table, [f, sign]) {
    const at = new Set(f === 1 ? [] : table.lengths || []);
    if (!at.size) return table;
    return { ...table, head: table.head.map((h, j) => (at.has(j) ? h.replace(/\(m(?=[)/])/, `(${sign}`) : h)),
      rows: table.rows.map((row) => row.map((v, j) => (at.has(j) && typeof v === 'number' ? Number((v * f).toPrecision(12)) : v))) };
  }

  /** What an end is called: a plane's as the caller has it -- the left, the left-hand end -- a cylinder's and a sphere's by its face. */
  const end = (m, side, plane) => (round(m) ? `the ${side === 'left' ? 'inner' : 'outer'} face` : plane);

  /** What an amount in the column is counted to: "concentration × m per m² of the water's cross-section". */
  const per = (m) => `concentration × ${m.shape.counted.times} ${m.shape.counted.per}`;
  const unit = (m) => m.shape.counted.unit;

  /**
   * What has crossed the two ends, for a table of it, [{ head, values }]: `came`, what came in at the left, net, and `gone`,
   * what went out at the right, a number a row. Each end is headed by the way it went, and one that went the one way in one
   * row and the other in another is said to be net; an end that has no face is left out.
   */
  function crossings(m, came, gone) {
    const least = 1e-9 * Math.max(...came.map(Math.abs), ...gone.map(Math.abs), 0);
    const column = (side, plane, inwards, usual) => {
      const into = inwards.some((v) => v > least);
      const out = inwards.some((v) => v < -least);
      const way = into === out ? usual : into ? 1 : -1;
      return { head: `${way > 0 ? 'came in' : 'went out'} at ${end(m, side, plane)}${into && out ? ', net' : ''}`,
        values: inwards.map((v) => (way > 0 ? v : 0 - v)) };
    };
    return [...(solid(m) ? [] : [column('left', 'the left', came, 1)]), column('right', 'the right', gone.map((v) => 0 - v), -1)];
  }

  // How much of a cylinder, to each metre of it, or of a sphere there is inside a radius, and the radius with so much of it inside; in a plane, the distance itself.
  const inside = (m, x) => (!round(m) ? x : m.shape.geometry === 'cylinder' ? Math.PI * x * x : (4 / 3) * Math.PI * x * x * x);
  const holding = (m, v) => (!round(m) ? v : m.shape.geometry === 'cylinder' ? Math.sqrt(Math.max(0, v) / Math.PI)
    : Math.cbrt((3 * Math.max(0, v)) / (4 * Math.PI)));

  /**
   * The share of the column's water between the inlet and a place on its axis, 0 to 1: what the water has to fill to get
   * there. In a plane of one porosity the share of its length.
   */
  function crossed(m, x, leftward = false) {
    const L = m.length;
    if (m.shape.plain) return (leftward ? L - x : x) / L;
    let face = start(m);
    let before = 0;
    let all = 0;
    m.width.forEach((w, c) => {
      const next = face + w;
      const part = x >= next ? 1 : x <= face ? 0 : (inside(m, x) - inside(m, face)) / (inside(m, next) - inside(m, face));
      before += part * m.shape.water[c];
      all += m.shape.water[c];
      face = next;
    });
    return leftward ? 1 - before / all : before / all;
  }

  /** How far from the inlet a front has come, in metres, that has cleared `v` of the column, in what its cells' volumes are in. */
  function cleared(m, v, leftward = false) {
    if (!round(m)) return v;
    const a = m.shape.inner;
    const b = a + m.length;
    return leftward ? b - holding(m, inside(m, b) - v) : holding(m, inside(m, a) + v) - a;
  }

  /** Where the material changes: the place on the axis, and what each side of it is made of, [name, value] each. */
  function steps(m) {
    if (!m.layers) return [];
    const faces = [start(m)];
    for (const w of m.width) faces.push(faces[faces.length - 1] + w);
    return m.layers.slice(1).map((l, j) => ({ x: faces[l.from], before: m.layers[j].values, after: l.values }));
  }
  /** What the layer of cell c is made of, or null where the column is of one material. */
  const layerAt = (m, c) => { const l = (m.layers || []).find((x) => c >= x.from && c <= x.to); return l ? l.values : null; };
  /** Where the material of m changes, on the axis of a chart of model `on` (along). */
  const changes = (m, on = m) => steps(m).map((s) => (round(m) && round(on) ? s.x : start(on) + (s.x - start(m))));

  /**
   * Thin lines on a chart at such places, as Plotly's shapes: up it where the column is along x, or `across` it where it is
   * along y, in `colour`, the page's own for text. On a `map`, whose cells may be of any colour, each is black on white, to be
   * seen on them all. `axes`: which of the chart's, where it has two pictures.
   */
  function lines(places, colour, { across = false, map = false, axes = ['x', 'y'] } = {}) {
    const [x, y] = axes;
    const inks = map ? [['rgba(255, 255, 255, 0.65)', 3], ['rgba(0, 0, 0, 0.8)', 1]] : [[colour, 1]];
    return places.flatMap((p) => inks.map(([color, width]) => ({ type: 'line', layer: 'above', opacity: map ? 1 : 0.5, line: { color, width },
      ...(across ? { xref: `${x} domain`, x0: 0, x1: 1, yref: y, y0: p, y1: p } : { xref: x, x0: p, x1: p, yref: `${y} domain`, y0: 0, y1: 1 }) })));
  }

  const listed = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
  /** The places that all the runs of a sweep change at, each run's a list of its own: none where they are not the same in all. */
  const shared = (lists) => (lists.length && lists.every((xs) => xs && xs.length === lists[0].length
    && xs.every((x, i) => Math.abs(x - lists[0][i]) <= 1e-9 * Math.abs(x))) ? lists[0] : []);
  /**
   * What the lines are, for the note of a chart of column m, their places too where they are four at most -- radii in a
   * cylinder and a sphere, or distances from an end of it where `plain` --; and that they are this run's, where a run drawn
   * beside it changes at `others`. '' where there are none.
   */
  function lined(places, m, others = places, plain = false) {
    const [f, sign] = plain ? unitTo(m.length) : measure(m);
    const said = (xs) => listed(xs.map((x) => figured(x, f)));
    const n = places.length;
    if (!n) return '';
    return `the ${n > 4 ? `${n} ` : ''}thin line${n > 1 ? 's' : ''}${n > 4 ? '' : ` at ${round(m) && !plain ? 'r = ' : ''}${said(places)} ${sign}`} ${n > 1 ? 'are' : 'is'} where the material changes${
      said(others) === said(places) ? '' : ' in this run'}`;
  }
  const values = (list, number) => listed(list.map(([name, v]) => `${name} ${number(v)}`));

  /** The column in a few words, for a sentence that begins with it: `cells`, how the page writes how many there are. */
  function what(m, { cells }) {
    if (!round(m)) return `a column of ${cells(m.fracture)} over ${span(m)}`;
    const { geometry, inner } = m.shape;
    if (solid(m)) return `a ${geometry} of ${span(m)} in radius, in ${cells(m.fracture)}`;
    const [f, sign] = measure(m);
    return `a hollow ${geometry} from ${figured(inner, f)} to ${figured(reach(m), f)} ${sign} in radius, in ${cells(m.fracture)}`;
  }

  /** What the column is made of, where that is not the same all along it, in a sentence without its stop; or ''. */
  function made(m, { number }) {
    if (!m.byCell || !m.byCell.length) return '';
    if (!m.layers) return `By the cell, ${listed(m.byCell.map(([name, v]) => `${name} from ${number(Math.min(...v))} to ${number(Math.max(...v))}`))}`;
    const [f, sign] = measure(m);
    const ends = [start(m), ...steps(m).map((s) => s.x), reach(m)].map((x) => figured(x, f));
    return `${m.layers.length} layers${round(m) ? ', by radius' : ''}: ${m.layers.map((l, j) => `${ends[j]} to ${ends[j + 1]} ${sign}, `
      + values(l.values, number)).join('; ')}`;
  }

  // Of the species of a run, what is so little beside the most there is of any is left out of the choice; and a species that
  // differs from cell to cell by less of itself than this is one flat line.
  const TRACE = 1e-9;
  const FLAT = 1e-3;
  /**
   * Which of `names` a chart along column m opens on when nobody has chosen, by its run r ({ n, width, states }): the first of
   * them, in the order the text has them, that at some time differs from cell to cell by half as much of itself as the one that
   * differs most. '' where all of them are the same all along.
   */
  function telling(m, r, names) {
    const stride = m.stride || 1;
    const step = Math.max(1, Math.floor(r.n / 200));
    const all = names.map((nm) => {
      const k = m.species.indexOf(nm);
      let apart = 0;
      let most = 0;
      for (let i = r.n - 1; i >= 0; i -= step) {
        let lo = Infinity;
        let hi = -Infinity;
        for (let c = 0; c < m.fracture; c++) {
          const v = r.states[i * r.width + c * stride * m.nspecies + k];
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        if (hi - lo > apart) apart = hi - lo;
        if (hi > most) most = hi;
      }
      return { nm, apart, most };
    });
    const top = Math.max(0, ...all.map((x) => x.most));
    const part = (x) => (x.most > TRACE * top ? x.apart / x.most : 0);
    const best = Math.max(0, ...all.map(part));
    return best > FLAT ? all.find((x) => part(x) >= best / 2).nm : '';
  }

  return { round, solid, title, head, unitTo, written, measure, span, tabled, at, along, beside, place, into, offered, end, per, unit, crossings, crossed, cleared, steps, layerAt,
    changes, shared, lines, lined, values, what, made, telling };
}));

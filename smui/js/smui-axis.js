/* ==========================================================================
   SMUI.HTML: AXIS SETTINGS (the plot core's axes)

   JMP's Axis Settings on every report graph: double-click a numeric axis
   (its tick labels), or right-click it for its menu; the red triangle's
   Axis Settings lists the graphs' axes too (for the keyboard and a phone).
   The window sets the scale (linear or log), the minimum, the maximum,
   the increment between ticks, the order (reversed or not) and reference
   lines (at a value, or over a range, with a label, a colour and a
   style). They are drawn through Plotly's axis type, range, tick0/dtick
   and shapes, and kept in the report's spec, options.axisSettings, by
   graph and axis, so a redraw, every By group and a saved project keep
   them. The graph's matplotlib code (the code block right under it) gets
   the same settings before its plt.show().

   A graph is known by the outlines it sits in, its title and its place
   among the graphs of that title there (or by opts.key); an axis by its
   Plotly name, axes that match another taking the settings of that one.

   A graph whose platform keeps its own axis settings passes opts.axes =
   { get(name), set(name, settings), own(name) -> { log, reversed } (the
   axis without settings), menu(name, info) -> more items } (Graph
   Maker, by the columns on its axes): the settings are then the
   platform's to store, to draw and to write into its code; this module
   gives it the window, the menu and the drawing helpers (patch,
   refShapes).

   A right-click in the plot itself shows opts.plotMenu() when a platform
   gives one (the graph's Marker Size and Transparency).

   In the code, the Plotly axes 'xaxis' and 'yaxis' are the figure's first
   axes; opts.axisCode(name) gives the Python of the axes of any axis (or
   null: not in the code). An axis that serves more than one subplot (the
   value axis of Distribution's histogram and its box plot) says so with
   opts.axisAlso(name) -> { plotly: [the other subplots' axes across it],
   code: [the Python of their axes] }: its reference lines cross those
   too (their labels once). A platform whose own code already gives its axes
   of times and dates their ticks says so with opts.ticksInCode.

   An axis of a column of times (seconds after midnight) has its ticks at
   whole minutes and hours, written as times, and one of dates at the days
   and months of the calendar: see "axes of times and of dates" below.

   A settings object: { log, min, max, inc, reverse, refs: [{ value, to,
   label, color, dash }] }, every part optional; min, max and the values
   in the axis's units (an axis of dates: milliseconds since 1970, one of
   times: seconds after midnight, as the page keeps them). On a log scale the
   increment is the ratio between two ticks (10: a tick at each power of ten
   from the minimum); on an axis of dates it is a number of days, or 'M3'
   for three calendar months.
   ========================================================================== */
(function (root) {
  'use strict';
  const SM = root.SM;
  const { el, fmt, digitsFor, fmtTime, isTime, isDate, isSpan, isTimely, formatDate, fmtAs, SPAN_UNITS } = SM.util;

  // Reference line colours: [key, label, light theme, dark theme]. The code
  // under a graph draws in the light theme's, as a document does.
  const COLORS = [['gray', 'Gray', '#5d6773', '#adb6c0'], ['red', 'Red', '#b0413e', '#f08a80'], ['blue', 'Blue', '#1f4e79', '#8fb8e8'], ['green', 'Green', '#3a7d44', '#86c98f'], ['orange', 'Orange', '#b8651b', '#f0a860']];
  const DASHES = [['solid', 'Solid', '-'], ['dash', 'Dashed', '--'], ['dot', 'Dotted', ':']];
  const DAY = 86400000;
  const PX = 0.72;         // matplotlib points per page pixel (the figures are drawn at 100 pixels an inch)
  const MOST_TICKS = 500;

  const isDark = () => SM.util.themeColors().dark;
  const colorOf = (key, dark = isDark()) => { const c = COLORS.find((x) => x[0] === key) || COLORS[0]; return dark ? c[3] : c[2]; };
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`; };
  const axisName = (short) => `${short[0]}axis${short.slice(1)}`;        // 'x2' -> 'xaxis2'
  const shortOf = (name) => `${name[0]}${name.slice(5)}`;                // 'xaxis2' -> 'x2'
  const isAxis = (k) => /^[xy]axis\d*$/.test(k);
  const finite = (v) => typeof v === 'number' && Number.isFinite(v);
  // A position on a date axis as Plotly takes it: the page's dates are UTC milliseconds, and Plotly reads a
  // number given for a range, a tick start or a shape in the browser's local time (an hour or two off in
  // Europe); a date as text it reads as written. UTC, to the millisecond.
  const dateText = (ms) => new Date(ms).toISOString().replace('T', ' ').replace('Z', '');
  // an axis title as the page gave it to Plotly (escaped, perhaps in <b>), as plain text
  const plain = (s) => String(s || '').replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#37;/g, '%').replace(/&amp;/g, '&');
  // the title of an axis of the drawn graph (of its _fullLayout, F), as plain text: '' where it has none, for which Plotly keeps
  // words of its own there (Click to enter X axis title)
  const titleOf = (F, axis) => {
    const text = (axis && axis.title && axis.title.text) || '';
    return Object.values(F._dfltTitle || {}).includes(text) ? '' : plain(text);
  };

  /* ---- settings --------------------------------------------------------------- */
  function clean(s) {
    if (!s || typeof s !== 'object') return null;
    const out = {};
    if (typeof s.log === 'boolean') out.log = s.log;
    if (finite(s.min)) out.min = s.min;
    if (finite(s.max)) out.max = s.max;
    if ((finite(s.inc) && s.inc > 0) || SM.dates.monthsIn(s.inc)) out.inc = s.inc;
    if (typeof s.reverse === 'boolean') out.reverse = s.reverse;
    const refs = (Array.isArray(s.refs) ? s.refs : []).filter((r) => r && finite(r.value)).map((r) => ({
      value: r.value, to: finite(r.to) && r.to !== r.value ? r.to : null, label: r.label ? String(r.label) : '',
      color: COLORS.some((c) => c[0] === r.color) ? r.color : 'gray', dash: DASHES.some((d) => d[0] === r.dash) ? r.dash : 'solid',
    }));
    if (refs.length) out.refs = refs;
    return Object.keys(out).length ? out : null;
  }

  // An increment of dates as the step it is (SM.dates): of so many days, or of months.
  const stepOf = (inc) => (SM.dates.monthsIn(inc) ? inc : inc * DAY);

  /* An axis of a Plotly layout with the settings applied (a new object): the
     type, the range (an end left empty stays as the report draws it: its
     own end when it fixed its range, else automatic), the ticks (every
     increment from the minimum, or from 0; on a log scale from the minimum
     or 1, the increment the ratio between ticks; on an axis of dates the
     increment in days or months), the order. dated: an axis of numbers that
     are dates. */
  function patch(A0, s, { dated = false } = {}) {
    const A = { ...(A0 || {}) };
    s = clean(s);
    if (!s) return A;
    const type0 = (A0 && A0.type) || 'linear';
    const date = type0 === 'date';
    if (s.log != null && !date && type0 !== 'category' && type0 !== 'multicategory') A.type = s.log ? 'log' : 'linear';
    const log = A.type === 'log';
    const same = (A.type || 'linear') === type0;
    const was = A0 && Array.isArray(A0.range) && A0.range.length === 2 && A0.range.every(finite) && !A0.autorange ? A0.range : null;
    const rev0 = !!(A0 && (A0.autorange === 'reversed' || (was && was[0] > was[1])));
    const rev = s.reverse != null ? s.reverse : rev0;
    const unit = (v) => (v == null ? null : log ? Math.log10(v) : v);
    const own = was && same ? [Math.min(...was), Math.max(...was)] : null;
    let lo = unit(s.min ?? null), hi = unit(s.max ?? null);
    if (lo != null && hi == null && own) hi = own[1];
    if (hi != null && lo == null && own) lo = own[0];
    const at = (v) => (v == null || !date ? v : dateText(v));
    if (lo != null && hi != null) { A.range = (rev ? [hi, lo] : [lo, hi]).map(at); A.autorange = false; }
    else if (lo != null) { A.range = (rev ? [null, lo] : [lo, null]).map(at); A.autorange = rev ? 'max reversed' : 'max'; }
    else if (hi != null) { A.range = (rev ? [hi, null] : [null, hi]).map(at); A.autorange = rev ? 'min reversed' : 'min'; }
    else if (rev !== rev0 || (!same && A0 && Array.isArray(A0.range))) {
      // turned round, or the report's own range was in the other scale
      if (was && same) A.range = [was[1], was[0]].map(at);
      else { delete A.range; A.autorange = rev ? 'reversed' : true; }
    }
    if (s.inc) {
      A.tickmode = 'linear';
      delete A.tickvals; delete A.ticktext; delete A.nticks;
      if (log) { A.dtick = Math.log10(s.inc); A.tick0 = Math.log10(s.min ?? 1); }
      else if (date || dated) { const from = s.min ?? SM.dates.stepDate(0, stepOf(s.inc)); A.dtick = stepOf(s.inc); A.tick0 = date ? dateText(from) : from; }
      else { A.dtick = s.inc; A.tick0 = s.min ?? 0; }
    }
    return A;
  }

  /* The reference lines of an axis as Plotly shapes and annotations: axis the
     axis's short name ('x2'), anchor the axis across it ('y2'), which the
     lines span. A label sits inside the plot, by the line's far end. */
  function refShapes(s, letter, axis, anchor, { log = false, dark = isDark(), labels = true, date = false } = {}) {
    const shapes = [], annotations = [];
    s = clean(s);
    const along = !anchor || anchor === 'free' ? 'paper' : `${anchor} domain`;
    const at = (v) => (date ? dateText(v) : v);        // a date axis: the date as text (dateText)
    for (const r of (s && s.refs) || []) {
      const col = colorOf(r.color, dark);
      const a = r.to != null ? Math.min(r.value, r.to) : r.value, b = r.to != null ? Math.max(r.value, r.to) : r.value;
      const span = (u, v) => (letter === 'x' ? { xref: axis, yref: along, x0: at(u), x1: at(v), y0: 0, y1: 1 } : { xref: along, yref: axis, x0: 0, x1: 1, y0: at(u), y1: at(v) });
      if (r.to != null) shapes.push({ type: 'rect', layer: 'below', line: { width: 0 }, fillcolor: rgba(col, 0.16), ...span(a, b) });
      else shapes.push({ type: 'line', layer: 'above', line: { color: col, width: 1.5, dash: r.dash }, ...span(a, a) });
      if (r.label && labels) {
        const mid = r.to != null ? (log ? Math.sqrt(a * b) : (a + b) / 2) : a;
        const pos = log ? Math.log10(mid) : date ? dateText(mid) : mid;      // an annotation on a log axis takes the log
        const text = SM.report.plotlyText(r.label);
        annotations.push(letter === 'x'
          ? { xref: axis, yref: along, x: pos, y: 1, xanchor: 'left', yanchor: 'top', xshift: 3, text, showarrow: false, font: { size: 10, color: col } }
          : { xref: along, yref: axis, x: 1, y: pos, xanchor: 'right', yanchor: 'bottom', text, showarrow: false, font: { size: 10, color: col } });
      }
    }
    return { shapes, annotations };
  }

  /* A layout with every axis's settings of S ({ axisName: settings }) applied:
     each axis, the axes that match it, and their reference lines. */
  function applyAll(L0, S, dark = isDark(), also = null, dated = () => false) {
    if (!S) return L0;
    const L = { ...L0 };
    const shapes = [...(L0.shapes || [])], annotations = [...(L0.annotations || [])];
    let any = false;
    for (const [master, s0] of Object.entries(S)) {
      const s = clean(s0);
      if (!s || !isAxis(master)) continue;
      any = true;
      const members = [master, ...Object.keys(L).filter((k) => isAxis(k) && k !== master && k[0] === master[0] && L[k] && L[k].matches === shortOf(master))];
      for (const m of members) {
        L[m] = patch(L[m], s, { dated: dated(m) });
        const anchor = L[m].anchor || (m[0] === 'x' ? 'y' : 'x');
        const kind = { log: L[m].type === 'log', date: L[m].type === 'date', dark };
        const r = refShapes(s, m[0], shortOf(m), anchor, kind);
        shapes.push(...r.shapes);
        annotations.push(...r.annotations);
        // the other subplots the axis serves (axisAlso): the lines across them too
        for (const other of (also && (also(m) || {}).plotly) || []) shapes.push(...refShapes(s, m[0], shortOf(m), other, { ...kind, labels: false }).shapes);
      }
    }
    if (!any) return L0;
    L.shapes = shapes;
    L.annotations = annotations;
    return L;
  }

  /* ---- where a graph's settings live --------------------------------------------- */
  /* The graph's key in the report: the outlines it is in (under the report's
     top one, whose title names the By group), its title, and its place
     among the graphs of that title there. */
  function keyOf(p) {
    if (p._axisKey) return p._axisKey;
    if (p.opts.key != null) return (p._axisKey = String(p.opts.key));
    const box = p.box;
    if (!box.isConnected) return null;
    const titles = [];
    for (let ob = box.closest('.sm-ob'); ob; ob = ob.parentElement ? ob.parentElement.closest('.sm-ob') : null) {
      if (ob.classList.contains('level-0')) break;
      const h = ob.querySelector(':scope > .sm-ob-head > h2, :scope > .sm-ob-head > h3, :scope > .sm-ob-head > h4');
      titles.unshift(h ? h.textContent : '');
    }
    const host = box.closest('.sm-ob-body, .sm-reportcontent');
    const t = p.opts.title || '';
    let i = 0;
    if (host) for (const b of host.querySelectorAll('.sm-plot')) { if (b === box) break; if (b._plot && (b._plot.opts.title || '') === t && b.closest('.sm-ob-body, .sm-reportcontent') === host) i++; }
    return (p._axisKey = `${titles.join(' › ')}\u0001${t}\u0001${i}`);
  }

  // The report's settings of a graph ({ axisName: settings }), or null.
  function stored(p) {
    const rep = p.report;
    const all = rep && rep.spec && rep.spec.options && rep.spec.options.axisSettings;
    const k = all ? keyOf(p) : null;
    return (k && all[k]) || null;
  }

  function get(p, master) {
    if (p.opts.axes) return clean(p.opts.axes.get(master));
    const s = stored(p);
    return clean(s && s[master]);
  }

  function put(p, master, s) {
    s = clean(s);
    if (p.opts.axes) { p.opts.axes.set(master, s); return; }
    const rep = p.report;
    if (!rep || !rep.spec) return;
    const o = rep.spec.options || (rep.spec.options = {});
    const all = { ...(o.axisSettings || {}) };
    const k = keyOf(p);
    if (!k) return;
    const mine = { ...(all[k] || {}) };
    if (s) mine[master] = s; else delete mine[master];
    if (Object.keys(mine).length) all[k] = mine; else delete all[k];
    if (Object.keys(all).length) o.axisSettings = all; else delete o.axisSettings;
    rep.run();
  }

  /* The layout a graph is drawn with (smui-report.js calls this in draw()). */
  function layout(p, L) {
    if (p.opts.axes || p.opts.axisSettings === false) return L;
    return applyAll(L, stored(p), isDark(), p.opts.axisAlso || null, (name) => isDate(clockOf(p, name, L)));
  }

  /* ---- axes of times and of dates ------------------------------------------------------- */
  /* An axis of a column of times is one of seconds, and Plotly would put its
     ticks at 30,000 and 40,000; one of dates is one of milliseconds, with
     ticks at 1.72T. Here they stand at whole minutes and hours, or at days
     and months, written as times and dates, and so do the values in the
     texts that the mouse brings up, on a colour bar and on the axes of a
     3-D graph. Such an axis is one titled as a column of times or dates on
     a continuous scale is called ("start", "start Predicted",
     "Mean(start)"), or one that its platform says is (opts.clocks: { xaxis:
     the column's format }, or color for the colour bars; false for an axis
     titled so that holds something else, or for the whole graph). Lengths
     of time, such as the residuals of dates, have a format of their own
     ({ kind: 'span', unit }: SM.report.apart).
     The page works the ticks out, for three times the range on show, and
     again as that changes (a zoom, another size): p.clock keeps, for each
     such axis, { format, log (a log scale), own (the ticks set in Axis
     Settings), step, lo, hi, vals (a log scale's ticks), first (the first
     tick on show, where it has more text than others), view (what it showed
     as they were worked out) }. */
  const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200];
  const VALUES_OF = /^(?:Predicted |Mean )?(.+?)(?: (?:Actual|(?:Leverage )?Residuals?|LS Means|(?:Conditional |Jackknife )?Predicted(?: (?:P[=<].*|\(marginal\)|[\d.]+ quantile))?))?$/;
  const STAT_OF = /^(?:Mean|Median|Min|Max|Sum|Range|Std Dev|Std Err|First Quartile|Third Quartile|Moving Range|EWMA|CUSUM)\((.+)\)$/;

  /* The smallest step, in seconds, that puts no more than so many ticks in a
     span: under a second and from a day on 1, 2 and 5 with their tens. */
  function clockStep(span, most) {
    const raw = Math.max(span / most, 1e-6), tens = (x) => { const p = 10 ** Math.floor(Math.log10(x)); return [1, 2, 5, 10].map((m) => +(m * p).toPrecision(1)).find((s) => s >= x * (1 - 1e-9)); };
    if (!(raw > 0)) return 60;
    return raw <= 0.5 ? tens(raw) : STEPS.find((s) => s >= raw * (1 - 1e-9)) || 86400 * tens(raw / 86400);
  }

  // The steps, in seconds, that a bin of times may have, about so wide.
  const timeSizes = (raw) => {
    const of = (unit, x) => { const p = 10 ** Math.floor(Math.log10(x)); return [1, 2, 5, 10].map((m) => +(m * p).toPrecision(1) * unit); };
    return raw < 1 ? of(1, raw) : raw > 43200 ? [43200, ...of(86400, Math.max(1, raw / 86400))] : [...STEPS, 86400];
  };

  // The ticks among which a log axis has its own; and the steps of one that shows little more than a few hours.
  const TENS = [1, 2, 5], LOG_AT = [...[-6, -5, -4, -3, -2, -1].flatMap((k) => TENS.map((m) => +(m * 10 ** k).toPrecision(1))), ...STEPS, ...[1, 10, 100, 1000, 10000].flatMap((d) => TENS.map((m) => 86400 * m * d))];
  const wordsAt = (vals, step) => { const how = step < 0.001 ? { kind: 'time', digits: Math.min(6, Math.ceil(-Math.log10(step) - 1e-9)) } : SM.util.timeFormat(vals); return vals.map((v) => fmtTime(v, how)); };

  /* The ticks of a log axis of times, from lo to hi (seconds). */
  function clockLog(C, letter, lo, hi, length) {
    const wide = Math.max(hi / lo, 1 + 1e-9), from = lo / wide, to = hi * wide, px = letter === 'x' ? 58 : 34, at = (v) => (length * Math.log(v)) / Math.log(wide);
    const every = (step, value) => { const out = []; for (let k = 0; out.length < MOST_TICKS; k++) { const v = value(k * step); if (v > to) break; out.push(+v.toPrecision(12)); } return out; };
    let vals;
    if (C.own) vals = every(C.own.step, (d) => 10 ** (C.own.start + Math.ceil((Math.log10(from) - C.own.start) / C.own.step - 1e-9) * C.own.step + d));
    else {
      vals = LOG_AT.filter((v) => v >= from && v <= to).reduceRight((out, v) => (out.length && at(out[0]) - at(v) < px ? out : [v, ...out]), []);
      if (vals.filter((v) => v >= lo && v <= hi).length < 3) {
        const step = LOG_AT.find((s) => s >= hi || at(hi) - at(hi - s) >= px) || 86400;
        vals = every(step, (d) => Math.max(1, Math.ceil(from / step - 1e-9)) * step + d);
      }
    }
    const on = vals.filter((v) => v >= lo && v <= hi), words = wordsAt(on);      // (those on show in one way: with seconds only where one of them has some)
    return { step: vals.join(), lo: from, hi: to, vals, tickvals: vals, ticktext: vals.map((v) => words[on.indexOf(v)] || wordsAt([v])[0]) };
  }

  /* The ticks of an axis of times or dates that shows lo to hi over so many pixels. */
  function clockTicks(C, letter, lo, hi, length) {
    if (isDate(C.format)) return SM.dates.dateTicks(letter, lo, hi, length, C);
    if (isSpan(C.format)) return SM.dates.spanTicks(letter, lo, hi, length, C);
    if (C.log) return clockLog(C, letter, lo, hi, length);
    // (08:30 takes some 30 pixels along the axis, 08:30:15 some 45, and a line of text across it; ticks nearer one another only where a single one would show)
    const shown = (s) => Math.floor(hi / s + 1e-9) - Math.ceil(lo / s - 1e-9) + 1;
    let step = C.own ? C.own.step : 0;
    for (const px of C.own ? [] : letter === 'x' ? [58, 48, 40] : [34, 27, 20]) {
      step = clockStep(hi - lo, Math.max(2, length / px));
      if (letter === 'x' && step < 60) step = clockStep(hi - lo, Math.max(2, length / (1.28 * px)));
      if (shown(step) > 1) break;
    }
    const start = C.own ? C.own.start : 0, room = Math.max(hi - lo, step), vals = [];
    for (let k = Math.ceil((lo - room - start) / step - 1e-9), v = start + k * step; v <= hi + room && vals.length < 3 * MOST_TICKS; v = start + ++k * step) vals.push(+v.toFixed(6));
    return { step, lo: lo - room, hi: hi + room, tickvals: vals, ticktext: wordsAt(vals, step) };
  }

  // The format of the column of times or dates on an axis of a layout, or null: as the report says, or by the title of the axis or of
  // one that shares its range (of a matrix of graphs, the outermost axes only have titles).
  function clockOf(p, name, L) {
    const all = [name, ...sharing(L, name)], said = p.opts.clocks && all.find((n) => p.opts.clocks[n] !== undefined);
    if (said) return isTimely(p.opts.clocks[said]) ? p.opts.clocks[said] : null;
    for (const n of all) { const f = clockNamed(p.table, (L[n] || {}).title); if (f) return f; }
    return null;
  }

  // The format of the column of times or dates whose values, or lengths of time between them, a title (Plotly's) says are there, or null.
  const APART = /^(?:Range|Std Dev|Std Err|Moving Range|CUSUM)\(|[^e] Residuals?$/, TOTAL = /^Sum\(/;       // (a Leverage Residual stands about the mean)
  function clockNamed(t, title) {
    const text = plain(typeof title === 'string' ? title : title && title.text);
    if (!text || !t || !t.columns) return null;
    const called = (s) => t.columns.find((c) => c.name === s), own = called(text), c = own || called((STAT_OF.exec(text) || VALUES_OF.exec(text) || [])[1]);
    if (!c || !c.isNumeric || c.modelingType !== 'continuous') return null;
    return (!own && TOTAL.test(text) && isDate(c.format) ? null : !own && APART.test(text) ? SM.report.apart(c) : SM.report.like(c)).like || null;
  }

  // The axis along which a trace of bars has their lengths.
  const lengthsOn = (t) => (t.orientation === 'h' ? 'x' : 'y');
  // The axes that share their range with an axis of a layout, that one among them.
  function sharing(L, name) {
    const of = (n) => (L[n] && L[n].matches ? axisName(L[n].matches) : n);
    return Object.keys(L).filter((k) => isAxis(k) && k[0] === name[0] && of(k) === of(name));
  }

  /* What the traces have on an axis, [lo, hi], where the layout does not say;
     null when they have nothing there, or texts. */
  function spanOn(p, name, A) {
    const log = A.type === 'log', r = (Array.isArray(A.range) ? A.range : []).map((v) => (log && finite(v) ? 10 ** v : v)), letter = name[0], short = shortOf(name);
    if (r.length === 2 && r.every(finite)) return [Math.min(...r), Math.max(...r)];
    let lo = Infinity, hi = -Infinity;
    const take = (v) => { if (finite(v) && (v > 0 || !log)) { if (v < lo) lo = v; if (v > hi) hi = v; } };
    for (const t of p.traces) {
      if ((t[`${letter}axis`] || letter) !== short) continue;
      const base = t.type === 'bar' && lengthsOn(t) === letter ? t.base : null, foot = (i) => (Array.isArray(base) ? base[i] : base);
      for (const list of [t[letter], t.lowerfence, t.upperfence]) {
        if (!list || !list.length) continue;
        for (let i = 0; i < list.length; i++) {
          const v = list[i];
          if (typeof v === 'string') return null;
          if (base == null) take(v); else if (finite(v)) { take(foot(i)); take(foot(i) + v); }
        }
      }
      const E = t[`error_${letter}`], up = E && E.visible !== false && E.array;
      if (up && t[letter]) t[letter].forEach((v, i) => { if (finite(v)) { take(v + up[i]); take(v - ((E.arrayminus || up)[i])); } });
    }
    if (!(lo <= hi)) return null;
    const from = r.find(finite);                 // (an end that Axis Settings gives)
    return from == null ? [lo, hi] : [Math.min(lo, from), Math.max(hi, from)];
  }

  // The same with the axes of the layout L that share the axis's range.
  function spanOf(p, name, L) {
    const all = sharing(L, name).map((k) => spanOn(p, k, L[k])).filter(Boolean);
    return all.length ? [Math.min(...all.map((r) => r[0])), Math.max(...all.map((r) => r[1]))] : null;
  }

  /* The ends of an axis of dates where Plotly would begin it at 0, which is
     1970, under bars and areas; and of one with a single value, a length of
     time too, which Plotly would show with a millisecond on either side.
     Null where the axis is as Plotly has it. p: the graph, or no more than
     its { traces }. */
  function roomOf(p, name, L, format) {
    const A = L[name];
    if (!(isDate(format) || isSpan(format)) || A.type === 'log' || (Array.isArray(A.range) && A.range.length === 2 && A.range.every(finite))) return null;
    const span = spanOf(p, name, L);
    if (!span) return null;
    const [lo, hi] = span, letter = name[0], on = new Set(sharing(L, name).map(shortOf)), zero = /^(?:tozero|nonnegative)$/.test(A.rangemode || '')
      || p.traces.some((t) => on.has(t[`${letter}axis`] || letter) && ((t.type === 'bar' && t.base == null && lengthsOn(t) === letter) || t.fill === `tozero${letter}`));
    if (!(lo === hi ? isDate(format) || !zero : isDate(format) && zero)) return null;
    const pad = lo < hi ? 0.05 * (hi - lo) : isSpan(format) ? SPAN_UNITS[format.unit][0] : format.kind === 'date' ? DAY : DAY / 24;
    const ends = (Array.isArray(A.range) ? A.range : []).slice(), rev = /reversed/.test(String(A.autorange || '')), also = labelEnd(A);
    if (rev) ends.reverse();
    return [ends[0] ?? lo - pad, ends[1] ?? Math.max(hi + pad, also ?? -Infinity)];
  }
  // How far an axis is to go for the labels at the ends of its bars (Graph Maker's rooms()).
  const labelEnd = (A) => (A.autorangeoptions && finite(A.autorangeoptions.include) ? A.autorangeoptions.include : null);

  function roomy(p, name, L, format) {
    const ends = roomOf(p, name, L, format);
    if (!ends) return;
    if (isDate(format)) delete L[name].rangemode;
    const also = labelEnd(L[name]);
    L[name].autorangeoptions = { ...(also == null ? {} : { include: also }), minallowed: ends[0], maxallowed: ends[1] };
  }

  // The words for the numbers of a hover text: Plotly asks for the one of "+30600" (hoverformat below), and looks for it as in an object.
  const HOVER = '+.15~g';
  const numberOf = (s) => (/^[-+−][\d.]/.test(s) ? Number(s.replace('−', '-')) : NaN);
  const wordsOf = (format) => new Proxy({}, {
    get: (none, k) => (k === 'hasOwnProperty' ? (s) => !Number.isNaN(numberOf(String(s))) : typeof k === 'string' && !Number.isNaN(numberOf(k)) ? fmtAs(numberOf(k), format) : undefined),
  });

  /* The layout a graph is about to be drawn with (smui-report.js, draw()): its axes of times and dates, and those with one end set. */
  function clocks(p, L) {
    p.clock = null;
    if (p.opts.clocks !== false) timed(p, L);
    named(p, L);
    inFull(p, L);
    for (const name of Object.keys(L).filter(isAxis)) oneEnd(p, name, L);
  }

  /* ---- axes whose ticks are names ----
     An axis of levels (of columns, of rows) has a tick with a name for each.
     Plotly measures every one it is given against the others, in a time that
     grows as the square of their number: the page stood still for minutes
     over a column with 1500 names. Such an axis names as many of them as
     stand clear of each other, from the first one on, and others as that
     changes (a zoom, another size): p.names keeps, for each, all its places
     and names, which of them are on show, and the view they are for. An axis
     with few names keeps them all. */
  const NAME_PX = 11, FEW_NAMES = 30;
  // Every how manieth of k names, evenly spaced over so many pixels, is on show (1: all of them).
  const namesStep = (k, length) => (k > FEW_NAMES ? Math.max(1, Math.ceil((k * NAME_PX) / Math.max(1, length) - 1e-9)) : 1);

  // The names on show between lo and hi over so many pixels (and as far again on either side, for who moves the axis).
  function namesFor(N, lo, hi, length) {
    const wide = hi - lo, clear = ((wide * NAME_PX) / Math.max(1, length)) * (1 - 1e-9), at = [];
    let last = -Infinity;
    for (const i of N.order) {
      const v = N.vals[i];
      if (v - last < clear) continue;
      last = v;
      if (v >= lo - wide && v <= hi + wide) at.push(i);
    }
    return at;
  }

  function named(p, L) {
    p.names = null;
    for (const name of Object.keys(L).filter(isAxis)) {
      const A = L[name], vals = A.tickvals, text = A.ticktext;
      if (!['linear', '-', undefined, null].includes(A.type) || (p.clock && p.clock[name])) continue;
      if (!Array.isArray(vals) || !Array.isArray(text) || vals.length <= FEW_NAMES || text.length !== vals.length || !vals.every(finite)) continue;
      const N = { vals, text, order: vals.map((_, i) => i).sort((a, b) => vals[a] - vals[b]), view: null };
      const r = Array.isArray(A.range) && A.range.length === 2 && A.range.every(finite) ? A.range : [vals[N.order[0]] - 0.5, vals[N.order[vals.length - 1]] + 0.5];
      const D = Array.isArray(A.domain) ? A.domain[1] - A.domain[0] : 1;
      N.at = namesFor(N, Math.min(...r), Math.max(...r), D * Math.max(60, name[0] === 'x' ? p.width - 70 : p.height - 50));
      if (N.at.length < vals.length) Object.assign(A, { tickvals: N.at.map((i) => vals[i]), ticktext: N.at.map((i) => text[i]) });
      (p.names = p.names || {})[name] = N;
    }
  }

  // The same for what a drawn graph shows now, once for a view of a graph of one size (see clockAgain): into upd, for Plotly.
  function namesAgain(p, fl, upd) {
    for (const [name, N] of Object.entries(p.names || {})) {
      const A = fl[name];
      if (!A || !Array.isArray(A.range) || !A.range.every(finite)) continue;
      const r = [Math.min(...A.range), Math.max(...A.range)], size = `${fl.width} × ${fl.height}`, V = N.view;
      if (V && V.size === size && r.every((v, i) => Math.abs(v - V.r[i]) < 0.05 * (r[1] - r[0]))) continue;
      N.view = { r, size };
      const at = namesFor(N, ...r, A._length || (name[0] === 'x' ? p.width : p.height));
      if (at.length === N.at.length && at.every((i, k) => i === N.at[k])) continue;
      N.at = at;
      Object.assign(upd, { [`${name}.tickvals`]: at.map((i) => N.vals[i]), [`${name}.ticktext`]: at.map((i) => N.text[i]) });
    }
  }

  /* The axes whose numbers all lie far from zero beside what is between them
     (seconds since 1970, metres north of the equator): these are written in
     full, where Plotly would have 1.073741822B, and in a hover text with the
     digits that tell the points apart. So are a trace's colours. */
  const FULL = '.15~g';

  /* So many of these numbers under a graph as stand side by side, where Plotly
     would have more, turn them and let them run out of the graph. A step that
     leaves no two of them is none: they are turned then, with room below. */
  function fewer(p, name, L, full) {
    const A = L[name], M = L.margin || {}, [lo, hi] = full[name], big = (r) => Math.max(...r.map(Math.abs)), most = big(full[name]), font = 0.6 * ((A.tickfont && A.tickfont.size) || 11);
    if (name[0] !== 'x' || A.type === 'log' || A.dtick != null || (A.tickmode && A.tickmode !== 'auto') || most >= 1e15 || most < 1e-4) return;
    const left = Math.max(M.l ?? 60, ...Object.keys(full).filter((k) => k[0] === 'y').map((k) => 6.6 * Math.log10(Math.max(1, big(full[k]))) + 40));       // (Plotly makes room for such numbers on the left)
    const length = (Array.isArray(A.domain) ? A.domain[1] - A.domain[0] : 1) * Math.max(60, p.width - left - (M.r ?? 14)), wide = (Array.isArray(A.range) && A.range.every(finite) ? 1 : 1.1) * (hi - lo);
    const stepOf = (n) => { const base = 10 ** Math.floor(Math.log10(wide / n)); return base * ([2, 5, 10].find((q) => q >= wide / n / base - 1e-9)); };       // (as Plotly chooses it)
    const fits = (step) => (step / wide) * length >= font * (Math.max(1, Math.floor(Math.log10(most)) + 1) + (step < 1 ? 1 - Math.floor(Math.log10(step) + 1e-9) : 0) + (lo < 0 ? 1 : 0) + 1);
    let n = A.nticks > 0 ? A.nticks : Math.min(9, Math.max(4, length / 80)) + 1;
    if (fits(stepOf(n))) return;
    for (n = Math.ceil(n) - 1; n > 0 && !fits(stepOf(n)); n--);
    const step = n > 0 ? stepOf(n) : 0;
    if (step && Math.floor(hi / step) - Math.ceil(lo / step) >= 1) { (p.few = p.few || {})[name] = [n, A.nticks]; A.nticks = n; } else if (A.automargin == null) A.automargin = true;
  }

  function inFull(p, L) {
    const digits = (ends) => (ends ? digitsFor(Math.max(Math.abs(ends[0]), Math.abs(ends[1])), ends[1] - ends[0]) : 0), full = {};
    const plain = (A) => ['linear', 'log', '-', undefined, null].includes(A.type) && (!A.tickformat || A.tickformat === FULL) && !A.labelalias && !A.ticktext;
    for (const name of Object.keys(L).filter(isAxis)) {
      const A = L[name], again = A.tickformat === FULL, ends = plain(A) ? spanOf(p, name, L) : null, sig = digits(ends), few = p.few && p.few[name];       // (again: of a graph that is redrawn)
      if (few && A.nticks === few[0]) { if (few[1] == null) delete A.nticks; else A.nticks = few[1]; }
      if (sig) { Object.assign(A, { tickformat: FULL, hoverformat: (!again && A.hoverformat) || `.${sig}~g` }); full[name] = ends; }
      else if (again) { delete A.tickformat; delete A.hoverformat; }
    }
    for (const name of Object.keys(full)) fewer(p, name, L, full);
    for (const t of p.traces) {
      ownTexts(t, (name) => full[name]);
      const M = barOf(t), sig = M && plain(M.colorbar) ? digits(endsOf(M === t ? t.z : Array.isArray(M.color) ? M.color : [])) : 0;
      if (!sig) continue;
      M.colorbar = { ...M.colorbar, tickformat: FULL };
      if (M !== t) continue;
      t.zhoverformat = t.zhoverformat || `.${sig}~g`;
      if (t.hovertemplate) t.hovertemplate = every(t.hovertemplate, (s) => String(s).replace(/%\{z:[^}]*\}/g, '%{z}'));
    }
    if (!L.scene) return;
    const S = { ...L.scene };
    for (const name of ['xaxis', 'yaxis', 'zaxis']) {
      const sig = S[name] && plain(S[name]) ? digits(sceneSpan(p, name)) : 0;
      if (sig) S[name] = { ...S[name], tickformat: FULL, hoverformat: `.${sig}~g` };
    }
    L.scene = S;
  }

  /* An axis with one of its ends set (Axis Settings: a range with a null in
     it). Plotly 2.27 forgets such a range once the graph gets another width,
     but keeps the options of the range it finds itself: the end becomes one.
     An end past all that is drawn would turn the axis round; the axis then
     goes on from there as far as the graph is wide. */
  function oneEnd(p, name, L) {
    const A = L[name];
    if (!A || !Array.isArray(A.range) || A.range.length !== 2 || (A.range[0] == null) === (A.range[1] == null)) return;
    const rev = /reversed/.test(String(A.autorange || '')), log = A.type === 'log', num = (v) => (typeof v === 'string' ? Date.parse(`${v.replace(' ', 'T')}Z`) : v);
    const bare = { ...L, ...Object.fromEntries(sharing(L, name).map((k) => [k, { ...L[k], range: undefined }]))};
    const [lo, hi] = rev ? A.range.slice().reverse() : A.range, span = A.type === 'date' ? null : spanOf(p, name, bare);
    const data = span && span.map((v) => (log ? Math.log10(v) : v)), wide = data ? data[1] - data[0] || 1 : 0;
    if (data && (lo != null ? lo >= data[1] : hi <= data[0])) { A.range = lo != null ? [lo, lo + wide] : [hi - wide, hi]; if (rev) A.range.reverse(); A.autorange = false; return; }
    A.autorangeoptions = { ...(A.autorangeoptions || {}), ...(lo != null ? { minallowed: num(lo) } : { maxallowed: num(hi) }) };
    A.autorange = rev ? 'reversed' : true;
    delete A.range;
  }

  function timed(p, L) {
    for (const name of Object.keys(L).filter(isAxis)) {
      const A = L[name];
      if (!['linear', 'log', '-', undefined, null].includes(A.type) || A.tickvals) continue;
      const format = clockOf(p, name, L), span = format && spanOf(p, name, L);
      if (!span) continue;
      roomy(p, name, L, format);
      const own = A.tickmode === 'linear' && SM.dates.isStep(A.dtick) ? { step: A.dtick, start: finite(A.tick0) ? A.tick0 : 0 } : null;
      const C = { format, own, log: A.type === 'log' }, D = Array.isArray(A.domain) ? A.domain[1] - A.domain[0] : 1;
      const T = clockTicks(C, name[0], ...span, D * Math.max(60, name[0] === 'x' ? p.width - 70 : p.height - 50));
      if (!T) continue;
      const { tickvals, ticktext, ...now } = T;
      for (const k of ['dtick', 'tick0', 'nticks', 'tickformat']) delete A[k];
      Object.assign(A, { tickmode: 'array', tickvals, ticktext, hoverformat: HOVER, labelalias: wordsOf(format) });
      if (name[0] === 'y' && A.title && A.title.text && A.title.standoff == null) A.title = { ...A.title, standoff: 8 };   // clear of the words, for which Plotly else makes no room
      (p.clock = p.clock || {})[name] = Object.assign(C, now);
    }
    for (const t of p.traces) { clockTexts(p, t); clockBar(p, t); }
    if (L.scene) clockScene(p, L);
  }

  const every = (list, f) => (Array.isArray(list) ? list.map(f) : f(list));

  // A trace's hover text with a number format of its own (%{y:.4g}) for a value on an axis of times or dates: as that axis writes it.
  const clockTexts = (p, t) => ownTexts(t, (name) => p.clock && p.clock[name]);
  function ownTexts(t, has) {
    if (!t.hovertemplate) return;
    for (const letter of ['x', 'y']) {
      if (!has(axisName(t[`${letter}axis`] || letter))) continue;
      const own = new RegExp(`%\\{${letter}:[^}]*\\}`, 'g');
      t.hovertemplate = every(t.hovertemplate, (s) => String(s).replace(own, `%{${letter}}`));
    }
  }

  // The least and the largest number in a list, or a list of lists; null when it has none.
  function endsOf(list) {
    let lo = Infinity, hi = -Infinity;
    for (const v of (list || [])) {
      const [a, b] = Array.isArray(v) || ArrayBuffer.isView(v) ? endsOf(v) || [Infinity, -Infinity] : finite(v) ? [v, v] : [Infinity, -Infinity];
      if (a < lo) lo = a;
      if (b > hi) hi = b;
    }
    return lo <= hi ? [lo, hi] : null;
  }

  // Ticks that stand still, between two values (a colour bar's, a 3-D axis's).
  function clockFixed(format, [lo, hi], length) {
    const T = clockTicks({ format, own: null }, 'y', lo, hi, length) || { tickvals: [], ticktext: [] }, at = T.tickvals.map((v, i) => i).filter((i) => T.tickvals[i] >= lo && T.tickvals[i] <= hi);
    return { tickmode: 'array', tickvals: at.map((i) => T.tickvals[i]), ticktext: at.map((i) => T.ticktext[i]) };
  }

  // The step between levels of an equal distance, such as a map's contours: about so many between lo and hi. And the first of them.
  function evenStep(format, lo, hi, most) {
    if (isTime(format)) return clockStep(hi - lo, most);
    return SM.dates.bins(lo, hi, 0.7 * most, format, { equal: true }).size;
  }
  const evenStart = (format, lo, step) => (isDate(format) ? SM.dates.stepDate(lo - 1, step, 1) : Math.ceil(lo / step - 1e-9) * step);

  /* The colour bar of a trace whose colours are times or dates, its hover text
     (%{z}), and its contours: at round times where the graph does not say
     which, with their labels as Plotly writes a number on their colour bar. */
  const barOf = (t) => (t.marker && t.marker.colorbar ? t.marker : t.colorbar ? t : null);
  function clockBar(p, t) {
    const M = barOf(t);
    const said = p.opts.clocks && p.opts.clocks.color, format = !M || M.colorbar.tickvals ? null : said !== undefined ? said : clockNamed(p.table, M.colorbar.title);
    if (!format) return;
    const data = endsOf(M === t ? t.z : Array.isArray(M.color) ? M.color : []) || [0, 1], pick = (...list) => list.find(finite);
    M.colorbar = { ...M.colorbar, ...clockFixed(format, [pick(M.cmin, M.zmin, data[0]), pick(M.cmax, M.zmax, data[1])], (M.colorbar.len || 1) * Math.max(80, p.height - 60)) };
    if (M !== t) return;
    if (t.type === 'contour') {
      Object.assign(M.colorbar, { tickformat: HOVER, labelalias: wordsOf(format) });
      const [lo, hi] = data, size = hi > lo ? evenStep(format, lo, hi, t.ncontours || 15) : 0, start = size && evenStart(format, lo, size);
      if (hi > lo && !(t.contours && t.contours.size > 0)) Object.assign(t, { autocontour: false, contours: { ...t.contours, start, end: start + Math.floor((hi - start) / size + 1e-9) * size, size } });
      // A contour at a tick of the colour bar would be labelled with the tick's words ("Dec 2024" among "2024-10-06"): such a tick a hair beside it.
      const c = t.contours || {}, hair = 2e-4 * (c.end - c.start + 2 * c.size), off = (v) => (v - c.start) / c.size;
      if (c.showlabels && hair > 0) M.colorbar.tickvals = M.colorbar.tickvals.map((v) => (Math.abs(off(v) - Math.round(off(v))) * c.size < hair ? v + hair : v));
    }
    if (!t.text && Array.isArray(t.z) && /%\{z[:}]/.test(String(t.hovertemplate || ''))) {
      t.text = t.z.map((row) => Array.from(row, (v) => (finite(v) ? fmtAs(v, format) : '')));
      t.hovertemplate = every(t.hovertemplate, (s) => String(s).replace(/%\{z(?::[^}]*)?\}/g, '%{text}'));
    }
  }

  // The axes of a 3-D graph.
  const sceneSpan = (p, name) => endsOf(p.traces.filter((t) => /3d$|^surface$/.test(t.type || '')).map((t) => endsOf(t[name[0]]) || []));
  function clockScene(p, L) {
    const S = { ...L.scene };
    for (const name of ['xaxis', 'yaxis', 'zaxis']) {
      const format = S[name] && !S[name].tickvals ? clockNamed(p.table, S[name].title) : null;
      const span = format && sceneSpan(p, name);
      if (span) S[name] = { ...S[name], ...clockFixed(format, span, 260), hoverformat: HOVER, labelalias: wordsOf(format) };
    }
    L.scene = S;
  }

  /* The ticks for what a drawn graph shows now, where they would be others:
     worked out once for a view of a graph of one size. (The widths of the
     ticks' texts move the margins, and those the lengths of the axes and the
     ranges that Plotly finds: two axes could change each other's ticks for
     ever. The first tick of dates has the year, and where another has become
     the first the view may be worked out again, a few times.) */
  function clockAgain(p) {
    const fl = p.box && p.box._fullLayout, upd = {};
    if (!(p.clock || p.names) || !fl) return;
    namesAgain(p, fl, upd);
    for (const [name, C] of Object.entries(p.clock || {})) {
      const A = fl[name];
      if (!A || A.type !== (C.log ? 'log' : 'linear') || !Array.isArray(A.range) || !A.range.every(finite)) continue;
      const r = [Math.min(...A.range), Math.max(...A.range)], size = `${fl.width} × ${fl.height}`, V = C.view;
      const near = !!V && V.size === size && r.every((v, i) => Math.abs(v - V.r[i]) < 0.05 * (r[1] - r[0]));
      if (near && (C.first === undefined || V.again > 2)) continue;
      const [lo, hi] = C.log ? r.map((v) => 10 ** v) : r, next = clockTicks(C, name[0], lo, hi, A._length || (name[0] === 'x' ? p.width : p.height));
      if (!next || (near && next.first === C.first)) continue;
      C.view = { r, size, again: near ? V.again + 1 : 0 };
      if (next.step === C.step && next.first === C.first && lo >= C.lo && hi <= C.hi) continue;
      const { tickvals, ticktext, ...now } = next;
      Object.assign(C, now);
      Object.assign(upd, { [`${name}.tickvals`]: tickvals, [`${name}.ticktext`]: ticktext });
    }
    if (Object.keys(upd).length) { try { Plotly.relayout(p.box, upd); } catch (e) { /* being drawn again */ } }
  }

  /* ---- an axis of a drawn graph ----------------------------------------------------- */
  /* The axis under a mouse event: Plotly's drag boxes along an axis (its tick
     labels) are rects in the drag layer, classed ew/w/e (x) or ns/s/n (y),
     in a group named after their subplot ('x2y2'). */
  function axisAt(target) {
    const r = target && target.closest ? target.closest('.draglayer rect') : null;
    if (!r) return null;
    const cls = r.getAttribute('class') || '';
    const letter = /\b(ew|w|e)drag\b/.test(cls) ? 'x' : /\b(ns|s|n)drag\b/.test(cls) ? 'y' : null;
    const m = letter ? /^(x\d*)(y\d*)$/.exec((r.parentNode && r.parentNode.getAttribute('class')) || '') : null;
    if (!m) return null;
    return axisName(letter === 'x' ? m[1] : m[2]);
  }

  /* What the window and the menu need of an axis, from the drawn graph; why
     says why it takes no settings (not shown, categorical). */
  function info(p, name) {
    const gd = p.box;
    const fl = gd && gd._fullLayout && gd._fullLayout[name];
    if (!fl || !fl.range) return null;
    const master = fl.matches ? axisName(fl.matches) : name;
    const type = fl.type, clock = (p.clock && p.clock[name] && p.clock[name].format) || null, date = type === 'date' || isDate(clock);
    let why = null;
    if (fl.visible === false || fl.showticklabels === false) why = 'the axis is not shown';
    else if (type === 'category' || type === 'multicategory' || (fl.tickmode === 'array' && !clock)) why = 'a categorical axis has no scale: its levels are its ticks';
    else if (!['linear', 'log', 'date'].includes(type)) why = 'this axis has no scale to set';
    const r = fl.range.map((v) => fl.r2l(v));
    const data = (l) => (type === 'log' ? 10 ** l : l);
    const lo = data(Math.min(...r)), hi = data(Math.max(...r));
    // the axis as the report draws it without settings: the platform's own
    // layout, or what a platform that keeps its own settings says of it
    let ownLog, ownReversed;
    if (p.opts.axes && p.opts.axes.own) ({ log: ownLog, reversed: ownReversed } = p.opts.axes.own(master) || {});
    else {
      const own = ((p.userLayout || {})[master]) || {};
      const ownRange = Array.isArray(own.range) && own.range.every(finite) ? own.range : null;
      ownLog = (own.type || 'linear') === 'log';
      ownReversed = own.autorange === 'reversed' || !!(ownRange && ownRange[0] > ownRange[1]);
    }
    const masterFl = gd._fullLayout[master] || fl;
    return {
      name, master, letter: name[0], type, date, clock: isTime(clock) ? clock : null, span: isSpan(clock) ? clock : null, log: type === 'log', lo, hi,
      reversed: r[0] > r[1], title: titleOf(gd._fullLayout, masterFl) || titleOf(gd._fullLayout, fl), why,
      // a second axis on the other side of the plot (a Pareto plot's Cum Percent): named by its side
      side: fl.overlaying && ((name[0] === 'y' && fl.side === 'right') || (name[0] === 'x' && fl.side === 'top')) ? fl.side : null,
      ownLog: !!ownLog, ownReversed: !!ownReversed,
      // a date axis over less than a few days shows times too
      dateKind: date && hi - lo < 4 * DAY ? 'datetime' : 'date',
    };
  }

  /* How the window writes and reads what is on an axis (I, as info() gives
     it): text(a value), hint(an end of the axis), read(a text) -> a number or
     NaN, inc(an increment as a text), readInc(a text) -> an increment or NaN,
     and the words around them. */
  function wordsFor(I) {
    const plus = (s) => s.replace('−', '-');
    if (I.date) {
      const text = (v) => formatDate(v, I.dateKind === 'datetime' || v % DAY ? 'datetime' : 'date');
      return {
        text, hint: (v) => formatDate(v, I.dateKind), read: (t) => SM.io.parseDate(t), a: 'a date', not: 'not a date (as 2024-03-01, or 2024-03-01 12:30)',
        inc: (s) => (SM.dates.monthsIn(s) ? SM.dates.stepText(s) : String(s)), readInc: (t) => { const s = SM.dates.readStep(t); return typeof s === 'number' ? s / DAY : s; }, incNot: 'a number of days above 0, or as 6 h, 1 month or 1 year',
        incLabel: 'Increment (days)', incHint: 'Increment: days between two ticks, or a text such as 6 h, 1 month, 3 months or 1 year; from the minimum, where there is one. Empty boxes are automatic.',
      };
    }
    if (I.clock) {
      const text = (v) => plus(SM.grid.editText({ isNumeric: true, format: { kind: 'time', short: true } }, v)), read = (t) => SM.io.parseTime(t);
      return {
        text, hint: (v) => text(I.hi - I.lo < 60 ? +v.toFixed(3) : Math.round(v)), read, a: 'a time', not: 'not a time (as 08:30, or 08:30:00)', inc: text, readInc: read, incNot: 'a time above 0',
        incLabel: 'Increment (hh:mm)', incHint: 'Increment: the time between two ticks, 00:30 for half an hour, from the minimum (or from 00:00). Empty boxes are automatic.',
      };
    }
    if (I.span) {
      const [size, , many] = SPAN_UNITS[I.span.unit], text = (v) => plus(fmt(+(v / size).toPrecision(12), { sig: 12 })), read = (t) => SM.dates.readSpan(t, I.span.unit);
      return {
        text, hint: (v) => plus(fmt(v / size, { sig: 5 })), read, a: `in ${many}`, not: `not a length of time (a number of ${many}, or as 6 h)`, inc: text, readInc: read, incNot: `a number of ${many} above 0`, unit: ` (${many})`,
        incLabel: `Increment (${many})`, incHint: `The axis is one of lengths of time, in ${many}; a text such as 12 h or 3 days is taken too. Increment: the step between two ticks, from the minimum (or from 0). Empty boxes are automatic.`,
      };
    }
    const read = (t) => SM.table.toNumber(t.replace(',', '.')), sig = digitsFor(Math.max(Math.abs(I.lo), Math.abs(I.hi)), I.hi - I.lo);
    return {
      text: String, hint: (v) => plus(fmt(v, sig ? { sig, far: true } : { sig: 6 })), read, a: 'a value', not: 'not a number', inc: String, readInc: read, incNot: 'a number above 0',
      incLabel: 'Increment', incHint: 'Increment: the step between two ticks, from the minimum (or from 0). Empty boxes are automatic.',
    };
  }

  const axisWord = (I) => `${I.side === 'right' ? 'Right ' : I.side === 'top' ? 'Top ' : ''}${I.letter.toUpperCase()} Axis`;

  /* ---- the Axis Settings window ------------------------------------------------------- */
  function open(p, name, { addRef = false } = {}) {
    const I = info(p, name);
    if (!I) return null;
    if (I.why) { SM.ui.toast(`Axis Settings: ${I.why}.`); return null; }
    const cur = get(p, I.master) || {};
    const uid = SM.util.uid, W = wordsFor(I), unit = W.unit || '';
    const textIn = (value, placeholder, label, extra = {}) => {
      const i = el('input', { type: 'text', id: uid('ax'), inputmode: I.date || I.clock || I.span ? null : 'decimal', placeholder, 'aria-label': label, autocomplete: 'off', ...extra });
      i.value = value == null ? '' : value;
      return i;
    };
    const shown = (v) => (v == null ? '' : W.text(v)), hintOf = W.hint;
    const scale = el('select', { id: uid('ax'), dataset: { ax: 'scale' }, disabled: I.date || null }, el('option', { value: 'linear', text: 'Linear' }), el('option', { value: 'log', text: 'Log' }));
    scale.value = (cur.log != null ? cur.log : I.ownLog) ? 'log' : 'linear';
    const minIn = textIn(shown(cur.min), hintOf(I.lo), 'Minimum', { dataset: { ax: 'min' } });
    const maxIn = textIn(shown(cur.max), hintOf(I.hi), 'Maximum', { dataset: { ax: 'max' } });
    const incIn = textIn(cur.inc == null ? '' : W.inc(cur.inc), 'automatic', 'Increment', { dataset: { ax: 'inc' } });
    const rev = el('input', { type: 'checkbox', id: uid('ax'), dataset: { ax: 'reverse' } });
    rev.checked = cur.reverse != null ? cur.reverse : I.ownReversed;
    const incHint = el('div', { class: 'full sm-dialog-lead sm-ax-hint' });
    const syncHint = () => {
      incHint.textContent = scale.value === 'log' && !I.date ? 'On a log scale the increment is the ratio between two ticks: 10 puts one at each power of ten from the minimum (or from 1).' : W.incHint;
    };
    scale.addEventListener('change', syncHint);
    syncHint();
    const grid = el('div', { class: 'sm-form sm-ax-form' },
      el('label', { for: scale.id, text: 'Scale' }), scale,
      el('label', { for: minIn.id, text: `Minimum${unit}` }), minIn,
      el('label', { for: maxIn.id, text: `Maximum${unit}` }), maxIn,
      el('label', { for: incIn.id, text: W.incLabel }), incIn, incHint,
      el('label', { for: rev.id, text: 'Reverse Order' }), el('div', null, rev));
    // reference lines: a row each
    const list = el('div', { class: 'sm-ax-refs', role: 'list', 'aria-label': 'Reference lines' });
    const rows = [];
    const addRow = (r = {}) => {
      const value = textIn(shown(r.value), W.a, 'Reference line value', { dataset: { ax: 'ref' } });
      const to = textIn(shown(r.to), 'to (a range)', 'Reference range to', { dataset: { ax: 'refto' } });
      const label = el('input', { type: 'text', id: uid('ax'), placeholder: 'label', 'aria-label': 'Reference line label', dataset: { ax: 'reflabel' }, autocomplete: 'off' });
      label.value = r.label || '';
      const color = el('select', { 'aria-label': 'Reference line colour', dataset: { ax: 'refcolor' } }, ...COLORS.map(([k, l]) => el('option', { value: k, text: l })));
      color.value = r.color || 'gray';
      const dash = el('select', { 'aria-label': 'Reference line style', dataset: { ax: 'refdash' } }, ...DASHES.map(([k, l]) => el('option', { value: k, text: l })));
      dash.value = r.dash || 'solid';
      const rm = el('button', { type: 'button', class: 'sm-btn small', 'aria-label': 'Remove this reference line', title: 'Remove this reference line', text: '×' });
      const row = el('div', { class: `sm-ax-ref${I.date ? ' is-dated' : ''}`, role: 'listitem' }, value, to, label, color, dash, rm);
      const R = { row, value, to, label, color, dash };
      rm.addEventListener('click', () => { row.remove(); rows.splice(rows.indexOf(R), 1); empty.hidden = rows.length > 0; });
      rows.push(R);
      list.append(row);
      empty.hidden = true;
      return R;
    };
    const empty = el('p', { class: 'sm-ob-note', text: 'None: add one to mark a value (or a range: fill in To) across the graph.' });
    const add = el('button', { type: 'button', class: 'sm-btn small', text: 'Add Reference Line', dataset: { ax: 'addref' } });
    add.addEventListener('click', () => { addRow().value.focus(); });
    for (const r of cur.refs || []) addRow(r);
    empty.hidden = rows.length > 0;
    const msg = el('div', { class: 'sm-launch-msg', role: 'alert' });
    const lead = el('p', { class: 'sm-dialog-lead', text: `${I.title ? `${I.title}: ` : ''}the axis runs from ${hintOf(I.lo)} to ${hintOf(I.hi)}${I.span ? ` ${SPAN_UNITS[I.span.unit][2]}` : ''} as drawn now. An empty box leaves that part as the report draws it.` });
    const body = el('div', { class: 'sm-ax-dialog' }, lead, grid, el('h3', { class: 'sm-ax-head', text: 'Reference Lines' }), list, empty, el('div', null, add), msg);

    const parse = (i, what) => {
      const t = i.value.trim();
      if (t === '') return null;
      const v = W.read(t);
      if (!Number.isFinite(v)) throw new Error(`${what}: ${W.not}`);
      return v;
    };
    const read = () => {
      const log = !I.date && scale.value === 'log', step = incIn.value.trim();
      const out = {};
      if (!I.date && log !== I.ownLog) out.log = log;
      if (rev.checked !== I.ownReversed) out.reverse = rev.checked;
      const lo = parse(minIn, 'Minimum'), hi = parse(maxIn, 'Maximum');
      const inc = step === '' ? null : log ? SM.table.toNumber(step.replace(',', '.')) : W.readInc(step);
      if (inc != null && !(inc > 0 || SM.dates.monthsIn(inc))) throw new Error(`Increment: ${log ? 'a number above 0' : W.incNot}`);
      if (log && inc != null && !(inc > 1)) throw new Error('Increment: on a log scale, the ratio between two ticks, above 1');
      if (log && ((lo != null && !(lo > 0)) || (hi != null && !(hi > 0)))) throw new Error('On a log scale the minimum and the maximum must be above 0');
      if (lo != null && hi != null && !(lo < hi)) throw new Error('The minimum must be below the maximum');
      if (inc != null) {
        const a = lo ?? I.lo, b = hi ?? I.hi;
        const n = log ? Math.log(b / a) / Math.log(inc) : (b - a) / (I.date ? SM.dates.lengthOf(stepOf(inc)) : inc);
        if (n > MOST_TICKS) throw new Error(`Increment: that is more than ${MOST_TICKS} ticks between ${hintOf(a)} and ${hintOf(b)}`);
      }
      if (lo != null) out.min = lo;
      if (hi != null) out.max = hi;
      if (inc != null) out.inc = inc;
      const refs = [];
      for (const R of rows) {
        const v = parse(R.value, 'Reference line'), to = parse(R.to, 'Reference range, To');
        if (v == null) { if (to != null || R.label.value.trim()) throw new Error('A reference line needs its value'); continue; }
        if (log && (!(v > 0) || (to != null && !(to > 0)))) throw new Error('On a log scale a reference line must be above 0');
        refs.push({ value: v, to, label: R.label.value.trim(), color: R.color.value, dash: R.dash.value });
      }
      if (refs.length) out.refs = refs;
      return out;
    };
    const dlg = SM.ui.dialog({
      title: `${axisWord(I)} Settings`, body, info: 'report:axis', className: 'sm-ax-window',
      buttons: [
        { label: 'Cancel', result: null },
        { label: 'Defaults', action: () => { put(p, I.master, null); return true; } },
        { label: 'OK', primary: true, action: () => {
          let next;
          try { next = read(); } catch (e) { msg.textContent = e.message; return false; }
          put(p, I.master, next);
          return true;
        } },
      ],
    });
    dlg.el.dataset.axis = I.master;
    if (addRef) requestAnimationFrame(() => addRow().value.focus());
    return dlg;
  }

  /* ---- the axis's right-click menu ------------------------------------------------------------ */
  function menuItems(p, I) {
    const cur = get(p, I.master) || {};
    const extra = p.opts.axes && p.opts.axes.menu ? (p.opts.axes.menu(I.master, I) || []).filter(Boolean) : [];
    const items = [{ head: `${axisWord(I)}${I.title ? `: ${I.title}` : ''}` }];
    if (!I.why) {
      const set = (fn) => { const next = { ...cur }; fn(next); put(p, I.master, next); };
      items.push(
        { label: 'Axis Settings…', action: () => open(p, I.name) },
        { label: 'Log Scale', checked: I.log, disabled: I.date, title: I.date ? 'an axis of dates has no log scale' : null, action: () => set((s) => {
          const log = !I.log;
          if (log === I.ownLog) delete s.log; else s.log = log;
          // the increment means another thing on the other scale; what a log scale cannot show goes
          delete s.inc;
          if (log) { if (!(s.min > 0)) delete s.min; if (!(s.max > 0)) delete s.max; if (s.refs) s.refs = s.refs.filter((r) => r.value > 0 && (r.to == null || r.to > 0)); }
        }) },
        { label: 'Reverse Order', checked: I.reversed, action: () => set((s) => { const r = !I.reversed; if (r === I.ownReversed) delete s.reverse; else s.reverse = r; }) },
        { label: 'Add Reference Line…', action: () => open(p, I.name, { addRef: true }) },
        { label: 'Remove Axis Settings', disabled: !Object.keys(cur).length, action: () => put(p, I.master, null) });
    } else if (!extra.length) items.push({ label: 'Axis Settings…', disabled: true, title: I.why });
    if (extra.length) items.push(...(items.length > 1 ? [{ separator: true }] : []), ...extra);
    return items;
  }

  /* ---- wiring a drawn graph (smui-report.js calls this after it is drawn) ---- */
  /* A double-click on an axis opens the window. Plotly takes a double-click
     on an axis to autorange it and covers the page during a press, so no
     dblclick reaches the graph: the second press on the axis turns Plotly's
     double-click off for that once, and Plotly's plotly_doubleclick opens
     the window. A double-click in the plot itself stays Plotly's (the view
     back as it was). */
  function wire(p) {
    const gd = p.box;
    if (!gd || typeof gd.on !== 'function') return;
    clockAgain(p);
    if (gd._axisWired) return;
    gd._axisWired = true;
    gd.on('plotly_relayout', () => clockAgain(p));
    gd.addEventListener('mousedown', (ev) => {
      if (ev.button !== 0 || ev.detail < 2) return;
      const name = axisAt(ev.target);
      const I = name ? info(p, name) : null;
      if (!I || I.why) return;
      const c = gd._context;
      if (!c) return;
      const had = c.doubleClick;
      c.doubleClick = false;
      p._axisDbl = { name, at: Date.now() };
      setTimeout(() => { if (gd._context === c && c.doubleClick === false) c.doubleClick = had; }, 800);
    }, true);
    gd.on('plotly_doubleclick', () => {
      const d = p._axisDbl;
      p._axisDbl = null;
      if (d && Date.now() - d.at < 1500) setTimeout(() => open(p, d.name), 0);
    });
    gd.addEventListener('contextmenu', (ev) => {
      const name = axisAt(ev.target);
      const I = name ? info(p, name) : null;
      // in the plot itself: the graph's own settings (opts.plotMenu: Marker Size, Transparency), and its size
      if (!I) {
        const inPlot = ev.target && ev.target.closest && ev.target.closest('.draglayer rect.nsewdrag, .geo .bg rect, .geolayer .bg, .nsewdrag');
        const extra = inPlot && p.opts.plotMenu ? (p.opts.plotMenu() || []).filter(Boolean) : [];
        const size = p.opts.resize !== false && p.opts.fit !== false && !p.opts.sizer && typeof p.setSize === 'function' ? sizeItems(p) : [];
        const image = imageItems(p);
        const groups = [extra, size, image].filter((g) => g.length);
        if (!groups.length) return;
        ev.preventDefault();
        ev.stopPropagation();
        SM.ui.menu([{ head: 'Graph' }, ...groups.flatMap((g, i) => (i ? [{ separator: true }, ...g] : g))], { x: ev.clientX, y: ev.clientY });
        return;
      }
      if (I.why && !(p.opts.axes && p.opts.axes.menu)) return;
      const items = menuItems(p, I);
      if (items.length < 2) return;
      ev.preventDefault();
      ev.stopPropagation();
      SM.ui.menu(items, { x: ev.clientX, y: ev.clientY });
    }, true);
  }

  /* ---- a graph as a picture ---------------------------------------------------
     Copy Graph puts it on the clipboard as a PNG at twice its size on the
     page, and Save Graph As writes that PNG or an SVG drawing. The report
     draws it (Report.plotImage): in the light theme whatever the page's,
     and on white paper, since a picture may be pasted onto any colour (the
     SVG keeps its see-through paper, as a drawing to work on). */
  function imageItems(p) {
    const rep = p.report;
    if (!rep || typeof rep.plotImage !== 'function') return [];
    return [
      { label: 'Copy Graph', title: 'The graph as a picture on the clipboard, to paste into a document, a slide or a message', action: () => copyGraph(p) },
      { label: 'Save Graph As', submenu: [
        { label: 'PNG picture (.png)', action: () => saveGraph(p, 'png') },
        { label: 'SVG drawing (.svg)', action: () => saveGraph(p, 'svg') },
      ] },
    ];
  }

  // a data: address as the file it holds
  function dataBlob(url) {
    const i = url.indexOf(',');
    const head = url.slice(0, i), body = url.slice(i + 1);
    const type = (/^data:([^;,]+)/.exec(head) || [])[1] || 'application/octet-stream';
    if (!/;base64/i.test(head)) return new Blob([decodeURIComponent(body)], { type });
    const bin = atob(body);
    const u8 = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
    return new Blob([u8], { type });
  }

  async function graphBlob(p, format) {
    const img = await p.report.plotImage(p, format, format === 'png' ? 2 : 1, { background: format === 'png' ? '#ffffff' : null });
    if (!img) throw new Error('the graph could not be drawn');
    return dataBlob(img.data);
  }

  async function copyGraph(p) {
    if (!navigator.clipboard || typeof navigator.clipboard.write !== 'function' || typeof ClipboardItem === 'undefined') {
      SM.ui.toast('This browser does not let a page copy a picture: Save Graph As writes it to a file.', { error: true });
      return;
    }
    // (the picture as a promise: Safari wants the item made while the click is still being handled.
    // A browser that refuses the clipboard may never look at it, so its own failure is taken here.)
    let undrawn = null;
    const picture = graphBlob(p, 'png');
    picture.catch((e) => { undrawn = e; });
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })]);
      SM.ui.toast('Copied the graph as a picture');
    } catch (e) {
      const why = undrawn || e;
      SM.ui.toast(`The graph was not copied: ${why.message || why}`, { error: true });
    }
  }

  async function saveGraph(p, format) {
    try {
      const blob = await graphBlob(p, format);
      SM.util.download(`${(p.opts.title || (p.report && p.report.title) || 'graph').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'graph'}.${format}`, blob);
    } catch (e) {
      SM.ui.toast(`The graph was not saved: ${e.message || e}`, { error: true });
    }
  }

  /* ---- a graph's size (smui-report.js keeps it: Plot.setSize, resetSize) ---- */
  function sizeItems(p) {
    return [
      { label: 'Size…', title: 'The graph\'s width and height in pixels', action: () => sizeDialog(p) },
      { label: 'Default Size', disabled: !p.userSize(), title: 'The size the report draws the graph at', action: () => p.resetSize() },
    ];
  }

  async function sizeDialog(p) {
    const v = await SM.ui.form({
      title: 'Graph Size', info: 'report:size', narrow: true,
      lead: `${p.opts.title || 'The graph'}, in pixels. It is kept with the report; Default Size in the graph's right-click menu, or a double-click on its corner grip, puts the report's size back.`,
      fields: [
        { key: 'w', label: 'Width', type: 'number', value: Math.round(p.width), help: 'At least 240 pixels, and no wider than the report has room for (the graph follows a narrower window, and comes back when there is room).' },
        { key: 'h', label: 'Height', type: 'number', value: Math.round(p.height), help: '140 to 2400 pixels.' },
      ],
      validate: (x) => (!(Number(x.w) > 0) || !(Number(x.h) > 0) ? 'Give a width and a height in pixels' : null),
    });
    if (v) p.setSize(Number(v.w), Number(v.h));
  }

  /* The code's figure at the size the reader gave the graph: its one
     figsize=(w, h), in the proportion of that size to the report's. */
  function sizedCode(p, text) {
    const want = typeof p.userSize === 'function' ? p.userSize() : null;
    if (!want || !p.defaultSize) return text;
    const re = /figsize=\(\s*([0-9]*\.?[0-9]+)\s*,\s*([0-9]*\.?[0-9]+)\s*\)/g;
    if ((text.match(re) || []).length !== 1) return text;
    const r2 = (v) => String(Math.round(v * 100) / 100);
    return text.replace(re, (m, a, b) => `figsize=(${r2(a * want[0] / p.defaultSize[0])}, ${r2(b * want[1] / p.defaultSize[1])})`);
  }

  /* ---- the graph's matplotlib code ------------------------------------------------------------- */
  // A date as the code has it: "2024-03-01", "2024-03-01 12:30:00".
  const pyDate = (ms) => { const left = ((ms % 1000) + 1000) % 1000; return pyStr(ms % DAY === 0 ? formatDate(ms) : `${formatDate(ms, 'datetime')}${left ? `.${String(Math.round(left)).padStart(3, '0')}` : ''}`); };
  const py = (v) => (Number.isInteger(v) && Math.abs(v) < 1e15 ? String(v) : String(v).replace('e+', 'e'));
  const pyStr = (s) => SM.util.pyJson(String(s));   // (as Python's json.dumps writes it: non-ASCII as \u escapes)

  const TICKS_DEF = [
    'def ticks_every(lo, hi, step, start=0.0, log=False):',
    '    """The ticks from lo to hi as the graph above has them: at start + k·step, or on a log scale at start·step^k."""',
    '    if log:',
    '        k = np.arange(np.ceil(np.log(lo / start) / np.log(step) - 1e-9), np.floor(np.log(hi / start) / np.log(step) + 1e-9) + 1)',
    '        return start * step ** k',
    '    k = np.arange(np.ceil((lo - start) / step - 1e-9), np.floor((hi - start) / step + 1e-9) + 1)',
    '    return start + step * k'];

  const CLOCK_DEF = [
    'def clock(s, _=None):',
    '    """A number of seconds after midnight as a time: 30600 as 08:30."""',
    '    t = round(abs(s), 6)',
    '    sec = f"{t % 60:09.6f}".rstrip("0").rstrip(".")',
    '    return f"{\'−\' if s < 0 < t else \'\'}{int(t // 3600):02d}:{int(t // 60 % 60):02d}" + ("" if sec == "00" else f":{sec}")'];

  /* The Python of ticks at dates (vals, a step apart, or a list where the step
     is none), and the format of their texts: like those on the page, but with
     the year or the day at every tick. MS: these dates as the page's numbers. */
  function datesCode(step, vals) {
    const m = SM.dates.monthsIn(step), every = (size) => vals.every((v) => v % size === 0), day = every(DAY);
    const unit = [[DAY, 'days'], [DAY / 24, 'hours'], [60000, 'minutes'], [1000, 'seconds'], [1, 'milliseconds']].find(([size]) => step % size === 0);
    const list = vals.length < 2 || !SM.dates.isStep(step) ? `pd.to_datetime([${vals.map(pyDate).join(', ')}])`
      : `pd.date_range(${pyDate(vals[0])}, ${pyDate(vals[vals.length - 1])}, freq=${m ? pyStr(`${m}MS`) : `pd.Timedelta(${unit[1]}=${py(step / unit[0])})`})`;
    const first = day && vals.every((v) => new Date(v).getUTCDate() === 1), form = first && vals.every((v) => new Date(v).getUTCMonth() === 0) ? '%Y' : first ? '%b %Y' : day ? '%b %d\n%Y' : every(60000) ? '%H:%M\n%b %d' : every(1000) ? '%H:%M:%S\n%b %d' : '%H:%M:%S.%f';
    return { list, form: pyStr(form) };
  }
  const MS = '(ticks - pd.Timestamp(0)) / pd.Timedelta(milliseconds=1)';

  /* The Python (lines) of a colour bar, the Python code, of a column's values
     from lo to hi: one of times or dates has its ticks, no more than most, at
     round times. */
  function barCode(code, column, lo, hi, most = 8) {
    if (isDate(column.format) && hi > lo) {
      const T = SM.dates.dateTicks('y', lo, hi, 34 * most, { format: column.format }), vals = T ? T.tickvals.filter((v) => v >= lo && v <= hi) : [];
      if (!vals.length) return [code];
      const D = datesCode(T.step, vals);
      return [`bar = ${code}`, `ticks = ${D.list}   # dates, which are numbers of milliseconds since 1970`, `bar.set_ticks(${MS}, labels=ticks.strftime(${D.form}))`];
    }
    if (!isTime(column.format) || !(hi > lo)) return [code];
    return [...CLOCK_DEF, '', '', `bar = ${code}`, `bar.locator, bar.formatter = plt.MultipleLocator(${py(clockStep(hi - lo, most))}), plt.FuncFormatter(clock)`, 'bar.update_ticks()'];
  }

  /* The Python that gives one matplotlib axes (the Python ax) an axis's
     settings. o: { log (the axis's scale, the settings' or the report's),
     date (an axis of dates in the page), dates (its ticks on show, with
     Axis Settings' increment), unit (of lengths of time), reversed (the axis
     as drawn), also (the Python of more axes that share it: its reference
     lines on them too) }. Returns { lines, ticks } (ticks: the lines use
     ticks_every). */
  function pyAxis(s, letter, ax, o) {
    s = clean(s);
    const L = [];
    if (!s) return { lines: L, ticks: false };
    const a = letter, lim = `set_${a}lim`, inv = `${a}axis_inverted()`;
    const ends = a === 'x' ? ['left', 'right'] : ['bottom', 'top'];
    const v = (x) => (o.date ? `at(${pyDate(x)})` : py(x));
    if (o.date && (s.min != null || s.max != null || s.inc || s.refs)) {
      L.push('# a date as a place on the axis: days since 1970 on matplotlib\'s date axis, milliseconds, as the page keeps it, on one of numbers',
        `at = lambda day: (pd.to_datetime(day) - pd.Timestamp(0)) / pd.Timedelta(1, "D" if "Date" in type(${ax}.${a}axis.get_major_formatter()).__name__ else "ms")`);
    }
    if (s.log != null) L.push(`${ax}.set_${a}scale(${s.log ? '"log"' : '"linear"'})   # Scale: ${s.log ? 'Log' : 'Linear'}`);
    if (s.reverse != null) {
      L.push(s.reverse ? `if not ${ax}.${inv}:` : `if ${ax}.${inv}:`, `    ${ax}.invert_${a}axis()   # Reverse Order: ${s.reverse ? 'on' : 'off'}`);
    }
    const rev = o.reversed;
    if (s.min != null && s.max != null) L.push(`${ax}.${lim}(${rev ? `${v(s.max)}, ${v(s.min)}` : `${v(s.min)}, ${v(s.max)}`})   # Minimum and Maximum`);
    else if (s.min != null) L.push(`${ax}.${lim}(${ends[rev ? 1 : 0]}=${v(s.min)})   # Minimum`);
    else if (s.max != null) L.push(`${ax}.${lim}(${ends[rev ? 0 : 1]}=${v(s.max)})   # Maximum`);
    let ticks = false;
    if (s.inc && o.date) {
      if (o.dates && o.dates.length) { const D = datesCode(stepOf(s.inc), o.dates); L.push(`ticks = ${D.list}   # Increment: a tick every ${SM.dates.stepText(stepOf(s.inc))}`, `${ax}.set_${a}ticks(at(ticks), ticks.strftime(${D.form}))`); }
    } else if (s.inc) {
      ticks = true;
      if (o.log) L.push(`${ax}.set_${a}ticks(ticks_every(*sorted(${ax}.get_${a}lim()), ${py(s.inc)}, start=${py(s.min ?? 1)}, log=True))   # Increment: a tick every × ${py(s.inc)}`);
      else L.push(`${ax}.set_${a}ticks(ticks_every(*sorted(${ax}.get_${a}lim()), ${py(s.inc)}, start=${py(s.min ?? 0)}))   # Increment: a tick every ${o.unit ? SM.util.fmtSpan(s.inc, o.unit) : py(s.inc)}`);
    }
    for (const r of s.refs || []) {
      const col = pyStr(colorOf(r.color, false));
      const ls = (DASHES.find((d) => d[0] === r.dash) || DASHES[0])[2];
      const lo = r.to != null ? Math.min(r.value, r.to) : r.value, hi = r.to != null ? Math.max(r.value, r.to) : r.value;
      const on = o.also && o.also.length ? 'a' : ax;
      if (on === 'a') L.push(`for a in (${[ax, ...o.also].join(', ')}):   # the axes that share it`);
      const ind = on === 'a' ? '    ' : '';
      if (r.to != null) L.push(`${ind}${on}.ax${a === 'x' ? 'v' : 'h'}span(${v(lo)}, ${v(hi)}, color=${col}, alpha=0.16, linewidth=0, zorder=0)   # a reference range`);
      else L.push(`${ind}${on}.ax${a === 'x' ? 'v' : 'h'}line(${v(lo)}, color=${col}, linewidth=${py(+(1.5 * PX).toFixed(3))}, linestyle=${pyStr(ls)})   # a reference line`);
      if (r.label) {
        const mid = r.to != null ? (o.log ? Math.sqrt(lo * hi) : (lo + hi) / 2) : lo;
        L.push(a === 'x'
          ? `${ax}.annotate(${pyStr(r.label)}, (${v(mid)}, 1), xycoords=("data", "axes fraction"), xytext=(3, -2), textcoords="offset points", ha="left", va="top", fontsize=8, color=${col})`
          : `${ax}.annotate(${pyStr(r.label)}, (1, ${v(mid)}), xycoords=("axes fraction", "data"), xytext=(-2, 2), textcoords="offset points", ha="right", va="bottom", fontsize=8, color=${col})`);
      }
    }
    return { lines: L, ticks };
  }

  /* The Python of a graph's axis settings for its code block, or null.
     The Plotly axes 'xaxis' and 'yaxis' are the figure's first axes (the
     page's code draws the graph on it: fig, ax = plt.subplots(...)); a
     platform maps other axes with opts.axisCode(name) -> the Python of
     their axes (or null: not in the code). base: the graph's own code, which
     may have clock() already (for a colour bar of times). */
  const KINDS = { time: 'times are numbers of seconds after midnight', date: 'dates are numbers of milliseconds since 1970', span: 'lengths of time are numbers of milliseconds' };
  function codeOf(p, S, base = '') {
    const gd = p.box, fl = gd && gd._fullLayout, times = p.clock || {}, written = !!p.opts.ticksInCode;
    if (!(S || (p.clock && !written)) || !fl) return null;
    const expr = (name) => {
      if (p.opts.axisCode) return p.opts.axisCode(name);
      return name === 'xaxis' || name === 'yaxis' ? 'plt.gcf().axes[0]' : null;
    };
    const out = [], left = [], timed = new Set(), kinds = new Set();
    let ticks = false, last = null, set = false;
    for (const name of new Set([...Object.keys(S || {}), ...(written ? [] : Object.keys(times))])) {
      const s = clean(S && S[name]), C = times[name];
      if (!s && !C) continue;
      const ax = expr(name);
      const A = fl[name];
      if (!ax || !A) { if (s) left.push(name); continue; }
      if (!s && timed.has(`${ax} ${name[0]}`)) continue;        // (axes that share one in the code)
      const r = A.range ? A.range.map((v) => A.r2l(v)) : [0, 1], lo = Math.min(...r), hi = Math.max(...r);
      const also = p.opts.axisAlso ? ((p.opts.axisAlso(name) || {}).code || []) : [];
      const date = A.type === 'date' || !!(C && isDate(C.format)), span = !!C && isSpan(C.format);
      const dates = date && s && s.inc ? SM.dates.ticksFrom(lo, hi, stepOf(s.inc), s.min ?? SM.dates.stepDate(0, stepOf(s.inc))) : null;
      const part = pyAxis(s, name[0], 'target', { log: A.type === 'log', date, dates, unit: span ? C.format : null, reversed: r[0] > r[1], also });
      if (s) set = true;
      if (C) {
        timed.add(`${ax} ${name[0]}`);
        kinds.add(date ? 'date' : span ? 'span' : 'time');
      }
      if (written) { /* the ticks are in the platform's code */ } else if (C && date) {
        const vals = (A.tickvals || []).filter((v) => { const x = C.log ? Math.log10(v) : v, w = 1e-9 * (hi - lo); return x >= lo - w && x <= hi + w; });
        if (!(s && s.inc) && vals.length) {
          const D = datesCode(C.step, vals);
          part.lines.push(`ticks = ${D.list}`, `target.set_${name[0]}ticks(${MS}, ticks.strftime(${D.form}))`);
        }
        if (C.log) part.lines.push(`target.${name[0]}axis.set_minor_formatter(plt.NullFormatter())`);
      } else if (C && span) {
        const [size, , many] = SPAN_UNITS[C.format.unit];
        if (!(s && s.inc)) part.lines.push(`target.${name[0]}axis.set_major_locator(plt.${C.log ? `FixedLocator([${C.vals.map(py).join(', ')}])` : `MultipleLocator(${py(C.step)})`})`);
        part.lines.push(`target.${name[0]}axis.set_major_formatter(lambda v, _: f"{v / ${py(size)}:g} ${many}".replace("-", "−"))`);
        if (C.log) part.lines.push(`target.${name[0]}axis.set_minor_formatter(plt.NullFormatter())`);
      } else if (C) {
        const at = C.log ? `FixedLocator([${C.vals.filter((v) => Math.log10(v) >= Math.min(...r) - 1e-9 && Math.log10(v) <= Math.max(...r) + 1e-9).map(py).join(', ')}])` : `MultipleLocator(${py(C.step)})`;
        if (!(s && s.inc)) part.lines.push(`target.${name[0]}axis.set_major_locator(plt.${at})`);
        part.lines.push(`target.${name[0]}axis.set_major_formatter(clock)`);
        if (C.log) part.lines.push(`target.${name[0]}axis.set_minor_formatter(plt.NullFormatter())`);
      }
      if (!part.lines.length) continue;
      const title = titleOf(fl, A);
      if (ax !== last) { out.push(`target = ${ax}   # the graph's ${name === 'xaxis' || name === 'yaxis' ? 'axes' : `${title ? `${title} ` : ''}axis (${shortOf(name)})`}`); last = ax; }
      out.push(...part.lines);
      ticks = ticks || part.ticks;
    }
    if (!out.length) return null;
    const said = [...kinds].map((k) => KINDS[k]).join(', ');
    return [set ? `# Axis Settings: the axes as set on the graph above (double-click an axis there, or right-click it)${said ? `; ${said}` : ''}` : `# the axes: ${said}, and written as what they are`,
      ...(ticks ? [...TICKS_DEF, ''] : []), ...(kinds.has('time') && !written && !/^def clock\(/m.test(base) ? [...CLOCK_DEF, ''] : []), ...out,
      ...(left.length ? [`# (the settings of ${left.map(shortOf).join(', ')} are not in this code)`] : [])];
  }

  /* The graph's code block (right under it) with the settings put in before
     its plt.show(); without settings, the report's own code. The report's
     Save Python Script follows. */
  function amend(p) {
    if (!p || p.opts.axes || !p.report) return;
    // the <details> of the code box under the graph (the box holds the block's
    // buttons beside its summary: kvot-summary-tools.js)
    const under = p.box.nextElementSibling;
    const block = under && under.matches && under.matches('.sm-code-box') ? under.querySelector(':scope > details.sm-code') : under;
    if (!block || !block.matches || !block.matches('details.sm-code') || !block._code) return;
    if (!keyOf(p)) return;
    // a graph's code (matplotlib, ending in plt.show()), not a result's
    if (!/(^|\n)plt\.show\(\)\s*$/.test(block._code.base)) return;
    const base = sizedCode(p, block._code.base);
    const lines = p.drawn ? codeOf(p, stored(p), base) : null;
    if (!p.drawn && stored(p)) return;          // written when it is drawn (the axes' types come from Plotly)
    let next = base;
    if (lines) {
      const L = base.replace(/\s+$/, '').split('\n');
      const at = L.length && L[L.length - 1].trim() === 'plt.show()' ? L.length - 1 : L.length;
      next = [...L.slice(0, at), '', ...lines, ...L.slice(at)].join('\n');
    }
    const prev = block._code.get();
    if (next === prev) return;
    block._code.set(next);
    const code = p.report.pyCode;
    if (Array.isArray(code)) { const i = code.indexOf(prev); if (i >= 0) code[i] = next; }
  }

  /* After a report has run: the graphs' code blocks follow their settings. */
  function settle(rep) {
    for (const p of rep.plots || []) if (p.drawn) amend(p);
  }

  /* ---- the red triangle's Axis Settings: the report's graphs and their axes ---- */
  function reportItem(rep) {
    const plots = (rep.plots || []).filter((p) => p.drawn && p.box.isConnected && p.box._fullLayout);
    const axesOf = (p) => Object.keys(p.box._fullLayout).filter(isAxis).sort().map((n) => info(p, n)).filter((I) => I && !I.why && I.master === I.name);
    const withAxes = plots.map((p) => [p, axesOf(p)]).filter(([, A]) => A.length);
    if (!withAxes.length) return { label: 'Axis Settings', disabled: true, title: 'no graph of this report has a numeric axis on show' };
    const name = (p, i) => p.opts.title || `Graph ${i + 1}`;
    const axisItems = (p, A) => A.map((I) => ({ label: `${axisWord(I)}${I.title ? `: ${I.title}` : ''}${I.master !== 'xaxis' && I.master !== 'yaxis' ? ` (${shortOf(I.master)})` : ''}…`, action: () => open(p, I.name) }));
    return { label: 'Axis Settings', submenu: () => (withAxes.length === 1 ? axisItems(...withAxes[0]) : withAxes.map(([p, A], i) => ({ label: name(p, i), submenu: () => axisItems(p, A) }))) };
  }

  /* A layout for paper (Save Report as HTML or Word, Print from the dark
     theme): the reference lines, ranges and labels in the light theme's
     colours, as the graph's code draws them. */
  function paperLayout(L) {
    const map = new Map();
    for (const [, , light, dk] of COLORS) { map.set(dk.toLowerCase(), light); map.set(rgba(dk, 0.16).replace(/\s/g, ''), rgba(light, 0.16)); }
    const light = (c) => (typeof c === 'string' ? map.get(c.toLowerCase().replace(/\s/g, '')) || map.get(c.toLowerCase()) || c : c);
    for (const s of L.shapes || []) { if (s.line && s.line.color) s.line.color = light(s.line.color); if (s.fillcolor) s.fillcolor = light(s.fillcolor); }
    for (const a of L.annotations || []) if (a.font && a.font.color) a.font.color = light(a.font.color);
    return L;
  }

  if (SM.info) {
    SM.info.add({
      'report:axis': {
        kicker: 'Report', title: 'Axis Settings',
        lead: 'The scale, the range, the ticks and the reference lines of a numeric axis of a graph, as JMP\'s Axis Settings: double-click the axis (on its tick labels), or right-click it for Axis Settings…, Log Scale, Reverse Order and Add Reference Line…; the red triangle\'s Axis Settings lists every graph\'s axes. The graph\'s Python code draws the same axes.',
        sections: [
          { heading: 'Fields', choices: [
            ['Scale', '**Linear**, or **Log** (every value above 0). An axis of dates has no log scale.'],
            ['Minimum, Maximum', 'Where the axis starts and ends; an empty box leaves that end as the report draws it (from the data, or the report\'s own). On an axis of dates, a date: 2024-03-01, or 2024-03-01 12:30; on one of times of day, a time: 08:30, or 08:30:00; on one of lengths of time, such as the residuals of dates, a number in the unit that the window names, or a text such as 6 h.'],
            ['Increment', 'The step between two ticks, starting from the minimum (or from 0). On a log scale, the ratio between two ticks, starting from the minimum (or from 1): 10 gives a tick at each power of ten, 2 at 1, 2, 4, 8 and so on. On an axis of dates, a number of days, or a text such as 6 h, 1 month, 3 months or 1 year: months begin on their first day. On an axis of times, a time: 00:30 for half an hour. Empty: automatic.'],
            ['Reverse Order', 'The axis runs from its largest value to its smallest.'],
            ['Reference Lines', 'A line across the graph at a value, with an optional label, colour (Gray, Red, Blue, Green, Orange) and style (Solid, Dashed, Dotted). Fill in **To** as well for a shaded range between the two values. × removes a line.'],
            ['Defaults', 'Takes this axis\'s settings away: the axis is drawn as the report draws it.'],
          ] },
          { heading: 'Kept', text: 'The settings belong to the graph in the report: a redraw, Redo and a saved project keep them, and with By they apply to the same graph of every group. Graph Maker keeps them with the column on the axis.' },
          { heading: 'The graph\'s size', text: 'Drag the grip in a graph\'s lower right corner to make it larger or smaller, or right-click the graph for Size…; see Graph Size.' },
          { heading: 'Differences from JMP', list: [
            'The log scale has no base of its own: the increment gives the ratio between ticks.',
            'The number format, minor ticks, grid lines, tick label orientation and the Power and probability scales are not here.',
            'A categorical axis has no Axis Settings; in Graph Maker, right-click it for Order By.',
            'With By, a graph\'s settings apply to the same graph of every group, where in JMP each group\'s report has its own.',
          ] },
        ],
        more: { label: 'Reports', id: 'help-reports' },
      },
      'report:size': {
        kicker: 'Report', title: 'Graph Size',
        lead: 'A graph\'s width and height, as JMP\'s frame size: drag the grip in the graph\'s lower right corner (the mouse, a pen or a finger), or focus the grip and use the arrow keys (shift for bigger steps), or right-click the graph for Size… and type them in pixels.',
        sections: [
          { heading: 'Fields', choices: [['Width', 'At least 240 pixels, and no wider than the report has room for: in a narrower window the graph gets narrower, and it comes back to your width when there is room again.'], ['Height', '140 to 2400 pixels.']] },
          { heading: 'Back to the report\'s size', text: 'A double-click on the grip, or Default Size in the graph\'s right-click menu.' },
          { heading: 'Kept', text: 'The size belongs to the graph in the report: a redraw, Redo and a saved project keep it, and with By it applies to the same graph of every group. The graph\'s Python code draws its figure in the same proportions (its figsize), and Save Report as HTML or Word and Print use the size. Graph Maker keeps its own Graph Size, which its grip sets.' },
        ],
        more: { label: 'Reports', id: 'help-reports' },
      },
    });
  }

  SM.axis = Object.freeze({ layout, clocks, namesStep, spanOf, clockNamed, clockAgain, clockOf, clockTicks, clockStep, evenStep, evenStart, roomOf, timeSizes, barCode, wire, amend, settle, open, menuItems, info, axisAt, patch, refShapes, applyAll, clean, keyOf, get, put, pyAxis, codeOf, reportItem, paperLayout, sizeItems, sizeDialog, sizedCode, imageItems, copyGraph, saveGraph, COLORS, DASHES, colorOf });
}(typeof self !== 'undefined' ? self : this));

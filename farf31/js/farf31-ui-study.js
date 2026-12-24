/* ==========================================================================
   FARF31.HTML: WHAT COMES OUT OF A STUDY OF MANY RUNS

   The lower half of the Variations tab. Of every run one figure is read (the
   peak, its time, the release at a time, the amount released) for one
   nuclide or the sum, and drawn as suits the study: against the value that
   was varied, as bars for each input up and down, as the share of the runs
   below it, with how it follows each random input. The releases themselves
   are drawn as curves, or as percentiles when they are many.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, el, C, V, R: RES, T, state, fmt, table } = F;
  const PS = [0.05, 0.25, 0.5, 0.75, 0.95];
  const FEW = 30;   // so many curves can be told apart, or at least seen; more are drawn as percentiles

  /* ----------------------------------------------------------------------
     What is looked at
     ---------------------------------------------------------------------- */

  const atTime = () => T.quantity(state.view.varT, 'time').value;
  const done = (st) => st.runs.map((r, q) => q).filter((q) => st.runs[q] && !st.runs[q].error);

  function look(st) {
    const v = state.view, names = st.nuclides.map((n) => n.name);
    let of = v.varOf === '*sum' && names.length > 1 ? 'sum' : names.indexOf(v.varOf);
    if (of === -1) {   // the one that comes out the most of, in the unit chosen
      const peak = (i) => (st.base && !st.base.error ? st.base.peaks[i].rate * V.per(st.nuclides, i, v.varUnits) : 0);
      of = names.reduce((b, n, i) => (peak(i) > peak(b) ? i : b), 0);
    }
    return { what: v.varWhat, of, unit: v.varUnits, t: atTime() };
  }

  /** Why the figure asked for cannot be read off the runs; '' when it can.
      The releases themselves (`whole`) need no time to be read at. */
  function trouble(st, l, whole) {
    if (l.of === 'sum' && l.unit === 'mol' && l.what !== 'when') return 'Moles of different nuclides are not added: choose Bq/a or Sv/a for the sum.';
    if (l.unit === 'sv' && !(l.of === 'sum' ? st.nuclides.some((n) => n.factor > 0) : st.nuclides[l.of].factor > 0)) return `${l.of === 'sum' ? 'No nuclide of these runs' : st.nuclides[l.of].name} has a factor (Sv/Bq): give it on the Input tab, and run them again.`;
    if (whole) return '';
    if (l.what === 'at' && !(l.t > 0)) return 'Give the time the release is read at.';
    if (l.what === 'at' && st.want.t !== l.t) return `These runs were not asked for the release at ${fmt(l.t)} a: run them again.`;
    return '';
  }

  const nameOf = (st, l) => (l.of === 'sum' ? 'the sum' : st.nuclides[l.of].name);
  const unitOf = (l) => (l.what === 'when' ? 'a' : l.what === 'released' ? RES.UNITS[l.unit].amount : RES.UNITS[l.unit].rate);
  const titleOf = (st, l) => ({ peak: `highest release of ${nameOf(st, l)}`, when: `time of the highest release of ${nameOf(st, l)}`, at: `release of ${nameOf(st, l)} at ${fmt(l.t)} a`, released: `amount of ${nameOf(st, l)} released` }[l.what]);
  const colorFor = (st, l) => (l.of === 'sum' ? F.sumColor() : F.colorOf(st.nuclides[l.of].name));
  const weightsOf = (st) => (st.kind === 'table' ? done(st).map((i) => st.jobs[i].weight) : null);
  const heavy = (st) => V.uneven(weightsOf(st));
  const each = (st) => (st.kind === 'table' ? 'tubes' : 'runs');
  const fade = (hex, a) => { const h = hex.replace('#', ''); return `rgba(${[0, 2, 4].map((q) => parseInt(h.slice(q, q + 2), 16)).join(',')},${a})`; };

  /* ----------------------------------------------------------------------
     The releases: curves, or percentiles
     ---------------------------------------------------------------------- */

  const curvesOf = (st, l) => done(st).map((i) => V.curve(st.runs[i], st.nuclides, l.of, l.unit));
  /** The percentiles and the mean at each time: worked out once. */
  function bandsOf(st, l) {
    const key = `${l.of}|${l.unit}|${done(st).length}`;
    if (!st.bands || st.bands.key !== key) st.bands = { key, ...V.bands(curvesOf(st, l), PS, weightsOf(st)) };
    return st.bands;
  }

  function releases(st, l) {
    const v = state.view, ts = st.want.times, q = done(st), wide = st.kind === 'random' || (st.kind === 'table' && q.length > FEW), traces = [], tops = [], lines = [], keys = [];
    const ink = F.sumColor(), soft = F.ink('--text-muted'), base = st.base && !st.base.error ? V.curve(st.base, st.nuclides, l.of, l.unit) : null;
    const top = (y) => y.reduce((a, b) => Math.max(a, b), 0), three = (a) => fmt(a, 3);
    const add = (y, o) => { const p = F.xy(ts, y, v.varLogX, v.varLogY); if (!p.x.length) return; lines.push(p); tops.push(top(y)); traces.push(F.figureLine({ ...p, ...F.told(p.y, three), ...o })); };
    const curves = curvesOf(st, l);
    let span = null;
    if (wide) {
      const b = bandsOf(st, l), color = l.of === 'sum' ? F.ink('--text-secondary') : colorFor(st, l);
      tops.push(top(b.p[2]), top(b.p[4]));
      span = v.varLogY ? F.logSpan(tops) : null;
      // a log axis has no zero: where a percentile is zero its edge runs off the bottom
      const low = span ? 10 ** (span[0] - 1) : 0, at = Array.from(ts.keys()).filter((k) => ts[k] > 0 || !v.varLogX), x = at.map((k) => ts[k]);
      const edge = (y, below, extra) => traces.push(F.figureLine({ x, y: at.map((k) => Math.max(low, y[k])), showlegend: false, line: { color, width: 0 }, ...F.told(at.map((k) => y[k]), (a) => `${below} below ${three(a)}`, true), ...extra }));
      const band = (a, z, name, dark) => {
        const fill = { fillcolor: fade(color, dark) };
        edge(b.p[a], `${100 * PS[a]} %`, {});
        edge(b.p[z], `${100 * PS[z]} %`, { name, fill: 'tonexty', showlegend: true, ...fill });
        keys.push({ text: name, fill: fill.fillcolor });
      };
      band(0, 4, `90 % of the ${each(st)}`, 0.15);
      band(1, 3, `half of the ${each(st)}`, 0.25);
      add(b.p[2], { name: 'the median', line: { color } });
      keys.push({ text: 'the median', color });
      if (st.kind === 'random') { add(b.mean, { name: 'the mean', line: { color, dash: 'dash' } }); keys.push({ text: 'the mean', color, dash: 'dash' }); }
      lines.push(F.xy(ts, b.p[4], v.varLogX, v.varLogY));
    } else {
      curves.forEach((y, n) => add(y, { name: F.plain(st.jobs[q[n]].label), line: { color: st.kind === 'range' ? F.ramp(n, q.length) : soft, width: st.kind === 'range' ? 2 : 1.2 }, opacity: st.kind === 'range' ? 1 : 0.7 }));
      if (st.kind === 'table') keys.push({ text: 'each tube', color: soft });
      else (q.length > 10 ? [0, Math.floor(q.length / 2), q.length - 1] : [...q.keys()]).forEach((n) => keys.push({ text: st.jobs[q[n]].label, color: F.ramp(n, q.length) }));
    }
    if (st.kind === 'table') { const color = F.ink('--color-kvot-accent'); add(V.weighted(curves, weightsOf(st)), { name: 'all of the tubes together', line: { color, width: 2.8 } }); keys.push({ text: `all of the tubes together${heavy(st) ? ', by weight' : ''}`, color }); }
    else if (base) { add(base, { name: 'the case', line: { color: ink, width: 1.8, dash: 'dot' } }); keys.push({ text: 'the case', color: ink, dash: 'dot' }); }
    if (!lines.some((p) => p.x.length)) return { empty: `Nothing comes out of ${nameOf(st, l)} in ${RES.UNITS[l.unit].rate}.` };
    span = v.varLogY ? F.logSpan(tops.filter((x) => x > 0).sort((a, b) => b - a).slice(0, 200)) : null;
    let xr = F.seen(lines, span ? 10 ** span[0] : 1e-3 * Math.max(...tops));
    if (xr) xr = v.varLogX ? [Math.log10(xr[0]), Math.log10(xr[1])] : [Math.min(0, xr[0]), xr[1]];
    const y = F.figureAxis(`release of ${l.of === 'sum' ? 'all' : nameOf(st, l)} (${RES.UNITS[l.unit].rate})`, v.varLogY, span);
    if (!v.varLogY) y.rangemode = 'tozero';
    const g = { keys, traces, layout: F.figureLayout({ x: F.figureAxis('time (a)', v.varLogX, xr), y, keep: `v|${st.key}|${l.of}|${l.unit}|${v.varLogX}|${v.varLogY}` }) };
    if (traces.length > 12) g.layout.hovermode = 'closest';
    return g;
  }

  /* ----------------------------------------------------------------------
     The figure of every run
     ---------------------------------------------------------------------- */

  /** An axis for the figure read: logarithmic when it spans much. */
  function figureAxisFor(st, l, values) {
    const some = values.filter((x) => x > 0 && Number.isFinite(x)), log = some.length === values.filter((x) => Number.isFinite(x)).length && some.length > 1 && Math.max(...some) / Math.min(...some) > 5;
    const a = F.figureAxis(`${titleOf(st, l)} (${unitOf(l)})`, log);
    if (!log) a.rangemode = 'tozero';
    return a;
  }

  function against(st, l) {
    const inp = st.inputs.find((i) => i.key === st.plan.range.input), q = done(st), xs = q.map((i) => st.jobs[i].values[inp.key]), ys = q.map((i) => V.figure(st.runs[i], st.nuclides, l));
    if (!ys.some((y) => Number.isFinite(y) && y > 0)) return { empty: `Nothing comes out of ${nameOf(st, l)}.` };
    const color = colorFor(st, l), b = V.figure(st.base, st.nuclides, l), wide = Math.min(...xs) > 0 && Math.max(...xs) / Math.min(...xs) > 8;
    const said = (x, y) => `${inp.label} ${fmt(x)}${inp.unit && inp.unit !== '×' ? ` ${inp.unit}` : ''}: ${fmt(y)} ${unitOf(l)}`;
    const traces = [{ ...F.figureLine({ x: xs, y: ys, name: titleOf(st, l), line: { color }, ...F.told(ys, (y, k) => said(xs[k], y), true) }), mode: 'lines+markers', marker: { size: 7, color } }];
    if (inp.base > 0 && Number.isFinite(inp.base) && Number.isFinite(b)) traces.push({ type: 'scatter', mode: 'markers', x: [inp.base], y: [b], name: 'the case', marker: { size: 11, symbol: 'diamond-open', color: F.sumColor(), line: { width: 2 } }, ...F.told([b], (y) => `the case, ${said(inp.base, y)}`, true) });
    return { traces, layout: F.figureLayout({ x: F.figureAxis(`${inp.label}${inp.unit ? ` (${inp.unit === '×' ? 'factor' : inp.unit})` : ''}`, wide), y: figureAxisFor(st, l, ys), keep: `f|${st.key}|${l.what}|${l.of}|${l.unit}`, extra: { hovermode: 'closest' } }) };
  }

  /** Each input down and up: [{ inp, down, up }], the ones that move the figure most first. */
  function swings(st, l) {
    const by = new Map(), b = V.figure(st.base, st.nuclides, l);
    st.jobs.forEach((j, q) => {
      const [key] = Object.keys(j.values), inp = st.inputs.find((i) => i.key === key), y = st.runs[q] && !st.runs[q].error ? V.figure(st.runs[q], st.nuclides, l) : NaN;
      if (!by.has(key)) by.set(key, { inp, down: NaN, up: NaN });
      by.get(key)[j.values[key] < inp.base ? 'down' : 'up'] = y;
    });
    const far = (r) => Math.max(...[r.down, r.up].map((y) => (y >= 0 ? Math.abs(Math.log(y / b)) : 0)));   // of nothing at all: infinitely
    return { base: b, rows: [...by.values()].sort((x, y) => far(y) - far(x) || 0) };
  }

  function tornado(st, l) {
    const { base, rows } = swings(st, l), by = fmt(st.plan.each.by);
    if (!(base > 0)) return { empty: `Nothing comes out of ${nameOf(st, l)} in the case itself.` };
    const names = rows.map((r) => r.inp.short), lo = 1e-6, ratio = (y) => Math.max(lo, y / base);   // where nothing comes out the bar goes to the end
    const times = (of) => { const t = fmt(of, of > 0.1 && of < 10 ? 3 : 2); return t === '1' ? '' : `×${t}`; };
    const side = (which, name, color) => {
      const x = [], y = [], tips = [], ends = { x: [], y: [], text: [] };
      rows.forEach((r) => {
        const q = ratio(r[which]), of = r[which] / base;
        if (!Number.isFinite(q)) return;
        const tip = `${r.inp.short} ${which === 'up' ? '×' : '÷'} ${by}: ${fmt(r[which])} ${unitOf(l)}, × ${fmt(of, 3)}`;
        x.push(1, q, null); y.push(r.inp.short, r.inp.short, null); tips.push(tip, tip, null);
        ends.x.push(q); ends.y.push(r.inp.short); ends.text.push(q < 1 ? `${times(of)}\u2009` : `\u2009${times(of)}`);
      });
      return [{ type: 'scatter', mode: 'lines', x, y, name, text: tips, hovertemplate: '%{text}<extra></extra>', line: { color, width: 11, simplify: false }, connectgaps: false },
        { type: 'scatter', mode: 'text', x: ends.x, y: ends.y, text: ends.text, textposition: ends.x.map((q) => (q < 1 ? 'middle left' : 'middle right')), textfont: { size: 11, color: F.ink('--text-secondary') }, hoverinfo: 'skip', showlegend: false, cliponaxis: false }];
    };
    const all = rows.flatMap((r) => [ratio(r.down), ratio(r.up)]).filter(Number.isFinite), a = Math.log10(Math.min(1, ...all)), b = Math.log10(Math.max(1, ...all)), pad = Math.max(0.1, 0.14 * (b - a));
    const x = F.figureAxis(`${titleOf(st, l)}, over that of the case`, true, [a - pad, b + pad]);
    const y = { ...F.figureAxis('', false), type: 'category', categoryorder: 'array', categoryarray: names.slice().reverse(), autorange: false, range: [-0.6, names.length - 0.4], showgrid: false };
    return { height: 90 + 30 * names.length, traces: [...side('down', `the input ÷ ${by}`, F.color(1)), ...side('up', `the input × ${by}`, F.color(0))],
      layout: F.figureLayout({ x, y, keep: `t|${st.key}|${l.what}|${l.of}|${l.unit}`, down: { x: 1, text: 'the case' }, extra: { hovermode: 'closest', showlegend: true, legend: { orientation: 'h', x: 0, y: 1.02, yanchor: 'bottom', font: { size: 12 } }, margin: { l: 90, r: 30, t: 44, b: 48 } } }) };
  }

  function shares(st, l) {
    const w = weightsOf(st), got = done(st).map((i, k) => ({ y: V.figure(st.runs[i], st.nuclides, l), w: w ? w[k] : 1 })).filter((q) => Number.isFinite(q.y)), s = V.standing(got.map((q) => q.y), got.map((q) => q.w)), n = s.y.length, some = Array.from(s.y).filter((y) => y > 0);
    if (n < 2 || !some.length) return { empty: `Nothing comes out of ${nameOf(st, l)}.` };
    const x = figureAxisFor(st, l, some), low = n - some.length;
    const color = colorFor(st, l), b = V.figure(st.base, st.nuclides, l), at = (p) => V.percentile(s, p), by = heavy(st) ? ', by weight,' : '';
    // the line goes through the points marked on it, on a log axis too
    const marked = [0.05, 0.5, 0.95], line = [...some.map((y, k) => [y, s.at[low + k]]), ...marked.map((p) => [at(p), p]).filter(([y]) => y > 0)].sort((a, c) => a[1] - c[1] || a[0] - c[0]);
    const traces = [F.figureLine({ x: line.map(([y]) => y), y: line.map(([, p]) => 100 * p), name: `the ${each(st)}`, line: { color }, ...F.told(line, ([y, p]) => `${fmt(100 * p, 3)} % of the ${each(st)}${by} have less than ${fmt(y)} ${unitOf(l)}`, true) }),
      { type: 'scatter', mode: 'markers+text', x: marked.map(at), y: marked.map((p) => 100 * p), text: ['5 %', 'half', '95 %'], textposition: ['bottom right', 'bottom right', 'top left'], cliponaxis: false, textfont: { size: 11, color: F.ink('--text-secondary') }, marker: { size: 8, color }, name: 'percentiles', customdata: marked.map((p) => `${100 * p} %: ${fmt(at(p))} ${unitOf(l)}`), hovertemplate: '%{customdata}<extra></extra>', showlegend: false }];
    return { traces, layout: F.figureLayout({ x, y: { ...F.figureAxis(`share of the ${each(st)} with less${by ? ', by weight' : ''} (%)`, false, [0, 100]) }, keep: `s|${st.key}|${l.what}|${l.of}|${l.unit}`, down: st.kind === 'random' && b > 0 ? { x: b, text: 'the case' } : null, extra: { hovermode: 'closest' } }) };
  }

  /** How the figure follows each random input: rank correlations. */
  function follows(st, l) {
    const q = done(st), ys = q.map((i) => V.figure(st.runs[i], st.nuclides, l)), keys = Object.keys(st.jobs[0].values);
    return keys.map((key) => ({ inp: st.inputs.find((i) => i.key === key), r: V.correlation(q.map((i) => st.jobs[i].values[key]), ys) })).filter((c) => c.inp && Number.isFinite(c.r)).sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
  }
  function correlations(st, l) {
    const rows = follows(st, l);
    if (!rows.length) return { empty: 'The figure is the same in every run.' };
    const names = rows.map((r) => r.inp.short), color = F.color(1);
    return { height: 90 + 30 * names.length, traces: [{ type: 'bar', orientation: 'h', x: rows.map((r) => r.r), y: names, marker: { color }, width: 0.5, text: rows.map((r) => fmt(r.r, 2)), textposition: 'outside', textfont: { size: 11, color: F.ink('--text-secondary') }, cliponaxis: false, customdata: rows.map((r) => `${r.inp.short}: ${fmt(r.r, 3)}`), hovertemplate: '%{customdata}<extra></extra>', name: 'rank correlation' }],
      layout: F.figureLayout({ x: { ...F.figureAxis('rank correlation: 1 when it always rises with the input, −1 when it always falls', false, [-1.12, 1.12]), tickvals: [-1, -0.5, 0, 0.5, 1], ticktext: ['−1', '−0.5', '0', '0.5', '1'] },
        y: { ...F.figureAxis('', false), type: 'category', categoryorder: 'array', categoryarray: names.slice().reverse(), autorange: false, range: [-0.6, names.length - 0.4], showgrid: false }, keep: `r|${st.key}|${l.what}`, down: { x: 0, text: '' }, extra: { hovermode: 'closest', margin: { l: 90, r: 30, t: 22, b: 48 } } }) };
  }

  /* ----------------------------------------------------------------------
     Tables
     ---------------------------------------------------------------------- */

  /** The top of a curve on the lattice, from a parabola through the points
      beside it: { rate, t }. */
  function topOf(ts, y) {
    let k = 0;
    for (let q = 1; q < y.length; q++) if (y[q] > y[k]) k = q;
    if (!(y[k] > 0) || k === 0 || k === y.length - 1 || !(y[k - 1] > 0) || !(y[k + 1] > 0)) return { rate: y[k] || 0, t: y[k] > 0 ? ts[k] : NaN };
    const [a, b, c] = [y[k - 1], y[k], y[k + 1]].map(Math.log), d = a - 2 * b + c, u = d < 0 ? 0.5 * (a - c) / d : 0;
    return { rate: Math.exp(b - 0.25 * (a - c) * u), t: ts[k] * (ts[k + 1] / ts[k]) ** u };
  }

  function drawStats(st, l) {
    const box = $('f31VarStats'), u = unitOf(l), rows = [];
    if (st.kind === 'range' || st.kind === 'each') { box.replaceChildren(); return; }
    const q = done(st), s = V.summary(q.map((i) => V.figure(st.runs[i], st.nuclides, l)), weightsOf(st), PS), by = heavy(st) ? ', by weight' : '';
    if (st.kind === 'table') {
      const all = V.weighted(curvesOf(st, l), weightsOf(st)), top = topOf(st.want.times, all), amount = q.reduce((a, i) => a + st.jobs[i].weight * V.figure(st.runs[i], st.nuclides, { ...l, what: 'released' }), 0);
      rows.push([`all of the tubes together, highest (${RES.UNITS[l.unit].rate})`, fmt(top.rate)], ['when (a)', fmt(top.t)], [`all of the tubes together, released (${RES.UNITS[l.unit].amount})`, fmt(amount)]);
    } else {
      const top = topOf(st.want.times, bandsOf(st, l).mean);
      rows.push([`highest of the mean release (${RES.UNITS[l.unit].rate})`, `${fmt(top.rate)} at ${fmt(top.t)} a`]);
    }
    if (s) rows.push([`${titleOf(st, l)} (${u})${by}: mean`, `${fmt(s.mean)}${st.kind === 'random' ? ` ± ${fmt(s.sd / Math.sqrt(s.n), 2)}` : ''}`], ['standard deviation', fmt(s.sd)], ['least', fmt(s.min)], ...PS.map((p, i) => [`${p === 0.5 ? 'half' : `${100 * p} %`} below`, fmt(s.p[i])]), ['most', fmt(s.max)]);
    if (st.base && !st.base.error) rows.push(['the case itself', fmt(V.figure(st.base, st.nuclides, l))]);
    box.replaceChildren(el('h3', { text: st.kind === 'table' ? 'The tubes' : 'The runs together' }), table(['figure', 'value'], rows, { caption: 'What is said of all the runs together', cls: 'f31-stats' }));
  }

  function take(st, q) {
    const j = st.jobs[q];
    state.kase = C.copy(V.withValues(st.kase, j.values));
    F.commit(`the values of “${j.label}”`, { fresh: true, told: `The case has the values of “${j.label}”.` });
    F.say(`The case has the values of “${j.label}”.`, { label: 'Undo', run: F.undo });
  }

  function drawRuns(st, l) {
    const box = $('f31VarRuns'), u = l.unit, made = done(st), ranked = st.kind === 'random' || st.kind === 'table';
    const keys = [...new Set(st.jobs.flatMap((j) => Object.keys(j.values)))].map((key) => st.inputs.find((i) => i.key === key)).filter(Boolean), one = st.kind === 'each';
    const read = (r, what) => V.figure(r, st.nuclides, { ...l, what });
    let order = st.jobs.map((j, q) => q).filter((q) => st.runs[q]);
    if (ranked) order = order.map((q) => [q, st.runs[q].error ? -Infinity : V.figure(st.runs[q], st.nuclides, l)]).sort((a, b) => b[1] - a[1]).map(([q]) => q);
    const heavy = st.jobs.some((j) => j.weight !== 1), all = order.length, show = order.slice(0, st.shown || 50);
    const no = trouble(st, l, true) !== '';
    const head = [st.kind === 'table' ? 'tube' : 'run', ...(one || st.kind === 'range' ? [] : keys.map((i) => `${i.short}${i.unit && i.unit !== '×' ? ` (${i.unit})` : ''}`)), ...(heavy ? ['weight'] : []), `peak (${RES.UNITS[u].rate})`, 'peak at (a)', `released (${RES.UNITS[u].amount})`, ...(st.want.t > 0 && l.what === 'at' ? [`at ${fmt(st.want.t)} a`] : []), ''];
    // in a range each run has the colour of its curve; one that failed has none
    const called = (label, q) => (st.kind !== 'range' ? label : el('span', { class: 'f31-key' }, el('i', {}, q === undefined ? F.key(F.sumColor(), 'dot') : made.includes(q) && F.key(F.ramp(made.indexOf(q), made.length))), label));
    const line = (label, r, j, q) => [called(label, q), ...(one || st.kind === 'range' ? [] : keys.map((i) => fmt(j && j.values[i.key] !== undefined ? j.values[i.key] : i.base))), ...(heavy ? [j ? fmt(j.weight) : ''] : []),
      ...(r && !r.error && !no ? [fmt(read(r, 'peak')), fmt(read(r, 'when')), fmt(read(r, 'released')), ...(st.want.t > 0 && l.what === 'at' ? [fmt(read(r, 'at'))] : [])] : [r && r.error ? r.error : '–', '–', '–', ...(st.want.t > 0 && l.what === 'at' ? ['–'] : [])]),
      j ? el('button', { type: 'button', class: 'f31-btn secondary small', text: 'Take', 'aria-label': `Take the values of ${j.label} into the case`, on: { click: () => take(st, q) } }) : ''];
    box.replaceChildren(el('h3', { text: st.kind === 'table' ? 'Every tube, the highest first' : ranked ? 'The runs, the highest first' : 'The runs' }),
      table(head, [...(st.kind === 'table' ? [] : [{ cls: 'total', cells: line('the case', st.base) }]), ...show.map((q) => line(st.jobs[q].label, st.runs[q], st.jobs[q], q))], { caption: 'The runs of the study', cls: 'f31-list' }),
      show.length < all ? el('p', { class: 'f31-more' }, el('button', { type: 'button', class: 'f31-btn secondary small', text: `Show ${Math.min(500, all - show.length)} more`, on: { click: () => { st.shown = (st.shown || 50) + 500; drawRuns(st, l); } } })) : '');
  }

  /* ----------------------------------------------------------------------
     The tab
     ---------------------------------------------------------------------- */

  const FIGURES = {
    range: [['The releases', releases], ['The figure against the value', against]],
    each: [['How far each input moves the figure', tornado]],
    random: [['The releases', releases], ['How the figure is spread', shares], ['How the figure follows each input', correlations]],
    table: [['The releases', releases], ['How the figure is spread', shares]],
  };
  const PLACES = ['f31ChartVaryA', 'f31ChartVaryB', 'f31ChartVaryC'];

  function drawVary() {
    F.drawSetup();
    const st = state.study, ready = st && st.over && st.base && done(st).length > 0;
    $('f31VarOut').hidden = !ready;
    $('f31VarEmpty').hidden = !!ready || F.studying();
    if (!ready) {
      if (st && st.over) $('f31VarEmpty').textContent = st.stopped ? 'Stopped before a run was made.' : `No run succeeded: ${(st.runs.find((r) => r && r.error) || st.base || {}).error || ''}`;
      return;
    }
    const v = state.view, l = look(st), why = trouble(st, l), names = st.nuclides.map((n) => n.name), pick = $('f31VarOf'), list = JSON.stringify(names);
    if (pick.dataset.list !== list) { pick.dataset.list = list; pick.replaceChildren(...F.options([...names.map((n) => [n, n]), ...(names.length > 1 ? [['*sum', 'the sum of all']] : [])])); }
    pick.value = l.of === 'sum' ? '*sum' : names[l.of];
    $('f31VarWhat').value = v.varWhat;
    $('f31VarUnits').value = v.varUnits;
    $('f31VarTBox').hidden = v.varWhat !== 'at';
    for (const id of ['f31VarLogX', 'f31VarLogY']) $(id).closest('label').hidden = st.kind === 'each';   // no release is drawn
    F.putField($('f31VarT'), v.varT);
    F.fieldError($('f31VarT'), v.varWhat === 'at' && !(l.t > 0) ? 'A time above 0' : '');
    const old = st.key !== F.studyKey(), bad = st.runs.filter((r) => r && r.error), odd = st.runs.filter((r) => r && r.failed > 0).length;
    const said = [];
    if (st.stopped) said.push(`Stopped: ${done(st).length.toLocaleString('en')} of the ${st.jobs.length.toLocaleString('en')} runs were made.`);
    if (old) said.push('The case or the study has been changed since these runs were made.');
    if (bad.length) said.push(`${bad.length} run${bad.length === 1 ? '' : 's'} failed (${bad[0].error}) and ${bad.length === 1 ? 'is' : 'are'} left out.`);
    if (odd) said.push(`In ${odd} run${odd === 1 ? '' : 's'} a unit response does not carry what leaves the tube: look at ${odd === 1 ? 'it' : 'them'} one at a time.`);
    $('f31VarSaid').replaceChildren(...said.map((text) => el('li', { text })));
    const shown = FIGURES[st.kind];
    $('f31VarFigs').dataset.kind = st.kind;   // first: how wide they are goes by it
    PLACES.forEach((id, q) => {
      const box = $(id).closest('figure'), f = shown[q];
      box.hidden = !f;
      if (!f) return;
      box.querySelector('figcaption').textContent = f[0];
      const no = f[1] === releases ? trouble(st, l, true) : why, fig = no ? { empty: no } : f[1](st, l);
      box.querySelector('.f31-keys').replaceChildren(...(fig.keys || []).map((k) => el('span', { class: 'f31-key' }, el('i', {}, k.fill ? F.keyFill(k.fill) : F.key(k.color, k.dash)), k.text)));
      box.classList.toggle('grows', !!fig.height);
      $(id).style.height = fig.height ? `${fig.height}px` : '';
      F.showFigure(id, fig);
    });
    if (why) $('f31VarStats').replaceChildren(); else drawStats(st, l);
    drawRuns(st, l);
  }

  /** The study's figures as { title, make }, for the pictures. */
  function studyFigures() {
    const st = state.study;
    if (!st || !st.over) return [];
    const l = look(st);
    return trouble(st, l) ? [] : FIGURES[st.kind].map(([title, make]) => ({ title, make: () => make(st, l), size: st.kind === 'each' ? { height: Math.max(360, 90 + 34 * swings(st, l).rows.length) } : undefined }));
  }

  /** The release at the times of the study: percentiles, or the curves, for a
      file; null where there is no such release. */
  function studyCurves() {
    const st = state.study, l = look(st);
    if (trouble(st, l, true)) return null;
    const q = done(st), curves = q.map((i) => V.curve(st.runs[i], st.nuclides, l.of, l.unit)), ts = st.want.times, rate = RES.UNITS[l.unit].rate, of = nameOf(st, l);
    if (st.kind === 'random' || q.length > 250) {
      const b = bandsOf(st, l);
      return { head: ['time (a)', `mean of ${of} (${rate})`, ...PS.map((p) => `${100 * p} % below (${rate})`)], rows: ts.map((t, k) => [t, b.mean[k], ...b.p.map((y) => y[k])]).filter((r) => r.slice(1).some((x) => x > 0)) };
    }
    return { head: ['time (a)', ...q.map((i) => `${st.jobs[i].label} (${rate})`)], rows: ts.map((t, k) => [t, ...curves.map((c) => c[k])]).filter((r) => r.slice(1).some((x) => x > 0)) };
  }

  /** The time the release is read at has been changed: runs that are made in
      a moment are made again, others when they are asked for. */
  function newTime() {
    const st = state.study;
    if (st && st.over && state.view.varWhat === 'at' && atTime() > 0 && st.want.t !== atTime() && st.key === F.studyKey() && st.took < 4000) F.runStudy();
  }

  Object.assign(F, { drawVary, studyFigures, studyCurves, studyRows: () => V.rows(state.study, state.view.varUnits), newStudyTime: newTime });
}(window.F31));

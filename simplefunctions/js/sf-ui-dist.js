/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: THE DISTRIBUTIONS TAB

   One element's solubilities as a histogram, a cumulative curve or an
   exceedance curve, the histogram split by the solid that controls, with a
   distribution fitted to them and other runs and the reference beside them;
   or all the elements at once, each small, on one axis. Under the one, two
   fields to read off it: the share above a solubility, and a percentile.
   ========================================================================== */
/* global SFModel, SFResults, SFNumber, SFChem, registerActions */
(function (ui) {
  'use strict';

  const { $, state, esc, count, logText, percent, status } = ui;

  const NOUN = { hist: 'histogram', cdf: 'cumulative distribution', ccdf: 'exceedance' };

  /* ---------------------------------------------------------------------
     What is drawn
     --------------------------------------------------------------------- */
  /** log10 S of one element in order, apart for each solid that controls: [{k, logs}], the solids in their own order. Kept with the run. */
  const apart = new WeakMap();
  function bySolid(R, e) {
    let have = apart.get(R.res);
    if (!have) apart.set(R.res, have = new Map());
    if (have.has(e)) return have.get(e);
    const S = R.res.S[e], C = R.res.control[e];
    const n = R.summary[e].counts;
    const list = n.map((m, k) => ({ k, logs: new Float64Array(m), at: 0 }));
    for (let i = 0; i < C.length; i++) if (C[i] < 255 && S[i] > 0) { const x = list[C[i]]; x.logs[x.at++] = Math.log10(S[i]); }
    const got = list.filter((x) => x.at).map((x) => ({ k: x.k, logs: x.logs.subarray(0, x.at).sort() }));
    if (have.size > 40) have.clear();
    have.set(e, got);
    return got;
  }

  /* ---------------------------------------------------------------------
     Fitted distributions, in the background: a normal and a skew-normal one
     to log10 S, the better of them kept (SFModel.fitDistribution). A sample
     past 20,001 values is fitted by as many quantiles of it.
     --------------------------------------------------------------------- */
  const FEW = 20001;
  const fitsKept = new WeakMap();
  function fitsOf(R) {
    if (!fitsKept.has(R)) fitsKept.set(R, { got: new Map(), job: null });
    return fitsKept.get(R);
  }
  const sampleFor = (R, e) => { const s = SFResults.sorted(R.res, e); return Float64Array.from(s.length > FEW ? SFResults.quantiles(s, FEW) : s, (x) => 10 ** x); };
  /** The fits of the elements named, as they come: those that are not there yet are asked for, and the tab drawn again when they are. */
  function fits(R, places) {
    const F = fitsOf(R);
    const missing = places.filter((e) => !F.got.has(e));
    if (missing.length && !F.job) {
      F.job = ui.job('fits', { samples: missing.map((e) => (R.summary[e].stats.sd > 0 ? sampleFor(R, e) : null)) });
      F.job.promise.then((list) => { list.forEach((f, i) => F.got.set(missing[i], f)); F.job = null; if (state.tab === 'dist') ui.draw(); },
        (err) => { F.job = null; missing.forEach((e) => F.got.set(e, null)); status(`No distribution could be fitted: ${err.message}`, 'error'); });
    }
    return F.got;
  }
  /** The chosen distribution of a fit on `n` points from `lo` to `hi`: {x, pdf, cdf}, x as log10 S in mol/kg. */
  function curveOf(fit, lo, hi, n = 400) {
    const { skew, normal } = fit;
    const pdf = fit.best === 'normal' ? (x) => Math.exp(-0.5 * ((x - normal.mu) / normal.sigma) ** 2) / (normal.sigma * Math.sqrt(2 * Math.PI)) : (x) => SFModel.skewNormalPdf(x, skew.xi, skew.omega, skew.alpha);
    const x = Array.from({ length: n }, (_, i) => lo + (hi - lo) * i / (n - 1));
    let cdf;
    if (fit.best === 'normal') cdf = x.map((v) => SFModel.normCdf((v - normal.mu) / normal.sigma));
    else {
      // The skew-normal's own integral, by Simpson's rule from where nothing is left out.
      const from = Math.min(lo, skew.xi - 9 * skew.omega);
      let at = from, sum = 0;
      cdf = x.map((v) => {
        const m = Math.max(2, 2 * Math.ceil((v - at) / (skew.omega / 40)));
        const h = (v - at) / m;
        if (h > 0) { let s = pdf(at) + pdf(v); for (let k = 1; k < m; k++) s += (k % 2 ? 4 : 2) * pdf(at + k * h); sum += s * h / 3; at = v; }
        return Math.min(1, sum);
      });
    }
    return { x, pdf: x.map(pdf), cdf };
  }
  /** How far the fitted cumulative curve is from the sample's at the most. */
  function distance(fit, s) {
    const c = curveOf(fit, s[0], s[s.length - 1], 1500);
    let D = 0;
    let j = 0;
    for (let i = 0; i < c.x.length; i++) {
      while (j < s.length && s[j] < c.x[i]) j++;
      D = Math.max(D, Math.abs(j / s.length - c.cdf[i]));
    }
    return D;
  }
  const NAMES = { normal: 'normal', 'skew-normal': 'skew-normal' };

  /**
   * How the runs and the reference beside this one are drawn: each in its own
   * colour, except over bars in the colours of the solids, where a blue line
   * would be taken for the blue solid. There they are told apart in ink.
   */
  const INKS = [['text', 'solid'], ['muted', 'solid'], ['text', 'dot']];
  function styled(others, solids) {
    let k = 0;
    return others.map((o) => { if (!solids || o.dash === 'dot') return o; const [ink, dash] = INKS[k++ % INKS.length]; return { ...o, colour: (c) => c[ink], dash }; });
  }
  /** A line for the legend, drawn as it is in the chart. */
  const STROKES = { dot: '2 3', dash: '6 3.5' };
  const lineKey = (colour, text, dash) => `<span><svg class="sf-line-key" viewBox="0 0 24 4" aria-hidden="true"><path d="M0 2H24" stroke="${colour}" stroke-width="2"${STROKES[dash] ? ` stroke-dasharray="${STROKES[dash]}"` : ''}/></svg>${text}</span>`;
  /** A fit in words, its figures in the units chosen. */
  function sayFit(f) {
    const n = f.normal, k = f.skew, up = ui.shift();
    return f.best === 'normal' ? `normal, mean ${logText(n.mu + up, 3)}, standard deviation ${logText(n.sigma, 3)}`
      : `skew-normal, ξ ${logText(k.xi + up, 3)}, ω ${logText(k.omega, 3)}, α ${SFNumber.print(k.alpha, 3)}`;
  }

  /* ---------------------------------------------------------------------
     One element
     --------------------------------------------------------------------- */
  function drawOne(R, e) {
    const view = state.view.dist;
    const { kind } = view;
    const E = R.plan.elements[e];
    const up = ui.shift();
    const s = SFResults.sorted(R.res, e);
    const others = styled(view.others ? ui.others(E.el) : [], kind === 'hist' && view.phase);
    const solids = kind === 'hist' && view.phase ? bySolid(R, e) : [];
    const fit = view.fit ? fits(R, [e]).get(e) : undefined;
    const lo = Math.min(s[0], ...others.map((o) => o.logs[0])), hi = Math.max(s[s.length - 1], ...others.map((o) => o.logs[o.logs.length - 1]));
    const width = Number(view.width);
    const edges = SFResults.edges(lo, hi, width);
    const mids = edges.slice(1).map((x, i) => (x + edges[i]) / 2 + up);
    const share = (logs, n) => SFResults.histogram(logs, edges).map((c) => 100 * c / n);
    const stairs = (y) => ({ x: edges.flatMap((x, i) => (i ? [x + up, x + up] : [x + up])).slice(0, -1).concat(edges[edges.length - 1] + up), y: y.flatMap((v) => [v, v]).concat(0) });
    ui.chart('sfChartDist', (c, forFile) => {
      const data = [];
      const line = (x, y, colour, name, extra = {}) => data.push({ type: 'scatter', mode: 'lines', x, y, name, line: { color: colour, width: 2, ...extra.line }, hovertemplate: `${name}<br>%{x:.2f}: %{y:.3g}${kind === 'hist' ? ' %' : ''}<extra></extra>` });
      if (kind === 'hist') {
        const bar = (logs, colour, name) => ({ type: 'bar', x: mids, y: share(logs, s.length), width, name, marker: { color: colour, line: { width: 0 } }, hovertemplate: `%{x:.2f}: %{y:.2f} %<extra>${name}</extra>` });
        if (view.phase) solids.forEach((x) => data.push(bar(x.logs, ui.solidColour(x.k, c), SFChem.label(E.solids[x.k].id))));
        else data.push(bar(s, c.run, 'this run'));
        for (const o of others) { const st = stairs(share(o.logs, o.logs.length)); line(st.x, st.y, o.colour(c), esc(o.name), { line: { shape: 'linear', dash: o.dash } }); }
        if (fit) { const f = curveOf(fit, edges[0], edges[edges.length - 1]); line(f.x.map((x) => x + up), f.pdf.map((p) => 100 * p * width), c.text, `fitted, ${NAMES[fit.best]}`, { line: { dash: 'dash' } }); }
      } else {
        const over = kind === 'ccdf';
        const curve = (logs, colour, name, dash) => {
          const p = SFResults.cdf(logs, 1500);
          // The exceedance of the i-th of n is what lies above it, (n − i)/n: none above the last.
          line(p.x.map((x) => x + up), over ? p.y.map((y) => 1 - y + 1 / logs.length) : p.y, colour, name, { line: { shape: over ? 'vh' : 'hv', dash } });
        };
        // This run last, over the others: where they are the same it is the one that is seen.
        for (const o of others) curve(o.logs, o.colour(c), esc(o.name), o.dash);
        curve(s, c.run, 'this run');
        if (fit) { const f = curveOf(fit, lo - 0.3, hi + 0.3); line(f.x.map((x) => x + up), over ? f.cdf.map((y) => (1 - y > 0 ? 1 - y : null)) : f.cdf, c.text, `fitted, ${NAMES[fit.best]}`, { line: { dash: 'dash' } }); }
      }
      const least = 0.5 / Math.max(s.length, ...others.map((o) => o.logs.length));
      return {
        data,
        layout: {
          barmode: 'stack', bargap: 0, hovermode: 'closest', showlegend: !!forFile && data.length > 1,
          xaxis: { title: `log<sub>10</sub> S of ${esc(E.el)}, ${ui.unitText()}` },
          yaxis: kind === 'hist' ? { title: `% of the realisations, per ${width} log units`, rangemode: 'tozero' } : kind === 'cdf' ? { title: 'share at or below', range: [0, 1.01] } : { title: 'share at or above', type: 'log', range: [Math.log10(least), 0.05], exponentformat: 'power' },
          margin: { l: 62, r: 16, t: forFile ? 40 : 12, b: 48 },
        },
      };
    }, { label: `The ${NOUN[kind]} of log10 S of ${E.name}: P5 ${logText(R.summary[e].stats.p5 + up)}, P50 ${logText(R.summary[e].stats.p50 + up)}, P95 ${logText(R.summary[e].stats.p95 + up)}`, name: `simplefunctions_${E.el}_${kind}` });

    const c = ui.colours();
    const names = [];
    if (kind === 'hist' && view.phase) solids.forEach((x) => names.push(`<span>${ui.swatch(ui.solidColour(x.k, c))}${SFChem.html(E.solids[x.k].id)} <b>${percent(x.logs.length / s.length)} %</b></span>`));
    else if (kind === 'hist') names.push(`<span>${ui.swatch(c.run)}this run</span>`);
    else names.push(lineKey(c.run, 'this run'));
    others.forEach((o) => names.push(lineKey(o.colour(c), esc(o.name), o.dash)));
    if (view.fit) names.push(fit === undefined ? '<span>a distribution is being fitted…</span>' : fit ? lineKey(c.text, `fitted: ${sayFit(fit)}`, 'dash') : '<span>no distribution can be fitted</span>');
    $('sfDistLegend').innerHTML = names.join('');

    // The figures of what is drawn, side by side.
    const rows = [['this run', s], ...others.map((o) => [o.name, o.logs, o])];
    const figure = (logs, p) => logText(SFResults.percentile(logs, p) + up);
    const mean = (logs) => logs.reduce((a, b) => a + b, 0) / logs.length;
    const table = rows.map(([name, logs, o]) => {
      const m = mean(logs);
      let v = 0;
      for (const x of logs) v += (x - m) * (x - m);
      return `<tr><th scope="row" class="text">${esc(name)}</th><td>${count(o && o.n ? o.n : logs.length)}</td><td>${logText(logs[0] + up)}</td>${[0.05, 0.25, 0.5, 0.75, 0.95].map((p) => `<td>${figure(logs, p)}</td>`).join('')}<td>${logText(logs[logs.length - 1] + up)}</td><td>${logText(m + up)}</td><td>${logText(Math.sqrt(v / Math.max(1, logs.length - 1)))}</td></tr>`;
    }).join('');
    let said = '';
    if (fit) said = `The fitted distribution is the ${NAMES[fit.best]} one, whose Akaike criterion is ${fit.best === 'normal' ? 'not the higher by more than 2' : `the lower by ${SFNumber.print(fit.normal.aic - fit.skew.aic, 3)}`}. Its cumulative curve is ${SFNumber.print(distance(fit, s), 2)} from the run’s at the most${s.length > FEW ? `; it was fitted to ${count(FEW)} quantiles of the ${count(s.length)} values` : ''}.`;
    $('sfDistNote').innerHTML = `<div class="sf-table-wrap"><table class="sf-table"><thead><tr><th scope="col" class="text">log<sub>10</sub> S, ${ui.unitText()}</th><th scope="col">values</th><th scope="col">least</th><th scope="col">P5</th><th scope="col">P25</th><th scope="col">P50</th><th scope="col">P75</th><th scope="col">P95</th><th scope="col">largest</th><th scope="col">mean</th><th scope="col">sd</th></tr></thead><tbody>${table}</tbody></table></div>${said ? `<p class="sf-muted">${said}</p>` : ''}`;
    readOff();
  }

  /** The two fields under the chart: the share above what is typed, and the percentile asked for. */
  function readOff() {
    const R = state.result;
    if (!R) return;
    const e = R.plan.elements.findIndex((E) => E.el === state.el);
    const s = SFResults.sorted(R.res, e);
    $('sfDistAtUnit').textContent = ui.unitText();
    const say = (field, out, rule, f) => {
      if (!field.value.trim()) { ui.why(field, ''); out.innerHTML = ''; return; }
      const got = SFNumber.read(field.value);
      if (got.state === 'partial') { out.innerHTML = ''; return; }
      if (got.state !== 'number' || !rule(got.value)) { out.innerHTML = '<span class="sf-why">not such a number</span>'; return; }
      out.innerHTML = f(got.value);
    };
    say($('sfDistAt'), $('sfDistAbove'), (x) => x > 0, (x) => { const p = SFResults.shareAbove(s, Math.log10(x) - ui.shift()); return `<b>${percent(p)} %</b>, ${count(Math.round(p * s.length))} of ${count(s.length)}`; });
    say($('sfDistP'), $('sfDistValue'), (x) => x >= 0 && x <= 100, (x) => {
      const v = SFResults.percentile(s, x / 100), [a, b] = SFResults.limitsOf(s, x / 100);
      return `<b>${ui.solubility(v)}</b> ${ui.unitText()}, log ${logText(v + ui.shift())}${Number.isFinite(a) && Number.isFinite(b) ? ` <span class="sf-muted">(95 % limits ${logText(a + ui.shift())} to ${logText(b + ui.shift())})</span>` : ''}`;
    });
  }

  /* ---------------------------------------------------------------------
     All elements, each small, on one axis
     --------------------------------------------------------------------- */
  /** The axis they share, and the bins: some sixty, whatever is chosen for the one. */
  function shared(R) {
    const lo = Math.min(...R.summary.map((s) => s.stats.min)), hi = Math.max(...R.summary.map((s) => s.stats.max));
    const up = ui.shift();
    const a = Math.floor(lo + up), b = Math.ceil(hi + up);
    const width = [0.1, 0.2, 0.25, 0.5].find((w) => (b - a) / w <= 80) || 0.5;
    const step = [1, 2, 4, 5].find((x) => (b - a) / x <= 5) || 10;
    const ticks = [];
    for (let x = Math.ceil(a / step) * step; x <= b; x += step) ticks.push(x);
    return { a, b, width, ticks, edges: SFResults.edges(a - up, b - up, width) };
  }

  function drawAll(R) {
    const view = state.view.dist;
    const c = ui.colours();
    const ax = shared(R);
    const up = ui.shift();
    const W = 240, H = 84;
    const X = (x) => W * (x + up - ax.a) / (ax.b - ax.a);
    const got = view.fit ? fits(R, R.summary.map((s, e) => e)) : new Map();
    const cells = R.summary.map(({ el, stats }, e) => {
      const s = SFResults.sorted(R.res, e);
      const parts = view.kind === 'hist' && view.phase ? bySolid(R, e).map((x) => ({ logs: x.logs, colour: ui.solidColour(x.k, c) })) : [{ logs: s, colour: c.run }];
      const fit = got.get(e);
      const paths = [];
      if (view.kind === 'hist') {
        const heights = parts.map((p) => SFResults.histogram(p.logs, ax.edges));
        const total = heights[0].map((_, i) => heights.reduce((a, h) => a + h[i], 0));
        const curve = fit ? curveOf(fit, ax.edges[0], ax.edges[ax.edges.length - 1], 240) : null;
        const top = Math.max(...total, ...(curve ? curve.pdf.map((p) => p * ax.width * s.length) : [0])) || 1;
        const Y = (v) => H - (H - 4) * v / top;
        const base = new Float64Array(total.length);
        heights.forEach((h, k) => {
          let d = '';
          h.forEach((n, i) => { if (!n) return; const x0 = X(ax.edges[i]), x1 = X(ax.edges[i + 1]); d += `M${x0.toFixed(1)} ${Y(base[i]).toFixed(1)}V${Y(base[i] + n).toFixed(1)}H${(x1 - 0.4).toFixed(1)}V${Y(base[i]).toFixed(1)}Z`; base[i] += n; });
          paths.push(`<path d="${d}" fill="${parts[k].colour}"/>`);
        });
        if (curve) paths.push(`<path d="${curve.x.map((x, i) => `${i ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(curve.pdf[i] * ax.width * s.length).toFixed(1)}`).join('')}" class="fit"/>`);
      } else {
        const p = SFResults.cdf(s, 300);
        const y = view.kind === 'cdf' ? (v) => H - (H - 4) * v : (v) => 4 + (H - 4) * v;
        paths.push(`<path d="${p.x.map((x, i) => `${i ? 'L' : 'M'}${X(x).toFixed(1)} ${y(p.y[i]).toFixed(1)}`).join('')}" fill="none" stroke="${c.run}" stroke-width="1.6"/>`);
        if (fit) { const f = curveOf(fit, ax.edges[0], ax.edges[ax.edges.length - 1], 240); paths.push(`<path d="${f.x.map((x, i) => `${i ? 'L' : 'M'}${X(x).toFixed(1)} ${y(f.cdf[i]).toFixed(1)}`).join('')}" class="fit"/>`); }
      }
      const grid = ax.ticks.map((x) => `<path d="M${X(x - up).toFixed(1)} 0V${H}" class="grid"/>`).join('');
      return `<button type="button" class="sf-mini" data-on-click="sf:showElement" data-el="${esc(el)}" data-key="mini:${esc(el)}" aria-label="${esc(R.plan.elements[e].name)}: P5 ${logText(stats.p5 + up)}, P50 ${logText(stats.p50 + up)}, P95 ${logText(stats.p95 + up)}. Show it large">
        <span class="sf-mini-head"><b>${esc(el)}</b><span>${logText(stats.p50 + up)}</span></span>
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${grid}${paths.join('')}</svg>
        <span class="sf-axis" aria-hidden="true">${ax.ticks.map((x) => `<span style="left:${(100 * (x - ax.a) / (ax.b - ax.a)).toFixed(1)}%">${logText(x, 0)}</span>`).join('')}</span></button>`;
    });
    const host = $('sfChartDistAll');
    host.hidden = false;
    host.innerHTML = `<div class="sf-minis">${cells.join('')}</div>`;
    ui.charts.set('sfChartDistAll', { name: `simplefunctions_all_${view.kind}`, build: (k) => figureOfAll(R, ax, got, k) });
    $('sfDistLegend').innerHTML = `<span>log<sub>10</sub> S in ${ui.unitText()}, the same axis for all; beside each name its P50. ${view.kind === 'hist' && view.phase ? 'The colours are the solids that control; press an element to see which they are. ' : 'Press an element to see it large. '}${view.fit && got.size < R.summary.length ? 'Distributions are being fitted…' : ''}</span>`;
    const list = R.summary.map(({ el }, e) => ({ el, e, f: got.get(e) })).filter((x) => x.f);
    $('sfDistNote').innerHTML = view.fit && list.length ? `<h3 class="sf-h">Fitted to log<sub>10</sub> S</h3><div class="sf-table-wrap"><table class="sf-table"><thead><tr><th scope="col" class="text">Element</th><th scope="col" class="text">The better one</th><th scope="col">mean</th><th scope="col">sd</th><th scope="col">ξ</th><th scope="col">ω</th><th scope="col">α</th><th scope="col">AIC, normal less skew</th><th scope="col">farthest from the run</th></tr></thead><tbody>${list.map(({ el, e, f }) => `<tr><th scope="row" class="el">${esc(el)}</th><td class="text">${NAMES[f.best]}</td><td>${logText(f.normal.mu + up, 3)}</td><td>${logText(f.normal.sigma, 3)}</td><td>${logText(f.skew.xi + up, 3)}</td><td>${logText(f.skew.omega, 3)}</td><td>${SFNumber.print(f.skew.alpha, 3)}</td><td>${SFNumber.print(f.normal.aic - f.skew.aic, 3)}</td><td>${SFNumber.print(distance(f, SFResults.sorted(R.res, e)), 2)}</td></tr>`).join('')}</tbody></table></div>` : '';
  }

  /** The same as one picture, for a file: a chart of twenty. */
  function figureOfAll(R, ax, got, c) {
    const view = state.view.dist;
    const cols = 4, rows = Math.ceil(R.summary.length / cols);
    const up = ui.shift();
    const data = [], layout = { margin: { l: 20, r: 20, t: 24, b: 34 }, annotations: [], bargap: 0, barmode: 'stack' };
    R.summary.forEach(({ el, stats }, e) => {
      const n = e ? String(e + 1) : '';
      const col = e % cols, row = Math.floor(e / cols);
      const x0 = col / cols + 0.01, x1 = (col + 1) / cols - 0.01, y1 = 1 - row / rows - 0.012, y0 = 1 - (row + 1) / rows + 0.03;
      layout[`xaxis${n}`] = { domain: [x0, x1], anchor: `y${n}`, range: [ax.a, ax.b], tickvals: ax.ticks, tickfont: { size: 9, color: c.muted }, ticklen: 2 };
      layout[`yaxis${n}`] = { domain: [y0, y1], anchor: `x${n}`, showticklabels: false, showgrid: false, ticks: '', rangemode: 'tozero' };
      layout.annotations.push({ xref: 'paper', yref: 'paper', x: x0 + 0.004, y: y1, xanchor: 'left', yanchor: 'top', showarrow: false, text: `<b>${esc(el)}</b>  ${logText(stats.p50 + up)}`, font: { size: 11, color: c.text } });
      const at = { xaxis: `x${n}`, yaxis: `y${n}` };
      const s = SFResults.sorted(R.res, e);
      const mids = ax.edges.slice(1).map((x, i) => (x + ax.edges[i]) / 2 + up);
      if (view.kind === 'hist') {
        const parts = view.phase ? bySolid(R, e).map((x) => [x.logs, ui.solidColour(x.k, c)]) : [[s, c.run]];
        for (const [logs, colour] of parts) data.push({ type: 'bar', x: mids, y: SFResults.histogram(logs, ax.edges), width: ax.width, marker: { color: colour, line: { width: 0 } }, ...at });
      } else {
        const p = SFResults.cdf(s, 400);
        data.push({ type: 'scatter', mode: 'lines', x: p.x.map((x) => x + up), y: view.kind === 'cdf' ? p.y : p.y.map((y) => 1 - y), line: { color: c.run, width: 1.6 }, ...at });
      }
      const f = got.get(e);
      if (f) { const k = curveOf(f, ax.edges[0], ax.edges[ax.edges.length - 1], 240); data.push({ type: 'scatter', mode: 'lines', x: k.x.map((x) => x + up), y: view.kind === 'hist' ? k.pdf.map((p) => p * ax.width * s.length) : view.kind === 'cdf' ? k.cdf : k.cdf.map((y) => 1 - y), line: { color: c.text, width: 1, dash: 'dash' }, ...at }); }
    });
    return { data, layout };
  }

  /* ---------------------------------------------------------------------
     The tab
     --------------------------------------------------------------------- */
  function draw() {
    const R = state.result;
    const view = state.view.dist;
    const one = view.show === 'one';
    const e = ui.fillElements($('sfDistEl'), R.plan.elements);
    $('sfDistElWrap').hidden = !one;
    $('sfDistPhaseWrap').hidden = view.kind !== 'hist';
    $('sfDistWidthWrap').hidden = view.kind !== 'hist' || !one;
    $('sfDistOthersWrap').hidden = !one || !ui.others(state.el).length;
    $('sfDistRead').hidden = !one;
    if (one) { ui.noChart('sfChartDistAll'); drawOne(R, e); } else { ui.noChart('sfChartDist'); drawAll(R); }
  }
  ui.TABS.dist = { draw, needsRun: true };

  /** What is drawn, as numbers. */
  function rowsDrawn() {
    const R = state.result;
    const view = state.view.dist;
    const up = ui.shift();
    const unit = `log10 S (${ui.unitText()})`;
    if (view.show === 'all') {
      const ax = shared(R);
      return [[`${unit} from`, 'to', ...R.summary.map((s) => s.el)], ...ax.edges.slice(1).map((x, i) => [ax.edges[i] + up, x + up, ...R.summary.map((s, e) => { const logs = SFResults.sorted(R.res, e); return SFResults.histogram(logs, ax.edges)[i] / logs.length; })])];
    }
    const e = R.plan.elements.findIndex((E) => E.el === state.el);
    const s = SFResults.sorted(R.res, e);
    const others = view.others ? ui.others(state.el) : [];
    if (view.kind !== 'hist') {
      const out = [[unit, view.kind === 'cdf' ? 'share at or below' : 'share above']];
      const p = SFResults.cdf(s, 2000);
      p.x.forEach((x, i) => out.push([x + up, view.kind === 'cdf' ? p.y[i] : 1 - p.y[i]]));
      return out;
    }
    const edges = SFResults.edges(Math.min(s[0], ...others.map((o) => o.logs[0])), Math.max(s[s.length - 1], ...others.map((o) => o.logs[o.logs.length - 1])), Number(view.width));
    const solids = bySolid(R, e);
    const columns = [[`share of the realisations, ${state.el}`, s, s.length], ...(solids.length > 1 ? solids.map((x) => [R.plan.elements[e].solids[x.k].id, x.logs, s.length]) : []), ...others.map((o) => [o.name, o.logs, o.logs.length])].map(([name, logs, n]) => [name, SFResults.histogram(logs, edges).map((k) => k / n)]);
    return [[`${unit} from`, 'to', ...columns.map((c) => c[0])], ...edges.slice(1).map((x, i) => [edges[i] + up, x + up, ...columns.map((c) => c[1][i])])];
  }
  /** Every element's fits: made first where they are not yet. */
  async function fitRows() {
    const R = state.result;
    const F = fitsOf(R);
    const all = R.summary.map((s, e) => e);
    while (all.some((e) => !F.got.has(e))) { fits(R, all); if (F.job) await F.job.promise.catch(() => {}); }
    return [['Element', 'The better one', 'normal: mean of log10 S (mol/kg)', 'normal: sd', 'skew-normal: xi', 'skew-normal: omega', 'skew-normal: alpha', 'AIC, normal', 'AIC, skew-normal', 'values'],
      ...R.summary.map(({ el }, e) => { const f = F.got.get(e); return f ? [el, f.best, f.normal.mu, f.normal.sigma, f.skew.xi, f.skew.omega, f.skew.alpha, f.normal.aic, f.skew.aic, f.n] : [el, 'none']; })];
  }

  registerActions({ 'sf:distRead': () => readOff() });

  const has = () => { if (!state.result) throw new Error('there is no run'); };
  ui.atStart(() => ui.exports('dist', [
    { label: 'CSV', hint: 'what is drawn, as numbers', run: () => { has(); ui.saveCsv(`simplefunctions_${state.view.dist.show === 'all' ? 'all' : state.el}_${state.view.dist.kind}.csv`, rowsDrawn()); } },
    { label: 'Copy for a spreadsheet', hint: 'what is drawn, as numbers', run: () => { has(); return ui.copyRows(rowsDrawn()); } },
    { label: 'Fitted distributions', hint: 'of all elements, CSV', run: async () => { has(); ui.saveCsv('simplefunctions_fits.csv', await fitRows()); } },
    ...ui.figures(() => (state.view.dist.show === 'all' ? 'sfChartDistAll' : 'sfChartDist')),
  ]));
  Object.assign(ui, { fitRows });

}(window.SFUI));

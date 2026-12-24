/* ==========================================================================
   EROSION_CORROSION.HTML: THE DEPOSITION HOLES

   One realisation at a time, in three ways: every hole's numbers in a table,
   the layout as a map, and one hole with the whole chain of its numbers.
   A press on a hole in the table, on the map, or on another tab leads to the
   last of them.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, el, R, T, state, fmt, fmtYears, count, table } = F;

  const real = () => Number(F.realOf(state.view.holeReal, false));
  const res = () => state.run.out.results[real()];
  const layoutOf = () => state.run.tables[real()];

  /* ----------------------------------------------------------------------
     The table
     ---------------------------------------------------------------------- */

  let shown = F.FIRST;
  let of = '';
  let got = { key: '', run: null, rows: [] };

  /** The holes as they are filtered, searched and sorted. */
  function rowsNow() {
    const { key, asc } = state.sort.holes;
    const as = JSON.stringify([real(), state.view.holeFilter, state.find.holes, key, asc]);
    if (got.key !== as || got.run !== state.run) got = { key: as, run: state.run, rows: R.sorted(R.holeRows(res(), state.view.holeFilter, state.find.holes), key, asc) };
    return got.rows;
  }

  function drawTable() {
    const rows = rowsNow();
    if (of !== got.key) { of = got.key; shown = F.FIRST; }
    const all = res().n;
    $('ecHoleNote').textContent = rows.length === all ? count(all, 'hole') : rows.length ? `${rows.length.toLocaleString('en')} of ${count(all, 'hole')}` : 'No hole is like this.';
    F.grid($('ecHoleTable'), {
      columns: R.HOLE_COLUMNS, rows: rows.slice(0, shown), sort: state.sort.holes, again: () => { F.save(); F.draw(); },
      caption: 'The deposition holes, one row each', press: (r) => lookAt(real(), r.id),
    });
    F.moreLine($('ecHoleMore'), rows, shown, () => { shown += F.MORE; F.draw(); });
  }

  /** The table for a file, the numbers in full. */
  function holeTable() {
    const place = layoutOf().x ? layoutOf() : null;
    return [[...R.HOLE_COLUMNS.map((c) => `${c.label}${c.unit ? ` (${c.unit})` : ''}`), ...(place ? ['x (m)', 'y (m)', 'z (m)'] : [])],
      ...rowsNow().map((r) => [...R.HOLE_COLUMNS.map((c) => R.cell(r[c.key])), ...(place ? [place.x[r._i], place.y[r._i], place.z[r._i]].map(R.cell) : [])])];
  }

  /* ----------------------------------------------------------------------
     The map. Three hues, which is what every eye tells apart in a scatter,
     for the holes where the buffer is lost; greys and other marks for the
     rest, which are most of them.
     ---------------------------------------------------------------------- */

  const hidden = new Set();     // the kinds that are not drawn, for as long as the page is open

  /** How each fate is drawn. */
  function looks() {
    const soft = F.isDark() ? '#59626c' : '#c3cad2';
    const mid = F.isDark() ? '#8d97a3' : '#7d8894';
    return {
      dry: { color: soft, size: 3, symbol: 'circle', mark: 'round' }, flowing: { color: mid, size: 4.5, symbol: 'circle', mark: 'round' }, rejected: { color: mid, size: 6, symbol: 'x-thin', mark: 'cross' },
      advective: { color: F.color(1), size: 7.5, symbol: 'circle', mark: 'round' }, lost: { color: F.color(3), size: 9, symbol: 'diamond', mark: 'diamond' }, fails: { color: F.color(0), size: 11, symbol: 'circle', mark: 'round' },
    };
  }

  /** The least and the most of some numbers: by one loop, since those of very many holes, spread into Math.min, run past the stack. */
  const ends = (of) => of.reduce(([lo, hi], x) => [Math.min(lo, x), Math.max(hi, x)], [Infinity, -Infinity]);

  const PLANES = { xy: ['x', 'y', 'x (m)', 'y (m)'], xz: ['x', 'z', 'x (m)', 'z (m)'], yz: ['y', 'z', 'y (m)', 'z (m)'] };

  /** What is said of a hole on the map. */
  function wordsOf(r, i, fate) {
    const c = r.columns;
    const chance = c.nHsPoints[i] / r.key.nHs;
    const more = fate === 'fails' || fate === 'lost' ? `for ${T.pct(chance)} of the sulphide values` : '';
    return `<b>${F.plain(r.id[i])}</b><br>${R.FATES.find((f) => f[0] === fate)[1]}${more ? ` ${more}` : ''}${c.tAdv[i] < 1e98 && !c.reject[i] ? `<br>advective after ${fmtYears(c.tAdv[i])} years` : ''}${c.reject[i] ? `: ${F.M.rejectReasons(c.rejectBits[i]).join(', ')}` : ''}`;
  }

  function mapFigure() {
    const none = F.nothing('where the holes are');
    if (none) return { empty: none };
    const r = res();
    const t = layoutOf();
    if (!t.x) return { empty: `The hydro data ${state.run.names[real()]} have no coordinates of the holes: there is no map to draw.` };
    const [a, b, xName, yName] = PLANES[state.view.mapPlane];
    const by = state.view.mapBy;
    const kinds = R.fates(r);
    const traces = [];
    const ring = F.ink('--bg-primary');
    const put = (idx, marker, name) => {
      if (!idx.length) return;
      traces.push({ type: 'scatter', mode: 'markers', name, x: idx.map((i) => t[a][i]), y: idx.map((i) => t[b][i]), customdata: idx.map((i) => String(r.id[i])), text: idx.map((i) => wordsOf(r, i, R.FATES[kinds[i]][0])), hovertemplate: '%{text}<extra></extra>', marker });
    };
    const all = Array.from({ length: r.n }, (_, i) => i).filter((i) => Number.isFinite(t[a][i]) && Number.isFinite(t[b][i]));
    let legend = null;
    if (by === 'fate') {
      const look = looks();
      R.FATES.forEach(([id, label], k) => {
        if (hidden.has(id)) return;
        const l = look[id];
        put(all.filter((i) => kinds[i] === k), { color: l.color, size: l.size, symbol: l.symbol, line: l.mark === 'cross' ? { color: l.color, width: 1.3 } : { color: ring, width: l.size > 5 ? 1 : 0 } }, label);
      });
    } else {
      const c = R.COLOURINGS.find((q) => q.id === by);
      const value = all.map((i) => c.of(r, i));
      const some = all.filter((_, j) => value[j] > 0);
      const v = new Map(all.map((i, j) => [i, value[j]]));
      put(all.filter((_, j) => !(value[j] > 0)), { color: looks().dry.color, size: 3, symbol: 'circle', line: { width: 0 } }, 'none');
      if (some.length) {
        // the early ones are the ones that matter: they are the dark end, and lie on top
        const early = by === 'tAdv';
        some.sort((p, q) => (early ? v.get(q) - v.get(p) : v.get(p) - v.get(q)));
        const z = some.map((i) => Math.log10(v.get(i)));
        let [lo, hi] = ends(z);
        if (hi - lo < 0.1) { lo -= 0.5; hi += 0.5; }
        const ticks = F.T.logTicks(lo, hi, 7);
        const stops = [0, 1, 2, 3, 4].map((k) => [k / 4, F.ramp(early ? 4 - k : k, 5)]);
        put(some, {
          color: z, size: 8, symbol: 'circle', colorscale: stops, cmin: lo, cmax: hi, line: { color: ring, width: 0.7 }, showscale: true,
          colorbar: { title: { text: c.unit === '% of the sulphide values' ? '%' : c.unit, side: 'top', font: { size: 11 } }, tickmode: 'array', tickvals: ticks.tickvals.map(Math.log10), ticktext: ticks.ticktext, thickness: 12, len: 0.8, outlinewidth: 0, tickfont: { size: 11 } },
        }, c.label);
        traces[traces.length - 1].text = some.map((i) => `${wordsOf(r, i, R.FATES[kinds[i]][0])}<br>${c.label}: ${by === 'tAdv' ? fmtYears(v.get(i)) : fmt(v.get(i), 3)} ${c.unit}`);
      } else legend = 'No hole has a value of this.';
    }
    if (!traces.length) return { empty: legend || 'Nothing is ticked.' };
    const flat = state.view.mapPlane === 'xy';
    const wide = (k) => { const [lo, hi] = ends(all.map((i) => t[k][i])); return hi - lo; };
    const axis = (name, extra) => F.axis(name, false, null, { zeroline: false, hoverformat: ',.0f', tickformat: ',.0f', ...extra });
    return {
      traces, note: legend,
      tall: (w) => (flat ? Math.min(1600, Math.max(480, 170 + 1.1 * (w - 84) * wide(b) / (wide(a) || 1))) : 600),   // of a picture: no more than the layout needs
      layout: F.layout({ x: axis(xName), y: axis(yName, flat ? { scaleanchor: 'x', scaleratio: 1 } : {}), keep: `m|${state.run.names[real()]}|${state.view.mapPlane}`, extra: { hovermode: 'closest', margin: { l: 70, r: 14, t: 30, b: 48 } } }),
    };
  }

  const pressed = (ev) => { const p = ev.points && ev.points[0]; if (p && p.customdata !== undefined) lookAt(real(), p.customdata); };

  /** The kinds of holes with their number, each with a tick; or what the colours stand for. */
  function drawMapKeys(figure) {
    const box = $('ecMapLegend');
    if (figure.empty && figure.empty !== 'Nothing is ticked.') { box.hidden = true; return; }
    if (state.view.mapBy !== 'fate') {
      box.hidden = true;
      const c = R.COLOURINGS.find((q) => q.id === state.view.mapBy);
      $('ecHoleNote').textContent = figure.note || `${c.label}, on a log scale; a pale dot has none`;
      return;
    }
    const r = res();
    const kinds = R.fates(r);
    const n = new Array(R.FATES.length).fill(0);
    for (const k of kinds) n[k]++;
    const look = looks();
    const rows = R.FATES.map(([id, name], k) => ({ id, name, color: look[id].color, mark: look[id].mark, on: !hidden.has(id), set: (on) => { if (on) hidden.delete(id); else hidden.add(id); F.draw(); }, cells: [n[k].toLocaleString('en'), T.pct(n[k] / r.n)] })).reverse();
    F.legend(box, 'What becomes of the holes', ['holes', 'share'], rows);
  }

  /* ----------------------------------------------------------------------
     One hole
     ---------------------------------------------------------------------- */

  /** Go to a hole. */
  function lookAt(ri, id) {
    state.hole = { id: String(id) };
    state.view.holeReal = String(ri);
    state.view.holesAs = 'one';
    F.showTab('holes');
  }

  const indexIn = (r, id) => { for (let i = 0; i < r.n; i++) if (String(r.id[i]) === id) return i; return -1; };

  /** The hole looked at, in the realisation that is chosen: at first the one that adds the most to the failures. */
  function holeNow() {
    const r = res();
    if (state.hole) { const i = indexIn(r, state.hole.id); return { i, id: state.hole.id }; }
    let best = 0;
    for (let i = 1; i < r.n; i++) if ((r.columns.skip[i] ? 0 : r.columns.nHsPoints[i]) > (r.columns.skip[best] ? 0 : r.columns.nHsPoints[best])) best = i;
    return { i: best, id: String(r.id[best]) };
  }

  /** The numbers of a hole's chain in sections, as boxes. */
  function sections(e) {
    return e.sections.map((s) => el('section', {}, el('h3', { text: s.title }),
      s.models && table(['Loss rate by', 'kg/yr', 'the buffer is lost after'], s.models.map((m) => ({ cls: m.used ? 'total' : 'dim', cells: [m.used ? `${m.name}, used` : m.name, fmt(m.rate, 4), m.after] })), { caption: 'The buffer loss rate by each model' }),
      s.rows.length ? el('table', { class: 'ec-one-table' }, el('caption', { class: 'ec-off', text: s.title }), el('tbody', {}, s.rows.map((r) => el('tr', {}, el('th', { scope: 'row' }, r.label, r.how && el('small', { text: r.how })), el('td', { class: r.mark || null, text: r.value }))))) : el('p', { class: 'ec-muted', text: 'No criterion is on.' })));
  }

  function copperFigure() {
    const none = F.nothing('the copper of a hole');
    if (none) return { empty: none };
    const { i } = holeNow();
    if (i < 0) return { empty: '' };
    const { params: p, key, columns: c } = res();
    if (!(c.tAdv[i] < key.tLim)) return { empty: 'Its buffer stays for the whole time, and the copper with it.' };
    const log = state.view.copperLog;
    const curves = R.copper(state.run, real(), i, log ? 'log' : 'linear');
    const mm = 1000;
    const traces = curves.map((q, k) => F.line({ x: q.t, y: q.d.map((d) => d * mm), name: `[HS⁻] ${q.label}`, line: { color: F.ramp(curves.length - 1 - k, curves.length) }, ...F.told(q.d.map((d) => `${fmt(d * mm, 3)} mm`)) }));
    return { traces, layout: F.layout({ x: F.timeAxis(log, log ? [Math.log10(key.tLim / 1e4), Math.log10(key.tLim)] : [0, key.tLim]), y: F.axis('copper left (mm)', false, [0, p.dCan * mm * 1.04]), keep: `c|${log}` }) };
  }

  function drawOne() {
    const { run } = state;
    const { i, id } = holeNow();
    F.putField($('ecOneId'), id);
    const list = rowsNow();
    const at = list.findIndex((r) => String(r.id) === id);
    $('ecOneBefore').disabled = at === 0 || !list.length;
    $('ecOneAfter').disabled = at === list.length - 1;
    const some = i >= 0;
    $('ecOne').hidden = !some;
    $('ecHoleEmpty').hidden = some;
    if (!some) { $('ecHoleEmpty').textContent = `${run.names[real()]} has no hole ${id}.`; return; }
    const e = R.explain(run, real(), i);
    $('ecOneVerdict').textContent = e.verdict;
    $('ecOneVerdict').dataset.state = e.state;
    $('ecOneGrid').replaceChildren(...sections(e));
    const c = R.copper(run, real(), i);
    const figure = copperFigure();
    if (figure.empty) $('ecCopperKeys').hidden = true;
    else F.legend($('ecCopperKeys'), 'Sulphide', ['[HS⁻] (M)', 'corroded through after (years)'], c.map((q, k) => ({ id: q.label, name: T.capital(q.label), color: F.ramp(c.length - 1 - k, c.length), cells: [fmt(q.hs, 3), fmtYears(q.tFail)] })));
    drawElsewhere(id);
    F.show('ecChartCopper', figure);
  }

  /** The same position in the other realisations. */
  function drawElsewhere(id) {
    const { out, names } = state.run;
    const box = $('ecOneReals');
    if (out.results.length < 2) { box.replaceChildren(); return; }
    const look = looks();
    box.replaceChildren(el('h3', { text: `Position ${id} in each realisation` }), table(['Realisation', { text: 'what becomes of it', cls: 'text' }, 'advective after (yr)', 'chance of failing in time'], out.results.map((r, ri) => {
      const i = indexIn(r, id);
      const name = el('button', { type: 'button', class: 'ec-link', text: `r${ri + 1}: ${names[ri]}`, on: { click: () => lookAt(ri, id) } });
      if (i < 0) return { cls: 'dim', cells: [name, 'it has no such hole', '', ''] };
      const [fate, label] = R.FATES[R.fates(r)[i]];
      const c = r.columns;
      return { cls: ri === real() ? 'total' : null, cells: [name, el('span', { class: 'ec-key' }, F.keyFill(look[fate].color, look[fate].mark), label), c.reject[i] || c.tAdv[i] >= 1e98 ? '–' : fmtYears(c.tAdv[i]), fate === 'fails' ? T.pct(c.nHsPoints[i] / r.key.nHs) : '–'] };
    }), { caption: 'The same position in each realisation', text: [0, 1] }));
  }

  function oneId(input) {
    const id = input.value.trim();
    if (!state.run) return;
    const i = indexIn(res(), id);
    if (!F.taken(input, i < 0 ? `${state.run.names[real()]} has no hole ${id ? `“${id}”` : 'without an ID'}.` : '')) return;
    state.hole = { id };
    F.draw();
  }

  /** The hole before or after in the table's order. */
  function oneStep(by) {
    const list = rowsNow();
    if (!list.length) return;
    const at = list.findIndex((r) => String(r.id) === holeNow().id);
    const to = at < 0 ? 0 : Math.min(list.length - 1, Math.max(0, at + by));
    state.hole = { id: String(list[to].id) };
    F.fieldError($('ecOneId'), '');
    F.draw();
  }

  /* ----------------------------------------------------------------------
     The tab
     ---------------------------------------------------------------------- */

  function drawHoles() {
    const as = state.view.holesAs;
    F.segments($('ecHolesAs'), 'How the holes are shown', [['table', 'Table'], ['map', 'Map'], ['one', 'One hole']], as, (v) => { state.view.holesAs = v; F.save(); F.draw(); });
    F.fillSelect($('ecHoleFilter'), Object.entries(R.HOLE_FILTERS).map(([id, [label]]) => [id, label]), state.view.holeFilter);
    F.fillSelect($('ecMapBy'), [['fate', 'What becomes of it'], ...R.COLOURINGS.map((c) => [c.id, c.label])], state.view.mapBy);
    document.querySelectorAll('#ecPane-holes [data-as]').forEach((e) => { e.hidden = e.dataset.as !== as; });
    $('ecHoleNote').textContent = '';
    const none = F.nothing('every deposition hole');
    if (state.run) F.realChoice($('ecHoleReal'), String(real()), '');
    $('ecHoleTable').hidden = !!none || as !== 'table';
    $('ecHoleMore').hidden = true;
    $('ecOne').hidden = !!none || as !== 'one';
    $('ecHoleEmpty').hidden = !none;
    if (none || as !== 'map') { $('ecChartMap').hidden = true; $('ecChartMapEmpty').hidden = true; $('ecMapLegend').hidden = true; }
    if (none) { $('ecHoleEmpty').replaceChildren(...none); return; }
    if (as === 'table') drawTable();
    else if (as === 'one') drawOne();
    else { const figure = mapFigure(); drawMapKeys(figure); F.show('ecChartMap', figure, { plotly_click: pressed }); }
  }

  Object.assign(F, { drawHoles, lookAt, oneId, oneStep, holeTable, mapFigure, copperFigure, holeNow, holesName: () => state.run.names[real()] });
}(window.EC));

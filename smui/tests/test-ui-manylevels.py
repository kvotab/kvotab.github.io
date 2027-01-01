#!/usr/bin/env python3
"""smui.html in a real browser: a column with 1500 levels in Graph Maker.

Plotly measures each tick's name against the others, in a time that grows as
the square of their number: 1500 names (the Schooling example's `person`,
dragged to Y) held the page for minutes, and so did 1500 panels. An axis now
names as many levels as stand clear of each other, others as it is zoomed or
made larger, and all of them where they are few; there are at most 150
panels. Here:

- person dragged to Y by the mouse, as a person does it, then on X;
- the names on show: evenly spaced, clear of each other, each at its own
  level; zoomed in, back again, and in a taller graph;
- every element of the palette that takes such an axis;
- an axis of 30 levels, which keeps all its names, however small the graph;
- Wrap, Group X, Group Y, and Group X by Group Y: the panels, their rows, the
  note, and Save Transform Column's bins, which stay whole;
- the Python under the graph, run in the page: the same names and panels;
- Bivariate Analysis: a Contingency report's mosaic and its table, and a Oneway
  with a level for each row, whose fit has a column for each in statsmodels.

A page that stands still fails its check after LIMIT seconds, and ends the run.

Start a server on the repository root and headless Chrome (the recipe is in
README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT, then

    python3 smui/tests/test-ui-manylevels.py
"""
import asyncio
import json
import sys

from cdp import BASE, Checks, open_page, wait_engine
from test_charts import GRAPHS_JS, figures_from_outputs, strip_show

LIMIT = 30
check = Checks()

HELP = r'''
window.settle = () => new Promise(r => setTimeout(r, 120));
Object.defineProperty(window, '_gm', { configurable: true, get: () => SM.platforms.get('graphmaker').builder(window._rep) });
window.drawn = async () => { await _gm.idle(); for (let i = 0; i < 1500 && !(_gm.plot() && _gm.plot().drawn); i++) await new Promise(r => setTimeout(r, 20)); await settle(); return _gm.plot(); };
window.set = async (zones, els = null, extra = {}) => {
  await _gm.update(S => { for (const k of Object.keys(S.zones)) S.zones[k] = []; for (const [k, names] of Object.entries(zones)) S.zones[k] = names.map(n => ({ id: _rep.table.col(n).id, name: n })); S.auto = !els; if (els) S.elements = []; S.size = null; Object.assign(S, extra); });
  if (els) await _gm.elements(els);
  return drawn();
};
// The names on an axis as they stand on the screen: how many, the first and the last, the least distance
// between two, whether each stands at its own level's place, and the steps between their levels.
window.names = (p, w = 'y', col = 'person') => {
  const c = _rep.table.col(col), place = new Map(_rep.table.levels(c).map((v, i) => [String(v), i])), A = p.box._fullLayout[w + 'axis'], frame = p.box.getBoundingClientRect();
  const t = [...p.box.querySelectorAll(`.${w}tick text`)].map(e => { const b = e.getBoundingClientRect(); return { s: e.textContent, at: w === 'y' ? b.y + b.height / 2 - frame.y : b.x + b.width / 2 - frame.x }; }).sort((a, b) => place.get(a.s) - place.get(b.s));
  const gaps = t.slice(1).map((q, i) => Math.abs(q.at - t[i].at)), steps = new Set(t.slice(1).map((q, i) => place.get(q.s) - place.get(t[i].s)));
  return { n: t.length, first: t.length ? t[0].s : null, last: t.length ? t[t.length - 1].s : null, clear: gaps.every(g => g >= 10.5), home: t.every(q => Math.abs(q.at - (A._offset + A.l2p(place.get(q.s)))) < 3), steps: [...steps] };
};
// The share of a graph's plot area that its picture paints in a colour (the grid, the text and the borders are grey or white).
window.painted = async (p) => {
  const F = p.box._fullLayout._size, img = new Image(), w = p.box.clientWidth, h = p.box.clientHeight;
  img.src = await Plotly.toImage(p.box, { format: 'png', width: w, height: h }); await img.decode();
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(Math.round(F.l), Math.round(F.t), Math.round(F.w), Math.round(F.h)).data; let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 100 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 25) n++;
  return n / (d.length / 4);
};
// Words of a graph that lie over each other, by more than 2 px each way (the letters, which are 0.7 of their line's height).
window.over = (p) => {
  const letters = (e) => { const b = e.getBoundingClientRect(), up = e.textContent.length > 2 && b.height > b.width, x = up ? 0.15 * b.width : 0, y = up ? 0 : 0.15 * b.height; return { left: b.left + x, right: b.right - x, top: b.top + y, bottom: b.bottom - y }; };
  const t = [...p.box.querySelectorAll('.infolayer text, .cartesianlayer [class$="tick"] text')].filter(e => e.textContent.trim()).map(e => ({ s: e.textContent, b: letters(e) })), out = [];
  for (let i = 0; i < t.length; i++) for (let j = 0; j < i; j++) { const a = t[i].b, b = t[j].b; if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) out.push(`${t[j].s} | ${t[i].s} at ${[b.left, b.right, a.left, a.right].map(Math.round)}`); }
  return out.slice(0, 5);
};
// How wide and how high the narrowest panel is.
window.least = (p) => { const f = p.box._fullLayout, k = Object.keys(f).filter(q => /^[xy]axis\d*$/.test(q)); return ['x', 'y'].map(w => Math.round(Math.min(...k.filter(q => q[0] === w).map(q => f[q]._length)))); };
window.notes = () => _rep.body.innerText.split('\n').filter(s => /levels; /.test(s));
// Oneway of log wage by a column: the report, how long until it was drawn, what it warns of, its analysis of variance and its tables of levels.
window.oneway = async (x, options = {}) => {
  if (window._ow) SM.app.closeReport(_ow);
  const t = _rep.table, t0 = performance.now(), rep = window._ow = SM.app.openReport(SM.platforms.get('bivariate'), { roles: { y: [t.col('log wage').id], x: [t.col(x).id] }, options }, t); await new Promise(r => rep.on('done', r));
  for (let i = 0; i < 1000 && !rep.plots[0].drawn; i++) await new Promise(r => setTimeout(r, 20)); const ms = performance.now() - t0; await settle();
  const tables = [...rep.body.querySelectorAll('table.sm-rt')].map(q => [q.tHead, q.tBodies[0]].map(h => [...h.rows].map(r => [...r.cells].map(c => c.textContent))));
  return { rep, ms, say: [...rep.body.querySelectorAll('.sm-ob-warn, .sm-ob-error')].map(e => e.textContent), aov: (tables.find(([h]) => h[0].includes('F Ratio')) || [])[1], levels: tables.filter(([h]) => h[0][0] === 'Level').map(q => q[1]) };
};
window.panels = (p) => ({ n: Object.keys(p.userLayout).filter(k => /^xaxis\d*$/.test(k)).length, rows: new Set(p.rows.flat().filter(r => r != null)).size });
'''


class Frozen(Exception):
    pass


async def ev(page, js):
    """js in the page; Frozen when the page has not answered in LIMIT seconds."""
    try:
        return await page.ev(f'(async () => {{ {js} }})()', timeout=LIMIT)
    except asyncio.TimeoutError:
        raise Frozen(js[:160]) from None


async def run_code(page, say):
    """The Python under the graph, run in the page: what the expression `say` gives after it, or the error."""
    code = await ev(page, 'return _rep.body.querySelector(".sm-code code").textContent;')
    code = strip_show(code) + f'\nimport json as _json\nprint("SMUI-FIGURES " + _json.dumps({say}))\nplt.close("all")\n'
    out = await page.ev(f'__gr.run({json.dumps(code)}, _rep.table)', timeout=90)
    return figures_from_outputs(out.get('outputs')) if isinstance(out, dict) else (None, out)


async def checks(page):
    check('engine ready', await wait_engine(page), 'ready')
    await page.ev(HELP)
    await page.ev(GRAPHS_JS)
    at = await ev(page, '''SM.app.launch('graphmaker'); for (let i = 0; i < 100 && !SM.app.reports.length; i++) await settle();
      window._rep = SM.app.reports[SM.app.reports.length - 1]; await settle(); await _gm.idle();
      const mid = (e) => { const r = e.getBoundingClientRect(); return [r.x + Math.min(30, r.width / 2), r.y + r.height / 2]; };
      const from = [...document.querySelectorAll('.sm-collist li[data-id] .sm-colname')].find(e => e.textContent === 'person');
      return [...mid(from), ...mid(_rep.body.querySelector('.sm-gm-z-y'))];''')

    # ---- as it was found: person dragged from the page's Columns panel to Y
    check('person is dragged to Y', await page.drag_to(*at), True)
    r = await ev(page, 'const p = await drawn(); return { y: _gm.state().zones.y.map(z => z.name), els: _gm.state().elements.map(e => e.type), ...names(p), notes: notes() };')
    check('... and the graph is drawn', (r['y'], r['els'], r['first']), (['person'], ['bar'], 'P0001'))
    check('... with names clear of each other, evenly spaced, each at its level', (20 <= r['n'] <= 60, r['clear'], r['home'], len(r['steps'])), (True, True, True, 1))
    check('... and a note that says so', r['notes'], ['person has 1500 levels; its axis names as many as there is room for, and the others as you zoom in.'])

    # ---- zoomed in, back, a taller graph
    r = await ev(page, '''const p = await set({ y: ['person'], x: ['log wage'] }), out = { all: names(p) };
      await Plotly.relayout(p.box, { 'yaxis.range': [129.5, 99.5] }); await settle(); out.near = names(p);
      await Plotly.relayout(p.box, { 'yaxis.range': [1499.5, -0.5] }); await settle(); out.back = names(p);
      await _gm.update(S => { S.size = { w: 700, h: 1100 }; }); out.tall = names(await drawn()); return out;''')
    check('zoomed in to thirty levels: every one of them named', (r['near']['n'], r['near']['first'], r['near']['last'], r['near']['steps'], r['near']['home']), (30, 'P0101', 'P0130', [1], True))
    check('... and back: the same names as at first', r['back'], r['all'])
    check('a taller graph names more of them, still clear', (r['tall']['n'] > 1.8 * r['all']['n'], r['tall']['clear'], r['tall']['home']), (True, True, True))

    # ---- the elements, on X
    r = await ev(page, '''const out = {};
      for (const [el, y] of [['points', 'log wage'], ['line', 'log wage'], ['bar', 'log wage'], ['area', 'log wage'], ['box', 'log wage'], ['bean', 'log wage'], ['heatmap', 'log wage'], ['heatmap', 'region']]) {
        const q = names(await set({ x: ['person'], y: [y] }, [el]), 'x'); out[`${el} ${y}`] = [q.n > 20 && q.n < 90, q.clear, q.steps.length]; }
      return out;''')
    check('person on X under every element that takes it', {k: v for k, v in r.items() if v != [True, True, 1]}, {})
    r = await ev(page, '''const q = names(await set({ x: ['person'], y: ['region'] }, ['mosaic']), 'x'); return [q.n > 20 && q.n < 90, q.clear, q.first];''')
    check('... and in a Mosaic, whose levels are as wide as their rows', r, [True, True, 'P0001'])

    # ---- cells thinner than a pixel are still there to see
    r = await ev(page, '''const out = {};
      for (const [el, x, y] of [['mosaic', 'person', 'region'], ['mosaic', 'region', 'person'], ['mosaic', 'region', 'sex'], ['heatmap', 'person', 'region'], ['heatmap', 'person', 'log wage']]) {
        const p = await set({ x: [x], y: [y] }, [el]); out[`${el} ${x} ${y}`] = [await painted(p), p.box._fullLayout.showlegend, p.box.data.length, p.box.querySelectorAll('.ytick').length]; }
      return out;''')
    check('Mosaic, 1500 columns: painted, with the legend of its four levels', (r['mosaic person region'][0] > 0.5, r['mosaic person region'][1:3]), (True, [True, 8]))
    check('... 1500 levels of Y: painted, one trace (and its part that is selected), no legend', (r['mosaic region person'][0] > 0.5, r['mosaic region person'][1:3]), (True, [False, 2]))
    check('... region by sex: nearly all of it, as ever', r['mosaic region sex'][0] > 0.9, True)
    check('... each with its percentages on the axis', [v[3] >= 5 for k, v in r.items() if k.startswith('mosaic')], [True] * 3)
    check('Heatmap, 1500 columns: its cells are painted', (r['heatmap person region'][0] > 0.1, r['heatmap person log wage'][0] > 0.02), (True, True))
    r = await ev(page, '''const p = await set({ x: ['region'], y: ['person'] }, ['mosaic']), t = _rep.table, V = t.col('person').values, d = p.box.data[0];
      const i = d.hovertext.findIndex(s => /P0700/.test(s)); p.box.emit('plotly_click', { points: [{ curveNumber: 0, pointNumber: i }], event: {} }); await settle();
      const sel = t.selectedRows().map(k => V[k]), part = p.box.data[1].y.filter(v => v > 0).length; t.select([]); return [i >= 0, sel, part];''')
    check('a click on one of its 1500 cells selects that person, and the cell shows it', r, [True, ['P0700'], 1])

    # ---- few levels: all their names, as ever
    r = await ev(page, '''const t = _rep.table, n = t.nrows; for (const [name, k] of [['g30', 30], ['g31', 31]]) t.addColumn(new SM.Column({ name, dataType: 'character', values: Array.from({ length: n }, (_, i) => 'L' + String(i % k).padStart(2, '0')) }));
      await settle(); await _gm.idle(); const size = { size: { w: 724, h: 260 } }; const out = [];
      for (const g of ['g30', 'g31']) { const p = await set({ y: [g], x: ['log wage'] }, ['points'], size); out.push([p.box.layout.yaxis.ticktext.length, notes().length]); }
      const p = await set({ y: ['region'], x: ['log wage'] }); out.push(p.box.layout.yaxis.ticktext); return out;''')
    check('30 levels in a low graph: all named, and no note', r[0], [30, 0])
    check('... 31: some of them, and the note', (r[1][0] < 31, r[1][1]), (True, 1))
    check('region: its four levels', r[2], ['north', 'south', 'east', 'west'])

    # ---- panels
    r = await ev(page, '''const out = {};
      for (const z of ['wrap', 'groupX', 'groupY']) { const p = await set({ x: ['education'], y: ['log wage'], [z]: ['person'] }, ['points']); out[z] = { ...panels(p), notes: notes(), first: V.has('P0001'), over: over(p), least: least(p) }; }
      return out;'''.replace('const out = {};', "const out = {}, V = new Set(_rep.table.levels(_rep.table.col('person')));", 1))
    for z, n in (('wrap', 150), ('groupX', 40), ('groupY', 40)):
        q = r[z]
        check(f'person in {z}: the first {n} panels, a person in each, and the note', (q['n'], q['rows'], q['notes']), (n, n, [f'person has 1500 levels; the panels show the first {n}.']))
        check('... none of its words over another', q['over'], [])
        check('... and no panel narrower or lower than 6 pixels', min(q['least']) >= 6, True)
    r = await ev(page, '''const out = []; for (const [x, y, gx, gy, el] of [['education', 'log wage', 'person', 'region', 'points'], ['region', 'sex', 'person', null, 'mosaic'], ['education', 'log wage', 'region', 'sex', 'points'], ['region', 'log wage', 'person', null, 'points']]) {
      const p = await set({ x: [x], y: [y], groupX: [gx], ...(gy ? { groupY: [gy] } : {}) }, [el]), f = p.box._fullLayout; out.push([panels(p).n, over(p), p.box.querySelectorAll('.cartesianlayer [class^="x"][class$="tick"] text').length > 0]); } return out;''')
    check('Group X by Group Y, a Mosaic and a categorical X in narrow panels: no word over another, and numbers under them', r, [[148, [], True], [40, [], True], [8, [], True], [40, [], True]])
    r = await ev(page, '''const out = []; for (const [a, b] of [['person', 'region'], ['region', 'person'], ['person', 'g30'], ['g30', 'g31'], ['region', 'sex']]) { const p = await set({ x: ['education'], y: ['log wage'], groupX: [a], groupY: [b] }, ['points']); out.push([panels(p).n, notes().length]); } return out;''')
    check('Group X by Group Y: the longer gives way first, and eight panels stay eight', r, [[148, 1], [148, 1], [144, 2], [144, 2], [8, 0]])       # (37 by 4, 4 by 37, 12 by 12)
    r = await ev(page, '''const out = []; for (const [w, z] of [['x', 'groupX'], ['y', 'groupY']]) {
      const p = await set({ x: w === 'x' ? ['education', 'year'] : ['log wage'], y: w === 'y' ? ['education', 'year'] : ['log wage'], [z]: ['person'] }, ['points']), t = [...p.box.querySelectorAll(`.infolayer [class^="g-${w}"][class$="title"] text`)].map(e => e.textContent);
      out.push([panels(p).n, over(p), [...new Set(t)].sort()]); } return out;''')
    check('two X columns, and two Y columns, side by side for each of 20 persons: both are named, no word over another', r, [[40, [], ['education', 'year']]] * 2)
    r = await ev(page, '''const p = await set({ x: ['education'], y: ['log wage'], groupX: ['experience'], groupY: ['distance (km)'] }, ['points'], { bins: { experience: { n: 40 }, 'distance (km)': { n: 20 } } });
      const G = p.box._fig.groups; const out = [panels(p).n, G.experience.labels.length, G['distance (km)'].labels.length]; _gm.update(S => { S.bins = {}; }); await _gm.idle(); return out;''')
    check('40 bins by 20: fewer panels, and the bins whole for Save Transform Column', r, [144, 40, 20])

    # ---- the Python under the graph
    page_names = await ev(page, '''const p = await set({ y: ['person'], x: ['log wage'] }, ['points']); return p.box.layout.yaxis.ticktext;''')
    got, err = await run_code(page, '[q.get_text() for q in plt.gcf().axes[0].get_yticklabels()]')
    check('the code of person on Y draws the same names', (err, got), (None, page_names))
    await ev(page, "await set({ x: ['person'], y: ['region'] }, ['mosaic']);")
    at, err = await run_code(page, '[round(float(v), 6) for v in plt.gcf().axes[0].get_xticks()]')
    check('... of a Mosaic: as many as have room, clear of each other', (err, 20 < len(at or []) < 90, all(b - a > 0.01 for a, b in zip(at or [], (at or [])[1:]))), (None, True, True))
    got, err = await run_code(page, '[float(min(b.get_width() for b in plt.gcf().axes[0].patches)) > 0, max(b.get_linewidth() for b in plt.gcf().axes[0].patches)]')
    check('... with 1500 columns that have a width, and no borders wider than they are', (err, got), (None, [True, 0]))
    for z, a in (('groupX', 'x'), ('groupY', 'y')):
        await ev(page, f"await set({{ x: ['education'], y: ['log wage'], {z}: ['person'] }}, ['points']);")
        got, err = await run_code(page, f'[len(plt.gcf().axes), bool((plt.gcf().canvas.draw(), min(min(q.get_window_extent().width, q.get_window_extent().height) for q in plt.gcf().axes))[1] >= 3), sorted({{len(q.get_{a}ticks()) for q in plt.gcf().axes}})]')
        check(f'... of 40 panels by {z}: laid out with room for each, and one number on an axis', (err, got), (None, [40, True, [1]]))
    await ev(page, "await set({ x: ['education'], y: ['log wage'], wrap: ['person'] }, ['points']);")
    got, err = await run_code(page, '[sum(bool(a.collections or a.lines) for a in plt.gcf().axes), plt.gcf().axes[0].get_title()]')
    check('... and 150 panels for Wrap, the first of them P0001', (err, got), (None, [150, 'P0001']))

    # ---- Bivariate Analysis: the mosaic of a Contingency report
    for y, x, legend, traces in (('region', 'person', True, 8), ('person', 'region', False, 2)):
        r = await ev(page, f'''const t = _rep.table, t0 = performance.now(), rep = window._ct = SM.app.openReport(SM.platforms.get('bivariate'), {{ roles: {{ y: [t.col('{y}').id], x: [t.col('{x}').id] }}, options: {{}} }}, t); await new Promise(r => rep.on('done', r));
          const p = rep.plots[0]; for (let i = 0; i < 500 && !p.drawn; i++) await new Promise(r => setTimeout(r, 20)); const ms = performance.now() - t0, V = t.col('person').values, out = {{ quick: ms < 8000, legend: p.box._fullLayout.showlegend, traces: p.box.data.length, painted: await painted(p), over: over(p), ends: [] }};
          for (const d of p.box.data.slice(0, 1)) out.wide = Math.min(...d.width) > 0;
          const n = {{}}; for (const d of p.box.data.filter((_, i) => !p.companions.some(c => c.at === i))) d.x.forEach((v, i) => {{ n[v] = (n[v] || 0) + d.y[i]; }}); out.full = Object.values(n).every(v => Math.abs(v - 1) < 1e-9); out.cols = Object.keys(n).length;
          const at = p.box.data[0].rows ? 0 : 0, k = p.rows[at].findIndex(q => q && q.length === 1); p._click({{ points: [{{ curveNumber: at, pointNumber: k }}], event: {{}} }}); await settle(); out.sel = t.selectedRows().length; out.same = t.selectedRows()[0] === p.rows[at][k][0]; t.select([]);
          return out;''')
        check(f'Contingency, {y} by {x}: drawn within 8 seconds, every column whole', (r['quick'], r['full'], r['cols'], r['wide']), (True, True, 1501 if x == 'person' else 5, True))
        check('... painted, no word over another, a legend of up to 60 levels', (r['painted'] > 0.5, r['over'], r['legend'], r['traces']), (True, [], legend, traces))
        check('... and a click on a cell selects its rows', (r['sel'], r['same']), (1, True))
        code = strip_show(await ev(page, 'return _ct.body.querySelector(".sm-code code").textContent;'))
        out = await page.ev(f'__gr.run({json.dumps(code + chr(10) + "import json as _json; _a = plt.gcf().axes[0]; print(" + chr(34) + "SMUI-FIGURES " + chr(34) + " + _json.dumps([len(_a.patches), _a.get_legend() is not None, bool(min(b.get_width() for b in _a.patches) > 0)])); plt.close()" + chr(10))}, _rep.table)', timeout=90)
        got, err = figures_from_outputs(out.get('outputs')) if isinstance(out, dict) else (None, out)
        check('... its code runs, with as many cells and the same legend', (err, got), (None, [(1500 + 1) * 4 if x == 'person' else 5 * 1500, legend, True]))
        await ev(page, 'SM.app.closeReport(_ct);')

    # ---- its Contingency Table: 10,000 cells at most
    for y, x, want in (('region', 'person', [1500, 4, []]), ('person', 'g30', [30, 333, ['person has 1500 levels; the table shows the first 333. Its totals are of all levels.']]),
                       ('person', 'id', [100, 100, ['id has 1500 levels and person has 1500 levels; the table shows the first 100 of each. Its totals are of all levels.']])):
        r = await ev(page, f'''const t = _rep.table; if (!t.col('id')) t.addColumn(new SM.Column({{ name: 'id', dataType: 'character', values: t.col('person').values.map(v => 'Q' + v) }})); let longest = 0, last = performance.now(); const beat = setInterval(() => {{ const now = performance.now(); longest = Math.max(longest, now - last); last = now; }}, 50);
          const t0 = performance.now(), rep = window._ct = SM.app.openReport(SM.platforms.get('bivariate'), {{ roles: {{ y: [t.col('{y}').id], x: [t.col('{x}').id] }}, options: {{}} }}, t); await new Promise(r => rep.on('done', r));
          for (let i = 0; i < 500 && !rep.plots[0].drawn; i++) await new Promise(r => setTimeout(r, 20)); await settle(); clearInterval(beat); const ms = performance.now() - t0;
          const tb = rep.body.querySelector('.sm-biv-ct'), body = [...tb.tBodies[0].rows], X = t.col('{x}').values, Y = t.col('{y}').values, head = [...tb.tHead.rows[0].cells].slice(1, -1).map(c => c.textContent), first = (c) => Number(c.innerText.split(/\\s+/)[0]);
          const right = body.slice(0, 5).every(q => head.slice(0, 5).every((h, j) => first(q.cells[1 + j]) === X.filter((v, k) => v === q.cells[0].textContent && Y[k] === h).length));
          const out = {{ quick: ms < 15000, longest: longest < 4000, rows: body.length - 1, cols: head.length, right, total: first(body[body.length - 1].cells[1 + head.length]), rowTotal: first(body[0].cells[1 + head.length]), wantRow: X.filter(v => v === body[0].cells[0].textContent).length,
            notes: [...rep.body.querySelectorAll('.sm-ob-note')].map(e => e.textContent).filter(s => /the table shows/.test(s)), above: !!rep.body.querySelector('.sm-biv-scroll').previousElementSibling?.matches('.sm-ob-note'), err: rep.body.querySelectorAll('.sm-error').length }}; SM.app.closeReport(rep); return out;''')
        check(f'Contingency Table, {y} by {x}: its rows and columns, and the note over it', ([r['rows'], r['cols'], r['notes']], r['above']), (want, bool(want[2])))
        check('... its counts, and its totals of all rows', (r['right'], r['total'], r['rowTotal'], r['err']), (True, 1500, r['wantRow'], 0))
        check('... within 15 seconds, the page never still for 4', (r['quick'], r['longest']), (True, True))

    # ---- Oneway: log wage by person, a level for each row
    r = await ev(page, '''const r = await oneway('person'), p = r.rep.plots[0], V = _rep.table.col('log wage').values, d = p.box.data[0];
      return { quick: r.ms < 8000, points: d.y.length, right: d.y.every((v, i) => v === V[p.rows[0][i]]), say: r.say, over: over(p), shown: p.box.layout.xaxis.ticktext, ...names(p, 'x') };''')
    check('Oneway, log wage by person: drawn within 8 seconds, a point for each person', (r['quick'], r['points'], r['right'], r['say']), (True, 1500, True, []))
    check('... names clear of each other, each at its own level', (30 < r['n'] < 90, r['first'], r['clear'], r['home'], r['over']), (True, 'P0001', True, True, []))
    code = strip_show(await ev(page, 'return _ow.body.querySelector(".sm-code code").textContent;'))
    out = await page.ev(f'__gr.run({json.dumps(code + chr(10) + "import json as _json; print(" + chr(34) + "SMUI-FIGURES " + chr(34) + " + _json.dumps([t.get_text() for t in plt.gcf().axes[0].get_xticklabels()])); plt.close()" + chr(10))}, _rep.table)', timeout=90)
    got, err = figures_from_outputs(out.get('outputs')) if isinstance(out, dict) else (None, out)
    check('... its code draws the same names', (err, got), (None, r['shown']))
    r = await ev(page, '''const r = await oneway('person', { anova: true, diamonds: true, quantiles: true, box: true, meansd: true, meanLines: true, errorBars: true, sdLines: true }), V = _rep.table.col('log wage').values;
      return { quick: r.ms < 15000, say: r.say, aov: r.aov, tables: r.levels.map(q => q.length), means: r.levels.every(q => q.every((c, i) => c[0] === _rep.table.col('person').values[i])), first: r.levels.map(q => q[0].slice(1).find(c => c !== '1')), want: SM.util.fmt(V[0]) };''')
    check('... with Means/Anova, Quantiles, and Means and Std Dev: within 15 seconds, 1500 levels in each of the three tables', (r['quick'], r['say'], r['tables'], r['means'], set(r['first'])), (True, [], [1500] * 3, True, {r['want']}))
    check('... and no error to test them by: no F Ratio', ([v[:2] for v in r['aov']], r['aov'][0][4:], r['aov'][1][2:]), ([['person', '1499'], ['Error', '0'], ['C. Total', '1499']], ['.', '.'], ['0', '.', '.', '.']))
    r = await ev(page, '''const t = _rep.table, V = t.col('log wage').values, k = 300; if (!t.col('g300')) t.addColumn(new SM.Column({ name: 'g300', dataType: 'character', values: V.map((_, i) => `g${String(i % k).padStart(3, '0')}`) }));
      const r = await oneway('g300', { anova: true, diamonds: true }), n = V.length, m = Array.from({ length: k }, (_, j) => V.filter((_, i) => i % k === j).reduce((a, b) => a + b, 0) / (n / k)), all = V.reduce((a, b) => a + b, 0) / n;
      const F = (m.reduce((a, v) => a + (n / k) * (v - all) ** 2, 0) / (k - 1)) / (V.reduce((a, v, i) => a + (v - m[i % k]) ** 2, 0) / (n - k));
      return { quick: r.ms < 8000, say: r.say, df: r.aov.map(v => v[1]), f: Number(r.aov[0][4]), want: F, diamonds: r.rep.plots[0].box.data.length - 1 };''')
    check('Oneway by 300 levels of five: the analysis of variance, and a diamond for each level', (r['quick'], r['say'], r['df'], r['diamonds']), (True, [], ['299', '1200', '1499'], 300))
    check.near('... its F Ratio as counted here', r['f'], r['want'], 1e-4)


async def main():
    page = await open_page(f'{BASE}/smui.html?example=schooling')
    try:
        await checks(page)
        check('no script errors', (page.errors[:3], [c for c in page.console if 'graph' in c.lower()][:3]), ([], []))
    except Frozen as x:
        check(f'the page answers within {LIMIT} s: {x}', False, True)
        await page.call('Runtime.terminateExecution', session=page.sid, timeout=10)
    await page.close()
    return check.done()


sys.exit(asyncio.run(main()))

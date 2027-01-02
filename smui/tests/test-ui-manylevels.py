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
  with a level for each row, whose fit has a column for each in statsmodels;
- its comparisons of every two levels: 44,850 pairs of 300 levels, 1,124,250 of
  1500. The table shows 5,000 and has them all to sort, to copy and to make a
  data table of; the numbers of every pair against what is counted here;
- rank comparisons of 300 levels of 300 rows each, which the page counts for
  Python (smui-differences.mjs), against all the differences of some pairs;
- the Python under a Oneway of 1500 levels, run in the page: within seconds,
  and with the numbers of the report.

A page that stands still fails its check after LIMIT seconds, and ends the run.

Start a server on the repository root and headless Chrome (the recipe is in
README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT, then

    python3 smui/tests/test-ui-manylevels.py
"""
import asyncio
import json
import sys
import time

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
// Oneway of log wage (or another column, of another table) by a column: the report, how long until it was drawn, what it warns of, its analysis of variance and its tables of levels.
window.oneway = async (x, options = {}, t = _rep.table, y = 'log wage') => {
  if (window._ow) SM.app.closeReport(_ow);
  const t0 = performance.now(), rep = window._ow = SM.app.openReport(SM.platforms.get('bivariate'), { roles: { y: [t.col(y).id], x: [t.col(x).id] }, options }, t); await new Promise(r => rep.on('done', r));
  for (let i = 0; i < 1000 && !rep.plots[0].drawn; i++) await new Promise(r => setTimeout(r, 20)); const ms = performance.now() - t0; await settle();
  const tables = [...rep.body.querySelectorAll('table.sm-rt')].map(q => [q.tHead, q.tBodies[0]].map(h => [...h.rows].map(r => [...r.cells].map(c => c.textContent))));
  return { rep, ms, say: [...rep.body.querySelectorAll('.sm-ob-warn, .sm-ob-error')].map(e => e.textContent), aov: (tables.find(([h]) => h[0].includes('F Ratio')) || [])[1], levels: tables.filter(([h]) => h[0][0] === 'Level').map(q => q[1]) };
};
// Of that Oneway: the table of the most rows, its first rows as they are read, a press on a heading, what its notes say of something.
window.pairsOf = (rep = _ow) => [...rep.body.querySelectorAll('table.sm-rt')].sort((a, b) => b._rt.rows.length - a._rt.rows.length)[0];
window.reads = (tb, n = 1) => [...tb.tBodies[0].rows].slice(0, n).map(r => [...r.cells].map(c => c.textContent));
window.press = (tb, heading) => { [...tb.tHead.rows[0].cells].find(c => c.textContent.startsWith(heading)).click(); return reads(tb)[0]; };
window.saying = (re) => [..._ow.body.querySelectorAll('.sm-ob-note')].map(e => e.textContent).filter(s => re.test(s));
// An item of a table's menu, through its submenus: what the page says of it then, or that there is no such item.
window.item = async (tb, ...path) => {
  document.querySelectorAll('.sm-toast').forEach(e => e.remove()); tb.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }));
  for (const label of path) { await settle(); const q = [...[...document.querySelectorAll('.sm-menu')].pop().querySelectorAll('button')].find(e => e.querySelector('.sm-label')?.textContent === label); if (!q) return `no ${label}`; q.click(); }
  await settle(); return [...document.querySelectorAll('.sm-toast')].map(e => e.textContent).pop() || null;
};
// The values of each level of a column, level after level, and the median of the differences of two lists and its limits at 95 %.
window.groups = (x, y = 'log wage', t = _rep.table) => { const X = t.col(x).values, Y = t.col(y).values, m = new Map(t.levels(t.col(x)).map(v => [v, []])); X.forEach((v, i) => m.get(v).push(Y[i])); return [...m.values()]; };
window.shiftOf = (a, b) => { const d = Float64Array.from(a.flatMap(u => b.map(v => u - v))).sort(), m = d.length, c = Math.floor(m / 2 - 1.959963984540054 * Math.sqrt(m * (a.length + b.length + 1) / 12)); return [(d[(m - 1) >> 1] + d[m >> 1]) / 2, c < 1 ? null : d[c - 1], c < 1 ? null : d[m - c]]; };
// Of the table of pairs: difference, standard error, limits and p of some pairs of the k levels, each as its first level less its second.
window.pairsAt = (want, k) => {
  const at = new Map(want.map(([i, j], n) => [i * k + j, n])), out = [];
  for (const q of [..._ow.body.querySelectorAll('table.sm-rt')].map(e => e._rt.rows).find(r => r.length && 'diff' in r[0])) { const a = at.get(q.i * k + q.j), b = at.get(q.j * k + q.i); if (a !== undefined) out[a] = [q.diff, q.se, q.lower, q.upper, q.p]; else if (b !== undefined) out[b] = [-q.diff, q.se, -q.upper, -q.lower, q.p]; }
  return out;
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


async def python(page, code, say, table='_rep.table'):
    """Python run in the page on a table of it: what the expression `say` gives after the code, or the error."""
    code = strip_show(code) + f'\nimport json as _json\nprint("SMUI-FIGURES " + _json.dumps({say}))\n' + ('plt.close("all")\n' if 'plt' in code else '')
    out = await page.ev(f'__gr.run({json.dumps(code)}, {table})', timeout=90)
    return figures_from_outputs(out.get('outputs')) if isinstance(out, dict) else (None, out)


async def run_code(page, say):
    """The Python under the graph, run in the page."""
    return await python(page, await ev(page, 'return _rep.body.querySelector(".sm-code code").textContent;'), say)


async def checks(page):
    check('engine ready', await wait_engine(page), 'ready')
    await page.ev(HELP)
    await page.ev(GRAPHS_JS)
    # (before anything else: smui/py/smui/webkit.py)
    got, err = await python(page, """import numpy as np; from scipy import stats, special; x = np.linspace(0, 9, 60001); u = x / 9.001
of = {'t': stats.t.sf(x, 7.5), 'quantiles of t': stats.t.ppf(u[1:], 12), 'F': stats.f.sf(x, 3, 40), 'quantiles of F': stats.f.ppf(u, 3, 40), 'beta': stats.beta.cdf(u, 2, 5), 'quantiles of beta': stats.beta.ppf(u, 2, 5), 'binomial': stats.binom.cdf(np.round(4 * x), 40, 0.3), 'incomplete beta': special.betainc(3.75, 0.5, 7.5 / (7.5 + x * x))}
far = np.abs(of['t'] - of['incomplete beta'] / 2).max()""", '[{k: int((~np.isfinite(v)).sum()) for k, v in of.items() if not np.isfinite(v).all()}, bool(far < 1e-12)]', 'SM.app.tables[0]')
    check('the first 60,000 values of t, F, beta and the binomial in a page: none is missing', (err, got), (None, [{}, True]))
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

    await compared(page)
    await large(page)
    await shown(page)


# A comparison, its option, and the rows of its longest table with 300 levels.
ONE = {'control': None}
COMPARISONS = [
    ("Student's t", {'compare': [{'method': 'student', **ONE}]}, 44850), ('Tukey HSD', {'compare': [{'method': 'tukey', **ONE}]}, 44850), ('Games-Howell', {'compare': [{'method': 'gameshowell', **ONE}]}, 44850),
    ('Hsu MCB', {'compare': [{'method': 'hsu', **ONE}]}, 300), ('Dunnett', {'compare': [{'method': 'dunnett', **ONE}]}, 299), ('Analysis of Means', {'anom': True}, 300),
    ('Wilcoxon Each Pair', {'npmc': [{'method': 'wilcoxon', **ONE}]}, 44850), ('Steel-Dwass', {'npmc': [{'method': 'steel_dwass', **ONE}]}, 44850), ('Steel With Control', {'npmc': [{'method': 'steel_control', **ONE}]}, 299),
    ('Dunn All Pairs', {'npmc': [{'method': 'dunn_all', **ONE}]}, 44850), ('Dunn With Control', {'npmc': [{'method': 'dunn_control', **ONE}]}, 299), ('Equivalence Test', {'equiv': {'delta': 0.5}}, 44850),
    ('Brunner-Munzel', {'bm': True}, 44850), ('its equivalence test', {'bmTost': {'low': 0.4, 'upp': 0.6}}, 44850),
]


async def compared(page):
    """The comparisons of every two levels of a Oneway."""
    apart = await ev(page, "const r = groups('g300').map(g => [Math.min(...g), Math.max(...g)]); let n = 0; for (let i = 0; i < 300; i++) for (let j = 0; j < i; j++) n += r[i][0] > r[j][1] || r[j][0] > r[i][1]; return n;")
    for name, options, rows in COMPARISONS:
        r = await ev(page, f'''const r = await oneway('g300', {json.dumps(options)}), tb = pairsOf(); return {{ quick: r.ms < 8000, say: r.say, rows: tb._rt.rows.length, shown: tb.tBodies[0].rows.length, notes: saying(/The table shows/).length, missing: tb._rt.rows.filter(q => q.p === null).length, none: saying(/^For \\d+ of the 44,850 pairs the rank variance is zero/).map(s => Number(s.split(' ')[1])) }};''')
        none = {'Brunner-Munzel': apart, 'its equivalence test': apart}.get(name, 0)          # (two levels that do not overlap have no such test)
        if name == 'its equivalence test': rows -= none
        check(f'{name}, 300 levels: drawn within 8 seconds, {rows:,} rows, a p-value in each' + (f' but {none}, and the note' if none else ''), (r['quick'], r['say'], r['rows'], r['missing'], r['none']), (True, [], rows, none if rows == 44850 else 0, [none] if none else []))
        check('... 5,000 of them on show, and a note that says so' if rows > 5000 else '... all of them on show', (r['shown'], r['notes']), (5001, 1) if rows > 5000 else (rows, 0))

    # ---- Student's t: the numbers of every pair, the order, the matrix and the letters
    r = await ev(page, '''await oneway('g300', { compare: [{ method: 'student', control: null }] }); const tb = pairsOf(), G = groups('g300'), rows = tb._rt.rows, mean = G.map(g => g.reduce((a, b) => a + b, 0) / g.length), names = _rep.table.levels(_rep.table.col('g300'));
      const s2 = G.reduce((a, g, i) => a + g.reduce((c, v) => c + (v - mean[i]) ** 2, 0), 0) / 1200, se = Math.sqrt(s2 * 2 / 5), near = (a, b) => Math.abs(a - b) < 1e-9, seen = new Set(rows.map(q => Math.min(q.i, q.j) * 300 + Math.max(q.i, q.j)));
      const M = [..._ow.body.querySelectorAll('table.sm-rt')].map(q => q._rt).find(q => q.columns.length === 101), order = mean.map((_, i) => i).sort((a, b) => mean[b] - mean[a]), low = rows.filter(q => q.p < 0.05).length;
      return { pairs: seen.size, diff: rows.every(q => q.diff >= 0 && near(q.diff, mean[q.i] - mean[q.j]) && near(q.se, se)), names: rows.every(q => q.a === names[q.i] && q.b === names[q.j]), falling: rows.every((q, i) => !i || rows[i - 1].diff >= q.diff),
        first: reads(tb)[0], want: [names[order[0]], names[order[299]], SM.util.fmt(mean[order[0]] - mean[order[299]])], limits: rows.every(q => near(q.upper - q.diff, q.diff - q.lower) && near(q.upper - q.diff, rows[0].upper - rows[0].diff)), low, signs: rows.every(q => (q.p < 0.05) === (q.lower > 0)),
        matrix: [M.rows.length, M.rows[0].lv === names[order[0]], M.rows[99].lv === names[order[99]], near(M.rows[0]['c' + order[99]], rows.find(q => q.i === order[0] && q.j === order[99]).lower)], said: saying(/first 100 of the 300|The table shows/) };''')
    check("Student's t: each pair once, its difference and standard error as counted here, its limits alike on both sides", (r['pairs'], r['diff'], r['limits'], r['names']), (44850, True, True, True))
    check('... the largest differences first, and p below 0.05 where the limits leave 0 out', (r['falling'], r['first'][:3], r['signs']), (True, r['want'], True))
    check('... the matrix of the 100 largest means, with the limits of their pairs', r['matrix'], [100, True, True, True])
    check('... and notes that say how many pairs there are and what is left out', r['said'], ['The matrix shows the first 100 of the 300 levels, in the order of their means.',
          f"44,850 pairs, {r['low']:,} of them with a p-value below 0.05. The table shows 5,000, at first those with the largest differences: a click on a heading sorts all the pairs by that column, and a right click makes them a data table."])

    # ---- Wilcoxon Each Pair: the ranks and the shifts of every pair; the table sorted, copied, made a data table
    r = await ev(page, '''await oneway('g300', { npmc: [{ method: 'wilcoxon', control: null }] }); const tb = pairsOf(), G = groups('g300'), rows = tb._rt.rows, near = (a, b) => Math.abs(a - b) < 1e-9, out = { bad: 0, rising: rows.every((q, i) => !i || rows[i - 1].p <= q.p) };
      for (const q of rows) { const a = G[q.i], b = G[q.j]; let w = 0; for (const u of a) for (const v of b) w += u > v ? 1 : u === v ? 0.5 : 0; const [mid, low, high] = shiftOf(a, b); if (!(near(q.diff, (w / 25 - 0.5) * 10) && near(q.hl, mid) && near(q.lower, low) && near(q.upper, high))) out.bad++; }
      const most = (key, sign) => rows.reduce((a, q) => (sign * q[key] > sign * a ? q[key] : a), -sign * 1e9), up = most('hl', -1), down = most('hl', 1);
      out.up = press(tb, 'Hodges-Lehmann')[6] === SM.util.fmt(up); out.down = press(tb, 'Hodges-Lehmann')[6] === SM.util.fmt(down); out.names = [press(tb, 'Level')[0], press(tb, 'Level')[0]]; out.shown = tb.tBodies[0].rows.length; out.still = rows.length;
      out.last = [...tb.tBodies[0].rows].pop().textContent; return out;''')
    check('Wilcoxon Each Pair: the rank differences, the shifts and their limits of all 44,850 pairs are those of every difference', (r['bad'], r['rising']), (0, True))
    check('... a heading sorts all of them, and back: the least shift and the greatest come to the top', (r['up'], r['down'], r['names']), (True, True, ['g000', 'g298']))
    check('... 5,000 shown as before, and how many more there are', (r['shown'], r['still'], r['last']), (5001, 44850, '… 39,850 more rows (right click: Make into Data Table)'))
    r = await ev(page, '''const tb = pairsOf(), rows = tb._rt.rows, out = {}; let clip = null; const was = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: async (items) => { clip = await (await items[0].getType('text/plain')).text(); }, writeText: async (s) => { clip = s; } } });
      const said = await item(tb, 'Copy Table'); for (let i = 0; i < 300 && !clip; i++) await new Promise(r => setTimeout(r, 20)); if (was) Object.defineProperty(navigator, 'clipboard', was); else delete navigator.clipboard;
      const lines = (clip || '').trimEnd().split('\\n'); out.copied = [lines.length, lines[1].split('\\t').slice(0, 2), lines[44850].split('\\t').slice(0, 2)]; out.want = [[rows[0].a, rows[0].b], [rows[44849].a, rows[44849].b]];
      const n = SM.app.tables.length; await item(tb, 'Make into Data Table'); for (let i = 0; i < 300 && SM.app.tables.length === n; i++) await new Promise(r => setTimeout(r, 20)); const t = SM.app.tables[SM.app.tables.length - 1];
      out.made = [t.nrows, t.columns.map(c => c.name), t.columns.map(c => c.dataType)]; out.same = rows.every((q, i) => t.columns[0].values[i] === q.a && t.columns[1].values[i] === q.b && t.columns[5].values[i] === q.p && t.columns[6].values[i] === q.hl); out.boot = await item(tb.querySelector('tbody td:nth-child(7)'), 'Bootstrap Hodges-Lehmann…');
      const [back] = await SM.io.readFile(new File([await SM.xlsx.report(_ow)], 'report.xlsx')); out.excel = back.nrows; return out;''')
    check('... copied: every pair, in the order of the table', r['copied'], [44851, *r['want']])
    check('... made a data table: every pair, with its numbers whole', (r['made'], r['same']), ([44850, ['Level', '- Level', 'Score Mean Difference', 'Std Err Dif', 'Z', 'p-Value', 'Hodges-Lehmann', 'Lower CL', 'Upper CL'], ['character'] * 2 + ['numeric'] * 7], True))
    check('... in the report as a workbook, and not for Bootstrap, which says why', (r['excel'], r['boot']), (44850, 'Bootstrap makes a column of every row of the table, 44,850 here: it takes tables of 5,000 rows at most'))

    # ---- a By column: the pairs of both groups in one data table
    r = await ev(page, '''const t = _rep.table, ids = (n) => [t.col(n).id]; SM.app.closeReport(_ow); const rep = window._ow = SM.app.openReport(SM.platforms.get('bivariate'), { roles: { y: ids('log wage'), x: ids('g300'), by: ids('sex') }, options: { npmc: [{ method: 'dunn_all', control: null }] } }, t); await new Promise(r => rep.on('done', r)); await settle();
      const X = t.col('g300').values, S = t.col('sex').values, of = {}; X.forEach((v, i) => { (of[S[i]] = of[S[i]] || new Set()).add(v); }); const k = Object.values(of).map(s => s.size * (s.size - 1) / 2), n = SM.app.tables.length;
      await item(pairsOf(), 'Make Combined Data Table (2 groups)'); for (let i = 0; i < 300 && SM.app.tables.length === n; i++) await new Promise(r => setTimeout(r, 20)); const c = SM.app.tables[SM.app.tables.length - 1], by = {}; c.columns[0].values.forEach(v => { by[v] = (by[v] || 0) + 1; });
      return { rows: c.nrows, want: k[0] + k[1], by: Object.values(by).sort(), each: k.sort(), names: c.columns.slice(0, 3).map(q => q.name), whole: c.columns.every(q => q.values.every(v => v != null)) };''')
    check('By sex: the pairs of both groups in one data table, each with its group and all its values', (r['rows'], r['by'], r['names'], r['whole']), (r['want'], r['each'], ['By', 'Level', '- Level'], True))

    # ---- the circles: one trace for each colour, each circle of its own level's size, and named
    r = await ev(page, '''_rep.table.addColumn(new SM.Column({ name: 'u31', dataType: 'character', values: Array.from({ length: 1500 }, (_, i) => 'L' + String(Math.min(30, Math.floor((Math.sqrt(1 + 8 * i / 3) - 1) / 2))).padStart(2, '0')) }));     // (3, 6, 9, ... rows)
      const r = await oneway('u31', { compare: [{ method: 'dunnett', control: null }] }), p = r.rep.plots[0], g = p.box, on = g.data.map((d, i) => [d, i]).filter(([d]) => d.xaxis === 'x2'), G = groups('u31'), mean = G.map(v => v.reduce((a, b) => a + b, 0) / v.length), F = g._fullLayout;
      const s2 = G.reduce((a, v, i) => a + v.reduce((c, u) => c + (u - mean[i]) ** 2, 0), 0) / (1500 - 31), q = [..._ow.body.querySelectorAll('table.sm-rt')].map(x => x._rt).find(x => x.columns.some(c => c.label === '|d|')).rows[0].q, out = { traces: on.length, n: 0, wrong: 0, round: 0, said: 0 };
      g.scrollIntoView({ block: 'center' });
      for (const [d, at] of on) { let from = 0; for (let e = 0; e <= d.y.length; e++) if (e === d.y.length || d.y[e] == null) { const y = d.y.slice(from, e), x = d.x.slice(from, e), i = at - on[0][1] + 12 * Math.round(from / 74), lo = Math.min(...y), hi = Math.max(...y), r0 = q * Math.sqrt(s2 / G[i].length);
          out.n++; if (Math.abs((lo + hi) / 2 - mean[i]) > 1e-9 || Math.abs((hi - lo) / 2 - r0) > 1e-9) out.wrong++;
          const w = (Math.max(...x) - Math.min(...x)) * F.xaxis2._length / (F.xaxis2.range[1] - F.xaxis2.range[0]), h = (hi - lo) * F.yaxis._length / (F.yaxis.range[1] - F.yaxis.range[0]); if (Math.abs(w / h - 1) < 0.05) out.round++;
          if (i % 7 === 0) { Plotly.Fx.hover(g, [{ curveNumber: at, pointNumber: from + 5 }], ['x2y']); await settle(); const s = [...g.querySelectorAll('.hoverlayer text')].map(e => e.textContent).join(' '); if (s.startsWith(`L${String(i).padStart(2, '0')}: mean ${SM.util.fmt(mean[i])}, radius ${SM.util.fmt(r0)}`)) out.said++; }
          from = e + 1; }
      } return out;''')
    check("Dunnett's circles for 31 levels of 3 to 105 rows: twelve traces, and a circle for each level at its mean, with its own radius", (r['traces'], r['n'], r['wrong']), (12, 31, 0))
    check('... round on the screen, and each says its level, its mean and its radius', (r['round'], r['said']), (31, 5))

    # ---- 1500 levels of one row: every pair there is
    r = await ev(page, '''let longest = 0, last = performance.now(); const beat = setInterval(() => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; }, 50);
      const r = await oneway('person', { npmc: [{ method: 'wilcoxon', control: null }] }), tb = pairsOf(), V = _rep.table.col('log wage').values, rows = tb._rt.rows; let bad = 0, most = -1e9; for (const q of rows) { const d = V[q.i] - V[q.j]; if (Math.abs(q.hl - d) > 1e-12 || q.diff !== Math.sign(d) || q.lower !== null) bad++; most = Math.max(most, q.hl); }
      press(tb, 'Hodges-Lehmann'); const up = press(tb, 'Hodges-Lehmann')[6] === SM.util.fmt(most); clearInterval(beat); return { quick: r.ms < 10000, still: longest < 4000, rows: rows.length, shown: tb.tBodies[0].rows.length, bad, up, copy: await item(tb, 'Copy Table') };''')
    check('Wilcoxon Each Pair of 1500 levels: drawn within 10 seconds, the page never still for 4', (r['quick'], r['still']), (True, True))
    check('... 1,124,250 pairs, each with its own shift, 5,000 on show, and sorted by a press', (r['rows'], r['bad'], r['shown'], r['up']), (1124250, 0, 5001, True))
    check('... too many to copy: said', r['copy'], 'This table has 1,124,250 rows, more than the 100,000 that are copied: make a data table of it instead')

    # ---- Compare Rates
    r = await ev(page, '''const t = _rep.table, ids = (n) => [t.col(n).id], t0 = performance.now(); SM.app.closeReport(_ow); const rep = window._ow = SM.app.openReport(SM.platforms.get('bivariate'), { roles: { y: ids('education'), x: ids('g300') }, options: { rates: { exposure: t.col('experience').id, compare: 'ratio', method: 'score', ci: 'score', control: null } } }, t); await new Promise(r => rep.on('done', r));
      const ms = performance.now() - t0, tb = pairsOf(), X = t.col('g300').values, C = t.col('education').values, E = t.col('experience').values, names = t.levels(t.col('g300')), c = new Map(names.map(v => [v, 0])), e = new Map(c); X.forEach((v, i) => { if (E[i] > 0) { c.set(v, c.get(v) + C[i]); e.set(v, e.get(v) + E[i]); } });
      const rows = tb._rt.rows, z = 1.959963984540054; let bad = 0; for (const q of rows) { const c1 = c.get(q.a), c2 = c.get(q.b), s = e.get(q.b) / e.get(q.a), n = c1 + c2; let d = Math.abs(q.estimate / (c1 / c2 * s) - 1); for (const v of [q.lower / s, q.upper / s]) d = Math.max(d, Math.abs((c1 - c2 * v) ** 2 / (z * z * n * v) - 1)); if (!(d < 1e-8)) bad++; }
      return { quick: ms < 8000, rows: rows.length, shown: tb.tBodies[0].rows.length, bad, rising: rows.every((q, i) => !i || rows[i - 1].p <= q.p), said: saying(/^44,850 pairs, .* at first those with the smallest p-values/).length };''')
    check('Compare Rates, 300 levels: within 8 seconds every pair, its ratio, and limits at which its score test gives 0.05', (r['quick'], r['rows'], r['bad']), (True, 44850, 0))
    check('... the smallest p-values first, 5,000 on show, and the note', (r['rising'], r['shown'], r['said']), (True, 5001, 1))

    # ---- two levels of 70,000 rows: counts that whole numbers of 32 bits, which the browser's Python has, do not hold
    r = await ev(page, '''let s = 7; const u = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648, n = 70000, part = (m) => Float64Array.from({ length: n }, () => Math.round(100 * (m + Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(6.283185307 * u()))) / 100).sort(), a = part(0), b = part(0.05);
      const t = SM.app.addUnique(new SM.Table({ name: 'two', columns: [new SM.Column({ name: 'v', dataType: 'numeric', values: [...a, ...b] }), new SM.Column({ name: 'h', dataType: 'character', values: Array.from({ length: 2 * n }, (_, i) => (i < n ? 'a' : 'b')) })] })), q = (await SM.engine.call('bivariate.oneway_nonpar_mc', { y: 'v', x: 'h', rows: null, method: 'wilcoxon', control: null }, t)).pairs[0];
      const count = (d, equal) => { let total = 0; for (const v of b) { let lo = 0, hi = n; while (lo < hi) { const mid = (lo + hi) >> 1, e = a[mid] - v; if (e < d || (equal && e === d)) lo = mid + 1; else hi = mid; } total += lo; } return total; };
      const m = n * n, c = Math.floor(m / 2 - 1.959963984540054 * Math.sqrt(m * (2 * n + 1) / 12)), wins = m - (count(0, false) + count(0, true)) / 2, at = (d, place) => count(d, false) <= place && place < count(d, true);
      return { places: [at(q.hl, m / 2 - 1), at(q.hl, m / 2), at(q.lower, c - 1), at(q.upper, m - c)], ranks: Math.abs(q.diff - (wins / m - 0.5) * 2 * n) < 1e-6, low: q.lower < q.hl && q.hl < q.upper };''')
    check('two levels of 70,000 rows: the shift and its limits stand at their places among 4.9 billion differences', r, {'places': [True] * 4, 'ranks': True, 'low': True})


async def large(page):
    """Rank comparisons of 300 levels of 300 rows: the median of 90,000 differences, and its limits, for each of 44,850 pairs."""
    await ev(page, '''let s = 12345; const u = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 1) / 2147483648; }, z = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(6.283185307179586 * u());
      const make = (name, k, n) => { const g = [], y = []; for (let i = 0; i < k; i++) for (let j = 0; j < n; j++) { g.push('g' + String(i).padStart(4, '0')); y.push(z() + 0.02 * (i % 50)); }
        const of = { y, rounded: y.map(v => Math.round(v * 100) / 100), answer: y.map(v => Math.max(1, Math.min(5, Math.round(3 + v)))) };
        return SM.app.addUnique(new SM.Table({ name, columns: [...Object.entries(of).map(([name, values]) => new SM.Column({ name, dataType: 'numeric', values })), new SM.Column({ name: 'g', dataType: 'character', values: g })] })); };
      window._large = make('large', 300, 300); window._wide = make('wide', 1500, 3);''')
    for name, method, y in (('Wilcoxon Each Pair', 'wilcoxon', 'y'), ('Steel-Dwass', 'steel_dwass', 'y'), ('Wilcoxon Each Pair, values rounded to 0.01', 'wilcoxon', 'rounded'), ('Wilcoxon Each Pair, five answers', 'wilcoxon', 'answer')):
        r = await ev(page, f'''const r = await oneway('g', {{ npmc: [{{ method: '{method}', control: null }}] }}, _large, '{y}'), rows = pairsOf()._rt.rows, G = groups('g', '{y}', _large); let n = 0, bad = 0;
          for (let i = 0; i < rows.length; i += 431) {{ const q = rows[i], [mid, low, high] = shiftOf(G[q.i], G[q.j]); n++; if (q.hl !== mid || ('{method}' === 'wilcoxon' ? q.lower !== low || q.upper !== high : !(q.lower <= low && q.upper >= high))) bad++; }}
          return {{ quick: r.ms < 8000, say: r.say, rows: rows.length, n, bad }};''')
        check(f'{name}, 300 levels of 300 rows: 44,850 pairs within 8 seconds', (r['quick'], r['say'], r['rows']), (True, [], 44850))
        check('... their shifts and limits, to the last bit, are those of all the differences (105 of the pairs)', (r['n'], r['bad']), (105, 0))
    got, err = await python(page, 'import smui.multcomp as _m', '[_m.differences_at is _m._all_differences]')
    check("... counted by the page's own function, and not by Python", (err, got), (None, [False]))


# The Python under a Oneway: its option, the code that is meant, what it has after it, and the same of the report.
EACH = 'lo, hi = dif - q*se, dif + q*se; every = range(0, len(dif), max(1, len(dif) // 100))\n'
PAIRS = '[[int(i[v]), int(j[v]), float(dif[v]), float(se[v]), float(lo[v]), float(hi[v]), float(p[v])] for v in every]'
SHOWN = [
    ('the analysis of variance', {'anova': True}, 'Analysis of Variance', '', '[int(dfx), int(dfe), float(ssx), float(sse), float(F)]', None),
    ('the graph with its diamonds', {'diamonds': True}, 'the means diamonds', '', '[[float(v) for v in q] for q in ci[::15]]', "_ow.plots[0].box.data.slice(1).filter((_, i) => i % 15 === 0).map(d => d.y.filter(v => v != null)).map(y => [Math.min(...y), Math.max(...y)])"),
    ("Student's t", 'student', 'every pair, no adjustment', EACH, PAIRS, 'pairs'), ('Tukey HSD', 'tukey', 'Tukey-Kramer: every pair', EACH, PAIRS, 'pairs'), ('Games-Howell', 'gameshowell', 'Games-Howell: every pair', EACH, PAIRS, 'pairs'),
    ('Dunnett', 'dunnett', '# |d|', EACH + 'i, j, p = np.arange(1, 1500), np.zeros(1500, int), tail(np.abs(dif) / se, dfe)\n', PAIRS, 'pairs'),
    ('Hsu MCB', 'hsu', 'the largest of the others', '', '[[float(v) for v in q] for q in zip(M[::15], lower[::15], upper[::15], tail(t, dfe)[::15])]', 'pairsOf()._rt.rows.slice().sort((a, b) => a.index - b.index).filter((_, i) => i % 15 === 0).map(q => [q.mean, q.lower, q.upper, q.p])'),
]


async def shown(page):
    """The Python under a Oneway with 1500 levels of three rows."""
    for name, what, line, more, say, want in SHOWN:
        options = what if isinstance(what, dict) else {'compare': [{'method': what, 'control': None}]}
        r = await ev(page, f"const r = await oneway('g', {json.dumps(options)}, _wide, 'y'); return {{ aov: r.aov, code: [..._ow.body.querySelectorAll('.sm-code code')].map(e => e.textContent).filter(s => s.includes({json.dumps(line)})) }};")
        if not check(f'the Python of {name}, 1500 levels: shown', len(r['code']), 1):
            continue
        t0 = time.monotonic()
        got, err = await python(page, r['code'][0] + '\n' + more, say, '_wide')
        check('... runs in the page within 12 seconds', (err, time.monotonic() - t0 < 12), (None, True))
        if err:
            continue
        if want is None:                    # the report's table has its numbers as they are read
            a, e = r['aov'][:2]
            got, want = [f'{v:.4g}' for v in got], [f'{float(v):.4g}' for v in (a[1], e[1], a[2], e[2], a[4])]
            check('... and has the numbers of the report', got, want)
            continue
        pairs = want == 'pairs'
        want = await ev(page, f'return pairsAt({json.dumps([q[:2] for q in got])}, 1500);' if pairs else f'return {want};')
        got = [q[2:] if pairs else q for q in got]
        far = max((1 if None in (a, b) else abs(a - b) for p, q in zip(got, want) for a, b in zip(p, q)), default=1) if len(got) == len(want) else None      # (None: a number is missing)
        check(f'... and has the numbers of the report ({len(got)} of them)', (len(got) >= 100, far is not None and far < 1e-7), (True, True))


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

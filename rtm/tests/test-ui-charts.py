#!/usr/bin/env python3
"""rtm.html, how its charts are drawn, in a real browser: one species one colour from tab to tab, in both themes; the unit
on an axis where the model names one, and none where it does not; formulas as print has them; numbers written one way.
test-look.js measures the colours and proves the rules they are given by; this proves that every chart goes by them.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-charts.py [part ...] [--together N]
"""
import json

from rtm_parts import A, check, ex, main, shot

# A chain of twelve, each made of the one before it, and the first of them measured.
CHAIN = ('## A chain of twelve\n\n<SETTINGS>\nMODE = batch\nTEND = 10\nTIME_UNIT = second\n\n<SPECIES>\nA 1\n'
         + ''.join(f'{c} 0\n' for c in 'BCDEFGHIJKL') + '\n<REACTIONS>\n'
         + ''.join(f'{a} => {b}, k = 1\n' for a, b in zip('ABCDEFGHIJK', 'BCDEFGHIJKL'))
         + '\n<DATA>\ntime A K cell = 0\n1 0.37 0\n5 0.01 0.02\n')

# Each curve of a chart: its name as the model has it, and its colour, its dash and whether it is of measured points.
CURVES = """((id) => (document.getElementById(id).data || []).filter((t) => t.showlegend !== false).map((t) => [t.name,
  (t.line && t.line.color) || (t.marker && t.marker.color), (t.line && t.line.dash) || 'solid', t.mode === 'markers']))"""
LIST = "RtmLook.COLOURS[document.documentElement.dataset.theme]"
# A chart's titles: its axes', its colour bar's.
TITLES = """((id) => { const { data, layout } = document.getElementById(id);
  const bar = data.map((t) => t.colorbar || (t.marker && t.marker.colorbar)).find((b) => b && b.title);
  return Object.fromEntries([...['xaxis', 'yaxis', 'yaxis2'].filter((a) => layout[a] && layout[a].title && layout[a].title.text).map((a) => [a[0] + a.slice(5), layout[a].title.text]),
    ...(bar ? [['bar', bar.title.text]] : [])]); })"""


async def tab(page, name):
    await A.press(page, f'.rtm-tabs button[data-tab="{name}"]')
    await A.frames(page, 2)


async def tick(page, *names):
    """Those names pressed in the list on Against time, one after another."""
    for name in names:
        await ex(page, "const l = document.querySelector(`#rtmSeries input[value=\"${CSS.escape(%s)}\"]`).closest('label'); l.scrollIntoView({ block: 'center' });" % json.dumps(name))
        await A.press(page, f'#rtmSeries label:has(input[value="{name}"])')
        await A.frames(page, 2)


async def choose(page, ident, value):
    await ex(page, f"const e = document.getElementById('{ident}'); e.value = {json.dumps(value)}; e.dispatchEvent(new Event('change', {{ bubbles: true }}));")
    await A.frames(page, 2)


async def curves(page, chart='rtmChartTime'):
    return await page.ev(f"{CURVES}('{chart}')")


async def colours(page, chart='rtmChartTime'):
    """Each curve's colour by its number in the theme's list, or as it is where it is none of them; the measured points left out."""
    ten = await page.ev(LIST)
    return {n: ten.index(c) if c in ten else c for n, c, _, points in await curves(page, chart) if not points}


async def fresh(page, text):
    await tab(page, 'model')
    await A.set_text(page, text)
    await A.compiled(page)
    await A.run(page)


async def part_colours(page):
    await fresh(page, CHAIN)
    await tab(page, 'time')
    first = await colours(page)
    check('the curves of a first run have the first colours of the theme, in their order', list(first.values()), list(range(len(first))))
    await A.press(page, '[data-on-click="rtm:clearSeries"]')
    await tick(page, *'ABCDEFGHIJKL')
    all_ = await curves(page)
    own = [c for c in all_ if not c[3]]
    ten = await page.ev(LIST)
    check('twelve curves: ten colours, and the first two of them again with another dash',
          [sorted(ten.index(c[1]) for c in own[:10]), [c[2] for c in own[:10]], [ten.index(c[1]) for c in own[10:]], [c[2] for c in own[10:]]],
          [list(range(10)), ['solid'] * 10, [0, 1], ['dot', 'dot']])
    by = {c[0]: c for c in own}
    points = {c[0]: c for c in all_ if c[3]}
    check('points measured have the colour of the curve they are of', [points['A, measured'][1], points['K, measured'][1]], [by['A'][1], by['K'][1]])
    marks = await page.ev("document.getElementById('rtmChartTime').data.filter((t) => t.mode === 'markers').map((t) => t.marker.symbol)")
    check('  and where two curves share a colour, another mark', len(set(marks)), 2)
    # --- a colour is a species', not its place in the list ------------------------------------------------------------------
    await A.press(page, '[data-on-click="rtm:clearSeries"]')
    await tick(page, 'A', 'B', 'C', 'D')
    four = await colours(page)
    await tick(page, 'A')
    three = await colours(page)
    check('one curve taken away, the others keep their colours', [three[n] for n in 'BCD'], [four[n] for n in 'BCD'])
    await tick(page, 'E')
    more = await colours(page)
    check('one that comes has a colour none of them has', [{n: more[n] for n in 'BCD'} == {n: four[n] for n in 'BCD'}, more['E'] not in [four[n] for n in 'BCD']], [True, True])
    await A.press(page, '#rtmKeep')
    await tab(page, 'model')
    await A.set_text(page, CHAIN.replace('A => B, k = 1', 'A => B, k = 0.5'))
    await A.compiled(page)
    await A.run(page)
    await tab(page, 'time')
    both = await curves(page)
    kept = {c[0].split(',')[0]: c for c in both if ', kept at' in c[0] and not c[3]}
    now = {c[0]: c for c in both if c[0] in 'BCDE' and not c[3]}
    check('a run kept beside has its curves in the same colours, dashed', [[kept[n][1] == now[n][1], kept[n][2], now[n][2]] for n in 'BCDE'], [[True, 'dash', 'solid']] * 4)
    was = await colours(page)
    await A.goto(page)
    await A.compiled(page)
    await A.run(page)
    await tab(page, 'time')
    again = await colours(page)
    check('the page loaded again, each has the colour it had', {n: again[n] for n in 'BCDE'}, {n: was[n] for n in 'BCDE'})
    await tab(page, 'model')
    await A.set_text(page, CHAIN)
    await A.compiled(page)


async def part_tabs(page):
    """One species on one tab after another."""
    await A.compiled(page)
    await A.run(page)
    await A.until(page, '!RtmUI.state.dgBusy')
    diagram = await colours(page, 'rtmChartDg')
    await tab(page, 'time')
    await page.ev("document.querySelector('[data-on-click=\"rtm:clearSeries\"]').click()")
    await tick(page, 'HCO3-', 'CO3-2', 'pH')
    time = await colours(page)
    check('ticked after it was drawn on Diagrams, a species has the colour it had there', {n: time[n] for n in ('HCO3-', 'CO3-2')}, {n: diagram[n] for n in ('HCO3-', 'CO3-2')})
    await tab(page, 'diagram')
    check('  and there it has it still', await colours(page, 'rtmChartDg'), diagram)
    await tab(page, 'composition')
    await choose(page, 'rtmCompView', 'where')
    await choose(page, 'rtmCompElement', 'C')
    bands = await colours(page, 'rtmChartComp')
    check('on Composition, where an element is, the same', {n: bands.get(n) for n in ('HCO3-', 'CO2')}, {n: diagram[n] for n in ('HCO3-', 'CO2')})
    check('  and nothing that is not ticked has the colour of what is', [n for n, c in bands.items() if n != 'pH' and c == time['pH']], [])
part_tabs.opens = dict(frag='#example=bjerrum')


async def part_dark(page):
    await fresh(page, CHAIN)
    await tab(page, 'time')
    await A.press(page, '[data-on-click="rtm:clearSeries"]')
    await tick(page, *'ABCDE')
    five = list((await colours(page)).values())
    check('the dark theme has its own ten, and each curve one of them', [await page.ev('document.documentElement.dataset.theme'), len(set(five)), set(five) <= set(range(10))], ['dark', 5, True])
    await shot(page, 'colours-dark')
part_dark.opens = dict(theme='dark')


async def titles(page, chart='rtmChartTime'):
    return await page.ev(f"{TITLES}('{chart}')")


async def said(page, ident):
    return await page.ev(f"document.getElementById('{ident}').textContent")


async def points_at(page, chart, across, up):
    """The mouse moved to a point of the chart, by its share of the width and the height from the top: what is said there."""
    box = await page.ev("(() => { const r = document.querySelector('#%s .nsewdrag').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()" % chart)
    for shift in (4, 0):
        await A.mouse(page, [box[0] + across * box[2] - shift, box[1] + up * box[3]], 'mouseMoved')
        await A.frames(page, 2)
    words = "[...document.querySelectorAll('#%s .hoverlayer text')].map((t) => t.textContent.replace(/\\u200b/g, '')).filter(Boolean)" % chart
    await A.until(page, f'{words}.length')
    return await page.ev(words)


async def part_units(page):
    """A column whose water is in mol/kgw, and a model that names no unit."""
    await A.compiled(page)
    await A.run(page)
    await tab(page, 'time')
    # The page has ticked what was measured, where it was measured: here two species in the first cell are looked at.
    await A.press(page, '[data-on-click="rtm:clearSeries"]')
    await tick(page, 'Ca+2', 'HCO3-')
    await choose(page, 'rtmCell', '0')
    check('Against time says what is on it, in the unit an ACTIVITY makes it', await titles(page), {'x': 'time (s)', 'y': 'concentration (mol/kgw)'})
    check('  and where: the cell and how far along it is', 'at cell 0 (0.005 m)' in await said(page, 'rtmTimeNote'))
    await tick(page, 'pH')
    await choose(page, 'rtmUnitTime', 'mg')
    check('the unit chosen on the axis, a pH on its own to the right', await titles(page), {'x': 'time (s)', 'y': 'concentration (mg/kgw)', 'y2': 'pH'})
    await A.press(page, '[data-on-click="rtm:clearSeries"]')
    await tick(page, 'Ca+2')
    check('one curve alone, which has no legend, is named by the axis', (await titles(page))['y'], 'Ca+2 concentration (mg/kgw)')
    await choose(page, 'rtmUnitTime', '')
    await tab(page, 'profile')
    check('Against distance the same', (await titles(page, 'rtmChartProfile'))['y'][-9:], '(mol/kgw)')
    await tab(page, 'gradient')
    await choose(page, 'rtmGradSpecies', 'Ca+2')
    check('Gradient on its colour bar', (await titles(page, 'rtmChartGradient'))['bar'].replace('log\u2081\u2080 ', ''), 'Ca+2 concentration (mol/kgw)')
    await tab(page, 'composition')
    await choose(page, 'rtmCompView', 'where')
    await choose(page, 'rtmCompElement', 'Ca')
    await choose(page, 'rtmCompAs', 'amount')
    check('Composition too', (await titles(page, 'rtmChartComp'))['y'], 'Ca dissolved (mol/kgw)')
    check('  with its cell', (await said(page, 'rtmCompNote')).split(',')[0], 'cell 19 (0.195 m)')
    # --- a model that names no unit: none is claimed -------------------------------------------------------------------------
    await fresh(page, CHAIN)
    await tab(page, 'time')
    check('a model that names no unit: the axis claims none', await titles(page), {'x': 'time (s)', 'y': 'concentration'})
    check('  a batch has one water: its cell has no distance', 'm)' in await said(page, 'rtmTimeNote'), False)
    await fresh(page, CHAIN.replace('TIME_UNIT = second', 'TIME_UNIT = second\nCONC_UNIT = mol/L'))
    await tab(page, 'time')
    check('named by CONC_UNIT, it is said', (await titles(page))['y'], 'concentration (mol/L)')
part_units.opens = dict(frag='#example=salinisation')


async def part_numbers(page):
    """Numbers under the pointer, on the axes and in the notes."""
    await A.compiled(page)
    await A.run(page)
    await tab(page, 'time')
    await A.press(page, '[data-on-click="rtm:clearSeries"]')
    await tick(page, 'pH', 'Ca+2')
    words = await points_at(page, 'rtmChartTime', 0.5, 0.5)
    ph = [w for w in words if w.startswith('pH')]
    calcium = [w for w in words if w.startswith('Ca+2')]
    ran = await page.ev("(() => { const g = document.getElementById('rtmChartTime'); const at = g._hoverdata[0]; return g.data.map((t) => t.y[t.x.findIndex((x) => x === at.x)]); })()")
    by = dict(zip([c[0] for c in await curves(page)], ran))
    check('the pointer says a pH with two decimals', ph, [f"pH : {by['pH']:.2f}"])
    check('  and an amount to four figures', [float(c.split(' : ')[1].replace('\u2212', '-')) for c in calcium], [float(f"{by['Ca+2']:.4g}")])
    # A run of picoseconds, and one of a million: powers of ten or the number itself, and no letter for a power.
    ticks = "[...document.querySelectorAll('#rtmChartTime .xtick text, #rtmChartTime .ytick text')].map((t) => t.textContent)"
    last = {}
    for end, how in (('1e-9', 'a nanosecond'), ('8e4', 'a day'), ('4e6', 'weeks')):
        await fresh(page, CHAIN.replace('TEND = 10', f'TEND = {end}').replace('k = 1\n', f'k = {1 / float(end)}\n'))
        await tab(page, 'time')
        for log in (True, False):
            await page.ev(f"(() => {{ const e = document.getElementById('rtmLogT'); if (e.checked !== {json.dumps(log)}) e.click(); }})()")
            await A.frames(page, 2)
            got = await page.ev(ticks)
            check(f'a run of {how}, its time {"by its logarithm" if log else "as it is"}: no axis has a letter for a power of ten',
                  [len(got) > 5, [t for t in got if any(c.isalpha() for c in t)]], [True, []])
        last[how] = [t.replace('\u200b', '') for t in got]
    check('thousands have a comma, millions a power of ten', [last['a day'][:3], last['weeks'][:3]], [['0', '10,000', '20,000'], ['0', '0.5\u00d7106', '1\u00d7106']])
    # --- counts of a map's points ------------------------------------------------------------------------------------------
    await A.goto(page, '#example=pourbaix')
    await A.compiled(page)
    await A.run(page)
    await A.until(page, "RtmUI.state.dgResult && !RtmUI.state.dgBusy && !RtmUI.state.dgBoundsAsked")
    note = await said(page, 'rtmDgNote')
    check('a map\'s note counts its points with a comma for the thousands', 'Fe+2 3,448' in note or note)
part_numbers.opens = dict(frag='#example=salinisation')


async def part_formulas(page):
    """As a visitor has the page: formulas as print has them on the charts, and as they are typed everywhere else."""
    chart = 'rtmChartDg'
    legend = f"[...document.querySelectorAll('#{chart} .legendtext')].map((t) => t.dataset.unformatted)"
    await A.compiled(page)
    await A.run(page)
    await A.until(page, f"RtmUI.state.dgResult && !RtmUI.state.dgBusy && {legend}.length")
    names = ['CO2', 'HCO3-', 'CO3-2', 'CaCO3', 'NaCO3-']
    minus = '\u2212'
    check('the legend has its numbers lowered and its charges raised', await page.ev(legend),
          ['CO<sub>2</sub>', f'HCO<sub>3</sub><sup>{minus}</sup>', f'CO<sub>3</sub><sup>2{minus}</sup>', 'CaCO<sub>3</sub>', f'NaCO<sub>3</sub><sup>{minus}</sup>'])
    check('  as marks the browser has drawn, not as letters', await page.ev(f"document.querySelector('#{chart} .legendtext').textContent.includes('<')"), False)
    check('  and the page has them by the names the model writes', await page.ev(f"RtmUI.Plotly.asked(document.getElementById('{chart}')).data.map((t) => t.name)"), names)
    check('the pointer says them so too', (await points_at(page, chart, 0.62, 0.97))[0].split(':')[0] in ('CO2', f'HCO3{minus}', f'CO32{minus}', 'CaCO3', f'NaCO3{minus}'))
    await shot(page, 'formulas')
    # --- a curve put out by its name in the legend, and the chart drawn again -----------------------------------------------
    hidden = f"document.getElementById('{chart}')._fullData.filter((t) => t.visible === 'legendonly').map((t) => t.name)"
    await A.press(page, f'#{chart} .legend .traces:nth-of-type(2) .legendtoggle')
    await A.until(page, f'{hidden}.length')
    out = await page.ev(hidden)
    await choose(page, 'rtmDgShow', 'logc')
    await choose(page, 'rtmDgShow', 'shares')
    check('a curve put out by its name in the legend is still out when the chart is drawn again', [out, await page.ev(hidden)], [[f'HCO<sub>3</sub><sup>{minus}</sup>']] * 2)
    # --- what is saved as a table has the names that can be typed ----------------------------------------------------------
    await page.ev("RtmUI.CHARTS.diagram.table() && 1")
    check('its table has the names as they are typed', [h.split(',')[0] for h in (await page.ev('RtmUI.CHARTS.diagram.table().head'))[1:]], names)
    await tab(page, 'time')
    await page.ev("document.querySelector('[data-on-click=\"rtm:clearSeries\"]').click()")
    await A.run(page)
    await tick(page, 'CO3-2')
    check('an axis named by one species has its formula', (await titles(page))['y'], f'CO<sub>3</sub><sup>2{minus}</sup> concentration (mol/kgw)')
    check('  and the list it is ticked in has it as it is typed', await page.ev("[...document.querySelectorAll('#rtmSeries label.on')].map((l) => l.textContent.trim())"), ['CO3-2'])
    # --- so has the table made of what is drawn --------------------------------------------------------------------------------
    await A.goto(page, '#example=salinisation')
    await A.compiled(page)
    await A.run(page)
    await tab(page, 'time')
    await A.press(page, '[data-on-click="rtm:clearSeries"]')
    await tick(page, 'Ca+2', 'HCO3-')
    await tab(page, 'profile')
    await choose(page, 'rtmProfileSpecies', '*ticked')
    check('and the table of a chart along the column', [h.split(' at ')[0] for h in await page.ev("RtmUI.CHARTS.profile.table().head")],
          ['distance from the left-hand face (m)', 'Ca+2 (mol/kgw)', 'HCO3- (mol/kgw)'])
part_formulas.opens = dict(frag='#example=bjerrum', formulas=True)

# What a chart is drawn in and what is shown of it: the ink of its words, each curve's colour by its number and its dash, and where its axes reach.
LOOKS = """((id) => { const g = document.getElementById(id); const theme = document.documentElement.dataset.theme;
  return { ink: g.layout.font.color === RtmLook.INKS[theme].text ? theme : g.layout.font.color,
    curves: g.data.map((t) => [RtmLook.COLOURS[theme].indexOf((t.line && t.line.color) || (t.marker && t.marker.color)), (t.line && t.line.dash) || 'solid']),
    reach: ['xaxis', 'yaxis'].map((a) => g._fullLayout[a].range.map((v) => Number(v.toPrecision(6)))) }; })"""


async def looks(page, chart='rtmChartTime'):
    return await page.ev(f"{LOOKS}('{chart}')")


async def part_theme(page):
    """The page's other theme while charts are on show: by the computer's own, and by the switch at the foot of the page."""
    async def computer(theme):
        await page.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': theme}]}, session=page.sid)
        await A.until(page, f"document.documentElement.dataset.theme === '{theme}'")
        await A.frames(page, 2)
    await A.compiled(page)
    await computer('light')
    await A.run(page)
    await tab(page, 'time')
    await A.press(page, '[data-on-click="rtm:clearSeries"]')
    await tick(page, 'Ca+2', 'HCO3-')
    await A.press(page, '[data-on-click="rtm:keepRun"]')
    await A.run(page)
    await A.until(page, "document.getElementById('rtmChartTime').data.length === 4")
    await tab(page, 'profile')
    await choose(page, 'rtmProfileSpecies', '*ticked')
    along = await looks(page, 'rtmChartProfile')
    await tab(page, 'time')
    await A.dragged(page, 'rtmChartTime', (0.3, 0.1), (0.8, 0.9))
    before = await looks(page)
    of = {k for k, _ in before['curves']}
    check('a chart in the light theme, a part of it zoomed in on, a run kept beside', [before['ink'], len(of), sorted(before['curves'])],
          ['light', 2, sorted([[k, d] for k in of for d in ('solid', 'dash')])])
    await ex(page, """window.__asked = []; const was = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (...a) { window.__asked.push(a[0] && a[0].type); return was.apply(this, a); };""")
    await computer('dark')
    check("the computer's theme changes: the chart in sight is in the other one, the same part of it, the same curves",
          await looks(page), {**before, 'ink': 'dark'})
    await shot(page, 'theme-dark')
    await tab(page, 'profile')
    check('  the chart of another tab too, as it is shown', await looks(page, 'rtmChartProfile'), {**along, 'ink': 'dark'})
    await A.press(page, 'footer .theme-toggle')
    await A.until(page, "document.documentElement.dataset.theme === 'light'")
    check("the page's own switch: the same", await looks(page, 'rtmChartProfile'), along)
    await tab(page, 'time')
    check('  the part zoomed in on is still there', await looks(page), before)
    check('  and nothing has been worked out again', await page.ev('window.__asked'), [])
    await tab(page, 'jacobian')
    sheet = "document.getElementById('rtmJacCanvas').toDataURL()"
    light = await page.ev(sheet)
    await A.press(page, 'footer .theme-toggle')
    await A.until(page, "document.documentElement.dataset.theme === 'dark'")
    check('the picture of the Jacobian, which is no chart, is drawn again as well', await page.ev(sheet) != light)
    # --- two charts on one tab, the second drawn when its own button is pressed ---------------------------------------------
    await A.goto(page, '#example=inversecolumn')
    await A.compiled(page)
    await A.run(page)
    bars = "(() => { const g = document.getElementById('rtmChartPqInv'); return g.data && g.data.length ? [g.layout.font.color === RtmLook.INKS[document.documentElement.dataset.theme].text, g.offsetHeight > 50] : null; })()"
    await A.until(page, f'!!{bars}')
    await A.press(page, 'footer .theme-toggle')
    await A.until(page, "document.documentElement.dataset.theme === 'light'")
    here = await page.ev(bars)
    await tab(page, 'model')
    await A.press(page, 'footer .theme-toggle')
    await A.until(page, "document.documentElement.dataset.theme === 'dark'")
    await tab(page, 'phreeqc')
    check('the inverse models\' bars follow it on their tab, and from another', [here, await page.ev(bars)], [[True, True]] * 2)
part_theme.opens = dict(frag='#example=salinisation')

# A column with another water let in, two of its substances measured half way along.
MEASURED = ('<SETTINGS>\nMODE = transport\nLENGTH = 0.1\nCELLS = 20\nTEND = 1e5\nADVECTION = 1\nVELOCITY = 1e-6\n\n<SPECIES>\nNa+ 5e-3 D=1e-9 left=0\n'
            'Br- 0 D=1e-9 left=1e-3\nK+ 0 D=1e-9 left=5e-3\n\n<DATA>\ntime cell=10 Br- sd(Br-) K+\n2e4 1e-4 1e-5 4e-4\n5e4 6e-4 1e-5 2e-3\n')
STIRRED = '<SETTINGS>\nMODE = batch\nTEND = 10\n\n<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = 0.3\n'
BEGUN = """[RtmUI.state.picked, RtmUI.state.cell, document.getElementById('rtmTimeNote').textContent.split(';')[0],
  document.getElementById('rtmChartTime').layout.xaxis.type, document.getElementById('rtmLogT').checked, document.getElementById('rtmChartTime').layout.xaxis.title.text]"""


async def part_begins(page):
    """What a model's first run is shown as, where nobody has chosen anything yet."""
    async def opened(text):
        await ex(page, f"RtmUI.takeText({json.dumps(text)}, {{ opened: {{ title: 'A probe', name: 'probe' }} }});")
        await A.compiled(page)
        await A.run(page)
        await tab(page, 'time')
        return await page.ev(BEGUN)

    check('a text that has measured something: that is ticked, no standard deviation with it, at the cell it was measured in',
          (await opened(MEASURED))[:3], [['Br-', 'K+'], 10, 'ticked for you at the first run: the 2 that <DATA> has measured'])
    check('  and its points are drawn with the curves', [c[0] for c in await curves(page) if c[3]], ['Br-, measured', 'K+, measured'])
    check('a clock that counts no time goes along a linear axis at the first run',
          (await opened(STIRRED.replace('TEND = 10', 'TEND = 10\nCLOCK = acid added (mmol)')))[3:], ['linear', False, 'acid added (mmol)'])
    await A.press(page, 'label:has(> #rtmLogT)')
    await A.run(page)
    check('  the box is the reader\'s from then on: ticked, it is still so after the next run', (await page.ev(BEGUN))[3:5], ['log', True])
    check('  and a model in time after it is drawn as before', (await opened(STIRRED))[3:], ['log', True, 'time (s)'])


main({'begins': part_begins, 'colours': part_colours, 'tabs': part_tabs, 'dark': part_dark, 'units': part_units, 'numbers': part_numbers, 'formulas': part_formulas, 'theme': part_theme})

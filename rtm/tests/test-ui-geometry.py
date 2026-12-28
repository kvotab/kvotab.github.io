#!/usr/bin/env python3
"""rtm.html, columns of layers, cylinders and spheres in a real browser: what the panel says a column is, the radius on
the charts' axes and thin lines where the material changes, the ends by their names and what an amount is counted to, a
run of one shape beside a run of another, one layer's number varied by itself, runs, sweeps, fits and draws that stay with
the column they were made in when the text has become another, a cell's side put at a layer's edge by the press of a button, what a grid too coarse does to a run, said under the text and over the charts with what would do, and
the room that minerals take, drawn and said where it is all that the pores have.
test-geometry.js, test-grid.js and test-account.js prove the numbers and test-column.js the rules; this proves that they
reach the page.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-geometry.py [part ...] [--together N]
"""
import json

from rtm_parts import A, check, ex, main, shot

LAYERED = """# A tracer and a cation through clay, sand and rock.
<SETTINGS>
MODE = transport
%s
LENGTH = 1.35
CELLS = %d
LEFT = dirichlet
RIGHT = dirichlet
TIME_UNIT = year
TEND = 200
POROSITY = por

<SPECIES>
Tracer 0 left=1 right=0 D=Dp
Cation 0 left=1 right=0 D=Dp R=Rc

<PARAMETERS>
por 0-0.35m     0.43
por 0.35m-0.85m 0.25
por 0.85m-1.35m 0.05
Dp  0-0.35m     0.004
Dp  0.35m-0.85m 0.02
Dp  0.85m-1.35m 0.001
Rc  0-0.35m     40
Rc  0.35m-0.85m 5
Rc  0.85m-1.35m 10
"""
PLANE = LAYERED % ('GEOMETRY = plane', 27)
ROUND = LAYERED % ('GEOMETRY = cylinder\nINNER_RADIUS = 0.5', 27)
SPHERE = """<SETTINGS>
MODE = transport
GEOMETRY = sphere
LENGTH = 0.001
CELLS = 20
POROSITY = 0.3
RIGHT = dirichlet
TIME_UNIT = hour
TEND = 2

<SPECIES>
A 0 right=1 D=1e-6
B 0 right=0 D=1e-6

<REACTIONS>
A => B, k = 2
"""
MEET = """# Calcium from one side and carbonate from the other: calcite where they meet.
<SETTINGS>
MODE = transport
LENGTH = 0.1
CELLS = 20
LEFT = dirichlet
RIGHT = dirichlet
TIME_UNIT = year
TEND = 100

<SPECIES>
Ca       0  left=0.1  right=0    D=0.01
CO3      0  left=0    right=0.1  D=0.01
Calcite  0  mineral  Vm=36.9

<REACTIONS>
Ca + CO3 => Calcite, k = 1000
"""
COARSE = """# Oxygen used up as it comes into mud, and a tracer that the water carries.
<SETTINGS>
MODE = transport
LENGTH = 0.1
CELLS = 20
LEFT = dirichlet
TIME_UNIT = hour
TEND = 20

<SPECIES>
O2 0 left=2.5e-4 D=4e-6
CO2 0 D=4e-6 left=0

<REACTIONS>
O2 => CO2, k = 5
"""
CARRIED = """<SETTINGS>
MODE = transport
LENGTH = 1
CELLS = 20
ADVECTION = 1
VELOCITY = 0.1
LEFT = robin
RIGHT = free
TIME_UNIT = day
TEND = 5

<SPECIES>
Tracer 0 left=1
"""
HALITE = """# Fresh water outwards through salt in two layers, and gypsum that forms where it comes in, from what it brings.
<SETTINGS>
MODE = transport
GEOMETRY = cylinder
INNER_RADIUS = 0.5
LENGTH = 1
CELLS = 20
POROSITY = por
VELOCITY = 1e-5
ADVECTION = 1
ADVECTION_SCHEME = limited
DIFFUSION = 1
LEFT = robin
RIGHT = free
TEND = 1.52e5
EQUILIBRATE = always

<SPECIES>
Na+      0.1     D=1e-9   left=0
Cl-      0.1     D=1e-9   left=0
Ca+2     1e-6    D=1e-9   left=0.02
SO4-2    1e-6    D=1e-9   left=0.02
Halite   0.4     mineral
Gypsum   0       mineral

<EQUILIBRIUM>
Halite <=> Na+ + Cl-, logK = -2
Gypsum <=> Ca+2 + SO4-2, logK = -4.6

<PARAMETERS>
por 0-0.4m 0.4
por 0.4m-1m 0.2
"""
FACTS = "[...document.querySelectorAll('#rtmFacts p')].map((p) => p.textContent)"
NOTE = "document.getElementById('%s').textContent"


def of_lines(note):
    """What a chart's note says of the thin lines, wherever in the note it stands."""
    return '; '.join(x for x in note.split('; ') if 'thin line' in x)

TEXT = "document.getElementById('rtmText').value"
# A chart's thin lines: which axis each is on, where, and how wide it is drawn.
LINES = """((id) => (document.getElementById(id).layout.shapes || []).map((s) => { const up = / domain$/.test(s.yref);
  return [up ? s.xref : s.yref, Number((up ? s.x0 : s.y0).toPrecision(6)), s.line.width]; }))"""
AXES = "((id) => { const l = document.getElementById(id).layout; return [l.xaxis.title.text, l.yaxis.title.text]; })"
# On a map a line is drawn twice, a dark one on a paler, wider one.
ACROSS = [['y', x, w] for x in (0.35, 0.85) for w in (3, 1)]


async def begin(page, text):
    """A text put in, compiled and run: what the panel says of it."""
    await A.set_text(page, text)
    await A.compiled(page)
    await A.run(page)
    return await page.ev(FACTS)


async def tab(page, name):
    await A.press(page, f'.rtm-tabs button[data-tab="{name}"]')
    await A.frames(page, 3)


async def pick(page, ident, value):
    await page.ev(A.chosen(ident, value))
    await A.frames(page, 3)


async def part_layers(page):
    facts = await begin(page, PLANE)
    check('the panel says the layers and what an amount is counted to', facts[1:3], [
        '3 layers: 0 to 0.35 m, porosity 0.43, Dp 0.004 and Rc 40; 0.35 to 0.85 m, porosity 0.25, Dp 0.02 and Rc 5; 0.85 to 1.35 m, porosity 0.05, Dp 0.001 and Rc 10.',
        'What is in it, and what crosses its ends, is counted per m² of the column.'])
    await tab(page, 'profile')
    said = 'the thin lines at 0.35 and 0.85 m are where the material changes'
    up = [['x', 0.35, 1], ['x', 0.85, 1]]
    check('Against distance has a thin line at each change of material, and its note says what they are',
          [await page.ev(f"{LINES}('rtmChartProfile')"), of_lines(await page.ev(NOTE % 'rtmProfileNote')), await page.ev(f"{AXES}('rtmChartProfile')[0]")],
          [up, said, 'distance from the left-hand face (m)'])
    await shot(page, 'geometry-layers')
    await pick(page, 'rtmProfileSpecies', '*ticked')
    check('  with those ticked too', [await page.ev(f"{LINES}('rtmChartProfile')"), said in await page.ev(NOTE % 'rtmProfileNote')], [up, True])
    await tab(page, 'gradient')
    check('Gradient has them across the map, dark on pale', [await page.ev(f"{LINES}('rtmChartGradient')"), of_lines(await page.ev(NOTE % 'rtmGradNote'))], [ACROSS, said])
    await pick(page, 'rtmGradView', 'contour')
    check('  and across its contours', await page.ev(f"{LINES}('rtmChartGradient')"), ACROSS)
    await pick(page, 'rtmGradView', 'surface')
    check('  and not on a surface', [await page.ev(f"{LINES}('rtmChartGradient')"), 'thin line' in await page.ev(NOTE % 'rtmGradNote')], [[], False])
    # The same column of one material: nothing to say, no line.
    facts = await begin(page, PLANE.replace('POROSITY = por', 'POROSITY = 0.3').replace('D=Dp', 'D=0.01').replace('R=Rc', 'R=5').split('<PARAMETERS>')[0])
    await tab(page, 'profile')
    await pick(page, 'rtmProfileSpecies', 'Tracer')
    check('a column of one material has neither lines nor words of them', [any('layers' in f or 'counted' in f for f in facts), await page.ev(f"{LINES}('rtmChartProfile')"),
                                                                      'thin line' in await page.ev(NOTE % 'rtmProfileNote')], [False, [], False])


async def part_round(page):
    facts = await begin(page, ROUND)
    check('a hollow cylinder is said to be one, by its radii, and so are its layers and its ends', [facts[0], facts[1][:66], facts[2], [f for f in facts if 'face' in f]], [
        'A hollow cylinder from 0.5 to 1.85 m in radius, in 27 cells, evenly spaced, run for 200 a.', '3 layers, by radius: 0.5 to 0.85 m, porosity 0.43, Dp 0.004 and Rc',
        'What is in it, and what crosses its ends, is counted per metre of the cylinder.',
        ['The inner face is dirichlet: held at what it is given.', 'The outer face is dirichlet: held at what it is given.']])
    await A.press(page, '#rtmRunAboutOpen')
    await A.need(page, "document.getElementById('rtmRunAbout').open && document.querySelectorAll('#rtmRunAboutBody tr').length > 5", 'the window about the run')
    said = await page.ev("document.getElementById('rtmRunAboutBody').innerText")
    check('About this run says it too', ['hollow cylinder from 0.5 to 1.85 m in radius, in 27 cells' in said, '3 layers, by radius: 0.5 to 0.85 m' in said], [True, True])
    await A.key(page, 'Escape')
    await tab(page, 'time')
    menu = await page.ev("[...document.getElementById('rtmCell').options].map((o) => o.textContent)")
    check('Against time offers its cells by their radii, and its two faces', [menu[0], menu[-2:]], ['0 (r = 0.525 m)', ['flux through the inner face', 'flux through the outer face']])
    await pick(page, 'rtmCell', 'right')
    check('  and what crosses a face is per metre of the cylinder, outwards', [await page.ev(f"{AXES}('rtmChartTime')[1]"), 'per metre of the cylinder, positive outwards' in await page.ev(NOTE % 'rtmTimeNote')],
          ['flux through the outer face (concentration · m²/a)', True])
    await tab(page, 'profile')
    check('Against distance is by the radius, with the lines where the material changes', [
        await page.ev(f"{AXES}('rtmChartProfile')[0]"), await page.ev("document.getElementById('rtmChartProfile').data[0].x.slice(0, 2).map((x) => Number(x.toPrecision(6)))"),
        await page.ev(f"{LINES}('rtmChartProfile')"), of_lines(await page.ev(NOTE % 'rtmProfileNote'))],
          ['radius (m)', [0.525, 0.575], [['x', 0.85, 1], ['x', 1.35, 1]], 'the thin lines at r = 0.85 and 1.35 m are where the material changes'])
    menu = await page.ev("document.querySelector('[data-on-click=\"rtm:export\"][data-pane=\"profile\"][data-as=\"csv\"]').closest('[popover]').id")
    await A.press(page, f'[popovertarget="{menu}"]')
    await A.press(page, '[data-on-click="rtm:export"][data-pane="profile"][data-as="csv"]')
    await A.need(page, 'window.__saved.length > 0', 'a file')
    check('  and so is its CSV', (await page.ev('window.__saved[0].text')).split('\n')[0].split(',')[0].strip('"'), 'radius (m)')
    await tab(page, 'gradient')
    check('Gradient goes up by the radius', [await page.ev(f"{AXES}('rtmChartGradient')[1]"), await page.ev(f"{LINES}('rtmChartGradient')")],
          ['radius (m)', [['y', x, w] for x in (0.85, 1.35) for w in (3, 1)]])
    await shot(page, 'geometry-round')
    await tab(page, 'composition')
    await pick(page, 'rtmCompView', 'budget')
    await pick(page, 'rtmCompBudgetOf', 'species:Tracer')
    await A.until(page, "/per metre/.test((document.getElementById('rtmChartComp').layout.yaxis.title || {}).text || '')")
    check('a budget is per metre of the cylinder', await page.ev(f"{AXES}('rtmChartComp')[1]"), 'amount, concentration × m³ per metre of the cylinder')


async def part_fronts(page):
    """The water that has come in clears the salt from S/(S + M) = 0.1/(0.1 + 0.4) as much water, whatever the porosity and however the cylinder widens."""
    await begin(page, HALITE)
    await tab(page, 'composition')
    await pick(page, 'rtmCompView', 'fronts')
    await A.need(page, "!document.getElementById('rtmCompLines').hidden", 'the table of the fronts')
    rows = await page.ev("""Object.fromEntries([...document.querySelectorAll('#rtmCompLines table:first-child tbody tr')].map((tr) => {
      const [name, ...v] = [...tr.children]; return [name.textContent, v.map((td) => [td.textContent, Number(td.dataset.v)])]; }))""")
    end, speed, share = [v for _, v in rows['Halite, cleared to']]
    # By the end 1.52 m x 2 pi 0.5 m of water: a fifth of it is what the first layer holds, and the second out to a radius of 1.1 m.
    check('a front in a cylinder of two layers has a fifth of the water behind it that has come in, as in a plane of one, and is where that puts it', [
        abs(share / 0.2 - 1) < 0.03, abs(end - 0.6) < 0.05, await page.ev(f"{AXES}('rtmChartComp')[1]"), await page.ev(f"{LINES}('rtmChartComp')")],
          [True, True, 'distance from the inlet (m)', [['y', 0.4, 1]]])
    check('  one that stands has no speed at all, and none of the water\'s', [t for t, _ in rows['Gypsum, formed from']], ['0.025', '0', '0'])
    await shot(page, 'geometry-fronts')


async def part_solid(page):
    facts = await begin(page, SPHERE)
    check('a solid sphere goes in to its middle, where there is no end', [facts[0], facts[1], [f for f in facts if 'middle' in f or 'face' in f]], [
        'A sphere of 1 mm in radius, in 20 cells, evenly spaced, run for 2.00 h.', 'What is in it, and what crosses its ends, is counted for the whole sphere.',
        ['It goes in to its middle, where nothing crosses.', 'The outer face is dirichlet: held at what it is given.']])
    await tab(page, 'time')
    check('  and one face for a flux', (await page.ev("[...document.getElementById('rtmCell').options].map((o) => o.textContent)"))[-2:], ['19 (r = 0.975 mm)', 'flux through the outer face'])


async def part_beside(page):
    await begin(page, PLANE)
    await A.press(page, '#rtmKeep')
    await A.until(page, "!!document.querySelector('#rtmBeside option:nth-child(2)') || !!RtmUI.state.beside")
    await begin(page, ROUND.replace('0.35m', '0.45m'))
    await tab(page, 'profile')
    note = await page.ev(NOTE % 'rtmProfileNote')
    first = "document.getElementById('rtmChartProfile').data.map((t) => [t.line.dash === 'dash', Number(t.x[0].toPrecision(6))])"
    check('a plane kept beside a cylinder is drawn from the face it begins at, and the note says so; the lines are this run\'s', [
        sorted({tuple(x) for x in await page.ev(first)}), 'each column drawn from the face it begins at' in note, of_lines(note), await page.ev(f"{LINES}('rtmChartProfile')")],
          [[(False, 0.525), (True, 0.525)], True, 'the thin lines at r = 0.95 and 1.35 m are where the material changes in this run', [['x', 0.95, 1], ['x', 1.35, 1]]])
    await tab(page, 'gradient')
    check('on Gradient each map has its own, and the note says where the lower one\'s are', [
        await page.ev(f"{LINES}('rtmChartGradient')"), (await page.ev(NOTE % 'rtmGradNote')).split('; ')[-2:]],
          [[[axis, x, w] for axis, places in (('y', (0.95, 1.35)), ('y2', (0.85, 1.35))) for x in places for w in (3, 1)],
           ['the thin lines at r = 0.95 and 1.35 m are where the material changes', 'on the map below, the thin lines at r = 0.85 and 1.35 m are where the material changes']])
    await shot(page, 'geometry-beside')


async def part_measured(page):
    text = ROUND + '\n<DATA>\nradius Tracer at = 50\n0.6 0.9\n1.2 0.5\n\ndistance Tracer at = 200\n0.1 0.95\n'
    await begin(page, text)
    await tab(page, 'profile')
    points = "document.getElementById('rtmChartProfile').data.filter((t) => t.mode === 'markers').map((t) => [t.name, t.x.map((x) => Number(x.toPrecision(6)))])"
    check('what was measured by radius is where it was measured, and what was measured by distance is counted from the inner face',
          await page.ev(points), [['measured, 50.0 a', [0.6, 1.2]], ['measured, 200 a', [0.6]]])


async def part_since(page):
    """What was made in one column is still drawn by that column when the text is of another, or does not compile."""
    fitted = ROUND + '\n<DATA>\nradius Cation at = 50\n0.6 0.55\n0.8 0.12\n1.0 0.03\n1.3 0.01\n\ntime Cation cell = 6\n50 0.1\n150 0.4\n'
    await begin(page, fitted)
    await pick(page, 'rtmProfileSpecies', 'Cation')
    charts = {'profile': 'rtmChartProfile', 'fit': 'rtmChartFit', 'sweep': 'rtmChartSw', 'uncertainty': 'rtmChartUn'}
    notes = {'profile': 'rtmProfileNote', 'fit': 'rtmFitNote', 'sweep': 'rtmSwNote', 'uncertainty': 'rtmUnNote'}
    await tab(page, 'fit')
    await page.ev("(() => { const s = document.querySelector('#rtmFitParams select[data-row=\"0\"]'); s.value = 'parameter:Rc 0-0.35m'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await A.press(page, '#rtmFitGo')
    await A.need(page, '!!RtmUI.state.fitResult', 'the fit')
    check('a fit to what was measured by radius and in time offers the two', await page.ev("[...document.getElementById('rtmFitAgainst').options].map((o) => o.textContent)"), ['time', 'the radius'])
    await pick(page, 'rtmFitAgainst', 'distance')
    await tab(page, 'sweep')
    await pick(page, 'rtmSwWhat', 'parameter:Dp 0.35m-0.85m')
    await A.fill(page, '#rtmSwValues', '0.01, 0.04')
    await A.press(page, '#rtmSwGo')
    await A.need(page, '!!RtmUI.state.swResult', 'the runs of the sweep')
    await pick(page, 'rtmSwShow', 'profile')
    await tab(page, 'uncertainty')
    await A.fill(page, '#rtmUnN', '8')
    await A.press(page, '#rtmUnGo')
    await A.need(page, '!!RtmUI.state.unResult', 'the draws')
    await pick(page, 'rtmUnShow', 'profile')

    async def seen():
        out = {}
        for name, plot in charts.items():
            await tab(page, name)
            out[name] = [await page.ev(f"{AXES}('{plot}')[0]"), [x for _, x, _ in await page.ev(f"{LINES}('{plot}')")], 'r = 0.85 and 1.35 m' in await page.ev(NOTE % notes[name]),
                         await page.ev(f"[...new Set(document.getElementById('{plot}').data.map((t) => Number(t.x[0].toPrecision(6))))].sort()")]
        return out

    first = await seen()
    check('a run, a fit, a sweep and draws in a cylinder are all by its radius', first,
          {name: ['radius (m)', [0.85, 1.35], True, [0.525, 0.6] if name in ('profile', 'fit') else [0.525]] for name in charts})
    for what, text in (('is of a plane', fitted.replace('GEOMETRY = cylinder\nINNER_RADIUS = 0.5', 'GEOMETRY = plane').replace('radius Cation', 'distance Cation').replace('0.35m', '0.45m')),
                       ('does not compile', fitted.replace('Tracer 0 left=1', 'Tracer 0 left=one'))):
        await A.set_text(page, text)
        await A.compiled(page) if what == 'is of a plane' else await A.until(page, "document.getElementById('rtmStatus').textContent.startsWith('The model does not compile')")
        now = await seen()
        # What <DATA> measured is the text's own, put on the run's axis by how far it is along the column; there is none in a text that does not compile.
        measured = [0.525, 1.1] if what == 'is of a plane' else [0.525]
        check(f'  and still are when the text {what}', now, {**first, 'profile': [*first['profile'][:3], measured]})
    # A species under another name: the runs have none of that name, and say so until one is chosen that they have.
    await A.set_text(page, fitted.replace('Tracer', 'Bromide'))
    await A.compiled(page)
    for name, select in (('sweep', 'rtmSwKey'), ('uncertainty', 'rtmUnKey')):
        await tab(page, name)
        lacking = [await page.ev(NOTE % notes[name]), await page.ev(f"document.getElementById('{charts[name]}').hidden")]
        await pick(page, select, 'Cation')
        check(f'  of a species that the text has under another name there is nothing to draw on {name}, and the note says why; of the others there is', [
            lacking, await page.ev(f"{AXES}('{charts[name]}')"), await page.ev(f"document.getElementById('{charts[name]}').hidden")],
              [['Bromide is not among what these runs kept: they are of the text before it was changed.', True], ['radius (m)', 'Cation concentration'], False])


async def part_edge(page):
    await A.set_text(page, LAYERED % ('GEOMETRY = plane', 20))
    await A.compiled(page)
    await tab(page, 'model')
    rows = "[...document.querySelectorAll('#rtmModelNote li')].map((l) => [l.className, l.querySelector('span').textContent, [...l.querySelectorAll('.rtm-fix')].map((b) => b.textContent)])"
    check('a layer\'s edge inside a cell is told of on its line, with where the run has it and the cells that have a side there', await page.ev(rows), [
        ['warn', 'Line 18: 0.35 and 0.85 m are inside cells 5 and 12. A cell belongs to one layer or the other, so these edges are at 0.3375 and 0.8775 m in the run.', ['CELLS = 27']]])
    await shot(page, 'geometry-edge')
    # With the keyboard alone: to the button, and on it.
    await page.ev("document.querySelector('#rtmModelNote .rtm-fix').focus()")
    await A.key(page, 'Enter')
    await A.compiled(page)
    check('  a press of its button puts them there, and there is nothing left to say', [[l for l in (await page.ev(TEXT)).split('\n') if 'CELLS' in l], await page.ev("document.getElementById('rtmProblems').hidden"),
                                                                                    (await page.ev(FACTS))[1][:22]], [['CELLS = 27'], True, '3 layers: 0 to 0.35 m,'])


async def part_coarse(page):
    rows = "[...document.querySelectorAll('#rtmModelNote li')].map((l) => [l.querySelector('span').textContent.slice(0, 60), [...l.querySelectorAll('.rtm-fix')].map((b) => b.textContent)])"
    notice = "document.getElementById('rtmNotices').innerText.trim()"
    await begin(page, CARRIED)
    await tab(page, 'profile')
    check('a front that the grid alone spreads is told of over the chart it is drawn on', await page.ev(notice),
          'The grid spreads a front in this run, over about 45 % of the column by the time it has crossed it. What would do Close')
    await A.press(page, '#rtmNotices button[data-on-click="rtm:toGrid"]')
    await A.frames(page, 4)
    check('  What would do goes to the list under the text, the keyboard on the first way there is',
          [await page.ev("document.querySelector('.rtm-tabs button[aria-selected=\"true\"]').dataset.tab"), await page.ev('document.activeElement.textContent'), await page.ev(rows)],
          ['model', 'ADVECTION_SCHEME = limited', [['Line 4: Nothing in this model spreads a front, and the grid ', ['ADVECTION_SCHEME = limited', 'CELLS = 400']]]])
    await A.key(page, 'Enter')
    await A.compiled(page)
    check('  which is put in by Enter, and nothing is left to say', [[l for l in (await page.ev(TEXT)).split('\n') if 'SCHEME' in l], await page.ev("document.getElementById('rtmProblems').hidden")],
          [['ADVECTION_SCHEME = limited'], True])
    await tab(page, 'profile')
    check('  the run on show is still the one before, and says so', [words in await page.ev(notice) for words in ('of the text before it was changed', 'The grid spreads a front', 'What would do')], [True, True, False])
    await A.run(page)
    check('  run again, there is nothing over the chart', await page.ev(notice), '')

    await begin(page, COARSE)
    await tab(page, 'profile')
    said = await page.ev(notice)
    check('what comes in at an end where the cells are too wide', said, 'The grid is too coarse for O2 at the left end: what comes in is about 34 % of what it should be. What would do Close')
    await shot(page, 'geometry-coarse')
    await A.press(page, '#rtmNotices button[data-on-click="rtm:putAway"]')
    await A.frames(page, 4)
    seen = [await page.ev(notice)]
    await tab(page, 'gradient')
    seen.append(await page.ev(notice))
    await A.run(page)
    seen.append(await page.ev(notice))
    check('  Close puts it away, and it stays away: on another tab, and after another run', seen, ['', '', ''])
    await tab(page, 'model')
    check('  the list under the text has it all the same, with more cells and with cells that grow', (await page.ev(rows))[0],
          ['Line 11: O2 reaches about 0.89 mm in from the left end befor', ['CELLS = 180', 'GRID = log, GRID_RATIO = 41']])
    await A.press(page, '#rtmModelNote li:first-child .rtm-fix:last-of-type')
    await A.compiled(page)
    check('  the grid that grows from the end is written, both its lines, and the panel says it', [
        [l for l in (await page.ev(TEXT)).split('\n') if 'GRID' in l], 'on a log grid, the last cell 41× the first' in (await page.ev(FACTS))[0], any('reaches' in x[0] for x in await page.ev(rows))],
          [['GRID = log', 'GRID_RATIO = 41'], True, False])


async def part_room(page):
    notice = "document.getElementById('rtmNotices').innerText.trim()"
    await begin(page, MEET)
    check('pores that a mineral fills are said to be over the text that was run, and the status line sends one there', [
        [w in await page.ev(notice) for w in ('The pores in cell 10, 0.0525 m along, are full from ', 'what has formed there of Calcite takes up to ', 'goes on as if there were room.')],
        'see what is said over the charts' in await page.ev("document.getElementById('rtmStatus').textContent")], [[True, True, True], True])
    await tab(page, 'time')
    await A.press(page, '#rtmNotices button[data-on-click="rtm:drawRoom"]')
    await A.until(page, "/volume/.test((document.getElementById('rtmChartProfile').layout.yaxis.title || {}).text || '')")
    drawn = await page.ev("""(() => { const r = RtmUI.state.result; const g = document.getElementById('rtmChartProfile'); const last = g.data[g.data.length - 1]; const ns = r.model.species.length;
      return [g.layout.yaxis.title.text, last.y.length, last.y.every((v, c) => Math.abs(v - 0.0369 * r.states[(r.n - 1) * r.width + c * ns + 2]) < 1e-9), Math.max(...last.y) > 1]; })()""")
    check('  Draw their volume shows it along the column, the keyboard on what is drawn, and is not offered there', [
        await page.ev("document.querySelector('.rtm-tabs button[aria-selected=\"true\"]').dataset.tab"), drawn, await page.ev('document.activeElement.id'), 'Draw their volume' in await page.ev(notice)],
          ['profile', ['volume of the minerals (L per L of water)', 20, True, True], 'rtmProfileSpecies', False])
    await shot(page, 'geometry-room')
    await A.press(page, '#rtmNotices button[data-on-click="rtm:aboutRun"]')
    row = "[...document.querySelectorAll('#rtmRunAboutBody tr')].map((t) => t.innerText).find((x) => /Room/.test(x)) || ''"
    await A.need(page, f'!!({row})', 'the record of the run')
    said = await page.ev(row)
    check('  the record of the run has the most of it, where and when', [w in said for w in ('Room the minerals take', ' more to each litre of water than at the start, in cell ', ', at 100 a')], [True, True, True])
    await page.ev("document.getElementById('rtmRunAbout').close()")
    await A.press(page, '#rtmNotices button[data-on-click="rtm:putAway"]')
    await A.frames(page, 4)
    seen = [await page.ev(notice)]
    await tab(page, 'time')
    seen.append(await page.ev(notice))
    check('  Close puts it away, on the other tabs too', seen, ['', ''])
    groups = "[...document.querySelectorAll('#rtmSeries .rtm-series-head')].map((h) => h.textContent.replace(/ \\d+$/, ''))"
    check('  the list to tick from has it in a group of its own', 'The minerals' in await page.ev(groups), True)
    await begin(page, MEET.replace('  Vm=36.9', ''))
    check('with no volume given there is nothing of it anywhere', ['The minerals' in await page.ev(groups), await page.ev(notice), 'over the charts' in await page.ev("document.getElementById('rtmStatus').textContent")],
          [False, '', False])


async def part_one(page):
    await begin(page, ROUND)
    await tab(page, 'sweep')
    menu = await page.ev("[...document.getElementById('rtmSwWhat').options].map((o) => o.textContent).filter((t) => /^Dp/.test(t))")
    check('a layer\'s number can be varied by itself, or all of them made one', menu, ['Dp 0-0.35m (0.004)', 'Dp 0.35m-0.85m (0.02)', 'Dp 0.85m-1.35m (0.001)', 'Dp, one number on all its lines'])
    await pick(page, 'rtmSwWhat', 'parameter:Dp 0.35m-0.85m')
    await A.fill(page, '#rtmSwValues', '0.01, 0.04')
    await A.press(page, '#rtmSwGo')
    await A.need(page, '!!RtmUI.state.swResult', 'the runs')
    await pick(page, 'rtmSwShow', 'profile')
    check('  a sweep over it draws a curve for each along the radius, with the lines where the material changes', [
        await page.ev("document.getElementById('rtmChartSw').data.map((t) => t.name)"), await page.ev(f"{AXES}('rtmChartSw')[0]"), await page.ev(f"{LINES}('rtmChartSw')")],
          [['Dp 0.35m-0.85m = 0.01', 'Dp 0.35m-0.85m = 0.04'], 'radius (m)', [['x', 0.85, 1], ['x', 1.35, 1]]])
    # One whose layers are elsewhere from run to run: nothing is drawn as though they were not.
    await pick(page, 'rtmSwWhat', 'setting:INNER_RADIUS')
    await A.fill(page, '#rtmSwValues', '0.5, 0.7')
    await A.press(page, '#rtmSwGo')
    await A.until(page, "RtmUI.state.swResult && RtmUI.state.swResult.vary[0].name === 'INNER_RADIUS'")
    await A.until(page, "/INNER_RADIUS/.test(document.getElementById('rtmChartSw').data[0].name)")
    check('  one that moves the layers has none', await page.ev(f"{LINES}('rtmChartSw')"), [])
    # The slider of Try a number, on one line of the text.
    await ex(page, "const d = [...document.querySelectorAll('details')].find((x) => /Try a number/.test(x.textContent)); if (!d.open) d.querySelector('summary').click();")
    row = '.rtm-tune-row'
    await A.need(page, f"!!document.querySelector('{row} select')", 'a number to try')
    await page.ev(f"""(() => {{ const s = document.querySelector('{row} select'); const o = [...s.options].find((x) => x.textContent.startsWith('Dp 0.35m-0.85m')); s.value = o.value; s.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()""")
    await A.fill(page, f'{row} input[type="text"]', '0.05')
    await A.key(page, 'Enter')
    await A.until(page, f"/Dp  0.35m-0.85m 0.05/.test({TEXT})")
    check('and Try a number puts a layer\'s number on its own line, the others as they were', [l for l in (await page.ev(TEXT)).split('\n') if l.startswith('Dp')],
          ['Dp  0-0.35m     0.004', 'Dp  0.35m-0.85m 0.05', 'Dp  0.85m-1.35m 0.001'])


async def part_phone(page):
    await begin(page, ROUND)
    wide = 'document.documentElement.scrollWidth <= innerWidth'
    seen = []
    for name in ('profile', 'gradient', 'composition', 'time', 'model'):
        await tab(page, name)
        seen.append([name, await page.ev(wide)])
    check('on a phone nothing is wider than the screen', seen, [[name, True] for name in ('profile', 'gradient', 'composition', 'time', 'model')])
    await tab(page, 'profile')
    await page.ev("document.getElementById('rtmChartProfile').scrollIntoView({ block: 'center' })")
    await A.frames(page, 4)
    box = "(() => { const b = document.getElementById('rtmChartProfile').getBoundingClientRect(); return [b.left >= 0, b.right <= innerWidth, b.height > 200]; })()"
    check('  the chart by the radius among it', [await page.ev(box), await page.ev(f"{LINES}('rtmChartProfile').length")], [[True, True, True], 2])
    await shot(page, 'geometry-phone')


part_layers.opens = dict(theme='light')
part_round.opens = dict(theme='dark')
part_fronts.opens = dict(theme='light')
part_solid.opens = dict(theme='light')
part_beside.opens = dict(theme='light')
part_since.opens = dict(theme='dark')
part_edge.opens = dict(theme='dark')
part_coarse.opens = dict(theme='light')
part_room.opens = dict(theme='dark')
part_phone.opens = dict(width=390, height=844, mobile=True, theme='light')

main({'layers': part_layers, 'round': part_round, 'fronts': part_fronts, 'solid': part_solid, 'beside': part_beside, 'measured': part_measured, 'since': part_since, 'edge': part_edge,
      'coarse': part_coarse, 'room': part_room, 'one': part_one, 'phone': part_phone})

#!/usr/bin/env python3
"""rtm.html, the text under the chart of the PHREEQC tab: a table of the phases, those over saturation or at it first, with
where and when; how the pH, the charge and the rest compare, a line each; what PHREEQC was given, folded away and as the
reader left it while the tab is drawn again; all phases at a press, by the keyboard too; the same in a few sentences in a
chart saved as a page; the inverse models' headers over what they head; on a telephone, and in the light theme.
test-pqview.js proves the words themselves on what PHREEQC finds.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-pqview.py [part ...] [--together N]
"""
from rtm_parts import A, check, main, shot

# Calcite made at a rate in a water that is in balance with itself: 1e-3 mol/L of it by the end.
HEAD = '## Calcite made\n<SETTINGS>\nMODE = batch\nTEND = 2000\nACTIVITY = davies\nEQUILIBRATE = always\n'
WATER = """<SPECIES>
H+ 1e-8
OH- 1e-6
Na+ 4e-3
Cl- 2e-3
Ca+2 1e-4
CO2 1e-4
HCO3- 2e-3
CO3-2 1e-6
Source 1e-3
"""
MODEL = HEAD + WATER + """<REACTIONS>
Source => Ca+2 + CO3-2, k = 0.01
<EQUILIBRIUM>
 <=> H+ + OH-, logK = -14
CO2 + H2O <=> H+ + HCO3-, logK = -6.352
HCO3- <=> H+ + CO3-2, logK = -10.329
"""
# Two cells that acid comes into: the calcite is gone from the first, so that the table has the most to say of it.
COLUMN = """## Calcite dissolved
<SETTINGS>
MODE = transport
CELLS = 2
LENGTH = 0.05
DIFFUSION = 1
LEFT = dirichlet
RIGHT = neumann
TEND = 3e4
ACTIVITY = davies
EQUILIBRATE = always
<SPECIES>
H+ 1e-8 D=1e-7 left=3e-3
OH- 1e-6 D=1e-7 left=3e-12
Na+ 4e-3 D=1e-7 left=1e-3
Cl- 2e-3 D=1e-7 left=6e-3
Ca+2 1e-3 D=1e-7 left=1e-3
CO2 1e-4 D=1e-7 left=1e-4
HCO3- 4e-3 D=1e-7 left=0
CO3-2 1e-5 D=1e-7 left=0
Calcite 1e-4 mineral
<EQUILIBRIUM>
 <=> H+ + OH-, logK = -14
CO2 + H2O <=> H+ + HCO3-, logK = -6.352
HCO3- <=> H+ + CO3-2, logK = -10.329
Calcite <=> Ca+2 + CO3-2, logK = -8.48
"""
# Elements enough for some thirty phases to be near saturation.
MANY = MODEL.replace('Source 1e-3\n', 'Source 1e-3\nK+ 1e-4\nMg+2 1e-3\nAl(OH)4- 1e-6\nH4SiO4 1e-3\nSO4-2 1e-3\nFe+2 1e-5\n')

ROWS = "[...document.querySelectorAll('#rtmPqSummary .rtm-pq-phases tbody tr')].map((tr) => [...tr.cells].map((c) => c.textContent.replaceAll('\\u00a0', ' ')))"
LINES = "[...document.querySelectorAll('#rtmPqSummary > .rtm-pq-lines dt')].map((t) => t.textContent)"
SAID = "Object.fromEntries([...document.querySelectorAll('#rtmPqSummary dt')].map((t) => [t.textContent, t.nextElementSibling.textContent]))"
FOLD = "document.querySelector('#rtmPqSummary details')"
EVERY = '#rtmPqEvery'


async def looked(page, text):
    """A model run, and looked at through PHREEQC."""
    await A.compiled(page)
    await A.set_text(page, text)
    await A.compiled(page)
    check('the model runs', (await A.run(page))[:4], 'Done')
    await A.press(page, '.rtm-tabs button[data-tab="phreeqc"]')
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmPqLook')
    await A.need(page, f"window.__said.slice({since}).some((s) => /^PHREEQC looked at/.test(s))", 'PHREEQC\'s look at the run')
    await A.frames(page)


async def part_look(page):
    await looked(page, MODEL)
    rows = await page.ev(ROWS)
    calcite = rows[0]
    check('the phase most over saturation is first, with its index, when, and that the model does not have it',
          [calcite[0], calcite[1], float(calcite[2]) > 0.5, calcite[4], await page.ev("[...document.querySelectorAll('.rtm-pq-phases th')].map((t) => t.textContent)")],
          ['Calcite', 'over saturation', True, 'no', ['Phase', 'At its highest', 'Index', 'When', 'In the model']])
    # By the curve in the chart: its highest point, and when.
    top = await page.ev("""(() => { const c = document.getElementById('rtmChartPq').data.find((d) => d.name === 'Calcite');
      const i = c.y.reduce((a, y, k) => (y > c.y[a] ? k : a), 0); return [c.y[i].toFixed(2), RtmUI.pq.view.table.t[RtmUI.pq.view.table.si.Calcite.indexOf(c.y[i])]]; })()""")
    check('  the same as the highest point of its curve', [calcite[2], calcite[3]], [top[0], await page.ev(f'RtmUI.fmtTime({top[1]})')])
    said = await page.ev(SAID)
    check('  how the run compares, what matters first', (await page.ev(LINES))[:4], ['pH', 'Charge', 'Ionic strength', 'Activity coefficients'])
    pH = await page.ev("(() => { const p = RtmUI.pq.view.table.pH; return [Math.min(...p), Math.max(...p)].map((x) => x.toFixed(2)); })()")
    check('  the pH from the lowest to the highest', said['pH'].startswith(f'{pH[0]} to {pH[1]}, from the activity of H+.'), True)
    check('what PHREEQC was given is folded away', await page.ev(f'[{FOLD}.open, {FOLD}.querySelector("summary").textContent]'), [False, 'What PHREEQC was given'])
    await A.press(page, '#rtmPqSummary summary')
    check('  and unfolded at a press: the species it counted, and the one it could not', [await page.ev(f'{FOLD}.open'), said['Counted, 8'], said['Not in the database, 1'][:18]],
          [True, 'H+, OH-, Na+, Cl-, Ca+2, CO2, HCO3-, CO3-2.', 'Left out: Source ('])
    await A.press(page, '.rtm-tabs button[data-tab="time"]')
    await A.press(page, '.rtm-tabs button[data-tab="phreeqc"]')
    await A.frames(page)
    check('  and so it stays while the tab is drawn again', await page.ev(f'{FOLD}.open'), True)
    await shot(page, 'pqview-look')


async def part_every(page):
    await looked(page, MANY)
    some, total = await page.ev(ROWS), await page.ev('RtmUI.pq.view.phases.length')
    check('of many phases the first twelve', [len(some), total > 20, await page.ev(f"document.querySelector('{EVERY}').textContent")], [12, True, f'Show all {total} phases'])
    order = [r[1] for r in some]
    check('  those over saturation first', order, sorted(order, key=['over saturation', 'at saturation', 'under saturation'].index))
    await page.ev(f"document.querySelector('{EVERY}').focus()")
    await A.key(page, 'Enter')
    check('Enter on the button: every phase, the gases last, and the focus where it was',
          [len(await page.ev(ROWS)), (await page.ev(ROWS))[-1][1].startswith('a gas at '), await page.ev(f"[document.activeElement.matches('{EVERY}'), document.activeElement.textContent, document.activeElement.getAttribute('aria-expanded')]")],
          [total, True, [True, 'Show fewer', 'true']])
    await A.key(page, 'Enter')
    check('  and back again', [len(await page.ev(ROWS)), await page.ev(f"document.querySelector('{EVERY}').textContent")], [12, f'Show all {total} phases'])


async def part_saved(page):
    await looked(page, MODEL)
    note = await page.ev("document.getElementById('rtmPqNote').textContent")
    check('in a few sentences: with what, which waters, and what is over saturation', [note.startswith('PHREEQC 3.8.6-17100 with phreeqc.dat has looked at '), 'Over saturation, with the highest index: Calcite (' in note], [True, True])
    await page.ev('window.__saved.length = 0')
    await page.ev("""document.querySelector('[data-on-click="rtm:export"][data-pane="phreeqc"][data-as="html"]').click()""")
    await A.need(page, 'window.__saved.length > 0', 'the chart saved as a page')
    html = await page.ev('window.__saved[0].text')
    check('  which stand under the chart that is saved as a page', note.split('. ')[0] in html, True)


async def part_inverse(page):
    await looked(page, MODEL)
    await A.fill(page, '#rtmPqInvPhases', 'Calcite')
    await A.key(page, 'Tab')
    await A.press(page, '#rtmPqInvGo')
    await A.need(page, "document.querySelectorAll('#rtmPqInvOut .rtm-pq-models tbody tr').length > 0", 'the inverse models')
    # 1e-3 mol/L of calcite is what the reaction has made.
    made = await page.ev("RtmUI.pq.invResult.models[0].phases.map((p) => [p.name, p.value])")
    check('PHREEQC finds the calcite that was made', [made[0][0], abs(made[0][1] - 1e-3) < 1e-4], ['Calcite', True])
    check('each header of the table stands over its column, at the left as the cells are', await page.ev("""(() => { const t = document.querySelector('.rtm-pq-models');
      const edge = (cell) => { const r = document.createRange(); r.selectNodeContents(cell); return Math.round(r.getBoundingClientRect().left); };
      const [head, row] = [[...t.tHead.rows[0].cells], [...t.tBodies[0].rows[0].cells]]; return head.map((h, i) => Math.abs(edge(h) - edge(row[i])) <= 1); })()"""), [True] * 5)
    await page.ev("document.getElementById('rtmPqInvOut').scrollIntoView({ block: 'center' })")
    await shot(page, 'pqview-inverse')


WITHIN = """(() => { const box = document.getElementById('rtmPqSummary'); const wide = [...box.querySelectorAll('p, dt, dd, summary, .rtm-pq-wide')].filter((e) => e.offsetParent)
  .map((e) => Math.ceil(e.getBoundingClientRect().right)); return [document.documentElement.scrollWidth <= innerWidth, Math.max(...wide) <= innerWidth,
  [...box.querySelectorAll('.rtm-pq-wide')].every((e) => e.scrollWidth <= e.clientWidth)]; })()"""


async def part_phone(page):
    # No word is broken to fit: each phase's name of one word is on one line.
    whole = """[...document.querySelectorAll('.rtm-pq-phases td:first-child')].filter((c) => /^\\w+$/.test(c.textContent))
      .every((c) => { const r = document.createRange(); r.selectNodeContents(c); return r.getClientRects().length === 1; })"""
    await looked(page, MANY)
    await page.ev(f'{FOLD}.open = true')
    await A.frames(page)
    check('on a telephone everything is within the screen, the table whole', [await page.ev(WITHIN), await page.ev(whole)], [[True, True, True], True])
    await page.ev("document.getElementById('rtmPqSummary').scrollIntoView({ block: 'start' })")
    await shot(page, 'pqview-phone')
    await looked(page, COLUMN)
    calcite = (await page.ev(ROWS))[0]
    check('where the model has the mineral, and it is gone from a cell: that is said at length', [calcite[0], calcite[4][:64]],
          ['Calcite', 'yes, held at saturation where there is some; where there is none'])
    check('  and no name is broken in the middle for it, nor is anything beyond the screen', [await page.ev(whole), (await page.ev(WITHIN))[:2]], [True, [True, True]])
    await page.ev("document.getElementById('rtmPqSummary').scrollIntoView({ block: 'start' })")
    await shot(page, 'pqview-phone-column')

part_phone.opens = dict(width=390, height=844, mobile=True)


async def part_light(page):
    await looked(page, MANY)
    await page.ev("document.getElementById('rtmPqSummary').scrollIntoView({ block: 'start' })")
    # Every text of it against its ground, by the rule for contrast.
    check('every text can be read on its ground', await page.ev("""(() => {
      const rgb = (c) => c.match(/[\\d.]+/g).map(Number);
      const light = ([r, g, b]) => [r, g, b].map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
      const low = [...document.querySelectorAll('#rtmPqSummary p, #rtmPqSummary td, #rtmPqSummary th, #rtmPqSummary dt, #rtmPqSummary dd, #rtmPqSummary summary, #rtmPqSummary button')].filter((e) => {
        let ground = e; while (rgb(getComputedStyle(ground).backgroundColor)[3] === 0) ground = ground.parentElement;
        const [a, b] = [light(rgb(getComputedStyle(e).color)), light(rgb(getComputedStyle(ground).backgroundColor))].sort((x, y) => y - x);
        return (a + 0.05) / (b + 0.05) < 4.5; });
      return low.map((e) => e.textContent.slice(0, 40)); })()"""), [])
    await shot(page, 'pqview-light')

part_light.opens = dict(theme='light')


main({'look': part_look, 'every': part_every, 'saved': part_saved, 'inverse': part_inverse, 'phone': part_phone, 'light': part_light})

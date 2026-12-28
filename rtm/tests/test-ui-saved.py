#!/usr/bin/env python3
"""rtm.html, what a chart is saved as, in a real browser: one name for it whatever it is saved as, of the file that was
opened or of the model's own title; every column of its table headed with the thing, its unit, where and when, the CSV and
the workbook alike; that the headings are true, by the same number read out of the tables of three charts; and that a run
which did not reach its end says so on each of its charts, in their words and in the names of their files.
test-names.js proves how a name and a heading are written; this proves that everything that is saved goes by it.

Nothing is saved: what the page hands to the browser's save box is kept by a stand-in.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-saved.py [part ...] [--together N]
"""
import csv
import io
import json
import math
import re

from rtm_parts import A, check, ex, main

# Two that make a third in a closed vessel, and a column that water flows through, 20 cells to 0.4 m, its answer known at the
# inlet; each with the title given.
VESSEL = '{}<SETTINGS>\nMODE = batch\nTEND = 10\nTIME_UNIT = second\nCONC_UNIT = mol/L\n\n<SPECIES>\nCa+2 1\nCO3-2 1\nCaCO3 0\n\n<REACTIONS>\nCa+2 + CO3-2 => CaCO3, k = 1\n'
COLUMN = ('## Salt through sand\n\n<SETTINGS>\nMODE = transport\nCELLS = 20\nLENGTH = 0.4\nVELOCITY = 1e-5\nADVECTION = 1\nDIFFUSION = 1\n'
          'LEFT = robin\nRIGHT = free\nTEND = 1e5\nTIME_UNIT = second\nCONC_UNIT = mol/L\n\n<SPECIES>\nCl-  0  D=1e-8  left=0.1\nNa+  0.02  D=1e-8  left=0.1\n\n'
          '<REACTIONS>\nCl- => , k = 1e-6\n')
# What grows by its own square, dA/dt = k A^2, is without limit at t = 1/(k A0): a run of it stops there, at 1 s of 10 s; and in a
# column that it is carried into, on its way through.
GROWTH = '## Growth\n<SETTINGS>\nMODE = batch\nTEND = 10\nTIME_UNIT = second\nCONC_UNIT = mol/L\n\n<SPECIES>\nA 1\n\n<REACTIONS>\nA => 2 A, r = k*[A]^2, k = 1\n'
GROWTH_ALONG = ('## Growth in a column\n<SETTINGS>\nMODE = transport\nCELLS = 20\nLENGTH = 0.2\nVELOCITY = 1e-2\nADVECTION = 1\nDIFFUSION = 1\n'
                'LEFT = robin\nRIGHT = free\nTEND = 100\nTIME_UNIT = second\nCONC_UNIT = mol/L\n\n<SPECIES>\nA 0.1 D=1e-5 left=1\nB 0.5 D=1e-5 left=0.1\n\n'
                '<REACTIONS>\nA => 2 A, r = k*[A]^2, k = 0.12\n')
# The pages' charts as they are drawn: nothing being worked out, and what is drawn on the tab that is shown.
AT_REST = """(() => { const s = RtmUI.state;
  if (s.running || s.swBusy || s.dgBusy || s.fitBusy || s.unBusy || s.dgBoundsAsked || s.dgLadderAsked || s.compiledText !== s.text) return false;
  return [...document.querySelectorAll('.rtm-pane:not([hidden]) .js-plotly-plot')].some((p) => p.offsetHeight && p.data && p.data.length); })()"""
# A chart's table as it is saved: its headings, those of a map's numbers left out, and each further sheet's.
# Where a run stopped, as its chart has it, in pixels: the words; the lines of nearly the chart's height; the last point drawn of
# the first curve; whether the words are on the far side of the line and within the chart; how much more of the axis there is
# past that point, as a share of what is before it; and what the chart shows, in words.
STOPPED = """((id) => { const p = document.getElementById(id), f = p._fullLayout, at = p.getBoundingClientRect(), a = f.xaxis;
  const words = [...p.querySelectorAll('.annotation')].filter((x) => x.textContent.startsWith('stopped')).map((x) => [x.textContent, x.getBoundingClientRect()]);
  const lines = [...p.querySelectorAll('.shapelayer path')].map((x) => x.getBoundingClientRect()).filter((b) => b.height > 0.9 * f._size.h && b.width < 5);   // (Firefox counts more than the line's own width)
  const last = p.data[0].x[p.data[0].x.length - 1], px = a._offset + a.d2p(last);
  return { words: words.map(([t]) => t), lines: lines.map((b) => Math.abs((b.left + b.right) / 2 - at.left - px) < 1.5),
    clear: words.every(([, b]) => b.left - at.left >= px - 1 && b.right <= at.right && b.top >= at.top && b.bottom <= at.top + f._size.t + f._size.h + 2),
    more: (a._offset + a._length - px) / (px - a._offset), says: p.layout.meta.says }; })"""
HEADS = """(async (pane) => { const t = await RtmUI.CHARTS[pane].table(); if (!t) return null;
  const words = (h) => h.filter((v) => typeof v !== 'number');
  return { head: words(t.head), rows: t.rows.length, extra: Object.fromEntries((t.extra || []).map((x) => [x.name, words(x.head)])) }; })"""


async def tab(page, name):
    await A.press(page, f'.rtm-tabs button[data-tab="{name}"]')
    await A.frames(page, 2)


async def choose(page, ident, value):
    await ex(page, f"const e = document.getElementById('{ident}'); e.value = {json.dumps(value)}; e.dispatchEvent(new Event('change', {{ bubbles: true }}));")
    await A.frames(page, 2)


async def ticked(page, *names):
    """Those species alone on Against time."""
    await ex(page, "document.querySelector('[data-on-click=\"rtm:clearSeries\"]').click();")
    for name in names:
        await ex(page, "document.querySelector(`#rtmSeries input[value=\"${CSS.escape(%s)}\"]`).click();" % json.dumps(name))
    await A.frames(page, 2)


async def typed(page, text):
    """A model text typed in the page, compiled and run."""
    await tab(page, 'model')
    await A.set_text(page, text)
    await A.compiled(page)
    await A.run(page)


# The items of an Export menu that have an action of their own; the others are by their tab and what they save.
OWN_ITEM = {('time', 'csv'): 'rtm:downloadCsv', ('time', 'h5'): 'rtm:downloadHdf5', ('phreeqc', 'csv'): 'rtm:pqCsv'}


async def saved(page, pane, as_):
    """What an item of a tab's Export menu saves, by two presses: its name; its text is window.__saved's last."""
    own = OWN_ITEM.get((pane, as_))
    how = f'[data-on-click="{own}"]' if own else f'[data-pane="{pane}"][data-as="{as_}"]'
    n = await page.ev('window.__saved.length')
    menu = await page.ev("document.querySelector('.rtm-menu-item%s').closest('.rtm-menu').id" % how.replace("'", "\\'"))
    await A.press(page, f'[popovertarget="{menu}"]')
    await A.until(page, f"document.getElementById('{menu}').matches(':popover-open')")
    await A.press(page, f'#{menu} {how}')
    await A.need(page, f'window.__saved.length > {n}', f'{pane} as {as_}')
    return await page.ev(f'window.__saved[{n}].name')


async def last(page):
    return await page.ev('window.__saved[window.__saved.length - 1].text')


async def table(page, pane):
    """The CSV of a tab: its name, its headings, its rows as numbers where they are numbers."""
    name = await saved(page, pane, 'csv')
    head, *rows = csv.reader(io.StringIO(await last(page)))

    def number(v):
        try:
            return float(v)
        except ValueError:
            return v
    return name, head, [[number(v) for v in r] for r in rows]


async def book(page):
    """The workbook saved last: the headings of each sheet of it, and its first sheet's rows."""
    return await ex(page, """
      await RtmUI.need('xlsx');
      const b = window.XLSX.read(await window.__saved[window.__saved.length - 1].blob.arrayBuffer(), { type: 'array' });
      const of = (s) => window.XLSX.utils.sheet_to_json(b.Sheets[s], { header: 1 });
      return { heads: Object.fromEntries(b.SheetNames.map((s) => [s, of(s)[0]])), first: of(b.SheetNames[0]).slice(1) };""")


async def heads(page, pane):
    return await page.ev(f"{HEADS}('{pane}')")


async def called(page, pane):
    return await page.ev(f"RtmUI.chartFile('{pane}')")


async def part_names(page):
    """One name for a chart, whatever it is saved as: the example's or the file's, the tab, what is drawn there."""
    await A.compiled(page)
    await A.run(page)
    await tab(page, 'time')
    check('an example\'s chart is called by the example and the tab, whatever it is saved as',
          [await saved(page, 'time', as_) for as_ in ('csv', 'xlsx', 'svg', 'png', 'html', 'h5')],
          ['ab_time.csv', 'ab_time.xlsx', 'ab_time.svg', 'ab_time.png', 'ab_time.html', 'ab.h5'])
    # --- a file opened ------------------------------------------------------------------------------------------------------
    await tab(page, 'model')
    await A.give_files(page, '#rtmFile', [['Test 4: "Äspö" (run 2).rtm', VESSEL.format('## Quite another title\n\n')]])
    await A.until(page, "document.getElementById('rtmText').value.includes('Quite another')")
    await A.compiled(page)
    await A.run(page)
    await tab(page, 'time')
    check('a file opened gives its own name, in small letters and with no sign that a disk refuses',
          [await saved(page, 'time', 'csv'), await saved(page, 'time', 'h5')], ['test_4_äspö_run_2_time.csv', 'test_4_äspö_run_2.h5'])
    await tab(page, 'model')
    n = await page.ev('window.__saved.length')
    await A.press(page, '[data-on-click="rtm:saveFile"]')
    await A.until(page, f'window.__saved.length > {n}')
    check('  and the model text itself is offered the name it was opened by, to take its place', await page.ev(f'window.__saved[{n}].name'), 'Test 4: "Äspö" (run 2).rtm')
    # --- no file: the title of the text ---------------------------------------------------------------------------------------
    await A.forget(page, A.KEPT_KEYS, A.KEPT_STORES)
    other = await page.second(frag='')
    await A.compiled(other)
    built_in = await called(other, 'time')
    for title, want in (('## What is "A/B"? 50 % *of it*, or less\n\n', 'what_is_a_b_50_of_it_or_less_time'), ('', 'rtm_time'),
                        ('## ' + 'A title of many words that goes on and on ' * 3 + '\n\n', 'a_title_of_many_words_that_goes_on_and_time')):
        await typed(other, VESSEL.format(title))
        await tab(other, 'time')
        check(f'a text typed over the one the page opens with, {"its title " + title[3:40].strip() if title else "with no title"}', await saved(other, 'time', 'csv'), f'{want}.csv')
    check('the model that the page opens with is called by its title', built_in, 'water_radiolysis_and_uranium_dissolution_time')
    await tab(other, 'model')
    n = await other.ev('window.__saved.length')
    await A.press(other, '[data-on-click="rtm:saveFile"]')
    await A.until(other, f'window.__saved.length > {n}')
    check('  a text\'s own file is offered its title too', await other.ev(f'window.__saved[{n}].name'), 'a_title_of_many_words_that_goes_on_and.rtm')
part_names.opens = dict(frag='#example=ab')


async def part_headings(page):
    """A column's tables: the thing, its unit, where and when; and the same number under each heading that names it."""
    await A.compiled(page)
    await typed(page, COLUMN)
    await tab(page, 'time')
    await ticked(page, 'Cl-', 'Na+')
    await choose(page, 'rtmCell', '3')
    name, head, rows = await table(page, 'time')
    # Cell 3 of twenty over 0.4 m has its middle at 3.5 x 0.02 m.
    check('Against time: the time with its unit, then each thing with its own and the place it is at',
          [name, head], ['salt_through_sand_time_cell3.csv', ['time (s)', 'Cl- (mol/L) at cell 3 (0.07 m)', 'Na+ (mol/L) at cell 3 (0.07 m)']])
    await saved(page, 'time', 'xlsx')
    got = await book(page)
    check('the workbook has the same headings over the same numbers, and says what its other sheets are',
          [got['heads']['run'], got['first'][-1] == rows[-1], len(got['first']) == len(rows), got['heads']['model'], got['heads']['about the run']],
          [head, True, True, ['the model text the run was made with'], ['what', 'value']])
    # The chloride that comes in goes out again and decays: by the end the third cell is as the steady column has it.
    pe, da = 1e-5 / 1e-8, 1e-6 / 1e-8
    beta = math.sqrt(pe * pe / 4 + da)
    a, b = pe / 2 - beta, pe / 2 + beta

    def steady(x):
        # v c0 = v c - D c' at the inlet, c' = 0 at the outlet, c = p exp(a x) + q exp(b x).
        m = [[pe - a, pe - b], [a * math.exp(a * 0.4), b * math.exp(b * 0.4)]]
        det = m[0][0] * m[1][1] - m[0][1] * m[1][0]
        p, q = pe * 0.1 * m[1][1] / det, -pe * 0.1 * m[1][0] / det
        return p * math.exp(a * x) + q * math.exp(b * x)
    check('  and by the end it is as the closed answer has it there', abs(rows[-1][1] / steady(0.07) - 1) < 0.01 or (rows[-1][1], steady(0.07)))
    # --- several cells, another unit of time and of amount ------------------------------------------------------------------------
    await choose(page, 'rtmTimeInTime', 'h')
    await choose(page, 'rtmUnitTime', 'mg')
    await choose(page, 'rtmCells', '3, end')
    name, head, hours = await table(page, 'time')
    check('several cells, hours, and mg: the hours come before the seconds of the model, and each column has its place',
          [name, head], ['salt_through_sand_time_cell3_19.csv', ['time (h)', 'time (s)', 'Cl- (mg/L) at cell 3 (0.07 m)', 'Cl- (mg/L) at cell 19 (0.39 m)',
                                                                'Na+ (mg/L) at cell 3 (0.07 m)', 'Na+ (mg/L) at cell 19 (0.39 m)']])
    check('  each column with the numbers it says: chloride weighs 35.45 g/mol',
          [abs(hours[-1][0] * 3600 / hours[-1][1] - 1) < 1e-12, abs(hours[-1][2] / (rows[-1][1] * 35450) - 1) < 1e-3], [True, True])
    await choose(page, 'rtmCells', '')
    await choose(page, 'rtmUnitTime', '')
    # --- along the column, at times ------------------------------------------------------------------------------------------------
    await tab(page, 'profile')
    await choose(page, 'rtmProfileSpecies', 'Na+')
    await choose(page, 'rtmProfileTimes', '5, 20')
    name, head, along = await table(page, 'profile')
    check('Against distance: the distance with its unit, then the thing, its unit, and the time each curve is of',
          [name, head[0], [bool(re.fullmatch(r'Na\+ \(mol/L\) at [\d.]+ h', h)) for h in head[1:]], len(along)],
          ['salt_through_sand_distance_Na+.csv', 'distance from the left-hand face (m)', [True, True], 20])
    await tab(page, 'gradient')
    await choose(page, 'rtmGradSpecies', 'Na+')
    await ex(page, "const e = document.getElementById('rtmGradLogZ'); if (e.checked) e.click();")
    name, head, field = await table(page, 'gradient')
    view = await page.ev('RtmUI.state.gradView')
    check('Gradient: its first cell says what the numbers are, and what goes down and across',
          [name, head[0]], [f'salt_through_sand_{ {"contour": "contours"}.get(view, view) }_Na+.csv', 'Na+ (mol/L): distance (m) down, time (h) across'])
    # --- one number, from three of them ----------------------------------------------------------------------------------------------
    third = next(r for r in field if abs(r[0] - 0.07) < 1e-9)
    times = [float(v) for v in head[1:]]
    at_h = {round(r[0], 9): r for r in hours}
    same = [abs(third[k + 1] * 22989.8 / at_h[round(t, 9)][4] - 1) < 1e-3 for k, t in enumerate(times) if round(t, 9) in at_h]
    check('  a row of it is the curve of that cell, at every time of the heads', [len(same) > 50, all(same)], [True, True])
    row = next(r for r in along if abs(r[0] - 0.07) < 1e-9)
    said = [float(re.search(r'at ([\d.]+) h$', h).group(1)) for h in await page.ev("RtmUI.CHARTS.profile.table().head.slice(1)")]
    near = [min(range(len(times)), key=lambda k: abs(times[k] - s)) for s in said]
    check('  and the columns of Against distance are of the times they say', [abs(row[j + 1] / third[k + 1] - 1) < 1e-9 for j, k in enumerate(near)], [True, True])
part_headings.opens = dict(frag='')


async def part_run(page):
    """The Composition tab's many tables of a run, each with its own name and its headings."""
    await A.compiled(page)
    await A.run(page)
    await tab(page, 'composition')
    await A.until(page, AT_REST)
    here = 'cell 19 (0.195 m)'
    got = await heads(page, 'composition')
    check('a Piper diagram: a row for each water, with its time and its place in columns of their own',
          [await called(page, 'composition'), got['head'][:7]],
          ['salinisation_composition_piper_cell19', ['water', 'time (s)', 'cell', 'distance (m)', 'Ca (meq/kgw)', 'Mg (meq/kgw)', 'Na + K (meq/kgw)']])
    await choose(page, 'rtmCompView', 'where')
    await choose(page, 'rtmCompElement', 'Ca')
    await A.until(page, AT_REST)
    got = await heads(page, 'composition')
    check('where an element is: its shares in per cent, and all of it as an amount',
          [await called(page, 'composition'), got['head'][0], all(h.endswith(f', share of the Ca dissolved (%) at {here}') for h in got['head'][1:-1]), got['head'][-1]],
          ['salinisation_composition_Ca_cell19', 'time (s)', True, f'Ca dissolved, all of it (mol/kgw) at {here}'])
    await choose(page, 'rtmCompView', 'budget')
    await choose(page, 'rtmCompBudgetOf', 'element:Ca')
    await A.until(page, "/^Ca, all of it at the end/.test(document.getElementById('rtmCompNote').textContent)")
    name, head, rows = await table(page, 'composition')
    check('a budget: each part of it, all in one unit', [name, head[0], head[1], sorted({h[h.rindex('('):] for h in head[1:]})],
          ['salinisation_composition_budget_Ca.csv', 'time (s)', 'Ca, in the water (mol/kgw \u00b7 m)', ['(mol/kgw \u00b7 m)']])
part_run.opens = dict(frag='#example=salinisation')


async def stopped(page, plot):
    """What a chart says of where its run stopped (STOPPED), the room past it put as within a tenth or not."""
    got = await page.ev(f"{STOPPED}('{plot}')")
    return [got['words'], got['lines'], got['clear'], 0 < got['more'] < 0.1 or got['more']], got['says']


async def part_stopped(page):
    """A run that stops on its way: a line and a few words where it did, on every chart over time; what each shows says it; and
    so does each file's name. The run after it, which reaches its end, has none of this."""
    await A.compiled(page)
    await typed(page, GROWTH)
    await tab(page, 'time')
    here, words = 'at 1.00 s of 10.0 s', 'stopped here, at 1.00 s of 10.0 s'
    marked, says = await stopped(page, 'rtmChartTime')
    check('a run that stopped at 1 s of 10 s: a line at the last point of its curve, a few words past it, the axis ending there',
          marked, [[words], [True], True, True])
    check('  what the chart shows says it', says, f'A against time; the run stopped {here}')
    check('  and every file of it, by its name', [await saved(page, 'time', as_) for as_ in ('csv', 'xlsx', 'svg', 'h5')],
          ['growth_time_part.csv', 'growth_time_part.xlsx', 'growth_time_part.svg', 'growth_part.h5'])
    picture = await page.ev('window.__saved[2].text')
    check('  the picture has the words in it', words in re.sub(r'<[^>]*>', '', picture))
    await choose(page, 'rtmTimeInTime', 'min')
    marked[0] = ['stopped here, at 0.0167 min of 0.167 min']
    check('in minutes the line is still at the end of the curve, and the words are in minutes', (await stopped(page, 'rtmChartTime'))[0], marked)
    await ex(page, "const e = document.getElementById('rtmLogT'); if (!e.checked) e.click();")
    await A.frames(page, 2)
    check('  and on a log axis', [await page.ev("document.getElementById('rtmChartTime').layout.xaxis.type"), (await stopped(page, 'rtmChartTime'))[0]], ['log', marked])
    await ex(page, "const e = document.getElementById('rtmLogT'); if (e.checked) e.click();")
    await choose(page, 'rtmTimeInTime', '')
    await A.press(page, '#rtmKeep')
    # --- the same with a hundredth of the constant: it reaches its end, 10 s, long before A is without limit -----------------------------
    await typed(page, GROWTH.replace('k = 1\n', 'k = 0.01\n'))
    await tab(page, 'time')
    await choose(page, 'rtmBeside', '')
    marked, says = await stopped(page, 'rtmChartTime')
    check('a run that reached its end: no line, no words, and the name as every other', [marked[:2], says, await called(page, 'time')],
          [[[], []], 'A against time', 'growth_time'])
    await choose(page, 'rtmBeside', await page.ev("document.getElementById('rtmBeside').options[1].value"))
    marked, says = await stopped(page, 'rtmChartTime')
    check('  with the run that stopped drawn beside it, only what it shows says that that one did',
          [marked[:2], bool(re.fullmatch(r'A against time; dashed, the run .+, which stopped at 1\.00 s of 10\.0 s', says)) or says, await called(page, 'time')],
          [[[], []], True, 'growth_time'])


async def part_stopped_along(page):
    """The same of a column, on the tabs that have one."""
    await A.compiled(page)
    await typed(page, GROWTH_ALONG)
    r = await page.ev('RtmUI.state.result.ended')
    check('(the column\'s run stops on its way through)', [0 < r['reached'] < 99, r['asked']], [True, 100])
    now = await page.ev('[RtmUI.fmtTime(RtmUI.state.result.ended.reached), RtmUI.fmtTime(100)]')
    here = f'at {now[0]} of {now[1]}'
    await tab(page, 'gradient')
    await choose(page, 'rtmGradSpecies', 'A')
    for view, name in (('map', 'map'), ('contour', 'contours')):
        await choose(page, 'rtmGradView', view)
        await A.until(page, AT_REST)
        marked, says = await stopped(page, 'rtmChartGradient')
        check(f'Gradient, as {name}: the line where the run stopped, its words, and the name',
              [marked, says.endswith(f'; the run stopped {here}') or says, await called(page, 'gradient')],
              [[[f'stopped here, {here}'], [True], True, True], True, f'growth_in_a_column_{name}_A_part'])
    await choose(page, 'rtmGradView', 'surface')
    await A.until(page, AT_REST)
    check('  as a surface, which has no such line, its words and its name', await page.ev("""(() => { const p = document.getElementById('rtmChartGradient');
      return [(p.layout.annotations || []).length, p.layout.meta.says.endsWith('; the run stopped %s'), RtmUI.chartFile('gradient')]; })()""" % here),
          [0, True, 'growth_in_a_column_surface_A_part'])
    await choose(page, 'rtmGradView', 'map')
    await tab(page, 'profile')
    check('Against distance has no time across: what it shows says it, and its name', await page.ev("""(() => { const p = document.getElementById('rtmChartProfile');
      return [(p.layout.annotations || []).filter((a) => /stopped/.test(a.text)).length, p.layout.meta.says.includes('; the run stopped %s'), RtmUI.chartFile('profile').endsWith('_part')]; })()""" % here),
          [0, True, True])
    await tab(page, 'composition')
    await choose(page, 'rtmCompView', 'budget')
    await A.until(page, AT_REST)
    marked, says = await stopped(page, 'rtmChartComp')
    check('a budget over the run: the line, its words, and the name', [marked, says.endswith(f'; the run stopped {here}') or says, (await called(page, 'composition')).endswith('_part')],
          [[[f'stopped here, {here}'], [True], True, True], True, True])


async def part_stopped_phreeqc(page):
    """And of a run that was looked at through PHREEQC, whose chart is of the run as it was then, whatever has been run since."""
    await A.compiled(page)
    await ex(page, "Object.assign(RtmUI.state.solver, { maxSteps: '100' }); RtmUI.writeSolverControls();")
    await A.run(page)
    here = await page.ev('`at ${RtmUI.fmtTime(RtmUI.state.result.ended.reached)} of ${RtmUI.fmtTime(RtmUI.state.result.ended.asked)}`')
    await tab(page, 'phreeqc')
    await A.fill(page, '#rtmPqTimes', '6')
    await A.press(page, '#rtmPqLook')
    await A.need(page, "!!document.getElementById('rtmChartPq').data && document.getElementById('rtmChartPq').offsetHeight > 0", 'the chart of it', 240)
    marked, says = await stopped(page, 'rtmChartPq')
    check('through PHREEQC: the line over both panels, its words, and the names of the picture and the table',
          [marked, says.endswith(f'; the run stopped {here}') or says, await called(page, 'phreeqc'), await saved(page, 'phreeqc', 'csv')],
          [[[f'stopped here, {here}'], [True], True, True], True, 'salinisation_phreeqc_time_cell0_part', 'salinisation_phreeqc_part.csv'])
part_stopped_phreeqc.opens = dict(frag='#example=salinisation')


async def drawn(page):
    await A.compiled(page)
    await page.ev("document.getElementById('rtmRun').click()")
    await A.until(page, AT_REST)


def of_tab(example, pane, want):
    """A part that opens an example on its tab, and reads what that tab's chart is called and how its tables are headed."""
    async def part(page):
        await drawn(page)
        check(f'{example}: its name and its headings', [await called(page, pane), *[f(await heads(page, pane)) for f in want['of']]], want['is'])
    part.opens = dict(frag=f'#example={example}')
    return part


HEAD = lambda t: t['head']
part_solubility = of_tab('gibbsite', 'diagram', {'of': [lambda t: t['head'][:3]], 'is': [
    'gibbsite_diagram_solubility_pH', ['pH', 'log concentration of Al dissolved, at saturation with Gibbsite (mol/kgw) at the start',
                                       'log concentration of Al+3 (mol/kgw) at the start']]})
part_ladder = of_tab('redoxladder', 'diagram', {'of': [HEAD], 'is': [
    'redoxladder_diagram_ladder_pH_7_pe', ['couple', 'oxidised', 'reduced', 'pe at the start', 'Eh (V) at the start']]})
part_front = of_tab('frontuncertainty', 'uncertainty', {'of': [lambda t: [t['head'][0], t['head'][1], t['head'][-1]]], 'is': [
    'frontuncertainty_uncertainty_Y_time', ['time (s)', 'Y, 5 % of the runs below it at cell 49 (0.99 m)', 'Y, the model as written at cell 49 (0.99 m)']]})
part_sweep = of_tab('ratesweep', 'sweep', {'of': [lambda t: t['head'][0]], 'is': [
    'ratesweep_sweep_Ca_mg_end_by_kc_CO2', 'log\u2081\u2080 Ca_mg (mg/kgw) at the end of the run: CO2 at the start (mol/kgw) down, kc across']})


async def part_batch(page):
    """A batch's files are called by the table its waters are in, not by the model text beside it."""
    waters = 'water,pH,Ca,S\n' + ''.join(f'w{i},7,{5 + i},{2 + i}\n' for i in range(1, 9))
    text = 'SOLUTION 1\n units mmol/kgw\n pH {pH}\n Ca {Ca}\n S(6) {S}\nSELECTED_OUTPUT 1\n -reset false\n -pH true\n -saturation_indices Gypsum\nEND\n'
    await A.compiled(page)
    await tab(page, 'batch')
    await A.give_files(page, '#rtmPqBatchFile', [['Wells of 2026.csv', waters]])
    await A.need(page, "(document.getElementById('rtmPqBatchTable').textContent || '').startsWith('Wells of 2026.csv')", 'the table')
    await A.fill(page, '#rtmPqBatchText', text)
    await page.ev('document.activeElement.blur()')
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmPqBatchGo')
    done = "window.__said.slice(%d).find((s) => / run through PHREEQC |could not be run/.test(s)) || null" % since
    await A.need(page, f'!!({done})', 'the batch')
    names = []
    for item in ('#rtmPqBatchCsvItem', '#rtmExportPqBatch [data-as="xlsx"]', '#rtmExportPqBatch [data-pane="batch"][data-as="svg"]'):
        n = await page.ev('window.__saved.length')
        await A.press(page, '[popovertarget="rtmExportPqBatch"]')
        await A.press(page, item)
        await A.need(page, f'window.__saved.length > {n}', item)
        names.append(await page.ev(f'window.__saved[{n}].name'))
    check('a batch\'s files begin with the table\'s name', names, ['wells_of_2026_batch.csv', 'wells_of_2026_batch.xlsx', 'wells_of_2026_batch_spread_si_Gypsum.svg'])
part_batch.opens = dict(frag='#example=ab')

main({'names': part_names, 'headings': part_headings, 'run': part_run, 'solubility': part_solubility, 'ladder': part_ladder, 'front': part_front,
      'sweep': part_sweep, 'batch': part_batch, 'stopped': part_stopped, 'along': part_stopped_along,
      'phreeqc': part_stopped_phreeqc})

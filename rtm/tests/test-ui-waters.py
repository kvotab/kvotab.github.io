#!/usr/bin/env python3
"""rtm.html, the waters of the Batch tab as a reader looks for them: the Help's twelve wells taken as an example, and run;
each water by its name in the table, under the pointer in every chart, over PHREEQC's output for it, in what PHREEQC
warned of, in the files and the report; the column it is named by chosen, or none; the rows put in order by a heading; a
small batch's rows before its charts and a large one's after them; the table on a narrow screen.
test-pqwaters.js proves the rules, and test-phreeqc-ui.py what a batch works out.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-waters.py [part ...] [--together N]
"""
import json
import os
import re

from rtm_parts import A, check, ex, main, shot

HERE = os.path.dirname(os.path.abspath(__file__))
STATUS = A.STATUS
# The rows' table: its headings, and its cells row by row.
HEADS = "[...document.querySelectorAll('.rtm-pq-batch-scroll th')].map((h) => h.textContent)"
ROWS = "[...document.querySelectorAll('.rtm-pq-batch-scroll tbody tr')].map((r) => [...r.children].map((c) => c.textContent))"
SORTED = "[...document.querySelectorAll('.rtm-pq-batch-scroll th[aria-sort]')].map((h) => [h.textContent, h.getAttribute('aria-sort')])"
BOX = "document.getElementById('rtmPqBatchText').value"
NAMED = "(() => { const s = document.getElementById('rtmPqBatchNamed'); return s.offsetParent ? [s.selectedOptions[0].textContent, [...s.options].map((o) => o.textContent)] : null; })()"

PLAIN = """SOLUTION 1
  temp 25
  pH {pH}
  units mmol/kgw
  Na {Na}
  Cl {Na} charge
SELECTED_OUTPUT
  -reset false
  -pH true
  -saturation_indices Halite CO2(g)
END
"""


async def tab(page, name='batch'):
    await A.press(page, f'.rtm-tabs button[data-tab="{name}"]')
    await A.need(page, f"RtmUI.state.tab === '{name}'", f'the tab {name}')


async def table(page, name, text, rows):
    await A.give_files(page, '#rtmPqBatchFile', [[name, text]])
    await A.need(page, f"RtmUI.pq.batchTable && RtmUI.pq.batchTable.name === {json.dumps(name)} && RtmUI.pq.batchTable.rows.length === {rows}", 'the table')


async def batch(page, rows):
    """The batch run, and waited for to its end and until it is drawn."""
    before = await page.ev('(RtmUI.pq.batchResult || {}).at || 0')
    await A.press(page, '#rtmPqBatchGo')
    await A.need(page, f"((RtmUI.pq.batchResult || {{}}).at || 0) !== {json.dumps(before)} && !RtmUI.pq.batchRunning && !RtmUI.pq.busy", 'the end of the batch')
    await A.need(page, f"document.querySelectorAll('.rtm-pq-batch-scroll tbody tr').length === {rows}", 'the rows')


async def heading(page, name):
    """A heading of the rows' table pressed with the mouse."""
    await page.ev("document.querySelectorAll('.rtm-pq-batch-scroll th button').forEach((b) => b.removeAttribute('id'));"
                  f"[...document.querySelectorAll('.rtm-pq-batch-scroll th button')].find((b) => b.textContent === {json.dumps(name)}).id = 'underTest'")
    await A.press(page, '#underTest')


async def hover(page, plot, point, curve=0):
    """What stands under the pointer at a chart's point, a line a line."""
    await A.need(page, f"!!document.getElementById('{plot}').offsetParent && !!document.getElementById('{plot}').data", f'the chart {plot}')
    await page.ev(f"document.getElementById('{plot}').scrollIntoView({{ block: 'center' }})")
    await A.frames(page)
    # Plotly draws what stands under the pointer a little later: what stood there before goes first.
    box = f"document.querySelector('#{plot} .hovertext text.nums')"
    await page.ev(f"Plotly.Fx.unhover(document.getElementById('{plot}'))")
    await A.need(page, f'!{box}', 'nothing under the pointer')
    await page.ev(f"Plotly.Fx.hover(document.getElementById('{plot}'), [{{ curveNumber: {curve}, pointNumber: {point} }}])")
    await A.need(page, f'!!{box}', 'what stands under the pointer')
    return await page.ev(f"[...{box}.querySelectorAll('tspan.line')].map((l) => l.textContent)")


async def saved(page, press, name):
    """What a press saves as a file of that name: its text."""
    await page.ev('window.__saved.length = 0')
    await page.ev(f"document.querySelector({json.dumps(press)}).click()")
    found = f"window.__saved.find((f) => f.name.endsWith({json.dumps(name)}))"
    await A.need(page, f'!!{found}', name)
    return await page.ev(f'{found}.text')


async def part_example(page):
    """The Help's wells, taken where there is no table yet, and run."""
    await A.compiled(page)
    await tab(page)
    offer = '#rtmPqBatchTable .rtm-more'
    check('with no table yet an example is offered', await page.ev(f"document.querySelector('{offer}').textContent"), 'Take an example')
    # What a reader has written, and set, is not lost to it.
    await A.fill(page, '#rtmPqBatchText', PLAIN)
    await A.fill(page, '#rtmPqBatchSolids', 'Calcite')
    await A.key(page, 'Tab')
    await A.press(page, offer)
    await A.need(page, 'RtmUI.pq.batchTable && RtmUI.pq.batchTable.rows.length === 12', 'the example')
    page_html = open(os.path.join(HERE, '..', '..', 'rtm.html'), encoding='utf-8').read()
    wells = re.search(r'<pre data-table="wells">(.*?)</pre>', page_html, re.S).group(1).strip()
    asked = re.search(r'<pre data-batch="wells">(.*?)</pre>', page_html, re.S).group(1).strip()
    check('  taken, it is the table and the input that the Help shows', [await page.ev("[RtmUI.pq.batchTable.columns, ...RtmUI.pq.batchTable.rows].map((r) => r.join(',')).join('\\n')"), await page.ev(BOX),
                                                                       await page.ev("document.getElementById('rtmPqBatchSolids').value")], [wells, asked, ''])
    check('  said to be made up, with what to do next', await page.ev(STATUS),
          'An example: twelve made-up wells, and an input that asks how near each is to being saturated with calcite, gypsum and CO2. Press Run every row.')
    check('  all of the input is in sight in its box, and nothing is said against it', await page.ev(
        "(() => { const t = document.getElementById('rtmPqBatchText'); return [t.scrollHeight <= t.clientHeight + 1, document.getElementById('rtmPqBatchSlips').textContent]; })()"), [True, ''])
    await shot(page, 'waters-example')
    await batch(page, 12)
    check('run, each well has its row, its number and its name first', [await page.ev(HEADS), [r[:2] for r in await page.ev(ROWS)]],
          [['row', 'name', 'pct_err', 'si_Calcite', 'si_Gypsum', 'si_CO2(g)'], [[str(i + 1), n] for i, n in enumerate(l.split(',')[0] for l in wells.split('\n')[1:])]])
    # What the Help says of them: -3.5 in the first well, near 0 on the slope, a little above from the plain on; within 4 %.
    calcite = [float(r[3]) for r in await page.ev(ROWS)]
    errors = [abs(float(r[2])) for r in await page.ev(ROWS)]
    check('  and holds what the Help says of them', [round(calcite[0], 1), all(-0.5 < x < 0 for x in calcite[3:6]), all(0 < x < 0.4 for x in calcite[6:]), max(errors) < 4], [-3.5, True, True, True])
    check('  what is drawn first is the first mineral, not the gas that stands last', [await page.ev("document.getElementById('rtmPqBatchLowest').value"), await page.ev("document.getElementById('rtmPqBatchX').value")],
          ['si_Calcite', 'table:pH'])
    order = "[...document.querySelectorAll('#rtmPqBatchOut, #rtmChartPqBatch, #rtmChartPqBatchMap')].filter((e) => e.offsetParent).map((e) => e.id)"
    check('  twelve rows stand before the charts', await A.settle(page, order, ['rtmPqBatchOut', 'rtmChartPqBatch', 'rtmChartPqBatchMap']), ['rtmPqBatchOut', 'rtmChartPqBatch', 'rtmChartPqBatchMap'])
    await A.need(page, "!!document.getElementById('rtmChartPqBatchMap').data", 'the map')
    check('  and on the map each well has its name beside it', await page.ev("[...document.querySelectorAll('#rtmChartPqBatchMap .textpoint')].map((t) => t.textContent)"),
          [l.split(',')[0] for l in wells.split('\n')[1:]])
    await page.ev("document.getElementById('rtmChartPqBatchMap').scrollIntoView({ block: 'center' })")
    await shot(page, 'waters-map')
    await page.ev("document.getElementById('rtmPqBatchShow').scrollIntoView({ block: 'start' })")
    await shot(page, 'waters-run')
    # The reader's own input again.
    await A.press(page, '#rtmPqBatchBack')
    check('the input that was there before is a button away, and its settings', [await A.settle(page, BOX, PLAIN), await page.ev("document.getElementById('rtmPqBatchSolids').value")], [PLAIN, 'Calcite'])


# Two of one name, one without, one that PHREEQC refuses, and one whose name is full of what a page or a chart could take
# for marks of its own.
ODD = '6" well <b>A&B</b> å'
WELLS = 'depth,Well,Kind,pH,Na\n10,Upper,fresh,7,5\n20,Upper,fresh,7.5,6\n30,,fresh,7.2,7\n40,Lower,salt,x,8\n50,"' + ODD.replace('"', '""') + '",salt,8,900\n'


async def part_names(page):
    """A name wherever a water is spoken of."""
    await A.compiled(page)
    await tab(page)
    await table(page, 'wells.csv', WELLS, 5)
    await A.fill(page, '#rtmPqBatchText', PLAIN)
    await batch(page, 5)
    check('a column called Well has the names: in the table as they are, an empty one empty', [r[:2] for r in await page.ev(ROWS)], [['1', 'Upper'], ['2', 'Upper'], ['3', ''], ['4', 'Lower'], ['5', ODD]])
    check('  and is what the waters are named by, any other a choice away', await page.ev(NAMED), ['Well', ["the row's number", 'depth', 'Well', 'Kind', 'pH', 'Na']])
    of = "document.getElementById('rtmChartPqBatchX').data[0].customdata"
    await A.need(page, f"!!document.getElementById('rtmChartPqBatchX').data && {of}.length === 4", 'the points')
    check('under the pointer each point has its water\'s name and its row, the marks in a name as they were written', [
        (await hover(page, 'rtmChartPqBatchX', 0))[-1], (await hover(page, 'rtmChartPqBatchX', 1))[-1], (await hover(page, 'rtmChartPqBatchX', 2))[-1], (await hover(page, 'rtmChartPqBatchX', 3))[-1]],
        ['Upper, row 1', 'Upper, row 2', 'row 3', f'{ODD}, row 5'])
    check('  on the curve of how they spread too', (await hover(page, 'rtmChartPqBatch', 4))[-1], f'{ODD}, row 5')
    title = "document.getElementById('rtmPqBatchLookTitle').textContent"
    await A.press(page, '.rtm-pq-batch-scroll tbody tr:nth-child(2) .rtm-pq-batch-who button')
    check('a name pressed opens that water, and stands over what PHREEQC says of it', [await A.settle(page, title, "PHREEQC's output for Upper, row 2"), await A.until(page, f"{STATUS} === \"PHREEQC's output for Upper, row 2.\"")],
          ["PHREEQC's output for Upper, row 2", True])
    await shot(page, 'waters-look')
    # Named by another column, or by none.
    await ex(page, "const s = document.getElementById('rtmPqBatchNamed'); s.value = 'Kind'; s.dispatchEvent(new Event('change', { bubbles: true }));")
    check('named by another column: in the table, over the water that is open, under the pointer', [[r[1] for r in await page.ev(ROWS)], await page.ev(title), (await hover(page, 'rtmChartPqBatchX', 0))[-1]],
          [['fresh', 'fresh', 'fresh', 'salt', 'salt'], "PHREEQC's output for fresh, row 2", 'fresh, row 1'])
    await ex(page, "const s = document.getElementById('rtmPqBatchNamed'); s.selectedIndex = 0; s.dispatchEvent(new Event('change', { bubbles: true }));")
    check('  by the row\'s number alone', [(await page.ev(HEADS))[:2], await page.ev(title), (await hover(page, 'rtmChartPqBatchX', 0))[-1], (await page.ev(NAMED))[0]], [['row', 'pH'], "PHREEQC's output for row 2", 'row 1', "the row's number"])
    await A.goto(page)
    check('  and the choice is there at the next visit', await page.ev('RtmUI.pq.batch.named'), ' ')
    # A table that has no names, and one whose waters are called by numbers.
    await ex(page, "RtmUI.pq.batch.named = '';")
    await tab(page)
    await table(page, 'plain.csv', 'pH,Na\n7,5\n8,6\n', 2)
    await batch(page, 2)
    check('a table of numbers alone is as it was, and nothing is asked about names', [(await page.ev(HEADS))[:2], await page.ev(NAMED), (await hover(page, 'rtmChartPqBatchX', 0))[-1]], [['row', 'pH'], None, 'row 1'])
    await table(page, 'samples.csv', 'Sample,pH,Na\n1041,7,5\n1042,8,6\n', 2)
    await batch(page, 2)
    check('a number for a name is said with its heading', [(await hover(page, 'rtmChartPqBatchX', 1))[-1], [r[:2] for r in await page.ev(ROWS)]], ['Sample 1042, row 2', [['1', '1041'], ['2', '1042']]])


async def part_warned(page):
    """What PHREEQC warned of names the first water it did so for."""
    await A.compiled(page)
    await tab(page)
    await table(page, 'wells.csv', 'Well,pH,Na,extra\nUpper,7,5,\nLower,7.5,6,Zz 1\nMiddle,8,7,Zz 1\n', 3)
    await A.fill(page, '#rtmPqBatchText', PLAIN.replace('SELECTED_OUTPUT', '  {extra}\nSELECTED_OUTPUT'))
    await batch(page, 3)
    check('a warning says which water was the first', re.sub(r'^.*? In ', 'In ', await page.ev("document.getElementById('rtmPqBatchWarned').textContent"), flags=re.S).split('.')[0], 'In 2 of 3 rows, the first of them Lower, row 2')
    report = await saved(page, '[data-on-click="rtm:pqBatchReport"]', '_batch_report.html')
    check('  and so does the report', 'the first of them Lower, row 2.' in report, True)


async def part_order(page):
    """The rows put in order by a heading."""
    await A.compiled(page)
    await tab(page)
    rows = [('Hill 10', 7.0, 5), ('Hill 2', 8.0, 0), ('Hill 1', 6.5, 7), ('Dale', 7.5, 'x'), ('Hill 3', 7.0, 900)]
    await table(page, 'hills.csv', 'name,pH,Na\n' + ''.join(f'{n},{p},{na}\n' for n, p, na in rows), 5)
    await A.fill(page, '#rtmPqBatchText', PLAIN)
    await batch(page, 5)
    names = "[...document.querySelectorAll('.rtm-pq-batch-scroll tbody tr')].map((r) => r.children[1].textContent)"
    as_given = [r[0] for r in rows]
    check('the rows stand as the table has them', [await page.ev(names), await page.ev(SORTED)], [as_given, []])
    await heading(page, 'pH')
    check('a heading pressed puts them in order, the least first; the one without a number last; the same as they stood', [await page.ev(names), await page.ev(SORTED)],
          [['Hill 1', 'Hill 10', 'Hill 3', 'Hill 2', 'Dale'], [['pH', 'ascending']]])
    await heading(page, 'pH')
    check('  pressed again, the greatest first', [await page.ev(names), await page.ev(SORTED)], [['Hill 2', 'Hill 10', 'Hill 3', 'Hill 1', 'Dale'], [['pH', 'descending']]])
    await heading(page, 'pH')
    check('  and then as the table has them', [await page.ev(names), await page.ev(SORTED)], [as_given, []])
    await heading(page, 'name')
    check('by name, as a reader counts them', await page.ev(names), ['Dale', 'Hill 1', 'Hill 2', 'Hill 3', 'Hill 10'])
    await heading(page, 'si_Halite')
    check('  a water with nothing to make the mineral of, a dash, is last', [r[1:4:2] for r in await page.ev(ROWS)][-2:], [['Hill 2', '–'], ['Dale']])
    check('  and the row that is opened is the one that is pressed', [await page.ev("(() => { const r = document.querySelector('.rtm-pq-batch-scroll tbody tr'); return [r.dataset.row, r.children[0].textContent, r.children[1].textContent]; })()")],
          [['0', '1', 'Hill 10']])
    # By the keys: the heading keeps the focus as the table is drawn again.
    await page.ev("[...document.querySelectorAll('.rtm-pq-batch-scroll th button')][0].focus()")
    await A.key(page, 'Enter')
    check('Enter on a heading does the same, and the focus stays on it', [await A.settle(page, SORTED, [['row', 'ascending']]), await page.ev('document.activeElement.textContent')], [[['row', 'ascending']], 'row'])
    await shot(page, 'waters-order')
    csv = await saved(page, '#rtmPqBatchCsvItem', '.csv')
    check('a file has the rows as the table has them, whatever is shown first', [l.split(',')[1] for l in csv.strip().split('\n')[1:]], as_given)


async def part_files(page):
    """The names in what is saved."""
    await A.compiled(page)
    await tab(page)
    await table(page, 'samples.csv', 'Sample ID,pH,Na\n0041,7,5\n0042,8,6\n0043,x,7\n', 3)
    await A.fill(page, '#rtmPqBatchText', PLAIN)
    await batch(page, 3)
    csv = (await saved(page, '#rtmPqBatchCsvItem', '.csv')).strip().split('\n')
    check('the name follows the row, as the table writes it', [csv[0].split(',')[:4], [l.split(',')[:4] for l in csv[1:]]], [['row', 'Sample ID', 'pH', 'Na'], [['1', '0041', '7', '5'], ['2', '0042', '8', '6'], ['3', '0043', 'x', '7']]])
    report = await saved(page, '[data-on-click="rtm:pqBatchReport"]', '_batch_report.html')
    check('  and is in the report, where nothing is left to press', ['>0042</td>' in report, '<button' in report], [True, False])
    # An input that asks for the name itself has it once.
    await A.fill(page, '#rtmPqBatchText', PLAIN.replace('SOLUTION 1', 'SOLUTION 1 {Sample ID}'))
    await batch(page, 3)
    head = (await saved(page, '#rtmPqBatchCsvItem', '.csv')).split('\n')[0].split(',')
    check('  an input that asks for the name has it once', [head[:4], head.count('Sample ID')], [['row', 'Sample ID', 'pH', 'Na'], 1])


async def part_solids(page):
    """With solids, and with solids for each element."""
    await A.compiled(page)
    await tab(page)
    await A.press(page, '#rtmPqBatchTable .rtm-more')
    await A.need(page, '!!RtmUI.pq.batchTable', 'the example')
    asked = await page.ev(BOX)
    lowest = re.sub(r'SELECTED_OUTPUT[\s\S]*$', 'EQUILIBRIUM_PHASES 1\n    {solid}  0  10\nSELECTED_OUTPUT 1\n    -reset  false\n    -totals  Sr\nEND\n', asked)
    await A.fill(page, '#rtmPqBatchText', lowest)
    await A.fill(page, '#rtmPqBatchSolids', 'Celestite, Strontianite')
    await A.key(page, 'Tab')
    await batch(page, 12)
    got = await page.ev(ROWS)
    # As the Help has it: celestite in the two most acid wells, at 0.66 and 0.68 mmol/kgw; strontianite in the ten others, down to 0.10.
    check('the lowest of two solids, by the wells\' names: what the Help says of them', [await page.ev(HEADS), [r[1:3] for r in got][:3], {r[2] for r in got[2:]}, sorted(round(float(r[3]) * 1000, 2) for r in got[:2]), round(min(float(r[3]) for r in got) * 1000, 2)],
          [['row', 'name', 'solid', 'Sr(mol/kgw)'], [['Hill 1', 'Celestite'], ['Hill 2', 'Celestite'], ['Hill 3', 'Strontianite']], {'Strontianite'}, [0.66, 0.68], 0.1])
    await heading(page, 'solid')
    check('  in order by the solid', [[r[2] for r in await page.ev(ROWS)], await page.ev(SORTED)], [['Celestite'] * 2 + ['Strontianite'] * 10, [['solid', 'ascending']]])
    hovered = await hover(page, 'rtmChartPqBatchX', 0, 1)
    check('  under the pointer the well and its solid', hovered[-1], 'Hill 3, row 3, Strontianite')
    await A.fill(page, '#rtmPqBatchText', lowest.replace('-totals  Sr', '-totals  Sr Ba'))
    await A.fill(page, '#rtmPqBatchSolids', 'Sr: Celestite, Strontianite; Ba: Barite, Witherite')
    await A.key(page, 'Tab')
    await batch(page, 12)
    check('solids for each element: the name first there too', [await page.ev(HEADS), (await page.ev(ROWS))[11][:2]], [['row', 'name', 'Sr: solid', 'Sr(mol/kgw)', 'Ba: solid', 'Ba(mol/kgw)'], ['12', 'Shore 3']])
    await heading(page, 'Ba(mol/kgw)')
    ba = [float(r[5]) for r in await page.ev(ROWS)]
    check('  in order by an element\'s total', [ba == sorted(ba), await page.ev(SORTED)], [True, [['Ba(mol/kgw)', 'ascending']]])


async def part_many(page):
    """More waters than are shown: how they spread first, the rows after it, and the order is that of all of them."""
    await A.compiled(page)
    await tab(page)
    # The pH falls from row to row, so that the least are the last of the table.
    rows = [(f'W{i:03d}', 9 - i / 100, 5 + i % 7) for i in range(150)]
    await table(page, 'many.csv', 'name,pH,Na\n' + ''.join(f'{n},{p:.2f},{na}\n' for n, p, na in rows), 150)
    await A.fill(page, '#rtmPqBatchText', PLAIN)
    await batch(page, 100)
    order = "[...document.querySelectorAll('#rtmPqBatchOut, #rtmChartPqBatch')].map((e) => e.id)"
    note = "document.getElementById('rtmPqBatchNote').textContent"
    check('a hundred and fifty waters: how they spread comes first, and the rows after the charts', [await page.ev(order), await page.ev(note)],
          [['rtmChartPqBatch', 'rtmPqBatchOut'], '150 rows of many.csv; 3 columns of selected output; the first 100 shown, Export has every row.'])
    await heading(page, 'pH')
    check('  in order by pH the hundred shown are the least of them all', [[r[1] for r in await page.ev(ROWS)][:3], len(await page.ev(ROWS)), (await page.ev(note)).split('; ')[-1]],
          [['W149', 'W148', 'W147'], 100, 'the first 100 in this order shown, Export has every row.'])
    frame = "(() => { const f = document.querySelector('.rtm-pq-batch-scroll'); const h = f.querySelector('th').getBoundingClientRect(); return [f.scrollHeight > f.clientHeight + 200, Math.round(h.top - f.getBoundingClientRect().top)]; })()"
    await page.ev("document.querySelector('.rtm-pq-batch-scroll').scrollTop = 600")
    await A.frames(page)
    check('  they scroll in a frame of their own, the headings in sight', await page.ev(frame), [True, 0])
    await shot(page, 'waters-many')
    # A small batch after it: the rows first again.
    await A.fill(page, '#rtmPqBatchRows', '1-20')
    await A.key(page, 'Tab')
    await batch(page, 20)
    check('  twenty of them: the rows first', await page.ev(order), ['rtmPqBatchOut', 'rtmChartPqBatch'])


async def part_phone(page):
    """A narrow screen: the name stays in sight as the table is moved sideways."""
    await A.compiled(page)
    await tab(page)
    await A.press(page, '#rtmPqBatchTable .rtm-more')
    await A.need(page, '!!RtmUI.pq.batchTable', 'the example')
    asked = await page.ev(BOX)
    await A.fill(page, '#rtmPqBatchText', asked.replace('CO2(g)', 'CO2(g) Aragonite Dolomite Anhydrite Halite H2O(g)'))
    await batch(page, 12)
    where = "(() => { const f = document.querySelector('.rtm-pq-batch-scroll'); const l = f.getBoundingClientRect().left; return [f.scrollWidth > f.clientWidth, ...[...f.querySelectorAll('tbody tr:first-child td')].slice(0, 2).map((c) => Math.round(c.getBoundingClientRect().left - l))]; })()"
    before = await page.ev(where)
    await page.ev("document.querySelector('.rtm-pq-batch-scroll').scrollLeft = 200")
    await A.frames(page)
    after = await page.ev(where)
    check('the table is wider than the screen, and moved sideways the name stays at its edge', [before[0], before[1], after[1], after[2]], [True, 0, -200, 0])
    check('  nothing of the page is wider than the screen', await page.ev('document.documentElement.scrollWidth <= innerWidth'), True)
    await page.ev("document.querySelector('.rtm-pq-batch-scroll').scrollIntoView({ block: 'center' })")
    await shot(page, 'waters-phone')


part_phone.opens = dict(width=390, height=664, mobile=True)

main({'example': part_example, 'names': part_names, 'warned': part_warned, 'order': part_order, 'files': part_files, 'solids': part_solids, 'many': part_many, 'phone': part_phone})

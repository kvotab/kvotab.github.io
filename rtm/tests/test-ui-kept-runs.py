#!/usr/bin/env python3
"""rtm.html, the runs that are kept to compare with, in a real browser: one kept and drawn beside the next, with what was
done differently in it; the window Kept runs…, where each has a name, all of them stand in one table against the run on
show, and one is put back or forgotten; and that they are there the next time the page is opened, with their numbers. What
differs between two texts, and what a run is called, is test-beside.js's to prove; what the browser keeps, test-history.js's.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-kept-runs.py [part ...] [--together N]
"""
import csv
import io
import json
import math
import re

from rtm_parts import A, check, ex, main, shot

TEXT = """## Stirred glass
<SETTINGS>
MODE = batch
TEND = 10
TIME_UNIT = second

<SPECIES>
A  1.0
B  0.0

<REACTIONS>
A => B, k = 0.5

<OUTPUT>
twice = 2*[A]
"""
OTHER = """## Another glass
<SETTINGS>
MODE = batch
TEND = 5
TIME_UNIT = second

<SPECIES>
X  3.0
Y  0.0
Z  0.0

<REACTIONS>
X => 2 Y, k = 1
Y => Z, r = 3*[Y]/(1 + [Y])
"""
AT = r'kept at \d\d:\d\d(:\d\d)?( \d+)?'
OPEN = "document.getElementById('rtmKeptRuns').open"
NOTE = "document.getElementById('rtmTimeNote').textContent"
CHOICE = "[...document.getElementById('rtmBeside').options].map((o) => o.textContent)"
CHOSEN = "document.getElementById('rtmBeside').selectedOptions[0].textContent"
SAID = "document.getElementById('rtmKeptRunsSaid').textContent"
CURVES = "(document.getElementById('rtmChartTime').data || []).map((t) => [t.name, t.line.dash || 'solid', t.line.color])"
# The kept runs as the window lists them: the name given, what stands where there is none, whether it is the one beside, and its words.
LISTED = """[...document.querySelectorAll('#rtmKeptRunsList .rtm-kept-run')].map((r) => { const f = r.querySelector('input[type=text]');
  return [f.value, f.placeholder, r.querySelector('input[type=checkbox]').checked, r.querySelector('.rtm-kept-run-of').textContent.replace(/ \\d\\d:\\d\\d/, '')]; })"""
# The table: its headings, and then its rows, a part's own heading as a row of one.
TABLE = """[...document.querySelectorAll('#rtmKeptRunsTable tr')].map((r) => [...r.children].map((c) => c.textContent))"""
GREY = "[...document.querySelectorAll('#rtmKeptRunsTable td.same')].map((c) => c.textContent)"
KEPT = "RtmHistory.openStore().beside().then((all) => all.map((r) => [r.name, r.text.split('\\n')[0]]))"
NOTES = "[...document.querySelectorAll('#rtmNotices .rtm-notice')].map((n) => n.textContent.replace(/\\s+/g, ' ').trim())"


async def tab(page, name):
    await A.press(page, f'.rtm-tabs button[data-tab="{name}"]')
    await A.need(page, f"RtmUI.state.tab === '{name}'", f'the tab {name}')


async def run_of(page, text):
    await tab(page, 'model')
    await A.set_text(page, text)
    await A.compiled(page)
    await A.run(page)
    await tab(page, 'time')


async def tick(page, *names):
    """Those alone on Against time."""
    await ex(page, "document.querySelector('[data-on-click=\"rtm:clearSeries\"]').click();")
    for name in names:
        await ex(page, "document.querySelector(`#rtmSeries input[value=\"${CSS.escape(%s)}\"]`).click();" % json.dumps(name))
    await A.frames(page)


async def keep(page):
    n = await page.ev('RtmUI.state.keptRuns.length')
    await A.press(page, '#rtmKeep')
    await A.need(page, f'RtmUI.state.keptRuns.length !== {n} || RtmUI.state.keptRuns.length === 4', 'the run kept')
    return await page.ev('RtmUI.state.keptRuns.at(-1).label')


async def window(page):
    await A.press(page, '#rtmKeptRunsOpen')
    await A.need(page, OPEN, 'the window of the kept runs')
    await A.frames(page)


async def shut(page):
    await A.key(page, 'Escape')
    await A.need(page, f'!{OPEN}', 'the window shut')


async def name(page, nth, words):
    """What the nth of the list is called: typed over what is there, and taken with Enter."""
    field = f'#rtmKeptRunsList .rtm-kept-run:nth-child({nth}) input[type=text]'
    await A.press(page, field)
    await page.ev(f"document.querySelector('{field}').select()")
    if words:
        await A.typed(page, words)
    else:
        await page.ev(f"(() => {{ const f = document.querySelector('{field}'); f.value = ''; f.dispatchEvent(new Event('input', {{ bubbles: true }})); f.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()")
    await A.key(page, 'Enter')
    await A.frames(page)


async def again(page):
    """The page loaded again in its tab, and the kept runs there."""
    await page.ev('window.__old = true')
    await page.call('Page.reload', {}, session=page.sid)
    await A.need(page, '!window.__old && ' + A.WHOLE, 'the page loaded again')
    await A.need(page, "!document.getElementById('rtmKeptRunsOpen').hidden", 'the kept runs')


def without_time(rows):
    return [[re.sub(AT, 'kept', c) for c in r] for r in rows]


async def part_first(page):
    await run_of(page, TEXT)
    await tick(page, 'A', 'B')
    check('before a run is kept there is no choice of one, and no window to open',
          await page.ev("['rtmBesideWrap', 'rtmKeptRunsOpen'].map((id) => document.getElementById(id).hidden)"), [True, True])
    label = await keep(page)
    check('Keep this run: it is chosen to be drawn beside the next, called by when it was kept, and the line under Run says what to do now',
          [bool(re.fullmatch(AT, label)), await page.ev(CHOICE), await page.ev(CHOSEN), await page.ev(A.STATUS), await page.ev("document.getElementById('rtmKeptRunsOpen').hidden")],
          [True, ['nothing', label], label, 'This run is kept: change the model or its settings and run again, and it is drawn beside the next.', False])
    check('  it is not drawn beside itself', [c[0] for c in await page.ev(CURVES)], ['A', 'B'])
    await A.press(page, '#rtmKeep')
    check('  kept once more it is the same one', [await page.ev('RtmUI.state.keptRuns.length'), await page.ev(A.STATUS)], [1, f'This run is kept already: it is the run {label}.'])
    await window(page)
    check('the window says what to do for a table, where there is nothing else to set it against', [await page.ev(LISTED), await page.ev("document.getElementById('rtmKeptRunsNote').textContent"), await page.ev(TABLE),
          await page.ev("document.getElementById('rtmKeptRunsCopy').disabled")],
          [[['', label, True, 'today · Stirred glass · the run on show']], 'Change the model and run it again: what differs between the two, and what came of it, is then set side by side here.', [], True])
    await shut(page)

    was = await page.ev("[...RtmUI.state.result.states.slice(-2)]")
    await run_of(page, TEXT.replace('k = 0.5', 'k = 2').replace('B  0.0', 'B  0.25'))
    curves = await page.ev(CURVES)
    check('run again: each curve is there of the kept run too, dashed in the same colour', [[c[:2] for c in curves], [c[2] for c in curves[:2]] == [c[2] for c in curves[2:]]],
          [[['A', 'solid'], ['B', 'solid'], [f'A, {label}', 'dash'], [f'B, {label}', 'dash']], True])
    check('  and the line over the chart says what was done differently in it', await page.ev(NOTE), f'dashed, the run {label} (B: 0.0 at the start, here 0.25; A => B: k = 0.5, here 2)')
    await window(page)
    rows = await page.ev(TABLE)
    ends = [v for r in rows[-2:] for v in r[2:]]
    check('the window has the two side by side: what differs, and what the ticked curves came to at the end',
          [without_time(rows)[:6], [[r[0], float(r[1])] for r in rows[6:]][0][0], [abs(float(v) / w - 1) < 1e-3 for v, w in zip(ends, was)]],
          [[['', 'the run on show', 'kept'], ['What differs'], ['B at the start', '0.25', '0.0'], ['A => B: k', '2', '0.5'], ['At the end'], ['After', '10.0 s', '10.0 s']], 'A', [True, True]])
    check('  what is the same in both is in grey', await page.ev(GREY), ['10.0 s'])
    check('  each heading says what it is a heading of', await page.ev("[...document.querySelectorAll('#rtmKeptRunsTable th')].map((h) => h.scope)"), ['col', 'col', 'colgroup', 'row', 'row', 'colgroup', 'row', 'row', 'row'])
    await A.press(page, '#rtmKeptRunsCopy')
    await A.need(page, 'window.__clip.text !== null', 'the table on the clipboard')
    check('Copy the table: a tab between two columns, as a spreadsheet takes it', [[r.split('\t') for r in (await page.ev('window.__clip.text')).split('\n')], await page.ev(SAID)],
          [rows, 'The table is on the clipboard, for a spreadsheet or a report.'])
    await shot(page, 'kept-runs-two')
    await shut(page)
    # One of the settings column's: it goes before the text, and is what differs.
    await tab(page, 'model')
    await A.set_text(page, TEXT)
    await A.compiled(page)
    await A.fill(page, '#rtmTend', '20')
    await A.key(page, 'Tab')
    await A.run(page)
    await window(page)
    rows = without_time(await page.ev(TABLE))
    check('the time given in the settings column differs as one in the text does', rows[1:5], [['What differs'], ['Simulated time', '20.0 s', '10.0 s'], ['At the end'], ['After', '20.0 s', '10.0 s']])
    await shut(page)
    await tab(page, 'time')
    await page.ev("(() => { const s = document.getElementById('rtmBeside'); s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    check('beside it nothing: the run alone, and nothing said of another', [[c[0] for c in await page.ev(CURVES)], 'dashed' in await page.ev(NOTE)], [['A', 'B'], False])


async def part_names(page):
    await run_of(page, TEXT)
    await tick(page, 'A')
    first = await keep(page)
    await run_of(page, TEXT.replace('k = 0.5', 'k = 2'))
    second = await keep(page)
    await run_of(page, TEXT.replace('k = 0.5', 'k = 1'))
    await window(page)
    check('two kept runs, the first first, each with a name of its own from the start', [await page.ev(LISTED), first != second],
          [[['', first, False, 'today · Stirred glass'], ['', second, True, 'today · Stirred glass']], True])
    await name(page, 2, '  fast   glass ')
    check('a name typed is taken without the blanks round it: in the field, over its column, in the choice and among the curves',
          [(await page.ev(LISTED))[1][:3], (await page.ev(TABLE))[0], await page.ev(CHOICE), [c[0] for c in await page.ev(CURVES)], (await page.ev(NOTE)).endswith('dashed, the run “fast glass” (A => B: k = 2, here 1)')],
          [['fast glass', second, True], ['', 'the run on show', first, 'fast glass'], ['nothing', first, 'fast glass'], ['A', 'A, fast glass'], True])
    await name(page, 1, 'fast glass')
    check('a name that the other has gets a number', [r[0] for r in await page.ev(LISTED)], ['fast glass 2', 'fast glass'])
    await name(page, 1, 'the slow one, which is a name of far more letters than there is room for')
    long = (await page.ev(LISTED))[0][0]
    check('  and no name is longer than there is room for', [len(long) <= 40, long.startswith('the slow one, which is a name')], [True, True])
    await name(page, 1, '')
    check('  one that is emptied is called by when it was kept again', [(await page.ev(LISTED))[0][:2], (await page.ev(CHOICE))[1]], [['', first], first])
    check('  the keyboard is still in the window', await page.ev("document.getElementById('rtmKeptRuns').contains(document.activeElement)"))
    await A.press(page, '#rtmKeptRunsList .rtm-kept-run:nth-child(1) input[type=checkbox]')
    await A.frames(page)            # (The list is drawn again once the button is up.)
    check('drawn beside: the other one from now on, and that alone', [[r[2] for r in await page.ev(LISTED)], await page.ev(CHOSEN), [c[0] for c in await page.ev(CURVES)]], [[True, False], first, ['A', f'A, {first}']])
    await A.press(page, '#rtmKeptRunsList .rtm-kept-run:nth-child(1) input[type=checkbox]')
    await A.frames(page)
    check('  unticked, none', [[r[2] for r in await page.ev(LISTED)], await page.ev(CHOSEN), [c[0] for c in await page.ev(CURVES)]], [[False, False], 'nothing', ['A']])
    await A.press(page, '#rtmKeptRunsList .rtm-kept-run:nth-child(2) input[type=checkbox]')
    await shut(page)


async def part_files(page):
    """What is saved of a chart with a kept run beside has the numbers of both, each with its own times, and says what the kept run was."""
    await run_of(page, TEXT)
    await tick(page, 'A', 'twice')
    await keep(page)
    await window(page)
    await name(page, 1, 'slow, at first')
    await shut(page)
    await run_of(page, TEXT.replace('k = 0.5', 'k = 2').replace('TEND = 10', 'TEND = 4'))
    n = await page.ev('[RtmUI.state.keptRuns[0].r.n, RtmUI.state.result.n]')
    head, rows = await csv_of(page)
    check('the numbers saved of Against time have the kept run\'s to the right of this one\'s, after its own times', head,
          ['time (s)', 'A', 'twice', 'time (s), slow, at first', 'A, slow, at first', 'twice, slow, at first'])
    theirs = [[float(v) for v in r[3:]] for r in rows if r[3]]
    ours = [[float(v) for v in r[:3]] for r in rows if r[0]]
    check('  every stored time of each, and blank where the shorter of the two is over', [[len(theirs), len(ours)], len(rows), theirs[-1][0], ours[-1][0]], [n, max(n), 10, 4])
    check('  its values its own', [all(abs(a - math.exp(-0.5 * t)) < 1e-4 and abs(b - 2 * a) < 1e-12 for t, a, b in theirs), all(abs(a - math.exp(-2 * t)) < 1e-4 for t, a, b in ours)], [True, True])
    await page.ev("RtmUI.exportPane ? 0 : 0")
    await A.press(page, '.rtm-pane:not([hidden]) [popovertarget]')
    k = await page.ev('window.__saved.length')
    await A.press(page, '[data-pane="time"][data-as="xlsx"]')
    await A.need(page, f'window.__saved.length > {k}', 'the workbook')
    book = await ex(page, """
      await RtmUI.need('xlsx');
      const b = window.XLSX.read(await window.__saved.at(-1).blob.arrayBuffer(), { type: 'array' });
      const of = (s) => window.XLSX.utils.sheet_to_json(b.Sheets[s], { header: 1 });
      return { names: b.SheetNames, kept: of('kept run').slice(0, 1).concat([[of('kept run').length - 1]]), run: of('run')[0], about: of('about the run') };""")
    check('  in a workbook on a sheet of its own', [book['names'][:2], book['kept'], book['run']], [['run', 'kept run'], [['time (s), slow, at first', 'A, slow, at first', 'twice, slow, at first'], [n[0]]], ['time (s)', 'A', 'twice']])
    check('  and the sheet about the run says what was beside it', [r[1] for r in book['about'] if r[0] == 'Beside it'], ['the run “slow, at first” (TEND = 10, here 4; A => B: k = 0.5, here 2)'])
    # The report: under the figure the numbers of both, and the window's table.
    await window(page)
    seen = await page.ev(TABLE)
    await shut(page)
    await A.press(page, '.rtm-pane:not([hidden]) [popovertarget]')
    await A.press(page, '.rtm-pane:not([hidden]) [data-on-click="rtm:report"]')
    doc = "document.getElementById('rtmReportView').contentDocument"
    captions = f"[...({doc} ? {doc}.querySelectorAll('caption') : [])].map((c) => c.textContent)"
    await A.need(page, f"{captions}.some((c) => c.includes('slow, at first'))", 'the report with the kept run\'s numbers')
    said = [c for c in await page.ev(captions) if 'The numbers of Figure' in c]
    check('in a report the figure has a table for each', [re.sub(r'\d+ of \d+', 'some', re.sub(r'Table \d+', 'Table', c)) for c in said],
          ['Table. The numbers of Figure 1, some times.', 'Table. The numbers of Figure 1, of the run “slow, at first”; some times.'])
    check('  and what differs between the runs and what came of each is a part of it', await page.ev(f"[...{doc}.querySelectorAll('h2')].map((h) => h.textContent)"),
          ['The model', 'Its equations', 'Results', 'Runs side by side', 'How it was solved', 'The text of the model'])
    tables = f"[...{doc}.querySelectorAll('table')].filter((t) => t.caption && /(What differs|At the end)/.test(t.caption.textContent)).map((t) => [t.caption.textContent.replace(/^Table \\d+\\. /, ''), ...[...t.rows].map((r) => [...r.cells].map((c) => c.textContent))])"
    at = seen.index(['At the end'])
    seen = [[re.sub(r'^([\d.]+)e-(\d+)$', '\\1\u00a0×\u00a010−\\2', c) for c in row] for row in seen]
    check('    the same as in the window', [await page.ev(tables), seen[0]], [[['What differs.', ['', 'This run', *seen[0][2:]], *seen[2:at]], ['At the end.', ['', 'This run', *seen[0][2:]], *seen[at + 1:]]],
                                                                             ['', 'the run on show', 'slow, at first']])


async def csv_of(page):
    """The CSV of Against time: its headings, and its rows."""
    n = await page.ev('window.__saved.length')
    await A.press(page, '.rtm-pane:not([hidden]) [popovertarget]')
    await A.press(page, '[data-on-click="rtm:downloadCsv"]')
    await A.need(page, f'window.__saved.length > {n}', 'the file')
    head, *rows = csv.reader(io.StringIO(await page.ev('window.__saved.at(-1).text')))
    return head, rows


async def part_units(page):
    """A kept run in another unit of time and with its reactions in another order: a rate is per this run's unit of time, and
    is that of the same reaction; and what is in another unit altogether is not drawn on this one's axis."""
    two = '<SETTINGS>\nMODE = batch\nTEND = {tend}\nTIME_UNIT = {unit}\nCONC_UNIT = mol/L\n\n<SPECIES>\nA 1\nB 0\nC 0\n\n<REACTIONS>\n{lines}\n\n<OUTPUT>\nshare = {out}\n'
    await run_of(page, two.format(tend=600, unit='second', lines='B => C, k = 0.002\nA => B, k = 0.01', out='1000*[A], unit = g/m3'))
    label = await keep(page)
    await run_of(page, two.format(tend=10, unit='minute', lines='A => B, k = 0.6\nB => C, k = 0.12', out='[A], unit = kg/m3'))
    await tick(page, 'rate(1)', 'rate(2)')
    ends = "Object.fromEntries((document.getElementById('rtmChartTime').data || []).map((t) => [t.name, [t.x[0], t.y[0], t.x.at(-1), t.y.at(-1)]]))"
    await A.need(page, f"Object.keys({ends}).length === 4", 'the four curves')
    await ex(page, "for (const id of ['rtmLogT', 'rtmLogY']) { const e = document.getElementById(id); if (e.checked) e.click(); }")
    await A.frames(page, 3)
    got = await page.ev(ends)
    names = [f'A => B, rate{x}' for x in ('', f', {label}')], [f'B => C, rate{x}' for x in ('', f', {label}')]
    check('the same model in seconds and in minutes, its reactions in another order: each rate is that of its own reaction, and per minute in both',
          [sorted(got), [max(abs(a - b) for a, b in zip(got[one], got[other])) < 2e-3 for one, other in names]] if sorted(got) == sorted(sum(names, [])) else got,
          [sorted(sum(names, [])), [True, True]])
    check('  the first of them begins at 0.6 a minute', abs(got[names[0][1]][1] - 0.6) < 1e-6)
    head, rows = await csv_of(page)
    check('  and so it does in the file', [head[4], abs(float(rows[0][4]) - 0.6) < 1e-6], [f'A => B, rate (mol/L/min), {label}', True])
    await window(page)
    rows = await page.ev(TABLE)
    check('  the window has each in its own unit, by its own reaction', [[r[0], r[1].split(' ')[1], r[2].split(' ')[1]] for r in rows if 'rate' in r[0]], [['A => B, rate', 'mol/L/min', 'mol/L/s'], ['B => C, rate', 'mol/L/min', 'mol/L/s']])
    await shut(page)
    await tick(page, 'share')
    check('a quantity that the kept run has in another unit is not drawn, and the line says in which', [[c[0] for c in await page.ev(CURVES)], await page.ev(NOTE)], [['share (kg/m3)'], f'the run {label} is not beside it: its share is in g/m3'])
    await window(page)
    check('  the window has it all the same, each number with its unit', [[r[0], r[1].split(' ')[1], r[2].split(' ')[1]] for r in (await page.ev(TABLE))[-1:]], [['share', 'kg/m3', 'g/m3']])
    await shut(page)
    # What crosses an end goes by time too; and molal beside molar is told of.
    column = '<SETTINGS>\nMODE = transport\nCELLS = 10\nLENGTH = 0.1\nDIFFUSION = 1\nADVECTION = 1\nVELOCITY = {v}\nPOROSITY = 1\nLEFT = dirichlet\nRIGHT = free\nTEND = {tend}\nTIME_UNIT = {unit}\nCONC_UNIT = {conc}\n\n<SPECIES>\nT 1 D=1e-9 left=1\n\n<REACTIONS>\n'
    await run_of(page, column.format(v='1e-4', tend=600, unit='second', conc='mol/L'))
    label = await keep(page)
    await run_of(page, column.format(v='6e-3', tend=10, unit='minute', conc='mol/kgw'))
    await tick(page, 'T')
    await page.ev("(() => { const c = document.getElementById('rtmCell'); c.value = 'right'; c.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await A.need(page, f"Object.keys({ends}).length === 2", 'the two curves')
    got = await page.ev(ends)
    one, other = got['T'], got[f'T, {label}']
    check('what flows out is per minute in both', [abs(one[3] / other[3] - 1) < 1e-3, abs(one[3] - 6e-3) < 1e-5], [True, True])
    check('  and concentrations in mol/L beside mol/kgw are said to be', (await page.ev(NOTE)).endswith(', its concentrations in mol/L'))


async def part_away(page):
    texts = [TEXT.replace('k = 0.5', f'k = {k}') for k in ('0.1', '0.2', '0.3')]
    for text in texts:
        await run_of(page, text)
        await keep(page)
    await run_of(page, TEXT)
    await window(page)
    await name(page, 2, 'middle')
    await A.press(page, '#rtmKeptRunsList .rtm-kept-run:nth-child(2) .rtm-more:last-child')
    asks = "[...document.querySelectorAll('#rtmKeptRunsList .rtm-kept-run')].map((r) => r.querySelector('.rtm-more:last-child').textContent)"
    check('Forget it asks once more, by its own word, and nothing has gone', [await page.ev(asks), await page.ev('RtmUI.state.keptRuns.length')], [['Forget it', 'Forget it for good', 'Forget it'], 3])
    await A.press(page, '#rtmKeptRunsList .rtm-kept-run:nth-child(2) .rtm-more:last-child')
    await A.frames(page)
    check('  pressed again it is gone, from the list, the choice and the browser, and that is said',
          [await A.settle(page, f'{LISTED}.length', 2), len(await page.ev(CHOICE)), await A.settle(page, KEPT + '.then((all) => all.length)', 2), await page.ev(SAID)], [2, 3, 2, 'The run “middle” is forgotten.'])
    check('  the keyboard is still in the window', await page.ev("document.getElementById('rtmKeptRuns').contains(document.activeElement)"))
    await A.press(page, '#rtmKeptRunsList .rtm-kept-run:nth-child(1) .rtm-kept-run-does .rtm-more')
    await A.need(page, f'!{OPEN}', 'the window shut')
    label = await page.ev('RtmUI.state.keptRuns[0].label')
    check('Put its text back: the text of that run is in the page, the window makes way, and the line says where the other is',
          [await page.ev(A.TEXT) == texts[0], await A.until(page, f"window.__said.some((s) => s.startsWith('The text of the run {label} is back'))")], [True, True])
    await A.compiled(page)
    check('  the text that was there is among the earlier ones', await A.settle(page, "RtmHistory.openStore().versions().then((v) => v.some((x) => x.text === %s))" % json.dumps(TEXT), True))
    await window(page)
    check('  the button of the text that is in the page has nothing to do', await page.ev("[...document.querySelectorAll('#rtmKeptRunsList .rtm-kept-run')].map((r) => r.querySelector('.rtm-kept-run-does .rtm-more').disabled)"), [True, False])
    for _ in range(2):
        for _ in range(2):
            await A.press(page, '#rtmKeptRunsList .rtm-kept-run:nth-child(1) .rtm-more:last-child')
        await A.frames(page)
    check('the last of them forgotten, the window says how to keep one', [await page.ev(LISTED), await page.ev(TABLE), await page.ev("document.getElementById('rtmKeptRunsNote').textContent")],
          [[], [], 'None. Keep this run, under Run, keeps the run on show to compare with the next.'])
    await shut(page)
    check('  and the way to it and the choice are gone', await page.ev("['rtmBesideWrap', 'rtmKeptRunsOpen'].map((id) => document.getElementById(id).hidden)"), [True, True])


async def part_again(page):
    await run_of(page, TEXT)
    await tick(page, 'A', 'twice')
    first = await keep(page)
    await run_of(page, TEXT.replace('k = 0.5', 'k = 2'))
    await keep(page)
    await window(page)
    await name(page, 1, 'slow')
    await A.press(page, '#rtmKeptRunsList .rtm-kept-run:nth-child(1) input[type=checkbox]')
    await shut(page)
    await run_of(page, TEXT.replace('k = 0.5', 'k = 1'))
    was = await page.ev("RtmUI.state.keptRuns.map((k) => [k.key, k.name, k.when, k.text, [...k.r.t].join(), [...k.r.states].join()])")
    check('they are in the browser too, with their names', await A.settle(page, KEPT, [['', '## Stirred glass'], ['slow', '## Stirred glass']]), [['', '## Stirred glass'], ['slow', '## Stirred glass']])
    await A.need(page, 'RtmHistory.openStore().runs().then((r) => r.length === 1)', 'the last run kept')
    await again(page)
    now = await page.ev("RtmUI.state.keptRuns.map((k) => [k.key, k.name, k.when, k.text, [...k.r.t].join(), [...k.r.states].join()])")
    check('the page loaded again, they are there as they were, to the last digit', now == was)
    check('  the one that was beside is beside', [await page.ev(CHOSEN), await A.settle(page, f'{CURVES}.map((c) => c[0])', ['A', 'twice', 'A, slow', 'twice, slow'])], ['slow', ['A', 'twice', 'A, slow', 'twice, slow']])
    # What is worked out of a run is asked of the worker, by the run: it has another one now.
    twice = "(() => { const d = document.getElementById('rtmChartTime').data; const y = (n) => { const t = d.find((x) => x.name === n); return t && [...t.y]; }; return ['', ', slow'].map((of) => { const [a, b] = [y('A' + of), y('twice' + of)]; return !!a && !!b && a.length === b.length && a.every((v, i) => Math.abs(b[i] - 2 * v) <= 1e-9 * Math.abs(v)); }); })()"
    check('  and what is worked out of each is of its own numbers', await A.settle(page, twice, [True, True]), [True, True])
    await run_of(page, TEXT.replace('k = 0.5', 'k = 1.5'))
    check('  after a new run too', await A.settle(page, twice, [True, True]), [True, True])
    await window(page)
    check('the window has them, and says how long they stay', [[r[:3] for r in await page.ev(LISTED)], await page.ev(SAID)], [[['slow', first, True], ['', was[1][2], False]], 'They stay in this browser on this computer until you forget them.'])
    await shut(page)
    # The window of all that is kept.
    await tab(page, 'help')
    await A.press(page, '.rtm-help-keeps')
    row = "[...document.querySelectorAll('#rtmKeepsList tr')].map((r) => [...r.children].map((c) => c.textContent)).find((r) => r[0].startsWith('Runs that you keep'))"
    await A.need(page, f'!!{row}', 'their row')
    got = await page.ev(row)
    check('What is kept here… lists them, with their size, and leads to them', [got[0], bool(re.fullmatch(r'2 runs, [\d.]+ (kB|MB)', got[1])), got[2]], ['Runs that you keep to compare with', True, 'Show…'])
    await page.ev("[...document.querySelectorAll('#rtmKeepsList tr')].find((r) => r.textContent.startsWith('Runs that you keep')).querySelector('button').click()")
    check('  the one window makes way for the other', await A.settle(page, "['rtmKeeps', 'rtmKeptRuns'].map((id) => document.getElementById(id).open)", [False, True]), [False, True])


async def part_stop(page):
    """A run kept before Stop, which ends the worker: the next one counts its runs from the first again."""
    await run_of(page, TEXT)
    await tick(page, 'A')
    label = await keep(page)
    await tab(page, 'model')
    await A.set_text(page, TEXT.replace('TEND = 10', 'TEND = 10\nMAX_STEP = 1e-6'))
    await A.compiled(page)
    await A.press(page, '#rtmRun')
    await A.need(page, "!document.getElementById('rtmStop').disabled && RtmUI.state.running", 'the long run')
    await A.press(page, '#rtmStop')
    await A.need(page, '!RtmUI.state.running', 'the run stopped')
    await run_of(page, TEXT.replace('k = 0.5', 'k = 3'))
    await tick(page, 'twice')
    ends = "(() => { const y = (n) => { const t = (document.getElementById('rtmChartTime').data || []).find((x) => x.name === n); return t && t.y.length ? Number(t.y.at(-1).toPrecision(4)) : null; }; return [y('twice'), y(%s)]; })()" % json.dumps(f'twice, {label}')
    want = [float(f'{2 * math.exp(-10 * k):.4g}') for k in (3, 0.5)]
    await A.need(page, f'{ends}.every((v) => v !== null)', 'both curves')
    got = await page.ev(ends)
    check('what is worked out of a run kept before Stop is that run\'s, and not the new one\'s', [abs(g / w - 1) < 1e-2 for g, w in zip(got, want)] == [True, True] or [got, want])


async def part_fifth(page):
    await run_of(page, TEXT)
    for k in ('1', '2', '3', '4', '5'):
        await run_of(page, TEXT.replace('k = 0.5', f'k = {k}'))
        first = await page.ev('RtmUI.state.keptRuns.length ? RtmUI.state.keptRuns[0].label : null')
        await A.press(page, '#rtmKeep')
        await A.need(page, "RtmUI.state.keptRuns.at(-1).r === RtmUI.state.result", 'the run kept')
    check('a fifth kept, the first is let go, and that is said', [await page.ev("RtmUI.state.keptRuns.map((x) => /k = (.)/.exec(x.text)[1])"), await page.ev(A.STATUS)],
          [['2', '3', '4', '5'], f'This run is kept: change the model or its settings and run again, and it is drawn beside the next; the run {first} is let go, 4 runs being kept at most.'])
    stored = "RtmHistory.openStore().beside().then((all) => all.map((r) => /k = (.)/.exec(r.text)[1]))"
    check('  in the browser too', await A.settle(page, stored, ['5', '4', '3', '2']), ['5', '4', '3', '2'])
    await run_of(page, TEXT)
    await window(page)
    check('four beside the run on show, a column each', [len((await page.ev(TABLE))[0]), next(r for r in await page.ev(TABLE) if r[0] == 'A => B: k')], [6, ['A => B: k', '0.5', '2', '3', '4', '5']])
    await shot(page, 'kept-runs-four')


async def part_another(page):
    await run_of(page, TEXT)
    label = await keep(page)
    await A.give_files(page, '#rtmFile', [['another.rtm', OTHER]])
    await A.compiled(page)
    await A.run(page)
    await tab(page, 'time')
    check('a run of another model beside: nothing of it to draw, and the line says why', [any(', kept' in c[0] for c in await page.ev(CURVES)), f'the run {label} is not beside it: it has no' in await page.ev(NOTE)], [False, True])
    await window(page)
    rows = await page.ev(TABLE)
    check('  the window says that it is of another model, and the list which', [await page.ev("document.getElementById('rtmKeptRunsNote').textContent"), (await page.ev(LISTED))[0][3], without_time(rows)[0], 'What differs' in [r[0] for r in rows]],
          ['What is kept is of another model than the one in the page.', 'today · Stirred glass', ['', 'the run on show', 'kept'], False])
    await shut(page)
    await keep(page)
    await run_of(page, OTHER.replace('k = 1', 'k = 4'))
    await window(page)
    rows = without_time(await page.ev(TABLE))
    check('  beside one of the same model it has one cell for all that differs', rows[1:3], [['What differs'], ['X => 2 Y: k', '4', 'another model', '1']])


async def part_build(page):
    """Runs that another version of the page has kept: the one it can read as well is there, the other is let go, its text kept."""
    await run_of(page, TEXT)
    await keep(page)
    await A.need(page, KEPT + '.then((all) => all.length === 1)', 'the run in the browser')
    await ex(page, """
      const store = RtmHistory.openStore();
      const [run] = await store.beside();
      await store.putBeside({ ...run, id: 'beside-1', name: 'of before', build: 'another', at: run.at - 1000 });
      await store.putBeside({ ...run, id: 'beside-2', name: 'unread', build: 'another', at: run.at - 2000, text: '## Unread\\n<SPECIES>\\nA 1\\nC 2\\n' });
      await store.putBeside({ ...run, id: 'beside-3', name: 'no text at all', build: 'another', at: run.at - 3000, text: '## None\\nthis is nothing\\n' });""")
    await again(page)
    check('one that this version reads as the same model is there, with its numbers', await page.ev("RtmUI.state.keptRuns.map((k) => [k.name, k.r.n > 10, k.r.model.nspecies])"), [['of before', True, 2], ['', True, 2]])
    check('  those that it reads as another, or not at all, are not, and that is said', await page.ev(NOTES),
          ['2 runs that you kept cannot be read by this version of the page. Their texts are among the earlier versions. Earlier versions Close'])
    check('  their texts are among the earlier versions, and the runs are gone from the browser',
          [await A.settle(page, "RtmHistory.openStore().versions().then((v) => ['## Unread', '## None'].every((t) => v.some((x) => x.text.startsWith(t))))", True), await A.settle(page, KEPT + '.then((all) => all.length)', 2)], [True, 2])


async def part_unkept(page):
    """A run that the browser does not keep: it is there for the visit, and the window says so."""
    await run_of(page, TEXT)
    await page.ev("(() => { const r = RtmUI.state.result; r.padding = new Float64Array(5e6); })()")
    await keep(page)
    await window(page)
    told = "[...document.querySelectorAll('.rtm-kept-run-unkept')].map((p) => p.textContent)"
    check('one that is too large for the browser goes with the page, and the window says so', await A.settle(page, told, ['It is too large for the browser to keep: it goes when the page is closed.']), ['It is too large for the browser to keep: it goes when the page is closed.'])
    await shut(page)
    await page.ev("(() => { const put = IDBObjectStore.prototype.put; window.__put = put; IDBObjectStore.prototype.put = function (x, ...a) { if (x && String(x.id).startsWith('beside-')) throw new DOMException('No room.', 'QuotaExceededError'); return put.call(this, x, ...a); }; })()")
    await run_of(page, TEXT.replace('k = 0.5', 'k = 2'))
    await keep(page)
    await window(page)
    check('  and so does one that there is no room for', await A.settle(page, f'{told}[1]', 'The browser has no room for it: it goes when the page is closed.'), 'The browser has no room for it: it goes when the page is closed.')
    await page.ev('IDBObjectStore.prototype.put = window.__put')
    await name(page, 2, 'now with room')
    check('  written again, as it is given a name, once there is room, nothing more is said of it', [await A.settle(page, f'{told}.length', 1), await page.ev(KEPT)], [1, [['now with room', '## Stirred glass']]])


async def part_tabs(page):
    """Two tabs of one visitor: what the one keeps, the other has as its window is opened."""
    await run_of(page, TEXT)
    await keep(page)
    await A.need(page, KEPT + '.then((all) => all.length === 1)', 'the run in the browser')
    other = await page.second()
    await A.need(other, "!document.getElementById('rtmKeptRunsOpen').hidden", 'the kept run in the other tab')
    await run_of(page, TEXT.replace('k = 0.5', 'k = 2'))
    await keep(page)
    await A.need(page, KEPT + '.then((all) => all.length === 2)', 'both in the browser')
    check('kept in one tab while the other is open, it is not there yet', await other.ev('RtmUI.state.keptRuns.length'), 1)
    await window(other)
    check('  but as the window is opened there', await A.settle(other, f'{LISTED}.length', 2), 2)
    # Kept in the other after that, it is not left out for what was there before.
    await shut(other)
    await run_of(other, TEXT.replace('k = 0.5', 'k = 3'))
    await keep(other)
    check('  and what is kept there lies beside them', await A.settle(other, KEPT + '.then((all) => all.length)', 3), 3)


async def part_phone(page):
    await run_of(page, TEXT)
    for k in ('2', '3'):
        await ex(page, "document.getElementById('rtmKeep').click();")
        await run_of(page, TEXT.replace('k = 0.5', f'k = {k}'))
    await page.ev("document.getElementById('rtmKeptRunsOpen').click()")
    await A.need(page, f"{OPEN} && {TABLE}.length > 4", 'the window with its table')
    await A.frames(page, 4)
    got = await ex(page, """const d = document.getElementById('rtmKeptRuns'), b = d.getBoundingClientRect(), t = document.getElementById('rtmKeptRunsTable');
      const inside = [...d.querySelectorAll('input, button, .rtm-kept-run-of')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= b.left - 0.5 && r.right <= b.right + 0.5; });
      const f = d.querySelector('input[type=text]');
      return [b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight + 0.5, document.documentElement.scrollWidth <= innerWidth, inside,
        parseFloat(getComputedStyle(f).fontSize) >= 16, d.querySelector('.rtm-win-body').scrollWidth <= d.querySelector('.rtm-win-body').clientWidth + 1];""")
    check('on a phone the window is within the screen and all of it within the window, the names in letters that a phone does not zoom in on', got, [True] * 5)
    await shot(page, 'kept-runs-phone')
part_phone.opens = dict(width=390, height=664, mobile=True, theme='light')


main({'first': part_first, 'names': part_names, 'files': part_files, 'units': part_units, 'away': part_away, 'again': part_again, 'stop': part_stop, 'fifth': part_fifth, 'another': part_another,
      'build': part_build, 'unkept': part_unkept, 'tabs': part_tabs, 'phone': part_phone})

#!/usr/bin/env python3
"""rtm.html, PHREEQC's marks for what is not there, in a real browser: a batch over fourteen waters, two of them with no
sulphate, whose gypsum PHREEQC gives the index -999.999, and a run looked at through PHREEQC that starts with none. The
marks are in no number, curve, correlation or map of the page, a dash in its table, counted in its note, and in the files as
PHREEQC wrote them, with a word on what they are. test-pqmarks.js proves the rules, and that these are PHREEQC's marks.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-marks.py [part ...] [--together N]
"""
import csv
import io
import json

from rtm_parts import A, check, ex, main, shot

NOTE = "document.getElementById('rtmPqBatchNone').hidden ? '' : document.getElementById('rtmPqBatchNone').textContent"
STATS = "Object.fromEntries([...document.querySelectorAll('#rtmPqBatchStats tr')].map((r) => [...r.children].map((c) => c.textContent)))"
CELLS = "[...document.querySelectorAll('#rtmPqBatchOut .rtm-pq-batch-scroll tbody tr')].map((r) => [...r.children].map((c) => c.textContent))"
PLOT = "document.getElementById('%s')"
# Fourteen waters: calcium and sulphate rising together, but two of them (rows 4 and 8) with no sulphate at all.
SULPHATE = [2, 3, 4, 0, 6, 8, 12, 0, 16, 20, 22, 24, 26, 28]
TABLE = 'water,X,Y,pH,Ca,S\n' + ''.join(f'w{i + 1},{100 + 10 * i},{200 + (i * 7) % 11},7,{5 + i},{s}\n' for i, s in enumerate(SULPHATE))
MISSING = {4, 8}
INPUT = """SOLUTION 1
 units mmol/kgw
 pH {pH}
 Ca {Ca}
 S(6) {S}
SELECTED_OUTPUT 1
 -reset false
 -pH true
 -saturation_indices Gypsum
USER_PUNCH 1
 -headings sulphate
 10 PUNCH LA("SO4-2")
END
"""
SOLIDS = INPUT.replace(' -headings sulphate\n 10 PUNCH LA("SO4-2")', ' -headings index\n 10 PUNCH SI("{solid}")')


async def batch(page, table=TABLE, text=INPUT, name='waters.csv', solids=''):
    """The Batch tab with a table and an input, run; what the status line said of it."""
    await A.press(page, '.rtm-tabs button[data-tab="batch"]')
    await A.give_files(page, '#rtmPqBatchFile', [[name, table]])
    await A.need(page, "(document.getElementById('rtmPqBatchTable').textContent || '').startsWith(%s)" % json.dumps(name), 'the table')
    await A.fill(page, '#rtmPqBatchText', text)
    await A.fill(page, '#rtmPqBatchSolids', solids)
    await page.ev('document.activeElement.blur()')
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmPqBatchGo')
    done = "window.__said.slice(%d).find((s) => / run through PHREEQC |could not be run/.test(s)) || null" % since
    await A.until(page, f'!!({done})')
    return await page.ev(done)


async def choose(page, sel, value):
    await page.ev("(() => { const s = document.querySelector(%s); s.value = %s; s.dispatchEvent(new Event('change', { bubbles: true })); })()"
                  % (json.dumps(sel), json.dumps(value)))


async def saved(page, item, what):
    """A file saved by an item of the batch's Export menu, pressed: its text, what the status line says of it, and which
    of the files saved it is."""
    n = await page.ev('window.__saved.length')
    since = await page.ev('window.__said.length')
    await A.press(page, '[popovertarget="rtmExportPqBatch"]')
    await A.press(page, item)
    await A.need(page, f'window.__saved.length > {n} && window.__said.length > {since}', what)
    return await page.ev(f'window.__saved[{n}].text'), await page.ev(f'window.__said[{since}]'), n


def quantile(xs, q):
    """The type-7 quantile, as Excel's PERCENTILE.INC and NumPy give it."""
    s = sorted(xs)
    h = (len(s) - 1) * q
    i = int(h)
    return s[i] + (h - i) * (s[i + 1] - s[i]) if i + 1 < len(s) else s[i]


def four(x):
    return f'{x:.4g}'


async def part_batch(page):
    said = await batch(page)
    check('fourteen waters are run, and none is refused', (said or '')[:18], '14 of 14 rows run ')
    await choose(page, '#rtmPqBatchLowest', 'si_Gypsum')
    text, told, _ = await saved(page, '#rtmPqBatchCsvItem', 'the batch as CSV')
    rows = list(csv.DictReader(io.StringIO(text)))
    raw = [[float(r['si_Gypsum']), float(r['sulphate'])] for r in rows]
    check('the file has what PHREEQC wrote, its marks where a water has no sulphate, and the page says what they are',
          [[raw[3], raw[7]], [i + 1 for i, r in enumerate(raw) if r[0] < -90], told],
          [[[-999.999, -99.99], [-999.999, -99.99]], sorted(MISSING),
           'Saved as waters_batch.csv. -999.999 in si_Gypsum; -99.99 in sulphate: those are no numbers, but PHREEQC\'s marks for what is not there.'])
    si = [r[0] for i, r in enumerate(raw) if i + 1 not in MISSING]
    stats = await page.ev(STATS)
    check('the numbers of the spread are of the twelve waters that have an index, by independent arithmetic',
          stats, {'waters': '12', 'smallest': four(min(si)), '5th percentile': four(quantile(si, 0.05)), 'median': four(quantile(si, 0.5)),
                  '95th percentile': four(quantile(si, 0.95)), 'largest': four(max(si)), 'left out, refused or with no number': '2'})
    cells = await page.ev(CELLS)
    check('a dash in the table where there is none, a number everywhere else',
          [[r[0], r[3:]] for r in cells if '–' in r], [['4', ['–', '–']], ['8', ['–', '–']]])
    check('and under it how many, and why', await page.ev(NOTE),
          'A dash stands where a water lacks an element of the mineral, gas or species, so that PHREEQC has no number for it: '
          'Gypsum in 2 of 14 waters, sulphate in 2.')
    await shot(page, 'marks-batch')
    curve = f"(() => {{ const p = {PLOT % 'rtmChartPqBatch'}; const xs = p.data[0].x; return [xs.length, Math.min(...xs), p._fullLayout.xaxis.range[0] > -10]; }})()"
    check('the curve starts at the smallest of them, its axis with it', await A.settle(page, curve, [13, min(si), True]), [13, min(si), True])
    await choose(page, '#rtmPqBatchView', 'hist')
    bars = f"(() => {{ const p = {PLOT % 'rtmChartPqBatch'}; const b = p.data.find((t) => t.type === 'bar'); return b ? [Math.round(b.y.reduce((a, y) => a + y, 0)), Math.min(...b.x) > -10] : null; }})()"
    check('the histogram has all twelve and no bar for the marks', await A.settle(page, bars, [100, True]), [100, True])
    await choose(page, '#rtmPqBatchView', 'cdf')
    await choose(page, '#rtmPqBatchX', 'table:S')
    against = f"(() => {{ const p = {PLOT % 'rtmChartPqBatchX'}; return [p.data[0].x.length, Math.min(...p.data[0].y) > -10, document.getElementById('rtmPqBatchAgainstNote').textContent]; }})()"
    want = [12, True, '2 of 14 rows left out: no number for S or si_Gypsum.']
    check('against a column of the table: twelve points, and two said to be left out', await A.settle(page, against, want), want)
    # Calcium rises with the row, and so does the index of the twelve: a rank correlation of one, which two marks spoil.
    sens = f"(() => {{ const p = {PLOT % 'rtmChartPqBatchSens'}; const t = (p.data || []).find((d) => d.type === 'bar'); return t ? [t.x[t.y.indexOf('Ca')], document.getElementById('rtmPqBatchSensNote').textContent.slice(0, 48)] : null; }})()"
    want = [1, "Spearman's rank correlation with it over 12 rows"]
    check('what carries the spread is worked out over the twelve', await A.settle(page, sens, want), want)
    there = f"(() => {{ const p = {PLOT % 'rtmChartPqBatchMap'}; if (!p.data || !p.data.length) return null; const m = p.data[0]; return [m.x.length, Math.min(...m.marker.color) > -10]; }})()"
    check('the map has the twelve, its colours over their indices', await A.settle(page, there, [12, True]), [12, True])
    # The workbook: the numbers as they came, and a sheet that says which of them are none.
    n = (await saved(page, '#rtmExportPqBatch [data-as="xlsx"]', 'the workbook'))[2]
    book = await ex(page, """
      const XLSX = await RtmUI.need('xlsx');
      const b = window.XLSX.read(await window.__saved[%d].blob.arrayBuffer(), { type: 'array' });
      const of = (s) => window.XLSX.utils.sheet_to_json(b.Sheets[s], { header: 1 });
      return [b.SheetNames, of('batch')[4].slice(-2), of('no numbers')];""" % n)
    check('the workbook keeps the marks, with a sheet that says what they stand for', book, [
        ['batch', 'spread', 'sensitivity', 'input', 'no numbers'], [-999.999, -99.99],
        [['sheet', 'column', 'PHREEQC wrote', 'times', 'which is no number, but stands for'],
         ['batch', 'si_Gypsum', -999.999, 2, 'no such mineral, Gypsum: an element of it is missing from the water'],
         ['batch', 'sulphate', -99.99, 2, 'a mineral, a gas or a species that the water has none of']]])
    # The file opened again as the reference beside the batch: its marks are no numbers there either.
    since = await page.ev('window.__said.length')
    await A.give_files(page, '#rtmPqBatchRefFile', [['before.csv', text]])
    await A.need(page, f'window.__said.length > {since}', 'the reference')
    kept = "document.getElementById('rtmPqBatchKeptText').textContent"
    check('a batch saved and opened as the reference has twelve values, not fourteen', '12 for si_Gypsum' in await A.settle(page, kept, None, 1), True)


async def part_again(page):
    # A table of the reader's own that has the marks: what a batch gave, saved, is a table to run again.
    table = 'pH,Ca,S,si_Gypsum\n' + ''.join(f'7,{5 + i},{s},{-999.999 if not s else round(0.1 * i - 1, 4)}\n' for i, s in enumerate(SULPHATE))
    await batch(page, table, INPUT, 'again.csv')
    await choose(page, '#rtmPqBatchLowest', 'pH')
    await choose(page, '#rtmPqBatchX', 'table:si_Gypsum')
    against = f"(() => {{ const p = {PLOT % 'rtmChartPqBatchX'}; return [p.data[0].x.length, Math.min(...p.data[0].x), document.getElementById('rtmPqBatchAgainstNote').textContent]; }})()"
    want = [12, -1, '2 of 14 rows left out: no number for si_Gypsum or pH.']
    check('the marks in a table the reader opens are no numbers of its column', await A.settle(page, against, want), want)


async def part_solids(page):
    # Calcium and sulphate and no carbon: calcite has no index in any water, and must not be the lowest of the two.
    table = 'pH,Ca,S\n7,10,10\n7,12,20\n'
    said = await batch(page, table, SOLIDS, 'two.csv', 'Calcite, Gypsum')
    check('two waters are run with two solids each', (said or '').startswith('2 of 2 rows, each with 2 solids'), True)
    await choose(page, '#rtmPqBatchLowest', 'index')
    cells = await A.settle(page, "[...document.querySelectorAll('.rtm-pq-batch-solids tbody tr')].map((r) => [...r.children].map((c) => c.textContent))",
                           [['Calcite', '0 of 2 rows', '0 of 2 runs'], ['Gypsum', '2 of 2 rows', '0 of 2 runs']])
    check('the lowest of the solids is never one the water cannot have', cells,
          [['Calcite', '0 of 2 rows', '0 of 2 runs'], ['Gypsum', '2 of 2 rows', '0 of 2 runs']])


async def part_none(page):
    # No water has any of it.
    said = await batch(page, 'pH,Ca,S\n7,10,0\n7,12,0\n', INPUT.replace('USER_PUNCH 1\n -headings sulphate\n 10 PUNCH LA("SO4-2")\n', ''), 'bare.csv')
    check('two waters with no sulphate are run', (said or '')[:16], '2 of 2 rows run ')
    await choose(page, '#rtmPqBatchLowest', 'si_Gypsum')
    check('that none has the mineral is said, and there is no spread to draw',
          [await page.ev(NOTE), await page.ev("document.getElementById('rtmPqBatchSpread').hidden")],
          ['None of the 2 waters has such a mineral, Gypsum: an element of it is missing from them.', True])


# Sulphate made at a rate, from none: gypsum has no index until there is some.
MODEL = """## Sulphate from none
<SETTINGS>
MODE = batch
TEND = 100

<SPECIES>
A 1e-2
SO4-2 0
Ca+2 1e-2
Cl- 2e-2
H+ 1e-7
OH- 1e-7

<REACTIONS>
A => SO4-2, k = 0.02
"""


async def part_tab(page):
    await A.press(page, '.rtm-tabs button[data-tab="model"]')
    await A.set_text(page, MODEL)
    await A.compiled(page)
    check('the model runs', (await A.run(page))[:4], 'Done')
    await A.press(page, '.rtm-tabs button[data-tab="phreeqc"]')
    await A.fill(page, '#rtmPqPhases', 'gypsum, Gypsom')
    await page.ev('document.activeElement.blur()')
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmPqLook')
    done = "window.__said.slice(%d).find((s) => /^PHREEQC (looked|could)/.test(s)) || null" % since
    await A.until(page, f'!!({done})')
    waters = await page.ev('Math.min(100, RtmUI.state.result.n)')
    said = await page.ev("[...document.querySelectorAll('#rtmPqSummary p')].map((p) => p.textContent).filter((t) => /gypsum|gypsom|asked for/i.test(t))")
    check('a phase the database lacks is named; one the first water cannot have has a gap in its curve, and the page says so', said, [
        'phreeqc.dat has no phase called Gypsom: look at the spelling under Phases, or choose a database that has it.',
        'None of the phases asked for is over saturation in any of the waters.',
        f'1 of {waters} waters has no such mineral, Gypsum: an element of it is missing from it. Its curve has a gap there.'])
    drawn = "(() => { const p = document.getElementById('rtmChartPq'); const t = (p.data || []).filter((d) => d.yaxis === 'y2'); return t.map((d) => [d.name, d.y.every((y) => y === null || y > -20)]); })()"
    check('the curve asked for in small letters is there, under the database\'s name', await A.settle(page, drawn, [['Gypsum', True]]), [['Gypsum', True]])
    await shot(page, 'marks-tab')


async def part_phone(page):
    await batch(page)
    await choose(page, '#rtmPqBatchLowest', 'si_Gypsum')
    await page.ev("document.getElementById('rtmPqBatchNone').scrollIntoView({ block: 'center' })")
    await A.frames(page)
    wide = """(() => { const r = document.getElementById('rtmPqBatchNone').getBoundingClientRect(); return [document.documentElement.scrollWidth <= innerWidth, r.left >= 0 && r.right <= innerWidth]; })()"""
    check('on a phone the note is within the screen', await page.ev(wide), [True, True])
    await shot(page, 'marks-phone')


part_phone.opens = dict(width=390, height=664, mobile=True, theme='light')

main({'batch': part_batch, 'again': part_again, 'solids': part_solids, 'none': part_none, 'tab': part_tab, 'phone': part_phone})

#!/usr/bin/env python3
"""rtm.html, a report of a model and what came of it, in a real browser: what the window Report… offers and has ticked, what
the document says -- the text's own lists, the run's own numbers, how it was solved --, what is written over it and kept; a
text changed since, a sweep of another text, a water that is listed; the file saved, with its typeface in it, and the print;
and where there is little to report on. The rules of its tables and its page are test-report.js's to prove.

Nothing is printed or saved: the frame's print and the browser's save box are stand-ins that keep what they are handed.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-report.py [part ...] [--together N]
"""
import json
import re

from rtm_parts import A, check, ex, main, shot

COLUMN = """## Dye in a short column
# It goes in from the left, and fades.
<SETTINGS>
MODE = transport
CELLS = 20
LENGTH = 1
VELOCITY = 1e-5
DIFFUSION = 1
ADVECTION = 1
LEFT = robin
RIGHT = free
TEND = 2e5

<SPECIES>
Dye   0  D=1e-9  left=1e-3     # what is put in
Grey  0  D=1e-9

<PARAMETERS>
k1 all 1e-5

<REACTIONS>
Dye => Grey, k = k1

<DATA>
distance  Dye  at = 1e5
0.225     6e-4
0.425     5e-4
0.5       4e-4
"""
BATCH = '## Two that are one\n<SETTINGS>\nTEND = 10\n\n<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = 0.3\n'

DOC = "document.getElementById('rtmReportView').contentDocument"
SAID = "document.getElementById('rtmReportSaid').textContent"
READY = f"(() => {{ const d = {DOC}; return !!(d && d.querySelector('article h2')) && !/…$/.test({SAID}); }})()"
PARTS = ("[...document.querySelectorAll('#rtmReportParts label')].map((l) => [l.querySelector('span').firstChild.textContent, l.querySelector('input').checked,"
         " [...l.querySelectorAll('small')].map((s) => s.textContent)])")
HEADINGS = f"[...{DOC}.querySelectorAll('h2')].map((h) => h.textContent)"
CAPTIONS = f"[...{DOC}.querySelectorAll('figcaption, caption')].map((c) => c.textContent)"


def table(says):
    """A table of the document by the words its caption has: its heading, and its rows as they are read."""
    return (f"(() => {{ const t = [...{DOC}.querySelectorAll('table')].find((x) => x.caption && x.caption.textContent.includes({json.dumps(says)}));"
            " return t ? [[...t.tHead.rows[0].cells].map((c) => c.textContent), [...t.tBodies[0].rows].map((r) => [...r.cells].map((c) => c.innerHTML))] : null; })()")


def value(cell):
    """A number as the document has it, read."""
    m = re.fullmatch(r'(−?)(?:([\d.]+))?(?:\s×\s)?(?:10<sup>(−?\d+)</sup>)?', cell.replace('\u00a0', ' ').replace('&nbsp;', ' '))
    return (-1 if m[1] else 1) * float(m[2] or 1) * 10 ** float((m[3] or '0').replace('−', '-'))


async def done(page):
    """The report in the window made, and nothing more asked for: it stands still."""
    await A.need(page, READY, 'the report')
    still = 0
    while still < 4:
        await A.frames(page, 6)
        still = still + 1 if await page.ev(READY) is True else 0


async def export(page, which):
    """An entry of the Export menu of the tab one is on, pressed as a visitor does."""
    await A.press(page, '.rtm-pane:not([hidden]) .rtm-export .rtm-menu-btn')
    await A.need(page, "!!document.querySelector('.rtm-menu:popover-open')", 'the menu')
    await A.press(page, f'.rtm-menu:popover-open [{which}]')


async def report(page):
    """Report…, and the report made."""
    await export(page, 'data-on-click="rtm:report"')
    await A.need(page, "document.getElementById('rtmReport').open", 'the window')
    await done(page)


async def closed(page):
    await A.press(page, '#rtmReport .rtm-gallery-close')
    await A.need(page, "!document.getElementById('rtmReport').open", 'the window shut')


async def tick(page, part, on):
    """A part of it ticked, or not, by a press."""
    sel = f'#rtmReportParts [data-part="{part}"]'
    if await page.ev(f"document.querySelector({json.dumps(sel)}).checked") != on:
        await A.press(page, sel)
    await done(page)


async def write(page, title=None, by=None, notes=None):
    """What is written over it, as it is typed."""
    for sel, text in (('#rtmReportHeading', title), ('#rtmReportBy', by), ('#rtmReportNotes', notes)):
        if text is not None:
            await page.ev(f"(() => {{ const e = document.querySelector('{sel}'); e.value = {json.dumps(text)}; e.dispatchEvent(new Event('input', {{ bubbles: true }})); }})()")
    await A.need(page, f"{DOC}.querySelector('h1').textContent === document.getElementById('rtmReportHeading').value.trim() && {READY}", 'the report as it was written')
    await done(page)


async def ran(page, text):
    await A.set_text(page, text)
    await A.compiled(page)
    return await A.run(page)


async def part_whole(page):
    await ran(page, COLUMN)
    await report(page)
    check('what a run can have in its report, each part with what it shows; from the start what one has looked at', await page.ev(PARTS), [
        ['What the model is', True, []], ['Its species, reactions and parameters', True, []], ['Its equations', True, ['as the solver is given them, written as in a paper']], ['Against time', True, [await page.ev("RtmFigure.said(RtmUI.typedChart('time'))")]],
        ['Against distance', False, [await page.ev("RtmFigure.said(RtmUI.typedChart('profile'))")]], ['Gradient', False, [await page.ev("RtmFigure.said(RtmUI.typedChart('gradient'))")]],
        ['Fit', True, [await page.ev("RtmFigure.said(RtmUI.typedChart('fit'))")]], ['A table of numbers under each figure', True, []], ['How it was solved', True, []], ['The text of the model', True, []]])
    await tick(page, 'profile', True)
    check('the document: its title is the model\'s, its parts one after the other', [await page.ev(f"{DOC}.querySelector('h1').textContent"), await page.ev(HEADINGS)],
          ['Dye in a short column', ['The model', 'Its equations', 'Results', 'The run against what was measured', 'How it was solved', 'The text of the model']])
    says = [re.sub(r'of [\d,]+ times', 'of so many times', c) for c in await page.ev(CAPTIONS)]
    check('  a table for each list of the text, then the figures with their numbers under them, numbered', says, ['Table 1. The species.', 'Table 2. The reactions.', 'Table 3. The parameters.', 'Figure 1. Dye and Grey against time at cell 0 (0.025 m).',
          'Table 4. Every species over the run, at cell 0 (0.025 m).', 'Table 5. The numbers of Figure 1, at cell 0 (0.025 m); 11 of so many times.', 'Figure 2. Dye along the column.', 'Table 6. The numbers of Figure 2.',
          'Table 7. The numbers of Figure 2, its further columns.', 'Figure 3. The run against what was measured of Dye.', 'Table 8. How far the run is from what was measured.', 'Table 9. The numbers of Figure 3.'])
    check('  the species as the text has them', await page.ev(table('The species')),
          [['Species', 'At the start', 'At the left end', 'D (m²/s)', 'Remark'], [['Dye', '0', '10<sup>−3</sup>', '10<sup>−9</sup>', 'what is put in'], ['Grey', '0', '', '10<sup>−9</sup>', '']]])
    # The numbers under the figure against the run's own, at the times it has them for.
    head, rows = await page.ev(table('The numbers of Figure 1'))
    curves = await page.ev("RtmUI.typedChart('time').data.map((d) => ({ name: d.name, x: Array.from(d.x), y: Array.from(d.y) }))")
    unit = await page.ev("RtmUI.chartTable(document.getElementById('rtmChartTime'), RtmUI.typedChart('time')).head")
    far = 0
    for row in rows:
        t = value(row[0])
        for c, cell in zip(curves, row[1:]):
            i = min(range(len(c['x'])), key=lambda k: abs(c['x'][k] - t))
            far = max(far, abs(value(cell) - c['y'][i]) / max(abs(c['y'][i]), 1e-30) if cell != '0' else abs(c['y'][i]))
    check('  the numbers of a figure are its curves\', at times spread over it', [len(head) - 1 == len(curves), 5 < len(rows) <= 25, far < 2e-3, head[0].split(' ')[0], len(unit) > 1], [True, True, True, 'Time', True])
    check('  how it was solved is what the window about the run says', await page.ev(f"JSON.stringify([...[...{DOC}.querySelectorAll('h2')].find((h) => h.textContent === 'How it was solved').parentNode.querySelectorAll('.pairs dt, .pairs th')].map((d) => d.textContent)) === JSON.stringify(RtmUI.runRecord().map((r) => r[0]))"), True)
    check('  and its text is the whole text, line by line', await page.ev(f"[...{DOC}.querySelectorAll('ol.text li')].map((l) => l.textContent.trimEnd()).join('\\n').trimEnd() === RtmUI.state.ran.text.trimEnd()"), True)
    await shot(page, 'report-window')
    await closed(page)
    # The same from the window about the run.
    await A.press(page, '#rtmRunAboutOpen')
    await A.need(page, "document.getElementById('rtmRunAbout').open", 'the window about the run')
    await A.press(page, '#rtmRunAbout [data-on-click="rtm:aboutRunReport"]')
    await A.need(page, "document.getElementById('rtmReport').open", 'the window')
    await done(page)
    check('About this run has a button to it, and what was ticked is ticked again', [p[:2] for p in await page.ev(PARTS)][4], ['Against distance', True])


async def part_short(page):
    """A column of 2 mm: its distances are in millimetres in the report's tables as in its figures, whatever a figure is of; a file saved has metres."""
    short = COLUMN.replace('LENGTH = 1\n', 'LENGTH = 2e-3\n').replace('VELOCITY = 1e-5', 'VELOCITY = 2e-8')
    for x, y in (('0.225', '4.5e-4'), ('0.425', '8.5e-4'), ('0.5 ', '1e-3 ')):
        short = short.replace(x, y)
    await ran(page, short)
    await report(page)
    await tick(page, 'profile', True)
    seen = []
    for says in ('The numbers of Figure 2', 'The numbers of Figure 3'):
        head, rows = await page.ev(table(says))
        at = next(i for i, h in enumerate(head) if '(mm)' in h or '(m)' in h)
        seen.append([head[at], [value(row[at]) for row in rows][:3]])
    check('a column of 2 mm has its distances in millimetres in the tables of a report, whether the figure is along it or not', seen,
          [['Distance from the left-hand face (mm)', [0.05, 0.15, 0.25]], ['Distance (mm)', [0.45, 0.85, 1]]])
    await closed(page)
    await page.ev("window.__saved.length = 0")
    await page.ev("document.querySelector('[data-pane=\"fit\"][data-as=\"csv\"]').click()")
    await A.need(page, 'window.__saved.length > 0', 'the file')
    head, first = (await page.ev('window.__saved[0].text')).split('\n')[:2]
    at = head.split(',').index('distance (m)')
    check('  and the file saved from the same tab has metres', float(first.split(',')[at]), 0.00045)


async def part_written(page):
    await ran(page, BATCH)
    await report(page)
    await write(page, 'How fast A becomes B', 'A. Writer', 'Measured at 25 °C.\nThe rate is <i>theirs</i>.')
    over = f"[{DOC}.title, {DOC}.querySelector('h1').textContent, {DOC}.querySelector('.of').textContent.split(' · ')[0], {DOC}.querySelector('.notes').textContent]"
    want = ['How fast A becomes B', 'How fast A becomes B', 'A. Writer', 'Measured at 25 °C.\nThe rate is <i>theirs</i>.']
    check('a title of one\'s own, who writes, and what is to be said first', await page.ev(over), want)
    await tick(page, 'record', False)
    await tick(page, 'numbers', False)
    check('a part that is not ticked is not there', [await page.ev(HEADINGS), [c for c in await page.ev(CAPTIONS) if 'numbers of' in c]], [['The model', 'Its equations', 'Results', 'The text of the model'], []])
    await closed(page)
    # The page loaded again: what was written over a report of this model, and which parts, are as they were.
    await A.need(page, "(localStorage.getItem('kvot.rtm.settings') || JSON.stringify({ ...localStorage })).includes('How fast A becomes B')", 'the title kept')
    await A.goto(page)
    await A.compiled(page)
    await A.run(page)
    await report(page)
    check('kept for the next visit: the words, and what is ticked', [await page.ev(over), [p[0] for p in await page.ev(PARTS) if not p[1]]], [want, ['A table of numbers under each figure', 'How it was solved']])
    await closed(page)
    await ran(page, BATCH.replace('Two that are one', 'Two others'))
    await report(page)
    check('of another model the title is its own, and the writer the same', [await page.ev(f"{DOC}.querySelector('h1').textContent"), await page.ev("document.getElementById('rtmReportBy').value"), await page.ev("document.getElementById('rtmReportNotes').value")],
          ['Two others', 'A. Writer', ''])


async def part_other(page):
    await ran(page, BATCH)
    await page.ev("document.querySelector('.rtm-tabs [data-tab=\"sweep\"]').click()")
    await A.press(page, '#rtmSwGo')
    await A.need(page, "!!RtmUI.state.swResult && !RtmUI.state.swBusy", 'the sweep')
    await report(page)
    check('what a tab worked out itself has a part of its own, with how it was made', [('Sweeps', True) in [tuple(p[:2]) for p in await page.ev(PARTS)], (await page.ev(HEADINGS))[3], await page.ev(f"[...{DOC}.querySelectorAll('h3')].map((h) => h.textContent).includes('How it was made')")],
          [True, 'The runs of the sweep', True])
    await closed(page)
    # The text changed, and nothing run since: the report is of the run, and says so.
    await page.ev("document.querySelector('.rtm-tabs [data-tab=\"time\"]').click()")
    await A.set_text(page, BATCH.replace('k = 0.3', 'k = 0.6'))
    await A.compiled(page)
    await report(page)
    check('a text changed since the run: the report is of the run and its text, which it says', [re.sub(r'(today|\d+ \w+) \d\d:\d\d', 'then', await page.ev(SAID)), await page.ev("document.getElementById('rtmReportSaid').className.includes('warn')"),
          'k = 0.3' in await page.ev(f"[...{DOC}.querySelectorAll('ol.text')].map((o) => o.textContent).join(' ')")], ['This is of the run of then, of the text before it was changed.', True, True])
    await closed(page)
    await A.run(page)
    await report(page)
    sweep = [p for p in await page.ev(PARTS) if p[0] == 'Sweeps'][0]
    check('run again, the sweep is of another text than the report: it is not ticked, and why', [sweep[1], sweep[2][-1], 'The runs of the sweep' in await page.ev(HEADINGS)], [False, 'made from another text than this report is of', False])
    await tick(page, 'sweep', True)
    check('  ticked all the same, its part says it', [await page.ev(f"[...{DOC}.querySelectorAll('.wrong')].map((p) => p.textContent)"), await page.ev("RtmUI.state.report.parts.sweep")], [['This was made from another text than the one this report is of, and that text is not in it.'], None])


async def part_listed(page):
    await A.run(page)
    await page.ev("document.querySelector('.rtm-tabs [data-tab=\"composition\"]').click()")
    await A.need(page, "!!(RtmUI.CHARTS.composition.table() || {}).listed", 'the water listed')
    await report(page)
    says = [c.split('. ', 1)[1] for c in await page.ev(CAPTIONS)]
    check('a water that Composition lists is in the report as its tables', says, ['The species.', 'What is held at equilibrium.', 'Solution composition.', 'Description of solution.', 'Distribution of species.'])
    listed = await page.ev("(() => { const t = RtmUI.CHARTS.composition.table(); return t.rows.length; })()")
    check('  every species of it', len((await page.ev(table('Distribution of species')))[1]), listed)
part_listed.opens = dict(frag='#example=carbonate')


async def part_one_row(page):
    """A cell's middle, 0.42500000000000004 as it is reckoned, and 0.425 as it was measured: one place, and one row."""
    await ran(page, COLUMN)
    await page.ev("document.querySelector('.rtm-tabs [data-tab=\"profile\"]').click()")
    await page.ev("(() => { const s = document.getElementById('rtmProfileTimes'); if (s) { s.value = '1e5'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); } })()")
    await A.need(page, "(document.getElementById('rtmChartProfile').data || []).some((t) => /measured/.test(t.name || ''))", 'the measured points')
    await page.ev("window.__saved.length = 0")
    await export(page, 'data-as="csv"')
    await A.need(page, "window.__saved.length === 1", 'the CSV')
    lines = [line.split(',') for line in (await page.ev("window.__saved[0].text")).strip().split('\n')]
    first = [r[0] for r in lines[1:]]
    middle = await page.ev("RtmUI.typedChart('profile').data.flatMap((d) => Array.from(d.x)).filter((x) => Math.abs(x - 0.425) < 1e-9).map(String).filter((x, i, a) => a.indexOf(x) === i).sort()")
    check('measured in the middle of a cell, it stands in that cell\'s row, at the place as it was typed; between two, in one of its own', [middle, len(first), '0.425' in first, '0.5' in first, min(float(b) - float(a) for a, b in zip(first, first[1:])) > 0.02],
          [['0.425', '0.42500000000000004'], 21, True, True, True])
    both = [r for r in lines[1:] if r[0] == '0.425'][0]
    check('  the run\'s value and the measured one beside each other', [len([c for c in both[1:] if c]) == len(both) - 1, '0.0005' in both], [True, True])


EVIL = '</title></style><script>parent.__evil = 1</script><img src=x onerror="parent.__evil = 2">'


async def part_safe(page):
    text = (f'## {EVIL}\n# {EVIL}\n<SETTINGS>\nTEND = 10\n\n<SPECIES>\nA 1   # {EVIL}\nB 0\n\n<REACTIONS>\nA => B, k = 0.3   # {EVIL}\n')
    await ran(page, text)
    await report(page)
    await write(page, EVIL + ' "\\', EVIL, EVIL)
    seen = await page.ev(f"(() => {{ const d = {DOC}; return [window.__evil || 0, d.querySelectorAll('script').length, [...d.images].every((i) => i.src.startsWith('data:image/svg+xml')), d.querySelector('h1').textContent, d.styleSheets.length > 0]; }})()")
    check('markup in a title, a remark, a name or a comment is words: nothing of it runs, and it stands as it was written', seen, [0, 0, True, EVIL + ' "\\', True])
    check('  the style is whole: the sheet is set as every report is', await page.ev(f"[getComputedStyle({DOC}.querySelector('ol.text')).fontFamily.includes('Mono'), [...{DOC}.styleSheets].every((s) => s.cssRules.length > 0)]"), [True, True])
    await page.ev("window.__saved.length = 0")
    await A.press(page, '#rtmReportSave')
    await A.need(page, "window.__saved.length === 1", 'the page saved')
    alone = await ex(page, """const f = document.createElement('iframe'); f.srcdoc = window.__saved[0].text; document.body.append(f); await new Promise((r) => { f.onload = r; });
      const d = f.contentDocument; const got = [window.__evil || 0, d.querySelectorAll('script').length, d.querySelector('h1').textContent]; f.remove(); return got;""")
    check('  nor in the file, opened with nothing to hold it back', alone, [0, 0, EVIL + ' "\\'])


async def part_file(page):
    await ran(page, BATCH)
    await report(page)
    await page.ev("window.__saved.length = 0")
    await A.press(page, '#rtmReportSave')
    await A.need(page, "window.__saved.length === 1", 'the page saved')
    name, text = await page.ev("[window.__saved[0].name, window.__saved[0].text]")
    check('saved as a page, by the model\'s name', [name, await A.settle(page, SAID, f'Saved as {name}.')], ['two-that-are-one-report.html', 'Saved as two-that-are-one-report.html.'] if name.startswith('two-that') else [name, f'Saved as {name}.'])
    away = [u for u in re.findall(r'(?:src|href)="([^"]*)"|url\(["\']?([^"\')]+)', text) if not ''.join(u).startswith('data:')]
    check('  all of it in the one file: its figures and its typeface, and nothing fetched from anywhere', [away, text.count('@font-face') >= 2, 'SIL Open Font License' in text, len(text) < 1_500_000], [[], True, True, True])
    faces = await ex(page, """const f = document.createElement('iframe'); f.style.cssText = 'width: 800px; height: 600px'; f.srcdoc = window.__saved[0].text; document.getElementById('rtmReport').append(f);
      await new Promise((r) => { f.onload = r; }); const d = f.contentDocument; await d.fonts.ready;
      const got = [[...d.fonts].filter((x) => x.status === 'loaded').map((x) => x.family.replace(/"/g, '')).filter((x, i, a) => a.indexOf(x) === i).sort(), [...d.images].every((i) => i.complete && i.naturalWidth > 0), d.documentElement.scrollWidth <= 800]; f.remove(); return got;""")
    check('  opened by itself it has its letters and its pictures, and is no wider than its window', faces, [['IBM Plex Mono', 'IBM Plex Sans'], True, True])

    # Print: the frame's own, so that the report is printed and not the page around it.
    await page.ev("(() => { window.__printed = []; const w = document.getElementById('rtmReportView').contentWindow; w.print = () => { window.__printed.push(w.document.querySelector('h1').textContent); }; window.print = () => { window.__printed.push('the page'); }; })()")
    await A.press(page, '#rtmReportPrint')
    check('the button prints the document alone', await A.settle(page, 'window.__printed', ['Two that are one']), ['Two that are one'])
    await ex(page, "document.getElementById('rtmReportPrint').dispatchEvent(new KeyboardEvent('keydown', { key: 'p', metaKey: true, bubbles: true, cancelable: true }));")
    check('  and so does the browser\'s own command while the window is open', await A.settle(page, 'window.__printed.length', 2), 2)
    # What is typed last is in what is printed, however soon the button is pressed after it.
    await page.ev("(() => { const e = document.getElementById('rtmReportHeading'); e.value = 'Typed last'; e.dispatchEvent(new Event('input', { bubbles: true }));"
                  " const v = document.getElementById('rtmReportView'); v.addEventListener('load', () => { const w = v.contentWindow; w.print = () => { window.__printed.push(w.document.querySelector('h1').textContent); }; }); })()")
    await A.press(page, '#rtmReportPrint')
    check('  with what was typed last in it', await A.settle(page, 'window.__printed[2]', 'Typed last'), 'Typed last')
    if await page.ev("typeof CSSMarginRule === 'function'"):  # (Safari and Firefox read no foot of a sheet; they have their own)
        sheet = await page.ev(f"[...{DOC}.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => r.type === CSSRule.PAGE_RULE).map((r) => r.cssText).join(' ')")
        check('  every sheet with its title and its number at the foot', ['Typed last' in sheet, 'counter(page)' in sheet], [True, True])


async def part_little(page):
    # Nothing run.
    await A.set_text(page, BATCH)
    await A.compiled(page)
    await page.ev("RtmUI.openReport()")
    await A.need(page, "document.getElementById('rtmReport').open", 'the window')
    await done(page)
    check('before a run: the model alone, and what a run would add', [[p[0] for p in await page.ev(PARTS)], await page.ev(HEADINGS), await page.ev("document.getElementById('rtmReportNone').textContent")],
          [['What the model is', 'Its species, reactions and parameters', 'Its equations', 'The text of the model'], ['The model', 'Its equations', 'The text of the model'], 'Nothing has been run: with a run its charts can be here too, and how it was solved.'])
    await closed(page)
    # A text with a mistake in it.
    await A.set_text(page, BATCH.replace('A => B', 'A => C'))
    await A.compiled(page)
    await page.ev("RtmUI.openReport()")
    await done(page)
    check('a text that does not compile is reported as it stands, and that is said', [await page.ev(f"[...{DOC}.querySelectorAll('.wrong')].map((p) => p.textContent)"), (await page.ev(table('The reactions')))[1][0][0]], [['The text does not compile as it stands.'], 'A → C'])
    await closed(page)
    await A.set_text(page, '')
    await A.frames(page, 4)
    await page.ev("RtmUI.openReport()")
    check('of nothing there is no report', [await page.ev("document.getElementById('rtmReport').open"), await page.ev(A.STATUS)], [False, 'There is no model to report on yet.'])
    # A run with something to know of it: what the page says over its charts is said before the numbers.
    await ran(page, '## Zero order\n<SETTINGS>\nTEND = 10\n\n<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, r = k, k = 0.2\n')
    await report(page)
    check('what there is to know of a run stands first in its report', [await page.ev(f"{DOC}.querySelector('.mind').textContent.includes('A ran out at 5.00 s')"), await page.ev(f"!!({DOC}.querySelector('.mind').compareDocumentPosition({DOC}.querySelector('h2')) & Node.DOCUMENT_POSITION_FOLLOWING)")], [True, True])


async def part_phone(page):
    await ran(page, BATCH)
    await page.ev("RtmUI.openReport()")
    await done(page)
    fits = await page.ev(f"""(() => {{ const b = document.getElementById('rtmReport').getBoundingClientRect(), d = {DOC}.documentElement;
      return [b.left >= 0 && b.right <= innerWidth, document.documentElement.scrollWidth <= innerWidth, d.scrollWidth <= d.clientWidth, document.getElementById('rtmReportPrint').textContent]; }})()""")
    if not await page.ev("matchMedia('(hover: none) and (pointer: coarse)').matches"):
        check('on a small screen the window is as wide as it, and the document as wide as its frame', fits[:3], [True, True, True])
        print('      (this browser does not take itself for a phone: the rest is not tried)')
        return
    check('on a phone the window is as wide as the screen, the document as wide as its frame, and the button says what it does there', fits, [True, True, True, 'Open it to print or share'])
    # A frame cannot be printed there: the report is opened in a tab of its own, asked for at the press itself.
    await page.ev("(() => { window.__tab = null; window.open = (u) => { window.__tab = { u, location: null, close() {} }; return window.__tab; }; })()")
    await A.press(page, '#rtmReportPrint')
    await A.need(page, "!!window.__tab && !!window.__tab.location", 'the tab')
    got = await ex(page, "const t = await (await fetch(window.__tab.location)).text(); return [String(window.__tab.location).startsWith('blob:'), t.includes('<h1>Two that are one</h1>'), t.includes('@font-face')];")
    check('  it opens by itself, whole', got, [True, True, True])
    await page.ev("window.open = () => null")
    await A.press(page, '#rtmReportPrint')
    check('  where the browser lets no tab open, what to do instead', await A.settle(page, SAID, 'The browser did not let a new tab open. Save the report as a web page, and print that.'), 'The browser did not let a new tab open. Save the report as a web page, and print that.')
    await shot(page, 'report-phone')
part_phone.opens = dict(width=390, height=844, mobile=True)


main({'whole': part_whole, 'short': part_short, 'written': part_written, 'other': part_other, 'listed': part_listed, 'one_row': part_one_row, 'safe': part_safe, 'file': part_file, 'little': part_little, 'phone': part_phone})

#!/usr/bin/env python3
"""rtm.html, what is said of a run that is not one to rely on, in a real browser: a species used when it had run out, with
the rate put right by a press; a run that stopped, and where and why; a sum that does not close; the text changed since;
and the window that says how a run was made, with the same in the files saved of it. What a tab has worked out by runs of
its own -- a sweep, a fit, an uncertainty, a diagram, a look through PHREEQC -- stays while the text is changed: its files
are of its own text and settings, and the tab says so; and each time is written in the unit of the text it is of. test-account.js proves the rules; this proves that they reach the
page.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-account.py [part ...] [--together N]
"""
import base64
import hashlib
import io
import json
import re
import zipfile

from rtm_parts import A, check, main, shot

# Each notice: its tone, its words, the buttons after them, and the lines of the text its links go to.
NOTES = """[...document.querySelectorAll('#rtmNotices .rtm-notice')].map((p) => { const own = p.cloneNode(true);
  const more = [...own.querySelectorAll('.rtm-more')].map((b) => { const t = b.textContent; b.remove(); return t; });
  return [p.className.replace('rtm-notice ', ''), own.textContent.trim(), more, [...own.querySelectorAll('.rtm-line-link')].map((b) => Number(b.dataset.line))]; })"""
TONE = "document.getElementById('rtmStatus').className.replace('rtm-status', '').trim()"
ROWS = "Object.fromEntries([...document.querySelectorAll('#rtmRunAboutBody tr')].map((r) => [r.cells[0].textContent, r.cells[1].textContent]))"


def model(title, tend, species, reactions):
    return f'## {title}\n<SETTINGS>\nTEND = {tend}\n\n<SPECIES>\n{species}\n\n<REACTIONS>\n{reactions}\n'


ZERO = model('Zero order', 10, 'A 1\nB 0', 'A => B, r = k, k = 0.2   # as it was written')


async def ran(page, text, **solver):
    """A model of the page's own settings but for those named, run on Against time: what the status line says."""
    await page.ev("(() => { Object.assign(RtmUI.state.solver, { maxSteps: '500000', rtol: '1e-6', atol: '1e-20', tend: '' }, %s);"
                  " RtmUI.writeSolverControls(); })()" % json.dumps(solver))
    await A.set_text(page, text)
    await A.compiled(page)
    return await A.run(page)


async def notes_of(page):
    """What is said over the tab, once something is."""
    await A.need(page, "document.querySelectorAll('#rtmNotices .rtm-notice').length > 0", 'something said over the tab')
    return await page.ev(NOTES)


async def about(page):
    await A.press(page, '#rtmRunAboutOpen')
    await A.need(page, "document.getElementById('rtmRunAbout').open && document.querySelectorAll('#rtmRunAboutBody tr').length > 5", 'the window about the run')
    return await page.ev(ROWS)


async def part_nothing(page):
    said = await ran(page, ZERO)
    notes = await page.ev(NOTES)
    check('a species used when it had run out: when, by which line, how much was made of nothing, and why', notes,
          [['error', 'A ran out at 5.00 s, and line 10 went on using it: 1 more than there was, made of nothing. The rate of line 10 does not read [A].',
            ['Let the rate stop with it', 'About this run'], [10, 10]]])
    check('  the status line sends the reader to it, in a warning\'s tone', [said.endswith('Not all of it can be so: see what is said over the charts.'), await page.ev(TONE)], [True, 'warn'])
    await shot(page, 'account-nothing')
    # A line put in before it since: the link goes to the line as it now stands, and the press finds it there.
    await A.press(page, '.rtm-tabs button[data-tab="model"]')
    await A.select_text(page, 0, 0)
    await A.typed(page, '# A remark, a line of its own\n')
    await A.compiled(page)
    check('  the line named is the line where it stands now', [n[3] for n in await A.settle(page, NOTES, None, 0.3)], [[11, 11]])
    await A.press(page, '#rtmNotices [data-on-click="rtm:stopWith"]')
    await A.compiled(page)
    line = (await page.ev(A.TEXT)).split('\n')[10]
    check('Let the rate stop with it: the rate goes to nought with the species, and what was written beside it stays',
          [bool(re.fullmatch(r'A => B, r = \(?k\)?\*\[A\]/\(\S+ \+ \[A\]\), k = 0\.2   # as it was written', line)) or line], [True])
    said = await A.run(page)
    last = await page.ev('[...RtmUI.state.result.states.slice(-2)]')
    check('  run again: nothing is made of nothing, B ends at what A was, and nothing is said over the charts',
          [abs(last[0] + last[1] - 1) < 1e-6, last[1] > 0.99, await page.ev(NOTES), said.endswith('points kept.')], [True, True, [], True])
    await A.press(page, '.rtm-tabs button[data-tab="model"]')
    await A.undo(page)
    await A.compiled(page)
    check('  and one step of undo gives the line back', (await page.ev(A.TEXT)).split('\n')[10], 'A => B, r = k, k = 0.2   # as it was written')


async def part_stopped(page):
    said = await ran(page, model('Growth', 10, 'A 1', 'A => 2 A, r = k*[A]^2, k = 1'))
    # dA/dt = A^2 from 1 is without limit at t = 1.
    check('a run that stopped: where, how far that is, and what grew',
          bool(re.fullmatch(r'The run failed: it stopped at 1\.00 s of 10\.0 s, as A grows without limit: it has come to \d\.\d+e\+\d+, made by line 9\.', said)) or said, True)
    notes = await page.ev(NOTES)
    check('  and over the chart, that what is drawn ends there', [notes[0][0], notes[0][1][:42], notes[0][1].endswith('What is drawn ends there.'), notes[0][2], notes[0][3]],
          ['error', 'This run stopped at 1.00 s of 10.0 s: A gr', True, ['About this run'], [9]])
    rows = await about(page)
    check('  About this run says how it ended, and the solver\'s own words', [rows['How it ended'][:20], 'step size' in rows["The solver’s own words"]], ['it stopped at 1.00 s', True])
    await A.key(page, 'Escape')

    said = await ran(page, model('Division', 10, 'A 1\nB 0', 'A => B, r = k*[A]/[B], k = 1'))
    notes = await page.ev(NOTES)
    check('one that could not begin: the line, and what it divides by', [said, notes[0][:2]],
          ['The run failed: the rate of line 10 is no number where [B] is nought, as it is at the start.',
           ['error', 'The run could not begin: the rate of line 10 is no number where [B] is nought, as it is at the start.']])
    check('  the charts are still those of the run before, and are said to be', [notes[1][0], notes[1][1][:24], notes[1][2]],
          ['warn', 'This is the run of today', ['Run it as it is now', 'What has changed']])

    there = model('There and back', 1000, 'A 1\nB 0', 'A => B, k = 1\nB => A, k = 0.5')
    said = await ran(page, there, maxSteps='100')
    notes = await page.ev(NOTES)
    check('one whose steps were used up says that more take it further, and offers them',
          [bool(re.fullmatch(r'The run failed: it stopped at [\d.]+ s of 16\.7 min, as it had used up its 100 steps\. More of them take it further\.', said)) or said, notes[0][2]],
          [True, ['Allow 1,000 steps', 'About this run']])
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmNotices [data-on-click="rtm:moreSteps"]')
    said = await A.said_since(page, since)
    check('  pressed: it runs to its end, and the settings say what it was given', [said[:7], await page.ev("document.getElementById('rtmMaxSteps').value"), await page.ev(NOTES)],
          ['Done in', '1000', []])


async def part_sum(page):
    text = model('Robertson', 1e6, 'A 1\nB 0\nC 0', 'A => B, k = 0.04\n2 B => B + C, k = 3e7\nB + C => A + C, k = 1e4')
    await ran(page, text, rtol='0.99', atol='1e-2')
    notes = await page.ev(NOTES)
    total = await page.ev('RtmUI.state.result.states.slice(-3).reduce((s, v) => s + v, 0)')
    got = re.fullmatch(r'A \+ B \+ C should stay at 1 and ends at ([\d.]+)\. The run is not to be trusted: use smaller tolerances\.', notes[0][1]) if notes else None
    check('a sum that nothing in the model changes, and that changed: which, and by how much', [bool(got), got and abs(float(got.group(1)) - total) < 1e-3, notes and notes[0][2]],
          [True, True, ['Check the run', 'About this run']])
    said = await ran(page, text)
    check('  under the page\'s own tolerances it closes, and nothing is said', [said[:7], await page.ev(NOTES), (await about(page))['Balance'][:14]], ['Done in', [], 'closes: of 1 s'])


async def part_about(page):
    text = model('Zinc, a test', '1 h', 'A 1\nB 0', 'A => B, k = 1e-3')
    check('before anything is run the button cannot be pressed', await page.ev("document.getElementById('rtmRunAboutOpen').disabled"), True)
    await ran(page, text, rtol='1e-4', tend='30 min')
    rows = await about(page)
    keys = list(rows)
    check('About this run: which model and text, when and by what, what was solved, for how long, how, and how it ended', keys,
          ['Model', 'File', 'Its text, SHA-256', 'Run', 'Made by', 'What was solved', 'Simulated time', 'Method', 'Tolerances', 'Other settings', 'Steps', 'How it ended',
           'Used when it had run out', 'Balance', 'Checked'])
    check('  each as it was: the text\'s own sum, the time the settings gave and not the text\'s, the tolerances of this run',
          [rows['Model'], rows['Its text, SHA-256'], rows['What was solved'], rows['Simulated time'], rows['Method'], rows['Tolerances'], rows['Other settings'],
           rows['How it ended'], rows['Used when it had run out'], rows['Checked']],
          ['Zinc, a test', hashlib.sha256(text.encode()).hexdigest(), 'a batch: 2 species, 1 reaction with a rate, 2 equations', '30.0 min, given in the settings column',
           'NDF, the page’s own', '1e-4 relative, given in the settings column; 1e-20 absolute, given in the settings column', 'the page’s own', 'at the time asked for', 'nothing',
           'not solved again more carefully'])
    check('  the version of the page is in it', bool(re.search(r'https://kvotab\.se/rtm\.html, version \d{4}-\d\d-\d\d', rows['Made by'])) or rows['Made by'], True)
    await A.press(page, '#rtmRunAboutCopy')
    clip = await A.until(page, "typeof window.__clip.text === 'string'") and await page.ev('window.__clip.text')
    check('Copy: all of it on the clipboard, a line each', [clip.split('\n')[0], len(clip.split('\n'))], ['Model: Zinc, a test', len(keys)])
    since = await page.ev('window.__said.length')
    await A.press(page, '#rtmRunAboutCheck')
    await A.need(page, "window.__said.slice(%d).some((s) => /^Checked/.test(s))" % since, 'the check')
    rows = await about(page)
    check('Check the run, and it is in the record too, with the button gone',
          [bool(re.match(r'The run (holds|nearly holds|does not hold)', rows['Checked'])) or rows['Checked'], await page.ev("document.getElementById('rtmRunAboutCheck').hidden")], [True, True])
    await shot(page, 'account-about')


def cells_of(book, sheet):
    """The cells of a sheet as text, by row; the strings looked up where the file has a list of them."""
    names = dict(re.findall(r'<sheet [^>]*name="([^"]*)"[^>]*r:id="([^"]*)"', book.read('xl/workbook.xml').decode()))
    rels = book.read('xl/_rels/workbook.xml.rels').decode()
    target = {}
    for tag in re.findall(r'<Relationship [^>]*>', rels):
        target[re.search(r'Id="([^"]*)"', tag).group(1)] = re.search(r'Target="([^"]*)"', tag).group(1)
    xml = book.read('xl/' + target[names[sheet]].lstrip('/').removeprefix('xl/')).decode()
    shared = re.findall(r'<si>(.*?)</si>', book.read('xl/sharedStrings.xml').decode(), re.S) if 'xl/sharedStrings.xml' in book.namelist() else []
    plain = lambda s: ''.join(re.findall(r'<t[^>]*>(.*?)</t>', s, re.S)).replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>')
    out = []
    for row in re.findall(r'<row [^>]*>(.*?)</row>', xml, re.S):
        got = []
        for attrs, inner in re.findall(r'<c ([^>]*)>(.*?)</c>', row, re.S):
            v = re.search(r'<v>(.*?)</v>', inner)
            got.append(plain(shared[int(v.group(1))]) if 't="s"' in attrs and v else plain(inner) if 'inlineStr' in attrs else v.group(1) if v else '')
        out.append(got)
    return list(names), out


async def saved(page, pane, kind):
    """A tab's chart saved from its Export menu: a workbook opened, any other file's text."""
    n = await page.ev('window.__saved.length')
    await A.press(page, f'.rtm-pane[data-pane="{pane}"] [popovertarget]')
    await A.press(page, f'[data-on-click="rtm:export"][data-pane="{pane}"][data-as="{kind}"]')
    await A.need(page, f'window.__saved.length > {n}', f'the {kind} file of {pane}')
    if kind != 'xlsx':
        return await page.ev('window.__saved.at(-1).text')
    b64 = await page.ev("window.__saved.at(-1).blob.arrayBuffer().then((b) => { const u = new Uint8Array(b); let s = ''; for (const v of u) s += String.fromCharCode(v); return btoa(s); })")
    return zipfile.ZipFile(io.BytesIO(base64.b64decode(b64)))


async def part_files(page):
    await ran(page, ZERO, rtol='1e-4')
    record = await page.ev('RtmUI.runRecord().map((r) => r.map(String))')
    # Changed since: what is saved is of the run.
    await A.set_text(page, ZERO.replace('0.2', '0.4'))
    await A.compiled(page)
    sheets, rows = cells_of(await saved(page, 'time', 'xlsx'), 'about the run')
    check('the workbook has a sheet that says how the run was made, row for row what the window says',
          [r for r in rows if len(r) > 1 and [r[0], r[1]] in record], [r[:2] for r in rows if len(r) > 1 and r[0] in dict(record)])
    check('  all of it', len([r for r in rows if len(r) > 1 and [r[0], r[1]] in record]), len(record))
    text = await saved(page, 'time', 'html')
    check('the page saved of the chart says it too, and warns of what was made of nothing',
          ['About the run' in text, 'went on using it' in text, 'k = 0.2' in text, 'k = 0.4' in text], [True, True, True, False])


# A dye that fades by itself, measured four times: at 0.25 an hour with a little scatter.
DYE = model('A dye that fades', 10, 'Dye 1\nGrey 0', 'Dye => Grey, k = 0.1') + '\n<DATA>\ntime Dye cell = 0\n1 0.78\n2 0.61\n4 0.37\n8 0.13\n'
TAB = '.rtm-tabs button[data-tab="{}"]'


async def worked(page, tab, button, what):
    """A tab's own button pressed, and what it works out waited for: a new result of that name."""
    await A.press(page, TAB.format(tab))
    await page.ev(f'window.__before = RtmUI.state.{what}')
    await A.press(page, button)
    await A.need(page, f'!!RtmUI.state.{what} && RtmUI.state.{what} !== window.__before && !RtmUI.state.running', f'the answer on {tab}')


def told(book, text, k, away, head, about):
    """What a workbook says it is of: whether its model sheet is that text with one rate constant in it and not the other, how the sheet begins, and its record by name."""
    names, rows = cells_of(book, 'model')
    record = {r[0]: r[1] for r in cells_of(book, about)[1] if len(r) > 1}
    lines = [r[0] if r else '' for r in rows]
    return [names[-2:], lines[0], f'k = {k}' in '\n'.join(lines), f'k = {away}' in '\n'.join(lines), record.get('Its text, SHA-256') == hashlib.sha256(text.encode()).hexdigest()], record


async def part_sweep(page):
    first = DYE.replace('k = 0.1', 'k = 0.2')
    await ran(page, first, rtol='1e-4')
    await A.press(page, TAB.format('sweep'))
    await page.ev(A.chosen('rtmSwWhat', 'rate:Dye => Grey | k'))
    await A.fill(page, '#rtmSwValues', '0.1, 0.2, 0.3')
    await worked(page, 'sweep', '#rtmSwGo', 'swResult')
    check('a sweep, its text as it is: nothing is said over it', await page.ev(NOTES), [])

    # The text changed, the settings too, and the model run again: the sweep on its tab is still the one of before.
    second = DYE.replace('k = 0.1', 'k = 0.5')
    await ran(page, second)
    check('  the run on show is of the new text', await page.ev("RtmUI.state.ran.text.includes('k = 0.5')"))
    await A.press(page, TAB.format('sweep'))
    notes = await A.settle(page, NOTES, None, 0.5)
    check('the text changed since: said over the sweep, with what to do', [[n[0], re.sub(r'\d\d:\d\d', 'HH:MM', n[1]), n[2]] for n in notes],
          [['warn', 'These runs were made today HH:MM, from the text before it was changed.', ['Run them again', 'What has changed']]])
    await shot(page, 'account-sweep')
    got, record = told(await saved(page, 'sweep', 'xlsx'), first, '0.2', '0.5', '', 'about the runs')
    check('  its workbook has the text that the sweep was made from, and not the one in the page', got,
          [['model', 'about the runs'], 'the model text the runs were made from', True, False, True])
    check('  what was varied, how many runs there were, and the settings they were made with, which are others by now',
          [record.get('What was varied'), record.get('Runs', '')[:4], record.get('Simulated time'), record.get('Tolerances')],
          ['k of Dye => Grey: 0.1, 0.2, 0.3', '3, i', '10.0 s, TEND in the text', '1e-4 relative, given in the settings column; 1e-20 absolute, given in the settings column'])
    text = await saved(page, 'sweep', 'html')
    check('  so has the page saved of its chart', ['The model text the runs were made from' in text, 'About the runs' in text, 'k of Dye =&gt; Grey: 0.1, 0.2, 0.3' in text, 'k = 0.2' in text, 'k = 0.5' in text],
          [True, True, True, True, False])

    await A.press(page, '#rtmNotices [data-on-click="rtm:versionsOfRun"]')
    await A.need(page, "document.getElementById('rtmVersions').open && document.getElementById('rtmVersionsLook').textContent.length > 0", 'the window of what has changed')
    look = await page.ev("document.getElementById('rtmVersionsLook').textContent")
    check('What has changed: the sweep\'s text beside the one in the page', ['k = 0.2' in look, 'k = 0.5' in look], [True, True])
    await A.key(page, 'Escape')

    # The same text again but for a remark is no other text; and Run them again makes the sweep the new text's.
    await A.set_text(page, '# a remark\n' + first)
    await A.compiled(page)
    check('back at the sweep\'s own text, with a remark more, nothing is said', await A.settle(page, NOTES, []), [])
    await A.set_text(page, second)
    await A.compiled(page)
    await A.need(page, "!!document.querySelector('#rtmNotices [data-on-click=\"rtm:swGo\"]')", 'what is said over the sweep')
    await page.ev('window.__before = RtmUI.state.swResult')
    await A.press(page, '#rtmNotices [data-on-click="rtm:swGo"]')
    await A.need(page, 'RtmUI.state.swResult !== window.__before && !RtmUI.state.running', 'the sweep again')
    check('Run them again: the sweep is of the text as it is, and nothing is said', [await page.ev("RtmUI.state.swResult.asked.text.includes('k = 0.5')"), await page.ev(NOTES)], [True, []])


async def part_fit(page):
    await ran(page, DYE)
    await A.press(page, TAB.format('fit'))
    await A.need(page, "document.querySelectorAll('#rtmFitParams select').length > 0", 'what to fit')
    await page.ev("(() => { const e = document.querySelector('#rtmFitParams select'); e.value = 'rate:Dye => Grey | k'; e.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await worked(page, 'fit', '#rtmFitGo', 'fitResult')
    book = await saved(page, 'fit', 'xlsx')
    names, rows = cells_of(book, 'fitted')
    value = await page.ev('RtmUI.state.fitResult.params[0].value')
    check('a fit\'s workbook has the fitted number on a sheet of its own, from where it began, with its error and its range',
          [names, rows[0], rows[1][0], float(rows[1][1]), abs(float(rows[1][2]) - value) < 1e-9 * value, rows[1][3][:1] in '×±', float(rows[1][4]) < value < float(rows[1][5])],
          [['run', 'fitted', 'curves', 'model', 'about the fit'], ['number', 'from', 'to', 'standard error', 'about 95 % from', 'about 95 % to'], 'k of Dye => Grey', 0.1, True, True, True])
    got, record = told(book, DYE, '0.1', '0.5', '', 'about the fit')
    check('  the text it started from, what it was fitted to, and what came of it', [got, record.get('Fitted to'), record.get('What was fitted', '')[:28]],
          [[['model', 'about the fit'], 'the model text the fit started from', True, False, True], '4 points of Dye', 'k of Dye => Grey, from 0.1 t'])
    await A.press(page, '#rtmFitApply')
    await A.need(page, "!RtmUI.state.text.includes('k = 0.1')", 'the fitted number in the text')
    await A.compiled(page)
    check('the fitted number put in the model: the fit is still of this text', await A.settle(page, NOTES, []), [])
    await A.set_text(page, (await page.ev(A.TEXT)).replace('Dye 1', 'Dye 2'))
    await A.compiled(page)
    first = lambda s: re.split(r' of | today', s)[0]
    check('  something else changed: it is not', [[first(n[1]), n[2]] for n in await notes_of(page)], [['This fit was made', ['Fit again', 'What has changed']]])
    await A.press(page, '#rtmFitApply')
    await A.compiled(page)
    check('  and putting its numbers in once more does not make it so', [first(n[1]) for n in await page.ev(NOTES)], ['This fit was made'])
    await page.ev(A.chosen('rtmFitShow', 'match'))
    check('the run against what was measured is of the run on show: that is what is said there', [[first(n[1]), n[2]] for n in await page.ev(NOTES)],
          [['This is the run', ['Run it as it is now', 'What has changed']]])
    got = cells_of(await saved(page, 'fit', 'xlsx'), 'model')
    check('  and what is saved of it', [got[0][-2:], got[1][0]], [['model', 'about the run'], ['the model text the run was made with']])


async def part_others(page):
    """The uncertainty and the diagrams, as the sweep; and PHREEQC's look, which is of a run that another has taken the place of."""
    acid = lambda k: '## Vinegar\n<SETTINGS>\nTEND = 10\nACTIVITY = davies\nEQUILIBRATE = always\nCONC_UNIT = mol/kgw\n\n<SPECIES>\nCH3COOH 0.1\nCH3COO- 0\nH+ 1e-7\nOH- 1e-7\nA 1\nB 0\n\n' \
                     f'<EQUILIBRIUM>\nCH3COOH <=> CH3COO- + H+, logK = -4.76\nH2O <=> H+ + OH-, logK = -14\n\n<REACTIONS>\nA => B, k = {k}\n'
    await ran(page, acid('0.2'))
    await A.press(page, TAB.format('uncertainty'))
    await A.fill(page, '#rtmUnN', '10')
    await worked(page, 'uncertainty', '#rtmUnGo', 'unResult')
    await A.press(page, TAB.format('diagram'))
    await page.ev(A.chosen('rtmDgAt', 'end'))
    await worked(page, 'diagram', '#rtmDgGo', 'dgResult')
    await A.press(page, TAB.format('phreeqc'))
    await A.press(page, '#rtmPqLook')
    await A.need(page, "!document.getElementById('rtmPqShow').hidden && !document.getElementById('rtmPqLook').textContent.includes('Stop')", 'the look through PHREEQC', 120)
    await ran(page, acid('0.5'))
    first = lambda s: re.split(r' of | today', s)[0]
    await A.press(page, TAB.format('uncertainty'))
    check('an uncertainty: said to be of the text before', [[first(n[1]), n[2]] for n in await notes_of(page)], [['These runs were made', ['Run them again', 'What has changed']]])
    got, record = told(await saved(page, 'uncertainty', 'xlsx'), acid('0.2'), '0.2', '0.5', '', 'about the runs')
    check('  its workbook has its own text, how the numbers were drawn and the seed', [got, bool(re.match(r'10 draws by .*, seed \d+', record.get('How', ''))), 'What was drawn' in record],
          [[['model', 'about the runs'], 'the model text the runs were made from', True, False, True], True, True])
    await A.press(page, TAB.format('diagram'))
    check('a diagram of the water as the run ended: so is it', [[first(n[1]), n[2]] for n in await notes_of(page)], [['This diagram was worked out', ['Work it out again', 'What has changed']]])
    got, record = told(await saved(page, 'diagram', 'xlsx'), acid('0.2'), '0.2', '0.5', '', 'about the diagram')
    check('  its workbook too, with which water, and what was varied', [got, bool(re.match(r'the model’s own, as it ended the run of \d{4}-\d\d-\d\d \d\d:\d\d$', record.get('The water', ''))) or record.get('The water'), 'points' in record.get('Varied', '')],
          [[['model', 'about the diagram'], 'the model text the diagram was worked out from', True, False, True], True, True])
    await A.press(page, TAB.format('phreeqc'))
    check('PHREEQC\'s look is of the run before the latest', (await page.ev("document.getElementById('rtmPqStale').textContent"))[:37], 'This is the run before the latest one')
    text = await saved(page, 'phreeqc', 'html')
    check('  and its chart, saved, has that run\'s text and record, with what looked at it', ['k = 0.2' in text, 'k = 0.5' in text, 'Looked at by' in text and 'PHREEQC, with phreeqc.dat' in text], [True, False, True])


async def part_units(page):
    """The text given another unit of time, from seconds to years, with a run and a sweep of the seconds on their tabs."""
    title = lambda chart: page.ev(f"RtmUI.Plotly.asked(document.getElementById('{chart}')).layout.xaxis.title.text")
    begins = lambda book: cells_of(book, cells_of(book, 'model')[0][0])[1][0][0]
    seconds = DYE.replace('TEND = 10', 'TEND = 10\nTIME_UNIT = second')
    years = seconds.replace('second', 'year')
    own = ["document.getElementById('rtmFacts').textContent.includes('run for 10.0 a')", "document.getElementById('rtmTendUnit').textContent.startsWith('years')"]
    await ran(page, seconds)
    await A.press(page, TAB.format('sweep'))
    await page.ev(A.chosen('rtmSwWhat', 'rate:Dye => Grey | k'))
    await A.fill(page, '#rtmSwValues', '0.1, 0.2')
    await worked(page, 'sweep', '#rtmSwGo', 'swResult')
    await page.ev(A.chosen('rtmSwShow', 'time'))
    await A.press(page, TAB.format('time'))
    await A.need(page, "!!RtmUI.Plotly.asked(document.getElementById('rtmChartTime'))", 'the run drawn')

    await A.set_text(page, years)
    await A.compiled(page)
    await page.ev('RtmUI.drawAgain()')
    measured = "RtmUI.Plotly.asked(document.getElementById('rtmChartTime')).data.filter((t) => /measured/.test(t.name)).map((t) => t.x[0])"
    check('the text is in years now, and says so of itself: its facts, and the solver\'s settings', [await page.ev(e) for e in own], [True, True])
    check('  the run on show is the one in seconds still: its axis, and how it was made', [await title('rtmChartTime'), (await about(page))['Simulated time']], ['time (s)', '10.0 s, TEND in the text'])
    await A.key(page, 'Escape')
    check('  what the text has measured, at 1 year, stands where a year is on it', await page.ev(measured), [365.25 * 86400])
    check('  a file saved of it says seconds', begins(await saved(page, 'time', 'xlsx')), 'time (s)')
    # A text with a slip in it has no unit to give.
    await A.set_text(page, years.replace('Dye => Grey, k = 0.1', 'Dye => Gray, k = 0.1'))
    await A.need(page, "!RtmUI.state.compiled && !!RtmUI.state.compileError", 'a text that does not compile')
    await page.ev('RtmUI.drawAgain()')
    check('  nor does a text that does not compile change the run\'s', await title('rtmChartTime'), 'time (s)')

    await ran(page, years)
    check('run again, it is a run in years', [await title('rtmChartTime'), await page.ev(measured)], ['time (a)', [1]])
    await A.press(page, TAB.format('sweep'))
    await A.need(page, "!!RtmUI.Plotly.asked(document.getElementById('rtmChartSw'))", 'the sweep drawn')
    book = await saved(page, 'sweep', 'xlsx')
    check('  the sweep before it was one in seconds, and says so, in its file and its record too',
          [await title('rtmChartSw'), begins(book), told(book, seconds, '0.1', '0.5', '', 'about the runs')[1].get('Simulated time')], ['time (s)', 'time (s)', '10.0 s, TEND in the text'])


main({'nothing': part_nothing, 'stopped': part_stopped, 'sum': part_sum, 'about': part_about, 'files': part_files, 'sweep': part_sweep, 'fit': part_fit, 'others': part_others,
      'units': part_units})

#!/usr/bin/env python3
"""rtm.html, the list under the model text in a real browser: every mistake of a text that does not compile, and what
there is to say of one that does, each with its line and the buttons that put it right. test-checks.js proves the rules;
this proves that they reach the page, and that a press on a button is what the text then is.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-problems.py [part ...] [--together N]
"""
from rtm_parts import A, check, main, shot

LIST = "[...document.querySelectorAll('#rtmModelNote li')].map((l) => [l.className, l.querySelector('span').textContent, [...l.querySelectorAll('.rtm-fix')].map((b) => b.textContent)])"
HEAD = "document.getElementById('rtmProblemsHead').hidden ? '' : document.getElementById('rtmProblemsSaid').textContent"
MARKED = "['rtm-bad', 'rtm-odd'].map((n) => window.__markTexts(n))"
TEXT = "document.getElementById('rtmText').value"
# Where the keyboard and the marking are: the tab, whether the text has the keyboard, and what is marked in it.
AT = """(() => { const ta = document.getElementById('rtmText');
  return [RtmUI.state.tab, document.activeElement === ta, ta.value.slice(ta.selectionStart, ta.selectionEnd)]; })()"""
WRONG = ('<SETTINGS>\nMODE = batch\nTEND = 10\n\n<SPECIES>\nA 1\nB 0,5\n\n<REACTIONS>\nA => B, K = 0.2\nBx => B, k = 0.1\n')
ODD = ('<SETTINGS>\nMODE = batch\nTEND = 10\n\n<SPECIES>\nCa2+ 1e-3\nCO2 1e-3\nHCO3- 0\nH+ 1e-7\nA 1\nB 0\n\n'
       '<EQUILIBRIUM>\nCO2 <=> H+ + HCO3-, logK = -6.35\n\n<REACTIONS>\nA => B, k = 1\n')


async def part_wrong(page):
    await A.press(page, '.rtm-tabs button[data-tab="model"]')
    await A.set_text(page, WRONG)
    status = await A.compiled(page)
    check('a text with three mistakes has all three under it, each on its line, with a button for each way to put it right',
          await page.ev(LIST), [
              ['error', 'Line 7: 0,5 has a decimal comma: a number is written with a point, 0.5.', ['Change to 0.5']],
              ['error', 'Line 10: The constant of a reaction is written k = …, not K = ….', ['Change K to k']],
              ['error', 'Line 11: Bx is not in <SPECIES>, where each species has a line.', ['Add Bx to <SPECIES>']]])
    check('  counted over the list, the first of them in the status line, and the places underlined in the text',
          [await page.ev(HEAD), status[:38], await page.ev(MARKED)],
          ['3 mistakes', 'The model does not compile: Line 7: 0,', [['0,5', 'K', 'Bx'], []]])
    await A.press(page, '#rtmModelNote .rtm-fix')
    await A.compiled(page)
    check('one put right by its button is right in the text, marked there, and gone from the list',
          [(await page.ev(TEXT)).split('\n')[6], await page.ev(AT), await page.ev(HEAD)], ['B 0.5', ['model', True, '0.5'], '2 mistakes'])
    await A.undo(page)
    await A.compiled(page)
    check('  and one step of undo takes it back', [await page.ev(TEXT) == WRONG, await page.ev(HEAD)], [True, '3 mistakes'])
    await page.ev("document.getElementById('rtmText').setSelectionRange(0, 0)")
    seen = []
    for mods in (0, 0, 0, 0, A.SHIFT):
        await A.key(page, 'F8', mods)
        seen.append(await page.ev(AT))
    lines = ['B 0,5', 'A => B, K = 0.2', 'Bx => B, k = 0.1']
    check('F8 goes from one to the next and round again, Shift+F8 back', [s[2] for s in seen], [*lines, lines[0], lines[2]])
    # Typed on a line: it is no longer what was said of it, and the rest are marked still.
    await page.ev("document.getElementById('rtmText').setSelectionRange(0, 0)")
    await A.key(page, 'F8')
    await caret(page, 7)
    await A.typed(page, '1')
    check('a line written on loses its mark until the text has been read again', await A.settle(page, MARKED, [['K', 'Bx'], []]), [['K', 'Bx'], []])
    await A.compiled(page)
    await A.press(page, '.rtm-tabs button[data-tab="time"]')
    await A.press(page, '#rtmRun')
    check('Run on a text that does not compile goes to its first mistake', await A.settle(page, AT, ['model', True, 'B 0,51']), ['model', True, 'B 0,51'])


async def part_pasted(page):
    """A table of measured values copied out of a Swedish spreadsheet, pasted under <DATA> as it is."""
    model = '<SETTINGS>\nMODE = batch\nTIME_UNIT = hour\nTEND = 12\n\n<SPECIES>\nDye 1\nGrey 0\n\n<REACTIONS>\nDye => Grey, k = 0.2\n\n<DATA>\n'
    await A.press(page, '.rtm-tabs button[data-tab="model"]')
    await A.set_text(page, model)
    await A.compiled(page)
    # (A browser that pastes makes every end of line \n first; Safari's insertText, which stands in for it here, would not.)
    await page.ev("(() => { const t = document.getElementById('rtmText'); t.focus(); t.setSelectionRange(t.value.length, t.value.length);"
                  " document.execCommand('insertText', false, 'Tid (h)\\tDye (mol/l)\\tGrey\\n0,5\\t0,95\\t\\n2\\t\\t0,33\\n12\\t0,08\\t0,9\\n'); })()")
    await A.compiled(page)
    got = await page.ev(LIST)
    check('a table out of a spreadsheet, pasted as it is: each thing that is written otherwise is told of, and the first has a button for them all', [[r[1].split(': ')[0], len(r[2])] for r in got] + [got[0][2]],
          [['Line 14', 2], ['Line 14', 1], ['Line 14', 1], ['Line 15', 2], ['Line 15', 2], ['Change to time', 'Put the whole table right']])
    await A.press(page, '#rtmModelNote li:first-child .rtm-fix:nth-of-type(2)')
    status = await A.compiled(page)
    check('  one press puts the whole table right', [(await page.ev(TEXT))[len(model):], status[:9]], ['time\tDye\tGrey\n0.5\t0.95\t-\n2\t-\t0.33\n12\t0.08\t0.9\n', 'Compiled:'])
    await A.undo(page)
    check('  and one step of undo takes it back', (await page.ev(TEXT))[len(model):].split('\n')[0], 'Tid (h)\tDye (mol/l)\tGrey')
    await A.press(page, '#rtmModelNote li:first-child .rtm-fix:nth-of-type(2)')
    await A.compiled(page)
    await A.press(page, '.rtm-tabs button[data-tab="time"]')
    await A.run(page)
    points = "(document.getElementById('rtmChartTime').data || []).filter((d) => d.mode === 'markers').map((d) => [Array.from(d.x), Array.from(d.y)])"
    want = [[[0.5, 12], [0.95, 0.08]], [[2, 12], [0.33, 0.9]]]
    check('  run, what was measured stands beside the curves', await A.settle(page, points, want), want)


async def part_odd(page):
    await A.press(page, '.rtm-tabs button[data-tab="model"]')
    await A.set_text(page, ODD)
    status = await A.compiled(page)
    rows = await page.ev(LIST)
    check('what may not have been meant is listed the same way under a text that compiles, in a warning\'s tone',
          [[r[0], r[1][:24], r[2]] for r in rows], [
              ['warn', 'Line 6: Ca2+ is read as ', ['Change to Ca+2 everywhere']],
              ['warn', 'Line 14: The relation in', ['EQUILIBRATE = 1', 'EQUILIBRATE = always']]])
    check('  the text can be run all the same', [status[:9], 'Ready to run' in status, await page.ev(HEAD), await page.ev(MARKED)],
          ['Compiled:', True, '2 things to look at', [[], ['Ca2+', 'CO2 <=> H+ + HCO3-, logK = -6.35']]])
    await A.press(page, '#rtmModelNote li:nth-child(2) .rtm-fix')
    await A.compiled(page)
    check('a setting that was missing is written after the others', (await page.ev(TEXT)).split('\n')[:5], ['<SETTINGS>', 'MODE = batch', 'TEND = 10', 'EQUILIBRATE = 1', ''])
    await A.press(page, '#rtmModelNote .rtm-fix')
    await A.compiled(page)
    check('a name is changed wherever it stands, and nothing is left to say', [await page.ev(TEXT), await page.ev("document.getElementById('rtmProblems').hidden")],
          [ODD.replace('Ca2+', 'Ca+2').replace('TEND = 10\n', 'TEND = 10\nEQUILIBRATE = 1\n'), True])
    # The text changed under the button.
    await A.set_text(page, WRONG)
    await A.compiled(page)
    await page.ev("""(() => { const ta = document.getElementById('rtmText'); ta.value = ta.value.replace('B 0,5', 'B 7'); document.querySelector('#rtmModelNote .rtm-fix').click(); })()""")
    check('a button whose line has changed since puts nothing in, and says so', [(await page.ev(TEXT)).split('\n')[6], (await page.ev("window.__said.join(' ')")).count('nothing was put in')], ['B 7', 1])


CHARGES = ('<SETTINGS>\nMODE = batch\nTEND = 10\n\n<SPECIES>\nCa2+ 1e-3\nCO32- 1e-3\nCO2 1e-3\nHCO3- 0\nH+ 1e-7\nCaCO3 0\n\n'
           '<EQUILIBRIUM>\nCO2 <=> H+ + HCO3-, logK = -6.35\nHCO3- <=> H+ + CO32-, logK = -10.33, kf = 1e3\n\n'
           '<REACTIONS>\nCa2+ + CO32- => CaCO3, k = 1\n')
USES = "document.getElementById('rtmUses').textContent"
FACTS = "[...document.querySelectorAll('#rtmFacts p')].map((p) => p.textContent)"


async def caret(page, line, column=None):
    """The cursor so many letters into a line, or at its end: not by the End key, which on a Mac moves no cursor in Safari."""
    await page.ev("""((line, column) => { const ta = document.getElementById('rtmText'); const lines = ta.value.split('\\n');
      const at = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0) + (column === null ? lines[line - 1].length : column);
      ta.focus(); ta.setSelectionRange(at, at); })(%d, %s)""" % (line, 'null' if column is None else column))


async def part_names(page):
    await A.press(page, '.rtm-tabs button[data-tab="model"]')
    await A.set_text(page, CHARGES)
    await A.compiled(page)
    said = []
    for line, start in ((7, 'CO32- rename'), (9, 'HCO3- rename'), (8, 'CO2 rename')):
        await caret(page, line, 1)
        await A.settle(page, f"{USES}.startsWith('{start}')", True)
        said.append((await page.ev(USES)).split(' · ')[0])
    check('the line under the text says what the name the cursor is on is read as', said,
          ['CO32- rename… — 1 C, 32 O, charge -1', 'HCO3- rename… — 1 H, 1 C, 3 O, charge -1', 'CO2 rename… — 1 C, 2 O, no charge'])
    # A z= put on the line the name stands on.
    await caret(page, 7)
    await A.typed(page, ' z=-2')
    await caret(page, 7, 1)
    check('  and again when a z= is written on its line', await A.settle(page, USES + ".split(' · ')[0]", 'CO32- rename… — 1 C, 32 O, charge -2 by its z='),
          'CO32- rename… — 1 C, 32 O, charge -2 by its z=')
    await A.set_text(page, CHARGES)
    await A.compiled(page)
    drawn = "[RtmUI.state.picked.filter((s) => /^C/.test(s)), RtmUI.state.profileSpecies]"
    await page.ev("RtmUI.state.picked = ['Ca2+', 'CO32-', 'CO2']; RtmUI.state.profileSpecies = 'CO32-'")
    await A.press(page, '#rtmModelNote li:first-child .rtm-fix:nth-of-type(2)')
    status = await A.compiled(page)
    right = CHARGES.replace('Ca2+', 'Ca+2').replace('CO32-', 'CO3-2')
    check('one button changes every charge, in the species, the relations and the reactions, and what the charts show of them follows',
          [await page.ev(TEXT) == right, 'Ca2+ is Ca+2 and CO32- is CO3-2, at 5 places on 4 lines.' in status, await page.ev(drawn)],
          [True, True, [['Ca+2', 'CO3-2', 'CO2'], 'CO3-2']])
    await A.undo(page)
    status = await A.compiled(page)
    check('  one step back takes all of it back', [await page.ev(TEXT) == CHARGES, 'The renaming of Ca2+ and CO32- was taken back.' in status, await page.ev(drawn)],
          [True, True, [['Ca2+', 'CO32-', 'CO2'], 'CO32-']])


async def part_facts(page):
    await A.press(page, '.rtm-tabs button[data-tab="model"]')
    said = []
    kf = CHARGES.replace('CO32-', 'CO3-2').replace('Ca2+', 'Ca+2')
    for text in (kf.replace(', kf = 1e3', ''), kf, kf.replace('TEND = 10', 'TEND = 10\nEQUILIBRATE = 1')):
        await A.set_text(page, text)
        await A.compiled(page)
        said.append([f for f in await page.ev(FACTS) if 'relation' in f])
    check('the panel says which relations are in force: none of them, the one with a kf, all of them', said, [
        ['2 relations written, not in force: EQUILIBRATE is 0.'],
        ['1 relation at equilibrium, by the kf on its line, and 1 written, not in force: EQUILIBRATE is 0.', 'The relations hold between concentrations: no activity coefficients.'],
        ['2 relations at equilibrium, which conserve 2 totals.', 'The relations hold between concentrations: no activity coefficients.']])


LINES = ('<SETTINGS>\nMODE = batch\nTEND = 10\nTEND = 20\n\n<SPECIES>\nA 1\nB 0\nC 0\n\n<REACTIONS>\nA => B, k = 0.5  B => C, k = 0.2\n')


async def part_lines(page):
    await A.press(page, '.rtm-tabs button[data-tab="model"]')
    await A.set_text(page, LINES)
    await A.compiled(page)
    check('two reactions on one line are refused, with a button that gives each a line', await page.ev(LIST), [
        ['error', 'Line 12: There is more than one reaction on this line: each goes on a line of its own.', ['Put them on two lines']]])
    await A.press(page, '#rtmModelNote .rtm-fix')
    await A.compiled(page)
    two = LINES.replace('0.5  B', '0.5\nB')
    check('  they have one each', await page.ev(TEXT), two)
    check('a setting given twice is told of on the first of its lines, with the last one\'s number', await page.ev(LIST), [
        ['warn', 'Line 3: TEND is given again on line 4, and the last counts: 20, not 10.', ['Keep TEND = 20', 'Keep TEND = 10']]])
    # By the keyboard: from the first button to the second, and that one pressed.
    await page.ev("document.querySelector('#rtmModelNote .rtm-fix').focus()")
    await A.key(page, 'Tab')
    await A.key(page, 'Enter')
    await A.compiled(page)
    check('  the first is kept by the second button: the last line goes, and nothing is left to say',
          [await page.ev(TEXT), await page.ev("document.getElementById('rtmProblems').hidden")], [two.replace('TEND = 20\n', ''), True])
    await A.undo(page)
    await A.compiled(page)
    check('  and comes back with one step of undo', await page.ev(TEXT), two)


PRINTED = ('<SETTINGS>\nTEND = 10\n\nSPECIES\nCa²⁺ 1.0×10⁻³\nCO₃²⁻ 1 mM\nCaCO3 0\n\n<REACTIONS>\nCa²⁺ + CO₃²⁻ → CaCO3 k = 0,2\n')
INPUT = 'SOLUTION 1\n  temp   15\n  pH     7.4\n  units  mmol/kgw\n  Na 50;  Ca 15\n  Cl     85 charge\n  C(4)   2.5\nEND\n'
# From PHREEQC…'s box: whether it is open, what is in it, and whether it has the keyboard; and what is said over the charts.
BOX = "[!document.getElementById('rtmPq').hidden, document.getElementById('rtmPqWater').value, document.activeElement.id]"
NOTICES = "[...document.querySelectorAll('#rtmNotices p')].map((p) => [p.firstChild.textContent.trim(), ...[...p.querySelectorAll('button')].map((b) => b.textContent)])"


KEPT = [['Another input stood in the box of From PHREEQC…, and is kept.', 'Put it back', 'Close']]


async def part_slips(page):
    await A.press(page, '.rtm-tabs button[data-tab="model"]')
    await A.set_text(page, PRINTED)
    await A.compiled(page)
    got = [[r[1].split(':')[0], *r[2]] for r in await page.ev(LIST)]
    check('a text out of print: what is written otherwise is told of by its kind, each with its button, and one for all of a kind', got, [
        ['Line 4', 'Change to <SPECIES>'], ['Line 5', 'Change to Ca+2 everywhere', 'Change both names'], ['Line 6', 'Change to CO3-2 everywhere'],
        ['Line 6', 'Change to 0.001'], ['Line 10', 'Change to 0.2'], ['Line 10', 'Put the comma in']])
    await A.press(page, '#rtmModelNote li:nth-child(2) .rtm-fix:nth-of-type(2)')
    status = await A.compiled(page)
    names = PRINTED.replace('Ca²⁺', 'Ca+2').replace('CO₃²⁻', 'CO3-2')
    check('  both names changed wherever they stand, in one step', [await page.ev(TEXT) == names, 'Ca²⁺ is Ca+2 and CO₃²⁻ is CO3-2, at 4 places on 3 lines.' in status], [True, True])
    # The rest by the keyboard: the first button of the list pressed, until there is none.
    pressed = 0
    while await page.ev("!!document.querySelector('#rtmModelNote .rtm-fix')") and pressed < 9:
        await page.ev("document.querySelector('#rtmModelNote .rtm-fix').focus()")
        await A.key(page, 'Enter')
        status = await A.compiled(page)
        pressed += 1
    # (What is read as it is meant stays as it is written: 1.0×10⁻³ and the arrow.)
    check('  and every other put right by the keyboard alone, one after the other: the text is what was meant, and compiles', [pressed, await page.ev(TEXT), status[:9]],
          [4, '<SETTINGS>\nTEND = 10\n\n<SPECIES>\nCa+2 1.0×10⁻³\nCO3-2 0.001\nCaCO3 0\n\n<REACTIONS>\nCa+2 + CO3-2 → CaCO3, k = 0.2\n', 'Compiled:'])

    # An input of PHREEQC's, pasted as the text.
    await A.set_text(page, INPUT)
    await A.compiled(page)
    check('an input of PHREEQC\'s is known for one: one line, and one button', await page.ev(LIST), [
        ['error', 'Line 1: This is an input of PHREEQC’s and no model text. From PHREEQC… reads it, and writes the model of its water.', ['Open it in From PHREEQC…']]])
    await A.press(page, '#rtmModelNote .rtm-fix')
    check('  the button puts it into the box of From PHREEQC…, which is opened and has the keyboard; the text stays', [await page.ev(BOX), await page.ev(TEXT) == INPUT, await page.ev(NOTICES)],
          [[True, INPUT, 'rtmPqWater'], True, []])
    await A.press(page, '#rtmPqWrite')
    await A.until(page, "/^<SETTINGS>|^#/.test(document.getElementById('rtmText').value)")
    status = await A.compiled(page)
    check('  and Write the model puts a model in its place, the input put aside', [status[:9], 'Ca+2' in await page.ev(TEXT), await page.ev("!document.getElementById('rtmAsideNote').hidden")], ['Compiled:', True, True])
    # Another input in the box: kept, and put back.
    await A.set_text(page, INPUT.replace('7.4', '6.5'))
    await A.compiled(page)
    await A.press(page, '#rtmModelNote .rtm-fix')
    kept = [(await page.ev(BOX))[1] == INPUT.replace('7.4', '6.5'), await A.settle(page, NOTICES, KEPT)]
    await A.press(page, '#rtmNotices button')
    check('  another input that stood in the box is kept, and is back by a press', [kept, await page.ev(BOX), await A.settle(page, NOTICES, [])], [
        [True, KEPT], [True, INPUT, 'rtmPqWater'], []])

    # Nothing at all.
    await A.set_text(page, '')
    await A.compiled(page)
    await A.press(page, '#rtmModelNote .rtm-fix')
    check('a text with nothing in it: a small model to begin with, by a press', (await A.compiled(page))[:31], 'Compiled: 2 species, 1 reaction')


NO_TIME = ('<SETTINGS>\nCELLS = 10\nLENGTH = 1\nVELOCITY = 1e-3\n\n<SPECIES>\nA 1 D=1 left=0\n\n<REACTIONS>\nA => , k = 1\n')
WORDS = "[...document.querySelectorAll('#rtmModelNote li')].map((l) => [l.querySelector('span').textContent.split(/[ ,]/)[0], [...l.querySelectorAll('.rtm-fix')].map((b) => b.textContent)])"


async def part_settings(page):
    await A.press(page, '.rtm-tabs button[data-tab="model"]')
    await A.set_text(page, NO_TIME)
    await A.compiled(page)
    check('a time that is not given, and a column that is not said to be one', await page.ev(WORDS), [['TEND', ['TEND = 1']], ['Line', ['MODE = transport']]])
    await A.fill(page, '#rtmTend', '20')
    await A.key(page, 'Tab')
    shown = await A.settle(page, WORDS, [['Line', ['MODE = transport']]])
    await A.fill(page, '#rtmTend', '')
    await A.key(page, 'Tab')
    check('  a Simulated time beside the text answers the first, and it is back with that taken out', [shown, await A.settle(page, WORDS + '.length', 2)], [[['Line', ['MODE = transport']]], 2])
    await A.press(page, '#rtmModelNote li:nth-child(2) .rtm-fix')
    await A.compiled(page)
    rows = await page.ev(WORDS)
    check('  the mode written, the flow that is not on comes to light, and it is on by a press', rows, [['TEND', ['TEND = 1']], ['Line', ['ADVECTION = 1']]])
    await A.press(page, '#rtmModelNote li:nth-child(2) .rtm-fix')
    await A.compiled(page)
    await A.press(page, '#rtmModelNote li:first-child .rtm-fix')
    await A.compiled(page)
    marked = await page.ev(AT)
    await A.typed(page, '50')
    await A.compiled(page)
    check('  the time is written with its number marked, to be typed over', [marked, (await page.ev(TEXT)).split('\n')[4:8], await page.ev("document.getElementById('rtmProblems').hidden")],
          [['model', True, '1'], ['MODE = transport', 'ADVECTION = 1', 'TEND = 50', ''], True])


async def part_large(page):
    column = '<SETTINGS>\nMODE = transport\nLENGTH = 1\nTEND = 10\nCELLS = %d\n%s\n<SPECIES>\nA 1 D=1e-9\n%s'
    await A.press(page, '.rtm-tabs button[data-tab="model"]')
    await A.set_text(page, column % (230000, '', ''))
    status = await A.compiled(page)
    check('more cells than are built without asking: the line, how many equations, and a button that builds them', [await page.ev(LIST), status], [
        [['error', 'Line 5: 230,000 cells of 1 species are 230,000 equations, and would take some 500 MB of memory or more. Up to 200,000 cells are built without asking.', ['Build it anyway']]],
        'The model does not compile: Line 5: 230,000 cells of 1 species are 230,000 equations, and would take some 500 MB of memory or more. Up to 200,000 cells are built without asking.'])
    await A.press(page, '#rtmModelNote .rtm-fix')
    done = await A.settle(page, 'document.getElementById("rtmStatus").textContent.slice(0, 63)', 'Compiled: 1 species, 0 reactions, 230,000 cells: 230,000 equati')
    check('  pressed, they are built, and the text is as it was', [done, await page.ev(TEXT) == column % (230000, '', '')], ['Compiled: 1 species, 0 reactions, 230,000 cells: 230,000 equati', True])
    # (An entry for each cell in six lists stopped Chrome for a quarter of a minute at each change of the text, and Firefox for good.)
    check('  a list of its cells has every two hundredth, and the last', await page.ev(
        "['rtmCell', 'rtmCompBudgetAt', 'rtmCompCell', 'rtmDgCell', 'rtmSwCell', 'rtmUnCell'].map((id) => document.getElementById(id).options.length)"), [1153, 1152, 1151, 1151, 1151, 1151])
    await A.set_text(page, column % (210000, '', ''))
    fewer = (await A.compiled(page))[:9]
    await A.set_text(page, column % (240000, '', ''))
    check('  as is any model up to that size from then on, and a larger one is asked about', [fewer, (await A.compiled(page))[:27], await page.ev(LIST + '.length')], ['Compiled:', 'The model does not compile:', 1])
    # Slow to build: no cell of it settles at the start. Stop, once it can be pressed.
    slow = column % (220000, 'EQUILIBRATE = 1', 'B 0 D=1e-9\n<EQUILIBRIUM>\nA <=> B, K = 1e300\n')
    await A.set_text(page, slow)
    await A.compiled(page)
    await A.press(page, '#rtmModelNote .rtm-fix')
    await A.need(page, "!document.getElementById('rtmStop').disabled", 'Stop can be pressed while a model is built')
    await A.press(page, '#rtmStop')
    stopped = await A.settle(page, "document.getElementById('rtmStatus').textContent", 'Stopped: the model is not compiled. It is when the text is changed, or by Run.')
    await A.press(page, '#rtmRun')
    check('  one that is stopped while it is built is asked about again before the next time', [stopped, await A.settle(page, LIST + ".map((x) => x[2])", [['Build it anyway']]), await page.ev(TEXT) == slow],
          ['Stopped: the model is not compiled. It is when the text is changed, or by Run.', [['Build it anyway']], True])
    # The worker lost while it builds one, and the next, which is asked for it once more: as for want of memory. Neither ever hears of the model.
    await A.set_text(page, column % (230000, '', ''))
    await A.compiled(page)
    await page.ev("""(() => { const post = Worker.prototype.postMessage; window.__up = true; window.__lost = 0;
      Worker.prototype.postMessage = function (...a) {
        if (window.__at && this !== window.__at) { window.__up = false; this.addEventListener('message', () => { window.__up = true; }); }
        window.__at = this;
        if (a[0].type === 'compile' && window.__lost < 2) window.__asked = true; else post.apply(this, a);
      }; })()""")
    await A.press(page, '#rtmModelNote .rtm-fix')
    for _ in range(2):
        await A.need(page, 'window.__up && window.__asked', 'a worker that is up, and asked for the model')
        await page.ev("""(() => { window.__asked = false; window.__lost += 1; window.__at.dispatchEvent(new ErrorEvent('error', { message: 'out of memory' })); })()""")
    lost = await A.settle(page, "document.getElementById('rtmStatus').textContent.slice(0, 102)", 'The model could not be compiled: the background worker broke down in the middle of it (out of memory).')
    await A.press(page, '#rtmRun')
    check('  and so is one that the worker broke down on', [lost, await A.settle(page, LIST + ".map((x) => x[2])", [['Build it anyway']])],
          ['The model could not be compiled: the background worker broke down in the middle of it (out of memory).', [['Build it anyway']]])


async def part_tolerances(page):
    await A.set_text(page, '<SETTINGS>\nMODE = batch\nTEND = 10\n\n<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = 1\n')
    await A.compiled(page)
    status = "document.getElementById('rtmStatus').textContent"

    async def run(box, value):
        await A.fill(page, box, value)
        await A.key(page, 'Tab')
        since = await page.ev('window.__said.length')
        await A.press(page, '#rtmRun')
        await A.need(page, f'window.__said.length > {since}', 'an answer to Run')
        await A.until(page, f"/^(Done|The (?:run|relative|absolute))/.test({status})")
        return (await page.ev(status))[:46]
    relative = [await run('#rtmRtol', v) for v in ('1e-14', '1', 'abc', '1e-13', '')]
    check('a relative tolerance that no step could pass, and one that is none, are refused before the run; the least there is runs, and so does an empty box', relative,
          ['The relative tolerance must be 1e-13 or more, '] * 3 + relative[3:] if all(r.startswith('Done') for r in relative[3:]) else 'two runs')
    absolute = [await run('#rtmAtol', v) for v in ('0', '-1', '1e-30')]
    check('  and an absolute one of nothing', absolute, ['The absolute tolerance must be above 0: a spec'] * 2 + [absolute[2]] if absolute[2].startswith('Done') else 'a run')


async def part_room(page):
    await A.press(page, '.rtm-tabs button[data-tab="model"]')
    long = '<SETTINGS>\nMODE = batch\nTEND = 10\n\n<SPECIES>\nA 1\nB 0\n' + '# a line\n' * 80 + '\n<REACTIONS>\nA => B, k = 1\n'
    await A.set_text(page, long)
    await A.compiled(page)
    # The cursor at the end, on the last line in sight; then a mistake is made there.
    await page.ev("(() => { const ta = document.getElementById('rtmText'); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); ta.scrollTop = ta.scrollHeight; })()")
    await A.typed(page, 'A => C, k = 1')
    await A.compiled(page)
    seen = """(() => { const ta = document.getElementById('rtmText'), lh = parseFloat(getComputedStyle(ta).lineHeight);
      const y = (ta.value.slice(0, ta.selectionStart).split('\\n').length - 1) * lh - ta.scrollTop; return y >= 0 && y + lh <= ta.clientHeight; })()"""
    check('the list takes its room from the text, and the line being written stays in sight', [await page.ev("!document.getElementById('rtmProblems').hidden"), await page.ev(seen)], [True, True])
    many = '<SPECIES>\nA 1\n\n<REACTIONS>\n' + ''.join(f'A => Q{i}, k = 1\n' for i in range(40))
    await A.set_text(page, many)
    await A.compiled(page)
    box = await page.ev("""(() => { const b = document.getElementById('rtmProblems'), t = document.getElementById('rtmCodeBox').getBoundingClientRect();
      return [document.querySelectorAll('#rtmModelNote li').length, b.scrollHeight > b.clientHeight, b.clientHeight < 200, t.height > 300, document.documentElement.scrollHeight <= innerHeight]; })()""")
    check('forty mistakes: twenty-five listed, in a list with a bar of its own, and the text keeps its height', box, [25, True, True, True, True])
    check('  and the head says there may be more', await page.ev(HEAD), '25 mistakes, and there may be more after them')
    await shot(page, 'problems-many')


async def part_phone(page):
    await A.press(page, '.rtm-tabs button[data-tab="model"]')
    await A.set_text(page, WRONG)
    await A.compiled(page)
    wide = await page.ev("""[document.documentElement.scrollWidth <= innerWidth, [...document.querySelectorAll('#rtmProblems button')].every((b) => {
      const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })]""")
    check('on a phone the list is within the screen', wide, [True, True])
    await shot(page, 'problems-phone')


part_phone.opens = dict(width=390, height=664, mobile=True, theme='light')

main({'wrong': part_wrong, 'slips': part_slips, 'pasted': part_pasted, 'odd': part_odd, 'names': part_names, 'facts': part_facts, 'lines': part_lines, 'settings': part_settings, 'large': part_large, 'tolerances': part_tolerances, 'room': part_room, 'phone': part_phone})

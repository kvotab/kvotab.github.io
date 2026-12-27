"""Kompartment: the Inputs tab -- every number of a model in one table, typed in, pasted into and copied out of.

What the rows are and what writing to one does is in kompartment/test/inputs.js. This is the table on the page
(kompartment/src/ui/inputstable.js), with real presses and keys:

  - a number typed is in the model, one step to undo, and the caret goes on down the column with Enter or an arrow, over
    the rows without a box, up with Shift+Enter, and along the row with Tab; Esc puts back what was there; a text that is
    no number is put back and said;
  - what is typed redraws only what it changed: the rows, the scroll and the keyboard stay where they are;
  - the triangle and the switch open a row for every index; the filter goes by name, index, unit and comment, the kinds
    and the choice narrow it, and Show everything gives it all back;
  - a column out of a spreadsheet fills the rows from the caret down, those not drawn as well; what it could not fill is
    said, by name; one Undo takes it back; the table copied and shuffled finds its rows by their names, two that differ in
    nothing but their case as well, and a spreadsheet that shows 1e-9 as 1.00E-09 has not changed it;
  - a name opens the block's settings and a distribution its window, and both write to the table; a locked block takes
    nothing;
  - a large model is drawn a page at a time, and Enter at the end of a page goes on into the next;
  - another model has nothing of the filter of the last; on a phone every number can be reached and typed.

The clipboard is the test's own: nothing is read from or written to the one of the computer it runs on.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import json
import re
from kompartment_driver import META, NOTICE, SHIFT, main

ROWS = "[...document.querySelectorAll('.inp-row')]"
#: What the page would put on the clipboard is kept here instead.
CLIPBOARD = "Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get: () => ({ writeText: async (t) => { window.__copied = t; } }) });"
#: Where the caret is: the row and the column, and what is in the box.
CARET = "(() => { const e = document.activeElement, r = e?.closest('.inp-row'); return r ? [r.querySelector('.inp-name').textContent, r.querySelector('.inp-label').textContent, e.dataset.cell, e.value ?? e.textContent] : null; })()"
SAID = "document.querySelector('.inp-said').textContent"
REPORT = "(() => { const r = document.querySelector('.inp-report'); return r.hidden ? null : r.textContent; })()"
#: The number of rows, of the rows of one block, and what is in them.
LIST = ROWS + ".map((r) => [r.querySelector('.inp-name').textContent, r.querySelector('.inp-label').textContent, (r.querySelector('.inp-value :is(input, button)').value || r.querySelector('.inp-value :is(input, button)').placeholder || r.querySelector('.inp-value :is(input, button)').textContent)])"


def cell(name, label='', column='value', what=''):
    """A cell's box or button, by what stands in its row."""
    return ("%s.find((r) => r.querySelector('.inp-name').textContent === %s && r.querySelector('.inp-label').textContent === %s && (!%s || r.querySelector('.inp-what').textContent === %s))?.querySelector('[data-cell=\"%s\"]')"
            % (ROWS, json.dumps(name), json.dumps(label), json.dumps(what), json.dumps(what), column))


def chip(words):
    return "[...document.querySelectorAll('#panel-inputs button')].find((b) => b.textContent.trim() === %s)" % json.dumps(words)


async def paste(page, text):
    """Cells out of a spreadsheet, pasted where the caret is. True where the page left the paste to the browser."""
    # (Firefox makes such an event without what it is given.)
    return await page.ev("(() => { const d = new DataTransfer(); d.setData('text/plain', %s); "
                         "const e = new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }); "
                         "if (!e.clipboardData?.getData('text/plain')) Object.defineProperty(e, 'clipboardData', { value: d }); "
                         "return document.activeElement.dispatchEvent(e); })()" % json.dumps(text))


async def opened(browser, model, **more):
    page = await browser.open('?model=%s&tab=inputs&theme=light' % model, prelude=CLIPBOARD, **more)
    await page.need(ROWS + '.length > 0', 'the table has no rows')
    return page


async def typing(browser):
    page = await opened(browser, 'biosphere.json')
    page.check(await page.ev("document.querySelector('.tab[data-tab=\"inputs\"]').getAttribute('aria-selected')") == 'true', 'the address does not open the tab')
    head = await page.ev("[...document.querySelectorAll('.inp-table thead th')].map((h) => h.textContent)")
    page.check(head == ['Block', 'Index', 'Value', 'Unit', 'Distribution', 'Comment'], 'the columns are %s' % head)
    page.check(await page.ev("document.querySelector('#undo').disabled"), 'looking at the inputs was an edit')
    await page.ev("window.__rows = %s; true" % ROWS)

    await page.click(cell('geoTransit'))
    await page.key('a', META)
    await page.type('0,0003')
    await page.key('Enter')
    page.check(await page.wait(CARET + "?.join() === 'intake,,value,0.6'"), 'Enter leaves the caret at %s' % await page.ev(CARET))
    page.check(await page.ev("getSelection().toString()") == '0.6', 'what is in the box is not marked: %s' % await page.ev("getSelection().toString()"))
    page.check(await page.ev(cell('geoTransit') + '.value') == '0.0003', 'the number typed with a comma stands as %s' % await page.ev(cell('geoTransit') + '.value'))
    page.check('Set geoTransit' in await page.ev("document.querySelector('#undo').title"), 'the step is called %s' % await page.ev("document.querySelector('#undo').title"))
    # Over what is marked, and down and up.
    await page.type('0.7')
    await page.key('ArrowDown')
    page.check(await page.wait(CARET + "?.join() === 'Kd,every index,value,0.01'"), 'the arrow leaves the caret at %s' % await page.ev(CARET))
    await page.key('Enter', SHIFT)
    page.check(await page.wait(CARET + "?.join() === 'intake,,value,0.7'"), 'Shift+Enter leaves the caret at %s' % await page.ev(CARET))
    await page.key('ArrowUp')
    page.check(await page.wait(CARET + "?.join() === 'geoTransit,,value,0.0003'"), 'the arrow up leaves the caret at %s' % await page.ev(CARET))
    page.check(await page.ev("window.__rows.length === %s.length && %s.every((r, i) => r === window.__rows[i])" % (ROWS, ROWS)), 'the rows were made again')

    # What is no number, and what was not meant.
    await page.type('lots')
    await page.key('Enter')
    page.check(await page.ev(CARET) == ['geoTransit', '', 'value', '0.0003'], 'a word is not put back, or the caret goes on: %s' % await page.ev(CARET))
    page.check('“lots” is not a number' in await page.ev(NOTICE), 'the reader is told %r' % await page.ev(NOTICE))
    await page.type('99')
    await page.key('Escape')
    page.check(await page.ev(CARET) == ['geoTransit', '', 'value', '0.0003'], 'Esc leaves %s' % await page.ev(CARET))
    # Along the row, and out of the box by the mouse.
    await page.key('Tab')
    page.check(await page.ev(CARET) == ['geoTransit', '', 'unit', '1/year'], 'Tab leaves the caret at %s' % await page.ev(CARET))
    await page.key('a', META)
    await page.type('per year')
    await page.key('Tab')
    page.check((await page.ev(CARET) or [0, 0, 0])[2] == 'pdf', 'Tab goes on to %s' % await page.ev(CARET))
    await page.key('Tab')
    await page.type('a guess')
    await page.click(cell('porosity'))
    page.check(await page.ev(CARET) == ['porosity', '', 'value', '0.3'], 'a press on another box leaves the caret at %s' % await page.ev(CARET))

    # At an index: emptied, the one that applies to every index is back, greyed.
    await page.click(cell('Kd', 'I-129'))
    await page.key('a', META)
    await page.key('Delete')
    await page.key('Enter')
    page.check(await page.wait("(() => { const b = %s; return b && b.value === '' && b.placeholder === '0.01'; })()" % cell('Kd', 'I-129')), 'emptied, the box says %s' % await page.ev("(() => { const b = %s; return b && [b.value, b.placeholder]; })()" % cell('Kd', 'I-129')))
    page.check(await page.ev(CARET) == ['Kd', 'Cl-36', 'value', '0.0005'], 'the caret goes on to %s' % await page.ev(CARET))
    await page.key('a', META)
    await page.key('Delete')
    await page.key('ArrowUp')
    # The value of the block itself has to be there.
    await page.key('ArrowUp')
    await page.key('a', META)
    await page.key('Delete')
    await page.key('Enter')
    page.check(await page.ev(CARET) == ['Kd', 'every index', 'value', '0.01'] and 'has to be there' in await page.ev(NOTICE), 'emptied where a number must be: %s, %r' % (await page.ev(CARET), await page.ev(NOTICE)))

    model = await page.model()
    by = {p['name']: p for p in model['parameters']}
    page.check((by['geoTransit']['value'], by['geoTransit']['unit'], by['geoTransit']['comment'], by['intake']['value']) == (0.0003, 'per year', 'a guess', 0.7),
               'the model has %s, %s' % (by['geoTransit'], by['intake']['value']))
    kd = {e['index']['Radionuclides']: e for e in by['Kd']['entries']}
    page.check('value' not in kd['I-129'] and 'pdf' in kd['I-129'] and 'value' not in kd['Cl-36'], 'at the indices emptied the model has %s' % kd)
    # Undone from another tab, the table is as the model by the time it is looked at.
    await page.tab('inputs')
    for _ in range(2):
        await page.click("document.querySelector('#undo')")
    page.check(await page.wait(cell('Kd', 'I-129') + ".value === '0.001'"), 'undone, the box says %s' % await page.ev(cell('Kd', 'I-129') + '.value'))
    # Drawn again while something is being typed in it -- here by an Undo that takes the caret from nobody --
    # the table says what the model does everywhere else, and what is typed stays.
    await page.click(cell('porosity'))
    await page.key('a', META)
    await page.type('0.4')
    await page.ev("document.querySelector('#undo').click()")
    page.check(await page.wait("%s.value === ''" % cell('geoTransit', column='comment')), 'the comment undone is still in the table')
    page.check(await page.ev(CARET) == ['porosity', '', 'value', '0.4'], 'what was being typed is drawn over: %s' % await page.ev(CARET))
    await page.key('Enter')
    page.check(next(p for p in (await page.model())['parameters'] if p['name'] == 'porosity')['value'] == 0.4, 'what was typed meanwhile is not in the model')
    await page.quiet()


async def finding(browser):
    page = await opened(browser, 'waste-packages.json')
    count = ROWS + '.length'
    before = await page.ev(count)
    page.check('22 values set in 12 blocks' in await page.ev(SAID), 'the table says %r' % await page.ev(SAID))
    twisty = cell('Biosphere', 'every index') + ".closest('tr').querySelector('.inp-twisty')"
    page.check(await page.ev(twisty + ".getAttribute('aria-expanded')") == 'false', 'the triangle does not say it is closed')
    await page.click(twisty)
    page.check(await page.wait(count + ' === %d' % (before + 4)), 'opened, there are %s rows where there were %d' % (await page.ev(count), before))
    page.check(await page.ev("[...%s].filter((r) => r[0] === 'Biosphere')" % LIST) == [['Biosphere', x, '0'] for x in ('every index', 'Cs-137', 'Ni-59', 'Cl-36', 'Se-79')],
               'the rows opened are %s' % await page.ev("[...%s].filter((r) => r[0] === 'Biosphere')" % LIST))
    await page.click(cell('Biosphere', 'Ni-59'))
    await page.type('5e3')
    await page.key('Enter')
    page.check(await page.ev(CARET) == ['Biosphere', 'Cl-36', 'value', ''], 'typed in a row that was empty, the caret goes to %s' % await page.ev(CARET))
    await page.click(twisty)
    page.check(await page.wait(count + ' === %d' % (before + 1)), 'closed again there are %s rows, with one more value set' % await page.ev(count))
    await page.click(chip('A row for every index'))
    # Seven settings go over the four nuclides, and one of them has a value at every one of them opened or not.
    opened_all = await page.ev(count)
    page.check(opened_all > before + 12 and await page.ev("[...document.querySelectorAll('.inp-twisty:not([hidden])')].every((t) => t.getAttribute('aria-expanded') === 'true')"), 'the switch opens %s rows' % opened_all)
    await page.click(chip('A row for every index'))
    page.check(await page.wait(count + ' === %d' % (before + 1)), 'the switch does not close them')

    find = "document.querySelector('.inp-find')"
    await page.click(find)
    await page.type('cs-137')
    page.check(await page.wait("%s.length > 3 && %s.every((r) => r[1] === 'Cs-137')" % (LIST, LIST)), 'a nuclide finds %s' % await page.ev(LIST))
    page.check(await page.ev("document.activeElement === " + find), 'the filter lost the keyboard')
    await page.key('ArrowDown')
    page.check((await page.ev(CARET) or [0, 0])[1] == 'Cs-137', 'the arrow out of the filter leads to %s' % await page.ev(CARET))
    await page.click(find)
    await page.key('Escape')
    await page.type('earthquake')
    page.check(await page.wait(LIST + ".map((r) => r[0]).join() === 'quake_rate'"), 'a word of a comment finds %s' % await page.ev(LIST))
    await page.key('Escape')
    await page.click(chip('Waste packages'))
    page.check(await page.wait("%s.every((r) => r[0] === 'Canisters')" % LIST), 'one kind leaves %s' % await page.ev(LIST))
    await page.type('zzz')
    await page.click(find)
    await page.type('zzz')
    page.check(await page.wait("/Nothing fits/.test(document.querySelector('.inp-foot').textContent) && %s === 0" % count), 'nothing found is not said: %s' % await page.ev(LIST))
    await page.click(chip('Show everything'))
    page.check(await page.wait("%s === %d && %s.value === ''" % (count, before + 1, find)), 'Show everything leaves %s rows' % await page.ev(count))
    await page.ev("(() => { const s = document.querySelector('.inp-show select'); s.value = 'uncommented'; s.dispatchEvent(new Event('change')); return true; })()")
    page.check(await page.wait(LIST + ".map((r) => r[0]).join() === 'Biosphere,Geosphere'"), 'without a comment there are %s' % await page.ev(LIST))
    # Given one, a block is off that list, and the caret on the next.
    await page.click(cell('Biosphere', 'every index', 'comment'))
    await page.type('where people live')
    await page.key('Enter')
    page.check(await page.wait(LIST + ".map((r) => r[0]).join() === 'Geosphere'"), 'commented on, it is still there: %s' % await page.ev(LIST))
    page.check(await page.ev(CARET) == ['Geosphere', 'every index', 'comment', ''], 'the caret is at %s' % await page.ev(CARET))

    # Another model is asked nothing of what this one was.
    await page.pick('biosphere.json')
    page.check(await page.wait("%s.length === 31 - 1 && document.querySelector('.inp-show select').value === 'all'" % LIST), 'another model has %s rows, and shows %s' % (await page.ev(count), await page.ev("document.querySelector('.inp-show select').value")))
    await page.quiet()


async def spreadsheet(browser):
    page = await opened(browser, 'biosphere.json')
    await page.click(cell('Kd', 'I-129'))
    await paste(page, '0,002\n0,003\nabc\n4\n')
    page.check(await page.wait(REPORT + ' !== null'), 'nothing is said of what was pasted')
    page.check(await page.ev(LIST + ".filter((r) => r[0] === 'Kd').map((r) => r[2])") == ['0.01', '0.002', '0.003', '0.1', '4'], 'the column is %s' % await page.ev(LIST + ".filter((r) => r[0] === 'Kd')"))
    told = await page.ev(REPORT) or ''
    page.check('3 cells filled in. 1 cell left as it was:' in told and 'Kd at Tc-99' in told and '“abc” is not a number' in told, 'the reader is told %r' % told)
    page.check(await page.ev(CARET) == ['Kd', 'I-129', 'value', '0.002'], 'the caret is at %s' % await page.ev(CARET))
    await page.click("document.querySelector('#undo')")
    page.check(await page.wait(LIST + ".filter((r) => r[0] === 'Kd').map((r) => r[2]).join() === '0.01,0.001,0.0005,0.1,2'"), 'one Undo leaves %s' % await page.ev(LIST + ".filter((r) => r[0] === 'Kd')"))
    page.check(await page.ev(REPORT) is None, 'what was undone is still told of')
    # Many that will not do are counted, and the first of them named.
    await page.click(cell('Kd', 'I-129'))
    await paste(page, '\n'.join(['7'] + ['x%d' % n for n in range(9)]))
    page.check(await page.wait("/1 cell filled in\\. 9 cells left as they were:/.test(%s)" % REPORT), 'nine words pasted: %r' % await page.ev(REPORT))
    named = await page.ev("[...document.querySelectorAll('.inp-report li')].map((l) => l.textContent)")
    page.check(len(named) == 7 and '“x0” is not a number' in named[0] and '“x5”' in named[5] and named[6] == 'and 3 more', 'of nine it names %s' % named)
    await page.click("document.querySelector('#undo')")
    await page.wait(REPORT + ' === null')

    # Several columns, over two blocks. An empty cell among them says nothing of the distribution it stands over.
    drawn = await page.ev(cell('geoTransit', column='pdf') + '.textContent')
    page.check(drawn not in ('', 'none'), 'geoTransit has no distribution to begin with: %r' % drawn)
    await page.click(cell('geoTransit'))
    await paste(page, '5e-4\t1/a\t\tfrom a table\n0.9\tm3/a')
    page.check(await page.wait("%s.value === '5e-4' || %s.value === '0.0005'" % (cell('geoTransit'), cell('geoTransit'))), 'the first is %s' % await page.ev(cell('geoTransit') + '.value'))
    got = await page.ev("[%s.value, %s.value, %s.value, %s.value, %s.value]" % (cell('geoTransit', column='unit'), cell('geoTransit', column='comment'), cell('intake'), cell('intake', column='unit'), cell('intake', column='comment')))
    page.check(got == ['1/a', 'from a table', '0.9', 'm3/a', 'Drinking water'], 'the columns are %s' % got)
    page.check(await page.ev(cell('geoTransit', column='pdf') + '.textContent') == drawn, 'a blank cell took the distribution %r: %r' % (drawn, await page.ev(cell('geoTransit', column='pdf') + '.textContent')))

    # Copied out, in another order and with other numbers, and back.
    await page.click(chip('Copy'))
    await page.need('window.__copied', 'nothing is copied')
    text = await page.ev('window.__copied')
    lines = [line.split('\t') for line in text.split('\n')]
    page.check(lines[0] == ['Block', 'Input', 'Index', 'Value', 'Unit', 'Distribution', 'Comment'] and len(lines) == 1 + await page.ev(ROWS + '.length'), 'copied: %s lines, %s' % (len(lines), lines[0]))
    was = await page.model()
    await page.tab('inputs')
    await page.click(cell('Kd', 'Cl-36'))
    await paste(page, text)
    page.check(await page.wait('/Nothing was changed/.test(%s)' % REPORT), 'the table’s own text says %r' % await page.ev(REPORT))
    for line in lines[1:]:
        if line[0] == 'porosity':
            line[3] = '0,41'
        if line[0] == 'doseCoeff' and line[2] == 'Se-79':
            line[3] = '3e-9'
    body = sorted(lines[1:], key=lambda line: line[3])
    await paste(page, '\n'.join('\t'.join(line) for line in [lines[0]] + body + [['Nobody', '', '', '1']]))
    page.check(await page.wait("/2 cells filled in/.test(%s) && /no input called Nobody/.test(%s)" % (REPORT, REPORT)), 'the table coming back says %r' % await page.ev(REPORT))
    now = await page.model()
    changed = {p['name'] for p, q in zip(now['parameters'], was['parameters']) if p != q}
    page.check(changed == {'porosity', 'doseCoeff'} and next(p for p in now['parameters'] if p['name'] == 'porosity')['value'] == 0.41, 'the paste changed %s' % changed)

    # One cell is a text like any other, and goes in the box as one: the browser's own paste.
    await page.tab('inputs')
    await page.click(cell('porosity'))
    page.check(await paste(page, '7\n'), 'a single cell is taken from the box')
    await page.click("document.querySelector('.inp-report button')")
    page.check(await page.ev(REPORT) is None, 'what was told cannot be put away')
    await page.quiet()


async def there_and_back(browser):
    page = await opened(browser, 'biosphere.json')
    # Two names that differ in their case and nothing else; a number with more digits than a spreadsheet shows; every input
    # approved, and one of them locked.
    await page.apply("""m.parameters.push({ name: 'zq', value: 0.1, unit: '1/year', index_lists: [] }, { name: 'zQ', value: 250, unit: 'm3/kg', index_lists: [] });
      m.parameters.find((p) => p.name === 'geoTransit').value = 0.00012345;
      m.simulation.qa = true;
      for (const p of m.parameters) p.qa = { status: 'approved', at: '2026-01-01T00:00:00.000Z' };
      m.parameters.find((p) => p.name === 'intake').qa.locked = true;""")

    async def copied():
        await page.tab('inputs')
        await page.ev('window.__copied = null; true')
        await page.click(chip('Copy'))
        await page.need('window.__copied', 'nothing is copied')
        return [line.split('\t') for line in (await page.ev('window.__copied')).split('\n')]

    async def back(lines, said, what):
        await page.click(cell('zq'))
        await paste(page, '\n'.join('\t'.join(line) for line in lines))
        page.check(await page.wait('/%s/.test(%s)' % (said, REPORT)), '%s: %r' % (what, await page.ev(REPORT)))
        return await page.ev(REPORT) or ''

    async def undone():
        await page.click("document.querySelector('#undo')")
        await page.need(REPORT + ' === null', 'what was undone is still told of')

    both = '[%s.value, %s.value]' % (cell('zq'), cell('zQ'))
    lines = await copied()
    await back(lines, 'Nothing was changed', 'the table as it was copied')
    page.check(await page.ev(both) == ['0.1', '250'], 'with nothing changed zq and zQ are %s' % await page.ev(both))
    await back([line[:3] + ['2'] + line[4:] if line[0] == 'zq' else line for line in lines], '^1 cell filled in', 'one of two that differ in their case')
    page.check(await page.ev(both) == ['2', '250'], 'zq changed to 2, zq and zQ are %s' % await page.ev(both))
    await undone()
    # In other letters a name is the only one it can be, or nobody's.
    told = await back([lines[0], ['PORUSITY', '', '', '0.5'], ['Porosity', '', '', '0.35'], ['ZQ', '', '', '7']], '^1 cell filled in', 'names in other letters')
    page.check('no input called PORUSITY' in told and 'no input called ZQ' in told and await page.ev(cell('porosity') + '.value') == '0.35' and await page.ev(both) == ['0.1', '250'], 'names in other letters: %r, %s' % (told, await page.ev(both)))
    await undone()

    # As a spreadsheet gives it back, which shows what has an exponent to two decimals.
    was = await page.model()
    shown = [line[:3] + ['%.2E' % float(line[3])] + line[4:] if re.fullmatch(r'[+-]?\d+\.?\d*e[+-]?\d+', line[3]) else line for line in lines]
    shown = [line[:3] + ['1.23E-04'] + line[4:] if line[0] == 'geoTransit' else line for line in shown]
    page.check(sum(a != b for a, b in zip(lines, shown)) > 4, 'nothing in the table is written another way: %s' % shown)
    await page.tab('inputs')
    told = await back(shown, 'fewer digits', 'through a spreadsheet')
    page.check('Nothing was changed' in told and 'geoTransit' in told and 'left as they were' not in told, 'through a spreadsheet: %r' % told)
    now = await page.model()
    page.check(now['parameters'] == was['parameters'] and now['compartments'] == was['compartments'], 'through a spreadsheet the model has changed')

    # A unit changed where it stands, and one filled down all the rows of its block in a table that has been sorted.
    await page.tab('inputs')
    first = next(k for k, line in enumerate(lines) if line[0] == 'doseCoeff')
    told = await back([line[:4] + ['cm3/g'] + line[5:] if k == first else line for k, line in enumerate(lines)], '^1 cell filled in', 'a unit changed in the first row')
    page.check('left as' not in told and await page.ev(cell('doseCoeff', lines[first][2], 'unit') + '.value') == 'cm3/g', 'a unit changed in the first row: %r' % told)
    await undone()
    body = [line[:4] + ['cm3/g'] + line[5:] if line[0] == 'doseCoeff' else line for line in lines[1:]]
    body.sort(key=lambda line: line[2])
    page.check(next(line for line in body if line[0] == 'doseCoeff')[2] != lines[first][2], 'sorted, the first row of doseCoeff is the first still')
    told = await back([lines[0]] + body, '^1 cell filled in', 'a unit filled down a sorted table')
    page.check('left as' not in told and await page.ev(cell('doseCoeff', lines[first][2], 'unit') + '.value') == 'cm3/g', 'a unit filled down a sorted table: %r' % told)
    await undone()

    # Numbers pasted with the empty cells that stood beside them take nothing away.
    has = [await page.ev(cell('Kd', 'every index', c) + '.' + t) for c, t in (('unit', 'value'), ('pdf', 'textContent'), ('comment', 'value'))]
    page.check(all(has), 'Kd has not all three to begin with: %s' % has)
    await page.click(cell('Kd', 'every index'))
    await paste(page, '0.02\t\t\t\n\t\t\t')
    page.check(await page.wait(cell('Kd', 'every index') + ".value === '0.02'"), 'the number is not pasted: %r' % await page.ev(REPORT))
    left = [await page.ev(cell('Kd', 'every index', c) + '.' + t) for c, t in (('unit', 'value'), ('pdf', 'textContent'), ('comment', 'value'))]
    page.check(left == has, 'the empty cells beside a number made %s of %s' % (left, has))
    await page.quiet()


async def windows(browser):
    page = await opened(browser, 'biosphere.json')
    await page.click(cell('porosity') + ".closest('tr').querySelector('.inp-block')")
    await page.need("document.querySelector('dialog[open], .modal-window')", 'the name does not open the settings')
    box = "[...document.querySelectorAll('.insp-row')].find((r) => r.querySelector('.insp-label')?.textContent === 'Value')?.querySelector('input')"
    await page.click(box)
    await page.key('a', META)
    await page.type('0.25')
    await page.key('Tab')
    page.check(await page.wait(cell('porosity') + ".value === '0.25'"), 'what is typed in the settings is not in the table: %s' % await page.ev(cell('porosity') + '.value'))
    await page.key('Escape')

    # A distribution, from the row of an index.
    await page.click(cell('Kd', 'Tc-99', 'pdf'))
    await page.need("/Tc-99/.test(document.querySelector('dialog[open]')?.textContent ?? '')", 'the distribution does not open')
    await page.click("[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent === 'No distribution')")
    page.check(await page.wait("!%s.closest('td').classList.contains('is-own')" % cell('Kd', 'Tc-99', 'pdf')), 'taken away, the row still has one of its own')

    # A locked block takes nothing, typed or pasted.
    await page.apply("m.simulation.qa = true; m.parameters.find((p) => p.name === 'intake').qa = { status: 'approved', locked: true }")
    await page.tab('inputs')
    if await page.ev(cell('intake') + '.readOnly'):
        page.check(True, '')
        await page.click(cell('geoTransit'))
        await paste(page, '1\n2\n')
        page.check(await page.wait("/1 cell filled in/.test(%s) && /intake — The block is locked/.test(%s)" % (REPORT, REPORT)), 'pasted over a locked block: %r' % await page.ev(REPORT))
        page.check(await page.ev(cell('intake') + '.value') == '0.6', 'a locked block took a number')
    else:
        page.check(False, 'a locked block can be typed in')
    await page.quiet()


async def a_large_one(browser):
    page = await browser.open('?tab=inputs&theme=dark', prelude=CLIPBOARD)
    page.check(await page.wait("/no numbers to set yet/.test(document.querySelector('.inp-foot').textContent)"), 'an empty model says %r' % await page.ev("document.querySelector('#panel-inputs').textContent"))
    await page.apply("""
        m.index_lists.push({ name: 'Object', indices: Array.from({ length: 30 }, (_, i) => ({ name: 'o' + i })) });
        m.index_lists.push({ name: 'Rock', indices: Array.from({ length: 20 }, (_, i) => ({ name: 'r' + i })) });
        m.parameters = Array.from({ length: 200 }, (_, i) => ({ name: 'p' + String(i).padStart(3, '0'), value: i, unit: 'm', index_lists: ['Object', 'Rock'] }));
    """)
    await page.tab('inputs')
    page.check(await page.wait(ROWS + '.length === 200'), 'closed there are %s rows' % await page.ev(ROWS + '.length'))
    await page.click(chip('A row for every index'))
    page.check(await page.wait(ROWS + '.length === 300'), 'opened, %s rows are drawn' % await page.ev(ROWS + '.length'))
    foot = "document.querySelector('.inp-foot').textContent"
    page.check('300 of 120\u202f200 rows' in await page.ev(foot), 'the end of the page says %r' % await page.ev(foot))
    # What is copied is the list, and not the page of it that is drawn.
    await page.click(chip('Copy'))
    page.check(await page.wait("window.__copied?.trimEnd().split('\\n').length === 120201"), 'copied: %s lines of 120 200 rows' % await page.ev("window.__copied?.trimEnd().split('\\n').length"))

    # An edit touches the row it is in, and not the page.
    await page.click(cell('p000', 'o1 · r3'))
    await page.ev("window.__touched = 0; window.__watch = new MutationObserver((l) => { window.__touched += l.length; }); window.__watch.observe(document.querySelector('.inp-table'), { subtree: true, childList: true, characterData: true, attributes: true, }); document.querySelector('.inp-scroll').scrollTop")
    top = await page.ev("document.querySelector('.inp-scroll').scrollTop")
    await page.type('17')
    await page.key('Enter')
    page.check(await page.wait(CARET + "?.join() === 'p000,o1 · r4,value,'"), 'the caret goes on to %s' % await page.ev(CARET))
    touched = await page.ev("(async () => { await new Promise((r) => setTimeout(r)); window.__watch.disconnect(); return window.__touched; })()")
    page.check(touched <= 6 and abs(await page.ev("document.querySelector('.inp-scroll').scrollTop") - top) < 60, 'an edit touched %s things, and the page went from %s to %s' % (touched, top, await page.ev("document.querySelector('.inp-scroll').scrollTop")))
    # At the end of the page, into the next.
    last = ROWS + ".at(-1).querySelector('input')"
    await page.click(last)
    await page.type('3')
    await page.key('Enter')
    page.check(await page.wait(ROWS + '.length === 1300 && %s?.join() === "p000,o14 · r19,value,"' % CARET) or await page.ev(ROWS + '.length === 1300 && document.activeElement === %s[300].querySelector("input")' % ROWS), 'Enter at the end of the page: %s rows, the caret at %s' % (await page.ev(ROWS + '.length'), await page.ev(CARET)))
    # A column longer than what is drawn goes all the way.
    await page.click(cell('p000', 'every index'))
    await paste(page, '\n'.join(str(n) for n in range(1, 2001)))
    page.check(await page.wait("/2\u202f000 cells filled in/.test(%s)" % REPORT), 'two thousand numbers pasted: %r' % await page.ev(REPORT))
    model = await page.model()
    sizes = [(p['value'], len(p.get('entries', []))) for p in model['parameters'][:5]]
    page.check(sizes == [(1, 600), (602, 600), (1203, 600), (1804, 196), (4, 0)], 'they are in %s' % sizes)
    await page.quiet()


async def on_a_phone(browser):
    page = await browser.open('?model=waste-packages.json&tab=inputs&theme=light', size=(390, 780), prelude=CLIPBOARD)
    await page.size(390, 780, 2, True)
    await page.need(ROWS + '.length > 0', 'the table has no rows')
    wide = await page.ev("(() => { const s = document.querySelector('.inp-scroll'); return [s.scrollWidth - s.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth]; })()")
    page.check(wide == [0, 0], 'the page is wider than the phone by %s' % wide)
    out = await page.ev("[...document.querySelectorAll('.inp-row :is(input, button)')].filter((e) => e.checkVisibility()).filter((e) => { const r = e.getBoundingClientRect(), f = document.querySelector('.inp-scroll').getBoundingClientRect(); return r.left < f.left - 1 || r.right > f.right + 1; }).length")
    page.check(out == 0, '%s boxes stand outside the table' % out)
    named = await page.ev("%s.filter((r) => ![...r.querySelectorAll('.inp-name, .inp-what, .inp-label')].some((e) => e.textContent && e.checkVisibility())).length" % ROWS)
    page.check(named == 0, '%s rows say nothing of what they are' % named)
    small = await page.ev("[...document.querySelectorAll('.inp-row :is(input, button)')].filter((e) => e.checkVisibility() && (e.getBoundingClientRect().height < 32 || e.getBoundingClientRect().width < 32)).map((e) => e.className + '/' + (e.dataset.cell ?? ''))")
    page.check(small == [], 'too small for a finger: %s' % small[:6])
    x, y = await page.at(cell('flush_rate'))
    await page.cmd('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
    await page.cmd('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    page.check(await page.wait(CARET + "?.[0] === 'flush_rate'"), 'a finger on a box leaves the caret at %s' % await page.ev(CARET))
    await page.key('a', META)
    await page.type('0.002')
    await page.key('Enter')
    page.check(await page.wait(cell('flush_rate') + ".value === '0.002' && !document.querySelector('#undo').disabled"), 'typed on a phone: %s' % await page.ev(cell('flush_rate') + '.value'))
    await page.quiet()


main(typing, finding, spreadsheet, there_and_back, windows, a_large_one, on_a_phone)

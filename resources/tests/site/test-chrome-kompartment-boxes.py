"""Kompartment: what is typed in a window is read as it stands, refused with the reason, or kept until it can be read.

A number read as far as it goes, a box emptied and taken for nothing, a table thrown away for one bad line: each of them
gives a model somebody did not write. With real presses and typing:

  - `1/2`, `5%` and `3 m3` in a distribution are no numbers: the box is marked, it is said which, and *Done* waits;
  - what a file has where a number goes stays there: `1,5` is shown as the number the box reads, and said, a word stands in
    its box to be put right, and closed without *Done* the window leaves the file's own;
  - a list of values is offered no truncation, one that a file has on it can be taken away, and a word or a gap in it keeps
    its place, with what a run makes of it; a cut so far out that a run cannot tell its values apart is told of;
  - an emptied *Value* gets its number back and it is said; at one index an emptied box goes back to the parameter's own;
  - a weight of nothing in *Optimise* stays as it was typed, and the search waits with the reason;
  - points that are no table stay in their box while something else of the block is changed, and when the window is closed
    they are said, with a way back to them; those of one index likewise, with the parts folded out as they were;
  - *Use the default size* is about the block the window is of, and not its namesake in another sub-system;
  - ⌘Z over a window does nothing to the model behind it, so that what the window was opened on is still there for *Done*;
  - at one index, *Use the parameter's own* is what takes a distribution away, and there is no such button without one;
  - and when the last row of a narrowed table of inputs goes with what was typed in it, the keyboard has a place to be.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
from kompartment_driver import IDLE, META, SAID, main
from kompartment_files import SHUT, words
from kompartment_runs import STRIP

WINDOW = "[...document.querySelectorAll('dialog[open]')].at(-1)"
#: The boxes of the front window that are on show, and what stands under them.
BOXES = "[...%s.querySelectorAll('input')].filter((i) => i.getClientRects().length)" % WINDOW
FOOT = "(%s.querySelector('.pdf-foot, .modal-foot')?.innerText ?? '').replace(/\\s+/g, ' ')" % WINDOW
TEXT = "%s.innerText.replace(/\\s+/g, ' ')" % WINDOW


def button(text):
    return "[...%s.querySelectorAll('button')].find((b) => !b.hidden && b.textContent.trim() === %s)" % (WINDOW, words(text))


def labelled(name):
    return "[...%s.querySelectorAll('[aria-label]')].find((b) => b.getAttribute('aria-label') === %s)" % (WINDOW, words(name))


async def opened(browser, model):
    page = await browser.open('?model=%s&theme=light' % model)
    await page.need(IDLE, 'the page is not ready')
    return page


async def over(page, box, text, key='Tab'):
    """A box typed over, and left."""
    await page.click(box)
    await page.key('a', META)
    await (page.type(text) if text else page.key('Delete'))
    if key:
        await page.key(key)


async def settings(page, name):
    """The settings of a block, by its row in the tree, with everything in them folded out."""
    await page.click("document.querySelector('[role=treeitem][data-key=%s]')" % words('b:' + name), clicks=2)
    await page.need("document.querySelector('dialog[open] .insp-row')", 'the settings of %s do not open' % name)
    await page.ev("%s.querySelectorAll('details').forEach((d) => { d.open = true; }); true" % WINDOW)


async def shut(page):
    """Every window closed, one Escape after another."""
    for _ in range(5):
        if await page.ev(SHUT):
            return
        await page.key('Escape')
        await page.wait(SHUT, 1)
    raise AssertionError('a window stays open')


def named(blocks, name):
    return next(b for b in blocks if b['name'] == name)


def of_index(block, index):
    """What a block has of its own at one index."""
    return [e for e in block.get('entries', []) if index in e['index'].values()]


# --- numbers ------------------------------------------------------------------------------------------------------------------------

async def half_a_number(browser):
    page = await opened(browser, 'exponential-decay.json')
    await page.apply("m.parameters.find((p) => p.name === 'k').pdf = { kind: 'norm', params: { mean: 1, sd: 0.1 } }")
    await settings(page, 'k')
    await page.click("document.querySelector('dialog[open] .insp-pdf')")
    await page.need("document.querySelectorAll('dialog[open]').length === 2", 'the distribution does not open')
    mean = BOXES + '[0]'
    for text in ('1/2', '5%', '3 m3', '2e-3 1/year'):
        await over(page, mean, text)
        now = await page.ev("[%s.value, %s.getAttribute('aria-invalid')]" % (mean, mean))
        page.check(now == [text, 'true'], '%r as the mean: the box says %s' % (text, now))
        page.check(await page.ev(button('Done') + '.disabled'), '%r as the mean: Done is there to be pressed, with %s under the boxes' % (text, await page.ev(FOOT)))
    page.check('is not a number' in await page.ev(TEXT), 'it is not said why: %s' % await page.ev(TEXT))
    await over(page, mean, '0.5')
    page.check(await page.ev("%s.getAttribute('aria-invalid') !== 'true' && !%s.disabled" % (mean, button('Done'))), 'put right, Done still waits: %s' % await page.ev(FOOT))
    await page.click(button('Done'))
    await shut(page)
    page.check(named((await page.model())['parameters'], 'k')['pdf']['params'] == {'mean': 0.5, 'sd': 0.1}, 'the model has %s' % named((await page.model())['parameters'], 'k')['pdf'])
    await page.quiet()


async def spread_of_k(page, pdf):
    """k given this distribution on the JSON tab, and the window of it opened."""
    await page.apply("m.parameters.find((p) => p.name === 'k').pdf = %s" % pdf)
    await settings(page, 'k')
    await page.click("document.querySelector('dialog[open] .insp-pdf')")
    await page.need("document.querySelectorAll('dialog[open]').length === 2", 'the distribution does not open')


async def kept_in(page):
    return named((await page.model())['parameters'], 'k')['pdf']


async def warned(page):
    """What the strip over the tabs says of the model."""
    return ' '.join(await page.ev(STRIP))


async def what_the_file_has(browser):
    page = await opened(browser, 'exponential-decay.json')
    top = "%s.querySelector('[data-pdf=max]')" % WINDOW
    await spread_of_k(page, "{ kind: 'unif', params: { min: 0.5, max: '1,5' } }")
    page.check('maximum is not a number' in await warned(page), 'the warnings say %s' % await warned(page))
    page.check(await page.ev(top + '.value') == '1.5', 'the box has %r' % await page.ev(top + '.value'))
    page.check('Maximum is written ‘1,5’ in the model, which no run can read' in await page.ev(TEXT), 'the window says %s' % await page.ev(TEXT))
    await shut(page)
    page.check((await kept_in(page))['params'] == {'min': 0.5, 'max': '1,5'}, 'closed without Done, the model has %s' % await kept_in(page))
    await settings(page, 'k')
    await page.click("document.querySelector('dialog[open] .insp-pdf')")
    await page.click(button('Done'))
    await shut(page)
    page.check((await kept_in(page))['params'] == {'min': 0.5, 'max': 1.5}, 'after Done the model has %s' % await kept_in(page))
    page.check('not a number' not in await warned(page), 'put right, the warnings say %s' % await warned(page))
    # A word waits in its box; the part a cut is in is folded out where there is one.
    for key, pdf, right in (('max', "{ kind: 'unif', params: { min: 0.5, max: 'much' } }", ['params', 'max']),
                            ('trmax', "{ kind: 'unif', params: { min: 0.5, max: 3 }, trmax: 'much' }", ['trmax'])):
        box = "%s.querySelector('[data-pdf=%s]')" % (WINDOW, key)
        await spread_of_k(page, pdf)
        now = await page.ev("[%s.value, %s.getAttribute('aria-invalid'), %s.disabled, %s.getClientRects().length > 0]" % (box, box, button('Done'), box))
        page.check(now == ['much', 'true', True, True], '%s: %s' % (key, now))
        page.check((await page.ev(TEXT)).count('is not a number') == 1 and 'do not describe' not in await page.ev(TEXT), '%s: the window says %s' % (key, await page.ev(TEXT)))
        await over(page, box, '2')
        await page.click(button('Done'))
        await shut(page)
        found = await kept_in(page)
        for part in right:
            found = found[part]
        page.check(found == 2, '%s: the model has %s' % (key, await kept_in(page)))
    # What is typed in the window is the model's when Done says so, and not before.
    await spread_of_k(page, "{ kind: 'unif', params: { min: 0.5, max: 3 } }")
    await over(page, top, '2')
    await shut(page)
    await settings(page, 'k')
    says = await page.ev("document.querySelector('dialog[open] .insp-pdf').textContent")
    page.check('max 3' in says, 'typed over and closed without Done, the settings say %s' % says)
    await page.quiet()


async def a_list_of_values(browser):
    page = await opened(browser, 'exponential-decay.json')
    cut = "%s.querySelector('details.pdf-trunc')" % WINDOW
    listed = "Array.from({ length: 100 }, (_, i) => 1 + i / 100)"
    await spread_of_k(page, "{ kind: 'norm', params: { mean: 1, sd: 0.01 } }")
    page.check(await page.ev('!!' + cut), 'a normal is offered no truncation')
    await shut(page)
    await spread_of_k(page, "{ kind: 'pg', values: %s, inorder: true, pos: 0 }" % listed)
    page.check(await page.ev('!' + cut), 'a list of values is offered a truncation')
    await shut(page)
    # One that is there is shown, open, with what it comes to, and can be taken away.
    await spread_of_k(page, "{ kind: 'pg', values: %s, inorder: true, pos: 0, trmax: 1.5 }" % listed)
    page.check(await page.ev(cut + '.open'), 'the truncation of a list is folded in')
    page.check('A list of values is not truncated: a run draws every value in it' in await page.ev(TEXT), 'the window says %s' % await page.ev(TEXT))
    await over(page, "%s.querySelector('[data-pdf=trmax]')" % WINDOW, '')
    page.check('not truncated' not in await page.ev(TEXT), 'emptied, the window says %s' % await page.ev(TEXT))
    await page.click(button('Done'))
    await shut(page)
    now = await kept_in(page)
    page.check(now.get('trmax') is None and len(now['values']) == 100, 'the model has %s' % {k: v for k, v in now.items() if k != 'values'})
    # A gap and a word stay where they are.
    await spread_of_k(page, "{ kind: 'pg', values: [1, null, 3, 'none', '4'], inorder: true, pos: 0 }")
    says = '2 of the 5 values in its list are not numbers, and each gives its realisation the value of the one before it.'
    page.check(says in await page.ev(TEXT), 'the window says %s' % await page.ev(TEXT))
    page.check(says in await warned(page), 'the warnings say %s' % await warned(page))
    page.check(await page.ev("%s.querySelector('.pdf-values').value" % WINDOW) == '1\n\n3\nnone\n4', 'the box has %r' % await page.ev("%s.querySelector('.pdf-values').value" % WINDOW))
    await page.click(button('Done'))
    await shut(page)
    page.check((await kept_in(page))['values'] == [1, None, 3, 'none', 4], 'the model has %s' % await kept_in(page))
    await spread_of_k(page, "{ kind: 'norm', params: { mean: 1, sd: 0.01 }, trmin: 1.072 }")
    page.check('so far out in the tail of the curve that a run cannot tell its values apart' in await page.ev(TEXT), 'of a far cut the window says %s' % await page.ev(TEXT))
    await page.quiet()


async def emptied(browser):
    page = await opened(browser, 'biosphere.json')
    await settings(page, 'intake')
    value = "[...document.querySelectorAll('dialog[open] .insp-row')].find((r) => /^Value/.test(r.querySelector('.insp-label')?.textContent ?? '')).querySelector('input')"
    was = await page.ev(value + '.value')
    await over(page, value, '')
    page.check(await page.ev(value + '.value') == was, 'an emptied value is now %r' % await page.ev(value + '.value'))
    page.check(any('has to be a number' in s for s in await page.ev(SAID)), 'it is not said: %s' % await page.ev(SAID))
    await shut(page)
    # At an index it is the number of the index that goes, and the parameter's own that is used.
    await settings(page, 'Kd')
    cell = labelled('Se-79: value')
    await page.need(cell, 'there is no box for Se-79')
    await over(page, cell, '')
    now = await page.ev(cell + '.value')
    await shut(page)
    model = await page.model()
    kd = named(model['parameters'], 'Kd')
    left = of_index(kd, 'Se-79')
    page.check(not any('value' in e for e in left), 'an emptied box at an index leaves %s' % left)
    page.check(now == '%g' % kd['value'], 'the box says %r, where the parameter has %s' % (now, kd['value']))
    page.check(named(model['parameters'], 'intake')['value'] == float(was), 'the model has %s' % named(model['parameters'], 'intake'))
    await page.quiet()


async def a_weight_of_nothing(browser):
    page = await opened(browser, 'exponential-decay.json')
    await page.command('Optimise…', "document.querySelector('dialog[open] .opt-adds')")
    for what, name in (('Add endpoints…', 'y'), ('Add parameters…', 'k')):
        await page.click(button(what))
        row = "[...%s.querySelectorAll('.pick-row')].find((r) => r.querySelector('.pick-name').textContent === %s)" % (WINDOW, words(name))
        await page.need(row, '%s is not there to be added' % name)
        await page.click(row + ".querySelector('input')")
        await page.click("[...%s.querySelectorAll('button')].find((b) => /^Add/.test(b.textContent.trim()) && !b.closest('.pick-head'))" % WINDOW)
        await page.need("!%s.querySelector('.pick-row')" % WINDOW, 'the window to pick from stays')
    await over(page, labelled('What y should be'), '0.5')
    weight = labelled('The weight of y')
    go = button('Optimise')
    page.check(not await page.ev(go + '.disabled'), 'set up, the search cannot be begun: %s' % await page.ev(FOOT))
    for text in ('0', 'abc', '-3'):
        await over(page, weight, text)
        page.check(await page.ev(weight + '.value') == text, 'a weight of %r is now %r' % (text, await page.ev(weight + '.value')))
        page.check(await page.ev(go + '.disabled') and ('weight' in await page.ev(FOOT) or 'is not a number' in await page.ev(FOOT)), 'with a weight of %r the search can be begun: %s' % (text, await page.ev(FOOT)))
    await over(page, weight, '2')
    page.check(not await page.ev(go + '.disabled'), 'with a weight of 2 it still waits: %s' % await page.ev(FOOT))
    await shut(page)
    await page.quiet()


# --- points -------------------------------------------------------------------------------------------------------------------------

AREA = "document.querySelector('dialog[open] textarea.lk-text')"
POINTS = "[%s.value, document.querySelector('dialog[open] .lk-status').textContent]" % AREA
BACK = "[...document.querySelectorAll('#flash:not([hidden]) .flash-act')].find((b) => /Back to it/.test(b.textContent))"
UNIT = "[...document.querySelectorAll('dialog[open] .insp-row')].find((r) => /^Unit/.test(r.querySelector('.insp-label')?.textContent ?? '')).querySelector('input')"


async def points_not_read(browser):
    page = await opened(browser, 'exponential-decay.json')
    await page.apply("m.lookups = [{ name: 'L', unit: 'm', argument: 'time', points: [[0, 1], [10, 2]] }]")
    await settings(page, 'L')
    # A bad line, and then the points as the model has them: there is nothing left that could not be read.
    await over(page, AREA, '0 1\n10 x')
    await over(page, AREA, '0 1\n10 2')
    await over(page, UNIT, 'g')
    page.check(await page.ev(POINTS) == ['0, 1\n10, 2', '2 points'], 'typed as they were, the points are %s' % await page.ev(POINTS))
    await over(page, AREA, '0 1\n5 7\n10 abc')
    typed = await page.ev(POINTS)
    page.check(typed[0] == '0 1\n5 7\n10 abc' and '10 abc' in typed[1], 'three lines, one of them bad: %s' % typed)
    # Another setting of the block, which draws the window again.
    await over(page, UNIT, 'kg')
    page.check(await page.ev(POINTS) == typed, 'after the unit the points are %s' % await page.ev(POINTS))
    await shut(page)
    page.check(await page.wait("%s.some((s) => /the points of .L. is not in the model/.test(s)) && !!%s" % (SAID, BACK), 5), 'closed, it is not said that the points are not taken: %s' % await page.ev(SAID))
    # The way back to them, and the bad line put right.
    await page.click(BACK)
    await page.need(AREA, 'the way back leads nowhere')
    page.check((await page.ev(POINTS))[0] == typed[0], 'what was typed is gone: %s' % await page.ev(POINTS))
    page.check(await page.ev('document.activeElement === ' + AREA), 'the keyboard is not in the box')
    await page.ev("(() => { const a = %s; a.setSelectionRange(a.value.length - 3, a.value.length); return true; })()" % AREA)
    await page.type('9')
    before = len(await page.ev(SAID))
    await shut(page)
    model = await page.model()
    page.check(model['lookups'][0]['points'] == [[0, 1], [5, 7], [10, 9]] and model['lookups'][0]['unit'] == 'kg', 'the model has %s' % model['lookups'][0])
    page.check(len(await page.ev(SAID)) <= before and not await page.ev('!!' + BACK), 'put right, it is still said to be unread: %s' % await page.ev(SAID))
    await page.quiet()


async def points_of_one_index(browser):
    page = await opened(browser, 'lookup-driver.json')
    await page.apply("m.index_lists = [...(m.index_lists ?? []), { name: 'Site', indices: ['n', 's'] }]; "
                     "m.lookups.push({ name: 'Tab', points: [[0, 1], [1, 2]], argument: 'time', index_lists: ['Site'], unit: 'm' })")
    await page.click("document.querySelector('[role=treeitem][data-key=\"b:Tab\"]')", clicks=2)
    part = "[...document.querySelectorAll('dialog[open] details.insp-entry-table')].at(-1)"
    await page.need(part, 'the table has no points per index')
    await page.click(part + ".querySelector('summary')")
    await page.need(part + '.open', 'the part does not fold out')
    box = part + ".querySelector('textarea')"
    await over(page, box, '0 4\n3 5')
    page.check(await page.wait(part + '.open', 2) and await page.ev(box + '.value') == '0, 4\n3, 5', 'points of one index, and the part is %s with %r' % (await page.ev(part + '.open'), await page.ev(box + '.value')))
    await over(page, box, '0 4\n3 x')
    await over(page, UNIT, 'mm')
    page.check(await page.ev('%s.open && %s.value' % (part, box)) == '0 4\n3 x', 'after the unit the part is %s with %r' % (await page.ev(part + '.open'), await page.ev(box + '.value')))
    await shut(page)
    page.check(await page.wait("%s.some((s) => /.Tab. at s/.test(s)) && !!%s" % (SAID, BACK), 5), 'closed, it is not said at which index: %s' % await page.ev(SAID))
    await page.click(BACK)
    await page.need(part + '?.open', 'the way back does not fold the part out')
    page.check(await page.ev(box + '.value') == '0 4\n3 x' and await page.ev('document.activeElement === ' + box), 'the way back leads to %r' % await page.ev(box + '.value'))
    await shut(page)
    at = of_index(named((await page.model())['lookups'], 'Tab'), 's')
    page.check(len(at) == 1 and at[0]['points'] == [[0, 4], [3, 5]], 'the model has %s at the index' % at)
    await page.quiet()


# --- which block, and which step ----------------------------------------------------------------------------------------------------

async def a_size_of_its_own(browser):
    page = await opened(browser, 'exponential-decay.json')
    await page.apply("""Object.assign(m, { compartments: [{ name: 'Soil', initial: '100', unit: 'Bq' }, { name: 'Soil', system: 'Bio', initial: '0', unit: 'Bq' }], parameters: [], expressions: [],
      transfers: [{ name: 'AB', from: 'Soil', to: 'Bio.Soil', rate: '0.1' }], views: undefined, layout: { Soil: { x: 10, y: 10, w: 200, h: 90 }, 'Bio.Soil': { x: 10, y: 10, w: 220, h: 110 } } })""")
    await page.click("document.querySelector('#blocklist [data-key=Bio] .twisty')")
    await settings(page, 'Bio.Soil')
    sizes = "['Width', 'Height'].map((l) => document.querySelector(`dialog[open] [aria-label=\"${l}\"]`).value)"
    page.check(await page.ev(sizes) == ['220', '110'], 'the block is %s' % await page.ev(sizes))
    await page.click(labelled('Use the default size'))
    await page.need("%s.join() !== '220,110'" % sizes, 'the size stays as it was')
    await shut(page)
    layout = (await page.model())['layout']
    page.check([layout['Soil'].get('w'), layout['Soil'].get('h')] == [200, 90], 'its namesake outside lost its size: %s' % layout['Soil'])
    page.check('w' not in layout['Bio.Soil'], 'its own is kept: %s' % layout['Bio.Soil'])
    await page.quiet()


async def undo_behind_a_window(browser):
    page = await opened(browser, 'exponential-decay.json')
    await settings(page, 'y0')
    value = "[...document.querySelectorAll('dialog[open] .insp-row')].find((r) => /^Value/.test(r.querySelector('.insp-label')?.textContent ?? '')).querySelector('input')"
    await over(page, value, '7')
    await shut(page)
    await settings(page, 'k')
    await page.click("document.querySelector('dialog[open] .insp-pdf')")
    await page.need("document.querySelectorAll('dialog[open]').length === 2", 'the distribution does not open')
    await over(page, BOXES + '[0]', '0.1')
    await over(page, BOXES + '[1]', '0.01')
    await page.ev("%s.querySelector('select').focus(); true" % WINDOW)
    steps = await page.ev("document.querySelector('#undo').title")
    await page.key('z', META)
    page.check(await page.ev("document.querySelector('#undo').title") == steps and not any('Undid' in s for s in await page.ev(SAID)), 'the model behind the window is taken a step back: %s' % await page.ev(SAID))
    await page.click(button('Done'))
    await shut(page)
    parameters = (await page.model())['parameters']
    page.check(named(parameters, 'y0')['value'] == 7, 'the edit before is gone: %s' % named(parameters, 'y0'))
    page.check(named(parameters, 'k').get('pdf', {}).get('params', {}).get('mean') == 0.1, 'what the window had is gone: %s' % named(parameters, 'k'))
    # With no window up it is a step of the model's.
    await page.tab('build')
    await page.key('z', META)
    page.check(await page.wait("%s.some((s) => /Undid/.test(s))" % SAID, 10), 'without a window ⌘Z does nothing')
    await page.quiet()


async def no_distribution_at_an_index(browser):
    page = await opened(browser, 'biosphere.json')
    await page.apply("""const kd = m.parameters.find((p) => p.name === 'Kd'); kd.pdf = { kind: 'unif', params: { min: 1, max: 2 } };
      kd.entries.forEach((e, i) => { delete e.pdf; if (i === 0) e.pdf = { kind: 'norm', params: { mean: 3, sd: 1 } }; })""")
    await settings(page, 'Kd')
    cells = "[...document.querySelectorAll('dialog[open] .insp-entry-pdf')]"
    own = "%s.map((c) => [c.getAttribute('aria-label'), c.classList.contains('is-own')])" % cells
    page.check([k for k, (_, mine) in enumerate(await page.ev(own)) if mine] == [0], 'the indices with one of their own: %s' % await page.ev(own))
    feet = "[...%s.querySelectorAll('.pdf-foot button')].filter((b) => !b.hidden && !b.disabled).map((b) => b.textContent)" % WINDOW
    # One that goes by the parameter's has nothing of its own to take away.
    await page.click(cells + '[1]')
    await page.need("document.querySelectorAll('dialog[open]').length === 2", 'the distribution does not open')
    said = await page.ev(feet)
    page.check(not any('own' in b.lower() or 'No distribution' in b for b in said), 'where there is none of its own there is %s' % said)
    await page.key('Escape')
    await page.need("document.querySelectorAll('dialog[open]').length === 1", 'the distribution stays open')
    await page.click(cells + '[0]')
    await page.need("document.querySelectorAll('dialog[open]').length === 2", 'the distribution does not open')
    use = "[...%s.querySelectorAll('.pdf-foot button')].find((b) => /^Use the parameter.s own$/.test(b.textContent.trim()))" % WINDOW
    page.check(await page.ev('!!%s && !%s.disabled' % (use, use)), 'where it has one of its own there is %s' % await page.ev(feet))
    await page.click(use)
    await page.need("document.querySelectorAll('dialog[open]').length === 1", 'the window of the distribution stays')
    page.check(not any(mine for _, mine in await page.ev(own)), 'it still has one of its own: %s' % await page.ev(own))
    await shut(page)
    kd = named((await page.model())['parameters'], 'Kd')
    page.check(kd['pdf']['kind'] == 'unif' and not any('pdf' in e for e in kd['entries']), 'the model has %s' % kd)
    await page.quiet()


async def the_last_row(browser):
    page = await opened(browser, 'exponential-decay.json')
    await page.apply("""m.parameters = [1, 2, 3].map((k) => ({ name: 'a' + k, value: k })).concat(m.parameters.map((p) => ({ ...p, unit: p.unit || 'm' })));
      for (const kind of ['compartments', 'transfers', 'expressions']) for (const b of m[kind] ?? []) b.unit = b.unit || 'm'""")
    await page.tab('inputs')
    await page.ev("(() => { const s = document.querySelector('#panel-inputs .inp-show select'); s.value = 'unitless'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()")
    rows = "[...document.querySelectorAll('#panel-inputs tr.inp-row')].map((r) => r.querySelector('.inp-name').textContent)"
    await page.need("%s.join() === 'a1,a2,a3'" % rows, 'the blocks without a unit are %s' % await page.ev(rows))
    box = "[...document.querySelectorAll('#panel-inputs input')].find((i) => i.getAttribute('aria-label') === 'Unit of %s')"
    # Upwards out of the last row: to the one above it.
    await page.click(box % 'a3')
    await page.type('m')
    await page.key('ArrowUp')
    await page.need("%s.join() === 'a1,a2'" % rows, 'with a unit, a3 is still among them')
    page.check(await page.ev("document.activeElement === " + box % 'a2'), 'the keyboard is at %s' % await page.where())
    for left in ('a1', ''):
        await page.type('m')
        await page.key('Enter')
        await page.need('%s.join() === %s' % (rows, words(left)), 'the rows are %s' % await page.ev(rows))
        where = "((a) => a && a !== document.body && !!a.closest('#panel-inputs'))(document.activeElement)"
        page.check(await page.ev(where), 'with %s left the keyboard is on %s' % (left or 'nothing', await page.ev("document.activeElement?.outerHTML.slice(0, 120)")))
    await page.quiet()


main(half_a_number, what_the_file_has, a_list_of_values, emptied, a_weight_of_nothing, points_not_read, points_of_one_index, a_size_of_its_own, undo_behind_a_window, no_distribution_at_an_index, the_last_row)

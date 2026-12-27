"""Kompartment: the keyboard has a place to be when what it stood on is gone.

A row that is deleted, a button that goes grey under its own press, a panel that goes out of sight: without a place to go
to the keyboard is on nothing, the next key does nothing, and Tab begins at the foot of the page. By keys alone, on the
bundled examples:

  - Del on a block in the tree goes to the row now at its place; a row moved to the other of two trees likewise, and from
    a button between them that has nothing more to do to the one that has;
  - Tab closes an open menu and goes on from the button that opened it, and Home and End go to its ends;
  - a tab gone to by name has the keyboard, and so has the one a link in a window or a button of another tab leads to; \u2018Enter\u2019 in the command box does
    nothing where what is listed only comes near what was typed;
  - the (i) of the run's bar on the Matrix tab gives the keyboard back to itself, and not to the one of its namesake;
  - in the App designer Enter or Space on a part gone to with Tab leads to the settings of that part, Del leaves the
    keyboard on the part beside it, Undo where it was, and an app that is left gives it to *Run app*; in the running app
    *Reset view* goes away under its press and the picture has the keyboard;
  - right and left arrow in a list to choose one from choose nothing;
  - and the Help is read again after a reading that failed.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. pylab/tests/webkit.py and firefox.py stand in for Chrome's port, and the
test runs in Safari's engine and in Firefox as it is. Exit status is 0 when every check passes.
"""
from kompartment_driver import IDLE, META, RAN, SHIFT, main
from kompartment_files import SHUT, words

#: What has the keyboard, in words, and nothing where nothing has.
CALLED = """window.__called = (a) => (!a || a === document.body || !a.getClientRects().length ? 'nothing' : [a.tagName.toLowerCase(), a.id || a.dataset?.key || a.dataset?.tab || a.dataset?.info || '',
  (a.getAttribute('aria-label') || a.textContent || '').replace(/\\\\s+/g, ' ').trim().slice(0, 60)].filter(Boolean).join(' '));"""
ON = 'window.__called(document.activeElement)'
WINDOW = "[...document.querySelectorAll('dialog[open]')].at(-1)"
TAB = "document.querySelector('.tab[aria-selected=\"true\"]').dataset.tab"
SHOWN = "((n) => !!n && n.getClientRects().length > 0)"


async def opened(browser, model='biosphere.json', more='', run=False, prelude='', **size):
    page = await browser.open('?model=%s&theme=light%s' % (model, more), prelude=CALLED + prelude, **size)
    await page.need(IDLE, 'the page is not ready')
    if run:
        await page.click("document.querySelector('#run')")
        await page.need(RAN, 'the model does not run')
    return page


async def at(page, find, what):
    """The keyboard put on something, as if one had come to it with Tab."""
    await page.need('%s(%s)' % (SHOWN, find), 'there is no %s' % what)
    await page.ev('%s.focus(); true' % find)
    await page.need('document.activeElement === %s' % find, '%s does not take the keyboard: it is on %s' % (what, await page.ev(ON)))


async def by_name(page, text):
    """Something done by its name in the command box, by Enter."""
    await page.key('k', META)
    await page.need("document.querySelector('dialog[open] .cmd-box')", 'the command box does not open')
    await page.type(text)
    await page.need("document.querySelector('.cmd-row')", 'nothing goes by %s' % text)
    await page.key('Enter')


# --- rows and buttons that go -------------------------------------------------------------------------------------------------------

TREE = "[...document.querySelectorAll('#blocklist .trow')]"


async def a_block_deleted(browser):
    page = await opened(browser)
    # Two that nothing else in the model reads: in the middle of the tree, and at the end of it.
    await page.apply("m.parameters.push({ name: 'ledig', value: 1 }, { name: 'zz', value: 1 })")
    names = TREE + ".map((r) => r.dataset.key ?? r.textContent)"
    await at(page, "document.querySelector('#blocklist .trow[tabindex=\"0\"]')", 'row of the tree')
    await page.key('Home')
    before, here = await page.ev(names), 'b:ledig'
    k = before.index(here)
    for _ in range(k - before.index(await page.ev('document.activeElement.dataset.key'))):
        await page.key('ArrowDown')
    page.check(await page.ev('document.activeElement.dataset.key') == here, 'the arrows lead to %s' % await page.ev(ON))
    await page.key('Enter')
    await page.key('Delete')
    await page.need('!%s.includes(%s)' % (names, words(here)), 'the block is not deleted')
    page.check(await page.wait("document.activeElement.dataset?.key === %s" % words(before[k + 1]), 3), 'with %s deleted the keyboard is on %s, and %s stands at its place' % (here, await page.ev(ON), before[k + 1]))
    await page.key('ArrowUp')
    page.check(await page.ev('document.activeElement.dataset?.key ?? null') == before[k - 1], 'the arrow up leads to %s' % await page.ev(ON))
    # The last one of all: to the one before it.
    await page.key('End')
    rows = await page.ev(names)
    await page.key('Enter')
    await page.key('Delete')
    await page.need('%s.length < %d' % (names, len(rows)), 'the last block is not deleted')
    page.check(await page.wait("document.activeElement === %s.at(-1)" % TREE, 3), 'with the last one deleted the keyboard is on %s' % await page.ev(ON))
    await page.quiet()


async def a_row_moved(browser):
    page = await opened(browser)
    await page.command('Save or export…', "document.querySelector('dialog[open] .save-kind')")
    await at(page, "[...document.querySelectorAll('dialog[open] .save-kind')].find((b) => /^Data/.test(b.textContent.trim()))", 'data to save')
    await page.key('Enter')
    trees = "[...document.querySelectorAll('dialog[open] [role=tree]')]"
    await page.need(trees + '.length === 2', 'there are not two trees')
    held = trees + ".map((t) => t.querySelectorAll('.trow').length)"
    # Of parameters everything is in the second to begin with: the answers' own side.
    side = await page.ev(held + '.findIndex((n) => n > 4)')
    await at(page, trees + "[%d].querySelector('.trow[tabindex=\"0\"]')" % side, 'row of the tree')
    await page.key('ArrowDown')
    await page.key('ArrowDown')
    place = "[...%s[%d].querySelectorAll('.trow')].indexOf(document.activeElement)" % (trees, side)
    k = await page.ev(place)
    for time in ('once', 'twice'):
        was = await page.ev(held)
        await page.key('Enter')
        await page.need('%s.join() !== %s' % (held, words(','.join(map(str, was)))), 'Enter moves nothing the %s: %s' % (time, await page.ev(held)))
        page.check(await page.ev(place) in (k - 1, k, k + 1), 'moved %s, the keyboard is on %s, from the row %d' % (time, await page.ev(ON), k))
    # By the buttons between the trees: one that has nothing more to do goes grey under its own press.
    buttons = "[...document.querySelectorAll('dialog[open] .dual-moves button')]"
    grey = []
    for i in range(await page.ev(buttons + '.length')):
        if await page.ev('%s[%d].disabled' % (buttons, i)):
            continue
        await at(page, '%s[%d]' % (buttons, i), 'button between the trees')
        await page.key('Enter')
        await page.need("document.activeElement !== document.body || %s[%d].disabled" % (buttons, i), 'the button does nothing')
        if await page.ev('%s[%d].disabled' % (buttons, i)):
            grey.append(await page.ev("%s[%d].getAttribute('aria-label')" % (buttons, i)))
        page.check(await page.ev(ON) != 'nothing', 'after %s the keyboard is on nothing' % await page.ev("%s[%d].getAttribute('aria-label')" % (buttons, i)))
    page.check(len(grey) > 0, 'none of the buttons went grey under its own press')
    await page.quiet()


# --- menus and tabs -----------------------------------------------------------------------------------------------------------------

async def a_menu_left(browser):
    page = await opened(browser)
    opener = "[...document.querySelectorAll('button[aria-haspopup]')].find((b) => /Analyse/.test(b.textContent) && b.getClientRects().length)"
    items = "[...document.querySelectorAll('.menu-panel [role=menuitem]:not([disabled]):not([aria-disabled=true])')]"
    for back in (0, SHIFT):
        await at(page, opener, 'Analyse')
        await page.key('Enter')
        await page.need(items + '.length > 3', 'the menu does not open')
        await page.key('End')
        page.check(await page.ev('document.activeElement === %s.at(-1)' % items), 'End goes to %s' % await page.ev(ON))
        await page.key('Home')
        page.check(await page.ev('document.activeElement === %s[0]' % items), 'Home goes to %s' % await page.ev(ON))
        await page.key('Tab', back)
        page.check(await page.wait("!document.querySelector('.menu-panel')", 3), 'the menu stays open over the page when Tab leaves it')
        # What is after the opener among all that Tab comes to, or before it.
        stops = """(() => { const all = [...document.querySelectorAll('button, a[href], input, select, textarea, [tabindex="0"]')].filter((n) => n.tabIndex >= 0 && !n.disabled && n.getClientRects().length && !n.closest('[inert]'));
          return all.indexOf(document.activeElement) - all.indexOf(%s); })()""" % opener
        page.check(await page.ev(stops) == (-1 if back else 1), 'Tab%s out of the menu leads to %s' % (' backwards' if back else '', await page.ev(ON)))
    await page.quiet()


async def a_tab_by_name(browser):
    page = await opened(browser, run=True)
    for start, find, name, goes in (('inputs', "document.querySelector('#panel-inputs input[type=search], #panel-inputs .inp-find input, #panel-inputs input')", 'Chart', 'chart'),
                                    ('chart', "[...document.querySelectorAll('#panel-chart button, #panel-chart select')].find((b) => b.getClientRects().length)", 'Table', 'table'),
                                    ('help', "document.querySelector('.help-search')", 'JSON', 'model')):
        await page.tab(start)
        await at(page, find, 'control on the tab')
        await by_name(page, name)
        await page.need("%s === %s" % (TAB, words(goes)), 'the tab %s is not gone to' % name)
        page.check(await page.wait("document.activeElement === document.querySelector('.tab[data-tab=\"%s\"]')" % goes, 3), 'on %s by its name, the keyboard is on %s' % (name, await page.ev(ON)))
    # A window with a link to another tab.
    await page.tab('inputs')
    await at(page, "[...document.querySelectorAll('#panel-inputs .inp-block')].find((b) => b.textContent === 'doseCoeff')", 'settings of doseCoeff')
    await page.key('Enter')
    link = "[...document.querySelectorAll('dialog[open] button, dialog[open] a')].find((b) => /Edit the lists themselves/.test(b.textContent))"
    await page.need(link, 'the settings have no such link')
    await page.ev("%s.querySelectorAll('details').forEach((d) => { d.open = true; }); true" % WINDOW)
    await at(page, link, 'link to the lists')
    await page.key('Enter')
    await page.need("%s === 'indexlists'" % TAB, 'the lists are not gone to')
    page.check(await page.ev(ON) != 'nothing', 'by a link in a window, the keyboard is on nothing')
    # A button on a tab that leads to another, and is out of sight with its own: a run of a model without a block that has a value.
    await page.apply("for (const k of Object.keys(m)) delete m[k]; m.name = 'Tom'; m.functions = [{ name: 'twice', parameters: ['x'], equation: '2 * x' }]")
    await page.tab('chart')
    await page.click("document.querySelector('#run')")
    await at(page, "[...document.querySelectorAll('#panel-chart button')].find((b) => b.textContent === 'Go to Build')", 'way to the Build tab')
    await page.key('Enter')
    await page.need("%s === 'build'" % TAB, 'the Build tab is not gone to')
    page.check(await page.wait("document.activeElement === document.querySelector('.tab[data-tab=build]')", 3), 'by a button of the Chart tab, the keyboard is on %s' % await page.ev(ON))
    await page.quiet()


async def what_only_comes_near(browser):
    page = await opened(browser)
    changed = "!document.querySelector('#undo').disabled"
    # What was meant is not among what there is, and what comes nearest would do something to the model.
    for text, first in (('wasted', 'Add: Waste packages'), ('undoo', 'Undo')):
        await page.key('k', META)
        await page.need("document.querySelector('dialog[open] .cmd-box')", 'the command box does not open')
        await page.type(text)
        await page.need("/come nearest/.test(document.querySelector('dialog[open]').textContent)", 'it is not said that %r only comes near' % text)
        rows = "[...document.querySelectorAll('.cmd-row')].map((r) => (r.getAttribute('aria-selected') === 'true' ? '* ' : '') + r.querySelector('.cmd-label').textContent)"
        page.check((await page.ev(rows))[0] == first, 'of %r these come nearest, the first of them marked: %s' % (text, (await page.ev(rows))[:3]))
        await page.key('Enter')
        await page.wait('false', 0.3)
        page.check(not await page.ev(changed) and await page.ev("!!document.querySelector('dialog[open] .cmd-box')"), '%r and Enter did something' % text)
        await page.key('Escape')
        await page.need(SHUT, 'the command box stays')
    # Gone to with the arrow, it is meant.
    await page.key('k', META)
    await page.need("document.querySelector('dialog[open] .cmd-box')", 'the command box does not open')
    await page.type('wasted')
    await page.need("/come nearest/.test(document.querySelector('dialog[open]').textContent)", 'it is not said that it only comes near')
    await page.key('ArrowDown')
    await page.key('Enter')
    page.check(await page.wait(SHUT + ' && ' + changed, 5), 'gone to with the arrow, Enter does not take it')
    await page.key('z', META)
    await page.need('!(%s)' % changed, 'it is not taken back')
    # A setting by the words one has for it.
    await by_name(page, 'end time')
    await page.need(SHUT, 'the command box stays')
    page.check(await page.wait("document.activeElement?.dataset?.sim === 'end_time'", 3), '‘end time’ leads to %s' % await page.ev(ON))
    await page.quiet()


async def the_info_of_the_grid(browser):
    page = await opened(browser, run=True)
    await page.tab('matrix')
    shows = "[...document.querySelectorAll('#panel-matrix button')].find((b) => /^Show the run/.test(b.getAttribute('aria-label') || b.textContent.trim()))"
    await at(page, shows, 'way to show the run')
    await page.key('Enter')
    info = "[...document.querySelectorAll('#panel-matrix button')].find((b) => /^About A run on/.test(b.getAttribute('aria-label') ?? '') && b.getClientRects().length)"
    await at(page, info, '(i) of the bar')
    await page.key('Enter')
    await page.need("document.querySelector('.info-panel')?.getClientRects().length", 'the panel does not open')
    await page.key('Escape')
    await page.need("!document.querySelector('.info-panel')?.getClientRects().length", 'the panel does not close')
    page.check(await page.wait('document.activeElement === ' + info, 3), 'closed, the keyboard is on %s' % await page.ev(ON))
    await page.quiet()


# --- an app -------------------------------------------------------------------------------------------------------------------------

PARTS = "[...document.querySelectorAll('#panel-app .app-item')]"
LABELS = PARTS + ".map((n) => n.getAttribute('aria-label'))"


async def a_part_of_an_app(browser):
    page = await opened(browser)
    await page.tab('app')
    await page.need(PARTS + '.length > 4', 'the app has no parts')
    await page.click(PARTS + '[0]')
    for _ in range(2):
        await page.key('Tab')
    page.check(await page.ev('document.activeElement === %s[2]' % PARTS), 'two Tabs from the first part lead to %s' % await page.ev(ON))
    await page.key('Enter')
    page.check(await page.ev("%s[2].classList.contains('is-selected') && document.querySelector('#panel-app .appd-props').contains(document.activeElement)" % PARTS), 'Enter on the third part leads to %s' % await page.ev(ON))
    before = await page.ev(LABELS)
    await page.key('a', META)
    await page.type('Typed for the third')
    await page.key('Enter')
    await page.need("%s.join() !== %s" % (LABELS, words(','.join(before))), 'nothing has another name')
    now = await page.ev(LABELS)
    page.check([k for k, (a, b) in enumerate(zip(before, now)) if a != b] == [2], 'typed in the settings of the third part, these changed: %s' % [b for a, b in zip(before, now) if a != b])
    # Space on another, and Del.
    await at(page, PARTS + '[3]', 'fourth part')
    await page.key(' ')
    page.check(await page.ev("%s[3].classList.contains('is-selected')" % PARTS), 'Space does not select the part the keyboard is on')
    many = len(now)
    await at(page, PARTS + '[3]', 'fourth part')
    await page.key('Delete')
    await page.need('%s.length === %d' % (PARTS, many - 1), 'the part is not deleted')
    page.check(await page.wait("%s.includes(document.activeElement)" % PARTS, 3), 'with the part deleted the keyboard is on %s' % await page.ev(ON))
    await page.key('z', META)
    await page.need('%s.length === %d' % (PARTS, many), 'the part does not come back')
    page.check(await page.ev(ON) != 'nothing', 'after Undo the keyboard is on nothing')
    # One added from the list of them, taken back and put there again.
    kind = "[...document.querySelectorAll('#panel-app .appd-pal-item')].find((b) => /Option/.test(b.textContent))"
    await at(page, kind, 'kind of part to add')
    await page.key('Enter')
    await page.need('%s.length === %d' % (PARTS, many + 1), 'no part is added')
    for what, mods, n in (('Undo', META, many), ('Redo', META | SHIFT, many + 1)):
        await page.key('z', mods)
        await page.need('%s.length === %d' % (PARTS, n), '%s does nothing' % what)
        page.check(await page.wait("document.activeElement === " + kind, 3), 'a part added from the list, and %s: the keyboard is on %s' % (what, await page.ev(ON)))
    await page.quiet()


async def an_app_left(browser):
    page = await opened(browser, run=True)
    await page.tab('app')
    go = "[...document.querySelectorAll('#panel-app button')].find((b) => /Run app/.test(b.textContent))"
    running = SHOWN + "(document.querySelector('.app-run-body'))"
    for key, mods in (('Escape', 0), ('e', META | SHIFT)):
        await at(page, go, 'Run app')
        await page.key('Enter')
        await page.need(running, 'the app does not run')
        await page.key(key, mods)
        await page.need('!' + running, 'the app is not left')
        page.check(await page.wait('document.activeElement === ' + go, 3), 'the app left with %s, the keyboard is on %s' % (key, await page.ev(ON)))
    # A picture put back as it was: the button goes with its own press.
    await page.key('Enter')
    await page.need(running, 'the app does not run')
    await page.click("[...document.querySelectorAll('#app-run .app-run-page')].find((b) => b.textContent === 'Section')")
    await at(page, "[...document.querySelectorAll('#app-run .scene-cut-at')].find((n) => n.getClientRects().length)", 'cut of the scene')
    await page.key('ArrowRight')
    back = "[...document.querySelectorAll('#app-run button')].find((b) => /^Reset view/.test(b.textContent.trim()) && b.getClientRects().length)"
    await at(page, back, 'Reset view')
    await page.key('Enter')
    await page.need('!%s(%s)' % (SHOWN, back), 'Reset view stays')
    page.check(await page.ev("document.activeElement !== document.body && %s(document.activeElement)" % SHOWN), 'with the view put back the keyboard is on %s' % await page.ev(ON))
    await page.quiet()


# --- lists and the Help -------------------------------------------------------------------------------------------------------------

async def a_list_to_choose_from(browser):
    page = await opened(browser)
    await page.command('Limits and data…', "document.querySelector('dialog[open] button')")
    of = "[...document.querySelectorAll('dialog[open] .peak-of')]"
    names = "[...document.querySelectorAll('dialog[open] .peak-of-name')].map((n) => n.textContent)"
    if not await page.ev(of + '.length'):
        await page.click("[...document.querySelectorAll('dialog[open] button')].find((b) => /^\\\\+? ?Add a limit|^Add/.test(b.textContent.trim()))")
    await page.need(of + '.length > 0', 'there is nothing a limit is on')
    was = await page.ev(names)
    await at(page, of + '.at(-1)', 'what the limit is on')
    await page.key('Enter')
    await page.need("document.querySelectorAll('dialog[open]').length === 2", 'the list does not open')
    row = "document.activeElement.closest('.pick-row')?.querySelector('.pick-name').textContent"
    await page.key('ArrowDown')
    here = await page.ev(row)
    for key in ('ArrowRight', 'ArrowLeft'):
        await page.key(key)
        page.check(await page.ev("document.querySelectorAll('dialog[open]').length") == 2 and await page.ev(names) == was and await page.ev(row) == here, '%s in the list: %s, on %s' % (key, await page.ev(names), await page.ev(row)))
    await page.key('ArrowDown')
    page.check(await page.ev(row) not in (here, None), 'the arrow down leads to %s' % await page.ev(row))
    await page.key('Escape')
    await page.need("document.querySelectorAll('dialog[open]').length === 1", 'the list does not close')
    page.check(await page.ev(names) == was, 'Escape chose %s' % await page.ev(names))
    await page.quiet()


#: The first reading of the Guide refused, as where the line is down for a moment.
REFUSED = """;(() => { const get = window.fetch.bind(window); window.__refuse = true;
  window.fetch = (u, ...a) => (window.__refuse && /GUIDE\\.md/.test(String(u?.url ?? u)) ? Promise.reject(new TypeError('Failed to fetch')) : get(u, ...a)); })();"""


async def the_help_read_again(browser):
    page = await opened(browser, prelude=REFUSED)
    text = "(document.querySelector('#panel-help .help-doc')?.textContent ?? '').replace(/\\s+/g, ' ').trim()"
    await page.tab('help')
    await page.need('/could not be read/.test(%s)' % text, 'it is not said that the Guide could not be read: %s' % await page.ev(text + '.slice(0, 200)'))
    page.check(await page.ev("[...document.querySelectorAll('#panel-help button')].some((b) => /^Try again$/.test(b.textContent.trim()) && b.getClientRects().length)"), 'there is no way to try again')
    # The line is up again: the tab left and come back to is enough.
    await page.ev('window.__refuse = false; true')
    await page.tab('build')
    await page.tab('help')
    page.check(await page.wait('%s.length > 5000' % text, 20), 'come back to, the Guide is %s' % await page.ev(text + '.slice(0, 200)'))
    await page.quiet()


main(a_block_deleted, a_row_moved, a_menu_left, a_tab_by_name, what_only_comes_near, the_info_of_the_grid, a_part_of_an_app, an_app_left, a_list_to_choose_from, the_help_read_again)

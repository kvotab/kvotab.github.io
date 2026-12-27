"""Kompartment: where the keyboard is in a window, and what a window keeps when it is drawn again.

Most windows are drawn again at every tick and every value in them, since what is ticked decides what else there is to
show (`refresh` in kompartment/src/ui/modal.js). With real presses and keys:

  - a window opens with the keyboard on the first thing to use in it, or on its contents, and never on the (i) or the ×
    in its title bar; one whose contents come a moment later gives it to them when they come;
  - one press of Escape closes it, wherever in it the keyboard is: also from an empty search box, in which Safari takes the
    key for itself, and first what an (i) in it has opened, or the window over it;
  - closed with a key, it gives the keyboard back to what it was opened from, also where that was pressed with the mouse in
    Safari, which gives a button no keyboard for it, and also by way of a menu;
  - ⌘Enter, which on the page runs the model, presses the main button of a window that has to be answered first and does
    nothing where it has none to press: the model behind is not run;
  - a list with a scroll bar of its own stays where it is when a value is typed or a box ticked far down in it, and the
    keyboard on what it was on, in sight -- in a block's settings, in the import of blocks, among the nuclides of
    ICRP 107 and among the inputs a sample varies -- and is read from the top when something else is looked for in it;
  - and of rows that are of the same series, a point measured each, it is on the one that was typed in;
  - what is being typed in a window is in the model whichever way the window goes, also when what opened it has been drawn
    again since; and a file dropped on the page meanwhile takes the place of a model that has it;
  - the settings of a block that remembers show what each index has of its own -- what it watches, how long ago, which
    trigger drives it -- and what is typed or chosen there is what the model has for that index;
  - under Indexed by a press on a sub-set takes the place of the list it is out of, and a press on it again brings that back;
    a flux says which blocks it has its lists from, a box that is not to be pressed says why, the keyboard stays on the one
    that was, and what went of the values per index is told, whether an edit took it or a file that is opened;
  - in the grid of them each box stands under its own heading, also while there is nothing to say of the start, and a value
    that no run reads has no box; and of a grid too big to list, the one that was picked is on one row under headings, and
    is still the one picked, with the keyboard, when a value of it has been typed;
  - on a phone no heading of that grid runs into the next and every box shows what is in it: the grid is scrolled
    sideways, and the names of the indices stay; and an equation box that is open above it is over its headings;
  - a box with a line for each thing in it opens as high as those lines and one more, up to what a form has room for;
  - what is typed in the search box of the import while the question whether the model would build is being answered is
    not lost;
  - the menus of the diagram and of a block are seen whole where the window has room for them, and inside it where it has not;
  - a window beside, such as a block's settings, goes on showing what it shows, also under another name: one typed in its
    own Name box, where the keyboard stays, a move on the page beside it, and a step back over either.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import contextlib
import json
import os
import tempfile
from kompartment_driver import CTRL, IDLE, META, NOTICE, RAN, SHIFT, main
from kompartment_files import importing

FRONT = "[...document.querySelectorAll('dialog[open]')].at(-1)"
SHUT = "!document.querySelector('dialog[open]')"
#: What the page asks its workers for, by kind; and one kind of question that is kept back until `__owed` is called.
WIRE = """window.__asked = []; { const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...more) { window.__asked.push(m?.type);
    if (m && m.type === window.__late) { window.__owed = () => post.call(this, m, ...more); return; }
    return post.call(this, m, ...more); }; }"""
#: What Safari does with Escape in a search box, also in one with nothing in it: the key is taken when every listener of the
#: page's has had it, and no window hears of it.
SAFARI = "window.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && ev.target.type === 'search') ev.preventDefault(); });"
#: And what it does with a press of the mouse on a button: nothing has the keyboard then.
NO_BUTTON = """document.addEventListener('mousedown', (ev) => { if (ev.target.closest?.('button, summary')) { ev.preventDefault(); document.activeElement?.blur?.(); } }, true);"""
#: What has the keyboard, for a message and for a comparison: its name, or where it is.
ON = """(() => { const a = document.activeElement, d = %s, b = d?.querySelector('.modal-body');
  if (!d) return 'no window'; if (!d.contains(a)) return 'outside the window: ' + a.tagName.toLowerCase(); if (a === b) return 'the contents';
  if (!b.contains(a)) return 'the title bar: ' + (a.getAttribute('aria-label') ?? a.textContent);
  return (a.getAttribute('aria-label') ?? a.labels?.[0]?.textContent ?? a.textContent ?? '').replace(/\\s+/g, ' ').trim(); })()""" % FRONT
#: A list by its class: how far down it is, how far it goes, and whether what has the keyboard is in sight in it.
LIST = """(() => { const l = document.querySelector('dialog[open] %s'), b = l.getBoundingClientRect(), a = document.activeElement, r = a.getBoundingClientRect();
  return { at: Math.round(l.scrollTop), of: l.scrollHeight - l.clientHeight, seen: l.contains(a) ? r.top >= b.top - 1 && r.bottom <= b.bottom + 1 : null }; })()"""

SIM = {'start_time': 0, 'end_time': 10, 'output_points': 5, 'spacing': 'linear', 'rtol': 1e-6, 'abstol': 1e-9}
#: A parameter with a value for each of forty layers, and as many that are not known.
MANY = {'name': 'Many', 'simulation': SIM,
        'index_lists': [{'name': 'Layers', 'indices': [{'name': 'L%02d' % k} for k in range(40)]}],
        'parameters': [{'name': 'Kd', 'value': 1, 'index_lists': ['Layers'],
                        'entries': [{'index': ['L%02d' % k], 'value': 1, 'pdf': {'kind': 'unif', 'params': {'min': 0, 'max': 2}}} for k in range(40)]}],
        'compartments': [{'name': 'Water', 'initial': 1, 'index_lists': ['Layers']}],
        'transfers': [{'name': 'Out', 'from': 'Water', 'to': None, 'rate': 'Kd', 'index_lists': ['Layers']}]}
#: One of each of the blocks that remember, over two rocks; one of them and its trigger are in a sub-system, and it names the
#: trigger from there, as a block of an imported project does.
ROCK = ['Rock']
REMEMBER = {'name': 'Remembering', 'simulation': SIM, 'systems': ['Near'], 'index_lists': [{'name': 'Rock', 'indices': ['granite', 'gneiss']}],
            'compartments': [{'name': 'Tank', 'initial': '1'}],
            'expressions': [{'name': 'Once', 'equation': 'time', 'index_lists': ROCK}, {'name': 'Twice', 'equation': '2 * time', 'index_lists': ROCK}],
            'triggers': [{'name': 'Low', 'system': 'Near', 'first': 'Once', 'second': '2', 'direction': 'rising', 'index_lists': ROCK},
                         {'name': 'Passed', 'first': 'Once', 'second': '5', 'direction': 'rising', 'index_lists': ROCK}],
            'min_maxes': [{'name': 'Most', 'target': 'Once', 'operation': 'max', 'start_trigger': 'Passed', 'index_lists': ROCK,
                           'entries': [{'index': {'Rock': 'gneiss'}, 'target': 'Twice', 'start_trigger': '', 'stop_trigger': 'Gone'}]}],
            'delays': [{'name': 'Late', 'target': 'Once', 'delay': '1', 'index_lists': ROCK}],
            'snapshots': [{'name': 'Kept', 'system': 'Near', 'target': 'Once', 'trigger': 'Low', 'initial': '-1', 'index_lists': ROCK}]}
#: A file to take blocks from: more of them than there is room for, and two sub-systems.
DONOR = {'name': 'Donor', 'simulation': SIM, 'systems': ['Near', 'Far'],
         'parameters': [{'name': 'k_%03d' % k, 'value': k} for k in range(120)]
         + [{'name': 'Kd', 'system': 'Near', 'value': 1}, {'name': 'De', 'system': 'Far', 'value': 1}],
         'compartments': [{'name': 'Water', 'initial': 0}]}


@contextlib.contextmanager
def donor():
    with tempfile.TemporaryDirectory(prefix='kompartment-windows-') as folder:
        path = os.path.join(folder, 'donor.json')
        with open(path, 'w') as f:
            json.dump(DONOR, f)
        yield path


async def opened(browser, model, run=False, **more):
    page = await browser.open('?model=%s&theme=light' % model, prelude=WIRE, **more)
    await page.need(IDLE, 'the page is not ready')
    page.mod = META if await page.ev("/mac/i.test(navigator.userAgentData?.platform || navigator.platform)") else CTRL
    if run:
        await page.key('Enter', page.mod)
        await page.need(RAN, 'the model did not run')
    return page


async def shut(page):
    for _ in range(6):
        if await page.ev(SHUT):
            return
        await page.key('Escape')
        await page.wait(SHUT, 0.4)
    raise AssertionError('a window stays open; the page: %s' % await page.where())


async def stays(page, where, was, on=None):
    """The list as it was before, with the keyboard on `on` and that in sight."""
    now = await page.ev(LIST % where)
    page.check(abs(now['at'] - was['at']) <= 1, 'the list %s was at %d of %d and is at %d' % (where, was['at'], was['of'], now['at']))
    if on is not None:
        at = await page.ev(ON)
        page.check(at == on and now['seen'] is not False, 'the keyboard is on %s, in sight: %s, and was on %s' % (at, now['seen'], on))


async def down_to(page, expression, where):
    """What the expression names, in the middle of its list; and where the list is then."""
    await page.ev("%s.scrollIntoView({ block: 'center' })" % expression)
    was = await page.ev(LIST % where)
    page.check(20 < was['at'], 'the list %s is not long enough to go down in: %s' % (where, was))
    return was


# --- where it begins, and what ⌘Enter is ---------------------------------------------------------------------------------

#: A window by its name, and what it begins with where that is known beforehand; None is anywhere in its contents.
WINDOWS = [('Start window', None), ('Save or export…', None), ('What has changed since it was opened', None), ('Limits and data…', None),
           ('Saved times…', None), ('Endpoints…', None), ('Check the run…', 'the contents'),
           ('Where the inventory goes…', 'The nuclide accounted for'), ('Peaks and totals…', None), ('Run log…', None),
           ('Probabilistic…', 'Realisations'), ('Tornado…', None), ('Global sensitivity…', None), ('Parameter sweep…', None),
           ('Optimise…', None), ('Verify the installation…', None), ('About Kompartment…', None)]


async def begins(browser):
    page = await opened(browser, 'biosphere.json', run=True)
    for words, first in WINDOWS:
        await page.command(words, "!document.querySelector('.commandbox[open]') && !!(%s)" % FRONT)
        # What it opens with may come from the worker.
        await page.wait("(%s) === %s" % (ON, json.dumps(first)) if first else "!/^(outside|the title bar|no window)/.test(%s)" % ON, 5)
        on = await page.ev(ON)
        page.check(on == first if first else not on.startswith(('outside', 'the title bar', 'no window')), '%s opens with the keyboard on %s' % (words, on))
        await shut(page)
    # Open before its contents are there, with nothing but the button that shuts it: they have the keyboard when they come,
    # unless something has been pressed in the window meanwhile.
    for pressed, first in ((False, 'The nuclide accounted for'), (True, 'Close')):
        await page.ev("(window.__late = 'flows', true)")
        await page.command('Where the inventory goes…', "!document.querySelector('.commandbox[open]') && !!(%s)" % FRONT)
        page.check(await page.ev(ON) == 'Close', 'the window that waits begins with the keyboard on %s' % await page.ev(ON))
        if pressed:
            await page.key('ArrowDown')
        await page.ev('(window.__late = null, window.__owed(), true)')
        await page.need("!!(%s).querySelector('select')" % FRONT, 'the account does not come')
        page.check(await page.ev(ON) == first, 'with the account come%s the keyboard is on %s' % (', and a key pressed before,' if pressed else '', await page.ev(ON)))
        await shut(page)
    # The link is made when the window is open: its first control is there a moment later, and has the keyboard then.
    await page.command('Share as a link…', "!!document.querySelector('dialog[open] .share-link')")
    page.check(await page.wait("document.activeElement?.closest('.share-body') !== null", 5), 'the window with the link leaves the keyboard on %s' % await page.ev(ON))
    await shut(page)
    await page.quiet()


async def escape(browser):
    page = await opened(browser, 'biosphere.json', run=True)
    await page.ev(SAFARI)
    search = "(%s).querySelector('[type=search]')" % FRONT
    for words in ('Endpoints…', 'Sensitivity, dy/dp…'):
        await page.command(words, "!document.querySelector('.commandbox[open]') && !!%s" % search)
        await page.click(search)
        await page.key('Escape')
        page.check(await page.wait(SHUT, 3), '%s: Escape in its empty search box does not close it' % words)
        await shut(page)
    # The text about the window goes first.
    await page.command('Endpoints…', "!document.querySelector('.commandbox[open]') && !!%s" % search)
    await page.click("(%s).querySelector('.modal-head .info-btn')" % FRONT)
    await page.need("!!document.querySelector('dialog[open] > .info-panel')", 'the text about the window does not open')
    await page.click(search)
    await page.key('Escape')
    page.check(await page.wait("!document.querySelector('dialog[open] > .info-panel')", 3) and not await page.ev(SHUT),
               'Escape in the search box does not close the text about the window, and it alone')
    await page.key('Escape')
    page.check(await page.wait(SHUT, 3), 'the next Escape does not close the window')
    await shut(page)
    await page.quiet()


async def by_the_mouse(browser):
    """Opened with the mouse and closed with a key, where a press gives a button no keyboard."""
    page = await browser.open('?model=biosphere.json&theme=light', prelude=NO_BUTTON)
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the model did not run')
    page.check(await page.ev("document.activeElement === document.body"), 'a press gives a button the keyboard, and nothing is tried')
    on = "document.activeElement === document.querySelector('%s')"
    for opener, there in (('#save', "document.querySelector('dialog[open]')"), ('#find', "document.querySelector('dialog[open]')"),
                          ('#analyse', "document.querySelector('.menu [role=menuitem], .menu-panel')")):
        # Of the glass it is the picture that is under the pointer.
        await page.click("document.querySelector('%s')" % (opener + ' svg' if opener == '#find' else opener))
        await page.need('!!' + there, '%s opens nothing' % opener)
        await page.key('Escape')
        await page.need('!' + there, 'Escape does not close what %s opened' % opener)
        page.check(await page.wait(on % opener, 5), 'after Escape in what %s opened the keyboard is on %s' % (opener, await page.ev('document.activeElement.outerHTML.slice(0, 80)')))
    # By way of a menu, whose item goes with it.
    for keys, back in ((True, '#analyse'), (False, None)):
        await page.click("document.querySelector('#analyse')")
        await page.click("[...document.querySelectorAll('.menu-panel [role=menuitem]')].find((b) => b.textContent.startsWith('Peaks and totals'))")
        await page.need('!!%s' % FRONT, 'the window does not open')
        if keys:
            await page.key('Escape')
        else:
            await page.click(FRONT + ".querySelector('.modal-close')")
        await page.need(SHUT, 'the window does not close')
        page.check(await page.wait(on % back if back else 'document.activeElement === document.body', 5),
                   'closed with %s the keyboard is on %s' % ('a key' if keys else 'the mouse', await page.ev('document.activeElement.outerHTML.slice(0, 80)')))
    await page.quiet()


async def the_main_button(browser):
    page = await opened(browser, 'biosphere.json', run=True)
    # A model that has not changed is not solved again, but its outputs are worked out anew.
    runs = "window.__asked.filter((t) => t === 'run' || t === 're-evaluate').length"
    before = await page.ev(runs)
    page.check(before >= 1, 'the run of the model was not asked for: %s' % await page.ev('window.__asked'))
    for words in ('Where the inventory goes…', 'What has changed since it was opened', 'Run log…', 'Endpoints…'):
        await page.command(words, "!document.querySelector('.commandbox[open]') && !!(%s)" % FRONT)
        await page.key('Enter', page.mod)
        await page.wait(SHUT, 0.5)
        page.check(await page.ev(runs) == before and await page.ev(IDLE), '⌘Enter in %s runs the model behind it' % words)
        if words == 'Endpoints…':
            page.check(await page.ev(SHUT), '⌘Enter does not press Done')
        await shut(page)
    # On the page it is the run.
    await page.key('Enter', page.mod)
    page.check(await page.wait("%s > %d" % (runs, before), 10), '⌘Enter on the page does not run the model')
    await page.need(RAN, 'the model did not run')
    await page.quiet()


# --- lists that stay where they are ---------------------------------------------------------------------------------------

async def a_long_list(browser):
    """A value for each of forty layers, in a block's settings."""
    page = await opened(browser, 'four-compartment.json')
    await page.apply('for (const k of Object.keys(m)) delete m[k]; Object.assign(m, %s)' % json.dumps(MANY))
    row = "[...document.querySelectorAll('.tree [data-key], .tree-row')].find((r) => /^\\W*Kd/.test(r.textContent.trim()))"
    await page.click(row, clicks=2)
    await page.need("!!document.querySelector('dialog[open] .insp-entry-list')", 'the settings do not open')
    box = "document.querySelector('dialog[open] .insp-entry-list [aria-label=\"L30: value\"]')"
    was = await down_to(page, box, '.insp-entry-list')
    await page.click(box)
    await page.key('a', page.mod)
    await page.type('7')
    await page.key('Enter')
    await page.need(box + ".closest('.is-set, .insp-entry') && %s.value === '7'" % box, 'the value is not taken')
    await stays(page, '.insp-entry-list', was, 'L30: value')
    # On with Tab, a value at a time: what has the keyboard is in sight.
    for name in ('L31: value', 'L32: value'):
        await page.ev("document.querySelector('dialog[open] [aria-label=\"%s\"]').focus()" % name)
        await page.key('a', page.mod)
        await page.type('8')
        await page.key('Tab')
        page.check(await page.wait("(%s).seen === true" % (LIST % '.insp-entry-list'), 3), 'after %s and Tab the keyboard is on %s, out of sight' % (name, await page.ev(ON)))
    await shut(page)
    # And the inputs a sample varies, ticked among as many.
    await page.command('Probabilistic…', "!!document.querySelector('dialog[open] .prob-summary')")
    await page.click("[...document.querySelectorAll('dialog[open] label')].find((l) => l.textContent.trim() === 'Vary only some')")
    await page.need("document.querySelectorAll('dialog[open] .prob-list input').length === 40", 'the inputs are not listed')
    tick = "document.querySelectorAll('dialog[open] .prob-list input')[30]"
    was = await down_to(page, tick, '.prob-list')
    await page.click(tick)
    await page.need("!%s.checked" % tick, 'the tick is not taken')
    await stays(page, '.prob-list', was)
    page.check(await page.ev("document.activeElement === %s" % tick), 'after a tick the keyboard is on %s' % await page.ev(ON))
    await page.quiet()


#: The grid of values per index: its heads, and each row as what its boxes hold and its lists have chosen, `=` before what is its own.
GRID = """(() => { const d = document.querySelector('dialog[open]'), text = (n) => n.textContent.trim();
  const said = (n) => { const s = n.matches('select') ? n : n.querySelector('textarea, input');
    if (!s) return text(n); if (s.matches('select')) return (s.value ? '=' : '') + s.selectedOptions[0].text; return s.value || '(' + s.placeholder + ')'; };
  return [[...d.querySelectorAll('.insp-entry-head > *')].map(text), ...[...d.querySelectorAll('.insp-entry')].map((r) => [...r.children].map(said))]
    .map((row) => row.slice(0, -1).join(' | ')); })()"""


async def per_index(browser):
    """What an index of a block that remembers has of its own: shown, typed and chosen."""
    page = await opened(browser, 'four-compartment.json')
    await page.apply('for (const k of Object.keys(m)) delete m[k]; Object.assign(m, %s)' % json.dumps(REMEMBER))

    async def settings(name):
        await page.click("[...document.querySelectorAll('.tree [data-key], .tree-row')].find((r) => /^\\W*%s/.test(r.textContent.trim()))" % name, clicks=2)
        await page.need("!!document.querySelector('dialog[open] .insp-entry-list')", 'the settings of %s do not open' % name)

    async def grid(*want):
        page.check(await page.wait('JSON.stringify(%s) === %s' % (GRID, json.dumps(json.dumps(list(want), ensure_ascii=False, separators=(',', ':')))), 5),
                   'the grid is %s, and should be %s' % (await page.ev(GRID), list(want)))

    async def choose(name, option):
        await page.ev("""(() => { const s = document.querySelector('dialog[open] [aria-label="%s"]');
          s.value = [...s.options].find((o) => o.text === %s).value; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()""" % (name, json.dumps(option)))

    async def put(name, text):
        await page.click('document.querySelector(\'dialog[open] [aria-label="%s"]\')' % name)
        await page.key('a', page.mod)
        await page.type(text)
        await page.key('Tab')

    await page.click("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Expand all')")
    # What it has is there: the block's own behind a dash, no trigger at all, and a name that is no trigger's as it is written --
    # with which the model has no start to say anything of.
    await settings('Most')
    heads = 'Rock | watching | at the start | reset at | start at | stop at'
    await grid(heads, 'granite | Once |  | — never | — Passed | — never', 'gneiss | Twice |  | — never | =never | =Gone')
    await choose('gneiss: stop at', 'Near.Low')
    await choose('granite: reset at', 'Passed')
    await choose('gneiss: start at', '— Passed')
    await choose('granite: stop at', 'never')
    await grid(heads, 'granite | Once | 0 | =Passed | — Passed | =never', 'gneiss | Twice | 0 | — never | — Passed | =Near.Low')
    await shut(page)
    await settings('Late')
    await put('gneiss: delayed by', '3')
    await put('granite: watching', 'Twice')
    await grid('Rock | watching | at the start | delayed by', 'granite | Twice | 0 | (1)', 'gneiss | Once | 0 | 3')
    await shut(page)
    await settings('Low')
    await put('gneiss: second', '4')
    await choose('granite: fires', 'falling')
    await grid('Rock | first | at the start | second | fires', 'granite | Once | 0 | (2) | =falling', 'gneiss | Once | 0 | 4 | — rising')
    await shut(page)
    # Named from the sub-system they are both in, which is the trigger of that name there.
    await settings('Kept')
    await grid('Rock | watching | at the start | taken at | before then', 'granite | Once | 0 | — Near.Low | (-1)', 'gneiss | Once | 0 | — Near.Low | (-1)')
    page.check(await page.ev("[...document.querySelectorAll('dialog[open] .insp-row')].find((r) => /^Taken at/.test(r.textContent)).querySelector('select').value") == 'Near.Low',
               'the block’s own trigger is not in the list as the list has it')
    await put('gneiss: before then', '-7')
    await shut(page)
    # The model has just that, and the Information view says it.
    m = await page.model()
    has = {b['name']: b.get('entries') for many in ('min_maxes', 'delays', 'triggers', 'snapshots') for b in m[many] if b.get('entries')}
    page.check(has == {'Most': [{'index': {'Rock': 'gneiss'}, 'target': 'Twice', 'stop_trigger': 'Near.Low'}, {'index': {'Rock': 'granite'}, 'reset_trigger': 'Passed', 'stop_trigger': ''}],
                       'Late': [{'index': {'Rock': 'gneiss'}, 'delay': '3'}, {'index': {'Rock': 'granite'}, 'target': 'Twice'}],
                       'Low': [{'index': {'Rock': 'gneiss'}, 'second': '4'}, {'index': {'Rock': 'granite'}, 'direction': 'falling'}],
                       'Kept': [{'index': {'Rock': 'gneiss'}, 'initial': '-7'}]}, 'the model has %s' % has)
    await page.tab('build')
    await page.click("[...document.querySelectorAll('.tree [data-key], .tree-row')].find((r) => /^\\W*Most/.test(r.textContent.trim()))")
    # (After a run there is a list of what each index came to as well.)
    page.check(await page.wait("[...document.querySelectorAll('.info-refs')].some((n) => /gneiss\\s*watching Twice, stop at Near.Low/.test(n.textContent))", 5),
               'the Information view says %s' % await page.ev("[...document.querySelectorAll('.info-refs')].map((n) => n.textContent).join(' / ')"))
    # Where there is no trigger to choose there is no column of them.
    await page.apply("delete m.triggers; delete m.snapshots; delete m.min_maxes[0].entries; delete m.min_maxes[0].start_trigger")
    await settings('Most')
    await grid('Rock | watching | at the start', 'granite | Once | 0', 'gneiss | Once | 0')
    await page.quiet()


OBJECTS = [{'name': 'Object', 'indices': ['a', 'b', 'c']}, {'name': 'Wet', 'sub_set_of': 'Object', 'indices': ['a', 'b']},
           {'name': 'Site', 'indices': ['x', 'y']}, {'name': 'Climate', 'for_scenarios': True, 'indices': ['warm', 'cold']}]
#: Water from Up to Down over three objects, with a rate of its own at a and at c, and a parameter that has some too.
LISTED = {'name': 'Listed', 'simulation': SIM, 'index_lists': OBJECTS,
          'compartments': [{'name': 'Up', 'initial': '1', 'index_lists': ['Object']}, {'name': 'Down', 'initial': '0', 'index_lists': ['Object']}],
          'transfers': [{'name': 'Flow', 'from': 'Up', 'to': 'Down', 'rate': 'k', 'index_lists': ['Object'],
                         'entries': [{'index': {'Object': 'a'}, 'rate': '2'}, {'index': {'Object': 'c'}, 'rate': '3'}]}],
          'parameters': [{'name': 'k', 'value': 0.1, 'index_lists': []}]}
#: The same with a transport between the two, over whose compartments there is a mean.
CHAIN = {**LISTED, 'name': 'Chain', 'systems': ['Soil'], 'transports': ['Soil'],
         'compartments': [*LISTED['compartments'],
                          {'name': 'Begin', 'system': 'Soil', 'transport': 'begin', 'initial': '4 + i', 'index_lists': ['Object']},
                          {'name': 'End', 'system': 'Soil', 'transport': 'end', 'initial': '77', 'index_lists': ['Object']}],
         'expressions': [{'name': 'N', 'system': 'Soil', 'transport': 'number', 'equation': '3', 'index_lists': []},
                         {'name': 'i', 'system': 'Soil', 'transport': 'counter', 'equation': '1', 'index_lists': []},
                         {'name': 'Mean', 'system': 'Soil', 'transport': 'operation', 'operation': 'mean', 'argument': 'all', 'index_lists': ['Object']}],
         'transfers': [{'name': 'In', 'from': 'Up', 'to': 'Soil.Begin', 'rate': 'k', 'index_lists': ['Object']},
                       {'name': 'Through', 'system': 'Soil', 'from': 'Soil.Begin', 'to': 'Soil.End', 'rate': 'k', 'index_lists': ['Object']},
                       {'name': 'Out', 'system': 'Soil', 'from': 'Soil.End', 'to': 'Down', 'rate': 'k', 'index_lists': ['Object']}]}
#: A compartment with four hundred combinations, one of them set.
BIG = {'name': 'Big', 'simulation': SIM, 'index_lists': [{'name': n, 'indices': ['%s%d' % (n[0].lower(), k) for k in range(1, 21)]} for n in ('Object', 'Site')],
       'compartments': [{'name': 'Tank', 'initial': '1', 'index_lists': ['Object', 'Site'], 'entries': [{'index': {'Object': 'o3', 'Site': 's4'}, 'initial': '5'}]}]}
#: The boxes under Indexed by, ticked before a `+`, greyed before a `!`, and what is said under them.
LISTED_BY = """(() => { const row = [...document.querySelectorAll('dialog[open] .insp-row')].find((r) => /^Indexed by/.test(r.textContent)); if (!row) return null;
  return [...row.querySelectorAll('.insp-dims label')].map((l) => { const b = l.querySelector('input'); return (b.checked ? '+' : '') + (b.disabled ? '!' : '') + l.childNodes[1].textContent; }).join(' ')
    + ' | ' + (row.querySelector('.insp-inherited')?.textContent ?? ''); })()"""
#: Where the boxes of the last row of a grid stand against its headings: how far each begins from its own, or what is amiss.
UNDER = """((sel) => { const g = [...document.querySelectorAll('dialog[open] ' + sel)].at(-1), head = g.querySelector('.insp-entry-head'), row = [...g.querySelectorAll('.insp-entry')].at(-1);
  if (!head) return 'no headings';
  const at = (n) => [...n.children].map((c) => Math.round(c.getBoundingClientRect().left)), a = at(head), b = at(row);
  if (a.length !== b.length) return a.length + ' headings over ' + b.length;
  const spare = Math.round(row.getBoundingClientRect().right - b.at(-1));
  return spare > 40 || spare < 20 ? 'the cross ' + spare + ' from the edge' : Math.max(...a.map((x, i) => Math.abs(x - b[i]))); })('%s')"""


async def whole(page, model):
    """Another model in place of the one that is open, by the JSON tab."""
    await page.apply('for (const k of Object.keys(m)) delete m[k]; Object.assign(m, %s)' % json.dumps(model))


async def settings_of(page, name):
    await page.ev("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Expand all')?.click()")
    await page.click("document.querySelector('#blocklist .trow[data-key=\"b:%s\"]')" % name, clicks=2)
    await page.need("/%s/.test(document.querySelector('dialog[open] .modal-title, dialog[open] h2, dialog[open] h1')?.textContent ?? '')" % name.split('.')[-1], 'the settings of %s do not open' % name)


async def indexed_by(browser):
    page = await opened(browser, 'four-compartment.json')
    await whole(page, LISTED)

    async def now(want, what):
        page.check(await page.wait('%s === %s' % (LISTED_BY, json.dumps(want)), 5), '%s: %s, and should be %s' % (what, await page.ev(LISTED_BY), want))

    async def said(want, what):
        page.check(await page.wait('%s?.startsWith(%s)' % (NOTICE, json.dumps(want)), 5), '%s: the notice is %s' % (what, await page.ev(NOTICE)))

    box = "[...document.querySelectorAll('dialog[open] .insp-dims input')].find((b) => b.closest('label').childNodes[1].textContent === '%s')"

    async def press(name):
        await page.click(box % name)
        page.check(await page.wait("document.activeElement === %s" % (box % name), 3), 'after a press on %s the keyboard is on %s' % (name, await page.ev(ON)))

    values = "[...document.querySelectorAll('dialog[open] .insp-entry.is-set')].map((r) => r.querySelector('.insp-entry-idx').textContent + ' ' + r.querySelector('textarea, input').value).join(', ')"
    await settings_of(page, 'Flow')
    await now('+!Object Wet Climate | Inherited from Up and Down: Object.', 'a flux')
    why = "'Flow' is indexed by 'Object' because 'Up' and 'Down' are. Only a sub-set of it can take its place, such as 'Wet'."
    page.check(await page.ev((box % 'Object') + '.title') == why, 'a box that is not to be pressed says %s' % await page.ev((box % 'Object') + '.title'))
    await press('Wet')
    await now('Object +Wet Climate | Inherited from Up and Down: Object. Kept to Wet, a sub-set of Object.', 'one press on a part of it')
    await said('A value set per index in Flow went with the list it was for. Undo brings it back.', 'one press on a part of it')
    page.check(await page.wait(values + " === 'a 2'", 5), 'the values set are %s' % await page.ev(values))
    await press('Wet')
    await now('+!Object Wet Climate | Inherited from Up and Down: Object.', 'and one more')
    page.check(await page.wait(values + " === 'a 2'", 5), 'the values set are %s' % await page.ev(values))
    await page.key('z', page.mod)
    await page.key('z', page.mod)
    page.check(await page.wait(values + " === 'a 2, c 3'", 5), 'after two steps back the values set are %s' % await page.ev(values))
    await press('Climate')
    await now('+!Object Wet +Climate | Inherited from Up and Down: Object. Also indexed by Climate, the scenarios.', 'a rate for each scenario')
    await page.key('z', page.mod)
    await shut(page)
    # The compartment it leaves, by one press: the flux goes along, and says so.
    await settings_of(page, 'Up')
    await press('Wet')
    await said('A value set per index in Flow went with', 'a compartment kept to the wet ones')
    await shut(page)
    m = await page.model()
    page.check([m['compartments'][0]['index_lists'], m['transfers'][0]['index_lists'], m['transfers'][0]['entries']] == [['Wet'], ['Wet'], [{'index': {'Wet': 'a'}, 'rate': '2'}]],
               'the model has %s' % m['transfers'][0])
    # Rain from two sites, added up in the one cell of an object: without the sum it has nothing to be over the sites for.
    await whole(page, {**LISTED, 'inflows': [{'name': 'Rain', 'to': 'Down', 'rate': 'k', 'index_lists': ['Object', 'Site'], 'sum_extra_indices': True,
                                              'entries': [{'index': {'Site': 'x'}, 'rate': '9'}, {'index': {'Object': 'a'}, 'rate': '5'}]}]})
    await settings_of(page, 'Rain')
    summed = "[...document.querySelectorAll('dialog[open] .insp-row')].find((r) => /^Sum extra indices/.test(r.textContent))"
    # (It may be over any list there is, those of the materials with them.)
    summing = 'Contaminants Radionuclides +!Object Wet +Site Climate | Inherited from Down: Object. Also indexed by Site, which it is added up over.'
    await now(summing, 'a flux that is added up')
    says = "'Site' is on this inflow and not on 'Down', so the flux is added up over it and delivered into the one 'Down' cell. Off, it keeps only the lists it has from 'Down'."
    page.check(await page.ev(summed + "?.querySelector('.insp-hint').textContent") == says, 'of the sum it is said: %s' % await page.ev(summed + '?.textContent'))
    await page.click(summed + ".querySelector('input')")
    await now('+!Object Wet Climate | Inherited from Down: Object.', 'a flux that is not')
    await said('A value set per index in Rain went with the list it was for. Undo brings it back.', 'a flux that is not added up')
    page.check(await page.wait(values + " === 'a 5'", 5), 'the values set are %s' % await page.ev(values))
    page.check(await page.ev('!' + summed), 'there is a sum left to choose')
    await page.key('z', page.mod)
    await page.need(summed + "?.querySelector('input').checked", 'a step back does not bring the sum back')
    await now(summing, 'and after a step back')
    await page.quiet()
    await page.close()

    # A file with an arrow over a list that neither end has, and that says nothing of adding up.
    odd = json.loads(json.dumps(LISTED))
    odd['transfers'][0].update(index_lists=['Object', 'Site'], entries=[{'index': {'Site': 'x'}, 'rate': '9'}])
    page = await browser.open('?theme=light&model=four-compartment.json')
    await page.need(IDLE, 'the model does not build')
    await page.ev(DROP % json.dumps(json.dumps(odd)))
    await said('A value set per index in Flow went with the list it was for. What it was opened from still has it.', 'a file')
    await page.quiet()


async def grids(browser):
    """Each box under its own heading, none for what no run reads, and the one picked of a great many."""
    page = await opened(browser, 'four-compartment.json')
    # An equation that names nothing: the model does not build, and there is no start to tell of.
    await whole(page, {**LISTED, 'transfers': [{**LISTED['transfers'][0], 'rate': 'nothing_there'}]})
    await settings_of(page, 'Up')
    await page.need("document.querySelectorAll('dialog[open] .insp-entry').length === 3", 'the grid does not come')
    heads = "[...document.querySelectorAll('dialog[open] .insp-entry-head')].map((h) => [...h.children].map((c) => c.textContent).join(' ').trim()).join(' / ')"
    page.check(await page.ev(heads) == 'Object value at the start dy/dt abs. tol. floor', 'the headings are %s' % await page.ev(heads))
    page.check(await page.ev(UNDER % '.insp-entry-list') == 0, 'without a start the boxes are off their headings: %s' % await page.ev(UNDER % '.insp-entry-list'))
    await shut(page)

    # An equation that is typed above it, longer than the room there is before it.
    above = "[...document.querySelectorAll('dialog[open] .insp-row')].find((r) => /^dy.dt term/.test(r.textContent)).querySelector('textarea')"
    await settings_of(page, 'Up')
    await page.ev(above + ".scrollIntoView({ block: 'center' })")
    await page.click(above)
    await page.type(' + '.join(['0 * Up'] * 60))
    over = """(() => { const f = document.activeElement, a = f.getBoundingClientRect(), h = document.querySelector('dialog[open] .insp-entry-head').getBoundingClientRect(), y = (h.top + h.bottom) / 2;
      return a.bottom < h.bottom ? 'it ends above them' : document.elementFromPoint((Math.max(a.left, h.left) + Math.min(a.right, h.right)) / 2, y) === f; })()"""
    page.check(await page.wait(over + ' === true', 5), 'an open equation box is not over the headings of the grid: %s' % await page.ev(over))
    await page.key('a', page.mod)
    await page.key('Delete')
    await shut(page)

    await whole(page, CHAIN)
    await settings_of(page, 'Soil.End')
    await page.need("document.querySelectorAll('dialog[open] .insp-entry').length === 3", 'the grid of the last compartment does not come')
    page.check(await page.ev(heads) == 'Object dy/dt abs. tol. floor', 'the last compartment of a transport has %s' % await page.ev(heads))
    page.check(await page.ev(UNDER % '.insp-entry-list') == 0, 'its boxes are off their headings: %s' % await page.ev(UNDER % '.insp-entry-list'))
    await shut(page)
    await settings_of(page, 'Soil.Mean')
    page.check(await page.ev("document.querySelectorAll('dialog[open] .insp-entry').length") == 0, 'a mean over a transport has a grid')
    page.check(await page.ev("/each of them worked out from the chain\\. There is nothing to set\\./.test(document.querySelector('dialog[open]').textContent)"), 'and it is not said why there is none')
    await shut(page)
    await page.click("document.querySelector('#blocklist .trow[data-key=\"b:Soil.End\"]')")
    page.check(await page.wait("/As Begin says: every compartment of the chain starts so\\./.test(document.querySelector('#info')?.textContent ?? document.body.textContent)", 5), 'the Information view does not say where the last one starts')

    await whole(page, BIG)
    await settings_of(page, 'Tank')
    pick = "document.querySelectorAll('dialog[open] .insp-picker-dim select')[%d]"
    for k, name in enumerate(('o7', 's9')):
        await page.ev("(() => { const s = %s; s.focus(); s.value = '%s'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()" % (pick % k, name))
    page.check(await page.ev(UNDER % '.insp-picker-value .insp-entry-list') == 0, 'the picked one is off its headings: %s' % await page.ev(UNDER % '.insp-picker-value .insp-entry-list'))
    narrow = "Math.min(...[...document.querySelectorAll('dialog[open] .insp-picker-value .insp-entry > :not(button)')].map((c) => Math.round(c.getBoundingClientRect().width)))"
    page.check(await page.ev(narrow) >= 60, 'a box of the picked one is %s wide' % await page.ev(narrow))
    await page.click("document.querySelector('dialog[open] .insp-picker-value textarea')")
    await page.key('a', page.mod)
    await page.type('42')
    await page.key('Enter')
    await page.need("document.querySelectorAll('dialog[open] .insp-entry.is-set').length === 3", 'the value is not taken')
    page.check(await page.ev('[%s.value, %s.value].join()' % (pick % 0, pick % 1)) == 'o7,s9', 'the one picked is %s' % await page.ev('[%s.value, %s.value].join()' % (pick % 0, pick % 1)))
    page.check(await page.ev(ON) == 'o7 \u00b7 s9: value (picked)', 'the keyboard is on %s' % await page.ev(ON))
    await page.quiet()


async def narrow(browser):
    """The grid on a phone: the names of its rows beside whatever part of it is in sight."""
    page = await opened(browser, 'four-compartment.json', size=(390, 780))
    listed = json.loads(json.dumps(LISTED))
    listed['index_lists'][0].update(name='Radionuclides_here', indices=['a', 'b', 'Mire_in_the_north_east_12'])
    listed['index_lists'][1:] = []
    for b in (*listed['compartments'], *listed['transfers']):
        b.update(index_lists=['Radionuclides_here'], entries=[])
    listed['compartments'][0]['entries'] = [{'index': {'Radionuclides_here': 'b'}, 'dydt': '3'}]
    await whole(page, listed)
    await page.ev("document.querySelector('.pane-toggle').click()")
    await settings_of(page, 'Up')
    grid = "document.querySelector('dialog[open] .insp-entry-list')"
    await page.need(grid + "?.querySelectorAll('.insp-entry').length === 3", 'the grid does not come')
    cut = "[...%s.querySelectorAll('.insp-entry-head > *, .insp-entry-name')].filter((n) => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 2).map((n) => n.textContent).join(', ')" % grid
    page.check(await page.ev(cut) == '', 'of the headings and the names these do not fit: %s' % await page.ev(cut))
    least = "Math.min(...[...%s.querySelectorAll('.insp-entry input, .insp-entry select, .insp-entry .eq-box')].map((n) => n.getBoundingClientRect().width))" % grid
    page.check(await page.ev(least) >= 79, 'a box is %s wide' % await page.ev(least))
    page.check(await page.ev(UNDER % '.insp-entry-list') == 0, 'the boxes are off their headings: %s' % await page.ev(UNDER % '.insp-entry-list'))
    # Along a row and back by Tab: each box beside the names, none under them.
    await page.click(grid + ".querySelectorAll('.insp-entry')[1].querySelector('textarea')")
    beside = """(() => { const a = document.activeElement, r = a.getBoundingClientRect(), l = %s.getBoundingClientRect(), n = a.closest('.insp-entry').firstElementChild.getBoundingClientRect();
      return Math.abs(n.left - l.left) > 2 ? 'the names are ' + Math.round(n.left - l.left) + ' from the edge' : r.left < n.right ? 'under the names' : r.right > l.right + 16 ? 'past the edge' : ''; })()""" % grid
    for key in [(), (), (), (SHIFT,), (SHIFT,), (SHIFT,)]:
        await page.key('Tab', *key)
        on = await page.ev(ON)
        page.check(on.startswith('b: ') and await page.wait(beside + " === ''", 3), '%s is not to be seen: %s' % (on, await page.ev(beside)))
    # And a press on the names is no press on what has been scrolled under them. (What the last key came to is brought in sight in the next frame.)
    await page.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))')
    await page.ev(grid + '.scrollLeft = 999')
    first = "document.elementFromPoint(...((r) => [r.left + r.width / 2, r.top + r.height / 2])(%s.querySelector('.insp-entry.is-set .insp-entry-idx').getBoundingClientRect())).closest('.insp-entry-idx')?.textContent" % grid
    page.check(await page.ev(grid + '.scrollLeft') > 100 and await page.ev(first) == 'b', 'scrolled to the end the row is called %s' % await page.ev(first))
    await shut(page)
    # Of a grid too big to list the one picked has no names beside it, and all of it is in sight.
    await whole(page, BIG)
    await page.ev("document.querySelector('.pane-toggle').click()")
    await settings_of(page, 'Tank')
    picked = "document.querySelector('dialog[open] .insp-picker-value .insp-entry-list')"
    await page.need(picked, 'there is nothing to pick')
    page.check(await page.ev(UNDER % '.insp-picker-value .insp-entry-list') == 0, 'the picked one is off its headings: %s' % await page.ev(UNDER % '.insp-picker-value .insp-entry-list'))
    out = "Math.max(...[...%s.querySelectorAll('*')].map((n) => n.getBoundingClientRect().right)) - %s.getBoundingClientRect().right" % (picked, picked)
    page.check(await page.ev(out) <= 0, 'the picked one is %s wider than its list' % await page.ev(out))
    await page.quiet()


async def lines(browser):
    """The boxes with a line per thing, few of them, some, and more than there is room for."""
    page = await opened(browser, 'four-compartment.json')
    names = ['Tank%d' % k for k in range(20)]
    table = lambda n: [[k, k * k] for k in range(n)]
    drawn = lambda n: {'value': 1, 'pdf': {'kind': 'pg', 'params': {}, 'values': [k / 7 for k in range(n)]}}
    await whole(page, {'name': 'Lines', 'simulation': SIM, 'compartments': [{'name': n, 'initial': '1'} for n in names],
                       'lookups': [{'name': 'Points%d' % n, 'points': table(n)} for n in (2, 13, 60)],
                       'block_reductions': [{'name': 'Sum%d' % n, 'operation': 'sum', 'targets': names[:n]} for n in (2, 9, 20)],
                       'parameters': [{'name': 'Drawn%d' % n, **drawn(n)} for n in (3, 8, 50)]})
    room = """(() => { const a = [...document.querySelectorAll('dialog[open] %s')].at(-1), s = getComputedStyle(a);
      return [(a.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)) / parseFloat(s.lineHeight), a.scrollHeight > a.clientHeight + 1]; })()"""
    for name, box, rows, more in [('Points2', '.lk-text', 7, False), ('Points13', '.lk-text', 14, False), ('Points60', '.lk-text', 16, True),
                                  ('Sum2', '.lk-text', 4, False), ('Sum9', '.lk-text', 10, False), ('Sum20', '.lk-text', 12, True),
                                  ('Drawn3', '.pdf-values', 5, False), ('Drawn8', '.pdf-values', 9, False), ('Drawn50', '.pdf-values', 12, True)]:
        await settings_of(page, name)
        if box == '.pdf-values':
            await page.click("document.querySelector('dialog[open] .insp-pdf')")
        await page.need("document.querySelector('dialog[open] %s')" % box, 'there is no box in the settings of %s' % name)
        high, scrolled = await page.ev(room % box)
        page.check(abs(high - rows) < 0.5 and scrolled == more, 'the box of %s has room for %.1f lines, and not %d%s' % (name, high, rows, '; and there is more to scroll to' if scrolled else ''))
        await shut(page)
    await page.quiet()


#: A window of the test's own, with three boxes that nothing tells apart but their order.
ALIKE = """import('./src/ui/modal.js').then(({ openModal }) => {
  const box = (by) => { const i = document.createElement('input'); by(i); return i; };
  window.__own = openModal({ title: 'Alike', build: (body) => body.append(...[1, 2, 3].map(() => box((i) => %s))) }); return true; })"""


#: A file dropped on the page, which leaves the keyboard where it is.
DROP = """(() => { const all = new DataTransfer(); all.items.add(new File([%s], 'next.json', { type: 'application/json' }));
  for (const type of ['dragenter', 'dragover', 'drop']) document.body.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: all })); return true; })()"""


async def typed_and_shut(browser):
    page = await opened(browser, 'four-compartment.json')
    row = "document.querySelector('#blocklist .trow[data-key=\"b:C1\"]')"
    field = "[...document.querySelectorAll('dialog[open] textarea, dialog[open] input')].find((b) => b.labels?.[0]?.textContent.startsWith('%s'))"

    async def put(name, text):
        await page.click(field % name)
        await page.key('a', page.mod)
        await page.type(text)

    async def changed(k):
        """The settings open, and something changed in them: the row they were opened from is another one now."""
        await page.click(row, clicks=2)
        await page.need("!!(%s)" % (field % 'Initial'), 'the settings do not open')
        await page.ev('(window.__row = %s, true)' % row)
        await put('Unit', 'u%d' % k)
        await page.key('Tab')
        await page.need('window.__row !== %s' % row, 'the tree is not drawn again')

    cross = "document.querySelector('dialog[open] .modal-close')"
    for k, (how, text) in enumerate((('Escape', '71'), ('the ×', '72'), ('a suggestion taken, and Escape', 'C2'))):
        await changed(k)
        await put('Initial', text[:1] if text == 'C2' else text)
        if text == 'C2':
            await page.need("!!document.querySelector('.ac-pop:not([hidden])')", 'nothing is suggested')
            await page.type('2')
            await page.key('Tab')
            page.check(await page.wait('document.activeElement.value === "C2"', 3), 'the suggestion is not taken')
        if how == 'the ×':
            await page.click(cross)
        else:
            await page.key('Escape')
        page.check(await page.wait(SHUT, 3), '%s does not close the settings' % how)
        now = next(c for c in (await page.model())['compartments'] if c['name'] == 'C1')
        page.check((now['initial'], now['unit']) == (text, 'u%d' % k), 'closed by %s the block has %s, and %s was typed' % (how, now, text))
        await page.tab('build')
    # What is typed is the model's before another takes its place, and is there when it is brought back.
    await page.reload()
    await page.need(IDLE, 'the page is not ready')
    await page.click(row, clicks=2)
    await put('Initial', '73')
    await page.ev(DROP % json.dumps(json.dumps(DONOR)))
    await page.need("/^Donor/.test(document.title)", 'the file dropped does not open')
    page.check(not any('initial' in b and b['initial'] == '73' for b in (await page.model())['compartments']), 'what was typed for the one is in the other')
    page.check(await page.wait("/was put aside/.test(document.querySelector('#aside-offer')?.textContent ?? '')", 3), 'the model that was typed in is not put aside')
    await page.click("[...document.querySelectorAll('#aside-offer button')].find((b) => /back/i.test(b.textContent))")
    await page.need("!/^Donor/.test(document.title)", 'it is not brought back')
    now = next(c for c in (await page.model())['compartments'] if c['name'] == 'C1')
    page.check(now['initial'] == '73', 'brought back it has %s, and 73 was typed' % now['initial'])
    await page.quiet()


async def another_name(browser):
    """A block's settings go with it to another name, whoever gives it that, and back again."""
    page = await opened(browser, 'four-compartment.json')
    title = "document.querySelector('dialog.is-floating .modal-title').textContent"
    boxes = "document.querySelectorAll('dialog.is-floating .modal-body :is(input, select, textarea)').length"
    name = "[...document.querySelectorAll('dialog.is-floating input')].find((b) => b.labels?.[0]?.textContent === 'Name')"
    await page.click("document.querySelector('#blocklist .trow[data-key=\"b:C1\"]')", clicks=2)
    await page.need('!!(%s)' % name, 'the settings do not open')
    had = await page.ev(boxes)

    async def about(what, then):
        page.check(await page.wait("%s === '%s' && %s >= %d" % (title, what, boxes, had), 5), 'after %s the window is about %s with %s boxes, not %s with %d' % (
            then, await page.ev(title), await page.ev(boxes), what, had))

    await page.click(name)
    await page.key('a', page.mod)
    await page.type('Tank')
    await page.key('Enter')
    await about('Tank', 'a new name and Enter')
    page.check(await page.ev(ON) == 'Name', 'after Enter in the Name box the keyboard is on %s' % await page.ev(ON))
    await page.key('End')
    await page.type('2')
    await page.key('Tab')
    await about('Tank2', 'a letter more and Tab')
    page.check(await page.wait(ON + " === 'Unit'", 3), 'Tab from the Name box goes to %s' % await page.ev(ON))
    await page.click("document.querySelector('#undo')")
    await about('Tank', 'a step back')
    await page.click("document.querySelector('#undo')")
    await about('C1', 'another step back')
    await page.click("document.querySelector('#redo')")
    await about('Tank', 'a step forward')

    async def menu(*names):
        await page.click("document.querySelector('#blocklist .trow[data-key=\"b:Tank\"]')", button='right')
        for item in names:
            item = "[...document.querySelectorAll('[role=menuitem]')].find((n) => n.textContent.startsWith('%s'))" % item
            await page.need('!!(%s)' % item, 'the menu has no such item')
            await page.click(item)

    await menu('Move into', 'a new sub-system')
    await page.need("!!document.querySelector('dialog:modal input')", 'the name of the sub-system is not asked for')
    await page.key('a', page.mod)
    await page.type('Near')
    await page.key('Enter')
    await about('Near.Tank', 'a move into a sub-system')
    await page.click("document.querySelector('#undo')")
    await about('Tank', 'a step back over the move')
    await menu('Delete')
    page.check(await page.wait("/no longer exists/.test(document.querySelector('dialog.is-floating .modal-body').textContent)", 5), 'the window does not say that its block is deleted')
    await page.click("document.querySelector('#undo')")
    await about('Tank', 'the deletion taken back')
    await page.quiet()


async def many_of_one_series(browser):
    """A row for each point measured of a series: what is typed in the fourth leaves the keyboard in the fourth."""
    page = await opened(browser, 'biosphere.json')
    await page.apply("m.references = [{ kind: 'data', name: 'Samples', of: 'Dose [I-129]', points: [10, 20, 30, 40, 50, 60].map((t) => [t, 1e-9]) }]")
    await page.command('Optimise…', "!!document.querySelector('dialog[open] .opt-adds')")
    await page.click("[...document.querySelectorAll('dialog[open] .opt-adds button')].find((b) => b.textContent.startsWith('Add measured'))")
    await page.need("document.querySelectorAll('dialog[open] .opt-at').length === 6", 'the points are not in the list')
    row = "document.querySelectorAll('dialog[open] .opt-row')[3]"
    page.check(await page.ev(row + ".querySelector('.opt-at').value") == '40', 'the fourth row is not of the fourth point')
    box = row + ".querySelector('.opt-num:not(.opt-at)')"
    await page.click(box)
    await page.key('a', page.mod)
    await page.type('7')
    await page.key('Enter')
    await page.need(box + ".value === '7'", 'the value is not taken')
    page.check(await page.ev('document.activeElement === ' + box), 'after a value in the fourth row the keyboard is on %s' % await page.ev(ON))
    await page.key('a', page.mod)
    await page.type('8')
    await page.key('Tab')
    await page.need(box + ".value === '8'", 'the value is not taken')
    page.check(await page.wait("document.activeElement?.closest('.opt-row') === " + row, 3), 'Tab from the fourth row goes to %s' % await page.ev(ON))
    await shut(page)
    for by in ("i.setAttribute('aria-label', 'Alike')", "{ i.type = 'radio'; i.name = 'alike'; }", 'i'):
        await page.ev(ALIKE % by)
        await page.ev("(() => { window.__own.body.querySelectorAll('input')[1].focus(); window.__own.refresh(); return true; })()")
        at = await page.ev("[...window.__own.body.querySelectorAll('input')].indexOf(document.activeElement)")
        page.check(at == 1, 'the second of three alike (%s) had the keyboard, and has given it to number %d' % (by, at + 1))
        await shut(page)
    await page.quiet()


IMP_ROW = "[...document.querySelectorAll('dialog[open]:not(.is-floating) .imp-row')].find((r) => r.title.startsWith(%s))"
FOUND = "document.querySelector('dialog[open] .imp-pick [type=search]')"


async def import_blocks(browser):
    with donor() as path:
        page = await opened(browser, 'four-compartment.json')
        # The settings of a block, open beside.
        await page.click("document.querySelector('.graph-host .gnode')", clicks=2)
        await page.need("!!document.querySelector('dialog.is-floating[open]')", 'the settings do not open')
        beside = "(() => { const d = document.querySelector('dialog.is-floating[open]'); return d && d.querySelector('.modal-title').textContent + ', ' + d.querySelectorAll('input, select, textarea').length + ' boxes, ' + d.querySelectorAll('.imp-tree').length + ' trees'; })()"
        had = await page.ev(beside)
        await importing(page, path)
        page.check(await page.ev(beside) == had, 'the settings beside it are not what they were: %s, and were %s' % (await page.ev(beside), had))
        page.check(await page.wait("(%s) === 'Find a block in the file'" % ON, 5), 'it opens with the keyboard on %s' % await page.ev(ON))
        # A row far down, pressed; and the next by its key.
        row = IMP_ROW % json.dumps('k_100')
        was = await down_to(page, row, '.imp-pick')
        await page.click(row)
        await page.need(row + ".querySelector('input').checked", 'the row is not taken')
        await stays(page, '.imp-pick', was)
        other = (IMP_ROW % json.dumps('k_101')) + ".querySelector('input')"
        await page.ev(other + ".focus({ preventScroll: true })")
        await page.key(' ')
        await page.need(other + '.checked', 'the space bar does not take the row')
        await stays(page, '.imp-pick', was, 'k_101')
        # The answer to whether it would build comes when somebody is typing.
        await page.need("/still builds/.test(document.querySelector('dialog[open] .imp-plan').textContent)", 'it is not said whether the model builds')
        await stays(page, '.imp-pick', was, 'k_101')
        await page.click(row)
        await page.click(FOUND)
        await page.type('k_1')
        await page.need("/still builds/.test(document.querySelector('dialog[open] .imp-plan').textContent)", 'it is not said whether the model builds')
        await page.type('01')
        page.check(await page.wait(FOUND + ".value === 'k_101'", 5), 'k_1, the answer and 01 leave %s in the box, with the keyboard on %s' % (await page.ev(FOUND + '.value'), await page.ev(ON)))
        # Another question: its answer from the top.
        await page.key('a', page.mod)
        await page.type('k_')
        await page.need("document.querySelectorAll('dialog[open] .imp-row').length === 120", 'the search does not find the parameters')
        await down_to(page, IMP_ROW % json.dumps('k_090'), '.imp-pick')
        await page.key('a', page.mod)
        await page.type('k')
        await page.need("document.querySelectorAll('dialog[open] .imp-row').length > 120", 'the search does not find what else has a k in it')
        page.check((await page.ev(LIST % '.imp-pick'))['at'] == 0, 'what is found for another word is not shown from the top')
        # An arrow opens a sub-system and keeps the keyboard.
        await page.key('a', page.mod)
        await page.key('Backspace')
        await page.need("document.querySelectorAll('dialog[open] .imp-row-system').length === 2", 'the sub-systems are not there')
        fold = "document.querySelector('dialog[open] .imp-twisty[aria-label=\"The blocks in Near\"]')"
        await page.ev(fold + '.focus()')
        await page.key('Enter')
        page.check(await page.wait("%s.getAttribute('aria-expanded') === 'true'" % fold, 5) and await page.ev(ON) == 'The blocks in Near', 'the arrow of Near leaves the keyboard on %s' % await page.ev(ON))
        # ⌘Enter is its main button.
        count = await page.ev("document.querySelector('dialog[open] .imp-foot .primary').textContent")
        await page.key('Enter', page.mod)
        page.check(await page.wait("!document.querySelector('.imp-tree')", 5), '⌘Enter does not press %s' % count)
        page.check(await page.ev("document.querySelector('dialog.is-floating[open]') !== null"), 'the settings beside it are gone')
        await page.quiet()


async def nuclides(browser):
    page = await opened(browser, 'biosphere.json')
    await page.tab('indexlists')
    browse = "[...document.querySelectorAll('#panel-indexlists button')].find((b) => b.textContent.startsWith('Browse ICRP 107'))"
    for k in range(await page.ev("document.querySelectorAll('.ix-nav-item').length")):
        if await page.ev('!!(%s)' % browse):
            break
        await page.click("document.querySelectorAll('.ix-nav-item')[%d]" % k)
    await page.click(browse)
    await page.need("!!document.querySelector('dialog[open] .np-side')", 'the nuclides do not open')
    element = lambda symbol: "[...document.querySelectorAll('dialog[open] .np-el')].find((r) => r.querySelector('b').textContent === '%s')" % symbol
    sight = "(() => { const l = document.querySelector('dialog[open] .np-side').getBoundingClientRect(), r = document.querySelector('dialog[open] .np-el.is-current').getBoundingClientRect(); return r.top >= l.top - 1 && r.bottom <= l.bottom + 1; })()"
    page.check(await page.wait(sight, 3), 'the element shown is not in sight in the list')
    was = await down_to(page, element('Ra'), '.np-side')
    await page.click(element('Ra'))
    await page.need(element('Ra') + ".classList.contains('is-current')", 'radium is not shown')
    await stays(page, '.np-side', was)
    page.check(await page.ev("document.activeElement === %s" % element('Ra')), 'after a press on radium the keyboard is on %s' % await page.ev(ON))
    tick = "[...document.querySelectorAll('dialog[open] .np-nuc')].find((r) => r.querySelector('.np-nuc-name').textContent === 'Ra-228').querySelector('input')"
    await page.ev(tick + '.focus()')
    await page.key(' ')
    await page.need(tick + '.checked', 'the space bar does not take Ra-228')
    page.check(await page.ev('document.activeElement === %s' % tick), 'after a tick the keyboard is on %s' % await page.ev(ON))
    await stays(page, '.np-side', was)
    # A member of the chain leads to its element, which comes into sight in the list; the keyboard stays with the member.
    await page.ev("document.querySelector('dialog[open] .np-side').scrollTop = 0")
    member = "[...document.querySelectorAll('dialog[open] .np-pair-from')].find((b) => b.textContent === 'Th-228')"
    await page.ev(member + '.focus()')
    await page.key('Enter')
    await page.need(element('Th') + ".classList.contains('is-current')", 'thorium is not shown')
    page.check(await page.ev(sight), 'thorium is not in sight in the list')
    page.check(await page.ev('document.activeElement === %s' % member), 'the keyboard is on %s' % await page.ev(ON))
    await page.key('Enter', page.mod)
    page.check(await page.wait(SHUT, 5) and await page.wait("/Ra-228/.test(document.querySelector('#panel-indexlists').textContent)", 5), '⌘Enter does not add the nuclides')
    await page.quiet()


async def the_diagrams_menu(browser):
    """What can be done with the diagram is a list to choose from: all of it is seen at once, and in a low window its last row
    is come to by key."""
    MENU = "document.querySelector('.menu-layer .menu-panel')"
    WHOLE = "((m, r) => ({ rows: m.querySelectorAll('[role^=menuitem]').length, hidden: Math.round(m.scrollHeight - m.clientHeight), out: Math.round(Math.max(0, -r.top, -r.left, r.bottom - innerHeight, r.right - innerWidth)) }))(%s, %s.getBoundingClientRect())" % (MENU, MENU)
    page = await browser.open('?model=biosphere.json&theme=light', size=(1360, 860))
    await page.need(IDLE, 'the page is not ready')
    empty = await page.ev("""(() => { const h = document.querySelector('.graph-host').getBoundingClientRect();
      for (let y = h.bottom - 30; y > h.top + 20; y -= 15) for (let x = h.right - 30; x > h.left + 20; x -= 25) { const e = document.elementFromPoint(x, y); if (e?.closest('.graph-host svg') && !e.closest('.gnode, .gedge, g[data-name]')) return [x, y]; }
      return null; })()""")
    for what, x, y in (('the diagram', *empty), ('a block', *await page.at("document.querySelector('.gnode[data-name=\"Well\"]')"))):
        for kind in ('mousePressed', 'mouseReleased'):
            await page.mouse(kind, x, y, 'right', 1)
        await page.need('!!' + MENU, 'a right-click on %s opens no menu' % what)
        got = await page.ev(WHOLE)
        page.check(got['rows'] >= 8 and got['hidden'] <= 0 and got['out'] == 0, 'the menu of %s is not seen whole: %s' % (what, got))
        await page.key('Escape')
        await page.need('!' + MENU, 'the menu of %s stays' % what)
    await page.size(1100, 420)
    # A menu goes as the window changes, and that is told a frame later.
    await page.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50))))')
    for kind in ('mousePressed', 'mouseReleased'):
        await page.mouse(kind, 700, 300, 'right', 1)
    await page.need('!!' + MENU, 'in a low window a right-click opens no menu')
    got = await page.ev(WHOLE)
    page.check(got['out'] == 0, 'in a low window the menu goes %d px past its edge' % got['out'])
    await page.key('End')
    last = "((m, a) => ({ last: [...m.querySelectorAll('[role^=menuitem]:not(:disabled)')].at(-1) === a, seen: a.getBoundingClientRect().bottom <= m.getBoundingClientRect().bottom + 1 }))(%s, document.activeElement)" % MENU
    page.check(await page.wait('((g) => g.last && g.seen)(%s)' % last, 5), 'the last row is not come to by key: %s' % await page.ev(last))
    await page.key('Escape')
    await page.quiet()


main(begins, escape, by_the_mouse, the_main_button, a_long_list, per_index, indexed_by, grids, narrow, lines, typed_and_shut, another_name, many_of_one_series, import_blocks, nuclides,
     the_diagrams_menu)

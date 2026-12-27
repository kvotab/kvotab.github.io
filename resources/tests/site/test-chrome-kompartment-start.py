"""Kompartment: where a piece of work begins -- the start window, the files opened lately, and the first model step by step.

What each part is made of is in kompartment/test/start.js. This is what the page makes of it (kompartment/src/ui/
startdialog.js, recent.js, firststeps.js, modelpicture.js and app.js), with real presses:

  - the note on an empty diagram has a first compartment, the start window and *Show me how*; one block and it is gone;
  - the window has every example with a picture in the theme's colours and the beginning of its description; a word over
    them narrows them and gives them back; a press opens the example, and the list at the top opens the window as well;
  - a file opened or saved is on the list, in the note and in the next window; it is opened again as it is by then, and
    Save goes on writing to it; one that has been deleted is said to be gone and is off the list; \u00d7 takes one off and
    *Clear the list* all of them, and the files are left alone;
  - a model put aside is brought back from the window, and deleted from it only after a question;
  - the steps: each is gone past by doing it with the mouse and the keys, in the words of the page; what is undone comes
    back; the last has its two ways on; another model puts the line away, and so does \u00d7;
  - a run that comes in on another tab puts a dot on the Chart's, which is said to a screen reader and moves no tab; it
    goes when the Chart or the Table is opened, and with another model;
  - on a phone the window is whole and its buttons can be pressed.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import json
from kompartment_driver import CTRL, META, NOTICE, RAN, main

WINDOW = "document.querySelector('dialog[open].start')"
ASKED = "document.querySelector('dialog[open].ask')"
TITLE = "document.querySelector('#title').textContent"
BLANK = "document.querySelector('.graph-blank:not([hidden])')"
CARDS = "[...document.querySelectorAll('.start-card')].map((c) => c.dataset.example)"
DRAWN = "document.querySelectorAll('.start-card .model-pic').length === document.querySelectorAll('.start-card').length && document.querySelectorAll('.start-card').length > 0"
STEP = "(() => { const b = document.querySelector('#first-steps'); return b.hidden ? null : b.textContent.replace(/×$/, ''); })()"


def button(words, within='document'):
    return "[...%s.querySelectorAll('button')].find((b) => b.textContent.trim() === %s)" % (within, json.dumps(words))


def listed(heading):
    """The names in one of the window's two lists, and null where it is not there."""
    return "(() => { const s = [...document.querySelectorAll('.start-list')].find((e) => e.querySelector('h3').textContent === %s); return s ? [...s.querySelectorAll('.start-row > b')].map((b) => b.textContent) : null; })()" % json.dumps(heading)


FILES, KEPT = listed('Files opened lately'), listed('Put aside in this browser')


def row(name):
    return "[...document.querySelectorAll('.start-row')].find((b) => b.querySelector('b').textContent === %s)" % json.dumps(name)


async def start(page):
    """The window, from the command box: the way there whatever is on the page."""
    mac = await page.ev("/mac/i.test(navigator.userAgentData?.platform || navigator.platform)")
    await page.key('k', META if mac else CTRL)
    await page.need("document.querySelector('.cmd-box')", 'the command box does not open')
    await page.type('start window')
    await page.need("document.querySelector('.cmd-row[aria-selected=\"true\"]')?.textContent.startsWith('Start window')", 'the box does not find the start window')
    await page.key('Enter')
    await page.need(WINDOW, 'the start window does not open')


async def gallery(browser):
    page = await browser.open('?theme=light')
    page.check(await page.ev("[...%s.querySelectorAll('button')].map((b) => b.textContent)" % BLANK) == ['Add a compartment', 'Examples and files…', 'Show me how'],
               'the note offers %s' % await page.ev("[...%s.querySelectorAll('button')].map((b) => b.textContent)" % BLANK))
    await page.click(button('Examples and files…', BLANK))
    await page.need(WINDOW, 'the note does not open the window')
    page.check(await page.wait(DRAWN), 'some example has no picture: %s' % await page.ev("[...document.querySelectorAll('.start-card')].filter((c) => !c.querySelector('.model-pic')).map((c) => c.dataset.example)"))
    want = await page.ev("[...document.querySelectorAll('#example option')].map((o) => o.value).filter((v) => v.endsWith('.json'))")
    cards = await page.ev(CARDS)
    page.check(len(cards) > 20 and cards == want, 'the window has %s, the list at the top %s' % (cards, want))
    page.check(await page.ev("[...document.querySelectorAll('.start-says')].every((s) => s.textContent.length > 40)"), 'an example says nothing of itself')
    page.check(await page.ev("[...document.querySelectorAll('.model-pic')].every((p) => p.querySelectorAll('.gnode-body').length > 0 && [...p.querySelectorAll('.gnode-body')].every((b) => { const r = b.getBoundingClientRect(), f = p.getBoundingClientRect(); return r.width > 2 && r.left >= f.left - 1 && r.right <= f.right + 1 && r.top >= f.top - 1 && r.bottom <= f.bottom + 1; }))"),
               'a picture has nothing in it, or something outside it')
    page.check(await page.ev(FILES) is None and await page.ev(KEPT) is None, 'a browser that has kept nothing has lists: %s %s' % (await page.ev(FILES), await page.ev(KEPT)))

    chip = button('Waste packages', "document.querySelector('.start-chips')")
    await page.click(chip)
    page.check(await page.wait(CARDS + ".join() === 'waste-packages.json'"), 'Waste packages leaves %s' % await page.ev(CARDS))
    page.check(await page.ev(chip + ".getAttribute('aria-pressed')") == 'true', 'the word does not say that it is on')
    await page.click(chip)
    page.check(await page.wait(CARDS + '.length === %d' % len(want)), 'pressed again it does not give them back')

    await page.click("document.querySelector('.start-card[data-example=\"thermostat.json\"]')")
    page.check(await page.wait("!%s && /thermostat/i.test(%s)" % (WINDOW, TITLE)), 'a press on an example does not open it: %s' % await page.ev(TITLE))
    # From the list at the top, which goes on naming the model on screen.
    await page.pick('start')
    await page.need(WINDOW, 'the list at the top does not open the window')
    page.check(await page.ev("document.querySelector('#example').value") == 'thermostat.json', 'the list has lost the model: %s' % await page.ev("document.querySelector('#example').value"))
    await page.click("[...document.querySelectorAll('.start-act')].find((b) => /New model/.test(b.textContent))")
    page.check(await page.wait("!%s && !!%s" % (WINDOW, BLANK)), 'New model does not give an empty one')
    await page.click(button('Add a compartment', BLANK))
    page.check(await page.wait("!%s && document.querySelectorAll('.graph-host .gnode').length === 1" % BLANK), 'the first button adds no compartment, or the note stays')
    await page.quiet()


async def colours(browser):
    """The kinds of block in the theme's colours, in the pictures as on the diagram."""
    page = await browser.open('?model=recorders.json&theme=dark')
    fills = "(host) => Object.fromEntries([...document.querySelectorAll(host + ' .gnode')].filter((g) => !g.querySelector('.gnode-body').style.fill).map((g) => [[...g.classList].find((c) => c.startsWith('gnode-')), getComputedStyle(g.querySelector('.gnode-body')).fill]))"
    on = await page.ev("(%s)('.graph-host')" % fills)
    page.check(len(on) >= 6 and len(set(on.values())) >= 5, 'the diagram has the kinds in %s' % on)
    bare = await page.ev("getComputedStyle(document.documentElement).getPropertyValue('--node-fill').trim()")
    plain = await page.ev("(() => { const e = document.createElement('i'); e.style.color = %s; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; })()" % json.dumps(bare))
    page.check(plain not in on.values(), 'a kind has no colour of its own on the diagram: %s' % on)
    await start(page)
    await page.need(DRAWN, 'the pictures are not drawn')
    there = await page.ev("(%s)('.start-card[data-example=\"recorders.json\"]')" % fills)
    page.check(there == {k: v for k, v in on.items() if k in there} and len(there) == len(on), 'the picture has %s, the diagram %s' % (there, on))
    await page.quiet()


async def files(browser):
    page = await browser.open('?model=decay-chain.json&theme=light', files=True)
    await page.ev("window.__write('first.json', JSON.stringify({ name: 'The first', compartments: [{ name: 'A', initial: '1' }], simulation: { end_time: 10 } }))")
    await page.ev("window.__write('second.json', JSON.stringify({ name: 'The second', compartments: [{ name: 'B', initial: '2' }], simulation: { end_time: 10 } }))")
    for name, title in (('first.json', 'The first'), ('second.json', 'The second')):
        await page.ev("window.__next = %s; true" % json.dumps(name))
        await page.click("document.querySelector('#open')")
        await page.need(TITLE + ' === %s' % json.dumps(title), '%s is not opened' % name)
    await start(page)
    page.check(await page.wait(FILES + "?.join() === 'second.json,first.json'"), 'the files opened are %s' % await page.ev(FILES))
    page.check('The first' in await page.ev(row('first.json') + '.textContent'), 'the model in it is not named: %s' % await page.ev(row('first.json') + '.textContent'))
    # Written to by another program meanwhile: opened again, it is the file as it is.
    await page.ev("window.__write('first.json', JSON.stringify({ name: 'The first, later', compartments: [{ name: 'A', initial: '1' }], simulation: { end_time: 10 } }))")
    await page.click(row('first.json'))
    page.check(await page.wait("!%s && %s === 'The first, later'" % (WINDOW, TITLE)), 'the file is not opened as it is now: %s' % await page.ev(TITLE))

    # Save goes on writing there, from the file opened again.
    await page.click("document.querySelector('.tree-tab[aria-label=\"Add a compartment\"]')")
    await page.need("!document.querySelector('#undo').disabled", 'the edit is not made')
    mac = await page.ev("/mac/i.test(navigator.userAgentData?.platform || navigator.platform)")
    await page.key('s', META if mac else CTRL)
    page.check(await page.wait("(async () => { try { return JSON.parse(await window.__read('first.json')).compartments.length === 2; } catch { return false; } })()"), 'Save does not write to the file opened from the list')

    # The next window has them, in the note on its empty diagram too.
    other = await browser.open('?theme=light', files=True)
    page.check(await other.wait("[...document.querySelectorAll('.graph-blank-files button')].map((b) => b.textContent).join() === 'first.json,second.json'"),
               'the note in the next window has %s' % await other.ev("[...document.querySelectorAll('.graph-blank-files button')].map((b) => b.textContent)"))
    await other.click(button('second.json', BLANK))
    page.check(await other.wait(TITLE + " === 'The second'"), 'a press in the note does not open the file: %s' % await other.ev(NOTICE))
    # And by name.
    await other.key('k', META if mac else CTRL)
    await other.need("document.querySelector('.cmd-box')", 'the command box does not open')
    await other.type('first.json')
    await other.key('Enter')
    page.check(await other.wait(TITLE + " === 'The first, later'"), 'the command box does not open it by name')

    # One that is gone, and one the browser will not let the page read.
    await other.ev("(async () => { await (await navigator.storage.getDirectory()).removeEntry('second.json'); return true; })()")
    await start(other)
    await other.need(FILES + "?.includes('second.json')", 'the file is not on the list')
    await other.click(row('second.json'))
    page.check(await other.wait("/not where it was/.test(%s)" % NOTICE), 'a file that is gone is not said to be: %s' % await other.ev(NOTICE))
    page.check(await other.ev(TITLE) == 'The first, later', 'the model on screen went with it')
    await start(other)
    page.check(await other.wait(FILES + "?.join() === 'first.json'"), 'it is still on the list: %s' % await other.ev(FILES))
    await other.ev("FileSystemFileHandle.prototype.queryPermission = async () => 'prompt'; FileSystemFileHandle.prototype.requestPermission = async () => 'denied'; true")
    await other.click(row('first.json'))
    page.check(await other.wait("/not been given leave to read/.test(%s)" % NOTICE), 'a refusal is not said: %s' % await other.ev(NOTICE))

    # Off the list, and the file still there.
    await start(other)
    await other.click("document.querySelector('.start-drop')")
    page.check(await other.wait(FILES + ' === null'), 'the × leaves it on the list')
    page.check('The first, later' in await other.ev("window.__read('first.json')"), 'the file went with its place on the list')
    await other.key('Escape')
    # The first window hears of it when it next asks.
    await start(page)
    page.check(await page.wait(FILES + ' === null'), 'the first window still has %s' % await page.ev(FILES))
    await page.key('Escape')
    await page.ev("window.__write('third.json', JSON.stringify({ name: 'The third', compartments: [{ name: 'C', initial: '3' }] }))")
    await page.ev("window.__next = 'third.json'; true")
    await page.click("document.querySelector('#open')")
    await page.need(TITLE + " === 'The third'", 'the third file is not opened')
    await start(page)
    await page.need(FILES + "?.join() === 'third.json'", 'a file opened after that is not on the list')
    await page.click(button('Clear the list'))
    page.check(await page.wait("!!%s && %s === null" % (WINDOW, FILES)), 'Clear the list leaves %s' % await page.ev(FILES))
    await page.quiet()
    await other.quiet()


async def kept(browser):
    page = await browser.open('?model=four-compartment.json&theme=light')
    await page.click("document.querySelector('.tree-tab[aria-label=\"Add a compartment\"]')")
    await page.need("!document.querySelector('#undo').disabled", 'the edit is not made')
    title = await page.ev(TITLE)
    await page.click("document.querySelector('#new')")
    await page.need(BLANK, 'New does not give an empty model')
    await start(page)
    page.check(await page.ev(KEPT) == [title], 'the model put aside is not in the window: %s' % await page.ev(KEPT))
    await page.click("document.querySelector('.start-drop')")
    await page.need(ASKED, 'a model is deleted without a question')
    page.check('only copy' in await page.ev(ASKED + '.textContent'), 'the question does not say what goes: %s' % await page.ev(ASKED + '.textContent'))
    await page.click(button('Cancel', ASKED))
    await page.need("!%s && !!%s" % (ASKED, WINDOW), 'Cancel does not go back to the window')
    page.check(await page.ev(KEPT) == [title], 'Cancel deletes it all the same')
    await page.click(row(title))
    page.check(await page.wait("!%s && %s === %s && document.querySelectorAll('.graph-host .gnode').length === 6" % (WINDOW, TITLE, json.dumps(title))), 'it is not brought back')
    await page.click("document.querySelector('#new')")
    await page.need(BLANK, 'New does not give an empty model')
    await start(page)
    await page.need(KEPT + '?.length === 1', 'it was not put aside again')
    await page.click("document.querySelector('.start-drop')")
    await page.need(ASKED, 'the question does not come')
    await page.click(button('Delete it', ASKED))
    page.check(await page.wait("!!%s && !%s && %s === null" % (WINDOW, ASKED, KEPT)), 'Delete it leaves it there: %s' % await page.ev(KEPT))
    page.check(await page.ev("!document.querySelector('#aside-group')"), 'the list at the top still has it')
    await page.quiet()


async def steps(browser):
    page = await browser.open('?theme=light')

    async def at(n, words, what):
        page.check(await page.wait("(%s ?? '').startsWith('Step %d of 7') && %s.includes(%s)" % (STEP, n, STEP, json.dumps(words)), 8), '%s: the line says %s' % (what, await page.ev(STEP)))
    await page.click(button('Show me how', BLANK))
    await at(1, 'Add a compartment', 'at the start')
    page.check(not await page.ev("[...%s.querySelectorAll('button')].some((b) => b.textContent === 'Show me how' && b.getBoundingClientRect().width)" % BLANK), 'the note goes on offering it')
    ring = "(s) => getComputedStyle(document.querySelector(s)).outlineStyle"
    page.check(await page.ev("(%s)('.graph-blank .primary')" % ring) == 'solid', 'the button the step is about is not marked')
    await page.click(button('Add a compartment', BLANK))
    await at(2, 'beside C', 'with one compartment')
    page.check(await page.ev("(%s)('.canvas-bar .canvas-bar-drag')" % ring) == 'solid', 'the bar\'s button is not marked')
    # Dragged out of the bar to a place of its own, as the bar's buttons can be.
    x, y = await page.at("document.querySelector('.canvas-bar .canvas-bar-drag')")
    to = await page.ev("(() => { const r = document.querySelector('.gnode').getBoundingClientRect(); return [r.right + 150, r.y + r.height / 2]; })()")
    await page.drag("document.querySelector('.canvas-bar .canvas-bar-drag')", (to[0] - x, to[1] - y))
    await at(3, 'drag the round handle on the right edge of C onto C1', 'with two')
    x, y = await page.at("document.querySelector('.gnode[data-name=\"C\"] .gport-dot')")
    to = await page.ev("(() => { const r = document.querySelector('.gnode[data-name=\"C1\"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
    await page.drag("document.querySelector('.gnode[data-name=\"C\"] .gport-dot')", (to[0] - x, to[1] - y))
    await at(4, 'Give C something to hold', 'once joined')

    async def write(what, label, value):
        """A block's settings by two presses on it, and a number in the field the step names."""
        await page.click(what, clicks=2)
        await page.need("document.querySelector('dialog[open]')", 'two presses open no settings for %s' % label)
        await fill(label, value)

    async def fill(label, value):
        await page.click("[...document.querySelectorAll('dialog[open] .insp-row')].find((r) => r.querySelector('.insp-label')?.textContent === %s)?.querySelector('textarea, input')" % json.dumps(label), clicks=3)
        await page.type(value)
        await page.key('Tab')
        await page.key('Escape')
        await page.need("!document.querySelector('dialog[open]')", 'the settings do not close')
    await write("document.querySelector('.gnode[data-name=\"C\"] .gnode-body')", 'Initial inventory', '1000')
    await at(5, 'Five hundredths of what C holds', 'with an inventory')
    line = "(() => { const p = document.querySelector('.gedge .gedge-hit, .gedge .gedge-line'); return p; })()"
    spot = await page.ev("(() => { const p = %s, q = p.getPointAtLength(p.getTotalLength() * 0.32), m = p.getScreenCTM(); return [q.x * m.a + m.e, q.y * m.d + m.f]; })()" % line)
    for k in (1, 2):
        await page.mouse('mousePressed', *spot, 'left', k)
        await page.mouse('mouseReleased', *spot, 'left', k)
    await page.need("document.querySelector('dialog[open]')", 'two presses on the line open no settings')
    await fill('Rate coefficient', '0.05')
    await at(6, 'Press Run', 'with a rate')
    page.check(await page.ev("(%s)('#run')" % ring) == 'solid', 'Run is not marked')

    # Undone, the step is there to be taken again.
    await page.click("document.querySelector('#undo')")
    await at(5, 'Rate coefficient', 'the rate undone')
    await page.click("document.querySelector('#redo')")
    await at(6, 'Press Run', 'and done again')
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the model does not run')
    await at(7, 'Chart', 'after the run')
    await page.click("document.querySelector('.tab[data-tab=\"chart\"]')")
    page.check(await page.wait("(%s ?? '').startsWith('That is a model, and a run of it.')" % STEP), 'the end is not said: %s' % await page.ev(STEP))
    page.check(await page.wait("[...document.querySelectorAll('#legend .legend-line')].map((b) => b.textContent.trim().split(/\\s/)[0]).sort().join() === 'C,C1'"),
               'the chart has %s' % await page.ev("[...document.querySelectorAll('.legend-line')].map((b) => b.textContent)"))
    # An edit after the end does not begin it again.
    await page.tab('build')
    await page.click("document.querySelector('.tree-tab[aria-label=\"Add a compartment\"]')")
    page.check(await page.wait("/That is a model/.test(%s)" % STEP), 'an edit after the end begins the steps again: %s' % await page.ev(STEP))
    await page.click(button('Your first model', "document.querySelector('#first-steps')"))
    at_head = "(() => { const h = [...document.querySelectorAll('#panel-help :is(h1, h2, h3)')].find((e) => e.textContent.trim() === 'Your first model'); const b = h?.getBoundingClientRect(); return !!b && b.top >= 0 && b.top < innerHeight; })()"
    page.check(await page.wait("%s === null && %s" % (STEP, at_head)), 'the Guide is not gone to, or the line stays')
    await page.quiet()


async def put_away(browser):
    """The steps over a model that is not New's begin a new one; × and another model end them."""
    page = await browser.open('?model=four-compartment.json&theme=light')
    await start(page)
    await page.click("[...document.querySelectorAll('.start-act')].find((b) => /first model/.test(b.textContent))")
    page.check(await page.wait("(%s ?? '').startsWith('Step 1 of 7') && !!%s" % (STEP, BLANK)), 'the steps do not begin on a new model: %s' % await page.ev(STEP))
    await page.click("document.querySelector('#first-steps .fault-shut')")
    page.check(await page.wait(STEP + ' === null'), '× leaves the line')
    page.check(await page.ev("!document.documentElement.hasAttribute('data-first-step')"), 'the marks stay when the line has gone')
    await page.click(button('Show me how', BLANK))
    await page.need(STEP, 'the steps do not begin again')
    await page.pick('decay-chain.json')
    await page.need("/Neptunium/.test(%s)" % TITLE, 'the example is not opened')
    page.check(await page.wait(STEP + ' === null'), 'the line stays over an example')
    await page.quiet()


async def not_looked_at(browser):
    page = await browser.open('?model=biosphere.json&theme=light')
    tab = "document.querySelector('.tab[data-tab=\"chart\"]')"
    # What the browser draws of it, and what a screen reader is told.
    dot = "(() => { const s = getComputedStyle(%s, '::after'); return s.content !== 'none' && parseFloat(s.width) > 4; })()" % tab
    said = tab + ".getAttribute('aria-label')"
    places = "[...document.querySelectorAll('.tab')].map((t) => Math.round(t.getBoundingClientRect().x * 10) / 10)"
    run = "document.querySelector('#run')"

    async def ran():
        await page.ev("(() => { document.querySelector('#status').textContent = ''; return true; })()")
        await page.click(run)
        await page.need(RAN, 'the model does not run')
    before = await page.ev(places)
    page.check(not await page.ev(dot), 'a dot before there is a run')
    await ran()
    page.check(await page.wait(dot, 5) and 'not looked at' in (await page.ev(said) or ''), 'no dot after a run on the Build tab, or none for a screen reader: %r' % await page.ev(said))
    page.check(await page.ev(places) == before, 'the dot moves the tabs')
    await page.tab('chart')
    page.check(not await page.ev(dot) and await page.ev(said) is None, 'the dot stays when the Chart is opened')
    await ran()
    page.check(not await page.ev(dot), 'a dot on the tab in front')
    await page.tab('build')
    page.check(not await page.ev(dot), 'and one for results that have been looked at')
    await ran()
    page.check(await page.wait(dot, 5), 'no dot after the next run')
    await page.tab('table')
    page.check(not await page.ev(dot), 'the dot stays when the Table is opened')
    await page.tab('build')
    await ran()
    await page.need(dot, 'no dot after the last run')
    await page.pick('decay-chain.json')
    await page.need("document.title.startsWith('Neptunium')", 'the other example does not open')
    page.check(not await page.ev(dot), 'the dot of the last model is on the next')
    await page.quiet()


async def on_a_phone(browser):
    page = await browser.open('?theme=light', size=(390, 844))
    await page.size(390, 844, 3, True)
    await page.need("document.documentElement.classList.contains('is-compact')", 'the page does not lay itself out for a phone')
    await page.click(button('Examples and files…', BLANK))
    await page.need(DRAWN, 'the pictures are not drawn')
    page.check(await page.ev("(() => { const d = %s.getBoundingClientRect(), b = document.querySelector('.start .modal-body'); return d.left >= 0 && d.right <= document.documentElement.clientWidth && d.top >= 0 && d.bottom <= document.documentElement.clientHeight && b.scrollWidth <= b.clientWidth; })()" % WINDOW), 'the window is not whole')
    page.check(await page.ev("[...document.querySelectorAll('.start-act, .start-chips button, .start-card')].every((b) => b.getBoundingClientRect().height >= 20 && b.scrollWidth <= b.clientWidth + 1)"), 'a button is cut off')
    await page.click("[...document.querySelectorAll('.start-act')].find((b) => /first model/.test(b.textContent))")
    await page.need(STEP, 'the steps do not begin')
    page.check('hold a finger on' in await page.ev(STEP), 'a finger is told to right-click: %s' % await page.ev(STEP))
    page.check(await page.ev("(() => { const at = (s) => document.querySelector('#first-steps ' + s).getBoundingClientRect(); return Math.abs(at('.step-count').top + at('.step-count').height / 2 - at('.fault-shut').top - at('.fault-shut').height / 2) < 4 && at('.draft-what').top >= at('.fault-shut').bottom - 1 && at('.fault-shut').right > at('.draft-what').right - 12; })()"),
               'the × is not at the end of the line with the count')
    page.check(await page.ev("(() => { const b = document.querySelector('#first-steps').getBoundingClientRect(); return b.left >= 0 && b.right <= document.documentElement.clientWidth && document.documentElement.scrollWidth <= document.documentElement.clientWidth; })()"), 'the line is wider than the phone')
    await page.quiet()


main(gallery, colours, files, kept, steps, put_away, not_looked_at, on_a_phone)

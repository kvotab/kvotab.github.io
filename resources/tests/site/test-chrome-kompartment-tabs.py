"""Kompartment: a Tab out of a field somebody has typed in.

The browser commits the field before the next one has the keyboard, and the form is drawn again on that change, so the
control that Tab was going to is no longer there. With real keys (kompartment/src/ui/presses.js):

  - in a block's settings and in the Simulation section, Tab after typing goes where it goes from a field that was left as
    it was, and so does Shift+Tab; what is typed next takes the place of what is in the field;
  - a column of values per index is typed with nothing but digits and Tab, and is in the model;
  - a window that lies over the page does the same;
  - a Tab the field keeps for itself, to take what the list under it offers, stays in the field;
  - where the change adds a row, the keyboard is in the control that was next;
  - out of the last field of a window that stands beside the page it is in the window still, where Escape closes it;
  - on no tab does anything to press stand where a scroll bar that lies over the page is drawn, as a Mac's does with a
    trackpad: the bar takes the presses for as long as it shows;
  - and the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. pylab/tests/webkit.py and firefox.py stand in for Chrome's port, and the
test runs in Safari's engine and in Firefox as it is. Exit status is 0 when every check passes.
"""
import json
from kompartment_driver import CTRL, META, RAN, SHIFT, main

WINDOW = "[...document.querySelectorAll('dialog[open]')].at(-1)"
# What has the keyboard, by its row's name and which field of the row it is, and what is in it and marked.
HAS = """(() => { const e = document.activeElement; if (!e || e === document.body) return null;
  const row = e.closest('tr, .insp-row, .sim-row, label, .field, .insp-defaults > *') ?? e.parentElement;
  const like = [...row.querySelectorAll('input, textarea, select, button, summary')];
  const words = (row.querySelector('.insp-label, th, .insp-entry-name, td, span') ?? row).textContent.trim().slice(0, 40);
  return [e.tagName, e.getAttribute('aria-label') || e.dataset.sim || words, like.indexOf(e)].join(' | '); })()"""
MARKED = "(() => { const e = document.activeElement; return e.tagName === 'INPUT' && e.selectionStart === 0 && e.selectionEnd === e.value.length; })()"


def labelled(label, within=WINDOW):
    return "[...%s.querySelectorAll('.insp-row')].find((r) => r.querySelector('.insp-label')?.textContent.startsWith(%s))?.querySelector('textarea, input')" % (within, json.dumps(label))


async def mac(page):
    return META if await page.ev("/mac/i.test(navigator.userAgentData?.platform || navigator.platform)") else CTRL


async def settings(page, name):
    """A block's settings, by two presses on it."""
    await page.click("[...document.querySelectorAll('.graph-host .gnode')].find((g) => g.dataset.name === %s)?.querySelector('.gnode-body')" % json.dumps(name), clicks=2)
    await page.need(WINDOW, 'two presses open no settings for %s' % name)


async def write(page, value, all_of_it):
    """What a hand does in a field it is in: everything marked, and the new value over it."""
    await page.key('a', all_of_it)
    await page.type(value)


async def settled(page):
    """The page having done what it does with the key before: two frames, and the turn after them."""
    await page.ev("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 0))))")


async def both_ways(page, field, value, what, all_of_it):
    """Tab and Shift+Tab out of a field: where each goes after a change is where it goes after none."""
    for mods, way in ((0, 'Tab'), (SHIFT, 'Shift+Tab')):
        await page.click(field)
        await page.key('Tab', mods)
        await settled(page)
        want = await page.ev(HAS)
        await page.click(field)
        await write(page, value, all_of_it)
        value = value + '1'
        await page.key('Tab', mods)
        await page.wait("%s === %s" % (HAS, json.dumps(want)), 3)
        page.check(want and await page.ev(HAS) == want, '%s, %s after typing: %s has the keyboard, and %s when nothing was typed' % (what, way, await page.ev(HAS), want))


async def a_blocks_settings(browser):
    page = await browser.open('?model=four-compartment.json')
    everything = await mac(page)
    await settings(page, 'C1')
    for label, value in (('Name', 'Lake'), ('Unit', 'g'), ('Initial inventory', '12'), ('Absolute tolerance', '0.')):
        await both_ways(page, labelled(label), value, 'the settings, ' + label, everything)
    # What is typed next is typed there, over what was in it.
    # Keys one after the other with nothing between them, as a program that types for its user sends them.
    await page.click(labelled('Name'))
    await write(page, 'Pond', everything)
    await page.key('Tab')
    await page.type('t')
    page.check(await page.ev("document.activeElement === %s && document.activeElement.value === 't'" % labelled('Unit')), 'a letter right after the Tab is not in the next field: %s' % await page.ev(HAS))
    await page.key('Tab', SHIFT)
    await write(page, 'Pond', everything)
    await page.key('Tab')
    await page.wait("%s === %s && %s" % ('document.activeElement', labelled('Unit'), MARKED), 3)
    page.check(await page.ev(MARKED), 'what is in the next field is not marked, so that what is typed is added to it')
    await page.type('kg')
    await page.key('Tab')
    await page.key('Escape')
    model = await page.model()
    pond = next((c for c in model['compartments'] if c['name'] == 'Pond'), None)
    page.check(pond and pond['unit'] == 'kg', 'the model has %s' % pond)
    await page.quiet()


async def a_column(browser):
    """The values per index, from the first to the last."""
    page = await browser.open('?model=decay-chain.json')
    everything = await mac(page)
    first = (await page.model())['compartments'][0]['name']
    await page.tab('build')
    await settings(page, first)
    cells = "[...%s.querySelectorAll('.insp-entry')].map((r) => r.querySelector('textarea'))" % WINDOW
    cell = cells + '[%d]'
    many = await page.ev(cells + '.length')
    page.check(many == 5, 'there are %s values per index to type' % many)
    await page.click(cell % 0)
    said = []
    for k in range(many):
        page.check(await page.wait("document.activeElement === %s" % (cell % k), 3), 'row %d: %s has the keyboard' % (k, await page.ev(HAS)))
        await write(page, str(100 + k), everything)
        said.append(str(100 + k))
        # Tab until the first field of the next row, as a hand does past the row's other fields.
        for _ in range(8):
            await page.key('Tab')
            await settled(page)
            if k == many - 1 or await page.ev("document.activeElement === %s" % (cell % (k + 1))):
                break
    page.check(await page.ev(cells + '.map((c) => c.value)') == said, 'the column has %s, and %s was typed' % (await page.ev(cells + '.map((c) => c.value)'), said))
    await page.key('Escape')
    entries = next(c for c in (await page.model())['compartments'] if c['name'] == first)['entries']
    page.check([float(e['initial']) for e in entries] == [float(v) for v in said], 'the model has %s' % entries)
    await page.quiet()


async def the_simulation(browser):
    page = await browser.open('?model=four-compartment.json')
    everything = await mac(page)
    await page.ev("document.querySelectorAll('#sidebar details').forEach((d) => { d.open = true; }); 1")
    field = "document.querySelector('#sidebar [data-sim=\"%s\"]')"
    for name, value in (('end_time', '5000'), ('output_points', '60'), ('rtol', '1e-5')):
        await both_ways(page, field % name, value, 'the Simulation section, ' + name, everything)
    now = (await page.model())['simulation']
    page.check(now['end_time'] == 50001 and now['output_points'] == 601, 'the model has %s and %s, and 50001 and 601 were typed' % (now['end_time'], now['output_points']))
    await page.quiet()


async def a_window_over_the_page(browser):
    page = await browser.open('?model=biosphere.json')
    everything = await mac(page)
    await page.click("document.querySelector('#analyse')")
    await page.click("[...document.querySelectorAll('.menu-item')].find((b) => /Probabilistic/.test(b.textContent))")
    await page.need(WINDOW, 'the window does not open')
    page.check(await page.ev(WINDOW + ".matches(':modal')"), 'the window lets the page be used')
    field = "[...%s.querySelectorAll('.modal-body input')].filter((e) => /^(text|number|search)$/.test(e.type) && !e.disabled && e.getClientRects().length)[0]" % WINDOW
    await both_ways(page, field, '37', 'a window over the page', everything)
    await page.quiet()


async def what_a_field_keeps(browser):
    """A Tab that takes what the list under an equation offers."""
    page = await browser.open('?model=biosphere.json')
    everything = await mac(page)
    name = await page.ev("[...document.querySelectorAll('.graph-host .gnode-expression, .graph-host .gnode-compartment')][0].dataset.name")
    await settings(page, name)
    box = "[...%s.querySelectorAll('textarea[role=combobox]')].filter((e) => e.getClientRects().length)[0]" % WINDOW
    await page.click(box)
    await write(page, 'ex', everything)
    await page.need("document.querySelector('.ac-pop')?.getClientRects().length", 'the box offers nothing')
    await page.key('Tab')
    await settled(page)
    page.check(await page.ev("document.activeElement === %s && document.activeElement.value.length > 2" % box), 'a Tab that takes an offer leaves the box: %s' % await page.ev(HAS))
    await page.quiet()


async def the_last_field(browser):
    """Nothing comes after it in its window, which is drawn again on its change and hears Escape while the keyboard is in it."""
    page = await browser.open('?model=four-compartment.json')
    everything = await mac(page)
    await page.ev("""(async () => { const { openModal } = await import('./src/ui/modal.js'); let holds = '1';
      const w = openModal({ title: 'One field', floating: true, build: (body) => {
        const box = Object.assign(document.createElement('input'), { type: 'text', className: 'the-last', value: holds });
        box.setAttribute('aria-label', 'Value');
        box.addEventListener('change', () => { holds = box.value; w.refresh(); });
        body.append(box); } }); return true; })()""")
    await page.click(WINDOW + ".querySelector('.the-last')")
    await write(page, '2', everything)
    await page.key('Tab')
    page.check(await page.wait("document.activeElement === %s.querySelector('.modal-body')" % WINDOW, 3), 'the keyboard is in %s' % await page.ev("document.activeElement.outerHTML.slice(0, 80)"))
    page.check(await page.ev(WINDOW + ".querySelector('.the-last').value") == '2', 'what was typed is not there')
    await page.key('Escape')
    page.check(await page.wait("!document.querySelector('dialog[open]')", 3), 'Escape does not close the window')
    await page.quiet()



#: What stands in the last 16 pixels of a box that scrolls: [the box, how many, the first of them].
UNDER_A_BAR = """(() => { const out = [];
  for (const box of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(box);
    if (!/auto|scroll/.test(cs.overflowY) || cs.scrollbarWidth === 'none' || box.clientHeight < 20 || box.scrollHeight < box.clientHeight + 2) continue;
    const right = box.getBoundingClientRect().left + box.clientLeft + box.clientWidth;
    const under = [...box.querySelectorAll('button, input, select, textarea, a[href], summary, [role=button]')].filter((n) => {
      const r = n.getBoundingClientRect(), x = (r.left + r.right) / 2;
      return r.width && r.height && x > right - 16 && x < right && getComputedStyle(n).visibility !== 'hidden'; });
    if (under.length) out.push([box.id || box.className, under.length, under[0].getAttribute('aria-label') || under[0].textContent.trim().slice(0, 40)]);
  } return out; })()"""


async def under_a_scroll_bar(browser):
    page = await browser.open('?model=biosphere.json&theme=light', size=(1280, 720))
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the model did not run')
    await page.ev("document.querySelectorAll('#sidebar details').forEach((d) => { d.open = true; })")
    page.check(await page.ev("(() => { const t = document.querySelector('#sb-top'); return t.scrollHeight > t.clientHeight + 40; })()"), 'the left panel has nothing to scroll')
    for tab in ('build', 'matrix', 'indexlists', 'inputs', 'chart', 'table', 'app', 'model', 'code', 'help'):
        await page.tab(tab)
        await settled(page)
        found = await page.ev(UNDER_A_BAR)
        page.check(not found, 'on the tab %s there is something to press under a scroll bar: %s' % (tab, found))
    await page.quiet()


main(a_blocks_settings, a_column, the_simulation, a_window_over_the_page, what_a_field_keeps, the_last_field, under_a_scroll_bar)

"""Runs in the page tests of Kompartment: a model run, sampled and asked about, and what the page says of the results.

A page opened with `ran` has the gates of kompartment_files.py, so that the end of a run, a sample or an analysis can be
held while something else is done; and the clipboard is the test's own.
"""
from kompartment_driver import IDLE, META, RAN, SAID
from kompartment_files import GATES, SHUT, words

WINDOW = "[...document.querySelectorAll('dialog[open]')].at(-1)"
TEXT = "((n) => (n?.innerText ?? '').replace(/\\s+/g, ' ').trim())"
#: What the chart is of, what the table is of, and what is said over the chart of results that are not the model's any more.
DRAWN = "document.querySelector('#chart-what').textContent.replace(/\\s+/g, ' ')"
TABLED = "document.querySelector('#table-what').textContent.replace(/\\s+/g, ' ')"
STALE = "[...document.querySelectorAll('#panel-chart .stale')].map((n) => n.textContent.replace(/\\s+/g, ' ')).join(' ')"
SOLVED = "window.__sent.filter((t) => t === 'run' || t === 're-evaluate').length"
STRIP = "[...document.querySelectorAll('#error .problem')].map((r) => r.innerText.replace(/\\s+/g, ' '))"
KIND = "[...document.querySelectorAll('dialog[open] .save-kind')].find((b) => b.querySelector('.save-kind-name').textContent === %s)"
#: The clipboard, the test's own.
COPIES = """;(() => { window.__copied = []; const put = async (t) => { window.__copied.push(String(t)); };
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: put } }); })();"""


def button(text):
    return "[...%s.querySelectorAll('button')].find((b) => !b.hidden && b.textContent.trim() === %s)" % (WINDOW, words(text))


async def ran(browser, model, query='', prelude='', **more):
    """An example opened, and run."""
    page = await browser.open('?model=%s&theme=light%s' % (model, query), files=True, prelude=GATES + COPIES + prelude, **more)
    await page.need(IDLE, 'the page is not ready')
    await run(page)
    return page


async def run(page):
    """Run pressed, and the run waited for."""
    n = await page.ev(SOLVED)
    await page.click("document.querySelector('#run')")
    await page.need('%s > %d && %s' % (SOLVED, n, RAN), 'the model does not run')


async def typed(page, box, text):
    """A box typed over, and left."""
    await page.click("document.querySelector(%s)" % words(box))
    await page.key('a', META)
    await page.type(str(text))
    await page.key('Tab')


async def setting(page, name, value):
    """A setting of the simulation, in the panel at the left."""
    await page.ev("(() => { for (let e = document.querySelector('[data-sim=%s]'); e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; return true; })()" % name)
    if await page.ev("document.querySelector('[data-sim=%s]').tagName" % name) == 'SELECT':
        await chosen(page, '[data-sim=%s]' % name, value)
    else:
        await typed(page, '[data-sim=%s]' % name, value)


async def chosen(page, box, value):
    """A list's choice, by its value or by how its words begin."""
    said = await page.ev("""((s, v) => { const o = s && ([...s.options].find((x) => x.value === v) ?? [...s.options].find((x) => x.textContent.trim().startsWith(v)));
      if (!o) return null; s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); return o.textContent.trim(); })(document.querySelector(%s), %s)""" % (words(box), words(value)))
    if said is None:
        raise AssertionError('no %s in %s; the page: %s' % (value, box, await page.where()))
    return said


VARYING = "[...document.querySelectorAll('dialog[open] .prob-more')].map((p) => p.textContent).filter((t) => /varying/.test(t)).join(' ')"


async def asked_for(page, n, only=None):
    """The window of the probabilistic run filled in, and Run pressed; `only` the inputs that are to vary."""
    await page.command('Probabilistic…', "document.querySelector('dialog[open] .prob-summary')")
    if only:
        await page.click("[...document.querySelectorAll('dialog[open] .pdf-row')].find((r) => /Vary only some/.test(r.textContent)).querySelector('input')")
        await page.need(VARYING + " !== ''", 'there is no list of inputs')
        await page.click(button('None'))
        for name in only:
            await page.click("[...document.querySelectorAll('dialog[open] .prob-item.is-pick')].find((l) => l.textContent.trim() === %s).querySelector('input')" % words(name))
    await typed(page, 'dialog[open] input[type=text]', n)
    await page.ev("document.querySelector('#flash').replaceChildren(); true")
    await page.click("[...document.querySelectorAll('dialog[open] button.primary')].at(-1)")


async def sampled(page, n, only=None):
    await asked_for(page, n, only)
    await page.need("%s && %s && %s.some((s) => /realisations in/.test(s))" % (SHUT, IDLE, SAID), 'there is no sample')


async def closed(page):
    for _ in range(3):
        if await page.ev(SHUT):
            return
        await page.key('Escape')
        await page.wait(SHUT, 1)
    await page.need(SHUT, 'a window stays open')


async def renamed(page, was, name):
    """A block given another name in its settings."""
    await page.command(was, "true")
    await page.key('Enter')
    box = "[...document.querySelectorAll('dialog[open] input')].find((i) => i.value === %s)" % words(was)
    await page.need(box, 'the settings of %s have no name to change' % was)
    await page.click(box)
    await page.key('a', META)
    await page.type(name)
    await page.key('Enter')
    await page.need("document.querySelector('.trow-block[data-key=%s]')" % words('b:' + name), 'the block is not renamed')
    await closed(page)

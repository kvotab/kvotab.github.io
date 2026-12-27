"""Kompartment: the charts over time in the windows of an analysis, and what an analysis leaves in the model.

  - *What drove it*, a global sensitivity analysis and dy/dp draw the inputs over the run on the time axis the Chart has: a
    log one with the decades lettered, or an even one with round steps; how far along it each time stands is read off what is
    lettered on the canvas;
  - a table read *at a time* begins at the end of the run, where the reader is, and a line in the chart is at that time;
  - a tornado at the model's own percentiles is no change of the model: nothing to save, nothing to undo.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import json
import math
from kompartment_driver import IDLE, LIMIT, SAID, main

#: What is lettered on a canvas, and where: the browser's own letters, each kept as it is drawn.
LETTERS = """{ const fill = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) { (window.__letters ??= []).push([this.canvas, String(text), x, y]); return fill.call(this, text, x, y, ...rest); }; }"""
FRONT = "[...document.querySelectorAll('dialog[open]')].at(-1)"
CANVAS = FRONT + "?.querySelector('.sens-canvas')"
#: The lowest line of letters on the canvas of the window in front, from left to right: [what it says, where].
AXIS = """(() => { const c = %s; const all = (window.__letters ?? []).filter(([on]) => on === c).map(([, ...one]) => one); if (!all.length) return [];
  const low = Math.max(...all.map(([, , y]) => y)); return [...new Map(all.filter(([, , y]) => y === low).map(([text, x]) => [text, x]))].sort((a, b) => a[1] - b[1]); })()""" % CANVAS
FRAMES = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))'


async def press(page, words):
    button = "[...(%s)?.querySelectorAll('button') ?? []].find((b) => !b.disabled && b.textContent.trim() === %s)" % (FRONT, json.dumps(words))
    await page.need('!!(%s)' % button, 'there is no %r to press' % words)
    await page.click(button)


async def choose(page, value, called=''):
    """A choice in the list of the window in front that has it."""
    await page.ev("(() => { const s = [...%s.querySelectorAll('select')].find((s) => %s && [...s.options].some((o) => o.value === %s)); s.value = %s; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()"
                  % (FRONT, "s.getAttribute('aria-label') === %s" % json.dumps(called) if called else 'true', json.dumps(value), json.dumps(value)))


async def axis(page, what, log, end=1e6):
    """That what is lettered under the chart is a time axis of the kind asked for, up to the end of the run: each letter as far along as its time is."""
    await page.need('!!' + CANVAS, '%s: no chart' % what, 6 * LIMIT)
    await page.ev(FRAMES)
    got = [(float(text), x) for text, x in await page.ev(AXIS)]
    page.check(len(got) >= 3, '%s: %d times are lettered' % (what, len(got)))
    page.check(got[-1:] and got[-1][0] == end, '%s: the axis ends at %s' % (what, got[-1:]))
    if log:
        page.check(all(abs(math.log10(t) - round(math.log10(t))) < 1e-9 for t, _ in got if t > 0) and all(t > 0 for t, _ in got), '%s: not the decades: %s' % (what, got))
    else:
        steps = {round(b[0] - a[0], 6) for a, b in zip(got, got[1:])}
        page.check(got[0][0] == 0 and len(steps) == 1, '%s: not from nought by even steps: %s' % (what, got))
    # The first and the last stand a little in from the ends, for their letters to have room.
    along = [(math.log10(t) if log else t / end, x) for t, x in got][(0 if log else 1):-1]
    rate = [(b[1] - a[1]) / (b[0] - a[0]) for a, b in zip(along, along[1:])]
    page.check(rate and max(rate) - min(rate) < 0.02 * max(rate), '%s: the letters do not stand where their times are: %s' % (what, got))
    return got


async def opened(browser, log=True):
    page = await browser.open('?model=biosphere.json&theme=light', prelude=LETTERS)
    await page.need(IDLE, 'the page is not ready')
    if not log:
        await page.apply("(m.view ??= {}).chart_time_scale = 'linear'")
    return page


async def what_drove_it(browser):
    """The rank correlations of a sample over the run."""
    for log in (True, False):
        page = await opened(browser, log)
        await page.command('Probabilistic…', "!!%s.querySelector('.prob-summary')" % FRONT)
        await page.type('60')
        await page.key('Enter')
        await page.need("%s.some((one) => /realisations in/.test(one))" % SAID, 'there is no sample', 3 * LIMIT)
        await page.command('What drove it…', '!!' + CANVAS)
        await axis(page, 'what drove it, %s' % ('log' if log else 'even'), log)
        page.check(await page.ev("/dashed line is the time the table is for/.test(%s.textContent)" % FRONT), 'the line in the chart is not explained')
        await page.quiet()
        await page.close()


async def dy_dp(browser):
    """The exact sensitivities along one run."""
    for log in (True, False):
        page = await opened(browser, log)
        boxes = "[...%s.querySelectorAll('input[type=checkbox]')]" % FRONT
        await page.command('Sensitivity, dy/dp…', boxes + '.length > 3')
        await page.ev("(() => { const b = %s; for (const k of [0, 3, 5]) b[k].click(); return true; })()" % boxes)
        await press(page, 'Run')
        await axis(page, 'dy/dp, %s' % ('log' if log else 'even'), log)
        page.check(await page.ev("/Elasticity at 1e6 year/.test(%s.textContent)" % FRONT), 'the table is not said to be of the end of the run')
        await page.quiet()
        await page.close()


async def a_global_analysis(browser):
    """The table read at a time: the end of the run until another is chosen, and where in the chart that is."""
    page = await opened(browser)
    await page.command('Global sensitivity…', "!!%s.querySelector('select')" % FRONT)
    await choose(page, 'morris')
    await press(page, 'Run')
    await axis(page, 'a global analysis', True)
    page.check(not await page.ev("/dashed line/.test(%s.textContent)" % FRONT), 'a line is spoken of that is not there')
    await choose(page, 'at', 'Reading')
    time = FRONT + "?.querySelector('select[aria-label=\"Time\"]')"
    await page.need("%s?.checkVisibility() && /dashed line is the time the table is for/.test(%s.textContent)" % (time, FRONT), 'the table is not read at a time', 3 * LIMIT)
    page.check(await page.ev("%s.selectedOptions[0].textContent" % time) == '1e6 year', 'at a time begins at %s' % await page.ev("%s.selectedOptions[0].textContent" % time))
    await choose(page, '200', 'Time')
    await page.need("%s?.value === '200'" % time, 'another time is not taken', 3 * LIMIT)
    # Another reading and back again: the time that was chosen.
    await choose(page, 'max', 'Reading')
    await page.need("%s && !%s.checkVisibility()" % (time, time), 'the reading is not another', 3 * LIMIT)
    await choose(page, 'at', 'Reading')
    page.check(await page.wait("%s?.checkVisibility() && %s.value === '200'" % (time, time), 3 * LIMIT), 'the time that was chosen is not kept')
    await page.quiet()


async def a_tornado(browser):
    """What it was asked with is the model's where it is another choice than the model's, and no change where it is not."""
    page = await opened(browser)
    undo = "document.querySelector('#undo').disabled"
    before = await page.model()
    await page.tab('build')
    page.check(await page.ev(undo), 'there is something to undo from the start')
    for low, high in (('5', '95'), ('10', '90')):
        await page.command('Tornado…', "!!%s.querySelector('.primary')" % FRONT)
        for name, value in (('Low percentile', low), ('High percentile', high)):
            box = "[...%s.querySelectorAll('input')].find((b) => b.labels?.[0]?.textContent === %s)" % (FRONT, json.dumps(name))
            await page.click(box)
            await page.ev(box + '.select()')
            await page.type(value)
        await press(page, 'Run')
        await page.need("/^Tornado for/.test(%s?.querySelector('.modal-title')?.textContent ?? '')" % FRONT, 'there is no tornado', 6 * LIMIT)
        page.check(await page.ev("/each input at its %sth and %sth percentile/.test(%s.textContent)" % (low, high, FRONT)), 'the tornado is not said to be at %s and %s' % (low, high))
        await page.key('Escape')
        await page.need("!document.querySelector('dialog[open]')", 'the window stays')
        after = await page.model()
        await page.tab('build')
        other = {k: v for k, v in after['simulation'].items() if before['simulation'].get(k) != v}
        if low == '5':
            page.check(not other and await page.ev(undo), 'a tornado at the model\'s own percentiles changes the model: %s' % other)
        else:
            page.check(sorted(other.values()) == [0.1, 0.9] and not await page.ev(undo), 'the percentiles it was asked with are not the model\'s: %s' % other)
        page.check({**after, 'simulation': 0} == {**before, 'simulation': 0}, 'a tornado changes more than how it is asked')
    await page.quiet()


main(what_drove_it, dy_dp, a_global_analysis, a_tornado)

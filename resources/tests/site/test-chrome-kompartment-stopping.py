"""Kompartment: what is broken off, and what comes back without an answer.

What the worker holds after a Stop, and what it says of a question it cannot answer, is in
kompartment/test/interrupted.js. This is what the page makes of it, with real presses that last as long as a person's:

  - a probabilistic run stopped leaves everything as it was before it: the one from before, its pictures, its table and
    its windows, and the lines of the run on show that had not been drawn;
  - a worker that does not hear the Stop is ended; what is drawn stays, what needs the realisations says in its own
    place that they are held no more, with the way on, and nothing is asked about them again;
  - a run that comes to its end while it is being stopped is not taken in;
  - a question that has no answer says so where the answer would have stood -- a picture, a table, the foot of a window --
    with a way to ask again, and a run that is going goes on;
  - of two realisations asked for at the same time each is shown as the one it is;
  - a search is stopped by its button and by closing its window, and keeps the best it had found; the run on show and the
    sample are none of its business; and so is a check of the run, however often it says how far it has come;
  - the Jacobian's matrix says why there is none, is drawn when the mistake has been put right, and when the run that was
    going as it was opened is over;
  - the server that has the engines stopped and started again: the page goes on with it without being loaded again, and a
    sample that went with it is said to be gone. This step starts kompartment/serve.py with the engine in Python, with a
    folder of its own to work in, and is left out where Python has no numpy and SciPy.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import contextlib
import importlib.util
import json
import os
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from kompartment_driver import IDLE, LAST_SAID, LIMIT, META, NOTICE, RAN, main

#: As long as a person holds a button down.
HELD = 0.12
#: The page's workers, stood in for by ones that can be told not to hear a Stop (`deaf`), to answer some kinds of question
#: as the worker answers one that failed (`fails`), and to hold some of its answers back (`holds`) until `__let` is called,
#: or until one of another kind comes (`until`), which they are then let go before: a Stop has a quarter of a second to be
#: heard in, too little for a word from here. `asked` is the kinds of message sent, and `alive` how many workers there are.
WIRE = """window.__wire = { deaf: false, fails: null, holds: null, until: null, held: [], asked: [], alive: 0 };
{ const Real = Worker, w = window.__wire;
  window.Worker = class extends Real {
    constructor(...a) {
      super(...a);
      w.alive += 1;
      this.addEventListener('message', (e) => {
        if (w.until?.test(e.data?.type)) window.__let();
        else if (w.holds?.test(e.data?.type)) { e.stopImmediatePropagation(); w.held.push([this, e.data]); }
      });
    }
    postMessage(m, ...more) {
      w.asked.push(m?.type);
      if (w.deaf && m?.type === 'cancel') return;
      if (w.fails?.test(m?.type)) {
        const data = { type: 'question-failed', question: m.type, id: m.id, key: m.key ?? null, name: 'Engine', message: 'The C++ engine could not be reached (gone).',
          blockName: null, hint: 'Is serve.py still running?', stack: '' };
        setTimeout(() => this.dispatchEvent(new MessageEvent('message', { data })), 20);
        return;
      }
      super.postMessage(m, ...more);
    }
    terminate() { if (!this.over) { this.over = true; w.alive -= 1; } super.terminate(); }
  };
  window.__let = (turned = false) => { const out = w.held.splice(0); w.holds = w.until = null; if (turned) out.reverse();
    for (const [to, data] of out) to.dispatchEvent(new MessageEvent('message', { data })); return out.length; }; }"""
WHY = 'The C++ engine could not be reached (gone). Is serve.py still running?'
GOING = "!!document.querySelector('#run-progress.is-on')"
SHUT = "!document.querySelector('dialog[open]')"
SAMPLING = "document.querySelector('dialog[open] .prob-summary')"
DROVE = "document.querySelector('dialog[open] .sens-when')"
PICTURE = "document.querySelector('.chart-shell > .hist-view:not(.is-waiting)[data-kind]')"
#: The words of a picture: which it is, and what is written beside it, which is of the numbers in it.
PICTURED = "((v) => v && v.dataset.kind + ' ' + v.textContent.replace(/\\\\s+/g, ' ').trim())(%s)" % PICTURE
#: What stands in the chart's place, or the table's, where there are no realisations to read.
NONE = "document.querySelector('%s .no-sample')"
IN_CHART, IN_TABLE = NONE % '.chart-shell >', NONE % '#table-body'
SAID = "[...%s.children].map((e) => e.textContent)"
ALIVE = 'window.__wire.alive'
#: The box in the tree that puts a block's lines on the chart.
TICK = "document.querySelector('#blocklist .trow[data-key=\"b:%s\"] .ttick')"
#: What drove it: how many inputs it lists.
DROVE_ROWS = "document.querySelectorAll('dialog[open] .sens-table .sens-num').length"
ACTIVE = "document.activeElement?.id"
#: The curves of Soil, a block that is not on the chart to begin with, as the table has them: its numbers at the second time.
SOIL = ("((at) => [...document.querySelectorAll('#table-body tbody tr:nth-child(2) > *')].filter((c, i) => at.includes(i)).map((c) => parseFloat(c.textContent)))"
        "([...document.querySelectorAll('#table-body thead tr:last-child > *')].flatMap((h, i) => (/^Soil \\[/.test(h.textContent) ? [i] : [])))")


def text(selector):
    return "(document.querySelector('%s')?.textContent ?? null)" % selector


def button(words, within='dialog[open]'):
    return "[...document.querySelectorAll('%s button')].find((b) => b.textContent.trim() === %s && !b.disabled)" % (within, json.dumps(words))


async def choose(page, selector, value):
    """A choice in a drop-down, as made with the keyboard."""
    done = await page.ev("(() => { const s = document.querySelector('%s'); if (!s || s.hidden) return false; s.value = %s; "
                         "s.dispatchEvent(new Event('change', { bubbles: true })); return s.value === %s; })()" % (selector, json.dumps(str(value)), json.dumps(str(value))))
    if not done:
        raise AssertionError('%s has no choice %s' % (selector, value))


async def sampling(page, realisations):
    """A probabilistic run of so many asked for, in its window."""
    await page.command('Probabilistic', SAMPLING)
    await page.key('a', META)
    await page.type(str(realisations))
    await page.key('Enter')


async def sampled(browser, realisations=60, picture='dist', **more):
    """A window with a run and a sample in it, and a picture of the sample."""
    page = await browser.open('?model=biosphere.json&theme=light', **{'prelude': WIRE, **more})
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the model did not run')
    await sampling(page, realisations)
    await page.need("%s && %s && /realisations in/.test(%s)" % (SHUT, IDLE, NOTICE), 'there is no sample')
    await page.tab('chart')
    await choose(page, '#chart-mode', picture)
    if picture != 'time':
        await page.need(PICTURE, 'there is no picture of the sample')
    return page


async def long_one(page):
    """A probabilistic run that takes long, seen to be solving."""
    await sampling(page, 8000)
    await page.need("%s && %s && /[1-9]\\d* of 8\\D?000/.test(%s)" % (SHUT, GOING, text('#run-progress')), 'the long run does not go')


async def stop(page):
    await page.click("document.querySelector('#cancel')", held=HELD)
    await page.need(IDLE, 'Stop does not stop it')


async def soil_too(page, what):
    """The lines of Soil picked beside the others, and there with their numbers."""
    await choose(page, '#chart-mode', 'time')
    await page.click(TICK % 'Soil')
    await soil_there(page, what)


async def soil_there(page, what):
    await page.tab('table')
    await choose(page, '#table-series', 'run')
    page.check(await page.wait('((v) => v.length === 4 && v.every((x) => x > 0))(%s)' % SOIL), '%s: %s, %s' % (what, await page.ev(SOIL), await page.ev(NOTICE)))


async def another_time(page, k, there, what):
    """The picture at another time of the sample's."""
    was = await page.ev(PICTURED)
    await choose(page, '#chart-at', k)
    await page.need(there if there != PICTURE else '%s && %s !== %s' % (PICTURE, PICTURED, json.dumps(was)), what)


# --- Stop ---------------------------------------------------------------------------------------------------------------

async def stopped(browser):
    page = await sampled(browser)
    before, alive = await page.ev(PICTURED), await page.ev(ALIVE)
    await long_one(page)
    # The picture is of the sample before until the chart is drawn again, which is then of the run on show.
    await page.click(TICK % 'Soil')
    await page.click(TICK % 'Soil')
    page.check(await page.ev('!%s' % PICTURE), 'the picture of the sample before is drawn again while another is made')
    # With the keyboard, which the button has then in every browser.
    await page.ev("document.querySelector('#cancel').focus()")
    await page.key('Enter')
    await page.need(IDLE, 'Stop does not stop it')
    page.check(await page.ev(LAST_SAID) == 'Stopped.', 'it says: %s' % await page.ev(LAST_SAID))
    page.check(await page.wait(PICTURE) and await page.ev(PICTURED) == before, 'the picture from before is not as it was: %s' % await page.ev(PICTURED))
    page.check(await page.ev(ACTIVE) == 'run', 'the keyboard, which was on Stop, is on %s' % await page.ev(ACTIVE))
    page.check(await page.ev(ALIVE) == alive, 'the worker that heard it was ended: %s of %s' % (await page.ev(ALIVE), alive))
    # The realisations go on answering, wherever they are asked.
    await another_time(page, 3, PICTURE, 'another time of the sample has no picture')
    await choose(page, '#chart-mode', 'scatter')
    page.check(await page.wait("%s && /scatter/.test(%s)" % (PICTURE, PICTURED)), 'there is no scatter: %s' % await page.ev(PICTURED))
    await page.command('drove', DROVE)
    page.check(await page.wait(DROVE_ROWS + ' > 3'), 'the window of what drove it is empty')
    await page.key('Escape')
    # And a line of the run that was not on the chart has its curve.
    await soil_too(page, 'a line of the run is not to be had')
    await page.quiet()


async def not_heard(browser):
    page = await sampled(browser)
    before = await page.ev(PICTURED)
    await long_one(page)
    await page.ev('window.__wire.deaf = true')
    await stop(page)
    page.check(await page.ev(LAST_SAID) == 'Stopped.', 'it says: %s' % await page.ev(LAST_SAID))
    # What had been drawn is drawn, and nobody is asked for more: not for a picture, a table or a window.
    page.check(await page.wait(PICTURE) and await page.ev(PICTURED) == before, 'the picture from before is not as it was: %s' % await page.ev(PICTURED))
    await page.ev('window.__wire.asked.length = 0')
    await another_time(page, 3, IN_CHART, 'nothing says that the realisations are gone')
    page.check(await page.ev(SAID % IN_CHART) == [
        'The realisations are no longer held.',
        'The worker that held the probabilistic run has ended. What it came to over time is still here. Run it again to read its realisations.',
        'Probabilistic…'], 'it says: %s' % await page.ev(SAID % IN_CHART))
    await choose(page, '#chart-mode', 'scatter')
    await page.need(IN_CHART, 'a scatter says nothing')
    await page.tab('table')
    await choose(page, '#table-mode', 'at')
    page.check(await page.wait(IN_TABLE), 'the table of them says nothing: %s' % await page.ev(text('#table-body')))
    await choose(page, '#table-mode', 'time')
    await choose(page, '#table-series', 'realisation')
    page.check(await page.wait(IN_TABLE), 'the table of one of them says nothing: %s' % await page.ev(text('#table-body')))
    await page.command('drove', "/drove/.test(%s) || %s.includes('no longer') || !!document.querySelector('dialog[open]')" % (NOTICE, NOTICE))
    await page.key('Escape')
    await page.wait(SHUT)
    page.check(not [m for m in await page.ev('window.__wire.asked') if m.startswith(('prob-', 'sens'))], 'a worker that is gone is asked: %s' % await page.ev('window.__wire.asked'))
    # What it came to over time is there.
    await choose(page, '#table-series', 'median')
    page.check(await page.ev("document.querySelectorAll('#table-body tbody tr').length > 50"), 'the medians are gone too')
    # A line of the run that was not drawn before is refused, with why.
    await page.tab('chart')
    await choose(page, '#chart-mode', 'time')
    await page.click(TICK % 'Soil')
    page.check(await page.wait("%s === 'Some series were not worked out before the run was stopped. Run again to see them.'" % NOTICE), 'a line that is not held: %s' % await page.ev(NOTICE))
    # Nor is it said of the run on show that nothing has run: it cannot be saved with the model any more, and that is why.
    await page.click("document.querySelector('#save')")
    kind = "[...document.querySelectorAll('dialog[open] .save-kind')].find((b) => b.querySelector('.save-kind-name').textContent === 'Model with results')"
    await page.need(kind, 'the Save window does not open')
    page.check(await page.ev(kind + '.disabled') and 'has ended' in await page.ev(kind + '.textContent'), 'the Save window says: %s' % await page.ev(kind + '.textContent'))
    await page.key('Escape')
    await page.need(SHUT, 'the Save window stays')
    # The way on is in the picture's place.
    await page.ev('window.__wire.deaf = false')
    await choose(page, '#chart-mode', 'dist')
    await page.click(button('Probabilistic…', '.chart-shell > .no-sample'))
    await page.need(SAMPLING, 'its button opens no window')
    await page.key('a', META)
    await page.type('40')
    await page.key('Enter')
    page.check(await page.wait("%s && %s" % (SHUT, PICTURE)), 'a new sample has no picture')
    await page.quiet()


async def ends_meanwhile(browser):
    page = await sampled(browser)
    before, status = await page.ev(PICTURED), await page.ev(text('#status'))

    async def stopped_as_it_ends():
        # The run is over in the worker, and says so between the press and the answer to it.
        await page.ev('window.__wire.holds = /^done$/, window.__wire.until = /^cancelled$/')
        await page.click("document.querySelector('#run')")
        await page.need("window.__wire.held.length === 1", 'the run is not over')
        page.check(await page.ev(GOING), 'the page is out of the run already')
        await page.click("document.querySelector('#cancel')", held=HELD)
        await page.need(IDLE, 'the page is in the run still')
        page.check(await page.ev('!window.__wire.held.length && !window.__wire.until'), 'the end of the run did not come')
        page.check(await page.ev(LAST_SAID) == 'Stopped.', 'it says: %s' % await page.ev(LAST_SAID))
    await stopped_as_it_ends()
    # The curves of a run take the place of the picture of the sample once they are there, and there are none.
    page.check(await page.ev("document.querySelector('#chart-mode').value") == 'dist' and await page.ev(PICTURED) == before, 'the picture gave way to a run that was stopped: %s' % await page.ev(PICTURED))
    page.check(await page.ev(text('#status')) == status, 'the line at the foot is of the run that was stopped: %s' % await page.ev(text('#status')))
    # What the worker holds now is the run that was stopped, so a line of the one on show is not to be had of it.
    await another_time(page, 3, PICTURE, 'the sample does not answer')
    await choose(page, '#chart-mode', 'time')
    await page.click(TICK % 'Soil')
    page.check(await page.wait("%s === 'Some series were not worked out before the run was stopped. Run again to see them.'" % NOTICE), 'a line that is not held: %s' % await page.ev(NOTICE))
    await page.click("document.querySelector('#run')")
    page.check(await page.wait(RAN), 'the next run is not taken in')
    await soil_there(page, 'the next run has no such line')
    # With another model in the page: there is no run of it.
    await page.apply('m.simulation.output_points = 37')
    await page.tab('table')
    await stopped_as_it_ends()
    page.check('No results for this model yet' in await page.ev(text('#table-body')), 'the run that was stopped was taken in: %s' % (await page.ev(text('#table-body')))[:80])
    await page.click("document.querySelector('#run')")
    page.check(await page.wait("%s && document.querySelectorAll('#table-body tbody tr').length === 37" % RAN), 'the next run of it is not taken in')
    await page.quiet()


# --- a question without an answer ----------------------------------------------------------------------------------------

async def pictures_fail(browser):
    page = await sampled(browser)
    for mode, kind in (('dist', 'prob-hist'), ('scatter', 'prob-points')):
        await choose(page, '#chart-mode', mode)
        await page.need(PICTURE, 'there is no picture')
        await page.ev('window.__wire.fails = /^%s$/' % kind)
        await another_time(page, 5, IN_CHART, 'nothing says that a picture could not be had')
        page.check(await page.ev(SAID % IN_CHART) == ['The realisations could not be read.', WHY, 'Try again'], '%s: %s' % (mode, await page.ev(SAID % IN_CHART)))
        page.check(not await page.ev("document.querySelectorAll('#error .problem').length") and WHY not in await page.ev(NOTICE), 'it is said in another place as well: %s' % await page.ev(NOTICE))
        # Once more, and it fails again; and once more, and it does not.
        await page.ev('window.__wire.asked.length = 0')
        await page.click(button('Try again', '.chart-shell > .no-sample'), held=HELD)
        await page.need("window.__wire.asked.length && %s" % IN_CHART, 'Try again asks nothing')
        page.check(await page.ev('window.__wire.asked') == [kind], 'it asks for %s' % await page.ev('window.__wire.asked'))
        await page.ev('window.__wire.fails = null')
        await page.click(button('Try again', '.chart-shell > .no-sample'), held=HELD)
        page.check(await page.wait("%s && !%s" % (PICTURE, IN_CHART)), '%s: asked again it has no picture' % mode)
        await choose(page, '#chart-at', 0)
    # The bands, which are drawn already, stay, and the notice says why there are no others.
    await choose(page, '#chart-mode', 'time')
    await page.quiet()


async def tables_fail(browser):
    page = await sampled(browser, picture='time')
    await page.tab('table')
    for how, kind, choice in (('at', 'prob-points', ('#table-mode', 'at')), ('one', 'prob-matrix', ('#table-series', 'realisation'))):
        if how == 'one':
            await choose(page, '#table-mode', 'time')
        await page.ev('window.__wire.fails = /^%s$/' % kind)
        await choose(page, *choice)
        await page.need(IN_TABLE, 'nothing says that the table could not be had')
        page.check(await page.ev(SAID % IN_TABLE) == ['The realisations could not be read.', WHY, 'Try again'], '%s: %s' % (how, await page.ev(SAID % IN_TABLE)))
        await page.ev('window.__wire.fails = null')
        await page.click(button('Try again', '#table-body .no-sample'), held=HELD)
        page.check(await page.wait("document.querySelectorAll('#table-body tbody tr').length > 20 && !%s" % IN_TABLE), '%s: asked again it has no table' % how)
    await page.quiet()


async def windows_fail(browser):
    page = await sampled(browser)
    foot = "document.querySelector('dialog[open] .pdf-foot .pdf-note')"
    await page.command('drove', DROVE)

    async def fails(kind, control, value, read):
        """A question of a window's that has no answer: why, in its foot, and the list back at what is drawn. And asked again."""
        at = "document.querySelector('dialog[open] %s')" % control
        await page.need("/%s/.test(%s.textContent)" % (read, foot), 'the window has no answer to begin with')
        was = await page.ev('%s.value' % at)
        await page.ev('window.__wire.fails = /^%s$/' % kind)
        await choose(page, 'dialog[open] ' + control, value)
        page.check(await page.wait("%s.textContent === %s && %s.classList.contains('is-bad')" % (foot, json.dumps(WHY), foot)), '%s: the foot says: %s' % (kind, await page.ev(foot + '.textContent')))
        page.check(await page.ev('%s.value' % at) == was, '%s: the list stands at what has no answer: %s' % (kind, await page.ev('%s.value' % at)))
        await page.ev('window.__wire.fails = null')
        await choose(page, 'dialog[open] ' + control, value)
        page.check(await page.wait("/%s/.test(%s.textContent) && !%s.classList.contains('is-bad') && %s.value === '%s'" % (read, foot, foot, at, value)), '%s, asked again: %s' % (kind, await page.ev(foot + '.textContent')))
        await page.key('Escape')
        await page.need(SHUT, 'the window does not shut')
    await fails('sensitivity', '.sens-when', 'own', 'no further runs')
    await page.command('Distribution', "document.querySelector('dialog[open] .sens-when')")
    await fails('prob-summary', '.sens-when', 'own', 'no further runs')
    # And runs made for a window of their own: a tornado's.
    await page.command('Tornado', "document.querySelector('dialog[open]')")
    await page.click(button('Run', 'dialog[open] .pdf-foot'))
    await page.need("document.querySelector('dialog[open] [aria-label=Reading]') && %s" % IDLE, 'the tornado has no answer')
    await fails('tornado-table', '[aria-label=Reading]', 'min', 'runs already made')
    await page.quiet()


async def while_a_run_goes(browser):
    page = await sampled(browser)
    await page.ev('window.__wire.holds = /^done$/, window.__wire.fails = /^prob-hist$/')
    await page.click("document.querySelector('#run')")
    await page.need("window.__wire.held.length === 1 && %s" % GOING, 'the run does not go')
    await another_time(page, 4, IN_CHART, 'nothing says that the picture could not be had')
    page.check(await page.ev(GOING) and not await page.ev("document.querySelector('#cancel').hidden"), 'a question that failed took the page out of its run')
    page.check(not await page.ev("document.querySelectorAll('#error .problem').length"), 'it is said to be a fault of the run')
    await page.ev('window.__let()')
    page.check(await page.wait(RAN), 'the run is not taken in')
    await page.quiet()


async def two_at_once(browser):
    page = await sampled(browser, picture='time')
    await page.tab('table')
    await choose(page, '#table-series', 'realisation')
    cells = "[...document.querySelectorAll('#table-body tbody tr')].slice(3, 6).map((r) => r.textContent)"
    drawn = "document.querySelectorAll('#table-body tbody tr').length > 20"

    async def one(n):
        await page.ev("(() => { const b = document.querySelector('#table-real'); b.focus(); b.value = '%d'; b.dispatchEvent(new Event('input', { bubbles: true })); return true; })()" % n)
    await page.need(drawn, 'there is no table')
    own = {}
    for n in (3, 5):
        await one(n)
        await page.need("%s && /number %d of them/.test(%s)" % (drawn, n, text('#table-what')), 'realisation %d has no table' % n)
        own[n] = await page.ev(cells)
    page.check(own[3] != own[5], 'two realisations have the same numbers')
    # Both asked for before either is answered, and the answers the other way round.
    await one(1)
    await page.need(drawn, 'there is no table')
    await page.ev('window.__wire.holds = /^prob-matrix$/')
    await one(3)
    await one(5)
    await page.need('window.__wire.held.length === 2', 'they are not both asked for')
    await page.ev('window.__let(true)')
    await page.need(drawn, 'neither is drawn')
    page.check(await page.ev(cells) == own[5], 'realisation 5 has the numbers of another: %s' % await page.ev(cells))
    page.check(await page.ev(text('#table-what')) == '60 realisations · number 5 of them over time', 'the line above it says: %s' % await page.ev(text('#table-what')))
    await page.quiet()


# --- a search ------------------------------------------------------------------------------------------------------------

async def searching(page):
    """The Optimise window looking for something it can go on looking for."""
    if await page.ev(SHUT):
        await page.command('Optimise', "document.querySelector('dialog[open] .modal-title')?.textContent === 'Optimise'")
    if not await page.ev("document.querySelectorAll('dialog[open] .opt-row').length"):
        for add in ('Add endpoints…', 'Add parameters…'):
            await page.click(button(add))
            await page.need("document.querySelectorAll('dialog[open]').length === 2", '%s opens no list' % add)
            top = "[...document.querySelectorAll('dialog[open]')].at(-1)"
            await page.click(top + ".querySelector('input[type=checkbox]')")
            await page.click("[...%s.querySelectorAll('button.primary:not(:disabled)')].find((b) => /^Add \\d/.test(b.textContent))" % top)
            await page.need("document.querySelectorAll('dialog[open]').length === 1", 'the list stays')
        await page.ev("(() => { const b = document.querySelector('dialog[open] .opt-num'); b.focus(); b.value = '0.3'; b.dispatchEvent(new Event('change', { bubbles: true })); return true; })()")
        await choose(page, 'dialog[open] select[aria-label="Method"]', 'de')
        await page.ev("(() => { const b = document.querySelector('dialog[open] [aria-label=\"At most this many evaluations\"]'); b.focus(); b.value = '100000'; b.dispatchEvent(new Event('change', { bubbles: true })); return true; })()")
    await page.click("%s ?? %s" % (button('Optimise', 'dialog[open] .pdf-foot'), button('Optimise again', 'dialog[open] .pdf-foot')))
    await page.need("/evaluations? · best/.test(%s)" % text('dialog[open] .pdf-summary'), 'it does not search')


async def search(browser):
    page = await sampled(browser)
    alive = await page.ev(ALIVE)
    await searching(page)
    page.check(await page.ev(ALIVE) == alive + 1, 'a search has no worker of its own: %s, and %s before' % (await page.ev(ALIVE), alive))
    page.check(not await page.ev(GOING), 'the page is in a run')
    await page.click(button('Stop', 'dialog[open] .pdf-foot'), held=HELD)
    await page.need(text('dialog[open] .opt-result b') + " === 'The best found before it was stopped'", 'the window says nothing of what it had found')
    page.check(await page.ev(ALIVE) == alive, 'its worker goes on')
    page.check(not await page.ev("!!document.querySelector('dialog[open] .pdf-summary')"), 'it says how far it has got, still')
    page.check(await page.ev("[...document.querySelectorAll('dialog[open] .opt-result th')].map((h) => h.textContent)") == ['Parameter', 'Was', 'Becomes', 'Factor'],
               'what it lists: %s' % await page.ev("[...document.querySelectorAll('dialog[open] .opt-result th')].map((h) => h.textContent)"))
    page.check(await page.ev("%s && %s && !%s" % (button('Run at these values'), button('Optimise again'), button('Stop'))) is not False, 'its buttons')
    page.check('What the endpoints come to at these values is seen by running the model at them.' in await page.ev(text('dialog[open] .opt-result')), 'nothing is said of the endpoints')
    # Again, and the window closed over it. What the search comes to is held back, so that it does not end by itself.
    await page.ev('window.__wire.holds = /^optimise$/')
    await searching(page)
    await page.key('Escape')
    await page.need(SHUT, 'the window does not close')
    page.check(await page.wait('%s === %d' % (ALIVE, alive), 5), 'a search nobody waits for goes on')
    await page.ev('window.__wire.holds = null')
    # The sample is as it was, and answers.
    await another_time(page, 6, PICTURE, 'the sample does not answer after a search')
    await page.quiet()


async def checked(browser):
    page = await browser.open('?model=biosphere.json&theme=light', prelude=WIRE)
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the model did not run')
    # The values blocks start at are worked out after the run, by a worker that stays.
    await page.need("window.__wire.asked.includes('start-values')", 'the start values are not asked for')
    alive, busy = await page.ev(ALIVE), text('dialog[open] .check-run-busy')
    # What it comes to is held back, and how far it has come is said over and over, as of a run that takes minutes.
    await page.ev('window.__wire.holds = /^check-run$/')
    await page.command('Check the run', busy + ' !== null')
    await page.need('window.__wire.held.length === 1', 'the careful run does not come to its end')
    page.check(await page.ev(ALIVE) == alive + 1, 'a check has no worker of its own: %s, and %s before' % (await page.ev(ALIVE), alive))
    await page.ev("""(() => { const [to, { id }] = window.__wire.held[0]; let k = 0;
      window.__told = setInterval(() => to.dispatchEvent(new MessageEvent('message', { data: { type: 'check-run-progress', id, stage: 'solving', fraction: (k += 1) / 1000 } })), 25); return true; })()""")
    await page.need("/more carefully… [1-9]\\d* %%/.test(%s)" % busy, 'it does not say how far it has come')
    await page.click(button('Stop', 'dialog[open] .pdf-foot'), held=HELD)
    page.check(await page.wait("%s === 'Stopped. The run on show is as it was.'" % text('dialog[open] .prob-warn'), 5), 'Stop does not stop the check: %s' % await page.ev(busy))
    page.check(await page.ev(ALIVE) == alive, 'its worker goes on')
    await page.ev('clearInterval(window.__told)')
    await page.key('Escape')
    await page.need(SHUT, 'the window does not close')
    # Again, and the window closed over it.
    await page.ev('window.__wire.held.length = 0')
    await page.command('Check the run', busy + ' !== null')
    await page.need('window.__wire.held.length === 1', 'the careful run does not come to its end')
    await page.key('Escape')
    await page.need(SHUT, 'the window does not close')
    page.check(await page.wait('%s === %d' % (ALIVE, alive), 5), 'a check nobody waits for goes on')
    await page.quiet()


# --- the matrix ----------------------------------------------------------------------------------------------------------

MATRIX = "!!document.querySelector('#jacview canvas')"
VIEW = text('#jacview')


async def matrix_opened(page):
    await page.tab('code')
    await page.click("document.querySelector('[data-codeview=jacobian]')")


async def matrix(browser):
    page = await browser.open('?model=biosphere.json&theme=light', prelude=WIRE)
    await page.apply("m.expressions[0].equation = 'nosuch * 2'")
    await matrix_opened(page)
    page.check(await page.wait("/The matrix could not be drawn\\..*nosuch/.test(%s)" % VIEW), 'the view of a model with a mistake: %s' % await page.ev(VIEW))
    page.check('Building' not in await page.ev(VIEW), 'it says that it is being built')
    await page.apply("m.expressions[0].equation = 'Well / wellVolume'")
    await page.tab('code')
    page.check(await page.wait(MATRIX), 'put right it is not drawn: %s' % await page.ev(VIEW))
    # A check of it that fails, and is asked for again.
    await page.ev('window.__wire.fails = /^jacobian-check$/')
    await page.click("[...document.querySelectorAll('#jacview button')].find((b) => /^Check/.test(b.textContent.trim()))")
    page.check(await page.wait("/The values could not be checked\\./.test(%s)" % VIEW), 'a check that failed: %s' % await page.ev(VIEW))
    page.check(await page.ev(MATRIX), 'the picture went with it')
    await page.ev('window.__wire.fails = null')
    await page.click(button('Check the values', '#jacview'), held=HELD)
    page.check(await page.wait("/every resolvable entry agrees/.test(%s) && !/could not be checked/.test(%s)" % (NOTICE, VIEW)), 'asked again: %s' % await page.ev(VIEW))
    await page.quiet()


async def matrix_and_a_run(browser):
    page = await browser.open('?model=biosphere.json&theme=light', prelude=WIRE)
    await page.ev('window.__wire.holds = /^done$/')
    await page.click("document.querySelector('#run')")
    await page.need("window.__wire.held.length === 1", 'the run is not over')
    await matrix_opened(page)
    page.check(await page.wait("/is drawn when the run that is going is over/.test(%s)" % VIEW), 'opened while a run goes: %s' % await page.ev(VIEW))
    page.check(not await page.ev(NOTICE), 'a notice nobody asked for: %s' % await page.ev(NOTICE))
    await page.ev('window.__let()')
    page.check(await page.wait(MATRIX), 'the run is over and it is not drawn: %s' % await page.ev(VIEW))
    await page.quiet()


# --- the server of the engines -------------------------------------------------------------------------------------------

@contextlib.contextmanager
def engines():
    """kompartment/serve.py with the engine in Python, in a folder of its own: what starts it, again if it was stopped, and what stops it."""
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        port = s.getsockname()[1]
    at = 'http://localhost:%d/index.html' % port
    folder = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'kompartment'))
    running = []

    def start():
        running.append(subprocess.Popen([sys.executable, 'serve.py', str(port), '--engine', 'python', '--no-julia', '--no-cpp'], cwd=folder,
                                        env=dict(os.environ, KOMPARTMENT_HOME=home), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True))
        end = time.monotonic() + LIMIT
        while time.monotonic() < end:
            try:
                return urllib.request.urlopen(at, timeout=2).read(1)
            except OSError:
                time.sleep(0.1)
        raise AssertionError('kompartment/serve.py does not answer on port %d' % port)

    def stop_it():
        while running:
            server = running.pop()
            with contextlib.suppress(ProcessLookupError):
                os.killpg(server.pid, signal.SIGINT)
            try:
                server.wait(15)
            except subprocess.TimeoutExpired:
                os.killpg(server.pid, signal.SIGKILL)
                server.wait()

    with tempfile.TemporaryDirectory() as home:
        try:
            start()
            yield at, start, stop_it
        finally:
            stop_it()


async def engine(browser):
    if not (importlib.util.find_spec('numpy') and importlib.util.find_spec('scipy')):
        print('  engine: left out, since this Python has no numpy and SciPy')
        return
    with engines() as (at, start, stop_it):
        page = await browser.open('?model=biosphere.json&theme=light', at=at, prelude=WIRE)
        await page.need("[...document.querySelectorAll('#engine option')].some((o) => o.value === 'python' && !o.disabled)", 'the page offers no engine')
        await choose(page, '#engine', 'python')
        await page.click("document.querySelector('#run')")
        # The first run after the engine's source was written compiles the solver: a minute and more on a computer with other work.
        await page.need(RAN, 'the model did not run', seconds=5 * LIMIT)
        page.check('Python' in await page.ev(text('#status')), 'it did not run on the engine: %s' % await page.ev(text('#status')))
        await sampling(page, 40)
        await page.need("%s && %s && /realisations in/.test(%s)" % (SHUT, IDLE, NOTICE), 'there is no sample')
        await page.tab('chart')
        await choose(page, '#chart-mode', 'dist')
        await page.need(PICTURE, 'there is no picture of the sample')
        # Gone, and asked.
        stop_it()
        await another_time(page, 3, IN_CHART, 'nothing says that the engine does not answer')
        said = await page.ev(SAID % IN_CHART)
        page.check(said[0] == 'The realisations could not be read.' and said[1].startswith('The Python engine could not be reached (') and said[1].endswith('Is serve.py still running?')
                   and said[2] == 'Try again', 'with the server gone: %s' % said)
        # There again, with another token, and without what the other held.
        start()
        await page.click(button('Try again', '.chart-shell > .no-sample'), held=HELD)
        await page.need("%s && %s.firstChild.textContent === 'The realisations are no longer held.'" % (IN_CHART, IN_CHART), 'the new server is not asked, or not heard')
        page.check((await page.ev(SAID % IN_CHART))[1].startswith('Python no longer holds the probabilistic run. '), 'of the sample: %s' % await page.ev(SAID % IN_CHART))
        page.check(not await page.ev("document.querySelectorAll('#error .problem').length"), 'the page takes it for a fault')
        # Without being loaded again the page goes on with it: a run, and a sample.
        await page.click("document.querySelector('#run')")
        # As long as the first: this server compiles the model anew.
        page.check(await page.wait("%s && /Python/.test(%s)" % (RAN, text('#status')), 5 * LIMIT),
                   'a run on the new server: %s' % await page.ev(text('#status')))
        await sampling(page, 40)
        await page.need("%s && %s" % (SHUT, IDLE), 'a sample on the new server does not end')
        await choose(page, '#chart-mode', 'dist')
        page.check(await page.wait(PICTURE), 'a sample made on the new server has no picture')
        await page.quiet()


main(stopped, not_heard, ends_meanwhile, pictures_fail, tables_fail, windows_fail, while_a_run_goes, two_at_once, search, checked, matrix, matrix_and_a_run, engine)

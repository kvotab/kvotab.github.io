"""Kompartment: what the Table gives away is what it shows.

Copy and *Export table to CSV…* take the table on the screen, whichever that is, every row and column of it and with
every digit. Each is asked for with real presses and read back beside the table (drawTable and wholeTable in
kompartment/src/ui/app.js), on the bundled biosphere example:

  - after a probabilistic run: the realisations at one time with the mean and the percentiles above them, the median of
    the realisations, their mean, one of them, this model's own run, and every realisation of one series;
  - laid out as peaks, as a pivot, and at times typed in;
  - the realisations at one time have a column for every series picked, more than a dozen of them too, and only Copy
    beside them: the layouts and their times are for rows over time, and come back with those;
  - the right-click says which table the CSV is of, and the notice says it of the file;
  - while the realisations are on their way there is no table to copy, and that is said;
  - the scatter on the Chart and the realisations at one time are asked for once each, and neither has the other's answer;
  - of a series whose realisations were not kept it is said that they were not, and not another series shown;
  - the numbers of the distribution on the Chart are not said to be the model's own run's;
  - and the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. pylab/tests/webkit.py and firefox.py stand in for Chrome's port, and the
test runs in Safari's engine and in Firefox as it is. Exit status is 0 when every check passes.
"""
import json
from kompartment_driver import CTRL, IDLE, META, NOTICE, RAN, main

# The clipboard and the dialog for a file, answered by the page: neither the machine's clipboard nor its disk is written to.
GIVEN = """window.__copied = null; window.__saved = null;
Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.__copied = text; } } });
window.showSaveFilePicker = async (o) => ({ name: o.suggestedName, createWritable: async () => ({
  write: async (body) => { window.__saved = { name: o.suggestedName, text: String(body) }; }, close: async () => {} }) });"""
CELLS = "[...document.querySelectorAll('#table-body table tr')].map((r) => [...r.cells].map((c) => c.textContent))"
BESIDE = "[...document.querySelectorAll('#table-settings > *')].filter((n) => n.checkVisibility()).map((n) => n.querySelector('select, input')?.getAttribute('aria-label') ?? n.textContent.trim())"
COPY = "[...document.querySelectorAll('#table-settings button')].find((b) => b.textContent === 'Copy')"
LAYOUT = "document.querySelector('#table-settings select[aria-label=\"How the table is laid out\"]')"
TICK = "document.querySelector('#blocklist .trow[data-key=\"b:%s\"] .ttick')"
AS_CSV = "[...document.querySelectorAll('.menu button, .ctx-menu button, [role=menuitem]')].find((b) => b.textContent.startsWith('Export table to CSV'))"


async def choose(page, find, value):
    """A choice in a drop-down, as made with the keyboard."""
    done = await page.ev("(() => { const s = %s; if (!s || !s.checkVisibility()) return false; s.value = %s; "
                         "s.dispatchEvent(new Event('change', { bubbles: true })); return s.value === %s; })()" % (find, json.dumps(value), json.dumps(value)))
    if not done:
        raise AssertionError('there is no choice %s in %s' % (value, find))


def number(text):
    """What a cell shows as a number, or None for a word."""
    try:
        return float(text)
    except ValueError:
        return None


def same(shown, given):
    """Whether a cell shows what was given: the same word, or the number to the digits it shows."""
    a, b = number(shown), number(given)
    if a is None or b is None:
        return shown.replace(' still rising', '') == given or (shown in ('—', '-') and given == '')
    return abs(a - b) <= 2e-3 * max(abs(a), abs(b))


def rows_of(text, sign):
    """The rows of tab-separated text, or of CSV with its quotes."""
    if sign == '\t':
        return [line.split('\t') for line in text.split('\n')]
    out = []
    for line in text.split('\n'):
        cells, inside = [''], False
        for c in line:
            if c == '"':
                inside = not inside
            elif c == ',' and not inside:
                cells.append('')
            else:
                cells[-1] += c
        out.append(cells)
    return out


async def given(page, what, rows, says=None):
    """The table as Copy and as the CSV export give it, beside the table: `rows` with its head."""
    shown = await page.ev(CELLS)
    page.check(len(shown) == rows, '%s: the table has %d rows, not %d' % (what, len(shown), rows))
    await page.ev('window.__copied = window.__saved = null')
    await page.click(COPY)
    copied = await page.wait('window.__copied !== null')
    page.check(copied, '%s: nothing was copied; %r' % (what, await page.ev(NOTICE)))
    if not copied:
        return
    text = await page.ev('window.__copied')
    copy = rows_of(text, '\t')
    page.check(len(copy) >= len(shown), '%s: %d rows are copied of the %d shown' % (what, len(copy), len(shown)))
    # A head has its mark of the order beside its words, and a unit of its own under them.
    wrong = [(a, b) for a, b in zip(shown[1:], copy[1:]) if len(a) > len(b) or not all(same(x, y) for x, y in zip(a, b))]
    page.check(not wrong, '%s: the table shows %r and the copy has %r' % (what, *(r[:4] for r in wrong[0])) if wrong else '')
    page.check(copy[0][0].startswith(shown[0][0].split('\n')[0].rstrip(' ▲▼↑↓')), '%s: the copy is headed %r, the table %r' % (what, copy[0][:3], shown[0][:3]))
    await page.click("document.querySelector('#table-body table th')", button='right')
    await page.need(AS_CSV, '%s: the right-click offers no CSV' % what)
    label = await page.ev('%s.textContent' % AS_CSV)
    if says:
        page.check(label == 'Export table to CSV…' + says, '%s: the menu says %r' % (what, label))
    await page.click(AS_CSV)
    saved = await page.wait('window.__saved !== null')
    page.check(saved, '%s: nothing was exported; %r' % (what, await page.ev(NOTICE)))
    if not saved or not says:
        return
    page.check(rows_of(await page.ev('window.__saved.text'), ',') == copy, '%s: the CSV is not what was copied' % what)
    notice = await page.ev(NOTICE)
    page.check(notice.startswith('Exported %s, %d row' % (says, len(copy) - 1)), '%s: it is said to be %r' % (what, notice))


async def sampled(browser, realisations, change=None):
    """The example run, a sample of it held, and the Table in front."""
    page = await browser.open('?model=biosphere.json&theme=light', prelude=GIVEN)
    if change:
        await page.apply(change)
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the model did not run')
    await page.command('Probabilistic', "document.querySelector('dialog[open] .prob-summary')")
    await page.key('a', META if await page.ev("/mac/i.test(navigator.userAgentData?.platform || navigator.platform)") else CTRL)
    await page.type(str(realisations))
    await page.key('Enter')
    await page.need("!document.querySelector('dialog[open]') && %s && /realisations in/.test(%s)" % (IDLE, NOTICE), 'there is no sample')
    await page.tab('table')
    return page


MODE, RUN, REAL = "document.querySelector('#table-mode')", "document.querySelector('#table-series')", "document.querySelector('#table-real')"
AT_ONE_TIME = "document.querySelector('#table-body table th')?.textContent === 'Realisation'"
OVER_TIME = "/^Time/.test(document.querySelector('#table-body table th')?.textContent)"


async def after_a_sample(browser):
    page = await sampled(browser, 25)
    page.check(await page.ev(BESIDE) == ['How the table is laid out', 'At these times', 'Copy'], 'beside rows over time: %r' % await page.ev(BESIDE))
    await given(page, 'the median', 401, 'the median of the realisations')
    await choose(page, MODE, 'at')
    await page.need(AT_ONE_TIME, 'the realisations did not come')
    page.check(await page.ev(BESIDE) == ['Copy'], 'beside the realisations at one time: %r' % await page.ev(BESIDE))
    await given(page, 'the realisations', 30, 'the realisations at 1e6 year')
    page.check([r[0] for r in await page.ev(CELLS)][:7] == ['Realisation', 'mean', 'median', '5%', '95%', '1', '2'], 'the rows are %r' % [r[0] for r in await page.ev(CELLS)][:7])
    await choose(page, MODE, 'time')
    await page.need(OVER_TIME, 'the rows over time did not come back')
    page.check(await page.ev(BESIDE) == ['How the table is laid out', 'At these times', 'Copy'], 'over time again: %r' % await page.ev(BESIDE))
    for run, says in (('mean', 'the mean of the realisations'), ('realisation', 'realisation 1'), ('run', None)):
        await choose(page, RUN, run)
        await page.need(OVER_TIME, '%s did not come' % run)
        await given(page, run, 401, says)
    await page.quiet()


async def every_realisation(browser):
    page = await sampled(browser, 20)
    # The whole block off, and one nuclide of it on.
    await page.click(TICK % 'Well')
    await page.click("document.querySelector('#blocklist .trow[data-key=\"b:Well\"] .twisty')")
    one = "[...document.querySelectorAll('#blocklist .trow')].find((r) => r.previousElementSibling && r.querySelector('.tname')?.textContent === 'I-129')"
    await page.click('%s.querySelector(".ttick")' % one)
    await page.need("document.querySelectorAll('#table-body table tr:first-child th').length === 2", 'there is not one series picked')
    await choose(page, RUN, 'raw')
    await page.need("document.querySelectorAll('#table-body table tr:first-child th').length === 21", 'the realisations did not come')
    page.check(await page.ev(BESIDE) == ['Copy'], 'beside every realisation: %r' % await page.ev(BESIDE))
    await given(page, 'every realisation', 401, 'every realisation')
    await page.quiet()


async def laid_out(browser):
    page = await browser.open('?model=biosphere.json&theme=light', prelude=GIVEN)
    await page.click("document.querySelector('#run')")
    await page.need(RAN, 'the model did not run')
    await page.tab('table')
    await given(page, 'this run', 401)
    await choose(page, LAYOUT, 'peaks')
    await page.need("document.querySelector('#table-body .table-peaks')", 'the peaks did not come')
    await given(page, 'the peaks', 5, 'the peaks')
    await choose(page, LAYOUT, 'pivot')
    await page.need("/^Radionuclides/.test(document.querySelector('#table-body table th')?.textContent)", 'the pivot did not come')
    await given(page, 'the pivot', 5, 'the pivot')
    await choose(page, LAYOUT, 'time')
    await page.need(OVER_TIME, 'the rows over time did not come back')
    await page.click("document.querySelector('#table-settings .table-times')")
    await page.type('1e3; 1e4; 1e5')
    await page.key('Enter')
    await page.need("document.querySelectorAll('#table-body tbody tr').length === 3", 'the times asked for did not come')
    await given(page, 'at three times', 4, 'the values at the times asked for')
    await page.quiet()


async def more_than_a_dozen(browser):
    page = await sampled(browser, 15)
    for name in ('Soil', 'Geosphere', 'Repository'):
        await page.click(TICK % name)
    picked = "document.querySelectorAll('#table-body table tr:first-child th').length - 1"
    await page.need('%s > 12' % picked, 'not more than a dozen series are picked')
    series = await page.ev(picked)
    await choose(page, MODE, 'at')
    await page.need(AT_ONE_TIME, 'the realisations did not come')
    page.check(await page.ev(picked) == series, 'of %d series %d have a column' % (series, await page.ev(picked)))
    await given(page, '%d series' % series, 20, 'the realisations at 1e6 year')
    await page.quiet()


async def none_yet(browser):
    """While the realisations are on their way there is no table, and so nothing of it: not the one from before."""
    page = await sampled(browser, 15)
    # The worker's answer is kept from the page.
    await page.ev("""(() => { const say = Worker.prototype.postMessage; Worker.prototype.postMessage = function (m, ...more) {
      if (m?.type === 'prob-points') return; say.call(this, m, ...more); }; })()""")
    await choose(page, MODE, 'at')
    await page.need("/Working out the realisations/.test(document.querySelector('#table-body').textContent)", 'nothing is waited for')
    await page.ev('window.__copied = null')
    await page.click(COPY)
    await page.need(NOTICE + " === 'Not copied: there is no table yet.'", 'nothing is said of it')
    page.check(await page.ev('window.__copied') is None, 'copied while there was no table: %r' % (await page.ev('window.__copied') or '')[:60])
    await page.quiet()


ONE_NUCLIDE = "[...document.querySelectorAll('#blocklist .trow')].find((r) => r.previousElementSibling && r.querySelector('.tname')?.textContent === 'I-129').querySelector('.ttick')"
HEADS = "[...document.querySelectorAll('#table-body table tr:first-child th')].map((h) => h.textContent)"
FRAMES = "new Promise((done) => { let n = 20; const next = () => (n-- ? requestAnimationFrame(next) : done(true)); next(); })"


async def beside_a_scatter(browser):
    """Both ask the sample for the values of some series at one time. The scatter has the last series across the bottom."""
    page = await sampled(browser, 15)
    await page.ev("""(() => { window.__points = 0; const say = Worker.prototype.postMessage; Worker.prototype.postMessage = function (m, ...more) {
      if (m?.type === 'prob-points') window.__points += 1; say.call(this, m, ...more); }; })()""")
    scatter = "document.querySelector('.chart-shell > .hist-view:not(.is-waiting)[data-kind=scatter]')"
    await page.tab('chart')
    await choose(page, "document.querySelector('#chart-mode')", 'scatter')
    await page.need(scatter, 'there is no scatter')
    last = await page.ev("[...document.querySelector('#chart-x').options].at(-1).value")
    await choose(page, "document.querySelector('#chart-x')", last)
    await page.need(scatter, 'there is no scatter over another series')
    await page.tab('table')
    await choose(page, MODE, 'at')
    page.check(await page.wait(AT_ONE_TIME), 'the realisations do not come beside a scatter: %r' % await page.ev("document.querySelector('#table-body').textContent.slice(0, 80)"))
    await page.ev(FRAMES)
    page.check(await page.ev('window.__points') == 3, 'the sample is asked %d times for two scatters and a table' % await page.ev('window.__points'))
    heads = await page.ev(HEADS)
    page.check(len(heads) == 5, 'the table has the columns %r' % heads)
    await page.tab('chart')
    await page.need(scatter, 'the scatter has gone')
    await page.ev(FRAMES)
    page.check(await page.ev('window.__points') == 3, 'going back to the scatter asks again, %d times in all' % await page.ev('window.__points'))
    # One series is nothing to a scatter, and a column to the table.
    await page.tab('table')
    await page.click(TICK % 'Well')
    await page.click("document.querySelector('#blocklist .trow[data-key=\"b:Well\"] .twisty')")
    await page.click(ONE_NUCLIDE)
    page.check(await page.wait("%s.length === 2 && %s[1].includes('I-129')" % (HEADS, HEADS)), 'of one series the table has %r, and says %r' % (
        await page.ev(HEADS), await page.ev("document.querySelector('#table-body').textContent.slice(0, 80)")))
    await given(page, 'one series beside a scatter', 20, 'the realisations at 1e6 year')
    await page.quiet()


async def not_kept(browser):
    """The realisations are kept of the endpoints alone, and something else is picked."""
    page = await sampled(browser, 15, "m.simulation.endpoints = ['Dose']")
    await choose(page, MODE, 'at')
    dose = "%s.some((h) => /Dose/.test(h))" % HEADS
    await page.need(dose, 'the endpoint has no column')
    await page.click(TICK % 'Well')
    page.check(await page.wait("/No realisations were kept of Well/.test(document.querySelector('#table-body').textContent)") and await page.ev(dose), 'the series beside it are left out without a word')
    await page.click(TICK % 'Dose')
    page.check(await page.wait("document.querySelector('#table-body').textContent.trim() === 'None of the selected series was kept by the probabilistic run.'"),
               'of series that were not kept the table has %r' % await page.ev("document.querySelector('#table-body').textContent.slice(0, 80)"))
    await page.quiet()


async def the_distribution(browser):
    page = await sampled(browser, 15)
    await page.tab('chart')
    await choose(page, "document.querySelector('#chart-mode')", 'dist')
    await page.need("document.querySelector('.chart-shell > .hist-view:not(.is-waiting)[data-kind]')", 'there is no picture of the sample')
    await page.click("document.querySelector('.chart-shell > .hist-view')", button='right')
    item = "[...document.querySelectorAll('.menu button, .ctx-menu button, [role=menuitem]')].find((b) => b.textContent.startsWith('Export the numbers to CSV'))"
    await page.need(item, 'the right-click offers no numbers')
    await page.click(item)
    await page.need('window.__saved !== null', 'nothing was exported')
    notice = await page.ev(NOTICE)
    page.check(notice.startswith('Exported ') and 'deterministic' not in notice, 'the numbers of the sample are said to be %r' % notice)
    await page.quiet()


main(after_a_sample, every_realisation, laid_out, more_than_a_dozen, none_yet, beside_a_scatter, not_kept, the_distribution)

"""Kompartment: a run that fails, is stopped, or is asked for while another goes, and what stands on the screen after it.

What is on the screen was worked out by a worker that may have been ended since, or is busy with something else; and an
edit or a press may come at any moment. The end of a run or an analysis is held back by a gate in the page
(kompartment_files.py) while something else is done, with real presses, on the bundled examples:

  - after a run that fails, or one that is stopped, the results of the one before stay, are said to be of an earlier model
    where they are, and say why a series that was not worked out does not come; so does a scene of a running app; and the
    Save window says why the model cannot be saved with them;
  - an edit made during a sweep or a tornado is told of when that is over; a scenario ticked meanwhile is run;
  - *Run at this value* pressed while a run goes waits for it, and says so; a row of the tornado is not run over a sample
    that is under way;
  - an analysis started as an automatic run was going leaves nothing behind that a later edit is worked out from;
  - of a sample in which some realisations gave no number, the Table's mean and percentiles are those of the numbers it
    lists; a category reaches the distribution and the scatter that are drawn already;
  - Undo of an axis' prefix is seen on the axis and in its list;
  - and a run at an app's controls is not saved as the model's own.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import json
import math
from kompartment_driver import IDLE, META, RAN, SAID, main
from kompartment_files import at, let, shut, words
from kompartment_runs import DRAWN, KIND, SOLVED, STALE, TEXT, asked_for, button, chosen, closed, ran, run, sampled, setting

GOING = "document.querySelector('#run-progress').classList.contains('is-on')"
TICK = "document.querySelector('#blocklist .trow[data-key=\"b:%s\"] .ttick')"
LEGEND = "[...document.querySelectorAll('#legend .legend-item')].map((n) => n.textContent.replace(/\\s+/g, ' ').trim())"
#: The last row of the table: the end time and what every series has come to.
END = "[...([...document.querySelectorAll('#table-body tbody tr')].at(-1)?.children ?? [])].map((c) => c.textContent)"


async def hushed(page):
    """The notices so far taken away, so that the next is the next."""
    await page.ev("document.querySelector('#flash').replaceChildren(); true")


async def told(page, begins, seconds=10):
    return await page.wait("%s.some((t) => t.startsWith(%s))" % (SAID, words(begins)), seconds)


CELL = "[...document.querySelectorAll('.inp-row')].find((r) => r.querySelector('.inp-name').textContent === %s).querySelector('[data-cell=value]')"


async def value(page, name, number):
    """A parameter given another value, in its row of the Inputs table."""
    await page.tab('inputs')
    await page.click(CELL % words(name))
    await page.key('a', META)
    await page.type(str(number))
    await page.key('Enter')


async def results(page, name='Model with results'):
    """The Save window's row for the model with its results, or for them alone: whether it can be had, and what it says."""
    await page.click("document.querySelector('#save')")
    await page.need("document.querySelector('dialog[open] .save-kind')", 'the Save window does not open')
    kind = KIND % words(name)
    got = [not await page.ev(kind + '.disabled'), await page.ev(TEXT + '(%s)' % kind)]
    await closed(page)
    return got


# --- a run that fails, and one that is stopped ---------------------------------------------------------------------------------------

async def a_run_that_fails(browser):
    page = await ran(browser, 'biosphere.json')
    await page.tab('chart')
    was = await page.ev(LEGEND)
    await value(page, 'geoTransit', -50)
    await page.click("document.querySelector('#run')")
    await page.need("%s && document.querySelector('#error').textContent.length > 5" % IDLE, 'the run does not fail')
    await page.tab('chart')
    page.check(await page.ev(LEGEND) == was and 'out of date' in await page.ev(STALE), 'after a run that failed the chart has %s, and says %r' % (await page.ev(LEGEND), await page.ev(STALE)))
    await hushed(page)
    await page.click(TICK % 'Soil')
    page.check(await told(page, 'Some series were not worked out before this run made way for the next one, which failed'), 'of a series that cannot come it is said %s' % await page.ev(SAID))
    can, says = await results(page)
    page.check(not can and 'made way for a later one, which failed' in says, 'the Save window says %r' % says)
    # Put right and run again, it is there.
    await value(page, 'geoTransit', '2e-4')
    await run(page)
    await page.tab('chart')
    page.check(await page.ev(STALE) == '', 'run again, the chart says %r' % await page.ev(STALE))
    await page.tab('table')
    soil = "(() => { const k = [...document.querySelectorAll('#table-body thead th')].findIndex((h) => /^Soil/.test(h.textContent)); return k < 0 ? null : %s[k]; })()" % END
    page.check(await page.wait("/\\d/.test(%s ?? '')" % soil, 10), 'run again, the soil has come to %s' % await page.ev(soil))
    await page.quiet()


async def stopped(page, by):
    """A run stopped whose worker does not hear it, as one that is in the middle of a solve does not: it is ended."""
    await shut(page, 'said:done', 'said:cancelled')
    await by()
    await at(page, 'said:done', 'the model does not run')
    await page.click("[...document.querySelectorAll('#cancel, .app-run-stop')].find((b) => b.getClientRects().length)", held=0.12)
    await page.need(IDLE, 'it is not stopped')
    await page.ev("window.__open('said:done'); window.__open('said:cancelled'); true")


async def saved_after_a_stop(browser):
    page = await ran(browser, 'exponential-decay.json')
    can, says = await results(page)
    page.check(can, 'the model\'s own run cannot be saved with it: %r' % says)
    await stopped(page, lambda: page.click("document.querySelector('#run')"))
    await page.tab('chart')
    page.check(await page.ev(LEGEND) != [], 'the chart is empty after a Stop')
    for name in ('Model with results', 'Results'):
        can, says = await results(page, name)
        page.check(not can and 'The worker that held the run has ended' in says and 'Nothing has run' not in says, 'after a Stop the Save window says of %s %r' % (name, says))
    await run(page)
    can, says = await results(page)
    page.check(can, 'run again it cannot be saved: %r' % says)
    await page.quiet()


async def a_scene_after_a_stop(browser):
    page = await ran(browser, 'biosphere.json')
    await page.command('Run app', "document.querySelector('.app-run-bar')")
    await page.need(IDLE, 'the app does not settle')
    slider = "[...document.querySelectorAll('.app-run-body input[type=range]')].filter((b) => b.offsetParent)[1]"

    async def moved():
        await page.ev(slider + '.focus(); true')
        await page.key('End')
    await stopped(page, moved)
    await page.click("[...document.querySelectorAll('.app-run-page')].find((b) => b.textContent === 'Section')")
    says = TEXT + "(document.querySelector('.app-run-body'))"
    page.check(await page.wait("/no longer held|has ended/.test(%s)" % says, 10) and 'Working out' not in await page.ev(says), 'the scene says %r' % (await page.ev(says))[:600])
    await page.quiet()


# --- something done meanwhile --------------------------------------------------------------------------------------------------------

ASKED = "document.querySelector('dialog[open] button.primary')"
ANALYSES = (('Parameter sweep', 'said:sweep', "document.querySelector('dialog[open] .sweep-table')"), ('Tornado', 'said:tornado', "document.querySelector('dialog[open] .tor-row')"))


async def analysed(page, name, there):
    await page.command(name + '…', ASKED)
    await page.click(button('Run'))
    await page.need(there, '%s has no answer' % name)


async def edited_during_an_analysis(browser):
    page = await ran(browser, 'biosphere.json')
    await page.tab('chart')
    for n, (name, gate, there) in enumerate(ANALYSES):
        await shut(page, gate)
        await page.command(name + '…', ASKED)
        await page.click(button('Run'))
        await at(page, gate, '%s is not run' % name)
        await closed(page)
        await setting(page, 'end_time', 20000 + 10000 * n)
        await let(page, gate)
        await page.need(there, '%s has no answer' % name)
        page.check(await page.wait("/out of date.*End: 1e6 → %d/.test(%s)" % (20000 + 10000 * n, STALE), 5), 'edited during %s, the chart says %r' % (name, await page.ev(STALE)))
        await closed(page)
        await run(page)
        page.check(await page.ev(STALE) == '', 'run again, the chart says %r' % await page.ev(STALE))
        await setting(page, 'end_time', '1e6')
        await run(page)
    await page.quiet()


async def a_scenario_ticked_meanwhile(browser):
    page = await ran(browser, 'scenarios.json')
    await page.tab('chart')
    await page.ev("(() => { for (const d of document.querySelectorAll('#sidebar details')) d.open = true; return true; })()")
    beside = "[...document.querySelectorAll('#legend .legend-scenario')].map((n) => n.textContent.trim())"
    _, gate, there = ANALYSES[0]
    await shut(page, gate)
    await page.command('Parameter sweep…', ASKED)
    await page.click(button('Run'))
    await at(page, gate, 'the sweep is not run')
    await closed(page)
    await page.click("document.querySelector('#sidebar [data-scenario-run=\"Drier\"]')")
    await let(page, gate)
    await page.need(there, 'the sweep has no answer')
    await closed(page)
    page.check(await page.wait("%s && %s.some((t) => /Drier/.test(t))" % (IDLE, beside), 30), 'ticked during a sweep, *Drier* is not run: the legend has %s' % await page.ev(beside))
    await page.quiet()


async def at_a_value_meanwhile(browser):
    page = await ran(browser, 'exponential-decay.json')
    await page.tab('chart')
    name, _, there = ANALYSES[0]
    await analysed(page, name, there)
    rows = "[...document.querySelectorAll('dialog[open] .sweep-table input[type=radio]')]"
    values = [t.split(' = ')[1] for t in await page.ev(rows + ".map((r) => r.getAttribute('aria-label'))")]
    await shut(page, 'said:done')
    await page.click(rows + '[0]')
    await page.click(button('Run at this value'))
    await at(page, 'said:done', 'the model is not run at the first value')
    await page.command('Parameter sweep result…', there)
    await hushed(page)
    await page.click(rows + '.at(-1)')
    await page.click(button('Run at this value'))
    page.check(await told(page, 'Run at k = %s when the run that is going is over' % values[-1]), 'the second value asked for while the first is run, it is said %s' % await page.ev(SAID))
    await let(page, 'said:done')
    page.check(await page.wait("%s && /at k = %s/.test(%s)" % (IDLE, values[-1].replace('.', '\\.'), DRAWN), 20), 'when both are over the chart is %r' % await page.ev(DRAWN))
    await page.quiet()


async def a_row_during_a_sample(browser):
    page = await ran(browser, 'biosphere.json')
    await page.tab('chart')
    name, _, there = ANALYSES[1]
    await analysed(page, name, there)
    await closed(page)
    await shut(page, 'said:probabilistic-done')
    await asked_for(page, 30)
    await at(page, 'said:probabilistic-done', 'the sample is not drawn')
    await page.command('Tornado result…', there)
    await hushed(page)
    await page.click("document.querySelector('dialog[open] .tor-row code')", clicks=2)
    page.check(await told(page, 'A run is already going'), 'a row pressed twice while a sample is drawn: %s' % await page.ev(SAID))
    await closed(page)
    await let(page, 'said:probabilistic-done')
    page.check(await page.wait("%s && /30 realisations/.test(%s)" % (IDLE, DRAWN), 20), 'the sample does not land: %r' % await page.ev(DRAWN))
    await page.quiet()


async def states_of_another_run(browser):
    page = await ran(browser, 'biosphere.json')
    await page.tab('table')
    first = await page.ev(END)
    await page.click("document.querySelector('#autorun')")
    # Edited, and the window of the tornado opened before the run that this asks for has begun: it goes on behind the window.
    await page.tab('inputs')
    await shut(page, 'said:done')
    await page.click("document.querySelector('#analyse')")
    item = "[...document.querySelectorAll('.menu-panel [role=menuitem]')].find((b) => b.textContent.trim().startsWith('Tornado…'))"
    await page.need(item, 'the menu has no tornado')
    await page.ev("(() => { const item = %s, box = %s; box.focus(); box.value = '4e-4'; box.dispatchEvent(new Event('input', { bubbles: true })); box.dispatchEvent(new Event('change', { bubbles: true })); item.click(); return true; })()" % (item, CELL % words('geoTransit')))
    await page.need(ASKED, 'the window of the tornado does not open')
    await at(page, 'said:done', 'the edited model is not run by itself')
    # Off from here on: the run that the tornado overtakes is not made again.
    await page.ev("document.querySelector('#autorun').click(); true")
    await page.click(button('Run'))
    await page.need("document.querySelector('dialog[open] .tor-row')", 'the tornado has no answer', 60)
    await page.ev("window.__open('said:done'); true")
    await closed(page)
    await page.need(IDLE, 'something goes on')
    # As it was before the edit: the numbers are those of the run of that model, whichever states the worker holds.
    page.check(await page.ev(CELL % words('geoTransit') + '.value') == '0.0004', 'the edit is not made: %s' % await page.ev(CELL % words('geoTransit') + '.value'))
    await value(page, 'geoTransit', '2e-4')
    await page.tab('table')
    await run(page)
    page.check(await page.wait("%s && document.querySelector('#panel-table .stale') === null && JSON.stringify(%s) === %s" % (IDLE, END, words(json.dumps(first, ensure_ascii=False, separators=(',', ':')))), 30),
               'the model is as it was, and the table ends at %s, not %s' % (await page.ev(END), first))
    await page.quiet()


# --- what a sample comes to ----------------------------------------------------------------------------------------------------------

#: A tank that cannot be emptied where k is below zero, and an equation that is k: two realisations in five fail.
FAILS = {'name': 'Some fail', 'simulation': {'start_time': 0, 'end_time': 10, 'output_points': 11, 'spacing': 'linear', 'solver': 'ndf', 'rtol': 1e-6, 'abstol': 1e-9, 'time_unit': 'year'},
         'parameters': [{'name': 'k', 'value': 0.8, 'pdf': {'kind': 'unif', 'params': {'min': -1, 'max': 1.5}}}],
         'compartments': [{'name': 'A', 'initial': '100'}],
         'transfers': [{'name': 'out', 'from': 'A', 'to': None, 'rate': 'if(k < 0, -1e3, 0.1)'}],
         'expressions': [{'name': 'Root', 'equation': 'k'}]}


async def realisations_without_a_number(browser):
    page = await ran(browser, 'exponential-decay.json')
    await page.apply('for (const k of Object.keys(m)) delete m[k]; Object.assign(m, %s)' % json.dumps(FAILS))
    await run(page)
    await sampled(page, 60)
    page.check(await page.ev("%s.some((t) => /of them failed/.test(t))" % SAID), 'none has failed: %s' % await page.ev(SAID))
    await page.tab('table')
    await chosen(page, '#table-mode', 'at')
    if not await page.ev("document.querySelector('#table-body thead')?.textContent.includes('Root')"):
        await page.click(TICK % 'Root')
    await page.need("document.querySelectorAll('#table-body tbody tr').length > 30 && /Root/.test(document.querySelector('#table-body thead').textContent)", 'the realisations are not listed')
    head = await page.ev("[...document.querySelectorAll('#table-body thead th')].map((c) => c.textContent)")
    rows = await page.ev("[...document.querySelectorAll('#table-body tbody tr')].map((r) => [...r.children].map((c) => c.textContent))")
    col = next(k for k, h in enumerate(head) if 'Root' in h)

    def number(text):
        try:
            return float(text.replace('\u2212', '-').replace('\u2009', '').replace(',', ''))
        except ValueError:
            return math.nan
    listed = sorted(v for v in (number(r[col]) for r in rows if number(r[0]) > 0) if not math.isnan(v))
    said = {r[0]: number(r[col]) for r in rows if math.isnan(number(r[0]))}
    page.check(20 < len(listed) < 60, 'of 60 realisations %d have a number' % len(listed))

    def about(p):
        """Between which of the numbers a share of them lies, whichever way it is counted."""
        k = (len(listed) - 1) * p
        return listed[max(0, math.floor(k) - 1)], listed[min(len(listed) - 1, math.ceil(k) + 1)]
    mean = sum(listed) / len(listed)
    for name, (low, high) in (('mean', (mean * 0.999, mean * 1.001)), ('median', about(0.5)), ('5%', about(0.05)), ('95%', about(0.95))):
        got = next((v for k, v in said.items() if k.lower().replace(' ', '').startswith(name)), None)
        page.check(got is not None and low <= got <= high, 'the %s of the %d numbers listed is %.4g to %.4g, and the table says %s' % (name, len(listed), low, high, got))
    await page.quiet()


async def a_category_and_the_pictures(browser):
    page = await ran(browser, 'biosphere.json')
    await sampled(page, 60)
    await page.tab('chart')
    under = TEXT + "(document.querySelector('#panel-chart'))"
    drawn = [TEXT + "(document.querySelector('#panel-chart .hist-panel'))", "[...document.querySelectorAll('#panel-chart .scatter-line')].map((n) => n.textContent).join(' ')"]
    for n, view in enumerate(('distribution', 'scatter')):
        await page.ev("""(() => { const s = document.querySelector('#chart-mode'), o = [...s.options].find((x) => x.textContent.includes(%s)); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()""" % words(view))
        page.check(await page.wait("/\\b60 realisations/.test(%s)" % under, 10), 'the %s is not of 60 realisations: %s' % (view, (await page.ev(under))[-300:]))
        if not n:
            await page.ev("(() => { const s = [...document.querySelectorAll('#panel-chart .hist-choice select')].find((x) => [...x.options].some((o) => o.value === 'each')); s.value = 'each'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()")
            await page.need('/\\bn 60\\b/.test(%s)' % drawn[n], 'the panels do not say how many they count')
        was = await page.ev(drawn[n])
        await page.command('Categories of realisation…', "document.querySelector('dialog[open] .cat-list')")
        if not n:
            await page.click(button('Add a category'))
            await page.need("document.querySelector('dialog[open] .cat-row')", 'no category is added')
            await chosen(page, 'dialog[open] .cat-output', 'Well [I-129')
            await page.click("document.querySelector('dialog[open] .cat-value')")
            await page.key('a', META)
            await page.type('6.4e6')
            await page.key('Tab')
        await page.need("/^\\d/.test([...document.querySelectorAll('dialog[open] .cat-count')].map((c) => c.textContent.trim())[0] ?? '')", 'the category counts nothing')
        kept = int((await page.ev("[...document.querySelectorAll('dialog[open] .cat-count')].map((c) => c.textContent.trim())"))[0].split(' ')[0])
        await page.click("[...document.querySelectorAll('dialog[open] .cat-row input[type=checkbox]')].at(-1)")
        await closed(page)
        page.check(await page.wait("/\\b%d of 60 realisations/.test(%s)" % (60 - kept, under), 10), 'with %d left out the %s says %s' % (kept, view, (await page.ev(under))[-400:]))
        # And the picture is of them: how many each panel counts, or the line through the points.
        anew = '%s !== %s' % (drawn[n], words(was)) if n else '/\\bn %d\\b/.test(%s)' % (60 - kept, drawn[n])
        page.check(await page.wait(anew, 10), 'with %d left out the %s is still %s' % (kept, view, (await page.ev(drawn[n]))[:300]))
        await page.ev('document.activeElement?.blur(); true')
        await page.key('z', META)
    await page.quiet()


# --- an axis, and an app -------------------------------------------------------------------------------------------------------------

#: What is written on the canvases, in the order it is drawn.
WRITTEN = """;(() => { window.__texts = []; const write = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { window.__texts.push(String(t)); return write.call(this, t, ...a); }; })();"""


async def undo_of_a_prefix(browser):
    page = await ran(browser, 'biosphere.json', prelude=WRITTEN)
    await page.tab('chart')
    prefix = "[...document.querySelectorAll('#chart-settings select.prefix-select')][1]"
    was = await page.ev(prefix + '.value')
    await page.ev("(() => { const s = %s; s.value = 'k'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()" % prefix)
    title = "window.__texts.filter((t) => /\\bk?Bq\\b/.test(t)).at(-1)"
    page.check(await page.wait("/kBq/.test(%s ?? '')" % title, 5), 'the axis says %r' % await page.ev(title))
    await page.ev("window.__texts.length = 0; document.activeElement?.blur(); true")
    await page.click("document.querySelector('#undo')")
    page.check(await page.wait("%s && !/kBq/.test(%s)" % (title, title), 5) and await page.ev(prefix + '.value') == was, 'taken back, the axis says %r, and the list has %r' % (await page.ev(title), await page.ev(prefix + '.value')))
    await page.quiet()


async def an_apps_run_saved(browser):
    page = await ran(browser, 'biosphere.json')
    await page.command('Run app', "document.querySelector('.app-run-bar')")
    await page.need(IDLE, 'the app does not settle')
    n = await page.ev(SOLVED)
    await page.ev("[...document.querySelectorAll('.app-run-body input[type=range]')].filter((b) => b.offsetParent)[1].focus(); true")
    await page.key('End')
    await page.need('%s > %d && %s' % (SOLVED, n, RAN), 'the app does not run at its control')
    await page.key('Escape')
    await page.need("document.querySelector('#app-run').hidden", 'the app is not left')
    can, says = await results(page)
    page.check(not can and 'at other values than the model' in says, 'a run at an app\'s controls: %r' % says)
    await run(page)
    can, says = await results(page)
    page.check(can, 'the model\'s own run cannot be saved: %r' % says)
    await page.quiet()


main(a_run_that_fails, saved_after_a_stop, a_scene_after_a_stop, edited_during_an_analysis, a_scenario_ticked_meanwhile, at_a_value_meanwhile,
     a_row_during_a_sample, states_of_another_run, realisations_without_a_number, a_category_and_the_pictures, undo_of_a_prefix, an_apps_run_saved)

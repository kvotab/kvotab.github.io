"""Kompartment: what is said of a run is true of that run, and what is set for the next one is kept with the model.

A run stays on the screen while the model is edited, sampled, renamed and run at other values, and what stands beside it
is read as being about it. With real presses, on the bundled examples:

  - an edit made while a sample is under way starts nothing by itself when the sample lands, and what is drawn is said to
    be of the model before it; an answer that needs the sample is not asked for while a run goes;
  - *one realisation* on the Table is brought within a smaller sample, by its number; the pivot adds nothing up that has
    two units; the scenarios beside a run may land before the run does, and one that is ticked meanwhile is run as well;
  - Copy waits for every series it is to write; the CSV has what the Table has where a scenario is switched off;
  - a sweep written into the model does not make the results out of date, and opened again it says so only where a number
    has changed; a run at one of its values is not saved as the model's own, and its log says what it was at;
  - a category counts by its time and not by its place in the list of times, reaches what is drawn already, and Undo of
    it, of the bands and of the mean is seen on the Chart; a second one has a name and a box of its own;
  - *Vary only some* follows a rename, and the tornado counts by it; the realisation that is run again is the sample's,
    whatever has been chosen since, is what is shown, under its own name, and is not saved as the model's run; one of an
    app is run at the app's controls; a row of the tornado runs its own input again;
  - the number of realisations, the seed and the sampling are kept with the model;
  - a run kept beside this one in another unit is said to be; the run log is of the run and not of the edits after it;
  - what the last run warned about follows a rename; the answer of *Ask the model…* does too, and goes with its model, as
    an optimisation's set-up does; a model with a block switched off can be edited as text;
  - *Saved time points* says the times that are saved and no others, and *Endpoints…* of a model without a block that there
    is nothing to choose from; a field and a factor on one parameter give the same number whichever stands first;
  - and Stop in an app leaves a way to run it at the controls as they stand.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import json
from kompartment_driver import IDLE, META, RAN, SAID, main
from kompartment_files import GATES, NAME, SHUT, at, file_opened, let, shut, words
from kompartment_runs import (COPIES, DRAWN, KIND, SOLVED, STALE, STRIP, TABLED, TEXT, WINDOW, asked_for, button, chosen,
                              closed, ran, renamed, run, sampled, setting, typed)

# --- a run, a sample, and what is done meanwhile ---------------------------------------------------------------------------------

async def edited_meanwhile(browser):
    page = await ran(browser, 'biosphere.json')
    await shut(page, 'said:probabilistic-done')
    await asked_for(page, 50)
    await at(page, 'said:probabilistic-done', 'the sample does not come')
    before = await page.ev(SOLVED)
    await setting(page, 'end_time', 20000)
    await let(page, 'said:probabilistic-done')
    await page.need("%s.some((s) => /realisations in/.test(s))" % SAID, 'the sample does not land')
    await page.tab('chart')
    page.check(await page.ev(SOLVED) == before, 'the edited model is run by itself as the sample lands')
    page.check('50 realisations' in await page.ev(DRAWN), 'the sample is not drawn: %s' % await page.ev(DRAWN))
    stale = await page.ev(STALE)
    page.check('End: 1e6 → 20000' in stale and 'The probabilistic run drawn with them is of that model too' in stale, 'it is not said what the sample is of: %s' % stale)
    # While the edited model runs, what needs the sample waits.
    await shut(page, 'said:done')
    await page.click("document.querySelector('#run')")
    await at(page, 'said:done', 'the edited model does not run')
    for analysis in ('What drove it…', 'Distribution summary…'):
        await page.key('k', META)
        await page.need("document.querySelector('dialog[open] input')", 'the command box does not open')
        await page.type(analysis)
        row = "[...document.querySelectorAll('.cmd-row')].find((r) => r.textContent.startsWith(%s))" % words(analysis)
        await page.need(row, '%s is not among the commands' % analysis)
        page.check(await page.ev("%s.getAttribute('aria-disabled')" % row) == 'true' and 'A run is under way' in await page.ev(row + '.textContent'), '%s is there to be asked while a run goes' % analysis)
        await page.key('Escape')
        await page.need(SHUT, 'the command box stays')
    await let(page, 'said:done')
    await page.need(RAN + " && /earlier model and is not drawn/.test(%s)" % DRAWN, 'the sample is drawn over the run of another model: %s' % await page.ev(DRAWN))
    await page.quiet()


async def a_smaller_sample(browser):
    page = await ran(browser, 'biosphere.json')
    await sampled(page, 50)
    await page.tab('table')
    await chosen(page, '#table-series', 'realisation')
    await typed(page, '#table-real', 45)
    page.check(await page.wait("/number 45 of them/.test(%s)" % TABLED, 10), 'the forty-fifth is not shown: %s' % await page.ev(TABLED))
    await sampled(page, 20)
    await page.tab('table')
    await page.need("/^20 realisations/.test(%s)" % TABLED, 'the table is not of the new sample')
    shows = [await page.ev(TABLED), await page.ev("document.querySelector('#table-real').value")]
    page.check('number 20 of them' in shows[0] and shows[1] == '20', 'after a sample of 20 it says %s, with %s in the box' % tuple(shows))
    await page.quiet()


#: The run of the selected scenario held back until those beside it have come.
FIRST = """;(() => { const Before = window.Worker; let first = null; const others = []; window.__beside = 0;
  window.Worker = class extends Before { constructor(...a) { super(...a);
    this.addEventListener('message', (e) => { if (e.data?.type !== 'done' || !window.__held || e.__late) return;
      if (this.__main) { e.stopImmediatePropagation(); first = [this, e.data]; } else window.__beside += 1;
      if (first && window.__beside >= window.__held) { const [w, data] = first; first = null; window.__held = 0;
        setTimeout(() => { const late = new MessageEvent('message', { data }); late.__late = true; w.dispatchEvent(late); }, 300); } }); }
    postMessage(m, ...more) { if (m?.type === 'run' && !others.length) { others.push(this); this.__main = true; } super.postMessage(m, ...more); } }; })();"""


async def scenarios(browser):
    page = await browser.open('?model=scenarios.json&theme=light', files=True, prelude=GATES + COPIES + FIRST)
    await page.need(IDLE, 'the page is not ready')
    await page.ev("(() => { for (const d of document.querySelectorAll('#sidebar details')) d.open = true; return true; })()")
    names = await page.ev("[...document.querySelectorAll('#sidebar [data-scenario-run]')].map((b) => b.dataset.scenarioRun)")
    if len(names) < 3:
        raise AssertionError('the example has the scenarios %s' % names)
    chip = "document.querySelector('#sidebar [data-scenario-run=%s]')"
    for name in names:
        if await page.ev("%s.getAttribute('aria-pressed')" % (chip % words(name))) != 'true':
            await page.click(chip % words(name))
    await page.ev('window.__held = 1; true')
    await run(page)
    await page.need("document.querySelectorAll('#legend .legend-item').length > 0", 'nothing is drawn')
    page.check(await page.ev("document.querySelector('#fault-line').hidden"), 'a scenario that lands before the selected one raises a fault: %s' % await page.ev("document.querySelector('#fault-line').textContent"))
    page.check(await page.ev('window.__beside') >= 1, 'nothing ran beside')
    # The table's file has what the table has: a scenario switched off in the legend is in neither.
    await page.tab('chart')
    switch = "[...document.querySelectorAll('#legend .legend-scenario')].find((b) => b.textContent === %s)"
    await page.click(switch % words(names[-1]))
    await page.need("%s.getAttribute('aria-pressed') === 'false'" % (switch % words(names[-1])), 'the scenario is not switched off')
    await page.tab('table')
    heads = "[...document.querySelectorAll('#table-body thead th')].map((h) => h.textContent.trim())"
    await page.need('%s.length > 2' % heads, 'there is no table')
    heads = await page.ev(heads)
    page.check(not any(names[-1] in h for h in heads) and all(any(s in h for h in heads) for s in names[:-1]), 'the table has the scenario that is switched off: %s of %s' % (names[-1], heads))
    await page.ev("""(() => { const t = document.querySelector('#table-body table'), b = t.getBoundingClientRect(); window.__next = 't.csv';
      t.querySelector('td').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.x + 60, clientY: b.y + 60 })); return true; })()""")
    await page.click("[...document.querySelectorAll('.menu-panel [role=menuitem]')].find((b) => /Export table to CSV/.test(b.textContent))")
    await page.need("window.__read('t.csv')", 'no file is written')
    first, *lines = (await page.ev("window.__read('t.csv')")).strip().split('\n')
    page.check(len(lines) > 5 and names[-1] not in first and all(s in first for s in names[:-1]), 'the file has another table than the one on the screen: %s' % first)
    await page.quiet()


#: The mark in the tree of blocks that has a block drawn; and the rows of the Table.
TICK = "document.querySelector('#blocklist .trow[data-key=\"b:%s\"] .ttick')"


async def copied_late(browser):
    page = await ran(browser, 'biosphere.json')
    await page.tab('table')
    await page.need("document.querySelectorAll('#table-body tbody tr').length > 20", 'there is no table')
    # The series of a block ticked this moment are still on their way from the worker as Copy is pressed.
    await shut(page, 'said:columns')
    for name in ('Geosphere', 'Soil'):
        await page.click(TICK % name)
    await at(page, 'said:columns', 'the series of the blocks are not asked for')
    await page.click("[...document.querySelectorAll('#panel-table button')].find((b) => b.offsetParent && b.textContent.trim() === 'Copy')")
    await let(page, 'said:columns')
    await page.need('window.__copied.length > 0', 'nothing is copied')
    rows = [line.split('\t') for line in (await page.ev('window.__copied.at(-1)')).strip('\n').split('\n')]
    page.check(all(any(head.startswith(name) for head in rows[0]) for name in ('Geosphere', 'Soil')), 'the blocks are not in the copy: %s' % rows[0])
    page.check(len(rows) > 100 and all(cell != '' for cell in rows[-1]) and len(set(map(len, rows))) == 1, 'the copy has empty columns: %s / %s' % (rows[0], rows[-1]))
    await page.quiet()


PIVOT = "[...document.querySelectorAll('#table-body tr')].map((r) => [...r.cells].map((c) => c.textContent.trim()))"


async def a_pivot(browser):
    page = await ran(browser, 'landscape.json')
    await page.tab('table')
    async def choose(value):
        box = "[...document.querySelectorAll('#table-settings select')].find((s) => [...s.options].some((o) => o.value === %s))" % words(value)
        await page.need(box, 'no list offers %s' % value)
        await page.ev("((s) => { s.value = %s; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })(%s)" % (words(value), box))
    await choose('pivot')
    await page.click(TICK % 'Downstream')
    await page.click(TICK % 'Water')
    # The objects are what the columns are of one block, but have to be chosen to stay so when there are two.
    columns = "[...document.querySelectorAll('#table-settings select')].find((s) => s.getAttribute('aria-label') === 'Columns')"
    await page.need("%s?.value === 'Object'" % columns, 'the objects are not across the top')
    await page.ev("(%s).dispatchEvent(new Event('change', { bubbles: true }))" % columns)
    notes = "[...document.querySelectorAll('#table-body p')].map((p) => p.textContent).join(' ')"
    await page.need("%s.length > 3 && !/added up/.test(%s)" % (PIVOT, notes), 'there is no pivot of one block: %s' % await page.ev(notes))
    water = await page.ev(PIVOT)
    # A flux ticked beside an inventory: a cell that would hold the two together holds nothing, and it is said why.
    await page.click(TICK % 'Release')
    page.check(await page.wait("/unit/.test(%s)" % notes, 10), 'becquerels and a flux are added up without a word: %s' % await page.ev(notes))
    both = await page.ev(PIVOT)
    differ = [(a, b) for one, two in zip(water[1:], both[1:]) for a, b in zip(one, two) if a != b]
    page.check(differ and all(b in ('', '—', '–') for _, b in differ), 'the cells of the two together: %s' % differ[:4])
    await page.quiet()


# --- a sweep, and a run at one of its values -------------------------------------------------------------------------------------

async def at_a_value(page):
    """A sweep of the model's first input, and the model run at the least of its values."""
    await page.command('Parameter sweep…', "document.querySelector('dialog[open] .sweep-axis')")
    await page.click(button('Run'))
    await page.need("document.querySelector('dialog[open] .sweep-table')", 'the sweep has no answer')
    await page.click("document.querySelector('dialog[open] .sweep-table tbody tr')")
    await page.click(button('Run at this value'))
    await page.need("%s && %s && /at k = 0\\.1/.test(%s)" % (SHUT, IDLE, DRAWN), 'the model is not run at the value')


async def log_of(page):
    await page.click("document.querySelector('.stat-log')")
    await page.need("%s?.querySelector('pre')" % WINDOW, 'there is no log')
    text = await page.ev("%s.querySelector('pre').textContent" % WINDOW)
    await closed(page)
    return text


async def a_sweep_and_its_values(browser):
    page = await ran(browser, 'exponential-decay.json')
    # A sweep made of a run writes its set-up into the model, which is no change of what was run.
    await page.command('Parameter sweep…', "document.querySelector('dialog[open] .sweep-axis')")
    await page.click(button('Run'))
    await page.need("document.querySelector('dialog[open] .sweep-table')", 'the sweep has no answer')
    await closed(page)
    page.check('sweep' in (await page.model())['simulation'], 'the set-up of the sweep is not kept with the model')
    await setting(page, 'end_time', 20)
    await page.tab('chart')
    await page.need("/out of date/.test(%s)" % STALE, 'the results are not said to be out of date')
    await page.ev('document.activeElement?.blur(); true')
    await page.key('z', META)
    page.check(await page.wait("/in ways that change no number/.test(%s)" % STALE, 5), 'after a sweep and an Undo the results are said to be out of date: %s' % await page.ev(STALE))
    await at_a_value(page)
    page.check('the model still holds its own' in await page.ev(DRAWN), 'the chart does not say what it is at: %s' % await page.ev(DRAWN))
    log = await log_of(page)
    page.check('k = 0.1' in log, 'the log of a run at another value does not say so: %s' % log[:500])
    await page.click("document.querySelector('#save')")
    await page.need("document.querySelector('dialog[open] .save-kind')", 'the Save window does not open')
    kind = KIND % words('Model with results')
    page.check(await page.ev(kind + '.disabled') and 'at other values than the model' in await page.ev(kind + '.textContent'), 'a run at another value is there to be saved as the model\'s own: %s' % await page.ev(kind + '.textContent'))
    await closed(page)
    await run(page)
    # The log and the file of it are of the run, whatever has been changed since.
    await setting(page, 'rtol', '1e-2')
    await setting(page, 'end_time', 50)
    log = await log_of(page)
    page.check('relative tolerance: 0.000001\n' in log and 'span: 0 – 10\n' in log, 'the log of the run has the settings of the model as it stands: %s' % log[:600])
    await page.quiet()


async def a_sweep_opened_again(browser):
    page = await ran(browser, 'exponential-decay.json')
    await page.command('Parameter sweep…', "document.querySelector('dialog[open] .sweep-axis')")
    await page.click(button('Run'))
    await page.need("document.querySelector('dialog[open] .sweep-table')", 'the sweep has no answer')
    rows = "[...document.querySelectorAll('dialog[open] .sweep-table input[type=radio]')]"
    names = await page.ev(rows + ".map((r) => r.getAttribute('aria-label'))")
    said = "document.querySelector('dialog[open] .sweep-pick').innerText.replace(/\\s+/g, ' ')"
    ways = "[...document.querySelectorAll('dialog[open] .sweep-pick button')].map((b) => [b.textContent, b.disabled])"
    k = names.index('k = 1')
    await page.click('%s[%d]' % (rows, k))
    page.check('which is what the model has' in await page.ev(said) and all(off for _, off in await page.ev(ways)), 'at the model\'s own value it says %s, with %s' % (await page.ev(said), await page.ev(ways)))
    await page.click('%s[%d]' % (rows, 0 if k else 1))
    await page.click(button('Use this value'))
    await page.need(SHUT, 'the window stays')
    # The value the model had is another than it has: it can be had back.
    await page.command('Parameter sweep result…', "document.querySelector('dialog[open] .sweep-table')")
    await page.click('%s[%d]' % (rows, k))
    page.check('what the model has' not in await page.ev(said) and not any(off for _, off in await page.ev(ways)), 'of the value the model had it says %s, with %s' % (await page.ev(said), await page.ev(ways)))
    await page.click(button('Use this value'))
    await page.need(SHUT, 'the window stays')
    page.check(next(p for p in (await page.model())['parameters'] if p['name'] == 'k')['value'] == 1, 'the way back leads to %s' % (await page.model())['parameters'])
    await page.quiet()


# --- a sample's settings ------------------------------------------------------------------------------------------------------------

CATEGORIES = "document.querySelector('dialog[open] .cat-list')"
COUNTS = "[...document.querySelectorAll('dialog[open] .cat-count')].map((c) => c.textContent.trim())"
LISTED = "document.querySelectorAll('#table-body tbody tr').length"


async def category(page, output, value, stat=None):
    await page.command('Categories of realisation…', CATEGORIES)
    await page.click(button('Add a category'))
    await page.need("document.querySelector('dialog[open] .cat-row')", 'no category is added')
    await chosen(page, 'dialog[open] .cat-output', output)
    if stat:
        await chosen(page, 'dialog[open] .cat-stat', stat)
    await typed(page, 'dialog[open] .cat-value', value)


async def categories(browser):
    page = await ran(browser, 'biosphere.json')
    await sampled(page, 60)
    # Drawn before there is a category: the realisations at one time, the distribution and the scatter.
    await page.tab('table')
    await chosen(page, '#table-mode', 'at')
    await page.need(LISTED + ' >= 60', 'the realisations are not listed')
    all_of_them = await page.ev(LISTED)
    await category(page, 'Well [I-129', '6.4e6')
    await page.need("/^\\d/.test(%s[0] ?? '')" % COUNTS, 'the category counts nothing')
    kept = int((await page.ev(COUNTS))[0].split(' ')[0]), int((await page.ev(COUNTS))[-1].split(' ')[0])
    page.check(sum(kept) == 60 and min(kept) > 0, 'the category counts %s of 60' % (kept,))
    await page.click("[...document.querySelectorAll('dialog[open] .cat-row input[type=checkbox]')].at(-1)")
    await closed(page)
    page.check(await page.wait('%s === %d' % (LISTED, all_of_them - kept[0]), 10) or await page.ev(LISTED) == all_of_them - kept[1], 'the table lists %s of the realisations kept, %s of 60' % (await page.ev(LISTED), kept))
    page.check('over the categories kept' in await page.ev(TABLED), 'it is not said that some are left out: %s' % await page.ev(TABLED))
    # Taken back, all of them are there again.
    await page.ev('document.activeElement?.blur(); true')
    await page.key('z', META)
    page.check(await page.wait('%s === %d' % (LISTED, all_of_them), 10), 'Undo does not bring the others back: %s are listed' % await page.ev(LISTED))
    # The bands and the mean, on the Chart.
    await page.tab('chart')
    await page.command('Bands…', "document.querySelector('dialog[open] input[type=text]')")
    await typed(page, 'dialog[open] input[type=text]', '40-60')
    await page.click("[...document.querySelectorAll('dialog[open] input[type=checkbox]')].at(-1)")
    await page.click("[...document.querySelectorAll('dialog[open] button.primary')].at(-1)")
    await page.need(SHUT, 'the window of the bands stays')
    legend = "document.querySelector('#legend').innerText.replace(/\\s+/g, ' ')"
    page.check(await page.wait('/\\(mean\\)/.test(%s)' % legend, 10), 'the mean is not on the chart: %s' % await page.ev(legend))
    await page.ev('document.activeElement?.blur(); true')
    await page.key('z', META)
    page.check(await page.wait('!/\\(mean\\)/.test(%s)' % legend, 10), 'Undo leaves the mean on the chart: %s' % await page.ev(legend))
    await page.command('Bands…', "document.querySelector('dialog[open] input[type=text]')")
    page.check(await page.ev("document.querySelector('dialog[open] input[type=text]').value") != '40-60', 'Undo leaves the bands as they were')
    await closed(page)
    await page.quiet()


async def a_second_category(browser):
    page = await ran(browser, 'biosphere.json')
    await sampled(page, 30)
    await category(page, 'Well [I-129', '6.4e6')
    await page.need("%s.length === 2 && %s.every((c) => /^\\d/.test(c))" % (COUNTS, COUNTS), 'the category counts nothing')
    await page.click(button('Add a category'))
    many = "document.querySelectorAll('dialog[open] .cat-output').length"
    page.check(await page.wait(many + ' === 2', 10), 'a second category is not added: there are %s' % await page.ev(many))
    await page.click("[...document.querySelectorAll('dialog[open] .cat-value')].filter((b) => b.offsetParent)[1]")
    await page.key('a', META)
    await page.type('1')
    await page.key('Tab')
    page.check(await page.wait("%s.length === 3 && %s.every((c) => /^\\d/.test(c))" % (COUNTS, COUNTS), 10), 'with a second category the counts are %s' % await page.ev(COUNTS))
    page.check(sum(int(c.split(' ')[0]) for c in await page.ev(COUNTS)) == 30, 'of 30 realisations: %s' % await page.ev(COUNTS))
    await closed(page)
    await page.command('Categories of realisation…', CATEGORIES)
    page.check(await page.ev(many) == 2 and len(await page.ev(COUNTS)) == 3, 'opened again it has %s categories, and the counts %s' % (await page.ev(many), await page.ev(COUNTS)))
    await closed(page)
    await page.quiet()


async def a_categorys_time(browser):
    page = await ran(browser, 'biosphere.json')
    await sampled(page, 60)
    await category(page, 'Repository [I-129', '1e6', 'value at a time')
    near = """((v) => { const s = document.querySelector('dialog[open] .cat-at'), t = (o) => Number(o.textContent.split(' ')[0]);
      const o = [...s.options].filter((x) => t(x) > 0).reduce((a, b) => (Math.abs(Math.log(t(b) / v)) < Math.abs(Math.log(t(a) / v)) ? b : a));
      s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); return t(o); })(1e4)"""
    time = await page.ev(near)
    await page.need("/^\\d/.test(%s[0] ?? '')" % COUNTS, 'the category counts nothing')
    await page.wait('false', 0.5)
    counts = await page.ev(COUNTS)
    await closed(page)
    await setting(page, 'output_points', 100)
    await run(page)
    await sampled(page, 60)
    await page.command('Categories of realisation…', CATEGORIES)
    await page.need("/^\\d/.test(%s[0] ?? '')" % COUNTS, 'the category counts nothing')
    now = await page.ev("Number(document.querySelector('dialog[open] .cat-at').selectedOptions[0].textContent.split(' ')[0])")
    page.check(0.9 < now / time < 1.1, 'with fewer output times the category reads another time: %s year for %s' % (now, time))
    page.check(await page.ev(COUNTS) == counts, 'with fewer output times it counts %s for %s' % (await page.ev(COUNTS), counts))
    await closed(page)
    await page.quiet()


async def vary_only_some(browser):
    page = await ran(browser, 'biosphere.json')
    await sampled(page, 40, ['geoTransit', 'wellTurnover'])
    await renamed(page, 'geoTransit', 'transit')
    page.check((await page.model())['simulation'].get('partial') == ['transit', 'wellTurnover'], 'the choice of inputs does not follow the rename: %s' % (await page.model())['simulation'].get('partial'))
    await page.command('Tornado…', button('Run'))
    says = await page.ev(TEXT + '(%s)' % WINDOW)
    page.check('5 runs' in says or 'five runs' in says.lower(), 'the tornado counts the inputs that are held: %s' % says[:400])
    await page.click(button('Run'))
    await page.need("document.querySelectorAll('dialog[open] .tor-row').length > 0", 'the tornado has no answer')
    rows = await page.ev("[...document.querySelectorAll('dialog[open] .tor-row')].map((r) => r.querySelector('code').textContent)")
    page.check(sorted(rows) == ['transit', 'wellTurnover'], 'the tornado varies %s' % rows)
    # A row pressed twice runs its own input again, wherever it stands among them.
    for k, name in enumerate(rows):
        await page.click("document.querySelectorAll('dialog[open] .tor-row')[%d]" % k, clicks=2)
        await page.need(IDLE + " && document.querySelector('.stat-replay')", 'the point is not run again')
        log = (await page.ev("document.querySelector('.stat-replay').title")).split('The inputs it used:')[-1]
        moved = [line.strip() for line in log.split('\n') if line.strip() and '(held)' not in line]
        page.check(len(moved) == 1 and moved[0].startswith(name), 'the row of %s runs %s again' % (name, moved))
        if not await page.ev("!!document.querySelector('dialog[open] .tor-row')"):
            await page.command('Tornado result…', "document.querySelector('dialog[open] .tor-row')")
    await closed(page)
    await page.quiet()


USED = "document.querySelector('.stat-replay')?.title.split('The inputs it used:').at(-1).trim()"


async def replayed(page, k):
    await page.command('Replay a realisation…', "document.querySelector('dialog[open] input[type=text]')")
    await typed(page, 'dialog[open] input[type=text]', k)
    await page.click("[...document.querySelectorAll('dialog[open] button.primary')].at(-1)")
    await page.need('%s && %s && %s' % (SHUT, IDLE, USED), 'the realisation is not run again')
    return await page.ev(USED)


async def that_realisation(browser):
    page = await ran(browser, 'biosphere.json')
    await sampled(page, 40)
    first = await replayed(page, 7)
    page.check('(held)' not in first, 'a sample of every input holds some: %s' % first[:300])
    # Another sample, of one input, that is stopped: the one on show is still the first.
    await shut(page, 'said:probabilistic-done')
    await asked_for(page, 4000, ['geoTransit'])
    await page.click("document.querySelector('#cancel')", held=0.12)
    await page.need(IDLE, 'it is not stopped')
    await page.ev("window.__open('said:probabilistic-done'); true")
    page.check(await replayed(page, 7) == first, 'after another sample was stopped, realisation 7 is run with %s' % (await page.ev(USED))[:300])
    await page.quiet()


async def a_replay_on_show(browser):
    page = await ran(browser, 'biosphere.json')
    await sampled(page, 20)
    await replayed(page, 3)
    await page.tab('chart')
    page.check('Realisation 3' in await page.ev(DRAWN), 'the chart says %s' % await page.ev(DRAWN))
    await page.tab('table')
    shows = await page.ev("document.querySelector('#table-series').selectedOptions[0].textContent")
    page.check('ealisation 3' in shows and 'ealisation 3' in await page.ev(TABLED), 'realisation 3 was asked for, and the table has %s, and says %s' % (shows, await page.ev(TABLED)))
    # It is not the model's own run, and no file has it as that.
    await page.click("document.querySelector('#save')")
    await page.need("document.querySelector('dialog[open] .save-kind')", 'the Save window does not open')
    kind = KIND % words('Model with results')
    page.check(await page.ev(kind + '.disabled') and 'one realisation' in await page.ev(kind + '.textContent'), 'one realisation is there to be saved as the model\'s own run: %s' % await page.ev(kind + '.textContent'))
    await closed(page)
    await page.quiet()


async def kept_with_the_model(browser):
    page = await ran(browser, 'biosphere.json')
    await page.command('Probabilistic…', "document.querySelector('dialog[open] .prob-summary')")
    boxes = "[...document.querySelectorAll('dialog[open] input[type=text]')]"
    for k, value in ((0, '60'), (1, '7')):
        await page.click('%s[%d]' % (boxes, k))
        await page.key('a', META)
        await page.type(value)
        await page.key('Tab')
    drawn = "[...document.querySelectorAll('dialog[open] select')].find((s) => [...s.options].some((o) => /Independent/.test(o.textContent)))"
    await page.ev("(() => { const s = %s; s.value = [...s.options].find((o) => /Independent/.test(o.textContent)).value; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()" % drawn)
    await page.click("[...document.querySelectorAll('dialog[open] button.primary')].at(-1)")
    await page.need("%s && %s && %s.some((s) => /60 realisations in/.test(s))" % (SHUT, IDLE, SAID), 'there is no sample')
    kept = (await page.model())['simulation']
    page.check([kept.get('iterations'), kept.get('seed')] == [60, 7] and kept.get('sampling') in ('mc', 'random', 'independent', 'monte_carlo', 'simple'), 'the model keeps %s' % {k: kept.get(k) for k in ('iterations', 'seed', 'sampling')})
    await page.tab('build')
    await page.command('Probabilistic…', "document.querySelector('dialog[open] .prob-summary')")
    again = await page.ev("[%s[0].value, %s[1].value, %s.selectedOptions[0].textContent]" % (boxes, boxes, drawn))
    page.check(again[:2] == ['60', '7'] and 'Independent' in again[2], 'the window opens again on %s' % again)
    await closed(page)
    await page.quiet()


# --- what follows the model, and what goes with it ---------------------------------------------------------------------------------

async def beside_in_another_unit(browser):
    page = await ran(browser, 'biosphere.json')
    await page.tab('chart')
    await page.ev("""(() => { const c = document.querySelector('#chart'), b = c.getBoundingClientRect();
      c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.x + 200, clientY: b.y + 100 })); return true; })()""")
    item = "[...document.querySelectorAll('.menu-panel [role=menuitem]')].find((b) => b.textContent.trim().startsWith(%s))"
    await page.click(item % words('Run beside'))
    await page.click(item % words('Keep this run'))
    await page.need("%s.some((s) => /Kept as/.test(s))" % SAID, 'the run is not kept')
    await page.apply("m.compartments.forEach((c) => { c.unit = 'kBq'; })")
    await run(page)
    await page.tab('chart')
    says = TEXT + "(document.querySelector('#unitwarn'))"
    page.check(await page.wait("/kBq/.test(%s) && /[^k]Bq/.test(%s)" % (says, says), 10), 'a run in becquerels on an axis in kilobecquerels, and it is said: %r' % await page.ev(says))
    await page.quiet()


async def a_warning_renamed(browser):
    page = await browser.open('?model=farfield.json&theme=light', files=True, prelude=GATES + COPIES)
    await page.need(IDLE, 'the page is not ready')
    await page.apply('m.farfields[0].n_m = 5')
    await page.tab('build')
    await run(page)
    await page.need("%s.some((r) => /^Rock/.test(r) && /last run/.test(r))" % STRIP, 'the run warns of nothing: %s' % await page.ev(STRIP))
    await renamed(page, 'Rock', 'Granite')
    page.check(await page.wait("%s.some((r) => /^Granite/.test(r) && /last run/.test(r)) && !%s.some((r) => /Rock/.test(r))" % (STRIP, STRIP), 10), 'what the run warned about does not follow the block: %s' % await page.ev(STRIP))
    await page.quiet()


async def an_answer_pinned(browser):
    page = await browser.open('?model=biosphere.json&theme=light', files=True, prelude=GATES + COPIES)
    await page.need(IDLE, 'the page is not ready')
    await page.command('Ask the model…', "document.querySelector('dialog[open]')")
    row = "[...document.querySelectorAll('dialog[open] button, dialog[open] [role=option], dialog[open] li, dialog[open] label')].find((b) => /With the unit/.test(b.textContent) && b.offsetParent)"
    if await page.ev('!!' + row):
        await page.click(row)
    else:
        await page.ev("(() => { const s = [...document.querySelectorAll('dialog[open] select')].find((x) => [...x.options].some((o) => /With the unit/.test(o.textContent))); s.value = [...s.options].find((o) => /With the unit/.test(o.textContent)).value; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()")
    box = "[...document.querySelectorAll('dialog[open] input[type=text], dialog[open] input:not([type]), dialog[open] input[type=search]')].at(-1)"
    await page.need(box, 'there is nowhere to write the unit')
    await page.click(box)
    await page.key('a', META)
    await page.type('Bq')
    await page.key('Tab')
    await page.click("[...document.querySelectorAll('dialog[open] button')].find((b) => /Show these/.test(b.textContent))")
    await closed(page)
    shown = "[...document.querySelectorAll('.trow-block')].map((r) => r.dataset.key.slice(2))"
    await page.need("%s.length > 0 && %s.length < 8" % (shown, shown), 'the answer does not stand in the tree: %s' % await page.ev(shown))
    names = await page.ev(shown)
    page.check('Well' in names, 'the answer does not have the well: %s' % names)
    await renamed(page, 'Well', 'Spring')
    page.check(sorted(await page.ev(shown)) == sorted('Spring' if n == 'Well' else n for n in names), 'a renamed block drops out of the answer: %s' % await page.ev(shown))
    await page.pick('exponential-decay.json')
    await page.need("/decay/i.test(%s)" % NAME, 'the other model does not open')
    page.check(await page.wait('%s.length > 1' % shown, 5), 'the answer stands over the next model: %s' % await page.ev(shown))
    await page.quiet()


async def an_optimisation_left(browser):
    page = await ran(browser, 'exponential-decay.json')
    await page.command('Optimise…', "document.querySelector('dialog[open]')")
    for what, name in (('Add endpoints…', 'y'), ('Add parameters…', 'k')):
        await page.click(button(what))
        row = "[...%s.querySelectorAll('.pick-row')].find((r) => r.querySelector('.pick-name').textContent === %s)" % (WINDOW, words(name))
        await page.need(row, '%s is not there to be added' % name)
        await page.click(row + ".querySelector('input')")
        await page.click("[...%s.querySelectorAll('button')].find((b) => /^Add/.test(b.textContent.trim()) && !b.closest('.pick-head'))" % WINDOW)
        await page.need("%s && !%s?.querySelector('.pick-row')" % (WINDOW, WINDOW), 'the window to pick from stays')
    rows = "[...document.querySelectorAll('dialog[open] .opt-row')].map((r) => r.innerText.replace(/\\s+/g, ' ').trim())"
    page.check(len(await page.ev(rows)) == 2, 'the search is not set up: %s' % await page.ev(rows))
    await closed(page)
    # Opened again it is as it was left; over another model there is nothing of it, nor a word about what that model lacks.
    await page.command('Optimise…', "document.querySelector('dialog[open]')")
    page.check(len(await page.ev(rows)) == 2, 'what was set up is gone: %s' % await page.ev(rows))
    await closed(page)
    await page.pick('biosphere.json')
    await page.need("/well/i.test(%s)" % NAME, 'the other model does not open')
    await run(page)
    await page.command('Optimise…', "document.querySelector('dialog[open]')")
    page.check(await page.ev(rows) == [], 'the search is set up with the other model\'s blocks: %s' % await page.ev(rows))
    page.check(not any('last set-up' in s for s in await page.ev(SAID)), 'the other model\'s set-up is spoken of: %s' % await page.ev(SAID))
    await closed(page)
    await page.quiet()


async def text_of_one_that_does_not_build(browser):
    page = await browser.open('?model=exponential-decay.json&theme=light', files=True, prelude=GATES + COPIES)
    await page.need(IDLE, 'the page is not ready')
    # A file with a transfer to a block it has not got opens, with what is wrong in it said.
    await page.ev("window.__write('gap.json', %s); true" % words(json.dumps({'name': 'Gap', 'compartments': [{'name': 'A', 'initial': '1'}, {'name': 'B', 'initial': '0'}],
                                                                             'transfers': [{'name': 'F', 'from': 'A', 'to': 'Nowhere', 'rate': '1'}], 'simulation': {'end_time': 10}})))
    await file_opened(page, 'gap.json')
    await page.need("%s === 'Gap'" % NAME, 'the file does not open')
    await page.need("%s.some((r) => /Nowhere/.test(r))" % STRIP, 'it is not said what the file lacks: %s' % await page.ev(STRIP))
    # Its text is edited in another place, and then where the fault is.
    await page.apply("m.description = 'Written as text.'")
    page.check(await page.ev("!document.querySelector('#undo').disabled"), 'the text of a model with a problem cannot be edited: %s' % await page.ev(TEXT + "(document.querySelector('#panel-model'))"))
    page.check(await page.ev("%s.some((r) => /Nowhere/.test(r))" % STRIP), 'the fault that is left is not said any longer')
    await page.apply("m.transfers[0].to = 'B'")
    page.check(await page.wait('%s.length === 0' % STRIP, 10), 'put right, the model has something wrong in it: %s' % await page.ev(STRIP))
    await page.quiet()


async def saved_times(browser):
    page = await ran(browser, 'biosphere.json')
    await page.command('Saved times…', "document.querySelector('dialog[open]')")
    page.check('400 saved times' in await page.ev(TEXT + '(%s)' % WINDOW), 'of a model that saves 400 times it says %s' % await page.ev(TEXT + '(%s)' % WINDOW))
    await page.click(button('+ written out'))
    box = "document.querySelector('dialog[open] .ot-times')"
    await page.need(box, 'no series is added')
    await typed(page, 'dialog[open] .ot-times', '100; 200; 300')
    said = await page.ev(TEXT + '(%s)' % WINDOW)
    page.check('403 saved times' in said, 'with a series of three it says %s' % said)
    await closed(page)
    await run(page)
    await page.tab('table')
    times = "[...document.querySelectorAll('#table-body tbody tr')].map((r) => r.cells[0].textContent)"
    page.check(await page.wait("['100', '200', '300'].every((t) => %s.includes(t)) && %s.length === 403" % (times, times), 10), 'the run saves %s times, not all three among them' % await page.ev(times + '.length'))
    await page.quiet()


async def endpoints_of_nothing(browser):
    page = await browser.open('?model=exponential-decay.json&theme=light', files=True, prelude=GATES + COPIES)
    await page.need(IDLE, 'the page is not ready')
    await page.click("document.querySelector('#new')")
    await page.need("%s !== 'Exponential decay'" % NAME, 'no new model is made')
    await page.need(SHUT, 'a window is up')
    await page.key('k', META)
    await page.need("document.querySelector('dialog[open] input')", 'the command box does not open')
    await page.type('Endpoints…')
    await page.key('Enter')
    said = "%s.join(' ') + (%s ? %s(%s) : '')" % (SAID, WINDOW, TEXT, WINDOW)
    await page.wait('/block/.test(%s)' % said, 5)
    page.check('strip' not in await page.ev(said) and 'will not build' not in await page.ev(said) and 'block' in await page.ev(said), 'of a model with nothing in it: %s' % await page.ev(said))
    await closed(page)
    await page.quiet()


# --- an app ---------------------------------------------------------------------------------------------------------------------------

APP = """Object.assign(m, { compartments: [{ name: 'A', initial: 'm0', unit: 'Bq' }, { name: 'B', initial: '0', unit: 'Bq' }], transfers: [{ name: 'AB', from: 'A', to: 'B', rate: 'k' }], expressions: [],
  parameters: [{ name: 'k', value: 0.1, unit: '1/year' }, { name: 'm0', value: 100, unit: 'Bq', pdf: { kind: 'unif', params: { min: 10, max: 1000 } } }],
  simulation: { end_time: 10, time_unit: 'year', spacing: 'linear', output_points: 11 }, app: { title: 'T', run: 'change', realisations: 20, pages: [{ name: 'P', components: [
    { id: 'n', type: 'number', x: 0, y: 0, w: 4, h: 2, label: 'Rate', target: { kind: 'value', block: 'k' } }, { id: 'b', type: 'button', x: 4, y: 0, w: 4, h: 2, label: 'Spread', action: 'sample' },
    { id: 'v', type: 'value', x: 0, y: 2, w: 4, h: 2, title: 'A last', series: [{ block: 'A' }], statistic: 'final', curve: 'p95' }] }] } })"""


async def a_sample_of_an_app(browser):
    page = await browser.open('?model=exponential-decay.json&theme=light', files=True, prelude=GATES + COPIES)
    await page.need(IDLE, 'the page is not ready')
    await page.apply(APP)
    await page.command('Run app', "document.querySelector('.app-run-bar')")
    await page.need("document.querySelector('#app-run .app-number .app-box')", 'the app has no box')
    await page.need(IDLE, 'the app does not come to rest')
    await page.click("document.querySelector('#app-run .app-number .app-box')")
    await page.key('a', META)
    await page.type('0.5')
    await page.key('Enter')
    await page.need(IDLE, 'the app does not come to rest')
    await page.click("[...document.querySelectorAll('#app-run button')].find((b) => /Spread/.test(b.textContent))")
    await page.need("/of 20/.test(document.querySelector('#app-run').innerText)", 'there is no sample')
    await page.key('Escape')
    await page.need("!document.querySelector('.app-run-bar')?.offsetParent", 'the app is not left')
    # One of the app's realisations again, which is one at its controls: a rate of 0.5 and not the model's 0.1.
    used = await replayed(page, 3)
    start = float(next(line for line in used.split('\n') if line.strip().startswith('m0')).split('=')[1].split()[0])
    await page.tab('table')
    last = "[...document.querySelectorAll('#table-body tbody tr')].at(-1)?.innerText.trim().split(/\\s+/)"
    await page.need("%s?.[0] === '10'" % last, 'there is no table')
    heads = await page.ev("[...document.querySelectorAll('#table-body thead th')].map((h) => h.textContent)")
    at = next(k for k, h in enumerate(heads) if h.startswith('A '))
    end = float((await page.ev(last))[at])
    page.check(abs(end / (start * 2.718281828 ** -5) - 1) < 0.02, 'from %s the realisation ends at %s, which is not at the controls of the app' % (start, end))
    page.check('app' in await page.ev(TABLED), 'it is not said to be at the app\'s controls: %s' % await page.ev(TABLED))
    await page.quiet()


async def a_field_and_a_factor(browser):
    field = "{ id: 'o', type: 'number', x: 0, y: 0, w: 4, h: 2, label: 'Kd of I-129', target: { kind: 'value', block: 'Kd', index: { N: 'I-129' } } }"
    factor = "{ id: 'f', type: 'slider', x: 4, y: 0, w: 4, h: 2, label: 'Every Kd', target: { kind: 'value', block: 'Kd', factor: true }, min: 0.1, max: 10, scale: 'log' }"
    shown = "{ id: 'v', type: 'value', x: 0, y: 2, w: 4, h: 2, title: 'Used for I-129', series: [{ block: 'KdUsed', index: { N: 'I-129' } }], statistic: 'final' }"
    # In one window: Firefox's remote control gives a second one no keyboard.
    page = await browser.open(files=True, prelude=GATES + COPIES)
    for order in ((field, factor), (factor, field)):
        await page.go('?model=exponential-decay.json&theme=light')
        await page.need(IDLE, 'the page is not ready')
        await page.apply("""Object.assign(m, { simulation: { end_time: 10, time_unit: 'year', spacing: 'linear', output_points: 11 }, index_lists: [{ name: 'N', indices: ['I-129', 'Cs-137'] }], transfers: [],
          parameters: [{ name: 'Kd', index_lists: ['N'], value: 1, entries: [{ index: { N: 'I-129' }, value: 3 }, { index: { N: 'Cs-137' }, value: 4 }] }], expressions: [{ name: 'KdUsed', equation: 'Kd', index_lists: ['N'] }],
          compartments: [{ name: 'A', initial: '1', unit: 'Bq' }], app: { title: 'T', run: 'change', pages: [{ name: 'P', components: [%s, %s] }] } })""" % (', '.join(order), shown))
        await page.command('Run app', "document.querySelector('.app-run-bar')")
        for box, value in (('.app-number .app-box', '5'), ('.app-slider .app-box', '2')):
            box = "document.querySelector('#app-run %s')" % box
            await page.need(box, 'the app has no such box')
            await page.click(box)
            await page.key('a', META)
            await page.type(value)
            await page.key('Enter')
            await page.need(IDLE, 'the app does not come to rest')
        used = "document.querySelector('#app-run .app-value').innerText.replace(/\\s+/g, ' ')"
        page.check(await page.wait("/ 5 /.test(%s)" % used, 5), 'the field says 5 and the factor 2, and the run uses %s' % await page.ev(used))
        await page.quiet()


async def an_app_stopped(browser):
    page = await ran(browser, 'biosphere.json')
    await page.command('Run app', "document.querySelector('.app-run-bar')")
    slider = "[...document.querySelectorAll('.app-run-body input[type=range]')].filter((b) => b.offsetParent)[1]"
    await page.need(slider, 'the app has no slider')
    values = "[...document.querySelectorAll('.app-run-body [class*=value]')].map((n) => n.innerText.replace(/\\s+/g, ' ').trim()).filter((t) => /\\d/.test(t)).join(' | ')"
    # The app is there before its numbers, which are asked of the run as it is drawn; that of the spread has none, which is not run.
    numbers = "[...document.querySelectorAll('.app-run-body .app-value-number, .app-run-body .app-bar-value')].map((n) => /\\d/.test(n.textContent))"
    await page.need("%s.filter(Boolean).length === 6 && %s.length === 7" % (numbers, numbers), 'the app has not its numbers')
    before = await page.ev(values)
    bar = "document.querySelector('.app-run-bar')"
    again = "[...%s.querySelectorAll('button.app-run-go')].find((b) => b.offsetParent)" % bar
    page.check(not await page.ev('!!' + again), 'an app that runs at every change has a button for it all the time')
    await shut(page, 'said:done')
    await page.ev(slider + '.focus(); true')
    await page.key('End')
    stop = "document.querySelector('.app-run-stop')"
    await page.need(stop + '?.offsetParent', 'the app does not run')
    await page.click(stop)
    await page.need("!%s?.offsetParent" % stop, 'it is not stopped')
    await page.ev("window.__open('said:done'); true")
    page.check(await page.wait(again, 5), 'nothing says that the numbers are of other controls: %s' % await page.ev(TEXT + '(%s)' % bar))
    page.check(await page.ev(values) == before, 'the numbers are of neither')
    if await page.ev('!!' + again):
        await page.click(again)
        page.check(await page.wait('%s && %s !== %s' % (IDLE, values, words(before)), 30), 'Run does not run it at the controls')
        page.check(await page.wait('!%s' % again, 5), 'the way to run it stays when it has been run')
    await page.quiet()


main(edited_meanwhile, a_smaller_sample, scenarios, copied_late, a_pivot, a_sweep_and_its_values, a_sweep_opened_again, categories, a_second_category,
     a_categorys_time, vary_only_some, that_realisation, a_replay_on_show, kept_with_the_model, beside_in_another_unit, a_warning_renamed, an_answer_pinned,
     an_optimisation_left, text_of_one_that_does_not_build, saved_times, endpoints_of_nothing, a_sample_of_an_app, a_field_and_a_factor, an_app_stopped)

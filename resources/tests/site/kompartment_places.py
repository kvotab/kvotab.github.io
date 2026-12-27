"""Every place in Kompartment where there is something to press or type in, for the tests that look at all of them.

`Places` opens models and goes from place to place: the tabs, with a run in them and every section of the panel open, and
every index list of two models; the settings of every block and every line of six models, which between them have every
kind of block; the windows of the menus and of the analyses, empty and filled in, before and after their runs. At each it
calls `look`, which is the test's own, with words that say where it is.

    class Mine(Places):
        async def look(self, where):
            self.seen += ...            # how many things were looked at, and
            self.page.check(...)        # what was found

    main(*Mine.steps())                 # or steps('tabs', 'windows') for some of the places

A step is known on the command line by the name of its place. `SIZE` is that of the windows, and `ready` is called with
each page before anything is done in it.
"""
import json
from kompartment_driver import CTRL, IDLE, META, RAN

#: The window in front, and that there is none.
WINDOW = "[...document.querySelectorAll('dialog[open]')].at(-1)"
SHUT = "!document.querySelector('dialog[open]')"

#: A table for each of two layers, over the same times and the same values.
TABLES = {'name': 'Two tables', 'simulation': {'start_time': 0, 'end_time': 10, 'output_points': 5, 'spacing': 'linear', 'rtol': 1e-6, 'abstol': 1e-9},
          'index_lists': [{'name': 'Layers', 'indices': [{'name': 'Upper'}, {'name': 'Lower'}]}],
          'lookups': [{'name': 'Release', 'index_lists': ['Layers'], 'points': [[0, 1], [10, 2]],
                       'entries': [{'index': ['Upper'], 'points': [[0, 1], [10, 2]]}, {'index': ['Lower'], 'points': [[0, 2], [10, 1]]}]}],
          'compartments': [{'name': 'Water', 'initial': 1, 'index_lists': ['Layers']}]}


class Places:
    SIZE = (1440, 900)
    #: The least part of what is looked at on a desk that has to be there: a smaller window shows less at once.
    LEAST = 1

    def __init__(self, browser):
        self.browser, self.page, self.seen = browser, None, 0

    @classmethod
    def steps(cls, *places, named='%s'):
        """A step for each place, or for the ones that are named here."""
        def step(place):
            async def go(browser):
                await getattr(cls(browser), place)()
            go.__name__ = named % place
            return go
        return [step(place) for place in places or PLACES]

    async def look(self, where):
        raise NotImplementedError('a test says itself what it looks at')

    async def ready(self, page):
        pass

    async def open(self, model, run=True):
        """A page of its own, with a model and, unless told otherwise, a run of it."""
        self.page = page = await self.browser.open('?model=%s&theme=light' % model, size=self.SIZE)
        self.seen = 0
        await self.ready(page)
        if run:
            await page.click("document.querySelector('#run')")
            await page.need(RAN, 'the model did not run')
        else:
            await page.need(IDLE, 'the page is not ready')
        return page

    def enough(self, least, where):
        self.page.check(self.seen > least * self.LEAST, 'only %d controls were looked at in %s' % (self.seen, where))

    async def window(self, where, shut=True):
        """The window in front, everything in it open; then shut."""
        await self.page.ev("%s.querySelectorAll('details').forEach((d) => { d.open = true; })" % WINDOW)
        await self.look(where)
        if shut:
            await self.shut()

    async def shut(self):
        for _ in range(6):
            if await self.page.ev(SHUT):
                return
            await self.page.key('Escape')
            await self.page.wait(SHUT, 0.4)
        raise AssertionError('a window stays open; the page: %s' % await self.page.where())

    async def do(self, words, there=WINDOW):
        """A command by its name: what `words` finds first."""
        page = self.page
        mac = await page.ev("/mac/i.test(navigator.userAgentData?.platform || navigator.platform)")
        await page.key('k', META if mac else CTRL)
        await page.need("document.querySelector('.commandbox[open] .cmd-box') === document.activeElement", 'the command box does not open')
        await page.type(words)
        await page.need("document.querySelector('.cmd-box').value === %s && document.querySelector('.cmd-row[aria-selected=\"true\"] .cmd-label')?.textContent.startsWith(%s)"
                        % (json.dumps(words), json.dumps(words)), 'nothing called %s is found' % words)
        await page.key('Enter')
        await page.need("!document.querySelector('.commandbox[open]') && !!(%s)" % there, '%s opens nothing' % words)

    async def press(self, words):
        """A button of the window in front, by what it says."""
        await self.page.click("[...%s.querySelectorAll('button')].find((b) => b.textContent.trim() === %s)" % (WINDOW, json.dumps(words)))

    # --- the places ---------------------------------------------------------------------------------------------------

    async def tabs(self):
        page = await self.open('biosphere.json')
        for tab in await page.ev("[...document.querySelectorAll('.tab')].map((t) => t.dataset.tab)"):
            await page.tab(tab)
            await page.wait("!document.querySelector('#panel-%s .is-loading')" % tab, 5)
            await self.look('the %s tab' % tab)
        await page.tab('build')
        await page.ev("document.querySelectorAll('details').forEach((d) => { d.open = true; })")
        await self.look('the panel with every section open')
        self.enough(400, 'the tabs')
        await page.quiet()

    async def index_lists(self):
        """Every list of a model with groupings and sub-sets, and of one with materials: what is shown differs between them."""
        for model in ('landscape.json', 'waste-packages.json'):
            page = await self.open(model + '&tab=indexlists', run=False)
            await page.need("document.querySelectorAll('.ix-nav-item').length > 1", 'the index lists of %s are not shown' % model)
            lists = await page.ev("[...document.querySelectorAll('.ix-nav-item .ix-nav-name')].map((n) => n.textContent)")
            for k, name in enumerate(lists):
                await page.ev("document.querySelectorAll('.ix-nav-item')[%d].click()" % k)
                await page.need("document.querySelectorAll('.ix-nav-item')[%d].classList.contains('is-current')" % k, '%s: the list %s is not shown' % (model, name))
                await page.ev("document.querySelectorAll('#panel-indexlists details').forEach((d) => { d.open = true; })")
                await self.look('%s: the index list %s' % (model, name))
                # A material that does not decay has a unit of its own, and a chip pressed twice is a box to rename it in.
                if await page.ev("!!document.querySelector('[aria-label=\"Material to add\"]')"):
                    await page.click("document.querySelector('[aria-label=\"Material to add\"]')")
                    await page.type('Tracer')
                    await page.key('Enter')
                    await page.need("!!document.querySelector('#panel-indexlists .ix-unit')", 'the material has no unit to set')
                    chip = "[...document.querySelectorAll('#panel-indexlists [data-index]')].find((c) => c.dataset.index === 'Tracer').querySelector('button, .chip')"
                    # Two presses further apart than a quarter of a second are two single ones, as they may be on a busy computer.
                    for _ in range(4):
                        await page.click(chip, clicks=2)
                        if await page.wait("document.activeElement?.className === 'chip-rename'", 2):
                            break
                    else:
                        raise AssertionError('a chip pressed twice is no box; the page: %s' % await page.where())
                    await self.look('%s: %s with a material of its own, being renamed' % (model, name))
                    await page.key('Escape')
            self.enough(100, 'the index lists of %s' % model)
            await page.quiet()

    async def _settings(self, model):
        page = await self.open(model, run=False)
        blocks = await page.ev("[...document.querySelectorAll('.graph-host .gnode')].map((n) => n.dataset.name)")
        for name in blocks:
            node = "[...document.querySelectorAll('.graph-host .gnode')].find((n) => n.dataset.name === %s)" % json.dumps(name)
            await page.ev("(() => { const n = %s; (n.querySelector('[tabindex]') ?? n).focus(); return true; })()" % node)
            await page.key('Enter')
            # A group folds up where a block opens its settings.
            if await page.wait(WINDOW, 2):
                await self.window('%s: the settings of %s' % (model, name))
        lines = await page.ev("[...new Set([...document.querySelectorAll('.graph-host .gedge[data-edge]:not([data-influence])')].map((n) => n.dataset.edge))]")
        for name in lines:
            await page.ev("[...document.querySelectorAll('.graph-host .gedge')].find((n) => n.dataset.edge === %s).dispatchEvent("
                          "new MouseEvent('dblclick', { bubbles: true, clientX: -1, clientY: -1 }))" % json.dumps(name))
            await page.need(WINDOW, '%s: the settings of the line %s do not open' % (model, name))
            await self.window('%s: the settings of the line %s' % (model, name))
        looked = len(blocks) + len(lines)
        self.enough(10 * looked, 'the settings of %d blocks and lines of %s' % (looked, model))
        await page.quiet()

    async def settings_of_packages(self):
        await self._settings('waste-packages.json')

    async def settings_of_a_biosphere(self):
        await self._settings('biosphere.json')

    async def settings_of_the_others(self):
        for model in ('farfield.json', 'lookup-driver.json', 'recorders.json', 'post-processing.json'):
            await self._settings(model)

    async def a_table_each(self):
        page = await self.open('four-compartment.json', run=False)
        await page.apply('for (const k of Object.keys(m)) delete m[k]; Object.assign(m, %s)' % json.dumps(TABLES))
        await page.ev("document.querySelector('.graph-host .gnode[data-name=Release]').focus(), true")
        await page.key('Enter')
        await page.need("document.querySelectorAll('dialog[open] .insp-entry').length === 2", 'the two tables are not there')
        await self.window('two tables that are alike')
        await page.quiet()

    async def windows(self):
        page = await self.open('biosphere.json')
        for words in ('Start window', 'Save or export…', 'Share as a link…', 'What has changed since it was opened', 'Limits and data…', 'Saved times…',
                      'Endpoints…', 'Check the run…', 'Where the inventory goes…', 'Peaks and totals…', 'Run log…', 'Probabilistic…', 'Tornado…',
                      'Global sensitivity…', 'Parameter sweep…', 'Optimise…', 'Verify the installation…'):
            await self.do(words)
            await self.window(words)
        await self.do('About Kompartment…')
        await page.ev("[...%s.querySelectorAll('[aria-expanded=false].link-btn')].forEach((b) => b.click())" % WINDOW)
        await page.need("document.querySelectorAll('.about-notice').length >= 5 && ![...document.querySelectorAll('.about-notice')].some((n) => !n.textContent)", 'the licences do not open')
        await self.window('About Kompartment…')
        await page.quiet()

    async def answers(self):
        """The windows that come after a run of their own."""
        page = await self.open('biosphere.json')
        await self.do('Verify the installation…')
        await page.key('Enter')
        await page.need("!!document.querySelector('dialog[open] .jac-verdict')", 'the installation is not verified')
        await page.ev("document.querySelectorAll('.verify-press').forEach((b) => b.click())")
        await self.window('every problem of the verification')
        for words, there in (('Tornado…', '.tor-row'), ('Global sensitivity…', '.sens-note, table'), ('Parameter sweep…', '.sweep-table')):
            await self.do(words)
            await self.press('Run')
            await page.need("!!document.querySelector('dialog[open] :is(%s)')" % there, '%s has no answer' % words)
            await self.window('the answer of ' + words)
        await self.do('Probabilistic…')
        await page.type('30')
        await page.key('Enter')
        await page.need(SHUT + ' && ' + IDLE, 'the sample did not run')
        for words in ('What drove it…', 'Distribution summary…'):
            await self.do(words)
            await self.window(words)
        await page.quiet()

    async def filled(self):
        """The windows that are lists: with rows in them."""
        page = await self.open('biosphere.json', run=False)
        await page.apply("""m.simulation.spacing = 'series'; m.simulation.output_times = [{ kind: 'log', points: 20 }, { kind: 'linear', from: 0, to: 100, points: 5 }, { kind: 'times', times: [1, 2, 3] }];
          m.simulation.categories = [{ label: 'High', output: 'Dose[I-129]', stat: 'max', op: '>', value: 1e-9, include: true },
            { label: 'High', output: 'Dose[I-129]', stat: 'at', at: 2, op: 'between', value: 0, value2: 1, include: false }];
          m.derived = [{ name: 'Early', of: 'Dose [I-129]', kind: 'at_time', at: 10 }, { name: 'Late', of: 'Dose [I-129]', kind: 'at_time', at: 90 },
            { name: 'Yearly', of: 'Dose [I-129]', kind: 'period_mean', period: 10 }, { name: 'Decades', of: 'Dose [I-129]', kind: 'period_mean', period: 20 }];
          m.references = [{ kind: 'limit', of: 'Dose', value: 1e-6 }, { kind: 'limit', of: 'Dose', value: 1e-5, comment: 'Another authority' },
            { kind: 'data', of: 'Dose [I-129]', points: [[10, 1e-9], [20, 2e-9], [30, 3e-9]] }, { kind: 'data', of: 'Dose [I-129]', points: [[15, 1e-9], [25, 2e-9]] }]""")
        await page.click("document.querySelector('#run')")
        await page.need(RAN, 'the model did not run')
        await self.do('Saved times…')
        page.check(await page.ev("document.querySelectorAll('dialog[open] .ot-row').length") == 3, 'the series of times are not all shown')
        await self.window('Saved times, with a series of each kind')
        await self.do('Optimise…')
        for add in ('Add endpoints…', 'Add parameters…'):
            await self.press(add)
            await page.need("document.querySelectorAll('dialog[open]').length === 2", '%s opens no list' % add)
            await self.look(add)
            for k in range(2):
                await page.ev("%s.querySelectorAll('.pick-list input[type=checkbox]')[%d].click()" % (WINDOW, k))
            await page.click(WINDOW + ".querySelector('.pdf-foot .primary:not(:disabled)')")
            await page.need("document.querySelectorAll('dialog[open]').length === 1", 'the list stays')
        page.check(await page.ev("document.querySelectorAll('dialog[open] .opt-row').length") >= 4, 'the rows are not there')
        # A row for each point measured of one series.
        await self.press('Add measured points…')
        await page.need("document.querySelectorAll('dialog[open]').length === 2", 'the measurements are not listed')
        await page.ev("%s.querySelector('.pick-list input[type=checkbox]').click()" % WINDOW)
        await page.click(WINDOW + ".querySelector('.pdf-foot .primary:not(:disabled)')")
        await page.need("document.querySelectorAll('dialog[open] .opt-at').length >= 3", 'the points are not in the list')
        await self.window('Optimise, with rows')
        await self.do('Peaks and totals…')
        page.check(await page.ev("document.querySelectorAll('dialog[open] .peak-row').length") == 4, 'the peaks are not all shown')
        await self.window('Peaks and totals, with rows')
        await self.do('Limits and data…')
        for k in range(2):
            await page.click("document.querySelectorAll('dialog[open] .ref-open')[%d]" % k)
            await page.need("document.querySelectorAll('dialog[open] .ref-opened').length === %d" % (k + 1), 'the points do not open')
        page.check(await page.ev("document.querySelectorAll('dialog[open] .ref-row').length") == 4, 'the limits and data are not all shown')
        await self.window('Limits and data, with rows')
        await self.do('Probabilistic…')
        correlated = "[...%s.querySelectorAll('label')].find((l) => /orrelat/.test(l.textContent))" % WINDOW
        await page.click(correlated)
        for add in ('Add a pair', 'Add a pair', 'Add a group'):
            await self.press(add)
        await page.need("document.querySelectorAll('dialog[open] .corr-row').length === 3", 'the correlations are not there')
        await self.window('Probabilistic, with correlations', shut=False)
        await page.type('30')
        await self.shut()
        await self.do('Probabilistic…')
        await page.type('30')
        await page.key('Enter')
        await page.need(SHUT + ' && ' + IDLE, 'the sample did not run')
        for words in ('Categories of realisation…', 'Bands…', 'Replay a realisation…'):
            await self.do(words)
            if words.startswith('Categories'):
                page.check(await page.ev("document.querySelectorAll('dialog[open] .cat-label').length") == 2, 'the categories are not shown')
            await self.window(words)
        await self.do('Ask the model…')
        for question in await page.ev("[...%s.querySelector('select').options].map((o) => o.value)" % WINDOW):
            await page.ev("(() => { const s = %s.querySelector('select'); s.value = %s; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()" % (WINDOW, json.dumps(question)))
            await self.window('Ask the model: ' + question, shut=False)
        await self.shut()
        await page.quiet()


#: What there is to look at.
PLACES = ('tabs', 'index_lists', 'settings_of_packages', 'settings_of_a_biosphere', 'settings_of_the_others', 'a_table_each', 'windows',
          'filled', 'answers')

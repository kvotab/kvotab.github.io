#!/usr/bin/env python3
"""skbref.html in a real browser: its test suites, the faults put right, and Zotero.

Loads the page, then runs inside it

  - the suites of suite-rules.js and suite-references.js: the rule tables,
    the language classifier, the fixture of the guides' own examples,
    abbreviated names, designations, the reference guide, Zotero matching
    and how a citation is shown;
  - each check of suite-fixes.js, one for each fault the page once had,
    each with a time limit, since two of those faults hung the page;

and then reads ../../zoterify/tests/fixtures/fixture.docx through the page's file
field, opens the fixture Zotero database (with its -wal file) through the
Zotero settings, checks every reference and citation against it with
"Check all", and compares the verdicts with those written below.

Nothing goes to Zotero's servers: requests to api.zotero.org are blocked.

Start a server at the repository root and a headless Chrome, as in
README.md here (SKBREF_PORT and SKBREF_CDP choose the ports), then

    python3 skbref/tests/test-page.py

Exit status is 0 when every check passes.
"""
import asyncio
import json
import os
import sys
import urllib.request

import websockets

PORT = int(os.environ.get('SKBREF_PORT', '8765'))
CDP = int(os.environ.get('SKBREF_CDP', '9222'))
URL = f'http://127.0.0.1:{PORT}/skbref.html'
HERE = os.path.dirname(os.path.abspath(__file__))
# Normalised: a file given to a file field by a path with ".." in it cannot
# be read ("NotReadableError").
FIXTURES = os.path.normpath(os.path.join(HERE, '..', '..', 'zoterify', 'tests', 'fixtures'))
SUITE_FILES = ('suite-rules.js', 'suite-references.js', 'suite-fixes.js')
SUITES = ('runReviewRuleRegressionTests', 'runConsolidatedRegressionTests', 'runReferenceHeadingSelectionRegressionTests',
          'runLanguageRegressionTests', 'runGuideFixtureRegressionTests', 'runReferenceGuideRegressionTests',
          'runDesignationRegressionTests', 'runAbbreviatedNameRegressionTests', 'runZoteroMatchingRegressionTests',
          'runCitationDisplayRegressionTests')
CHECK_SECONDS = 60

# Each row of fixture.docx checked against fixture-wal.sqlite with its -wal:
# the key, the verdict and the titles of the items shown. Jones 2020 is two
# items, told apart by the entry's title; Lane and Öhman are in the group
# library; Stone is in the -wal file only, and of 2018; Nilsson 2015 is two
# items with no entry to choose between them; nobody has Zzyzx.
EXPECTED_REFERENCES = [
    ['Bildtgård 2010', 'matched', ['Taste and distinction']],
    ['Brown 2019', 'matched', ['Groundwater flow at Forsmark']],
    ['Garcia and Lopez 2021', 'matched', ['Radionuclide sorption on bentonite']],
    ['Jones 2020', 'matched', ['Sulphide transport in fractured rock', 'Copper corrosion under reducing conditions']],
    ['Lane 2014', 'matched', ['The culture of quality']],
    ['Smith 2020', 'matched', ['Buffer erosion in dilute groundwater']],
    ['Uncited 2001', 'none', []],
    ['Öhman et al. 2014', 'matched', ['Hydrogeological modelling of SFR']],
]
EXPECTED_CITATIONS = [
    ['Zzyzx 1999', 'none', []],
    ['Zzyzx 1999', 'none', []],
    ['Stone et al. 2017', 'year', ['Quality conventions']],
    ['Nilsson 2015', 'ambiguous', ['Bentonite swelling pressure', 'Bentonite erosion rates']],
]

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)


class Page:
    """One tab, through the browser's own connection."""

    def __init__(self, bws):
        self.bws = bws
        self.n = 0
        self.pending = {}
        self.sid = None
        self.tid = None
        self.errors = []

    async def call(self, method, params=None, session=None, timeout=180):
        self.n += 1
        i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        fut = asyncio.get_event_loop().create_future()
        self.pending[i] = fut
        await self.bws.send(json.dumps(msg))
        try:
            return await asyncio.wait_for(fut, timeout)
        finally:
            self.pending.pop(i, None)

    async def pump(self):
        async for raw in self.bws:
            r = json.loads(raw)
            if r.get('sessionId') == self.sid:
                if r.get('method') == 'Runtime.exceptionThrown':
                    d = r['params']['exceptionDetails']
                    self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
                if r.get('method') == 'Runtime.consoleAPICalled' and r['params'].get('type') == 'error':
                    self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params']['args'])[:300])
            if 'id' in r and r['id'] in self.pending and not self.pending[r['id']].done():
                self.pending[r['id']].set_result(r)

    async def ev(self, expr, timeout=180):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True},
                            session=self.sid, timeout=timeout)
        res = r.get('result', {})
        if 'exceptionDetails' in res:
            return 'EXCEPTION: ' + str(res['exceptionDetails'].get('exception', {}).get('description', ''))[:400]
        return res.get('result', {}).get('value')

    async def open(self):
        """A new tab on the page, with the suites loaded into it."""
        self.tid = (await self.call('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
        self.sid = (await self.call('Target.attachToTarget', {'targetId': self.tid, 'flatten': True}))['result']['sessionId']
        for method in ('Runtime.enable', 'Page.enable', 'Network.enable', 'DOM.enable'):
            await self.call(method, session=self.sid)
        await self.call('Network.setCacheDisabled', {'cacheDisabled': True}, session=self.sid)
        await self.call('Network.setBlockedURLs', {'urls': ['*://api.zotero.org/*']}, session=self.sid)
        await self.call('Emulation.setDeviceMetricsOverride',
                        {'width': 1400, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False}, session=self.sid)
        await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': """
            try { localStorage.removeItem('skbref-rule-packs'); } catch (e) {}
        """}, session=self.sid)
        self.errors = []
        await self.call('Page.navigate', {'url': URL}, session=self.sid)
        for _ in range(150):
            if await self.ev("document.readyState === 'complete' && typeof handleFile === 'function'"):
                break
            await asyncio.sleep(0.2)
        await asyncio.sleep(0.5)
        loaded = []
        for name in SUITE_FILES:
            with open(os.path.join(HERE, name), encoding='utf-8') as handle:
                r = await self.call('Runtime.evaluate', {'expression': handle.read(), 'returnByValue': True}, session=self.sid)
            details = r.get('result', {}).get('exceptionDetails')
            loaded.append(name if not details else f"{name}: {details.get('exception', {}).get('description', details.get('text'))}")
        return loaded

    async def close(self):
        await self.call('Target.closeTarget', {'targetId': self.tid})

    async def set_files(self, selector, paths):
        doc = await self.call('DOM.getDocument', {'depth': 0}, session=self.sid)
        node = await self.call('DOM.querySelector', {'nodeId': doc['result']['root']['nodeId'], 'selector': selector}, session=self.sid)
        await self.call('DOM.setFileInputFiles', {'nodeId': node['result']['nodeId'], 'files': paths}, session=self.sid)

    async def until(self, expr, seconds=60):
        for _ in range(int(seconds / 0.2)):
            if await self.ev(expr) is True:
                return True
            await asyncio.sleep(0.2)
        return False


async def run_suites(page):
    for name in SUITES:
        got = await page.ev(f'{name}()')
        check(f'suite {name}', got, [])


async def run_fixed_fault_checks(page):
    names = await page.ev('FIXED_FAULT_CHECKS.map(check => check.name)')
    for index, name in enumerate(names):
        try:
            got = await page.ev(f'FIXED_FAULT_CHECKS[{index}].run()', timeout=CHECK_SECONDS)
        except asyncio.TimeoutError:
            got = f'did not finish in {CHECK_SECONDS} s: the page hung'
            # A hung page answers nothing more; the checks after this one
            # get a new tab.
            await page.close()
            loaded = await page.open()
            check('the suites load again into a new tab', loaded, list(SUITE_FILES))
        check(f'fault: {name}', got, [])


async def run_zotero(page):
    """fixture.docx checked against the fixture Zotero library, row by row."""
    await page.ev('resetUI()')
    await page.set_files('#file-input', [os.path.join(FIXTURES, 'fixture.docx')])
    check('fixture.docx is analysed', await page.until("summaryCards.classList.contains('show')"), True)
    await page.set_files('#zotero-db-file', [os.path.join(FIXTURES, 'fixture-wal.sqlite'), os.path.join(FIXTURES, 'fixture-wal.sqlite-wal')])
    check('the fixture library is opened with its -wal',
          await page.until("usingLocalZoteroDatabase() && !document.querySelector('.zotero-check-all:disabled')"), True)
    check('and named as read here', await page.ev("document.querySelector('.zotero-db-meta')?.textContent"),
          '13 items in 2 libraries. It is read here and nothing is uploaded.')
    for kind in ('reference', 'citation'):
        await page.ev(f"document.querySelector('.zotero-check-all[data-kind=\"{kind}\"]').click()")
        await page.until(f"!document.querySelector('.zotero-check-all[data-kind=\"{kind}\"]').classList.contains('searching')"
                         f" && /checked against/.test(document.getElementById('zotero-bulk-status-{kind}').textContent)")
    rows = await page.ev("""(() => {
      const verdicts = kind => [...document.querySelectorAll(`.zotero-row-btn[data-kind="${kind}"][data-search-id]`)].map(button => {
        const row = button.closest('tr');
        const cards = [...document.querySelectorAll(`#zotero-${button.dataset.searchId} .zotero-candidate`)];
        return [row.querySelector('.ref-key')?.textContent.trim(), row.dataset.zoteroStatus || '',
                cards.map(card => card.querySelector('.zotero-candidate-title')?.textContent.trim())];
      });
      return { reference: verdicts('reference'), citation: verdicts('citation') };
    })()""")
    check('the reference-list entries against the library', rows['reference'], EXPECTED_REFERENCES)
    check('the unmatched citations against the library', rows['citation'], EXPECTED_CITATIONS)
    card = """(index => {
      const card = document.querySelector(`#zotero-reference-${index} .zotero-candidate`);
      return [card.children[1].textContent.replace(/\\s+/g, ' ').trim(), card.querySelector('.zotero-formatted-reference').textContent.trim()];
    })(%d)"""
    check('a candidate names its library, there being two', await page.ev(card % 4),
          ['Lane · 2014 · Team references', 'Lane C, 2014. The culture of quality. Routledge.'])
    check('and is formatted as an entry of an SKB list', (await page.ev(card % 5))[1],
          'Smith J, 2020. Buffer erosion in dilute groundwater. Applied Clay Science 185, 105-117. https://doi.org/10.1000/aclay.2020.1')


async def main():
    ver = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=400 * 1024 * 1024) as bws:
        page = Page(bws)
        asyncio.create_task(page.pump())
        loaded = await page.open()
        try:
            check('the page loads without a script error', page.errors, [])
            check('the suites load into it', loaded, list(SUITE_FILES))
            await run_suites(page)
            await run_fixed_fault_checks(page)
            await run_zotero(page)
            check('no script error on the way', page.errors, [])
        finally:
            await page.close()


if __name__ == '__main__':
    asyncio.run(main())
    print(f'\n{checks} checks, {len(failures)} failed')
    sys.exit(1 if failures else 0)

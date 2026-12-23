#!/usr/bin/env python3
"""skbref.html in a real browser: its test suites, the faults put right, and Zotero.

Looks at the page's scripts as files first: that each is in the page and in
js/README-skbref.md, in one order and by one stamp, and that no two declare a
function by the same name, of which the later would take the other's place
without a word. Then loads the page and runs inside it

  - the suites of the suite-*.js files, which say what each is about;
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
import glob
import os
import re
import sys

from driver import HERE, ROOT, Tally, browser

FIXTURES = os.path.join(ROOT, 'zoterify', 'tests', 'fixtures')
SUITE_FILES = ('suite-rules.js', 'suite-references.js', 'suite-fixes.js', 'suite-checks.js', 'suite-reading.js', 'suite-results.js')
CHECK_SECONDS = 60

# Each row of fixture.docx checked against fixture-wal.sqlite with its -wal:
# the key, the verdict and the titles of the items shown. Jones 2020 is two
# items, told apart by the entry's title; Lane and Öhman are in the group
# library; Stone is in the -wal file only, and of 2018; Nilsson 2015 is two
# items with no entry to choose between them; nobody has Zzyzx, which is
# cited twice and is one row, as every source is.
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
    ['Stone et al. 2017', 'year', ['Quality conventions']],
    ['Nilsson 2015', 'ambiguous', ['Bentonite swelling pressure', 'Bentonite erosion rates']],
]

tally = Tally()
check = tally.check


def text_of(*path):
    with open(os.path.join(ROOT, *path), encoding='utf-8') as handle:
        return handle.read()


def suite_names():
    """The suites of the files, run…Tests, in their order."""
    return [name for file in SUITE_FILES for name in re.findall(r'^ {4}(?:(?:async )?function|const) (run\w+Tests)\b', text_of('skbref', 'tests', file), re.M)]


def check_sources():
    """The page's scripts, looked at as files."""
    page, readme = text_of('skbref.html'), text_of('skbref', 'js', 'README-skbref.md')
    loaded = re.findall(r'<script src="\./((?:skbref|zoterify)/js/[\w-]+\.js)\?v=(\w+)"', page)
    own = [path for path, _ in loaded if path.startswith('skbref/')]
    there = [f"skbref/js/{os.path.basename(path)}" for path in glob.glob(os.path.join(ROOT, 'skbref', 'js', '*.js'))]
    check('every script of the folder is in the page, once', sorted(own), sorted(there))
    table = readme[readme.index('## Load order'):readme.index('`skbref-zotero.js` matches with')]
    listed = [f"{'zoterify' if name.startswith('zoterify') else 'skbref'}/js/{name}"
              for row in re.findall(r'^\| (`[^|]*) \|', table, re.M) for name in re.findall(r'([\w-]+\.js)`', row)]
    check('and in the README, in the order they are loaded', listed, [path for path, _ in loaded])
    stamps = {stamp for path, stamp in loaded if path.startswith('skbref/')} | set(re.findall(r'skbref/css/skbref\.css\?v=(\w+)', page))
    check('by one stamp, the style sheet too', len(stamps), 1)

    # Those loaded when they are first used: no page has a newer stamp.
    later = {path: stamp for name in own for path, stamp in re.findall(r"'\./([\w/-]+\.js)\?v=(\w+)'", text_of(name))}
    for path, stamp in later.items():
        newest = max((found for other in glob.glob(os.path.join(ROOT, '*.html')) for found in re.findall(re.escape(path) + r'\?v=(\w+)', text_of(other))), default='')
        check(f'{path}, loaded when it is used, is asked for by its newest stamp', stamp >= newest)

    declared = {}
    for path in [*own, *[path for path, _ in loaded if path not in own], *later]:
        source = text_of(path)
        indent = '    ' if 'four-space indent is deliberate' in source[:2500] else ''
        for name in re.findall(rf'^{indent}(?:async )?function\*? ([\w$]+)', source, re.M):
            declared.setdefault(name, []).append(path)
    check('there are functions to look at', len(declared) > 400)
    check('no function is declared twice', {name: paths for name, paths in declared.items() if len(paths) > 1}, {})


async def open_page(chrome):
    """A new tab on the page, with the suites loaded into it."""
    page = await chrome.tab()
    loaded = []
    for name in SUITE_FILES:
        with open(os.path.join(HERE, name), encoding='utf-8') as handle:
            wrong = await page.script(handle.read())
        loaded.append(f'{name}: {wrong}' if wrong else name)
    check('the suites load into the page', loaded, list(SUITE_FILES))
    return page


async def run_suites(page):
    names = suite_names()
    check('there are suites to run', len(names) > 20)
    for name in names:
        check(f'suite {name}', await page.ev(f'{name}()'), [])


async def run_fixed_fault_checks(chrome):
    page = await open_page(chrome)
    errors = []
    names = await page.ev('FIXED_FAULT_CHECKS.map(check => check.name)')
    for index, name in enumerate(names):
        try:
            got = await page.ev(f'FIXED_FAULT_CHECKS[{index}].run()', timeout=CHECK_SECONDS)
        except asyncio.TimeoutError:
            got = f'did not finish in {CHECK_SECONDS} s: the page hung'
            # A hung page answers nothing more; the checks after this one
            # get a new tab.
            errors += page.errors
            await page.close()
            page = await open_page(chrome)
        check(f'fault: {name}', got, [])
    return errors + page.errors


async def run_zotero(page):
    """fixture.docx checked against the fixture Zotero library, row by row."""
    await page.report(os.path.join(FIXTURES, 'fixture.docx'))
    await page.give('#zotero-db-file', os.path.join(FIXTURES, 'fixture-wal.sqlite'), os.path.join(FIXTURES, 'fixture-wal.sqlite-wal'))
    check('the fixture library is opened with its -wal', await page.until('usingLocalZoteroDatabase()'))
    check('and named as read here', await page.ev("document.querySelector('.zotero-db-meta')?.textContent"),
          '13 items in 2 libraries. It is read here and nothing is uploaded.')
    rows = {}
    for kind, tab in (('reference', 'list'), ('citation', 'citations')):
        await page.click(f'#tab-{tab}')
        await page.click(f'.zotero-check-all[data-kind="{kind}"]')
        check(f'every {kind} is checked against it', await page.until(
            f"!document.querySelector('.zotero-check-all[data-kind=\"{kind}\"]').classList.contains('searching')"
            f" && /checked against/.test(document.getElementById('zotero-bulk-status-{kind}').textContent)"))
        rows[kind] = await page.ev("""(kind => [...document.querySelectorAll(`.zotero-row-btn[data-kind="${kind}"][data-search-id]`)].map(button => {
            const row = button.closest('tr');
            const cards = [...document.querySelectorAll(`#zotero-${button.dataset.searchId} .zotero-candidate`)];
            return [row.querySelector('.ref-key')?.textContent.trim(), row.dataset.zoteroStatus || '',
                    cards.map(card => card.querySelector('.zotero-candidate-title')?.textContent.trim())];
          }))('%s')""" % kind)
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
    check_sources()
    async with browser() as chrome:
        page = await open_page(chrome)
        check('the page loads without a script error', page.errors, [])
        await run_suites(page)
        errors = await run_fixed_fault_checks(chrome)
        await run_zotero(page)
        check('no script error on the way', errors + page.errors, [])
        check('and no box of the browser\'s own', page.dialogs, [])


if __name__ == '__main__':
    asyncio.run(main())
    sys.exit(tally.end())

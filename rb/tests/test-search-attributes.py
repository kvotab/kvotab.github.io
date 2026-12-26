"""What the search finds in the attributes: @unit, @unit=Bq, @=soil
(rb-search-attributes.js). The names' search is test-search.py's.

    python3 resources/tests/serve.py 8893          (from the root of the site)
    Chrome with --remote-debugging-port=9493, headless and --mute-audio
    RB_TEST_HTTP=8893 RB_TEST_CDP=9493 python3 rb/tests/test-search-attributes.py [part …]

The parts: one, several, piecemeal, meanwhile.
"""
import asyncio
import json
import sys
import tempfile

import h5py
import numpy as np

from page import Browser, check, report

PARTS = ('one', 'several', 'piecemeal', 'meanwhile')

LONG = 'A coefficient taken from the tables of the site, for the pH of the bedrock, by the isotherm of sorption at 15 degrees, as measured in the laboratory'

WITHIN = r"""
/* The rows found: path -> what is said beside the name; '' where nothing is */
window.__found = () => Object.fromEntries([...document.querySelectorAll('#tree .tree-item.search-match')].map(row =>
  [(row.dataset.file && fileOrder.length > 1 ? row.dataset.file + ':' : '') + row.dataset.path, (row.querySelector('.tree-attr-hit') || {}).textContent || '']));
window.__line = () => { const l = document.getElementById('treeSearchCount'); return l.hidden ? null : l.textContent; };
window.__hidden = () => document.querySelectorAll('#tree .tree-item.search-hidden').length;
window.__atRest = (term) => currentSearchTerm === term && !window._searchExpansionState.inProgress && !/looking/i.test(__line() || '');
"""


def folder_of(where):
    """a.h5 and b.h5, alike but for a unit; many.h5, whose search takes its time."""
    for name, unit in (('a', 'm3'), ('b', 'Bq')):
        with h5py.File(f'{where}/{name}.h5', 'w') as f:
            f.attrs['title'] = 'Soil model'
            soil = f.create_group('soil')
            kd = soil.create_dataset('Kd', data=np.arange(3.0))
            kd.attrs.update({'unit': 'm3/kg', 'description': LONG, 'lambda': 0.5, 'steps': np.arange(1, 40)})
            rho = soil.create_dataset('rho', data=np.arange(3.0))
            rho.attrs.update({'unit': 'kg/m3', '_kept': 'of the soil'})
            air = f.create_group('air')
            air.attrs['note'] = 'above the soil'
            flow = air.create_dataset('flow', data=np.arange(3.0))
            flow.attrs['unit'] = unit
            air.create_dataset('named@unit', data=1.0)
            f['link'] = h5py.SoftLink('/soil')
    with h5py.File(where + '/many.h5', 'w', libver='latest') as f:
        for g in range(60):
            group = f.create_group(f'g{g:02d}')
            for d in range(100):
                group.create_dataset(f'd{d:02d}', data=1.0).attrs['unit'] = 'Bq' if d == 7 else 'Sv'


async def opened(page, *paths):
    await page.ev('waitForH5Wasm().then(() => true)')
    await page.drop(paths)
    await page.until(f"fileOrder.length === {len(paths)} && document.querySelectorAll('#tree .tree-item.root-node').length >= 1"
                     " && document.getElementById('tree').getAttribute('aria-busy') !== 'true'", 'the files open')


async def search(page, term, at_once=False):
    """A term typed in the box, as by its reader, and what is found once the files have been asked."""
    await page.ev("(() => { const b = document.getElementById('treeSearch'); b.focus(); b.select(); })()")
    if term:
        await page.type(term)
    else:
        await page.key('Backspace')
    if at_once:
        return None
    await page.until(f'__atRest({json.dumps(term)})', f'the search for {term!r}')
    await asyncio.sleep(0.15)   # (the filter after it, 80 ms on)
    await page.until(f'__atRest({json.dumps(term)})', f'the search for {term!r}')
    return await page.ev('__found()')


UNITS = {'/soil/Kd': 'unit = m3/kg', '/soil/rho': 'unit = kg/m3', '/air/flow': 'unit = m3', '/link/Kd': 'unit = m3/kg', '/link/rho': 'unit = kg/m3'}


async def what_is_found(page):
    """The same of a file in memory and of one read a piece at a time."""
    check('@ alone shows the whole tree', (await search(page, '@'), await page.ev('__hidden()')), ({}, 0))
    check('  and says how it goes on', await page.ev('__line()'), 'An attribute: @unit, @unit=Bq, or @=soil for any of them')
    check('an attribute by its name, wherever it is, with its value', await search(page, '@unit'), {**UNITS, '/air/named@unit': ''})
    check('  and how many', await page.ev('__line()'), '6 found')
    check('  their groups are opened, the others put away', await page.ev("[...document.querySelectorAll('#tree .tree-item:not(.search-hidden)')].filter(r => r.getClientRects().length).length"), 10)
    check('a value that holds what is looked for', await search(page, '@unit=m3'), UNITS)
    check('  whatever its case', await search(page, '@UNIT=M3'), UNITS)
    check('  one with a slash in it', await search(page, '@unit=m3/'), {k: v for k, v in UNITS.items() if k.endswith('Kd')})
    check('  one with a star', await search(page, '@unit=k*3'), {k: v for k, v in UNITS.items() if k.endswith('rho')})
    check('a value in quotes is the whole of it', await search(page, '@unit="m3"'), {'/air/flow': 'unit = m3'})
    check('  and one that has no end yet is taken as it stands', await search(page, '@unit="m3/k'), {k: v for k, v in UNITS.items() if k.endswith('Kd')})
    check('any attribute', await search(page, '@=soil'), {'/': 'title = Soil model', '/air': 'note = above the soil'})
    check('  but for those a program has for itself, unless one is asked for', await search(page, '@_kept=soil'), {'/soil/rho': '_kept = of the soil', '/link/rho': '_kept = of the soil'})
    check('a number', await search(page, '@lambda=0.5'), {'/soil/Kd': 'lambda = 0.5', '/link/Kd': 'lambda = 0.5'})
    at = LONG.index('sorption') - 15
    check('of a long value the part that was looked for is shown', await search(page, '@desc=sorption'),
          {p: f'description = …{LONG[at:at + 60]}…' for p in ('/soil/Kd', '/link/Kd')})
    check('  and of a list its beginning', await search(page, '@steps'), {p: f'steps = {str(list(range(1, 40)))[:60]}…' for p in ('/soil/Kd', '/link/Kd')})
    check('nothing', (await search(page, '@unit=none'), await page.ev('__line()')), ({}, 'Nothing found'))
    check('a word is looked for in names, as ever', await search(page, 'rho'), {'/soil/rho': '', '/link/rho': ''})
    await search(page, '@unit')
    await search(page, '')
    check('and the box emptied leaves the names as they were', await page.ev("[document.querySelectorAll('.tree-attr-hit, .search-highlight').length, __hidden(), __line()]"), [0, 0, None])


async def of_one(browser, folder):
    print('\na file in memory')
    page = await browser.page('/rb.html', before=WITHIN)
    await opened(page, folder + '/a.h5')
    await what_is_found(page)
    await search(page, '@unit="m3"')
    await page.click('#tree .tree-item.search-match .tree-label')
    await page.until("(document.querySelector('#info .rb-path-section .info-content') || {}).textContent === '/air/flow'", 'it in the panel')
    check('what is found is selected by a press', await page.ev("document.querySelector('#tree .tree-item.selected').dataset.path"), '/air/flow')
    check('nothing on the console', page.logs, [])
    await page.close()


async def of_piecemeal(browser, folder):
    print('\na file read a piece at a time')
    page = await browser.page('/rb.html', before=WITHIN + "\nlocalStorage.setItem('kvot-rb-lazy', 'always');")
    await opened(page, folder + '/a.h5')
    check('it is one', await page.ev('!!lazyStateOf(loadedFiles[fileOrder[0]])'))
    await what_is_found(page)
    check('nothing on the console', page.logs, [])
    await page.ev("localStorage.removeItem('kvot-rb-lazy')")
    await page.close()


async def of_several(browser, folder):
    print('\nseveral files')
    page = await browser.page('/rb.html', before=WITHIN)
    await opened(page, folder + '/a.h5', folder + '/b.h5')
    check('each has its own', await search(page, '@unit="Bq"'), {'b.h5:/air/flow': 'unit = Bq'})
    mode = lambda which: page.click(f'#treeModeContainer button[data-value="{which}"]')
    rows = "document.querySelectorAll('#tree .tree-item.root-node').length"
    await mode('union')
    await page.until(f"{rows} === 1 && document.getElementById('tree').getAttribute('aria-busy') !== 'true'", 'one tree')
    await page.until("Object.keys(__found()).length === 1", 'found in it')
    check('of all together the row they share says what it is in the one that has it', await page.ev('__found()'), {'/air/flow': 'unit = Bq'})
    check('  and in the first where all have it', (await search(page, '@unit'))['/air/flow'], 'unit = m3')
    await page.click('.file-tab[data-file="b.h5"] input[type="checkbox"]')
    await page.until("!fileStates['b.h5'] && document.getElementById('tree').getAttribute('aria-busy') !== 'true'", 'one file left')
    check('a file that is not ticked is not looked in', await search(page, '@unit="Bq"'), {})
    check('nothing on the console', page.logs, [])
    await page.close()


async def of_meanwhile(browser, folder):
    print('\nwhile the files are asked')
    page = await browser.page('/rb.html', before=WITHIN)
    await opened(page, folder + '/many.h5')
    # (each turn that the search gives the page is made to last, so that it is at work for a while)
    await page.ev("(() => { const own = window.pause; window.__turns = 0; pause = (ms, f) => { __turns++; return own(ms === 0 && __slow ? 60 : ms, f); }; window.__slow = true; })()")
    await search(page, '@unit=Bq', at_once=True)
    await page.until("__line() === 'Looking in the files…' && window._searchExpansionState.inProgress && __turns > 2", 'at work')
    await search(page, '@unit=none', at_once=True)
    await page.until("currentSearchTerm === '@unit=none'", 'the next')
    turns = await page.ev('__turns')
    check('a word typed meanwhile: what was found of the one before is not shown', await page.ev('__found()'), {})
    await page.until("window._searchExpansionState.lastTerm === '@unit=none'", 'the files asked for it')
    check('  and the files are asked no more for that one', await page.ev('__turns') - turns < 5)
    await page.until("__atRest('@unit=none')", 'the end')
    check('  and what is said is of the new one', await page.ev('__line()'), 'Nothing found')
    await page.ev('window.__slow = false')
    many = await search(page, '@unit=Sv')
    check('of a great many the groups of the first are loaded', (await page.ev('__line()'), sorted({path[:4] for path in many})), ('297 found; there may be more in groups not opened', ['/g00', '/g01', '/g02']))
    found = await search(page, '@unit=Bq')
    check('all of them are found where they are not so many', [len(found), set(found.values()), await page.ev('__line()')], [60, {'unit = Bq'}, '60 found'])
    await page.ev('window.__slow = true')
    await search(page, '@unit=B*', at_once=True)
    await page.until("window._searchExpansionState.inProgress && currentSearchTerm === '@unit=B*'", 'at work again')
    await page.ev("document.getElementById('clearSearch').click()")
    await page.until("!window._searchExpansionState.inProgress", 'given up')
    check('the box emptied meanwhile leaves the tree whole', await page.ev("[Object.keys(__found()).length, __hidden(), __line()]"), [0, 0, None])
    # (a word is looked for 200 ms after the last key: a longer clock, set later, rings after that one)
    await page.ev("""new Promise(told => {
      const box = document.getElementById('treeSearch');
      box.value = 'd07';
      box.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('clearSearch').click();
      setTimeout(() => told(true), 260);
    })""")
    check('  and so does a word typed and taken back at once', await page.ev('[currentSearchTerm, __hidden(), __line()]'), ['', 0, None])
    check('nothing on the console', page.logs, [])
    await page.close()


async def main():
    asked = sys.argv[1:] or PARTS
    unknown = [part for part in asked if part not in PARTS]
    if unknown:
        sys.exit(f'no part called {unknown[0]}: the parts are {", ".join(PARTS)}')
    with tempfile.TemporaryDirectory() as folder:
        folder_of(folder)
        async with Browser() as browser:
            for part, run in (('one', of_one), ('several', of_several), ('piecemeal', of_piecemeal), ('meanwhile', of_meanwhile)):
                if part in asked:
                    await run(browser, folder)
    return report()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))

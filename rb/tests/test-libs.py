"""The libraries from other servers: rb-libs.js.

The page is there before them, one that a server does not have is had from
another, and one that none has is said to be missing where it is missed, with a
way to try again. The servers' part is played by Chrome's request interception
(page.py's hold), so nothing here depends on how the real ones are today, but
that they are there: what is let through comes from them.

The parts: before, another, none, silent, worker.

    python3 test-libs.py [part ...]
"""
import asyncio
import json
import re
import sys

from page import Browser, check, report

PARTS = ('before', 'another', 'none', 'silent', 'worker')
LIBRARIES = {'h5wasm': r'/h5wasm\.js', 'Plotly': r'/plotly(-[\d.]+)?\.min\.js', 'JSZip': r'/jszip\.min\.js', 'Sortable': r'/Sortable\.min\.js'}
THERE = "['h5wasm', 'Plotly', 'JSZip', 'Sortable'].filter(name => window[name])"
NOTE = "document.getElementById('chartLeftOut')"
BANNER = "(document.querySelector('#failureBanner.show .failure-banner-text') || {}).textContent || ''"


def of(url):
    """Which library an address is of."""
    return next((name for name, part in LIBRARIES.items() if re.search(part, url)), None)


async def of_before(browser):
    print('\nthe page before its libraries')
    gate = asyncio.Event()
    asked = []

    def held(url, kind):
        if of(url) and kind == 'Script':   # (the tree's worker fetches HDF5 for itself)
            asked.append(url)
            return gate
        return None
    page = await browser.page(hold=held, wait=False)
    await page.until("document.readyState === 'interactive' && typeof openFiles === 'function'", 'the page read, its libraries on their way')
    check('all four are asked for at once', sorted({of(url) for url in asked}), sorted(LIBRARIES))
    check('  and none is there', await page.ev(THERE), [])
    check('the page is shown all the same', await page.ev("performance.getEntriesByName('first-contentful-paint').length"), 1)
    check('  and can be used: the Open menu opens',
          await page.ev("document.getElementById('rbOpen').click(), document.getElementById('rbOpenMenu').matches(':popover-open')"))
    check('  and Help', await page.ev("toggleHelp(), !document.getElementById('rbHelpPanel').hidden"))
    await page.ev("toggleHelp(), document.getElementById('rbOpenMenu').hidePopover()")

    # A file opened meanwhile waits for HDF5, and its chart for Plotly
    await page.ev("void openExample()")
    await asyncio.sleep(1)
    check('an example opened meanwhile waits', await page.ev('fileOrder.length'), 0)
    gate.set()
    await page.until('fileOrder.length === 2', 'the example open', 60)
    check('once they have come it opens', await page.ev('fileOrder.length'), 2)
    await page.until("document.querySelector('#plotlyChart .main-svg')", 'its chart', 60)
    check('  with its chart', await page.ev("document.querySelectorAll('#plotlyChart .main-svg').length > 0"))
    await page.until(f'{THERE}.length === 4', 'the two that nothing has asked for yet')
    check('  and all four are there', sorted(await page.ev(THERE)), sorted(LIBRARIES))
    check('each was asked for once', len(asked), 4)
    check('nothing in the console', page.logs, [])
    await page.close()


async def of_another(browser):
    print('\na server that does not have them')
    asked = []

    def refused(url, kind):
        if of(url) and kind == 'Script':
            asked.append(url)
            return 'fail' if len({u for u in asked if of(u) == of(url)}) == 1 else None
        return None
    page = await browser.page(hold=refused)
    # (Firefox reads ahead in the page for its scripts, and asks by itself once more for one that did not come then)
    ahead = await page.ev("navigator.userAgent.includes('Firefox')")

    def by_the_page(those):
        return sorted(set(those) if ahead else those)
    check('without one asking, nothing more is asked for', len(by_the_page(asked)), 4)
    await page.ev('openExample()')
    await page.until("document.querySelector('#plotlyChart .main-svg')", 'the example and its chart', 90)
    check('HDF5 comes from another server, and the charts', sorted(await page.ev(THERE)), ['Plotly', 'h5wasm'])
    check('  each asked for twice, of two servers',
          by_the_page((of(u), u.split('/')[2]) for u in asked if of(u) in ('h5wasm', 'Plotly')),
          [('Plotly', 'cdn.jsdelivr.net'), ('Plotly', 'cdn.plot.ly'), ('h5wasm', 'cdn.jsdelivr.net'), ('h5wasm', 'unpkg.com')])
    check('  with the hash of the page\'s own tag',
          await page.ev("[...document.querySelectorAll('script[src*=\"unpkg\"], script[src*=\"jsdelivr\"][src*=\"plotly\"]')].map(s => s.integrity.slice(0, 14)).sort()"),
          ['sha384-Hl48Kq2', 'sha384-aTwh/Fu'])
    check('a workbook has the zip files\' from another too', await page.ev("workbookWriter().then(w => typeof w === 'function' && !!window.JSZip)"))
    await page.close()


async def of_none(browser):
    print('\nno server that has the charts')
    gone = {'Plotly'}
    page = await browser.page(hold=lambda url, _: 'fail' if of(url) in gone else None)
    await page.ev('openExample()')
    await page.until(f'!{NOTE}.hidden', 'a note in the chart\'s place', 60)
    check('the chart\'s place says so', await page.ev(f'{NOTE}.firstChild.textContent'),
          'The chart could not be drawn: The chart library (Plotly) could not be loaded: none of the servers that have it could be reached. '
          'Check the connection, and try again. ')
    check('  and nothing is left turning', await page.ev("document.getElementById('plotlyChartContainer').classList.contains('visible')"), False)
    check('the values are there all the same', await page.ev("document.getElementById('info').textContent.includes('Contents')"))
    await page.click('#chartLeftOut button')
    await page.until(f'!{NOTE}.hidden', 'the note again', 60)
    check('Try again, with nothing changed, says so again', await page.ev(f'{NOTE}.textContent.includes("could not be drawn")'))
    gone.clear()
    await page.click('#chartLeftOut button')
    await page.until("document.querySelector('#plotlyChart .main-svg') && document.getElementById('plotlyChartContainer').classList.contains('visible')", 'the chart', 60)
    check('and with the server back draws the chart', await page.ev(f'{NOTE}.hidden'))
    check('  the one that was asked for', await page.ev("document.getElementById('plotlyChart')._fullData.length > 5"))
    await page.close()

    print('\nno server that has HDF5')
    gone = {'cdn.jsdelivr.net', 'unpkg.com'}
    page = await browser.page(hold=lambda url, _: 'fail' if of(url) == 'h5wasm' and url.split('/')[2] in gone else None)
    await page.ev('openExample()')
    await page.until(f"({BANNER}).includes('h5wasm')", 'the reader told', 60)
    check('opening a file says so', await page.ev(f"({BANNER}).includes('none of the servers that have it could be reached')"))
    check('  and nothing is open', await page.ev('fileOrder.length'), 0)
    gone.discard('cdn.jsdelivr.net')   # (the server of the page's own tag, and none of the others)
    await page.ev('openExample()')
    await page.until('fileOrder.length === 2', 'the example open', 60)
    check('opened again, with any of them back, it opens', await page.ev('fileOrder.length'), 2)

    print('\nno server that has zip files')
    await page.close()
    gone = {'JSZip'}
    page = await browser.page(hold=lambda url, _: 'fail' if of(url) in gone else None)
    await page.ev('openExample()')
    await page.until("document.querySelector('#plotlyChart .main-svg')", 'the example and its chart', 90)
    await page.ev("window.__saved = [], window.saveFileAs = (what, name) => { window.__saved.push(name); }")
    await page.ev('downloadChartDataAsExcel()')
    check('a workbook cannot be made, and that is said',
          await page.ev(f"({BANNER}).includes('could not be saved as an Excel file') && ({BANNER}).includes('JSZip')"))
    check('  the chart stands as it did', await page.ev("document.getElementById('plotlyChartContainer').classList.contains('visible')"))
    gone.clear()
    check('with the server back it can', await page.ev("workbookWriter().then(Writer => { const x = new Writer(); x.write(0, 0, 1, null, 'A'); return x.save(); }).then(b => b.size > 500)"))
    await page.close()


async def of_silent(browser):
    print('\na server that takes the request and says nothing (some 15 s)')
    never = asyncio.Event()
    asked = []

    def silent(url, _):
        if of(url) == 'h5wasm':
            asked.append(url.split('/')[2])
            return never if 'jsdelivr' in url else None
        return None
    page = await browser.page(hold=silent, wait=False)
    await page.until("document.readyState !== 'loading' && typeof openExample === 'function'", 'the page')
    t0 = asyncio.get_running_loop().time()
    await page.ev('openExample()', timeout=60)
    took = asyncio.get_running_loop().time() - t0
    check('is given up for another', await page.ev('fileOrder.length'), 2)
    check(f'  in good time ({took:.0f} s)', took < 40)
    check('  after it was asked whether it is there', asked.count('cdn.jsdelivr.net') >= 2 and 'unpkg.com' in asked)
    never.set()
    await page.close()


async def of_worker(browser):
    print('\nthe worker that makes one tree of what files share, which has HDF5 for itself')
    asked = []
    gone = ['yes']

    def refused(url, kind):
        if of(url) == 'h5wasm' and kind != 'Script':
            asked.append(url.split('/')[2])
            return 'fail' if gone else None
        return None

    async def opened(name, text):
        await page.ev(f'openFiles([new File([{json.dumps(text)}], {json.dumps(name)})])', timeout=60)
    page = await browser.page(hold=refused)
    await asyncio.sleep(2.5)   # (it is started 1.2 s after there are files for it)
    check('with no file open it is not started', [asked, await page.ev('treeWorker')], [[], None])
    await opened('one.csv', 'time,dose\n0,1\n1,2\n')
    await asyncio.sleep(2.5)
    check('  nor with one', [asked, await page.ev('treeWorker'), await page.ev('fileOrder')], [[], None, ['one.csv']])
    await opened('two.csv', 'time,dose,flux\n0,1,3\n1,2,4\n')
    for _ in range(200):
        if len(set(asked)) == 2:
            break
        await asyncio.sleep(0.1)
    check('with two it is, before it is needed, and asks every server', sorted(set(asked)), ['cdn.jsdelivr.net', 'unpkg.com'])
    await page.until('!treeWorker', 'the worker that could not have it put away')
    paths = "[...document.querySelectorAll('#tree [data-path]')].map(e => e.dataset.path).sort()"
    t0 = asyncio.get_running_loop().time()
    await page.click('#treeModeContainer [data-value="intersect"]')
    await page.until("/Intersection/.test(document.getElementById('tree').textContent) && !window._treeRefreshId", 'one tree', 60)
    took = asyncio.get_running_loop().time() - t0
    check('where it cannot have it the page makes the tree itself, and at once', [await page.ev(paths), took < 4], [['/', '/dose', '/time'], True])
    check('  and has no failure to tell of', await page.ev(BANNER), '')
    gone.clear()
    await page.click('#treeModeContainer [data-value="separated"]')
    await page.until("!/Intersection/.test(document.getElementById('tree').textContent) && !window._treeRefreshId", 'the trees apart')
    await page.click('#treeModeContainer [data-value="intersect"]')
    await page.until("treeWorkerH5Ready && /Intersection/.test(document.getElementById('tree').textContent) && !window._treeRefreshId", 'one tree by the worker', 60)
    check('with the server back it is asked for again, and the worker makes the same tree', [asked[-1], await page.ev(paths)], ['cdn.jsdelivr.net', ['/', '/dose', '/time']])
    await page.close()


async def main():
    asked = sys.argv[1:] or PARTS
    unknown = [part for part in asked if part not in PARTS]
    if unknown:
        sys.exit(f'no part called {unknown[0]}: the parts are {", ".join(PARTS)}')
    async with Browser() as browser:
        for part, run in (('before', of_before), ('another', of_another), ('none', of_none), ('silent', of_silent), ('worker', of_worker)):
            if part in asked:
                await run(browser)
    return report()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))

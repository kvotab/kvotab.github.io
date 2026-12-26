"""What the page shows before anything is looked at, and what stands over a
chart: the start screen, the panel with nothing selected (rb-start.js), a
chart's heading and the rows of its controls (rb-chart-base.js), and its
Export menu (rb-export.js).

    python3 resources/tests/serve.py 8893          (from the root of the site)
    Chrome with --remote-debugging-port=9493, headless and --mute-audio
    RB_TEST_HTTP=8893 RB_TEST_CDP=9493 python3 rb/tests/test-start.py [part …]

The parts:
    start     no file open: the ways in, what is said to open here, a file
              dropped on it, the example, and all of it on a phone
    coming    a file on its way from the address in a link, or from another
              page: that is said in place of the ways in, from the first
              thing painted, and they are back where it does not come
    nothing   files open and nothing in them selected: what can be done, and
              the files with what each of them holds
    head      what a chart is called, where that is and in which files; which
              rows of controls are there, and which part of the help its (i) is
    export    the menu: under its button, by the mouse and by the keys, and
              what is in it for a chart of either kind; what a file saved is
              called; the chart's own row of buttons, without what Export has;
              and the axes' window on a phone
"""
import asyncio
import base64
import json
import sys
import tempfile

import h5py
import numpy as np

from page import Browser, check, report

PARTS = ('start', 'coming', 'nothing', 'head', 'export')

WITHIN = r"""
window.__shown = (e) => !!e && e.getClientRects().length > 0 && e.checkVisibility();
window.__text = (e) => (__shown(e) ? e.textContent.replace(/\s+/g, ' ').trim() : '');
window.__texts = (sel) => [...document.querySelectorAll(sel)].filter(__shown).map(__text);
/* What there is under the files bar: the start screen, or the tree and its panel */
window.__under = () => { const there = ['#rbStart', '#leftPanel', '#resizeHandle', '.right-panel-content'].map(s => __shown(document.querySelector(s))).join();
  return there === 'true,false,false,false' ? 'start' : there === 'false,true,true,true' ? 'files' : there; };
window.__atRest = (n) => fileOrder.length === n && document.querySelectorAll('.file-tab').length === n && document.getElementById('tree').getAttribute('aria-busy') !== 'true'
  && (n === 0 || document.querySelectorAll('#tree .tree-item.root-node').length >= 1);
window.__drawn = () => { const l = document.querySelector('.plotly-loading'); return (!l || l.style.display === 'none') && !document.querySelector('#info > .loading'); };
window.__chart = () => !!currentChartData && !!document.getElementById('plotlyChart')._fullLayout && __drawn();
/* What a chart is called, and where that is */
window.__called = () => [__text(document.querySelector('#chartTitle .chart-name')), __text(document.querySelector('#chartTitle .chart-where'))];
/* The rows of its controls that are there: of each, the first word */
window.__rows = () => [...document.querySelectorAll('.chart-controls .chart-row')].filter(__shown).map(r => __text([...r.querySelectorAll('.chart-row-name, button, label')].find(__shown)).split(' ')[0]);
window.__menu = () => { const m = document.querySelector('.rb-tree-menu'); return m ? [...m.querySelectorAll('.rb-tree-menu-item')].map(__text) : null; };
window.__keys = () => { const e = document.activeElement; return !e || e === document.body ? 'nothing' : e.id || __text(e) || e.tagName; };
"""


def files_of(where):
    """Results over time in two groups, realisations and samples among them; and files that say what they are."""
    t = np.arange(0, 1000, 10.0)
    for name in ('one', 'two'):
        with h5py.File(f'{where}/{name}.h5', 'w') as f:
            f['time'] = t
            f['time'].attrs['unit'] = 'years'
            for group in ('dose/lake', 'dose/mire'):
                f.require_group(group).attrs.update({'time_dependent': 'TRUE', 'probabilistic': 'FALSE', 'unit': 'Sv/year', 'IndexLists': 'Radionuclides'})
                for i, nuclide in enumerate(('C-14', 'Cl-36', 'I-129', 'Ni-59', 'Ra-226', 'Se-79')):
                    f.create_dataset(f'{group}/{nuclide}', data=(i + 1) * np.exp(-((t - 300 - 50 * i) / 120) ** 2)).attrs.update({'unit': 'Sv/year', 'time_dependent': 'TRUE'})
            runs = f.create_dataset('runs', data=np.outer(np.exp(-((t - 400) / 200) ** 2), np.linspace(0.5, 2, 20)))
            runs.attrs.update({'unit': 'Bq', 'time_dependent': 'TRUE', 'probabilistic': 'TRUE'})
            f['sample'] = np.random.default_rng(1).normal(5, 1, 400)
            f['below'] = np.random.default_rng(1).normal(0, 1, (6, 5))
    with h5py.File(f'{where}/titled.h5', 'w') as f:
        f.attrs['Title'] = '<b>Flows</b> of the\n  year <img src=x onerror="window.__ran = 1">2026'
        f.create_group('a')
        f.create_group('b')
        f['c'] = 1.0
        f['d'] = h5py.SoftLink('/nowhere')
    with h5py.File(f'{where}/empty.h5', 'w') as f:
        f.attrs['description'] = 'word ' * 60
    with h5py.File(f'{where}/many.h5', 'w') as f:
        for i in range(201):
            f[f'x{i}'] = 1.0


async def opened(browser, folder, *names, before='', **how):
    page = await browser.page('/rb.html', before=WITHIN + before, **how)
    await page.ev('waitForH5Wasm().then(() => true)')
    await page.drop([f'{folder}/{name}' for name in names], where=(how.get('size', (1400, 1000))[0] // 2, 500))
    await page.until(f'__atRest({len(names)})', 'the files open')
    return page


async def select(page, mode, *items):
    chosen = [{'path': path, 'fileKey': key} for path, key in items]
    await page.ev(f'putSelection({{ mode: {json.dumps(mode)}, items: {json.dumps(chosen)} }})')
    await page.until('__drawn()', 'what is selected')


# ── the start screen ─────────────────────────────────────────────────────

async def of_start(browser, folder):
    print('\nno file open')
    page = await browser.page('/rb.html', before=WITHIN)
    check('the start screen has the page', await page.ev('__under()'), 'start')
    ways = await page.ev("__texts('.rb-start-open button').filter(t => t !== 'Google Drive…')")
    check('  with the ways in, and where the files go', [ways, await page.ev("__text(document.querySelector('.rb-start-drop'))"),
          await page.ev("__text(document.querySelector('.rb-start-private'))")],
          [['Choose files', 'From a URL…', 'Open an example'], 'Drop files or a folder here', 'Files are read in the browser, on this computer, and sent nowhere. Privacy'])
    said, taken = await page.ev("[__texts('.rb-start-kinds dd').join(' ').split(' '), document.getElementById('fileInput').accept.split(',')]")
    check('the endings it names are those that the browser\'s dialog offers', [sorted(said), len(said) == len(set(said))], [sorted(taken), True])
    check('nothing has been opened before, and nothing is said of it', await page.ev("[document.getElementById('recentFiles').hidden, __texts('#recentFiles *').length]"), [True, 0])
    check('all of it is in the window', await page.ev("(() => { const s = document.getElementById('rbStart'); return [s.scrollHeight <= s.clientHeight, s.scrollWidth <= s.clientWidth]; })()"), [True, True])

    await page.click('.rb-start-kinds .rb-contents-go')
    kinds = "(() => { const h = document.activeElement, p = document.querySelector('#rbHelpPanel .rb-help-body'); return [h.tagName, h.textContent, h.getBoundingClientRect().top >= p.getBoundingClientRect().top && h.getBoundingClientRect().bottom < innerHeight]; })()"
    check('More in Help is the part on the kinds of file', await page.ev(kinds), ['H4', 'The kinds of file', True])
    await page.key('Escape')
    check('  and the keyboard is back where it was', await page.ev('__keys()'), 'More in Help')
    await page.ev("window.__chosen = 0; window.showOpenFilePicker = async () => { __chosen++; throw new DOMException('', 'AbortError'); }")
    await page.click('.rb-start-choose')
    await page.until('__chosen > 0', 'the files asked for')
    check('Choose files asks for them once', await page.ev('__chosen'), 1)
    await page.click('.rb-start-ways [data-on-click=openUrlDialog]')
    await page.until("__shown(document.querySelector('#urlDialog .url-dialog'))", 'the dialog')
    check('From a URL… opens its dialog, the field ready', await page.ev('__keys()'), 'urlInput')
    await page.key('Escape')
    await page.until("!__shown(document.querySelector('#urlDialog .url-dialog'))", 'the dialog away')
    check('  and Escape has the start screen again, the keyboard on the button', await page.ev("[__under(), __keys()]"), ['start', 'From a URL…'])

    print('\na file dropped on it')
    await page.ev('waitForH5Wasm().then(() => true)')
    await page.drop([f'{folder}/titled.h5'], where=(500, 400))
    await page.until('__atRest(1)', 'the file open')
    check('the tree and its panel are there instead', await page.ev('__under()'), 'files')
    check('  and the panel says what can be done', await page.ev("__text(document.querySelector('#info .rb-nothing h3'))"), 'Select something in the tree')
    await page.click('.file-tab-close')
    await page.until('__atRest(0)', 'it is closed')
    check('the last file closed, the start screen is back', await page.ev('__under()'), 'start')

    print('\nthe example')
    await page.click('.rb-start-ways [data-on-click=openExample]')
    await page.until('__atRest(2) && __chart()', 'the example')
    check('two files, and one of their charts', await page.ev('[__under(), fileOrder, selectionNow().items, __called()]'),
          ['files', ['example-1.h5', 'example-2.h5'], [{'path': '/dose/lake', 'fileKey': 'example-1.h5'}], ['lake', '/dose in example-1.h5']])
    check('  its row in sight in the tree', await page.ev("(() => { const r = document.querySelector('#tree .tree-item.selected, #tree .tree-item.expanded.group[data-path=\"/dose/lake\"]').getBoundingClientRect(), t = document.getElementById('leftPanel').getBoundingClientRect(); return r.top >= t.top && r.bottom <= t.bottom; })()"))
    check('nothing on the console', page.logs, [])
    await page.close()

    print('\nin a narrow window, and on a phone')
    for size, mobile in (((700, 900), False), ((390, 664), True)):
        page = await browser.page('/rb.html', size=size, mobile=mobile, before=WITHIN)
        got = await page.ev("""(() => { const [open, side, start] = ['.rb-start-open', '.rb-start-side', '#rbStart'].map(s => document.querySelector(s).getBoundingClientRect());
          return [side.top >= open.bottom, Math.round(open.width) === Math.round(side.width), document.documentElement.scrollWidth <= innerWidth,
                  [...document.querySelectorAll('#rbStart :is(button, a, dd)')].filter(__shown).every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }), __under()]; })()""")
        check(f'{size[0]} px: one part under the other, nothing wider than the window', got, [True, True, True, True, 'start'])
        check('  where files cannot be dropped that is not said' if mobile else '  and where they can it is', await page.ev("__text(document.querySelector('.rb-start-drop'))"), '' if mobile else 'Drop files or a folder here')
        await page.close()


# ── nothing selected ─────────────────────────────────────────────────────

async def of_nothing(browser, folder):
    for lazily in (False, True):
        print(f'\nfiles open and nothing selected{", read a piece at a time" if lazily else ""}')
        page = await opened(browser, folder, 'titled.h5', 'empty.h5', 'many.h5', before="\nlocalStorage.setItem('kvot-rb-lazy', 'always');" if lazily else '')
        await page.until("document.querySelectorAll('.rb-nothing-files li').length === 3", 'the files listed')
        key = await page.ev("MAC_KEYS ? '⌘' : 'Ctrl'")
        check('what a selection gives', await page.ev("[__texts('.rb-nothing h3'), __texts('.rb-nothing-ways dt'), __texts('.rb-nothing-ways dd')[2].split(' ')[0]]"),
              [['Select something in the tree'], ['A dataset', 'A group', 'Several'], f'{key}-click'])
        facts = await page.ev("[...document.querySelectorAll('.rb-nothing-files li')].map(li => [__text(li.querySelector('button')), __text(li.querySelector('.rb-nothing-facts')).replace(/^[\\d.]+ (k|M)?B/, 'N B'), __text(li.querySelector('.rb-nothing-title'))])")
        check('the files, how large, and what each holds', [f[:2] for f in facts], [['titled.h5', 'N B · 2 groups, 1 dataset, 1 link'], ['empty.h5', 'N B · empty'], ['many.h5', 'N B · 201 items']])
        check('  with what it says it is, as text on one line', [facts[0][2], facts[2][2], await page.ev('window.__ran || 0')], ['Flows of the year 2026', '', 0])
        check('  a long one cut where it is too long', [len(facts[1][2]), facts[1][2][:9], facts[1][2][-1:]], [220, 'word word', '…'])
        check('  and no chart, nor its heading', await page.ev("[__shown(document.getElementById('plotlyChartContainer')), __shown(document.getElementById('datasetInfoHeading'))]"), [False, False])
        await page.click('.rb-nothing-files li:nth-child(1) button')
        await page.until("selectionNow().mode === 'group' && __drawn()", 'the top of the file')
        check('a file\'s name goes to its top', await page.ev("[selectionNow().items, __text(document.getElementById('datasetInfoHeading'))]"), [[{'path': '/', 'fileKey': 'titled.h5'}], 'Group Information'])
        await page.ev("putSelection({ mode: 'none', items: [] })")
        await page.until("document.querySelectorAll('.rb-nothing-files li').length === 3", 'the files listed again')
        check('  and with that no longer selected the files are there again, and not its heading', await page.ev("[__texts('.rb-nothing h3'), __shown(document.getElementById('datasetInfoHeading'))]"), [['Select something in the tree'], False])
        await page.close()

    print('\nno file ticked')
    page = await opened(browser, folder, 'one.h5')
    await page.click('.file-tab-check')
    await page.until("document.querySelector('.rb-nothing h3') && document.querySelector('.rb-nothing h3').textContent !== 'Select something in the tree'", 'the panel')
    check('it is said, and what to do', await page.ev("[__texts('.rb-nothing h3'), __texts('.rb-nothing p'), __under()]"), [['No file is ticked'], ['Tick one in the bar at the top, and what it holds is in the tree.'], 'files'])
    await page.click('.file-tab-check')
    await page.until("document.querySelectorAll('.rb-nothing-files li').length === 1", 'the file listed')
    check('  ticked again, it is in the list', await page.ev("__texts('.rb-nothing :is(h3, h4)')"), ['Select something in the tree', 'The file'])
    check('nothing on the console', page.logs, [])
    await page.close()


# ── a chart's head ───────────────────────────────────────────────────────

async def of_head(browser, folder):
    print('\nwhat a chart is called')
    page = await opened(browser, folder, 'one.h5', 'two.h5')
    a, b = 'one.h5', 'two.h5'
    lake = [(f'/dose/lake/{n}', a) for n in ('C-14', 'Cl-36', 'I-129', 'Ni-59', 'Ra-226')]
    for label, mode, items, called in (
            ('a dataset by its name, and where it is', 'single', lake[:1], ['C-14', '/dose/lake in one.h5']),
            ('the same of two files once', 'multi', [lake[0], ('/dose/lake/C-14', b)], ['C-14', '/dose/lake in one.h5, two.h5']),
            ('several of one group', 'multi', lake[:2], ['C-14, Cl-36', '/dose/lake in one.h5']),
            ('  of two groups, the file alone', 'multi', [lake[0], ('/dose/mire/I-129', a)], ['C-14, I-129', 'one.h5']),
            ('  four by their names', 'multi', lake[:4], ['C-14, Cl-36, I-129, Ni-59', '/dose/lake in one.h5']),
            ('  of more, three', 'multi', lake, ['C-14, Cl-36, I-129 and 2 more', '/dose/lake in one.h5']),
            ('a group', 'group', [('/dose/lake', a)], ['lake', '/dose in one.h5']),
            ('what is at the top of a file', 'single', [('/sample', b)], ['sample', 'two.h5'])):
        await select(page, mode, *items)
        await page.until(f"__chart() && document.querySelector('#chartTitle .chart-name').textContent === {json.dumps(called[0])}", label)
        check(label, await page.ev('__called()'), called)
    check('nothing on the console', page.logs, [])

    print('\nthe rows of its controls')
    for label, mode, items, rows, topic in (
            ('a chart over time: what is shown, and how it is drawn', 'group', [('/dose/lake', a)], ['Show', 'x'], 'charts'),
            ('realisations have their bands', 'single', [('/runs', a)], ['Show', 'x'], 'charts'),
            ('values that are not over time: what they are drawn as, and how', 'single', [('/sample', a)], ['Histogram', 'Statistics'], 'values-charts'),
            ('a matrix of values below zero, in colours, has nothing more to choose', 'single', [('/below', a)], ['Heatmap'], 'values-charts')):
        await select(page, mode, *items)
        await page.until(f"__chart() && __called()[0] === {json.dumps(items[0][0].split('/')[-1])}", label)
        check(label, await page.ev("[__rows(), document.getElementById('chartHelp').dataset.topic]"), [rows, topic])
        check('  the button for its lines is there where it has lines', await page.ev("__shown(document.getElementById('linesTableBtn'))"), topic == 'charts')

    print('\nits (i)')
    await select(page, 'single', ('/sample', a))
    await page.click('#chartHelp')
    check('it opens the help at the part on such charts', await page.ev("[document.activeElement.tagName, __keys()]"), ['H4', 'Charts of other values'])
    await page.key('Escape')
    check('  and once that is closed the keyboard is on it again', await page.ev("[__shown(document.getElementById('rbHelpPanel')), __keys()]"), [False, 'chartHelp'])
    await page.key('Enter')
    await page.ev("document.getElementById('chartHelp').focus()")   # (the help lies over it here, not in a wider window)
    await page.key('Enter')
    check('  a second press closes it', await page.ev("__shown(document.getElementById('rbHelpPanel'))"), False)
    await select(page, 'single', lake[0])
    await page.click('#chartHelp')
    check('of a chart over time, at that part', await page.ev('__keys()'), 'A chart over time')
    await page.close()


# ── a file on its way ────────────────────────────────────────────────────

# How many frames the ways in were seen in, from the first thing the page painted
SEEN = """window.__seen = 0; (function look() { const e = document.getElementById('rbStartTitle');
  if (e && e.checkVisibility()) __seen++; requestAnimationFrame(look); })();"""
WAITS = "(() => { const e = document.getElementById('rbExpected'); return [e.checkVisibility() ? e.textContent : '', document.getElementById('rbStartTitle').checkVisibility(), __seen]; })()"
BACK = ['', True]


async def of_coming(browser, folder):
    print('\na file on its way')
    with open(f'{folder}/one.h5', 'rb') as f:
        one = f.read()
    asked, go = asyncio.Event(), asyncio.Event()

    def server(url, kind):
        if not url.endswith('/of-another/one.h5'):
            return None
        asked.set()
        return go, (200, 'application/octet-stream', one)

    page = await browser.page('/rb.html#url=/of-another/one.h5&path=/dose/lake', before=SEEN, hold=server)
    await page.ev(WITHIN)
    await asyncio.wait_for(asked.wait(), 20)
    host = await page.ev('location.host')
    check('from the address in a link: that is said, and the ways in were never seen', await page.ev(WAITS), [f'Opening one.h5 from {host}…', False, 0])
    check('  to a screen reader too', await page.ev("document.getElementById('rbExpected').getAttribute('role')"), 'status')
    go.set()
    await page.until('__atRest(1) && __chart()', 'the file and its chart')
    check('  once it is there the page has it, with what the link names', await page.ev('[__under(), __called()[0], __seen]'), ['files', 'lake', 0])
    await page.ev('closeFiles(fileOrder.slice())')
    await page.until('__atRest(0)', 'no file open')
    check('  and with that closed the ways in are there, and nothing waited for', (await page.ev(WAITS))[:2], BACK)
    check('nothing on the console', page.logs, [])
    await page.close()

    page = await browser.page('/rb.html#url=/of-another/none.h5', before=SEEN)
    await page.until("(document.getElementById('failureBanner') || {}).textContent", 'the failure told')
    said = await page.ev("document.querySelector('#failureBanner .failure-banner-text').textContent")
    check('one that is not there: told why, and the ways in are back', [said.startswith('The file at the address in the link could not be opened. The server answered HTTP 404'), (await page.ev(WAITS))[:2]],
          [True, BACK])
    await page.close()
    page = await browser.page('/rb.html#url=', before=SEEN)
    await page.until("document.getElementById('rbStartTitle').checkVisibility()", 'the ways in')
    check('an address left out is waited for by nobody', (await page.ev(WAITS))[:2], BACK)
    await page.close()

    page = await browser.page('/rb.html#handoff', before=SEEN)
    await page.ev(WITHIN)
    check('from another page: that it is waited for', await page.ev(WAITS), ['Waiting for the other page to send a file…', False, 0])
    # (a stand-in for the other page: this one, writing to itself)
    await page.ev("""(async () => { window.__waited = []; const text = document.getElementById('rbExpected');
        new MutationObserver(() => __waited.push(text.textContent)).observe(text, { childList: true });
        const bytes = Uint8Array.from(atob('%s'), c => c.charCodeAt(0));
        window.postMessage({ kvot: 'rb-open', name: 'made there.nc', buffer: bytes.buffer }, location.origin); })()""" % base64.b64encode(one).decode())
    await page.until('__atRest(1)', 'the file')
    check('  and what is being opened, once it is sent', await page.ev('[__waited[0], fileOrder, __under(), __seen]'), ['Opening made there.nc…', ['made there.nc'], 'files', 0])
    await page.close()
    page = await browser.page('/rb.html#handoff', before=SEEN)
    await page.ev("window.postMessage({ kvot: 'rb-open', name: 'odd.h5', buffer: new TextEncoder().encode('no file at all').buffer }, location.origin)")
    await page.until("(document.getElementById('failureBanner') || {}).textContent", 'the failure told')
    said = await page.ev("document.querySelector('#failureBanner .failure-banner-text').textContent")
    check('  one that cannot be read is told of with its name and why, and the ways in are back',
          [said.startswith('odd.h5 could not be opened, as another page sent it. '), 'handoff' in said, (await page.ev(WAITS))[:2]], [True, False, BACK])
    await page.close()


# ── its Export menu ──────────────────────────────────────────────────────

PICTURES = ['Copy the chart', 'Save as PNG', 'Save as SVG']
DATA = ['Download the data as CSV', 'Download the data and the chart as Excel']
PAPER = 'Print, or save as PDF…'
WHERE = """(() => { const b = document.getElementById('chartExport'), m = document.querySelector('.rb-tree-menu'), r = b.getBoundingClientRect(), q = m && m.getBoundingClientRect();
  return { open: !!m, says: b.getAttribute('aria-expanded'), under: !!q && q.top >= r.bottom && q.top - r.bottom <= 8, right: q ? Math.abs(q.right - r.right) <= 1 : null,
           inside: !!q && q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight, keys: __keys() }; })()"""


async def of_export(browser, folder):
    print('\nthe Export menu')
    page = await opened(browser, folder, 'one.h5')
    await page.ev("window.__saved = []; window.saveFileAs = (what, name) => { __saved.push(name); }")
    await select(page, 'group', ('/dose/lake', 'one.h5'))
    await page.until('__chart()', 'the chart')
    check('the chart\'s own buttons move the axes and show values: a picture is Export\'s, and none does nothing', await page.ev("[...document.querySelectorAll('#plotlyChart .modebar-btn')].map(b => b.dataset.title)"),
          ['Zoom', 'Pan', 'Zoom in', 'Zoom out', 'Autoscale', 'Show closest data on hover', 'Compare data on hover'])
    names = {'../../etc/passwd': 'etc_passwd', '.hidden': 'hidden', 'å/ä b': 'å_ä_b', '日本 語': '日本_語', 'a:b*c?"<>|': 'a_b_c', 'con\0trol\u202etxt.exe': 'con_trol_txt.exe', 'a.': 'a', '...': 'chart', 'x' * 200: 'x' * 80}
    check('a file is called by what is in it, without what a name cannot have', await page.ev(f"{json.dumps(list(names))}.map(name => fileNameOf([name]))"), list(names.values()))
    check('  of several parts those that there are', await page.ev("[fileNameOf(['C-14', '', 'run 1.2']), fileNameOf(['', null])]"), ['C-14_run_1.2', 'chart'])
    await page.click('#chartExport')
    check('it is under its button, their right edges in line, the keyboard on its first line', await page.ev(WHERE),
          {'open': True, 'says': 'true', 'under': True, 'right': True, 'inside': True, 'keys': 'Copy the chart'})
    check('  what can be made of a chart over time', await page.ev('__menu()'), [*PICTURES, *DATA, 'Python for this chart…', PAPER])
    await page.click('#chartExport')
    check('a second press shuts it, the keyboard on the button', await page.ev(f"(({{ open, says, keys }}) => [open, says, keys])({WHERE})"), [False, 'false', 'chartExport'])
    await page.key('Enter')
    await page.key('ArrowDown')
    check('by the keys: Enter opens it, and ↓ goes down it', await page.ev('__keys()'), 'Save as PNG')
    await page.key('Escape')
    check('  Escape shuts it', await page.ev(f"(({{ open, says, keys }}) => [open, says, keys])({WHERE})"), [False, 'false', 'chartExport'])
    await page.click('#chartExport')
    await page.click("[...document.querySelectorAll('.rb-tree-menu-item')].find(b => b.textContent === 'Download the data as CSV')")
    await page.until('__saved.length > 0', 'the data saved')
    check('a line pressed does what it says, and the menu is away', await page.ev('[__saved, __menu()]'), [['dose_lake_one.csv'], None])
    await page.click('#chartExport')
    await page.click("[...document.querySelectorAll('.rb-tree-menu-item')].find(b => b.textContent === 'Python for this chart…')")
    await page.until("__shown(document.querySelector('#pythonDialog .url-dialog, #pythonDialog > *'))", 'the script')
    await page.key('Escape')
    await page.until("!__shown(document.querySelector('#pythonDialog'))", 'the dialog away')
    check('the keyboard is back on the button from the window that a line opens', await page.ev('__keys()'), 'chartExport')
    await page.click('#chartExport')
    await page.click('#leftPanel h3')
    check('a press elsewhere shuts it', await page.ev(f"(({{ open, says }}) => [open, says])({WHERE})"), [False, 'false'])

    await select(page, 'single', ('/sample', 'one.h5'))
    await page.until("__chart() && __called()[0] === 'sample'", 'the histogram')
    await page.click('#chartExport')
    check('values that are not over time: without the script, and without a chart in the workbook, which Excel cannot draw', await page.ev('__menu()'), [*PICTURES, DATA[0], 'Download the values as Excel', PAPER])
    await page.ev("__saved.length = 0")
    await page.click("[...document.querySelectorAll('.rb-tree-menu-item')].find(b => b.textContent === 'Download the values as Excel')")
    await page.until('__saved.length > 0', 'the workbook')
    check('  the dataset\'s own workbook', await page.ev('__saved'), ['one_sample.xlsx'])
    await page.click('#histModeToggle [data-mode=scatter]')
    await page.until("__chart() && document.getElementById('plotlyChart').data[0].type.startsWith('scatter')", 'the values as points')
    await page.click('#chartExport')
    check('  as points Excel can draw them', (await page.ev('__menu()'))[3:], [*DATA, PAPER])
    await page.key('Escape')
    await select(page, 'multi', ('/sample', 'one.h5'), ('/below', 'one.h5'))
    await page.click('#histModeToggle [data-mode=histogram]')
    await page.until("__chart() && __called()[0] === 'sample, below' && document.getElementById('plotlyChart').data[0].type === 'histogram'", 'two histograms')
    await page.click('#chartExport')
    check('  of several there is no one workbook', (await page.ev('__menu()'))[3:], [DATA[0], PAPER])
    await page.key('Escape')
    check('nothing on the console', page.logs, [])
    await page.close()

    page = await opened(browser, folder, 'one.h5', size=(390, 664), mobile=True)
    await select(page, 'group', ('/dose/lake', 'one.h5'))
    await page.until('__chart()', 'the chart')
    await page.tap('#chartExport')
    await page.until("document.querySelector('.rb-tree-menu')", 'the menu')
    check('on a phone it is within the window', await page.ev(f"(({{ open, inside }}) => [open, inside])({WHERE})"), [True, True])
    await page.key('Escape')
    await page.ev('openPresetManager()')
    await page.until("__shown(document.getElementById('presetPanel'))", 'the axes\' window')
    got = await page.ev("""(() => { const panel = document.getElementById('presetPanel'), of = (sel) => [...panel.querySelectorAll(sel)].filter(__shown).map(e => e.getBoundingClientRect());
      const at = panel.getBoundingClientRect();
      return { inside: at.left >= 0 && at.right <= innerWidth && at.bottom <= innerHeight, wide: panel.querySelector('.preset-panel-body').scrollWidth - panel.querySelector('.preset-panel-body').clientWidth,
        narrowest: Math.round(Math.min(...of('input, select').map(r => r.width))), lowest: Math.min(...of('.preset-btn, .preset-act, input, select').map(r => Math.round(r.height))), fields: of('input, select').length }; })()""")
    check('the axes\' window there: within it too, its fields wide enough for a number, nothing too low for a finger',
          [got['inside'], got['wide'], got['narrowest'] >= 88, got['lowest'] >= 30, got['fields'] >= 11], [True, 0, True, True, True])
    await page.close()


async def main():
    asked = sys.argv[1:] or PARTS
    unknown = [part for part in asked if part not in PARTS]
    if unknown:
        sys.exit(f'no part called {unknown[0]}: the parts are {", ".join(PARTS)}')
    with tempfile.TemporaryDirectory() as folder:
        files_of(folder)
        async with Browser() as browser:
            for part, run in (('start', of_start), ('coming', of_coming), ('nothing', of_nothing), ('head', of_head), ('export', of_export)):
                if part in asked:
                    await run(browser, folder)
    return report()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))

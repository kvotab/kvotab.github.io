"""The page's help (rb-help.js, and #rbHelpText in rb.html): its parts, its
search, what is at its foot, and that its text holds.

    python3 resources/tests/serve.py 8893          (from the root of the site)
    Chrome with --remote-debugging-port=9493, headless and --mute-audio
    RB_TEST_HTTP=8893 RB_TEST_CDP=9493 python3 rb/tests/test-help.py [part …]

The parts:
    parts     the list of them at the top, and where the keyboard goes
    search    the lines that have the words, marked in them; none; Escape
    foot      a problem reported, the page's version, the way to Privacy
    text      what it says of the page is so where that can be looked up: the
              names on the page's buttons, its numbers, its keys; it tells of
              the page as it is, and names Ecolego only where files are opened

Where the panel lies, and that the page works under it: test-layout.py. The
(i) of a chart, which opens it at a part: test-start.py.
"""
import asyncio
import json
import re
import sys

from page import SHIFT, Browser, check, report

PARTS = ('parts', 'search', 'foot', 'text')

TOPICS = ['Getting started', 'The files that are open', 'The kinds of file', 'The tree, the selection and the search', 'A chart over time', 'Charts of other values',
          'Arrays, units and dates', 'The table of values', 'Saving and copying', 'Without a network, and as an app', 'Keyboard', 'When something goes wrong']

WITHIN = r"""
window.__shown = (e) => !!e && e.getClientRects().length > 0 && e.checkVisibility();
window.__text = (e) => (__shown(e) ? e.textContent.replace(/\s+/g, ' ').trim() : '');
window.__panel = () => document.getElementById('rbHelpPanel');
window.__in = (sel) => [...__panel().querySelectorAll(sel)].filter(__shown).map(__text);
/* What has the keyboard, and where in the panel's text it is: 0 at the top of what is in sight */
window.__keys = () => { const e = document.activeElement; return !e || e === document.body ? 'nothing' : e.id || e.className || __text(e); };
window.__from = (e) => Math.round(e.getBoundingClientRect().top - __panel().querySelector('.rb-help-body').getBoundingClientRect().top);
"""


async def opened(browser, before='', **how):
    page = await browser.page('/rb.html', before=WITHIN + before, **how)
    await page.click('#rbHelp')
    await page.until('__shown(__panel())', 'the help')
    return page


async def of_parts(browser):
    print('\nits parts')
    page = await opened(browser)
    check('each has a line in the list at the top', [await page.ev("__in('.help-topic h4')"), await page.ev("__in('.rb-help-parts button')")], [TOPICS, TOPICS])
    for name in ('The kinds of file', 'Saving and copying', 'Getting started'):
        await page.ev("__panel().querySelector('.rb-help-body').scrollTop = 0")
        await page.click(f"[...document.querySelectorAll('.rb-help-parts button')].find(b => b.textContent === {json.dumps(name)})")
        got = await page.ev("[__text(document.activeElement), __from(document.activeElement)]")
        # (the first ones are in sight before the text has been scrolled as far as it goes, and stay where they are)
        check(f'  a press goes to it: {name}', [got[0], 0 <= got[1] <= 40], [name, True])
    said = await page.ev("__panel().querySelector('.rb-help-body').scrollTop = 0; openHelpAt('nothing of the kind', null); 'done'")
    check('a part that is not there is the start of it', [said, await page.ev("[__shown(__panel()), __panel().querySelector('.rb-help-body').scrollTop]")], ['done', [True, 0]])
    check('nothing on the console', page.logs, [])
    await page.close()


async def of_search(browser):
    print('\nits search')
    page = await opened(browser)
    lines = "__in('.help-topic :is(li, .help-topic > p, tr:has(> td))')"
    everything = await page.ev(f'{lines}.length')
    field = '.rb-help-search'
    await page.click(field)
    found = f"[{lines}, __in('h4'), __text(document.querySelector('.rb-help-none')), __in('.rb-help-parts').length]"
    await page.type('decimal comma will do')
    got = await page.ev(found)
    check('a line that has the words, under its heading, and no list of the parts', [[t[:20] for t in got[0]], got[1:]], [['The axes’ window, ope'[:20]], [['A chart over time'], '1 line has these words.', 0]])
    await page.key('Escape')
    await page.type('decimal comma')
    got = await page.ev(found)
    check('two that have them, each under its own', [[t[:20] for t in got[0]], got[1:]], [['A table in text (.csv'[:20], 'The axes’ window, ope'[:20]], [['The kinds of file', 'A chart over time'], '2 lines have these words.', 0]])
    marks = "(() => { const h = CSS.highlights.get('rb-help-found'); return h ? [...h].map(r => r.startContainer.nodeValue.slice(r.startOffset, r.endOffset).toLowerCase()) : null; })()"
    check('  the words marked in it', sorted(set(await page.ev(marks) or [])), ['comma', 'decimal'])
    await page.key('Escape')
    check('Escape empties the search first', await page.ev(f"[document.querySelector('{field}').value, {lines}.length, __in('.rb-help-parts').length, __shown(__panel()), {marks}]"), ['', everything, 1, True, None])
    await page.type('KEYBOARD')
    check('the name of a part has all of its lines, however it is written', [name in await page.ev("__in('h4')") for name in ('Keyboard', 'Getting started')], [True, False])
    keys = await page.ev("[...document.querySelectorAll('[data-topic=keys] tr')].filter(__shown).length === document.querySelectorAll('[data-topic=keys] tr').length")
    check('  the table of the keys with its headings', keys)
    await page.key('Escape')
    await page.type('Home Page')
    check('in the table of the keys a line stands under what it is about', await page.ev("[...document.querySelectorAll('[data-topic=keys] tr')].filter(__shown).map(r => __text(r).slice(0, 11))"), ['In the tree', '↑ ↓from row'])
    await page.key('Escape')
    await page.type('zzz')
    check('words it has not', await page.ev(f"[{lines}.length, __in('h4').length, __text(document.querySelector('.rb-help-none')), document.querySelector('.rb-help-none').getAttribute('role')]"), [0, 0, 'Nothing in the help has these words.', 'status'])
    await page.click('.rb-help-close')
    await page.click('#rbHelp')
    check('opened again it is whole', await page.ev(f"[document.querySelector('{field}').value, {lines}.length, __in('.rb-help-parts').length]"), ['', everything, 1])
    await page.key('Escape')
    check('Escape with nothing searched for closes it', await page.ev('[__shown(__panel()), __keys()]'), [False, 'rbHelp'])
    check('nothing on the console', page.logs, [])
    await page.close()

    page = await opened(browser, size=(390, 664), mobile=True)
    check('on a phone the search is in letters that it does not zoom in on, and the panel no wider than the window', await page.ev(
        "[getComputedStyle(document.querySelector('.rb-help-search')).fontSize, __panel().getBoundingClientRect().width <= innerWidth, [...__panel().querySelectorAll('.rb-help-body *')].filter(__shown).every(e => e.getBoundingClientRect().right <= innerWidth + 1)]"),
        ['16px', True, True])
    await page.close()


async def of_foot(browser):
    print('\nat its foot')
    page = await opened(browser)
    newest = max(re.findall(r'v=(\d{8})', ' '.join(await page.ev("[...document.scripts].map(s => s.src)"))))
    check('the version is the day the newest of the scripts is from', await page.ev("__in('.rb-help-foot span')"), [f'Version {newest[:4]}-{newest[4:6]}-{newest[6:]}'])
    check('  and the way to Privacy, which is there', await page.ev("(async () => { const a = __panel().querySelector('.rb-help-foot a'); return [a.textContent, (await fetch(a.href)).ok]; })()"), ['Privacy', True])
    await page.click('.rb-help-foot button')
    await page.until("__shown(document.querySelector('#messagesDialog textarea'))", 'the report')
    check('Report a problem has its report written', (await page.ev("document.querySelector('#messagesDialog textarea').value")).startswith('What I did, and what happened:'))
    await page.key('Escape')
    await page.until("!__shown(document.querySelector('#messagesDialog textarea'))", 'the report away')
    check('  and once that is away the help is there still, the keyboard on the button', await page.ev("[__shown(__panel()), __text(document.activeElement)]"), [True, 'Report a problem'])
    check('nothing on the console', page.logs, [])
    await page.close()


async def of_text(browser):
    print('\nwhat it says')
    page = await opened(browser)
    text = await page.ev("Object.fromEntries([...document.querySelectorAll('#rbHelpPanel .help-topic')].map(t => [t.dataset.topic, t.textContent.replace(/\\s+/g, ' ')]))")
    whole = ' '.join(text.values()) + ' ' + await page.ev("document.getElementById('rbStart').textContent.replace(/\\s+/g, ' ')")
    history = re.findall(r'[^.]*\b(?:no longer|used to|any ?more|previously|formerly|from now on|earlier versions?|in the past|has been (?:added|improved)|new in)\b[^.]*\.', whole, re.I)
    check('of the page as it is, and nothing of how it was', history, [])
    check('  Ecolego only where the kinds of file are', [name for name, said in text.items() if 'Ecolego' in said], ['kinds'])
    check('  nothing of the package in VS Code', [len(await page.ev("[...document.querySelectorAll('#rbHelpPanel .rb-vscode-only')]")), 'Explorer' in ' '.join(text.values())], [0, False])
    check('every part that a button opens it at is there', await page.ev("[...new Set([...document.querySelectorAll('[data-on-click=openHelpAt]')].map(b => b.dataset.topic))].concat(['charts', 'values-charts']).filter(t => !document.querySelector(`#rbHelpPanel .help-topic[data-topic=\"${t}\"]`))"), [])

    # The words in <strong> and <em> that are names of something on the page: each is written there as it is here
    named = {'Total': 'showTotalLabel', 'Max': 'showMaxLabel', 'Ratio': 'showRatioLabel', 'CI': 'showCILabel', 'SEM': 'showSDOMLabel', 'Iteration': 'showIterLabel', 'Dynamic legend': None, 'Same chart': 'overlayGroupsLabel',
             'View': None, 'Table': 'linesTableBtn', 'Export': 'chartExport', 'Statistics': 'histStatsLabel', 'PDF': 'histPdfLabel', 'X axis': 'histXLabel', 'Histogram': None, 'Scatter': None, 'Line': None, 'Heatmap': None, 'Report a problem': None}
    said = await page.ev("[...new Set([...document.querySelectorAll('#rbHelpPanel :is(strong, em)')].map(e => e.textContent))]")
    there = await page.ev("[...document.querySelectorAll('button, label, summary')].map(e => e.textContent.replace(/\\s+/g, ' ').trim())")
    for name, at in named.items():
        if name not in said:
            check(f'the help has {name}', False)
        elif at:
            if not (await page.ev(f"document.getElementById({json.dumps(at)}).textContent.replace(/\\s+/g, ' ').trim()")).startswith(name):
                check(f'{name} is called so on the page', False)
        elif not any(t.startswith(name) for t in there):
            check(f'{name} is called so on the page', False)
    check('what it names is called so on the page', True)
    menu = await page.ev("[...document.querySelectorAll('#rbOpenMenu .rb-menu-item')].map(b => b.textContent)")
    check('the menus have what it says they have', [await page.ev("typeof showNothingSelected"), 'From a URL…' in menu, 'Sample data…' in menu], ['function', True, True])

    facts = await page.ev("({ lazy: RB_LAZY_MIN_BYTES / 1048576, draws: RB_SAMPLE_DEFAULT, stats: [...new Set(STATISTICS_ROWS.map(r => r[1]))] })") if await page.ev("typeof STATISTICS_ROWS !== 'undefined'") else await page.ev("({ lazy: RB_LAZY_MIN_BYTES / 1048576, draws: RB_SAMPLE_DEFAULT })")
    check('from 256 MB a file is read a piece at a time, and 1,000 values are drawn', [f"from {facts['lazy']:.0f} MB" in text['files'], f"{facts['draws']:,} or as many" in text['tree']], [True, True])
    endings = await page.ev("document.getElementById('fileInput').accept.split(',')")
    check('the endings it names are ones that open', [e for e in re.findall(r'\.\w+', ' '.join(await page.ev("[...document.querySelectorAll('#rbHelpPanel [data-topic=kinds] code')].map(c => c.textContent).filter(t => /^\\.\\w+$/.test(t))"))) if e not in endings], [])

    print('\nits keys')
    mac = await page.ev('MAC_KEYS')
    await page.close()
    for platform, ctrl, alt in (('MacIntel', '⌘', '⌥'), ('Win32', 'Ctrl', 'Alt')):
        page = await opened(browser, before=f"\nObject.defineProperty(Navigator.prototype, 'platform', {{ get: () => '{platform}' }});")
        names = await page.ev("[...new Set([...document.querySelectorAll('#rbHelpPanel kbd[data-mac]')].map(k => k.textContent))].sort()")
        check(f'{platform}: named as they are on its keyboard', names, sorted([ctrl, alt]))
        await page.close()

    # What the table says of the keys, tried one by one where another test has not (test-keys.py has the tree's and the table's)
    page = await browser.page('/rb.html', before=WITHIN)
    await page.ev('waitForH5Wasm().then(() => true)')
    await page.ev('openExample().then(() => true)')
    await page.until("currentChartData && fileOrder.length === 2", 'the example')
    await page.ev("document.activeElement.blur()")
    await page.key('/')
    check('/ goes to the search', await page.ev('__keys()'), 'treeSearch')
    await page.type('Ra-226')
    await page.until("[...document.querySelectorAll('#tree .tree-item')].filter(__shown).some(r => /Ra-226$/.test(r.dataset.path || ''))", 'it is found')
    await page.key('ArrowDown')
    check('  ↓ there to the tree', await page.ev('__keys()'), 'tree')
    await page.ev("document.getElementById('treeSearch').focus()")
    await page.key('Escape')
    check('  Esc empties it', await page.ev("document.getElementById('treeSearch').value"), '')
    check('nothing on the console', page.logs, [])
    await page.close()
    assert mac in (True, False) and SHIFT


async def main():
    asked = sys.argv[1:] or PARTS
    unknown = [part for part in asked if part not in PARTS]
    if unknown:
        sys.exit(f'no part called {unknown[0]}: the parts are {", ".join(PARTS)}')
    async with Browser() as browser:
        for part, run in (('parts', of_parts), ('search', of_search), ('foot', of_foot), ('text', of_text)):
            if part in asked:
                await run(browser)
    return report()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))

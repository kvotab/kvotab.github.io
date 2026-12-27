#!/usr/bin/env python3
"""ensdf.html in a real browser: what the page does whichever nuclide it has
on show. What it saves, copies and prints; its Help; what it says when
something does not come; its addresses; and its use without a mouse, or
without seeing it.

  files      what each Save menu offers, and the files: a picture that is the
             same in either theme, with its typeface, a heading and its source
             in it, and as PNG; a workbook whose numbers are numbers; what a
             CSV file says of itself; and a workbook that cannot be made
  copied     a link, a table and a picture on the clipboard, and what is said
             where the browser does not let the page copy
  paper      the page printed: its heading, its drawings whole, its lists at
             their full length, nothing that can only be pressed; and the page
             as it was, afterwards
  help       searched, by a nuclide's other spellings too; opened at a subject
             from its contents, from an (i) and from an address
  report     the report of a problem: what the page has told, and where it was
  waiting    a file that has no answer, one that fails, one of the page's own
             that is missing, and the connection back again
  address    what an address brings, for that visit alone; a nuclide and a
             database that are not there; and a link that is sent on
  keys       without a mouse: past the toolbar, along the tabs, and the one-key
             commands with their switch
  marks      whatever has the keyboard is seen to have it, in either theme
  led        every button pressed: none leaves the keyboard nowhere, though
             what was pressed is drawn again, or gone with its view
  fields     what cannot be read is said beside the field, and the field says so
  named      every control has a name, every table and heading its place

Each part runs in a tab of its own. Start the server and the browser as in
../../rb/tests/README.md, then

    python3 ensdf/tests/test-ui-page.py                 every part
    python3 ensdf/tests/test-ui-page.py help keys       the parts named
    python3 ensdf/tests/test-ui-page.py --jobs 5        side by side

`files` takes the workbook's zip library from cdnjs.cloudflare.com, as the page
does. Exit status is 0 when every check passes.
"""
import asyncio
import base64
import html
import io
import json
import re
import struct
import urllib.parse
import xml.etree.ElementTree as ET
import zipfile

from cdp import BASE, COLOURS, Sheet, check, contrast, fixture_zip_b64, open_zip, run_parts, say, tab

SVG = '{http://www.w3.org/2000/svg}'
# What the page says in its message, for as long as it is shown.
MESSAGE = "((b) => (b && b.classList.contains('show') ? b.querySelector('.failure-banner-text').textContent : ''))(document.getElementById('failureBanner'))"


async def shown(page, what):
    """What the page has drawn for a view or a tab is there."""
    ready = {
        'chart': "ENSDFPage.state.view === 'chart'",
        'chain': "!!document.querySelector('#nzViewChain svg .nz-node')",
        'scheme': "!!document.querySelector('#nzViewScheme svg text')",
        'found': "!!document.querySelector('#nzLinesTable tbody tr')",
        'levels': "!!document.querySelector('#nzLevelsList tr')",
        'radiation': "!!document.querySelector('#nzRadChart svg')",
        'datasets': "!!document.querySelector('.nz-sets tr')",
        'inventory': "!!document.querySelector('#nzInvChart svg')",
        'nuclide': "!!document.querySelector('#nzPaneNuclide h3')",
        'trends': "!!document.querySelector('#nzTrendChart svg .nz-trend-mark')",
        'help': "ENSDFPage.state.tab === 'help'",
    }[what]
    await page.need(ready, f'{what} drawn')


# ---------------------------------------------------------------------------
def picture(text):
    """An SVG file: its size, all of its text, what it takes from elsewhere, and its typefaces."""
    root = ET.fromstring(text)
    style = ''.join(e.text or '' for e in root.iter(f'{SVG}style'))
    words = [''.join(e.itertext()) for e in root.iter(f'{SVG}text')]
    elsewhere = re.findall(r'(?:href|src)="(?!#)([^"]+)|url\((?!data:|#|&quot;#)([^)]*)', text)
    return {'width': float(root.get('width')), 'height': float(root.get('height')), 'words': words, 'elsewhere': elsewhere, 'faces': re.findall(r'font-weight:(\d+);src:url\(data:font/woff2', style)}


def workbook(data):
    """An .xlsx: its sheets, {name: [row: {column: (kind, value)}]}, kind n for a number, and whether anything in it is a formula."""
    z = zipfile.ZipFile(io.BytesIO(data))
    ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    rel = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
    shared = []
    if 'xl/sharedStrings.xml' in z.namelist():
        shared = [''.join(t.text or '' for t in si.iter(f'{{{ns["m"]}}}t')) for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', ns)]
    targets = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    out, formulas = {}, 0
    for sheet in ET.fromstring(z.read('xl/workbook.xml')).find('m:sheets', ns):
        path = targets[sheet.get(rel)].lstrip('/')
        doc = ET.fromstring(z.read(path if path.startswith('xl/') else f'xl/{path}'))
        formulas += len(list(doc.iter(f'{{{ns["m"]}}}f')))
        rows = []
        for r in doc.iter(f'{{{ns["m"]}}}row'):
            cells = {}
            for c in r.findall('m:c', ns):
                v, col = c.find('m:v', ns), re.match(r'[A-Z]+', c.get('r')).group()
                if c.get('t') == 's':
                    cells[col] = ('s', shared[int(v.text)])
                elif c.get('t') == 'inlineStr':
                    cells[col] = ('s', ''.join(t.text or '' for t in c.iter(f'{{{ns["m"]}}}t')))
                elif v is not None:
                    cells[col] = ('n', float(v.text))
            rows.append(cells)
        out[sheet.get('name')] = rows
    return out, formulas


async def part_files():
    pictures = {}
    for theme in ('light', 'dark'):
        async with tab(theme) as page:
            await page.goto(BASE + '#226Ra;view=chain;tab=radiation')
            await shown(page, 'chain')
            await shown(page, 'radiation')
            if theme == 'light':
                menus = dict(await page.js("""[...document.querySelectorAll('[data-save]')].map((el) => [el.dataset.save, [...el.querySelectorAll('[role="menuitem"]')].map((b) => b.dataset.how)])"""))
                table, rest = ['xlsx', 'csv', 'copyTable'], ['link', 'print']
                drawn = ['png', 'svg', 'copyPicture']
                check('every Save menu offers the same in the same order: the picture where there is one, the table, a link and the paper', menus,
                      {**{k: drawn + table + rest for k in ('chart', 'chain', 'scheme', 'radiation', 'inventory', 'trends')}, **{k: table + rest for k in ('found', 'nuclide', 'levels', 'datasets')}})
                check('... and only the part on show has one', await page.js("[...document.querySelectorAll('[data-save]')].filter((el) => el.getClientRects().length).map((el) => el.dataset.save)"), ['chain', 'radiation'])
                n = await page.ev('window.__saved.length')
                await page.click('[data-save="chain"] .nz-pop-btn')
                await page.need("!!document.querySelector('#nzPops [role=menu]')", 'the menu')
                seen = []
                for key in ('ArrowDown', 'ArrowUp', 'ArrowUp', 'Escape'):
                    seen.append(await page.js("[document.activeElement.dataset.how || '', !!document.querySelector('#nzPops [role=menu]')]"))
                    await page.key(key)
                seen.append(await page.js("[document.activeElement.matches('[data-save=\"chain\"] .nz-pop-btn'), document.activeElement.getAttribute('aria-expanded'), !!document.querySelector('#nzPops [role=menu]')]"))
                check('a menu opens with the keyboard on its first choice, the arrows go round it, and Escape gives the keyboard back to its button',
                      (seen, await page.ev('window.__saved.length') - n), ([['png', True], ['svg', True], ['png', True], ['print', True], [True, 'false', False]], 0))
            got = {'chain': await page.save('chain', 'svg'), 'radiation': await page.save('radiation', 'svg')}
            await page.click('#nzTabs [data-tab="inventory"]')
            await shown(page, 'inventory')
            got['inventory'] = await page.save('inventory', 'svg')
            await page.click('#nzTabs [data-tab="trends"]')
            await shown(page, 'trends')
            got['trends'] = await page.save('trends', 'svg')
            await page.click('#nzViews [data-view="scheme"]')
            await shown(page, 'scheme')
            got['scheme'] = await page.save('scheme', 'svg')
            await page.click('#nzViews [data-view="chart"]')
            await page.ev('window.__frames(3).then(() => 1)')
            got['chart'] = await page.save('chart', 'svg')
            pictures[theme] = got
            if theme == 'dark':
                await page.save('chart', 'png')
                size = struct.unpack('>II', (await page.saved_bytes('chart-of-nuclides-261207.png'))[16:24])
                p = picture(got['chart']['text'])
                check('the PNG is the same picture with three dots to each of its pixels', size, (round(3 * p['width']), round(3 * p['height'])))
            check(f'files, {theme}: no error reached the console', page.errors, [])
    names = {k: f['name'] for k, f in pictures['light'].items()}
    check('the pictures are called after what is in them', names, {'chain': 'decay-chain-226Ra.svg', 'radiation': 'ensdf-261207-226Ra-gamma.svg', 'inventory': 'inventory-226Ra-Bq.svg', 'trends': 'ensdf-261207-Ra-isotopes-half-life.svg', 'scheme': 'decay-scheme-226Ra.svg', 'chart': 'chart-of-nuclides-261207.svg'})
    # The name that a clip has within its file is drawn by lot.
    same = {t: {k: re.sub(r'nzInvClip\w+', 'nzInvClip', f['text']) for k, f in got.items()} for t, got in pictures.items()}
    check('... and are the same in the dark theme as in the light', [k for k in names if same['light'][k] != same['dark'][k]], [])
    p = {k: picture(f['text']) for k, f in pictures['light'].items()}
    check('... each begins with what it is of, and ends with the release and the page it is from', {k: (v['words'][0], v['words'][-1]) for k, v in p.items()},
          lambda w: all(re.search('226Ra|radium|Chart of nuclides', a) and b == 'ENSDF 2026-12-07 · kvotab.se/ensdf.html' for a, b in w.values()))
    check('... and has its typeface in it, and nothing that is fetched from elsewhere', {k: ('400' in v['faces'], v['elsewhere']) for k, v in p.items()}, {k: (True, []) for k in p})

    # A workbook, and the same table as text.
    async with tab() as page:
        await page.goto(BASE + '#60Ni;tab=levels')
        await shown(page, 'levels')
        await page.save('levels', 'xlsx')
        sheets, formulas = workbook(await page.saved_bytes('ensdf-261207-60Ni-levels.xlsx'))
        first, about = (list(sheets)[i] for i in (0, -1))
        rows = sheets[first]
        head = [v for k, v in rows[0].values()]
        column = {v: c for c, (k, v) in reversed(rows[0].items())}
        csv = Sheet((await page.save('levels', 'csv'))['text'])
        energy = column[csv.head[0]]
        numbers = [r[energy] for r in rows[1:] if energy in r]
        check('a workbook has the tables on sheets of their own, and last what they are of', (list(sheets), about, formulas), lambda v: len(v[0]) >= 2 and v[1] == 'About' and v[2] == 0)
        check('... its first sheet has the rows of the CSV file', (len(rows) - 1, head), (len(csv.rows), csv.head))
        check('... an energy that the file has as text is a number there', (len(numbers), {k for k, v in numbers}, numbers[1][1]), (len(csv.rows), {'n'}, 1332.514))
        check('... and a spin a text, 2+ no formula', rows[2][column['J pi']], ('s', '2+'))
        said = {r['A'][1]: r.get('B', ('', ''))[1] for r in sheets[about] if 'A' in r}
        check('both say what they are of, which release it is from, and when and by what they were made', (said.get('Database'), csv.about.get('Database'), csv.title in said, csv.about['Made']),
              lambda v: v[:3] == ('ENSDF 2026-12-07', 'ENSDF 2026-12-07', True) and re.fullmatch(r'20\d\d-\d\d-\d\d \d\d:\d\d UTC, by https://kvotab\.se/ensdf\.html', v[3]))
        check('files, a workbook: no error reached the console', page.errors, [])

    # The workbook's library does not come.
    async with tab() as page:
        await page.goto(BASE + '#60Ni;tab=levels')
        await shown(page, 'levels')
        if not await page.holds():
            return
        await page.block('*jszip*')
        await page.save('levels', 'xlsx', pressed=True)
        await page.need(f"({MESSAGE}).includes('workbook')", 'what is said of the workbook')
        check('where its library does not come, no file is saved, and the CSV file is pointed to', (await page.ev(MESSAGE), await page.ev('window.__saved.length')),
              lambda v: v[0].startswith('The workbook could not be made. The CSV file has the same table.') and v[1] == 0)
        await page.block()
        f = await page.save('levels', 'xlsx')
        check('... and once it does, the same press makes it', (f['name'], f['size'] > 5000), ('ensdf-261207-60Ni-levels.xlsx', True))


# ---------------------------------------------------------------------------
# The clipboard of a browser under test is not the reader's: what is copied is kept instead.
CLIPBOARD = """(() => { window.__clips = []; window.__refuse = false;
  const no = () => new DOMException('Write permission denied.', 'NotAllowedError');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    writeText: async (t) => { if (window.__refuse) throw no(); window.__clips.push({ 'text/plain': t }); },
    write: async (items) => { if (window.__refuse) throw no(); const o = {};
      for (const it of items) for (const type of it.types) { const b = await it.getType(type); o[type] = type.startsWith('text/') ? await b.text() : [b.type, b.size]; }
      window.__clips.push(o); } } }); })()"""


async def part_copied():
    async with tab() as page:
        await page.goto(BASE + '#60Co;view=chain;tab=levels')
        await shown(page, 'chain')
        await shown(page, 'levels')
        await page.ev(CLIPBOARD)

        async def copied(press, nothing=False):
            n = await page.ev('window.__clips.length')
            await page.ev('hideFailureBanner(); 1')
            await press()
            await page.need(f"({MESSAGE}).length > 0", 'what is said of the copy')
            return (None if nothing else await page.js(f'window.__clips[{n}] || null'), await page.ev(MESSAGE))

        clip, said = await copied(lambda: page.click('#nzBar [data-on-click="nz:copyLink"]'))
        check('Copy link copies the address of what is on show, with its database', (clip, said), ({'text/plain': f'{BASE}#60Co;db=261207;view=chain;tab=levels'}, 'The link is copied.'))
        clip, said = await copied(lambda: page.save('chain', 'copyTable', pressed=True))
        lines = clip['text/plain'].split('\n')
        cells = [[html.unescape(c) for c in re.findall(r'<t[dh]>(.*?)</t[dh]>', r)] for r in re.findall(r'<tr>(.*?)</tr>', clip['text/html'])]
        check('a table is copied as text set apart by tabs, and as a table, each with its headings', (said, lines[0].split('\t')[:2], [r.split('\t') for r in lines] == cells, len(cells)),
              lambda v: v[0] == 'The table is copied.' and v[1] == cells[0][:2] and v[2] and v[3] == 3)
        clip, said = await copied(lambda: page.save('chain', 'copyPicture', pressed=True))
        check('a picture as PNG', (list(clip), clip['image/png'][0], clip['image/png'][1] > 5000, said), (['image/png'], 'image/png', True, 'The picture is copied.'))
        clip, said = await copied(lambda: page.save('levels', 'copyTable', pressed=True))
        rows = [r.split('\t') for r in clip['text/plain'].split('\n')]
        check('the levels all of them, though the tab shows the first, and each γ ray under its level', (len(rows) > 300, rows[2][0], rows[3][0], rows[3][9], said), (True, '58.59', '58.59', '58.603', 'The table is copied.'))

        await page.ev('window.__refuse = true; 1')
        told = [(await copied(press, True))[1] for press in (lambda: page.click('#nzBar [data-on-click="nz:copyLink"]'), lambda: page.save('chain', 'copyTable', pressed=True), lambda: page.save('chain', 'copyPicture', pressed=True))]
        no = 'The browser did not let the page copy. '
        check('where the browser does not let it copy, it says so and what to do instead: the link is there to be marked',
              told, [f'{no}The link is {BASE}#60Co;db=261207;view=chain;tab=levels', f'{no}Save it as a CSV file instead.', f'{no}Save it as a PNG file instead.'])
        check('copied: no error reached the console', page.errors, [])


# ---------------------------------------------------------------------------
# The page as it is while it is printed: read after its own answer to `beforeprint`.
PAPER = """(() => { const nz = document.getElementById('nz'), head = document.getElementById('nzPrintHead');
  const seen = (e) => e.getClientRects().length > 0;
  /* What a drawing has beyond its frame is not drawn: the frame is measured. */
  const wide = Math.max(...[...nz.querySelectorAll('*')].filter((e) => seen(e) && !(e.parentElement instanceof SVGElement)).map((e) => e.getBoundingClientRect().right));
  return { what: nz.dataset.print, h1: head.querySelector('h1').innerHTML, line: head.querySelector('p').textContent,
    panes: [...nz.querySelectorAll('.nz-view, .nz-pane')].filter(seen).map((e) => e.dataset.viewpane || e.dataset.pane),
    drawings: [...nz.querySelectorAll('div.nz-paper > svg')].filter(seen).map((s) => { const r = s.getBoundingClientRect(); return [Math.round(r.width) > 200, r.height <= 235 * 96 / 25.4 + 1]; }),
    grounds: [...new Set([...nz.querySelectorAll('div.nz-paper > svg')].filter(seen).map((s) => getComputedStyle(s.querySelector('rect')).fill))],
    pressed: [...nz.querySelectorAll('button, select, input, canvas')].filter((e) => seen(e) && !e.matches('.nz-nuc, .nz-link, .nz-inv-in input, .nz-inv-in select')).map((e) => (e.getAttribute('aria-label') || e.textContent || e.id).trim().slice(0, 40)),
    header: [...document.querySelectorAll('body > *')].filter((e) => seen(e) && !e.matches('.nz-content')).map((e) => e.tagName + '.' + e.className),
    over: Math.round(wide - document.documentElement.clientWidth), ground: getComputedStyle(document.body).backgroundColor, ink: getComputedStyle(nz).color,
    rows: nz.querySelectorAll('.nz-pane:not([hidden]) tbody tr').length }; })()"""
AFTER = "[document.querySelectorAll('.nz-paper, .nz-papered, .nz-paper-whole').length, document.getElementById('nz').dataset.print || null]"
A4 = 703   # px: the width of an A4 sheet between the margins


async def part_paper():
    async with tab('dark') as page:
        await page.goto(BASE + '#226Ra;tab=radiation')
        await shown(page, 'radiation')
        # The print box of a browser under test is not opened: the page is told of it, and seen as paper sees it.
        await page.ev("window.__printed = 0; window.print = () => { window.__printed += 1; window.dispatchEvent(new Event('beforeprint')); }; 1")

        async def paper(press=None):
            if press:
                n = await page.ev('window.__printed')
                await press()
                await page.need('window.__printed', 'the print box', n + 1)
            else:
                await page.ev("window.dispatchEvent(new Event('beforeprint')); 1")
            await page.call('Emulation.setEmulatedMedia', {'media': 'print'})
            await page.size(A4, 1000, False)
            got = await page.js(PAPER)
            await page.call('Emulation.setEmulatedMedia', {'media': ''})
            await page.size(1280, 900)
            await page.ev("window.dispatchEvent(new Event('afterprint')); 1")
            return got

        def fine(p):
            """Nothing of the site about it, nothing on it to press, nothing over its edge, dark on white in either theme."""
            return (p['header'], p['pressed'], p['over'] <= 0, p['ground'], p['ink'], [g for g in p['grounds'] if g != p['ground']])
        FINE = ([], [], True, 'rgb(255, 255, 255)', 'rgb(22, 27, 34)', [])

        p = await paper()
        check('the browser’s own Print has the view and the open tab, one after the other', (p['what'], p['panes']), ('both', ['chart', 'radiation']))
        check('... under a heading that says what is printed, from which release, when, and at what address', (p['h1'], p['line']),
              lambda v: v[0] == '<sup>226</sup>Ra on the chart of nuclides' and re.fullmatch(r'ENSDF 2026-12-07 · 20\d\d-\d\d-\d\d \d\d:\d\d UTC · ' + re.escape(f'{BASE}#226Ra;db=261207;tab=radiation'), v[1]))
        check('... with the chart and the radiation drawn for the paper, neither higher than a sheet', p['drawings'], [[True, True]] * 2)
        check('... in the light theme’s colours, nothing on it that can only be pressed, nothing over its edge', fine(p), FINE)
        check('... and afterwards the page is as it was', await page.js(AFTER), [0, None])

        p = await paper(lambda: page.save('radiation', 'print', pressed=True))
        check('Print… of a tab has that tab alone', (p['what'], p['panes'], p['h1'], fine(p)), ('panel', ['radiation'], 'Radiation of <sup>226</sup>Ra', FINE))
        await page.click('#nzViews [data-view="chain"]')
        await shown(page, 'chain')
        p = await paper(lambda: page.save('chain', 'print', pressed=True))
        check('Print… of a view has that view alone, its drawing whole', (p['what'], p['panes'], p['h1'], p['drawings'], fine(p)), ('view', ['chain'], 'Decay chain of <sup>226</sup>Ra', [[True, True]], FINE))
        await page.click('#nzTabs [data-tab="inventory"]')
        await shown(page, 'inventory')
        await page.click('#nzViews [data-view="scheme"]')
        await shown(page, 'scheme')
        p = await paper()
        check('the decay scheme and the inventory, with its amounts as they stand', (p['panes'], len(p['drawings']), p['rows'] > 5, fine(p)), (['scheme', 'inventory'], 2, True, FINE))
        await page.click('#nzTabs [data-tab="nuclide"]')
        p = await paper()
        check('the nuclide', (p['panes'], fine(p)), (['scheme', 'nuclide'], FINE))
        await page.click('#nzTabs [data-tab="datasets"]')
        await shown(page, 'datasets')
        p = await paper(lambda: page.save('datasets', 'print', pressed=True))
        check('its data sets', (p['h1'], fine(p)), ('Data sets of <sup>226</sup>Ra', FINE))
        await page.click('#nzTabs [data-tab="trends"]')
        await page.choose('#nzTrendWhat', 's2n')
        await shown(page, 'trends')
        p = await paper(lambda: page.save('trends', 'print', pressed=True))
        check('a quantity from nuclide to nuclide, drawn and in its table', (p['h1'], p['panes'], p['drawings'], p['rows'] > 30, fine(p)), ('S(2n) along the isotopes of radium (Z = 88)', ['trends'], [[True, True]], True, FINE))

        await page.click('#nzTabs [data-tab="help"]')
        p = await paper()
        topics = await page.ev("document.querySelectorAll('#nzHelpText .nz-topic').length")
        check('with the Help open, the Help is printed by itself', (p['what'], p['panes'], p['h1'].endswith(': Help'), topics, fine(p)), ('help', ['help'], True, 21, FINE))
        check('paper: no error reached the console', page.errors, [])

    # The sheets that come out of the printer.
    async with tab() as page:
        async def sheets(address, what):
            await page.goto(BASE + address)
            await shown(page, what)
            r = await page.call('Page.printToPDF', {'preferCSSPageSize': True, 'printBackground': False, 'transferMode': 'ReturnAsStream', 'paperWidth': 8.27, 'paperHeight': 11.69})
            data, stream = base64.b64decode(r['result'].get('data', '')), r['result'].get('stream')
            while stream:
                part = (await page.call('IO.read', {'handle': stream, 'size': 1 << 20}))['result']
                data += base64.b64decode(part['data']) if part.get('base64Encoded') else part['data'].encode('latin-1')
                if part.get('eof'):
                    break
            return len(re.findall(rb'/Type\s*/Page\b(?!s)', data)), await page.js(AFTER)
        # All 374 levels of 60Ni with their 752 gamma rays, of which the page shows the first.
        few, after = await sheets('#60Co;tab=nuclide', 'nuclide')
        many, _ = await sheets('#60Ni;tab=levels', 'levels')
        check('from the printer, a nuclide is on a few sheets, and a list of hundreds of levels on more', (1 <= few <= 3, 4 <= many <= 40, after), (True, True, [0, None]))
        check('paper, printed: no error reached the console', page.errors, [])


# ---------------------------------------------------------------------------
HELP = """(() => { const text = document.getElementById('nzHelpText'), seen = (e) => e.getClientRects().length > 0;
  const marks = window.CSS && CSS.highlights && CSS.highlights.get('nz-help-found');
  return { tab: ENSDFPage.state.tab, found: document.getElementById('nzHelpFound').textContent, field: document.getElementById('nzHelpFind').value,
    parts: seen(document.getElementById('nzHelpParts')), topics: [...text.querySelectorAll('.nz-topic > h3')].filter(seen).map((h) => h.id),
    lines: [...text.querySelectorAll('p, li, tbody tr')].filter((e) => seen(e) && !e.parentElement.closest('p, li, tbody tr')).length,
    marks: marks ? marks.size : 0, on: document.activeElement.id }; })()"""
# Where a heading of the Help stands: how far below the top of what it scrolls in, less what is always over it.
PLACE = """((id) => { const h = document.getElementById(id), p = document.getElementById('nzPaneHelp'); const r = h.getBoundingClientRect(), b = p.getBoundingClientRect();
  return document.activeElement === h && r.top >= b.top && r.bottom <= b.top + 160; })"""


async def part_help():
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        await page.click('#nzBar .nz-helpbtn')
        await page.need("ENSDFPage.state.tab", 'the Help', 'help')
        h = await page.js(HELP)
        groups = await page.js("[...document.querySelectorAll('#nzHelpParts .nz-help-group')].map((g) => g.querySelectorAll('a').length)")
        check('? opens the Help, with its contents and the keyboard in its search field', (h['on'], h['parts'], len(h['topics']), sum(groups), len(groups)), ('nzHelpFind', True, 21, 21, 4))
        whole = h['lines']

        async def search(text):
            await page.retype('#nzHelpFind', text, 0)
            await page.ev('window.__frames(2).then(() => 1)')
            return await page.js(HELP)

        a, b = await search('Cs-137'), await search('137cs')
        check('a nuclide is found however it is written', (a['found'], a['topics'], a['lines'], a['marks'], a['parts']), (b['found'], b['topics'], b['lines'], b['marks'], False))
        with_it = await page.js("""[...document.querySelectorAll('#nzHelpText :is(p, li, tbody tr)')].filter((e) => e.getClientRects().length && !e.parentElement.closest('p, li, tbody tr')).every((e) => /137\\s*Cs|Cs-137/.test(e.closest('.nz-topic').textContent))""")
        check('... what has it stays, the words marked, and the rest is put away', (0 < a['lines'] < whole / 4, a['marks'] >= a['lines'], with_it, a['found']), lambda v: v[:3] == (True, True, True) and re.fullmatch(r'Found in \d+ subjects\.', v[3]))
        a = await search('half-life isomer')
        have = await page.js("""((words) => { const text = document.getElementById('nzHelpText'), seen = (e) => e.getClientRects().length > 0, without = [];
          let over = '';
          for (const e of text.querySelectorAll('h3, h4, p, li, tbody tr')) {
            if (e.matches('h3')) over = e.textContent; else if (e.matches('h4')) over = `${e.closest('.nz-topic').querySelector('h3').textContent} ${e.textContent}`;
            else if (seen(e) && !e.parentElement.closest('p, li, tbody tr') && !words.every((w) => `${over} ${e.textContent}`.toLowerCase().includes(w))) without.push(e.textContent.trim().slice(0, 60));
          }
          return without; })(['half-life', 'isomer'])""")
        check('several words are found where all of them are', (0 < a['lines'] < whole / 4, a['marks'] > 0, have), (True, True, []))
        await page.key('Enter')
        check('... and Enter goes to the first subject that has them', await page.js(f"document.activeElement.id === {json.dumps(a['topics'][0])}"), True)
        a = await search('zzqq')
        check('words that are nowhere are said to be', (a['found'], a['lines'], a['topics']), ('Nothing in the Help has these words.', 0, []))
        await page.key('Escape')
        a = await page.js(HELP)
        check('Escape gives the whole Help back, and the field keeps the keyboard', (a['field'], a['lines'], a['parts'], a['marks'], a['on'], a['tab']), ('', whole, True, 0, 'nzHelpFind', 'help'))

        await page.click('#nzHelpParts a[data-topic="help-inventory"]')
        check('an entry of the contents opens the Help at its subject, with the keyboard on its heading', await page.until(f"{PLACE}('help-inventory')"), True)
        await search('drip')
        await page.click('#nzViews [data-view="chain"]')
        await shown(page, 'chain')
        await page.click('#nzChainBar .info-btn')
        await page.need("!!document.querySelector('#kvot-info-panel.is-open, #kvot-info-panel:not([hidden])') && /chain/i.test(document.getElementById('kvot-info-panel').textContent)", 'the (i) of the chain')
        named = await page.js("(() => { const p = document.getElementById('kvot-info-panel'), t = document.getElementById(p.getAttribute('aria-labelledby')); return t ? t.textContent : null; })()")
        await page.ev("(() => { const p = document.getElementById('kvot-info-panel'); [...p.querySelectorAll('button, a')].find((b) => /in Help/i.test(b.textContent)).click(); })()")
        a = await page.until(f"{PLACE}('help-chain')"), (await page.js(HELP))['field']
        check('an (i) has a name, and leads on to the Help at its subject, past a search that had put it away', (named, a), ('What is drawn of a chain', (True, '')))
        await page.click('#nzBar .nz-helpbtn')
        check('? pressed again goes back to the nuclide', await page.js("[ENSDFPage.state.tab, window.__key(ENSDFPage.state.sel)]"), ['nuclide', '27,60,0'])

        await page.goto(BASE + '#help-trouble')
        check('a subject has an address of its own', (await page.until(f"{PLACE}('help-trouble')"), await page.js("window.__key(ENSDFPage.state.sel)")), (True, '27,60,0'))
        text = await page.ev("document.getElementById('nzHelpRelease').textContent + ' ' + document.getElementById('nzHelpVersion').textContent")
        check('the Help says what is on show and which version of the page it is', text,
              lambda t: re.match(r'On show: ENSDF 2026-12-07, with 3,398 nuclides, 4,979 ground states and isomers and 19,700 data sets, read from ensdf_261207\.zip on 27 December 2026\. .*Version 20\d\d-\d\d-\d\d$', t))

        # Searched from far down in it, where its field has stayed in view: what is found is seen from the first.
        for what, w, h in (('in the panel', 1280, 900), ('on a phone, where the panel stands in the page', 390, 844)):
            await page.goto(BASE + '#help-databases', w, h)
            await page.until(f"{PLACE}('help-databases')")
            a = await search('energy')
            top = await page.js("""(() => { const f = document.querySelector('.nz-help-search').getBoundingClientRect(), t = [...document.querySelectorAll('#nzHelpText .nz-topic > h3')].find((e) => e.getClientRects().length).getBoundingClientRect();
              return [t.top >= f.bottom, t.bottom < innerHeight, document.activeElement.id]; })()""")
            check(f'a search from a subject far down shows what it finds from the first of it: {what}', (len(a['topics']) > 5, top), (True, [True, True, 'nzHelpFind']))
        check('help: no error reached the console', page.errors, [])


# ---------------------------------------------------------------------------
async def part_report():
    async with tab() as page:
        await page.goto(BASE + '#60Co;tab=help')
        await page.ev(CLIPBOARD)
        await page.ev("notifyUser('A notice of the test.'); 1")
        await page.ev("reportFailure('test:where', new Error('what went wrong'), { userMessage: 'Told so.' }); 1")
        for _ in range(100):
            if page.errors:
                break
            await asyncio.sleep(0.05)
        check('what goes wrong is in the browser’s console too', [e.startswith('[test:where]') for e in page.errors], [True])
        del page.errors[:]
        await page.ev("document.querySelector('[data-on-click=\"nz:report\"]').focus(); 1")
        await page.key('Enter')
        await page.need("document.getElementById('nzReport').open", 'the report')
        text = await page.ev("document.getElementById('nzReportText').value")
        for what, has in {
            'which version of the page, and which database': r'Chart of Nuclides, version 20\d\d-\d\d-\d\d, at 127\.0\.0\.1:\d+\nDatabase: ENSDF 2026-12-07, 3398 nuclides\n',
            'the address of what is on show': r'\nOn show: ' + re.escape(f'{BASE}#60Co;db=261207;tab=help') + r'\n',
            'the browser and the window': r'\nBrowser: Mozilla.*\nWindow: 1280 × 900, (1 dot|\d dots) a pixel, light\n',
            'what the page has said, with where it went wrong': r'\nMessages:\n  \d\d:\d\d:\d\d A notice of the test\.\n  \d\d:\d\d:\d\d Told so\. \(what went wrong\)\n      in test:where\n      Error: what went wrong\n',
        }.items():
            check(f'the report of a problem tells {what}', text, lambda t, has=has: re.search(has, t))
        await page.type('It fell over')
        text = await page.ev("document.getElementById('nzReportText').value")
        check('... what is typed first stands where it asks what happened', text.split('\n')[:3], ['What I did, and what happened:', 'It fell over', ''])
        await page.click('[data-on-click="nz:reportCopy"]')
        await page.need("document.getElementById('nzReportSay').textContent", 'what is said of the copy', 'Copied.')
        check('Copy the report copies it as it stands', await page.js("window.__clips.pop()"), {'text/plain': text})
        # A mail program is not started: the link is read as the press has it.
        await page.ev("document.getElementById('nzReportMail').addEventListener('click', (ev) => ev.preventDefault()); 1")
        await page.click('#nzReportMail')
        mail = await page.ev("document.getElementById('nzReportMail').href")
        q = urllib.parse.parse_qs(mail.split('?', 1)[1])
        check('Write an e-mail has it too, to the address the dialog names, for the reader to send', (mail.split('?')[0], 'by e-mail to pa@kvotab.se' in await page.ev("document.getElementById('nzReport').textContent"), q['subject'], q['body'][0][:44], len(q['body'][0]) <= 1600), ('mailto:pa@kvotab.se', True, ['Chart of Nuclides: a problem'], text[:44], True))
        await page.ev("document.getElementById('nzReportText').value += '\\nAnd so on.'.repeat(400); 1")
        await page.click('#nzReportMail')
        long = urllib.parse.parse_qs((await page.ev("document.getElementById('nzReportMail').href")).split('?', 1)[1])['body'][0]
        check('... one too long for a mail program is cut, and says where the rest is', (1500 <= len(long) <= 1600, long[-60:]), lambda v: v[0] and v[1].endswith('… (the rest: press Copy, and paste it here)'))
        await page.key('Escape')
        check('Escape closes it, and the keyboard is where it was', await page.js("[document.getElementById('nzReport').open, document.activeElement.dataset.onClick]"), [False, 'nz:report'])
        check('report: nothing has been sent', [a for a in page.asked if not a.startswith(BASE.rsplit('/', 1)[0]) and not a.startswith(('about:', 'blob:', 'data:'))], [])
        check('report: no error reached the console', page.errors, [])


# ---------------------------------------------------------------------------
WAIT = """(() => { const at = (id) => document.getElementById(id), seen = (e) => !!e && e.getClientRects().length > 0; const box = at('nzWait');
  return { form: box.dataset.form, seen: seen(box), title: at('nzWaitTitle').textContent, text: at('nzWaitText').textContent, bar: seen(at('nzWaitBar')),
    does: [...box.querySelectorAll('button')].filter(seen).map((b) => b.textContent), on: document.activeElement.id, status: at('nzStatus').textContent,
    banner: !!document.getElementById('failureBanner') && seen(document.getElementById('failureBanner')) }; })()"""
# The page's long waits made short: 15 s to 0.6 s, a minute and a half to 3 s.
QUICK = "(() => { const wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => wait(f, ms === 15000 ? 600 : ms === 90000 ? 3000 : ms, ...a); })();"
HERE = "!!(window.ENSDFPage && ENSDFPage.state.idx && ENSDFPage.state.source)"


async def part_waiting():
    async def begin(page, address=''):
        await page.size(1280, 900)
        await page.call('Page.navigate', {'url': BASE + address})

    async with tab() as page:
        await page.goto(BASE)
        if not await page.holds():
            say('      left out: requests are held and refused in Chrome only')
            return

    # Nothing answers.
    async with tab() as page:
        await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': QUICK})
        await page.hold('*/data/releases.js*')
        await begin(page, '#60Co')
        await page.need("document.getElementById('nzWaitTitle') && !!window.ENSDFPage", 'the page')
        first = await page.js(WAIT)
        check('while the page waits for its data, the place of the chart says so', (first['form'], first['seen'], first['title'], first['bar'], first['does']), ('loading', True, 'Loading…', True, []))
        await page.need("document.getElementById('nzWaitAgain').hidden", 'Try again', False)
        slow = await page.js(WAIT)
        check('... and when it has taken long, that it has, with Try again', (slow['form'], slow['text'], slow['does']), ('loading', 'This takes longer than it should: the connection may be slow, or lost.', ['Try again']))
        for _ in range(60):
            if len(page.held) > 1:
                break
            await asyncio.sleep(0.05)
        asked = [h['request']['url'].rsplit('/', 1)[-1] for h in page.held]
        check('... having asked once more by itself, by an address that no answer is kept for', asked, lambda a: len(a) == 2 and a[0] == 'releases.js' and re.fullmatch(r'releases\.js\?again=\d+', a[1]))
        await page.let(1)
        await page.need(HERE, 'the database')
        check('... whose answer is taken, though the first never comes', (await page.js("window.__key(ENSDFPage.state.sel)"), (await page.js(WAIT))['form']), ('27,60,0', 'off'))
        await page.hold()
        check('waiting, no answer: no error reached the console', page.errors, [])

    async with tab() as page:
        await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': QUICK})
        await page.hold('*/data/261207/summary.js*')
        await begin(page, '#60Co')
        await page.need("document.getElementById('nzWaitAgain') && document.getElementById('nzWaitAgain').hidden", 'Try again', False)
        w = await page.js(WAIT)
        await page.click('#nzWaitAgain')
        for _ in range(60):
            if len(page.held) > 2:
                break
            await asyncio.sleep(0.05)
        n = len(page.held)
        await page.let(n - 1)
        await page.need(HERE, 'the database')
        check('Try again asks at once for the release that is waited for', (w['title'], n, await page.js("[window.__key(ENSDFPage.state.sel), document.getElementById('nzWait').dataset.form]")), ('Loading ENSDF 2026-12-07…', 3, ['27,60,0', 'off']))
        await page.hold()

    # What the reader does meanwhile stands.
    async with tab() as page:
        await page.hold('*/data/releases.js*')
        await begin(page)
        await page.need('!!window.ENSDFPage', 'the page')
        await open_zip(page, 'ensdf_990101.zip', fixture_zip_b64())
        await page.need("!!ENSDFPage.state.source", 'the file')
        await page.let(0)
        await page.need("!!document.querySelector('#nzDb option[value=\"b:261207\"]')", 'the site’s release in the menu')
        await page.until("ENSDFPage.state.source.key", 'b:261207', tries=20, pause=.1)
        check('a file the reader opened while the list of releases was waited for stays on show once it comes, with the site’s release in the menu',
              await page.js("[ENSDFPage.state.source.label, document.getElementById('nzDb').selectedOptions[0].textContent, document.getElementById('nzWait').dataset.form]"),
              lambda v: v[0] == 'ENSDF 2099-01-01' and v[1].startswith('ENSDF 2099-01-01') and v[2] == 'off')
        await page.hold()
        check('waiting, a file opened: no error reached the console', page.errors, [])

    # What fails, and the connection back.
    async with tab() as page:
        await page.block('*/data/releases.js*')
        await begin(page, '#226Ra;view=chain')
        await page.need("document.getElementById('nzWait') && document.getElementById('nzWait').dataset.form", 'the failure', 'failed')
        w = await page.js(WAIT)
        check('a list of releases that does not come is told in the chart’s place, with what can be done, and Try again has the keyboard',
              (w['title'], w['does'], w['on'], w['status'], w['bar'], w['banner']), ('The list of ENSDF releases did not arrive.', ['Try again', 'Open ENSDF…'], 'nzWaitAgain', 'No database loaded', False, False))
        check('... having been asked for twice', len([a for a in page.asked if 'releases.js' in a]), 2)
        await page.key('Tab', shift=True)
        before = await page.js("(() => { const e = document.activeElement; return [!!e.closest('.nz-stage'), !!e.closest('#nzViews')]; })()")
        await page.key('Tab')
        check('... and what stands behind the box, covered by it, is not come to by Tab', (before, await page.ev('document.activeElement.id')), ([False, True], 'nzWaitAgain'))
        await page.key('Enter')
        await page.until("document.getElementById('nzWait').dataset.form", 'loading', tries=20, pause=.05)
        await page.need("document.getElementById('nzWait').dataset.form", 'the failure once more', 'failed')
        await page.block()
        await page.key('Enter')
        await page.need(HERE, 'the database')
        check('... Try again brings it, and the page shows what the address had asked for', await page.js("[window.__key(ENSDFPage.state.sel), ENSDFPage.state.view, document.getElementById('nzWait').dataset.form]"), ['88,226,0', 'chain', 'off'])

    async with tab() as page:
        await page.block('*/data/releases.js*')
        await begin(page, '#60Co')
        await page.need("document.getElementById('nzWait') && document.getElementById('nzWait').dataset.form", 'the failure', 'failed')
        await page.call('Network.emulateNetworkConditions', {'offline': True, 'latency': 0, 'downloadThroughput': -1, 'uploadThroughput': -1})
        await page.need('navigator.onLine', 'the connection gone', False)
        await page.block()
        await page.click('#nzWaitAgain')
        await page.need("document.getElementById('nzWaitText').textContent.includes('not connected')", 'what is said of the connection')
        w = await page.js(WAIT)
        await page.call('Network.emulateNetworkConditions', {'offline': False, 'latency': 0, 'downloadThroughput': -1, 'uploadThroughput': -1})
        await page.need(HERE, 'the database')
        check('without a connection it says that, and goes on by itself once there is one', (w['form'], w['title'], await page.js("window.__key(ENSDFPage.state.sel)")), ('failed', 'The list of ENSDF releases did not arrive.', '27,60,0'))

    # A script of the page's own.
    async with tab() as page:
        await page.block('*/js/ensdf-chain.js*')
        await begin(page, '#60Co')
        await page.need("document.getElementById('nzWait') && document.getElementById('nzWait').dataset.form", 'the missing file', 'missing')
        await page.need("document.readyState", 'the page whole', 'complete')
        w = await page.js(WAIT)
        check('a file of the page’s own that does not come is named, and is no fault of the program', (w['title'], w['text'], w['does'], w['banner'], w['status']),
              ('The page did not arrive whole.', 'The file ensdf-chain.js is missing. Load the page again; if that does not help, wait a while and try once more.', ['Load the page again'], False, ''))
        await page.block()
        await page.click('#nzWaitReload')
        await page.need(HERE, 'the page loaded again')
        check('... and the page loaded again is whole', await page.js("[window.__key(ENSDFPage.state.sel), document.getElementById('nzWait').dataset.form]"), ['27,60,0', 'off'])

    # What the last visit left is on show from the start, and nothing else in its place.
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        await page.click('#nzTabs [data-tab="levels"]')
        await shown(page, 'levels')
        await page.hold('*/data/261207/summary.js*')
        await begin(page)
        await page.until("!!window.ENSDFPage && document.getElementById('nzWait').dataset.form", 'loading')
        await page.need("document.getElementById('nzWaitTitle').textContent", 'the release on its way', 'Loading ENSDF 2026-12-07…')
        early = await page.js("[document.querySelector('#nzTabs [aria-selected=true]').dataset.tab, document.getElementById('nzPaneLevels').textContent.trim(), document.getElementById('nzWho').textContent.trim()]")
        await page.let(0)
        await page.need(HERE, 'the database')
        await shown(page, 'levels')
        await page.hold()
        check('the tab of the last visit is open while the database is on its way, and does not say to choose a nuclide', (early, await page.js("window.__key(ENSDFPage.state.sel)")), (['levels', '', ''], '27,60,0'))

    # A nuclide whose file is long in coming: what is on show of the one before is not taken for its own.
    async with tab() as page:
        SCHEME = """(() => { const seen = (e) => !!e && e.getClientRects().length > 0, none = document.getElementById('nzSchemeEmpty');
          return { says: none.hidden ? '' : none.innerText.trim(), drawn: seen(document.getElementById('nzSchemeSvg')), on: document.activeElement.id,
            save: [...document.querySelectorAll('[data-save="scheme"], [data-save="levels"]')].filter(seen).map((e) => e.dataset.save) }; })()"""
        await page.goto(BASE + '#60Co;view=scheme;tab=levels')
        await shown(page, 'scheme')
        await shown(page, 'levels')
        here = await page.js(SCHEME)
        await page.hold('*/data/261207/a/*99.js*')
        await page.ev("document.querySelector('#nzSchemeSvg [tabindex=\"0\"]').focus(); 1")
        await page.pick('99Mo')
        at_once = await page.js(SCHEME)
        await page.need("!document.getElementById('nzSchemeEmpty').hidden", 'the drawing of the nuclide before gone')
        late = await page.js(SCHEME)
        check('a nuclide whose file is long in coming: nothing of the one before can be saved under its name, and soon its drawing is gone, the keyboard on the view’s tab',
              (here['save'], here['drawn'], at_once['save'], late), (['scheme', 'levels'], True, [], {'says': 'Loading…', 'drawn': False, 'on': 'nzTabScheme', 'save': []}))
        await page.let(0)
        await page.need("document.getElementById('nzSchemeEmpty').hidden && /99Tc/.test(document.getElementById('nzSchemeSvg').textContent.replace(/\\s/g, ''))", 'the scheme of 99Mo')
        await shown(page, 'levels')
        then = await page.js(SCHEME)
        check('... and then its own is there', (then['drawn'], then['says'], then['save']), (True, '', ['scheme', 'levels']))
        await page.hold()

        # It comes when another nuclide has been chosen, which was there before it.
        await page.hold('*/data/261207/a/*88.js*')
        await page.pick('88Y')
        await page.need("document.getElementById('nzPaneLevels').textContent.trim()", 'the levels of 88Y on their way', 'Loading…')
        await page.pick('60Co')
        await shown(page, 'levels')
        levels = "document.getElementById('nzPaneLevels').textContent"
        co = await page.ev(levels)
        await page.let(len(page.held) - 1)
        await page.need("ENSDFPage.state.details.has(88)", 'the file of 88Y')
        await page.ev('window.__frames(5).then(() => 1)')
        check('a file that comes when another nuclide has been chosen is kept, and the tab goes on showing the one chosen', (await page.js("window.__key(ENSDFPage.state.sel)"), await page.ev(levels) == co), ('27,60,0', True))
        await page.hold()
        check('waiting, a nuclide’s file: no error reached the console', page.errors, [])

    # The file of a nuclide comes when the reader has gone over to another database, which has the nuclide too.
    async with tab() as page:
        await page.goto(BASE + '#3H')
        await page.hold('*/data/261207/a/003.js*')
        await page.click('#nzTabs [data-tab="levels"]')
        await page.need("document.getElementById('nzPaneLevels').textContent.trim()", 'the levels on their way', 'Loading…')
        await open_zip(page, 'ensdf_990101.zip', fixture_zip_b64())
        await page.need('ENSDFPage.state.source.label', 'the file opened', 'ENSDF 2099-01-01')
        await shown(page, 'levels')
        own = "[ENSDFPage.state.source.label, ENSDFPage.state.details.get(3) === window.__own, document.getElementById('nzPaneLevels').textContent.replace(/\\s+/g, ' ').trim()]"
        await page.ev("window.__own = ENSDFPage.state.details.get(3); 1")
        before = await page.js(own)
        await page.let(0)
        await page.need("performance.getEntriesByType('resource').some((e) => e.name.includes('/a/003.js') && e.responseEnd > 0)", 'the file of the database before')
        await page.ev('window.__frames(5).then(() => 1)')
        check('a file that comes when another database has been chosen is not taken for that one’s', (before[:2], await page.js(own) == before), (['ENSDF 2099-01-01', True], True))
        await page.hold()
        check('waiting, another database: no error reached the console', page.errors, [])


# ---------------------------------------------------------------------------
PLACE_NOW = """(() => { const s = ENSDFPage.state; return { sel: window.__key(s.sel), root: window.__key(s.root), view: s.view, tab: s.tab, colour: s.colour,
  dir: s.chainOpt.dir, branches: s.chainOpt.minBranch, life: s.chainOpt.life, style: s.chainOpt.style, db: s.source.key, hash: decodeURIComponent(location.hash), title: document.title }; })()"""
OWN = {'view': 'chart', 'tab': 'nuclide', 'colour': 'halflife', 'dir': 'down', 'branches': 0.001, 'style': 'grid'}


async def part_address():
    async with tab() as page:
        named = '137Cs;db=261207;tab=radiation;colour=qb;dir=up;branches=1;life=all;radiation=a;log=no'
        await page.goto(BASE + '#' + named)
        a = await page.js(PLACE_NOW)
        check('an address says the nuclide, the view, the tab and the settings that matter there', {k: a[k] for k in ('sel', 'view', 'tab', 'colour', 'branches', 'dir', 'life', 'db')},
              {'sel': '55,137,0', 'view': 'chart', 'tab': 'radiation', 'colour': 'qb', 'branches': 1, 'dir': 'up', 'life': 'all', 'db': 'b:261207'})
        check('... its controls show them', await page.js("[...['nzColour', 'nzChainDir', 'nzMinBranch', 'nzMinLife'].map((id) => document.getElementById(id).value)]"), ['qb', 'up', '1', 'all'])
        check('... and the page has them in its own address while they are in use', sorted(a['hash'][1:].split(';')), sorted(named.split(';')))
        await page.goto(BASE + '#99Mo;view=lines;find=lives;shortest=2+d;longest=4+d;decay=bm;elements=Mo,Tc,Xe')
        await shown(page, 'found')
        find = await page.js("[document.getElementById('nzLivesFrom').value, document.getElementById('nzLivesTo').value, document.getElementById('nzLivesDecay').value, [...document.querySelectorAll('#nzLinesTable tbody th')].map((e) => e.innerText.replace(/\\s+/g, ''))]")
        check('... what is looked for as well, found as the page opens', find, ['2 d', '4 d', 'bm', ['99Mo']])
        await page.goto(BASE + '#60Co;view=scheme')
        check('the window is called after what is on show', (await page.js(PLACE_NOW))['title'], '60Co decay scheme · Chart of Nuclides (ENSDF) — kvot ab')
        await page.goto(BASE + '#60Co')
        b = await page.js(PLACE_NOW)
        check('... and they are for that visit: the next has the reader’s own', {k: b[k] for k in OWN}, OWN)
        await page.goto(BASE + '#226Ra&view=chain&branches=0.1')
        c = await page.js(PLACE_NOW)
        await page.goto(BASE + '#226Ra?view=chain?branches=0.1')
        d = await page.js(PLACE_NOW)
        check('... an & or a ? between them does as well', [[x['sel'], x['view'], x['branches']] for x in (c, d)], [['88,226,0', 'chain', 0.1]] * 2)

        # Another address in the window that is open.
        await page.ev("location.hash = '#Hf-178m2'; 1")
        await page.need("window.__key(ENSDFPage.state.sel)", 'the isomer', '72,178,2')
        check('an address put in the field of the browser is followed, however the nuclide is written', (await page.js(PLACE_NOW))['title'], lambda t: t.startswith('178m2Hf decay chain · '))
        for bad in ('%', '%E0%A4%A', ';;;=;', '&view=nowhere&branches=x&colour='):
            await page.ev(f"location.hash = '#{bad}'; 1")
            await page.ev('window.__frames(3).then(() => 1)')
        check('... and one that makes no sense does no harm', (await page.ev(MESSAGE), await page.js("[ENSDFPage.state.view, !!document.querySelector('#nzPaneNuclide h2, #nzPaneNuclide h3')]")), ('', ['chain', True]))
        check('address: no error reached the console', page.errors, [])

        # What is not there.
        await page.goto(BASE + '#200Cs')
        gone = await page.js("[window.__key(ENSDFPage.state.sel), document.getElementById('nzAsked').innerText, document.querySelectorAll('#nzPaneNuclide .nz-start, #nzPaneNuclide h2, #nzPaneNuclide h3').length > 0]")
        check('a nuclide the release has not is said not to be there, over what the page begins with, and no other is shown for it', gone, [None, '200Cs is not in ENSDF 2026-12-07, which has caesium from A = 112 to 152.', True])
        await page.goto(BASE + '#nonsense;view=chain')
        check('... a word that is no name, with how names are written', await page.js("[document.getElementById('nzAsked').innerText, ENSDFPage.state.view]"),
              ['There is no nuclide called “nonsense” in ENSDF 2026-12-07. Write 60Co, Co-60, cobalt-60 or 99mTc, or an energy such as 661.7 keV.', 'chain'])
        await page.goto(BASE + '#60Co;db=250601')
        await page.need(f"({MESSAGE}).length > 0", 'what is said of the database')
        check('a link made with a release that is not here says which, and what is shown instead', (await page.ev(MESSAGE), await page.js("window.__key(ENSDFPage.state.sel)")),
              lambda v: v[0].startswith('The link was made with ENSDF 2025-06-01, which is not here: what is shown is from ENSDF 2026-12-07. Choose it in the Database menu to see how to get it.') and v[1] == '27,60,0')

        # What an address brought is not the reader's own: it is named for as long as it is in use, until they choose for themselves.
        await page.goto(BASE + '#137Cs;colour=qb;branches=1')
        await page.click('#nzTabs [data-tab="levels"]')
        await shown(page, 'levels')
        brought = await page.js("location.hash.slice(1).split(';').sort()")
        check('what an address without a database brought stays in the page’s own address as the reader goes on', brought, ['137Cs', 'branches=1', 'colour=qb', 'tab=levels'])
        await page.choose('#nzColour', 'mode')
        await page.click('#nzTabs [data-tab="nuclide"]')
        chosen = await page.js("[ENSDFPage.state.colour, location.hash.slice(1).split(';').sort()]")
        await page.goto(BASE + '#137Cs')
        after = await page.js(PLACE_NOW)
        check('... what they choose for themselves goes out of it, and is kept', (chosen, after['colour'], after['branches']), (['mode', ['137Cs', 'branches=1']], 'mode', 0.001))

    # A link sent on: what one reader has set, seen by another.
    async with tab() as page:
        await page.goto(BASE + '#226Ra')
        await page.ev(CLIPBOARD)
        await page.choose('#nzColour', 'qa')
        await page.choose('#nzMinBranch', '0.1')
        await page.click('#nzTabs [data-tab="inventory"]')
        await shown(page, 'inventory')
        await page.retype('#nzPaneInventory .nz-inv-in input', '37 kBq')
        await page.key('Enter')
        await page.need("Object.values((ENSDFPage.state.amounts.get('88,226,0') || { e: {} }).e).some((x) => x[0] === 37 && x[1] === 'kBq')", 'the amount')
        await page.click('#nzTabs [data-tab="radiation"]')
        await shown(page, 'radiation')
        await page.click('#nzTabs [data-tab="inventory"]')
        await shown(page, 'inventory')
        await page.click('#nzBar [data-on-click="nz:copyLink"]')
        await page.need('window.__clips.length', 'the link', 1)
        link = await page.js("window.__clips[0]['text/plain']")
        TABLE = "[...document.querySelectorAll('.nz-inv-table tbody tr')].map((r) => r.innerText.replace(/\\s+/g, ' ').trim())"
        mine = await page.js(f"[ENSDFPage.state.colour, ENSDFPage.state.chainOpt.minBranch, ENSDFPage.state.tab, {TABLE}]")
    async with tab() as other:
        await other.goto(link)
        await shown(other, 'inventory')
        await other.until(f"JSON.stringify({TABLE})", json.dumps(mine[3], ensure_ascii=False, separators=(',', ':')), tries=60, pause=.05)
        theirs = await other.js(f"[ENSDFPage.state.colour, ENSDFPage.state.chainOpt.minBranch, ENSDFPage.state.tab, {TABLE}]")
        check('a link copied and opened by somebody else shows the same: the colours, the chain and the amounts', theirs, mine)
        await other.goto(BASE + '#226Ra;tab=inventory')
        await shown(other, 'inventory')
        check('... and leaves theirs as they were', await other.js("[ENSDFPage.state.colour, ENSDFPage.state.chainOpt.minBranch, (ENSDFPage.state.amounts.get('88,226,0') || { e: {} }).e['88,226,0'] || null]"), lambda v: v[:2] == ['halflife', 0.001] and v[2] != [37, 'kBq'])
        check('address, a link: no error reached the console', other.errors, [])


# ---------------------------------------------------------------------------
# Whatever can have the keyboard, one after the other: what shows no mark of it.
MARKED = """(async () => { const out = [], seen = (e) => { const r = e.getBoundingClientRect(); return e.getClientRects().length > 0 && r.width > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const rgb = (s) => (s.match(/[\\d.]+/g) || []).map(Number);
  const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const far = (p, q) => { const a = lum(p), b = lum(q); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  const all = [...document.querySelectorAll('#nz :is(button, a[href], input, select, textarea, summary, [tabindex="0"])')].filter((e) => !e.disabled && seen(e) && !(e instanceof SVGElement) && e.type !== 'file');
  let n = 0;
  for (const e of all) {
    e.focus({ preventScroll: true });
    if (document.activeElement !== e) continue;
    n += 1;
    const cs = getComputedStyle(e), on = rgb(window.__ground(e.parentElement) || 'rgb(255,255,255)');
    const line = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1.5 ? rgb(cs.outlineColor) : null;
    const ring = /^rgba?\\(([^)]+)\\) 0px 0px 0px (\\d+(?:\\.\\d+)?)px/.exec(cs.boxShadow);
    let mark = line || (ring && +ring[2] >= 1.5 ? rgb(ring[1]) : null);
    /* The edge between the views and the panel has a line of its own, which comes in a moment. */
    if (!mark && e.getAttribute('role') === 'separator') { await new Promise((r) => { setTimeout(r, 300); }); mark = rgb(getComputedStyle(e, '::after').backgroundColor); }
    if (!mark || (mark.length > 3 && mark[3] < 0.5) || far(mark, on) < 3) out.push(`${e.tagName}.${e.className || ''}#${e.id} ${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 30)}: ${mark ? `${mark} on ${on}` : 'none'}`);
  }
  return [n, [...new Set(out)]]; })()"""


async def shot(page, selector):
    """What an element looks like, a little beyond its edges."""
    x, y, w, h = await page.js(f"(() => {{ const r = document.querySelector({json.dumps(selector)}).getBoundingClientRect(); return [Math.max(0, r.x - 6), Math.max(0, r.y - 6), r.width + 12, r.height + 12]; }})()")
    r = await page.call('Page.captureScreenshot', {'format': 'png', 'clip': {'x': x, 'y': y, 'width': w, 'height': h, 'scale': 1}})
    return r['result']['data']


async def part_keys():
    async with tab() as page:
        await page.goto(BASE + '#60Co')
        # From the top of the page.
        await page.ev("document.activeElement.blur(); window.scrollTo(0, 0); 1")
        stops = []
        for _ in range(3):
            await page.key('Tab')
            stops.append(await page.js("(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return [e.textContent.trim(), e.dataset.onClick || '', r.top >= 0 && r.width > 20 && getComputedStyle(e).clipPath === 'none']; })()"))
        check('the first stops of the page lead past its header and its toolbar, and are seen when they have the keyboard', stops[:2], lambda s: all(x[1] == 'nz:skip' and x[2] for x in s))
        await page.ev("document.querySelector('[data-on-click=\"nz:skip\"][data-to=\"panel\"]').focus(); 1")
        await page.key('Enter')
        check('... to the nuclide', await page.js("document.activeElement.id"), 'nzWho')
        await page.ev("document.querySelector('[data-on-click=\"nz:skip\"]:not([data-to=\"panel\"])').focus(); 1")
        await page.key('Enter')
        check('... and to the view', await page.js("!!document.activeElement.closest('[data-viewpane=\"chart\"]')"), True)

        await page.ev("document.querySelector('#nzViews [data-view=\"chart\"]').focus(); 1")
        went = []
        for key in ('ArrowRight', 'ArrowRight', 'ArrowLeft', 'End', 'ArrowRight', 'Home'):
            await page.key(key) if key in ('ArrowRight', 'ArrowLeft') else await page.call('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': key, 'code': key, 'windowsVirtualKeyCode': {'End': 35, 'Home': 36}[key]})
            went.append(await page.js("[ENSDFPage.state.view, document.activeElement.dataset.view, [...document.querySelectorAll('#nzViews [role=tab]')].filter((t) => t.tabIndex === 0).length]"))
        check('a row of tabs is one stop: the arrows go along it and round, Home and End to its ends, and each opens as it is come to',
              went, [[v, v, 1] for v in ('chain', 'scheme', 'chain', 'lines', 'chart', 'chart')])

        # One-key commands.
        zoom = "Math.round(1000 * ENSDFPage.chart.cell)"
        await page.ev("document.activeElement.blur(); 1")
        before = await page.js(zoom)
        await page.press('+')
        await page.ev('window.__frames(3).then(() => 1)')
        closer = await page.js(zoom)
        await page.click('#nzTabs [data-tab="help"]')
        await page.click('#nzOneKey')
        await page.ev("document.activeElement.blur(); 1")
        await page.press('+')
        await page.press('/')
        await page.ev('window.__frames(3).then(() => 1)')
        off = await page.js(f"[{zoom}, document.activeElement === document.body]")
        await page.reload()
        kept = await page.js("[ENSDFPage.state.oneKey, document.getElementById('nzOneKey').checked]")
        await page.click('#nzViews [data-view="chart"]')
        await page.ev("document.querySelector('#nzChart canvas').focus(); 1")
        n = await page.js(zoom)
        await page.press('+')
        await page.ev('window.__frames(3).then(() => 1)')
        check('+ zooms the chart from anywhere on the page; turned off in the Help, such keys do nothing, which is kept', (closer > before, off, kept), (True, [closer, True], [False, False]))
        check('... but in the chart itself they are its own', await page.js(zoom) > n, True)
        check('keys: no error reached the console', page.errors, [])


async def part_marks():
    for theme in ('light', 'dark'):
        async with tab(theme) as page:
            unmarked, seen = [], 0
            for address, what in (('#226Ra;view=chain;tab=nuclide', 'chain'), ('#226Ra;view=scheme;tab=radiation', 'radiation'), ('#226Ra;tab=inventory', 'inventory'), ('#60Co;view=lines;tab=levels;find=lives', 'found'), ('#60Co;tab=help', 'chart'), ('#60Co;tab=datasets', 'datasets'), ('#60Co;tab=trends', 'trends')):
                await page.goto(BASE + address)
                await shown(page, what)
                await page.key('Tab')
                n, bad = await page.js(MARKED)
                seen += n
                unmarked += [f'{address}: {b}' for b in bad]
            check(f'{theme}: whatever has the keyboard is marked by a line of three times the contrast ({seen} controls)', (unmarked, seen > 300), ([], True))
            await page.goto(BASE + '#60Co;view=scheme;tab=trends')
            await shown(page, 'scheme')
            await shown(page, 'trends')
            await page.key('Tab')
            same = []
            for sel in ('#nzViewScheme svg [tabindex="0"]', '#nzViewScheme svg a, #nzViewScheme svg [data-on-click]', '#nzTrendChart svg'):
                if not await page.js(f'!!document.querySelector({json.dumps(sel)})'):
                    continue
                await page.ev("document.activeElement.blur(); 1")
                a = await shot(page, sel)
                await page.ev(f'document.querySelector({json.dumps(sel)}).focus(); window.__frames(2).then(() => 1)')
                if a == await shot(page, sel):
                    same.append(sel)
            await page.click('#nzViews [data-view="chart"]')
            await page.ev('window.__frames(3).then(() => 1)')
            await page.key('Tab')
            await page.ev("document.querySelector('#nzViews [data-view=\"chart\"]').focus(); window.__frames(2).then(() => 1)")
            a = await shot(page, '#nzChart canvas')
            await page.ev("document.querySelector('#nzChart canvas').focus(); window.__frames(2).then(() => 1)")
            if a == await shot(page, '#nzChart canvas'):
                same.append('the chart')
            check(f'{theme}: ... in the drawings too', same, [])


async def part_led():
    async with tab() as page:
        # Every button, and every link that stays on the page, by what it is called, once: those that a press brings as
        # well, and the nuclide and the view it was in again where a press has left them. Not pressed: what goes to another
        # page or opens a box of the browser's own.
        SWEEP = """(async () => { const lost = [], done = new Map(), s = ENSDFPage.state, view = s.view, tab = s.tab, sel = s.sel, root = s.root;
          const what = (e) => `${e.dataset.onClick || e.tagName} ${(e.getAttribute('aria-label') || e.textContent).trim().slice(0, 30)}`;
          const kind = (e) => e.dataset.onClick || e.tagName;
          const next = () => [...document.querySelectorAll('.nz-body :is(button, summary, a[data-on-click]), .nz-pops button')].find((e) => !e.disabled && e.getClientRects().length && !done.has(what(e))
            && !/^nz:(save|full|fold|report)$/.test(e.dataset.onClick || '') && [...done.values()].filter((k) => k === kind(e)).length < 6);
          for (let e = next(); e && done.size < 150; e = next()) {
            const name = what(e);
            done.set(name, kind(e));
            e.focus({ preventScroll: true });
            e.click();
            await window.__frames(4);
            /* What it asks for may be on its way still. */
            for (let i = 0; i < 100 && /^(Reading|Loading)/.test(document.getElementById('nzLinesSum').textContent); i++) await new Promise((r) => { setTimeout(r, 50); });
            await window.__frames(2);
            const a = document.activeElement;
            if (!a || a === document.body || !a.isConnected || !a.getClientRects().length) lost.push(name);
            if (sel && window.__key(s.sel) !== window.__key(sel)) { EnsdfUI.select(sel, { from: 'panel', root }); await window.__frames(4); }
            if (s.view !== view) document.querySelector(`#nzViews [data-view="${view}"]`).click();
            if (s.tab !== tab) document.querySelector(`#nzTabs [data-tab="${tab}"]`).click();
            await window.__frames(2);
          }
          return [[...done.values()], lost]; })()"""
        pressed, lost = [], []
        for address, what in (('#226Ra;view=chain;tab=nuclide', 'chain'), ('#60Co;view=scheme;tab=radiation', 'radiation'), ('#226Ra;tab=radiation;daughters=all', 'radiation'), ('#226Ra;tab=inventory', 'inventory'), ('#60Co;tab=trends', 'trends'),
                              ('#60Co;view=lines;tab=levels;find=lives;shortest=1+y', 'found'), ('#60Co;view=lines;tab=datasets;find=diffs', 'found'), ('#60Co;view=lines;find=own;nuclides=60Co,137Cs', 'found'), ('#226Ra;tab=help', 'help')):
            await page.goto(BASE + address)
            await shown(page, what)
            await page.key('Tab')
            did, bad = await page.js(SWEEP)
            pressed += did
            lost += [f'{address}: {b}' for b in bad]
        check(f'no press loses the keyboard, though what was pressed is drawn again or gone with its view ({len(pressed)} buttons, {len(set(pressed))} kinds of them)', (lost, len(pressed) > 150, len(set(pressed)) > 30), ([], True, True))

        # What a press asks for takes its time: the button is gone at once, and what it leads to is not there yet.
        if await page.holds():
            await page.goto(BASE + '#60Co;view=lines;find=peaks;e=661.7')
            await shown(page, 'found')
            await page.hold('*/data/261207/a/137.js*')
            await page.key('Tab')
            await page.ev("(() => { const b = document.querySelector('#nzLinesSum [data-on-click=\"nz:peaksOwn\"]'); b.focus(); b.click(); })()")
            await page.need("document.getElementById('nzLinesSum').textContent.startsWith('Reading')", 'what is said while it is read')
            early = await page.js('document.activeElement.id')
            await page.hold()
            await shown(page, 'found')
            await page.need("!document.getElementById('nzLinesSum').textContent.startsWith('Reading')", 'the list')
            check('... nor does one whose answer is long in coming', (early, await page.js('document.activeElement.id')), ('nzLinesKind', 'nzLinesKind'))
        # A name in a drawing, pressed, may lead to a nuclide that has none.
        await page.goto(BASE + '#60Co;view=scheme')
        await shown(page, 'scheme')
        names = await page.js("[...document.querySelectorAll('#nzSchemeSvg [tabindex]')].filter((e) => /60.?Ni/.test(e.textContent)).map((e, i) => { if (!i) e.focus(); return e.getAttribute('role'); })")
        await page.key('Enter')
        await page.need("window.__key(ENSDFPage.state.sel)", 'the daughter', '28,60,0')
        await page.need("!document.getElementById('nzSchemeEmpty').hidden", 'what is said of it')
        check('... nor a name in a drawing that leads to a nuclide with nothing to draw', (len(names) > 0, await page.js('document.activeElement.id')), (True, 'nzTabScheme'))

        # What a press leads to has the keyboard: not only the row of tabs over it.
        await page.goto(BASE + '#60Co;view=lines;find=lines;kind=g;e=661.7')
        await shown(page, 'found')
        await page.ev("document.getElementById('nzFoundOnChart').focus(); 1")
        await page.key('Enter')
        await page.need('ENSDFPage.state.view', 'the chart', 'chart')
        check('On chart leads to the chart, where the arrow keys go on from', (await page.js("document.activeElement === document.querySelector('#nzChart canvas')"), await page.js('window.__key(ENSDFPage.state.sel)')), (True, '27,60,0'))
        await page.key('ArrowRight')
        check('... and they do', await page.until('window.__key(ENSDFPage.state.sel)', '27,61,0'), '27,61,0')
        check('led: no error reached the console', page.errors, [])


# ---------------------------------------------------------------------------
async def part_fields():
    FIELD = """((id) => { const f = document.querySelector(id), line = document.getElementById(f.getAttribute('aria-describedby') || '');
      const c = getComputedStyle(f); return { bad: f.getAttribute('aria-invalid'), line: line && line.getClientRects().length ? line.textContent.trim() : null, value: f.value }; })"""
    async with tab() as page:
        for address, what, field, text, says in (
            ('#60Co;tab=levels', 'levels', '#nzLevelsFind', 'abc', 'energy in keV'),
            ('#226Ra;tab=inventory', 'inventory', '#nzPaneInventory .nz-inv-in input', '5 dogs', 'dogs is not a unit'),
            ('#226Ra;tab=inventory', 'inventory', '#nzInvTime', 'soon', 'A time is a number and'),
            ('#60Co;view=lines;find=lines;kind=g;e=661.7', 'found', '#nzLinesE', 'abc', 'Not read as an energy: abc'),
            ('#60Co;view=lines;find=lives;shortest=1+y', 'found', '#nzLivesFrom', '30 dogs', 'Not read as a half-life: 30 dogs'),
            ('#60Co;view=lines;find=lives;shortest=1+y', 'found', '#nzLivesElements', 'Xx', 'Not read as an element: Xx'),
        ):
            await page.goto(BASE + address)
            await shown(page, what)
            await page.need(f'!!document.querySelector({json.dumps(field)})', field)
            fine = await page.js(f'{FIELD}({json.dumps(field)})')
            await page.retype(field, text)
            await page.key('Tab')
            await page.until(f"document.querySelector({json.dumps(field)}).getAttribute('aria-invalid')", 'true', tries=80, pause=.05)
            bad = await page.js(f'{FIELD}({json.dumps(field)})')
            check(f'{field}: “{text}” is marked, and what is wrong with it is said on the line the field points to', (fine['bad'], bad['bad'], bad['line']), lambda v, says=says: v[0] is None and v[1] == 'true' and v[2] and says in v[2])
            colours = await page.js(COLOURS % json.dumps({'line': f"#{await page.ev(f'document.querySelector({json.dumps(field)}).getAttribute(`aria-describedby`)')}"}))
            check('... in a colour that can be read', contrast(*colours['line']), lambda c: c >= 4.5)
        check('fields: no error reached the console', page.errors, [])


# ---------------------------------------------------------------------------
# What a page must have for who does not see it: read off the page, and from the browser's own account of it.
AUDIT = """(() => { const bad = [], seen = (e) => e.getClientRects().length > 0, ids = new Map();
  const what = (e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${typeof e.className === 'string' && e.className ? `.${e.className.split(' ')[0]}` : ''}`;
  for (const e of document.querySelectorAll('[id]')) ids.set(e.id, (ids.get(e.id) || 0) + 1);
  for (const [id, n] of ids) if (n > 1) bad.push(`${n} have the id ${id}`);
  for (const at of ['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-activedescendant', 'for']) for (const e of document.querySelectorAll(`#nz [${at}], dialog [${at}]`)) for (const id of e.getAttribute(at).split(/\\s+/)) if (id && !ids.has(id) && id !== 'kvot-info-panel' /* made as it is first opened */) bad.push(`${at} of ${what(e)}: there is no ${id}`);
  for (const t of document.querySelectorAll('#nz table')) {
    if (!t.caption && !t.getAttribute('aria-label') && !t.getAttribute('aria-labelledby')) bad.push(`${what(t)}: a table without a name, in ${t.closest('[id]').id}`);
    for (const h of t.querySelectorAll('th')) if (!h.getAttribute('scope')) bad.push(`${what(t)}: a heading without its scope: ${h.textContent.trim().slice(0, 20)}`);
  }
  for (const e of document.querySelectorAll('#nz [title], dialog [title]')) if (!e.closest('.theme-toggle')) bad.push(`${what(e)} has a tooltip`);
  for (const e of document.querySelectorAll('#nz img:not([alt])')) bad.push(`${what(e)}: a picture without a text`);
  let last = 1;
  for (const h of [...document.querySelectorAll('h1, h2, h3, h4, h5')].filter((x) => seen(x) && !x.closest('dialog, .site-menu, footer'))) { const l = +h.tagName[1]; if (l > last + 1) bad.push(`${what(h)} “${h.textContent.trim().slice(0, 30)}” is under a heading of level ${last}`); last = l; }
  return bad; })()"""
ROLES = {'button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'tab', 'tabpanel', 'slider', 'spinbutton', 'separator', 'menuitem', 'table', 'dialog', 'listbox', 'progressbar', 'img', 'image', 'application', 'region', 'group'}


async def part_named():
    async with tab() as page:
        bad, nameless, n = [], [], 0

        async def markup(node):
            """What a node of the browser's account is on the page, while it is there."""
            r = await page.call('DOM.resolveNode', {'backendNodeId': node['backendDOMNodeId']})
            r = await page.call('Runtime.callFunctionOn', {'objectId': r['result']['object']['objectId'], 'functionDeclaration': 'function () { return (this.outerHTML || String(this)).slice(0, 160); }', 'returnByValue': True})
            return r['result']['result']['value']

        for address, what in (('#226Ra;tab=nuclide', 'nuclide'), ('#226Ra;view=chain;tab=levels', 'levels'), ('#226Ra;view=scheme;tab=radiation', 'radiation'), ('#226Ra;view=chain;tab=inventory;layout=series', 'inventory'),
                              ('#226Ra;view=lines;tab=datasets;find=lives;shortest=1+y', 'found'), ('#60Co;view=lines;tab=help;find=peaks', 'help'), ('#120Sn;tab=trends;beside=yes', 'trends'), ('', 'chart')):
            await page.goto(BASE + address)
            await shown(page, what)
            await page.ev('window.__frames(3).then(() => 1)')
            bad += [f'{address}: {b}' for b in await page.js(AUDIT)]
            # Safari's engine and Firefox, in Chrome's place, give no such account.
            for node in (await page.call('Accessibility.getFullAXTree')).get('result', {}).get('nodes', []):
                role = node.get('role', {}).get('value')
                if node.get('ignored') or role not in ROLES:
                    continue
                n += 1
                if role in ('group', 'region', 'separator') and not node.get('name', {}).get('value'):
                    continue
                if not (node.get('name', {}).get('value') or '').strip():
                    nameless.append(f'{address}: {role} {await markup(node)}')
        check('nothing on the page points to what is not there, no id is twice, and every table has a name and its headings their direction', bad, [])
        check(f'every control, drawing and table has a name ({n} of them)', (nameless, n > 500 or not n), ([], True))
        check('named: no error reached the console', page.errors, [])


run_parts({'files': part_files, 'copied': part_copied, 'paper': part_paper, 'help': part_help, 'report': part_report, 'waiting': part_waiting,
           'address': part_address, 'keys': part_keys, 'marks': part_marks, 'led': part_led, 'fields': part_fields, 'named': part_named})

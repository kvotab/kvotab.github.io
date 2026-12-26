"""The page on paper, by the browser's own Print (rb-paper.js, section 24 of
rb.css), and the chart as a picture (chartPicture, rb-export.js).

    python3 resources/tests/serve.py 8893          (from the root of the site)
    Chrome with --remote-debugging-port=9493, headless and --mute-audio
    RB_TEST_HTTP=8893 RB_TEST_CDP=9493 python3 rb/tests/test-paper.py [part …]

The parts:
    sheet     a chart and what is said of it, from the dark theme: what is on
              the sheet and what is not, and the page as it was afterwards
    chart     the chart drawn for a sheet: from a phone, with a long legend, in
              panels, and a map, whose picture has to be there at once
    values    the tables of values: all of a short one, the part in view of a
              long one, as many columns as there is room for, words, arrays
    others    the comparison, the table of the lines, a figure, the help, the
              files, and no file at all
    pictures  the chart copied, as a PNG and as an SVG: its type, its size, and
              the clipboard that may not be written to

What is on a sheet is asked for at the moment the browser takes it, after the
page has made itself ready; the sheets are counted in the PDF. They were also
looked at, which no check here does.
"""
import asyncio
import base64
import json
import re
import sys
import tempfile

import h5py
import numpy as np

from page import Browser, check, fixture, report

PARTS = ('sheet', 'chart', 'values', 'others', 'pictures')

WITHIN = r"""
window.__shown = (e) => !!e && e.getClientRects().length > 0 && e.checkVisibility({ visibilityProperty: true });
window.__own = (e) => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.nodeValue).join('').replace(/\s+/g, ' ').trim();
window.__all = (where) => { const e = document.querySelector(where); return e && __shown(e) ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
window.__drawn = () => { const l = document.querySelector('.plotly-loading'); return (!l || l.style.display === 'none') && !document.querySelector('#info > .loading'); };
window.__gd = () => document.getElementById('plotlyChart');
/* The chart: its size as it is drawn, its legend's lines and how many of them lie within it, and the colour of its words */
window.__chart = () => {
  const gd = __gd();
  if (!gd || !gd._fullLayout || !__shown(gd)) return null;
  const svg = gd.querySelector('.main-svg'), all = svg.getBoundingClientRect();
  const lines = [...gd.querySelectorAll('.legend .traces')].map(e => e.getBoundingClientRect());
  const clip = gd.querySelector('.legend .scrollbox') && gd.querySelector('.legend .bg').getBoundingClientRect();
  return { size: [gd._fullLayout.width, gd._fullLayout.height], box: svg.getAttribute('viewBox'), under: gd._fullLayout.legend ? gd._fullLayout.legend.orientation === 'h' : null,
    lines: lines.length, within: lines.filter(r => r.bottom <= clip.bottom + 1 && r.bottom <= all.bottom + 1).length,
    words: getComputedStyle(gd.querySelector('.xtick text') || svg).fill, plot: Math.round(gd._fullLayout._size.h) };
};
/* What is on the sheet, which is 692 px wide: until the browser takes it the page is as wide as the window */
window.__look = () => {
  document.body.style.width = '692px';
  const every = [...document.querySelectorAll('body *')].filter(e => !e.closest('#plotlyChart, script, style, template, #js-plotly-tester') && __shown(e));
  const edge = document.body.getBoundingClientRect().left + 694;
  const got = { words: every.map(__own).filter(Boolean), fields: every.filter(e => e.matches('input, select, textarea')).length,
    path: __all('.rb-path-section .info-content'), heading: __all('#chartTitle'),
    buttons: [...new Set(every.filter(e => e.matches('button')).map(e => e.className))].sort(), chart: __chart(), title: document.title,
    theme: document.documentElement.getAttribute('data-theme'), ground: getComputedStyle(document.body).backgroundColor,
    wide: every.filter(e => e.getBoundingClientRect().right > edge).map(e => e.getAttribute('class') || e.tagName) };
  document.body.style.width = '';
  return got;
};
/* What of the page has to be as it was */
window.__state = () => {
  const gd = __gd(), l = gd.layout || {};
  return JSON.stringify({ theme: document.documentElement.getAttribute('data-theme'), as: document.documentElement.className, title: document.title,
    focus: document.activeElement.id || document.activeElement.className || document.activeElement.tagName,
    places: [...document.querySelectorAll('.container *')].filter(e => e.scrollTop || e.scrollLeft).map(e => [e.id || e.className, e.scrollTop, e.scrollLeft]),
    chart: __chart(), said: [l.width, l.height, gd.style.getPropertyValue('--paper-shape')], left: document.querySelectorAll('.rb-paper-head, .rb-values-paper, .rb-paper-view, .rb-paper-compared').length,
    fitted: [...document.querySelectorAll('table')].filter(t => t.style.getPropertyValue('--paper-fit')).length, body: document.body.getAttribute('style') || '',
    heading: (document.getElementById('chartTitle') || {}).textContent, words: [...document.querySelectorAll('#info :is(td, th)')].slice(0, 60).map(e => e.textContent) });
};
"""
# (after the page's own, which has made the sheet by then. A browser that shows the sheets first tells the chart that its
# box has another size, as it does for a window that is drawn out)
LISTEN = '''(() => { window.__sheet = null;
  addEventListener('beforeprint', () => { if (__gd()._fullLayout) chartHasNewSize(__gd()); window.__sheet = __look(); }); return true; })()'''

A4 = {'paperWidth': 8.27, 'paperHeight': 11.69, 'preferCSSPageSize': True}


class Paper:
    """A page to print."""

    def __init__(self, page):
        self.page, self.ev = page, page.ev

    async def select(self, *items, mode=None):
        await self.ev(f"(async () => {{ putSelection({{ mode: {json.dumps(mode or 'single')}, items: {json.dumps([{'path': p, 'fileKey': k} for p, k in items])} }}); }})()")
        await self.settled()

    async def settled(self):
        await asyncio.sleep(0.4)
        await self.page.until('__drawn()', 'what is selected')
        await asyncio.sleep(0.4)

    async def printed(self, **how):
        """What was on the sheets, and how many there were."""
        await self.ev('window.__sheet = null; true')
        got = await self.page.send('Page.printToPDF', **{**A4, **how})
        pdf = base64.b64decode(got.get('result', got)['data'])
        sheets = len(re.findall(rb'/Type\s*/Page(?![a-zA-Z])', pdf))
        return await self.ev('__sheet'), sheets, pdf


async def example(browser, **how):
    page = await browser.page('/rb.html', before=WITHIN, **how)
    await page.ev('openExample().then(() => true)')
    await page.until("currentChartData && __gd()._fullLayout && __drawn()", 'the example')
    await page.ev(LISTEN)
    return Paper(page)


async def opened(browser, *files, **how):
    page = await browser.page('/rb.html', before=WITHIN, **how)
    w, h = how.get('size', (1400, 1000))
    await page.drop(list(files), where=(w // 2, h // 2))
    await page.until(f"fileOrder.length >= {len(files)} && __drawn()", 'the files')
    await page.ev(LISTEN)
    return Paper(page)


def make_files(folder):
    t = np.logspace(0, 6, 80)
    log = np.log10(t)
    with h5py.File(folder + '/many.h5', 'w') as f:
        f['time'] = t
        f['time'].attrs['unit'] = 'years'
        f.attrs['title'] = 'Many of everything'
        for name, n in (('lake', 72), ('mire', 3), ('rock', 3), ('sea', 3), ('well', 3)):
            g = f.create_group(f'dose/{name}')
            g.attrs.update({'unit': 'Sv/year', 'IndexLists': ['Radionuclides'], 'time_dependent': 1})
            for i in range(n):
                g[f'Nuclide-{i + 1}'] = 1e-9 * (i + 1) * np.exp(-((log - 1 - i * 0.06) ** 2))
        # (the group's own total, which is not to be counted in with its members)
        f['dose/mire/total'] = sum(f[f'dose/mire/Nuclide-{i}'][()] for i in (1, 2, 3))
        g = f.create_group('dose/names')
        g.attrs.update({'unit': 'Sv/year', 'IndexLists': ['Radionuclides'], 'time_dependent': 1})
        for name in ('Hunter-gatherers', 'Garden plot of the northern part, WWWWWWWMMMMMM', 'λ in Ångström'):
            g[name] = 1e-9 * np.exp(-((log - 3) ** 2))
        w = f.create_group('weather')
        for name, values, unit in (('lat', np.linspace(55, 69, 30), 'degrees_north'), ('lon', np.linspace(11, 24, 40), 'degrees_east'), ('day', np.arange(12) * 30.0, 'days since 2020-01-01')):
            w[name] = values
            w[name].attrs['units'] = unit
            w[name].make_scale(name)
        w['temperature'] = 10 - 0.3 * (np.linspace(55, 69, 30)[None, :, None] - 55) + 8 * np.sin(np.arange(12) / 12 * 6.28)[:, None, None] + np.linspace(0, 1, 40)[None, None, :]
        w['temperature'].attrs.update({'units': 'degC', 'long_name': 'Air temperature'})
        for k, name in enumerate(('day', 'lat', 'lon')):
            w['temperature'].dims[k].attach_scale(w[name])
        # (evenly spaced it is a picture of a dot to a value, whatever its room is; this one is drawn for its room)
        u = f.create_group('uneven')
        for name, values in (('depth', np.array([0, 1, 3, 7, 15, 40, 90, 200.0])), ('distance', np.cumsum(np.arange(1, 13)) * 1.0)):
            u[name] = values
            u[name].attrs['units'] = 'm'
            u[name].make_scale(name)
        u['salt'] = np.arange(96.0).reshape(8, 12)
        for k, name in enumerate(('depth', 'distance')):
            u['salt'].dims[k].attach_scale(u[name])
        f['notes'] = np.array(['A first line that says what was done, by which program and with which of its settings, and which goes on for so long that no cell on the screen has room for it',
                               'Second', 'Third'], dtype=h5py.string_dtype())
        f['short'] = np.arange(60) * 0.5
        f['long'] = np.arange(5000) * 0.5
        f['wide'] = np.arange(15000).reshape(5, 3000) * 0.5


def says(sheet, *words):
    """Which of these are nowhere on the sheet."""
    return [w for w in words if not any(w in text for text in sheet['words'])]


NOT_ON_PAPER = ('File Structure', 'Open', 'x axis', 'Dynamic legend', 'Export', 'Table', 'Download CSV', 'Copy', 'Go to row')
THEME = "document.documentElement.getAttribute('data-theme')"


async def of_sheet(browser, folder):
    print('\na sheet')
    paper = await example(browser, theme='dark')
    page, ev = paper.page, paper.ev
    await page.click('#treeSearch')
    before = await ev('__state()')
    was = json.loads(before)
    sheet, sheets, _ = await paper.printed()
    check('it was dark on the screen', [was['theme'] in ('dark', None), was['chart']['words']], [True, 'rgb(228, 232, 236)'])
    check('a group on one sheet: its chart, and what is said of it', [sheets, says(sheet, 'lake', '/dose in example-1.h5', 'Group Information', 'Attributes (4)', 'Dose rate from the lake', 'Contents (6 datasets)', 'Ra-226'), sheet['path']],
          [1, [], '/dose/lake'])
    head = sheet['words'][0]
    check('  under a line that says what made it, and when', re.sub(r'\d+ [A-Z][a-z]+ 20\d\d$', 'today', head), 'Data Browser · today')
    check('  and nothing of the tree, the bar and the controls', [w for w in NOT_ON_PAPER if w in sheet['words']], [])
    check('  no field, and of the buttons only the names that are read, too', [sheet['fields'], sheet['buttons']], [0, ['rb-contents-go', 'rb-path-up']])
    check('in the light theme\'s colours', [sheet['theme'], sheet['ground'], sheet['chart']['words'] != was['chart']['words']], ['light', 'rgb(255, 255, 255)', True])
    check('the chart at the paper\'s size, and drawn as wide as the sheet is', [sheet['chart']['size'], sheet['chart']['box']], [[780, 470], '0 0 780 470'])
    check('nothing is wider than the sheet', sheet['wide'], [])
    check('a PDF of it is called after what is on it', sheet['title'], 'dose_lake_example-1')
    check('the page is as it was: its theme, its name, the chart, the keyboard, what is in sight', await ev('__state()'), before)
    await page.type('Cl')
    check('  and is typed in as before', await ev("document.getElementById('treeSearch').value"), 'Cl')
    await page.key('Escape')
    check('  (the search empty again)', await ev("document.getElementById('treeSearch').value"), '')

    # As it was means also: with the chart in the middle of being looked at
    await ev("Plotly.relayout(__gd(), { 'xaxis.range': [1000, 200000], 'yaxis.range': [0, 1e-7] }).then(() => true)")
    await ev("document.querySelector('.right-panel-content').scrollTop = 60; true")
    await asyncio.sleep(0.5)
    before = await ev('__state()')
    ranges = "[__gd().layout.xaxis.range, __gd().layout.yaxis.range].map(r => r.map(Number))"
    there = await ev(ranges)
    await paper.printed()
    check('zoomed and scrolled it is as it was too', [await ev('__state()') == before, await ev(ranges)], [True, there])
    await ev("document.querySelector('#showTotal').click(); true")
    await page.until("currentChartData.traces.every(t => t.name !== 'Total') && __drawn()", 'the chart redrawn')
    check('  and is drawn for the window when it is drawn again', await ev('[__chart().size[0] === __gd().clientWidth, __chart().box]'), [True, None])
    check('nothing on the console', page.logs, [])
    await page.close()

    # In a low window the tree is scrolled as well, which is not on the sheet at all
    paper = await example(browser, size=(1400, 420))
    await paper.ev("document.getElementById('tree').scrollTop = 150; document.querySelector('.right-panel-content').scrollTop = 90; true")
    before = await paper.ev('__state()')
    await paper.printed()
    check('in a low window the tree, too, is where it was', [json.loads(before)['places'], await paper.ev('__state()') == before], [[['tree', 150, 0], ['right-panel-content', 90, 0]], True])
    await paper.page.close()

    # What comes of it twice, and at two sizes of the window
    paper = await example(browser, size=(760, 900))
    first = await paper.printed()
    again = await paper.printed()
    check('from a narrow window it is the same sheet, however often', [first[0]['chart']['size'], first[1], again[0] == first[0], again[1]], [[780, 470], 1, True, 1])
    check('nothing on the console', paper.page.logs, [])
    await paper.page.close()


async def of_chart(browser, folder):
    print('\nthe chart on a sheet')
    many = folder + '/many.h5'
    paper = await opened(browser, many, size=(390, 844), mobile=True)
    await paper.select(('/dose/mire', 'many.h5'), mode='group')
    before = await paper.ev('__state()')
    was = json.loads(before)['chart']
    sheet, sheets, _ = await paper.printed()
    check('from a phone, whose chart is narrow and has its legend under it, it is as from a desk', [was['under'], sheet['chart']['size'], sheet['chart']['under'], sheets], [True, [780, 470], False, 1])
    check('  and the phone has its own again', await paper.ev('__state()'), before)
    check('a member that is the group\'s total is not counted in once more', await paper.ev("currentChartData.traces.map(t => t.name)"), ['Nuclide-1', 'Nuclide-2', 'Nuclide-3', 'total'])
    check('  and has the total\'s black', await paper.ev("currentChartData.traces[3].line.color.replace(/ /g, '')"), 'rgb(0,0,0)')
    check('nothing on the console', paper.page.logs, [])
    await paper.page.close()

    paper = await opened(browser, many)
    await paper.select(('/dose/lake', 'many.h5'), mode='group')
    before = await paper.ev('__state()')
    was = json.loads(before)['chart']
    sheet, sheets, _ = await paper.printed()
    drawn = sheet['chart']
    check('a legend of 73 lines, of which the screen has a part in view, is all on the sheet', [was['lines'], was['within'] < 73, drawn['lines'], drawn['within']], [73, True, 73, 73])
    check('  under the lines, in columns, and the lines have room enough', [drawn['under'], drawn['size'][0], drawn['size'][1] <= 940, drawn['plot'] >= 200], [True, 780, True, True])
    check('  and the page as it was', await paper.ev('__state()'), before)

    groups = [(f'/dose/{name}', 'many.h5') for name in ('mire', 'rock', 'sea', 'well')]
    await paper.select(*groups, mode='groups')
    was = await paper.ev('__chart()')
    sheet, sheets, _ = await paper.printed()
    check('a chart in panels is as high as they need, on the screen and on paper', [was['size'][1], sheet['chart']['size']], [610, [780, 810]])
    check('  and so is its picture', await paper.ev("chartPicture(__gd(), 'png').then(async (url) => { const i = new Image(); i.src = url; await i.decode(); return [i.width, i.height]; })"), [2400, 1780])
    check('a chart of one is as high as it was', [await paper.select(groups[0], mode='group'), await paper.ev('__chart().size[1]')], [None, 500])

    # A map is a picture in the chart. One that is drawn anew takes a moment to be there, and there is none to wait for on paper
    await paper.ev("""(() => { window.__late = null;
      addEventListener('beforeprint', () => { const image = __gd().querySelector('.heatmaplayer image'); window.__late = [image.href.baseVal === window.__was, image.getAttribute('width')]; });
      return true; })()""")
    await paper.select(('/uneven/salt', 'many.h5'))
    await paper.ev("window.__was = __gd().querySelector('.heatmaplayer image').href.baseVal; true")
    await paper.printed()
    check('a map has the picture that is on the screen, stretched to its room', await paper.ev('[__late[0], 400 < Number(__late[1]) && Number(__late[1]) < 700]'), [True, True])
    await paper.select(('/weather/temperature', 'many.h5'))
    before = await paper.ev('__state()')
    sheet, sheets, pdf = await paper.printed()
    check('  and is on the paper: it is no white sheet', len(pdf) > 20000, True)
    check('  the heading says where in the array it is', sheet['heading'], 'temperature /weather in many.h5, day 1 of 12 · 2020-01-01')
    check('  and the page is as it was', await paper.ev('__state()'), before)
    check('nothing on the console', paper.page.logs, [])
    await paper.page.close()


async def of_values(browser, folder):
    print('\nthe tables of values')
    paper = await opened(browser, folder + '/many.h5')
    page, ev = paper.page, paper.ev
    await ev("""(() => { addEventListener('beforeprint', () => { const t = document.querySelector('.rb-values-paper table'), note = document.querySelector('.rb-values-paper .rb-values-note');
      document.body.style.width = '692px';
      window.__table = t && { rows: t.rows.length - 1, first: t.rows[1].cells[0].textContent, last: t.rows[t.rows.length - 1].cells[0].textContent, columns: t.rows[0].cells.length, wide: t.offsetWidth,
        cut: [...t.querySelectorAll('td, th')].filter(e => e.scrollWidth > e.clientWidth + 1).length,
        note: note ? note.textContent : '', other: __shown(document.querySelector('.rb-values-box')) }; document.body.style.width = ''; }); return true; })()""")

    async def table(name, scroll=''):
        await paper.select((name, 'many.h5'))
        if scroll:
            await ev(scroll)
            await asyncio.sleep(0.4)
        sheet, sheets, _ = await paper.printed()
        return await ev('__table'), sheet

    got, sheet = await table('/short')
    check('a table of 60 rows has all of them, of which the screen shows some', [got['rows'], got['first'], got['last'], got['note'], got['other']], [60, '1', '60', '', False])
    check('  and nothing to press', [sheet['buttons'], sheet['fields']], [[], 0])
    got, _ = await table('/long')
    check('of a longer one there are the first 30, and it says so', [got['rows'], got['first'], got['last'], got['note']], [30, '1', '30', 'Rows 1–30 of 5,000.'])
    got, _ = await table('/long', "document.querySelector('.rb-values-box').scrollTop = 24 * 1000; true")
    top = int(got['first'])
    check('  scrolled to, those from the first in view', [got['rows'], 995 <= top <= 1002, int(got['last']) - top, got['note']], [30, True, 29, f'Rows {top:,}–{top + 29:,} of 5,000.'])
    got, _ = await table('/wide')
    check('of a wide one as many columns as there is room for, and which', [got['rows'], got['wide'] <= 692, got['columns'] >= 6, got['note']], [5, True, True, f"Columns 1–{got['columns'] - 1} of 3,000."])
    got, sheet = await table('/notes')
    check('words are there to their end, their column\'s name above them', [got['wide'] <= 692, got['cut'], says(sheet, 'no cell on the screen has room for it'), await ev("getComputedStyle(document.querySelector('.rb-values-table thead th:last-child')).textAlign")],
          [True, 0, [], 'left'])
    got, sheet = await table('/weather/temperature')
    check('an array says in words what is looked at of it', [sheet['fields'], says(sheet, 'Rows lat (30), columns lon (40), day 1 of 12 · 2020-01-01')], [0, []])
    check('the table on the screen is there again, with nothing beside it', await ev("[__shown(document.querySelector('.rb-values-box')), document.querySelectorAll('.rb-values-paper, .rb-paper-view').length]"), [True, 0])

    # The names of the columns go with the table from sheet to sheet, where the browser does that at all: they are its head
    await paper.select(('/dose/lake', 'many.h5'), mode='group')
    check('the lists of a group are tables with a head', await ev("[...document.querySelectorAll('#info table')].map(t => [t.tHead ? t.tHead.rows.length : 0, t.tBodies.length, t.tBodies[0].rows.length])"), [[1, 1, 3], [1, 1, 72]])
    check('nothing on the console', page.logs, [])
    await page.close()

    # Of a file that is read a part at a time there is what has been read, and nothing is waited for
    page = await browser.page('/rb.html', before=WITHIN + "try { localStorage.setItem('kvot-rb-lazy', 'always'); } catch (e) { /* none */ }")
    paper = Paper(page)
    await page.drop([folder + '/many.h5'])
    await page.until('fileOrder.length === 1 && __drawn()', 'the file')
    await page.ev(LISTEN)
    await paper.select(('/long', 'many.h5'))
    sheet, sheets, _ = await paper.printed()
    check('a file that is read as it is looked at is printed as well', [says(sheet, 'Values (5,000)', 'Rows 1–30 of 5,000.'), sheets >= 1], [[], True])
    check('nothing on the console', page.logs, [])
    await page.ev("localStorage.removeItem('kvot-rb-lazy'); true")
    await page.close()


async def of_others(browser, folder):
    print('\nand the rest')
    paper = await example(browser, theme='dark')
    page, ev = paper.page, paper.ev
    await ev("document.getElementById('linesTableBtn').click(); true")
    await page.until("__shown(document.querySelector('.rb-lines-table'))", 'the table of the lines')
    before = await ev('__state()')
    sheet, sheets, _ = await paper.printed()
    check('the table of the lines goes with the chart, and fits the sheet', [says(sheet, 'Peak', '% of Total', 'Over all times. The values are at the Total’s peak'), sheet['wide']], [[], []])
    check('  without what is said to a hand', [t for t in sheet['words'] if 'type a time' in t], [])
    check('  and is as it was', await ev('__state()'), before)

    await ev("document.getElementById('compareBtn').click(); true")
    await page.until("__shown(document.querySelector('.rb-compare-table tbody tr')) && !/…/.test(document.querySelector('.rb-compare-status').textContent)", 'the comparison')
    sheet, sheets, _ = await paper.printed()
    status = await ev("document.querySelector('.rb-compare-status').textContent.trim()")
    check('a comparison has a sheet of its own: its files, what was found, and the list that is open', [sheets >= 2, says(sheet, 'example-1.h5 and example-2.h5', status[:30], 'Values', 'Differs by')], [True, []])
    check('  without its fields, its other lists and its buttons', [sheet['fields'], sheet['buttons'], [w for w in sheet['words'] if w in ('Copy', 'CSV', 'Excel', 'Attributes', 'Hide under')], sheet['wide']],
          [0, ['rb-compare-tab', 'rb-contents-go', 'rb-lines-sort', 'rb-path-up'], [], []])
    await page.click('#compareFilter')
    await page.type('C-14')
    await asyncio.sleep(0.6)
    sheet, _, _ = await paper.printed()
    check('  one that is narrowed says to what', says(sheet, 'Only paths with “C-14”.'), [])
    check('  the keyboard in its field afterwards, as before', await ev("[document.activeElement.id, document.activeElement.value]"), ['compareFilter', 'C-14'])

    await page.click('#rbHelp')
    await page.until("__shown(document.querySelector('#rbHelpPanel .help-topic'))", 'the help')
    await ev("document.querySelector('.rb-help-body').scrollTop = 300; true")
    before = await ev('__state()')
    sheet, sheets, _ = await paper.printed()
    topics = await ev("[...document.querySelectorAll('.help-topic h4')].map(e => e.textContent)")
    check('while the help is open it is all of the help, and not what is under it', [sheets >= 4, says(sheet, *topics), [w for w in sheet['words'] if w in ('Group Information', 'What differs')], sheet['title']],
          [True, [], [], 'Data Browser, help'])
    check('  its first line says of which version', [sheet['words'][0].startswith('Data Browser, help · version 20'), sheet['fields']], [True, 0])
    check('  its signs are pictures: a mask is a black box on Safari\'s paper', await ev("""(() => { document.documentElement.classList.add('rb-paper', 'rb-paper-help');
      const all = [...document.querySelectorAll('.help-topic .rb-ico')].map(e => getComputedStyle(e)).map(s => [s.maskImage || s.webkitMaskImage, s.backgroundImage.startsWith('url('), s.backgroundColor]);
      document.documentElement.classList.remove('rb-paper', 'rb-paper-help'); return [...new Set(all.map(String))]; })()"""), ['none,true,rgba(0, 0, 0, 0)'])
    check('  read as far as before afterwards', await ev("[document.querySelector('.rb-help-body').scrollTop, __state() === %s]" % json.dumps(before)), [300, True])
    await page.key('Escape')
    await ev("document.querySelector('#compareBtn').click(); true")

    await paper.select(mode='none')
    sheet, sheets, _ = await paper.printed()
    check('with nothing selected there are the files, and no word on how to select', [sheets, sheet['words'][1:3], [w for w in sheet['words'] if 'click' in w or 'Select' in w]], [1, ['The files', 'example-1.h5'], []])
    await ev("closeFiles && closeForNow(fileOrder.slice()).then(() => true)")
    await page.until('fileOrder.length === 0', 'no file')
    await asyncio.sleep(0.5)
    sheet, sheets, _ = await paper.printed()
    check('with no file open the page is printed as it stands', [sheet['theme'] != 'light', await ev("document.documentElement.classList.contains('rb-paper')")], [True, False])
    check('nothing on the console', page.logs, [])
    await page.close()

    paper = await opened(browser, fixture('figure-kinds.fig'), theme='dark')
    await paper.select(('/', 'figure-kinds.fig'), mode='group')
    sheet, sheets, _ = await paper.printed()
    check('a figure is on the paper as it is drawn', [says(sheet, 'Figure 1', '560 × 420 px'), await paper.ev("(() => { const s = document.querySelector('.rb-fig svg, #info svg'); return !!s && __shown(s); })()"), sheet['wide']], [[], True, []])
    check('nothing on the console', paper.page.logs, [])
    await paper.page.close()

    # Several datasets, each with a heading
    paper = await opened(browser, folder + '/many.h5')
    await paper.select(*[(f'/dose/{name}', 'many.h5') for name in ('mire', 'rock', 'sea', 'well')], mode='groups')
    held = await paper.ev("""(() => { document.documentElement.classList.add('rb-paper'); const h = document.querySelector('.file-data-section h4');
      const s = getComputedStyle(h), a = getComputedStyle(h, '::after'); const got = [s.breakInside, a.display, a.height, a.marginBottom]; document.documentElement.classList.remove('rb-paper'); return got; })()""")
    check('a heading is not alone at the foot of a sheet', held, ['avoid', 'block', '60px', '-60px'])
    await paper.page.close()


PIXELS = """(async (format) => { const url = await chartPicture(__gd(), format); const i = new Image(); i.src = url; await i.decode();
  const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0);
  const at = (x0, y0, w, h) => { const d = x.getImageData(x0, y0, w, h).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 40 && d[k] + d[k + 1] + d[k + 2] < 600) n++; return n; };
  return { size: [i.width, i.height], corner: [...x.getImageData(3, 3, 1, 1).data], edge: at(i.width - 8, 0, 8, i.height), drawn: at(0, 0, i.width, i.height) > 2000, head: url.slice(0, 22) }; })"""
SVG = "chartPicture(__gd(), 'svg').then(url => decodeURIComponent(url.slice(url.indexOf(',') + 1)))"


def faces(svg):
    return re.findall(r"@font-face\{font-family:'([^']+)';font-style:(\w+);font-weight:([\d ]+);src:url\(data:font/woff2;base64,", svg)


def legend_at(svg):
    return re.search(r'<g class="legend"[^>]*transform="translate\(([^)]*)\)"', svg).group(1)


async def of_pictures(browser, folder):
    print('\nthe chart as a picture')
    paper = await opened(browser, folder + '/many.h5')
    page, ev = paper.page, paper.ev
    await paper.select(('/dose/names', 'many.h5'), mode='group')
    before = await ev('__state()')
    got = await ev(PIXELS + "('png')")
    check('a PNG of 2400 by 1600 dots, on white', [got['size'], got['corner'], got['drawn'], got['head']], [[2400, 1600], [255, 255, 255, 255], True, 'data:image/png;base64,'])
    check('  with its longest name whole: nothing touches the right edge', got['edge'], 0)
    svg = await ev(SVG)
    sizes = re.search(r'<svg[^>]*? width="(\d+)"[^>]*? height="(\d+)"', svg)
    grounds = re.findall(r'<rect class="bg"[^>]*style="([^"]*)"', svg)
    check('an SVG of 800 by 600, on nothing', [sizes and sizes.groups(), len(grounds) >= 2, [g for g in grounds if 'fill-opacity: 0;' not in g], 'background: white' in svg], [('800', '600'), True, [], False])
    check('  set in the page\'s own type, which goes with it: the parts that have its letters', faces(svg), [('IBM Plex Sans', 'normal', '400')] * 2)
    families = set(re.findall(r"font-family: ([^;\"]+)", svg))
    check('  and in Arial where a program takes no type from a drawing', families, {"'IBM Plex Sans', Arial, Helvetica, sans-serif"})
    measured = await ev("""(async () => { const svg = await %s; const box = document.createElement('div'); box.innerHTML = svg; document.body.append(box); await document.fonts.ready;
      const root = box.querySelector('svg'), all = root.getBoundingClientRect(), clip = box.querySelector('.legend .bg').getBoundingClientRect();
      const out = [...box.querySelectorAll('.legendtext')].filter(t => t.getBoundingClientRect().right > Math.min(clip.right, all.right) + 0.5).length; box.remove(); return out; })()""" % SVG)
    check('  its legend has room for each name', measured, 0)
    check('the chart on the page is as it was', await ev('__state()'), before)

    await paper.select(('/dose/lake', 'many.h5'), mode='group')
    need = await ev('heightForLegend(__gd())')
    got = await ev(PIXELS + "('png')")
    check('with a legend of 73 lines a picture is as high as that needs', [need > 1400, got['size']], [True, [2400, 2 * need]])
    beside = legend_at(await ev(SVG))
    await page.close()

    paper = await opened(browser, folder + '/many.h5', size=(390, 844), mobile=True)
    await paper.select(('/dose/lake', 'many.h5'), mode='group')
    under = await paper.ev('__chart().under')
    phone = await paper.ev(PIXELS + "('png')")
    svg = await paper.ev(SVG)
    check('from a phone it is the same picture, its legend beside the lines', [under, abs(phone['size'][1] - got['size'][1]) <= 40, phone['size'][0], legend_at(svg)], [True, True, 2400, beside])
    check('  and the phone\'s chart as it was', await paper.ev('__chart().under'), True)
    await paper.page.close()

    paper = await opened(browser, folder + '/many.h5', theme='dark')
    page, ev = paper.page, paper.ev
    await paper.select(('/dose/mire', 'many.h5'), mode='group')
    got = await ev(PIXELS + "('png')")
    check('in the dark theme a picture is dark, as the chart is', sum(got['corner'][:3]) < 200, True)

    # Copied: said at the foot of the window; and where the clipboard is shut, saved, and that said
    await ev("""(() => { window.__put = []; window.__saved = []; window.saveFileAs = (what, name) => { __saved.push(name); };
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { __put.push(text); },
        write: async (items) => { for (const item of items) { const blob = await (await item.getType('image/png')); __put.push([blob.type, blob.size > 5000]); } } } }); return true; })()""")

    async def press(text):
        await page.click('#chartExport')
        await page.click(f"[...document.querySelectorAll('.rb-tree-menu-item')].find(b => b.textContent === {json.dumps(text)})")
    await press('Copy the chart')
    await page.until("__put.length && document.querySelector('#rbSaid') && document.querySelector('#rbSaid').textContent", 'the chart copied')
    check('Copy the chart puts a picture on the clipboard, and says so', await ev("[__put, document.querySelector('#rbSaid').textContent, document.querySelector('#rbSaid').getAttribute('role'), __shown(document.querySelector('#rbSaid'))]"),
          [[['image/png', True]], 'The chart is copied.', 'status', True])
    await page.until("!document.querySelector('#rbSaid').textContent", 'the word gone')
    check('  for a moment', await ev("__shown(document.querySelector('#rbSaid'))"), False)
    await ev("navigator.clipboard.write = async () => { throw new DOMException('Write permission denied.', 'NotAllowedError'); }; true")
    await press('Copy the chart')
    await page.until('__saved.length', 'the chart saved')
    await page.until("(document.querySelector('#failureBanner') || {}).textContent", 'the word on it')
    check('where the clipboard may not be written to, the picture is saved, and that is said',
          await ev("[__saved, document.querySelector('#failureBanner .failure-banner-text').textContent]"), [['dose_mire_many.png'], 'The clipboard cannot be written to here, so the chart was saved as a file instead.'])
    check('  and told of on the console, nothing else', [len(page.logs), 'Clipboard copy failed' in page.logs[0]], [1, True])

    # From the menus in the tree and at a file: what they have copied shows nowhere else
    row = "document.querySelector('.tree-item[data-path=\"/dose/mire\"], [data-path=\"/dose/mire\"]')"
    await ev('goToTreeItem("/dose/mire", "many.h5").then(() => true)')
    await page.click(row, button='right')
    await page.click("[...document.querySelectorAll('.rb-tree-menu-item')].find(b => b.textContent === 'Copy the path')")
    await page.until("document.querySelector('#rbSaid').textContent", 'the path copied')
    check('a path copied from the tree\'s menu is told of too', await ev("[__put.at(-1), document.querySelector('#rbSaid').textContent]"), ['/dose/mire', 'The path is copied.'])
    await page.close()

    # The type cannot be had: the picture is made in the one that stands in for it
    paper = await example(browser)
    await paper.ev("(() => { const own = window.fetch; window.fetch = (what, ...how) => (/ibm-plex-sans/.test(String(what)) ? Promise.reject(new TypeError('a stand-in')) : own(what, ...how)); return true; })()")
    svg = await paper.ev(SVG)
    check('without the type a picture is made all the same, in the one that stands in', [faces(svg), "'IBM Plex Sans', Arial" in svg], [[], True])
    await paper.page.close()


async def main():
    parts = [p for p in sys.argv[1:] if p in PARTS] or PARTS
    with tempfile.TemporaryDirectory() as folder:
        make_files(folder)
        async with Browser() as browser:
            for part in parts:
                await globals()[f'of_{part}'](browser, folder)
    return report()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))

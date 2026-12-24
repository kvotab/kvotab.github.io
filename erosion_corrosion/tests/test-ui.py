#!/usr/bin/env python3
"""erosion_corrosion.html in a real browser: that what is typed, pressed, dropped and chosen reaches the calculation, and
that what the calculation gives is what the page shows and hands out.

test-model.js proves the model, test-files.js what is read and test-rules.js what the page makes of both; none of them has
a page in it. This proves the wiring, with real keys, a real mouse, a finger and files let go over the page
(Input.dispatchDragEvent). README.md in this folder says what each part checks.

The parts are independent, each in a tab and a store of its own, and several run at the same time:

    python3 erosion_corrosion/tests/test-ui.py                 # all of them
    python3 erosion_corrosion/tests/test-ui.py typing files    # these

Start the server and the browser first (README.md), on ports 8765 and 9222 or on others named by EC_HTTP_PORT and
EC_CDP_PORT. EC_TABS says how many parts run at once (4). Exit status is 0 when every check passes.
"""
import asyncio
import atexit
import csv
import io
import json
import os
import re
import shutil
import sys
import tempfile
import time
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

import websockets

from browser import CDP, CTRL, DONE, HTTP, META, QUIET, SHIFT, Browser, Checks, Tab

HERE = os.path.dirname(os.path.abspath(__file__))
SKB = os.path.join(HERE, 'local', 'TestCaseHydro_2_0.csv')      # SKB's own, which make-local-fixtures.py writes
STORE = 'kvot-ec-v2'

PARTS = {}


def part(f):
    PARTS[f.__name__.rstrip('_')] = f
    return f


# --- files of the test's own ------------------------------------------------------------------------------------------

FILES = tempfile.mkdtemp(prefix='erosion-corrosion-')
atexit.register(shutil.rmtree, FILES, ignore_errors=True)


def temp(name, content):
    """A file with this name, in a folder of its own."""
    path = os.path.join(tempfile.mkdtemp(dir=FILES), name)
    with open(path, 'wb') as f:
        f.write(content if isinstance(content, bytes) else content.encode())
    return path


HEAD = ['POINT', 'OKFLAG', 'U0', 'QEQ', 'TW', 'F', 'TRAPP', 'FPC', 'EFPC', 'FLEN']


def layout(n=200, more=1.0):
    """A layout of the test's own: n holes whose fracture flow rises from 1e-6 to 10^-2.8 m/yr through an aperture of
    0.1 mm, the last two rejected. With a generated sulphide table of 1,000 values about 40 canisters fail, for one value
    to a few dozen each. `more` is a factor on the flow: another realisation of it."""
    rows = [HEAD]
    for i in range(n):
        u0 = more * 10 ** (-6 + 3.2 * i / (n - 1))
        rows.append([i + 1, 0, f'{u0:.6e}', 1e-5, 100 + i, 1e5 * (i + 1), 1e-4, 1 if i == n - 1 else 0, 5 if i == n - 2 else 0, 20])
    return rows


def as_csv(rows):
    return '\n'.join(','.join(str(x) for x in r) for r in rows) + '\n'


def darcytools(n=60):
    """A DarcyTools table of n holes of a layout of 80, three particles each. The first particle of holes 41 to 60, where the
    flow is high, never reaches the surface, and another does."""
    out = ['### PERFORMANCE MEASURES ###', '- Project : Made up', 'Total DHs : 80', '',
           'Name,CG-x [m],CG-y [m],CG-z [m],Collected,ZFMC,FPC,EFPC-5,Aperture [m],Utot [m/year],Qeq (ECPM) [m3/year],tw [year],F [year/m]']
    for i in range(n):
        for k in range(3):
            lost = k == 0 and i >= 40
            out.append(f'DH-{i + 1},{6 * i},{10 * (i % 7)},-450,{"F" if lost else "T"},T,T,T,1e-4,{10 ** (0.5 + 2.4 * i / (n - 1)):.4e},1e-4,' + (',' if lost else f'{100 * (3 - k)},{1e6 * (3 - k):.3e}'))
    return '\n'.join(out) + '\n'


def book(sheets):
    """An Excel workbook, [(name, rows), ...], with nothing in it but the cells."""
    out = io.BytesIO()
    esc = lambda s: str(s).replace('&', '&amp;').replace('<', '&lt;').replace('"', '&quot;')
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
        z.writestr('xl/workbook.xml', '<workbook xmlns:r="r"><sheets>' + ''.join(f'<sheet name="{esc(name)}" sheetId="{k + 1}" r:id="r{k + 1}"/>' for k, (name, _) in enumerate(sheets)) + '</sheets></workbook>')
        z.writestr('xl/_rels/workbook.xml.rels', '<Relationships>' + ''.join(f'<Relationship Id="r{k + 1}" Target="worksheets/sheet{k + 1}.xml"/>' for k in range(len(sheets))) + '</Relationships>')
        for k, (_, rows) in enumerate(sheets):
            cell = lambda x, q, r: f'<c r="{chr(65 + q)}{r}"><v>{x}</v></c>' if isinstance(x, (int, float)) else f'<c r="{chr(65 + q)}{r}" t="inlineStr"><is><t>{esc(x)}</t></is></c>'
            z.writestr(f'xl/worksheets/sheet{k + 1}.xml', '<worksheet><sheetData>' + ''.join(f'<row r="{r + 1}">' + ''.join(cell(x, q, r + 1) for q, x in enumerate(row)) + '</row>' for r, row in enumerate(rows)) + '</sheetData></worksheet>')
    return out.getvalue()


def zipped(*files):
    """A zip file of these, (name, content) each."""
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for name, content in files:
            z.writestr(name, content)
    return out.getvalue()


def sheets_of(data):
    """What is in the cells of a workbook the page has saved: {sheet: rows}, numbers as numbers and an empty cell as None."""
    ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    rel = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        shared = [''.join(t.text or '' for t in s.iter(f'{{{ns["m"]}}}t')) for s in ET.fromstring(z.read('xl/sharedStrings.xml'))] if 'xl/sharedStrings.xml' in z.namelist() else []
        where = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
        out = {}
        for s in ET.fromstring(z.read('xl/workbook.xml')).find('m:sheets', ns):
            rows = []
            for row in ET.fromstring(z.read('xl/' + where[s.get(rel)].lstrip('/').removeprefix('xl/'))).iter(f'{{{ns["m"]}}}row'):
                cells = []
                for c in row:
                    letters = re.match(r'[A-Z]+', c.get('r')).group()
                    q = 0
                    for a in letters:
                        q = 26 * q + ord(a) - 64
                    v = c.find('m:v', ns)
                    text = ''.join(t.text or '' for t in c.iter(f'{{{ns["m"]}}}t'))
                    got = shared[int(v.text)] if c.get('t') == 's' else text if c.get('t') == 'inlineStr' else None if v is None or v.text is None else v.text if c.get('t') == 'str' else float(v.text)
                    cells += [None] * (q - 1 - len(cells)) + [got]
                while len(rows) < int(row.get('r')) - 1:
                    rows.append([])
                rows.append(cells)
            out[s.get('name')] = rows
        return out


def rows_of(data):
    return list(csv.reader(io.StringIO(data.decode())))


def num(text):
    """A number as the page writes it."""
    s = str(text).replace(',', '').replace('\u2212', '-').replace('·10', 'e').strip()
    return float(s.translate(str.maketrans('⁰¹²³⁴⁵⁶⁷⁸⁹⁻', '0123456789-')))


# --- the page ---------------------------------------------------------------------------------------------------------

STATUS = "document.getElementById('ecStatus').textContent"
TONE = "document.getElementById('ecStatus').className.replace('ec-status', '').trim()"
MESSAGE = "(document.querySelector('#ecMessage .ec-message-box span') || {}).textContent || ''"
TAB = "document.querySelector('.ec').dataset.tab"
FOCUS = "document.activeElement.id || document.activeElement.dataset.key || document.activeElement.dataset.tab || document.activeElement.textContent"
ERRORS = "[...document.querySelectorAll('.ec-field-error')].map((e) => e.textContent)"
KASE = 'JSON.stringify(EC.C.forJson(ECPage.getState().kase))'
KEY = 'ECPage.getState().run.out.results[0].key'
HYDRO = "ECPage.getState().hydro.map((h) => h.name)"
STALE = "document.getElementById('ecStale').hidden ? '' : document.getElementById('ecStaleText').textContent"
# Whether the run that is shown is what the engine gives for the case, the data and the sulphide as they are.
RIGHT = """(() => { const s = ECPage.getState(); const out = ECModel.evaluateMany(s.hydro.map((h) => h.table), ECCase.sulphide(s.kase).values, s.kase.params);
  return !s.stale && JSON.stringify(out.results.map((r) => r.key)) === JSON.stringify(s.run.out.results.map((r) => r.key)); })()"""
# What is wider than its place: '' or the first of them.
TOO_WIDE = ("(() => { const w = document.documentElement.clientWidth; if (document.documentElement.scrollWidth > w) return 'the page: ' + document.documentElement.scrollWidth;"
            " const inside = (e) => { for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return true; return false; };"
            " const e = [...document.querySelectorAll('.ec *')].find((x) => x.getClientRects().length && x.getBoundingClientRect().right > w + 1 && !inside(x)); return e ? e.id || e.className || e.tagName : ''; })()")


async def drop(p, *files):
    """Files let go over the page, and read: [(name, content), ...] or paths."""
    n = await p.ev('ECPage.getState().hydro.length')
    await p.drop([f if isinstance(f, str) else temp(*f) for f in files])
    return n


async def with_layout(p, *more, **how):
    """The page with the test's own layout in it, and with another realisation for each factor in `more`."""
    await p.open(**how)
    await drop(p, ('layout.csv', as_csv(layout())), *[(f'layout{k + 2}.csv', as_csv(layout(more=x))) for k, x in enumerate(more)])
    await p.need('ECPage.getState().hydro.length', 1 + len(more))
    await p.need(DONE)


async def with_example(p, **how):
    await p.open(**how)
    await p.ev('ECPage.loadExample()')
    await p.need(DONE)


async def unfold(p, *sections):
    """Sections of the settings opened."""
    for s in sections:
        await p.ev(f"document.getElementById('sec-{s}').open = true")


UNDO = "document.getElementById('ecUndo').getAttribute('aria-label')"


async def rewritten(p, field, text):
    """The number of a field typed in other words, and Enter: what stands there then, whether the keyboard is still in
    it, and whether the case and the steps back are as they were."""
    was = [await p.ev(KASE), await p.ev(UNDO)]
    await p.fill(field, text, 'Enter')
    return [await p.until(f"document.querySelector('{field}').value", lambda x: x != text), await p.ev(FOCUS) == field[1:], [await p.ev(KASE), await p.ev(UNDO)] == was]


async def put(p, key, text, leave='Tab'):
    """A parameter typed, and its field left; the section it is in is opened first."""
    await p.ev(f"document.getElementById('ecp-{key}').closest('details').open = true")
    await p.fill(f'#ecp-{key}', text, leave)


async def said(p, words, limit=None):
    """What the message at the foot of the window says, waited for until it has these words."""
    return await p.until(MESSAGE, lambda got: words in str(got), limit)


# --- a first visit ----------------------------------------------------------------------------------------------------

# Chrome's rule for a control inside a <summary> ("An interactive element was found within a <summary> element"): the
# summaries that break it, or ''.
NO_CONTROL_IN_SUMMARY = (
    "[...document.querySelectorAll('summary')].filter((s) => s.querySelector('a[href], audio[controls], button,"
    " details, embed, iframe, img[usemap], input:not([type=hidden]), label, object[usemap], select, textarea,"
    " video[controls], [tabindex], [contenteditable]')).map((s) => s.textContent.trim()).join(' | ')")
# The headings whose (i), in the slot before their <details>, is not centred on the summary's line and at its end, or ''.
HEADING_I_OFF = (
    "[...document.querySelectorAll('.kvot-info-sec > details')].filter((d) => {"
    " const s = d.querySelector(':scope > summary'), b = d.previousElementSibling && d.previousElementSibling.querySelector('.info-btn');"
    " if (!s || !b) return true;"
    " const cs = getComputedStyle(s), r = s.getBoundingClientRect(), q = b.getBoundingClientRect(), px = (v) => parseFloat(v) || 0;"
    " const top = r.top + px(cs.borderTopWidth) + px(cs.paddingTop), bottom = r.bottom - px(cs.borderBottomWidth) - px(cs.paddingBottom), right = r.right - px(cs.borderRightWidth) - px(cs.paddingRight);"
    " return Math.abs((q.top + q.bottom) / 2 - (top + bottom) / 2) > 0.5 || Math.abs(q.right - right) > 0.5;"
    "}).map((d) => d.querySelector('summary').textContent.trim()).join(' | ')")
TABS = {'summary': 'Summary', 'failures': 'Failure times', 'histogram': 'Histogram', 'time': 'Against time', 'distributions': 'Distributions', 'holes': 'Holes', 'compare': 'Compare', 'vary': 'Variations', 'help': 'Help'}
OPEN_TABS = "[...document.querySelectorAll('#ecTabs [role=tab]')].filter((b) => b.getClientRects().length).map((b) => b.textContent.trim() + (b.getAttribute('aria-selected') === 'true' ? '*' : ''))"
# every (i) that is seen, opened and closed again: {its key: what is wrong with it, or ''}
EACH_I = ("Object.fromEntries([...document.querySelectorAll('[data-info-key] .info-btn')].filter((b) => b.getClientRects().length).map((b) => { b.click(); const e = document.querySelector('.info-panel-body');"
          " const got = !e ? 'does not open' : e.scrollWidth > e.clientWidth ? 'wider than the panel' : /undefined|NaN|\\[object/.test(e.textContent) ? e.textContent.match(/.{0,40}(undefined|NaN|\\[object).{0,20}/)[0] : ''; b.click(); return [b.closest('[data-info-key]').dataset.infoKey, got]; }))")

# The settings whose name, arrow, field and (i) lie over each other, by their keys.
ON_EACH_OTHER = ("[...document.querySelectorAll('.ec-param')].filter((r) => { const q = [...r.children].filter((e) => e.getClientRects().length && e.matches('label, .ec-check, .ec-back, input, select, .kvot-info-slot')).map((e) => e.getBoundingClientRect());"
                 " return q.length < 2 || q.some((a, i) => q.slice(i + 1).some((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)); }).map((r) => r.dataset.key)")


@part
async def visit(p, c):
    """A first visit: what the page says before there are data, the made-up layout, and that every tab draws."""
    await p.open()
    c.check('without data the page says what it is for', [await p.shown('#ecStart'), await p.shown('#ecSummaryAll'), await p.ev(STATUS)], [True, False, 'Load hydro data: open a file, or drop one on the page.'])
    c.check('Run waits for them', await p.ev("document.getElementById('ecRun').disabled"))
    c.check('the tabs, the one open marked', await p.ev(OPEN_TABS), [t + ('*' if t == 'Summary' else '') for t in TABS.values()])
    c.check('only the open one is reached by the Tab key', await p.ev("[...document.querySelectorAll('#ecTabs [role=tab]')].filter((b) => b.tabIndex === 0).length"), 1)
    empty = {}
    for tab in ('failures', 'histogram', 'time', 'distributions', 'holes'):
        await p.show(tab)
        empty[tab] = await p.ev("[...document.querySelectorAll('.ec-pane:not([hidden]) > *')].filter((e) => e.getClientRects().length && !e.matches('.ec-toolbar')).map((e) => e.textContent.trim()).filter(Boolean).join('|')")
    c.check('each tab of results says what it will show, and has a button to open data', empty, {
        'failures': 'Load hydro data to see the table of failure times.Open…', 'histogram': 'Load hydro data to see the failure times as a histogram.Open…', 'time': 'Load hydro data to see how the counts build up with time.Open…',
        'distributions': 'Load hydro data to see the distributions over the deposition holes.Open…', 'holes': 'Load hydro data to see every deposition hole.Open…'})
    await p.show('compare')
    c.check('Compare says what it is for', await p.shown('#ecCmpNone'))
    await p.press('#ecCmpNone [data-on-click="ec:keep"]')
    c.check('and that there is no run to keep yet', await said(p, 'Load'), 'Load hydro data first: then there is a run to keep.')
    await p.show('vary')
    c.check('Variations has its setup, and cannot be run', [await p.shown('#ecVarSetup select'), await p.ev("document.getElementById('ecVarRun').disabled"), await p.text('#ecVarNote')], [True, True, 'Load hydro data: open a file, or drop one on the page.'])
    await p.show('summary')
    await p.press('#ecStart [data-on-click="ec:example"]')
    await p.need(DONE)
    c.check('the made-up layout is there at a press, and is run', re.sub(r'in (under )?\d+ ms', 'in N ms', await p.ev(STATUS)), 'Three realisations of a made-up layout are loaded. Done in N ms: 1.237 failed canisters, corrected mean; 150 failure times.')
    c.check('with the numbers the engine gives', [await p.ev(RIGHT), await p.ev(HYDRO)], [True, ['Made-up layout r1', 'Made-up layout r2', 'Made-up layout r3']])
    for name, sees in (('summary', "document.querySelectorAll('#ecCards .ec-card').length === 6 && document.querySelectorAll('#ecSummary table').length === 4"), ('failures', "document.querySelectorAll('#ecFailTable tbody tr').length > 10"),
                       ('histogram', "document.getElementById('ecChartHist').data.length > 5 && document.querySelectorAll('#ecDecadeTable tbody tr').length > 2"), ('time', "document.getElementById('ecChartTime').data.length === 12"),
                       ('distributions', "document.getElementById('ecChartDist').data.length === 1"), ('holes', "document.querySelectorAll('#ecHoleTable tbody tr').length === 300"),
                       ('compare', "document.getElementById('ecCmpNone').getClientRects().length > 0"), ('vary', "document.getElementById('ecVarNote').textContent === '4 runs beside the case itself'"),
                       ('help', "document.querySelectorAll('#ecHelpToc a').length > 20")):
        await p.show(name)
        c.check(f'{name} is drawn', await p.settle(sees), True)
        c.check(f'{name}: its area alone is seen, named by its tab, in the colour of the tab', await p.ev(
            "(() => { const open = [...document.querySelectorAll('.ec-pane')].filter((x) => x.getClientRects().length), b = document.querySelector('#ecTabs [aria-selected=true]');"
            " return [open.length, open[0].getAttribute('role'), open[0].getAttribute('aria-labelledby') === b.id, getComputedStyle(open[0]).backgroundColor === getComputedStyle(b).backgroundColor]; })()"), [1, 'tabpanel', True, True])
    await p.press('#ecTab-help')
    for key, want in (('ArrowRight', 'summary'), ('ArrowRight', 'failures'), ('ArrowLeft', 'summary'), ('End', 'help'), ('Home', 'summary')):
        await p.key(key)
        c.check(f'{key} on the tabs', [await p.ev(TAB), await p.ev(FOCUS)], [want, f'ecTab-{want}'])
    c.check('the build is told at the foot of the Help', await p.ev("document.getElementById('ecBuild').textContent === 'Build ' + ECPage.build + '.'"))


@part
async def panels(p, c):
    """The (i) buttons: that each has a text that opens, says something true and leads to a place in the Help."""
    await with_example(p)
    await drop(p, ('pm.csv', darcytools()))
    await p.need('ECPage.getState().hydro.length', 4)
    await p.need(DONE)
    await p.ev("document.querySelectorAll('.ec-side details.ec-sec').forEach((d) => { d.open = true; })")
    audit = await p.ev('KvotInfo.audit()')
    c.check('every (i) has a text, every "Read more" a place in the Help, none is inside a summary', [audit['noTopic'], audit['brokenMore'], audit['inSummary']], [[], [], []])
    c.check('no control is inside a <summary>', await p.ev(NO_CONTROL_IN_SUMMARY), '')
    c.check('each heading\'s (i) is centred on its line, at its end', await p.ev(HEADING_I_OFF), '')
    c.check('the (i)s of the settings stand under each other', await p.ev("(() => { const r = [...document.querySelectorAll('#ecSideScroll .info-btn')].filter((b) => b.getClientRects().length).map((b) => Math.round(b.getBoundingClientRect().right)); return [r.length > 75, Math.max(...r) - Math.min(...r)]; })()"), [True, 0])
    for w, h in ((1280, 800), (390, 844)):
        await p.size(w, h)
        if w < 800:
            await p.show('settings')
        await p.ev("EC.setParams({ mBuffAdv: 600, buffModel: 'OldKTH', fpcFiltering: false }, 'three')")
        c.check(f'no field, button or name of a setting lies over another, {w} px wide', await p.ev(ON_EACH_OTHER), [])
        c.check('and what a field is too narrow for ends in dots', await p.ev("[...document.querySelectorAll('.ec-param.number input')].filter((e) => e.getClientRects().length && e.scrollWidth > e.clientWidth && (e.value.length < 13 || getComputedStyle(e).textOverflow !== 'ellipsis')).map((e) => e.id + ' ' + e.value)"), [])
        await p.press('#ecUndo')
    await p.size(1280, 800)
    await p.show('summary')
    seen = {}
    for tab in TABS:
        await p.ev(f"ECPage.showTab('{tab}')")
        if tab == 'vary':
            await p.press('#ecVarRun')
            await p.need("!!ECPage.getState().study && !EC.studying()")
        seen.update(await p.ev(EACH_I))
    # those of the sulphide that are there with a distribution that is generated, and with values of one's own
    for table, kind in (('generic', 'shifted-lognormal'), ('generic', 'log10-normal'), ('custom', None)):
        await p.choose('#ecHsTable', table)
        if kind:
            await p.choose('#ecHsKind', kind)
        seen.update(await p.ev(EACH_I))
    await p.give('#ecSeriesFile', [temp('hs.csv', 'low;high\n1e-6;2e-6\n3e-6;4e-5\n')])
    await p.need("document.getElementById('ecHsFileUnitRow').hidden", False)
    seen.update(await p.ev(EACH_I))
    c.check('each (i) opens, with its text no wider than its panel and nothing missing in it', {k: v for k, v in seen.items() if v}, {})
    c.check('and every text has its (i)', sorted(set(await p.ev('Object.keys(EC.TOPICS)')) - set(seen)), [])

    fact = "((label) => { const dt = [...document.querySelectorAll('.info-panel .info-facts dt')].find((d) => d.textContent === label); return dt ? dt.nextElementSibling.textContent : null; })('%s')"
    title = "(document.querySelector('.info-panel .info-panel-title') || {}).textContent || ''"
    await p.press('[data-info-key="p:mBuffAdv"] .info-btn')
    c.check('a parameter\'s: its name, value and names elsewhere', [await p.settle(title, 'Buffer loss for advection'), await p.ev(fact % 'Now'), await p.ev(fact % 'Name in Excel'), await p.ev(fact % 'Name in Python')], ['Buffer loss for advection', '1,200', 'MBuffAdv', 'm_buffadv'])
    await put(p, 'mBuffAdv', '600')
    c.check('it follows a change of the value', await p.settle(fact % 'Now', '600 (changed)'), '600 (changed)')
    await p.press('.info-panel .info-panel-more')
    c.check('Read more leads to that place in the Help', [await p.settle(TAB, 'help'), await p.ev("Math.round(document.getElementById('help-advective').getBoundingClientRect().top - document.getElementById('ecHelpText').getBoundingClientRect().top)")], ['help', 6])
    await p.press('[data-info-key="p:buffModel"] .info-btn')
    marked = "[...document.querySelectorAll('.info-panel .info-choices dt.is-current')].map((d) => d.textContent.split(':')[0])"
    c.check('a choice has its values told, the one in force marked', await p.settle(marked, ['NewKTH']), ['NewKTH'])
    await p.key('Escape')
    c.check('Escape closes the panel, and the keyboard is back at its button', [await p.settle("!!document.querySelector('.info-panel')", False), await p.ev("document.activeElement.dataset.info || ''")], [False, 'p:buffModel'])


@part
async def facts(p, c):
    """What the (i) panels say of the case and of the run: their figures, without a run and with one, and the words that go with how the results are shown."""
    def of(*keys):
        return p.ev(f"Object.fromEntries({json.dumps(keys)}.map((k) => [k, Object.fromEntries(EC.TOPICS[k]().facts.filter(([, v]) => v))]))")
    await p.open()
    there = ('sec:hydro', 'pane:failures', 'pane:histogram')
    c.check('without a run nothing is said of one', await of(*there), {'sec:hydro': {'Realisations': 'none loaded'}, 'pane:failures': {'Rows': 'not run yet'}, 'pane:histogram': {}})
    await drop(p, ('layout.csv', as_csv(layout())), ('layout2.csv', as_csv(layout(more=1.4))))
    await p.need('ECPage.getState().hydro.length', 2)
    await p.need(DONE)
    rows, cans, mean = await p.ev("(() => { const { table, summary } = ECPage.getState().run.out; return [table.length, new Set(table.map((r) => `${r.dfn} ${r.id}`)).size, summary.meanFailedCorrected.mean]; })()")
    c.check('with one its numbers', await of(*there), {'sec:hydro': {'Realisations': '2', 'Holes': '400'}, 'pane:failures': {'Rows': f'{rows:,}'},
            'pane:histogram': {'Rows in the failure table': f'{rows:,}', 'Canisters that fail': f'{cans:,}', 'The bars add up to': fmt4(mean, 4)}})
    await p.show('histogram')
    of_them = "document.getElementById('ecHistReal').selectedOptions[0].text"
    both = [await p.ev(of_them)]
    await p.choose('#ecHistCount', 'rows')
    c.check('failed canisters are a mean over the realisations, rows are those of all of them', [*both, await p.ev(of_them)], ['all, the mean over them', 'all of them together'])
    c.check('the bars that count rows add up to those', (await of('pane:histogram'))['pane:histogram']['The bars add up to'], f'{rows:,}')
    await p.ev("EC.setParams({ fpcFiltering: false, efpcNumber: 3 }, 'two'); 0")
    c.check('how many settings of a section have been changed', await of('sec:rejection', 'sec:buffer'), {'sec:rejection': {'Parameters': '14', 'Changed from the default': '2'}, 'sec:buffer': {'Parameters': '23', 'Changed from the default': 'none'}})
    c.check('the sulphide values of the case', (await of('sec:hs'))['sec:hs'], {'Distribution': 'HSForsmark', 'Values': '46', 'Highest': '0.00012 M', 'Mean': '5.08e-6 M', 'Lowest': '1.25e-7 M'})
    await p.choose('#ecHsTable', 'custom')
    c.check('of a list that is still empty', (await of('sec:hs'))['sec:hs'], {'Distribution': 'own list', 'Values': 'none'})
    await p.fill('#ecHsText', '1e-6 3e-6', 'Tab')
    c.check('and of two', (await of('sec:hs'))['sec:hs'], {'Distribution': 'own list', 'Values': '2', 'Highest': '3e-6 M', 'Mean': '2e-6 M', 'Lowest': '1e-6 M'})
    said_ = {}
    for by in ('hs', 'hsp', 'hsq', 'can'):
        said_[by] = await p.ev(f"(() => {{ ECPage.getState().hist.by = '{by}'; const t = EC.TOPICS['pane:decades'](), s = t.sections[0].list; return [t.title, s.find((x) => x.startsWith('`[HS⁻]`')).split(',')[0], s.some((x) => x.startsWith('`Percentiles`'))]; }})()")
    decades = ['The sulphide decades', '`[HS⁻]`: the decade', False]
    c.check('the groups of the values by how the bars are coloured', said_, {'hs': decades, 'can': decades, 'hsp': ['The sulphide table by percentile', '`[HS⁻]`: the lowest and the highest value of the group', True], 'hsq': ['The sulphide values in equal shares', '`[HS⁻]`: the lowest and the highest value of the group', False]})


@part
async def words(p, c):
    """The Help, and what a screen reader is told: links, captions, names, and the search in the Help."""
    await with_example(p)
    await p.ev("ECPage.getState().view.holesAs = 'one'; EC.keepRun(); 0")
    for tab in TABS:
        await p.show(tab)
    links = await p.ev("[...document.querySelectorAll('#ecHelpText a[href^=\"#\"]')].filter((a) => !document.getElementById(a.getAttribute('href').slice(1))).map((a) => a.getAttribute('href'))")
    c.check('every link inside the Help leads somewhere', links, [])
    c.check('every table says what it is, also to who does not see it', await p.ev("[...document.querySelectorAll('.ec table')].filter((t) => !t.caption || !t.caption.textContent.trim()).map((t) => t.closest('[id]').id)"), [])
    c.check('nothing in the page has the same id twice', await p.ev("(() => { const n = {}; for (const e of document.querySelectorAll('[id]')) n[e.id] = (n[e.id] || 0) + 1; return Object.keys(n).filter((k) => n[k] > 1); })()"), [])
    c.check('every field, button and row of choices has a name', await p.ev(
        "[...document.querySelectorAll('.ec :is(input:not([type=hidden]):not([type=file]), select, textarea, button, [role=radiogroup], [role=tablist], [role=separator])')].filter((e) => !(e.getAttribute('aria-label') || (!e.matches('[role=radiogroup], [role=tablist]') && e.textContent.trim()) || (e.labels && [...e.labels].some((l) => l.textContent.trim())))).map((e) => e.id || e.outerHTML.slice(0, 90))"), [])
    c.check('a heading that is cut short says the whole to who hears it', await p.ev("['dfn', 'hsIndex', 'tFail'].map((k) => document.querySelector(`#ecFailTable thead [data-key=${k}]`).textContent)"), ['Real.: Realisation', 'HS #: Place in the sulphide table, highest first', 'tFail yr'])
    c.check('and nothing has a tooltip in the place of a text', await p.ev("[...document.querySelectorAll('.ec [title]')].filter((e) => !e.closest('.js-plotly-plot') && !e.closest('.kvot-fullwin, .kvot-fullwin-home')).map((e) => e.outerHTML.slice(0, 80))"), [])
    c.check('with its names in the workbook and the port, each said to be that', await p.ev("(() => { const said = Object.fromEntries([...document.querySelectorAll('#ecParamRef tbody tr')].map((r) => [r.querySelector('button').textContent, [...r.querySelectorAll('small')].map((s) => s.textContent).join(', ')])); return ECModel.PARAMS.filter((d) => said[d.label] !== [d.xl && `Excel ${d.xl}`, d.py && `Python ${d.py}`].filter(Boolean).join(', ')).map((d) => [d.label, said[d.label]]); })()"), [])
    c.check('the Help has every parameter in its table', await p.ev("[document.querySelectorAll('#ecParamRef tbody tr').length, ECModel.PARAMS.length].join()"), '68,68')

    # its search
    await p.press('#ecHelpFind')
    await p.type('spalled')
    c.check('words looked for in the Help: the places that have them', [await p.until("document.querySelectorAll('#ecHelpHits a').length", lambda n: n and n > 3) > 3, await p.shown('#ecHelpToc a')], [True, False])
    said_ = await p.text('#ecHelpSaid')
    c.check('and how many', [bool(re.match(r'\d+ places', said_)), await p.ev("document.querySelectorAll('#ecHelpHits a').length === parseInt(document.getElementById('ecHelpSaid').textContent)")], [True, True])
    if not p.browser.webkit:
        c.check('marked where they stand', await p.ev("CSS.highlights.has('ec-found') && [...CSS.highlights.get('ec-found')].every((r) => /spalled/i.test(r.startContainer.data.slice(r.startOffset, r.endContainer === r.startContainer ? r.endOffset : undefined) + (r.endContainer === r.startContainer ? '' : r.endContainer.data)))"))
    await p.key('Enter')
    c.check('Enter goes to the first of them', await p.ev("document.querySelector('#ecHelpHits a').getAttribute('aria-current')"), 'true')
    c.check('which is in sight', await p.ev("(() => { const box = document.getElementById('ecHelpText').getBoundingClientRect(); return [...document.querySelectorAll('#ecHelpText :is(h3, h4, p, li, tr)')].some((e) => { const r = e.getBoundingClientRect(); return /spalled/i.test(e.textContent) && r.top >= box.top && r.top < box.bottom; }); })()"))
    await p.key('Enter')
    now_at = "[...document.querySelectorAll('#ecHelpHits a')].findIndex((a) => a.getAttribute('aria-current'))"
    c.check('and again to the next', await p.ev(now_at), 1)
    if not p.browser.webkit:
        lit = "[...(CSS.highlights.get('ec-found-here') || [])].map((r) => { const y = r.startContainer.parentElement.getBoundingClientRect().top - document.getElementById('ecHelpText').getBoundingClientRect().top; return y > -40 && y < 400; })"
        c.check('whose words are marked otherwise than the rest', [len(await p.ev(lit)) > 0, all(await p.ev(lit))], [True, True])
    await p.fill('#ecHelpFind', 'sulphide')
    n = await p.until("document.querySelectorAll('#ecHelpHits a').length", lambda n: n and n > 12)
    seen = "(() => { const a = document.querySelector('#ecHelpHits [aria-current]').getBoundingClientRect(), b = document.getElementById('ecHelpHits').getBoundingClientRect(); return [a.top >= b.top, a.bottom <= b.bottom]; })()"
    await p.press('#ecHelpHits a:nth-child(3)')
    c.check('a place that is pressed is gone to', [await p.settle(now_at, 2), await p.ev('location.hash')], [2, ''])
    await p.press('#ecHelpFind')
    for _ in range(3):
        await p.key('Enter', SHIFT)
    c.check('Shift+Enter goes back, from the first to the last of them, which the list is moved to', [await p.ev(now_at), await p.ev(seen), await p.ev("document.getElementById('ecHelpHits').scrollTop > 0")], [n - 1, [True, True], True])
    await p.key('Enter')
    c.check('and from there to the first again', [await p.ev(now_at), await p.ev(seen)], [0, [True, True]])
    await p.fill('#ecHelpFind', 'Qeq for an')
    has = lambda hits: any('TR-06-33, TR-10-42 Qeq for an eroded buffer' in x for x in hits)
    c.check('a name with small letters under the line is one word', has(await p.until("[...document.querySelectorAll('#ecHelpHits a')].map((a) => a.textContent)", has)))
    await p.fill('#ecHelpFind', 'xylophone')
    c.check('a word that is not there', [await p.settle("document.getElementById('ecHelpSaid').textContent", 'No place in the Help has this.'), await p.ev("document.querySelectorAll('#ecHelpHits a').length")], ['No place in the Help has this.', 0])
    await p.key('Escape')
    c.check('Escape brings the sections back', [await p.value('#ecHelpFind'), await p.shown('#ecHelpToc a')], ['', True])
    await p.press('#ecHelpToc a[href="#help-vary"]')
    c.check('a section pressed is at the top, and marked, with the address left alone', [await p.settle("Math.abs(document.getElementById('help-vary').getBoundingClientRect().top - document.getElementById('ecHelpText').getBoundingClientRect().top) < 12"), await p.ev("document.querySelector('#ecHelpToc [aria-current]').getAttribute('href')"), await p.ev('location.hash')], [True, '#help-vary', ''])

    # read by scrolling, in a low window, where the list of the sections scrolls as well
    await p.size(1400, 420)
    await p.ev("(() => { const t = document.getElementById('ecHelpText'), h = document.getElementById('help-checking'); t.scrollTop += h.getBoundingClientRect().top - t.getBoundingClientRect().top - 4; })()")
    c.check('scrolled by hand, the section that is read is marked, and in sight in the list', [await p.settle("(document.querySelector('#ecHelpToc [aria-current]') || { hash: '' }).hash", '#help-checking'),
            await p.ev("(() => { const a = document.querySelector('#ecHelpToc [aria-current]').getBoundingClientRect(), b = document.getElementById('ecHelpToc').getBoundingClientRect(); return [a.top >= b.top, a.bottom <= b.bottom, document.getElementById('ecHelpToc').scrollTop > 0]; })()")], ['#help-checking', [True, True, True]])
    await p.ev("document.querySelector('#ecHelpText a[href=\"#help-results\"]').dataset.test = 'one'")
    await p.press('#ecHelpText [data-test="one"]')
    c.check('a link from one place of it to another is followed there', [await p.settle("document.querySelector('#ecHelpToc [aria-current]').hash", '#help-results'), await p.ev('location.hash')], ['#help-results', ''])
    await p.size(1500, 950)

    # from the table of parameters to the field
    await p.ev("[...document.querySelectorAll('#ecParamRef .ec-link')].find((b) => b.textContent.startsWith('Copper thickness')).dataset.test = 'dCan'")
    await p.press('#ecParamRef [data-test="dCan"]')
    c.check('a parameter pressed in the table is found in the settings', [await p.ev(FOCUS), await p.ev("document.getElementById('sec-corrosion').open"), await p.ev("(() => { const r = document.getElementById('ecp-dCan').getBoundingClientRect(), b = document.getElementById('ecSideScroll').getBoundingClientRect(); return r.top > b.top && r.bottom < b.bottom; })()"),
                                                                                      await p.ev("document.getElementById('ecp-dCan').closest('.ec-param').classList.contains('pointed')")], ['ecp-dCan', True, True, True])
    await p.goto('#help-histogram')
    c.check('an address with a place of the Help in it opens there', [await p.settle(TAB, 'help'), await p.settle("Math.abs(document.getElementById('help-histogram').getBoundingClientRect().top - document.getElementById('ecHelpText').getBoundingClientRect().top) < 12")], ['help', True])


# --- the settings -----------------------------------------------------------------------------------------------------

@part
async def typing(p, c):
    """Numbers typed with real keys: how they are read, when they are refused, and that the run follows."""
    await with_layout(p)
    start = await p.ev(KASE)
    was = await p.ev(f'{KEY}.meanFailedCorrected')
    await put(p, 'mBuffAdv', '600')
    c.check('a number typed is the case\'s, and the run follows', [await p.done(), await p.state('kase.params.mBuffAdv'), await p.ev(RIGHT), await p.ev(f'{KEY}.meanFailedCorrected') > was], [True, 600, True, True])
    row = "document.querySelector('.ec-param[data-key=\"mBuffAdv\"]')"
    c.check('the setting is marked as changed, and counted at the head of its section', [await p.ev(f"{row}.classList.contains('changed')"), await p.text('#ecChanged-buffer'), await p.ev(f"{row}.querySelector('.ec-back').getAttribute('aria-label')")], [True, '1 changed', 'Buffer loss for advection back to its default, 1,200 kg'])
    c.check('Undo says what it would undo', await p.ev(UNDO), 'Undo: Buffer loss for advection')
    c.check('the same number in other words is written as the page writes it, and is no change', await rewritten(p, '#ecp-mBuffAdv', '0.6e3 kg'), ['600', True, True])
    await p.press('.ec-param[data-key="mBuffAdv"] .ec-back')
    c.check('its arrow puts it back', [await p.done(), await p.ev(KASE) == start, await p.value('#ecp-mBuffAdv'), await p.ev(f'{KEY}.meanFailedCorrected') == was, await p.text('#ecChanged-buffer')], [True, True, '1200', True, ''])

    for key, typed, value, shown in (
            ('dCan', '47 mm', 0.047, '0.047'), ('dCan', '2.5 cm', 0.025, '0.025'), ('dCan', '0,047', 0.047, '0.047'), ('tFailFilteringLim', '100,000', 1e5, '100000'), ('tFailFilteringLim', '1 000 000', 1e6, '1000000'),
            ('tFailFilteringLim', '0.5 Ma', 5e5, '500000'), ('tFailFilteringLim', '1e6', 1e6, '1000000'), ('dWater', '1e-9 m²/s', 1e-9 * 31536000, '0.031536'), ('fTDilute', '25 %', 0.25, '0.25'), ('fTDilute', '50 %', 0.5, '0.5'), ('mBuffAdv', '1.2·10³', 1200, '1200')):
        await put(p, key, typed)
        await p.done()
        got = await p.state(f'kase.params.{key}')
        c.check(f'“{typed}” is read as {value:g}', [abs(got - value) <= 1e-12 * value, await p.value(f'#ecp-{key}'), await p.ev(ERRORS)], [True, shown, []])
    before, run = await p.ev(KASE), await p.ev('ECPage.getState().run.key')
    for key, typed in (('mBuffAdv', 'much'), ('mBuffAdv', ''), ('mBuffAdv', '-5'), ('mBuffAdv', '12 m'), ('fTDilute', '1.5'), ('efpcNumber', '2.5'), ('dCan', '1.234.5'), ('tFailFilteringLim', '0')):
        await put(p, key, typed)
        got = await p.ev(ERRORS)
        ok = [len(got), bool(got and got[0]), await p.value(f'#ecp-{key}'), await p.ev(f"document.getElementById('ecp-{key}').getAttribute('aria-invalid')"), await p.ev(KASE) == before, await p.ev('ECPage.getState().run.key') == run]
        c.check(f'{key} does not take “{typed}”: it says why, keeps what was typed, and the case and the run stay', ok, [1, True, typed, 'true', True, True])
        c.note(f'“{typed}”: {got}')
        await p.press(f'#ecp-{key}')
        await put(p, key, str(await p.state(f'kase.params.{key}')))
        c.check('until it is put right', [await p.ev(ERRORS), await p.ev(f"['aria-invalid', 'aria-describedby'].map((a) => document.getElementById('ecp-{key}').getAttribute(a))"), await p.ev(KASE) == before], [[], [None, None], True])
    await put(p, 'mBuffAdv', '700')
    await p.done()
    await p.fill('#ecp-mBuffAdv', 'much')
    await p.press('#ecUndo')
    c.check('Undo pressed straight from such a text takes it away, and nothing is said of it', [await p.done(), await p.ev(KASE) == before, await p.value('#ecp-mBuffAdv'), await p.ev(ERRORS)], [True, True, '1200', []])
    for what, press in (('its arrow', lambda: p.press('.ec-param[data-key="mBuffAdv"] .ec-back')), ('another set of settings', lambda: p.menu('ecCaseMenu', 'PSAR settings'))):
        await put(p, 'mBuffAdv', '700')
        await p.done()
        await put(p, 'mBuffAdv', 'much')
        c.check('a text that cannot be read: what the case goes on with is told', [await p.ev(ERRORS), await p.state('kase.params.mBuffAdv')], [['Not a number. The case keeps 700 kg.'], 700])
        await press()
        c.check(f'{what} writes over it', [await p.done(), await p.state('kase.params.mBuffAdv'), await p.value('#ecp-mBuffAdv'), await p.ev(ERRORS)], [True, 1200, '1200', []])

    # a tick, a choice, and what they leave without effect
    await p.press('#ecp-fpcFiltering')
    c.check('a tick', [await p.done(), await p.state('kase.params.fpcFiltering'), await p.ev(RIGHT), await p.ev(f'{KEY}.nReject')], [True, False, True, 1])
    await p.press('#ecp-fpcFiltering')
    await p.choose('#ecp-buffModel', 'OldKTH')
    c.check('a choice', [await p.done(), await p.state('kase.params.buffModel'), await p.ev(RIGHT)], [True, 'OldKTH', True])
    c.check('what makes no difference then says so', [await p.shown('.ec-param[data-key="cIonTemp"] .ec-idle'), await p.text('.ec-param[data-key="cIonTemp"] .ec-idle')], [True, 'Not used by OldKTH.'])
    await p.choose('#ecp-buffModel', 'NewKTH')
    c.check('and no more when it does', await p.settle("document.querySelector('.ec-param[data-key=\"cIonTemp\"] .ec-idle').hidden", True), True)

    # what does not go together
    await put(p, 'rCan', '0.9')
    why = 'The canister, of radius 0.9 m, does not go into a deposition hole of radius 0.875 m with a buffer around it.'
    c.check('two values that do not go together: the case is not run, and why', [await p.settle(STATUS, why), await p.ev(TONE), await p.ev(STALE), await p.shown('#ecStaleRun')],
            [why, 'error', f'These are the results of the run before; the case as it is now cannot be run. {why}', False])
    await put(p, 'rDepHole', '1.2')
    c.check('it is run when they do', [await p.done(), await p.ev(STALE), await p.ev(RIGHT)], [True, '', True])
    # what is odd is told, with a way to put it right
    await put(p, 'fracTemp', '0.3')
    await p.done()
    hint = '.ec-param[data-key="fracGlac"] .ec-hints li'
    c.check('shares that do not add up to 1 are told at the field, at the head of the section and in the Summary', [await p.text(f'{hint} span'), await p.text('#ecChanged-buffer'), await p.ev("[...document.querySelectorAll('#ecSummary .ec-warnings li')].map((e) => e.textContent)")],
            ['The temperate and glacial shares of the dilute time add up to 0.8, not 1.', '1 changed, a note', ['The temperate and glacial shares of the dilute time add up to 0.8, not 1.']])
    await p.press(f'{hint} button')
    c.check('and put right at a press', [await p.done(), await p.state('kase.params.fracGlac'), await p.value('#ecp-fracGlac'), await p.ev(f"document.querySelectorAll('{hint}').length")], [True, 0.7, '0.7', 0])


@part
async def running(p, c):
    """Run as I change, or at a press; the keys; what is typed is not written over."""
    await with_layout(p)
    await p.press('#ecAutoRun')
    was = await p.ev('ECPage.getState().run.key')
    await put(p, 'mBuffAdv', '900')
    c.check('not run as it is changed: the results are those of before, and it says so', [await p.ev(STATUS), await p.ev(STALE), await p.shown('#ecStaleRun'), await p.ev('ECPage.getState().run.key') == was],
            ['Changed: Buffer loss for advection. The results shown are from the run before; press Run.', 'The case has been changed: these are the results of the run before.', True, True])
    for tab in ('failures', 'histogram', 'time', 'distributions', 'holes', 'compare'):
        await p.show(tab)
        c.check(f'also on {tab}', await p.shown('#ecStale'))
    await p.show('help')
    c.check('not over the Help', await p.shown('#ecStale'), False)
    await p.show('summary')
    await p.press('#ecStaleRun')
    c.check('its button runs it', [await p.done(), await p.ev(STALE), await p.ev(RIGHT)], [True, '', True])
    await put(p, 'mBuffAdv', '1000')
    await p.press('#ecRun')
    c.check('and so does Run', [await p.done(), await p.ev(RIGHT)], [True, True])
    await put(p, 'mBuffAdv', '1100')
    await put(p, 'mBuffAdv', '1000')
    c.check('a change taken back needs no run', [await p.ev(STALE), await p.ev(TONE)], ['', 'ok'])
    await put(p, 'mBuffAdv', '1100')
    await p.press('#ecAutoRun')
    c.check('ticked again, the case is run', [await p.done(), await p.state('auto'), await p.ev(RIGHT)], [True, True, True])

    # the line under Run while a run is made, and where it cannot be
    await p.ev("(() => { const s = document.getElementById('ecStatus'); window.__said = []; new MutationObserver(() => window.__said.push(s.textContent)).observe(s, { childList: true, characterData: true, subtree: true }); })()")
    for ms, text, want in ((5000, '40 mm', ['Running…', 'Done']), (3, '41 mm', ['Done'])):
        await p.ev(f'ECPage.getState().run.ms = {ms}; window.__said.length = 0; 0')
        await put(p, 'dCan', text)
        await p.need(DONE)
        c.check('after a long run the next one says that it is under way' if ms > 100 else 'after a short one nothing flickers', [[x.split(' in ')[0] for x in await p.ev('window.__said')], await p.ev(RIGHT)], [want, True])
    await p.ev("window.__timeout = window.setTimeout; window.setTimeout = (f, ms, ...more) => window.__timeout.call(window, f, ms === 120 ? 2500 : ms, ...more); 0")      # a change waits that long for its run
    await put(p, 'dCan', '42 mm')
    await drop(p, ('junk.csv', 'a,b\n1,x\n'))
    seen = [(await p.until(STATUS, lambda s: s.startswith('junk'))).startswith('junk.csv: Not a hydro table'), await p.state('run.kase.params.dCan')]
    await p.need(DONE)
    c.check('a file that cannot be read, opened between a change and its run: why is told, and not lost to the run', [seen, await p.ev(RIGHT), (await p.ev(STATUS)).startswith('junk.csv: Not a hydro table'), 'Done in' in await p.ev(STATUS), await p.ev(TONE)], [[True, 0.041], True, True, True, 'warn'])
    await p.ev('window.setTimeout = window.__timeout; 0')
    await put(p, 'dCan', '41 mm')
    await p.need(DONE)
    c.check('the time is the one the run took', await p.ev("(() => { const { ms } = ECPage.getState().run; return document.getElementById('ecStatus').textContent.startsWith(`Done in ${ms < 1 ? 'under 1' : Math.round(ms)} ms: `); })()"))
    await p.ev("window.__own = [ECModel.evaluateMany, window.reportFailure]; window.__told = []; ECModel.evaluateMany = () => { throw new Error('one of the test'); }; window.reportFailure = (where, e) => window.__told.push(where + ': ' + e.message); 0")
    await put(p, 'dCan', '47 mm')
    c.check('a calculation that fails says so, is reported, and the results are those of before', [await p.settle(STATUS, 'The calculation failed: one of the test'), await p.ev(TONE), await p.ev('window.__told'), await p.ev(STALE)], ['The calculation failed: one of the test', 'error', ['ec:run: one of the test'], 'The case has been changed: these are the results of the run before.'])
    await p.ev('[ECModel.evaluateMany, window.reportFailure] = window.__own; 0')
    await p.press('#ecRun')
    c.check('and another try', [await p.done(), await p.ev(RIGHT), await p.ev(STALE)], [True, True, ''])

    # the keys, and a field that is being typed in
    await p.press('#ecAutoRun')
    mod = META
    await p.fill('#ecp-mBuffAdv', '700')
    c.check('what is being typed is not the case\'s yet', await p.state('kase.params.mBuffAdv'), 1100)
    await p.key('Enter', mod)
    c.check('Cmd+Enter takes it, and runs', [await p.done(), await p.state('kase.params.mBuffAdv'), await p.ev(RIGHT), await p.ev(FOCUS)], [True, 700, True, 'ecp-mBuffAdv'])
    await p.press('#ecAutoRun')
    await p.fill('#ecp-mBuffAdv', '7')
    await p.ev("ECPage.getState().kase.params.fTDilute = 0.4; EC.commit('a test'); 0")
    await p.need(DONE)
    c.check('a run in the meantime leaves a field alone that is typed in', [await p.value('#ecp-mBuffAdv'), await p.ev(FOCUS), await p.state('kase.params.mBuffAdv')], ['7', 'ecp-mBuffAdv', 700])
    await p.key('z', mod)
    c.check('Cmd+Z there is the field\'s own: the case is not stepped back', await p.state('kase.params.fTDilute'), 0.4)
    await p.fill('#ecp-mBuffAdv', '700', 'Tab')
    await p.key('z', mod)
    c.check('elsewhere it undoes the last change', [await p.done(), await p.state('kase.params.fTDilute'), await p.ev(STATUS)][:2] + [(await p.ev(STATUS)).startswith('Undone: a test. Done in')], [True, 0.5, True])
    await p.key('z', mod | SHIFT)
    c.check('and Shift+Cmd+Z does it again', [await p.done(), await p.state('kase.params.fTDilute'), (await p.ev(STATUS)).startswith('Done again: a test. Done in')], [True, 0.4, True])
    await p.key('z', CTRL)
    await p.done()
    await p.key('y', CTRL)
    c.check('as Ctrl+Z and Ctrl+Y do', [await p.done(), await p.state('kase.params.fTDilute')], [True, 0.4])

    # the handle between the settings and the work area
    x, y = await p.at('#ecResize')
    await p.drag(x, y, x + 90, y)
    wide = 'Math.round(document.getElementById("ecSide").getBoundingClientRect().width)'
    c.check('the handle makes the settings wider', [await p.state('sideWidth'), await p.ev(f'{wide} === ECPage.getState().sideWidth')], [440, True])
    await p.key('ArrowLeft')
    c.check('the arrow keys too', await p.state('sideWidth'), 424)
    x, y = await p.at('#ecResize')
    await p.double(x, y)
    c.check('a double-click gives the usual width', [await p.settle('ECPage.getState().sideWidth', None), await p.ev(wide)], [None, 350])


@part
async def finding(p, c):
    """The search for a parameter, the ticks beside it, and the sections."""
    await with_layout(p)
    rows = "[...document.querySelectorAll('.ec-param')].filter((r) => r.getClientRects().length).map((r) => r.dataset.key)"
    sections = "[...document.querySelectorAll('#ecParamSections details')].filter((d) => d.open && d.getClientRects().length).map((d) => d.id)"
    c.check('at first the sections are shut', await p.ev(sections), [])
    await unfold(p, 'misc')
    await p.press('#ecFind')
    await p.type('schatz')
    c.check('words of a name or a description', [await p.settle(rows, ['jExp']), await p.text('#ecFound'), await p.ev(sections)], [['jExp'], '1 parameter', ['sec-buffer']])
    await p.fill('#ecFind', 'FlowConcFact')
    c.check('or the name in the workbook, which is shown then', [await p.settle(rows, ['flowConcFact']), await p.ev("getComputedStyle(document.querySelector('.ec-param[data-key=\"flowConcFact\"] .ec-name')).display !== 'none'")], [['flowConcFact'], True])
    await p.fill('#ecFind', 'smectite rim')
    c.check('several words have all to be there', await p.settle(rows, ['phiR']), ['phiR'])
    await p.fill('#ecFind', 'xylophone')
    c.check('nothing found', [await p.settle("document.getElementById('ecFound').textContent", 'No parameter has this in its name or description.'), await p.ev(rows)], ['No parameter has this in its name or description.', []])
    await p.fill('#ecFind', '')
    c.check('and all as it was when the field is emptied', [await p.settle(sections, ['sec-misc']), await p.text('#ecFound')], [['sec-misc'], ''])
    await p.press('#ecChangedOnly')
    c.check('changed only, with nothing changed', [await p.ev(rows), await p.text('#ecFound')], [[], 'Every parameter is at its default.'])
    await p.ev("EC.setParams({ dCan: 0.025, pessCorrGeo: true, mBuffAdv: 600 }, 'three')")
    c.check('the ones that are changed', [await p.settle(rows, ['mBuffAdv', 'pessCorrGeo', 'dCan']), await p.text('#ecFound')], [['mBuffAdv', 'pessCorrGeo', 'dCan'], '3 parameters'])
    await p.press('#ecChangedOnly')
    names = "[...document.querySelectorAll('.ec-param .ec-name')].filter((e) => e.getClientRects().length).length"
    c.check('the names in Excel and Python are out of the way', await p.ev(names), 0)
    await p.press('#ecShowNames')
    c.check('until they are asked for', await p.ev(names) > 0)
    c.check('each thing said of a parameter has a line of its own', await p.ev("[...document.querySelectorAll('.ec-param')].filter((r) => [...r.childNodes].some((n) => n.nodeType === 3 || (n.tagName === 'P' && !n.hidden && !n.textContent))).map((r) => r.dataset.key)"), [])
    await p.press('#sec-corrosion > summary')
    await p.need("document.getElementById('sec-corrosion').open", True)
    await p.settle("(JSON.parse(localStorage.getItem('%s')).sections || {})['sec-corrosion']" % STORE, True)
    await p.goto()
    c.check('sections and ticks are as they were at the next visit', [await p.ev(sections), await p.state('view.showNames')], [['sec-corrosion', 'sec-misc'], True])
    # from the Summary to a setting
    await drop(p, ('layout.csv', as_csv(layout())))
    await p.need(DONE)
    await p.ev("[...document.querySelectorAll('#ecSummary .ec-link')].find((b) => b.textContent === 'Buffer loss for advection').dataset.test = 'one'")
    await p.press('#ecSummary [data-test="one"]')
    c.check('a setting named in the Summary leads to its field', [await p.ev(FOCUS), await p.ev("document.getElementById('sec-buffer').open")], ['ecp-mBuffAdv', True])
    await p.fill('#ecFind', 'schatz')
    await p.ev("[...document.querySelectorAll('#ecSummary .ec-link')].find((b) => b.textContent === 'Buffer loss for advection').dataset.test = 'one'")
    await p.press('#ecSummary [data-test="one"]')
    c.check('also when the search has it out of sight', [await p.ev(FOCUS), await p.value('#ecFind'), await p.text('#ecFound')], ['ecp-mBuffAdv', '', ''])


@part
async def steps(p, c):
    """Undo and redo over every kind of change, the ready settings, and the case's name."""
    await with_layout(p)
    first = await p.ev(KASE)
    away = 'JSON.stringify(EC.C.forJson({ ...ECPage.getState().kase, name: "" }))'
    await put(p, 'dCan', '25 mm')
    await p.press('#ecp-pessCorrGeo')
    await p.choose('#ecHsTable', 'HSLaxemar')
    await p.fill('#ecCaseName', 'Thin copper', 'Tab')
    await p.menu('ecCaseMenu', 'SR-Site settings')
    await p.done()
    c.check('the SR-Site settings are every parameter at its default but two', [await p.ev('ECPage.changed()'), await p.state('kase.params.buffModel'), await p.state('kase.params.fTDilute'), await p.state('kase.hs.table'), await p.state('kase.name')], [['buffModel', 'fTDilute'], 'OldKTH', 0.25, 'HSLaxemar', 'Thin copper'])
    await p.press('#ecCaseMenu .ec-menu-btn')
    c.check('the menu says that they are the case\'s now', await p.items(), ['Save case, a file', 'Open case…', 'Copy link, to these settings', 'PSAR settings', '(SR-Site settings, as it is)'])
    await p.key('Escape')
    names = ['the settings of SR-Site', 'the name of the case', 'the sulphide distribution', 'Pessimistic corrosion geometry', 'Copper thickness, dCan']
    label = "document.getElementById('ecUndo').getAttribute('aria-label')"
    seen, cases = [], [await p.ev(KASE)]
    for _ in names:
        seen.append((await p.ev(label)).removeprefix('Undo: '))
        await p.press('#ecUndo')
        await p.need(DONE)
        cases.append(await p.ev(KASE))
    c.check('each change is a step back, by its name', seen, names)
    c.check('to the case there was at first, its fields and all', [cases[-1] == first, await p.value('#ecp-dCan'), await p.value('#ecCaseName'), await p.value('#ecHsTable'), await p.ev("document.getElementById('ecUndo').disabled"), await p.ev(RIGHT)], [True, '0.047', '', 'HSForsmark', True, True])
    for k in range(len(names)):
        await p.press('#ecRedo')
        await p.need(DONE)
        if await p.ev(KASE) != cases[-2 - k]:
            c.check(f'step {k + 1} forward again', False)
    c.check('and all of them forward again', [await p.ev(KASE) == cases[0], await p.value('#ecCaseName'), await p.ev("document.getElementById('ecRedo').disabled"), await p.ev(RIGHT)], [True, 'Thin copper', True, True])
    await p.press('#ecUndo')
    await p.need(DONE)
    await put(p, 'dCan', '30 mm')
    c.check('a change after a step back is a new way on', await p.ev("document.getElementById('ecRedo').disabled"), True)
    c.check('the name is what the Summary, the files and the run are called by', [await p.done(), await p.text('#ecRunName'), await p.ev('EC.fileName(ECPage.getState().run)')], [True, 'Thin copper', 'Thin-copper'])
    was = await p.ev('ECPage.getState().run.ms')
    await p.fill('#ecCaseName', '', 'Tab')
    c.check('without one the page says what the case is, and the run needs no other', [await p.settle("document.getElementById('ecRunName').textContent.includes('HSLaxemar')"), await p.ev("document.getElementById('ecCaseName').placeholder") == await p.text('#ecRunName'), await p.ev('ECPage.getState().run.ms') == was], [True, True, True])


@part
async def sulphide(p, c):
    """The sulphide distribution: tables, generated, one's own values, and the series of a file."""
    await with_layout(p)
    note = "document.getElementById('ecHsNote').textContent"
    n = f'{KEY}.nHs'
    c.check('what the table is like is told under it', await p.ev(note), '46 values: highest 0.00012 M, mean 5.08e-6 M, lowest 1.25e-7 M.')
    await p.choose('#ecHsTable', 'HSTest')
    c.check('another table', [await p.done(), await p.ev(n), await p.ev(RIGHT)], [True, 10, True])
    await p.choose('#ecHsTable', 'generic')
    c.check('a generated one, its fields under the list', [await p.done(), await p.ev(n), await p.shown('#ecHsMean'), await p.shown('#ecHsMu'), (await p.ev(note))[:12]], [True, 1000, True, False, '1,000 values'])
    await p.fill('#ecHsMean', '8e-6', 'Tab')
    await p.fill('#ecHsN', '2,000', 'Tab')
    c.check('with other numbers in them', [await p.done(), await p.ev(n), await p.state('kase.hs.generic.mean'), await p.value('#ecHsN'), await p.ev(RIGHT)], [True, 2000, 8e-6, '2000', True])
    c.check('the same number in other words is written as the page writes it, and is no change', await rewritten(p, '#ecHsMean', '0.0000080'), ['8e-6', True, True])
    was = await p.ev(KASE)
    whole = 'The number of values has to be a whole number from 1 to 200,000.'
    for field, typed, why, unit in (('#ecHsN', '12.5', whole, ''), ('#ecHsN', '0', whole, ''), ('#ecHsN', '', whole, ''),
                                    ('#ecHsStd', '0', 'The mean and the standard deviation have to be more than 0.', ' M'), ('#ecHsShift', '-1e-7', 'The shift has to be 0 or more.', ' M')):
        before = await p.value(field)
        await p.fill(field, typed, 'Tab')
        c.check(f'{field} does not take “{typed}”', [await p.ev(ERRORS), await p.ev(KASE) == was], [[f'{why} The case keeps {before}{unit}.'], True])
        await p.fill(field, before, 'Tab')
        c.check('until it is put right', await p.ev(ERRORS), [])
    await p.fill('#ecHsMean', '0.2 mg/L', 'Tab')
    c.check('a mean in mg/L is one in mol/L of sulphur', [await p.done(), abs(await p.state('kase.hs.generic.mean') - 0.2e-3 / 32.066) < 1e-15], [True, True])
    await p.choose('#ecHsKind', 'log10-normal')
    c.check('the other form has other fields', [await p.done(), await p.shown('#ecHsMean'), await p.shown('#ecHsMu'), 'Log10-normal' in await p.ev(note)], [True, False, True, True])

    # values of one's own
    await p.choose('#ecHsTable', 'custom')
    c.check('an own list waits for its values, with the keyboard in it', [await p.settle(STATUS, 'Give the sulphide values under Own list.'), await p.ev(FOCUS), await p.ev(note), await p.ev(STALE) != ''], ['Give the sulphide values under Own list.', 'ecHsText', 'Give the values above.', True])
    await p.type('1e-4 2e-5')
    await p.key('Enter')
    await p.type('3e-6, abc')
    await p.key('Tab')
    c.check('typed values, whatever is between them', [await p.done(), await p.ev('Array.from(ECPage.getState().run.sulphide.values)'), (await p.ev(note)).endswith('1 word in the list is no positive number, and left out.')], [True, [1e-4, 2e-5, 3e-6], True])
    await p.choose('#ecHsUnit', 'µM')
    c.check('in another unit', [await p.done(), await p.ev('ECPage.getState().run.sulphide.values[0]')], [True, 1e-10])
    was = await p.ev(KASE)
    await p.fill('#ecHsText', 'none', 'Tab')
    c.check('words alone are refused, and the list stays', [await p.ev(ERRORS), await p.ev(KASE) == was], [['There is no positive number in it'], True])
    await p.write('#ecHsText', '641 0.5')
    await p.choose('#ecHsUnit', 'mg/L')
    c.check('far more than groundwater has is told, also in the Summary', [await p.done(), await p.ev("document.querySelectorAll('#ecHsOdd li').length"), await p.ev("[...document.querySelectorAll('#ecSummary .ec-warnings li')].some((e) => e.textContent.includes('641 mg/L as sulphur'))")], [True, 1, True])

    # series of a file
    path = temp('kd.xlsx', book([('Glacial', [['Realisation', 'p5 (mM)', 'mean (mM)'], [1, 0.001, 0.002], [2, 0.003, 0.05], [3, 0.0005, 0.004]]), ('Now', [['site A [mM]'], [0.002], [0.09]])]))
    await p.give('#ecSeriesFile', [path])
    c.check('the columns of a workbook join the list, the first of them in use', [await p.settle('ECPage.getState().series.length', 3), await p.done(), await p.ev("[...document.getElementById('ecHsTable').selectedOptions].map((o) => o.textContent)"), await p.ev('Array.from(ECPage.getState().run.sulphide.values)')],
            [3, True, ['Glacial: p5 (mM): 3 values'], [3e-6, 1e-6, 5e-7]])
    c.check('and what was read is told', (await p.ev(STATUS)).split(' Done in')[0], 'kd.xlsx has 3 series of sulphide values: Glacial: p5 (mM) is used, the others are in the list.')
    c.check('the unit is that of the heading: nothing is asked', await p.shown('#ecHsFileUnitRow'), False)
    await p.choose('#ecHsTable', 'series:2')
    c.check('another of them, which is the one chosen in the list', [await p.done(), await p.ev('ECPage.getState().run.sulphide.name'), await p.ev('ECPage.getState().run.sulphide.values[0]'), await p.value('#ecHsTable')], [True, 'site A [mM]', 9e-5, 'series:2'])
    await p.give('#ecSeriesFile', [temp('plain.txt', '0.002\n0.004\n0.0001\n')])
    await p.need("document.getElementById('ecHsFileUnitRow').hidden", False)
    c.check('where the file says no unit the page asks', [await p.done(), await p.shown('#ecHsFileUnit'), await p.ev('ECPage.getState().run.sulphide.values[0]')], [True, True, 0.004])
    await p.choose('#ecHsFileUnit', 'mM')
    c.check('and takes the values in it', [await p.done(), await p.ev('ECPage.getState().run.sulphide.values[0]'), await p.ev(RIGHT)], [True, 4e-6, True])
    await p.press('#ecUndo')
    c.check('a step back is the unit before', [await p.done(), await p.ev('ECPage.getState().run.sulphide.values[0]')], [True, 0.004])
    was = await p.ev(KASE)
    await p.give('#ecSeriesFile', [temp('words.txt', 'nothing here\nat all\n')])
    c.check('a file without numbers is refused, and the case stays', [await p.settle(STATUS, 'words.txt: No column of positive numbers was found in it.'), await p.ev(TONE), await p.ev(KASE) == was], ['words.txt: No column of positive numbers was found in it.', 'error', True])


# --- files ------------------------------------------------------------------------------------------------------------

NOTES = "[...document.querySelectorAll('#ecHydroNotes li')].map((e) => e.textContent)"
HINTS = "[...document.querySelectorAll('#ecHydroHints li')].map((e) => e.querySelector('span').textContent)"
CARDS = "[...document.querySelectorAll('#ecFiles .ec-file summary')].map((e) => [...e.children].map((x) => x.textContent).join(' '))"
ASKED = "((document.querySelector('#ecMessage button') || {}).textContent || '')"


async def told(p):
    """The status, without how long the run took."""
    return re.sub(r'in (under )?[\d,]+ ms', 'in N ms', await p.ev(STATUS))


@part
async def files(p, c):
    """Hydro data opened and dropped: one, several, the same twice, ones that are none; taken out again, and saved."""
    await p.open()
    path = temp('layout.csv', as_csv(layout()))
    where = "document.getElementById('ecDropText').textContent"
    first = await p.ev(where)
    if not p.browser.webkit:      # which has only a drop as a whole
        hint = "getComputedStyle(document.querySelector('.ec'), '::after').content"
        over = []
        for data in ({'items': [{'mimeType': 'text/plain', 'data': 'words'}]}, {'items': [], 'files': [path]}):
            for kind in ('dragEnter', 'dragOver'):
                await p.call('Input.dispatchDragEvent', {'type': kind, 'x': 700, 'y': 300, 'data': {**data, 'dragOperationsMask': 1}})
            over.append(await p.ev(hint))
        await p.ev("window.__off = 0; new MutationObserver(() => { if (!document.querySelector('.ec').classList.contains('dropping')) window.__off++; }).observe(document.querySelector('.ec'), { attributes: true, attributeFilter: ['class'] }); 0")
        for _ in range(9):       # as a browser tells of files that are held still
            await asyncio.sleep(0.15)
            await p.call('Input.dispatchDragEvent', {'type': 'dragOver', 'x': 700, 'y': 300, 'data': {**data, 'dragOperationsMask': 1}})
        c.check('files held over the page: it says what letting go does, and nothing of a text; for as long as they are there', [*over, await p.ev('window.__off'), await p.settle(hint, 'none')], ['none', '"Let go to read the files"', 0, 'none'])
    await p.give('#ecFile', [path])
    c.check('a file that is opened is read and run', [await p.settle('ECPage.getState().hydro.length', 1), await p.done(), await p.ev(RIGHT), await p.ev(CARDS)], [1, True, True, ['r1 layout.csv 200 holes']])
    c.check('what came of it is told', [await told(p), await p.ev(TONE)], ['Done in N ms: 5.27 failed canisters, corrected mean; 8 failure times.', 'ok'])
    c.check('and the place for files says that more can come', [first, await p.ev(where)], ['Drop hydro files here, or', 'Drop more files here, or'])
    await p.press('#ecFiles summary')
    c.check('what is in it is told under its name', await p.ev("[...document.querySelectorAll('#ecFiles .ec-facts dt')].map((e) => e.textContent + ': ' + e.nextElementSibling.textContent)"),
            ['Kind: ConnectFlow CSV', 'Holes: 200', 'With a flowing fracture: 200, 100 %', 'Coordinates: none: no map'])

    # the same again, the same numbers by another name, others beside them
    await drop(p, path)
    c.check('the same file again is not taken twice', [await p.until(STATUS, lambda s: 'loaded already' in s) and (await told(p)).split(' Done')[0], await p.ev(HYDRO)], ['layout.csv is loaded already.', ['layout.csv']])
    await drop(p, ('copy.csv', as_csv(layout())))
    await p.need('ECPage.getState().hydro.length', 2)
    c.check('the same numbers under another name are told to count twice', await p.ev(NOTES), ['r2: The same numbers as layout.csv: the realisation counts twice.'])
    await p.press('#ecFiles li:first-child > button')
    c.check('the first of the two taken out: the note goes', [await p.settle(HYDRO, ['copy.csv']), await p.ev(NOTES), await said(p, 'taken out')], [['copy.csv'], [], 'layout.csv is taken out.'])
    await p.press('#ecMessage button')
    c.check('and Undo brings both back', [await p.settle(HYDRO, ['layout.csv', 'copy.csv']), len(await p.ev(NOTES)), await p.done(), await p.ev(RIGHT)], [['layout.csv', 'copy.csv'], 1, True, True])
    await p.menu('ecHydroMenu', 'Remove all')
    c.check('all taken out: the page is as before them', [await p.settle(HYDRO, []), await p.shown('#ecStart'), await p.shown('#ecSummaryAll'), await p.shown('#ecFiles'), await p.ev("document.getElementById('ecRun').disabled")], [[], True, False, False, True])
    await p.press('#ecMessage button')
    c.check('with a way back', [await p.settle('ECPage.getState().hydro.length', 2), await p.done(), await p.ev(RIGHT)], [2, True, True])
    await p.menu('ecHydroMenu', 'Remove all')
    await p.settle(HYDRO, [])

    await p.ev("(() => { const s = document.getElementById('ecStatus'); window.__said = []; new MutationObserver(() => window.__said.push(s.textContent)).observe(s, { childList: true, characterData: true, subtree: true }); })()")
    await drop(p, *[(f'r{k}.csv', as_csv(layout(more=1 + k / 10))) for k in (10, 2, 1)])
    c.check('several at once, in the order of their numbers', [await p.settle(HYDRO, ['r1.csv', 'r2.csv', 'r10.csv']), await p.done(), await p.ev(RIGHT), (await told(p)).split(' Done')[0]], [['r1.csv', 'r2.csv', 'r10.csv'], True, True, '3 realisations read.'])
    c.check('how far it has come is told meanwhile', (await p.ev('window.__said'))[:3], ['Reading 3 files…', 'Reading 3 files: 1 done…', 'Reading 3 files: 2 done…'])
    await drop(p, ('few.csv', as_csv(layout(50))))
    c.check('of another number of holes: asked whether they belong together', [await p.settle('ECPage.getState().hydro.length', 4), await p.done(), await p.ev(HINTS)], [4, True, ['The realisations have different numbers of holes (50 and 200): are they of the same layout?']])

    # what is no hydro data
    was = await p.ev('ECPage.getState().run.key')
    await drop(p, ('junk.csv', 'a,b\n1,x\n'))
    c.check('a file that is none is refused, with why, and nothing else is changed', [(await p.until(STATUS, lambda s: s.startswith('junk'))).startswith('junk.csv: Not a hydro table'), await p.ev(TONE), await p.ev('ECPage.getState().run.key') == was, await p.ev('ECPage.getState().hydro.length')], [True, 'error', True, 4])
    c.note(await p.ev(STATUS))
    await drop(p, ('junk.csv', 'a,b\n1,x\n'), ('r3.csv', as_csv(layout(more=1.4))))
    c.check('beside a good one: that is read, and the other told', [await p.settle('ECPage.getState().hydro.length', 5), await p.done(), 'junk.csv: Not a hydro table' in await p.ev(STATUS), await p.ev(TONE)], [5, True, True, 'warn'])
    for name, content, why in (('empty.csv', '', 'empty'), ('old.xls', 'x', 'save it as .xlsx or CSV'), ('broken.xlsx', 'no zip', 'cannot be unpacked'), ('none.zip', zipped(('a.txt.bin', 'x')), 'no table in the zip'), ('case.json', '{"a": 1}', 'case')):
        await drop(p, (name, content))
        got = await p.until(STATUS, lambda s: name in s and not s.startswith('Reading'))
        c.check(f'{name} is refused with why, and nothing else is made of it', [why in got, await p.ev(TONE), await p.ev('ECPage.getState().hydro.length'), str(await p.ev(ASKED)).startswith('Use')], [True, 'error', 5, False])
        c.note(got)

    # Excel and zip, and the way back out
    await p.menu('ecHydroMenu', 'Remove all')
    await p.settle(HYDRO, [])
    await drop(p, ('two.xlsx', book([('Notes', [['Read me']]), ('PM1', layout(120)), ('PM2', layout(120, 1.3))])))
    c.check('every sheet of a workbook that is a table is a realisation', [await p.settle('ECPage.getState().hydro.length', 2), await p.done(), await p.ev(HYDRO), await p.ev(RIGHT)], [2, True, ['two.xlsx [PM1]', 'two.xlsx [PM2]'], True])
    key = await p.ev('JSON.stringify(ECPage.getState().run.out.results.map((r) => r.key))')
    out = await p.saved(p.menu('ecHydroMenu', 'Save as CSV'))
    inside = zipfile.ZipFile(io.BytesIO(out[0][2]))
    c.check('several are saved in one zip file, by their names', [out[0][0], out[0][1], inside.namelist()], ['hydro_data.zip', 'application/zip', ['two.xlsx-PM1_hydro.csv', 'two.xlsx-PM2_hydro.csv']])
    await p.menu('ecHydroMenu', 'Remove all')
    await p.settle(HYDRO, [])
    await drop(p, ('hydro_data.zip', out[0][2]))
    c.check('which gives the same results when it is opened', [await p.settle('ECPage.getState().hydro.length', 2), await p.done(), await p.ev('JSON.stringify(ECPage.getState().run.out.results.map((r) => r.key))') == key], [2, True, True])
    await p.press('#ecFiles li:last-child > button')
    await p.need('ECPage.getState().hydro.length', 1)
    out = await p.saved(p.menu('ecHydroMenu', 'Save as CSV'))
    rows = rows_of(out[0][2])
    c.check('one is saved as it is', [out[0][0], out[0][1].split(';')[0], rows[0][:4], len(rows)], ['two.xlsx-PM1_hydro_hydro.csv', 'text/csv', ['POINT', 'OKFLAG', 'U0', 'QEQ'], 121])

    # what is under the pointer drawn anew while files are held there, as when a run comes to its end: the piece the files are given to is gone
    n = await p.ev('ECPage.getState().hydro.length')
    await p.ev("for (const kind of ['dragenter', 'dragover']) addEventListener(kind, (ev) => { const e = document.elementsFromPoint(ev.clientX, ev.clientY).find((x) => x.matches('.ec *')); window.__anew = (window.__anew || 0) + 1; e.replaceWith(e.cloneNode(true)); }); 0")
    await drop(p, ('held.csv', as_csv(layout(more=1.7))))
    c.check('files let go over something that has just been drawn anew are read all the same', [await p.settle('ECPage.getState().hydro.length', n + 1), await p.ev('window.__anew > 1'), await p.done()], [n + 1, True, True])


@part
async def darcy(p, c):
    """A DarcyTools table: which particle speaks for a hole, and how large the layout is."""
    await p.open()
    await drop(p, ('pm.csv', darcytools()))
    await p.need('ECPage.getState().hydro.length', 1)
    await p.need(DONE)
    holes = "ECPage.getState().hydro[0].table"
    c.check('its three particles a hole are one hole', [await p.ev(f'{holes}.n'), await p.ev(f'{holes}.format'), await p.ev(RIGHT)], [80, 'DarcyTools dtpm', True])
    c.check('its two settings are there', [await p.shown('#ecParticles'), await p.shown('#ecTotalHoles'), await p.value('#ecParticles')], [True, True, 'first'])
    await p.press('#ecFiles summary')
    c.check('holes in the file, and of the layout', [t for t in await p.ev("[...document.querySelectorAll('#ecFiles .ec-facts dt')].map((e) => e.textContent + ': ' + e.nextElementSibling.textContent)") if t.startswith(('Holes', 'Particles'))], ['Holes: 60 in the file, 80 with the empty ones', 'Particles of a hole: 3'])
    lost = '20 holes are left out, though another of their particles reached the surface: only the first is used.'
    odd = "[...document.querySelectorAll('#ecSummary .ec-warnings li')].map((e) => e.textContent)"
    c.check('that the first particle alone leaves holes out is told, under the files and in the Summary', [await p.ev(HINTS), lost in await p.ev(odd), sum('20 holes' in t for t in await p.ev(odd))], [[lost], True, 2])
    c.check('with two ways to put it right', await p.ev("[...document.querySelectorAll('#ecHydroHints button')].map((e) => e.textContent)"), ['Use the particle of lowest F', 'Use the first that got there'])
    fail = await p.ev(f'{KEY}.nFailedHighestHs')
    await p.press('#ecHydroHints button')
    c.check('one of them pressed', [await p.done(), await p.value('#ecParticles'), await p.ev(HINTS), await p.ev(RIGHT), await p.ev(f'{KEY}.nFailedHighestHs') > fail], [True, 'min', [], True, True])
    for how in ('median', 'mean', 'first-valid', 'first'):
        await p.choose('#ecParticles', how)
        c.check(f'the particles as {how}', [await p.done(), await p.state('hydro[0].table.meta.particles'), await p.ev(RIGHT)], [True, how, True])

    await p.fill('#ecTotalHoles', '100', 'Tab')
    c.check('a larger layout: more empty holes', [await p.done(), await p.ev(f'{holes}.n'), await p.ev(f'{KEY}.nTot'), await p.ev(RIGHT)], [True, 100, 100, True])
    for typed in ('12.5', 'many', '-3'):
        await p.fill('#ecTotalHoles', typed, 'Tab')
        c.check(f'a layout is not of “{typed}” holes', [await p.ev(ERRORS), await p.ev(f'{holes}.n'), await p.value('#ecTotalHoles')], [['It has to be a whole number, or empty.'], 100, typed])
    await p.fill('#ecTotalHoles', '40', 'Tab')
    c.check('fewer than there are in the file: told, and it is as the file says', [await p.done(), await p.ev(f'{holes}.n'), (await p.ev(NOTES))[0]], [True, 80, 'The layout size given, 40, is less than the 60 holes of the file, and is not used.'])
    await p.fill('#ecTotalHoles', '', 'Tab')
    c.check('empty: as the file says', [await p.done(), await p.ev(f'{holes}.n'), await p.ev(ERRORS), any('layout size' in n for n in await p.ev(NOTES))], [True, 80, [], False])
    out = await p.saved(p.menu('ecHydroMenu', 'Save as CSV'))
    key = await p.ev(f'JSON.stringify({KEY})')
    await p.menu('ecHydroMenu', 'Remove all')
    await p.settle(HYDRO, [])
    await drop(p, (out[0][0], out[0][2]))
    await p.need('ECPage.getState().hydro.length', 1)
    c.check('saved, it gives the same results when it is read again', [await p.done(), await p.ev(f'JSON.stringify({KEY})') == key], [True, True])


@part
async def lists(p, c):
    """A list of holes to reject and sulphide values, by their buttons and let go over the page."""
    await with_layout(p)
    await unfold(p, 'rejection')
    c.check('without a list', [await p.text('#ecInflowNote'), await p.shown('#ecInflowOut')], ['No list of holes', False])
    was = await p.ev(f'{KEY}.nReject')
    path = temp('in.txt', '# flow into the hole\n180\n181\n999\n')
    await drop(p, path)
    c.check('a file of numbers alone is not taken for a list without asking', [await said(p, 'in.txt'), await p.ev(ASKED), await p.ev(TONE), await p.state('kase.inflow')], ['in.txt is no hydro table. Are its numbers the holes to reject for high inflow?', 'Use it as that list', 'error', None])
    await p.press('#ecMessage button')
    c.check('yes: they are rejected', [await p.settle("(ECPage.getState().kase.inflow || {}).name", 'in.txt'), await p.done(), await p.ev(f'{KEY}.nReject') - was, await p.state('kase.params.highFlowFiltering'), await p.ev(RIGHT)], ['in.txt', True, 2, True, True])
    c.check('and how many of them there are', [await p.text('#ecInflowNote'), (await told(p)).split(' Done')[0]], ['in.txt: 3 holes, 2 found in the data', '3 holes of in.txt are rejected for high inflow.'])
    await drop(p, ('more.csv', as_csv(layout(more=1.2))))
    await p.need('ECPage.getState().hydro.length', 2)
    c.check('it holds for a table that comes later', [await p.done(), await p.ev('ECPage.getState().run.out.results.map((r) => r.key.nReject)'), await p.ev(RIGHT)], [True, [was + 2, was + 2], True])
    await p.press('#ecInflowOut')
    c.check('taken away', [await p.done(), await p.ev(f'{KEY}.nReject'), await p.text('#ecInflowNote'), await p.state('kase.params.highFlowFiltering'), await p.ev(RIGHT)], [True, was, 'No list of holes', False, True])
    await p.press('#ecUndo')
    c.check('and back', [await p.done(), await p.ev(f'{KEY}.nReject'), await p.text('#ecInflowNote')], [True, was + 2, 'in.txt: 3 holes, 2 found in the data'])
    await p.give('#ecInflowFile', [temp('all.txt', '\n'.join(str(k + 1) for k in range(200)))])
    c.check('by its button: a list of every hole leaves nothing to run', [await p.settle("(ECPage.getState().kase.inflow || {}).name", 'all.txt'), await p.done(), await p.ev(f'{KEY}.nAccepted'), 'every hole is rejected' in await p.ev(STATUS)], ['all.txt', True, 0, True])
    c.check('which the Summary has words for, and no number that is none', [await p.ev("/NaN|undefined|Infinity/.test(document.getElementById('ecSummary').textContent + document.getElementById('ecCards').textContent)")], [False])
    await p.give('#ecInflowFile', [temp('words.txt', '# nothing\n')])
    c.check('a list without an ID', [await p.until(STATUS, lambda s: 'words.txt' in s and not s.startswith('Reading')), await p.ev(TONE), await p.state('kase.inflow.name')], ['words.txt: There are no hole IDs in it.', 'error', 'all.txt'])
    await p.press('#ecInflowOut')
    await p.need(DONE)

    await drop(p, ('kd.csv', 'cdf;HS one;HS two\n0,1;1e-6;2e-6\n0,9;3e-6;4e-5\n'))
    c.check('a file with sulphide values is asked about too', [await said(p, 'kd.csv'), await p.ev(ASKED)], ['kd.csv is no hydro table. It has 2 columns that can be sulphide values.', 'Use them'])
    await p.press('#ecMessage button')
    c.check('yes: the first of them is the distribution, and the others are in the list', [await p.settle('ECPage.getState().series.length', 2), await p.done(), await p.ev('Array.from(ECPage.getState().run.sulphide.values)'), await p.ev(RIGHT)], [2, True, [3e-6, 1e-6], True])
    await p.write('#ecHsTable', 'series:1')
    c.check('chosen there', [await p.done(), await p.ev('Array.from(ECPage.getState().run.sulphide.values)')], [True, [4e-5, 2e-6]])
    # the file changed and opened anew: its values are the new ones
    await p.give('#ecSeriesFile', [temp('kd.csv', 'cdf;HS one;HS two\n0,1;5e-6;6e-6\n0,9;7e-6;8e-5\n')])
    c.check('opened anew after a change, the new values are used', [await p.settle('ECPage.getState().run && ECPage.getState().run.sulphide.values[0]', 7e-6), await p.done(), await p.ev('ECPage.getState().series.length'), await p.ev(RIGHT)], [7e-6, True, 2, True])
    await p.give('#ecSeriesFile', [temp('kd.csv', 'cdf;HS one;HS two\n0,1;5e-6;6e-6\n0,9;8e-6;8e-5\n')])
    c.check('also where only a value of the series in use is another', [await p.settle('ECPage.getState().run.sulphide.values[0]', 8e-6), await p.done(), await p.ev(RIGHT)], [8e-6, True, True])
    await p.give('#ecInflowFile', [temp('again.txt', '180\n')])
    await p.need("(ECPage.getState().kase.inflow || {}).name", 'again.txt')
    await p.need(DONE)
    one = await p.ev(f'{KEY}.nReject')
    await p.give('#ecInflowFile', [temp('again.txt', '180\n181\n182\n')])
    c.check('and so is a list of holes', [await p.settle('ECPage.getState().kase.inflow.ids.length', 3), await p.done(), await p.ev(f'{KEY}.nReject') - one, await p.ev(RIGHT)], [3, True, 2, True])


@part
async def handed(p, c):
    """A file that the site's front page hands over: the drag it makes by itself, with real files in it."""
    await p.open()
    hand = ("((name, text, type) => { const to = document.querySelector('.ec'), data = new DataTransfer(); data.items.add(new File([text], name, { type }));"
            " for (const kind of ['dragover', 'dragenter', 'dragover', 'drop']) to.dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: data })); return to.classList.contains('dropping'); })(%s, %s, %s)")
    c.check('hydro data', [await p.ev(hand % (json.dumps('layout.csv'), json.dumps(as_csv(layout())), json.dumps('text/csv'))), await p.settle(HYDRO, ['layout.csv']), await p.done()], [False, ['layout.csv'], True])
    case = await p.ev("EC.C.toFile({ ...EC.C.copy(ECPage.getState().kase), name: 'From elsewhere', params: { ...ECPage.getState().kase.params, dCan: 0.02 }, hydroFiles: ['layout.csv'] })")
    await p.ev(hand % (json.dumps('x_case.json'), json.dumps(case), json.dumps('application/json')))
    c.check('a case', [await p.settle('ECPage.getState().kase.name', 'From elsewhere'), await p.done(), await p.state('kase.params.dCan'), await p.ev(RIGHT), await p.shown('#ecCaseNotes')], ['From elsewhere', True, 0.02, True, False])


# --- a case as a file, as a link, and from one visit to the next ------------------------------------------------------

KEPT = '(() => { const series = []; return JSON.stringify([ECPage.getState().kept.map((r) => EC.keptForJson(r, series)), series]); })()'
CASE_NOTES = "document.getElementById('ecCaseNotes').hidden ? [] : [...document.querySelectorAll('#ecCaseNotes li')].map((e) => e.textContent)"


@part
async def cases(p, c):
    """A case saved and opened, copied as a link and opened from one, and what is told of one that is not whole."""
    await with_layout(p)
    await p.fill('#ecCaseName', 'Fall 1: tunn', 'Tab')
    await put(p, 'dCan', '25 mm')
    await p.choose('#ecHsTable', 'generic')
    await p.fill('#ecHsMean', '8e-6', 'Tab')
    await p.give('#ecInflowFile', [temp('in.txt', '3\n4\n')])
    await p.need("(ECPage.getState().kase.inflow || {}).name", 'in.txt')
    await p.need(DONE)
    kase, key = await p.ev(KASE), await p.ev(f'JSON.stringify({KEY})')
    name, kind, data = (await p.saved(p.menu('ecCaseMenu', 'Save case')))[0]
    doc = json.loads(data)
    c.check('a case is saved under its name, with the names of the data it was run with', [name, kind.split(';')[0], doc['app'], doc['name'], doc['params']['dCan'], doc['hydroFiles'], doc['inflow']['ids']], ['Fall-1-tunn_case.json', 'application/json', 'kvot-erosion-corrosion', 'Fall 1: tunn', 0.025, ['layout.csv'], ['3', '4']])
    await p.menu('ecCaseMenu', 'PSAR settings')
    await p.choose('#ecHsTable', 'HSTest')
    await p.fill('#ecCaseName', 'Another', 'Tab')
    await p.need(DONE)
    await p.give('#ecCaseFile', [temp(name, data)])
    c.check('opened again it is the same case, and gives the same', [await p.settle('ECPage.getState().kase.name', 'Fall 1: tunn'), await p.done(), await p.ev(KASE) == kase, await p.ev(f'JSON.stringify({KEY})') == key, await p.value('#ecp-dCan'), await p.value('#ecHsMean'), await p.text('#ecInflowNote')],
            ['Fall 1: tunn', True, True, True, '0.025', '8e-6', 'in.txt: 2 holes, 2 found in the data'])
    c.check('that is told, with nothing to add', [(await told(p)).split(' Done')[0], await p.ev(CASE_NOTES)], ['The case Fall 1: tunn is opened.', []])
    await p.press('#ecUndo')
    c.check('and can be undone', [await p.done(), await p.state('kase.name'), await p.state('kase.hs.table')], [True, 'Another', 'HSTest'])

    # one that does not fit
    odd = {**doc, 'name': 'Odd', 'params': {**doc['params'], 'dCan': -1, 'fTDilute': 'half', 'notHere': 3}, 'hydroFiles': ['r1.ptb', 'r2.ptb'], 'hs': {'table': 'file', 'file': {'name': 'site', 'from': 'kd.xlsx', 'values': [], 'n': 40}}, 'version': 99}
    await drop(p, ('odd_case.json', json.dumps(odd)))
    c.check('what of a case could not be used is told', [await p.settle('ECPage.getState().kase.name', 'Odd'), await p.ev(CASE_NOTES)], ['Odd', [
        'It was saved by a later version of the page.', 'Not known here, and left out: notHere.', 'Fraction of time dilute and Copper thickness, dCan could not be used, and are at the default.',
        'It was made with hydro data that are not loaded here: r1.ptb and r2.ptb.']])
    c.check('and that it waits for its sulphide values', [await p.ev(TONE), (await p.ev(STATUS)).split('opened. ')[-1], await p.text('#ecHsOdd')], ['error', *['The sulphide series site, 40 values, is not here: open kd.xlsx to use it.'] * 2])
    await drop(p, ('kd.xlsx', book([('HS', [['other', 'site'], [1e-5, 3e-5], [2e-6, 4e-6]])])))
    c.check('with that series the rest of it is run', [await p.settle('ECPage.getState().kase.hs.file.values.length', 2), await p.done(), await p.state('run.sulphide.name'), await p.state('kase.params.dCan'), await p.ev(RIGHT), len(await p.ev(CASE_NOTES))], [2, True, 'site', 0.047, True, 4])
    await p.press('#ecCaseNotes button')
    c.check('and the notes can be put away', [await p.shown('#ecCaseNotes'), await p.ev('ECPage.getState().notes')], [False, None])

    # a link
    await p.press('#ecUndo')
    await p.press('#ecUndo')
    await p.need(DONE)
    await drop(p, (name, data))
    await p.settle('ECPage.getState().kase.name', 'Fall 1: tunn')
    url = await p.copied(p.menu('ecCaseMenu', 'Copy link'))
    c.check('Copy link: an address with the case in it', [bool(re.fullmatch(r'http://127\.0\.0\.1:\d+/[\w/.-]*erosion_corrosion\.html#case=z[\w-]+', url)), len(url) < 1500, await said(p, 'Copied')], [True, True, 'Copied: a link that opens the page with these settings, without the hydro data.'])
    c.note(f'{len(url)} characters')
    link = '#' + url.split('#')[1]
    await p.ev('localStorage.clear()')
    await p.goto(link)
    c.check('it opens the page with the case, and says that the data are elsewhere', [await p.settle('ECPage.getState().kase.name', 'Fall 1: tunn'), await p.ev(KASE) == kase, await p.ev(CASE_NOTES), await p.ev('location.hash')], ['Fall 1: tunn', True, ['It was made with hydro data that is not loaded here: layout.csv.'], ''])
    c.check('in the line under Run too', await p.ev(STATUS), 'The case Fall 1: tunn of the link is opened. Load hydro data: open a file, or drop one on the page.')
    await drop(p, ('layout.csv', as_csv(layout())))
    await p.need('ECPage.getState().hydro.length', 1)
    c.check('with the data it gives the same', [await p.done(), await p.ev(f'JSON.stringify({KEY})') == key], [True, True])
    await p.press('#ecUndo')
    c.check('and Undo brings back the case there was before it', [await p.done(), await p.state('kase.name'), await p.ev('ECPage.changed()')], [True, '', []])
    await p.goto(link[:len(link) // 2])
    c.check('a link that was cut short', [await said(p, 'link'), await p.ev('ECPage.changed()'), await p.ev('location.hash')], ['The link holds no case, or not the whole of one: it may have been cut short on the way.', [], ''])
    await p.ev(f'location.hash = {json.dumps(link)}')
    c.check('and one followed while the page is open', [await p.settle('ECPage.getState().kase.name', 'Fall 1: tunn'), await p.settle('location.hash', '')], ['Fall 1: tunn', ''])
    await p.give('#ecInflowFile', [temp('many.txt', '\n'.join(str(k) for k in range(1, 402)))])
    await p.need('(ECPage.getState().kase.inflow || { ids: [] }).ids.length', 401)
    url = await p.copied(p.menu('ecCaseMenu', 'Copy link'))
    c.check('what a link has no room for is told', [len(url) < 1500, await said(p, 'no room')], [True, 'The link is copied. It has no room for the 401 holes of the list many.txt: who opens it needs the file they are from, or a saved case.'])


@part
async def stores(p, c):
    """What the page keeps from one visit to the next, a store of the page as it was, and stores that hold rubbish."""
    await with_layout(p, 1.3)
    await p.fill('#ecCaseName', 'Kept case', 'Tab')
    await put(p, 'mBuffAdv', '700')
    await p.press('#ecSummaryAll [data-on-click="ec:keep"]')
    await p.show('distributions')
    await p.choose('#ecDistWhich', 'velocity')
    await p.show('histogram')
    await p.choose('#ecHistBy', 'canister')
    await p.settle("JSON.parse(localStorage.getItem('%s')).hist.by" % STORE, 'canister')
    kase, kept = await p.ev(KASE), await p.ev(KEPT)
    await p.goto()
    c.check('the next visit has the case, the tab and how things were shown', [await p.ev(KASE) == kase, await p.ev(TAB), await p.state('view.distWhich'), await p.state('hist.by'), await p.value('#ecCaseName'), await p.value('#ecp-mBuffAdv')], [True, 'histogram', 'velocity', 'canister', 'Kept case', '700'])
    c.check('and the runs that were kept, but no hydro data', [await p.ev(KEPT) == kept, await p.ev(HYDRO), await p.ev(STATUS)], [True, [], 'Load hydro data: open a file, or drop one on the page.'])
    await p.show('compare')
    c.check('which can be compared', await p.ev("document.querySelectorAll('#ecCmpFull tbody tr, #ecCmpList li, #ecCmpList tbody tr').length") > 0)

    # runs kept with something odd in them
    odd = [{'slot': 0}, {'slot': 8}, {'slot': -2}, {'slot': 1.5}, {'slot': '3'}, {'slot': 7}, {'n': 'x', 'tLim': None, 'sulphide': None, 'from': None, 'plain': None}]
    await p.ev("(() => { const s = JSON.parse(localStorage.getItem('%s')); s.kept = %s.map((x, k) => ({ ...s.kept[0], slot: -1, ...x, name: `run ${k}` })); localStorage.setItem('%s', JSON.stringify(s)); })()" % (STORE, json.dumps(odd), STORE))
    await p.goto()
    c.check('a kept run with an odd number for its colour has none', await p.ev('ECPage.getState().kept.map((r) => r.slot)'), [0, -1, -1, -1, -1, 7, -1])
    c.check('and what it lacks is as it usually is', await p.ev('(({ name, n, tLim, sulphide, from, plain }) => [name, n, tLim, sulphide, from, plain])(ECPage.getState().kept[6])'), ['run 6', 1, 1e6, '', '', False])

    # the store of the page as it was
    old = {'params': {'mBuffAdv': 600, 'buffModel': 'OldKTH', 'fTDilute': 0.25}, 'hs': {'table': 'generic', 'generic': {'kind': 'shifted-lognormal', 'mean': 6e-6, 'std': 1.3e-5, 'shift': 1e-7, 'n': 500, 'mu10': -5.9, 'sigma10': 0.5}, 'customText': '1e-6', 'customUnit': 'M'}, 'totalHoles': '8000', 'autoRun': False, 'tab': 'failures', 'hist': {'by': 'hsq', 'divisions': '3'}, 'sideWidth': 400, 'sections': {'sec-buffer': True}}
    await p.ev(f"localStorage.clear(); localStorage.setItem('kvot-ec-v1', {json.dumps(json.dumps(old))})")
    await p.goto()
    c.check('what the page kept as it was is taken over, once', [await p.state('kase.params.mBuffAdv'), await p.ev('ECPage.changed()'), await p.state('kase.hs.table'), await p.state('kase.hs.generic.n'), await p.state('kase.totalHoles'), await p.state('auto'), await p.ev(TAB), await p.state('hist.by'), await p.state('sideWidth'), await p.ev("document.getElementById('sec-buffer').open"), await p.ev("localStorage.getItem('kvot-ec-v1')")],
            [600, ['buffModel', 'mBuffAdv', 'fTDilute'], 'generic', 500, '8000', False, 'failures', 'hsq', 400, True, None])
    c.check('with the tick beside Run', await p.ev("document.getElementById('ecAutoRun').checked"), False)

    # rubbish
    bad = {'kase': {'name': 5, 'params': {'dCan': 'x', 'fTDilute': 7, 'zzz': 1, 'mBuffAdv': None}, 'hs': {'table': 'file', 'file': {'name': 3}}, 'inflow': {'ids': 'no'}, 'totalHoles': -4, 'particles': 'all'}, 'auto': 'yes', 'tab': 'nowhere', 'view': {'distWhich': 'zzz', 'timeAt': 5, 'holesAs': 'x'}, 'hist': [1], 'kept': [1, {'a': 2}, None, {'kase': {}, 'key': []}], 'plan': {'kind': 'zzz', 'x': {'key': 7}}, 'sideWidth': 'wide', 'sections': 3}
    for what, text in (('of other kinds of things', json.dumps(bad)), ('cut short', '{"kase": {"par'), ('a list', '[1, 2]'), ('nothing', 'null'), ('a number', '7')):
        await p.ev(f"localStorage.clear(); localStorage.setItem('{STORE}', {json.dumps(text)})")
        await p.goto()
        c.check(f'a store that is {what}: the page is as at a first visit', [await p.ev('ECPage.changed()'), await p.ev(TAB), await p.state('kase.hs.table'), await p.state('view.distWhich'), await p.ev('ECPage.getState().kept.length'), await p.ev(ERRORS)], [[], 'summary', 'HSForsmark', 'tAdv', 0, []])
        await p.ev('ECPage.loadExample()')
        c.check('and works', [await p.done(), await p.ev(RIGHT)], [True, True])
        for tab in ('distributions', 'compare', 'vary'):
            await p.show(tab)
        await p.show('summary')


@part
async def room(p, c):
    """A browser that has little room for the page, or none, or does not let it keep anything."""
    small = "const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (String(v).length > 6000) throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); };"
    await with_layout(p, before=small)
    await put(p, 'mBuffAdv', '650')
    for k in range(3):
        await put(p, 'dCan', str(0.03 + k / 1000))
        await p.need(DONE)
        await p.press('#ecSummaryAll [data-on-click="ec:keep"]')
    c.check('with little room the case is kept before the runs', [await p.state('full'), await p.ev("JSON.parse(localStorage.getItem('%s')).kase.params.mBuffAdv" % STORE), await p.ev("JSON.parse(localStorage.getItem('%s')).kept.length" % STORE)], [True, 650, 0])
    await p.show('compare')
    c.check('and Compare says so', [await p.shown('#ecCmpFull'), await p.ev('ECPage.getState().kept.length')], [True, 3])
    kept_ = "(({ kase, plan }) => [kase.params.mBuffAdv, kase.hs.table, kase.hs.customText.length, !!plan])(JSON.parse(localStorage.getItem('%s')))" % STORE
    await p.choose('#ecHsTable', 'custom')
    await p.fill('#ecHsText', '1e-6 3e-6', 'Tab')
    await p.show('vary')
    await p.choose('#ecVarSetup .ec-vary-line:nth-child(1) select', 'dCan')
    c.check('the case with the sulphide values typed for it, and what is to be varied', await p.settle(kept_, [650, 'custom', 9, True]), [650, 'custom', 9, True])
    await p.write('#ecHsText', ' '.join(['1.23e-6'] * 1000))
    c.check('where they alone are too many the settings are kept without them', await p.settle(kept_, [650, 'custom', 0, False]), [650, 'custom', 0, False])
    await p.close()
    p.errors, p.console = [], []
    await with_layout(p, before="Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } });")
    await put(p, 'mBuffAdv', '650')
    c.check('without a store the page works all the same', [await p.done(), await p.ev(RIGHT), await p.state('kase.params.mBuffAdv')], [True, True, 650])
    await p.show('compare')
    c.check('and says nothing of runs that are not kept, of which there are none', await p.shown('#ecCmpFull'), False)


# --- the results ------------------------------------------------------------------------------------------------------

def years(x):
    return f'{x:,.0f}'


def fmt4(x, digits=4):
    """A number as the page writes it, with four digits or so many."""
    if x == 0:
        return '0'
    if abs(x) >= 1000:
        return f'{x:,.0f}'
    if abs(x) < 1e-4:
        m, e = f'{x:.{digits - 1}e}'.split('e')
        return f'{float(m):g}e{int(e)}'
    return f'{float(f"{x:.{digits}g}"):g}'


def five(x):
    return fmt4(x, 5)


TABLES = """Object.fromEntries([...document.querySelectorAll('.ec-pane:not([hidden]) table')].filter((t) => t.getClientRects().length).map((t) => [t.caption ? t.caption.textContent : '',
  [...t.rows].map((r) => [...r.cells].map((c) => c.textContent.trim()))]))"""


@part
async def summary(p, c):
    """The Summary: of ten realisations and of one, against the engine's own numbers; how it leads on; the odd cases."""
    more = [1.05, 1.1, 1.2, 1.3, 1.4, 0.9, 0.8, 0.7, 0.6]
    await with_layout(p, *more, width=1280, height=800)
    keys = await p.ev('ECPage.getState().run.out.results.map((r) => r.key)')
    mean = lambda k: sum(x[k] for x in keys) / len(keys)
    of = lambda k: (min(x[k] for x in keys), mean(k), max(x[k] for x in keys))
    early = [x['earliestFailure'] for x in keys if x['nFailRows']]
    cards = await p.ev("[...document.querySelectorAll('#ecCards .ec-card')].map((e) => [...e.children].map((x) => x.textContent))")
    c.check('ten realisations: the cards are means, with the least and the most under them', cards, [
        ['Failed canisters, corrected mean', fmt4(mean('meanFailedCorrected')), f"{fmt4(of('meanFailedCorrected')[0])} to {fmt4(of('meanFailedCorrected')[2])}"], ['The same at 100,000 years', '0', 'in every realisation'],
        ['Fail at the highest sulphide', fmt4(mean('nFailedHighestHs')), f"{of('nFailedHighestHs')[0]} to {of('nFailedHighestHs')[2]}"], ['Earliest failure, years', years(min(early)), f'{10 - len(early)} realisations without a failure'],
        ['Advective positions at 1,000,000 years', fmt4(mean('nAdvAtLim')), f"{of('nAdvAtLim')[0]} to {of('nAdvAtLim')[2]}"], ['Rejected positions', '2', '1 % of 200']])
    tables = await p.ev(TABLES)
    steps_ = {r[0]: r[1:4] for r in tables['From all positions to the failed canisters'][1:]}
    three = lambda k: [fmt4(x) for x in of(k)]
    c.check('how the holes fall away: least, mean and most', [steps_[k] for k in ('All positions', 'Accepted', 'Advective in 1,000,000 years', 'With a path to the surface', 'Mean number of failed canisters', 'Corrected')],
            [['200'] * 3, ['198'] * 3, three('nAdvAtLim'), three('nFailedHighestHs'), three('meanFailed'), three('meanFailedCorrected')])
    falls = tables['From all positions to the failed canisters'][1:]
    bars = await p.ev("[...document.querySelectorAll('.ec-funnel .ec-share')].map((e) => [e.textContent, parseFloat(e.querySelector('i i').style.width)])")
    c.check('beside each step its share of the one before, in words and as a bar; and the last two stand out', [[r[4] for r in falls] == ['', *[x for x, _ in bars], ''], [r[0] for r, (x, w), a in zip(falls[1:], bars, falls) if not abs(num(x.rstrip(' %')) - 100 * num(r[2]) / num(a[2])) < 0.06 or not abs(w - num(x.rstrip(' %'))) < 0.06],
                                                                                                                await p.ev("[...document.querySelectorAll('.ec-funnel tr.total')].map((r) => r.cells[0].textContent)")], [True, [], ['Mean number of failed canisters', 'Corrected']])
    reals = tables['The realisations']
    c.check('a row for each realisation, with its own numbers', [reals[1:][k] for k in range(10)], [
        [f'r{k + 1}', 'layout.csv' if not k else f'layout{k + 1}.csv', '200', '2', str(x['nAdvAtLim']), fmt4(x['meanFailedCorrected']), str(x['nFailedHighestHs']), years(x['earliestFailure']) if x['nFailRows'] else 'none', str(x['nFailRows'])] for k, x in enumerate(keys)])
    c.check('the run by its name, as the menus have it', await p.text('#ecRunName'), 'NewKTH · HSForsmark')
    c.check('what each criterion does: on or off, the holes it holds for, and how that varies', [tables['What each rejection criterion does'], await p.ev("[...document.querySelectorAll('.ec-rejection tr.dim')].map((r) => r.cells[0].textContent)")], [[
        ['Criterion', '', 'holds for, mean', 'only this one', 'could fail', 'holds when'], ['FPC', 'on', '1', '1', '0.8 0–1', 'FPC is 1 or 2'], ['EFPC', 'on', '1', '1', '0.8 0–1', 'EFPC is 5 or more'],
        ['Fracture length', 'on', '0', '0', '0', 'FLEN is over 999 m'], ['T/L', 'on', '0', '0', '0', 'T is over 1e-6 m²/s and FLEN over 443.1 m'], ['Darcy flux', 'off', '0', '0', '0', 'U0 is over 0.01 m/yr'],
        ['Inflow', 'off', '0', '0', '0', 'the hole is in the inflow list']], ['Darcy flux', 'Inflow']])
    key = {r[0]: r[1:4] for r in tables['Key outputs']}
    c.check('the key outputs: least, mean and most; one number where all have the same; of a yes or no whether any has it', [key[k] for k in (
        '', 'Failed canisters', 'Mean number at 1,000,000 years, corrected', 'Failure times in the table', 'Earliest failure time (years)', 'Rejected', 'EFPC edge positions among the failed?', 'Highest sulphide concentration (M)')], [
        ['least', 'mean', 'most'], [''] * 3, [five(x) for x in of('meanFailedCorrected')], [five(x) for x in of('nFailRows')], [years(x) for x in (min(early), sum(early) / len(early), max(early))], ['', '2', ''], ['', 'in some', ''], ['', '0.0001201', '']])
    c.check('and what they are, in words', next(r for r in tables['Key outputs'] if r[0] == 'Rejected'), ['Rejected', '', '2', '', 'By the criteria that are on.'])
    c.check('at 1280 px nothing is cut off, and no row is higher than two lines', [await p.ev(TOO_WIDE), await p.ev("Math.max(...[...document.querySelectorAll('#ecSummary tr')].map((r) => r.getBoundingClientRect().height)) < 50"),
                                                                                    await p.ev("[...document.querySelectorAll('#ecSummary .ec-table-wrap')].filter((e) => e.scrollWidth > e.clientWidth + 1).length")], ['', True, 0])
    c.check('and the whole tab scrolls as one', await p.ev("(() => { const e = document.getElementById('ecPane-summary'); return e.scrollHeight > e.clientHeight && getComputedStyle(e).overflowY === 'auto'; })()"))

    await p.choose('#ecp-buffModel', 'OldKTH')
    await put(p, 'fTDilute', '0.25')
    await p.done()
    tables = await p.ev(TABLES)
    changed = next((v for k, v in tables.items() if any('Buffer loss model' in r[0] for r in v)), None)
    c.check('the settings that are not the usual ones are listed first, with the usual', [r[:3] for r in (changed or [])[:4]], [['Setting', 'here', 'usual'], ['Buffer loss model', 'OldKTH', 'NewKTH'], ['Fraction of time dilute', '0.25', '0.5']])
    # to a realisation's holes
    await p.ev("[...document.querySelectorAll('#ecSummary table')].find((t) => t.caption.textContent === 'The realisations').querySelectorAll('tbody tr')[1].querySelector('.ec-link').dataset.test = 'r2'")
    await p.ev("ECPage.getState().view.holesAs = 'one'")
    await p.press('#ecSummary [data-test="r2"]')
    c.check('a realisation pressed leads to the table of its holes', [await p.settle(TAB, 'holes'), await p.state('view.holeReal'), await p.shown('#ecHoleTable table')], ['holes', '1', True])

    # one, and cases that come to little
    await p.show('summary')
    for _ in more[1:]:
        await p.press('#ecFiles li:last-child > button')
    await p.need('ECPage.getState().hydro.length', 2)
    await p.need(DONE)
    keys = await p.ev('ECPage.getState().run.out.results.map((r) => r.key)')
    c.check('of two as well, what is under each figure is of both', await p.ev("[...document.querySelectorAll('#ecCards .ec-card')].slice(0, 5).map((e) => (e.children[2] || {}).textContent)"),
            ['{} to {}'.format(*(fmt4(x) for x in of('meanFailedCorrected')[::2])), 'in every realisation', '{} to {}'.format(*of('nFailedHighestHs')[::2]), 'the latest first failure: ' + years(max(x['earliestFailure'] for x in keys)), '{} to {}'.format(*of('nAdvAtLim')[::2])])
    await p.press('#ecFiles li:last-child > button')
    await p.menu('ecCaseMenu', 'PSAR settings')
    await p.need('ECPage.getState().hydro.length', 1)
    await p.need(DONE)
    tables = await p.ev(TABLES)
    c.check('one realisation: one column, and no table of realisations', [tables['From all positions to the failed canisters'][0], 'The realisations' in tables, await p.text('#ecRunWhat')], [['', 'positions', 'of those before', ''], False, 'layout.csv, 200 deposition holes'])
    one = await p.ev(KEY)
    c.check('and the key outputs of it in one', [next(r for r in tables['Key outputs'] if r[0] == k) for k in ('', 'Mean number at 1,000,000 years', 'Earliest failure time (years)', 'Rejected', 'EFPC edge positions among the failed?')], [
        ['', '', ''], ['Mean number at 1,000,000 years', five(one['meanFailed']), 'Failure times divided by the number of sulphide values: each hole gives the share of the distribution that fails it in time.'],
        ['Earliest failure time (years)', years(one['earliestFailure']), ''], ['Rejected', '2', 'By the criteria that are on.'], ['EFPC edge positions among the failed?', 'yes', '']])
    odd = {}
    for what, sets in (('nothing fails', {'tFailFilteringLim': 1000}), ('every hole is rejected', {'highDarcyFiltering': True, 'darcyFilterLim': 0}), ('advective from the start', {'initialAdvection': True}), ('no filter at all', {k: False for k in ('fpcFiltering', 'efpcFiltering', 'fracLenFiltering', 'transFiltering', 'okFlagFiltering', 'tFailFiltering')})):
        await p.ev(f"EC.setParams({json.dumps(sets)}, 'a test')")
        await p.need(DONE)
        text = await p.ev("document.getElementById('ecCards').textContent + document.getElementById('ecSummary').textContent")
        odd[what] = [bool(re.search('NaN|undefined|Infinity|null|1e99', text)), await p.ev(RIGHT)]
        if what == 'nothing fails':
            c.check('no failure has no time', [next(r[1] for r in (await p.ev(TABLES))['Key outputs'] if r[0] == 'Earliest failure time (years)'), await p.ev("[...document.querySelectorAll('#ecCards .ec-card')].map((e) => [...e.children].map((x) => x.textContent)).find((x) => x[0] === 'Earliest failure, years').slice(1)")], ['none', ['none', 'in 1,000 years']])
        await p.press('#ecUndo')
        await p.need(DONE)
    c.check('cases that come to nothing, or to much, have words and numbers all the same', odd, {k: [False, True] for k in odd})


@part
async def failures(p, c):
    """The table of failure times: its rows, sorting, a hole looked for, more of them, and what it says when it is empty."""
    await with_layout(p, 1.2)
    await p.choose('#ecHsTable', 'generic')
    await p.need(DONE)
    await p.show('failures')
    total, holes = await p.ev("[ECPage.getState().run.out.table.length, new Set(ECPage.getState().run.out.table.map((r) => r.dfn + '|' + r.id)).size]")
    rows = await p.table('#ecFailTable table')
    c.check('its first rows, of all there are', [await p.text('#ecFailNote'), len(rows) - 1, await p.text('#ecFailMore span')], [f'{total:,} failure times of {holes} holes', 300, f'The first 300 of {total:,}.'])
    first = await p.ev('ECPage.getState().run.out.table[0]')
    c.check('a row is the engine\'s, as the page writes numbers', rows[1][:7], ['1', '1', str(first['id']), years(first['tFail']), years(first['tAdv']), years(first['tCorr']), fmt4(first['hs'])])
    heads = rows[0]
    k = next(i for i, h in enumerate(heads) if h.startswith('tFail'))
    await p.press('#ecFailTable th button[data-key="tFail"]')
    rows = await p.table('#ecFailTable table')
    least = await p.ev('Math.min(...ECPage.getState().run.out.table.map((r) => r.tFail))')
    c.check('sorted by a heading: the least first', [rows[1][k], await p.ev(f"document.querySelectorAll('#ecFailTable th')[{k}].getAttribute('aria-sort')")], [years(least), 'ascending'])
    await p.ev("document.querySelector('#ecFailTable th button[data-key=\"tFail\"]').focus()")   # where a press does not put the keyboard, in Safari
    await p.key('Enter')
    rows = await p.table('#ecFailTable table')
    c.check('and by the keyboard the other way, the keyboard still on the heading', [rows[1][k], await p.ev(f"document.querySelectorAll('#ecFailTable th')[{k}].getAttribute('aria-sort')"), await p.ev(f"document.querySelectorAll('#ecFailTable th')[{k}].contains(document.activeElement)")],
            [years(await p.ev('Math.max(...ECPage.getState().run.out.table.map((r) => r.tFail))')), 'descending', True])
    await p.press('#ecFailMore button')
    c.check('more of them at a press', [await p.settle("document.querySelectorAll('#ecFailTable tbody tr').length", min(1300, total)), await p.ev("document.getElementById('ecFailMore').hidden")], [min(1300, total), total <= 1300])
    await p.fill('#ecFailFind', '19')
    n = await p.ev("ECPage.getState().run.out.table.filter((r) => String(r.id).includes('19')).length")
    c.check('a hole looked for by its ID', [await p.until("parseInt(document.getElementById('ecFailNote').textContent.replace(/,/g, ''))", lambda x: x == n) == n, await p.ev("[...document.querySelectorAll('#ecFailTable tbody tr')].every((r) => r.cells[2].textContent.includes('19'))")], [True, True])
    await p.fill('#ecFailFind', '777')
    c.check('one that is not there', await p.settle("document.getElementById('ecFailNote').textContent", 'No hole has this in its ID.'), 'No hole has this in its ID.')
    await p.fill('#ecFailFind', '')
    await p.choose('#ecFailReal', '1')
    c.check('of one realisation', [await p.settle("[...document.querySelectorAll('#ecFailTable tbody tr')].every((r) => r.cells[1].textContent === '2')"), await p.text('#ecFailNote')],
            [True, await p.ev("(() => { const t = ECPage.getState().run.out.table.filter((r) => r.dfn === 2); return t.length.toLocaleString('en') + ' failure times of ' + new Set(t.map((r) => r.id)).size + ' holes'; })()")])
    await p.press('#ecFailTable tbody tr:first-child .ec-link')
    c.check('a row leads to all that is known of the hole', [await p.settle(TAB, 'holes'), await p.state('view.holesAs'), await p.state('view.holeReal'), await p.value('#ecOneId') != ''], ['holes', 'one', '1', True])
    await p.show('failures')
    await p.ev("EC.setParams({ tFailFilteringLim: 1000 }, 'a test')")
    c.check('without a failure it says so', [await p.done(), await p.shown('#ecFailTable'), await p.text('#ecFailEmpty')], [True, False, 'No canister fails in 1,000 years: the table is empty.'])
    await p.press('#ecUndo')
    await p.press('#ecFiles li:last-child > button')
    await p.need('ECPage.getState().hydro.length', 1)
    await p.ev("EC.setParams({ dCan: 0.003 }, 'a test')")
    await p.need(DONE)
    n = await p.ev('ECPage.getState().run.out.table.length')
    more = "[document.querySelectorAll('#ecFailTable tbody tr').length, document.getElementById('ecFailMore').hidden ? '' : document.getElementById('ecFailMore').textContent]"
    seen = [await p.ev(more)]
    while seen[-1][1] and len(seen) < 9:
        await p.press('#ecFailMore button')
        seen.append(await p.until(more, lambda x: x[0] > seen[-1][0]))
    want = [300 + 1000 * k for k in range((n - 301) // 1000 + 1)]
    c.check('of thousands, a thousand more at each press, and then the rest', [n > 1300, seen], [True, [*([m, f'The first {m:,} of {n:,}.' + ('Show 1,000 more' if n - m > 1000 else 'Show the rest')] for m in want), [n, '']]])
    c.check('one realisation has no column for which it is', (await p.table('#ecFailTable table'))[0][:3], ['Index', 'ID', 'tFail yr'])


# --- the failure histogram --------------------------------------------------------------------------------------------

BARS = "document.getElementById('ecChartHist').data.filter((t) => t.type === 'bar' && t.yaxis === 'y2')"
BARS_SUM = BARS + '.reduce((s, t) => s + t.y.reduce((a, v) => a + (v || 0), 0), 0)'
HIST = 'EC.histogramView().h'
# The entries of the legend as text, and the cells of the table of sulphide groups under the chart (Plotly sets a
# superscript off with zero-width spaces).
LEGEND = "[...document.querySelectorAll('#ecChartHist .legendtext')].map((e) => e.textContent.replace(/\\u200b/g, ''))"
GROUPS = "[...document.querySelectorAll('#ecDecadeTable tbody tr:not(.total)')].map((r) => [...r.cells].map((c) => c.textContent))"
# What each entry's colour is of the bars, by the bars themselves.
SHARES = ("(() => { const sum = new Map(" + BARS + ".map((t) => [t.legendgroup, t.y.reduce((a, v) => a + (v || 0), 0)])); const all = [...sum.values()].reduce((a, b) => a + b, 0);"
          " return " + HIST + ".groups.filter((g) => sum.has(g.key)).map((g) => EC.fmt(100 * sum.get(g.key) / all, 3) + ' %'); })()")


def close(a, b, tol=1e-9):
    return isinstance(a, (int, float)) and isinstance(b, (int, float)) and abs(a - b) <= tol * max(abs(b), 1e-300)


async def values(p, n):
    """The generated sulphide distribution, with n values."""
    await p.choose('#ecHsTable', 'generic')
    await p.write('#ecHsN', str(n))
    await p.need(f'{KEY}.nHs', n)
    await p.need(DONE)


async def hist(p, id_, value):
    await p.choose(id_, value)
    await p.settle("!!document.getElementById('ecChartHist')._fullLayout")


@part
async def histogram(p, c):
    """The failure histogram: what the bars add up to, however they are counted and coloured, and what is under them."""
    await with_layout(p)
    await values(p, 1000)
    await p.show('histogram')
    await p.need(BARS + '.length > 2')
    mean = await p.ev(f'{KEY}.meanFailedCorrected')
    n, cans = await p.ev(f'[{KEY}.nFailRows, {HIST}.canisters.length]')
    c.check('the bars add up to the corrected mean', close(await p.ev(BARS_SUM), mean))
    c.check('which is said over them', (await p.ev("document.querySelector('#ecChartHist .annotation-text').textContent")), f'The bars add up to {fmt4(mean)}, the corrected mean at 1,000,000 years')
    c.check('a colour for each sulphide decade', await p.ev(f'{BARS}.length === {HIST}.bands.length'))
    shares, legend, groups = await p.ev(SHARES), await p.ev(LEGEND), await p.ev(GROUPS)
    c.check('the legend gives each its share of the bars, and says that it does', [[x.split(': ')[1] for x in legend], await p.ev("document.querySelector('#ecChartHist .legendtitletext').textContent")], [shares, 'Share of the failures'])
    c.check('the table under the chart has the same shares, beside those of the sulphide values', [[g[3] for g in groups], [g[2] for g in groups], [g[0] for g in groups]], [shares, await p.ev(f"{HIST}.bands.map((b) => EC.fmt(100 * b.n / 1000, 3) + ' %')"), [x.split(': ')[0] for x in legend]])
    c.check('the highest decade is on top of the stacks', await p.ev(f'(() => {{ const b = {BARS}.map((t) => t.legendgroup), g = {HIST}.groups; return b[b.length - 1] === g[0].key && b[0] === g[g.length - 1].key; }})()'))
    c.check('the total: every value, every row, every canister', await p.ev("[...document.querySelector('#ecDecadeTable tr.total').cells].map((x) => x.textContent)"), ['All', '1,000', '100 %', '100 %', fmt4(mean), f'{n:,}', f'{cans:,}'])
    c.check('several rows to a canister, more than eight canisters', n > cans > 8)
    c.check('every decade of the share is written beside the curves', sorted(await p.ev(ticks('Hist', 'x2')), key=float), ['0.1', '1', '10', '100'])
    await hist(p, '#ecHistCount', 'rows')
    c.check('counted as rows they add up to those of the failure table', [await p.ev(BARS_SUM), await p.ev("document.querySelector('#ecChartHist .legendtitletext').textContent")], [n, 'Share of the rows'])
    await hist(p, '#ecHistCount', 'uncorrected')
    c.check('uncorrected, to the mean number of failed canisters', close(await p.ev(BARS_SUM), await p.ev(f'{KEY}.meanFailed')))
    await hist(p, '#ecHistCount', 'corrected')

    # by canister
    await hist(p, '#ecHistBy', 'canister')
    legend, shares = await p.ev(LEGEND), await p.ev(SHARES)
    c.check('by canister: eight on their own, and the rest in one', [len(legend), legend[-1], [x.split(': ')[1] for x in legend] == shares, close(await p.ev(BARS_SUM), mean)], [9, f'{cans - 8} other canisters: {shares[-1]}', True, True])
    click = ("((i, clicks) => { const t = document.querySelectorAll('#ecChartHist .legend .traces')[i].querySelector('.legendtoggle'), r = t.getBoundingClientRect();"
             " for (let n = 1; n <= clicks; n++) for (const kind of ['mousedown', 'mouseup']) t.dispatchEvent(new MouseEvent(kind, { bubbles: true, cancelable: true, view: window, button: 0, clientX: r.left + 10, clientY: r.top + r.height / 2, detail: n })); })(%d, %d)")
    full = "document.getElementById('ecChartHist')._fullData"
    hidden = full + ".filter((t) => t.visible === 'legendonly').map((t) => t.legendgroup + ':' + t.type + ':' + t.xaxis).sort().join(' ')"
    seen = '[...new Set(' + full + ".filter((t) => t.visible === true).map((t) => t.legendgroup))].sort().join(' ')"
    keys = await p.ev(f'{HIST}.groups.map((g) => g.key)')
    await p.ev(click % (0, 1))
    want = ' '.join(sorted(f'{keys[0]}:{t}' for t in ('bar:x', 'scatter:x', 'scatter:x2')))
    c.check('a press on a canister in the legend hides its bars, curve and dot', await p.settle(hidden, want), want)
    await p.ev(click % (0, 1))
    await p.settle(hidden, '')
    await p.ev(click % (1, 2))
    want = ' '.join(sorted([keys[1], 'hs-table']))
    c.check('two quick ones show it alone, with the sulphide table', await p.settle(seen, want), want)
    await asyncio.sleep(0.4)                                                    # else Plotly takes the next two for a third and a fourth
    await p.ev(click % (1, 2))
    want = ' '.join(sorted(keys + ['hs-table']))
    c.check('and again all of them', await p.settle(seen, want), want)

    rows = await p.table('#ecCanisterTable table')
    c.check('a row for each canister, and their sum', [len(rows) - 2, rows[-1][:5]], [cans, ['', f'{cans} canisters', '', fmt4(mean), f'{n:,}']])
    c.check('with the colours of the chart for the eight', await p.ev("[...document.querySelectorAll('#ecCanisterTable tbody .ec-key-fill')].filter((e) => e.style.background || e.style.backgroundColor || e.getAttribute('style')).length"), 8)
    k = next(i for i, h in enumerate(rows[0]) if h.startswith('Earliest'))
    await p.press('#ecCanisterTable th button[data-key="earliest"]')
    c.check('sorted by the earliest failure', (await p.table('#ecCanisterTable table'))[1][k], years(await p.ev(f'Math.min(...{HIST}.canisters.map((x) => x.earliest))')))

    # the bins
    await p.press('#ecHistLog')
    c.check('a linear axis has bins in years, from 0', [await p.settle("[...document.getElementById('ecHistBins').options].map((o) => o.textContent)", ['50,000 years', '20,000 years', '10,000 years']), await p.ev(f'[{HIST}.edges[0], {HIST}.edges.length]'), close(await p.ev(BARS_SUM), mean)],
            [['50,000 years', '20,000 years', '10,000 years'], [0, 51], True])
    await hist(p, '#ecHistBins', 'fine')
    c.check('finer ones', [await p.ev(f'{HIST}.edges.length'), close(await p.ev(BARS_SUM), mean)], [101, True])
    await p.press('#ecHistLog')
    await hist(p, '#ecHistBins', 'medium')
    c.check('a logarithmic one, tenths of a decade', [await p.ev("document.getElementById('ecHistBins').selectedOptions[0].textContent"), await p.ev("document.getElementById('ecChartHist').layout.xaxis.ticktext.every((t) => /^[\\d,.]+$|<sup>/.test(t))")], ['1/10 decade', True])
    # twice the values: twice the rows, the same bars
    await values(p, 2000)
    await p.need(BARS + '.length > 2')
    c.check('twice the sulphide values give about twice the rows', 1.8 < await p.ev(f'{KEY}.nFailRows') / n < 2.3)
    c.check('and the bars add up to the same within five per cent', [close(await p.ev(BARS_SUM), await p.ev(f'{KEY}.meanFailedCorrected')), abs(await p.ev(BARS_SUM) / mean - 1) < 0.05], [True, True])

    # files
    name, kind, data = (await p.saved(p.menu('histogram', 'Bars')))[0]
    rows = rows_of(data)
    c.check('the bins as a CSV file: a column for each colour, and a total', [name, rows[0][:2], len(rows[0]), rows[0][-1], close(sum(float(r[-1]) for r in rows[1:]), await p.ev(f'{HIST}.total'), 1e-12)],
            ['layout_NewKTH_shifted-lognormal_histogram.csv', ['From (yr)', 'To (yr)'], 12, 'Total (failed canisters, corrected)', True])
    name, kind, data = (await p.saved(p.menu('histogram', 'Canisters')))[0]
    rows = rows_of(data)
    c.check('and the canisters', [name.endswith('_canisters.csv'), rows[0][:5], len(rows) - 1, close(sum(float(r[4]) for r in rows[1:]), await p.ev(f'{HIST}.total'), 1e-12)], [True, ['Realisation', 'ID', 'Rows', 'Share', 'FailedCorrected'], await p.ev(f'{HIST}.canisters.length'), True])
    # its (i) marks what is chosen
    await p.press('[data-info-key="pane:histogram"] .info-btn')
    marked = "[...document.querySelectorAll('.info-panel dt.is-current')].map((d) => d.textContent)"
    c.check('its (i) marks the choices in force', await p.until(marked, lambda x: len(x or []) == 2), ['failed canisters, corrected', 'canister'])
    await hist(p, '#ecHistBy', 'hs')
    c.check('following a change', await p.settle(marked + '[1]', '[HS⁻] decade'), '[HS⁻] decade')


# of each colour the curves are drawn in: its group, whether that is the colour of the group's bars, and the highest and lowest [HS-] of them
CURVES = """(() => { const all = document.getElementById('ecChartHist').data; const bars = all.filter((t) => t.type === 'bar');
  return all.filter((t) => t.mode === 'lines' && t.xaxis === 'x').map((t) => { const y = t.y.filter((x) => x !== null); const bar = bars.find((b) => b.legendgroup === t.legendgroup);
    return [bar.name.split(': ')[0], bar.marker.color === t.line.color, Math.max(...y), Math.min(...y)]; }); })()"""


def unbroken(curves):
    """Whether each colour of the curves is the one of its group, and the next one starts where it ends."""
    return [all(x[1] for x in curves), all(abs(a[3] - b[2]) < 1e-9 for a, b in zip(curves, curves[1:]))]


@part
async def groups(p, c):
    """The histogram of measured values: dots, equal shares, and percentiles, as well as whole values allow."""
    await with_layout(p)
    await p.show('histogram')
    await p.need(BARS + '.length > 0')
    c.check('with 46 values every row is a dot on its curve', await p.ev("document.getElementById('ecChartHist').data.filter((t) => t.mode === 'markers' && t.xaxis === 'x').reduce((s, t) => s + t.x.length, 0)"), await p.ev(f'{KEY}.nFailRows'))
    await hist(p, '#ecHistBy', 'hsq')
    boxes = "['ecHistDiv', 'ecHistPctBox', 'ecHistPctTextBox'].map((id) => !document.getElementById(id).hidden)"
    note = "document.getElementById('ecDecadeNote').textContent"
    got, legend = await p.ev(GROUPS), await p.ev(LEGEND)
    c.check('equal shares have their divisions', await p.ev(boxes), [True, False, False])
    c.check('where one value gives every failure there is one group, and why', [len(legend), legend[0] == got[0][0] + ': 100 %', got[0][1], '–' in got[0][0], (await p.ev(note)).startswith('The values that fail a canister, in 1 group, not 5: a group cannot split a sulphide value')], [1, True, '1', False, True])
    c.check('the values that fail none in the last row', [len(got), got[1][0].endswith('failing no canister'), got[1][3]], [2, True, '0 %'])
    await hist(p, '#ecHistBy', 'hsp')
    got = await p.ev(GROUPS)
    c.check('percentiles have theirs', await p.ev(boxes), [False, True, False])
    c.check('46 values leave the two highest groups empty, and why', [[g[1] for g in got[:2]], got[2][0], '2 of the groups hold no value: with 46 values the highest lies at P97.8' in await p.ev(note)], [['no values'] * 2, 'P90–P99', True])
    c.check('they are not in the legend', [x.split(':')[0] for x in await p.ev(LEGEND)], ['P90–P99', 'P50–P90', 'P0–P50'])

    await values(p, 10000)
    await hist(p, '#ecHistBy', 'hsq')
    top = await p.ev(f"(() => {{ const t = ECPage.getState().run.out.table, hi = {KEY}.hsMax; return 100 * t.filter((f) => f.hs === hi).length / t.length; }})()")
    for k in (5, 2, 3):
        await hist(p, '#ecHistDivisions', str(k))
        got = [float(x.rsplit(': ', 1)[1].rstrip(' %')) for x in await p.ev(LEGEND)]
        c.check(f'{k} divisions of 10,000 values: {k} groups of about {100 / k:.3g} %, each in a colour of its own', [len(got), all(abs(x - 100 / k) <= top for x in got), abs(sum(got) - 100) < 0.5, await p.ev(f'new Set({BARS}.map((t) => t.marker.color)).size')], [k, True, True, k])
        curves = await p.ev(CURVES)
        c.check('  the curves in the same colours, each up to where the next begins', [len(curves), *unbroken(curves)], [k, True, True])
    got = await p.ev(GROUPS)
    c.check('named by their ranges, as in the table', [x for x in await p.ev(LEGEND)], [f'{g[0]}: {g[3]}' for g in got[:3]])
    c.check('and the lower the concentrations the more values a group takes', [num(g[2].rstrip(' %')) for g in got[:3]] == sorted(num(g[2].rstrip(' %')) for g in got[:3]))
    await hist(p, '#ecHistBy', 'hsp')
    got = await p.ev(GROUPS)
    c.check('the tail percentiles hold 0.1, 0.9, 9, 40 and 50 % of the values', [g[3] for g in got], ['0.1 %', '0.9 %', '9 %', '40 %', '50 %'])
    c.check('an entry: the percentiles, the share of the failures, and the range', await p.ev(LEGEND), [f'{g[0]}: {g[4]}{g[1]}' for g in got])
    curves = await p.ev(CURVES)
    c.check('the curves in the colours of those that fail a canister', [[x[0] for x in curves], *unbroken(curves)], [[g[0] for g in got if g[4] != '0 %'], True, True])
    await hist(p, '#ecHistPct', 'quintiles')
    c.check('quintiles', [(g[0], g[3]) for g in await p.ev(GROUPS)] == [(x, '20 %') for x in ('P80–P100', 'P60–P80', 'P40–P60', 'P20–P40', 'P0–P20')])
    await hist(p, '#ecHistPct', 'custom')
    c.check('one\'s own cuts have a field', await p.ev(boxes), [False, True, True])
    await p.fill('#ecHistPctText', '90; 99,9', 'Tab')
    c.check('in which a comma in a number is its decimal mark', [x.split(':')[0] for x in await p.until(LEGEND, lambda x: len(x or []) == 3)], ['P99.9–P100', 'P90–P99.9', 'P0–P90'])
    await p.fill('#ecHistPctText', '120 5', 'Tab')
    c.check('a percentile over 100 is refused, and the cuts stay', [await p.ev(ERRORS), await p.state('hist.pctText'), await p.ev(f'{HIST}.percentiles')], [['One to four percentiles between 0 and 100, such as 95 99'], '90; 99,9', [90, 99.9]])

    await p.fill('#ecHistPctText', '50', 'Tab')
    c.check('two groups have the two ends of the scale of colours', [await p.settle(f'{HIST}.groups.length', 2), await p.ev(BAR_COLOURS)], [2, ['rgb(90, 28, 16)', 'rgb(221, 148, 130)']])

    # several realisations, and one of them
    await p.choose('#ecHsTable', 'HSForsmark')
    await drop(p, ('more.csv', as_csv(layout(more=1.4))))
    await p.need('ECPage.getState().hydro.length', 2)
    await p.need(DONE)
    await hist(p, '#ecHistBy', 'canister')
    c.check('of two realisations: their mean, each canister named with its own', [close(await p.ev(BARS_SUM), await p.ev('ECPage.getState().run.out.results.reduce((s, r) => s + r.key.meanFailedCorrected, 0) / 2')), all(re.match(r'r[12] · \d+: ', x) for x in (await p.ev(LEGEND))[:8])], [True, True])
    await hist(p, '#ecHistReal', '1')
    c.check('one of them', close(await p.ev(BARS_SUM), await p.ev('ECPage.getState().run.out.results[1].key.meanFailedCorrected')))
    await p.press('#ecCanisterTable tbody tr:first-child .ec-link')
    c.check('and a canister pressed in the table is shown as a hole of that realisation', [await p.settle(TAB, 'holes'), await p.state('view.holesAs'), await p.state('view.holeReal')], ['holes', 'one', '1'])
    # nothing to draw
    await p.show('histogram')
    await p.ev("EC.setParams({ tFailFilteringLim: 1000 }, 'a test')")
    c.check('without failures it says so, and shows no empty tables', [await p.done(), await p.text('#ecChartHistEmpty'), await p.shown('#ecChartHist'), await p.shown('#ecHistTables')], [True, 'No canister fails within the assessment time with these settings.', False, False])


# The colours of the histogram's groups, highest first: as the bars have them, and as the keys in the table of the sulphide values do.
RGB = "((c) => { const e = document.body.appendChild(document.createElement('i')); e.style.color = c; const v = getComputedStyle(e).color; e.remove(); return v; })"
BAR_COLOURS = f"(() => {{ const by = new Map({BARS}.map((t) => [t.legendgroup, {RGB}(t.marker.color)])); return {HIST}.groups.map((g) => by.get(g.key) || null); }})()"
KEY_COLOURS = "[...document.querySelectorAll('#ecDecadeTable tbody tr:not(.total) .ec-key')].map((e) => { const f = e.querySelector('.ec-key-fill'); return f ? (f.getAttribute('style') ? getComputedStyle(f).backgroundColor : '') : null; })"
# What can be pointed at in the charts that are shown and has no words, or words that are none.
WORDLESS = """[...document.querySelectorAll('.ec-pane:not([hidden]) .js-plotly-plot')].flatMap((b) => b.data.map((t, i) => { const n = Array.from(t.x).length;
  const bad = (word, list) => (t.hovertemplate || '').includes(word) && (!list || list.length !== n || Array.from(list).some((v, j) => t.y[j] !== null && (!v || /undefined|NaN|null/.test(v))));
  return bad('%{text}', t.text) || bad('%{customdata}', t.customdata) ? b.id + ' ' + i + ' ' + t.name : ''; }).filter(Boolean))"""


@part
async def colours(p, c):
    """What a colour of the histogram stands for, for each way to colour it: the same in the bars, the curves, the tables and the files; and every word there."""
    await with_layout(p, 1.4)
    await p.show('histogram')
    await p.need(BARS + '.length > 0')
    curves = "document.querySelectorAll('#ecChartHist .subplot.xy .scatterlayer .js-line')"
    for by, heading in (('hs', 'The sulphide by decade'), ('hsq', 'The sulphide in equal shares of the failures'), ('hsp', 'The sulphide by percentiles'), ('canister', 'The sulphide by decade'), ('none', 'The sulphide by decade')):
        for n in (46, 1000):
            if n == 46:
                await p.choose('#ecHsTable', 'HSForsmark')
                await p.need(f'{KEY}.nHs', n)
                await p.need(DONE)
            else:
                await values(p, n)
            await hist(p, '#ecHistBy', by)
            what = f'{by}, {n} values'
            groups = await p.ev(f'{HIST}.groups.map((g) => g.key)')
            bars, keys, each = await p.ev(BAR_COLOURS), await p.ev(KEY_COLOURS), await p.ev(CURVES)
            used = [x for x in bars if x]
            c.check(f'{what}: each group in a colour of its own, its curves too', [len(set(used)), all(x[1] for x in each), await p.ev(WORDLESS)], [len(used), True, []])
            if by in ('hs', 'hsq', 'hsp'):
                c.check(f'{what}: the same in the table, and none where there is nothing', keys, [*[x or '' for x in bars], *([''] if len(keys) > len(bars) else [])])
                c.check(f'{what}: a curve goes on in the next colour where the one before ends', unbroken(each), [True, True])
            else:
                c.check(f'{what}: no colours in the table of sulphide values', set(keys), {None})
            c.check(f'{what}: what the table is of', await p.text('#ecDecadeHead'), heading)
            head = rows_of((await p.saved(p.menu('histogram', 'Bars')))[0][2])[0][2:-1]
            c.check(f'{what}: a column for each group in the file, by its name', [len(head), len(set(head)), [x for x in head if not re.match({
                'hs': r'\[HS-\] (1e-\d to 1e-\d|below 1e-\d) M$', 'hsq': r'\[HS-\] \d\.\d+e-\d( to \d\.\d+e-\d)? M$', 'hsp': r'\[HS-\] P[\d.]+ to P[\d.]+ \((no values|\d\.\d+e-\d( to \d\.\d+e-\d)? M)\)$',
                'canister': r'r[12] canister \d+$|other canisters \(\d+\)$', 'none': 'all canisters$'}[by], x)]], [len(groups), len(groups), []])
    head = "document.querySelector('#ecChartHist .legendtitletext')"
    c.check('one colour for all has no legend', [await p.ev(f'!!{head}'), await p.ev(BARS + '.length')], [False, 1])
    cans, rows = await p.ev(f'[{HIST}.canisters.length, {HIST}.nRows]')
    c.check('each canister has a line of its own', [cans > 60, await p.ev(curves + '.length')], [True, cans])
    c.check('and what is counted is said over the table', await p.text('#ecCanisterNote'), f'One row for each canister that fails before 1,000,000 years, however many sulphide values fail it: {cans} canisters, {rows:,} rows of the failure table of 2 realisations.')
    await hist(p, '#ecHistReal', '0')
    cans, rows = await p.ev(f'[{HIST}.canisters.length, {HIST}.nRows]')
    c.check('of one of them, of that one', [await p.text('#ecCanisterNote'), rows_of((await p.saved(p.menu('histogram', 'Bars')))[0][2])[0][2:]],
            [f'One row for each canister that fails before 1,000,000 years, however many sulphide values fail it: {cans} canisters, {rows:,} rows of the failure table.', ['all canisters', 'Total (failed canisters, corrected)']])

    # the axes
    c.check('the years along the axis, on a logarithmic one and on a linear one', [await p.ev(ticks('Hist')), await p.press('#ecHistLog'), await p.settle(ticks('Hist') + ".join(' ')", '0 200,000 400,000 600,000 800,000 1,000,000')], [['100,000', '200,000', '500,000', '1,000,000'], None, '0 200,000 400,000 600,000 800,000 1,000,000'])
    await p.press('#ecHistLog')
    side = "(() => { const l = document.getElementById('ecChartHist')._fullLayout; return [l.xaxis2.title.text, l.xaxis2.domain[0], l.annotations.length, l.annotations[0].text.includes('corrected mean')]; })()"
    c.check('with room for them, words for all three panels', await p.settle(side, ['share at or above (%)', 0.82, 4, True]), ['share at or above (%)', 0.82, 4, True])
    await p.size(1000, 800)
    c.check('fewer and shorter ones as soon as there is less', await p.settle(side, ['% at or above', 0.78, 2, False]), ['% at or above', 0.78, 2, False])
    c.check('which add up to the same', await p.ev("document.getElementById('ecChartHist')._fullLayout.annotations[0].text"), f"The bars add up to {fmt4(await p.ev(f'{HIST}.total'))}")
    await p.size(1500, 950)
    c.check('and back', await p.settle(side, ['share at or above (%)', 0.82, 4, True]), ['share at or above (%)', 0.82, 4, True])

    # more canisters than are shown at first
    await drop(p, ('many.csv', as_csv(layout(1700))))
    await p.need('ECPage.getState().hydro.length', 3)
    await p.ev("EC.setParams({ dCan: 0.004 }, 'a test')")
    await p.need(DONE)
    await hist(p, '#ecHistReal', '2')
    cans = await p.ev(f'{HIST}.canisters.length')
    more = "[document.querySelectorAll('#ecCanisterTable tbody tr').length, (document.querySelector('#ecCanisterTable .ec-more') || {}).textContent || '']"
    first = [300, f'The first 300 of {cans:,}.Show the rest']
    c.check('hundreds of canisters: the first of them, and the rest at a press', [300 < cans <= 1300, await p.ev(more), await p.press('#ecCanisterTable .ec-more button'), await p.settle(more, [cans, ''])], [True, first, None, [cans, '']])
    await p.press('#ecCanisterTable th button[data-key="earliest"]')
    c.check('sorted anew, from the first again', await p.settle(more, first), first)

    # nothing to save where nothing fails
    await p.ev("EC.setParams({ tFailFilteringLim: 1000 }, 'a test')")
    await p.need(DONE)
    c.check('without a failure there are no bars and no canisters to save', await names_in(p, 'histogram'), ['(Bars, CSV)', '(Canisters, CSV)', 'All results, Excel', '(Picture (PNG))', '(Drawing (SVG))', 'Print…'])


# --- against time, the distributions, and the holes -------------------------------------------------------------------

def chart(name):
    return f"document.getElementById('ecChart{name}')"


# What an engine's results say of a moment, without the page's own functions: the corrected mean, the canisters that fail
# at the highest value, and the advective positions, each as the mean over the realisations.
AT = """((t) => { const o = ECPage.getState().run.out, n = o.results.length, mean = (f) => o.results.reduce((s, r) => s + f(r), 0) / n;
  return [mean((r) => r.failures.filter((x) => x.tFail <= t).length / r.key.nHs * r.params.nCanisters / r.key.nAccepted), mean((r) => new Set(r.failures.filter((x) => x.hsIndex === 1 && x.tFail <= t).map((x) => x.hole)).size), mean((r) => r.columns.tAdv.filter((x) => x <= t).length)]; })"""


@part
async def time_(p, c):
    """The counts against time: three staircases, one scale each, their ends, and the numbers at chosen times."""
    await with_layout(p, 1.4, 1.8)
    await p.show('time')
    box = chart('Time')
    await p.need(f'!!({box}._fullLayout && {box}.data.length)')
    ends = await p.ev(f"{box}.data.filter((t) => t.line.width > 2).map((t) => t.y[t.y.length - 1])")
    c.check('three curves of means, each ending at the figure of the Summary', [close(a, b) for a, b in zip(ends, await p.ev(f'{AT}(1e6)'))] + [len(ends)], [True, True, True, 3])
    c.check('and one of each realisation behind each', await p.ev(f"[{box}.data.length, {box}.data.filter((t) => t.line.width === 1).every((t) => t.line.shape === 'hv')]"), [12, True])
    c.check('a scale of its own for each, none over another', await p.ev(f"['yaxis', 'yaxis2', 'yaxis3'].map((a) => !!{box}.layout[a] && !{box}.layout[a].overlaying && !{box}.layout[a].side)"), [True, True, True])
    c.check('named over each', await p.ev(f"{box}.layout.annotations.map((a) => a.text)"), ['Failed canisters, corrected mean', 'Canisters that fail at the highest sulphide', 'Advective positions'])
    await p.press('#ecTimeEach')
    c.check('without the realisations', await p.settle(f'{box}.data.length', 3), 3)
    was = await p.ev(f'{box}._fullLayout.xaxis.range')
    await p.press('#ecTimeLogX')
    c.check('on a linear axis from 0', [await p.settle(f'{box}._fullLayout.xaxis.range[1]', 1e6), await p.ev(f'{box}._fullLayout.xaxis.range[0]')], [1e6, 0])
    c.check('and back', [await p.press('#ecTimeLogX'), await p.settle(f'JSON.stringify({box}._fullLayout.xaxis.range)', json.dumps(was).replace(' ', '')) == json.dumps(was).replace(' ', '')], [None, True])

    table = "[...document.querySelectorAll('#ecTimeTable tbody tr')].map((r) => [...r.cells].map((x) => (x.querySelector('span') ? x.querySelector('span').firstChild.textContent : x.textContent)))"

    async def right():
        rows = await p.ev(table)
        out = []
        for r in rows:
            want = await p.ev(f'{AT}({num(r[0])})')
            out.append(all(x == fmt4(w) for x, w in zip(r[1:], want)))
        return [r[0] for r in rows], all(out)
    c.check('the table under them has each decade, with the engine\'s numbers', await right(), (['1,000', '10,000', '100,000', '500,000', '1,000,000'], True))
    for typed, want in (('3e5 700000', ['300,000', '700,000']), ('200 ka 0.9 Ma', ['200,000', '900,000']), ('100,000 1,000,000', ['100,000', '1,000,000']), ('5e5..1e6:250000', ['500,000', '750,000', '1,000,000'])):
        await p.fill('#ecTimeAt', typed, 'Tab')
        c.check(f'at the times “{typed}”', await right(), (want, True))
    await p.fill('#ecTimeAt', '1e5 5e6', 'Tab')
    ends = await p.ev(table)
    c.check('a time after the end of the run has a word', [(await right())[0], await p.text('#ecTimeTable p')], [['100,000', '5,000,000'], 'The run ends at 1,000,000 years: the counts after that are those at its end.'])
    await p.fill('#ecTimeAt', 'soon', 'Tab')
    c.check('what is no time is refused, and the table stays', [len(await p.ev(ERRORS)), (await right())[0]], [1, ['100,000', '5,000,000']])
    await p.fill('#ecTimeAt', '', 'Tab')
    c.check('empty, each decade again', [await p.ev(ERRORS), len((await right())[0]) >= 3], [[], True])
    c.check('and the counts at the end are those that stood for the later time', [(await p.ev(table))[-1][1:], len(ends)], [ends[1][1:], 2])
    name, _, data = (await p.saved(p.menu('time', 'This table')))[0]
    rows = rows_of(data)
    c.check('as a file: the numbers as they are', [name.endswith('_time.csv'), rows[0][:4], len(rows) - 1 == len((await right())[0])], [True, ['Time (yr)', 'Failed canisters, corrected mean', 'min', 'max'], True])
    spread = "[...document.querySelectorAll('#ecTimeTable tbody tr')].map((r) => [r.cells[0].textContent, r.classList.contains('total'), [...r.cells].slice(1).map((x) => (x.querySelector('small') || {}).textContent || '')])"
    got = await p.ev(spread)
    low, high = await p.ev("['meanFailedCorrected', 'nFailedHighestHs', 'nAdvAtLim'].map((k) => ECPage.getState().run.out.results.map((r) => r.key[k])).reduce((s, v) => [[...s[0], Math.min(...v)], [...s[1], Math.max(...v)]], [[], []])")
    c.check('beside a mean the least and the most, and the last row stands out', [got[-1], [r[1] for r in got[:-1]], got[0]], [['1,000,000', True, [f' {fmt4(a)}–{fmt4(b)}' for a, b in zip(low, high)]], [False] * (len(got) - 1), ['1,000', False, [''] * 3]])

    # one realisation has no least and most, and no choice of them
    await p.press('#ecTimeEach')
    for _ in range(2):
        await p.press('#ecFiles li:last-child > button')
    await p.need('ECPage.getState().hydro.length', 1)
    await p.need(DONE)
    await p.settle("document.querySelectorAll('#ecTimeTable small').length", 0)
    c.check('of one realisation there is one of each: lines, numbers, columns of the file, words at the pointer', [[await p.ev(f'{box}.data.length'), await p.shown('#ecTimeEach')], {x for r in await p.ev(spread) for x in r[2]}, rows_of((await p.saved(p.menu('time', 'This table')))[0][2])[0],
                                                                                                                 await p.ev(f"{box}.data.flatMap((t) => t.text).filter((t) => !/^[\\d.,]+ from [\\d,]+ years$/.test(t)).slice(0, 3)")],
            [[3, False], {''}, ['Time (yr)', 'Failed canisters, corrected mean', 'Canisters that fail at the highest sulphide', 'Advective positions'], []])


async def names_in(p, which):
    """The entries of a tab's Export menu."""
    await p.press(f'[data-menu="{which}"] .ec-menu-btn')
    await p.need("!!document.querySelector('.ec-menu:popover-open')")
    got = await p.items()
    await p.key('Escape')
    await p.need("!!document.querySelector('.ec-menu:popover-open')", False)
    return got


@part
async def dists(p, c):
    """The distributions over the holes: each of them, against numbers counted here."""
    await with_layout(p, 1.4)
    await p.show('distributions')
    box = chart('Dist')
    ids = await p.ev('ECResults.DISTRIBUTIONS.map((d) => d[0])')
    drawn = {}
    for which in ids:
        await p.choose('#ecDistWhich', which)
        await p.settle(f'!!({box}._fullLayout)')
        drawn[which] = await p.ev(f"(() => {{ const e = {box}, d = ECResults.distributions(ECPage.getState().run, '{which}', [0, 1]); const some = d.series.filter((s) => s.values.some((x) => x > 0 && x < 1e98)).length;"
                                  " return e.hidden ? document.getElementById('ecChartDistEmpty').textContent : [e.data.length === some, document.querySelectorAll('#ecDistTable tbody tr').length === d.series.length, e.data.every((t) => t.y.every((y, i) => y >= 0 && y <= 1 && (!i || y >= t.y[i - 1])))]; })()")
    c.check('each is drawn: a curve for each quantity that has values, rising from 0 to 1, and a row for each', drawn, {w: [True, True, True] for w in ids})
    # The names over the lines: which of them are cut by an edge, run into the other one, stand beside their line, or have the other's line through them.
    amiss = (f"(() => {{ const b = {box}.getBoundingClientRect(), at = (e) => {{ const r = e.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; }}, line = (j) => at({box}.querySelector(`.shapelayer path[data-index='${{j}}']`));"
             f" const all = [...{box}.querySelectorAll('.annotation')].map((g) => [g.querySelector('.annotation-text').textContent, at(g.querySelector('.annotation-text')), line(g.dataset.index)]);"
             " return all.filter(([, r, l], i) => r[0] < b.left || r[1] > b.right || r[2] < b.top || l[0] < r[0] - 12 || l[0] > r[1] + 12"
             " || all.some(([, q, m], j) => j !== i && ((r[0] < q[1] + 5 && q[0] < r[1] + 5 && r[2] < q[3] - 3 && q[2] < r[3] - 3) || (m[0] > r[0] - 2 && m[0] < r[1] + 2 && m[2] < r[3] - 4)))).map((x) => x[0]); })()")
    odd, two = {}, set()
    for width in (1500, 390):
        await p.size(width, 844)
        for which in ids:
            await p.choose('#ecDistWhich', which)
            await plot(p, 'Dist')
            got = await p.settle(amiss, [])
            if got:
                odd[f'{width} {which}'] = got
            if await p.ev(f"[...{box}.querySelectorAll('.annotation-text')].map((e) => Math.round(e.getBoundingClientRect().top)).filter((x, i, a) => x !== a[0]).length"):
                two.add(width)
    c.check('at 1,500 and 390 px every name of a line is whole, over its own line and clear of the other', odd, {})
    c.check('two names share a row where there is room, and stand in two where there is not', two, {390})
    await p.size(1500, 950)
    heads = {}
    for which in ('erosion', 'corrDiff', 'qeq', 'tAdv', 'hs'):
        await p.choose('#ecDistWhich', which)
        heads[which] = (await p.table('#ecDistTable table'))[0][7:]
    least = await p.ev("(() => { const r = ECPage.getState().run.out.results.flatMap((q) => q.failures.map((f) => q.columns.hsMin[f.hole])); return EC.fmt(Math.min(...r), 3); })()")
    c.check('its last columns: what lies beyond or before each line, by its value alone', heads,
            {'erosion': ['beyond 1200 kg in 1,000,000 years', 'beyond 1200 kg in 50 % of 1,000,000 years'], 'corrDiff': ['beyond rate limited by buffer diffusion only', 'beyond 4.70 cm in 1,000,000 years'], 'qeq': ['beyond qlim = 0.0885 m³/yr'], 'tAdv': ['before 1,000,000 years'], 'hs': [f'beyond {least} M']})
    await p.choose('#ecDistWhich', 'hs')
    c.check('the sulphide is the same in every realisation: no choice of one', await p.settle("document.getElementById('ecDistRealBox').getClientRects().length", 0), 0)

    c.check('the list has them in groups', await p.ev("[...document.getElementById('ecDistWhich').children].map((g) => [g.label, g.children.length])"), await p.ev("[...new Set(ECResults.DISTRIBUTIONS.map((d) => d[2]))].map((g) => [g, ECResults.DISTRIBUTIONS.filter((d) => d[2] === g).length])"))

    await p.choose('#ecDistWhich', 'velocity')
    v = sorted(await p.ev("ECPage.getState().run.out.results.flatMap((r) => [...r.columns.v])"))
    rows = await p.table('#ecDistTable table')
    c.check('the velocity of the pooled holes: number, least, median, most', [rows[1][i] for i in (1, 2, 4, 6)], [f'{len(v)} (100 %)', fmt4(v[0]), fmt4(v[(len(v) + 1) // 2 - 1]), fmt4(v[-1])])
    x = v[len(v) // 3]
    c.check('its curve gives the share of holes at or below a value', await p.ev(f"(() => {{ const t = {box}.data[0]; let y = 0; for (let i = 0; i < t.x.length; i++) if (t.x[i] <= {x!r} * (1 + 1e-12)) y = t.y[i]; return Math.abs(y - {sum(1 for q in v if q <= x) / len(v)!r}) < 1e-9; }})()"))
    await p.press('#ecDistExceed')
    c.check('at or above: from all of them downwards', await p.settle(f"(() => {{ const y = {box}.data[0].y; return y[0] === 1 && y.every((q, i) => !i || q <= y[i - 1]); }})()"))
    await p.press('#ecDistLogY')
    c.check('on a log scale', await p.settle(f"{box}._fullLayout.yaxis.type", 'log'), 'log')
    await p.choose('#ecDistReal', '0')
    c.check('of one realisation', [(await p.table('#ecDistTable table'))[1][1], 'of all 200 holes' in await p.text('#ecDistNote')], ['200 (100 %)', True])
    name, _, data = (await p.saved(p.menu('distributions', 'These curves')))[0]
    rows = rows_of(data)
    c.check('as a file: every value, and its share', [name.endswith('_dist_velocity.csv'), rows[0][1], len(rows) - 1], [True, 'share at or above', 200])
    await p.choose('#ecDistWhich', 'qeq')
    await p.settle(f'{box}.data.length', 4)
    c.check('dashed is after rejection', await p.ev(f"{box}.data.map((t) => [t.line.dash, t.name.split(', ').pop()])"), [['solid', 'all deposition holes'], ['dash', 'after rejection']] * 2)
    await p.choose('#ecDistWhich', 'tFail')
    c.check('the failure times are shares of the table\'s rows', 'at or above' in (await p.ev(f"{box}.layout.yaxis.title.text || ''")), True)


@part
async def nothing(p, c):
    """Hydro data that lack something: what has no curve says why, in the chart's place, and there is no table of it."""
    rows = layout()
    dry = [rows[0], *[[*r[:2], '0', *r[3:]] for r in rows[1:]]]
    blind = [rows[0], *[[*r[:4], 'nan', 'nan', *r[6:]] for r in rows[1:]]]
    await p.open()
    await drop(p, ('blind.csv', as_csv(blind)))
    await p.need(DONE)
    await p.show('distributions')
    there = "((e) => [document.getElementById('ecChartDist').hidden, e.hidden ? '' : e.textContent, document.getElementById('ecDistTable').hidden, document.getElementById('ecDistNote').textContent])(document.getElementById('ecChartDistEmpty'))"
    got = {}
    for which in ('tw', 'f'):
        await p.choose('#ecDistWhich', which)
        got[which] = await p.settle(there, [True, 'The hydro data have no numbers of this.', True, ''])
    c.check('no travel times and no F in the data', got, {k: [True, 'The hydro data have no numbers of this.', True, ''] for k in got})
    await p.choose('#ecDistWhich', 'velocity')
    c.check('the velocity they have', [(await p.settle(there + '.slice(0, 3)', [False, '', False])), (await p.text('#ecDistNote'))[:28]], [[False, '', False], 'The shares are of all 200 hol'[:28]])
    await p.press('#ecFiles li:last-child > button')
    await drop(p, ('dry.csv', as_csv(dry)))
    await p.need("(ECPage.getState().hydro[0] || {}).name", 'dry.csv')
    await p.need(DONE)
    c.check('no flow in any hole', await p.settle(there, [True, 'No hole has a value of this above zero.', True, '']), [True, 'No hole has a value of this above zero.', True, ''])
    c.check('and no failure either, which every tab can say', [await p.show('failures'), await p.text('#ecFailEmpty'), await p.show('histogram'), await p.text('#ecChartHistEmpty'), await p.show('summary'), await p.ev("document.querySelectorAll('#ecCards .ec-card').length")],
            [None, 'No canister fails in 1,000,000 years: the table is empty.', None, 'No canister fails within the assessment time with these settings.', None, 6])

    # runs kept in which nothing fails
    await p.show('compare')
    await p.press('#ecCmpNone [data-on-click="ec:keep"]')
    await p.need('ECPage.getState().kept.length', 1)
    await p.press('#ecCmpAs [data-value="time"]')
    box = chart('Compare')
    flat = f"{box}.data.map((t) => [t.name, t.y.every((y) => y === 0), t.x[0], t.x[t.x.length - 1]])"
    name = await p.state('kept[0].name')
    c.check('against time, a run in which nothing fails is a line along 0', await p.settle(flat, [[name, True, 1e4, 1e6]]), [[name, True, 1e4, 1e6]])
    await p.press('#ecFiles li:last-child > button')
    await drop(p, ('layout.csv', as_csv(layout())))
    await p.need("(ECPage.getState().hydro[0] || {}).name", 'layout.csv')
    await p.need(DONE)
    c.check('beside one that has failures too, as far as that goes', await p.settle(f"{box}.data.map((t) => [t.name, t.y.every((y) => y === 0), t.x.length === {box}.data[0].x.length])", [['The case now', False, True], [name, True, True]]), [['The case now', False, True], [name, True, True]])


@part
async def holes(p, c):
    """Every deposition hole in a table: its filters, a hole looked for, sorting, more rows, and the file."""
    await with_example(p)
    await p.show('holes')
    n = await p.ev('ECPage.getState().run.out.results[0].n')
    c.check('the first rows of all of them', [await p.text('#ecHoleNote'), await p.ev("document.querySelectorAll('#ecHoleTable tbody tr').length"), await p.text('#ecHoleMore span')], [f'{n:,} holes', 300, f'The first 300 of {n:,}.'])
    count_ = """((w) => { const r = ECPage.getState().run.out.results[0], c = r.columns, some = { accepted: (i) => !c.reject[i], rejected: (i) => !!c.reject[i], flowing: (i) => c.v[i] > 0, advective: (i) => c.tAdv[i] < r.key.tLim, failing: (i) => !c.skip[i] && c.nHsPoints[i] > 0, edge: (i) => !!c.edge[i] };
      let n = 0; for (let i = 0; i < r.n; i++) if (some[w](i)) n++; return n; })"""
    got, want = {}, {}
    for which in ('accepted', 'rejected', 'flowing', 'advective', 'failing', 'edge'):
        await p.choose('#ecHoleFilter', which)
        got[which] = await p.text('#ecHoleNote')
        k = await p.ev(f"{count_}('{which}')")
        want[which] = f'{k:,} of {n:,} holes' if k else 'No hole is like this.'
    c.check('each filter has as many as there are', got, want)
    await p.choose('#ecHoleFilter', 'rejected')
    c.check('why a hole is rejected stands out', await p.ev("(() => { const q = [...document.querySelectorAll('#ecHoleTable thead th')].findIndex((h) => h.textContent === 'Rejected by'), ink = getComputedStyle(document.querySelector('#ecHoleTable tbody td')).color; const r = [...document.querySelectorAll('#ecHoleTable tbody tr')].map((x) => x.cells[q]); return [r.length > 0, r.every((x) => x.textContent && getComputedStyle(x).color !== ink)]; })()"), [True, True])
    c.note(got)
    await p.choose('#ecHoleFilter', 'all')
    await p.fill('#ecHoleFind', '123')
    k = await p.ev("[...ECPage.getState().run.out.results[0].id].filter((x) => String(x).includes('123')).length")
    c.check('holes looked for by their ID', await p.settle("document.getElementById('ecHoleNote').textContent", f'{k:,} of {n:,} holes'), f'{k:,} of {n:,} holes')
    await p.fill('#ecHoleFind', '')
    await p.settle("document.getElementById('ecHoleNote').textContent", f'{n:,} holes')
    head = "[...document.querySelectorAll('#ecHoleTable thead button')].map((b) => b.dataset.key)"
    keys = await p.ev(head)
    col = keys.index('tAdv')
    await p.press('#ecHoleTable thead button[data-key="tAdv"]')
    first = (await p.table('#ecHoleTable table'))[1][col]
    c.check('sorted by the time to advective conditions', first, years(await p.ev('Math.min(...ECPage.getState().run.out.results[0].columns.tAdv)')))
    await p.press('#ecHoleMore button')
    c.check('a thousand more', await p.settle("document.querySelectorAll('#ecHoleTable tbody tr').length", 1300), 1300)
    c.check('the table scrolls in its place, its headings always in sight', await p.ev("(() => { const b = document.querySelector('#ecHoleTable .ec-table-wrap'); let s = b; while (s && s.scrollHeight <= s.clientHeight + 1) s = s.parentElement; s.scrollTop = 4000; const h = document.querySelector('#ecHoleTable thead th').getBoundingClientRect(), r = s.getBoundingClientRect(); return h.top >= r.top - 1 && h.top < r.top + 60; })()"))
    await p.choose('#ecHoleReal', '2')
    c.check('of another realisation', await p.settle("document.querySelector('#ecHoleTable tbody .ec-link').textContent === String(ECPage.getState().run.out.results[2].id[ECPage.getState().run.out.results[2].columns.tAdv.indexOf(Math.min(...ECPage.getState().run.out.results[2].columns.tAdv))])"))
    await p.choose('#ecHoleFilter', 'failing')
    name, _, data = (await p.saved(p.menu('holes', 'This table')))[0]
    rows = rows_of(data)
    k = await p.ev(f"{count_.replace('results[0]', 'results[2]')}('failing')")
    c.check('saved as it is filtered, the coordinates with it', [name.endswith('_holes.csv'), len(rows) - 1, rows[0][-3:]], [True, k, ['x (m)', 'y (m)', 'z (m)']])


@part
async def map_(p, c):
    """The holes on a map: what each colour stands for, ticks that take a kind away, and a dot that leads to its hole."""
    await with_example(p, width=1280, height=800)
    await p.show('holes')
    await p.press('#ecHolesAs [data-value="map"]')
    box = chart('Map')
    await p.need(f'!!({box}._fullLayout && {box}.data.length)')
    fates = await p.ev('(() => { const n = {}; for (const k of ECResults.fates(ECPage.getState().run.out.results[0])) { const f = ECResults.FATES[k][0]; n[f] = (n[f] || 0) + 1; } return n; })()')
    keys = await p.ev("[...document.querySelectorAll('#ecMapLegend tbody tr')].map((r) => [...r.cells].map((x) => x.textContent.trim()))")
    c.check('what becomes of the holes, each kind with its number', sorted(num(r[-2]) for r in keys), sorted(float(v) for v in list(fates.values()) + [0] * (len(keys) - len(fates))))
    c.check('and as many dots', await p.ev(f'{box}.data.reduce((s, t) => s + t.x.length, 0)'), sum(fates.values()))
    c.check('a metre is as long one way as the other', await p.ev(f"(() => {{ const l = {box}._fullLayout; return Math.abs(l.xaxis._m / l.yaxis._m) > 0.99 && Math.abs(l.xaxis._m / l.yaxis._m) < 1.01; }})()"))
    where = "(() => { const t = document.querySelector('#ecMapLegend table').getBoundingClientRect(), m = [...document.querySelectorAll('#ecChartMap, #ecChartMapEmpty')].find((e) => !e.hidden).getBoundingClientRect(); return [t.top, t.height, m.top, m.height].map(Math.round).join(); })()"
    was, n = await p.ev(where), len(keys)
    moved = []
    for k in range(n):
        await p.press(f'#ecMapLegend tbody tr:nth-child({k + 1}) input')
        await p.settle(f"document.querySelectorAll('#ecMapLegend tbody input')[{k}].checked", False)
        if await p.ev(where) != was:
            moved.append((k, await p.ev(where)))
    c.check('ticks taken away one after another: the list and the map stay where they are, to the last', [moved, await p.text('#ecChartMapEmpty'), await p.shown('#ecChartMapEmpty')], [[], 'Nothing is ticked.', True])
    await p.press('#ecMapLegend tbody tr:nth-child(1) input')
    c.check('one of them back', [await p.settle(f'{box}.data.length', 1), await p.ev(where) == was], [1, True])
    c.check('those that are not drawn are pale in the list', await p.ev("[...document.querySelectorAll('#ecMapLegend tbody tr')].map((r) => getComputedStyle(r.querySelector('.ec-key-fill')).opacity < 1)"), [False] + [True] * (n - 1))
    for k in range(1, n):
        await p.press(f'#ecMapLegend tbody tr:nth-child({k + 1}) input')
    # a press on a dot
    await p.settle(f'{box}.data.length', len(fates))
    at = await p.ev(f"(() => {{ const e = {box}, l = e._fullLayout, t = e.data[e.data.length - 1], r = e.getBoundingClientRect(); return [r.left + l._size.l + l.xaxis.d2p(t.x[0]), r.top + l._size.t + l.yaxis.d2p(t.y[0]), String(t.customdata[0]), Math.abs(l.xaxis._m)]; }})()")
    await p.press_at(at[0], at[1])
    c.check('a dot that is pressed leads to its hole', [await p.settle('ECPage.getState().view.holesAs', 'one'), await p.ev(f"(() => {{ const s = ECPage.getState(), r = s.run.out.results[0], t = s.run.tables[0], at = (id) => [...r.id].findIndex((x) => String(x) === id), i = at('{at[2]}'), j = at(document.getElementById('ecOneId').value); return Math.hypot(t.x[i] - t.x[j], t.y[i] - t.y[j]) * {at[3]} < 11; }})()")], ['one', True])
    await p.press('#ecHolesAs [data-value="map"]')
    await unfold(p, 'buffer')
    await p.fill('#ecp-mBuffAdv', '1210')
    await p.press_at(at[0], at[1])
    c.check('also straight from a setting that has just been typed', [await p.settle('ECPage.getState().view.holesAs', 'one'), await p.state('kase.params.mBuffAdv'), await p.done()], ['one', 1210, True])
    await p.press('#ecUndo')
    await p.done()
    await p.press('#ecHolesAs [data-value="map"]')
    by = {}
    for which in await p.ev('ECResults.COLOURINGS.map((x) => x.id)'):
        await p.choose('#ecMapBy', which)
        by[which] = [await p.settle(f"(() => {{ const t = {box}.data.find((x) => x.marker.showscale); return !!t && t.x.length > 0 && t.marker.color.every(Number.isFinite); }})()"), await p.shown('#ecMapLegend'), bool(await p.text('#ecHoleNote'))]
    c.check('coloured by each quantity, with a scale beside it', by, {k: [True, False, True] for k in by})
    await p.choose('#ecMapBy', 'fate')
    for plane, title in (('xz', 'z (m)'), ('yz', 'z (m)'), ('xy', 'y (m)')):
        await p.choose('#ecMapPlane', plane)
        c.check(f'seen as {plane}', await p.settle(f'{box}._fullLayout.yaxis.title.text', title), title)
    await drop(p, ('layout.csv', as_csv(layout())))
    await p.need('ECPage.getState().hydro.length', 4)
    await p.need(DONE)
    await p.choose('#ecHoleReal', '3')
    c.check('without coordinates there is no map, and it says so', await p.settle("document.getElementById('ecChartMapEmpty').textContent", 'The hydro data layout.csv have no coordinates of the holes: there is no map to draw.'), 'The hydro data layout.csv have no coordinates of the holes: there is no map to draw.')
    c.check('nor a list of what its colours are', await p.shown('#ecMapLegend'), False)


@part
async def hole(p, c):
    """One hole: what decides its fate, number by number, its copper against time, and the way to others."""
    await with_layout(p, 1.4)
    await p.show('holes')
    await p.press('#ecHolesAs [data-value="one"]')
    most = await p.ev("(() => { const r = ECPage.getState().run.out.results[0]; let b = 0; r.columns.nHsPoints.forEach((n, i) => { if (!r.columns.skip[i] && n > r.columns.nHsPoints[b]) b = i; }); return String(r.id[b]); })()")
    c.check('at first the hole that adds the most to the failures', await p.value('#ecOneId'), most)
    one_ = "(() => { const s = ECPage.getState(), r = s.run.out.results[Number(s.view.holeReal)], i = [...r.id].findIndex((x) => String(x) === document.getElementById('ecOneId').value), c = r.columns; return { tAdv: c.tAdv[i], hsMin: c.hsMin[i], v: c.v[i], q: c.qEb[i], rows: c.nHsPoints[i], n: r.key.nHs }; })()"
    x = await p.ev(one_)
    text = await p.text('#ecOneGrid')
    c.check('its numbers are the engine\'s', [w in text for w in (f"{years(x['tAdv'])} yr", f"{fmt4(x['v'])} m/yr", f"{fmt4(x['q'])} m³/yr", f"{x['rows']} of {x['n']}")], [True] * 4)
    c.note(await p.text('#ecOneVerdict'))
    c.check('beside a number how it comes about, where there is something to say', await p.ev("[...document.querySelectorAll('#ecOneGrid .ec-one-table th')].map((e) => [...e.childNodes].filter((x) => x.textContent).map((x) => (x.nodeType === 3 ? '' : x.tagName + ' ') + x.textContent))"),
            await p.ev(f"ECResults.explain(ECPage.getState().run, 0, [...ECPage.getState().run.out.results[0].id].findIndex((x) => String(x) === '{most}')).sections.flatMap((s) => s.rows).map((r) => [r.label, ...(r.how ? ['SMALL ' + r.how] : [])])"))
    marked = "[...document.querySelectorAll('#ecOneGrid .ec-one-table tr')].filter((r) => r.cells[1].className).map((r) => [r.cells[0].firstChild.textContent, r.cells[1].className])"
    c.check('nothing of it speaks against the hole', await p.ev(marked), [])
    box = chart('Copper')
    await p.need(f'!!({box}._fullLayout && {box}.data.length)')
    c.check('its copper: whole until the buffer is lost, and gone at the failure time', await p.ev(f"(() => {{ const t = {box}.data[0]; return [Math.abs(t.y[0] - 47) < 1e-9, t.y[t.y.length - 1] <= 0 || t.y[t.y.length - 1] < 47, {box}.data.length === document.querySelectorAll('#ecCopperKeys tbody tr').length]; }})()"), [True, True, True])
    await p.press('#ecCopperLog')
    c.check('with a log time axis', await p.settle(f"{box}._fullLayout.xaxis.type === 'log' || {box}._fullLayout.xaxis.range[1] < 10"), True)
    c.check('the same position in each realisation', [r[0] for r in (await p.table('#ecOneReals table'))[1:]], ['r1: layout.csv', 'r2: layout2.csv'])
    await p.press('#ecOneReals tbody tr:nth-child(2) .ec-link')
    c.check('pressed, it is looked at there', [await p.settle('ECPage.getState().view.holeReal', '1'), await p.value('#ecOneId')], ['1', most])

    state = "document.getElementById('ecOneVerdict').dataset.state"
    for id_, want in (('200', 'rejected'), ('199', 'rejected'), ('1', None)):
        await p.fill('#ecOneId', id_, 'Enter')
        got = await p.ev(state)
        c.check(f'hole {id_} by its ID', [await p.value('#ecOneId'), got == want if want else bool(got)], [id_, True])
        c.note(f'{id_}: {await p.text("#ecOneVerdict")}')
        c.check(f'hole {id_}: what rejects it is marked', await p.ev(marked), {'200': [['FPC', 'bad']], '199': [['EFPC', 'bad']], '1': []}[id_])
    c.check('a hole whose buffer stays keeps its copper', await p.text('#ecChartCopperEmpty'), 'Its buffer stays for the whole time, and the copper with it.')
    await p.fill('#ecOneId', '777', 'Enter')
    c.check('a hole that is not there', [await p.ev(ERRORS), await p.shown('#ecOneGrid')], [['layout2.csv has no hole “777”.'], True])
    await p.fill('#ecOneId', '1', 'Enter')
    c.check('the first has none before it', [await p.ev("document.getElementById('ecOneBefore').disabled"), await p.ev("document.getElementById('ecOneAfter').disabled")], [True, False])
    await p.press('#ecOneAfter')
    c.check('Next is the one after it in the table, and Previous the one before', [await p.settle("document.getElementById('ecOneId').value", '2'), await p.press('#ecOneBefore'), await p.settle("document.getElementById('ecOneId').value", '1')], ['2', None, '1'])
    await p.fill('#ecOneId', '200', 'Enter')
    c.check('and the last none after it', [await p.ev("document.getElementById('ecOneBefore').disabled"), await p.ev("document.getElementById('ecOneAfter').disabled")], [False, True])
    await p.press('#ecHolesAs [data-value="table"]')
    await p.press('#ecHoleTable thead button[data-key="tAdv"]')
    ids = await p.ev("[...document.querySelectorAll('#ecHoleTable tbody .ec-link')].slice(0, 2).map((e) => e.textContent)")
    await p.press('#ecHoleTable tbody tr:first-child .ec-link')
    await p.press('#ecOneAfter')
    c.check('in the order in which that is sorted', await p.settle("document.getElementById('ecOneId').value", ids[1]), ids[1])
    # dry holes, and a hole that is not in every realisation
    await with_dry(p)
    c.check('a hole without a flowing fracture', [await p.ev(state), await p.text('#ecOneVerdict')], ['dry', 'No flowing fracture cuts it: the buffer stays, and the canister with it.'])


@part
async def views(p, c):
    """The three ways to see the holes: what is there and what can be chosen in each, from whichever it is come to; and what is said where there is nothing."""
    await with_example(p)
    await p.show('holes')
    there = "[...document.querySelectorAll('#ecPane-holes [id^=ec]')].filter((e) => e.getClientRects().length && e.id !== 'ecHoleNote').map((e) => e.id).join(' ')"
    want = {
        'table': 'ecHolesAs ecHoleReal ecHoleFilter ecHoleFind ecHoleTable ecHoleMore', 'map': 'ecHolesAs ecHoleReal ecMapBy ecMapPlane ecChartMap ecMapLegend',
        'one': 'ecHolesAs ecHoleReal ecOneId ecOneBefore ecOneAfter ecOne ecOneVerdict ecOneGrid ecCopperLog ecChartCopper ecCopperKeys ecOneReals'}
    way = ('map', 'one', 'table', 'one', 'map', 'table')
    got = []
    for as_ in way:
        await p.press(f'#ecHolesAs [data-value="{as_}"]')
        got.append(await p.settle(there, want[as_]))
    c.check('each has what is its own, from whichever of the others', got, [want[as_] for as_ in way])

    # coloured by a number: what matters most is the darkest and lies on top
    await p.press('#ecHolesAs [data-value="map"]')
    light = "((c) => c.match(/\\w\\w/g).reduce((s, x, i) => s + parseInt(x, 16) * [0.2126, 0.7152, 0.0722][i], 0))"
    of = await p.ev('ECResults.COLOURINGS.map((x) => [x.id, x.label, x.unit])')
    top = {}
    for which, label, unit in of:
        await p.choose('#ecMapBy', which)
        await p.settle('ECPage.getState().view.mapBy', which)
        top[which] = await p.ev(f"""(() => {{ const t = document.getElementById('ecChartMap').data.find((x) => x.marker.showscale), z = t.marker.color, end = z[z.length - 1], s = t.marker.colorscale.map((x) => {light}(x[1]));
          const r = ECPage.getState().run.out.results[0], i = [...r.id].findIndex((x) => String(x) === t.customdata[z.length - 1]), v = ECResults.COLOURINGS.find((x) => x.id === '{which}').of(r, i);
          return [end === Math.max(...z), end === Math.min(...z), s.every((x, j) => !j || x < s[j - 1]), s.every((x, j) => !j || x > s[j - 1]), Math.abs(v / 10 ** end - 1) < 1e-9, t.text[z.length - 1].split('<br>').pop(), '{label}: ' + ('{which}' === 'tAdv' ? Math.round(v).toLocaleString('en') : EC.fmt(v, 3)) + ' {unit}']; }})()""")
    c.check('by a number, the highest is the darkest and lies on top, and of the times the earliest', {k: v[:5] for k, v in top.items()}, {k: [k != 'tAdv', k == 'tAdv', k != 'tAdv', k == 'tAdv', True] for k in top})
    c.check('and it is said of each dot', [v[5] for v in top.values()], [v[6] for v in top.values()])

    # a position that one of the realisations does not have
    await p.menu('ecHydroMenu', 'Remove all')
    await drop(p, ('all.csv', as_csv(layout())), ('some.csv', as_csv(layout(60))))
    await p.need('ECPage.getState().hydro.length', 2)
    await p.need(DONE)
    await p.press('#ecHolesAs [data-value="one"]')
    others = "[...document.querySelectorAll('#ecOneReals tbody tr')].map((r) => [r.cells[0].textContent, r.className, r.cells[1].textContent === 'it has no such hole'])"
    await p.fill('#ecOneId', '1', 'Enter')
    c.check('the first hole of the data is in both', await p.settle(others, [['r1: all.csv', 'total', False], ['r2: some.csv', '', False]]), [['r1: all.csv', 'total', False], ['r2: some.csv', '', False]])
    await p.fill('#ecOneId', '100', 'Enter')
    c.check('a hole that the other one does not have', await p.settle(others, [['r1: all.csv', 'total', False], ['r2: some.csv', 'dim', True]]), [['r1: all.csv', 'total', False], ['r2: some.csv', 'dim', True]])
    await p.press('#ecOneReals tbody tr:nth-child(2) .ec-link')
    c.check('looked at there: that it has none', [await p.settle(there, 'ecHolesAs ecHoleReal ecOneId ecOneBefore ecOneAfter ecHoleEmpty'), await p.text('#ecHoleEmpty')], ['ecHolesAs ecHoleReal ecOneId ecOneBefore ecOneAfter ecHoleEmpty', 'some.csv has no hole 100.'])
    await p.choose('#ecHoleReal', '0')
    c.check('and back where it is', [await p.settle("document.getElementById('ecOneId').value", '100'), await p.shown('#ecOneGrid'), await p.shown('#ecHoleEmpty')], ['100', True, False])
    await p.menu('ecHydroMenu', 'Remove all')
    got = []
    for as_ in ('table', 'map', 'one'):
        await p.press(f'#ecHolesAs [data-value="{as_}"]')
        got.append([[x for x in (await p.ev(there)).split(' ') if x in ('ecHoleTable', 'ecHoleMore', 'ecChartMap', 'ecChartMapEmpty', 'ecMapLegend', 'ecOne', 'ecHoleEmpty')], await p.text('#ecHoleEmpty')])
    c.check('without data none of them has anything but how to get some', got, [[['ecHoleEmpty'], 'Load hydro data to see every deposition hole.Open…']] * 3)


async def with_dry(p):
    rows = layout(60)
    rows[3][2], rows[3][6] = 0, 0
    await p.menu('ecHydroMenu', 'Remove all')
    await p.settle(HYDRO, [])
    await drop(p, ('dry.csv', as_csv(rows)))
    await p.need('ECPage.getState().hydro.length', 1)
    await p.need(DONE)
    await p.fill('#ecOneId', '3', 'Enter')


# --- the charts: looked at closer, pointed at, and read by their keys --------------------------------------------------

# What is said of the point under the pointer: the place on the axis, and each line's words.
POINTED = "[...document.querySelectorAll('.hoverlayer .axistext, .hoverlayer .legendtitletext, .hoverlayer .hovertext, .hoverlayer .legendtext')].map((g) => [...g.querySelectorAll('tspan.line')].map((q) => q.textContent).join(' | ') || g.textContent).map((s) => s.replace(/\\u200b/g, ''))"


def ticks(name, axis='x'):
    """What is written along an axis."""
    return f"[...{chart(name)}.querySelectorAll('.{axis}tick text')].map((t) => t.textContent.replace(/\\u200b/g, ''))"


async def plot(p, name, x='', y=''):
    """Where a chart's plot is in the window, once it stands still: its left edge, its top, its width and its height."""
    was = []

    def still(got):
        was.append(got)
        return isinstance(got, list) and got in was[:-1]
    got = await p.until(f"(() => {{ const e = {chart(name)}; if (!e._fullLayout || !e.offsetParent) return null; e.scrollIntoView({{ block: 'nearest' }}); const l = e._fullLayout, r = e.getBoundingClientRect(), a = l.xaxis{x}, b = l.yaxis{y};"
                         " return [r.left + a._offset, r.top + b._offset, a._length, b._length]; })()", still)
    if not isinstance(got, list):
        raise RuntimeError(f'there is no chart {name}: {got}')
    return got


async def point(p, name, along, down=0.5, x='', y=''):
    """The pointer on a chart, `along` it from its left edge and `down` from its top: what is said there."""
    left, top, width, height = await plot(p, name, x, y)
    await p.mouse('mouseMoved', 5, 5)
    await p.settle(POINTED, [])
    await p.mouse('mouseMoved', left + along * width, top + down * height)
    return await p.until(POINTED)


async def with_map(p):
    """The made-up layout, on its map."""
    await p.close()
    await with_example(p)
    await p.show('holes')
    await p.press('#ecHolesAs [data-value="map"]')
    await plot(p, 'Map')


@part
async def zoom(p, c):
    """A chart looked at closer: what is dragged over fills it, with marks of its own, and stays while the case is changed; and three ways back."""
    await with_layout(p, 1.4)
    await p.show('time')
    box = chart('Time')
    span = f'{box}._fullLayout.xaxis.range.map((v) => Math.round(1000 * v) / 1000)'
    back = f"(() => {{ const b = {box}.querySelector('.ec-whole'); return !!b && b.getClientRects().length > 0; }})()"
    await plot(p, 'Time')
    whole = [await p.ev(span), await p.ev(ticks('Time')), await p.ev(back)]
    c.check('at first the whole of it', whole, [[5, 6], ['100,000', '200,000', '500,000', '1,000,000'], False])

    async def closer(a=0.7, b=0.95):
        x, y, w, h = await plot(p, 'Time')
        await p.drag(x + a * w, y + h / 2, x + b * w, y + h / 2)
        return await p.until(span, lambda got: got != whole[0])
    # 0.7 and 0.95 of the decade from 100,000 are 501,187 and 891,251 years
    got = await closer()
    c.check('what is dragged over fills it', [round(x, 2) for x in got], [5.7, 5.95])
    c.check('and the chart library says and shows nothing of its own', await p.ev("[...document.querySelectorAll('.notifier-note, .modebar-btn--logo')].map((e) => e.textContent || 'its sign')"), [])
    near = ['550,000', '600,000', '650,000', '700,000', '750,000', '800,000', '850,000']
    c.check('with marks at even steps of its own, and a way back', [await p.settle(ticks('Time'), near), await p.ev(back)], [near, True])
    c.check('which covers nothing that is written along the axis', await p.ev(f"(() => {{ const b = {box}.querySelector('.ec-whole').getBoundingClientRect(); return [...{box}.querySelectorAll('.xtick text, .xtitle')].every((t) => {{ const r = t.getBoundingClientRect(); return r.left >= b.right || r.right <= b.left || r.top >= b.bottom - 1 || r.bottom <= b.top + 1; }}); }})()"))
    ends = f"{box}.data.filter((t) => t.line.width > 2).map((t) => t.y[t.y.length - 1])"
    was = await p.ev(ends)
    await put(p, 'dCan', '45 mm')
    await p.need(DONE)
    c.check('it stays while the case is changed', [await p.until(ends, lambda x: x != was) != was, await p.ev(span) == got, await p.ev(ticks('Time')) == near, await p.ev(back)], [True] * 4)
    await p.press('#ecTimeLogX')
    c.check('an axis of another kind has its whole', [await p.settle(f'{box}._fullLayout.xaxis.range', [0, 1e6]), await p.ev(back)], [[0, 1e6], False])
    await p.press('#ecTimeLogX')
    c.check('and so has the first one again', [await p.settle(span, whole[0]), await p.settle(ticks('Time'), whole[1]), await p.ev(back)], whole)

    async def twice():
        x, y, w, h = await plot(p, 'Time')
        await p.double(x + w / 2, y + h / 2)
    for name, act in (('the button', lambda: p.press('#ecChartTime .ec-whole')), ('two quick presses', twice), ('the house among the tools', lambda: p.press('#ecChartTime .modebar-btn[data-title="The whole chart"]'))):
        await closer()
        await asyncio.sleep(0.4)                                                # else Plotly takes a press for the second of two
        await act()
        c.check(f'back by {name}', [await p.settle(span, whole[0]), await p.settle(ticks('Time'), whole[1]), await p.settle(back, False)], whole)

    # a box over one panel takes that up and down too, and the time of all three
    up = f"['yaxis', 'yaxis2', 'yaxis3'].map((a) => {box}._fullLayout[a].range.map((v) => Math.round(100 * v) / 100))"
    was = await p.ev(up)
    x, y, w, h = await plot(p, 'Time', y='2')
    await p.drag(x + 0.6 * w, y + 0.1 * h, x + 0.9 * w, y + 0.8 * h)
    got = await p.until(up, lambda r: r != was)
    c.check('a box over a panel fills that panel', [got[0] == was[0], was[1][0] < got[1][0] < got[1][1] < was[1][1], got[2] == was[2], [round(x, 2) for x in await p.ev(span)]], [True, True, True, [5.6, 5.9]])
    await p.show('summary')
    await p.show('time')
    c.check('which is still so after a look at another tab', [await p.ev(up) == got, await p.ev(back)], [True, True])
    await p.press('#ecChartTime .ec-whole')
    c.check('and all of it comes back', [await p.settle(up, was), await p.settle(span, whole[0])], [was, whole[0]])

    # the histogram, along whose axes logarithms are drawn and numbers written
    await p.show('histogram')
    drawn = f"['xaxis', 'yaxis'].map((a) => {chart('Hist')}._fullLayout[a].range.map((v) => Math.round(100 * v) / 100))"
    marks = "['x', 'y'].map((a) => document.querySelectorAll('#ecChartHist .' + a + 'tick text').length)"
    was = [await p.ev(drawn), await p.ev(marks)]
    x, y, w, h = await plot(p, 'Hist')
    await p.drag(x + 0.72 * w, y + 0.42 * h, x + 0.86 * w, y + 0.52 * h)
    got = await p.until(drawn, lambda r: r != was[0])
    c.check('a box of the histogram, small as it is, has marks along both sides', [got[0][0] > was[0][0][0], got[1][1] < was[0][1][1], min(await p.until(marks, lambda n: min(n) > 1)) > 1], [True] * 3)
    await p.press('#ecChartHist .ec-whole')
    c.check('and the whole of it those it had', [await p.settle(drawn, was[0]), await p.settle(marks, was[1])], was)

    # what is written along the axes, wide and narrow
    together = ("(() => { const out = []; for (const e of document.querySelectorAll('.ec-chart')) { if (!e._fullLayout || !e.offsetParent) continue;"
                " for (const [axis, from, to] of [['x', 'left', 'right'], ['x2', 'left', 'right'], ['y', 'top', 'bottom'], ['y2', 'top', 'bottom'], ['y3', 'top', 'bottom']]) {"
                " const r = [...e.querySelectorAll('.' + axis + 'tick text')].map((t) => t.getBoundingClientRect()).filter((q) => q.width).sort((a, b) => a[from] - b[from]);"
                " if (r.some((q, i) => i && q[from] < r[i - 1][to] + (from === 'left' ? 3 : -3))) out.push(e.id + ' ' + axis); if (r.length === 1 && axis === 'x') out.push(e.id + ' one'); } } return out; })()")
    odd = {}
    for width in (1500, 900, 390):
        await p.size(width, 844)
        for tab, name, ways in (('time', 'Time', ('#ecTimeLogX',) * 2), ('histogram', 'Hist', ('#ecHistLog',) * 2), ('distributions', 'Dist', ('#ecDistLogY',) * 2), ('holes', 'Copper', ('#ecCopperLog',) * 2)):
            await p.show(tab)
            if tab == 'holes':
                await p.press('#ecHolesAs [data-value="one"]')
            for way in ('',) + ways[:1]:
                if way:
                    await p.press(way)
                await plot(p, name)
                got = await p.settle(together, [])
                if got:
                    odd[f'{width} {name} {way}'] = got
            await p.press(ways[1])
    c.check('at 1,500, 900 and 390 px no two marks of an axis run together, and none is alone', odd, {})


@part
async def filling(p, c):
    """A chart fills its place: at once when it is drawn, and when the window, the settings or what stands under it changes that."""
    await with_layout(p, 1.4)
    await p.show('time')
    await plot(p, 'Time')
    place = "document.getElementById('ecChartTime').clientWidth"
    off = "(() => { const e = document.getElementById('ecChartTime'), l = e._fullLayout; return [l.width - e.clientWidth, l.height - e.clientHeight].map(Math.round); })()"
    was, got = await p.ev(place), {}
    await p.ev("document.getElementById('ecResize').focus()")
    for what, act in (('a narrower window', lambda: p.size(1180, 900)), ('a wider one', lambda: p.size(1500, 950)), ('wider settings', lambda: p.key('ArrowRight')), ('the usual ones', lambda: p.key('Enter'))):
        await act()
        now = await p.until(place, lambda w: w != was)
        got[what] = [now != was, await p.settle(off, [0, 0])]
        was = now
    c.check('it follows the window and the handle', got, {k: [True, [0, 0]] for k in got})

    await with_map(p)
    # the list under the map comes and goes with what it is coloured by: read before anything that watches the size can put it right
    high = await p.ev("(() => { const s = document.getElementById('ecMapBy'), e = document.getElementById('ecChartMap'), out = []; for (const v of ['tAdv', 'fate']) { s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); out.push([e.clientHeight, Math.round(e._fullLayout.height)]); } return out; })()")
    c.check('drawn where there is more room than before, or less, it fits from the first moment', [high[0][0] > high[1][0], [x == y for x, y in high]], [True, [True, True]])


@part
async def reading(p, c):
    """What can be read off the charts: the words at the pointer, wherever it is, and which line is which, against the engine's numbers."""
    await with_layout(p, 1.4)
    pct = lambda x: f'{float(f"{100 * x:.3g}"):g} %'
    run = 'ECPage.getState().run.out.results'
    await p.show('time')
    for k, axis in enumerate(('', '2', '3')):
        at, words = await point(p, 'Time', 0.9, y=axis)
        value = (await p.ev(f'{AT}({num(at) + 0.5})'))[k]
        c.check(f'against time, panel {k + 1}: the time pointed at, and the count then', [abs(num(at) - 10 ** 5.9) < 6000, words.split(' (')[0]], [True, fmt4(value)])
    c.check('also where nothing happens for a long time', [abs(num((got := await point(p, 'Time', 0.3))[0]) - 10 ** 5.3) < 2000, got[1]], [True, '0 (0 to 0) from 100,000 years'])
    await p.show('distributions')
    at, words = await point(p, 'Dist', 0.4)
    share = await p.ev(f"(() => {{ const all = {run}.flatMap((r) => [...r.columns.tAdv]); return all.filter((x) => x <= {num(at) + 0.5}).length / all.length; }})()")
    c.check('a distribution: the share of the holes at or below', words, f'{pct(share)} at or below {at}')
    await p.choose('#ecDistWhich', 'velocity')
    await p.settle(chart('Dist') + '.data.length', 2)
    got = await point(p, 'Dist', 0.6)
    read = [re.match(r'(.*) : ([\d.]+ %) at or below (\S+)$', w).groups() for w in got[1:]]
    share = [await p.ev(f"(() => {{ let n = 0, m = 0; for (const r of {run}) for (let i = 0; i < r.n; i++) {{ m += 1; if ({who} || r.columns.v[i] <= {num(x)} * (1 + 6e-4)) n += 1; }} return n / m; }})()") for (_, _, x), who in zip(read, ('false', 'r.columns.reject[i]'))]
    c.check('of two lines, each by its name', [(name, abs(num(got_.split(' ')[0]) - 100 * w) < 0.6) for (name, got_, _), w in zip(read, share)], [('Velocity, all deposition holes', True), ('Velocity, after rejection', True)])

    # the copper of one hole, by hand: whole until the buffer is lost, and gone after the years the list under the chart gives
    await p.show('holes')
    await p.press('#ecHolesAs [data-value="one"]')
    got = await point(p, 'Copper', 0.7)
    lost = await p.ev(f"(() => {{ const r = {run}[0]; return r.columns.tAdv[[...r.id].findIndex((x) => String(x) === document.getElementById('ecOneId').value)]; }})()")
    rows = (await p.table('#ecCopperKeys table'))[1:]
    left = [47 * (1 - (num(got[0]) - lost) / (num(r[-1]) - lost)) for r in rows]
    c.check('the copper of a hole at a time, for each sulphide value', [w.split(' : ') for w in got[1:]], [[f'[HS⁻] {r[0][0].lower() + r[0][1:]}', f'{float(f"{x:.3g}"):g} mm'] for r, x in zip(rows, left)])

    # the bars, and a canister's dot
    await p.show('histogram')
    await plot(p, 'Hist', y='2')

    async def over(spot):
        """The pointer on the middle of a mark, found by a script: what is said there."""
        at = await p.ev(f"(() => {{ const r = ({spot}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }})()")
        await p.mouse('mouseMoved', 5, 5)
        await p.settle(POINTED, [])
        await p.mouse('mouseMoved', *at)
        return (await p.until(POINTED))[0].split(' | ')
    got = await over("[...document.querySelectorAll('#ecChartHist .barlayer .point path')].sort((a, b) => a.getBoundingClientRect().height - b.getBoundingClientRect().height).pop()")
    count_ = (await p.ev(f'{AT}(1e6)'))[0] - (await p.ev(f'{AT}(794328.2347)'))[0]
    c.check('a bar: its colour, its bin, and what it counts', [got[0].replace('−', '-'), got[1]], ['10-4–10-3 M, which holds 2.17 % of the values', f'794,328 to 1,000,000 years: {fmt4(count_)} failed canisters, corrected'])
    got = await over("[...document.querySelectorAll('#ecChartHist .scatterlayer .points path')].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)[0]")
    first = await p.ev(f"(() => {{ let b = null; {run}.forEach((r, ri) => r.failures.forEach((x) => {{ if (!b || x.tFail < b.t) b = {{ ri, id: String(x.id), t: x.tFail }}; }})); return b; }})()")
    c.check('a dot under them: the canister, its sulphide value, and when it fails', got, [f"r{first['ri'] + 1} · {first['id']}: row of value 1 of 46, 0.0001201 M", f"fails at {years(first['t'])} years"])

    # runs beside each other
    results = await results_of(p)
    await drop(p, ('One.xlsx', port_book(results)), ('Two.xlsx', port_book({**results, 'series': 'AN'})))
    await p.need('ECPage.getState().kept.length', 2)
    await p.show('compare')
    await plot(p, 'Compare')
    key = [(await p.ev(f'{run}.map((r) => r.key.meanFailedCorrected)'))]
    lo, hi = min(key[0]), max(key[0])
    c.check('a run among others: its mean, and the least and the most', await over("document.querySelector('#ecChartCompare .scatterlayer .trace:last-child .points path')"), ['The case now', f'{fmt4((lo + hi) / 2)}, mean', f'{fmt4(lo)} to {fmt4(hi)}'])
    await p.press('#ecCmpAs [data-value="time"]')
    at, *each = await point(p, 'Compare', 0.95)
    value = fmt4((await p.ev(f'{AT}({num(at) + 0.5})'))[0])
    c.check('against time: all of them at one time, also between their steps', each, [f'{name} : {value}' for name in ('The case now', 'One', 'Two')])

    # variations
    await p.show('vary')
    await study(p)
    at, *each = await point(p, 'Vary', 0.5)
    own = [await p.ev(f"{ENGINE}({{ fTDilute: {num(at)} }})")]
    c.check('a variation: its value, and the result with its range', each[0].split(' (')[0], fmt4(own[0]['meanFailedCorrected']))
    c.note([at, each])
    await p.press('#ecVarKind [data-value="each"]')
    await study(p)
    await plot(p, 'Vary')
    got = await over("document.querySelector('#ecChartVary .barlayer .trace:last-child .point path')")
    c.check('a bar of one input: what it was made, what that gives, and what it is beside', bool(re.match(r'.+: \S+.* \| \S+, against ' + re.escape(fmt4((lo + hi) / 2)) + '$', ' | '.join(got))), True)
    c.note(got)

    # a hole on the map
    await with_map(p)
    at = await p.ev(f"(() => {{ const e = {chart('Map')}, l = e._fullLayout, t = e.data[e.data.length - 1], r = e.getBoundingClientRect(); return [r.left + l._size.l + l.xaxis.d2p(t.x[0]), r.top + l._size.t + l.yaxis.d2p(t.y[0])]; }})()")
    await p.mouse('mouseMoved', *at)
    id_, *words = (await p.until(POINTED))[0].split(' | ')
    fate, lost = await p.ev(f"(() => {{ const r = {run}[0], i = [...r.id].findIndex((x) => String(x) === '{id_}'); return [ECResults.FATES[ECResults.fates(r)[i]][1], r.columns.tAdv[i]]; }})()")
    c.check('a hole on the map: its ID, what becomes of it, and when', words[:2], [fate, f'advective after {years(lost)} years'])


# How each line or point of a chart looks, and how its key in the list under it does: {name: [colour, dashes or shape]}, twice.
LOOKS = """((chart, box) => {
  const rgb = (c) => { const e = document.body.appendChild(document.createElement('i')); e.style.color = c; const v = getComputedStyle(e).color; e.remove(); return v; };
  const drawn = {}, keys = {};
  for (const t of chart.data) if (t.name) drawn[t.name] = t.mode === 'markers' ? [rgb(t.marker.color), t.marker.symbol] : [rgb(t.line.color), t.line.dash || 'solid'];
  for (const k of box.querySelectorAll('.ec-key')) {
    const l = k.querySelector('line'), f = k.querySelector('.ec-key-fill'), field = k.querySelector('input[type=text]');
    const name = field ? field.value : (k.querySelector('b') || k).textContent.trim();
    if (l) keys[name] = [rgb(l.getAttribute('stroke')), l.hasAttribute('stroke-dasharray') ? 'dash' : 'solid'];
    else if (f) keys[name] = f.classList.contains('cross') ? [getComputedStyle(f).color, 'x-thin'] : [getComputedStyle(f).backgroundColor, f.classList.contains('diamond') ? 'diamond' : 'circle'];
  }
  return [keys, drawn]; })"""


@part
async def keys(p, c):
    """Which line is which: every key has the colour and the dashes, or the shape, of what it stands for, in light and in dark."""
    looks = lambda name, box: f"{LOOKS}({chart(name)}, document.getElementById('{box}'))"
    await with_layout(p, 1.4)
    results = await results_of(p)
    await drop(p, ('One.xlsx', port_book(results)), ('Two.xlsx', port_book({**results, 'series': 'AN'})))
    await p.need('ECPage.getState().kept.length', 2)
    for theme in ('light', 'dark'):
        if theme == 'dark':
            await p.ev("document.documentElement.setAttribute('data-theme', 'dark'); document.documentElement.dispatchEvent(new CustomEvent('kvot-theme-change'))")
        await p.show('distributions')
        await p.choose('#ecDistWhich', 'qeq')
        await p.settle(chart('Dist') + '.data.length', 4)
        got, want = await p.ev(looks('Dist', 'ecDistTable'))
        c.check(f'{theme}: four curves, two colours, whole and dashed', [got == want, len({v[0] for v in got.values()}), sorted(v[1] for v in got.values())], [True, 2, ['dash', 'dash', 'solid', 'solid']])
        await p.show('holes')
        await p.press('#ecHolesAs [data-value="one"]')
        await plot(p, 'Copper')
        got, want = await p.ev(looks('Copper', 'ecCopperKeys'))
        c.check(f'{theme}: the copper for each sulphide value', [{f'[HS⁻] {k[0].lower()}{k[1:]}': v for k, v in got.items()} == want, len(want), len({v[0] for v in want.values()})], [True, 4, 4])
        await p.show('compare')
        await p.press('#ecCmpAs [data-value="time"]')
        await plot(p, 'Compare')
        got, want = await p.ev(looks('Compare', 'ecCmpList'))
        c.check(f'{theme}: the runs beside each other', [got, len({v[0] for v in want.values()})], [want, 3])
        await p.show('histogram')
        await hist(p, '#ecHistBy', 'canister')
        await p.need(BARS + '.length', 9)
        got = await p.ev(f"[...document.querySelectorAll('#ecCanisterTable tbody .ec-key-fill')].filter((e) => e.getAttribute('style')).map((e) => getComputedStyle(e).backgroundColor)")
        want = await p.ev(f"(() => {{ const rgb = (c) => {{ const e = document.body.appendChild(document.createElement('i')); e.style.color = c; const v = getComputedStyle(e).color; e.remove(); return v; }}; const by = new Map({BARS}.map((t) => [t.legendgroup, rgb(t.marker.color)])); return {HIST}.groups.map((g) => by.get(g.key)); }})()")
        c.check(f'{theme}: the canisters of the histogram, in the table\'s order', [got[:8], len(set(want))], [want[:8], 9])
        await hist(p, '#ecHistBy', 'hs')
        await p.show('vary')
        await p.choose('#ecVarSetup .ec-vary-line:nth-child(2) select', 'buffModel')
        await p.need("document.querySelectorAll('#ecVarSetup .ec-vary-line:nth-child(2) .ec-check').length", 6)
        await study(p)
        await plot(p, 'Vary')
        got, want = await p.ev(looks('Vary', 'ecVarKeys'))
        c.check(f'{theme}: a line for each buffer model', [got == want, len(want) == len({v[0] for v in want.values()}) > 1], [True, True])
    await with_map(p)
    got, want = await p.ev(looks('Map', 'ecMapLegend'))
    c.check('the kinds of holes on the map', [{k: got[k] for k in want}, len(want)], [want, 6])


# --- runs kept beside each other, and many runs of a case -------------------------------------------------------------

RUNS = "[...document.querySelectorAll('#ecCmpList tbody tr')].map((r) => { const i = r.querySelector('.ec-rename'); return i ? i.value : r.cells[0].querySelector('b').textContent; })"
SUMMARY = 'ECPage.getState().run.out.summary'
KEEP = '#ecCmpKeep'
# The rows of the table of runs, without the least and the most under a mean.
CELLS = "((id) => [...document.querySelectorAll(id + ' tbody tr')].map((r) => [...r.cells].map((x) => { const s = x.querySelector('.ec-ranged'); return s ? s.firstChild.textContent : x.textContent.trim(); })))"


async def case_with(p, key, text):
    """The case changed in one number, and run."""
    await put(p, key, text)
    await p.need(DONE)


@part
async def compare(p, c):
    """Runs kept: their names and numbers, what differs, the two charts, and a case or a run got back."""
    await p.open(width=1400, height=900)
    await p.show('compare')
    await p.press('#ecCmpNone [data-on-click="ec:keep"]')
    c.check('without data there is nothing to keep', await said(p, 'Load'), 'Load hydro data first: then there is a run to keep.')
    await drop(p, ('layout.csv', as_csv(layout())), ('layout2.csv', as_csv(layout(more=1.4))))
    await p.need('ECPage.getState().hydro.length', 2)
    await p.need(DONE)
    await p.press('#ecCmpNone [data-on-click="ec:keep"]')
    label = await p.state('run.label')
    c.check('a run is kept under what it is', [await said(p, 'Kept'), await p.ev(RUNS), await p.shown('#ecCmpNone')], [f'Kept as “{label}”.', [label], False])
    await p.press(KEEP)
    c.check('and not twice', [await said(p, 'already'), await p.ev('ECPage.getState().kept.length')], [f'This run is kept already, as “{label}”.', 1])
    await put(p, 'dCan', '30 mm')
    await p.done()
    c.check('the case as it is stands first, until it is kept', await p.settle(RUNS, ['The case now', label]), ['The case now', label])
    ink = await p.ev("[getComputedStyle(document.documentElement).getPropertyValue('--text-primary').trim(), EC.color(0)]")
    c.check('its dot is in the colour of the text, that of a run in the first of the colours', [await p.settle(f"{chart('Compare')}.data.find((t) => t.mode === 'markers').marker.color", ink), ink[0] != ink[1]], [ink, True])
    await p.press(KEEP)
    name = 'Copper thickness, dCan: 0.03 m'
    c.check('another is named after what is other than in the one before', [await said(p, 'Kept'), await p.ev(RUNS)], [f'Kept as “{name}”.', [label, name]])
    for key, text in (('mBuffAdv', '600'), ('fTDilute', '1')):
        await case_with(p, key, text)
        await p.press(KEEP)
    await p.settle('ECPage.getState().kept.length', 4)
    names = await p.ev(RUNS)
    c.check('each after its own change', names[2:], ['Buffer loss for advection: 600 kg', 'Fraction of time dilute: 1'])
    s = await p.ev(SUMMARY)
    row = (await p.ev(f"{CELLS}('#ecCmpList')"))[3]
    c.check('its numbers are the run\'s', row[1:8], [fmt4(s[k]['mean']) for k in ('meanFailedCorrected', 'meanFailed1e5Corrected', 'nFailedHighestHs')] + [years(s['earliestFailure']['mean']), fmt4(s['nAdvAtLim']['mean']), years(s['earliestAdvection']['mean']), fmt4(s['nReject']['mean'])])
    c.check('with the least and the most of the realisations under them', await p.text('#ecCmpList tbody tr:nth-child(4) td:nth-child(2) small'), f"{fmt4(s['meanFailedCorrected']['min'])}–{fmt4(s['meanFailedCorrected']['max'])}")
    diff = await p.table('#ecCmpDiff table')
    c.check('what differs: a column for each setting that is not the same in all, and only those', diff, [['Run', 'Buffer loss for advection', 'Fraction of time dilute', 'Copper thickness, dCan'],
            [names[0], '1,200 kg', '0.5', '0.047 m'], [names[1], '1,200 kg', '0.5', '0.03 m'], [names[2], '600 kg', '0.5', '0.03 m'], [names[3], '600 kg', '1', '0.03 m']])

    # the chart of key outputs
    box = chart('Compare')
    dots = f"(() => {{ const t = {box}.data.find((q) => q.mode === 'markers'); return t.x; }})()"
    kept = 'ECPage.getState().kept.map((r) => r.m.%s.mean)'
    c.check('a dot for each at its mean', await p.settle(f'JSON.stringify({dots}) === JSON.stringify({kept % "meanFailedCorrected"})'))
    c.check('and a line from the least to the most', await p.ev(f"{box}.data.filter((q) => q.mode === 'lines').map((q) => [q.x[0], q.x[1]]).every(([a, b]) => ECPage.getState().kept.some((r) => r.m.meanFailedCorrected.min === a && r.m.meanFailedCorrected.max === b))"))
    for out in await p.ev('ECVary.OUTPUTS.map((o) => o.key)'):
        await p.choose('#ecCmpOut', out)
        got = await p.settle(f"!{box}.hidden && JSON.stringify({dots}) === JSON.stringify({(kept % out)}.filter((x) => x !== null))")
        c.check(f'the same of {out}', got)
    await p.choose('#ecCmpOut', 'meanFailedCorrected')
    order = await p.ev("ECPage.getState().kept.slice().sort((a, b) => b.m.meanFailedCorrected.mean - a.m.meanFailedCorrected.mean).map((r) => r.name)")
    await p.press('#ecCmpSort')
    c.check('in order of size', [await p.settle(RUNS, order), order != names], [order, True])
    await p.press('#ecCmpSort')
    c.check('and as they were kept', await p.settle(RUNS, names), names)
    await p.press('#ecCmpLog')
    c.check('on a log scale', await p.settle(f'{box}._fullLayout.xaxis.type', 'log'), 'log')

    # what such a chart has where there is little to draw
    made = "((rows, o, log) => { const g = EC.rangeFigure(rows.map(([name, s, strong]) => ({ name, s, strong })), { label: 'What', f: EC.fmt, ...o }, log, 'k'); return g.empty || [g.traces.map((t) => [t.mode, t.x]), g.layout.xaxis.range.map((v) => Math.round(1000 * v) / 1000), g.layout.annotations.map((a) => a.text), g.layout.shapes.map((x) => x.x0), g.traces[g.traces.length - 1].text, g.layout.xaxis.title.text, g.layout.xaxis.tickformat || '', g.layout.annotations.some((a) => a.showarrow) || g.layout.yaxis.showgrid || !g.layout.yaxis.fixedrange]; })"
    none, some, zero = ['a', {'min': None, 'mean': None, 'max': None}], ['b', {'min': 0, 'mean': 5, 'max': 10}, True], ['c', {'min': 0, 'mean': 0, 'max': 0}]
    small = ['d', {'min': 0.5, 'mean': 1, 'max': 2}]
    for what, rows, o, log, want in (
            ('nothing', [none], {}, False, 'There is nothing to draw.'), ('a time that never comes', [none], {'time': True}, False, 'It happens in none of them.'), ('noughts on a log scale', [none, zero], {}, True, 'Every value is 0, which a log scale has no place for.'),
            ('none, a range and a nought', [none, some, zero], {'unit': 'kg'}, False, [[['lines', [0, 10]], ['markers', [5, 0]]], [0, 10.4], ['none'], [5], ['<b>b</b><br>5 kg, mean<br>0 to 10', '<b>c</b><br>0 kg'], 'What (kg)', '', False]),
            ('the same on a log scale, where a range from 0 starts at half of the least', [none, some, zero, small], {}, True, [[['lines', [0.25, 10]], ['lines', [0.5, 2]], ['markers', [5, 1]]], [-0.666, 1.064], ['none', '0'], [5], ['<b>b</b><br>5, mean<br>0 to 10', '<b>d</b><br>1, mean<br>0.5 to 2'], 'What', '', False]),
            ('times', [none, some], {'time': True, 'unit': 'yr'}, False, [[['lines', [0, 10]], ['markers', [5]]], [0, 10.4], ['never'], [5], ['<b>b</b><br>5 yr, mean<br>0 to 10'], 'What (yr)', ',', False]),
            ('one value, on a log scale', [['e', {'min': 100, 'mean': 100, 'max': 100}]], {}, True, [[['markers', [100]]], [1.96, 2.04], [], [], ['<b>e</b><br>100'], 'What', '', False])):
        c.check(f'of {what}', await p.ev(f'{made}({json.dumps(rows)}, {json.dumps(o)}, {json.dumps(log)})'), want)

    c.check('the chart is as high as its four runs need', await p.ev("document.getElementById('ecChartCompare').style.height"), f'{90 + 27 * 4}px')
    c.check('what a dot and its line are is said over them', await p.text('#ecCmpNote'), 'a dot is the mean over the realisations, its line goes from the least to the most')

    # against time
    await p.press('#ecCmpAs [data-value="time"]')
    c.check('which is not said over the curves, and they are as high as any chart', [await p.settle("document.getElementById('ecCmpNote').textContent", ''), await p.ev("document.getElementById('ecChartCompare').style.height")], ['', ''])
    lines = f"{box}.data.map((t) => [t.name, t.line.color, t.y[t.y.length - 1]])"
    await p.need(f'{box}.data.length', 4)
    got = await p.ev(lines)
    c.check('a staircase for each run, that ends at its number of failures', [all(close(a[2], b, 1e-4) for a, b in zip(got, await p.ev(kept % 'meanFailedCorrected'))), await p.ev(f"{box}.data.every((t) => t.line.shape === 'hv')"), len({a[1] for a in got})], [True, True, 4])
    where = "(() => { const r = document.querySelector('#ecCmpList table').getBoundingClientRect(); return [r.top, r.left, r.height].map(Math.round).join(); })()"
    was, moved = await p.ev(where), []
    for k in range(4):
        await p.press(f'#ecCmpList tbody tr:nth-child({k + 1}) input[type="checkbox"]')
        if k < 3:
            await p.settle(f'{box}.data.length', 3 - k)
        if k == 1:
            c.check('a run that is not drawn takes no colour from the others', await p.ev(lines), got[2:])
        if await p.ev(where) != was:
            moved.append((k, await p.ev(where)))
    c.check('ticks taken away one after another: nothing moves, to the last', [moved, await p.text('#ecChartCompareEmpty'), await p.shown('#ecChartCompareEmpty')], [[], 'Tick the runs to draw, in the list below.', True])
    for k in (3, 0, 1, 2):
        await p.press(f'#ecCmpList tbody tr:nth-child({k + 1}) input[type="checkbox"]')
    c.check('ticked again they are drawn, no two in one colour', [await p.settle(f'{box}.data.length', 4), await p.ev(f'new Set({box}.data.map((t) => t.line.color)).size')], [4, 4])
    other = {'log': 'linear', 'linear': 'log'}[await p.ev(f'{box}._fullLayout.xaxis.type')]
    await p.press('#ecCmpLogX')
    c.check('on the other kind of time axis', await p.settle(f'{box}._fullLayout.xaxis.type', other), other)

    # names
    await p.fill('#ecCmpList tbody tr:nth-child(2) .ec-rename', 'Thin copper', 'Tab')
    c.check('a run has the name it is given, in the list, in what differs and in the chart', [await p.settle(f"{RUNS}[1]", 'Thin copper'), (await p.table('#ecCmpDiff table'))[2][0], await p.ev(f"{box}.data.some((t) => t.name === 'Thin copper')")], ['Thin copper', 'Thin copper', True])
    await p.fill('#ecCmpList tbody tr:nth-child(2) .ec-rename', '', 'Tab')
    c.check('and keeps it where none is given', await p.settle(f"{RUNS}[1]", 'Thin copper'), 'Thin copper')

    # its case, back in the panel
    kase = await p.ev("JSON.stringify(EC.C.forJson({ ...ECPage.getState().kept[1].kase, name: '', hydroFiles: [] }))")
    await p.press('#ecCmpList tbody tr:nth-child(2) .ec-row-tools .ec-btn')
    c.check('its case is taken: the settings, and the results with them', [await p.settle('ECPage.getState().kase.name', 'Thin copper'), await p.done(), await p.ev("JSON.stringify(EC.C.forJson({ ...ECPage.getState().kase, name: '', hydroFiles: [] }))") == kase, await p.value('#ecp-dCan'), await p.value('#ecp-mBuffAdv')], ['Thin copper', True, True, '0.03', '1200'])
    c.check('that is said', (await told(p)).split(' Done')[0], 'The case of “Thin copper” is back.')
    c.check('and marked in the list, which has no other row for it', [await p.ev(RUNS), await p.text('#ecCmpList tr.now .ec-row-tools .ec-muted')], [['Thin copper' if n == name else n for n in names], 'the case now'])
    await p.press('#ecUndo')
    c.check('Undo brings the one before back', [await p.done(), await p.state('kase.params.fTDilute'), await p.state('kase.name')], [True, 1, ''])

    # out, and back
    color = await p.ev(f"{box}.data.find((t) => t.name === 'Thin copper').line.color")
    await p.press('#ecCmpList tbody tr:nth-child(1) input[type="checkbox"]')      # a colour before its own is free then
    await p.press('#ecCmpList tbody tr:nth-child(2) .ec-icon')
    c.check('a run is taken out', [await said(p, 'taken out'), len(await p.ev(RUNS))], ['“Thin copper” is taken out.', 3])
    await p.press('#ecMessage button')
    stored = f"JSON.parse(localStorage.getItem('{STORE}')).kept.map((r) => r.name)"
    c.check('and is back in its place with its own colour', [(await p.settle(f"{RUNS}[1]", 'Thin copper')), await p.settle(f"({box}.data.find((t) => t.name === 'Thin copper') || {{ line: {{}} }}).line.color", color)], ['Thin copper', color])

    c.check('for the next visit too', await p.ev(stored), await p.ev(RUNS))
    await p.press('#ecCmpList tbody tr:nth-child(1) input[type="checkbox"]')
    slots = 'ECPage.getState().kept.map((r) => r.slot)'
    c.check('a tick set again takes the first colour that is free', await p.ev(slots), [1, 2, 3, 0])
    await p.press('#ecCmpList tbody tr:nth-child(4) .ec-icon')      # the case now, which has the first: it goes on as the first row, without a tick
    await said(p, 'taken out')
    for _ in range(2):
        await p.press('#ecCmpList tbody tr:nth-child(2) input[type="checkbox"]')
    was = await p.ev(slots)
    await p.press('#ecMessage button')
    c.check('and one that is put back takes another when its own has gone to another run', [was, await p.settle(slots, [0, 2, 3, 1])], [[0, 2, 3], [0, 2, 3, 1]])

    # eight lines
    for k in range(6):
        await case_with(p, 'mBuffAdv', str(700 + 50 * k))
        await p.press(KEEP)
        await p.need('ECPage.getState().kept.length', 5 + k)
    c.check('of ten runs eight are drawn', [await p.settle(f'{box}.data.length', 8), await p.ev('ECPage.getState().kept.filter((r) => r.slot < 0).length')], [8, 2])
    await p.press('#ecCmpList tbody tr:nth-child(10) input[type="checkbox"]')
    c.check('a ninth is not, and is told why', [await said(p, 'lines are drawn'), await p.ev("document.querySelectorAll('#ecCmpList tbody input[type=checkbox]')[9].checked")], ['8 lines are drawn, which is as many as can be told apart: take a tick away first.', False])
    free = await p.ev(f'{box}.data[0].line.color')
    await p.press('#ecCmpList tbody tr:nth-child(1) input[type="checkbox"]')
    await p.settle(f'{box}.data.length', 7)
    await p.press('#ecCmpList tbody tr:nth-child(10) input[type="checkbox"]')
    c.check('with one less it takes that one\'s colour', [await p.settle(f'{box}.data.length', 8), await p.ev(f'{box}.data[{box}.data.length - 1].line.color')], [8, free])
    c.check('at 1,400 px nothing is wider than its place', await p.ev(TOO_WIDE), '')

    # a press that comes straight after a number is typed, before its run
    await p.press('#ecCmpList tbody tr:nth-child(10) .ec-icon')
    await p.fill('#ecp-mBuffAdv', '655')
    await p.press(KEEP)
    c.check('a number typed and Keep pressed at once: the run with it is made, and kept', [await p.ev('ECPage.getState().kept.length'), await p.state('kept[9].kase.params.mBuffAdv'), await p.ev(RIGHT)], [10, 655, True])

    # a case that is no longer the one of its run
    await p.press('#ecAutoRun')
    await put(p, 'dCan', '0.04')
    await p.need('ECPage.getState().stale')
    await p.press(KEEP)
    c.check('a case that was changed since its run is not kept', [await said(p, 'since this run'), await p.ev('ECPage.getState().kept.length')], ['The case has been changed since this run: press Run, and keep that.', 10])
    await p.menu('compare', 'Take all out')
    c.check('all of them out', [await said(p, 'taken out'), await p.shown('#ecCmpNone')], ['10 runs taken out.', True])
    await p.press('#ecMessage button')
    c.check('and back', [await p.settle('ECPage.getState().kept.length', 10), len(await p.ev(stored))], [10, 10])
    await p.press('#ecAutoRun')
    await p.fill('#ecCaseName', 'With a name', 'Tab')
    await p.need(DONE)
    await p.press(KEEP)
    c.check('a case that has got a name after its run is kept under it', await p.settle(f'{RUNS}.pop()', 'With a name'), 'With a name')
    await p.fill('#ecCaseName', 'With another', 'Tab')
    await p.press(KEEP)
    c.check('the same settings and results are the run that is there, by whatever name', [await said(p, 'kept already'), len(await p.ev(RUNS))], ['This run is kept already, as “With a name”.', 11])


# The key outputs of a case with other settings, by the engine alone: the means over the realisations.
ENGINE = """((set, hs) => { const s = ECPage.getState(); const out = ECModel.evaluateMany(s.hydro.map((h) => h.table), hs || ECCase.sulphide(s.kase).values, { ...s.kase.params, ...set }).summary;
  return Object.fromEntries(ECVary.OUTPUTS.map((o) => [o.key, out[o.key].mean])); })"""
SAID_RUNS = "[...document.querySelectorAll('#ecVarSaid li')].map((e) => e.textContent)"


async def study(p):
    """Run pressed, and the runs made."""
    await p.ev("ECPage.getState().study = null")
    await p.press('#ecVarRun')
    await p.need('!EC.studying() && !!ECPage.getState().study')


@part
async def vary(p, c):
    """Many runs of the case: over the values of one input or two, each input in turn, and the usual variants."""
    await p.open(width=1400, height=900)
    await p.show('vary')
    c.check('without data it says what to do, and Run is off', [await p.text('#ecVarNote'), await p.ev("document.getElementById('ecVarRun').disabled")], ['Load hydro data: open a file, or drop one on the page.', True])
    await drop(p, ('layout.csv', as_csv(layout())), ('layout2.csv', as_csv(layout(more=1.4))))
    await p.need('ECPage.getState().hydro.length', 2)
    await p.need(DONE)
    c.check('at first the fraction of dilute time, four runs', [await p.settle("document.getElementById('ecVarNote').textContent", '4 runs beside the case itself'), await p.value('#ecVarSetup [data-values="x"]'), await p.shown('#ecVarOut')], ['4 runs beside the case itself', '0.25 0.5 0.75 1', False])
    says = {'range': await p.text('#ecVarSays')}
    c.check('what each line of fields is', await p.ev("[...document.querySelectorAll('#ecVarSetup .ec-vary-name')].map((e) => e.textContent)"), ['Vary', 'A line for each'])

    # one input
    await study(p)
    box = chart('Vary')
    want = [await p.ev(f'{ENGINE}({{ fTDilute: {x} }})') for x in (0.25, 0.5, 0.75, 1)]
    means = lambda key: [w[key] for w in want]
    c.check('the curve goes through the engine\'s own numbers', [await p.settle(f"!!{box}._fullLayout"), await p.ev(f'(() => {{ const t = {box}.data[{box}.data.length - 1]; return [t.x, t.y]; }})()')], [True, [[0.25, 0.5, 0.75, 1], means('meanFailedCorrected')]])
    c.check('with the range of the two realisations behind it', await p.ev(f'{box}.data.length'), 3)
    axis = "(() => { const { layout: l } = EC.varyFigure(), near = (x) => Number(x.toPrecision(6)); return [l.xaxis.type, l.xaxis.range.map(near), l.shapes.map((q) => near(q.x0)), l.annotations.map((a) => [a.text, near(a.x)])]; })()"
    c.check('and a line at what the input is in the case', await p.ev(axis), ['linear', [0.2275, 1.0225], [0.5], [['the case', 0.5]]])
    first = "((k) => EC.varyRows().map((r) => r.slice(0, k)))"
    take = "[...document.querySelectorAll('#ecVarTable .ec-btn')].map((b) => b.getAttribute('aria-label'))"
    c.check('in the file the values as numbers, in the list a button for each', [await p.ev(f'{first}(1)'), await p.ev(take)],
            [[['Fraction of time dilute'], ['The case'], [0.25], [0.5], [0.75], [1]], [f'Take the case Fraction of time dilute {x}' for x in ('0.25', '0.5', '0.75', '1')]])
    rows = await p.ev(f"{CELLS}('#ecVarTable')")
    c.check('a row for the case itself, and one for each run', [[r[0] for r in rows], rows[1][1], rows[4][1]], [['The case', '0.25', '0.5', '0.75', '1'], fmt4(want[0]['meanFailedCorrected']), fmt4(want[3]['meanFailedCorrected'])])
    c.check('the case is where the input is what it is', rows[0][1:8], rows[2][1:8])
    got = {}
    for key in await p.ev('ECVary.OUTPUTS.map((o) => o.key)'):
        await p.choose('#ecVarWhat', key)
        some = [(x, y) for x, y in zip((0.25, 0.5, 0.75, 1), means(key)) if y is not None]
        got[key] = await p.settle(f"(() => {{ const e = {box}; if (e.hidden) return {json.dumps(not some)}; const t = e.data[e.data.length - 1]; return JSON.stringify([t.x, t.y]) === JSON.stringify({json.dumps([[x for x, _ in some], [y for _, y in some]])}); }})()")
    c.check('each of the outputs', got, {k: True for k in got})
    await p.choose('#ecVarWhat', 'meanFailedCorrected')
    was = await p.ev(f'{box}._fullLayout.xaxis.type')
    await p.press('#ecVarLogX')
    c.check('the values on the other kind of scale', await p.settle(f"{box}._fullLayout.xaxis.type !== '{was}'"))
    c.check('the line of the case with them', await p.ev(axis), ['log', [-0.620122, 0.0180618], [0.5], [['the case', -0.30103]]])
    await p.press('#ecVarLogY')
    c.check('and the result', await p.settle(f'{box}._fullLayout.yaxis.type', 'log'), 'log')
    await p.press('#ecVarLogY')

    # what cannot be run
    for text, why in (('0.5 2', '2: '), ('half', ''), ('0..1/9', '')):
        await p.fill('#ecVarSetup [data-values="x"]', text, 'Tab')
        got = await p.settle('document.querySelectorAll(".ec-field-error").length', 1)
        said_ = (await p.ev(ERRORS) or [''])[0]
        c.check(f'values that cannot be: “{text}”', [got, said_.startswith(why), await p.ev("document.getElementById('ecVarRun').disabled")], [1, True, True])
        c.note(f'{text}: {said_}')
    await p.fill('#ecVarSetup [data-values="x"]', '0..1:0.001', 'Tab')
    c.check('more values than can be run', [await p.ev("document.getElementById('ecVarRun').disabled"), len(await p.ev(ERRORS))], [True, 1])
    c.note(await p.ev(ERRORS))
    await p.fill('#ecVarSetup [data-values="x"]', '25 % 100 %', 'Tab')
    c.note([await p.ev(ERRORS), await p.text('#ecVarNote')])
    for text, there in (('60 % 100 %', []), ('10 % 40 %', []), ('0.5 1', [0.5]), ('0.2 0.5', [0.5])):
        await p.fill('#ecVarSetup [data-values="x"]', text, 'Tab')
        await study(p)
        c.check(f'the case among {text}: {"a line" if there else "none, for it is outside"}', (await p.ev(axis))[2], there)

    # a line for each value of another
    await p.choose('#ecVarSetup .ec-vary-line:nth-child(1) select', 'dCan')
    c.check('another input has values of its own to start from', await p.settle("document.querySelector('#ecVarSetup [data-values=\"x\"]').value", '25 37 47 100 mm'), '25 37 47 100 mm')
    await p.choose('#ecVarSetup .ec-vary-line:nth-child(2) select', 'buffModel')
    ticks = "[...document.querySelectorAll('#ecVarSetup .ec-vary-line:nth-child(2) .ec-check')].map((l) => [l.textContent, l.querySelector('input').checked])"
    await p.need(f'{ticks}.length', 6)
    c.check('what is to be run is kept for the next visit', await p.ev(f"(({{ x, xText, line }}) => [x, xText, line])(JSON.parse(localStorage.getItem('{STORE}')).plan)"), ['dCan', '25 37 47 100 mm', 'buffModel'])
    models = await p.ev(ticks)
    c.note(models)
    for k, (label, on) in enumerate(models):
        if on != (label.split(' ')[0] in ('NewKTH', 'OldKTH')):
            await p.press(f'#ecVarSetup .ec-vary-line:nth-child(2) .ec-check:nth-child({k + 1}) input')
    c.check('eight runs', await p.settle("document.getElementById('ecVarNote').textContent", '8 runs beside the case itself'), '8 runs beside the case itself')
    await study(p)
    await p.settle(f'{box}.data.length', 2)
    lines = {}
    for model in ('NewKTH', 'OldKTH'):
        lines[model] = [(await p.ev(f"{ENGINE}({{ buffModel: '{model}', dCan: {x} }})"))['meanFailedCorrected'] for x in (0.025, 0.037, 0.047, 0.1)]
    c.check('a line for each, with the engine\'s numbers', await p.ev(f"Object.fromEntries({box}.data.map((t) => [t.name, t.y]))"), lines)
    c.check('in the file and on the buttons both of the values', [(await p.ev(f'{first}(2)'))[:3], (await p.ev(take))[0:5:4]], [[['Copper thickness, dCan (m)', 'Buffer loss model'], ['The case', ''], [0.025, 'NewKTH']], ['Take the case Copper thickness, dCan 0.025 m, Buffer loss model NewKTH', 'Take the case Copper thickness, dCan 0.025 m, Buffer loss model OldKTH']])
    c.check('named under the chart, in the colours of the lines', [await p.ev("[...document.querySelectorAll('#ecVarKeys .ec-key')].map((e) => e.textContent.trim())") or await p.text('#ecVarKeys'), len(await p.ev(f'[...new Set({box}.data.map((t) => t.line.color))]'))], [['NewKTH', 'OldKTH'], 2])

    # a choice along the axis
    await p.choose('#ecVarSetup .ec-vary-line:nth-child(2) select', '')
    await p.choose('#ecVarSetup .ec-vary-line:nth-child(1) select', 'pessCorrGeo')
    await p.settle("document.getElementById('ecVarNote').textContent", '2 runs beside the case itself')
    await study(p)
    c.check('a choice is a row for each', await p.settle(f"{box}.layout.yaxis.ticktext && {box}.layout.yaxis.ticktext.length", 3), 3)
    c.check('in the file by its words', (await p.ev(f'{first}(1)'))[1:], [['The case'], ['on'], ['off']])
    c.note(await p.ev(f'{box}.layout.yaxis.ticktext'))
    ticks = "[...document.querySelectorAll('#ecVarSetup .ec-vary-ticks input')].map((i) => i.checked)"
    await p.press('#ecVarSetup .ec-vary-ticks .ec-check:nth-child(1) input')
    await p.settle("document.getElementById('ecVarNote').textContent", '1 run beside the case itself')
    await p.press('#ecVarSetup .ec-vary-ticks .ec-check:nth-child(2) input')
    c.check('the last tick stays, and why is said', [await said(p, 'needed'), await p.ev(ticks), await p.text('#ecVarNote')], ['One at least is needed.', [False, True], '1 run beside the case itself'])

    # values the page proposed, which have been run
    await p.choose('#ecVarSetup .ec-vary-line:nth-child(1) select', 'advConst')
    field = "document.querySelector('#ecVarSetup [data-values=\"x\"]').value"
    c.check('an input without values of its own: a decade to either side of the case', await p.settle(field, '2.7..270/4'), '2.7..270/4')
    own = await p.value('#ecp-advConst')
    await put(p, 'advConst', '20')
    c.check('until they have been run they go with the case', await p.settle(field, '2..200/4'), '2..200/4')
    await p.done()
    await study(p)
    await put(p, 'advConst', own)
    await p.done()
    c.check('and then they stay, so that the same can be run of the case as it is then', [await p.ev(field), len(await p.ev(SAID_RUNS))], ['2..200/4', 1])

    # each input in turn
    await p.press('#ecVarKind [data-value="each"]')
    await p.settle("document.querySelectorAll('#ecVarSetup select').length", 1)
    n = int(num((await p.text('#ecVarNote')).split(' ')[0]))
    await study(p)
    says['each'] = await p.text('#ecVarSays')
    c.check('each uncertain input lower and higher: all the runs were made', [await p.state('study.runs.length'), await p.state('study.runs.filter((r) => r.out).length'), await p.ev(SAID_RUNS)], [n, n, []])
    names = await p.settle(f"{box}.data.map((t) => t.name).join()", 'the input lower,the input higher')
    c.check('bars to either side of the case', [names, await p.shown('#ecVarEnds')], ['the input lower,the input higher', True])
    bars = await p.ev(f"(() => {{ const e = {box}, ticks = e.layout.yaxis.tickvals, text = e.layout.yaxis.ticktext, o = {{}}; e.data.forEach((t, i) => t.y.forEach((y, k) => {{ (o[text[ticks.indexOf(y)]] = o[text[ticks.indexOf(y)]] || {{}})[i ? 'high' : 'low'] = t.base[k] + t.x[k]; }})); return o; }})()")
    own = (await p.ev(f'{ENGINE}({{}})'))['meanFailedCorrected']
    lo, hi = [(await p.ev(f'{ENGINE}({{ dCan: {x} }})'))['meanFailedCorrected'] for x in (0.0235, 0.094)]
    copper = next((v for k, v in bars.items() if k.startswith('Copper thickness')), {})
    c.check('half and twice the copper: the bars end at the engine\'s numbers', [close(copper.get('low', own), lo, 1e-9), close(copper.get('high', own), hi, 1e-9)], [True, True])
    c.check('in the file each input with its value as a number, on the button with its unit', [(await p.ev(f'{first}(2)'))[:2], [r for r in await p.ev(f'{first}(2)') if r[0].startswith('Copper')], [t for t in await p.ev(take) if 'Copper' in t]],
            [[['Input', 'Value'], ['The case', '']], [['Copper thickness, dCan', 0.0235], ['Copper thickness, dCan', 0.094]], ['Take the case Copper thickness, dCan 0.0235 m', 'Take the case Copper thickness, dCan 0.094 m']])
    quiet = await p.text('#ecVarQuiet')
    c.check('the inputs that change nothing are named under it', quiet.startswith('Without any effect on this: '))
    sizes = await p.ev(f"(() => {{ const e = {box}, w = {{}}; e.data.forEach((t) => t.y.forEach((y, k) => {{ w[y] = Math.max(w[y] || 0, Math.abs(t.x[k])); }})); return Object.keys(w).map(Number).sort((a, b) => b - a).map((y) => w[y]); }})()")
    c.check('the largest change first', sizes, sorted(sizes, reverse=True))
    c.note(list(bars)[:5])

    # the usual variants
    await p.press('#ecVarKind [data-value="usual"]')
    await p.settle("document.querySelectorAll('#ecVarSetup .ec-usual').length", 1)
    says['usual'] = await p.text('#ecVarSays')
    c.check('what each of the three is, in a sentence', {k: v.split(':')[0].split(',')[0] for k, v in says.items()}, {'range': 'One input over several values', 'each': 'Every uncertain input that is a number', 'usual': 'What such a case is commonly asked'})
    buttons = '#ecVarSetup .ec-usual .ec-actions .ec-btn'
    await p.press(f'{buttons}:nth-child(2)')
    c.check('with none ticked it says so', [await p.settle("document.getElementById('ecVarNote').textContent", 'Tick at least one.'), await p.ev("document.getElementById('ecVarRun').disabled")], ['Tick at least one.', True])
    await p.press(f'{buttons}:nth-child(1)')
    n = await p.ev("document.querySelectorAll('#ecVarSetup .ec-usual input').length")
    c.check('All ticks them all', await p.settle("document.getElementById('ecVarNote').textContent", f'{n} runs beside the case itself'), f'{n} runs beside the case itself')
    await study(p)
    rows = {r[0]: r[1:] for r in await p.ev(f"{CELLS}('#ecVarTable')")}
    pick = lambda start: next((v for k, v in rows.items() if k.startswith(start)), [None])
    c.check('in the file a variant and what it is, on the button its name', [(await p.ev(f'{first}(2)'))[:2], [t for t in await p.ev(take) if '25 mm' in t], len(await p.ev(f'{first}(2)'))], [[['Variant', 'What it is'], ['The case', '']], ['Take the case 25 mm of copper'], n + 2])
    c.check('the case is the row that the others are held against', await p.ev("(() => { const g = EC.varyFigure(), t = g.traces[g.traces.length - 1]; return [t.marker.color[0] === EC.ink('--text-primary'), new Set(t.marker.color.slice(1)).size, g.layout.shapes.map((s) => s.x0 === t.x[0])]; })()"), [True, 1, [True]])
    c.check('each is the case with that one change', [pick('25 mm of copper')[0], pick('OldKTH')[0], pick('Always dilute')[0], pick('HSTest')[0] if any(k.startswith('HSTest') for k in rows) else None],
            [fmt4((await p.ev(f'{ENGINE}({{ dCan: 0.025 }})'))['meanFailedCorrected']), fmt4((await p.ev(f"{ENGINE}({{ buffModel: 'OldKTH' }})"))['meanFailedCorrected']), fmt4((await p.ev(f'{ENGINE}({{ fTDilute: 1 }})'))['meanFailedCorrected']), None])
    c.check('and the mean sulphide in every hole', pick('The mean in every hole')[0], fmt4((await p.ev(f"(() => {{ const v = ECCase.sulphide(ECPage.getState().kase).values; return {ENGINE}({{}}, Float64Array.of(v.reduce((a, b) => a + b, 0) / v.length)); }})()"))['meanFailedCorrected']))
    c.check('at 1,400 px nothing is wider than its place', await p.ev(TOO_WIDE), '')

    # a variation as the case
    k = await p.ev("[...document.querySelectorAll('#ecVarTable tbody tr')].findIndex((r) => r.cells[0].textContent.startsWith('25 mm of copper'))")
    was = await p.ev(KASE)
    await p.press(f'#ecVarTable tbody tr:nth-child({k + 1}) .ec-btn')
    c.check('a variation is taken as the case', [await p.settle(TAB, 'summary'), await p.done(), await p.ev('ECPage.changed()'), await p.value('#ecp-dCan'), await p.ev(RIGHT)], ['summary', True, ['dCan'], '0.025', True])
    c.check('that is said', (await told(p)).split(' Done')[0], 'The case of the variation is taken.')
    await p.show('vary')
    c.check('the runs of the case before are still there, and it says whose they are', await p.ev(SAID_RUNS), ['The case or its data have been changed since these runs were made: press Run for new ones.'])
    await p.press('#ecUndo')
    c.check('the case back, that is gone', [await p.done(), await p.ev(KASE) == was, await p.settle(f'{SAID_RUNS}.length', 0)], [True, True, 0])


# Between two slices of the runs the page gives way through a MessageChannel. This lets it do so many times and then holds the runs until go() is called, so that
# they are under way for as long as the test wants, however quick or slow the browser is.
HOLD = """(() => {
  const Real = window.__Channel = window.MessageChannel;
  let left = Infinity, held = [];
  window.MessageChannel = function () {
    const c = new Real(), post = c.port2.postMessage.bind(c.port2);
    c.port2.postMessage = (m) => { if (left > 0) { left -= 1; post(m); } else held.push(() => post(m)); };
    return c;
  };
  window.__runs = { only(n) { left = n; }, go(n = Infinity) { left = n; const all = held; held = []; all.forEach((f) => f()); }, held: () => held.length };
})()"""


@part
async def stopping(p, c):
    """Eight hundred runs: the page can be used meanwhile, and they can be stopped."""
    await with_example(p)
    await p.ev(HOLD)
    await p.show('vary')
    await p.fill('#ecVarSetup [data-values="x"]', '0.01..1:0.01', 'Tab')
    await p.choose('#ecVarSetup .ec-vary-line:nth-child(2) select', 'mBuffAdv')
    await p.fill('#ecVarSetup [data-values="line"]', '600..1300:100', 'Tab')
    c.check('800 runs', await p.settle("document.getElementById('ecVarNote').textContent", '800 runs beside the case itself'), '800 runs beside the case itself')
    await p.ev("""(() => { window.__gaps = []; let was = performance.now(); const next = () => { const now = performance.now(); if (EC.studying()) window.__gaps.push(now - was); was = now; const c = new window.__Channel(); c.port1.onmessage = next; c.port2.postMessage(0); }; next(); })()""")
    await p.ev('window.__runs.only(8); 0')
    await p.key('Enter', META)
    c.check('Cmd+Enter makes the runs here, and not the case\'s', await p.settle('EC.studying()'))
    await p.need('window.__runs.held()', 1)
    said = "Number((document.getElementById('ecVarNote').textContent.match(/^(\\d+) of 800 runs…$/) || [])[1])"
    before = await p.ev(said)
    c.note(await p.text('#ecVarNote'))
    await p.press('#ecVarStop')
    await p.ev('window.__runs.go(); 0')
    c.check('stopped', [await p.settle('EC.studying()', False), 0 < before < 800], [False, True])
    made = await p.state('study.runs.filter((r) => r.out).length')
    c.check('what was made is shown, and that it is not all', [await p.ev(SAID_RUNS), 0 < made < 800, await p.ev("document.getElementById('ecVarStop').hidden")], [[f'Stopped: {made} of 800 runs {"was" if made == 1 else "were"} made.'], True, True])
    c.note(f'{made} runs; the longest the page was held: {max(await p.ev("window.__gaps") or [0]):.0f} ms')

    # the case changed while the runs are made
    await p.ev('window.__runs.only(2); 0')
    await p.press('#ecVarRun')
    await p.need('window.__runs.held()', 1)
    before = await p.ev(said)
    await put(p, 'dCan', '30 mm')
    ran = await p.settle("ECPage.getState().run.kase.params.dCan", 0.03)
    await p.ev('window.__runs.go(2); 0')
    await p.need('window.__runs.held()', 1)
    c.check('a setting changed meanwhile: the case is run with it, and the runs go on', [ran, await p.value('#ecp-dCan'), await p.ev('EC.studying()'), await p.ev(said) > before], [0.03, '0.03', True, True])
    await p.press('#ecVarStop')
    await p.ev('window.__runs.go(); 0')
    await p.settle('EC.studying()', False)
    c.check('and they are said to be of the case before', (await p.ev(SAID_RUNS))[1:], ['The case or its data have been changed since these runs were made: press Run for new ones.'])


# The chart of a study that is made up: `rows` are [input, [what it is lower, what comes of it], the same higher], `was` what comes of the case; null is a time that never comes.
MADE = """((key, was, rows, log) => {
  const S = ECPage.getState(), kept = [S.study, S.view.varOut, S.view.varLogY];
  const out = (x) => ({ [key]: { min: x, mean: x, max: x } });
  S.study = { kind: 'each', base: { kase: S.kase, out: out(was) }, runs: rows.flatMap(([label, ...ends]) => ends.map(([x, y], side) => ({ key: label, label, side, x, out: out(y) }))), key: '', whole: true, many: 1 };
  [S.view.varOut, S.view.varLogY] = [key, log];
  const g = EC.varyFigure();
  [S.study, S.view.varOut, S.view.varLogY] = kept;
  const near = (x) => (Array.isArray(x) ? x.map(near) : typeof x === 'number' ? Number(x.toPrecision(6)) : typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, near(v)])) : x);
  return g.empty || near({ bars: g.traces.map((t) => t.y.map((y, i) => [y, t.base[i], t.x[i]])), over: g.traces[1].text[0], ends: g.layout.annotations.map((a) => [a.text, a.x, a.y, a.xanchor, a.xshift, a.showarrow]), range: g.layout.xaxis.range, case: g.layout.shapes.map((q) => [q.x0, q.x1]),
    names: g.layout.yaxis.ticktext, at: g.layout.yaxis.tickvals, scale: g.layout.xaxis.type, high: g.high, quiet: g.quiet, left: g.left });
})"""


@part
async def bars(p, c):
    """The bars of each input in turn, where they are other than one to each side: of made-up results."""
    await with_layout(p)
    await p.show('vary')
    made = lambda *a: p.ev(f'{MADE}({", ".join(map(json.dumps, a))})')
    two = [['b', ['2', 12], ['8', 14]], ['c', ['1', 10], ['4', 10]], ['a', ['1 m', 5], ['4 m', 20]]]
    want = {'bars': [[[1, 10, -5], [0, 10, 2]], [[1, 10, 10], [0, 10, 4]]], 'over': 'a: 4 m<br>20, against 10',
            'ends': [['1 m', 5, 1, 'right', -4, False], ['4 m', 20, 1, 'left', 4, False], ['8', 14, 0, 'left', 4, False]], 'range': [2, 23], 'case': [[10, 10]],
            'names': ['a', 'b'], 'at': [1, 0], 'scale': 'linear', 'high': 140, 'quiet': ['c'], 'left': []}
    c.check('the one that changes the most on top; of two ends on one side the farther has its words; what changes nothing is not among them', await made('meanFailedCorrected', 10, two, False), want)
    c.check('on a log scale the same', await made('meanFailedCorrected', 10, two, True), {**want, 'bars': [[[1, 5, 5], [0, 10, 2]], [[1, 10, 10], [0, 10, 4]]], 'scale': 'log',
            'ends': [['1 m', 0.69897, 1, 'right', -4, False], ['4 m', 1.30103, 1, 'left', 4, False], ['8', 1.14613, 0, 'left', 4, False]], 'range': [0.578558, 1.42144]})
    nought = await made('meanFailedCorrected', 10, [['a', ['1 m', 0], ['4 m', 20]]], True)
    c.check('where one of them is 0 the scale is an even one', [nought['scale'], nought['bars'], nought['range']], ['linear', [[[0, 10, -10]], [[0, 10, 10]]], [-4, 24]])
    both = await made('meanFailedCorrected', 10, [['a', ['1 m', 4], ['4 m', 8]]], False)
    c.check('both ends lower: the words of the farther, on the left', [both['ends'], both['range']], [[['1 m', 4, 0, 'right', -4, False]], [2.8, 11.2]])
    never = await made('earliestFailure', 1e5, [['a', ['1 m', 5e4], ['4 m', None]]], False)
    c.check('a time that never comes with one of them: a bar to beyond all the others, and that word', [never['bars'], never['ends'], never['over'], never['range']],
            [[[[0, 1e5, -5e4]], [[0, 1e5, 15000]]], [['1 m', 5e4, 0, 'right', -4, False], ['4 m: never', 115000, 0, 'left', 4, False]], 'a: 4 m<br>never, against 100,000', [37000, 128000]])
    only = await made('earliestFailure', None, [['a', ['1 m', None], ['4 m', 5e4]]], False)
    c.check('one that comes with one of them only', [only['bars'], only['ends'], only['over'], only['case']], [[[], [[0, 57500, -7500]]], [['4 m', 5e4, 0, 'right', -4, False]], 'a: 4 m<br>50,000, against never', [[57500, 57500]]])
    c.check('one that never comes, and a number that nothing changes', [await made('earliestFailure', None, [['a', ['1 m', None], ['4 m', None]]], False), await made('nReject', 7, [['a', ['1 m', 7], ['4 m', 7]]], False)],
            ['It never happens in any of the runs.', 'None of them changes it.'])
    many = await made('meanFailedCorrected', 100, [[f'input {k}', ['1', 100 - k], ['4', 100 + k]] for k in range(1, 28)], False)
    c.check('of 27 the 25 that change it the most', [len(many['names']), many['names'][0], many['left'], many['high']], [25, 'input 27', ['input 2', 'input 1'], 90 + 25 * 25])
    cut = await made('meanFailedCorrected', 10, [['An input with a name that is longer than its place', ['1', 5], ['4', 20]]], False)
    c.check('a long name is cut in the chart', cut['names'], ['An input with a name that is longer tha…'])


# --- workbooks of results ---------------------------------------------------------------------------------------------

REMARKS = "[...document.querySelectorAll('#ecCmpRemarks li')].map((e) => (e.className ? e.className + ': ' : '') + e.textContent)"
UNDER = "[...document.querySelectorAll('#ecCmpList tbody tr')].map((r) => (r.querySelector('.ec-under') || {}).textContent || '')"


async def results_of(p):
    """The run the page shows, as far as a workbook of the Python port tells it."""
    return await p.ev("""(() => { const { run, kase } = ECPage.getState(); return { params: ECModel.PARAMS.filter((d) => /^[a-z]\\w*$/.test(d.py)).map((d) => [d.py, kase.params[d.key]]), series: run.sulphide.name,
      table: run.out.table.map((r) => [r.index, r.id, r.dfn, r.tFail, r.f, r.tw, r.q]), names: run.names, keys: run.out.results.map((r) => r.key) }; })()""")


def port_book(got, file='Kd.xlsx', **other):
    """A workbook as the Python port writes one, of results_of(), with some of its settings other ones."""
    say = lambda v: str(v).upper() if isinstance(v, bool) else v
    params = [[k, say(other.get(k, v))] for k, v in got['params']]
    sheets = [('Case Settings', [['Parameter', 'Value'], ['Sulfide distribution', got['series']]]),
              ('Failure Data', [['Index', 'ID', 'DFN', 'tFail', 'F', 'tw', 'q']] + [[x if x is not None else '' for x in r] for r in got['table']]),
              ('Parameters', [['Run Date and Time', '2026-01-02 03:04:05'], ['hs_file_name', f'C:\\sulphide\\{file}'], ['hs_series_name', got['series']], *params])]
    for j, (name, k) in enumerate(zip(got['names'], got['keys'])):
        sheets.append((f'Out r{j + 1}', [['Hydro data file', f'//server/hydro/{name}'], ['Mean number of failed canisters at 1,000,000 years post-closure, corrected', k['meanFailedCorrected']],
                       ['Number of failed canisters at 1,000,000 years post-closure for highest sulphide concentration', k['nFailedHighestHs']], ['Mean number of failed canisters at 100,000 years post-closure, corrected', k['meanFailed1e5Corrected']],
                       ['Earliest failure time', k['earliestFailure']], ['Total number of positions', k['nTot']], ['Number of rejected positions', k['nReject']],
                       ['Number of advective positions at 1,000,000 years post-closure', k['nAdvAtLim']], ['Number of advective positions at 100,000 years post-closure', k['nAdv1e5']], ['Earliest advective time', k['earliestAdvection']]]))
    return book(sheets)


@part
async def results(p, c):
    """Workbooks with the results of runs: opened, compared, held against the page's own run, their cases taken with the sulphide they name, kept to the next visit."""
    await with_layout(p, 1.4)
    got = await results_of(p)
    n = len(got['table'])
    left = 'Seconds per year'
    await drop(p, ('Case 10.xlsx', port_book(got, d_can=0.03)), ('Case 9.xlsx', port_book(got)))
    c.check('two workbooks opened: their runs are on the Compare tab, which is shown', [await p.settle('ECPage.getState().kept.length', 2), await p.settle(TAB, 'compare'), await p.ev(STATUS), await p.ev(TONE), await said(p, 'workbooks')],
            [2, 'compare', 'The runs of 2 workbooks are on the Compare tab.', 'ok', 'The runs of 2 workbooks are on the Compare tab.'])
    c.check('by their names, after the case as it is', [await p.ev(RUNS), await p.ev(UNDER)], [['The case now', 'Case 9', 'Case 10'], ['2 realisations', '2 realisations, from its workbook', '2 realisations, from its workbook']])
    rows = await p.table('#ecCmpList table')
    c.check('with the numbers of their key outputs', rows[2][1:8], rows[1][1:8])
    c.check('the hydro data that are loaded stay as they are', [await p.ev(HYDRO), await p.ev(STALE)], [['layout.csv', 'layout2.csv'], ''])
    c.check('and what differs', await p.table('#ecCmpDiff table'), [['Run', 'Copper thickness, dCan'], ['The case now', '0.047 m'], ['Case 9', '0.047 m'], ['Case 10', '0.03 m']])
    same = f'All {n} failure times in the file are the same here, to all digits.'
    c.check('the one of the same case is held against the run here, hole by hole', await p.ev(REMARKS), [f'Case 9: {same}'])
    off = json.loads(json.dumps(got))
    for r in off['table']:
        if r[2] == 1 and r[1] == got['table'][0][1]:
            r[3] *= 0.98
    await drop(p, ('Case 11.xlsx', port_book(off)), ('Case 9.xlsx', port_book(got)), ('notes.xlsx', book([('Notes', [['Read me']])])))
    await p.settle('ECPage.getState().kept.length', 3)
    c.check('one that is there already, and one that is no such workbook, among others', [await p.settle(TONE, 'warn'), await p.ev(STATUS)], ['warn', 'Case 11.xlsx has the results of a run, which is on the Compare tab. Case 9.xlsx is there already. notes.xlsx: No sheet has a hydro header (U0 and TRAPP, or DarcyTools’ Name, Aperture and Utot). Sheets: Notes.'])
    told_ = await p.ev(REMARKS)
    c.check('another time in one hole is told, and marked', [told_[0], bool(re.fullmatch(r'odd: Case 11: Of the \d+ holes that fail in the file or here, \d+ have the same failure times in both\. Hole ' + str(got['table'][0][1]) + r' fails first after [\d,]+ years in the file and [\d,]+ here\.', told_[1])), len(told_)], [f'Case 9: {same}', True, 2])
    await p.fill('#ecCmpList tbody tr:nth-child(3) .ec-rename', 'Thin', 'Tab')
    c.check('a run that is given another name says which file it is from', await p.settle(f'{UNDER}[2]', '2 realisations, from Case 10.xlsx'), '2 realisations, from Case 10.xlsx')
    await p.press('#ecCmpAs [data-value="time"]')
    last = f"{chart('Compare')}.data.map((t) => [t.name, t.y[t.y.length - 1]])"
    await p.need(f"{chart('Compare')}.data.length", 4)
    mean = await p.ev(f'{SUMMARY}.meanFailedCorrected.mean')
    c.check('a staircase for each, to the mean that its file tells', [[name, close(y, mean, 1e-4)] for name, y in await p.ev(last)], [['The case now', True], ['Case 9', True], ['Thin', True], ['Case 11', True]])

    # one that somebody has taken the failure times out of
    await drop(p, ('Cut.xlsx', port_book({**got, 'table': []}, d_can=0.04)))
    await p.settle('ECPage.getState().kept.length', 4)
    tick = "[...document.querySelectorAll('#ecCmpList tbody tr')].map((r) => { const box = r.querySelector('input[type=checkbox]'); return [box && box.checked, !!r.querySelector('svg')]; })"
    c.check('a workbook without the failure times: that is said, and there is no line of it to tick', [await p.settle(f'{UNDER}[4]', '2 realisations, from its workbook, without the failure times'), await p.ev(tick), await p.ev(f"{chart('Compare')}.data.length")],
            ['2 realisations, from its workbook, without the failure times', [[None, True], [True, True], [True, True], [True, True], [None, False]], 4])
    c.check('the lines and the names stand under each other, with a tick or without one', await p.ev("[1, 2].map((k) => new Set([...document.querySelectorAll('#ecCmpList .ec-key')].map((e) => Math.round(e.children[k].getBoundingClientRect().left))).size)"), [1, 1])
    c.check('nor does it take one of the colours', await p.ev('ECPage.getState().kept.map((r) => r.slot)'), [0, 1, 2, -1])
    await p.press('#ecCmpList tbody tr:nth-child(4) input[type="checkbox"]')
    for row, name in ((5, 'Cut'), (4, 'Case 11')):
        await p.press(f'#ecCmpList tbody tr:nth-child({row}) .ec-row-tools .ec-icon')
        await said(p, f'“{name}” is taken out.')
        if row == 5:
            await p.press('#ecMessage button')
            await p.settle('ECPage.getState().kept.length', 4)
            c.check('taken out and put back it is as it was, without a tick, as the other that has none', [await p.ev('ECPage.getState().kept.map((r) => r.slot)'), await p.ev(RUNS)], [[0, 1, -1, -1], ['The case now', 'Case 9', 'Thin', 'Case 11', 'Cut']])
            await p.press(f'#ecCmpList tbody tr:nth-child({row}) .ec-row-tools .ec-icon')
    await p.press('#ecMessage button')
    await p.settle('ECPage.getState().kept.length', 3)
    await p.press('#ecCmpList tbody tr:nth-child(4) input[type="checkbox"]')
    await p.press('#ecCmpAs [data-value="numbers"]')
    sheets = sheets_of((await p.saved(p.menu('compare', 'Cases and results')))[0][2])
    c.check('the file of the runs says where each comes from', [r[:4] for r in sheets['Cases'][:4]], [['ID', 'Case name', 'Read from', 'Hydro data'], [1, await p.state('run.label'), None, 'layout.csv; layout2.csv'], [2, 'Case 9', 'Case 9.xlsx', 'layout.csv; layout2.csv'], [3, 'Thin', 'Case 10.xlsx', 'layout.csv; layout2.csv']])

    # its case
    await p.press('#ecCmpList tbody tr:nth-child(3) .ec-row-tools .ec-btn')
    c.check('the case of one taken into the panel, and run with the data there are', [await p.settle('ECPage.getState().kase.name', 'Thin'), await p.done(), await p.value('#ecp-dCan'), await p.ev(RIGHT), (await told(p)).split(' Done')[0], await p.ev(CASE_NOTES)], ['Thin', True, '0.03', True, 'The case of “Thin” is taken from its workbook.', []])
    await p.settle(f'{REMARKS}.length', 1)
    c.check('it is held against the run of that case then', [(await p.ev(REMARKS))[0].split(': ')[:2], await p.ev(RUNS)], [['odd', 'Thin'], ['The case now', 'Case 9', 'Thin', 'Case 11']])
    await p.press('#ecUndo')
    await p.need(DONE)

    # a sulphide series and hydro data that are elsewhere, and settings that the workbook does not have
    far = {**got, 'series': 'AN', 'names': ['far_r1.ptb', 'far_r2.ptb'], 'params': [q for q in got['params'] if q[0] not in ('d_can', 'g')]}
    await drop(p, ('Far.xlsx', port_book(far, 'Kd.xlsx')))
    await p.settle('ECPage.getState().kept.length', 4)
    c.check('what a workbook does not have is told under the table', (await p.ev(REMARKS))[-1], 'Far: 2 settings are not in the workbook and are at their defaults here: Gravitational acceleration and Copper thickness, dCan.')
    await p.ev("[...document.querySelectorAll('#ecCmpList tbody tr')].pop().querySelector('.ec-row-tools .ec-btn').click()")
    lack = 'The sulphide series AN is not here: open Kd.xlsx to use it.'
    where = 'It was made with hydro data that are not loaded here: far_r1.ptb and far_r2.ptb.'
    untold = '2 settings are not in the workbook and are at their defaults here: Gravitational acceleration and Copper thickness, dCan.'
    c.check('its case waits for the sulphide, and says for which', [await p.settle('ECPage.getState().kase.name', 'Far'), await p.ev(CASE_NOTES), await p.ev(TONE), lack in await p.ev(STATUS), await p.text('#ecHsOdd'), await p.text('#ecHsNote'), await p.ev("document.getElementById('ecHsTable').selectedOptions[0].textContent")],
            ['Far', [untold, where], 'error', True, lack, '', 'AN: not here'])
    c.check('the results shown are those of the run before', await p.settle(STALE, f'These are the results of the run before; the case as it is now cannot be run. {lack}'), f'These are the results of the run before; the case as it is now cannot be run. {lack}')
    c.check('and its hydro data are told by the first of their names', (await p.table('#ecCmpDiff table'))[-1], ['Far', 'not told', 'AN', 'far_r1 and 1 more'])
    await p.show('vary')
    c.check('no variants of it can be run', [await p.settle("document.getElementById('ecVarRun').disabled"), await p.text('#ecVarNote')], [True, lack])
    await drop(p, ('Kd.xlsx', book([('HS', [['sample', 'AH', 'AN'], [1, 2e-5, 3e-5], [2, 1e-5, 2e-5], [3, 1e-6, 4e-6]])])))
    c.check('the file it named, dropped on the page: that series of it is used at once', [await p.settle("ECPage.getState().kase.hs.file.values.length", 3), await p.done(), await p.ev('[...ECPage.getState().run.sulphide.values]'), await p.ev(RIGHT), (await told(p)).split(' Done')[0]],
            [3, True, [3e-5, 2e-5, 4e-6], True, 'Kd.xlsx has 2 series of sulphide values: AN is used, the others are in the list.'])
    c.check('and the rest of what is to be known of the case stays', [await p.ev(CASE_NOTES), await p.text('#ecHsOdd')], [[untold, where], ''])
    for _ in range(2):
        await p.press('#ecUndo')
    c.check('taken back, there is nothing to note', [await p.settle('ECPage.getState().kase.name', ''), await p.ev(CASE_NOTES)], ['', []])
    await p.press('#ecRedo')
    c.check('done again the case has its series, which is here now', [await p.settle('ECPage.getState().kase.name', 'Far'), await p.done(), await p.ev(CASE_NOTES), await p.state('run.sulphide.name')], ['Far', True, [untold, where], 'AN'])
    await drop(p, ('far_r1.csv', as_csv(layout())), ('far_r2.csv', as_csv(layout(more=1.4))))
    c.check('data by the names it has them by, whatever comes after the point', [await p.settle('ECPage.getState().hydro.length', 4), await p.settle(f'{CASE_NOTES}.length', 1)], [4, 1])

    # kept to the next visit
    await p.press('#ecSummaryAll [data-on-click="ec:keep"]') if await p.ev(TAB) == 'summary' else await p.ev('EC.keepRun()')
    await p.show('compare')
    kept, runs, remarks = await p.ev(KEPT), await p.ev(RUNS), await p.ev(REMARKS)
    stored = json.loads(await p.ev(f"localStorage.getItem('{STORE}')"))
    c.check('runs that have the same sulphide values are kept with one list of them', [len(stored['kept']), len(stored['series']), [r['kase']['hs']['file']['at'] for r in stored['kept'] if (r['kase']['hs'].get('file') or {}).get('at') is not None]], [5, 1, [0]])
    await p.goto()
    c.check('the next visit has the runs with all that is known of them', [await p.ev(KEPT) == kept, (await p.ev(RUNS))[-4:] == runs[-4:], await p.settle(f'{REMARKS}.length', 1), (await p.ev(REMARKS))[0] == remarks[-1]], [True, True, 1, True])


@part
async def opened(p, c):
    """The case of a run, opened out of its workbook; this page's own workbook given back to it; and a file that has no case."""
    await with_layout(p)
    await put(p, 'mBuffAdv', '900')
    await p.fill('#ecCaseName', 'Mine', 'Tab')
    await p.need(DONE)
    name, _, data = (await p.saved(p.menu('summary', 'All results')))[0]
    await p.menu('ecCaseMenu', 'PSAR settings')
    await p.need(DONE)
    await p.give('#ecCaseFile', [temp(name, data)])
    c.check('Open case… with a workbook of results: its settings are the case', [await p.settle('ECPage.getState().kase.params.mBuffAdv', 900), await p.done(), await p.state('kase.name'), await p.ev(CASE_NOTES), await p.ev('ECPage.getState().kept.length'), (await told(p)).split(' Done')[0]], [900, True, 'Mine', [], 0, 'The case Mine is opened.'])
    await p.give('#ecCaseFile', [temp('layout3.xlsx', book([('PM', layout(120))]))])
    c.check('and with one that has none', [await p.settle(TONE, 'error'), await p.ev(STATUS), await p.ev('ECPage.getState().hydro.length'), await p.state('kase.name')], ['error', 'layout3.xlsx: It is neither a saved case nor a workbook with the results of a run.', 1, 'Mine'])
    await p.show('compare')
    await p.give('#ecFile', [temp('Results of mine.xlsx', data)])
    n = await p.ev('ECPage.getState().run.out.table.length')
    c.check('the page\'s own workbook, opened for its results', [await p.settle(RUNS, ['The case now', 'Results of mine']), await p.ev(REMARKS)], [['The case now', 'Results of mine'], [f'Results of mine: All {n} failure times in the file are the same here, to all digits.']])


# --- what is under the hands -------------------------------------------------------------------------------------------

REDRAW = "document.documentElement.dispatchEvent(new CustomEvent('kvot-theme-change')); 0"
# Where the keyboard is: which of the controls in a place, and the text it has.
IN = "((id) => { const a = document.activeElement; return [[...document.querySelectorAll(id + ' select, ' + id + ' input, ' + id + ' button')].indexOf(a), a.value]; })"
# The page's own waits of more than three seconds pass in a fifth of one: a message at the foot goes by itself.
# What waits for more than 3 s waits for that part of it, and is noted.
HURRY = "(() => { const wait = window.setTimeout; window.__hurry = 40; window.__waits = []; window.setTimeout = (f, ms, ...rest) => { if (ms > 3000) __waits.push(ms); return wait(f, ms > 3000 ? ms / __hurry : ms, ...rest); }; })();"


@part
async def hands(p, c):
    """What is under the hands stays there while the page is drawn anew: the keyboard's place, a text half typed, and why a text cannot be read."""
    await p.open()
    c.check('at a first visit everything is shown as it is meant to be at first', await p.ev("(() => { const s = ECPage.getState(); return [s.view, s.hist, s.auto, s.tab, s.full, s.sideWidth, s.kept.length]; })()"), [{
        'changedOnly': False, 'showNames': False, 'failReal': 'all', 'timeLogX': True, 'timeEach': True, 'timeAt': '', 'distWhich': 'tAdv', 'distReal': 'all', 'distExceed': False, 'distLogY': False,
        'holesAs': 'table', 'holeFilter': 'all', 'holeReal': '0', 'mapBy': 'fate', 'mapPlane': 'xy', 'copperLog': False, 'cmpAs': 'numbers', 'cmpOut': 'meanFailedCorrected', 'cmpSort': False, 'cmpLog': False, 'cmpLogX': True,
        'varOut': 'meanFailedCorrected', 'varLogX': False, 'varLogY': False,
    }, {'count': 'corrected', 'by': 'hs', 'divisions': '5', 'pcts': 'tail', 'pctText': '95 99', 'scale': 'log', 'bins': 'medium', 'real': 'all'}, True, 'summary', False, None, 0])
    await drop(p, ('layout.csv', as_csv(layout())), ('layout2.csv', as_csv(layout(more=1.4))))
    await p.need('ECPage.getState().hydro.length', 2)
    await p.need(DONE)

    # the runs kept
    await p.show('compare')
    await p.press('#ecCmpNone [data-on-click="ec:keep"]')
    await p.need('ECPage.getState().kept.length', 1)
    await case_with(p, 'mBuffAdv', '600')
    await p.press(KEEP)
    await p.need('ECPage.getState().kept.length', 2)
    name = '#ecCmpList tbody tr:nth-child(2) .ec-rename'
    await p.fill(name, 'Hal')
    was = await p.ev(f"{IN}('#ecCmpList')")
    await p.ev(REDRAW)
    c.check('a name that is half typed stays, and the keyboard in it', [await p.ev(f"{IN}('#ecCmpList')"), was[1], await p.ev('ECPage.getState().kept[1].name')], [was, 'Hal', 'Buffer loss for advection: 600 kg'])
    await p.type('f the buffer')
    await p.key('Enter')
    c.check('typed to its end and Enter pressed it is the run\'s, and the keyboard is still there', [await p.settle('ECPage.getState().kept[1].name', 'Half the buffer'), await p.ev(f"{IN}('#ecCmpList')")], ['Half the buffer', [was[0], 'Half the buffer']])
    await p.fill(name, '', 'Enter')
    c.check('a name taken away and Enter pressed: the one there was comes back', [await p.settle(f"{IN}('#ecCmpList')", [was[0], 'Half the buffer']), await p.ev('ECPage.getState().kept[1].name')], [[was[0], 'Half the buffer'], 'Half the buffer'])
    await p.fill('#ecCmpList tbody tr:nth-child(1) .ec-rename', 'The first', 'Enter')
    c.check('and the very first field of the list', [await p.settle('ECPage.getState().kept[0].name', 'The first'), await p.ev(f"{IN}('#ecCmpList')")], ['The first', [0, 'The first']])
    if not p.browser.webkit:      # which goes to a text field all the same
        await p.size(1500, 330)
        far = "(() => { const e = document.getElementById('ecPane-compare'); return [Math.round(e.scrollTop), document.activeElement.getBoundingClientRect().bottom < e.getBoundingClientRect().top]; })()"
        await p.ev("document.getElementById('ecPane-compare').scrollTop = 1e6; 0")
        was = await p.ev(far)
        await p.ev(REDRAW)
        c.check('scrolled out of sight that field still has the keyboard, and the page does not jump to it', [was[0] > 0 and was[1], await p.ev(far), await p.ev(f"{IN}('#ecCmpList')")], [True, was, [0, 'The first']])
        await p.size(1500, 950)
    caret = '[document.activeElement.className, document.activeElement.value, document.activeElement.selectionStart, document.activeElement.selectionEnd]'
    spot = "(() => { const e = document.querySelector('%s'); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + 36, r.top + r.height / 2]; })()" % name
    await p.press_at(*await p.ev(spot))
    was = await p.ev(caret)
    await p.fill('#ecp-mBuffAdv', '620')
    await p.press_at(*await p.ev(spot))
    c.check('a name pressed straight from a setting that was typed: the caret is where it was pressed, though the list is new', [await p.done(), await p.state('kase.params.mBuffAdv'), await p.ev(caret), 0 < was[2] < len('Half the buffer')], [True, 620, was, True])
    await put(p, 'mBuffAdv', '600')
    await p.done()
    if not p.browser.webkit:      # where Tab leads to fields only
        place = "((e) => [e.className, (e.closest('tr') || {}).rowIndex, e.isConnected])(document.activeElement)"
        await p.fill(name, 'Another', 'Tab')
        c.check('Tab leads from a new name to the button that stands next, though that is new too', [await p.settle('ECPage.getState().kept[1].name', 'Another'), await p.settle(place, ['ec-icon', 2, True])], ['Another', ['ec-icon', 2, True]])
        await p.fill(name, 'Half the buffer')
        await p.key('Tab', 8)
        c.check('and back from it to what stands before', [await p.settle('ECPage.getState().kept[1].name', 'Half the buffer'), (await p.ev(place))[1:]], ['Half the buffer', [1, True]])
    await p.press('#ecCmpAs [data-value="numbers"]')
    await p.ev("document.querySelector('#ecCmpAs [data-value=\"numbers\"]').focus()")
    for key, want in (('ArrowRight', 'time'), ('ArrowRight', 'numbers'), ('ArrowLeft', 'time'), ('ArrowUp', 'numbers'), ('ArrowDown', 'time')):
        await p.key(key)
        c.check(f'{key} along the choices: {want}', [await p.settle('ECPage.getState().view.cmpAs', want), await p.ev('document.activeElement.dataset.value'), await p.ev("[...document.querySelectorAll('#ecCmpAs [role=radio]')].map((b) => [b.getAttribute('aria-checked'), b.tabIndex])")],
                [want, want, [['true', 0], ['false', -1]] if want == 'numbers' else [['false', -1], ['true', 0]]])
    await p.ev("document.querySelector('#ecCmpList tbody tr:nth-child(2) input[type=checkbox]').focus()")
    was = await p.ev(f"{IN}('#ecCmpList')")
    for on in (False, True):
        await p.key(' ')
        c.check(f'a tick set {"again" if on else "off"} by the space bar, the keyboard still on it', [await p.settle('ECPage.getState().kept[1].slot >= 0', on), await p.ev(f"{IN}('#ecCmpList')")], [on, was])

    # what is to be varied
    await p.show('vary')
    await p.choose('#ecVarSetup .ec-vary-line:nth-child(1) select', 'dCan')
    c.check('an input chosen: other fields come, and the keyboard is still on the choice', await p.ev(f"{IN}('#ecVarSetup')"), [0, 'dCan'])
    await p.fill('#ecVarSetup [data-values="x"]', '25 half')
    await p.ev(REDRAW)
    c.check('values half typed stay', await p.ev(f"{IN}('#ecVarSetup')"), [1, '25 half'])
    await p.key('Tab')
    why = await p.settle(f'{ERRORS}.length', 1) and await p.ev(ERRORS)
    c.check('left, they say what is the matter, and Run is off', [await p.value('#ecVarSetup [data-values="x"]'), why, await p.ev("document.getElementById('ecVarRun').disabled")], ['25 half', ['“25 half”: “half” is not a unit the page knows here; without one the number is in m'], True])
    await put(p, 'mBuffAdv', '900')
    await p.done()
    await p.ev(REDRAW)
    c.check('and still do when another run has been made', [await p.value('#ecVarSetup [data-values="x"]'), await p.ev(ERRORS)], ['25 half', why])
    await p.fill('#ecVarSetup [data-values="x"]', '25 47 mm', 'Tab')
    c.check('until they are put right', [await p.settle(f'{ERRORS}.length', 0), await p.ev("document.getElementById('ecVarRun').disabled")], [0, False])
    await p.press('#ecVarKind [data-value="usual"]')
    await p.ev("document.querySelectorAll('#ecVarSetup .ec-usual input')[2].focus()")
    was = await p.ev("document.querySelectorAll('#ecVarSetup .ec-usual input')[2].checked")
    await p.key(' ')
    c.check('a variant ticked by the space bar, the keyboard still on it', [await p.settle("document.querySelectorAll('#ecVarSetup .ec-usual input')[2].checked", not was), (await p.ev(f"{IN}('#ecVarSetup')"))[0]], [not was, 2])

    # a list that hangs open is not filled anew under the finger
    lists = "['ecHsTable', 'ecFailReal', 'ecDistWhich', 'ecDistReal', 'ecHoleFilter', 'ecHoleReal', 'ecHistBins'].map((id) => document.getElementById(id).options[0])"
    for tab in ('failures', 'histogram', 'distributions', 'holes'):
        await p.show(tab)
    await p.ev(f'window.__lists = {lists}; 0')
    await put(p, 'dCan', '45 mm')
    await p.done()
    for tab in ('failures', 'histogram', 'distributions', 'holes'):
        await p.show(tab)
    c.check('the lists have the same entries as before another run', await p.ev(f'{lists}.every((o, i) => !!o && o === window.__lists[i])'))

    # a field of the settings whose text cannot be read, while another is changed
    await put(p, 'mBuffAdv', 'much')
    why = await p.ev(ERRORS)
    await put(p, 'rhoCu', '8900')
    await p.done()
    await p.ev(REDRAW)
    c.check('a text that cannot be read stays with its reason while another field is changed, and run', [await p.value('#ecp-mBuffAdv'), await p.ev(ERRORS), await p.state('kase.params.mBuffAdv'), await p.state('kase.params.rhoCu')], ['much', why, 900, 8900])
    c.check('the reason belongs to the field, to a screen reader too', await p.ev("(() => { const f = document.getElementById('ecp-mBuffAdv'); return document.getElementById(f.getAttribute('aria-describedby')).textContent; })()"), why[0])
    await p.press('#ecUndo')
    await p.done()
    c.check('a step back writes every field, that one too', [await p.value('#ecp-mBuffAdv'), await p.ev(ERRORS)], ['900', []])
    c.check('a name is written as it is taken, also where the keyboard stays in its field', [await rewritten(p, '#ecCaseName', '  Thin copper '), await p.value('#ecCaseName')], [['Thin copper', True, False], 'Thin copper'])
    await p.press('#ecUndo')
    await p.done()

    # a file that is no table, straight after a change: the run of that comes later
    wrong = "(() => { const f = document.getElementById('ecp-mBuffAdv'); f.value = '%d'; f.dispatchEvent(new Event('change', { bubbles: true })); return EC.readFiles([new File(['nothing of use'], 'notes.txt')]).then(() => EC.busy()); })()"
    for kg in range(901, 906):
        busy = await p.ev(wrong % kg)
        await p.done()
        if busy:
            break
    c.check('why it could not be used is said before how the run went', [busy, (await p.ev(STATUS))[:42], 'Done in ' in await p.ev(STATUS), await p.ev(TONE)], [True, 'notes.txt: Not a hydro table: no column ca', True, 'warn'])

    # a file that has been read while something was typed
    for field, text, words in (('#ecCaseName', 'Thin', 'the name of the case'), ('#ecp-mBuffAdv', '12', 'a setting'), ('#ecFind', 'cop', 'a search')):
        await p.fill(field, text)
        n = await p.ev('ECPage.getState().hydro.length')
        await drop(p, ('notes.txt', 'nothing of use\n'))
        told = await p.until(STATUS, lambda x: x.startswith('notes.txt'))
        c.check(f'{words} half typed when a file turns out to be no table is let be', [told[:9], await p.value(field), await p.ev(FOCUS)], ['notes.txt', text, field[1:]])
        await drop(p, (f'more{n}.csv', as_csv(layout(more=1 + n / 10))))
        await p.need('ECPage.getState().hydro.length', n + 1)
        await p.done()
        c.check(f'and {words} when a table has been read and run', [await p.value(field), await p.ev(FOCUS)], [text, field[1:]])
        await p.key('Escape')


@part
async def messages(p, c):
    """The message at the foot of the window: that it goes by itself, by its button, or when it has been followed; and copying where the browser has another way for it."""
    await p.open(before=HURRY)
    await drop(p, ('layout.csv', as_csv(layout())))
    await p.need('ECPage.getState().hydro.length', 1)
    await p.need(DONE)
    boxes = "document.querySelectorAll('#ecMessage .ec-message-box').length"
    c.check('a run kept is told', await p.ev(f"(() => {{ EC.keepRun(); return [{boxes}, [...document.querySelectorAll('#ecMessage button')].map((b) => b.textContent)]; }})()"), [1, ['Compare', '×']])
    c.check('and the message goes by itself', await p.settle(MESSAGE, ''), '')
    c.check('another takes its place, its button does what it says, once, and it is gone', await p.ev(f"""(() => {{
        window.__did = 0; ECPage.getState().kept.length = 0; EC.keepRun(); EC.say('Something else.', {{ label: 'Do it', run: () => {{ window.__did++; }} }});
        const seen = [{boxes}, {MESSAGE}]; document.querySelector('#ecMessage .ec-btn').click(); return [...seen, window.__did, {MESSAGE}]; }})()"""), [1, 'Something else.', 1, ''])
    c.check('its cross shuts it', await p.ev(f"(() => {{ EC.say('A third.'); document.querySelector('#ecMessage .ec-icon').click(); return {MESSAGE}; }})()"), '')
    c.check('one that there is something to do about stays twice as long', await p.ev("(() => { __waits.length = 0; EC.say('Said.'); EC.say('To do.', { label: 'Do it', run: () => {} }); return __waits; })()"), [6000, 12000])
    await p.ev("window.__hurry = 6; EC.say('A fourth.', { label: 'Do it', run: () => {} }); 0")
    await p.mouse('mouseMoved', *await p.at('#ecMessage .ec-btn'))
    await asyncio.sleep(2.3)
    stays = await p.ev(MESSAGE)
    await p.mouse('mouseMoved', 300, 200)
    c.check('it does not go from under the pointer', [stays, await p.settle(MESSAGE, '')], ['A fourth.', ''])
    await p.ev("window.__hurry = 40; EC.say('A fifth.', { label: 'Do it', run: () => {} }); document.querySelector('#ecMessage .ec-btn').focus(); 0")
    await asyncio.sleep(1.5)
    stays = await p.ev(MESSAGE)
    await p.ev("document.getElementById('ecFind').focus()")
    c.check('nor while the keyboard is on its button', [stays, await p.settle(MESSAGE, '')], ['A fifth.', ''])

    # copying
    await p.ev("window.__hurry = 1; document.getElementById('ecFind').focus(); window.__clip.refuse = true; EC.copy('some words', 'the words'); 0")
    c.check('where the page may not write to the clipboard the browser\'s older way is taken', [await said(p, 'Copied'), await p.ev('window.__clip.old'), await p.ev(FOCUS), await p.ev("document.querySelectorAll('body > textarea').length")], ['Copied: the words.', 'some words', 'ecFind', 0])
    await p.ev("window.__clip.refuseAll = true; EC.copy('some words', 'the words'); 0")
    c.check('and where that is refused too it says so', await said(p, 'did not let'), 'The browser did not let the page copy.')


@part
async def followed(p, c):
    """A message that leads to a tab stays until that tab is opened, by its button or by hand."""
    await with_layout(p)
    await p.ev('EC.keepRun(); 0')
    await p.show('failures')
    c.check('another tab opened: it stays', (await p.ev(MESSAGE)).startswith('Kept as'))
    await p.show('compare')
    c.check('the one it leads to: it is gone', await p.settle(MESSAGE, ''), '')
    c.check('a run of one realisation has nothing to say under its name', [len(await p.ev(RUNS)), await p.ev("document.querySelectorAll('#ecCmpList .ec-under').length")], [1, 0])
    await p.show('summary')
    await case_with(p, 'mBuffAdv', '600')
    await p.press('#ecPane-summary [data-on-click="ec:keep"]')
    await said(p, 'Kept as')
    await p.press('#ecMessage .ec-btn')
    c.check('its button opens that tab', [await p.settle(TAB, 'compare'), await p.ev(MESSAGE)], ['compare', ''])


# --- a press ----------------------------------------------------------------------------------------------------------

# Every kind of control in a place, the first there is of each: by the place it is in, what it is and, in a table, its column.
KINDS = """((root) => { const seen = new Map(); for (const e of document.querySelectorAll(root + ' :is(button, a, summary, input, select, textarea)')) {
  const cell = e.closest('td, th'), kind = [(e.closest('[id]') || {}).id, e.tagName, e.className, e.type || '', cell ? cell.cellIndex : ''].join(' ').trim();
  if (!seen.has(kind) && e.getClientRects().length && !e.disabled) seen.set(kind, e); } return seen; })"""
# One of them about to be pressed, with something just typed in a field of the settings: where it is. Its click is taken note of, and goes no further.
ABOUT_TO = """((root, kind, text) => { const field = document.getElementById('ecp-mBuffAdv');
  EC.putField(field, '700', true); if (ECPage.getState().stale) EC.run();
  const it = %s(root).get(kind);
  if (!it || it === field) return null;
  field.focus(); field.select(); document.execCommand('insertText', false, text);
  it.scrollIntoView({ block: 'center' }); const r = it.getClientRects()[0], x = r.left + Math.min(r.width / 2, 30), y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
  window.__it = it; window.__got = 'no click';
  return it.contains(hit) || (it.labels && [...it.labels].some((l) => l.contains(hit))) ? [x, y] : 'under ' + (hit && (hit.id || hit.className || hit.tagName)); })""" % KINDS
NOTE = """addEventListener('click', (ev) => { const it = window.__it; if (!it) return; ev.preventDefault(); ev.stopImmediatePropagation();
  window.__got = !it.isConnected ? 'gone' : it.contains(ev.target) || (it.labels && [...it.labels].some((l) => l.contains(ev.target))) ? '' : 'beside'; }, true); 0"""


async def straight(p, root, text=None):
    """Each kind of control in a place, pressed straight from a field that has been typed in: how many, and those that did not get their click."""
    kinds = await p.ev(f'[...{KINDS}({json.dumps(root)}).keys()]')
    tried, lost = 0, {}
    for n, kind in enumerate(kinds):
        if p.browser.webkit and ' SELECT ' in kind:       # whose list there is the system's own
            continue
        at = await p.ev(f'{ABOUT_TO}({json.dumps(root)}, {json.dumps(kind)}, {json.dumps(text or str(701 + n))})')
        if at is None:
            continue
        tried += 1
        if isinstance(at, list):
            await p.press_at(*at)
        got = await p.ev('window.__got') if isinstance(at, list) else at
        if got:
            lost[kind] = got
    await p.ev('window.__it = null; 0')
    return tried, lost


@part
async def press(p, c):
    """Every kind of control among the results, pressed straight from a field of the settings that has just been typed in: the press is not lost, though the results are drawn anew by it."""
    await with_layout(p, 1.4)
    await p.ev("EC.keepRun(); EC.setParams({ mBuffAdv: 800 }, 'a test')")
    await p.done()
    await p.ev("EC.keepRun(); document.getElementById('sec-buffer').open = true; ECPage.getState().auto = false; 0")
    await p.ev(NOTE)
    for tab, ways in (('summary', ['']), ('failures', ['']), ('histogram', ['']), ('time', ['']), ('distributions', ['']), ('holes', ['table', 'map', 'one']), ('compare', ['numbers', 'time']), ('vary', ['range', 'usual', 'each'])):
        await p.show(tab)
        for way in ways:
            if way:
                await p.press({'holes': '#ecHolesAs', 'compare': '#ecCmpAs', 'vary': '#ecVarKind'}[tab] + f' [data-value="{way}"]')
            if tab == 'vary':
                await p.press('#ecVarRun')
                await p.need('!!ECPage.getState().study && !EC.studying()')
            tried, lost = await straight(p, f'#ecPane-{tab}')
            c.check(f'{tab}{", " + way if way else ""}: each kind of control gets its click', [tried > (1 if p.browser.webkit else 3), lost], [True, {}])
    tried, lost = await straight(p, '.ec-tabbar')
    c.check('so do the tabs', [tried > 1, lost], [True, {}])
    c.check('and what was typed is taken each time', await p.state('kase.params.mBuffAdv') > 700)
    await p.show('summary')
    await p.fill('#ecp-mBuffAdv', '900', 'Tab')
    await p.fill('#ecp-mBuffAdv', '910')
    await p.press('#ecStaleRun')
    c.check('Run in the bar over results that are old runs the case with what was typed last', [await p.settle('ECPage.getState().run.kase.params.mBuffAdv', 910), await p.shown('#ecStale')], [910, False])


@part
async def presses(p, c):
    """The same in the settings, where what was typed can bring lines that push the rest down: a number, and a text that is none."""
    await with_layout(p, 1.4)
    await p.ev("for (const d of document.querySelectorAll('.ec-side details')) d.open = true; EC.setParams({ dCan: 0.04, buffModel: 'OldKTH' }, 'two'); ECPage.getState().auto = false; 0")
    await p.done()
    await p.ev(NOTE)
    for what, text in (('a number', None), ('no number', 'much')):
        tried, lost = await straight(p, '.ec-side', text)
        c.check(f'{what}: each kind of control gets its click', [tried > 90, lost], [True, {}])


async def hold(p, selector):
    """The mouse's button down on something, and not up yet: where that is."""
    x, y = await p.at(selector)
    await p.mouse('mouseMoved', x, y)
    await p.mouse('mousePressed', x, y, button='left', buttons=1, clickCount=1)
    return x, y


LET_GO = {'button': 'left', 'clickCount': 1}


@part
async def held(p, c):
    """What comes to its end while a button is held: it is reckoned with at once, and drawn when the button is up."""
    await with_layout(p, 1.4)
    await unfold(p, 'buffer')
    seen = f"[document.getElementById('ecp-mBuffAdv').value, {STATUS}.split(' ms')[1], document.querySelector('.info-panel .info-facts dd').textContent, document.getElementById('ecSummaryAll').textContent]"
    ran = 'ECPage.getState().run.kase.params.mBuffAdv'
    await p.press('[data-info-key="p:mBuffAdv"] .info-btn')
    await p.settle("!!document.querySelector('.info-panel .info-panel-more')")
    was = await p.ev(seen)
    at = await hold(p, '.info-panel .info-panel-more')
    await p.ev("EC.setParams({ mBuffAdv: 600 }, 'a test')")
    c.check('a run made meanwhile is not drawn', [await p.settle(ran, 600), await p.ev(seen)], [600, was])
    await p.mouse('mouseReleased', *at, **LET_GO)
    c.check('let go, the button does what it says', [await p.settle(TAB, 'help'), await p.ev("Math.round(document.getElementById('help-advective').getBoundingClientRect().top - document.getElementById('ecHelpText').getBoundingClientRect().top)")], ['help', 6])
    now = await p.until(f"document.getElementById('ecp-mBuffAdv').value + {STATUS}.split(' ms')[1]", lambda x: x[:3] == '600')
    c.check('and the rest is drawn then', [now[:3], now[3:] != was[1]], ['600', True])
    await p.show('summary')
    await p.fill('#ecp-mBuffAdv', 'much')
    at = await hold(p, '#ecRunName')
    wrong = "[document.getElementById('ecp-mBuffAdv').getAttribute('aria-invalid'), document.querySelectorAll('.ec-field-error').length]"
    c.check('why a text cannot be read is said after the press that left its field', [await p.ev(wrong), await p.mouse('mouseReleased', *at, **LET_GO), await p.settle(wrong, ['true', 1])], [['true', 0], None, ['true', 1]])
    await p.fill('#ecp-mBuffAdv', '600', 'Tab')

    # the space bar, which presses a button when it comes up
    await p.show('failures')
    head = "document.querySelector('#ecFailTable thead button[data-key=\"tAdv\"]')"
    sort = "[document.querySelector('#ecFailTable thead button[data-key=\"tAdv\"]').closest('th').getAttribute('aria-sort'), ECPage.getState().sort.failures.key]"
    await p.ev(f'{head}.focus(); window.__head = {head}; 0')
    space = {'key': ' ', 'code': 'Space', 'windowsVirtualKeyCode': 32}
    await p.call('Input.dispatchKeyEvent', {'type': 'keyDown', 'text': ' ', **space})
    await p.ev("EC.setParams({ mBuffAdv: 640 }, 'a test')")
    c.check('nor while the space bar is held on a button', [await p.settle(ran, 640), await p.ev(f'{head} === window.__head')], [640, True])
    await p.call('Input.dispatchKeyEvent', {'type': 'keyUp', **space})
    c.check('which presses it when it is up', [await p.settle(sort, ['ascending', 'tAdv']), await p.settle(f'{head} === window.__head', False), await p.ev(f'document.activeElement === {head}')], [['ascending', 'tAdv'], False, True])

    # what else ends by itself
    files = await p.ev('ECPage.getState().hydro.length')
    at = await hold(p, '#ecTabs [data-tab="holes"]')
    await p.ev(f"window.__read = 0; EC.readFiles([new File([{json.dumps(as_csv(layout(more=1.2)))}], 'third.csv')]).then(() => {{ window.__read = 1; }}); 0")
    await asyncio.sleep(0.3)
    c.check('files that have been read are used after the press', [await p.ev('[window.__read, ECPage.getState().hydro.length]'), await p.mouse('mouseReleased', *at, **LET_GO), await p.settle('ECPage.getState().hydro.length', files + 1), await p.settle(TAB, 'holes'), await p.done()], [[0, files], None, files + 1, 'holes', True])
    await p.show('vary')
    at = await hold(p, '#ecVarSays')
    await p.ev('EC.runStudy(); 0')
    await asyncio.sleep(0.3)
    study = '[!!ECPage.getState().study, EC.studying()]'
    c.check('and the runs of a study', [await p.ev(study), await p.mouse('mouseReleased', *at, **LET_GO), await p.settle(study, [True, False])], [[False, True], None, [True, False]])

    # a list that hangs open is not made anew under the hands: the one for the lines, pressed straight from the values
    if not p.browser.webkit:
        line = "document.querySelector('#ecVarSetup .ec-vary-line:nth-child(2) select')"
        await p.fill('#ecVarSetup [data-values="x"]', '0.1 0.2 0.3')
        await p.ev(f'window.__line = {line}; 0')
        at = await hold(p, '#ecVarSetup .ec-vary-line:nth-child(2) select')
        await asyncio.sleep(0.3)
        await p.mouse('mouseReleased', *at, **LET_GO)
        c.check('a list pressed straight from the values that were typed is not made anew while it hangs open', await p.ev(f'[{line} === window.__line, ECPage.getState().plan.xText, document.activeElement === {line}]'), [True, '0.1 0.2 0.3', True])
        await p.key('Escape')

    # a release that is not told
    shown = "document.getElementById('ecp-mBuffAdv').value"
    by_script = "((type, id) => document.getElementById(id).dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, button: 0, buttons: type === 'pointerdown' ? 1 : 0, pointerType: 'mouse' })))"
    await p.show('distributions')
    for n, (what, sign) in enumerate((('the mouse moves with no button down', f"{by_script}('pointermove', 'ecPane-distributions')"), ('the press is called off', f"{by_script}('pointercancel', 'ecPane-distributions')"),
                                      ('another key is pressed', "document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))"))):
        before = await p.ev(shown)
        got = await p.ev(f"(() => {{ {by_script}('pointerdown', 'ecPane-distributions'); EC.setParams({{ mBuffAdv: {650 + n} }}, 'a test'); const held = {shown}; {sign}; return [held, {shown}]; }})()")
        c.check(f'a release that is not told: it is over when {what}', got, [before, str(650 + n)])
        await p.done()
    for n, (what, does) in enumerate((('came to nothing', ''), ('pressed something', 'pane.click();'))):
        before = await p.ev(shown)
        got = await p.ev(f"""(async () => {{
            const pane = document.getElementById('ecPane-distributions'), wait = (ms) => new Promise((go) => {{ setTimeout(go, ms); }});
            const finger = (type) => pane.dispatchEvent(new PointerEvent(type, {{ bubbles: true, isPrimary: true, button: 0, buttons: type === 'pointerdown' ? 1 : 0, pointerType: 'touch' }}));
            finger('pointerdown'); finger('pointerup'); {does}
            await wait(50);
            finger('pointerdown');
            EC.setParams({{ mBuffAdv: {670 + n} }}, 'a test');
            await wait(600);
            const held = {shown};
            finger('pointerup');
            await wait(600);
            return [held, {shown}];
        }})()""")
        c.check(f"a finger's press soon after one that {what} is waited for in its turn", got, [before, str(670 + n)])
    chosen = "document.getElementById('ecDistWhich').value = 'aperture'; document.getElementById('ecDistWhich').dispatchEvent(new Event('change', { bubbles: true }))"
    c.check('or when something has been chosen in the list that was pressed, which is drawn at once', await p.ev(f"(() => {{ {by_script}('pointerdown', 'ecDistWhich'); {chosen}; return [ECPage.getState().view.distWhich, {chart('Dist')}.layout.uirevision.split('|')[1]]; }})()"), ['aperture', 'aperture'])
    said = 'Told after Tab.'
    c.check('Tab, which can come up outside the page, holds nothing back for longer than its own moment', [await p.ev(f"(() => {{ document.body.dispatchEvent(new KeyboardEvent('keydown', {{ key: 'Tab', bubbles: true }})); EC.status('{said}'); return {STATUS}; }})()") != said, await p.settle(STATUS, said)], [True, said])
    said = 'Told while the list hung open.'
    c.check('and what came meanwhile after that', [await p.ev(f"(() => {{ {by_script}('pointerdown', 'ecDistWhich'); EC.status('{said}'); const now = {STATUS}; {chosen}; return now; }})()") != said, await p.settle(STATUS, said)], [True, said])

    # while a chart is held, Plotly has a sheet over the whole window, and that is what is told of the release
    await p.show('time')
    x, y, w, h = await plot(p, 'Time')
    span = f"{chart('Time')}._fullLayout.xaxis.range.join()"
    before, whole = await p.ev(shown), await p.ev(span)
    at = x + 0.9 * w, y + h / 2
    await p.mouse('mouseMoved', x + 0.6 * w, y + h / 2)
    await p.mouse('mousePressed', x + 0.6 * w, y + h / 2, button='left', buttons=1, clickCount=1)
    await p.mouse('mouseMoved', *at, button='left', buttons=1)
    await p.ev("EC.setParams({ mBuffAdv: 645 }, 'a test')")
    c.check('nor is anything drawn while a part of a chart is marked', [await p.settle(ran, 645), await p.ev(shown)], [645, before])
    await p.mouse('mouseReleased', *at, **LET_GO)
    c.check('but at once after it, though the mouse stands still', [await p.settle(shown, '645'), await p.until(span, lambda x: x != whole) != whole], ['645', True])
    await p.done()

    if not p.browser.webkit:
        await p.show('failures')
        await p.call('Emulation.setTouchEmulationEnabled', {'enabled': True})
        await p.fill('#ecp-mBuffAdv', '660')
        x, y = await p.at('#ecFailTable thead button[data-key="id"]')
        await p.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        await p.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        c.check('a finger\'s press straight from a field is not lost either', [await p.settle('ECPage.getState().sort.failures.key', 'id'), await p.settle('ECPage.getState().kase.params.mBuffAdv', 660)], ['id', 660])


# --- what the page hands out ------------------------------------------------------------------------------------------

RESULT_TABS = ('summary', 'failures', 'histogram', 'time', 'distributions', 'holes', 'compare', 'vary')


@part
async def workbook(p, c):
    """All results as an Excel workbook: its sheets, against the engine's own numbers, of one realisation and of two."""
    await with_layout(p)
    await p.fill('#ecCaseName', '=1+1', 'Tab')
    await p.need(DONE)
    name, kind, data = (await p.saved(p.menu('summary', 'All results')))[0]
    sheets = sheets_of(data)
    c.check('a workbook named after the case', [name, kind], ['1+1.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
    c.check('its sheets', list(sheets), ['Case Settings', 'Key Outputs', 'Failure Data', 'FreshWater Times', 'Positions', 'Against Time', 'Failure Times', 'Calc r1', 'HSData'])
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        c.check('no formula in it, whatever a case is called', [n for n in z.namelist() if n.startswith('xl/worksheets/') and b'<f>' in z.read(n)], [])
    settings = {r[0]: r[1] for r in sheets['Case Settings'] if r}
    n_params = await p.ev('ECModel.PARAMS.length')
    c.check('every parameter as it is used', [len(sheets['Case Settings']) - 4, settings['Buffer loss model'], settings['Copper thickness, dCan'], settings['Hydro data'], settings['Sulphide distribution']], [n_params, 'NewKTH', 0.047, 'layout.csv', 'HSForsmark'])
    key = await p.ev(KEY)
    out = {r[0]: r[1] if len(r) > 1 else None for r in sheets['Key Outputs']}
    c.near('the corrected mean among the key outputs', next(v for k, v in out.items() if 'orrected' in k and v and '100' not in k), key['meanFailedCorrected'], 1e-12)
    c.near('and where SKB\'s own workbook has it, in J6 of Failure Data', sheets['Failure Data'][5][9], key['meanFailedCorrected'], 1e-12)
    table = await p.ev('ECPage.getState().run.out.table.map((r) => [r.id, r.tFail, r.hs])')
    c.check('every failure time, in full', [[str(r[2]).removesuffix('.0'), r[3], r[6]] for r in sheets['Failure Times'][1:]], [[str(a), b, d] for a, b, d in table])
    calc = sheets['Calc r1']
    col = next(i for i, x in enumerate(calc[0]) if x.startswith('tAdv'))
    adv = await p.ev('[...ECPage.getState().run.out.results[0].columns.tAdv].map((x) => (x >= 1e98 ? 1e99 : x))')
    got = [r[col] if len(r) > col else None for r in calc[1:]]
    c.check('every hole, with its time to advective conditions', [len(got), all(close(g, a, 1e-12) for g, a in zip(got, adv)), 1e99 in got], [200, True, True])
    c.check('the sulphide values, highest first', [len(sheets['HSData']) - 1, close(sheets['HSData'][1][0], key['hsMax'], 1e-12)], [key['nHs'], True])
    await drop(p, ('layout2.csv', as_csv(layout(more=1.4))))
    await p.need('ECPage.getState().hydro.length', 2)
    await p.need(DONE)
    sheets = sheets_of((await p.saved(p.menu('summary', 'All results')))[0][2])
    c.check('of two realisations a sheet of holes for each, and their least, mean and most', [[s for s in sheets if s.startswith('Calc')], sheets['Key Outputs'][0]], [['Calc r1', 'Calc r2'], ['Quantity', 'min', 'mean', 'max', 'layout.csv', 'layout2.csv']])
    # a file asked for straight after a number is typed
    await put(p, 'dCan', '0.046')
    sheets = sheets_of((await p.saved(p.menu('summary', 'All results')))[0][2])
    c.check('a number typed and a file asked for at once: the file has it', {r[0]: r[1] for r in sheets['Case Settings'] if r}['Copper thickness, dCan'], 0.046)
    await put(p, 'dCan', '0.047')
    await p.need(DONE)
    # the settings changed since: a file has those of the run whose results it holds
    await p.press('#ecAutoRun')
    await put(p, 'dCan', '0.03')
    await p.need('ECPage.getState().stale')
    sheets = sheets_of((await p.saved(p.menu('summary', 'All results')))[0][2])
    c.check('a file has the settings its results were made with, not the ones typed since', {r[0]: r[1] for r in sheets['Case Settings'] if r}['Copper thickness, dCan'], 0.047)


@part
async def outputs(p, c):
    """Every entry of the Export menus, one after another: which there are, that each gives a file, and what is in the CSVs."""
    await with_layout(p, 1.4)
    await p.press('#ecSummaryAll [data-on-click="ec:keep"]')
    await put(p, 'mBuffAdv', '600')
    await p.need(DONE)
    want = {
        'summary': ['All results, Excel', 'Key outputs, CSV', 'Print…'],
        'failures': ['This table, CSV', 'All results, Excel', 'Print…'],
        'histogram': ['Bars, CSV', 'Canisters, CSV', 'All results, Excel', 'Picture (PNG)', 'Drawing (SVG)', 'Print…'],
        'time': ['This table, CSV', 'All results, Excel', 'Picture (PNG)', 'Drawing (SVG)', 'Print…'],
        'distributions': ['These curves, CSV', 'All results, Excel', 'Picture (PNG)', 'Drawing (SVG)', 'Print…'],
        'holes': ['This table, CSV', 'All results, Excel', 'Print…'],
        'compare': ['Cases and results, Excel', 'Cases, CSV', 'Results, CSV', 'Against Time, CSV', 'Picture (PNG)', 'Drawing (SVG)', 'Print…', 'Take all out'],
        'vary': ['The runs, CSV', 'The runs, Excel', 'Picture (PNG)', 'Drawing (SVG)', 'Print…'],
    }
    got, files_, bad = {}, [], []
    for tab in RESULT_TABS:
        await p.show(tab)
        if tab == 'vary':
            await study(p)
        got[tab] = await names_in(p, tab)
        for entry in got[tab]:
            text, _, hint = entry.partition(', ')
            if text == 'Take all out':
                continue
            if text == 'Print…':
                was = await p.ev('window.__printed')
                await p.menu(tab, text)
                if await p.settle('window.__printed', was + 1) != was + 1:
                    bad.append(f'{tab}: {entry}')
                continue
            saved = await p.saved(p.menu(tab, text, hint))
            if len(saved) != 1:
                bad.append(f'{tab}: {entry} gave {len(saved)} files')
                continue
            name, _, data = saved[0]
            files_.append(name)
            kind = {'Excel': '.xlsx', 'CSV': '.csv'}.get(hint) or ('.png' if 'PNG' in text else '.svg')
            if not name.endswith(kind) or len(data) < 40 or (kind == '.csv' and len({len(r) for r in rows_of(data)}) != 1):
                bad.append(f'{tab}: {entry}: {name}, {len(data)} bytes, rows of {sorted({len(r) for r in rows_of(data)}) if kind == ".csv" else "–"} cells')
            elif kind == '.csv' and re.search(rb'NaN|undefined|null|Infinity|\[object', data):
                bad.append(f'{tab}: {entry}: a cell of {name} is no value: {re.search(rb".*(NaN|undefined|null|Infinity|.object).*", data)[0][:160]}')
    c.check('the entries of each menu', got, want)
    c.check('each gives one file of its kind, a CSV with as many cells in every row, and blank ones where there is no value', bad, [])
    c.check('no two different things under one name: only all the results are in more than one menu', sorted({n for n in files_ if files_.count(n) > 1}), ['layout-and-1-more_NewKTH_HSForsmark.xlsx'])
    c.note(sorted(set(files_)))

    # what is in the files that no other part has looked at
    keys = await p.ev('ECPage.getState().run.out.results.map((r) => r.key)')
    await p.show('summary')
    data = (await p.saved(p.menu('summary', 'Key outputs')))[0][2]
    c.check('in a CSV file numbers stand without quotation marks, which are for words', [re.findall(rb'"-?[\d.]+(?:e[-+]?\d+)?"', data), data.count(b'"') // 2 >= 12], [[], True])
    rows = rows_of(data)
    c.check('Key outputs: mean, least, most and each realisation, in full', [rows[0], next([float(x) for x in r[1:]] for r in rows if 'corrected' in r[0].lower() and '100,000' not in r[0])],
            [['Output', 'Mean', 'Min', 'Max', 'layout.csv', 'layout2.csv'], (lambda v: [sum(v) / 2, min(v), max(v), *v])([k['meanFailedCorrected'] for k in keys])])
    await p.show('compare')
    sheets = sheets_of((await p.saved(p.menu('compare', 'Cases and results')))[0][2])
    c.check('Cases and results: what each run was made with, and what it came to', [list(sheets), [r[1] for r in sheets['Cases'][1:]], sheets['Results'][0][:2]], [['Cases', 'Results', 'Against Time'], [await p.state('run.label'), await p.state('kept[0].name')], ['ID', 'Case name']])
    at = next(i for i, x in enumerate(sheets['Cases'][0]) if x.startswith('Buffer loss for advection'))
    c.check('the setting that is not the same among them', [r[at] for r in sheets['Cases'][1:]], [600, 1200])
    at = sheets['Results'][0].index('Failed canisters, corrected mean, mean')
    c.check('their corrected means', [close(sheets['Results'][1][at], sum(k['meanFailedCorrected'] for k in keys) / 2, 1e-12), close(sheets['Results'][2][at], await p.state('kept[0].m.meanFailedCorrected.mean'), 1e-12)], [True, True])
    await p.show('vary')
    rows = rows_of((await p.saved(p.menu('vary', 'The runs', 'CSV')))[0][2])
    c.check('the runs of a variation: the case, then each value', [rows[0][:4], [r[0] for r in rows[1:]]], [['Fraction of time dilute', 'Failed canisters, corrected mean, mean', 'min', 'max'], ['The case', '0.25', '0.5', '0.75', '1']])
    c.near('with the numbers in full', rows[1][1], sum(k['meanFailedCorrected'] for k in keys) / 2, 1e-12)


@part
async def pictures(p, c):
    """Every chart as a picture and as a drawing, from the dark theme: in light colours, with the words that explain it."""
    await with_example(p, theme='dark')
    await p.press('#ecSummaryAll [data-on-click="ec:keep"]')
    await put(p, 'dCan', '0.03')
    await p.need(DONE)

    async def look(tab, what, high, *texts):
        """The two files of the chart that is open."""
        _, _, png = (await p.saved(p.menu(tab, 'Picture (PNG)')))[0]
        _, _, svg = (await p.saved(p.menu(tab, 'Drawing (SVG)')))[0]
        if os.environ.get('EC_KEEP'):
            for data, kind in ((png, 'png'), (svg, 'svg')):
                with open(os.path.join(os.environ['EC_KEEP'], f'{what}.{kind}'.replace(' ', '-')), 'wb') as f:
                    f.write(data)
        words = [''.join(e.itertext()) for e in ET.fromstring(svg).iter('{http://www.w3.org/2000/svg}text')]
        inks = {m for e in ET.fromstring(svg).iter('{http://www.w3.org/2000/svg}text') for m in re.findall(r'fill: (rgb\([^)]*\))', e.get('style') or '')}
        c.check(f'{what}: a picture of its size, a drawing on white with dark letters', [png[:4], [int.from_bytes(png[k:k + 4], 'big') / 2 for k in (16, 20)], b'fill: rgb(255, 255, 255)' in svg[:3000], [i for i in sorted(inks) if sum(map(int, re.findall(r'\d+', i))) > 330]], [b'\x89PNG', [1000, high], True, []])
        c.check(f'{what}: in no font that only the page has', b'Plex' in svg, False)
        named = [''.join(e.itertext()) for e in ET.fromstring(svg).iter('{http://www.w3.org/2000/svg}text') if e.get('class') == 'legendtext']
        c.check(f'{what}: room after each name of its legend, which would lose its last letter\'s edge', [w for w in named if not w.endswith('\u00a0')], [])
        c.check(f'{what}: what its axes and its colours are', [t for t in texts if not any(t in w for w in words)], [])
    await p.show('histogram')
    await p.need(BARS + '.length > 0')
    await look('histogram', 'histogram', 600, 'years')
    await p.show('time')
    await look('time', 'time', 800, 'time (years)', 'Failed canisters, corrected mean', 'Advective positions')
    await p.show('distributions')
    await look('distributions', 'distribution', 600, 'years', 'share of all holes')
    await p.show('holes')
    await p.press('#ecHolesAs [data-value="map"]')
    high = await p.ev("(() => { const t = ECPage.getState().run.tables[0], w = (a) => Math.max(...a) - Math.min(...a); return Math.round(170 + 1.1 * 916 * w(t.y) / w(t.x)); })()")
    await look('holes', 'map', high, 'x (m)', 'y (m)', 'Can fail')
    await p.choose('#ecMapBy', 'tAdv')
    await look('holes', 'map by a number', high, 'x (m)')
    await p.choose('#ecMapPlane', 'xz')
    await look('holes', 'map from the south', 600, 'x (m)', 'z (m)')
    await p.press('#ecHolesAs [data-value="one"]')
    await look('holes', 'copper', 600, 'time (years)')
    await p.show('compare')
    await look('compare', 'compare', 600, 'The case now', 'Failed canisters')
    await p.press('#ecCmpAs [data-value="time"]')
    await look('compare', 'compare in time', 600, 'The case now', 'time (years)')
    await p.show('vary')
    await study(p)
    await look('vary', 'vary', 600, 'Fraction of time dilute')
    await p.press('#ecVarKind [data-value="each"]')
    await study(p)
    await look('vary', 'each in turn', max(600, await p.ev("EC.varyFigure().high") + 90), 'the input lower', 'the input higher', 'Copper thickness')
    c.check('and the page has its dark colours', await p.ev(f"[document.documentElement.getAttribute('data-theme'), {chart('Vary')}.layout.font.color === getComputedStyle(document.documentElement).getPropertyValue('--text-primary').trim()]"), ['dark', True])


@part
async def offline(p, c):
    """Without what comes from elsewhere: everything but the charts and Excel works, and the page says what is missing."""
    if p.browser.webkit:
        c.note('nothing can be held back from the page in this engine: skipped')
        await p.open()
        return
    p.no_cdn = True
    await with_layout(p, 1.4)
    c.check('the model runs, and its numbers are there', [await p.done(), await p.ev(RIGHT), await p.ev("document.querySelectorAll('#ecCards .ec-card').length")], [True, True, 6])
    said_ = {}
    for tab in RESULT_TABS[2:5]:
        await p.show(tab)
        said_[tab] = await p.ev("[...document.querySelectorAll('.ec-pane:not([hidden]) .ec-empty')].filter((e) => e.getClientRects().length).map((e) => e.textContent)")
    c.check('in the place of a chart it says why there is none', said_, {t: ['The chart library (Plotly) did not load; the tables have the numbers.'] for t in said_})
    c.check('with the numbers under it', await p.ev("document.querySelectorAll('#ecDistTable tbody tr').length") > 0)
    await p.menu('distributions', 'Picture (PNG)')
    c.check('no picture, and why', await said(p, 'picture'), 'No picture was made: the chart library did not load.')
    await p.menu('distributions', 'All results')
    c.check('no workbook, and what to do instead', await said(p, 'Excel'), 'Excel files need a script that did not load. The CSV files have the same numbers.')
    name, _, data = (await p.saved(p.menu('distributions', 'These curves')))[0]
    c.check('a CSV file as ever', [name.endswith('.csv'), len(rows_of(data)) > 100], [True, True])
    await drop(p, ('two.xlsx', book([('Results', layout(20))])))
    got = await p.until(STATUS, lambda t: 'did not load' in str(t))
    c.check('an Excel file cannot be read, and it says why', ['CSV files need none' in str(got), await p.ev('ECPage.getState().hydro.length')], [True, 2])
    c.note(got)
    p.no_cdn = False
    await p.saved(p.menu('distributions', 'All results'))
    c.check('back on the network the workbook is made, without the page being opened anew', (await p.ev('window.__saved.map((f) => f.name)'))[0].endswith('.xlsx'))
    p.console = [t for t in p.console if not t.startswith('[resource-load] ')]      # the site's own note of what it did not get


# --- how it looks: themes, windows, a phone, paper --------------------------------------------------------------------

ALL_TABS = ('settings', 'summary', 'failures', 'histogram', 'time', 'distributions', 'holes', 'compare', 'vary', 'help')
INK = "getComputedStyle(document.documentElement).getPropertyValue('--text-primary').trim()"
# The texts that are too faint for what is behind them.
FAINT = """(() => {
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const rgb = (s) => s.match(/[\\d.]+/g).map(Number), under = (e) => { for (let q = e; q; q = q.parentElement) { const c = rgb(getComputedStyle(q).backgroundColor); if (c.length < 4 || c[3] > 0.99) return c.slice(0, 3); } return [255, 255, 255]; };
  const bad = [];
  for (const e of document.querySelectorAll('.ec *')) {
    if (!e.getClientRects().length || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || e.closest('svg, :disabled, [disabled], .ec-param.idle')) continue;
    const a = lum(rgb(getComputedStyle(e).color).slice(0, 3)), b = lum(under(e)), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (r < 4.5) bad.push(e.textContent.trim().slice(0, 30) + ' ' + r.toFixed(2));
  }
  return [...new Set(bad)]; })()"""


# The headings that do not stand over their column as its cells do.
ASKEW = """(() => {
  const side = (e) => getComputedStyle(e).textAlign.replace('start', 'left').replace('end', 'right'), out = [];
  for (const t of document.querySelectorAll('.ec .ec-table')) {
    if (!t.getClientRects().length || !t.tHead) continue;
    const rows = [...t.tBodies].flatMap((b) => [...b.rows]).filter((r) => !r.matches('.group, .total'));
    [...t.tHead.rows[0].cells].forEach((h, q) => { const c = rows.map((r) => r.cells[q]).find((x) => x && x.textContent.trim()); if (h.textContent.trim() && c && side(c) !== side(h)) out.push(h.textContent.trim().slice(0, 40)); });
  }
  return out; })()"""


async def full(p, **how):
    """The page with something on every tab: the made-up layout, a run kept, another case, and its variations."""
    await with_example(p, **how)
    await p.ev("EC.keepRun(); document.querySelectorAll('.ec-side details').forEach((d) => { d.open = true; })")
    await p.ev("EC.setParams({ mBuffAdv: 600 }, 'the buffer loss')")
    await p.need(DONE)
    await p.ev('EC.runStudy()')
    await p.need('!EC.studying() && !!ECPage.getState().study')


@part
async def theme(p, c):
    """The dark theme from the start, and the theme changed under the page: charts, keys and texts follow it."""
    await full(p, theme='dark')
    faint, askew = {}, {}
    for look, other in (('dark', 'light'), ('light', 'dark')):
        ink = await p.ev(INK)
        for tab in ALL_TABS[1:]:
            await p.show(tab)
            for as_ in ('table', 'map', 'one') if tab == 'holes' else (None,):
                if as_:
                    await p.press(f'#ecHolesAs [data-value="{as_}"]')
                box = {'histogram': 'Hist', 'time': 'Time', 'distributions': 'Dist', 'compare': 'Compare', 'vary': 'Vary'}.get(tab) or {'map': 'Map', 'one': 'Copper'}.get(as_)
                if box and not await p.settle(f"{chart(box)}.hidden || ({chart(box)}.layout || {{ font: {{}} }}).font.color === '{ink}'"):
                    faint[f'{look} {tab} chart'] = await p.ev(f'{chart(box)}.layout.font.color')
                got = await p.settle(FAINT, [], 2)      # a colour glides for a moment after the theme is changed
                if got:
                    faint[f'{look} {tab} {as_ or ""}'] = got
                got = await p.ev(ASKEW)
                if got:
                    askew[f'{tab} {as_ or ""}'] = got
        c.check(f'{look}: the browser\'s own bars and boxes too', await p.ev('getComputedStyle(document.documentElement).colorScheme'), look)
        await p.show('time')
        await p.press('footer .theme-toggle')
        c.check(f'the theme changed to {other} while a chart is open: it follows', await p.settle(f"document.documentElement.getAttribute('data-theme') === '{other}' && {chart('Time')}.layout.font.color === {INK}"))
    c.check('every chart in the ink of the theme, every text with a contrast of 4.5 or more', faint, {})
    c.check('every heading of a table stands over its column as what is in it does', askew, {})
    await p.show('distributions')
    await p.choose('#ecDistWhich', 'erosion')
    same = f"(() => {{ const lines = {chart('Dist')}.data.map((t) => t.line.color), keys = [...document.querySelectorAll('#ecDistTable tbody .ec-key line')].map((e) => e.getAttribute('stroke')); return lines.length > 0 && lines.every((x) => keys.includes(x)); }})()"
    c.check('the keys under a chart have the colours of its lines', await p.settle(same))
    first = f"{chart('Dist')}.data[0].line.color"
    one = await p.ev(first)
    await p.press('footer .theme-toggle')
    c.check('after a change too, which are others on the other ground', [await p.until(first, lambda x: x != one) != one, await p.settle(same)], [True, True])


@part
async def widths(p, c):
    """Windows of other sizes, and the handle between the settings and the work area."""
    await full(p, width=1280, height=800)
    side = "Math.round(document.getElementById('ecSide').getBoundingClientRect().width)"
    middle = "(() => { const r = document.getElementById('ecResize').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 300]; })()"
    x, y = await p.ev(middle)
    was = await p.ev(side)
    await p.drag(x, y, x + 80, y)
    c.check('the settings are wider by the handle', [await p.ev(side) - was, await p.ev("document.getElementById('ecResize').getAttribute('aria-valuenow')")], [80, str(was + 80)])
    await p.key('ArrowLeft')
    c.check('narrower by the keys', await p.ev(side), was + 64)
    await p.settle("JSON.parse(localStorage.getItem('%s')).sideWidth" % STORE, was + 64)
    await p.goto()
    c.check('kept with the page', await p.ev(side), was + 64)
    x, y = await p.ev(middle)
    look = "getComputedStyle(document.getElementById('ecResize'), '::after').backgroundColor"
    await p.mouse('mouseMoved', x + 200, y)
    plain = await p.settle(look, 'rgba(0, 0, 0, 0)')
    await p.mouse('mouseMoved', x, y)
    await p.mouse('mousePressed', x, y, button='left', buttons=1, clickCount=1)
    await p.mouse('mouseMoved', 5, y, button='left', buttons=1)
    c.check('never narrower than what is in them needs', await p.settle(side, 260), 260)
    c.check('the handle shows that it is held, also when the mouse is not on it', await p.until(look, lambda v: v != plain) != plain)
    await p.mouse('mouseReleased', 5, y, button='left', clickCount=1)
    await p.mouse('mouseMoved', x + 200, y)
    c.check('until it is let go', await p.settle(look, plain), plain)
    x, y = await p.ev(middle)
    await p.double(x, y)
    c.check('a double-click gives the usual width', await p.settle(side, was), was)
    if not p.browser.webkit:
        async def finger(kind, *at):
            await p.call('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y} for x, y in at]})
        await p.call('Emulation.setTouchEmulationEnabled', {'enabled': True})
        x, y = await p.ev(middle)
        await finger('touchStart', (x, y))
        for far in (20, 40):
            await finger('touchMove', (x + far, y))
        c.check('a finger draws it as well, and the handle shows that it is held', [await p.settle(side, was + 40), await p.until(look, lambda v: v != plain) != plain], [was + 40, True])
        await finger('touchEnd')
        c.check('until the finger is lifted', await p.settle(look, plain), plain)
        await p.call('Emulation.setTouchEmulationEnabled', {'enabled': False})
    await p.size(2300, 900)
    await p.key('End')
    seen = []
    for w in (2300, 900, 2300):
        await p.size(w, 900)
        seen.append(await p.settle(side, 540 if w == 900 else 680))
    c.check('the End key draws it as far as it goes; a smaller window shows less of it, and one as wide as before as much as before', seen, [680, 540, 680])
    await p.key('Home')
    c.check('the Home key gives the least', await p.ev(side), 260)
    await p.key('Enter')
    c.check('and Enter the usual width again', await p.ev(side), was)
    c.check('a finger on it does not scroll the page', await p.ev("getComputedStyle(document.getElementById('ecResize')).touchAction"), 'none')
    await p.ev('ECPage.loadExample()')
    await p.need(DONE)
    await p.show('vary')
    await study(p)
    wide = {}
    for w, h in ((761, 900), (900, 700), (1024, 768), (1500, 950), (2300, 1200)):
        await p.size(w, h)
        for tab in ALL_TABS[1:]:
            await p.show(tab)
            for as_ in ('table', 'map', 'one') if tab == 'holes' else (None,):
                if as_:
                    await p.press(f'#ecHolesAs [data-value="{as_}"]')
                got = await p.settle(TOO_WIDE, '', 3)      # the charts follow the window after a moment
                if got:
                    wide[f'{w}: {tab} {as_ or ""}'] = got
    c.check('in no window is anything wider than its place', wide, {})
    await p.show('time')
    c.check('a chart is as wide as its place', await p.settle(f"Math.abs({chart('Time')}._fullLayout.width - {chart('Time')}.clientWidth) < 3"))


@part
async def phone(p, c):
    """On a phone: nothing wider than the screen, fields large enough not to be enlarged, a finger instead of a mouse."""
    await full(p, width=390, height=844)
    c.check('the settings are a tab, and the Summary is what is seen first', [await p.shown('#ecTabs [data-tab="settings"]'), await p.shown('#ecSide'), await p.ev(TAB)], [True, False, 'summary'])
    wide, small = {}, {}
    for w, h in ((390, 844), (320, 640), (844, 390)):
        await p.size(w, h)
        for tab in ALL_TABS if w < 700 else ALL_TABS[1:]:
            await p.show(tab)
            for as_ in {'holes': ('table', 'map', 'one'), 'vary': ('range', 'each', 'usual'), 'compare': ('numbers', 'time')}.get(tab, (None,)):
                if as_:
                    await p.press(f"#{ {'holes': 'ecHolesAs', 'vary': 'ecVarKind', 'compare': 'ecCmpAs'}[tab] } [data-value=\"{as_}\"]")
                got = await p.settle(TOO_WIDE, '', 3)
                if got:
                    wide[f'{w}: {tab} {as_ or ""}'] = got
                if w == 390:
                    got = await p.ev("[...document.querySelectorAll('.ec :is(input[type=text], input[type=search], select, textarea)')].filter((e) => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id || e.outerHTML.slice(0, 60))")
                    if got:
                        small[f'{tab} {as_ or ""}'] = got
    c.check('no tab is wider than the screen, upright, narrow or on its side', wide, {})
    c.check('no field has letters so small that the phone enlarges the page', small, {})
    c.check('its keyboard has the digits for a number of things, and letters where a unit can be written', await p.ev("['nCanisters', 'efpcNumber', 'mBuffAdv', 'dCan'].map((k) => document.getElementById(`ecp-${k}`).inputMode)"), ['numeric', 'numeric', 'text', 'text'])
    await p.size(390, 844)
    await p.show('summary')
    c.check('what is not the tab takes no more than a third of the screen', await p.ev("(() => { const e = document.querySelector('.ec-pane:not([hidden])').getBoundingClientRect(); return e.height / innerHeight > 0.64; })()"))
    await p.tap('#ecTabs [data-tab="settings"]')
    await p.need(TAB, 'settings')
    c.check('Run stands at the foot of the settings', await p.ev("(() => { const r = document.getElementById('ecRun').getBoundingClientRect(), f = document.querySelector('footer').getBoundingClientRect(); return [r.height > 0, r.bottom <= f.top + 1, r.top > 300]; })()"), [True, True, True])
    await p.tap('#ecp-dCan')
    await p.ev('document.activeElement.select()')
    await p.type('0,025')
    await p.tap('#ecRun')
    c.check('a number typed as it is in Swedish, and Run touched', [await p.done(), await p.state('run.kase.params.dCan'), await p.ev(RIGHT)], [True, 0.025, True])
    await p.tap('#ecTab-histogram')
    await p.need(TAB, 'histogram')
    if not p.browser.webkit:   # to which there is no finger
        c.check('a finger on a chart moves the page, not the zoom', await p.settle(f"({chart('Hist')}.layout || {{}}).dragmode", False), False)
    await p.tap('[data-menu="histogram"] .ec-menu-btn')
    c.check('a menu lies within the screen', await p.settle("(() => { const m = document.querySelector('.ec-menu:popover-open'); if (!m || m.style.visibility) return false; const r = m.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })()"))
    await p.key('Escape')
    await p.tap('#ecTab-holes')
    await p.need(TAB, 'holes')
    await p.press('#ecHolesAs [data-value="table"]')
    await p.tap('#ecHoleTable tbody tr:nth-child(2) .ec-link')
    c.check('a hole touched in the table is looked at', await p.settle('ECPage.getState().view.holesAs', 'one'), 'one')
    await p.tap('#ecTab-help')
    await p.need(TAB, 'help')
    c.check('the Help\'s sections are listed when asked for', [await p.shown('#ecHelpToc a'), await p.shown('#ecHelpList')], [False, True])
    await p.tap('#ecHelpList')
    c.check('here', await p.settle("document.querySelector('#ecHelpToc a').getClientRects().length > 0"))
    await p.tap('#ecHelpToc a:nth-child(4)')
    c.check('and put away when one is chosen', await p.settle("document.querySelector('#ecHelpToc a').getClientRects().length", 0), 0)
    small = await p.ev("[...document.querySelectorAll('.ec-tabbar button, .ec-side button, .ec-toolbar button')].filter((e) => e.getClientRects().length && !e.closest('.kvot-info-slot') && e.getBoundingClientRect().height < 28).map((e) => e.id || e.textContent)")
    c.check('what is touched is high enough for a finger', small, [])


@part
async def paper(p, c):
    """Every tab on paper, from the dark theme too: light colours, nothing that is only to be pressed, and the page as it was
    afterwards."""
    if p.browser.webkit:
        await p.open()
        c.note('no paper is looked at: this engine prints none')
        return
    # where the charts have their titles: as the page has drawn them for paper, and as the paper leaves them, seen before the page draws them for the screen again
    await full(p, theme='dark', before="""{ window.__titles = () => [...document.querySelectorAll('.js-plotly-plot')].filter((b) => b.getClientRects().length).map((b) => [b.id, b.querySelector('.main-svg').getAttribute('height'),
      ...[...b.querySelectorAll('.infolayer [class$="title"]')].map((e) => ['class', 'x', 'y'].map((a) => e.getAttribute(a)).join(' '))].join(', '));
      window.__drawn = []; window.__left = []; window.addEventListener('afterprint', () => { window.__left.push(...window.__titles()); }); }""")
    await p.ev("window.addEventListener('beforeprint', () => { window.__drawn.push(...window.__titles()); }); window.__paper = []; window.addEventListener('beforeprint', () => { const ink = getComputedStyle(document.body).getPropertyValue('--text-primary').trim(), seen = [...document.querySelectorAll('.js-plotly-plot')].filter((b) => b.getClientRects().length);"
               " window.__paper.push([document.documentElement.getAttribute('data-theme'), seen.length, seen.filter((b) => b.layout.font.color !== ink).map((b) => b.id).join(), Math.max(0, ...seen.map((b) => b._fullLayout.width)), document.getElementById('ecPaperHead').textContent]); }); 0")
    before = await p.ev(f"[{INK}, document.documentElement.className, document.documentElement.getAttribute('data-theme')]")
    pages, seen = {}, {}
    for tab in ALL_TABS[1:]:
        await p.show(tab)
        for as_ in ('table', 'map', 'one') if tab == 'holes' else (None,):
            if as_:
                await p.press(f'#ecHolesAs [data-value="{as_}"]')
            await p.ev('window.__paper.length = 0')
            data, n = await p.printed(os.path.join(os.environ['EC_KEEP'], f'{tab}-{as_ or ""}.pdf') if os.environ.get('EC_KEEP') else None)
            pages[f'{tab} {as_ or ""}'.strip()] = n if len(data) > 5000 else 0
            seen[f'{tab} {as_ or ""}'.strip()] = (await p.ev('window.__paper') or [None])[0]
    c.check('each tab has its pages, and none of them many', [k for k, n in pages.items() if not n or n > (20 if k == 'help' else 12)], [])
    c.note('pages: ' + ', '.join(f'{k} {n}' for k, n in pages.items()))
    c.check('in the light theme\'s colours, the charts too', [{s[0] for s in seen.values()}, {s[2] for s in seen.values()}, sum(s[1] for s in seen.values())], [{'light'}, {''}, 7])
    c.check('no chart wider than the paper', max(s[3] for s in seen.values()) <= 680, True)
    drawn, left = await p.ev('window.__drawn'), await p.ev('window.__left')
    c.check('and laying out the paper leaves them as they were drawn for it', [len(drawn), all('xtitle' in d and 'ytitle' in d for d in drawn), left == drawn], [7, True, True])
    await p.call('Emulation.setEmulatedMedia', {'media': 'print'})
    c.check('no chart is broken over two pages, nor is its heading left behind', await p.ev("[[...document.querySelectorAll('.ec-chart')].map((e) => getComputedStyle(e).breakInside), [...document.querySelectorAll('.ec-one h3, .ec-said > h3')].map((e) => getComputedStyle(e).breakAfter)].map((x) => [...new Set(x)].join())"), ['avoid', 'avoid'])
    await p.call('Emulation.setEmulatedMedia', {'media': '', 'features': [{'name': 'prefers-color-scheme', 'value': 'dark'}]})
    label = await p.state('run.label')
    c.check('over each what it is of', {k: s[4].startswith('Compare' if k == 'compare' else f'{label}: ') for k, s in seen.items() if k not in ('summary', 'help')}, {k: True for k in seen if k not in ('summary', 'help')})
    words = {'histogram': 'Count failed canisters, corrected; Colour by [HS⁻] decade; Realisation all, the mean over them; log time; bins 1/10 decade.', 'time': 'Log time; each realisation.',
             'distributions': 'Show Time to advective conditions; Realisation all, pooled.', 'holes map': 'Realisation r1: Made-up layout r1; colour by What becomes of it; seen from above.', 'compare': 'Failed canisters, corrected mean.'}
    c.check('and what its toolbars are set to, of a box only that it is ticked', {k: s[4][-len(words[k]):] for k, s in seen.items() if k in words}, words)
    head = "(() => { for (const e of ['beforeprint', 'afterprint']) window.dispatchEvent(new Event(e)); return document.getElementById('ecPaperHead').children[1].textContent; })()"
    await p.show('failures')
    of = await p.ev(head)
    await p.press('#ecAutoRun')
    await put(p, 'mBuffAdv', '900')
    c.check('that the settings are other ones since the run, when they are', [of[:12], await p.ev(head)], ['Hydro data: ', f'{of} The settings have been changed since this run.'])
    c.check('and the page as it was afterwards', await p.settle(f"JSON.stringify([{INK}, document.documentElement.className, document.documentElement.getAttribute('data-theme')])", json.dumps(before, separators=(',', ':'))), json.dumps(before, separators=(',', ':')))
    await p.ev("for (const e of ['beforeprint', 'beforeprint', 'afterprint']) window.dispatchEvent(new Event(e)); 0")
    c.check('also where the browser says twice that it is about to print', await p.settle(f"JSON.stringify([{INK}, document.documentElement.className, document.documentElement.getAttribute('data-theme')])", json.dumps(before, separators=(',', ':'))), json.dumps(before, separators=(',', ':')))
    await p.show('time')
    c.check('the charts in the dark theme\'s ink again', await p.settle(f"{chart('Time')}.layout.font.color === {INK}"))
    c.check('as wide as their place', await p.settle(f"Math.abs({chart('Time')}._fullLayout.width - {chart('Time')}.clientWidth) < 3"))


# --- the menus --------------------------------------------------------------------------------------------------------

MENU = "document.querySelector('.ec-menu:popover-open')"
ENTRIES = "[...document.querySelectorAll('.ec-menu:popover-open .ec-menu-item:not(:disabled)')]"
ON = f'{ENTRIES}.indexOf(document.activeElement)'
# A menu against its button: how far under it, how far its right edge is from the button's, whether it is within the window,
# and how far it is over the button.
PLACE = "(() => { const m = %s, b = m.previousElementSibling.getBoundingClientRect(), r = m.getBoundingClientRect(); return [Math.round(r.top - b.bottom), Math.round(r.right - b.right), r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, Math.round(b.top - r.bottom)]; })()" % MENU


@part
async def menus(p, c):
    """The menus: by the keys and the mouse, in small windows, and how they go."""
    await p.open()

    async def pull(which, tab=None):
        if tab:
            await p.show(tab)
        await p.press(f'[data-menu="{which}"] .ec-menu-btn, #{which} .ec-menu-btn')
        await p.need(f'!!{MENU} && !{MENU}.style.visibility')

    async def shut():
        return await p.settle(f'!{MENU}')
    await pull('distributions', 'distributions')
    c.check('without a run there is nothing to save', await p.items(), ['(These curves, CSV)', '(All results, Excel)', '(Picture (PNG))', '(Drawing (SVG))', 'Print…'])
    c.check('and the keyboard is on what there is', await p.ev(ON), 0)
    await p.key('Escape')
    await shut()
    await p.ev('ECPage.loadExample()')
    await p.need(DONE)
    await pull('distributions')
    c.check('a menu lies under its button, to its right edge', (await p.ev(PLACE))[:3], [4, 0, True])
    for key, want in (('ArrowDown', 1), ('End', 4), ('ArrowDown', 0), ('ArrowUp', 4), ('Home', 0)):
        await p.key(key)
        c.check(f'{key}', await p.ev(ON), want)
    await p.key('Escape')
    c.check('Escape shuts it, and the keyboard is back on its button', [await shut(), await p.ev("document.activeElement.closest('[data-menu]').dataset.menu")], [True, 'distributions'])
    await p.saved(p.menu('distributions', 'These curves'))
    c.check('an entry that does something shuts it', await shut())
    await pull('distributions')
    await p.press('[data-menu="distributions"] .ec-menu-btn')
    c.check('its own button shuts it', await shut())
    await pull('distributions')
    x, y = await p.ev(f"(() => {{ const r = {chart('Dist')}.querySelector('.nsewdrag').getBoundingClientRect(); return [r.left + 0.2 * r.width, r.top + 0.7 * r.height]; }})()")
    await p.press_at(x, y)
    c.check('and so does a press on the chart', await shut())
    await p.size(1200, 420)
    await p.ev("document.getElementById('ecSideScroll').scrollTop = 0")
    for which in ('ecCaseMenu', 'ecHydroMenu'):
        await pull(which)
        got = await p.ev(PLACE)
        c.check(f'in a low window {which} is within it', got[2], True)
        await p.ev("document.getElementById('ecSideScroll').scrollTop += 60")
        moved = await p.ev(f"!document.getElementById('ecSideScroll').contains(document.getElementById('{which}'))")
        c.check('and is shut when its button is scrolled away', moved or await shut())
        await p.key('Escape')
        await shut()
        await p.ev("document.getElementById('ecSideScroll').scrollTop = 0")
    await p.show('summary')
    await p.ev("document.getElementById('ecResize').focus()")
    await p.key('Home')
    await pull('ecCaseMenu')
    c.check('one wider than there is room for beside its button, the settings at their narrowest, is whole', (await p.ev(PLACE))[1:3] if (await p.ev(PLACE))[1] > 0 else 'there is room enough: this checks nothing', [await p.ev(f"(() => {{ const m = {MENU}; return Math.round(4 + m.offsetWidth - m.previousElementSibling.getBoundingClientRect().right); }})()"), True])
    moved = await p.ev("new Promise((done) => { const e = document.getElementById('ecPane-summary'); e.addEventListener('scroll', () => setTimeout(() => done(e.scrollTop), 50), { once: true }); e.scrollTop += 40; })")
    c.check('and stays when something else is scrolled', [moved, await p.ev(f'!!{MENU}')], [40, True])
    await p.key('Escape')
    await shut()
    await p.size(320, 640)
    await pull('histogram', 'histogram')
    c.check('on a narrow phone it is within the screen', (await p.ev(PLACE))[2], True)
    await p.key('Escape')
    await shut()


# --- SKB's own test case ----------------------------------------------------------------------------------------------

@part
async def skb(p, c):
    """SKB's test case, where it is at hand (local/): what is published of it, on every tab."""
    if not os.path.exists(SKB):
        c.note('no SKB test case in local/: skipped')
        await p.open()
        return
    await p.open()
    await drop(p, SKB)
    await p.need('ECPage.getState().hydro.length', 1)
    await p.menu('ecCaseMenu', 'SR-Site settings')
    await p.choose('#ecHsTable', 'HSTest')
    await p.need(DONE)
    key = await p.ev(KEY)
    c.check('holes, failure times, rejected, corrected mean, advective', [key[k] for k in ('nTot', 'nFailRows', 'nReject', 'meanFailedCorrected', 'nAdvAtLim')], [6017, 35, 17, 3.5, 4])
    cards = {e[0]: e[1] for e in await p.ev("[...document.querySelectorAll('#ecCards .ec-card')].map((e) => [...e.children].map((x) => x.textContent))")}
    c.check('on the Summary', [cards['Failed canisters, corrected mean'], cards['Rejected positions'], cards['Advective positions at 1,000,000 years']], ['3.5', '17', '4'])
    await p.show('failures')
    rows = await p.table('#ecFailTable table')
    head = await p.ev("[...document.querySelectorAll('#ecFailTable thead button')].map((b) => b.dataset.key)")
    c.check('the table has the 35, hole 1 at 850,000 years first', [len(rows) - 1, rows[1][head.index('id')], rows[1][head.index('tFail')]], [35, '1', '850,000'])
    await p.press('#ecFailTable thead button[data-key="tFail"]')
    c.check('and by time 85,000 years first', await p.settle(f"document.querySelector('#ecFailTable tbody tr').cells[{head.index('tFail')}].textContent", '85,000'), '85,000')
    await p.show('time')
    c.check('the curve ends at 3.5', await p.settle(f"(() => {{ const t = {chart('Time')}.data; return t && t[0].y[t[0].y.length - 1]; }})()", 3.5), 3.5)
    await p.show('histogram')
    c.check('the bars add up to 3.5', round(await p.until(BARS_SUM, bool), 9), 3.5)
    can = await p.table('#ecCanisterTable table')
    c.check('canisters 1 to 3 fail for every value, 4 for half of them', [next((x for x in r if x.endswith('%')), None) for r in can[1:5]], ['100 %', '100 %', '100 %', '50 %'])
    await put(p, 'tFailFilteringLim', '100,000')
    await p.need(DONE)
    c.check('for 100,000 years ten failure times', await p.ev(f'{KEY}.nFailRows'), 10)
    await p.menu('ecCaseMenu', 'PSAR settings')
    await p.need(DONE)
    c.check('with the PSAR settings 38', await p.ev(f'{KEY}.nFailRows'), 38)


# --- running them -----------------------------------------------------------------------------------------------------

async def one(browser, name, gate):
    async with gate:
        p, c, began = Tab(browser), Checks(name), time.monotonic()
        try:
            await PARTS[name](p, c)
            await p.settle('window.__saving || 0', 0, 5)
        except Exception as e:                                       # noqa: BLE001 - what stopped a part is said, and the others go on
            c.check(f'the part went to its end: {type(e).__name__} {str(e)[:400]}', False)
        finally:
            if p.sid:
                c.check('no script error', p.errors, [])
                c.check('nothing of the page\'s in the console', p.console, [])
                c.check('no box of the browser\'s own', p.boxes, 0)
                c.check('nothing was waited for in vain', p.vain, [])
                try:
                    await p.close()
                except Exception:                                    # noqa: BLE001
                    pass
        c.seconds = time.monotonic() - began
        return c


async def main(names):
    unknown = [n for n in names if n not in PARTS]
    if unknown:
        print(f'No part called {", ".join(unknown)}. There are: {", ".join(PARTS)}')
        return 2
    version = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version'))
    began = time.monotonic()
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024, ping_interval=None) as ws:
        browser = Browser(ws, version.get('Browser') == 'WebKit')
        pump = asyncio.create_task(browser.pump())
        gate = asyncio.Semaphore(1 if browser.webkit else int(os.environ.get('EC_TABS', '4')))
        got = []
        for job in asyncio.as_completed([one(browser, n, gate) for n in (names or PARTS)]):
            c = await job
            got.append(c)
            quiet = os.environ.get('EC_QUIET') and not c.failed
            print(f'--- {c.part}: {c.n - len(c.failed)} of {c.n}, {c.seconds:.0f} s' + ('' if quiet else '\n' + '\n'.join(c.lines)), flush=True)
        pump.cancel()
    n, failed = sum(c.n for c in got), [f for c in got for f in c.failed]
    print(f'\n{n - len(failed)} of {n} checks passed in {time.monotonic() - began:.0f} s' + (':\n  FAILED: ' + '\n  FAILED: '.join(failed) if failed else '.'))
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main(sys.argv[1:])))

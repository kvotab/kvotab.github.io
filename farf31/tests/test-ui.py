#!/usr/bin/env python3
"""FARF31.html in a real browser: that what is typed, pressed, dropped and chosen reaches the calculation, and that what
the calculation gives is what the page shows and hands out.

test-model.js proves the numbers and test-rules.js the rules, which have no page in them. This proves the wiring, with
real keys, a real mouse, a finger and files let go over the page (Input.dispatchDragEvent). README.md in this folder says
what each part checks.

The parts are independent, each in a tab and a store of its own, and several run at the same time:

    python3 farf31/tests/test-ui.py                 # all of them
    python3 farf31/tests/test-ui.py typing files    # these

Start the server and the browser first (README.md), on ports 8794 and 9294 or on others named by F31_HTTP_PORT and
F31_CDP_PORT. F31_TABS says how many parts run at once (4). Exit status is 0 when every check passes.
"""
import asyncio
import csv
import io
import json
import math
import os
import re
import sys
import tempfile
import time
import urllib.request
import zipfile

import websockets

from browser import CDP, CTRL, DONE, META, QUIET, SHIFT, Browser, Checks, Tab

HERE = os.path.dirname(os.path.abspath(__file__))
FIXTURE = os.path.join(HERE, 'fixture')
REF = os.environ.get('FARF31_REF', os.path.expanduser('~/Downloads/Farf31-SKB-new/reference-cases'))
STORE = 'kvot-farf31-v1'
YEAR = 365.2422 * 86400            # s, FARF31's year
BQ = 6.022045e23 * math.log(2) / YEAR      # Bq in a mole with a half-life of a year

PARTS = {}


def part(f):
    PARTS[f.__name__.rstrip('_')] = f
    return f


def temp(name, content):
    """A file with this name, in a folder of its own."""
    path = os.path.join(tempfile.mkdtemp(prefix='farf31-'), name)
    with open(path, 'wb') as f:
        f.write(content if isinstance(content, bytes) else content.encode())
    return path


def num(text):
    return float(str(text).replace('−', '-').replace('×', '').replace(' ', '').strip())


STATUS = "document.getElementById('f31Status').textContent"
MESSAGE = "document.getElementById('f31Message').textContent"
FOCUS = "(() => { const e = document.activeElement; return e.id || (e.dataset.field ? e.closest('tr').sectionRowIndex + ' ' + e.dataset.field : e.dataset.act ? e.closest('tr').sectionRowIndex + ' ' + e.dataset.act : e.dataset.tab || e.tagName); })()"
KASE = 'JSON.stringify(F31.C.forJson(F31Page.getState().kase))'
NAMES = "F31Page.getState().kase.nuclides.map((n) => n.name).join()"
CHAINS = "F31.C.chains(F31Page.getState().kase).map((c) => c.map((i) => F31Page.getState().kase.nuclides[i].name).join('>')).join(' ')"


def cell(row, field):
    return f'#f31NucBody tr:nth-child({row}) [data-field="{field}"]'


# --- a first visit ----------------------------------------------------------------------------------------------------

# Chrome's rule for a control inside a <summary> ("An interactive element was found within a <summary> element"): the
# summaries that break it, or ''.
NO_CONTROL_IN_SUMMARY = (
    "[...document.querySelectorAll('summary')].filter((s) => s.querySelector('a[href], audio[controls], button,"
    " details, embed, iframe, img[usemap], input:not([type=hidden]), label, object[usemap], select, textarea,"
    " video[controls], [tabindex], [contenteditable]')).map((s) => s.textContent.trim()).join(' | ')")
# The headings whose (i), in the slot before their <details>, is not centred on the summary's line and at its end, or ''.
HEADING_I_OFF = (
    "[...document.querySelectorAll('.f31-info-sec > details')].filter((d) => {"
    " const s = d.querySelector(':scope > summary'), b = d.previousElementSibling && d.previousElementSibling.querySelector('.info-btn');"
    " if (!s || !b) return true;"
    " const cs = getComputedStyle(s), r = s.getBoundingClientRect(), q = b.getBoundingClientRect(), px = (v) => parseFloat(v) || 0;"
    " const top = r.top + px(cs.borderTopWidth) + px(cs.paddingTop), bottom = r.bottom - px(cs.borderBottomWidth) - px(cs.paddingBottom), right = r.right - px(cs.borderRightWidth) - px(cs.paddingRight);"
    " return Math.abs((q.top + q.bottom) / 2 - (top + bottom) / 2) > 0.5 || Math.abs(q.right - right) > 0.5;"
    "}).map((d) => d.querySelector('summary').textContent.trim()).join(' | ')")
TABS = ['Input', 'Release', 'Unit responses', 'Table', 'Compare', 'Variations', 'Summary', 'Help']


@part
async def visit(p, c):
    """A first visit: the example runs, every tab is there and draws, and the texts hang together."""
    await p.open()
    c.check('the built-in example is the case, and has been run', [await p.state('kase.casename'), await p.state('result.names.join()')], ['example4', 'Am241,Np237,U233,Th229'])
    c.check('in a worker', await p.ev('window.__workers'), 1)
    c.check('and the line under Run says so', (await p.text('#f31Status')).startswith('Done in '))
    c.check('the tabs, the one open marked', await p.ev("[...document.querySelectorAll('#f31Tabs [role=tab]')].filter((b) => b.offsetParent).map((b) => b.textContent.trim() + (b.getAttribute('aria-selected') === 'true' ? '*' : ''))"),
            [t + ('*' if t == 'Release' else '') for t in TABS])
    c.check('only the open one is reached by the Tab key', await p.ev("[...document.querySelectorAll('#f31Tabs [role=tab]')].filter((b) => b.tabIndex === 0).length"), 1)
    for name, sees in (('input', "document.querySelectorAll('#f31NucBody tr').length === 4 && !!document.getElementById('f31ChartInput').data"), ('release', "document.getElementById('f31ChartRelease').data.length === 4"),
                       ('responses', "document.getElementById('f31ChartResp').data.length === 10"), ('table', "document.querySelectorAll('#f31Table tbody tr').length === 400"),
                       ('compare', "document.getElementById('f31CmpNone').getClientRects().length > 0"), ('vary', "document.getElementById('f31VarRun').textContent === 'Run these 9'"),
                       ('summary', "document.querySelectorAll('#f31Summary table').length === 3"), ('help', "document.querySelectorAll('#f31HelpToc a').length > 12")):
        await p.show(name)
        c.check(f'{name} is drawn', await p.settle(sees), True)
        c.check(f'{name}: its area alone is seen, named by its tab, in the colour of the tab', await p.ev(
            "(() => { const open = [...document.querySelectorAll('.f31-pane')].filter((x) => x.getClientRects().length), b = document.querySelector('#f31Tabs [aria-selected=true]');"
            " return [open.length, open[0].getAttribute('role'), open[0].getAttribute('aria-labelledby') === b.id, getComputedStyle(open[0]).backgroundColor === getComputedStyle(b).backgroundColor]; })()"), [1, 'tabpanel', True, True])
    await p.press('#f31Tab-help')
    for key, want in (('ArrowRight', 'input'), ('ArrowRight', 'release'), ('ArrowLeft', 'input'), ('End', 'help'), ('Home', 'input')):
        await p.key(key)
        c.check(f'{key} on the tabs', [await p.ev("document.querySelector('.f31').dataset.tab"), await p.ev(FOCUS)], [want, f'f31Tab-{want}'])
    c.check('the build stamp is at the foot of Help', await p.ev("document.getElementById('f31Build').textContent === 'Build ' + F31Page.build + '.'"))
    # the (i) panels and the Help
    audit = await p.ev('KvotInfo.audit()')
    c.check('every (i) has a text, every "Read more" a place in the Help, none is inside a summary', [audit['noTopic'], audit['brokenMore'], audit['inSummary']], [[], [], []])
    c.check('no control is inside a <summary>', await p.ev(NO_CONTROL_IN_SUMMARY), '')
    c.check('each heading\'s (i) is centred on its line, at its end', await p.ev(HEADING_I_OFF), '')
    seen = {}
    for name in ('input', 'release', 'responses', 'table', 'compare', 'vary', 'summary', 'help'):
        await p.ev(f"F31Page.showTab('{name}')")
        seen.update(await p.ev(
            "Object.fromEntries([...document.querySelectorAll('[data-info-key] .info-btn')].filter((b) => b.getClientRects().length).map((b) => { b.click(); const e = document.querySelector('.info-panel-body');"
            " const got = !e ? 'does not open' : e.scrollWidth > e.clientWidth ? 'wider than the panel' : ''; b.click(); return [b.closest('[data-info-key]').dataset.infoKey, got]; }))"))
    c.check('each (i) opens, with its text no wider than its panel', {k: v for k, v in seen.items() if v}, {})
    left = await p.ev("Object.keys(F31.TOPICS)")
    c.check('and every text has its (i): two are seen later, with the dialog and the results of a study', sorted(set(left) - set(seen)), ['dlg:chain', 'vary:figure'])
    links = await p.ev("[...document.querySelectorAll('#f31HelpText a[href^=\"#\"]')].filter((a) => !document.getElementById(a.getAttribute('href').slice(1))).map((a) => a.getAttribute('href'))")
    c.check('every link inside the Help leads somewhere', links, [])
    c.check('every table says what it is, also to who does not see it', await p.ev("[...document.querySelectorAll('.f31 table')].filter((t) => !t.caption || !t.caption.textContent.trim()).map((t) => t.closest('[id]').id)"), [])
    c.check('nothing in the page has the same id twice', await p.ev("(() => { const n = {}; for (const e of document.querySelectorAll('[id]')) n[e.id] = (n[e.id] || 0) + 1; return Object.keys(n).filter((k) => n[k] > 1); })()"), [])
    c.check('every field and button has a name', await p.ev(
        "[...document.querySelectorAll('.f31 :is(input:not([type=hidden]):not([type=file]), select, textarea, button)')].filter((e) => !(e.getAttribute('aria-label') || e.textContent.trim() || (e.labels && [...e.labels].some((l) => l.textContent.trim())) || e.title)).map((e) => e.id || e.outerHTML.slice(0, 80))"), [])


@part
async def theme(p, c):
    """The dark theme from the start, and the themes changed under the page."""
    await p.open(theme='dark')
    colours = "(() => { const b = document.getElementById('f31ChartRelease'); return [getComputedStyle(document.documentElement).colorScheme, b.data[1].line.color, b.layout.font.color]; })()"
    dark = await p.ev(colours)
    c.check('the dark theme declares its colour scheme, and the chart has its colours', dark, ['dark', '#0e8fab', await p.ev("getComputedStyle(document.documentElement).getPropertyValue('--text-primary').trim()")])
    await p.press('footer .theme-toggle')
    light = await p.settle(colours, ['light', '#0292b0', '#161b22'])
    c.check('the light one the others, at once', light, ['light', '#0292b0', '#161b22'])
    c.check('eight nuclides have eight colours, in the one theme and the other', await p.ev("[F31, F31.onPaper(() => [0, 1, 2, 3, 4, 5, 6, 7].map(F31.color))].map((f) => new Set(Array.isArray(f) ? f : [0, 1, 2, 3, 4, 5, 6, 7].map(f.color)).size)"), [8, 8])
    c.check('runs in an order go from light to dark, one alone is in the middle', await p.ev("[F31.ramp(0, 1), F31.ramp(0, 3), F31.ramp(1, 3), F31.ramp(2, 3)]"), ['#b14d39', '#dd9482', '#b14d39', '#5a1c10'])
    c.check('the swatches of the table too', await p.ev("document.querySelector('#f31Figures tbody tr:nth-child(2) .f31-key-line line').getAttribute('stroke')"), '#0292b0')
    low = await p.ev("""(() => {
      const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const rgb = (s) => s.match(/[\\d.]+/g).map(Number), under = (e) => { for (let q = e; q; q = q.parentElement) { const c = rgb(getComputedStyle(q).backgroundColor); if (c.length < 4 || c[3] > 0.99) return c.slice(0, 3); } return [255, 255, 255]; };
      const bad = [];
      for (const e of document.querySelectorAll('.f31 *')) {
        if (!e.getClientRects().length || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || e.closest('svg, :disabled, [disabled]')) continue;
        const a = lum(rgb(getComputedStyle(e).color).slice(0, 3)), b = lum(under(e)), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (r < 4.5) bad.push(e.textContent.trim().slice(0, 30) + ' ' + r.toFixed(2));
      }
      return bad; })()""")
    c.check('every text on the page has a contrast of 4.5 or more', low, [])


# --- files in and out --------------------------------------------------------------------------------------------------

async def drop_fixture(p):
    await p.drop([os.path.join(FIXTURE, f) for f in ('in.ts', 'uchain31.prm', 'in.par', 'in.dat')])
    await p.need("F31Page.getState().kase.casename", 'uchain')
    return await p.done()


@part
async def files(p, c):
    """FARF31's files dropped together become the case; its files, tables and pictures come out, and go in again."""
    await p.open()
    c.check('four files dropped together become the case, and run', await drop_fixture(p), True)
    c.check('nuclides, chain and sources from in.dat', await p.ev("F31Page.getState().kase.nuclides.map((n) => [n.name, n.daughter, n.source])"), [['U238', True, True], ['U234', True, True], ['Th230', False, False]])
    c.check('Kd from KDR_U2 on both uranium isotopes', await p.ev("F31Page.getState().kase.nuclides.map((n) => n.kd)"), [0.03, 0.03, 0.3])
    c.check('the parameters from in.par', await p.ev("(() => { const q = F31Page.getState().kase.params; return [q.tw, q.Pe, q.aw, q.eps, q.de, q.x0]; })()"), [60, 12, 1500, 0.004, 3e-6, 2])
    c.check('the method from the .prm', await p.state('kase.settings.method'), 'talbot')
    c.check('the series from in.ts, with its step', await p.ev("F31Page.getState().kase.series.U238.length"), 3)
    c.check('the files are named in the settings, with what each was', await p.ev("[...document.querySelectorAll('#f31FileList li')].map((l) => l.querySelector('.f31-file-name').textContent)"), ['in.dat', 'in.par', 'in.ts', 'uchain31.prm'])
    c.check('the worker gives what the page gives', await p.ev("""(() => { const R = F31Page.getState().result, r = Farf31Model.run(R.input);
      return r.times.length === R.times.length && r.out.every((o, i) => o.every((v, k) => v === R.out[i][k])); })()"""), True)
    c.check('a file dropped is one step to undo', [await p.ev("document.getElementById('f31Undo').title"), await p.ev("document.getElementById('f31Redo').disabled")], ['Undo: in.dat, in.par, in.ts, uchain31.prm read', True])

    # what goes out, and in again
    kase = json.loads(await p.ev(KASE))
    out = await p.saved(p.menu('input', 'All four'), 4)
    c.check('FARF31\'s four files are written', [n for n, _, _ in out], ['in.dat', 'in.par', 'in.ts', 'uchain31.prm'])
    c.check('each by itself too', [(await p.saved(p.menu('input', n)))[0] == o for n, o in zip(('in.dat', 'in.par', 'in.ts', 'uchain31.prm'), out)], [True] * 4)
    paths = [temp(n, d) for n, _, d in out]
    link = (await p.copied(p.press('[data-on-click="f31:copyLink"]'))).split('#', 1)
    [(name, _, saved)] = await p.saved(p.press('[data-on-click="f31:saveCase"]'))
    c.check('the case is saved as a file of this page', [name, json.loads(saved)['app'], json.loads(saved)['kase']], ['uchain_case.json', 'kvot-farf31', kase])

    for what, act in (('the four files dropped again', p.drop(paths)), ('the saved case', p.drop([temp('uchain_case.json', saved)]))):
        await p.choose('#f31Example', 'single')
        await p.need("F31Page.getState().kase.casename !== 'uchain'")
        await act
        await p.need("F31Page.getState().kase.casename", 'uchain')
        got = json.loads(await p.ev(KASE))
        differ = sorted(k for k in kase if got[k] != kase[k])
        c.check(f'{what} give the same case', differ, [])
    c.check('the link holds the case, compressed', link[1].startswith('case='))
    fresh = Tab(p.browser)
    await fresh.open('#' + link[1])
    c.check('and opens it in another browser', [json.loads(await fresh.ev(KASE)) == kase, await fresh.ev('location.hash')], [True, ''])
    c.check('without an error there', fresh.errors + fresh.console, [])
    await fresh.close()
    await p.done()

    # the numbers
    await p.show('release')
    R = await p.ev("(() => { const R = F31Page.getState().result; return { n: R.times.length, t: [...R.times], out: R.out.map((o) => [...o]), bq: R.bq.map((o) => [...o]) }; })()")
    [(name, kind, data)] = await p.saved(p.menu('release', 'CSV'))
    rows = list(csv.reader(io.StringIO(data.decode())))
    head = next(k for k, r in enumerate(rows) if r and r[0] == 'time (a)')
    c.check('the CSV is named after the case', [name, kind.split(';')[0]], ['uchain_release.csv', 'text/csv'])
    c.check('its heading', rows[head], ['time (a)', 'U238 (mol/a)', 'U238 (Bq/a)', 'U234 (mol/a)', 'U234 (Bq/a)', 'Th230 (mol/a)', 'Th230 (Bq/a)'])
    c.check('the case over it: a line for each nuclide with its Ka and Rf', [any(r[0] == '# nuclide' and 'Ka (m)' in r and 'Rf' in r for r in rows[:head]), sum(bool(re.match(r'# (U23|Th)', r[0])) for r in rows[:head] if r)], [True, 3])
    c.check('and the numbers of the run, every digit', [[float(x) for x in r] for r in rows[head + 1:]] == [[t, *[v for i in range(3) for v in (R['out'][i][k], R['bq'][i][k])]] for k, t in enumerate(R['t'])])
    copied = await p.copied(p.menu('release', 'Copy the numbers'))
    c.check('copied, they have tabs between them', [copied.split('\n')[0].split('\t')[:2], len(copied.strip().split('\n'))], [['time (a)', 'U238 (mol/a)'], R['n'] + 1])
    [(_, _, outts)] = await p.saved(p.menu('release', 'out.ts'))
    c.check('out.ts has FARF31\'s layout', outts.decode().split('\n')[2:7], ['  Output migration rate from stream tube:', '  ', '      Time (a)                  Rate', '                       (mol/a)         (Bq/a)', '  Nuclide'])
    [(name, _, book)] = await p.saved(p.menu('release', 'Excel workbook'))
    with zipfile.ZipFile(io.BytesIO(book)) as z:
        sheets = re.findall(r'<sheet [^>]*name="([^"]+)"', z.read('xl/workbook.xml').decode())
    c.check('the workbook has the case, the release and the responses', [name, sheets], ['uchain.xlsx', ['Release', 'Peaks', 'Case', 'Nuclides', 'Into the tube', 'Unit responses']])
    for item, end, starts in (('Picture (PNG)', 'png', b'\x89PNG'), ('Drawing (SVG)', 'svg', b'<svg')):
        [(name, _, data)] = await p.saved(p.menu('release', item))
        c.check(f'the chart as a {end}', [name, data[:4] == starts[:4], len(data) > 9000], [f'uchain_release.{end}', True, True])
    c.check('in the light theme\'s colours, with a legend', [b'U238' in data, b'rgb(177, 77, 57)' in data], [True, True])
    await p.show('responses')
    [(name, _, resp)] = await p.saved(p.menu('responses', 'out.response'))
    c.check('out.response has a block for each pair', await p.ev(f"Farf31IO.readOutResponse({json.dumps(resp.decode())}).length"), 6)
    [(name, _, data)] = await p.saved(p.menu('responses', 'CSV'))
    c.check('the responses as CSV', [name, len(list(csv.reader(io.StringIO(data.decode())))) > 500], ['uchain_responses.csv', True])

    # the page's own files read as numbers to compare with
    await p.show('release')
    await p.drop([temp('mine.ts', outts)])
    await p.need("F31Page.getState().refs.length", 1)
    worst = await p.ev("Math.max(...F31Page.getState().refs[0].comparison.map((r) => r.w3))")
    c.note(f'the page against its own out.ts, above 1e-3 of each peak: {worst:.2e}')
    # out.ts rounds the times to 7 digits as well as the rates: 5e-7 of t, times d ln(rate)/d ln t, which is a few on a
    # rising edge even above 1e-3 of the peak
    c.check('its own out.ts agrees with it to its 7 digits', worst < 1e-5)
    c.check('drawn as rings, a set for each nuclide', await p.ev("document.getElementById('f31ChartRelease').data.filter((t) => t.mode === 'markers').map((t) => t.name)"), ['U238, mine.ts', 'U234, mine.ts', 'Th230, mine.ts'])
    c.check('and said of under the chart', (await p.text('#f31RefNote')).startswith('Against mine.ts, the largest relative difference'))
    await p.drop([temp('mine.response', resp)])
    await p.need("F31Page.getState().refs.length", 2)
    await p.show('responses')
    # which has four digits, of the times as well
    c.check('its own out.response as rings among the responses', [await p.ev("document.getElementById('f31ChartResp').data.filter((t) => t.mode === 'markers').length"), await p.ev("Math.max(...F31Page.getState().refs[1].comparison.map((r) => r.w3)) < 5e-3")], [6, True])
    await p.press('#f31FileList li:last-child button')
    c.check('a file compared with is put away again', await p.ev("F31Page.getState().refs.map((r) => r.name)"), ['mine.ts'])
    await p.press('#f31Message .f31-btn')
    c.check('and brought back', await p.ev("F31Page.getState().refs.map((r) => r.name)"), ['mine.ts', 'mine.response'])


@part
async def reading(p, c):
    """Every other kind of file, opened for one thing or another, and files that will not do."""
    await p.open()
    await drop_fixture(p)
    before = await p.ev(KASE)
    csv_text = (await p.saved(p.menu('release', 'CSV')))[0][2]
    await p.menu('release', 'Decimal commas')
    await p.key('Escape')
    comma = (await p.saved(p.menu('release', 'CSV')))[0][2]
    c.check('with decimal commas the CSV has semicolons', [b';' in comma.split(b'\n')[-3], b',' in comma.split(b'\n')[-3], comma != csv_text], [True, True, True])
    book = (await p.saved(p.menu('release', 'Excel workbook')))[0][2]
    await p.show('compare')
    for name, data in (('own.csv', csv_text), ('komma.csv', comma)):
        await p.give('#f31CmpFile', [temp(name, data)])
        await p.need(f"F31Page.getState().refs.some((r) => r.name === '{name}')")
        c.check(f'{name}: the page reads its own table back, to every digit', await p.ev(f"Math.max(...F31Page.getState().refs.find((r) => r.name === '{name}').comparison.map((r) => r.w6)) < 1e-9"))
    c.check('the case is as it was', await p.ev(KASE) == before)
    await p.show('release')
    small = 'time (a)\tU-234 (Bq/a)\tU238 (mol/a)\n0\t1e6\t1e-4\n1000\t1e6\t2e-4\n1000\t0\t0\n'
    await p.drop([temp('leak.txt', small)])
    await p.need("F31Page.getState().kase.series.U238[1][0]", 1000)
    c.check('a table dropped is what enters the tube, in the units of its heading', [await p.ev("F31Page.getState().kase.series.U238"), abs(await p.ev("F31Page.getState().kase.series.U234[0][1]") * BQ / 2.455e5 / 1e6 - 1) < 1e-3], [[[0, 1e-4], [1000, 2e-4], [1000, 0]], True])
    c.check('and it is said, with the other thing it can be', (await p.until(MESSAGE, lambda said: 'leak.txt' in said)).startswith('leak.txt is read as what enters the tube.Compare with it instead'))
    await p.press('#f31Message .f31-btn')
    c.check('which puts the case back and compares', [await p.ev(KASE) == before, await p.ev("F31Page.getState().refs.some((r) => r.name === 'leak.txt')"), await p.ev("F31Page.getState().tab")], [True, True, 'compare'])
    await p.choose('#f31CmpOf', 'U234')
    await p.done()
    t = await p.table('#f31CmpList table')
    c.check('with how far each file is from the run', [t[0][5], [r[0] for r in t[1:]], num(t[2][5]) < 1e-6 < num(t[4][5])], ['largest difference above 1e-3 of the peak', ['the case now', 'own.csv', 'komma.csv', 'leak.txt'], True])

    # an Excel file: made here, of the page's own numbers
    await p.show('input')
    sheet = await p.ev("""(async () => { await F31.script('./vendors/js/xlsx-0.20.3.full.min.js?v=20261009');
      const b = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(b, XLSX.utils.aoa_to_sheet([['A note'], ['and nothing else']]), 'About');
      XLSX.utils.book_append_sheet(b, XLSX.utils.aoa_to_sheet([['time (a)', 'U238 (mol/a)'], [0, 0.001], [500, 0.0025], [500, 0]]), 'Leak'); return XLSX.write(b, { type: 'base64', bookType: 'xlsx' }); })()""")
    import base64
    await p.give('#f31SeriesFile', [temp('leak.xlsx', base64.b64decode(sheet))])
    await p.need("F31Page.getState().kase.series.U238.length === 3 && F31Page.getState().kase.series.U238[1][1]", 0.0025)
    c.check('the sheet of a workbook that has a table is read', [await p.ev("F31Page.getState().kase.series.U238"), 'from the sheet “Leak”' in await p.text('#f31FileList')], [[[0, 0.001], [500, 0.0025], [500, 0]], True])
    await p.done()
    c.check('the page reads its own workbook\'s file as well', await p.ev("(async (b) => { const w = XLSX.read(b, { type: 'base64' }); return w.SheetNames.join(); })(%s)" % json.dumps(base64.b64encode(book).decode())), 'Release,Peaks,Case,Nuclides,Into the tube,Unit responses')

    # an out.ts opened as a series: what another tube gave
    outts = (await p.saved(p.menu('table', 'out.ts') if await p.state('tab') == 'table' else open_menu(p, 'table', 'out.ts')))[0][2]
    await p.show('input')
    await p.give('#f31SeriesFile', [temp('before.ts', outts)])
    await p.need("F31Page.getState().kase.nuclides[2].source")
    c.check('an out.ts opened as a series is what enters: every nuclide of it a source', await p.ev("F31Page.getState().kase.nuclides.map((n) => [n.name, n.source, F31Page.getState().kase.series[n.name].length > 100])"), [['U238', True, True], ['U234', True, True], ['Th230', True, True]])
    await p.done()

    # what will not do leaves the case as it is
    here = await p.ev(KASE)
    for name, data, why in (('in.par', 'TW 100\nPECLET ten\n', 'in.par'), ('picture.png', b'\x89PNG\r\n\x1a\n\x00\x00\x00\x00\x01\x02', 'not a text file'), ('other.json', '{"app": "kvot-logn", "kase": {}}', 'a case of another page'),
                            ('half.json', '{"app": "kvot-farf31", "kase": {"casename": "x", ', 'not a case the page can read'), ('empty.txt', '', 'empty.txt')):
        await p.ev("F31.status('')")
        await p.drop([temp(name, data)])
        said = await p.until(STATUS)
        c.check(f'{name} is refused, and says why', [why in said, await p.ev(KASE) == here, 'error' in await p.ev("document.getElementById('f31Status').className")], [True, True, True])
    await p.ev("F31.status('')")
    good = open(os.path.join(FIXTURE, 'in.dat')).read()
    await p.drop([temp('in.dat', good), temp('in.par', 'TW 1x\n')])
    said = await p.until(STATUS)
    c.check('two files, one of them bad: nothing of the case is changed', [said.startswith('Nothing of the case was changed.'), await p.ev(KASE) == here], [True, True])
    c.check('and the buttons work as before', [await p.ev("document.getElementById('f31Undo').disabled"), await p.shown('.f31.dropping')], [False, False])


async def open_menu(p, tab, item):
    await p.show(tab)
    await p.menu(tab, item)


# --- the case under the hands -----------------------------------------------------------------------------------------

PARAMS = "F31Page.getState().kase.params"


@part
async def typing(p, c):
    """Numbers typed with real keys: as people write them, wrong ones, and what comes right after the typing."""
    await p.open()
    await p.fill('#f31Tw', '150', 'Tab')
    c.check('a travel time typed, and left by the Tab key', [await p.state('kase.params.tw'), await p.done(), await p.state('result.input.params.tw')], [150, True, 150])
    c.check('F was given, so aw follows', await p.ev(f"{PARAMS}.F === {PARAMS}.aw * 150 && {PARAMS}.awMode === 'F'"))
    c.check('and is written under the field', (await p.text('#f31FNote')).startswith('aw = '))
    for field, typed, key, want in (('#f31Pe', '12,5', 'Pe', 12.5), ('#f31De', '1e-14 m²/s', 'de', 1e-14 * YEAR), ('#f31Eps', '0,3 %', 'eps', 0.003), ('#f31Rho', '2,65 g/cm3', 'rho', 2650), ('#f31X0', '50 cm', 'x0', 0.5),
                                    ('#f31F', '3·10^5', 'F', 3e5), ('#f31Tw', '0.2 ka', 'tw', 200)):
        await p.fill(field, typed, 'Tab')
        got = await p.ev(f'{PARAMS}.{key}')
        c.check(f'“{typed}” in {field}', abs(got / want - 1) < 1e-12)
    await p.fill('#f31Pe', 'inf', 'Tab')
    c.check('“inf” is infinity', await p.ev(f'{PARAMS}.Pe === Infinity'))
    c.check('and what the field shows of a number with a unit is the page\'s own', [num(await p.value('#f31Tw')), await p.value('#f31X0'), abs(float(await p.value('#f31De')) / (1e-14 * YEAR) - 1) < 1e-10], [200, '0.5', True])
    await p.fill('#f31Pe', '10', 'Tab')
    await p.done()

    # wrong ones
    before = await p.ev(KASE)
    for typed, why in (('ten', 'A number'), ('5 m', 'has no meaning here'), ('0', 'A positive number'), ('', 'A number')):
        await p.fill('#f31Pe', typed, 'Tab')
        c.check(f'“{typed}” is no Peclet number: the field says so and the case stays', [await p.ev("document.getElementById('f31Pe').getAttribute('aria-invalid')"), why in (await p.text('#f31Pe ~ .f31-field-error, .f31-row:has(#f31Pe) .f31-field-error') or ''), await p.value('#f31Pe'), await p.ev(KASE) == before], ['true', True, typed, True])
    await p.fill('#f31Tw', '250', 'Tab')
    c.check('what could not be read stays in its field while another is changed', [await p.value('#f31Pe'), await p.state('kase.params.tw')], ['', 250])
    await p.fill('#f31Pe', '11', 'Tab')
    c.check('until it is put right', [await p.ev("document.getElementById('f31Pe').hasAttribute('aria-invalid') || !!document.querySelector('.f31-row:has(#f31Pe) .f31-field-error')"), await p.state('kase.params.Pe')], [False, 11])
    await p.fill('#f31Casename', 'two words', 'Tab')
    c.check('a case name is one word', await p.ev("document.querySelector('.f31-row:has(#f31Casename) .f31-field-error').textContent"), 'One word, as in in.dat')
    await p.fill('#f31Casename', 'trial', 'Enter')
    c.check('which Enter takes too', [await p.state('kase.casename'), await p.text('#f31CaseName')], ['trial', 'trial'])

    # what comes right after the typing
    await p.fill('#f31Tw', '300')
    await p.press('#f31Run')
    c.check('Run pressed with the number just typed runs with it', [await p.done(), await p.state('result.input.params.tw')], [True, 300])
    await p.show('input')
    await p.fill(cell(2, 'kd'), '7e-2', 'Tab')
    c.check('Tab after a Kd goes to the next field of the row', [await p.ev(FOCUS), await p.ev("F31Page.getState().kase.nuclides[1].kd")], ['1 ka', 0.07])
    await p.type('0.01')
    await p.key('Tab')
    c.check('and what is typed there is that nuclide\'s Ka', [await p.ev("F31Page.getState().kase.nuclides.map((n) => n.ka)"), await p.ev(FOCUS)], [[0, 0.01, 0, 0], '1 factor'])
    await p.fill(cell(2, 'kd'), '0,08')
    await p.press('#f31NucBody tr:nth-child(2) [data-act="down"]')
    c.check('a button pressed right after a Kd was typed does its work, and the number is kept', [await p.ev(NAMES), await p.ev("F31Page.getState().kase.nuclides.map((n) => n.kd)[2]"), await p.ev(FOCUS)], ['Am241,U233,Np237,Th229', 0.08, '2 down'])
    await p.fill(cell(3, 'kd'), '0.09')
    await p.press('#f31NucBody tr:nth-child(2) [data-field="source"]')
    c.check('and so does a tick', await p.ev("F31Page.getState().kase.nuclides.slice(1, 3).map((n) => [n.name, n.kd, n.source])"), [['U233', 0.1, True], ['Np237', 0.09, True]])
    await p.fill(cell(3, 'kd'), '0.1')
    await p.press('#f31Tab-release')
    c.check('and a tab', [await p.state('tab'), await p.ev("F31Page.getState().kase.nuclides[2].kd")], ['release', 0.1])

    # a step back and on
    await p.done()
    await p.press('#f31Undo')
    c.check('Undo takes the last change back, and says which', [await p.ev("F31Page.getState().kase.nuclides[2].kd"), await p.done(), (await p.text('#f31Status')).startswith('Undone: Kd of Np237. Done in ')], [0.09, True, True])
    await p.press('#f31Redo')
    c.check('Redo makes it again', await p.ev("F31Page.getState().kase.nuclides[2].kd"), 0.1)
    for key, mods, want in (('z', META, 0.09), ('z', META | SHIFT, 0.1), ('z', CTRL, 0.09), ('y', CTRL, 0.1)):
        await p.key(key, mods)
        c.check(f'the keys do too ({key}, {mods})', await p.ev("F31Page.getState().kase.nuclides[2].kd"), want)
    await p.press('#f31Tw')
    await p.key('End')
    await p.type('5')
    was = await p.ev(KASE)
    await p.key('z', META)
    c.check('but in a field that is being typed in the keys are the field\'s own', await p.ev(KASE) == was)
    await p.key('Enter', META)
    c.check('⌘Enter takes what is being typed and runs, and leaves the keyboard there', [await p.done(), await p.state('result.input.params.tw'), await p.ev(FOCUS)], [True, 3005, 'f31Tw'])
    while not await p.ev("document.getElementById('f31Undo').disabled"):
        await p.press('#f31Undo')
    c.check('undone to the beginning, the case is the example', await p.ev("F31.C.same(F31Page.getState().kase, F31.C.example('np'))"))
    await p.done()

    # not as it is changed, and stopped
    await p.press('label:has(#f31Auto)')
    await p.fill('#f31Tw', '400', 'Tab')
    c.check('without “as I change” nothing runs, and the line says what to do', [await p.ev('F31.busy()'), await p.ev("document.getElementById('f31Status').textContent.endsWith('press Run.')"), await p.shown('#f31Stale'), await p.state('result.input.params.tw') != 400], [False, True, True, True])
    await p.press('#f31StaleRun')
    c.check('the band over the chart runs it', [await p.done(), await p.state('result.input.params.tw'), await p.shown('#f31Stale')], [True, 400, False])
    await p.fill('#f31Tw', '100', 'Tab')
    await p.press('label:has(#f31Auto)')
    c.check('ticked again, it runs at once', [await p.done(), await p.state('result.input.params.tw')], [True, 100])
    await p.ev('window.__hold = true')
    await p.fill('#f31Tw', '500', 'Tab')
    await p.need("document.getElementById('f31Stop').hidden", False)
    c.check('a run that takes its time has a bar and a Stop', await p.settle("!document.getElementById('f31Progress').hidden"))
    await p.press('#f31Stop')
    c.check('which stops it: the results are the old ones, and said to be', [await p.text('#f31Status'), await p.state('result.stale'), await p.ev('F31.busy()'), await p.shown('#f31Stale')], ['Stopped.', True, False, True])
    await p.press('#f31Run')
    await p.need("document.getElementById('f31Stop').hidden", False)
    await p.ev('window.__hold = false')
    await p.settle('performance.now() - F31Page.getState().running.began > 1600')
    await p.fill('#f31Tw', '600', 'Tab')
    c.check('a change while a run hangs gives that up and makes its own', [await p.done(), await p.state('result.input.params.tw')], [True, 600])
    await p.show('input')
    await p.fill('#f31Tw', '-1', 'Tab')
    await p.done()
    await p.show('release')
    c.check('a negative travel time has an empty output, and the page says so', ['empty' in await p.text('#f31Status'), await p.text('#f31ChartReleaseEmpty')], [True, 'The output is empty: the travel time is negative.'])

    # inputs that look like another unit
    await p.fill('#f31Tw', '100', 'Tab')
    await p.fill('#f31De', '1e-13', 'Tab')
    c.check('a diffusivity in m²/s is noticed', [(await p.text('.f31-row:has(#f31De) .f31-hints span') or '').endswith('is the number in m²/s?'), await p.text('.f31-row:has(#f31De) .f31-hints button')], [True, 'Read it as 1e−13 m²/s'])
    await p.press('.f31-row:has(#f31De) .f31-hints button')
    c.check('and put right', [abs(await p.state('kase.params.de') / (1e-13 * YEAR) - 1) < 1e-12, await p.shown('.f31-row:has(#f31De) .f31-hints')], [True, False])

    # the rest of the settings
    await p.choose('#f31DeMode', 'ELEMENT_SPECIFIC')
    await p.show('input')
    await p.fill(cell(1, 'de'), '1e-6', 'Tab')
    c.check('a diffusivity for each element has a column', [await p.done(), await p.ev("F31Page.getState().result.input.nuclides.map((n) => n.de)[0]"), await p.shown('#f31De')], [True, 1e-6, False])
    deep = await p.state('kase.params.x0')
    await p.press('label:has(#f31X0Inf)')
    c.check('an infinite matrix', [await p.ev(f'{PARAMS}.x0 === Infinity'), await p.ev("document.getElementById('f31X0').placeholder")], [True, 'infinite'])
    await p.press('label:has(#f31X0Inf)')
    c.check('and back to the depth there was', await p.state('kase.params.x0'), deep)
    await p.choose('#f31AwMode', 'aw')
    await p.fill('#f31Aw', '2000', 'Tab')
    c.check('the flow-wetted surface instead of F', [await p.done(), await p.state('result.input.params.aw'), await p.ev(f'{PARAMS}.F'), (await p.text('#f31AwNote'))], [True, 2000, 2e5, 'F = 2e5 a/m'])
    await p.ev("document.getElementById('sec-num').open = true")
    await p.fill('#f31TStart', '1e3', 'Tab')
    await p.fill('#f31TEnd', '1e5', 'Tab')
    await p.done()
    c.check('the output between two times', await p.ev("(() => { const t = F31Page.getState().result.times; return [t[0], t[t.length - 1]]; })()"), [1000, 100000])
    await p.fill('#f31TEnd', '500', 'Tab')
    c.check('an end before the start is said, not changed', [(await p.text('#f31Status')).startswith('The output is asked for from 1000 to 500 a: the end must come after the start'), 'error' in await p.ev("document.getElementById('f31Status').className")], [True, True])
    await p.fill('#f31TEnd', '', 'Tab')
    c.check('emptied, it is the page\'s own again', [await p.done(), await p.state('kase.settings.tEnd')], [True, None])
    await p.choose('#f31Method', 'dehoog')
    c.check('another inversion method', [await p.done(), 'against the saddle-point method' in await p.text('#f31Status')], [True, True])
    c.check('every change was a step to undo', await p.ev("document.getElementById('f31Undo').title"), 'Undo: the inversion method')


@part
async def chains(p, c):
    """The nuclides: added, named, moved, taken out, pasted; chains from the decay data and the page's own."""
    await p.open()
    await p.show('input')
    await p.press('#f31AddNuc')
    c.check('a row more, its name ready to be typed', [await p.ev(NAMES), await p.ev(FOCUS), await p.ev("document.activeElement.selectionEnd")], ['Am241,Np237,U233,Th229,N5', '4 name', 2])
    await p.type('I129')
    await p.key('Tab')
    c.check('a nuclide the page knows brings its half-life', [await p.ev("F31Page.getState().kase.nuclides[4].thalf"), await p.ev(FOCUS)], [1.57e7, '4 thalf'])
    await p.press('#f31AddNuc')
    await p.type('Be10')
    await p.key('Tab')
    c.check('another\'s is looked up in the decay data', [await p.settle("F31Page.getState().kase.nuclides[5].thalf > 1.3e6 && F31Page.getState().kase.nuclides[5].thalf < 1.6e6"), 'ICRP Publication 107' in await p.until(STATUS, lambda s: 'ICRP' in str(s))], [True, True])
    await p.press('#f31AddNuc')
    await p.type('U234')
    await p.key('Enter')
    c.check('an element that is there brings its Kd', await p.ev("(() => { const n = F31Page.getState().kase.nuclides; return n[6].kd === n[2].kd && n[6].thalf; })()"), 2.455e5)
    await p.press('#f31AddNuc')
    await p.type('Xx99')
    await p.key('Tab')
    c.check('one that no list has is asked for', (await p.until(MESSAGE)).startswith('The page does not know the half-life of Xx99'))
    before = await p.ev(KASE)
    await p.fill(cell(8, 'name'), 'am241', 'Tab')
    c.check('a name that is taken is refused, with the row that has it', [await p.text('#f31NucErrors'), await p.ev(KASE) == before], ['Row 8: Am241 is already in row 1', True])
    await p.press('#f31NucBody tr:nth-child(8) [data-act="remove"]')
    c.check('and what was said of a row goes with it', [await p.text('#f31NucErrors'), await p.ev(NAMES)], ['', 'Am241,Np237,U233,Th229,I129,Be10,U234'])

    # chains and places
    c.check('the chain and those that stand alone', await p.ev(CHAINS), 'Am241>Np237>U233>Th229 I129 Be10 U234')
    c.check('are drawn in the settings', await p.ev("[...document.querySelectorAll('#f31ChainChips .f31-chain')].map((d) => d.textContent)"), ['Am241 → Np237 → U233 → Th229', 'I129', 'Be10', 'U234'])
    colours = "Object.fromEntries([...document.querySelectorAll('#f31NucBody tr')].map((tr) => [tr.querySelector('.name').value, tr.querySelector('.f31-dot').style.background]))"
    was = await p.ev(colours)
    await p.press('#f31NucBody tr:nth-child(7) [data-act="up"]')
    c.check('a row moved takes the keyboard with it', [await p.ev(NAMES), await p.ev(FOCUS)], ['Am241,Np237,U233,Th229,I129,U234,Be10', '5 up'])
    await p.key('Enter')
    await p.key('Enter')
    c.check('again and again by the key alone', [await p.ev(NAMES), await p.ev(CHAINS)], ['Am241,Np237,U233,U234,Th229,I129,Be10', 'Am241>Np237>U233>U234 Th229 I129 Be10'])
    c.check('every nuclide keeps its colour', await p.ev(colours), was)
    c.check('a chain that cannot be is remarked on, on the tab too', [await p.ev("[...document.querySelectorAll('#f31NucHints li')].map((l) => l.textContent)"), await p.text('#f31InputBadge')], [['U233 and U234 are not of the same decay series.'], '1'])
    await p.press('#f31NucBody tr:nth-child(4) [data-act="remove"]')
    c.check('the last of a chain taken out leaves its parent the last, not the parent of what comes after', [await p.ev(CHAINS), await p.shown('#f31InputBadge')], ['Am241>Np237>U233 Th229 I129 Be10', False])
    await p.press('#f31NucBody tr:nth-child(2) [data-act="remove"]')
    c.check('one in the middle joins its parent to its daughter', await p.ev(CHAINS), 'Am241>U233 Th229 I129 Be10')
    await p.press('#f31NucBody tr:nth-child(2) [data-field="daughter"]')
    c.check('“decays into the next” ticked', await p.ev(CHAINS), 'Am241>U233>Th229 I129 Be10')
    await p.press('#f31NucBody tr:nth-child(4) [data-field="source"]')
    c.check('“source” ticked: a release to begin with, chosen under the table', [await p.ev("F31Page.getState().kase.series.I129"), await p.ev("document.querySelector('#f31SrcPick .active').textContent")], [[[0, 1e-3], [1e5, 1e-3]], 'I129'])
    await p.done()

    # cells from a spreadsheet
    await p.paste(cell(1, 'kd'), '0,1\n0,2\n0,3\n')
    c.check('a column of Kd pasted goes down from the field', await p.ev("F31Page.getState().kase.nuclides.map((n) => n.kd)"), [0.1, 0.2, 0.3, 0, 0])
    c.check('as one step', await p.ev("document.getElementById('f31Undo').title"), 'Undo: 3 rows pasted')
    await p.paste(cell(6, 'name') if await p.ev("document.querySelectorAll('#f31NucBody tr').length") > 5 else cell(5, 'name'), 'Nuclide\tT½ (a)\tKd\nSe-79\t3.27e5\t1e-4\nCs-135\t2,3e6\t0,042\n')
    c.check('rows with their names add what the table lacks, the heading left out', await p.ev("F31Page.getState().kase.nuclides.slice(4).map((n) => [n.name, n.thalf, n.kd])"), [['Se79', 3.27e5, 1e-4], ['Cs135', 2.3e6, 0.042]])
    before = await p.ev(KASE)
    await p.paste(cell(1, 'kd'), '0.1\nmuch')
    c.check('one that is no number: nothing is pasted, and it says which', [await p.ev(MESSAGE), await p.ev(KASE) == before], ['Nothing was pasted. Row 2, Kd: “much” instead of a number.×', True])
    await p.paste(cell(5, 'kd'), '1\n2\n3')
    c.check('more rows than there are, without names', [(await p.ev(MESSAGE)).startswith('Nothing was pasted. 3 rows from row 5 are more than the table has.'), await p.ev(KASE) == before], [True, True])

    # from the decay data
    await p.press('[data-on-click="f31:chain"]')
    c.check('the dialog has the keyboard in its field', await p.settle(FOCUS, 'f31ChainName'), 'f31ChainName')
    await p.type('Cm-245')
    seen = await p.until("document.getElementById('f31ChainSeen').textContent", lambda s: '→' in str(s))
    c.check('the chain it starts, as it is typed', re.sub(r' [\d.e]+ a', '', seen.split('Left out')[0]), 'Cm245 → Pu241 → Am241 → Np237 → U233 → Th229 → Bi209, stable')
    c.check('with what is left out, and what the case has already', ['Pa233' in seen, 'Am241, U233, Th229 are in the case already' in seen], [True, True])
    await p.fill('#f31ChainShort', '100 a')
    seen = await p.until("document.getElementById('f31ChainSeen').textContent", lambda s: 'Pu241 14' in str(s))
    c.check('longer lives only', re.sub(r' [\d.e]+ a', '', seen.split('Left out')[0]), 'Cm245 → Am241 → Np237 → U233 → Th229 → Bi209, stable')
    await p.press('#f31ChainDialog .info-btn')
    c.check('its (i) opens where it can be read', await p.settle("(() => { const b = document.querySelector('.info-panel-body'); if (!b) return false; const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + 20); return !!e && b.contains(e); })()"))
    await p.key('Escape')
    c.check('and Escape shuts it, not the dialog', await p.settle("[!!document.querySelector('.info-panel-body'), document.getElementById('f31ChainDialog').open]", [False, True]), [False, True])
    await p.press('#f31ChainPut')
    c.check('put in place of the nuclides, the values of the elements kept', [await p.ev(CHAINS), await p.ev("F31Page.getState().kase.nuclides.map((n) => n.kd)"), (await p.text('#f31Status')).startswith('Kd is 0 for Cm245, Np237: set it in the table.')], ['Cm245>Am241>Np237>U233>Th229', [0, 0.1, 0, 0.2, 0.3], True])
    await p.done()
    await p.press('#f31Undo')
    c.check('one step back', await p.ev(CHAINS), 'Am241>U233>Th229 I129 Se79 Cs135')
    await p.press('[data-on-click="f31:chain"]')
    await p.fill('#f31ChainName', 'Np237')
    await p.fill('#f31ChainShort', '1')
    await p.until("document.getElementById('f31ChainSeen').textContent", lambda s: 'Np237' in str(s))
    await p.press('#f31ChainName')
    await p.key('Enter')
    c.check('Enter adds it, and the chain is cut where the case has one already', await p.ev(CHAINS), 'Am241>U233>Th229 I129 Se79 Cs135 Np237')
    await p.press('[data-on-click="f31:chain"]')
    await p.fill('#f31ChainName', 'Zz1')
    c.check('a name that is none', [await p.settle("document.getElementById('f31ChainSeen').textContent", 'Zz1 is not in the decay data.'), await p.ev("document.getElementById('f31ChainAdd').disabled")], ['Zz1 is not in the decay data.', True])
    await p.press('#f31ChainClose')
    c.check('shut without a change', [await p.ev("document.getElementById('f31ChainDialog').open"), await p.ev(CHAINS)], [False, 'Am241>U233>Th229 I129 Se79 Cs135 Np237'])
    for once in range(2):
        await p.choose('#f31Preset', 'ra')
        c.check('a chain of the page\'s own' if not once else 'and the same one chosen again', [await p.ev(CHAINS), await p.value('#f31Preset')], ['Ra226>Pb210>Po210', ''])
        if not once:
            await p.press('#f31NucBody tr:nth-child(3) [data-act="remove"]')
    while await p.ev("document.querySelectorAll('#f31NucBody tr').length"):
        await p.press('#f31NucBody tr:nth-child(1) [data-act="remove"]')
    c.check('all of them taken out, the page says what to do', [await p.shown('#f31NucEmpty'), await p.shown('#f31NucTable'), (await p.text('#f31Status')).startswith('There are no nuclides: add one'), await p.ev(FOCUS)], [True, False, True, 'f31AddNuc'])
    await p.press('#f31AddNuc')
    c.check('and the first one added is a source', [await p.ev("F31Page.getState().kase.nuclides.map((n) => [n.name, n.source])"), await p.done()], [[['N1', True]], True])


@part
async def series(p, c):
    """What enters the tube: typed, in other units, by a table, by shapes, and from the tube before."""
    await p.open()
    await p.show('input')
    of = "F31Page.getState().kase.series"
    await p.write('#f31SeriesText', '0 1\n10 2\n5 3')
    c.check('a time that goes back is refused with its line, and the text stays', [(await p.ev("document.querySelector('.f31-row:has(#f31SeriesText) .f31-field-error').textContent")).startswith('Not used: line 3'), await p.value('#f31SeriesText'), await p.ev("document.getElementById('f31SeriesText').getAttribute('aria-invalid')")], [True, '0 1\n10 2\n5 3', 'true'])
    await p.write('#f31SeriesText', '0; 1e-3\n1000; 2,5e-3\n1000; 0\n')
    c.check('pairs with a step, a semicolon between and decimal commas', [await p.ev(f'{of}.Am241'), await p.done(), await p.text('#f31SeriesNote')], [[[0, 1e-3], [1000, 2.5e-3], [1000, 0]], True, '3 points, 1.75 mol in all (421.8 g, 5.351e13 Bq)'])
    await p.choose('#f31SeriesUnit', 'Bq/a')
    shown = [[num(x) for x in line.split('\t')] for line in (await p.value('#f31SeriesText')).split('\n')]
    c.check('in Bq/a the same series', [abs(shown[0][1] / (1e-3 * BQ / 432.6) - 1) < 1e-9, await p.ev(f'{of}.Am241[0][1]')], [True, 1e-3])
    await p.write('#f31SeriesText', '0 1e10\n1000 1e10')
    c.check('and typed in Bq/a it is kept as moles', abs(await p.ev(f'{of}.Am241[1][1]') / (1e10 / BQ * 432.6) - 1) < 1e-9)
    await p.choose('#f31SeriesUnit', 'g/a')
    c.check('in g/a by the mass number', abs(num((await p.value('#f31SeriesText')).split('\n')[0].split('\t')[1]) / (1e10 / BQ * 432.6 * 241) - 1) < 1e-9)
    await p.choose('#f31SeriesUnit', 'mol/a')
    await p.write('#f31SeriesText', 'time (ka)\tAm-241 (mol/a)\tU233 (Bq/a)\n0\t1e-3\t1e5\n10\t2e-3\t1e5\n')
    c.check('a table with a heading goes to its nuclides, by its units', [await p.ev(f'{of}.Am241'), await p.ev(f'{of}.U233[1][0]'), abs(await p.ev(f'{of}.U233[1][1]') / (1e5 / BQ * 1.592e5) - 1) < 1e-9, await p.ev("F31Page.getState().kase.nuclides.map((n) => n.source)")], [[[0, 1e-3], [10000, 2e-3]], 10000, True, [True, True, True, False]])
    c.check('each source has its button', await p.ev("[...document.querySelectorAll('#f31SrcPick button')].map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : ''))"), ['Am241*', 'Np237', 'U233'])
    await p.press('#f31SrcPick [data-name="U233"]')
    c.check('which shows its series', [(await p.value('#f31SeriesText')).split('\n')[1].split('\t')[0], (await p.text('#f31SeriesLabel'))], ['10000', 'Time (a) and rate (mol/a) of U233, a pair to a line'])
    c.check('its line is the thick one in the chart', await p.ev("document.getElementById('f31ChartInput').data.map((t) => [t.name, t.line.width])"), [['Am241', 1.3], ['Np237', 1.3], ['U233', 2.6]])

    # shapes
    async def shape(kind, mode, **values):
        await p.choose('#f31ShapeKind', kind)
        for q, v in values.items():
            await p.fill(f'#f31Shape{q}', v)
        await p.press(f'[data-on-click="f31:shape"][data-mode="{mode}"]')
        return await p.ev(f'{of}.U233')
    c.check('a pulse in the place of the series', await shape('pulse', 'replace', A='100', B='10', C='5'), [[100, 0], [100, 0.5], [110, 0.5], [110, 0]])
    c.check('a constant release added to it', await shape('constant', 'add', A='0', B='105', C='1'), [[0, 0], [0, 1], [100, 1], [100, 1.5], [105, 1.5], [105, 0.5], [110, 0.5], [110, 0]])
    pts = await shape('exponential', 'replace', A='0', B='5000', C='1', D='1000')
    got, want = sum((b[0] - a[0]) * (a[1] + b[1]) / 2 for a, b in zip(pts, pts[1:])), 1000 / math.log(2) * (1 - 2 ** -5)
    c.check('an exponential decline has the amount of the curve', [abs(got / want - 1) < 1e-3, len(pts) < 200], [True, True])
    if abs(got / want - 1) >= 1e-3:
        c.note(f'its amount {got:.6g}, of the curve {want:.6g}')
    pts = await shape('share', 'replace', A='0', B='1e6', I='2', S='1e-5')
    got, k = sum((b[0] - a[0]) * (a[1] + b[1]) / 2 for a, b in zip(pts, pts[1:])), 1e-5 + math.log(2) / 1.592e5
    c.check('a share of an inventory: what decays in it does not leave', [abs(pts[0][1] / 2e-5 - 1) < 1e-9 or abs(pts[1][1] / 2e-5 - 1) < 1e-9, abs(got / (2 * 1e-5 / k * (1 - math.exp(-k * 1e6))) - 1) < 1e-3], [True, True])
    before = await p.ev(KASE)
    await p.choose('#f31ShapeKind', 'constant')
    await p.fill('#f31ShapeA', '10')
    await p.fill('#f31ShapeB', '5')
    await p.press('[data-on-click="f31:shape"][data-mode="replace"]')
    c.check('an end before the start is refused at the field', [await p.ev("document.querySelector('.f31-row:has(#f31ShapeB) .f31-field-error').textContent"), await p.ev(KASE) == before], ['Later than “from”', True])
    await p.fill('#f31ShapeB', '2 ka')
    await p.press('[data-on-click="f31:shape"][data-mode="replace"]')
    c.check('a time with its unit is taken', await p.ev(f'{of}.U233.at(-1)[0]'), 2000)
    await p.done()

    # on log axes
    await p.write('#f31SeriesText', '0 1e-4\n30000 1e-4\n30000 0')
    await p.press('label:has(#f31InLogX)')
    c.check('on log time a release from t = 0 is drawn from the left edge, with no mark there', await p.ev("(() => { const t = document.getElementById('f31ChartInput').data.find((d) => d.name === 'U233'); return [t.x.length, t.x[0] > 0, t.y[0], t.marker.size[0]]; })()"), [3, True, 1e-4, 0])
    await p.done()
    await p.show('release')
    await p.press('label:has(#f31ShowIn)')
    c.check('and beside the release that comes out', await p.ev("(() => { const t = document.getElementById('f31ChartRelease').data.find((d) => d.name === 'U233 into the tube'), r = document.getElementById('f31ChartRelease').layout.yaxis.range, top = Math.log10(Math.max(...t.y)); return [t.x.length, t.x[0] > 0 && t.x[0] < 30000, t.y[0], t.y[1], top >= r[0] && top <= r[1], Math.log10(t.y[2]) < r[0]]; })()"), [3, True, 1e-4, 1e-4, True, True])
    await p.show('input')
    await p.write('#f31SeriesText', '100 0\n100 0.5\n110 0.5\n110 0')
    await p.done()
    await p.show('release')
    c.check('a pulse shows on a log axis, its steps to zero running off the bottom', await p.ev("(() => { const b = document.getElementById('f31ChartRelease'), t = b.data.find((d) => d.name === 'U233 into the tube'), r = b.layout.yaxis.range, top = Math.log10(Math.max(...t.y)); return [t.y.length, top >= r[0] && top <= r[1], t.y.filter((v) => Math.log10(v) < r[0]).length]; })()"), [4, True, 2])

    # the next tube of the path
    await p.show('input')
    out = await p.ev("(() => { const R = F31Page.getState().result; return R.names.map((n, i) => [n, Math.max(...R.out[i])]); })()")
    await p.press('[data-on-click="f31:nextTube"]')
    c.check('what leaves the tube enters the next', [await p.state('kase.casename'), await p.ev("F31Page.getState().kase.nuclides.map((n) => n.source)"), (await p.ev(MESSAGE)).startswith('What left the tube now enters it.')], ['example4_tube2', [True] * 4, True])
    c.check('with its amount', all([abs(await p.ev(f"Math.max(...F31Page.getState().kase.series['{n}'].map((q) => q[1]))") / v - 1) < 2e-3 for n, v in out]))
    c.check('the run of the tube before is kept', await p.ev("F31Page.getState().kept.map((r) => r.name)"), ['example4, the tube before'])
    c.check('and the two tubes run', await p.done())
    await p.press('[data-on-click="f31:nextTube"]')
    c.check('a third has its number', [await p.done(), await p.state('kase.casename')], [True, 'example4_tube3'])
    await p.press('#f31Undo')
    await p.press('#f31Undo')
    c.check('steps to undo', await p.state('kase.casename'), 'example4')

    # a stable nuclide has no activity
    await p.show('input')
    await p.fill(cell(1, 'thalf'), 'stable', 'Tab')
    await p.press('#f31SrcPick [data-name="Am241"]')
    await p.choose('#f31SeriesUnit', 'Bq/a')
    c.check('a stable nuclide has no release in Bq/a', [await p.text('#f31SeriesNote'), await p.ev("document.getElementById('f31SeriesText').disabled")], ['Am241 is stable: it has no release in Bq/a.', True])


# --- what comes out ---------------------------------------------------------------------------------------------------

BOX = "document.getElementById('f31ChartRelease')"
LEGEND = '#f31Figures table'


def near(got, want, rel=6e-4):
    """Whether a number as it is written, four digits of it, is this one."""
    try:
        return abs(num(got) - want) <= rel * abs(want)
    except ValueError:
        return False


@part
async def release(p, c):
    """The release as it is asked for: units, amounts, the sum, a line across, a time to read at, the run before, zoom."""
    await p.open()
    R = await p.ev("(() => { const R = F31Page.getState().result; return { peaks: R.peaks, bq: R.names.map((n, i) => R.bq[i].reduce((a, b) => Math.max(a, b), 0)), at: [0, 1, 2, 3].map((i) => F31Page.outputAt(i, 1e5)), released: R.names.map((n, i) => F31.R.cumulative(R.times, R.out[i]).at(-1)) }; })()")
    c.check('a line for each nuclide, on log axes', await p.ev(f"[{BOX}.data.length, {BOX}.layout.xaxis.type, {BOX}.layout.yaxis.type, {BOX}.layout.yaxis.title.text]"), [4, 'log', 'log', 'release (mol/a)'])
    t = await p.table(LEGEND)
    c.check('the legend is a table with the peaks and the amounts', t[0], ['nuclide', 'peak (mol/a)', 'peak at (a)', 'released (mol)', 'entered (mol)'])
    c.check('its numbers are the run\'s', [[near(r[1], q['rate']), near(r[2], q['t']), near(r[3], a)] for r, q, a in zip(t[1:], R['peaks'], R['released'])], [[True] * 3] * 4)
    await p.choose('#f31Units', 'bq')
    t = await p.table(LEGEND)
    c.check('in Bq/a', [await p.ev(f'{BOX}.layout.yaxis.title.text'), t[0][1], [near(r[1], v, 2e-3) for r, v in zip(t[1:], R['bq'])]], ['release (Bq/a)', 'peak (Bq/a)', [True] * 4])
    await p.press('label:has(#f31Sum)')
    c.check('the sum is the sum at every time, drawn in ink', await p.ev("(() => { const R = F31Page.getState().result, s = %s.data.find((t) => t.name === 'sum'), tops = R.times.map((t, k) => R.bq.reduce((a, b) => a + b[k], 0)).filter((v) => v > 0); return [s.y.length === tops.length && s.y.every((v, k) => Math.abs(v / tops[k] - 1) < 1e-12), s.line.color === F31.ink('--text-primary')]; })()" % BOX), [True, True])
    c.check('and has a row of the legend, where a line that lies under the axis is said to', [r[0] for r in await p.table(LEGEND)], ['nuclide', 'Am241 (below the chart)', 'Np237', 'U233', 'Th229', 'sum'])

    # a line across, a time to read at
    await p.fill('#f31Line', '1,4e5 the limit', 'Enter')
    c.check('a line with a name, typed with a decimal comma', await p.ev(f"[{BOX}.layout.shapes.map((s) => s.y0).join(), {BOX}.layout.annotations[0].text, {BOX}.layout.yaxis.range[1] > Math.log10(1.4e5)]"), ['140000', 'the limit', True])
    await p.fill('#f31Line', 'low', 'Enter')
    c.check('what is no number is said at the field', [(await p.ev("document.querySelector('.f31-tool:has(#f31Line) .f31-field-error').textContent")), await p.ev(f'{BOX}.layout.shapes.length')], ['A number above 0, and a name after it if it is to have one', 0])
    await p.fill('#f31Line', '1.4e5', 'Enter')
    await p.fill('#f31ReadAt', '100 ka', 'Enter')
    t = await p.table(LEGEND)
    want = [v * BQ / th for v, th in zip(R['at'], (432.6, 2.144e6, 1.592e5, 7880))]
    c.check('a time to read at is a column of the legend and a line down the chart', [t[0][5], [near(r[5], v) for r, v in zip(t[1:], want + [sum(want)])], await p.ev(f'{BOX}.layout.shapes.map((s) => s.x0)')], ['at 1e5 a (Bq/a)', [True] * 5, [0, 100000]])
    await p.choose('#f31Units', 'mol')
    c.check('each unit has a line of its own', [await p.value('#f31Line'), await p.ev(f'{BOX}.layout.shapes.length'), await p.ev("document.getElementById('f31Sum').disabled")], ['', 1, True])
    await p.choose('#f31Amounts', 'released')
    c.check('what has left until each time', [await p.ev(f'{BOX}.layout.yaxis.title.text'), await p.ev(f'Math.abs({BOX}.data[1].y.at(-1) / {R["released"][1]!r} - 1) < 1e-12'), await p.ev(f'{BOX}.data.every((t) => t.y.every((v, k) => !k || v >= t.y[k - 1]))')], ['released until then (mol)', True, True])
    await p.choose('#f31Amounts', 'rate')

    # what is drawn
    colours = f'Object.fromEntries({BOX}.data.map((t) => [t.name, t.line.color]))'
    was = await p.ev(colours)
    await p.press('#f31Figures tbody tr:nth-child(2) label')
    now = await p.ev(colours)
    c.check('a nuclide without its tick is not drawn, and the others keep their colours', now, {k: v for k, v in was.items() if k != 'Np237'})
    for q in (1, 3, 4):
        await p.press(f'#f31Figures tbody tr:nth-child({q}) label')
    c.check('none of them ticked', await p.text('#f31ChartReleaseEmpty'), 'No nuclide is ticked in the table below.')
    for q in (1, 2, 3, 4):
        await p.press(f'#f31Figures tbody tr:nth-child({q}) label')
    c.check('all of them again', await p.ev(colours), was)

    # the zoom, by the mouse
    async def spot(fx, fy):
        return await p.ev("(() => { const r = %s.querySelector('.nsewdrag').getBoundingClientRect(); return [r.left + %r * r.width, r.top + %r * r.height]; })()" % (BOX, fx, fy))
    ranges = f'[{BOX}.layout.xaxis.range, {BOX}.layout.yaxis.range]'
    whole = await p.ev(ranges)
    c.check('no way back to the whole chart while it is whole', await p.shown('.f31-whole'), False)
    await p.drag(*await spot(0.4, 0.2), *await spot(0.7, 0.6))
    c.check('a rectangle drawn zooms', await p.settle(f"{ranges}[0][0] > {whole[0][0]!r} + 0.5 && {ranges}[1][1] < {whole[1][1]!r}"))
    zoomed = await p.ev(ranges)
    await p.fill('#f31F', '1.1e5', 'Tab')
    await p.done()
    c.check('and the chart stays zoomed while the case is changed', await p.ev(ranges), zoomed)
    await p.press('.f31-whole')
    c.check('until the whole chart is asked for', [await p.settle(f"{ranges}[0][0] < {zoomed[0][0]!r}"), await p.shown('.f31-whole')], [True, False])
    await p.drag(*await spot(0.4, 0.2), *await spot(0.7, 0.6))
    await p.need("!!document.querySelector('.f31-whole:not([hidden])')")
    await p.double(*await spot(0.5, 0.5))
    c.check('or the chart is double-clicked', await p.settle("!document.querySelector('.f31-whole:not([hidden])')"))

    # the run before
    t = await p.table(LEGEND)
    ratio = await p.ev("(() => { const s = F31Page.getState(); return s.result.peaks.map((q, i) => q.rate / s.previous.peaks[i].rate); })()")
    c.check('beside the run before: how the peaks have changed', [t[0][-1], [near(r[-1], v, 6e-3) for r, v in zip(t[1:], ratio)]], ['peak now / before', [True] * 4])
    c.check('its lines are faint', await p.ev(f"{BOX}.data.filter((t) => / the run before$/.test(t.name)).map((t) => t.opacity)"), [0.4] * 4)
    await p.press('label:has(#f31ShowPrev)')
    c.check('and can be left out', [await p.ev(f'{BOX}.data.length'), (await p.table(LEGEND))[0][-1]], [4, 'at 1e5 a (mol/a)'])

    # what is said under the pointer
    await p.mouse('mouseMoved', *await spot(0.7, 0.5))
    said = await p.until(f"[...{BOX}.querySelectorAll('.hoverlayer text')].map((t) => t.textContent).join(' ')", lambda s: 'U233' in str(s))
    c.check('the values under the pointer are written as in the tables', [n in said for n in ('Np237', 'U233', 'Th229')] + [bool(re.search(r'\de−\d', said))], [True] * 4)

    # doses need factors
    await p.choose('#f31Units', 'sv')
    c.check('without a factor there is no dose, and the way to give one', await p.text('#f31ChartReleaseEmpty'), 'No nuclide of the case has a factor (Sv/Bq). Give them on the Input tab')
    await p.press('#f31ChartReleaseEmpty button')
    await p.fill(cell(2, 'factor'), '1.1e-1 µSv/Bq', 'Tab')
    c.check('given, in its own unit', [await p.state('tab'), abs(await p.ev("F31Page.getState().kase.nuclides[1].factor") / 1.1e-7 - 1) < 1e-12, await p.ev('F31.busy()')], ['input', True, False])
    await p.show('release')
    t = await p.table(LEGEND)
    c.check('the dose of the one that has it, and the sum', [t[0][1], [r[1] == '–' for r in t[1:]], await p.ev(f'{BOX}.data.map((t) => t.name)')], ['peak (Sv/a)', [True, False, True, True, False], ['Np237', 'sum']])
    for box, axis in (('#f31LogX', 'xaxis'), ('#f31LogY', 'yaxis')):
        await p.press(f'label:has({box})')
        c.check(f'{axis} straight', await p.ev(f'{BOX}.layout.{axis}.type'), 'linear')
    c.check('a straight axis of rates starts at zero', await p.ev(f'{BOX}.layout.yaxis.range[0]'), 0)


@part
async def tables(p, c):
    """The table at the run's times and at others, the unit responses, and the Summary of the run."""
    await p.open()
    await p.show('table')
    n = await p.state('result.times.length')
    c.check('the first 400 times, and how many there are', [await p.ev("document.querySelectorAll('#f31Table tbody tr').length"), await p.text('#f31TableNote')], [min(400, n), f'{n} times' + (', 400 shown' if n > 400 else '')])
    c.check('a column for each nuclide and unit', (await p.table('#f31Table table'))[0], ['time (a)'] + [f'{x} ({u})' for x in ('Am241', 'Np237', 'U233', 'Th229') for u in ('mol/a', 'Bq/a')])
    if n > 400:
        while await p.shown('#f31Table .f31-more button'):
            await p.press('#f31Table .f31-more button')
        c.check('the rest when it is asked for', [await p.ev("document.querySelectorAll('#f31Table tbody tr').length"), await p.text('#f31TableNote')], [n, f'{n} times'])
    await p.fill('#f31TableTimes', '1e3..1e6/3', 'Enter')
    t = await p.table('#f31Table table')
    c.check('times of one\'s own, three to the decade', [float(r[0]) for r in t[1:]][:4] + [len(t) - 1], [1000, 2154.435, 4641.589, 10000, 10])
    want = await p.ev("[1e4, 1e6].map((t) => F31Page.outputAt(1, t))")
    c.check('the release at them is the convolution itself', [abs(float(t[4][3]) / want[0] - 1) < 1e-6, abs(float(t[10][3]) / want[1] - 1) < 1e-6], [True, True])
    await p.press('label:has(#f31TableSum)')
    t = await p.table('#f31Table table')
    c.check('with the sum', [t[0][-1], abs(float(t[4][-1]) / sum(float(x) for x in t[4][2:9:2]) - 1) < 1e-5], ['sum (Bq/a)', True])
    copied = await p.copied(p.menu('table', 'Copy the table'))
    c.check('copied as it is shown, with every digit', [copied.split('\n')[0].split('\t') == t[0], len(copied.strip().split('\n')), abs(float(copied.split('\n')[4].split('\t')[3]) - want[0]) <= 1e-15 * want[0]], [True, 11, True])
    [(name, _, data)] = await p.saved(p.menu('table', 'CSV'))
    c.check('or saved', [name, len(data.decode().strip().split('\n'))], ['example4_table.csv', 12])
    [(name, _, data)] = await p.saved(p.menu('table', 'Excel workbook'))
    c.check('or as a workbook', [name, data[:2]], ['example4_table.xlsx', b'PK'])
    await p.fill('#f31TableTimes', '1e6..1e3', 'Enter')
    c.check('a range the wrong way round is said at the field, and the run\'s own times are shown', ['a range goes from a time to a later one' in await p.ev("document.querySelector('.f31-tool:has(#f31TableTimes) .f31-field-error').textContent"), (await p.text('#f31TableNote')).split(' ')[0]], [True, str(n)])
    await p.fill('#f31TableTimes', '', 'Enter')
    await p.choose('#f31TableUnits', 'sv')
    c.check('no factors: no dose', await p.text('#f31TableEmpty'), 'No nuclide has a factor (Sv/Bq): give them on the Input tab.')

    # the unit responses
    await p.show('responses')
    resp = "document.getElementById('f31ChartResp')"
    c.check('a response of each pair of the chain', [await p.ev(f'{resp}.data.length'), await p.ev("[...document.querySelectorAll('#f31Pairs label')].slice(0, 3).map((l) => l.querySelector('span').firstChild.data)")], [10, ['Am241 (own)', 'Np237 ← Am241', 'U233 ← Am241']])
    await p.press('#f31PairsTools [data-to="none"]')
    c.check('none', await p.text('#f31ChartRespEmpty'), 'The responses ticked are all zero, or none is ticked.')
    await p.press('#f31Pairs label:nth-child(2)')
    c.check('one', await p.ev(f'{resp}.data.map((t) => [t.name, t.line.dash])'), [['Np237 ← Am241', 'dash']])
    await p.press('#f31PairsTools [data-to="all"]')
    c.check('and all of them', await p.ev(f'{resp}.data.length'), 10)

    # the summary
    await p.show('summary')
    heads = await p.ev("[...document.querySelectorAll('#f31Summary h3')].map((h) => h.textContent)")
    c.check('the summary has the case, the results and the responses', heads, ['The case', 'Results', 'Unit responses'])
    nuclides, peaks, responses = [await p.table(f'#f31Summary .f31-table-wrap:nth-of-type({q}) table') for q in await p.ev("(() => { const all = [...document.querySelectorAll('#f31Summary > *')].filter((e) => e.tagName === 'DIV'); return all.map((e, q) => (e.classList.contains('f31-table-wrap') ? q + 1 : 0)).filter(Boolean); })()")]
    c.check('R = ε + Kd·ρ and the retardation when the matrix is full', [near(nuclides[2][3], 0.004 + 0.05 * 2700), near(nuclides[2][8], 1 + 1000 * 2 * (0.004 + 0.05 * 2700))], [True, True])
    c.check('the peaks, and the sum\'s', [r[0] for r in peaks], ['Nuclide', 'Am241', 'Np237', 'U233', 'Th229', 'sum in Bq/a'])
    c.check('which is set apart, and a heading that is a letter says what it is', await p.ev("[[...document.querySelectorAll('#f31Summary tbody tr')].filter((r) => r.className).map((r) => [r.className, r.cells[0].textContent]), [...document.querySelectorAll('#f31Summary th')].find((h) => h.textContent === 'R').title.length > 10]"), [[['total', 'sum in Bq/a']], True])
    c.check('each response holds to what leaves the tube', [len(responses) - 1, [r for r in responses[1:] if r[2] != '–' and abs(num(r[2]) / num(r[3]) - 1) > 1e-4 and num(r[2]) > 0]], [10, []])
    c.check('and the check against the second method is there', 'de Hoog’s method' in await p.text('#f31Summary'))
    await p.press('label:has(#f31Auto)')
    await p.fill('#f31Tw', '55', 'Tab')
    kv = await p.ev("[...document.querySelectorAll('#f31Summary .f31-kv > div')].map((d) => d.textContent)")
    c.check('it lists the run\'s own case, not the fields\' of now, and says so', ['Travel time tw100 a' in kv, 'The case has been changed since this run' in await p.text('#f31Summary .f31-warnings')], [True, True])
    [(_, _, data)] = await p.saved(open_menu(p, 'release', 'CSV'))
    c.check('and so does a file saved now', [b'55' in line for line in data.split(b'\n') if b'TW' in line or b'tw' in line][:1], [False])


@part
async def compare(p, c):
    """Runs kept and drawn over each other, what differs between them, and what becomes of them when the page is left."""
    await p.open()
    await p.show('compare')
    c.check('with nothing kept the tab says what it is for', [await p.shown('#f31CmpNone'), await p.shown('#f31CmpAll')], [True, False])
    await p.press('#f31CmpNone [data-on-click="f31:keep"]')
    cmp_ = "document.getElementById('f31ChartCompare')"
    c.check('the run is kept, by the name of its case', [await p.ev("F31Page.getState().kept.map((r) => r.name)"), (await p.ev(MESSAGE)).startswith('Kept as “example4”.')], [['example4'], True])
    await p.press('#f31CmpKeep')
    c.check('the same run is not kept twice', [(await p.ev(MESSAGE)).startswith('This run is kept already, as “example4”.'), await p.state('kept.length')], [True, 1])
    await p.fill('#f31Tw', '300', 'Tab')
    await p.done()
    c.check('changed, the two are drawn over each other', await p.ev(f"{cmp_}.data.map((t) => [t.name, t.line.color === F31.ink('--text-primary')])"), [['the case now', True], ['example4', False]])
    t = await p.table('#f31CmpList table')
    pk = await p.ev("(() => { const s = F31Page.getState(), i = s.result.names.indexOf(document.getElementById('f31CmpOf').value); return [s.result.peaks[i].rate, s.kept[0].result.peaks[i].rate]; })()")
    c.check('the table has their peaks, and the one over the other', [near(t[1][1], pk[0]), near(t[2][1], pk[1]), near(t[2][4], pk[1] / pk[0], 6e-3), t[0][4:]], [True] * 3 + [['its peak over the case’s now', '']])
    d = await p.table('#f31CmpDiff table')
    c.check('and what differs: the travel time, and aw since F is given', [d[0], [r[0] for r in d[1:]], d[1][1:]], [['input', 'the case now', 'example4'], ['tw', 'aw'], ['300 a', '100 a']])
    await p.press('#f31CmpKeep')
    await p.fill('#f31Pe', '40', 'Tab')
    await p.done()
    c.check('the next is named after what is other in it', await p.ev("F31Page.getState().kept.map((r) => r.name)"), ['example4', 'tw 300 a'])
    await p.fill('#f31CmpList tbody tr:nth-child(2) .f31-rename', 'the base case', 'Tab')
    c.check('a name of one\'s own, with real keys', [await p.ev("F31Page.getState().kept[0].name"), await p.ev("document.querySelector('#f31CmpList tbody tr:nth-child(2) input[type=checkbox]').getAttribute('aria-label')"), await p.ev(f'{cmp_}.data[1].name')], ['the base case', 'Draw the base case', 'the base case'])
    await p.press('#f31CmpList tbody tr:nth-child(3) input[type="checkbox"]')
    await p.goto()
    await p.need("F31Page.getState().kept.every((r) => r.result)")
    c.check('one that is not ticked is not drawn, nor when the page is opened again', [await p.ev(f'{cmp_}.data.map((t) => t.name)'), (await p.table('#f31CmpDiff table'))[0]], [['the case now', 'the base case'], ['input', 'the case now', 'the base case']])
    await p.press('#f31CmpList tbody tr:nth-child(3) input[type="checkbox"]')
    await p.choose('#f31CmpDraw', 'ratio')
    c.check('as a share of the case now, the value of each run at the same time', await p.ev("(() => { const t = %s.data.find((d) => d.name === 'the base case'), s = F31Page.getState(), i = s.result.names.indexOf(document.getElementById('f31CmpOf').value), K = s.kept[0].result; return t.x.every((x, k) => { const q = K.times.indexOf(x); return Math.abs(t.y[k] / (K.out[i][q] / F31.R.valueAt(s.result, i, x)) - 1) < 1e-12; }) && t.x.length > 50; })()" % cmp_))
    await p.choose('#f31CmpDraw', 'rate')
    await p.choose('#f31CmpOf', '*sum')
    c.check('moles of different nuclides are not added', await p.text('#f31ChartCompareEmpty'), 'Moles of different nuclides are not added: choose Bq/a or Sv/a for the sum.')
    await p.choose('#f31CmpUnits', 'bq')
    c.check('their activities are', await p.ev(f'[{cmp_}.data.length, {cmp_}.layout.yaxis.title.text]'), [3, 'release of all (Bq/a)'])
    [(name, _, data)] = await p.saved(p.menu('compare', 'CSV'))
    rows = list(csv.reader(io.StringIO(data.decode())))
    c.check('as a table side by side, at the times of the case', [name, rows[1], len(rows) - 2 == await p.state('result.times.length')], ['example4_compared_sum.csv', ['time (a)', 'the case now (Bq/a)', 'the base case (Bq/a)', 'tw 300 a (Bq/a)'], True])
    [(name, _, data)] = await p.saved(p.menu('compare', 'Drawing (SVG)'))
    c.check('or a drawing', [name, b'the base case' in data], ['example4_compared.svg', True])

    # its case back, and one taken out
    await p.press('#f31CmpList tbody tr:nth-child(2) .f31-row-tools .f31-btn')
    c.check('the case of a run kept is the case again', [await p.done(), await p.state('kase.params.tw'), await p.state('kase.params.Pe'), (await p.text('#f31Status')).startswith('The case of “the base case” is back.')], [True, 100, 10, True])
    await p.press('#f31CmpList tbody tr:nth-child(2) .f31-row-tools .f31-icon')
    c.check('one taken out', await p.ev("F31Page.getState().kept.map((r) => r.name)"), ['tw 300 a'])
    colour = await p.ev(f"{cmp_}.data.find((t) => t.name === 'tw 300 a').line.color")
    await p.press('#f31Message .f31-btn')
    c.check('comes back in its place, and nobody changes colour', [await p.ev("F31Page.getState().kept.map((r) => r.name)"), await p.ev(f"{cmp_}.data.find((t) => t.name === 'tw 300 a').line.color")], [['the base case', 'tw 300 a'], colour])

    # the page left and opened again
    before = await p.ev("F31Page.getState().kept.map((r) => r.result.peaks.map((q) => q.rate))")
    await p.show('release')
    await p.goto()
    await p.press('#f31Pane-release [data-on-click="f31:keep"]')
    c.check('a run kept is known before it has been made again', [(await p.ev(MESSAGE)).startswith('This run is kept already, as “the base case”.'), await p.ev('F31Page.getState().kept.map((r) => !!r.result)')], [True, [False, False]])
    await p.show('compare')
    await p.goto()
    c.check('the runs kept are there, and made again', [await p.settle("F31Page.getState().kept.map((r) => (r.result ? r.result.peaks.map((q) => q.rate) : null))", before) == before, await p.state('tab'), await p.ev("F31Page.getState().kept.map((r) => r.name)")], [True, 'compare', ['the base case', 'tw 300 a']])
    c.check('and drawn', await p.settle(f"!!{cmp_}.data && {cmp_}.data.length", 3), 3)

    # no more than can be told apart
    await p.choose('#f31Example', 'single')
    await p.done()
    for q in range(10):
        await p.write('#f31Tw', str(90 + q))
        await p.done()
        await p.press('#f31CmpKeep')
    c.check('twelve are kept, and no more', [await p.state('kept.length'), len(set(await p.ev("[...document.querySelectorAll('#f31CmpList tbody tr .f31-key-line line')].map((l) => l.getAttribute('stroke') + (l.getAttribute('stroke-dasharray') || ''))")))], [12, 13])
    await p.write('#f31Tw', '120')
    await p.done()
    await p.press('#f31CmpKeep')
    c.check('it says so', [(await p.ev(MESSAGE)).startswith('12 runs are kept, which is the most there can be'), await p.state('kept.length')], [True, 12])


# --- many runs --------------------------------------------------------------------------------------------------------

STUDY = 'F31Page.getState().study'
WHOLE = '((input) => F31.dress(Farf31Model.run(input), input, null))'      # a run by itself, as the page has it
OVER = f'!!{STUDY} && {STUDY}.over'
FIG = "document.getElementById('f31ChartVary%s')"


async def study(p, limit=120):
    """The study as it is set up, run by its button."""
    await p.press('#f31VarRun')
    await p.need(f'{OVER} && !F31.studying()', True, limit)


@part
async def one_input(p, c):
    """One input over a range: the runs are the runs one by one, and come out as curves, a table and files."""
    await p.open()
    await p.show('vary')
    c.check('a range is suggested, around what the case has', [await p.value('#f31VarInput'), await p.value('#f31VarValues'), await p.text('#f31VarRun')], ['F', '10000..1e6/4', 'Run these 9'])
    await study(p)
    c.check('nine runs and the case itself', [await p.ev(f'{STUDY}.runs.length'), len(await p.table('#f31VarRuns table')) - 1], [9, 10])
    worst = await p.ev("""(() => { const st = %s, w = [0, 0];
      for (const q of [0, 4, 8]) { const R = WHOLE(st.jobs[q].input), r = st.runs[q];
        R.peaks.forEach((k, i) => { w[0] = Math.max(w[0], Math.abs(r.peaks[i].rate / k.rate - 1)); });
        st.want.times.forEach((t, k) => { for (let i = 0; i < 4; i++) { const v = t >= R.times[0] && t <= R.times.at(-1) ? F31.R.valueAt(R, i, t) : 0; if (v > 1e-30) w[1] = Math.max(w[1], Math.abs(r.at[i][k] / v - 1)); } }); }
      return w; })()""".replace('WHOLE', WHOLE) % STUDY)
    c.note(f'the runs of a study against single runs: {worst[0]:.1e} at the peaks, {worst[1]:.1e} along the curves')
    c.check('each is what the case gives with that value; its curve has the 7 digits it is kept with', [worst[0] < 1e-12, worst[1] < 1.3e-7], [True, True])
    c.check('drawn from light to dark, the case dotted in ink', await p.ev(f"(() => {{ const d = {FIG % 'A'}.data; return [d.length, d[0].line.color === F31.ramp(0, 9), d[8].line.color === F31.ramp(8, 9), d[9].name, d[9].line.dash]; }})()"), [10, True, True, 'the case', 'dot'])
    c.check('and the peak against the value', await p.ev(f"(() => {{ const t = {FIG % 'B'}.data[0], st = {STUDY}, i = st.nuclides.findIndex((n) => n.name === document.getElementById('f31VarOf').value); return t.x.length === 9 && t.x[0] === 1e4 && t.y.every((y, q) => y === st.runs[q].peaks[i].rate); }})()"))
    t = await p.table('#f31VarRuns table')
    c.check('the table has the same', [t[0], t[2][0], near(t[2][1], await p.ev(f'{FIG % "B"}.data[0].y[0]'))], [['run', 'peak (mol/a)', 'peak at (a)', 'released (mol)', ''], '10000 a/m', True])

    # another input, other values
    await p.choose('#f31VarInput', 'tw')
    c.check('another input brings a range of its own, and says what the case has', [await p.value('#f31VarValues'), 'The case has 100.' in await p.text('#f31VarSetup'), (await p.text('#f31VarSaid'))], ['10..1000/4', True, 'The case or the study has been changed since these runs were made.'])
    await p.fill('#f31VarValues', '50, 100, 0,2e3', 'Enter')
    c.check('a list, with a decimal comma', await p.text('#f31VarRun'), 'Run these 3')
    await p.fill('#f31VarValues', '50 and 100', 'Enter')
    c.check('what is no value is said, and the button waits', [await p.text('#f31VarNote'), await p.ev("document.getElementById('f31VarRun').disabled")], ['The values of tw, the travel time: “and” is not a number.', True])
    await p.fill('#f31VarValues', '50 100 200', 'Enter')
    await p.key('Enter', META)
    await p.need(f'{OVER} && {STUDY}.jobs.length === 3')
    c.check('⌘Enter runs the study here', await p.ev(f'{STUDY}.jobs.map((j) => j.values.tw)'), [50, 100, 200])
    c.check('F stays as it is given, so aw goes the other way', await p.ev(f'{STUDY}.jobs.map((j) => j.input.params.aw)'), [2000, 1000, 500])

    # the figure looked at
    await p.choose('#f31VarOf', 'Th229')
    await p.choose('#f31VarUnits', 'bq')
    await p.choose('#f31VarWhat', 'when')
    c.check('of another nuclide, in another unit, another figure', await p.ev(f'[{FIG % "A"}.layout.yaxis.title.text, {FIG % "B"}.layout.yaxis.title.text]'), ['release of Th229 (Bq/a)', 'time of the highest release of Th229 (a)'])
    await p.choose('#f31VarWhat', 'at')
    c.check('the release at a time', [await p.settle(f"{OVER} && {STUDY}.want.t", 1e5), await p.value('#f31VarT')], [100000, '1e5'])
    await p.fill('#f31VarT', '20 ka', 'Enter')
    await p.need(f'{OVER} && !F31.studying() && {STUDY}.want.t', 20000)
    c.check('another time: the runs are made again by themselves, and read there', await p.ev(f"(() => {{ const st = {STUDY}, R = {WHOLE}(st.jobs[2].input), f = F31.V.figure(st.runs[2], st.nuclides, {{ what: 'at', of: 3, unit: 'mol', t: 20000 }}); return Math.abs(f / F31.R.valueAt(R, 3, 20000) - 1) < 1e-9; }})()"))
    await p.choose('#f31VarOf', '*sum')
    await p.choose('#f31VarUnits', 'mol')
    c.check('a sum of moles is refused in its place', await p.text('#f31ChartVaryAEmpty'), 'Moles of different nuclides are not added: choose Bq/a or Sv/a for the sum.')
    off = "[...document.querySelectorAll('.f31-menu:popover-open .f31-menu-item')].slice(0, 3).map((b) => [!b.disabled, b.querySelector('small').textContent])"
    await p.press('[data-menu="vary"] .f31-menu-btn')
    c.check('nor is there a file of its releases', await p.settle(off, [[True, 'every nuclide'], [False, 'over time'], [True, 'the runs']]), [[True, 'every nuclide'], [False, 'over time'], [True, 'the runs']])
    await p.key('Escape')
    await p.choose('#f31VarUnits', 'sv')
    c.check('without a factor there is no dose, in the table either', [await p.text('#f31ChartVaryAEmpty'), (await p.table('#f31VarRuns table'))[1][:4]], ['No nuclide of these runs has a factor (Sv/Bq): give it on the Input tab, and run them again.', ['the case', '–', '–', '–']])
    [(name, _, data)] = await p.saved(p.menu('vary', 'Excel workbook'))
    c.check('a workbook has the runs alone then', re.findall(r'<sheet [^>]*name="([^"]*)"', zipfile.ZipFile(io.BytesIO(data)).read('xl/workbook.xml').decode()), ['Runs'])
    await p.choose('#f31VarUnits', 'bq')

    # out of the page, and into the case
    [(name, _, data)] = await p.saved(p.menu('vary', 'CSV of the runs'))
    rows = list(csv.reader(io.StringIO(data.decode())))
    c.check('the runs as a table: every nuclide and the sum', [name, rows[1][:3], len(rows) - 2, rows[1][-1]], ['example4_range_runs.csv', ['run', 'tw, the travel time (a)', 'peak Am241 (Bq/a)'], 3, 'peak of the sum at (a)'])
    [(name, _, data)] = await p.saved(p.menu('vary', 'CSV of the releases'))
    rows = list(csv.reader(io.StringIO(data.decode())))
    c.check('the releases over time', [name, rows[1]], ['example4_range_releases.csv', ['time (a)', '50 a (Bq/a)', '100 a (Bq/a)', '200 a (Bq/a)']])
    [(name, _, data)] = await p.saved(p.menu('vary', 'Excel workbook'))
    c.check('both in a workbook', [name, data[:2]], ['example4_range.xlsx', b'PK'])
    [(name, _, data)] = await p.saved(p.menu('vary', 'The figure against the value (SVG)'))
    c.check('and the drawings', [name, b'release of the sum at' in data], ['example4_range_2.svg', True])
    await p.press('#f31VarRuns tbody tr:nth-child(4) button')
    c.check('the values of a run are taken into the case, which runs', [await p.state('kase.params.tw'), await p.done(), (await p.text('#f31Status')).startswith('The case has the values of “200 a”.')], [200, True, True])
    c.check('and gives that run\'s peak', await p.ev(f'(() => {{ const s = F31Page.getState(); return s.result.peaks.every((q, i) => Math.abs(q.rate / s.study.runs[2].peaks[i].rate - 1) < 1e-9); }})()'))
    await p.press('#f31Message .f31-btn')
    c.check('or not after all', await p.state('kase.params.tw'), 100)


@part
async def each_input(p, c):
    """Each input down and up: which of them matter."""
    await p.open()
    await p.show('vary')
    await p.press('#f31VarKind [data-kind="range"]')
    await p.key('ArrowRight')
    c.check('the kinds are gone through by the arrow keys', [await p.ev("document.querySelector('#f31VarKind [aria-checked=true]').dataset.kind"), await p.ev('document.activeElement.dataset.kind')], ['each', 'each'])
    ticks = await p.ev("[...document.querySelectorAll('#f31VarSetup .f31-ticks label span')].map((s) => s.firstChild.data.trim())")
    c.check('every input that a factor can change', ticks, ['tw, the travel time', 'Pe, the Peclet number', 'F, the F-factor', 'ε, the porosity', 'De, the diffusivity', 'x0, the penetration depth', 'ρ, the rock density', 'Kd of Am241', 'Kd of Np237', 'Kd of U233', 'Kd of Th229'])
    c.check('and which not, and why', (await p.ev("[...document.querySelectorAll('#f31VarSetup > .f31-muted')].at(-1).textContent")), 'Not Ka Am241, Ka Np237, Ka U233 and Ka Th229: 0 or infinite in the case, which no factor changes.')
    await p.press('#f31VarSetup .f31-actions button:nth-child(2)')
    c.check('with none ticked there is nothing to run', [await p.text('#f31VarNote'), await p.ev("document.getElementById('f31VarRun').disabled")], ['No input is ticked.', True])
    await p.press('#f31VarSetup .f31-actions button:nth-child(1)')
    await p.fill('#f31VarBy', '1,5', 'Enter')
    c.check('all of them, by a factor of one\'s own', [await p.text('#f31VarRun'), await p.ev('F31Page.getState().plan.each.by')], ['Run these 22', 1.5])
    await p.fill('#f31VarBy', '1', 'Enter')
    c.check('which is above 1', [await p.ev("document.getElementById('f31VarBy').getAttribute('aria-invalid')"), await p.ev('F31Page.getState().plan.each.by')], ['true', 1.5])
    await p.fill('#f31VarBy', '2', 'Enter')
    await p.press('#f31VarSetup .f31-ticks label:nth-child(4)')
    c.check('one left out', await p.text('#f31VarRun'), 'Run these 20')
    await study(p)
    for what in ('peak', 'when', 'released'):
        await p.choose('#f31VarWhat', what)
        got = await p.ev("""(() => { const st = %s, b = %s, i = st.nuclides.findIndex((n) => n.name === document.getElementById('f31VarOf').value), l = { what: '%s', of: i, unit: 'mol' };
          const base = F31.V.figure(st.base, st.nuclides, l), far = new Map();
          st.jobs.forEach((j, q) => { const key = Object.keys(j.values)[0], name = st.inputs.find((n) => n.key === key).short; far.set(name, Math.max(far.get(name) || 0, Math.abs(Math.log(F31.V.figure(st.runs[q], st.nuclides, l) / base)))); });
          const want = [...far].sort((x, y) => y[1] - x[1]).map(([name]) => name), names = b.layout.yaxis.categoryarray.slice().reverse();
          const bar = b.data.find((t) => t.name === 'the input × 2'), k = bar.y.indexOf('F'), F2 = st.jobs.findIndex((j) => j.values.F === 2e5);
          return [names.every((n, q) => Math.abs(far.get(n) - far.get(want[q])) < 1e-9), names.length, Math.abs(bar.x[k + 1] / (F31.V.figure(st.runs[F2], st.nuclides, l) / base) - 1) < 1e-12]; })()""" % (STUDY, FIG % 'A', what))
        c.check(f'{what}: a bar for each input, the longest first, as long as its run says', got, [True, 10, True])
    c.check('no other figures, and no axes to choose for them', [await p.shown('#f31ChartVaryB'), await p.shown('#f31VarLogX')], [False, False])
    single = await p.ev(f"(() => {{ const st = {STUDY}, q = st.jobs.findIndex((j) => j.values['kd:NP'] > 0.05), R = Farf31Model.run(st.jobs[q].input); return Math.abs(st.runs[q].peaks[1].rate / R.peaks[1].rate - 1); }})()")
    c.check('Kd of Np237 doubled is a run with twice the Kd', single < 1e-9)
    t = await p.table('#f31VarRuns table')
    c.check('each run has its row, after the case', [len(t) - 1, t[2][0], t[3][0]], [21, 'tw, the travel time ÷ 2', 'tw, the travel time × 2'])
    await p.choose('#f31VarWhat', 'peak')
    await p.fill('#f31VarBy', '1e6', 'Enter')
    await study(p)
    c.check('an input that lets nothing out at all is the first, its bar to the end', await p.ev("(() => { const b = %s, up = b.data.find((t) => t.name === 'the input × 1e6'), q = up.y.indexOf('F'), ends = b.data[3]; return [b.layout.yaxis.categoryarray.at(-1), up.x[q + 1], ends.text[ends.y.indexOf('F')].trim(), up.text[q].split(', ')[1]]; })()" % (FIG % 'A')), ['F', 1e-6, '×0', '× 0'])


@part
async def random_inputs(p, c):
    """Random inputs: the same seed the same runs, statistics that are the runs', and distributions set by hand."""
    await p.open()
    await p.show('vary')
    await p.press('#f31VarKind [data-kind="random"]')
    draws = "F31Page.getState().plan.random.rows"
    c.check('two inputs to begin with: F, and the Kd of what comes out the most', await p.ev(f'{draws}.map((r) => [r.input, r.family])'), [['F', 'loguniform'], ['kd:NP', 'loguniform']])
    await p.fill('#f31VarN', '60', 'Tab')
    await p.fill('#f31Draw0p0', '3 ka/m', 'Tab')
    c.check('a number with its unit, and the keyboard goes on to the next', [await p.ev(f'{draws}[0].p[0]'), await p.value('#f31Draw0p0'), await p.ev(FOCUS)], [3000, '3000', 'f31Draw0p1'])
    await p.fill('#f31Draw0p1', '1e3', 'Tab')
    c.check('limits the wrong way round are said', [await p.text('#f31VarNote'), await p.ev("document.getElementById('f31VarRun').disabled")], ['F, the F-factor: from and to must be in rising order.', True])
    await p.fill('#f31Draw0p1', '3e5', 'Tab')
    await study(p)
    figure = f"(() => {{ const st = {STUDY}; return st.runs.map((r) => F31.V.figure(r, st.nuclides, {{ what: 'peak', of: 1, unit: 'mol' }})); }})()"
    ys = await p.ev(figure)
    order = sorted(ys)
    q = lambda f: order[int(f * 59)] + (f * 59 - int(f * 59)) * (order[min(59, int(f * 59) + 1)] - order[int(f * 59)])      # noqa: E731 - a spreadsheet's PERCENTILE
    mean = sum(ys) / 60
    sd = math.sqrt(sum((y - mean) ** 2 for y in ys) / 59)
    stats = {r[0]: r[1] for r in (await p.table('#f31VarStats table'))[1:]}
    keys = list(stats)
    c.check('mean and spread are the runs\'', [near(stats[keys[1]].split(' ± ')[0], mean), near(stats[keys[1]].split(' ± ')[1], sd / math.sqrt(60), 6e-2), near(stats['standard deviation'], sd)], [True] * 3)
    c.check('and the percentiles', [near(stats[k], q(f)) for k, f in (('5 % below', 0.05), ('25 % below', 0.25), ('half below', 0.5), ('75 % below', 0.75), ('95 % below', 0.95))] + [near(stats['least'], order[0]), near(stats['most'], order[-1])], [True] * 7)
    c.check('one draw in each sixtieth of the range', await p.ev(f"(() => {{ const u = {STUDY}.jobs.map((j) => Math.floor(60 * Math.log(j.values.F / 3000) / Math.log(100))); return new Set(u).size; }})()"), 60)
    c.check('bands for 90 % and half of the runs, the median, the mean and the case', [await p.ev(f'{FIG % "A"}.data.filter((t) => t.showlegend !== false).map((t) => t.name)'), await p.ev("[...document.querySelectorAll('#f31VarFigs figure:first-child .f31-keys .f31-key')].map((k) => k.textContent)")], [['90 % of the runs', 'half of the runs', 'the median', 'the mean', 'the case'], ['90 % of the runs', 'half of the runs', 'the median', 'the mean', 'the case']])
    mid = await p.ev(f"(() => {{ const st = {STUDY}, m = {FIG % 'A'}.data.find((t) => t.name === 'the median'), k = Math.floor(m.x.length / 2), at = st.want.times.indexOf(m.x[k]); return [m.y[k], st.runs.map((r) => r.at[1][at])]; }})()")
    c.check('the median is the runs\' own at that time', abs(mid[0] / (sorted(mid[1])[29] + sorted(mid[1])[30]) * 2 - 1) < 1e-12)
    c.check('the share curve goes through its marks', await p.ev(f"(() => {{ const [l, m] = {FIG % 'B'}.data; return m.x.every((x, k) => l.x.some((v, q) => v === x && Math.abs(l.y[q] - m.y[k]) < 1e-9)); }})()"))
    rho = await p.ev(f"Object.fromEntries({FIG % 'C'}.data[0].y.map((n, q) => [n, {FIG % 'C'}.data[0].x[q]]))")
    c.check('the more F or Kd, the less comes out', [sorted(rho), rho['F'] < -0.2, rho['Kd Np237'] < 0], [['F', 'Kd Np237'], True, True])
    c.check('the runs are listed, the highest first', near((await p.table('#f31VarRuns table'))[2][3], order[-1]))
    first = ys
    await study(p)
    c.check('the same seed gives the same runs', await p.ev(figure) == first)
    await p.fill('#f31VarSeed', '2', 'Enter')
    await study(p)
    c.check('another one others', await p.ev(figure) != first)
    await p.ev('window.__was = %s.jobs.map((j) => j.values.F)' % STUDY)
    await p.press('#f31DrawAdd')
    c.check('an input more, and the keyboard in it', [await p.ev(f'{draws}.length'), await p.ev("document.activeElement.closest('.f31-draw') === document.querySelectorAll('.f31-draw')[2]")], [3, True])
    await p.choose('.f31-draw:nth-of-type(3) select:first-child', 'eps')
    await p.choose('.f31-draw:nth-of-type(3) select:nth-child(2)', 'triangular')
    await p.fill('#f31Draw2p2', '1,2 %', 'Tab')
    c.check('a triangle, its numbers around the case\'s, the last typed in %', await p.ev(f'{draws}[2]'), {'input': 'eps', 'family': 'triangular', 'p': [0.002, 0.004, 0.012]})
    await study(p)
    c.check('the others are drawn as before', await p.ev(f'{STUDY}.jobs.every((j, q) => j.values.F === window.__was[q] && j.values.eps >= 0.002 && j.values.eps <= 0.012)'))
    await p.press('.f31-draw:nth-of-type(3) .f31-icon')
    c.check('taken out again', [await p.ev(f'{draws}.length'), await p.ev(FOCUS)], [2, 'f31DrawAdd'])
    await p.choose('.f31-draw:nth-of-type(2) select:first-child', 'F')
    c.check('the same input twice is refused', await p.text('#f31VarNote'), 'F, the F-factor is drawn twice.')
    [(name, _, data)] = await p.saved(p.menu('vary', 'CSV of the releases'))
    c.check('the percentiles as a table', list(csv.reader(io.StringIO(data.decode())))[1], ['time (a)', 'mean of Np237 (mol/a)', '5 % below (mol/a)', '25 % below (mol/a)', '50 % below (mol/a)', '75 % below (mol/a)', '95 % below (mol/a)'])


@part
async def tubes(p, c):
    """A table of stream tubes: its columns, weights, all of the tubes together."""
    await p.open()
    await p.show('vary')
    await p.press('#f31VarKind [data-kind="table"]')
    c.check('empty, it says what it wants', (await p.text('#f31VarNote')).startswith('Paste or open a table with one row per stream tube'))
    await p.write('#f31TubesText', 'hole\ttw (a)\tlog10 F (a/m)\tKd Np (L/kg)\tshare\nH1\t35\t4,6\t50\t0,2\nH2\t120\t5,5\t50\t0,5\nH3\t-1\t5\t50\t0,2\nH4\t60\t5\t80\t0,1\n')
    c.check('what each column is, seen by its heading', await p.ev("[...document.querySelectorAll('#f31TubesMap select')].map((s) => s.value)"), ['name', 'tw', 'F', 'kd:NP', 'weight'])
    c.check('and that one is not there', [await p.text('#f31VarNote'), await p.text('#f31VarRun')], ['One tube has a travel time below 0: nothing comes out of it.', 'Run these 4'])
    await study(p)
    want = [[35, 10 ** 4.6, 0.05], [120, 10 ** 5.5, 0.05], [-1, 1e5, 0.05], [60, 1e5, 0.08]]
    got = await p.ev(f"{STUDY}.jobs.map((j) => [j.values.tw, j.values.F, j.values['kd:NP']])")
    c.check('logarithms and units taken into account', all(abs(a / b - 1) < 1e-12 for x, y in zip(got, want) for a, b in zip(x, y)))
    c.check('all of them together, by weight', await p.ev(f"(() => {{ const st = {STUDY}, t = {FIG % 'A'}.data.find((d) => d.name === 'all of the tubes together'), w = [0.2, 0.5, 0.2, 0.1]; return t.x.every((x, k) => {{ const q = st.want.times.indexOf(x), s = w.reduce((a, v, r) => a + v * st.runs[r].at[1][q], 0); return Math.abs(t.y[k] / s - 1) < 1e-12; }}); }})()"))
    t = await p.table('#f31VarRuns table')
    peaks = [num(r[-5 + 1]) if r[-4] != '–' else 0 for r in t[1:]]
    c.check('every tube, the highest first, the one that is not there last with nothing', [sorted(r[0] for r in t[1:]), t[-1][0], t[-1][-4], peaks == sorted(peaks, reverse=True)], [['H1', 'H2', 'H3', 'H4'], 'H3', '0', True])
    amount = await p.ev(f"(() => {{ const st = {STUDY}, w = [0.2, 0.5, 0.2, 0.1]; return w.reduce((a, v, r) => a + v * st.runs[r].released[1], 0); }})()")
    stats = {r[0]: r[1] for r in (await p.table('#f31VarStats table'))[1:]}
    c.check('their amount', near(stats['all of the tubes together, released (mol)'], amount))
    mean = await p.ev(f"[0.2, 0.5, 0.2, 0.1].reduce((a, v, r) => a + v * {STUDY}.runs[r].peaks[1].rate, 0)")
    c.check('and the mean of their peaks, by weight', [near(v, mean) for k, v in stats.items() if k.endswith('by weight: mean')], [True])
    await p.choose('#f31Tube3', '')
    c.check('a column not used', [await p.ev(f'F31Page.getState().plan.table.use'), await p.ev(FOCUS)], [['name', 'tw', 'F', '', 'weight'], 'f31Tube3'])
    await study(p)
    c.check('leaves the case\'s own', await p.ev(f"{STUDY}.jobs[0].input.nuclides[1].kd"), 0.05)
    await p.choose('#f31Tube3', 'tw')
    c.check('a unit that the input does not have', await p.text('#f31VarNote'), 'The column “Kd Np (L/kg)”: “L/kg” is not a unit of tw, the travel time.')
    await p.choose('#f31Tube3', '')
    await p.choose('#f31Tube4', 'tw')
    c.check('two columns for the same input', await p.text('#f31VarNote'), 'Two columns are tw, the travel time.')
    await p.write('#f31TubesText', 'tw (a)\tF (a/m)\n10\t1e4\n20\tmuch\n')
    c.check('a cell that is no number, with its line', await p.text('#f31VarNote'), 'Line 3: “much” in the column F (a/m) is not a number.')
    await p.give('#f31TubesFile', [temp('tubes.csv', 'name;tw (a);F (a/m)\n' + ''.join(f'T{q};{20 + q};{1e4 * (1 + q):.1f}\n' for q in range(40)))])
    c.check('a table opened', await p.settle("document.getElementById('f31VarRun').textContent", 'Run these 40'), 'Run these 40')
    await study(p)
    c.check('forty tubes are drawn as bands', await p.ev(f'{FIG % "A"}.data.filter((t) => t.showlegend !== false).map((t) => t.name)'), ['90 % of the tubes', 'half of the tubes', 'the median', 'all of the tubes together'])
    await p.show('release')
    await p.drop([temp('two.csv', 'tw (a),F (a/m)\n10,1e4\n20,2e4\n')])
    c.check('one dropped on the page opens here', [await p.settle("F31Page.getState().tab", 'vary'), await p.settle("document.getElementById('f31VarRun').textContent", 'Run these 2')], ['vary', 'Run these 2'])


@part
async def stopped(p, c):
    """A study stopped, one that is kept with the page, and runs that fail."""
    await p.open()
    await p.show('vary')
    await p.fill('#f31VarValues', '1e4..1e6/200', 'Enter')
    await p.ev('window.__hold = true')
    await p.press('#f31VarRun')
    c.check('while it runs the button waits, and there is a Stop', [await p.text('#f31VarRun'), await p.ev("document.getElementById('f31VarRun').disabled"), await p.shown('#f31VarStop'), await p.shown('#f31VarBar')], ['Running…', True, True, True])
    await p.press('#f31VarStop')
    c.check('stopped before anything was made', [await p.text('#f31VarEmpty'), await p.text('#f31VarRun'), await p.shown('#f31VarBar')], ['Stopped before a run was made.', 'Run these 401', False])
    # after some of its runs the workers are given no more
    await p.ev(f'window.__hold = false; window.__some = new Promise((yes) => {{ const t = setInterval(() => {{ if ({STUDY}.made > 5) {{ window.__hold = true; clearInterval(t); yes({STUDY}.made); }} }}, 1); }}); 0')
    await p.press('#f31VarRun')
    await p.ev('window.__some')
    c.check('how far it has got', await p.settle("/^[0-9]+ of 402 runs/.test(document.getElementById('f31VarNote').textContent)"))
    await p.press('#f31VarStop')
    n = await p.ev(f'{STUDY}.runs.filter(Boolean).length')
    c.check('stopped on the way, what was made is shown', [n > 4, (await p.text('#f31VarSaid')).startswith(f'Stopped: {n} of the 401 runs were made.'), len(await p.table('#f31VarRuns table')) - 2 == min(n, 50)], [True, True, True])
    await p.ev('window.__hold = false')
    await p.press('#f31VarKind [data-kind="each"]')
    await p.press('#f31VarSetup .f31-ticks label:nth-child(2)')
    await p.press('#f31VarKind [data-kind="random"]')
    await p.fill('#f31VarN', '17', 'Tab')
    want = await p.ev('JSON.stringify(F31Page.getState().plan)')
    await p.goto()
    c.check('what was set up is there when the page is opened again', [await p.ev('JSON.stringify(F31Page.getState().plan)') == want, await p.state('tab'), await p.value('#f31VarN')], [True, 'vary', '17'])
    # an input of another case
    await p.choose('#f31Example', 'single')
    c.check('an input that this case does not have is said', [(await p.text('#f31VarNote')).startswith('kd:NP is not an input of this case; left out.'), await p.ev("document.getElementById('f31VarRun').disabled")], [True, False])
    await p.done()
    await p.fill('#f31Tw', '-1', 'Tab')
    c.check('a case that gives nothing', 'EXCEPTION' not in str(await p.text('#f31VarNote')))


# --- the page left and opened again -----------------------------------------------------------------------------------

@part
async def keeping(p, c):
    """What the browser keeps, what it kept for the page as it was before, and links, whole and damaged."""
    await p.open()
    await p.choose('#f31Example', 'fracture')
    await p.done()
    await p.fill('#f31Tw', '77', 'Tab')
    await p.done()
    await p.choose('#f31Units', 'bq')
    await p.fill('#f31ReadAt', '5e4', 'Enter')
    await p.press('#f31Figures tbody tr:nth-child(2) label')
    await p.ev("document.getElementById('sec-num').open = true")
    await p.press('label:has(#f31Auto)')
    await p.show('responses')
    await p.press('#f31Pairs label:nth-child(1)')
    await p.show('input')
    await p.press('#f31SrcPick [data-name="Cl36"]')
    await p.show('table')
    look = "(() => { const s = F31Page.getState(); return JSON.stringify([F31.C.forJson(s.kase), s.view, s.hiddenNuclides, s.hiddenPairs, s.srcSel, s.tab, s.auto, document.getElementById('sec-num').open]); })()"
    was = await p.ev(look)
    await p.goto()
    c.check('opened again, everything is as it was left', [await p.ev(look) == was, json.loads(was)[2:5]], [True, [{'Cl36': True}, {'Cs135<Cs135': True}, 'Cl36']])
    c.check('and the case has been run, although it does not run as it is changed', [await p.state('result.input.params.tw'), await p.ev("document.getElementById('f31Auto').checked")], [77, False])

    # the store of the page as it was before
    old = {'kase': {'casename': 'mine', 'print': 'DEBUG', 'diffusivity': 'SINGLE', 'params': {'tw': 120, 'Pe': 8, 'aw': 900, 'F': 108000, 'awMode': 'aw', 'eps': 0.004, 'de': 2e-6, 'x0': 'inf', 'rho': 2700},
                    'nuclides': [{'name': 'Tc99', 'thalf': 2.111e5, 'kd': 0.01, 'ka': 0, 'de': 2e-6, 'daughter': False, 'source': True}], 'series': {'Tc99': [[0, 1e-3], [1000, 0]]},
                    'settings': {'method': 'talbot', 'check': True, 'allResponses': True, 'tStart': None, 'tEnd': None, 'perDecade': None, 'relint': None, 'npMax': None, 'npMin': None, 'bqMin': None}},
           'view': {'units': 'bq', 'logX': False, 'logY': True, 'showInput': True, 'showRef': True, 'rLogX': True, 'rLogY': True, 'tableUnits': 'mol', 'inLogX': False}, 'hiddenPairs': {}, 'tab': 'responses', 'sideWidth': 400, 'sections': {'sec-num': True}, 'srcSel': 'Tc99'}
    t = Tab(p.browser)
    await t.open(store={STORE: json.dumps(old)})
    c.check('what the page as it was before had kept is taken over', [await t.state('kase.casename'), await t.ev(f'{PARAMS}.x0 === Infinity'), await t.state('kase.settings.method'), await t.state('view.units'), await t.state('view.logX'), await t.state('tab'), await t.ev("document.getElementById('f31Side').getBoundingClientRect().width")], ['mine', True, 'talbot', 'bq', False, 'responses', 400])
    c.check('and runs, a nuclide without a factor', [await t.ev("F31Page.getState().result.out[0].some((v) => v > 0)"), await t.ev("F31Page.getState().kase.nuclides[0].factor === null"), t.errors + t.console], [True, True, []])
    await t.close()

    # links
    link = (await p.copied(p.press('[data-on-click="f31:copyLink"]'))).split('#')[1]
    await p.fill('#f31Tw', '88', 'Tab')
    for name, bit in (('cut short', link[:len(link) // 2]), ('of something else', 'case=zAAAA'), ('empty', 'case=')):
        await p.goto('#' + bit)
        c.check(f'a link {name}: the case there was is kept' + (', and it says so' if bit != 'case=' else ''), [await p.state('kase.params.tw'), 'The link holds no case' in (await p.ev(MESSAGE)) or bit == 'case='], [88, True])
    await p.goto('#' + link)
    c.check('a link that is whole opens its case, run although a change is not, and it can be undone', [(await p.text('#f31Status')).startswith(f"The case “{json.loads(was)[0]['casename']}” of the link is opened. Done in "), await p.ev("document.getElementById('f31Undo').title"), await p.state('result.input.params.tw')], [True, 'Undo: the case of the link', 77])
    await p.goto('#help-inversion')
    c.check('an address with a place of the Help opens it there', [await p.state('tab'), await p.settle("document.querySelector('#f31HelpToc [aria-current]') && document.querySelector('#f31HelpToc [aria-current]').getAttribute('href')", '#help-inversion')], ['help', '#help-inversion'])

    # a browser that keeps nothing
    t = Tab(p.browser)
    await t.open(before="Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };")
    await t.press('[data-on-click="f31:keep"]')
    await t.fill('#f31Tw', '90', 'Tab')
    c.check('a browser with no room for anything: the page works all the same', [await t.done(), await t.state('result.input.params.tw'), t.errors + t.console], [True, 90, []])
    await t.close()



@part
async def stores(p, c):
    """What the browser kept is not what it should be: the page opens with a case, and its tabs."""
    await p.open()
    good = json.loads(await p.ev(KASE))
    bad = {'no JSON': '{"kase', 'null': 'null', 'a number': '7', 'a list': '[]', 'nothing': '{}', 'a case that is a word': '{"kase": "x"}', 'nuclides that are none': json.dumps({'kase': {**good, 'nuclides': [1, None, {'name': 5}, {'name': ' '}]}}),
           'words for numbers': json.dumps({'kase': {**good, 'params': {'tw': 'x', 'Pe': None, 'aw': {}, 'eps': True}, 'series': {'Am241': 'x', 'Np237': [[0, 1], ['a', 2], [10, 1]]}}}),
           'choices there are none of': json.dumps({'kase': good, 'view': {'units': 'cups', 'logX': 'yes', 'tableUnits': 9}, 'tab': 'nowhere', 'sideWidth': 'wide', 'sections': 4, 'hiddenNuclides': [], 'plan': {'kind': 'x', 'random': {'rows': [{'input': 4}, None]}}, 'kept': [{'kase': None}, None, 5, {'name': {}, 'kase': good}]}),
           'a width of a mile': json.dumps({'kase': good, 'sideWidth': 1e6})}

    async def some(names):
        for name in names:
            t = Tab(p.browser)
            await t.open(store={STORE: bad[name]}, ready=QUIET)
            said = [await t.ev(f"F31Page.showTab('{tab}')") for tab in ('compare', 'vary', 'input', 'release')]
            c.check(f'a store with {name}', [said, await t.ev('F31Page.getState().kase.nuclides.length > 0'), await t.ev("document.getElementById('f31Side').getBoundingClientRect().width < 900"), await t.state('tab'), t.errors + t.console], [[None] * 4, True, True, 'release', []])
            await t.close()
    if p.browser.webkit:   # its pages share one store
        await some(bad)
    else:
        await asyncio.gather(some(list(bad)[::2]), some(list(bad)[1::2]))

@part
async def alone(p, c):
    """The page without what it is used to: workers, its worker's script, the chart library."""
    await p.open(before='window.Worker = undefined;')
    c.check('no workers: the run is made on the page', [await p.ev("typeof window.Worker"), (await p.text('#f31Status')).startswith('Done in ')], ['undefined', True])
    whole = await p.ev('F31Page.getState().result.peaks.map((q) => q.rate)')
    await p.fill('#f31Tw', '150', 'Tab')
    c.check('and again after a change', [await p.done(), await p.state('result.input.params.tw')], [True, 150])
    await p.show('vary')
    await p.fill('#f31VarValues', '1e4 1e5', 'Enter')
    await study(p)
    c.check('many runs too', await p.ev(f'{STUDY}.runs.every((r) => r && !r.error)'))
    t = Tab(p.browser)
    await t.open(before="{ const W = window.Worker; window.Worker = class extends W { constructor() { super('./farf31/js/not-there.js'); } }; }")
    c.check('a worker whose script does not load: the same', await t.ev('F31Page.getState().result.peaks.map((q) => q.rate)'), whole)
    await t.show('vary')
    await t.fill('#f31VarValues', '1e4 1e5', 'Enter')
    await study(t)
    c.check('and many', [await t.ev(f'{STUDY}.runs.every((r) => r && !r.error)'), t.errors], [True, []])
    await t.close()
    if p.browser.webkit:
        c.note('the page without the chart library is not looked at: this engine cannot keep a file from it')
        return
    t = Tab(p.browser)
    t.no_cdn = True
    await t.open()
    c.check('without the chart library the page says so, and has the numbers', [await t.text('#f31ChartReleaseEmpty'), len(await t.table(LEGEND))], ['The chart library (Plotly) did not load; the Table and the Summary have the numbers.', 5])
    for tab in TABS[:-1]:
        await t.show({'Unit responses': 'responses', 'Variations': 'vary'}.get(tab, tab.lower()))
    c.check('every tab opens', t.errors, [])
    await t.show('release')
    await t.menu('release', 'Picture (PNG)')
    c.check('a picture cannot be made', (await t.until(MESSAGE)).startswith('No picture was made: the chart library did not load.'))
    await t.menu('release', 'Excel workbook')
    c.check('nor a workbook, whose script is from the same kind of place', await t.settle(f"{MESSAGE}.startsWith('Excel files need a script that did not load.')"))
    c.check('the CSV can', len((await t.saved(t.menu('release', 'CSV')))[0][2]) > 5000)
    t.no_cdn = False
    c.check('and the workbook when its script can be had again', (await t.saved(t.menu('release', 'Excel workbook')))[0][2][:2], b'PK')
    await t.close()


@part
async def help_(p, c):
    """The Help: its sections, its search by the mouse and the keys, and the links to it."""
    await p.open()
    await p.show('help')
    toc = await p.ev("[...document.querySelectorAll('#f31HelpToc a')].map((a) => a.getAttribute('href'))")
    c.check('the sections beside the text, the first one marked', [len(toc) > 12, await p.ev("document.querySelector('#f31HelpToc [aria-current]').getAttribute('href')")], [True, toc[0]])
    top = "Math.round(document.querySelector('%s').getBoundingClientRect().top - document.getElementById('f31HelpText').getBoundingClientRect().top)"
    for href in (toc[4], toc[8]):
        await p.press(f'#f31HelpToc a[href="{href}"]')
        c.check(f'{href} goes to its place, and is marked', [abs(await p.ev(top % href)) < 12, await p.settle("document.querySelector('#f31HelpToc [aria-current]').getAttribute('href')", href), await p.ev('location.hash')], [True, href, ''])
    await p.press('#f31HelpFind')
    await p.type('saddle')
    hits = "[...document.querySelectorAll('#f31HelpHits a')].map((a) => a.querySelector('mark') ? a.querySelector('mark').textContent.toLowerCase() : a.textContent)"
    got = await p.until(hits)
    c.check('a word: the places that have it, marked', [len(got) > 1, 'saddle' in got[-1], await p.shown('#f31HelpToc'), re.fullmatch(r'\d+ places?\.', await p.text('#f31HelpSaid')) is not None], [True, True, False, True])
    c.check('marked in the text as well', await p.ev("CSS.highlights.has('f31-found') && CSS.highlights.get('f31-found').size > 0"))
    await p.key('Enter')
    c.check('Enter goes to the first', [await p.ev("[...document.querySelectorAll('#f31HelpHits a')].findIndex((a) => a.getAttribute('aria-current') === 'true')"), await p.ev("CSS.highlights.get('f31-found-here').size > 0"), await p.ev(FOCUS)], [0, True, 'f31HelpFind'])
    await p.key('Enter')
    await p.key('Enter', SHIFT)
    await p.key('Enter', SHIFT)
    c.check('and on, and back round to the last', await p.ev("[...document.querySelectorAll('#f31HelpHits a')].findIndex((a) => a.getAttribute('aria-current') === 'true')"), len(got) - 1)
    await p.key('Escape')
    c.check('Escape empties it', [await p.value('#f31HelpFind'), await p.shown('#f31HelpToc'), await p.ev("CSS.highlights.has('f31-found')")], ['', True, False])
    for typed, said in (('x', 'Two letters or more are looked for.'), ('hippopotamus', 'No place in the Help has this.'), ('saddle hippopotamus', 'No place in the Help has all of these.')):
        await p.fill('#f31HelpFind', typed)
        c.check(f'“{typed}”', await p.settle("document.getElementById('f31HelpSaid').textContent", said), said)
    # from the (i)
    await p.show('release')
    await p.press('.f31-side [data-info="sec:matrix"]')
    title = await p.until("document.querySelector('.info-panel-title') && document.querySelector('.info-panel-title').textContent")
    c.check('an (i) says what a thing is', bool(title))
    more = await p.ev("F31.TOPICS['sec:matrix'].more.id")
    await p.settle("(() => { const b = document.querySelector('.info-panel').getBoundingClientRect(); return b.right <= innerWidth + 1; })()")
    await p.press('.info-panel-more')
    c.check('and leads to where the Help says more', [await p.state('tab'), abs(await p.ev(top % f'#{more}')) < 14, await p.shown('.info-panel')], ['help', True, False])
    inside = await p.ev("(() => { const a = [...document.querySelectorAll('#f31HelpText a[href^=\"#\"]')]; return a.map((x) => x.getAttribute('href')); })()")
    if inside:
        await p.press(f'#f31HelpText a[href="{inside[0]}"]')
        c.check('a link inside the Help goes there', abs(await p.ev(top % inside[0])) < 14)
    # nothing in the text of the page's own past, or of FARF31's code
    text = await p.text('#f31HelpText')
    c.check('the Help tells of the page as it is', re.findall(r'\b(?:used to|no longer|previously|formerly|in earlier versions|was changed)\b', text), [])


# --- sizes ------------------------------------------------------------------------------------------------------------

# What is wider than its place on the tab that is open, or ''.
TOO_WIDE = ("(() => { const out = []; if (document.documentElement.scrollWidth > innerWidth) out.push('the page is ' + document.documentElement.scrollWidth);"
            " for (const e of document.querySelectorAll('.f31-pane:not([hidden]), .f31-side-scroll, .f31-toolbar, .f31-setup, .f31-foot-row')) if (e.getClientRects().length && e.scrollWidth > e.clientWidth + 1) out.push((e.id || e.className) + ' ' + e.scrollWidth + ' in ' + e.clientWidth);"
            " return out.join(', '); })()")
# how many things in the open tab one more layout moves: Safari counts a scroll bar that has just come under a table a layout late
MOVES = """(async () => { await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
  const pane = document.querySelector('.f31-pane:not([hidden])'), tops = () => [...pane.querySelectorAll('*')].map((e) => e.getBoundingClientRect().top), was = tops();
  const boxes = [...pane.querySelectorAll('.f31-table-wrap, .f31-nuc')];
  for (const px of ['1px', '']) { for (const e of boxes) e.style.paddingBottom = px; void pane.offsetHeight; }
  return tops().filter((t, q) => Math.abs(t - was[q]) > 1).length; })()"""
# after each drawing of a chart, before anybody can see it: how far the chart ends from where its place does, the most of
# them, and how many were drawn
FOOT = """{ window.__foot = { most: 0, drawn: 0 };
  new MutationObserver((all) => { for (const box of new Set(all.map((m) => m.target.closest && m.target.closest('.f31-chart')))) {
    const svg = box && box.offsetParent && box.querySelector('.main-svg');
    if (!svg) continue;
    const d = svg.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom, f = window.__foot;
    f.drawn += 1;
    if (Math.abs(d) > Math.abs(f.most)) f.most = d;
  } }).observe(document, { subtree: true, childList: true, attributes: true }); }"""
ALL = ('settings', 'input', 'release', 'responses', 'table', 'compare', 'vary', 'summary', 'help')


@part
async def phone(p, c):
    """On a phone: nothing wider than the screen, fields large enough not to be enlarged, a finger instead of a mouse."""
    await p.open(width=390, height=844)
    c.check('the settings are a tab, and the release is what is seen first', [await p.shown('#f31Tabs [data-tab="settings"]'), await p.shown('#f31Side'), await p.shown('#f31ChartRelease')], [True, False, True])
    await p.press('#f31Pane-release [data-on-click="f31:keep"]')
    await p.fill('#f31ReadAt', '1e5', 'Enter')
    wide, small = {}, {}
    for tab in ALL:
        await p.show(tab)
        if tab == 'vary':
            for kind in ('range', 'each', 'random', 'table'):
                await p.press(f'#f31VarKind [data-kind="{kind}"]')
                if kind == 'random':
                    await p.choose('.f31-draw select:nth-of-type(2)', 'triangular')
                if kind == 'table':
                    await p.write('#f31TubesText', 'name\ttw (a)\tF (a/m)\tweight\nhole 1\t35\t4.1e4\t1\nhole 2\t120\t3.8e5\t1')
                wide[f'{tab} {kind}'] = await p.ev(TOO_WIDE)
            await study(p)
        wide[tab] = await p.ev(TOO_WIDE)
        small[tab] = await p.ev("[...document.querySelectorAll('.f31 :is(input[type=text], input[type=search], select, textarea)')].filter((e) => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id || e.outerHTML.slice(0, 60))")
    c.check('no tab is wider than the screen', {k: v for k, v in wide.items() if v}, {})
    await p.size(320, 640)
    wide = {}
    for tab in ALL:
        await p.show(tab)
        for kind in ('range', 'each', 'random', 'table') if tab == 'vary' else ('',):
            if kind:
                await p.press(f'#f31VarKind [data-kind="{kind}"]')
            wide[f'{tab} {kind}'] = await p.settle(TOO_WIDE, '', 3)
    c.check('nor than that of the narrowest phone', {k: v for k, v in wide.items() if v}, {})
    await p.size(390, 844)
    c.check('no field has letters so small that the phone enlarges the page', {k: v for k, v in small.items() if v}, {})
    await p.tap('#f31Tabs [data-tab="settings"]')
    await p.need("document.querySelector('.f31').dataset.tab", 'settings')
    foot = await p.ev("(() => { const r = document.getElementById('f31Run').getBoundingClientRect(), f = document.querySelector('footer').getBoundingClientRect(); return [r.height > 0, r.bottom <= f.top + 1, r.top > 300]; })()")
    c.check('Run stands at the foot of the settings', foot, [True, True, True])
    await p.tap('#f31Tw')
    await p.ev('document.activeElement.select()')
    await p.type('130')
    await p.tap('#f31Run')
    c.check('a number typed, and Run touched', [await p.done(), await p.state('result.input.params.tw')], [True, 130])
    await p.tap('#f31Tab-release')
    await p.need("document.querySelector('.f31').dataset.tab", 'release')
    if not p.browser.webkit:   # to which there is no finger
        c.check('a finger on the chart moves the page, not the zoom', await p.ev(f'{BOX}.layout.dragmode'), False)
    await p.tap('[data-menu="release"] .f31-menu-btn')
    c.check('a menu lies within the screen', await p.settle("(() => { const m = document.querySelector('.f31-menu:popover-open'); if (!m || m.style.visibility) return false; const r = m.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })()"))
    await p.key('Escape')
    await p.tap('#f31Tab-help')
    await p.need("document.querySelector('.f31').dataset.tab", 'help')
    c.check('the Help\'s sections are listed when asked for', [await p.shown('#f31HelpToc a'), await p.shown('#f31HelpList')], [False, True])
    await p.tap('#f31HelpList')
    c.check('here', await p.settle("document.querySelector('#f31HelpToc a').getClientRects().length > 0"))
    await p.tap('#f31HelpToc a:nth-child(5)')
    c.check('and put away when one is chosen', await p.settle("document.querySelector('#f31HelpToc a').getClientRects().length", 0), 0)
    await p.size(844, 390)
    left = {}
    for tab in ALL[1:]:
        await p.show(tab)
        got = await p.settle(TOO_WIDE, '', 3)   # the charts follow a turn of the phone after a moment
        if got:
            left[tab] = got
    c.check('nor on its side', left, {})


@part
async def widths(p, c):
    """Windows of other sizes, and the handle between the settings and the work area."""
    await p.open(width=1280, height=800)
    side = "Math.round(document.getElementById('f31Side').getBoundingClientRect().width)"
    x, y = await p.ev("(() => { const r = document.getElementById('f31Resize').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 200]; })()")
    c.check('the settings are 340 wide to begin with', await p.ev(side), 340)
    await p.drag(x, y, x + 80, y)
    c.check('wider by the handle', [await p.ev(side), await p.ev("document.getElementById('f31Resize').getAttribute('aria-valuenow')")], [420, '420'])
    await p.key('ArrowLeft')
    c.check('narrower by the keys', await p.ev(side), 404)
    await p.goto()
    c.check('kept with the page', await p.ev(side), 404)
    x = await p.ev("(() => { const r = document.getElementById('f31Resize').getBoundingClientRect(); return r.left + r.width / 2; })()")
    await p.drag(x, y, 5, y)
    c.check('never narrower than what is in them needs', await p.ev(side), 260)
    x = await p.ev("(() => { const r = document.getElementById('f31Resize').getBoundingClientRect(); return r.left + r.width / 2; })()")
    await p.double(x, y)
    c.check('a double-click gives the usual width', await p.settle(side, 340), 340)
    await p.mouse('mouseMoved', x + 80, y)
    await p.mouse('mousePressed', x + 80, y, button='right', buttons=2, clickCount=1)
    await p.mouse('mouseMoved', x + 200, y, button='right', buttons=2)
    await p.mouse('mouseReleased', x + 200, y, button='right', clickCount=1)
    c.check('the other button of the mouse does nothing', await p.ev(side), 340)
    c.check('a finger on it does not scroll the page', await p.ev("getComputedStyle(document.getElementById('f31Resize')).touchAction"), 'none')
    await p.press('[data-on-click="f31:keep"]')
    await p.fill('#f31Tw', '111', 'Tab')
    await p.done()
    wide, late = {}, {}
    for w, h in ((761, 900), (900, 700), (1024, 768), (1500, 950), (2300, 1200)):
        await p.size(w, h)
        for tab in ALL[1:]:
            await p.show(tab)
            got = await p.settle(TOO_WIDE, '', 3)   # the charts follow the window after a moment
            if got:
                wide[f'{tab} at {w}'] = got
            if w < 1100:
                got = await p.ev(MOVES)
                if got:
                    late[f'{tab} at {w}'] = got
    c.check('no tab is wider than its place in a window of any width', wide, {})
    c.check('nothing in a tab is still to move once it is drawn', late, {})
    await p.show('release')
    await p.size(1500, 950)
    c.check('a chart fills its place when the window changes', await p.settle(f"Math.abs({BOX}.clientWidth - {BOX}.querySelector('.main-svg').getBoundingClientRect().width) < 1.5 && Math.abs({BOX}.clientHeight - {BOX}.querySelector('.main-svg').getBoundingClientRect().height) < 1.5"))


@part
async def place(p, c):
    """A chart ends where its place does from the moment it is drawn, whatever has come under it or gone from there: it lies over nothing, and leaves no gap."""
    async def off():
        """How far the charts drawn since the last time were off, or that there were none."""
        return await p.ev("(() => { const f = window.__foot, got = f.drawn ? Math.round(f.most) : 'none was drawn'; f.most = f.drawn = 0; return got; })()")

    async def high(id_='f31ChartRelease'):
        return await p.ev(f"document.getElementById('{id_}').clientHeight")
    await p.open(before=FOOT)
    c.check('as the page opens', await off(), 0)
    c.check('with the table under it', await p.ev(f"(() => {{ const t = document.querySelector('#f31Figures table').getBoundingClientRect(), s = {BOX}.querySelector('.main-svg').getBoundingClientRect(); return t.height > 100 && t.top >= s.bottom - 0.5; }})()"))
    four = await high()
    await p.choose('#f31Example', 'single')
    await p.done()
    one_ = await high()
    c.check('a table of fewer lines leaves it more room, which it takes at once', [await off(), one_ > four + 60], [0, True])
    await p.choose('#f31Example', 'u')
    await p.done()
    c.check('one of more lines leaves it less', [await off(), await high() < one_ - 60], [0, True])
    # Safari counts the scroll bar under a table wider than its tab a layout late, and only then is the place what it will be
    await p.size(900, 1000)
    whole = f"Math.abs({BOX}.querySelector('.main-svg').getBoundingClientRect().bottom - {BOX}.getBoundingClientRect().bottom) < 1 && Math.abs({BOX}.querySelector('.main-svg').getBoundingClientRect().width - {BOX}.clientWidth) < 1.5"
    seen = []
    for example, at in (('np', '1e5'), ('single', '1e5'), ('np', '1e5'), ('single', '')):
        await p.write('#f31ReadAt', at)
        await p.settle(whole)
        await off()
        await p.choose('#f31Example', example)
        await p.done()
        seen.append([await p.ev("(() => { const e = document.querySelector('#f31Figures .f31-table-wrap'); return e.scrollWidth > e.clientWidth; })()"), await off()])
    c.check('in a narrow window too, where the table has a scroll bar under it, or none', seen, [[True, 0], [True, 0], [True, 0], [False, 0]])
    await p.size(1500, 950)
    await p.choose('#f31Example', 'u')
    await p.done()
    await p.settle(whole)
    out = (await p.saved(p.menu('release', 'out.ts')))[0][2]
    was = await high()
    await off()
    await p.drop([temp('out.ts', out)])
    await p.need("document.getElementById('f31RefNote').children.length", 1)
    c.check('a file, and what is said of it under the table', [await off(), await high() < was - 10], [0, True])
    await p.show('responses')
    c.check('the unit responses, seen for the first time', await off(), 0)
    out, was = (await p.saved(p.menu('responses', 'out.response')))[0][2], await high('f31ChartResp')
    await off()
    await p.drop([temp('out.response', out)])
    await p.need("document.getElementById('f31RespNote').children.length", 1)
    c.check('and with a file held against them', [await off(), await high('f31ChartResp') < was - 10], [0, True])
    await p.show('compare')
    await p.press('#f31CmpKeep')
    c.check('Compare, once there is something to compare', await off(), 0)
    await p.show('vary')
    await p.press('#f31VarKind [data-kind="each"]')
    await study(p)
    was = await high('f31ChartVaryA')
    c.check('a chart with a bar for each input', await off(), 0)
    for n in (1, 2, 3):
        await p.press(f'#f31VarSetup .f31-ticks label:nth-child({n})')
    await study(p)
    c.check('and with three of them left out', [await off(), await high('f31ChartVaryA') < was - 60], [0, True])


@part
async def still(p, c):
    """Compare: its chart has all the height that is left, and nothing in the list under it moves away from under a press."""
    where = """(() => { const at = (id) => document.getElementById(id).getBoundingClientRect(), pane = document.getElementById('f31Pane-compare'), list = at('f31CmpList');
      return { list: Math.round(list.top + pane.scrollTop), high: Math.round(Math.max(at('f31ChartCompare').height, at('f31ChartCompareEmpty').height)),
        free: Math.round(pane.getBoundingClientRect().bottom - Math.max(list.bottom, at('f31CmpDiff').bottom)), more: pane.scrollHeight - pane.clientHeight, rows: document.querySelectorAll('#f31CmpDiff tbody tr').length }; })()"""
    tick = '#f31CmpList tbody tr:nth-child(%d) input[type="checkbox"]'

    async def now(*what):
        got = await p.ev(where)
        return [got[k] for k in what]

    async def fits():
        """The 14 px that every tab has under what is in it, and nothing to scroll: the chart follows a window after a moment."""
        return await p.settle(f'(() => {{ const w = {where}; return [w.free, w.more]; }})()', [14, 0], 5)
    await p.open(before=FOOT)
    keep = '#f31Pane-release [data-on-click="f31:keep"]'
    await p.press(keep)
    await p.write('#f31Tw', '200')
    await p.done()
    await p.press(keep)
    await p.write('#f31Tw', '100')
    await p.write('#f31Pe', '40')
    await p.done()
    await p.press(keep)
    await p.show('compare')
    [high, top, rows] = await now('high', 'list', 'rows')
    c.check('the chart takes what the list, and what differs, leave', [await fits(), high > 400, rows], [[14, 0], True, 3])
    await p.size(1500, 1300)
    c.check('and more of it in a higher window', [await fits(), (await now('high'))[0] - high], [[14, 0], 350])
    await p.size(1280, 640)
    low = f"(() => {{ document.getElementById('f31Pane-compare').scrollTop = 9999; const w = {where}; return [w.high, w.free, w.more > 100]; }})()"
    c.check('in a low one it has its least height, and the tab scrolls, to the same 14 px under it all', await p.settle(low, [330, 14, True], 5), [330, 14, True])
    await p.size(1500, 950)
    c.check('and back', [await fits(), await now('high', 'list')], [[14, 0], [high, top]])

    # the mouse in the list
    seen = []
    for n in (3, 2, 4, 1):
        await p.press(tick % n)
        seen.append(await now('list', 'rows'))
    c.check('runs that are no longer ticked: less is said under the list, and it stays', seen, [[top, 1], [top, 0], [top, 0], [top, 0]])
    c.check('with nothing ticked too: the words stand in the place of the chart', [await p.shown('#f31ChartCompare'), await p.shown('#f31ChartCompareEmpty'), await now('high')], [False, True, [high]])
    for n in (1, 4, 2):
        await p.press(tick % n)
    c.check('ticked again', await now('list', 'high', 'rows'), [top, high, 1])
    await p.ev('window.__foot.most = window.__foot.drawn = 0')
    x, y = await p.at(tick % 1)
    await p.mouse('mouseMoved', x + 60, y - 200)
    c.check('the mouse away from there: the chart takes the room at once', [await fits(), (await now('high'))[0] > high, await p.ev('[window.__foot.drawn > 0, Math.round(window.__foot.most)]')], [[14, 0], True, [True, 0]])
    await p.press(tick % 3)
    was = await now('list')
    await p.press('#f31CmpList tbody tr:nth-child(3) .f31-row-tools .f31-icon')
    c.check('one taken out: the list stays, and those under it move up', [await now('list'), await p.ev("[...document.querySelectorAll('#f31CmpList .f31-rename')].map((e) => e.value)"), (await now('free'))[0] > 40], [was, ['example4', 'tw 100 a, Pe 40'], True])
    await p.press('#f31Message .f31-btn')
    c.check('and back', [await fits(), await now('high')], [[14, 0], [high]])

    # the keyboard, and what comes of its own accord
    await p.ev(f"document.querySelector({json.dumps(tick % 3)}).focus()")
    await p.key(' ')
    c.check('ticked by a key', await now('list', 'rows'), [top, 1])
    await p.size(1500, 1000)
    c.check('until the window is another', await fits(), [14, 0])
    await p.key(' ')
    c.check('or something else is drawn', [await now('rows', 'free'), await p.choose('#f31CmpUnits', 'bq'), await fits()], [[3, -38], None, [14, 0]])
    await p.size(1500, 950)
    c.check('and back again', [await fits(), await now('list')], [[14, 0], [top]])
    await p.press('#f31X0')
    await p.ev('document.activeElement.select()')
    await p.type('0.5')
    x, y = await p.at(tick % 3)
    await p.mouse('mouseMoved', x, y)
    await p.mouse('mousePressed', x, y, button='left', buttons=1, clickCount=1)
    await p.done()
    got = await now('list', 'rows')
    await p.mouse('mouseReleased', x, y, button='left', clickCount=1)
    c.check('a run that comes in the middle of a press takes nothing away from under it', [got, await p.state('kept.map((r) => r.hidden)')], [[top, 4], [False, True, False]])
    c.check('and paper has a height of its own', await p.ev(f"(() => {{ dispatchEvent(new Event('beforeprint')); const h = {where}.high; dispatchEvent(new Event('afterprint')); return h; }})()"), 460)
    await p.size(800, 1300)
    await fits()
    await p.ev('window.__foot.most = window.__foot.drawn = 0')
    await p.choose('#f31CmpUnits', 'mol')
    c.check('a list wider than the tab has a scroll bar under it, for which there is room', [await p.ev("(() => { const e = document.querySelector('#f31CmpList .f31-table-wrap'); return e.scrollWidth > e.clientWidth; })()"), await p.ev('[window.__foot.drawn > 0, Math.round(window.__foot.most)]'), await fits()], [True, [True, 0], [14, 0]])
    # the list gone with its last run, the mouse in it, and there again
    await p.size(1500, 950)
    await fits()
    for _ in range(3):
        await p.press('#f31CmpList tbody tr:nth-child(2) .f31-row-tools .f31-icon')
    gone = [await p.shown('#f31CmpAll'), await p.shown('#f31CmpNone')]
    await p.press('#f31CmpNone [data-on-click="f31:keep"]')
    c.check('the last one taken out, and one kept again', [gone, await fits(), (await now('high'))[0] > high], [[False, True], [14, 0], True])


@part
async def words(p, c):
    """Release and Unit responses with nothing to draw: the words stand in the whole place of the chart, and the ticks under it where they were."""
    where = """(() => { const pane = document.querySelector('.f31-pane:not([hidden])'), release = pane.dataset.pane === 'release', at = (e) => e.getBoundingClientRect();
      const box = document.getElementById(release ? 'f31ChartRelease' : 'f31ChartResp'), said = document.getElementById(`${box.id}Empty`), list = at(document.getElementById(release ? 'f31Figures' : 'f31Pairs'));
      return { list: Math.round(list.top + pane.scrollTop), high: Math.round(at(box.hidden ? said : box).height), says: box.hidden ? said.firstChild.textContent.trim() : '', more: pane.scrollHeight - pane.clientHeight }; })()"""
    ticks = {'release': '#f31Figures tbody tr:nth-child(%d) input', 'responses': '#f31Pairs label:nth-child(%d) input'}
    none = {'release': 'No nuclide is ticked in the table below.', 'responses': 'The responses ticked are all zero, or none is ticked.'}

    async def each(tab):
        """Every tick taken away and put back: where the list was, and how high the place over it, at each; and what was said with none."""
        n, seen, says = await p.ev(f"document.querySelectorAll({json.dumps(ticks[tab].replace(':nth-child(%d)', ''))}).length"), [], ''
        was = await p.ev(where)
        for _ in range(2):
            for q in range(1, n + 1):
                await p.press(ticks[tab] % q)
                seen.append(await p.ev(where))
            says = says or seen[-1]['says']
        return [n, [[s['list'] - was['list'], s['high'] - was['high']] for s in seen if [s['list'], s['high']] != [was['list'], was['high']]], says, seen[-1]['says']]
    # before there is a run, on a phone on its side: nothing but the words
    await p.open(width=844, height=390, before='window.__hold = true;', ready="document.querySelector('.f31').dataset.tab !== undefined")
    alone = []
    for tab in ('release', 'responses'):
        await p.show(tab)
        got = await p.ev(where)
        alone.append([got['says'], got['more']])
    c.check('before a run the words are all there is: nothing to scroll to', alone, [['Run the model to draw the release from the stream tube.', 0], ['Run the model to draw the unit response functions.', 0]])
    await p.press('#f31Stop')
    await p.ev('window.__hold = false; 0')
    await p.press('#f31Run')
    await p.done()
    for tab, n in (('responses', 10), ('release', 4)):
        await p.show(tab)
        got = await p.ev(where)
        c.check(f'{tab}, on a phone on its side: the chart at its least height, and the tab scrolls', [got['high'], got['more'] > 50], [330, True])
        c.check('no tick moves another away from under the finger, the last one neither', await each(tab), [n, [], none[tab], ''])
    for w, h in ((390, 844), (1500, 950)):
        await p.size(w, h)
        for tab, n in (('release', 4), ('responses', 10)):
            await p.show(tab)
            await p.settle(f'{where}.more', 0, 5)   # the chart follows a window after a moment
            c.check(f'{tab}, in a window of {w} x {h}', await each(tab), [n, [], none[tab], ''])
    x, y = await p.at('#f31PairsTools [data-to="none"]')
    was = await p.ev(where)
    await p.press_at(x, y)
    c.check('None: the button is still under the mouse', [await p.ev(where), await p.ev(f"document.elementFromPoint({x}, {y}).dataset.to")], [{**was, 'says': none['responses']}, 'none'])
    await p.press('#f31PairsTools [data-to="all"]')
    c.check('and All', await p.ev(where), was)
    await p.show('release')
    was = await p.ev(where)
    await p.choose('#f31Units', 'sv')
    c.check('a unit that no nuclide has a factor for', await p.ev(where), {**was, 'says': 'No nuclide of the case has a factor (Sv/Bq).'})
    paper = await p.ev("(() => { dispatchEvent(new Event('beforeprint')); const h = document.getElementById('f31ChartReleaseEmpty').getBoundingClientRect().height; dispatchEvent(new Event('afterprint')); return h; })()")
    c.check('on paper the words take no more room than they need', 0 < paper < 120)
    await p.press('#f31ChartReleaseEmpty button')
    await p.need("document.querySelector('.f31').dataset.tab", 'input')


@part
async def notes(p, c):
    """Release and Unit responses: a tick changes of which lines it is said that they lie below the chart, and moves nothing: what was pressed is still under the mouse, and has the keyboard."""
    lists = {'release': ('f31ChartRelease', '#f31Figures tbody tr'), 'responses': ('f31ChartResp', '#f31Pairs label')}

    async def look(tab):
        """Where every tick stands and how high the chart is; which lines are said to be below it, and whether they are."""
        box, rows = lists[tab]
        return await p.ev("""(() => { const box = document.getElementById('%s'), rows = [...document.querySelectorAll('%s')], pane = box.closest('.f31-pane'), half = (x) => Math.round(2 * x) / 2;
          const says = rows.filter((r) => r.querySelector('small').textContent === ' (below the chart)').map((r) => r.querySelector('span > small').parentElement.firstChild.data), low = box.hidden ? 0 : 10 ** box.layout.yaxis.range[0];
          const lies = box.hidden ? [] : box.data.filter((t) => Math.max(...t.y) < low).map((t) => t.name);
          return { at: rows.map((r) => { const b = r.querySelector('input').getBoundingClientRect(); return [half(b.left), half(b.top + pane.scrollTop)]; }), high: pane.scrollHeight, says, right: JSON.stringify(says.slice().sort()) === JSON.stringify(lies.sort()) }; })()""" % (box, rows))

    async def pressed(tab, which):
        """These ticks, one after another: whether anything moved, whether what was said was right each time, and how many different things were said."""
        was, moved, wrong, said = await look(tab), [], [], set()
        for q in which:
            await p.press(f'{lists[tab][1]}:nth-child({q}) input')
            now = await look(tab)
            said.add(tuple(now['says']))
            if [now['at'], now['high']] != [was['at'], was['high']]:
                moved.append(q)
            if not now['right']:
                wrong.append([q, now['says']])
        return [moved, wrong, len(said)]
    twice = lambda n: 2 * list(range(1, n + 1))
    await p.open(width=1280, height=720)
    await p.show('responses')
    c.check('a window in which the notes make a row more or less', await pressed('responses', twice(10)), [[], [], 2])
    await p.size(900, 1000)
    await p.show('release')
    await p.need("(() => { const e = document.querySelector('#f31Figures .f31-table-wrap'); return e.scrollWidth > e.clientWidth; })()")
    await p.settle(f"Math.abs({BOX}.querySelector('.main-svg').getBoundingClientRect().height - {BOX}.clientHeight) < 1.5")
    c.check('one in which the table is wider than the tab with them, and has a scroll bar', await pressed('release', twice(4)), [[], [], 2])
    for tab in lists:
        await p.show(tab)
        first = f"document.querySelector('{lists[tab][1]} input')"
        await p.ev(f'{first}.focus()')
        got = []
        for _ in range(2):
            await p.key(' ')
            got.append(await p.ev(f'[document.activeElement === {first}, {first}.checked]'))
        c.check(f'{tab}: the keyboard stays where it was, though a note goes and comes', got, [[True, False], [True, True]])
    # as it was left
    await p.show('release')
    was = (await look('release'))['at']
    await p.press(f"{lists['release'][1]}:nth-child(1) input")
    await p.goto()
    got = await look('release')
    c.check('opened again with that line not ticked: nothing is said of it, and there is room for it', [got['at'], got['says']], [was, []])
    c.check('but none on paper, where nothing is pressed', await p.ev("(() => { const s = document.querySelector('#f31Figures small'), wide = () => Math.round(s.getBoundingClientRect().width); const was = wide(); dispatchEvent(new Event('beforeprint')); const got = [was > 60, wide()]; dispatchEvent(new Event('afterprint')); return got; })()"), [True, 0])
    # a chain of seven, whose notes take ticks to other rows
    await p.size(1280, 720)
    await p.choose('#f31Preset', '4n0')
    await p.done()
    await p.show('responses')
    c.check('twelve of 28 responses lie below the chart', [len(await p.ev("[...document.querySelectorAll('#f31Pairs label')].map((l) => 0)")), len((await look('responses'))['says'])], [28, 12])
    moved, wrong, said = await pressed('responses', [1, 8, 5, 14, 19, 23, 26, 28, 12, 7, 5, 8, 1, 2, 9, 15, 20, 24])
    c.check('any of them ticked or not, in any order', [moved, wrong, said > 5], [[], [], True])
    c.check('there is room at those twelve only, and words that are not said now are not seen', await p.ev("""(() => { const all = [...document.querySelectorAll('#f31Pairs small')], quiet = all.filter((e) => e.dataset.room && !e.textContent);
      return [all.filter((e) => e.dataset.room).length, quiet.length > 0, quiet.every((e) => getComputedStyle(e, '::after').visibility === 'hidden')]; })()"""), [12, True, True])


@part
async def paper(p, c):
    """Every tab on paper, from the dark theme too: light colours, and the page as it was afterwards."""
    # the charts as the paper has left them, seen before the page draws them for the screen again: where the titles of the
    # axes stand, the lower one as a part of the height
    await p.open(theme='dark', before="""{ window.__left = []; window.addEventListener('afterprint', () => { for (const b of document.querySelectorAll('.js-plotly-plot')) {
      const x = b.querySelector('.xtitle'), y = b.querySelector('.ytitle');
      if (b.getClientRects().length) window.__left.push([b.id, x && x.getAttribute('y') / b.querySelector('.main-svg').getAttribute('height'), y && Number(y.getAttribute('x'))]); } }); }""")
    if p.browser.webkit:
        c.note('no paper is looked at: this engine prints none')
        return
    # what is seen as the browser lays the paper out: the theme, and the charts whose letters are not in its colour
    await p.ev("window.__paper = []; window.addEventListener('beforeprint', () => { const ink = getComputedStyle(document.body).getPropertyValue('--text-primary').trim(), seen = [...document.querySelectorAll('.js-plotly-plot')].filter((b) => b.getClientRects().length);"
               " window.__paper.push([document.documentElement.getAttribute('data-theme'), seen.length, seen.filter((b) => b.layout.font.color !== ink).map((b) => b.id).join(), Math.max(0, ...seen.map((b) => b._fullLayout.width)), seen.every((b) => Math.abs(b._fullLayout.height - b.clientHeight) < 2)]); }); 0")
    before, wide = await p.ev(f'{BOX}.layout.font.color'), await p.ev(f'{BOX}._fullLayout.width')
    pages = {}
    for tab in ALL[1:]:
        await p.show(tab)
        if tab == 'vary':
            await study(p)
        data, pages[tab] = await p.printed()
        if len(data) < 5000:
            c.check(f'{tab} on paper has something on it', len(data))
    c.check('each tab has its pages', [k for k, n in pages.items() if not n], [])
    c.note('pages: ' + ', '.join(f'{k} {n}' for k, n in pages.items()))
    seen = await p.ev('window.__paper')
    c.check('in the light theme\'s colours, the charts too', [len(seen), {q[0] for q in seen}, {q[2] for q in seen}, sum(q[1] for q in seen) >= 4], [len(pages), {'light'}, {''}, True])
    c.check('and no chart wider than the paper, or higher than its place', [max(q[3] for q in seen) <= 680, all(q[4] for q in seen)], [True, True])
    left = await p.ev('window.__left')
    c.check('the titles of their axes under them and beside them, to the end', [len(left) >= 4, [q for q in left if not (q[1] is None or 0.75 < q[1] < 1) or not (q[2] is None or 0 < q[2] < 40)]], [True, []])
    await p.show('release')
    c.check('which has its own width again', await p.settle(f'Math.abs({BOX}._fullLayout.width - {wide}) < 20', True))
    c.check('and dark again afterwards', [await p.ev("document.documentElement.getAttribute('data-theme')"), await p.settle(f'{BOX}.layout.font.color', before)], ['dark', before])
    await p.show('summary')
    await p.menu('summary', 'Print…')
    c.check('the Summary is printed with the chart over it', [await p.settle('window.__printed', 1), await p.ev("(() => { const i = document.querySelector('#f31PaperChart img'); return !!i && i.naturalWidth > 500; })()"), await p.shown('#f31PaperChart')], [1, True, False])
    _, n = await p.printed()
    c.check('which takes a page or two', 1 <= n <= 3)


# --- against others ---------------------------------------------------------------------------------------------------

@part
async def tail(p, c):
    """A sharp front with a long slow tail, a step for an input: it gives its release, and holds to its mass balance."""
    case = json.load(open(os.path.join(HERE, 'ref', 'mpmath-ref.json')))['cases']['tail-30-1']['input']
    await p.open()
    await p.drop([temp('tail.json', json.dumps({'app': 'kvot-farf31', 'casename': 'tail', 'diffusivity': 'SINGLE', 'params': dict(case['params'], de=case['nuclides'][0]['de'], rho=2700), 'nuclides': case['nuclides'], 'series': case['series'], 'settings': {}}))])
    await p.need("F31Page.getState().kase.casename", 'tail')
    c.check('the case runs, and gives its release, not zeros (a peak near 1 mol/a)', [await p.done(), 0.99 < await p.ev("Math.max(...F31Page.getState().result.out[0])") < 1.0001], [True, True])
    c.check('without a warning', 'warn' in await p.ev("document.getElementById('f31Status').className"), False)
    await p.show('summary')
    row = await p.ev("""(() => { const t = [...document.querySelectorAll('#f31Summary table')].find((x) => [...x.querySelectorAll('thead th')].some((h) => h.textContent === 'by the last time'));
      const h = [...t.querySelectorAll('thead th')].map((x) => x.textContent), r = t.querySelector('tbody tr'); return [r.children[h.indexOf('by the last time')].textContent, r.children[h.indexOf('integral')].textContent, r.className]; })()""")
    c.check('what leaves by the last time is the integral', [row[0] == row[1], row[2]], [True, ''])
    c.check('and no response is said to miss', await p.state('result.balance.failed.length'), 0)


@part
async def reference(p, c):
    """FARF31's own cases, where they are at hand ($FARF31_REF): dropped as the program has them, against 40 digits and its out.ts."""
    if not os.path.exists(os.path.join(REF, 'chain', 'in.dat')):
        c.note(f'no reference cases in {REF}: skipped')
        return
    await p.open()
    await p.drop([os.path.join(REF, 'chain', f) for f in ('in.dat', 'in.par', 'in.ts')])
    c.check('the chain case runs', [await p.settle("F31Page.getState().files.length", 3), await p.done(), await p.state('kase.nuclides.length')], [3, True, 4])
    worst, names = 0, await p.state('result.names')
    for nuclide, values in json.load(open(os.path.join(HERE, 'ref', 'mpmath-ref.json')))['cases']['chain']['outputs'].items():
        top = max(v for _, v in values)
        if top <= 0:
            continue
        got = await p.ev(f'{json.dumps([t for t, _ in values])}.map((t) => F31Page.outputAt({names.index(nuclide)}, t))')
        worst = max([worst] + [abs(g / v - 1) for g, (_, v) in zip(got, values) if v > 1e-6 * top])
    c.note(f'the page against the 40-digit solution at FARF31\'s times: {worst:.1e}')
    c.check('it is the 40-digit solution at the program\'s own times', worst < 2e-8)
    if not os.path.exists(os.path.join(REF, 'chain-dense', 'out.ts')):
        return
    await p.drop([os.path.join(REF, 'chain-dense', f) for f in ('in.dat', 'in.par', 'in.ts', 'out.ts')])
    c.check('a case with its out.ts, dropped together: run, and compared', [await p.settle("F31Page.getState().refs.length", 1), await p.done(), await p.settle("(F31Page.getState().refs[0].comparison || []).length", 4), await p.ev("document.querySelectorAll('#f31RefNote li').length")], [1, True, 4, 1])
    off = await p.ev("(() => { const s = F31Page.getState(), d = s.refs[0].data; let w = 0; s.result.names.forEach((n, i) => { const pts = d[n.toUpperCase()] || [], top = Math.max(0, ...pts.map((q) => q[1])); for (const [t, v] of pts) if (v > 0.5 * top && top > 0) w = Math.max(w, Math.abs(F31Page.outputAt(i, t) / v - 1)); }); return w; })()")
    c.note(f'against its out.ts, above half of each peak: {off:.1e}')
    c.check('and the same above half of each peak', off < 5e-3)


# --- the small things -------------------------------------------------------------------------------------------------

MENU = "document.querySelector('.f31-menu:popover-open')"
ITEMS = "[...document.querySelectorAll('.f31-menu:popover-open .f31-menu-item')]"
ON = f'{ITEMS}.indexOf(document.activeElement)'
# a menu against its button: how far under it, how far its right edge is from the button's, whether it is within the window
PLACE = "(() => { const m = %s, b = m.previousElementSibling.getBoundingClientRect(), r = m.getBoundingClientRect(); return [Math.round(r.top - b.bottom), Math.round(r.right - b.right), r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, Math.round(b.top - r.bottom)]; })()" % MENU


@part
async def menus(p, c):
    """The menus and the messages: by the keys, the mouse, in small windows, and how they go."""
    await p.open()

    async def drop(which, tab=None):
        """A menu opened by its button."""
        if tab:
            await p.show(tab)
        await p.press(f'[data-menu="{which}"] .f31-menu-btn')
        await p.need(f'!!{MENU} && !{MENU}.style.visibility')

    async def shut():
        return await p.settle(f'!{MENU}')

    await drop('release')
    c.check('a menu has its items, with what each gives', await p.ev(f"{ITEMS}.map((b) => b.querySelector('span').textContent + ((b.querySelector('small') || {{}}).textContent ? ', ' + b.querySelector('small').textContent : ''))"),
            ['CSV, every output time', 'Excel workbook, with the case and the responses', 'out.ts, as FARF31 writes it', 'Picture (PNG)', 'Drawing (SVG)', 'Copy the numbers', 'Decimal commas, in CSV and copies'])
    c.check('and lies under its button, to its right edge', await p.ev(PLACE), [4, 0, True, await p.ev(f'{PLACE}[3]')])
    c.check('the first item has the keyboard', await p.ev(ON), 0)
    for key, want in (('ArrowDown', 1), ('End', 6), ('ArrowDown', 0), ('ArrowUp', 6), ('Home', 0)):
        await p.key(key)
        c.check(f'{key}', await p.ev(ON), want)
    await p.key('Escape')
    c.check('Escape shuts it', [await shut(), await p.ev("document.activeElement.closest('[data-menu]').dataset.menu")], [True, 'release'])
    # a choice
    await drop('release')
    c.check('what is a choice is told apart', await p.ev(f"{ITEMS}.map((b) => b.getAttribute('role') + (b.getAttribute('aria-checked') || ''))"), ['menuitem'] * 6 + ['menuitemcheckboxfalse'])
    for want in ('true', 'false'):
        await p.key('End')
        await p.key(' ')
        c.check(f'chosen by a key: {want}, with the menu open and the keyboard where it was', [await p.settle(f"{ITEMS}[6].getAttribute('aria-checked')", want), await p.ev(ON), await p.state('view.comma')], [want, 6, want == 'true'])
    await p.key('Escape')
    await shut()
    await p.saved(p.menu('release', 'CSV'))
    c.check('an item that does something shuts it', await p.ev(f'!{MENU}'))
    # shut by what is done elsewhere
    await drop('release')
    await p.press('[data-menu="release"] .f31-menu-btn')
    c.check('its own button shuts it', await shut())
    await drop('release')
    x, y = await p.ev(f"(() => {{ const r = {BOX}.querySelector('.nsewdrag').getBoundingClientRect(); return [r.left + 0.2 * r.width, r.top + 0.7 * r.height]; }})()")
    await p.press_at(x, y)
    c.check('and so does a press on the chart', await shut())
    await drop('table', 'table')
    await p.ev("document.getElementById('f31Table').scrollTop = 300")
    await p.ev('new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 30)))')
    c.check('a table scrolled under it leaves it open', [await p.ev("document.getElementById('f31Table').scrollTop > 100"), await p.ev(f'!!{MENU}')], [True, True])
    await p.key('Escape')
    await shut()
    # in small windows
    await p.size(1200, 380)
    await p.ev("document.getElementById('f31SideScroll').scrollTop = 0")
    await drop('input')
    c.check('where there is no room under its button it lies over it', [await p.ev(f'{PLACE}[2]'), await p.ev(f'{PLACE}[3]')], [True, 4])
    await p.ev("document.getElementById('f31SideScroll').scrollTop += 40")
    c.check('the column scrolled, its button gone from there: shut', await shut())
    await p.size(320, 640)
    await drop('release', 'release')
    c.check('on a narrow phone it is within the screen', [await p.ev(f'{PLACE}[2]'), await p.ev(f'Math.round({MENU}.getBoundingClientRect().left)')], [True, 4])
    await p.key('Escape')
    await shut()
    await p.size(1500, 950)
    await drop('release')
    c.check('and beside its button again in a wide window', (await p.ev(PLACE))[:3], [4, 0, True])
    await p.key('Escape')
    await shut()

    # without a result: what cannot be had is off, and the keys pass it over
    await p.fill('#f31Tw', '-1', 'Tab')
    await p.done()
    await drop('release')
    off = f"{ITEMS}.map((b) => (b.disabled ? '-' : '+')).join('')"
    c.check('nothing to give: those items are off', [await p.ev(off), await p.ev(ON)], ['---++-+', 3])
    for key, want in (('ArrowDown', 4), ('ArrowDown', 6), ('ArrowDown', 3), ('ArrowUp', 6), ('Home', 3)):
        await p.key(key)
        c.check(f'{key} passes them over', await p.ev(ON), want)
    await p.key('Escape')
    await shut()
    for which, want in (('responses', '--+++'), ('table', '----+'), ('summary', '+-')):
        await drop(which, which)
        c.check(f'the {which}\'s too', await p.ev(off), want)
        await p.key('Escape')
        await shut()
    await p.show('release')
    await p.press('#f31Undo')
    await p.done()

    # the messages
    await p.ev("window.__said = []; new MutationObserver(() => window.__said.push([performance.now(), document.getElementById('f31Message').textContent])).observe(document.getElementById('f31Message'), { childList: true }); 0")
    await p.press('#f31Pane-release [data-on-click="f31:keep"]')
    c.check('a message, with something to do about it', await p.ev(MESSAGE), 'Kept as “example4”.Compare×')
    await p.press('#f31Tab-table')
    c.check('stays when another tab is opened', await p.ev(MESSAGE) != '')
    await p.press('#f31Tab-compare')
    c.check('and goes when the one it leads to is', await p.settle(MESSAGE, ''), '')
    await p.press('#f31CmpList tbody tr:nth-child(2) .f31-row-tools .f31-icon')
    await p.press('#f31Message .f31-btn')
    c.check('what it offers done, it goes', [await p.state('kept.length'), await p.ev(MESSAGE)], [1, ''])
    await p.press('#f31CmpKeep')
    await p.press('#f31Message .f31-icon')
    c.check('and by its ×', await p.ev(MESSAGE), '')
    await p.menu('compare', 'Copy the numbers')
    await p.need(f"{MESSAGE}.startsWith('Copied')")
    await p.ev('window.__first = performance.now()')
    await p.settle('performance.now() - window.__first > 1500')
    await p.show('table')
    await p.menu('table', 'Copy the table')
    await p.need(MESSAGE, 'Copied: the table.×')
    c.check('by itself after a while', await p.settle(MESSAGE, '', 9), '')
    stood = await p.ev("(() => { const at = window.__said.length - 1; return window.__said[at][0] - window.__said[at - 1][0]; })()")
    c.check('each for its own time, whatever was said before it', 4800 < stood < 7000)


@part
async def copying(p, c):
    """What the page hands out: to a browser that keeps its clipboard, in odd cases, from the dark theme, and from other places."""
    await p.open(theme='dark')
    link = '[data-on-click="f31:copyLink"]'
    await p.ev('window.__clip.refuse = true')
    await p.press(link)
    c.check('a browser that refuses the clipboard is asked in the old way', [(await p.until('window.__clip.old')).split('#')[1][:6], await p.settle(MESSAGE, 'Copied: a link that opens this case.×')], ['case=z', 'Copied: a link that opens this case.×'])
    c.check('and the keyboard is where it was, with nothing left on the page', [await p.ev('document.activeElement.dataset.onClick'), await p.ev("document.querySelectorAll('body > textarea').length")], [None if p.browser.webkit else 'f31:copyLink', 0])   # Safari gives a pressed button no keyboard
    await p.ev('window.__clip.refuseAll = true')
    await p.press(link)
    c.check('one that does not copy at all: it is said', await p.settle(MESSAGE, 'The browser did not let the page copy.×'), 'The browser did not let the page copy.×')
    await p.ev('window.__clip.refuse = window.__clip.refuseAll = false')

    # the files: their kinds and their names
    [(_, kind, data)] = await p.saved(p.menu('release', 'CSV'))
    c.check('a text file says that it is UTF-8, and has no mark at its start', [kind, data[:3] == b'\xef\xbb\xbf', b'# FARF31' in data[:12]], ['text/csv' if p.browser.webkit else 'text/csv;charset=utf-8', False, True])   # Safari's fetch of it leaves the rest out
    await p.menu('release', 'Decimal commas')
    await p.key('Escape')
    [(_, _, data)] = await p.saved(p.menu('release', 'CSV'))
    c.check('one with decimal commas has the mark by which a spreadsheet knows', [data[:3], b'# FARF31' in data[:15]], [b'\xef\xbb\xbf', True])
    await p.menu('release', 'Decimal commas')
    await p.key('Escape')
    for name, want in (('Åre/β;1.', 'Are-1'), ('ΩΩ', 'farf'), ('-tube.4-', 'tube.4')):
        await p.fill('#f31Casename', name, 'Tab')
        [(got, _, _)] = await p.saved(p.press('[data-on-click="f31:saveCase"]'))
        c.check(f'the files of a case called {name}', got, f'{want}_case.json')
    await p.done()

    # pictures are light, whatever the page is
    before = await p.ev(f'[{BOX}.layout.font.color, {BOX}.data[0].line.color]')
    [(_, _, data)] = await p.saved(p.menu('release', 'Drawing (SVG)'))
    c.check('a drawing has the light theme\'s colours', [b'rgb(177, 77, 57)' in data, b'rgb(223, 118, 96)' in data], [True, False])
    await p.press('label:has(#f31ShowIn)')
    c.check('and the page stays dark', [await p.ev(f'[{BOX}.layout.font.color, {BOX}.data[0].line.color]'), before[1]], [before, '#df7660'])

    # the workbook: no cell that is no number
    await p.show('input')
    await p.press('#f31AddNuc')
    await p.type('I129')
    await p.key('Tab')
    await p.done()
    await p.show('release')
    c.check('a nuclide of which nothing comes out', await p.ev("F31.R.figures(F31Page.getState().result, []).filter((q) => q.name === 'I129').map((q) => [q.mol, String(q.t)])"), [[0, 'NaN']])
    [(_, _, book)] = await p.saved(p.menu('release', 'Excel workbook'))
    with zipfile.ZipFile(io.BytesIO(book)) as z:
        text = [z.read(n).decode() for n in z.namelist() if n.endswith('.xml')]
    c.check('has empty cells for them in the workbook', [n for t in text for n in ('NaN', 'Infinity', 'undefined', '>null<') if n in t], [])
    [(_, _, book)] = await p.saved(p.ev("F31.saveExcel('odd.xlsx', [{ name: 'A', head: ['=1+1', 'b'], rows: [[Infinity, '=2+2'], [NaN, null]] }, { name: 'B', head: ['only a heading'], rows: [] }])"))
    with zipfile.ZipFile(io.BytesIO(book)) as z:
        made = {n.split('/')[-1]: z.read(n).decode() for n in z.namelist() if n.endswith('.xml')}
    c.check('a text that begins with = is no formula there, what is infinite is said so, and a sheet may be empty', ['<f>' in made['sheet1.xml'], re.findall(r'<t[^>]*>([^<]*)</t>', made['sharedStrings.xml'].replace('&apos;', "'")), 'sheet2.xml' in made], [False, ["'=1+1", 'b', 'inf', "'=2+2", 'only a heading'], True])
    c.check('what comes from other places is checked by the browser before it is run', await p.ev("[...document.scripts].filter((s) => s.src && new URL(s.src).origin !== location.origin).map((s) => [new URL(s.src).host, /^sha384-/.test(s.integrity) && s.crossOrigin === 'anonymous'])"), [['cdn.plot.ly', True], ['cdnjs.cloudflare.com', True]])


@part
async def fields(p, c):
    """The fields of the settings, one by one: what each takes and refuses, what stands beside it, and the keys in it."""
    await p.open()
    await p.press('label:has(#f31Auto)')   # nothing is run here
    q = 'F31Page.getState().kase'

    async def refused(field, typed):
        await p.fill(field, typed, 'Tab')
        return await p.ev("(() => { const i = document.querySelector('%s'), e = i.getAttribute('aria-describedby'); return i.getAttribute('aria-invalid') === 'true' && e ? document.getElementById(e).textContent : null; })()" % field)
    before = await p.ev(KASE)
    await p.ev("document.getElementById('sec-num').open = true")
    for field, typed, why in (('#f31Tw', '0', 'Not zero: a positive travel time, or a negative one for an empty output'), ('#f31Pe', '-3', 'A positive number, or inf for plug flow'), ('#f31F', '-1', 'Zero or a positive number'), ('#f31Eps', '-0,1', 'Zero or a positive number'),
                              ('#f31Rho', '-2700', 'Zero or a positive number'), ('#f31De', '-1e-6', 'Zero or a positive number'), ('#f31X0', '0', 'A positive depth, or inf'), ('#f31X0', '-2', 'A positive depth, or inf'),
                              ('#f31TEnd', '0', 'A positive number, or empty for the page’s own'), ('#f31PerDecade', '-5', 'A positive number, or empty for the page’s own'), ('#f31Casename', '', 'One word')):
        c.check(f'“{typed}” in {field} is refused, by the words the field is described by', await refused(field, typed), why)
    c.check('infinity where there can be none, and what is as good as that', [bool(await refused('#f31F', 'inf')), bool(await refused('#f31Rho', 'inf')), await refused('#f31F', '1e999'), await refused('#f31TEnd', '1e999')], [True, True, 'A number', 'A number'])
    c.check('and nothing of it has reached the case', await p.ev(KASE) == before)
    c.check('one error to a field, under it', await p.ev("[...document.querySelectorAll('.f31-side .f31-field-error')].every((e) => e.closest('.f31-row').querySelectorAll('.f31-field-error').length === 1)"))
    await p.fill('#f31Casename', 'here', 'Tab')
    c.check('the name of the case is in the heading too', await p.text('#f31CaseName'), 'here')
    await p.choose('#f31Example', 'fracture')
    c.check('another case takes the errors away with what was typed', [await p.ev("document.querySelectorAll('.f31-side .f31-field-error, .f31-side [aria-invalid], .f31-side [aria-describedby]').length"), await p.value('#f31Tw'), await p.value('#f31X0'), await p.value('#f31TEnd')], [0, '100', '1', ''])

    # what is shown of the case, and beside the fields
    c.check('the surface given: F beside it, and no field for F', [await p.value('#f31AwMode'), await p.value('#f31Aw'), await p.text('#f31AwNote'), await p.shown('#f31F'), await p.shown('#f31Aw')], ['aw', '500', 'F = 50000 a/m', False, True])
    c.check('the diffusivity in m²/s beside it', near((await p.text('#f31DeNote')).split(' ')[0], 3e-6 / YEAR), True)
    c.check('what sorbs on the fractures', await p.text('#f31KaNote'), 'Rf = 1 + Ka·aw: Cs135 3')
    c.check('how many nuclides, those with a release marked, each with its colour', [await p.text('#f31NucCount'), await p.ev("[...document.querySelectorAll('#f31ChainChips .f31-chip')].map((s) => [s.textContent, s.classList.contains('src'), s.title, s.querySelector('i').style.background !== ''])")],
            ['2', [['Cs135', True, 'has a release into the tube', True], ['Cl36', True, 'has a release into the tube', True]]])
    await p.fill('#f31Tw', '200', 'Tab')
    c.check('another travel time: F goes with it', [await p.ev(f'{q}.params.F'), await p.text('#f31AwNote')], [1e5, 'F = 1e5 a/m'])
    await p.choose('#f31AwMode', 'F')
    c.check('given as F instead, it is the same tube', [await p.value('#f31F'), await p.text('#f31FNote'), await p.shown('#f31Aw'), await p.shown('#f31F')], ['1e5', 'aw = 500 1/m', False, True])
    await p.fill('#f31F', '3e5', 'Tab')
    await p.choose('#f31AwMode', 'aw')
    c.check('and back, with the other F', [await p.value('#f31Aw'), await p.text('#f31KaNote')], ['1500', 'Rf = 1 + Ka·aw: Cs135 7'])

    # one element twice, an infinite matrix
    await p.choose('#f31Example', 'u')
    c.check('a case with an infinite matrix', [await p.value('#f31X0'), await p.ev("document.getElementById('f31X0').placeholder"), await p.ev("document.getElementById('f31X0Inf').checked"), await p.text('#f31KaNote')], ['', 'infinite', True, 'none: Ka = 0 for every element (Rf = 1), as in FARF31'])
    c.check('those that only grow in are told apart from those with a release', await p.ev("[...document.querySelectorAll('#f31ChainChips .f31-chip')].map((s) => s.classList.contains('src'))"), [True, True, False, False])
    await p.press('label:has(#f31X0Inf)')
    c.check('made finite: one metre to begin with', [await p.ev(f'{q}.params.x0'), await p.value('#f31X0')], [1, '1'])
    await p.fill('#f31X0', '0,5', 'Tab')
    await p.press('label:has(#f31X0Inf)')
    await p.press('label:has(#f31X0Inf)')
    c.check('infinite, and finite again: as deep as it was', [await p.ev(f'{q}.params.x0'), await p.value('#f31X0')], [0.5, '0.5'])
    await p.fill('#f31X0', 'inf', 'Tab')
    c.check('“inf” typed ticks the box', [await p.ev("document.getElementById('f31X0Inf').checked"), await p.value('#f31X0')], [True, ''])
    await p.show('input')
    await p.fill(cell(2, 'ka'), '0,002', 'Tab')
    c.check('Ka of an element, once for its two nuclides', [await p.ev(f'{q}.nuclides.map((n) => n.ka)'), await p.text('#f31KaNote')], [[0.002, 0.002, 0, 0], 'Rf = 1 + Ka·aw: U238 4'])
    await p.fill('#f31De', '5e-6', 'Tab')
    await p.choose('#f31DeMode', 'ELEMENT_SPECIFIC')
    c.check('one diffusivity for all is each element\'s when they are given apart', [await p.ev(f'{q}.nuclides.map((n) => n.de)'), await p.shown('#f31DeRow'), await p.shown('#f31DeEach')], [[5e-6] * 4, False, True])
    c.check('and has its column in the table then', await p.shown('#f31NucBody .c-de'))
    await p.fill(cell(3, 'de'), '1e-13', 'Tab')
    c.check('one of them that looks like m²/s is remarked on under the table', [(await p.text('#f31NucHints li span') or '').endswith('is the number in m²/s?'), await p.ev("[document.getElementById('f31InputBadge').textContent, document.getElementById('f31InputBadge').title]")], [True, ['1', '1 remark on the input']])
    await p.press('#f31NucHints button')
    c.check('and put right there', [await p.ev(f'{q}.nuclides.map((n) => Math.abs(n.de / {1e-13 * YEAR!r} - 1) < 1e-12)'), await p.shown('#f31NucHints li'), await p.ev("document.getElementById('f31Undo').title")], [[False, False, True, False], False, 'Undo: De of Th230'])
    await p.fill(cell(4, 'kd'), '60', 'Tab')
    await p.press('#f31NucHints button')
    c.check('so is a Kd in L/kg', [await p.ev(f'{q}.nuclides.map((n) => n.kd)'), await p.ev("document.getElementById('f31Undo').title")], [[0.03, 0.03, 0.3, 0.06], 'Undo: Kd of Ra226'])
    await p.fill(cell(4, 'thalf'), '16000', 'Tab')
    await p.fill('#f31Eps', '4', 'Tab')
    c.check('remarks on the settings stand by their fields, those on the nuclides under the table', await p.ev("[document.querySelectorAll('.f31-row:has(#f31Eps) .f31-hints li').length, document.querySelectorAll('.f31-side .f31-hints li').length, document.querySelectorAll('#f31NucHints li').length]"), [1, 1, 1])
    await p.press('#f31NucHints button')
    await p.press('.f31-row:has(#f31Eps) .f31-hints button')
    c.check('a half-life that is not the page\'s, and a porosity in %', [await p.ev(f'{q}.nuclides[3].thalf'), await p.ev(f'{q}.params.eps'), await p.ev("document.querySelectorAll('.f31-hints li').length"), await p.shown('#f31InputBadge')], [1600, 0.04, 0, False])

    # the numerics
    await p.fill('#f31PerDecade', '12,4', 'Tab')
    await p.fill('#f31NpMax', '0.3', 'Tab')
    c.check('whole numbers where there can be no others, one at the least', [await p.ev(f'{q}.settings.perDecade'), await p.value('#f31PerDecade'), await p.ev(f'{q}.settings.npMax')], [12, '12', 1])
    for box, key in (('#f31Check', 'check'), ('#f31AllResp', 'allResponses')):
        await p.press(f'label:has({box})')
        c.check(f'{key} is a tick', [await p.ev(f'{q}.settings.{key}'), await p.ev(f"document.querySelector('{box}').checked")], [False, False])
    await p.fill('#f31PerDecade', '', 'Tab')
    c.check('emptied, a number is the page\'s own again', [await p.ev(f'{q}.settings.perDecade'), await p.ev("document.getElementById('f31Undo').title")], [None, 'Undo: the points per decade'])
    await p.choose('#f31Method', 'talbot')
    await p.choose('#f31Example', 'np')
    c.check('another case has its own of all of these', [await p.value('#f31Method'), await p.ev("[document.getElementById('f31Check').checked, document.getElementById('f31AllResp').checked, document.getElementById('f31NpMax').value, document.getElementById('f31AwMode').value, document.getElementById('f31DeMode').value]")], ['parabola', [True, True, '', 'F', 'SINGLE']])

    # the keyboard in a field
    tw = f'{q}.params.tw'
    await p.fill('#f31Tw', '150', 'Enter')
    await p.fill('#f31Tw', '160', 'Enter')
    c.check('Enter takes a number, and the field keeps the keyboard', [await p.ev(tw), await p.ev(FOCUS)], [160, 'f31Tw'])
    await p.key('z', META)
    c.check('⌘Z there is a step back, which the field shows', [await p.ev(tw), await p.value('#f31Tw')], [150, '150'])
    await p.key('z', META)
    c.check('and another', [await p.ev(tw), await p.value('#f31Tw')], [100, '100'])
    await p.ev('document.activeElement.select()')
    await p.type('17')
    await p.ev("document.documentElement.dispatchEvent(new CustomEvent('kvot-theme-change'))")   # all fields are written anew
    c.check('what is being typed is left alone when the page writes its fields', await p.value('#f31Tw'), '17')
    await p.type('5')
    await p.key('Tab')
    c.check('and is what the case gets', await p.ev(tw), 175)
    await p.press('#f31Pe')
    await p.ev("(() => { const k = F31.C.copy(F31Page.getState().kase); k.params.Pe = 25; F31Page.getState().kase = k; document.documentElement.dispatchEvent(new CustomEvent('kvot-theme-change')); })()")
    c.check('one that only has the keyboard is not', [await p.ev(FOCUS), await p.value('#f31Pe')], ['f31Pe', '25'])


@part
async def rows(p, c):
    """The rows of the nuclides, one by one: what stands in them, half-lives, columns pasted by their headings."""
    await p.open()
    await p.press('label:has(#f31Auto)')
    await p.show('input')
    q = 'F31Page.getState().kase.nuclides'
    row = "[...document.querySelectorAll('#f31NucBody tr')]"
    c.check('every field and button of a row is called by its nuclide', await p.ev(f"[...{row}[1].querySelectorAll('input, button')].map((e) => e.getAttribute('aria-label'))"),
            ['Name of nuclide 2', 'Half-life of Np237', 'Kd of Np237', 'Ka of Np237', 'De of Np237', 'Factor of Np237', 'Np237 decays into the next row', 'Np237 has a release into the tube', 'Move Np237 up', 'Move Np237 down', 'Remove Np237'])
    c.check('the first cannot go up, nor the last down or decay into a next', await p.ev(f"{row}.map((tr) => [...tr.querySelectorAll('input, button')].filter((e) => e.disabled).map((e) => e.dataset.act || e.dataset.field).join())"), ['up', '', '', 'daughter,down'])
    c.check('daughters are set in under their parent', await p.ev(f"{row}.map((tr) => tr.classList.contains('child'))"), [False, True, True, True])
    c.check('each has the colour of its line', await p.ev(f"new Set({row}.map((tr) => tr.querySelector('.f31-dot').style.background)).size"), 4)
    R = [0.004 + kd * 2700 for kd in (1, 0.05, 0.1, 0.5)]
    cells = await p.ev(f"{row}.map((tr) => [...tr.cells].slice(8, 11).map((t) => t.textContent))")
    c.check('R = ε + Kd·ρ, and the key of the element', [[near(r[0], v) for r, v in zip(cells, R)], [r[2] for r in cells]], [[True] * 4, ['AM', 'NP', 'U2', 'TH']])
    await p.fill(cell(2, 'kd'), '0', 'Tab')
    c.check('without sorption R is the porosity', await p.ev(f"{row}[1].cells[8].textContent"), '0.004')
    await p.fill(cell(2, 'kd'), '0.05', 'Tab')
    c.check('no columns for what the case does not have: De of each, Rf', [await p.shown('#f31NucBody .c-de'), await p.shown('#f31NucBody .c-rf'), await p.shown('#f31NucTable .c-ka')], [False, False, True])
    await p.fill(cell(3, 'ka'), '0.01', 'Tab')
    c.check('Rf = 1 + Ka·aw has its column when there is a Ka', [await p.shown('#f31NucBody .c-rf'), await p.ev(f"{row}.map((tr) => tr.querySelector('.c-rf').textContent)")], [True, ['1', '1', '11', '1']])
    c.check('without a factor the field says so', await p.ev("document.querySelector('#f31NucBody [data-field=factor]').placeholder"), 'none')
    await p.fill(cell(2, 'factor'), '1.1e-7', 'Tab')
    await p.fill(cell(2, 'factor'), '', 'Tab')
    c.check('and one taken out again is none', [await p.ev(f'{q}[1].factor'), await p.text('#f31NucErrors')], [None, ''])
    await p.fill(cell(2, 'kd'), '-1', 'Tab')
    await p.fill(cell(4, 'thalf'), 'long', 'Tab')
    c.check('what is wrong is said over the table, with whose it is', await p.ev("[...document.querySelectorAll('#f31NucErrors p')].map((e) => e.textContent)"), ['Kd of Np237: zero or a positive number', 'Half-life of Th229: a number'])
    await p.fill(cell(2, 'kd'), '0.05', 'Tab')
    await p.fill(cell(4, 'thalf'), '7880', 'Tab')
    # an element twice, and what is moved keeps its place in the hands
    await p.press('#f31AddNuc')
    await p.type('U235')
    await p.key('Enter')
    await p.fill(cell(5, 'kd'), '0.2', 'Tab')
    c.check('Kd is the element\'s: typed at one nuclide it is the other\'s too', [await p.ev(f'{q}.map((n) => n.kd)'), await p.value(cell(3, 'kd'))], [[1, 0.05, 0.2, 0.5, 0.2], '0.2'])
    await p.press('#f31NucBody tr:nth-child(4) [data-act="down"]')
    c.check('at the end the button under the keyboard is off: the one beside it has it', [await p.ev(NAMES), await p.ev(FOCUS)], ['Am241,Np237,U233,U235,Th229', '4 remove'])

    # half-lives
    await p.fill(cell(1, 'name'), 'Be10', 'Tab')
    c.check('a nuclide renamed to one that the page has to look up gets its half-life, not that of the one before', [await p.settle(f'Math.abs({q}[0].thalf / 1.51e6 - 1) < 0.01'), (await p.text('#f31Status')).startswith('By ICRP Publication 107: Be10 1.51e6 a.')], [True, True])
    await p.fill(cell(5, 'thalf'), '9000', 'Tab')
    await p.fill(cell(5, 'name'), 'Eu152', 'Tab')
    said = await p.until(MESSAGE, lambda s: 'ICRP' in str(s))
    c.check('one that was typed is kept, and the other offered', [await p.ev(f'{q}[4].thalf'), said], [9000, 'The half-life in the table is not that of ICRP Publication 107: Eu152 13.54 a.Use that×'])
    await p.press('#f31Message .f31-btn')
    c.check('to be taken', [abs(await p.ev(f'{q}[4].thalf') / 13.54 - 1) < 0.01, await p.ev("document.getElementById('f31Undo').title")], [True, 'Undo: the half-life of Eu152'])
    await p.fill(cell(5, 'name'), 'Yy7', 'Tab')
    c.check('one that no list has: it is said, and nothing is made up', [(await p.until(MESSAGE, lambda s: 'Yy7' in str(s))).startswith('The page does not know the half-life of Yy7'), abs(await p.ev(f'{q}[4].thalf') / 13.54 - 1) < 0.01], [True, True])
    # the release goes with the name
    await p.press('#f31SrcPick [data-name="Be10"]')
    await p.fill(cell(1, 'name'), 'C14', 'Tab')
    c.check('the release goes with the name, and stays the one that is shown', [await p.ev("[F31Page.getState().srcSel, F31Page.getState().kase.series.C14[0][1]]"), await p.ev("document.querySelector('#f31SrcPick .active').textContent")], [['C14', 0.005], 'C14'])
    c.check('a half-life looked up goes with the name before it, also to one that the page has itself', [await p.settle(f'{q}[0].thalf', 5700), (await p.text('#f31Status')).startswith('The page’s own half-life: C14 5700 a.')], [5700, True])
    await p.fill(cell(1, 'thalf'), '60', 'Tab')
    await p.fill(cell(1, 'name'), 'Be10', 'Tab')
    await p.until(MESSAGE, lambda s: 'Be10' in str(s))
    await p.fill(cell(1, 'name'), 'C14', 'Tab')
    await p.ev("window.__hint = document.querySelector('#f31NucHints button'); 0")
    await p.fill('#f31Tw', '77', 'Tab')
    c.check('the button of a remark stays the same one while the case changes', await p.ev('window.__hint.isConnected'))
    c.check('one that was typed stays, with a remark', [await p.ev(f'{q}[0].thalf'), await p.text('#f31NucHints li')], [60, 'The half-life of C14 is 60 a here; the page’s own value is 5700 a.Use 5700 a'])

    # columns by their headings, in any order
    await p.paste(cell(5, 'name'), 'Kd (L/kg)\tNuklid\tDepth\tHalveringstid (ka)\n50\tPu-239\t7\t24,11\n800\tCa-41\t8\t\n3\tEu-154\t9\t\n')
    c.check('columns pasted go where their headings say, in the units these give, and a half-life that is missing is looked up',
            [await p.settle(f'{q}.length === 7 && Math.abs({q}[6].thalf / 8.593 - 1) < 0.01'), await p.ev(f'{q}.slice(4).map((n) => [n.name, n.kd])'), await p.ev(f'{q}.slice(4, 6).map((n) => n.thalf)')], [True, [['Pu239', 0.05], ['Ca41', 0.8], ['Eu154', 0.003]], [24110, 1.02e5]])
    c.check('what is not used is said, beside what was looked up', (await p.text('#f31Status')).split(' The results')[0], 'Not used: the column Depth. By ICRP Publication 107: Eu154 8.593 a.')
    before = await p.ev(KASE)
    c.check('one cell is the field\'s own to take, and a tick takes none', [await p.paste(cell(1, 'kd'), ' 0.7\n'), await p.paste(cell(1, 'source'), '1\t2\n3\t4'), await p.ev(KASE) == before], [True, True, True])
    c.check('several are the page\'s', [await p.paste(cell(1, 'kd'), '0.7\t0.001'), await p.ev(f'[{q}[0].kd, {q}[0].ka]')], [False, [0.7, 0.001]])

    # which of them enter, and the release that is shown
    await p.press(cell(5, 'source'))
    c.check('a nuclide made a source is the one whose release is shown', await p.ev("[F31Page.getState().srcSel, document.getElementById('f31SeriesLabel').textContent]"), ['Pu239', 'Time (a) and rate (mol/a) of Pu239, a pair to a line'])
    await p.press('#f31NucBody tr:nth-child(5) [data-act="remove"]')
    c.check('taken out, the first of the others is', await p.ev("[F31Page.getState().srcSel, [...document.querySelectorAll('#f31SrcPick button')].map((b) => b.textContent).join()]"), ['C14', 'C14,Np237'])
    for k in (1, 2):
        await p.press(cell(k, 'source'))
    c.check('with none there is nothing to show, and it says what to do', [await p.shown('#f31SeriesBox'), await p.shown('#f31SrcNone'), (await p.text('#f31Status')).startswith('No nuclide has a release: tick “Source”')], [False, True, True])


@part
async def room(p, c):
    """A browser with little room: the case is kept before what is beside it, and that is said."""
    await p.open(before="{ const put = Storage.prototype.setItem; window.__room = 1e9; Storage.prototype.setItem = function (k, v) { if (String(v).length > window.__room) throw new DOMException('full', 'QuotaExceededError'); return put.call(this, k, v); }; }")
    store = f"JSON.parse(localStorage.getItem('{STORE}'))"
    await p.show('vary')
    await p.show('compare')
    keep, note = '#f31CmpNone [data-on-click="f31:keep"]', '#f31CmpFull'
    await p.press(keep)
    c.check('with room for all of it nothing is said', [await p.shown(note), await p.ev(MESSAGE), await p.ev(f'{store}.kept.length')], [False, 'Kept as “example4”.×', 1])
    await p.ev(f"window.__room = localStorage.getItem('{STORE}').length + 200")
    await p.fill('#f31Tw', '120', 'Tab')
    await p.done()
    await p.press('#f31CmpKeep')
    c.check('no room for one more run: they are here, and it says for how long', [await p.state('kept.length'), await p.ev(MESSAGE), await p.shown(note)], [2, 'Kept as “tw 120 a”, until the page is closed: the browser has no room for more.×', True])
    c.check('the case itself is kept', await p.ev(f'[{store}.kase.params.tw, {store}.kept.length, !!{store}.plan]'), [120, 0, True])
    await p.press('#f31CmpList tbody tr:nth-child(3) .f31-row-tools .f31-icon')
    c.check('with one taken out there is room again', [await p.shown(note), await p.ev(f'{store}.kept.length')], [False, 1])
    # a table of tubes that is larger than all there is
    await p.show('vary')
    await p.press('#f31VarKind [data-kind="table"]')
    await p.write('#f31TubesText', 'name\ttw (a)\tF (a/m)\n' + ''.join(f'tube {n}\t{n + 20}\t1e5\n' for n in range(400)))
    await p.fill('#f31Tw', '130', 'Tab')
    c.check('nor for a long table: the case is kept without it', await p.ev(f'[{store}.kase.params.tw, {store}.plan]'), [130, None])
    outts = (await p.saved(open_menu(p, 'release', 'out.ts')))[0][2]
    await p.show('compare')
    await p.press('#f31CmpList tbody tr:nth-child(2) .f31-row-tools .f31-icon')
    await p.give('#f31CmpFile', [temp('mine.ts', outts)])
    await p.need('F31Page.getState().refs.length', 1)
    await p.fill('#f31Tw', '130', 'Tab')
    c.check('with no run kept nothing is said of runs', [await p.shown('#f31CmpList'), await p.state('kept.length'), await p.shown(note), await p.ev(f'{store}.plan')], [True, 0, False, None])
    await p.goto()
    c.check('and is there when the page is opened again', [await p.state('kase.params.tw'), await p.state('result.input.params.tw')], [130, 130])


# --- the charts, looked at closely -------------------------------------------------------------------------------------

RANGES = f'[{BOX}.layout.xaxis.range, {BOX}.layout.yaxis.range]'
LINES = f"{BOX}.data.filter((t) => t.mode === 'lines' && t.showlegend !== false)"


@part
async def axes(p, c):
    """What the charts' axes span, what is written along them, and what is drawn across them."""
    await p.open()

    async def ticks(a, b, box=BOX):
        """The marks of the time axis when it goes from 10^a to 10^b."""
        await p.ev(f"Plotly.relayout({box}, {{ 'xaxis.range[0]': {a!r}, 'xaxis.range[1]': {b!r} }}).then(() => 0)")
        return await p.ev(f"(() => {{ const x = {box}.layout.xaxis; return [x.ticktext, x.minor.tickvals.map((v) => Number(v.toPrecision(6)))]; }})()")
    ten = lambda q: f'10<sup>{q}</sup>'      # noqa: E731
    c.check('powers of ten over many decades, with small marks between them', await ticks(3, 6.5), [[ten(3), ten(4), ten(5), ten(6)], [m * 10 ** q for q in range(3, 7) for m in range(2, 10) if m * 10 ** q <= 10 ** 6.5]])
    c.check('none of the small ones over very many', await ticks(-2, 7), [['10<sup>−2</sup>', '10<sup>−1</sup>', '1', '10'] + [ten(q) for q in range(2, 8)], []])
    c.check('1, 2 and 5 over a few', await ticks(3, 4.5), [['1000', '2000', '5000', '10000', '20000'], [3000, 4000, 6000, 7000, 8000, 9000, 30000]])
    c.check('in words where they would be long', (await ticks(5, 6.2))[0], [ten(5), f'2·{ten(5)}', f'5·{ten(5)}', ten(6)])
    c.check('plain steps within one', (await ticks(math.log10(1200), math.log10(1900)))[0], ['1200', '1400', '1600', '1800'])
    c.check('and the same when the axis is turned round', (await ticks(6.5, 3))[0], [ten(3), ten(4), ten(5), ten(6)])
    await p.press('.f31-whole')
    many = len(await p.ev(f'{BOX}.layout.yaxis.tickvals'))
    await p.size(390, 844)
    await p.settle(f'{BOX}.clientWidth < 400 && {BOX}.layout.width < 400 || {BOX}.querySelector(".main-svg").getBoundingClientRect().width < 400')
    c.check('fewer where there is less room', [await ticks(2, 14), (await ticks(3, 4.6))[0]], [[[ten(4), ten(8), ten(12)], [10 ** q for q in range(2, 15) if q % 4]], ['1000', '3000', '10000', '30000']])
    await p.size(1500, 950)
    await p.settle(f'{BOX}.querySelector(".main-svg").getBoundingClientRect().width > 700')
    await p.press('.f31-whole')
    c.check('and as many as before when there is room again', await p.settle(f'{BOX}.layout.yaxis.tickvals.length', many), many)

    # what they span: from half a decade over the highest line to three under the lowest, six decades at the least and twelve at the most
    spans = {}
    for name in ('np', 'single', 'radium'):
        await p.choose('#f31Example', name)
        await p.done()
        tops = await p.ev(f'{LINES}.map((t) => Math.max(...t.y))')
        top = math.ceil(math.log10(max(tops)) + 0.3)
        low = max(top - 12, min(top - 6, math.floor(math.log10(min(tops))) - 3))
        got = await p.ev(f'{BOX}.layout.yaxis.range')
        spans[name] = top - low
        c.check(f'{name}: the rates from {low} to {top}', got, [low, top])
        edges = await p.ev(f"(() => {{ const f = 10 ** {low}, x = {LINES}.flatMap((t) => t.x.filter((v, k) => t.y[k] >= f)); return [Math.min(...x), Math.max(...x)].map(Math.log10); }})()")
        pad = 0.02 * (edges[1] - edges[0])
        c.check(f'{name}: the times where something is seen', [abs(a - b) < 1e-9 for a, b in zip(await p.ev(f'{BOX}.layout.xaxis.range'), (edges[0] - pad, edges[1] + pad))], [True, True])
    c.check('the most, the least, and something between', [spans['np'], spans['single'], 6 < spans['radium'] < 12], [12, 6, True])

    # across and down
    await p.choose('#f31Example', 'np')
    await p.done()
    c.check('the field of the line has the unit of the axis', await p.text('#f31LineUnit'), 'mol/a')
    top = (await p.ev(f'{BOX}.layout.yaxis.range'))[1]
    await p.fill('#f31Line', '1e-30', 'Enter')
    c.check('a line far below: the axis goes towards it, fourteen decades at the most', await p.ev(f'{BOX}.layout.yaxis.range'), [top - 14, top])
    await p.fill('#f31Line', '2e-14', 'Enter')
    c.check('a line without a name has its number, and stands at it', [await p.ev(f'{BOX}.layout.annotations[0].text'), abs(await p.ev(f'{BOX}.layout.annotations[0].y') - math.log10(2e-14)) < 1e-12, await p.ev(f'{BOX}.layout.yaxis.range[0] <= Math.log10(2e-14)')], ['2e−14', True, True])
    await p.fill('#f31ReadAt', '2e4', 'Enter')
    c.check('so does the time read at', [await p.ev(f'{BOX}.layout.annotations.map((a) => a.text)'), abs(await p.ev(f'{BOX}.layout.annotations[1].x') - math.log10(2e4)) < 1e-12], [['2e−14', '20000 a'], True])
    for box in ('#f31LogX', '#f31LogY'):
        await p.press(f'label:has({box})')
    c.check('on straight axes too', await p.ev(f'[{BOX}.layout.annotations[0].y, {BOX}.layout.annotations[1].x, {BOX}.layout.xaxis.range[0]]'), [2e-14, 20000, 0])
    for box in ('#f31LogX', '#f31LogY'):
        await p.press(f'label:has({box})')
    for typed in ('0', '-5'):
        await p.fill('#f31ReadAt', typed, 'Enter')
        await p.fill('#f31Line', typed, 'Enter')
        c.check(f'neither at {typed}', [await p.text('.f31-tool:has(#f31ReadAt) .f31-field-error'), bool(await p.text('.f31-tool:has(#f31Line) .f31-field-error')), await p.ev(f'{BOX}.layout.shapes.length')], ['A time above 0, in years or with its unit (“100 ka”)', True, 0])
    await p.fill('#f31ReadAt', '', 'Enter')
    await p.fill('#f31Line', '1e-9', 'Enter')
    await p.choose('#f31Amounts', 'released')
    c.check('a line for the rates is not one for the amounts', [await p.ev(f'{BOX}.layout.shapes.length'), await p.ev("document.getElementById('f31Line').disabled")], [0, True])
    await p.choose('#f31Amounts', 'rate')
    c.check('and there again', [await p.ev(f'{BOX}.layout.shapes.length'), await p.ev("document.getElementById('f31Line').disabled")], [1, False])

    # the zoom, and the buttons over the chart
    names = f"[...{BOX}.querySelectorAll('.modebar-btn')].map((b) => b.dataset.title)"
    c.check('the buttons over the chart', [await p.ev(names), await p.ev(f"!!{BOX}.querySelector('.modebar-btn--logo')")], [['Zoom', 'Pan', 'Zoom in', 'Zoom out', 'The whole chart'], False])
    whole = await p.ev(RANGES)
    await ticks(4, 5)
    await p.choose('#f31Units', 'bq')
    c.check('another unit is another chart: all of it is seen', [await p.ev(f'{BOX}.layout.xaxis.range[0] < 3.9'), await p.shown('.f31-whole')], [True, False])
    await p.choose('#f31Units', 'mol')
    await ticks(4, 5)
    x, y = await p.ev(f"(() => {{ const r = {BOX}.querySelector('.nsewdrag').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }})()")
    await p.mouse('mouseMoved', x, y)
    await p.ev(f"[...{BOX}.querySelectorAll('.modebar-btn')].at(-1).dispatchEvent(new MouseEvent('click', {{ bubbles: true }}))")
    c.check('the last of them brings the whole back', await p.settle(RANGES, whole), whole)
    c.check('a line has every one of its points', await p.ev(f'{BOX}.data.every((t) => t.line.simplify === false)'))
    await p.show('input')
    inp = "document.getElementById('f31ChartInput')"
    c.check('what enters is drawn from zero, with a legend where there are several', await p.ev(f'[{inp}.layout.yaxis.rangemode, {inp}.layout.showlegend]'), ['tozero', True])
    full = await p.ev(f'{inp}.layout.xaxis.range')
    await p.ev(f"Plotly.relayout({inp}, {{ 'xaxis.range[0]': 1e4, 'xaxis.range[1]': 2e4 }}).then(() => 0)")
    await p.press('#f31ChartInput .f31-whole')
    c.check('a chart that finds its own axes finds them again', [await p.settle(f'{inp}.layout.xaxis.range', full) == full, await p.shown('#f31ChartInput .f31-whole')], [True, False])


@part
async def lines(p, c):
    """Which lines there are: many nuclides, the run before, the sum, files beside them, and what is said when there are none."""
    await p.open()
    # the run before, nuclide by nuclide
    before = f"{BOX}.data.filter((t) => / the run before$/.test(t.name)).map((t) => t.name.split(',')[0])"
    await p.choose('#f31Units', 'bq')
    await p.press('label:has(#f31Sum)')
    c.check('nothing to compare a first run with', [await p.shown('#f31PrevToggle'), await p.ev(before)], [False, []])
    await p.fill('#f31F', '2e5', 'Tab')
    await p.done()
    c.check('the run before, with its sum', [await p.shown('#f31PrevToggle'), await p.ev(before)], [True, ['Am241', 'Np237', 'U233', 'Th229', 'sum']])
    R = await p.ev("""(() => { const s = F31Page.getState(), F = F31.R, f = s.result.names.map(() => null), pk = F.totalPeak(s.result, 'bq', f), was = F.totalPeak(s.previous, 'bq', f), y = F.total(s.result, 'bq', f);
      const came = s.result.names.map((n) => (s.result.input.series[n] ? F31.C.amount(s.result.input.series[n]) : null));
      return { rate: pk.rate, t: pk.t, all: F.cumulative(s.result.times, y).at(-1), ratio: pk.rate / was.rate, came }; })()""")
    t = await p.table(LEGEND)
    per = [v and v * BQ / th for v, th in zip(R['came'], (432.6, 2.144e6, 1.592e5, 7880))]
    c.check('the sum\'s row: its highest, when, how much, what entered, and against the run before', [near(a, b, 6e-3) for a, b in zip(t[5][1:], (R['rate'], R['t'], R['all'], sum(v for v in per if v), R['ratio']))], [True] * 5)
    c.check('what entered of each, a dash where nothing did', [near(t[1][4], per[0]), near(t[2][4], per[1]), t[3][4], t[4][4]], [True, True, '–', '–'])
    await p.press('#f31Figures tbody tr:nth-child(5) label')
    c.check('the sum without its tick is not drawn, and its row is dim', [await p.ev(f"{LINES}.map((t) => t.name)"), await p.ev("[...document.querySelectorAll('#f31Figures tbody tr')].map((r) => r.classList.contains('off'))")], [['Am241', 'Np237', 'U233', 'Th229'], [False] * 4 + [True]])
    await p.press('#f31Figures tbody tr:nth-child(5) label')
    await p.press('label:has(#f31Sum)')
    # doses: a factor of nought is a factor; the run before has its own nuclides
    await p.show('input')
    await p.fill(cell(2, 'factor'), '1.1e-7', 'Tab')
    await p.fill(cell(4, 'factor'), '0', 'Tab')
    await p.press('#f31NucBody tr:nth-child(1) [data-act="remove"]')
    await p.done()
    await p.show('release')
    await p.choose('#f31Units', 'sv')
    t = await p.table(LEGEND)
    c.check('a factor of nought gives no dose, none at all a dash', [[r[0], r[1] == '–', r[1] == '0'] for r in t[1:]], [['Np237', False, False], ['U233', True, False], ['Th229', False, True]])
    c.check('and the run before the doses of its own nuclides', [await p.ev(before), abs(await p.ev(f"Math.max(...{BOX}.data.find((t) => / the run before$/.test(t.name)).y) / (F31Page.getState().previous.peaks[1].rate * {BQ!r} / 2.144e6 * 1.1e-7)") - 1) < 2e-3], [['Np237'], True])
    await p.choose('#f31Units', 'mol')

    # colours and dashes
    await p.show('input')
    row = "Object.fromEntries([...document.querySelectorAll('#f31NucBody tr')].map((tr) => [tr.querySelector('.name').value, tr.querySelector('.f31-dot').style.background]))"
    was = await p.ev(row)
    await p.press('#f31NucBody tr:nth-child(2) [data-act="remove"]')
    await p.done()
    await p.press('#f31AddNuc')
    await p.type('I129')
    await p.key('Tab')
    await p.done()
    now = await p.ev(row)
    c.check('a colour that is free is taken again, the others stay', [now['I129'] in was.values() or len(set(now.values())) == len(now), {k: now[k] for k in ('Np237', 'Th229')}], [True, {k: was[k] for k in ('Np237', 'Th229')}])
    await p.choose('#f31Preset', 'fp')
    await p.done()
    await p.show('release')
    style = await p.ev(f"[...document.querySelectorAll('#f31Figures tbody tr .f31-key-line line')].map((l) => [l.getAttribute('stroke'), !!l.getAttribute('stroke-dasharray')])")
    c.check('twelve nuclides: eight colours, and the same again with dashes', [len({s for s, _ in style}), [d for _, d in style], style[8][0] == style[0][0], await p.ev(f'{LINES}.map((t) => t.line.dash)')], [8, [False] * 8 + [True] * 4, True, ['solid'] * 8 + ['longdash'] * 4])
    c.check('so many are a chart whose lowest lines may lie under it, and that is said', await p.ev(f"(() => {{ const low = 10 ** {BOX}.layout.yaxis.range[0]; return {LINES}.every((t) => (Math.max(...t.y) < low) === [...document.querySelectorAll('#f31Figures tbody tr')].find((r) => r.textContent.startsWith(t.name)).textContent.includes('below the chart')); }})()"))

    # a chain of seven
    await p.choose('#f31Preset', '4n2')
    await p.done()
    await p.show('responses')
    resp = "document.getElementById('f31ChartResp')"
    far = await p.ev("[...document.querySelectorAll('#f31Pairs label')].map((l) => [l.querySelector('span').firstChild.data, l.querySelector('line').getAttribute('stroke-dasharray') || '', l.querySelector('small').textContent])")
    c.check('a pair the farther apart the longer the dashes, to the end of a long chain', [[d for n, d, _ in far if n in ('Cm246 (own)', 'Pu242 ← Cm246')], [bool(d) for n, d, _ in far if '←' in n].count(False)], [['', '6 3'], 0])
    c.check('those under the chart are said to be', await p.ev(f"(() => {{ const low = 10 ** {resp}.layout.yaxis.range[0], all = {resp}.data; return [...document.querySelectorAll('#f31Pairs label')].every((l) => {{ const n = l.querySelector('span').firstChild.data, t = all.find((q) => q.name === n); return !t || (Math.max(...t.y) < low) === (l.querySelector('small').textContent === ' (below the chart)'); }}) && all.some((t) => Math.max(...t.y) < low); }})()"))
    await p.press('#f31PairsTools [data-to="none"]')
    await p.goto()
    c.check('none of them ticked is kept', [await p.text('#f31ChartRespEmpty'), await p.ev("[...document.querySelectorAll('#f31Pairs input')].some((i) => i.checked)")], ['The responses ticked are all zero, or none is ticked.', False])
    await p.choose('#f31Example', 'radium')
    await p.done()
    c.check('three can be ticked one by one, without the buttons for all', [await p.shown('#f31PairsTools'), await p.ev("document.querySelectorAll('#f31Pairs label').length")], [True, 3])
    await p.choose('#f31Example', 'single')
    await p.done()
    c.check('one needs no such buttons', await p.shown('#f31PairsTools'), False)

    # nothing to draw
    await p.show('release')
    await p.choose('#f31Units', 'bq')
    await p.show('input')
    await p.fill(cell(1, 'thalf'), 'stable', 'Tab')
    await p.done()
    await p.show('release')
    c.check('a stable nuclide has no activity, and the chart says so', await p.text('#f31ChartReleaseEmpty'), 'Every release is zero in Bq/a: a stable nuclide has no activity. Choose mol/a to see it.')
    await p.menu('release', 'Picture (PNG)')
    c.check('nor is there a picture of nothing', await p.settle(MESSAGE, 'No picture was made: there is nothing to draw.×'), 'No picture was made: there is nothing to draw.×')
    await p.choose('#f31Units', 'mol')
    await p.press('label:has(#f31ShowIn)')
    await p.show('input')
    await p.write('#f31SeriesText', '0 0\n1000 1e-3\n2000 0\n')
    await p.press('label:has(#f31InLogX)')
    await p.done()
    c.check('a release that rises from nought is drawn from the left edge with its own value there', await p.ev("(() => { const t = document.getElementById('f31ChartInput').data[0]; return [Math.abs(t.x[0] - 10) < 1e-9, Math.abs(t.y[0] - 1e-5) < 1e-15, t.marker.size[0]]; })()"), [True, True, 0])
    await p.show('release')
    c.check('and what it is at its steps can be read, also where it is nought', await p.ev(f"(() => {{ const t = {BOX}.data.find((q) => q.name === 'I129 into the tube'); return [t.text.at(-1), t.y.at(-1) > 0]; }})()"), ['0', True])
    await p.show('input')
    await p.write('#f31SeriesText', '0 0\n1000 0\n')
    await p.done()
    await p.show('release')
    c.check('one that is nought all the way is no line', [await p.text('#f31ChartReleaseEmpty'), await p.ev("[...document.querySelectorAll('#f31NucHints li')].at(-1).textContent")], ['Every release is zero.', 'The release of I129 is zero all the way.'])
    await p.fill('#f31Tw', '-1', 'Tab')
    await p.done()
    c.check('without an output there is no legend either', [await p.shown('#f31Figures'), await p.shown('#f31ChartRelease')], [False, False])
    await p.drop([os.path.join(FIXTURE, 'in.dat')])
    c.check('a case that cannot be run: why, in the place of the chart', [await p.settle("document.getElementById('f31ChartReleaseEmpty').textContent", 'U238 is a source but has no release series (Input tab).'), await p.shown('#f31Figures')], ['U238 is a source but has no release series (Input tab).', False])


@part
async def rings(p, c):
    """Files to compare with, on the release and the unit responses."""
    await p.open()
    await drop_fixture(p)
    outts = (await p.saved(p.menu('release', 'out.ts')))[0][2]
    mol = "Object.entries(F31Page.getState().refs[0].data).map(([n, q]) => q)"
    marks = f"{BOX}.data.filter((t) => t.mode === 'markers')"
    await p.drop([temp('a<b>&c.ts', outts)])
    await p.need("F31Page.getState().refs.length", 1)
    c.check('a file\'s name is a name, whatever is in it', [await p.ev(f'{marks}.map((t) => t.name)'), await p.text('#f31RefName')], [[f'{n}, abc.ts' for n in ('U238', 'U234', 'Th230')], 'a<b>&c.ts'])
    top = await p.ev(f'{BOX}.layout.yaxis.range')
    high = await p.ev("Math.max(...F31Page.getState().result.peaks.map((q) => q.rate))")
    await p.drop([temp('high.csv', f'time (a),U238 (mol/a)\n1000,{high * 1e4}\n1e5,{high * 2e4}\n')])
    await p.need("document.getElementById('f31Message').textContent.includes('high.csv')")
    await p.press('#f31Message .f31-btn')
    await p.need("F31Page.getState().refs.length", 2)
    await p.show('release')
    await p.done()
    c.check('two of them: each with its own marks, and the axis high enough', [await p.ev(f'[...new Set({marks}.map((t) => t.marker.symbol))]'), await p.text('#f31RefName'), (await p.ev(f'{BOX}.layout.yaxis.range[1]')) >= top[1] + 4], [['circle-open', 'square-open'], '2 files', True])
    await p.choose('#f31Units', 'bq')
    c.check('in Bq/a an out.ts has its own numbers', await p.ev(f"(() => {{ const t = {marks}[0], q = F31Page.getState().refs[0].data.U238; return t.y.every((y) => q.some((r) => r[2] === y)); }})()"))
    await p.choose('#f31Units', 'mol')
    await p.press('#f31Figures tbody tr:nth-child(1) label')
    c.check('a nuclide that is not drawn has no marks either', await p.ev(f"{marks}.some((t) => t.name.startsWith('U238'))"), False)
    await p.press('#f31Figures tbody tr:nth-child(1) label')
    await p.press('label:has(#f31ShowRef)')
    c.check('left out by their tick', await p.ev(f'{marks}.length'), 0)
    await p.press('label:has(#f31ShowRef)')
    await p.choose('#f31Amounts', 'released')
    c.check('nor beside the amounts, which they are not', await p.ev(f'{marks}.length'), 0)
    await p.choose('#f31Amounts', 'rate')
    await p.choose('#f31Example', 'single')
    await p.done()
    c.check('against a case with none of their nuclides', await p.ev("[...document.querySelectorAll('#f31RefNote li')].map((l) => l.textContent)"), ['a<b>&c.ts has no nuclide of this case.', 'high.csv has no nuclide of this case.'])
    resp = (await p.saved(open_menu(p, 'responses', 'out.response')))[0][2]
    await p.choose('#f31Example', 'np')
    await p.done()
    pairs = (await p.saved(p.menu('responses', 'out.response')))[0][2]
    await p.drop([temp('pairs.response', pairs)])
    await p.need("F31Page.getState().refs.length", 3)
    c.check('unit responses are compared pair by pair', [await p.ev("document.getElementById('f31ChartResp').data.filter((t) => t.mode === 'markers').map((t) => t.name.split(', ')[0]).join()") == await p.ev("F31Page.getState().result.responses.map((r) => F31.pairName(r)).join()"), (await p.text('#f31RespNote')).startswith('Against pairs.response, the largest relative difference over values above 1e-3 of each peak: ')], [True, True])
    await p.choose('#f31Example', 'single')
    await p.done()
    c.check('one pair of a file with ten', [await p.ev("document.getElementById('f31ChartResp').data.length"), len(resp) > 0], [2, True])


# --- what is put into the case, looked at closely ---------------------------------------------------------------------

@part
async def dialog(p, c):
    """The dialog that puts in a nuclide or a chain: what it shows of each, what it adds, how it goes; and half-lives that take their time to come."""
    await p.open()
    await p.press('label:has(#f31Auto)')
    await p.show('input')
    q = 'F31Page.getState().kase.nuclides'
    # the decay data held back until they are let go
    await p.ev("{ const was = F31.script; const held = new Promise((ok) => { window.__go = ok; }); F31.script = (...a) => { const got = held.then(() => was(...a)); window.__came = got; return got; }; } 0")
    await p.press('#f31AddNuc')
    await p.type('Be10')
    await p.key('Tab')
    await p.fill(cell(5, 'thalf'), '5', 'Tab')
    await p.press('#f31AddNuc')
    await p.type('Se79m')
    await p.key('Tab')
    await p.press('#f31NucBody tr:nth-child(6) [data-act="remove"]')
    await p.press('#f31AddNuc')
    await p.type('Eu152')
    await p.key('Tab')

    seen, buttons = "document.getElementById('f31ChainSeen').textContent", "[document.getElementById('f31ChainAdd').disabled, document.getElementById('f31ChainPut').disabled]"
    await p.press('[data-on-click="f31:chain"]')
    c.check('opened: what to type, and nothing to add yet', [await p.settle(seen, 'Type a nuclide: U238, Ra-226, Be10.'), await p.ev(buttons)], ['Type a nuclide: U238, Ra-226, Be10.', [True, True]])
    await p.type('Bi-212')
    c.check('while the decay data come it says so', [await p.ev(seen), await p.ev(buttons)], ['The decay data are being fetched…', [True, True]])
    await p.ev('window.__go(); 0')
    c.check('with them it is seen, also what is typed meanwhile', (await p.until(seen, lambda s: 'Bi212' in str(s))).startswith('Bi212 1.01 h'))
    c.check('a half-life typed while its nuclide was looked up stays, and the others come', [await p.settle(f'Math.abs({q}[5].thalf / 13.54 - 1) < 0.01'), await p.ev(f'{q}.slice(4).map((n) => n.name)'), await p.ev(f'{q}[4].thalf')], [True, ['Be10', 'Eu152'], 5])

    # what it shows of a chain
    await p.fill('#f31ChainShort', '0')
    c.check('lives in minutes, hours, days and years, and how it branches', await p.settle(seen, 'Bi212 1.01 h → Po212 4.98e−9 min → Pb208, stableOf Bi212, 35.9 % becomes Tl208: here all of it becomes Po212.'), 'Bi212 1.01 h → Po212 4.98e−9 min → Pb208, stableOf Bi212, 35.9 % becomes Tl208: here all of it becomes Po212.')
    await p.fill('#f31ChainName', 'Rn222')
    await p.fill('#f31ChainShort', '1 d')
    want = 'Rn222 3.82 d → Pb210 22.2 a → Bi210 5.01 d → Po210 138 d → Pb206, stableLeft out, as they live shorter: Po218 3.1 min, Pb214 26.8 min, Bi214 19.9 min, Po214 2.74e−6 min.'
    c.check('what is left out, with its life', await p.settle(seen, want), want)
    await p.press('label:has(#f31ChainAll)')
    c.check('the nuclide alone, without its daughters: nothing else to say', [await p.settle(seen, 'Rn222 3.82 d'), await p.ev("document.getElementById('f31ChainShort').disabled")], ['Rn222 3.82 d', True])
    await p.fill('#f31ChainName', 'Cs137')
    c.check('of one that the page has a half-life for, that one', await p.settle(seen, 'Cs137 30.08 a'), 'Cs137 30.08 a')
    await p.fill('#f31ChainName', 'U233')
    c.check('one that the case has: it cannot be added, but put in the place of the others', [await p.settle(seen, 'U233 1.592e5 aU233 is in the case already.'), await p.ev(buttons)], ['U233 1.592e5 aU233 is in the case already.', [True, False]])
    await p.press('label:has(#f31ChainAll)')
    await p.fill('#f31ChainShort', 'soon')
    c.check('a time that is none', [await p.settle("(document.querySelector('#f31ChainDialog .f31-field-error') || {}).textContent", 'A time, in years or with its unit'), await p.ev(seen), await p.ev(buttons)], ['A time, in years or with its unit', '', [True, True]])
    await p.fill('#f31ChainShort', '1')

    # added to the case, or put in its place
    await p.fill('#f31ChainName', 'Pu241')
    await p.until(seen, lambda s: 'Pu241' in str(s))
    await p.press('#f31ChainAdd')
    c.check('added: it has a release, and stands after the others', [await p.ev(f'{q}.map((n) => [n.name, n.source, n.daughter]).slice(4)'), await p.ev("document.getElementById('f31ChainDialog').open")], [[['Be10', False, False], ['Eu152', False, False], ['Pu241', True, False]], False])
    c.check('nor for those that were there without one', (await p.text('#f31Status')).split(' The results')[0], 'Kd is 0 for Pu241: set it in the table.')
    await p.press('label:has(#f31Auto)')
    await p.done()
    c.check('the run before stays to be compared with: it is the same case', await p.ev('!!F31Page.getState().previous'))
    await p.press('[data-on-click="f31:chain"]')
    c.check('opened again, the name is ready to be typed over', await p.settle("[document.activeElement.id, document.activeElement.selectionStart, document.activeElement.selectionEnd]", ['f31ChainName', 0, 5]), ['f31ChainName', 0, 5])
    await p.type('Ra226')
    await p.until(seen, lambda s: 'Ra226' in str(s))
    await p.press('#f31ChainDialog .info-btn')
    await p.need("KvotInfo.current()", 'dlg:chain')
    await p.press('#f31ChainPut')
    c.check('put in the place of the others, the first with a release; what was open in the dialog goes with it', [await p.ev(f'{q}.map((n) => [n.name, n.source, n.daughter])'), await p.ev('KvotInfo.current()')], [[['Ra226', True, True], ['Pb210', False, False]], None])
    await p.done()
    c.check('that is another case, with no run before it', await p.ev('!!F31Page.getState().previous'), False)
    await p.press('[data-on-click="f31:chain"]')
    await p.settle(FOCUS, 'f31ChainName')
    await p.key('Escape')
    c.check('Escape shuts the dialog', await p.settle("document.getElementById('f31ChainDialog').open", False), False)

    # the page's own
    await p.choose('#f31Preset', '4n1')
    c.check('a chain of the page\'s own: the first has a release', [await p.ev(f'{q}.map((n) => [n.name, n.source, n.daughter])'), (await p.text('#f31Status')).split(' Running')[0]], [[['Cm245', True, True], ['Am241', False, True], ['Np237', False, True], ['U233', False, True], ['Th229', False, False]], 'Neptunium series 4N+1: Kd is 0 for Cm245, Am241, Np237, U233, Th229, which the case had no value for: set it in the table.'])
    await p.paste(cell(1, 'kd'), '1\n1\n0.05\n0.1\n0.5')
    await p.choose('#f31Preset', '4n1')
    c.check('and again, with a Kd for each', (await p.text('#f31Status')).startswith('Neptunium series 4N+1: loaded.'))
    await p.choose('#f31Preset', 'fp')
    c.check('nuclides that stand alone, each with a release', await p.ev(f'{q}.every((n) => n.source && !n.daughter) && {q}.length'), 12)

    # names that no list has, and half-lives near those of the list
    await p.press('#f31AddNuc')
    await p.fill(cell(13, 'thalf'), '5000', 'Tab')
    await p.fill(cell(13, 'name'), 'Xx99', 'Tab')
    await p.press('#f31AddNuc')
    await p.type('Zz98')
    await p.key('Tab')
    said = await p.until(MESSAGE, lambda s: 'half-life of' in str(s))
    c.check('one that no list has, with a half-life typed: nothing is asked for; without one it is', [said.split(':')[0], await p.ev(f'{q}[12].thalf')], ['The page does not know the half-life of Zz98', 5000])
    await p.press('#f31Message .f31-icon')
    await p.fill(cell(14, 'thalf'), '1.6e6', 'Tab')
    await p.fill(cell(14, 'name'), 'Be10', 'Tab')
    c.check('a typed one within a tenth of the list\'s is as good', [await p.ev(f'[{q}[13].name, {q}[13].thalf]'), await p.ev(MESSAGE)], [['Be10', 1.6e6], ''])
    await p.fill(cell(14, 'name'), 'Eu154', 'Tab')
    said = await p.until(MESSAGE, lambda s: 'ICRP' in str(s))
    c.check('one further off is remarked on', said, 'The half-life in the table is not that of ICRP Publication 107: Eu154 8.593 a.Use that×')


@part
async def shapes(p, c):
    """The release of a nuclide, by shapes and in every unit, and the way it is written; then what the next tube needs."""
    await p.open()
    await p.press('label:has(#f31Auto)')
    await p.show('input')
    await p.press('#f31SrcPick [data-name="Np237"]')
    of, per = 'F31Page.getState().kase.series.Np237', BQ / 2.144e6
    asks = "[...document.querySelectorAll('.f31-row')].filter((r) => r.querySelector('[id^=f31Shape]:is(input)') && r.getClientRects().length).map((r) => [...r.querySelector('label').childNodes].map((n) => n.textContent.trim()).filter(Boolean).join(' '))"
    wants = {'constant': ['from (a)', 'to (a)', 'rate {0}/a'], 'pulse': ['start (a)', 'duration (a)', 'amount {0}'], 'exponential': ['from (a)', 'to (a)', 'rate at first {0}/a', 'half-time (a)'], 'share': ['from (a)', 'to (a)', 'inventory then {0}', 'share leaving in a year']}
    for unit in ('mol', 'Bq'):
        await p.choose('#f31SeriesUnit', f'{unit}/a')
        for kind, want in wants.items():
            await p.choose('#f31ShapeKind', kind)
            c.check(f'what a shape asks for, {kind}, in {unit}/a', await p.ev(asks), [w.format(unit) for w in want])

    async def shape(kind, mode='replace', **values):
        await p.choose('#f31ShapeKind', kind)
        for f, v in values.items():
            await p.fill(f'#f31Shape{f}', v)
        await p.press(f'[data-on-click="f31:shape"][data-mode="{mode}"]')
        return await p.ev(of)
    bad = "[...document.querySelectorAll('.f31-row:has([id^=f31Shape]) .f31-field-error')].map((e) => [e.closest('.f31-row').querySelector('input').id.at(-1), e.textContent])"
    before = await p.ev(of)
    for kind, values, want in (('pulse', dict(A='10', B='0', C='1'), [['B', 'A time above 0']]), ('constant', dict(A='0', B='100', C='-1'), [['C', 'Above 0']]), ('exponential', dict(D='0', C='2'), [['D', 'Above 0']]),
                               ('share', dict(I='0', S='no'), [['I', 'Above 0'], ['S', 'A number']])):
        await shape(kind, **values)
        c.check(f'a {kind} that cannot be, at its field', [await p.ev(bad), await p.ev(of) == before], [want, True])
    await p.choose('#f31ShapeKind', 'constant')
    c.check('what was wrong with another shape is not of this one', await p.ev(bad), [])

    # in Bq/a, as moles
    def same(got, want):
        return len(got) == len(want) and all(near(a, b, 1e-9) for g, w in zip(got, want) for a, b in zip(g, w))
    c.check('a rate', same(await shape('constant', A='100', B='1100', C='1e6'), [[100, 0], [100, 1e6 / per], [1100, 1e6 / per], [1100, 0]]))
    c.check('and what is said of it', (await p.text('#f31Status')).split(' The results')[0], 'The release of Np237 is the shape: 4 points.')
    c.check('a pulse', same(await shape('pulse', 'add', A='500', B='100', C='1e8'), [[100, 0], [100, 1e6 / per], [500, 1e6 / per], [500, 2e6 / per], [600, 2e6 / per], [600, 1e6 / per], [1100, 1e6 / per], [1100, 0]]))
    c.check('and of that', (await p.text('#f31Status')).split(' The results')[0], 'The release of Np237 has the shape added to it: 8 points.')
    pts = await shape('exponential', A='0', B='1000', C='1e6', D='500')
    c.check('a decline', [near(max(y for _, y in pts), 1e6 / per, 1e-9), near(pts[-2][1], 0.25e6 / per, 1e-9)], [True, True])
    pts = await shape('share', A='0', B='1000', I='1e9', S='0,1 %')
    c.check('a share of an inventory, in %', [near(max(y for _, y in pts), 1e6 / per, 1e-9), near(pts[-2][1], 1e6 / per * math.exp(-1 - 1000 * math.log(2) / 2.144e6), 1e-9)], [True, True])
    c.check('a rate of nought is a release of nought', max(y for _, y in await shape('constant', A='0', B='10', C='0')), 0)
    await p.write('#f31SeriesText', '0 1e10\n1000 1e10')
    c.check('what is typed in Bq/a is shown as it was typed', await p.value('#f31SeriesText'), '0\t1e10\n1000\t1e10')
    await p.ev("window.__pick = [...document.querySelectorAll('#f31SrcPick button')]; 0")
    await p.fill('#f31Tw', '90', 'Tab')
    c.check('the buttons stay the same ones while the case changes, so that no press on them is lost', await p.ev("window.__pick.length === 2 && window.__pick.every((b) => b.isConnected)"))

    # tables with a heading
    await p.write('#f31SeriesText', 'time (ka)\tleak (kBq/a)\n0\t1\n2\t3\n')
    c.check('one column whose heading is no nuclide is for the one that is shown', [near(await p.ev(f'{of}[1][1]'), 3e3 / per, 1e-9), await p.ev(f'{of}[1][0]')], [True, 2000])
    c.check('and it is said how it was read', (await p.text('#f31Status')).split(' The results')[0], 'Np237 was read from kBq/a and times in ka.')
    await p.write('#f31SeriesText', 'time (a)\tPu239 (mol/a)\tCs137 (mol/a)\n0\t1\t2\n2\t3\t4\n')
    c.check('several, and none of the case', await p.text('.f31-row:has(#f31SeriesText) .f31-field-error'), 'Not used: the heading names Pu239, Cs137, which the case does not have.')
    await p.write('#f31SeriesText', 'time (a)\tPu239 (mol/a)\n0\t1\n2\t3\n')
    c.check('one that is a nuclide the case does not have is not taken for the one that is shown', await p.text('.f31-row:has(#f31SeriesText) .f31-field-error'), 'Not used: the heading names Pu239, which the case does not have.')
    await p.write('#f31SeriesText', 'time (ka)\tU233 (Bq/a)\n0\t1e5\n2\t1e5\n')
    c.check('another nuclide than the one shown: it is the one that is shown then', [await p.state('srcSel'), await p.ev("document.querySelector('#f31SrcPick .active').textContent"), (await p.text('#f31Status')).split(' The results')[0]], ['U233', 'U233', 'U233 was read from Bq/a and times in ka.'])

    # what has no such unit
    await p.fill(cell(3, 'thalf'), 'inf', 'Tab')
    off = "[...document.querySelectorAll('[data-on-click=\"f31:shape\"]')].map((b) => b.disabled)"
    c.check('a stable nuclide in Bq/a: no text, and no shape to put in', [await p.text('#f31SeriesNote'), await p.ev(off), await p.value('#f31SeriesText')], ['U233 is stable: it has no release in Bq/a.', [True, True], ''])
    await p.choose('#f31SeriesUnit', 'mol/a')
    await p.press('#f31SrcPick [data-name="U233"]')
    await p.choose('#f31ShapeKind', 'share')
    await p.fill('#f31ShapeB', '1000')
    await p.press('[data-on-click="f31:shape"][data-mode="replace"]')
    pts = await p.ev('F31Page.getState().kase.series.U233')
    c.check('a share of an inventory that does not decay', near(pts[-2][1] / pts[1][1] if pts[0][1] == 0 else pts[-2][1] / pts[0][1], math.exp(-1), 1e-6))
    await p.fill(cell(3, 'name'), 'Tracer', 'Tab')
    await p.choose('#f31SeriesUnit', 'g/a')
    c.check('a name without a mass number in g/a', [await p.text('#f31SeriesNote'), await p.ev(off)], ['The name Tracer has no mass number, which g/a takes.', [True, True]])
    await p.choose('#f31SeriesUnit', 'mol/a')

    # the next tube
    nxt = '[data-on-click="f31:nextTube"]'
    await p.press(nxt)
    c.check('the case has been changed since the run: that comes first', [await p.ev(MESSAGE), await p.state('kase.casename')], ['Run the case first: what leaves this tube is what enters the next.×', 'example4'])
    await p.choose('#f31Example', 'single')
    await p.press('label:has(#f31Auto)')
    await p.done()
    await p.write('#f31SeriesText', '0 0\n100 0')
    await p.done()
    await p.press(nxt)
    c.check('nothing leaves a tube that nothing enters', [await p.ev(MESSAGE), await p.state('kase.casename')], ['Nothing leaves this tube.×', await p.state('kase.casename')])
    await p.press('#f31Undo')
    await p.done()
    was = await p.state('kase.casename')
    for n in range(12):
        await p.ev(f"F31Page.getState().kept.push({{ id: F31.nextId(), name: 'run {n}', kase: F31.C.copy(F31Page.getState().kase), text: 'run {n}', result: null, hidden: true, slot: {n} }}); 0")
    await p.press(nxt)
    c.check('with twelve runs in Compare that of the tube before is not kept, and that is said', (await p.text('#f31Status')).split(' Running')[0], 'What left the tube is now what enters it: give the next tube’s travel time and the rest. Compare is full: the run of the tube before is not kept there.')
    await p.press('#f31Message .f31-btn')
    c.check('the message has the way back', await p.state('kase.casename'), was)
    await p.fill('#f31Tw', '-5', 'Tab')
    await p.done()
    c.check('with an empty output there is nothing to keep and no next tube', await p.ev(f"[...document.querySelectorAll('[data-on-click=\"f31:keep\"], {nxt}')].every((b) => b.disabled)"))

    # a source that has no release yet
    await p.drop([os.path.join(FIXTURE, 'in.dat')])
    await p.need('F31Page.getState().kase.casename', 'uchain')
    c.check('a source from in.dat alone has none', [await p.ev('F31Page.getState().kase.series.U238 || null'), await p.value('#f31SeriesText')], [None, ''])
    await p.choose('#f31ShapeKind', 'pulse')
    await p.fill('#f31ShapeA', '0')
    await p.fill('#f31ShapeB', '10')
    await p.fill('#f31ShapeC', '1')
    await p.press('[data-on-click="f31:shape"][data-mode="add"]')
    c.check('a shape added to it is it', await p.ev('F31Page.getState().kase.series.U238'), [[0, 0], [0, 0.1], [10, 0.1], [10, 0]])


# --- how a run goes ---------------------------------------------------------------------------------------------------

# What the workers answer is kept (in __late, when that is a list) until it is let go, or is made another answer (by
# __spoil); a worker made while __bad is set has a script that is not there; what is numbered as in __lose never reaches one,
# and the 30 s that one run among many may take are two.
LATE = """{ window.__ended = 0; window.__asked = 0; window.__late = null; window.__spoil = null; window.__bad = false; window.__lose = null;
  const W = window.Worker; window.Worker = class extends W {
    constructor(src) { super(window.__bad ? './farf31/js/not-there.js' : src); window.__last = this; }
    terminate() { window.__ended += 1; super.terminate(); }
    set onmessage(f) { super.onmessage = (ev) => { if (ev.data.type === 'progress') { f(ev); return; } const got = window.__spoil ? { data: window.__spoil(ev.data) } : ev; if (window.__late) window.__late.push(() => f(got)); else f(got); }; }
    postMessage(m, ...a) { if (m.id !== undefined) window.__asked += 1; if (![].concat(window.__lose).includes(m.id)) super.postMessage(m, ...a); } };
  const was = window.setTimeout; window.setTimeout = (f, ms, ...a) => was(f, ms === 30000 ? 2000 : ms, ...a); }"""
KEEP = 'window.__late = []; 0'
LET_GO = '{ const all = window.__late; window.__late = null; all.forEach((f) => f()); } 0'


@part
async def runs(p, c):
    """How a run goes: overtaken by the case, failed, stopped, not to be had at all; and many, of which some do not come to an end."""
    await p.open(before=LATE)
    tw, before = "F31Page.getState().result.input.params.tw", "(F31Page.getState().previous || { input: { params: { tw: 'none' } } }).input.params.tw"

    async def moment():
        """Longer than the page waits from a change to its run."""
        await p.ev('window.__t = performance.now(); 0')
        await p.settle('performance.now() - window.__t > 250')
    await p.choose('#f31Example', 'np')
    c.check('the example there is, chosen again: it has been run', [await p.ev('F31.busy()'), re.match(r'The example “[^”]+”\. Done in ', await p.text('#f31Status')) is not None], [False, True])
    await p.fill('#f31Tw', '200', 'Tab')
    c.check('and what is changed in it is compared with it', [await p.done(), await p.ev(tw), await p.ev(before)], [True, 200, 100])

    # not run as it changes
    await p.press('label:has(#f31Auto)')
    await p.fill('#f31Tw', '300', 'Tab')
    await p.ev(KEEP)
    await p.press('#f31Run')
    await p.need('window.__late.length', 1)
    await p.fill('#f31Tw', '400', 'Tab')
    await p.ev(LET_GO)
    c.check('changed while it ran: the results are of the case before, which it says', [await p.ev('F31.busy()'), await p.text('#f31Status'), await p.shown('#f31Stale'), await p.ev(tw)], [False, 'The case has been changed since this run began; press Run.', True, 300])
    await p.press('#f31StaleRun')
    c.check('run again they are of the case there is', [await p.done(), await p.ev(tw), await p.ev(before), await p.shown('#f31Stale')], [True, 400, 300, False])
    await p.fill('#f31Tw', '500', 'Tab')
    await p.ev(KEEP)
    await p.press('#f31Run')
    await p.need('window.__late.length', 1)
    await p.fill('#f31Tw', '600', 'Tab')
    await p.fill('#f31Tw', '500', 'Tab')
    await p.ev(LET_GO)
    c.check('changed back while it ran: they are', [await p.ev(DONE), await p.ev(tw), (await p.text('#f31Status')).startswith('Done in ')], [True, 500, True])
    await p.fill('#f31Tw', '510', 'Tab')
    await p.ev(KEEP)
    await p.press('#f31Run')
    await p.need('window.__late.length', 1)
    await p.write('#f31Casename', 'renamed')
    await p.write(cell(2, 'factor'), '1,1e-7')
    await p.ev(LET_GO)
    c.check('a name and a dose factor given while it ran are in it', [await p.ev(tw), await p.ev('(({ stale, kase }) => [stale, kase.casename, kase.nuclides.map((n) => n.factor)])(F31Page.getState().result)')], [510, [False, 'renamed', [None, 1.1e-7, None, None]]])

    # run as it changes: what is changed meanwhile waits for it
    await p.press('label:has(#f31Auto)')
    await p.ev(KEEP)
    await p.fill('#f31Tw', '700', 'Tab')
    await p.need('window.__late.length', 1)
    await p.ev('F31Page.getState().running.began += 1e6; 0')      # it has not gone on for long, however slow the test is
    await p.write('#f31Tw', '800')
    await moment()
    c.check('a change does not break off a run that has just begun', [await p.ev('window.__workers'), await p.ev('F31Page.getState().running.input.params.tw')], [1, 700])
    await p.ev(LET_GO)
    c.check('but is run after it', [await p.done(), await p.ev(tw), await p.ev(before)], [True, 800, 700])

    # one that fails
    await p.ev("window.__spoil = (m) => ({ id: m.id, type: 'error', message: 'the sky fell down.' }); 0")
    await p.fill('#f31Tw', '900', 'Tab')
    c.check('a run that fails: why, and that the results are old', [await p.settle(f'!F31.busy() && {STATUS}', 'The run failed: the sky fell down.'), await p.shown('#f31Stale'), await p.ev(tw)], ['The run failed: the sky fell down.', True, 800])
    await p.ev(KEEP)
    await p.press('#f31Run')
    await p.need('window.__late.length', 1)
    await p.ev('F31Page.getState().running.began += 1e6; window.__spoil = null; 0')
    await p.write('#f31Tw', '950')
    await moment()
    await p.ev(LET_GO)
    c.check('what was changed meanwhile is run all the same', [await p.done(), await p.ev(tw), await p.ev(before)], [True, 950, 800])
    await p.ev("window.__spoil = (m) => ({ id: m.id, type: 'error', message: 'again.' }); 0")
    await p.choose('#f31Example', 'single')
    await p.need(f'!F31.busy() && {STATUS}', 'The run failed: again.')
    await p.ev('window.__spoil = null; 0')
    await p.press('#f31Run')
    c.check('another case whose first run failed: the next is its first', [await p.done(), await p.ev(before)], [True, 'none'])

    # one that is stopped
    await p.ev(KEEP)
    await p.choose('#f31Example', 'np')
    await p.need('window.__late.length', 1)
    await p.press('#f31Stop')
    await p.ev('window.__late = null; 0')
    await p.press('#f31Run')
    c.check('and so it is of one whose first was stopped', [await p.done(), await p.ev(before)], [True, 'none'])
    await p.ev(KEEP)
    await p.fill('#f31Tw', '55', 'Tab')
    await p.need('window.__late.length', 1)
    await p.fill('#f31Tw', '66')
    await p.press('#f31Stop')
    await moment()
    c.check('Stop, pressed with a number just typed, stops that as well', [await p.ev('F31.busy()'), await p.text('#f31Status'), await p.state('kase.params.tw')], [False, 'Stopped.', 66])
    await p.ev('window.__late = null; 0')
    await p.press('#f31Run')
    await p.done()

    # a case that the model cannot calculate
    await p.fill('#f31Pe', 'inf', 'Tab')
    await p.done()
    await p.show('input')
    await p.fill(cell(1, 'ka'), '1 mm', 'Tab')
    why = 'Pe = infinity (plug flow) needs the same fracture retardation 1 + Ka aw for every member of a chain: Am241 and Np237 differ. Give a finite Peclet number.'
    c.check('a case that the model cannot calculate is not run, and why', [await p.ev('F31.busy()'), await p.text('#f31Status'), 'error' in await p.ev("document.getElementById('f31Status').className")], [False, why, True])
    await p.show('release')
    c.check('which stands over the results of the one before as well, with nothing to press', [await p.text('#f31StaleText'), await p.shown('#f31StaleRun')], [f'These are the results of the run before; the case as it is now cannot be run: {why}', False])
    await p.press('#f31Undo')
    c.check('undone, they are of the case again', [await p.shown('#f31Stale'), re.match(r'Undone: Ka of Am241\. Done in ', await p.text('#f31Status')) is not None], [False, True])

    # many
    await p.show('vary')
    await p.fill('#f31VarValues', '1e4 2e4 5e4 1e5 2e5', 'Enter')
    await p.ev("window.__lose = 3; window.__spoil = (m) => (m.id === 2 ? { id: 2, type: 'error', message: 'it is no good.' } : m); 0")
    await study(p)
    c.check('of many, one that fails and one that does not come to an end: the others are made', await p.ev(f"{STUDY}.runs.map((r) => r.error || 'made')"), ['made', 'it is no good.', 'it took more than 30 s', 'made', 'made'])
    c.check('and it says so', [await p.text('#f31VarSaid'), [r[1] for r in (await p.table('#f31VarRuns table'))[3:5]], await p.ev(f'{FIG % "B"}.data[0].x.length')], ['2 runs failed (it is no good.) and are left out.', ['it is no good.', 'it took more than 30 s'], 3])
    await p.ev('window.__lose = null; window.__spoil = null; 0')

    # workers whose script cannot be had, all of a sudden
    await p.ev(KEEP)
    await p.fill('#f31Tw', '77', 'Tab')
    await p.need('window.__late.length', 1)
    await p.press('#f31Stop')
    got = await p.ev("(() => { window.__late = null; window.__bad = true; F31.run(); const one = F31Page.getState().running.input; return new Promise((ok) => { F31.many([one, one, one], null, { done: (all) => ok(all.map((r) => r.peaks.length)) }); setTimeout(() => ok('never'), 20000); }); })()")
    c.check('a run and many at once, when the worker\'s script cannot be had: all are made', [got, await p.done(), await p.ev(tw)], [[4, 4, 4], True, 77])
# --- what is easily passed by -------------------------------------------------------------------------------------------

@part
async def answers(p, c):
    """What the page makes of a worker's answer that comes late, never, or with something to say; and the workers given back."""
    await p.open(before=LATE)
    tw, st, busy = 'F31Page.getState().result.input.params.tw', 'F31Page.getState()', 'F31.busy()'
    change = "{ F31Page.getState().kase.params.tw = %s; F31.commit('the travel time'); }"

    async def moment():
        await p.ev('window.__t = performance.now(); 0')
        await p.settle('performance.now() - window.__t > 250')

    async def under_way(value):
        await p.ev(KEEP)
        await p.fill('#f31Tw', str(value), 'Tab')
        await p.need('window.__late.length', 1)
        await p.ev('F31Page.getState().running.began += 1e6; 0')
    c.check('nothing to undo yet, and both buttons say so', await p.ev("['f31Undo', 'f31Redo'].map((i) => [document.getElementById(i).disabled, document.getElementById(i).title, document.getElementById(i).getAttribute('aria-label')])"), [[True, 'Nothing to undo', 'Undo'], [True, 'Nothing to redo', 'Redo']])
    c.check('Stop is there only while a case is run', await p.shown('#f31Stop'), False)
    await p.ev('F31.stop(); 0')
    c.check('pressed as the run ended, it says nothing', (await p.text('#f31Status')).startswith('Done in '))

    # one that takes its time
    await p.ev(KEEP)
    await p.fill('#f31Tw', '110', 'Tab')
    await p.need('window.__late.length', 1)
    c.check('a run that is not over at once: Stop, a bar, and what it says', [await p.shown('#f31Stop'), await p.settle("!document.getElementById('f31Progress').hidden"), (await p.text('#f31Status')).startswith('Running')], [True, True, True])
    await moment()
    await p.ev(LET_GO)
    await p.done()
    said = re.match(r'Done in ([\d.]+) s: \d+ output times, 10 unit responses; against de Hoog', await p.text('#f31Status'))
    c.check('over: they are gone, and it says how long it took', [await p.shown('#f31Stop'), await p.shown('#f31Progress'), bool(said) and float(said[1]) >= 0.25], [False, False, True])
    await p.fill('#f31Tw', '111', 'Tab')
    await p.done()
    await moment()
    c.check('one that is over at once has no bar afterwards either', await p.shown('#f31Progress'), False)

    c.check('what can be undone is in the button\'s name', await p.ev("document.getElementById('f31Undo').getAttribute('aria-label')"), 'Undo: the travel time')

    # how far it has come
    await p.ev('window.__hold = true; 0')
    await p.fill('#f31Tw', '112', 'Tab')
    await p.need(busy)
    tell = "(done) => window.__last.dispatchEvent(new MessageEvent('message', { data: { id: F31Page.getState().running.id, type: 'progress', done, n: 11, what: 'response Np237 from Am241' } }))"
    await p.need("!document.getElementById('f31Progress').hidden")
    await p.ev(f'({tell})(5); 0')
    c.check('the bar says how far, and the line what is being worked out', [await p.ev("document.getElementById('f31ProgressBar').style.width"), await p.text('#f31Status')], ['45.5%', 'Running: response Np237 from Am241…'])
    await p.press('#f31Stop')
    await p.ev('window.__hold = false; 0')
    await p.press('#f31Run')
    await p.done()

    # answers of runs that were let go of
    await under_way(120)
    await p.press('#f31Stop')
    await p.ev('window.__first = window.__late.shift(); window.__first(); 0')
    c.check('the answer of a run that was stopped comes to nothing', [await p.text('#f31Status'), await p.ev(tw)], ['Stopped.', 112])
    await under_way(130)
    await p.ev('window.__first(); 0')
    c.check('nor is it taken for that of the next', [await p.ev(busy), await p.ev(tw)], [True, 112])
    await p.ev(LET_GO)
    c.check('which has its own', [await p.done(), await p.ev(tw)], [True, 130])
    await p.ev('window.__old = window.__last; window.__late = []; 0')
    await p.fill('#f31Tw', '131', 'Tab')
    await p.need('window.__late.length', 1)
    await p.press('#f31Stop')
    await p.ev("window.__late = null; window.__old.dispatchEvent(new Event('error', { cancelable: true })); 0")
    made = await p.ev('window.__workers')
    await p.press('#f31Run')
    c.check('an error of a worker that was stopped says nothing of the next one', [await p.done(), await p.ev('window.__workers')], [True, made + 1])

    # changes on each other's heels
    asked = await p.ev('window.__asked')
    await p.ev(change % 140 + change % 141 + ' 0')
    c.check('two changes at once are one run', [await p.done(), await p.ev(tw), await p.ev('window.__asked') - asked], [True, 141, 1])
    c.check('one that is taken back at once is none', [await p.ev(f"(() => {{ {change % 142} F31.undo(); return {busy}; }})()"), await moment(), await p.ev('window.__asked') - asked], [False, None, 1])
    await p.ev(f"{{ {change % 143} F31Page.getState().kase.settings.tStart = 100; F31Page.getState().kase.settings.tEnd = 10; F31.commit('the end'); }} 0")
    await moment()
    why = 'The output is asked for from 100 to 10 a: the end must come after the start (Numerics and output).'
    c.check('nor is one that makes a case which cannot be run', [await p.ev(busy), await p.text('#f31Status'), await p.ev('window.__asked') - asked], [False, why, 1])
    await p.press('#f31Undo')
    await p.done()
    await under_way(150)
    got = await p.ev(f"(() => {{ {change % 151} const all = window.__late; window.__late = null; all.forEach((f) => f()); return document.getElementById('f31Status').textContent; }})()")
    c.check('changed as a run ends: nobody is asked to press Run, it is run', ['press Run' in got, await p.done(), await p.ev(tw)], [False, True, 151])
    await under_way(160)
    await p.press('#f31Undo')
    c.check('changed back while it ran: the results are those already, and the run is let go of', [await p.ev(busy), await p.ev(tw)], [False, 151])
    await p.ev(LET_GO)
    await under_way(161)
    await p.ev("F31Page.getState().kase.settings.tStart = 100; F31Page.getState().kase.settings.tEnd = 10; F31.commit('the end'); 0")
    await p.ev(LET_GO)
    c.check('made impossible while it ran: let go of as well', [await p.ev(busy), await p.text('#f31Status'), await p.ev(tw)], [False, why, 151])
    await p.press('#f31Undo')
    await p.done()
    await under_way(170)
    made = await p.ev('window.__workers')
    await p.ev('F31Page.getState().running.began -= 2e6; window.__late = null; 0')
    await p.fill('#f31Tw', '171', 'Tab')
    c.check('one that has gone on for long is broken off by a change', [await p.done(), await p.ev(tw), await p.ev('window.__workers') - made], [True, 171, 1])
    c.check('and no worker is left behind', await p.ev('window.__workers - window.__ended'), 1)

    # steps, and the run before
    await p.press('#f31Undo')
    await p.done()
    await p.press('#f31Redo')
    await p.done()
    c.check('a step on is called so', (await p.text('#f31Status')).startswith('Done again: the travel time. Done in '))
    before = await p.ev(f'{st}.previous.input.params.tw')
    await p.press('#f31Run')
    c.check('run again as it is, the run before stays the one before', [await p.done(), await p.ev(tw), await p.ev(f'{st}.previous.input.params.tw')], [True, 171, before])
    await p.choose('#f31Example', 'np')
    await p.done()
    await p.fill('#f31Tw', '55', 'Tab')
    await p.done()
    await p.press('#f31Undo')
    await p.done()
    await p.choose('#f31Example', 'np')
    c.check('the example there is, chosen again, has no run before it', [await p.done(), await p.ev(f'!!{st}.previous')], [True, False])
    await p.fill('#f31Eps', '-1', 'Tab')
    await p.press('#f31Undo')
    c.check('a step back takes a refused number away', [await p.value('#f31Eps'), await p.ev("document.getElementById('f31Eps').hasAttribute('aria-invalid')")], ['0.004', False])
    await p.done()

    # what a run says for itself
    async def says(value, change_, **more):
        await p.ev(f"window.__spoil = (m) => {{ const R = m.result; {change_} return m; }}; 0")
        await p.fill('#f31Tw', str(value), 'Tab')
        await p.done()
        text = await p.text('#f31Status')
        return [text.split('responses', 1)[1], await p.ev("document.getElementById('f31Status').className.split(' ')[1]")]
    one = "R.balance.failed = [{ i: 0, j: 0, integral: 1, expected: 2, rel: 0.5 }];"
    c.check('one note', await says(60, "R.check = null; R.notes = ['a'];"), ['; one note on the Summary.', 'ok'])
    c.check('two', await says(61, "R.check = null; R.notes = ['a', 'b'];"), ['; 2 notes on the Summary.', 'ok'])
    c.check('a response that failed, which its note does not double', await says(62, f"R.check = null; R.notes = ['a']; {one}"), ['; one response does not carry what leaves the tube, and the release is not reliable (see Summary).', 'warn'])
    c.check('several', (await says(63, f"R.check = null; {one} R.balance.failed.push(R.balance.failed[0]);"))[0], '; 2 responses do not carry what leaves the tube, and the release is not reliable (see Summary).')
    c.check('two methods that do not agree', await says(64, "R.notes = []; R.check = { method: 'dehoog', worst: 0.02 };"), ['; against de Hoog, the largest relative difference is 0.02.', 'warn'])
    await p.ev('window.__spoil = null; 0')

    # many: none left behind, and nothing said after the end
    await p.show('vary')
    await p.fill('#f31VarValues', '1e4 2e4 5e4 1e5 2e5 5e5', 'Enter')
    await p.ev('window.__lose = [0, 1, 2, 3]; 0')
    kept = await p.ev('window.__workers - window.__ended')
    await study(p)
    c.check('when no worker comes to an end, there are others for the rest', await p.ev(f"[{STUDY}.base, ...{STUDY}.runs].map((r) => (r.error ? 1 : 0)).reduce((a, b) => a + b)"), await p.ev('Math.min(4, Math.max(1, Math.min(4, navigator.hardwareConcurrency - 2)))'))
    await p.ev('window.__lose = null; 0')
    await study(p)
    await p.ev('window.__t = performance.now(); 0')
    await p.settle('performance.now() - window.__t > 2300')
    c.check('a study that is over stays as it is, and gives its workers back', [await p.ev(f'{STUDY}.runs.some((r) => r.error)'), await p.ev('window.__workers - window.__ended')], [False, kept])

    # no worker to be had: made here, and none asked for again
    await p.ev("window.__bad = true; F31Page.getState().running; 0")
    await p.show('release')
    await under_way(70)
    await p.press('#f31Stop')
    await p.ev('window.__late = null; 0')
    await p.press('#f31Run')
    await p.done()
    made = await p.ev('window.__workers')
    await p.fill('#f31Tw', '71', 'Tab')
    c.check('without its script the next runs are made here as well, and it is not asked for again', [await p.done(), await p.ev(tw), await p.ev('window.__workers') - made], [True, 71, 0])
    await p.fill('#f31Tw', '72', 'Tab')
    await p.done()
    await p.ev(f"{{ {change % 73} F31.run(); F31.stop(); }} 0")
    await moment()
    c.check('stopped before it began there', [await p.text('#f31Status'), await p.ev(tw)], ['Stopped.', 72])
    await p.ev("window.__run = Farf31Model.run; try { Farf31Model.run = () => { throw new Error('the sky fell down.'); }; } catch (e) { /* it is frozen */ } 0")
    if await p.ev('Farf31Model.run !== window.__run'):
        await p.press('#f31Run')
        c.check('one that fails there: why', await p.settle(STATUS, 'The run failed: the sky fell down.'), 'The run failed: the sky fell down.')


@part
async def unready(p, c):
    """A case that has just come and cannot be run yet, and one with a single response."""
    await p.open()
    await p.choose('#f31Example', 'single')
    await p.done()
    c.check('one response is one', ', 1 unit response;' in await p.text('#f31Status'))
    await p.drop([os.path.join(FIXTURE, 'in.dat')])
    why = 'U238 is a source but has no release series (Input tab).'
    c.check('what was read, and what it lacks', await p.settle(STATUS, f'in.dat read. {why}'), f'in.dat read. {why}')
    await p.press('#f31Run')
    c.check('Run says why there is none', await p.settle(STATUS, why), why)
    await p.press('label:has(#f31Auto)')
    await p.fill('#f31Tw', '77', 'Tab')
    await p.show('input')
    await p.write('#f31SeriesText', '0 1e-3\n1000 1e-3')
    for n in range(2, await p.ev('F31Page.getState().kase.nuclides.length') + 1):
        if await p.ev(f"document.querySelector('{cell(n, 'source')}').checked"):
            await p.press(cell(n, 'source'))
    c.check('ready, with no results to show: only that Run is to be pressed', re.fullmatch(r'Changed: [^.]+\. Press Run\.', await p.text('#f31Status')) is not None)


SLOTS = "(() => { const e = document.createElement('i'), rgb = (h) => { e.style.background = h; return e.style.background; }; return [...document.querySelectorAll('#f31NucBody .f31-dot')].map((d) => [0, 1, 2, 3, 4, 5, 6, 7].findIndex((q) => rgb(F31.color(q)) === d.style.background)); })()"


@part
async def hues(p, c):
    """A colour for each nuclide, which it keeps while others come and go."""
    await p.open()
    await p.press('label:has(#f31Auto)')       # the results stay those of the case before until it is run
    await p.show('input')

    async def add(name):
        await p.press('#f31AddNuc')
        await p.type(name)
        await p.key('Tab')
    c.check('the first four, in their order', await p.ev(SLOTS), [0, 1, 2, 3])
    await p.press('#f31NucBody tr:nth-child(2) [data-act="remove"]')
    await add('I129')
    c.check('one more while the one taken out is still in the results: a colour that neither has', await p.ev(SLOTS), [0, 2, 3, 4])
    await p.press('#f31Run')
    await p.done()
    await add('Cs137')
    c.check('and when it is gone from there, its colour', await p.ev(SLOTS), [0, 2, 3, 4, 1])
    for name in ('Cl36', 'C14', 'Ni59'):
        await add(name)
    c.check('eight', await p.ev(SLOTS), [0, 2, 3, 4, 1, 5, 6, 7])
    await p.press(cell(7, 'source'))
    await p.write('#f31SeriesText', '0 1e-3\n1000 1e-3')
    await p.press('#f31Run')
    await p.done()
    await p.press('#f31NucBody tr:nth-child(7) [data-act="remove"]')
    await add('Se79')
    c.check('a ninth in the place of one that is only in the results gets that one\'s colour, not dashes', await p.ev(SLOTS), [0, 2, 3, 4, 1, 5, 7, 6])
    await p.show('release')
    c.check('and that one is drawn with dashes until the case is run', await p.ev(f"{BOX}.data.find((t) => t.name === 'C14').line.dash"), 'longdash')
    await p.choose('#f31Example', 'radium')
    await p.show('input')
    c.check('another case begins with the first again', await p.ev(SLOTS), [0, 1, 2][:await p.ev('F31Page.getState().kase.nuclides.length')])


@part
async def details(p, c):
    """What is said under the pointer, axes for odd cases, pictures, ticks kept at once, files of responses."""
    await p.open()

    async def over(box, x, y):
        """The label when the pointer is on the point (x, y) of a chart."""
        at = await p.ev(f"(() => {{ const b = {box}; b.scrollIntoView({{ block: 'center' }}); const r = b.getBoundingClientRect(), l = b._fullLayout, d = (a, v) => a._offset + a.d2p(v); return [r.left + d(l.xaxis, {x!r}), r.top + d(l.yaxis, {y!r})]; }})()")
        await p.mouse('mouseMoved', at[0] - 4, at[1])
        await p.mouse('mouseMoved', *at)
        return await p.until(f"[...{box}.querySelectorAll('.hoverlayer text')].map((t) => t.textContent)", lambda q: isinstance(q, list) and len(q) > 0)
    x, y = await p.ev(f"(() => {{ const t = {BOX}.data.find((q) => q.name === 'Np237'), k = t.y.indexOf(Math.max(...t.y)); return [t.x[k], t.y[k]]; }})()")
    said = await over(BOX, x, y)
    c.check('under the pointer each line has its name and its value, once', [s.split(' : ')[0] for s in said[1:]] == ['Np237', 'U233', 'Th229'] and await p.ev(f"{json.dumps(said[1:])}.every((s) => {{ const [n, v] = s.split(' : '); return {BOX}.data.find((t) => t.name === n).text.includes(v); }})"))

    # the legend after a second change, when it has the same columns
    await p.fill('#f31F', '9e4', 'Tab')
    await p.done()
    await p.fill('#f31F', '7e4', 'Tab')
    await p.done()
    t, pk = await p.table(LEGEND), await p.ev('F31Page.getState().result.peaks.map((q) => q.rate)')
    c.check('the legend\'s numbers go with every change', [near(r[1], v) for r, v in zip(t[1:], pk)], [True] * 4)

    # axes
    await p.fill('#f31Line', '1e6 far', 'Enter')
    c.check('a line far above: the axis goes up to it', await p.ev(f'{BOX}.layout.yaxis.range[1]'), 7)
    await p.fill('#f31Line', '', 'Enter')
    await p.ev(f"Plotly.relayout({BOX}, {{ 'xaxis.range[0]': 4, 'xaxis.range[1]': 5 }}).then(() => 0)")
    await p.choose('#f31Example', 'single')
    await p.done()
    c.check('another case is another chart: all of it is seen', [await p.shown('.f31-whole'), await p.ev(f'{BOX}.layout.xaxis.range[1] === 5')], [False, False])
    await p.choose('#f31Example', 'np')
    await p.done()
    wide = await p.ev(f'{BOX}.layout.xaxis.tickvals.length')
    await p.size(390, 844)
    c.check('a chart made narrower has fewer marks by itself', await p.until(f'{BOX}.layout.xaxis.tickvals.length', lambda n: n and n < wide) < wide)
    await p.size(1500, 950)

    # what enters, beside what comes out
    await p.press('label:has(#f31ShowIn)')
    await p.show('input')
    await p.write('#f31SeriesText', '0 1e-3\n1e7 1e-3')
    await p.done()
    await p.show('release')
    into = f"{BOX}.data.filter((t) => t.name.endsWith(' into the tube'))"
    c.check('a long release is drawn from where the first line begins', await p.ev(f"{into}[0].x[0] === Math.min(...{BOX}.data.filter((t) => !/ (into the tube|the run before)$/.test(t.name)).flatMap((t) => t.x))"))
    await p.choose('#f31Amounts', 'released')
    c.check('but not beside amounts', await p.ev(f'{into}.length'), 0)
    await p.choose('#f31Amounts', 'rate')
    await p.press('label:has(#f31ShowIn)')

    # a run before that has less in it
    before = f"{BOX}.data.filter((t) => / the run before$/.test(t.name)).map((t) => t.name.split(',')[0])"
    await p.press('label:has(#f31Auto)')
    await p.show('input')
    await p.press('#f31AddNuc')
    await p.type('I129')
    await p.key('Tab')
    await p.press('#f31Run')
    await p.done()
    await p.show('release')
    await p.choose('#f31Units', 'bq')
    c.check('a nuclide that the run before did not have has no line and no ratio of it', [await p.ev(before), (await p.table(LEGEND))[5][-1], p.errors], [['Am241', 'Np237', 'U233', 'Th229'], '–', []])
    await p.press('label:has(#f31Sum)')
    for tw in ('-1', '100'):
        await p.fill('#f31Tw', tw, 'Tab')
        await p.press('#f31Run')
        await p.done()
    t = await p.table(LEGEND)
    c.check('nor is there any against a run that gave nothing', [t[0][-1], {r[-1] for r in t[1:]}, p.errors], ['peak now / before', {'–'}, []])
    await p.press('label:has(#f31Auto)')

    # pictures
    [(_, _, svg)] = await p.saved(p.menu('release', 'Drawing (SVG)'))
    svg = svg.decode()
    words = [re.sub(r'<[^>]*>|\u200b', '', w) for w in re.findall(r'<g class="xtick"><text[^>]*>(.*?)</text>', svg)]
    c.check('a drawing has a white ground, and powers of ten along it', ['fill: rgb(255, 255, 255)' in re.search(r'<rect[^>]*>', svg)[0], len(words) > 2 and all(re.fullmatch(r'10−?\d+|1|10', w) for w in words)], [True, True])
    [(_, _, png)] = await p.saved(p.menu('release', 'Picture (PNG)'))
    c.check('a picture is 2000 by 1200', [int.from_bytes(png[16:20], 'big'), int.from_bytes(png[20:24], 'big')], [2000, 1200])

    # ticks, the last thing before the page is left
    await p.choose('#f31Example', 'np')
    await p.done()
    await p.press('#f31Figures tbody tr:nth-child(2) label')
    await p.goto()
    c.check('a nuclide that is not drawn stays so', await p.state('hiddenNuclides'), {'Np237': True})
    await p.press('#f31Figures tbody tr:nth-child(2) label')
    await p.show('responses')
    await p.press('#f31Pairs label:nth-child(2)')
    await p.goto()
    c.check('and so does a response', len(await p.state('hiddenPairs')), 1)
    await p.press('#f31Pairs label:nth-child(2)')

    # responses from a file
    resp = (await p.saved(open_menu(p, 'responses', 'out.response')))[0][2].decode()
    await p.drop([temp('pairs.response', resp)])
    await p.need('F31Page.getState().refs.length', 1)
    c.check('each of the file\'s lies on its own line', await p.ev("(() => { const b = document.getElementById('f31ChartResp'); return F31Page.getState().result.responses.map((r) => { const m = b.data.find((t) => t.name === F31.pairName(r) + ', pairs.response'); return !!m && m.y.every((y, k) => Math.abs(F31.R.responseAt(r, m.x[k]) - y) <= 5e-3 * r.peak); }); })()"), [True] * 10)
    await p.choose('#f31Example', 'single')
    await p.done()
    last = ' NPRESP' + resp.split(' NPRESP')[-1]
    await p.drop([temp('other.response', last)])
    await p.need('F31Page.getState().refs.length', 2)
    c.check('one of which the case has none', await p.ev("[...document.querySelectorAll('#f31RespNote li')].at(-1).textContent"), 'other.response has no response of this case’s chains: it numbers the nuclides as in.dat has them.')

    # units of what enters
    await p.show('input')
    await p.choose('#f31SeriesUnit', 'g/a')
    await p.fill(cell(1, 'name'), 'Tracer', 'Tab')
    c.check('a name without a mass number: no line in g/a, and why', await p.settle("document.getElementById('f31ChartInputEmpty').textContent", 'None of the releases can be given in g/a.'), 'None of the releases can be given in g/a.')
    await p.press('#f31Undo')
    unit = "[document.getElementById('f31ShapeUnitC').textContent, document.getElementById('f31ShapeUnitI').textContent]"
    c.check('the shapes ask in the unit chosen', await p.ev(unit), ['g/a', 'g'])
    await p.choose('#f31SeriesUnit', 'Bq/a')
    typed = '\n'.join(f'{q}\t{q * 1.1:.1f}e7' for q in range(1, 40))
    await p.write('#f31SeriesText', typed)
    c.check('and as it is given in Bq/a', await p.ev(unit), ['Bq/a', 'Bq'])
    shown = await p.value('#f31SeriesText')
    c.check('what is typed there comes back without a tail of digits', max(len(line) for line in shown.split('\n')) < 14)
    inp = "document.getElementById('f31ChartInput').data[0].mode"
    c.check('few points are marked', await p.ev(inp), 'lines+markers')
    await p.write('#f31SeriesText', '\n'.join(f'{q}\t1e7' for q in range(80)))
    c.check('many are a line', await p.ev(inp), 'lines')
    await p.done()

    # a release that is shown keeps being shown under another name
    await p.choose('#f31Example', 'np')
    await p.done()
    await p.press('#f31SrcPick [data-name="Np237"]')
    await p.fill(cell(2, 'name'), 'Tc99', 'Tab')
    c.check('the second release, its nuclide renamed, is still the one shown', await p.state('srcSel'), 'Tc99')
    # half-lives from two places, said apart
    await p.fill(cell(3, 'name'), 'Eu154', 'Tab')
    await p.need('Math.abs(F31Page.getState().kase.nuclides[2].thalf / 8.593 - 1) < 0.01')
    await p.paste(cell(3, 'name'), 'Cs137\nEu155')
    said = await p.until(STATUS, lambda s: 'Eu155' in str(s))
    c.check('half-lives of the page and of the list, each by its name', [bool(re.match(r'The page’s own half-life: Cs137 30\.08 a\. By ICRP Publication 107: Eu155 4\.\d+ a\.', said))], [True])
    await p.ev("document.querySelector('#f31Message .f31-icon')?.click(); 0")
    await p.press('#f31AddNuc')
    await p.fill(cell(5, 'thalf'), '5000', 'Tab')
    await p.fill(cell(5, 'name'), 'Xx99', 'Tab')
    c.check('a name that no list has, with its half-life typed before: nothing is asked', await p.ev(MESSAGE), '')
    # Escape in the dialog, from a field
    await p.press('[data-on-click="f31:chain"]')
    await p.press('#f31ChainDialog .info-btn')
    await p.need('KvotInfo.current()', 'dlg:chain')
    await p.press('#f31ChainName')
    await p.key('Escape')
    c.check('Escape in a field of the dialog shuts what is said of it first', await p.ev("[KvotInfo.current(), document.getElementById('f31ChainDialog').open]"), [None, True])
    await p.key('Escape')

    # a sum of one nuclide, in Compare and Variations
    await p.choose('#f31Example', 'np')
    await p.done()
    await p.show('compare')
    await p.press('#f31CmpAll:not([hidden]) #f31CmpKeep, #f31CmpNone:not([hidden]) [data-on-click="f31:keep"]')
    await p.choose('#f31CmpUnits', 'bq')
    await p.choose('#f31CmpOf', '*sum')
    await p.show('vary')
    await study(p)
    await p.choose('#f31VarOf', '*sum')
    await p.choose('#f31Example', 'single')
    await p.done()
    await study(p)
    c.check('the sum was chosen and there is one nuclide: it is that one', [await p.value('#f31VarOf'), await p.shown('#f31ChartVaryA')], ['I129', True])
    await p.show('compare')
    await p.press('#f31CmpKeep')
    await p.press('#f31CmpList tbody tr:nth-child(2) .f31-row-tools .f31-icon')
    c.check('in Compare too', [await p.value('#f31CmpOf'), await p.shown('#f31ChartCompare')], ['I129', True])

    # each input by a small factor
    await p.show('vary')
    await p.press('#f31VarKind [data-kind="each"]')
    await p.fill('#f31VarBy', '1.1', 'Enter')
    await study(p)
    a = FIG % 'A'
    await p.settle(f"Math.round({a}.querySelector('.main-svg').getBoundingClientRect().width)", 860)
    c.check('small changes: marks along the axis, factors with three digits, and as wide as there is room for', await p.ev(f"(() => {{ const b = {a}, x = b.layout.xaxis.ticktext, w = b.data.filter((t) => t.mode === 'text').flatMap((t) => t.text).filter(Boolean); return [x.length > 2 && x.includes('1'), w.length > 0 && !w.some((s) => s.trim() === '×1'), b.clientWidth, Math.round(b.querySelector('.main-svg').getBoundingClientRect().width)]; }})()"), [True, True, 860, 860])
    # one input: the label is the sentence alone
    await p.press('#f31VarKind [data-kind="range"]')
    await study(p)
    b = FIG % 'B'
    x, y = await p.ev(f'[{b}.data[0].x[4], {b}.data[0].y[4]]')
    said = await over(b, x, y)
    c.check('beside a point of the figure stands its sentence, and nothing else', [len(said), said[0].count(': ')], [1, 1])
    await p.press('#f31VarKind [data-kind="random"]')
    await p.fill('#f31VarN', '20', 'Tab')
    await study(p)
    c.check('the bands have their colour in the key', await p.ev(f"(() => {{ const e = document.createElement('i'), rgb = (h) => {{ e.style.background = h; return e.style.background; }}, k = [...document.querySelectorAll('#f31VarFigs .f31-key-fill')].map((s) => s.style.background), f = {a}.data.filter((t) => t.fill === 'tonexty').map((t) => rgb(t.fillcolor)); return [k.length, k.every((v, q) => v !== '' && v === f[q])]; }})()"), [2, True])
@part
async def mixed(p, c):
    """Files to compare with while runs come and go, several files at once, and the list of what was read."""
    await p.open()
    csv_text = (await p.saved(p.menu('release', 'CSV')))[0][2]
    out = "F31Page.getState().refs.map((r) => (r.comparison || []).map((q) => q.w6 < 1e-3))"
    await p.show('compare')
    await p.press('#f31CmpNone [data-on-click="f31:keep"]')
    await p.give('#f31CmpFile', [temp('own.csv', csv_text)])
    await p.need('F31Page.getState().refs.length', 1)
    c.check('a file of the run itself is as the run', await p.ev(out), [[True] * 4])
    await p.press('#f31CmpList tbody tr:nth-child(3) .f31-row-tools .f31-icon')
    await p.fill('#f31F', '2e5', 'Tab')
    await p.done()
    await p.press('#f31Message .f31-btn')
    c.check('taken out, and brought back after another run: it is held against that one', await p.ev(out), [[False] * 4])

    # a case and a table let go together on the Compare tab: the table is read with that case's half-lives
    kase = json.loads(await p.ev(KASE))
    kase['casename'] = 'other'
    kase['nuclides'][1]['thalf'] = 4.288e6
    await p.drop([temp('table.csv', 'time (a),Np237 (Bq/a)\n1000,1e6\n2000,1e6\n'), temp('case.json', json.dumps({'app': 'kvot-farf31', 'kind': 'case', 'version': 2, 'kase': kase}))])
    await p.need('F31Page.getState().refs.length', 2)
    got = await p.ev("[F31Page.getState().kase.casename, F31Page.getState().refs[1].data.NP237[0][1]]")
    c.check('a case and a table let go together: the numbers are read with the half-lives of that case', [got[0], near(got[1], 1e6 * 4.288e6 / BQ, 1e-6)], ['other', True])
    await p.done()
    for q in range(7):
        await p.drop([temp(f'n{q}.par', f'TW {100 + q}\n')])
        await p.need(f"F31Page.getState().kase.params.tw", 100 + q)
    c.check('the last six files read are listed', await p.ev("[...document.querySelectorAll('#f31FileList .f31-file-name')].map((e) => e.textContent)"), [f'n{q}.par' for q in range(1, 7)] + ['own.csv, compared', 'table.csv, compared'])


@part
async def held(p, c):
    """What is drawn of a run and a file held against the case: hidden, read again, as amounts, as a share, and with no run at all."""
    await p.open()
    csv_text = (await p.saved(p.menu('release', 'CSV')))[0][2]
    lines = "(document.getElementById('f31ChartCompare').data || []).map((t) => t.name)"
    said = '#f31ChartCompareEmpty'
    await p.show('compare')
    await p.press('#f31CmpNone [data-on-click="f31:keep"]')
    await p.fill('#f31Tw', '200', 'Tab')
    await p.done()
    await p.give('#f31CmpFile', [temp('held.csv', csv_text)])
    c.check('the case, a run and a file are drawn', await p.settle(lines, ['the case now', 'example4', 'held.csv']), ['the case now', 'example4', 'held.csv'])
    points = "F31Page.getState().refs.length && Object.values(F31Page.getState().refs.at(-1).data)[0].length"
    colour, was = await p.ev('F31Page.getState().refs[0].slot'), await p.ev(points)
    await p.give('#f31CmpFile', [temp('held.csv', csv_text.decode().rsplit('\n', 40)[0] + '\n')])
    await p.need(f'{points} < {was}')
    c.check('a file of the same name takes the place of the one before, and its colour', [await p.ev('F31Page.getState().refs.map((r) => r.slot)'), await p.settle(lines, ['the case now', 'example4', 'held.csv'])], [[colour], ['the case now', 'example4', 'held.csv']])
    await p.press('#f31CmpList tbody tr:nth-child(3) input[type="checkbox"]')
    c.check('a file that is not ticked is not drawn', await p.settle(lines, ['the case now', 'example4']), ['the case now', 'example4'])
    await p.press('#f31CmpList tbody tr:nth-child(3) input[type="checkbox"]')
    await p.press('#f31CmpList tbody tr:nth-child(1) input[type="checkbox"]')
    c.check('nor the case itself', await p.settle(lines, ['example4', 'held.csv']), ['example4', 'held.csv'])
    await p.press('#f31CmpList tbody tr:nth-child(1) input[type="checkbox"]')
    await p.choose('#f31CmpDraw', 'released')
    c.check('amounts released are those of the runs: a file has rates', await p.settle(lines, ['the case now', 'example4']), ['the case now', 'example4'])
    await p.choose('#f31CmpUnits', 'bq')
    await p.choose('#f31CmpOf', '*sum')
    await p.choose('#f31CmpDraw', 'ratio')
    got = await p.settle("(() => { const t = document.getElementById('f31ChartCompare').data.find((d) => d.name === 'example4'), s = F31Page.getState(), k = t.x.length >> 1, all = (R) => R.names.reduce((a, n, i) => a + F31.R.valueAt(R, i, t.x[k]) * F31.R.scale(R, i, 'bq', F31.factorsOf(R)), 0); return Math.abs(t.y[k] / (all(s.kept[0].result) / all(s.result)) - 1) < 1e-6; })()", True)
    c.check('the sum of a run over that of the case', got)
    c.check('and the axis says what it is', await p.ev("document.getElementById('f31ChartCompare').layout.yaxis.title.text"), 'release over that of the case now (sum)')
    want = await p.ev("(() => { const s = F31Page.getState(); return [s.result, s.kept[0].result].map((R) => { const f = F31.factorsOf(R), q = F31.R.totalPeak(R, 'bq', f); return [q.rate, q.t, F31.R.cumulative(R.times, F31.R.total(R, 'bq', f)).at(-1)]; }); })()")
    t = await p.table('#f31CmpList table')
    c.check('the table has the peak and the amount of the sum of each', [[near(r[k + 1], w[k]) for k in range(3)] for r, w in zip(t[1:3], want)], [[True] * 3] * 2)
    await p.choose('#f31CmpUnits', 'sv')
    c.check('nor a peak or an amount in the table', [r[1:4] for r in (await p.table('#f31CmpList table'))[1:3]], [['–'] * 3] * 2)
    c.check('with no dose factor there is nothing to divide by', await p.settle(f"document.querySelector('{said}').textContent", 'The case has no sum in Sv/a.'), 'The case has no sum in Sv/a.')


@part
async def together(p, c):
    """The highest of all tubes together and of a mean, against the releases themselves; and the numbers of a study that are refused in their fields."""
    # the highest of a weighted sum of whole runs of their own: a grid of times, then closer around the best
    highest = """((jobs, share, i) => {
      const runs = jobs.map((j) => %s(j.input)), at = (t) => runs.reduce((a, R, q) => a + (t >= R.times[0] && t <= R.times.at(-1) ? share[q] * F31.R.valueAt(R, i, t) : 0), 0);
      let lo = Math.log(1), hi = Math.log(1e8), best = 0;
      for (let go = 0; go < 6; go++) {
        const n = go ? 20 : 400, d = (hi - lo) / n; let top = -1;
        for (let k = 0; k <= n; k++) { const v = at(Math.exp(lo + k * d)); if (v > top) { top = v; best = lo + k * d; } }
        lo = best - d; hi = best + d;
      }
      return [at(Math.exp(best)), Math.exp(best)];
    })""" % WHOLE
    await p.open()
    await p.show('vary')
    await p.press('#f31VarKind [data-kind="table"]')
    await p.write('#f31TubesText', 'name\ttw (a)\tF (a/m)\tweight\nA\t35\t4e4\t0,2\nB\t120\t3e5\t0,5\nC\t60\t1e5\t0,3\n')
    await study(p)
    i = await p.ev(f"{STUDY}.nuclides.findIndex((n) => n.name === document.getElementById('f31VarOf').value)")
    want = await p.ev(f'{highest}({STUDY}.jobs, [0.2, 0.5, 0.3], {i})')
    t = await p.table('#f31VarStats table')
    c.check('the highest of all of the tubes together, and when', [t[1][0], near(t[1][1], want[0], 1e-3), near(t[2][1], want[1], 1e-2)], ['all of the tubes together, highest (mol/a)', True, True])
    c.note(f'the highest of the tubes together: {t[1][1]} at {t[2][1]} a, {want[0]:.5g} at {want[1]:.5g} a by whole runs')

    await p.press('#f31VarKind [data-kind="random"]')
    draws = 'F31Page.getState().plan.random'
    was = await p.ev(f'JSON.stringify({draws})')
    refused = "[...document.querySelectorAll('#f31VarSetup .f31-field-error')].map((e) => e.textContent)"
    for field, typed, why in (('#f31VarN', '1', 'A whole number from 2 to '), ('#f31VarN', '12,5', 'A whole number from 2 to '), ('#f31VarN', 'many', 'A whole number from 2 to '), ('#f31VarSeed', '-3', 'A whole number from 0 to '), ('#f31Draw0p0', 'low', 'A number')):
        before = await p.value(field)
        await p.fill(field, typed, 'Tab')
        got = await p.ev(refused)
        c.check(f'{field} does not take “{typed}”: it says why, and the study stays', [len(got), bool(got) and why in got[0], await p.ev(f'JSON.stringify({draws})') == was], [1, True, True])
        await p.fill(field, before, 'Tab')
        c.check('until it is put right', await p.ev(refused), [])
    await p.fill('#f31VarN', '12', 'Tab')
    await study(p)
    i = await p.ev(f"{STUDY}.nuclides.findIndex((n) => n.name === document.getElementById('f31VarOf').value)")
    want = await p.ev(f'{highest}({STUDY}.jobs, Array(12).fill(1 / 12), {i})')
    got = (await p.table('#f31VarStats table'))[1]
    c.check('the highest of the mean of twelve runs, and when', [got[0], near(got[1].split(' at ')[0], want[0], 1e-3), near(got[1].split(' at ')[1].split(' ')[0], want[1], 1e-2)], ['highest of the mean release (mol/a)', True, True])
    c.note(f'the highest of the mean: {got[1]}, {want[0]:.5g} at {want[1]:.5g} a by whole runs')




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
        gate = asyncio.Semaphore(1 if browser.webkit else int(os.environ.get('F31_TABS', '4')))
        got = []
        for job in asyncio.as_completed([one(browser, n, gate) for n in (names or PARTS)]):
            c = await job
            got.append(c)
            quiet = os.environ.get('F31_QUIET') and not c.failed
            print(f'--- {c.part}: {c.n - len(c.failed)} of {c.n}, {c.seconds:.0f} s' + ('' if quiet else '\n' + '\n'.join(c.lines)), flush=True)
        pump.cancel()
    n, failed = sum(c.n for c in got), [f for c in got for f in c.failed]
    print(f'\n{n - len(failed)} of {n} checks passed in {time.monotonic() - began:.0f} s' + (':\n  FAILED: ' + '\n  FAILED: '.join(failed) if failed else '.'))
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main(sys.argv[1:])))

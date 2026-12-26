#!/usr/bin/env python3
"""distributions.html's work from its data to its report, in headless Chrome:
files of data opened, values that are only limits fitted, a set given a title
and notes, the worked examples, tables taken to Excel, the report and what is
printed, and the charts under a mouse, a finger and a window that changes.

test-parts.mjs has the rules (what is read of a file, what a limit does to a
fit, a file's name); this proves that a person gets them: with files of their
own bytes, a real mouse, workbooks unpacked, and sheets of paper counted.

Eight parts, each in a tab and a storage of its own, three at a time:

  files   limits   titles   examples   excel   report   paper   charts

All of them, or those named:

    python3 distributions/tests/test-work.py
    python3 distributions/tests/test-work.py files report

Start the server and the browser as for test-ui.py (README.md); browser.py is
what the browser tests share. The workbooks need cdnjs, where JSZip is. Exit
status 0 when every check passes.
"""
import asyncio
import base64
import contextlib
import html
import io
import json
import os
import re
import shutil
import subprocess
import tempfile
import zipfile
from collections import Counter
from xml.etree import ElementTree

from browser import main, near

STATUS = "document.getElementById('dsStatus').textContent"
TAB = "document.querySelector('.ds-tabs .active').dataset.tab"
SEEN = "document.getElementById('{}').getClientRects().length > 0"
OPTIONS = "[...document.getElementById('{}').options].map((o) => o.textContent)"


def kept(*dists, **more):
    """A set as the page's storage holds one, the first distribution selected."""
    return {'v': 1, 'active': dists[0]['id'] if dists else None, 'dists': list(dists), **more}


def normal(letter, mu=0, sigma=1, **more):
    return {'slot': ord(letter) - 65, 'id': letter, 'kind': 'family', 'family': 'normal', 'param': 'mu-sigma', 'values': {'mu-sigma': {'mu': str(mu), 'sigma': str(sigma)}}, **more}


# ---- files in and out -----------------------------------------------------------------------
def file_script(name, data, then):
    """`then` in the page with `d`, a DataTransfer that holds a file of these bytes."""
    data = data.encode() if isinstance(data, str) else data
    return f"""(() => {{ const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob({json.dumps(base64.b64encode(data).decode())}), (c) => c.charCodeAt(0))], {json.dumps(name)})); {then} }})()"""


async def was_read(p):
    """Until a file of data is read, or refused: a workbook waits for the script that opens it."""
    await p.until("!/^Reading /.test(document.getElementById('dsFitParse').textContent)")
    await p.settled()


async def give(p, sel, name, data):
    """A file chosen in a file box, and what follows from it."""
    await p.ev(file_script(name, data, f"const i = document.querySelector('{sel}'); i.files = d.files; i.dispatchEvent(new Event('change', {{ bubbles: true }}));"))
    await was_read(p)


async def drop(p, name, data, sel='body'):
    """A file held over the page and let go; whether the sign was there while it was held, and is not after."""
    got = await p.ev(file_script(name, data, f"""const at = document.querySelector('{sel}'); const sign = document.getElementById('dsDropSign');
      const send = (kind) => at.dispatchEvent(new DragEvent(kind, {{ dataTransfer: d, bubbles: true, cancelable: true }}));
      const taken = !send('dragover'); const held = !sign.hidden; const dropped = !send('drop'); return [taken, held, dropped, sign.hidden];"""))
    await was_read(p)
    return got


async def saved_bytes(p, name):
    got = await p.ev(f"""(async () => {{ const f = [...window.__saved].reverse().find((s) => s.name === {json.dumps(name)}); if (!f) return null;
      const b = new Uint8Array(await f.blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 30000) s += String.fromCharCode(...b.subarray(i, i + 30000)); return btoa(s); }})()""")
    return base64.b64decode(got) if got else None


def workbook(*sheets, hidden=()):
    """An Excel workbook as small as they come: (name, rows) for each sheet."""
    esc = lambda s: str(s).replace('&', '&amp;').replace('<', '&lt;').replace('"', '&quot;')
    cell = lambda r, c, v: f'<c r="{chr(65 + c)}{r}"' + (f'><v>{v}</v></c>' if isinstance(v, (int, float)) else f' t="inlineStr"><is><t>{esc(v)}</t></is></c>')
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
        z.writestr('xl/workbook.xml', '<workbook xmlns:r="r"><sheets>' + ''.join(f'<sheet name="{esc(n)}" sheetId="{i}"{" state=" + chr(34) + "hidden" + chr(34) if n in hidden else ""} r:id="r{i}"/>' for i, (n, _) in enumerate(sheets, 1)) + '</sheets></workbook>')
        z.writestr('xl/_rels/workbook.xml.rels', '<Relationships>' + ''.join(f'<Relationship Id="r{i}" Target="worksheets/sheet{i}.xml"/>' for i in range(1, len(sheets) + 1)) + '</Relationships>')
        for i, (_, rows) in enumerate(sheets, 1):
            z.writestr(f'xl/worksheets/sheet{i}.xml', '<worksheet><sheetData>' + ''.join(f'<row r="{r}">' + ''.join(cell(r, c, v) for c, v in enumerate(row) if v != '') + '</row>' for r, row in enumerate(rows, 1)) + '</sheetData></worksheet>')
    return out.getvalue()


def sheets_of(data):
    """The sheets of a workbook as Excel would read them: { name: rows }, numbers as numbers."""
    local = lambda e: e.tag.rsplit('}', 1)[-1]
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        tree = lambda n: ElementTree.fromstring(z.read(n))
        texts = [''.join(t.text or '' for t in si.iter() if local(t) == 't') for si in tree('xl/sharedStrings.xml') if local(si) == 'si'] if 'xl/sharedStrings.xml' in z.namelist() else []
        links = {r.get('Id'): r.get('Target') for r in tree('xl/_rels/workbook.xml.rels')}
        out = {}
        for s in tree('xl/workbook.xml').iter():
            if local(s) != 'sheet':
                continue
            target = links[next(v for k, v in s.attrib.items() if k.rsplit('}', 1)[-1] == 'id')].removeprefix('/xl/')
            rows = []
            for row in tree(f'xl/{target}').iter():
                if local(row) != 'row':
                    continue
                cells = []
                for c in row:
                    at = 0
                    for ch in re.match('[A-Z]+', c.get('r')).group():
                        at = at * 26 + ord(ch) - 64
                    v = ''.join(t.text or '' for t in c.iter() if local(t) in ('v', 't'))
                    kind = c.get('t', 'n')
                    cells += [''] * (at - 1 - len(cells)) + [texts[int(v)] if kind == 's' else float(v) if kind == 'n' and v else v]
                rows.append(cells)
            out[s.get('name')] = rows
        return out


async def menu(p, name, action):
    await p.press(f'[popovertarget="{name}"]')
    await p.press(f'#{name} [data-on-click="ds:{action}"]')


async def back(p):
    """The button in the message pressed, and its words."""
    words = await p.text('#dsStatus button')
    await p.press('#dsStatus button')
    return words


# ---- 1. files of data -------------------------------------------------------------------------
FLOWS = 'Station;Flow (m³/s);Temp\n' + '\n'.join(f'N{i};{str(round(2 + (i * 7 % 13) * 0.35, 2)).replace(".", ",")};{10 + i % 5}' for i in range(1, 25)) + '\n'
LAB = workbook(('Read me', [['What this is'], ['A survey']]), ('Old', [['x'], [1], [2]]),
               ('Wells', [['Well', 'Cl, mg/L', 'pH']] + [[f'W{i}', '<0.5' if i % 5 == 0 else round(0.6 + (i * 11 % 17) * 0.21, 2), 6 + (i % 7) / 10] for i in range(1, 31)]), hidden=('Old',))
WELLS = 'lab.xlsx, sheet Wells: 24 values and 6 limits read. The limits: 6 below 0.5.'


async def files(p):
    await p.load(state=kept(normal('A')))
    p.check('a file held over the page: it says where to drop it, and takes it', await drop(p, 'flows.csv', FLOWS.encode('utf-16')), [True, True, True, True])
    p.check('  dropped on the Chart tab, it is in Fit to data', [await p.ev(TAB), await p.ev(SEEN.format('dsFitColumnWrap')), await p.ev(SEEN.format('dsFitSheetWrap'))], ['fit', True, False])
    p.check('  its columns to choose from, the first with numbers chosen', [await p.ev(OPTIONS.format('dsFitColumn')), await p.text('#dsFitParse')], [['Flow (m³/s) (24)', 'Temp (24)'], 'flows.csv: 24 values read.'])
    p.check('  its commas read as decimal marks', [await p.ev("document.getElementById('dsFitComma').checked"), (await p.text('#dsFitSummary')).startswith('24n4.')], [True, True])
    p.check('  fitted, and there is nothing to put back', [await p.ev(SEEN.format('dsFitResults')), await p.ev(STATUS)], [True, ''])
    axis = "document.getElementById('dsFitPlot').layout.xaxis.title.text"
    p.check('  the plot\'s axis has the column\'s name', await p.ev(axis), 'Flow (m³/s)')
    await p.set('#dsFitColumn', '2')
    p.check('another column chosen', [await p.ev(axis), (await p.text('#dsFitSummary')).startswith('24n12.083')], ['Temp', True])
    await p.do('fitAddBest')
    p.check('  a fit of it says what it was fitted to', '24 values' in await p.text('#dsFitInfo') and (await p.js('return ui.app.activeDist().dataLabel;')) == 'flows.csv, column Temp')

    # a workbook in the place of it, and back
    await give(p, '#dsFitFile', 'lab.xlsx', LAB)
    p.check('a workbook: its sheets but the hidden one, the first with numbers chosen', [await p.ev(OPTIONS.format('dsFitSheet')), await p.value('#dsFitSheet')], [['Read me', 'Wells'], '1'])
    p.check('  its columns, limits and all', [await p.ev(OPTIONS.format('dsFitColumn')), await p.text('#dsFitParse')], [['Cl, mg/L (30)', 'pH (30)'], WELLS])
    p.check('  in the box as text', (await p.value('#dsFitText')).startswith('Well\tCl, mg/L\tpH\nW1\t2.91\t6.1\n'))
    p.check('the message offers the data from before', await back(p), 'Put the data from before back')
    p.check('  back as they were, the column and the comma too', [await p.value('#dsFitText') == FLOWS.strip() or await p.value('#dsFitText') == FLOWS, await p.ev(OPTIONS.format('dsFitColumn')), await p.value('#dsFitColumn'), await p.ev("document.getElementById('dsFitComma').checked"), await p.ev(axis)], [True, ['Flow (m³/s) (24)', 'Temp (24)'], '2', True, 'Temp'])
    await give(p, '#dsFitFile', 'lab.xlsx', LAB)
    await p.set('#dsFitSheet', '0')
    p.check('a sheet without numbers says so', [await p.text('#dsFitParse'), await p.ev(SEEN.format('dsFitResults'))], ['lab.xlsx, sheet Read me: 0 values read; 5 entries that are not a number skipped.', False])
    await p.set('#dsFitSheet', '1')
    p.check('  and the other one again', await p.ev(OPTIONS.format('dsFitColumn')), ['Cl, mg/L (30)', 'pH (30)'])

    # what cannot be read leaves everything as it was
    was = await p.value('#dsFitText')
    for name, data, said in (('old.xls', b'\xd0\xcf\x11\xe0' + bytes(50), 'it is a workbook of the older kind, or one locked with a password: save it as .xlsx without a password, or as CSV'),
                             ('paper.pdf', '%PDF-1.7 ...', 'it is a PDF: copy the numbers out of it and paste them'), ('empty.csv', '', 'there is no number in it'),
                             ('broken.xlsx', LAB[:200], 'it is damaged')):
        await give(p, '#dsFitFile', name, data)
        p.check(f'{name}: why it is not read, and nothing changes', [await p.ev(STATUS), await p.value('#dsFitText') == was, await p.text('#dsFitParse')], [f'{name} could not be read: {said}.', True, WELLS])

    # a saved set given as data is opened as the set it is; one dropped on an open window is not taken
    await p.press('#tab-stats')
    await p.do('about')
    p.check('while a window is open no file is taken', [(await drop(p, 'x.json', json.dumps(kept(normal('A')))))[1], await p.letters()], [False, 'AB'])
    await p.key('Escape')
    await drop(p, 'mine.json', json.dumps(kept(normal('C', 7, name='Kept'), about={'title': 'From a file', 'text': ''})))
    p.check('a saved set dropped anywhere is opened', [await p.names(), await p.text('#dsSetTitle'), await p.ev(STATUS), await p.ev(TAB)], ['CKept', 'From a file', 'mine.json: 1 distribution.', 'stats'])
    await p.press('#dsUndo')
    p.check('  as a step', [await p.letters(), await p.text('#dsSetTitle')], ['AB', 'Distributions'])

    # much of it
    await p.press('#tab-fit')
    long = 'v\n' + '\n'.join(str(round(5 + (i * 7919 % 10007) / 1000, 3)) for i in range(120000))
    await give(p, '#dsFitFile', 'long.csv', long)
    p.check('a file too long for the box is kept beside it, and said to be', [await p.value('#dsFitText'), (await p.ev("document.getElementById('dsFitText').placeholder")).startswith('long.csv: too much to show here.'), await p.text('#dsFitParse')], ['', True, 'long.csv: 120,000 values read.'])
    p.check('  the page says how to fit so many', await p.text('#dsFitState'), '120,000 values: press Fit and rank to fit them.')
    await p.load()
    p.check('  it is there at the next visit', [await p.text('#dsFitParse'), await p.ev(TAB)], ['long.csv: 120,000 values read.', 'fit'])
    longer = 'v\n' + '\n'.join(str(1 + i / 7) for i in range(140000))
    await give(p, '#dsFitFile', 'longer.csv', longer)
    p.check('one too long to be kept is said to be', [len(longer) > 2e6, await p.text('#dsFitParse')], [True, 'longer.csv: 140,000 values read. They are too many to be kept in this browser until your next visit.'])
    await p.load()
    p.check('  and asked for at the next visit', await p.text('#dsFitParse'), 'The data of longer.csv were too many to be kept until this visit: open the file again.')

    # without the script that opens workbooks
    await p.load(source="""(() => { const add = Element.prototype.append;
      Element.prototype.append = function (...all) { for (const e of all) if (!window.__letin && e.tagName === 'SCRIPT' && /jszip/.test(e.src)) e.src = '/not-there.js'; return add.apply(this, all); }; })();""")
    await give(p, '#dsFitFile', 'lab.xlsx', LAB)
    p.check('a workbook when the script for it does not come', await p.ev(STATUS), 'lab.xlsx could not be read: the script that reads and writes Excel files did not come; CSV needs none.')
    await p.ev('window.__letin = true')
    p.errors.clear()
    await give(p, '#dsFitFile', 'lab.xlsx', LAB)
    p.check('  asked for again, it is read', await p.text('#dsFitParse'), WELLS)
    # one of which nothing is heard: the twenty seconds it is waited for are made a tenth of one
    await p.load(source="""(() => { const [add, wait] = [Element.prototype.append, window.setTimeout]; let first = true;
      Element.prototype.append = function (...all) { return add.apply(this, all.filter((e) => e.tagName !== 'SCRIPT' || !/jszip/.test(e.src))); };
      window.setTimeout = (f, ms, ...more) => { const short = first && ms === 20000; if (short) first = false; return wait(f, short ? 100 : ms, ...more); }; })();""")
    was = await p.text('#dsFitParse')
    await give(p, '#dsFitFile', 'lab.xlsx', LAB)
    p.check('  nor for ever waited for', [await p.ev(STATUS), await p.text('#dsFitParse') == was], ['lab.xlsx could not be read: the script that reads and writes Excel files did not come; CSV needs none.', True])


# ---- 2. values that are only limits -------------------------------------------------------------
async def limits(p):
    await p.load(state=kept(normal('A'), tab='fit'))
    text = '<0.5 <0.5 0.8 1.1 0.6 2.4 <0.5 3.1 0.9 1.7 1.2 0.7 5.2 <1 2.2 1.4 0.55 >10 4.1 0.95 1.3 2.9 0.65 1.9 <0.5'
    await p.set('#dsFitText', text)
    p.check('typed as they are reported, and counted', await p.text('#dsFitParse'), '19 values and 6 limits read. The limits: 4 below 0.5, 1 below 1, 1 above 10.')
    p.check('  the summary has no mean of what is half known', await p.ev("[...document.querySelectorAll('#dsFitSummary > div')].map((e) => e.querySelector('span').textContent)"), ['n', 'of them limits', 'least value', 'median', 'largest value', 'kind of values'])
    p.check('  the choice of what they count as is there, and how sure a fit is says why not', [await p.ev(SEEN.format('dsFitLimitsRow')), await p.ev(SEEN.format('dsBoot')), await p.ev(SEEN.format('dsBootNone'))], [True, False, True])
    head, *rows = await p.table('#dsFitTable')
    p.check('fitted, without the tests that need every value', [head[1:-1], 'A²' in str(await p.ev(OPTIONS.format('dsFitCriterion')))], [['#', 'Distribution', 'Parameters', 'AIC', 'Δ', 'Weight', 'K–S D', 'Note'], False])
    want = await p.js(f"""const [F, L, D] = await Promise.all([import('./distributions/js/fit.js'), import('./distributions/js/limits.js'), import('./distributions/js/datafile.js')]);
      const got = D.readValues({json.dumps(text)}); const r = F.fitAll(got.values, {{ kind: 'continuous', methods: ['mle'], limits: got.limits, families: ['lognormal'] }}).results[0]; return [r.params.mu, r.params.sigma, r.logL];""")
    await p.do('fitAllFits')
    i = await p.ev("[...document.querySelectorAll('#dsFitTable tbody tr')].findIndex((r) => r.cells[2].textContent === 'Lognormal (MLE)')")
    await p.ev(f"document.querySelectorAll('#dsFitTable tbody tr')[{i}].querySelector('button').click()")
    await p.settled()
    p.check('added: the engine\'s own fit', [near(await p.of('D.params.mu'), want[0], 1e-9), near(await p.of('D.params.sigma'), want[1], 1e-9)], [True, True])
    p.check('  which says what it was fitted to', (await p.text('#dsFitInfo')).startswith('Fitted by maximum likelihood to 19 values and 6 limits, log-likelihood '))
    await p.tab('chart')
    p.check('  the Chart tab says what its data are', 'Of the data of B, 6 are only limits (4 below 0.5, 1 below 1, 1 above 10).' in await p.text('#dsChartNote'))
    below = "(() => { const t = document.getElementById('dsPlotBottom').data.find((t) => t.name === 'data'); return [t.x[0], +t.y[0].toFixed(4), t.x[t.x.length - 1], +t.y[t.y.length - 1].toFixed(4)]; })()"
    p.check('  with their steps from the smallest limit to the one above them all', await p.ev(below), [0.5, round((4 + 4 / 11) / 25, 4), 10, 0.96])
    await p.tab('stats')
    await p.tab('fit')

    await p.set('#dsFitLimits', 'half')
    p.check('as half of them: every test is there again', ['A² (p)' in (await p.table('#dsFitTable'))[0], await p.ev(SEEN.format('dsBoot')), (await p.text('#dsFitSummary')).startswith('25n')], [True, True, True])
    await p.set('#dsFitLimits', 'none')
    p.check('left out: the values alone', (await p.text('#dsFitSummary')).startswith('19n'))
    await p.set('#dsFitLimits', 'limits')
    p.check('  and as limits again', (await p.table('#dsFitTable'))[0][-3], 'K–S D')
    await p.set('#dsFitText', '<0.5 <1 >3')
    p.check('nothing but limits cannot be fitted', [await p.text('#dsFitState'), await p.ev(SEEN.format('dsFitResults'))], ['Every value is a limit: a fit needs some that are known.', False])
    await p.set('#dsFitText', '<2 3 <2 5 4 0 7 <2 3 6 2 4 1 <2 5')
    p.check('counts too', [(await p.text('#dsFitSummary')).endswith('countskind of values'), 'Poisson (MLE)' in [r[2] for r in await p.table('#dsFitTable')]], [True, True])


# ---- 3. a title and notes ------------------------------------------------------------------------
async def titles(p):
    await p.load(state=kept(normal('A', 5, 2), normal('B')))
    plain = await p.ev('document.title')
    p.check('a set without a name', [await p.text('#dsSetTitle'), await p.ev(SEEN.format('dsSetNotes'))], ['Distributions', False])
    await menu(p, 'dsFileMenu', 'about')
    p.check('the File menu has its title and notes, the title under the keyboard', [await p.ev("document.getElementById('dsAbout').open"), await p.ev('document.activeElement.dataset.about')], [True, 'title'])
    await p.type('Flows, station 7')
    await p.set('#dsAbout [data-about="text"]', 'Read off by hand.\nTwice where it says so.')
    await p.press('#dsAbout .ds-about .ds-btn')
    p.check('Done: they stand over the list, and the title on the browser\'s tab', [await p.ev("document.getElementById('dsAbout').open"), await p.text('#dsSetTitle'), await p.text('#dsSetNotes'), await p.ev('document.title')], [False, 'Flows, station 7', 'Read off by hand.\nTwice where it says so.', 'Flows, station 7 — Probability Distributions'])
    await menu(p, 'dsFileMenu', 'fileSave')
    text = await p.saved('Flows, station 7.json') or '{}'
    p.check('a file saved is named after it, and has both', json.loads(text).get('about'), {'title': 'Flows, station 7', 'text': 'Read off by hand.\nTwice where it says so.'})
    await p.tab('stats')
    await menu(p, 'dsStatsExport', 'statsCsv')
    await p.tab('chart')
    await menu(p, 'dsChartExport', 'curvesCsv')
    p.check('  with what of it is in the file', [bool(await p.saved('Flows, station 7 - statistics.csv')), bool(await p.saved('Flows, station 7 - curves.csv'))], [True, True])
    await p.press('#dsSetNotes')
    p.check('the notes pressed open them', await p.ev("document.getElementById('dsAbout').open"))
    await p.set('#dsAbout [data-about="title"]', '  ')
    await p.set('#dsAbout [data-about="text"]', '')
    await p.key('Escape')
    p.check('emptied: as before', [await p.text('#dsSetTitle'), await p.ev(SEEN.format('dsSetNotes')), await p.ev('document.title')], ['Distributions', False, plain])
    await menu(p, 'dsFileMenu', 'fileSave')
    p.check('  the files too', bool(await p.saved('distributions.json')))

    # what is said of one of them
    await p.press('#dsNoteBox summary')
    await p.press('#dsNote')
    await p.type('From the bench')
    p.check('a note on a distribution is a step of its own', await p.ev("document.getElementById('dsUndo').getAttribute('aria-label')"), 'Undo: A: Normal, note changed')
    await p.press('#dsList .ds-item:nth-child(2) .ds-item-main')
    p.check('  the other has none, and its box is shut', [await p.value('#dsNote'), await p.ev("document.getElementById('dsNoteBox').open")], ['', False])
    await p.press('#dsList .ds-item:nth-child(1) .ds-item-main')
    p.check('  and it is there when its own is selected', [await p.value('#dsNote'), await p.ev("document.getElementById('dsNoteBox').open")], ['From the bench', True])
    await p.set('#dsCalled', '=1+1 <b>x</b>')
    await p.load()
    p.check('all of it at the next visit, and markup is text', [await p.names(), await p.value('#dsNote')], ['A=1+1 <b>x</b> | BNormal', 'From the bench'])


# ---- 4. the worked examples --------------------------------------------------------------------------
async def examples(p):
    await p.load(state=kept(normal('A', name='Mine'), about={'title': 'My own', 'text': 'My notes'}))
    line = "(() => { const o = document.getElementById('dsOffer'); return o.hidden ? '' : document.getElementById('dsOfferText').textContent; })()"
    await menu(p, 'dsFileMenu', 'examples')
    cards = await p.ev("[...document.querySelectorAll('#dsExampleList button')].map((b) => [b.dataset.id, b.querySelector('b').textContent, b.querySelectorAll('svg path').length > 0, b.getBoundingClientRect().height > 60])")
    p.check('seven of them in a window, each with its picture', [len(cards), all(c[2] and c[3] for c in cards), await p.ev("document.activeElement.dataset.id")], [7, True, cards[0][0]])
    await p.key('Escape')
    want = await p.js("""const { EXAMPLES } = await import('./distributions/js/examples.js'); return EXAMPLES.map((x) => [x.id, x.title, x.text, x.tab]);""")
    for i, title, text, tab in want:
        await p.do('examples')
        await p.press(f'#dsExampleList [data-id="{i}"]')
        await p.settled()
        got = [await p.ev(line), await p.ev(TAB), await p.text('#dsSetTitle'), await p.ev(SEEN.format('dsSetNotes')), await p.ev("document.querySelectorAll('#dsList .ds-item.invalid').length"), await p.error()]
        p.check(f'{i}: its words over its tab, and nothing in it is wrong', got, [f'{title}. {text}', tab, title, False, 0, ''])
        drawn = {'chart': 'dsPlotTop', 'fit': 'dsPointsPlot' if i == 'expert' else 'dsFitPlot'}[tab]
        p.check('  with a chart', await p.ev(f"document.getElementById('{drawn}').data.length > 1 && document.getElementById('{drawn}').getBoundingClientRect().height > 100"))
    p.check('the last message offers the way back', await back(p), 'Undo')
    p.check('  one at a time', [await p.text('#dsSetTitle'), await p.ev(line)], [want[-2][1], ''])
    for _ in range(len(want) - 1):
        await p.press('#dsUndo')
    p.check('  to one\'s own', [await p.names(), await p.text('#dsSetTitle'), await p.text('#dsSetNotes')], ['AMine', 'My own', 'My notes'])

    await p.do('examples')
    await p.press('#dsExampleList [data-id="limits"]')
    await p.press('#dsOffer [data-on-click="ds:guideEnd"]')
    p.check('its words put away: they are the notes of the set', [await p.ev(line), await p.text('#dsSetNotes')], ['', want[1][2]])
    await p.do('examples')
    await p.press('#dsExampleList [data-id="tails"]')
    await p.do('about')
    await p.set('#dsAbout [data-about="text"]', 'Now my own words')
    await p.key('Escape')
    p.check('  they go when other notes are written', [await p.ev(line), await p.text('#dsSetNotes')], ['', 'Now my own words'])


# ---- 5. tables as Excel workbooks ------------------------------------------------------------------------
async def excel(p):
    await p.load(state=kept(normal('A', 5, 2, name='=SUM(A1)'), normal('B', 1, 1), about={'title': 'Two', 'text': ''}, tab='stats'))

    async def book(name, action):
        await p.do(action)
        await p.until(f"window.__saved.some((s) => s.name === {json.dumps(name)})")
        return sheets_of(await saved_bytes(p, name) or b'')

    csv = lambda t: [[c.replace('""', '"') for c in re.findall(r'(?:^|,)"?((?:[^",]|"")*)"?', line)] for line in t.lstrip('\ufeff').split('\r\n')]
    got = await book('Two - statistics.xlsx', 'statsExcel')
    rows = got['Statistics']
    mean = next(r for r in rows if r[0] == 'Mean')
    p.check('the statistics: numbers as numbers, a name that looks like a formula as text', [list(got), rows[0][1], mean[1:]], [['Statistics'], 'A: =SUM(A1)', [5.0, 1.0]])
    await p.do('statsCsv')
    flat = csv(await p.saved('Two - statistics.csv'))
    p.check('  as many of them as in the CSV file', len(rows), len([r for r in flat if any(r)]))
    await p.tab('chart')
    got = await book('Two - curves.xlsx', 'curvesExcel')
    p.check('the curves\' values: a sheet for each chart', [list(got), [len(r) > 700 for r in got.values()], [type(v).__name__ for v in list(got.values())[0][5]]], [['Density', 'Cumulative probability'], [True, True], ['str', 'float', 'float']])
    await p.tab('sample')
    await p.set('#dsSampleN', '50')
    got = await book('Two - samples-random-n50-seed1.xlsx', 'sampleExcel')
    draws = await p.js("const t = [...document.querySelectorAll('#dsSamplePreview tbody tr')][0]; return [...t.cells].map((c) => c.textContent);")
    names = list(got)
    p.check('the draws, and how they were taken', [names, len(got.get('Samples', [])), got.get('Settings', [[]])[1][:2]], [['Samples', 'Settings'], 51, ['Scheme', 'Simple random (Monte Carlo)']])
    p.check('  to their last figure', near(float(draws[-1]), got['Samples'][1][-1], 1e-3) and len(repr(got['Samples'][1][-1])) > 12)
    await p.tab('fit')
    await p.set('#dsFitText', '2.1 3.4 <2 5.6 4.4 3.9 2.8 6.1 <2 4.9')
    got = await book('Two - fits.xlsx', 'fitExcel')
    first = (await p.table('#dsFitTable'))[1]
    p.check('the fits, all of them, and what they are of', [list(got), f'{got["Fits"][1][1]} ({got["Fits"][1][2].upper()})', len(got['Fits']) > 20, got['About'][1:4]], [['Fits', 'About'], first[2], True, [['Data', 'the fit data'], ['Values', 8.0], ['Limits', '2: 2 below 2']]])
    await p.set('#dsFitText', '')
    await p.ev("document.querySelector('input[name=dsFitFrom][value=percentiles]').click()")
    await p.do('pointsExample')
    got = await book('Two - fits.xlsx', 'fitExcel')
    p.check('those through percentiles too', [list(got), got['Fits'][0][:3], got['Fits'][1][0]], [['Fits'], ['Rank', 'Family', 'Parameters'], 1.0])

    # the script that writes them a second and a half away
    await p.load(source="""(() => { const add = Element.prototype.append; Element.prototype.append = function (...all) {
      const late = all.find((e) => e.tagName === 'SCRIPT' && /jszip/.test(e.src)); if (!late) return add.apply(this, all); setTimeout(() => add.call(this, late), 1500); }; })();""")
    await p.ev("document.querySelector('[data-on-click=\"ds:statsExcel\"]').click()")
    p.check('a workbook that takes its time: it is said to be on its way', await p.until(f"{STATUS} === 'Two - statistics.xlsx is being made…'", 10))
    p.check('  and to have been saved', await p.until(f"{STATUS} === 'Two - statistics.xlsx is saved.'", 30))


# ---- 6. the report ---------------------------------------------------------------------------
FRAME = "document.getElementById('dsReportView').contentDocument"


async def printed(p):
    """The page on A4, as a PDF."""
    r = await p.call('Page.printToPDF', {'printBackground': False, 'paperWidth': 8.27, 'paperHeight': 11.69})
    return base64.b64decode(r['result']['data'])


async def paper_of(p):
    """How many sheets the page is on paper."""
    return len(re.findall(rb'/Type\s*/Page[^s]', await printed(p)))


def words_on(pdf, margin):
    """The words one sees on each sheet of a PDF, by poppler's pdftotext: (left, middle height, right, word), in points from
    the edges of what the margins (so many mm) leave, with how wide that is. What Safari's engine has written in the lower
    margin, where it is cut away, and Chrome's number of the sheet there, are left out."""
    edge = margin / 25.4 * 72
    with tempfile.TemporaryDirectory() as folder:
        file = os.path.join(folder, 'page.pdf')
        with open(file, 'wb') as f:
            f.write(pdf)
        said = subprocess.run(['pdftotext', '-bbox', file, '-'], check=True, capture_output=True, text=True).stdout
    sheets = []
    for sheet in said.split('<page ')[1:]:
        width, height = (float(v) for v in re.search(r'width="([\d.]+)" height="([\d.]+)"', sheet).groups())
        words = [(float(x0), (float(y0) + float(y1)) / 2, float(x1), html.unescape(w)) for x0, y0, x1, y1, w in re.findall(r'<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">(.*?)</word>', sheet)]
        sheets.append((width - 2 * edge, [(x0 - edge, y, x1 - edge, w) for x0, y, x1, w in words if y < height - edge]))
    return sheets


def last_lines(sheets):
    """The last line on each sheet but the last."""
    last = []
    for _, words in sheets[:-1]:
        low = max((y for _, y, _, _ in words), default=0)
        last.append(' '.join(w for _, y, _, w in sorted(words) if low - y < 2.5))
    return last


def not_there(sheets, numbers):
    """The numbers of the tables that are not on the sheets, and the words that reach over the edge of what there is to write on."""
    there = Counter(w for _, words in sheets for _, _, _, w in words)
    return sorted((Counter(numbers) - there).elements())[:6] + [w for width, words in sheets for x0, _, x1, w in words if x0 < -2 or x1 > width + 2]


async def alone_at_the_foot(p, margin, moved, down):
    """Which headings, tops of tables and names of rows stand by themselves at the foot of a sheet, with all of the page so
    many pixels further down (by the rule `moved`): a heading that is held to what is under it is so wherever it comes."""
    if not shutil.which('pdftotext'):
        p.lines.append('    not looked at: what stands at the foot of the sheets (it takes pdftotext, of poppler)')
        return []
    names = await p.ev("""(() => { const one = (t) => t.replace(/\\s+/g, ' ').trim(); const at = document.querySelector('.ds-pane:not([hidden])') || document;
      return [...[...at.querySelectorAll('h2, h3, h4, tr.group > :first-child')].filter((h) => h.getClientRects().length && !h.classList.contains('ds-unseen')).map((h) => one(h.textContent)),
        ...[...at.querySelectorAll('thead tr')].filter((r) => r.getClientRects().length).map((r) => one([...r.cells].map((c) => c.innerText).join(' ')))]; })()""")
    alone = set()
    for by in down:
        await p.ev(f"(() => {{ const s = document.getElementById('__down') || document.head.appendChild(Object.assign(document.createElement('style'), {{ id: '__down' }})); s.textContent = '{moved} {{ margin-top: {by}px !important; }}'; return 1; }})()")
        alone |= {line for line in last_lines(words_on(await printed(p), margin)) if line in names}
        await p.settled()
    await p.ev("document.getElementById('__down').remove(); 1")
    return [len(names) > 2, sorted(alone)]


@contextlib.asynccontextmanager
async def alone(html):
    """An address with this page and nothing else, which does not say what letters it is written in: a file on a disk has nobody to say it."""
    async def answer(reader, writer):
        try:
            await reader.readuntil(b'\r\n\r\n')
        except asyncio.IncompleteReadError:   # a connection made beforehand, and shut with nothing asked for
            return writer.close()
        body = html.encode()
        writer.write(b'HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nConnection: close\r\nContent-Length: %d\r\n\r\n' % len(body) + body)
        await writer.drain()
        writer.close()
    server = await asyncio.start_server(answer, '127.0.0.1', 0)
    try:
        yield f'http://127.0.0.1:{server.sockets[0].getsockname()[1]}/'
    finally:
        server.close()


async def report(p):
    await p.load(theme='dark', state=kept(normal('A', 5, 2, name='=1+1 <b>x</b>', note='From the bench'), normal('B', 1, 1), about={'title': 'Two', 'text': 'Read off\nby hand'}))
    ready = "document.getElementById('dsReportState').textContent === '' && !!%s && !!%s.querySelector('article')" % (FRAME, FRAME)
    parts = "[...document.querySelectorAll('#dsReportParts label')].map((l) => [l.textContent, l.querySelector('input').checked, l.querySelector('input').disabled])"
    heads = f"[...{FRAME}.querySelectorAll('h1, h2')].map((h) => h.textContent)"
    await menu(p, 'dsFileMenu', 'report')
    p.check('the report opens in a window', [await p.ev("document.getElementById('dsReport').open"), await p.until(ready)], [True, True])
    p.check('what it may have, and why some of it is not to be had', await p.ev(parts), [
        ['The charts', True, False], ['The statistics', True, False], ['The fits (none yet)', True, True], ['The calculations', False, False], ['The samples (none drawn)', False, True], ['Every value of the data (none)', False, True]])
    p.check('it has the title, the notes, the distributions, the charts and the statistics', [await p.ev(heads), await p.ev(f"{FRAME}.querySelector('.notes').textContent"), await p.ev(f"[...{FRAME}.querySelectorAll('figure')].map((f) => [f.querySelectorAll('svg .xtitle').length, f.querySelector('figcaption').textContent.slice(0, 9)])")],
            [['Two', 'The distributions', 'The charts', 'Statistics'], 'Read off\nby hand', [[2, 'Above the']]])
    p.check('  a name that is markup is text in it, with the note', await p.ev(f"(() => {{ const r = {FRAME}.querySelector('.dists tr'); return [r.cells[0].textContent, r.querySelectorAll('b').length, r.textContent.includes('From the bench')]; }})()"), ['A: =1+1 <b>x</b>', 0, True])
    p.check('  in light colours on a page that is dark', await p.ev(f"[getComputedStyle({FRAME}.body).backgroundColor, document.documentElement.dataset.theme]"), ['rgb(255, 255, 255)', 'dark'])
    await p.press('#dsReportParts [data-part="stats"]')
    await p.press('#dsReportParts [data-part="calc"]')
    p.check('a part left out goes, others come', await p.until(f"{heads}.join() === 'Two,The distributions,The charts,Calculations'"))
    await p.set('#dsReport [data-about="title"]', 'Three')
    p.check('a title given in the window comes in, there and on the page', [await p.until(f"{heads}[0] === 'Three'"), await p.text('#dsSetTitle')], [True, 'Three'])
    await p.press('#dsReport .ds-dialog-head [data-on-click="ds:dialogClose"]')

    # draws, fits and their data; and what comes while the window is open
    await p.tab('sample')
    await p.tab('fit')
    await p.set('#dsFitText', '2.1 3.4 <2 5.6 4.4 3.9 2.8 6.1 <2 4.9')
    await p.do('report')
    await p.until(ready)
    p.check('fits are a part of it when there are any, and draws', [await p.ev(heads), [r[2] for r in await p.ev(parts)]], [['Three', 'The distributions', 'The charts', 'Fit to data', 'Calculations'], [False] * 6])
    p.check('  with what they are fits of', '8 values and 2 known only as limits (2 below 2). 20 continuous fits by maximum likelihood, ranked by AIC.' in await p.ev(f"{FRAME}.body.textContent"))
    await p.press('#dsReportParts [data-part="sample"]')
    await p.press('#dsReportParts [data-part="data"]')
    p.check('  and every value of them when asked for', await p.until(f"[...{FRAME}.querySelectorAll('.values')].some((v) => v.textContent === '2.1  3.4  5.6  4.4  3.9  2.8  6.1  4.9')"))
    await p.js("ui.app.fitPanel.setData([1, 2, 3, 4, 5.5], 'five more'); return true;")
    p.check('  the report follows data that come while it is open', await p.until(f"[...{FRAME}.querySelectorAll('.values')].some((v) => v.textContent === '1  2  3  4  5.5')"))

    # the file
    await p.do('reportSave')
    await p.until("window.__saved.some((s) => s.name === 'Three - report.html')")
    html = await p.saved('Three - report.html') or ''
    fetched = re.findall(r"""(?:src|href|url)\s*[=(]\s*["']?(?!data:|#)([^"')\s>]+)""", html)
    p.check('saved it is one page: no script, nothing fetched, its typeface inside', [html[:15], '<script' in html.lower(), [f for f in fetched if not f.startswith('http://www.w3.org')], html.count("url(\"data:font/woff2") + html.count('url(data:font/woff2') > 1], ['<!doctype html>', False, [], True])
    p.check('  with the parts that were chosen', re.findall(r'<h2[^>]*>(.*?)</h2>', html), ['The distributions', 'The charts', 'Fit to data', 'Calculations', 'Samples', 'The data'])
    p.check('nothing went wrong on the way', p.errors, [])
    async with alone(html) as address:
        await p.call('Page.navigate', {'url': address})
        await p.until(f"location.href === '{address}' && document.readyState === 'complete' && !!document.querySelector('article')")
        p.check('  read by itself it is in IBM Plex', await p.ev("(async () => { await document.fonts.ready; return [document.fonts.size > 1, [...document.fonts].some((f) => f.status === 'loaded'), document.documentElement.scrollWidth <= innerWidth]; })()"), [True, True, True])
        p.check('  its letters as they were written', await p.ev("[document.characterSet, /[μσ–]/.test(document.body.textContent), /Ã|â€|Î/.test(document.body.textContent)]"), ['UTF-8', True, False])
        n = await paper_of(p)
        p.check('  and printed it is a few sheets', 2 <= n <= 8, True)
        p.check('  no heading, top of a table or name of some rows by itself at the foot of one', await alone_at_the_foot(p, 16, 'article', range(0, 900, 150)) or [True, []], [True, []])


# ---- 7. on paper --------------------------------------------------------------------------------
# what is measured while the page is as on paper, after it has made itself so: the tab, what is wider than the sheet, the
# charts' words
ON_PAPER = """
  window.__paper = null;
  window.addEventListener('beforeprint', () => { const box = (e) => e.getBoundingClientRect(); const main = document.querySelector('.ds-main');
    const other = document.querySelector('.ds-paper-report');
    const wide = [...main.querySelectorAll('.ds-pane:not([hidden]) *')].filter((e) => e.getClientRects().length && !e.closest('svg') && box(e).right > box(main).left + 692);
    const charts = [...main.querySelectorAll('.js-plotly-plot')].filter((d) => d.getClientRects().length).map((d) => { const all = box(d.querySelector('.main-svg'));
      const words = [...d.querySelectorAll('.legendtext, .xtitle, .ytitle, .xtick text, .ytick text')].map(box);
      return [Math.round(all.width), words.length > 3, words.every((b) => b.width > 0 && b.left >= all.left - 1 && b.right <= all.right + 1 && b.top >= all.top - 1 && b.bottom <= all.bottom + 1)]; });
    const range = document.createRange(); const numbers = [];
    for (const cell of (other ? other.shadowRoot : main.querySelector('.ds-pane:not([hidden])')).querySelectorAll('td, th')) {
      const texts = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) { range.selectNodeContents(texts.currentNode); if (box(range).width > 2) numbers.push(...texts.currentNode.data.split(/ +/).filter((w) => /^[−0-9.,]*[0-9]$/.test(w))); } }
    window.__paper = { numbers, html: document.documentElement.className, theme: document.documentElement.dataset.theme, head: (document.querySelector('.ds-paper-head') || {}).textContent || '', wide: wide.map((e) => e.className || e.tagName).slice(0, 4), charts, other: other ? other.shadowRoot.textContent.length : 0 }; });
"""
AS_IT_WAS = "[document.documentElement.className, document.documentElement.dataset.theme, document.querySelector('.ds-pane:not([hidden])').id, document.querySelectorAll('.ds-paper-head, .ds-paper-report, .ds-paper-typed').length, [...document.querySelectorAll('.js-plotly-plot')].filter((d) => d.getClientRects().length).map((d) => [d.clientWidth, d._fullLayout.width])]"


async def paper(p):
    for size, theme in (((1280, 900), 'dark'), ((700, 900), 'light')):
        await p.size(*size)
        await p.load(theme=theme)
        await p.ev(ON_PAPER)
        await p.do('examples')
        await p.press('#dsExampleList [data-id="product"]')
        await p.settled()
        for tab in ('chart', 'stats', 'sample', 'calc', 'fit', 'help'):
            if tab in ('fit', 'help') and theme == 'light':
                continue
            await p.tab(tab)
            if tab == 'fit':
                await p.do('fitExample')
            before = await p.ev(AS_IT_WAS)
            n = await paper_of(p)
            await p.settled()
            got = await p.ev('window.__paper') or {}
            p.check(f'{tab}, {theme}, {size[0]} wide: in light colours, no wider than the sheet', [got.get('html'), got.get('theme'), got.get('wide'), 1 <= n <= (30 if tab == 'help' else 5)], ['ds-paper', 'light', [], True])
            if tab in ('chart', 'fit'):
                p.check('  its charts as wide as the sheet, with all their words', got.get('charts'), [[690, True, True]] * len(got.get('charts') or [0]))
            p.check('  under the title of the set' if tab != 'help' else '  the Help has headings of its own', 'A product of three' in got.get('head', '') or (await p.text('#dsSetTitle')) in got.get('head', ''), tab != 'help')
            p.check('  and the page is as it was afterwards', await p.ev(AS_IT_WAS), before)
            if tab in ('stats', 'fit', 'help') and theme == 'dark':
                p.check('  nothing by itself at the foot of a sheet', await alone_at_the_foot(p, 13, '.ds-paper .ds-main', range(0, 100, 50) if tab == 'help' else range(240, 940, 100)) or [True, []], [True, []])
    await p.do('report')
    await p.until("document.getElementById('dsReportState').textContent === ''")
    n = await paper_of(p)
    await p.settled()
    got = await p.ev('window.__paper') or {}
    p.check('with the report\'s window open the report is printed', ['ds-paper-other' in got.get('html', ''), got.get('other', 0) > 1000, 2 <= n <= 8], [True, True, True])
    p.check('  and the window is there afterwards', [await p.ev("document.getElementById('dsReport').open"), (await p.ev(AS_IT_WAS))[3]], [True, 0])
    # something that goes wrong on the way to paper does not keep the page there
    await p.load(theme='dark')
    before = await p.ev(AS_IT_WAS)
    await p.js("const was = ui.app.tabForPaper; ui.app.tabForPaper = () => { ui.app.tabForPaper = was; throw new Error('a fault of the test'); }; return 1;")
    await paper_of(p)
    await p.settled()
    p.check('a fault on the way to paper: it is told of, and the page is as it was afterwards', [[e for e in p.errors if 'a fault of the test' in e] != [], await p.ev(AS_IT_WAS)], [True, before])
    p.errors[:] = [e for e in p.errors if 'a fault of the test' not in e]
    # long names, whose tables have to be made smaller; from a wide window and from a narrow one, whose rules paper is not to have
    if not shutil.which('pdftotext'):
        p.lines.append('    not looked at: what the edge of the sheet cuts (it takes pdftotext, of poppler)')
        return
    name = 'Concentration of dissolved organic carbon in the deepest boreholes in the '
    for size in ((1280, 900), (390, 844)):
        await p.size(*size)
        await p.load(state=kept(*(normal(k, 5, 1, name=name + s) for k, s in zip('ABC', ('summer', 'winter', 'first weeks of the spring')))))
        await p.ev(ON_PAPER)
        lost, typed = {}, []
        for tab in ('stats', 'sample', 'calc', 'fit', 'percentiles', 'report'):
            if tab == 'percentiles':
                await p.ev("document.querySelector('input[name=dsFitFrom][value=percentiles]').click()")
                await p.do('pointsExample')
            elif tab == 'report':
                await p.do('report')
                await p.until("document.getElementById('dsReportState').textContent === ''")
            else:
                await p.tab(tab)
            if tab == 'fit':
                await p.do('fitExample')
                await p.do('fitMeasures')
            sheets = words_on(await printed(p), 12)
            await p.settled()
            numbers = await p.ev('window.__paper.numbers')
            lost[tab] = [len(numbers) > 8, not_there(sheets, numbers)]
            if tab == 'calc':
                words = [w for _, words in sheets for w in words]
                k = next(k for k, w in enumerate(words) if w[3] == 'holding')
                typed = [[w[3] for w in words[k + 1:k + 3]], words[k + 1][0] - words[k][2] < 12, words[k + 2][0] - words[k + 1][2] < 12]
        p.check(f'long names, from a window {size[0]} wide: every number of the tables is on the sheet', lost, {tab: [True, []] for tab in lost})
        p.check('  and what is typed stands as text between its words', typed, [['95', '%'], True, True])


# ---- 8. the charts under a hand --------------------------------------------------------------------
async def charts(p):
    await p.size(1280, 860)
    await p.load(state=kept(normal('A', 5, 2), normal('B', 9, 1)))
    x = "document.getElementById('{}')._fullLayout.xaxis.range"
    counted = "document.addEventListener('mousedown', (ev) => { window.__counted = ev.detail; }, true); 1"

    async def mouse(kind, at, y, **more):
        await p.call('Input.dispatchMouseEvent', {'type': kind, 'x': at, 'y': y, **more})

    async def places(chart, *along):
        """Points in a chart's frame, half way up and so far along."""
        left, top, width, height = await p.ev(f"(() => {{ const box = document.querySelector('#{chart} .nsewdrag'); box.scrollIntoView({{ block: 'center' }}); const r = box.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }})()")
        return [left + width * q for q in along], top + height / 2

    async def drawn(chart, a, b, up=0):
        """A range drawn with the button down, from one place to another."""
        (x0, x1), y = await places(chart, a, b)
        await mouse('mouseMoved', x0, y)
        await mouse('mousePressed', x0, y, button='left', clickCount=1)
        for i in range(1, 9):
            await mouse('mouseMoved', x0 + (x1 - x0) * i / 8, y - up * i / 8, button='left', buttons=1)
        await mouse('mouseReleased', x1, y - up, button='left', clickCount=1)
        await p.settled()

    async def twice(chart, apart=0):
        """Two presses, so many seconds from one to the next: at once they are sent without waiting for an answer
        between, as the page's own work can take longer than there is between two presses."""
        (at,), y = await places(chart, 0.25)
        await mouse('mouseMoved', at, y)
        press = lambda n: [mouse(kind, at, y, button='left', clickCount=n) for kind in ('mousePressed', 'mouseReleased')]
        if apart:
            await asyncio.gather(*press(1))
            await asyncio.sleep(apart)
            await asyncio.gather(*press(2))
        else:
            await asyncio.gather(*press(1), *press(2))
        await p.settled()

    whole = await p.ev(x.format('dsPlotTop'))
    await drawn('dsPlotTop', 0.25, 0.5)
    want = [whole[0] + (whole[1] - whole[0]) * q for q in (0.25, 0.5)]
    fields = [await p.value('#dsXmin'), await p.value('#dsXmax')]
    p.check('a range drawn in one chart: both have it, and the boxes', [all(abs(float(f) - w) < 0.02 * (whole[1] - whole[0]) for f, w in zip(fields, want)), [round(v, 6) for v in await p.ev(x.format('dsPlotTop'))] == [round(v, 6) for v in await p.ev(x.format('dsPlotBottom'))] == [round(float(f), 6) for f in fields], await p.ev(SEEN.format('dsXall'))], [True, True, True])
    await twice('dsPlotTop')
    p.check('pressed twice: all of x', [await p.ev(x.format('dsPlotTop')), await p.value('#dsXmin'), await p.ev(SEEN.format('dsXall'))], [whole, '', False])
    await p.ev(counted)
    await drawn('dsPlotBottom', 0.25, 0.5)
    was = await p.value('#dsXmin')
    await twice('dsPlotBottom', 0.4)
    by = await p.ev('window.__counted')  # 1 in a browser that is driven without a count of its presses
    p.check('  also with 0.4 s between the presses, where the browser counts two', [was != '', await p.ev(x.format('dsPlotTop')) == whole, await p.value('#dsXmin') == ''], [True, by == 2, by == 2])

    await p.tab('fit')
    await p.tick('input[name=dsFitFrom][value=percentiles]')
    await p.press('[data-on-click="ds:pointsExample"]')
    both = "(({ xaxis, yaxis }) => [xaxis.range, yaxis.range])(document.getElementById('dsPointsPlot')._fullLayout)"
    before = await p.ev(both)
    ways = []
    for apart in (0, 0.4):
        await drawn('dsPointsPlot', 0.3, 0.6, 60)
        near_by = await p.ev(both)
        await twice('dsPointsPlot', apart)
        ways.append([near_by[0] != before[0], near_by[1] != before[1], await p.ev(both) == before])
    p.check('  a chart that is alone takes both its axes, and gives both back', ways, [[True, True, True], [True, True, by == 2]])
    await p.tab('chart')
    await p.settled()

    types = "['dsPlotTop', 'dsPlotBottom'].map((i) => document.getElementById(i)._fullLayout.yaxis.type)"
    await p.tick('#dsLogY')
    first = await p.ev(types)
    await p.tick('#dsLogYBelow')
    p.check('log y is each chart\'s own', [first, await p.ev(types)], [['log', 'linear'], ['log', 'log']])
    await p.tick('#dsLogY', False)
    await p.tick('#dsLogYBelow', False)

    sizes = "[...document.querySelectorAll('#pane-chart .js-plotly-plot')].every((d) => Math.abs(d._fullLayout.width - d.clientWidth) <= 1 && Math.abs(d._fullLayout.height - d.clientHeight) <= 1)"
    bottom = "document.getElementById('dsPlotBottom').getBoundingClientRect().bottom <= innerHeight"
    got = []
    for w, h in ((1700, 1000), (1000, 700), (1280, 860)):
        await p.size(w, h)
        got.append([await p.until(sizes, 10), await p.ev(bottom)])
    p.check('the charts follow the window, and are both in it', got, [[True, True]] * 3)

    wide = "Math.round(document.getElementById('dsSide').getBoundingClientRect().width)"
    was = await p.ev(wide)
    p.check('the edge of the column lies between the list and the charts', await p.ev("(() => { const [side, edge, chart] = ['dsSide', 'dsResize', 'dsPlotTop'].map((id) => document.getElementById(id).getBoundingClientRect()); return [edge.left >= side.right, edge.right <= chart.left, edge.width >= 6, edge.height > 0.9 * side.height]; })()"), [True] * 4)
    at, y = await p.ev("(() => { const r = document.getElementById('dsResize').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
    await mouse('mouseMoved', at, y)
    await mouse('mousePressed', at, y, button='left', clickCount=1)
    for i in range(1, 5):
        await mouse('mouseMoved', at + 25 * i, y, button='left', buttons=1)
    await mouse('mouseReleased', at + 100, y, button='left', clickCount=1)
    p.check('  drawn by the mouse, and the charts take what is left', [await p.ev(wide) - was, await p.until(sizes, 10), await p.ev("document.getElementById('dsResize').getAttribute('aria-valuenow')")], [100, True, str(was + 100)])
    await p.settled()  # that width is kept before the next one is set, so that both have to be
    await p.ev("document.getElementById('dsResize').focus()")
    await p.key('ArrowLeft')
    await p.settled()
    await p.load()
    p.check('  moved by the keyboard too, and where it was left at the next visit', [await p.ev(wide) - was, await p.until(sizes, 10)], [80, True])
    p.check('  without a word of trouble', [await p.error(), p.errors], ['', []])

    # a phone
    await p.size(390, 844, True)
    await p.load(state=kept(normal('A', 5, 2), normal('B', 9, 1)))
    at = await p.ev("(() => { const r = document.getElementById('dsPlotTop').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.6]; })()")
    scrolled = "document.querySelector('.content').scrollTop"
    drawn_by_a_finger = await p.call('Input.synthesizeScrollGesture', {'x': at[0], 'y': at[1], 'yDistance': -200, 'gestureSourceType': 'touch', 'speed': 1200})
    await p.settled()
    if 'error' in drawn_by_a_finger:
        p.lines.append('    not looked at: a finger drawn over a chart (this browser has no such finger)')
    else:
        p.check('a finger drawn over a chart scrolls the page, and leaves x alone', [await p.ev(f'{scrolled} > 100'), await p.value('#dsXmin')], [True, ''])
    await p.ev(f'{scrolled} = 0')
    await p.settled()
    await p.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': at[0], 'y': at[1]}]})
    await p.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    p.check('  a tap shows the values there', await p.until("document.querySelectorAll('#dsPlotTop .hoverlayer text').length > 1", 10))
    await p.do('statsCopy')
    await p.settled()
    p.check('a message stands over the site\'s footer', await p.ev("(() => { const m = document.getElementById('dsStatus').getBoundingClientRect(); const f = document.querySelector('footer').getBoundingClientRect(); return [m.height > 10, m.bottom <= Math.min(f.top, innerHeight) + 1, m.left >= 0 && m.right <= innerWidth]; })()"), [True, True, True])
    p.check('  nothing went wrong', p.errors, [])


if __name__ == '__main__':
    main([('files', files), ('limits', limits), ('titles', titles), ('examples', examples), ('excel', excel), ('report', report), ('paper', paper), ('charts', charts)])

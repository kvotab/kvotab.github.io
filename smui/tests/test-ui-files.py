#!/usr/bin/env python3
"""smui.html in a real browser: the files of other programs (smui-spss.js,
smui-io.js, py/smui/files.py, py/smui/xport.py), opened as a user opens them.

An SPSS file by File > Open, before the Python engine has started: what comes
over (labels, codes for missing values, levels, dates, the weight), how the
grid, a launch dialog and a report show it; a packed one; portable, locked and
false ones. Workbooks: an old .xls and an .ods through the engine, their sheets
in Open with Options and read again; what other programs call .xls (a text, a
web page, Excel's XML of 2003); a saved web page's tables; a locked workbook.
Parquet and SAS transport files, one with two data sets. Import Multiple Files
with files of four kinds in one table. The same from a web address, by the
file's name and by what the site says it is.

The files are made by sav-write.js and made_files.py. How each format is read
to the last value is tested in test-spss.js, test_files.py and test_xport.py.

Start a server on the repository root and headless Chrome (the recipe is in
../../rb/tests/README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT (defaults 8791, 9291),
then

    python3 smui/tests/test-ui-files.py

With SMUI_SHOTS=<folder> it saves screenshots. Exit status 0 when every
check passes. The suite empties the list of recent files at its start and at
its end, and takes its files out of the browser's private file system.
"""
import asyncio
import base64
import datetime as dt
import json
import os
import sys

from cdp import BASE, DISK, ENGINE, Checks, Hand, open_page
from made_files import PARQUET, XLS, ods, xpt

SHOTS = os.environ.get('SMUI_SHOTS')
check = Checks()
HERE = os.path.dirname(os.path.abspath(__file__))

SURVEY = r'''{ label: 'En enkät', documents: ['Made by the test.'], weight: 'vikt', packed: 1, variables: [
  { name: 'kön', label: 'Respondentens kön', measure: 1, format: [5, 1, 0], labels: [[1, 'man'], [2, 'kvinna'], [9, 'vill inte svara']], missing: { codes: [9] }, values: [1, 2, 9, 2, 2, 1, 1, 2] },
  { name: 'nöjd', label: 'Nöjd med vården', measure: 2, labels: [[1, 'inte alls'], [2, 'ganska'], [3, 'mycket']], values: [3, 1, 2, 2, null, 3, 3, 1] },
  { name: 'ort', width: 12, measure: 1, values: ['Malmö', 'Åre', '', 'Hjo', 'Malmö', 'Malmö', 'Åre', 'Hjo'] },
  { name: 'svarade', format: [23, 11, 0], measure: 3, values: [26, 27, null, 26, 26, 26, 26, 26].map((d) => d && (Date.UTC(2026, 0, d) - Date.UTC(1582, 9, 14)) / 1000) },
  { name: 'längd', label: 'Längd (cm)', measure: 3, values: [181, 165.5, 170, 158, 172, 190, 176, 169] },
  { name: 'vikt', measure: 3, values: [1, 2, 1, 1, 3, 1, 1, 2] },
] }'''

HELPERS = r'''
window.__s = (ms) => new Promise((r) => setTimeout(r, ms));
window.__until = async (f, ms = 8000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = f(); if (v) return v; await __s(30); } return null; };
window.__mid = (e, dx = 0.5, dy = 0.5) => { if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width * dx, r.top + r.height * dy]; };
window.__bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
window.D = () => document.querySelector('.sm-import-dialog');
window.__menu = (name) => __mid([...document.querySelectorAll('.sm-menubar button')].find((b) => b.textContent === name));
window.__item = (label) => __mid([...document.querySelectorAll('.sm-menu button')].find((b) => b.querySelector('.sm-label') && b.querySelector('.sm-label').textContent === label));
window.__button = (label) => __mid([...document.querySelectorAll('.sm-dialog-foot button')].find((b) => b.textContent === label));
window.__toast = () => { const t = [...document.querySelectorAll('.sm-toast')].pop(); return t ? t.childNodes[0].textContent : null; };
window.__quiet = () => document.querySelectorAll('.sm-toast').forEach((t) => t.remove());
window.__tab = (t = SM.app.current) => ({ name: t.name, n: t.nrows, cols: t.columns.map((c) => [c.name, c.format && c.format.kind ? c.format.kind : c.dataType, ...[...c.values].slice(0, 5).map((v) => (SM.table.isMissing(v) ? null : SM.grid.cellText(c, v)))]) });
// files opened as File > Open opens them: the names of the tables that came, and what was said
window.__open = async (...files) => { __quiet(); const had = new Set(SM.app.tables); let error = null; try { await SM.app.openFiles(files); } catch (e) { error = e.message; } await __s(60);
  return { came: SM.app.tables.filter((t) => !had.has(t)).map((t) => __tab(t)), said: __toast(), error }; };
window.__shut = () => { for (const t of [...SM.app.tables]) SM.app.closeTable(t); __quiet(); };
'''


def b64(data):
    return json.dumps(base64.b64encode(data).decode())


def made(data, name):
    return f'new File([__bytes({b64(data)})], {json.dumps(name)})'


async def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        await asyncio.sleep(0.4)
        await page.shot(os.path.join(SHOTS, name))


async def started(page):
    for _ in range(300):
        if await page.ev('!!(window.SM && SM.app && SM.app.started && SM.importer && SM.recent && SM.web && SM.spss)'):
            break
        await asyncio.sleep(0.2)
    await page.ev(HELPERS + DISK)
    with open(os.path.join(HERE, 'sav-write.js'), encoding='utf-8') as f:
        await page.ev(f.read() + '\n;0')
    await page.ev(f'window.SURVEY = {SURVEY}; 0')


async def spss(page, hand):
    ev = page.ev
    await ev("(async () => { __picker(await __opfs('enkät.sav', await savBytes(SURVEY))); })()")
    await hand.click(await ev("__menu('File')"))
    await ev("__until(() => document.querySelector('.sm-menu'))")
    await shot(page, 'files-01-menu.png')
    await ev("window.__calls = []; SM.engine.callBytes = function (...a) { __calls.push(a[0]); return Object.getPrototypeOf(this).callBytes.apply(this, a); }; 0")
    await hand.click(await ev("__item('Open…')"))
    r = await ev("__until(() => SM.app.current).then(() => __tab())")
    r0 = await ev("(() => { delete SM.engine.callBytes; return __calls.length === 0 && SM.engine.state !== 'ready'; })()")
    check('File > Open on an SPSS file: names, dates, labels in place of codes', r, {'name': 'enkät', 'n': 8, 'cols': [
        ['kön', 'numeric', 'man', 'kvinna', None, 'kvinna', 'kvinna'], ['nöjd', 'numeric', 'mycket', 'inte alls', 'ganska', 'ganska', None], ['ort', 'character', 'Malmö', 'Åre', None, 'Hjo', 'Malmö'],
        ['svarade', 'date', '2026-01-26', '2026-01-27', None, '2026-01-26', '2026-01-26'], ['längd', 'numeric', '181', '165.5', '170', '158', '172'], ['vikt', 'numeric', '1', '2', '1', '1', '3']]})
    check('... the browser offered such files', await ev("['.sav', '.zsav', '.xls', '.ods', '.parquet', '.xpt'].every((x) => __asked[0].accept.includes(x))"), True)
    check('... read here, not by the Python engine', r0, True)
    check('modeling types by the levels of measurement, labels as notes', await ev('SM.app.current.columns.map((c) => [c.modelingType, c.notes || ""])'),
          [['nominal', 'Respondentens kön'], ['ordinal', 'Nöjd med vården'], ['nominal', ''], ['continuous', ''], ['continuous', 'Längd (cm)'], ['continuous', '']])
    check('the user-missing value is a missing value code, and the cell keeps it', await ev("(() => { const t = SM.app.current, c = t.columns[0]; return [c.missingCodes, SM.table.isMissing(c.values[2]), SM.table.storedOf(c, 2)]; })()"), [[9], True, 9])
    check('the file\'s label and documents are in the notes, and which variable weighs', await ev("(() => { const n = SM.app.current.notes; return [n.includes('En enkät'), n.includes('Made by the test.'), /vikt/.test(n)]; })()"), [True, True, True])
    r = await ev("(() => { const g = document.querySelector('.sm-grid:not([hidden])') || document.querySelector('.sm-grid'); return [...g.querySelectorAll('[role=gridcell], td')].slice(0, 40).map((x) => x.textContent).filter((x) => ['man', 'kvinna', 'mycket', 'Malmö', '2026-01-26'].includes(x)).length >= 5; })()")
    check('... as the grid shows them', r)
    await shot(page, 'files-02-survey.png')
    # (a browser that gives a page no handle to a file has no such list of them)
    check('it is as its file has it: nothing to lose, and in the list of recent files', await ev('__until(() => SM.recent.list().length || !__handles).then(() => [SM.app.unsaved().tables.length, SM.recent.list().map((e) => e.name)])'),
          [0, ['enkät.sav'] if ENGINE == 'chrome' else []])
    # the weight in a launch dialog
    await ev("SM.app.launch('distribution'); 0")
    r = await ev("""__until(() => document.querySelector('.sm-launch')).then(() => __s(80)).then(() => [...document.querySelectorAll('.sm-launch .sm-role')].filter((x) => /vikt/.test(x.textContent)).map((x) => x.querySelector('.sm-role-list').getAttribute('aria-label')))""")
    check('a launch dialog has the weight variable in Freq', r, ['Freq'])
    await shot(page, 'files-03-launch.png')
    await page.key('Escape')
    await ev("__until(() => !document.querySelector('.sm-dialog'))")
    # a report: the labels, and the coded value left out
    await ev("window.R1 = SM.app.openReport(SM.platforms.get('distribution'), { roles: { y: [SM.app.current.col('kön').id] }, options: {} }, SM.app.current); 0")
    r = await ev("""__until(() => { const v = document.querySelector('.sm-report') || R1.el; const s = (R1.el || v).textContent; return /kvinna/.test(s) && /Total/.test(s) ? s : null; }, 60000)""")
    check('Distribution counts by the labels, without the coded value', [bool(r), 'vill inte svara' in (r or ''), 'kvinna' in (r or '')], [True, False, True])
    await shot(page, 'files-04-distribution.png')
    await ev('SM.app.closeReport(R1); 0')

    r = await ev("(async () => { const a = __tab(); const b = await __open(new File([await savBytes({ ...SURVEY, packed: 2 })], 'packad.zsav')); return [JSON.stringify(b.came[0].cols) === JSON.stringify(a.cols), b.came[0].name, b.said]; })()")
    check('a .zsav is the same table', r, [True, 'packad', 'Opened packad.zsav: 8 rows × 6 columns. The file weights its rows by vikt, which goes into the Freq role of an analysis.'])
    r = await ev("(async () => { const b = await savBytes(SURVEY); const long = { ...SURVEY, variables: SURVEY.variables.map((v, i) => (i ? v : { ...v, missing: { range: [-1e300, 0.5] }, values: [1, 2, 0.25, 0.125, -7, 1, 1, 2] })) }; const c = await __open(new File([await savBytes(long)], 'omfång.sav')); return [c.came[0].cols[0].slice(2), SM.app.current.columns[0].missingCodes, b.length > 0]; })()")
    check('a range of missing values: those that are there', [r[0], sorted(r[1])], [['man', 'kvinna', None, None, None], [-7, 0.125, 0.25]])
    r = await ev("""(async () => { const b = await savBytes(SURVEY), n = SM.app.tables.length, out = [];
      for (const [bytes, name] of [[b.slice(0, 900), 'half.sav'], [new TextEncoder().encode('a;b\\n1;2\\n'), 'text.sav'], [new TextEncoder().encode('ASCII SPSS PORT FILE'), 'old.por'], [new TextEncoder().encode('\\u001c' + '\\0'.repeat(7) + 'ENCRYPTEDSAV' + 'x'.repeat(400)), 'locked.sav']]) { await __open(new File([bytes], name)); out.push(__toast()); }
      out.push(SM.app.tables.length - n); return out; })()""")
    check('files that are cut, something else, portable or locked: said, and no table', [bool(r[0]) and r[0].startswith('half.sav: '), r[1:4], r[4]],
          [True, ['text.sav: not an SPSS data file: it does not begin as one', "old.por: SPSS's portable files (.por) are not read; save it as .sav", 'locked.sav: the file is locked with a password, and only SPSS opens it; save it there without one'], 0])
    r = await ev("(async () => { const b = await __open(new File([await savBytes(SURVEY)], 'data.bin')); return b.came.map((t) => [t.name, t.n]); })()")
    check('an SPSS file under another name is told by its first bytes', r, [['data', 8]])


XML_2003 = ('<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Blad1"><Table>'
            '<Row><Cell><Data ss:Type="String">plats</Data></Cell><Cell><Data ss:Type="String">halt</Data></Cell><Cell><Data ss:Type="String">dag</Data></Cell></Row>'
            '<Row><Cell><Data ss:Type="String">Malmö</Data></Cell><Cell ss:Index="3"><Data ss:Type="DateTime">2025-12-01T00:00:00.000</Data></Cell></Row>'
            '<Row><Cell><Data ss:Type="String">Åre</Data></Cell><Cell><Data ss:Type="Number">0.25</Data></Cell><Cell><Data ss:Type="DateTime">2025-12-02T00:00:00.000</Data></Cell></Row></Table></Worksheet></Workbook>').encode()
PAGE = ('<!doctype html><html><head><meta charset="utf-8"><title>Sjöar</title></head><body><h1>Sjöar</h1><script>document.title = "x"</script><table><caption>Djup</caption><tr><th>sjö</th><th>djup</th></tr><tr><td>Vättern</td><td>128</td></tr>'
        '<tr><td>Siljan</td><td>134</td></tr></table><p>…</p><table><tr><th>år</th><th>nivå</th></tr><tr><td>2024</td><td>88,5</td></tr><tr><td>2025</td><td>88,1</td></tr></table></body></html>').encode()
# a page as an encyclopaedia writes one: notes' marks, a line end and a hidden key in cells, headings over two columns, a table for the looks
LANDS = ('<html><body><table role="presentation"><tr><td>Menu</td><td>Start</td></tr><tr><td>a</td><td>b</td></tr></table><table><caption>Länder</caption><tr><th rowspan="2">Land</th><th colspan="2">Folkmängd<br>(miljoner)</th></tr><tr><th>2024</th><th>2025<sup>[a]</sup></th></tr>'
         '<tr><td><span style="display:none">0752</span>Sverige<sup class="reference">[1]</sup></td><td>10,6<sup>[2]</sup></td><td>10,6</td></tr><tr><td>Norge<br>(med Svalbard)</td><td>5,6</td><td>5,6<sup>[note 3]</sup></td></tr>'
         '<tr hidden><td>Atlantis</td><td>0</td><td>0</td></tr><tr><td>Yta, m<sup>2</sup></td><td>1</td><td>2</td></tr></table></body></html>').encode()
MANY = ('<html><body>' + ''.join(f'<table><caption>Nr {k}</caption><tr><th>a</th><th>b</th></tr><tr><td>{k}</td><td>{k * k}</td></tr></table>' for k in range(1, 13)) + '</body></html>').encode()
PROV = [['plats', 'character', 'Malmö', 'Åre', 'Hjo'], ['dag', 'date', '2025-12-01', '2025-12-02', '2025-12-03'], ['stund', 'datetime', '2025-12-01 08:30:00', '2025-12-02 09:00:00', '2025-12-03 23:59:59'],
        ['halt', 'numeric', '1.25', '0.001', '12'], ['andel', 'numeric', '0.1', '0.25', '1'], ['godkänd', 'character', 'TRUE', 'FALSE', 'TRUE'], ['klocka', 'character', '08:30:00', '09:00:00', '23:59:59']]


async def workbooks(page, hand):
    ev = page.ev
    await ev('__shut(); 0')
    r = await ev(f'''(async () => {{ __quiet(); window.__said = []; const seen = new MutationObserver(() => {{ const t = __toast(); if (t && __said[__said.length - 1] !== t) __said.push(t); }}); seen.observe(document.body, {{ childList: true, subtree: true }});
      window.__xls = {made(XLS, 'prov.xls')}; const r = await __open(__xls); seen.disconnect(); return [r.came, __said[0]]; }})()''', timeout=180)
    check('an old .xls: a table for each sheet that has something', [t['name'] for t in r[0]], ['prov — Prov', 'prov — Koder'])
    check('... its title left out of the table, names, days, numbers', r[0][0]['cols'] if r[0] else None, PROV)
    check('... while Python starts, that is said', r[1], 'Reading prov.xls in the Python engine…')
    check('... and the title is in the notes', await ev("SM.app.tables[0].notes.includes('Made-up samples')"))
    await ev("SM.importer.open(SM.app, __xls); 0")
    r = await ev("__until(D, 60000).then(() => [...D().querySelectorAll('.sm-form select')[0].options].map((o) => o.textContent))")
    check('Open with Options: its sheets', r, ['Prov', 'Koder'])
    await shot(page, 'files-05-xls-options.png')
    r = await ev("""(async () => { const s = D().querySelectorAll('.sm-form select')[0]; s.value = '1'; s.dispatchEvent(new Event('change')); await __s(60); return [D().querySelector('.sm-form input').value, D().querySelector('.sm-paste-says').textContent]; })()""")
    check('... the other sheet, by a name that is free', [r[0], r[1].startswith('2 rows × 2 columns')], ['prov — Koder 2', True])
    await hand.click(await ev("__button('Cancel')"))
    await ev('__until(() => !D())')
    await ev("SM.importer.again(SM.app, SM.app.tables[0]); 0")
    r = await ev("__until(D, 60000).then(() => [D().querySelector('h2').textContent, D().querySelector('.sm-paste-says').textContent.split(';')[0]])")
    check('Read the File Again… on a table of it', r, ['Read the File Again', '3 rows × 7 columns'])
    await hand.click(await ev("__button('Cancel')"))
    await ev('__until(() => !D())')

    book = ods({'Mätningar': [['tid', 'halt (mg/l)', 'ok'], [dt.datetime(2025, 12, 1, 8, 30), 0.1, True], [dt.datetime(2025, 12, 2), 2, False]], 'Tomt': [], '<b>&': [['a'], [1]]})
    r = await ev(f"__open({made(book, 'labb.ods')})", timeout=180)
    check('an .ods: the same, whatever a sheet is called', r['came'], [{'name': 'labb — Mätningar', 'n': 2, 'cols': [['tid', 'datetime', '2025-12-01 08:30:00', '2025-12-02 00:00:00'], ['halt (mg/l)', 'numeric', '0.1', '2'], ['ok', 'character', 'TRUE', 'FALSE']]},
          {'name': 'labb — <b>&', 'n': 1, 'cols': [['a', 'numeric', '1']]}])
    lock = b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1' + bytes(600) + 'EncryptedPackage'.encode('utf-16-le') + bytes(600)
    r = await ev(f"(async () => {{ const a = await __open({made(lock, 'hemlig.xlsx')}), b = await __open({made(lock[:8] + bytes(600), 'trasig.xls')}); return [a.came.length, a.said, b.came.length, b.said]; }})()", timeout=180)
    check('a workbook locked with a password, and one that is damaged: said', [r[0], r[1], r[2], r[3].startswith('trasig.xls: the workbook could not be read: ')], [0, 'hemlig.xlsx: the workbook is locked with a password; save it without one', 0, True])

    # what other programs call .xls, and web pages: read here, without the engine
    r = await ev(f"__open({made('plats;halt;dag\n Malmö;;2025-12-01\nÅre;0,25;2025-12-02\n'.replace(' Malmö', 'Malmö').encode('cp1252'), 'export.xls')})")
    LAKES = [['plats', 'character', 'Malmö', 'Åre'], ['halt', 'numeric', None, '0.25'], ['dag', 'date', '2025-12-01', '2025-12-02']]
    check('a text called .xls is read as the text it is', r['came'], [{'name': 'export', 'n': 2, 'cols': LAKES}])
    r = await ev(f"__open({made(XML_2003, 'gammal.xls')})")
    check('Excel\'s XML of 2003', r['came'], [{'name': 'gammal', 'n': 2, 'cols': LAKES}])
    r = await ev(f"(async () => {{ const a = await __open({made(PAGE, 'sjöar.html')}), b = await __open({made(PAGE, 'sjöar.xls')}); return [a.came, b.came.map((t) => t.cols[0][2])]; }})()")
    check('a saved web page: its tables, by their captions', r, [[{'name': 'sjöar — Djup', 'n': 2, 'cols': [['sjö', 'character', 'Vättern', 'Siljan'], ['djup', 'numeric', '128', '134']]},
          {'name': 'sjöar — Table 2', 'n': 2, 'cols': [['år', 'numeric', '2024', '2025'], ['nivå', 'numeric', '88.5', '88.1']]}], ['Vättern', '2024']])
    r = await ev(f"__open({made(LANDS, 'länder.html')})")
    check('... read as it is seen: no marks of notes, nothing hidden, a line end is a blank, one name of two headings, no table that is there for the looks', r['came'], [{'name': 'länder', 'n': 3, 'cols': [
        ['Land', 'character', 'Sverige', 'Norge (med Svalbard)', 'Yta, m2'], ['Folkmängd (miljoner), 2024', 'numeric', '10.6', '5.6', '1'], ['Folkmängd (miljoner), 2025', 'numeric', '10.6', '5.6', '2']]}])
    r = await ev("(async () => { const a = await __open(new File(['<!doctype html><p>nothing here</p>'], 'tom.html')), b = await __open(new File(['<?xml version=\"1.0\"?><Workbook xmlns=\"urn:schemas-microsoft-com:office:spreadsheet\"><Worksheet><Table><Row>'], 'halv.xls')); return [a.came, a.said, b.came, b.said]; })()")
    check('... one without a table, and XML that breaks off: said', r, [[], 'tom.html: a web page with no table in it', [], 'halv.xls: the workbook is damaged, or not all of it is there: its XML breaks off or is not well formed'])
    n = await ev('SM.app.tables.length')
    r = await ev(f"(async () => {{ const r = await __open({made(MANY, 'många.html')}); await __until(D); const s = D().querySelectorAll('.sm-form select')[0]; s.value = '6'; s.dispatchEvent(new Event('change')); await __s(60); return [r.came, r.said, D().querySelector(`label[for=\"${{s.id}}\"]`).textContent, s.options.length, D().querySelector('.sm-form input').value]; }})()")
    check('... one with twelve tables: which one to open is asked', r, [[], 'många.html has 12 tables: choose the one to open.', 'Table', 12, 'många — Nr 7'])
    await hand.click(await ev("__button('Open')"))
    check('... and that one opens', await ev(f"__until(() => !D()).then(() => [SM.app.tables.length - {n}, __tab()])"), [1, {'name': 'många — Nr 7', 'n': 1, 'cols': [['a', 'numeric', '7'], ['b', 'numeric', '49']]}])


async def engine_files(page):
    ev = page.ev
    await ev('__shut(); 0')
    r = await ev(f"__open({made(PARQUET, 'brunnar.parquet')})", timeout=240)
    check('a Parquet file', r['came'], [{'name': 'brunnar', 'n': 3, 'cols': [['plats', 'character', 'Malmö', 'Åre', None], ['halt', 'numeric', '1.25', None, '12'], ['antal', 'numeric', '1', '2', '3'],
          ['id', 'character', '1152921504606846977', '1152921504606846978', '5'], ['dag', 'date', '2025-12-01', '2025-12-02', None], ['ok', 'numeric', 'True', 'False', None], ['djup', 'character', 'ytan', 'botten', 'ytan']]}])
    check('... with the levels of its dictionary in their order', await ev("(() => { const c = SM.app.current.col('djup'); return [c.modelingType, c.valueOrder]; })()"), ['nominal', ['ytan', 'botten']])
    r = await ev(f"(async () => {{ const a = await __open(new File([__bytes({b64(PARQUET)}).slice(0, 900)], 'halv.parquet')), b = await __open(new File(['a;b\\n1;2\\n'], 'fel.parquet')); return [a.came.length, a.said, b.said]; }})()", timeout=120)
    check('... one that is cut, and one that is none', [r[0], r[1].startswith('halv.parquet: the file is damaged, or not all of it is there'), r[2]], [0, True, 'fel.parquet: not a Parquet or an Arrow file: it does not begin as one'])
    two = xpt(('BRUNN', 'Brunnar i Småland', [('NAMN', 'Brunnens namn', '', 8, ['Källa', 'Ödla', '']), ('DJUP', 'Djup (m)', '', 'n', [12.5, 0, None]), ('BORRAD', '', 'YYMMDD', 'n', [21915, None, 0])]),
              ('PROV', '', [('PH', '', '', 'n', [7.1, 6.8])]), version=8)
    r = await ev(f"__open({made(two, 'brunnar.xpt')})", timeout=120)
    check('a SAS transport file of two data sets: two tables', r['came'], [{'name': 'BRUNN', 'n': 3, 'cols': [['NAMN', 'character', 'Källa', 'Ödla', None], ['DJUP', 'numeric', '12.5', '0', None], ['BORRAD', 'date', '2020-01-01', None, '1960-01-01']]},
          {'name': 'PROV', 'n': 2, 'cols': [['PH', 'numeric', '7.1', '6.8']]}])
    check('... with the labels as notes', await ev("(() => { const t = SM.app.tables.find((x) => x.name === 'BRUNN'); return [t.notes, t.columns.map((c) => c.notes || '')]; })()"), ['Brunnar i Småland', ['Brunnens namn', 'Djup (m)', '']])


async def many(page, hand):
    """File > Import Multiple Files: files of several kinds in one table."""
    ev = page.ev
    await ev('__shut(); 0')
    await hand.click(await ev("__menu('File')"))
    await ev("__until(() => document.querySelector('.sm-menu'))")
    await hand.click(await ev("__item('Import Multiple Files…')"))
    r = await ev(f'''(async () => {{ await __until(() => document.querySelector('.sm-dialog'));
      const d = document.querySelector('.sm-dialog'), as = [...d.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'stack')); as.value = 'stack'; as.dispatchEvent(new Event('change'));
      const files = [new File([await savBytes({{ variables: [{{ name: 'plats', width: 6, values: ['Lund'] }}, {{ name: 'halt', values: [3] }}] }})], 'a.sav'), {made(PARQUET, 'b.parquet')}, {made('plats;halt\nYstad;0,5\n'.encode(), 'c.csv')},
        {made(ods({'Blad': [['plats', 'halt'], ['Kivik', 7]]}), 'd.ods')}, new File(['not this'], 'e.docx'), new File(['nor this'], 'f.sav')];
      const input = d.querySelector('input[type=file]'), dt = new DataTransfer(); files.forEach((f) => dt.items.add(f)); input.files = dt.files; input.dispatchEvent(new Event('change')); await __s(50);
      return d.querySelector('.smi-files').textContent.replace(/ \\(.*/, ''); }})()''')
    check('Import Multiple Files as data takes files of every kind that holds a table', r, '6 files chosen, 5 matching the filter')
    await shot(page, 'files-06-many.png')
    await hand.click(await ev("__button('Import')"))
    r = await ev("__until(() => SM.app.current && !document.querySelector('.sm-dialog'), 120000).then(() => __s(80)).then(() => { const t = SM.app.current; return [t.nrows, ['File Name', 'plats', 'halt'].map((n) => t.col(n).values.map((v) => (SM.table.isMissing(v) ? null : v))), t.notes, __toast()]; })", timeout=180)
    check('... their rows in one table, each with its file', r[:2], [6, [['a.sav', 'b.parquet', 'b.parquet', 'b.parquet', 'c.csv', 'd.ods'], ['Lund', 'Malmö', 'Åre', None, 'Ystad', 'Kivik'], [3, 1.25, None, 12, 0.5, 7]]])
    check('... and what was not read', ['f.sav: not an SPSS data file' in r[2], r[3].endswith('6 rows from 4 tables; 1 file not read')], [True, True])


async def web(page):
    ev = page.ev
    await ev('__shut(); 0')
    r = await ev(f'''(async () => {{ const real = window.fetch, S = await savBytes(SURVEY), P = __bytes({b64(PARQUET)}), H = __bytes({b64(PAGE)});
      const ANSWERS = {{ '/data/enk%C3%A4t.sav': [S, 'application/octet-stream'], '/export/17': [P, 'application/vnd.apache.parquet'], '/report.xls': [H, 'text/html'], '/report': [H, 'text/html'], '/sheet': [__bytes({b64(XLS)}), 'application/vnd.ms-excel'] }};
      window.fetch = async (u, o) => {{ const url = new URL(String(u), location.href); if (url.hostname !== 'example.org') return real(u, o); const [b, type] = ANSWERS[url.pathname]; return new Response(b, {{ headers: {{ 'content-type': type }} }}); }};
      const out = []; try {{ for (const a of Object.keys(ANSWERS)) {{ try {{ const got = await SM.web.fetchFile(`https://example.org${{a}}`); const had = new Set(SM.app.tables); await SM.app.openFiles([got.file], {{ origin: got.url }}); out.push([got.file.name, SM.app.tables.filter((t) => !had.has(t)).map((t) => [t.name, t.nrows])]); }} catch (e) {{ out.push(e.message.split('.')[0]); }} }} }} finally {{ window.fetch = real; }} return out; }})()''', timeout=180)
    check('from a web address: by the name, or by what the site says it is; a web page is refused unless it is called .xls', r,
          [['enkät.sav', [['enkät', 8]]], ['17.parquet', [['17', 3]]], ['report.xls', [['report — Djup', 2], ['report — Table 2', 2]]], 'That address is a web page, not a data file', ['sheet.xls', [['sheet — Prov', 3], ['sheet — Koder', 2]]]])


async def main():
    page = await open_page(BASE + '/smui.html', 1280, 860)
    hand = Hand(page)
    try:
        await started(page)
        await page.ev('SM.recent.clear && SM.recent.clear(); 0')
        await spss(page, hand)
        await workbooks(page, hand)
        await engine_files(page)
        await many(page, hand)
        await web(page)
        check('no script errors', page.errors, [])
        await page.ev("(async () => { SM.recent.clear && await SM.recent.clear(); await __rm('enkät.sav'); return 1; })()")
    finally:
        await page.close()
    return check.done()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))

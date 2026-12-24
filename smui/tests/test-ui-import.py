#!/usr/bin/env python3
"""smui.html in a real browser: a file read by choice (smui-import.js).

File > Open with Options…: the browser's file dialog (a stand-in, since a
test cannot press in the browser's own), then the page's: the file's first
lines with their marks, what was found beside every choice, the table's
first rows. Every choice made and taken back; a click on a line, and on the
one that Automatic starts on; a number of lines that is none; a line's text
selected to copy it. The table that comes of it: its names, types, notes,
its own name, nothing to lose, in the list of recent files. A workbook: its
sheets, the name that follows the sheet until it is typed over. A file
larger than the dialog reads: the table is made of all of it.

File > Open on a file with something to tell: the note, and its button.
Read the File Again…: by a file's handle (the browser's own private file
system gives the test real ones) after the file has grown on the disk, with
the names, properties, formulas and row states of the table kept, and one
step of Undo and of Redo; what goes is said beforehand; the browser that
refuses, the file that is gone; a file from a web address fetched again;
a table that came from no file. Reports made of the table find it.

The (i); the dark theme; a phone. How a text is read is in test-readtext.js,
what becomes of a table read again in test-reread.js.

Start a server on the repository root and headless Chrome (the recipe is in
../../rb/tests/README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT (defaults 8791, 9291),
then

    python3 smui/tests/test-ui-import.py

With SMUI_SHOTS=<folder> it saves screenshots. Exit status 0 when every
check passes. The suite empties the list of recent files at its start and at
its end, and takes its files out of the browser's private file system.
"""
import asyncio
import base64
import io
import json
import os
import sys
import zipfile

from cdp import BASE, DISK, ENGINE, Checks, Hand, open_page

SHOTS = os.environ.get('SMUI_SHOTS')
check = Checks()

# a logger's file as Excel on a Swedish Windows writes it: a title and an empty line above, units under the names, a note below
STATION = ('Mätstation 12;;;\nLogger LT-3;;;\n;;;\nDatum;Nivå;Flöde;Kommentar\n;m;l/s;\n31/12/2025;1 234,5;12,5;\n01/01/2026;1 235,1;13,1;blåsigt\n'
           '02/01/2026;-;12,9;"is, snö"\n03/01/2026;1 236,0;13,4;\n;;;\nKälla: egna mätningar;;;\n').encode('cp1252')

NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
RNS = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'


def xlsx(sheets):
    """A workbook of sheets [(name, rows of numbers, texts and None)]."""
    def cell(v):
        return '<c/>' if v is None else f'<c><v>{v}</v></c>' if isinstance(v, (int, float)) else f'<c t="inlineStr"><is><t>{v}</t></is></c>'
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>')
        z.writestr('xl/workbook.xml', f'<?xml version="1.0"?><workbook {NS} {RNS}><sheets>' + ''.join(f'<sheet name="{n}" sheetId="{k + 1}" r:id="rId{k + 1}"/>' for k, (n, _) in enumerate(sheets)) + '</sheets></workbook>')
        z.writestr('xl/_rels/workbook.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   + ''.join(f'<Relationship Id="rId{k + 1}" Target="worksheets/sheet{k + 1}.xml"/>' for k in range(len(sheets))) + '</Relationships>')
        for k, (_, rows) in enumerate(sheets):
            z.writestr(f'xl/worksheets/sheet{k + 1}.xml', f'<?xml version="1.0"?><worksheet {NS}><sheetData>' + ''.join('<row>' + ''.join(cell(v) for v in r) + '</row>' for r in rows) + '</sheetData></worksheet>')
    return out.getvalue()


BOOK = xlsx([('Lakes', [['Survey 2025', None, None], [None, None, None], ['lake', 'depth', 'pH'], [None, 'm', None], ['Vättern', 128, 7.6], ['Siljan', 134, 7.1], ['Mälaren', 64, 7.9]]),
             ('Notes', [['what', 'who'], ['sampled', 'field team']]),
             ('Empty', [])])

HELPERS = r'''
window.__s = (ms) => new Promise((r) => setTimeout(r, ms));
window.__until = async (f, ms = 8000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = f(); if (v) return v; await __s(30); } return null; };
window.__mid = (e, dx = 0.5, dy = 0.5) => { if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width * dx, r.top + r.height * dy]; };
window.__bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
window.D = () => document.querySelector('.sm-import-dialog');
window.F = (k) => D().querySelector(`[data-choice=${k}]`);
// what the dialog shows
window.__imp = () => { const d = D(); if (!d) return null; return {
  title: d.querySelector('h2').textContent, says: d.querySelector('.sm-paste-says').textContent, error: d.querySelector('.sm-paste-says').classList.contains('is-error'),
  note: d.querySelector('.sm-import-remarks').textContent, stays: (d.querySelector('.sm-import-stays') || {}).textContent,
  head: [...d.querySelectorAll('.sm-paste-preview th')].map((t) => `${t.childNodes[0].textContent}: ${(t.childNodes[1] || {}).textContent}`),
  rows: [...d.querySelectorAll('.sm-paste-preview tbody tr')].map((r) => [...r.children].map((c) => c.textContent).join(' | ')) }; };
window.__marks = () => [...D().querySelectorAll('.sm-raw-line')].map((x) => [...x.children].slice(0, 2).map((y) => y.textContent).join(' ').trim());
window.__found = () => Object.fromEntries([...D().querySelectorAll('[data-choice]')].map((e) => [e.dataset.choice, e.tagName === 'SELECT' ? e.options[0].textContent : e.placeholder]));
window.__pick = async (k, v) => { const e = F(k); e.value = v; e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); await __s(k === 'skip' ? 260 : 30); return __imp(); };
window.__line = (n) => __mid(D().querySelector(`.sm-raw-line[data-line="${n - 1}"]`), 0.1);
window.__button = (label) => __mid([...D().querySelectorAll('.sm-dialog-foot button')].find((b) => b.textContent === label));
window.__foot = async (label) => { [...D().querySelectorAll('.sm-dialog-foot button')].find((b) => b.textContent === label).click(); await __until(() => !D() || D().querySelector('.sm-paste-says.is-error')); await __s(60); return !D(); };
window.__toast = () => { const t = [...document.querySelectorAll('.sm-toast')].pop(); return t ? [t.childNodes[0].textContent, t.querySelector('button.sm-toast-do, button')?.textContent || null] : null; };
window.__quiet = () => document.querySelectorAll('.sm-toast').forEach((t) => t.remove());
// a table: its columns with their first cells as the grid shows them
window.__tab = (t = SM.app.current) => ({ name: t.name, n: t.nrows, cols: t.columns.map((c) => [c.name, c.format && c.format.kind ? c.format.kind : c.dataType, ...[...c.values].slice(0, 5).map((v) => (SM.table.isMissing(v) ? null : SM.grid.cellText(c, v)))]) });
window.__steps = () => SM.app.undoStack.map((u) => u.label);
// File > an item, by the menu
window.__menu = (name) => __mid([...document.querySelectorAll('.sm-menubar button')].find((b) => b.textContent === name));
window.__item = (label) => __mid([...document.querySelectorAll('.sm-menu button')].find((b) => b.querySelector('.sm-label') && b.querySelector('.sm-label').textContent === label));
'''


async def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        await asyncio.sleep(0.4)
        await page.shot(os.path.join(SHOTS, name))


async def started(page):
    for _ in range(300):
        if await page.ev('!!(window.SM && SM.app && SM.app.started && SM.importer && SM.recent && SM.web)'):
            break
        await asyncio.sleep(0.2)
    await page.ev(HELPERS + DISK)


def b64(data):
    return json.dumps(base64.b64encode(data).decode())


async def choices(page, hand):
    """File > Open with Options…: the dialog, and every choice."""
    ev = page.ev
    await ev(f"(async () => {{ __picker(await __opfs('station.csv', __bytes({b64(STATION)}))); }})()")
    await hand.click(await ev("__menu('File')"))
    await ev("__until(() => document.querySelector('.sm-menu'))")
    await hand.click(await ev("__item('Open with Options…')"))
    check('File > Open with Options… opens the dialog for the file chosen', await ev('__until(D).then(() => __imp().title)'), 'Open with Options')
    check('... the browser is asked for one file: a text or a workbook', await ev("[__asked.length, __asked[0].multiple, __asked[0].accept]"), [1, False, ['.csv', '.tsv', '.txt', '.dat', '.tab', '.xlsx', '.xlsm', '.xls', '.xlsb', '.ods', '.html', '.htm']])
    r = await ev('__imp()')
    check('the table it makes, in a line', [r['says'], r['error']], ['4 rows × 4 columns, separated by semicolons; the first row is the column names, the second their units.', False])
    check('... and with its first rows', [r['head'], r['rows']], [['Datum: date', 'Nivå (m): number', 'Flöde (l/s): number', 'Kommentar: text'],
          ['2025-12-31 | 1234.5 | 12.5 | ', '2026-01-01 | 1235.1 | 13.1 | blåsigt', '2026-01-02 | • | 12.9 | is, snö', '2026-01-03 | 1236 | 13.4 | ']])
    check('the file\'s lines, each with what it is taken for', await ev('__marks()'), ['1 above', '2 above', '3 above', '4 names', '5 units', '6', '7', '8', '9', '10', '11'])
    check('what was found, beside every choice', await ev('__found()'), {'encoding': 'Automatic: Western (Windows-1252)', 'sep': 'Automatic: semicolons', 'skip': 'Automatic: 3', 'header': 'Automatic: the names', 'units': 'Automatic: units', 'decimal': 'Automatic: comma', 'dates': 'Automatic: day, month, year'})
    check('... and the remarks of the reading', r['note'], 'The text above and under the table is in its notes. The units of the second row are in the names.')
    await shot(page, 'import-01-dialog.png')

    # ---- a click on a line
    await hand.click(await ev('__line(5)'))
    r = await ev('__imp()')
    check('a click on line 5: the table starts there', [await ev("F('skip').value"), (await ev('__marks()'))[:6], r['head'][1:3], r['rows'][0].split(' | ')[0]], ['4', ['1 above', '2 above', '3 above', '4 above', '5 names', '6'], ['m: number', 'l/s: number'], '2025-12-31'])
    await hand.click(await ev('__line(4)'))
    check('a click on the line that Automatic starts on: Automatic again', [await ev("F('skip').value"), (await ev('__imp()'))['head'][1]], ['', 'Nivå (m): number'])
    r = await ev("(async () => { const t = D().querySelectorAll('.sm-raw-line')[6].querySelector('.sm-raw-text'), s = getSelection(); s.selectAllChildren(t); t.click(); await __s(60); const out = [String(s), F('skip').value]; s.removeAllRanges(); return out; })()")
    check('a line\'s text selected, to copy it, starts nothing there', r, ['01/01/2026;1 235,1;13,1;blåsigt', ''])

    # ---- the choices, one after another
    r = await ev("__pick('skip', '0')")
    check('Lines above the table: none: the title is the first row', [(await ev('__marks()'))[0] != '1 above', r['head'][0].startswith('Mätstation 12') or r['head'][0].startswith('Column 1')], [True, True])
    r = await ev("__pick('skip', 'x')")
    check('... letters: said, no table shown', [r['says'], r['error'], r['rows'], (await ev('__marks()'))[3]], ['No table: Lines above the table: a whole number, or nothing for Automatic.', True, [], '4'])
    await hand.click(await ev("__button('Open')"))
    check('... and Open makes none', await ev('__s(200).then(() => [!!D(), SM.app.tables.length])'), [True, 0])
    await ev("__pick('skip', '')")
    r = await ev("__pick('sep', ',')")
    check('Columns separated by: comma', [r['says'].split(';')[0].split(',')[0], 'separated by commas' in r['says'] or '1 column' in r['says']], [r['says'].split(';')[0].split(',')[0], True])
    await ev("__pick('sep', 'auto')")
    r = await ev("__pick('header', 'data')")
    check('First row: data: the names are a row like the others', [r['head'][1], 'the first row is data' in r['says'], (await ev('__marks()'))[3]], ['Column 2: text', True, '4'])
    await ev("__pick('header', 'auto')")
    r = await ev("__pick('units', 'data')")
    check('Second row: data', [r['head'][1].split(':')[0], r['rows'][0].split(' | ')[1], 'units' in r['says'], (await ev('__marks()'))[4]], ['Nivå', 'm', False, '5'])
    await ev("__pick('units', 'auto')")
    r = await ev("__pick('dates', 'text')")
    check('Dates: left as text', [r['head'][0], r['rows'][0].split(' | ')[0]], ['Datum: text', '31/12/2025'])
    r = await ev("__pick('dates', 'mdy')")
    check('... month, day, year, which 31/12 is not: text, not a wrong date', [r['head'][0], r['rows'][0].split(' | ')[0]], ['Datum: text', '31/12/2025'])
    await ev("__pick('dates', 'auto')")
    r = await ev("__pick('decimal', 'point')")
    check('Decimal mark: point: 12,5 is no number then', [r['head'][2].split(': ')[1], r['rows'][0].split(' | ')[2]], ['text', '12,5'])
    await ev("__pick('decimal', 'auto')")
    r = await ev("__pick('encoding', 'macintosh')")
    check('Text encoding: another: the letters show it, in the lines and in the names', ['Nivå' in r['head'][1], await ev("D().querySelector('.sm-raw-line .sm-raw-text').textContent !== 'Mätstation 12;;;'")], [False, True])
    r = await ev("__pick('encoding', 'auto')")
    check('every choice back on Automatic: the first reading again', [r['says'], r['head'][1]], ['4 rows × 4 columns, separated by semicolons; the first row is the column names, the second their units.', 'Nivå (m): number'])

    # ---- Open
    await ev("D().querySelector('.sm-form input[type=text]').value = '  Lake level '")
    await hand.click(await ev("__button('Open')"))
    check('Open: the dialog closes', await ev('__until(() => !D()).then(() => !D())'), True)
    r = await ev('__tab()')
    check('the table: its own name, its columns and cells', r, {'name': 'Lake level', 'n': 4, 'cols': [
        ['Datum', 'date', '2025-12-31', '2026-01-01', '2026-01-02', '2026-01-03'], ['Nivå (m)', 'numeric', '1234.5', '1235.1', None, '1236'],
        ['Flöde (l/s)', 'numeric', '12.5', '13.1', '12.9', '13.4'], ['Kommentar', 'character', None, 'blåsigt', 'is, snö', None]]})
    check('... its notes hold the lines above and below it', await ev("['Mätstation 12', 'Logger LT-3', 'Källa: egna mätningar'].map((x) => SM.app.current.notes.includes(x))"), [True] * 3)
    check('... it is as its file has it, in front, told of', await ev('[SM.app.unsaved().tables.length, SM.app.activeTab === SM.app.tabOf(SM.app.current), __toast()[0]]'), [0, True, 'Opened station.csv: 4 rows × 4 columns'])
    # (a browser that gives a page no handle to a file has no such list of them)
    check('... and its file is in the list of recent files, with its handle', await ev("__until(() => SM.recent.list().length || !__handles).then(() => SM.recent.list().map((e) => [e.kind, e.name, !!e.handle]))"),
          [['file', 'station.csv', True]] if ENGINE == 'chrome' else [])

    # ---- the file dialog closed, and a file with no choices to make
    await ev("(async () => { __quiet(); __picker(null); await SM.importer.choose(SM.app); await __s(150); })()")
    check('the browser\'s file dialog closed without a file: nothing', await ev('[!!D(), __toast(), SM.app.tables.length]'), [False, None, 1])
    r = await ev('''(async () => { const t = new SM.Table({ name: 'Kept', columns: [{ name: 'a', dataType: 'numeric', values: [1, 2] }] });
      __picker(await __opfs('kept.json', JSON.stringify(t.toJSON()))); await SM.importer.choose(SM.app); await __until(() => SM.app.tables.length === 2); return [!!D(), SM.app.current.name, SM.app.current.nrows]; })()''')
    check('a file of another kind opens as File > Open opens it', r, [False, 'Kept', 2])
    r = await ev(f'''(async () => {{ const real = window.showOpenFilePicker, click = HTMLInputElement.prototype.click; window.showOpenFilePicker = undefined; let inputs = [];
      try {{ HTMLInputElement.prototype.click = function () {{ if (this.type !== 'file') return click.call(this); inputs.push(this.accept); const dt = new DataTransfer(); dt.items.add(new File([__bytes({b64(STATION)})], 'plain.csv')); this.files = dt.files; this.dispatchEvent(new Event('change')); }};
        await SM.importer.choose(SM.app); await __until(D); return [inputs, __imp().says.split(',')[0]]; }} finally {{ window.showOpenFilePicker = real; HTMLInputElement.prototype.click = click; await __foot('Cancel'); }} }})()''')
    check('a browser without that dialog: the page\'s own field for files', r, [['.csv,.tsv,.txt,.dat,.tab,.xlsx,.xlsm,.xls,.xlsb,.ods,.html,.htm'], '4 rows × 4 columns'])


async def workbooks(page, hand):
    ev = page.ev
    await ev(f"(async () => {{ __quiet(); window.__x = new File([__bytes({b64(BOOK)})], 'survey.xlsx'); await SM.importer.open(SM.app, __x); }})()")
    r = await ev("[[...D().querySelectorAll('.sm-form label')].map((l) => l.textContent), [...D().querySelectorAll('.sm-form select')[0].options].map((o) => o.textContent), D().querySelector('.sm-form input').value]")
    check('a workbook: its sheets that hold something, and the choices that a sheet has', r, [['Table name', 'Sheet', 'Lines above the table', 'First row', 'Second row', 'Dates'], ['Lakes', 'Notes'], 'survey — Lakes'])
    r = await ev('__imp()')
    check('... the first sheet', [r['says'], r['head'], (await ev('__marks()'))[:5]], ['3 rows × 3 columns; the first row is the column names, the second their units.', ['lake: text', 'depth (m): number', 'pH: number'], ['1 above', '2 above', '3 names', '4 units', '5']])
    await ev("(async () => { const s = D().querySelectorAll('.sm-form select')[0]; s.value = '1'; s.dispatchEvent(new Event('change')); await __s(40); })()")
    r = await ev("[D().querySelector('.sm-form input').value, __imp().head, __imp().rows]")
    check('another sheet: its table, and the name follows it', r, ['survey — Notes', ['what: text', 'who: text'], ['sampled | field team']])
    r = await ev("(async () => { const i = D().querySelector('.sm-form input'), s = D().querySelectorAll('.sm-form select')[0]; i.value = 'Mine'; i.dispatchEvent(new Event('input')); s.value = '0'; s.dispatchEvent(new Event('change')); await __s(40); return [i.value, __imp().head.length]; })()")
    check('... but not once it is typed over', r, ['Mine', 3])
    await hand.click(await ev('__line(5)'))
    r = await ev('__imp()')
    check('a click on row 5: a table without names', [r['head'], r['rows'][0]], [['Column 1: text', 'Column 2: number', 'Column 3: number'], 'Vättern | 128 | 7.6'])
    await hand.click(await ev('__line(3)'))
    await ev("__foot('Open')")
    check('Open: the sheet chosen, one table', await ev('[SM.app.tables.length, __tab()]'), [3, {'name': 'Mine', 'n': 3, 'cols': [['lake', 'character', 'Vättern', 'Siljan', 'Mälaren'], ['depth (m)', 'numeric', '128', '134', '64'], ['pH', 'numeric', '7.6', '7.1', '7.9']]}])
    r = await ev("(async () => { try { await SM.importer.open(SM.app, new File(['no workbook'], 'odd.xlsx')); return 'opened'; } catch (e) { return [!!D(), e.message.length > 10]; } })()")
    check('a workbook that is none: an error in words, and no dialog', r, [False, True])


async def large(page):
    r = await page.ev('''(async () => { let s = 'Logger 7\\n\\ntime;x;site\\n'; for (let i = 0; i < 80000; i++) s += `${i};${String((i % 13) / 4).replace('.', ',')};s${i % 5}\\n`;
      const f = new File([s], 'big.csv'); await SM.importer.open(SM.app, f); const says = __imp().says; const lines = D().querySelectorAll('.sm-raw-line').length; await __foot('Open'); await __until(() => SM.app.current.name === 'big');
      const t = SM.app.current; return [f.size > 1e6, says.replace(/^[\\d,]+ rows/, 'some rows').replace(/ of \\d\\.\\d MB/, ' of n MB'), lines <= 61, t.nrows, t.columns.map((c) => c.values[79999]), t.columns.map((c) => c.name)]; })()''', timeout=90)
    check('a file larger than the dialog reads: its beginning is shown, and that is said; the table is made of all of it', r,
          [True, 'some rows × 3 columns, separated by semicolons; the first row is the column names. That is the beginning of the file, 600 kB of n MB: the table is made of all of it.', True, 80000, [79999, 2.5, 's4'], ['time', 'x', 'site']])
    await page.ev('SM.app.closeTable(SM.app.current)')
    # rows of sixteen bytes after a heading as long as it takes for that
    r = await page.ev('''(async () => { const P = SM.importer.PART; let s = `day;${'n'.repeat((P - 6 - 5) % 16 + 16)}\n`; for (let i = 0; s.length < P + 1000; i++) s += `2025-01-${10 + i % 20};${1000 + i % 1000}\n`;
      await SM.importer.open(SM.app, new File([s], 'cut.csv')); const i = __imp(); const r = [s.slice(P - 7, P), i.head.map((h) => h.split(': ')[1]), i.note]; await __foot('Cancel'); return r; })()''', timeout=90)
    check('... which ends inside a date: that line is not read, and the column is of dates', r, ['\n2025-0', ['date', 'number'], ''])


async def by_handle(page, hand):
    """Read the File Again… where the browser gives the page a handle to the file."""
    ev = page.ev
    # ---- by a file's handle: the file has grown on the disk, and the table has been worked on
    r = await ev('''(async () => { window.__h = await __opfs('levels.csv', 'when,v,site,odd\\n2025-12-01,1,a,x\\n2025-12-02,2,b,y\\n'); __picker(__h); __quiet(); await SM.app.chooseFiles(); await __until(() => SM.app.current.name === 'levels');
      const t = window.L = SM.app.current; t.renameColumn('v', 'Level'); t.col('site').notes = 'where'; t.setState([1], 'excluded', true); t.setColor([0], 3);
      const k = t.addColumn({ name: 'twice', dataType: 'numeric', values: [] }); SM.formula.apply(t, k, ':Level * 2'); t.addColumn({ name: 'by hand', dataType: 'numeric', values: [7, 8] }); t.removeColumn(t.col('odd').id);
      return [t.nrows, t.columns.map((c) => c.name), SM.app.unsaved().tables.includes(t)]; })()''')
    check('a table opened by the browser\'s file dialog, and worked on', r, [2, ['when', 'Level', 'site', 'twice', 'by hand'], True])
    check('its red triangle has Read the File Again…', await ev("SM.app.tableMenu().filter((x) => x.label === 'Read the File Again…').map((x) => !!x.disabled)"), [False])
    await ev("__opfs('levels.csv', 'when,v,site,odd\\n2025-12-01,1,a,x\\n2025-12-02,2,b,y\\n2025-12-03,5,c,z\\n').then(() => 1)")
    await ev("SM.app.tableMenu().find((x) => x.label === 'Read the File Again…').action()")
    r = await ev('__until(D).then(__imp)')
    check('the file has grown: it is read as it is now, and the dialog says that the row states stay', [r['says'], r['stays'], r['rows'][-1]], ['3 rows × 4 columns, separated by commas; the first row is the column names.', 'The rows that were there are the same: they keep their row states.', '2025-12-03 | 5 | c | z'])
    await shot(page, 'import-03-again.png')
    await ev("__foot('Read Again')")
    r = await ev("[__tab(L), [...L.state].map((v) => v & 2 ? 'excluded' : ''), [...L.color], L.col('site').notes, L.source]")
    want = {'name': 'levels', 'n': 3, 'cols': [['when', 'date', '2025-12-01', '2025-12-02', '2025-12-03'], ['Level', 'numeric', '1', '2', '5'], ['site', 'character', 'a', 'b', 'c'],
                                                ['odd', 'character', 'x', 'y', 'z'], ['twice', 'numeric', '2', '4', '10'], ['by hand', 'numeric', '7', '8', None]]}
    check('Read Again: the new row; the name, the formula and the notes given to the columns stay, and the column filled by hand; the deleted one is back', r[0], want)
    check('... the row states and colours too', [r[1], r[2], r[3]], [['', 'excluded', ''], [3, -1, -1], 'where'])
    await ev('SM.app.undo()')
    check('one step of Undo takes all of it back', await ev("[L.nrows, L.columns.map((c) => c.name), [...L.color]]"), [2, ['when', 'Level', 'site', 'twice', 'by hand'], [3, -1]])

    # ---- a file whose rows are others, and that has lost a column
    await ev("__opfs('levels.csv', 'when,site\\n2026-01-01,q\\n').then(() => 1)")
    await ev("SM.app.tableMenu().find((x) => x.label === 'Read the File Again…').action()")
    r = await ev('__until(D).then(__imp)')
    check('a file that has lost a column and has other rows: what goes is said before it does', r['stays'], 'Not in the file, so these columns go: Level, twice, by hand. The rows are not those that were there: the row states (excluded, hidden, labeled, colours, markers) go.')
    await hand.click(await ev("__button('Cancel')"))
    check('Cancel leaves the table as it is', await ev("__until(() => !D()).then(() => [L.nrows, L.columns.length])"), [2, 5])

    # ---- refused, and gone
    r = await ev('''(async () => { const P = FileSystemFileHandle.prototype, q = P.queryPermission, a = P.requestPermission, asked = [], out = [];
      const tried = async () => { try { await SM.importer.again(SM.app, L); return D() ? 'opened' : 'nothing'; } catch (e) { return e.message; } };
      try { P.queryPermission = async (o) => { asked.push(`query ${o.mode}`); return 'prompt'; };
        P.requestPermission = async (o) => { asked.push(`request ${o.mode}`); return 'denied'; }; out.push(await tried());
        P.requestPermission = async (o) => { asked.push(`request ${o.mode}`); return 'granted'; }; out.push(await tried()); await __foot('Cancel');
      } finally { P.queryPermission = q; P.requestPermission = a; }
      await __rm('levels.csv'); out.push(await tried()); return [asked, out, L.nrows]; })()''')
    check('the browser asks for the file again where it wants to; refused, or gone from its place: said, nothing changed', r,
          [['query read', 'request read', 'query read', 'request read'], ['levels.csv: the browser was not let read it', 'opened', 'levels.csv is not where it was. File > Open finds it where it is.'], 2])
    r = await ev('''(async () => { __quiet(); SM.app.showTab(SM.app.tabOf(L)); const b = document.querySelector('button[aria-label="Table options"]');
      b.click(); await __s(120); const m = [...document.querySelectorAll('.sm-menu button')].find((x) => /Read the File Again/.test(x.textContent)); if (!m) return [...document.querySelectorAll('.sm-menu button')].map((x) => x.textContent); m.click(); await __until(__toast, 3000); return [!!D(), __toast() && __toast()[0]]; })()''')
    check('... and by the menu the reason is in a note, not a script error', r, [False, 'levels.csv is not where it was. File > Open finds it where it is.'])


async def again(page, hand):
    """The note of File > Open, and Read the File Again…"""
    ev = page.ev
    r = await ev('''(async () => { __quiet(); await SM.app.openFiles([new File(['Lab 1\\n\\nwhen,v\\n01/02/2025,1\\n03/04/2025,2\\n05/06/2025,4\\n'], 'visits.csv')]); await __until(__toast); return [__toast(), __tab()]; })()''')
    check('File > Open on dates that can be read in two ways: they stay text, and the note says so and offers another reading', [r[0][0], r[0][1], r[1]['cols'][0][:3]],
          ['Opened visits.csv: 3 rows × 2 columns. The text above the table is in its notes. Column when: 01/02/2025 can be read as day, month, year or as month, day, year, so it stays text (Cols > Column Info makes dates of it).', 'Read It Another Way…', ['when', 'character', '01/02/2025']])
    await shot(page, 'import-02-note.png')
    # a report of the table, made before it is read again
    await ev("window.R0 = SM.app.openReport(SM.platforms.get('distribution'), { roles: { y: [SM.app.current.col('v').id] }, options: {} }, SM.app.current); window.V = SM.app.current; __s(100)")
    await hand.click(await ev("__mid([...document.querySelectorAll('.sm-toast button')].find((b) => /Another Way/.test(b.textContent)))"))
    r = await ev("__until(D).then(() => [__imp().title, F('dates').options[0].textContent, D().querySelector('.sm-dialog-lead').textContent.startsWith('The file as it is now, read into visits:'), [...D().querySelectorAll('.sm-form label')][0].textContent])")
    check('... which opens the dialog for the table: no name to give, no order of dates found', r, ['Read the File Again', 'Automatic', True, 'Text encoding'])
    r = await ev("__pick('dates', 'dmy')")
    check('Dates: day, month, year', [r['head'][0], r['rows'][0]], ['when: date', '2025-02-01 | 1'])
    ids = await ev('V.columns.map((c) => c.id)')
    n0 = await ev('__steps().length')
    await hand.click(await ev("__button('Read Again')"))
    await ev('__until(() => !D())')
    r = await ev(f'[__tab(V), JSON.stringify(V.columns.map((c) => c.id)) === {json.dumps(json.dumps(ids, separators=(",", ":")))}, SM.app.tables.filter((t) => t.name.startsWith("visits")).length, __steps().slice({n0}), SM.app.activeTab === SM.app.tabOf(V), __toast()[0], SM.app.unsaved().tables.includes(V)]')
    check('Read Again: the same table, its columns the same columns, one step of Undo, in front, still as its file has it', r,
          [{'name': 'visits', 'n': 3, 'cols': [['when', 'date', '2025-02-01', '2025-04-03', '2025-06-05'], ['v', 'numeric', '1', '2', '4']]}, True, 1, ['Read the File Again'], True, 'visits: 3 rows × 2 columns read again', False])
    await ev('SM.app.undo()')
    r1 = await ev('__tab(V).cols[0].slice(0, 3)')
    await ev('SM.app.redo()')
    check('... Undo and Redo', [r1, await ev('__tab(V).cols[0].slice(0, 3)')], [['when', 'character', '01/02/2025'], ['when', 'date', '2025-02-01']])
    check('... the report made before finds its column', await ev("(() => { const c = R0.table.col(R0.spec.roles.y[0]); return [R0.table === V, c && c.name]; })()"), [True, 'v'])
    await ev('SM.app.closeReport(R0)')

    # ---- a file that the page has no handle to, changed on the disk since: the browser does not let it be read
    r = await ev('''(async () => { const f = new File(['a,b\\n1,2\\n'], 'moved.csv'); await SM.app.openFiles([f]); const t = SM.app.current, gone = async () => { throw new DOMException('could not be read', 'NotReadableError'); };
      f.arrayBuffer = gone; f.slice = () => ({ arrayBuffer: gone }); let said = ''; try { await SM.importer.again(SM.app, t); } catch (e) { said = e.message; } const out = [!!D(), said, t.nrows]; SM.app.closeTable(t); return out; })()''')
    check('a file changed on the disk that the browser gives no way back to: said', r,
          [False, 'moved.csv has changed or moved since it was opened, and the browser gives the page no way back to it. Open it again with File > Open.', 1])

    # ---- a file from a web address
    r = await ev('''(async () => { const real = window.fetch; let text = 'when,v\\n2025-12-01,1\\n2025-12-02,2\\n', down = false, asked = 0;
      window.fetch = async (u, o) => { if (!String(u).includes('example.org')) return real(u, o); asked++; if (down) throw new TypeError('Failed to fetch'); return new Response(text, { headers: { 'content-type': 'text/csv' } }); };
      try { const got = await SM.web.fetchFile('https://example.org/data/levels.csv'); await SM.app.openFiles([got.file], { origin: got.url }); const t = SM.app.current; const out = [t.source];
        text += '2025-12-03,5\\n'; await SM.importer.again(SM.app, t); await __until(D); await __foot('Read Again'); out.push(t.nrows, t.source, asked, SM.app.unsaved().tables.includes(t));
        down = true; __quiet(); await SM.importer.again(SM.app, t); await __until(D); out.push(__toast()[0].endsWith('What was fetched the first time is read.'), __imp().says.split(',')[0].split(' ×')[0]); await __foot('Cancel'); SM.app.closeTable(t); return out;
      } finally { window.fetch = real; } })()''')
    check('a file from a web address is fetched again; when it cannot be, what is there is read, and that is said', r, ['from https://example.org/data/levels.csv', 3, 'from https://example.org/data/levels.csv', 2, False, True, '3 rows'])

    # ---- a workbook's sheet, and a table from no file
    r = await ev('''(async () => { await SM.app.openFiles([__x]); await __s(100); const t = SM.app.tables.find((x) => x.name === 'survey — Notes'); await SM.importer.again(SM.app, t); await __until(D);
      const out = [D().querySelector('.sm-form select').value, __imp().head]; await __foot('Cancel'); return out; })()''')
    check('a table of a workbook\'s second sheet: that sheet', r, ['1', ['what: text', 'who: text']])
    r = await ev('''(async () => { const t = new SM.Table({ name: 'made here', columns: [{ name: 'a', dataType: 'numeric', values: [1] }] }); SM.app.addTable(t); const off = SM.app.tableMenu().find((x) => x.label === 'Read the File Again…').disabled;
      let said = ''; try { await SM.importer.again(SM.app, t); } catch (e) { said = e.message; } SM.app.closeTable(t); return [off, said]; })()''')
    check('a table from no file: the item is dimmed', r, [True, 'made here did not come from a text file or a workbook that was opened in this visit.'])


async def main():
    page = await open_page(BASE + '/smui.html')
    await started(page)
    await page.ev("SM.recent.clear ? SM.recent.clear() : null")
    hand = Hand(page)
    await choices(page, hand)
    await workbooks(page, hand)
    await large(page)
    if ENGINE == 'chrome':
        await by_handle(page, hand)
    await again(page, hand)
    await page.ev(f"(async () => {{ SM.importer.open(SM.app, new File([__bytes({b64(STATION)})], 'station.csv')); await __until(D); D().querySelector('.sm-dialog-head .info-btn').click(); await __s(200); }})()")
    r = await page.ev("(() => { const p = document.querySelector('.info-panel'); const t = p.textContent; return [p.querySelector('.info-panel-title').textContent, [...p.querySelectorAll('h3, h4')].map((h) => h.textContent).slice(0, 4), ['Text encoding', 'Columns separated by', 'Lines above the table', 'First row', 'Second row', 'Decimal mark', 'Dates'].every((x) => t.includes(x))]; })()")
    check('the (i) explains every choice', r, ['Open with Options', ['The first lines', 'The choices', 'What a column becomes', 'Read the File Again'], True])
    await shot(page, 'import-04-info.png')
    check('no script errors, nothing on the console', (page.errors, page.console), ([], []))
    await page.ev("(async () => { SM.recent.clear ? SM.recent.clear() : null; for (const n of ['station.csv', 'kept.json', 'levels.csv']) await __rm(n); await __s(100); })()")
    await page.close()

    # ---- a phone in the dark theme -----------------------------------------------------------------------------------
    page = await open_page(BASE + '/smui.html', width=390, height=844, dark=True)
    await page.call('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 844, 'deviceScaleFactor': 2, 'mobile': True}, session=page.sid)
    await started(page)
    await page.ev(f"(async () => {{ SM.importer.open(SM.app, new File([__bytes({b64(STATION)})], 'station.csv')); await __until(D); await __s(200); }})()")
    r = await page.ev('''(() => { const d = D(), b = d.querySelector('.sm-dialog-body'), foot = [...d.querySelectorAll('.sm-dialog-foot button')].map((x) => x.getBoundingClientRect());
      const small = [...d.querySelectorAll('input, select')].filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).length;
      const lum = (c) => { const v = c.match(/[\\d.]+/g).slice(0, 3).map((x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const back = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/, 0\\)|transparent/.test(c)) return c; } return 'rgb(255, 255, 255)'; };
      const contrast = (e) => { const a = lum(getComputedStyle(e).color), z = lum(back(e)); return (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05); };
      const faint = [...d.querySelectorAll('.sm-raw-n, .sm-raw-tag, .sm-raw-text, .sm-paste-says, .sm-import-remarks, .sm-paste-preview th, .sm-paste-kind, .sm-form label')].filter((e) => e.textContent.trim() && contrast(e) < 4.5).map((e) => [e.className || e.tagName, +contrast(e).toFixed(2)]);
      return [b.scrollWidth <= b.clientWidth + 1, document.documentElement.scrollWidth <= innerWidth, foot.every((r) => r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight), small, faint.slice(0, 4)]; })()''')
    check('a phone in the dark theme: nothing wider than the screen, the buttons in sight, fields that do not zoom the page, every text clear of its ground', r, [True, True, True, 0, []])
    await shot(page, 'import-05-phone.png')
    check('no script errors, nothing on the console (a phone)', (page.errors, page.console), ([], []))
    await page.close()


asyncio.run(main())
sys.exit(check.done())

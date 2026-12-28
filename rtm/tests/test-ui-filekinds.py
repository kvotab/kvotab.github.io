#!/usr/bin/env python3
"""rtm.html, files of every kind in a real browser: chosen with Open… or dropped on the page, by themselves, in a folder
or in a .zip, with the window of the models open and without. A text is read whatever its letters are written in, and it
is said where they had to be guessed; what is no text is refused by its name with what it is, what is too large with its
size, and the model text is left as it was. An input for PHREEQC goes into the panel a water is written from or to the
Batch tab, a database of PHREEQC's is loaded and chosen, a table goes to the Batch tab; an input that was replaced can be
brought back. test-files.js proves the rules by which a text is read and known.

Run as rtm_parts.py says: python3 rtm/tests/test-ui-filekinds.py [part ...] [--together N]
"""
import base64
import io
import json
import os
import tempfile
import zipfile

from rtm_parts import A, check, ex, main, shot

STATUS = A.STATUS
TONE = "(document.getElementById('rtmStatus').className.match(/warn|error|ok/) || [''])[0]"
WATER = "document.getElementById('rtmPqWater').value"
BATCH = "document.getElementById('rtmPqBatchText').value"
TAB = 'RtmUI.state.tab'
FOCUS = 'document.activeElement.id'
LINE = "document.getElementById('rtmGallerySaid').textContent"

INPUT = 'SOLUTION 1\n  temp 15\n  pH 7.4\n  units mmol/kgw\n  Na 50\n  Cl 50 charge\nEND\n'
OTHER = 'SOLUTION 1\n  temp 25\n  pH 6\n  units mmol/kgw\n  K 1\n  Cl 1 charge\nEND\n'
MODEL = '# {}\n<SETTINGS>\nTEND = 10\n\n<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = 0.1\n'
OLDER = MODEL.format('Provtagning vid Åspö, 5 °C')
PNG = b'\x89PNG\r\n\x1a\n\0\0\0\rIHDR' + bytes(range(256)) * 4
# A database of the reader's own: water, sodium and chloride.
SHORT = """SOLUTION_MASTER_SPECIES
H     H+    -1  H      1.008
H(0)  H2     0  H
H(1)  H+    -1  0
E     e-     0  0      0
O     H2O    0  O      16
O(0)  O2     0  O
O(-2) H2O    0  0
Na    Na+    0  Na     22.99
Cl    Cl-    0  Cl     35.45
Alkalinity H+ -1 1 1
SOLUTION_SPECIES
H+ = H+
e- = e-
H2O = H2O
Na+ = Na+
Cl- = Cl-
H2O = OH- + H+
  log_k -14
2 H2O = O2 + 4 H+ + 4 e-
  log_k -86.08
2 H+ + 2 e- = H2
  log_k -3.15
END
"""
SKB = [('run.py', "pm = parent_directory() + '/databases/'\np0 = pm + 'reaction.in'\np1 = pm + 'solutions.in'\npaths = [p0, p1]\n"
                  "solver = Solver(processes = (*db.reaction,), solutions = (*db.solution,),\n                t_span = (0, 10, 'seconds'))\n"),
       ('reaction.in', 'REACTION;r\nSTOICHIOMETRY;EXPRESSION;ARGUMENTS\nA = B;k*[A];k = 0.1\n'),
       ('solutions.in', 'SOLUTION;s\nunits;mol/L\nSPECIES;CONCENTRATION\nA;1\nB;0\n')]
READ_OLDER = '{} is not UTF-8, so it was read as Windows-1252, as older programs write a text: look at its special letters.'
IN_PANEL = ('{} is an input for PHREEQC: it is in the panel “A water from PHREEQC”, over the model text. “Write the model” there makes the model '
            'text of it.')
BATCH_TOO = ' A table of waters is opened on the Batch tab, or dropped there.'
NOTHING = ("Nothing here can be opened: a model text (.rtm, .txt), a file of work (.rtmwork), an input or a database of PHREEQC's (.pqi, .dat), skbrtm's databases and script "
           '(.in, .py), the folder they are in, or a .zip of any of these.')

DROPS = tempfile.TemporaryDirectory(prefix='rtm-kinds-')


def raw(what):
    return what if isinstance(what, bytes) else what.encode('utf-8')


def zipped(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
        for name, what in files:
            z.writestr(name, raw(what))
    return buf.getvalue()


async def drop(page, files, sel='.rtm-tabs', folder=False):
    """Files on the disk, [(name, text or bytes)], brought to the page by the browser and let go over an element; as a
    folder, the folder they are in."""
    top = tempfile.mkdtemp(dir=DROPS.name)
    where = os.path.join(top, 'a set')
    os.mkdir(where)
    for name, what in files:
        at = os.path.join(where, name)
        os.makedirs(os.path.dirname(at), exist_ok=True)
        with open(at, 'wb') as f:
            f.write(raw(what))
    at = await A.spot_of(page, sel)
    paths = [where] if folder else [os.path.join(where, name) for name, _ in files]
    for kind in ('dragEnter', 'dragOver', 'drop'):
        await page.call('Input.dispatchDragEvent', {'type': kind, 'x': at[0], 'y': at[1],
                                                    'data': {'items': [], 'files': paths, 'dragOperationsMask': 1}}, session=page.sid)


async def give(page, sel, files):
    """Files chosen in a file field, [(name, text or bytes)]."""
    await page.ev("""(() => { const dt = new DataTransfer();
      for (const [name, b] of %s) dt.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], name));
      const box = document.querySelector(%s); box.files = dt.files; box.dispatchEvent(new Event('change', { bubbles: true })); })()"""
                  % (json.dumps([[n, base64.b64encode(raw(w)).decode()] for n, w in files]), json.dumps(sel)))


async def said(page, doing, starts=''):
    """What the status line says once something is done, `doing` awaited here: the first thing it says that begins so."""
    since = await page.ev('window.__said.length')
    await doing
    found = "window.__said.slice(%d).find((s) => s.startsWith(%s)) || null" % (since, json.dumps(starts))
    await A.until(page, f'({found}) !== null')
    return await page.ev(found) or f'(only {await page.ev(f"window.__said.slice({since})")})'


async def tab(page, name):
    await A.press(page, f'.rtm-tabs button[data-tab="{name}"]')


async def part_letters(page):
    """A model text in the letters of every program that writes one."""
    await A.compiled(page)
    text = MODEL.format('Åspö, 5 °C')
    for what, data in [('UTF-8', text.encode()), ('UTF-8 with its mark', b'\xef\xbb\xbf' + text.encode()),
                       ('UTF-16 as Windows writes it', text.encode('utf-16-le').join([b'\xff\xfe', b''])),
                       ('UTF-16 the other way round', b'\xfe\xff' + text.encode('utf-16-be'))]:
        await A.set_text(page, 'nothing\n')
        got = await said(page, drop(page, [('aspo.rtm', data)]), 'Compiled')
        check(f'{what}: the text as it was written, with no word of it', [await page.ev(A.TEXT) == text, got[:9], 'aspo.rtm' in got], [True, 'Compiled:', False])
    got = await said(page, give(page, '#rtmFile', [('old.rtm', OLDER.encode('cp1252'))]), 'Compiled')
    check('neither: read as Windows-1252, and said', [await page.ev(A.TEXT) == OLDER, got.endswith(READ_OLDER.format('old.rtm')), await page.ev(TONE)], [True, True, 'ok'])
    await shot(page, 'kinds-older')
    got = await said(page, drop(page, [('set.zip', zipped([('a/old.rtm', OLDER.encode('cp1252'))]))]), 'Compiled')
    check('  likewise out of a .zip', [await page.ev(A.TEXT) == OLDER, got.endswith(READ_OLDER.format('old.rtm'))], [True, True])
    named = OLDER.replace('A ', 'Å ')
    got = await said(page, give(page, '#rtmFile', [('names.rtm', named.encode('cp1252'))]), 'The model does not compile')
    check('  and with a mistake, where such a letter stands in a name', [await page.ev(A.TEXT) == named, got.endswith(READ_OLDER.format('names.rtm')), await page.ev(TONE)], [True, True, 'error'])


async def part_refused(page):
    """What cannot be opened is refused by its name, with why, and the model text stands."""
    await A.compiled(page)
    before = await page.ev(A.TEXT)
    big = b'# ' + b'x' * 21_000_000
    for what, files, want in [
        ('a picture called a model text', [('photo.rtm', PNG)], 'photo.rtm is no text, but a picture (PNG).'),
        ('packed bytes called one', [('model.txt', bytes(range(256)) * 40)], 'model.txt is no text, whatever its name says.'),
        ('a text over the limit, with its size', [('big.rtm', big)], 'big.rtm is 21 MB, and a text of 20 MB at most is opened here.'),
        ('an empty one', [('empty.rtm', b'')], 'empty.rtm is empty: nothing was opened.'),
        ('a document of Word\'s', [('notes.docx', b'PK\x03\x04' + bytes(40))], NOTHING),
        ('a picture that says it is one', [('photo.png', PNG)], NOTHING),
        ('a note without an ending', [('readme', b'Solution chemistry of uranium\n\nTo be read first.\n')], NOTHING),
        ('a table, where no table is opened', [('waters.csv', b'water,pH\nw1,7\n')], NOTHING + BATCH_TOO),
        ('several, each with its reason', [('a.rtm', PNG), ('b.rtm', b'%PDF-1.7 ...')], 'a.rtm is no text, but a picture (PNG). b.rtm is no text, but a PDF.'),
        ('a .zip that is none', [('broken.zip', b'not a zip at all')], 'The drop could not be read: broken.zip could not be read as a .zip'),
        ('a .zip of nothing', [('none.zip', zipped([]))], NOTHING),
        ('a .zip of .zips', [('two.zip', zipped([('one.zip', zipped([('a.rtm', MODEL)]))]))], NOTHING),
        ('a small .zip of something huge', [('bomb.zip', zipped([('big.rtm', b'x' * 60_000_000)]))], 'big.rtm is 60 MB, and a text of 20 MB at most is opened here.'),
    ]:
        got = await said(page, drop(page, files))
        check(f'{what}: said, and nothing opened', [got if got == want else got[:len(want)], await page.ev(TONE) in ('warn', 'error'), await page.ev(A.TEXT) == before], [want, True, True])
    got = await said(page, give(page, '#rtmFile', [('photo.png', PNG)]))
    check('chosen by its name with Open…, the picture is refused for what it is', got, 'photo.png is no text, but a picture (PNG).')
    # One that can be opened beside one that cannot.
    got = await said(page, drop(page, [('good.rtm', MODEL.format('good')), ('photo.rtm', PNG)]), 'Compiled')
    check('beside a model text, the text is opened and the picture spoken of', [await page.ev(A.TEXT) == MODEL.format('good'), got.endswith(' photo.rtm is no text, but a picture (PNG).'), await page.ev(TONE)],
          [True, True, 'warn'])


async def part_theirs(page):
    """What opened before opens as it did: skbrtm's files, and texts with no species yet."""
    await A.compiled(page)
    got = await said(page, drop(page, SKB, folder=True), 'Compiled')
    check('skbrtm\'s script and databases, in their folder, are one model', [got[:9], await page.ev("document.getElementById('rtmExampleAbout').textContent.startsWith('Opened 3 skbrtm files as one model.')"), 'A' in await page.ev(A.TEXT)],
          ['Compiled:', True, True])
    await A.set_text(page, 'nothing\n')
    await give(page, '#rtmFile', [('all.in', SKB[1][1] + '\n' + SKB[2][1])])
    check('one database of its by itself, whose sections have names that are PHREEQC\'s keywords too', await A.until(page, A.TEXT + ".includes('<REACTIONS>')"))
    draft = '# to come\n<SETTINGS>\nTEND = 10\n'
    await drop(page, [('draft.rtm', draft)])
    check('a text with no <SPECIES> yet is the model text all the same', await A.settle(page, A.TEXT, draft), draft)
    note = 'Solution chemistry of uranium\n\nTo be read first.\n'
    await drop(page, [('note.txt', note)])
    check('and so is a note: it is a text', await A.settle(page, A.TEXT, note), note)
    await A.press(page, '#rtmBringBack')
    check('  and the text before is a press away', await A.settle(page, A.TEXT, draft), draft)


async def part_input(page):
    """An input for PHREEQC, whatever it is called, goes into the panel a water is written from."""
    await A.compiled(page)
    before = await page.ev(A.TEXT)
    got = await said(page, drop(page, [('water.pqi', INPUT)]), 'water.pqi')
    check('a .pqi dropped: said where it is and what makes a model of it', got, IN_PANEL.format('water.pqi'))
    check('  the panel is open on it, with the keyboard in it, and the model text is as it was',
          [await page.ev(f"[document.getElementById('rtmPq').hidden, {WATER}, {FOCUS}, {TAB}]"), await page.ev(A.TEXT) == before], [[False, INPUT, 'rtmPqWater', 'model'], True])
    await shot(page, 'kinds-input')
    # Write the model makes the text of it, as of one typed there.
    got = await said(page, A.press(page, '#rtmPqWrite'), 'Compiled')
    check('  and Write the model writes it', 'Na+' in await page.ev(A.TEXT))
    # From another tab, by Open…, without an ending, with the line ends of Windows.
    await tab(page, 'time')
    got = await said(page, drop(page, [('ex1', OTHER.replace('\n', '\r\n'))]), 'ex1')
    check('one without an ending, dropped on another tab, is known by what is in it, and the line ends of Windows are read as any others',
          [got, await page.ev(f'[{WATER}, RtmUI.pq.water, {TAB}]')], [IN_PANEL.format('ex1'), [OTHER, OTHER, 'model']])
    got = await said(page, give(page, '#rtmFile', [('water.txt', INPUT)]), 'water.txt')
    check('one called .txt, by Open…', [got, await page.ev(WATER)], [IN_PANEL.format('water.txt'), INPUT])
    got = await said(page, drop(page, [('set.zip', zipped([('lab/a.pqi', OTHER), ('lab/b.pqi', INPUT)]))]), 'a.pqi')
    check('of two at once, one is opened and the other named as left out', [got, await page.ev(WATER)], [IN_PANEL.format('a.pqi') + ' 1 other input left out: one is opened at a time.', OTHER])
    got = await said(page, drop(page, [('old.pqi', INPUT.replace('SOLUTION 1', 'SOLUTION 1 Äspö').encode('cp1252'))]), 'old.pqi')
    check('one in older letters is said to be so', [got, 'Äspö' in await page.ev(WATER)], [IN_PANEL.format('old.pqi') + ' ' + READ_OLDER.format('old.pqi'), True])
    # In the panel's own Open….
    got = await said(page, give(page, '#rtmPqWaterFile', [('mine.pqi', INPUT)]), 'mine.pqi')
    check('the panel\'s own Open… reads one', [got, await page.ev(WATER)], ['mine.pqi opened: the input for PHREEQC.', INPUT])
    got = await said(page, give(page, '#rtmPqWaterFile', [('photo.pqi', PNG)]), 'photo.pqi')
    check('  and refuses what is no text, the input as it was', [got, await page.ev(WATER)], ['photo.pqi is no text, but a picture (PNG).', INPUT])
    got = await said(page, give(page, '#rtmPqWaterFile', [('short.dat', SHORT)]), 'short.dat')
    check('  and a database, with where that is opened', [got, await page.ev(WATER)], ["short.dat is a database of PHREEQC's, not an input for it: open it under Database.", INPUT])


async def part_database(page):
    """A database of PHREEQC's, by itself and with an input."""
    await A.compiled(page)
    before = await page.ev(A.TEXT)
    got = await said(page, drop(page, [('short.dat', SHORT)]), 'short.dat')
    check('a database dropped is read by PHREEQC and chosen', [got[:20], await page.ev("[RtmUI.pqDatabase().name, document.getElementById('rtmPqDb').value]"), await page.ev(A.TEXT) == before],
          ['short.dat is loaded:', ['short.dat', 'short.dat'], True])
    got = await said(page, drop(page, [('mine.dat', SHORT.replace('Halite', 'Salt')), ('water.pqi', INPUT)]), 'water.pqi')
    check('with an input, both: the input in the panel, and the database said', [got, await page.ev(f'[RtmUI.pqDatabase().name, {WATER}]')],
          [IN_PANEL.format('water.pqi') + ' With mine.dat, which is loaded and chosen.', ['mine.dat', INPUT]])
    bad = SHORT.replace('Na+ = Na+', 'Na+ = Na+ + Zz')
    got = await said(page, drop(page, [('bad.dat', bad)]), 'PHREEQC cannot read')
    check('one that PHREEQC cannot read is said, and the one before stays', [got.startswith('PHREEQC cannot read bad.dat as a database: '), await page.ev('RtmUI.pqDatabase().name')], [True, 'mine.dat'])
    got = await said(page, give(page, '#rtmPqDbFile', [('photo.dat', PNG)]), 'photo.dat')
    check('opened in the picker, a picture is refused for what it is', [got, await page.ev("document.getElementById('rtmPqDb').value")], ['photo.dat is no text, but a picture (PNG).', 'mine.dat'])


async def part_batch(page):
    """The Batch tab: tables of every kind, and an input with its settings."""
    await A.compiled(page)
    await tab(page, 'batch')
    table = 'RtmUI.pq.batchTable && [RtmUI.pq.batchTable.name, RtmUI.pq.batchTable.columns, RtmUI.pq.batchTable.rows]'
    csv = 'water,pH,plats\nw1,7,Åspö\nw2,8,Laxemar\n'
    want = lambda name: [name, ['water', 'pH', 'plats'], [['w1', '7', 'Åspö'], ['w2', '8', 'Laxemar']]]
    got = await said(page, drop(page, [('waters.csv', csv)], sel='#rtmPqBatchText'), 'waters.csv')
    check('a table dropped while the tab is open is the batch\'s', [got, await page.ev(table)], ['waters.csv: 2 rows and 3 columns.', want('waters.csv')])
    await shot(page, 'kinds-table')
    got = await said(page, give(page, '#rtmPqBatchFile', [('u16.csv', b'\xff\xfe' + csv.replace(',', '\t').encode('utf-16-le'))]), 'u16.csv')
    check('one that a spreadsheet saved as Unicode text', await page.ev(table), want('u16.csv'))
    got = await said(page, give(page, '#rtmPqBatchFile', [('old.csv', csv.encode('cp1252'))]), 'old.csv')
    check('one in older letters, and said', [got, await page.ev(table)], ['old.csv: 2 rows and 3 columns. ' + READ_OLDER.format('old.csv'), want('old.csv')])
    got = await said(page, give(page, '#rtmPqBatchFile', [('export.xls', csv.replace(',', '\t'))]), 'export.xls')
    check('a text with tabs that is called .xls, as instruments and web pages save', await page.ev(table), want('export.xls'))
    page_table = '<html><table><tr><td>water</td><td>pH</td></tr><tr><td>w1</td><td>7</td></tr></table></html>'
    await said(page, give(page, '#rtmPqBatchFile', [('page.xls', page_table)]), 'page.xls')
    check('  and a web page\'s table so called', await page.ev(table), ['page.xls', ['water', 'pH'], [['w1', '7']]])
    kept = await page.ev(table)
    for what, name, data, words in [
        ('packed bytes called .csv', 'bin.csv', bytes(range(256)) * 40, 'bin.csv is no text, whatever its name says.'),
        ('a PDF called .csv', 'report.csv', b'%PDF-1.7 ...', 'report.csv is no text, but a PDF.'),
        ('a workbook that is none', 'bad.xlsx', bytes(range(255, -1, -1)) * 40, 'bad.xlsx is neither a workbook nor a text, whatever its name says.')]:
        got = await said(page, give(page, '#rtmPqBatchFile', [(name, data)]))
        check(f'{what} is refused with why, and the table before stays', [got, await page.ev(TONE), await page.ev(table)], [words, 'error', kept])
    got = await said(page, give(page, '#rtmPqBatchFile', [('torn.xlsx', b'PK\x03\x04' + bytes(60))]))
    check('a workbook that is torn', [got.startswith('torn.xlsx could not be read as a workbook: '), await page.ev(table)], [True, kept])
    got = await said(page, give(page, '#rtmPqBatchFile', [('head.csv', 'water,pH\n')]))
    check('a table of a first row alone', got, 'head.csv has no rows under its first.')
    got = await said(page, give(page, '#rtmPqBatchFile', [('empty.csv', '')]))
    check('an empty one', got, 'empty.csv is empty.')
    # The input of a batch.
    text = '# Rows: 1-2\n# Solids: Calcite, Gypsum\nSOLUTION 1\n pH {pH}\n Na 1\nSELECTED_OUTPUT 1\n -totals Na\nEND\n'
    await give(page, '#rtmPqBatchFile', [('waters.csv', csv)])
    await tab(page, 'model')
    got = await said(page, drop(page, [('batch.pqi', text)]), 'batch.pqi')
    check('an input with {names} in it, dropped on another tab, opens the Batch tab with its settings',
          [got, await page.ev(f"[{TAB}, RtmUI.pq.batch.rows, RtmUI.pq.batch.solids, {BATCH}.includes('pH {{pH}}')]")],
          ['batch.pqi opened: the input and its Rows, Solids.', ['batch', '1-2', 'Calcite, Gypsum', True]])
    got = await said(page, drop(page, [('plain.pqi', INPUT)]), 'plain.pqi')
    check('a plain input dropped while the tab is open is the batch\'s too', await page.ev(f'[{TAB}, {BATCH}]'), ['batch', INPUT])
    got = await said(page, give(page, '#rtmPqBatchInputFile', [('short.dat', SHORT)]))
    check('a database among inputs is told from them', got, "short.dat is a database of PHREEQC's, not an input for it: open it under Database.")
    # Reference waters and a reference are read by the same reader.
    got = await said(page, give(page, '#rtmMixFile', [('refs.csv', PNG)]))
    check('reference waters that are none', got, 'refs.csv is no text, but a picture (PNG).')


async def part_take(page):
    """An input for PHREEQC that was pasted into the model text."""
    await A.compiled(page)
    await tab(page, 'model')
    await A.press(page, '#rtmPqToggle')
    await A.set_text(page, MODEL.format('mine'))
    await A.compiled(page)
    hidden = "document.getElementById('rtmPqTake').hidden"
    check('with a model in the model text the panel does not offer to take it', await A.settle(page, hidden, True))
    await A.set_text(page, '# from the lab\n' + INPUT)
    check('with an input for PHREEQC there it does', await A.settle(page, hidden, False), False)
    await shot(page, 'kinds-take')
    got = await said(page, A.press(page, '#rtmPqTake'), 'The input')
    check('pressed, the input is in the panel, the model text left as it is, and said',
          [got, await page.ev(WATER), await page.ev(A.TEXT)],
          [IN_PANEL.format('').replace(' is an input for PHREEQC: it is', 'The input for PHREEQC that was in the model text is'), '# from the lab\n' + INPUT, '# from the lab\n' + INPUT])
    # With a model under it, the input alone.
    await A.set_text(page, OTHER + '\n' + MODEL.format('under'))
    await A.compiled(page)
    await page.ev("RtmUI.pq.open = true; document.getElementById('rtmPqTake').hidden = false")
    await A.press(page, '#rtmPqTake')
    check('of a text that has a model under it, the input alone', await A.settle(page, WATER, OTHER), OTHER)
    await A.set_text(page, '# Solids: Calcite\nSOLUTION 1\n pH {pH}\n units mmol/kgw\nEND\n')
    await A.compiled(page)
    await A.settle(page, hidden, False)
    got = await said(page, A.press(page, '#rtmPqTake'), 'The input')
    check('one with {names} goes to the Batch tab', [got, await page.ev(TAB)], ["The input that was in the model text is the batch's and its Solids.", 'batch'])


async def part_back(page):
    """An input that was replaced is a press away."""
    await A.compiled(page)
    await tab(page, 'model')
    await A.press(page, '#rtmPqToggle')
    back = "document.getElementById('%s').hidden"
    check('with nothing replaced there is nothing to bring back', await page.ev(f"[{back % 'rtmPqWaterBack'}, {back % 'rtmPqBatchBack'}]"), [True, True])
    await A.press(page, '#rtmPq [data-on-click="rtm:pqExample"]')
    await A.until(page, WATER + '.length > 100')
    example = await page.ev(WATER)
    await drop(page, [('water.pqi', INPUT)])
    await A.settle(page, WATER, INPUT)
    check('the example water, which can be had again, is not kept', await page.ev(back % 'rtmPqWaterBack'), True)
    await A.fill(page, '#rtmPqWater', INPUT + '# by hand')
    await A.press(page, '#rtmPq [data-on-click="rtm:pqExample"]')
    await A.settle(page, WATER, example)
    got = await said(page, A.press(page, '#rtmPqWaterBack'), 'The input before')
    check('an input of one\'s own that the example took the place of comes back', [await page.ev(WATER), got], [INPUT + '# by hand', 'The input before is back. The same button brings back the other.'])
    await drop(page, [('other.pqi', OTHER)])
    await A.settle(page, WATER, OTHER)
    got = await said(page, A.press(page, '#rtmPqWaterBack'), 'The input before')
    check('and the same button brings the other back again', [got, await page.ev(WATER)], ['The input before is back. The same button brings back the other.', INPUT + '# by hand'])
    await A.press(page, '#rtmPqWaterBack')
    check('  as it says', await A.settle(page, WATER, OTHER), OTHER)
    # A batch's, with its settings.
    await tab(page, 'batch')
    await A.fill(page, '#rtmPqBatchText', INPUT)
    await A.fill(page, '#rtmPqBatchRows', '1-3')
    await page.ev('document.activeElement.blur()')
    await A.settle(page, 'RtmUI.pq.batch.rows', '1-3')
    await drop(page, [('batch.pqi', '# Rows: 5\n' + OTHER)])
    await A.settle(page, 'RtmUI.pq.batch.rows', '5')
    got = await said(page, A.press(page, '#rtmPqBatchBack'), 'The input before')
    check('a batch\'s input comes back with its settings, in the fields too', [got, await page.ev(f"[{BATCH}, RtmUI.pq.batch.rows, document.getElementById('rtmPqBatchRows').value]")],
          ['The input before is back, and its settings. The same button brings back the other.', [INPUT, '1-3', '1-3']])


async def part_gallery(page):
    """With the window of the examples and the reader's own models open, what is dropped is said in it."""
    await A.compiled(page)
    await tab(page, 'model')
    await A.press(page, '#rtmGalleryGo')
    await A.need(page, "document.getElementById('rtmGallery').open", 'the window')
    await drop(page, [('photo.rtm', PNG)], sel='#rtmGallery')
    want = 'photo.rtm is no text, but a picture (PNG).'
    check('a picture is refused in the window\'s own line', await A.settle(page, LINE, want), want)
    await drop(page, [('a.rtm', MODEL.format('first')), ('b.rtm', MODEL.format('second')), ('photo.rtm', PNG)], sel='#rtmGallery')
    want = '2 models added. 1 other file left out: no model text.'
    check('two models are kept, and the third file counted as none', await A.settle(page, LINE, want), want)
    await shot(page, 'kinds-gallery')
    await drop(page, [('water.pqi', INPUT)], sel='#rtmGallery')
    check('an input for PHREEQC shuts the window and is in the panel', [await A.settle(page, WATER, INPUT), await page.ev("document.getElementById('rtmGallery').open")], [INPUT, False])


async def part_phone(page):
    await A.compiled(page)
    await said(page, give(page, '#rtmFile', [('water.pqi', INPUT)]), 'water.pqi')
    got = await page.ev("(() => { const p = document.getElementById('rtmPq').getBoundingClientRect(); return [p.top < innerHeight && p.bottom > 0, document.activeElement.id !== 'rtmPqWater', document.documentElement.scrollWidth <= innerWidth]; })()")
    check('on a phone the panel is in sight, the keyboard is not brought up, and nothing is wider than the window', got, [True, True, True])
    await said(page, give(page, '#rtmFile', [('other.pqi', OTHER)]), 'other.pqi')
    await page.ev("document.getElementById('rtmPqWaterBack').scrollIntoView({ block: 'center' })")
    await A.frames(page)
    row = await page.ev("(() => { const r = [...document.getElementById('rtmPqWaterBack').parentElement.querySelectorAll('button:not([hidden])')].map((b) => b.getBoundingClientRect()); return r.length === 3 && r.every((b) => b.left >= 0 && b.right <= innerWidth); })()")
    check('  its row of buttons folds inside the window', row)
    await shot(page, 'kinds-phone')
    await A.press(page, '#rtmPqWaterBack')
    check('  and the one before comes back by a touch', await A.settle(page, WATER, INPUT), INPUT)


part_phone.opens = dict(width=390, height=844, mobile=True)
part_take.opens = dict(theme='dark')
part_input.opens = dict(theme='light')

main({'letters': part_letters, 'refused': part_refused, 'theirs': part_theirs, 'input': part_input, 'database': part_database, 'batch': part_batch,
      'take': part_take, 'back': part_back, 'gallery': part_gallery, 'phone': part_phone})

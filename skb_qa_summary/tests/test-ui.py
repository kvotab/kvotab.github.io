"""End-to-end checks of skb_qa_summary.html: how folders of workbooks get in, and what the page makes of them.

A tree of small workbooks is built in a temporary folder, then dropped on the
page, chosen with its folder picker and dropped again, each through Chrome's
own drag and file-chooser machinery (CDP), so the page gets trusted events
and real directory entries. Checked:

- every QC row of every workbook in the tree, with its folder, file, sheet
  and Excel row (a sheet whose header is in row 3 included);
- .xlsm, .xls and a QA-headed sheet are read; Excel's "~$" owner files, "._"
  copies, hidden folders and other files are passed over;
- two workbooks of one name in two folders are two files;
- the Folders filter lists the tree and a folder takes its subfolders along;
- the CSV export starts with the Folder column;
- a folder read again is read where a file has changed: that file's rows
  replace what it gave before instead of doubling them, a file that is gone
  takes its rows with it, and the rest is as it was;
- a workbook added on its own shows no folder;
- a workbook that cannot be read, a folder with no workbook, Stop and
  Clear all in the middle of a read;
- a drop outside the drop zone is taken, and so is a dropped item with no
  entry (a mail attachment, say);
- "Choose a folder", clicked or by Enter, opens the folder chooser and
  nothing else, and so do its fellows on the start page and in the Add menu;
  a screen reader is told of those buttons;
- calculation cases from TOML files: a config folder alone, then with its
  Excel folder; each case's input set, data files, workbooks and QC; the case
  filter; a description that carries markup and a script; broken TOML;
- input-set exports: each value traced to its QC row (by row, or along a time
  series whose rows the export gives wrongly), raw data, workbooks not read,
  sheets without QC columns and rows no longer there; the Input set filter;
  the Files view under a filter; the same with the page reading without workers;
- the SheetJS loaded is the vendored copy, 0.20.2 or later, and it is loaded
  only when a workbook needs it;
- no sideways scroll at 1280 px or on a 375 px phone, whose fields are 16 px
  (smaller ones make iOS zoom), and the summary tiles read in the dark theme.

What can be done with what was read is test-ui-work.py's. Serve the repository
root and start headless Chrome, by default on ports 8765 and 9222
(QC_HTTP_PORT and QC_CDP_PORT choose others):

    python3 resources/tests/serve.py 8765
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \\
        --mute-audio --remote-debugging-port=9222 --user-data-dir=<fresh dir> about:blank
    python3 skb_qa_summary/tests/test-ui.py

Needs openpyxl and websockets. Exit status is 0 when every check passes.
"""
import sys
sys.dont_write_bytecode = True

import base64
import csv
import io
import json
import os

from qcpage import QC_HEAD, ROOT, STATUS, URL, WIDE, book, build_config, build_exports, build_tree, run

ROWS = 'rows.map(r => [r.folder, r.file, r.sheet, r.row, String(r.id), String(r.reviewer), String(r.status), String(r.comment)])'
OPTIONS = "(key => facetOptions(key).map(o => key === 'folder' ? [o.value, o.label, o.depth || 0] : [o.value, o.label, o.sub || '']))"
CASE_CELLS = "[...document.querySelectorAll('#cases-body tr[data-case]')].map(tr => [...tr.children].slice(2, 4).map(td => td.innerText.replace(/\\s+/g, ' ').trim()))"


async def table_saved(page, button):
    """The CSV that a button of the Export menu gives, as rows."""
    name, data = await page.saved(f"$('{button}').click()")
    return name, list(csv.reader(io.StringIO(data.decode('utf-8-sig')), delimiter=';'))


async def test(page, base, check):
    await page.open()

    # SheetJS is asked for only by a workbook that needs it. The one loaded is the
    # page's own copy, and not one with the two published vulnerabilities.
    check(await page.ev("typeof XLSX") == 'undefined', 'SheetJS is not loaded with the page')
    await page.ev('loadSheetJS()')
    ver = await page.ev('XLSX.version')
    src = await page.ev("[...document.scripts].map(e => e.getAttribute('src') || '').find(x => /xlsx-/.test(x)) || ''")
    check(f'vendors/js/xlsx-{ver}.full.min.js' in src and tuple(int(x) for x in ver.split('.')) >= (0, 20, 2),
          'SheetJS is the vendored copy, 0.20.2 or later (CVE-2023-30533, CVE-2024-22363)', [ver, src])

    # An .xls (BIFF8) workbook, written by the page's own SheetJS.
    xls = base64.b64decode(await page.ev(
        "(() => { const wb = XLSX.utils.book_new();"
        " XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['ID', 'QC reviewer', 'QC comment', 'QC status'],"
        " ['p5', 'revB', 'old format', 'OK-PSAR']]), 'Gammal');"
        " return XLSX.write(wb, {bookType: 'biff8', type: 'base64'}); })()"))
    expected = build_tree(base, xls)
    root = os.path.join(base, ROOT)

    # 1. The folder dropped on the zone, on a page that has not loaded SheetJS.
    await page.open()
    check(await page.ev("$('workspace').classList.contains('show')") is False, 'the workspace is hidden before anything is read')
    held = await page.ev("(() => { const dt = new DataTransfer(), said = []; dt.items.add(new File(['x'], 'x.xlsx'));"
                         " const on = (type, given = dt) => { document.body.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: given })); said.push($('app').classList.contains('dropping')); };"
                         " on('dragenter', new DataTransfer()); on('dragenter'); on('dragenter'); on('dragleave'); on('dragleave'); return said; })()")
    check(held == [False, True, True, True, False], 'while files are held over the page it shows where they go, and not when something else is dragged', held)
    await page.drop([root])
    got = [tuple(r) for r in await page.ev(ROWS)]
    check(got == expected, 'a dropped folder gives every QC row, with its folder, file, sheet and Excel row', f'got {got}')
    check(await page.ev("$('app').classList.contains('dropping')") is False, 'and the drop is over')
    st = await page.ev(STATUS)
    check(st['text'] == '6 workbooks read from 4 folders: 12 data points. 1 gave no data.' and not st['error'],
          'the status counts workbooks and folders, and is no error', st)
    check(st['files'] == [f'{ROOT}/notes.xlsx: no sheet with ID and the three QC columns, and not an input-set export'] and st['listed'],
          'the workbook without QC columns is listed with its reason', st['files'])
    check(not st['stop'] and not st['busy'], 'Stop is hidden and the status not busy once reading is done', st)
    check(await page.ev('typeof XLSX') == 'object', 'the .xls among them has SheetJS loaded')
    check(await page.ev("loadedFiles.some(p => /secret|~\\$|\\._/.test(p))") is False,
          'owner files, "._" copies and hidden folders are passed over')
    check(await page.ev("$('workspace').classList.contains('no-folders')") is False
          and await page.ev("getComputedStyle(document.querySelector('#rows-table th.folder')).display") != 'none',
          'the Folder column is shown')
    cells = await page.ev("(showTab('rows'), [...document.querySelector('#data-body tr').children].slice(0, 4).map(td => td.textContent))")
    check(cells == [f'{ROOT}/PSAR 2024', 'params.xlsx', 'Params', '2'], 'the table row starts with folder, file, sheet, row', cells)

    folders = await page.ev(OPTIONS + "('folder')")
    check(folders == [[ROOT, ROOT, 0], [f'{ROOT}/PSAR 2024', 'PSAR 2024', 1], [f'{ROOT}/PSAR 2025', 'PSAR 2025', 1],
                      [f'{ROOT}/PSAR 2025/äldre', 'äldre', 2]],
          'the Folder filter lists the tree, each folder at its depth', folders)
    files = await page.ev(OPTIONS + "('file')")
    check([v for v, _, _ in files] == [f'{ROOT}/PSAR 2024/params.xlsx', f'{ROOT}/PSAR 2025/äldre/legacy.xlsm', f'{ROOT}/PSAR 2025/gammal.xls',
                                       f'{ROOT}/PSAR 2025/offset.xlsx', f'{ROOT}/PSAR 2025/params.xlsx']
          and files[0][1:] == ['params.xlsx', f'{ROOT}/PSAR 2024'],
          'two workbooks of one name in two folders are two files, named first and their folder after', files)
    p1 = await page.ev("[...parameterIndex(rows).values()].filter(e => e.id === 'p1').map(e => [e.path, e.flagged])")
    check(p1 == [[f'{ROOT}/PSAR 2024/params.xlsx', False], [f'{ROOT}/PSAR 2025/params.xlsx', False]],
          'an ID in two workbooks is two parameters, and that alone is no flag', p1)
    p3 = await page.ev("[...parameterIndex(rows).values()].filter(e => e.id === 'p3').map(e => [e.status, e.why])")
    check(p3 == [['Mixed', ['rows disagree on status', '2 reviewers']]], 'a parameter whose rows disagree, under two reviewers, is flagged', p3)
    counts = await page.ev("[...facetCounts('status')].sort()")
    check(counts == [['Mixed', 1], ['OK-FSAR', 1], ['OK-PSAR', 3], ['OK-UPSAR', 1], ['Preliminary', 2]],
          'each status in the filter counts the parameters it would keep, one whose rows disagree as Mixed', counts)

    await page.ev(f"setFilter('folder', [{json.dumps(ROOT + '/PSAR 2025')}])")
    picked = await page.ev("filtered().map(r => r.id)")
    check(sorted(picked) == ['p1', 'p3', 'p3', 'p4', 'p5', 'p6', 'p7'], 'a folder chosen takes its subfolders along', picked)
    listed = await page.ev("(showTab('files'), [...document.querySelectorAll('#books-body tr[data-book]')].map(tr => tr.dataset.book))")
    check(listed == [f'{ROOT}/PSAR 2025/äldre/legacy.xlsm', f'{ROOT}/PSAR 2025/gammal.xls', f'{ROOT}/PSAR 2025/offset.xlsx', f'{ROOT}/PSAR 2025/params.xlsx'],
          'the Files view lists the workbooks with rows that match, not their rows', listed)
    name, table = await table_saved(page, 'export-btn')
    check(name == 'skb_qc_filtered.csv' and table[0] == ['Folder', 'File', 'Sheet', 'Excel row', 'ID', 'QC reviewer', 'QC status', 'QC comment', 'Time', 'Value', 'Unit',
                                                         'Distribution', 'Reference', 'Information', 'Comment']
          and [f'{ROOT}/PSAR 2025', 'offset.xlsx', 'Lower', '4', 'p6', 'revA', 'OK-PSAR', ''] in [r[:8] for r in table] and len(table) == 8
          and [r[9] for r in table if r[4] == 'p3'] == ['3', '3'],
          'the CSV export starts with the Folder column, has the values and follows the filter', table[:3])
    await page.ev("setFilter('folder', [])")

    # 2. The same folder dropped again, and 3. chosen with the folder picker: nothing has changed, and nothing is read.
    await page.drop([root])
    st = await page.ev(STATUS)
    check(await page.ev('rows.length') == 12 and st['text'] == 'Nothing has changed: the 6 files are as they were when they were read.' and not st['error'],
          'a folder dropped again unchanged leaves its rows as they are, and says so', st)
    await page.choose('#folder-input', [root])
    got = [tuple(r) for r in await page.ev(ROWS)]
    check(sorted(got) == sorted(expected), 'the folder picker gives the same rows, still not doubled', got)
    check(await page.ev("[$('folder-input').files.length, $('file-input').files.length]") == [0, 0], 'and its box is emptied, so that the same folder can be chosen again')
    check(await page.ev("$('again-btn').textContent") == 'Read again', 'and the page can still go back to the folder by itself', await page.ev("$('again-btn').textContent"))

    #    One workbook of it changed, one gone and one new: only those are read, and only their rows change.
    book(os.path.join(root, 'PSAR 2024', 'params.xlsx'), {'Params': [QC_HEAD, ['p1', 10, 'revA', '', 'OK-PSAR'], ['p2', 2, 'revB', 'check unit', 'OK-PSAR']]})
    os.remove(os.path.join(root, 'PSAR 2025', 'offset.xlsx'))
    book(os.path.join(root, 'PSAR 2026', 'new.xlsx'), {'Params': [QC_HEAD, ['p10', 10, 'revA', '', 'In review']]})
    await page.drop([root])
    st = await page.ev(STATUS)
    now = await page.ev("rows.map(r => [r.file, r.id, r.value, r.label])")
    check(st['text'] == '2 workbooks read from 2 folders: 3 data points. 4 other files are as they were. 1 file no longer there is taken away. 2 parameters changed, 1 is new and 2 are gone.'
          and st['actions'] == ['Show what changed'], 'a folder dropped again is read where a file has changed, and the page says what became of it', st)
    check(now == [['params.xlsx', 'p1', 10, 'OK-PSAR'], ['params.xlsx', 'p2', 2, 'OK-PSAR'], ['legacy.xlsm', 'p4', '', 'OK-UPSAR'], ['gammal.xls', 'p5', '', 'OK-PSAR'],
                  ['params.xlsx', 'p1', 1, 'OK-FSAR'], ['params.xlsx', 'p3', 3, 'In review'], ['params.xlsx', 'p3', 3, 'OK-PSAR'], ['new.xlsx', 'p10', 10, 'In review']],
          'its rows replace what that file gave before, and those of a file that is gone go', now)
    build_tree(base, xls)
    os.remove(os.path.join(root, 'PSAR 2026', 'new.xlsx'))

    # 4. A workbook added on its own.
    await page.ev("$('reset-btn').click()")
    await page.drop([root])
    check([tuple(r) for r in await page.ev(ROWS)] == expected, 'the folder read afresh after Clear all', await page.ev(STATUS))
    #    Where the page's own reader cannot be loaded, SheetJS reads all of it, and finds the same.
    await page.ev("($('reset-btn').click(), window.__loadReader = loadReader, loadReader = async () => { throw new Error('refused'); }, 1)")
    await page.drop([root])
    check([tuple(r) for r in await page.ev(ROWS)] == expected and await page.ev('reader === null'), 'SheetJS reads the same rows, a table that begins lower on its sheet too', await page.ev(ROWS))
    await page.ev("($('reset-btn').click(), loadReader = window.__loadReader, readerLoading = null, 1)")
    await page.drop([root])
    await page.drop([os.path.join(base, 'Lös', 'params.xlsx')])
    lone = await page.ev("rows.filter(r => r.reviewer === 'revE').map(r => [r.folder, r.path])")
    cell = await page.ev("(showTab('rows'), [...document.querySelectorAll('#data-body tr')].find(tr => tr.textContent.includes('revE')).children[0].textContent)")
    check(lone == [['', 'params.xlsx']] and cell == '—', 'a workbook dropped on its own has no folder, shown as a dash', [lone, cell])
    p1 = await page.ev("[...parameterIndex(rows).values()].filter(e => e.id === 'p1').length")
    check(p1 == 3, 'and is a third file named params.xlsx, with a parameter of its own', p1)
    alone = await page.ev("(setFilter('folder', ['']), [filtered().map(r => r.reviewer), $('active-filters').textContent.includes('(added without a folder)')])")
    check(alone == [['revE'], True], 'the Folder filter finds what was added without one', alone)
    await page.ev('clearFilters()')

    # 5. A folder with a broken workbook, and 6. one with no workbook.
    await page.drop([os.path.join(base, 'Trasig')])
    st = await page.ev(STATUS)
    check(st['error'] and len(st['files']) == 1 and st['files'][0].startswith('Trasig/broken.xlsx: could not be read')
          and await page.ev("rows.some(r => r.id === 'p8')"),
          'a workbook that cannot be read is named in an error status, the others still read', st)
    await page.drop([os.path.join(base, 'Tom')])
    st = await page.ev(STATUS)
    check(st['error'] and st['text'] == 'There is no workbook (.xlsx, .xlsm, .xlsb or .xls), TOML file or snapshot among what was added, only 1 other file.',
          'a folder without a workbook says so', st['text'])

    # 7. Stop, and 8. Clear all, while the third of twelve workbooks is read.
    stop_at = ("((button, line) => { const t = $('status-text'); window.__seen = null; const mo = new MutationObserver(() => {"
               " if (t.textContent.startsWith(line)) { mo.disconnect(); window.__seen = !$('stop-btn').hidden; $(button).click(); } });"
               " mo.observe(t, {childList: true, characterData: true, subtree: true}); })")
    many = os.path.join(base, 'Många')
    await page.ev(stop_at + "('stop-btn', 'Reading 3 of 12')")
    await page.drop([many])
    st = await page.ev(STATUS)
    ids = await page.ev("rows.filter(r => r.reviewer === 'revM').map(r => r.id)")
    check(await page.ev('window.__seen') is True and st['text'].startswith('Stopped after 3 of 12 workbooks from 1 folder: 3 data points.') and ids == ['m01', 'm02', 'm03'],
          'Stop ends the read and keeps what was read', [st['text'], ids])
    #    What was read before Stop is not read again: nine of the twelve are left.
    await page.ev(stop_at + "('reset-btn', 'Reading 3 of 9')")
    await page.drop([many])
    left = await page.ev("[window.__seen, rows.length, loadedFiles.length, $('workspace').className, $('status').className]")
    check(left == [True, 0, 0, '', ''], 'after Stop the folder dropped again reads the rest, and Clear all in the middle of it keeps nothing', left)

    # 9. A drop beside the zone, on the page's header.
    await page.ev("window.__prevented = null; window.addEventListener('drop', e => { window.__prevented = e.defaultPrevented; }, {once: true})")
    await page.drop([root], x=640, y=12)
    check(await page.ev('window.__prevented') is True and await page.ev('rows.length') == 12,
          'a folder dropped outside the zone is taken, and the browser does not open it')

    # 10. The plain file chooser: files have no folder.
    await page.choose('#file-input', [os.path.join(base, 'Lös', 'params.xlsx')])
    check(await page.ev("rows.filter(r => r.folder === '').length") == 1, 'a file chosen with Choose files has no folder')

    # 11. "Choose a folder" opens the folder chooser and "Choose files" the file chooser, by click and by Enter,
    #     and a click on the zone beside them the file chooser. Without the browser's own dialog for a folder,
    #     which gives a handle (test-ui-again.py), that is the input's.
    await page.ev("window.__picker = window.showDirectoryPicker; delete window.showDirectoryPicker; window.showDirectoryPicker = undefined; $('reset-btn').click()")

    async def chooser_after(act):
        page.events.clear()
        await page.ev("window.__pressed = []; for (const i of document.querySelectorAll('input[type=file]')) i.onclick = () => window.__pressed.push('#' + i.id)")
        await act()
        await page.ev('new Promise(r => setTimeout(r, 300))')
        if page.safari:
            return await page.ev('window.__pressed')
        opened = [e['params'] for e in page.events if e.get('method') == 'Page.fileChooserOpened']
        doc = await page.send('DOM.getDocument')
        ids = {}
        for sel in ('#file-input', '#folder-input', '#snapshot-input'):
            node = await page.send('DOM.querySelector', {'nodeId': doc['root']['nodeId'], 'selector': sel})
            ids[(await page.send('DOM.describeNode', {'nodeId': node['nodeId']}))['node']['backendNodeId']] = sel
        return [ids.get(o.get('backendNodeId')) for o in opened]

    async def enter(selector):
        await page.ev(f"document.querySelector({json.dumps(selector)}).focus()")
        await page.key('Enter')
    for selector, wanted in (('#folder-btn', '#folder-input'), ('#choose-btn', '#file-input'), ('.dz-label', '#file-input')):
        opened = await chooser_after(lambda: page.click(selector))
        check(opened == [wanted], f'a click on {selector} opens only {wanted}', opened)
    for selector, wanted in (('#folder-btn', '#folder-input'), ('#choose-btn', '#file-input')):
        opened = await chooser_after(lambda: enter(selector))
        check(opened == [wanted], f'Enter on {selector} opens only {wanted}', opened)
    #     The zone is no button itself: buttons inside a button are lost to a screen reader.
    if not page.safari:
        tree = (await page.send('Accessibility.getFullAXTree'))['nodes']
        told = [n['name']['value'] for n in tree if not n.get('ignored') and n.get('role', {}).get('value') == 'button' and n.get('name')]
        check({'Choose a folder', 'Choose files', 'Try an example'} <= set(told) and await page.ev("$('dropzone').tabIndex") == -1,
              'a screen reader is told of each button of the zone, and the zone is none', told)
    await page.drop([root])
    for item, wanted in (('add-folder-btn', '#folder-input'), ('add-files-btn', '#file-input'), ('add-snapshot-btn', '#snapshot-input')):
        await page.click('#add-menu-btn')
        await page.until("$('add-menu').matches(':popover-open')")
        opened = await chooser_after(lambda: page.click(f'#{item}'))
        check(opened == [wanted] and not await page.ev("$('add-menu').matches(':popover-open')"), f'{item} of the Add menu opens only {wanted}, and shuts the menu', opened)
    await page.ev('window.showDirectoryPicker = window.__picker')

    # 12. A dropped item with no entry to it, as a mail attachment has, is taken as a file on its own.
    entry = await page.ev(
        "loadSheetJS().then(() => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet("
        "[['ID', 'QC reviewer', 'QC comment', 'QC status'], ['p9', 'revF', '', 'OK-PSAR']]), 'Params');"
        " window.__attachment = new File([XLSX.write(wb, {bookType: 'xlsx', type: 'array'})], 'bilaga.xlsx');"
        " const dt = new DataTransfer(); dt.items.add(window.__attachment); return dt.items[0].webkitGetAsEntry(); })")
    await page.read_after(lambda: page.ev(
        "(() => { const dt = new DataTransfer(); dt.items.add(window.__attachment);"
        " document.body.dispatchEvent(new DragEvent('drop', {dataTransfer: dt, bubbles: true, cancelable: true})); })()"))
    got = await page.ev("rows.filter(r => r.id === 'p9').map(r => [r.folder, r.path])")
    check((entry is None or page.safari) and got == [['', 'bilaga.xlsx']], 'a dropped item with no entry, or with one that leads nowhere, is read as a file on its own', [entry, got])

    # 13. Calculation cases: the config folder alone, then its Excel folder.
    config, excel = build_config(base)
    await page.ev("$('reset-btn').click()")
    await page.drop([config])
    st = await page.ev(STATUS)
    check(st['text'].startswith('6 TOML files read: 3 calculation cases, link.toml, data.toml.') and st['error']
          and any(f.startswith('config/broken.toml: could not be read as TOML') for f in st['files']),
          'a config folder is read, and a broken TOML file is named', st)
    shown = await page.ev("[!$('cases').hidden, activeTab, $('tab-btn-overview').hidden, $('tab-btn-params').hidden, $('tab-btn-rows').hidden, $('tab-btn-files').hidden,"
                          " [...document.querySelectorAll('#cases-body .case-name')].map(b => b.textContent)]")
    check(shown == [True, 'cases', True, True, True, True, ['CC001', 'CC002', 'CC003']], 'TOML files alone show the cases, and no view of rows', shown)
    info = await page.ev("(() => { const el = document.querySelector('#cases-body [data-info=\"0\"]');"
                         " return [el.textContent, !!el.querySelector('b'), !!el.querySelector('img, script'), String(window.__pwned)]; })()")
    check(info == ['The base case ', True, False, 'undefined'], 'a description keeps <b> and runs nothing', info)
    checks_text = await page.ev("$('cases-checks').textContent")
    check('config/broken.toml could not be read' in checks_text and 'Legacy.h5 is not built by link.toml' in checks_text
          and 'workbook(s) in data.toml were not among those read' not in checks_text,
          'the checks name the broken file and the unbuilt parameter file, and no workbook before any is read', checks_text)
    cells = await page.ev(CASE_CELLS)
    check(cells[0][0] == 'base.h5 → base 3 data files' and cells[0][1] == 'workbooks not read'
          and cells[2][0].startswith('Legacy.h5 not built by link.toml') and cells[2][1] == '—',
          'a case\'s input and, before the workbooks, no QC', cells)

    await page.drop([excel])
    cells = await page.ev(CASE_CELLS)
    check(cells[0] == ['base.h5 → base 3 data files, 2 workbooks read, 1 from raw data only', '2 of 3 parameters approved by data.toml, whole sheets Filter to this case']
          and cells[1] == ['variant.h5 → variant 3 data files, 2 workbooks read, 1 from raw data only', '2 of 3 parameters approved by data.toml, whole sheets Filter to this case'],
          'with its Excel folder, each case finds its workbooks and counts its QC', cells)
    await page.ev("setFilter('case', [cases.list.find(c => c.name === 'CC001').key])")
    ids = await page.ev("filtered().map(r => r.id).sort()")
    check(ids == ['a1', 'a2', 'b1'], 'the case filter keeps the rows of its data files, and only the sheets data.toml names', ids)
    await page.ev("document.querySelector('#cases-body tr[data-case=\"1\"] [data-show]').click()")
    ids = await page.ev("[filtered().map(r => r.id).sort(), [...filters.case].map(k => cases.list.find(c => c.key === k).name), activeTab]")
    check(ids == [['a1', 'a2', 'd1'], ['CC002'], 'files'], 'Filter to this case sets the case filter to it, and shows its files', ids)
    await page.ev("showTab('cases'); document.querySelector('#cases-body tr[data-case=\"1\"] .case-name').click()")
    detail = await page.ev("(() => { const d = document.querySelector('tr.case-detail'); return [d.innerText.includes('base_cc: CC001'),"
                           " d.innerText.includes('[farfield] source_cc: CC001'), d.innerText.includes('101 values, 0 … 1000'),"
                           " [...d.querySelectorAll('ol.steps li')].map(li => li.textContent)]; })()")
    check(detail == [True, True, True, ['base: 3 data files listed', 'variant: from base, without beta, with delta']],
          'a case opens with the cases it takes results from, its settings and how its input set is built', detail)
    await page.ev("document.querySelector('tr.case-detail [data-goto]').click()")
    opened = await page.ev("[...document.querySelectorAll('.case-name[aria-expanded=true]')].map(b => b.textContent)")
    check(opened == ['CC001', 'CC002'], 'a case named in another opens from it', opened)
    sets = await page.ev("[...document.querySelectorAll('#link-sets-body tr')].map(tr => [...tr.children].slice(0, 4).map(td => td.textContent))")
    check(sets == [['base', '3 listed', '3', 'CC001'], ['variant', 'base, without beta, with delta', '3', 'CC002']], 'the input sets, with the cases using them', sets)
    gamma = await page.ev("[...document.querySelectorAll('#data-files-body tr')].map(tr => [...tr.children].map(td => td.textContent)).find(r => r[0] === 'gamma')")
    check(gamma[1] == 'none: raw data only' and gamma[3] == 'HYDRO' and gamma[4] == 'flows Inflow, Outflow', 'a data file from raw data says so', gamma)
    #    A config folder read again: a case changed in it, and a broken file mended.
    with open(os.path.join(config, 'CC003.toml'), 'w', encoding='utf-8') as f:
        f.write("info = 'a case on the base file'\nparameter_files = 'base.h5'\n")
    with open(os.path.join(config, 'broken.toml'), 'w', encoding='utf-8') as f:
        f.write("info = 'mended'\nparameter_files = 'variant.h5'\n")
    await page.drop([config])
    again = await page.ev("[[...document.querySelectorAll('#cases-body tr[data-case]')].map(tr => tr.children[0].textContent + ' ' + tr.querySelector('.pf').innerText.trim()), $('status-text').textContent]")
    check(again == [['broken variant.h5 → variant', 'CC001 base.h5 → base', 'CC002 variant.h5 → variant', 'CC003 base.h5 → base'],
                    '2 TOML files read: 2 calculation cases. 4 other files are as they were.'], 'a config folder read again replaces the cases that have changed', again)
    await page.ev("$('reset-btn').click()")
    check(await page.ev("$('cases').hidden && !cases && !facetOptions('case').length && !filters.case.size"), 'Clear all clears the cases and their filter too')

    # 14. Input-set exports, traced to the rows of the source workbooks.
    exp_root = build_exports(base)
    trace_js = ("exportFiles.map(e => [e.set, e.values, e.trace.traced, e.trace.raw, e.trace.none, e.trace.missing, e.trace.noQc, e.trace.notFound, e.stale,"
                " [...e.rowIdx].map(i => rows[i].id + '@' + rows[i].row)])")
    want = [['set1', 10, 5, 1, 1, 1, 1, 1, True, ['a.one@2', 'a.ts@3', 'a.ts@4', 'a.ts@5', 'a.two@6']],
            ['set2', 1, 1, 0, 0, 0, 0, 0, False, ['a.two@6']]]
    await page.drop([exp_root])
    st = await page.ev(STATUS)
    traced = await page.ev(trace_js)
    check(traced == want, 'each value of an export is traced to its QC row, along a time series whose rows it gives wrongly;'
          ' the rest counted as raw data, no source, a workbook not read, a sheet without QC columns, or a row no longer there', traced)
    check(st['text'] == '4 workbooks read from 2 folders: 5 data points and 2 input-set exports of 11 values. 1 gave no data.',
          'the status counts the exports and their values', st['text'])
    await page.ev("setFilter('set', ['set1'])")
    ids = await page.ev("filtered().map(r => r.id)")
    check(ids == ['a.one', 'a.ts', 'a.ts', 'a.ts', 'a.two'], 'the Input set filter keeps the rows the set uses', ids)
    await page.ev("setFilter('set', []); setFilter('reviewer', ['revB']); filesPart = 'sets'; showTab('files')")
    files_view = await page.ev("[[...document.querySelectorAll('#books-body tr[data-book]')].map(tr => tr.dataset.book),"
                               " [...document.querySelectorAll('#sets-body tr[data-set]')].map(tr => [tr.dataset.set, tr.children[3].textContent]),"
                               " $('sets-hidden').textContent, $('files-count').textContent]")
    check(files_view == [['Exp/excel/base_case/alpha.xlsx'], [['Exp/qc/set1.xlsx', '1']], '1 export not listed: no value that matches the filters.', '2'],
          'under a filter, the Files view lists the workbooks and the input sets that use the rows that match', files_view)
    flags = await page.ev("[...document.querySelectorAll('#sets-body tr[data-set] .flag')].map(f => f.textContent)")
    check(flags == ['1 from workbooks not read', '1 row not in its workbook', '1 from sheets without QC columns'], 'an export says what keeps its values from their rows', flags)
    await page.ev("document.querySelector('#sets-body [data-open-set]').click()")
    sources = await page.ev("[...document.querySelectorAll('#sets-body tr.detail .sub-table tbody tr')].map(tr => [tr.children[0].textContent, tr.children[2].textContent])")
    check(len(sources) == 5 and ['Exp/excel/base_case/alpha.xlsx', '5 traced, 1 not found'] in sources and ['/Volumes/raw/HYDRO/NCC1/flow.csv', 'raw data, no QC row'] in sources,
          'an export opens to its sources, each with what was traced of it', sources)
    await page.ev("clearFilters()")
    name, table = await table_saved(page, 'export-files-btn')
    check(name == 'skb_qc_files.csv' and table[0][:3] == ['Kind', 'Folder', 'File'] and [r[0] for r in table[1:]].count('Input set') == 2
          and table[-2][2] == 'set1.xlsx' and table[-2][10:15] == ['5', '2', '1', '1', '1'],
          'the file list exports as CSV, the input sets with what was traced', table)
    # The same, read on the page itself: as where there are no workers, where one is refused, and where one breaks as it starts.
    again = {}
    await page.ev("window.__Worker = window.Worker")
    for how, worker in (('none', 'undefined'), ('refused', "class { constructor() { window.__asked = 1; throw new Error('refused'); } }"),
                        ('broken', "class { constructor() { window.__asked = 2; setTimeout(() => this.onerror({ preventDefault() {} })); } postMessage() {} terminate() {} }")):
        await page.ev(f"($('reset-btn').click(), window.Worker = {worker}, 1)")
        await page.drop([exp_root])
        again[how] = await page.ev(trace_js)
    asked = await page.ev("(window.Worker = window.__Worker, window.__asked)")
    check(again == {'none': want, 'refused': want, 'broken': want} and asked == 2, 'read without workers, or with workers that do not start, the exports trace the same', [asked, again])
    await page.ev("$('reset-btn').click()")
    await page.drop([root])

    # 15. No sideways scroll, at a desktop width and on a phone (where fields under 16px make iOS zoom).
    check((lambda w: w[0] <= w[1])(await page.ev(WIDE)), 'no sideways scroll at 1280 px', await page.ev(WIDE))
    await page.size(375, 548, phone=True)
    await page.open()
    await page.drop([root])
    phone = await page.ev(WIDE + ".concat(['id-search', 'matrix-by'].map(id => parseFloat(getComputedStyle($(id)).fontSize)))")
    check(phone[0] <= phone[1] and (page.safari or phone[1] == 375 and min(phone[2:]) >= 16), 'no sideways scroll on a 375 px phone, and its fields are 16 px', phone)

    # 16. In the dark theme every summary tile's number stands out from its tile (4.5:1 or more).
    contrast = await page.ev(
        "(() => { document.documentElement.setAttribute('data-theme', 'dark');"
        " const c = document.createElement('canvas').getContext('2d', {willReadFrequently: true});"
        " const rgb = s => { c.clearRect(0, 0, 1, 1); c.fillStyle = '#000'; c.fillStyle = s; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };"
        " const lum = a => a.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);"
        " return [...document.querySelectorAll('.tile')].filter(t => !t.hidden).map(card => { const [x, y] = [lum(rgb(getComputedStyle(card.querySelector('.tile-value')).color)),"
        " lum(rgb(getComputedStyle(card).backgroundColor))].sort((p, q) => q - p); return Math.round((x + 0.05) / (y + 0.05) * 10) / 10; }); })()")
    check(len(contrast) == 4 and min(contrast) >= 4.5, 'in the dark theme every summary tile reads (contrast 4.5:1 or more)', contrast)


if __name__ == '__main__':
    sys.exit(run(test))
